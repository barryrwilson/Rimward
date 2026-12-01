import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Diverse star classes & exotic primary shader suite (Issue #434).
 *
 * Pure, self-contained builder module powering both live dual-camera scaled
 * space (`src/systems/solarsystem.js`) and the Models Browser preview catalog.
 *
 * Invariants:
 * - ZERO module-level `new THREE.*` allocations (0 `Math.random()` calls on import).
 * - ZERO per-frame allocations (returns `{ group, spinners, timeUniforms }` mutated in place).
 * - 100% disposable via standard scene-graph traversal (`disposeObject`).
 * - Smooth exponential/radial falloff to 0 well before quad/sprite boundaries.
 * - Headless-safe (graceful DataTexture fallback when `document` is absent).
 */

export const STAR_KINDS = Object.freeze([
  'main_sequence',
  'red_giant',
  'binary_pair',
  'white_dwarf',
  'pulsar',
  'singularity',
  'veil_locus',
]);

const DEFAULT_STAR_PROFILES = Object.freeze({
  main_sequence: Object.freeze({
    kind: 'main_sequence',
    color: 0xffe0b0,
    secondaryColor: 0xffb86c,
    angularScale: 1.0,
    az: 0.62,
    el: 0.38,
    companionOffset: Object.freeze([0, 0]),
    companionScale: 0,
    keyIntensityScale: 1.05,
  }),
  red_giant: Object.freeze({
    kind: 'red_giant',
    color: 0xff8a68,
    secondaryColor: 0xd63620,
    angularScale: 1.58,
    az: 2.12,
    el: 0.28,
    companionOffset: Object.freeze([0, 0]),
    companionScale: 0,
    keyIntensityScale: 0.96,
  }),
  binary_pair: Object.freeze({
    kind: 'binary_pair',
    color: 0xffd298,
    secondaryColor: 0x8cc8ff,
    angularScale: 0.92,
    az: -2.06,
    el: 0.34,
    companionOffset: Object.freeze([0.16, -0.07]),
    companionScale: 0.62,
    keyIntensityScale: 0.96,
  }),
  white_dwarf: Object.freeze({
    kind: 'white_dwarf',
    color: 0xdce8ff,
    secondaryColor: 0x7c72c8,
    angularScale: 0.44,
    az: 0.24,
    el: 0.16,
    companionOffset: Object.freeze([0, 0]),
    companionScale: 0,
    keyIntensityScale: 0.82,
  }),
  pulsar: Object.freeze({
    kind: 'pulsar',
    color: 0xa8e8ff,
    secondaryColor: 0x6e78ff,
    angularScale: 0.52,
    az: -0.95,
    el: 0.34,
    companionOffset: Object.freeze([0, 0]),
    companionScale: 0,
    keyIntensityScale: 0.86,
  }),
  singularity: Object.freeze({
    kind: 'singularity',
    color: 0xd8a8ff,
    secondaryColor: 0xf4b858,
    angularScale: 1.18,
    az: -1.18,
    el: 0.26,
    companionOffset: Object.freeze([0, 0]),
    companionScale: 0,
    keyIntensityScale: 0.78,
  }),
  veil_locus: Object.freeze({
    kind: 'veil_locus',
    color: 0x6fd8e8,
    secondaryColor: 0x7a5cff,
    angularScale: 0.94,
    az: 1.44,
    el: 0.32,
    companionOffset: Object.freeze([0, 0]),
    companionScale: 0,
    keyIntensityScale: 0.84,
  }),
});

const STAR_LABELS = Object.freeze({
  main_sequence: 'Main Sequence Star',
  red_giant: 'Red Giant Star',
  binary_pair: 'Binary Star Pair',
  white_dwarf: 'White Dwarf & Planetary Nebula',
  pulsar: 'Relativistic Pulsar',
  singularity: 'Event Horizon Singularity',
  veil_locus: 'Veil Locus (Unknowables)',
});

// ---------------------------------------------------------------------------
// Deterministic local helpers (zero Math.random, zero module-level THREE)
// ---------------------------------------------------------------------------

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

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dirFromAzEl(az, el) {
  const ce = Math.cos(el);
  const x = ce * Math.sin(az);
  const y = Math.sin(el);
  const z = -ce * Math.cos(az);
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function vecFromAzEl(az, el, dist) {
  const ce = Math.cos(el);
  return new THREE.Vector3(
    ce * Math.sin(az) * dist,
    Math.sin(el) * dist,
    -ce * Math.cos(az) * dist,
  );
}

function normalizeStarProfile(starProfile) {
  const rawKind = typeof starProfile === 'string'
    ? starProfile
    : starProfile?.kind;
  const kind = Object.prototype.hasOwnProperty.call(DEFAULT_STAR_PROFILES, rawKind)
    ? rawKind
    : 'main_sequence';
  const def = DEFAULT_STAR_PROFILES[kind];
  const src = (starProfile && typeof starProfile === 'object') ? starProfile : {};

  const az = Number.isFinite(src.az) ? src.az : def.az;
  const el = Number.isFinite(src.el) ? src.el : def.el;
  let sunDirArr;
  if (
    Array.isArray(src.sunDir)
    && src.sunDir.length >= 3
    && Number.isFinite(src.sunDir[0])
    && Number.isFinite(src.sunDir[1])
    && Number.isFinite(src.sunDir[2])
  ) {
    const len = Math.hypot(src.sunDir[0], src.sunDir[1], src.sunDir[2]) || 1;
    sunDirArr = [src.sunDir[0] / len, src.sunDir[1] / len, src.sunDir[2] / len];
  } else {
    sunDirArr = dirFromAzEl(az, el);
  }

  const companionOffset = (
    Array.isArray(src.companionOffset)
    && src.companionOffset.length >= 2
    && Number.isFinite(src.companionOffset[0])
    && Number.isFinite(src.companionOffset[1])
  )
    ? src.companionOffset
    : def.companionOffset;

  const companionScale = Number.isFinite(src.companionScale) && src.companionScale > 0
    ? src.companionScale
    : def.companionScale;

  return {
    kind,
    color: src.color != null ? src.color : def.color,
    secondaryColor: src.secondaryColor != null ? src.secondaryColor : def.secondaryColor,
    angularScale: Number.isFinite(src.angularScale) && src.angularScale > 0
      ? src.angularScale
      : def.angularScale,
    az,
    el,
    sunDir: sunDirArr,
    companionOffset,
    companionScale,
    keyIntensityScale: Number.isFinite(src.keyIntensityScale)
      ? src.keyIntensityScale
      : def.keyIntensityScale,
  };
}

// ---------------------------------------------------------------------------
// Shared GLSL procedural noise & billboard vertex chunks
// ---------------------------------------------------------------------------

const GLSL_NOISE_3D = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i + vec3(0.0, 0.0, 0.0)), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z
    );
  }
  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.12 + vec3(1.7, -1.3, 0.9);
      a *= 0.5;
    }
    return v;
  }
  float ridged3(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      float n = 1.0 - abs(noise3(p) * 2.0 - 1.0);
      v += a * n * n;
      p = p * 2.25 + vec3(-1.4, 2.1, 0.7);
      a *= 0.48;
    }
    return v;
  }
`;

/**
 * Camera-facing billboard vertex shader (supports arbitrary parent transforms
 * and optional camera-ward depth bias so optical flares sit in front while
 * coronal/lensing planes stay centered on the star sphere).
 */
const GLSL_BILLBOARD_VERT = /* glsl */ `
  uniform float uDepthBias;
  varying vec2 vQuad;
  void main() {
    vQuad = uv * 2.0 - 1.0;
    vec3 worldCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 camBack  = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    float sx = length(modelMatrix[0].xyz);
    float sy = length(modelMatrix[1].xyz);
    vec3 worldPos = worldCenter
      + camRight * (position.x * sx)
      + camUp    * (position.y * sy)
      + camBack  * uDepthBias;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// Soft exponential glow texture (headless-safe, zero edge clipping)
// ---------------------------------------------------------------------------

function makeSoftGlowTexture(colorHex, opts = {}) {
  const { coreMix = 0.62, secondaryHex = null } = opts;
  const base = new THREE.Color(colorHex);
  const outer = secondaryHex != null ? new THREE.Color(secondaryHex) : base;
  const coreR = base.r + (1 - base.r) * coreMix;
  const coreG = base.g + (1 - base.g) * coreMix;
  const coreB = base.b + (1 - base.b) * coreMix;

  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (g && typeof g.createRadialGradient === 'function') {
      const rgb = (r, gr, b, a) => `rgba(${(r * 255) | 0},${(gr * 255) | 0},${(b * 255) | 0},${a})`;
      const grad = g.createRadialGradient(
        size / 2, size / 2, 0,
        size / 2, size / 2, size / 2,
      );
      // Smooth exponential falloff reaching 0 alpha by r = 0.86 (well before edge).
      grad.addColorStop(0.0, rgb(coreR, coreG, coreB, 1.0));
      grad.addColorStop(0.14, rgb(coreR, coreG, coreB, 0.7));
      grad.addColorStop(0.30, rgb(base.r, base.g, base.b, 0.34));
      grad.addColorStop(0.50, rgb(outer.r * 0.9, outer.g * 0.88, outer.b * 0.86, 0.11));
      grad.addColorStop(0.70, rgb(outer.r * 0.72, outer.g * 0.7, outer.b * 0.68, 0.022));
      grad.addColorStop(0.86, rgb(outer.r * 0.5, outer.g * 0.5, outer.b * 0.5, 0.0));
      grad.addColorStop(1.0, rgb(outer.r * 0.5, outer.g * 0.5, outer.b * 0.5, 0.0));
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    }
  }

  // Headless Node fallback without DOM canvas: 32x32 smooth radial DataTexture.
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const d = Math.hypot(dx, dy);
      const fade = d >= 0.86 ? 0 : Math.pow(1 - d / 0.86, 2.6);
      const t = clamp(d * 1.3, 0, 1);
      const rr = coreR + (outer.r - coreR) * t;
      const gg = coreG + (outer.g - coreG) * t;
      const bb = coreB + (outer.b - coreB) * t;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(clamp(rr, 0, 1) * 255);
      data[idx + 1] = Math.round(clamp(gg, 0, 1) * 255);
      data[idx + 2] = Math.round(clamp(bb, 0, 1) * 255);
      data[idx + 3] = Math.round(clamp(fade, 0, 1) * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// ---------------------------------------------------------------------------
// 1. Main Sequence — Upgraded Boiling Photosphere + Coronal Streamer Shell
// ---------------------------------------------------------------------------

function makeMainSequencePhotosphereMat(colorHex, secondaryHex) {
  const base = new THREE.Color(colorHex);
  const sec = new THREE.Color(secondaryHex != null ? secondaryHex : colorHex);
  const hot = base.clone().lerp(new THREE.Color(0xfffef8), 0.82);
  const rim = base.clone().lerp(sec, 0.45).multiplyScalar(0.68);

  return new THREE.ShaderMaterial({
    uniforms: {
      uHotColor: { value: hot },
      uMidColor: { value: base },
      uRimColor: { value: rim },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHotColor;
      uniform vec3 uMidColor;
      uniform vec3 uRimColor;
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float limb = pow(max(facing, 0.001), 0.56);

        // Domain-warped multi-scale boiling granulation.
        vec3 drift = vec3(uTime * 0.032, -uTime * 0.021, uTime * 0.017);
        vec3 warp = vec3(
          noise3(vObjPos * 4.5 + drift),
          noise3(vObjPos * 4.5 - drift * 0.8 + vec3(3.1, 1.7, -2.3)),
          noise3(vObjPos * 4.5 + drift * 0.6 + vec3(-2.4, 4.2, 1.9))
        ) - 0.5;
        vec3 p = vObjPos * 7.8 + warp * 0.85 + drift;
        float gran = fbm3(p);
        float fine = noise3(vObjPos * 28.0 - vec3(0.0, uTime * 0.06, uTime * 0.03));
        float plasma = clamp(gran * 0.72 + fine * 0.28, 0.0, 1.0);

        // Active magnetic flare & faculae bright spots concentrated near mid-latitudes.
        float latD = (abs(vObjPos.y) - 0.28) * 3.2;
        float latBand = exp(-(latD * latD));
        float flareField = ridged3(vObjPos * 6.2 + warp * 0.7 - drift * 1.4);
        float flares = smoothstep(0.68, 0.94, flareField) * (0.45 + 0.55 * latBand);

        // Spectral Eddington limb darkening + subtle chromosphere edge fire.
        vec3 surf = mix(uRimColor, uMidColor, smoothstep(0.08, 0.64, limb));
        surf = mix(surf, uHotColor, smoothstep(0.28, 0.9, limb * (0.72 + 0.48 * plasma)));
        surf = mix(surf, uHotColor * 1.35, flares * 0.85);

        float chromo = pow(max(1.0 - facing, 0.0001), 3.6) * (0.45 + 0.55 * flareField);
        surf += uMidColor * chromo * 0.65;

        // HDR core bloom without blowing out limb detail.
        float hdr = mix(0.86, 2.42, limb) * (0.84 + 0.30 * plasma + 0.42 * flares);
        gl_FragColor = vec4(surf * hdr, 1.0);
      }
    `,
    depthWrite: true,
  });
}

function makeCoronalStreamerMat(colorHex, secondaryHex, opts = {}) {
  const {
    innerFrac = 0.26,
    rayCount = 11.0,
    intensity = 1.15,
    prominenceBoost = 1.0,
    depthBias = 0.0,
  } = opts;
  const colA = new THREE.Color(colorHex).lerp(new THREE.Color(0xfffaf0), 0.35);
  const colB = new THREE.Color(secondaryHex != null ? secondaryHex : colorHex);

  return new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: colA },
      uColorB: { value: colB },
      uInnerFrac: { value: innerFrac },
      uRayCount: { value: rayCount },
      uIntensity: { value: intensity },
      uProminence: { value: prominenceBoost },
      uDepthBias: { value: depthBias },
      uTime: { value: 0 },
    },
    vertexShader: GLSL_BILLBOARD_VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uInnerFrac;
      uniform float uRayCount;
      uniform float uIntensity;
      uniform float uProminence;
      uniform float uTime;
      varying vec2 vQuad;
      ${GLSL_NOISE_3D}

      void main() {
        float dist = length(vQuad);
        if (dist >= 0.98) discard;

        // Normalized distance outside the photosphere rim (0 at rim, 1 at outer fade).
        float t = clamp((dist - uInnerFrac) / max(0.92 - uInnerFrac, 0.05), 0.0, 1.0);

        // Seamless periodic 3D noise sampled on the unit circle so no seam at +-PI!
        vec2 dir = dist > 0.0001 ? vQuad / dist : vec2(1.0, 0.0);
        vec3 angCoord = vec3(dir.x, dir.y, 0.0);

        // Sweeping multi-scale radial coronal streamers flowing outward.
        float swirlA = fbm3(angCoord * (uRayCount * 0.42) + vec3(0.0, 0.0, t * 2.4 - uTime * 0.32));
        float swirlB = ridged3(angCoord * (uRayCount * 0.78) + vec3(1.8, -1.2, t * 3.8 - uTime * 0.52));
        float rays = clamp(swirlA * 0.55 + swirlB * 0.55, 0.0, 1.0);
        rays = pow(max(rays, 0.001), 1.35);

        // Arched wispy prominence loops hugging the immediate limb.
        float promNoise = ridged3(angCoord * 4.8 + vec3(0.0, 0.0, uTime * 0.22));
        float promD = (t - 0.09) * 8.5;
        float promArch = exp(-(promD * promD)) * smoothstep(0.32, 0.85, promNoise) * uProminence;

        // Smooth inner glow + radial streamer decay hitting EXACT 0 before quad edge.
        float innerBloom = exp(-t * 5.2) * 0.92;
        float rayEnv = exp(-t * 3.1) * rays * 1.15;
        float outerCut = smoothstep(0.95, 0.32, dist);
        float innerMask = smoothstep(uInnerFrac * 0.55, uInnerFrac * 1.02, dist);

        float alpha = (innerBloom + rayEnv + promArch * 0.85) * outerCut * innerMask;
        if (alpha < 0.004) discard;

        vec3 col = mix(uColorA, uColorB, clamp(t * 1.15 + (1.0 - rays) * 0.25, 0.0, 1.0));
        col += uColorA * (promArch * 0.9 + exp(-t * 9.0) * 0.45);
        gl_FragColor = vec4(col * uIntensity * alpha, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function buildMainSequence(group, profile, r, centered, spinners, timeUniforms) {
  const sunMat = makeMainSequencePhotosphereMat(profile.color, profile.secondaryColor);
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(r, 48, 36),
    sunMat,
  );
  sunMesh.name = 'celestial-sun';
  group.add(sunMesh);
  spinners.push({ mesh: sunMesh, speed: 0.0055, axis: 'y' });
  timeUniforms.push({ uniform: sunMat.uniforms.uTime, scale: 1.0 });

  // Animated radial coronal streamer billboard (centered at star -> front sphere occludes interior).
  const coronaSpan = r * (centered ? 4.4 : 6.2);
  const innerFrac = (r * 0.96) / (coronaSpan * 0.5);
  const coronaMat = makeCoronalStreamerMat(profile.color, profile.secondaryColor, {
    innerFrac,
    rayCount: 12.0,
    intensity: 1.25,
    prominenceBoost: 1.15,
    depthBias: 0.0,
  });
  const coronaQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(coronaSpan, coronaSpan, 1, 1),
    coronaMat,
  );
  coronaQuad.name = 'celestial-sun-corona';
  group.add(coronaQuad);
  timeUniforms.push({ uniform: coronaMat.uniforms.uTime, scale: 1.0 });

  // Soft outer glow halo sprite.
  const haloTex = makeSoftGlowTexture(profile.color, {
    coreMix: 0.58,
    secondaryHex: profile.secondaryColor,
  });
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: centered ? 0.36 : 0.44,
      depthWrite: false,
    }),
  );
  haloSprite.name = 'celestial-sun-halo';
  haloSprite.scale.setScalar(r * (centered ? 3.4 : 7.4));
  group.add(haloSprite);
}

// ---------------------------------------------------------------------------
// 2. Red Giant — Bloated Convective Super-Cells, Starspots & Fiery Prominences
// ---------------------------------------------------------------------------

function makeRedGiantPhotosphereMat(colorHex, secondaryHex) {
  const mid = new THREE.Color(colorHex);
  const deep = new THREE.Color(secondaryHex != null ? secondaryHex : 0xc82c16);
  const hot = mid.clone().lerp(new THREE.Color(0xffe8a6), 0.72);
  const spot = deep.clone().multiplyScalar(0.16);

  return new THREE.ShaderMaterial({
    uniforms: {
      uHotColor: { value: hot },
      uMidColor: { value: mid },
      uDeepColor: { value: deep },
      uSpotColor: { value: spot },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHotColor;
      uniform vec3 uMidColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSpotColor;
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float limb = pow(max(facing, 0.001), 0.72);

        // Colossal slow convective super-cells (low-frequency boiling plumes).
        vec3 drift = vec3(uTime * 0.016, -uTime * 0.012, uTime * 0.009);
        vec3 warp = vec3(
          fbm3(vObjPos * 2.6 + drift),
          fbm3(vObjPos * 2.6 - drift + vec3(4.1, -2.2, 1.5)),
          fbm3(vObjPos * 2.6 + drift * 0.7 + vec3(-1.8, 3.7, -3.1))
        ) - 0.5;

        float superCell = fbm3(vObjPos * 3.1 + warp * 1.15 + drift);
        float magmaVeins = ridged3(vObjPos * 5.2 + warp * 0.9 - drift * 0.8);
        float fineBoil = noise3(vObjPos * 16.0 + drift * 2.0);

        // Dark magnetic starspots (cooler sunken umbrae with bright facular rims).
        float spotField = fbm3(vObjPos * 3.8 + vec3(2.3, -1.7, 5.1) + warp * 0.55);
        float umbra = smoothstep(0.35, 0.19, spotField);
        float penumbra = smoothstep(0.46, 0.30, spotField) * (1.0 - umbra);
        float facula = smoothstep(0.36, 0.44, spotField) * smoothstep(0.56, 0.45, spotField);

        float heat = clamp(superCell * 0.62 + magmaVeins * 0.32 + fineBoil * 0.14, 0.0, 1.0);
        vec3 surf = mix(uDeepColor, uMidColor, smoothstep(0.18, 0.68, heat * (0.55 + 0.55 * limb)));
        surf = mix(surf, uHotColor, smoothstep(0.56, 0.92, heat * limb + facula * 0.45));
        surf = mix(surf, uSpotColor, umbra * 0.82 + penumbra * 0.38);

        // Thick glowing crimson chromosphere rim.
        float rimFire = pow(max(1.0 - facing, 0.0001), 2.8) * (0.5 + 0.7 * magmaVeins);
        surf += mix(uDeepColor, uMidColor, 0.5) * rimFire * 1.1;

        float hdr = mix(0.76, 1.95, limb) * (0.78 + 0.36 * heat) * (1.0 - umbra * 0.48);
        gl_FragColor = vec4(surf * hdr, 1.0);
      }
    `,
    depthWrite: true,
  });
}

function makeRedGiantProminenceShellMat(colorHex, secondaryHex) {
  const hot = new THREE.Color(colorHex);
  const deep = new THREE.Color(secondaryHex != null ? secondaryHex : 0xc82c16);

  return new THREE.ShaderMaterial({
    uniforms: {
      uHotColor: { value: hot },
      uDeepColor: { value: deep },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHotColor;
      uniform vec3 uDeepColor;
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float ndv = abs(dot(n, v));
        // Soft atmospheric shell peaking near the limb and vanishing softly outward.
        float limbBell = pow(max(ndv, 0.001), 1.45) * smoothstep(0.0, 0.45, ndv) * smoothstep(0.96, 0.28, ndv);
        float turb = ridged3(vObjPos * 5.8 + vec3(uTime * 0.08, -uTime * 0.06, uTime * 0.05));
        float billows = fbm3(vObjPos * 3.4 - vec3(0.0, uTime * 0.04, uTime * 0.05));
        float plume = clamp(turb * 0.65 + billows * 0.45, 0.0, 1.0);

        float alpha = limbBell * smoothstep(0.25, 0.88, plume) * 0.85;
        if (alpha < 0.005) discard;
        vec3 col = mix(uDeepColor, uHotColor, smoothstep(0.35, 0.85, plume));
        gl_FragColor = vec4(col * 1.45 * alpha, alpha);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function buildRedGiant(group, profile, r, centered, spinners, timeUniforms) {
  const giantR = centered ? r * 1.15 : r;
  const sunMat = makeRedGiantPhotosphereMat(profile.color, profile.secondaryColor);
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(giantR, 52, 38),
    sunMat,
  );
  sunMesh.name = 'celestial-sun';
  group.add(sunMesh);
  spinners.push({ mesh: sunMesh, speed: 0.0022, axis: 'y' });
  timeUniforms.push({ uniform: sunMat.uniforms.uTime, scale: 0.65 });

  // Bloated fiery prominence shell hugging the outer photosphere.
  const promShellMat = makeRedGiantProminenceShellMat(profile.color, profile.secondaryColor);
  const promShell = new THREE.Mesh(
    new THREE.SphereGeometry(giantR * 1.15, 44, 32),
    promShellMat,
  );
  promShell.name = 'celestial-red-giant-prominences';
  group.add(promShell);
  spinners.push({ mesh: promShell, speed: -0.0014, axis: 'y' });
  timeUniforms.push({ uniform: promShellMat.uniforms.uTime, scale: 0.75 });

  // Warm billowing red-amber coronal plumes.
  const coronaSpan = giantR * (centered ? 3.8 : 5.4);
  const innerFrac = (giantR * 0.96) / (coronaSpan * 0.5);
  const coronaMat = makeCoronalStreamerMat(profile.color, profile.secondaryColor, {
    innerFrac,
    rayCount: 8.5,
    intensity: 1.1,
    prominenceBoost: 1.45,
    depthBias: 0.0,
  });
  const coronaQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(coronaSpan, coronaSpan, 1, 1),
    coronaMat,
  );
  coronaQuad.name = 'celestial-sun-corona';
  group.add(coronaQuad);
  timeUniforms.push({ uniform: coronaMat.uniforms.uTime, scale: 0.55 });

  // Warm crimson-amber outer halo.
  const haloTex = makeSoftGlowTexture(profile.color, {
    coreMix: 0.42,
    secondaryHex: profile.secondaryColor,
  });
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: centered ? 0.38 : 0.46,
      depthWrite: false,
    }),
  );
  haloSprite.name = 'celestial-sun-halo';
  haloSprite.scale.setScalar(giantR * (centered ? 3.1 : 6.2));
  group.add(haloSprite);
}

// ---------------------------------------------------------------------------
// 3. Binary Pair — Primary + Companion + Luminous Curved Tidal Plasma Bridge
// ---------------------------------------------------------------------------

function makeTidalBridgeMat(colorA, colorB, opacityScale = 1.0, pinchRadius = 0.0) {
  const cA = new THREE.Color(colorA);
  const cB = new THREE.Color(colorB);
  const hot = cA.clone().lerp(cB, 0.5).lerp(new THREE.Color(0xffffff), 0.65);

  return new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: cA },
      uColorB: { value: cB },
      uHotColor: { value: hot },
      uOpacity: { value: opacityScale },
      uPinchRadius: { value: pinchRadius },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uPinchRadius;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        // Pinch the tidal stream smoothly toward the L1 Lagrange midpoint.
        float pinch = sin(uv.x * 3.14159265) * uPinchRadius;
        vec3 pinched = position - normal * pinch;
        vec4 worldPos = modelMatrix * vec4(pinched, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uHotColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        // Soft volumetric cylindrical edge falloff (no hard tube edges!).
        float edge = pow(max(abs(dot(n, v)), 0.001), 1.45);
        // Smooth fade into both stellar coronas at the endpoints.
        float endFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);

        // Helical plasma filaments racing from primary to companion.
        float theta = vUv.y * 6.2831853;
        vec3 flowP = vec3(
          cos(theta) * 1.4,
          sin(theta) * 1.4,
          vUv.x * 5.5 - uTime * 1.15
        );
        float strandA = ridged3(flowP);
        float strandB = fbm3(flowP * 1.8 + vec3(0.0, 0.0, -uTime * 0.65));
        float helix = 0.5 + 0.5 * sin(theta * 3.0 + vUv.x * 11.0 - uTime * 2.4);
        float filament = clamp(strandA * 0.52 + strandB * 0.34 + helix * 0.24, 0.0, 1.0);

        float core = smoothstep(0.32, 0.92, filament);
        vec3 col = mix(uColorA, uColorB, smoothstep(0.15, 0.85, vUv.x));
        col = mix(col, uHotColor, core * 0.65 * edge);

        float alpha = edge * endFade * (0.26 + 0.74 * core) * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col * (1.25 + 0.95 * core) * alpha, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function buildBinaryPair(group, profile, r, centered, dist, sunPos, spinners, timeUniforms) {
  const compScale = clamp(profile.companionScale > 0 ? profile.companionScale : 0.62, 0.42, 0.8);
  const rPrimary = centered ? r * 0.82 : r;
  const rComp = rPrimary * compScale;

  // Primary star at local (0, 0, 0).
  const primMat = makeMainSequencePhotosphereMat(profile.color, profile.secondaryColor);
  const primMesh = new THREE.Mesh(new THREE.SphereGeometry(rPrimary, 44, 32), primMat);
  primMesh.name = 'celestial-sun';
  group.add(primMesh);
  spinners.push({ mesh: primMesh, speed: 0.0055, axis: 'y' });
  timeUniforms.push({ uniform: primMat.uniforms.uTime, scale: 1.0 });

  const primCoronaSpan = rPrimary * (centered ? 3.8 : 5.6);
  const primCoronaMat = makeCoronalStreamerMat(profile.color, profile.secondaryColor, {
    innerFrac: (rPrimary * 0.96) / (primCoronaSpan * 0.5),
    rayCount: 10.0,
    intensity: 1.15,
    prominenceBoost: 1.0,
  });
  const primCorona = new THREE.Mesh(
    new THREE.PlaneGeometry(primCoronaSpan, primCoronaSpan, 1, 1),
    primCoronaMat,
  );
  primCorona.name = 'celestial-sun-corona';
  group.add(primCorona);
  timeUniforms.push({ uniform: primCoronaMat.uniforms.uTime, scale: 1.0 });

  const primHaloTex = makeSoftGlowTexture(profile.color, { coreMix: 0.56 });
  const primHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: primHaloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: centered ? 0.34 : 0.42,
      depthWrite: false,
    }),
  );
  primHalo.name = 'celestial-sun-halo';
  primHalo.scale.setScalar(rPrimary * (centered ? 3.0 : 6.8));
  group.add(primHalo);

  // Companion position in assembly-local coordinates.
  let compLocal;
  if (centered) {
    compLocal = new THREE.Vector3(rPrimary * 2.42, -rPrimary * 0.42, -rPrimary * 0.28);
  } else {
    const rawOff = profile.companionOffset || [0.16, -0.07];
    const dAz = Math.abs(rawOff[0]) < 0.03 ? 0.16 : rawOff[0];
    const dEl = rawOff[1];
    const compWorld = vecFromAzEl(profile.az + dAz, profile.el + dEl, dist * 1.02);
    compLocal = compWorld.sub(sunPos);
    const sep = compLocal.length();
    const minSep = (rPrimary + rComp) * 1.55;
    const maxSep = rPrimary * 6.8;
    if (sep < 0.001) {
      compLocal.set(minSep, -rPrimary * 0.4, 0);
    } else if (sep < minSep) {
      compLocal.multiplyScalar(minSep / sep);
    } else if (sep > maxSep) {
      compLocal.multiplyScalar(maxSep / sep);
    }
  }

  // Companion star.
  const compMat = makeMainSequencePhotosphereMat(profile.secondaryColor, profile.color);
  const compMesh = new THREE.Mesh(new THREE.SphereGeometry(rComp, 36, 26), compMat);
  compMesh.name = 'celestial-sun-companion';
  compMesh.position.copy(compLocal);
  group.add(compMesh);
  spinners.push({ mesh: compMesh, speed: -0.0085, axis: 'y' });
  timeUniforms.push({ uniform: compMat.uniforms.uTime, scale: 1.25 });

  const compCoronaSpan = rComp * (centered ? 3.8 : 5.4);
  const compCoronaMat = makeCoronalStreamerMat(profile.secondaryColor, profile.color, {
    innerFrac: (rComp * 0.96) / (compCoronaSpan * 0.5),
    rayCount: 9.0,
    intensity: 1.1,
    prominenceBoost: 0.9,
  });
  const compCorona = new THREE.Mesh(
    new THREE.PlaneGeometry(compCoronaSpan, compCoronaSpan, 1, 1),
    compCoronaMat,
  );
  compCorona.name = 'celestial-sun-companion-corona';
  compCorona.position.copy(compLocal);
  group.add(compCorona);
  timeUniforms.push({ uniform: compCoronaMat.uniforms.uTime, scale: 1.2 });

  const compHaloTex = makeSoftGlowTexture(profile.secondaryColor, { coreMix: 0.56 });
  const compHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: compHaloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: centered ? 0.32 : 0.4,
      depthWrite: false,
    }),
  );
  compHalo.name = 'celestial-sun-companion-halo';
  compHalo.position.copy(compLocal);
  compHalo.scale.setScalar(rComp * (centered ? 2.9 : 5.4));
  group.add(compHalo);

  // Luminous curved tidal plasma / corona bridge connecting the two stars.
  const axis = compLocal.clone().normalize();
  const refUp = Math.abs(axis.y) > 0.85
    ? new THREE.Vector3(1, 0, 0)
    : new THREE.Vector3(0, 1, 0);
  const perpA = new THREE.Vector3().crossVectors(axis, refUp).normalize();
  const perpB = new THREE.Vector3().crossVectors(axis, perpA).normalize();
  const spanLen = compLocal.length();

  const p0 = axis.clone().multiplyScalar(rPrimary * 0.72);
  const p3 = compLocal.clone().addScaledVector(axis, -rComp * 0.72);
  const p1 = p0.clone().lerp(p3, 0.33)
    .addScaledVector(perpB, spanLen * 0.16)
    .addScaledVector(perpA, spanLen * 0.05);
  const p2 = p0.clone().lerp(p3, 0.67)
    .addScaledVector(perpB, -spanLen * 0.12)
    .addScaledVector(perpA, -spanLen * 0.04);

  const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
  const coreRadius = Math.min(rPrimary, rComp) * 0.24;
  const sheathRadius = coreRadius * 2.15;

  const bridgeCoreMat = makeTidalBridgeMat(profile.color, profile.secondaryColor, 0.95, coreRadius * 0.45);
  const bridgeCore = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 52, coreRadius, 14, false),
    bridgeCoreMat,
  );
  bridgeCore.name = 'celestial-binary-bridge';
  group.add(bridgeCore);
  timeUniforms.push({ uniform: bridgeCoreMat.uniforms.uTime, scale: 1.0 });

  const bridgeSheathMat = makeTidalBridgeMat(profile.secondaryColor, profile.color, 0.42, sheathRadius * 0.38);
  const bridgeSheath = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 44, sheathRadius, 14, false),
    bridgeSheathMat,
  );
  bridgeSheath.name = 'celestial-binary-bridge-sheath';
  group.add(bridgeSheath);
  timeUniforms.push({ uniform: bridgeSheathMat.uniforms.uTime, scale: 0.72 });
}

// ---------------------------------------------------------------------------
// 4. White Dwarf — Piercing Blue-White Core + Anamorphic Cross-Flare + Nebula
// ---------------------------------------------------------------------------

function makeWhiteDwarfCoreMat(colorHex, secondaryHex) {
  const core = new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.72);
  const rim = new THREE.Color(secondaryHex != null ? secondaryHex : 0x7aa4ff)
    .lerp(new THREE.Color(0x9ce2ff), 0.5);

  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: core },
      uRimColor: { value: rim },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float core = pow(max(facing, 0.001), 0.42);
        float ripple = fbm3(vObjPos * 14.0 + vec3(uTime * 0.22, -uTime * 0.18, uTime * 0.14));
        vec3 col = mix(uRimColor, uCoreColor, smoothstep(0.08, 0.72, core));
        float hdr = mix(1.35, 3.25, core) * (0.92 + 0.18 * ripple);
        gl_FragColor = vec4(col * hdr, 1.0);
      }
    `,
    depthWrite: true,
  });
}

function makeDiffractionCrossMat(colorHex, secondaryHex, depthBias) {
  const colCore = new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.78);
  const colCyan = new THREE.Color(0x7ee8ff);
  const colViolet = new THREE.Color(secondaryHex != null ? secondaryHex : 0x8d7aff);

  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: colCore },
      uCyanColor: { value: colCyan },
      uVioletColor: { value: colViolet },
      uDepthBias: { value: depthBias },
      uTime: { value: 0 },
    },
    vertexShader: GLSL_BILLBOARD_VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uCyanColor;
      uniform vec3 uVioletColor;
      uniform float uTime;
      varying vec2 vQuad;

      void main() {
        float dist = length(vQuad);
        if (dist >= 0.98) discard;

        // Slight optical roll for dramatic 4-point + anamorphic flare geometry.
        float c = 0.9962; // cos(5 deg)
        float s = 0.0872;
        vec2 p = vec2(vQuad.x * c - vQuad.y * s, vQuad.x * s + vQuad.y * c);

        // Long razor-sharp horizontal anamorphic lens streak.
        float anamorphic = exp(-abs(p.y) * 46.0) * exp(-abs(p.x) * 2.55) * 1.45;
        float anamorphicGlow = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 3.8) * 0.42;

        // Crisp 4-point astronomical diffraction cross.
        float spikeH = exp(-abs(p.y) * 36.0) * exp(-abs(p.x) * 4.4);
        float spikeV = exp(-abs(p.x) * 36.0) * exp(-abs(p.y) * 4.8) * 0.92;

        // Subtle diagonal 45-deg secondary diffraction micro-spikes.
        vec2 d45 = vec2(p.x + p.y, p.x - p.y) * 0.7071;
        float diag = (exp(-abs(d45.y) * 52.0) * exp(-abs(d45.x) * 9.0)
                    + exp(-abs(d45.x) * 52.0) * exp(-abs(d45.y) * 9.0)) * 0.32;

        // Intense piercing pinhole center bloom.
        float pinhole = exp(-dist * 9.5) * 1.35 + exp(-dist * 3.8) * 0.28;

        // Gentle crystalline shimmer.
        float shimmer = 0.93 + 0.07 * sin(uTime * 2.6 + dist * 12.0);
        float edgeCut = smoothstep(0.95, 0.42, dist);

        float energy = (anamorphic + anamorphicGlow + spikeH + spikeV + diag + pinhole) * shimmer * edgeCut;
        if (energy < 0.004) discard;

        // Spectral chromatic dispersion: white core -> electric cyan -> violet tips.
        vec3 col = mix(uCoreColor, uCyanColor, smoothstep(0.06, 0.42, dist));
        col = mix(col, uVioletColor, smoothstep(0.38, 0.85, dist));
        float alpha = clamp(energy, 0.0, 1.0);
        gl_FragColor = vec4(col * energy * 1.45, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function makePlanetaryNebulaShellMat(colorHex, secondaryHex, opacityScale = 0.65) {
  const innerCol = new THREE.Color(colorHex).lerp(new THREE.Color(0x5ef0ea), 0.55);
  const outerCol = new THREE.Color(secondaryHex != null ? secondaryHex : 0x865eff)
    .lerp(new THREE.Color(0x9c62ff), 0.45);

  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerColor: { value: innerCol },
      uOuterColor: { value: outerCol },
      uOpacity: { value: opacityScale },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float ndv = abs(dot(n, v));

        // Hollow limb-brightened ionization shell (like Helix / Ring Nebula),
        // fading softly to 0 at extreme grazing edge so no hard sphere border shows.
        float shellRing = pow(max(1.0 - ndv, 0.001), 1.75) * smoothstep(0.0, 0.24, ndv);

        // Bipolar & filamentous expanding gas knots.
        vec3 drift = vec3(uTime * 0.015, uTime * 0.01, -uTime * 0.012);
        float wisps = fbm3(vObjPos * 4.4 + drift);
        float knots = ridged3(vObjPos * 7.6 - drift * 1.4);
        float bipolar = 0.68 + 0.32 * abs(vObjPos.y);
        float gas = clamp(wisps * 0.55 + knots * 0.55, 0.0, 1.0) * bipolar;

        float alpha = shellRing * smoothstep(0.22, 0.88, gas) * uOpacity;
        if (alpha < 0.004) discard;

        vec3 col = mix(uInnerColor, uOuterColor, smoothstep(0.18, 0.78, 1.0 - ndv + wisps * 0.25));
        gl_FragColor = vec4(col * 1.35 * alpha, alpha);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function buildWhiteDwarf(group, profile, r, centered, spinners, timeUniforms) {
  // Compact piercing core (profiles already use ~0.44 angularScale in live space).
  const rCore = centered ? r * 0.36 : r;

  const coreMat = makeWhiteDwarfCoreMat(profile.color, profile.secondaryColor);
  const coreMesh = new THREE.Mesh(
    new THREE.SphereGeometry(rCore, 40, 28),
    coreMat,
  );
  coreMesh.name = 'celestial-sun';
  group.add(coreMesh);
  spinners.push({ mesh: coreMesh, speed: 0.024, axis: 'y' });
  timeUniforms.push({ uniform: coreMat.uniforms.uTime, scale: 1.3 });

  // Crisp anamorphic / 4-point diffraction cross-flare sitting in front of core.
  const flareSpan = rCore * (centered ? 7.2 : 11.5);
  const flareMat = makeDiffractionCrossMat(profile.color, profile.secondaryColor, rCore * 1.15);
  const flareQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(flareSpan, flareSpan, 1, 1),
    flareMat,
  );
  flareQuad.name = 'celestial-dwarf-flare';
  group.add(flareQuad);
  timeUniforms.push({ uniform: flareMat.uniforms.uTime, scale: 1.0 });

  // Translucent expanding planetary-nebula outer + inner wispy shells (BackSide).
  const outerNebR = rCore * (centered ? 2.75 : 4.2);
  const nebOuterMat = makePlanetaryNebulaShellMat(profile.color, profile.secondaryColor, 0.68);
  const nebOuter = new THREE.Mesh(
    new THREE.SphereGeometry(outerNebR, 44, 32),
    nebOuterMat,
  );
  nebOuter.name = 'celestial-dwarf-nebula';
  nebOuter.scale.set(1.06, 0.92, 1.04);
  group.add(nebOuter);
  spinners.push({ mesh: nebOuter, speed: 0.0045, axis: 'y' });
  timeUniforms.push({ uniform: nebOuterMat.uniforms.uTime, scale: 0.85 });

  const nebInnerMat = makePlanetaryNebulaShellMat(0x64f2f8, profile.color, 0.42);
  const nebInner = new THREE.Mesh(
    new THREE.SphereGeometry(outerNebR * 0.74, 36, 26),
    nebInnerMat,
  );
  nebInner.name = 'celestial-dwarf-nebula-inner';
  nebInner.scale.set(0.94, 1.08, 0.96);
  group.add(nebInner);
  spinners.push({ mesh: nebInner, speed: -0.0062, axis: 'y' });
  timeUniforms.push({ uniform: nebInnerMat.uniforms.uTime, scale: 1.1 });

  // Piercing compact core halo sprite.
  const haloTex = makeSoftGlowTexture(profile.color, {
    coreMix: 0.8,
    secondaryHex: profile.secondaryColor,
  });
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: centered ? 0.55 : 0.68,
      depthWrite: false,
    }),
  );
  haloSprite.name = 'celestial-sun-halo';
  haloSprite.scale.setScalar(rCore * (centered ? 4.4 : 6.8));
  group.add(haloSprite);
}

// ---------------------------------------------------------------------------
// 5. Pulsar — Neutron Core + Precessing Relativistic Jets + Equatorial Ring
// ---------------------------------------------------------------------------

function makeNeutronCoreMat(colorHex, secondaryHex) {
  const core = new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.75);
  const mag = new THREE.Color(secondaryHex != null ? secondaryHex : 0x6e78ff);

  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: core },
      uMagColor: { value: mag },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uMagColor;
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float poleHot = smoothstep(0.62, 0.96, abs(vObjPos.y));
        float pulse = 0.85 + 0.15 * sin(uTime * 7.5 + vObjPos.y * 8.0);
        float turb = ridged3(vObjPos * 10.0 + vec3(uTime * 0.45, -uTime * 0.35, 0.0));

        vec3 col = mix(uMagColor, uCoreColor, smoothstep(0.1, 0.72, facing * 0.7 + turb * 0.3));
        col = mix(col, vec3(0.95, 1.0, 1.0), poleHot * 0.85);
        float hdr = mix(1.4, 3.1, pow(max(facing, 0.001), 0.5)) * pulse * (1.0 + poleHot * 0.75);
        gl_FragColor = vec4(col * hdr, 1.0);
      }
    `,
    depthWrite: true,
  });
}

function makeRelativisticJetMat(colorHex, secondaryHex, opts = {}) {
  const { intensity = 1.35, flowSpeed = 2.6 } = opts;
  const colCore = new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.58);
  const colOuter = new THREE.Color(secondaryHex != null ? secondaryHex : 0x6e78ff);

  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: colCore },
      uOuterColor: { value: colOuter },
      uIntensity: { value: intensity },
      uFlowSpeed: { value: flowSpeed },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      uniform float uIntensity;
      uniform float uFlowSpeed;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        // Smooth volumetric beam profile — zero hard cylinder edge.
        float radialFade = pow(max(abs(dot(n, v)), 0.001), 1.65);

        // vUv.y = 0 at neutron pole base, 1 at far jet tip.
        float axial = clamp(vUv.y, 0.0, 1.0);
        float baseIn = smoothstep(0.0, 0.07, axial);
        float tipOut = pow(max(1.0 - axial, 0.0001), 1.65) * smoothstep(1.0, 0.72, axial);

        // Axial relativistic shock knots & helical synchrotron filaments.
        float theta = vUv.x * 6.2831853;
        vec3 p = vec3(
          cos(theta) * 1.6,
          sin(theta) * 1.6,
          axial * 6.5 - uTime * uFlowSpeed
        );
        float shocks = ridged3(p);
        float mist = fbm3(p * 1.7 + vec3(0.0, 0.0, -uTime * uFlowSpeed * 0.45));
        float knot = 0.5 + 0.5 * sin(axial * 18.0 - uTime * uFlowSpeed * 3.2 + theta * 2.0);
        float plasma = clamp(shocks * 0.52 + mist * 0.34 + knot * 0.24, 0.0, 1.0);

        float alpha = radialFade * baseIn * tipOut * (0.28 + 0.72 * plasma);
        if (alpha < 0.004) discard;

        vec3 col = mix(uCoreColor, uOuterColor, clamp(axial * 0.85 + (1.0 - radialFade) * 0.45, 0.0, 1.0));
        col += uCoreColor * smoothstep(0.65, 0.98, plasma) * (1.0 - axial) * 0.65;
        gl_FragColor = vec4(col * uIntensity * alpha, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function makePulsarAccretionRingMat(innerR, outerR, colorHex, secondaryHex) {
  const cHot = new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.55);
  const cCool = new THREE.Color(secondaryHex != null ? secondaryHex : 0x6e78ff);

  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uHotColor: { value: cHot },
      uCoolColor: { value: cCool },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uInnerR;
      uniform float uOuterR;
      uniform vec3 uHotColor;
      uniform vec3 uCoolColor;
      uniform float uTime;
      varying vec3 vLocalPos;
      ${GLSL_NOISE_3D}

      void main() {
        float r = length(vLocalPos.xy);
        float t = clamp((r - uInnerR) / max(uOuterR - uInnerR, 0.001), 0.0, 1.0);
        float ang = atan(vLocalPos.y, vLocalPos.x);

        // Fast differential orbital shear.
        float shear = ang - uTime * (1.9 + 2.4 * (1.0 - t)) + (1.0 - t) * 11.0;
        vec3 sp = vec3(cos(shear) * 1.5, sin(shear) * 1.5, t * 5.0 - uTime * 0.4);
        float stream = ridged3(sp);
        float wave = 0.5 + 0.5 * sin(ang * 5.0 - uTime * 3.4 + (1.0 - t) * 16.0);
        float density = clamp(stream * 0.65 + wave * 0.35, 0.0, 1.0);

        float innerHot = pow(max(1.0 - t, 0.0001), 1.9);
        float edge = smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.55, t);
        float alpha = edge * (0.24 + 0.76 * innerHot) * (0.45 + 0.55 * density);
        if (alpha < 0.004) discard;

        vec3 col = mix(uCoolColor, uHotColor, clamp(innerHot * 0.8 + density * 0.35, 0.0, 1.0));
        float hdr = mix(0.85, 2.45, innerHot) * (0.75 + 0.45 * density);
        gl_FragColor = vec4(col * hdr * alpha, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function buildPulsar(group, profile, r, centered, spinners, timeUniforms) {
  const rCore = centered ? r * 0.42 : r;

  // Precession outer pivot -> oblique magnetic axis holding core + twin jets.
  const precessGroup = new THREE.Group();
  precessGroup.name = 'celestial-pulsar-precession';
  group.add(precessGroup);
  spinners.push({ mesh: precessGroup, speed: 0.24, axis: 'y' });

  const magAxisGroup = new THREE.Group();
  magAxisGroup.name = 'celestial-pulsar-jets';
  magAxisGroup.rotation.z = 0.46;
  magAxisGroup.rotation.x = 0.22;
  precessGroup.add(magAxisGroup);

  // Blinding cyan-white neutron core.
  const coreMat = makeNeutronCoreMat(profile.color, profile.secondaryColor);
  const coreMesh = new THREE.Mesh(
    new THREE.SphereGeometry(rCore, 40, 28),
    coreMat,
  );
  coreMesh.name = 'celestial-sun';
  magAxisGroup.add(coreMesh);
  spinners.push({ mesh: coreMesh, speed: 0.35, axis: 'y' });
  timeUniforms.push({ uniform: coreMat.uniforms.uTime, scale: 1.0 });

  // Twin relativistic jet cones (outer synchrotron sheath + razor-bright inner core beam).
  const jetLen = rCore * (centered ? 5.6 : 11.2);
  // CylinderGeometry: radiusTop (y=+h/2), radiusBottom (y=-h/2).
  // With radiusBottom = narrow pole launch, radiusTop = flared beam tip, vUv.y goes 0 (pole) -> 1 (tip)!
  const outerJetGeo = new THREE.CylinderGeometry(rCore * 0.88, rCore * 0.16, jetLen, 28, 12, true);
  const innerJetGeo = new THREE.CylinderGeometry(rCore * 0.34, rCore * 0.08, jetLen * 0.88, 20, 8, true);

  const outerJetMat = makeRelativisticJetMat(profile.color, profile.secondaryColor, {
    intensity: 1.25,
    flowSpeed: 2.3,
  });
  const innerJetMat = makeRelativisticJetMat(0xe8fbff, profile.color, {
    intensity: 1.85,
    flowSpeed: 3.4,
  });
  timeUniforms.push({ uniform: outerJetMat.uniforms.uTime, scale: 1.0 });
  timeUniforms.push({ uniform: innerJetMat.uniforms.uTime, scale: 1.0 });

  for (const dirSign of [1, -1]) {
    const poleHolder = new THREE.Group();
    if (dirSign < 0) poleHolder.rotation.x = Math.PI;

    const jetOuter = new THREE.Mesh(outerJetGeo, outerJetMat);
    jetOuter.position.y = rCore * 0.85 + jetLen * 0.5;
    jetOuter.name = dirSign > 0 ? 'celestial-pulsar-jet-n' : 'celestial-pulsar-jet-s';
    poleHolder.add(jetOuter);

    const jetInner = new THREE.Mesh(innerJetGeo, innerJetMat);
    jetInner.position.y = rCore * 0.85 + jetLen * 0.44;
    poleHolder.add(jetInner);

    magAxisGroup.add(poleHolder);
  }

  // Fast-swirling hot equatorial accretion ring (fixed equatorial plane, independent of precession).
  const ringInner = rCore * 1.48;
  const ringOuter = rCore * (centered ? 3.55 : 4.2);
  const ringMat = makePulsarAccretionRingMat(ringInner, ringOuter, profile.color, profile.secondaryColor);
  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(ringInner, ringOuter, 96, 2),
    ringMat,
  );
  ringMesh.name = 'celestial-pulsar-accretion';
  ringMesh.rotation.x = Math.PI * 0.42;
  ringMesh.rotation.y = 0.24;
  group.add(ringMesh);
  timeUniforms.push({ uniform: ringMat.uniforms.uTime, scale: 1.0 });

  // Compact blinding core halo sprite.
  const haloTex = makeSoftGlowTexture(profile.color, {
    coreMix: 0.78,
    secondaryHex: profile.secondaryColor,
  });
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: centered ? 0.56 : 0.72,
      depthWrite: false,
    }),
  );
  haloSprite.name = 'celestial-sun-halo';
  haloSprite.scale.setScalar(rCore * (centered ? 4.6 : 7.6));
  group.add(haloSprite);
}

// ---------------------------------------------------------------------------
// 6. Singularity — Event Horizon + Doppler Accretion Disk + Gravitational Lensing
// ---------------------------------------------------------------------------

function makeEventHorizonMat(colorHex, secondaryHex) {
  const rim = new THREE.Color(secondaryHex != null ? secondaryHex : colorHex)
    .lerp(new THREE.Color(0xfff4d6), 0.52);

  return new THREE.ShaderMaterial({
    uniforms: {
      uRimColor: { value: rim },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uRimColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        // Pitch-black matte void with a razor-thin incandescent photon-sphere edge.
        float photonEdge = pow(max(1.0 - facing, 0.0001), 10.0) * 1.45;
        gl_FragColor = vec4(uRimColor * photonEdge, 1.0);
      }
    `,
    depthWrite: true,
  });
}

function makeDopplerAccretionDiskMat(innerR, outerR, colorA, colorB) {
  const cCool = new THREE.Color(colorA);
  const cWarm = new THREE.Color(colorB != null ? colorB : 0xf4b858);
  const cHot = cWarm.clone().lerp(new THREE.Color(0xfffaf0), 0.78);

  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uCoolColor: { value: cCool },
      uWarmColor: { value: cWarm },
      uHotColor: { value: cHot },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vWorldTangent;
      varying vec3 vViewDir;
      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        // Prograde orbital tangent in local XY plane (counter-clockwise).
        vec2 rad = length(position.xy) > 0.0001 ? normalize(position.xy) : vec2(1.0, 0.0);
        vec3 localTan = vec3(-rad.y, rad.x, 0.0);
        vWorldTangent = normalize(mat3(modelMatrix) * localTan);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uInnerR;
      uniform float uOuterR;
      uniform vec3 uCoolColor;
      uniform vec3 uWarmColor;
      uniform vec3 uHotColor;
      uniform float uTime;
      varying vec3 vLocalPos;
      varying vec3 vWorldTangent;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        float r = length(vLocalPos.xy);
        float t = clamp((r - uInnerR) / max(uOuterR - uInnerR, 0.001), 0.0, 1.0);
        float ang = atan(vLocalPos.y, vLocalPos.x);

        // Keplerian differential shear: inner orbits whirl dramatically faster.
        float omega = 1.65 / pow(max(t + 0.18, 0.18), 0.85);
        float phi = ang - uTime * omega + (1.0 - t) * 14.0;
        vec3 sp = vec3(cos(phi) * 1.6, sin(phi) * 1.6, t * 7.5 - uTime * 0.25);
        float filaments = ridged3(sp);
        float turbulence = fbm3(sp * 2.1 + vec3(2.4, -1.7, 0.9));
        float rings = 0.5 + 0.5 * sin(t * 28.0 - uTime * 1.4 + filaments * 3.5);
        float plasma = clamp(filaments * 0.52 + turbulence * 0.34 + rings * 0.24, 0.0, 1.0);

        // Relativistic Doppler beaming: approaching side (+dot) is fiercely brighter & hotter.
        float approach = dot(normalize(vWorldTangent), normalize(vViewDir));
        float dopplerBoost = pow(clamp(1.0 + approach * 0.62, 0.34, 1.72), 2.1);

        // Razor-hot inner photon/ISCO ridge fading gracefully outward to 0.
        float innerFlare = pow(max(1.0 - t, 0.0001), 2.1);
        float iscoD = (t - 0.055) * 18.0;
        float iscoRidge = exp(-(iscoD * iscoD)) * 1.15;
        float radialEnv = smoothstep(0.0, 0.055, t) * pow(max(1.0 - t, 0.0001), 1.35) * smoothstep(1.0, 0.72, t);

        float alpha = radialEnv * (0.34 + 0.66 * plasma + iscoRidge * 0.5);
        if (alpha < 0.004) discard;

        // Color shift: receding edge cooler violet/amber, approaching & inner edge white-gold.
        vec3 baseCol = mix(uCoolColor, uWarmColor, smoothstep(-0.55, 0.55, approach) * 0.55 + innerFlare * 0.55);
        vec3 col = mix(baseCol, uHotColor, clamp(innerFlare * 0.62 + iscoRidge * 0.55 + max(approach, 0.0) * 0.38, 0.0, 1.0));
        float hdr = mix(0.65, 2.15, innerFlare) * dopplerBoost * (0.68 + 0.48 * plasma + iscoRidge * 0.45);
        gl_FragColor = vec4(col * hdr * alpha, clamp(alpha * (0.7 + 0.3 * dopplerBoost), 0.0, 1.0));
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function makeGravitationalLensingHaloMat(horizonFrac, colorA, colorB) {
  const cCool = new THREE.Color(colorA);
  const cWarm = new THREE.Color(colorB != null ? colorB : 0xf4b858);
  const cHot = cWarm.clone().lerp(new THREE.Color(0xfffaf0), 0.76);

  return new THREE.ShaderMaterial({
    uniforms: {
      uHorizonFrac: { value: horizonFrac },
      uCoolColor: { value: cCool },
      uWarmColor: { value: cWarm },
      uHotColor: { value: cHot },
      uDepthBias: { value: 0.0 },
      uTime: { value: 0 },
    },
    vertexShader: GLSL_BILLBOARD_VERT,
    fragmentShader: /* glsl */ `
      uniform float uHorizonFrac;
      uniform vec3 uCoolColor;
      uniform vec3 uWarmColor;
      uniform vec3 uHotColor;
      uniform float uTime;
      varying vec2 vQuad;
      ${GLSL_NOISE_3D}

      void main() {
        float dist = length(vQuad);
        if (dist >= 0.98) discard;

        // Subtle tilted alignment matching the accretion plane.
        float c = 0.978;
        float s = 0.208;
        vec2 p = vec2(vQuad.x * c - vQuad.y * s, vQuad.x * s + vQuad.y * c);

        // Keep interior cleanly masked (event horizon sphere also depth-occludes it).
        float outsideShadow = smoothstep(uHorizonFrac * 0.94, uHorizonFrac * 1.02, dist);
        if (outsideShadow < 0.005) discard;

        float rOff = max(dist - uHorizonFrac, 0.0);
        float t = clamp(rOff / max(0.92 - uHorizonFrac, 0.05), 0.0, 1.0);
        vec2 dir = dist > 0.0001 ? p / dist : vec2(1.0, 0.0);

        // Razor-sharp Einstein photon ring right outside the shadow silhouette.
        float pr = (dist - uHorizonFrac * 1.055) / max(uHorizonFrac * 0.085, 0.001);
        float photonRing = exp(-(pr * pr)) * 1.85;

        // Warped upper & lower lensed arcs (far-side accretion disk bent over top & bottom poles).
        float polarArc = pow(max(abs(dir.y), 0.0001), 1.35);
        float upperBias = dir.y >= 0.0 ? 1.12 : 0.88;
        vec3 arcCoord = vec3(dir.x * 2.6, dir.y * 2.6, t * 4.5 - uTime * 0.55);
        float arcSwirl = ridged3(arcCoord);
        float lensedArc = exp(-t * 5.2) * (0.28 + 0.92 * polarArc) * upperBias * (0.62 + 0.58 * arcSwirl);

        // Subtle Doppler left-right brightness asymmetry matching the tilted disk.
        float doppler = 0.72 + 0.44 * clamp(-dir.x, -1.0, 1.0);

        // Delicate outer gravitational aureole fading cleanly to 0 before edge.
        float outerGlow = exp(-t * 2.8) * 0.26 * (0.75 + 0.25 * arcSwirl);
        float outerCut = smoothstep(0.95, 0.38, dist);

        float energy = (photonRing + lensedArc + outerGlow) * doppler * outsideShadow * outerCut;
        if (energy < 0.004) discard;

        vec3 col = mix(uWarmColor, uCoolColor, smoothstep(0.08, 0.72, t));
        col = mix(col, uHotColor, clamp(photonRing * 0.62 + exp(-t * 10.0) * 0.45, 0.0, 1.0));
        gl_FragColor = vec4(col * energy * 1.15, clamp(energy, 0.0, 1.0));
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function buildSingularity(group, profile, r, centered, sunDirVec, spinners, timeUniforms) {
  const rHorizon = r * 0.56;

  // Frame facing the observer so the tilted accretion disk always reads dramatically.
  const frame = new THREE.Group();
  frame.name = 'celestial-singularity-frame';
  if (!centered) {
    // Orient frame's +Z toward the player at origin (-sunDir).
    const toOrigin = sunDirVec.clone().negate();
    frame.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), toOrigin);
  }
  group.add(frame);

  // Pitch-black event horizon sphere with razor-thin photon edge.
  const horizonMat = makeEventHorizonMat(profile.color, profile.secondaryColor);
  const horizonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(rHorizon, 48, 36),
    horizonMat,
  );
  horizonMesh.name = 'celestial-sun';
  frame.add(horizonMesh);

  // Doppler-asymmetric relativistic accretion disk.
  const diskInner = rHorizon * 1.28;
  const diskOuter = rHorizon * (centered ? 3.85 : 4.45);
  const diskMat = makeDopplerAccretionDiskMat(diskInner, diskOuter, profile.color, profile.secondaryColor);
  const diskMesh = new THREE.Mesh(
    new THREE.RingGeometry(diskInner, diskOuter, 128, 4),
    diskMat,
  );
  diskMesh.name = 'celestial-singularity-disk';
  diskMesh.rotation.x = 1.28;
  diskMesh.rotation.z = 0.21;
  frame.add(diskMesh);
  timeUniforms.push({ uniform: diskMat.uniforms.uTime, scale: 1.0 });

  // Warped gravitational photon-ring lensing halo (billboarded around the black shadow).
  const lensSpan = rHorizon * (centered ? 6.2 : 7.6);
  const horizonFrac = rHorizon / (lensSpan * 0.5);
  const lensMat = makeGravitationalLensingHaloMat(horizonFrac, profile.color, profile.secondaryColor);
  const lensQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(lensSpan, lensSpan, 1, 1),
    lensMat,
  );
  lensQuad.name = 'celestial-singularity-lensing';
  frame.add(lensQuad);
  timeUniforms.push({ uniform: lensMat.uniforms.uTime, scale: 1.0 });

  // Faint translucent polar energy wisps along the accretion disk's spin axis.
  const wispLen = rHorizon * (centered ? 3.6 : 5.4);
  const wispGeo = new THREE.CylinderGeometry(rHorizon * 0.68, rHorizon * 0.18, wispLen, 20, 8, true);
  const wispMat = makeRelativisticJetMat(profile.color, profile.secondaryColor, {
    intensity: 0.34,
    flowSpeed: 0.95,
  });
  timeUniforms.push({ uniform: wispMat.uniforms.uTime, scale: 1.0 });

  const wispAxis = new THREE.Group();
  wispAxis.name = 'celestial-singularity-wisps';
  // Disk local +Z is spin axis after rotation.x=1.28, z=0.21; align cylinder Y with it.
  wispAxis.rotation.z = 0.21;
  wispAxis.rotation.x = 1.28 - Math.PI * 0.5;
  frame.add(wispAxis);

  for (const dirSign of [1, -1]) {
    const holder = new THREE.Group();
    if (dirSign < 0) holder.rotation.x = Math.PI;
    const wisp = new THREE.Mesh(wispGeo, wispMat);
    wisp.position.y = rHorizon * 0.95 + wispLen * 0.5;
    holder.add(wisp);
    wispAxis.add(holder);
  }
  spinners.push({ mesh: wispAxis, speed: 0.04, axis: 'y' });

  // Subtle ambient halo sprite framing the singularity against deep rim space.
  const haloTex = makeSoftGlowTexture(profile.color, {
    coreMix: 0.25,
    secondaryHex: profile.secondaryColor,
  });
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: centered ? 0.26 : 0.36,
      depthWrite: false,
    }),
  );
  haloSprite.name = 'celestial-sun-halo';
  haloSprite.scale.setScalar(rHorizon * (centered ? 5.6 : 8.8));
  frame.add(haloSprite);
}

// ---------------------------------------------------------------------------
// 7. Veil Locus (Unknowables) — Refractive Core + 3 Counter-Rotating Energy Arcs
//    + Floating Luminous Plasma Nodes (Unknowables Pass C DNA)
// ---------------------------------------------------------------------------

function makeVeilCoreMat(colorHex, secondaryHex) {
  const cyan = new THREE.Color(colorHex != null ? colorHex : 0x6fd8e8);
  const uv = new THREE.Color(secondaryHex != null ? secondaryHex : 0x7a5cff);
  const gold = new THREE.Color(0xfff2cc);

  return new THREE.ShaderMaterial({
    uniforms: {
      uCyanColor: { value: cyan },
      uUvColor: { value: uv },
      uGoldColor: { value: gold },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCyanColor;
      uniform vec3 uUvColor;
      uniform vec3 uGoldColor;
      uniform float uTime;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = pow(max(1.0 - facing, 0.0001), 2.4);

        // Coherent harmonic phase-interference caustics (non-thermal energy field).
        float waveA = sin(vObjPos.x * 12.0 + vObjPos.y * 9.0 + uTime * 1.1);
        float waveB = cos(vObjPos.z * 11.0 - vObjPos.y * 13.0 - uTime * 0.85);
        float caustic = ridged3(vObjPos * 5.2 + vec3(waveA * 0.28, waveB * 0.28, uTime * 0.16));
        float lattice = smoothstep(0.56, 0.94, caustic);
        float harmonic = 0.5 + 0.5 * sin(uTime * 1.8 + facing * 8.0 + caustic * 4.5);

        // Ultraviolet core -> electric-cyan mid -> incandescent white-gold crests & limb.
        vec3 col = mix(uUvColor * 0.85, uCyanColor, smoothstep(0.15, 0.85, harmonic * 0.65 + facing * 0.35));
        col = mix(col, uGoldColor, clamp(lattice * 0.65 + fresnel * 0.72, 0.0, 1.0));

        // Center lensing bright focus + sharp refractive Fresnel rim.
        float coreFocus = pow(max(facing, 0.001), 2.2) * 0.75;
        float hdr = 0.95 + coreFocus * 1.25 + lattice * 0.85 + fresnel * 1.65;
        gl_FragColor = vec4(col * hdr, 1.0);
      }
    `,
    depthWrite: true,
  });
}

function makeVeilEnergyArcMat(colorA, colorB, arcCount, phaseOffset) {
  const cA = new THREE.Color(colorA);
  const cB = new THREE.Color(colorB);
  const cGold = new THREE.Color(0xfff2cc);

  return new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: cA },
      uColorB: { value: cB },
      uGoldColor: { value: cGold },
      uArcCount: { value: arcCount },
      uPhase: { value: phaseOffset },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uGoldColor;
      uniform float uArcCount;
      uniform float uPhase;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float ndv = abs(dot(n, v));
        // Refractive crystal-ribbon profile (bright glowing core + Fresnel edge shimmer).
        float tubeProfile = pow(max(ndv, 0.001), 0.75) * 0.65 + pow(max(1.0 - ndv, 0.0001), 1.8) * 0.75;

        // Carve coherent segmented energy arcs with traveling harmonic wave packets.
        float theta = vUv.x * 6.2831853;
        float arcWave = 0.5 + 0.5 * sin(theta * uArcCount + uPhase);
        float arcMask = smoothstep(0.24, 0.64, arcWave);
        float packetWave = max(0.5 + 0.5 * sin(theta * (uArcCount * 2.0) - uTime * 2.2 + uPhase), 0.0001);
        float packet = pow(packetWave, 4.0);
        float shimmer = 0.72 + 0.28 * sin(vUv.y * 6.2831853 * 2.0 + uTime * 3.1 + theta * 4.0);

        float alpha = arcMask * tubeProfile * (0.42 + 0.58 * shimmer);
        if (alpha < 0.005) discard;

        vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(theta * uArcCount - uTime * 0.7));
        col = mix(col, uGoldColor, clamp(packet * 0.75 + pow(max(ndv, 0.0001), 2.5) * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(col * (1.35 + packet * 1.1) * alpha, clamp(alpha, 0.0, 1.0));
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function makeVeilNodeMat(colorHex, secondaryHex) {
  const cyan = new THREE.Color(colorHex != null ? colorHex : 0x6fd8e8);
  const uv = new THREE.Color(secondaryHex != null ? secondaryHex : 0x7a5cff);
  const gold = new THREE.Color(0xfff4d0);

  return new THREE.ShaderMaterial({
    uniforms: {
      uCyanColor: { value: cyan },
      uUvColor: { value: uv },
      uGoldColor: { value: gold },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCyanColor;
      uniform vec3 uUvColor;
      uniform vec3 uGoldColor;
      uniform float uTime;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float facing = clamp(abs(dot(n, v)), 0.0, 1.0);
        float pulse = 0.8 + 0.2 * sin(uTime * 2.8 + (vWorldPos.x + vWorldPos.y + vWorldPos.z) * 0.05);
        vec3 col = mix(uUvColor, uCyanColor, facing);
        col = mix(col, uGoldColor, pow(max(facing, 0.001), 2.4) * 0.85);
        gl_FragColor = vec4(col * 2.1 * pulse, 1.0);
      }
    `,
    depthWrite: true,
  });
}

function makeVeilHarmonicAuraMat(innerFrac, colorHex, secondaryHex) {
  const cyan = new THREE.Color(colorHex != null ? colorHex : 0x6fd8e8);
  const uv = new THREE.Color(secondaryHex != null ? secondaryHex : 0x7a5cff);
  const gold = new THREE.Color(0xfff2cc);

  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerFrac: { value: innerFrac },
      uCyanColor: { value: cyan },
      uUvColor: { value: uv },
      uGoldColor: { value: gold },
      uDepthBias: { value: 0.0 },
      uTime: { value: 0 },
    },
    vertexShader: GLSL_BILLBOARD_VERT,
    fragmentShader: /* glsl */ `
      uniform float uInnerFrac;
      uniform vec3 uCyanColor;
      uniform vec3 uUvColor;
      uniform vec3 uGoldColor;
      uniform float uTime;
      varying vec2 vQuad;

      void main() {
        float dist = length(vQuad);
        if (dist >= 0.98) discard;

        float t = clamp((dist - uInnerFrac) / max(0.92 - uInnerFrac, 0.05), 0.0, 1.0);
        float ang = atan(vQuad.y, vQuad.x);

        // Coherent 6-fold refractive harmonic prism rays + concentric field ripples.
        float prismBase = max(0.5 + 0.5 * cos(ang * 6.0 - uTime * 0.35), 0.0001);
        float prism = pow(prismBase, 4.0);
        float ripple = 0.5 + 0.5 * sin(t * 22.0 - uTime * 1.8);
        float outerCut = smoothstep(0.95, 0.36, dist);
        float innerMask = smoothstep(uInnerFrac * 0.65, uInnerFrac * 1.02, dist);

        float fieldGlow = exp(-t * 3.4) * (0.48 + 0.52 * ripple * 0.5 + prism * 0.62);
        float alpha = fieldGlow * outerCut * innerMask * 0.85;
        if (alpha < 0.004) discard;

        vec3 col = mix(uCyanColor, uUvColor, smoothstep(0.1, 0.78, t));
        col = mix(col, uGoldColor, prism * exp(-t * 4.5) * 0.68);
        gl_FragColor = vec4(col * 1.25 * alpha, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function buildVeilLocus(group, profile, r, centered, spinners, timeUniforms) {
  const coreR = r * 0.76;

  // Shimmering refractive lensing core orb.
  const coreMat = makeVeilCoreMat(profile.color, profile.secondaryColor);
  const coreMesh = new THREE.Mesh(
    new THREE.SphereGeometry(coreR, 48, 36),
    coreMat,
  );
  coreMesh.name = 'celestial-sun';
  group.add(coreMesh);
  spinners.push({ mesh: coreMesh, speed: 0.015, axis: 'y' });
  timeUniforms.push({ uniform: coreMat.uniforms.uTime, scale: 1.0 });

  // 3 nested counter-rotating refractive energy arcs.
  const arcSpecs = [
    {
      radius: r * 1.26,
      tube: r * 0.055,
      tilt: [0.68, 0.25, 0.18],
      spinAxis: 'z',
      spinSpeed: 0.12,
      arcCount: 3.0,
      phase: 0.4,
      colA: profile.color,
      colB: profile.secondaryColor,
    },
    {
      radius: r * 1.72,
      tube: r * 0.048,
      tilt: [-0.92, 0.55, -0.34],
      spinAxis: 'z',
      spinSpeed: -0.088,
      arcCount: 2.0,
      phase: 1.9,
      colA: profile.secondaryColor,
      colB: 0xfff2cc,
    },
    {
      radius: r * 2.18,
      tube: r * 0.042,
      tilt: [0.38, -0.78, 0.62],
      spinAxis: 'z',
      spinSpeed: 0.064,
      arcCount: 3.0,
      phase: 3.6,
      colA: profile.color,
      colB: 0xfff2cc,
    },
  ];

  for (let i = 0; i < arcSpecs.length; i++) {
    const spec = arcSpecs[i];
    const holder = new THREE.Group();
    holder.name = `celestial-veil-arc-holder-${i}`;
    holder.rotation.set(spec.tilt[0], spec.tilt[1], spec.tilt[2]);
    group.add(holder);

    const arcMat = makeVeilEnergyArcMat(spec.colA, spec.colB, spec.arcCount, spec.phase);
    const arcMesh = new THREE.Mesh(
      new THREE.TorusGeometry(spec.radius, spec.tube, 14, 96),
      arcMat,
    );
    arcMesh.name = `celestial-veil-arc-${i}`;
    holder.add(arcMesh);
    spinners.push({ mesh: arcMesh, speed: spec.spinSpeed, axis: spec.spinAxis });
    timeUniforms.push({ uniform: arcMat.uniforms.uTime, scale: 1.0 });
  }

  // Floating luminous plasma nodes in two counter-rotating harmonic orbital constellations.
  const rng = makeRng(0x5e110c05);
  const nodeGeo = new THREE.OctahedronGeometry(r * 0.072, 0);
  const nodeMat = makeVeilNodeMat(profile.color, profile.secondaryColor);
  timeUniforms.push({ uniform: nodeMat.uniforms.uTime, scale: 1.0 });

  for (let band = 0; band < 2; band++) {
    const nodeRing = new THREE.Group();
    nodeRing.name = `celestial-veil-nodes-${band}`;
    nodeRing.rotation.set(band === 0 ? 0.34 : -0.58, band === 0 ? 0.12 : 0.74, band === 0 ? -0.22 : 0.42);
    group.add(nodeRing);

    const count = 7;
    const orbitR = r * (band === 0 ? 1.48 : 2.02);
    for (let j = 0; j < count; j++) {
      const a = (j / count) * Math.PI * 2 + rng() * 0.25;
      const rad = orbitR * (0.92 + rng() * 0.16);
      const yOff = (rng() - 0.5) * r * 0.55;
      const node = new THREE.Mesh(nodeGeo, nodeMat);
      node.position.set(Math.cos(a) * rad, yOff, Math.sin(a) * rad);
      const s = 0.72 + rng() * 0.65;
      node.scale.set(s * 0.85, s * 1.35, s * 0.85);
      node.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      nodeRing.add(node);
    }
    spinners.push({ mesh: nodeRing, speed: band === 0 ? 0.075 : -0.052, axis: 'y' });
  }

  // Coherent harmonic prism aura billboard + soft cyan-violet halo.
  const auraSpan = r * (centered ? 4.8 : 6.4);
  const auraMat = makeVeilHarmonicAuraMat(
    (coreR * 0.96) / (auraSpan * 0.5),
    profile.color,
    profile.secondaryColor,
  );
  const auraQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(auraSpan, auraSpan, 1, 1),
    auraMat,
  );
  auraQuad.name = 'celestial-veil-aura';
  group.add(auraQuad);
  timeUniforms.push({ uniform: auraMat.uniforms.uTime, scale: 1.0 });

  const haloTex = makeSoftGlowTexture(profile.color, {
    coreMix: 0.48,
    secondaryHex: profile.secondaryColor,
  });
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: centered ? 0.34 : 0.44,
      depthWrite: false,
    }),
  );
  haloSprite.name = 'celestial-sun-halo';
  haloSprite.scale.setScalar(r * (centered ? 3.8 : 7.0));
  group.add(haloSprite);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Build a complete, 100% disposable star assembly for any of the 7 `STAR_KINDS`.
 *
 * @param {object} starProfile - Matches `profile.star` from `celestial-profiles.js`.
 * @param {{ dist?: number, baseRadius?: number, centered?: boolean }} [opts]
 * @returns {{
 *   group: THREE.Group,
 *   spinners: Array<{ mesh: THREE.Object3D, speed: number, axis?: 'x'|'y'|'z' }>,
 *   timeUniforms: Array<{ uniform: { value: number }, scale?: number }>,
 * }}
 */
export function buildStarAssembly(starProfile, opts = {}) {
  return withoutGlobalRandom(() => {
    const profile = normalizeStarProfile(starProfile);
    const dist = Number.isFinite(opts.dist) ? opts.dist : 14500;
    const baseRadius = Number.isFinite(opts.baseRadius) ? opts.baseRadius : 1580;
    const centered = opts.centered === true;

    const sunDirVec = new THREE.Vector3(
      profile.sunDir[0],
      profile.sunDir[1],
      profile.sunDir[2],
    ).normalize();
    const sunPos = centered
      ? new THREE.Vector3(0, 0, 0)
      : sunDirVec.clone().multiplyScalar(dist);
    const sunVisualR = centered
      ? baseRadius
      : baseRadius * (profile.angularScale || 1.0);

    const group = new THREE.Group();
    group.name = 'celestial-star-assembly';
    group.position.copy(sunPos);

    const spinners = [];
    const timeUniforms = [];

    switch (profile.kind) {
      case 'red_giant':
        buildRedGiant(group, profile, sunVisualR, centered, spinners, timeUniforms);
        break;
      case 'binary_pair':
        buildBinaryPair(group, profile, sunVisualR, centered, dist, sunPos, spinners, timeUniforms);
        break;
      case 'white_dwarf':
        buildWhiteDwarf(group, profile, sunVisualR, centered, spinners, timeUniforms);
        break;
      case 'pulsar':
        buildPulsar(group, profile, sunVisualR, centered, spinners, timeUniforms);
        break;
      case 'singularity':
        buildSingularity(group, profile, sunVisualR, centered, sunDirVec, spinners, timeUniforms);
        break;
      case 'veil_locus':
        buildVeilLocus(group, profile, sunVisualR, centered, spinners, timeUniforms);
        break;
      case 'main_sequence':
      default:
        buildMainSequence(group, profile, sunVisualR, centered, spinners, timeUniforms);
        break;
    }

    // In scaled space, keep every star mesh & sprite immune to frustum clipping.
    if (!centered) {
      group.traverse((obj) => {
        if (obj.isMesh || obj.isSprite) {
          obj.frustumCulled = false;
        }
      });
    }

    return { group, spinners, timeUniforms };
  });
}

/**
 * Standalone Models Browser preview builder for any star kind or star profile.
 *
 * @param {string | object} kindOrProfile
 * @param {string} [label]
 * @returns {{
 *   object: THREE.Group,
 *   update: (elapsed: number, reducedMotion: boolean) => void,
 *   label: string,
 * }}
 */
export function buildStarPreviewModel(kindOrProfile, label) {
  const profile = normalizeStarProfile(kindOrProfile);
  const { group, spinners, timeUniforms } = buildStarAssembly(profile, {
    centered: true,
    baseRadius: 42,
  });

  let prevElapsed = null;

  function update(elapsed, reducedMotion) {
    if (reducedMotion) {
      if (typeof elapsed === 'number' && Number.isFinite(elapsed)) {
        prevElapsed = elapsed;
      }
      return;
    }
    let dt = 0.016;
    if (typeof elapsed === 'number' && Number.isFinite(elapsed)) {
      if (prevElapsed !== null && elapsed > prevElapsed) {
        dt = Math.min(0.1, elapsed - prevElapsed);
      }
      prevElapsed = elapsed;
    }
    for (let i = 0; i < spinners.length; i++) {
      const s = spinners[i];
      const axis = s.axis || 'y';
      s.mesh.rotation[axis] += s.speed * dt;
    }
    for (let i = 0; i < timeUniforms.length; i++) {
      const t = timeUniforms[i];
      t.uniform.value += dt * (t.scale ?? 1);
    }
  }

  return {
    object: group,
    update,
    label: label || STAR_LABELS[profile.kind] || 'Star',
  };
}
