// 3D exploration layer ("Thornwood Clearing") — presentation only.
//
// This module renders the walkable clearing and reports what the player
// does (distance walked, stepping into the encounter ring, approaching
// the minstrel) through callbacks. It knows nothing about the game
// engine, journal, or combat: src/ui/app.ts owns all game state and
// decides what those events mean. Game logic in src/game/ is untouched.
//
// The App keeps one ExploreHandle alive across combat (detach element,
// pause; reattach, resume) so the player returns to the exact spot they
// left. If WebGL is unavailable, exploreSupported() is false and the App
// falls back to the 2D Walk screen — never a dead game.
//
// Scene ported faithfully from prototype-3d/source.html (Three.js r149,
// validated on Danny's Galaxy S21 FE), plus three event props (trapped
// chest / dragon fountain / ancient runes), a trail loop joining the
// landmarks, a movable encounter ring, and prop highlight markers.
// Styling lives in style.css under .explore3d / .explore-* classes.

import * as THREE from "three";

export type EventKind = "chest" | "fountain" | "runes";

export interface ExploreCallbacks {
  /** World meters actually moved since the last call (chunked, ~1m+). */
  onDistance(worldMeters: number): void;
  /** Player stepped into the active encounter ring (fires once per activation). */
  onEncounterZoneEntered(): void;
  /** Player came within earshot of the minstrel (re-arms after leaving). */
  onNpcApproach(): void;
}

export interface ExploreHandle {
  /** Container element; the App attaches/detaches it between screens. */
  readonly element: HTMLElement;
  /** Begin the render loop (idempotent). */
  start(): void;
  /** Stop the render loop — combat, overlay, hidden tab (idempotent). */
  pause(): void;
  /** Resume after pause() (idempotent). */
  resume(): void;
  /** Release GL resources and listeners. Terminal. */
  dispose(): void;
  /** Show/hide the encounter ring near the player. */
  setEncounterActive(active: boolean): void;
  /** Glow-marker over an event prop (chest/fountain/runes), or clear. */
  highlightEvent(kind: EventKind | null): void;
  /** Transient message over the scene. */
  toast(html: string, danger?: boolean, ms?: number): void;
  /** HUD distance readout (game meters, owned by the App). */
  setHudDistance(gameMeters: number, nextCheckpoint: number): void;
}

/** WebGL capability probe. Cached; never throws; safe without a DOM. */
let supportedCache: boolean | null = null;
export function exploreSupported(): boolean {
  if (supportedCache !== null) return supportedCache;
  let ok = false;
  try {
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      const ctx = (canvas.getContext("webgl2") ??
        canvas.getContext("webgl") ??
        canvas.getContext("experimental-webgl" as "webgl")) as
        | WebGLRenderingContext
        | null;
      ok = ctx !== null;
      if (ctx) {
        // Release the probe context so it doesn't count against the
        // browser's small pool of live WebGL contexts.
        const ext = ctx.getExtension("WEBGL_lose_context");
        if (ext) ext.loseContext();
      }
    }
  } catch {
    ok = false;
  }
  supportedCache = ok;
  return ok;
}

/* ---------- world layout constants (meters; north = -z) ---------- */

const BOUNDARY_R = 50;
const ENCOUNTER_R = 2.6;
const PLAYER_SPEED = 6.2;
const NPC_POS = { x: 1.9, z: 0.6 };
const NPC_APPROACH_R = 2.6;
const NPC_REARM_R = 4.2;
const HIGHLIGHT_SECONDS = 25;

interface EventPropSpot {
  x: number;
  z: number;
  /** Highlight ring radius around the prop. */
  ringR: number;
  /** Highlight marker height above the prop. */
  markerY: number;
}

const EVENT_PROPS: Record<EventKind, EventPropSpot> = {
  // Beside the spawn->campfire trail, east side.
  chest: { x: 4.8, z: 8.5, ringR: 1.7, markerY: 2.3 },
  // West clearing, on the trail loop between cottage and spawn.
  fountain: { x: -13.5, z: 8.5, ringR: 3.0, markerY: 3.8 },
  // East clearing, on the trail loop between spawn and the stones.
  runes: { x: 15.5, z: 6.0, ringR: 2.0, markerY: 4.6 },
};

function div(cls: string, parent: HTMLElement, text?: string): HTMLDivElement {
  const d = document.createElement("div");
  d.className = cls;
  if (text !== undefined) d.textContent = text;
  parent.appendChild(d);
  return d;
}

/** Create the 3D exploration view. Throws if GL init fails. */
export function createExplore(cb: ExploreCallbacks): ExploreHandle {
  let disposed = false;
  let running = false;
  let rafId = 0;
  let lastNow = 0;
  let elapsed = 0; // seconds of running time (frozen while paused)

  /* ---------- DOM ---------- */
  const root = document.createElement("div");
  root.className = "explore3d";
  root.style.touchAction = "none";

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch (e) {
    throw e instanceof Error ? e : new Error("WebGL init failed");
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(1, 1, false); // real size set on start()/resize
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding; // r149 API
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  root.appendChild(renderer.domElement);

  const hud = div("explore-hud", root);
  const distEl = div("explore-dist", hud, "Distance: 0 m");
  const cpEl = div("explore-cp", hud, "Next checkpoint: 100 m");
  const fpsEl = div("explore-fps", hud, "");
  const toastEl = div("explore-toast", root);
  const joyEl = div("explore-joy", root);
  div("explore-joy-label", joyEl, "Move");
  const knobEl = div("explore-joy-knob", joyEl);
  const hintEl = div("explore-hint", root);
  hintEl.innerHTML = "Left thumb to walk<br>Drag to look around";

  /* ---------- scene / camera / lights ---------- */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1428);
  scene.fog = new THREE.Fog(0x1a1428, 34, 96);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 220);

  scene.add(new THREE.HemisphereLight(0x8a7bd8, 0x1e2a1c, 0.75));
  const moonLight = new THREE.DirectionalLight(0xbdc8ff, 0.95);
  moonLight.position.set(-26, 38, -18);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.left = -36;
  moonLight.shadow.camera.right = 36;
  moonLight.shadow.camera.top = 36;
  moonLight.shadow.camera.bottom = -36;
  moonLight.shadow.camera.far = 110;
  moonLight.shadow.bias = -0.0006;
  scene.add(moonLight);
  const duskLight = new THREE.DirectionalLight(0xff9a5c, 0.28);
  duskLight.position.set(30, 9, 26);
  scene.add(duskLight);

  /* ---------- helpers ---------- */
  function mat(
    color: number,
    opts?: THREE.MeshStandardMaterialParameters,
  ): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.92,
      metalness: 0,
      ...opts,
    });
  }
  function rand(a: number, b: number): number {
    return a + Math.random() * (b - a);
  }
  interface Collider {
    x: number;
    z: number;
    r: number;
  }
  const colliders: Collider[] = [];
  function addCollider(x: number, z: number, r: number): void {
    colliders.push({ x, z, r });
  }

  /* ---------- sky: stars + moon disc ---------- */
  {
    const n = 700;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.acos(rand(0.12, 1));
      const r = 180;
      pos[i * 3] = Math.cos(a) * Math.sin(e) * r;
      pos[i * 3 + 1] = Math.cos(e) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.sin(e) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    scene.add(
      new THREE.Points(
        g,
        new THREE.PointsMaterial({
          color: 0xcfd4ff,
          size: 1.15,
          sizeAttenuation: false,
          fog: false,
          transparent: true,
          opacity: 0.85,
        }),
      ),
    );
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(7, 32),
      new THREE.MeshBasicMaterial({ color: 0xf2ead2, fog: false }),
    );
    disc.position.set(-72, 88, -118);
    disc.lookAt(0, 0, 0);
    scene.add(disc);
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(11.5, 32),
      new THREE.MeshBasicMaterial({
        color: 0x8a7bd8,
        fog: false,
        transparent: true,
        opacity: 0.18,
      }),
    );
    halo.position.copy(disc.position).multiplyScalar(0.99);
    halo.lookAt(0, 0, 0);
    scene.add(halo);
  }

  /* ---------- ground ---------- */
  {
    const geo = new THREE.CircleGeometry(64, 72, 0, Math.PI * 2);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(p.count * 3);
    const cA = new THREE.Color(0x2c4630);
    const cB = new THREE.Color(0x1d3325);
    const cC = new THREE.Color(0x3a5a34);
    const tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const d = Math.sqrt(x * x + z * z);
      const n =
        0.5 + 0.5 * Math.sin(x * 0.55 + z * 0.35) * Math.cos(z * 0.5 - x * 0.22);
      tmp.copy(cB).lerp(cA, n);
      if (Math.random() < 0.06) tmp.lerp(cC, 0.7);
      if (d > 50) tmp.multiplyScalar(0.55);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const ground = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    );
    ground.receiveShadow = true;
    scene.add(ground);
  }

  /* ---------- dirt trail ----------
   * Prototype spurs (spawn->fire->cottage/stones) plus a loop around the
   * clearing joining cottage, fountain, spawn/signpost, chest, runes,
   * stones, and back north to the cottage — so walking laps the clearing
   * instead of pacing one spur. One shared material; strips are nudged
   * up a hair each so overlaps don't z-fight. */
  const dirtMat = mat(0x6b5638, { roughness: 1 });
  let pathY = 0.02;
  function pathStrip(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    w: number,
  ): void {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.sqrt(dx * dx + dz * dz);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), dirtMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(dx, dz) + Math.PI;
    pathY += 0.0015;
    m.position.set((x1 + x2) / 2, pathY, (z1 + z2) / 2);
    m.receiveShadow = true;
    scene.add(m);
  }
  // Prototype spurs.
  pathStrip(0, 17, 0, 3.4, 2.4); // spawn -> campfire
  pathStrip(0, 3.4, -8.6, -3.4, 2.0); // campfire -> cottage
  pathStrip(0, 3.4, 11.4, -9.6, 2.0); // campfire -> standing stones
  // Loop: cottage -> fountain -> spawn -> chest -> runes -> stones.
  pathStrip(-8.6, -3.4, -12.9, 6.3, 1.9); // cottage -> fountain rim
  pathStrip(-12.9, 6.3, -6.5, 12.5, 1.9);
  pathStrip(-6.5, 12.5, 0, 15.2, 1.9);
  pathStrip(0, 15.2, 4.2, 9.6, 1.9); // past the chest
  pathStrip(4.2, 9.6, 14.4, 6.9, 1.9); // chest -> runes
  pathStrip(14.4, 6.9, 12.6, -6.5, 1.9); // runes -> stones (east side)
  // North arc: stones -> cottage, closing the loop.
  pathStrip(11.4, -11.5, 2.0, -17.5, 1.9);
  pathStrip(2.0, -17.5, -8.0, -12.5, 1.9);
  pathStrip(-8.0, -12.5, -10.5, -8.0, 1.9);

  /* ---------- trees (instanced) ---------- */
  {
    interface TreeSpot {
      x: number;
      z: number;
      s: number;
      solid?: boolean;
    }
    const treeSpots: TreeSpot[] = [];
    for (let i = 0; i < 210; i++) {
      // dense ring = the thornwood wall
      const a = Math.random() * Math.PI * 2;
      const r = rand(27, 60);
      treeSpots.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, s: rand(0.9, 1.7) });
    }
    const inner: Array<[number, number]> = [
      [-19, 6], [-16, -14], [19, 8], [21, -4], [-7, 15],
      [9, 16], [16, 15], [-21, -5], [6, -19], [-4, -21],
    ];
    for (const p of inner) {
      treeSpots.push({
        x: p[0] + rand(-1.5, 1.5),
        z: p[1] + rand(-1.5, 1.5),
        s: rand(0.85, 1.25),
        solid: true,
      });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 1.6, 6);
    const coneGeo = new THREE.ConeGeometry(1.55, 3.6, 8);
    const cone2Geo = new THREE.ConeGeometry(1.05, 2.6, 8);
    const trunks = new THREE.InstancedMesh(trunkGeo, mat(0x4a3421), treeSpots.length);
    const cones = new THREE.InstancedMesh(coneGeo, mat(0xffffff), treeSpots.length);
    const cones2 = new THREE.InstancedMesh(cone2Geo, mat(0xffffff), treeSpots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const col = new THREE.Color();
    treeSpots.forEach((t, i) => {
      e.set(rand(-0.03, 0.03), Math.random() * Math.PI * 2, rand(-0.03, 0.03));
      q.setFromEuler(e);
      sc.set(t.s, t.s, t.s);
      v.set(t.x, 0.8 * t.s, t.z);
      m4.compose(v, q, sc);
      trunks.setMatrixAt(i, m4);
      v.set(t.x, (1.6 + 1.8) * t.s, t.z);
      m4.compose(v, q, sc);
      cones.setMatrixAt(i, m4);
      v.set(t.x, (1.6 + 3.4) * t.s, t.z);
      m4.compose(v, q, sc);
      cones2.setMatrixAt(i, m4);
      col.setHSL(rand(0.36, 0.44), rand(0.38, 0.55), rand(0.13, 0.22));
      cones.setColorAt(i, col);
      col.offsetHSL(0, 0, 0.035);
      cones2.setColorAt(i, col);
      if (t.solid) addCollider(t.x, t.z, 0.55);
    });
    for (const m of [trunks, cones, cones2]) {
      m.castShadow = true;
      m.receiveShadow = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      scene.add(m);
    }
  }

  /* ---------- rocks + grass tufts + mushrooms (instanced) ---------- */
  {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();

    // Keep random rocks out of the landmarks / spawn / props.
    const rockAvoid: Collider[] = [
      { x: 0, z: 15.5, r: 3 },
      { x: 0, z: 1.2, r: 3 },
      { x: -11.5, z: -5.5, r: 5.5 },
      { x: 13.5, z: -11.5, r: 5 },
      { x: EVENT_PROPS.chest.x, z: EVENT_PROPS.chest.z, r: 2 },
      { x: EVENT_PROPS.fountain.x, z: EVENT_PROPS.fountain.z, r: 3.4 },
      { x: EVENT_PROPS.runes.x, z: EVENT_PROPS.runes.z, r: 2.4 },
    ];
    const rocks = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      mat(0x5c5470, { flatShading: true }),
      42,
    );
    for (let i = 0; i < 42; i++) {
      let x = 0;
      let z = 0;
      for (let tries = 0; tries < 8; tries++) {
        const a = Math.random() * Math.PI * 2;
        const r = rand(9, 52);
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
        if (!rockAvoid.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r)) break;
      }
      const s = rand(0.25, 1.15);
      e.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      q.setFromEuler(e);
      v.set(x, s * 0.35, z);
      sc.set(s, s * rand(0.6, 0.9), s);
      m4.compose(v, q, sc);
      rocks.setMatrixAt(i, m4);
    }
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    scene.add(rocks);

    const tufts = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.16, 0.55, 5),
      mat(0x3f6b3a),
      260,
    );
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 30;
      const s = rand(0.7, 1.7);
      e.set(rand(-0.18, 0.18), Math.random() * 3, rand(-0.18, 0.18));
      q.setFromEuler(e);
      v.set(Math.cos(a) * r, 0.24 * s, Math.sin(a) * r);
      sc.set(s, s, s);
      m4.compose(v, q, sc);
      tufts.setMatrixAt(i, m4);
    }
    scene.add(tufts);

    const stems = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.05, 0.07, 0.22, 6),
      mat(0xe8e0d0),
      26,
    );
    const caps = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.17, 0.16, 8),
      mat(0x7a4fd0, { emissive: 0x2c1450 }),
      26,
    );
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(6, 26);
      const s = rand(0.8, 1.6);
      q.identity();
      sc.set(s, s, s);
      v.set(Math.cos(a) * r, 0.11 * s, Math.sin(a) * r);
      m4.compose(v, q, sc);
      stems.setMatrixAt(i, m4);
      v.y = 0.3 * s;
      m4.compose(v, q, sc);
      caps.setMatrixAt(i, m4);
    }
    scene.add(stems);
    scene.add(caps);
  }

  /* ---------- cottage (village edge) ---------- */
  {
    const g = new THREE.Group();
    g.position.set(-11.5, 0, -5.5);
    g.rotation.y = 0.85;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(5.4, 3.1, 4.4), mat(0x8a7355));
    walls.position.y = 1.55;
    walls.castShadow = walls.receiveShadow = true;
    g.add(walls);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(4.35, 2.5, 4),
      mat(0x5a3a52, { flatShading: true }),
    );
    roof.position.y = 4.35;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.82);
    roof.castShadow = true;
    g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, 0.12), mat(0x4a3220));
    door.position.set(0.9, 1.0, 2.24);
    g.add(door);
    const winMat = new THREE.MeshStandardMaterial({
      color: 0xffc46b,
      emissive: 0xff9a3c,
      emissiveIntensity: 1.6,
    });
    const winSpots: Array<[number, number, number]> = [
      [-1.5, 1.8, 2.24],
      [2.0, 1.8, 2.24],
      [-2.74, 1.8, 0],
    ];
    winSpots.forEach((p, i) => {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.95), winMat);
      w.position.set(p[0], p[1], p[2]);
      if (i === 2) w.rotation.y = -Math.PI / 2;
      g.add(w);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.08, 0.06), mat(0x4a3220));
      frame.position.set(p[0], p[1], p[2] - 0.02);
      if (i === 2) {
        frame.rotation.y = -Math.PI / 2;
        frame.position.x += 0.02;
      }
      g.add(frame);
    });
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.7, 0.7), mat(0x6b6076));
    chimney.position.set(-1.7, 4.6, -0.8);
    chimney.castShadow = true;
    g.add(chimney);
    const glow = new THREE.PointLight(0xffa050, 0.85, 15, 1.6);
    glow.position.set(0, 2.1, 3.4);
    g.add(glow);
    // fence bits
    for (let i = 0; i < 6; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), mat(0x5d4630));
      post.position.set(-3.6 + i * 1.25, 0.52, 4.6);
      post.rotation.z = rand(-0.05, 0.05);
      post.castShadow = true;
      g.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.1, 0.08), mat(0x5d4630));
    rail.position.set(-0.5, 0.82, 4.6);
    g.add(rail);
    scene.add(g);
    addCollider(-11.5, -5.5, 4.3);
  }

  /* ---------- lantern signpost at spawn ---------- */
  {
    const g = new THREE.Group();
    g.position.set(1.8, 0, 13.5);
    g.rotation.y = -0.4;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.3, 6), mat(0x5d4630));
    post.position.y = 1.15;
    post.castShadow = true;
    g.add(post);
    const boards: Array<[number, number]> = [
      [1.9, 0.5],
      [-1.9, 0.15],
    ];
    for (const s of boards) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.07), mat(0x7a5c3a));
      board.position.set(s[0] * 0.42, s[1] + 1.35, 0);
      board.rotation.z = s[0] > 0 ? 0.06 : -0.05;
      board.castShadow = true;
      g.add(board);
    }
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 10, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffd98a,
        emissive: 0xffb84d,
        emissiveIntensity: 2,
      }),
    );
    lamp.position.y = 2.45;
    g.add(lamp);
    const l = new THREE.PointLight(0xffb84d, 0.7, 11, 1.7);
    l.position.y = 2.45;
    g.add(l);
    scene.add(g);
    addCollider(1.8, 13.5, 0.45);
  }

  /* ---------- marker sprites ("!" / "?" / "★") ---------- */
  function textSprite(ch: string, color: string): THREE.Sprite {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.font = "bold 92px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,.85)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = color;
      ctx.fillText(ch, 64, 68);
    }
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(c),
        transparent: true,
        depthWrite: false,
      }),
    );
    sp.scale.set(1.15, 1.15, 1);
    return sp;
  }

  /* ---------- standing stones (permanent scenery) ---------- */
  {
    const g = new THREE.Group();
    g.position.set(13.5, 0, -11.5);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.5;
      const h = rand(2.5, 3.4);
      const stone = new THREE.Mesh(
        new THREE.BoxGeometry(1.05, h, 0.7),
        mat(0x6f6584, { flatShading: true }),
      );
      stone.position.set(Math.cos(a) * 3.1, h / 2 - 0.25, Math.sin(a) * 3.1);
      stone.rotation.set(rand(-0.09, 0.09), -a + Math.PI / 2, rand(-0.09, 0.09));
      stone.castShadow = stone.receiveShadow = true;
      g.add(stone);
      addCollider(13.5 + stone.position.x, -11.5 + stone.position.z, 0.95);
    }
    const l = new THREE.PointLight(0xd4af37, 0.55, 12, 1.8);
    l.position.y = 1.6;
    g.add(l);
    scene.add(g);
  }

  /* ---------- campfire + minstrel NPC ---------- */
  const flames: THREE.Mesh[] = [];
  let fireLight!: THREE.PointLight;
  let embers!: THREE.Points;
  let npcMark!: THREE.Sprite;
  {
    const g = new THREE.Group();
    g.position.set(0, 0, 1.2);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const s = new THREE.Mesh(
        new THREE.DodecahedronGeometry(rand(0.2, 0.34), 0),
        mat(0x5c5470, { flatShading: true }),
      );
      s.position.set(Math.cos(a) * 0.95, 0.16, Math.sin(a) * 0.95);
      s.castShadow = true;
      g.add(s);
    }
    for (let i = 0; i < 5; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.15, 6), mat(0x4a3220));
      const a = (i / 5) * Math.PI * 2;
      log.position.set(Math.cos(a) * 0.3, 0.22, Math.sin(a) * 0.3);
      log.rotation.set(Math.PI / 2.6, 0, a);
      log.castShadow = true;
      g.add(log);
    }
    const flameSpecs: Array<[number, number, number, number]> = [
      [0.52, 1.25, 0xff7a2a, 0.85],
      [0.36, 0.95, 0xffa63c, 0.95],
      [0.2, 0.65, 0xffd98a, 1],
    ];
    for (const f of flameSpecs) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(f[0], f[1], 7),
        new THREE.MeshBasicMaterial({ color: f[2], transparent: true, opacity: f[3] }),
      );
      cone.position.y = 0.25 + f[1] / 2;
      g.add(cone);
      flames.push(cone);
    }
    fireLight = new THREE.PointLight(0xff8a3c, 1.35, 17, 1.55);
    fireLight.position.y = 1.5;
    g.add(fireLight);
    // embers
    const n = 46;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rand(-0.4, 0.4);
      pos[i * 3 + 1] = rand(0.4, 3.2);
      pos[i * 3 + 2] = rand(-0.4, 0.4);
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    embers = new THREE.Points(
      eg,
      new THREE.PointsMaterial({ color: 0xffb84d, size: 0.09, transparent: true, opacity: 0.9 }),
    );
    g.add(embers);
    // log benches
    const benches: Array<[number, number, number]> = [
      [-1.9, 0.4, 0.5],
      [1.7, 1.5, -0.7],
    ];
    for (const b of benches) {
      const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 2.4, 8), mat(0x5d4630));
      bench.rotation.z = Math.PI / 2;
      bench.rotation.y = b[2];
      bench.position.set(b[0], 0.27, b[1]);
      bench.castShadow = bench.receiveShadow = true;
      g.add(bench);
    }
    scene.add(g);
    addCollider(0, 1.2, 1.35);

    // NPC: robed minstrel by the fire
    const n2 = new THREE.Group();
    n2.position.set(NPC_POS.x, 0, NPC_POS.z);
    n2.rotation.y = -2.2;
    const robe = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.65, 10), mat(0x5a2e4d));
    robe.position.y = 0.83;
    robe.castShadow = true;
    n2.add(robe);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), mat(0xd9a37e));
    head.position.y = 1.82;
    head.castShadow = true;
    n2.add(head);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.75, 10), mat(0x3a2f4d));
    hat.position.y = 2.28;
    hat.rotation.z = 0.16;
    n2.add(hat);
    const lute = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), mat(0x8a5c33));
    lute.scale.set(1, 1.25, 0.45);
    lute.position.set(0.42, 1.05, 0.3);
    lute.rotation.z = -0.5;
    n2.add(lute);
    npcMark = textSprite("?", "#e8e0d0");
    npcMark.position.y = 2.95;
    n2.add(npcMark);
    scene.add(n2);
    addCollider(NPC_POS.x, NPC_POS.z, 0.65);
  }

  /* ---------- fireflies ---------- */
  let fireflies!: THREE.Points;
  let ffBase!: Float32Array;
  {
    const n = 90;
    ffBase = new Float32Array(n * 3);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(4, 30);
      ffBase[i * 3] = Math.cos(a) * r;
      ffBase[i * 3 + 1] = rand(0.5, 3.4);
      ffBase[i * 3 + 2] = Math.sin(a) * r;
    }
    pos.set(ffBase);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    fireflies = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        color: 0xffe9a3,
        size: 0.14,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    scene.add(fireflies);
  }

  /* ---------- player (hooded, staff-carrying) ---------- */
  const player = new THREE.Group();
  let playerStaff!: THREE.Group;
  let orbMat!: THREE.MeshStandardMaterial;
  {
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.7, 12), mat(0x2e3a6b));
    cloak.position.y = 0.85;
    cloak.castShadow = true;
    player.add(cloak);
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mat(0x36447c));
    shoulders.position.y = 1.55;
    shoulders.scale.set(1, 0.72, 1);
    shoulders.castShadow = true;
    player.add(shoulders);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), mat(0xe0aa84));
    head.position.y = 1.92;
    head.castShadow = true;
    player.add(head);
    const hood = new THREE.Mesh(
      new THREE.ConeGeometry(0.4, 0.85, 12, 1, true),
      mat(0x2e3a6b, { side: THREE.DoubleSide }),
    );
    hood.position.set(0, 2.14, -0.07);
    hood.rotation.x = -0.22;
    player.add(hood);
    const belt = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.055, 8, 20),
      mat(0xd4af37, { roughness: 0.45, metalness: 0.55 }),
    );
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.08;
    player.add(belt);
    playerStaff = new THREE.Group();
    playerStaff.position.set(0.58, 0, 0.12);
    playerStaff.rotation.z = 0.1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.25, 7), mat(0x5d4630));
    pole.position.y = 1.12;
    pole.castShadow = true;
    playerStaff.add(pole);
    orbMat = new THREE.MeshStandardMaterial({
      color: 0x9fd8ff,
      emissive: 0x4da6ff,
      emissiveIntensity: 1.8,
    });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), orbMat);
    orb.position.y = 2.36;
    playerStaff.add(orb);
    const ol = new THREE.PointLight(0x6fb7ff, 0.65, 8.5, 1.7);
    ol.position.y = 2.36;
    playerStaff.add(ol);
    player.add(playerStaff);
    player.position.set(0, 0, 15.5);
    scene.add(player);
  }

  /* ---------- event props (new vs prototype) ---------- */
  const ironMat = mat(0x2c2c34, { roughness: 0.5, metalness: 0.6 });
  const stoneMat = mat(0x6f6584, { flatShading: true });

  // (a) Trapped chest: iron-bound wood, gold lock, faint red trap-glow slit.
  {
    const spot = EVENT_PROPS.chest;
    const g = new THREE.Group();
    g.position.set(spot.x, 0, spot.z);
    g.rotation.y = -0.7; // lid/lock face the trail
    const wood = mat(0x6b4a2a);
    const woodDark = mat(0x54381f);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.72, 0.9), wood);
    base.position.y = 0.36;
    base.castShadow = base.receiveShadow = true;
    g.add(base);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.3, 0.96), woodDark);
    lid.position.y = 0.87;
    lid.castShadow = true;
    g.add(lid);
    const lidTop = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.16, 0.74), wood);
    lidTop.position.y = 1.08;
    lidTop.castShadow = true;
    g.add(lidTop);
    for (const bx of [-0.46, 0, 0.46]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.06, 0.98), ironMat);
      band.position.set(bx, 0.55, 0);
      band.castShadow = true;
      g.add(band);
    }
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.1, 0.94), ironMat);
    rim.position.y = 0.72;
    g.add(rim);
    const lock = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.3, 0.08),
      mat(0xd4af37, { roughness: 0.4, metalness: 0.65 }),
    );
    lock.position.set(0, 0.68, 0.5);
    g.add(lock);
    const keyhole = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.03), ironMat);
    keyhole.position.set(0, 0.68, 0.55);
    g.add(keyhole);
    // The trap tell: a hairline of red light under the lid.
    const slit = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.035, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xff5a4d,
        emissive: 0xc0392b,
        emissiveIntensity: 1.8,
      }),
    );
    slit.position.set(0, 0.735, 0.485);
    g.add(slit);
    scene.add(g);
    addCollider(spot.x, spot.z, 0.95);
  }

  // (b) Dragon fountain: stone basin, dragon spout statue, water arc.
  {
    const spot = EVENT_PROPS.fountain;
    const g = new THREE.Group();
    g.position.set(spot.x, 0, spot.z);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.2, 0.75, 18), stoneMat);
    basin.position.y = 0.375;
    basin.castShadow = basin.receiveShadow = true;
    g.add(basin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.17, 10, 28), stoneMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.75;
    rim.castShadow = true;
    g.add(rim);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(1.78, 28),
      mat(0x2e6b8a, {
        roughness: 0.25,
        metalness: 0.1,
        emissive: 0x123a4d,
        transparent: true,
        opacity: 0.92,
      }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.66;
    g.add(water);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 1.15, 10), stoneMat);
    pedestal.position.y = 1.0;
    pedestal.castShadow = true;
    g.add(pedestal);

    // Dragon statue facing east, toward the trail loop.
    const dragon = new THREE.Group();
    dragon.position.y = 1.55;
    dragon.rotation.y = Math.PI / 2;
    const hide = mat(0x4a5a6b, { flatShading: true });
    const wingMat = mat(0x4a3a5e, { flatShading: true, side: THREE.DoubleSide });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), hide);
    body.scale.set(0.85, 0.8, 1.25);
    body.position.y = 0.35;
    body.castShadow = true;
    dragon.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.85, 8), hide);
    neck.position.set(0, 0.85, 0.38);
    neck.rotation.x = 0.6;
    neck.castShadow = true;
    dragon.add(neck);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 8), hide);
    head.position.set(0, 1.18, 0.72);
    head.rotation.x = 1.85; // snout forward and down, spouting into the basin
    head.castShadow = true;
    dragon.add(head);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.34, 6), mat(0xe8e0d0));
      horn.position.set(sx * 0.13, 1.32, 0.48);
      horn.rotation.set(-0.7, 0, sx * -0.35);
      dragon.add(horn);
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 8, 6),
        new THREE.MeshStandardMaterial({
          color: 0xffd98a,
          emissive: 0xffb84d,
          emissiveIntensity: 1.6,
        }),
      );
      eye.position.set(sx * 0.14, 1.24, 0.68);
      dragon.add(eye);
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.15, 4), wingMat);
      wing.scale.set(1, 1, 0.18);
      wing.position.set(sx * 0.55, 0.78, -0.18);
      wing.rotation.set(0, sx * 0.4, sx * -1.0);
      wing.castShadow = true;
      dragon.add(wing);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.0, 8), hide);
    tail.position.set(0, 0.28, -0.78);
    tail.rotation.x = -1.2;
    dragon.add(tail);
    // Water arc from snout to basin surface.
    const spout = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.055, 2.15, 6),
      new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.6 }),
    );
    spout.position.set(0, 0.12, 1.3);
    spout.rotation.x = -0.33;
    dragon.add(spout);
    const splash = new THREE.Mesh(
      new THREE.CircleGeometry(0.3, 16),
      new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.35 }),
    );
    splash.rotation.x = -Math.PI / 2;
    splash.position.set(0, -0.88, 1.65);
    dragon.add(splash);
    g.add(dragon);
    scene.add(g);
    addCollider(spot.x, spot.z, 2.35);
  }

  // (c) Ancient runes: mossy obelisk, faint purple emissive rune marks.
  {
    const spot = EVENT_PROPS.runes;
    const g = new THREE.Group();
    g.position.set(spot.x, 0, spot.z);
    g.rotation.y = 0.5; // rune face toward the trail
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 1.5), stoneMat);
    base.position.y = 0.2;
    base.castShadow = base.receiveShadow = true;
    g.add(base);
    const obelisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.72, 3.2, 4),
      mat(0x5c6658, { flatShading: true }),
    );
    obelisk.rotation.y = Math.PI / 4; // flat faces to the axes
    obelisk.position.y = 2.0;
    obelisk.castShadow = obelisk.receiveShadow = true;
    g.add(obelisk);
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 0.55, 4),
      mat(0x4d574b, { flatShading: true }),
    );
    cap.rotation.y = Math.PI / 4;
    cap.position.y = 3.87;
    cap.castShadow = true;
    g.add(cap);
    // Rune marks down the front face (face slopes in as it rises).
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0x3a1c66,
      emissive: 0x8a4dff,
      emissiveIntensity: 1.5,
    });
    const runes: Array<[number, number, number, number, number]> = [
      // x, y, w, h, rotZ
      [0, 3.15, 0.1, 0.42, 0],
      [-0.13, 2.62, 0.09, 0.34, 0.5],
      [0.13, 2.62, 0.09, 0.34, -0.5],
      [0, 2.1, 0.3, 0.09, 0],
      [-0.1, 1.62, 0.09, 0.36, -0.35],
      [0.12, 1.15, 0.09, 0.3, 0.65],
    ];
    for (const r of runes) {
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(r[2], r[3]), runeMat);
      const faceZ = 0.52 - (r[1] - 0.4) * 0.055;
      mark.position.set(r[0], r[1], faceZ + 0.015);
      mark.rotation.set(-0.055, 0, r[4]);
      g.add(mark);
    }
    // Moss patches.
    const mossMat = mat(0x3f6b3a);
    const mossSpots: Array<[number, number, number, number]> = [
      [0.55, 0.42, 0.4, 0.34],
      [-0.6, 0.4, -0.3, 0.28],
      [0.34, 1.05, 0.42, 0.2],
      [-0.4, 0.75, 0.38, 0.24],
    ];
    for (const m of mossSpots) {
      const moss = new THREE.Mesh(new THREE.SphereGeometry(m[3], 8, 6), mossMat);
      moss.scale.set(1, 0.35, 1);
      moss.position.set(m[0], m[1], m[2]);
      g.add(moss);
    }
    scene.add(g);
    addCollider(spot.x, spot.z, 1.0);
  }

  /* ---------- encounter ring + highlight marker (hidden by default) ---------- */
  function goldRing(inner: number, outer: number): {
    group: THREE.Group;
    ring: THREE.Mesh;
    ringMat: THREE.MeshBasicMaterial;
    disc: THREE.Mesh;
  } {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd4af37,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(inner, 48),
      new THREE.MeshBasicMaterial({
        color: 0xd4af37,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.05;
    group.add(disc);
    group.visible = false;
    scene.add(group);
    return { group, ring, ringMat, disc };
  }

  const encounterRing = goldRing(ENCOUNTER_R - 0.22, ENCOUNTER_R);
  const bangSprite = textSprite("!", "#d4af37");
  bangSprite.position.y = 3.2;
  encounterRing.group.add(bangSprite);

  // Unit ring, scaled per prop in highlightEvent().
  const highlightRing = goldRing(0.88, 1);
  const starSprite = textSprite("★", "#d4af37");
  highlightRing.group.add(starSprite);

  /* ---------- interaction state ---------- */
  let camYaw = 0; // yaw 0 = camera south of player, looking north
  let camPitch = 0.42;
  const camPos = new THREE.Vector3(0, 7, 26);
  const camDesired = new THREE.Vector3();
  const joy = { x: 0, y: 0, id: null as number | null };
  const orbit = { id: null as number | null, lx: 0, ly: 0 };
  const keys = new Set<string>();

  let distAccum = 0; // world meters since last onDistance call
  let boundaryWarned = false;
  let npcArmed = true;
  let encounterActive = false;
  let highlightKind: EventKind | null = null;
  let highlightUntil = 0;
  let fpsAcc = 0;
  let fpsN = 0;
  let fpsTimer = 0;
  let qualityChecked = false;

  /* ---------- toast + HUD ---------- */
  let toastTimer: number | undefined;
  function toast(html: string, danger?: boolean, ms?: number): void {
    if (disposed) return;
    toastEl.innerHTML = html; // trusted App-generated markup
    toastEl.className = "explore-toast show" + (danger ? " danger" : "");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.className = "explore-toast";
    }, ms ?? 3600);
  }
  function setHudDistance(gameMeters: number, nextCheckpoint: number): void {
    distEl.textContent = `Distance: ${Math.floor(gameMeters)} m`;
    cpEl.textContent = `Next checkpoint: ${Math.floor(nextCheckpoint)} m`;
  }

  /* ---------- input: joystick + orbit drag + keys ---------- */
  function joyCenter(): { x: number; y: number; r: number } {
    const r = joyEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
  }
  function joyMove(e: PointerEvent): void {
    const c = joyCenter();
    if (c.r <= 0) return;
    let dx = e.clientX - c.x;
    let dy = e.clientY - c.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const max = c.r - 8;
    if (d > max) {
      dx *= max / d;
      dy *= max / d;
    }
    joy.x = dx / max;
    joy.y = dy / max;
    knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
  function resetJoy(): void {
    joy.id = null;
    joy.x = 0;
    joy.y = 0;
    knobEl.style.transform = "translate(-50%,-50%)";
  }
  function onPointerDown(e: PointerEvent): void {
    const c = joyCenter();
    const dx = e.clientX - c.x;
    const dy = e.clientY - c.y;
    // Joystick zone is the knob's circle (plus a thumb margin); if the
    // joystick has no layout yet, fall back to the bottom-left corner.
    const inJoy =
      c.r > 0
        ? Math.sqrt(dx * dx + dy * dy) < c.r + 26
        : e.clientX - root.getBoundingClientRect().left < 170 &&
          root.getBoundingClientRect().bottom - e.clientY < 190;
    if (joy.id === null && inJoy) {
      joy.id = e.pointerId;
      joyMove(e);
    } else if (orbit.id === null) {
      orbit.id = e.pointerId;
      orbit.lx = e.clientX;
      orbit.ly = e.clientY;
    }
    e.preventDefault();
  }
  function onPointerMove(e: PointerEvent): void {
    if (e.pointerId === joy.id) {
      joyMove(e);
    } else if (e.pointerId === orbit.id) {
      camYaw -= (e.clientX - orbit.lx) * 0.0052;
      camPitch += (e.clientY - orbit.ly) * 0.0042;
      camPitch = Math.max(0.12, Math.min(1.15, camPitch));
      orbit.lx = e.clientX;
      orbit.ly = e.clientY;
    }
  }
  function onPointerEnd(e: PointerEvent): void {
    if (e.pointerId === joy.id) resetJoy();
    if (e.pointerId === orbit.id) orbit.id = null;
  }
  function onContextMenu(e: Event): void {
    e.preventDefault();
  }
  function onKeyDown(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k.startsWith("arrow")) e.preventDefault();
    keys.add(k);
  }
  function onKeyUp(e: KeyboardEvent): void {
    keys.delete(e.key.toLowerCase());
  }
  function onWindowBlur(): void {
    // A keyup/pointerup can be missed when the tab loses focus.
    keys.clear();
    resetJoy();
    orbit.id = null;
  }
  root.addEventListener("pointerdown", onPointerDown);
  root.addEventListener("contextmenu", onContextMenu);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);
  // Keyboard listeners are added on start() and removed on pause() so
  // combat keys are never captured while the Walk screen is away.

  /* ---------- resize ---------- */
  function resize(): void {
    if (disposed) return;
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (w < 1 || h < 1) return; // detached / not laid out yet
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  function onWindowResize(): void {
    resize();
  }
  window.addEventListener("resize", onWindowResize);
  const resizeObserver =
    typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  if (resizeObserver) resizeObserver.observe(root);

  /* ---------- encounter ring placement ---------- */
  function placeEncounterRing(): void {
    const px = player.position.x;
    const pz = player.position.z;
    // In front of where the camera is looking (the way the player walks).
    const baseAng = Math.atan2(-Math.cos(camYaw), -Math.sin(camYaw));
    const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.2, -2.2, Math.PI];
    const dists = [10, 8.5, 12, 9, 11];
    // First pass keeps the whole ring clear of colliders; second pass
    // only keeps its center clear. Both stay inside radius 46.
    for (const clearance of [ENCOUNTER_R, 0.9]) {
      for (const off of offsets) {
        for (const d of dists) {
          const a = baseAng + off;
          const x = px + Math.cos(a) * d;
          const z = pz + Math.sin(a) * d;
          if (Math.sqrt(x * x + z * z) > 46) continue;
          const blocked = colliders.some(
            (c) => (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + clearance) ** 2,
          );
          if (blocked) continue;
          encounterRing.group.position.set(x, 0, z);
          encounterRing.group.visible = true;
          encounterActive = true;
          return;
        }
      }
    }
    // Fallback (player boxed in): straight ahead, clamped inside 42.
    let x = px - Math.sin(camYaw) * 10;
    let z = pz - Math.cos(camYaw) * 10;
    const bd = Math.sqrt(x * x + z * z);
    if (bd > 42) {
      x *= 42 / bd;
      z *= 42 / bd;
    }
    encounterRing.group.position.set(x, 0, z);
    encounterRing.group.visible = true;
    encounterActive = true;
  }
  function setEncounterActive(active: boolean): void {
    if (disposed) return;
    if (active) {
      placeEncounterRing();
    } else {
      encounterActive = false;
      encounterRing.group.visible = false;
    }
  }

  /* ---------- event prop highlight ---------- */
  function highlightEvent(kind: EventKind | null): void {
    if (disposed) return;
    highlightKind = kind;
    if (kind === null) {
      highlightRing.group.visible = false;
      return;
    }
    const spot = EVENT_PROPS[kind];
    highlightRing.group.position.set(spot.x, 0, spot.z);
    highlightRing.ring.scale.set(spot.ringR, spot.ringR, 1);
    highlightRing.disc.scale.set(spot.ringR, spot.ringR, 1);
    starSprite.position.y = spot.markerY;
    highlightRing.group.visible = true;
    highlightUntil = elapsed + HIGHLIGHT_SECONDS;
  }

  /* ---------- main loop ---------- */
  function animate(now: number): void {
    if (!running || disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(Math.max((now - lastNow) / 1000, 0), 0.05);
    lastNow = now;
    elapsed += dt;
    const t = elapsed;

    /* movement input (joystick + keys), camera-relative */
    let ix = joy.x;
    let iy = joy.y;
    if (keys.has("w") || keys.has("arrowup")) iy -= 1;
    if (keys.has("s") || keys.has("arrowdown")) iy += 1;
    if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
    if (keys.has("d") || keys.has("arrowright")) ix += 1;
    const mag = Math.min(1, Math.sqrt(ix * ix + iy * iy));
    if (mag > 0.08) {
      const fwdX = -Math.sin(camYaw);
      const fwdZ = -Math.cos(camYaw);
      const rightX = Math.cos(camYaw);
      const rightZ = -Math.sin(camYaw);
      let mx = rightX * ix + fwdX * -iy;
      let mz = rightZ * ix + fwdZ * -iy;
      const ml = Math.sqrt(mx * mx + mz * mz) || 1;
      mx /= ml;
      mz /= ml;
      const speed = PLAYER_SPEED * mag;
      let nx = player.position.x + mx * speed * dt;
      let nz = player.position.z + mz * speed * dt;
      // colliders: push out
      for (const c of colliders) {
        const dx = nx - c.x;
        const dz = nz - c.z;
        const d2 = dx * dx + dz * dz;
        const rr = c.r + 0.45;
        if (d2 < rr * rr && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          nx = c.x + (dx / d) * rr;
          nz = c.z + (dz / d) * rr;
        }
      }
      // world boundary
      const bd = Math.sqrt(nx * nx + nz * nz);
      if (bd > BOUNDARY_R) {
        nx *= BOUNDARY_R / bd;
        nz *= BOUNDARY_R / bd;
        if (!boundaryWarned) {
          boundaryWarned = true;
          toast("The thornwood grows too thick to push through here.", false, 2800);
        }
      } else if (bd < 46) {
        boundaryWarned = false;
      }
      const stepX = nx - player.position.x;
      const stepZ = nz - player.position.z;
      distAccum += Math.sqrt(stepX * stepX + stepZ * stepZ);
      player.position.x = nx;
      player.position.z = nz;
      const targetRot = Math.atan2(mx, mz);
      let diff = targetRot - player.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.rotation.y += diff * Math.min(1, dt * 11);
      player.position.y = Math.abs(Math.sin(t * 9)) * 0.09;
      playerStaff.rotation.x = Math.sin(t * 9) * 0.14;
      if (distAccum >= 1) {
        const chunk = distAccum;
        distAccum = 0;
        cb.onDistance(chunk);
        if (disposed) return;
      }
    } else {
      player.position.y *= 0.8;
      playerStaff.rotation.x *= 0.9;
    }
    orbMat.emissiveIntensity = 1.55 + Math.sin(t * 2.6) * 0.45;

    /* encounter ring trigger (fires exactly once per activation) */
    if (encounterActive) {
      const edx = player.position.x - encounterRing.group.position.x;
      const edz = player.position.z - encounterRing.group.position.z;
      if (edx * edx + edz * edz < ENCOUNTER_R * ENCOUNTER_R) {
        encounterActive = false;
        encounterRing.group.visible = false;
        cb.onEncounterZoneEntered();
        if (disposed) return;
      } else {
        const pulse = 1 + Math.sin(t * 3.2) * 0.05;
        encounterRing.ring.scale.set(pulse, pulse, 1);
        encounterRing.ringMat.opacity = 0.55 + Math.sin(t * 3.2) * 0.3;
        bangSprite.position.y = 3.2 + Math.sin(t * 2.4) * 0.16;
      }
    }

    /* highlight pulse + auto-clear */
    if (highlightKind !== null) {
      if (t >= highlightUntil) {
        highlightKind = null;
        highlightRing.group.visible = false;
      } else {
        const spot = EVENT_PROPS[highlightKind];
        const pulse = spot.ringR * (1 + Math.sin(t * 3.2) * 0.05);
        highlightRing.ring.scale.set(pulse, pulse, 1);
        highlightRing.ringMat.opacity = 0.55 + Math.sin(t * 3.2) * 0.3;
        starSprite.position.y = spot.markerY + Math.sin(t * 2.4) * 0.16;
      }
    }

    /* minstrel approach (re-arms after leaving earshot) */
    const ndx = player.position.x - NPC_POS.x;
    const ndz = player.position.z - NPC_POS.z;
    const nDist = Math.sqrt(ndx * ndx + ndz * ndz);
    if (npcArmed && nDist < NPC_APPROACH_R) {
      npcArmed = false;
      cb.onNpcApproach();
      if (disposed) return;
    } else if (!npcArmed && nDist > NPC_REARM_R) {
      npcArmed = true;
    }
    npcMark.position.y = 2.95 + Math.sin(t * 2.1 + 1.3) * 0.12;

    /* ambient animation */
    fireLight.intensity = 1.3 + Math.sin(t * 11) * 0.16 + Math.sin(t * 23 + 1.7) * 0.13;
    flames.forEach((f, i) => {
      const s = 1 + Math.sin(t * (9 + i * 2.3) + i * 2.1) * 0.16;
      f.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      f.rotation.y = t * (1.4 + i * 0.5);
    });
    const ep = embers.geometry.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j < ep.count; j++) {
      let y = ep.getY(j) + dt * rand(0.55, 1.05);
      if (y > 3.4) y = 0.4;
      ep.setY(j, y);
      ep.setX(j, ep.getX(j) + Math.sin(t * 3 + j) * dt * 0.22);
    }
    ep.needsUpdate = true;
    const fp = fireflies.geometry.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j < fp.count; j++) {
      fp.setX(j, ffBase[j * 3] + Math.sin(t * 0.5 + j * 1.7) * 1.15);
      fp.setY(j, ffBase[j * 3 + 1] + Math.sin(t * 0.8 + j * 2.3) * 0.45);
      fp.setZ(j, ffBase[j * 3 + 2] + Math.cos(t * 0.42 + j * 1.3) * 1.15);
    }
    fp.needsUpdate = true;
    (fireflies.material as THREE.PointsMaterial).opacity = 0.55 + Math.sin(t * 1.8) * 0.35;

    /* third-person follow camera */
    const camDist = 10.5;
    camDesired.set(
      player.position.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
      player.position.y + Math.sin(camPitch) * camDist + 1.2,
      player.position.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist,
    );
    camPos.lerp(camDesired, Math.min(1, dt * 5.5));
    camera.position.copy(camPos);
    camera.lookAt(player.position.x, player.position.y + 1.7, player.position.z);

    /* fps + one-shot adaptive quality */
    fpsAcc += dt;
    fpsN++;
    fpsTimer += dt;
    if (fpsTimer >= 0.5 && fpsAcc > 0) {
      const fps = Math.round(fpsN / fpsAcc);
      fpsEl.textContent = `${fps} fps`;
      if (!qualityChecked && t > 4) {
        qualityChecked = true;
        if (fps < 28) {
          renderer.setPixelRatio(1.15);
          renderer.shadowMap.enabled = false;
          moonLight.castShadow = false;
          scene.traverse((o) => {
            const m = (o as THREE.Mesh).material as
              | THREE.Material
              | THREE.Material[]
              | undefined;
            if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
            else if (m) m.needsUpdate = true;
          });
        }
      }
      fpsAcc = 0;
      fpsN = 0;
      fpsTimer = 0;
    }

    renderer.render(scene, camera);
  }

  /* ---------- lifecycle ---------- */
  function start(): void {
    if (disposed || running) return;
    running = true;
    resize();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    lastNow = performance.now(); // no time jump after pause
    rafId = requestAnimationFrame(animate);
  }
  function pause(): void {
    if (!running) return;
    running = false;
    cancelAnimationFrame(rafId);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onWindowBlur);
    keys.clear();
    resetJoy();
    orbit.id = null;
  }
  function dispose(): void {
    if (disposed) return;
    pause();
    disposed = true;
    window.clearTimeout(toastTimer);
    root.removeEventListener("pointerdown", onPointerDown);
    root.removeEventListener("contextmenu", onContextMenu);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerEnd);
    window.removeEventListener("pointercancel", onPointerEnd);
    window.removeEventListener("resize", onWindowResize);
    if (resizeObserver) resizeObserver.disconnect();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    scene.traverse((o) => {
      const holder = o as {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (holder.geometry) geometries.add(holder.geometry);
      if (Array.isArray(holder.material)) {
        holder.material.forEach((m) => materials.add(m));
      } else if (holder.material) {
        materials.add(holder.material);
      }
      if ((o as THREE.InstancedMesh).isInstancedMesh) {
        (o as THREE.InstancedMesh).dispose();
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => {
      const map = (m as THREE.SpriteMaterial).map;
      if (map) map.dispose();
      m.dispose();
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return {
    element: root,
    start,
    pause,
    resume: start,
    dispose,
    setEncounterActive,
    highlightEvent,
    toast,
    setHudDistance,
  };
}
