import * as THREE from 'three';
import { withoutGlobalRandom } from '../../game/random-scope.js';
import {
  TAU, EMPTY, GEO, poiRand, tagPiece, makeAssembler, hullMat, emitMat,
  factionPalette, makeHalo, makeGlazeGlow, glazeRoot, attachMerged,
  industrialGlow, glowTextures,
  addChamferBox, addRibbedRing, addTrussTower, addParabolicDish,
  addCarvedMonolith, addDebrisCloud,
  makeBeaconBeam, makeAnomalyField, makeCrystalMat,
} from './kit.js';
import {
  organicMaterials, makePetalGeometry, makeTendrilGeometry,
  tagSway, tagBreath, tagPulse, collectOrganic,
} from '../organic.js';

/**
 * Rim, Exotic & Frontier faction procedural landmark kits + Upgraded Clue Motes
 * (GitHub Issue #438).
 *
 * Covers 6 factions × 4 landmark kinds (24 unique architectural designs) plus
 * the upgraded multi-faceted crystalline Clue Mote:
 *   - assembly     : recursive self-similar probe/archive modules, copy-error drift, teal optics
 *   - congregation : midnight-blue & silver gothic arches, Wakeglass lancets, candle amber
 *   - beautiful    : grown nacre/bone/membrane xenobiology, gilt tendrils, mint/opal bioluminescence
 *   - unknowables  : ZERO HULL — sparse obsidian anchors, nested magnetic loops, lensing fields
 *   - hollow       : weathered cold slate, jagged ice-rime frost plates, lonely dim-violet glow
 *   - independent  : rugged kitbashed frontier steel/ochre hardware, warm amber utility lamps
 *
 * Invariants:
 *   - Zero module-level `new THREE.*` allocations (0 Math.random() calls on import).
 *   - Structural geometry merged per material channel via `makeAssembler()`.
 *   - Full runtime contracts: `tagPiece`, `registerDimmable`, shader FX dimming,
 *     zero per-frame allocations, `reducedMotion` freeze.
 */

export const RIM_FACTIONS = Object.freeze([
  'assembly',
  'congregation',
  'beautiful',
  'unknowables',
  'hollow',
  'independent',
]);

// ---------------------------------------------------------------------------
// Palette constants (DNA from docs/FactionVisualUpdatePlan.md + Pass C)
// ---------------------------------------------------------------------------

const ASSEMBLY_PAL = Object.freeze({
  hull: 0xb8b4a8,
  hullDark: 0x3a3c3e,
  charcoal: 0x1a1c1d,
  orange: 0xb8763c,
  teal: 0x4faeae,
  tealHot: 0xa8f0f0,
});

const CONGREGATION_PAL = Object.freeze({
  midnight: 0x2b3264,
  midnightDark: 0x1d1e2d,
  silver: 0xa8b0b8,
  amber: 0xd8a25a,
  amberHot: 0xffe0a8,
  wakeglass: 0x8a7bd8,
  wakeglassDeep: 0x48426f,
});

const UNKNOWABLES_PAL = Object.freeze({
  obsidian: 0x1e2024,
  obsidianDark: 0x141414,
  uv: 0x665fac,
  cyan: 0x6fd8e8,
  gold: 0xffe8b0,
});

const HOLLOW_PAL = Object.freeze({
  slate: 0x4a4054,
  basalt: 0x2c2634,
  trim: 0x8a7c96,
  frost: 0xc2d0e2,
  frostDeep: 0x8fa0b8,
  violet: 0xb09ac0,
  violetDeep: 0x6d58a8,
});

const INDEPENDENT_PAL = Object.freeze({
  steel: 0x6a7076,
  gunmetal: 0x3a3f45,
  cream: 0xd7e4ea,
  ochre: 0xb87a40,
  solar: 0x243448,
  amber: 0xffa54a,
  amberHot: 0xffe0b0,
  cyan: 0x70d8ff,
});

// ---------------------------------------------------------------------------
// Local geometry & assembly helpers (all allocations inside function scope)
// ---------------------------------------------------------------------------

function cyl(rt, rb, h, seg = 8) { return new THREE.CylinderGeometry(rt, rb, h, seg); }
function sph(r, w = 10, hs = 8) { return new THREE.SphereGeometry(r, w, hs); }
function cone(r, h, seg = 8) { return new THREE.ConeGeometry(r, h, seg); }
function torus(r, t, rs = 6, ts = 16, arc = TAU) { return new THREE.TorusGeometry(r, t, rs, ts, arc); }
function octa(r) { return new THREE.OctahedronGeometry(r, 0); }
function tet(r) { return new THREE.TetrahedronGeometry(r, 0); }
function ico(r, detail = 0) { return new THREE.IcosahedronGeometry(r, detail); }

function makeRoot(def, kind, name) {
  const root = new THREE.Group();
  root.name = name;
  tagPiece(root, def, kind);
  return root;
}

/**
 * Faceted double-terminated hexagonal crystal geometry (position + normal + uv).
 */
function makeCrystalGeo(radius, height, asym = 0.58) {
  const topY = height * asym;
  const botY = -height * (1 - asym);
  const pts = [
    new THREE.Vector2(0.001, botY),
    new THREE.Vector2(radius * 0.76, botY * 0.34),
    new THREE.Vector2(radius, height * 0.04),
    new THREE.Vector2(radius * 0.72, topY * 0.56),
    new THREE.Vector2(0.001, topY),
  ];
  const geo = new THREE.LatheGeometry(pts, 6);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Add a point-to-point cylindrical strut into an assembler channel.
 */
function addStrut(as, ch, ax, ay, az, bx, by, bz, radius, hex, segs = 5, o = {}) {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const diff = new THREE.Vector3().subVectors(b, a);
  const len = diff.length();
  if (!(len > 1e-4)) return;
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
  const geo = new THREE.CylinderGeometry(radius, radius, len, segs);
  const mat4 = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat4);
  as.add(ch, geo, hex, o);
}

/**
 * Segmented pointed gothic arch rising from (-halfSpan, baseY) and (+halfSpan, baseY)
 * to apex (0, baseY + height) in local XY plane.
 */
function addPointedArch(as, ch, halfSpan, height, tubeR, segsPerSide, hex, o = {}) {
  const n = Math.max(4, segsPerSide | 0);
  for (const side of [-1, 1]) {
    let px = side * halfSpan;
    let py = 0;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const nx = side * halfSpan * Math.pow(1 - t, 1.38);
      const ny = height * Math.sin(t * Math.PI * 0.5);
      addStrut(as, ch, px, py, 0, nx, ny, 0, tubeR, hex, 6, o);
      px = nx;
      py = ny;
    }
  }
}

/**
 * Helper to register emissive dimming callback so applyDim immediately updates
 * emissiveIntensity even before the next tickSession call.
 */
function bindEmitDim(d, mat, base) {
  d.onDim.push((_, dim) => {
    mat.emissiveIntensity = base * dim;
  });
}

/**
 * Helper to create a clean rotating mesh ring/frame attached to root.
 */
function addSpinMesh(root, def, kind, geo, mat, h, {
  pos = null, rot = null, axis = 'y', speed = 0.2,
} = {}) {
  const mesh = new THREE.Mesh(h.ownGeo(geo), mat);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  tagPiece(mesh, def, kind);
  root.add(mesh);
  if (speed) h.addSpin(mesh, axis, speed);
  return mesh;
}

// ===========================================================================
// 1. ASSEMBLY — recursive self-similar probe/archive modules, copy-error drift
// ===========================================================================

function assemblyWreck(def, h) {
  const rand = poiRand(def.id);
  const pal = factionPalette('assembly');
  const P = ASSEMBLY_PAL;
  const as = makeAssembler();

  // Cracked central geodesic/chamfered probe shell split into two offset halves
  const splitGap = 2.6 + rand() * 1.4;
  as.add('hull', ico(6.2, 1), P.hull, { x: -splitGap, y: 1.2, z: 0.4, sx: 1.05, sy: 0.92, sz: 0.72, rz: 0.28 });
  as.add('hull', ico(5.4, 1), pal.weather(P.hull, 1), { x: splitGap + 1.2, y: -1.1, z: -0.6, sx: 0.96, sy: 0.88, sz: 0.76, rz: -0.42 });
  addRibbedRing(as, 'trim', 6.8, 0.42, 8, P.charcoal, { x: -splitGap * 0.4, y: 0.5, z: 0, rx: 0.48, rz: 0.32, ribHex: P.orange });
  addRibbedRing(as, 'trim', 5.2, 0.34, 6, P.orange, { x: splitGap * 0.8, y: -0.6, z: -0.3, rx: -0.36, rz: -0.52, ribHex: P.charcoal });

  // Peeled outer chamfered armor petals around the rupture
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand() * 0.25;
    addChamferBox(as, 'hull', 4.6, 0.7, 3.2, i % 2 ? P.hull : pal.weather(P.hull, 2), {
      x: Math.cos(a) * 8.2,
      y: Math.sin(i * 1.4) * 3.8,
      z: Math.sin(a) * 8.2,
      rx: 0.4 + rand() * 0.7,
      ry: -a,
      rz: (rand() - 0.5) * 0.9,
    });
  }

  // 4 snapped self-similar daughter pods drifting outward along fractured struts
  const podScales = [0.56, 0.42, 0.34, 0.28];
  for (let i = 0; i < podScales.length; i++) {
    const sc = podScales[i];
    const ang = (i / podScales.length) * TAU + 0.35 + rand() * 0.3;
    const dist = 14 + i * 2.8 + rand() * 2.2;
    const px = Math.cos(ang) * dist;
    const py = (i % 2 === 0 ? 1 : -1) * (2.5 + rand() * 4.5);
    const pz = Math.sin(ang) * dist;

    as.add('hull', ico(5.5 * sc, 1), i % 2 ? P.hull : pal.weather(P.hull, 1), { x: px, y: py, z: pz, ry: ang });
    addRibbedRing(as, 'trim', 6.0 * sc, 0.28 * sc + 0.12, 6, P.charcoal, {
      x: px, y: py, z: pz, rx: 0.5 + i * 0.3, rz: 0.25 * i, ribHex: P.orange,
    });
    // Snapped tether strut reaching halfway back toward core
    addStrut(as, 'trim', px * 0.36, py * 0.36, pz * 0.36, px * 0.86, py * 0.86, pz * 0.86, 0.24, P.charcoal, 5);
    // Telemetry optic node on daughter pod
    as.add('emit', sph(0.9 * sc + 0.35, 8, 6), P.teal, {
      x: px + Math.cos(ang) * 5.2 * sc, y: py, z: pz + Math.sin(ang) * 5.2 * sc,
    });

    // Bent fractal antenna branches sprouting from daughter pod
    for (let b = 0; b < 3; b++) {
      const ba = ang + (b - 1) * 0.65;
      const len = (7 + rand() * 5) * sc + 3.2;
      addStrut(
        as, 'trim', px, py, pz,
        px + Math.cos(ba) * len * 0.8, py + len * 0.72, pz + Math.sin(ba) * len * 0.8,
        0.11, b === 1 ? P.orange : P.hullDark, 4,
      );
    }
  }

  // Central bent fractal antenna tree rising from cracked core
  const mastBaseX = -1.5;
  const mastTipX = -6.5 + rand() * 3;
  const mastTipY = 18 + rand() * 3;
  const mastTipZ = 4.2;
  addStrut(as, 'trim', mastBaseX, 4.5, 0, mastTipX, mastTipY, mastTipZ, 0.26, P.charcoal, 6);
  for (let b = 0; b < 5; b++) {
    const t = 0.35 + (b / 5) * 0.6;
    const bx = mastBaseX + (mastTipX - mastBaseX) * t;
    const by = 4.5 + (mastTipY - 4.5) * t;
    const bz = mastTipZ * t;
    const a = b * 1.3 + rand() * 0.4;
    const blen = 6.5 - b * 0.7;
    addStrut(as, 'trim', bx, by, bz, bx + Math.cos(a) * blen, by + blen * 0.45, bz + Math.sin(a) * blen, 0.1, P.hull, 4);
  }

  // Flickering core telemetry optics
  as.add('emit', sph(1.65, 10, 8), P.tealHot, { x: 0.4, y: 0.3, z: 0.2 });
  as.add('emit', octa(1.1), P.teal, { x: -splitGap - 3.8, y: 2.1, z: 3.1 });
  as.add('emit', octa(0.95), P.teal, { x: splitGap + 3.9, y: -1.8, z: -3.2 });

  // Angular debris cloud
  addDebrisCloud(as, 'hull', 18, [22, 11, 20], P.hull, P.charcoal, rand);

  const root = makeRoot(def, 'wreck', 'assembly-wreck');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.64, metalness: 0.18 });
  const tm = hullMat(h, { roughness: 0.52, metalness: 0.28 });
  const em = emitMat(h, { intensity: 1.25 });
  attachMerged(root, def, 'wreck', geos, h, { hull: hm, trim: tm, emit: em });

  const halo = makeHalo(h, def, 'wreck', industrialGlow().cool, 11, new THREE.Vector3(0.4, 0.3, 0.2));
  halo.mat.color.setHex(P.tealHot);
  halo.mat.opacity = 0.52;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.25 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.25);
  h.addPulse(em, 1.25, d, 3.1, rand() * TAU);
  return root;
}

function assemblyBeacon(def, h) {
  const rand = poiRand(def.id);
  const pal = factionPalette('assembly');
  const P = ASSEMBLY_PAL;
  const as = makeAssembler();

  // Stepped foundation module
  addChamferBox(as, 'hull', 12.5, 2.8, 12.5, P.charcoal, { y: 1.4 });
  addChamferBox(as, 'hull', 9.8, 2.2, 9.8, P.hull, { y: 3.8, ry: 0.25 });
  addRibbedRing(as, 'trim', 7.2, 0.45, 8, P.orange, { y: 4.9, ribHex: P.charcoal });

  // 3 stacked offset copy-error truss modules rising to ~45 u
  const tiers = [
    { y: 5, h: 15, bw: 7.4, tw: 5.8, ox: 0, oz: 0, ry: 0, dishR: 4.8 },
    { y: 20, h: 13.5, bw: 5.6, tw: 4.2, ox: 0.85, oz: -0.55, ry: 0.26, dishR: 3.8 },
    { y: 33.5, h: 11, bw: 4.0, tw: 2.8, ox: 1.65, oz: 0.35, ry: 0.54, dishR: 2.9 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    addTrussTower(as, 'trim', t.h, t.bw, t.tw, 4, i % 2 === 0 ? P.hullDark : P.charcoal, {
      x: t.ox, y: t.y, z: t.oz, ry: t.ry,
    });
    // Self-similar archive housing collar at top of each tier
    const topY = t.y + t.h;
    addChamferBox(as, 'hull', t.tw * 1.45, 2.1, t.tw * 1.45, i % 2 ? P.hull : pal.weather(P.hull, 1), {
      x: t.ox, y: topY - 0.6, z: t.oz, ry: t.ry + 0.12,
    });
    addRibbedRing(as, 'trim', t.tw * 0.92, 0.26, 6, P.orange, {
      x: t.ox, y: topY + 0.3, z: t.oz, ry: t.ry, ribHex: P.charcoal,
    });

    // Duplicated sub-dishes with subtle copy-error rotational drift per tier
    const dishYaw = t.ry + 0.6 + i * 0.95 + (rand() - 0.5) * 0.35;
    const dx = t.ox + Math.cos(dishYaw) * (t.tw * 0.85 + 1.4);
    const dz = t.oz + Math.sin(dishYaw) * (t.tw * 0.85 + 1.4);
    addParabolicDish(as, 'hull', t.dishR, t.dishR * 0.34, P.hull, {
      x: dx, y: topY - 2.6, z: dz, rx: Math.PI * 0.42 + i * 0.08, ry: dishYaw, hornHex: P.orange,
    });

    // Teal optic strip on each tier housing
    as.add('emit', cyl(t.tw * 0.56, t.tw * 0.56, 0.45, 8), P.teal, {
      x: t.ox, y: topY - 0.6, z: t.oz,
    });
  }

  // Crown optic assembly & forest of thin sensing needles (reaches ~52 u)
  const crownX = 1.65;
  const crownY = 45.2;
  const crownZ = 0.35;
  as.add('emit', sph(1.55, 12, 10), P.tealHot, { x: crownX, y: crownY + 0.8, z: crownZ });
  addRibbedRing(as, 'trim', 2.4, 0.16, 6, P.charcoal, { x: crownX, y: crownY + 0.8, z: crownZ, ribHex: P.orange });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rand() * 0.2;
    const r = i === 0 ? 0 : 1.3 + (i % 3) * 0.65;
    const hNeedle = i === 0 ? 7.2 : 4.2 + rand() * 3.8;
    addStrut(
      as, 'trim',
      crownX + Math.cos(a) * r, crownY + 0.2, crownZ + Math.sin(a) * r,
      crownX + Math.cos(a) * (r * 1.45), crownY + 0.2 + hNeedle, crownZ + Math.sin(a) * (r * 1.45),
      0.075, i % 3 === 0 ? P.orange : P.hull, 4,
    );
  }

  const root = makeRoot(def, 'beacon', 'assembly-beacon');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.56, metalness: 0.18 });
  const tm = hullMat(h, { roughness: 0.48, metalness: 0.28 });
  const em = emitMat(h, { intensity: 1.35 });
  attachMerged(root, def, 'beacon', geos, h, { hull: hm, trim: tm, emit: em });

  const halo = makeHalo(h, def, 'beacon', industrialGlow().cool, 11, new THREE.Vector3(crownX, crownY + 0.8, crownZ));
  halo.mat.color.setHex(P.tealHot);
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.35 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.35);
  h.addPulse(em, 1.35, d, 2.0, rand() * TAU);

  const beam = makeBeaconBeam(h, def, 'beacon', {
    color: P.teal,
    length: 25,
    radiusTop: 0.65,
    radiusBottom: 6.8,
    opacity: 0.34,
    sweepSpeed: 0.26,
    pos: [crownX, crownY + 0.8, crownZ],
    tilt: 0.24,
    dimRef: d,
  });
  root.add(beam.object);
  return root;
}

function assemblyMonument(def, h) {
  const rand = poiRand(def.id);
  const pal = factionPalette('assembly');
  const P = ASSEMBLY_PAL;
  const as = makeAssembler();

  // Wide chamfered archive foundation
  addChamferBox(as, 'hull', 15, 2.6, 15, P.charcoal, { y: 1.3 });
  addChamferBox(as, 'hull', 12.2, 2.0, 12.2, pal.weather(P.hull, 1), { y: 3.5, ry: 0.08 });

  // 5 recursively scaled self-similar archive cells with progressive rotational & lateral drift
  let curY = 4.6;
  const driftSign = rand() > 0.5 ? 1 : -1;
  const cellCount = 5;
  let lastCx = 0;
  let lastCz = 0;
  let lastW = 8.4;

  for (let i = 0; i < cellCount; i++) {
    const s = Math.pow(0.83, i);
    const w = 9.4 * s;
    const ch = 7.4 * Math.pow(0.92, i);
    const dCell = 6.8 * s;
    const cx = driftSign * i * 0.42;
    const cz = (i % 2 ? 0.3 : -0.25) * i * 0.5;
    const ry = driftSign * i * 0.16;

    addChamferBox(as, 'hull', w, ch, dCell, i % 2 === 0 ? P.hull : pal.weather(P.hull, 1), {
      x: cx, y: curY + ch * 0.5, z: cz, ry,
    });
    // Charcoal structural waist collar + faded orange copy-index chevron block
    addChamferBox(as, 'trim', w * 1.07, ch * 0.16, dCell * 1.07, P.charcoal, {
      x: cx, y: curY + ch * 0.12, z: cz, ry,
    });
    addChamferBox(as, 'trim', w * 0.34, ch * 0.72, dCell * 1.06, P.orange, {
      x: cx + Math.cos(ry) * w * 0.28,
      y: curY + ch * 0.52,
      z: cz - Math.sin(ry) * w * 0.28,
      ry,
    });
    // Teal optical data slits on front & back faces
    addChamferBox(as, 'emit', w * 0.62, ch * 0.12, dCell * 1.04, P.teal, {
      x: cx, y: curY + ch * 0.68, z: cz, ry,
    });
    addChamferBox(as, 'emit', w * 0.44, ch * 0.08, dCell * 1.04, P.tealHot, {
      x: cx, y: curY + ch * 0.44, z: cz, ry,
    });

    // Side copy-error buttress fin protruding from alternate faces
    const finSide = i % 2 === 0 ? 1 : -1;
    addChamferBox(as, 'trim', w * 0.55, ch * 0.45, 0.7, P.hullDark, {
      x: cx + Math.cos(ry) * finSide * (w * 0.68),
      y: curY + ch * 0.48,
      z: cz - Math.sin(ry) * finSide * (w * 0.68),
      ry,
    });

    curY += ch * 0.96;
    lastCx = cx;
    lastCz = cz;
    lastW = w;
  }

  // Recursive antenna crown reaching ~46–48 u
  addRibbedRing(as, 'trim', lastW * 0.72, 0.22, 6, P.charcoal, {
    x: lastCx, y: curY + 0.5, z: lastCz, ribHex: P.orange,
  });
  addStrut(as, 'trim', lastCx, curY, lastCz, lastCx, curY + 9.2, lastCz, 0.2, P.charcoal, 6);
  as.add('emit', octa(0.95), P.tealHot, { x: lastCx, y: curY + 9.6, z: lastCz });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + 0.25;
    const r = lastW * 0.52;
    const hN = 4.5 + (k % 3) * 1.8;
    addStrut(
      as, 'trim',
      lastCx + Math.cos(a) * r, curY + 0.2, lastCz + Math.sin(a) * r,
      lastCx + Math.cos(a) * (r * 1.25), curY + hN, lastCz + Math.sin(a) * (r * 1.25),
      0.09, k % 2 ? P.hull : P.orange, 4,
    );
  }

  const root = makeRoot(def, 'monument', 'assembly-monument');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.58, metalness: 0.16 });
  const tm = hullMat(h, { roughness: 0.5, metalness: 0.26 });
  const em = emitMat(h, { intensity: 1.1 });
  attachMerged(root, def, 'monument', geos, h, { hull: hm, trim: tm, emit: em });

  const halo = makeHalo(h, def, 'monument', industrialGlow().cool, 9.5, new THREE.Vector3(lastCx, curY + 9.6, lastCz));
  halo.mat.color.setHex(P.teal);
  halo.mat.opacity = 0.52;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.1 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.1);
  h.addPulse(em, 1.1, d, 1.15, rand() * TAU);
  return root;
}

function assemblyAnomaly(def, h) {
  const rand = poiRand(def.id);
  const P = ASSEMBLY_PAL;
  const as = makeAssembler();

  // 4 static outer recursive calibration pylons spanning ~42 u
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const dist = 20.2;
    const px = Math.cos(a) * dist;
    const pz = Math.sin(a) * dist;
    addChamferBox(as, 'hull', 2.6, 10.6, 2.6, P.hull, { x: px, y: 0, z: pz, ry: -a });
    addChamferBox(as, 'hull', 3.4, 1.5, 3.4, P.charcoal, { x: px, y: 4.0, z: pz, ry: -a });
    addChamferBox(as, 'hull', 3.4, 1.5, 3.4, P.orange, { x: px, y: -4.0, z: pz, ry: -a });
    // Sensing needles pointing inward & vertically
    addStrut(as, 'hull', px, 5.2, pz, px * 0.85, 13.8, pz * 0.85, 0.15, P.hullDark, 4);
    addStrut(as, 'hull', px, -5.2, pz, px * 0.85, -13.8, pz * 0.85, 0.15, P.hullDark, 4);
    addStrut(as, 'hull', px * 0.9, 0, pz * 0.9, px * 0.62, 0, pz * 0.62, 0.18, P.orange, 4);
  }

  const root = makeRoot(def, 'anomaly', 'assembly-anomaly');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.54, metalness: 0.24 });
  attachMerged(root, def, 'anomaly', geos, h, { hull: hm });

  // 3 nested counter-rotating geometric alloy computation frames (square/octagonal rings)
  const frameMatA = h.ownMat(new THREE.MeshStandardMaterial({
    color: P.hull, roughness: 0.42, metalness: 0.28,
    emissive: P.teal, emissiveIntensity: 0.28,
  }));
  const frameMatB = h.ownMat(new THREE.MeshStandardMaterial({
    color: P.charcoal, roughness: 0.38, metalness: 0.32,
    emissive: P.orange, emissiveIntensity: 0.24,
  }));
  const frameSpecs = [
    { r: 16.0, tube: 0.56, segs: 8, mat: frameMatA, rot: [0.35, 0.2, 0.1], axis: 'y', speed: 0.22 },
    { r: 12.6, tube: 0.46, segs: 4, mat: frameMatB, rot: [1.1, 0.45, 0.7], axis: 'x', speed: -0.31 },
    { r: 9.4, tube: 0.36, segs: 6, mat: frameMatA, rot: [0.6, 1.2, -0.4], axis: 'z', speed: 0.42 },
  ];
  for (let i = 0; i < frameSpecs.length; i++) {
    const f = frameSpecs[i];
    addSpinMesh(root, def, 'anomaly', torus(f.r, f.tube, 6, f.segs), f.mat, h, {
      rot: f.rot, axis: f.axis, speed: f.speed,
    });
  }

  const halo = makeHalo(h, def, 'anomaly', industrialGlow().cool, 17, new THREE.Vector3(0, 0, 0));
  halo.mat.color.setHex(P.teal);
  halo.mat.opacity = 0.55;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [
    { mat: frameMatA, base: 0.28 },
    { mat: frameMatB, base: 0.24 },
  ], [
    { mat: hm, base: hm.color.clone() },
    { mat: frameMatA, base: frameMatA.color.clone() },
    { mat: frameMatB, base: frameMatB.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  h.addPulse(frameMatA, 0.28, d, 1.4, rand() * TAU);
  h.addPulse(frameMatB, 0.24, d, 1.1, rand() * TAU);

  const field = makeAnomalyField(h, def, 'anomaly', {
    coreColor: P.teal,
    rimColor: P.tealHot,
    radius: 7.4,
    opacity: 0.62,
    speed: 1.05,
    dimRef: d,
  });
  root.add(field.object);
  return root;
}

// ===========================================================================
// 2. CONGREGATION — midnight blue, weathered silver, Wakeglass violet, amber
// ===========================================================================

function congregationWreck(def, h) {
  const rand = poiRand(def.id);
  const P = CONGREGATION_PAL;
  const as = makeAssembler();

  // Arched gothic keel hull broken in two listing halves (~50 u overall)
  const fore = { x: -12.5, y: 1.2, z: 0.6, rx: 0.14, ry: 0.12, rz: 0.18 };
  const aft = { x: 13.0, y: -1.6, z: -0.9, rx: -0.18, ry: -0.15, rz: -0.24 };

  // Fore nave hull + vaulted gothic keel ribs
  addChamferBox(as, 'hull', 21, 5.4, 8.2, P.midnight, fore);
  addChamferBox(as, 'hull', 17, 3.2, 5.4, P.midnightDark, { ...fore, y: fore.y + 3.6 });
  for (let i = 0; i < 4; i++) {
    const rx = -19 + i * 4.4;
    addPointedArch(as, 'trim', 4.6, 8.4, 0.34, 5, P.silver, {
      x: rx, y: 0.4, z: 0.6, ry: Math.PI * 0.5 + 0.12, rz: 0.16,
    });
  }
  // Aft sanctuary hull + pointed prow/stern keel
  addChamferBox(as, 'hull', 19, 4.8, 7.6, P.midnight, aft);
  as.add('hull', cone(4.2, 9.5, 6), P.midnightDark, {
    x: 24.5, y: -3.2, z: -1.4, rz: -Math.PI * 0.5 - 0.22,
  });
  for (let i = 0; i < 3; i++) {
    const rx = 7.5 + i * 4.6;
    addPointedArch(as, 'trim', 4.2, 7.4, 0.32, 5, P.silver, {
      x: rx, y: -2.0, z: -0.9, ry: Math.PI * 0.5 - 0.15, rz: -0.22,
    });
  }

  // Torn folded solar-sail ribs splaying outward like broken wings (~38 u wingspan)
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const sx = -8 + k * 9.5;
      const spreadZ = side * (16.5 + (k === 1 ? 3.5 : 0) + rand() * 2.5);
      const tipY = (k === 1 ? 7.5 : -3.5) + side * (rand() * 2.5);
      addStrut(as, 'trim', sx, 1.0, side * 3.8, sx + (k - 1) * 2.5, tipY, spreadZ, 0.24, P.silver, 5);
      // Tattered folded dark-violet / midnight sail panel along spar
      addChamferBox(as, 'hull', 5.2 - k * 0.5, 0.22, 11.5, k % 2 ? P.wakeglassDeep : P.midnightDark, {
        x: sx + (k - 1) * 1.2,
        y: (1.0 + tipY) * 0.5,
        z: side * 10.6,
        rx: side * (0.28 + k * 0.14),
        ry: side * (0.22 - k * 0.12),
        rz: (k - 1) * 0.25,
      });
    }
  }

  // Shattered Wakeglass lancet window frames & candle-amber embers
  for (let i = 0; i < 5; i++) {
    const lx = -16 + i * 7.8;
    const ly = i < 3 ? 2.4 : -0.6;
    const broken = i === 2;
    addChamferBox(as, 'emit', 1.2, broken ? 1.8 : 3.2, 0.35, P.wakeglass, {
      x: lx, y: ly, z: (i % 2 ? 4.2 : -4.2), rz: broken ? 0.45 : 0.12,
    });
  }
  as.add('emit', sph(1.15, 8, 6), P.amber, { x: -2.2, y: 0.4, z: 0.6 });
  as.add('emit', sph(0.95, 8, 6), P.amberHot, { x: 4.1, y: -1.1, z: -0.4 });
  as.add('emit', octa(0.85), P.amber, { x: -11.5, y: 3.1, z: 1.5 });

  // Ruined debris cloud
  addDebrisCloud(as, 'hull', 16, [24, 9, 18], P.midnightDark, P.silver, rand);

  const root = makeRoot(def, 'wreck', 'congregation-wreck');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.62, metalness: 0.24 });
  const tm = hullMat(h, { roughness: 0.46, metalness: 0.34 });
  const em = emitMat(h, { intensity: 1.05 });
  attachMerged(root, def, 'wreck', geos, h, { hull: hm, trim: tm, emit: em });

  const halo = makeHalo(h, def, 'wreck', industrialGlow().amber, 10.5, new THREE.Vector3(0.5, 0, 0.2));
  halo.mat.color.setHex(P.amber);
  halo.mat.opacity = 0.48;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.05 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.05);
  h.addPulse(em, 1.05, d, 1.8, rand() * TAU);
  return root;
}

function congregationBeacon(def, h) {
  const rand = poiRand(def.id);
  const P = CONGREGATION_PAL;
  const as = makeAssembler();

  // Radial outward-facing octagonal sanctuary plinth
  as.add('hull', cyl(11.5, 13.8, 3.2, 8), P.midnightDark, { y: 1.6 });
  as.add('hull', cyl(9.2, 10.6, 2.4, 8), P.midnight, { y: 4.2 });
  addRibbedRing(as, 'trim', 11.4, 0.42, 8, P.silver, { y: 3.3, ribHex: P.midnight });

  // 4 sweeping flying buttress ribs arcing from outer piers into the steeple
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Outer buttress pier
    addChamferBox(as, 'hull', 2.8, 12.5, 2.8, P.midnight, { x: ca * 15.2, y: 6.2, z: sa * 15.2, ry: -a });
    as.add('trim', cone(1.5, 4.2, 4), P.silver, { x: ca * 15.2, y: 14.5, z: sa * 15.2, ry: -a + Math.PI * 0.25 });
    // Two flying arch struts stepping upward to tower core
    addStrut(as, 'trim', ca * 14.4, 11.2, sa * 14.4, ca * 5.2, 22.5, sa * 5.2, 0.48, P.silver, 6);
    addStrut(as, 'hull', ca * 14.4, 7.6, sa * 14.4, ca * 6.0, 16.5, sa * 6.0, 0.56, P.midnight, 6);
  }

  // Tall silver-trimmed tapered gothic steeple (reaches y = 44)
  as.add('hull', cyl(4.2, 6.2, 20, 8), P.midnight, { y: 15.4 });
  as.add('hull', cyl(2.6, 4.2, 14, 8), P.midnightDark, { y: 32.4 });
  addRibbedRing(as, 'trim', 4.6, 0.34, 8, P.silver, { y: 25.4, ribHex: P.silver });
  addRibbedRing(as, 'trim', 3.1, 0.28, 8, P.silver, { y: 39.2, ribHex: P.silver });

  // 8 vertical silver steeple ribs + violet Wakeglass lancet windows
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    addStrut(as, 'trim', ca * 6.3, 5.4, sa * 6.3, ca * 2.8, 39.4, sa * 2.8, 0.24, P.silver, 5);
    if (i % 2 === 0) {
      addChamferBox(as, 'emit', 1.25, 11.2, 0.45, P.wakeglass, {
        x: ca * 5.15, y: 16.2, z: sa * 5.15, ry: -a + Math.PI * 0.5,
      });
      addChamferBox(as, 'emit', 0.9, 8.0, 0.4, P.wakeglass, {
        x: ca * 3.55, y: 32.2, z: sa * 3.55, ry: -a + Math.PI * 0.5,
      });
    }
  }

  // Candle-amber belfry lantern crown + pointed finial spire (total ~53 u)
  const lanternY = 43.2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    addStrut(as, 'trim', Math.cos(a) * 2.5, 39.4, Math.sin(a) * 2.5, Math.cos(a) * 2.1, 46.6, Math.sin(a) * 2.1, 0.2, P.silver, 5);
  }
  as.add('emit', sph(1.85, 12, 10), P.amberHot, { y: lanternY });
  as.add('trim', cone(2.5, 6.8, 6), P.silver, { y: 50.0 });

  const root = makeRoot(def, 'beacon', 'congregation-beacon');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.56, metalness: 0.24 });
  const tm = hullMat(h, { roughness: 0.42, metalness: 0.34 });
  const em = emitMat(h, { intensity: 1.3 });
  attachMerged(root, def, 'beacon', geos, h, { hull: hm, trim: tm, emit: em });

  const haloAmber = makeHalo(h, def, 'beacon', industrialGlow().amber, 13, new THREE.Vector3(0, lanternY, 0));
  haloAmber.mat.color.setHex(P.amberHot);
  root.add(haloAmber.sprite);

  const haloViolet = makeHalo(h, def, 'beacon', industrialGlow().violet, 15, new THREE.Vector3(0, 22, 0));
  haloViolet.mat.color.setHex(P.wakeglass);
  haloViolet.mat.opacity = 0.38;
  root.add(haloViolet.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.3 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: haloAmber.mat, base: haloAmber.mat.color.clone() },
    { mat: haloViolet.mat, base: haloViolet.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.3);
  h.addPulse(em, 1.3, d, 1.65, rand() * TAU);

  const beam = makeBeaconBeam(h, def, 'beacon', {
    color: P.amber,
    length: 27,
    radiusTop: 0.75,
    radiusBottom: 7.4,
    opacity: 0.34,
    sweepSpeed: 0.17,
    pos: [0, lanternY, 0],
    tilt: 0.22,
    dimRef: d,
  });
  root.add(beam.object);
  return root;
}

function congregationMonument(def, h) {
  const rand = poiRand(def.id);
  const P = CONGREGATION_PAL;
  const as = makeAssembler();

  // Stepped midnight-blue & silver sanctuary dais
  addChamferBox(as, 'hull', 34, 2.8, 16, P.midnightDark, { y: 1.4 });
  addChamferBox(as, 'hull', 26, 2.0, 12.5, P.midnight, { y: 3.6 });
  addChamferBox(as, 'trim', 27, 0.45, 13.2, P.silver, { y: 4.7 });

  // Central carved reliquary altar monolith
  addCarvedMonolith(as, 'hull', 5.2, 18.5, 4.4, P.midnight, P.silver, { y: 4.6 });
  addChamferBox(as, 'emit', 1.4, 10.5, 4.7, P.amber, { y: 13.5 });

  // Soaring twin curved gothic arch ribs crowning the altar (~46 u apex, ~34 u span)
  addPointedArch(as, 'hull', 15.5, 41.5, 1.15, 8, P.midnight, { y: 4.5, z: -2.4 });
  addPointedArch(as, 'hull', 15.5, 41.5, 1.15, 8, P.midnight, { y: 4.5, z: 2.4 });
  addPointedArch(as, 'trim', 16.4, 43.2, 0.42, 8, P.silver, { y: 4.5, z: 0 });

  // Cross-vault ties & tiered silver prayer vanes fanning outward along arch flanks
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    const xPos = 15.5 * Math.pow(1 - t, 1.38);
    const yPos = 4.5 + 41.5 * Math.sin(t * Math.PI * 0.5);
    for (const side of [-1, 1]) {
      addStrut(as, 'trim', side * xPos, yPos, -2.5, side * xPos, yPos, 2.5, 0.28, P.silver, 5);
      // Prayer vane wing
      const vLen = 5.4 - i * 0.55;
      addChamferBox(as, 'trim', vLen, 0.32, 1.6, P.silver, {
        x: side * (xPos + vLen * 0.48),
        y: yPos + 0.6,
        z: 0,
        rz: side * (0.28 + t * 0.22),
      });
    }
  }

  // Finial spire atop gothic apex (~49 u)
  as.add('trim', cone(1.2, 5.2, 4), P.silver, { y: 48.2, ry: Math.PI * 0.25 });

  // Glowing Wakeglass rose medallion suspended in upper arch tympanum
  const roseY = 29.5;
  addRibbedRing(as, 'trim', 5.6, 0.38, 12, P.silver, { y: roseY, rx: Math.PI * 0.5, ribHex: P.midnight });
  addRibbedRing(as, 'trim', 3.1, 0.22, 8, P.silver, { y: roseY, rx: Math.PI * 0.5 });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    addStrut(as, 'trim', 0, roseY, 0, Math.cos(a) * 5.5, roseY + Math.sin(a) * 5.5, 0, 0.14, P.silver, 4);
  }
  as.add('emit', cyl(5.1, 5.1, 0.35, 16), P.wakeglass, { y: roseY, rx: Math.PI * 0.5 });
  as.add('emit', sph(1.85, 10, 8), P.amberHot, { y: roseY });

  const root = makeRoot(def, 'monument', 'congregation-monument');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.58, metalness: 0.24 });
  const tm = hullMat(h, { roughness: 0.4, metalness: 0.34 });
  const em = emitMat(h, { intensity: 1.25 });
  attachMerged(root, def, 'monument', geos, h, { hull: hm, trim: tm, emit: em });

  const haloViolet = makeHalo(h, def, 'monument', industrialGlow().violet, 14, new THREE.Vector3(0, roseY, 0));
  haloViolet.mat.color.setHex(P.wakeglass);
  haloViolet.mat.opacity = 0.6;
  root.add(haloViolet.sprite);

  const haloAmber = makeHalo(h, def, 'monument', industrialGlow().amber, 9, new THREE.Vector3(0, 14.5, 0));
  haloAmber.mat.color.setHex(P.amber);
  haloAmber.mat.opacity = 0.5;
  root.add(haloAmber.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.25 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: haloViolet.mat, base: haloViolet.mat.color.clone() },
    { mat: haloAmber.mat, base: haloAmber.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.25);
  h.addPulse(em, 1.25, d, 1.2, rand() * TAU);
  return root;
}

function congregationAnomaly(def, h) {
  const rand = poiRand(def.id);
  const P = CONGREGATION_PAL;
  const as = makeAssembler();

  // Intricate circular silver-and-midnight-blue gothic rose-window wheel (~39 u diameter)
  const outerR = 18.6;
  const midR = 13.4;
  addRibbedRing(as, 'hull', outerR, 0.72, 12, P.midnight, { rx: Math.PI * 0.5, ribHex: P.silver });
  addRibbedRing(as, 'hull', midR, 0.44, 12, P.silver, { rx: Math.PI * 0.5, ribHex: P.midnightDark });

  // 12 radial silver mullions, outer trefoil spires, and Wakeglass lancet petals
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    addStrut(as, 'hull', ca * 9.8, sa * 9.8, 0, ca * outerR, sa * outerR, 0, 0.24, P.silver, 5);
    // Pointed finial tooth along outer rim
    as.add('hull', cone(0.7, 2.8, 4), i % 2 ? P.silver : P.midnight, {
      x: ca * (outerR + 1.4), y: sa * (outerR + 1.4), z: 0, rz: a - Math.PI * 0.5,
    });
    // Wakeglass lancet pane wedged between midR and outerR
    const ma = a + Math.PI / 12;
    addChamferBox(as, 'emit', 2.4, 3.8, 0.32, i % 3 === 0 ? P.amber : P.wakeglass, {
      x: Math.cos(ma) * 15.8, y: Math.sin(ma) * 15.8, z: 0, rz: ma - Math.PI * 0.5,
    });
  }

  const root = makeRoot(def, 'anomaly', 'congregation-anomaly');
  const wheelGroup = new THREE.Group();
  tagPiece(wheelGroup, def, 'anomaly');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.46, metalness: 0.32 });
  const em = emitMat(h, { intensity: 1.15 });
  attachMerged(wheelGroup, def, 'anomaly', geos, h, { hull: hm, emit: em });
  root.add(wheelGroup);
  h.addSpin(wheelGroup, 'z', 0.065);

  // Counter-rotating inner silver gothic tracery ring
  const innerMat = h.ownMat(new THREE.MeshStandardMaterial({
    color: P.silver, roughness: 0.36, metalness: 0.34,
    emissive: P.wakeglass, emissiveIntensity: 0.38,
  }));
  addSpinMesh(root, def, 'anomaly', torus(10.6, 0.32, 6, 12), innerMat, h, {
    rot: [0.22, 0.18, 0], axis: 'z', speed: -0.16,
  });

  const halo = makeHalo(h, def, 'anomaly', industrialGlow().violet, 20, new THREE.Vector3(0, 0, 0));
  halo.mat.color.setHex(P.wakeglass);
  halo.mat.opacity = 0.56;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [
    { mat: em, base: 1.15 },
    { mat: innerMat, base: 0.38 },
  ], [
    { mat: hm, base: hm.color.clone() },
    { mat: innerMat, base: innerMat.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.15);
  h.addPulse(em, 1.15, d, 1.1, rand() * TAU);
  h.addPulse(innerMat, 0.38, d, 0.9, rand() * TAU);

  const field = makeAnomalyField(h, def, 'anomaly', {
    coreColor: P.amber,
    rimColor: P.wakeglass,
    radius: 9.8,
    opacity: 0.64,
    speed: 0.85,
    dimRef: d,
  });
  root.add(field.object);
  return root;
}

// ===========================================================================
// 3. BEAUTIFUL ONES — xenobiology: living bone, veined membrane, gilt, mint/opal
// ===========================================================================

function finishOrganicLandmark(root, def, h, colors, matsList = EMPTY) {
  const d = h.registerDimmable(def.id, 'visited', matsList, colors);
  root.userData.organicParts = collectOrganic(root);
  h.session.organicRoots.push(root);
  return d;
}

function beautifulWreck(def, h) {
  const rand = poiRand(def.id);
  const mats = organicMaterials();
  const tarnished = organicMaterials({ tarnished: true });
  const root = glazeRoot(def, 'wreck');

  // Cathedral-scale sinuous living bone spine (~50 u)
  const spine = new THREE.Mesh(
    h.ownGeo(makeTendrilGeometry({ length: 50, radius: 1.65, sway: 4.2, taper: 0.28, tubularSegs: 40 })),
    mats.flesh,
  );
  spine.position.z = -25;
  spine.scale.y = 0.68;
  tagPiece(spine, def, 'wreck');
  root.add(spine);

  // Tarnished gilt dorsal vein ridge following spine
  const dorsal = new THREE.Mesh(
    h.ownGeo(makeTendrilGeometry({ length: 44, radius: 0.52, sway: 3.6, taper: 0.22, tubularSegs: 32 })),
    tarnished.gilt,
  );
  dorsal.position.set(0, 1.25, -22);
  tagPiece(dorsal, def, 'wreck');
  root.add(dorsal);

  // 7 sweeping arched bone/flesh ribs + torn translucent veined membrane sheets
  const ribCount = 7;
  let tallestRib = null;
  let tallestLen = 0;
  for (let i = 0; i < ribCount; i++) {
    const t = i / (ribCount - 1);
    const zPos = -20 + t * 40;
    const archEnvelope = Math.sin(Math.PI * (0.14 + t * 0.72));
    const len = 15 + archEnvelope * 11 + rand() * 3.5;

    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(
        h.ownGeo(makePetalGeometry({
          length: len,
          width: 3.4 + archEnvelope * 1.8,
          curl: 6.2 + archEnvelope * 3.2,
          cup: 1.4,
          segs: 10,
        })),
        i % 3 === 0 ? tarnished.flesh : mats.flesh,
      );
      rib.position.set(side * 0.9, 0.5, zPos);
      rib.rotation.order = 'YXZ';
      rib.rotation.y = side * (Math.PI * 0.5) + (rand() - 0.5) * 0.26;
      rib.rotation.x = -0.35 + (rand() - 0.5) * 0.2;
      rib.rotation.z = side * (0.2 + rand() * 0.25);
      if (i === ribCount - 1 && side === 1) {
        rib.rotation.z += 0.75;
        tagSway(rib, { axis: 'z', amp: 0.055, hz: 0.11, phase: rand() * TAU });
      }
      tagPiece(rib, def, 'wreck');
      root.add(rib);
      if (len > tallestLen) { tallestLen = len; tallestRib = rib; }
    }

    // Torn translucent veined membrane sheets draped across middle ribs
    if (i >= 1 && i <= 4) {
      const side = i % 2 === 0 ? 1 : -1;
      const sail = new THREE.Mesh(
        h.ownGeo(makePetalGeometry({
          length: len * 0.88,
          width: 7.4 + rand() * 2.2,
          curl: 4.5 + rand() * 2.0,
          cup: 2.1,
          segs: 10,
        })),
        i === 2 ? mats.veinGlow : mats.membrane,
      );
      sail.position.set(side * 1.8, 1.4, zPos + 1.5);
      sail.rotation.order = 'YXZ';
      sail.rotation.y = side * (Math.PI * 0.44) + (rand() - 0.5) * 0.3;
      sail.rotation.x = -0.52;
      tagSway(sail, { axis: 'x', amp: 0.035, hz: 0.14 + i * 0.02, phase: rand() * TAU });
      tagPiece(sail, def, 'wreck');
      root.add(sail);
    }
  }

  // Swaying gilt lantern chandelier cradling pulsing mint & opal photophores
  const chandelier = new THREE.Group();
  tagPiece(chandelier, def, 'wreck');
  chandelier.position.set(0, tallestLen * 0.48, tallestRib ? tallestRib.position.z : 0);
  const frame = new THREE.Mesh(
    h.ownGeo(makeTendrilGeometry({ length: 8.5, radius: 0.45, sway: 1.4, taper: 0.42 })),
    tarnished.gilt,
  );
  frame.rotation.x = Math.PI * 0.5;
  tagPiece(frame, def, 'wreck');
  chandelier.add(frame);

  const tex = glowTextures();
  const colors = [];
  for (let i = 0; i < 5; i++) {
    const g = makeGlazeGlow(h, def, 'wreck', i === 0 ? tex.mint : (i % 2 ? tex.mint : tex.opal), i === 0 ? 8.5 : 4.8);
    const a = (i / 5) * TAU;
    g.sprite.position.set(
      i === 0 ? 0 : Math.cos(a) * 2.8,
      -5.4 - (i % 3) * 1.4,
      i === 0 ? 0 : Math.sin(a) * 2.8,
    );
    tagPulse(g.mat, { base: 0.86, amp: 0.14, hz: 0.26 + rand() * 0.22, phase: rand() * TAU });
    colors.push({ mat: g.mat, base: g.mat.color.clone() });
    chandelier.add(g.sprite);
  }
  tagSway(chandelier, { axis: 'z', amp: 0.06, hz: 0.14, phase: rand() * TAU });
  root.add(chandelier);

  finishOrganicLandmark(root, def, h, colors);
  return root;
}

function beautifulBeacon(def, h) {
  const rand = poiRand(def.id);
  const mats = organicMaterials();
  const root = glazeRoot(def, 'beacon');

  // Curling gilt & nacre root-tendrils lifting a blooming multi-petal chalice
  const stem = new THREE.Mesh(
    h.ownGeo(makeTendrilGeometry({ length: 20, radius: 1.05, sway: 1.6, taper: 0.52, tubularSegs: 26 })),
    mats.flesh,
  );
  stem.rotation.x = -Math.PI * 0.5;
  tagPiece(stem, def, 'beacon');
  root.add(stem);

  const rootCount = 6;
  for (let i = 0; i < rootCount; i++) {
    const a = (i / rootCount) * TAU + rand() * 0.16;
    const tendril = new THREE.Mesh(
      h.ownGeo(makeTendrilGeometry({ length: 24, radius: 0.55, sway: 3.1, taper: 0.34, tubularSegs: 24 })),
      i % 2 === 0 ? mats.gilt : mats.flesh,
    );
    tendril.rotation.order = 'YXZ';
    tendril.rotation.x = -Math.PI * 0.5 + 0.34;
    tendril.rotation.y = a;
    tagPiece(tendril, def, 'beacon');
    root.add(tendril);
  }

  // Blooming multi-petal translucent chalice cradling the bioluminescent heart
  const chaliceY = 18.5;
  const chalice = new THREE.Group();
  chalice.position.y = chaliceY;
  tagPiece(chalice, def, 'beacon');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const petal = new THREE.Mesh(
      h.ownGeo(makePetalGeometry({ length: 16.5 + rand() * 2.5, width: 7.4, curl: 5.2, cup: 2.4, segs: 12 })),
      mats.membrane,
    );
    petal.rotation.order = 'YXZ';
    petal.rotation.x = -Math.PI * 0.5 + 0.52;
    petal.rotation.y = a;
    tagPiece(petal, def, 'beacon');
    chalice.add(petal);

    const sepal = new THREE.Mesh(
      h.ownGeo(makePetalGeometry({ length: 12.2, width: 3.8, curl: 3.6, cup: 1.2, segs: 10 })),
      mats.flesh,
    );
    sepal.rotation.order = 'YXZ';
    sepal.rotation.x = -Math.PI * 0.5 + 0.74;
    sepal.rotation.y = a + Math.PI / 6;
    tagPiece(sepal, def, 'beacon');
    chalice.add(sepal);
  }
  tagBreath(chalice, { depth: 0.032, hz: 0.16, phase: rand() * TAU });
  root.add(chalice);

  // Inner bioluminescent glow sprite + orbiting photophore ring
  const tex = glowTextures();
  const coreGlow = makeGlazeGlow(h, def, 'beacon', tex.mint, 16);
  coreGlow.sprite.position.y = chaliceY + 3.5;
  tagPulse(coreGlow.mat, { base: 0.92, amp: 0.12, hz: 0.42, phase: rand() * TAU });
  root.add(coreGlow.sprite);

  const pivot = new THREE.Group();
  pivot.position.y = chaliceY + 3.5;
  tagPiece(pivot, def, 'beacon');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand() * 0.2;
    const orb = new THREE.Mesh(GEO.blister, mats.veinGlow);
    orb.scale.setScalar(0.75 + rand() * 0.45);
    orb.position.set(Math.cos(a) * (10.5 + rand() * 2.5), (rand() - 0.5) * 4.5, Math.sin(a) * (10.5 + rand() * 2.5));
    tagPiece(orb, def, 'beacon');
    pivot.add(orb);
  }
  tagSway(pivot, { axis: 'y', amp: 0.7, hz: 0.08, phase: rand() * TAU });
  root.add(pivot);

  const d = finishOrganicLandmark(root, def, h, [
    { mat: coreGlow.mat, base: coreGlow.mat.color.clone() },
  ]);

  // Radiant mint-cyan anomaly orb inside the chalice
  const orbField = makeAnomalyField(h, def, 'beacon', {
    coreColor: 0x7fe0a8,
    rimColor: 0xd8c8f0,
    radius: 5.8,
    opacity: 0.56,
    speed: 0.9,
    pos: [0, chaliceY + 3.5, 0],
    dimRef: d,
  });
  root.add(orbField.object);

  // Gentle upward lantern beam rising to ~48 u
  const beam = makeBeaconBeam(h, def, 'beacon', {
    color: 0x9cf4cc,
    length: 24,
    radiusTop: 1.5,
    radiusBottom: 6.5,
    opacity: 0.30,
    sweepSpeed: 0.12,
    pos: [0, chaliceY + 5.0, 0],
    tilt: -Math.PI * 0.5,
    dimRef: d,
  });
  root.add(beam.object);
  return root;
}

function beautifulMonument(def, h) {
  const rand = poiRand(def.id);
  const mats = organicMaterials();
  const root = glazeRoot(def, 'monument');

  // Outer spiraling lotus-like cathedral petals (8 tall curved nacre petals)
  const outerCount = 8;
  for (let i = 0; i < outerCount; i++) {
    const a = (i / outerCount) * TAU;
    const petal = new THREE.Mesh(
      h.ownGeo(makePetalGeometry({
        length: 30 + (i % 2) * 5 + rand() * 3,
        width: 7.4 + rand() * 1.8,
        curl: 5.8 + rand() * 2.4,
        cup: 1.85,
        segs: 12,
      })),
      mats.flesh,
    );
    petal.rotation.order = 'YXZ';
    petal.rotation.x = -Math.PI * 0.5 + 0.16 + (i % 2) * 0.08;
    petal.rotation.y = a + i * 0.08;
    tagPiece(petal, def, 'monument');
    tagSway(petal, { axis: 'z', amp: 0.014, hz: 0.09 + (i % 3) * 0.015, phase: rand() * TAU });
    root.add(petal);
  }

  // Inner translucent bioluminescent membrane petals
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.25;
    const inner = new THREE.Mesh(
      h.ownGeo(makePetalGeometry({ length: 22 + rand() * 3, width: 6.2, curl: 4.0, cup: 2.0, segs: 10 })),
      i % 2 === 0 ? mats.membrane : mats.veinGlow,
    );
    inner.position.y = 4.5;
    inner.rotation.order = 'YXZ';
    inner.rotation.x = -Math.PI * 0.5 + 0.26;
    inner.rotation.y = a;
    tagPiece(inner, def, 'monument');
    root.add(inner);
  }

  // Towering gilt heart-spine + 3 spiraling gilt tendrils (reaches ~46 u)
  const spine = new THREE.Mesh(
    h.ownGeo(makeTendrilGeometry({ length: 44, radius: 1.05, sway: 2.0, taper: 0.22, tubularSegs: 36 })),
    mats.gilt,
  );
  spine.rotation.x = -Math.PI * 0.5;
  tagPiece(spine, def, 'monument');
  root.add(spine);

  for (let k = 0; k < 3; k++) {
    const rib = new THREE.Mesh(
      h.ownGeo(makeTendrilGeometry({ length: 36, radius: 0.42, sway: 3.4, taper: 0.28, tubularSegs: 28 })),
      mats.gilt,
    );
    rib.rotation.order = 'YXZ';
    rib.rotation.x = -Math.PI * 0.5 + 0.09;
    rib.rotation.y = (k / 3) * TAU;
    tagPiece(rib, def, 'monument');
    root.add(rib);
  }

  // Crown pearl cap + opalescent living halo (~48 u)
  const cap = new THREE.Mesh(GEO.blister, mats.gilt);
  cap.position.y = 42.5;
  cap.scale.set(2.4, 1.1, 2.4);
  tagPiece(cap, def, 'monument');
  root.add(cap);

  const tex = glowTextures();
  const crown = makeGlazeGlow(h, def, 'monument', tex.opal, 13.5);
  crown.sprite.position.y = 43.2;
  tagPulse(crown.mat, { base: 0.85, amp: 0.15, hz: 0.22, phase: rand() * TAU });
  root.add(crown.sprite);

  const d = finishOrganicLandmark(root, def, h, [
    { mat: crown.mat, base: crown.mat.color.clone() },
  ]);

  const aura = makeAnomalyField(h, def, 'monument', {
    coreColor: 0xd8c8f0,
    rimColor: 0x7fe0a8,
    radius: 4.8,
    opacity: 0.44,
    speed: 0.65,
    pos: [0, 43.2, 0],
    dimRef: d,
  });
  root.add(aura.object);
  return root;
}

function beautifulAnomaly(def, h) {
  const rand = poiRand(def.id);
  const mats = organicMaterials();
  const root = glazeRoot(def, 'anomaly');

  // Double-layered counter-curved translucent membrane blossom (~42 u diameter)
  const bloom = new THREE.Group();
  tagPiece(bloom, def, 'anomaly');
  const outerPetals = 8;
  for (let i = 0; i < outerPetals; i++) {
    const a = (i / outerPetals) * TAU + rand() * 0.14;
    const petal = new THREE.Mesh(
      h.ownGeo(makePetalGeometry({
        length: 22.5 + rand() * 3.5,
        width: 11.0 + rand() * 2.2,
        curl: 7.8 + rand() * 2.2,
        cup: 3.2,
        segs: 12,
      })),
      mats.membrane,
    );
    petal.rotation.order = 'YXZ';
    petal.rotation.x = -Math.PI * 0.5 + 0.96;
    petal.rotation.y = a;
    tagPiece(petal, def, 'anomaly');
    bloom.add(petal);
  }
  // Inner counter-curved petals sweeping downward/inward
  const innerPetals = 6;
  for (let i = 0; i < innerPetals; i++) {
    const a = (i / innerPetals) * TAU + 0.3;
    const petal = new THREE.Mesh(
      h.ownGeo(makePetalGeometry({
        length: 16 + rand() * 2.5,
        width: 6.8,
        curl: -5.8,
        cup: 2.3,
        segs: 10,
      })),
      i % 2 === 0 ? mats.veinGlow : mats.flesh,
    );
    petal.rotation.order = 'YXZ';
    petal.rotation.x = Math.PI * 0.5 - 0.78;
    petal.rotation.y = a;
    tagPiece(petal, def, 'anomaly');
    bloom.add(petal);
  }
  // 4 delicate gilt filament tendrils curling outward
  for (let i = 0; i < 4; i++) {
    const tendril = new THREE.Mesh(
      h.ownGeo(makeTendrilGeometry({ length: 21.5, radius: 0.34, sway: 3.4, taper: 0.22 })),
      mats.gilt,
    );
    tendril.rotation.order = 'YXZ';
    tendril.rotation.y = (i / 4) * TAU + 0.4;
    tendril.rotation.x = (i % 2 ? 0.3 : -0.3);
    tagPiece(tendril, def, 'anomaly');
    bloom.add(tendril);
  }
  tagBreath(bloom, { depth: 0.04, hz: 0.17, phase: rand() * TAU });
  root.add(bloom);

  // Slowly drifting opal & mint spore glows
  const tex = glowTextures();
  const drift = new THREE.Group();
  tagPiece(drift, def, 'anomaly');
  const colors = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand() * 0.3;
    const g = makeGlazeGlow(h, def, 'anomaly', i % 2 === 0 ? tex.opal : tex.mint, 6.2 + rand() * 2.5);
    g.sprite.position.set(
      Math.cos(a) * (8.5 + rand() * 4.5),
      (rand() - 0.5) * 9.0,
      Math.sin(a) * (8.5 + rand() * 4.5),
    );
    tagPulse(g.mat, { base: 0.68, amp: 0.18, hz: 0.24 + rand() * 0.18, phase: rand() * TAU });
    colors.push({ mat: g.mat, base: g.mat.color.clone() });
    drift.add(g.sprite);
  }
  tagSway(drift, { axis: 'y', amp: 0.75, hz: 0.06, phase: rand() * TAU });
  root.add(drift);

  const d = finishOrganicLandmark(root, def, h, colors);

  // Pulsing mint-violet lensing heart
  const field = makeAnomalyField(h, def, 'anomaly', {
    coreColor: 0x7fe0a8,
    rimColor: 0x9c82f0,
    radius: 8.2,
    opacity: 0.64,
    speed: 0.95,
    dimRef: d,
  });
  root.add(field.object);
  return root;
}

// ===========================================================================
// 4. UNKNOWABLES — ZERO HULL: dark obsidian anchors, coherent energy fields
// ===========================================================================

function unknowablesWreck(def, h) {
  const rand = poiRand(def.id);
  const P = UNKNOWABLES_PAL;
  const as = makeAssembler();

  // 8 shattered levitating dark obsidian anchor monoliths drifting out of alignment (ZERO HULL)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + (rand() - 0.5) * 0.45;
    const dist = 14 + rand() * 7.5;
    const py = (rand() - 0.5) * 14;
    const geo = i % 2 === 0 ? makeCrystalGeo(1.1 + rand() * 0.5, 5.2 + rand() * 3.0, 0.6) : octa(1.6 + rand() * 0.7);
    as.add('hull', geo, i % 3 === 0 ? P.obsidianDark : P.obsidian, {
      x: Math.cos(a) * dist,
      y: py,
      z: Math.sin(a) * dist,
      rx: (rand() - 0.5) * 1.4,
      ry: rand() * TAU,
      rz: (rand() - 0.5) * 1.4,
    });
  }

  // Static snapped luminous arc fragments suspended around the collapse
  for (let i = 0; i < 3; i++) {
    const arcLen = 1.0 + rand() * 0.9;
    as.add('emit', torus(12.5 + i * 3.2, 0.24, 6, 18, arcLen), i === 1 ? P.gold : P.uv, {
      x: (rand() - 0.5) * 3.5,
      y: (rand() - 0.5) * 3.5,
      z: (rand() - 0.5) * 3.5,
      rx: 0.6 + i * 0.85,
      ry: i * 1.2 + rand() * 0.6,
      rz: 0.4 + i * 0.5,
    });
  }

  const root = makeRoot(def, 'wreck', 'unknowables-wreck');
  const geos = as.build();
  const obsMat = hullMat(h, { roughness: 0.26, metalness: 0.22 });
  const arcMat = emitMat(h, { intensity: 1.35, opacity: 0.86, transparent: true });
  attachMerged(root, def, 'wreck', geos, h, { hull: obsMat, emit: arcMat });

  // 2 slowly tumbling broken cyan/gold arc shards
  const sputterMat = h.ownMat(new THREE.MeshStandardMaterial({
    color: 0x0a1018, emissive: P.cyan, emissiveIntensity: 1.45,
    roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.88,
  }));
  addSpinMesh(root, def, 'wreck', torus(14.8, 0.22, 6, 18, 1.45), sputterMat, h, {
    rot: [0.9, 0.4, 0.5], axis: 'y', speed: 0.19,
  });
  addSpinMesh(root, def, 'wreck', torus(18.2, 0.18, 6, 16, 1.15), sputterMat, h, {
    rot: [-0.7, 1.1, -0.3], axis: 'x', speed: -0.14,
  });

  const halo = makeHalo(h, def, 'wreck', industrialGlow().violet, 18, new THREE.Vector3(0, 0, 0));
  halo.mat.color.setHex(P.uv);
  halo.mat.opacity = 0.55;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [
    { mat: arcMat, base: 1.35 },
    { mat: sputterMat, base: 1.45 },
  ], [
    { mat: obsMat, base: obsMat.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, arcMat, 1.35);
  bindEmitDim(d, sputterMat, 1.45);
  h.addPulse(arcMat, 1.35, d, 2.7, rand() * TAU);
  h.addPulse(sputterMat, 1.45, d, 3.8, rand() * TAU);

  // Sputtering asymmetric ultraviolet-cyan anomaly core
  const field = makeAnomalyField(h, def, 'wreck', {
    coreColor: P.cyan,
    rimColor: P.uv,
    radius: 8.4,
    opacity: 0.62,
    speed: 1.4,
    dimRef: d,
  });
  field.mesh.scale.set(1.18, 0.84, 1.04);
  root.add(field.object);
  return root;
}

function unknowablesBeacon(def, h) {
  const rand = poiRand(def.id);
  const P = UNKNOWABLES_PAL;
  const as = makeAssembler();

  // Vertical alignment of 6 levitating dark obsidian prisms (gaps between — ZERO HULL mast)
  const yPositions = [3.5, 10.5, 18.0, 25.5, 33.0, 40.0];
  for (let i = 0; i < yPositions.length; i++) {
    const r = i === 2 ? 1.7 : 1.05 + (i % 2) * 0.35;
    const hPrism = i === 2 ? 5.6 : 4.2;
    as.add('hull', makeCrystalGeo(r, hPrism, 0.5), i % 2 ? P.obsidian : P.obsidianDark, {
      y: yPositions[i], ry: i * 0.52,
    });
    // Tiny hovering white-gold harmonic node paired with prism
    as.add('emit', octa(0.55), i % 2 === 0 ? P.gold : P.cyan, { y: yPositions[i] + 3.2 });
  }

  const root = makeRoot(def, 'beacon', 'unknowables-beacon');
  const geos = as.build();
  const obsMat = hullMat(h, { roughness: 0.24, metalness: 0.22 });
  const nodeMat = emitMat(h, { intensity: 1.5 });
  attachMerged(root, def, 'beacon', geos, h, { hull: obsMat, emit: nodeMat });

  // 3 nested counter-rotating cyan & white-gold magnetic loops centered at y = 21
  // (outer + inner cyan loops merged into one spinning gyro, crossed by gold loop -> 2 draw calls)
  const cyanLoopAs = makeAssembler();
  cyanLoopAs.add('loop', torus(15.6, 0.22, 6, 32), P.cyan, { rx: Math.PI * 0.5, ry: 0.2, rz: 0.25 });
  cyanLoopAs.add('loop', torus(9.0, 0.18, 6, 24), P.cyan, { rx: 1.15, ry: -0.5, rz: 0.3 });
  const cyanLoopGeos = cyanLoopAs.build();
  const loopCyan = emitMat(h, { intensity: 1.4, opacity: 0.9, transparent: true });
  const loopGold = h.ownMat(new THREE.MeshStandardMaterial({
    color: 0x141008, emissive: P.gold, emissiveIntensity: 1.35,
    roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.88,
  }));
  addSpinMesh(root, def, 'beacon', cyanLoopGeos.loop, loopCyan, h, {
    pos: [0, 21, 0], axis: 'y', speed: 0.32,
  });
  addSpinMesh(root, def, 'beacon', torus(12.2, 0.20, 6, 28), loopGold, h, {
    pos: [0, 21, 0], rot: [0.55, 0.4, 0.85], axis: 'x', speed: -0.36,
  });

  const halo = makeHalo(h, def, 'beacon', industrialGlow().cool, 16, new THREE.Vector3(0, 21, 0));
  halo.mat.color.setHex(P.cyan);
  halo.mat.opacity = 0.6;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [
    { mat: nodeMat, base: 1.5 },
    { mat: loopCyan, base: 1.4 },
    { mat: loopGold, base: 1.35 },
  ], [
    { mat: obsMat, base: obsMat.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, nodeMat, 1.5);
  bindEmitDim(d, loopCyan, 1.4);
  bindEmitDim(d, loopGold, 1.35);
  h.addPulse(nodeMat, 1.5, d, 2.2, rand() * TAU);
  h.addPulse(loopCyan, 1.4, d, 1.5, rand() * TAU);

  // Resonant lens core + piercing ultraviolet-cyan vertical beam (reaches ~50 u)
  const coreField = makeAnomalyField(h, def, 'beacon', {
    coreColor: P.cyan,
    rimColor: P.uv,
    radius: 4.8,
    opacity: 0.58,
    speed: 1.15,
    pos: [0, 21, 0],
    dimRef: d,
  });
  root.add(coreField.object);

  const beam = makeBeaconBeam(h, def, 'beacon', {
    color: P.cyan,
    length: 28,
    radiusTop: 0.65,
    radiusBottom: 5.2,
    opacity: 0.38,
    sweepSpeed: 0.16,
    pos: [0, 21, 0],
    tilt: -Math.PI * 0.5,
    dimRef: d,
  });
  root.add(beam.object);
  return root;
}

function unknowablesMonument(def, h) {
  const rand = poiRand(def.id);
  const P = UNKNOWABLES_PAL;
  const as = makeAssembler();

  // Floating octa-grid of 12 dark obsidian anchors (ZERO connecting struts/hull; ~46 u tall × 32 u wide)
  const anchorPts = [
    [0, 44, 0], [0, 2, 0],
    [15, 23, 0], [-15, 23, 0], [0, 23, 15], [0, 23, -15],
    [9.5, 34, 9.5], [-9.5, 34, 9.5], [9.5, 34, -9.5], [-9.5, 34, -9.5],
    [9.5, 12, -9.5], [-9.5, 12, 9.5],
  ];
  for (let i = 0; i < anchorPts.length; i++) {
    const [ax, ay, az] = anchorPts[i];
    as.add('hull', makeCrystalGeo(0.95, 3.6, 0.5), i % 2 ? P.obsidian : P.obsidianDark, {
      x: ax, y: ay, z: az, ry: i * 0.4,
    });
  }

  // Concentric glowing ultraviolet & cyan energy rings connecting the memory-lattice visually
  as.add('emit', torus(15.0, 0.18, 6, 36), P.uv, { y: 23, rx: Math.PI * 0.5 });
  as.add('emit', torus(13.4, 0.15, 6, 32), P.cyan, { y: 34, rx: Math.PI * 0.5 });
  as.add('emit', torus(13.4, 0.15, 6, 32), P.cyan, { y: 12, rx: Math.PI * 0.5 });
  as.add('emit', torus(20.5, 0.16, 6, 40), P.uv, { y: 23, ry: Math.PI * 0.25 });
  as.add('emit', torus(20.5, 0.16, 6, 40), P.gold, { y: 23, ry: -Math.PI * 0.25 });

  // Hovering crystalline memory nodes merged into crystal channel
  const crystalAs = makeAssembler();
  crystalAs.add('crystal', makeCrystalGeo(3.2, 10.5, 0.52), P.cyan, { y: 23 });
  const nodeOffsets = [
    [0, 35, 0], [0, 11, 0],
    [10, 23, 0], [-10, 23, 0], [0, 23, 10], [0, 23, -10],
  ];
  for (let i = 0; i < nodeOffsets.length; i++) {
    const [nx, ny, nz] = nodeOffsets[i];
    crystalAs.add('crystal', makeCrystalGeo(1.15, 4.2, 0.55), i < 2 ? P.gold : P.cyan, {
      x: nx, y: ny, z: nz,
    });
  }

  const root = makeRoot(def, 'monument', 'unknowables-monument');
  const geos = as.build();
  const cGeos = crystalAs.build();
  const obsMat = hullMat(h, { roughness: 0.24, metalness: 0.22 });
  const ringMat = emitMat(h, { intensity: 1.3, opacity: 0.84, transparent: true });
  const crystalMat = makeCrystalMat(h, {
    color: P.cyan,
    rimColor: P.gold,
    intensity: 1.35,
    opacity: 0.9,
  });
  attachMerged(root, def, 'monument', geos, h, { hull: obsMat, emit: ringMat });
  attachMerged(root, def, 'monument', cGeos, h, { crystal: crystalMat });

  // Gently spinning inner white-gold harmonic ring
  const spinMat = h.ownMat(new THREE.MeshStandardMaterial({
    color: 0x101014, emissive: P.gold, emissiveIntensity: 1.25,
    roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85,
  }));
  addSpinMesh(root, def, 'monument', torus(9.6, 0.16, 6, 28), spinMat, h, {
    pos: [0, 23, 0], rot: [0.45, 0.2, 0.3], axis: 'y', speed: 0.14,
  });

  const halo = makeHalo(h, def, 'monument', industrialGlow().violet, 17, new THREE.Vector3(0, 23, 0));
  halo.mat.color.setHex(P.uv);
  halo.mat.opacity = 0.54;
  root.add(halo.sprite);

  const crystalEmBase = 1.35 * 0.45;
  const d = h.registerDimmable(def.id, 'visited', [
    { mat: ringMat, base: 1.3 },
    { mat: spinMat, base: 1.25 },
    { mat: crystalMat, base: crystalEmBase },
  ], [
    { mat: obsMat, base: obsMat.color.clone() },
    { mat: crystalMat, base: crystalMat.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, ringMat, 1.3);
  bindEmitDim(d, spinMat, 1.25);
  bindEmitDim(d, crystalMat, crystalEmBase);
  h.addPulse(ringMat, 1.3, d, 0.95, rand() * TAU);
  h.addPulse(crystalMat, crystalEmBase, d, 1.2, rand() * TAU);
  return root;
}

function unknowablesAnomaly(def, h) {
  const rand = poiRand(def.id);
  const P = UNKNOWABLES_PAL;
  const as = makeAssembler();

  // 4 sparse perimeter dark obsidian anchor shards marking the ~44 u boundary
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    as.add('hull', makeCrystalGeo(0.95, 4.4, 0.55), P.obsidian, {
      x: Math.cos(a) * 21.5,
      y: (i % 2 === 0 ? 1 : -1) * 5.2,
      z: Math.sin(a) * 21.5,
      rx: 0.35,
      ry: a,
    });
  }
  // White-gold singularity kernel
  as.add('emit', octa(2.4), P.gold, {});

  const root = makeRoot(def, 'anomaly', 'unknowables-anomaly');
  const geos = as.build();
  const obsMat = hullMat(h, { roughness: 0.22, metalness: 0.22 });
  const coreMat = emitMat(h, { intensity: 1.6 });
  attachMerged(root, def, 'anomaly', geos, h, { hull: obsMat, emit: coreMat });

  // Triple perpendicular spinning ultraviolet / cyan / white-gold lensing arcs
  // (UV + gold orthogonal pair merged into 1 counter-spinning gyro + cyan orthogonal arc -> 2 draw calls)
  const gyroAs = makeAssembler();
  gyroAs.add('arcs', torus(20.4, 0.24, 6, 36), P.uv, { rx: 0.15, ry: 0.2, rz: 0.05 });
  gyroAs.add('arcs', torus(13.2, 0.2, 6, 28), P.gold, { rx: 0.4, ry: Math.PI * 0.5, rz: -0.3 });
  const gyroGeos = gyroAs.build();
  const arcGyro = emitMat(h, { intensity: 1.45, opacity: 0.88, transparent: true });
  const arcCyan = h.ownMat(new THREE.MeshStandardMaterial({
    color: 0x081218, emissive: P.cyan, emissiveIntensity: 1.45,
    roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.9,
  }));
  addSpinMesh(root, def, 'anomaly', gyroGeos.arcs, arcGyro, h, {
    axis: 'y', speed: 0.26,
  });
  addSpinMesh(root, def, 'anomaly', torus(16.8, 0.22, 6, 32), arcCyan, h, {
    rot: [Math.PI * 0.5, 0.35, 0.2], axis: 'x', speed: -0.34,
  });

  // 8 orbiting luminous plasma cells merged into 1 spinning draw call
  const cellAs = makeAssembler();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const r = 13.8 + (i % 2) * 3.8;
    cellAs.add('cells', octa(0.95 + (i % 3) * 0.2), i % 2 === 0 ? P.cyan : P.gold, {
      x: Math.cos(a) * r,
      y: Math.sin(i * 1.6) * 4.8,
      z: Math.sin(a) * r,
    });
  }
  const cellGeos = cellAs.build();
  const cellMat = emitMat(h, { intensity: 1.55 });
  const cellMesh = new THREE.Mesh(h.ownGeo(cellGeos.cells), cellMat);
  tagPiece(cellMesh, def, 'anomaly');
  root.add(cellMesh);
  h.addSpin(cellMesh, 'y', -0.26);

  const halo = makeHalo(h, def, 'anomaly', industrialGlow().violet, 22, new THREE.Vector3(0, 0, 0));
  halo.mat.color.setHex(P.uv);
  halo.mat.opacity = 0.62;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [
    { mat: coreMat, base: 1.6 },
    { mat: arcGyro, base: 1.45 },
    { mat: arcCyan, base: 1.45 },
    { mat: cellMat, base: 1.55 },
  ], [
    { mat: obsMat, base: obsMat.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, coreMat, 1.6);
  bindEmitDim(d, arcGyro, 1.45);
  bindEmitDim(d, arcCyan, 1.45);
  bindEmitDim(d, cellMat, 1.55);
  h.addPulse(coreMat, 1.6, d, 1.9, rand() * TAU);
  h.addPulse(cellMat, 1.55, d, 2.3, rand() * TAU);

  const field = makeAnomalyField(h, def, 'anomaly', {
    coreColor: P.cyan,
    rimColor: P.uv,
    radius: 9.2,
    opacity: 0.68,
    speed: 1.25,
    dimRef: d,
  });
  root.add(field.object);
  return root;
}

// ===========================================================================
// 5. HOLLOW — weathered cold slate/violet-gray, frost-encrusted, dim violet
// ===========================================================================

function hollowWreck(def, h) {
  const rand = poiRand(def.id);
  const P = HOLLOW_PAL;
  const as = makeAssembler();

  // Broken cold-slate hull split across jagged ice-rime plates (~48 u)
  addChamferBox(as, 'hull', 20, 5.2, 8.0, P.slate, { x: -12.5, y: 0.9, z: 0.5, rx: 0.22, rz: 0.16 });
  addChamferBox(as, 'hull', 17.5, 4.6, 7.2, P.basalt, { x: 12.8, y: -1.5, z: -0.8, rx: -0.26, rz: -0.24 });
  addRibbedRing(as, 'trim', 4.6, 0.34, 6, P.trim, { x: -5.2, y: 1.4, z: 0.4, rx: 0.4, rz: 1.35 });
  addRibbedRing(as, 'trim', 4.2, 0.32, 6, P.basalt, { x: 6.0, y: -0.8, z: -0.6, rx: -0.35, rz: 1.75 });

  // Torn structural girder truss bridging the fractured waist
  addTrussTower(as, 'trim', 13.5, 3.2, 2.4, 4, P.trim, {
    x: -6.5, y: 0.5, z: 0, rz: -Math.PI * 0.5 + 0.14, rx: 0.2,
  });

  // Jagged ice-rime frost plates crusted across the hull fracture and flanks
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + rand() * 0.3;
    const fx = (rand() - 0.5) * 34;
    const fy = (rand() - 0.5) * 8.5;
    const fz = (rand() - 0.5) * 10.5;
    addChamferBox(as, 'frost', 3.4 + rand() * 3.8, 0.38 + rand() * 0.3, 2.2 + rand() * 2.6, i % 2 ? P.frost : P.frostDeep, {
      x: fx, y: fy, z: fz, rx: 0.4 + rand() * 0.9, ry: a, rz: (rand() - 0.5) * 1.2,
    });
  }

  // Dying pale-violet beacon flick inside the bow fracture
  as.add('emit', sph(1.1, 8, 6), P.violet, { x: -19.5, y: 2.8, z: 1.2 });
  as.add('emit', octa(0.75), P.violetDeep, { x: 1.5, y: 0.2, z: 2.4 });

  // Sparse angular cold-slate & frost debris
  addDebrisCloud(as, 'hull', 14, [23, 10, 17], P.basalt, P.slate, rand);
  addDebrisCloud(as, 'frost', 6, [18, 8, 14], P.frost, P.frostDeep, rand);

  const root = makeRoot(def, 'wreck', 'hollow-wreck');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.82, metalness: 0.18 });
  const tm = hullMat(h, { roughness: 0.68, metalness: 0.24 });
  const fm = hullMat(h, { roughness: 0.32, metalness: 0.12 });
  const em = emitMat(h, { intensity: 0.88 });
  attachMerged(root, def, 'wreck', geos, h, { hull: hm, trim: tm, frost: fm, emit: em });

  const halo = makeHalo(h, def, 'wreck', industrialGlow().violet, 8.5, new THREE.Vector3(-19.5, 2.8, 1.2));
  halo.mat.color.setHex(P.violet);
  halo.mat.opacity = 0.44;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 0.88 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: fm, base: fm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 0.88);
  h.addPulse(em, 0.88, d, 0.85, rand() * TAU);
  return root;
}

function hollowBeacon(def, h) {
  const rand = poiRand(def.id);
  const P = HOLLOW_PAL;
  const as = makeAssembler();

  const leanZ = (rand() > 0.5 ? 1 : -1) * 0.15;
  const leanX = (rand() - 0.5) * 0.08;

  // Cracked cold-slate foundation plinth
  as.add('hull', cyl(6.4, 8.4, 3.2, 6), P.basalt, { y: 1.6 });
  addChamferBox(as, 'hull', 11.5, 1.4, 11.5, P.slate, { y: 0.7, ry: 0.35 });

  // Leaning battered truss listening mast (~42 u tall)
  addTrussTower(as, 'trim', 40.5, 6.2, 2.6, 8, P.trim, { y: 2.8, rx: leanX, rz: leanZ });
  addRibbedRing(as, 'hull', 4.6, 0.32, 6, P.slate, { x: -Math.sin(leanZ) * 18, y: 20.5, z: 0, rz: leanZ, ribHex: P.basalt });

  // Angular frost-rime plates crusted up the leaning mast
  for (let i = 0; i < 11; i++) {
    const t = 0.12 + (i / 11) * 0.76;
    const my = 2.8 + t * 40.5;
    const mx = -Math.sin(leanZ) * t * 40.5;
    const a = i * 1.45 + rand() * 0.4;
    addChamferBox(as, 'frost', 2.4 + rand() * 2.2, 0.32, 3.2 + rand() * 2.4, i % 2 ? P.frost : P.frostDeep, {
      x: mx + Math.cos(a) * 2.4,
      y: my,
      z: Math.sin(a) * 2.4,
      rx: 0.35,
      ry: a,
      rz: leanZ + 0.5,
    });
  }

  // Oversized tilted listening dish near upper third
  const dishY = 32.5;
  const dishX = -Math.sin(leanZ) * 30 + 2.4;
  addParabolicDish(as, 'hull', 7.2, 2.6, P.slate, {
    x: dishX, y: dishY, z: 2.6, rx: 0.92, ry: 0.42, rz: leanZ, hornHex: P.trim,
  });
  // Smaller secondary counter-dish
  addParabolicDish(as, 'hull', 3.4, 1.2, P.basalt, {
    x: dishX - 5.2, y: dishY - 6.5, z: -2.0, rx: -0.78, ry: -0.5, hornHex: P.frostDeep,
  });

  // Crown cold-violet lantern cage (~45 u)
  const topX = -Math.sin(leanZ) * 41.5;
  const topY = 43.8;
  const topZ = Math.sin(leanX) * 41.5;
  addRibbedRing(as, 'trim', 2.2, 0.16, 6, P.trim, { x: topX, y: topY, z: topZ, rz: leanZ });
  as.add('emit', sph(1.35, 10, 8), P.violet, { x: topX, y: topY + 0.3, z: topZ });

  const root = makeRoot(def, 'beacon', 'hollow-beacon');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.78, metalness: 0.2 });
  const tm = hullMat(h, { roughness: 0.64, metalness: 0.26 });
  const fm = hullMat(h, { roughness: 0.3, metalness: 0.12 });
  const em = emitMat(h, { intensity: 1.05 });
  attachMerged(root, def, 'beacon', geos, h, { hull: hm, trim: tm, frost: fm, emit: em });

  const halo = makeHalo(h, def, 'beacon', industrialGlow().violet, 11.5, new THREE.Vector3(topX, topY + 0.3, topZ));
  halo.mat.color.setHex(P.violet);
  halo.mat.opacity = 0.56;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.05 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: fm, base: fm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.05);
  h.addPulse(em, 1.05, d, 0.78, rand() * TAU);

  const beam = makeBeaconBeam(h, def, 'beacon', {
    color: P.violet,
    length: 26,
    radiusTop: 0.7,
    radiusBottom: 6.8,
    opacity: 0.26,
    sweepSpeed: 0.11,
    pos: [topX, topY + 0.3, topZ],
    tilt: 0.24,
    dimRef: d,
  });
  root.add(beam.object);
  return root;
}

function hollowMonument(def, h) {
  const rand = poiRand(def.id);
  const P = HOLLOW_PAL;
  const as = makeAssembler();

  // Split leaning wind-worn basalt monolith (~46 u tall) with frost-rimmed fissure
  addCarvedMonolith(as, 'stone', 6.4, 44, 5.2, P.basalt, P.trim, { x: -2.2, y: 0, z: 0, rz: 0.08 });
  addCarvedMonolith(as, 'stone', 5.0, 36, 4.4, P.slate, P.frostDeep, { x: 2.8, y: 0, z: 0.5, rz: -0.11, ry: 0.12 });

  // Frost drifts and jagged ice ridges wedged into the split
  for (let i = 0; i < 6; i++) {
    addChamferBox(as, 'frost', 2.4, 3.6 + rand() * 2.5, 1.4, i % 2 ? P.frost : P.frostDeep, {
      x: 0.3 + (rand() - 0.5) * 1.4,
      y: 6 + i * 5.2,
      z: 0.2 + (rand() - 0.5) * 1.8,
      rx: 0.2,
      rz: (rand() - 0.5) * 0.5,
    });
  }

  // Subtle carved cold-violet glyph slits inside the fissure
  for (let i = 0; i < 4; i++) {
    addChamferBox(as, 'emit', 0.45, 3.2, 0.35, P.violet, {
      x: 0.2, y: 10 + i * 6.8, z: 2.65, rz: 0.05,
    });
  }

  // 6 low broken boundary stones ringing the monolith at radius 13–17 u
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand() * 0.25;
    const dist = 13.5 + rand() * 3.5;
    addChamferBox(as, 'stone', 2.8 + rand() * 1.4, 5.5 + rand() * 4.5, 2.2, i % 2 ? P.basalt : P.slate, {
      x: Math.cos(a) * dist,
      y: 2.6,
      z: Math.sin(a) * dist,
      rx: (rand() - 0.5) * 0.35,
      ry: -a,
      rz: (rand() - 0.5) * 0.35,
    });
  }

  const root = makeRoot(def, 'monument', 'hollow-monument');
  const geos = as.build();
  const sm = hullMat(h, { roughness: 0.88, metalness: 0.12 });
  const fm = hullMat(h, { roughness: 0.34, metalness: 0.1 });
  const em = emitMat(h, { intensity: 0.82 });
  attachMerged(root, def, 'monument', geos, h, { stone: sm, frost: fm, emit: em });

  // Faint cold-blue & violet ghost halos drifting around the upper fissure
  const ghostA = makeHalo(h, def, 'monument', industrialGlow().cool, 13, new THREE.Vector3(0, 26, 0));
  ghostA.mat.color.setHex(P.frost);
  ghostA.mat.opacity = 0.36;
  root.add(ghostA.sprite);

  const ghostB = makeHalo(h, def, 'monument', industrialGlow().violet, 16, new THREE.Vector3(-1.2, 38, 0.4));
  ghostB.mat.color.setHex(P.violet);
  ghostB.mat.opacity = 0.34;
  root.add(ghostB.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 0.82 }], [
    { mat: sm, base: sm.color.clone() },
    { mat: fm, base: fm.color.clone() },
    { mat: ghostA.mat, base: ghostA.mat.color.clone() },
    { mat: ghostB.mat, base: ghostB.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 0.82);
  h.addPulse(em, 0.82, d, 0.7, rand() * TAU);
  h.addGhost(ghostA.mat, 0.42, d, 0.65, rand() * TAU);
  h.addGhost(ghostB.mat, 0.38, d, 0.52, rand() * TAU);
  return root;
}

function hollowAnomaly(def, h) {
  const rand = poiRand(def.id);
  const P = HOLLOW_PAL;
  const as = makeAssembler();

  // Cracked ring of 10 dark floating basalt & frost-tipped shards (~38 u diameter)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + (rand() - 0.5) * 0.22;
    const dist = 15.8 + (i % 2) * 2.4 + rand() * 1.4;
    const py = Math.sin(i * 1.7) * 4.2;
    addChamferBox(as, 'stone', 3.4 + rand() * 2.2, 5.2 + rand() * 3.8, 2.4 + rand() * 1.4, i % 3 === 0 ? P.slate : P.basalt, {
      x: Math.cos(a) * dist,
      y: py,
      z: Math.sin(a) * dist,
      rx: (rand() - 0.5) * 0.8,
      ry: -a + (rand() - 0.5) * 0.4,
      rz: (rand() - 0.5) * 0.8,
    });
    if (i % 2 === 0) {
      as.add('frost', tet(1.4 + rand() * 0.6), P.frostDeep, {
        x: Math.cos(a) * (dist - 1.4),
        y: py + 1.8,
        z: Math.sin(a) * (dist - 1.4),
        rx: rand() * TAU,
        ry: rand() * TAU,
      });
    }
  }
  // Inner dark faceted void-stone core
  as.add('stone', ico(3.6, 0), P.basalt, {});

  const root = makeRoot(def, 'anomaly', 'hollow-anomaly');
  const ringGroup = new THREE.Group();
  tagPiece(ringGroup, def, 'anomaly');
  const geos = as.build();
  const sm = hullMat(h, { roughness: 0.86, metalness: 0.14 });
  const fm = hullMat(h, { roughness: 0.34, metalness: 0.1 });
  attachMerged(ringGroup, def, 'anomaly', geos, h, { stone: sm, frost: fm });
  root.add(ringGroup);
  h.addSpin(ringGroup, 'y', 0.055);

  const halo = makeHalo(h, def, 'anomaly', industrialGlow().violet, 21, new THREE.Vector3(0, 0, 0));
  halo.mat.color.setHex(P.violetDeep);
  halo.mat.opacity = 0.52;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', EMPTY, [
    { mat: sm, base: sm.color.clone() },
    { mat: fm, base: fm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  h.addGhost(halo.mat, 0.54, d, 0.62, rand() * TAU);

  const field = makeAnomalyField(h, def, 'anomaly', {
    coreColor: 0x3b2a66,
    rimColor: P.violet,
    radius: 9.6,
    opacity: 0.64,
    speed: 0.72,
    dimRef: d,
  });
  root.add(field.object);
  return root;
}

// ===========================================================================
// 6. INDEPENDENT — utilitarian frontier steel/ochre/gray, rugged spacer gear
// ===========================================================================

function independentWreck(def, h) {
  const rand = poiRand(def.id);
  const P = INDEPENDENT_PAL;
  const as = makeAssembler();

  // Split cargo spine (two broken horizontal girder truss halves, ~48 u span)
  addTrussTower(as, 'trim', 21, 3.8, 3.4, 6, P.gunmetal, { x: -2.0, y: 0.6, z: 0, rz: Math.PI * 0.5 + 0.12 });
  addTrussTower(as, 'trim', 18, 3.6, 3.0, 5, P.steel, { x: 3.2, y: -1.0, z: 0.8, rz: -Math.PI * 0.5 - 0.18 });

  // Kitbashed fore cargo bay & bolted patch plates
  addChamferBox(as, 'hull', 12.5, 5.2, 7.6, P.steel, { x: -12.8, y: 2.2, z: 0, rz: 0.12 });
  addChamferBox(as, 'hull', 5.8, 0.45, 4.4, P.ochre, { x: -11.4, y: 4.9, z: 0.8, rz: 0.12 });
  addChamferBox(as, 'hull', 4.6, 0.45, 3.8, P.cream, { x: -15.6, y: 4.6, z: -1.4, rx: 0.18, rz: 0.25 });

  // 4 exposed cylindrical fuel pods (strapped & partially ruptured)
  const podPos = [
    { x: -12.5, y: -1.6, z: 5.2, rz: Math.PI * 0.5 + 0.12, hex: P.ochre },
    { x: -12.5, y: -1.6, z: -5.2, rz: Math.PI * 0.5 + 0.12, hex: P.cream },
    { x: 9.8, y: -3.2, z: 4.6, rz: Math.PI * 0.5 - 0.35, hex: P.ochre },
    { x: 5.5, y: 4.8, z: -6.8, rx: 0.55, rz: 1.1, hex: P.steel },
  ];
  for (let i = 0; i < podPos.length; i++) {
    const p = podPos[i];
    as.add('hull', cyl(2.2, 2.2, 10.5, 10), p.hex, p);
    addRibbedRing(as, 'trim', 2.35, 0.22, 6, P.gunmetal, {
      x: p.x, y: p.y, z: p.z, rx: (p.rx ?? 0), rz: p.rz,
    });
  }

  // Torn stern drive block & oversized thruster bell
  addChamferBox(as, 'hull', 8.2, 5.4, 6.8, P.gunmetal, { x: 16.5, y: -3.2, z: 0.8, rz: -0.18 });
  as.add('hull', cone(4.2, 7.6, 12), P.gunmetal, { x: 23.2, y: -4.4, z: 0.8, rz: Math.PI * 0.5 - 0.18 });
  addRibbedRing(as, 'trim', 4.1, 0.36, 8, P.ochre, { x: 20.6, y: -3.9, z: 0.8, rz: Math.PI * 0.5 - 0.18 });

  // Salvage transponder amber node
  as.add('emit', sph(1.15, 8, 6), P.amber, { x: -17.5, y: 4.6, z: 2.2 });
  as.add('emit', octa(0.85), P.amberHot, { x: 14.2, y: -0.4, z: 3.9 });

  // Tumbling scrap debris cloud
  addDebrisCloud(as, 'hull', 18, [23, 10, 18], P.steel, P.ochre, rand);

  const root = makeRoot(def, 'wreck', 'independent-wreck');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.74, metalness: 0.24 });
  const tm = hullMat(h, { roughness: 0.6, metalness: 0.3 });
  const em = emitMat(h, { intensity: 1.18 });
  attachMerged(root, def, 'wreck', geos, h, { hull: hm, trim: tm, emit: em });

  const halo = makeHalo(h, def, 'wreck', industrialGlow().amber, 9.5, new THREE.Vector3(-17.5, 4.6, 2.2));
  halo.mat.color.setHex(P.amber);
  halo.mat.opacity = 0.52;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.18 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.18);
  h.addPulse(em, 1.18, d, 2.5, rand() * TAU);
  return root;
}

function independentBeacon(def, h) {
  const rand = poiRand(def.id);
  const P = INDEPENDENT_PAL;
  const as = makeAssembler();

  // Rugged bolted steel & ochre base cabin with 4 outrigger legs
  addChamferBox(as, 'hull', 9.2, 4.4, 9.2, P.steel, { y: 2.6 });
  addChamferBox(as, 'hull', 5.6, 2.8, 9.6, P.ochre, { y: 3.1 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    addStrut(as, 'trim', Math.cos(a) * 4.8, 3.8, Math.sin(a) * 4.8, Math.cos(a) * 8.6, 0.2, Math.sin(a) * 8.6, 0.42, P.gunmetal, 5);
  }

  // Sturdy bolted truss tower rising to y = 43
  addTrussTower(as, 'trim', 37.5, 6.0, 2.8, 7, P.steel, { y: 4.8 });
  addRibbedRing(as, 'hull', 4.6, 0.34, 8, P.ochre, { y: 22.5, ribHex: P.gunmetal });

  // Pair of flat utilitarian solar wing panels spanning ~26 u across
  for (const side of [-1, 1]) {
    addStrut(as, 'trim', side * 2.2, 22.5, 0, side * 13.5, 22.5, 0, 0.22, P.gunmetal, 5);
    addChamferBox(as, 'hull', 9.2, 0.24, 4.6, P.solar, { x: side * 8.6, y: 22.5, z: 0, rx: 0.32 });
    addChamferBox(as, 'trim', 9.5, 0.3, 0.35, P.cream, { x: side * 8.6, y: 22.5, z: 2.35, rx: 0.32 });
    addChamferBox(as, 'trim', 9.5, 0.3, 0.35, P.cream, { x: side * 8.6, y: 22.5, z: -2.35, rx: 0.32 });
  }

  // Dual parabolic dishes near upper mast
  addParabolicDish(as, 'hull', 5.4, 1.9, P.cream, {
    x: 2.4, y: 33.5, z: 1.8, rx: 0.72, ry: 0.4, hornHex: P.ochre,
  });
  addParabolicDish(as, 'hull', 3.5, 1.25, P.steel, {
    x: -2.2, y: 30.2, z: -1.6, rx: -0.68, ry: -0.5, hornHex: P.gunmetal,
  });

  // Caged warm-amber utility lamp at crown (~y = 44.5)
  const lampY = 44.2;
  addChamferBox(as, 'hull', 3.4, 1.6, 3.4, P.gunmetal, { y: 42.3 });
  addRibbedRing(as, 'trim', 2.1, 0.16, 6, P.ochre, { y: lampY, ribHex: P.gunmetal });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    addStrut(as, 'trim', Math.cos(a) * 1.9, 42.8, Math.sin(a) * 1.9, Math.cos(a) * 1.9, 45.8, Math.sin(a) * 1.9, 0.12, P.gunmetal, 4);
  }
  as.add('emit', sph(1.45, 10, 8), P.amberHot, { y: lampY });

  const root = makeRoot(def, 'beacon', 'independent-beacon');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.66, metalness: 0.24 });
  const tm = hullMat(h, { roughness: 0.54, metalness: 0.3 });
  const em = emitMat(h, { intensity: 1.32 });
  attachMerged(root, def, 'beacon', geos, h, { hull: hm, trim: tm, emit: em });

  const halo = makeHalo(h, def, 'beacon', industrialGlow().amber, 12, new THREE.Vector3(0, lampY, 0));
  halo.mat.color.setHex(P.amberHot);
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.32 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.32);
  h.addPulse(em, 1.32, d, 2.1, rand() * TAU);

  const beam = makeBeaconBeam(h, def, 'beacon', {
    color: P.amber,
    length: 26,
    radiusTop: 0.7,
    radiusBottom: 7.0,
    opacity: 0.34,
    sweepSpeed: 0.24,
    pos: [0, lampY, 0],
    tilt: 0.24,
    dimRef: d,
  });
  root.add(beam.object);
  return root;
}

function independentMonument(def, h) {
  const rand = poiRand(def.id);
  const P = INDEPENDENT_PAL;
  const as = makeAssembler();

  // Wide bolted girder plinth
  addChamferBox(as, 'hull', 15.5, 2.6, 15.5, P.gunmetal, { y: 1.3 });
  addChamferBox(as, 'hull', 11.2, 2.2, 11.2, P.steel, { y: 3.6, ry: 0.1 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    addStrut(as, 'trim', Math.cos(a) * 9.8, 0.8, Math.sin(a) * 9.8, Math.cos(a) * 4.4, 8.2, Math.sin(a) * 4.4, 0.45, P.ochre, 5);
  }

  // Hand-welded salvaged ship hull-plate stele (~36 u high)
  addCarvedMonolith(as, 'hull', 6.8, 33.5, 4.2, P.steel, P.gunmetal, { y: 4.5 });
  // Welded mismatched salvage patch plates riveted across the stele
  const patches = [
    { x: -1.8, y: 12.5, z: 2.2, w: 3.8, h: 4.8, hex: P.ochre, rz: 0.06 },
    { x: 1.5, y: 19.2, z: 2.05, w: 3.4, h: 5.4, hex: P.cream, rz: -0.05 },
    { x: -0.6, y: 27.0, z: 1.85, w: 4.2, h: 3.8, hex: P.ochre, rz: 0.04 },
    { x: 0.8, y: 15.5, z: -2.15, w: 4.6, h: 5.2, hex: P.cream, rz: 0.03 },
  ];
  for (let i = 0; i < patches.length; i++) {
    const pt = patches[i];
    addChamferBox(as, 'hull', pt.w, pt.h, 0.48, pt.hex, { x: pt.x, y: pt.y, z: pt.z, rz: pt.rz });
  }

  // Welded cross-spar tribute mast rising to ~43 u
  addStrut(as, 'trim', 0, 36.5, 0, 0, 43.2, 0, 0.28, P.gunmetal, 6);
  addStrut(as, 'trim', -4.8, 40.4, 0, 4.8, 40.4, 0, 0.22, P.ochre, 5);

  // Steady warm-amber remembrance lamp in protective hood
  addChamferBox(as, 'trim', 3.2, 1.1, 2.8, P.gunmetal, { x: 0, y: 24.4, z: 2.5 });
  as.add('emit', sph(1.15, 10, 8), P.amberHot, { x: 0, y: 23.0, z: 2.55 });

  // Ring of 6 angled tribute marker struts & scrap plaques around plinth
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.2;
    const r = 11.8 + (i % 2) * 1.4;
    const mx = Math.cos(a) * r;
    const mz = Math.sin(a) * r;
    addStrut(as, 'trim', mx, 0, mz, mx * 0.92, 6.2 + (i % 3) * 1.4, mz * 0.92, 0.26, P.steel, 5);
    addChamferBox(as, 'hull', 2.2, 1.6, 0.32, i % 2 ? P.ochre : P.cream, {
      x: mx * 0.94, y: 4.8 + (i % 3) * 1.1, z: mz * 0.94, ry: -a + Math.PI * 0.5,
    });
  }

  const root = makeRoot(def, 'monument', 'independent-monument');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.72, metalness: 0.24 });
  const tm = hullMat(h, { roughness: 0.58, metalness: 0.3 });
  const em = emitMat(h, { intensity: 1.2 });
  attachMerged(root, def, 'monument', geos, h, { hull: hm, trim: tm, emit: em });

  const halo = makeHalo(h, def, 'monument', industrialGlow().amber, 10, new THREE.Vector3(0, 23.0, 2.55));
  halo.mat.color.setHex(P.amber);
  halo.mat.opacity = 0.58;
  root.add(halo.sprite);

  const d = h.registerDimmable(def.id, 'visited', [{ mat: em, base: 1.2 }], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.2);
  h.addPulse(em, 1.2, d, 0.75, rand() * TAU);
  return root;
}

function independentAnomaly(def, h) {
  const rand = poiRand(def.id);
  const P = INDEPENDENT_PAL;
  const as = makeAssembler();

  // Improvised triangular frontier warning buoy frame (~36 u across)
  const triR = 18.0;
  const verts = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU - Math.PI * 0.5;
    verts.push([Math.cos(a) * triR, 0, Math.sin(a) * triR]);
  }
  for (let i = 0; i < 3; i++) {
    const p0 = verts[i];
    const p1 = verts[(i + 1) % 3];
    // Twin parallel truss rails forming each side of the triangular buoy
    addStrut(as, 'trim', p0[0], 0.9, p0[2], p1[0], 0.9, p1[2], 0.32, P.steel, 5);
    addStrut(as, 'trim', p0[0], -0.9, p0[2], p1[0], -0.9, p1[2], 0.32, P.gunmetal, 5);
    // Cross-braces along each boom
    for (let b = 1; b <= 5; b++) {
      const t = b / 6;
      const bx = p0[0] + (p1[0] - p0[0]) * t;
      const bz = p0[2] + (p1[2] - p0[2]) * t;
      addStrut(as, 'trim', bx, -0.9, bz, bx, 0.9, bz, 0.16, P.ochre, 4);
    }

    // Corner warning buoy pod + amber strobe + inward tether cable
    addChamferBox(as, 'hull', 3.4, 4.2, 3.4, P.ochre, { x: p0[0], y: 0, z: p0[2], ry: (i / 3) * TAU });
    addChamferBox(as, 'hull', 2.6, 1.2, 2.6, P.cream, { x: p0[0], y: 2.5, z: p0[2] });
    as.add('emit', sph(0.95, 8, 6), P.amber, { x: p0[0], y: 3.6, z: p0[2] });
    // Inward tether cable toward the anomaly orb
    addStrut(as, 'trim', p0[0] * 0.92, 0, p0[2] * 0.92, p0[0] * 0.44, 0, p0[2] * 0.44, 0.12, P.gunmetal, 4);
  }

  const root = makeRoot(def, 'anomaly', 'independent-anomaly');
  const buoyGroup = new THREE.Group();
  tagPiece(buoyGroup, def, 'anomaly');
  const geos = as.build();
  const hm = hullMat(h, { roughness: 0.68, metalness: 0.24 });
  const tm = hullMat(h, { roughness: 0.56, metalness: 0.3 });
  const em = emitMat(h, { intensity: 1.35 });
  attachMerged(buoyGroup, def, 'anomaly', geos, h, { hull: hm, trim: tm, emit: em });
  buoyGroup.rotation.set(0.24, rand() * TAU, -0.18);
  root.add(buoyGroup);
  h.addSpin(buoyGroup, 'y', 0.085);

  // Inner crystalline shimmer core
  const coreMat = makeCrystalMat(h, {
    color: P.cyan,
    rimColor: 0xe6f8ff,
    intensity: 1.3,
    opacity: 0.88,
  });
  const coreMesh = new THREE.Mesh(h.ownGeo(makeCrystalGeo(2.8, 7.6, 0.55)), coreMat);
  tagPiece(coreMesh, def, 'anomaly');
  root.add(coreMesh);
  h.addSpin(coreMesh, 'y', -0.22);

  const halo = makeHalo(h, def, 'anomaly', industrialGlow().cool, 16, new THREE.Vector3(0, 0, 0));
  halo.mat.color.setHex(P.cyan);
  halo.mat.opacity = 0.54;
  root.add(halo.sprite);

  const coreEmBase = 1.3 * 0.45;
  const d = h.registerDimmable(def.id, 'visited', [
    { mat: em, base: 1.35 },
    { mat: coreMat, base: coreEmBase },
  ], [
    { mat: hm, base: hm.color.clone() },
    { mat: tm, base: tm.color.clone() },
    { mat: coreMat, base: coreMat.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, em, 1.35);
  bindEmitDim(d, coreMat, coreEmBase);
  h.addPulse(em, 1.35, d, 2.4, rand() * TAU);
  h.addPulse(coreMat, coreEmBase, d, 1.25, rand() * TAU);

  const field = makeAnomalyField(h, def, 'anomaly', {
    coreColor: P.cyan,
    rimColor: 0xb8ecff,
    radius: 7.8,
    opacity: 0.58,
    speed: 1.0,
    dimRef: d,
  });
  root.add(field.object);
  return root;
}

// ===========================================================================
// Dispatcher: 6 Rim, Exotic & Frontier factions × 4 kinds = 24 unique builders
// ===========================================================================

const RIM_BUILDERS = Object.freeze({
  assembly: Object.freeze({
    wreck: assemblyWreck,
    beacon: assemblyBeacon,
    monument: assemblyMonument,
    anomaly: assemblyAnomaly,
  }),
  congregation: Object.freeze({
    wreck: congregationWreck,
    beacon: congregationBeacon,
    monument: congregationMonument,
    anomaly: congregationAnomaly,
  }),
  beautiful: Object.freeze({
    wreck: beautifulWreck,
    beacon: beautifulBeacon,
    monument: beautifulMonument,
    anomaly: beautifulAnomaly,
  }),
  unknowables: Object.freeze({
    wreck: unknowablesWreck,
    beacon: unknowablesBeacon,
    monument: unknowablesMonument,
    anomaly: unknowablesAnomaly,
  }),
  hollow: Object.freeze({
    wreck: hollowWreck,
    beacon: hollowBeacon,
    monument: hollowMonument,
    anomaly: hollowAnomaly,
  }),
  independent: Object.freeze({
    wreck: independentWreck,
    beacon: independentBeacon,
    monument: independentMonument,
    anomaly: independentAnomaly,
  }),
});

/**
 * Build a faction-specific procedural landmark for Rim, Exotic & Frontier factions.
 * Returns `null` for unsupported faction or kind.
 */
export function buildRimFactionLandmark(faction, kind, def, h) {
  if (!Object.hasOwn(RIM_BUILDERS, faction)) return null;
  const byKind = RIM_BUILDERS[faction];
  if (!Object.hasOwn(byKind, kind)) return null;
  return byKind[kind](def, h);
}

// ===========================================================================
// Upgraded Clue Mote (compact ~4–6 u envelope, list: 'found')
// ===========================================================================

/**
 * Upgraded Clue Mote: multi-faceted Fresnel crystalline artifact core shard
 * surrounded by 3–4 tiny slowly orbiting relic micro-shards, a delicate Fresnel
 * inner aura, and a soft cool halo. Preserves `list: 'found'` discovery dimming,
 * zero-allocation ticking, and `reducedMotion` freeze.
 */
export function buildUpgradedClue(def, h) {
  const rand = poiRand(def.id);
  const root = makeRoot(def, 'clue', 'upgraded-clue-mote');

  // Multi-faceted crystalline artifact core shard (~2.5 u tall)
  const coreMat = makeCrystalMat(h, {
    color: 0x8ad0ff,
    rimColor: 0xeaf6ff,
    intensity: 1.35,
    roughness: 0.12,
    metalness: 0.16,
    opacity: 0.92,
  });
  const coreGeo = h.ownGeo(makeCrystalGeo(0.78, 2.55, 0.58));
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.rotation.set(0.18, rand() * TAU, -0.14);
  tagPiece(coreMesh, def, 'clue');
  root.add(coreMesh);
  h.addSpin(coreMesh, 'y', 0.34);

  // Soft cool halo (~4.8 u envelope)
  const halo = makeHalo(h, def, 'clue', industrialGlow().cool, 4.8, new THREE.Vector3(0, 0, 0));
  halo.mat.opacity = 0.46;
  root.add(halo.sprite);

  // New decorative orbiting micro-shards & Fresnel aura construct inside
  // withoutGlobalRandom so upgrading clue visuals never perturbs boot RNG.
  let shardMat = null;
  withoutGlobalRandom(() => {
    const shardCount = 3 + (rand() > 0.45 ? 1 : 0);
    const shardAs = makeAssembler();
    for (let i = 0; i < shardCount; i++) {
      const a = (i / shardCount) * TAU + rand() * 0.4;
      const r = 1.85 + rand() * 0.42;
      const sy = (i % 2 === 0 ? 1 : -1) * (0.35 + rand() * 0.45);
      const geo = i % 2 === 0 ? makeCrystalGeo(0.24, 0.82, 0.6) : octa(0.28);
      shardAs.add('shards', geo, i % 2 === 0 ? 0xb8e4ff : 0xd8c8ff, {
        x: Math.cos(a) * r,
        y: sy,
        z: Math.sin(a) * r,
        rx: 0.4 + i * 0.5,
        ry: a,
        rz: 0.3 * (i % 2 ? 1 : -1),
      });
    }
    const shardGeos = shardAs.build();
    shardMat = emitMat(h, { intensity: 1.1, opacity: 0.9, transparent: true });
    const orbitPivot = new THREE.Group();
    orbitPivot.rotation.set(0.28, rand() * TAU, -0.22);
    tagPiece(orbitPivot, def, 'clue');
    const shardMesh = new THREE.Mesh(h.ownGeo(shardGeos.shards), shardMat);
    tagPiece(shardMesh, def, 'clue');
    orbitPivot.add(shardMesh);
    root.add(orbitPivot);
    h.addSpin(orbitPivot, 'y', -0.42);
  });

  const coreEmBase = 1.35 * 0.45;
  const d = h.registerDimmable(def.id, 'found', [
    { mat: coreMat, base: coreEmBase },
    { mat: shardMat, base: 1.1 },
  ], [
    { mat: coreMat, base: coreMat.color.clone() },
    { mat: halo.mat, base: halo.mat.color.clone() },
  ]);
  bindEmitDim(d, coreMat, coreEmBase);
  bindEmitDim(d, shardMat, 1.1);
  h.addPulse(coreMat, coreEmBase, d, 1.35, rand() * TAU);
  h.addPulse(shardMat, 1.1, d, 1.65, rand() * TAU);

  // Delicate Fresnel inner aura (radius 1.55 u -> ~3.1 u diameter)
  withoutGlobalRandom(() => {
    const aura = makeAnomalyField(h, def, 'clue', {
      coreColor: 0x7ac8ff,
      rimColor: 0xdcf4ff,
      radius: 1.55,
      opacity: 0.36,
      speed: 0.85,
      dimRef: d,
    });
    root.add(aura.object);
  });
  return root;
}
