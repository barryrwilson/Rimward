import * as THREE from 'three';
import { SYSTEMS } from '../game/state.js';
import { styleFor } from '../game/faction-style.js'; // wave 37: faction planet grading
import { addShipLightRig } from './ship-lighting.js';
import { getCelestialLayer } from './celestial-layer.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { resolveCelestialProfile } from './celestial-profiles.js';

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
 * Night-side / emissive planetary layer:
 * - 'cities': warm amber & cyan coastal micro-light clusters
 * - 'magma': glowing crimson-orange volcanic fissures & calderas
 * - 'biolum': cyan-mint & violet organic ocean blooms
 * - 'core_rift': jagged planetary mantle fracture veins
 * - 'none': compact 4x4 black stub texture
 */
function makeNightLightsTexture(seed, density, emissiveKind = 'cities') {
  const inactive = !emissiveKind || emissiveKind === 'none' || density <= 0;
  const w = inactive ? 4 : 512;
  const h = inactive ? 4 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');

  g.fillStyle = '#000000';
  g.fillRect(0, 0, w, h);

  if (!inactive) {
    const rng = makeRng(seed ^ 0x71947c);

    if (emissiveKind === 'magma' || emissiveKind === 'core_rift') {
      const cracks = Math.max(4, Math.round(density * (10 + rng() * 10)));
      const isRift = emissiveKind === 'core_rift';
      for (let c = 0; c < cracks; c++) {
        let x = rng() * w;
        let y = h * (0.16 + rng() * 0.68);
        const segs = isRift ? 10 + Math.floor(rng() * 12) : 6 + Math.floor(rng() * 10);
        g.strokeStyle = isRift
          ? (rng() < 0.55 ? 'rgba(255,148,74,0.85)' : 'rgba(196,120,255,0.75)')
          : (rng() < 0.7 ? 'rgba(255,104,36,0.9)' : 'rgba(255,196,72,0.85)');
        g.lineWidth = isRift ? (1.2 + rng() * 2.2) : (0.9 + rng() * 1.8);
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < segs; s++) {
          x += (rng() - 0.35) * 28;
          y = Math.max(8, Math.min(h - 8, y + (rng() - 0.5) * 22));
          g.lineTo(x, y);
        }
        g.stroke();
      }
    } else if (emissiveKind === 'biolum') {
      const blooms = Math.max(6, Math.round(density * (14 + rng() * 14)));
      for (let c = 0; c < blooms; c++) {
        const cx = rng() * w;
        const cy = h * (0.14 + rng() * 0.72);
        const rx = 8 + rng() * 24;
        const ry = 4 + rng() * 12;
        const br = 0.25 + rng() * 0.55;
        const cyan = rng() < 0.65;
        g.fillStyle = cyan
          ? `rgba(104,238,214,${br})`
          : `rgba(148,132,255,${br * 0.85})`;
        for (const dx of [0, -w, w]) {
          g.beginPath();
          g.ellipse(cx + dx, cy, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
          g.fill();
        }
      }
    } else {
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
  dayEmissive = 0.0,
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
      uDayEmissive: { value: dayEmissive },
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
      uniform float uDayEmissive;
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

        // Clustered night-side micro-lights / volcanic fissures / bioluminescence / rifts.
        if (uNightStrength > 0.01) {
          float nightMask = smoothstep(0.05, -0.22, ndotl);
          float emissiveWeight = max(nightMask, uDayEmissive);
          vec3 lights = texture2D(uNightMap, vUv).rgb;
          lit += lights * emissiveWeight * uNightStrength * 1.15;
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

const RING_STYLE_ID = Object.freeze({
  icy_wide: 0,
  dusty_narrow: 1,
  debris_arc: 2,
  ionized: 3,
});

/**
 * Planetary ring ShaderMaterial with concentric ice/dust banding, Cassini gaps,
 * style modulation (icy_wide / dusty_narrow / debris_arc / ionized), and an
 * exact analytical ray-sphere eclipse shadow cast by the host planet.
 */
function makePlanetaryRingMaterial({
  innerR,
  outerR,
  planetCenter,
  planetRadius,
  sunDir,
  colorA,
  colorB,
  opacity = 0.56,
  style = 'icy_wide',
  seed,
}) {
  const styleId = RING_STYLE_ID[style] ?? 0;
  const isIonized = style === 'ionized';
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uPlanetCenter: { value: planetCenter.clone() },
      uPlanetRadius: { value: planetRadius },
      uSunDir: { value: sunDir.clone().normalize() },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uOpacity: { value: opacity },
      uStyle: { value: styleId },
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
      uniform float uOpacity;
      uniform float uStyle;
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

        // Style-specific shaping: debris_arc breaks into clumpy azimuthal arcs;
        // dusty_narrow softens ringlets; ionized glows cleanly.
        if (uStyle > 1.5 && uStyle < 2.5) {
          float ang = atan(vLocalPos.y, vLocalPos.x);
          float arc = 0.5 + 0.5 * sin(ang * 3.0 + uSeed * 1.7 + t * 5.0);
          float clump = 0.5 + 0.5 * sin(ang * 11.0 - uSeed * 3.1);
          density *= smoothstep(0.18, 0.78, arc * 0.72 + clump * 0.28);
        } else if (uStyle > 0.5 && uStyle < 1.5) {
          density = edge * (0.42 + 0.58 * b1);
        }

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
        float shadowFloor = uStyle > 2.5 ? 0.45 : 0.045;
        col *= (shadowFloor + (1.0 - shadowFloor) * shadow);
        float alpha = density * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: isIonized ? THREE.AdditiveBlending : THREE.NormalBlending,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Swirling relativistic accretion disk shader for `singularity` systems.
 */
function makeAccretionDiskMaterial({ innerR, outerR, colorA, colorB }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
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
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uTime;
      varying vec3 vLocalPos;

      void main() {
        float r = length(vLocalPos.xy);
        float t = clamp((r - uInnerR) / max(uOuterR - uInnerR, 1.0), 0.0, 1.0);
        float ang = atan(vLocalPos.y, vLocalPos.x);
        float swirl = 0.5 + 0.5 * sin(ang * 4.0 - uTime * 0.9 + (1.0 - t) * 14.0);
        float hotInner = pow(1.0 - t, 1.8);
        float edge = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.65, t);
        vec3 col = mix(uColorA, uColorB, clamp(hotInner * 0.75 + swirl * 0.25, 0.0, 1.0));
        float hdr = mix(0.75, 2.2, hotInner) * (0.72 + 0.38 * swirl);
        float alpha = edge * (0.35 + 0.65 * hotInner);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * hdr, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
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

/** Convert spherical sky angles (az, el, dist) into scaled-space Vector3. */
function vecFromAzEl(az, el, dist) {
  const ce = Math.cos(el);
  return new THREE.Vector3(
    ce * Math.sin(az) * dist,
    Math.sin(el) * dist,
    -ce * Math.cos(az) * dist,
  );
}

function dayEmissiveFor(emissiveKind) {
  if (emissiveKind === 'magma' || emissiveKind === 'core_rift') return 0.34;
  if (emissiveKind === 'biolum') return 0.22;
  return 0.0;
}

/**
 * Modular star builder driven by `profile.star`.
 * Wave 2 (#434 `celestial-stars.js`) can drop straight into this seam.
 */
function buildStarFromProfile(celestialRoot, profile, def, spinners, timeMats) {
  const star = profile.star;
  const sunDir = new THREE.Vector3(star.sunDir[0], star.sunDir[1], star.sunDir[2]).normalize();
  const sunScaleNorm = THREE.MathUtils.clamp(((def?.sunRadius || 45) - 26) / 36, 0, 1);
  const sunDist = 14500;
  const baseVisualR = 1380 + sunScaleNorm * 720;
  const sunVisualR = baseVisualR * (star.angularScale || 1.0);
  const sunPos = sunDir.clone().multiplyScalar(sunDist);

  if (star.kind === 'singularity') {
    const horizonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(sunVisualR * 0.56, 40, 28),
      new THREE.MeshBasicMaterial({ color: 0x020105 }),
    );
    horizonMesh.name = 'celestial-sun';
    horizonMesh.position.copy(sunPos);
    horizonMesh.frustumCulled = false;
    celestialRoot.add(horizonMesh);

    const diskInner = sunVisualR * 0.72;
    const diskOuter = sunVisualR * 2.45;
    const diskMat = makeAccretionDiskMaterial({
      innerR: diskInner,
      outerR: diskOuter,
      colorA: star.color,
      colorB: star.secondaryColor,
    });
    const diskMesh = new THREE.Mesh(
      new THREE.RingGeometry(diskInner, diskOuter, 96, 1),
      diskMat,
    );
    diskMesh.name = 'celestial-singularity-disk';
    diskMesh.position.copy(sunPos);
    diskMesh.lookAt(0, 0, 0);
    diskMesh.rotateX(1.18);
    diskMesh.rotateZ(0.28);
    diskMesh.frustumCulled = false;
    celestialRoot.add(diskMesh);
    timeMats.push(diskMat);

    const haloTex = makeGlowTexture(star.color);
    const haloSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    haloSprite.name = 'celestial-sun-halo';
    haloSprite.position.copy(sunPos);
    haloSprite.scale.setScalar(sunVisualR * 5.4);
    haloSprite.frustumCulled = false;
    celestialRoot.add(haloSprite);
    return;
  }

  // Primary stellar photosphere
  const sunMat = makeCelestialSunMaterial(star.color);
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(sunVisualR, 40, 28),
    sunMat,
  );
  sunMesh.name = 'celestial-sun';
  sunMesh.position.copy(sunPos);
  sunMesh.frustumCulled = false;
  celestialRoot.add(sunMesh);
  spinners.push({ mesh: sunMesh, speed: star.kind === 'pulsar' ? 0.045 : 0.004 });
  timeMats.push(sunMat);

  const glowTex = makeGlowTexture(star.color);
  const innerCorona = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: star.kind === 'white_dwarf' ? 0.85 : 0.92,
      depthWrite: false,
    }),
  );
  innerCorona.name = 'celestial-sun-corona';
  innerCorona.position.copy(sunPos);
  innerCorona.scale.setScalar(sunVisualR * (star.kind === 'red_giant' ? 2.8 : 3.1));
  innerCorona.frustumCulled = false;
  celestialRoot.add(innerCorona);

  const outerGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: star.kind === 'white_dwarf' ? 0.3 : 0.42,
      depthWrite: false,
    }),
  );
  outerGlow.name = 'celestial-sun-halo';
  outerGlow.position.copy(sunPos);
  outerGlow.scale.setScalar(sunVisualR * (star.kind === 'red_giant' ? 6.4 : 7.8));
  outerGlow.frustumCulled = false;
  celestialRoot.add(outerGlow);

  if (star.kind === 'binary_pair' && star.companionScale > 0) {
    const [dAz, dEl] = star.companionOffset || [0.14, -0.05];
    const compPos = vecFromAzEl(star.az + dAz, star.el + dEl, sunDist * 1.03);
    const compR = sunVisualR * star.companionScale;
    const compMat = makeCelestialSunMaterial(star.secondaryColor);
    const compMesh = new THREE.Mesh(
      new THREE.SphereGeometry(compR, 32, 22),
      compMat,
    );
    compMesh.name = 'celestial-sun-companion';
    compMesh.position.copy(compPos);
    compMesh.frustumCulled = false;
    celestialRoot.add(compMesh);
    spinners.push({ mesh: compMesh, speed: -0.006 });
    timeMats.push(compMat);

    const compGlowTex = makeGlowTexture(star.secondaryColor);
    const compCorona = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: compGlowTex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      }),
    );
    compCorona.name = 'celestial-sun-companion-corona';
    compCorona.position.copy(compPos);
    compCorona.scale.setScalar(compR * 3.4);
    compCorona.frustumCulled = false;
    celestialRoot.add(compCorona);
  } else if (star.kind === 'pulsar') {
    const jetLen = sunVisualR * 9.5;
    const jetGeo = new THREE.ConeGeometry(sunVisualR * 0.52, jetLen, 16, 1, true);
    const jetMat = new THREE.MeshBasicMaterial({
      color: star.secondaryColor,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const jetGroup = new THREE.Group();
    jetGroup.name = 'celestial-pulsar-jets';
    jetGroup.position.copy(sunPos);
    jetGroup.rotation.z = 0.42;
    jetGroup.rotation.x = 0.25;
    const jetN = new THREE.Mesh(jetGeo, jetMat);
    jetN.position.y = jetLen * 0.5;
    jetN.rotation.x = Math.PI;
    jetN.frustumCulled = false;
    const jetS = new THREE.Mesh(jetGeo, jetMat);
    jetS.position.y = -jetLen * 0.5;
    jetS.frustumCulled = false;
    jetGroup.add(jetN, jetS);
    celestialRoot.add(jetGroup);
    spinners.push({ mesh: jetGroup, speed: 0.08 });
  } else if (star.kind === 'veil_locus') {
    const locusMat = makeAccretionDiskMaterial({
      innerR: sunVisualR * 1.45,
      outerR: sunVisualR * 2.55,
      colorA: star.secondaryColor,
      colorB: star.color,
    });
    const locusRing = new THREE.Mesh(
      new THREE.RingGeometry(sunVisualR * 1.45, sunVisualR * 2.55, 72, 1),
      locusMat,
    );
    locusRing.name = 'celestial-veil-locus-ring';
    locusRing.position.copy(sunPos);
    locusRing.lookAt(0, 0, 0);
    locusRing.rotateX(0.55);
    locusRing.frustumCulled = false;
    celestialRoot.add(locusRing);
    timeMats.push(locusMat);
  }
}

/**
 * Modular hero planet builder driven by `profile.hero`.
 * Wave 2 (#435 `celestial-planets.js`) can drop straight into this seam.
 */
function buildHeroPlanetFromProfile(celestialRoot, profile, sunDir, spinners) {
  const hero = profile.hero;
  const rng = makeRng((hero.seed ^ 0x41a2b3) >>> 0);
  const heroPos = vecFromAzEl(hero.az, hero.el, hero.dist);

  const heroGroup = new THREE.Group();
  heroGroup.name = 'celestial-hero-planet';
  heroGroup.position.copy(heroPos);
  heroGroup.rotation.z = hero.tiltZ;
  heroGroup.rotation.x = hero.tiltX;
  celestialRoot.add(heroGroup);

  const hasNight = hero.emissiveKind !== 'none' && hero.nightLightDensity > 0;
  const heroSurfTex = makePlanetTexture({
    bands: hero.palette,
    seed: hero.seed,
    width: 512,
    height: 256,
  });
  const heroNightTex = makeNightLightsTexture(
    hero.seed,
    hasNight ? hero.nightLightDensity : 0,
    hero.emissiveKind,
  );
  const heroMesh = new THREE.Mesh(
    new THREE.SphereGeometry(hero.radius, 64, 48),
    makePlanetSurfaceMaterial({
      surfaceMap: heroSurfTex,
      nightMap: heroNightTex,
      sunDir,
      atmoColor: hero.atmoColor,
      sunsetColor: hero.sunsetColor,
      atmoStrength: hero.atmoStrength,
      nightStrength: hasNight ? 1.0 : 0.0,
      dayEmissive: dayEmissiveFor(hero.emissiveKind),
    }),
  );
  heroMesh.rotation.y = rng() * Math.PI * 2;
  heroGroup.add(heroMesh);
  spinners.push({ mesh: heroMesh, speed: hero.spinSpeed });

  // Drifting cloud deck — built only when biome has clouds.
  if (hero.hasClouds) {
    const cloudTex = makeCloudTexture(hero.seed);
    const cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(hero.radius * 1.012, 48, 36),
      makeCloudShellMaterial(cloudTex, sunDir, hero.cloudTint),
    );
    cloudMesh.name = 'celestial-hero-clouds';
    cloudMesh.rotation.y = rng() * Math.PI * 2;
    heroGroup.add(cloudMesh);
    spinners.push({ mesh: cloudMesh, speed: hero.spinSpeed * 1.55 });
  }

  // Outer Rayleigh atmosphere halo shell — omitted for airless barren worlds.
  if (hero.atmoStrength > 0.01) {
    const atmoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(hero.radius * 1.065, 48, 36),
      makeAtmosphereHaloMaterial(hero.atmoColor, sunDir, hero.atmoStrength * 0.82),
    );
    atmoMesh.name = 'celestial-hero-atmo';
    heroGroup.add(atmoMesh);
  }

  // Planetary rings with analytical planet-sphere shadow — driven by profile.
  if (hero.rings && hero.rings.style !== 'none') {
    const innerR = hero.radius * hero.rings.innerMult;
    const outerR = hero.radius * hero.rings.outerMult;
    const ringGeo = new THREE.RingGeometry(innerR, outerR, 96, 1);
    const ringMat = makePlanetaryRingMaterial({
      innerR,
      outerR,
      planetCenter: heroPos,
      planetRadius: hero.radius,
      sunDir,
      colorA: hero.rings.colorA,
      colorB: hero.rings.colorB,
      opacity: hero.rings.opacity,
      style: hero.rings.style,
      seed: hero.seed,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.name = 'celestial-hero-rings';
    ringMesh.rotation.x = Math.PI * 0.5;
    heroGroup.add(ringMesh);
  }
}

/**
 * Modular companion moon builder driven by an entry of `profile.moons`.
 * Wave 2 (#435 `celestial-planets.js`) can drop straight into this seam.
 */
function buildMoonFromProfile(celestialRoot, moon, index, sunDir, spinners) {
  const rng = makeRng((moon.seed ^ 0x2f1e3d) >>> 0);
  const mPos = vecFromAzEl(moon.az, moon.el, moon.dist);
  const mGroup = new THREE.Group();
  mGroup.name = `celestial-moon-${index}`;
  mGroup.position.copy(mPos);
  mGroup.rotation.z = moon.tiltZ;
  celestialRoot.add(mGroup);

  const hasNight = moon.emissiveKind && moon.emissiveKind !== 'none';
  const mSurfTex = makePlanetTexture({
    bands: moon.palette,
    seed: moon.seed,
    width: 256,
    height: 128,
  });
  const mNightTex = makeNightLightsTexture(
    moon.seed,
    hasNight ? 0.65 : 0,
    moon.emissiveKind || 'none',
  );
  const mMesh = new THREE.Mesh(
    new THREE.SphereGeometry(moon.radius, 36, 26),
    makePlanetSurfaceMaterial({
      surfaceMap: mSurfTex,
      nightMap: mNightTex,
      sunDir,
      atmoColor: moon.atmoColor,
      sunsetColor: moon.sunsetColor,
      atmoStrength: moon.atmoStrength,
      nightStrength: hasNight ? 0.85 : 0.0,
      dayEmissive: dayEmissiveFor(moon.emissiveKind),
    }),
  );
  mMesh.rotation.y = rng() * Math.PI * 2;
  mGroup.add(mMesh);
  spinners.push({ mesh: mMesh, speed: moon.spinSpeed });

  if (moon.hasClouds) {
    const mCloudTex = makeCloudTexture(moon.seed);
    const mCloud = new THREE.Mesh(
      new THREE.SphereGeometry(moon.radius * 1.016, 28, 20),
      makeCloudShellMaterial(mCloudTex, sunDir, 0xf2f7ff),
    );
    mCloud.rotation.y = rng() * Math.PI * 2;
    mGroup.add(mCloud);
    spinners.push({ mesh: mCloud, speed: moon.spinSpeed * 1.45 });
  }

  if (moon.atmoStrength > 0.25) {
    const mAtmo = new THREE.Mesh(
      new THREE.SphereGeometry(moon.radius * 1.06, 28, 20),
      makeAtmosphereHaloMaterial(moon.atmoColor, sunDir, moon.atmoStrength * 0.65),
    );
    mGroup.add(mAtmo);
  }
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
      for (const tex of [m.map, m.emissiveMap, m.alphaMap]) {
        if (tex && !seenTex.has(tex)) {
          seenTex.add(tex);
          tex.dispose();
        }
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
  let timeMats = [];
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

      const profile = resolveCelestialProfile(def);
      const sunDir = new THREE.Vector3(
        profile.star.sunDir[0],
        profile.star.sunDir[1],
        profile.star.sunDir[2],
      ).normalize();

      // --- Playable-space lighting rig (aligned to the visible celestial sun) ---
      lightRoot = new THREE.Group();
      lightRoot.name = 'solar-lights';
      const rig = addShipLightRig(lightRoot, { keyColor: profile.star.color });
      if (rig?.key) {
        rig.key.position.copy(sunDir);
        rig.key.intensity *= Math.max(0.75, profile.star.keyIntensityScale ?? 1.0);
      }
      if (rig?.rim) rig.rim.position.copy(sunDir).negate();
      ctx.scene.add(lightRoot);

      // --- Scaled-space celestial backdrop ---
      celestialRoot = new THREE.Group();
      celestialRoot.name = 'celestial-system';
      skyParent.add(celestialRoot);

      spinners = [];
      timeMats = [];

      // 1. Distant Star (main sequence, red giant, binary, white dwarf, pulsar, singularity, veil locus)
      buildStarFromProfile(celestialRoot, profile, def, spinners, timeMats);

      // 2. Hero Low-Orbit Planet (biome surface, optional clouds/atmosphere/rings/emissives)
      buildHeroPlanetFromProfile(celestialRoot, profile, sunDir, spinners);

      // 3. Companion Moons / Sister Worlds (0–3 distinct bodies)
      for (let i = 0; i < profile.moons.length; i++) {
        buildMoonFromProfile(celestialRoot, profile.moons[i], i, sunDir, spinners);
      }
    });
  }

  function rebuild(to) {
    ctx.config.world.sunRadius = 0;
    disposeObject(lightRoot);
    disposeObject(celestialRoot);
    lightRoot = null;
    celestialRoot = null;
    timeMats = [];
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
    for (let i = 0; i < timeMats.length; i++) {
      const m = timeMats[i];
      if (m.uniforms?.uTime) {
        m.uniforms.uTime.value += dt;
      }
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
