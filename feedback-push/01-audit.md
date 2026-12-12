# Audit — itch.io page + repo README (Dec 12, 2026)

Page checked live: https://dam1tdanny.itch.io/dndrpgweb
Repo checked: ~/workspace/dnd-rpg-web (HEAD 58b1e42, Oct 19, 2026)

## itch.io page — what a visitor sees today

- **Title:** "DnD Location RPG" — searchable but generic; "DnD" spelling
  misses people searching "D&D" or "dungeons and dragons" (the tag helps).
- **Short description (the browse-card text):** "Create a character with
  live HP/AC preview, explore, and battle monsters on an 8x8 tactical
  grid. Potions, fleeing, EXP and levels. Mobile-friendly, runs entirely
  in your browser — no download needed." Accurate, but it's a feature
  list, not a hook. Nothing says *why this is fun* or that feedback is
  wanted.
- **Long description:** effectively empty. The page metadata shows only:
  "A D&D-inspired browser RPG: build a character, explore, and fight grid
  combat. Solo-dev alpha, feedback welcome." No features, no controls,
  no how-to-play, no session length, no feedback questions, no contact.
- **Screenshots:** none visible on the public page. itch.io's own guide
  recommends 3–5. For a grid-combat game, the battle map IS the pitch —
  and visitors can't see it.
- **Cover image:** could not confirm from the public page text whether a
  cover is set. A JPEG cover was supplied to Danny earlier; if it never
  got uploaded, the page is invisible in browse listings (itch.io's
  indexing guidance includes having a cover image). **Verify in the
  dashboard — this is potentially the single biggest problem.**
- **Tags:** 5 of 10 slots used — browser, Dungeons & Dragons, Fantasy,
  Singleplayer, Tactical RPG. Missing obvious fits: roguelike-ish terms
  players browse (turn-based, grid-based, character-creation, mobile,
  text-based/journal). See copy file for a full set of 10.
- **Genre:** Role Playing ✓. **Status:** In development ✓. **Platform:**
  HTML5 ✓. **AI disclosure:** AI Assisted / Code ✓ (keep — honesty is
  also a posting rule on Reddit).
- **Comments:** open, zero comments. No pinned question inviting feedback.
- **Build freshness:** the zip in `~/workspace/your_files/dnd-rpg-web-itchio/`
  (Oct 19) is byte-identical to the repo's single-file build at HEAD —
  so the "fresh build" is actually current. If that zip was never
  uploaded, the live build may predate the character-sheet overlay and
  scrollable pickers. Re-uploading the included zip removes all doubt;
  it costs one upload.

## Repo README — github.com/Dam1tDanny/dnd-rpg-web

Strengths: real balance data (300-fight sims), clear layout, test
instructions. Weaknesses as a *player-facing* page:

- Written for a developer, not a player: no play link above the fold,
  no screenshots, "Phase 2 of the roadmap" means nothing to a visitor.
- Stale in places: doesn't mention the 8×8 tactical grid, tap-to-move,
  range gating, or the character-sheet overlay (all shipped Oct 1–19).
  "Deliberately out of scope: 3D graphics" is now being revisited.
- "Notes for Ron" section is internal — fine for a personal repo, odd
  for a public landing page.
- Fix is cheap: add the itch.io link + 2 screenshots + a "Play it"
  section at the top; move dev notes down. (Not done here — packet is
  Danny-executed; flagging only.)

## Game facts the copy must not overclaim

- No save system: refresh = new hero. Say so; players forgive alpha
  limits they were told about, not ones they discover.
- One biome (Forest), three monsters (Goblin Scout, Dire Wolf, Owlbear
  past 600m), three exploration events (trapped chest, fountain, runes).
- 9 species × 12 classes, level 2 ability button per class, level 3
  passive. XP curve continues past 3 (a tester reached level 20).
- Walk button stands in for GPS — "location" is the design intent, not
  a shipped feature. Don't imply real-world walking yet.

## Highest-impact fixes, in order

1. **Cover + 4 screenshots on the page.** Without them the game is
   invisible in browse and unconvincing everywhere else.
2. **Real description with a feedback ask.** Hook in two lines, controls,
   session length, and three specific questions ("Is level 1 too hard?")
   — specific asks get answers; "feedback welcome" doesn't.
3. **Re-upload the current zip + use all 10 tags**, then share to
   r/playmygame (one post/month — spend it on the fixed page).
