// The web UI: three screens (creation, adventure, combat) wired to the
// DOM-free game logic in src/game/. The App owns one continuous Journal —
// like the Python console's scrolling transcript — that moves between screens.

import { Character } from "../game/character.js";
import { AdventureEngine, type WalkEvent } from "../game/engine.js";
import { FigureFourTrap } from "../game/trap.js";
import { Combat } from "../game/combat.js";
import { CLASS_REGISTRY, POTION, SPECIES_REGISTRY, xpForLevel, type Monster } from "../game/registries.js";
import { randint } from "../game/rng.js";
import { Journal } from "./journal.js";
import {
  CLASS_ART,
  HERO_ART,
  SPECIES_ART,
  heroArt,
  MONSTER_ART,
  EVENT_ART,
  eventArtForLines,
  eventKindForLines,
  locationArt,
  type ArtImage,
} from "./art.js";
import {
  createExplore,
  exploreSupported,
  type ExploreCallbacks,
  type ExploreHandle,
  type HeroLook,
} from "./explore3d.js";
import {
  createCombatArena,
  gridToWorld,
  worldToGrid,
  pickClampedDestination,
  type ArenaAnchors,
  type CombatArenaCallbacks,
  type CombatArenaHandle,
} from "./combat3d.js";

/**
 * Test seam: domtest injects a fake explore factory (jsdom has no WebGL,
 * so the real scene can never run there). Production passes nothing and
 * gets the real createExplore/exploreSupported.
 */
export interface AppOpts {
  exploreFactory?: (cb: ExploreCallbacks, look: HeroLook) => ExploreHandle;
  exploreSupportedFn?: () => boolean;
  /** Combat v3 arena seam, same idea as exploreFactory (jsdom: no WebGL). */
  arenaFactory?: (
    cb: CombatArenaCallbacks,
    look: HeroLook,
    monsterName: string,
    initial?: { hero: { x: number; y: number }; monster: { x: number; y: number } },
  ) => CombatArenaHandle;
}

/** Game meters per world meter walked in the 3D clearing (6.2 m/s -> ~31). */
const EXPLORE_DISTANCE_SCALE = 5;
/** Feed engine.walk in chunks at least this big, so pacing matches 2D taps. */
const EXPLORE_WALK_CHUNK = 40;
/** Checkpoint toast cadence, in total game meters. */
const CHECKPOINT_EVERY = 100;
const EXPLORE_MODE_KEY = "dnd-explore-mode";

/**
 * Continue save (Dec 25): one localStorage snapshot of the current
 * hero + progress, written whenever the state settles (Begin,
 * checkpoint crossings, combat end, event/trap resolution, shop).
 * Death clears it — Continue must never resurrect a dead hero.
 */
const SAVE_KEY = "dnd-rpg-save-v1";

/** Loading-screen beat before the title screen (skippable by tap). */
const BOOT_DELAY_MS = 950;

interface SaveData {
  v: 1;
  name: string;
  species: string;
  className: string;
  hp: number;
  maxHp: number;
  ac: number;
  level: number;
  xp: number;
  gold: number;
  potions: number;
  weapon: string;
  damageDice: number;
  /** Loot gear (Dec 26, 2026). Optional: saves written before the loot
   *  system landed simply have none of these — Continue treats missing
   *  fields as starting gear (tier 0, no bonus, no loot armor). The
   *  armor's +AC is already inside `ac` above; tier/name are kept so
   *  the drop ladder and the inventory row survive a reload. */
  weaponBonus?: number;
  weaponTier?: number;
  armorTier?: number;
  armorName?: string | null;
  stats: Record<string, number>;
  relentlessEnduranceUsed: boolean;
  totalDistance: number;
}

/** Rotating minstrel lines for cb.onNpcApproach (toast only, no journal). */
const MINSTREL_LINES = [
  "<b>Wandering Minstrel:</b> “Evening, traveler. Mind the stones east of here — something's been nesting.”",
  "🎵 <b>Wandering Minstrel:</b> “Walk far enough and the clearing starts walking back. Mind your checkpoints, friend.”",
  "🎵 <b>Wandering Minstrel:</b> “Chest, fountain, runes — the old places still hum out there. Follow the glow when it finds you.”",
  "🎵 <b>Wandering Minstrel:</b> “Past six hundred paces? Owlbear country. I'd turn back, but then who'd hear my songs?”",
];

/** Escape user text before injecting it into innerHTML templates. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Class badge chip over a species portrait (species-first look, Dec 18):
 * the face is the species, the round gold-rimmed chip in the corner is
 * the class portrait — one icon per class, all 12. Rendered wherever a
 * species portrait appears (preview, hero bar, sheet, combat label).
 * Empty when the species has no portrait of its own (chip needs the
 * species face to sit on) or the class art is missing.
 */
function classChipHtml(species: string, className: string, size: "sm" | "md" | "lg" = "md"): string {
  const cls = CLASS_ART[className];
  if (!SPECIES_ART[species] || !cls) return "";
  return `<img class="class-chip ${size}" src="${cls.src}" alt="${esc(className)}" title="${esc(className)}" draggable="false" />`;
}

/**
 * Event-modal glyph per tone (inline SVG, no emoji): warning triangle
 * for harm, a four-point ward star for benefit, a plain diamond marker
 * for neutral.
 */
function eventGlyphSvg(tone: WalkEvent["tone"]): string {
  if (tone === "harm")
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 6 L45 40 L3 40 Z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M24 17 V29" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="35" r="2.6" fill="currentColor"/></svg>`;
  if (tone === "benefit")
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 C26 14 30 18 45 24 C30 30 26 34 24 45 C22 34 18 30 3 24 C18 18 22 14 24 3 Z" fill="currentColor"/></svg>`;
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5 L43 24 L24 43 L5 24 Z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><circle cx="24" cy="24" r="3" fill="currentColor"/></svg>`;
}

function hpWidth(hp: number, maxHp: number): string {
  return `${Math.max(0, Math.min(100, (hp / maxHp) * 100))}%`;
}

/** Portrait HP ring (PoGo layout v2, Dec 24): an SVG circle of r=32
 * around the bottom-left portrait; its filled arc is the HP bar. */
const HP_RING_C = 2 * Math.PI * 32;

function hpRingColor(hp: number, maxHp: number): string {
  const f = maxHp > 0 ? hp / maxHp : 0;
  return f > 0.5 ? "#58d06a" : f > 0.25 ? "#f2b13d" : "#e05a4e";
}

export class App {
  private root: HTMLElement;
  private journal = new Journal();

  private player: Character | null = null;
  private engine: AdventureEngine | null = null;
  private combat: Combat | null = null;
  private combatBusy = false;
  /** Monster's HP at the start of the current fight (for bar scaling). */
  private monsterStartHp = 1;
  /** HP at last bar update, to pop floating heal numbers. */
  private lastPlHp = 0;
  /**
   * Arena move mode (grid-free movement, Dec 18): the hero's move ring
   * is up and a ground tap repositions them. The old battle-map overlay
   * is gone — positions live on the hidden cell model in game/grid.ts.
   */
  private moveMode = false;
  /** After a successful arena move, reopen the wheel when the glide lands. */
  private reopenWheelOnArrive = false;
  /** Combat v3: 3D arena handle for the current fight (null = art fallback). */
  private arena: CombatArenaHandle | null = null;
  private readonly arenaFactory: NonNullable<AppOpts["arenaFactory"]>;
  /** Radial wheel menu open over the hero? */
  private wheelOpen = false;
  /** Last label anchors from the arena (px in arena wrap), for wheel/pops. */
  private arenaAnchors: ArenaAnchors | null = null;
  /** Queued dice popups so multi-attack turns read one roll at a time. */
  private rollPopQueue: { side: "hero" | "monster"; html: string; cls: string }[] = [];
  private rollPopTimer = 0;
  /**
   * Event illustration currently replacing the adventure backdrop
   * (null = show the location art for the current distance).
   * 2D mode only — in 3D the event prop glows in the scene instead.
   */
  private sceneArtOverride: ArtImage | null = null;
  /**
   * Environmental-event modal (Dec 19 playtest fix): an event used to be
   * journal text only and could resolve unnoticed. Now it blocks on a
   * centered modal until Continue is tapped; while it's open, walking is
   * paused and 3D distance accrual is discarded, like a pending monster.
   */
  private eventModalOpen = false;
  /** Runs after the event modal is dismissed (e.g. the defeat panel). */
  private afterEventModal: (() => void) | null = null;
  /**
   * Figure Four trap encounter (Dec 22): unlike the one-shot events,
   * the trap is a live state machine the player drives through a
   * choice card. While it's up it borrows the event modal's rules —
   * `eventModalOpen` blocks walking in both modes — but renders its
   * own overlay (#trap-overlay) whose buttons are choices, not a
   * single Continue.
   */
  private activeTrap: FigureFourTrap | null = null;
  /** The trap's final step killed the hero: defeat follows dismissal. */
  private trapDied = false;

  // ---- 3D exploration state ----
  private readonly exploreFactory: (cb: ExploreCallbacks, look: HeroLook) => ExploreHandle;
  private readonly exploreSupportedFn: () => boolean;
  /** Which screen is up; gates explore callbacks and resume decisions. */
  private screen: "boot" | "title" | "creation" | "adventure" | "combat" = "boot";
  /** Loading-screen auto-advance timer (tap skips it). */
  private bootTimer = 0;
  /** Stepped creation (Dec 25): 1 species, 2 class, 3 review. */
  private createStep = 1;
  /** Player's mode preference (persisted); default 3D when supported. */
  private explorePref: "3d" | "2d" = "3d";
  /** Mode the adventure screen actually rendered in (after fallback). */
  private exploreMode: "3d" | "2d" = "2d";
  /**
   * The one ExploreHandle, kept alive across combat and 2D toggles so the
   * player returns to the exact spot they left. Disposed on creation.
   */
  private explore: ExploreHandle | null = null;
  private exploreStarted = false;
  /** createExplore threw once — stop retrying until the next hero. */
  private exploreFailed = false;
  /** Cached exploreSupported() answer (null = not probed yet). */
  private exploreSupport: boolean | null = null;
  /** The "3D unavailable" journal note fires at most once per run. */
  private exploreUnavailableNoted = false;
  /** Monster rolled by engine.walk, waiting in the gold ring / Face tap. */
  private pendingMonster: Monster | null = null;
  /** Game meters walked in 3D but not yet fed to engine.walk. */
  private distanceAccumulator = 0;
  /** Highest 100m checkpoint already toasted (no retroactive toasts). */
  private lastCheckpoint = 0;
  private npcLineIndex = 0;

  // Character-creation picks (defaults mirror the Python version's option 1).
  private pickedSpecies = "Human";
  private pickedClass = "Fighter";
  private heroName = "Adventurer";

  constructor(root: HTMLElement, opts?: AppOpts) {
    this.root = root;
    this.exploreFactory = opts?.exploreFactory ?? createExplore;
    this.exploreSupportedFn = opts?.exploreSupportedFn ?? exploreSupported;
    this.arenaFactory = opts?.arenaFactory ?? createCombatArena;
    try {
      if (localStorage.getItem(EXPLORE_MODE_KEY) === "2d") this.explorePref = "2d";
    } catch {
      // No storage (jsdom, private mode, blocked cookies) — default 3D.
    }
    // Hidden tab: stop rendering. Visible again: resume only if the 3D
    // adventure is what's actually on screen (not combat/sheet/2D).
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.explore?.pause();
        this.arena?.pause();
      } else if (this.canResumeExplore()) {
        this.explore?.resume();
      } else if (this.screen === "combat") {
        this.arena?.resume();
      }
    });
  }

  /** True when the 3D scene is the visible adventure screen, uncovered. */
  private canResumeExplore(): boolean {
    return (
      !!this.explore &&
      this.screen === "adventure" &&
      this.exploreMode === "3d" &&
      !this.root.querySelector("#sheet-overlay") &&
      !this.root.querySelector("#menu-overlay") &&
      !this.root.querySelector("#event-overlay") &&
      !this.root.querySelector("#trap-overlay")
    );
  }

  /** WebGL probe, cached; a throwing probe counts as unsupported. */
  private isExploreSupported(): boolean {
    if (this.exploreSupport === null) {
      try {
        this.exploreSupport = this.exploreSupportedFn();
      } catch {
        this.exploreSupport = false;
      }
    }
    return this.exploreSupport;
  }

  private noteExploreUnavailable(): void {
    if (this.exploreUnavailableNoted) return;
    this.exploreUnavailableNoted = true;
    this.journal.add("🌲 3D view unavailable on this device — using the trail view.");
  }

  start(): void {
    this.showBoot();
  }

  // ------------------------------------------------------------- boot/title

  /**
   * Boot flow (Dec 25, Danny's ask): launch no longer drops the
   * player straight onto the crowded creation page. A short loading
   * screen first (title + a loading bar; ~1s or a tap to skip), then
   * a title screen with exactly two choices — New Game (stepped
   * creation) and Continue (the saved hero, when one exists).
   */
  private showBoot(): void {
    this.screen = "boot";
    this.setMode("title");
    this.root.innerHTML = `
      <div class="loading-screen" id="loading-screen" role="status" aria-label="Loading">
        <div class="loading-moon" aria-hidden="true">🐉</div>
        <h1 class="title">D&amp;D Location RPG</h1>
        <div class="loading-bar" aria-hidden="true"><div class="loading-fill"></div></div>
        <p class="hint loading-hint">Entering the Thornwood Clearing…</p>
      </div>
    `;
    const advance = () => {
      if (this.screen !== "boot") return;
      if (this.bootTimer) window.clearTimeout(this.bootTimer);
      this.bootTimer = 0;
      this.showTitle();
    };
    this.root.querySelector("#loading-screen")!.addEventListener("click", advance);
    this.bootTimer = window.setTimeout(advance, BOOT_DELAY_MS);
  }

  private showTitle(): void {
    this.screen = "title";
    this.setMode("title");
    const save = this.readSave();
    this.root.innerHTML = `
      <div class="title-screen">
        <div class="hero-banner">
          <img src="${HERO_ART.src}" alt="${esc(HERO_ART.alt)}" draggable="false" />
          <div class="hero-banner-text">
            <h1 class="title">🐉 D&amp;D Location RPG</h1>
            <p class="subtitle">Web alpha — the Trinket prototype, now with buttons</p>
          </div>
        </div>
        <div class="title-actions">
          <button class="btn" id="new-game-btn">🗡️ New Game</button>
          <button class="btn secondary" id="continue-btn" ${save ? "" : "disabled"}>▶️ Continue</button>
          ${save
            ? `<p class="hint title-save-note">${esc(save.name)} — ${esc(save.species)} ${esc(save.className)} · Lv ${save.level} · 👟 ${save.totalDistance} m</p>`
            : `<p class="hint title-save-note">No saved hero yet</p>`}
        </div>
      </div>
    `;
    this.root.querySelector("#new-game-btn")!.addEventListener("click", () => {
      this.createStep = 1;
      this.showCreation();
    });
    const continueBtn = this.root.querySelector<HTMLButtonElement>("#continue-btn")!;
    if (save) continueBtn.addEventListener("click", () => this.continueRun(save));
  }

  // ------------------------------------------------------------------- save

  /** Snapshot the current hero + progress. No-op without a live run. */
  private saveGame(): void {
    if (!this.player || !this.engine || this.player.dead) return;
    const p = this.player;
    const data: SaveData = {
      v: 1,
      name: p.name,
      species: p.speciesName,
      className: p.className,
      hp: p.hp,
      maxHp: p.maxHp,
      ac: p.ac,
      level: p.level,
      xp: p.xp,
      gold: p.gold,
      potions: p.potions,
      weapon: p.weapon,
      damageDice: p.damageDice,
      weaponBonus: p.weaponBonus,
      weaponTier: p.weaponTier,
      armorTier: p.armorTier,
      armorName: p.armorName,
      stats: { ...p.stats },
      relentlessEnduranceUsed: p.relentlessEnduranceUsed,
      totalDistance: this.engine.totalDistance,
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Storage unavailable (private mode, blocked) — Continue just
      // stays disabled; the run itself is unaffected.
    }
  }

  /** Death (or a fresh boot with no hero) removes any saved run. */
  private clearSave(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // Nothing to clear if storage itself is unavailable.
    }
  }

  /** Read + validate the save; a corrupt snapshot counts as no save. */
  private readSave(): SaveData | null {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(SAVE_KEY);
    } catch {
      return null;
    }
    if (!raw) return null;
    try {
      const data = JSON.parse(raw) as SaveData;
      if (
        data.v !== 1 ||
        typeof data.name !== "string" ||
        !SPECIES_REGISTRY[data.species] ||
        !CLASS_REGISTRY[data.className] ||
        ![data.hp, data.maxHp, data.ac, data.level, data.xp, data.gold, data.potions, data.totalDistance].every(
          (n) => typeof n === "number" && Number.isFinite(n)
        ) ||
        data.hp <= 0
      ) {
        this.clearSave();
        return null;
      }
      return data;
    } catch {
      this.clearSave();
      return null;
    }
  }

  /**
   * Continue: rebuild the saved hero and drop them back into the
   * clearing at the saved distance. The Character constructor
   * re-derives everything from species/class; the snapshot then
   * overwrites the fields a run can change (level/XP, grown max HP,
   * Paladin AC, Monk die, spent Relentless Endurance…). Exact 3D
   * position and any pending monster are NOT restored — the hero
   * spawns fresh in the clearing, at the saved total distance.
   */
  private continueRun(save: SaveData): void {
    const hero = new Character(save.name, save.species, save.className);
    hero.level = save.level;
    hero.xp = save.xp;
    hero.maxHp = save.maxHp;
    hero.hp = Math.min(save.hp, save.maxHp);
    hero.ac = save.ac;
    hero.gold = save.gold;
    hero.potions = save.potions;
    hero.weapon = save.weapon;
    hero.damageDice = save.damageDice;
    // Loot gear (Dec 26): restore the drop ladder + flat bonus. `ac`
    // above already includes the armor tiers' +AC, so only the tier
    // and name are needed here (for future drops and the inventory row).
    hero.weaponBonus = typeof save.weaponBonus === "number" ? save.weaponBonus : 0;
    hero.weaponTier = typeof save.weaponTier === "number" ? save.weaponTier : 0;
    hero.armorTier = typeof save.armorTier === "number" ? save.armorTier : 0;
    hero.armorName = typeof save.armorName === "string" ? save.armorName : null;
    for (const [stat, v] of Object.entries(save.stats)) {
      if (stat in hero.stats && typeof v === "number") {
        hero.stats[stat as keyof typeof hero.stats] = v;
      }
    }
    hero.relentlessEnduranceUsed = save.relentlessEnduranceUsed;

    this.player = hero;
    this.engine = new AdventureEngine(hero);
    this.engine.totalDistance = save.totalDistance;
    this.heroName = save.name;
    this.pickedSpecies = save.species;
    this.pickedClass = save.className;
    this.pendingMonster = null;
    this.distanceAccumulator = 0;
    this.lastCheckpoint = 0;
    this.npcLineIndex = 0;
    this.exploreUnavailableNoted = false;
    this.journal.clear();
    this.journal.add(`👟 Welcome back, ${save.name}. The clearing remembers you — ${save.totalDistance} m in.`);
    this.showAdventure();
  }

  // ---------------------------------------------------------------- creation

  private setMode(mode: "title" | "creation" | "adventure" | "combat"): void {
    this.root.classList.remove("title-mode", "creation-mode", "adventure-mode", "combat-mode");
    this.root.classList.add(`${mode}-mode`);
  }

  private showCreation(): void {
    this.disposeArena();
    this.combat = null;
    this.engine = null;
    this.screen = "creation";
    this.createStep = 1;
    // The clearing belongs to the previous hero's run: release GL and
    // clear every pending-encounter trace. A fresh hero retries 3D even
    // if creation failed last run (transient GL failures happen).
    this.explore?.dispose();
    this.explore = null;
    this.exploreStarted = false;
    this.exploreFailed = false;
    this.exploreMode = "2d";
    this.pendingMonster = null;
    this.distanceAccumulator = 0;
    this.lastCheckpoint = 0;
    this.npcLineIndex = 0;
    this.exploreUnavailableNoted = false;
    this.setMode("creation");

    const speciesCards = Object.entries(SPECIES_REGISTRY)
      .map(([name, s]) => {
        const art = SPECIES_ART[name];
        return `
        <button class="pick-card ${name === this.pickedSpecies ? "selected" : ""}" data-species="${esc(name)}">
          ${art ? `<img class="pick-art" src="${art.src}" alt="${esc(art.alt)}" draggable="false" />` : ""}
          <span class="pick-name">${esc(name)}</span>
          <span class="pick-sub">${esc(s.trait)}</span>
        </button>`;
      })
      .join("");

    const classCards = Object.entries(CLASS_REGISTRY)
      .map(([name, c]) => {
        const art = CLASS_ART[name];
        return `
        <button class="pick-card ${name === this.pickedClass ? "selected" : ""}" data-class="${esc(name)}">
          ${art ? `<img class="pick-art" src="${art.src}" alt="${esc(art.alt)}" draggable="false" />` : ""}
          <span class="pick-name">${esc(name)}</span>
          <span class="pick-sub">${esc(c.weapon)} · ${esc(c.stat.replace("_Mod", ""))}</span>
        </button>`;
      })
      .join("");

    // Stepped creation (Dec 25, Danny's ask): the old single page
    // stacked banner + name + both pickers + preview until labels
    // clipped over the portraits and everything competed at once.
    // Now species and class each get their own step — a grid of
    // compact tiles with the name and a short line UNDER each
    // portrait — and a roomy Review step carries the preview that
    // used to be squeezed at the bottom. The banner/title moved to
    // the title screen; this screen opens on the name + species.
    this.root.innerHTML = `
      <div class="create-head">
        <h1 class="title create-title">⚔️ Create Your Hero</h1>
        <p class="step-dots" id="step-dots" aria-live="polite"></p>
      </div>

      <section class="create-step" id="create-step-1">
        <div class="card">
          <label class="field-label" for="hero-name">Hero name</label>
          <input id="hero-name" class="name-input" maxlength="24" value="${esc(this.heroName)}" />
        </div>
        <div class="picker-wrap">
          <span class="field-label">Species — pick your people</span>
          <div class="picker-scroll"><div class="picker-grid" id="species-grid">${speciesCards}</div></div>
        </div>
      </section>

      <section class="create-step" id="create-step-2" hidden>
        <div class="picker-wrap">
          <span class="field-label">Class — pick your path</span>
          <div class="picker-scroll"><div class="picker-grid" id="class-grid">${classCards}</div></div>
        </div>
      </section>

      <section class="create-step" id="create-step-3" hidden>
        <div class="card review-card" id="preview-card"></div>
      </section>

      <div class="action-footer create-footer">
        <div class="btn-row">
          <button class="btn secondary" id="create-back-btn">← Title</button>
          <button class="btn" id="create-next-btn">Next: Class →</button>
          <button class="btn" id="begin-btn" hidden>⚔️ Begin Adventure</button>
        </div>
      </div>
    `;

    const nameInput = this.root.querySelector<HTMLInputElement>("#hero-name")!;
    nameInput.addEventListener("input", () => {
      this.heroName = nameInput.value.trim() || "Adventurer";
      this.updatePreview();
    });

    this.root.querySelectorAll<HTMLButtonElement>("[data-species]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.pickedSpecies = btn.dataset["species"]!;
        this.root
          .querySelectorAll("[data-species]")
          .forEach((b) => b.classList.toggle("selected", b === btn));
        this.updatePreview();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-class]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.pickedClass = btn.dataset["class"]!;
        this.root
          .querySelectorAll("[data-class]")
          .forEach((b) => b.classList.toggle("selected", b === btn));
        this.updatePreview();
      });
    });

    this.root.querySelector("#create-back-btn")!.addEventListener("click", () => {
      if (this.createStep <= 1) {
        // Backing out of step 1 returns to the title screen.
        this.showTitle();
      } else {
        this.createStep -= 1;
        this.renderCreateStep();
      }
    });
    this.root.querySelector("#create-next-btn")!.addEventListener("click", () => {
      if (this.createStep < 3) {
        this.createStep += 1;
        this.renderCreateStep();
      }
    });

    this.updatePreview();
    this.renderCreateStep();

    this.root.querySelector("#begin-btn")!.addEventListener("click", () => {
      this.startRun();
      const headingTo3d = this.explorePref === "3d" && this.isExploreSupported() && !this.exploreFailed;
      this.journal.add(
        headingTo3d
          ? "👟 Your adventure begins. Walk the clearing — something finds you at the next checkpoint…"
          : "👟 Your adventure begins. Tap Walk to explore the wilds."
      );
      this.showAdventure();
    });
  }

  /**
   * Show exactly one creation step and set the sticky footer to match:
   * Back/Next on steps 1–2 (Back reads "← Title" on step 1), Back +
   * Begin on the Review step. Selections and the name live in App
   * fields, so stepping back and forth never loses them.
   */
  private renderCreateStep(): void {
    const names = ["Species", "Class", "Review"];
    for (let i = 1; i <= 3; i++) {
      const section = this.root.querySelector<HTMLElement>(`#create-step-${i}`);
      if (section) section.hidden = i !== this.createStep;
    }
    const dots = this.root.querySelector("#step-dots");
    if (dots) {
      dots.textContent = `Step ${this.createStep} of 3 — ${names[this.createStep - 1]}`;
    }
    const back = this.root.querySelector<HTMLButtonElement>("#create-back-btn");
    const next = this.root.querySelector<HTMLButtonElement>("#create-next-btn");
    const begin = this.root.querySelector<HTMLButtonElement>("#begin-btn");
    if (back) back.textContent = this.createStep <= 1 ? "← Title" : "← Back";
    if (next) {
      next.hidden = this.createStep >= 3;
      next.textContent = this.createStep === 1 ? "Next: Class →" : "Next: Review →";
    }
    if (begin) begin.hidden = this.createStep !== 3;
    if (this.createStep === 3) this.updatePreview();
  }

  /** Fresh hero + engine and a clean slate for a new run (Begin). */
  private startRun(): void {
    this.player = new Character(this.heroName, this.pickedSpecies, this.pickedClass);
    this.engine = new AdventureEngine(this.player);
    this.pendingMonster = null;
    this.distanceAccumulator = 0;
    this.lastCheckpoint = 0;
    this.npcLineIndex = 0;
    this.exploreUnavailableNoted = false;
    this.journal.clear();
    // Begin is a settle point: the fresh hero becomes the Continue save.
    this.saveGame();
  }

  /** Live hero-stat preview under the pickers. */
  private updatePreview(): void {
    const preview = this.root.querySelector("#preview-card");
    if (!preview) return;
    const hero = new Character(this.heroName, this.pickedSpecies, this.pickedClass);
    const art = heroArt(this.pickedSpecies, this.pickedClass);
    const species = SPECIES_REGISTRY[this.pickedSpecies];
    preview.innerHTML = `
      <div class="preview-flex">
        ${art ? `<span class="art-wrap"><img class="preview-art" src="${art.src}" alt="${esc(art.alt)}" draggable="false" />${classChipHtml(this.pickedSpecies, this.pickedClass)}</span>` : ""}
        <div class="preview-stats">
          <div class="preview-name">🗡️ ${esc(hero.name)} <span class="preview-sub">${esc(this.pickedSpecies)} · ${esc(this.pickedClass)}</span></div>
          <div class="bar-label"><span>❤️ HP</span><strong>${hero.hp}/${hero.maxHp}</strong></div>
          <div class="hpbar"><div style="width:${hpWidth(hero.hp, hero.maxHp)}"></div></div>
          <div class="stat-chips">
            <span>🛡️ AC <strong>${hero.ac}</strong></span>
            <span>🗡️ <strong>${esc(hero.weapon)}</strong> (1d${hero.damageDice})</span>
          </div>
          <div class="hint preview-hint">
            🧬 ${esc(species.trait)} — ${esc(species.desc)}
          </div>
          <div class="hint preview-hint">
            ✨ ${esc(hero.classAbility)} — ${esc(hero.abilityDesc)}
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------- adventure

  /**
   * Resolve which adventure view to render. 3D needs the player's
   * preference, WebGL support, and a scene that actually constructs —
   * any miss falls back to the 2D trail view (with one journal note),
   * never a dead game. Creating the handle here (once, then kept) means
   * a GL failure is discovered on entry, not mid-walk.
   */
  private resolveExploreMode(): "3d" | "2d" {
    if (!this.isExploreSupported() || this.exploreFailed) {
      this.noteExploreUnavailable();
      return "2d";
    }
    if (this.explorePref !== "3d") return "2d";
    if (!this.explore) {
      try {
        this.explore = this.exploreFactory(
          {
            onDistance: (worldMeters) => this.onExploreDistance(worldMeters),
            onEncounterZoneEntered: () => this.startPendingCombat(),
            onNpcApproach: () => this.onNpcApproach(),
          },
          {
            species: this.player?.speciesName ?? "Human",
            className: this.player?.className ?? "Wizard",
          },
        );
        this.exploreStarted = false;
      } catch {
        this.explore = null;
        this.exploreFailed = true;
        this.noteExploreUnavailable();
        return "2d";
      }
    }
    return "3d";
  }

  /** Whether the view-toggle button should render at all. */
  private exploreToggleAvailable(): boolean {
    return this.isExploreSupported() && !this.exploreFailed;
  }

  private showAdventure(opts?: { keepSceneArt?: boolean }): void {
    if (!this.player || !this.engine) return;
    // A re-render wipes any event overlay with the old DOM; never let
    // a stale modal flag block walking on the fresh screen.
    this.eventModalOpen = false;
    this.afterEventModal = null;
    this.activeTrap = null;
    this.trapDied = false;
    this.disposeArena();
    this.setMode("adventure");
    this.screen = "adventure";
    if (!opts?.keepSceneArt) this.sceneArtOverride = null;
    const player = this.player;
    const engine = this.engine;
    const heroImg = heroArt(player.speciesName, player.className);
    const scene = locationArt(engine.totalDistance);
    this.exploreMode = this.resolveExploreMode();
    const in3d = this.exploreMode === "3d";
    const showToggle = this.exploreToggleAvailable();
    // Distance walked in 2D (or before combat) must not toast checkpoints
    // retroactively when the clearing comes back on screen.
    this.lastCheckpoint = Math.max(
      this.lastCheckpoint,
      Math.floor((engine.totalDistance + this.distanceAccumulator) / CHECKPOINT_EVERY) * CHECKPOINT_EVERY
    );

    // PoGo LAYOUT pass v2 (Dec 24): Danny clarified he meant the
    // Pokémon Go layout, not just its colors — the whole screen is
    // the player area, and hero information lives in the menu/sheet.
    // So the stage fills the screen edge to edge and carries only:
    // the portrait (bottom-left, HP as a ring around it, tap = hero
    // sheet), one small menu button (top-right), and — in 2D only —
    // a small distance/next-checkpoint chip top-center (in 3D the
    // scene's own HUD chip shows the same two numbers). Everything
    // the old hero panel showed (name, species/class/level, XP,
    // gold, potions, AC, distance) moved into the Menu overlay's
    // Hero section and the character sheet; nothing was dropped.
    const hpFrac = player.maxHp > 0 ? player.hp / player.maxHp : 0;
    this.root.innerHTML = `
      <div class="adv-stage">
        ${in3d
          ? `<div id="explore-slot"></div>`
          : `<div class="scene-banner"><img id="scene-art" src="${scene.src}" alt="${esc(scene.alt)}" draggable="false" /></div>`}
        ${in3d ? "" : `<div class="adv-chip" aria-label="Distance walked">👟 <strong id="adv-dist">${engine.totalDistance}</strong> m<span class="adv-chip-sep">·</span>🎯 next <strong id="adv-cp">${this.nextCheckpoint()}</strong> m</div>`}
        <button class="adv-menu-btn" id="menu-btn" aria-label="Open menu: hero, inventory and shop">🎒</button>
        <button class="portrait-btn" id="sheet-btn" aria-label="Open character sheet for ${esc(player.name)}">
          <svg class="portrait-ring" viewBox="0 0 72 72" aria-hidden="true">
            <circle class="ring-track" cx="36" cy="36" r="32"></circle>
            <circle class="ring-fill" id="portrait-hp-ring" cx="36" cy="36" r="32" stroke="${hpRingColor(player.hp, player.maxHp)}" stroke-dasharray="${HP_RING_C.toFixed(1)}" stroke-dashoffset="${(HP_RING_C * (1 - hpFrac)).toFixed(1)}"></circle>
          </svg>
          ${heroImg ? `<img class="portrait-img" src="${heroImg.src}" alt="${esc(heroImg.alt)}" draggable="false" />` : `<span class="portrait-emoji" aria-hidden="true">🧙</span>`}
          ${classChipHtml(player.speciesName, player.className, "sm")}
          <span class="portrait-hp" id="portrait-hp">${player.hp}/${player.maxHp}</span>
        </button>
      </div>

      <div class="action-footer">
        ${in3d
          ? `<div class="btn-row explore-btn-row">
               <button class="btn walk-btn" id="face-btn" disabled>🚶 Walk the clearing…</button>
               <button class="btn secondary btn-small explore-toggle" id="explore-toggle-btn">🗺️ 2D view</button>
             </div>
             <p class="hint walk-hint" id="explore-hint">🚶 Walk the clearing — something finds you…</p>`
          : showToggle
            ? `<div class="btn-row explore-btn-row">
                 <button class="btn walk-btn" id="walk-btn">🚶 Walk</button>
                 <button class="btn secondary btn-small explore-toggle" id="explore-toggle-btn">🌲 3D view</button>
               </div>
               <p class="hint walk-hint">Each tap covers ground — something finds you…</p>`
            : `<button class="btn walk-btn" id="walk-btn">🚶 Walk</button>
               <p class="hint walk-hint">Each tap covers ground — something finds you…</p>`}
      </div>
    `;

    // PoGo UI pass (Dec 24): the adventure screen no longer renders the
    // journal text box — Danny asked for it gone, keeping only the
    // one-line prompt in the footer. The journal still records lines
    // (detached) and combat re-attaches it as its ticker log; events
    // and the trap present as modals, so nothing on this screen needs
    // the box. Keep the combat styling off the detached element.
    this.journal.element.classList.remove("combat-log");
    if (in3d && this.explore) {
      // Reattach the kept-alive scene (position/state persist in the
      // handle), reassert the ring if a monster is still pending, and
      // run: start() the first time, resume() after combat/toggle/sheet.
      this.root.querySelector("#explore-slot")!.appendChild(this.explore.element);
      this.explore.setEncounterActive(!!this.pendingMonster);
      this.syncExploreHud();
      if (this.exploreStarted) this.explore.resume();
      else {
        this.explore.start();
        this.exploreStarted = true;
      }
      this.updateExploreFooter();
    }
    this.updateAdventureBars();
    this.root.querySelector("#sheet-btn")!.addEventListener("click", () => this.openSheet());
    this.root.querySelector("#menu-btn")!.addEventListener("click", () => this.openMenu());

    const walkBtn = this.root.querySelector("#walk-btn");
    if (walkBtn) {
      walkBtn.addEventListener("click", () => {
        // The event modal blocks the screen until Continue — walk taps
        // behind it do nothing (the overlay covers them in a browser;
        // this guard keeps the same rule headless).
        if (this.eventModalOpen) return;
        const { lines, monster, playerDied, event, trap } = engine.walk(randint(40, 90));
        // An environmental event swaps the backdrop to its illustration
        // until the next walk; otherwise the backdrop tracks distance
        // (forest trail, then deep forest past 600m). 2D mode only —
        // in 3D the event prop glows in the scene instead.
        this.sceneArtOverride = eventArtForLines(lines);
        this.journal.addMany(lines);
        this.updateAdventureBars();
        if (trap) {
          // The Figure Four is played, not resolved: its choice card
          // takes the screen and walking waits until it concludes.
          this.showTrapModal(trap);
        } else if (event) {
          // Events present as a modal first; death (or anything else
          // queued behind it) waits for the Continue tap.
          this.showEventModal(event, playerDied ? () => this.showAdventureDefeat() : undefined);
        } else if (playerDied) this.showAdventureDefeat();
        else if (monster) this.showCombat(monster);
        // The walk settled (event applied, trap opened, or a fight
        // about to start): snapshot for Continue. Death already
        // cleared the save via the defeat panel.
        if (!playerDied) this.saveGame();
      });
    }

    const faceBtn = this.root.querySelector("#face-btn");
    if (faceBtn) faceBtn.addEventListener("click", () => this.startPendingCombat());

    const toggleBtn = this.root.querySelector("#explore-toggle-btn");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        this.explorePref = this.exploreMode === "3d" ? "2d" : "3d";
        try {
          localStorage.setItem(EXPLORE_MODE_KEY, this.explorePref);
        } catch {
          // Preference just won't persist; the toggle still works.
        }
        if (this.explorePref === "2d") this.explore?.pause();
        // Scene state (and any pending monster) survive in the handle /
        // App fields; showAdventure reattaches + resumes on the way back.
        this.showAdventure({ keepSceneArt: true });
      });
    }
  }

  // ------------------------------------------------------- 3D exploration

  /** Next 100m checkpoint ahead of the displayed (total + pending) meters. */
  private nextCheckpoint(): number {
    const total = (this.engine?.totalDistance ?? 0) + this.distanceAccumulator;
    return (Math.floor(total / CHECKPOINT_EVERY) + 1) * CHECKPOINT_EVERY;
  }

  private syncExploreHud(): void {
    if (!this.explore || !this.engine) return;
    this.explore.setHudDistance(
      this.engine.totalDistance + this.distanceAccumulator,
      this.nextCheckpoint()
    );
  }

  /** Face button + hint reflect whether a monster is pending. */
  private updateExploreFooter(): void {
    const faceBtn = this.root.querySelector<HTMLButtonElement>("#face-btn");
    const hint = this.root.querySelector("#explore-hint");
    if (faceBtn) {
      if (this.pendingMonster) {
        faceBtn.disabled = false;
        faceBtn.textContent = `⚔️ Face the ${this.pendingMonster.name}`;
      } else {
        faceBtn.disabled = true;
        faceBtn.textContent = "🚶 Walk the clearing…";
      }
    }
    if (hint) {
      hint.textContent = this.pendingMonster
        ? "👹 Step into the gold ring — or tap Face!"
        : "🚶 Walk the clearing — something finds you…";
    }
  }

  /**
   * Distance walked in the clearing. World meters scale x5 into game
   * meters and feed engine.walk in 40m+ chunks, so encounter pacing
   * matches 2D Walk taps. The "👟 Walked …" line is filtered out of the
   * journal here (it would spam every chunk); every other line journals
   * as usual.
   */
  private onExploreDistance(worldMeters: number): void {
    if (!this.engine || !this.explore) return;
    if (this.screen !== "adventure" || this.exploreMode !== "3d") return;

    if (this.pendingMonster || this.eventModalOpen) {
      // Discard accrual while a monster waits in the ring (banking it
      // would fire the next trigger the instant combat ends) or while
      // an event modal is up (walking is paused until Continue).
      // HUD/checkpoint display still refresh so the readout never
      // looks frozen.
      this.syncExploreHud();
      return;
    }

    this.distanceAccumulator += worldMeters * EXPLORE_DISTANCE_SCALE;
    if (this.distanceAccumulator >= EXPLORE_WALK_CHUNK) {
      const meters = Math.round(this.distanceAccumulator);
      this.distanceAccumulator = 0;
      const { lines, monster, playerDied, event, trap } = this.engine.walk(meters);
      this.journal.addMany(lines.filter((l) => !l.startsWith("👟 Walked")));
      // Checkpoint first, so a monster/event toast from the same chunk
      // lands on top of it instead of being overwritten by it.
      this.toastCheckpointIfCrossed();
      if (trap) {
        // Played, not resolved — the choice card takes the screen and
        // the clearing freezes behind it, same as an event modal.
        this.showTrapModal(trap);
      } else if (event) {
        // The modal is the presentation now (it replaced the small
        // descriptive toast, which was easy to miss); the prop still
        // glows in the scene behind it. A killing event shows its
        // modal first — the defeat panel waits for Continue.
        const kind = eventKindForLines(lines);
        if (kind) this.explore.highlightEvent(kind);
        this.showEventModal(
          event,
          playerDied
            ? () => {
                this.pendingMonster = null;
                this.explore?.setEncounterActive(false);
                this.showAdventureDefeat();
              }
            : undefined
        );
      } else if (playerDied) {
        this.pendingMonster = null;
        this.explore.setEncounterActive(false);
        this.showAdventureDefeat();
      } else if (monster) {
        this.pendingMonster = monster;
        this.explore.highlightEvent(null);
        this.explore.setEncounterActive(true);
        this.explore.toast(
          `👹 <b>Something stirs…</b> Step into the gold ring to face the ${esc(monster.name)}!`,
          true
        );
        this.updateExploreFooter();
      } else {
        const kind = eventKindForLines(lines);
        if (kind) {
          this.explore.highlightEvent(kind);
          const descriptive = lines.find((l) =>
            ["📦", "⛲", "🗿"].some((mark) => l.startsWith(mark))
          );
          if (descriptive) this.explore.toast(esc(descriptive));
        }
      }
    } else {
      this.toastCheckpointIfCrossed();
    }
    // Chunk settled: snapshot for Continue (saveGame itself refuses
    // a dead hero, and the defeat path above already cleared it).
    this.saveGame();
    this.updateAdventureBars();
    this.syncExploreHud();
  }

  /** Toast once per 100m of total distance, flavored by depth. */
  private toastCheckpointIfCrossed(): void {
    if (!this.engine || !this.explore) return;
    const total = this.engine.totalDistance + this.distanceAccumulator;
    const crossed = Math.floor(total / CHECKPOINT_EVERY) * CHECKPOINT_EVERY;
    if (crossed <= this.lastCheckpoint) return;
    this.lastCheckpoint = crossed;
    const flavor =
      crossed < 600
        ? "Deeper wilds (600 m) hold worse things…"
        : "Owlbear country now. Careful.";
    this.explore.toast(`<b>Checkpoint — ${crossed} m.</b> ${flavor}`);
    // A checkpoint crossing is a settle point for the Continue save.
    this.saveGame();
  }

  /** Ring stepped into, or Face tapped: open the unchanged combat screen. */
  private startPendingCombat(): void {
    if (!this.pendingMonster) return;
    if (this.screen !== "adventure" || this.exploreMode !== "3d") return;
    this.showCombat(this.pendingMonster);
  }

  private onNpcApproach(): void {
    if (!this.explore) return;
    if (this.screen !== "adventure" || this.exploreMode !== "3d") return;
    const line = MINSTREL_LINES[this.npcLineIndex % MINSTREL_LINES.length]!;
    this.npcLineIndex++;
    this.explore.toast(line, false, 4600);
  }

  private updateAdventureBars(): void {
    if (!this.player || !this.engine) return;
    // PoGo layout v2 (Dec 24): the always-on adventure surface is the
    // portrait (HP ring + numeric HP) and, in 2D, the distance chip.
    // Everything else lives in the menu/sheet and is mirrored below.
    const hpText = this.root.querySelector("#portrait-hp");
    const ring = this.root.querySelector<HTMLElement>("#portrait-hp-ring");
    const dist = this.root.querySelector("#adv-dist");
    const cp = this.root.querySelector("#adv-cp");
    if (hpText) hpText.textContent = `${this.player.hp}/${this.player.maxHp}`;
    if (ring) {
      const frac = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 0;
      ring.style.strokeDashoffset = `${HP_RING_C * (1 - frac)}`;
      ring.style.stroke = hpRingColor(this.player.hp, this.player.maxHp);
    }
    // Distance chip includes 3D meters walked but not yet fed to the
    // engine, so it moves smoothly between chunks. (Accumulator is
    // always 0 for a pure-2D run: today's numbers.)
    const shownDistance = this.engine.totalDistance + this.distanceAccumulator;
    if (dist) dist.textContent = `${Math.floor(shownDistance)}`;
    if (cp) cp.textContent = `${this.nextCheckpoint()}`;
    // Menu overlay (when open) mirrors the same state: hero rows and
    // inventory counts, so buy/drink results show without closing it.
    const menuGold = this.root.querySelector("#menu-gold");
    const menuPotions = this.root.querySelector("#menu-potions");
    const menuHp = this.root.querySelector("#menu-hp");
    const menuXp = this.root.querySelector("#menu-xp");
    const menuAc = this.root.querySelector("#menu-ac");
    const menuDist = this.root.querySelector("#menu-dist");
    if (menuGold) menuGold.textContent = `${this.player.gold}`;
    if (menuPotions) menuPotions.textContent = `${this.player.potions}`;
    if (menuHp) menuHp.textContent = `${this.player.hp}/${this.player.maxHp}`;
    if (menuXp) menuXp.textContent = `${this.player.xp} / ${xpForLevel(this.player.level)}`;
    if (menuAc) menuAc.textContent = `${this.player.ac}`;
    if (menuDist) menuDist.textContent = `${Math.floor(shownDistance)}`;
    // The drink button is only useful with a potion in hand and HP missing.
    const drinkBtn = this.root.querySelector<HTMLButtonElement>("#drink-potion-btn");
    if (drinkBtn) drinkBtn.disabled = this.player.potions <= 0 || this.player.hp >= this.player.maxHp;
    // Backdrop: event illustration when one just fired, else location art.
    const sceneImg = this.root.querySelector<HTMLImageElement>("#scene-art");
    if (sceneImg) {
      const scene = this.sceneArtOverride ?? locationArt(this.engine.totalDistance);
      if (sceneImg.getAttribute("src") !== scene.src) sceneImg.src = scene.src;
      sceneImg.alt = scene.alt;
    }
  }

  /**
   * Present a walk event as a blocking modal (Dec 19 playtest fix).
   * The outcome has already been applied by the engine; the modal is
   * the primary presentation — art, title, check, and the concrete
   * before -> after numbers in large type — and nothing moves until
   * Continue is tapped. The journal keeps the detailed lines.
   * `after` runs on dismissal (the defeat panel, when the event killed).
   */
  private showEventModal(event: WalkEvent, after?: () => void): void {
    if (!this.player) return;
    this.eventModalOpen = true;
    this.afterEventModal = after ?? null;
    // Freeze the clearing behind the modal; Continue resumes it.
    this.explore?.pause();
    this.flashEventTone(event.tone);

    const art = EVENT_ART[event.kind];
    const hpDelta = event.hpAfter - event.hpBefore;
    const goldDelta = event.goldAfter - event.goldBefore;
    const rows: string[] = [];
    if (hpDelta < 0)
      rows.push(
        `<div class="event-outcome-row harm"><span class="event-outcome-delta">−${-hpDelta} HP</span><span class="event-outcome-range">HP ${event.hpBefore} → ${event.hpAfter}</span></div>`
      );
    else if (hpDelta > 0)
      rows.push(
        `<div class="event-outcome-row benefit"><span class="event-outcome-delta">+${hpDelta} HP</span><span class="event-outcome-range">HP ${event.hpBefore} → ${event.hpAfter}</span></div>`
      );
    else if (event.tone === "harm")
      rows.push(
        `<div class="event-outcome-row neutral"><span class="event-outcome-note">Your defenses soaked it — no HP lost.</span></div>`
      );
    if (goldDelta > 0)
      rows.push(
        `<div class="event-outcome-row gold"><span class="event-outcome-delta">+${goldDelta} gold</span><span class="event-outcome-range">Gold ${event.goldBefore} → ${event.goldAfter}</span></div>`
      );
    if (event.kind === "ancient_runes" && event.tone === "benefit")
      rows.push(
        `<div class="event-outcome-row benefit"><span class="event-outcome-note">Ward of protection gained</span></div>`
      );
    if (event.kind === "mysterious_fountain" && event.tone === "benefit" && hpDelta === 0)
      rows.push(
        `<div class="event-outcome-row benefit"><span class="event-outcome-note">Already at full health</span></div>`
      );
    // Every modal carries at least one big outcome row — a neutral
    // event (failed runes, murky fountain) states its no-effect plainly
    // instead of leaving the numbers area empty.
    if (rows.length === 0)
      rows.push(
        `<div class="event-outcome-row neutral"><span class="event-outcome-note">No effect — HP and gold unchanged</span></div>`
      );

    const overlay = document.createElement("div");
    overlay.id = "event-overlay";
    overlay.className = `tone-${event.tone}`;
    overlay.innerHTML = `
      <div class="event-card" role="dialog" aria-modal="true" aria-label="${esc(event.title)}">
        ${art ? `<img class="event-art" src="${art.src}" alt="${esc(art.alt)}" draggable="false" />` : ""}
        <div class="event-glyph tone-${event.tone}">${eventGlyphSvg(event.tone)}</div>
        <h2 class="event-title">${esc(event.title)}</h2>
        <p class="event-desc">${esc(event.description)}</p>
        ${event.checkLine ? `<p class="event-check">${esc(event.checkLine)}</p>` : ""}
        <p class="event-outcome-text">${esc(event.outcome)}</p>
        ${rows.join("")}
        <button class="btn event-continue" id="event-continue-btn">Continue</button>
      </div>
    `;
    this.root.appendChild(overlay);
    overlay.querySelector("#event-continue-btn")!.addEventListener("click", () => this.dismissEventModal());
  }

  /** Continue tapped: close the modal, unfreeze, run any follow-up. */
  private dismissEventModal(): void {
    this.root.querySelector("#event-overlay")?.remove();
    this.eventModalOpen = false;
    const after = this.afterEventModal;
    this.afterEventModal = null;
    if (this.canResumeExplore()) this.explore?.resume();
    if (after) after();
    // Event resolved and dismissed: snapshot (a killing event's
    // follow-up already cleared the save; saveGame refuses the dead).
    this.saveGame();
  }

  /**
   * Figure Four trap (Dec 22): the choice card. Same blocking rules as
   * the event modal (walking paused, clearing frozen), but the engine
   * has NOT resolved anything — each button is a real decision fed back
   * into the trap state machine, and the card re-renders with the
   * roll, the result, and the next set of choices. When the trap
   * concludes, the card becomes a final beat with one Continue, exactly
   * like the event modal; if the fall killed the hero, the defeat
   * panel waits behind that Continue.
   */
  private showTrapModal(trap: FigureFourTrap): void {
    this.activeTrap = trap;
    this.trapDied = false;
    this.eventModalOpen = true;
    this.explore?.pause();
    this.renderTrapCard();
  }

  private renderTrapCard(): void {
    const trap = this.activeTrap;
    if (!trap || !this.player) return;
    const view = trap.view();
    this.root.querySelector("#trap-overlay")?.remove();

    const rows: string[] = [];
    if (view.hpAfter < view.hpBefore)
      rows.push(
        `<div class="event-outcome-row harm"><span class="event-outcome-delta">−${view.hpBefore - view.hpAfter} HP</span><span class="event-outcome-range">HP ${view.hpBefore} → ${view.hpAfter}</span></div>`
      );
    else if (trap.done && trap.passed)
      rows.push(
        `<div class="event-outcome-row benefit"><span class="event-outcome-note">You made it through</span></div>`
      );
    else if (trap.done)
      rows.push(
        `<div class="event-outcome-row neutral"><span class="event-outcome-note">You walk away — HP and gold unchanged</span></div>`
      );

    const buttons = trap.done
      ? `<button class="btn event-continue" id="trap-continue-btn">Continue</button>`
      : `<div class="event-choices">${view.choices
          .map(
            (c) =>
              `<button class="btn trap-choice" id="trap-choice-${c.id}">${esc(c.label)}<span class="trap-choice-detail">${esc(c.detail)}</span></button>`
          )
          .join("")}</div>`;

    const overlay = document.createElement("div");
    overlay.id = "trap-overlay";
    overlay.className = `tone-${view.tone}`;
    overlay.innerHTML = `
      <div class="event-card" role="dialog" aria-modal="true" aria-label="The Stone Plate">
        <div class="event-glyph tone-${view.tone}">${eventGlyphSvg(view.tone)}</div>
        <h2 class="event-title">${esc(view.title)}</h2>
        <p class="event-desc">${esc(view.description)}</p>
        ${view.checkLine ? `<p class="event-check">${esc(view.checkLine)}</p>` : ""}
        ${view.outcome ? `<p class="event-outcome-text">${esc(view.outcome)}</p>` : ""}
        ${rows.join("")}
        ${buttons}
      </div>
    `;
    this.root.appendChild(overlay);
    if (trap.done) {
      overlay.querySelector("#trap-continue-btn")!.addEventListener("click", () => this.dismissTrapModal());
    } else {
      for (const c of view.choices) {
        overlay
          .querySelector(`#trap-choice-${c.id}`)!
          .addEventListener("click", () => this.onTrapChoice(c.id));
      }
    }
  }

  /** A trap choice was tapped: feed it to the state machine, journal
   *  the result, refresh the bars, and re-render the card (or its
   *  final Continue beat when the encounter has concluded). */
  private onTrapChoice(id: "inspect" | "study" | "ease" | "shove" | "squeeze" | "leave"): void {
    const trap = this.activeTrap;
    if (!trap || trap.done) return;
    const res = trap.choose(id);
    this.journal.addMany(res.lines);
    this.updateAdventureBars();
    const view = trap.view();
    if (view.hpAfter < view.hpBefore) this.flashEventTone("harm");
    else if (res.done && res.passed) this.flashEventTone("benefit");
    if (res.playerDied) this.trapDied = true;
    this.renderTrapCard();
  }

  /** Trap Continue tapped: unblock walking; defeat follows if it killed. */
  private dismissTrapModal(): void {
    this.root.querySelector("#trap-overlay")?.remove();
    this.eventModalOpen = false;
    this.activeTrap = null;
    const died = this.trapDied;
    this.trapDied = false;
    if (this.canResumeExplore()) this.explore?.resume();
    if (died) this.showAdventureDefeat();
    else this.saveGame(); // trap concluded: snapshot the outcome
  }

  /**
   * Tone feedback on the hero/scene the moment an event fires: a shake
   * + red edge-pulse for harm, a gold-green glow pulse for benefit, a
   * soft border pulse for neutral. CSS animations; the class removes
   * itself so the next event re-triggers cleanly.
   */
  private flashEventTone(tone: WalkEvent["tone"]): void {
    const cls = `event-flash-${tone}`;
    this.root.classList.remove("event-flash-harm", "event-flash-benefit", "event-flash-neutral");
    // Restart the animation even if the same tone fired last time.
    void (this.root as HTMLElement).offsetWidth;
    this.root.classList.add(cls);
    window.setTimeout(() => this.root.classList.remove(cls), 1100);
  }

  /**
   * Walk-event damage killed the hero outside combat: same game-over
   * beat as combat defeat. Freeze the clearing, swap the footer for the
   * defeat panel, and offer a fresh hero. Journal already holds the
   * event + DEFEAT lines.
   */
  private showAdventureDefeat(): void {
    // Death ends the run for good: Continue must not resurrect.
    this.clearSave();
    this.explore?.pause();
    this.updateAdventureBars();
    const footer = this.root.querySelector(".action-footer");
    if (!footer) return;
    footer.innerHTML = `
      <div class="combat-over">
        <h2 class="defeat-title">💀 Your adventure ends here.</h2>
        <p class="hint">The wilds claim another hero.</p>
        <button class="btn" id="retry-btn" style="margin-top:12px">🗡️ Create a New Hero</button>
      </div>`;
    footer.querySelector("#retry-btn")!.addEventListener("click", () => this.showCreation());
  }

  /**
   * Character sheet overlay. The old sticky journal-profile block used to
   * live inside the log's scroll box, where on phones it covered the text
   * scrolling beneath it. Now the 🎒 button opens this instead: a fixed
   * full-viewport panel with the same info, built fresh from the player
   * each time it opens. Back removes the overlay, so the adventure or
   * combat screen underneath is exactly as it was — no state is rebuilt.
   */
  private openSheet(): void {
    if (!this.player || this.root.querySelector("#sheet-overlay")) return;
    if (this.root.querySelector("#menu-overlay")) return;
    const lines = this.player.summaryLines();
    const [title, ...rest] = lines;
    const art = heroArt(this.player.speciesName, this.player.className);
    const overlay = document.createElement("div");
    overlay.id = "sheet-overlay";
    overlay.innerHTML = `
      <div class="sheet-card">
        ${art ? `<span class="art-wrap sheet-art-wrap"><img class="sheet-art" src="${art.src}" alt="${esc(art.alt)}" draggable="false" />${classChipHtml(this.player.speciesName, this.player.className, "lg")}</span>` : ""}
        <h2 class="sheet-title">${esc(title ?? "🗡️ HERO PROFILE")}</h2>
        ${rest.map((l) => `<div class="journal-line">${esc(l)}</div>`).join("")}
        <button class="btn" id="sheet-back-btn" style="margin-top:12px">← Back</button>
      </div>
    `;
    this.root.appendChild(overlay);
    // The sheet covers the scene — stop rendering behind it.
    this.explore?.pause();
    this.arena?.pause();
    overlay.querySelector("#sheet-back-btn")!.addEventListener("click", () => {
      overlay.remove();
      if (this.canResumeExplore()) this.explore?.resume();
      else if (this.screen === "combat") this.arena?.resume();
    });
  }

  /**
   * Menu overlay (Danny's Dec 12 playtest ask): the shop and the player's
   * inventory on their own screen, instead of cards crowding the
   * adventure screen and pushing the 3D scene off the top. Same pattern
   * as the character sheet — fixed full-viewport panel, built fresh from
   * the player on open, Back removes it and the adventure underneath is
   * exactly as it was. Adventure-screen only, matching where the shop
   * used to live: no mid-combat shopping (combat keeps its own potion
   * button). Inventory lists what the hero actually carries today —
   * gold, potions, weapon — as rows that can grow with future items.
   * PoGo layout v2 (Dec 24): the menu also carries the Hero section —
   * since the adventure screen went full-screen world, everything
   * the old hero panel showed (name, species/class, level, XP, AC,
   * distance) lives here now, with a button through to the full
   * character sheet for stats/traits.
   */
  private openMenu(): void {
    if (!this.player || this.screen !== "adventure") return;
    if (this.root.querySelector("#menu-overlay")) return;
    if (this.root.querySelector("#sheet-overlay")) return;
    const player = this.player;
    const overlay = document.createElement("div");
    overlay.id = "menu-overlay";
    overlay.innerHTML = `
      <div class="sheet-card menu-card">
        <h2 class="sheet-title">🎒 Menu</h2>

        <h3 class="menu-section">🧙 Hero</h3>
        <div class="inv-row"><span>🗡️ ${esc(player.name)}</span><strong>${esc(player.speciesName)} · ${esc(player.className)}</strong></div>
        <div class="inv-row"><span>⭐ Level</span><strong id="menu-level">${player.level}</strong></div>
        <div class="inv-row"><span>✨ XP</span><strong id="menu-xp">${player.xp} / ${xpForLevel(player.level)}</strong></div>
        <div class="inv-row"><span>🛡️ Armor Class</span><strong id="menu-ac">${player.ac}</strong></div>
        <div class="inv-row"><span>👟 Distance walked</span><strong><span id="menu-dist">${Math.floor(this.engine?.totalDistance ?? 0)}</span> m</strong></div>
        <button class="btn secondary" id="menu-sheet-btn" style="width:100%;margin-top:6px">🧙 Full hero sheet</button>

        <h3 class="menu-section">Inventory</h3>
        <div class="inv-row"><span>❤️ HP</span><strong id="menu-hp">${player.hp}/${player.maxHp}</strong></div>
        <div class="inv-row"><span>🪙 Gold</span><strong id="menu-gold">${player.gold}</strong></div>
        <div class="inv-row"><span>🧪 ${esc(POTION.name)}</span><strong>× <span id="menu-potions">${player.potions}</span></strong></div>
        <div class="inv-row"><span>🗡️ Weapon</span><strong>${esc(player.weapon)} (1d${player.damageDice}${player.weaponBonus > 0 ? ` +${player.weaponBonus}` : ""})</strong></div>${player.armorName ? `<div class="inv-row"><span>🛡️ Armor</span><strong>${esc(player.armorName)} (+${player.armorTier} AC)</strong></div>` : ""}

        <h3 class="menu-section">🛒 Shop</h3>
        <p class="hint" style="text-align:left;margin:4px 0 8px">${esc(POTION.name)} — restores 2d4+2 HP. Costs ${POTION.price}g.</p>
        <div class="shop-row">
          <button class="btn secondary" id="buy-potion-btn">🧪 Buy (${POTION.price}g)</button>
          <button class="btn secondary" id="drink-potion-btn">🥤 Drink</button>
        </div>
        <p class="hint menu-feedback" id="menu-feedback"></p>

        <button class="btn" id="menu-back-btn" style="margin-top:12px">← Back</button>
      </div>
    `;
    this.root.appendChild(overlay);
    // The menu covers the clearing — stop rendering behind it, exactly
    // like the character sheet. Back resumes where he left off.
    this.explore?.pause();
    this.updateAdventureBars(); // sync drink-button disabled state

    const feedback = overlay.querySelector("#menu-feedback")!;
    const showResult = (lines: string[]) => {
      // The journal (behind the overlay) keeps the permanent record;
      // echo the result here so buy/drink never feel unanswered.
      this.journal.addMany(lines);
      feedback.textContent = lines.map((l) => l.trim()).join(" ");
      this.updateAdventureBars();
      this.saveGame(); // shop/inventory changes settle the snapshot too
    };

    // Through to the full sheet (stats, traits, abilities): close the
    // menu first — openSheet refuses to stack over another overlay.
    overlay.querySelector("#menu-sheet-btn")!.addEventListener("click", () => {
      overlay.remove();
      this.openSheet();
    });
    overlay.querySelector("#buy-potion-btn")!.addEventListener("click", () => {
      showResult(player.buyPotion());
    });
    // Drinking outside combat is allowed (D&D lets you quaff anytime) —
    // it's how a solo hero tops up between fights. No monster to answer.
    overlay.querySelector("#drink-potion-btn")!.addEventListener("click", () => {
      if (player.potions <= 0 || player.hp >= player.maxHp) return;
      showResult(player.quaffPotion());
    });
    overlay.querySelector("#menu-back-btn")!.addEventListener("click", () => {
      overlay.remove();
      if (this.canResumeExplore()) this.explore?.resume();
    });
  }

  // ------------------------------------------------------------------- combat

  /** Release the combat arena's GL context (leaving combat / new hero). */
  private disposeArena(): void {
    this.arena?.dispose();
    this.arena = null;
    this.wheelOpen = false;
    this.moveMode = false;
    this.reopenWheelOnArrive = false;
    this.arenaAnchors = null;
    this.rollPopQueue = [];
    if (this.rollPopTimer) window.clearTimeout(this.rollPopTimer);
    this.rollPopTimer = 0;
  }

  private showCombat(monster: Monster): void {
    if (!this.player) return;
    this.setMode("combat");
    this.screen = "combat";
    // Whatever route led here (gold ring, Face button, 2D Walk tap),
    // the pending encounter is now the fight: clear it, hide the ring,
    // and pause the scene. The innerHTML swap below detaches its
    // element; the handle (and player position) survive for the return.
    this.pendingMonster = null;
    if (this.explore) {
      this.explore.setEncounterActive(false);
      this.explore.pause();
    }
    this.disposeArena();
    const player = this.player;
    this.combat = new Combat(player, monster);
    this.combatBusy = false;
    this.monsterStartHp = Math.max(1, monster.hp);

    const canBreath = player.speciesName === "Dragonborn";
    const abilities = player.availableAbilities();
    const abilityButtons = abilities
      .map(
        (a) => `<button class="btn secondary ability-btn" data-ability="${esc(a.id)}">${a.emoji} ${esc(a.name)}</button>`
      )
      .join("");
    const hasAbility = canBreath || abilities.length > 0;

    const monsterArt = MONSTER_ART[monster.name];
    const heroImg = heroArt(player.speciesName, player.className);

    this.lastPlHp = player.hp;
    this.moveMode = false;
    this.reopenWheelOnArrive = false;
    this.wheelOpen = false;

    // Combat v3 (Dec 18, Danny's vision): the fight opens in a meadow
    // arena like the clearing — hero foreground, monster facing them,
    // floating HP/AC labels overhead. Tap the hero for the radial wheel
    // (Attack / Move / Ability / Bag / Flee); attack rolls pop up big.
    // Grid-free movement (Dec 18): Move puts a range ring in the arena
    // and a ground tap walks the hero there — no battle map anywhere.
    // The v2 ticker log stays under the arena, and a slim command bar
    // remains as fallback (its Move button enters the same move mode;
    // without WebGL the move mode offers a step pad instead of taps).
    // Explicit arc angles: Attack on top where the thumb expects it,
    // Move/Ability upper sides, Bag/Flee lower sides.
    const wheelSlots: { id: string; icon: string; label: string; angle: number }[] = [
      { id: "attack", icon: "⚔️", label: "Attack", angle: -90 },
      { id: "move", icon: "👟", label: "Move", angle: -148 },
      ...(hasAbility ? [{ id: "ability", icon: "✨", label: "Ability", angle: -32 }] : []),
      { id: "bag", icon: "🎒", label: "Bag", angle: hasAbility ? 168 : -32 },
      { id: "flee", icon: "🏃", label: "Flee", angle: 12 },
    ];
    const wheelButtons = wheelSlots
      .map((slot) =>
        `<button class="wheel-btn" data-wheel="${slot.id}" style="--a:${slot.angle}deg" aria-label="${slot.label}"><span class="wheel-icon">${slot.icon}</span><span class="wheel-label">${slot.label}</span></button>`)
      .join("");

    this.root.innerHTML = `
      <div class="arena-wrap" id="arena-wrap">
        <div id="arena-slot" class="arena-slot">
          <div class="arena-fallback" id="arena-fallback">
            ${monsterArt ? `<img class="arena-monster-art combatant-art" src="${monsterArt.src}" alt="${esc(monsterArt.alt)}" draggable="false" />` : ""}
            <div class="stage-scrim"></div>
            ${heroImg ? `<button class="arena-hero-tap" id="hero-tap-btn" aria-label="Tap your hero for actions"><img class="arena-hero-art combatant-art" src="${heroImg.src}" alt="${esc(heroImg.alt)}" draggable="false" /></button>` : ""}
          </div>
        </div>

        <div class="float-label monster-label" id="mon-label">
          <div class="float-top"><span class="float-name">👹 ${esc(monster.name)}</span><span class="ac-chip" title="Armor Class">🛡️ ${monster.ac}</span></div>
          <div class="float-hp"><div class="hpbar monster"><div id="mon-hp-fill" style="width:100%"></div></div><strong id="mon-hp-text">${monster.hp}</strong></div>
        </div>

        <div class="float-label hero-label" id="pl-label">
          <div class="float-top">${classChipHtml(player.speciesName, player.className, "sm")}<span class="float-name">${esc(player.name)} <span class="float-sub">Lv ${player.level}</span></span><span class="ac-chip" title="Armor Class">🛡️ ${player.ac}</span></div>
          <div class="float-hp"><div class="hpbar"><div id="pl-hp-fill" style="width:${hpWidth(player.hp, player.maxHp)}"></div></div><strong id="pl-hp-text">${player.hp}/${player.maxHp}</strong></div>
          <div class="float-xp"><div class="hpbar progress"><div id="pl-xp-fill" style="width:${Math.min(100, (player.xp / xpForLevel(player.level)) * 100)}%"></div></div><span id="pl-xp-text">${player.xp}/${xpForLevel(player.level)} XP</span></div>
        </div>

        <div class="roll-pop" id="roll-pop-mon" aria-hidden="true"></div>
        <div class="roll-pop" id="roll-pop-pl" aria-hidden="true"></div>
        <div class="dmg-pop" id="pl-pop" aria-hidden="true"></div>

        <button class="btn secondary btn-small arena-sheet-btn" id="sheet-btn" aria-label="Open character sheet">🧙 Hero</button>
        <button class="hero-hint" id="hero-hint">👆 Tap your hero</button>

        <div class="wheel-menu" id="wheel-menu" hidden>
          <div class="wheel-ring"></div>
          ${wheelButtons}
        </div>

        <div class="arena-panel" id="ability-panel" hidden>
          <div class="bar-label map-head"><span>✨ Ability</span><button class="btn secondary btn-small" id="ability-close" aria-label="Close ability menu">✕</button></div>
          <div class="btn-row wrap">
            ${canBreath ? `<button class="btn secondary" id="wheel-breath-btn">🐉 Breath Weapon</button>` : ""}
            ${abilities.map((a) => `<button class="btn secondary wheel-ability-btn" data-ability="${esc(a.id)}">${a.emoji} ${esc(a.name)}</button>`).join("")}
          </div>
          <p class="hint map-help">${canBreath ? "🐉 Breath: 2d6, once per fight, needs melee range. " : ""}Abilities are once per fight.</p>
        </div>

        <div class="arena-panel" id="bag-panel" hidden>
          <div class="bar-label map-head"><span>🎒 Bag</span><button class="btn secondary btn-small" id="bag-close" aria-label="Close bag">✕</button></div>
          <div class="inv-row"><span>🧪 ${esc(POTION.name)} (swift — drink + attack)</span><strong>× <span id="bag-potions">${player.potions}</span></strong></div>
          <div class="inv-row"><span>🪙 Gold</span><strong id="bag-gold">${player.gold}</strong></div>
          <div class="inv-row"><span>🗡️ Weapon</span><strong>${esc(player.weapon)} (1d${player.damageDice}${player.weaponBonus > 0 ? ` +${player.weaponBonus}` : ""})</strong></div>${player.armorName ? `<div class="inv-row"><span>🛡️ Armor</span><strong>${esc(player.armorName)} (+${player.armorTier} AC)</strong></div>` : ""}
          <button class="btn" id="bag-drink-btn" style="margin-top:8px">🧪 Drink potion</button>
        </div>
      </div>

      <div id="journal-slot" class="ticker-slot"></div>

      <div class="range-strip">
        <p class="hint" id="range-hint"></p>
      </div>

      <div id="move-banner" class="move-banner" hidden>
        <span class="move-banner-text">👟 <b>Move mode</b> — tap a spot in the arena to walk there. Gold ring = your range; the monster's ring turns green when you'd be in melee reach.</span>
        <button class="btn secondary btn-small" id="move-cancel">✕ Done</button>
      </div>

      <div id="move-pad" class="move-pad" hidden>
        <div class="bar-label"><span>👟 Step (no-3D fallback)</span></div>
        <div class="btn-row wrap">
          <button class="btn secondary" data-step="0,-1">⬆ Toward foe</button>
          <button class="btn secondary" data-step="-1,0">⬅ Left</button>
          <button class="btn secondary" data-step="1,0">➡ Right</button>
          <button class="btn secondary" data-step="0,1">⬇ Back away</button>
        </div>
        <p class="hint map-help">One reposition per round — moving never costs your attack.</p>
      </div>

      <div id="combat-controls" class="action-footer command-bar">
        ${canBreath || abilityButtons ? `<div class="btn-row wrap">${canBreath ? `<button class="btn secondary" id="breath-btn">🐉 Breath</button>` : ""}${abilityButtons}</div>` : ""}
        <div class="btn-row command-row">
          <button class="btn attack-btn" id="attack-btn">⚔️ Attack</button>
          <button class="btn secondary" id="move-btn">👟 Move</button>
          <button class="btn secondary" id="potion-btn">🧪 (${player.potions})</button>
          <button class="btn secondary" id="wait-btn">⏳ Wait</button>
          <button class="btn secondary" id="flee-btn">🏃 Flee</button>
        </div>
        <p class="hint combat-help">👆 Tap your hero for the action wheel. 👟 Move: tap the ground in the arena. 🧪 Potion is swift. ⏳ Wait lets it come to you.</p>
      </div>
    `;

    // 3D arena when WebGL is available; painted fallback otherwise.
    if (this.isExploreSupported()) {
      try {
        this.arena = this.arenaFactory(
          {
            onHeroTap: () => {
              if (this.moveMode) this.exitMoveMode();
              else this.setWheelOpen(!this.wheelOpen);
            },
            onGroundTap: (point) => this.onArenaGroundTap(point),
            onMoveArrived: (side) => this.onArenaMoveArrived(side),
            onAnchors: (a) => this.positionArenaOverlays(a),
          },
          { species: player.speciesName, className: player.className },
          monster.name,
          { hero: this.combat.grid.player, monster: this.combat.grid.monster },
        );
        const slot = this.root.querySelector("#arena-slot")!;
        slot.innerHTML = "";
        slot.appendChild(this.arena.element);
        this.arena.start();
        this.syncArenaPositions(true);
      } catch {
        this.arena = null; // fallback art already in place
      }
    }

    this.journal.element.classList.add("combat-log");
    this.root.querySelector("#journal-slot")!.appendChild(this.journal.element);
    this.root.querySelector("#sheet-btn")!.addEventListener("click", () => this.openSheet());
    this.root.querySelector("#move-cancel")!.addEventListener("click", () => this.exitMoveMode());
    this.root.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [dx, dy] = btn.dataset["step"]!.split(",").map(Number);
        this.onFallbackStep(dx, dy);
      });
    });
    this.root.querySelector("#hero-hint")!.addEventListener("click", () => this.setWheelOpen(!this.wheelOpen));
    const heroTap = this.root.querySelector("#hero-tap-btn");
    if (heroTap) heroTap.addEventListener("click", () => this.setWheelOpen(!this.wheelOpen));

    // Wheel actions: same handlers as the fallback bar, plus Move/Bag.
    this.root.querySelectorAll<HTMLButtonElement>("[data-wheel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = btn.dataset["wheel"]!;
        this.setWheelOpen(false);
        if (action === "attack") this.onAttack();
        else if (action === "move") this.enterMoveMode();
        else if (action === "flee") this.onFlee();
        else if (action === "bag") this.setBagOpen(true);
        else if (action === "ability") this.onWheelAbility();
      });
    });
    this.root.querySelector("#ability-close")!.addEventListener("click", () => this.setAbilityOpen(false));
    this.root.querySelector("#bag-close")!.addEventListener("click", () => this.setBagOpen(false));
    this.root.querySelector("#bag-drink-btn")!.addEventListener("click", () => {
      this.onPotion();
      this.syncBag();
    });
    const wheelBreath = this.root.querySelector("#wheel-breath-btn");
    if (wheelBreath) wheelBreath.addEventListener("click", () => { this.setAbilityOpen(false); this.onBreath(); });
    this.root.querySelectorAll<HTMLButtonElement>(".wheel-ability-btn").forEach((btn) => {
      btn.addEventListener("click", () => { this.setAbilityOpen(false); this.onAbility(btn.dataset["ability"]!); });
    });

    this.journal.addMany(this.combat.start());

    // Monster opening turn when it wins initiative.
    if (!this.combat.playerFirst) {
      this.combatLines(this.combat.monsterAttack());
      if (this.combat.over) {
        this.finishCombat();
        return;
      }
    }
    this.updateCombatBars();
    // Sync every button: potion-empty, breath-spent, ability-spent, and the
    // range gating (a melee hero opens out of range with Attack off).
    this.setCombatButtons(true);
    // Melee hero opening out of range needs to close distance first —
    // drop straight into arena move mode; it hands the wheel back the
    // moment the hero's glide lands.
    if (!this.combat.playerInRange() && !this.combat.playerRanged()) this.enterMoveMode();

    this.root.querySelector("#attack-btn")!.addEventListener("click", () => this.onAttack());
    this.root.querySelector("#move-btn")!.addEventListener("click", () => this.enterMoveMode());
    this.root.querySelector("#wait-btn")!.addEventListener("click", () => this.onWait());
    this.root.querySelector("#potion-btn")!.addEventListener("click", () => this.onPotion());
    this.root.querySelector("#flee-btn")!.addEventListener("click", () => this.onFlee());
    const breathBtn = this.root.querySelector("#breath-btn");
    if (breathBtn) breathBtn.addEventListener("click", () => this.onBreath());
    this.root.querySelectorAll<HTMLButtonElement>(".ability-btn").forEach((btn) => {
      btn.addEventListener("click", () => this.onAbility(btn.dataset["ability"]!));
    });
  }

  /**
   * Position floating labels + wheel from arena anchor points (3D mode).
   * Called every frame by the arena; cheap style writes, transform only.
   */
  private positionArenaOverlays(a: ArenaAnchors): void {
    this.arenaAnchors = a;
    const wrap = this.root.querySelector<HTMLElement>("#arena-wrap");
    if (!wrap) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    const place = (sel: string, x: number, y: number) => {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) return;
      const cx = Math.max(84, Math.min(w - 84, x));
      const cy = Math.max(58, Math.min(h - 8, y));
      el.style.left = `${cx}px`;
      el.style.top = `${cy}px`;
    };
    place("#mon-label", a.monster.x, a.monster.y);
    place("#pl-label", a.hero.x, a.hero.y);
    if (this.wheelOpen) this.placeWheel(a.heroBody);
  }

  /** Center the wheel on the hero, clamped inside the arena. */
  private placeWheel(center?: { x: number; y: number }): void {
    const wrap = this.root.querySelector<HTMLElement>("#arena-wrap");
    const wheel = this.root.querySelector<HTMLElement>("#wheel-menu");
    if (!wrap || !wheel) return;
    const w = wrap.clientWidth || 400;
    const h = wrap.clientHeight || 380;
    const c = center ?? this.arenaAnchors?.heroBody ?? { x: w * 0.32, y: h * 0.66 };
    const x = Math.max(118, Math.min(w - 118, c.x));
    const y = Math.max(128, Math.min(h - 40, c.y));
    wheel.style.left = `${x}px`;
    wheel.style.top = `${y}px`;
  }

  private setWheelOpen(open: boolean): void {
    if (open && (this.combatBusy || !this.combat || this.combat.over)) return;
    this.wheelOpen = open;
    const wheel = this.root.querySelector<HTMLElement>("#wheel-menu");
    if (wheel) {
      wheel.hidden = !open;
      if (open) {
        this.setBagOpen(false);
        this.setAbilityOpen(false);
        this.placeWheel();
        this.setCombatButtons(!this.combatBusy);
      }
    }
    const hint = this.root.querySelector<HTMLElement>("#hero-hint");
    if (hint) hint.style.opacity = open ? "0" : "";
    this.root.querySelector("#arena-wrap")?.classList.toggle("wheel-open", open);
  }

  private setBagOpen(open: boolean): void {
    const panel = this.root.querySelector<HTMLElement>("#bag-panel");
    if (panel) panel.hidden = !open;
    if (open) this.syncBag();
  }

  private setAbilityOpen(open: boolean): void {
    const panel = this.root.querySelector<HTMLElement>("#ability-panel");
    if (panel) panel.hidden = !open;
    if (open) this.setCombatButtons(!this.combatBusy);
  }

  /** Wheel Ability: fire directly when there's one choice, else list them. */
  private onWheelAbility(): void {
    if (!this.player || !this.combat) return;
    const canBreath = this.player.speciesName === "Dragonborn" && !this.player.breathWeaponUsed;
    const abilities = this.player.availableAbilities();
    if (canBreath && abilities.length === 0) this.onBreath();
    else if (!canBreath && abilities.length === 1) this.onAbility(abilities[0].id);
    else this.setAbilityOpen(true);
  }

  private syncBag(): void {
    if (!this.player) return;
    const potions = this.root.querySelector("#bag-potions");
    const gold = this.root.querySelector("#bag-gold");
    const drink = this.root.querySelector<HTMLButtonElement>("#bag-drink-btn");
    if (potions) potions.textContent = `${this.player.potions}`;
    if (gold) gold.textContent = `${this.player.gold}`;
    if (drink) drink.disabled = this.player.potions <= 0 || this.combatBusy;
  }

  /**
   * Journal combat lines AND stage them: dice popups over the target,
   * lunge from the attacker, hurt shake on a damaging hit. Mechanics
   * are untouched — this only reads the lines combat.ts already wrote.
   */
  private combatLines(lines: string[]): void {
    this.journal.addMany(lines);
    this.stageCombatLines(lines);
  }

  private stageCombatLines(lines: string[]): void {
    const text = lines.join("\n");
    // Hero weapon/spell attack rolls (possibly two: Action Surge etc).
    const heroRolls = [...text.matchAll(/🎲 Attack Roll: (\d+) \+ (-?\d+)[^\n]*?= (\d+) vs Enemy AC (\d+)/g)];
    const moonRolls = [...text.matchAll(/🌙 \[Moonbeam\] Attack Roll: (\d+) \+ (-?\d+) = (\d+) vs Enemy AC (\d+)/g)];
    const enemyRolls = [...text.matchAll(/🎲 Enemy Attack Roll: (\d+) \+ (-?\d+) = (\d+) vs your AC (\d+)/g)];
    const dealt = [...text.matchAll(/💥 Dealt (\d+) damage/g)].map((m) => +m[1]);
    const crits = (text.match(/CRITICAL HIT/g) ?? []).length;
    const heroHits = (text.match(/⚔️ HIT!/g) ?? []).length + crits;
    const heroMisses = (text.match(/🛡️ MISS!/g) ?? []).length;

    if (heroRolls.length || moonRolls.length) {
      this.arena?.lunge("hero");
      const rolls = [...heroRolls, ...moonRolls];
      rolls.forEach((m, i) => {
        const crit = +m[1] === 20;
        const hit = crit || +m[3] >= +m[4];
        const dmg = hit ? dealt[i] : undefined;
        this.queueRollPop(
          "monster",
          `🎲 <b>${m[1]}</b>${+m[2] >= 0 ? "+" : ""}${m[2]} = <b>${m[3]}</b> vs AC ${m[4]}<br>` +
            (crit ? `💥 <b>CRIT!</b>` : hit ? `⚔️ <b>HIT!</b>` : `🛡️ <b>MISS</b>`) +
            (dmg ? ` <span class="pop-dmg-num">-${dmg}</span>` : ""),
          crit ? "pop-crit" : hit ? "pop-hit" : "pop-miss",
        );
      });
      if (heroHits > 0) window.setTimeout(() => this.arena?.hurt("monster"), 300);
    } else if (heroMisses > 0) {
      this.arena?.lunge("hero");
    }

    // Auto-hit / save-style damage with no attack roll.
    const special = text.match(
      /(?:🐉 \[Dragonborn Breath Weapon\] Elemental burst for|✨ \[Magic Missile\] Unerring darts of force strike for|🎭 \[Vicious Mockery\] Your insults cut deep:) (\d+)/,
    );
    if (special) {
      this.arena?.lunge("hero");
      const icon = text.includes("Breath Weapon") ? "🐉" : text.includes("Magic Missile") ? "✨" : "🎭";
      this.queueRollPop("monster", `${icon} <span class="pop-dmg-num">-${special[1]}</span>`, "pop-hit");
      window.setTimeout(() => this.arena?.hurt("monster"), 300);
    }
    const moonDmg = text.match(/🌙 Searing moonlight for (\d+)/);
    if (moonDmg && !moonRolls.length) {
      this.queueRollPop("monster", `🌙 <span class="pop-dmg-num">-${moonDmg[1]}</span>`, "pop-hit");
    }

    if (enemyRolls.length) {
      this.arena?.lunge("monster");
      const ouch = text.match(/🩸 OUCH! Hits for (\d+) damage/);
      enemyRolls.forEach((m) => {
        const hit = +m[3] >= +m[4];
        this.queueRollPop(
          "hero",
          `🎲 <b>${m[1]}</b>+${m[2]} = <b>${m[3]}</b> vs AC ${m[4]}<br>` +
            (hit ? `🩸 <b>HIT!</b>` : `💨 <b>DODGED!</b>`) +
            (hit && ouch ? ` <span class="pop-dmg-num">-${ouch[1]}</span>` : ""),
          hit ? "pop-enemy-hit" : "pop-miss",
        );
      });
      if (ouch) window.setTimeout(() => this.arena?.hurt("hero"), 300);
    } else if (text.includes("rushes across the battlefield")) {
      this.arena?.lunge("monster");
    }
  }

  /** Show dice popups one at a time so each roll can be read. */
  private queueRollPop(side: "hero" | "monster", html: string, cls: string): void {
    this.rollPopQueue.push({ side, html, cls });
    if (this.rollPopTimer) return;
    const next = () => {
      const pop = this.rollPopQueue.shift();
      if (!pop) {
        this.rollPopTimer = 0;
        return;
      }
      const el = this.root.querySelector<HTMLElement>(
        pop.side === "monster" ? "#roll-pop-mon" : "#roll-pop-pl",
      );
      if (el) {
        el.innerHTML = pop.html;
        el.className = `roll-pop ${pop.cls}`;
        // Anchor above the target's floating label when we know where it is.
        const wrap = this.root.querySelector<HTMLElement>("#arena-wrap");
        const anchor = pop.side === "monster" ? this.arenaAnchors?.monster : this.arenaAnchors?.hero;
        if (wrap && anchor) {
          el.style.left = `${Math.max(92, Math.min(wrap.clientWidth - 92, anchor.x))}px`;
          el.style.top = `${Math.max(8, anchor.y - 118)}px`;
        } else {
          el.style.left = pop.side === "monster" ? "64%" : "34%";
          el.style.top = pop.side === "monster" ? "6%" : "34%";
        }
        void el.offsetWidth; // restart animation
        el.classList.add("show");
      }
      this.rollPopTimer = window.setTimeout(next, 1050);
    };
    next();
  }

  /**
   * Enter arena move mode (wheel Move, fallback-bar Move, or auto-entry
   * for a melee hero opening out of range). The arena shows the hero's
   * move-radius ring and the monster's reach ring; a ground tap walks
   * the hero there. Without WebGL there's no ground to tap, so the
   * step pad stands in. One reposition per round, as always.
   */
  private enterMoveMode(): void {
    if (this.combatBusy || !this.combat || this.combat.over) return;
    if (this.combat.moveDestinations().length === 0) {
      this.journal.add("👟 You've already repositioned this round — attack!");
      return;
    }
    this.moveMode = true;
    this.setWheelOpen(false);
    this.arena?.setMoveMode(true, this.combat.grid.adjacent());
    // Move mode owns the arena surface: the hint pill becomes a pure
    // instruction (pointer-events off via .move-active) so it can never
    // swallow a ground tap — Dec 19 round-2 pointer-events audit.
    this.root.querySelector("#arena-wrap")?.classList.add("move-active");
    const banner = this.root.querySelector<HTMLElement>("#move-banner");
    if (banner) banner.hidden = false;
    const pad = this.root.querySelector<HTMLElement>("#move-pad");
    if (pad) pad.hidden = !!this.arena; // pad only when there's no arena to tap
    const hint = this.root.querySelector<HTMLElement>("#hero-hint");
    if (hint) hint.textContent = "👟 Tap the ground to move";
  }

  /** Leave move mode without moving (cancel button, hero tap, new turn). */
  private exitMoveMode(): void {
    if (!this.moveMode) return;
    this.moveMode = false;
    this.arena?.setMoveMode(false, !!this.combat?.grid.adjacent());
    this.root.querySelector("#arena-wrap")?.classList.remove("move-active");
    const banner = this.root.querySelector<HTMLElement>("#move-banner");
    if (banner) banner.hidden = true;
    const pad = this.root.querySelector<HTMLElement>("#move-pad");
    if (pad) pad.hidden = true;
    const hint = this.root.querySelector<HTMLElement>("#hero-hint");
    if (hint) hint.textContent = "👆 Tap your hero";
  }

  /**
   * Push the hidden cell positions into the arena (glide animation).
   * Called after every combat action; unchanged positions are no-ops
   * inside the arena, so this also animates the monster's chase.
   */
  private syncArenaPositions(instant = false): void {
    if (!this.arena || !this.combat) return;
    this.arena.syncPositions(
      gridToWorld(this.combat.grid.player),
      gridToWorld(this.combat.grid.monster),
      { instant, inMelee: this.combat.grid.adjacent() },
    );
  }

  /**
   * Arena ground tap: in move mode it's a move order; else it closes
   * the wheel. Round-2 rule (Dec 19 playtest — "I can't move"): a tap in
   * move mode must ALWAYS do something visible. A tap on a legal cell
   * moves there; a tap beyond range (or on the monster's own cell)
   * CLAMPS — the hero walks as far as allowed toward the tap — instead
   * of dying silently in the journal. Every tap drops a marker: gold at
   * an exact destination, amber at the clamped destination plus a red
   * marker on the raw tap, red alone when no move is left this round.
   * Tapping the hero's own cell cancels move mode, like tapping him.
   */
  private onArenaGroundTap(point: { x: number; z: number }): void {
    if (!this.combat || this.combat.over) return;
    if (!this.moveMode) {
      this.setWheelOpen(false);
      return;
    }
    if (this.combatBusy) return;
    const dests = this.combat.moveDestinations();
    if (dests.length === 0) {
      this.arena?.tapMarker(point, "denied");
      this.journal.add("👟 You've already repositioned this round — attack!");
      return;
    }
    const cell = worldToGrid(point.x, point.z);
    const player = this.combat.grid.player;
    if (cell.x === player.x && cell.y === player.y) {
      this.exitMoveMode();
      return;
    }
    const exact = dests.some((c) => c.x === cell.x && c.y === cell.y);
    const dest = exact ? cell : pickClampedDestination(dests, point);
    if (!dest) return;
    const before = { ...player };
    this.arena?.tapMarker(gridToWorld(dest), exact ? "exact" : "clamped");
    if (!exact) this.arena?.tapMarker(point, "denied");
    this.attemptMove(dest.x, dest.y, true);
    const moved =
      this.combat.grid.player.x !== before.x || this.combat.grid.player.y !== before.y;
    if (moved && !exact) {
      this.journal.add("👟 Too far for one move — walked as close as you could.");
    }
  }

  /**
   * Shared move path for arena taps and fallback-pad steps. A legal
   * move glides the hero (arena) and hands the wheel back on arrival —
   * Danny's move-then-attack flow. An illegal tap keeps move mode up
   * with the reason in the journal.
   */
  private attemptMove(x: number, y: number, fromArena: boolean): void {
    if (this.combatBusy || !this.combat || this.combat.over) return;
    const before = { ...this.combat.grid.player };
    this.journal.addMany(this.combat.movePlayer(x, y));
    const moved =
      this.combat.grid.player.x !== before.x || this.combat.grid.player.y !== before.y;
    if (!moved) {
      if (fromArena) this.journal.add("👟 Can't get there — stay inside the gold ring.");
      return;
    }
    this.exitMoveMode();
    this.updateCombatBars(); // syncs the arena: hero glides to the new cell
    this.setCombatButtons(true);
    // Wheel returns when the glide lands (or right away without one).
    if (this.arena) this.reopenWheelOnArrive = true;
    else this.setWheelOpen(true);
  }

  /** Glide finished: hero arrival reopens the wheel for move-then-attack. */
  private onArenaMoveArrived(side: "hero" | "monster"): void {
    if (side !== "hero") return;
    if (!this.reopenWheelOnArrive) return;
    this.reopenWheelOnArrive = false;
    if (this.combatBusy || !this.combat || this.combat.over) return;
    this.setWheelOpen(true);
  }

  /**
   * No-WebGL fallback step: stride up to a full move in one direction,
   * picking the farthest legal destination along it (stopping next to
   * the monster, never on it — moveDestinations already excludes it).
   */
  private onFallbackStep(dx: number, dy: number): void {
    if (!this.combat || !this.moveMode) return;
    const dests = this.combat.moveDestinations();
    const p = this.combat.grid.player;
    const along = dests
      .filter((c) => Math.sign(c.x - p.x) === dx && Math.sign(c.y - p.y) === dy &&
        (dx === 0 || c.y === p.y) && (dy === 0 || c.x === p.x))
      .sort((a, b) =>
        (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)) - (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)));
    if (along.length === 0) {
      this.journal.add("👟 Can't step that way.");
      return;
    }
    this.attemptMove(along[0].x, along[0].y, false);
  }

  /** Floating heal number over the hero label. */
  private popNumber(id: string, text: string, cls: string): void {
    const el = this.root.querySelector<HTMLElement>(id);
    if (!el) return;
    el.textContent = text;
    el.className = `dmg-pop ${cls}`;
    const wrap = this.root.querySelector<HTMLElement>("#arena-wrap");
    const anchor = this.arenaAnchors?.hero;
    if (wrap && anchor) {
      el.style.left = `${Math.max(70, Math.min(wrap.clientWidth - 70, anchor.x))}px`;
      el.style.top = `${Math.max(6, anchor.y - 96)}px`;
      el.style.right = "auto";
    }
    void el.offsetWidth; // restart the animation
    el.classList.add("show");
  }

  private setCombatButtons(enabled: boolean): void {
    const ids = ["#attack-btn", "#wait-btn", "#potion-btn", "#flee-btn", "#breath-btn", "#move-btn"];
    for (const id of ids) {
      const btn = this.root.querySelector<HTMLButtonElement>(id);
      if (btn) btn.disabled = !enabled;
    }
    // Move dies once this round's reposition is spent.
    const moveBtn = this.root.querySelector<HTMLButtonElement>("#move-btn");
    if (moveBtn && this.combat && this.combat.moveDestinations().length === 0) moveBtn.disabled = true;
    // Potion button is also dead when the pack is empty.
    const potionBtn = this.root.querySelector<HTMLButtonElement>("#potion-btn");
    if (potionBtn && this.player && this.player.potions <= 0) potionBtn.disabled = true;
    // Breath is only ever usable once per combat, and never mid-animation.
    const breath = this.root.querySelector<HTMLButtonElement>("#breath-btn");
    if (breath && this.combat && !this.combat.player.breathWeaponUsed) {
      breath.disabled = !enabled;
    } else if (breath) {
      breath.disabled = true;
    }
    // Ability buttons die once spent.
    this.root.querySelectorAll<HTMLButtonElement>(".ability-btn").forEach((btn) => {
      const spent =
        !this.combat || this.combat.player.abilitiesUsed.has(btn.dataset["ability"]!);
      btn.disabled = !enabled || spent;
    });
    // Wheel + ability-panel buttons mirror the fallback bar.
    const wheelState: Record<string, boolean> = {
      attack: enabled,
      move: enabled,
      ability: enabled,
      bag: true,
      flee: enabled,
    };
    if (this.combat && !this.combat.playerInRange()) wheelState["attack"] = false;
    if (this.combat && this.combat.moveDestinations().length === 0) wheelState["move"] = false;
    if (this.player && this.combat) {
      const breathReady = this.player.speciesName === "Dragonborn" && !this.player.breathWeaponUsed;
      if (!breathReady && this.player.availableAbilities().length === 0) wheelState["ability"] = false;
    }
    this.root.querySelectorAll<HTMLButtonElement>("[data-wheel]").forEach((btn) => {
      btn.disabled = !wheelState[btn.dataset["wheel"]!];
    });
    const wheelBreath = this.root.querySelector<HTMLButtonElement>("#wheel-breath-btn");
    if (wheelBreath && this.combat) {
      wheelBreath.disabled = !enabled || this.combat.player.breathWeaponUsed || !this.combat.grid.adjacent();
    }
    this.root.querySelectorAll<HTMLButtonElement>(".wheel-ability-btn").forEach((btn) => {
      const spent = !this.combat || this.combat.player.abilitiesUsed.has(btn.dataset["ability"]!);
      const outOfRange = !!this.combat && !this.combat.abilityInRange(btn.dataset["ability"]!);
      btn.disabled = !enabled || spent || outOfRange;
    });
    this.syncBag();
    // Range gating: melee weapons, breath, and most abilities need the hero
    // standing next to the monster. Ranged classes strike from anywhere.
    if (this.combat) {
      const atk = this.root.querySelector<HTMLButtonElement>("#attack-btn");
      if (atk && !this.combat.playerInRange()) atk.disabled = true;
      const breathBtn = this.root.querySelector<HTMLButtonElement>("#breath-btn");
      if (breathBtn && !this.combat.grid.adjacent()) breathBtn.disabled = true;
      this.root.querySelectorAll<HTMLButtonElement>(".ability-btn").forEach((btn) => {
        if (!this.combat!.abilityInRange(btn.dataset["ability"]!)) btn.disabled = true;
      });
    }
  }

  private onAttack(): void {
    if (this.combatBusy || !this.combat || this.combat.over) return;
    this.exitMoveMode();
    this.setWheelOpen(false);
    this.combatBusy = true;
    this.setCombatButtons(false);

    this.combatLines(this.combat.playerAttack());
    this.updateCombatBars();

    if (this.combat.over) {
      this.finishCombat();
      return;
    }
    // The monster answers a beat later, so taps feel turn-based.
    window.setTimeout(() => this.afterPlayerTurn(), 700);
  }

  /**
   * Hold your ground: skip the attack and let the monster come to you.
   * This is how a melee hero handles a distant enemy — charging in eats a
   * free hit, waiting lets it close on your terms. The monster answers
   * after the usual beat, exactly like after an attack.
   */
  private onWait(): void {
    if (this.combatBusy || !this.combat || this.combat.over) return;
    this.exitMoveMode();
    this.setWheelOpen(false);
    this.combatBusy = true;
    this.setCombatButtons(false);

    this.journal.add("⏳ You hold your ground, weapon ready...");
    this.updateCombatBars();
    window.setTimeout(() => this.afterPlayerTurn(), 700);
  }

  private onBreath(): void {
    if (this.combatBusy || !this.combat || this.combat.over) return;
    this.exitMoveMode();
    this.combatBusy = true;
    this.setCombatButtons(false);

    this.combatLines(this.combat.breathWeapon());
    this.updateCombatBars();

    if (this.combat.over) {
      this.finishCombat();
      return;
    }
    window.setTimeout(() => this.afterPlayerTurn(), 700);
  }

  /** Drink a potion: swift action — heals now, no monster answer, keep fighting. */
  private onPotion(): void {
    if (this.combatBusy || !this.combat || this.combat.over) return;
    if (this.combat.player.potions <= 0) return;

    // Swift action: no turn spent, so the monster doesn't get a move and
    // there's no 700ms delay — just heal and carry on.
    this.combatLines(this.combat.drinkPotion());
    this.updateCombatBars();
    this.refreshPotionButton();
    this.setCombatButtons(true);
  }

  /** Flee: success ends the fight with no loot/XP; failure already hurt. */
  private onFlee(): void {
    if (this.combatBusy || !this.combat || this.combat.over) return;
    this.exitMoveMode();
    this.combatBusy = true;
    this.setCombatButtons(false);

    // flee() runs the monster's free attack synchronously on failure,
    // so there's no delayed turn afterwards — re-enable right away.
    this.combatLines(this.combat.flee());
    this.updateCombatBars();

    if (this.combat.over) {
      this.finishCombat();
      return;
    }
    this.combatBusy = false;
    this.setCombatButtons(true);
  }

  /** Fire a level-2 class ability, then the monster answers as usual. */
  private onAbility(id: string): void {
    if (this.combatBusy || !this.combat || this.combat.over) return;
    this.exitMoveMode();
    this.combatBusy = true;
    this.setCombatButtons(false);

    this.combatLines(this.combat.useAbility(id));
    this.updateCombatBars();
    this.setCombatButtons(false); // spent ability stays disabled

    if (this.combat.over) {
      this.finishCombat();
      return;
    }
    window.setTimeout(() => this.afterPlayerTurn(), 700);
  }

  /** Keep the potion button's count label and disabled state honest. */
  private refreshPotionButton(): void {
    const btn = this.root.querySelector<HTMLButtonElement>("#potion-btn");
    if (btn && this.player) {
      btn.textContent = `🧪 (${this.player.potions})`;
      if (this.player.potions <= 0) btn.disabled = true;
    }
  }

  private afterPlayerTurn(): void {
    if (!this.combat || this.combat.over) return;
    this.combatLines(this.combat.monsterAttack());
    this.updateCombatBars();
    if (this.combat.over) {
      this.finishCombat();
    } else {
      this.combatBusy = false;
      this.setCombatButtons(true);
    }
  }

  private updateCombatBars(): void {
    if (!this.combat || !this.player) return;
    const mon = this.combat.monster;
    const monHpText = this.root.querySelector("#mon-hp-text");
    const monHpFill = this.root.querySelector<HTMLElement>("#mon-hp-fill");
    const plHpText = this.root.querySelector("#pl-hp-text");
    const plHpFill = this.root.querySelector<HTMLElement>("#pl-hp-fill");
    if (monHpText) monHpText.textContent = `${Math.max(0, mon.hp)}`;
    if (monHpFill) monHpFill.style.width = hpWidth(mon.hp, this.monsterStartHp);
    if (plHpText) plHpText.textContent = `${this.player.hp}/${this.player.maxHp}`;
    if (plHpFill) plHpFill.style.width = hpWidth(this.player.hp, this.player.maxHp);
    const xpText = this.root.querySelector("#pl-xp-text");
    const xpFill = this.root.querySelector<HTMLElement>("#pl-xp-fill");
    if (xpText) xpText.textContent = `${this.player.xp}/${xpForLevel(this.player.level)}`;
    if (xpFill) xpFill.style.width = `${Math.min(100, (this.player.xp / xpForLevel(this.player.level)) * 100)}%`;
    // Healing pops green over the hero; damage rides the dice popups.
    if (this.player.hp > this.lastPlHp) this.popNumber("#pl-pop", `+${this.player.hp - this.lastPlHp} HP`, "pop-heal");
    this.lastPlHp = this.player.hp;
    this.syncBag();

    // Positions sync into the arena after every action: the hero's
    // move glides, and so does the monster's chase on its turn.
    this.syncArenaPositions();
    const hint = this.root.querySelector("#range-hint");
    if (hint && this.combat) {
      if (!this.combat.playerInRange()) {
        hint.textContent = "📍 Too far to strike — 👟 Move in the arena, or ⏳ Wait.";
      } else if (this.combat.playerRanged()) {
        hint.textContent = "🏹 Ranged attacker — you strike from anywhere.";
      } else {
        hint.textContent = "⚔️ In melee range — attack, or 👟 Move to reposition.";
      }
    }
  }

  private finishCombat(): void {
    if (!this.combat || !this.player) return;
    this.exitMoveMode();
    this.reopenWheelOnArrive = false;
    this.setWheelOpen(false);
    this.setBagOpen(false);
    this.setAbilityOpen(false);
    if (this.combat.playerWon) this.arena?.fall("monster");
    else if (!this.combat.fled) this.arena?.fall("hero");
    const controls = this.root.querySelector("#combat-controls")!;

    if (this.combat.fled) {
      // Escaped: no loot, no XP, no catch-breath — just walk it off.
      // The fight is over and the hero lives: snapshot for Continue.
      this.saveGame();
      this.updateCombatBars();
      controls.innerHTML = `<button class="btn" id="continue-btn">🚶 Slip back to the trail</button>`;
      this.root.querySelector("#continue-btn")!.addEventListener("click", () => {
        this.journal.add("————————————————————");
        this.showAdventure();
      });
    } else if (this.combat.playerWon) {
      this.journal.addMany(this.combat.victoryLines());
      // Victory paid out (XP/gold/rest applied): snapshot for Continue.
      this.saveGame();
      this.updateCombatBars();
      controls.innerHTML = `<button class="btn" id="continue-btn">🚶 Continue Journey</button>`;
      this.root.querySelector("#continue-btn")!.addEventListener("click", () => {
        this.journal.add("————————————————————");
        this.showAdventure();
      });
    } else {
      // Combat death ends the run: Continue must not resurrect.
      this.clearSave();
      this.journal.addMany(this.combat.defeatLines());
      this.updateCombatBars();
      controls.innerHTML = `
        <div class="combat-over">
          <h2 class="defeat-title">💀 Your adventure ends here.</h2>
          <p class="hint">The wilds claim another hero.</p>
          <button class="btn" id="retry-btn" style="margin-top:12px">🗡️ Create a New Hero</button>
        </div>`;
      this.root.querySelector("#retry-btn")!.addEventListener("click", () => this.showCreation());
    }
  }
}
