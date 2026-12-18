import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Procedural Scaled-Space Cosmic Sky Dome (Issue #436).
 *
 * Single draw-call inverted sky sphere evaluated entirely in 3D direction space
 * (seam-free across all poles/meridians) with:
 * - Tilted Milky Way / galactic star-cloud band rotated by `dustLaneTilt` and
 *   `dustLaneYaw`, carved by high-contrast dark absorption dust rifts.
 * - Multi-octave domain-warped volumetric-feeling nebula curtains driven by
 *   `nebulaPrimary`, `nebulaSecondary`, `dustColor`, `nebulaDensity`, and `band`.
 * - Subtle unresolved galactic star-dust micro-shimmer along the luminous edges
 *   of the band scaled by `starRichness`.
 *
 * High-contrast dark-space discipline: background space remains deep black so
 * ships, planets, distant traffic drive lights, and HUD reticles read crisply.
 *
 * Issue #545: bake the smooth radiance once per profile. Keep the sharp dust
 * points procedural at the actual pixel resolution, even when zooming in.
 * Zero module-level THREE allocations; all construction is wrapped in
 * `withoutGlobalRandom`; `applyProfile()` updates uniforms in place with zero
 * allocations and zero GPU resource rebuilds across system jumps.
 */

const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec3 uNebulaPrimary;
uniform vec3 uNebulaSecondary;
uniform vec3 uDustColor;
uniform float uNebulaDensity;
uniform float uBand;
uniform float uStarRichness;
uniform mat3 uGalacticBasis;
uniform vec3 uSeedOffset;
#ifdef SKY_CACHED
uniform samplerCube uSkyMap;
#endif

varying vec3 vDir;

float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);

  return mix(nxy0, nxy1, f.z);
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.04 + vec3(13.7, 7.3, 19.1);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 gd = normalize(uGalacticBasis * d);

#ifdef SKY_CACHED
  // Both passes use the same local direction. The mesh still rotates in space.
  vec4 sky = textureCube(uSkyMap, d);
#else
  // Galactic band attenuation toward Band 4 (Verge).
  float bandFade = clamp(1.0 - uBand * 0.19, 0.22, 1.0);
  float density = clamp(uNebulaDensity, 0.05, 0.95);

  // Domain-warped 3D coordinates for organic volumetric flow.
  vec3 pLow = gd * 2.1 + uSeedOffset;
  vec3 warp = vec3(
    fbm3(pLow + vec3(1.4, -2.1, 0.7)) - 0.5,
    fbm3(pLow + vec3(-3.2, 1.9, 2.6)) - 0.5,
    fbm3(pLow + vec3(2.3, 2.8, -1.5)) - 0.5
  );

  // --- 1. Tilted Galactic Plane / Milky Way Band ---
  float lat = abs(gd.y + warp.y * 0.24);
  float planeBroad = exp(-lat * lat * 7.5);
  float planeCore = exp(-lat * lat * 36.0);

  // Longitudinal galactic core bulge (brighter toward one horizon, dimmer rimward).
  float coreAz = 0.52 + 0.48 * clamp(gd.z * 0.85 + gd.x * 0.35, -1.0, 1.0);
  float starCloudNoise = fbm3(gd * 3.4 + warp * 1.15 + uSeedOffset * 0.6);
  float starCloud = planeCore * (0.45 + 0.95 * starCloudNoise) * coreAz;
  float bandHalo = planeBroad * (0.35 + 0.65 * starCloudNoise) * (0.65 + 0.35 * coreAz);

  // --- 2. Dark Rifting Absorption Dust Lanes ---
  float riftRaw = fbm3(gd * 4.6 + warp * 1.45 + uSeedOffset * 0.85 + vec3(5.2, -3.1, 1.8));
  float riftRidge = 1.0 - abs(riftRaw * 2.0 - 1.0);
  float riftMask = pow(clamp(riftRidge, 0.0, 1.0), 2.1) * exp(-lat * lat * 22.0);
  float absorption = clamp(1.0 - riftMask * 0.88, 0.10, 1.0);

  // --- 3. Volumetric Nebula Curtains ---
  float curtainBase = fbm3(gd * 2.4 + warp * 1.6 + uSeedOffset * 1.15);
  float curtainDetail = fbm3(gd * 5.2 - warp * 1.25 + uSeedOffset * 0.45 + vec3(8.1, 2.4, -4.3));
  float filament = 1.0 - abs(curtainDetail * 2.0 - 1.0);
  filament = pow(clamp(filament, 0.0, 1.0), 2.6);

  // Concentrate curtains organically near the galactic belt & sweeping mid-latitudes
  // so broad patches of deep black space remain high-contrast.
  float skyBeltMask = mix(0.28, 1.0, planeBroad);
  float primaryCurtain = smoothstep(0.36, 0.82, curtainBase) * skyBeltMask;
  float secondaryCurtain = smoothstep(0.42, 0.84, curtainBase * 0.55 + filament * 0.65) * skyBeltMask;

  // --- 4. Color Assembly (High-Contrast Dark Space) ---
  // Deep abyssal black space floor.
  vec3 voidBase = vec3(0.0010, 0.0013, 0.0022) + uDustColor * (0.018 * bandFade);

  // Milky Way star-cloud radiance (subtle warm-cool mix harmonized with system palette).
  vec3 mwTint = mix(vec3(0.46, 0.54, 0.68), mix(uNebulaPrimary, uNebulaSecondary, 0.45) * 2.4 + vec3(0.18, 0.19, 0.22), 0.55);
  vec3 galacticLight = mwTint * (starCloud * 0.095 + bandHalo * 0.032) * (0.45 + 0.55 * density) * bandFade;

  // Subtle dusty scatter along dark rift shoulders.
  float riftShoulder = smoothstep(0.15, 0.55, riftMask) * (1.0 - smoothstep(0.55, 0.92, riftMask));
  vec3 dustEdge = uDustColor * (riftShoulder * 0.14 * (0.35 + 0.65 * density) * bandFade);

  // Volumetric nebula curtains (moody & restrained — never washed-out pastel).
  float nebGain = density * (0.42 + 0.58 * bandFade);
  vec3 nebCol = uNebulaPrimary * (primaryCurtain * 0.42 * nebGain)
              + uNebulaSecondary * (secondaryCurtain * 0.34 * nebGain);

  // Combine and carve dark absorption rifts through both star-clouds and inner curtains.
  vec3 cosmic = (galacticLight + nebCol) * absorption + dustEdge;

  // Soft filmic compression keeps maximum sky luminance well below bloom threshold
  // and preserves crisp silhouette contrast for ships, stations, and reticles.
  cosmic = cosmic / (1.0 + cosmic * 1.55);

  float dustStarMask = planeBroad * absorption * clamp(uStarRichness, 0.35, 1.35) * bandFade;
  vec4 sky = vec4(voidBase + cosmic, dustStarMask);
#endif

#ifdef SKY_BAKE
  gl_FragColor = sky;
#else
  // --- 5. Faint Background Pinpoint Star-Dust Micro-Shimmer ---
  vec3 dustGridA = floor(gd * 185.0);
  vec3 dustGridB = floor(gd * 310.0);
  float hA = hash31(dustGridA + uSeedOffset * 3.1);
  float hB = hash31(dustGridB - uSeedOffset * 2.3);
  float speckA = smoothstep(0.986, 1.0, hA);
  float speckB = smoothstep(0.990, 1.0, hB) * 0.7;
  vec3 dustStarTint = mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.88, 0.72), hash31(dustGridA + 7.1));
  vec3 microStars = dustStarTint * ((speckA + speckB) * 0.13 * sky.a);

  gl_FragColor = vec4(sky.rgb + microStars, 1.0);
#endif
}
`;

function createSkyCache(geometry, uniforms) {
  // 12 MiB for all six linear RGBA16F faces. No depth, mips or MSAA needed
  // for the smooth component. WebGL2 filters cubemaps across face boundaries.
  const target = new THREE.WebGLCubeRenderTarget(512, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const camera = new THREE.CubeCamera(1, 20000, target);
  // Only this unrotated sphere enters the capture, never the live sky scene.
  const sphere = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    defines: { SKY_BAKE: 1 },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  }));

  function bake(renderer) {
    const previous = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled;
    try {
      const gl = renderer.getContext();
      renderer.setRenderTarget(target);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;
      camera.update(renderer, sphere);
      return !gl.isContextLost();
    } catch {
      // The original procedural shader remains available if capture fails.
      return false;
    } finally {
      renderer.xr.enabled = xr;
      renderer.setRenderTarget(previous, face, level);
    }
  }

  function dispose() {
    target.dispose();
    sphere.material.dispose();
  }

  return { texture: target.texture, bake, dispose };
}

/**
 * Fill a 3x3 column-major rotation matrix (tilt around X, yaw around Y)
 * directly into `outMat3.elements` with zero allocations.
 */
function writeGalacticBasis(outMat3, tilt, yaw) {
  const cx = Math.cos(tilt);
  const sx = Math.sin(tilt);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const e = outMat3.elements;
  // R = Rx(tilt) * Ry(yaw)
  // Col 0
  e[0] = cy;
  e[1] = sx * sy;
  e[2] = -cx * sy;
  // Col 1
  e[3] = 0;
  e[4] = cx;
  e[5] = sx;
  // Col 2
  e[6] = sy;
  e[7] = -sx * cy;
  e[8] = cx * cy;
}

/**
 * Deterministic 3D domain offset from an unsigned 32-bit sky seed.
 * Keeps coordinates bounded so 32-bit float noise stays sharp across all GPUs.
 */
function writeSeedOffset(outVec3, seed) {
  let a = (seed >>> 0) || 0x5c7a1d;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  outVec3.set(
    (next() - 0.5) * 48.0,
    (next() - 0.5) * 48.0,
    (next() - 0.5) * 48.0,
  );
}

/**
 * Create the single-draw-call procedural cosmic sky dome.
 *
 * @returns {{
 *   mesh: THREE.Mesh,
 *   applyProfile: (skyProfile: object | null | undefined) => void,
 *   dispose: () => void,
 * }}
 */
export function createCosmicSkyDome() {
  let geometry = null;
  let material = null;
  let mesh = null;
  let cache = null;
  let generation = null;
  let dirty = true;

  withoutGlobalRandom(() => {
    geometry = new THREE.SphereGeometry(18500, 32, 24);
    const basis = new THREE.Matrix3();
    writeGalacticBasis(basis, 0.34, 0.85);
    const seedOffset = new THREE.Vector3();
    writeSeedOffset(seedOffset, 0x5c7a1d);

    material = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: {
        uNebulaPrimary: { value: new THREE.Color(0x263c5e) },
        uNebulaSecondary: { value: new THREE.Color(0x6b4b32) },
        uDustColor: { value: new THREE.Color(0x3b2c22) },
        uNebulaDensity: { value: 0.62 },
        uBand: { value: 0.0 },
        uStarRichness: { value: 1.0 },
        uGalacticBasis: { value: basis },
        uSeedOffset: { value: seedOffset },
        uSkyMap: { value: null },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      transparent: false,
    });

    mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'cosmic-sky-dome';
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    mesh.onBeforeRender = prepareSky;
  });

  function prepareSky(renderer) {
    // Three replaces capabilities on both context restore and full renderer
    // replacement. The first draw can precede any system update while paused.
    if (generation !== renderer.capabilities) {
      generation = renderer.capabilities;
      cache = generation?.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float')
        ? withoutGlobalRandom(() => createSkyCache(geometry, material.uniforms))
        : null;
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    if (cache && !cache.bake(renderer)) {
      cache.dispose();
      cache = null;
    }
    material.uniforms.uSkyMap.value = cache?.texture ?? null;
    if (Boolean(material.defines.SKY_CACHED) !== Boolean(cache)) {
      if (cache) material.defines.SKY_CACHED = 1;
      else delete material.defines.SKY_CACHED;
      material.needsUpdate = true;
    }
  }

  /**
   * Update all sky shader uniforms in place from `resolveCelestialProfile(sys).sky`.
   * Zero allocations, zero geometry/material rebuilds.
   */
  function applyProfile(skyProfile) {
    if (!skyProfile || !material) return;
    const u = material.uniforms;
    if (skyProfile.nebulaPrimary != null) u.uNebulaPrimary.value.setHex(skyProfile.nebulaPrimary);
    if (skyProfile.nebulaSecondary != null) u.uNebulaSecondary.value.setHex(skyProfile.nebulaSecondary);
    if (skyProfile.dustColor != null) u.uDustColor.value.setHex(skyProfile.dustColor);
    if (Number.isFinite(skyProfile.nebulaDensity)) u.uNebulaDensity.value = skyProfile.nebulaDensity;
    if (Number.isFinite(skyProfile.band)) u.uBand.value = skyProfile.band;
    if (Number.isFinite(skyProfile.starRichness)) u.uStarRichness.value = skyProfile.starRichness;
    const tilt = Number.isFinite(skyProfile.dustLaneTilt) ? skyProfile.dustLaneTilt : 0.34;
    const yaw = Number.isFinite(skyProfile.dustLaneYaw) ? skyProfile.dustLaneYaw : 0.85;
    writeGalacticBasis(u.uGalacticBasis.value, tilt, yaw);
    writeSeedOffset(u.uSeedOffset.value, skyProfile.seed ?? 0x5c7a1d);
    dirty = true;
  }

  function dispose() {
    if (mesh && mesh.parent) mesh.parent.remove(mesh);
    cache?.dispose();
    if (geometry) geometry.dispose();
    if (material) material.dispose();
  }

  return { mesh, applyProfile, dispose };
}
