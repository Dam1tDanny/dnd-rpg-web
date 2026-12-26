// Victory loot: basic gear drops (Dec 26, 2026).
//
// Danny's design: on a combat victory there's a chance the monster drops
// a basic weapon or armor piece a small step up from starting gear. Two
// tiers per slot, hard caps, and anything that isn't an upgrade converts
// to gold on the spot — no inventory Tetris, no dead drops. The flat
// victory gold in combat.ts is untouched; this is purely additive.
//
// Power comparison is (die size, flat bonus) lexicographic: a drop is an
// upgrade only if it leaves the hero strictly better than what they
// already swing/wear. That check is what makes the convert-to-gold path
// real — e.g. a level-3 Monk's Ki-Empowered d8 fists already match a
// tier-1 die step, so the drop sells instead of side-grading.

import { randint, choice } from "./rng.js";
import type { Character } from "./character.js";
import {
  ARMOR_DROP_NAMES,
  CLASS_REGISTRY,
  LOOT_DROP_CHANCE,
  LOOT_SELL_VALUE,
  MAX_GEAR_TIER,
  WEAPON_DROP_NAMES,
  stepUpDie,
  type WeaponFamily,
} from "./registries.js";

/** Which name pool a hero's drops come from. */
export function weaponFamily(player: Character): WeaponFamily {
  if (player.className === "Monk") return "monk";
  if (["Wizard", "Warlock", "Sorcerer"].includes(player.className)) return "spell";
  return player.weaponRanged ? "ranged" : "melee";
}

/** True while at least one gear slot can still climb a tier. */
export function upgradePossible(player: Character): boolean {
  return player.weaponTier < MAX_GEAR_TIER || player.armorTier < MAX_GEAR_TIER;
}

/**
 * What a weapon tier grants, as an ABSOLUTE target derived from the
 * class's starting die: tier 1 = one die step up, tier 2 = two steps.
 * Steps that hit the d12 ceiling convert to +1 flat damage each
 * (a Barbarian's d12 Greataxe: tier 1 → d12+1, tier 2 → d12+2).
 *
 * Absolute targets are what make conversion real: a level-3 Monk's
 * Ki-Empowered fists are already d8, so a tier-1 drop (d8) is NOT
 * better than what she has — it sells. Her tier-2 drop (d10) equips.
 */
function weaponCandidate(
  player: Character,
  tier: 1 | 2,
): { dice: number; bonus: number } {
  let dice = CLASS_REGISTRY[player.className]?.dice ?? player.damageDice;
  let bonus = 0;
  for (let i = 0; i < tier; i++) {
    const stepped = stepUpDie(dice);
    if (stepped > dice) dice = stepped;
    else bonus += 1;
  }
  return { dice, bonus };
}

function isUpgrade(
  cand: { dice: number; bonus: number },
  player: Character,
): boolean {
  return (
    cand.dice > player.damageDice ||
    (cand.dice === player.damageDice && cand.bonus > player.weaponBonus)
  );
}

/**
 * Roll victory loot for a hero. Returns journal lines (possibly empty).
 * Mutates the hero on an equip (weapon/dice/bonus, or ac/armor fields)
 * or credits gold on a conversion.
 *
 * Drop rule: LOOT_DROP_CHANCE% per victory, but only while an upgrade
 * is still possible somewhere (Danny: "while an upgrade is still
 * possible" — once both slots are capped, victories pay flat gold only).
 * The slot is picked evenly among slots that can still climb; if the
 * weapon candidate turns out not to beat the current weapon anyway
 * (level-based die growth got there first), it converts to gold.
 */
export function rollVictoryLoot(player: Character): string[] {
  if (!upgradePossible(player)) return [];
  if (randint(1, 100) > LOOT_DROP_CHANCE) return [];

  const slots: Array<"weapon" | "armor"> = [];
  if (player.weaponTier < MAX_GEAR_TIER) slots.push("weapon");
  if (player.armorTier < MAX_GEAR_TIER) slots.push("armor");
  const slot = choice(slots);

  if (slot === "armor") {
    const tier = (player.armorTier + 1) as 1 | 2;
    const name = choice(ARMOR_DROP_NAMES[tier - 1]);
    player.armorTier = tier;
    player.armorName = name;
    player.ac += 1;
    return [
      `🎁 Loot: ${name} — equipped (AC +1, now ${player.ac})`,
    ];
  }

  const tier = (player.weaponTier + 1) as 1 | 2;
  const name = choice(WEAPON_DROP_NAMES[weaponFamily(player)][tier - 1]);
  const cand = weaponCandidate(player, tier);
  // The tier is spent either way: a converted drop doesn't re-roll the
  // same tier forever — the next weapon drop aims at the next tier.
  player.weaponTier = tier;
  if (!isUpgrade(cand, player)) {
    const value = LOOT_SELL_VALUE[tier];
    player.gold += value;
    return [
      `🎁 Loot: ${name} — no better than your ${player.weapon}, sold for ${value}g`,
    ];
  }
  const oldDice = player.damageDice;
  const oldBonus = player.weaponBonus;
  player.weapon = name;
  player.damageDice = cand.dice;
  player.weaponBonus = cand.bonus;
  const gain =
    cand.dice > oldDice
      ? `damage die d${oldDice} → d${cand.dice}`
      : `damage +${cand.bonus - oldBonus}`;
  return [`🎁 Loot: ${name} — equipped (${gain})`];
}
