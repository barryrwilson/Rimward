import * as THREE from 'three';
import {
  TAU, EMPTY, poiRand, tagPiece, makeAssembler, hullMat, emitMat,
  factionPalette, makeHalo, attachMerged, industrialGlow, glowTextures,
  addChamferBox, addRibbedRing, addTrussTower, addParabolicDish,
  addCarvedMonolith, addDebrisCloud, makeBeaconBeam, makeAnomalyField,
  makeCrystalMat,
} from './kit.js';

/**
 * Core & Industrial faction procedural landmark kits (Issue #437).
 *
 * 6 factions x 4 kinds (wreck, beacon, monument, anomaly) = 24 genuinely
 * distinct monumental navigation landmarks (~36-62 u silhouettes), merged per
 * material channel via makeAssembler() to stay <= 5 draw calls each.
 *
 * Contracts:
 *   - ZERO module-level `new THREE.*` allocations (0 Math.random() on import).
 *   - Every Object3D tagged via tagPiece(obj, def, kind).
 *   - Every landmark registered in h.registerDimmable(def.id, 'visited', ...)
 *     with immediate emissive/shader dimming via dimRef / onDim.
 *   - All motion uses h.addSpin / makeBeaconBeam / makeAnomalyField / h.addPulse
 *     so animation freezes cleanly under reducedMotion.
 */

export const CORE_FACTIONS = Object.freeze([
  'freehold',
  'veridian',
  'ferrous',
  'redledger',
  'gilded',
  'lamplighter',
]);

// ---------------------------------------------------------------------------
// Geometry & Assembly Micro-Helpers (build-time only; zero module allocations)
// ---------------------------------------------------------------------------

function cyl(rt, rb, h, seg = 8) { return new THREE.CylinderGeometry(rt, rb, h, seg); }
function sph(r, w = 10, hs = 8) { return new THREE.SphereGeometry(r, w, hs); }
function cone(r, h, seg = 8) { return new THREE.ConeGeometry(r, h, seg); }
function octa(r) { return new THREE.OctahedronGeometry(r, 0); }
function torus(r, t, rs = 6, ts = 18, arc = TAU) {
  return new THREE.TorusGeometry(r, t, rs, ts, arc);
}

function addStrut(as, ch, ax, ay, az, bx, by, bz, radius, hex, segs = 5) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 1e-4)) return;
  const geo = new THREE.CylinderGeometry(radius, radius, len, segs);
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5),
    q,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(m);
  as.add(ch, geo, hex);
}

function makeSpinningMesh(as, channel, h, def, kind, mat, { pos = null, rot = null, axis = 'y', speed = 0.2 } = {}) {
  const geos = as.build();
  const raw = geos[channel];
  if (!raw) return null;
  const mesh = new THREE.Mesh(h.ownGeo(raw), mat);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  tagPiece(mesh, def, kind);
  if (speed) h.addSpin(mesh, axis, speed);
  return mesh;
}

/**
 * Shared finalizer for assembled landmarks: creates only used channel materials,
 * attaches merged meshes, wires optional halo/spin/beam/anomaly/crystal FX, and
 * binds full discovery dimming (hull/trim/stone/halo colors, emissive intensity,
 * and shader uDim uniforms).
 */
function finishLandmark(def, kind, h, as, pal, opts = {}) {
  const {
    hullRough = Math.max(pal.roughness, 0.62),
    hullMetal = pal.metalness,
    trimRough = Math.max(pal.roughness - 0.14, 0.34),
    trimMetal = Math.min(pal.metalness + 0.05, 0.35),
    stoneRough = 0.88,
    stoneMetal = 0.10,
    emitHex = pal.glow,
    emitIntensity = 1.15,
    emitTransparent = false,
    emitOpacity = 1,
    pulseSpeed = 1.6,
    pulsePhase = 0,
    halo = null,
    extras = null,
    extraMats = null,
    extraEmitMats = null,
    beam = null,
    anomaly = null,
  } = opts;

  const geos = as.build();
  const root = new THREE.Group();
  tagPiece(root, def, kind);

  const mats = {};
  const colors = [];
  const emitRefs = [];

  if (geos.hull) {
    mats.hull = hullMat(h, { roughness: hullRough, metalness: hullMetal });
    colors.push({ mat: mats.hull, base: mats.hull.color.clone() });
  }
  if (geos.trim) {
    mats.trim = hullMat(h, { roughness: trimRough, metalness: trimMetal });
    colors.push({ mat: mats.trim, base: mats.trim.color.clone() });
  }
  if (geos.stone) {
    mats.stone = hullMat(h, { roughness: stoneRough, metalness: stoneMetal });
    colors.push({ mat: mats.stone, base: mats.stone.color.clone() });
  }
  if (geos.emit) {
    mats.emit = emitMat(h, {
      intensity: emitIntensity,
      transparent: emitTransparent,
      opacity: emitOpacity,
    });
    mats.emit.emissive.setHex(emitHex);
    emitRefs.push({ mat: mats.emit, base: emitIntensity });
  }

  attachMerged(root, def, kind, geos, h, mats);

  if (extras) {
    for (let i = 0; i < extras.length; i++) {
      if (extras[i]) root.add(extras[i]);
    }
  }
  if (extraMats) {
    for (let i = 0; i < extraMats.length; i++) {
      const m = extraMats[i];
      if (m) colors.push({ mat: m, base: m.color.clone() });
    }
  }
  if (extraEmitMats) {
    for (let i = 0; i < extraEmitMats.length; i++) {
      const entry = extraEmitMats[i];
      if (entry?.mat) emitRefs.push(entry);
    }
  }

  let haloObj = null;
  if (halo) {
    const tex = halo.tex ?? industrialGlow().amber;
    const pos = halo.pos ? new THREE.Vector3(halo.pos[0], halo.pos[1], halo.pos[2]) : null;
    haloObj = makeHalo(h, def, kind, tex, halo.scale ?? 10, pos);
    if (halo.color != null) haloObj.mat.color.setHex(halo.color);
    if (halo.opacity != null) haloObj.mat.opacity = halo.opacity;
    root.add(haloObj.sprite);
    colors.push({ mat: haloObj.mat, base: haloObj.mat.color.clone() });
  }

  const d = h.registerDimmable(def.id, 'visited', emitRefs.length ? emitRefs : EMPTY, colors);

  if (emitRefs.length) {
    d.onDim.push((_disc, dim) => {
      for (let i = 0; i < emitRefs.length; i++) {
        emitRefs[i].mat.emissiveIntensity = emitRefs[i].base * dim;
      }
    });
    for (let i = 0; i < emitRefs.length; i++) {
      const entry = emitRefs[i];
      h.addPulse(entry.mat, entry.base, d, entry.speed ?? pulseSpeed, entry.phase ?? (pulsePhase + i * 0.9));
    }
  }

  if (beam) {
    const b = makeBeaconBeam(h, def, kind, { ...beam, dimRef: d });
    if (beam.startYaw) {
      b.pivot.rotation.y = beam.startYaw;
      // Keep spin base aligned with deterministic initial azimuth
      const spins = h.session.spins;
      if (spins.length && spins[spins.length - 1].obj === b.pivot) {
        spins[spins.length - 1].base = beam.startYaw;
      }
    }
    root.add(b.object);
  }

  if (anomaly) {
    const a = makeAnomalyField(h, def, kind, { ...anomaly, dimRef: d });
    root.add(a.object);
  }

  return root;
}

// ===========================================================================
// 1. FREEHOLD — Warm weathered browns, cream, faded blue, barn red, amber glow
// ===========================================================================

function freeholdWreck(def, h) {
  const pal = factionPalette('freehold');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const barnRed = 0x9a4436;
  const cream = 0xd8c9a8;
  const fadedBlue = 0x5b7a94;
  const brown = 0x80674f;
  const darkBrown = 0x5a4a39;
  const patchPalette = [barnRed, cream, fadedBlue, pal.weather(brown, 1)];

  const bend = (rand() - 0.5) * 0.24;
  const roll = (rand() - 0.5) * 0.22;

  // Fractured central spine: forward & aft mismatched hull halves (~48 u total)
  addChamferBox(as, 'hull', 22.5, 6.2, 8.8, brown, {
    x: -11.5, y: 0.5, z: 0, rz: 0.10 + bend, rx: roll,
  });
  addChamferBox(as, 'hull', 19.5, 5.4, 8.0, darkBrown, {
    x: 11.8, y: -1.1, z: 0.8, rz: -0.18 - bend * 0.8, rx: -roll * 0.7, ry: 0.14,
  });
  // Prow bulkhead & stern engine collar
  addChamferBox(as, 'hull', 5.2, 4.4, 6.4, fadedBlue, {
    x: -23.8, y: 1.8, z: -0.2, rz: 0.18 + bend, rx: roll,
  });
  addRibbedRing(as, 'trim', 3.4, 0.34, 8, pal.hullDark, {
    x: 21.8, y: -2.9, z: 2.1, rz: Math.PI * 0.5 - 0.18,
  });

  // Exposed spine girders bridging the central fracture gap
  for (let i = 0; i < 4; i++) {
    const sy = -1.6 + (i % 2) * 3.1;
    const sz = -2.2 + ((i >> 1) & 1) * 4.4;
    addStrut(as, 'trim', -3.2, sy + 0.4, sz, 4.2, sy - 0.7, sz + 0.4, 0.32, pal.weather(cream, i % 3), 5);
  }

  // Mismatched riveted hull patch plates in barn red, cream & faded blue
  for (let i = 0; i < 10; i++) {
    const fwd = i < 5;
    const px = fwd ? (-20 + i * 4.1) : (4.5 + (i - 5) * 3.4);
    const side = i % 2 === 0 ? 1 : -1;
    const col = patchPalette[(i + ((rand() * 4) | 0)) % patchPalette.length];
    addChamferBox(as, 'hull', 3.6 + rand() * 1.6, 2.2 + rand() * 1.1, 0.55, col, {
      x: px,
      y: (fwd ? 0.6 : -1.0) + (rand() - 0.5) * 2.2,
      z: side * (fwd ? 4.45 : 4.15) + (fwd ? 0 : 0.7),
      rz: fwd ? (0.10 + bend) : (-0.18 - bend * 0.8),
      ry: (rand() - 0.5) * 0.12,
    });
  }

  // Shattered greenhouse arch ribs arching over forward farm bay
  for (let i = 0; i < 6; i++) {
    const gx = -18.5 + i * 3.2;
    const snapped = i === 3 || i === 5;
    const arc = snapped ? Math.PI * (0.58 + rand() * 0.22) : Math.PI;
    as.add('trim', torus(5.4, 0.26, 6, 16, arc), i % 2 === 0 ? cream : fadedBlue, {
      x: gx, y: 2.2 + (snapped ? 0.6 : 0), z: 0,
      ry: Math.PI * 0.5 + (snapped ? 0.22 : 0),
      rz: snapped ? 0.35 : 0.08 + bend,
    });
  }
  // Greenhouse ridge purlin (broken)
  addStrut(as, 'trim', -19.0, 7.6, 0, -8.8, 7.8, 0.2, 0.22, barnRed, 5);

  // Ruptured cylindrical grain silo bolted beside aft hull
  const siloX = 6.2;
  const siloY = 2.6;
  const siloZ = -6.8;
  as.add('hull', cyl(4.2, 4.4, 11.5, 12), cream, {
    x: siloX, y: siloY, z: siloZ, rx: 0.42, rz: -0.28 + bend,
  });
  addRibbedRing(as, 'trim', 4.5, 0.34, 8, barnRed, {
    x: siloX - 1.2, y: siloY + 3.6, z: siloZ + 1.5, rx: 0.42, rz: -0.28 + bend,
  });
  addChamferBox(as, 'hull', 4.4, 0.42, 3.6, pal.weather(cream, 2), {
    x: siloX + 2.4, y: siloY + 5.1, z: siloZ - 2.1, rx: 0.9, ry: 0.5, rz: -0.7,
  });

  // Broken tether struts & sheared docking truss boom
  addTrussTower(as, 'trim', 13.5, 2.2, 1.3, 4, pal.weather(brown, 2), {
    x: -7.5, y: -3.2, z: 4.5, rx: 1.15, rz: -0.45,
  });
  addStrut(as, 'trim', -14, -2.5, -4.2, -19.5, -8.2, -7.8, 0.18, pal.hullDark, 4);
  addStrut(as, 'trim', 14, -3.5, 4.6, 21.0, -7.8, 8.2, 0.18, pal.hullDark, 4);

  // Trailing debris cloud
  addDebrisCloud(as, 'hull', 18, [16, 6.5, 11], darkBrown, barnRed, rand, {
    x: 13.5, y: -2.2, z: -1.0,
  });

  // Faint flickering warm cabin embers & portholes
  for (let i = 0; i < 5; i++) {
    addChamferBox(as, 'emit', 1.3, 0.65, 0.28, pal.glow, {
      x: -16.5 + i * 3.1, y: 1.4, z: 4.55, rz: 0.10 + bend,
    });
  }
  as.add('emit', sph(1.35, 8, 6), 0xff9a3c, { x: 1.2, y: -0.3, z: 0.4 });

  return finishLandmark(def, 'wreck', h, as, pal, {
    hullRough: 0.80,
    trimRough: 0.62,
    emitHex: 0xffa848,
    emitIntensity: 0.85,
    pulseSpeed: 1.15,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 12,
      pos: [0.8, 0.2, 0.4],
      opacity: 0.46,
    },
  });
}

function freeholdBeacon(def, h) {
  const pal = factionPalette('freehold');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const barnRed = 0x9a4436;
  const cream = 0xd8c9a8;
  const fadedBlue = 0x5b7a94;
  const brown = 0x80674f;
  const darkBrown = 0x5a4a39;

  const towerH = 30 + rand() * 3.5;
  const dishAz = rand() * TAU;
  const sweepSpeed = 0.24 * (rand() > 0.5 ? 1 : -1);

  // Heavy octagonal ballast base
  as.add('hull', cyl(7.2, 8.6, 3.6, 8), darkBrown, { y: 1.8 });
  as.add('hull', cyl(5.6, 6.8, 4.2, 8), brown, { y: 5.5 });
  addRibbedRing(as, 'trim', 6.4, 0.36, 8, barnRed, { y: 7.4 });

  // Mismatched patch panels around octagonal ballast base
  const patches = [barnRed, cream, fadedBlue, pal.weather(brown, 1)];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    addChamferBox(as, 'hull', 3.4, 2.8, 0.52, patches[(i + ((rand() * 4) | 0)) % 4], {
      x: Math.cos(a) * 6.3, y: 5.4, z: Math.sin(a) * 6.3, ry: -a + Math.PI * 0.5,
    });
  }

  // Open diagonal-braced truss mast rising from ballast base
  const mastBaseY = 7.4;
  addTrussTower(as, 'trim', towerH, 5.4, 2.9, 6, pal.weather(brown, 1), {
    y: mastBaseY, chordRadius: 0.26,
  });

  // Four outboard ballast piers + long diagonal guy-struts bracing the mast
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    const px = Math.cos(a) * 10.2;
    const pz = Math.sin(a) * 10.2;
    addChamferBox(as, 'hull', 2.8, 3.0, 2.8, darkBrown, { x: px, y: 1.5, z: pz, ry: a });
    addStrut(as, 'trim', px, 2.8, pz, Math.cos(a) * 2.1, mastBaseY + towerH * 0.68, Math.sin(a) * 2.1, 0.18, cream, 5);
  }

  // Mid-tower service gallery & porch deck
  const midY = mastBaseY + towerH * 0.54;
  addRibbedRing(as, 'trim', 4.4, 0.32, 8, fadedBlue, { y: midY });
  addChamferBox(as, 'hull', 5.2, 0.7, 5.2, brown, { y: midY - 0.35 });

  // Twin parabolic dishes on opposing outrigger brackets
  for (let k = 0; k < 2; k++) {
    const az = dishAz + k * Math.PI + (k === 1 ? 0.35 : 0);
    const dy = mastBaseY + towerH * (k === 0 ? 0.74 : 0.62);
    const ox = Math.cos(az) * 3.8;
    const oz = -Math.sin(az) * 3.8;
    addStrut(as, 'trim', 0, dy, 0, ox, dy, oz, 0.24, darkBrown, 5);
    addParabolicDish(as, 'hull', 3.4 - k * 0.45, 1.35, k === 0 ? cream : fadedBlue, {
      x: ox, y: dy, z: oz, rz: -(Math.PI * 0.5 - 0.22), ry: az, hornHex: barnRed,
    });
  }

  // Lantern deck & warm-amber porch-light core at summit
  const lampY = mastBaseY + towerH + 2.4;
  as.add('hull', cyl(3.4, 2.8, 1.8, 8), darkBrown, { y: mastBaseY + towerH + 0.4 });
  addRibbedRing(as, 'trim', 3.9, 0.28, 8, cream, { y: mastBaseY + towerH + 1.1 });
  as.add('emit', cyl(1.65, 1.65, 3.2, 10), pal.lamp, { y: lampY });
  // Lower porch marker lamps
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    as.add('emit', sph(0.52, 8, 6), pal.glow, {
      x: Math.cos(a) * 4.3, y: midY + 0.55, z: Math.sin(a) * 4.3,
    });
  }

  // Rotating warm-amber lantern cage assembly (1 merged spinning mesh)
  const cageAs = makeAssembler();
  addRibbedRing(cageAs, 'trim', 2.45, 0.20, 8, barnRed, { y: -1.6 });
  addRibbedRing(cageAs, 'trim', 2.45, 0.20, 8, barnRed, { y: 1.6 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    addChamferBox(cageAs, 'trim', 0.24, 3.4, 0.24, cream, {
      x: Math.cos(a) * 2.42, y: 0, z: Math.sin(a) * 2.42, ry: -a,
    });
  }
  // Peaked lighthouse roof & finial on the rotating cage
  cageAs.add('trim', cone(3.2, 3.2, 8), barnRed, { y: 3.3 });
  cageAs.add('trim', cyl(0.16, 0.26, 2.6, 6), cream, { y: 5.6 });
  const cageMat = hullMat(h, { roughness: 0.56, metalness: pal.metalness });
  const cageMesh = makeSpinningMesh(cageAs, 'trim', h, def, 'beacon', cageMat, {
    pos: [0, lampY, 0], rot: [0, dishAz, 0], axis: 'y', speed: sweepSpeed,
  });

  return finishLandmark(def, 'beacon', h, as, pal, {
    hullRough: 0.72,
    trimRough: 0.58,
    emitHex: 0xffc670,
    emitIntensity: 1.35,
    pulseSpeed: 1.8,
    pulsePhase: rand() * TAU,
    extras: [cageMesh],
    extraMats: [cageMat],
    beam: {
      color: 0xffca78,
      length: 25,
      radiusTop: 0.85,
      radiusBottom: 7.4,
      opacity: 0.36,
      sweepSpeed,
      pos: [0, lampY, 0],
      tilt: 0.24,
      startYaw: dishAz,
    },
  });
}

function freeholdMonument(def, h) {
  const pal = factionPalette('freehold');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const barnRed = 0x9a4436;
  const cream = 0xd8c9a8;
  const fadedBlue = 0x5b7a94;
  const stoneA = 0x6b5c4d;
  const stoneB = 0x4f4338;
  const bronze = 0xa87c4a;

  // Stepped ballast-stone foundation plinths
  addChamferBox(as, 'stone', 17.5, 2.6, 17.5, stoneB, { y: 1.3, bevel: 0.55 });
  addChamferBox(as, 'stone', 13.6, 2.4, 13.6, stoneA, { y: 3.6, ry: 0.08, bevel: 0.5 });

  // Tiered rough-chamfered boulders stacked as a frontier cairn (~35 u high)
  const tiers = [
    { w: 10.8, h: 6.4, d: 9.8, y: 7.8, col: stoneA },
    { w: 8.8, h: 6.2, d: 8.4, y: 13.8, col: stoneB },
    { w: 7.0, h: 6.0, d: 6.8, y: 19.6, col: stoneA },
    { w: 5.4, h: 5.6, d: 5.2, y: 25.1, col: pal.weather(stoneA, 1) },
    { w: 3.8, h: 4.8, d: 3.8, y: 30.0, col: stoneB },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    addChamferBox(as, 'stone', t.w, t.h, t.d, t.col, {
      x: (rand() - 0.5) * 0.85,
      y: t.y,
      z: (rand() - 0.5) * 0.85,
      ry: (rand() - 0.5) * 0.42 + i * 0.26,
      rz: (rand() - 0.5) * 0.07,
      bevel: Math.min(t.w, t.h) * 0.24,
    });
  }
  // Capstone boulder
  as.add('stone', octa(2.5), stoneA, { y: 33.8, sx: 1.15, sy: 0.9, sz: 1.05, ry: rand() * TAU });

  // Riveted bronze & settlement plaques around plinth and mid boulders
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const pCol = i % 2 === 0 ? bronze : (i === 1 ? barnRed : cream);
    addChamferBox(as, 'hull', 4.4, 2.2, 0.36, pCol, {
      x: Math.cos(a) * 7.0, y: 3.9, z: Math.sin(a) * 7.0, ry: -a + Math.PI * 0.5,
    });
    addChamferBox(as, 'hull', 3.0, 1.5, 0.3, i % 2 === 0 ? cream : fadedBlue, {
      x: Math.cos(a) * 4.7, y: 14.0, z: Math.sin(a) * 4.7, ry: -a + Math.PI * 0.5,
    });
  }

  // Arched weathered iron framing truss cradling the cairn (~43 u summit)
  addTrussTower(as, 'trim', 28, 3.0, 1.7, 5, pal.hullDark, { x: -7.8, y: 2.2, z: 0, rz: -0.14 });
  addTrussTower(as, 'trim', 28, 3.0, 1.7, 5, pal.hullDark, { x: 7.8, y: 2.2, z: 0, rz: 0.14 });
  as.add('trim', torus(7.6, 0.42, 6, 20, Math.PI), bronze, { y: 33.8 });
  as.add('trim', torus(8.3, 0.24, 6, 20, Math.PI), pal.hullDark, { y: 34.4 });
  // Cross tie struts and crown lantern hook
  addStrut(as, 'trim', -5.4, 28.5, 0, 5.4, 28.5, 0, 0.22, bronze, 5);
  addStrut(as, 'trim', 0, 42.2, 0, 0, 38.2, 0, 0.18, pal.hullDark, 5);

  // Warm memorial candle glow in cairn alcove & hanging belfry lantern
  as.add('emit', cyl(0.9, 1.0, 2.1, 8), pal.glow, { y: 37.6 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    as.add('emit', cyl(0.38, 0.44, 1.3, 6), 0xffb858, {
      x: Math.cos(a) * 5.8, y: 5.2, z: Math.sin(a) * 5.8,
    });
  }

  return finishLandmark(def, 'monument', h, as, pal, {
    stoneRough: 0.90,
    hullRough: 0.64,
    trimRough: 0.58,
    emitHex: 0xffb654,
    emitIntensity: 1.2,
    pulseSpeed: 1.25,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 13,
      pos: [0, 37.6, 0],
      opacity: 0.56,
    },
  });
}

function freeholdAnomaly(def, h) {
  const pal = factionPalette('freehold');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const barnRed = 0x9a4436;
  const cream = 0xd8c9a8;
  const fadedBlue = 0x5b7a94;
  const iron = 0x4c4238;

  const tiltX = (rand() - 0.5) * 0.32;
  const tiltZ = (rand() - 0.5) * 0.32;
  const spinSpeed = 0.08 * (rand() > 0.5 ? 1 : -1);

  // Floating weathered ring of iron survey stakes (merged spinning assembly, ~38 u diameter)
  const ringAs = makeAssembler();
  const stakes = 9;
  const ringR = 17.2;
  for (let i = 0; i < stakes; i++) {
    const a = (i / stakes) * TAU;
    const r = ringR + (rand() - 0.5) * 2.2;
    const py = (rand() - 0.5) * 4.5;
    const sx = Math.cos(a) * r;
    const sz = Math.sin(a) * r;
    // Weathered iron survey post
    addChamferBox(ringAs, 'hull', 0.85, 7.6 + rand() * 2.4, 0.85, i % 2 === 0 ? iron : pal.hullDark, {
      x: sx, y: py, z: sz, ry: -a, rz: (rand() - 0.5) * 0.25,
    });
    // Pennant / warning flag plate in barn red, cream, or faded blue
    const flagCol = i % 3 === 0 ? barnRed : (i % 3 === 1 ? cream : fadedBlue);
    addChamferBox(ringAs, 'hull', 2.4, 1.35, 0.22, flagCol, {
      x: sx + Math.cos(a) * 1.15, y: py + 2.4, z: sz + Math.sin(a) * 1.15, ry: -a,
    });
    // Broken tether cable arc between alternate stakes
    if (i % 2 === 0) {
      ringAs.add('hull', torus(ringR, 0.16, 5, 14, TAU / stakes * 0.85), pal.weather(cream, 2), {
        y: py * 0.3, rx: Math.PI * 0.5, rz: a,
      });
    }
  }
  addDebrisCloud(ringAs, 'hull', 12, [19, 6.5, 19], pal.hull, iron, rand);

  const ringMat = hullMat(h, { roughness: 0.76, metalness: pal.metalness });
  const ringMesh = makeSpinningMesh(ringAs, 'hull', h, def, 'anomaly', ringMat, {
    rot: [tiltX, rand() * TAU, tiltZ], axis: 'y', speed: spinSpeed,
  });

  // Warm solar marker nodes at cardinal points
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    as.add('emit', sph(0.75, 8, 6), pal.glow, {
      x: Math.cos(a) * 12.6, y: Math.sin(i * 1.4) * 3.0, z: Math.sin(a) * 12.6,
    });
  }

  return finishLandmark(def, 'anomaly', h, as, pal, {
    emitHex: 0xffc060,
    emitIntensity: 1.05,
    pulseSpeed: 1.0,
    pulsePhase: rand() * TAU,
    extras: [ringMesh],
    extraMats: [ringMat],
    halo: {
      tex: industrialGlow().amber,
      scale: 28,
      pos: [0, 0, 0],
      opacity: 0.44,
    },
    anomaly: {
      coreColor: 0xffaa44,
      rimColor: 0xffe4a0,
      radius: 10.6,
      opacity: 0.54,
      speed: 0.75,
    },
  });
}

// ===========================================================================
// 2. VERIDIAN — Graphite, pale alloy, crisp chamfered hex industrial, emerald
// ===========================================================================

function veridianWreck(def, h) {
  const pal = factionPalette('veridian');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const graphite = 0x2d3535;
  const darkSlate = 0x232d2d;
  const paleAlloy = 0x8a948c;
  const sage = 0x55625a;
  const emerald = 0x58c49a;

  const tilt = (rand() - 0.5) * 0.22;

  // Two canted chamfered octagonal/hexagonal hull halves split mid-ship (~54 u)
  as.add('hull', cyl(6.4, 6.8, 22.0, 6), graphite, {
    x: -14.2, y: 1.1, z: -0.4, rz: Math.PI * 0.5 + 0.10 + tilt, ry: 0.08,
  });
  as.add('hull', cyl(6.0, 6.6, 20.5, 6), darkSlate, {
    x: 13.8, y: -1.4, z: 1.2, rz: Math.PI * 0.5 - 0.16 - tilt, ry: -0.14,
  });
  // Chamfered prow assay bay & stern drive shroud
  addChamferBox(as, 'hull', 5.8, 7.6, 8.8, paleAlloy, {
    x: -25.2, y: 2.3, z: -0.5, rz: 0.10 + tilt,
  });
  addRibbedRing(as, 'trim', 5.2, 0.42, 6, paleAlloy, {
    x: 24.0, y: -2.8, z: 2.2, rz: Math.PI * 0.5 - 0.16,
  });

  // Exposed hexagonal structural girders spanning the mid-ship split
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const r = 4.6;
    const ay = 0.8 + Math.cos(a) * r;
    const az = -0.3 + Math.sin(a) * r;
    const snapped = i === 1 || i === 4;
    addStrut(
      as, 'trim', -4.2, ay, az,
      snapped ? 0.6 : 4.4, ay - (snapped ? 1.8 : 2.1), az + (snapped ? 1.6 : 1.3),
      0.34, paleAlloy, 6,
    );
  }

  // Cracked hexagonal ore silos flanking both hull halves
  const siloPos = [
    [-16.5, 0.6, 7.2, 0.12],
    [-11.0, 0.9, -7.2, -0.08],
    [11.5, -1.6, 7.6, -0.25],
    [16.2, -1.9, -6.2, 0.32],
  ];
  for (let i = 0; i < siloPos.length; i++) {
    const [sx, sy, sz, srz] = siloPos[i];
    as.add('hull', cyl(2.6, 2.8, 9.4, 6), i % 2 === 0 ? sage : paleAlloy, {
      x: sx, y: sy, z: sz, rz: Math.PI * 0.5 + srz,
    });
    addRibbedRing(as, 'trim', 2.95, 0.24, 6, graphite, {
      x: sx, y: sy, z: sz, rz: Math.PI * 0.5 + srz,
    });
  }

  // Snapped corporate sensor fins on dorsal & ventral ridges
  addChamferBox(as, 'trim', 7.2, 7.8, 0.72, paleAlloy, {
    x: -14.5, y: 8.2, z: -0.4, rz: 0.24 + tilt,
  });
  addChamferBox(as, 'trim', 5.8, 6.2, 0.68, sage, {
    x: 11.2, y: 5.8, z: 1.5, rz: -0.58, rx: 0.28,
  });
  addChamferBox(as, 'trim', 6.0, 5.2, 0.65, paleAlloy, {
    x: -10.2, y: -6.8, z: -0.2, rz: -0.18 + tilt,
  });

  // Debris cloud concentrated around the central hull fracture
  addDebrisCloud(as, 'hull', 18, [16, 7.5, 11], graphite, paleAlloy, rand, {
    x: 0, y: -0.8, z: 0.4,
  });

  // Flickering dead emerald telemetry strip along hull spine
  for (let i = 0; i < 6; i++) {
    const fwd = i < 3;
    const tx = fwd ? (-21 + i * 4.8) : (7.8 + (i - 3) * 4.5);
    addChamferBox(as, 'emit', 3.4, 0.48, 0.35, emerald, {
      x: tx, y: fwd ? 4.2 : 1.4, z: fwd ? 4.8 : 5.4, rz: fwd ? 0.10 + tilt : -0.16 - tilt,
    });
  }

  return finishLandmark(def, 'wreck', h, as, pal, {
    hullRough: 0.58,
    trimRough: 0.44,
    emitHex: emerald,
    emitIntensity: 0.9,
    pulseSpeed: 2.3,
    pulsePhase: rand() * TAU,
    halo: {
      tex: glowTextures().mint,
      scale: 13,
      pos: [0.5, 0.4, 0.6],
      color: 0x6ef0be,
      opacity: 0.42,
    },
  });
}

function veridianBeacon(def, h) {
  const pal = factionPalette('veridian');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const graphite = 0x2d3535;
  const darkSlate = 0x232d2d;
  const paleAlloy = 0x8a948c;
  const sage = 0x55625a;
  const emerald = 0x58c49a;

  const towerH = 38 + rand() * 3.5;
  const dishAz = rand() * TAU;
  const sweepSpeed = 0.30 * (rand() > 0.5 ? 1 : -1);

  // Terraced hexagonal pedestal
  as.add('hull', cyl(8.2, 9.4, 3.2, 6), darkSlate, { y: 1.6 });
  as.add('hull', cyl(6.4, 7.4, 3.4, 6), graphite, { y: 4.8 });
  as.add('trim', cyl(5.0, 5.8, 2.4, 6), paleAlloy, { y: 7.5 });
  addRibbedRing(as, 'trim', 6.8, 0.34, 6, sage, { y: 6.4 });

  // Clean modular hexagonal core shaft
  as.add('hull', cyl(2.6, 3.6, towerH, 6), graphite, { y: 8.5 + towerH * 0.5 });

  // Six crisp swept corporate sensor fins
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    addChamferBox(as, 'trim', 4.6, towerH * 0.62, 0.58, i % 2 === 0 ? paleAlloy : sage, {
      x: Math.cos(a) * 4.4, y: 10.5 + towerH * 0.31, z: Math.sin(a) * 4.4, ry: -a,
    });
  }

  // Modular hexagonal collar rings
  addRibbedRing(as, 'trim', 4.4, 0.32, 6, paleAlloy, { y: 8.5 + towerH * 0.32 });
  addRibbedRing(as, 'trim', 4.0, 0.30, 6, sage, { y: 8.5 + towerH * 0.66 });

  // Twin precision parabolic dishes on symmetrical booms
  const dishY = 8.5 + towerH * 0.72;
  for (let k = 0; k < 2; k++) {
    const az = dishAz + k * Math.PI;
    const ox = Math.cos(az) * 5.2;
    const oz = -Math.sin(az) * 5.2;
    addStrut(as, 'trim', 0, dishY, 0, ox, dishY, oz, 0.28, paleAlloy, 6);
    addParabolicDish(as, 'hull', 3.6, 1.4, paleAlloy, {
      x: ox, y: dishY, z: oz, rz: -(Math.PI * 0.5 - 0.18), ry: az, hornHex: emerald,
    });
  }

  // Emerald optical aperture chamber at crown
  const topY = 8.5 + towerH;
  addRibbedRing(as, 'trim', 3.8, 0.34, 6, paleAlloy, { y: topY - 1.2 });
  addRibbedRing(as, 'trim', 3.4, 0.32, 6, paleAlloy, { y: topY + 3.6 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    addChamferBox(as, 'hull', 0.48, 5.2, 0.72, darkSlate, {
      x: Math.cos(a) * 3.4, y: topY + 1.2, z: Math.sin(a) * 3.4, ry: -a,
    });
  }
  as.add('hull', cone(3.2, 3.8, 6), graphite, { y: topY + 5.6 });

  // Emerald core emitter + vertical telemetry strips
  const lampY = topY + 1.2;
  as.add('emit', cyl(1.85, 1.85, 3.8, 6), 0xd8fff0, { y: lampY });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 6;
    addChamferBox(as, 'emit', 0.35, towerH * 0.45, 0.35, emerald, {
      x: Math.cos(a) * 3.55, y: 12 + towerH * 0.28, z: Math.sin(a) * 3.55, ry: -a,
    });
  }

  return finishLandmark(def, 'beacon', h, as, pal, {
    hullRough: 0.48,
    trimRough: 0.38,
    emitHex: emerald,
    emitIntensity: 1.35,
    pulseSpeed: 2.1,
    pulsePhase: rand() * TAU,
    halo: {
      tex: glowTextures().mint,
      scale: 15,
      pos: [0, lampY, 0],
      color: 0x70f8c4,
      opacity: 0.65,
    },
    beam: {
      color: 0x58c49a,
      length: 26,
      radiusTop: 0.7,
      radiusBottom: 7.6,
      opacity: 0.38,
      sweepSpeed,
      pos: [0, lampY, 0],
      tilt: 0.22,
      startYaw: dishAz,
    },
  });
}

function veridianMonument(def, h) {
  const pal = factionPalette('veridian');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const graphite = 0x2d3535;
  const darkSlate = 0x232d2d;
  const paleAlloy = 0x8a948c;
  const sage = 0x55625a;
  const emerald = 0x58c49a;

  const spireH = 40 + rand() * 3.5;
  const azOff = rand() * TAU;

  // Crisp geometric hexagonal base plinth
  as.add('stone', cyl(9.6, 10.8, 2.8, 6), darkSlate, { y: 1.4 });
  as.add('stone', cyl(7.6, 8.6, 2.6, 6), graphite, { y: 4.0 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    addChamferBox(as, 'hull', 2.4, 3.8, 2.4, paleAlloy, {
      x: Math.cos(a) * 8.6, y: 2.4, z: Math.sin(a) * 8.6, ry: -a,
    });
  }

  // Sharp faceted basalt-and-alloy cornerstone monolith
  addCarvedMonolith(as, 'stone', 6.4, spireH, 6.4, graphite, paleAlloy, { y: 5.0 });

  // Flanking precision alloy corner blades
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    addChamferBox(as, 'hull', 1.4, spireH * 0.72, 2.6, i % 2 === 0 ? paleAlloy : sage, {
      x: Math.cos(a) * 4.4, y: 5.0 + spireH * 0.36, z: Math.sin(a) * 4.4, ry: -a,
    });
  }

  // Cantilevered assay calibration arms (3-fold corporate symmetry)
  for (let i = 0; i < 3; i++) {
    const a = azOff + (i / 3) * TAU;
    const armY = 23 + (i % 2) * 5.5;
    const tipX = Math.cos(a) * 10.6;
    const tipZ = Math.sin(a) * 10.6;
    addChamferBox(as, 'trim', 9.2, 0.9, 1.1, paleAlloy, {
      x: Math.cos(a) * 6.0, y: armY, z: Math.sin(a) * 6.0, ry: -a,
    });
    // Vertical sighting probe at arm tip
    addChamferBox(as, 'trim', 0.65, 5.4, 0.65, sage, { x: tipX, y: armY + 1.4, z: tipZ, ry: -a });
    as.add('emit', octa(0.75), emerald, { x: tipX, y: armY + 4.4, z: tipZ });
  }

  // Inlaid emerald charter bands wrapping the monolith
  for (let i = 0; i < 3; i++) {
    const by = 14 + i * 9.5;
    const bw = 6.2 - i * 0.85;
    addChamferBox(as, 'emit', bw, 0.45, bw, emerald, { y: by });
  }
  const crownY = 5.0 + spireH + 0.8;
  as.add('emit', octa(1.6), 0xd8fff0, { y: crownY });

  return finishLandmark(def, 'monument', h, as, pal, {
    stoneRough: 0.76,
    hullRough: 0.48,
    trimRough: 0.38,
    emitHex: emerald,
    emitIntensity: 1.25,
    pulseSpeed: 1.35,
    pulsePhase: rand() * TAU,
    halo: {
      tex: glowTextures().mint,
      scale: 13,
      pos: [0, crownY, 0],
      color: 0x6af0be,
      opacity: 0.55,
    },
  });
}

function veridianAnomaly(def, h) {
  const pal = factionPalette('veridian');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const graphite = 0x2d3535;
  const darkSlate = 0x232d2d;
  const paleAlloy = 0x8a948c;
  const sage = 0x55625a;
  const emerald = 0x58c49a;

  const yaw = rand() * TAU;

  // Rigid hexagonal alloy stabilization frame (two orthogonal ribbed rings)
  addRibbedRing(as, 'hull', 17.5, 0.68, 6, graphite, { ry: yaw, ribHex: paleAlloy });
  addRibbedRing(as, 'trim', 15.8, 0.52, 6, paleAlloy, { rx: Math.PI * 0.5, ry: yaw + Math.PI / 6, ribHex: sage });

  // Three heavy structural anchor pylons spaced at 120 deg
  for (let i = 0; i < 3; i++) {
    const a = yaw + (i / 3) * TAU;
    const cx = Math.cos(a) * 19.2;
    const cz = Math.sin(a) * 19.2;
    addChamferBox(as, 'hull', 3.4, 10.5, 3.8, darkSlate, {
      x: cx, y: 0, z: cz, ry: -a,
    });
    // Truss collar linking outer pylon to inner emitter head
    addTrussTower(as, 'trim', 6.8, 2.2, 1.3, 3, paleAlloy, {
      x: Math.cos(a) * 18.2, y: 0, z: Math.sin(a) * 18.2, rz: Math.PI * 0.5, ry: -a,
    });
    // Inward-pointing emerald containment lens
    addChamferBox(as, 'emit', 1.2, 2.8, 1.4, emerald, {
      x: Math.cos(a) * 12.6, y: 0, z: Math.sin(a) * 12.6, ry: -a,
    });
  }

  // Central faceted emerald crystal refraction core (makeCrystalMat)
  const crystalMat = makeCrystalMat(h, {
    color: 0x3ba882,
    rimColor: 0x9effd8,
    intensity: 1.3,
    roughness: 0.14,
    metalness: 0.20,
    opacity: 0.90,
  });
  const crystalMesh = new THREE.Mesh(h.ownGeo(octa(5.4)), crystalMat);
  crystalMesh.scale.set(0.88, 1.35, 0.88);
  tagPiece(crystalMesh, def, 'anomaly');
  h.addSpin(crystalMesh, 'y', 0.18 * (rand() > 0.5 ? 1 : -1));

  return finishLandmark(def, 'anomaly', h, as, pal, {
    hullRough: 0.48,
    trimRough: 0.38,
    emitHex: emerald,
    emitIntensity: 1.25,
    pulseSpeed: 1.5,
    pulsePhase: rand() * TAU,
    extras: [crystalMesh],
    extraMats: [crystalMat],
    extraEmitMats: [{ mat: crystalMat, base: 1.3 * 0.45, speed: 1.2, phase: rand() * TAU }],
    anomaly: {
      coreColor: 0x2e9472,
      rimColor: 0x8effd2,
      radius: 10.8,
      opacity: 0.56,
      speed: 0.95,
    },
  });
}

// ===========================================================================
// 3. FERROUS — Heavy iron gray, cold steel, brass accents, restrained crimson
// ===========================================================================

function ferrousWreck(def, h) {
  const pal = factionPalette('ferrous');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const iron = 0x42454b;
  const ironLight = 0x50545a;
  const darkIron = 0x252d35;
  const steel = 0x566b7c;
  const brass = 0xb08a4a;
  const crimson = 0x8a3a34;

  const list = (rand() - 0.5) * 0.24;

  // Severed armored bastion warship hulk (~54 u): massive sloped glacis bow & casemate
  addChamferBox(as, 'hull', 30.0, 8.6, 12.2, iron, {
    x: -7.5, y: 0, z: 0, rx: list, rz: 0.08,
  });
  // Sloped armored glacis prow plates
  addChamferBox(as, 'hull', 12.5, 6.2, 9.8, steel, {
    x: -24.0, y: -0.6, z: 0, rx: list, rz: -0.26,
  });
  addChamferBox(as, 'hull', 26.0, 2.4, 5.2, ironLight, {
    x: -7.0, y: 3.4, z: 6.2, rx: 0.55 + list, rz: 0.08,
  });
  addChamferBox(as, 'hull', 26.0, 2.4, 5.2, ironLight, {
    x: -7.0, y: 3.4, z: -6.2, rx: -0.55 + list, rz: 0.08,
  });
  // Brass heraldic armor trim bands along hull flanks
  addChamferBox(as, 'trim', 20.0, 0.85, 13.0, brass, {
    x: -8.5, y: 0.6, z: 0, rx: list, rz: 0.08,
  });

  // Shattered circular gun-turret collar & snapped twin cannon barrel
  addRibbedRing(as, 'trim', 5.8, 0.62, 10, darkIron, {
    x: -9.0, y: 5.0, z: 0, rx: list, rz: 0.08, ribHex: brass,
  });
  addChamferBox(as, 'hull', 7.8, 3.8, 6.6, steel, {
    x: -8.5, y: 7.1, z: 0.4, rx: list + 0.14, ry: 0.35 + (rand() - 0.5) * 0.4, rz: -0.12,
  });
  // One intact-ish barrel, one snapped stub
  addStrut(as, 'trim', -11.5, 7.6, 1.5, -22.5, 9.4, 4.2, 0.56, darkIron, 8);
  addStrut(as, 'trim', -11.5, 7.2, -0.9, -16.8, 6.5, -2.4, 0.56, darkIron, 8);

  // Ripped internal armored ribs protruding from the severed aft shear
  for (let i = 0; i < 5; i++) {
    const rxPos = 7.2 + i * 2.4;
    const broken = i >= 3;
    as.add('trim', torus(5.6 - i * 0.35, 0.42, 6, 14, broken ? Math.PI * 1.15 : Math.PI * 1.65), i % 2 === 0 ? steel : darkIron, {
      x: rxPos, y: -0.5 - i * 0.3, z: (rand() - 0.5) * 1.2,
      ry: Math.PI * 0.5 + (rand() - 0.5) * 0.25, rz: i * 0.45,
    });
  }
  // Torn stern armor slab drifting aft
  addChamferBox(as, 'hull', 11.0, 5.2, 8.2, darkIron, {
    x: 20.5, y: -3.2, z: -2.4, rx: 0.48, ry: -0.35, rz: -0.42,
  });

  // Heavy angular hull debris trailing behind the shear
  addDebrisCloud(as, 'hull', 20, [18, 8, 12], darkIron, steel, rand, {
    x: 13.0, y: -1.8, z: 0.8,
  });

  // Dying crimson emergency beacon slits
  addChamferBox(as, 'emit', 4.8, 0.65, 0.4, crimson, {
    x: -16.5, y: 4.5, z: 4.8, rx: list, rz: 0.08,
  });
  as.add('emit', sph(1.15, 8, 6), 0xd8483c, { x: -8.8, y: 9.3, z: 0.4 });

  return finishLandmark(def, 'wreck', h, as, pal, {
    hullRough: 0.62,
    trimRough: 0.48,
    emitHex: 0xd84238,
    emitIntensity: 0.95,
    pulseSpeed: 1.4,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 12,
      pos: [-8.8, 9.3, 0.4],
      color: 0xe84838,
      opacity: 0.48,
    },
  });
}

function ferrousBeacon(def, h) {
  const pal = factionPalette('ferrous');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const iron = 0x42454b;
  const ironLight = 0x50545a;
  const darkIron = 0x252d35;
  const steel = 0x566b7c;
  const brass = 0xb08a4a;
  const crimson = 0x8a3a34;

  const mastH = 31 + rand() * 3.0;
  const startYaw = rand() * TAU;
  const sweepSpeed = 0.34 * (rand() > 0.5 ? 1 : -1);

  // Monumental circular armored bunker base
  as.add('hull', cyl(9.6, 11.2, 5.2, 12), darkIron, { y: 2.6 });
  as.add('hull', cyl(7.6, 9.2, 6.4, 12), iron, { y: 8.2 });
  addRibbedRing(as, 'trim', 9.2, 0.52, 12, brass, { y: 5.4, ribHex: steel });
  addRibbedRing(as, 'trim', 7.8, 0.46, 12, steel, { y: 11.2, ribHex: darkIron });

  // Four cardinal blast collars & armored bunker embrasures
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const cx = Math.cos(a) * 9.8;
    const cz = Math.sin(a) * 9.8;
    addChamferBox(as, 'hull', 4.6, 9.2, 5.4, ironLight, {
      x: cx, y: 5.8, z: cz, ry: -a,
    });
    // Sloped deflector hood above each cardinal collar
    addChamferBox(as, 'trim', 3.8, 2.2, 5.8, steel, {
      x: Math.cos(a) * 8.8, y: 11.2, z: Math.sin(a) * 8.8, ry: -a, rz: -0.35,
    });
    // Crimson embrasure slit
    addChamferBox(as, 'emit', 0.45, 0.75, 3.2, crimson, {
      x: Math.cos(a) * 12.15, y: 6.4, z: Math.sin(a) * 12.15, ry: -a,
    });
  }

  // Heavy stubby armored mast with vertical armor ribs & blast collars
  const mastBase = 11.2;
  as.add('hull', cyl(3.1, 4.2, mastH, 8), darkIron, { y: mastBase + mastH * 0.5 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    addChamferBox(as, 'hull', 2.6, mastH * 0.88, 1.1, steel, {
      x: Math.cos(a) * 3.8, y: mastBase + mastH * 0.44, z: Math.sin(a) * 3.8, ry: -a,
    });
  }
  addRibbedRing(as, 'trim', 5.2, 0.52, 8, brass, { y: mastBase + mastH * 0.36 });
  addRibbedRing(as, 'trim', 4.8, 0.48, 8, ironLight, { y: mastBase + mastH * 0.74, ribHex: brass });

  // Armored lantern cage & harsh crimson strobe core
  const lampY = mastBase + mastH + 2.4;
  addRibbedRing(as, 'trim', 4.2, 0.44, 8, darkIron, { y: mastBase + mastH + 0.3, ribHex: brass });
  addRibbedRing(as, 'trim', 4.2, 0.44, 8, darkIron, { y: mastBase + mastH + 4.5, ribHex: brass });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    addChamferBox(as, 'hull', 0.52, 4.6, 0.65, steel, {
      x: Math.cos(a) * 3.85, y: lampY, z: Math.sin(a) * 3.85, ry: -a,
    });
  }
  as.add('hull', cyl(1.2, 4.4, 3.0, 8), darkIron, { y: mastBase + mastH + 6.0 });
  as.add('emit', cyl(2.2, 2.2, 3.6, 10), 0xd8483c, { y: lampY });

  return finishLandmark(def, 'beacon', h, as, pal, {
    hullRough: 0.54,
    trimRough: 0.42,
    emitHex: 0xd84238,
    emitIntensity: 1.45,
    pulseSpeed: 3.4,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 16,
      pos: [0, lampY, 0],
      color: 0xe84438,
      opacity: 0.62,
    },
    beam: {
      color: 0xd84438,
      length: 26,
      radiusTop: 0.9,
      radiusBottom: 7.4,
      opacity: 0.38,
      sweepSpeed,
      pos: [0, lampY, 0],
      tilt: 0.24,
      startYaw,
    },
  });
}

function ferrousMonument(def, h) {
  const pal = factionPalette('ferrous');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const iron = 0x42454b;
  const darkIron = 0x252d35;
  const steel = 0x566b7c;
  const brass = 0xb08a4a;
  const crimson = 0x8a3a34;

  const obeliskH = 42 + rand() * 3.5;

  // Symmetrical four-tier stepped ziggurat base (~20 u span)
  addChamferBox(as, 'stone', 20.5, 2.8, 20.5, darkIron, { y: 1.4 });
  addChamferBox(as, 'stone', 16.8, 2.8, 16.8, iron, { y: 4.1 });
  addChamferBox(as, 'stone', 13.4, 2.6, 13.4, darkIron, { y: 6.7 });
  addChamferBox(as, 'trim', 10.6, 2.2, 10.6, steel, { y: 9.0 });

  // Brass corner bollards on lower ziggurat
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    addChamferBox(as, 'trim', 2.0, 4.4, 2.0, brass, {
      x: Math.cos(a) * 11.4, y: 3.4, z: Math.sin(a) * 11.4, ry: a,
    });
  }

  // Flanked twin armored shield-buttresses
  for (let s = -1; s <= 1; s += 2) {
    addChamferBox(as, 'hull', 4.2, 22.0, 9.2, steel, {
      x: s * 6.8, y: 15.5, z: 0, rz: s * 0.14,
    });
    addChamferBox(as, 'trim', 1.2, 16.5, 5.2, brass, {
      x: s * 8.6, y: 15.0, z: 0, rz: s * 0.14,
    });
    addChamferBox(as, 'emit', 0.45, 11.5, 1.0, crimson, {
      x: s * 9.3, y: 15.8, z: 0, rz: s * 0.14,
    });
  }

  // Towering tapered iron war monolith banded in brass & crimson honor strips
  addCarvedMonolith(as, 'hull', 7.2, obeliskH, 5.8, iron, brass, { y: 9.8 });
  for (let i = 0; i < 3; i++) {
    const y = 20 + i * 10.2;
    const w = 6.2 - i * 0.7;
    addChamferBox(as, 'trim', w + 0.8, 0.9, 5.4 - i * 0.6, crimson, { y });
    addChamferBox(as, 'emit', 0.9, 6.2, 0.42, 0xd8483c, { x: 0, y: y + 4.4, z: 2.85 - i * 0.32 });
    addChamferBox(as, 'emit', 0.9, 6.2, 0.42, 0xd8483c, { x: 0, y: y + 4.4, z: -(2.85 - i * 0.32) });
  }

  const crownY = 9.8 + obeliskH + 0.6;
  return finishLandmark(def, 'monument', h, as, pal, {
    stoneRough: 0.78,
    hullRough: 0.56,
    trimRough: 0.42,
    emitHex: 0xc83c34,
    emitIntensity: 1.1,
    pulseSpeed: 1.05,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 13,
      pos: [0, crownY, 0],
      color: 0xd84238,
      opacity: 0.45,
    },
  });
}

function ferrousAnomaly(def, h) {
  const pal = factionPalette('ferrous');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const iron = 0x42454b;
  const darkIron = 0x252d35;
  const steel = 0x566b7c;
  const brass = 0xb08a4a;
  const crimson = 0x8a3a34;

  const yaw = rand() * TAU;

  // Massive interlocked radial iron clamp-rings
  addRibbedRing(as, 'hull', 18.6, 0.92, 12, iron, { ry: yaw, ribHex: darkIron });
  addRibbedRing(as, 'hull', 16.8, 0.84, 12, darkIron, { rx: Math.PI * 0.5, ry: yaw + 0.4, ribHex: steel });
  addRibbedRing(as, 'trim', 15.2, 0.68, 10, brass, { rx: 0.72, rz: -0.62, ry: yaw, ribHex: crimson });

  // Four heavy armored anchor struts & magnetic rams clamped onto the rings
  for (let i = 0; i < 4; i++) {
    const a = yaw + (i / 4) * TAU;
    const ox = Math.cos(a) * 19.6;
    const oz = Math.sin(a) * 19.6;
    addChamferBox(as, 'hull', 4.8, 5.4, 4.8, steel, {
      x: ox, y: 0, z: oz, ry: -a,
    });
    // Radial containment ram pointing inward toward core
    addChamferBox(as, 'trim', 7.2, 2.2, 2.2, darkIron, {
      x: Math.cos(a) * 14.5, y: 0, z: Math.sin(a) * 14.5, ry: -a,
    });
    addChamferBox(as, 'emit', 0.85, 2.6, 2.6, 0xd8483c, {
      x: Math.cos(a) * 11.4, y: 0, z: Math.sin(a) * 11.4, ry: -a,
    });
  }

  return finishLandmark(def, 'anomaly', h, as, pal, {
    hullRough: 0.58,
    trimRough: 0.44,
    emitHex: 0xd84238,
    emitIntensity: 1.25,
    pulseSpeed: 2.0,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 24,
      pos: [0, 0, 0],
      color: 0xd83c34,
      opacity: 0.50,
    },
    anomaly: {
      coreColor: 0x7c1c1a,
      rimColor: 0xe85a42,
      radius: 10.6,
      opacity: 0.60,
      speed: 1.35,
    },
  });
}

// ===========================================================================
// 4. REDLEDGER — Dark iron, tarnished copper, dried-blood crimson, amber light
// ===========================================================================

function redledgerWreck(def, h) {
  const pal = factionPalette('redledger');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const darkIron = 0x1e1a15;
  const rustIron = 0x2c2118;
  const copper = 0x946445;
  const copperBright = 0x9d693f;
  const bloodRed = 0x7e2a20;
  const amber = 0xd88a3a;

  const kink = (rand() - 0.5) * 0.28;

  // Bent industrial keel broken at an asymmetrical kink (~52 u)
  addChamferBox(as, 'hull', 26.0, 3.8, 5.4, darkIron, {
    x: -11.5, y: -1.4, z: 0, rz: 0.14 + kink,
  });
  addChamferBox(as, 'hull', 23.0, 3.6, 5.2, rustIron, {
    x: 11.8, y: -2.2, z: 1.8, rz: -0.22 - kink * 0.7, ry: 0.18,
  });

  // Three torn open cargo bays with blown-out hull walls & exposed ribs
  const bayX = [-15.5, -2.0, 10.5];
  for (let i = 0; i < bayX.length; i++) {
    const bx = bayX[i];
    const sideDir = i % 2 === 0 ? 1 : -1;
    // Surviving side bulkhead
    addChamferBox(as, 'hull', 9.2, 6.8, 0.95, i === 1 ? bloodRed : rustIron, {
      x: bx, y: 2.2, z: -sideDir * 4.8, rz: i < 2 ? 0.12 + kink : -0.18,
    });
    // Blown-open opposite wall hinged outward
    addChamferBox(as, 'hull', 8.4, 5.8, 0.85, i === 0 ? bloodRed : darkIron, {
      x: bx + 0.6, y: 1.6, z: sideDir * 6.4, rx: sideDir * 0.62, rz: -0.15,
    });
    // Exposed deck floor & jagged rib arches
    addChamferBox(as, 'hull', 9.0, 0.9, 8.8, darkIron, {
      x: bx, y: -1.6, z: 0.4, rz: i < 2 ? 0.12 + kink : -0.18,
    });
    as.add('trim', torus(4.6, 0.28, 5, 12, Math.PI * 0.9), copper, {
      x: bx - 1.8, y: 2.2, z: 0.2, ry: Math.PI * 0.5, rz: 0.25 * sideDir,
    });
  }

  // Jagged grappling boom scars twisted across the dorsal deck
  addTrussTower(as, 'trim', 16.0, 2.4, 0.9, 5, bloodRed, {
    x: -7.5, y: 3.4, z: -3.2, rz: -0.82, rx: 0.35,
  });
  addStrut(as, 'trim', 5.5, 4.2, 3.8, 17.5, 11.4, -3.5, 0.34, copperBright, 5);
  // Barbed boarding claw tip
  as.add('trim', cone(1.6, 3.8, 4), bloodRed, { x: 18.2, y: 12.0, z: -4.0, rz: -0.88, rx: -0.4 });

  // Hanging tarnished copper conduit loops spilling from the gutted holds
  for (let i = 0; i < 5; i++) {
    as.add('trim', torus(2.4 + rand() * 1.4, 0.22, 5, 12, Math.PI * (0.9 + rand() * 0.5)), i % 2 === 0 ? copper : copperBright, {
      x: -9.5 + i * 5.2, y: -3.8 - rand() * 1.4, z: (i % 2 === 0 ? 3.8 : -3.4),
      rx: Math.PI + (rand() - 0.5) * 0.6, ry: rand() * 1.2,
    });
  }

  // Dense angular scrap debris cloud
  addDebrisCloud(as, 'hull', 24, [20, 8.5, 12], darkIron, bloodRed, rand, {
    x: 2.5, y: -1.2, z: 0.5,
  });

  // Smoldering amber utility lamps inside torn hold
  addChamferBox(as, 'emit', 1.8, 0.7, 0.7, amber, { x: -13.5, y: 1.8, z: -4.1 });
  addChamferBox(as, 'emit', 1.4, 0.6, 0.6, 0xff9838, { x: -1.8, y: 2.4, z: 3.8 });
  as.add('emit', sph(1.0, 8, 6), amber, { x: 8.8, y: 0.6, z: -2.2 });

  return finishLandmark(def, 'wreck', h, as, pal, {
    hullRough: 0.76,
    trimRough: 0.56,
    emitHex: amber,
    emitIntensity: 0.95,
    pulseSpeed: 1.9,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 12,
      pos: [-1.8, 2.0, 2.2],
      color: 0xf08838,
      opacity: 0.45,
    },
  });
}

function redledgerBeacon(def, h) {
  const pal = factionPalette('redledger');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const darkIron = 0x1e1a15;
  const rustIron = 0x2c2118;
  const copper = 0x946445;
  const copperBright = 0x9d693f;
  const bloodRed = 0x7e2a20;

  const mastH = 29 + rand() * 3.5;
  const lean = (rand() - 0.5) * 0.14;
  const startYaw = rand() * TAU;
  const sweepSpeed = 0.28 * (rand() > 0.5 ? 1 : -1);

  // Asymmetrical salvaged toll platform
  as.add('hull', cyl(5.6, 6.8, 5.2, 8), darkIron, { x: -1.2, y: 2.6, z: 0.6 });
  addChamferBox(as, 'hull', 16.5, 2.4, 11.2, rustIron, { x: 1.8, y: 6.2, z: -0.6, ry: 0.18 });
  addChamferBox(as, 'hull', 8.6, 1.8, 9.4, bloodRed, { x: -5.4, y: 7.4, z: 2.8, ry: -0.22 });
  addRibbedRing(as, 'trim', 6.4, 0.36, 8, copper, { x: -1.2, y: 5.2, z: 0.6 });

  // Three jagged iron arrestor booms jutting from the toll deck
  for (let i = 0; i < 3; i++) {
    const a = startYaw + (i / 3) * TAU + (rand() - 0.5) * 0.35;
    const len = 11.5 + rand() * 3.0;
    const tx = Math.cos(a) * len;
    const tz = Math.sin(a) * len;
    const ty = 9.2 + i * 2.2;
    addStrut(as, 'trim', Math.cos(a) * 4.5, 6.6, Math.sin(a) * 4.5, tx, ty, tz, 0.36, darkIron, 5);
    addChamferBox(as, 'hull', 2.6, 0.8, 0.8, bloodRed, {
      x: tx, y: ty + 0.5, z: tz, ry: -a, rz: 0.45,
    });
  }

  // Canted iron truss mast & riveted iron signal cage
  const mastBase = 7.4;
  addTrussTower(as, 'trim', mastH, 4.8, 2.6, 6, darkIron, {
    y: mastBase, rz: lean, chordRadius: 0.25,
  });

  // Two mismatched tarnished copper parabolic dishes bolted on welded brackets
  for (let k = 0; k < 2; k++) {
    const az = startYaw + k * 2.3;
    const dy = mastBase + mastH * (k === 0 ? 0.68 : 0.44);
    const ox = Math.cos(az) * 4.2;
    const oz = -Math.sin(az) * 4.2;
    addStrut(as, 'trim', 0, dy, 0, ox, dy, oz, 0.24, copper, 5);
    addParabolicDish(as, 'trim', k === 0 ? 3.8 : 2.5, k === 0 ? 1.5 : 1.0, k === 0 ? copper : copperBright, {
      x: ox, y: dy, z: oz, rz: -(Math.PI * 0.5 - 0.16), ry: az, hornHex: bloodRed,
    });
  }

  // Heavy barred iron signal cage at top
  const cageX = -Math.sin(lean) * mastH;
  const lampY = mastBase + Math.cos(lean) * mastH + 2.4;
  addRibbedRing(as, 'hull', 3.6, 0.38, 8, darkIron, { x: cageX, y: lampY - 2.2, ribHex: bloodRed });
  addRibbedRing(as, 'hull', 3.6, 0.38, 8, darkIron, { x: cageX, y: lampY + 2.2, ribHex: copper });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    addChamferBox(as, 'trim', 0.32, 5.0, 0.32, i % 2 === 0 ? darkIron : copper, {
      x: cageX + Math.cos(a) * 3.4, y: lampY, z: Math.sin(a) * 3.4, ry: -a,
    });
  }
  // Spiked crown cap
  as.add('hull', cone(3.2, 4.0, 6), bloodRed, { x: cageX, y: lampY + 4.4 });

  // Harsh blood-red flare core + deck toll lamps
  as.add('emit', octa(2.15), 0xe84a2c, { x: cageX, y: lampY });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    as.add('emit', sph(0.55, 8, 6), 0xd88a3a, {
      x: Math.cos(a) * 6.5, y: 7.8, z: Math.sin(a) * 6.5,
    });
  }

  return finishLandmark(def, 'beacon', h, as, pal, {
    hullRough: 0.72,
    trimRough: 0.54,
    emitHex: 0xe84828,
    emitIntensity: 1.4,
    pulseSpeed: 2.8,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 15,
      pos: [cageX, lampY, 0],
      color: 0xf0522c,
      opacity: 0.62,
    },
    beam: {
      color: 0xe85a2e,
      length: 26,
      radiusTop: 0.85,
      radiusBottom: 8.2,
      opacity: 0.38,
      sweepSpeed,
      pos: [cageX, lampY, 0],
      tilt: 0.28,
      startYaw,
    },
  });
}

function redledgerMonument(def, h) {
  const pal = factionPalette('redledger');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const darkIron = 0x1e1a15;
  const rustIron = 0x2c2118;
  const copper = 0x946445;
  const copperBright = 0x9d693f;
  const bloodRed = 0x7e2a20;
  const amber = 0xd88a3a;

  const slabH = 42 + rand() * 3.5;

  // Heavy dark-iron foundry slab base
  addChamferBox(as, 'stone', 17.5, 3.0, 14.0, darkIron, { y: 1.5 });
  addChamferBox(as, 'stone', 13.5, 2.4, 10.6, rustIron, { y: 4.1 });

  // Riveted iron debt-tally pillar
  addCarvedMonolith(as, 'hull', 7.8, slabH, 4.4, darkIron, bloodRed, { y: 5.0 });

  // Cantilevered tarnished-copper reckoning plaques jutting asymmetrically
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const py = 11.5 + i * 5.2;
    const pw = 5.4 + (i % 3) * 1.1;
    addChamferBox(as, 'trim', pw, 3.1, 0.72, i % 2 === 0 ? copper : copperBright, {
      x: side * (3.6 + pw * 0.26), y: py, z: (i % 2 === 0 ? 1.4 : -1.4),
      rz: side * (0.04 + (rand() - 0.5) * 0.08),
    });
    // Vertical tally notch bars scored across each plaque
    for (let t = 0; t < 4; t++) {
      addChamferBox(as, 'hull', 0.26, 2.1, 0.26, darkIron, {
        x: side * (3.0 + t * 0.95), y: py, z: (i % 2 === 0 ? 1.82 : -1.82),
      });
    }
    // Smoldering amber utility lamp tucked beneath every second plaque
    if (i % 2 === 0) {
      addChamferBox(as, 'emit', 1.4, 0.52, 0.52, amber, {
        x: side * 4.4, y: py - 1.9, z: 1.6,
      });
    }
  }

  // Twin vertical chain-like side trusses anchored to floor bollards
  for (let s = -1; s <= 1; s += 2) {
    const cx = s * 7.6;
    addChamferBox(as, 'hull', 2.4, 3.2, 2.4, bloodRed, { x: cx, y: 2.8, z: 0 });
    for (let k = 0; k < 11; k++) {
      as.add('trim', torus(1.05, 0.22, 5, 10), k % 2 === 0 ? darkIron : copper, {
        x: cx, y: 5.8 + k * 3.1, z: 0, ry: k % 2 === 0 ? 0 : Math.PI * 0.5, sy: 1.55,
      });
    }
    addStrut(as, 'trim', cx, 39.2, 0, s * 2.8, 41.2, 0, 0.34, bloodRed, 5);
  }

  const crownY = 5.0 + slabH + 0.6;
  as.add('emit', cyl(1.1, 1.3, 1.8, 6), amber, { y: crownY });

  return finishLandmark(def, 'monument', h, as, pal, {
    stoneRough: 0.84,
    hullRough: 0.72,
    trimRough: 0.50,
    emitHex: amber,
    emitIntensity: 1.15,
    pulseSpeed: 1.45,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 13,
      pos: [0, crownY, 0],
      color: 0xe88632,
      opacity: 0.52,
    },
  });
}

function redledgerAnomaly(def, h) {
  const pal = factionPalette('redledger');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const darkIron = 0x1e1a15;
  const copper = 0x946445;
  const bloodRed = 0x7e2a20;
  const amber = 0xd88a3a;

  // Jagged floating iron hull shards orbiting the volatile rift (~40 u diameter)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + (rand() - 0.5) * 0.2;
    const r = 14.5 + rand() * 5.2;
    const py = (rand() - 0.5) * 11.0;
    addChamferBox(as, 'hull', 1.6 + rand() * 2.4, 0.55 + rand() * 1.1, 1.1 + rand() * 1.8,
      i % 3 === 0 ? bloodRed : darkIron, {
        x: Math.cos(a) * r, y: py, z: Math.sin(a) * r,
        rx: rand() * TAU, ry: rand() * TAU, rz: rand() * TAU,
      });
  }
  addDebrisCloud(as, 'hull', 10, [18, 9, 18], darkIron, copper, rand);

  // Inner hot crimson-amber rift ember spikes
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    as.add('emit', octa(1.15), i % 2 === 0 ? 0xe84824 : amber, {
      x: Math.cos(a) * 11.4, y: Math.sin(i * 1.9) * 3.8, z: Math.sin(a) * 11.4,
    });
  }

  // Tilted spinning jagged iron & copper fracture ring (1 merged spinning mesh)
  const ringAs = makeAssembler();
  for (let s = 0; s < 3; s++) {
    const startA = (s / 3) * TAU;
    ringAs.add('trim', torus(15.6, 0.56, 5, 16, TAU * 0.27), s % 2 === 0 ? darkIron : copper, {
      rx: Math.PI * 0.5, rz: startA,
    });
    for (let t = 0; t < 4; t++) {
      const ta = startA + t * 0.42;
      addChamferBox(ringAs, 'trim', 2.4, 0.9, 0.75, t % 2 === 0 ? bloodRed : copper, {
        x: Math.cos(ta) * 16.4, y: (t % 2 === 0 ? 0.5 : -0.5), z: Math.sin(ta) * 16.4,
        ry: -ta, rz: 0.42,
      });
    }
  }
  const ringMat = hullMat(h, { roughness: 0.58, metalness: pal.metalness });
  const ringMesh = makeSpinningMesh(ringAs, 'trim', h, def, 'anomaly', ringMat, {
    rot: [0.46 + (rand() - 0.5) * 0.25, rand() * TAU, -0.34],
    axis: 'y',
    speed: 0.22 * (rand() > 0.5 ? 1 : -1),
  });

  return finishLandmark(def, 'anomaly', h, as, pal, {
    hullRough: 0.72,
    emitHex: 0xf0642c,
    emitIntensity: 1.35,
    pulseSpeed: 2.4,
    pulsePhase: rand() * TAU,
    extras: [ringMesh],
    extraMats: [ringMat],
    halo: {
      tex: industrialGlow().amber,
      scale: 25,
      pos: [0, 0, 0],
      color: 0xf05828,
      opacity: 0.56,
    },
    anomaly: {
      coreColor: 0xb82818,
      rimColor: 0xff9438,
      radius: 10.6,
      opacity: 0.62,
      speed: 1.55,
    },
  });
}

// ===========================================================================
// 5. GILDED — Black ceramic, ivory, old gold, cold turquoise
// ===========================================================================

function gildedWreck(def, h) {
  const pal = factionPalette('gilded');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const obsidian = 0x0b0d0e;
  const ceramic = 0x16191e;
  const ivory = 0xa09b8a;
  const gold = 0xc9a86a;
  const turquoise = 0x4fc4c4;

  const yawSplit = (rand() - 0.5) * 0.24;

  // Two split luxury gallery hull halves (~52 u span) clad in overlapping curved ceramic scales
  for (let half = 0; half < 2; half++) {
    const dir = half === 0 ? -1 : 1;
    const baseX = dir * 13.5;
    const baseY = half === 0 ? 1.2 : -1.4;
    const tiltZ = half === 0 ? (0.12 + yawSplit * 0.5) : (-0.18 - yawSplit * 0.5);

    // Inner obsidian spine core
    addChamferBox(as, 'hull', 18.0, 5.2, 7.6, obsidian, {
      x: baseX, y: baseY, z: half * 1.4, rz: tiltZ, ry: dir * 0.08,
    });
    // Tapered prow / stern spire finial
    as.add('hull', cone(4.2, 8.6, 8), ceramic, {
      x: baseX + dir * 12.8, y: baseY + dir * -1.4, z: half * 1.4,
      rz: dir > 0 ? (-Math.PI * 0.5 - 0.18) : (Math.PI * 0.5 + 0.12),
    });

    // Overlapping curved black-ceramic & gold-trimmed hull scales (5 shingled tiers per half)
    for (let s = 0; s < 5; s++) {
      const sx = baseX + dir * (-6.8 + s * 3.4);
      for (let side = -1; side <= 1; side += 2) {
        addChamferBox(as, 'hull', 4.6, 4.4, 0.72, s % 2 === 0 ? obsidian : ceramic, {
          x: sx, y: baseY + 0.4, z: half * 1.4 + side * (4.4 + s * 0.12),
          ry: side * (0.24 * dir), rx: side * 0.14, rz: tiltZ,
        });
        addChamferBox(as, 'trim', 4.7, 0.45, 0.85, gold, {
          x: sx, y: baseY + 2.5, z: half * 1.4 + side * (4.45 + s * 0.12),
          ry: side * (0.24 * dir), rz: tiltZ,
        });
      }
    }
  }

  // Exposed ribbed ivory vault arches revealed across the mid-hull gallery breach
  for (let i = 0; i < 6; i++) {
    const ax = -7.5 + i * 3.0;
    const fractured = i === 2 || i === 3;
    as.add('trim', torus(5.8, 0.34, 6, 16, fractured ? Math.PI * 0.78 : Math.PI), ivory, {
      x: ax, y: 0.4, z: 0.5, ry: Math.PI * 0.5, rz: fractured ? (i === 2 ? 0.35 : -0.4) : 0,
    });
    if (!fractured) {
      addChamferBox(as, 'trim', 0.9, 1.2, 1.2, gold, { x: ax, y: 6.2, z: 0.5 });
    }
  }

  // Drifting black-ceramic & gold shards around the split
  addDebrisCloud(as, 'hull', 16, [17, 7.5, 11], obsidian, gold, rand, { x: 0.5, y: 0.2, z: 0.6 });

  // Cold dying turquoise chamber glow
  for (let i = 0; i < 4; i++) {
    addChamferBox(as, 'emit', 2.4, 0.5, 0.38, turquoise, {
      x: -15 + i * 10, y: 2.2, z: 4.9,
    });
  }
  as.add('emit', octa(1.8), 0xa8f0f0, { x: -0.4, y: 1.2, z: 0.5 });

  return finishLandmark(def, 'wreck', h, as, pal, {
    hullRough: 0.36,
    hullMetal: 0.32,
    trimRough: 0.34,
    emitHex: turquoise,
    emitIntensity: 0.95,
    pulseSpeed: 1.0,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().cool,
      scale: 15,
      pos: [-0.4, 1.2, 0.5],
      color: 0x54e4e4,
      opacity: 0.50,
    },
  });
}

function gildedBeacon(def, h) {
  const pal = factionPalette('gilded');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const obsidian = 0x0b0d0e;
  const ceramic = 0x16191e;
  const ivory = 0xa09b8a;
  const gold = 0xc9a86a;
  const turquoise = 0x4fc4c4;

  const spireH = 34 + rand() * 3.0;
  const spinSpeed = 0.22 * (rand() > 0.5 ? 1 : -1);

  // Ribbed obsidian & ivory rotunda pavilion base
  as.add('hull', cyl(8.8, 10.2, 2.8, 12), obsidian, { y: 1.4 });
  as.add('trim', cyl(7.6, 8.2, 1.4, 12), ivory, { y: 3.5 });
  addRibbedRing(as, 'trim', 8.4, 0.36, 12, gold, { y: 4.2 });

  // Eight graceful ivory colonnade pillars supporting vaulted gold cornice
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    as.add('trim', cyl(0.46, 0.56, 8.4, 8), ivory, {
      x: Math.cos(a) * 6.8, y: 8.2, z: Math.sin(a) * 6.8,
    });
    addChamferBox(as, 'hull', 1.25, 0.9, 1.25, obsidian, {
      x: Math.cos(a) * 6.8, y: 12.6, z: Math.sin(a) * 6.8, ry: -a,
    });
  }
  addRibbedRing(as, 'trim', 7.2, 0.48, 12, gold, { y: 13.0, ribHex: ivory });

  // Slender black-ceramic & gold finial spire rising through the floating crown rings
  as.add('hull', cyl(1.2, 3.4, spireH, 8), obsidian, { y: 12.5 + spireH * 0.5 });
  as.add('trim', cone(1.6, 5.2, 8), gold, { y: 12.5 + spireH + 2.4 });
  // Static upper & lower floating gold rings
  addRibbedRing(as, 'trim', 6.4, 0.34, 10, gold, { y: 20.5, ribHex: ceramic });
  addRibbedRing(as, 'trim', 3.8, 0.28, 8, gold, { y: 35.5, ribHex: ivory });

  // Middle floating tiered gold crown ring rotating serenely (1 merged spinning mesh)
  const crownAs = makeAssembler();
  addRibbedRing(crownAs, 'trim', 5.2, 0.36, 12, gold, { ribHex: obsidian });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    addChamferBox(crownAs, 'trim', 1.1, 2.4, 0.6, ivory, {
      x: Math.cos(a) * 5.2, y: 0, z: Math.sin(a) * 5.2, ry: -a,
    });
  }
  const crownMat = hullMat(h, { roughness: 0.34, metalness: 0.34 });
  const crownMesh = makeSpinningMesh(crownAs, 'trim', h, def, 'beacon', crownMat, {
    pos: [0, 28.0, 0], rot: [0, rand() * TAU, 0], axis: 'y', speed: spinSpeed,
  });

  // Cold-turquoise optical flutes & crown aperture
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    addChamferBox(as, 'emit', 0.34, spireH * 0.65, 0.34, turquoise, {
      x: Math.cos(a) * 2.1, y: 14 + spireH * 0.35, z: Math.sin(a) * 2.1, ry: -a,
    });
  }
  as.add('emit', octa(1.8), 0xa8f0f0, { y: 12.5 + spireH });

  // Crisp cold-turquoise vertical light pillar (tilt = -PI/2 points straight +Y)
  return finishLandmark(def, 'beacon', h, as, pal, {
    hullRough: 0.34,
    hullMetal: 0.32,
    trimRough: 0.34,
    emitHex: turquoise,
    emitIntensity: 1.35,
    pulseSpeed: 1.5,
    pulsePhase: rand() * TAU,
    extras: [crownMesh],
    extraMats: [crownMat],
    beam: {
      color: 0x4fc4c4,
      length: 25,
      radiusTop: 1.1,
      radiusBottom: 4.4,
      opacity: 0.42,
      sweepSpeed: 0,
      pos: [0, 24.0, 0],
      tilt: -Math.PI * 0.5,
    },
  });
}

function gildedMonument(def, h) {
  const pal = factionPalette('gilded');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const obsidian = 0x0b0d0e;
  const ceramic = 0x16191e;
  const ivory = 0xa09b8a;
  const gold = 0xc9a86a;
  const turquoise = 0x4fc4c4;

  const steleH = 38 + rand() * 3.0;

  // Domed gallery plinth in black ceramic & ivory
  as.add('stone', cyl(9.6, 11.2, 2.8, 12), obsidian, { y: 1.4 });
  as.add('stone', cyl(8.2, 9.0, 2.0, 12), ivory, { y: 3.7 });
  addRibbedRing(as, 'trim', 9.2, 0.34, 12, gold, { y: 4.7 });

  // Graceful colonnade pillars & open scalloped ivory dome canopy
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    as.add('stone', cyl(0.52, 0.62, 11.5, 8), ivory, {
      x: Math.cos(a) * 7.6, y: 10.2, z: Math.sin(a) * 7.6,
    });
    addChamferBox(as, 'trim', 1.3, 0.85, 1.3, gold, {
      x: Math.cos(a) * 7.6, y: 16.0, z: Math.sin(a) * 7.6, ry: -a,
    });
    // Sculpted dome arch rib springing from each column toward oculus
    as.add('trim', torus(7.6, 0.28, 6, 14, Math.PI * 0.44), i % 2 === 0 ? ivory : gold, {
      y: 16.2, ry: a,
    });
  }
  addRibbedRing(as, 'trim', 7.8, 0.42, 8, gold, { y: 16.2, ribHex: obsidian });
  addRibbedRing(as, 'trim', 3.6, 0.34, 8, gold, { y: 23.6, ribHex: ivory });

  // Tall gold-inlaid black-ceramic cenotaph stele rising through the oculus
  addCarvedMonolith(as, 'hull', 5.2, steleH, 3.8, obsidian, gold, { y: 4.5 });
  // Recessed gold sanctuary frame on front & back faces cradling turquoise flame
  for (let s = -1; s <= 1; s += 2) {
    addChamferBox(as, 'trim', 3.2, 7.6, 0.42, gold, { x: 0, y: 11.6, z: s * 2.15 });
    addChamferBox(as, 'hull', 2.2, 6.2, 0.48, ceramic, { x: 0, y: 11.6, z: s * 2.25 });
  }

  // Recessed cold-turquoise memorial flame & crown jewel
  as.add('emit', octa(1.75), turquoise, { y: 11.6, sx: 0.72, sy: 1.55, sz: 1.35 });
  const crownY = 4.5 + steleH + 0.8;
  as.add('emit', octa(1.35), 0xa8f0f0, { y: crownY, sy: 1.5 });

  return finishLandmark(def, 'monument', h, as, pal, {
    stoneRough: 0.48,
    stoneMetal: 0.16,
    hullRough: 0.34,
    hullMetal: 0.32,
    trimRough: 0.34,
    emitHex: turquoise,
    emitIntensity: 1.25,
    pulseSpeed: 1.15,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().cool,
      scale: 13,
      pos: [0, 11.6, 0],
      color: 0x58ecec,
      opacity: 0.56,
    },
  });
}

function gildedAnomaly(def, h) {
  const pal = factionPalette('gilded');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const obsidian = 0x0b0d0e;
  const ivory = 0xa09b8a;
  const gold = 0xc9a86a;

  // Three counter-rotating sculpted old-gold & obsidian gyroscopic arcs (1 merged mesh each)
  const arcConfigs = [
    { r: 19.4, tube: 0.52, ribs: 12, axis: 'y', speed: 0.16, rot: [0.22, rand() * TAU, 0.12] },
    { r: 16.0, tube: 0.46, ribs: 10, axis: 'x', speed: -0.22, rot: [Math.PI * 0.45, rand() * TAU, 0.38] },
    { r: 12.8, tube: 0.40, ribs: 8, axis: 'z', speed: 0.28, rot: [0.65, 0.45, rand() * TAU] },
  ];

  const arcMat = hullMat(h, { roughness: 0.34, metalness: 0.34 });
  const arcMeshes = [];
  for (let i = 0; i < arcConfigs.length; i++) {
    const cfg = arcConfigs[i];
    const arcAs = makeAssembler();
    addRibbedRing(arcAs, 'trim', cfg.r, cfg.tube, cfg.ribs, gold, { ribHex: obsidian });
    // Sculpted ivory & obsidian meridian calipers at opposing poles of each gyro ring
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI;
      addChamferBox(arcAs, 'trim', 2.4, 1.4, 1.4, ivory, {
        x: Math.cos(a) * cfg.r, y: 0, z: Math.sin(a) * cfg.r, ry: -a,
      });
      addChamferBox(arcAs, 'trim', 1.2, 3.2, 0.8, obsidian, {
        x: Math.cos(a + Math.PI * 0.5) * cfg.r, y: 0, z: Math.sin(a + Math.PI * 0.5) * cfg.r,
        ry: -(a + Math.PI * 0.5),
      });
    }
    arcMeshes.push(makeSpinningMesh(arcAs, 'trim', h, def, 'anomaly', arcMat, {
      rot: cfg.rot, axis: cfg.axis, speed: cfg.speed,
    }));
  }

  // Serene cold-turquoise crystal singularity heart (makeCrystalMat)
  const crystalMat = makeCrystalMat(h, {
    color: 0x2ca8b0,
    rimColor: 0x9cf8f8,
    intensity: 1.35,
    roughness: 0.12,
    metalness: 0.22,
    opacity: 0.92,
  });
  const heartMesh = new THREE.Mesh(h.ownGeo(octa(4.8)), crystalMat);
  tagPiece(heartMesh, def, 'anomaly');
  h.addSpin(heartMesh, 'y', -0.20);

  return finishLandmark(def, 'anomaly', h, as, pal, {
    extras: [...arcMeshes, heartMesh],
    extraMats: [arcMat, crystalMat],
    extraEmitMats: [{ mat: crystalMat, base: 1.35 * 0.45, speed: 1.1, phase: rand() * TAU }],
    anomaly: {
      coreColor: 0x1a7882,
      rimColor: 0x7ef8f8,
      radius: 9.8,
      opacity: 0.58,
      speed: 0.85,
    },
  });
}

// ===========================================================================
// 6. LAMPLIGHTER — Soot-black, utility yellow, warm guide lamps, cobalt diag
// ===========================================================================

function lamplighterWreck(def, h) {
  const pal = factionPalette('lamplighter');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const soot = 0x1d1915;
  const darkIron = 0x2a2b2d;
  const yellow = 0xd8a83a;
  const brass = 0x9e7c3e;
  const warmLamp = 0xffc06a;
  const cobalt = 0x5a8ae0;

  const arcR = 26.5;
  const arcSpan = 1.92 + (rand() - 0.5) * 0.18;
  const startA = -arcSpan * 0.5;
  const tilt = (rand() - 0.5) * 0.22;

  // Colossal curved soot-black & brass broken jump-gate ring arc (~54 u chord)
  as.add('hull', torus(arcR, 2.25, 8, 28, arcSpan), soot, {
    y: -14.5, rz: Math.PI * 0.5 + startA + tilt,
  });
  as.add('trim', torus(arcR - 2.35, 0.55, 6, 24, arcSpan * 0.94), brass, {
    y: -14.5, rz: Math.PI * 0.5 + startA + 0.04 + tilt,
  });

  // Radial armor rib collars arrayed along the broken jump-gate arc
  const ribCount = 11;
  for (let i = 0; i < ribCount; i++) {
    const a = Math.PI * 0.5 + startA + tilt + (i / (ribCount - 1)) * arcSpan;
    const rx = Math.cos(a) * arcR;
    const ry = -14.5 + Math.sin(a) * arcR;
    addChamferBox(as, 'trim', 5.6, 1.35, 5.8, i % 3 === 0 ? yellow : darkIron, {
      x: rx, y: ry, z: 0, rz: a,
    });
    // Surviving guide lamp clusters & cobalt diagnostics tucked along the arc inner rim
    if (i % 2 === 1) {
      const ix = Math.cos(a) * (arcR - 2.9);
      const iy = -14.5 + Math.sin(a) * (arcR - 2.9);
      as.add('emit', sph(0.68, 8, 6), i === 3 || i === 7 ? cobalt : warmLamp, {
        x: ix, y: iy, z: 1.6,
      });
      as.add('emit', sph(0.68, 8, 6), warmLamp, {
        x: ix, y: iy, z: -1.6,
      });
    }
  }

  // Snapped utility-yellow gantry crane arm hanging from one fractured end of the ring
  const endA = Math.PI * 0.5 + startA + tilt + arcSpan;
  const endX = Math.cos(endA) * arcR;
  const endY = -14.5 + Math.sin(endA) * arcR;
  addTrussTower(as, 'trim', 19.5, 2.8, 1.5, 6, yellow, {
    x: endX, y: endY, z: 0.6, rz: -2.15, rx: 0.24,
  });
  // Dangling hoist block & broken cable
  addStrut(as, 'trim', endX + 12.2, endY - 7.5, 3.2, endX + 11.6, endY - 14.2, 3.6, 0.16, brass, 4);
  addChamferBox(as, 'hull', 2.4, 2.2, 2.2, yellow, {
    x: endX + 11.6, y: endY - 15.2, z: 3.6, ry: 0.4,
  });

  // Shattered girder debris cloud near both broken ends
  addDebrisCloud(as, 'hull', 18, [22, 10, 10], soot, yellow, rand, { x: 0, y: 3.5, z: 0 });

  return finishLandmark(def, 'wreck', h, as, pal, {
    hullRough: 0.68,
    trimRough: 0.54,
    emitHex: warmLamp,
    emitIntensity: 1.1,
    pulseSpeed: 1.6,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 15,
      pos: [0, arcR - 16.5, 0],
      color: 0xffc66c,
      opacity: 0.48,
    },
  });
}

function lamplighterBeacon(def, h) {
  const pal = factionPalette('lamplighter');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const soot = 0x1d1915;
  const darkIron = 0x2a2b2d;
  const yellow = 0xd8a83a;
  const brass = 0x9e7c3e;
  const warmLamp = 0xffc06a;
  const cobalt = 0x5a8ae0;

  const towerH = 39 + rand() * 3.5;
  const dishAz = rand() * TAU;
  const sweepSpeed = 0.26 * (rand() > 0.5 ? 1 : -1);

  // Standardized industrial gantry deck on 4 braced corner legs
  addChamferBox(as, 'hull', 16.4, 2.2, 16.4, soot, { y: 5.2 });
  // Yellow hazard bumper rails around the gantry perimeter
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    addChamferBox(as, 'trim', 16.8, 0.72, 0.72, yellow, {
      x: Math.sin(a) * 8.2, y: 6.4, z: Math.cos(a) * 8.2, ry: a,
    });
    const ca = a + Math.PI * 0.25;
    addChamferBox(as, 'hull', 2.4, 5.4, 2.4, darkIron, {
      x: Math.cos(ca) * 9.2, y: 2.7, z: Math.sin(ca) * 9.2, ry: ca,
    });
  }

  // Twin spare cable drums bolted on deck
  for (let k = 0; k < 2; k++) {
    const dx = k === 0 ? -5.0 : 5.0;
    const dz = k === 0 ? 4.6 : -4.4;
    as.add('trim', cyl(1.8, 1.8, 2.6, 10), brass, { x: dx, y: 8.1, z: dz, rz: Math.PI * 0.5 });
    as.add('hull', cyl(2.35, 2.35, 0.34, 10), yellow, { x: dx - 1.35, y: 8.1, z: dz, rz: Math.PI * 0.5 });
    as.add('hull', cyl(2.35, 2.35, 0.34, 10), yellow, { x: dx + 1.35, y: 8.1, z: dz, rz: Math.PI * 0.5 });
  }

  // Tall yellow-and-black truss tower rising from gantry deck
  const baseY = 6.3;
  addTrussTower(as, 'hull', towerH, 6.2, 3.2, 8, soot, { y: baseY, chordRadius: 0.28 });
  // Yellow horizontal service frames & ribbed catwalks
  addRibbedRing(as, 'trim', 5.2, 0.34, 8, yellow, { y: baseY + towerH * 0.36, ribHex: soot });
  addRibbedRing(as, 'trim', 4.4, 0.32, 8, yellow, { y: baseY + towerH * 0.72, ribHex: soot });

  // Cobalt diagnostic parabolic dish cantilevered from upper catwalk
  const dishY = baseY + towerH * 0.76;
  const dox = Math.cos(dishAz) * 5.2;
  const doz = -Math.sin(dishAz) * 5.2;
  addStrut(as, 'trim', 0, dishY, 0, dox, dishY, doz, 0.28, yellow, 5);
  addParabolicDish(as, 'trim', 3.9, 1.55, darkIron, {
    x: dox, y: dishY, z: doz, rz: -(Math.PI * 0.5 - 0.20), ry: dishAz, hornHex: cobalt,
  });
  as.add('emit', sph(0.72, 8, 6), cobalt, {
    x: dox + Math.cos(dishAz) * 2.6, y: dishY + 0.6, z: doz - Math.sin(dishAz) * 2.6,
  });

  // Stacked guide-lamp ladder climbing the tower face
  for (let i = 0; i < 8; i++) {
    const ly = baseY + 3.0 + i * (towerH - 6.0) / 7;
    const hw = 3.0 - (i / 7) * 1.1;
    addChamferBox(as, 'emit', 1.4, 0.42, 0.38, warmLamp, { x: 0, y: ly, z: hw + 0.2 });
    addChamferBox(as, 'emit', 1.4, 0.42, 0.38, warmLamp, { x: 0, y: ly, z: -(hw + 0.2) });
  }

  // Crown lantern house & bright warm-amber beacon core
  const lampY = baseY + towerH + 2.4;
  addRibbedRing(as, 'trim', 3.6, 0.34, 8, yellow, { y: baseY + towerH + 0.3, ribHex: soot });
  addRibbedRing(as, 'trim', 3.6, 0.34, 8, yellow, { y: baseY + towerH + 4.4, ribHex: soot });
  as.add('hull', cone(3.2, 3.2, 8), soot, { y: baseY + towerH + 6.0 });
  as.add('emit', cyl(1.95, 1.95, 3.6, 10), 0xffe8c0, { y: lampY });

  return finishLandmark(def, 'beacon', h, as, pal, {
    hullRough: 0.64,
    trimRough: 0.48,
    emitHex: warmLamp,
    emitIntensity: 1.4,
    pulseSpeed: 2.0,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 16,
      pos: [0, lampY, 0],
      color: 0xffcc70,
      opacity: 0.65,
    },
    beam: {
      color: 0xffcc70,
      length: 27,
      radiusTop: 0.9,
      radiusBottom: 8.4,
      opacity: 0.40,
      sweepSpeed,
      pos: [0, lampY, 0],
      tilt: 0.22,
      startYaw: dishAz,
    },
  });
}

function lamplighterMonument(def, h) {
  const pal = factionPalette('lamplighter');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const soot = 0x1d1915;
  const darkIron = 0x2a2b2d;
  const yellow = 0xd8a83a;
  const brass = 0xa88240;
  const warmLamp = 0xffc06a;
  const cobalt = 0x5a8ae0;

  const az = rand() * TAU;

  // Heavy brass-and-iron tripod plinth anchored to hexagonal leveling pads
  for (let i = 0; i < 3; i++) {
    const a = az + (i / 3) * TAU;
    const fx = Math.cos(a) * 10.6;
    const fz = Math.sin(a) * 10.6;
    as.add('hull', cyl(2.6, 3.2, 2.2, 6), soot, { x: fx, y: 1.1, z: fz });
    addChamferBox(as, 'trim', 3.4, 0.85, 3.4, yellow, { x: fx, y: 2.4, z: fz, ry: -a });
    // Monumental splayed tripod leg rising to survey turntable
    addStrut(as, 'hull', fx, 2.2, fz, Math.cos(a) * 2.4, 17.5, Math.sin(a) * 2.4, 1.15, darkIron, 6);
    addStrut(as, 'trim', fx * 0.72, 7.6, fz * 0.72, 0, 12.2, 0, 0.36, brass, 5);
  }

  // Heavy brass survey turntable & graduated central benchmark column
  as.add('hull', cyl(4.8, 5.4, 3.0, 12), soot, { y: 17.6 });
  addRibbedRing(as, 'trim', 5.6, 0.42, 12, brass, { y: 18.8, ribHex: yellow });
  as.add('hull', cyl(1.9, 2.6, 22.0, 8), darkIron, { y: 29.8 });
  as.add('trim', cone(1.6, 5.2, 8), yellow, { y: 43.4 });

  // Precision ring-compass crown with twin orthogonal hoops & 4 radial lane pointers
  const crownY = 33.5;
  addRibbedRing(as, 'trim', 8.6, 0.46, 12, brass, { y: crownY, ry: az, ribHex: yellow });
  addRibbedRing(as, 'trim', 7.4, 0.38, 12, yellow, { y: crownY, rx: Math.PI * 0.5, ry: az, ribHex: soot });

  for (let i = 0; i < 4; i++) {
    const a = az + (i / 4) * TAU;
    const px = Math.cos(a) * 11.4;
    const pz = Math.sin(a) * 11.4;
    addChamferBox(as, 'trim', 6.4, 0.75, 1.2, i % 2 === 0 ? yellow : brass, {
      x: Math.cos(a) * 8.6, y: crownY, z: Math.sin(a) * 8.6, ry: -a,
    });
    as.add('hull', cone(1.0, 3.0, 4), soot, {
      x: px + Math.cos(a) * 1.4, y: crownY, z: pz + Math.sin(a) * 1.4,
      rz: -Math.PI * 0.5, ry: -a,
    });
    // Alternating warm amber & cobalt calibration dial lights
    as.add('emit', sph(0.78, 8, 6), i % 2 === 0 ? warmLamp : cobalt, {
      x: Math.cos(a) * 8.8, y: crownY + 1.2, z: Math.sin(a) * 8.8,
    });
  }
  as.add('emit', cyl(1.2, 1.2, 2.6, 8), warmLamp, { y: crownY });

  return finishLandmark(def, 'monument', h, as, pal, {
    hullRough: 0.62,
    trimRough: 0.44,
    emitHex: warmLamp,
    emitIntensity: 1.25,
    pulseSpeed: 1.4,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().amber,
      scale: 14,
      pos: [0, crownY, 0],
      color: 0xffc86c,
      opacity: 0.54,
    },
  });
}

function lamplighterAnomaly(def, h) {
  const pal = factionPalette('lamplighter');
  const rand = poiRand(def.id);
  const as = makeAssembler();

  const soot = 0x1d1915;
  const darkIron = 0x2a2b2d;
  const yellow = 0xd8a83a;
  const warmLamp = 0xffc06a;
  const cobalt = 0x5a8ae0;

  const yaw = rand() * TAU;

  // Twin yellow-black diagnostic framing hoops measuring the gate-wake lens (~42 u)
  addRibbedRing(as, 'hull', 18.8, 0.72, 12, soot, { ry: yaw, rx: 0.22, ribHex: yellow });
  addRibbedRing(as, 'trim', 16.4, 0.62, 12, yellow, { ry: yaw + 0.55, rx: Math.PI * 0.5 - 0.18, ribHex: soot });

  // Four outboard diagnostic sensor booms with cobalt sensor heads & warm guide markers
  for (let i = 0; i < 4; i++) {
    const a = yaw + (i / 4) * TAU;
    const ox = Math.cos(a) * 19.2;
    const oz = Math.sin(a) * 19.2;
    addChamferBox(as, 'hull', 3.2, 5.2, 3.2, darkIron, { x: ox, y: 0, z: oz, ry: -a });
    addTrussTower(as, 'trim', 6.4, 2.0, 1.1, 3, yellow, {
      x: Math.cos(a) * 18.2, y: 0, z: Math.sin(a) * 18.2, rz: Math.PI * 0.5, ry: -a,
    });
    // Cobalt diagnostic sensor pod + warm guide lamp
    as.add('emit', sph(0.95, 8, 6), cobalt, {
      x: Math.cos(a) * 12.2, y: 0, z: Math.sin(a) * 12.2,
    });
    addChamferBox(as, 'emit', 0.6, 1.6, 0.6, warmLamp, {
      x: Math.cos(a) * 20.8, y: 2.2, z: Math.sin(a) * 20.8, ry: -a,
    });
  }

  return finishLandmark(def, 'anomaly', h, as, pal, {
    hullRough: 0.62,
    trimRough: 0.48,
    emitHex: 0x9ab8f0,
    emitIntensity: 1.25,
    pulseSpeed: 1.7,
    pulsePhase: rand() * TAU,
    halo: {
      tex: industrialGlow().cool,
      scale: 24,
      pos: [0, 0, 0],
      color: 0x98c2f8,
      opacity: 0.48,
    },
    anomaly: {
      coreColor: 0x3b72d6,
      rimColor: 0xffc864,
      radius: 10.6,
      opacity: 0.58,
      speed: 1.05,
    },
  });
}

// ===========================================================================
// Own-key Dispatch Table (6 Core & Industrial Factions x 4 Landmark Kinds)
// ===========================================================================

const BUILDERS = {
  freehold: {
    wreck: freeholdWreck,
    beacon: freeholdBeacon,
    monument: freeholdMonument,
    anomaly: freeholdAnomaly,
  },
  veridian: {
    wreck: veridianWreck,
    beacon: veridianBeacon,
    monument: veridianMonument,
    anomaly: veridianAnomaly,
  },
  ferrous: {
    wreck: ferrousWreck,
    beacon: ferrousBeacon,
    monument: ferrousMonument,
    anomaly: ferrousAnomaly,
  },
  redledger: {
    wreck: redledgerWreck,
    beacon: redledgerBeacon,
    monument: redledgerMonument,
    anomaly: redledgerAnomaly,
  },
  gilded: {
    wreck: gildedWreck,
    beacon: gildedBeacon,
    monument: gildedMonument,
    anomaly: gildedAnomaly,
  },
  lamplighter: {
    wreck: lamplighterWreck,
    beacon: lamplighterBeacon,
    monument: lamplighterMonument,
    anomaly: lamplighterAnomaly,
  },
};

/**
 * Build a faction-tailored procedural landmark for one of the 6 Core &
 * Industrial factions. Returns null for unsupported faction or kind.
 */
export function buildCoreFactionLandmark(faction, kind, def, h) {
  if (!Object.hasOwn(BUILDERS, faction)) return null;
  const table = BUILDERS[faction];
  if (!Object.hasOwn(table, kind)) return null;
  return table[kind](def, h);
}
