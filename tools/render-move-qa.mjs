// Headless visual QA for combat v3: software-rasterizes the arena
// staging (hero foreground, monster facing) for each monster into a PPM
// contact sheet. No browser/WebGL needed. Labels/wheel are DOM in the
// real game; tools/combat-qa-annotate.py draws them on for the sheet.
//
//   npx esbuild src/ui/avatar3d.ts src/ui/monster3d.ts --bundle \
//     --format=esm --outdir=/tmp/combat-qa-bundle
//   node tools/render-combat-qa.mjs [out.ppm]

import { writeFileSync } from "node:fs";
import { buildHeroAvatar } from "/tmp/combat-qa-bundle/avatar3d.js";
import { buildMonsterAvatar } from "/tmp/combat-qa-bundle/monster3d.js";

const W = 430;
const H = 440;
const panels = ["Goblin Scout", "Goblin Scout"];
const sheetW = W * panels.length;
const sheetH = H;
const img = new Uint8Array(sheetW * sheetH * 3);

// Same camera as combat3d.ts.
const camPos = [0.05, 3.15, 6.5];
const lookAt = [0, 1.05, -0.45];
const fov = (55 * Math.PI) / 180;
// Grid-free move QA: positions come from the hidden cell model via the
// same mapping combat3d.ts uses (cell = 0.62 world units, center origin).
const g2w = (gx, gy) => [(gx - 3.5) * 0.62 + (gy - 3.5) * 0.3, 0, (gy - 3.5) * 0.58];
const MONSTER_POS = g2w(3, 0);
// Panel 0: fight opening (hero cell 3,6). Panel 1: after striding to (3,1), adjacent.
const HERO_POS_BY_PANEL = [g2w(3, 6), g2w(3, 1)];

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(a) {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
}
const fwd = norm(sub(lookAt, camPos));
const right = norm(cross(fwd, [0, 1, 0]));
const up = cross(right, fwd);
const lightDir = norm([-0.45, 0.8, 0.55]);

function project(p, ox) {
  const d = sub(p, camPos);
  const z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
  if (z < 0.1) return null;
  const x = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
  const y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
  const s = H / 2 / Math.tan(fov / 2);
  return [ox + W / 2 + (x / z) * s, H / 2 - (y / z) * s, z];
}

function fillTri(pts, color) {
  const [a, b, c] = pts;
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
  const maxX = Math.min(sheetW - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
  const maxY = Math.min(sheetH - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(area) < 0.001) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area;
      const w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const i = (y * sheetW + x) * 3;
      img[i] = color[0];
      img[i + 1] = color[1];
      img[i + 2] = color[2];
    }
  }
}

function collectTris(group, ox, tris) {
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh || o.material.visible === false) return;
    const geo = o.geometry.toNonIndexed ? o.geometry.toNonIndexed() : o.geometry;
    const pos = geo.attributes.position;
    const m = o.matrixWorld.elements;
    const col = o.material.color;
    const emissive = o.material.emissive;
    const eInt = o.material.emissiveIntensity ?? 0;
    for (let i = 0; i < pos.count; i += 3) {
      const verts = [];
      for (let j = 0; j < 3; j++) {
        const x = pos.getX(i + j), y = pos.getY(i + j), z = pos.getZ(i + j);
        verts.push([
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        ]);
      }
      const n = norm(cross(sub(verts[1], verts[0]), sub(verts[2], verts[0])));
      const lam = Math.max(0, n[0] * lightDir[0] + n[1] * lightDir[1] + n[2] * lightDir[2]);
      const shade = 0.42 + 0.72 * lam;
      const color = [0, 1, 2].map((k) => {
        const base = [col.r, col.g, col.b][k];
        const em = emissive ? [emissive.r, emissive.g, emissive.b][k] * eInt * 0.55 : 0;
        return Math.min(255, Math.round((base * shade + em) * 255));
      });
      const pts = verts.map((v) => project(v, ox));
      if (pts.some((p) => !p)) continue;
      const depth = (pts[0][2] + pts[1][2] + pts[2][2]) / 3;
      tris.push({ pts, color, depth });
    }
  });
}

// Minimal meadow dressing so staging reads: ground, dirt, pine silhouettes.
// Built from raw triangles via a tiny local three-free helper: reuse the
// avatar builders' three by constructing simple groups is overkill — draw
// projected quads directly.
function quad(ox, pts3, color, tris) {
  const pts = pts3.map((p) => project(p, ox));
  if (pts.some((p) => !p)) return;
  const depth = pts.reduce((s, p) => s + p[2], 0) / pts.length + 30; // behind actors
  tris.push({ pts: [pts[0], pts[1], pts[2]], color, depth });
  tris.push({ pts: [pts[0], pts[2], pts[3]], color, depth });
}

panels.forEach((monsterName, idx) => {
  const ox = idx * W;
  // Dusk sky gradient + meadow.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * sheetW + ox + x) * 3;
      const horizon = H * 0.52;
      if (y < horizon) {
        const k = y / horizon;
        img[i] = Math.round(26 + k * 34);
        img[i + 1] = Math.round(20 + k * 22);
        img[i + 2] = Math.round(40 + k * 30);
      } else {
        const k = (y - horizon) / (H - horizon);
        img[i] = Math.round(30 + k * 22);
        img[i + 1] = Math.round(52 + k * 30);
        img[i + 2] = Math.round(34 + k * 18);
      }
    }
  }
  const tris = [];
  // Dirt patch + pine silhouettes.
  quad(ox, [[-4.4, 0, 2.6], [4.4, 0, 2.6], [4.4, 0, -5.2], [-4.4, 0, -5.2]], [96, 74, 50], tris);
  let seed = 4242 + idx;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 16; i++) {
    const x = -13 + i * 1.75 + rnd() * 0.8;
    const z = -11 - rnd() * 4;
    const h = 4.6 + rnd() * 2.4;
    const wdt = 1.5 + rnd() * 0.7;
    quad(ox, [[x - wdt, 0, z], [x + wdt, 0, z], [x, h, z], [x, h, z]], [24, 48, 36], tris);
    quad(ox, [[x - wdt * 0.7, h * 0.45, z], [x + wdt * 0.7, h * 0.45, z], [x, h * 1.25, z], [x, h * 1.25, z]], [30, 58, 42], tris);
  }
  // Hero (Dragonborn Cleric, Danny's QA hero) facing the monster.
  const HERO_POS = HERO_POS_BY_PANEL[idx];
  const hero = buildHeroAvatar({ species: "Dragonborn", className: "Cleric" });
  hero.group.position.set(...HERO_POS);
  hero.group.rotation.y = Math.atan2(MONSTER_POS[0] - HERO_POS[0], MONSTER_POS[2] - HERO_POS[2]);
  collectTris(hero.group, ox, tris);
  const monster = buildMonsterAvatar(monsterName);
  const monsterScale = monsterName === "Owlbear" ? 1.05 : monsterName === "Dire Wolf" ? 1.22 : 1.3;
  monster.group.scale.setScalar(monsterScale);
  monster.group.position.set(...MONSTER_POS);
  monster.group.rotation.y = Math.atan2(HERO_POS[0] - MONSTER_POS[0], HERO_POS[2] - MONSTER_POS[2]);
  collectTris(monster.group, ox, tris);
  tris.sort((a, b) => b.depth - a.depth);
  for (const t of tris) fillTri(t.pts, t.color);
  // Move-mode rings: gold move-radius ring (3 cells) around the hero;
  // reach ring around the monster — ember red out of range (panel 0),
  // green once the hero stands adjacent (panel 1).
  const drawRing = (center, r, color, thick) => {
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const p = project([center[0] + Math.cos(a) * r, 0.03, center[2] + Math.sin(a) * r], ox);
      if (!p) continue;
      for (let dy = -thick; dy <= thick; dy++) for (let dx = -thick; dx <= thick; dx++) {
        const px = Math.round(p[0]) + dx, py = Math.round(p[1]) + dy;
        if (px < ox || px >= ox + W || py < 0 || py >= H) continue;
        const j = (py * sheetW + px) * 3;
        img[j] = color[0]; img[j + 1] = color[1]; img[j + 2] = color[2];
      }
    }
  };
  drawRing(HERO_POS, 2.6, [212, 175, 55], 1);
  drawRing(MONSTER_POS, 1.12, idx === 1 ? [123, 228, 149] : [224, 86, 58], 1);
  console.log(`${monsterName}: ${tris.length} tris, labelHeight ${monster.labelHeight}`);
});

const out = process.argv[2] ?? "/tmp/combat-move-qa.ppm";
writeFileSync(out, Buffer.concat([
  Buffer.from(`P6\n${sheetW} ${sheetH}\n255\n`),
  Buffer.from(img),
]));
console.log(`wrote ${out} (${sheetW}x${sheetH}) panels: ${panels.join(" | ")}`);
