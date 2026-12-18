# Combat layout v2 — Dec 18, 2026

Danny's QA: species graphics good on phone, defeat/HP floor works, but
"Text box on the battle screen is too small. You have to scroll just to
read one line of text... our combat screen is inefficient now that we
have added so much it's crowded now. What if it looked more like RAID:
Shadow [Legends] or FF7-8 for the combat"

## What changed (RAID / FF staging)

Top to bottom, portrait phone, everything on one screen:

1. **Enemy stage (RAID)** — monster art is now a full-width stage
   (~25dvh) instead of a 56px thumbnail in a card. Name big over a
   scrim, thick HP bar pinned to the bottom of the art, 🎒 Hero sheet
   button top-right. Floating damage numbers pop over the art
   (red `-5`, green `+4` heal) — computed from HP deltas in
   `updateCombatBars()`, no game-logic change.
2. **Ticker log (FF message window)** — the journal is now a flexing
   ticker directly under the enemy: 1.08rem type, latest line bold and
   brightest, previous lines stepping back. It always shows the latest
   ~3 lines at full size — **no scrolling to read what just happened**.
   History still scrolls inside the box if wanted. Colored numbers
   (damage/heal/gold/XP) retained from the Dec 17 readability pass.
3. **Hero stage** — species portrait (68px), full name, species/class/
   level, thick HP bar + thin XP bar. Damage/heal pops here too.
4. **Range strip + Map toggle** — the 8×8 battle grid no longer lives
   on the screen full-time (it was eating ~38dvh). Range hint is a
   one/two-line strip with a 🗺️ Map button; the grid opens as a big
   overlay panel with larger, more tappable tokens. Mechanics
   untouched: it **auto-opens when a melee hero starts out of range**
   and **auto-closes once a move brings you into range**, so the
   reposition flow is still zero-extra-taps when it matters.
5. **FF command bar** — one big gold ⚔️ Attack (60px), Breath/ability
   row, then 🧪 Potion / ⏳ Wait / 🏃 Flee as three big thumb buttons.
   One-line help under it; hidden on short screens.

Also: hero-name truncation ("Adve...") in the adventure bar fixed —
name row flexes, Hero/Menu buttons compacted, name slightly smaller.

## Layout budget (430×780 itch embed)

Enemy 195 + ticker ≥108 (flexes to fill spare height) + hero ~108 +
range strip 44 + commands ~190 + gaps/padding ≈ 710px — fits with the
ticker absorbing the remainder. Short screens (≤640px tall): enemy
stage and portrait shrink, help line hides, ticker/commands protected.
No page scrolling; command bar remains the sticky footer.

## QA

- `npm run smoke` + `npm run uitest` all green, incl. 6 new v2 checks
  (enemy/hero stages, ticker slot, command bar, map toggle/close).
- Single-file build rebuilt: `dnd-rpg-web-alpha.html`, 1,810,775 bytes
  (was 1,804,495 — layout only, no new assets).
- `screenshots/combat-v2-qa.png`: proportion-accurate mock composited
  from the real monster/species art (no headless browser on this box;
  emoji/XP row omitted in mock). Danny's phone screenshot is final QA.
- Committed locally only — **not pushed**, awaiting Danny's review.
