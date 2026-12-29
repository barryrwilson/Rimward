import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeOrganicGlowTexture, animateOrganic, collectOrganic } from '../organic.js';
import { styleFor } from '../../game/faction-style.js';
import { weather } from '../station-detail.js';

export const TAU = Math.PI * 2;
export const DIM = 0.35;
export const EMPTY = Object.freeze([]);

export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function poiRand(id) {
  let s = (hashSeed(String(id)) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export const GEO = {
  blister: new THREE.SphereGeometry(1, 12, 10),
};

for (const g of Object.values(GEO)) g.userData = { shared: true };

let TEX_GLOW_MINT = null;
let TEX_GLOW_OPAL = null;
let TEX_INDUSTRIAL = null;

export function glowTextures() {
  if (!TEX_GLOW_MINT) {
    TEX_GLOW_MINT = makeOrganicGlowTexture('#b8ffd8', 'rgba(127,224,168,0)');
    TEX_GLOW_MINT.userData = { shared: true };
    TEX_GLOW_OPAL = makeOrganicGlowTexture('#f0e6ff', 'rgba(216,200,240,0)');
    TEX_GLOW_OPAL.userData = { shared: true };
  }
  return { mint: TEX_GLOW_MINT, opal: TEX_GLOW_OPAL };
}

export function industrialGlow() {
  if (!TEX_INDUSTRIAL) {
    TEX_INDUSTRIAL = {
      amber: makeOrganicGlowTexture('#ffc070', 'rgba(255,160,60,0)'),
      cool: makeOrganicGlowTexture('#c8e0ff', 'rgba(140,180,255,0)'),
      violet: makeOrganicGlowTexture('#8a6aff', 'rgba(100,70,200,0)'),
    };
    for (const t of Object.values(TEX_INDUSTRIAL)) t.userData = { shared: true };
  }
  return TEX_INDUSTRIAL;
}

export function tagPiece(obj, def, kind) {
  obj.userData.poiId = def.id;
  if (kind === 'clue') {
    obj.userData.poiType = 'clue';
  } else {
    obj.userData.poiType = 'landmark';
    obj.userData.kind = kind;
  }
  return obj;
}

// Share the same visit lifetime, LOD clock and survey dimming for all rigged landmarks.
export function animatedLandmark(kind, build, scale, direction) {
  return (def, h) => {
    const place = build(kind);
    const { group } = place;
    group.scale.setScalar(scale);
    group.userData.previewDirection = direction;
    group.traverse((part) => {
      tagPiece(part, def, kind);
      if (part.geometry) h.ownGeo(part.geometry);
      if (part.isInstancedMesh) h.addCleanup(() => part.dispose());
    });
    for (const material of place.materials.values()) h.ownMat(material);
    const dim = h.registerDimmable(def.id, 'visited');
    dim.onDim.push((_, factor) => { place.power.value = factor; });
    h.addAnimation(place.animate);
    h.addLod(place.updateLod);
    return group;
  };
}

export function createSession() {
  return {
    ownedMats: [],
    ownedGeos: [],
    pulse: [],
    spins: [],
    ghosts: [],
    shaders: [],
    cleanups: [],
    animations: [],
    lods: [],
    organicRoots: [],
    dimmables: [],
  };
}

export function helpersFor(session) {
  function ownMat(mat) {
    session.ownedMats.push(mat);
    return mat;
  }
  function ownGeo(geo) {
    session.ownedGeos.push(geo);
    return geo;
  }
  function registerDimmable(id, list, mats, colors) {
    const d = {
      id,
      list,
      dim: 1,
      mats: Array.isArray(mats) ? mats.slice() : [],
      colors: Array.isArray(colors) ? colors.slice() : [],
      shaders: [],
      onDim: [],
    };
    session.dimmables.push(d);
    return d;
  }
  function addPulse(mat, base, dimRef, speed, phase) {
    session.pulse.push({ mat, base, dimRef, speed, phase });
  }
  function addSpin(obj, axis, speed) {
    session.spins.push({ obj, axis, speed, base: obj.rotation[axis] });
  }
  function addGhost(mat, base, dimRef, speed, phase) {
    session.ghosts.push({ mat, base, dimRef, speed, phase });
  }
  function addShader(mat, speed = 1, dimRef = null) {
    session.shaders.push({ mat, speed, dimRef });
  }
  function addCleanup(fn) {
    if (typeof fn === 'function') session.cleanups.push(fn);
  }
  function addLod(fn) {
    if (typeof fn === 'function') session.lods.push(fn);
  }
  function addAnimation(fn) {
    session.animations.push(fn);
  }
  return {
    session, ownMat, ownGeo, registerDimmable, addPulse, addSpin, addGhost,
    addShader, addCleanup, addLod, addAnimation,
  };
}

export function disposeSession(session) {
  if (!session) return;
  if (session.cleanups) {
    for (let i = 0; i < session.cleanups.length; i++) {
      session.cleanups[i]();
    }
    session.cleanups.length = 0;
  }
  for (let i = 0; i < session.ownedMats.length; i++) {
    const m = session.ownedMats[i];
    if (!m.userData.shared) m.dispose();
  }
  for (let i = 0; i < session.ownedGeos.length; i++) {
    const g = session.ownedGeos[i];
    if (!g.userData.shared) g.dispose();
  }
}

export function applyDim(d, discovered) {
  if (!d) return;
  d.dim = discovered ? DIM : 1;
  for (let i = 0; i < d.colors.length; i++) {
    const c = d.colors[i];
    c.mat.color.copy(c.base).multiplyScalar(d.dim);
  }
  if (d.shaders) {
    for (let i = 0; i < d.shaders.length; i++) {
      const s = d.shaders[i];
      const u = s.mat?.uniforms;
      if (!u) continue;
      if (u.uDim) u.uDim.value = d.dim;
      else if (u.uOpacity && typeof s.baseOpacity === 'number') u.uOpacity.value = s.baseOpacity * d.dim;
      if (u.uIntensity && typeof s.baseIntensity === 'number') u.uIntensity.value = s.baseIntensity * d.dim;
    }
  }
  if (d.onDim) {
    for (let i = 0; i < d.onDim.length; i++) {
      d.onDim[i](discovered, d.dim);
    }
  }
}

export function tickSession(session, elapsed, reducedMotion, camera = null) {
  for (const animate of session.animations) animate(elapsed, reducedMotion);
  for (let i = 0; i < session.pulse.length; i++) {
    const p = session.pulse[i];
    p.mat.emissiveIntensity =
      p.base * p.dimRef.dim * (0.75 + 0.25 * Math.sin(elapsed * p.speed + p.phase));
  }
  if (!reducedMotion) {
    for (let i = 0; i < session.spins.length; i++) {
      const s = session.spins[i];
      s.obj.rotation[s.axis] = s.base + elapsed * s.speed;
    }
    for (let i = 0; i < session.ghosts.length; i++) {
      const g = session.ghosts[i];
      g.mat.opacity = g.base * g.dimRef.dim * (0.35 + 0.25 * Math.sin(elapsed * g.speed + g.phase));
    }
    if (session.shaders) {
      for (let i = 0; i < session.shaders.length; i++) {
        const s = session.shaders[i];
        const u = s.mat?.uniforms;
        if (u?.uTime) u.uTime.value = elapsed * s.speed;
      }
    }
  }
  if (session.shaders) {
    for (let i = 0; i < session.shaders.length; i++) {
      const s = session.shaders[i];
      if (s.dimRef && s.mat?.uniforms?.uDim) {
        s.mat.uniforms.uDim.value = s.dimRef.dim;
      }
    }
  }
  for (let i = 0; i < session.organicRoots.length; i++) {
    const parts = session.organicRoots[i].userData.organicParts;
    if (parts) animateOrganic(parts, elapsed, reducedMotion);
  }
  if (camera && session.lods) {
    for (let i = 0; i < session.lods.length; i++) {
      session.lods[i](camera);
    }
  }
}

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();

export function makeAssembler() {
  const ch = { hull: [], trim: [], emit: [], stone: [] };
  function add(channel, geo, hex, o = {}) {
    const {
      x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0,
      sx = 1, sy = 1, sz = 1,
    } = o;
    let g = geo;
    if (g.index) {
      const ni = g.toNonIndexed();
      g.dispose();
      g = ni;
    }
    if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
    if (rx || ry || rz) g.applyMatrix4(_m.makeRotationFromEuler(_e.set(rx, ry, rz)));
    if (x || y || z) g.translate(x, y, z);
    _c.setHex(hex);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r;
      col[i * 3 + 1] = _c.g;
      col[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!ch[channel]) ch[channel] = [];
    ch[channel].push(g);
  }
  function build() {
    const out = {};
    for (const k of Object.keys(ch)) {
      if (!ch[k].length) continue;
      out[k] = mergeGeometries(ch[k], false);
      for (const g of ch[k]) g.dispose();
    }
    return out;
  }
  return { add, build };
}

export function hullMat(h, { roughness = 0.72, metalness = 0.22 } = {}) {
  return h.ownMat(new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness, metalness: Math.min(metalness, 0.35),
  }));
}

export function emitMat(h, { intensity = 1.05, opacity = 1, transparent = false } = {}) {
  return h.ownMat(new THREE.MeshStandardMaterial({
    color: 0x121214,
    vertexColors: true,
    emissive: 0xffffff,
    emissiveIntensity: intensity,
    roughness: 0.42,
    metalness: 0.08,
    transparent,
    opacity,
    depthWrite: !transparent,
  }));
}

export function factionPalette(faction) {
  const st = styleFor(faction);
  return {
    hull: st.hull,
    hullDark: st.hullDark,
    trim: st.trim,
    accent: st.accent,
    glow: st.glow,
    lamp: st.beacon,
    metalness: Math.min(st.metalness ?? 0.22, 0.35),
    roughness: st.roughness ?? 0.62,
    weather: (hex, i) => weather(hex, i),
  };
}

export function makeHalo(h, def, kind, tex, scale, pos) {
  const mat = h.ownMat(new THREE.SpriteMaterial({
    map: tex, color: 0xffffff, transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  if (pos) sprite.position.copy(pos);
  tagPiece(sprite, def, kind);
  return { sprite, mat };
}

export function makeGlazeGlow(h, def, kind, tex, scale) {
  const mat = h.ownMat(new THREE.SpriteMaterial({
    map: tex, color: 0xffffff, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  tagPiece(sprite, def, kind);
  return { sprite, mat };
}

export function glazeRoot(def, kind) {
  const root = new THREE.Group();
  root.name = 'beautiful-landmark';
  root.userData.organic = true;
  tagPiece(root, def, kind);
  return root;
}

export function finishGlaze(root, colors, h) {
  h.registerDimmable(root.userData.poiId, 'visited', EMPTY, colors);
  root.userData.organicParts = collectOrganic(root);
  h.session.organicRoots.push(root);
  return root;
}

export function attachMerged(root, def, kind, geos, h, mats) {
  for (const key of Object.keys(geos)) {
    const geo = h.ownGeo(geos[key]);
    const mat = mats[key];
    if (!mat) continue;
    const mesh = new THREE.Mesh(geo, mat);
    tagPiece(mesh, def, kind);
    root.add(mesh);
  }
  return root;
}

export function markAuthored(root, def, kind) {
  tagPiece(root, def, kind);
  root.userData.authored = def.id;
  return root;
}

// ---------------------------------------------------------------------------
// Upgraded Procedural Architectural Helpers (for #437, #438 & fallbacks)
// ---------------------------------------------------------------------------

const _upAxis = new THREE.Vector3(0, 1, 0);
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDiff = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _mSub = new THREE.Matrix4();
const _eSub = new THREE.Euler();

function transformLocal(geo, o) {
  if (!o) return geo;
  const {
    x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0,
    sx = 1, sy = 1, sz = 1,
  } = o;
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  if (rx || ry || rz) geo.applyMatrix4(_mSub.makeRotationFromEuler(_eSub.set(rx, ry, rz)));
  if (x || y || z) geo.translate(x, y, z);
  return geo;
}

function makeChamferBoxGeo(w, h, d, bevel, bevelSegments = 1) {
  const minDim = Math.min(w, h, d);
  const b = Math.min(bevel ?? minDim * 0.14, minDim * 0.34);
  if (!(b > 1e-3)) return new THREE.BoxGeometry(w, h, d);
  const hw = Math.max(1e-3, (w - b * 2) * 0.5);
  const hh = Math.max(1e-3, (h - b * 2) * 0.5);
  const depth = Math.max(1e-3, d - b * 2);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: Math.max(1, bevelSegments),
    curveSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function makeStrutGeo(ax, ay, az, bx, by, bz, radius, segs = 5) {
  _vA.set(ax, ay, az);
  _vB.set(bx, by, bz);
  _vDiff.subVectors(_vB, _vA);
  const len = _vDiff.length();
  if (!(len > 1e-4)) return null;
  _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
  _qTmp.setFromUnitVectors(_upAxis, _vDiff.normalize());
  const geo = new THREE.CylinderGeometry(radius, radius, len, segs);
  _mSub.compose(_vMid, _qTmp, _vA.set(1, 1, 1));
  geo.applyMatrix4(_mSub);
  return geo;
}

/**
 * Beveled/faceted hull slab — replaces flat BoxGeometry bricks on landmarks.
 */
export function addChamferBox(as, ch, w, h, d, hex, o = {}) {
  const geo = makeChamferBoxGeo(w, h, d, o.bevel, o.bevelSegments ?? 1);
  as.add(ch, geo, hex, o);
}

/**
 * Structural rib ring / collar lying in the local XZ plane with radial brackets.
 */
export function addRibbedRing(as, ch, r, tube, ribs, hex, o = {}) {
  const nRibs = Math.max(4, ribs | 0);
  const ring = new THREE.TorusGeometry(r, tube, 6, Math.max(16, nRibs * 2));
  ring.rotateX(Math.PI * 0.5);
  as.add(ch, ring, hex, o);

  const ribHex = o.ribHex ?? hex;
  const ribW = tube * 2.55;
  const ribH = tube * 2.45;
  const ribD = Math.max(tube * 0.9, (TAU * r) / (nRibs * 5.2));
  for (let i = 0; i < nRibs; i++) {
    const th = (TAU * i) / nRibs;
    const rib = makeChamferBoxGeo(ribW, ribH, ribD, tube * 0.35, 1);
    transformLocal(rib, {
      x: Math.cos(th) * r,
      y: 0,
      z: Math.sin(th) * r,
      ry: -th,
    });
    as.add(ch, rib, ribHex, o);
  }
}

/**
 * Open diagonal-braced lattice mast rising from local y = 0 to y = height.
 */
export function addTrussTower(as, ch, height, baseW, topW, bays, hex, o = {}) {
  const nBays = Math.max(1, bays | 0);
  const legR = o.chordRadius ?? Math.max(0.08, Math.min(baseW, topW) * 0.065);
  const braceR = legR * 0.72;
  const cornersAt = (t) => {
    const hw = (baseW * (1 - t) + topW * t) * 0.5;
    const y = height * t;
    return [
      [-hw, y, -hw],
      [hw, y, -hw],
      [hw, y, hw],
      [-hw, y, hw],
    ];
  };

  const bot = cornersAt(0);
  const top = cornersAt(1);
  for (let c = 0; c < 4; c++) {
    const g = makeStrutGeo(bot[c][0], bot[c][1], bot[c][2], top[c][0], top[c][1], top[c][2], legR, 5);
    if (g) as.add(ch, g, hex, o);
  }

  for (let i = 0; i <= nBays; i++) {
    const pts = cornersAt(i / nBays);
    for (let j = 0; j < 4; j++) {
      const p0 = pts[j];
      const p1 = pts[(j + 1) % 4];
      const g = makeStrutGeo(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], braceR, 4);
      if (g) as.add(ch, g, hex, o);
    }
    if (i < nBays) {
      const next = cornersAt((i + 1) / nBays);
      for (let j = 0; j < 4; j++) {
        const j2 = (j + 1) % 4;
        const p0 = (i + j) % 2 === 0 ? pts[j] : pts[j2];
        const p1 = (i + j) % 2 === 0 ? next[j2] : next[j];
        const g = makeStrutGeo(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], braceR * 0.82, 4);
        if (g) as.add(ch, g, hex, o);
      }
    }
  }
}

/**
 * Lathe parabolic dish opening toward local +Y, complete with wall thickness,
 * tripod struts, and focal feed horn.
 */
export function addParabolicDish(as, ch, radius, depth, hex, o = {}) {
  const steps = 6;
  const thk = Math.max(0.08, radius * 0.065);
  const pts = [];
  // Inner concave profile from center to rim
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push(new THREE.Vector2(Math.max(0.02, radius * t), depth * t * t));
  }
  // Outer convex shell back to hub so dish is solid from both sides
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    pts.push(new THREE.Vector2(Math.max(0.02, radius * t + thk * 0.3), depth * t * t - thk));
  }
  const bowl = new THREE.LatheGeometry(pts, o.segments ?? 16);
  as.add(ch, bowl, hex, o);

  const hornHex = o.hornHex ?? hex;
  const focalY = depth + radius * 0.56;
  const horn = new THREE.CylinderGeometry(radius * 0.08, radius * 0.13, radius * 0.28, 8);
  transformLocal(horn, { y: focalY });
  as.add(ch, horn, hornHex, o);

  const strutR = Math.max(0.035, radius * 0.028);
  for (let k = 0; k < 3; k++) {
    const ang = (TAU * k) / 3 + 0.3;
    const rx = Math.cos(ang) * radius * 0.78;
    const rz = Math.sin(ang) * radius * 0.78;
    const g = makeStrutGeo(rx, depth * 0.62, rz, 0, focalY, 0, strutR, 4);
    if (g) as.add(ch, g, hornHex, o);
  }
}

/**
 * Tapered faceted stone/alloy monolith with stepped plinth, recessed trim bands,
 * and chamfered crown rising from local y = 0 to y = h.
 */
export function addCarvedMonolith(as, ch, w, h, d, hex, trimHex, o = {}) {
  const trim = trimHex ?? hex;
  const plinthH = h * 0.11;
  const plinth = makeChamferBoxGeo(w * 1.18, plinthH, d * 1.18, Math.min(w, d, plinthH) * 0.22, 1);
  transformLocal(plinth, { y: plinthH * 0.5 });
  as.add(ch, plinth, trim, o);

  // Stacked tapered chamfered tiers for chiseled monolith silhouette
  const tiers = 4;
  const bodyBase = plinthH * 0.9;
  const bodyH = h * 0.81;
  const tierH = bodyH / tiers;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const s = 1 - t * 0.28;
    const tw = w * s;
    const td = d * s;
    const slab = makeChamferBoxGeo(tw, tierH * 1.06, td, Math.min(tw, td) * 0.18, 1);
    transformLocal(slab, { y: bodyBase + (i + 0.5) * tierH });
    as.add(ch, slab, hex, o);

    if (i < tiers - 1) {
      const band = makeChamferBoxGeo(tw * 1.03, tierH * 0.14, td * 1.03, Math.min(tw, td) * 0.06, 1);
      transformLocal(band, { y: bodyBase + (i + 1) * tierH });
      as.add(ch, band, trim, o);
    }
  }

  // Faceted cap pyramid
  const capH = h * 0.12;
  const cap = new THREE.CylinderGeometry(Math.min(w, d) * 0.14, Math.max(w, d) * 0.44, capH, 4);
  transformLocal(cap, { y: bodyBase + bodyH + capH * 0.45, ry: Math.PI * 0.25 });
  as.add(ch, cap, hex, o);
}

/**
 * Deterministic angular hull/rock shard scatter around local origin.
 */
export function addDebrisCloud(as, ch, count, spread, hexA, hexB, rand, o = {}) {
  const rng = typeof rand === 'function' ? rand : poiRand('debris-cloud');
  const sx = Array.isArray(spread) ? spread[0] : spread;
  const sy = Array.isArray(spread) ? spread[1] : spread * 0.55;
  const sz = Array.isArray(spread) ? spread[2] : spread;
  const n = Math.max(1, count | 0);
  for (let i = 0; i < n; i++) {
    const pick = i % 3;
    let geo;
    if (pick === 0) {
      geo = makeChamferBoxGeo(0.75 + rng() * 1.2, 0.22 + rng() * 0.28, 0.55 + rng() * 0.85, 0.06, 1);
    } else if (pick === 1) {
      geo = new THREE.OctahedronGeometry(0.45 + rng() * 0.55, 0);
      geo.scale(1.3, 0.65, 0.9);
    } else {
      geo = new THREE.TetrahedronGeometry(0.45 + rng() * 0.50);
    }
    transformLocal(geo, {
      x: (rng() - 0.5) * 2 * sx,
      y: (rng() - 0.5) * 2 * sy,
      z: (rng() - 0.5) * 2 * sz,
      rx: rng() * TAU,
      ry: rng() * TAU,
      rz: rng() * TAU,
    });
    as.add(ch, geo, i % 2 === 0 ? hexA : (hexB ?? hexA), o);
  }
}

// ---------------------------------------------------------------------------
// Custom-Shader Volumetric & Lensing FX Helpers
// ---------------------------------------------------------------------------

const BEACON_BEAM_VERT = `
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewPos;
void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mvPos.xyz;
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPos;
}
`;

const BEACON_BEAM_FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
uniform float uDim;
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewPos;
void main() {
  float axial = 1.0 - clamp(vUv.y, 0.0, 1.0);
  float nearFade = smoothstep(0.0, 0.12, axial);
  float farFade = pow(max(0.0, 1.0 - axial), 1.75);
  vec3 N = normalize(vNormalView);
  vec3 V = normalize(vViewPos);
  float edge = pow(abs(dot(N, V)), 1.85);
  float shimmer = 0.88 + 0.12 * sin(axial * 14.0 - uTime * 1.4 + vUv.x * 6.28318);
  float alpha = nearFade * farFade * edge * shimmer * uOpacity * uDim;
  gl_FragColor = vec4(uColor * (1.0 + (1.0 - axial) * 0.45), alpha);
}
`;

/**
 * Volumetric additive light cone with smooth axial & Fresnel edge fade (no hard edges),
 * optional slow lighthouse sweep rotation, discovery dimming, and reducedMotion freeze.
 */
export function makeBeaconBeam(h, def, kind, {
  color = 0xffdca0,
  length = 34,
  radiusTop = 0.55,
  radiusBottom = 8.5,
  opacity = 0.34,
  sweepSpeed = 0.22,
  pos = null,
  tilt = 0.35,
  dimRef = null,
} = {}) {
  const geo = h.ownGeo(new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 24, 1, true));
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, 0, length * 0.5);

  const mat = h.ownMat(new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uDim: { value: 1 },
    },
    vertexShader: BEACON_BEAM_VERT,
    fragmentShader: BEACON_BEAM_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));

  const pivot = new THREE.Group();
  pivot.name = 'beacon-beam-pivot';
  if (pos) {
    if (Array.isArray(pos)) pivot.position.fromArray(pos);
    else pivot.position.copy(pos);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'beacon-beam';
  mesh.rotation.x = tilt;
  pivot.add(mesh);

  tagPiece(pivot, def, kind);
  tagPiece(mesh, def, kind);

  const shaderEntry = { mat, baseOpacity: opacity };
  if (dimRef?.shaders) dimRef.shaders.push(shaderEntry);
  h.addShader(mat, 1.0, dimRef);
  if (sweepSpeed) h.addSpin(pivot, 'y', sweepSpeed);

  const attachDim = (d) => {
    if (d?.shaders && !d.shaders.includes(shaderEntry)) d.shaders.push(shaderEntry);
  };

  return { object: pivot, pivot, mesh, mat, attachDim };
}

const ANOMALY_FIELD_VERT = `
varying vec3 vNormalView;
varying vec3 vViewPos;
varying vec3 vObjDir;
void main() {
  vObjDir = normalize(position);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mvPos.xyz;
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPos;
}
`;

const ANOMALY_FIELD_FRAG = `
uniform vec3 uCoreColor;
uniform vec3 uRimColor;
uniform float uOpacity;
uniform float uTime;
uniform float uDim;
varying vec3 vNormalView;
varying vec3 vViewPos;
varying vec3 vObjDir;
void main() {
  vec3 N = normalize(vNormalView);
  vec3 V = normalize(vViewPos);
  float ndotv = abs(dot(N, V));
  float fresnel = pow(max(0.0, 1.0 - ndotv), 2.1);
  float w1 = sin(vObjDir.y * 12.0 - uTime * 1.15 + vObjDir.x * 5.0);
  float w2 = cos(vObjDir.z * 10.0 + uTime * 0.85 - vObjDir.y * 6.0);
  float bands = 0.5 + 0.5 * sin((w1 + w2) * 3.2 + fresnel * 8.0 - uTime * 0.9);
  float lensRing = smoothstep(0.16, 0.74, fresnel) * (0.62 + 0.38 * bands);
  vec3 col = mix(uCoreColor, uRimColor, clamp(fresnel * 1.15, 0.0, 1.0));
  col += uRimColor * bands * 0.25;
  float alpha = clamp((lensRing + ndotv * 0.12 * bands) * uOpacity * uDim, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * Custom ShaderMaterial gravitational lensing / energy-field shell with animated
 * Fresnel interference fringes, discovery dimming, and reducedMotion freeze.
 */
export function makeAnomalyField(h, def, kind, {
  coreColor = 0x7ac8ff,
  rimColor = 0xb884ff,
  radius = 9.5,
  opacity = 0.56,
  speed = 1.0,
  pos = null,
  dimRef = null,
} = {}) {
  const geo = h.ownGeo(new THREE.SphereGeometry(radius, 28, 20));
  const mat = h.ownMat(new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(coreColor) },
      uRimColor: { value: new THREE.Color(rimColor) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uDim: { value: 1 },
    },
    vertexShader: ANOMALY_FIELD_VERT,
    fragmentShader: ANOMALY_FIELD_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'anomaly-field';
  if (pos) {
    if (Array.isArray(pos)) mesh.position.fromArray(pos);
    else mesh.position.copy(pos);
  }
  tagPiece(mesh, def, kind);

  const shaderEntry = { mat, baseOpacity: opacity };
  if (dimRef?.shaders) dimRef.shaders.push(shaderEntry);
  h.addShader(mat, speed, dimRef);

  const attachDim = (d) => {
    if (d?.shaders && !d.shaders.includes(shaderEntry)) d.shaders.push(shaderEntry);
  };

  return { object: mesh, mesh, mat, attachDim };
}

const CRYSTAL_MAT_KEY = 'rimward-landmark-crystal-fresnel-v1';

/**
 * Upgraded Fresnel crystal/glaze physical material for Clue Motes & crystalline anomalies.
 */
export function makeCrystalMat(h, {
  color = 0x9ad8ff,
  rimColor = 0xe8f6ff,
  intensity = 1.25,
  roughness = 0.14,
  metalness = 0.18,
  opacity = 0.92,
  transparent = true,
} = {}) {
  const mat = h.ownMat(new THREE.MeshPhysicalMaterial({
    color,
    emissive: rimColor,
    emissiveIntensity: intensity * 0.45,
    roughness,
    metalness,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    iridescence: 0.45,
    iridescenceIOR: 1.35,
    transparent,
    opacity,
  }));
  const rimColVec = new THREE.Color(rimColor);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCrystalRimColor = { value: rimColVec };
    shader.uniforms.uCrystalRimBoost = { value: intensity };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uCrystalRimColor;\nuniform float uCrystalRimBoost;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          float cFres = pow(max(0.0, 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)))), 2.3);
          totalEmissiveRadiance += uCrystalRimColor * (cFres * uCrystalRimBoost);
        }`,
      );
  };
  mat.customProgramCacheKey = () => CRYSTAL_MAT_KEY;
  return mat;
}
