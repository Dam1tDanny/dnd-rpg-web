// 3D combat arena (Dec 18, 2026, combat v3).
//
// Danny's vision: "Combat opens it looks much like in the meadow. You
// tap your character then it show a wheel like menu... Attack rolls pop
// up, floating AC, and HP bars over character and monsters."
//
// So the fight happens in a little meadow clearing dressed like
// explore3d's Thornwood (dusk sky, pines, mushrooms, fireflies), staged
// RAID-style: hero foreground lower-left with their back three-quarter
// to camera, monster facing them upper-right. This module owns only the
// scene + animation; src/ui/app.ts owns game state, the wheel menu, the
// floating HP/AC labels, and the dice popups (DOM overlays positioned
// from the anchor points reported here each frame).
//
// Presentation only, like explore3d: no game logic, no journal. Created
// per fight and disposed when combat ends so the extra WebGL context
// doesn't linger next to the exploration scene's.

import * as THREE from "three";
import { buildHeroAvatar, type HeroLook } from "./avatar3d.js";
import { buildMonsterAvatar } from "./monster3d.js";
import { GRID_W, GRID_H, type Pos } from "../game/grid.js";

/* ---------- hidden-grid <-> arena-world mapping ----------
 * Combat mechanics still run on the (now invisible) 12x12 position model
 * in game/grid.ts: cell centers are laid out around the arena origin
 * with a shear, so the RAID diagonal staging survives (hero lower
 * right, monster upper left — never hidden behind the hero) while
 * worldToGrid inverts the mapping exactly for ground taps. The player
 * never sees a grid: they tap the ground, the tap quantizes to the
 * nearest cell, and every range check (melee adjacency, monster chase,
 * kiting) reads the same cells it always did.
 * See feedback-push/grid-free-move-dec18.md. */
export const GRID_CELL_WORLD = 0.62;
const GRID_CELL_Z = 0.58;
const GRID_SHEAR_X = 0.3;
/** Move-ring radius (visual guide; taps quantize to exact cells).
 *  Grew 2.6 -> 4.3 with the Dec 23 arena expansion (5-cell stride). */
export const MOVE_RADIUS_WORLD = 4.3;
/** Radius of the monster's melee reach ring (covers diagonal neighbors). */
export const MELEE_RING_RADIUS = 1.12;

export function gridToWorld(p: Pos): { x: number; z: number } {
  return {
    x: (p.x - (GRID_W - 1) / 2) * GRID_CELL_WORLD + (p.y - (GRID_H - 1) / 2) * GRID_SHEAR_X,
    z: (p.y - (GRID_H - 1) / 2) * GRID_CELL_Z,
  };
}

export function worldToGrid(x: number, z: number): Pos {
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
  const gy = clamp(Math.round(z / GRID_CELL_Z + (GRID_H - 1) / 2), GRID_H - 1);
  const gx = clamp(
    Math.round((x - (gy - (GRID_H - 1) / 2) * GRID_SHEAR_X) / GRID_CELL_WORLD + (GRID_W - 1) / 2),
    GRID_W - 1,
  );
  return { x: gx, y: gy };
}

/**
 * Clamped-move destination (Dec 19 round 2): given the legal destination
 * cells and the arena-world point the player actually tapped, return the
 * legal cell whose world position is closest to the tap — i.e. "walk as
 * far as allowed TOWARD the tap". Returns null only when there are no
 * legal destinations at all. Pure math, unit-tested in combotest.
 */
export function pickClampedDestination(
  destinations: Pos[],
  tap: { x: number; z: number },
): Pos | null {
  let best: Pos | null = null;
  let bestD = Infinity;
  for (const c of destinations) {
    const w = gridToWorld(c);
    const d = (w.x - tap.x) * (w.x - tap.x) + (w.z - tap.z) * (w.z - tap.z);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/* ---------- camera framing (Dec 19 round 2) ----------
 * Danny's playtest video: the fixed camera (pos 0.05,3.15,6.5, fov 55)
 * staged the hero at the right edge, partly cut off, with the move ring
 * mostly off-screen. The camera is now FITTED every frame: a pure-math
 * solver (no three.js, so combotest can assert on it) finds the closest
 * camera position along the established view direction at which BOTH
 * combatants' full models, both ground rings, the monster's reach ring,
 * and the floating-label anchor points sit inside the frame with
 * margin — and, while move mode is up, the hero's whole move-radius
 * ring too. The arena lerps toward the fitted pose, so the framing
 * holds at fight start and after every glide. */
export interface FramingPoint {
  name: string;
  ndcX: number;
  ndcY: number;
  /** Hard points (models, rings) must clear the tighter margin. */
  hard: boolean;
}
export interface CombatFraming {
  position: { x: number; y: number; z: number };
  lookAt: { x: number; y: number; z: number };
  distance: number;
  points: FramingPoint[];
}
/** Established view direction (camera offset from the look target),
 *  normalized from the original fixed staging (0.05, 2.10, 6.95). */
const CAM_VIEW_DIR = { x: 0.0069, y: 0.2893, z: 0.9572 };
const HARD_NDC_X = 0.84;
const HARD_NDC_TOP = 0.88;
const HARD_NDC_BOTTOM = -0.9;
const SOFT_NDC_X = 0.94;
const SOFT_NDC_TOP = 0.96;
const SOFT_NDC_BOTTOM = -0.95;

export function fitCombatCamera(
  hero: { x: number; z: number },
  monster: { x: number; z: number },
  opts: {
    aspect: number;
    fovDeg?: number;
    moveMode?: boolean;
    /** Monster label anchor height (already scaled), for head room. */
    monsterLabelHeight?: number;
    monsterRingRadius?: number;
    heroLabelHeight?: number;
  },
): CombatFraming {
  const fov = ((opts.fovDeg ?? 55) * Math.PI) / 180;
  const aspect = Math.max(0.3, opts.aspect || 1);
  const monRingR = opts.monsterRingRadius ?? 1.1;
  const monHeadY = opts.monsterLabelHeight ?? 2.2;
  const heroHeadY = opts.heroLabelHeight ?? 2.85;
  interface P { name: string; x: number; y: number; z: number; hard: boolean }
  const pts: P[] = [];
  const add = (name: string, x: number, y: number, z: number, hard: boolean) =>
    pts.push({ name, x, y, z, hard });
  add("heroFeet", hero.x, 0, hero.z, true);
  add("heroBody", hero.x, 1.4, hero.z, true);
  add("heroHead", hero.x, heroHeadY, hero.z, false);
  add("monsterFeet", monster.x, 0, monster.z, true);
  add("monsterBody", monster.x, Math.min(1.4, monHeadY * 0.55), monster.z, true);
  add("monsterHead", monster.x, monHeadY, monster.z, false);
  const ringPts = (cx: number, cz: number, r: number, name: string) => {
    add(`${name}E`, cx + r, 0, cz, true);
    add(`${name}W`, cx - r, 0, cz, true);
    add(`${name}N`, cx, 0, cz - r, true);
    add(`${name}S`, cx, 0, cz + r, true);
  };
  ringPts(hero.x, hero.z, 0.95, "heroRing");
  ringPts(monster.x, monster.z, monRingR, "monsterRing");
  ringPts(monster.x, monster.z, MELEE_RING_RADIUS, "reachRing");
  if (opts.moveMode) ringPts(hero.x, hero.z, MOVE_RADIUS_WORLD, "moveRing");

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    maxY = Math.max(maxY, p.y);
  }
  const look = {
    x: (minX + maxX) / 2,
    y: Math.min(1.6, Math.max(0.95, maxY * 0.36)),
    z: (minZ + maxZ) / 2,
  };
  const dir = CAM_VIEW_DIR;
  // Orthonormal basis for a camera at look + dir*d looking back at look.
  const fwd = { x: -dir.x, y: -dir.y, z: -dir.z };
  let right = { x: -fwd.z, y: 0, z: fwd.x }; // cross(fwd, +Y)
  const rl = Math.hypot(right.x, right.z) || 1;
  right = { x: right.x / rl, y: 0, z: right.z / rl };
  if (right.x < 0) { right = { x: -right.x, y: 0, z: -right.z }; } // keep +x to the right
  const up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  const tanHalf = Math.tan(fov / 2);
  const projectAll = (d: number): FramingPoint[] => {
    const pos = { x: look.x + dir.x * d, y: look.y + dir.y * d, z: look.z + dir.z * d };
    return pts.map((p) => {
      const vx = p.x - pos.x, vy = p.y - pos.y, vz = p.z - pos.z;
      const depth = vx * fwd.x + vy * fwd.y + vz * fwd.z;
      const px = vx * right.x + vy * right.y + vz * right.z;
      const py = vx * up.x + vy * up.y + vz * up.z;
      return {
        name: p.name,
        ndcX: depth > 0.01 ? px / depth / (tanHalf * aspect) : Infinity,
        ndcY: depth > 0.01 ? py / depth / tanHalf : Infinity,
        hard: p.hard,
      };
    });
  };
  const fits = (list: FramingPoint[]): boolean =>
    list.every((p) =>
      p.hard
        ? Math.abs(p.ndcX) <= HARD_NDC_X && p.ndcY <= HARD_NDC_TOP && p.ndcY >= HARD_NDC_BOTTOM
        : Math.abs(p.ndcX) <= SOFT_NDC_X && p.ndcY <= SOFT_NDC_TOP && p.ndcY >= SOFT_NDC_BOTTOM);
  let distance = 5.6;
  let projected = projectAll(distance);
  // Cap raised 30 -> 45 for the Dec 23 arena expansion: on a tall
  // portrait screen, combatants at opposite ends of the 12x12 board
  // (plus the 4.3-unit move ring) need more pull-back to both fit.
  while (!fits(projected) && distance < 45) {
    distance *= 1.045;
    projected = projectAll(distance);
  }
  return {
    position: {
      x: look.x + dir.x * distance,
      y: look.y + dir.y * distance,
      z: look.z + dir.z * distance,
    },
    lookAt: look,
    distance,
    points: projected,
  };
}

export interface ArenaAnchors {
  /** Screen px within the arena element, above the hero's head. */
  hero: { x: number; y: number };
  /** Screen px within the arena element, above the monster's head. */
  monster: { x: number; y: number };
  /** Hero body center (wheel menu anchor). */
  heroBody: { x: number; y: number };
}

export interface CombatArenaHandle {
  readonly element: HTMLElement;
  start(): void;
  pause(): void;
  resume(): void;
  dispose(): void;
  /** Attack lunge toward the opponent, then settle back. */
  lunge(side: "hero" | "monster"): void;
  /** Hit reaction: quick shake + red flash ring. */
  hurt(side: "hero" | "monster"): void;
  /** Death: topple over and sink slightly. */
  fall(side: "hero" | "monster"): void;
  /**
   * Sync combatant positions to arena-world targets (from gridToWorld).
   * Animated: the combatant glides with a walk bob and reports arrival
   * via onMoveArrived. `instant` teleports (fight setup). `inMelee`
   * recolors the monster's reach ring gold when the hero is in range.
   */
  syncPositions(
    hero: { x: number; z: number },
    monster: { x: number; z: number },
    opts?: { instant?: boolean; inMelee?: boolean },
  ): void;
  /** Move mode: show the hero's move-radius ring + the reach ring. */
  setMoveMode(active: boolean, inMelee: boolean): void;
  /**
   * Brief destination marker at an arena-world point (Dec 19 round 2):
   * gold for an exact tap destination, amber for a clamped one (the tap
   * was beyond range; this is where the hero will actually walk to),
   * red for the raw tap point of a clamped/denied tap.
   */
  tapMarker(point: { x: number; z: number }, kind: "exact" | "clamped" | "denied"): void;
}

export interface CombatArenaCallbacks {
  /** Hero tapped in the scene (raycast, generous hit cylinder). */
  onHeroTap(): void;
  /** Ground tapped: arena-world point of the tap (y=0 plane). */
  onGroundTap(point: { x: number; z: number }): void;
  /** A glide finished: the combatant reached its synced position. */
  onMoveArrived(side: "hero" | "monster"): void;
  /** Label/wheel anchor positions, reported every frame. */
  onAnchors(a: ArenaAnchors): void;
}

function mat(color: number, opts?: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
    ...opts,
  });
}

/**
 * Create the arena. Throws if GL init fails — the App catches and falls
 * back to the painted-art stage with the same labels/wheel/popups.
 */
export function createCombatArena(
  cb: CombatArenaCallbacks,
  look: HeroLook,
  monsterName: string,
  initial?: { hero: Pos; monster: Pos },
): CombatArenaHandle {
  const heroStart = gridToWorld(initial?.hero ?? { x: 5, y: 10 });
  const monsterStart = gridToWorld(initial?.monster ?? { x: 5, y: 1 });
  const HERO_POS = new THREE.Vector3(heroStart.x, 0, heroStart.z);
  const MONSTER_POS = new THREE.Vector3(monsterStart.x, 0, monsterStart.z);
  let disposed = false;
  let running = false;
  let rafId = 0;
  let lastNow = 0;
  let elapsed = 0;

  const root = document.createElement("div");
  root.className = "combat3d";

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(1, 1, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding; // r149 API, matches explore3d
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.touchAction = "manipulation";
  root.appendChild(renderer.domElement);

  /* ---------- scene / camera / lights (Thornwood dusk) ---------- */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1428);
  // Fog pushed back (was 20-55) so the expanded arena stays readable
  // when the fitted camera pulls far out on portrait screens.
  scene.fog = new THREE.Fog(0x1a1428, 26, 75);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 120);
  // Placeholder pose; the fitted framing (fitCombatCamera) snaps the
  // camera before the first frame and steers it every frame after.
  camera.position.set(0.05, 3.15, 6.5);
  camera.lookAt(0, 1.05, -0.45);

  scene.add(new THREE.HemisphereLight(0x8a7bd8, 0x1e2a1c, 0.8));
  const moonLight = new THREE.DirectionalLight(0xbdc8ff, 1.0);
  moonLight.position.set(-9, 14, 6);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.left = -9;
  moonLight.shadow.camera.right = 9;
  moonLight.shadow.camera.top = 9;
  moonLight.shadow.camera.bottom = -9;
  moonLight.shadow.camera.far = 40;
  scene.add(moonLight);
  const duskLight = new THREE.DirectionalLight(0xff9a5c, 0.32);
  duskLight.position.set(10, 5, -8);
  scene.add(duskLight);
  // Warm campfire-ish fill from camera side so faces read.
  const fill = new THREE.PointLight(0xffc98a, 0.55, 18, 1.6);
  fill.position.set(-2.5, 2.6, 5.5);
  scene.add(fill);

  /* ---------- sky: stars + moon ---------- */
  {
    const starGeo = new THREE.BufferGeometry();
    const pts: number[] = [];
    let seed = 1234567;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 260; i++) {
      const a = rnd() * Math.PI * 2;
      const e = 0.25 + rnd() * 1.1;
      const r = 48;
      pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r - 10);
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xcfd4ff, size: 0.14, fog: false, transparent: true, opacity: 0.85 }),
    );
    scene.add(stars);
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(2.1, 28),
      new THREE.MeshBasicMaterial({ color: 0xf2ead2, fog: false }),
    );
    moon.position.set(-11, 12.5, -34);
    moon.lookAt(camera.position);
    scene.add(moon);
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 28),
      new THREE.MeshBasicMaterial({ color: 0x8a7bd8, fog: false, transparent: true, opacity: 0.22 }),
    );
    halo.position.copy(moon.position).z -= 0.1;
    halo.lookAt(camera.position);
    scene.add(halo);
  }

  /* ---------- meadow ground + dirt patch + grass tufts ---------- */
  {
    const ground = new THREE.Mesh(new THREE.CircleGeometry(26, 36), mat(0x2c4630));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    // Worn dirt where the fight happens. Grew modestly (4.6 -> 5.0)
    // for the Dec 23 arena expansion — deliberately NOT as large as
    // the new 12x12 board, whose far corners and edges spill out onto
    // the grass, as Danny asked: room to move beyond the dirt circle.
    const dirt = new THREE.Mesh(new THREE.CircleGeometry(5.0, 28), mat(0x5a4632));
    dirt.rotation.x = -Math.PI / 2;
    dirt.position.set(0, 0.012, -0.3);
    dirt.scale.set(1, 1.25, 1);
    dirt.receiveShadow = true;
    scene.add(dirt);
    const dirtInner = new THREE.Mesh(new THREE.CircleGeometry(3.6, 24), mat(0x6b5638));
    dirtInner.rotation.x = -Math.PI / 2;
    dirtInner.position.set(0, 0.02, -0.3);
    dirtInner.scale.set(1, 1.25, 1);
    dirtInner.receiveShadow = true;
    scene.add(dirtInner);

    let seed = 987654;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    // Grass tufts (instanced cones) outside the dirt.
    const tuftGeo = new THREE.ConeGeometry(0.09, 0.42, 5);
    const tufts = new THREE.InstancedMesh(tuftGeo, mat(0x3f6b3a), 240);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let placed = 0;
    while (placed < 240) {
      const a = rnd() * Math.PI * 2;
      const r = 5.4 + rnd() * 11;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r - 0.3;
      if (z > 4.5 && Math.abs(x) < 4) continue; // keep camera foreground clear
      dummy.position.set(x, 0.18, z);
      dummy.rotation.set((rnd() - 0.5) * 0.35, rnd() * Math.PI, (rnd() - 0.5) * 0.35);
      const s = 0.7 + rnd() * 1.1;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      tufts.setMatrixAt(placed, dummy.matrix);
      col.setHSL(0.32 + rnd() * 0.05, 0.42, 0.24 + rnd() * 0.14);
      tufts.setColorAt(placed, col);
      placed++;
    }
    if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
    scene.add(tufts);

    // Mushrooms with pale caps, like the clearing.
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 6.0 + rnd() * 7;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r - 0.5;
      if (z > 3.5) continue;
      const s = 0.7 + rnd() * 0.9;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.24, 7), mat(0xe8e0d0));
      stem.position.set(x, 0.12 * s, z);
      stem.scale.setScalar(s);
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.17, 0.16, 9),
        mat(i % 3 === 0 ? 0xb84a6b : 0x8a6bb8),
      );
      cap.position.set(x, 0.3 * s, z);
      cap.scale.setScalar(s);
      cap.castShadow = true;
      scene.add(stem, cap);
    }

    // Rocks.
    for (let i = 0; i < 10; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 7.5 + rnd() * 7;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + rnd() * 0.55, 0), mat(0x5c5470));
      rock.position.set(Math.cos(a) * r, 0.16, Math.sin(a) * r - 1);
      rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);
    }
  }

  /* ---------- pine ring ---------- */
  {
    let seed = 24680;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const spots: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + rnd() * 0.12;
      const r = 13.5 + rnd() * 7;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r - 2;
      if (z > 6) continue; // nothing between camera and fight
      spots.push({ x, z, s: 0.85 + rnd() * 0.9 });
    }
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 1.6, 7);
    const coneGeo = new THREE.ConeGeometry(1.55, 3.6, 8);
    const cone2Geo = new THREE.ConeGeometry(1.1, 2.8, 8);
    const trunks = new THREE.InstancedMesh(trunkGeo, mat(0x4a3421), spots.length);
    const cones = new THREE.InstancedMesh(coneGeo, mat(0xffffff), spots.length);
    const cones2 = new THREE.InstancedMesh(cone2Geo, mat(0xffffff), spots.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    spots.forEach((p, i) => {
      dummy.rotation.set(0, rnd() * Math.PI, 0);
      dummy.scale.setScalar(p.s);
      dummy.position.set(p.x, 0.8 * p.s, p.z);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.y = (1.6 + 1.8) * p.s;
      dummy.updateMatrix();
      cones.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.36 + rnd() * 0.04, 0.4, 0.16 + rnd() * 0.1);
      cones.setColorAt(i, col);
      dummy.position.y = (1.6 + 3.4) * p.s;
      dummy.updateMatrix();
      cones2.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.36 + rnd() * 0.04, 0.42, 0.2 + rnd() * 0.1);
      cones2.setColorAt(i, col);
    });
    if (cones.instanceColor) cones.instanceColor.needsUpdate = true;
    if (cones2.instanceColor) cones2.instanceColor.needsUpdate = true;
    cones.castShadow = true;
    scene.add(trunks, cones, cones2);
  }

  /* ---------- fireflies ---------- */
  let fireflies: THREE.Points;
  let fireflyBase: Float32Array;
  {
    const N = 60;
    fireflyBase = new Float32Array(N * 3);
    const pos = new Float32Array(N * 3);
    let seed = 13579;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < N; i++) {
      fireflyBase[i * 3] = (rnd() - 0.5) * 18;
      fireflyBase[i * 3 + 1] = 0.5 + rnd() * 2.6;
      fireflyBase[i * 3 + 2] = -8 + rnd() * 12;
    }
    pos.set(fireflyBase);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    fireflies = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0xffe9a3, size: 0.09, transparent: true, opacity: 0.85,
        depthWrite: false,
      }),
    );
    scene.add(fireflies);
  }

  /* ---------- combatants ---------- */
  const hero = buildHeroAvatar(look);
  hero.group.position.copy(HERO_POS);
  // Face the monster (avatar faces +z at rotation 0). Yaws are mutable:
  // combatants turn to face each other again after every glide.
  let heroYaw = Math.atan2(MONSTER_POS.x - HERO_POS.x, MONSTER_POS.z - HERO_POS.z);
  hero.group.rotation.y = heroYaw;
  scene.add(hero.group);

  const monster = buildMonsterAvatar(monsterName);
  // Goblins/wolves read small at arena distance; scale up a touch
  // (owlbears need no help looming).
  const monsterScale = monsterName === "Owlbear" ? 1.05 : monsterName === "Dire Wolf" ? 1.22 : 1.3;
  monster.group.scale.setScalar(monsterScale);
  monster.labelHeight *= monsterScale;
  monster.group.position.copy(MONSTER_POS);
  let monsterYaw = Math.atan2(HERO_POS.x - MONSTER_POS.x, HERO_POS.z - MONSTER_POS.z);
  monster.group.rotation.y = monsterYaw;
  scene.add(monster.group);

  // Gold ring under the hero (tap target affordance), red under monster.
  const ring = (pos: THREE.Vector3, color: number, r: number) => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.09, r, 36),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(pos.x, 0.03, pos.z);
    scene.add(m);
    return m;
  };
  const heroRing = ring(HERO_POS, 0xd4af37, 0.95);
  const MONSTER_RING_R = monsterName === "Owlbear" ? 1.5 : 1.1;
  const monsterRing = ring(MONSTER_POS, 0xc0392b, MONSTER_RING_R);

  /* ---------- move-mode rings (grid-free movement) ---------- */
  // Move-radius ring around the hero: every point inside it is a legal
  // tap destination this round. Reach ring around the monster: gold
  // when the hero stands in melee range, ember red when not.
  const flatRing = (rIn: number, rOut: number, color: number, opacity: number) => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(rIn, rOut, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.035;
    m.visible = false;
    scene.add(m);
    return m;
  };
  const moveRing = flatRing(MOVE_RADIUS_WORLD - 0.055, MOVE_RADIUS_WORLD + 0.055, 0xd4af37, 0.9);
  const moveDisc = new THREE.Mesh(
    new THREE.CircleGeometry(MOVE_RADIUS_WORLD, 48),
    new THREE.MeshBasicMaterial({ color: 0xd4af37, transparent: true, opacity: 0.07, depthWrite: false }),
  );
  moveDisc.rotation.x = -Math.PI / 2;
  moveDisc.position.y = 0.03;
  moveDisc.visible = false;
  scene.add(moveDisc);
  const reachRing = flatRing(MELEE_RING_RADIUS - 0.05, MELEE_RING_RADIUS + 0.05, 0xc0392b, 0.55);
  reachRing.visible = true; // the reach ring is a standing affordance
  let moveModeOn = false;
  let inMeleeNow = false;
  function paintReachRing(): void {
    const matR = reachRing.material as THREE.MeshBasicMaterial;
    matR.color.setHex(inMeleeNow ? 0x7be495 : 0xe0563a);
    matR.opacity = moveModeOn ? 0.95 : inMeleeNow ? 0.8 : 0.5;
  }
  paintReachRing();


  // Invisible fat cylinder so tapping the hero is forgiving on a phone.
  // Radius kept close to the model (0.72): the old 1.05 cylinder covered
  // so much of the nearby ground in screen space that ground taps next
  // to the hero raycast as hero taps — in move mode that silently
  // CANCELLED the move (Dec 19 round-2 diagnosis).
  const heroHit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.72, 3.0, 10),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  heroHit.position.set(HERO_POS.x, 1.5, HERO_POS.z);
  scene.add(heroHit);

  /* ---------- animation state ---------- */
  interface Anim {
    kind: "lunge" | "hurt" | "fall";
    side: "hero" | "monster";
    t: number;
    dur: number;
  }
  const anims: Anim[] = [];
  const fallen = { hero: false, monster: false };
  const basePos = { hero: HERO_POS.clone(), monster: MONSTER_POS.clone() };
  const groupOf = (side: "hero" | "monster") => (side === "hero" ? hero.group : monster.group);

  /* ---------- fitted camera (Dec 19 round 2) ----------
   * The camera pose is recomputed from the combatants' CURRENT base
   * positions every frame via fitCombatCamera and lerped toward, so
   * both fighters, their rings and label anchors stay framed with
   * margin at fight start, after glides, and in move mode (where the
   * whole move ring must fit). resize() snaps instead of lerping,
   * because an aspect change is a discrete jump. */
  const camCur = {
    pos: new THREE.Vector3(0.05, 3.15, 6.5),
    look: new THREE.Vector3(0, 1.05, -0.45),
  };
  const camGoal = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  function computeFraming(): CombatFraming {
    return fitCombatCamera(
      { x: basePos.hero.x, z: basePos.hero.z },
      { x: basePos.monster.x, z: basePos.monster.z },
      {
        aspect: camera.aspect || 1,
        moveMode: moveModeOn,
        monsterLabelHeight: monster.labelHeight,
        monsterRingRadius: MONSTER_RING_R,
      },
    );
  }
  function snapCamera(): void {
    const f = computeFraming();
    camCur.pos.set(f.position.x, f.position.y, f.position.z);
    camCur.look.set(f.lookAt.x, f.lookAt.y, f.lookAt.z);
    camGoal.pos.copy(camCur.pos);
    camGoal.look.copy(camCur.look);
    camera.position.copy(camCur.pos);
    camera.lookAt(camCur.look);
  }
  function steerCamera(dt: number): void {
    const f = computeFraming();
    camGoal.pos.set(f.position.x, f.position.y, f.position.z);
    camGoal.look.set(f.lookAt.x, f.lookAt.y, f.lookAt.z);
    const k = dt > 0 ? 1 - Math.exp(-dt * 3.2) : 0;
    camCur.pos.lerp(camGoal.pos, k);
    camCur.look.lerp(camGoal.look, k);
    camera.position.copy(camCur.pos);
    camera.lookAt(camCur.look);
  }

  /* ---------- tap destination markers (Dec 19 round 2) ---------- */
  interface TapMarker { group: THREE.Group; mats: THREE.MeshBasicMaterial[]; t: number; dur: number; baseScale: number }
  const tapMarkers: TapMarker[] = [];
  function tapMarker(point: { x: number; z: number }, kind: "exact" | "clamped" | "denied"): void {
    if (disposed) return;
    const color = kind === "exact" ? 0xd4af37 : kind === "clamped" ? 0xffb02e : 0xe0563a;
    const group = new THREE.Group();
    const mats: THREE.MeshBasicMaterial[] = [];
    const mkMat = (opacity: number) => {
      const m = new THREE.MeshBasicMaterial({
        color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
      });
      mats.push(m);
      return m;
    };
    const ringM = new THREE.Mesh(new THREE.RingGeometry(0.27, 0.36, 36), mkMat(0.95));
    ringM.rotation.x = -Math.PI / 2;
    const dotM = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), mkMat(0.9));
    dotM.rotation.x = -Math.PI / 2;
    dotM.position.y = 0.002;
    group.add(ringM, dotM);
    group.position.set(point.x, 0.045, point.z);
    const baseScale = kind === "denied" ? 0.7 : 1;
    group.scale.setScalar(baseScale);
    scene.add(group);
    tapMarkers.push({ group, mats, t: 0, dur: kind === "denied" ? 0.75 : 1.1, baseScale });
    if (!running) renderFrame(0);
  }
  function tickTapMarkers(dt: number): void {
    for (let i = tapMarkers.length - 1; i >= 0; i--) {
      const m = tapMarkers[i];
      m.t += dt;
      const k = Math.min(1, m.t / m.dur);
      const fade = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      for (const mat of m.mats) mat.opacity = 0.95 * Math.max(0, fade);
      m.group.scale.setScalar(m.baseScale * (0.85 + 0.3 * k));
      if (k >= 1) {
        scene.remove(m.group);
        m.group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
        });
        for (const mat of m.mats) mat.dispose();
        tapMarkers.splice(i, 1);
      }
    }
  }
  const toward = (side: "hero" | "monster") => {
    const from = basePos[side];
    const to = basePos[side === "hero" ? "monster" : "hero"];
    return new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize();
  };

  function startAnim(kind: Anim["kind"], side: "hero" | "monster"): void {
    if (disposed) return;
    if (kind === "fall") fallen[side] = true;
    // A fresh lunge/hurt replaces a stale one on the same side.
    for (let i = anims.length - 1; i >= 0; i--) {
      if (anims[i].side === side && anims[i].kind !== "fall") anims.splice(i, 1);
    }
    anims.push({ kind, side, t: 0, dur: kind === "lunge" ? 0.55 : kind === "hurt" ? 0.45 : 0.9 });
    if (running) return;
    // Arena may be paused (sheet open); still render the beat once.
    renderFrame(0);
  }

  /* ---------- sizing ---------- */
  function resize(): void {
    const w = root.clientWidth || 1;
    const h = root.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    // Aspect jumps are discrete (rotation, viewer zoom): re-fit at once.
    snapCamera();
  }
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  ro?.observe(root);

  /* ---------- glides (position sync) ---------- */
  interface Glide {
    side: "hero" | "monster";
    from: THREE.Vector3;
    to: THREE.Vector3;
    t: number;
    dur: number;
  }
  const glides: Glide[] = [];
  function faceEachOther(): void {
    heroYaw = Math.atan2(basePos.monster.x - basePos.hero.x, basePos.monster.z - basePos.hero.z);
    monsterYaw = Math.atan2(basePos.hero.x - basePos.monster.x, basePos.hero.z - basePos.monster.z);
  }
  function syncPositions(
    heroT: { x: number; z: number },
    monsterT: { x: number; z: number },
    opts?: { instant?: boolean; inMelee?: boolean },
  ): void {
    if (disposed) return;
    if (opts && typeof opts.inMelee === "boolean") {
      inMeleeNow = opts.inMelee;
      paintReachRing();
    }
    const targets = { hero: heroT, monster: monsterT };
    (["hero", "monster"] as const).forEach((side) => {
      const target = new THREE.Vector3(targets[side].x, 0, targets[side].z);
      const cur = basePos[side];
      if (cur.distanceTo(target) < 0.001) return;
      for (let i = glides.length - 1; i >= 0; i--) if (glides[i].side === side) glides.splice(i, 1);
      if (opts?.instant) {
        cur.copy(target);
        const grp = groupOf(side);
        grp.position.x = target.x;
        grp.position.z = target.z;
      } else {
        const dist = cur.distanceTo(target);
        glides.push({ side, from: cur.clone(), to: target, t: 0, dur: Math.min(1.25, Math.max(0.35, dist / 2.4)) });
      }
    });
    faceEachOther();
    if (!running) renderFrame(0);
  }
  function setMoveMode(active: boolean, inMelee: boolean): void {
    moveModeOn = active;
    inMeleeNow = inMelee;
    moveRing.visible = active;
    moveDisc.visible = active;
    paintReachRing();
    if (!running && !disposed) renderFrame(0);
  }

  /* ---------- tap handling (raycast hero / ground) ---------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundMathPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const groundHit = new THREE.Vector3();
  function onPointerDown(ev: PointerEvent): void {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const pt = raycaster.ray.intersectPlane(groundMathPlane, groundHit);
    // Move mode (Dec 19 round 2): a ground tap away from the hero's own
    // feet is a MOVE ORDER, full stop. The hero hit-cylinder used to be
    // tested first, so taps on the ground near the hero (a huge screen
    // area at the old framing) raycast through the invisible cylinder,
    // fired onHeroTap, and silently cancelled move mode — the hero
    // "couldn't move". Only a tap landing within 0.6 world units of the
    // hero's base still counts as a hero tap while moving.
    if (moveModeOn && pt) {
      const dx = pt.x - hero.group.position.x;
      const dz = pt.z - hero.group.position.z;
      if (dx * dx + dz * dz > 0.36) {
        cb.onGroundTap({ x: pt.x, z: pt.z });
        return;
      }
    }
    const hits = raycaster.intersectObject(heroHit, false);
    if (hits.length) {
      cb.onHeroTap();
      return;
    }
    if (pt) cb.onGroundTap({ x: pt.x, z: pt.z });
    else cb.onGroundTap({ x: 0, z: 0 });
  }
  renderer.domElement.addEventListener("pointerdown", onPointerDown);

  /* ---------- anchors for DOM labels/wheel ---------- */
  const proj = new THREE.Vector3();
  function project(p: THREE.Vector3): { x: number; y: number } {
    proj.copy(p).project(camera);
    const w = root.clientWidth || 1;
    const h = root.clientHeight || 1;
    return { x: ((proj.x + 1) / 2) * w, y: ((1 - proj.y) / 2) * h };
  }
  function reportAnchors(): void {
    const heroHead = hero.group.position.clone();
    heroHead.y += 2.85;
    const heroBody = hero.group.position.clone();
    heroBody.y += 1.25;
    const monHead = monster.group.position.clone();
    monHead.y += monster.labelHeight;
    cb.onAnchors({
      hero: project(heroHead),
      monster: project(monHead),
      heroBody: project(heroBody),
    });
  }

  /* ---------- frame ---------- */
  function renderFrame(dt: number): void {
    elapsed += dt;
    const t = elapsed;

    // Idle life: breathing bob, prop sway, glow pulse, ring pulse.
    if (!fallen.hero) {
      hero.group.position.y = Math.abs(Math.sin(t * 2.1)) * 0.045;
      hero.prop.rotation.x = Math.sin(t * 2.1) * 0.07;
      if (hero.glowMat) hero.glowMat.emissiveIntensity = 1.6 + Math.sin(t * 3.2) * 0.55;
    }
    if (!fallen.monster) {
      monster.group.position.y = Math.abs(Math.sin(t * 1.7 + 1.3)) * monster.bobAmp;
    }
    const pulse = 0.62 + Math.sin(t * 3.4) * 0.22;
    (heroRing.material as THREE.MeshBasicMaterial).opacity = fallen.hero ? 0.15 : pulse;
    (monsterRing.material as THREE.MeshBasicMaterial).opacity = fallen.monster ? 0.15 : pulse * 0.9;

    // Fireflies drift.
    const posAttr = fireflies.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setXYZ(
        i,
        fireflyBase[i * 3] + Math.sin(t * 0.7 + i * 1.7) * 0.6,
        fireflyBase[i * 3 + 1] + Math.sin(t * 1.1 + i * 2.3) * 0.3,
        fireflyBase[i * 3 + 2] + Math.cos(t * 0.55 + i * 1.3) * 0.6,
      );
    }
    posAttr.needsUpdate = true;

    // Action animations, layered over idle.
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      const grp = groupOf(a.side);
      if (a.kind === "lunge") {
        // Dart 55% of the way to the foe and back, with a hop.
        const reach = Math.sin(k * Math.PI);
        const dir = toward(a.side);
        const dist = basePos.hero.distanceTo(basePos.monster) * 0.52;
        grp.position.x = basePos[a.side].x + dir.x * dist * reach;
        grp.position.z = basePos[a.side].z + dir.z * dist * reach;
        grp.position.y += Math.sin(k * Math.PI) * 0.32;
        grp.rotation.x = reach * 0.22;
      } else if (a.kind === "hurt") {
        const shake = Math.sin(k * Math.PI * 6) * (1 - k) * 0.09;
        const dir = toward(a.side);
        grp.position.x = basePos[a.side].x - dir.x * 0.22 * Math.sin(k * Math.PI) + shake;
        grp.position.z = basePos[a.side].z - dir.z * 0.22 * Math.sin(k * Math.PI);
        grp.rotation.z = shake * 1.6;
      } else {
        // Fall: topple backward, settle on the ground.
        const ease = 1 - Math.pow(1 - k, 3);
        grp.rotation.x = -ease * (Math.PI / 2 - 0.12);
        grp.position.y = ease * 0.12;
      }
      if (k >= 1) {
        if (a.kind !== "fall") {
          grp.position.x = basePos[a.side].x;
          grp.position.z = basePos[a.side].z;
          grp.rotation.x = 0;
          grp.rotation.z = 0;
        }
        anims.splice(i, 1);
      }
    }

    // Glides: walk the combatant to its synced position with a bob,
    // then report arrival (the App reopens the wheel for move-then-attack).
    for (let i = glides.length - 1; i >= 0; i--) {
      const g = glides[i];
      g.t += dt;
      const k = Math.min(1, g.t / g.dur);
      const ease = k * k * (3 - 2 * k);
      basePos[g.side].lerpVectors(g.from, g.to, ease);
      const grp = groupOf(g.side);
      grp.position.x = basePos[g.side].x;
      grp.position.z = basePos[g.side].z;
      if (!fallen[g.side]) grp.position.y += Math.abs(Math.sin(k * Math.PI * 5)) * 0.07;
      if (k >= 1) {
        glides.splice(i, 1);
        if (!disposed) cb.onMoveArrived(g.side);
      }
    }
    faceEachOther();
    // Turn to face the opponent (smoothly), monster keeps its sway.
    const yawLerp = (cur: number, target: number) => {
      let d = target - cur;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return cur + d * Math.min(1, dt * 7 + 0.02);
    };
    if (!fallen.hero) hero.group.rotation.y = yawLerp(hero.group.rotation.y, heroYaw);
    if (!fallen.monster) monster.group.rotation.y = yawLerp(monster.group.rotation.y, monsterYaw + Math.sin(t * 0.9) * 0.06);

    // Rings + hero hit cylinder ride with their combatants.
    heroHit.position.set(hero.group.position.x, 1.5, hero.group.position.z);
    heroRing.position.set(hero.group.position.x, 0.03, hero.group.position.z);
    moveRing.position.set(hero.group.position.x, 0.035, hero.group.position.z);
    moveDisc.position.set(hero.group.position.x, 0.03, hero.group.position.z);
    monsterRing.position.set(monster.group.position.x, 0.03, monster.group.position.z);
    reachRing.position.set(monster.group.position.x, 0.035, monster.group.position.z);

    // Fitted camera + tap markers ride on top of everything else.
    steerCamera(dt);
    tickTapMarkers(dt);

    renderer.render(scene, camera);
    reportAnchors();
  }

  function loop(now: number): void {
    if (!running || disposed) return;
    const dt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 0.016);
    lastNow = now;
    renderFrame(dt);
    rafId = requestAnimationFrame(loop);
  }

  // First fitted pose (aspect 1 until start()->resize() snaps the real one).
  snapCamera();

  return {
    element: root,
    start() {
      if (disposed || running) return;
      resize();
      running = true;
      lastNow = 0;
      rafId = requestAnimationFrame(loop);
    },
    pause() {
      running = false;
      cancelAnimationFrame(rafId);
    },
    resume() {
      if (disposed || running) return;
      resize();
      running = true;
      lastNow = 0;
      rafId = requestAnimationFrame(loop);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      running = false;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      scene.traverse((o) => {
        const meshObj = o as THREE.Mesh;
        if (meshObj.geometry) meshObj.geometry.dispose();
        const m = meshObj.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) m.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      root.remove();
    },
    lunge: (side) => startAnim("lunge", side),
    hurt: (side) => startAnim("hurt", side),
    fall: (side) => startAnim("fall", side),
    syncPositions,
    setMoveMode,
    tapMarker,
  };
}
