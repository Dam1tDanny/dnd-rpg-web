# Combat v3 design — meadow arena + tap-hero wheel (Dec 18, 2026)

Danny's vision, verbatim: "Combat opens it looks much like in the meadow.
You tap your character then it show a wheel like menu with our 4 options
attack, move, flee, ability if it applies, bag/inventory. We would need
monster designs too. Attack rolls pop up, floating AC, and HP bars over
character and monsters"

Local prototype only — not pushed. Danny tests the single file on his
phone against the image in his head.

## What was built

- **3D meadow arena** (`src/ui/combat3d.ts`): a Thornwood-dusk clearing
  (pines, dirt patch, grass, mushrooms, rocks, fireflies, moon) staged
  RAID-style — hero foreground lower-left, back three-quarter to camera,
  monster facing them upper-right. Species avatar + class prop reused
  from the clearing. Idle bob/sway/glow, attack lunge, hurt shake,
  death topple. Created per fight, disposed on leaving combat so the
  extra WebGL context doesn't linger beside exploration's.
- **Monster designs** (`src/ui/monster3d.ts`), same primitive recipe as
  species avatars, zero asset weight:
  - Goblin Scout: hunched, huge sideways ears, long nose, snaggle teeth,
    scrap pauldron, dagger raised (scaled ×1.3 in arena to read).
  - Dire Wolf: quadruped, spine mane, cheek ruff, ears pinned, open jaw
    with fangs/tongue, bushy tail (×1.22).
  - Owlbear: beaked owl head (facial disc, ear tufts, amber eyes, V-brow)
    on a feather-bibbed bear body, clawed paws (×1.05 — it looms already).
- **Tap-hero wheel**: raycast with a fat invisible hit cylinder (forgiving
  on a phone) + a pulsing "👆 Tap your hero" hint chip that also opens it.
  Radial arc centered on the hero, clamped in the arena: **Attack** top,
  **Move** upper-left (opens the existing grid overlay), **Ability**
  upper-right (only when it applies — Dragonborn breath and/or level-2
  ability; fires directly if one choice, lists them if two), **Bag**
  lower-left, **Flee** right. 84px thumb targets with icon + label.
  Tap elsewhere / pick an action to close. Range/spent gating mirrors
  the fallback bar (Attack greys out of melee range, etc).
- **Bag panel**: potions (drink = swift, same as before), gold, weapon.
  No mid-combat shopping, as before.
- **Floating labels**: name + 🛡️ AC chip + HP bar/numbers over both
  combatants, hero also level + XP bar. DOM overlays positioned every
  frame from projected 3D anchors, clamped to the arena.
- **Dice popups**: parsed from the lines `combat.ts` already writes —
  `🎲 14+3 = 17 vs AC 12 / HIT! -6`, CRIT/MISS/DODGED variants, enemy
  rolls over the hero, breath/magic-missile/mockery damage pops.
  Queued one at a time (~1.05s each) so Action Surge reads roll by roll.
  Healing pops green over the hero label.
- **Kept from v2**: ticker log under the arena (latest lines, no
  scroll-to-read), range strip, map toggle overlay auto-opening for
  out-of-range melee and auto-closing in range, mechanics untouched
  (damage, range, swift potions, HP floor/death).
- **Fallback**: no WebGL → painted monster art + tappable hero portrait
  in the same arena frame, same labels/wheel/popups/bag. A slim command
  bar (Attack / 🧪 / Wait / Flee + ability row) stays as fallback and
  keeps Wait reachable (not in Danny's wheel list, needed for kiting).

## Layout budget (430×780 embed)

Arena ~47dvh (330–440px), ticker flexes (≥92px, latest ~3 lines),
range strip, slim command bar. Short screens shrink the arena first.

## QA

- `npm run smoke` + `npm run uitest` all green, incl. 20 new v3 checks
  (wheel open/close, bag, move→map, labels/AC, fake-arena mount,
  anchors, raycast tap callbacks).
- Software-rendered contact sheet `screenshots/combat-v3-qa.png`
  (`tools/render-combat-qa.mjs` + `tools/combat-qa-annotate.py`):
  arena staging vs all three monsters, labels, dice popup, wheel.
  Caveat: software render ≠ real WebGL lighting; Danny's phone
  screenshot is final QA.
- Single file `dnd-rpg-web-alpha.html` = 1,844,091 bytes (1.84 MB,
  was 1.81 MB at v2 — monster/arena code only, no new assets).

## Cut / not done

- No party/companion staging (someday, per RAID screenshot).
- Monster tap does nothing yet (could show monster info).
- Arena is a fresh clearing each fight, not the exact exploration spot.
- No sound. Loot untouched (Danny still balancing).
