import * as THREE from 'three';

/**
 * Distinct planet, moon & planetary ring biome shader suite (Issue #435).
 *
 * All surface relief, biomes, night-side emissives, drifting clouds, and
 * planetary rings are evaluated procedurally in 3D object-space GLSL
 * (`normalize(vObjDir)`) with scale-invariant normal perturbation:
 *   - Zero equirectangular UV seam and zero polar pinching
 *   - Crisp infinite close-horizon detail with negligible memory footprint
 *   - Zero module-level THREE allocations (0 Math.random() calls on import)
 *   - Zero per-frame allocations (returns `{ group, spinners, timeUniforms }`)
 *   - 100% disposable per build (no shared geometries, materials, or textures)
 */

// ---------------------------------------------------------------------------
// Public frozen vocabularies & pure JS defaults (zero THREE allocations)
// ---------------------------------------------------------------------------

export const PLANET_BIOMES = Object.freeze([
  'continental_ocean',
  'banded_gas_giant',
  'volcanic_magma',
  'cryo_ice',
  'arid_canyon',
  'cratered_barren',
  'shattered_world',
  'living_bioluminescent',
  'ecumenopolis',
]);

export const RING_STYLES = Object.freeze([
  'none',
  'icy_wide',
  'dusty_narrow',
  'debris_arc',
  'ionized',
]);

const EMISSIVE_KIND_ID = Object.freeze({
  none: 0,
  cities: 1,
  magma: 2,
  biolum: 3,
  core_rift: 4,
});

const RING_STYLE_ID = Object.freeze({
  icy_wide: 0,
  dusty_narrow: 1,
  debris_arc: 2,
  ionized: 3,
});

const NO_RINGS = Object.freeze({
  style: 'none',
  innerMult: 0,
  outerMult: 0,
  colorA: 0x000000,
  colorB: 0x000000,
  opacity: 0,
});

const RING_STYLE_DEFAULTS = Object.freeze({
  icy_wide: Object.freeze({
    style: 'icy_wide',
    innerMult: 1.32,
    outerMult: 2.24,
    colorA: 0xe6d8c0,
    colorB: 0x9eb0c2,
    opacity: 0.58,
  }),
  dusty_narrow: Object.freeze({
    style: 'dusty_narrow',
    innerMult: 1.38,
    outerMult: 1.86,
    colorA: 0xc27b52,
    colorB: 0x6b3d2a,
    opacity: 0.48,
  }),
  debris_arc: Object.freeze({
    style: 'debris_arc',
    innerMult: 1.26,
    outerMult: 2.12,
    colorA: 0xa494b2,
    colorB: 0x4e445a,
    opacity: 0.56,
  }),
  ionized: Object.freeze({
    style: 'ionized',
    innerMult: 1.36,
    outerMult: 2.14,
    colorA: 0x6fd8e8,
    colorB: 0x7a5cff,
    opacity: 0.64,
  }),
});

const BIOME_PREVIEW_DEFAULTS = Object.freeze({
  continental_ocean: Object.freeze({
    label: 'Planet — Continental Ocean',
    biome: 'continental_ocean',
    palette: Object.freeze(['#265684', '#4a8b68', '#c8a674']),
    atmoColor: 0x6ec0ff,
    sunsetColor: 0xff8244,
    atmoStrength: 0.95,
    hasClouds: true,
    cloudTint: 0xfff8ee,
    nightLightDensity: 0.88,
    emissiveKind: 'cities',
    tiltZ: 0.26,
    tiltX: 0.14,
    spinSpeed: 0.0038,
    seed: 104729,
    rings: RING_STYLE_DEFAULTS.icy_wide,
  }),
  banded_gas_giant: Object.freeze({
    label: 'Planet — Banded Gas Giant',
    biome: 'banded_gas_giant',
    palette: Object.freeze(['#c69a66', '#e8caa0', '#845836']),
    atmoColor: 0xdfc49c,
    sunsetColor: 0xf08c4e,
    atmoStrength: 0.92,
    hasClouds: true,
    cloudTint: 0xfaf0df,
    nightLightDensity: 0,
    emissiveKind: 'none',
    tiltZ: 0.22,
    tiltX: 0.16,
    spinSpeed: 0.0046,
    seed: 204811,
    rings: RING_STYLE_DEFAULTS.icy_wide,
  }),
  volcanic_magma: Object.freeze({
    label: 'Planet — Volcanic Magma',
    biome: 'volcanic_magma',
    palette: Object.freeze(['#341a16', '#6e2c1e', '#d65828']),
    atmoColor: 0xe86c42,
    sunsetColor: 0xff4c24,
    atmoStrength: 0.76,
    hasClouds: true,
    cloudTint: 0xc88a72,
    nightLightDensity: 0.92,
    emissiveKind: 'magma',
    tiltZ: 0.3,
    tiltX: -0.1,
    spinSpeed: 0.0042,
    seed: 309123,
    rings: RING_STYLE_DEFAULTS.dusty_narrow,
  }),
  cryo_ice: Object.freeze({
    label: 'Planet — Cryo Ice',
    biome: 'cryo_ice',
    palette: Object.freeze(['#8cc0d2', '#e0f4fc', '#386c84']),
    atmoColor: 0x72dcf0,
    sunsetColor: 0xd8a888,
    atmoStrength: 0.88,
    hasClouds: true,
    cloudTint: 0xe8f8ff,
    nightLightDensity: 0.38,
    emissiveKind: 'cities',
    tiltZ: -0.22,
    tiltX: 0.16,
    spinSpeed: 0.0034,
    seed: 412567,
    rings: Object.freeze({
      style: 'icy_wide',
      innerMult: 1.28,
      outerMult: 2.26,
      colorA: 0xdaf4fa,
      colorB: 0x5eaab8,
      opacity: 0.6,
    }),
  }),
  arid_canyon: Object.freeze({
    label: 'Planet — Arid Canyon',
    biome: 'arid_canyon',
    palette: Object.freeze(['#a85c3a', '#d89668', '#66301e']),
    atmoColor: 0xdca06e,
    sunsetColor: 0xf47a40,
    atmoStrength: 0.62,
    hasClouds: true,
    cloudTint: 0xf2dec8,
    nightLightDensity: 0.3,
    emissiveKind: 'cities',
    tiltZ: 0.18,
    tiltX: 0.08,
    spinSpeed: 0.0036,
    seed: 519231,
    rings: NO_RINGS,
  }),
  cratered_barren: Object.freeze({
    label: 'Moon — Cratered Barren',
    biome: 'cratered_barren',
    palette: Object.freeze(['#5c606c', '#8e94a2', '#30343e']),
    atmoColor: 0x000000,
    sunsetColor: 0x000000,
    atmoStrength: 0,
    hasClouds: false,
    cloudTint: 0xffffff,
    nightLightDensity: 0,
    emissiveKind: 'none',
    tiltZ: 0.12,
    tiltX: 0.06,
    spinSpeed: 0.0044,
    seed: 628447,
    rings: NO_RINGS,
  }),
  shattered_world: Object.freeze({
    label: 'Planet — Shattered World',
    biome: 'shattered_world',
    palette: Object.freeze(['#3c3448', '#6c5a7e', '#1e1828']),
    atmoColor: 0x8e78b0,
    sunsetColor: 0xe07a48,
    atmoStrength: 0.36,
    hasClouds: false,
    cloudTint: 0x9e92b4,
    nightLightDensity: 0.88,
    emissiveKind: 'core_rift',
    tiltZ: -0.34,
    tiltX: 0.18,
    spinSpeed: 0.0032,
    seed: 734911,
    rings: RING_STYLE_DEFAULTS.debris_arc,
  }),
  living_bioluminescent: Object.freeze({
    label: 'Planet — Living Bioluminescent',
    biome: 'living_bioluminescent',
    palette: Object.freeze(['#1d3454', '#469e8e', '#b4f0dc']),
    atmoColor: 0x6ae4cc,
    sunsetColor: 0x8a68ff,
    atmoStrength: 0.94,
    hasClouds: true,
    cloudTint: 0xc4f4ee,
    nightLightDensity: 0.95,
    emissiveKind: 'biolum',
    tiltZ: -0.26,
    tiltX: 0.2,
    spinSpeed: 0.0044,
    seed: 841223,
    rings: RING_STYLE_DEFAULTS.ionized,
  }),
  ecumenopolis: Object.freeze({
    label: 'Planet — Ecumenopolis',
    biome: 'ecumenopolis',
    palette: Object.freeze(['#3c4650', '#6e7e8e', '#222830']),
    atmoColor: 0x7abae0,
    sunsetColor: 0xf4944e,
    atmoStrength: 0.88,
    hasClouds: true,
    cloudTint: 0xdce4ea,
    nightLightDensity: 0.96,
    emissiveKind: 'cities',
    tiltZ: 0.16,
    tiltX: 0.1,
    spinSpeed: 0.0035,
    seed: 951773,
    rings: NO_RINGS,
  }),
});

// ---------------------------------------------------------------------------
// Deterministic PRNG & pure math helpers (zero Math.random)
// ---------------------------------------------------------------------------

function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function vecFromAzEl(az, el, dist) {
  const ce = Math.cos(el);
  return new THREE.Vector3(
    ce * Math.sin(az) * dist,
    Math.sin(el) * dist,
    -ce * Math.cos(az) * dist,
  );
}

function normalizeSunDir(sunDir) {
  if (sunDir && sunDir.isVector3) {
    return sunDir.clone().normalize();
  }
  if (Array.isArray(sunDir) && sunDir.length >= 3) {
    return new THREE.Vector3(sunDir[0], sunDir[1], sunDir[2]).normalize();
  }
  return new THREE.Vector3(0.75, 0.35, 0.55).normalize();
}

function seedOffsetVec3(seed) {
  const rng = makeRng((seed ^ 0x9e3779b9) >>> 0);
  return new THREE.Vector3(
    (rng() - 0.5) * 32.0,
    (rng() - 0.5) * 32.0,
    (rng() - 0.5) * 32.0,
  );
}

function resolveBiomeKey(biome) {
  return Object.hasOwn(BIOME_PREVIEW_DEFAULTS, biome) ? biome : 'continental_ocean';
}

// ---------------------------------------------------------------------------
// Shared GLSL Shader Modules (3D object-space noise, Voronoi, bump, lighting)
// ---------------------------------------------------------------------------

const PLANET_VERTEX_SHADER = /* glsl */ `
  varying vec3 vObjDir;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vAxisX;
  varying vec3 vAxisY;
  varying vec3 vAxisZ;

  void main() {
    vObjDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    mat3 m3 = mat3(modelMatrix);
    vAxisX = normalize(m3 * vec3(1.0, 0.0, 0.0));
    vAxisY = normalize(m3 * vec3(0.0, 1.0, 0.0));
    vAxisZ = normalize(m3 * vec3(0.0, 0.0, 1.0));
    vWorldNormal = normalize(m3 * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GLSL_NOISE_3D = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  vec3 hash33(vec3 p3) {
    p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yxz + 33.33);
    return fract((p3.xxy + p3.yxx) * p3.zyx);
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash3(i + vec3(0.0, 0.0, 0.0)), hash3(i + vec3(1.0, 0.0, 0.0)), u.x),
        mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), u.x),
        u.y
      ),
      mix(
        mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), u.x),
        mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), u.x),
        u.y
      ),
      u.z
    );
  }

  float fbm4(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.07 + vec3(1.73, -1.29, 0.91);
      a *= 0.5;
    }
    return v;
  }

  float fbm5(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise3(p);
      p = p * 2.08 + vec3(1.73, -1.29, 0.91);
      a *= 0.5;
    }
    return v;
  }

  float ridged4(vec3 p) {
    float v = 0.0;
    float a = 0.54;
    float weight = 1.0;
    for (int i = 0; i < 4; i++) {
      float n = 1.0 - abs(noise3(p) * 2.0 - 1.0);
      n = n * n * weight;
      weight = clamp(n * 1.85, 0.15, 1.0);
      v += a * n;
      p = p * 2.12 + vec3(-1.41, 2.03, -0.87);
      a *= 0.5;
    }
    return v;
  }

  vec3 fbmWarp3(vec3 p) {
    return vec3(
      fbm4(p + vec3(3.1, 7.4, -2.2)) - 0.5,
      fbm4(p + vec3(-5.3, 1.9, 6.7)) - 0.5,
      fbm4(p + vec3(2.8, -6.1, -4.5)) - 0.5
    );
  }
`;

const GLSL_VORONOI_EDGE = /* glsl */ `
  // Returns vec2(borderDistance, cellIdHash) for crisp 3D polygonal cracks.
  vec2 voronoiEdge3(vec3 x) {
    vec3 n = floor(x);
    vec3 f = fract(x);
    vec3 mg = vec3(0.0);
    vec3 mr = vec3(0.0);
    float md = 8.0;
    float cellId = 0.0;

    for (int k = -1; k <= 1; k++) {
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec3 g = vec3(float(i), float(j), float(k));
          vec3 o = hash33(n + g);
          vec3 r = g + o - f;
          float d = dot(r, r);
          if (d < md) {
            md = d;
            mr = r;
            mg = g;
            cellId = o.x;
          }
        }
      }
    }

    float edgeDist = 8.0;
    for (int k = -1; k <= 1; k++) {
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec3 g = mg + vec3(float(i), float(j), float(k));
          vec3 o = hash33(n + g);
          vec3 r = g + o - f;
          vec3 diff = r - mr;
          if (dot(diff, diff) > 1e-5) {
            float d = dot(0.5 * (mr + r), normalize(diff));
            edgeDist = min(edgeDist, d);
          }
        }
      }
    }
    return vec2(edgeDist, cellId);
  }
`;

const GLSL_VORONOI_CRATER = /* glsl */ `
  // Returns vec4(heightDelta, rimMask, floorMask, ejectaMask) for 3D impact craters.
  vec4 craterLayer(vec3 p, float scale, float densityCut, float depthScale) {
    vec3 x = p * scale;
    vec3 n = floor(x);
    vec3 f = fract(x);
    float hAcc = 0.0;
    float rimAcc = 0.0;
    float floorAcc = 0.0;
    float ejectaAcc = 0.0;

    for (int k = -1; k <= 1; k++) {
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec3 g = vec3(float(i), float(j), float(k));
          vec3 h = hash33(n + g);
          if (h.z < densityCut) continue;
          vec3 center = g + 0.18 + 0.64 * h;
          vec3 delta = f - center;
          float dist = length(delta);
          float rad = mix(0.22, 0.44, h.x);
          float r = dist / rad;
          if (r < 1.55) {
            // Concave crater bowl with flat-ish bottom
            float bowl = smoothstep(0.92, 0.12, r);
            float flatFloor = smoothstep(0.55, 0.08, r);
            float bowlDepth = -(bowl * 0.78 + flatFloor * 0.14) * depthScale;

            // Sharp raised annular rim around r ~ 0.90
            float rim = exp(-pow((r - 0.90) / 0.16, 2.0));
            float outerSlope = smoothstep(1.32, 0.92, r) * smoothstep(0.72, 0.92, r);
            float rimH = (rim * 0.42 + outerSlope * 0.14) * depthScale;

            // Faint bright radial ejecta rays on fresher craters
            vec3 dirN = delta / max(dist, 1e-4);
            float rayAng = noise3(dirN * 6.5 + h * 19.0);
            float rays = smoothstep(0.52, 0.88, rayAng) *
              smoothstep(1.55, 0.92, r) * smoothstep(0.75, 0.98, r) *
              step(0.58, h.y);

            hAcc += bowlDepth + rimH;
            rimAcc = max(rimAcc, rim * smoothstep(0.2, 0.9, depthScale));
            floorAcc = max(floorAcc, flatFloor * 0.85);
            ejectaAcc = max(ejectaAcc, rays);
          }
        }
      }
    }
    return vec4(hAcc, rimAcc, floorAcc, ejectaAcc);
  }
`;

const GLSL_BUMP_AND_LIGHTING = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uCol0;
  uniform vec3 uCol1;
  uniform vec3 uCol2;
  uniform vec3 uAtmoColor;
  uniform vec3 uSunsetColor;
  uniform float uAtmoStrength;
  uniform float uNightDensity;
  uniform float uEmissiveKind;
  uniform vec3 uSeedOffset;
  uniform float uTime;

  varying vec3 vObjDir;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vAxisX;
  varying vec3 vAxisY;
  varying vec3 vAxisZ;

  // Scale-invariant surface gradient bump on the unit sphere (works at r=18 and r=1500).
  vec3 computeBumpedWorldNormal(vec3 pObj, float h, float strength, float viewFacing) {
    if (strength <= 0.0001) return normalize(vWorldNormal);
    vec3 dpdx = dFdx(pObj);
    vec3 dpdy = dFdy(pObj);
    vec3 r1 = cross(dpdy, pObj);
    vec3 r2 = cross(pObj, dpdx);
    float det = dot(dpdx, r1);
    float absDet = abs(det);
    if (absDet < 1e-7) return normalize(vWorldNormal);
    vec3 grad = (dFdx(h) * r1 + dFdy(h) * r2) / det;
    float gLen = length(grad);
    float maxG = 6.0;
    if (gLen > maxG) grad *= maxG / gLen;
    // Softly attenuate bump near extreme limb silhouette to avoid grazing aliasing.
    float limbFade = smoothstep(0.03, 0.22, viewFacing);
    vec3 objN = normalize(pObj - grad * (strength * limbFade));
    return normalize(objN.x * vAxisX + objN.y * vAxisY + objN.z * vAxisZ);
  }

  vec3 shadeOrbitalPlanet(
    vec3 albedo,
    vec3 geomN,
    vec3 bumpN,
    vec3 viewDir,
    vec3 sunDir,
    float specMask,
    float specPower,
    float specIntensity,
    vec3 specTint,
    vec3 emissiveColor,
    float dayEmissiveFloor,
    float ambientFloor
  ) {
    float geomNdotL = dot(geomN, sunDir);
    float bumpNdotL = dot(bumpN, sunDir);

    // Horizon visibility mask keeps bumped faces on the deep night side from falsely lighting up.
    float horizonVis = smoothstep(-0.18, 0.10, geomNdotL);
    float softWrap = smoothstep(-0.14, 0.78, geomNdotL);
    float direct = pow(max(bumpNdotL, 0.0), 0.90) * horizonVis;

    // Slight diffuse darkening inside shadowed slopes near the terminator.
    float reliefDiff = mix(softWrap * 0.16, 0.96 * direct + 0.14 * softWrap, 0.92);
    vec3 lit = albedo * (ambientFloor + reliefDiff);

    // Blinn-Phong specular glint (strictly masked by specMask + sunlit hemisphere).
    if (specMask > 0.002 && specIntensity > 0.002) {
      vec3 halfVec = normalize(sunDir + viewDir);
      float specAngle = max(dot(bumpN, halfVec), 0.0);
      float spec = pow(max(specAngle, 1e-4), specPower) * specMask * specIntensity;
      float specSunMask = smoothstep(-0.04, 0.28, geomNdotL);
      lit += specTint * spec * specSunMask;
    }

    // Atmospheric terminator sunset scatter & Fresnel Rayleigh limb (zero when uAtmoStrength == 0).
    if (uAtmoStrength > 0.005) {
      float ndotv = clamp(dot(geomN, viewDir), 0.0, 1.0);
      float term = exp(-pow((geomNdotL - 0.02) / 0.13, 2.0));
      lit += uSunsetColor * term * 0.26 * uAtmoStrength;

      float fresnel = pow(max(1.0 - ndotv, 1e-4), 3.15);
      float sunMask = smoothstep(-0.26, 0.36, geomNdotL);
      lit += uAtmoColor * fresnel * sunMask * 0.96 * uAtmoStrength;

      // Subtle cool starlight rim on the night limb so atmospheric worlds separate from black space.
      float nightRim = pow(max(1.0 - ndotv, 1e-4), 5.0) * (1.0 - sunMask);
      lit += uAtmoColor * nightRim * 0.075 * uAtmoStrength;
    }

    // Night-side (and optional day-visible) HDR emissives: cities, magma, biolum, core rifts.
    float nightMask = smoothstep(0.06, -0.22, geomNdotL);
    float emWeight = max(nightMask, dayEmissiveFloor);
    lit += emissiveColor * emWeight;

    return lit;
  }
`;

// ---------------------------------------------------------------------------
// 9 Specialized Per-Biome Fragment Shaders
// ---------------------------------------------------------------------------

function makeBiomeFragmentShader(biome) {
  switch (biome) {
    case 'continental_ocean':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_BUMP_AND_LIGHTING}

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          vec3 sp = p * 2.35 + uSeedOffset;
          vec3 warp = fbmWarp3(sp * 0.95);
          float cont = fbm5(sp + warp * 0.85);
          float detail = fbm4(p * 11.0 + uSeedOffset * 1.4);
          float elev = cont * 0.82 + detail * 0.18;

          float seaLevel = 0.49;
          float landMask = smoothstep(seaLevel - 0.012, seaLevel + 0.016, elev);
          float waterMask = 1.0 - landMask;

          // Polar ice caps with organic coastlines
          float lat = abs(p.y);
          float iceEdge = 0.78 + (detail - 0.5) * 0.14 + (cont - 0.5) * 0.08;
          float iceMask = smoothstep(iceEdge - 0.04, iceEdge + 0.04, lat);

          // Ocean depth gradient: abyssal blue -> turquoise continental shelf
          float shelf = smoothstep(seaLevel - 0.11, seaLevel, elev);
          vec3 deepOcean = uCol0 * 0.48;
          vec3 shallowOcean = mix(uCol0 * 1.15, uCol1, 0.34);
          vec3 oceanCol = mix(deepOcean, shallowOcean, shelf * shelf);

          // Continents: coastal emerald lowlands -> interior ochre highlands -> ridged snow peaks
          float aridNoise = fbm4(p * 3.6 - uSeedOffset * 0.7);
          float aridity = clamp(aridNoise * 0.75 + (1.0 - lat) * 0.35 - 0.18, 0.0, 1.0);
          float landElev = clamp((elev - seaLevel) / 0.36, 0.0, 1.0);
          float ridge = ridged4(p * 6.8 + warp * 0.6 + uSeedOffset);
          float mountain = smoothstep(0.42, 0.86, ridge) * smoothstep(0.14, 0.62, landElev);

          vec3 lowland = mix(uCol1 * 0.92, uCol2 * 1.05, smoothstep(0.32, 0.74, aridity));
          vec3 rockCol = mix(uCol2 * 0.58, vec3(0.46, 0.44, 0.42), 0.55);
          vec3 landCol = mix(lowland, rockCol, smoothstep(0.28, 0.78, mountain + landElev * 0.35));
          float snowLine = smoothstep(0.68, 0.88, mountain * 0.75 + landElev * 0.45);
          landCol = mix(landCol, vec3(0.90, 0.93, 0.97), snowLine * 0.85);

          vec3 albedo = mix(oceanCol, landCol, landMask);
          albedo = mix(albedo, vec3(0.86, 0.93, 0.98), iceMask);

          // Relief height: continuous 0 at shoreline (avoids 2x2 dFdx/dFdy cliff stair-steps)
          float waveMicro = (noise3(p * 34.0 + vec3(uTime * 0.04, 0.0, -uTime * 0.03)) - 0.5) * 0.012;
          float height = waterMask * waveMicro + landMask * (landElev * 0.42 + mountain * 0.62);
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.065, viewFacing);

          // Blinn-Phong specular glint strictly on unfrozen ocean (and faint glint on polar ice)
          float specMask = waterMask * (1.0 - iceMask) + iceMask * 0.22;
          float specPower = mix(54.0, 26.0, iceMask);
          float specIntensity = mix(0.88, 0.28, iceMask);
          vec3 specTint = mix(vec3(1.0, 0.95, 0.88), vec3(0.85, 0.94, 1.0), iceMask);

          // Delicate coastal night-side city pinpoint webs strictly on non-frozen coastal landmasses
          vec3 emissive = vec3(0.0);
          if (uNightDensity > 0.01 && uEmissiveKind > 0.5) {
            float coastBand = smoothstep(seaLevel + 0.008, seaLevel + 0.04, elev) *
              smoothstep(seaLevel + 0.22, seaLevel + 0.06, elev);
            float urbanZone = smoothstep(0.56 - uNightDensity * 0.14, 0.78, fbm4(p * 11.5 + uSeedOffset * 1.9));
            float web = pow(max(1.0 - abs(noise3(p * 78.0 + uSeedOffset) * 2.0 - 1.0), 1e-4), 10.0);
            float cores = smoothstep(0.79, 0.93, noise3(p * 135.0 - uSeedOffset));
            float microDots = smoothstep(0.82, 0.95, noise3(p * 240.0 + uSeedOffset * 0.5));
            float city = (web * 0.32 + cores * 0.78 + microDots * 0.85) * urbanZone * coastBand * (1.0 - iceMask);
            vec3 warmCity = vec3(1.18, 0.78, 0.36);
            vec3 brightHub = vec3(1.42, 1.18, 0.86);
            emissive = mix(warmCity, brightHub, cores * 0.55) * city * (0.48 + 0.52 * uNightDensity);
          }

          vec3 col = shadeOrbitalPlanet(
            albedo, geomN, bumpN, viewDir, sunDir,
            specMask, specPower, specIntensity, specTint,
            emissive, 0.0, 0.014
          );
          gl_FragColor = vec4(col, 1.0);
        }
      `;

    case 'banded_gas_giant':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_BUMP_AND_LIGHTING}

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          // Rotate azimuth slightly by uTime for stately zonal drift (frozen under reducedMotion)
          float drift = uTime * 0.012;
          float cd = cos(drift);
          float sd = sin(drift);
          vec3 pDrift = vec3(p.x * cd - p.z * sd, p.y, p.x * sd + p.z * cd);

          // 1-2 prominent swirling anticyclonic storm eyes (3D tangent projection, zero seam)
          float s1Lon = 0.62 + sin(uSeedOffset.x * 0.25) * 0.20;
          float s1Lat = -0.28 + sin(uSeedOffset.y * 0.25) * 0.09;
          float c1Lat = sqrt(max(1.0 - s1Lat * s1Lat, 0.01));
          vec3 storm1Dir = normalize(vec3(c1Lat * cos(s1Lon), s1Lat, c1Lat * sin(s1Lon)));
          vec3 storm1Up = normalize(vec3(0.0, 1.0, 0.0) - storm1Dir * storm1Dir.y);
          vec3 storm1East = normalize(cross(storm1Up, storm1Dir));
          vec3 d1 = pDrift - storm1Dir;
          float sx1 = dot(d1, storm1East) / 0.24;
          float sy1 = dot(d1, storm1Up) / 0.13;
          float front1 = smoothstep(0.15, 0.55, dot(pDrift, storm1Dir));
          float r1 = length(vec2(sx1, sy1));
          float eye1Mask = smoothstep(1.18, 0.15, r1) * front1;

          // Secondary smaller white/pale storm oval on opposite hemisphere
          float s2Lon = s1Lon + 2.75;
          float s2Lat = 0.34 - sin(uSeedOffset.z * 0.25) * 0.08;
          float c2Lat = sqrt(max(1.0 - s2Lat * s2Lat, 0.01));
          vec3 storm2Dir = normalize(vec3(c2Lat * cos(s2Lon), s2Lat, c2Lat * sin(s2Lon)));
          vec3 storm2Up = normalize(vec3(0.0, 1.0, 0.0) - storm2Dir * storm2Dir.y);
          vec3 storm2East = normalize(cross(storm2Up, storm2Dir));
          vec3 d2 = pDrift - storm2Dir;
          float sx2 = dot(d2, storm2East) / 0.17;
          float sy2 = dot(d2, storm2Up) / 0.10;
          float front2 = smoothstep(0.15, 0.55, dot(pDrift, storm2Dir));
          float r2 = length(vec2(sx2, sy2));
          float eye2Mask = smoothstep(1.15, 0.18, r2) * front2;

          // Deflect zonal jet stream latitude around the storm ovals
          float deflect = sy1 * exp(-r1 * r1 * 1.4) * 0.11 * front1 +
                          sy2 * exp(-r2 * r2 * 1.5) * 0.07 * front2;

          // Kelvin-Helmholtz shear waves & multi-scale zonal turbulence
          vec3 qZonal = vec3(pDrift.x * 2.2, pDrift.y * 9.5, pDrift.z * 2.2) + uSeedOffset;
          float shear = (fbm4(qZonal) - 0.5) * 0.22;
          float khCurl = (fbm4(vec3(pDrift.x * 6.5, pDrift.y * 18.0 + shear * 4.0, pDrift.z * 6.5) - uSeedOffset) - 0.5) * 0.075;
          float lat = pDrift.y + deflect + shear + khCurl;

          // Multi-frequency latitudinal jet bands
          float b1 = 0.5 + 0.5 * sin(lat * 17.5 + uSeedOffset.x * 0.4);
          float b2 = 0.5 + 0.5 * sin(lat * 37.0 - shear * 6.0 + uSeedOffset.y * 0.3);
          float b3 = 0.5 + 0.5 * sin(lat * 74.0 + khCurl * 12.0);
          float bandVal = clamp(b1 * 0.54 + b2 * 0.30 + b3 * 0.16, 0.0, 1.0);

          vec3 belt = mix(uCol2, uCol0, smoothstep(0.12, 0.62, bandVal));
          vec3 zone = mix(belt, uCol1, smoothstep(0.52, 0.94, bandVal));

          // Swirling vortex texture inside Storm Eye 1 (Great Red Spot style)
          float ang1 = atan(sy1, sx1) + (1.0 - clamp(r1, 0.0, 1.0)) * 5.2 - uTime * 0.08;
          float swirl1 = 0.5 + 0.5 * sin(ang1 * 2.0 + r1 * 9.0 + fbm4(pDrift * 10.0) * 3.0);
          vec3 spotOuter = mix(uCol2, vec3(0.84, 0.34, 0.20), 0.58);
          vec3 spotCore = mix(uCol1, vec3(0.94, 0.52, 0.30), 0.62);
          vec3 spot1Col = mix(spotOuter, spotCore, smoothstep(0.18, 0.85, swirl1 * 0.6 + (1.0 - r1) * 0.4));
          // Pale collar around eye 1
          float collar1 = exp(-pow((r1 - 1.02) / 0.18, 2.0)) * front1;
          vec3 albedo = mix(zone, uCol1 * 1.12, collar1 * 0.45);
          albedo = mix(albedo, spot1Col, eye1Mask * 0.92);

          // Secondary pale cyclonic storm eye 2
          float ang2 = atan(sy2, sx2) - (1.0 - clamp(r2, 0.0, 1.0)) * 4.5 + uTime * 0.06;
          float swirl2 = 0.5 + 0.5 * sin(ang2 * 2.0 + r2 * 8.0);
          vec3 spot2Col = mix(uCol0 * 1.05, uCol1 * 1.22, 0.5 + 0.5 * swirl2);
          albedo = mix(albedo, spot2Col, eye2Mask * 0.78);

          // Polar atmospheric vortex darkening
          float polar = smoothstep(0.70, 0.98, abs(p.y));
          albedo = mix(albedo, uCol2 * 0.62, polar * 0.58);

          // Gentle gaseous cloud-top relief (soft, never rocky)
          float height = bandVal * 0.45 + khCurl * 1.8 + eye1Mask * (0.35 + 0.2 * swirl1);
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.018, viewFacing);

          vec3 col = shadeOrbitalPlanet(
            albedo, geomN, bumpN, viewDir, sunDir,
            0.0, 16.0, 0.0, vec3(1.0),
            vec3(0.0), 0.0, 0.016
          );
          gl_FragColor = vec4(col, 1.0);
        }
      `;

    case 'volcanic_magma':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_VORONOI_EDGE}
        ${GLSL_BUMP_AND_LIGHTING}

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          vec3 sp = p * 3.1 + uSeedOffset;
          vec3 warp = fbmWarp3(sp * 0.85);

          // Charred dark basalt plates & jagged slag ridges
          float crustNoise = fbm5(sp + warp * 0.7);
          float crags = ridged4(p * 7.5 + warp * 0.5 + uSeedOffset);

          // Tectonic magma fissures (Voronoi edge) + branching lava rivers (sharp ridged noise)
          vec2 plate = voronoiEdge3(p * 3.6 + warp * 0.85 + uSeedOffset * 0.3);
          float riftCrack = smoothstep(0.11, 0.012, plate.x);
          float riftCore = smoothstep(0.055, 0.005, plate.x);

          float flowNoise = ridged4(p * 5.2 + warp * 1.15 - vec3(uTime * 0.015, 0.0, 0.0) + uSeedOffset);
          float lavaRiver = smoothstep(0.66, 0.90, flowNoise);

          // Localized glowing volcanic calderas
          float calderaField = fbm4(p * 4.4 - uSeedOffset * 0.8);
          float caldera = smoothstep(0.69, 0.84, calderaField) * smoothstep(0.38, 0.72, crustNoise);

          float magmaRaw = clamp(max(max(riftCrack * 0.95, lavaRiver * 0.88), caldera * 0.92), 0.0, 1.0);
          float magmaHot = clamp(max(riftCore, pow(max(lavaRiver, 1e-4), 2.4)) + caldera * 0.65, 0.0, 1.0);

          // Subtle convective pulse via uTime (frozen under reducedMotion)
          float pulse = 0.86 + 0.16 * sin(uTime * 1.35 + plate.y * 6.283 + calderaField * 9.0);

          // Dark obsidian/basalt crust albedo with scorched ash ridges
          vec3 basalt = uCol0 * 0.68;
          vec3 slag = uCol1 * 0.78;
          vec3 heatedRim = uCol2 * 0.85;
          vec3 albedo = mix(basalt, slag, smoothstep(0.32, 0.76, crags));
          albedo = mix(albedo, heatedRim, smoothstep(0.08, 0.45, magmaRaw) * 0.55);
          // Molten fissures have dark cooled crust albedo (glow comes from HDR emissive)
          albedo *= (1.0 - magmaRaw * 0.65);

          // Craggy basalt relief, sunken glowing lava trenches
          float height = (crags * 0.65 + crustNoise * 0.35) * (1.0 - magmaRaw * 0.85) - magmaRaw * 0.25;
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.095, viewFacing);

          // Blackbody HDR magma emission: crimson edge -> fiery orange -> incandescent yellow-white core
          vec3 emberCol = vec3(0.95, 0.12, 0.03);
          vec3 lavaCol = vec3(1.85, 0.48, 0.06);
          vec3 coreCol = vec3(2.65, 1.55, 0.48);
          vec3 magmaGlow = mix(emberCol, lavaCol, smoothstep(0.15, 0.65, magmaRaw));
          magmaGlow = mix(magmaGlow, coreCol, smoothstep(0.42, 0.92, magmaHot));
          float densityScale = 0.55 + 0.75 * clamp(uNightDensity, 0.25, 1.0);
          vec3 emissive = magmaGlow * magmaRaw * pulse * densityScale;

          vec3 col = shadeOrbitalPlanet(
            albedo, geomN, bumpN, viewDir, sunDir,
            0.14 * (1.0 - magmaRaw), 22.0, 0.22, vec3(0.75, 0.62, 0.58),
            emissive, 0.36, 0.012
          );
          gl_FragColor = vec4(col, 1.0);
        }
      `;

    case 'cryo_ice':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_VORONOI_EDGE}
        ${GLSL_BUMP_AND_LIGHTING}

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          vec3 sp = p * 3.0 + uSeedOffset;
          vec3 warp = fbmWarp3(sp * 0.9);
          float plainNoise = fbm5(sp + warp * 0.45);
          float frost = fbm4(p * 13.0 - uSeedOffset);

          // Europa-style deep cyan/indigo tectonic fracture canyons at two scales
          vec2 frac1 = voronoiEdge3(p * 3.4 + warp * 0.65 + uSeedOffset * 0.25);
          vec2 frac2 = voronoiEdge3(p * 8.2 + warp * 0.40 - uSeedOffset * 0.35);

          float canyon1 = smoothstep(0.095, 0.014, frac1.x);
          float canyon2 = smoothstep(0.075, 0.012, frac2.x) * 0.68;
          float canyon = clamp(max(canyon1, canyon2), 0.0, 1.0);

          // Bright frost pressure ridges flanking the major fractures
          float pressureRidge = smoothstep(0.18, 0.09, frac1.x) * smoothstep(0.03, 0.085, frac1.x);

          // Pale glacial plains with deep cyan-indigo chasm interiors
          vec3 plainCol = mix(uCol0, uCol1, smoothstep(0.28, 0.78, plainNoise * 0.72 + frost * 0.28));
          vec3 deepIce = mix(uCol2 * 0.55, vec3(0.07, 0.30, 0.48), 0.52);
          vec3 albedo = mix(plainCol, uCol1 * 1.12, pressureRidge * 0.55);
          albedo = mix(albedo, deepIce, canyon * 0.88);

          // Smooth flat ice sheets broken by carved canyon walls & flanking ridges
          float height = plainNoise * 0.14 + pressureRidge * 0.28 - canyon1 * 0.62 - canyon2 * 0.34;
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.09, viewFacing);

          // Sharp icy specular glint on smooth glacial plains along the terminator
          float smoothSheet = (1.0 - canyon) * smoothstep(0.30, 0.75, plainNoise);
          float specMask = 0.25 + 0.75 * smoothSheet;

          // Optional arctic colony/outpost lights along fracture shelves (e.g., Veridian)
          vec3 emissive = vec3(0.0);
          if (uNightDensity > 0.01 && uEmissiveKind > 0.5 && uEmissiveKind < 1.5) {
            float hubZone = smoothstep(0.62 - uNightDensity * 0.16, 0.82, fbm4(p * 7.2 + uSeedOffset));
            float dots = smoothstep(0.75, 0.91, noise3(p * 52.0 - uSeedOffset));
            float shelf = smoothstep(0.28, 0.09, frac1.x) * (1.0 - canyon);
            float outpost = dots * hubZone * (0.35 + 0.65 * shelf);
            emissive = vec3(0.78, 1.38, 1.65) * outpost * (0.55 + 0.85 * uNightDensity);
          }

          vec3 col = shadeOrbitalPlanet(
            albedo, geomN, bumpN, viewDir, sunDir,
            specMask, 62.0, 0.72, vec3(0.86, 0.96, 1.0),
            emissive, 0.0, 0.016
          );
          gl_FragColor = vec4(col, 1.0);
        }
      `;

    case 'arid_canyon':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_VORONOI_EDGE}
        ${GLSL_BUMP_AND_LIGHTING}

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          vec3 sp = p * 2.8 + uSeedOffset;
          vec3 warp = fbmWarp3(sp * 0.85);
          float baseElev = fbm5(sp + warp * 0.75);

          // Wind-scoured horizontal sedimentary strata (soft stair-stepped plateaus)
          float strataScale = 5.5;
          float sIdx = floor(baseElev * strataScale);
          float sFrac = fract(baseElev * strataScale);
          float terrace = (sIdx + smoothstep(0.22, 0.78, sFrac)) / strataScale;

          // Deep carved tectonic canyon rifts (Valles Marineris style)
          vec2 rift = voronoiEdge3(p * 2.6 + warp * 0.9 + uSeedOffset * 0.4);
          float canyonCarve = smoothstep(0.14, 0.018, rift.x) * smoothstep(0.28, 0.62, baseElev);
          float fineGullies = ridged4(p * 9.5 + warp * 0.5 - uSeedOffset);

          // Wind-streaked dust basins (higher frequency stretched slightly zonally)
          float windStreaks = fbm4(vec3(p.x * 5.0, p.y * 14.0, p.z * 5.0) + warp * 0.6 + uSeedOffset);
          float basinMask = smoothstep(0.52, 0.24, baseElev);

          // Rust/terracotta plateaus, sunlit ochre dust basins, deep umber canyon floors
          float bandVar = 0.5 + 0.5 * sin(terrace * 28.0 + windStreaks * 3.0);
          vec3 plateauCol = mix(uCol0, uCol1, bandVar * 0.55 + windStreaks * 0.25);
          vec3 dustBasin = mix(uCol1 * 1.06, uCol0 * 0.92, windStreaks * 0.45);
          vec3 canyonFloor = uCol2 * 0.68;

          vec3 albedo = mix(plateauCol, dustBasin, basinMask * 0.78);
          albedo = mix(albedo, canyonFloor, clamp(canyonCarve * 0.92 + (1.0 - fineGullies) * 0.14, 0.0, 1.0));

          // Dramatic cliff-edge height relief along plateaus & carved rifts
          float height = terrace * 0.72 + fineGullies * 0.18 - canyonCarve * 0.75;
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.105, viewFacing);

          // Optional frontier desert outpost lights on night side
          vec3 emissive = vec3(0.0);
          if (uNightDensity > 0.01 && uEmissiveKind > 0.5 && uEmissiveKind < 1.5) {
            float zone = smoothstep(0.64 - uNightDensity * 0.15, 0.84, fbm4(p * 6.5 + uSeedOffset));
            float nodes = smoothstep(0.76, 0.92, noise3(p * 48.0 + uSeedOffset));
            emissive = vec3(1.4, 0.88, 0.42) * nodes * zone * (1.0 - canyonCarve) * (0.5 + 0.7 * uNightDensity);
          }

          vec3 col = shadeOrbitalPlanet(
            albedo, geomN, bumpN, viewDir, sunDir,
            0.0, 16.0, 0.0, vec3(1.0),
            emissive, 0.0, 0.012
          );
          gl_FragColor = vec4(col, 1.0);
        }
      `;

    case 'cratered_barren':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_VORONOI_CRATER}
        ${GLSL_BUMP_AND_LIGHTING}

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          // Broad ancient mare basalt basins vs bright highlands
          float mareField = fbm4(p * 2.2 + uSeedOffset);
          float mareMask = smoothstep(0.54, 0.34, mareField);
          float regolith = fbm5(p * 9.0 - uSeedOffset * 0.6);

          // 3-scale 3D Voronoi impact craters (macro basins, medium sharp rims, fine pockmarks)
          vec4 cMacro = craterLayer(p + uSeedOffset * 0.07, 3.1, 0.42, 0.95);
          vec4 cMed   = craterLayer(p - uSeedOffset * 0.11, 7.8, 0.34, 0.56);
          vec4 cMicro = craterLayer(p + uSeedOffset * 0.19, 18.5, 0.28, 0.24);

          float craterH = cMacro.x + cMed.x + cMicro.x;
          float rims = clamp(cMacro.y + cMed.y * 0.85 + cMicro.y * 0.45, 0.0, 1.0);
          float floors = clamp(cMacro.z * 0.85 + cMed.z * 0.55, 0.0, 1.0);
          float ejecta = clamp(cMacro.w * 0.85 + cMed.w * 0.65, 0.0, 1.0);

          // Highland stone, dark mare basalt floors, bright raised rims & ejecta rays
          vec3 highland = mix(uCol0 * 0.88, uCol1 * 0.94, regolith * 0.65);
          vec3 mare = uCol2 * (0.72 + 0.32 * regolith);
          vec3 albedo = mix(highland, mare, mareMask * 0.78);
          albedo = mix(albedo, uCol2 * 0.62, floors * 0.62);
          albedo = mix(albedo, uCol1 * 1.24, clamp(rims * 0.62 + ejecta * 0.38, 0.0, 1.0));

          // Crisp rocky micro-grain + deep crater relief
          float height = (1.0 - mareMask) * 0.16 + regolith * 0.14 + craterH;
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.125, viewFacing);

          // Razor-sharp airless orbital lighting (uAtmoStrength is forced 0.0 on cratered_barren)
          float geomNdotL = dot(geomN, sunDir);
          float bumpNdotL = dot(bumpN, sunDir);
          float horizonVis = smoothstep(-0.08, 0.07, geomNdotL);
          // Crisp lunar Lommel-Seeliger-inspired terminator falloff
          float key = pow(max(bumpNdotL, 0.0), 0.82) * horizonVis;
          float grazingPop = smoothstep(-0.04, 0.25, geomNdotL) * max(bumpNdotL - geomNdotL, 0.0) * 0.55;
          vec3 col = albedo * (0.008 + 1.04 * key + grazingPop);
          gl_FragColor = vec4(col, 1.0);
        }
      `;

    case 'shattered_world':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_VORONOI_EDGE}
        ${GLSL_BUMP_AND_LIGHTING}

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          vec3 warp = fbmWarp3(p * 2.6 + uSeedOffset);

          // Major continental shatter chasms + secondary jagged fracture web
          vec2 maj = voronoiEdge3(p * 2.35 + warp * 0.55 + uSeedOffset * 0.2);
          vec2 sub = voronoiEdge3(p * 6.2 + warp * 0.45 - uSeedOffset * 0.3);

          float majChasm = smoothstep(0.14, 0.022, maj.x);
          float majCore  = smoothstep(0.068, 0.008, maj.x);
          float subCrack = smoothstep(0.065, 0.010, sub.x) * smoothstep(0.45, 0.06, maj.x);

          float chasmMask = clamp(max(majChasm, subCrack * 0.82), 0.0, 1.0);
          float coreHot = clamp(max(majCore, subCrack * 0.45), 0.0, 1.0);

          // Angular stepped tectonic mantle plates (distinct elevation per plate id)
          float plateStep = (maj.y - 0.5) * 0.42;
          float rockCrag = ridged4(p * 8.5 + uSeedOffset);
          float shelfEdge = smoothstep(0.24, 0.11, maj.x) * (1.0 - majChasm);

          vec3 darkMantle = mix(uCol2 * 0.82, uCol0, smoothstep(0.22, 0.78, rockCrag));
          vec3 fracturedLip = mix(uCol0, uCol1 * 1.15, shelfEdge * 0.72 + rockCrag * 0.25);
          vec3 albedo = mix(darkMantle, fracturedLip, 0.55 + plateStep * 0.35);
          albedo *= (1.0 - chasmMask * 0.78);

          // Dramatic angular cliff steps plunging into the glowing core rifts
          float height = plateStep + rockCrag * 0.34 + shelfEdge * 0.22 - majChasm * 0.95 - subCrack * 0.42;
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.135, viewFacing);

          // Inner core HDR glow: molten amber-crimson & crystalline amethyst/violet energy
          float pulse = 0.84 + 0.18 * sin(uTime * 1.05 + maj.y * 6.283 + p.y * 5.0);
          float coreVar = fbm4(p * 7.5 + vec3(0.0, uTime * 0.03, 0.0) + uSeedOffset);
          vec3 riftOuter = mix(uSunsetColor * 1.45, uAtmoColor * 1.35, smoothstep(0.35, 0.75, coreVar) * 0.45);
          vec3 riftHot = mix(vec3(2.45, 1.48, 0.62), vec3(1.95, 1.35, 2.55), smoothstep(0.55, 0.88, coreVar) * 0.42);
          vec3 riftCol = mix(riftOuter, riftHot, smoothstep(0.22, 0.85, coreHot));
          float densityScale = 0.65 + 0.75 * clamp(uNightDensity, 0.35, 1.0);
          vec3 emissive = riftCol * chasmMask * pulse * densityScale;

          vec3 col = shadeOrbitalPlanet(
            albedo, geomN, bumpN, viewDir, sunDir,
            0.16 * shelfEdge, 28.0, 0.32, uCol1,
            emissive, 0.52, 0.012
          );
          gl_FragColor = vec4(col, 1.0);
        }
      `;

    case 'living_bioluminescent':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_BUMP_AND_LIGHTING}

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          vec3 sp = p * 2.6 + uSeedOffset;
          vec3 warp = fbmWarp3(sp * 0.95);
          float organic = fbm5(sp + warp * 1.05);
          float reefMask = smoothstep(0.46, 0.58, organic);
          float seaMask = 1.0 - reefMask;

          // Swirling deep-indigo organic seas & pearlescent reef-continents
          float swirl = fbm4(p * 5.8 + warp * 1.35 - uSeedOffset);
          vec3 deepSea = mix(uCol0 * 0.62, uCol0 * 1.12, swirl);
          vec3 reefBase = mix(uCol1 * 0.88, uCol2 * 1.05, smoothstep(0.42, 0.84, swirl));
          vec3 albedo = mix(deepSea, reefBase, reefMask);

          // Subtle iridescent opal-teal shift across viewing angles
          float irid = pow(max(1.0 - viewFacing, 1e-4), 2.2);
          albedo = mix(albedo, mix(uAtmoColor, uSunsetColor, 0.45), irid * 0.22);

          // Dendritic branching bioluminescent nerve-vein networks (two warped scales)
          float vein1 = pow(max(1.0 - abs(noise3(p * 6.8 + warp * 1.35 + uSeedOffset) * 2.0 - 1.0), 1e-4), 7.5);
          float vein2 = pow(max(1.0 - abs(noise3(p * 14.5 + warp * 0.9 - uSeedOffset) * 2.0 - 1.0), 1e-4), 8.5);
          float ganglia = smoothstep(0.66, 0.88, fbm4(p * 9.5 + warp * 0.8 + uSeedOffset)) * reefMask;

          // Coastal plankton halo along reef-sea boundaries
          float coastBloom = exp(-pow((organic - 0.50) / 0.065, 2.0)) * (0.45 + 0.55 * swirl);

          // Slowly traveling bioluminescent pulse wave (freezes cleanly under reducedMotion)
          float wavePhase = dot(p, vec3(3.8, 5.2, -3.1)) + organic * 6.5 - uTime * 1.1;
          float pulse = 0.68 + 0.36 * sin(wavePhase);
          float pulse2 = 0.72 + 0.32 * sin(wavePhase * 1.6 + 2.1);

          float bioNet = clamp((vein1 * 1.05 + vein2 * 0.75) * (0.35 + 0.65 * reefMask) + ganglia * 0.55 + coastBloom * 0.62, 0.0, 1.35);

          vec3 mintGlow = mix(vec3(0.32, 1.58, 1.32), uCol2 * 1.65, 0.45);
          vec3 opalGlow = mix(vec3(0.52, 1.25, 1.95), uSunsetColor * 1.6, 0.42);
          vec3 bioCol = mix(mintGlow, opalGlow, smoothstep(0.30, 0.75, swirl) * 0.55 + vein2 * 0.35);
          float densityScale = 0.55 + 0.75 * clamp(uNightDensity, 0.35, 1.0);
          vec3 emissive = bioCol * bioNet * mix(pulse, pulse2, 0.45) * densityScale;

          // Soft organic reef relief & glossy living-sea specular sheen
          float height = reefMask * (0.28 + swirl * 0.32 + vein1 * 0.16) + seaMask * swirl * 0.04;
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.055, viewFacing);

          vec3 col = shadeOrbitalPlanet(
            albedo, geomN, bumpN, viewDir, sunDir,
            seaMask * 0.85 + reefMask * 0.25, 42.0, 0.56, mix(uCol2, vec3(0.85, 1.0, 0.96), 0.5),
            emissive, 0.24, 0.016
          );
          gl_FragColor = vec4(col, 1.0);
        }
      `;

    case 'ecumenopolis':
      return /* glsl */ `
        ${GLSL_NOISE_3D}
        ${GLSL_BUMP_AND_LIGHTING}

        float hash2(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        // Seamless 2D geometric metropolitan grid helper (evaluated via triplanar blend on sphere)
        vec4 cityGrid2(vec2 uv) {
          vec2 majCell = floor(uv * 3.5);
          vec2 majF = fract(uv * 3.5);
          // Major orbital megastructure avenues
          float majLine = max(
            smoothstep(0.075, 0.018, min(majF.x, 1.0 - majF.x)),
            smoothstep(0.075, 0.018, min(majF.y, 1.0 - majF.y))
          );

          vec2 subF = fract(uv * 17.5);
          float subLine = max(
            smoothstep(0.11, 0.025, min(subF.x, 1.0 - subF.x)),
            smoothstep(0.11, 0.025, min(subF.y, 1.0 - subF.y))
          );

          // Industrial smelter / reactor circular hubs centered in select major plates
          float h = hash2(majCell);
          float hubDist = length(majF - 0.5);
          float hubRing = smoothstep(0.24, 0.18, hubDist) * smoothstep(0.09, 0.14, hubDist) * step(0.58, h);
          float hubCore = smoothstep(0.09, 0.02, hubDist) * step(0.72, h);

          // Tiered arcology block elevation
          vec2 blkId = floor(uv * 17.5);
          float blkH = hash2(blkId + vec2(17.3, 41.7));
          float plateHeight = mix(0.25, 0.95, blkH) * (1.0 - majLine * 0.85) * (1.0 - subLine * 0.35);

          return vec4(majLine, subLine, hubRing + hubCore * 1.4, plateHeight);
        }

        void main() {
          vec3 p = normalize(vObjDir);
          vec3 geomN = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);
          float viewFacing = clamp(dot(geomN, viewDir), 0.0, 1.0);

          // Seamless triplanar projection (zero polar pinching, zero UV seam)
          vec3 w = pow(max(abs(p), vec3(1e-4)), vec3(6.0));
          w /= (w.x + w.y + w.z);
          vec3 off = uSeedOffset * 0.05;
          vec4 gx = cityGrid2(p.yz * 2.8 + off.yz);
          vec4 gy = cityGrid2(p.xz * 2.8 + off.xz);
          vec4 gz = cityGrid2(p.xy * 2.8 + off.xy);
          vec4 g = gx * w.x + gy * w.y + gz * w.z;

          float majAve = g.x;
          float subGrid = g.y;
          float hubs = g.z;
          float plateH = g.w;

          // Macro urban sector density: dense megacity cores vs darker shipyard / foundry tracts
          float sector = fbm4(p * 3.4 + uSeedOffset);
          float megaZone = smoothstep(0.28, 0.72, sector);
          float microLit = smoothstep(0.45, 0.85, noise3(p * 64.0 + uSeedOffset));

          // Metallic-slate tectonic superstructure plates
          vec3 trenchCol = uCol2 * 0.65;
          vec3 deckCol = mix(uCol0, uCol1, smoothstep(0.32, 0.88, plateH));
          vec3 albedo = mix(trenchCol, deckCol, smoothstep(0.12, 0.75, plateH));
          albedo = mix(albedo, uCol1 * 1.18, hubs * 0.45);

          // Geometric tiered plate relief catching grazing terminator sunlight
          float height = plateH * 0.55 + megaZone * 0.25 + hubs * 0.35 - majAve * 0.30;
          vec3 bumpN = computeBumpedWorldNormal(p, height, 0.08, viewFacing);

          // Subtle metallic specular sheen across urban decks on the day side
          float specMask = 0.28 + 0.58 * plateH * (1.0 - majAve * 0.6);
          vec3 specTint = mix(uCol1 * 1.15, vec3(0.85, 0.92, 0.98), 0.45);

          // Intricate night-side metropolitan light grids, glowing avenues & smelter hubs
          vec3 emissive = vec3(0.0);
          if (uNightDensity > 0.01) {
            float avenueGlow = majAve * (0.55 + 0.45 * megaZone);
            float streetGlow = subGrid * (0.28 + 0.72 * megaZone) * (0.55 + 0.45 * microLit);
            float smelterGlow = hubs * (0.85 + 0.15 * sin(uTime * 0.8 + sector * 12.0));
            vec3 warmGrid = vec3(1.52, 1.02, 0.50);
            vec3 coolArtery = mix(vec3(0.75, 1.25, 1.65), uAtmoColor * 1.55, 0.5);
            vec3 forgeOrange = vec3(2.15, 0.95, 0.35);
            emissive = (warmGrid * streetGlow * 0.85 +
                        coolArtery * avenueGlow * 0.92 +
                        forgeOrange * smelterGlow * 1.35) * (0.45 + 0.75 * uNightDensity);
          }

          vec3 col = shadeOrbitalPlanet(
            albedo, geomN, bumpN, viewDir, sunDir,
            specMask, 34.0, 0.46, specTint,
            emissive, 0.05, 0.015
          );
          gl_FragColor = vec4(col, 1.0);
        }
      `;
  }
}

function makePlanetSurfaceMaterial({
  biome,
  palette,
  sunDir,
  atmoColor,
  sunsetColor,
  atmoStrength,
  nightLightDensity,
  emissiveKind,
  seed,
}) {
  const bKey = resolveBiomeKey(biome);
  const fallbackPal = BIOME_PREVIEW_DEFAULTS[bKey].palette;
  const p0 = palette?.[0] ?? fallbackPal[0];
  const p1 = palette?.[1] ?? fallbackPal[1];
  const p2 = palette?.[2] ?? fallbackPal[2];
  const effAtmo = bKey === 'cratered_barren' ? 0 : Math.max(0, atmoStrength ?? 0);

  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: normalizeSunDir(sunDir) },
      uCol0: { value: new THREE.Color(p0) },
      uCol1: { value: new THREE.Color(p1) },
      uCol2: { value: new THREE.Color(p2) },
      uAtmoColor: { value: new THREE.Color(atmoColor ?? 0x6ec0ff) },
      uSunsetColor: { value: new THREE.Color(sunsetColor ?? 0xff8244) },
      uAtmoStrength: { value: effAtmo },
      uNightDensity: { value: Math.max(0, nightLightDensity ?? 0) },
      uEmissiveKind: { value: EMISSIVE_KIND_ID[emissiveKind] ?? 0 },
      uSeedOffset: { value: seedOffsetVec3(seed) },
      uTime: { value: 0 },
    },
    vertexShader: PLANET_VERTEX_SHADER,
    fragmentShader: makeBiomeFragmentShader(bKey),
    depthWrite: true,
  });
}

// ---------------------------------------------------------------------------
// 3D Procedural Volumetric Cloud Shell (zero UV seam, zero polar pinching)
// ---------------------------------------------------------------------------

function cloudParamsForBiome(biome) {
  switch (biome) {
    case 'volcanic_magma':
      return { coverage: 0.46, opacity: 0.56, swirl: 1.15, underglow: 0.24 };
    case 'arid_canyon':
      return { coverage: 0.28, opacity: 0.38, swirl: 1.55, underglow: 0.0 };
    case 'cryo_ice':
      return { coverage: 0.34, opacity: 0.44, swirl: 1.45, underglow: 0.0 };
    case 'banded_gas_giant':
      return { coverage: 0.32, opacity: 0.30, swirl: 2.2, underglow: 0.0 };
    case 'living_bioluminescent':
      return { coverage: 0.40, opacity: 0.50, swirl: 1.35, underglow: 0.10 };
    case 'ecumenopolis':
      return { coverage: 0.30, opacity: 0.34, swirl: 1.3, underglow: 0.05 };
    case 'continental_ocean':
    default:
      return { coverage: 0.48, opacity: 0.78, swirl: 1.25, underglow: 0.0 };
  }
}

function makeCloudShellMaterial({
  biome,
  sunDir,
  cloudTint,
  sunsetColor,
  seed,
}) {
  const params = cloudParamsForBiome(biome);
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: normalizeSunDir(sunDir) },
      uTint: { value: new THREE.Color(cloudTint ?? 0xf4f8ff) },
      uSunsetColor: { value: new THREE.Color(sunsetColor ?? 0xff8244) },
      uSeedOffset: { value: seedOffsetVec3((seed ^ 0x517cc1b7) >>> 0) },
      uCoverage: { value: params.coverage },
      uOpacity: { value: params.opacity },
      uSwirl: { value: params.swirl },
      uUnderglow: { value: params.underglow },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      void main() {
        vObjDir = normalize(position);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uTint;
      uniform vec3 uSunsetColor;
      uniform vec3 uSeedOffset;
      uniform float uCoverage;
      uniform float uOpacity;
      uniform float uSwirl;
      uniform float uUnderglow;
      uniform float uTime;

      varying vec3 vObjDir;
      varying vec3 vWorldNormal;

      ${GLSL_NOISE_3D}

      void main() {
        vec3 p = normalize(vObjDir);
        // Gentle Coriolis zonal drift around spin axis via uTime (seamless 360°)
        float ang = uTime * 0.016;
        float ca = cos(ang);
        float sa = sin(ang);
        vec3 pd = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);

        // Stretch slightly along latitude for atmospheric trade-wind bands & cyclone swirls
        vec3 q = vec3(pd.x * 2.5, pd.y * (2.6 + uSwirl * 0.9), pd.z * 2.5) + uSeedOffset;
        vec3 warp = fbmWarp3(q * 0.72);
        float base = fbm5(q + warp * 1.15);
        float wisps = fbm4(q * 2.4 - warp * 0.8 + vec3(uTime * 0.01, 0.0, 0.0));
        float cloudRaw = base * 0.72 + wisps * 0.28;

        float thresh = 0.66 - uCoverage * 0.34;
        float density = smoothstep(thresh, thresh + 0.24, cloudRaw);
        if (density < 0.008) discard;

        vec3 n = normalize(vWorldNormal);
        vec3 l = normalize(uSunDir);
        float ndotl = dot(n, l);
        float lit = smoothstep(-0.18, 0.48, ndotl);
        float term = exp(-pow((ndotl - 0.02) / 0.14, 2.0));

        // Sun-lit cloud tops, warm sunset tint on terminator, dark shadow on night side
        vec3 col = mix(uTint, uSunsetColor * 1.15, term * 0.48) * (0.03 + 1.02 * lit);
        // Optional subtle volcanic / bioluminescent night underglow on ash/mist clouds
        if (uUnderglow > 0.005) {
          float nightMask = smoothstep(0.05, -0.25, ndotl);
          col += uSunsetColor * uUnderglow * nightMask * density;
        }

        float alpha = density * uOpacity * (0.06 + 0.94 * lit + uUnderglow * 0.35);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// Outer Rayleigh Atmosphere Halo Shell (`BackSide`, additive)
// ---------------------------------------------------------------------------

function makeAtmosphereHaloMaterial(atmoColor, sunsetColor, sunDir, strength = 0.72) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtmoColor: { value: new THREE.Color(atmoColor ?? 0x6ec0ff) },
      uSunsetColor: { value: new THREE.Color(sunsetColor ?? 0xff8244) },
      uSunDir: { value: normalizeSunDir(sunDir) },
      uStrength: { value: strength },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uAtmoColor;
      uniform vec3 uSunsetColor;
      uniform vec3 uSunDir;
      uniform float uStrength;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(cameraPosition - vWorldPos);
        vec3 l = normalize(uSunDir);

        // BackSide normal points outward: dot(-n, v) rises from 0 at outer edge to ~0.38 at planet limb.
        float d = clamp(dot(-n, v), 0.0, 1.0);
        float halo = pow(max(clamp(d / 0.38, 0.0, 1.0), 1e-4), 3.0);
        float ndotl = dot(n, l);
        float sunMask = smoothstep(-0.32, 0.35, ndotl);
        float term = exp(-pow((ndotl - 0.02) / 0.22, 2.0));
        vec3 col = mix(uAtmoColor, uSunsetColor, term * 0.40);
        float alpha = halo * (0.045 + 0.955 * sunMask) * uStrength;
        gl_FragColor = vec4(col * alpha * 1.48, alpha);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// 4 Distinct Planetary Ring Shaders (ALL with Analytical Ray-Sphere Shadow!)
// ---------------------------------------------------------------------------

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
  seed = 101,
}) {
  const styleId = RING_STYLE_ID[style] ?? 0;
  const isIonized = style === 'ionized';
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uPlanetCenter: { value: planetCenter.clone() },
      uPlanetRadius: { value: planetRadius },
      uSunDir: { value: normalizeSunDir(sunDir) },
      uColorA: { value: new THREE.Color(colorA ?? 0xe6d4b8) },
      uColorB: { value: new THREE.Color(colorB ?? 0xa48c6a) },
      uOpacity: { value: opacity },
      uStyle: { value: styleId },
      uSeed: { value: ((seed >>> 0) % 997) * 0.137 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vPlanetCenterWorld;
      varying float vWorldScale;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        // Ring local origin (0,0,0) is always the host planet center even if parent moves.
        vPlanetCenterWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vWorldScale = length((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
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
      uniform float uTime;

      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vPlanetCenterWorld;
      varying float vWorldScale;

      ${GLSL_NOISE_3D}

      void main() {
        float r = length(vLocalPos.xy);
        float t = clamp((r - uInnerR) / max(uOuterR - uInnerR, 1e-4), 0.0, 1.0);
        // Unit azimuthal vector (cos, sin) — zero atan discontinuity around 360°!
        vec2 dir2 = vLocalPos.xy / max(r, 1e-4);

        float density = 0.0;
        vec3 col = uColorA;
        float shadowFloor = 0.04;
        float hdrBoost = 1.0;

        if (uStyle < 0.5) {
          // 0: icy_wide — broad luminous Saturnian ice rings with Cassini & Encke divisions
          float innerCrepe = smoothstep(0.0, 0.14, t);
          float outerEdge = smoothstep(1.0, 0.92, t);
          float rNoise = fbm4(vec3(t * 14.0 + uSeed, uSeed * 0.5, 1.3));
          float b1 = 0.5 + 0.5 * sin(t * 34.0 + uSeed + rNoise * 2.2);
          float b2 = 0.5 + 0.5 * sin(t * 112.0 + uSeed * 2.1);
          float b3 = 0.5 + 0.5 * sin(t * 285.0 - uSeed * 3.7);
          float b4 = 0.5 + 0.5 * sin(t * 520.0 + uSeed * 5.3);
          float ringlets = b1 * 0.42 + b2 * 0.28 + b3 * 0.18 + b4 * 0.12;

          // Wide Cassini division (~0.59) and sharp Encke gap (~0.84) + inner Maxwell gap (~0.24)
          float cassini = smoothstep(0.018, 0.052, abs(t - 0.59));
          float encke   = smoothstep(0.008, 0.022, abs(t - 0.84));
          float maxwell = smoothstep(0.007, 0.020, abs(t - 0.24));
          // Inner B-ring is brightest and densest
          float zoneProfile = mix(0.42, 1.08, smoothstep(0.10, 0.26, t) * smoothstep(0.62, 0.52, t));
          zoneProfile = max(zoneProfile, 0.72 * smoothstep(0.60, 0.67, t) * outerEdge);

          density = innerCrepe * outerEdge * zoneProfile * (0.28 + 0.72 * ringlets) *
                    (0.06 + 0.94 * cassini) * (0.14 + 0.86 * encke) * (0.28 + 0.72 * maxwell);

          // Subtle azimuthal crystal shimmer
          float glint = 0.92 + 0.14 * noise3(vec3(dir2 * 18.0, t * 24.0 + uSeed));
          col = mix(uColorB, uColorA, clamp(b1 * 0.62 + rNoise * 0.38, 0.0, 1.0)) * glint;
          shadowFloor = 0.038;
        } else if (uStyle < 1.5) {
          // 1: dusty_narrow — restrained warm-ochre/slate dust belt with soft outer falloff & shepherd gaps
          float bell = smoothstep(0.0, 0.22, t) * pow(max(smoothstep(1.0, 0.35, t), 1e-4), 1.25);
          float dustWave = 0.5 + 0.5 * sin(t * 26.0 + uSeed * 1.4);
          float dustFine = fbm4(vec3(dir2 * 3.0, t * 9.0 + uSeed));
          float gapA = smoothstep(0.012, 0.038, abs(t - 0.39));
          float gapB = smoothstep(0.010, 0.030, abs(t - 0.71));
          density = bell * (0.38 + 0.42 * dustWave + 0.20 * dustFine) *
                    (0.22 + 0.78 * gapA) * (0.32 + 0.68 * gapB);
          col = mix(uColorB, uColorA, clamp(dustWave * 0.55 + (1.0 - t) * 0.35 + dustFine * 0.15, 0.0, 1.0));
          shadowFloor = 0.048;
        } else if (uStyle < 2.5) {
          // 2: debris_arc — broken, uneven rocky rubble belt with dramatic azimuthal clumping & gaps
          float edge = smoothstep(0.0, 0.10, t) * smoothstep(1.0, 0.84, t);
          // Keplerian azimuthal shear so debris streams arc naturally along the orbit
          float shearAng = t * 1.35 + uSeed;
          float cs = cos(shearAng);
          float ss = sin(shearAng);
          vec2 shearedDir = vec2(dir2.x * cs - dir2.y * ss, dir2.x * ss + dir2.y * cs);

          // Macro uneven orbital arcs (leaves visible sparse/empty gaps around the ring!)
          float macroArc = fbm4(vec3(shearedDir * 1.85 + vec2(uSeed * 0.3, -uSeed * 0.2), t * 1.8));
          float arcGate = smoothstep(0.32, 0.68, macroArc);

          // Trailing rubble clumps & gritty boulder speckles
          float clump = fbm4(vec3(shearedDir * 7.5, t * 7.0 + uSeed));
          float rocks = smoothstep(0.56, 0.86, noise3(vec3(dir2 * 28.0, t * 22.0 + uSeed * 2.0)));
          float ringStrands = 0.45 + 0.55 * sin(t * 48.0 + clump * 5.0 + uSeed);

          density = edge * (arcGate * (0.24 + 0.56 * clump * ringStrands) + rocks * arcGate * 0.58);
          col = mix(uColorB * 0.85, uColorA * 1.15, clamp(clump * 0.55 + rocks * 0.65, 0.0, 1.0));
          shadowFloor = 0.03;
        } else {
          // 3: ionized — translucent glowing cyan/violet plasma-crystal ring with animated shimmer & HDR bloom
          float edge = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.78, t);
          // Rotate azimuth seamlessly by uTime for drifting ionized harmonics
          float spinA = uTime * 0.16;
          float ca = cos(spinA);
          float sa = sin(spinA);
          vec2 rotDir = vec2(dir2.x * ca - dir2.y * sa, dir2.x * sa + dir2.y * ca);

          float harm1 = 0.5 + 0.5 * sin(t * 36.0 - uTime * 0.9 + uSeed);
          float harm2 = 0.5 + 0.5 * sin(t * 92.0 + uTime * 0.5 + uSeed * 2.3);
          float plasmaField = fbm4(vec3(rotDir * 3.8, t * 5.5 + uTime * 0.08 + uSeed));
          float filament = pow(max(1.0 - abs(plasmaField * 2.0 - 1.0), 1e-4), 3.2);
          float containmentGap = smoothstep(0.015, 0.045, abs(t - 0.52));

          density = edge * (0.22 + 0.42 * harm1 + 0.24 * harm2 + 0.55 * filament) * (0.18 + 0.82 * containmentGap);
          float shimmer = 0.86 + 0.22 * sin(uTime * 1.8 + plasmaField * 9.0 + t * 14.0);
          col = mix(uColorB, uColorA, clamp(0.35 + 0.45 * harm1 + 0.35 * filament, 0.0, 1.0));
          col += mix(uColorA, vec3(0.90, 0.98, 1.0), 0.55) * filament * 0.55;
          hdrBoost = 1.28 * shimmer;
          shadowFloor = 0.42;
        }

        // Exact analytical ray-sphere eclipse shadow cast by the host planet along +uSunDir
        vec3 rel = vWorldPos - vPlanetCenterWorld;
        vec3 sunDir = normalize(uSunDir);
        float proj = dot(rel, sunDir);
        float shadow = 1.0;
        if (proj < 0.0) {
          vec3 perp = rel - sunDir * proj;
          float d = length(perp);
          float scaledR = uPlanetRadius * max(vWorldScale, 1e-4);
          shadow = smoothstep(scaledR * 0.965, scaledR * 1.035, d);
        }

        col *= hdrBoost * (shadowFloor + (1.0 - shadowFloor) * shadow);
        float alpha = clamp(density * uOpacity, 0.0, 0.96);
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    side: THREE.DoubleSide,
    blending: isIonized ? THREE.AdditiveBlending : THREE.NormalBlending,
    transparent: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// Public API: buildPlanetAssembly & buildPlanetPreviewModel
// ---------------------------------------------------------------------------

/**
 * Build a complete procedural planet or moon assembly (surface sphere, optional
 * 3D cloud deck, optional outer Rayleigh atmosphere halo, and optional eclipsed
 * planetary rings).
 *
 * @param {object} planetProfile Hero or moon entry from `celestial-profiles.js`.
 * @param {THREE.Vector3|number[]} sunDir Unit vector pointing toward the star.
 * @param {{ isHero?: boolean, moonIndex?: number, centered?: boolean, radiusOverride?: number|null }} [opts]
 * @returns {{ group: THREE.Group, spinners: Array<{ mesh: THREE.Object3D, speed: number }>, timeUniforms: Array<{ value: number }> }}
 */
export function buildPlanetAssembly(planetProfile, sunDir, opts = {}) {
  const profile = planetProfile || {};
  const biome = resolveBiomeKey(profile.biome);
  const defaults = BIOME_PREVIEW_DEFAULTS[biome];

  const isHero = opts.isHero === true;
  const moonIndex = Number.isInteger(opts.moonIndex) ? opts.moonIndex : -1;
  const centered = opts.centered === true;
  const highDetail = isHero || centered;

  const seed = Number.isFinite(profile.seed) ? (profile.seed >>> 0) : defaults.seed;
  const rng = makeRng((seed ^ 0x41a2b3) >>> 0);
  const sunVec = normalizeSunDir(sunDir);

  const radius = Number.isFinite(opts.radiusOverride)
    ? opts.radiusOverride
    : (centered ? 18 : (Number.isFinite(profile.radius) ? profile.radius : 1200));

  const pos = centered
    ? new THREE.Vector3(0, 0, 0)
    : vecFromAzEl(profile.az ?? 0, profile.el ?? 0, profile.dist ?? 3500);

  const group = new THREE.Group();
  if (isHero) {
    group.name = 'celestial-hero-planet';
  } else if (moonIndex >= 0) {
    group.name = `celestial-moon-${moonIndex}`;
  } else {
    group.name = `celestial-planet-${biome}`;
  }
  group.position.copy(pos);
  group.rotation.z = Number.isFinite(profile.tiltZ) ? profile.tiltZ : defaults.tiltZ;
  group.rotation.x = Number.isFinite(profile.tiltX) ? profile.tiltX : (moonIndex >= 0 ? 0 : defaults.tiltX);

  const spinners = [];
  const timeUniforms = [];

  // Enforce airless invariant on cratered_barren (ZERO clouds, ZERO atmosphere halo).
  const isAirless = biome === 'cratered_barren';
  const atmoStrength = isAirless
    ? 0
    : Math.max(0, Number.isFinite(profile.atmoStrength) ? profile.atmoStrength : defaults.atmoStrength);
  const hasClouds = isAirless
    ? false
    : (typeof profile.hasClouds === 'boolean' ? profile.hasClouds : defaults.hasClouds);

  const emissiveKind = isAirless
    ? 'none'
    : (profile.emissiveKind ?? defaults.emissiveKind ?? 'none');
  const nightLightDensity = isAirless
    ? 0
    : (Number.isFinite(profile.nightLightDensity)
      ? profile.nightLightDensity
      : (emissiveKind !== 'none' ? 0.65 : 0));

  const atmoColor = profile.atmoColor ?? defaults.atmoColor;
  const sunsetColor = profile.sunsetColor ?? defaults.sunsetColor;
  const cloudTint = profile.cloudTint ?? defaults.cloudTint;
  const spinSpeed = Number.isFinite(profile.spinSpeed) ? profile.spinSpeed : defaults.spinSpeed;

  // 1. Procedural 3D biome surface sphere
  const surfSegW = highDetail ? 64 : 40;
  const surfSegH = highDetail ? 48 : 28;
  const surfaceMat = makePlanetSurfaceMaterial({
    biome,
    palette: profile.palette ?? defaults.palette,
    sunDir: sunVec,
    atmoColor,
    sunsetColor,
    atmoStrength,
    nightLightDensity,
    emissiveKind,
    seed,
  });
  const surfaceMesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, surfSegW, surfSegH),
    surfaceMat,
  );
  surfaceMesh.name = isHero ? 'celestial-hero-surface' : 'celestial-planet-surface';
  surfaceMesh.rotation.y = centered ? 0.18 : rng() * Math.PI * 2;
  group.add(surfaceMesh);
  spinners.push({ mesh: surfaceMesh, speed: spinSpeed });
  if (surfaceMat.uniforms?.uTime) {
    timeUniforms.push(surfaceMat.uniforms.uTime);
  }

  // 2. Drifting 3D volumetric cloud shell (omitted on airless / cloudless bodies)
  if (hasClouds) {
    const cloudSegW = highDetail ? 48 : 32;
    const cloudSegH = highDetail ? 36 : 24;
    const cloudScale = highDetail ? 1.012 : 1.016;
    const cloudMat = makeCloudShellMaterial({
      biome,
      sunDir: sunVec,
      cloudTint,
      sunsetColor,
      seed,
    });
    const cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius * cloudScale, cloudSegW, cloudSegH),
      cloudMat,
    );
    cloudMesh.name = isHero ? 'celestial-hero-clouds' : 'celestial-planet-clouds';
    cloudMesh.rotation.y = centered ? 0.42 : rng() * Math.PI * 2;
    group.add(cloudMesh);
    spinners.push({ mesh: cloudMesh, speed: spinSpeed * (highDetail ? 1.55 : 1.45) });
    if (cloudMat.uniforms?.uTime) {
      timeUniforms.push(cloudMat.uniforms.uTime);
    }
  }

  // 3. Outer Rayleigh atmosphere halo shell (strictly omitted when atmoStrength <= 0.01)
  if (atmoStrength > 0.01) {
    const atmoSegW = highDetail ? 48 : 32;
    const atmoSegH = highDetail ? 36 : 24;
    const atmoScale = highDetail ? 1.068 : 1.062;
    const haloStrength = atmoStrength * (highDetail ? 0.82 : 0.65);
    const atmoMat = makeAtmosphereHaloMaterial(atmoColor, sunsetColor, sunVec, haloStrength);
    const atmoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius * atmoScale, atmoSegW, atmoSegH),
      atmoMat,
    );
    atmoMesh.name = isHero ? 'celestial-hero-atmo' : 'celestial-planet-atmo';
    group.add(atmoMesh);
  }

  // 4. Planetary rings with exact analytical ray-sphere planet shadow
  const rings = profile.rings;
  if (rings && rings.style && rings.style !== 'none') {
    const ringDefaults = RING_STYLE_DEFAULTS[rings.style] || RING_STYLE_DEFAULTS.icy_wide;
    const innerMult = Number.isFinite(rings.innerMult) && rings.innerMult > 1.02
      ? rings.innerMult
      : ringDefaults.innerMult;
    const outerMult = Number.isFinite(rings.outerMult) && rings.outerMult > innerMult + 0.05
      ? rings.outerMult
      : ringDefaults.outerMult;
    const innerR = radius * innerMult;
    const outerR = radius * outerMult;
    const ringSegs = highDetail ? 128 : 96;
    const ringMat = makePlanetaryRingMaterial({
      innerR,
      outerR,
      planetCenter: pos,
      planetRadius: radius,
      sunDir: sunVec,
      colorA: rings.colorA ?? ringDefaults.colorA,
      colorB: rings.colorB ?? ringDefaults.colorB,
      opacity: Number.isFinite(rings.opacity) && rings.opacity > 0 ? rings.opacity : ringDefaults.opacity,
      style: rings.style,
      seed,
    });
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(innerR, outerR, ringSegs, 1),
      ringMat,
    );
    ringMesh.name = isHero ? 'celestial-hero-rings' : 'celestial-planet-rings';
    ringMesh.rotation.x = Math.PI * 0.5;
    group.add(ringMesh);
    if (ringMat.uniforms?.uTime) {
      timeUniforms.push(ringMat.uniforms.uTime);
    }
  }

  return { group, spinners, timeUniforms };
}

/**
 * Standalone planet / moon / ring preview model for the Models Browser.
 * Accepts either a biome name from `PLANET_BIOMES` or a full/partial planet profile.
 *
 * @param {string|object} biomeOrProfile
 * @param {string} [label]
 * @returns {{ object: THREE.Group, update: (elapsed: number, reducedMotion: boolean) => void, label: string }}
 */
export function buildPlanetPreviewModel(biomeOrProfile, label) {
  let resolvedProfile;
  let defaultLabel;

  if (typeof biomeOrProfile === 'string') {
    const biome = resolveBiomeKey(biomeOrProfile);
    const preset = BIOME_PREVIEW_DEFAULTS[biome];
    resolvedProfile = {
      ...preset,
      palette: preset.palette.slice(),
      rings: preset.rings ? { ...preset.rings } : { ...NO_RINGS },
    };
    defaultLabel = preset.label;
  } else if (biomeOrProfile && typeof biomeOrProfile === 'object') {
    const biome = resolveBiomeKey(biomeOrProfile.biome);
    const preset = BIOME_PREVIEW_DEFAULTS[biome];
    const hasExplicitRings = Object.hasOwn(biomeOrProfile, 'rings');
    const ringSpec = hasExplicitRings
      ? biomeOrProfile.rings
      : (preset.rings ? { ...preset.rings } : { ...NO_RINGS });
    resolvedProfile = {
      ...preset,
      ...biomeOrProfile,
      biome,
      palette: Array.isArray(biomeOrProfile.palette)
        ? biomeOrProfile.palette.slice()
        : preset.palette.slice(),
      rings: ringSpec,
    };
    defaultLabel = preset.label;
  } else {
    const preset = BIOME_PREVIEW_DEFAULTS.continental_ocean;
    resolvedProfile = {
      ...preset,
      palette: preset.palette.slice(),
      rings: { ...preset.rings },
    };
    defaultLabel = preset.label;
  }

  const sunDir = new THREE.Vector3(0.75, 0.35, 0.55).normalize();
  const { group, spinners, timeUniforms } = buildPlanetAssembly(resolvedProfile, sunDir, {
    centered: true,
    radiusOverride: 18,
  });

  let lastElapsed = null;
  function update(elapsed, reducedMotion) {
    if (reducedMotion) return;
    let dt = 0.016;
    if (Number.isFinite(elapsed)) {
      if (lastElapsed !== null && elapsed > lastElapsed && elapsed - lastElapsed < 0.25) {
        dt = elapsed - lastElapsed;
      }
      lastElapsed = elapsed;
    }
    for (let i = 0; i < spinners.length; i++) {
      spinners[i].mesh.rotation.y += spinners[i].speed * 8.0 * dt;
    }
    for (let i = 0; i < timeUniforms.length; i++) {
      timeUniforms[i].value += dt;
    }
  }

  return {
    object: group,
    update,
    label: label || defaultLabel,
  };
}
