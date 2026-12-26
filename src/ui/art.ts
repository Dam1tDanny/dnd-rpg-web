// Art lookup for the UI: name -> image maps over the generated data URIs
// in art-data.ts (source files in src/assets/, from the Dec 12 2026 art
// pass — see art-pass/ART-PASS-NOTES.md). Visuals only; game logic in
// src/game/ never imports this.

import { ART } from "./art-data.js";
// Type-only: erased at compile time, so art.ts never pulls three.js (via
// explore3d.ts) into the domtest bundle.
import type { EventKind } from "./explore3d.js";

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

/**
 * Species portraits, keyed by SPECIES_REGISTRY name. Species-first
 * (Dec 18, 2026): the hero's face is their species, class is the badge.
 * Half-Orc / Dragonborn / Dwarf landed first (most played); Human, Elf,
 * Halfling, Tiefling, Gnome and Aasimar completed the set later Dec 18,
 * so every species now has its own portrait.
 */
export const SPECIES_ART: Record<string, ArtImage> = {
  Human: img("species-human", "Human portrait"),
  Elf: img("species-elf", "Elf portrait"),
  Dwarf: img("species-dwarf", "Dwarf portrait"),
  Halfling: img("species-halfling", "Halfling portrait"),
  Dragonborn: img("species-dragonborn", "Dragonborn portrait"),
  Tiefling: img("species-tiefling", "Tiefling portrait"),
  Gnome: img("species-gnome", "Gnome portrait"),
  "Half-Orc": img("species-half-orc", "Half-Orc portrait"),
  Aasimar: img("species-aasimar", "Aasimar portrait"),
};

/** Hero portrait: species art when it exists, else the class portrait. */
export function heroArt(species: string, className: string): ArtImage | undefined {
  return SPECIES_ART[species] ?? CLASS_ART[className];
}

/** Monster portraits, keyed by monster name from the encounter tables.
 *  The CR 1/8–1/4 roster portraits joined Dec 26, 2026 (same painterly
 *  violet-dusk style as the original three). */
export const MONSTER_ART: Record<string, ArtImage> = {
  "Goblin Scout": img("monster-goblin-scout", "Goblin Scout"),
  "Dire Wolf": img("monster-dire-wolf", "Dire Wolf"),
  Owlbear: img("monster-owlbear", "Owlbear"),
  "Giant Rat": img("monster-giant-rat", "Giant Rat"),
  Stirge: img("monster-stirge", "Stirge"),
  Bandit: img("monster-bandit", "Bandit"),
  "Giant Centipede": img("monster-giant-centipede", "Giant Centipede"),
  "Giant Frog": img("monster-giant-frog", "Giant Frog"),
  Wolf: img("monster-wolf", "Wolf"),
  "Giant Poisonous Snake": img("monster-giant-poisonous-snake", "Giant Poisonous Snake"),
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
 * Environmental events, matched by each event's distinctive opening line
 * from engine.ts. WalkResult exposes only lines + monster, and game logic
 * stays untouched, so the UI matches on these needles. If those lines are
 * ever reworded, update the needles here — this is the single source both
 * the 2D backdrop swap and the 3D prop highlight read from.
 */
const EVENT_NEEDLES: { kind: EventKind; needle: string; artKey: string }[] = [
  { kind: "chest", needle: "iron-bound chest", artKey: "trapped_chest" },
  { kind: "fountain", needle: "weeping dragon", artKey: "mysterious_fountain" },
  { kind: "runes", needle: "moss-covered obelisk", artKey: "ancient_runes" },
];

/**
 * Which environmental event (if any) a walk's journal lines describe, as
 * the 3D scene's prop kind — used to glow-mark the chest/fountain/runes
 * in the clearing.
 */
export function eventKindForLines(lines: string[]): EventKind | null {
  const text = lines.join("\n");
  return EVENT_NEEDLES.find((e) => text.includes(e.needle))?.kind ?? null;
}

/** Which event illustration (if any) a walk's journal lines describe. */
export function eventArtForLines(lines: string[]): ArtImage | null {
  const kind = eventKindForLines(lines);
  if (!kind) return null;
  const entry = EVENT_NEEDLES.find((e) => e.kind === kind)!;
  return EVENT_ART[entry.artKey]!;
}
