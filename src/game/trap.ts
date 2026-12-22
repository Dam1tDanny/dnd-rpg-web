// The Figure Four Collapse the Floor trap (Danny, Dec 22, 2026): a real
// trap the player navigates, NOT a one-roll event. Unlike the trapped
// chest / fountain / runes (which the engine resolves instantly into a
// WalkEvent), this is a small state machine the UI drives choice by
// choice: inspect it, study it, ease it, shove it, squeeze past it — or
// walk away. Source numbers kept faithful: Perception DC 14,
// Investigation DC 14, squeeze (Acrobatics) DC 10, fall save DC 15 for
// the hero at the plate (the DC ladder 15/13/11/9 is by distance from
// the plate; a solo hero pushing it is always at ground zero), 6d6
// bludgeoning on a failed save. The game models skills as ability
// checks (see the chest's Dexterity check), so Perception rolls on
// Wisdom_Mod, Investigation on Intelligence_Mod, Acrobatics and the
// save on Dexterity_Mod, and the fall damage goes through
// Character.takeDamage so Barbarian soak, wards and Half-Orc Relentless
// Endurance all apply exactly as they do everywhere else.

import { rollDice } from "./rng.js";
import type { Character } from "./character.js";
import type { EventTone } from "./engine.js";

export const FIGURE_FOUR = {
  perceptionDc: 14,
  investigationDc: 14,
  squeezeDc: 10,
  /** Save DC at the plate itself (within 5 ft). */
  saveDc: 15,
  fallDice: 6,
  fallSides: 6,
} as const;

export interface TrapChoice {
  id: "inspect" | "study" | "ease" | "shove" | "squeeze" | "leave";
  label: string;
  /** Small print under the label: the check or the risk, stated plainly. */
  detail: string;
}

export interface TrapView {
  title: string;
  description: string;
  /** Most recent roll, e.g. "Wisdom (Perception) vs DC 14 — rolled 9 + 2 = 11". */
  checkLine: string | null;
  /** Most recent result in one line. */
  outcome: string | null;
  tone: EventTone;
  /** Hero HP before / after the most recent choice (modal outcome row). */
  hpBefore: number;
  hpAfter: number;
  /** Choices on offer right now; empty once the encounter is over. */
  choices: TrapChoice[];
}

export interface TrapStep {
  lines: string[];
  done: boolean;
  /** The hero got through to the far side (clean squeeze, lucky save, or a survived fall). */
  passed: boolean;
  playerDied: boolean;
}

type Stage = "plate" | "half";

export class FigureFourTrap {
  private player: Character;
  private stage: Stage = "plate";
  /** Perception success: the plate is attached to something, and too light. */
  private spotted = false;
  /** Investigation success: the half-open secret is known. */
  private understood = false;
  private finished = false;
  private passedFlag = false;

  private lastCheck: string | null = null;
  private lastOutcome: string | null = null;
  private lastTone: EventTone = "neutral";
  private stepHpBefore: number;
  private stepHpAfter: number;

  constructor(player: Character) {
    this.player = player;
    this.stepHpBefore = player.hp;
    this.stepHpAfter = player.hp;
  }

  get done(): boolean {
    return this.finished;
  }

  get passed(): boolean {
    return this.passedFlag;
  }

  /** Opening journal lines, in the voice of the other walk events. */
  startLines(): string[] {
    return [
      "🧱 A massive stone plate blocks the corridor!",
      "A heavy stone plate stands vertically in a ruined stone passage, squarely blocking the way forward. It looks like it would take real effort to shift.",
    ];
  }

  view(): TrapView {
    return {
      title: this.finished
        ? this.passedFlag
          ? "Through the Gap"
          : "The Stone Plate"
        : "The Stone Plate",
      description: this.describe(),
      checkLine: this.lastCheck,
      outcome: this.lastOutcome,
      tone: this.lastTone,
      hpBefore: this.stepHpBefore,
      hpAfter: this.stepHpAfter,
      choices: this.finished ? [] : this.choices(),
    };
  }

  private describe(): string {
    if (this.finished) {
      return this.passedFlag
        ? "The way forward is behind you now. The corridor continues on."
        : "You leave the plate standing in the dark behind you.";
    }
    if (this.stage === "half") {
      let d =
        "The plate stands half-open, grinding against the stone. Past it, the corridor continues — and a gap wide enough to squeeze through has opened at its edge.";
      d += this.understood
        ? " The counterweight still hangs in its notch. One hard shove would drop it."
        : " The plate hangs there, held by something you can't see.";
      return d;
    }
    let d =
      "A heavy stone plate stands vertically in the passage, blocking the way forward squarely. Shifting it looks like real work.";
    if (this.spotted)
      d +=
        " But it moves too easily for its size — a line runs from the plate through the wall, as if something on the other side is carrying part of its weight.";
    if (this.understood)
      d +=
        " You've worked out the mechanism: a counterweight on a notch. It only dislodges if the plate is pushed PAST half-open. Half-open is safe — and leaves a gap to squeeze through.";
    return d;
  }

  private choices(): TrapChoice[] {
    const list: TrapChoice[] = [];
    if (this.stage === "plate") {
      if (!this.spotted)
        list.push({
          id: "inspect",
          label: "Inspect the plate",
          detail: `Wisdom (Perception) vs DC ${FIGURE_FOUR.perceptionDc}`,
        });
      if (!this.understood)
        list.push({
          id: "study",
          label: "Study the mechanism",
          detail: `Intelligence (Investigation) vs DC ${FIGURE_FOUR.investigationDc}`,
        });
      list.push({
        id: "ease",
        label: "Ease it open slowly",
        detail: "Push it a little at a time — and stop at half-open",
      });
      list.push({
        id: "shove",
        label: "Shove it wide open",
        detail: "Heave it all the way. Whatever it's attached to will have its say",
      });
    } else {
      list.push({
        id: "squeeze",
        label: "Squeeze through the gap",
        detail: `Dexterity (Acrobatics) vs DC ${FIGURE_FOUR.squeezeDc}`,
      });
      list.push({
        id: "shove",
        label: "Shove it the rest of the way",
        detail: "Drop the counterweight and take your chances",
      });
    }
    list.push({ id: "leave", label: "Step back and leave it", detail: "Walk away — the plate keeps its secrets" });
    return list;
  }

  choose(id: TrapChoice["id"]): TrapStep {
    const lines: string[] = [];
    this.stepHpBefore = this.player.hp;
    this.lastCheck = null;
    this.lastOutcome = null;
    this.lastTone = "neutral";
    if (this.finished) return { lines, done: true, passed: this.passedFlag, playerDied: this.player.dead };
    // Only choices currently on offer can be taken (e.g. no squeezing
    // before the plate is half-open, no re-studying a solved mechanism).
    if (!this.choices().some((c) => c.id === id)) {
      this.stepHpAfter = this.player.hp;
      return { lines, done: false, passed: this.passedFlag, playerDied: this.player.dead };
    }

    switch (id) {
      case "inspect": {
        const check = this.player.rollCheck("Wisdom_Mod");
        lines.push(...check.lines);
        this.lastCheck = `Wisdom (Perception) vs DC ${FIGURE_FOUR.perceptionDc} — rolled ${check.roll} + ${check.mod} = ${check.total}`;
        lines.push(`[Skill Check] ${this.lastCheck}`);
        if (check.total >= FIGURE_FOUR.perceptionDc) {
          this.spotted = true;
          lines.push("🔍 The plate is attached to something beyond the wall — and it moves too easily for its size. Something on the other end is taking some of the weight off.");
          this.lastOutcome = "The plate is attached to something beyond the wall — and it moves too easily for its size. Something is carrying its weight.";
        } else {
          lines.push("🔍 You run your hands over the stone and the frame. Nothing stands out — just a very heavy plate. You can look again.");
          this.lastOutcome = "Nothing stands out — just a very heavy plate. You can look again.";
        }
        break;
      }
      case "study": {
        const check = this.player.rollCheck("Intelligence_Mod");
        lines.push(...check.lines);
        this.lastCheck = `Intelligence (Investigation) vs DC ${FIGURE_FOUR.investigationDc} — rolled ${check.roll} + ${check.mod} = ${check.total}`;
        lines.push(`[Skill Check] ${this.lastCheck}`);
        if (check.total >= FIGURE_FOUR.investigationDc) {
          this.understood = true;
          lines.push("🧠 Slots, a notch, a hanging counterweight — the plate only dislodges it if pushed PAST half-open. At half-open the way forward is revealed, and there's room to squeeze past.");
          this.lastOutcome = "The counterweight only dislodges if the plate is pushed PAST half-open. Half-open is safe — and leaves a gap to squeeze through.";
        } else {
          lines.push("🧠 The working parts are hidden beyond the wall. From here, you can't piece the mechanism together. You can study it again.");
          this.lastOutcome = "The mechanism stays hidden beyond the wall. You can study it again.";
        }
        break;
      }
      case "ease": {
        this.stage = "half";
        if (this.understood) {
          lines.push("🚪 Exactly as you worked out: you ease the plate to half-open and stop. The counterweight stays seated in its notch.");
          this.lastOutcome = "Exactly as you worked out — the plate stops at half-open, counterweight still in its notch. A gap has opened at the edge.";
        } else if (this.spotted) {
          lines.push("🚪 You ease it slowly, feeling the hidden weight take the strain… at half-open it stops, held from beyond the wall. It feels like it *wants* to stop here.");
          this.lastOutcome = "It grinds to a stop at half-open, held by the hidden weight. A gap has opened at the edge.";
        } else {
          lines.push("🚪 You ease it open a little at a time… and it grinds to a halt at half-open, hanging there. Suspiciously cooperative, for a ton of stone.");
          this.lastOutcome = "It grinds to a halt at half-open, hanging there. A gap has opened at the edge.";
        }
        break;
      }
      case "shove": {
        lines.push(
          this.stage === "half"
            ? "💪 You shove the plate the rest of the way!"
            : "💪 You heave the plate wide open!"
        );
        lines.push("⚠️ Beyond the wall, the counterweight slips its notch — a great weight DROPS.");
        lines.push("🕳️ The floor's supports knock away and the floor COLLAPSES, dropping sixty feet into the dark!");
        const save = this.player.rollCheck("Dexterity_Mod");
        lines.push(...save.lines);
        this.lastCheck = `Dexterity save vs DC ${FIGURE_FOUR.saveDc} — rolled ${save.roll} + ${save.mod} = ${save.total}`;
        lines.push(`[Saving Throw] ${this.lastCheck}`);
        this.finished = true;
        if (save.total >= FIGURE_FOUR.saveDc) {
          this.passedFlag = true;
          this.lastTone = "benefit";
          lines.push("🏆 You catch the far ledge as the floor gives way and haul yourself across, heart hammering!");
          this.lastOutcome = "You catch the far ledge as the floor gives way and haul yourself through — unhurt.";
        } else {
          const damage = rollDice(FIGURE_FOUR.fallSides, FIGURE_FOUR.fallDice);
          lines.push(`💥 You fall with the floor! (6d6 = ${damage} bludgeoning damage)`);
          lines.push(...this.player.takeDamage(damage));
          this.lastTone = "harm";
          if (this.player.dead) {
            lines.push("💀 The pit claims you.");
            this.lastOutcome = "The fall is too much. The pit claims you.";
          } else {
            this.passedFlag = true;
            lines.push("🧗 Battered, you climb out the far side of the pit and drag yourself onward.");
            this.lastOutcome = "You survive the sixty-foot fall and climb out the far side, battered but through.";
          }
        }
        break;
      }
      case "squeeze": {
        const check = this.player.rollCheck("Dexterity_Mod");
        lines.push(...check.lines);
        this.lastCheck = `Dexterity (Acrobatics) vs DC ${FIGURE_FOUR.squeezeDc} — rolled ${check.roll} + ${check.mod} = ${check.total}`;
        lines.push(`[Skill Check] ${this.lastCheck}`);
        if (check.total >= FIGURE_FOUR.squeezeDc) {
          this.finished = true;
          this.passedFlag = true;
          this.lastTone = "benefit";
          lines.push("🏆 You turn sideways, hold your breath, and slip through the gap — the counterweight never stirs!");
          this.lastOutcome = "You slip through the half-open gap. The counterweight never stirs — the trap never knew you were there.";
        } else {
          lines.push("😖 You wedge fast halfway through… then wriggle back out, scraped but unhurt. The gap is still there.");
          this.lastOutcome = "You wedge fast halfway through, then wriggle back out unhurt. The gap is still there — try again, or don't.";
        }
        break;
      }
      case "leave": {
        this.finished = true;
        lines.push("🚶 You step back and leave the plate standing in the dark. Some doors are load-bearing.");
        this.lastOutcome = "You leave the plate where it stands and pick another way through the wilds.";
        break;
      }
    }

    this.stepHpAfter = this.player.hp;
    return {
      lines,
      done: this.finished,
      passed: this.passedFlag,
      playerDied: this.player.dead,
    };
  }
}
