// Monster avatars for the 3D combat arena (Dec 18, 2026, combat v3).
//
// Danny's vision: "Combat opens it looks much like in the meadow... We
// would need monster designs too." Same recipe as avatar3d.ts — pure
// primitives, flat-shaded, zero asset weight — so the single-file build
// stays phone-sized and the silhouettes read at a glance:
//   Goblin Scout: small, hunched, long ears, dagger, scrap armor.
//   Dire Wolf:    quadruped, grey mane, bared fangs, bushy tail.
//   Owlbear:      huge, beaked owl head on a bear body, claws, feathers.
//
// Pure three.js, no DOM — combat3d.ts owns the scene, and
// tools/render-combat-qa.mjs renders these headlessly for visual QA.

import * as THREE from "three";

export interface MonsterAvatar {
  group: THREE.Group;
  /** Height of the floating HP/AC label anchor above the feet. */
  labelHeight: number;
  /** Idle bob amplitude (wolves breathe low, owlbears loom). */
  bobAmp: number;
}

function mat(
  color: number,
  opts?: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.9,
    metalness: 0,
    flatShading: true,
    ...opts,
  });
}

const STEEL = () => mat(0xb8c0cc, { roughness: 0.35, metalness: 0.7 });
const LEATHER = () => mat(0x4a3421);
const IVORY = () => mat(0xe8e0d0);
const EYE = () => mat(0xffd23f, { emissive: 0xcc8800, emissiveIntensity: 0.9, roughness: 0.4 });

function mesh(
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** Cylinder stretched between two points (arms, legs, tail segments). */
function limb(
  from: THREE.Vector3,
  to: THREE.Vector3,
  r: number,
  material: THREE.Material,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, len, 8), material);
  m.position.copy(from).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  return m;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Goblin Scout: ~1.45 units, hunched, ears out, dagger up. Faces +z. */
function buildGoblin(): MonsterAvatar {
  const g = new THREE.Group();
  const skin = mat(0x5f7a3a);
  const skinDark = mat(0x4a612e);
  const cloth = mat(0x6b4a2a);

  // Crooked legs + big bare feet.
  for (const sx of [-1, 1]) {
    g.add(limb(V(sx * 0.16, 0.52, 0), V(sx * 0.24, 0.26, 0.1), 0.09, skinDark));
    g.add(limb(V(sx * 0.24, 0.26, 0.1), V(sx * 0.22, 0.06, 0.02), 0.07, skin));
    const foot = mesh(new THREE.BoxGeometry(0.14, 0.07, 0.34), skin, sx * 0.22, 0.04, 0.12);
    g.add(foot);
    for (let t = -1; t <= 1; t++) {
      const toe = mesh(new THREE.ConeGeometry(0.03, 0.12, 5), IVORY(), sx * 0.22 + t * 0.05, 0.035, 0.33);
      toe.rotation.x = Math.PI / 2;
      g.add(toe);
    }
  }

  // Hunched torso leaning into the fight, scrap-leather vest + belt.
  const torso = mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.62, 10), cloth, 0, 0.82, 0.06);
  torso.rotation.x = 0.32;
  g.add(torso);
  const belly = mesh(new THREE.SphereGeometry(0.27, 10, 8), skin, 0, 0.72, 0.2);
  belly.scale.set(0.9, 1.05, 0.8);
  g.add(belly);
  const belt = mesh(new THREE.TorusGeometry(0.31, 0.045, 7, 16), LEATHER(), 0, 0.56, 0.02);
  belt.rotation.x = Math.PI / 2 - 0.2;
  g.add(belt);
  // Scrap pauldron on the left shoulder.
  const pauldron = mesh(
    new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
    mat(0x7a6a4a, { roughness: 0.55, metalness: 0.45 }),
    -0.34, 1.12, 0.1,
  );
  g.add(pauldron);

  // Long arms; right hand holds the dagger high, left clawing forward.
  g.add(limb(V(0.3, 1.08, 0.12), V(0.52, 0.86, 0.3), 0.075, skin));
  g.add(limb(V(0.52, 0.86, 0.3), V(0.56, 1.14, 0.44), 0.06, skin));
  g.add(mesh(new THREE.SphereGeometry(0.09, 9, 7), skin, 0.56, 1.16, 0.46));
  const dagger = new THREE.Group();
  dagger.position.set(0.56, 1.16, 0.46);
  dagger.rotation.set(-0.5, 0, -0.35);
  dagger.add(mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.18, 7), LEATHER(), 0, 0.02, 0));
  dagger.add(mesh(new THREE.BoxGeometry(0.16, 0.035, 0.05), mat(0x7a6a4a, { metalness: 0.5, roughness: 0.5 }), 0, 0.13, 0));
  const blade = mesh(new THREE.BoxGeometry(0.07, 0.42, 0.02), STEEL(), 0, 0.36, 0);
  const tip = mesh(new THREE.ConeGeometry(0.05, 0.16, 4), STEEL(), 0, 0.64, 0);
  tip.scale.z = 0.35;
  tip.rotation.y = Math.PI / 4;
  dagger.add(blade, tip);
  g.add(dagger);

  g.add(limb(V(-0.3, 1.08, 0.12), V(-0.5, 0.82, 0.34), 0.075, skin));
  g.add(limb(V(-0.5, 0.82, 0.34), V(-0.46, 0.66, 0.56), 0.06, skin));
  g.add(mesh(new THREE.SphereGeometry(0.09, 9, 7), skin, -0.46, 0.64, 0.58));
  for (let t = -1; t <= 1; t++) {
    const claw = mesh(new THREE.ConeGeometry(0.025, 0.14, 5), IVORY(), -0.46 + t * 0.06, 0.6, 0.68);
    claw.rotation.x = Math.PI / 2 + 0.3;
    g.add(claw);
  }

  // Head: big skull, huge sideways ears, long nose, toothy grin.
  const head = new THREE.Group();
  head.position.set(0, 1.34, 0.22);
  const skull = mesh(new THREE.SphereGeometry(0.27, 14, 11), skin);
  skull.scale.set(0.95, 1.0, 1.05);
  head.add(skull);
  const jaw = mesh(new THREE.BoxGeometry(0.34, 0.16, 0.34), skinDark, 0, -0.2, 0.1);
  head.add(jaw);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.09, 0.62, 7), skin, sx * 0.42, 0.16, -0.04);
    ear.rotation.z = sx * -1.85; // swept out and slightly back
    ear.scale.z = 0.45;
    head.add(ear);
    const inner = mesh(new THREE.ConeGeometry(0.05, 0.4, 6), mat(0x8a9a5a), sx * 0.4, 0.14, 0.02);
    inner.rotation.z = sx * -1.85;
    inner.scale.z = 0.3;
    head.add(inner);
    const eye = mesh(new THREE.SphereGeometry(0.045, 8, 6), EYE(), sx * 0.11, 0.05, 0.25);
    eye.castShadow = false;
    head.add(eye);
    const brow = mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), skinDark, sx * 0.11, 0.16, 0.24);
    brow.rotation.z = sx * -0.4; // angry slant
    head.add(brow);
  }
  const nose = mesh(new THREE.ConeGeometry(0.07, 0.34, 7), skin, 0, -0.06, 0.36);
  nose.rotation.x = Math.PI / 2 + 0.35;
  head.add(nose);
  // Snaggle teeth along the jaw.
  for (let i = 0; i < 5; i++) {
    const up = i % 2 === 0;
    const tooth = mesh(
      new THREE.ConeGeometry(0.028, up ? 0.13 : 0.09, 5),
      IVORY(),
      -0.12 + i * 0.06, up ? -0.16 : -0.24, 0.27,
    );
    if (!up) tooth.rotation.x = Math.PI;
    head.add(tooth);
  }
  // Scraggly topknot.
  for (let i = 0; i < 3; i++) {
    const tuft = mesh(new THREE.ConeGeometry(0.045, 0.3, 5), mat(0x2c2418), (i - 1) * 0.07, 0.34, -0.05 - Math.abs(i - 1) * 0.04);
    tuft.rotation.z = (i - 1) * -0.35;
    tuft.rotation.x = -0.3;
    head.add(tuft);
  }
  g.add(head);

  return { group: g, labelHeight: 1.95, bobAmp: 0.045 };
}

/**
 * Wolf builder, two sizes (Dec 26): the Dire Wolf (grey, ~2.3 long) and
 * the ordinary Wolf (CR 1/4 — browner, ~3/4 scale, ears up not pinned).
 */
function buildWolf(kind: "dire" | "wolf" = "dire"): MonsterAvatar {
  const g = new THREE.Group();
  const fur = mat(kind === "dire" ? 0x5a5e66 : 0x6e5a43);
  const furDark = mat(kind === "dire" ? 0x3e4249 : 0x4c3d2c);
  const furLight = mat(kind === "dire" ? 0x8a8f98 : 0x9c8a70);

  // Barrel body, chest deeper than hips.
  const body = mesh(new THREE.SphereGeometry(0.52, 14, 11), fur, 0, 0.92, -0.1);
  body.scale.set(0.82, 0.88, 1.75);
  g.add(body);
  const chest = mesh(new THREE.SphereGeometry(0.48, 12, 10), fur, 0, 0.9, 0.55);
  chest.scale.set(0.9, 1.0, 1.0);
  g.add(chest);
  const belly = mesh(new THREE.SphereGeometry(0.44, 12, 9), furLight, 0, 0.74, 0.05);
  belly.scale.set(0.78, 0.8, 1.6);
  g.add(belly);
  // Shaggy mane ridge down the spine.
  for (let i = 0; i < 6; i++) {
    const spike = mesh(
      new THREE.ConeGeometry(0.11, 0.34 - Math.abs(i - 2) * 0.04, 6),
      furDark,
      0, 1.42 - i * 0.035, 0.72 - i * 0.3,
    );
    spike.rotation.x = -0.45;
    spike.scale.x = 0.45;
    g.add(spike);
  }

  // Legs: front pair straight and planted, hind pair bent.
  for (const sx of [-1, 1]) {
    g.add(limb(V(sx * 0.26, 0.78, 0.62), V(sx * 0.28, 0.38, 0.66), 0.11, fur));
    g.add(limb(V(sx * 0.28, 0.38, 0.66), V(sx * 0.28, 0.07, 0.68), 0.075, furDark));
    const pawF = mesh(new THREE.BoxGeometry(0.17, 0.09, 0.3), furDark, sx * 0.28, 0.045, 0.76);
    g.add(pawF);
    // Hind leg: thigh forward, shin back, paw flat.
    g.add(limb(V(sx * 0.3, 0.85, -0.78), V(sx * 0.34, 0.48, -0.52), 0.15, fur));
    g.add(limb(V(sx * 0.34, 0.48, -0.52), V(sx * 0.33, 0.08, -0.82), 0.08, furDark));
    const pawH = mesh(new THREE.BoxGeometry(0.17, 0.09, 0.32), furDark, sx * 0.33, 0.045, -0.72);
    g.add(pawH);
    for (const pz of [0.92, -0.55]) {
      for (let t = -1; t <= 1; t++) {
        const claw = mesh(new THREE.ConeGeometry(0.028, 0.13, 5), IVORY(), sx * 0.28 + t * 0.055, 0.04, pz);
        claw.rotation.x = Math.PI / 2;
        g.add(claw);
      }
    }
  }

  // Bushy tail sweeping back and down.
  const tailPts = [V(0, 1.05, -0.95), V(0.06, 0.88, -1.35), V(0.1, 0.62, -1.68), V(0.08, 0.42, -1.92)];
  for (let i = 0; i < tailPts.length - 1; i++) {
    g.add(limb(tailPts[i], tailPts[i + 1], 0.13 - i * 0.02, i === 2 ? furLight : fur));
  }

  // Head low and forward, snarling: ears back, fangs out.
  const head = new THREE.Group();
  head.position.set(0, 1.12, 1.02);
  head.rotation.x = 0.18;
  const skull = mesh(new THREE.SphereGeometry(0.34, 14, 11), fur);
  skull.scale.set(0.85, 0.9, 1.05);
  head.add(skull);
  // Cheek ruff.
  for (const sx of [-1, 1]) {
    const ruff = mesh(new THREE.ConeGeometry(0.2, 0.55, 7), furDark, sx * 0.3, -0.12, -0.12);
    ruff.rotation.z = sx * 0.7;
    ruff.rotation.x = 0.5;
    ruff.scale.z = 0.55;
    head.add(ruff);
    const ear = mesh(new THREE.ConeGeometry(0.1, 0.34, 6), furDark, sx * 0.19, 0.34, -0.14);
    ear.rotation.set(-0.55, 0, sx * -0.25); // pinned back
    ear.scale.z = 0.5;
    head.add(ear);
    const eye = mesh(new THREE.SphereGeometry(0.042, 8, 6), EYE(), sx * 0.15, 0.1, 0.29);
    eye.castShadow = false;
    head.add(eye);
    const brow = mesh(new THREE.BoxGeometry(0.17, 0.055, 0.09), furDark, sx * 0.15, 0.21, 0.27);
    brow.rotation.z = sx * -0.45;
    head.add(brow);
  }
  // Muzzle + nose + open jaw with fangs.
  const muzzle = mesh(new THREE.ConeGeometry(0.21, 0.62, 9), furLight, 0, -0.08, 0.42);
  muzzle.rotation.x = Math.PI / 2 + 0.1;
  muzzle.scale.set(0.9, 1, 0.78);
  head.add(muzzle);
  const nose = mesh(new THREE.SphereGeometry(0.09, 9, 7), mat(0x1c1a1e, { roughness: 0.45 }), 0, -0.02, 0.72);
  nose.scale.set(1.15, 0.8, 0.8);
  head.add(nose);
  const jaw = mesh(new THREE.BoxGeometry(0.26, 0.09, 0.52), furDark, 0, -0.3, 0.34);
  jaw.rotation.x = 0.38; // dropped open
  head.add(jaw);
  const tongue = mesh(new THREE.BoxGeometry(0.14, 0.035, 0.34), mat(0xa84a5a), 0, -0.27, 0.44);
  tongue.rotation.x = 0.42;
  head.add(tongue);
  for (const sx of [-1, 1]) {
    const fang = mesh(new THREE.ConeGeometry(0.04, 0.24, 6), IVORY(), sx * 0.13, -0.26, 0.58);
    fang.rotation.x = Math.PI - 0.15;
    head.add(fang);
    const fangLow = mesh(new THREE.ConeGeometry(0.032, 0.16, 6), IVORY(), sx * 0.1, -0.3, 0.56);
    head.add(fangLow);
  }
  for (let i = 0; i < 4; i++) {
    const tooth = mesh(new THREE.ConeGeometry(0.026, 0.1, 5), IVORY(), -0.075 + i * 0.05, -0.24, 0.62);
    tooth.rotation.x = Math.PI;
    head.add(tooth);
  }
  g.add(head);

  if (kind === "wolf") {
    // Ordinary wolf: same silhouette, smaller and lighter on its feet.
    g.scale.setScalar(0.74);
    return { group: g, labelHeight: 1.45, bobAmp: 0.035 };
  }
  return { group: g, labelHeight: 1.85, bobAmp: 0.03 };
}

/** Owlbear: ~2.9 units of beak, feathers, and bear. Faces +z. */
function buildOwlbear(): MonsterAvatar {
  const g = new THREE.Group();
  const fur = mat(0x5d4630);
  const furDark = mat(0x43301f);
  const feather = mat(0x8a6a42);
  const featherLight = mat(0xc9a86a);

  // Massive hind legs + plantigrade paws with claws.
  for (const sx of [-1, 1]) {
    g.add(limb(V(sx * 0.42, 1.0, -0.05), V(sx * 0.5, 0.5, 0.08), 0.24, fur));
    g.add(limb(V(sx * 0.5, 0.5, 0.08), V(sx * 0.5, 0.1, 0.02), 0.17, furDark));
    const paw = mesh(new THREE.BoxGeometry(0.34, 0.16, 0.62), furDark, sx * 0.5, 0.08, 0.22);
    g.add(paw);
    for (let t = -1; t <= 1; t++) {
      const claw = mesh(new THREE.ConeGeometry(0.05, 0.26, 6), IVORY(), sx * 0.5 + t * 0.11, 0.07, 0.6);
      claw.rotation.x = Math.PI / 2 + 0.2;
      g.add(claw);
    }
  }

  // Barrel torso leaning forward, feathered chest bib.
  const torso = mesh(new THREE.SphereGeometry(0.78, 16, 13), fur, 0, 1.62, 0);
  torso.scale.set(1.0, 1.18, 0.92);
  torso.rotation.x = 0.14;
  g.add(torso);
  const bib = mesh(new THREE.SphereGeometry(0.62, 14, 11), featherLight, 0, 1.78, 0.42);
  bib.scale.set(0.82, 1.15, 0.55);
  g.add(bib);
  // Feather scallops down the bib.
  for (let row = 0; row < 4; row++) {
    for (let col = -1; col <= 1; col++) {
      const scallop = mesh(
        new THREE.ConeGeometry(0.13, 0.3, 6),
        row % 2 ? feather : featherLight,
        col * 0.26, 2.14 - row * 0.3, 0.78 - Math.abs(col) * 0.08 - row * 0.03,
      );
      scallop.rotation.x = Math.PI - 0.35;
      scallop.scale.z = 0.4;
      g.add(scallop);
    }
  }
  // Shoulder hump of dark feathers.
  const hump = mesh(new THREE.SphereGeometry(0.66, 14, 10), feather, 0, 2.28, -0.28);
  hump.scale.set(1.05, 0.8, 0.9);
  g.add(hump);

  // Huge arms ending in clawed paws, raised to swipe.
  for (const sx of [-1, 1]) {
    g.add(limb(V(sx * 0.72, 2.1, 0.1), V(sx * 1.02, 1.62, 0.42), 0.21, fur));
    g.add(limb(V(sx * 1.02, 1.62, 0.42), V(sx * 0.94, 1.18, 0.78), 0.16, furDark));
    const paw = mesh(new THREE.SphereGeometry(0.24, 11, 9), furDark, sx * 0.94, 1.12, 0.86);
    paw.scale.set(1, 0.85, 1.15);
    g.add(paw);
    for (let t = -1; t <= 1; t++) {
      const claw = mesh(new THREE.ConeGeometry(0.045, 0.34, 6), IVORY(), sx * 0.94 + t * 0.13, 1.0, 1.12);
      claw.rotation.x = Math.PI / 2 + 0.55;
      g.add(claw);
    }
    // Feather fringe along the forearm.
    for (let i = 0; i < 3; i++) {
      const fringe = mesh(
        new THREE.ConeGeometry(0.09, 0.4, 6),
        feather,
        sx * (1.06 - i * 0.03), 1.72 - i * 0.2, 0.3 + i * 0.14,
      );
      fringe.rotation.x = Math.PI - 0.5;
      fringe.scale.z = 0.4;
      g.add(fringe);
    }
  }

  // Owl head: facial disc, ear tufts, hooked beak, huge eyes.
  const head = new THREE.Group();
  head.position.set(0, 2.78, 0.34);
  head.rotation.x = 0.16;
  const skull = mesh(new THREE.SphereGeometry(0.52, 16, 13), feather);
  skull.scale.set(1.05, 0.95, 0.92);
  head.add(skull);
  const disc = mesh(new THREE.CylinderGeometry(0.44, 0.47, 0.14, 18), featherLight, 0, -0.02, 0.4);
  disc.rotation.x = Math.PI / 2 - 0.12;
  head.add(disc);
  for (const sx of [-1, 1]) {
    const tuft = mesh(new THREE.ConeGeometry(0.13, 0.62, 7), furDark, sx * 0.4, 0.52, -0.05);
    tuft.rotation.z = sx * -0.4;
    tuft.scale.z = 0.5;
    head.add(tuft);
    // Big amber eye in a dark ring — the owl read.
    const ring = mesh(new THREE.TorusGeometry(0.14, 0.045, 7, 16), furDark, sx * 0.21, 0.1, 0.47);
    head.add(ring);
    const eye = mesh(new THREE.SphereGeometry(0.105, 11, 9), EYE(), sx * 0.21, 0.1, 0.48);
    eye.castShadow = false;
    head.add(eye);
    const pupil = mesh(new THREE.SphereGeometry(0.05, 9, 7), mat(0x14100c, { roughness: 0.35 }), sx * 0.21, 0.1, 0.56);
    pupil.castShadow = false;
    head.add(pupil);
    const brow = mesh(new THREE.BoxGeometry(0.3, 0.09, 0.1), featherLight, sx * 0.22, 0.34, 0.44);
    brow.rotation.z = sx * 0.5; // V-brow, furious owl
    head.add(brow);
  }
  // Hooked beak: upper cone curving down over a smaller lower beak.
  const beak = mesh(new THREE.ConeGeometry(0.17, 0.52, 8), mat(0xd8a83a, { roughness: 0.55 }), 0, -0.14, 0.62);
  beak.rotation.x = Math.PI / 2 + 0.55;
  beak.scale.set(0.85, 1, 1);
  head.add(beak);
  const beakTip = mesh(new THREE.ConeGeometry(0.09, 0.3, 7), mat(0xb8862a, { roughness: 0.55 }), 0, -0.38, 0.72);
  beakTip.rotation.x = Math.PI - 0.35;
  head.add(beakTip);
  const lowerBeak = mesh(new THREE.ConeGeometry(0.11, 0.3, 7), mat(0xc99834, { roughness: 0.55 }), 0, -0.42, 0.5);
  lowerBeak.rotation.x = Math.PI / 2 + 0.25;
  head.add(lowerBeak);
  g.add(head);

  return { group: g, labelHeight: 3.65, bobAmp: 0.05 };
}

/** Giant Rat: dog-sized, low-slung, pink tail snaking behind. Faces +z. */
function buildGiantRat(): MonsterAvatar {
  const g = new THREE.Group();
  const fur = mat(0x5c4a38);
  const furDark = mat(0x42342a);
  const pink = mat(0xb98a7a, { roughness: 0.6 });

  const body = mesh(new THREE.SphereGeometry(0.4, 12, 10), fur, 0, 0.42, -0.1);
  body.scale.set(0.85, 0.8, 1.5);
  g.add(body);
  const rump = mesh(new THREE.SphereGeometry(0.36, 11, 9), furDark, 0, 0.46, -0.55);
  rump.scale.set(0.9, 0.85, 1.0);
  g.add(rump);
  // Coarse back ridge.
  for (let i = 0; i < 5; i++) {
    const spike = mesh(new THREE.ConeGeometry(0.05, 0.2, 5), furDark, 0, 0.78 - i * 0.03, 0.25 - i * 0.22);
    spike.rotation.x = -0.5;
    spike.scale.x = 0.4;
    g.add(spike);
  }
  // Short legs + pink feet.
  for (const sx of [-1, 1]) {
    for (const zz of [0.28, -0.52]) {
      g.add(limb(V(sx * 0.22, 0.3, zz), V(sx * 0.24, 0.06, zz + 0.03), 0.07, furDark));
      const foot = mesh(new THREE.BoxGeometry(0.11, 0.05, 0.22), pink, sx * 0.24, 0.03, zz + 0.1);
      g.add(foot);
    }
  }
  // Long scaly tail, segmented and curling.
  const tailPts = [V(0, 0.4, -0.85), V(0.1, 0.28, -1.25), V(-0.08, 0.16, -1.6), V(0.14, 0.1, -1.9), V(0.3, 0.14, -2.05)];
  for (let i = 0; i < tailPts.length - 1; i++) {
    g.add(limb(tailPts[i], tailPts[i + 1], 0.055 - i * 0.008, pink));
  }
  // Wedge head, round ears, incisors.
  const head = new THREE.Group();
  head.position.set(0, 0.48, 0.55);
  const skull = mesh(new THREE.SphereGeometry(0.26, 12, 10), fur);
  skull.scale.set(0.85, 0.85, 1.1);
  head.add(skull);
  const snout = mesh(new THREE.ConeGeometry(0.16, 0.42, 8), furDark, 0, -0.06, 0.3);
  snout.rotation.x = Math.PI / 2 + 0.15;
  snout.scale.set(0.85, 1, 0.8);
  head.add(snout);
  const nose = mesh(new THREE.SphereGeometry(0.055, 8, 6), pink, 0, -0.02, 0.52);
  head.add(nose);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.03, 10), pink, sx * 0.15, 0.24, -0.05);
    ear.rotation.x = 0.4;
    ear.rotation.z = sx * -0.3;
    head.add(ear);
    const eye = mesh(new THREE.SphereGeometry(0.04, 8, 6), mat(0xb03030, { emissive: 0x660000, emissiveIntensity: 0.9, roughness: 0.4 }), sx * 0.13, 0.08, 0.2);
    eye.castShadow = false;
    head.add(eye);
    // Whiskers.
    for (let w = 0; w < 3; w++) {
      head.add(limb(V(sx * 0.08, -0.04 + w * 0.03, 0.42), V(sx * 0.42, -0.1 + w * 0.07, 0.62), 0.006, IVORY()));
    }
  }
  // Big yellow incisors.
  for (const sx of [-1, 1]) {
    const tooth = mesh(new THREE.BoxGeometry(0.05, 0.16, 0.03), mat(0xd8c86a), sx * 0.045, -0.2, 0.38);
    tooth.rotation.x = 0.15;
    head.add(tooth);
  }
  g.add(head);
  return { group: g, labelHeight: 1.15, bobAmp: 0.03 };
}

/** Stirge: a fist-sized body on leathery wings, all proboscis. Hovers. */
function buildStirge(): MonsterAvatar {
  const g = new THREE.Group();
  const hide = mat(0x7a4a3a);
  const wing = mat(0x9a5a44, { roughness: 0.7 });
  const body = new THREE.Group();
  body.position.y = 1.25; // it flies — combat staging bobs the group

  const abdomen = mesh(new THREE.SphereGeometry(0.24, 11, 9), hide, 0, 0, -0.1);
  abdomen.scale.set(0.9, 0.9, 1.4);
  body.add(abdomen);
  const thorax = mesh(new THREE.SphereGeometry(0.17, 10, 8), mat(0x5f382a), 0, 0.03, 0.18);
  body.add(thorax);
  // Leathery wings, swept up in a V.
  for (const sx of [-1, 1]) {
    const w = mesh(new THREE.ConeGeometry(0.34, 1.15, 4), wing, sx * 0.52, 0.34, -0.08);
    w.rotation.z = sx * -1.95;
    w.rotation.y = sx * 0.35;
    w.scale.set(1, 1, 0.16);
    body.add(w);
  }
  // Four dangling clawed legs.
  for (const sx of [-1, 1]) {
    for (const zz of [0.12, -0.18]) {
      body.add(limb(V(sx * 0.1, -0.1, zz), V(sx * 0.2, -0.34, zz - 0.05), 0.028, mat(0x4a2c20)));
      const claw = mesh(new THREE.ConeGeometry(0.025, 0.1, 5), IVORY(), sx * 0.21, -0.4, zz - 0.06);
      claw.rotation.x = Math.PI;
      body.add(claw);
    }
  }
  // Head: bulging eyes + the needle.
  for (const sx of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.075, 9, 7), EYE(), sx * 0.1, 0.1, 0.3);
    eye.castShadow = false;
    body.add(eye);
  }
  const needle = mesh(new THREE.ConeGeometry(0.035, 0.62, 6), mat(0x2c2422, { roughness: 0.4 }), 0, -0.05, 0.55);
  needle.rotation.x = Math.PI / 2 + 0.25;
  body.add(needle);
  g.add(body);
  return { group: g, labelHeight: 1.95, bobAmp: 0.09 };
}

/** Giant Centipede: segments rearing up out of the leaf litter. */
function buildGiantCentipede(): MonsterAvatar {
  const g = new THREE.Group();
  const shell = mat(0x8a5a26, { roughness: 0.5 });
  const shellDark = mat(0x5f3c1a, { roughness: 0.5 });
  const legMat = mat(0xc9a86a);

  // Body path: flat along the ground at the back, rearing up at front.
  const path: THREE.Vector3[] = [];
  const N = 11;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1); // 0 = head end (front, +z), 1 = tail
    const z = 1.15 - t * 2.5;
    const y = t < 0.35 ? 0.95 - t * 2.2 : 0.18;
    path.push(V(0, Math.max(0.18, y), z));
  }
  path.forEach((p, i) => {
    const r = 0.21 - Math.abs(i - 2) * 0.008;
    const seg = mesh(new THREE.SphereGeometry(r, 10, 8), i % 2 ? shell : shellDark, p.x, p.y, p.z);
    seg.scale.set(1.15, 0.8, 1.05);
    g.add(seg);
    // A pair of legs per segment, splayed.
    for (const sx of [-1, 1]) {
      const hip = V(p.x + sx * r * 1.05, p.y - 0.04, p.z);
      const foot = V(p.x + sx * (r + 0.3), Math.max(0.03, p.y - 0.42), p.z + (i % 2 ? 0.06 : -0.06));
      g.add(limb(hip, foot, 0.028, legMat));
    }
  });
  // Head: antennae + fangs.
  const headP = path[0];
  for (const sx of [-1, 1]) {
    g.add(limb(V(sx * 0.08, headP.y + 0.1, headP.z + 0.15), V(sx * 0.34, headP.y + 0.42, headP.z + 0.55), 0.016, legMat));
    const fang = mesh(new THREE.ConeGeometry(0.04, 0.22, 5), IVORY(), sx * 0.11, headP.y - 0.2, headP.z + 0.22);
    fang.rotation.x = Math.PI - 0.4;
    g.add(fang);
    const eye = mesh(new THREE.SphereGeometry(0.032, 7, 6), mat(0x1c1410, { roughness: 0.3 }), sx * 0.13, headP.y + 0.08, headP.z + 0.14);
    eye.castShadow = false;
    g.add(eye);
  }
  return { group: g, labelHeight: 1.6, bobAmp: 0.04 };
}

/** Giant Poisonous Snake: coils on the ground, neck up, tongue out. */
function buildGiantSnake(): MonsterAvatar {
  const g = new THREE.Group();
  const scale = mat(0x3f6b34, { roughness: 0.45 });
  const scaleDark = mat(0x27401f, { roughness: 0.45 });
  const belly = mat(0xc9bd8a, { roughness: 0.6 });

  // Two stacked coils.
  for (const [r, y, m] of [[0.62, 0.14, scale], [0.45, 0.38, scaleDark]] as const) {
    const coil = mesh(new THREE.TorusGeometry(r, 0.17, 9, 22), m, 0, y, -0.15);
    coil.rotation.x = Math.PI / 2;
    g.add(coil);
  }
  // Tail tip slipping out of the coils.
  g.add(limb(V(-0.55, 0.14, -0.3), V(-1.0, 0.1, -0.62), 0.09, scaleDark));
  g.add(limb(V(-1.0, 0.1, -0.62), V(-1.3, 0.12, -0.5), 0.05, scale));
  // Neck rising in an S from the coils to the head.
  const neckPts = [V(0.25, 0.4, 0.28), V(0.18, 0.85, 0.42), V(0.05, 1.25, 0.36), V(0, 1.52, 0.5)];
  for (let i = 0; i < neckPts.length - 1; i++) {
    g.add(limb(neckPts[i], neckPts[i + 1], 0.155 - i * 0.015, i === 1 ? belly : scale));
  }
  // Head: flat wedge, eyes, forked tongue, fangs.
  const head = new THREE.Group();
  head.position.set(0, 1.6, 0.58);
  head.rotation.x = 0.25;
  const skull = mesh(new THREE.SphereGeometry(0.2, 11, 9), scale);
  skull.scale.set(1.05, 0.62, 1.45);
  head.add(skull);
  const jaw = mesh(new THREE.BoxGeometry(0.26, 0.06, 0.44), belly, 0, -0.1, 0.08);
  head.add(jaw);
  for (const sx of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.042, 8, 6), EYE(), sx * 0.11, 0.08, 0.14);
    eye.castShadow = false;
    head.add(eye);
    const fang = mesh(new THREE.ConeGeometry(0.028, 0.15, 5), IVORY(), sx * 0.08, -0.14, 0.3);
    fang.rotation.x = Math.PI;
    head.add(fang);
    const tongue = mesh(new THREE.BoxGeometry(0.025, 0.015, 0.3), mat(0xc23b4e), sx * 0.045, -0.06, 0.5);
    tongue.rotation.y = sx * 0.28;
    head.add(tongue);
  }
  g.add(head);
  return { group: g, labelHeight: 2.15, bobAmp: 0.03 };
}

/** Giant Frog: a squat green boulder with eyes on top. Faces +z. */
function buildGiantFrog(): MonsterAvatar {
  const g = new THREE.Group();
  const skin = mat(0x5a7038);
  const skinDark = mat(0x42552a);
  const throat = mat(0xd8cf9a);

  const body = mesh(new THREE.SphereGeometry(0.58, 14, 11), skin, 0, 0.5, -0.05);
  body.scale.set(1.15, 0.78, 1.05);
  g.add(body);
  // Warty bumps.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const bump = mesh(new THREE.SphereGeometry(0.07, 7, 6), skinDark, Math.cos(a) * 0.4, 0.82 - Math.abs(Math.sin(a)) * 0.12, -0.1 + Math.sin(a) * 0.35);
    g.add(bump);
  }
  // Pale throat sac.
  const sac = mesh(new THREE.SphereGeometry(0.34, 11, 9), throat, 0, 0.38, 0.38);
  sac.scale.set(1.05, 0.8, 0.7);
  g.add(sac);
  // Head is all brow + mouth line.
  const brow = mesh(new THREE.SphereGeometry(0.42, 12, 9), skin, 0, 0.78, 0.3);
  brow.scale.set(1.15, 0.6, 0.8);
  g.add(brow);
  const mouth = mesh(new THREE.BoxGeometry(0.62, 0.035, 0.05), skinDark, 0, 0.62, 0.62);
  mouth.rotation.x = 0.2;
  g.add(mouth);
  for (const sx of [-1, 1]) {
    // Eye turrets.
    const turret = mesh(new THREE.SphereGeometry(0.13, 9, 7), skin, sx * 0.26, 1.0, 0.32);
    g.add(turret);
    const eye = mesh(new THREE.SphereGeometry(0.095, 9, 7), mat(0xd8a83a, { emissive: 0x8a5a00, emissiveIntensity: 0.5, roughness: 0.3 }), sx * 0.26, 1.06, 0.36);
    eye.castShadow = false;
    g.add(eye);
    const pupil = mesh(new THREE.BoxGeometry(0.11, 0.028, 0.03), mat(0x14100c), sx * 0.26, 1.07, 0.45);
    g.add(pupil);
    // Folded hind leg: big thigh + long foot.
    const thigh = mesh(new THREE.SphereGeometry(0.3, 10, 8), skinDark, sx * 0.62, 0.42, -0.28);
    thigh.scale.set(0.6, 0.9, 1.3);
    g.add(thigh);
    const foot = mesh(new THREE.BoxGeometry(0.16, 0.06, 0.55), skin, sx * 0.6, 0.04, 0.18);
    g.add(foot);
    // Slim front leg planted.
    g.add(limb(V(sx * 0.34, 0.45, 0.42), V(sx * 0.4, 0.06, 0.5), 0.06, skin));
    for (let t = -1; t <= 1; t++) {
      const toe = mesh(new THREE.ConeGeometry(0.028, 0.16, 5), skin, sx * 0.4 + t * 0.06, 0.03, 0.62);
      toe.rotation.x = Math.PI / 2;
      g.add(toe);
    }
  }
  return { group: g, labelHeight: 1.5, bobAmp: 0.05 };
}

/** Bandit: hooded, leather-clad, short sword out. Faces +z. */
function buildBandit(): MonsterAvatar {
  const g = new THREE.Group();
  const cloth = mat(0x4a4038);
  const leatherM = LEATHER();
  const skin = mat(0xc9a180);
  const hood = mat(0x3a4a34);

  // Legs in worn boots.
  for (const sx of [-1, 1]) {
    g.add(limb(V(sx * 0.14, 0.85, 0), V(sx * 0.17, 0.45, 0.03), 0.085, cloth));
    g.add(limb(V(sx * 0.17, 0.45, 0.03), V(sx * 0.18, 0.08, 0.02), 0.07, leatherM));
    const boot = mesh(new THREE.BoxGeometry(0.13, 0.08, 0.3), leatherM, sx * 0.18, 0.04, 0.09);
    g.add(boot);
  }
  // Torso: leather cuirass over a tunic, belt with a pouch.
  const torso = mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.66, 10), leatherM, 0, 1.18, 0);
  g.add(torso);
  const tunic = mesh(new THREE.CylinderGeometry(0.33, 0.38, 0.22, 10), cloth, 0, 0.82, 0);
  g.add(tunic);
  const belt = mesh(new THREE.TorusGeometry(0.31, 0.04, 7, 16), mat(0x2c2018), 0, 0.98, 0);
  belt.rotation.x = Math.PI / 2;
  g.add(belt);
  const pouch = mesh(new THREE.BoxGeometry(0.16, 0.2, 0.09), cloth, 0.26, 0.86, 0.2);
  g.add(pouch);
  // Cloak over the back.
  const cloak = mesh(new THREE.ConeGeometry(0.42, 1.15, 9, 1, true), hood, 0, 1.25, -0.16);
  cloak.rotation.x = 0.16;
  g.add(cloak);

  // Right arm raised with a short sword; left arm loose.
  g.add(limb(V(0.28, 1.44, 0.02), V(0.48, 1.24, 0.2), 0.07, cloth));
  g.add(limb(V(0.48, 1.24, 0.2), V(0.52, 1.44, 0.4), 0.055, skin));
  g.add(mesh(new THREE.SphereGeometry(0.075, 8, 7), skin, 0.52, 1.46, 0.42));
  const sword = new THREE.Group();
  sword.position.set(0.52, 1.46, 0.42);
  sword.rotation.set(-0.4, 0, -0.3);
  sword.add(mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.16, 7), leatherM, 0, 0.02, 0));
  sword.add(mesh(new THREE.BoxGeometry(0.15, 0.03, 0.045), mat(0x7a6a4a, { metalness: 0.5, roughness: 0.5 }), 0, 0.12, 0));
  sword.add(mesh(new THREE.BoxGeometry(0.06, 0.5, 0.018), STEEL(), 0, 0.38, 0));
  const tip = mesh(new THREE.ConeGeometry(0.042, 0.14, 4), STEEL(), 0, 0.7, 0);
  tip.scale.z = 0.35;
  tip.rotation.y = Math.PI / 4;
  sword.add(tip);
  g.add(sword);
  g.add(limb(V(-0.28, 1.44, 0.02), V(-0.44, 1.16, 0.14), 0.07, cloth));
  g.add(limb(V(-0.44, 1.16, 0.14), V(-0.4, 0.94, 0.3), 0.055, skin));
  g.add(mesh(new THREE.SphereGeometry(0.075, 8, 7), skin, -0.4, 0.92, 0.32));

  // Hooded head with a sly face.
  const head = new THREE.Group();
  head.position.set(0, 1.72, 0.02);
  const face = mesh(new THREE.SphereGeometry(0.21, 12, 10), skin);
  face.scale.set(0.9, 1.05, 0.95);
  head.add(face);
  const hoodMesh = mesh(new THREE.SphereGeometry(0.26, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.62), hood, 0, 0.05, -0.03);
  hoodMesh.rotation.x = -0.25;
  head.add(hoodMesh);
  const hoodPoint = mesh(new THREE.ConeGeometry(0.12, 0.4, 7), hood, 0, 0.3, -0.22);
  hoodPoint.rotation.x = -0.9;
  head.add(hoodPoint);
  for (const sx of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.032, 7, 6), mat(0x241a12, { roughness: 0.35 }), sx * 0.08, 0.03, 0.19);
    eye.castShadow = false;
    head.add(eye);
  }
  // Scar + grin.
  const scar = mesh(new THREE.BoxGeometry(0.02, 0.14, 0.012), mat(0xa87a5f), 0.12, -0.02, 0.2);
  scar.rotation.z = 0.5;
  head.add(scar);
  const grin = mesh(new THREE.BoxGeometry(0.13, 0.022, 0.02), mat(0x5f4034), 0.02, -0.11, 0.19);
  grin.rotation.z = 0.12;
  head.add(grin);
  // Stubble jaw.
  const jaw = mesh(new THREE.SphereGeometry(0.17, 10, 7), mat(0x8a6a4e), 0, -0.13, 0.05);
  jaw.scale.set(0.85, 0.6, 0.85);
  head.add(jaw);
  g.add(head);

  return { group: g, labelHeight: 2.2, bobAmp: 0.03 };
}

/** Build a monster avatar by registry name; unknown names get the goblin. */
export function buildMonsterAvatar(name: string): MonsterAvatar {
  switch (name) {
    case "Dire Wolf":
      return buildWolf("dire");
    case "Wolf":
      return buildWolf("wolf");
    case "Owlbear":
      return buildOwlbear();
    case "Giant Rat":
      return buildGiantRat();
    case "Stirge":
      return buildStirge();
    case "Giant Centipede":
      return buildGiantCentipede();
    case "Giant Poisonous Snake":
      return buildGiantSnake();
    case "Giant Frog":
      return buildGiantFrog();
    case "Bandit":
      return buildBandit();
    case "Goblin Scout":
    default:
      return buildGoblin();
  }
}
