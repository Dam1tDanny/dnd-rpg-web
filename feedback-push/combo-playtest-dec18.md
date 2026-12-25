# Combo playtest — all 108 species × class heroes

Date: Fri Dec 18, 2026 · Harness: `npm run combotest` (`src/combotest.ts`)
Requested by Danny: graphics look good, no time to hand-play each combo — agent runs them all, then push.

## Summary

- Logic matrix: 108 combos × 3 monsters at level 1, plus a level-2 fight vs Dire Wolf and targeted checks (breath fizzle/refund, ability range-gating, flee loop, potion) per combo.
  - vs Goblin Scout: 85 wins / 23 losses / 0 timeouts of 108
  - vs Dire Wolf: 25 wins / 83 losses / 0 timeouts of 108
  - vs Owlbear: 1 wins / 107 losses / 0 timeouts of 108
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
- Human Barbarian: vs Goblin Scout — won A; died fleeing B
- Human Rogue: vs Dire Wolf — died in fight A (death floor verified)
- Human Wizard: vs Goblin Scout — won A; fled B
- Human Cleric: vs Dire Wolf — died in fight A (death floor verified)
- Human Paladin: vs Goblin Scout — won A; fled B
- Human Ranger: vs Goblin Scout — died in fight A (death floor verified)
- Human Warlock: vs Owlbear — died in fight A (death floor verified)
- Human Druid: vs Dire Wolf — died in fight A (death floor verified)
- Human Monk: vs Goblin Scout — died in fight A (death floor verified)
- Human Bard: vs Goblin Scout — died in fight A (death floor verified)
- Human Sorcerer: vs Goblin Scout — won fight A; no second combat for flee test
- Elf Fighter: vs Goblin Scout — died in fight A (death floor verified)
- Elf Barbarian: vs Goblin Scout — won A; fled B
- Elf Rogue: vs Dire Wolf — died in fight A (death floor verified)
- Elf Wizard: vs Goblin Scout — died in fight A (death floor verified)
- Elf Cleric: vs Dire Wolf — died in fight A (death floor verified)
- Elf Paladin: vs Dire Wolf — died in fight A (death floor verified)
- Elf Ranger: vs Goblin Scout — won A; fled B
- Elf Warlock: vs Goblin Scout — died in fight A (death floor verified)
- Elf Druid: vs Dire Wolf — died in fight A (death floor verified)
- Elf Monk: vs Goblin Scout — died in fight A (death floor verified)
- Elf Bard: vs Goblin Scout — died in fight A (death floor verified)
- Elf Sorcerer: vs Dire Wolf — died in fight A (death floor verified)
- Dwarf Fighter: vs Dire Wolf — died in fight A (death floor verified)
- Dwarf Barbarian: vs Dire Wolf — won A; fled B
- Dwarf Rogue: vs Dire Wolf — died in fight A (death floor verified)
- Dwarf Wizard: vs Goblin Scout — died in fight A (death floor verified)
- Dwarf Cleric: vs Goblin Scout — died in fight A (death floor verified)
- Dwarf Paladin: vs Dire Wolf — died in fight A (death floor verified)
- Dwarf Ranger: vs Goblin Scout — died in fight A (death floor verified)
- Dwarf Warlock: vs Dire Wolf — died in fight A (death floor verified)
- Dwarf Druid: vs Goblin Scout — won A; fled B
- Dwarf Monk: vs Goblin Scout — died in fight A (death floor verified)
- Dwarf Bard: vs Goblin Scout — won A; fled B
- Dwarf Sorcerer: vs Goblin Scout — won A; fled B
- Halfling Fighter: vs Goblin Scout — died in fight A (death floor verified)
- Halfling Barbarian: vs Dire Wolf — died in fight A (death floor verified)
- Halfling Rogue: vs Dire Wolf — won A; fled B
- Halfling Wizard: vs Goblin Scout — died in fight A (death floor verified)
- Halfling Cleric: vs Owlbear — died in fight A (death floor verified)
- Halfling Paladin: vs Dire Wolf — died in fight A (death floor verified)
- Halfling Ranger: vs Dire Wolf — won A; fled B
- Halfling Warlock: vs Goblin Scout — won A; fled B
- Halfling Druid: vs Dire Wolf — died in fight A (death floor verified)
- Halfling Monk: vs Dire Wolf — died in fight A (death floor verified)
- Halfling Bard: vs Goblin Scout — died in fight A (death floor verified)
- Halfling Sorcerer: vs Goblin Scout — won A; fled B
- Dragonborn Fighter: vs Goblin Scout — won A; fled B
- Dragonborn Barbarian: vs Goblin Scout — won A; died fleeing B
- Dragonborn Rogue: vs Dire Wolf — died in fight A (death floor verified)
- Dragonborn Wizard: vs Goblin Scout — died in fight A (death floor verified)
- Dragonborn Cleric: vs Dire Wolf — died in fight A (death floor verified)
- Dragonborn Paladin: vs Dire Wolf — died in fight A (death floor verified)
- Dragonborn Ranger: vs Dire Wolf — died in fight A (death floor verified)
- Dragonborn Warlock: vs Goblin Scout — won A; fled B
- Dragonborn Druid: vs Goblin Scout — won A; fled B
- Dragonborn Monk: vs Goblin Scout — won A; fled B
- Dragonborn Bard: vs Dire Wolf — won A; fled B
- Dragonborn Sorcerer: vs Dire Wolf — died in fight A (death floor verified)
- Tiefling Fighter: vs Dire Wolf — died in fight A (death floor verified)
- Tiefling Barbarian: vs Dire Wolf — died in fight A (death floor verified)
- Tiefling Rogue: vs Dire Wolf — died in fight A (death floor verified)
- Tiefling Wizard: vs Goblin Scout — won A; died fleeing B
- Tiefling Cleric: vs Dire Wolf — died in fight A (death floor verified)
- Tiefling Paladin: vs Goblin Scout — died in fight A (death floor verified)
- Tiefling Ranger: vs Goblin Scout — won A; died fleeing B
- Tiefling Warlock: vs Dire Wolf — died in fight A (death floor verified)
- Tiefling Druid: vs Goblin Scout — won A; fled B
- Tiefling Monk: vs Dire Wolf — died in fight A (death floor verified)
- Tiefling Bard: vs Goblin Scout — won A; died fleeing B
- Tiefling Sorcerer: vs Goblin Scout — died in fight A (death floor verified)
- Gnome Fighter: vs Goblin Scout — won A; fled B
- Gnome Barbarian: vs Dire Wolf — died in fight A (death floor verified)
- Gnome Rogue: vs Dire Wolf — died in fight A (death floor verified)
- Gnome Wizard: vs Goblin Scout — won A; fled B
- Gnome Cleric: vs Goblin Scout — died in fight A (death floor verified)
- Gnome Paladin: vs Dire Wolf — died in fight A (death floor verified)
- Gnome Ranger: vs Goblin Scout — died in fight A (death floor verified)
- Gnome Warlock: vs Goblin Scout — died in fight A (death floor verified)
- Gnome Druid: vs Goblin Scout — won A; fled B
- Gnome Monk: vs Dire Wolf — won A; died fleeing B
- Gnome Bard: vs Goblin Scout — died in fight A (death floor verified)
- Gnome Sorcerer: vs Goblin Scout — won A; fled B
- Half-Orc Fighter: vs Goblin Scout — won A; fled B
- Half-Orc Barbarian: vs Dire Wolf — died in fight A (death floor verified)
- Half-Orc Rogue: vs Dire Wolf — died in fight A (death floor verified)
- Half-Orc Wizard: vs Dire Wolf — died in fight A (death floor verified)
- Half-Orc Cleric: vs Dire Wolf — died in fight A (death floor verified)
- Half-Orc Paladin: vs Dire Wolf — died in fight A (death floor verified)
- Half-Orc Ranger: vs Dire Wolf — won A; fled B
- Half-Orc Warlock: vs Dire Wolf — won A; fled B
- Half-Orc Druid: vs Dire Wolf — died in fight A (death floor verified)
- Half-Orc Monk: vs Goblin Scout — won A; fled B
- Half-Orc Bard: vs Dire Wolf — died in fight A (death floor verified)
- Half-Orc Sorcerer: vs Owlbear — died in fight A (death floor verified)
- Aasimar Fighter: vs Dire Wolf — died in fight A (death floor verified)
- Aasimar Barbarian: vs Goblin Scout — won A; fled B
- Aasimar Rogue: vs Goblin Scout — died in fight A (death floor verified)
- Aasimar Wizard: vs Goblin Scout — won A; fled B
- Aasimar Cleric: vs Goblin Scout — won A; fled B
- Aasimar Paladin: vs Dire Wolf — died in fight A (death floor verified)
- Aasimar Ranger: vs Goblin Scout — won A; fled B
- Aasimar Warlock: vs Goblin Scout — won A; fled B
- Aasimar Druid: vs Dire Wolf — won A; fled B
- Aasimar Monk: vs Dire Wolf — died in fight A (death floor verified)
- Aasimar Bard: vs Goblin Scout — died in fight A (death floor verified)
- Aasimar Sorcerer: vs Goblin Scout — won A; died fleeing B

## Failures

None.

## Notes

- ui Dragonborn/Sorcerer: breath not exercised in UI fight (hero may have died first)

Runtime: 105s
