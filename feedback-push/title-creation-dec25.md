# Front door + character creation rework — Dec 25, 2026

**Status: LOCAL TEST BUILD ONLY — not pushed to GitHub or itch.**
Local test file: `feedback-push/local-test-title-creation-dec25.html`
(byte-identical to the rebuilt `dnd-rpg-web-alpha.html`, 2,103,471 bytes,
sha256 `babeef31bda155902d0b8b6013addc1a18cd82566ada7bfc2277a7dcdae59915`).

Why: Danny's Christmas-morning feedback on the live build — *"I would
like to be able to see the race and class better during character
creation. Maybe at launch it shows a loading screen then a new game/
continue screen. That way the first screen isn't so crowded."* The old
creation screen stacked banner + name + two horizontally scrolling
ribbons + preview on one page, with labels clipped over the portraits
and preview text overlapping on selection changes.

## What changed

Entry flow only. Explore / combat / shop / trap / arena behavior and
balance are untouched.

1. **Boot flow** (`src/ui/app.ts`, `src/style.css`)
   - Launch shows a short loading screen: dark theme, 🐲 mark, gold
     title, animated loading bar, "Entering the Thornwood Clearing…".
     It advances when ~950 ms have passed or on tap — no fake wait.
   - Then a **title screen**: hero banner art with the title overlaid,
     and exactly two actions — **New Game** and **Continue**. Nothing
     else competes.
2. **Stepped creation** (New Game): one decision per screen, sticky
   footer on every step.
   - **Step 1 — Species:** hero name field + all 9 species as a grid
     of square, uncropped portrait tiles (3-across portrait, 4-across
     landscape), species name and a short trait line **under** each
     portrait — never overlaid on the art. Grid scrolls internally.
   - **Step 2 — Class:** same treatment for all 12 classes — portrait,
     class name, and a weapon · stat focus line under each tile.
   - **Step 3 — Review:** the preview card at readable size — species
     portrait with class badge chip, hero name, species · class,
     HP bar, AC, weapon, species trait, class feature — and the
     **Begin Adventure** button.
   - Footer is always visible: **← Title / Back** and **Next** on
     steps 1–2, **Back** and **Begin** on Review. Selected tile gets a
     gold ring + glow. Name and both picks survive Back/Next trips.
   - Original dark D&D palette throughout; no bright colors imported.

## Save / Continue scope

Save key `dnd-rpg-save-v1` in `localStorage`, one snapshot, versioned
and validated on read (species/class must exist in the registries,
numbers must be finite, HP > 0; a corrupt or stale save is discarded
and treated as "no save"). All storage access is failure-tolerant —
if storage is unavailable the game still runs, Continue just stays
disabled.

**Written when state settles:** on Begin, on 2D walks and distance
milestones (including checkpoint crossings), after combat ends
(victory or flee), and after event/trap cards are dismissed. Starting
a new hero overwrites the old save. **On hero death the save is
cleared** (both death paths), so Continue can never resurrect a dead
hero; the death screen's Create a New Hero is the way back.

**Restored by Continue:** name, species, class, level, XP, HP/max HP,
AC, gold, potions, weapon + damage dice, full stat block,
Relentless Endurance used-flag, and total distance (checkpoint
progress rides on distance). The derived class features are restored
too — e.g. a saved level-3 Paladin keeps AC 18 and a level-3 Monk
keeps the 1d6 die — because AC/weapon/dice are snapshotted, not
recomputed from level 1.

**Not restored (model limits, accepted in the brief):** exact 3D
position in the clearing, any monster/event/trap that was pending,
and the encounter pacing counters. Continue spawns the hero fresh in
the clearing at the saved distance, with a "Welcome back" journal
line. The title screen names the saved hero before you commit:
*"Pippin — Elf Wizard · Lv 1 · 👟 0 m"*. With no save, Continue is
disabled with a "No saved hero yet" note.

## Screenshot QA (headless Chromium, CDP-driven taps)

Rendered the real built file at 390×780 portrait and 780×360
landscape, DPR 2: loading, title, species, class, review — plus a
portrait title-with-save frame after a Begin + relaunch. Every frame
inspected by eye. Two defects were found, fixed, and re-rendered:

1. **Begin showed on every creation step** (and Next on Review). The
   step logic toggles the buttons' `hidden` attribute, but `.btn`
   sets `display: block`, which overrides the UA's `[hidden]`
   handling. Fix: a global `[hidden] { display: none !important; }`
   rule in `style.css`, plus new harness assertions pinning the
   footer flags per step.
2. **Landscape title + species labels.** A legacy short-height rule
   shrank the banner art to a sliver; on the title screen the
   overlaid H1 sat at top:−8px, clipped above the viewport. Fix: the
   title banner gets 128px in short-height screens. On the species
   step, the name card pushed every tile label below the scroll fold;
   short-height compaction (slimmer name card, chrome and footer)
   plus face-biased 58px tile-art bands now show a complete first
   row — names and full two-line trait lines — in 360px of height.

Final frames verified clean in both orientations: primary buttons
fully inside the viewport on every screen, several labeled tiles
visible at once (portrait species: 6 full tiles + a peeking row;
portrait class: 9 full + peeking row; landscape: a full labeled row
of 4 + peeking row), no label clipped or overlapping art, nothing
scrolled off the top, review card text fully separated.

## Harness results (final tree)

- `npm run smoke` — **ALL GREEN**
- `npm run eventtest` — **ALL GREEN** (boot navigation added)
- `npm run uitest` — **ALL GREEN**, 215 checks, including new
  coverage: loading renders first, title follows, Continue disabled
  with no save, steps navigate and preserve picks, footer button
  discipline per step, save written on Begin, walked distance tracked
  in the save, fresh-launch Continue restores name/species/class/HP/
  distance, the restored hero can die, and **death clears the save**.
  (The harness now mirrors the browser's bare-global `localStorage`,
  which the App uses; without it every storage call silently no-ops
  under Node.)
- `npm run combotest` — **ALL GREEN, 0 failures, 108/108
  species×class combos** (creation navigation in the UI layer now
  drives loading → title → steps like a player).

## Named gaps

- Continue restores the hero and distance, not the exact clearing
  position or a pending encounter (see scope above) — deliberate.
- The save is a single slot on the device's localStorage for the
  page's origin; clearing browser/site data deletes it. On itch the
  game runs in an iframe — worth a 10-second check on Danny's phone
  that the save survives an itch page reload before this ships.
- Screenshot QA ran in headless Chromium at phone sizes, not on the
  S21 FE itself; the local test file is the phone check.

## Push — Fri Dec 25, 2026, 08:10 AM PST

Danny phone-tested the local build and said "that build is perfect," then authorized: "Push it to both."

- Build shipped: `dnd-rpg-web-alpha.html`, 2,103,471 bytes, sha256 `babeef31bda155902d0b8b6013addc1a18cd82566ada7bfc2277a7dcdae59915` — verified byte-identical to the phone-tested `feedback-push/local-test-title-creation-dec25.html` before pushing. No game code changed.
- Local commit: `fb5727e` — "Title screen + stepped creation + save/Continue…"
- GitHub: pushed via `gh_push.py`, remote commit `f7f1dbf07fa2` on Dam1tDanny/dnd-rpg-web (main). Verified by fetching the raw `dnd-rpg-web-alpha.html` back from GitHub main: 2,103,471 bytes, sha256 identical to the tested build. ✅ LIVE.
- itch.io: `~/workspace/dnd-rpg-web/itch-upload.zip` rebuilt containing the new build as `index.html`; verified by reading the zip entry back — 2,103,471 bytes, sha256 identical. Zip staged; the upload itself is done as a separate browser step (project edit id 5175075), so itch still serves the Dec 24 layout build until that step runs.
