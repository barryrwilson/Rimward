import * as THREE from 'three';
import { SYSTEMS } from '../game/state.js';
import { styleFor } from '../game/faction-style.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { resolveCelestialProfile } from './celestial-profiles.js';

/**
 * Deep field — deterministic distant scenery beyond the playable bubble
 * (issue #338, system scale/population Phase 1).
 *
 * Per-system content lives at 3,200–8,000 u from the sun (issue #340 P5a:
 * playable extent is now up to ~2,800 u, so the band starts beyond it): planet silhouettes,
 * an optional companion star, ring/megastructure silhouettes, a beacon chain
 * with distant station lights, and low-opacity nebula sprites. It is static or
 * very slowly rotating presentation only: no collision, no AI, no save data,
 * no persistent field, no ctx field. It rebuilds from SYSTEMS[to] on
 * 'systemLoaded' and disposes every geometry/material/texture it owns first
 * (the boot resource-delta guard watches scene-reachable resources).
 *
 * Budget: ≤20 draw calls and ≤30k triangles (issue #338). The build publishes
 * the measured counts on root.userData.deepfield for tests; the values are
 * derived from the objects actually added, so a traversal cannot disagree.
 *
 * reducedMotion parity: every rotation stops when
 * ctx.settings.reducedMotion is true (the scene still exists; it is static).
 *
 * Determinism: content is driven by a mulberry32 stream seeded from
 * def.worldSeed; no Math.random, no wall-clock input. A given system rebuilds
 * identically run-to-run. update() allocates nothing.
 */

// Issue #340 (P5a): playable extent is up to ~2,800 u on x/z; the deep-field
// band starts at 3,200 u so it stays outside the playable bubble.
const BAND_MIN = 3200;
const BAND_MAX = 8000;
const RNG_SALT = 0x9e370000;

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tinted(hex, mult) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(mult);
  return c;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * One soft multi-lobe cloudy wisp sprite texture shared by every additive
 * sprite/point in the build (companion star + beacon lights + nebulae).
 * White so each material's color owns the hue; keeps per-build texture count
 * at one (counts.textures === 1) for deduped single-shot disposal.
 */
function makeSoftTexture() {
  const size = 128;
  const half = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const wispRng = makeRng(0x6e3b1a77);

  // Organic multi-lobe cloud puffs strictly bounded inside the circle (zero edge seam).
  const lobeCount = 8;
  for (let i = 0; i < lobeCount; i++) {
    const angle = (i / lobeCount) * Math.PI * 2 + (wispRng() - 0.5) * 0.55;
    const offset = half * (0.14 + wispRng() * 0.24);
    const cx = half + Math.cos(angle) * offset;
    const cy = half + Math.sin(angle) * offset;
    const maxR = Math.max(10, half * 0.94 - Math.hypot(cx - half, cy - half));
    const r = maxR * (0.68 + wispRng() * 0.30);
    const peak = 0.14 + wispRng() * 0.12;
    const lobe = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    lobe.addColorStop(0.0, `rgba(255,255,255,${peak.toFixed(3)})`);
    lobe.addColorStop(0.45, `rgba(255,255,255,${(peak * 0.42).toFixed(3)})`);
    lobe.addColorStop(0.82, `rgba(255,255,255,${(peak * 0.08).toFixed(3)})`);
    lobe.addColorStop(1.0, 'rgba(255,255,255,0)');
    g.fillStyle = lobe;
    g.fillRect(0, 0, size, size);
  }

  // Crisp centered luminous core so beacon lights and companion stars stay centered.
  const core = g.createRadialGradient(half, half, 0, half, half, half * 0.62);
  core.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  core.addColorStop(0.22, 'rgba(255,255,255,0.46)');
  core.addColorStop(0.54, 'rgba(255,255,255,0.12)');
  core.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Actual triangles in a geometry, matching a renderer traversal count. */
function triangleCount(geometry) {
  if (!geometry) return 0;
  if (geometry.index) return geometry.index.count / 3;
  return (geometry.attributes.position?.count ?? 0) / 3;
}

/** Remove the subtree from the scene and dispose every owned resource once. */
function disposeObject(root) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat) continue;
      materials.add(mat);
      for (const key of Object.keys(mat)) {
        const value = mat[key];
        if (value && value.isTexture) textures.add(value);
      }
    }
  });
  for (const geo of geometries) geo.dispose();
  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  root.parent?.remove(root);
}

/** Random point in the deep-field band: sparse, mostly near the ecliptic. */
function placeInBand(rng, min, max) {
  const angle = rng() * Math.PI * 2;
  const dist = min + rng() * (max - min);
  const elev = (rng() - 0.5) * 0.5;
  return new THREE.Vector3(
    Math.cos(angle) * dist,
    Math.sin(elev) * dist * 0.25,
    Math.sin(angle) * dist,
  );
}

/**
 * Planet silhouette with baked crescent terminator & atmospheric Fresnel rim.
 * Vertex colors are lit against the system's resolved celestial `sunDir` so
 * distant worlds blend seamlessly with the scaled-space celestial planets
 * while staying one MeshBasicMaterial draw call (no lights, no PBR, no
 * per-frame work).
 */
function systemOuterExtent(def) {
  let ext = 2800;
  const check = (p, pad = 0) => {
    if (!Array.isArray(p) || p.length < 3) return;
    const d = Math.hypot(p[0] || 0, p[1] || 0, p[2] || 0) + pad;
    if (Number.isFinite(d) && d > ext) ext = d;
  };
  if (def?.station?.position) check(def.station.position, 800);
  if (def?.hub?.position) check(def.hub.position, 400);
  if (def?.field?.center) check(def.field.center, def.field.radius || 0);
  for (const g of def?.gates ?? []) check(g?.position, 400);
  for (const lm of def?.landmarks ?? []) check(lm?.position, 400);
  for (const r of def?.regions ?? []) check(r?.center, r?.radius || 0);
  return ext;
}

function buildPlanetSilhouette(rng, style, index, sunDir, atmoHex, sunsetHex, bandMin, bandMax, scaleFactor) {
  const radius = (90 + rng() * 210) * scaleFactor;
  const geometry = new THREE.SphereGeometry(radius, 24, 18);
  const position = placeInBand(rng, bandMin, Math.min(bandMax, bandMin + (bandMax - bandMin) * 0.78));
  const initialRotY = rng() * Math.PI * 2;

  // Transform sun & view vectors into the sphere's rotated local frame so the
  // lit crescent and atmospheric rim align with the system's celestial star.
  const cosR = Math.cos(-initialRotY);
  const sinR = Math.sin(-initialRotY);
  const localSun = new THREE.Vector3(
    sunDir.x * cosR + sunDir.z * sinR,
    sunDir.y,
    -sunDir.x * sinR + sunDir.z * cosR,
  ).normalize();
  const toCam = new THREE.Vector3(-position.x, -position.y, -position.z).normalize();
  const localView = new THREE.Vector3(
    toCam.x * cosR + toCam.z * sinR,
    toCam.y,
    -toCam.x * sinR + toCam.z * cosR,
  ).normalize();

  const baseHex = index % 2 === 0
    ? (style?.hull ?? 0x6a7076)
    : (style?.planetTint ?? style?.accent ?? 0x9aa7b8);
  const base = tinted(baseHex, 0.34 + rng() * 0.22);
  const atmo = new THREE.Color(atmoHex);
  const sunset = new THREE.Color(sunsetHex);

  const normals = geometry.attributes.normal;
  const colors = new Float32Array(normals.count * 3);
  const n = new THREE.Vector3();
  for (let i = 0; i < normals.count; i++) {
    n.fromBufferAttribute(normals, i);
    const ndotl = n.dot(localSun);
    const lit = smoothstep(-0.14, 0.44, ndotl);
    const shade = 0.022 + 0.72 * lit;
    const term = Math.exp(-Math.pow((ndotl - 0.03) / 0.16, 2)) * 0.15;
    const ndotv = Math.max(0, n.dot(localView));
    const fresnel = Math.pow(1 - ndotv, 2.8);
    const rimGain = fresnel * smoothstep(-0.26, 0.36, ndotl) * 0.44;
    colors[i * 3 + 0] = base.r * shade + sunset.r * term + atmo.r * rimGain;
    colors[i * 3 + 1] = base.g * shade + sunset.g * term + atmo.g * rimGain;
    colors[i * 3 + 2] = base.b * shade + sunset.b * term + atmo.b * rimGain;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  );
  mesh.position.copy(position);
  mesh.rotation.y = initialRotY;
  mesh.frustumCulled = true; // static world-space body; cull like any scenery
  return { mesh, radius, triangles: triangleCount(geometry) };
}

/**
 * Sleek translucent orbital megastructure arc with vertex-colored radial and
 * azimuthal starlight falloff (replaces harsh flat opaque toruses).
 */
function buildRingSilhouette(rng, baseHex, highlightHex) {
  const ringRadius = 120 + rng() * 260;
  const tubeRadius = 1.3 + rng() * 2.9;
  const geometry = new THREE.TorusGeometry(ringRadius, tubeRadius, 6, 64);

  const baseColor = tinted(baseHex, 0.32 + rng() * 0.14);
  const glintColor = tinted(highlightHex, 0.56 + rng() * 0.18);
  const glintAngle = rng() * Math.PI * 2;

  const posAttr = geometry.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const theta = Math.atan2(y, x);
    const arc = 0.5 + 0.5 * Math.cos(theta - glintAngle);
    const azFalloff = 0.08 + 0.92 * Math.pow(arc, 2.1);
    const r = Math.hypot(x, y);
    const radialNorm = Math.min(1, Math.abs(r - ringRadius) / Math.max(0.5, tubeRadius));
    const radialFalloff = 0.62 + 0.38 * (1 - radialNorm);
    const glintMix = Math.pow(arc, 3.2) * 0.65;
    const gain = azFalloff * radialFalloff;
    colors[i * 3 + 0] = (baseColor.r + (glintColor.r - baseColor.r) * glintMix) * gain;
    colors[i * 3 + 1] = (baseColor.g + (glintColor.g - baseColor.g) * glintMix) * gain;
    colors[i * 3 + 2] = (baseColor.b + (glintColor.b - baseColor.b) * glintMix) * gain;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const ring = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.32 + rng() * 0.14,
      depthWrite: false,
    }),
  );
  return ring;
}

export function initDeepField(ctx) {
  let root = null;
  const spinners = []; // { mesh, speed } — slow silhouette rotation only

  function build(def) {
    // Scene construction consumes global Math.random via THREE UUIDs; keep the
    // harness's seeded content stream byte-identical (issue #338).
    withoutGlobalRandom(() => {
    root = new THREE.Group();
    root.name = 'deepfield';
    root.position.copy(ctx.config.world.sunPosition);
    ctx.scene.add(root);

    const rng = makeRng(RNG_SALT + ((def.worldSeed | 0) >>> 0));
    const style = styleFor(def.faction);
    const profile = resolveCelestialProfile(def);
    const sunDir = new THREE.Vector3(
      profile.star.sunDir[0],
      profile.star.sunDir[1],
      profile.star.sunDir[2],
    ).normalize();
    const accent = style?.accent ?? 0x9aa7b8;
    const glow = style?.glow ?? 0xffa54a;
    const beacon = style?.beacon ?? 0xffdca0;
    const atmoHex = profile.hero?.atmoColor ?? accent;
    const sunsetHex = profile.hero?.sunsetColor ?? glow;
    const skyPrimaryHex = profile.sky?.nebulaPrimary ?? accent;
    const skySecondaryHex = profile.sky?.nebulaSecondary ?? glow;
    const skyDensity = Number.isFinite(profile.sky?.nebulaDensity) ? profile.sky.nebulaDensity : 0.5;
    const texture = makeSoftTexture();
    const counts = {
      system: def.id,
      worldSeed: def.worldSeed,
      planets: 0,
      rings: 0,
      nebula: 0,
      beaconNodes: 0,
      stationLights: 0,
      drawCalls: 0,
      triangles: 0,
      textures: 1,
    };

    const outerExt = systemOuterExtent(def);
    const bandMin = Math.max(BAND_MIN, outerExt * 1.18);
    const bandMax = Math.max(BAND_MAX, outerExt * 1.85);
    const scaleFactor = bandMax / BAND_MAX;

    // --- 2–4 planet silhouettes -------------------------------------------
    counts.planets = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < counts.planets; i++) {
      const planet = buildPlanetSilhouette(rng, style, i, sunDir, atmoHex, sunsetHex, bandMin, bandMax, scaleFactor);
      planet.mesh.name = 'deepfield-planet-' + i;
      root.add(planet.mesh);
      spinners.push({ mesh: planet.mesh, speed: 0.004 + rng() * 0.012 });
      counts.drawCalls += 1;
      counts.triangles += planet.triangles;
    }

    // --- Optional companion-star sprite -----------------------------------
    if (rng() < 0.55 || def.band >= 2) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture,
        color: tinted(profile.star?.secondaryColor ?? def.sunColor ?? 0xffe0b0, 1.0),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }));
      sprite.name = 'deepfield-companion';
      sprite.position.copy(placeInBand(rng, bandMin + (bandMax - bandMin) * 0.45, bandMax));
      sprite.scale.setScalar((220 + rng() * 380) * scaleFactor);
      sprite.frustumCulled = true;
      root.add(sprite);
      counts.drawCalls += 1;
      counts.triangles += 2;
    }

    // --- 1–2 ring / megastructure silhouettes -----------------------------
    counts.rings = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < counts.rings; i++) {
      const ring = buildRingSilhouette(
        rng,
        i % 2 ? skySecondaryHex : accent,
        i % 2 ? glow : (profile.star?.color ?? accent),
      );
      ring.name = 'deepfield-ring-' + i;
      ring.position.copy(placeInBand(rng, bandMin, bandMax * 0.9));
      ring.scale.setScalar(scaleFactor);
      ring.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      ring.frustumCulled = true;
      root.add(ring);
      counts.drawCalls += 1;
      counts.triangles += triangleCount(ring.geometry);
    }

    // --- Beacon nodes + distant station lights, ONE Points layer ----------
    // Beacon nodes and station lights share a single Points geometry/draw call
    // (issue #338). Nodes keep the collinear elevated layout from issue #350
    // without a connecting LineSegments wireframe (purely cosmetic lines in
    // space read as unexplained visual clutter).
    const beaconDir = new THREE.Vector3(
      Math.cos(rng() * Math.PI * 2), 0, Math.sin(rng() * Math.PI * 2),
    ).normalize();
    const beaconStart = bandMin + rng() * (bandMax - bandMin) * 0.15;
    const beaconEnd = bandMin + (bandMax - bandMin) * (0.55 + rng() * 0.30);
    counts.beaconNodes = 8;
    const laneElevation = (600 + rng() * 300) * scaleFactor; // issue 350: lane rides above the ecliptic
    const beaconPoints = [];
    for (let i = 0; i < counts.beaconNodes; i++) {
      const t = i / (counts.beaconNodes - 1);
      const dist = beaconStart + (beaconEnd - beaconStart) * t;
      const p = beaconDir.clone().multiplyScalar(dist);
      p.y = laneElevation;
      beaconPoints.push(p);
    }

    counts.stationLights = 6 + Math.floor(rng() * 7);
    const lightTotal = counts.beaconNodes + counts.stationLights;
    const lightPos = new Float32Array(lightTotal * 3);
    const lightCol = new Float32Array(lightTotal * 3);
    const lightColor = new THREE.Color();
    for (let i = 0; i < counts.beaconNodes; i++) {
      const node = beaconPoints[i];
      lightPos[i * 3 + 0] = node.x;
      lightPos[i * 3 + 1] = node.y;
      lightPos[i * 3 + 2] = node.z;
      lightColor.copy(tinted(beacon, 0.85 + rng() * 0.15));
      lightCol[i * 3 + 0] = lightColor.r;
      lightCol[i * 3 + 1] = lightColor.g;
      lightCol[i * 3 + 2] = lightColor.b;
    }
    for (let i = 0; i < counts.stationLights; i++) {
      const node = beaconPoints[i % beaconPoints.length];
      const jitter = 60 + rng() * 160;
      const o = (counts.beaconNodes + i) * 3;
      lightPos[o + 0] = node.x + (rng() - 0.5) * jitter;
      lightPos[o + 1] = node.y + (rng() - 0.5) * jitter;
      lightPos[o + 2] = node.z + (rng() - 0.5) * jitter;
      lightColor.copy(tinted(i % 3 === 0 ? glow : accent, 0.7 + rng() * 0.3));
      lightCol[o + 0] = lightColor.r;
      lightCol[o + 1] = lightColor.g;
      lightCol[o + 2] = lightColor.b;
    }
    const lightGeo = new THREE.BufferGeometry();
    lightGeo.setAttribute('position', new THREE.BufferAttribute(lightPos, 3));
    lightGeo.setAttribute('color', new THREE.BufferAttribute(lightCol, 3));
    const lights = new THREE.Points(lightGeo, new THREE.PointsMaterial({
      size: 16,
      sizeAttenuation: true,
      map: texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    lights.name = 'deepfield-lights';
    lights.frustumCulled = true;
    root.add(lights);
    counts.drawCalls += 1;

    // --- 3–6 low-opacity nebula sprites -----------------------------------
    counts.nebula = 3 + Math.floor(rng() * 4);
    for (let i = 0; i < counts.nebula; i++) {
      const nebColor = new THREE.Color(i % 2 ? skySecondaryHex : skyPrimaryHex);
      nebColor.lerp(new THREE.Color(i % 2 ? glow : accent), 0.25);
      const nebula = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture,
        color: nebColor,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: (0.03 + rng() * 0.05) * (0.45 + skyDensity * 0.85),
        rotation: rng() * Math.PI * 2,
        depthWrite: false,
      }));
      nebula.name = 'deepfield-nebula-' + i;
      nebula.position.copy(placeInBand(rng, bandMin * 1.1, bandMax));
      nebula.scale.setScalar((700 + rng() * 1800) * scaleFactor);
      nebula.frustumCulled = true;
      root.add(nebula);
      counts.drawCalls += 1;
      counts.triangles += 2;
    }

    root.userData.deepfield = counts;
    });
  }

  function rebuild(to) {
    disposeObject(root);
    root = null;
    spinners.length = 0;
    const def = SYSTEMS[to];
    if (!def) return;
    build(def);
  }

  function update(dt) {
    for (let i = 0; i < ctx.lastEvents.length; i++) {
      if (ctx.lastEvents[i].type === 'systemLoaded') {
        rebuild(ctx.lastEvents[i].to);
        break; // one rebuild per frame is enough
      }
    }
    if (!root) return;
    if (ctx.settings?.reducedMotion === true) return; // static under reduced motion
    root.rotation.y += 0.0015 * dt; // barely-there drift; no per-frame allocation
    for (let i = 0; i < spinners.length; i++) {
      spinners[i].mesh.rotation.y += spinners[i].speed * dt;
    }
  }

  const initial = SYSTEMS[ctx.world.currentSystem];
  if (initial) build(initial);
  return { update };
}
