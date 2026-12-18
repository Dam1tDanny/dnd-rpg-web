# Grid-free combat movement — Dec 18, 2026

Danny: "I would like to lose the grid map at some point" → "Go for it."
Combat movement now happens in the 3D arena. The battle-map overlay,
its toggle button, and `src/ui/gridmap.ts` are deleted.

## How it plays

- Wheel **Move** (or the fallback bar's 👟 Move) enters move mode:
  a gold move-radius ring + faint disc appear around the hero in the
  arena, and the monster's melee reach ring brightens (green when the
  hero currently stands in melee range, ember red when not).
- Tap a spot on the arena ground → raycast to the ground plane → the
  hero **glides** there with a walk bob. When the glide lands, the
  radial wheel reopens — Danny's move-then-attack flow.
- Tapping the hero (or ✕ Done) cancels move mode. A melee hero who
  opens a fight out of range drops straight into move mode.
- The monster's turn animates the same way: after `monsterAttack()`
  the App re-syncs positions and the monster glides toward the hero.
- No-WebGL fallback (painted art stage): Move shows a step pad
  (Toward foe / Left / Right / Back away), each striding up to a full
  move in that direction. Same rules, no taps to raycast.

## How position mapping preserves the mechanics

Nothing in `game/` changed except comments. Positions still live on
the hidden 8×8 cell model (`game/grid.ts`, `BattleGrid`):

- `gridToWorld(cell)` in `ui/combat3d.ts`: x = (gx−3.5)·0.62 +
  (gy−3.5)·0.30, z = (gy−3.5)·0.58. The shear keeps the RAID diagonal
  staging (hero lower-right foreground, monster upper-left) — with a
  plain grid layout both tokens share the camera axis at fight start
  and the hero's back hides the monster.
- `worldToGrid(x, z)` inverts it exactly: gy from z first, then gx
  from x with the shear removed, both rounded and clamped. A ground
  tap therefore lands on one definite cell, and `Combat.movePlayer`
  validates it with the unchanged rules (≤3 cells Chebyshev, not the
  monster's cell, one reposition per round, refreshed on the monster's
  turn).
- Everything downstream reads cells exactly as before: melee
  adjacency (Chebyshev ≤ 1), ranged weapons/abilities striking from
  anywhere, breath-weapon adjacency, the monster's 4-cell chase,
  kiting/Wait, flee. The 300-fight sims and smoke checks are untouched
  and green.
- The move ring is a *visual guide* (radius 2.6 world units): because
  the sheared layout makes cell steps anisotropic (0.65–1.09 units),
  no circle is exactly the 3-cell Chebyshev square. Taps quantize to
  cells, so a tap near the ring's edge can be refused — the journal
  says "Can't get there — stay inside the gold ring" and move mode
  stays up. The reach ring (radius 1.12) does cover every neighbor
  cell center, so its green/red state is exact: it is painted from
  `grid.adjacent()` on every position sync.

## Known limits

- Glide + lunge can overlap visually if the monster attacks mid-glide
  (turn flow makes this rare; the lunge wins the frame, then the
  glide's target is already the base position).
- Arena created per fight at the grid start cells; exploration-spot
  continuity (fighting exactly where you stood in the clearing) is
  still future work, as in v3.
