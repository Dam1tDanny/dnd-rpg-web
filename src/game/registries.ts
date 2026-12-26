// Game data registries — a faithful port of the Python dicts.
// Display order follows insertion order, same as the Python version.

export type StatName =
  | "Strength_Mod"
  | "Dexterity_Mod"
  | "Constitution_Mod"
  | "Intelligence_Mod"
  | "Wisdom_Mod"
  | "Charisma_Mod";

export interface SpeciesDef {
  stats: Partial<Record<StatName, number>>;
  trait: string;
  desc: string;
}

export interface ClassDef {
  base_hp: number;
  ac_bonus: number;
  weapon: string;
  dice: number; // weapon damage die, e.g. 10 = 1d10
  stat: StatName; // primary attack stat
  ability: string;
  ability_desc: string;
}

export interface EncounterDef {
  range: [number, number]; // weight band used for the weighted roll
  name: string;
  base_hp: number;
  ac: number;
  dex_mod: number;
  attack_bonus: number;
  damage_sides: number;
  damage_bonus: number;
  cr: string;
  /** Tougher monsters only appear once you've walked this far (meters). */
  min_depth: number;
}

/** A live monster instance (mutable HP), as handed to Combat. */
export interface Monster {
  name: string;
  cr: string;
  hp: number;
  /** HP at the start of the fight — used for XP awards and bar scaling. */
  maxHp: number;
  ac: number;
  dex_mod: number;
  attack_bonus: number;
  damage_dice_sides: number;
  damage_bonus: number;
}

/**
 * The shop's single potion tier. Price is tuned to the gold economy:
 * a goblin kill pays 5–20g (avg ~12), so one potion ≈ one goblin kill.
 * It heals 2d4+2 (avg 7) — roughly a full heal for a Wizard, ~2/3 for a
 * Fighter.
 *
 * Design note: drinking is a SWIFT action (it doesn't cost your attack).
 * D&D 2024 made potion-drinking a bonus action, and the sims forced the
 * same conclusion here — a turn-cost heal mathematically cannot fix a
 * glass cannon (you trade a 3.25-damage attack for ~3 net HP while the
 * goblin deals 3.85 unanswered). The economic brake stays: at 10g a pop
 * you can't afford to chug every fight.
 */
export const POTION = {
  name: "Healing Potion",
  price: 10,
  healDice: 2,
  healSides: 4,
  healBonus: 2,
};

export const SPECIES_REGISTRY: Record<string, SpeciesDef> = {
  Human: {
    stats: {
      Strength_Mod: 1, Dexterity_Mod: 1, Constitution_Mod: 1,
      Intelligence_Mod: 1, Wisdom_Mod: 1, Charisma_Mod: 1,
    },
    trait: "Versatile",
    desc: "+1 to all attributes. Adaptable to any adventure.",
  },
  Elf: {
    stats: { Dexterity_Mod: 2, Intelligence_Mod: 1 },
    trait: "Fey Ancestry & Darkvision",
    desc: "Advantage against charm effects; ignores vision penalties in dark ruins.",
  },
  Dwarf: {
    stats: { Constitution_Mod: 2, Strength_Mod: 1 },
    trait: "Stonecunning & Dwarven Resilience",
    desc: "+2 bonus to trap detection and poison saving throws.",
  },
  Halfling: {
    stats: { Dexterity_Mod: 2, Charisma_Mod: 1 },
    trait: "Lucky",
    desc: "Automatically rerolls natural 1s on attack rolls and skill checks.",
  },
  Dragonborn: {
    stats: { Strength_Mod: 2, Charisma_Mod: 1 },
    trait: "Breath Weapon",
    desc: "Can unleash an elemental AoE burst in combat dealing 2d6 damage once per fight.",
  },
  Tiefling: {
    stats: { Charisma_Mod: 2, Intelligence_Mod: 1 },
    trait: "Hellish Resistance & Darkvision",
    desc: "Takes half damage from fire-based traps and fire attacks.",
  },
  Gnome: {
    stats: { Intelligence_Mod: 2, Dexterity_Mod: 1 },
    trait: "Gnome Cunning",
    desc: "+2 bonus on all mental skill checks (Int, Wis, Cha) against magical obstacles.",
  },
  "Half-Orc": {
    stats: { Strength_Mod: 2, Constitution_Mod: 1 },
    trait: "Relentless Endurance",
    desc: "When reduced to 0 HP, drops to 1 HP instead once per adventure.",
  },
  Aasimar: {
    stats: { Charisma_Mod: 2, Wisdom_Mod: 1 },
    trait: "Healing Hands & Radiant Soul",
    desc: "Can restore 5 HP at rest breaks and deal extra radiant damage.",
  },
};

export const CLASS_REGISTRY: Record<string, ClassDef> = {
  Fighter: {
    base_hp: 10, ac_bonus: 3, weapon: "Greatsword", dice: 10, stat: "Strength_Mod",
    ability: "Second Wind",
    ability_desc: "Heals 1d10 + Constitution HP when dropped below half health.",
  },
  Barbarian: {
    base_hp: 12, ac_bonus: 1, weapon: "Greataxe", dice: 12, stat: "Strength_Mod",
    ability: "Rage",
    ability_desc: "Gains physical attack resistance and +2 flat damage.",
  },
  Rogue: {
    base_hp: 8, ac_bonus: 2, weapon: "Rapier", dice: 8, stat: "Dexterity_Mod",
    ability: "Sneak Attack",
    ability_desc: "Deals an extra 1d6 damage when winning initiative.",
  },
  Wizard: {
    base_hp: 6, ac_bonus: 0, weapon: "Fire Bolt Cantrip", dice: 10, stat: "Intelligence_Mod",
    ability: "Arcane Recovery",
    ability_desc: "Automatically gets +3 on magical rune and trap checks.",
  },
  Cleric: {
    base_hp: 8, ac_bonus: 3, weapon: "Warhammer", dice: 8, stat: "Wisdom_Mod",
    ability: "Channel Divinity",
    ability_desc: "Restores full HP at fountains regardless of skill checks.",
  },
  Paladin: {
    base_hp: 10, ac_bonus: 3, weapon: "Longsword", dice: 8, stat: "Strength_Mod",
    ability: "Divine Smite",
    ability_desc: "Deals an extra 1d8 radiant damage on critical hits.",
  },
  Ranger: {
    base_hp: 10, ac_bonus: 2, weapon: "Longbow", dice: 8, stat: "Dexterity_Mod",
    ability: "Favored Enemy",
    ability_desc: "Deals +2 extra damage against wilderness beasts and scouts.",
  },
  Warlock: {
    base_hp: 8, ac_bonus: 1, weapon: "Eldritch Blast", dice: 10, stat: "Charisma_Mod",
    ability: "Agonizing Blast",
    ability_desc: "Adds Charisma modifier directly to spell damage rolls.",
  },
  Druid: {
    base_hp: 8, ac_bonus: 1, weapon: "Quarterstaff", dice: 8, stat: "Wisdom_Mod",
    ability: "Wild Shape",
    ability_desc: "Absorbs the first 10 damage taken in combat.",
  },
  Monk: {
    base_hp: 8, ac_bonus: 3, weapon: "Unarmed Strike", dice: 6, stat: "Dexterity_Mod",
    ability: "Flurry of Blows",
    ability_desc: "Strikes twice per turn in combat using Ki.",
  },
  Bard: {
    base_hp: 8, ac_bonus: 2, weapon: "Rapier", dice: 8, stat: "Charisma_Mod",
    ability: "Bardic Inspiration",
    ability_desc: "Adds +1d6 bonus to any failed skill check.",
  },
  Sorcerer: {
    base_hp: 6, ac_bonus: 0, weapon: "Chromatic Orb", dice: 8, stat: "Charisma_Mod",
    ability: "Metamagic",
    ability_desc: "Maximizes weapon damage dice on the first strike.",
  },
};

/**
 * Level-2 combat abilities, one per class. Design notes for Ron:
 *
 * Player feedback said combat had too few choices, so EVERY class gets a
 * new once-per-combat button at level 2. Each one takes your turn (the
 * monster still answers afterwards) — same rule as the Dragonborn Breath
 * Weapon button. Combat.useAbility() implements what each id does.
 */
export interface LevelAbilityDef {
  /** Stable id that Combat.useAbility() switches on, e.g. "action_surge". */
  id: string;
  name: string;
  emoji: string;
  /** Short rules text shown under the combat buttons. */
  desc: string;
  level: number;
}

export const CLASS_LEVEL_ABILITIES: Record<string, LevelAbilityDef> = {
  Fighter:   { id: "action_surge",    name: "Action Surge",    emoji: "⚡", level: 2, desc: "Attack twice this turn. Once per combat." },
  Barbarian: { id: "reckless_attack", name: "Reckless Attack", emoji: "😡", level: 2, desc: "+4 to hit this turn, but the monster gets +4 to hit you back. Once per combat." },
  Rogue:     { id: "steady_aim",      name: "Steady Aim",      emoji: "🎯", level: 2, desc: "+5 to hit on one attack. Once per combat." },
  Wizard:    { id: "magic_missile",   name: "Magic Missile",   emoji: "✨", level: 2, desc: "Never misses: 3d4+3 force damage. Once per combat." },
  Cleric:    { id: "cure_wounds",     name: "Cure Wounds",     emoji: "💚", level: 2, desc: "Heal 2d8+Wis HP. Takes your turn. Once per combat." },
  Paladin:   { id: "divine_smite",    name: "Divine Smite",    emoji: "🌟", level: 2, desc: "Attack with +2d8 radiant damage. Once per combat." },
  Ranger:    { id: "hunters_mark",    name: "Hunter's Mark",   emoji: "🏹", level: 2, desc: "Mark the monster: your attacks deal +1d6 until it dies. Once per combat." },
  Warlock:   { id: "hex",            name: "Hex",             emoji: "🟣", level: 2, desc: "Curse it: your attacks deal +1d6 and it gets -1 to hit. Once per combat." },
  Druid:     { id: "moonbeam",        name: "Moonbeam",        emoji: "🌙", level: 2, desc: "Call down 2d10 radiant damage (roll to hit). Once per combat." },
  Monk:      { id: "stunning_strike", name: "Stunning Strike", emoji: "💫", level: 2, desc: "Attack; if it hits, the monster skips its next attack. Once per combat." },
  Bard:      { id: "vicious_mockery", name: "Vicious Mockery", emoji: "🎭", level: 2, desc: "Never misses: 1d4 psychic, and the monster gets -2 on its next attack. Once per combat." },
  Sorcerer:  { id: "twinned_spell",   name: "Twinned Spell",   emoji: "🔮", level: 2, desc: "Your next attack strikes twice. Once per combat." },
};

/**
 * Level-3 upgrades are passive (no new buttons): each class's kit gets
 * stronger in one line. Shown in the level-up fanfare.
 */
export const CLASS_LEVEL3_UPGRADES: Record<string, string> = {
  Fighter: "Improved Second Wind: now heals 2d10+CON.",
  Barbarian: "Primal Resilience: Rage now soaks 4 damage per hit.",
  Rogue: "Sneak Attack now deals 2d6.",
  Wizard: "Arcane Ward: begin each combat with a 6-HP ward.",
  Cleric: "Blessed Strikes: +2 damage on all attacks.",
  Paladin: "Aura of Protection: +2 AC, always on.",
  Ranger: "Favored Enemy: +2 damage against beasts and scouts. (This was in the class description all along but never actually worked — now it does.)",
  Warlock: "Eldritch Precision: +1 to all attack rolls.",
  Druid: "Wild Shape ward grows from 10 to 16 HP.",
  Monk: "Ki-Empowered Strikes: unarmed damage die becomes d8.",
  Bard: "Cutting Words: enemies get -2 on attack rolls against you.",
  Sorcerer: "Empowered Spell: Metamagic now adds +CHA to the damage too.",
};

/**
 * XP to go from `level` to `level+1`. Simple linear curve, deliberately
 * fast early: level 2 after ~4 goblin kills, so players feel progression
 * inside one play session.
 */
export function xpForLevel(level: number): number {
  return 100 * level;
}

/**
 * XP for killing a monster, scaled to threat: its max HP plus five times
 * its attack bonus. Goblin Scout ≈ 27, Dire Wolf ≈ 38, Owlbear ≈ 75.
 */
export function xpForMonster(m: Monster): number {
  return m.maxHp + m.attack_bonus * 5;
}

/**
 * Weapons that strike from anywhere on the combat grid. Everything else
 * is melee. Lives here (not combat.ts) so Character can record whether
 * the hero's STARTING weapon is ranged — loot drops rename the weapon,
 * and a Ranger must not lose bow range because the drop is called a
 * "shortbow" instead of the registry's "Longbow".
 */
export const RANGED_WEAPONS = new Set([
  "Longbow", // Ranger
  "Fire Bolt Cantrip", // Wizard
  "Eldritch Blast", // Warlock
  "Chromatic Orb", // Sorcerer
]);

export const ENCOUNTER_TABLES: Record<string, EncounterDef[]> = {
  Forest: [
    // CR 1/8–1/4 roster expansion (Dec 26, 2026 — Danny: friends at a
    // Christmas dinner found the old 3-monster roster thin). Stat blocks
    // are the 5e blocks scaled to this game's numbers (compare Goblin
    // Scout = the game's CR 1/4 anchor: 7 HP, AC 12, +4, 1d6+2).
    // Weights are range widths; getBiomeMonster renormalizes over the
    // depth-eligible pool, so min_depth gates when each joins the mix:
    // the CR 1/8 trio + Goblin carry the opening stretch, the CR 1/4
    // beasts filter in with depth, and the Owlbear stays the deep one.
    { range: [1, 14], name: "Giant Rat", base_hp: 5, ac: 12, dex_mod: 2, attack_bonus: 4, damage_sides: 4, damage_bonus: 2, cr: "1/8", min_depth: 0 },
    { range: [15, 24], name: "Stirge", base_hp: 3, ac: 14, dex_mod: 3, attack_bonus: 5, damage_sides: 4, damage_bonus: 3, cr: "1/8", min_depth: 0 },
    { range: [25, 36], name: "Bandit", base_hp: 9, ac: 12, dex_mod: 1, attack_bonus: 3, damage_sides: 6, damage_bonus: 1, cr: "1/8", min_depth: 0 },
    { range: [37, 64], name: "Goblin Scout", base_hp: 7, ac: 12, dex_mod: 2, attack_bonus: 4, damage_sides: 6, damage_bonus: 2, cr: "1/4", min_depth: 0 },
    { range: [65, 69], name: "Dire Wolf", base_hp: 18, ac: 14, dex_mod: 2, attack_bonus: 4, damage_sides: 6, damage_bonus: 2, cr: "1", min_depth: 0 },
    { range: [70, 77], name: "Giant Centipede", base_hp: 6, ac: 13, dex_mod: 2, attack_bonus: 4, damage_sides: 4, damage_bonus: 2, cr: "1/4", min_depth: 150 },
    { range: [78, 85], name: "Giant Frog", base_hp: 14, ac: 11, dex_mod: 1, attack_bonus: 3, damage_sides: 6, damage_bonus: 1, cr: "1/4", min_depth: 150 },
    { range: [86, 89], name: "Wolf", base_hp: 11, ac: 13, dex_mod: 2, attack_bonus: 4, damage_sides: 6, damage_bonus: 2, cr: "1/4", min_depth: 250 },
    { range: [90, 92], name: "Giant Poisonous Snake", base_hp: 10, ac: 14, dex_mod: 2, attack_bonus: 5, damage_sides: 6, damage_bonus: 2, cr: "1/4", min_depth: 400 },
    { range: [93, 100], name: "Owlbear", base_hp: 45, ac: 13, dex_mod: 1, attack_bonus: 6, damage_sides: 8, damage_bonus: 4, cr: "3", min_depth: 600 },
  ],
};

/**
 * Victory loot (Dec 26, 2026 — Danny's call, closing the Dec 17 loot
 * proposal's open question): basic weapons and armor a small step up
 * from starting gear. Deliberately NOT the proposal's trinket/whetstone
 * economy — just gear, two tiers, hard caps, so luck can't stack a
 * level-1 hero into plate mail.
 *
 * Weapon tiers: tier 1 steps the damage die one size up from the hero's
 * class starting die (d6→d8→d10→d12); tier 2 steps it again. A hero
 * already at d12 (Barbarian) gains +1 flat damage per tier instead
 * (weaponBonus). Armor tiers: +1 AC each, cap 2 total.
 *
 * Drop names are picked by the hero's weapon family so a drop never
 * renames a bow into a sword (range is tracked separately anyway) and
 * casters get foci, not blades. Plain working gear — no magic sparkle.
 */
export type WeaponFamily = "melee" | "ranged" | "spell" | "monk";

export const WEAPON_DROP_NAMES: Record<WeaponFamily, [string[], string[]]> = {
  melee: [
    ["Soldier's Shortsword", "Sturdy Handaxe", "Militia Spear", "Guard's Mace", "Brigand's Cleaver"],
    ["Knight's Longsword", "Warden's Blade", "Stout Warhammer", "Captain's Saber"],
  ],
  ranged: [
    ["Sturdy Longbow", "Soldier's Shortbow", "Yew Hunting Bow"],
    ["Knight's Longbow", "Warden's Bow", "Elm War Bow"],
  ],
  spell: [
    ["Runed Wand", "Soldier's Focus", "Carved Spellrod"],
    ["Warden's Wand", "Knight's Focus", "Ash Battle Rod"],
  ],
  monk: [
    ["Sturdy Handwraps", "Weighted Handwraps"],
    ["Iron-Banded Handwraps", "Warden's Handwraps"],
  ],
};

export const ARMOR_DROP_NAMES: [string[], string[]] = [
  ["Reinforced Leathers", "Padded Gambeson", "Sturdy Chain Shirt", "Boiled-Leather Vest"],
  ["Brigand's Mail", "Guard's Chainmail", "Warden's Hauberk"],
];

/** Gold a dropped item converts to when it isn't an upgrade. */
export const LOOT_SELL_VALUE: Record<number, number> = { 1: 12, 2: 20 };

/** Chance (percent) that a victory drops gear, while an upgrade is possible. */
export const LOOT_DROP_CHANCE = 30;

/** Weapon/armor tier caps — the whole ladder is two steps. */
export const MAX_GEAR_TIER = 2;

/** One die-size step up the ladder, capped at d12. */
export function stepUpDie(die: number): number {
  const ladder = [4, 6, 8, 10, 12];
  const i = ladder.indexOf(die);
  if (i < 0) return die;
  return ladder[Math.min(i + 1, ladder.length - 1)];
}

/**
 * Picks a monster for a biome, weighted by each entry's range width.
 * Tougher monsters have a min_depth: they only show up once the player
 * has walked far enough into the wilds.
 */
export function getBiomeMonster(biome: string, totalDistance = 0): Monster | null {
  const table = ENCOUNTER_TABLES[biome];
  if (!table) return null;
  const pool = table.filter((m) => totalDistance >= m.min_depth);
  if (pool.length === 0) return null;

  const weights = pool.map((m) => ({ w: m.range[1] - m.range[0] + 1, m }));
  const totalW = weights.reduce((sum, e) => sum + e.w, 0);
  let roll = randint(1, totalW);
  for (const { w, m } of weights) {
    if (roll <= w) {
      const finalHp = Math.max(1, m.base_hp + randint(-2, 4));
      return {
        name: m.name, cr: m.cr, hp: finalHp, maxHp: finalHp, ac: m.ac,
        dex_mod: m.dex_mod, attack_bonus: m.attack_bonus,
        damage_dice_sides: m.damage_sides, damage_bonus: m.damage_bonus,
      };
    }
    roll -= w;
  }
  return null;
}

import { randint } from "./rng.js";

/** Re-exported so game modules have one import point for RNG helpers. */
export { randint };
