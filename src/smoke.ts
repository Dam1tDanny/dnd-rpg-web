// Node smoke test for the DOM-free game logic (src/game/*).
// Run with: npm run smoke
//
// It seeds the RNG, creates heroes, fights hundreds of combats, and walks
// the engine — then prints win rates and sanity checks. A Fighter should
// beat a Goblin Scout most of the time; the Dire Wolf should be a real
// threat; no Owlbear may appear before 600m of walking.

import { setSeed } from "./game/rng.js";
import { Character } from "./game/character.js";
import { Combat } from "./game/combat.js";
import { AdventureEngine } from "./game/engine.js";
import { FigureFourTrap, FIGURE_FOUR } from "./game/trap.js";
import { ENCOUNTER_TABLES, getBiomeMonster, type Monster } from "./game/registries.js";
import { rollVictoryLoot, upgradePossible } from "./game/loot.js";
import { BattleGrid, chebyshev, PLAYER_MOVE } from "./game/grid.js";

function makeMonster(name: string): Monster {
  const def = ENCOUNTER_TABLES["Forest"].find((m) => m.name === name);
  if (!def) throw new Error(`unknown monster ${name}`);
  return {
    name: def.name, cr: def.cr, hp: def.base_hp, maxHp: def.base_hp, ac: def.ac,
    dex_mod: def.dex_mod, attack_bonus: def.attack_bonus,
    damage_dice_sides: def.damage_sides, damage_bonus: def.damage_bonus,
  };
}

function winRate(species: string, cls: string, monsterName: string, n: number): number {
  let wins = 0;
  for (let seed = 0; seed < n; seed++) {
    setSeed(10000 + seed);
    const player = new Character("TestHero", species, cls);
    const combat = new Combat(player, makeMonster(monsterName));
    combat.start();
    // Monster opening turn when it wins initiative (mirrors the UI).
    if (!combat.playerFirst) combat.monsterAttack();
    let guard = 0;
    while (!combat.over && guard++ < 200) {
      // Dragonborn fires the breath weapon on round one — but breath is a
      // short cone, so a melee hero strides into range first.
      if (species === "Dragonborn" && combat.round === 0) {
        if (!combat.grid.adjacent()) combat.strideTowardMonster();
        combat.breathWeapon();
      } else {
        closeAndStrike(combat);
      }
      if (!combat.over) combat.monsterAttack();
    }
    if (combat.over && combat.playerWon) wins++;
  }
  return wins / n;
}

/**
 * Play the grid the way a sensible player would: melee heroes stride into
 * range before swinging; ranged heroes (bow/spell weapons) shoot from
 * wherever they stand.
 */
function closeAndStrike(combat: Combat): void {
  if (!combat.playerRanged() && !combat.grid.adjacent()) {
    combat.strideTowardMonster();
  }
  combat.playerAttack();
}

function check(label: string, cond: boolean): void {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) process.exitCode = 1;
}

console.log("--- combat win rates (300 fights each) ---");
const fighterGoblin = winRate("Human", "Fighter", "Goblin Scout", 300);
const fighterWolf = winRate("Human", "Fighter", "Dire Wolf", 300);
const wizardGoblin = winRate("Human", "Wizard", "Goblin Scout", 300);
const barbWolf = winRate("Half-Orc", "Barbarian", "Dire Wolf", 300);
const dragonbornGoblin = winRate("Dragonborn", "Fighter", "Goblin Scout", 300);
console.log(`Human Fighter vs Goblin Scout:      ${(fighterGoblin * 100).toFixed(0)}%`);
console.log(`Human Fighter vs Dire Wolf:         ${(fighterWolf * 100).toFixed(0)}%`);
console.log(`Human Wizard vs Goblin Scout:       ${(wizardGoblin * 100).toFixed(0)}%`);
console.log(`Half-Orc Barbarian vs Dire Wolf:    ${(barbWolf * 100).toFixed(0)}%`);
console.log(`Dragonborn Fighter vs Goblin Scout: ${(dragonbornGoblin * 100).toFixed(0)}%`);

check("Fighter beats Goblin Scout most of the time (>60%)", fighterGoblin > 0.6);
check("Dire Wolf is a real threat to a Fighter (<60%)", fighterWolf < 0.6);
check("Wizard is fragile but not hopeless vs Goblin (>20%)", wizardGoblin > 0.2);

console.log("--- potions: glass-cannon survivability ---");
// Simple potion AI: chug when at half HP or below, if any are left.
// Drinking is a SWIFT action (bonus action): you quaff and still attack,
// so the sim drinks and attacks in the same round. The hero "buys"
// 3 potions up front (30g ≈ 2-3 goblin kills of saving).
function winRateWithPotions(species: string, cls: string, monsterName: string, n: number, potions: number): number {
  let wins = 0;
  for (let seed = 0; seed < n; seed++) {
    setSeed(20000 + seed);
    const player = new Character("TestHero", species, cls);
    player.potions = potions;
    const combat = new Combat(player, makeMonster(monsterName));
    combat.start();
    if (!combat.playerFirst) combat.monsterAttack();
    let guard = 0;
    while (!combat.over && guard++ < 200) {
      if (species === "Dragonborn" && combat.round === 0) {
        if (!combat.grid.adjacent()) combat.strideTowardMonster();
        combat.breathWeapon();
      } else {
        // Swift quaff first, then the normal attack.
        if (player.potions > 0 && player.hp <= player.maxHp / 2) combat.drinkPotion();
        closeAndStrike(combat);
      }
      if (!combat.over) combat.monsterAttack();
    }
    if (combat.over && combat.playerWon) wins++;
  }
  return wins / n;
}

const wizardGoblinPotions = winRateWithPotions("Human", "Wizard", "Goblin Scout", 300, 3);
const wizardWolfPotions = winRateWithPotions("Human", "Wizard", "Dire Wolf", 300, 3);
const fighterWolfPotions = winRateWithPotions("Human", "Fighter", "Dire Wolf", 300, 3);
console.log(`Human Wizard (3 potions) vs Goblin Scout: ${(wizardGoblinPotions * 100).toFixed(0)}% (was ${(wizardGoblin * 100).toFixed(0)}%)`);
console.log(`Human Wizard (3 potions) vs Dire Wolf:    ${(wizardWolfPotions * 100).toFixed(0)}%`);
console.log(`Human Fighter (3 potions) vs Dire Wolf:  ${(fighterWolfPotions * 100).toFixed(0)}% (was ${(fighterWolf * 100).toFixed(0)}%)`);
// Design note: a turn-cost heal mathematically cannot fix the L1 wizard
// (it trades a ~3.25-damage attack for ~3 net HP while the goblin deals
// ~3.85 unanswered — simmed at 42% -> 42%). Swift potions + the level-2
// kit (a L2 wizard alone goes 42% -> 87% on HP) are the glass-cannon fix.
check("Potions meaningfully help the Wizard vs Goblin (>50%)", wizardGoblinPotions > 0.5);
check("Potions don't make the Fighter unkillable vs Wolf (<80%)", fighterWolfPotions < 0.8);

console.log("--- flee mechanics ---");
// DEX vs DEX: chance = 50% + 5%/point of difference, clamped 20-90%.
// Human Rogue: DEX mod +1. Goblin Scout: dex_mod 2 -> 45% expected.
let fled = 0;
let fleeDeaths = 0;
const FLEE_N = 1000;
for (let seed = 0; seed < FLEE_N; seed++) {
  setSeed(30000 + seed);
  const player = new Character("TestHero", "Human", "Rogue");
  const combat = new Combat(player, makeMonster("Goblin Scout"));
  combat.start();
  combat.flee();
  if (combat.fled) fled++;
  else if (combat.over && !combat.playerWon) fleeDeaths++;
}
const fleeRate = fled / FLEE_N;
console.log(`Human Rogue flee vs Goblin Scout: ${(fleeRate * 100).toFixed(1)}% fled (expected ~45%), ${fleeDeaths} died on failed attempts`);
check("Flee rate near the 45% formula (35-55%)", fleeRate > 0.35 && fleeRate < 0.55);

console.log("--- hidden position model (ex-grid) ---");
{
  const g = new BattleGrid();
  check("fight opens at distance 9", g.distance() === 9);
  check("tokens not adjacent at start", !g.adjacent());
  check("chebyshev counts diagonals as 1", chebyshev({ x: 0, y: 0 }, { x: 1, y: 1 }) === 1);
  const reach = g.playerReachable();
  check("hero has legal destinations", reach.length > 0);
  check(
    `all destinations within ${PLAYER_MOVE} squares`,
    reach.every((c) => chebyshev(g.player, c) <= PLAYER_MOVE)
  );
  check(
    "can't move onto the monster's square",
    !reach.some((c) => c.x === g.monster.x && c.y === g.monster.y)
  );
  check("illegal move rejected", !g.movePlayerTo(g.monster.x, g.monster.y));
  check("cross-board teleport rejected", !g.movePlayerTo(0, 0));
  const dest = reach[0];
  check("legal move accepted", g.movePlayerTo(dest.x, dest.y));
  check("token actually moved", g.player.x === dest.x && g.player.y === dest.y);
}
{
  // The hero strides 5, the monster rushes 4: a pure runner is faster in
  // the open, but the 12x12 board's corners close in and it gets caught.
  const g = new BattleGrid();
  let turns = 0;
  while (!g.adjacent() && turns < 30) {
    const dests = g.playerReachable();
    dests.sort((a, b) => chebyshev(b, g.monster) - chebyshev(a, g.monster));
    const best = dests[0];
    g.movePlayerTo(best.x, best.y);
    g.moveMonster();
    turns++;
  }
  check("monster eventually catches a fleeing hero", g.adjacent());
  console.log(`  caught the runner after ${turns} turns`);
}
{
  // Kiting is real: sprinting away denies the monster its opening attack.
  const g = new BattleGrid();
  const dests = g.playerReachable();
  dests.sort((a, b) => chebyshev(b, g.monster) - chebyshev(a, g.monster));
  g.movePlayerTo(dests[0].x, dests[0].y);
  const closed = g.moveMonster();
  check("kiting hero denies the turn-1 attack", closed && !g.adjacent());
}
{
  // Dec 23 arena expansion, Danny's exact complaint: a ranged hero who is
  // already ENGAGED (monster standing next to them) breaks contact with
  // one full stride — and the monster's whole turn (4-square rush) cannot
  // put it back in melee range. Before the expansion (stride 3 vs rush 4)
  // this was impossible from adjacency.
  const g = new BattleGrid();
  g.player = { x: 5, y: 6 };
  g.monster = { x: 5, y: 5 };
  check("kite setup starts adjacent", g.adjacent());
  const dests = g.playerReachable();
  dests.sort((a, b) => chebyshev(b, g.monster) - chebyshev(a, g.monster));
  g.movePlayerTo(dests[0].x, dests[0].y);
  check("breaking contact opens 6 squares", g.distance() === 6);
  const closed = g.moveMonster();
  check("monster's full rush can't regain melee after a break-contact stride", closed && !g.adjacent());
  check("monster ends its rush 2 squares out", g.distance() === 2);
}
console.log("--- position model x combat integration ---");
{
  setSeed(11);
  const p = new Character("T", "Human", "Fighter"); // Greatsword: melee
  const c = new Combat(p, makeMonster("Goblin Scout"));
  c.start();
  check("Fighter is melee", !c.playerRanged());
  check("melee hero opens out of range", !c.playerInRange());
  const d0 = c.grid.distance();
  check("stride closes distance", c.strideTowardMonster() && c.grid.distance() < d0);
  check("one move per round", !c.strideTowardMonster());
  c.monsterAttack(); // monster rushes in; the hero's movement refreshes
  check("monster reached melee", c.grid.adjacent());
  check("hero in range after the exchange", c.playerInRange());
}
{
  // Breath weapon is a short cone: fizzling at range never consumes it.
  setSeed(12);
  const d = new Character("T", "Dragonborn", "Fighter");
  const c = new Combat(d, makeMonster("Goblin Scout"));
  c.start();
  const lines = c.breathWeapon();
  check("breath fizzles out of range", lines.join(" ").includes("Too far") && !d.breathWeaponUsed);
  check("breath still available after fizzle", !d.breathWeaponUsed);
}
{
  // Melee abilities are range-gated and refunded, not spent.
  setSeed(13);
  const f = new Character("T", "Human", "Fighter");
  f.gainXp(100); // level 2 -> Action Surge
  const c = new Combat(f, makeMonster("Goblin Scout"));
  c.start();
  const lines = c.useAbility("action_surge");
  check(
    "melee ability refunded out of range",
    lines.join(" ").includes("Too far") && !f.abilitiesUsed.has("action_surge")
  );
  // Ranged classes and ranged spells ignore distance.
  const w = new Character("T", "Human", "Wizard"); // Fire Bolt Cantrip
  const c2 = new Combat(w, makeMonster("Goblin Scout"));
  c2.start();
  check("Wizard strikes from anywhere", c2.playerRanged() && c2.playerInRange());
  const b = new Character("T", "Human", "Bard"); // Rapier, but Vicious Mockery is a ranged spell
  b.gainXp(100);
  const c3 = new Combat(b, makeMonster("Goblin Scout"));
  c3.start();
  check("Vicious Mockery works at range", c3.abilityInRange("vicious_mockery"));
  check("Bard's rapier still needs adjacency", !c3.playerInRange());
}
{
  // Regression: the opening-round soft-lock. A melee hero who moves first
  // strides to distance 3 and can't attack — the fight must still advance
  // (the monster closes on its turn) instead of freezing with no legal move.
  setSeed(21);
  const p = new Character("T", "Human", "Fighter");
  const c = new Combat(p, makeMonster("Goblin Scout"));
  c.start();
  c.strideTowardMonster();
  const fizzle = c.playerAttack();
  check("out-of-range attack fizzles without advancing the round", fizzle.join(" ").includes("Too far") && c.round === 0);
  c.monsterAttack();
  check("monster closed the distance on its turn", c.grid.adjacent());
  check("hero can attack now", c.playerInRange());
  // And movement refreshes every round — no movement lock.
  const p2 = new Character("T", "Human", "Fighter");
  const c2 = new Combat(p2, makeMonster("Goblin Scout"));
  c2.start();
  c2.strideTowardMonster();
  c2.monsterAttack();
  check("movement refreshes after the monster's turn", c2.moveDestinations().length > 0);
}

console.log("--- XP and levels ---");
// Grind goblins the way a player would: fight, victory (loot + XP), repeat.
// This section tests PROGRESSION math, not survival — so the grinder rests
// to full HP between fights. (Without that, it can die mid-grind and the
// test would measure luck instead of the XP curve.)
setSeed(99);
const grinder = new Character("Grinder", "Human", "Fighter");
let kills = 0;
let leveledTo2 = false;
for (let i = 0; i < 12; i++) {
  // Revive + rest between fights: this section tests XP math, not survival.
  // (A Fighter still loses ~17% of goblin fights, so a death must not end
  // the grind or the test measures luck instead of the XP curve.)
  grinder.hp = grinder.maxHp;
  const combat = new Combat(grinder, makeMonster("Goblin Scout"));
  combat.start();
  if (!combat.playerFirst) combat.monsterAttack();
  let guard = 0;
  while (!combat.over && guard++ < 200) {
    closeAndStrike(combat);
    if (!combat.over) combat.monsterAttack();
  }
  if (combat.playerWon) {
    kills++;
    combat.victoryLines(); // awards gold + XP, may level up
    if (grinder.level >= 2) leveledTo2 = true;
  }
}
console.log(`after ${kills} goblin kills: level ${grinder.level}, ${grinder.xp} XP, max HP ${grinder.maxHp}, abilities: ${grinder.availableAbilities().map((a) => a.name).join(", ") || "none"}`);
check("Level 2 reached within a dozen goblin kills", leveledTo2);
// The grinder never spends abilities, so level 2+ means the button is live.
check("Level 2 grants a combat ability button", grinder.level < 2 || grinder.availableAbilities().length === 1);
// Max HP must have grown by hit die + CON on the level-up.
check("Level-up grew max HP (Fighter d10 + CON)", grinder.maxHp > 11);

// Every class gets a level-2 button: spot-check all 12 directly.
const classes = ["Fighter", "Barbarian", "Rogue", "Wizard", "Cleric", "Paladin", "Ranger", "Warlock", "Druid", "Monk", "Bard", "Sorcerer"];
const missing = classes.filter((c) => {
  const p = new Character("T", "Human", c);
  p.gainXp(100);
  return p.availableAbilities().length === 0;
});
check(`all 12 classes unlock a level-2 ability (${missing.length} missing)`, missing.length === 0);
if (missing.length) console.log(`  missing: ${missing.join(", ")}`);

// Once-per-combat: using the ability spends it for this fight only.
setSeed(5);
const spender = new Character("T", "Human", "Fighter");
spender.gainXp(100);
const c2 = new Combat(spender, makeMonster("Goblin Scout"));
c2.start();
check("ability available at fight start", spender.availableAbilities().length === 1);
c2.grid.player = { x: 5, y: 2 }; // sparring distance: right next to the monster
c2.useAbility("action_surge");
check("ability spent after use", spender.availableAbilities().length === 0);
const c3 = new Combat(spender, makeMonster("Goblin Scout"));
c3.start();
check("ability refreshes next fight", spender.availableAbilities().length === 1);

console.log("--- depth gating ---");
setSeed(7);
const shallowNames = new Set<string>();
for (let i = 0; i < 400; i++) {
  const m = getBiomeMonster("Forest", 100);
  if (m) shallowNames.add(m.name);
}
const deepNames = new Set<string>();
for (let i = 0; i < 400; i++) {
  const m = getBiomeMonster("Forest", 900);
  if (m) deepNames.add(m.name);
}
console.log(`shallow (<600m) pool: ${[...shallowNames].join(", ")}`);
console.log(`deep (900m) pool:     ${[...deepNames].join(", ")}`);
check("No Owlbear before 600m", !shallowNames.has("Owlbear"));
check("Owlbear appears in the deep wilds", deepNames.has("Owlbear"));

console.log("--- engine walk simulation (immortal hero, tests the machinery) ---");
setSeed(42);
const hero = new Character("Walker", "Human", "Fighter");
const engine = new AdventureEngine(hero);
let encounters = 0;
let events = 0;
let crashed = false;
try {
  for (let i = 0; i < 60; i++) {
    hero.hp = hero.maxHp; // immortal: we test triggering, not survival
    const { lines, monster } = engine.walk(80);
    if (lines.length === 0) throw new Error("walk produced no log lines");
    if (monster) {
      encounters++;
      // Auto-fight it the way the UI would.
      const combat = new Combat(hero, monster);
      combat.start();
      if (!combat.playerFirst) combat.monsterAttack();
      let guard = 0;
      while (!combat.over && guard++ < 200) {
        closeAndStrike(combat);
        if (!combat.over) combat.monsterAttack();
      }
      if (combat.playerWon) combat.victoryLines();
    } else if (lines.some((l) => l.includes("Resolving encounter"))) {
      events++;
    }
  }
} catch (e) {
  crashed = true;
  console.error(e);
}
console.log(`walked ${engine.totalDistance}m, ${encounters} combats, ${events} events, hero HP ${hero.hp}/${hero.maxHp}, gold ${hero.gold}`);
check("60 walks ran without crashing", !crashed);
check("encounters actually triggered", encounters > 0);
check("environmental events actually triggered", events > 0);

// --- Structured event presentation (Dec 19 playtest: trapped chests and
// rune encounters resolved as journal text only and could pass unnoticed).
// Every environmental event must surface on WalkResult.event with modal
// copy and before/after numbers that match the hero's actual state.
{
  setSeed(20261219);
  const seer = new Character("Seer", "Human", "Fighter");
  const eng = new AdventureEngine(seer);
  const kinds = new Set<string>();
  let structured = 0;
  let consistent = true;
  for (let i = 0; i < 600 && kinds.size < 3; i++) {
    const hpB = seer.hp;
    const goldB = seer.gold;
    seer.hp = seer.maxHp; // stay alive; snapshots below use post-top-up state
    const hpSnap = seer.hp;
    const r = eng.walk(80);
    if (r.monster) {
      const combat = new Combat(seer, r.monster);
      combat.start();
      if (!combat.playerFirst) combat.monsterAttack();
      let guard = 0;
      while (!combat.over && guard++ < 200) {
        closeAndStrike(combat);
        if (!combat.over) combat.monsterAttack();
      }
      if (combat.playerWon) combat.victoryLines();
      if (r.event) consistent = false; // a walk is an event OR a monster
      continue;
    }
    if (!r.event) continue;
    structured++;
    kinds.add(r.event.kind);
    if (!r.event.title || !r.event.description || !r.event.outcome) consistent = false;
    if (r.event.hpBefore !== hpSnap || r.event.goldBefore !== goldB) consistent = false;
    if (r.event.hpAfter !== seer.hp || r.event.goldAfter !== seer.gold) consistent = false;
    if (r.event.kind === "trapped_chest" && r.event.tone === "harm" && !(r.event.hpAfter < r.event.hpBefore)) consistent = false;
    if (r.event.kind === "trapped_chest" && r.event.tone === "benefit" && !(r.event.goldAfter > r.event.goldBefore)) consistent = false;
    if (r.event.kind === "mysterious_fountain" && r.event.tone === "benefit" && r.event.hpAfter !== seer.maxHp) consistent = false;
    void hpB;
  }
  check("all three event kinds surface structured WalkEvent data", kinds.size === 3);
  check("event modal data matches actual HP/gold before and after", consistent && structured >= 3);
}

// --- Death by walk-event damage (Dec 17 playtest: HP hit -11/8 and the
// hero kept walking). Overkill floors at 0, Half-Orc endurance still
// saves once, and the engine reports the death + refuses further walks.
{
  const monk = new Character("Doomed", "Dragonborn", "Monk");
  monk.hp = 3;
  monk.takeDamage(6); // spring needle overkill
  check("overkill damage floors HP at 0 (never negative)", monk.hp === 0 && monk.dead);

  const orc = new Character("Stubborn", "Half-Orc", "Fighter");
  orc.hp = 2;
  orc.takeDamage(9);
  check("Half-Orc Relentless Endurance still drops to 1 HP", orc.hp === 1 && !orc.dead);
  orc.takeDamage(9);
  check("second lethal hit kills the Half-Orc at 0 HP", orc.hp === 0 && orc.dead);

  // A 1-HP hero walking into events eventually dies to one, and the
  // engine surfaces playerDied instead of walking on.
  let diedByEvent = false;
  for (let seed = 0; seed < 40 && !diedByEvent; seed++) {
    setSeed(777000 + seed);
    const frail = new Character("Frail", "Dragonborn", "Monk");
    frail.hp = 1;
    const eng = new AdventureEngine(frail);
    for (let i = 0; i < 60; i++) {
      const r = eng.walk(80);
      if (r.playerDied) {
        diedByEvent = frail.hp === 0 && r.monster === null;
        const distAtDeath = eng.totalDistance;
        const after = eng.walk(80);
        check("dead hero cannot keep walking", after.playerDied && eng.totalDistance === distAtDeath);
        break;
      }
      frail.hp = Math.min(frail.hp, 1); // stay frail; fountain heals would mask it
      if (frail.hp > 1) frail.hp = 1;
    }
  }
  check("walk-event damage at low HP kills and ends the run", diedByEvent);
}

// --- Figure Four Collapse the Floor trap (Dec 22: a real trap the
// player navigates, not a one-roll event). Source numbers are Danny's
// PDF: Perception/Investigation DC 14, squeeze DC 10, save DC 15 at
// the plate, 6d6 on a failed save. Checks roll on the matching ability
// mods and the fall goes through takeDamage like all other damage.
{
  console.log("--- figure four trap (interactive encounter) ---");
  check(
    "trap DCs match the source (14/14/10, save 15, 6d6)",
    FIGURE_FOUR.perceptionDc === 14 &&
      FIGURE_FOUR.investigationDc === 14 &&
      FIGURE_FOUR.squeezeDc === 10 &&
      FIGURE_FOUR.saveDc === 15 &&
      FIGURE_FOUR.fallDice === 6 &&
      FIGURE_FOUR.fallSides === 6
  );

  // Opening offer: inspect / study / ease / shove / leave, unresolved.
  setSeed(4242);
  const scout = new Character("Scout", "Human", "Rogue");
  const t0 = new FigureFourTrap(scout);
  const openIds = t0.view().choices.map((c) => c.id);
  check(
    "trap opens with inspect/study/ease/shove/leave choices",
    ["inspect", "study", "ease", "shove", "leave"].every((id) => openIds.includes(id as never)) &&
      !t0.done &&
      t0.view().checkLine === null
  );

  // Walking away ends it cleanly: not passed, no damage.
  const left = t0.choose("leave");
  check(
    "leaving the plate ends the encounter unharmed",
    left.done && !left.passed && !left.playerDied && scout.hp === scout.maxHp && t0.view().choices.length === 0
  );

  // The careful path across seeds: study until the mechanism is known
  // (retries allowed), ease to half-open, squeeze until through. A
  // clean run takes NO damage — restraint is the intended solve.
  let cleanRuns = 0;
  for (let seed = 0; seed < 40; seed++) {
    setSeed(91000 + seed);
    const hero = new Character("Careful", "Elf", "Rogue");
    const trap = new FigureFourTrap(hero);
    let guard = 0;
    while (trap.view().choices.some((c) => c.id === "study") && guard++ < 40) trap.choose("study");
    // Study may or may not have landed; easing blind must still work.
    trap.choose("ease");
    const halfIds = trap.view().choices.map((c) => c.id);
    if (!halfIds.includes("squeeze")) continue;
    guard = 0;
    let step = trap.choose("squeeze");
    while (!step.done && guard++ < 60) step = trap.choose("squeeze");
    if (step.done && step.passed && hero.hp === hero.maxHp) cleanRuns++;
  }
  check("careful path (ease + squeeze) gets through unharmed", cleanRuns >= 20);

  // Investigation success removes the study choice and teaches the
  // half-open secret in the description.
  {
    let taught = false;
    for (let seed = 0; seed < 60 && !taught; seed++) {
      setSeed(95000 + seed);
      const hero = new Character("Scholar", "Human", "Wizard");
      const trap = new FigureFourTrap(hero);
      let guard = 0;
      while (guard++ < 40) {
        trap.choose("study");
        if (!trap.view().choices.some((c) => c.id === "study")) {
          taught = trap.view().description.includes("PAST half-open");
          break;
        }
      }
    }
    check("investigation success teaches the half-open secret", taught);
  }

  // The shove across seeds: the trap trips, the DC 15 save decides.
  // Success = through unharmed; failure = 6d6 through takeDamage
  // (HP drops, or the fall kills / Half-Orc-style saves apply inside
  // takeDamage). Both outcomes must occur.
  let saveMade = 0;
  let saveFailed = 0;
  for (let seed = 0; seed < 60; seed++) {
    setSeed(97000 + seed);
    const hero = new Character("Bold", "Human", "Fighter");
    const trap = new FigureFourTrap(hero);
    const step = trap.choose("shove");
    if (!step.done) continue;
    if (step.passed && hero.hp === hero.maxHp && !step.playerDied) saveMade++;
    else if (hero.hp < hero.maxHp || step.playerDied) saveFailed++;
  }
  check("shoving trips the trap; the DC 15 save decides (both outcomes seen)", saveMade > 0 && saveFailed > 0);

  // A fall that kills ends the run through the trap, and a Half-Orc's
  // Relentless Endurance still saves them inside takeDamage.
  {
    let orcSaved = false;
    for (let seed = 0; seed < 80 && !orcSaved; seed++) {
      setSeed(99000 + seed);
      const orc = new Character("Stubborn", "Half-Orc", "Fighter");
      orc.hp = 4; // any failed save is lethal without the trait
      const trap = new FigureFourTrap(orc);
      const step = trap.choose("shove");
      if (step.done && !step.playerDied && orc.hp === 1 && orc.relentlessEnduranceUsed) orcSaved = true;
    }
    check("lethal fall triggers Half-Orc Relentless Endurance (drops to 1 HP)", orcSaved);
  }

  // Engine integration: walking surfaces the trap as WalkResult.trap,
  // mutually exclusive with event/monster, and never pre-resolved.
  {
    let trapWalks = 0;
    let exclusive = true;
    for (let seed = 0; seed < 30 && trapWalks < 3; seed++) {
      setSeed(120000 + seed);
      const hero = new Character("Walker", "Human", "Fighter");
      const eng = new AdventureEngine(hero);
      for (let i = 0; i < 200 && trapWalks < 3; i++) {
        hero.hp = hero.maxHp;
        const r = eng.walk(80);
        if (r.trap) {
          trapWalks++;
          if (r.event !== null || r.monster !== null) exclusive = false;
          if (r.trap.done) exclusive = false; // must arrive unresolved
          r.trap.choose("leave");
        }
      }
    }
    check("engine surfaces the figure four as an unresolved WalkResult.trap", trapWalks >= 3 && exclusive);
  }
}

console.log("--- encounter pacing (Dec 26 rework: no more 800m droughts) ---");
{
  // Simulate long walks in 40m chunks (the 3D explore chunk size) with
  // an immortal hero; record the distance between monster spawns.
  const gaps: number[] = [];
  for (let seed = 0; seed < 60; seed++) {
    setSeed(555000 + seed);
    const hero = new Character("Pacer", "Human", "Fighter");
    const eng = new AdventureEngine(hero);
    let sinceMonster = 0;
    for (let d = 0; d < 20000; d += 40) {
      hero.hp = hero.maxHp;
      const r = eng.walk(40);
      sinceMonster += 40;
      if (r.monster) {
        gaps.push(sinceMonster);
        sinceMonster = 0;
      }
      if (r.trap) r.trap.choose("leave");
    }
  }
  const maxGap = Math.max(...gaps);
  const meanGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  console.log(`monster gaps over ${gaps.length} encounters: mean ${meanGap.toFixed(0)}m, max ${maxGap}m`);
  check("pity cap holds: no gap over 360m (320 cap + one 40m chunk)", maxGap <= 360);
  check("typical spacing lands in the 140–320m band", meanGap >= 140 && meanGap <= 320);
}

console.log("--- new monsters (CR 1/8–1/4 roster, Dec 26) ---");
{
  const newMonsters = ["Giant Rat", "Stirge", "Bandit", "Giant Centipede", "Giant Frog", "Wolf", "Giant Poisonous Snake"];
  for (const name of newMonsters) {
    const rate = winRate("Human", "Fighter", name, 300);
    console.log(`Human Fighter L1 vs ${name}: ${(rate * 100).toFixed(0)}%`);
    check(`${name} is beatable but real at L1 (15–99%)`, rate > 0.15 && rate < 0.995);
  }
  // Depth gating for the new roster: shallow pool is only the depth-0 five.
  setSeed(777);
  const shallow = new Set<string>();
  for (let i = 0; i < 4000; i++) {
    const m = getBiomeMonster("Forest", 0);
    if (m) shallow.add(m.name);
  }
  check(
    "depth-0 pool is exactly the five early monsters",
    [...shallow].sort().join(", ") === "Bandit, Dire Wolf, Giant Rat, Goblin Scout, Stirge",
  );
  // Everything shows up by 900m.
  const deep = new Set<string>();
  for (let i = 0; i < 20000; i++) {
    const m = getBiomeMonster("Forest", 900);
    if (m) deep.add(m.name);
  }
  check("all 10 monsters appear in the deep pool", deep.size === 10);
}

console.log("--- victory loot (Dec 26: weapons & armor, two tiers) ---");
{
  // Drop rate: ~30% of victories while an upgrade is possible.
  let drops = 0;
  const trials = 2000;
  for (let seed = 0; seed < trials; seed++) {
    setSeed(880000 + seed);
    const hero = new Character("Looter", "Human", "Fighter");
    if (rollVictoryLoot(hero).length > 0) drops++;
  }
  const rate = drops / trials;
  console.log(`drop rate: ${(rate * 100).toFixed(1)}% over ${trials} fresh-hero rolls`);
  check("drop rate sits at 25–35%", rate >= 0.25 && rate <= 0.35);

  // Weapon equip: Fighter d10 steps to d12 at tier 1.
  {
    setSeed(4242);
    const hero = new Character("Looter", "Human", "Fighter");
    hero.armorTier = 2; // force the weapon slot
    let lines: string[] = [];
    for (let i = 0; i < 500 && lines.length === 0; i++) lines = rollVictoryLoot(hero);
    check("fighter tier-1 weapon equips and steps the die d10 -> d12",
      lines.some((l) => l.includes("equipped")) && hero.damageDice === 12 && hero.weaponTier === 1);
  }
  // Barbarian at the d12 ceiling gains flat damage instead.
  {
    setSeed(4343);
    const hero = new Character("Looter", "Half-Orc", "Barbarian");
    hero.armorTier = 2;
    let lines: string[] = [];
    for (let i = 0; i < 500 && lines.length === 0; i++) lines = rollVictoryLoot(hero);
    check("barbarian tier-1 weapon grants +1 flat damage (die stays d12)",
      hero.damageDice === 12 && hero.weaponBonus === 1 && hero.weaponTier === 1);
  }
  // Conversion: a level-3 Monk's d8 fists already match tier 1 (d8),
  // so the drop sells; tier 2 (d10) then equips for real.
  {
    setSeed(4545);
    const hero = new Character("Looter", "Human", "Monk");
    hero.damageDice = 8; // Ki-Empowered Strikes (level 3)
    hero.armorTier = 2;
    const gold0 = hero.gold;
    let lines: string[] = [];
    for (let i = 0; i < 500 && lines.length === 0; i++) lines = rollVictoryLoot(hero);
    check("monk tier-1 drop converts to 12g (not better than d8 fists)",
      lines.some((l) => l.includes("sold for 12g")) && hero.gold === gold0 + 12 && hero.weaponTier === 1 && hero.damageDice === 8);
    lines = [];
    for (let i = 0; i < 500 && lines.length === 0; i++) lines = rollVictoryLoot(hero);
    check("monk tier-2 drop equips at d10",
      lines.some((l) => l.includes("equipped")) && hero.damageDice === 10 && hero.weaponTier === 2);
  }
  // Armor: +1 AC per tier, and a Ranger keeps bow range after a rename.
  {
    setSeed(4646);
    const hero = new Character("Looter", "Human", "Ranger");
    const ac0 = hero.ac;
    hero.weaponTier = 2; // force the armor slot
    let lines: string[] = [];
    for (let i = 0; i < 500 && lines.length === 0; i++) lines = rollVictoryLoot(hero);
    check("armor tier 1 equips for +1 AC", hero.ac === ac0 + 1 && hero.armorTier === 1 && !!hero.armorName);
    const hero2 = new Character("Looter", "Human", "Ranger");
    hero2.armorTier = 2;
    for (let i = 0; i < 500 && hero2.weaponTier === 0; i++) rollVictoryLoot(hero2);
    const combat = new Combat(hero2, makeMonster("Goblin Scout"));
    check("ranger stays ranged after a loot weapon rename", hero2.weaponTier > 0 && combat.playerRanged());
  }
  // Caps: once both slots are maxed, loot rolls stop entirely.
  {
    const hero = new Character("Looter", "Human", "Fighter");
    hero.weaponTier = 2;
    hero.armorTier = 2;
    check("no upgrades possible at both caps", !upgradePossible(hero));
    let any = false;
    for (let seed = 0; seed < 200; seed++) {
      setSeed(990000 + seed);
      if (rollVictoryLoot(hero).length > 0) any = true;
    }
    check("no drops at all once both slots are capped", !any);
  }
}

console.log(process.exitCode ? "\nSMOKE TEST: FAILURES PRESENT" : "\nSMOKE TEST: ALL GREEN");
