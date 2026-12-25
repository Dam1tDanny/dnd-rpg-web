// Full-combo automated playtest: all 9 species x 12 classes = 108 heroes.
// Run with: npm run combotest
//
// Danny (Dec 18, 2026) has no time to hand-play every combo, so this
// harness plays them all for him, in three layers:
//
//   1. LOGIC (DOM-free, src/game): every combo fights every monster type
//      (Goblin Scout / Dire Wolf / Owlbear) with a sensible policy —
//      move into range, Dragonborn breath, level-2 ability, swift potion
//      at low HP — asserting invariants after every action (HP never
//      negative/NaN, death lands exactly on 0, fights terminate, loot+XP
//      on victory). Plus per-combo targeted checks: breath fizzle at
//      range, level-2 ability range-gating/refund, flee loop.
//   2. BUILDERS (three.js, headless): buildHeroAvatar for all 108 combos
//      and buildMonsterAvatar for all 3 monsters — no throws, real mesh
//      counts, finite transforms (species/class prop code paths).
//   3. UI (jsdom, real App, 2D fallback like domtest): per combo —
//      create hero, verify species portrait + class chip in the preview,
//      adventure hero bar, then walk into a real combat and exercise the
//      wheel (open, Bag, Move via step pad, Ability for Dragonborn),
//      floating HP/AC labels, dice popups, Attack/Wait/Flee, and the
//      victory/defeat end states.
//
// Results are written to feedback-push/combo-playtest-dec18.md and the
// process exits non-zero if anything failed.

import { JSDOM } from "jsdom";
import { writeFileSync } from "node:fs";
import { setSeed } from "./game/rng.js";
import { Character } from "./game/character.js";
import { Combat } from "./game/combat.js";
import { SPECIES_REGISTRY, CLASS_REGISTRY, ENCOUNTER_TABLES, type Monster } from "./game/registries.js";
import { chebyshev, BattleGrid, PLAYER_MOVE, MONSTER_MOVE, GRID_W, GRID_H, type Pos } from "./game/grid.js";
import { App } from "./ui/app.js";
import {
  fitCombatCamera,
  pickClampedDestination,
  gridToWorld,
  worldToGrid,
  MOVE_RADIUS_WORLD,
  type CombatArenaCallbacks,
  type CombatArenaHandle,
} from "./ui/combat3d.js";
import type { ExploreCallbacks, ExploreHandle } from "./ui/explore3d.js";
import { SPECIES_ART, CLASS_ART, MONSTER_ART } from "./ui/art.js";
import { buildHeroAvatar } from "./ui/avatar3d.js";
import { buildMonsterAvatar } from "./ui/monster3d.js";

// ---------------------------------------------------------------- setup

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`);
(globalThis as Record<string, unknown>)["window"] = dom.window;
(globalThis as Record<string, unknown>)["document"] = dom.window.document;
// Speed: the App's turn delays (700ms monster answer, 1050ms dice pops)
// are clamped so 108 UI playthroughs finish in minutes, not hours.
const origSetTimeout = dom.window.setTimeout.bind(dom.window);
(dom.window as unknown as { setTimeout: unknown }).setTimeout = (
  fn: (...args: unknown[]) => void, ms?: number, ...args: unknown[]
) => origSetTimeout(fn, Math.min(ms ?? 0, 12), ...args);

const SPECIES = Object.keys(SPECIES_REGISTRY);
const CLASSES = Object.keys(CLASS_REGISTRY);
const MONSTERS = ENCOUNTER_TABLES["Forest"].map((m) => m.name);

const failures: string[] = [];
const notes: string[] = [];
let round2Failures = -1;
function fail(where: string, what: string): void {
  failures.push(`[${where}] ${what}`);
}
function saneLines(lines: string[], where: string): void {
  const joined = lines.join("\n");
  if (/NaN|undefined/.test(joined)) fail(where, `log lines contain NaN/undefined: ${joined.split("\n")[0]}`);
}
function heroSane(p: Character, where: string): void {
  if (!Number.isFinite(p.hp) || !Number.isFinite(p.maxHp)) fail(where, `HP not finite: ${p.hp}/${p.maxHp}`);
  if (p.hp < 0) fail(where, `HP negative: ${p.hp}`);
  if (p.hp > p.maxHp) fail(where, `HP above max: ${p.hp}/${p.maxHp}`);
}

function makeMonster(name: string): Monster {
  const def = ENCOUNTER_TABLES["Forest"].find((m) => m.name === name)!;
  return {
    name: def.name, cr: def.cr, hp: def.base_hp, maxHp: def.base_hp, ac: def.ac,
    dex_mod: def.dex_mod, attack_bonus: def.attack_bonus,
    damage_dice_sides: def.damage_sides, damage_bonus: def.damage_bonus,
  };
}

// ------------------------------------------------------- layer 1: logic

interface FightOutcome { result: "win" | "loss" | "timeout"; rounds: number }

/** Play one fight with a sensible policy; assert invariants throughout. */
function simFight(species: string, cls: string, monsterName: string, seed: number, level2: boolean): FightOutcome {
  const where = `logic ${species}/${cls} vs ${monsterName}${level2 ? " (L2)" : ""}`;
  setSeed(seed);
  const hero = new Character("Combo", species, cls);
  if (level2) hero.gainXp(100);
  hero.potions = 1; // one potion in the bag: exercises the swift-drink path
  const gold0 = hero.gold;
  const xp0 = hero.xp;
  const combat = new Combat(hero, makeMonster(monsterName));
  saneLines(combat.start(), where);
  if (!combat.playerFirst) saneLines(combat.monsterAttack(), where);
  let rounds = 0;
  let abilityUsed = false;
  while (!combat.over && rounds < 400) {
    rounds++;
    // Swift potion at low HP.
    if (hero.potions > 0 && hero.hp > 0 && hero.hp <= hero.maxHp * 0.4) {
      const hpBefore = hero.hp;
      saneLines(combat.drinkPotion(), where);
      if (hero.hp < hpBefore) fail(where, "potion reduced HP");
      if (hero.potions !== 0) fail(where, "potion count did not drop after drinking");
    }
    // Reposition: melee heroes close in (one move per round, as the UI).
    if (!combat.playerInRange() && combat.moveDestinations().length > 0) {
      const dests = combat.moveDestinations();
      dests.sort((a, b) => chebyshev(a, combat.grid.monster) - chebyshev(b, combat.grid.monster));
      saneLines(combat.movePlayer(dests[0].x, dests[0].y), where);
    }
    // Act: breath > ability > attack; nothing legal = hold (monster comes).
    if (species === "Dragonborn" && !hero.breathWeaponUsed && combat.grid.adjacent()) {
      saneLines(combat.breathWeapon(), where);
      if (!hero.breathWeaponUsed) fail(where, "breath in range did not fire/spend");
    } else if (!abilityUsed && hero.availableAbilities().length > 0 && combat.abilityInRange(hero.availableAbilities()[0].id)) {
      const id = hero.availableAbilities()[0].id;
      saneLines(combat.useAbility(id), where);
      if (!hero.abilitiesUsed.has(id)) fail(where, `ability ${id} in range did not spend`);
      abilityUsed = true;
    } else if (combat.playerInRange()) {
      saneLines(combat.playerAttack(), where);
    }
    heroSane(hero, where);
    if (!Number.isFinite(combat.monster.hp)) fail(where, "monster HP not finite");
    if (!combat.over) {
      saneLines(combat.monsterAttack(), where);
      heroSane(hero, where);
    }
  }
  if (!combat.over) {
    fail(where, "fight did not terminate in 400 rounds");
    return { result: "timeout", rounds };
  }
  if (combat.playerWon) {
    saneLines(combat.victoryLines(), where);
    if (hero.gold < gold0 + 5) fail(where, `victory paid too little gold (${hero.gold - gold0})`);
    if (hero.xp <= xp0 && !level2) fail(where, "victory awarded no XP");
    heroSane(hero, where);
    return { result: "win", rounds };
  }
  // Death floor: a loss must land on exactly 0 HP, never below.
  if (hero.hp !== 0) fail(where, `loss but HP is ${hero.hp}, not 0 (death floor)`);
  return { result: "loss", rounds };
}

/** Per-combo targeted checks: creation sanity, breath, ability gating, flee. */
function targetedChecks(species: string, cls: string, seed: number): void {
  const where = `targeted ${species}/${cls}`;
  setSeed(seed);
  const hero = new Character("Combo", species, cls);
  const def = CLASS_REGISTRY[cls];
  if (!(hero.maxHp > 0 && hero.hp === hero.maxHp)) fail(where, `bad starting HP ${hero.hp}/${hero.maxHp}`);
  if (!Number.isFinite(hero.ac) || hero.ac < 10) fail(where, `bad AC ${hero.ac}`);
  if (hero.weapon !== def.weapon || hero.damageDice !== def.dice) fail(where, "weapon/dice mismatch vs registry");
  if (hero.availableAbilities().length !== 0) fail(where, "level-1 hero has a level-2 ability");

  // Dragonborn breath: fizzle at range must not consume it.
  if (species === "Dragonborn") {
    const c = new Combat(hero, makeMonster("Goblin Scout"));
    c.start();
    const fizzle = c.breathWeapon();
    if (!fizzle.join(" ").includes("Too far") || hero.breathWeaponUsed) {
      fail(where, "breath at range did not fizzle cleanly");
    }
    c.grid.player = { x: 5, y: 2 }; // sparring distance
    const hpBefore = c.monster.hp;
    saneLines(c.breathWeapon(), where);
    if (!hero.breathWeaponUsed) fail(where, "breath in range did not spend");
    if (!(c.monster.hp < hpBefore || c.over)) fail(where, "breath in range dealt no damage");
  }

  // Level-2 ability: range gating refunds, in-range use spends.
  const h2 = new Character("Combo", species, cls);
  h2.gainXp(100);
  if (h2.level !== 2) fail(where, `gainXp(100) reached level ${h2.level}, not 2`);
  const abilities = h2.availableAbilities();
  if (abilities.length !== 1) {
    fail(where, `level-2 hero has ${abilities.length} abilities, expected 1`);
  } else {
    const id = abilities[0].id;
    const c = new Combat(h2, makeMonster("Goblin Scout"));
    c.start();
    if (!c.abilityInRange(id)) {
      const lines = c.useAbility(id);
      if (!lines.join(" ").includes("Too far") || h2.abilitiesUsed.has(id)) {
        fail(where, `ability ${id} out of range was not refunded`);
      }
      c.grid.player = { x: 5, y: 2 };
    }
    saneLines(c.useAbility(id), where);
    if (!h2.abilitiesUsed.has(id)) fail(where, `ability ${id} in range did not spend`);
    if (h2.availableAbilities().length !== 0) fail(where, `ability ${id} still available after use`);
    heroSane(h2, where);
  }

  // Flee loop: escape or die trying, states always valid.
  const fleer = new Character("Combo", species, cls);
  const fc = new Combat(fleer, makeMonster("Goblin Scout"));
  fc.start();
  let tries = 0;
  while (!fc.over && tries < 30) {
    saneLines(fc.flee(), where);
    heroSane(fleer, where);
    tries++;
  }
  if (!fc.over) fail(where, "flee loop never resolved in 30 tries");
  else if (!fc.fled && fleer.hp !== 0) fail(where, `flee loop ended oddly (fled=${fc.fled}, hp=${fleer.hp})`);
}

// ----------------------------------------------------- layer 2: builders

function builderChecks(): void {
  for (const species of SPECIES) {
    for (const cls of CLASSES) {
      const where = `builder ${species}/${cls}`;
      try {
        const av = buildHeroAvatar({ species, className: cls });
        let meshes = 0;
        let finite = true;
        av.group.traverse((o) => {
          if ((o as { isMesh?: boolean }).isMesh) meshes++;
          if (!Number.isFinite(o.position.x + o.position.y + o.position.z)) finite = false;
        });
        if (meshes < 5) fail(where, `avatar has only ${meshes} meshes`);
        if (!finite) fail(where, "avatar has non-finite transforms");
        if (!av.prop) fail(where, "avatar has no class prop group");
      } catch (e) {
        fail(where, `buildHeroAvatar threw: ${(e as Error).message}`);
      }
    }
  }
  for (const name of MONSTERS) {
    try {
      const m = buildMonsterAvatar(name);
      let meshes = 0;
      m.group.traverse((o) => { if ((o as { isMesh?: boolean }).isMesh) meshes++; });
      if (meshes < 5) fail(`builder monster ${name}`, `only ${meshes} meshes`);
      if (!(m.labelHeight > 0)) fail(`builder monster ${name}`, "labelHeight not positive");
    } catch (e) {
      fail(`builder monster ${name}`, `buildMonsterAvatar threw: ${(e as Error).message}`);
    }
  }
  // Art data integrity: every portrait is a real inlined webp.
  for (const s of SPECIES) {
    const a = SPECIES_ART[s];
    if (!a || !a.src.startsWith("data:image/webp") || a.src.length < 1000) fail(`art species ${s}`, "portrait missing/not inlined");
  }
  for (const c of CLASSES) {
    const a = CLASS_ART[c];
    if (!a || !a.src.startsWith("data:image/webp") || a.src.length < 1000) fail(`art class ${c}`, "portrait missing/not inlined");
  }
  for (const m of MONSTERS) {
    const a = MONSTER_ART[m];
    if (!a || !a.src.startsWith("data:image/webp") || a.src.length < 1000) fail(`art monster ${m}`, "portrait missing/not inlined");
  }
}

// ------------------------------------- layer 4: combat fix round 2 (Dec 19)
//
// Danny's phone playtest against a Goblin: (1) the fixed combat camera
// staged the hero at the right edge, partly cut off, move ring mostly
// off-screen; (2) Move-mode ground taps beyond range were rejected
// outright (journal line only), and taps near the hero raycast through
// the fat invisible hero-hit cylinder and silently cancelled move mode.
// These checks pin the fixes: the fitted-camera solver's NDC margins,
// the clamped-destination picker, and a real App playthrough where a
// tap ON the monster (illegal cell, beyond one move) still walks the
// hero closer with markers + journal feedback.

function framingChecks(): void {
  const where = "framing";
  const aspects = [0.5, 0.62, 0.85, 1.0, 1.6];
  // labelHeight/ring values as combat3d computes them (builder height x
  // the arena's per-monster scale; Owlbear gets the wide ring).
  const monsters = [
    { name: "Goblin Scout", labelH: 1.95 * 1.3, ringR: 1.1 },
    { name: "Dire Wolf", labelH: 1.85 * 1.22, ringR: 1.1 },
    { name: "Owlbear", labelH: 3.65 * 1.05, ringR: 1.5 },
  ];
  const scenarios: { name: string; hero: Pos; monster: Pos }[] = [
    { name: "fight start", hero: { x: 5, y: 10 }, monster: { x: 5, y: 1 } },
    { name: "adjacent", hero: { x: 5, y: 2 }, monster: { x: 5, y: 1 } },
    { name: "far corners", hero: { x: 0, y: 11 }, monster: { x: 11, y: 0 } },
    { name: "swapped corners", hero: { x: 11, y: 11 }, monster: { x: 0, y: 0 } },
    { name: "mid-field", hero: { x: 8, y: 7 }, monster: { x: 3, y: 3 } },
  ];
  let combos = 0;
  for (const m of monsters) {
    for (const s of scenarios) {
      for (const aspect of aspects) {
        for (const moveMode of [false, true]) {
          combos++;
          const fit = fitCombatCamera(gridToWorld(s.hero), gridToWorld(s.monster), {
            aspect, moveMode, monsterLabelHeight: m.labelH, monsterRingRadius: m.ringR,
          });
          const tag = `${where} ${m.name}/${s.name}/aspect ${aspect}/move ${moveMode}`;
          if (!(fit.distance >= 5.6 && fit.distance <= 47.5)) {
            fail(tag, `distance out of solver bounds: ${fit.distance.toFixed(2)}`);
          }
          for (const p of fit.points) {
            if (p.hard) {
              if (Math.abs(p.ndcX) > 0.85 || p.ndcY > 0.89 || p.ndcY < -0.91) {
                fail(tag, `hard point ${p.name} outside margin: ndc (${p.ndcX.toFixed(2)}, ${p.ndcY.toFixed(2)})`);
              }
            } else if (Math.abs(p.ndcX) > 0.95 || p.ndcY > 0.97 || p.ndcY < -0.96) {
              fail(tag, `label anchor ${p.name} outside frame: ndc (${p.ndcX.toFixed(2)}, ${p.ndcY.toFixed(2)})`);
            }
          }
        }
      }
    }
  }
  console.log(`  framing: ${combos} monster/scenario/aspect/move-mode fits asserted`);
  // Regression vs the old fixed camera (offset length ~7.27 from its
  // look target): on a tall portrait screen the fitted camera must sit
  // clearly FARTHER out at fight start, and move mode (whole move ring
  // in frame) must pull it farther out than the plain staging.
  const startHero = gridToWorld({ x: 5, y: 10 });
  const startMon = gridToWorld({ x: 5, y: 1 });
  const tall = fitCombatCamera(startHero, startMon, { aspect: 0.5, monsterLabelHeight: 2.54, monsterRingRadius: 1.1 });
  if (!(tall.distance > 9)) fail(where, `portrait fight-start distance ${tall.distance.toFixed(2)}, expected > 9 (zoomed out)`);
  const plain = fitCombatCamera(startHero, startMon, { aspect: 1.0, monsterLabelHeight: 2.54, monsterRingRadius: 1.1 });
  const moving = fitCombatCamera(startHero, startMon, { aspect: 1.0, moveMode: true, monsterLabelHeight: 2.54, monsterRingRadius: 1.1 });
  if (!(moving.distance > plain.distance)) {
    fail(where, `move mode did not pull the camera back (${plain.distance.toFixed(2)} -> ${moving.distance.toFixed(2)})`);
  }
}

function clampChecks(): void {
  const where = "clamp";
  const grid = new BattleGrid(); // player (5,10), monster (5,1)
  const dests = grid.playerReachable();
  const startW = gridToWorld(grid.player);
  const monW = gridToWorld(grid.monster);
  const distW = (c: Pos) => {
    const w = gridToWorld(c);
    return Math.hypot(w.x - monW.x, w.z - monW.z);
  };
  // Tap exactly on the monster: occupied cell, 9 away — must clamp to
  // the world-closest legal cell, closing real distance.
  const picked = pickClampedDestination(dests, monW);
  if (!picked) fail(where, "tap on monster returned no destination");
  else {
    if (picked.x === grid.monster.x && picked.y === grid.monster.y) fail(where, "picked the monster's own cell");
    if (chebyshev(picked, grid.player) > PLAYER_MOVE) fail(where, "picked cell beyond PLAYER_MOVE");
    if (!(distW(picked) < Math.hypot(startW.x - monW.x, startW.z - monW.z))) {
      fail(where, "picked cell does not close distance to the tap");
    }
    for (const d of dests) {
      if (distW(d) < distW(picked) - 1e-9) { fail(where, `picked ${JSON.stringify(picked)} but ${JSON.stringify(d)} is closer to the tap`); break; }
    }
  }
  // Tap far off the board: still the argmin legal cell, never null.
  const far = pickClampedDestination(dests, { x: 30, z: -30 });
  if (!far) fail(where, "far off-board tap returned no destination");
  else {
    const farDist = (c: Pos) => {
      const w = gridToWorld(c);
      return Math.hypot(w.x - 30, w.z + 30);
    };
    for (const d of dests) {
      if (farDist(d) < farDist(far) - 1e-9) { fail(where, "far tap did not pick the argmin cell"); break; }
    }
  }
  if (pickClampedDestination([], monW) !== null) fail(where, "empty destinations should return null");
}

/** Dec 23, 2026 arena expansion (Danny's playtest: the dirt-circle
 *  arena was too small to kite a melee monster with a ranged hero).
 *  Pins the new geometry: board area, stride vs rush, the break-contact
 *  kite, world<->grid round-trip on the big board, and the move ring. */
function arenaExpansionChecks(): void {
  const where = "arena-expansion";
  // Board: 12x12 = 144 cells, 2.25x the old 8x8's 64.
  if (GRID_W !== 12 || GRID_H !== 12) fail(where, `board is ${GRID_W}x${GRID_H}, expected 12x12`);
  if (GRID_W * GRID_H < 2 * 64) fail(where, "board area did not at least double");
  if (PLAYER_MOVE !== 5) fail(where, `PLAYER_MOVE is ${PLAYER_MOVE}, expected 5`);
  if (MONSTER_MOVE !== 4) fail(where, `MONSTER_MOVE is ${MONSTER_MOVE}, expected 4`);
  if (!(MOVE_RADIUS_WORLD > 2.6)) fail(where, `move ring did not grow (still ${MOVE_RADIUS_WORLD})`);
  // The monster uses the same expanded board: from the far corner it can
  // chase across all 12 files/ranks (its reachable set spans the board).
  const g = new BattleGrid();
  if (g.distance() !== 9) fail(where, `fight opens at distance ${g.distance()}, expected 9`);
  // Break-contact kite: engaged hero strides away, monster's full rush
  // (MONSTER_MOVE squares) still ends out of melee range.
  g.player = { x: 5, y: 6 };
  g.monster = { x: 5, y: 5 };
  const dests = g.playerReachable();
  dests.sort((a, b) => chebyshev(b, g.monster) - chebyshev(a, g.monster));
  if (!g.movePlayerTo(dests[0].x, dests[0].y)) fail(where, "break-contact stride was rejected");
  if (g.distance() !== PLAYER_MOVE + 1) fail(where, `stride opened ${g.distance()} squares, expected ${PLAYER_MOVE + 1}`);
  g.moveMonster();
  if (g.adjacent()) fail(where, "monster regained melee after one rush — kiting still impossible");
  if (g.distance() !== PLAYER_MOVE + 1 - MONSTER_MOVE) {
    fail(where, `monster ended its rush at distance ${g.distance()}, expected ${PLAYER_MOVE + 1 - MONSTER_MOVE}`);
  }
  // World mapping round-trips every cell of the big board, corners too.
  for (const c of [{ x: 0, y: 0 }, { x: 11, y: 0 }, { x: 0, y: 11 }, { x: 11, y: 11 }, { x: 5, y: 10 }, { x: 5, y: 1 }]) {
    const w = gridToWorld(c);
    const back = worldToGrid(w.x, w.z);
    if (back.x !== c.x || back.y !== c.y) {
      fail(where, `world round-trip broke at ${JSON.stringify(c)} -> ${JSON.stringify(back)}`);
    }
  }
  // Far corners really are far: the long diagonal's world span exceeds
  // the whole old board's long-diagonal span (~7.3 units). (The shear
  // makes (0,0)-(11,11) the long diagonal; (0,11)-(11,0) is the short
  // one at ~7.3 — same as the old board's long diagonal.)
  const a = gridToWorld({ x: 0, y: 0 });
  const b = gridToWorld({ x: 11, y: 11 });
  const span = Math.hypot(a.x - b.x, a.z - b.z);
  if (!(span > 10)) fail(where, `corner-to-corner span ${span.toFixed(2)} too small`);
  console.log(`  arena-expansion: 12x12 board, stride ${PLAYER_MOVE} vs rush ${MONSTER_MOVE}, break-contact kite holds, corner span ${span.toFixed(1)} world units`);
}

/** Real-App proof: a beyond-range tap in move mode moves the hero. */
async function clampedTapUiCheck(): Promise<void> {
  const where = "clamp-ui";
  setSeed(424242);
  const root = document.createElement("div");
  document.body.appendChild(root);
  const exploreFake = { cb: null as ExploreCallbacks | null };
  const exploreFactory = (cb: ExploreCallbacks): ExploreHandle => {
    exploreFake.cb = cb;
    const element = document.createElement("div");
    element.className = "explore3d";
    return {
      element,
      start: () => {}, pause: () => {}, resume: () => {}, dispose: () => {},
      setEncounterActive: () => {}, highlightEvent: () => {}, toast: () => {},
      setHudDistance: () => {},
    };
  };
  const arenaFake = { cb: null as CombatArenaCallbacks | null };
  const markers: { point: { x: number; z: number }; kind: string }[] = [];
  const syncs: { inMelee?: boolean }[] = [];
  const arenaFactory = (cb: CombatArenaCallbacks): CombatArenaHandle => {
    arenaFake.cb = cb;
    const element = document.createElement("div");
    element.className = "combat3d";
    return {
      element,
      start: () => {}, pause: () => {}, resume: () => {}, dispose: () => {},
      lunge: () => {}, hurt: () => {}, fall: () => {},
      syncPositions: (_h, _m, opts) => { syncs.push({ inMelee: opts?.inMelee }); },
      setMoveMode: () => {},
      tapMarker: (point, kind) => { markers.push({ point, kind }); },
    };
  };
  try {
    const app = new App(root, { exploreFactory, exploreSupportedFn: () => true, arenaFactory });
    app.start();
    if (!(await bootAndCreate(root, "Human", "Fighter"))) {
      fail(where, "boot/title/stepped-creation navigation failed");
      return;
    }
    root.querySelector<HTMLElement>("#begin-btn")?.click();
    const faceBtn = () => root.querySelector<HTMLButtonElement>("#face-btn");
    let guard = 0;
    while (guard++ < 80) {
      if (root.querySelector("#trap-continue-btn")) {
        root.querySelector<HTMLElement>("#trap-continue-btn")!.click();
        await sleep(5);
        continue;
      }
      if (root.querySelector("#trap-choice-leave")) {
        root.querySelector<HTMLElement>("#trap-choice-leave")!.click();
        await sleep(5);
        continue;
      }
      if (root.querySelector("#event-continue-btn")) {
        root.querySelector<HTMLElement>("#event-continue-btn")!.click();
        await sleep(5);
        continue;
      }
      if (root.querySelector("#retry-btn")) {
        root.querySelector<HTMLElement>("#retry-btn")!.click();
        steppedBegin(root);
        await sleep(5);
        continue;
      }
      if (faceBtn() && !faceBtn()!.disabled) break;
      exploreFake.cb?.onDistance(20);
      await sleep(5);
    }
    if (!faceBtn() || faceBtn()!.disabled) { fail(where, "no monster pending after walking"); return; }
    exploreFake.cb?.onEncounterZoneEntered();
    await sleep(10);
    const combat = (app as unknown as { combat: Combat | null }).combat;
    if (!combat) { fail(where, "combat did not start"); return; }
    const bannerHidden = () =>
      (root.querySelector<HTMLElement>("#move-banner")?.hidden ?? true) !== false;
    if (bannerHidden()) {
      root.querySelector<HTMLElement>("#move-btn")?.click();
      await sleep(10);
    }
    if (bannerHidden()) { fail(where, "move mode did not engage"); return; }
    if (!root.querySelector("#arena-wrap")?.classList.contains("move-active")) {
      fail(where, "arena-wrap missing .move-active during move mode");
    }
    const before = { ...combat.grid.player };
    const monW = gridToWorld(combat.grid.monster);
    const beforeW = gridToWorld(before);
    const distBefore = Math.hypot(beforeW.x - monW.x, beforeW.z - monW.z);
    // The Danny tap: right on the monster — an illegal cell, and at
    // fight start farther than one move. Old code: journal line only.
    arenaFake.cb?.onGroundTap({ x: monW.x, z: monW.z });
    await sleep(10);
    const after = combat.grid.player;
    if (after.x === before.x && after.y === before.y) {
      fail(where, "hero did not move on a beyond-range tap");
      return;
    }
    const afterW = gridToWorld(after);
    const distAfter = Math.hypot(afterW.x - monW.x, afterW.z - monW.z);
    if (!(distAfter < distBefore)) {
      fail(where, `hero did not close distance (${distBefore.toFixed(2)} -> ${distAfter.toFixed(2)})`);
    }
    const clampedMark = markers.find((mk) => mk.kind === "clamped");
    if (!clampedMark) fail(where, "no amber clamped marker recorded");
    else if (Math.abs(clampedMark.point.x - afterW.x) > 0.01 || Math.abs(clampedMark.point.z - afterW.z) > 0.01) {
      fail(where, "clamped marker is not at the hero's destination");
    }
    if (!markers.some((mk) => mk.kind === "denied")) fail(where, "no red raw-tap marker recorded");
    if (!(root.textContent ?? "").includes("walked as close as you could")) {
      fail(where, "clamped-move journal line missing");
    }
    const lastSync = syncs[syncs.length - 1];
    if (lastSync && lastSync.inMelee !== combat.grid.adjacent()) {
      fail(where, "reach-ring inMelee out of sync after the clamped move");
    }
    console.log("  clamp-ui: beyond-range tap clamped, hero closed distance, markers + journal verified");
  } catch (e) {
    fail(where, `threw: ${(e as Error).message}`);
  } finally {
    root.remove();
  }
}

// ---------------------------------------------------------- layer 3: UI

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------- boot flow navigation
// Dec 25: launch goes loading -> title -> stepped creation (species,
// class, review). These helpers drive that flow the way a player taps
// it — the loading screen skips on tap, so this stays fast even x108.

async function bootToTitle(root: HTMLElement): Promise<boolean> {
  for (let i = 0; i < 200; i++) {
    if (root.querySelector("#new-game-btn")) return true;
    root.querySelector<HTMLElement>("#loading-screen")?.click();
    await sleep(5);
  }
  return !!root.querySelector("#new-game-btn");
}

function steppedClick(root: HTMLElement, sel: string): boolean {
  const el = root.querySelector<HTMLElement>(sel);
  if (!el) return false;
  el.click();
  return true;
}

/** From creation step 1 (fresh, or a death-retry return): Next, Next, Begin. */
function steppedBegin(root: HTMLElement): boolean {
  return (
    steppedClick(root, "#create-next-btn") &&
    steppedClick(root, "#create-next-btn") &&
    steppedClick(root, "#begin-btn")
  );
}

/**
 * Title -> New Game -> pick species (step 1) and class (step 2) ->
 * land on the Review step with Begin visible. Does NOT click Begin:
 * callers check the review preview first, then begin themselves.
 */
async function bootAndCreate(root: HTMLElement, species: string, cls: string): Promise<boolean> {
  if (!(await bootToTitle(root))) return false;
  if (!steppedClick(root, "#new-game-btn")) return false;
  if (!steppedClick(root, `[data-species="${species}"]`)) return false;
  if (!steppedClick(root, "#create-next-btn")) return false;
  if (!steppedClick(root, `[data-class="${cls}"]`)) return false;
  if (!steppedClick(root, "#create-next-btn")) return false;
  return !!root.querySelector("#begin-btn");
}

interface UiResult {
  status: "pass" | "fail";
  monster: string;
  outcome: string;
  detail: string;
}

async function uiCombo(species: string, cls: string, comboIdx: number): Promise<UiResult> {
  const where = `ui ${species}/${cls}`;
  const expected = new Character("Adventurer", species, cls);
  let lastDetail = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    setSeed(500000 + comboIdx * 1000 + attempt * 137);
    const root = document.createElement("div");
    document.body.appendChild(root);
    const q = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel);
    const text = () => root.textContent ?? "";
    const click = (sel: string): boolean => {
      const el = q(sel);
      if (!el) return false;
      (el as HTMLElement).click();
      return true;
    };
    try {
      new App(root, { exploreSupportedFn: () => false }).start();
      // --- boot + stepped creation: portrait + chip + stats (Review step) ---
      if (!(await bootAndCreate(root, species, cls))) throw new Error("boot/creation navigation failed");
      const previewArt = q<HTMLImageElement>("#preview-card .preview-art");
      if (!previewArt || previewArt.src !== SPECIES_ART[species].src) throw new Error("preview portrait is not the species art");
      const chip = q<HTMLImageElement>("#preview-card .class-chip");
      if (!chip || chip.src !== CLASS_ART[cls].src) throw new Error("preview class chip missing/wrong");
      const previewText = q("#preview-card")?.textContent ?? "";
      if (!previewText.includes(`${expected.hp}/${expected.maxHp}`)) throw new Error("preview HP mismatch");
      if (!click("#begin-btn")) throw new Error("begin button missing");
      // --- adventure: portrait (bottom-left) + chip + HP (PoGo layout v2) ---
      const thumb = q<HTMLImageElement>(".portrait-img");
      if (!thumb || thumb.src !== SPECIES_ART[species].src) throw new Error("adventure portrait is not the species art");
      const barChip = q<HTMLImageElement>(".portrait-btn .class-chip");
      if (!barChip || barChip.src !== CLASS_ART[cls].src) throw new Error("adventure class chip missing/wrong");
      if (!(q("#portrait-hp")?.textContent ?? "").match(/^\d+\/\d+$/)) throw new Error("adventure HP text malformed");
      if (!q("#portrait-hp-ring")) throw new Error("adventure portrait HP ring missing");
      if (q(".hero-bar")) throw new Error("hero panel still on the adventure screen");

      // --- walk into combat A ---
      const walkToCombat = async (): Promise<boolean> => {
        let walks = 0;
        while (!q("#attack-btn") && !q("#retry-btn") && walks < 100) {
          // Figure Four trap card (Dec 22): leave the plate, then Continue.
          if (q("#trap-overlay")) {
            if (q("#trap-continue-btn")) {
              if (!click("#trap-continue-btn")) return false;
            } else if (!click("#trap-choice-leave")) return false;
            await sleep(5);
            continue;
          }
          // Event modal (Dec 19): walking is blocked until Continue —
          // dismiss it like a player would, then keep walking.
          if (q("#event-overlay")) {
            if (!click("#event-continue-btn")) return false;
            await sleep(5);
            continue;
          }
          if (!click("#walk-btn")) return false;
          walks++;
          await sleep(5);
        }
        return !!q("#attack-btn");
      };
      if (!(await walkToCombat())) {
        lastDetail = q("#retry-btn") ? "died to a walk event before combat" : "no combat in 100 walks";
        root.remove();
        continue; // retry with a fresh seed
      }
      const monsterName = (q("#mon-label .float-name")?.textContent ?? "").replace("👹", "").trim();
      if (!MONSTERS.includes(monsterName)) throw new Error(`unknown monster label "${monsterName}"`);
      // --- floating labels ---
      const plChip = q<HTMLImageElement>("#pl-label .class-chip");
      if (!plChip || plChip.src !== CLASS_ART[cls].src) throw new Error("combat hero label class chip missing/wrong");
      if (!(q("#mon-label .ac-chip")?.textContent ?? "").match(/🛡️\s*\d+/)) throw new Error("monster AC chip malformed");
      if (!(q("#pl-label .ac-chip")?.textContent ?? "").includes(`${expected.ac}`)) throw new Error("hero AC chip mismatch");
      const plHp0 = q("#pl-hp-text")?.textContent ?? "";
      const mHp = plHp0.match(/^(\d+)\/(\d+)$/);
      if (!mHp || +mHp[2] !== expected.maxHp || +mHp[1] > expected.maxHp) throw new Error(`hero HP label malformed: ${plHp0}`);
      if (!/^\d+$/.test(q("#mon-hp-text")?.textContent ?? "")) throw new Error("monster HP label malformed");
      // --- wheel: contents, bag ---
      if (!click("#hero-hint")) throw new Error("hero hint missing");
      const wheel = q<HTMLElement>("#wheel-menu");
      if (!wheel || wheel.hidden) throw new Error("wheel did not open");
      const actions = [...root.querySelectorAll("[data-wheel]")].map((b) => (b as HTMLElement).dataset["wheel"]);
      for (const a of ["attack", "move", "bag", "flee"]) {
        if (!actions.includes(a)) throw new Error(`wheel missing ${a}`);
      }
      const wantAbility = species === "Dragonborn";
      if (actions.includes("ability") !== wantAbility) {
        throw new Error(`wheel ability slot ${actions.includes("ability") ? "present" : "absent"}, expected ${wantAbility ? "present (Dragonborn)" : "absent at L1"}`);
      }
      if (!click('[data-wheel="bag"]')) throw new Error("wheel bag missing");
      if (q<HTMLElement>("#bag-panel")?.hidden !== false) throw new Error("bag panel did not open");
      if ((q("#bag-drink-btn") as HTMLButtonElement | null)?.disabled !== true) throw new Error("bag drink not disabled at 0 potions");
      click("#bag-close");
      // --- move exercise (step pad in the no-WebGL fallback) ---
      const atkBtn = () => q<HTMLButtonElement>("#attack-btn");
      const inRangeAtOpen = !!atkBtn() && !atkBtn()!.disabled;
      if (!inRangeAtOpen) {
        // Melee opener: combat auto-enters move mode; step toward the foe.
        if (q<HTMLElement>("#move-banner")?.hidden !== false) {
          click("#move-btn");
          await sleep(30);
        }
        if (q<HTMLElement>("#move-banner")?.hidden !== false) throw new Error("move mode banner did not show");
        if (q<HTMLElement>("#move-pad")?.hidden !== false) throw new Error("step pad did not show in fallback");
        if (!click('[data-step="0,-1"]')) throw new Error("step-toward-foe pad button missing");
        await sleep(30);
        if (!text().includes("slip to a new position")) throw new Error("move step was not logged");
        if (q<HTMLElement>("#move-banner")?.hidden !== true) throw new Error("move mode did not exit after stepping");
      } else {
        // Ranged opener: exercise Move anyway — step back, then close the wheel.
        click("#hero-hint");
        if (!click('[data-wheel="move"]')) throw new Error("wheel move missing");
        await sleep(30);
        if (!click('[data-step="0,1"]')) throw new Error("step-back pad button missing");
        await sleep(30);
        if (!text().includes("slip to a new position")) throw new Error("ranged move step was not logged");
      }
      if (!(q<HTMLElement>("#wheel-menu")?.hidden ?? true)) click("#hero-hint"); // close wheel if open

      // --- fight A to the end (attack loop, breath for Dragonborn) ---
      let popSeen = false;
      let breathed = false;
      let polls = 0;
      const popsStaged = () =>
        !!((q("#roll-pop-mon")?.innerHTML ?? "") || (q("#roll-pop-pl")?.innerHTML ?? ""));
      if (popsStaged()) popSeen = true; // monster opening turn may already have popped
      while (!q("#continue-btn") && !q("#retry-btn") && polls < 200) {
        polls++;
        if (popsStaged()) popSeen = true;
        const atk = atkBtn();
        if (!atk) break;
        if (atk.disabled) {
          const moveBtn = q<HTMLButtonElement>("#move-btn");
          if (moveBtn && !moveBtn.disabled) {
            moveBtn.click();
            await sleep(30);
            click('[data-step="0,-1"]');
            await sleep(30);
          } else {
            const wait = q<HTMLButtonElement>("#wait-btn");
            if (wait && !wait.disabled) wait.click();
            await sleep(50);
          }
          continue;
        }
        const breath = q<HTMLButtonElement>("#breath-btn");
        if (species === "Dragonborn" && !breathed && breath && !breath.disabled) {
          breathed = true;
          breath.click();
          await sleep(50);
          continue;
        }
        atk.click();
        await sleep(50);
      }
      if (!q("#continue-btn") && !q("#retry-btn")) throw new Error("fight A never ended");
      // Final check after the killing blow: the last pops are queued and
      // flush over the next few timer ticks — give them a beat, then look.
      // (Run 1 missed exactly this: 1-2 round fights ended before the
      // in-loop check ran again, though the pops were staged correctly.)
      await sleep(250);
      if (popsStaged()) popSeen = true;
      if (!popSeen) throw new Error("no dice popup was ever staged");
      if (species === "Dragonborn" && !breathed) notes.push(`${where}: breath not exercised in UI fight (hero may have died first)`);
      if (species === "Dragonborn" && breathed && !text().includes("Breath Weapon")) throw new Error("breath click produced no Breath Weapon line");
      const died = !!q("#retry-btn");
      if (died) {
        if (q("#pl-hp-text")?.textContent !== `0/${expected.maxHp}`) {
          throw new Error(`defeat HP label is "${q("#pl-hp-text")?.textContent}", expected 0/${expected.maxHp}`);
        }
        if (/NaN|undefined/.test(text())) throw new Error("NaN/undefined in page text at defeat");
        root.remove();
        return { status: "pass", monster: monsterName, outcome: "died in fight A (death floor verified)", detail: "" };
      }
      if (/NaN|undefined/.test(text())) throw new Error("NaN/undefined in page text after fight A");
      // --- combat B: Wait once, then flee ---
      click("#continue-btn");
      if (!(await walkToCombat())) {
        root.remove();
        return { status: "pass", monster: monsterName, outcome: "won fight A; no second combat for flee test", detail: "flee covered in logic layer" };
      }
      const waitBtn = q<HTMLButtonElement>("#wait-btn");
      if (waitBtn && !waitBtn.disabled) {
        waitBtn.click();
        await sleep(60);
        if (!text().includes("hold your ground")) throw new Error("Wait produced no hold-your-ground line");
      }
      let fleeTries = 0;
      while (!q("#continue-btn") && !q("#retry-btn") && fleeTries < 15) {
        if (!click("#flee-btn")) break;
        await sleep(50);
        fleeTries++;
      }
      if (!q("#continue-btn") && !q("#retry-btn")) throw new Error("flee fight never ended");
      if (q("#continue-btn") && !text().includes("slip away")) throw new Error("flee ended without the slip-away line");
      if (/NaN|undefined/.test(text())) throw new Error("NaN/undefined in page text after flee");
      root.remove();
      return {
        status: "pass", monster: monsterName,
        outcome: q("#retry-btn") ? "won A; died fleeing B" : "won A; fled B",
        detail: "",
      };
    } catch (e) {
      lastDetail = (e as Error).message;
      root.remove();
      // Hard UI errors are real failures, not seed luck — don't retry them away.
      break;
    }
  }
  fail(where, lastDetail || "failed all attempts");
  return { status: "fail", monster: "", outcome: "", detail: lastDetail };
}

// ------------------------------------------------------------------ run

async function main(): Promise<void> {
  const started = Date.now();
  console.log("--- layer 1: logic matrix (108 combos x 3 monsters, + L2 fights) ---");
  const logicStats: Record<string, { wins: number; losses: number; timeouts: number }> = {};
  for (const m of MONSTERS) logicStats[m] = { wins: 0, losses: 0, timeouts: 0 };
  let idx = 0;
  for (const species of SPECIES) {
    for (const cls of CLASSES) {
      idx++;
      for (const m of MONSTERS) {
        const out = simFight(species, cls, m, 700000 + idx * 100 + MONSTERS.indexOf(m), false);
        if (out.result === "win") logicStats[m].wins++;
        else if (out.result === "loss") logicStats[m].losses++;
        else logicStats[m].timeouts++;
      }
      simFight(species, cls, "Dire Wolf", 800000 + idx, true); // L2 exercise, outcome uncounted
      targetedChecks(species, cls, 900000 + idx);
    }
  }
  for (const m of MONSTERS) {
    const s = logicStats[m];
    console.log(`  vs ${m}: ${s.wins} wins / ${s.losses} losses / ${s.timeouts} timeouts (of 108)`);
  }
  console.log(`  logic failures so far: ${failures.length}`);

  console.log("--- layer 2: 3D builders + art data (108 avatars, 3 monsters) ---");
  builderChecks();
  console.log(`  builder failures so far: ${failures.length}`);

  console.log("--- layer 4: combat fix round 2 (camera fit + clamped moves) + Dec 23 arena expansion ---");
  const failuresBeforeRound2 = failures.length;
  framingChecks();
  clampChecks();
  arenaExpansionChecks();
  await clampedTapUiCheck();
  round2Failures = failures.length - failuresBeforeRound2;
  console.log(`  round-2 failures: ${round2Failures}`);

  console.log("--- layer 3: UI matrix (108 jsdom playthroughs) ---");
  const uiResults = new Map<string, UiResult>();
  idx = 0;
  for (const species of SPECIES) {
    for (const cls of CLASSES) {
      idx++;
      const r = await uiCombo(species, cls, idx);
      uiResults.set(`${species}|${cls}`, r);
      console.log(`  [${idx}/108] ${species} ${cls}: ${r.status}${r.status === "pass" ? ` (vs ${r.monster} — ${r.outcome})` : ` — ${r.detail}`}`);
    }
  }

  // ------------------------------------------------------------- report
  const uiPass = [...uiResults.values()].filter((r) => r.status === "pass").length;
  const lines: string[] = [];
  lines.push("# Combo playtest — all 108 species × class heroes");
  lines.push("");
  lines.push("Date: Fri Dec 18, 2026 · Harness: `npm run combotest` (`src/combotest.ts`)");
  lines.push("Requested by Danny: graphics look good, no time to hand-play each combo — agent runs them all, then push.");
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- Logic matrix: 108 combos × 3 monsters at level 1, plus a level-2 fight vs Dire Wolf and targeted checks (breath fizzle/refund, ability range-gating, flee loop, potion) per combo.`);
  for (const m of MONSTERS) {
    const s = logicStats[m];
    lines.push(`  - vs ${m}: ${s.wins} wins / ${s.losses} losses / ${s.timeouts} timeouts of 108`);
  }
  lines.push(`- Builders: 108 hero avatars + 3 monster avatars built headlessly; all portraits verified as inlined webp data.`);
  lines.push(`- UI matrix: ${uiPass}/108 combos passed a full jsdom playthrough (creation → adventure → combat A fought to the end → combat B wait + flee).`);
  lines.push(`- Round-2 combat fix (Dec 19): fitted-camera NDC margins asserted for 3 monsters x 5 position scenarios x 5 aspects x move on/off; clamped-destination picker unit checks; real-App beyond-range tap test. Round-2 failures: ${round2Failures}.`);
  lines.push(`- Total failures: ${failures.length}`);
  lines.push("");
  lines.push("## UI matrix (per combo)");
  lines.push("");
  lines.push(`| Species | ${CLASSES.join(" | ")} |`);
  lines.push(`| --- | ${CLASSES.map(() => "---").join(" | ")} |`);
  for (const species of SPECIES) {
    const cells = CLASSES.map((cls) => {
      const r = uiResults.get(`${species}|${cls}`)!;
      return r.status === "pass" ? "✅" : "❌";
    });
    lines.push(`| ${species} | ${cells.join(" | ")} |`);
  }
  lines.push("");
  lines.push("Combat A monster + outcome per combo:");
  lines.push("");
  for (const species of SPECIES) {
    for (const cls of CLASSES) {
      const r = uiResults.get(`${species}|${cls}`)!;
      lines.push(`- ${species} ${cls}: ${r.status === "pass" ? `vs ${r.monster} — ${r.outcome}` : `FAIL — ${r.detail}`}`);
    }
  }
  lines.push("");
  lines.push("## Failures");
  lines.push("");
  if (failures.length === 0) lines.push("None.");
  else for (const f of failures) lines.push(`- ${f}`);
  lines.push("");
  lines.push("## Notes");
  lines.push("");
  if (notes.length === 0) lines.push("None.");
  else for (const n of notes) lines.push(`- ${n}`);
  lines.push("");
  lines.push(`Runtime: ${Math.round((Date.now() - started) / 1000)}s`);
  lines.push("");
  writeFileSync("feedback-push/combo-playtest-dec18.md", lines.join("\n"));
  console.log(`\nreport written: feedback-push/combo-playtest-dec18.md`);
  console.log(`failures: ${failures.length}`);
  if (failures.length) {
    for (const f of failures.slice(0, 40)) console.log(`  FAIL ${f}`);
    process.exitCode = 1;
  }
  console.log(failures.length ? "\nCOMBOTEST: FAILURES PRESENT" : "\nCOMBOTEST: ALL GREEN");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
