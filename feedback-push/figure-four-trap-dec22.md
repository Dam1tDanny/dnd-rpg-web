# Figure Four trap — Dec 22, 2026

**Danny's brief:** he found a new trap in a PDF ("Figure Four Collapse the Floor") and wanted it in the game as "a real trap for a player to navigate, not just a trapped chest sprung." It's also slated as a second-encounter situation in Thornburn at the table.

## What was built
- New DOM-free state machine `src/game/trap.ts` (`FigureFourTrap`). The engine's environmental-event roll can now land on it (1-in-4 of events, same 150–300m pacing); `AdventureEngine.walk()` returns it **unresolved** as `WalkResult.trap` (mutually exclusive with monster/event). Nothing is rolled until the player chooses.
- The UI presents it as a blocking choice card (`#trap-overlay`) in the event modal's chrome and rules: walking pauses in 2D and 3D, the clearing freezes, tone glyph/flash, big HP before → after row when a step costs HP. Each button is a decision with its check/risk in small print:
  - **Inspect the plate** — Wisdom (Perception) vs DC 14. Success reveals the attachment + too-easy movement; the card description updates.
  - **Study the mechanism** — Intelligence (Investigation) vs DC 14. Success teaches the half-open secret; description updates.
  - **Ease it open slowly** — the restraint play: stops at half-open, counterweight still seated. Works blind (flavor text differs if you already know why it stops).
  - **Shove it wide open** — trips the trap: counterweight drops, floor collapses 60 ft, Dexterity save vs DC 15 (the pusher is at ground zero). Save made = catch the far ledge, through unhurt. Failed = 6d6 bludgeoning through `takeDamage` (Barbarian soak / wards / Half-Orc Relentless Endurance all apply; HP floors at 0). Surviving the fall = climb out the far side, through but battered; dying = defeat panel after the final Continue.
  - At half-open: **Squeeze through the gap** — Dexterity (Acrobatics) vs DC 10. Failure = wedged, wriggle back out unhurt, retry or reconsider. **Shove it the rest of the way** still trips it. **Step back and leave it** is always available and ends the encounter unharmed.
- Failed Inspect/Study/Squeeze can be retried (no soft-locks); passed knowledge removes that choice and updates the scene text.

## Numbers — faithful to the PDF, two modeling notes
- DCs 14 / 14 / 10, save DC 15, 6d6: unchanged (`FIGURE_FOUR` constants in trap.ts, asserted by smoke).
- The PDF's distance ladder (15/13/11/9 by feet from the plate) collapses to DC 15: a solo hero doing the pushing is always within 5 ft — ground zero. Noted here rather than silently dropped.
- The game models skills as ability checks (the chest rolls Dexterity_Mod), so Perception = Wisdom_Mod, Investigation = Intelligence_Mod, Acrobatics and the save = Dexterity_Mod, all via `Character.rollCheck` (Halfling Lucky included). No XP or gold: passing grants progress (you're through), consistent with the other events.
- No event art exists for a stone plate; the card runs glyph + text only (art is optional in the modal markup).

## Tests
- `npm run smoke` — ALL GREEN, incl. new section: DC constants vs source, opening choice set, leave path, careful path (ease + squeeze) unharmed across 40 seeds, Investigation teaching, shove save both outcomes across 60 seeds, Half-Orc surviving a lethal fall at 1 HP, engine surfacing `WalkResult.trap` unresolved/exclusive.
- `npm run eventtest` — ALL GREEN: drives the real App, the trap card presents with choices, walking is blocked while it's open, Leave + Continue dismisses it (loop extended to hunt the trap as well as the 3 classic events).
- `npm run uitest` — ALL GREEN (walk loops taught to leave the plate like a player).
- `npm run combotest` — ALL GREEN, 108/108, 0 failures (same harness adaptation).

## Build
`dnd-rpg-web-alpha.html` rebuilt: 2,091,227 bytes (was 2,079,863). NOT pushed to GitHub/itch — awaiting Danny's phone test.

## Verify fast on the phone
Open the local test file, Begin, and walk (2D taps are fastest). Events fire on the distance trigger; the Figure Four is 1-in-4 of environmental events, so it may take a few minutes of walking. On the card: try Inspect/Study first, then Ease → Squeeze for the clean solve — or Shove it for the full collapse (best tested at full HP; 6d6 is no joke at level 1).
