# PoGo UI pass — Dec 24, 2026

Danny's asks (from his Pokémon Go screenshot + current build shot):
lose the narrative text box, center the movement joystick until real
walking/GPS tracking lands, keep the simple one-line prompt at the
bottom, and restyle the walk/home screen toward Pokémon Go — bright,
clean, friendly. No maps/GPS in this pass. **Local test build only —
not pushed to GitHub or itch.**

## What changed

1. **Text box removed.** The journal card under the hero panel is gone
   from the adventure screen (both 3D and 2D views) — markup and the
   journal mount removed from `showAdventure` in `src/ui/app.ts`. The
   journal still records lines behind the scenes and combat still
   re-attaches it as its ticker log, so combat readability is
   untouched. Events and the Figure Four trap already present as
   blocking modals, so nothing on the walk screen needed the box.
   One side effect to know: the "3D view unavailable on this device"
   note used to appear in that box on the 2D fallback — it now only
   records silently; the 2D view itself is self-evident.
2. **Joystick centered.** `.explore-joy` moved from bottom-left to
   bottom-center of the 3D viewport (`left: 50%` + translate), sized
   up 124→136px with a 60px knob, frosted-white ring/knob so it reads
   as a mobile-game stick. The pointer fallback zone in
   `explore3d.ts` (used before first layout) moved from the
   bottom-left corner to bottom-center to match, and the on-screen
   hint copy now says "Thumb on the stick to walk". Short-screen
   (landscape) variant keeps it centered at 112px.
3. **Bottom prompt kept.** The footer one-liner ("🚶 Walk the
   clearing — something finds you…" / "Each tap covers ground…")
   stays as the only text prompt, now styled as a small white pill
   so it reads over the light backdrop.
4. **PoGo restyle — adventure screen only** (new scoped block at the
   end of `src/style.css`, everything under `#app.adventure-mode`
   or `.explore3d`):
   - Screen backdrop: light sky gradient (sky blue → pale green).
   - Hero panel: white rounded card (20px radius), soft shadow,
     dark slate text, sans-serif hero name, pill HP/XP bars
     (XP bar now warm amber).
   - Buttons in the hero bar + footer: PoGo pills — teal gradient
     primary, white with teal text secondary.
   - 3D viewport: white 2px frame, 20px radius, soft shadow.
   - HUD: "Distance" and "Next checkpoint" are now white pill chips
     with dark text (was gold serif text over the scene).
   - Toast: white pill, dark text (was a dark card); moved up to
     clear the centered stick.
   - Controls hint: moved to the bottom-left corner (the stick owns
     the center) as a white pill.
   - 3D scene itself: sky/fog changed from dark void `#1a1428` to
     daytime sky blue `#9fd8ef`, hemisphere light warmed/brightened
     — the clearing now sits under a blue sky instead of night.
   - 2D fallback: scene art flexes to fill the space the text box
     left, so there's no dead gap above the footer.

## What was NOT restyled

- Character creation, combat (incl. the Dec 23 12×12 arena), the
  Hero sheet and Menu/shop overlays, event + trap modals: all keep
  the dark-fantasy look. The adventure button overrides are scoped
  to the hero bar + footer specifically so overlays opening over the
  walk screen don't inherit the pills.
- No gameplay, balance, or logic changes. No maps/GPS code.

## Tests

Baseline before edits and after edits both run:

- `npm run smoke` — ALL GREEN
- `npm run uitest` (domtest) — ALL GREEN. Updated for the new layout:
  asserts the text box is absent from adventure (2D and 3D), the old
  "Your adventure begins" line no longer renders, and the bottom
  one-line prompt is present in both modes. Two older checks were
  re-pointed at the surface that replaced the journal: the breath
  weapon line is now captured while the combat ticker is still on
  screen (it used to be read back on the adventure screen via the
  carried-over journal), and the Figure Four opening is asserted on
  the trap card's own description instead of the journal-only line.
- `npm run eventtest` — ALL GREEN
- `npm run combotest` — ALL GREEN, 0 failures (108/108 playthroughs,
  arena-expansion block included — arena untouched)

## Build

`feedback-push/local-test-pogo-ui-dec24.html` — 2,094,814 bytes,
byte-identical to the rebuilt `dnd-rpg-web-alpha.html`.
**Not pushed anywhere.**

## For Danny's phone test

- Open the local file, Begin: the walk screen should be bright —
  sky gradient, white hero card, teal pill buttons.
- The stick sits dead-center at the bottom of the clearing. Check
  your thumb lands on it naturally and the hero walks in every
  direction; drag elsewhere still orbits the camera.
- Check the white Distance / checkpoint pills at the top are
  readable against the sky, and that a checkpoint or monster toast
  (white pill) doesn't collide with the stick.
- Flip to the 2D view: art should fill the screen with no empty
  band where the text box used to be.
- One thing I can't verify headless: the actual WebGL scene colors
  on your phone (sky brightness, light on the clearing) — the
  harnesses use a stub scene. If the daylight looks washed out or
  too blue, that's a two-number tweak (sky color / light intensity).
