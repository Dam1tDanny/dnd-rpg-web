// Art lookup for the UI: name -> image maps over the generated data URIs
// in art-data.ts (source files in src/assets/, from the Dec 12 2026 art
// pass — see art-pass/ART-PASS-NOTES.md). Visuals only; game logic in
// src/game/ never imports this.

import { ART } from "./art-data.js";

export interface ArtImage {
  src: string;
  alt: string;
}

function img(key: string, alt: string): ArtImage {
  return { src: ART[key] ?? "", alt };
}

/** Creation-screen title art. */
export const HERO_ART: ArtImage = img("hero-title", "D&D Location RPG title art");

/** Class portraits, keyed by CLASS_REGISTRY name. */
export const CLASS_ART: Record<string, ArtImage> = {
  Fighter: img("class-fighter", "Fighter portrait"),
  Barbarian: img("class-barbarian", "Barbarian portrait"),
  Rogue: img("class-rogue", "Rogue portrait"),
  Wizard: img("class-wizard", "Wizard portrait"),
  Cleric: img("class-cleric", "Cleric portrait"),
  Paladin: img("class-paladin", "Paladin portrait"),
  Ranger: img("class-ranger", "Ranger portrait"),
  Warlock: img("class-warlock", "Warlock portrait"),
  Druid: img("class-druid", "Druid portrait"),
  Monk: img("class-monk", "Monk portrait"),
  Bard: img("class-bard", "Bard portrait"),
  Sorcerer: img("class-sorcerer", "Sorcerer portrait"),
};

/** Monster portraits, keyed by monster name from the encounter tables. */
export const MONSTER_ART: Record<string, ArtImage> = {
  "Goblin Scout": img("monster-goblin-scout", "Goblin Scout"),
  "Dire Wolf": img("monster-dire-wolf", "Dire Wolf"),
  Owlbear: img("monster-owlbear", "Owlbear"),
};

/** Environmental-event illustrations, keyed by engine event id. */
export const EVENT_ART: Record<string, ArtImage> = {
  trapped_chest: img("event-trapped-chest", "An old iron-bound chest hidden in the brush"),
  mysterious_fountain: img("loc-dragon-fountain", "A stone fountain carved like a weeping dragon"),
  ancient_runes: img("loc-ancient-runes", "A moss-covered obelisk glowing faint purple"),
};

/**
 * Adventure-screen backdrop by distance walked. Past 600m the trail gives
 * way to the deep forest — the same depth where owlbears start appearing
 * (min_depth in registries.ts).
 */
export function locationArt(totalDistance: number): ArtImage {
  return totalDistance >= 600
    ? img("loc-deep-forest", "The deep forest, dark and close")
    : img("loc-forest-trail", "A forest trail winding into violet dusk");
}

/**
 * Which event illustration (if any) a walk's journal lines describe.
 * WalkResult exposes only lines + monster, and game logic stays untouched,
 * so the UI matches on each event's distinctive opening line from
 * engine.ts. If those lines are ever reworded, update the needles here.
 */
export function eventArtForLines(lines: string[]): ArtImage | null {
  const text = lines.join("\n");
  if (text.includes("iron-bound chest")) return EVENT_ART["trapped_chest"]!;
  if (text.includes("weeping dragon")) return EVENT_ART["mysterious_fountain"]!;
  if (text.includes("moss-covered obelisk")) return EVENT_ART["ancient_runes"]!;
  return null;
}
