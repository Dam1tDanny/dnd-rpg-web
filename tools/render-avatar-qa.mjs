// Headless visual QA for species avatars: software-rasterizes
// buildHeroAvatar() output (painter's algorithm + lambert shading)
// into a PPM contact sheet. No browser/WebGL needed.
//
//   node tools/render-avatar-qa.mjs [out.ppm]
//
// Bundle avatar3d first (esbuild is already a dev dependency):
//   npx esbuild src/ui/avatar3d.ts --bundle --format=esm \
//     --outfile=/tmp/avatar3d.bundle.mjs
import { writeFileSync } from "node:fs";
import { buildHeroAvatar } from "/tmp/avatar3d.bundle.mjs";

const W = 360;
const H = 420;
const combos = [
  ["Half-Orc", "Barbarian"],
  ["Dragonborn", "Monk"],
  ["Dwarf", "Fighter"],
  ["Human", "Wizard"],
  ["Elf", "Ranger"],
  ["Tiefling", "Warlock"],
  ["Halfling", "Bard"],
  ["Gnome", "Wizard"],
  ["Aasimar", "Paladin"],
  ["Half-Orc", "Wizard"],
  ["Dragonborn", "Sorcerer"],
  ["Dwarf", "Cleric"],
];
const COLS = 4;
const ROWS = Math.ceil(combos.length / COLS);
const sheetW = W * COLS;
const sheetH = H * ROWS;
const img = new Uint8Array(sheetW * sheetH * 3);

// Camera: front three-quarter, slightly above, like the clearing cam.
const camPos = [2.4, 2.1, 5.4];
const lookAt = [0, 1.05, 0];
const fov = (40 * Math.PI) / 180;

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

function project(p, ox, oy) {
  const d = sub(p, camPos);
  const z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
  if (z < 0.1) return null;
  const x = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
  const y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
  const s = H / 2 / Math.tan(fov / 2);
  return [ox + W / 2 + (x / z) * s, oy + H / 2 - (y / z) * s, z];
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

combos.forEach(([species, className], idx) => {
  const ox = (idx % COLS) * W;
  const oy = Math.floor(idx / COLS) * H;
  // Background: clearing dusk + ground.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = ((oy + y) * sheetW + ox + x) * 3;
      const ground = y > H * 0.78;
      img[i] = ground ? 44 : 26;
      img[i + 1] = ground ? 70 : 20;
      img[i + 2] = ground ? 48 : 40;
    }
  }
  const { group } = buildHeroAvatar({ species, className });
  group.updateMatrixWorld(true);
  const tris = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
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
      const shade = 0.38 + 0.75 * lam;
      const color = [0, 1, 2].map((k) => {
        const base = [col.r, col.g, col.b][k];
        const em = emissive ? [emissive.r, emissive.g, emissive.b][k] * eInt * 0.55 : 0;
        return Math.min(255, Math.round((base * shade + em) * 255));
      });
      const pts = verts.map((v) => project(v, ox, oy));
      if (pts.some((p) => !p)) continue;
      const depth = (pts[0][2] + pts[1][2] + pts[2][2]) / 3;
      tris.push({ pts, color, depth });
    }
  });
  tris.sort((a, b) => b.depth - a.depth);
  for (const t of tris) fillTri(t.pts, t.color);
  console.log(`${species} ${className}: ${tris.length} tris`);
});

const out = process.argv[2] ?? "/tmp/avatar-qa.ppm";
writeFileSync(out, Buffer.concat([
  Buffer.from(`P6\n${sheetW} ${sheetH}\n255\n`),
  Buffer.from(img),
]));
console.log(`wrote ${out} (${sheetW}x${sheetH})`);
console.log("layout:", combos.map((c) => c.join("/")).join(" | "));
