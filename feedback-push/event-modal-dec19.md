# Event presentation fix — Dec 19, 2026

**Danny's report (Dec 19 playtest):** "when a trapped chest or one of the rune encounter triggers there is nothing but the text so it can happen without you even knowing."

## Before
Environmental events (trapped chest, mysterious fountain, ancient runes) resolved entirely as journal text lines. In 3D they additionally glowed the prop and fired a small toast with just the opening line — the outcome (trap damage, gold, heal) scrolled past in the log. HP could drop with no on-screen moment.

## After
- `AdventureEngine.walk()` now returns a structured `event: WalkEvent | null` (kind, tone, title, description, check line, outcome line, HP and gold before/after — actual deltas, so Barbarian soak / ward absorption / Tiefling halving read honestly).
- The UI presents every event as a **blocking centered modal**: existing event art, tone glyph (inline SVG: warning triangle / ward star / diamond), title, description, skill-check line, outcome sentence, and big outcome rows — `−5 HP · HP 14 → 9` in red, `+32 gold · Gold 0 → 32` in gold, `+8 HP` in green, "Ward of protection gained", or "No effect — HP and gold unchanged" for neutral events. A **Continue** tap is required; no timeout, no silent resolve.
- Walking pauses while the modal is open: 2D Walk taps are ignored, 3D distance accrual is discarded (same rule as a pending monster), the 3D scene pauses, and `visibilitychange` won't resume behind it. A killing event shows its modal first; the defeat panel appears on Continue.
- Tone feedback at fire time: harm = hero-bar shake + red scene edge-pulse + red card border pulse; benefit = gold-green glow; neutral = soft border pulse.
- Journal entries unchanged (modal is primary, log is the record). Combat flow, tap-hero wheel, and the pending-monster path untouched.

## Tests
- `npm run smoke` — ALL GREEN, incl. new checks: all 3 kinds surface structured data; modal numbers match actual HP/gold before/after; harm chest loses HP, benefit chest gains gold, benefit fountain restores to full.
- `npm run eventtest` (new) — ALL GREEN: drives the real App headlessly, walks until all 3 kinds modal, verifies structure, inlined art, walk-blocked-while-open, Continue dismisses.
- `npm run uitest` (domtest) — 160 PASS, 0 FAIL (walk loops taught to dismiss the modal like a player).
- `npm run combotest` — ALL GREEN, 0 failures (same harness adaptation).

## Build
`dnd-rpg-web-alpha.html` rebuilt: 2,075,443 bytes (was 2,066,466). NOT pushed to GitHub/itch — awaiting Danny's phone test.

## Verify fast on the phone
Open the local test file, Begin, and tap Walk (2D) or walk the clearing (3D). Events fire on the distance trigger (~40% of triggers; first trigger at 200–350m, then every 150–300m), so a few minutes of walking hits one. Fastest harm check: take a fight or two first to drop HP, then keep walking — a failed chest check shows the red "Trap Sprung!" modal with the HP before → after row. A fountain heal at full HP reads "Already at full health" instead of a numbers row.
