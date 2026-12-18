# Expanded loot table — proposal (Dec 17, 2026)

Status: **design only, not implemented.** Danny, Dec 17: "we could increase
the loot table too" — after a screenshot run showed 0 gold / 0 XP / 0 potions
at 1,649m. This proposal is grounded in the current code
(`src/game/combat.ts`, `engine.ts`, `registries.ts`, `character.ts`).

## 1. Current state — what drops now

There is effectively **no loot table**. Exactly two things in the game pay out:

| Source | Payout | Notes |
|---|---|---|
| Combat victory (`combat.ts victoryLines`) | Gold `randint(5,20)`, avg **12.5g** | Same roll for every monster — an Owlbear pays like a Goblin |
| Combat victory | XP = monster maxHP + 5×attack bonus | Goblin ≈28, Dire Wolf ≈39, Owlbear ≈76 |
| Trapped chest success (Dex DC 13) | Gold `randint(10,50)`, avg **30g** | Fail = 2–8 damage (avg 5), no consolation |
| Fountain success (Wis DC 10) | Full heal | Fail = nothing (flavor only) |
| Ancient runes success (Int DC 14) | **Nothing mechanical** — "temporary ward" is a journal line, no state changes | Fail = nothing |

No item drops of any kind. No potions drop. The shop sells exactly one thing:
Healing Potion, 10g, heals 2d4+2 (avg 7), swift action. Start: 0 gold,
0 potions. Gold's only sink is potions; potions' only source is gold;
gold's only sources are victories and chest successes. **If you don't win
fights, the economy is a closed loop with nothing in it** — that's the
1,649m screenshot.

### Pacing math (from `engine.ts`)

- Encounter node every ~330m on average (60% monster → next node 300–500m;
  40% event → next node 150–300m).
- Per 1,000m: **~3.0 nodes = ~1.82 monsters + ~1.21 events**
  (events split evenly: ~0.40 chest / 0.40 fountain / 0.40 runes).
- Monster mix: before 600m, Goblin 61% / Wolf 39% (Owlbear depth-gated);
  after 600m, Goblin 55% / Wolf 35% / Owlbear 10%.

### Expected income now (theoretical, win every fight)

- Fights: 1.82 × 12.5g = **22.7g / 1,000m**
- Chests: 0.40 × (40% success at Dex +0) × 30g = **4.9g / 1,000m**
- **Total ≈ 27.6g / 1,000m ≈ 2.8 potions / 1,000m** if every coin goes to potions.

### Why it starves in practice

1. **Win-gated.** Level-1 sim (Dragonborn Monk, 8 HP, AC 13, atk +0 —
   Danny's screenshot build; 20k fights each, simplified: no initiative,
   flee, or Second Wind): Goblin win ~60%, Dire Wolf ~19%, Owlbear ~0%.
   Realistic gold from fights at level 1 is closer to **8–11g / 1,000m**,
   i.e. about **one potion per kilometre**, and you start with zero.
2. **Two of three events pay nothing.** Runes success is flavor text.
   Fountain fail is flavor text. ~0.8 of the 1.21 events per 1,000m are
   mechanically empty, and chest failure *costs* HP (EV 3.0 damage per
   chest at Dex +0).
3. **No depth scaling.** 1,600m pays the same 5–20g as 100m, while the
   Owlbear (45 HP, +6 to hit, 1d8+4) joins the pool at 600m.
4. **No variance floor.** A bad-luck run (Danny's) yields literally zero
   progression feedback for 1.6km. Nothing accumulates.

Damage context: chest EV ≈1.2 HP/1,000m at Dex +0; a won Goblin fight
costs ~2.4 HP on average, a won Wolf fight ~3.9 HP; catch-breath after a
win restores max(3, maxHP/3) = 3 HP for the Monk. Healing demand is real
but modest *if* you win — the problem is purely that income is gated
behind the thing that's killing you.

## 2. Proposed expanded table

Design goals: every node pays *something*; deeper = better; items plug into
systems that already exist (ward pool, AC, attack/damage bonuses, skill
checks, potion heal, XP, gold); no inventory Tetris on a phone screen.

### 2a. Gold by monster (replaces flat 5–20)

| Monster | Gold | Avg |
|---|---|---|
| Goblin Scout | 8–18g | 13 |
| Dire Wolf | 5–15g (pelt + coins in the den) | 10 |
| Owlbear | 30–70g | 50 |

**Depth multiplier** on all gold (fights + chests): +10% per full 500m,
capped at +100% (5,000m). At 1,500m everything pays ×1.3. Simple to
explain in the journal: "💰 You loot 21 gold pieces (deep-wilds bonus)."

### 2b. Loot roll on every victory (one roll, in addition to gold)

| Roll | Chance | Result |
|---|---|---|
| Flavor junk | 40% | Auto-sells on pickup for 3–8g (avg 5.5) — "Wolf pelt", "Goblin ear necklace", "Cracked gem". No inventory row, just a journal line + gold |
| Healing Potion | 25% | +1 potion |
| Common trinket | 20% | Random from common pool (below) |
| Weapon upgrade | 10% | Whetstone: +1 flat damage, permanent, stacks to +3 max |
| Rare | 5% | Random from rare pool (below) |

**Pity rules (anti-starvation):**
- First victory of the run: guaranteed Healing Potion (instead of the roll).
- If 3 victories pass with only junk, the 4th roll is forced to
  potion-or-better.
- Owlbear victory: roll twice, keep both.

### 2c. Trinkets (passive, equip cap 3 — see decisions)

Common pool (small, stackable where noted):
- **Bark Charm** — +1 AC (max +2 from charms)
- **Lucky Coin** — +1 to skill checks (events)
- **Trail Boots** — encounter nodes come 10% sooner (more loot per km; min-maxer bait)
- **Bloodstone** — potions heal +2
- **Scout's Lens** — +10% XP
- **Greedy Idol** — +10% gold found (stacks with depth multiplier)

Rare pool:
- **Warden's Sigil** — start each fight with a 4-HP ward (reuses the
  existing Druid/Wizard ward pool)
- **Heartwood Pendant** — +4 max HP (and heal 4 on pickup)
- **Keen Edge Oil** — weapon damage die steps up one size (d6→d8→d10→d12, once)
- **Phoenix Feather** — survive a killing blow at 1 HP, once, consumed
  (Half-Orc Relentless Endurance, itemized)

Duplicates: if at equip cap or already owning a unique, the trinket
auto-sells (common 15g, rare 60g) with a journal line. No dead drops.

### 2d. Event loot (every event pays something)

| Event | Success | Failure |
|---|---|---|
| Trapped chest (Dex DC 13) | 15–60g (avg 37.5) + 50% loot roll (table above) + 15 XP | Trap damage as now, but 25% consolation junk (3–8g) + 5 XP |
| Fountain (Wis DC 10) | Full heal + 30% **Blessed Water** (= Healing Potion) + 10 XP | Nothing bad; 20% find 2–6g in the basin + 5 XP |
| Ancient runes (Int DC 14) | **Real ward**: 5-HP ward next fight + 15 XP | 5 XP ("you learn what not to touch") |

Event XP alone ends the 0-XP-at-1,649m problem: ~1.21 events/1,000m ×
~9 XP avg ≈ **11 XP / 1,000m** even if you never win a fight. Level 2
(100 XP) stays fight-driven (~4 Goblin kills), events just keep the bar moving.

### 2e. Starting kit & shop

- **Start with 1 Healing Potion** (decision below). Sim: one potion lifts
  the screenshot Monk's Goblin win rate 61%→69%, Wolf 19%→31%. Two
  potions: 72% / 37%. That's the single biggest level-1 death-rate lever
  that isn't a combat rebalance.
- Shop additions (gold needs sinks once income rises):
  - Greater Healing Potion — 25g, heals 4d4+4 (avg 14)
  - Whetstone — 40g (same +1 damage, cap +3 shared with drops)
  - Sell button only if Danny wants manual selling (recommendation: no —
    auto-sell junk/dupes keeps the Menu clean)

## 3. Balance math — current vs proposed

Per victory (post-600m mix, before depth multiplier):

| | Current | Proposed |
|---|---|---|
| Gold (avg) | 12.5 | 15.7 (monster table) |
| Junk auto-sell EV | 0 | 2.2 |
| Potion EV (25% × 10g value) | 0 | 2.5 |
| Trinket EV (20% × ~15g) | 0 | 3.0 |
| Whetstone EV (10% × 40g) | 0 | 4.0 |
| Rare EV (5% × ~60g) | 0 | 3.0 |
| **Total EV per fight** | **12.5g** | **≈30g** |

Per 1,000m (theoretical, win everything, ~1,000m depth ×1.2 gold):

| | Current | Proposed |
|---|---|---|
| Fight income | 22.7g | ~57g (1.82 × ~31g w/ depth) |
| Event income | 4.9g | ~12g (chest 0.40 × [0.4×37.5×1.2 + item EV] + fountain coins) |
| **Total** | **≈28g** | **≈69g** |
| Potions affordable | 2.8 | 6.9 (but see sinks below) |
| Potions dropped | 0 | ~0.55 (0.45 fights + 0.10 fountain) |
| XP from events | 0 | ~11 |

Realistic level-1 (win-rate adjusted, Monk sim): fight income roughly
halves in both columns — current ≈14g/1,000m, proposed ≈40g/1,000m —
but proposed also pays on losses-adjacent paths (event XP/coins, pity
potion), so the floor rises more than the ceiling.

**Healing affordability:** at proposed rates a player who spends ~half
their income on healing carries 3+ potions per kilometre of depth —
enough to swift-quaff in every hard fight, which is the intended play
pattern (potions are swift *because* the sims said turn-cost healing
doesn't work; the brake was price, and price stops braking at 69g/km).
The new brakes: Greater Potion at 25g, Whetstone at 40g, equip cap,
+3 damage cap. If playtests show potion-hoarding, raise potion price to
12–15g rather than cutting drops — drops are the fun part.

**Death-rate impact:** starting potion + first-victory potion + 25% drop
rate means the Monk sim's Wolf fight goes 19% → ~31–37% and Goblin
61% → ~69–72% in the first kilometre, before any trinket lands. Event
damage (the thing that actually killed Danny's Monk) is unchanged, but
fountain/chest/runes now refund XP and sometimes healing, so an
events-only run trends toward level 2 instead of toward a -11 HP screenshot.

**Min-maxer notes (optimal play under this table):**
- Trail Boots + Greedy Idol compound: nodes 10% sooner × gold +10% ×
  depth multiplier is the income build; expected ~+32% gold/km at 1,500m.
- Whetstone +3 on a Monk's two Flurry attacks is +6 damage/round —
  worth more than Keen Edge Oil (d6→d8 = +1 avg/attack). Buy whetstones
  before Greater Potions once you hold 2+ potions.
- Fleeing Wolves at level 1 stays correct: 19% win for ~10g + roll EV
  vs 81% death. The table doesn't fix Wolf math; it pays you for the
  Goblins you *can* kill. (Level-1 difficulty is a separate decision.)

## 4. Implementation scope

Files touched (estimate, no code written yet):
- `src/game/registries.ts` — LOOT tables, trinket defs, shop items (~120 lines data)
- `src/game/combat.ts` — `victoryLines()` gold-by-monster + loot roll (~40 lines)
- `src/game/engine.ts` — event payouts/XP/ward (~50 lines)
- `src/game/character.ts` — inventory fields (trinkets[], whetstoneBonus,
  starting potion), derived-stat hooks for AC/skill/XP/gold modifiers (~80 lines)
- `src/ui/app.ts` — Menu inventory rows for trinkets, shop rows (~60 lines)
- `src/smoke.ts` — loot distribution + pity + cap tests (~50 lines)
- Rebuild single-file, re-verify portrait layout. **~half a day** including
  sims; trinket equip-cap UI is the only fiddly part. A no-cap version
  (all passives always on, dupes auto-sell) is ~2 hours.

### Decisions for Danny

1. **Starting potion** — yes/no? (Recommended: yes, biggest cheap death-rate fix.)
2. **Trinket equip cap 3** (swap UI in Menu) vs **no cap, always-on**
   (simpler, power creep bounded by drop rate)? Recommended: no cap for
   alpha, revisit if a build breaks.
3. **Sell mechanic** — auto-sell junk/dupes (recommended) vs manual sell
   button in shop?
4. **Drop rates** — is 25% potion / 5% rare generous enough, or push
   rare to 8% and cut junk to 37%?
5. **Whetstone stacking cap +3** and shop price 40g — right, or should
   weapon upgrades be drop-only so gold stays potion-focused?
6. **Depth multiplier** +10%/500m cap +100% — or steeper (+15%/500m)
   to reward pushing deep?
