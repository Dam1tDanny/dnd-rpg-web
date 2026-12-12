# Art Pass — Preview Set (Dec 12, 2026)

Style: painterly dark fantasy, deep violet / near-black shadows, warm gold rim
light — chosen to match the existing UI palette (`--bg #14101d`, `--gold
#d4af37` in `src/style.css`). No text baked into any piece. Generated as four
images (hero + three grids) so the palette/rendering stays consistent, then
sliced into individual assets. Raw generations are in `raw/`; sliced assets in
`assets/`. Nothing is wired into the game yet — this set is for Danny's
style approval first.

## Assets and where each would go

| Asset | Size | Goes where |
|---|---|---|
| `hero-title.webp` (800×1600) | 151 KB | Creation screen header / title art; also itch.io cover candidate |
| `loc-forest-trail.webp` (768²) | 61 KB | Adventure (walk) screen backdrop, early distance |
| `loc-deep-forest.webp` (768²) | 39 KB | Adventure screen backdrop past 600m (owlbear depth) — needs a depth check in `app.ts` to swap |
| `loc-dragon-fountain.webp` (768²) | 66 KB | `mysterious_fountain` event illustration in journal/adventure screen |
| `loc-ancient-runes.webp` (768²) | 50 KB | `ancient_runes` event illustration |
| `class-*.webp` ×12 (437²) | 15–26 KB each, 258 KB total | Creation screen class picker + hero profile / combat player portrait. One per class in `CLASS_REGISTRY`, species-flavored (half-orc barbarian, elf rogue/ranger, dwarf cleric, tiefling warlock, halfling bard, dragonborn sorcerer) |
| `monster-goblin-scout.webp` (640²) | 56 KB | Combat screen enemy portrait |
| `monster-dire-wolf.webp` (640²) | 46 KB | Combat screen enemy portrait |
| `monster-owlbear.webp` (640²) | 51 KB | Combat screen enemy portrait |
| `event-trapped-chest.webp` (640²) | 59 KB | `trapped_chest` event illustration |

**Total: 21 assets, 836 KB WebP.**

Notes on coverage:
- The game currently has exactly **3 monsters** and **1 biome** (Forest) in
  `src/game/registries.ts`, so the monster set is the full roster, not a
  sample. The 4th grid cell went to the trapped-chest event instead of
  inventing a non-game monster.
- No species portraits (9 species) — class portraits carry the creation
  screen; species art is a possible second pass if Danny wants it.
- Owlbear came out with spread wings. Classic owlbears have vestigial/no
  wings; it reads instantly as an owlbear, but flagging it as the one
  lore nit if Danny wants a regen.

## Integration (when approved)

- **Format:** WebP, quality 82 — fine on Danny's S21 and all modern browsers.
- **Code changes:** small. Add an `src/assets/` folder (or import from
  `art-pass/assets/`), a name→image map keyed by class/monster/event id, and
  `<img>` slots in `src/ui/app.ts` (creation header + class cards, adventure
  backdrop, combat portraits) plus a few CSS rules in `src/style.css`.
  Game logic (`src/game/`) untouched.
- **Single-file build impact — the one real trade-off:** the current
  `dnd-rpg-web-alpha.html` is 55 KB. `vite.singlefile.config.ts` inlines
  assets as base64, so importing the full set grows it to roughly **1.15 MB**
  (836 KB × ~1.33 base64 overhead). Still fine for itch.io and Spck preview,
  but no longer a featherweight file. Options if that matters: (a) accept
  ~1.15 MB; (b) trim to a subset for single-file (hero + trail + 3 monsters
  + class portraits ≈ 520 KB → ~700 KB file); (c) host images separately for
  the itch build and inline only for Spck. Recommendation: (a) — 1.15 MB is
  nothing on a phone, and one build path stays simple.
- **Regen path:** style block is recorded in the generation prompts; new
  pieces (species, new biomes/monsters) can match by reusing it.
