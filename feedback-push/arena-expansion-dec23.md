# Arena expansion — room to kite — Dec 23, 2026

**Danny's playtest (screenshot, vs Goblin Scout):** playing a ranged
hero at 4/6 HP — "can't move far enough to get away with a ranged
attack. I won the battle but still, we might need more room to move
than just the 'dirt' circle."

## Why he was right (the mechanics, not just the visuals)

Movement was never clamped by the dirt mesh — it runs on the hidden
position model in `src/game/grid.ts`, and the numbers made kiting
impossible once a monster reached him:

- Board 8×8, hero stride **3** cells/round, monster rush **4** cells/turn.
- From adjacency (distance 1) the best a ranged hero could open was
  1 + 3 = **4** — and the monster's 4-cell rush put it right back in
  melee and swinging, every single round. A ranged hero who got
  engaged could never buy a free shot.

## What changed

- **Board 8×8 → 12×12** (`GRID_W`/`GRID_H` in `src/game/grid.ts`) —
  144 cells, 2.25× the area. Fight now opens at distance **9**
  (hero (5,10), monster (5,1)) instead of 6.
- **Hero stride 3 → 5** (`PLAYER_MOVE`); monster rush stays **4**
  (`MONSTER_MOVE`) and uses the same expanded board. From adjacency a
  hero now opens **6** squares; the monster's whole turn closes 4 and
  ends **2 squares out — no attack**. Kiting is real: shoot, stride,
  shoot. Running forever still fails — the greedy-runner sim is caught
  in the corners after 5 turns.
- **Move ring** (`MOVE_RADIUS_WORLD` in `src/ui/combat3d.ts`) 2.6 →
  **4.3** world units to match the 5-cell stride.
- **Ground dressing:** dirt patch grew only modestly (radius 4.6 →
  5.0, inner 3.1 → 3.6) — deliberately smaller than the new board, so
  the far corners and edges of the movement area spill out **onto the
  grass**, as asked. Grass tufts/mushrooms/rocks pushed outward so
  they don't sprout from the dirt.
- **Camera:** `fitCombatCamera` solver cap 30 → 45 so both combatants
  plus the bigger move ring fit on tall portrait screens even at
  opposite ends of the board; fog pushed back (20–55 → 26–75) so the
  pulled-back framing stays readable. No scene redesign.

## Tests

- `npm run smoke` — ALL GREEN. New checks: fight opens at distance 9;
  **break-contact kite** (engaged hero strides away → distance 6 →
  monster's full rush ends at distance 2, no melee); runner still
  caught after 5 turns. Win rates moved the intended way (Wizard vs
  Goblin 64% — free shots while the goblin crosses the bigger board;
  all threshold checks still pass).
- `npm run eventtest` — ALL GREEN.
- `npm run uitest` — ALL GREEN, 173 PASS. Two seeded-stream fixes in
  the 3D section (RNG reshuffled by the new fight geometry): the walk
  loops now dismiss event/trap modals between chunks like a player
  would (a modal starved the second loop of triggers), and the
  second-fight flee accepts the "died fleeing → retry" ending
  (combotest already treated died-fleeing as legitimate) with the
  scene-dispose check adjusted for the fresh run.
- `npm run combotest` — ALL GREEN, 0 failures: 108/108 UI
  playthroughs, logic matrix clean, 150 camera fits asserted on the
  new board (fight start / adjacent / far corners / swapped / mid-field
  × 3 monsters × 5 aspects × move on/off), plus a new
  **arena-expansion** block pinning board size, stride vs rush, the
  break-contact kite, world↔grid round-trip on all corners, and the
  12.0-unit corner-to-corner span. Sparring positions in smoke/
  combotest moved from (3,1) to (5,2) to stay next to the monster's
  new start cell.

## Build

Local test build only — NOT pushed to GitHub or itch:
`feedback-push/local-test-arena-dec23.html` (2,091,272 bytes, same as
the rebuilt `dnd-rpg-web-alpha.html`).

## Verify fast on the phone

Open the local test file, Begin, walk into a fight with a ranged class
(Wizard/Ranger/Warlock/Sorcerer). Let the monster reach you, then tap
Move and tap the far side of the clearing: you land out on the grass,
past the dirt — and on the monster's turn it rushes but stops short,
no attack. Shoot, stride again, repeat. Melee classes: same bigger
room, 5-cell stride closes the 9-cell opening in two moves.
