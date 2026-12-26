// The exploration loop, ported from the Python GPSAdventureEngine.
//
// Walk the land, hit distance checkpoints, and either a monster finds you or
// something interesting happens. Real GPS arrives in Phase 3 — for now the UI
// feeds this simulated meters per Walk tap.

import { randint, choice, rollDice } from "./rng.js";
import type { Character } from "./character.js";
import { getBiomeMonster, type Monster } from "./registries.js";
import { FigureFourTrap } from "./trap.js";

export interface WalkResult {
  /** Journal lines describing what happened on this walk. */
  lines: string[];
  /** Non-null when a monster ambushed the party — the UI should open combat. */
  monster: Monster | null;
  /** True when walk-event damage dropped the hero to 0 HP — run over. */
  playerDied: boolean;
  /**
   * Non-null when an environmental event fired on this walk. Structured
   * copy of the outcome (Dec 19 playtest: events were journal-text only
   * and could resolve without the player noticing) — the UI presents it
   * as a blocking modal. Journal lines stay the detailed record.
   */
  event: WalkEvent | null;
  /**
   * Non-null when the Figure Four trap fired on this walk. Unlike the
   * events above it is NOT resolved yet: it's a live encounter the UI
   * drives choice by choice (Dec 22 — Danny: "a real trap for a player
   * to navigate, not just a trapped chest sprung"). Mutually exclusive
   * with `monster` and `event`.
   */
  trap: FigureFourTrap | null;
}

/** Harm = red treatment, benefit = glow, neutral = plain. */
export type EventTone = "harm" | "benefit" | "neutral";

export interface WalkEvent {
  kind: "trapped_chest" | "mysterious_fountain" | "ancient_runes";
  tone: EventTone;
  /** Big modal headline, e.g. "Trap Sprung!" / "The Chest Opens". */
  title: string;
  /** One-line scene description (plain text, no emoji). */
  description: string;
  /** Skill-check summary, e.g. "Dexterity vs DC 13 — rolled 9 + 2 = 11". */
  checkLine: string | null;
  /** The concrete result in one line, e.g. "A spring needle fires!". */
  outcome: string;
  /** Hero HP when the event fired / after it resolved. */
  hpBefore: number;
  hpAfter: number;
  /** Hero gold when the event fired / after it resolved. */
  goldBefore: number;
  goldAfter: number;
}

/**
 * Encounter pacing (reworked Dec 26, 2026 — Danny: friends at a
 * Christmas dinner "could go 800m before any encounter sometimes").
 *
 * OLD logic: first node at 200–350m; after a monster node the next node
 * was 300–500m out, after an event node 150–300m. Nodes were only 60%
 * monsters, and nothing tracked time-since-monster — so two event nodes
 * in a row after a monster node could stretch a monster drought past
 * 800m (350 + 300 + … with the monster share re-rolled each node).
 *
 * NEW logic: nodes come every 140–280m regardless of type, and the
 * engine tracks distanceSinceMonster. At 260m without a monster the
 * next node is FORCED to be a monster (the 60/40 roll is skipped), and
 * the next node's distance is capped so a node always lands by 320m
 * since the last monster. Walk chunks (40m in 3D, tap-sized in 2D) can
 * overshoot a target by less than one chunk, so the true worst case is
 * ~320m + one chunk — never the old 800m drought.
 */
const NODE_MIN = 140;
const NODE_MAX = 280;
const MONSTER_FORCE_AT = 260;
const MONSTER_PITY_CAP = 320;

export class AdventureEngine {
  player: Character;
  currentBiome = "Forest";
  totalDistance = 0;
  distanceSinceTrigger = 0;
  /** Meters walked since the last MONSTER encounter (events don't reset it). */
  distanceSinceMonster = 0;
  nextTriggerTarget: number;

  constructor(player: Character, biome = "Forest") {
    this.player = player;
    this.currentBiome = biome;
    this.nextTriggerTarget = randint(120, 220);
  }

  walk(meters: number): WalkResult {
    const lines: string[] = [];
    // A dead hero doesn't walk: once event damage ends the run, further
    // walk chunks (e.g. 3D distance still draining) are no-ops.
    if (this.player.dead) return { lines, monster: null, playerDied: true, event: null, trap: null };
    this.totalDistance += meters;
    this.distanceSinceTrigger += meters;
    this.distanceSinceMonster += meters;
    lines.push(`👟 Walked ${meters}m. (Total: ${this.totalDistance}m)`);

    let monster: Monster | null = null;
    let event: WalkEvent | null = null;
    let trap: FigureFourTrap | null = null;
    if (this.distanceSinceTrigger >= this.nextTriggerTarget) {
      const result = this.evaluateLocationNode();
      lines.push(...result.lines);
      monster = result.monster;
      event = result.event;
      trap = result.trap;
    }
    // Environmental-event damage can kill outside combat; surface it the
    // same way combat death does so the UI ends the run.
    const playerDied = this.player.dead;
    if (playerDied) {
      monster = null;
      lines.push("💀 DEFEAT... The wilds claim you where you fall.");
    }
    return { lines, monster, playerDied, event, trap };
  }

  private evaluateLocationNode(): { lines: string[]; monster: Monster | null; event: WalkEvent | null; trap: FigureFourTrap | null } {
    const lines: string[] = ["🎲 [Distance target hit! Resolving encounter...]"];
    const spawnChance = randint(1, 100);
    // Pity rule: too long without a fight — the wilds provide one.
    const forced = this.distanceSinceMonster >= MONSTER_FORCE_AT;

    let monster: Monster | null = null;
    let event: WalkEvent | null = null;
    let trap: FigureFourTrap | null = null;
    if (forced || spawnChance <= 60) {
      monster = getBiomeMonster(this.currentBiome, this.totalDistance);
      if (!monster) lines.push("🌿 The wind blows, but nothing approaches.");
      if (monster) this.distanceSinceMonster = 0;
    } else {
      const env = this.environmentalEvent();
      lines.push(...env.lines);
      event = env.event;
      trap = env.trap;
    }
    this.distanceSinceTrigger = 0;
    // Next node in NODE_MIN–NODE_MAX meters, but never so far out that
    // the monster pity cap could be crossed before it lands.
    const pityRoom = Math.max(40, MONSTER_PITY_CAP - this.distanceSinceMonster);
    this.nextTriggerTarget = Math.min(randint(NODE_MIN, NODE_MAX), pityRoom);
    return { lines, monster, event, trap };
  }

  private environmentalEvent(): { lines: string[]; event: WalkEvent | null; trap: FigureFourTrap | null } {
    const lines: string[] = ["--------------------------------------------------"];
    const event = choice(["trapped_chest", "mysterious_fountain", "ancient_runes", "figure_four"] as const);
    // The Figure Four is not resolved here — it returns as a live
    // encounter for the UI to drive (see trap.ts). No trailing
    // separator: its journal story continues in the modal.
    if (event === "figure_four") {
      const trap = new FigureFourTrap(this.player);
      lines.push(...trap.startLines());
      return { lines, event: null, trap };
    }
    // Snapshot before the event resolves: the modal shows before -> after
    // (actual deltas, so Barbarian soak / ward absorption read honestly).
    const hpBefore = this.player.hp;
    const goldBefore = this.player.gold;
    let tone: EventTone = "neutral";
    let title = "";
    let description = "";
    let checkLine: string | null = null;
    let outcome = "";

    if (event === "trapped_chest") {
      description = "You discover an old, iron-bound chest hidden in the brush.";
      lines.push("📦 You discover an old, iron-bound chest hidden in the brush.");
      const dc = 13;
      const check = this.player.rollCheck("Dexterity_Mod");
      lines.push(...check.lines);
      let total = check.total;

      // Dwarven trap sense.
      if (this.player.speciesName === "Dwarf") {
        total += 2;
        lines.push("  🪨 [Dwarven Resilience] +2 bonus on trap evaluation!");
      }
      lines.push(`[Skill Check] Dexterity vs DC ${dc}. (Rolled ${check.roll} + ${check.mod} = ${total})`);

      // A Bard can salvage a failed check with inspiration.
      if (total < dc && this.player.className === "Bard") {
        const insp = rollDice(6);
        total += insp;
        lines.push(`  🎵 [Bardic Inspiration] Added +${insp} to check! New total: ${total}`);
      }
      checkLine = `Dexterity vs DC ${dc} — rolled ${check.roll} + ${check.mod} = ${total}`;

      if (total >= dc) {
        const gold = randint(10, 50);
        this.player.gold += gold;
        lines.push(`🏆 SUCCESS! You safely pick the lock and secure ${gold} gold pieces!`);
        tone = "benefit";
        title = "The Chest Opens!";
        outcome = "You safely pick the lock — the gold inside is yours.";
      } else {
        let damage = randint(2, 8);
        if (this.player.speciesName === "Tiefling") {
          damage = Math.floor(damage / 2);
          lines.push("  🔥 [Tiefling Hellish Resistance] Halved trap damage!");
        }
        lines.push(`💥 FAILURE! A spring needle fires! You take ${damage} damage.`);
        lines.push(...this.player.takeDamage(damage));
        tone = "harm";
        title = "Trap Sprung!";
        outcome = "A spring needle fires from the lock!";
      }
    } else if (event === "mysterious_fountain") {
      description = "You stumble upon a stone fountain carved like a weeping dragon.";
      lines.push("⛲ You stumble upon a stone fountain carved like a weeping dragon.");
      if (this.player.className === "Cleric") {
        lines.push("  ✨ [Cleric Channel Divinity] You channel holy power to purify the water instantly!");
        this.player.hp = this.player.maxHp;
        lines.push(`🏆 Fully restored HP to ${this.player.hp}/${this.player.maxHp}!`);
        tone = "benefit";
        title = "The Fountain Blesses You";
        checkLine = "Cleric — Channel Divinity purifies the water";
        outcome = "Holy power purifies the water as you drink.";
      } else {
        const dc = 10;
        const check = this.player.rollCheck("Wisdom_Mod");
        lines.push(...check.lines);
        lines.push(`[Skill Check] Wisdom vs DC ${dc}. (Rolled ${check.roll} + ${check.mod} = ${check.total})`);
        checkLine = `Wisdom vs DC ${dc} — rolled ${check.roll} + ${check.mod} = ${check.total}`;
        if (check.total >= dc) {
          this.player.hp = this.player.maxHp;
          lines.push(`✨ SUCCESS! A soothing potion-like liquid restores your health to ${this.player.hp}/${this.player.maxHp}!`);
          tone = "benefit";
          title = "The Fountain Restores You";
          outcome = "A soothing, potion-like liquid knits your wounds closed.";
        } else {
          lines.push("🤢 FAILURE! It tastes like murky swamp water.");
          tone = "neutral";
          title = "Murky Water";
          outcome = "It tastes like murky swamp water. Nothing happens.";
        }
      }
    } else {
      description = "A moss-covered obelisk stands near the path, glowing faint purple.";
      lines.push("🗿 A moss-covered obelisk stands near the path, glowing faint purple.");
      let total: number;
      if (this.player.className === "Wizard") {
        lines.push("  📖 [Wizard Arcane Recovery] You recognize these arcana symbols instantly!");
        total = 99; // auto success
        checkLine = "Wizard — you recognize these arcana symbols instantly";
      } else {
        const check = this.player.rollCheck("Intelligence_Mod");
        lines.push(...check.lines);
        total = check.total;
        if (this.player.speciesName === "Gnome") {
          total += 2;
          lines.push("  🧠 [Gnome Cunning] +2 bonus against magical anomalies!");
        }
        lines.push(`[Skill Check] Intelligence vs DC 14. (Rolled ${check.roll} + ${check.mod} = ${total})`);
        checkLine = `Intelligence vs DC 14 — rolled ${check.roll} + ${check.mod} = ${total}`;
      }

      if (total >= 14) {
        lines.push("📚 SUCCESS! You decipher the glowing runes and gain a temporary ward of protection!");
        tone = "benefit";
        title = "Runes Deciphered!";
        outcome = "A temporary ward of protection settles over you.";
      } else {
        lines.push("🌀 FAILURE! The magical static leaves you disoriented.");
        tone = "neutral";
        title = "The Runes Resist";
        outcome = "Magical static leaves you disoriented — then fades, harmless.";
      }
    }

    lines.push("--------------------------------------------------");
    return {
      lines,
      event: {
        kind: event,
        tone,
        title,
        description,
        checkLine,
        outcome,
        hpBefore,
        hpAfter: this.player.hp,
        goldBefore,
        goldAfter: this.player.gold,
      },
      trap: null,
    };
  }
}
