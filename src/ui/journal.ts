// A scrollable journal/log panel. The App owns one per screen and appends
// the string[] lines the game logic returns. Auto-scrolls to the newest line.
//
// Readability (Danny, Dec 17: "Text gets lost on the combat screen"): key
// numbers in each line — damage, HP, gold, XP, healing — are wrapped in
// colored, bold spans so the outcome of a turn reads at a glance on a phone.
// The line text itself is escaped first; only our own spans are added.

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ESCAPES[c]);
}

// Order matters: specific unit patterns first, bare "HP: n" last.
const HIGHLIGHTS: Array<[RegExp, string]> = [
  [/(\d+ damage)/g, "num-dmg"],
  [/(\d+ gold(?: pieces)?)/g, "num-loot"],
  [/(\d+ XP)/g, "num-xp"],
  [/(heal(?:s|ed|ing)? (?:for )?\d+(?: HP)?)/gi, "num-heal"],
  [/(restores? \d+(?: HP)?)/gi, "num-heal"],
  [/(HP: \d+)/g, "num-hp"],
];

export function highlightLine(line: string): string {
  let html = esc(line);
  for (const [pattern, cls] of HIGHLIGHTS) {
    html = html.replace(pattern, `<span class="${cls}">$1</span>`);
  }
  return html;
}

export class Journal {
  private el: HTMLDivElement;

  constructor() {
    this.el = document.createElement("div");
    this.el.className = "journal";
  }

  get element(): HTMLDivElement {
    return this.el;
  }

  add(line: string): void {
    const div = document.createElement("div");
    div.className = "journal-line";
    div.innerHTML = highlightLine(line);
    this.el.appendChild(div);
    this.el.scrollTop = this.el.scrollHeight;
  }

  addMany(lines: string[]): void {
    for (const line of lines) this.add(line);
  }

  clear(): void {
    this.el.innerHTML = "";
  }
}
