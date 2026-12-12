# Thornwood Clearing — 3D Exploration Prototype

Proof of concept only. Nothing here is wired into the main game build.

## Open it on the phone

Open **`index.html`** — it's fully self-contained (Three.js engine baked in,
~624 KB), so it works from Files / Spck / itch with no internet.

`source.html` is the editable version (31 KB) but loads Three.js from a CDN,
so it needs internet. After editing `source.html`, rebuild the self-contained
file with:

```bash
python3 build.py
```

## Controls

- **Left thumb** on the gold joystick ring: walk (push farther = faster)
- **Drag anywhere else**: orbit the camera
- Desktop: WASD / arrow keys also work

## What's in the clearing

Dusk forest clearing at a village edge, in the game's dark-purple-and-gold
palette: a cottage with lit windows, a campfire with a robed minstrel NPC
("?" marker — walk up for dialogue toast), standing stones with a pulsing
gold **encounter ring** ("!" marker — step in and it rolls on the game's real
Forest table: Goblin Scout / Dire Wolf / Owlbear, with the Owlbear still
depth-gated at 600 m), signpost with lantern, fireflies, ~220 instanced pine
trees as the thornwood wall.

The HUD distance counter and 100 m checkpoints mirror the main game's
walk/checkpoint loop, so you can feel how the existing systems would hook in.
An FPS counter sits top-right — if it ever dips under 28 for the first few
seconds, the prototype automatically drops resolution and shadows.

## Engine trade-off

- **Inlined (index.html, 624 KB):** works offline, one file like the current
  alpha distribution. Downside: ~11x the current alpha's 55 KB, and every
  rebuild carries the engine.
- **CDN (source.html, 31 KB):** tiny file, but dead without internet and
  dependent on cdnjs staying up.

Three.js is pinned to r149 (last line with a plain script-tag build; newer
versions are ES-modules-only, which complicates single-file distribution).
