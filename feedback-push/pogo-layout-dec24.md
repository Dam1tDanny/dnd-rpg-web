# PoGo LAYOUT pass v2 — Dec 24, 2026

Danny's correction to the morning's PoGo pass: he meant the Pokémon
Go **layout**, not the colors. His words: "The whole screen should
be the player area. Hero information and all that should be in the
menu options. Player portrait in the bottom left. We could even put
the HP bar around it or under. There isn't much on the PoGo screen
until something happens."

The v1 color restyle stays untouched. This pass only moves boxes.
**Local test build only — not pushed to GitHub or itch.**

## Layout decisions

1. **Full-screen player area.** The adventure screen's stage
   (`.adv-stage`) now fills the whole app column edge to edge:
   `#app.adventure-mode` drops its padding and gaps, the 3D viewport
   loses its white frame/border/radius, and the 2D scene banner
   stretches the same way. The only things under the stage are the
   existing footer (Walk/Face button + the one-line prompt pill —
   that's where the prompt already lived, and the Face button is
   itself a "something happened" surface).
2. **Portrait, bottom-left.** A 76px circular portrait floats over
   the world at bottom-left (64px on short screens). The **HP bar is
   a ring around it** — an SVG arc that drains as HP drops and
   shifts green → amber → red — with the numeric HP (`12/12`) in a
   small white pill under the ring, and the class badge chip on the
   ring's lower-right edge, PoGo-buddy style. Tapping the portrait
   opens the character sheet (it *is* the old Hero button, same
   `#sheet-btn` wiring). Event tone flashes (harm shake / benefit
   glow / neutral pulse) were retargeted from the deleted hero bar
   onto the portrait.
3. **One menu button.** A single small round 🎒 button, top-right
   corner — the old Hero/Menu button pair in the panel is gone.
4. **Almost nothing else on screen.** The in-scene controls hint
   moved back to the bottom-right (the portrait owns bottom-left
   now). Encounters, events and the Figure Four trap still take the
   screen with their existing modals when something happens.

## Where the hero info lives now

Everything the deleted hero panel showed is in the **Menu overlay's
new Hero section** (top of the menu, above Inventory), mirrored live
by `updateAdventureBars` while the menu is open:

| Was on the panel | Now |
|---|---|
| Portrait thumb + class chip | Bottom-left portrait (ring + chip) |
| Hero name | Menu Hero row (🗡️ name — species · class) |
| Species · Class · Level | Menu Hero rows + sheet |
| HP bar + numbers | **Ring around the portrait** + pill under it; also Menu Inventory HP row + sheet |
| XP bar + numbers | Menu Hero row (`#menu-xp`) + sheet |
| Gold | Menu Inventory (`#menu-gold`) |
| Potions | Menu Inventory (`#menu-potions`) + shop |
| Distance walked | Distance chip (below) + Menu Hero row (`#menu-dist`) |
| AC | Menu Hero row (`#menu-ac`) |
| Hero button | Tap the portrait; also "🧙 Full hero sheet" button inside the Menu |
| Menu button | The one 🎒 button, top-right |

The character sheet itself is unchanged — it already carried all of
this (plus stats, traits, weapon) via `summaryLines()`.

## Distance / checkpoint decision

**Kept, but shrunk to one small chip.** Reasoning: distance-to-next-
checkpoint is the walk loop's *only* between-events feedback — the
checkpoint toast fires at the moment of crossing, but without a
readout you'd never know you're 10m from the next something, and
walking would feel aimless. Everything else (XP, gold, AC, HP
numbers beyond the portrait) left the always-on HUD; this one stayed
because it *is* the walking game's progress bar.

- **3D:** the scene HUD collapsed from a full top bar (distance
  left, checkpoint + fps right) into a single small centered white
  pill: "Distance: 123 m · Next checkpoint: 200 m". The fps readout
  is gone from the HUD.
- **2D:** the same two numbers as one small pill (`.adv-chip`)
  top-center over the scene art.

## Tests

Baseline before edits and after edits both run:

- `npm run smoke` — ALL GREEN
- `npm run uitest` (domtest) — ALL GREEN. Updated for the new
  layout: asserts the hero panel is absent (2D and 3D), the portrait
  is present with HP ring + numeric HP, the menu carries the hero
  info rows (level/XP/AC/distance) and routes to the full sheet, the
  2D distance chip exists, and level reads from the menu after
  leveling. The gold/potion readers now read through the menu
  (open/read/close), and the 3D distance check reads the HUD values
  fed through `setHudDistance`, which is where the 3D readout lives.
- `npm run eventtest` — ALL GREEN (its `#adv-dist` blocked-walk
  checks now read the 2D chip — same id, new home)
- `npm run combotest` — ALL GREEN, 0 failures (108/108 playthroughs,
  arena untouched). Its adventure assertions were re-pointed from
  `.hero-bar`/`.hero-thumb`/`#adv-hp-text` to the portrait surfaces,
  and it now also fails if a `.hero-bar` ever reappears.

Dead CSS for the removed panel (`.hero-bar`, `.hero-thumb`,
`.stat-chips`, `.sheet-btn-row`, `.hero-btns`) was deleted; the v1
PoGo footer pill-button rules are unchanged.

## Build

`feedback-push/local-test-pogo-layout-dec24.html` — 2,097,291 bytes,
byte-identical to the rebuilt `dnd-rpg-web-alpha.html`.
**Not pushed anywhere.**

## For Danny's phone test

- Open the local file, Begin: the clearing should fill the whole
  screen. Bottom-left is just your portrait with the green ring;
  top-right is the 🎒 button; top-center is the little distance
  pill. Nothing else until something happens.
- Take a hit (event or fight) and watch the ring drain and change
  color; drink a potion from the menu and watch it refill.
- Tap the portrait → sheet. Tap 🎒 → menu: check the Hero section
  at the top has your level/XP/AC/distance, and "Full hero sheet"
  inside it works.
- Check the centered stick still walks cleanly and the portrait
  doesn't sit under your left thumb's resting spot; check the
  bottom-right controls hint doesn't collide with anything.
- Flip to the 2D view: art fills the screen, same portrait, same
  🎒, distance pill top-center.
- Same caveat as v1: the harnesses use a stub scene, so the actual
  WebGL colors on your phone (sky brightness, light on the clearing)
  can't be verified headless. New in v2, also phone-only: whether
  the HP ring reads cleanly over the bright scene at a glance, and
  whether the HP pill under the portrait overlaps the class chip on
  a narrow screen — both are small CSS tweaks if they bother you.

---

# v3 — color revert (Dec 24, 2026, later the same day)

Danny's verdict on v2: **"It all looks good, but I like our original
colors better. The bright ones don't fit the D&D theme as much."**
Layout APPROVED as-is; colors REVERTED. This pass changed paint
only — every v2 box is exactly where v2 put it. **Local test build
only — not pushed to GitHub or itch.**

## Layout kept (unchanged from v2)

Full-screen stage edge to edge; hero panel stays deleted; portrait
bottom-left (76px, 64px on short screens) with the HP ring + numeric
pill + class badge, tap opens the sheet; hero info in the Menu's
Hero section (level/XP/AC/distance + "🧙 Full hero sheet" button);
single 🎒 menu button top-right; top-center distance chip (2D) /
collapsed single-pill scene HUD (3D); centered joystick; footer
with the one-line prompt pill; controls hint bottom-right; event
flashes still land on the portrait. The HP ring still drains
green → amber → red.

## Colors reverted to the original dark theme

Recovered exactly from git HEAD (the pre-Dec-24 code) where the
element existed before v1; the v1 bright block at the end of
`src/style.css` was replaced wholesale with a dark-theme block.

- **Screen backdrop:** the v1 sky gradient (`#8fd4f2 → #c9eefb →
  #d8f3dc`) and slate text override are gone — adventure mode once
  again shows the body's original backdrop,
  `radial-gradient(1200px 800px at 50% -10%, #2a1f3d, var(--bg)
  60%)` over `--bg #14101d`, with parchment text `--text #e8e0d0`.
- **3D scene (explore3d.ts):** background and fog restored to
  `0x1a1428` (was `0x9fd8ef`); hemisphere light restored to
  `(0x8a7bd8, 0x1e2a1c, 0.75)` (was `(0xcfe8ff, 0x3a5f2e, 0.95)`).
  The moonlight directional was never changed by v1.
- **Footer buttons:** the teal pill overrides (`#43d6c5 → #17a398`,
  white secondary) are deleted — the base `.btn` gold gradient
  (`#e8c95a → var(--gold) #d4af37 → var(--gold-dim) #9a7f2a`, dark
  text `#1a1206`) and `.btn.secondary` (card surface, parchment
  text, card border) apply again, at the base radius.
- **Footer backdrop:** back to the base fade
  `linear-gradient(180deg, rgba(20,16,29,0), var(--bg) 22px)`
  (the v2 footer's own padding is kept).
- **Prompt pill:** dark now — `rgba(34,26,48,0.88)` with a
  `var(--card-border)` hairline and `--muted` text (was white
  `rgba(255,255,255,0.88)` with teal-dark text).
- **Bars:** the adventure-mode bar overrides are gone — `.hpbar`
  is the original `#0d0a14` track with card border, HP fill
  `#5da86f → var(--green)`, XP/progress fill back to
  `var(--gold-dim) → var(--gold)` (v1 had made it amber
  `#f6c453 → #f39c3d`), labels back to `--muted` / `--text`.
- **3D viewport / 2D banner:** the v1 white frame is gone; v2's
  full-bleed (no border/radius/shadow) is kept, over the base
  `background: #1a1428` / `var(--bg2)`.
- **Toast:** original dark card restored — `rgba(34,26,48,0.94)`,
  `1px solid var(--card-border)`, `--radius`, gold `<b>`, red
  danger border, original heavy shadow. Position keeps the v1/v2
  lift (`bottom: 196px`, above the centered stick; short screens
  `top: 46px`).

## New v2 elements, painted dark

- **Portrait:** deep translucent backing `rgba(20,16,29,0.55)`,
  drop shadow black; ring track `rgba(13,10,20,0.55)` with a gold
  hairline stroke `rgba(212,175,55,0.4)`; emoji fallback on
  `--bg2` with gold glyph (was white).
- **HP pill:** `rgba(34,26,48,0.95)` + card-border hairline,
  `--text` numbers (was white/teal).
- **🎒 menu button:** `rgba(34,26,48,0.92)` with a gold hairline
  `rgba(212,175,55,0.55)` (was white with pale-blue border).
- **Distance chip (2D):** `rgba(34,26,48,0.9)` + card border,
  `--muted` text, **gold** numbers (was white/teal).
- **3D HUD pill:** `rgba(34,26,48,0.88)` + card border; distance
  back in Georgia **gold** (the original HUD face), checkpoint
  `--muted`, original dark text shadows.
- **Joystick:** original colors at the v1/v2 centered 136px size —
  ring `rgba(34,26,48,0.45)` with `rgba(212,175,55,0.45)` hairline
  and inset black shadow; knob `rgba(58,47,77,0.9)` with
  `rgba(212,175,55,0.75)` rim; label `--muted` (was frosted white).
- **Controls hint:** plain `--muted` text with the original
  `0 1px 6px rgba(0,0,0,0.9)` shadow, bottom-right (the v1 white
  pill is gone).

## Tests

No test changes were needed — no harness asserted the bright
colors, and all v2 layout assertions stand as written.

- `npm run smoke` — ALL GREEN
- `npm run uitest` (domtest) — ALL GREEN
- `npm run eventtest` — ALL GREEN
- `npm run combotest` — ALL GREEN, 0 failures (108/108
  playthroughs, arena untouched)

## Build

`feedback-push/local-test-layout-dark-dec24.html` — 2,095,609
bytes, byte-identical to the rebuilt `dnd-rpg-web-alpha.html`.
Verified the bundle contains no `9fd8ef` (the v1 sky) anywhere.
**Not pushed anywhere.**

## For Danny's phone test

- Same checklist as v2 (ring drain on a hit, potion refill, tap
  portrait → sheet, 🎒 → Hero section, stick feel, 2D flip) — just
  in the dark palette now.
- Same WebGL caveat as v1/v2: harnesses use a stub scene, so how
  the restored dark sky/lighting actually renders on the phone
  can't be verified headless. The v2 phone-only questions stand,
  reworded for the dark scene: does the HP ring (and its gold
  hairline track) read cleanly over the dark clearing at a glance,
  and does the HP pill crowd the class chip on a narrow screen?

## v3 push — Dec 24, 2026 evening (PST)

Danny phone-tested local-test-layout-dark-dec24.html and said "Push the build."

- Build: 2,095,609 bytes, sha256 `0f0c5c1f5d19b02d9c7ae1a8b69efc47cd99b127dca4fcee12768ba4cc2441bc`. Verified before pushing: `dnd-rpg-web-alpha.html` byte-identical to the phone-tested `feedback-push/local-test-layout-dark-dec24.html` (size + sha256 match).
- Local commit: `12687a7` — "PoGo-style layout: full-screen explore, portrait + HP ring bottom-left, hero info in menu, centered joystick — original dark colors kept (Danny phone test Dec 24)".
- GitHub: pushed via gh_push.py, remote commit `117b903ee3d2`. Verified: raw file fetched back from github.com/Dam1tDanny/dnd-rpg-web main — 2,095,609 bytes, sha256 identical to the tested build. ✅ LIVE
- itch.io: `itch-upload.zip` rebuilt — contains `index.html` at 2,095,609 bytes, sha256 identical to the tested build. The upload itself requires the live-browser step (itch edit id 5175075, saved vault login) and was handed to the parent agent to complete; as of this note the itch page still serves the Dec 23 arena build.
