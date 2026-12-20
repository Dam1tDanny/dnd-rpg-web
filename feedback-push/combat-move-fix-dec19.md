# Combat fix round 2 — camera framing + tap-to-move — Dec 19, 2026

**Danny's playtest video (vs Goblin):** the hero stands at the right edge of
the arena, partly cut off, the monster center-left; in Move mode he taps the
ground repeatedly and the hero does not move. His words: "we need to zoom out
from the character a little more" and "You can't see my finger trying to tap
to move close enough but you will see I can't move." The video also shows a
"can't get there" journal line and the gold move ring mostly off-screen.

## Diagnosed causes of the no-move (three, compounding)

1. **Out-of-range taps were rejected outright.** A ground tap quantized to a
   cell, and `Combat.movePlayer` refused anything beyond the 3-cell move
   (Chebyshev) or on the monster's cell — the only feedback was a journal
   line ("Can't get there — stay inside the gold ring"). Fights open 6 cells
   apart, so the natural tap — on/near the goblin — was always illegal, and
   at the old framing most of the gold ring was off-screen anyway.
2. **The invisible hero hit-cylinder ate ground taps.** The tap raycast
   tested the hero's fat hit cylinder (radius 1.05, height 3.0) BEFORE the
   ground plane. At the close camera, that cylinder covered much of the
   ground near the hero in screen space, so taps there fired `onHeroTap` —
   which in move mode **exits move mode**. Tap near your own feet to step
   forward → move mode silently cancels → hero "can't move".
3. **The hint pill swallowed taps.** `#hero-hint` ("👟 Tap the ground to
   move") is a real `<button>` centered over the lower arena (z-index 8);
   taps on it never reached the canvas. (Audit of the rest: `.float-label`,
   `.roll-pop`, `.dmg-pop` were already `pointer-events: none`; the wheel
   and sheet buttons are deliberate controls and stay live.)

## Fixes

- **Clamped movement** (`src/ui/app.ts` `onArenaGroundTap` +
  `pickClampedDestination` in `src/ui/combat3d.ts`): in move mode a ground
  tap ALWAYS does something visible. Legal cell → move there. Beyond range
  or the monster's cell → the hero walks to the legal destination whose
  world position is closest to the tap (as far as allowed TOWARD it) and
  the journal says "Too far for one move — walked as close as you could."
  Tapping the hero's own cell cancels move mode, like tapping the hero.
  Move already spent → red marker + journal line, no silent nothing.
- **Destination markers** (`arena.tapMarker`): gold ring+dot at an exact
  destination, amber at the clamped destination plus a smaller red marker
  on the raw tap point, red alone for a denied tap. Pulse + fade ~1.1s.
- **Reach feedback unchanged and re-verified**: the monster's reach ring is
  still painted from `grid.adjacent()` on every position sync; the
  combotest App-level check asserts the last sync's `inMelee` matches
  `grid.adjacent()` after a clamped move.
- **Raycast order fixed** (`combat3d.ts` `onPointerDown`): in move mode the
  ground plane is tested first — a tap landing more than 0.6 world units
  from the hero's base is a move order, full stop; only a tap at his feet
  counts as a hero tap. The hit cylinder also shrank 1.05 → 0.72 radius.
- **Pointer-events**: `.arena-wrap.move-active .hero-hint` is now
  `pointer-events: none` (class toggled by enter/exitMoveMode) — in move
  mode the pill is an instruction, not a button.
- **Fitted camera** (`fitCombatCamera` in `src/ui/combat3d.ts`, pure math,
  no three.js): the fixed camera (0.05, 3.15, 6.5, fov 55) is gone. Every
  frame a solver finds the closest camera position along the established
  view direction at which BOTH combatants' models, both ground rings, the
  monster's reach ring, and the floating-label anchor points fit with
  margin (hard points |ndcX| ≤ 0.84, ndcY ∈ [−0.90, 0.88]; label anchors
  |ndcX| ≤ 0.94, ndcY ≤ 0.96) — and while move mode is up, the hero's
  whole 2.6-unit move ring must fit too. The arena lerps toward the fitted
  pose (snap on resize), so framing holds at fight start and after every
  glide. Solved distances at fight start (hero (3,6) vs monster (3,0)):
  aspect 1.0 → 6.39 (7.62 in move mode); aspect 0.85 → 6.68 (8.32);
  aspect 0.62 → 8.70 (10.84); aspect 0.5 → 10.37 (13.51) — vs the old
  fixed ~7.27 offset at every aspect, which is exactly why portrait
  phones cropped the hero.

## Tests

- `npm run smoke` — ALL GREEN (event-modal checks included; untouched).
- `npm run eventtest` — ALL GREEN (today's event-modal work intact).
- `npm run uitest` (domtest) — 161 PASS, 0 FAIL (160 before + new check:
  an exact in-range tap drops a gold destination marker; the fake arena
  gained the `tapMarker` handle method).
- `npm run combotest` — ALL GREEN, 0 failures, including new **layer 4**:
  - Framing: 150 fits asserted (3 monsters × 5 position scenarios ×
    5 aspects × move on/off) — every hard point and label anchor inside
    the margins above; portrait fight-start distance > 9 (zoomed out);
    move mode always pulls the camera farther back than plain staging.
  - Clamp picker: tap on the monster from (3,6) picks (2,3) — the
    world-closest legal cell; far off-board tap picks the argmin cell;
    empty destination list returns null.
  - Real-App playthrough (fake arena): Human Fighter walks into a fight,
    move mode auto-engages with `.move-active` on the wrap, a tap ON the
    monster's world position moves the hero (position changed, world
    distance to the monster decreased), records an amber clamped marker
    exactly at the hero's destination + a red raw-tap marker, prints the
    "walked as close as you could" journal line, and the reach-ring
    `inMelee` sync still matches `grid.adjacent()` afterwards.

## Build

`dnd-rpg-web-alpha.html` rebuilt locally: 2,079,863 bytes (was 2,075,443).
NOT pushed to GitHub/itch — awaiting Danny's phone test, per his rule.

## Verify fast on the phone

Open the local test file, Begin, walk into a fight. The camera now opens
wider — both fighters, both rings and both labels in frame. Tap your hero
→ Move: the whole gold ring is on screen. Tap the goblin itself (or
anywhere past the ring): the hero walks as far toward it as one move
allows, an amber marker lands where he's headed, a red one marks your
tap, and the wheel comes back when he arrives — attack from there.
