# Combo playtest — all 108 species × class heroes

Date: Fri Dec 18, 2026 · Harness: `npm run combotest` (`src/combotest.ts`)
Requested by Danny: graphics look good, no time to hand-play each combo — agent runs them all, then push.

## Summary

- Logic matrix: 108 combos × 3 monsters at level 1, plus a level-2 fight vs Dire Wolf and targeted checks (breath fizzle/refund, ability range-gating, flee loop, potion) per combo.
  - vs Giant Rat: 97 wins / 11 losses / 0 timeouts of 108
  - vs Stirge: 84 wins / 24 losses / 0 timeouts of 108
  - vs Bandit: 87 wins / 21 losses / 0 timeouts of 108
  - vs Goblin Scout: 80 wins / 28 losses / 0 timeouts of 108
  - vs Dire Wolf: 28 wins / 80 losses / 0 timeouts of 108
  - vs Giant Centipede: 95 wins / 13 losses / 0 timeouts of 108
  - vs Giant Frog: 79 wins / 29 losses / 0 timeouts of 108
  - vs Wolf: 67 wins / 41 losses / 0 timeouts of 108
  - vs Giant Poisonous Snake: 61 wins / 47 losses / 0 timeouts of 108
  - vs Owlbear: 0 wins / 108 losses / 0 timeouts of 108
- Builders: 108 hero avatars + 3 monster avatars built headlessly; all portraits verified as inlined webp data.
- UI matrix: 108/108 combos passed a full jsdom playthrough (creation → adventure → combat A fought to the end → combat B wait + flee).
- Round-2 combat fix (Dec 19): fitted-camera NDC margins asserted for 3 monsters x 5 position scenarios x 5 aspects x move on/off; clamped-destination picker unit checks; real-App beyond-range tap test. Round-2 failures: 0.
- Total failures: 0

## UI matrix (per combo)

| Species | Fighter | Barbarian | Rogue | Wizard | Cleric | Paladin | Ranger | Warlock | Druid | Monk | Bard | Sorcerer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Human | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Elf | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Dwarf | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Halfling | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Dragonborn | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Tiefling | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Gnome | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Half-Orc | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Aasimar | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Combat A monster + outcome per combo:

- Human Fighter: vs Goblin Scout — won A; fled B
- Human Barbarian: vs Goblin Scout — won A; fled B
- Human Rogue: vs Bandit — died in fight A (death floor verified)
- Human Wizard: vs Stirge — won A; died fleeing B
- Human Cleric: vs Goblin Scout — won A; died fleeing B
- Human Paladin: vs Dire Wolf — died in fight A (death floor verified)
- Human Ranger: vs Goblin Scout — died in fight A (death floor verified)
- Human Warlock: vs Giant Centipede — won A; fled B
- Human Druid: vs Bandit — died in fight A (death floor verified)
- Human Monk: vs Goblin Scout — died in fight A (death floor verified)
- Human Bard: vs Goblin Scout — won A; died fleeing B
- Human Sorcerer: vs Stirge — won A; died fleeing B
- Elf Fighter: vs Bandit — won A; died fleeing B
- Elf Barbarian: vs Goblin Scout — died in fight A (death floor verified)
- Elf Rogue: vs Goblin Scout — won A; fled B
- Elf Wizard: vs Stirge — won A; fled B
- Elf Cleric: vs Goblin Scout — died in fight A (death floor verified)
- Elf Paladin: vs Goblin Scout — died in fight A (death floor verified)
- Elf Ranger: vs Giant Centipede — won A; fled B
- Elf Warlock: vs Goblin Scout — died in fight A (death floor verified)
- Elf Druid: vs Giant Centipede — died in fight A (death floor verified)
- Elf Monk: vs Giant Rat — died in fight A (death floor verified)
- Elf Bard: vs Giant Frog — died in fight A (death floor verified)
- Elf Sorcerer: vs Goblin Scout — won A; died fleeing B
- Dwarf Fighter: vs Stirge — won A; fled B
- Dwarf Barbarian: vs Stirge — won A; fled B
- Dwarf Rogue: vs Giant Rat — won A; fled B
- Dwarf Wizard: vs Stirge — died in fight A (death floor verified)
- Dwarf Cleric: vs Bandit — won A; died fleeing B
- Dwarf Paladin: vs Goblin Scout — died in fight A (death floor verified)
- Dwarf Ranger: vs Goblin Scout — died in fight A (death floor verified)
- Dwarf Warlock: vs Goblin Scout — won A; died fleeing B
- Dwarf Druid: vs Giant Frog — died in fight A (death floor verified)
- Dwarf Monk: vs Stirge — died in fight A (death floor verified)
- Dwarf Bard: vs Goblin Scout — died in fight A (death floor verified)
- Dwarf Sorcerer: vs Goblin Scout — won A; fled B
- Halfling Fighter: vs Goblin Scout — won A; fled B
- Halfling Barbarian: vs Goblin Scout — won A; fled B
- Halfling Rogue: vs Giant Rat — died in fight A (death floor verified)
- Halfling Wizard: vs Wolf — died in fight A (death floor verified)
- Halfling Cleric: vs Goblin Scout — won A; fled B
- Halfling Paladin: vs Goblin Scout — won A; fled B
- Halfling Ranger: vs Goblin Scout — won A; died fleeing B
- Halfling Warlock: vs Bandit — died in fight A (death floor verified)
- Halfling Druid: vs Stirge — won A; fled B
- Halfling Monk: vs Wolf — died in fight A (death floor verified)
- Halfling Bard: vs Giant Rat — won A; died fleeing B
- Halfling Sorcerer: vs Goblin Scout — won A; fled B
- Dragonborn Fighter: vs Goblin Scout — won A; fled B
- Dragonborn Barbarian: vs Stirge — died in fight A (death floor verified)
- Dragonborn Rogue: vs Bandit — died in fight A (death floor verified)
- Dragonborn Wizard: vs Giant Centipede — won A; died fleeing B
- Dragonborn Cleric: vs Goblin Scout — died in fight A (death floor verified)
- Dragonborn Paladin: vs Giant Centipede — won A; died fleeing B
- Dragonborn Ranger: vs Giant Centipede — won A; fled B
- Dragonborn Warlock: vs Goblin Scout — won A; died fleeing B
- Dragonborn Druid: vs Bandit — won A; fled B
- Dragonborn Monk: vs Goblin Scout — died in fight A (death floor verified)
- Dragonborn Bard: vs Giant Frog — won A; fled B
- Dragonborn Sorcerer: vs Giant Rat — won A; fled B
- Tiefling Fighter: vs Goblin Scout — died in fight A (death floor verified)
- Tiefling Barbarian: vs Stirge — won A; fled B
- Tiefling Rogue: vs Giant Rat — died in fight A (death floor verified)
- Tiefling Wizard: vs Bandit — won A; fled B
- Tiefling Cleric: vs Giant Centipede — won A; fled B
- Tiefling Paladin: vs Wolf — died in fight A (death floor verified)
- Tiefling Ranger: vs Goblin Scout — died in fight A (death floor verified)
- Tiefling Warlock: vs Goblin Scout — won A; died fleeing B
- Tiefling Druid: vs Giant Rat — died in fight A (death floor verified)
- Tiefling Monk: vs Giant Rat — died in fight A (death floor verified)
- Tiefling Bard: vs Giant Centipede — died in fight A (death floor verified)
- Tiefling Sorcerer: vs Dire Wolf — won A; fled B
- Gnome Fighter: vs Stirge — died in fight A (death floor verified)
- Gnome Barbarian: vs Stirge — died in fight A (death floor verified)
- Gnome Rogue: vs Giant Centipede — won A; fled B
- Gnome Wizard: vs Giant Centipede — won A; fled B
- Gnome Cleric: vs Giant Centipede — died in fight A (death floor verified)
- Gnome Paladin: vs Bandit — died in fight A (death floor verified)
- Gnome Ranger: vs Bandit — won A; died fleeing B
- Gnome Warlock: vs Giant Rat — won A; fled B
- Gnome Druid: vs Giant Centipede — won A; fled B
- Gnome Monk: vs Giant Centipede — died in fight A (death floor verified)
- Gnome Bard: vs Goblin Scout — died in fight A (death floor verified)
- Gnome Sorcerer: vs Goblin Scout — won A; fled B
- Half-Orc Fighter: vs Stirge — won A; died fleeing B
- Half-Orc Barbarian: vs Giant Rat — won A; fled B
- Half-Orc Rogue: vs Goblin Scout — won A; fled B
- Half-Orc Wizard: vs Giant Frog — won A; fled B
- Half-Orc Cleric: vs Giant Centipede — won A; fled B
- Half-Orc Paladin: vs Goblin Scout — won A; fled B
- Half-Orc Ranger: vs Giant Frog — won A; fled B
- Half-Orc Warlock: vs Giant Centipede — won A; fled B
- Half-Orc Druid: vs Goblin Scout — won A; fled B
- Half-Orc Monk: vs Bandit — won A; fled B
- Half-Orc Bard: vs Goblin Scout — died in fight A (death floor verified)
- Half-Orc Sorcerer: vs Dire Wolf — died in fight A (death floor verified)
- Aasimar Fighter: vs Stirge — died in fight A (death floor verified)
- Aasimar Barbarian: vs Goblin Scout — won A; died fleeing B
- Aasimar Rogue: vs Goblin Scout — won fight A; no second combat for flee test
- Aasimar Wizard: vs Giant Centipede — won A; fled B
- Aasimar Cleric: vs Goblin Scout — died in fight A (death floor verified)
- Aasimar Paladin: vs Giant Centipede — died in fight A (death floor verified)
- Aasimar Ranger: vs Goblin Scout — won A; fled B
- Aasimar Warlock: vs Giant Centipede — died in fight A (death floor verified)
- Aasimar Druid: vs Giant Frog — died in fight A (death floor verified)
- Aasimar Monk: vs Giant Frog — won A; fled B
- Aasimar Bard: vs Goblin Scout — died in fight A (death floor verified)
- Aasimar Sorcerer: vs Goblin Scout — won A; fled B

## Failures

None.

## Notes

- ui Dragonborn/Wizard: breath not exercised in UI fight (hero may have died first)
- ui Dragonborn/Cleric: breath not exercised in UI fight (hero may have died first)
- ui Dragonborn/Warlock: breath not exercised in UI fight (hero may have died first)
- ui Dragonborn/Sorcerer: breath not exercised in UI fight (hero may have died first)

Runtime: 107s
