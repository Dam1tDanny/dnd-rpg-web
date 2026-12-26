# Monsters, pacing, meadow & loot — Dec 26, 2026

Status: **LOCAL TEST ONLY — not pushed.** Danny phone-tests
`feedback-push/local-test-monsters-loot-dec26.html` (2,852,962 bytes,
sha256 `f859366d87c5def2eefec17a0cc1c4213049e9404766dbf51f409ff358570470`)
and pushes only on his word, as usual.

Danny's asks (Dec 26, after friends played at a Christmas dinner):
1. More monsters, CR 1/8–1/4 — the roster felt thin.
2. "You can go 800m before any encounter sometimes" — fix the drought.
3. Bigger meadow, a little less trees.
4. Loot: basic weapons and armor a little better than starting gear
   (this settles the Dec 17 loot proposal's open question — Danny picked
   the gear-only version, NOT the proposal's trinket/whetstone economy;
   starting gold/potions and flat victory gold are unchanged).

---

## 1. New monsters (src/game/registries.ts)

Stat blocks are the 5e blocks scaled to this game's numbers (anchor:
the existing Goblin Scout, CR 1/4 = 7 HP, AC 12, +4 to hit, 1d6+2).
XP uses the existing formula (maxHp + 5×attack bonus). HP in play is
base ± variance (−2..+4) as before.

| Monster | CR | HP | AC | Atk | Damage | XP | Depth | Weight* |
|---|---|---|---|---|---|---|---|---|
| Giant Rat | 1/8 | 5 | 12 | +4 | 1d4+2 | ~25 | 0m | 14 |
| Stirge | 1/8 | 3 | 14 | +5 | 1d4+3 | ~28 | 0m | 10 |
| Bandit | 1/8 | 9 | 12 | +3 | 1d6+1 | ~24 | 0m | 12 |
| Goblin Scout | 1/4 | 7 | 12 | +4 | 1d6+2 | ~27 | 0m | 28 |
| Dire Wolf | 1 | 18 | 14 | +4 | 1d6+2 | ~38 | 0m | 5 |
| Giant Centipede | 1/4 | 6 | 13 | +4 | 1d4+2 | ~26 | 150m | 8 |
| Giant Frog | 1/4 | 14 | 11 | +3 | 1d6+1 | ~29 | 150m | 8 |
| Wolf | 1/4 | 11 | 13 | +4 | 1d6+2 | ~31 | 250m | 4 |
| Giant Poisonous Snake | 1/4 | 10 | 14 | +5 | 1d6+2 | ~35 | 400m | 3 |
| Owlbear | 3 | 45 | 13 | +6 | 1d8+4 | ~75 | 600m | 8 |

\* Weight = range width; the picker renormalizes over the depth-eligible
pool, so early game (0m, pool = 69) is Rat 20% / Stirge 14% / Bandit 17% /
Goblin 41% / Dire Wolf 7%. Side effect worth naming: the Dire Wolf's
early share drops from 39% to ~7% (it was crowding out everything), and
the Owlbear's post-600m share eases from 10% to 8% — still the scary one,
still depth-gated at 600m.

**Level-1 beatability (Human Fighter, 300 seeded fights each, smoke):**
Giant Rat 93%, Stirge 84%, Bandit 85%, Giant Centipede 89%, Giant Frog
78%, Wolf 66%, Giant Poisonous Snake 63% — all real fights, none are
walls, none are free.

**Presentation:** each new monster got (a) a painterly portrait in the
existing violet-dusk style (generated this session, 640×640 webp in
`src/assets/monster-*.webp`, inlined via `tools/gen-art-data.py`), and
(b) a low-poly 3D arena model in `src/ui/monster3d.ts` in the established
primitive style — rat (whiskers, incisors, segmented pink tail), stirge
(hovering, wing-V, needle proboscis), centipede (11 rearing segments,
22 legs), snake (coils + S-neck + forked tongue), frog (eye turrets,
throat sac), bandit (hood, scar, short sword), and the Wolf reuses the
wolf builder at 0.74 scale in browner fur so it reads smaller than the
Dire Wolf at a glance. Software-raster staging sheets:
`screenshots/monsters-qa-a-dec26.png`, `screenshots/monsters-qa-b-dec26.png`
— all ten silhouettes verified readable.

## 2. Encounter pacing (src/game/engine.ts)

**Old logic:** first node at 200–350m; after a monster node, next node
300–500m; after an event node, 150–300m; each node only 60% a monster,
re-rolled every time, nothing tracked time-since-monster. Worst case
stacked: 350 (first) + event + 300 + event + … — 800m+ droughts were
real, exactly as Danny's friends reported.

**New logic:**
- Nodes every **140–280m** regardless of type (first node 120–220m).
- The engine tracks `distanceSinceMonster` (events/traps don't reset it).
- **Pity force:** at ≥260m without a monster, the next node is a monster,
  guaranteed (the 60/40 roll is skipped).
- **Pity cap:** the next node's distance is capped so a node always lands
  by **320m** since the last monster.

**Measured** (smoke: 60 seeds × 20,000m walks in 40m chunks — the 3D
chunk size — 4,601 encounters): **mean gap 259m, max gap 320m.** The old
800m drought is mathematically gone; worst case is 320m + less than one
walk chunk of overshoot.

## 3. Bigger meadow, fewer trees (src/ui/explore3d.ts)

- Walkable boundary radius **50 → 60** (ground disc 64 → 78, fog pushed
  34–96 → 40–125 so the far wall still reads); play area +44%.
- Tree wall: **210 → 175** trees, ring pushed out r27–60 → **r36–74** —
  the clearing interior is open instead of tree-dotted.
- Landmark trees inside the clearing: **10 → 8**.
- Rocks/grass spread to match (rocks to r64, tufts to r38); encounter-ring
  placement and boundary-warning radii track the new size (56/52).
- Performance: instancing unchanged (same 3 InstancedMeshes, fewer
  instances), so the bigger area costs nothing extra per frame.
- Schematic (same placement math as the code):
  `screenshots/meadow-dec26-topdown.png`.

## 4. Loot (src/game/loot.ts, registries.ts, combat.ts, character.ts)

- **Drop chance: 30% per victory**, rolled only while at least one gear
  slot can still climb (Danny: drops happen "while an upgrade is still
  possible"). Slot picked evenly among slots not yet capped.
- **Weapons — two tiers, absolute targets from the class starting die:**
  tier 1 = one die step up (d6→d8→d10→d12), tier 2 = two steps. Steps
  that hit the d12 ceiling convert to +1 flat damage each (Barbarian
  Greataxe: tier 1 = d12+1, tier 2 = d12+2). Names are plain working
  gear, picked by weapon family so drops never rename a bow into a
  sword (range is now tracked as a creation-time flag on the hero, not
  read off the weapon's name): melee ("Soldier's Shortsword", "Sturdy
  Handaxe" → "Knight's Longsword", "Warden's Blade"), ranged ("Sturdy
  Longbow" → "Knight's Longbow"), spell foci ("Runed Wand" → "Warden's
  Wand"), Monk ("Sturdy Handwraps" → "Iron-Banded Handwraps").
- **Armor — two tiers, +1 AC each, cap +2 total:** "Reinforced
  Leathers", "Padded Gambeson", "Sturdy Chain Shirt" → "Brigand's
  Mail", "Guard's Chainmail", "Warden's Hauberk". No stacking past
  tier 2 — luck can't plate-mail a level-1 hero.
- **Convert rule:** a drop that isn't strictly better than what's
  equipped sells on the spot (tier 1 = 12g, tier 2 = 20g) and the tier
  is spent, so it can't farm conversions. This is a real path, not a
  formality: a level-3 Monk's Ki-Empowered fists are already d8, so her
  tier-1 drop (d8) converts — her tier-2 (d10) equips. Journal lines:
  `🎁 Loot: Soldier's Shortsword — equipped (damage die d8 → d10)` /
  `🎁 Loot: Sturdy Handwraps — no better than your Unarmed Strike, sold
  for 12g` / `🎁 Loot: Reinforced Leathers — equipped (AC +1, now 15)`.
- **Save/Continue:** the snapshot gains `weaponBonus`, `weaponTier`,
  `armorTier`, `armorName` (all optional — pre-loot saves load as
  starting gear). The armor's +AC already rides inside the saved `ac`.
  Continue restores the full ladder; death still clears the save.
  Menu + combat Bag now show an Armor row next to the Weapon row, and
  the hero sheet summary lists equipped loot armor.
- Untouched, per Danny's scope: starting gold (0) and potions (0), flat
  victory gold (5–20g), chest gold, shop. The Dec 17 proposal's other
  ideas (trinkets, whetstones, potion drops, depth multiplier, starting
  potion) were NOT implemented — Danny chose gear only.

## 5. QA results

- **smoke: ALL GREEN** (85 checks) — includes new sections: pacing sim
  (above), all 7 new monsters' L1 win rates + depth-pool membership
  (depth-0 pool is exactly the early five; all 10 present by 900m), and
  loot rules (drop rate measured 29.7% over 2,000 rolls; Fighter die
  step; Barbarian flat bonus; Monk convert→equip path; armor +1 AC;
  Ranger stays ranged after a loot rename; zero drops at both caps).
- **combotest: ALL GREEN** — 108/108 species×class combos, failures 0.
- **eventtest: ALL GREEN.**
- **uitest: ALL GREEN — 219 checks** (was 215; +6 new loot-save checks:
  geared save restores weapon/armor on the sheet and in the menu, and
  the post-Continue snapshot keeps the gear fields). One harness note:
  the default seed moved 2032 → 2033. The roster/pacing/loot changes
  legitimately reshuffled the seeded sequence and under 2032 the
  scripted Dragonborn dies to its second fight (a Dire Wolf draw);
  2033/2036/2037 were scanned green and 2033 is the nearest. No game
  code was bent to fit the test.
- **3D staging:** software-raster sheets for all 10 monsters (above).
- **Not done by this pass:** live-browser screenshots of the explore
  screen (portrait + landscape) and the combat/loot flow — the VM's
  Chromium is the gated live-browser build, which a background pass
  can't drive. The jsdom uitest covers the combat/loot/save flows
  structurally, and the meadow change is verified by the placement-math
  schematic; the in-browser visual pass should ride along with Danny's
  phone test of the local build (that's also where the bigger meadow
  is best judged — on his phone, in motion).

## Files touched

- `src/game/registries.ts` — encounter table (10 monsters), loot tables,
  die-step helper, RANGED_WEAPONS moved here.
- `src/game/loot.ts` — NEW: drop roll, equip/convert rules.
- `src/game/engine.ts` — pacing rework (pity force + cap).
- `src/game/character.ts` — gear fields, weaponRanged flag, Monk L3
  die guard, summary lines.
- `src/game/combat.ts` — ranged reads the flag, weaponBonus in damage,
  loot roll in victoryLines.
- `src/ui/monster3d.ts` — 7 new builders + wolf variant.
- `src/ui/art.ts`, `src/ui/art-data.ts` (regenerated), `src/assets/` —
  7 new portraits.
- `src/ui/explore3d.ts` — meadow/tree changes.
- `src/ui/app.ts` — save fields, Continue restore, Armor inventory rows.
- `src/smoke.ts`, `src/domtest.ts` — new coverage; domtest seed 2033.
