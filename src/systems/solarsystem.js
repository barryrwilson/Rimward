import * as THREE from 'three';
import { SYSTEMS } from '../game/state.js';
import { styleFor } from '../game/faction-style.js'; // wave 37: faction planet grading
import { addShipLightRig } from './ship-lighting.js';
import { getCelestialLayer } from './celestial-layer.js';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Solar system — Dual-Camera Scaled Space celestial architecture (Option 2A).
 *
 * When a dual-camera celestial layer is attached (live main.js), the colossal
 * distant star, low-orbit hero planet (with Fresnel atmosphere rim, outer
 * Rayleigh halo, drifting cloud deck, night-side micro-lights, and eclipsed
 * planetary rings), and companion moons render inside `celestialScene` behind
 * the 1:1 playable world with subtle 0.002× orbital parallax. Playable-space
 * directional lighting (`addShipLightRig`) lives in `ctx.scene` and aligns its
 * key/rim vectors directly to the visible celestial sun.
 *
 * Option 2A (true distant star): the star is an unreachably vast celestial body
 * in scaled space rather than a 60 u ball at (0,0,0), so `ctx.config.world.sunRadius`
 * stays 0 (no invisible heat-damage sphere in empty space).
 *
 * Headless test contexts without a celestial layer mount the celestial group
 * inside `ctx.scene` so resource-delta guards still observe every geometry,
 * material, and texture cleanly on `systemLoaded` teardown.
 *
 * `buildStarModel`, `buildPlanetModel`, and `PLANET_SLOT_COUNT` are preserved
 * for the Models Browser (`src/game/model-catalog.js`).
 */

// Deterministic pseudo-random generator (mulberry32) so celestial scenes are
// stable frame-to-frame and run-to-run without perturbing Math.random().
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

/**
 * Procedural planet surface texture: layered turbulent horizontal bands,
 * storm ovals, and micro-grain mottling for high-scale close-horizon viewing.
 */
function makePlanetTexture({ bands, seed, width = 512, height = 256 }) {
  const w = width;
  const h = height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  const rng = makeRng(seed);

  // Base latitudinal gradient.
  const grad = g.createLinearGradient(0, 0, 0, h);
  const [c1, c2, c3] = bands;
  grad.addColorStop(0.0, c1);
  grad.addColorStop(0.28, c2);
  grad.addColorStop(0.54, c3);
  grad.addColorStop(0.78, c2);
  grad.addColorStop(1.0, c1);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // Polar shading / ice-haze caps.
  const poleH = h * (0.10 + rng() * 0.08);
  const poleAlpha = 0.16 + rng() * 0.16;
  const topPole = g.createLinearGradient(0, 0, 0, poleH);
  topPole.addColorStop(0, `rgba(225,238,250,${poleAlpha})`);
  topPole.addColorStop(1, 'rgba(225,238,250,0)');
  g.fillStyle = topPole;
  g.fillRect(0, 0, w, poleH);
  const botPole = g.createLinearGradient(0, h, 0, h - poleH);
  botPole.addColorStop(0, `rgba(225,238,250,${poleAlpha})`);
  botPole.addColorStop(1, 'rgba(225,238,250,0)');
  g.fillStyle = botPole;
  g.fillRect(0, h - poleH, w, poleH);

  // Layered wavy atmospheric / continental bands.
  const bandCount = 14 + Math.floor(rng() * 10);
  for (let i = 0; i < bandCount; i++) {
    const y0 = rng() * h;
    const thickness = 2 + rng() * 18;
    const alpha = 0.07 + rng() * 0.18;
    const phase = rng() * Math.PI * 2;
    const phase2 = rng() * Math.PI * 2;
    const freq = 1 + Math.floor(rng() * 4);
    const freq2 = freq + 2 + Math.floor(rng() * 3);
    const amp = 2 + rng() * 8;
    const amp2 = 1 + rng() * 3.5;
    g.fillStyle = rng() < 0.5
      ? `rgba(255,250,242,${alpha})`
      : `rgba(12,16,24,${alpha})`;
    g.beginPath();
    const wave = (x) =>
      Math.sin((x / w) * Math.PI * 2 * freq + phase) * amp
      + Math.sin((x / w) * Math.PI * 2 * freq2 + phase2) * amp2;
    g.moveTo(0, y0 + wave(0));
    for (let x = 0; x <= w; x += 8) {
      g.lineTo(x, y0 + wave(x));
    }
    for (let x = w; x >= 0; x -= 8) {
      g.lineTo(x, y0 + thickness + wave(x));
    }
    g.closePath();
    g.fill();
  }

  // Scattered storms / craters / terrain patches (wrap horizontally across seam).
  const spotCount = 14 + Math.floor(rng() * 14);
  for (let i = 0; i < spotCount; i++) {
    const x = rng() * w;
    const y = h * (0.12 + rng() * 0.76);
    const rx = 4 + rng() * 22;
    const ry = rx * (0.28 + rng() * 0.42);
    const alpha = 0.08 + rng() * 0.2;
    g.fillStyle = rng() < 0.5
      ? `rgba(255,255,255,${alpha})`
      : `rgba(8,10,16,${alpha})`;
    for (const dx of [0, -w, w]) {
      g.beginPath();
      g.ellipse(x + dx, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

/**
 * Procedural translucent cloud-deck texture: drifting cyclone streaks and
 * equatorial weather bands, leaving dark gaps so the surface shows through.
 */
function makeCloudTexture(seed) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  const rng = makeRng(seed ^ 0x51c10d);

  g.clearRect(0, 0, w, h);

  const wisps = 38 + Math.floor(rng() * 26);
  for (let i = 0; i < wisps; i++) {
    const x = rng() * w;
    const y = h * (0.08 + rng() * 0.84);
    const rx = 18 + rng() * 68;
    const ry = 3 + rng() * 14;
    const alpha = 0.08 + rng() * 0.22;
    for (const dx of [0, -w, w]) {
      const grad = g.createRadialGradient(x + dx, y, 0, x + dx, y, rx);
      grad.addColorStop(0.0, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(0.55, `rgba(242,248,255,${alpha * 0.45})`);
      grad.addColorStop(1.0, 'rgba(255,255,255,0)');
      g.save();
      g.translate(x + dx, y);
      g.scale(1, ry / rx);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, rx, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

/**
 * Night-side micro-light clusters (inhabited orbital belts / surface cities).
 * Tiny clustered amber/cyan pinpricks visible ONLY on the dark hemisphere —
 * one of the strongest human-scale anchors in orbital space art.
 */
function makeNightLightsTexture(seed, density) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  const rng = makeRng(seed ^ 0x71947c);

  g.fillStyle = '#000000';
  g.fillRect(0, 0, w, h);

  const clusters = Math.max(0, Math.round(density * (10 + rng() * 14)));
  for (let c = 0; c < clusters; c++) {
    const cx = rng() * w;
    const cy = h * (0.20 + rng() * 0.60);
    const spreadX = 8 + rng() * 26;
    const spreadY = 4 + rng() * 12;
    const dots = 12 + Math.floor(rng() * 24);
    for (let d = 0; d < dots; d++) {
      const a = rng() * Math.PI * 2;
      const r = Math.pow(rng(), 1.6);
      const px = ((cx + Math.cos(a) * spreadX * r) % w + w) % w;
      const py = Math.max(4, Math.min(h - 4, cy + Math.sin(a) * spreadY * r));
      const br = 0.35 + rng() * 0.65;
      const warm = rng() < 0.78;
      g.fillStyle = warm
        ? `rgba(255,212,138,${br})`
        : `rgba(165,228,255,${br * 0.85})`;
      const sz = rng() < 0.2 ? 1.8 : 1.1;
      g.fillRect(px, py, sz, sz);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

const _glowColor = new THREE.Color();

/** Additive radial-gradient sprite used as the sun's glow halo. */
function makeGlowTexture(sunColor) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');

  const rgb = (r, gg, b, a) => `rgba(${r | 0},${gg | 0},${b | 0},${a})`;
  _glowColor.set(sunColor);
  const { r, g: gr, b } = _glowColor;
  const coreR = r + (1 - r) * 0.6;
  const coreG = gr + (1 - gr) * 0.6;
  const coreB = b + (1 - b) * 0.6;

  const grad = g.createRadialGradient(
    size / 2, size / 2, 0,
    size / 2, size / 2, size / 2,
  );
  // Smooth exponential corona falloff reaching 0 well before the texture edge
  // so no circular disc boundary or muddy mid-ring ever shows against space.
  grad.addColorStop(0.0, rgb(coreR * 255, coreG * 255, coreB * 255, 1.0));
  grad.addColorStop(0.14, rgb(coreR * 255, coreG * 255, coreB * 255, 0.72));
  grad.addColorStop(0.30, rgb(r * 255, gr * 255, b * 255, 0.36));
  grad.addColorStop(0.52, rgb(r * 0.9 * 255, gr * 0.88 * 255, b * 0.85 * 255, 0.12));
  grad.addColorStop(0.74, rgb(r * 0.75 * 255, gr * 0.72 * 255, b * 0.7 * 255, 0.025));
  grad.addColorStop(0.92, rgb(r * 0.6 * 255, gr * 0.6 * 255, b * 0.6 * 255, 0.0));
  grad.addColorStop(1.0, rgb(r * 0.6 * 255, gr * 0.6 * 255, b * 0.6 * 255, 0.0));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Boiling convective photosphere ShaderMaterial for the scaled-space sun:
 * high-frequency 3D granulation + limb darkening + HDR core bloom.
 */
function makeCelestialSunMaterial(sunColor) {
  const base = new THREE.Color(sunColor);
  const hot = base.clone().lerp(new THREE.Color(0xfffdf6), 0.78);
  const rim = base.clone().multiplyScalar(0.72);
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
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.15 + vec3(1.7, -1.3, 0.9);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float limb = pow(max(facing, 0.001), 0.58);

        // Multi-scale convective cells slowly churning across the photosphere.
        vec3 sampleP = vObjPos * 7.5 + vec3(uTime * 0.035, -uTime * 0.022, uTime * 0.018);
        float gran = fbm(sampleP);
        float fine = noise3(vObjPos * 26.0 - vec3(0.0, uTime * 0.05, 0.0));
        float plasma = clamp(gran * 0.72 + fine * 0.28, 0.0, 1.0);

        vec3 surf = mix(uRimColor, uMidColor, smoothstep(0.12, 0.65, limb));
        surf = mix(surf, uHotColor, smoothstep(0.32, 0.92, limb * (0.72 + 0.45 * plasma)));
        // HDR boost near center drives selective ACES bloom without flat disc edge.
        float hdr = mix(0.88, 2.35, limb) * (0.86 + 0.28 * plasma);
        gl_FragColor = vec4(surf * hdr, 1.0);
      }
    `,
    depthWrite: true,
  });
}

/**
 * Incandescent star photosphere material for Models Browser compatibility.
 */
function makeSunMaterial(sunColor) {
  const mat = new THREE.MeshBasicMaterial({ color: sunColor });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vSunFacing;',
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec3 sn = normalize(normalMatrix * normal);
          vec3 sv = normalize(-mvPosition.xyz);
          vSunFacing = clamp(abs(dot(sn, sv)), 0.0, 1.0);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vSunFacing;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float core = pow(max(vSunFacing, 0.001), 0.65);
          vec3 rimCol = diffuseColor.rgb * 0.95;
          vec3 hotCol = mix(diffuseColor.rgb, vec3(1.0, 0.99, 0.96), 0.72) * 2.6;
          diffuseColor.rgb = mix(rimCol, hotCol, core);
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'rimward-sun-photosphere';
  return mat;
}

/**
 * Hero / companion planet surface ShaderMaterial:
 * - Crisp directional sunlight with soft atmospheric terminator wrap
 * - Warm sunset scattering band along the day/night terminator
 * - Fresnel atmospheric limb scattering (sunlit side)
 * - Pitch-black night hemisphere with optional clustered city micro-lights
 */
function makePlanetSurfaceMaterial({
  surfaceMap,
  nightMap,
  sunDir,
  atmoColor,
  sunsetColor,
  atmoStrength = 0.85,
  nightStrength = 1.0,
}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: surfaceMap },
      uNightMap: { value: nightMap },
      uSunDir: { value: sunDir.clone().normalize() },
      uAtmoColor: { value: new THREE.Color(atmoColor) },
      uSunsetColor: { value: new THREE.Color(sunsetColor) },
      uAtmoStrength: { value: atmoStrength },
      uNightStrength: { value: nightStrength },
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
      uniform sampler2D uMap;
      uniform sampler2D uNightMap;
      uniform vec3 uSunDir;
      uniform vec3 uAtmoColor;
      uniform vec3 uSunsetColor;
      uniform float uAtmoStrength;
      uniform float uNightStrength;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        vec3 l = normalize(uSunDir);

        vec3 albedo = texture2D(uMap, vUv).rgb;
        float ndotl = dot(n, l);

        // High-contrast orbital illumination: crisp sunlit face, dark night side.
        float diffuse = smoothstep(-0.14, 0.82, ndotl);
        float key = pow(max(ndotl, 0.0), 0.92);
        vec3 lit = albedo * (0.014 + 0.92 * key + 0.16 * diffuse);

        // Warm terminator sunset band right at the shadow edge.
        float term = exp(-pow((ndotl - 0.02) / 0.13, 2.0));
        lit += uSunsetColor * term * 0.24 * uAtmoStrength;

        // Fresnel Rayleigh atmosphere limb on the sunlit hemisphere.
        float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.1);
        float sunMask = smoothstep(-0.26, 0.35, ndotl);
        lit += uAtmoColor * fresnel * sunMask * 0.95 * uAtmoStrength;

        // Subtle cool starlight rim on the night limb so silhouette reads against stars.
        lit += uAtmoColor * pow(1.0 - max(dot(n, v), 0.0), 5.0) * (1.0 - sunMask) * 0.07 * uAtmoStrength;

        // Clustered night-side micro-lights (inhabited systems only).
        if (uNightStrength > 0.01) {
          float nightMask = smoothstep(0.05, -0.22, ndotl);
          vec3 lights = texture2D(uNightMap, vUv).rgb;
          lit += lights * nightMask * uNightStrength * 1.15;
        }

        gl_FragColor = vec4(lit, 1.0);
      }
    `,
    depthWrite: true,
  });
}

/**
 * Outer Rayleigh atmosphere halo shell (`BackSide`, additive) so the sunlit
 * planetary horizon visibly bleeds atmospheric light into black space.
 */
function makeAtmosphereHaloMaterial(atmoColor, sunDir, strength = 0.72) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtmoColor: { value: new THREE.Color(atmoColor) },
      uSunDir: { value: sunDir.clone().normalize() },
      uStrength: { value: strength },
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
      uniform vec3 uAtmoColor;
      uniform vec3 uSunDir;
      uniform float uStrength;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        vec3 l = normalize(uSunDir);
        // BackSide normal points outward: dot(-n, v) is 0 at the outer atmosphere
        // boundary (seamless fade to space) and rises smoothly inward to ~0.35 at
        // the opaque planet horizon where the planet surface occludes it.
        float d = clamp(dot(-n, v), 0.0, 1.0);
        float halo = pow(clamp(d / 0.38, 0.0, 1.0), 3.0);
        float sunMask = smoothstep(-0.32, 0.35, dot(n, l));
        float alpha = halo * (0.05 + 0.95 * sunMask) * uStrength;
        gl_FragColor = vec4(uAtmoColor * alpha * 1.45, alpha);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Sun-lit drifting cloud shell: bright on the day side, pitch dark on the night
 * side so clouds never glow artificially in planetary shadow.
 */
function makeCloudShellMaterial(cloudMap, sunDir, tintHex = 0xf4f8ff) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: cloudMap },
      uSunDir: { value: sunDir.clone().normalize() },
      uTint: { value: new THREE.Color(tintHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      void main() {
        vec4 c = texture2D(uMap, vUv);
        float ndotl = dot(normalize(vWorldNormal), normalize(uSunDir));
        float lit = smoothstep(-0.16, 0.45, ndotl);
        float alpha = c.a * (0.04 + 0.96 * lit);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uTint * (0.04 + 0.98 * lit), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Planetary ring ShaderMaterial with concentric ice/dust banding, Cassini gaps,
 * and an exact analytical ray-sphere eclipse shadow cast by the host planet.
 */
function makePlanetaryRingMaterial({
  innerR,
  outerR,
  planetCenter,
  planetRadius,
  sunDir,
  colorA,
  colorB,
  seed,
}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uPlanetCenter: { value: planetCenter.clone() },
      uPlanetRadius: { value: planetRadius },
      uSunDir: { value: sunDir.clone().normalize() },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uSeed: { value: (seed % 997) * 0.137 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uInnerR;
      uniform float uOuterR;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetRadius;
      uniform vec3 uSunDir;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uSeed;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      void main() {
        float r = length(vLocalPos.xy);
        float t = clamp((r - uInnerR) / max(uOuterR - uInnerR, 1.0), 0.0, 1.0);

        // Soft inner/outer edge taper.
        float edge = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.88, t);

        // Fine multi-frequency concentric ringlets + Cassini gap.
        float b1 = 0.5 + 0.5 * sin(t * 42.0 + uSeed);
        float b2 = 0.5 + 0.5 * sin(t * 118.0 + uSeed * 2.3);
        float b3 = 0.5 + 0.5 * sin(t * 240.0 + uSeed * 4.1);
        float band = b1 * 0.5 + b2 * 0.32 + b3 * 0.18;
        float gap1 = smoothstep(0.025, 0.06, abs(t - 0.58));
        float gap2 = smoothstep(0.012, 0.035, abs(t - 0.28));
        float density = edge * (0.28 + 0.72 * band) * (0.18 + 0.82 * gap1) * (0.35 + 0.65 * gap2);

        // Analytical planet-sphere shadow test along +uSunDir.
        vec3 rel = vWorldPos - uPlanetCenter;
        float proj = dot(rel, uSunDir);
        float shadow = 1.0;
        if (proj < 0.0) {
          vec3 perp = rel - uSunDir * proj;
          float d = length(perp);
          shadow = smoothstep(uPlanetRadius * 0.97, uPlanetRadius * 1.03, d);
        }

        vec3 col = mix(uColorA, uColorB, b1);
        col *= (0.045 + 0.955 * shadow);
        float alpha = density * 0.56;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
}

// Legacy orbital slots table preserved for Models Browser (`buildPlanetModel` /
// `PLANET_SLOT_COUNT`) and palette derivation.
const SLOTS = [
  {
    radius: 9, orbitRadius: 500, tilt: 0.05,
    bands: {
      warm: ['#b08850', '#c9a06a', '#8a6a40'],
      cold: ['#9ab4c8', '#c2d4e2', '#6e8aa0'], // pale ice-stone
    },
  },
  {
    radius: 14, orbitRadius: 840, tilt: 0.4,
    bands: {
      warm: ['#d8b078', '#e8c898', '#b89058'],
      cold: ['#7fb8c4', '#a8d4dc', '#54858f'], // Veridian teal-white
    },
  },
  {
    radius: 16, orbitRadius: 1280, tilt: 0.41,
    bands: {
      warm: ['#3a6a9a', '#5a8aba', '#2a4a6a'],
      cold: ['#3a5a7a', '#5a7a9a', '#24384e'], // deep steel blue
    },
  },
  {
    radius: 12, orbitRadius: 1840, tilt: 0.44,
    bands: {
      warm: ['#a04830', '#c06848', '#78301e'],
      cold: ['#8a9ab0', '#aab8cc', '#5c6a80'], // slate chrome
    },
  },
  {
    radius: 30, orbitRadius: 2800, tilt: 0.1,
    bands: {
      warm: ['#c8a878', '#e0c498', '#987848'],
      cold: ['#b8c8d8', '#d8e4ee', '#8898ac'], // glacial gas giant
    },
  },
];

const _bandColor = new THREE.Color();
/** Wave 37: slot band palette for a faction — mood picks warm/cold base,
 *  tint multiplies each band (null tint = the pre-wave-37 colors). */
function bandsFor(slot, mood, tint) {
  const base = slot.bands[mood] ?? slot.bands.warm;
  if (!tint) return base;
  return base.map((hex) => '#' + _bandColor.set(hex).multiply(tint).getHexString());
}

/** Pick an atmospheric rim hue harmonized with the faction's grading. */
function atmosphereHueFor(st, mood, sunColor) {
  if (st?.accent != null) {
    const c = new THREE.Color(st.accent);
    c.lerp(new THREE.Color(mood === 'cold' ? 0x76c4ff : 0xffc688), 0.48);
    return c.getHex();
  }
  if (mood === 'cold') return 0x7ac8ff;
  return new THREE.Color(sunColor ?? 0xffe0b0).lerp(new THREE.Color(0x68b8ff), 0.45).getHex();
}

/** Remove an object subtree from its parent and free all GPU resources. */
function disposeObject(root) {
  if (!root) return;
  if (root.parent) root.parent.remove(root);
  const seenTex = new Set();
  const seenMat = new Set();
  const seenGeo = new Set();
  root.traverse((obj) => {
    if (obj.geometry && !seenGeo.has(obj.geometry)) {
      seenGeo.add(obj.geometry);
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const m of mats) {
      if (!m || seenMat.has(m)) continue;
      seenMat.add(m);
      if (m.map && !seenTex.has(m.map)) {
        seenTex.add(m.map);
        m.map.dispose();
      }
      if (m.uniforms) {
        for (const u of Object.values(m.uniforms)) {
          if (u && u.value && u.value.isTexture && !seenTex.has(u.value)) {
            seenTex.add(u.value);
            u.value.dispose();
          }
        }
      }
      m.dispose();
    }
  });
}

export function initSolarSystem(ctx) {
  let lightRoot = null;
  let celestialRoot = null;
  let sunMat = null;
  let spinners = [];
  const bodies = []; // Scaled-space planets have no 1:1 arena marble collision

  function build(def) {
    // Wrap THREE construction so UUID allocation never perturbs Math.random().
    withoutGlobalRandom(() => {
      const celestial = getCelestialLayer(ctx);
      const skyParent = celestial?.scene || ctx.scene;

      // Option 2A: the star lives in distant scaled space (no invisible local
      // burn sphere at (0,0,0)).
      ctx.config.world.sunRadius = 0;

      const rng = makeRng(((def.worldSeed | 0) * 2654435761) >>> 0);
      const st = styleFor(def.faction);
      const mood = st.planetMood ?? 'warm';
      const tint = st.planetTint != null ? new THREE.Color(st.planetTint) : null;

      // --- Deterministic distant sun direction ---
      // Freehold gets a hero framing from the starter/station sightline:
      // sun high upper-right (+X, +Y, -Z), hero planet sweeping across -Z/-X/-Y
      // at a dramatic ~100° sunlit crescent/gibbous phase angle.
      const isFreehold = def.id === 'freehold';
      const sunAz = isFreehold ? 0.62 : rng() * Math.PI * 2;
      const sunEl = isFreehold ? 0.38 : 0.22 + rng() * 0.34;
      const sunDir = new THREE.Vector3(
        Math.cos(sunEl) * Math.sin(sunAz),
        Math.sin(sunEl),
        -Math.cos(sunEl) * Math.cos(sunAz),
      ).normalize();

      // --- Playable-space lighting rig (aligned to the visible celestial sun) ---
      lightRoot = new THREE.Group();
      lightRoot.name = 'solar-lights';
      const rig = addShipLightRig(lightRoot, { keyColor: def.sunColor });
      if (rig?.key) rig.key.position.copy(sunDir);
      if (rig?.rim) rig.rim.position.copy(sunDir).negate();
      ctx.scene.add(lightRoot);

      // --- Scaled-space celestial backdrop ---
      celestialRoot = new THREE.Group();
      celestialRoot.name = 'celestial-system';
      skyParent.add(celestialRoot);

      spinners = [];
      sunMat = null;

      // 1. Colossal Distant Star (12°–17° angular diameter, near-zero parallax).
      const sunScaleNorm = THREE.MathUtils.clamp(((def.sunRadius || 45) - 26) / 36, 0, 1);
      const sunDist = 14500;
      const sunVisualR = 1380 + sunScaleNorm * 720;
      const sunPos = sunDir.clone().multiplyScalar(sunDist);

      sunMat = makeCelestialSunMaterial(def.sunColor);
      const sunMesh = new THREE.Mesh(
        new THREE.SphereGeometry(sunVisualR, 40, 28),
        sunMat,
      );
      sunMesh.name = 'celestial-sun';
      sunMesh.position.copy(sunPos);
      sunMesh.frustumCulled = false;
      celestialRoot.add(sunMesh);
      spinners.push({ mesh: sunMesh, speed: 0.004 });

      const glowTex = makeGlowTexture(def.sunColor);
      const innerCorona = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        }),
      );
      innerCorona.name = 'celestial-sun-corona';
      innerCorona.position.copy(sunPos);
      innerCorona.scale.setScalar(sunVisualR * 3.1);
      innerCorona.frustumCulled = false;
      celestialRoot.add(innerCorona);

      const outerGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        }),
      );
      outerGlow.name = 'celestial-sun-halo';
      outerGlow.position.copy(sunPos);
      outerGlow.scale.setScalar(sunVisualR * 7.8);
      outerGlow.frustumCulled = false;
      celestialRoot.add(outerGlow);

      // 2. Hero Low-Orbit Planet (34°–52° viewport span — monumental horizon).
      const heroSlotIdx = isFreehold ? 4 : Math.floor(rng() * SLOTS.length);
      const heroSlot = SLOTS[heroSlotIdx];
      const heroSeed = ((def.worldSeed | 0) + 1) * 101;
      const phaseAngle = isFreehold
        ? -1.68
        : (rng() < 0.5 ? 1 : -1) * (1.25 + rng() * 0.95);
      const heroAz = sunAz + phaseAngle;
      const heroEl = isFreehold ? -0.26 : -0.18 - rng() * 0.22;
      const heroDist = isFreehold ? 3450 : 3200 + rng() * 1100;
      const heroRadius = isFreehold ? 1420 : 1120 + rng() * 540;
      const heroPos = new THREE.Vector3(
        Math.cos(heroEl) * Math.sin(heroAz) * heroDist,
        Math.sin(heroEl) * heroDist,
        -Math.cos(heroEl) * Math.cos(heroAz) * heroDist,
      );

      const heroGroup = new THREE.Group();
      heroGroup.name = 'celestial-hero-planet';
      heroGroup.position.copy(heroPos);
      heroGroup.rotation.z = isFreehold ? 0.28 : (rng() - 0.5) * 0.65;
      heroGroup.rotation.x = isFreehold ? 0.14 : (rng() - 0.5) * 0.35;
      celestialRoot.add(heroGroup);

      const atmoColor = atmosphereHueFor(st, mood, def.sunColor);
      const sunsetColor = mood === 'cold' ? 0xe89b72 : 0xff8244;
      const bandLevel = Number.isFinite(def.band) ? def.band : 0;
      const inhabitedDensity = bandLevel <= 1 ? 1.0 : bandLevel === 2 ? 0.45 : 0.0;

      const heroSurfTex = makePlanetTexture({
        bands: bandsFor(heroSlot, mood, tint),
        seed: heroSeed,
        width: 512,
        height: 256,
      });
      const heroNightTex = makeNightLightsTexture(heroSeed, inhabitedDensity);
      const heroMesh = new THREE.Mesh(
        new THREE.SphereGeometry(heroRadius, 64, 48),
        makePlanetSurfaceMaterial({
          surfaceMap: heroSurfTex,
          nightMap: heroNightTex,
          sunDir,
          atmoColor,
          sunsetColor,
          atmoStrength: 0.95,
          nightStrength: inhabitedDensity > 0 ? 1.0 : 0.0,
        }),
      );
      heroMesh.rotation.y = rng() * Math.PI * 2;
      heroGroup.add(heroMesh);
      // Imperceptibly slow planetary spin (0.003–0.005 rad/s, not toy-top spin).
      spinners.push({ mesh: heroMesh, speed: 0.0032 + rng() * 0.002 });

      // Drifting cloud deck just above the surface.
      const cloudTex = makeCloudTexture(heroSeed);
      const cloudMesh = new THREE.Mesh(
        new THREE.SphereGeometry(heroRadius * 1.012, 48, 36),
        makeCloudShellMaterial(cloudTex, sunDir, mood === 'cold' ? 0xe6f4ff : 0xfff8ee),
      );
      cloudMesh.rotation.y = rng() * Math.PI * 2;
      heroGroup.add(cloudMesh);
      spinners.push({ mesh: cloudMesh, speed: 0.0052 + rng() * 0.0025 });

      // Outer Rayleigh atmosphere halo shell.
      const atmoMesh = new THREE.Mesh(
        new THREE.SphereGeometry(heroRadius * 1.065, 48, 36),
        makeAtmosphereHaloMaterial(atmoColor, sunDir, 0.78),
      );
      heroGroup.add(atmoMesh);

      // Planetary rings with analytical planet-sphere shadow (Freehold + ~65% of systems).
      const hasRings = isFreehold || rng() < 0.65;
      if (hasRings) {
        const innerR = heroRadius * (1.30 + rng() * 0.08);
        const outerR = heroRadius * (2.05 + rng() * 0.32);
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 96, 1);
        const ringBands = bandsFor(heroSlot, mood, tint);
        const ringMat = makePlanetaryRingMaterial({
          innerR,
          outerR,
          planetCenter: heroPos,
          planetRadius: heroRadius,
          sunDir,
          colorA: ringBands[1],
          colorB: ringBands[0],
          seed: heroSeed,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.name = 'celestial-hero-rings';
        ringMesh.rotation.x = Math.PI * 0.5;
        heroGroup.add(ringMesh);
      }

      // 3. Companion Moons / Sister Worlds (1–2 secondary spheres in scaled space).
      const moonCount = Math.min(2, Math.max(1, (def.planetCount || 3) - 2));
      for (let i = 0; i < moonCount; i++) {
        const slot = SLOTS[(heroSlotIdx + 1 + i * 2) % SLOTS.length];
        const mSeed = heroSeed + (i + 1) * 313;
        const mAz = heroAz + (i === 0 ? 1.05 + rng() * 0.55 : -1.15 - rng() * 0.65);
        const mEl = 0.08 + (i === 0 ? 0.14 : -0.10) + (rng() - 0.5) * 0.16;
        const mDist = 6200 + i * 2400 + rng() * 1400;
        const mRadius = 290 + rng() * 230;

        const mPos = new THREE.Vector3(
          Math.cos(mEl) * Math.sin(mAz) * mDist,
          Math.sin(mEl) * mDist,
          -Math.cos(mEl) * Math.cos(mAz) * mDist,
        );
        const mGroup = new THREE.Group();
        mGroup.name = `celestial-moon-${i}`;
        mGroup.position.copy(mPos);
        mGroup.rotation.z = slot.tilt;
        celestialRoot.add(mGroup);

        const mSurfTex = makePlanetTexture({
          bands: bandsFor(slot, mood, tint),
          seed: mSeed,
          width: 256,
          height: 128,
        });
        const mNightTex = makeNightLightsTexture(mSeed, 0);
        const mMesh = new THREE.Mesh(
          new THREE.SphereGeometry(mRadius, 36, 26),
          makePlanetSurfaceMaterial({
            surfaceMap: mSurfTex,
            nightMap: mNightTex,
            sunDir,
            atmoColor,
            sunsetColor,
            atmoStrength: 0.45,
            nightStrength: 0.0,
          }),
        );
        mMesh.rotation.y = rng() * Math.PI * 2;
        mGroup.add(mMesh);
        spinners.push({ mesh: mMesh, speed: 0.005 + rng() * 0.004 });
      }
    });
  }

  function rebuild(to) {
    ctx.config.world.sunRadius = 0;
    disposeObject(lightRoot);
    disposeObject(celestialRoot);
    lightRoot = null;
    celestialRoot = null;
    sunMat = null;
    spinners = [];
    bodies.length = 0;
    build(SYSTEMS[to]);
  }

  build(SYSTEMS[ctx.world.currentSystem]);
  ctx.planetBodies = bodies;

  // --- Per-frame update: stately celestial spin + sun plasma time. Zero allocations. ---
  function update(dt) {
    for (let i = 0; i < ctx.lastEvents.length; i++) {
      const ev = ctx.lastEvents[i];
      if (ev.type === 'systemLoaded') {
        rebuild(ev.to);
        break;
      }
    }

    const reduced = ctx.settings?.reducedMotion === true;
    if (reduced) return;

    for (let i = 0; i < spinners.length; i++) {
      spinners[i].mesh.rotation.y += spinners[i].speed * dt;
    }
    if (sunMat && sunMat.uniforms?.uTime) {
      sunMat.uniforms.uTime.value += dt;
    }
  }

  return { update };
}

/**
 * Standalone star model for the Models Browser.
 * @returns {{ object: THREE.Object3D, update: (elapsed: number, reducedMotion: boolean) => void, label: string }}
 */
export function buildStarModel(systemId = 'freehold') {
  const def = SYSTEMS[systemId];
  if (!def) {
    throw new Error(`Unknown system: ${systemId}`);
  }

  const group = new THREE.Group();

  // Sun mesh
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(def.sunRadius, 32, 24),
    makeSunMaterial(def.sunColor),
  );
  group.add(sun);

  // Glow halo
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeGlowTexture(def.sunColor),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  glow.scale.setScalar(def.sunRadius * 6);
  group.add(glow);

  // Slow rotation matching the live sun
  function update(elapsed, reducedMotion) {
    if (reducedMotion) return;
    const dt = 0.016; // Fixed timestep for deterministic rendering
    sun.rotation.y += 0.05 * dt;
  }

  return {
    object: group,
    update,
    label: `${def.name} Star`,
  };
}

/**
 * Standalone planet model for the Models Browser.
 * @returns {{ object: THREE.Object3D, update: (elapsed: number, reducedMotion: boolean) => void, label: string }}
 */
export function buildPlanetModel(systemId = 'freehold', slotIndex = 0) {
  const def = SYSTEMS[systemId];
  const slot = SLOTS[slotIndex];

  if (!def) {
    throw new Error(`Unknown system: ${systemId}`);
  }
  if (!slot) {
    throw new Error(`Invalid slot index: ${slotIndex}`);
  }

  // Tilt group for axial tilt
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = slot.tilt;

  // Planet mesh with faction-specific band palette
  const seed = def.worldSeed * (slotIndex + 1);
  const st = styleFor(def.faction);
  const mood = st.planetMood ?? 'warm';
  const tint = st.planetTint != null ? new THREE.Color(st.planetTint) : null;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(slot.radius, 32, 24),
    new THREE.MeshStandardMaterial({
      map: makePlanetTexture({ bands: bandsFor(slot, mood, tint), seed, width: 256, height: 128 }),
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  tiltGroup.add(mesh);

  const rng = makeRng(seed * 7919);
  const spinSpeed = 0.04 + rng() * 0.06;

  function update(elapsed, reducedMotion) {
    if (reducedMotion) return;
    const dt = 0.016;
    mesh.rotation.y += spinSpeed * dt;
  }

  return {
    object: tiltGroup,
    update,
    label: `${def.name} — planet ${slotIndex + 1}`,
  };
}

/** Number of available planet slots for enumeration. */
export const PLANET_SLOT_COUNT = SLOTS.length;
