import * as THREE from 'three';
import { getCelestialLayer } from './celestial-layer.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { resolveCelestialProfile } from './celestial-profiles.js';
import { createCosmicSkyDome } from './celestial-sky.js';

/**
 * Deep-space backdrop: layered starfield + faint ambient light.
 *
 * - Stars live on sphere shells centered on the world origin (the solar
 *   system's scale is far smaller than the shell radius, so parallax vs.
 *   the ship is negligible and the shells never need re-centering).
 * - Both layers sit inside the camera far plane (20000).
 * - Attached to ctx.scene (NOT the ship) so stars never inherit ship rotation.
 * - Wave-6 polish: each layer also gets a SUBTLE parallax response — its
 *   position accumulates a small negative fraction of ctx.ship.velocity
 *   (nearer shell moves more), reset on 'systemLoaded'. Suppressed under
 *   ctx.settings.reducedMotion (shells stay centered = base look). Rim-band
 *   sparseness (§15 designed silence): star opacity scales with the current
 *   system's band — 0 full, 1 ×0.8, 2 ×0.55 — via material opacity on band
 *   change, no rebuilds.
 * - Issue #338: the shell radius is tied to the current system's authored
 *   physical extent (starfieldScaleFor) instead of a fixed 8,000–16,000 u. The
 *   scale is applied once at init and again on 'systemLoaded' (never a layer
 *   rebuild). Stars are sizeAttenuation:false, so pixel size is unchanged;
 *   reducedMotion keeps the shells centered exactly as before.
 * - update() writes layer positions/opacity in place; zero allocations.
 */

const DRIFT_SPEED = 0.0005; // rad/s around Y — barely-there parallax life

// Issue #338: tie the starfield shell radius to the system's authored physical
// extent. "Extent" is the furthest authored content radius in the SYSTEM def
// (station, gates, hub, field edge, landmarks, clues) — the same physical
// bubble the galaxy generator validates (2,000 u after issue #340 P5a) and the
// Phase-0 baseline measured at ~1,100 u average. Planet orbit slots are
// deliberately excluded: they are a fixed 500–2,800 u table, so including them
// would pin every system to the same clamp and make the tie meaningless.
// Issue #340 (P5a): authored extents are uniformly x2 on x/z, so the reference
// doubles with them (2,200) and the 0.9–1.15 clamp still maps the same way.
//
// The 0.9–1.15 clamp keeps the backdrop stable: the inner shell never drops
// below 7,200 u (still far beyond the ~2,800 u content edge) and the outer
// shell never exceeds 18,400 u (inside the 20,000 u camera far plane).
//
// Overlap decision: at the 0.9 clamp the inner shell (7,200 u) sits inside the
// deep-field band (3,200–8,000 u). That is intentional and harmless — the
// stars are additive, sizeAttenuation:false specks whose pixel size does not
// change with the scale; deep-field silhouettes are opaque and depth-write, so
// a star behind one is occluded, and a star in front reads as a faint mote.
// Starfield positions are never read by gameplay, collision, or save code.
const EXTENT_REFERENCE = 2200;
const SCALE_MIN = 0.9;
const SCALE_MAX = 1.15;

function radialLength(position) {
  if (!Array.isArray(position)) return 0;
  return Math.hypot(position[0] ?? 0, position[1] ?? 0, position[2] ?? 0);
}

/**
 * Furthest authored content radius in a SYSTEM def. Pure data read: no THREE,
 * no allocation beyond the transient Math.hypot numbers.
 */
export function systemExtent(def) {
  if (!def) return 0;
  let extent = radialLength(def.station?.position);
  for (const gate of def.gates ?? []) extent = Math.max(extent, radialLength(gate.position));
  extent = Math.max(extent, radialLength(def.hub?.position));
  if (def.field?.center) {
    extent = Math.max(extent, radialLength(def.field.center) + (def.field.radius ?? 0));
  }
  for (const landmark of def.landmarks ?? []) extent = Math.max(extent, radialLength(landmark.position));
  for (const clue of def.clues ?? []) extent = Math.max(extent, radialLength(clue.position));
  return extent;
}

/** Uniform starfield shell scale for a SYSTEM def; clamped to 0.9–1.15. */
export function starfieldScaleFor(def) {
  const extent = systemExtent(def);
  if (!(extent > 0)) return 1;
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, extent / EXTENT_REFERENCE));
}

/** Soft circular sprite, generated once on a canvas (no external assets). */
function createStarSprite() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(
    size / 2, size / 2, 0,
    size / 2, size / 2, size / 2,
  );
  gradient.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.65)');
  gradient.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const STAR_VERTEX_SHADER = /* glsl */ `
attribute float aSize;
attribute float aMag;
attribute float aPhase;

uniform float uPixelRatio;
uniform float uOpacity;
uniform float uCutoff;
uniform float uTime;

varying vec3 vColor;
varying float vAlpha;
varying float vHero;

void main() {
  vColor = color;
  // Barren rim systems smoothly drop only the faintest background dust stars.
  float richVis = smoothstep(uCutoff, uCutoff + 0.22, aMag);
  // Subtle scintillation on bright hero stars only; frozen when uTime pauses.
  float twinkle = 1.0 + sin(uTime * 1.55 + aPhase) * (0.045 * smoothstep(0.60, 0.98, aMag));
  vAlpha = uOpacity * richVis * twinkle;
  vHero = smoothstep(0.84, 0.99, aMag);

  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = max(1.0, aSize * uPixelRatio);
}
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
precision mediump float;

uniform sampler2D uMap;

varying vec3 vColor;
varying float vAlpha;
varying float vHero;

void main() {
  if (vAlpha <= 0.002) discard;
  vec2 p = gl_PointCoord - 0.5;
  float r2 = dot(p, p);
  if (r2 > 0.25) discard;

  float core = exp(-r2 * 36.0);
  float halo = texture2D(uMap, gl_PointCoord).a * smoothstep(0.25, 0.06, r2);
  float spikeX = exp(-abs(p.y) * 32.0) * exp(-abs(p.x) * 8.0);
  float spikeY = exp(-abs(p.x) * 32.0) * exp(-abs(p.y) * 8.0);
  float gleam = (spikeX + spikeY) * 0.22 * vHero;

  float intensity = clamp(core * 0.98 + halo * 0.22 + gleam, 0.0, 1.2);
  vec3 col = mix(vColor, vec3(1.0), core * (0.34 + 0.32 * vHero));
  gl_FragColor = vec4(col, clamp(vAlpha * intensity, 0.0, 1.0));
}
`;

/**
 * Spectral O/B/A/F/G/K/M star color and power-law brightness roll.
 * Returns the raw brightness roll (0..1) so size hierarchy stays coupled
 * without drawing additional random values.
 */
function randomStarColor(target) {
  const r = Math.random();
  if (r < 0.08) target.setRGB(0.68, 0.82, 1.0);
  else if (r < 0.24) target.setRGB(0.85, 0.92, 1.0);
  else if (r < 0.56) target.setRGB(0.99, 0.99, 1.0);
  else if (r < 0.78) target.setRGB(1.0, 0.95, 0.84);
  else if (r < 0.92) target.setRGB(1.0, 0.84, 0.64);
  else target.setRGB(1.0, 0.68, 0.48);
  const b = Math.random();
  const mag = 0.24 + Math.pow(b, 2.35) * 0.92;
  target.multiplyScalar(mag);
  return b;
}

function buildStarLayer({ count, minRadius, maxRadius, size, opacity, texture }) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const mags = new Float32Array(count);
  const phases = new Float32Array(count);
  const dir = new THREE.Vector3();
  const color = new THREE.Color();
  const pixelRatio = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
    ? Math.min(window.devicePixelRatio, 2)
    : 1;

  for (let i = 0; i < count; i++) {
    dir.randomDirection();
    const radius = minRadius + Math.random() * (maxRadius - minRadius);
    positions[i * 3] = dir.x * radius;
    positions[i * 3 + 1] = dir.y * radius;
    positions[i * 3 + 2] = dir.z * radius;

    const b = randomStarColor(color);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    // Crisp pinpoint hierarchy: mostly fine dim pinpoints + sparse luminous hero stars.
    sizes[i] = size * (0.56 + Math.pow(b, 3.1) * 1.42);
    mags[i] = b;
    phases[i] = (((Math.imul(i + 1, 2654435761) >>> 0) / 4294967296)) * Math.PI * 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aMag', new THREE.BufferAttribute(mags, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX_SHADER,
    fragmentShader: STAR_FRAGMENT_SHADER,
    uniforms: {
      uMap: { value: texture },
      uPixelRatio: { value: pixelRatio },
      uOpacity: { value: opacity },
      uCutoff: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexColors: true,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false; // shell surrounds the camera; culling is wrong here
  return points;
}

// Rim-band sparseness (§15): opacity multiplier per band — the rim feels emptier.
const BAND_OPACITY = [1.0, 0.8, 0.55, 0.35, 0.22];

// Foreground velocity-dust cube: 1:1 local optic-flow motes wrapped around the
// camera so near-motion contrasts sharply against near-stationary celestial giants.
const DUST_COUNT = 260;
const DUST_BOX = 140;
const DUST_HALF = DUST_BOX * 0.5;

function makeDustRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildForegroundDust(texture) {
  let points;
  withoutGlobalRandom(() => {
    const rng = makeDustRng(0x5a17d057);
    const positions = new Float32Array(DUST_COUNT * 3);
    const colors = new Float32Array(DUST_COUNT * 3);
    const baseOffsets = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      const i3 = i * 3;
      const ox = (rng() - 0.5) * DUST_BOX;
      const oy = (rng() - 0.5) * DUST_BOX;
      const oz = (rng() - 0.5) * DUST_BOX;
      baseOffsets[i3] = ox;
      baseOffsets[i3 + 1] = oy;
      baseOffsets[i3 + 2] = oz;
      positions[i3] = ox;
      positions[i3 + 1] = oy;
      positions[i3 + 2] = oz;
      const shade = 0.38 + rng() * 0.42;
      colors[i3] = shade * 0.85;
      colors[i3 + 1] = shade * 0.94;
      colors[i3 + 2] = shade;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.48,
      map: texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    points = new THREE.Points(geometry, material);
    points.name = 'space-dust';
    points.frustumCulled = false;
    points.userData.baseOffsets = baseOffsets;
  });
  return points;
}

function wrapCoord(v, center) {
  let d = v - center;
  d = ((d + DUST_HALF) % DUST_BOX + DUST_BOX) % DUST_BOX - DUST_HALF;
  return center + d;
}

export function initStarfield(ctx) {
  const texture = createStarSprite();
  const celestial = getCelestialLayer(ctx);
  const skyTarget = celestial?.scene || ctx.scene;
  // In dual-camera scaled space, place stars beyond the hero planet & distant
  // sun (far = 60,000) so celestial bodies cleanly occlude stars behind them.
  const radiusMult = celestial ? 2.6 : 1;

  const group = new THREE.Group();
  group.name = 'starfield';
  // Issue #338: shell radius follows the current system's authored extent
  // (scaled out further in dual-camera celestial space so planets occlude stars).
  group.scale.setScalar(starfieldScaleFor(ctx.systems?.[ctx.world.currentSystem]) * radiusMult);

  // Depth layers with per-layer parallax response (wave-6): the nearer
  // shell counters ship velocity more strongly. Layer positions are
  // mutated in place — no allocation, no rebuilds.
  const layers = [
    {
      // Primary layer: bright, varied stars on a near shell.
      points: buildStarLayer({
        count: 4500,
        minRadius: 8000,
        maxRadius: 9000,
        size: 2.4,
        opacity: 1.0,
        texture,
      }),
      baseOpacity: 1.0,
      parallax: celestial ? 0.0004 : 0.02,
    },
    {
      // Depth layer: farther, fainter, smaller dust of stars.
      points: buildStarLayer({
        count: 2500,
        minRadius: 12000,
        maxRadius: 16000,
        size: 1.4,
        opacity: 0.45,
        texture,
      }),
      baseOpacity: 0.45,
      parallax: celestial ? 0.00015 : 0.008,
    },
  ];
  for (let i = 0; i < layers.length; i++) group.add(layers[i].points);

  skyTarget.add(group);

  // Issue #436: per-system procedural cosmic sky dome (tilted Milky Way band,
  // dark absorption dust rifts, and volumetric nebula curtains) updated in place.
  const skyDome = withoutGlobalRandom(() => createCosmicSkyDome());
  skyDome.mesh.scale.setScalar(celestial ? 2.8 : 1);
  skyTarget.add(skyDome.mesh);

  // Foreground 1:1 velocity dust lives in the playable scene so it streaks past
  // the cockpit at true local speed against the near-stationary scaled sky.
  const dust = celestial ? buildForegroundDust(texture) : null;
  if (dust) ctx.scene.add(dust);

  let bandApplied = -1; // force the first opacity application
  let skySystemApplied = null;

  function applySkyForSystem(def) {
    if (!def) return;
    const sky = resolveCelestialProfile(def).sky;
    skyDome.applyProfile(sky);
    const richness = Number.isFinite(sky.starRichness) ? sky.starRichness : 1.0;
    // Rich core systems show all faint stars (cutoff 0); barren Verge drops dimmest ~35%.
    const cutoff = Math.max(0, Math.min(0.42, 0.78 - richness * 0.72));
    for (let i = 0; i < layers.length; i++) {
      layers[i].points.material.uniforms.uCutoff.value = cutoff;
    }
    skySystemApplied = def.id ?? null;
  }

  const initialSys = ctx.systems?.[ctx.world.currentSystem];
  applySkyForSystem(initialSys);

  return {
    update(dt) {
      const reduced = ctx.settings?.reducedMotion === true;
      if (!reduced) {
        group.rotation.y += DRIFT_SPEED * dt;
        skyDome.mesh.rotation.y += DRIFT_SPEED * dt;
        for (let i = 0; i < layers.length; i++) {
          layers[i].points.material.uniforms.uTime.value += dt;
        }
      }

      // System swap: reset parallax offsets (the old system's accumulated
      // displacement is meaningless here) and re-apply band opacity + sky profile.
      for (let i = 0; i < ctx.lastEvents.length; i++) {
        if (ctx.lastEvents[i].type === 'systemLoaded') {
          for (let j = 0; j < layers.length; j++) layers[j].points.position.set(0, 0, 0);
          bandApplied = -1;
          const destSys = ctx.systems?.[ctx.lastEvents[i].to];
          // Issue #338: retune the shells to the destination system's extent.
          group.scale.setScalar(starfieldScaleFor(destSys) * radiusMult);
          // Issue #436: retune cosmic sky dome uniforms in place (zero rebuilds).
          applySkyForSystem(destSys);
          break;
        }
      }

      // Band-aware sparseness: scale star opacity on band change only.
      const sys = ctx.systems?.[ctx.world.currentSystem];
      if (sys && sys.id !== skySystemApplied) {
        applySkyForSystem(sys);
      }
      const band = sys?.band ?? 0;
      if (band !== bandApplied) {
        bandApplied = band;
        const mult = BAND_OPACITY[band] ?? 1;
        for (let i = 0; i < layers.length; i++) {
          const op = layers[i].baseOpacity * mult;
          const mat = layers[i].points.material;
          mat.opacity = op;
          mat.uniforms.uOpacity.value = op;
        }
      }

      // Parallax: accumulate a small negative fraction of ship velocity
      // into each shell's position (offset ∝ displacement from the system
      // origin — proper, subtle backdrop parallax). reducedMotion → shells
      // stay centered, i.e. the base look.
      const vel = ctx.ship?.velocity;
      for (let i = 0; i < layers.length; i++) {
        const pts = layers[i].points;
        if (reduced || !vel) {
          if (pts.position.x !== 0 || pts.position.y !== 0 || pts.position.z !== 0) {
            pts.position.set(0, 0, 0);
          }
          continue;
        }
        pts.position.addScaledVector(vel, -layers[i].parallax * dt);
      }

      // Foreground dust wrap around live camera (zero allocations).
      if (dust) {
        const speed = ctx.ship?.speed || 0;
        const showDust = !reduced && !ctx.flags?.docked && speed > 1.5;
        dust.visible = showDust;
        if (showDust && ctx.camera) {
          const cx = ctx.camera.position.x;
          const cy = ctx.camera.position.y;
          const cz = ctx.camera.position.z;
          const attr = dust.geometry.attributes.position;
          const arr = attr.array;
          const base = dust.userData.baseOffsets;
          for (let i = 0; i < DUST_COUNT; i++) {
            const i3 = i * 3;
            arr[i3] = wrapCoord(base[i3], cx);
            arr[i3 + 1] = wrapCoord(base[i3 + 1], cy);
            arr[i3 + 2] = wrapCoord(base[i3 + 2], cz);
          }
          attr.needsUpdate = true;
          const speedT = Math.min(1, speed / 260);
          dust.material.opacity = 0.12 + 0.24 * speedT;
        }
      }
    },
  };
}
