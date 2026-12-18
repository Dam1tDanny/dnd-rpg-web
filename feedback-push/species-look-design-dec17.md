# Species-first character look — design (Dec 17, 2026)

Danny's direction: "race should dictate how the character looks more than
the class, and in the meadow everyone looks like a wizard." (A Meshy ad
got him thinking about generated 3D assets.) Design only — no code yet.
Priority order he set: combat text (done Dec 17 night), loot (decisions
pending), then assets.

## Where we are now (grounded in code)

- **Portraits are 100% class.** `src/ui/art.ts` has `CLASS_ART` — 12 class
  portraits from the Dec 12 art pass — and every screen keys off class:
  creation preview, hero bar, sheet, combat header (`app.ts` lines 211,
  301, 369, 682, 802). Species (9 in `SPECIES_REGISTRY`: Human, Elf,
  Dwarf, Halfling, Dragonborn, Tiefling, Gnome, Half-Orc, Aasimar) has
  zero visual presence. A Dragonborn Monk shows a human monk; Danny's
  screenshot proved it.
- **3D avatar is one hardcoded wizard.** `explore3d.ts` builds the player
  from primitives: blue cone cloak, sphere shoulders/head, cone hood,
  gold torus belt, staff with glowing orb + point light. Same for every
  species/class. The campfire NPC minstrel is the same recipe in purple
  with a lute. No species/class input reaches the scene at all.
- **Budget:** single file is ~1.67 MB, ~857 KB of that is inlined WebP art
  (21 assets, ~40 KB each). Every new portrait ≈ +40 KB; itch/GitHub
  don't care, phone load time does a little. Code-only 3D variants are
  nearly free (primitives + colors).

## Option A — Species portraits, class as accent (2D)

Generate 9 species portraits in the Dec 12 style (same prompt family,
neutral adventurer garb), use species art as the hero image everywhere,
keep class art in the class picker only. Class shows as a small badge/
icon + weapon text, which the UI already prints.

- Cost: 9 images ≈ +360 KB → single file ~2.03 MB. One generation session
  + wiring `SPECIES_ART` beside `CLASS_ART`, swap 4 call sites.
- Creation screen gets better: species grid shows faces, class grid shows
  gear — picking feels like building a person.
- Risk: style drift across 9 new generations; mitigate with same prompt
  template + reference image, reject/retry like the art pass did.

## Option B — Compositing: species base + class overlay

Species portrait with a class-colored frame/badge/element effect via CSS
(border color, glow, small class icon chip). No 108-image matrix
(9×12 is a non-starter for file size and generation time).

- Cost: same 9 images as A, plus ~30 lines CSS. Class identity survives
  visually without new art per combo.
- This is A done properly; recommended over plain A.

## Option C — 3D avatar variants from primitives (no external models)

Parameterize the existing primitive rig by species. All achievable with
cones/spheres/cylinders/torus + scale + color, zero asset weight:

| Species | Silhouette changes |
|---|---|
| Human | current proportions, hood down, skin tone |
| Elf | taller/thinner (scale y 1.08, xz 0.9), pointed ear cones, pale skin, no hood |
| Dwarf | shorter/wider (y 0.82, xz 1.2), big beard cone/box, helmet band |
| Halfling | small (y 0.7), curly hair sphere cluster, bare feet color band |
| Dragonborn | snout box, horn cones swept back, tail (bent cylinders), scale-colored head (red/bronze), no hood |
| Tiefling | curved horn torus segments, tail, red/purple skin |
| Gnome | tiny (y 0.65), tall pointed hat (the one species that *should* look like a wizard), big nose sphere |
| Half-Orc | broad (xz 1.25), green skin, tusk cones, no hood |
| Aasimar | pale gold skin, halo torus (emissive), faint wing planes |

Class accent in 3D: swap the staff for class props — sword+shield
(Fighter/Paladin), axe (Barbarian), lute (Bard, reuse NPC's), bow
(Ranger), mace+holy symbol glow (Cleric), dagger (Rogue), bare fists/
sash (Monk), orb (Sorcerer/Warlock/Wizard keep staff). Cloak color by
class family. All primitive, ~150–250 lines in explore3d.ts, needs the
scene to accept species/class params (currently takes none).

- Cost: no file growth. Effort: half a day with screenshot QA per species.
- This directly kills "everyone looks like a wizard."

## Option D — Meshy-style generated 3D models

Generate GLB characters (Meshy/Tripo/etc.), load with Three.js GLTFLoader.

- Weight: a low-poly GLB is typically 1–5 MB *each* before textures;
  9 species = 9–45 MB. Inlining into the single file kills the
  phone/Spck distribution path outright. External hosting breaks the
  single-file promise differently (needs CORS hosting + load failures).
- Quality/style: generated models won't match the clearing's flat-shaded
  low-poly look without heavy cleanup; rigging/animation is another
  project. Cost: Meshy credits per generation, Danny's no-pay rule for
  side projects applies until it earns.
- Verdict: wrong tool for this build's constraints. Revisit only if the
  game gets real hosting and a bigger budget. The primitive rig (C) gets
  80% of the read at 0% of the weight.

## Recommended phases

1. **Phase 1 (next assets session): Option C** — species-parameterized
   3D avatar + class prop swap. Biggest visible change (the meadow),
   zero bytes, no generation roulette. Screenshot each species for
   Danny's approval.
2. **Phase 2: Option B** — 9 species portraits + class badge compositing.
   One art session, ~+360 KB, creation screen upgrade included.
3. **Phase 3 (only if wanted):** species-tinted combat tokens / grid
   emoji swap, monster variants. Cheap polish.

Decisions for Danny: phase order OK? Dragonborn scale color (red vs
bronze)? Gnome keeps the wizard hat (yes, obviously)? Portrait budget
+360 KB acceptable?
