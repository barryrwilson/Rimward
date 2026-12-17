import { buildAssemblyPlace } from '../assembly-places.js';
import { buildIndependentPlace } from '../independent-places.js';
import { buildHollowPlace } from '../hollow-places.js';
import { hollowLandmarkTemplate, independentLandmarkTemplate } from '../landmark-assets.js';
import { buildCongregationPlace } from '../congregation-places.js';
import * as THREE from 'three';
import { makePlaceField, withPlaceRandom } from '../unknowable-places.js';
import * as sculpts from './unknowable-sculpts.js';
import { grow, growPlace } from '../beautiful-places.js';
import * as living from './beautiful-sculpts.js';
import { withoutGlobalRandom } from '../../game/random-scope.js';
import {
  TAU, EMPTY, animatedLandmark, poiRand, tagPiece, makeAssembler, hullMat, emitMat,
  makeHalo, makeGlazeGlow, glazeRoot, attachMerged,
  industrialGlow, glowTextures,
  addChamferBox, addRibbedRing, addTrussTower, addParabolicDish,
  addCarvedMonolith, addDebrisCloud,
  makeBeaconBeam, makeAnomalyField, makeCrystalMat,
} from './kit.js';
import {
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
 *   - unknowables  : ruptured cells, signal plumes, memory arches and an eclipsed vortex
 *   - hollow       : weathered cold slate, jagged ice-rime frost plates, lonely dim-violet glow
 *   - independent  : rugged kitbashed frontier steel/ochre hardware, warm amber utility lamps
 *
 * Invariants:
 *   - Zero module-level `new THREE.*` allocations (0 Math.random() calls on import).
 *   - Structural geometry merged per material channel via `makeAssembler()`.
 *   - Build extra keel details inside withoutGlobalRandom so Three.js UUIDs
 *     leave the seeded traffic and encounter sequence intact on a cold load.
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
 * Helper to register emissive dimming callback so applyDim immediately updates
 * emissiveIntensity even before the next tickSession call.
 */
function bindEmitDim(d, mat, base) {
  d.onDim.push((_, dim) => {
    mat.emissiveIntensity = base * dim;
  });
}

// ===========================================================================
// 3. BEAUTIFUL ONES — xenobiology: living bone, veined membrane, gilt, mint/opal
// ===========================================================================

function livingLandmark(kind, heart, size, hue) {
  return (def, h) => grow(() => {
    const root = glazeRoot(def, kind);
    root.userData.previewDirection = [.49, .22, 1];
    const field = growPlace('beautiful-' + kind, living[kind], 22, kind === 'wreck' ? .013 : .056);
    const mats = new Set();
    field.group.traverse((part) => {
      tagPiece(part, def, kind);
      if (part.geometry) h.ownGeo(part.geometry);
      if (part.material) mats.add(part.material);
    });
    for (const mat of mats) h.ownMat(mat);
    root.add(field.group);
    h.addShader(field);
    h.addLod(field.updateLod);
    const halo = makeGlazeGlow(h, def, kind, glowTextures().opal, size * 3.5);
    halo.mat.color.setHex(hue);
    halo.sprite.position.fromArray(heart);
    tagPulse(halo.mat, { base: .62, amp: .23, hz: .24 });
    root.add(halo.sprite);
    const dim = h.registerDimmable(def.id, 'visited', [], [{ mat: halo.mat, base: halo.mat.color.clone() }]);
    dim.onDim.push((_, factor) => { field.power.value = factor; });
    if (kind !== 'wreck') {
      const aura = makeAnomalyField(h, def, kind, {
        coreColor: hue, rimColor: 0xa089f0, radius: size, opacity: .55,
        speed: kind === 'monument' ? .58 : .95, pos: heart, dimRef: dim,
      });
      root.add(aura.object);
    }
    if (kind === 'monument') {
      // The original mirror obelisk is still visible inside its living frame.
      // A tapered shaft rises behind the suspended pearls from the basal node.
      const profile = [[0, -15], [2.65, -14], [2.3, -12.5], [1.26, 8], [0, 12.5]]
        .map(([r, y]) => new THREE.Vector2(r, y));
      const mirror = new THREE.Mesh(
        h.ownGeo(new THREE.LatheGeometry(profile, 6)),
        h.ownMat(new THREE.MeshPhysicalMaterial({
          color: 0x879bbf, metalness: .78, roughness: .09, flatShading: true,
          clearcoat: 1, clearcoatRoughness: .06, emissive: 0x110f2c,
        })),
      );
      mirror.name = 'mirror-obelisk';
      mirror.rotation.set(-.24, .15, 0);
      mirror.position.z = -.8;
      root.add(tagPiece(mirror, def, kind));
    }
    if (kind === 'beacon') {
      const beam = makeBeaconBeam(h, def, kind, {
        color: 0xffd392, length: 18, radiusTop: .55, radiusBottom: 4.1, opacity: .3,
        sweepSpeed: .15, pos: heart, tilt: -Math.PI * .5, dimRef: dim,
      });
      root.add(beam.object);
    }
    // The light, membrane and beam move together about the anchored root.
    tagSway(root, { axis: 'y', amp: kind === 'wreck' ? .028 : .12, hz: .07 });
    tagBreath(field.group, { depth: kind === 'wreck' ? .005 : .022, hz: .15 });
    root.userData.organicParts = collectOrganic(root);
    h.session.organicRoots.push(root);
    return root;
  });
}

// ===========================================================================
// 4. UNKNOWABLES — fields left behind by the fleet.
// ===========================================================================

function fieldLandmark(kind, scale) {
  return (def, h) => withPlaceRandom(() => {
    const field = makePlaceField('unknowables-' + kind, sculpts[kind], scale);
    const dim = h.registerDimmable(def.id, 'visited');
    dim.onDim.push((_, factor) => { field.power.value = factor; });
    field.group.traverse((part) => {
      tagPiece(part, def, kind);
      if (part.geometry) h.ownGeo(part.geometry);
      if (part.material) h.ownMat(part.material);
    });
    // One clock drives all layers and both tiers.
    h.addShader(field);
    h.addLod(field.updateLod);
    return field.group;
  });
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

  // The mast bites into a drifting shard of slate, with a broken ice seam.
  as.add('hull', makeCrystalGeo(7.4, 17, .38), P.basalt, { y: .7, rz: -.18 });
  as.add('hull', makeCrystalGeo(4.1, 12, .31), P.slate, { x: 3.2, y: -.9, rz: .35 });
  withoutGlobalRandom(() => {
    as.add('frost', makeCrystalGeo(1.24, 11, .32), P.frostDeep, { x: -3.4, y: -1.1, z: 3.2, rz: -.11 });
  });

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
  withoutGlobalRandom(() => {
    as.add('stone', makeCrystalGeo(4.6, 20, .32), P.basalt, { x: -2.3, y: .6, rz: .11 });
    as.add('stone', makeCrystalGeo(3.9, 14, .38), P.slate, { x: 2.9, y: .5, z: .5, rz: -.16 });
    as.add('frost', makeCrystalGeo(1.48, 16, .37), P.frostDeep, { x: .24, y: .7, z: 2.67, rz: .08 });
  });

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

  // The six fragments drift above and below the fracture at radius 13–17 u.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand() * 0.25;
    const dist = 13.5 + rand() * 3.5;
    as.add('stone', makeCrystalGeo(1.4 + rand() * .7, 5.5 + rand() * 4.5), i % 2 ? P.basalt : P.slate, {
      x: Math.cos(a) * dist,
      y: 3.2 + 5.8 * Math.sin(a * 2),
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

  // Service pod. Corner rails follow the tank down to a recessed coupler.
  as.add('hull', cyl(4.8, 5.6, 4.4), P.steel, { y: 2.6 });
  withoutGlobalRandom(() => {
    as.add('hull', cyl(5.6, 2.05, 5.8), P.gunmetal, { y: -2.5 });
    as.add('hull', cyl(2.2, 1.72, 1.6), P.ochre, { y: -5.85 });
    as.add('trim', cyl(1.21, .7, 1.8), P.steel, { y: -7.1 });
  });
  addChamferBox(as, 'hull', 5.6, 2.8, 9.6, P.ochre, { y: 3.1 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    const x = Math.cos(a), z = Math.sin(a);
    addStrut(as, 'trim', x * 4.8, 3.8, z * 4.8, x * 6, .4, z * 6, .42, P.gunmetal);
    withoutGlobalRandom(() => {
      addStrut(as, 'trim', x * 6, .4, z * 6, x * 1.9, -5.9, z * 1.9, .33, i === 2 ? P.ochre : P.steel);
    });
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

  // Salvaged keel. Four welded stringers converge on a ship's tow eye.
  as.add('hull', cyl(4.7, 5.9, 3.2), P.gunmetal, { y: 4.1 });
  as.add('hull', cyl(5.9, 1.38, 9.4), P.steel, { y: -2.2 });
  withoutGlobalRandom(() => {
    as.add('trim', new THREE.TorusGeometry(1.57, .46, 6, 12), P.ochre, { y: -8 });
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    const x = Math.cos(a), z = Math.sin(a);
    addStrut(as, 'trim', x * 6.4, 2.5, z * 6.4, x * 3, 9.6, z * 3, .45, P.ochre);
    withoutGlobalRandom(() => {
      addStrut(as, 'trim', x * 6.4, 2.5, z * 6.4, x * 1.2, -6.8, z * 1.2, .41, P.gunmetal);
    });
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

  // Six scrap tributes on angled spars, staggered around the keel.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.2;
    const r = 11.8 + (i % 2) * 1.4;
    const mx = Math.cos(a) * r;
    const mz = Math.sin(a) * r;
    const y = 3.4 + 4.1 * Math.cos(a);
    withoutGlobalRandom(() => {
      addStrut(as, 'trim', mx * .25, 2.5, mz * .25, mx, y, mz, .36, P.gunmetal);
    });
    addStrut(as, 'trim', mx, y, mz, mx * .92, y + 3, mz * .92, .26, P.steel);
    addChamferBox(as, 'hull', 2.2, 1.6, 0.32, i % 2 ? P.ochre : P.cream, {
      x: mx * .94, y: y + 2.2, z: mz * .94, ry: -a + Math.PI * .5,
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
    wreck: animatedLandmark('wreck', buildAssemblyPlace, 3, [.63, .44, 1]),
    beacon: animatedLandmark('beacon', buildAssemblyPlace, 3.8, [.48, .29, 1]),
    monument: animatedLandmark('monument', buildAssemblyPlace, 3.7, [.32, .21, 1]),
    anomaly: animatedLandmark('anomaly', buildAssemblyPlace, 4, [.3, .25, 1]),
  }),
  congregation: Object.freeze({
    wreck: animatedLandmark('wreck', buildCongregationPlace, 3.1, [-1, .45, .87]),
    beacon: animatedLandmark('beacon', buildCongregationPlace, 3.8, [.49, .21, 1]),
    monument: animatedLandmark('monument', buildCongregationPlace, 4.2, [.34, .17, 1]),
    anomaly: animatedLandmark('anomaly', buildCongregationPlace, 3.8, [.43, .32, 1]),
  }),
  beautiful: Object.freeze({
    wreck: livingLandmark('wreck', [-7, 0, 3], 2.4, 0x7eeedc),
    beacon: livingLandmark('beacon', [0, 10, 0], 4.1, 0xffb15b),
    monument: livingLandmark('monument', [0, 0, 0], 2.65, 0xffcf94),
    anomaly: livingLandmark('anomaly', [0, 0, 0], 5.95, 0x5bfbe5),
  }),
  unknowables: Object.freeze({
    wreck: fieldLandmark('wreck', 4.6),
    beacon: fieldLandmark('beacon', 5.1),
    monument: fieldLandmark('monument', 5),
    anomaly: fieldLandmark('anomaly', 4.4),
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
  if (faction === 'hollow') {
    const template = hollowLandmarkTemplate(kind);
    if (template) {
      const direction = kind === 'anomaly' ? [.38, 1.31, 1] : [.5, .27, 1];
      return animatedLandmark(kind, k => buildHollowPlace(k, template), 1, direction)(def, h);
    }
  }
  if (faction === 'independent') {
    const template = independentLandmarkTemplate(kind);
    if (template) {
      const direction = kind === 'anomaly' ? [.19, .14, 1] : [.5, .27, 1];
      return animatedLandmark(kind, k => buildIndependentPlace(k, template), 1, direction)(def, h);
    }
  }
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
