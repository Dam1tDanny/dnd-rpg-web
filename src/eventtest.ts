// Headless event-presentation test (Dec 19 playtest fix): drives the
// real App in jsdom (2D fallback, no WebGL) and walks until every
// environmental event kind has presented its blocking modal. Verifies
// the modal's structure, that walking is blocked while it's open, and
// that Continue dismisses it. Combat is fled, death re-begins a hero —
// this test only cares about the walk/event loop.
// Run with: npm run eventtest

import { JSDOM } from "jsdom";
import { setSeed } from "./game/rng.js";
import { App } from "./ui/app.js";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div></body></html>`);
(globalThis as Record<string, unknown>)["window"] = dom.window;
(globalThis as Record<string, unknown>)["document"] = dom.window.document;

let failed = false;
function check(label: string, cond: boolean): void {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failed = true;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = document.getElementById("app")!;
const q = (sel: string) => root.querySelector(sel) as HTMLElement | null;
const click = (sel: string): boolean => {
  const el = q(sel);
  if (!el) return false;
  el.click();
  return true;
};

setSeed(7);
new App(root).start();
// Boot flow (Dec 25): loading -> title -> New Game -> stepped
// creation (species, class, review). Drive it like a player: the
// loading screen skips on tap.
async function bootToTitle(): Promise<boolean> {
  for (let i = 0; i < 200; i++) {
    if (q("#new-game-btn")) return true;
    q("#loading-screen")?.click();
    await sleep(10);
  }
  return !!q("#new-game-btn");
}
function steppedBegin(): boolean {
  return click("#create-next-btn") && click("#create-next-btn") && click("#begin-btn");
}
check("loading screen renders first", !!q("#loading-screen"));
check("title screen follows loading", await bootToTitle());
check("new game opens stepped creation", click("#new-game-btn") && !!q("#create-step-1"));
check("begin adventure", steppedBegin());
check("walk button appears", !!q("#walk-btn"));

const KIND_BY_DESC: [string, string][] = [
  ["iron-bound chest", "trapped_chest"],
  ["weeping dragon", "mysterious_fountain"],
  ["moss-covered obelisk", "ancient_runes"],
];
const seen = new Map<string, { tone: string; title: string }>();
let blockedChecked = false;
let artChecked = false;
let trapSeen = false;
let trapChecked = false;
let steps = 0;

while ((seen.size < 3 || !trapSeen) && steps < 1500) {
  steps++;
  // Figure Four trap card (Dec 22): choices, not a Continue — leave
  // the plate like a cautious player, then take the final beat.
  const trapOverlay = q("#trap-overlay");
  if (trapOverlay) {
    trapSeen = true;
    if (!trapChecked) {
      trapChecked = true;
      check("figure four trap: choice card offers inspect, shove and leave",
        !!q("#trap-choice-inspect") && !!q("#trap-choice-shove") && !!q("#trap-choice-leave"));
      const distBefore = q("#adv-dist")?.textContent;
      click("#walk-btn");
      check("walk blocked while trap card open",
        q("#adv-dist")?.textContent === distBefore && !!q("#trap-overlay"));
    }
    if (q("#trap-continue-btn")) click("#trap-continue-btn");
    else click("#trap-choice-leave");
    continue;
  }
  const overlay = q("#event-overlay");
  if (overlay) {
    const desc = overlay.querySelector(".event-desc")?.textContent ?? "";
    const kind = KIND_BY_DESC.find(([needle]) => desc.includes(needle))?.[1];
    const title = overlay.querySelector(".event-title")?.textContent ?? "";
    const tone = overlay.className.replace("tone-", "");
    if (kind && !seen.has(kind)) {
      seen.set(kind, { tone, title });
      check(`${kind}: modal has title, outcome text and Continue`,
        title.length > 0 &&
          (overlay.querySelector(".event-outcome-text")?.textContent ?? "").length > 0 &&
          !!overlay.querySelector("#event-continue-btn"));
      check(`${kind}: modal carries a big outcome row or note`,
        !!overlay.querySelector(".event-outcome-row"));
      if (!artChecked) {
        const art = overlay.querySelector<HTMLImageElement>(".event-art");
        check("event art inlined (data URI)", !!art && art.src.startsWith("data:image/webp"));
        artChecked = true;
      }
      if (!blockedChecked) {
        // Walking must be blocked while the modal is up: a Walk tap
        // changes neither the distance nor the modal.
        const distBefore = q("#adv-dist")?.textContent;
        click("#walk-btn");
        check("walk blocked while event modal open",
          q("#adv-dist")?.textContent === distBefore && !!q("#event-overlay"));
        blockedChecked = true;
      }
    }
    check("Continue dismisses the modal", click("#event-continue-btn") && !q("#event-overlay"));
    continue;
  }
  if (q("#retry-btn")) {
    // Hero died (possibly to the event just dismissed): start over.
    click("#retry-btn");
    steppedBegin();
    continue;
  }
  if (q("#continue-btn")) {
    click("#continue-btn"); // post-combat / post-flee return
    continue;
  }
  if (q("#attack-btn")) {
    // In combat: flee until it resolves one way or the other.
    for (let t = 0; t < 12 && q("#flee-btn") && !q("#continue-btn") && !q("#retry-btn"); t++) {
      click("#flee-btn");
      await sleep(250);
    }
    continue;
  }
  if (!click("#walk-btn")) await sleep(50);
}

for (const [kind, info] of seen) console.log(`  saw ${kind}: tone=${info.tone} title="${info.title}"`);
check("figure four trap presented a choice card", trapSeen);
check("all three event kinds presented a modal", seen.size === 3);
check("trapped chest modal seen (harm or benefit)", seen.has("trapped_chest"));
check("fountain modal seen", seen.has("mysterious_fountain"));
check("runes modal seen", seen.has("ancient_runes"));
check("walking-blocked behavior verified", blockedChecked);

console.log(failed || process.exitCode ? "\nEVENT TEST: FAILURES PRESENT" : "\nEVENT TEST: ALL GREEN");
if (failed) process.exitCode = 1;
