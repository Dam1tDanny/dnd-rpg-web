// Species-first hero avatar for the 3D clearing (Dec 18, 2026).
//
// Danny's direction: "race should dictate how the character looks more
// than the class, and in the meadow everyone looks like a wizard."
// So the silhouette is the species — half-orc bulk + tusks + mohawk,
// dragonborn snout/horns/tail, dwarf beard + helmet, gnome wizard hat,
// aasimar halo + wings — and the class is the accent: outfit color and
// the prop in the right hand (sword, axe, bow, lute, staff, orb...).
//
// Everything is primitives (cones/spheres/cylinders/torus), flat-shaded
// to match the clearing: zero asset weight, so the single-file build
// doesn't grow. Pure three.js, no DOM — explore3d.ts owns the scene,
// and tools/render-avatar-qa.mjs can render this module headlessly for
// visual QA of each species.

import * as THREE from "three";

export interface HeroLook {
  species: string;
  className: string;
}

export interface HeroAvatar {
  group: THREE.Group;
  /** Right-hand prop group (origin at the grip) for walk sway. */
  prop: THREE.Group;
  /** Emissive material to pulse (staff/orb casters), else null. */
  glowMat: THREE.MeshStandardMaterial | null;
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
const GOLD = () => mat(0xd4af37, { roughness: 0.4, metalness: 0.6 });
const WOOD = () => mat(0x5d4630);
const LEATHER = () => mat(0x4a3421);
const IVORY = () => mat(0xe8e0d0);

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

/** Cylinder stretched between two points (arms, tail segments, strings). */
function limb(
  from: THREE.Vector3,
  to: THREE.Vector3,
  r: number,
  material: THREE.Material,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r, len, 8), material);
  m.position.copy(from).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  m.castShadow = true;
  return m;
}

interface SpeciesSpec {
  /** Overall height multiplier (dwarf/halfling/gnome read small). */
  height: number;
  /** Width multiplier (half-orc/dwarf read broad). */
  bulk: number;
  skin: number;
  /** Head radius multiplier. */
  headR: number;
  /** Arm thickness multiplier. */
  armR: number;
}

const SPECIES: Record<string, SpeciesSpec> = {
  Human:      { height: 1.0,  bulk: 1.0,  skin: 0xe0aa84, headR: 1.0,  armR: 1.0 },
  Elf:        { height: 1.08, bulk: 0.88, skin: 0xf0d4b8, headR: 0.95, armR: 0.85 },
  Dwarf:      { height: 0.8,  bulk: 1.28, skin: 0xd9986e, headR: 1.12, armR: 1.3 },
  Halfling:   { height: 0.68, bulk: 0.95, skin: 0xe8b48c, headR: 1.15, armR: 0.9 },
  Dragonborn: { height: 1.05, bulk: 1.12, skin: 0x9a4630, headR: 1.02, armR: 1.15 },
  Tiefling:   { height: 1.0,  bulk: 0.95, skin: 0xb84a3c, headR: 1.0,  armR: 0.95 },
  Gnome:      { height: 0.62, bulk: 0.9,  skin: 0xeab88e, headR: 1.25, armR: 0.85 },
  "Half-Orc": { height: 1.04, bulk: 1.32, skin: 0x6b8a4a, headR: 1.05, armR: 1.45 },
  Aasimar:    { height: 1.02, bulk: 0.95, skin: 0xf2d8ae, headR: 1.0,  armR: 0.95 },
};

interface ClassSpec {
  outfit: number;
  accent: number;
  /** Casters get a cloak cone behind the torso. */
  cloak: boolean;
  hood: boolean;
}

const CLASSES: Record<string, ClassSpec> = {
  Fighter:   { outfit: 0x4a5a74, accent: 0x8a94a8, cloak: false, hood: false },
  Barbarian: { outfit: 0x6b4a2a, accent: 0x8a5c33, cloak: false, hood: false },
  Rogue:     { outfit: 0x3a4038, accent: 0x23282a, cloak: true,  hood: true },
  Wizard:    { outfit: 0x2e3a6b, accent: 0x36447c, cloak: true,  hood: true },
  Cleric:    { outfit: 0xd8d2c2, accent: 0xd4af37, cloak: true,  hood: false },
  Paladin:   { outfit: 0x9aa4b4, accent: 0xd4af37, cloak: true,  hood: false },
  Ranger:    { outfit: 0x3f5a34, accent: 0x5d4630, cloak: true,  hood: true },
  Warlock:   { outfit: 0x3d2a52, accent: 0x6a3fa0, cloak: true,  hood: true },
  Druid:     { outfit: 0x55663a, accent: 0x7a8a4d, cloak: true,  hood: false },
  Monk:      { outfit: 0xc07a2a, accent: 0x8a4a1e, cloak: false, hood: false },
  Bard:      { outfit: 0x6e2a3c, accent: 0xd4af37, cloak: false, hood: false },
  Sorcerer:  { outfit: 0x1f5a5e, accent: 0x2e8a8e, cloak: true,  hood: false },
};

/** Species head features, built around a head sphere at local origin. */
function buildHead(species: string, spec: SpeciesSpec, outfit: number): THREE.Group {
  const head = new THREE.Group();
  const skin = mat(spec.skin);
  const r = 0.3 * spec.headR;
  const skull = mesh(new THREE.SphereGeometry(r, 16, 12), skin);
  skull.scale.set(0.94, 1.05, 0.98);
  head.add(skull);
  // Eyes: small dark beads, readable in close orbit shots.
  for (const sx of [-1, 1]) {
    const eye = mesh(
      new THREE.SphereGeometry(0.032, 8, 6),
      mat(0x1a1210, { roughness: 0.4 }),
      sx * r * 0.38,
      r * 0.12,
      r * 0.92,
    );
    eye.castShadow = false;
    head.add(eye);
  }

  switch (species) {
    case "Half-Orc": {
      // Heavy jaw + underbite tusks + brow ridge + mohawk + pointed ears.
      const jaw = mesh(new THREE.BoxGeometry(r * 1.35, r * 0.72, r * 1.05), skin, 0, -r * 0.72, r * 0.18);
      head.add(jaw);
      for (const sx of [-1, 1]) {
        const tusk = mesh(new THREE.ConeGeometry(0.045, 0.24, 7), IVORY(), sx * r * 0.52, -r * 0.42, r * 0.78);
        tusk.rotation.z = sx * -0.18;
        head.add(tusk);
        const ear = mesh(new THREE.ConeGeometry(0.07, 0.3, 6), skin, sx * r * 1.05, r * 0.15, 0);
        ear.rotation.z = sx * -1.25;
        head.add(ear);
      }
      const brow = mesh(new THREE.BoxGeometry(r * 1.5, r * 0.34, r * 0.5), skin, 0, r * 0.42, r * 0.78);
      head.add(brow);
      const hairMat = mat(0x241a14);
      const mohawk = mesh(new THREE.BoxGeometry(0.09, 0.36, r * 1.9), hairMat, 0, r * 1.12, -r * 0.1);
      mohawk.rotation.x = 0.12;
      head.add(mohawk);
      for (let i = 0; i < 4; i++) {
        const spike = mesh(
          new THREE.ConeGeometry(0.07, 0.3 - i * 0.04, 5),
          hairMat,
          0,
          r * 1.3,
          r * (0.62 - i * 0.42),
        );
        spike.rotation.x = -0.25 + i * 0.12;
        head.add(spike);
      }
      break;
    }
    case "Dragonborn": {
      // Snout + swept horns + crest spikes; scale color carries the read.
      const snout = mesh(new THREE.ConeGeometry(r * 0.8, r * 2.3, 8), skin, 0, -r * 0.22, r * 1.25);
      snout.rotation.x = Math.PI / 2 + 0.12;
      snout.scale.set(1.05, 1, 0.72);
      head.add(snout);
      const jaw = mesh(new THREE.ConeGeometry(r * 0.55, r * 1.7, 8), mat(0xc98a5a), 0, -r * 0.58, r * 1.0);
      jaw.rotation.x = Math.PI / 2 + 0.05;
      jaw.scale.set(1, 1, 0.55);
      head.add(jaw);
      for (const sx of [-1, 1]) {
        const horn = mesh(new THREE.ConeGeometry(0.09, 0.98, 7), mat(0xd8c49a), sx * r * 0.66, r * 0.95, -r * 0.5);
        horn.rotation.set(-1.25, 0, sx * 0.18);
        head.add(horn);
        const brow = mesh(new THREE.BoxGeometry(r * 0.62, r * 0.3, r * 0.55), skin, sx * r * 0.42, r * 0.45, r * 0.72);
        brow.rotation.z = sx * 0.25;
        head.add(brow);
        // Frill spike at the jaw hinge.
        const frill = mesh(new THREE.ConeGeometry(0.07, 0.42, 6), mat(0x7a3424), sx * r * 1.0, -r * 0.1, -r * 0.35);
        frill.rotation.z = sx * -1.35;
        head.add(frill);
      }
      for (let i = 0; i < 3; i++) {
        const crest = mesh(
          new THREE.ConeGeometry(0.07, 0.34 - i * 0.06, 6),
          mat(0x7a3424),
          0,
          r * (1.05 - i * 0.16),
          -r * (0.15 + i * 0.45),
        );
        crest.rotation.x = -0.55 - i * 0.2;
        head.add(crest);
      }
      break;
    }
    case "Dwarf": {
      // The beard IS the dwarf: big russet cone + braids with gold rings,
      // steel half-helmet on top.
      const beardMat = mat(0xa85a28);
      const beard = mesh(new THREE.ConeGeometry(r * 1.18, r * 3.6, 10), beardMat, 0, -r * 2.0, r * 0.88);
      beard.rotation.x = Math.PI - 0.16;
      beard.scale.set(1, 1, 0.72);
      head.add(beard);
      const mustache = mesh(new THREE.BoxGeometry(r * 1.7, r * 0.42, r * 0.5), beardMat, 0, -r * 0.38, r * 0.82);
      head.add(mustache);
      for (const sx of [-1, 1]) {
        const braid = mesh(new THREE.CylinderGeometry(0.075, 0.055, r * 2.0, 7), beardMat, sx * r * 0.95, -r * 1.35, r * 0.55);
        braid.rotation.z = sx * 0.1;
        head.add(braid);
        const ring = mesh(new THREE.TorusGeometry(0.085, 0.028, 6, 12), GOLD(), sx * r * 1.02, -r * 2.05, r * 0.55);
        ring.rotation.x = Math.PI / 2;
        head.add(ring);
        const brow = mesh(new THREE.BoxGeometry(r * 0.62, r * 0.3, r * 0.4), beardMat, sx * r * 0.4, r * 0.4, r * 0.85);
        head.add(brow);
        const sideHair = mesh(new THREE.BoxGeometry(r * 0.42, r * 1.5, r * 0.8), beardMat, sx * r * 1.02, -r * 0.55, -r * 0.1);
        head.add(sideHair);
      }
      const nose = mesh(new THREE.SphereGeometry(r * 0.34, 10, 8), mat(0xe0a878), 0, -r * 0.05, r * 0.98);
      head.add(nose);
      const helm = mesh(
        new THREE.SphereGeometry(r * 1.14, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
        STEEL(),
        0,
        r * 0.22,
        0,
      );
      head.add(helm);
      const band = mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.14, r * 0.34, 14, 1, true), STEEL(), 0, r * 0.42, 0);
      head.add(band);
      const nasal = mesh(new THREE.BoxGeometry(r * 0.3, r * 0.72, 0.04), STEEL(), 0, r * 0.18, r * 1.08);
      head.add(nasal);
      break;
    }
    case "Tiefling": {
      const hornMat = mat(0x4a3428);
      for (const sx of [-1, 1]) {
        const horn = mesh(
          new THREE.TorusGeometry(0.19, 0.055, 7, 12, Math.PI * 1.15),
          hornMat,
          sx * r * 0.72,
          r * 0.78,
          -r * 0.1,
        );
        horn.rotation.set(0.3, sx * 0.5, sx * 2.2);
        head.add(horn);
        const ear = mesh(new THREE.ConeGeometry(0.06, 0.26, 6), skin, sx * r * 1.02, r * 0.1, 0);
        ear.rotation.z = sx * -1.3;
        head.add(ear);
      }
      const hair = mesh(new THREE.SphereGeometry(r * 1.04, 14, 10), mat(0x1c1420), 0, r * 0.3, -r * 0.22);
      hair.scale.set(1, 0.82, 1);
      head.add(hair);
      break;
    }
    case "Elf": {
      for (const sx of [-1, 1]) {
        const ear = mesh(new THREE.ConeGeometry(0.055, 0.52, 6), skin, sx * r * 1.18, r * 0.42, 0);
        ear.rotation.z = sx * -1.05;
        head.add(ear);
      }
      const hairMat = mat(0xd8c8a0);
      const hair = mesh(new THREE.SphereGeometry(r * 1.05, 14, 10), hairMat, 0, r * 0.32, -r * 0.24);
      hair.scale.set(1, 0.85, 1);
      head.add(hair);
      const fall = mesh(new THREE.ConeGeometry(r * 0.95, r * 3.4, 10), hairMat, 0, -r * 1.5, -r * 0.72);
      fall.rotation.x = Math.PI - 0.08;
      fall.scale.set(1, 1, 0.5);
      head.add(fall);
      const circlet = mesh(new THREE.TorusGeometry(r * 1.0, 0.022, 6, 20), GOLD(), 0, r * 0.52, 0);
      circlet.rotation.x = Math.PI / 2 - 0.18;
      head.add(circlet);
      break;
    }
    case "Halfling": {
      const hairMat = mat(0x6b4a2a);
      const curls: Array<[number, number, number]> = [
        [0, 1.0, 0], [-0.62, 0.82, 0.2], [0.62, 0.82, 0.2],
        [-0.4, 0.95, -0.45], [0.4, 0.95, -0.45], [0, 0.88, 0.62],
        [-0.85, 0.45, -0.15], [0.85, 0.45, -0.15],
      ];
      for (const c of curls) {
        head.add(mesh(new THREE.SphereGeometry(r * 0.42, 9, 7), hairMat, c[0] * r, c[1] * r, c[2] * r));
      }
      for (const sx of [-1, 1]) {
        const ear = mesh(new THREE.ConeGeometry(0.05, 0.2, 6), skin, sx * r * 1.0, r * 0.05, 0);
        ear.rotation.z = sx * -1.35;
        head.add(ear);
      }
      break;
    }
    case "Gnome": {
      // The one species that SHOULD look like a wizard: tall pointed hat.
      const nose = mesh(new THREE.SphereGeometry(r * 0.36, 10, 8), mat(0xe8a878), 0, -r * 0.08, r * 0.98);
      head.add(nose);
      const beard = mesh(new THREE.ConeGeometry(r * 0.85, r * 2.2, 9), mat(0xe8e2d4), 0, -r * 1.3, r * 0.4);
      beard.rotation.x = Math.PI + 0.08;
      beard.scale.set(1, 1, 0.7);
      head.add(beard);
      const hat = mesh(new THREE.ConeGeometry(r * 1.25, 0.95, 12), mat(outfit), 0, r * 1.55, -r * 0.08);
      hat.rotation.z = 0.1;
      head.add(hat);
      const brim = mesh(new THREE.CylinderGeometry(r * 1.45, r * 1.5, 0.05, 14), mat(outfit), 0, r * 1.08, 0);
      head.add(brim);
      const tip = mesh(new THREE.ConeGeometry(0.09, 0.34, 7), mat(outfit), 0.14, r * 1.55 + 0.52, -r * 0.08);
      tip.rotation.z = 0.85;
      head.add(tip);
      break;
    }
    case "Aasimar": {
      const hair = mesh(new THREE.SphereGeometry(r * 1.05, 14, 10), mat(0xe8d8a8), 0, r * 0.3, -r * 0.22);
      hair.scale.set(1, 0.85, 1);
      head.add(hair);
      const halo = mesh(
        new THREE.TorusGeometry(r * 0.95, 0.03, 8, 24),
        new THREE.MeshStandardMaterial({
          color: 0xffe9a3,
          emissive: 0xffc84d,
          emissiveIntensity: 1.6,
        }),
        0,
        r * 1.85,
        0,
      );
      halo.rotation.x = Math.PI / 2 - 0.22;
      halo.castShadow = false;
      head.add(halo);
      break;
    }
    default: {
      // Human: plain hair cap, hood (if any) comes from the class layer.
      const hair = mesh(new THREE.SphereGeometry(r * 1.04, 14, 10), mat(0x4a3421), 0, r * 0.3, -r * 0.2);
      hair.scale.set(1, 0.82, 1);
      head.add(hair);
      const nose = mesh(new THREE.ConeGeometry(r * 0.2, r * 0.42, 6), skin, 0, -r * 0.1, r * 0.95);
      nose.rotation.x = Math.PI / 2;
      head.add(nose);
      break;
    }
  }
  return head;
}

/** Tail for dragonborn (thick, scaled) and tiefling (thin, spade tip). */
function buildTail(species: string, skin: number): THREE.Group | null {
  if (species !== "Dragonborn" && species !== "Tiefling") return null;
  const tail = new THREE.Group();
  const thick = species === "Dragonborn";
  const m = mat(thick ? 0x843c28 : skin);
  const pts = thick
    ? [
        new THREE.Vector3(0, 0.95, -0.34),
        new THREE.Vector3(0, 0.62, -0.78),
        new THREE.Vector3(0, 0.34, -1.18),
        new THREE.Vector3(0, 0.3, -1.58),
      ]
    : [
        new THREE.Vector3(0, 0.95, -0.3),
        new THREE.Vector3(0.14, 0.55, -0.72),
        new THREE.Vector3(0.3, 0.42, -1.1),
        new THREE.Vector3(0.42, 0.62, -1.38),
      ];
  for (let i = 0; i < pts.length - 1; i++) {
    const r = thick ? 0.15 - i * 0.035 : 0.045;
    tail.add(limb(pts[i], pts[i + 1], r, m));
  }
  if (thick) {
    const tip = mesh(new THREE.ConeGeometry(0.09, 0.4, 7), m, 0, 0.3, -1.72);
    tip.rotation.x = -Math.PI / 2 - 0.15;
    tail.add(tip);
    // Back spikes down the tail.
    for (let i = 0; i < 3; i++) {
      const spike = mesh(new THREE.ConeGeometry(0.05, 0.18, 6), mat(0x7a3424), 0, 0.78 - i * 0.24, -0.62 - i * 0.42);
      spike.rotation.x = -0.5;
      tail.add(spike);
    }
  } else {
    const spade = mesh(new THREE.ConeGeometry(0.11, 0.3, 4), m, 0.46, 0.74, -1.44);
    spade.scale.set(1, 1, 0.35);
    tail.add(spade);
  }
  return tail;
}

interface PropResult {
  prop: THREE.Group;
  glowMat: THREE.MeshStandardMaterial | null;
  shield: THREE.Group | null;
}

function glowOrb(color: number, emissive: number, r: number): {
  orb: THREE.Mesh;
  glowMat: THREE.MeshStandardMaterial;
} {
  const glowMat = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 1.8,
  });
  const orb = mesh(new THREE.SphereGeometry(r, 12, 10), glowMat);
  orb.castShadow = false;
  const light = new THREE.PointLight(emissive, 0.65, 8.5, 1.7);
  orb.add(light);
  return { orb, glowMat };
}

/** Class prop in the right hand; origin at the grip, +y up the prop. */
function buildProp(className: string): PropResult {
  const prop = new THREE.Group();
  let glowMat: THREE.MeshStandardMaterial | null = null;
  let shield: THREE.Group | null = null;

  const sword = (bladeLen: number, bladeW: number) => {
    const grip = mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 7), LEATHER(), 0, -0.05, 0);
    const pommel = mesh(new THREE.SphereGeometry(0.055, 8, 6), GOLD(), 0, -0.2, 0);
    const guard = mesh(new THREE.BoxGeometry(0.3, 0.05, 0.07), GOLD(), 0, 0.1, 0);
    const blade = mesh(new THREE.BoxGeometry(bladeW, bladeLen, 0.025), STEEL(), 0, 0.12 + bladeLen / 2, 0);
    const tip = mesh(new THREE.ConeGeometry(bladeW * 0.72, 0.18, 4), STEEL(), 0, 0.12 + bladeLen + 0.08, 0);
    tip.scale.z = 0.35;
    tip.rotation.y = Math.PI / 4;
    prop.add(grip, pommel, guard, blade, tip);
    prop.rotation.z = -0.22;
  };
  const makeShield = (face: number, trim: number): THREE.Group => {
    shield = new THREE.Group();
    const disc = mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 18), mat(face, { roughness: 0.5, metalness: 0.4 }));
    disc.rotation.x = Math.PI / 2;
    const rim = mesh(new THREE.TorusGeometry(0.36, 0.035, 7, 22), mat(trim, { roughness: 0.4, metalness: 0.6 }));
    const boss = mesh(new THREE.SphereGeometry(0.11, 10, 8), STEEL(), 0, 0, 0.06);
    shield.add(disc, rim, boss);
    return shield;
  };
  const staff = (orbColor: number, orbGlow: number, woodColor = 0x5d4630) => {
    const pole = mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 7), mat(woodColor), 0, 0.25, 0);
    prop.add(pole);
    const { orb, glowMat: gm } = glowOrb(orbColor, orbGlow, 0.14);
    orb.position.y = 1.48;
    prop.add(orb);
    glowMat = gm;
    prop.rotation.z = 0.08;
  };

  switch (className) {
    case "Fighter":
      sword(0.98, 0.1);
      makeShield(0x4a5a74, 0xb8c0cc);
      break;
    case "Paladin": {
      sword(0.88, 0.09);
      const palShield = makeShield(0xd8d2c2, 0xd4af37);
      // Gold sun-cross emblem on the shield face — reads paladin,
      // not just "fighter in white".
      const crossV = mesh(new THREE.BoxGeometry(0.09, 0.44, 0.03), GOLD(), 0, 0, 0.07);
      const crossH = mesh(new THREE.BoxGeometry(0.3, 0.09, 0.03), GOLD(), 0, 0.05, 0.07);
      palShield.add(crossV, crossH);
      break;
    }
    case "Barbarian": {
      const haft = mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.25, 7), WOOD(), 0, 0.3, 0);
      const head = mesh(new THREE.BoxGeometry(0.26, 0.34, 0.05), mat(0x77808e, { roughness: 0.45, metalness: 0.6 }), 0.18, 0.8, 0);
      head.rotation.z = -0.28;
      const edge = mesh(new THREE.BoxGeometry(0.06, 0.42, 0.035), mat(0xd8e2ec, { roughness: 0.25, metalness: 0.75 }), 0.36, 0.76, 0);
      edge.rotation.z = -0.28;
      prop.add(edge);
      const spike = mesh(new THREE.ConeGeometry(0.06, 0.3, 6), STEEL(), 0, 1.05, 0);
      prop.add(haft, head, spike);
      prop.rotation.z = -0.18;
      break;
    }
    case "Rogue": {
      // Reverse-grip dagger: short dark blade, no crossguard flourish —
      // reads rogue, not "small fighter sword".
      const grip = mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.2, 7), mat(0x1c1c20), 0, -0.02, 0);
      const blade = mesh(new THREE.BoxGeometry(0.05, 0.4, 0.018), mat(0x707c8c, { roughness: 0.3, metalness: 0.8 }), 0, -0.3, 0);
      const tip = mesh(new THREE.ConeGeometry(0.036, 0.14, 4), mat(0x707c8c, { roughness: 0.3, metalness: 0.8 }), 0, -0.56, 0);
      tip.scale.z = 0.35;
      tip.rotation.x = Math.PI;
      tip.rotation.y = Math.PI / 4;
      prop.add(grip, blade, tip);
      prop.rotation.z = -0.35;
      break;
    }
    case "Ranger": {
      const bow = mesh(
        new THREE.TorusGeometry(0.58, 0.035, 7, 20, Math.PI * 1.15),
        WOOD(),
        -0.4,
        0.35,
        0,
      );
      bow.rotation.z = -Math.PI * 0.575;
      const string = limb(
        new THREE.Vector3(-0.54, 0.91, 0),
        new THREE.Vector3(-0.54, -0.21, 0),
        0.008,
        mat(0xe8e0d0),
      );
      string.castShadow = false;
      prop.add(bow, string);
      prop.rotation.z = 0.12;
      break;
    }
    case "Cleric": {
      const haft = mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.72, 7), WOOD(), 0, 0.22, 0);
      const head = mesh(new THREE.SphereGeometry(0.15, 10, 8), STEEL(), 0, 0.68, 0);
      prop.add(haft, head);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const flange = mesh(
          new THREE.BoxGeometry(0.05, 0.26, 0.12),
          STEEL(),
          Math.cos(a) * 0.16,
          0.68,
          Math.sin(a) * 0.16,
        );
        flange.rotation.y = -a;
        prop.add(flange);
      }
      const { orb, glowMat: gm } = glowOrb(0xffe9a3, 0xffc84d, 0.07);
      orb.position.y = 0.68;
      prop.add(orb);
      glowMat = gm;
      prop.rotation.z = -0.15;
      break;
    }
    case "Wizard":
      staff(0x9fd8ff, 0x4da6ff);
      break;
    case "Warlock":
      staff(0xc49aff, 0x8a4dff, 0x2c2138);
      break;
    case "Druid": {
      const pole = mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.05, 7), mat(0x6b5638), 0, 0.2, 0);
      prop.add(pole);
      for (let i = 0; i < 3; i++) {
        const leaf = mesh(
          new THREE.ConeGeometry(0.09, 0.34, 6),
          mat(0x4d7a3a),
          Math.cos(i * 2.1) * 0.14,
          1.28 + (i % 2) * 0.14,
          Math.sin(i * 2.1) * 0.14,
        );
        leaf.rotation.set(Math.sin(i * 2.1) * 0.7, 0, Math.cos(i * 2.1) * 0.7);
        prop.add(leaf);
      }
      const { orb, glowMat: gm } = glowOrb(0xb8e6a3, 0x5da64d, 0.09);
      orb.position.y = 1.32;
      prop.add(orb);
      glowMat = gm;
      prop.rotation.z = 0.08;
      break;
    }
    case "Sorcerer": {
      const { orb, glowMat: gm } = glowOrb(0x9ff2e6, 0x2ec4b6, 0.15);
      orb.position.y = 0.42;
      prop.add(orb);
      glowMat = gm;
      const ring = mesh(new THREE.TorusGeometry(0.24, 0.02, 6, 20), GOLD(), 0, 0.42, 0);
      ring.rotation.x = Math.PI / 2.6;
      prop.add(ring);
      break;
    }
    case "Bard": {
      const body = mesh(new THREE.SphereGeometry(0.34, 12, 10), mat(0x8a5c33), 0, 0.05, 0.08);
      body.scale.set(1, 1.25, 0.45);
      body.rotation.z = -0.45;
      const neck = mesh(new THREE.BoxGeometry(0.09, 0.62, 0.05), mat(0x5d4630), 0.3, 0.48, 0.08);
      neck.rotation.z = -0.45;
      const hole = mesh(new THREE.CircleGeometry(0.1, 12), mat(0x241a14), 0.02, 0.12, 0.24);
      prop.add(body, neck, hole);
      prop.rotation.set(-0.2, 0.3, 0.15);
      break;
    }
    case "Monk":
      // Bare fists + hand wraps; the sash in the body layer sells it.
      break;
    default:
      staff(0x9fd8ff, 0x4da6ff);
      break;
  }
  return { prop, glowMat, shield };
}

/**
 * Build the hero avatar. Facing +z, feet at y=0, ~2.3 units tall at
 * height 1.0 (gnome ~1.5 with hat, half-orc ~2.5 with mohawk).
 */
export function buildHeroAvatar(look: HeroLook): HeroAvatar {
  const spec = SPECIES[look.species] ?? SPECIES.Human;
  const cls = CLASSES[look.className] ?? CLASSES.Fighter;
  const skin = mat(spec.skin);
  const outfit = mat(cls.outfit);
  const accent = mat(cls.accent);

  const group = new THREE.Group();
  const body = new THREE.Group();
  body.scale.set(spec.bulk, spec.height, spec.bulk);
  group.add(body);

  // Legs + feet (halflings go barefoot, big feet).
  const barefoot = look.species === "Halfling";
  for (const sx of [-1, 1]) {
    const leg = mesh(
      new THREE.CylinderGeometry(0.13, 0.15, 0.72, 8),
      mat(0x3a3230),
      sx * 0.19,
      0.42,
      0,
    );
    body.add(leg);
    const foot = mesh(
      new THREE.BoxGeometry(barefoot ? 0.2 : 0.17, 0.11, barefoot ? 0.42 : 0.34),
      barefoot ? skin : LEATHER(),
      sx * 0.19,
      0.06,
      0.09,
    );
    body.add(foot);
  }

  // Torso: tapered tunic/armor cylinder + belt + chest accent.
  const torso = mesh(new THREE.CylinderGeometry(0.36, 0.5, 1.0, 12), outfit, 0, 1.22, 0);
  body.add(torso);
  const chest = mesh(new THREE.SphereGeometry(0.4, 12, 10), accent, 0, 1.52, 0.05);
  chest.scale.set(1.05, 0.78, 0.85);
  body.add(chest);
  const belt = mesh(new THREE.TorusGeometry(0.46, 0.06, 8, 20), LEATHER(), 0, 0.86, 0);
  belt.rotation.x = Math.PI / 2;
  body.add(belt);
  const buckle = mesh(new THREE.BoxGeometry(0.14, 0.11, 0.05), GOLD(), 0, 0.86, 0.47);
  body.add(buckle);
  if (look.className === "Monk") {
    const sash = mesh(new THREE.TorusGeometry(0.44, 0.07, 8, 20), mat(0x8a2a2a), 0, 1.28, 0);
    sash.rotation.set(Math.PI / 2, 0, 0.6);
    sash.scale.set(1, 1, 1.6);
    body.add(sash);
    // Prayer-bead necklace: small wooden beads on a loop at the chest.
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.15 + (i / 8) * Math.PI * 0.7;
      const bead = mesh(
        new THREE.SphereGeometry(0.045, 7, 6),
        mat(0x3a2617),
        Math.cos(a) * 0.3,
        1.78 - Math.sin(a) * 0.34,
        0.34 + Math.sin(a) * 0.1,
      );
      bead.castShadow = false;
      body.add(bead);
    }
  }
  if (look.className === "Ranger") {
    // Quiver on the back with arrow shafts/fletching poking out — the
    // bow alone reads "archer", the quiver makes it read at orbit range.
    const quiver = mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.62, 8), LEATHER(), 0.24, 1.42, -0.42);
    quiver.rotation.z = 0.35;
    body.add(quiver);
    for (let i = 0; i < 3; i++) {
      const ax = 0.14 + i * 0.09;
      const shaft = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 5), WOOD(), ax, 1.82, -0.5 + i * 0.03);
      shaft.rotation.z = 0.35;
      const fletch = mesh(new THREE.ConeGeometry(0.045, 0.14, 5), mat(0xc23b2e), ax + 0.06, 1.98, -0.53 + i * 0.03);
      fletch.rotation.z = 0.35;
      body.add(shaft, fletch);
    }
  }
  if (look.species === "Dragonborn") {
    // Pale belly plate down the chest.
    const belly = mesh(new THREE.SphereGeometry(0.34, 12, 10), mat(0xc98a5a), 0, 1.28, 0.22);
    belly.scale.set(0.72, 1.25, 0.62);
    body.add(belly);
  }

  // Cloak cone behind casters (the old wizard silhouette, now earned).
  if (cls.cloak) {
    const cloak = mesh(
      new THREE.ConeGeometry(0.62, 1.95, 12, 1, true),
      mat(cls.outfit, { side: THREE.DoubleSide }),
      0,
      1.02,
      -0.22,
    );
    cloak.rotation.x = 0.14;
    body.add(cloak);
  }

  // Shoulders + arms + hands. Right hand grips the class prop.
  const shoulders = mesh(new THREE.SphereGeometry(0.42, 12, 10), outfit, 0, 1.66, 0);
  shoulders.scale.set(1.3, 0.68, 0.95);
  body.add(shoulders);
  if (look.species === "Half-Orc" || look.className === "Barbarian") {
    // Fur mantle over the shoulders.
    const mantle = mesh(new THREE.SphereGeometry(0.46, 12, 8), mat(0x5a4632), 0, 1.72, -0.04);
    mantle.scale.set(1.35, 0.55, 1.0);
    body.add(mantle);
  }
  const armMat = look.className === "Monk" || look.className === "Barbarian" ? skin : outfit;
  const handR = new THREE.Vector3(0.66, 1.04, 0.2);
  const handL = new THREE.Vector3(-0.66, 1.04, 0.2);
  for (const [sx, hand] of [[1, handR], [-1, handL]] as const) {
    const shoulder = new THREE.Vector3(sx * 0.5, 1.62, 0);
    const elbow = new THREE.Vector3(sx * 0.68, 1.3, 0.08);
    body.add(limb(shoulder, elbow, 0.13 * spec.armR, armMat));
    body.add(limb(elbow, hand, 0.11 * spec.armR, skin));
    const fist = mesh(new THREE.SphereGeometry(0.13 * spec.armR, 10, 8), skin, hand.x, hand.y, hand.z);
    body.add(fist);
    if (look.className === "Monk") {
      const wrap = mesh(new THREE.TorusGeometry(0.12 * spec.armR, 0.035, 6, 12), mat(0xe8e0d0), hand.x, hand.y + 0.08, hand.z - 0.04);
      wrap.rotation.x = 1.1;
      body.add(wrap);
    }
  }

  // Neck + head.
  const neck = mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.3, 8), skin, 0, 1.86, 0);
  body.add(neck);
  const head = buildHead(look.species, spec, cls.outfit);
  head.position.y = 2.12;
  body.add(head);
  // The pointed wizard hat belongs to the Wizard class (and to every
  // Gnome, whose hat is built into the head). Nobody else wears one —
  // that was the "everyone looks like a wizard" bug. A wizard's hat
  // replaces the class hood.
  const wizardHat = look.className === "Wizard" && look.species !== "Gnome";
  if (wizardHat) {
    const hr = 0.3 * spec.headR;
    const hatMat = mat(cls.outfit);
    const brim = mesh(new THREE.CylinderGeometry(hr * 1.5, hr * 1.55, 0.05, 14), hatMat, 0, 2.12 + hr * 1.02, 0);
    const cone = mesh(new THREE.ConeGeometry(hr * 1.28, 0.95, 12), hatMat, 0.03, 2.12 + hr * 1.02 + 0.48, -0.03);
    cone.rotation.z = 0.09;
    const tip = mesh(new THREE.ConeGeometry(0.08, 0.32, 7), hatMat, 0.16, 2.12 + hr * 1.02 + 0.98, -0.03);
    tip.rotation.z = 0.8;
    body.add(brim, cone, tip);
  }
  if (cls.hood && !wizardHat && !["Gnome", "Tiefling", "Dragonborn", "Half-Orc", "Dwarf", "Aasimar"].includes(look.species)) {
    const hood = mesh(
      new THREE.ConeGeometry(0.44, 0.72, 12, 1, true),
      mat(cls.outfit, { side: THREE.DoubleSide }),
      0,
      2.34,
      -0.1,
    );
    hood.rotation.x = -0.24;
    body.add(hood);
  }

  // Species extras on the body: tails, aasimar wings.
  const tail = buildTail(look.species, spec.skin);
  if (tail) body.add(tail);
  if (look.species === "Aasimar") {
    for (const sx of [-1, 1]) {
      const wing = mesh(
        new THREE.ConeGeometry(0.42, 1.5, 6),
        mat(0xf2ead2, { emissive: 0x665522, emissiveIntensity: 0.35 }),
        sx * 0.52,
        1.85,
        -0.42,
      );
      wing.scale.set(1, 1, 0.22);
      wing.rotation.z = sx * -0.55;
      wing.rotation.x = -0.25;
      body.add(wing);
    }
  }

  // Class prop in the right hand, shield on the left arm.
  const { prop, glowMat, shield } = buildProp(look.className);
  prop.position.copy(handR);
  body.add(prop);
  if (shield) {
    shield.position.set(handL.x - 0.08, 1.18, handL.z + 0.14);
    shield.rotation.y = -0.35;
    body.add(shield);
  }

  return { group, prop, glowMat };
}
