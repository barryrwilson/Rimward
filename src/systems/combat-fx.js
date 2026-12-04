import * as THREE from 'three';
import { scaleFor } from '../game/ship-scale.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { isFiniteVec3, worldHitToLocal, liftLocalOffset } from '../game/hull-marks.js';

/**
 * Combat visual effects — volumetric 3D shields, HDR weapon shaders,
 * unshielded hull reactions (flinch, molten armor burns, directional shrapnel,
 * ongoing damage/disabled/engine-out smoke & sparks), missile exhaust trails,
 * and expanding shockwave rings.
 *
 * Contracts:
 * - Zero per-frame allocation (all meshes, particle rings, and scratch vectors
 *   are pooled at init).
 * - All Three.js allocations run inside withoutGlobalRandom so boot RNG draw
 *   counts stay byte-identical.
 * - All shared geometries/materials/roots carry userData.shared = true so
 *   teardown resource-delta guards never see leaks.
 * - All shaders are HDR-calibrated for UnrealBloomPass (threshold 1.45) and
 *   respect ctx.settings.reducedMotion (no strobe, no jitter, no particle drift).
 */

const SHIELD_SHELL_POOL = 8;
const SHIELD_REVEAL_TTL = 0.85;
const SHIELD_HIT_TTL = 0.78;
const SHIELD_BREAK_TTL = 0.58;

const FLINCH_POOL = 16;
const MOLTEN_POOL = 16;
const MOLTEN_TTL = 1.35;
const MOLTEN_LIFT = 0.14;

const SHOCK_RING_POOL = 28;

const EMBER_COUNT = 260;
const SMOKE_COUNT = 160;

// ---- module-scope scratch (zero per-frame allocation) ----
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _qInv = new THREE.Quaternion();
const _qLook = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _col = new THREE.Color();
const _pose = { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1, sx: 1, sy: 1, sz: 1 };
const _local = { x: 0, y: 0, z: 0 };
const _radii = { rx: 2.6, ry: 1.8, rz: 4.2 };

// Deterministic fast hash for visual-only scatter (never touches Math.random
// so combat RNG parity is unaffected).
let _fxSeed = 1337;
function fxRand() {
  _fxSeed = (_fxSeed * 1664525 + 1013904223) >>> 0;
  return _fxSeed / 4294967296;
}

/** Crisp 4-point starburst + plasma core texture for muzzle & impact flares. */
export function makeStarFlareTex() {
  return withoutGlobalRandom(() => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    const c = size / 2;

    // Soft outer plasma halo
    const halo = g.createRadialGradient(c, c, 0, c, c, c);
    halo.addColorStop(0, 'rgba(255,255,255,1)');
    halo.addColorStop(0.18, 'rgba(255,255,255,0.88)');
    halo.addColorStop(0.45, 'rgba(255,255,255,0.26)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, size, size);

    // Crisp horizontal & vertical star spikes
    g.save();
    g.translate(c, c);
    for (let k = 0; k < 2; k++) {
      const spike = g.createLinearGradient(-c, 0, c, 0);
      spike.addColorStop(0, 'rgba(255,255,255,0)');
      spike.addColorStop(0.35, 'rgba(255,255,255,0.35)');
      spike.addColorStop(0.5, 'rgba(255,255,255,1)');
      spike.addColorStop(0.65, 'rgba(255,255,255,0.35)');
      spike.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = spike;
      g.fillRect(-c, -2.5, size, 5);
      g.rotate(Math.PI / 2);
    }
    g.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.shared = true;
    return tex;
  });
}

/** Soft billowing cloud puff for missile exhaust & hull damage smoke. */
function makeSmokePuffTex() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const c = size / 2;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,255,0.82)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.46)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  return tex;
}

/** Concentric iridescent neural halo texture distinct from generic radial glow dots. */
export function makePsionicGlowTex() {
  return withoutGlobalRandom(() => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    const c = size / 2;

    // Bright opalescent iris core + crisp outer psychic resonance ring
    const grad = g.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.16, 'rgba(215,255,244,0.88)');
    grad.addColorStop(0.32, 'rgba(255,104,174,0.34)');
    grad.addColorStop(0.50, 'rgba(130,255,232,0.12)');
    grad.addColorStop(0.64, 'rgba(255,112,184,0.68)');
    grad.addColorStop(0.74, 'rgba(170,255,242,0.42)');
    grad.addColorStop(0.88, 'rgba(255,80,156,0.10)');
    grad.addColorStop(1.0, 'rgba(255,80,156,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);

    // Subtle 3-fold organic neural petal flare (visually distinct from 4-point star)
    g.save();
    g.translate(c, c);
    for (let k = 0; k < 3; k++) {
      const petal = g.createLinearGradient(0, 0, c * 0.92, 0);
      petal.addColorStop(0, 'rgba(255,255,255,0.62)');
      petal.addColorStop(0.45, 'rgba(165,255,240,0.36)');
      petal.addColorStop(0.78, 'rgba(255,110,180,0.18)');
      petal.addColorStop(1, 'rgba(255,110,180,0)');
      g.fillStyle = petal;
      g.beginPath();
      g.ellipse(c * 0.42, 0, c * 0.42, 3.0, 0, 0, Math.PI * 2);
      g.fill();
      g.rotate((Math.PI * 2) / 3);
    }
    g.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.shared = true;
    return tex;
  });
}

/**
 * Shared twin-strand synaptic double-helix geometry trailing behind Psionic bolts.
 * Two 3-sided volumetric helical tubes intertwine around local +Z (rear wake),
 * with uv.x encoding strand identity (0 = coral-rose, 1 = opalescent aqua) and
 * uv.y = 1 at nose fading to 0 at tail.
 */
export function makePsionicHelixGeo() {
  return withoutGlobalRandom(() => {
    const segs = 24;
    const sides = 3;
    const strands = 2;
    const ringVerts = sides;
    const vertsPerStrand = (segs + 1) * ringVerts;
    const positions = new Float32Array(strands * vertsPerStrand * 3);
    const uvs = new Float32Array(strands * vertsPerStrand * 2);
    const indices = [];

    for (let s = 0; s < strands; s++) {
      const phase0 = s * Math.PI;
      const baseV = s * vertsPerStrand;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const z = -0.5 + t * 18.0;
        const swell = Math.sin(Math.min(1, t * 2.6) * Math.PI * 0.5);
        const taper = Math.pow(1 - t, 0.65);
        const env = swell * taper;
        const orbitR = 0.45 + 2.05 * env;
        const tubeR = 0.13 + 0.28 * env;
        const ang = phase0 + t * Math.PI * 4.5;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const cx = ca * orbitR;
        const cy = sa * orbitR;

        for (let k = 0; k < ringVerts; k++) {
          const theta = (k / ringVerts) * Math.PI * 2 + t * 2.0;
          const ct = Math.cos(theta);
          const st = Math.sin(theta);
          // Cross-section in radial (ca, sa, 0) & tangent-perp (-sa, ca, 0) plane
          const px = cx + (ca * ct - sa * st) * tubeR;
          const py = cy + (sa * ct + ca * st) * tubeR;
          const vi = baseV + i * ringVerts + k;
          positions[vi * 3] = px;
          positions[vi * 3 + 1] = py;
          positions[vi * 3 + 2] = z;
          uvs[vi * 2] = s; // 0 = coral-rose strand, 1 = opalescent aqua strand
          uvs[vi * 2 + 1] = 1 - t;
        }
      }
      for (let i = 0; i < segs; i++) {
        const row0 = baseV + i * ringVerts;
        const row1 = baseV + (i + 1) * ringVerts;
        for (let k = 0; k < ringVerts; k++) {
          const kn = (k + 1) % ringVerts;
          indices.push(row0 + k, row1 + k, row1 + kn);
          indices.push(row0 + k, row1 + kn, row0 + kn);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.userData.shared = true;
    return geo;
  });
}

/** Shared 3D torus for Psionic fore & orbital gyro phase rings. */
export function makePsionicRingGeo() {
  return withoutGlobalRandom(() => {
    const geo = new THREE.TorusGeometry(1.0, 0.11, 6, 28);
    geo.userData.shared = true;
    return geo;
  });
}

const PSIONIC_HELIX_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PSIONIC_HELIX_FRAG = /* glsl */ `
uniform float uTime;
uniform float uReduced;
varying vec2 vUv;

void main() {
  float tail = smoothstep(0.0, 0.34, vUv.y);
  float nose = smoothstep(1.0, 0.90, vUv.y);
  float env = tail * nose;
  if (env < 0.005) discard;

  // Strand 0 = luminous coral-rose; Strand 1 = bioluminescent aqua-mint
  vec3 rose = vec3(1.0, 0.26, 0.60);
  vec3 aqua = vec3(0.28, 1.0, 0.88);
  vec3 baseCol = mix(rose, aqua, step(0.5, vUv.x));

  // Synaptic phase crests streaming down the helix in opposite phase per strand
  float phaseShift = vUv.x * 3.14159;
  float wave = clamp(0.5 + 0.5 * sin(vUv.y * 22.0 + uTime * 26.0 + phaseShift), 0.0, 1.0);
  float pulse = mix(0.72 + 0.85 * pow(wave, 2.2), 1.0, uReduced);
  float hotHead = pow(clamp(vUv.y, 0.0, 1.0), 2.2);

  vec3 col = baseCol * (1.85 * pulse) + vec3(0.95, 1.0, 0.98) * (1.35 * hotHead + 0.55 * pow(wave, 4.0) * (1.0 - uReduced));
  gl_FragColor = vec4(col * env, env * 0.96);
  #include <colorspace_fragment>
}
`;

const PSIONIC_RING_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PSIONIC_RING_FRAG = /* glsl */ `
uniform float uTime;
uniform float uReduced;
varying vec2 vUv;

void main() {
  float angle = vUv.x * 6.2831853;
  float shimmer = clamp(0.5 + 0.5 * sin(angle * 3.0 - uTime * 16.0), 0.0, 1.0);
  float crest = shimmer * shimmer;
  vec3 rose = vec3(1.0, 0.28, 0.62);
  vec3 aqua = vec3(0.32, 1.0, 0.90);
  vec3 col = mix(aqua, rose, shimmer) * (1.95 + 0.80 * crest) + vec3(0.94, 1.0, 0.98) * (0.65 * crest);
  gl_FragColor = vec4(col, 0.94);
  #include <colorspace_fragment>
}
`;

/** Shared HDR shader materials for the Psionic double-helix wake and phase rings. */
export function createPsionicMaterials(uniforms) {
  return withoutGlobalRandom(() => {
    const helixMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_PSIONIC_HELIX',
      vertexShader: PSIONIC_HELIX_VERT,
      fragmentShader: PSIONIC_HELIX_FRAG,
      uniforms: {
        uTime: uniforms.uTime,
        uReduced: uniforms.uReduced,
      },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    helixMat.userData.shared = true;

    const ringMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_PSIONIC_RING',
      vertexShader: PSIONIC_RING_VERT,
      fragmentShader: PSIONIC_RING_FRAG,
      uniforms: {
        uTime: uniforms.uTime,
        uReduced: uniforms.uReduced,
      },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    ringMat.userData.shared = true;

    return { helixMat, ringMat };
  });
}

// ============================================================================
// 1. HDR WEAPON BOLT, STREAK & SPARK SHADER PATCHES
// ============================================================================

const BOLT_CORE_FRAG = {
  energy: /* glsl */ `
  {
    float pulse = mix(0.88 + 0.16 * sin(uTime * 34.0 + vBoltLocal.z * 9.0), 1.0, uReduced);
    float rim = pow(clamp(1.0 - abs(dot(normalize(vBoltN), normalize(vBoltV))), 0.0, 1.0), 1.5);
    vec3 hotCore = mix(diffuse, vec3(0.92, 1.0, 1.0), 0.72) * (2.65 * pulse);
    vec3 rimGlow = diffuse * (1.85 * rim);
    outgoingLight = hotCore + rimGlow;
  }
  `,
  disruptor: /* glsl */ `
  {
    float arc1 = sin(vBoltLocal.x * 16.0 + uTime * 32.0) * cos(vBoltLocal.y * 16.0 - uTime * 27.0);
    float arc2 = sin((vBoltLocal.z + vBoltLocal.x) * 20.0 - uTime * 42.0);
    float crackle = mix(0.75 + 0.55 * pow(max(0.0, arc1 * 0.6 + arc2 * 0.4), 1.5), 1.0, uReduced);
    float rim = pow(clamp(1.0 - abs(dot(normalize(vBoltN), normalize(vBoltV))), 0.0, 1.0), 1.3);
    vec3 hotCore = mix(diffuse, vec3(0.96, 0.88, 1.0), 0.68) * (2.45 * crackle);
    vec3 elecRim = mix(diffuse, vec3(0.55, 0.92, 1.0), 0.35) * (2.15 * rim);
    outgoingLight = hotCore + elecRim;
  }
  `,
  missile: /* glsl */ `
  {
    float flicker = mix(0.86 + 0.24 * sin(uTime * 48.0 + vBoltLocal.z * 11.0), 1.0, uReduced);
    float aftHot = smoothstep(-0.35, 0.35, vBoltLocal.z);
    vec3 warhead = mix(diffuse, vec3(1.0, 0.92, 0.72), 0.45) * 1.65;
    vec3 thruster = vec3(1.0, 0.88, 0.58) * (2.75 * aftHot * flicker);
    outgoingLight = warhead + thruster;
  }
  `,
  psionic: /* glsl */ `
  {
    float ndv = clamp(abs(dot(normalize(vBoltN), normalize(vBoltV))), 0.0, 1.0);
    float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 1.65);
    float iris = smoothstep(0.18, 0.85, ndv);
    float harmonic = mix(0.5 + 0.5 * sin(length(vBoltLocal.xy) * 16.0 - uTime * 22.0), 0.72, uReduced);
    float ringBand = clamp(1.0 - abs(ndv - 0.52) * 2.0, 0.0, 1.0);
    vec3 roseIris = vec3(1.0, 0.24, 0.58) * (1.35 + 0.65 * harmonic) * iris;
    vec3 pearlRing = vec3(0.96, 1.0, 0.98) * (1.95 * pow(ringBand, 2.6));
    vec3 aquaCorona = vec3(0.32, 1.0, 0.88) * (2.65 * rim);
    outgoingLight = roseIris + pearlRing + aquaCorona;
  }
  `,
  turret: /* glsl */ `
  {
    float strobe = mix(0.86 + 0.24 * sin(uTime * 54.0 + vBoltLocal.z * 14.0), 1.0, uReduced);
    float rim = pow(clamp(1.0 - abs(dot(normalize(vBoltN), normalize(vBoltV))), 0.0, 1.0), 1.35);
    vec3 goldCore = mix(diffuse, vec3(1.0, 0.98, 0.80), 0.76) * (2.85 * strobe);
    vec3 amberRim = vec3(1.0, 0.72, 0.14) * (2.10 * rim);
    outgoingLight = goldCore + amberRim;
  }
  `,
};

const BOLT_STREAK_FRAG = {
  energy: /* glsl */ `
  {
    // CylinderGeometry rotated -PI/2 around X: uv.y = 1 near bolt nose, 0 at rear tail.
    float tail = smoothstep(0.0, 0.78, vStreakUv.y);
    float tip = smoothstep(1.0, 0.92, vStreakUv.y);
    float flow = mix(0.76 + 0.32 * sin(vStreakUv.y * 20.0 + uTime * 46.0), 1.0, uReduced);
    float hotHead = pow(max(0.0, vStreakUv.y), 2.8);
    vec3 col = diffuse * (1.55 * flow) + mix(diffuse, vec3(0.95, 1.0, 1.0), 0.75) * (1.35 * hotHead);
    outgoingLight = col * (tail * tip);
    diffuseColor.a *= tail * tip;
  }
  `,
  disruptor: /* glsl */ `
  {
    float tail = smoothstep(0.0, 0.72, vStreakUv.y);
    float tip = smoothstep(1.0, 0.90, vStreakUv.y);
    float spiral = sin(vStreakUv.x * 18.84955 + vStreakUv.y * 16.0 + uTime * 34.0);
    float arc = pow(max(0.0, abs(spiral)), 2.4);
    float pulse = mix(0.55 + 0.95 * arc, 0.95, uReduced);
    float hotHead = pow(max(0.0, vStreakUv.y), 2.2);
    vec3 col = diffuse * (1.65 * pulse) + vec3(0.78, 0.92, 1.0) * (1.45 * hotHead * (0.6 + 0.5 * arc));
    outgoingLight = col * (tail * tip);
    diffuseColor.a *= tail * tip;
  }
  `,
  missile: /* glsl */ `
  {
    float tail = smoothstep(0.0, 0.70, vStreakUv.y);
    float tip = smoothstep(1.0, 0.92, vStreakUv.y);
    float roar = mix(0.72 + 0.42 * sin(vStreakUv.y * 28.0 + uTime * 64.0) * cos(vStreakUv.x * 12.566 + uTime * 29.0), 1.0, uReduced);
    float core = pow(max(0.0, vStreakUv.y), 1.9);
    vec3 flame = mix(vec3(1.0, 0.34, 0.06), vec3(1.0, 0.94, 0.68), core);
    outgoingLight = flame * (2.35 * roar * tail * tip);
    diffuseColor.a *= tail * tip;
  }
  `,
  psionic: /* glsl */ `
  {
    float tail = smoothstep(0.0, 0.75, vStreakUv.y);
    float tip = smoothstep(1.0, 0.90, vStreakUv.y);
    float rings = pow(0.5 + 0.5 * sin(vStreakUv.y * 26.0 + uTime * 28.0), 2.2);
    float flow = mix(0.65 + 0.70 * rings, 1.0, uReduced);
    float hotHead = pow(max(0.0, vStreakUv.y), 2.4);
    vec3 col = mix(vec3(0.32, 1.0, 0.88), vec3(1.0, 0.28, 0.62), vStreakUv.y) * (1.70 * flow)
      + vec3(0.95, 1.0, 0.98) * (1.25 * hotHead);
    outgoingLight = col * (tail * tip);
    diffuseColor.a *= tail * tip;
  }
  `,
  turret: /* glsl */ `
  {
    float tail = smoothstep(0.0, 0.68, vStreakUv.y);
    float tip = smoothstep(1.0, 0.92, vStreakUv.y);
    float tracer = mix(0.70 + 0.45 * pow(0.5 + 0.5 * sin(vStreakUv.y * 32.0 + uTime * 68.0), 2.0), 1.0, uReduced);
    float hotHead = pow(max(0.0, vStreakUv.y), 2.3);
    vec3 col = mix(vec3(1.0, 0.68, 0.12), diffuse, vStreakUv.y) * (1.80 * tracer)
      + vec3(1.0, 0.98, 0.82) * (1.60 * hotHead);
    outgoingLight = col * (tail * tip);
    diffuseColor.a *= tail * tip;
  }
  `,
};

const COMBAT_SPARK_FRAG_INJECT = /* glsl */ `
{
  vec2 pOff = gl_PointCoord - vec2(0.5);
  float r2 = dot(pOff, pOff) * 4.0;
  float hot = exp(-r2 * 5.8);
  float mask = smoothstep(1.0, 0.04, r2);
  float lum = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
  outgoingLight = (outgoingLight * (1.55 + 1.45 * hot) + vec3(hot * max(lum, 0.35) * 0.95)) * mask;
}
`;

export function patchBoltCoreMaterial(material, family, uniforms) {
  const inject = BOLT_CORE_FRAG[family] || BOLT_CORE_FRAG.energy;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uReduced = uniforms.uReduced;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBoltLocal;\nvarying vec3 vBoltN;\nvarying vec3 vBoltV;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvBoltLocal = position;\nvBoltN = normalize(normalMatrix * normal);\nvec4 _bv = modelViewMatrix * vec4(position, 1.0);\nvBoltV = -_bv.xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uReduced;\nvarying vec3 vBoltLocal;\nvarying vec3 vBoltN;\nvarying vec3 vBoltV;')
      .replace('#include <opaque_fragment>', `${inject}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `rimward-bolt-core-${family}-v1`;
}

export function patchBoltStreakMaterial(material, family, uniforms) {
  const inject = BOLT_STREAK_FRAG[family] || BOLT_STREAK_FRAG.energy;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uReduced = uniforms.uReduced;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStreakUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStreakUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uReduced;\nvarying vec2 vStreakUv;')
      .replace('#include <opaque_fragment>', `${inject}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `rimward-bolt-streak-${family}-v1`;
}

export function patchCombatSparkMaterial(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `${COMBAT_SPARK_FRAG_INJECT}\n#include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => 'rimward-combat-spark-hdr-v1';
}

// ============================================================================
// 2. VOLUMETRIC 3D SHIELD SHELL SHADER
// ============================================================================

const SHIELD_SHELL_VERT = /* glsl */ `
varying vec3 vLocalDir;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  vLocalDir = normalize(position);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const SHIELD_SHELL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uReduced;
uniform float uReveal;
uniform float uLayer;   // 1.0 = outer screen active, 0.0 = inner shell only
uniform float uHealth;  // 0..1 integrity of active shield layer
uniform float uBreak;   // 0..1 collapse/shatter progression
uniform vec4 uHit0;     // xyz = local unit dir, w = age (< 0 inactive)
uniform vec4 uHit1;
uniform vec4 uHit2;
uniform vec3 uHitCol0;
uniform vec3 uHitCol1;
uniform vec3 uHitCol2;

varying vec3 vLocalDir;
varying vec3 vNormalView;
varying vec3 vViewDir;

// Procedural hex grid distance (returns x = edge distance 0..0.5, yz = cell id).
vec3 hexCoords(vec2 p) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float edge = 0.5 - max(abs(gv.x), dot(abs(gv), normalize(r)));
  vec2 id = p - gv;
  return vec3(edge, id.x, id.y);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Seamless triplanar hex projection on the unit sphere (zero polar pinching).
void sampleShieldHex(vec3 n, float scale, out float hexLine, out float cellHash) {
  vec3 an = abs(n);
  vec3 w = pow(an, vec3(6.0));
  w /= max(w.x + w.y + w.z, 1e-4);

  vec3 hx = hexCoords(n.yz * scale);
  vec3 hy = hexCoords(n.xz * scale);
  vec3 hz = hexCoords(n.xy * scale);

  float lineX = smoothstep(0.085, 0.015, hx.x);
  float lineY = smoothstep(0.085, 0.015, hy.x);
  float lineZ = smoothstep(0.085, 0.015, hz.x);
  hexLine = lineX * w.x + lineY * w.y + lineZ * w.z;

  float cX = hash21(hx.yz);
  float cY = hash21(hy.yz);
  float cZ = hash21(hz.yz);
  cellHash = cX * w.x + cY * w.y + cZ * w.z;
}

void evalHit(vec4 hit, vec3 hitCol, vec3 dir, float hexLine, float reduced,
             inout vec3 accum, inout float waveEnergy) {
  if (hit.w < 0.0 || hit.w > 0.85) return;
  float age = hit.w;
  float ang = acos(clamp(dot(dir, normalize(hit.xyz)), -1.0, 1.0));

  // Blazing localized impact point flare
  float coreFade = exp(-age * 5.2);
  float hotspot = exp(-ang * ang * 26.0) * coreFade;

  // Expanding geodesic shockwave ring across the shield dome
  float ringR = mix(age * 3.6, 0.55, reduced);
  float ringW = 34.0 / (1.0 + age * 1.4);
  float ring = exp(-pow(ang - ringR, 2.0) * ringW) * exp(-age * 2.3);
  float wake = smoothstep(ringR + 0.18, ringR - 0.35, ang) * exp(-age * 3.2) * 0.45;

  // Impact ring illuminates the hexagonal energy cells as it passes
  float cellFlash = ring * (0.45 + 1.35 * hexLine) + wake * (0.25 + 0.85 * hexLine);
  vec3 brightImpact = mix(hitCol, vec3(0.95, 0.99, 1.0), 0.65);

  accum += brightImpact * (hotspot * 2.75) + mix(hitCol, vec3(0.55, 0.95, 1.0), 0.45) * (cellFlash * 1.65);
  waveEnergy += hotspot + ring * 0.9 + wake * 0.35;
}

void main() {
  vec3 dir = normalize(vLocalDir);
  vec3 nV = normalize(vNormalView);
  vec3 vV = normalize(vViewDir);
  float fresnel = pow(clamp(1.0 - abs(dot(nV, vV)), 0.0, 1.0), 2.15);

  float hexLine;
  float cellHash;
  sampleShieldHex(dir, 7.2, hexLine, cellHash);

  // Layer palette:
  // Outer screen = crisp electric cyan-blue;
  // Inner shell only = deeper indigo-blue warming toward amber-gold as health drops.
  vec3 screenCol = vec3(0.18, 0.86, 1.0);
  vec3 shellStrong = vec3(0.36, 0.60, 1.0);
  vec3 shellStressed = vec3(1.0, 0.58, 0.18);
  vec3 shellCol = mix(shellStressed, shellStrong, smoothstep(0.15, 0.85, uHealth));
  vec3 baseCol = mix(shellCol, screenCol, uLayer);

  // Subtle stressed-shield shimmer when inner shell is low
  float stress = (1.0 - uLayer) * (1.0 - uHealth);
  float shimmer = mix(
    0.85 + 0.15 * sin(uTime * 11.0 + cellHash * 6.2831 + dir.z * 5.0)
         + stress * 0.25 * sin(uTime * 29.0 + cellHash * 17.0),
    1.0,
    uReduced
  );

  // Evaluate up to 3 concurrent impact points
  vec3 impactAccum = vec3(0.0);
  float waveEnergy = 0.0;
  evalHit(uHit0, uHitCol0, dir, hexLine, uReduced, impactAccum, waveEnergy);
  evalHit(uHit1, uHitCol1, dir, hexLine, uReduced, impactAccum, waveEnergy);
  evalHit(uHit2, uHitCol2, dir, hexLine, uReduced, impactAccum, waveEnergy);

  // Whole-envelope Fresnel + hex visibility driven by reveal envelope:
  // keep the ship crisp inside while lighting up the hex rim and impact wave!
  float cellTone = 0.60 + 0.40 * cellHash;
  float rimShell = pow(fresnel, 1.15) * (0.48 + 1.15 * hexLine) * cellTone * uReveal;
  float bodyHex = hexLine * (0.08 + 0.34 * fresnel) * uReveal;
  vec3 col = baseCol * (rimShell * 1.32 + bodyHex * 0.82) * shimmer + impactAccum * 0.88;

  // Dramatic shield collapse / fracture dissolve when shield breaks!
  if (uBreak > 0.001) {
    float bp = uBreak;
    float alive = smoothstep(bp * 1.18 - 0.08, bp * 1.18 + 0.06, cellHash);
    float crackEdge = smoothstep(0.16, 0.0, abs(cellHash - bp * 1.12));
    float flash = exp(-bp * 3.8);
    vec3 breakCol = mix(vec3(0.65, 0.96, 1.0), vec3(1.0, 0.72, 0.32), 1.0 - uLayer);
    col = col * alive + breakCol * ((crackEdge * (1.75 + 1.35 * hexLine) + fresnel * flash * 2.1) * (1.0 - bp));
  }

  // Clamp dark pixels out cleanly
  float peak = max(col.r, max(col.g, col.b));
  if (peak < 0.004) discard;

  gl_FragColor = vec4(col, clamp(peak, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

// ============================================================================
// 3. EXPANDING HDR SHOCKWAVE RING SHADER (SHIELD BREAK / MISSILE / BREACH)
// ============================================================================

const SHOCK_RING_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHOCK_RING_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uProgress;
uniform float uBoost;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float targetR = mix(0.20, 0.94, uProgress);
  float dr = r - targetR;
  float width = mix(190.0, 88.0, uProgress);
  float ring = exp(-dr * dr * width);
  float inner = exp(-pow(r - targetR * 0.80, 2.0) * (width * 1.35)) * 0.36;
  float fade = pow(max(0.0, 1.0 - uProgress), 1.50);
  float edge = smoothstep(1.0, 0.86, r);

  vec3 col = (uColor * (ring * 1.45 + inner) + uCoreColor * (ring * 0.95)) * (uBoost * fade * edge);
  if (max(col.r, max(col.g, col.b)) < 0.004) discard;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

// ============================================================================
// 4. POOLED HDR EMBER & SMOKE PARTICLE RINGS
// ============================================================================

const EMBER_FRAG_INJECT = /* glsl */ `
{
  vec2 pOff = gl_PointCoord - vec2(0.5);
  float r2 = dot(pOff, pOff) * 4.0;
  float hot = exp(-r2 * 5.2);
  float mask = smoothstep(1.0, 0.05, r2);
  float lum = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
  outgoingLight = (outgoingLight * (1.45 + 1.50 * hot) + vec3(hot * lum * 0.80)) * mask;
}
`;

const SMOKE_FRAG_INJECT = /* glsl */ `
{
  vec2 pOff = gl_PointCoord - vec2(0.5);
  float r2 = dot(pOff, pOff) * 4.0;
  float puff = exp(-r2 * 2.3) * smoothstep(1.0, 0.08, r2);
  float lum = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
  float alpha = puff * smoothstep(0.008, 0.14, lum) * 0.58;
  if (alpha < 0.004) discard;
  outgoingLight = outgoingLight * (0.72 + 0.35 * puff);
  diffuseColor.a *= alpha;
}
`;

function createParticleRing(scene, count, size, drag, mapTex, isEmber) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  if (!isEmber) pos.fill(1e9);
  const col = new Float32Array(count * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.userData.shared = true;

  const mat = new THREE.PointsMaterial({
    size,
    map: mapTex,
    vertexColors: true,
    blending: isEmber ? THREE.AdditiveBlending : THREE.NormalBlending,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: true,
  });
  mat.userData.shared = true;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `${isEmber ? EMBER_FRAG_INJECT : SMOKE_FRAG_INJECT}\n#include <opaque_fragment>`,
    );
  };
  mat.customProgramCacheKey = () => (isEmber ? 'rimward-combat-embers-v1' : 'rimward-combat-smoke-v1');

  const pts = new THREE.Points(geo, mat);
  pts.name = isEmber ? 'combat-embers' : 'combat-smoke';
  pts.visible = false;
  pts.frustumCulled = false;
  pts.userData.shared = true;
  scene.add(pts);

  return {
    pts,
    pos,
    col,
    vel: new Float32Array(count * 3),
    base: new Float32Array(count * 3),
    life: new Float32Array(count),
    ttl: new Float32Array(count),
    live: 0,
    cursor: 0,
    drag,
    isEmber,
  };
}

function emitRingBurst(pool, origin, dir, count, colorHex, speed, spread, ttl) {
  _col.setHex(colorHex);
  const n = pool.ttl.length;
  const isEmber = pool.isEmber;
  for (let k = 0; k < count; k++) {
    const i = pool.cursor;
    pool.cursor = (pool.cursor + 1) % n;
    if (pool.life[i] <= 0) pool.live++;
    const i3 = i * 3;
    pool.pos[i3] = origin.x;
    pool.pos[i3 + 1] = origin.y;
    pool.pos[i3 + 2] = origin.z;

    const sp = speed * (0.55 + 0.85 * fxRand());
    _v2.copy(dir).multiplyScalar(sp);
    _v2.x += (fxRand() * 2 - 1) * spread;
    _v2.y += (fxRand() * 2 - 1) * spread;
    _v2.z += (fxRand() * 2 - 1) * spread;
    pool.vel[i3] = _v2.x;
    pool.vel[i3 + 1] = _v2.y;
    pool.vel[i3 + 2] = _v2.z;

    pool.base[i3] = _col.r;
    pool.base[i3 + 1] = _col.g;
    pool.base[i3 + 2] = _col.b;
    if (isEmber) {
      pool.col[i3] = _col.r + (1.0 - _col.r) * 0.78;
      pool.col[i3 + 1] = _col.g + (0.96 - _col.g) * 0.78;
      pool.col[i3 + 2] = _col.b + (0.88 - _col.b) * 0.72;
    } else {
      pool.col[i3] = _col.r * 0.45;
      pool.col[i3 + 1] = _col.g * 0.45;
      pool.col[i3 + 2] = _col.b * 0.45;
    }
    pool.life[i] = ttl * (0.75 + 0.5 * fxRand());
    pool.ttl[i] = pool.life[i];
  }
  pool.pts.visible = true;
  pool.pts.geometry.attributes.position.needsUpdate = true;
  pool.pts.geometry.attributes.color.needsUpdate = true;
}

function tickParticleRing(pool, dt, hide) {
  if (pool.live <= 0) {
    pool.pts.visible = false;
    return;
  }
  const isEmber = pool.isEmber;
  let live = 0;
  for (let i = 0; i < pool.life.length; i++) {
    if (pool.life[i] <= 0) continue;
    pool.life[i] -= dt;
    const i3 = i * 3;
    if (pool.life[i] <= 0) {
      pool.col[i3] = pool.col[i3 + 1] = pool.col[i3 + 2] = 0;
      // Move dead non-additive smoke out of view
      if (!isEmber) {
        pool.pos[i3] = 1e9;
        pool.pos[i3 + 1] = 1e9;
        pool.pos[i3 + 2] = 1e9;
      }
      continue;
    }
    live++;
    if (hide) continue;
    const dragK = Math.max(0, 1 - pool.drag * dt);
    pool.pos[i3] += pool.vel[i3] * dt;
    pool.pos[i3 + 1] += pool.vel[i3 + 1] * dt;
    pool.pos[i3 + 2] += pool.vel[i3 + 2] * dt;
    pool.vel[i3] *= dragK;
    pool.vel[i3 + 1] *= dragK;
    pool.vel[i3 + 2] *= dragK;

    const f = pool.life[i] / pool.ttl[i];
    const br = pool.base[i3];
    const bg = pool.base[i3 + 1];
    const bb = pool.base[i3 + 2];
    if (isEmber) {
      const hot = f > 0.58 ? (f - 0.58) / 0.42 : 0;
      const hot2 = hot * hot;
      const fade = Math.pow(f, 1.3);
      pool.col[i3] = (br + (1.0 - br) * hot2 * 0.85) * fade;
      pool.col[i3 + 1] = (bg + (0.96 - bg) * hot2 * 0.85) * fade;
      pool.col[i3 + 2] = (bb + (0.86 - bb) * hot2 * 0.78) * fade;
    } else {
      const age = 1 - f;
      const rise = age < 0.2 ? 0.35 + (age / 0.2) * 0.65 : 1.0;
      const env = rise * f * f;
      pool.col[i3] = br * env;
      pool.col[i3 + 1] = bg * env;
      pool.col[i3 + 2] = bb * env;
    }
  }
  pool.live = live;
  pool.pts.visible = !hide && live > 0;
  pool.pts.geometry.attributes.position.needsUpdate = true;
  pool.pts.geometry.attributes.color.needsUpdate = true;
}

function clearParticleRing(pool) {
  pool.live = 0;
  pool.life.fill(0);
  pool.col.fill(0);
  if (!pool.isEmber) {
    pool.pos.fill(1e9);
    pool.pts.geometry.attributes.position.needsUpdate = true;
  }
  pool.pts.visible = false;
  pool.pts.geometry.attributes.color.needsUpdate = true;
}

// ============================================================================
// 5. MAIN COMBAT FX CONTROLLER (INITIALIZED ONCE INSIDE initCombat)
// ============================================================================

/** Compute local-space shield ellipsoid radii that wrap a ship cleanly. */
function computeLocalShieldRadii(host, state, isPlayer) {
  if (isPlayer) {
    // Living manta hulls are wide and sleek; built hulls scale via class.
    const sc = host?.scale?.x || 1;
    const inv = sc > 1e-4 ? 1 / sc : 1;
    const isBuilt = state?.hullKind === 'built';
    if (isBuilt && state?.classKey) {
      const proxy = scaleFor(state.classKey).proxy;
      if (proxy) {
        const rx = Math.max(proxy.rx || 1.8, 1.2);
        const ry = Math.max(proxy.ry || 1.1, 0.9);
        const halfLen = Math.max(proxy.halfLen || 1.8, 0.8);
        _radii.rx = rx * 1.16 * inv;
        _radii.ry = ry * 1.22 * inv;
        _radii.rz = (halfLen + Math.max(rx, ry)) * 1.08 * inv;
        return _radii;
      }
    }
    // Tailored to the wide, flat living manta hull silhouette
    _radii.rx = 4.25 * inv;
    _radii.ry = 1.42 * inv;
    _radii.rz = 3.55 * inv;
    return _radii;
  }
  const proxy = host?.userData?.proxy ?? (state?.classKey ? scaleFor(state.classKey).proxy : null);
  if (proxy) {
    const rx = Math.max(proxy.rx || 1.2, 0.8);
    const ry = Math.max(proxy.ry || 0.9, 0.6);
    const halfLen = Math.max(proxy.halfLen || 1.5, 0.5);
    _radii.rx = rx * 1.16;
    _radii.ry = ry * 1.24;
    _radii.rz = (halfLen + Math.max(rx, ry)) * 1.08;
    return _radii;
  }
  const r = Math.max(host?.userData?.radius || 3.0, 2.0);
  _radii.rx = r * 1.05;
  _radii.ry = r * 0.78;
  _radii.rz = r * 1.22;
  return _radii;
}

export function createCombatFx(ctx, glowTex, starTex) {
  const { scene } = ctx;

  // All Three.js allocations run inside withoutGlobalRandom so boot RNG stays identical.
  const rig = withoutGlobalRandom(() => {
    const smokeTex = makeSmokePuffTex();

    // --- A. Volumetric 3D shield shell pool ---
    const shieldGeo = new THREE.SphereGeometry(1, 28, 20);
    shieldGeo.userData.shared = true;
    const shieldRoot = new THREE.Group();
    shieldRoot.name = 'shield-shell-pool';
    shieldRoot.visible = false;
    shieldRoot.userData.shared = true;
    scene.add(shieldRoot);

    const shields = [];
    for (let i = 0; i < SHIELD_SHELL_POOL; i++) {
      const uniforms = {
        uTime: { value: 0 },
        uReduced: { value: 0 },
        uReveal: { value: 0 },
        uLayer: { value: 1 },
        uHealth: { value: 1 },
        uBreak: { value: 0 },
        uHit0: { value: new THREE.Vector4(0, 0, -1, -1) },
        uHit1: { value: new THREE.Vector4(0, 0, -1, -1) },
        uHit2: { value: new THREE.Vector4(0, 0, -1, -1) },
        uHitCol0: { value: new THREE.Color(0x53f2ff) },
        uHitCol1: { value: new THREE.Color(0x53f2ff) },
        uHitCol2: { value: new THREE.Color(0x53f2ff) },
      };
      const mat = new THREE.ShaderMaterial({
        name: 'RIMWARD_SHIELD_SHELL',
        vertexShader: SHIELD_SHELL_VERT,
        fragmentShader: SHIELD_SHELL_FRAG,
        uniforms,
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      mat.userData.shared = true;
      const mesh = new THREE.Mesh(shieldGeo, mat);
      mesh.name = 'shield-shell';
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      mesh.userData.shared = true;
      shieldRoot.add(mesh);
      shields.push({
        mesh,
        uniforms,
        host: null,
        reveal: 0,
        breaking: false,
        breakT: 0,
        hitCursor: 0,
        usedAt: 0,
      });
    }

    // --- B. Incandescent molten hull-burn sprite pool ---
    const moltenRoot = new THREE.Group();
    moltenRoot.name = 'molten-burn-pool';
    moltenRoot.visible = false;
    moltenRoot.userData.shared = true;
    scene.add(moltenRoot);
    const moltens = [];
    for (let i = 0; i < MOLTEN_POOL; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff8a2a,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      mat.userData.shared = true;
      const sprite = new THREE.Sprite(mat);
      sprite.name = 'molten-burn';
      sprite.visible = false;
      sprite.frustumCulled = false;
      sprite.userData.shared = true;
      moltenRoot.add(sprite);
      moltens.push({ sprite, host: null, t: 0, ttl: MOLTEN_TTL, baseScale: 1.5, live: false });
    }

    // --- C. Expanding 3D shockwave rings ---
    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.userData.shared = true;
    const rings = [];
    for (let i = 0; i < SHOCK_RING_POOL; i++) {
      const uniforms = {
        uColor: { value: new THREE.Color(0x53f2ff) },
        uCoreColor: { value: new THREE.Color(0xffffff) },
        uProgress: { value: 0 },
        uBoost: { value: 2.0 },
      };
      const mat = new THREE.ShaderMaterial({
        name: 'RIMWARD_SHOCK_RING',
        vertexShader: SHOCK_RING_VERT,
        fragmentShader: SHOCK_RING_FRAG,
        uniforms,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      });
      mat.userData.shared = true;
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.name = 'combat-shock-ring';
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.userData.shared = true;
      scene.add(mesh);
      rings.push({ mesh, uniforms, t: 0, ttl: 0.4, s0: 2, s1: 14, active: false, snap: false, seen: false, billboard: true });
    }

    // --- D. Pooled HDR embers + backlit smoke rings ---
    const embers = createParticleRing(scene, EMBER_COUNT, 1.05, 2.2, glowTex, true);
    const smoke = createParticleRing(scene, SMOKE_COUNT, 3.8, 0.9, smokeTex, false);

    // --- E. NPC hull physical flinch pool ---
    const flinches = [];
    for (let i = 0; i < FLINCH_POOL; i++) {
      flinches.push({
        host: null,
        visual: null,
        off: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        shudder: 0,
        phase: 0,
        active: false,
      });
    }

    return {
      shieldRoot,
      shields,
      moltenRoot,
      moltens,
      rings,
      embers,
      smoke,
      flinches,
      boltUniforms: { uTime: { value: 0 }, uReduced: { value: 0 } },
    };
  });

  const damageTimers = new WeakMap();
  const missileTrailTimers = new WeakMap();
  const psionicTrailTimers = new WeakMap();

  // ---- Shield shell pool management ----
  function parkShield(slot) {
    slot.host = null;
    slot.reveal = 0;
    slot.breaking = false;
    slot.breakT = 0;
    slot.uniforms.uReveal.value = 0;
    slot.uniforms.uBreak.value = 0;
    slot.uniforms.uHit0.value.w = -1;
    slot.uniforms.uHit1.value.w = -1;
    slot.uniforms.uHit2.value.w = -1;
    slot.mesh.visible = false;
    if (slot.mesh.parent !== rig.shieldRoot) rig.shieldRoot.add(slot.mesh);
  }

  function findOrClaimShield(host, now) {
    // Reuse existing slot on the same ship so multiple rapid shots layer ripples!
    for (let i = 0; i < rig.shields.length; i++) {
      if (rig.shields[i].host === host) return rig.shields[i];
    }
    let oldest = rig.shields[0];
    for (let i = 0; i < rig.shields.length; i++) {
      const s = rig.shields[i];
      if (!s.host) return s;
      if (s.usedAt < oldest.usedAt) oldest = s;
    }
    parkShield(oldest);
    return oldest;
  }

  function attachShieldSlot(slot, host, state, isPlayer, now) {
    const r = computeLocalShieldRadii(host, state, isPlayer);
    slot.mesh.position.set(0, 0, 0);
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.scale.set(r.rx, r.ry, r.rz);
    if (slot.mesh.parent !== host) host.add(slot.mesh);
    slot.host = host;
    slot.usedAt = now;
    slot.mesh.visible = true;
    return r;
  }

  /** Illuminate a ship's 3D shield bubble at the exact impact point. */
  function triggerShieldHit(host, state, worldPos, familyHex, isPlayer) {
    if (!host || !state || !worldPos) return;
    if (isPlayer && ctx.flags?.firstPerson === true) return;
    if (!isFiniteVec3(worldPos.x, worldPos.y, worldPos.z)) return;

    const now = ctx.world?.time ?? ctx.elapsed ?? 0;
    const slot = findOrClaimShield(host, now);
    const r = attachShieldSlot(slot, host, state, isPlayer, now);

    // Transform world impact point into normalized ellipsoid-local direction
    const p = host.position;
    const q = host.quaternion;
    const sc = host.scale;
    _v0.set(0, 0, -1);
    if (p && q && sc) {
      _pose.px = p.x; _pose.py = p.y; _pose.pz = p.z;
      _pose.qx = q.x; _pose.qy = q.y; _pose.qz = q.z; _pose.qw = q.w;
      _pose.sx = sc.x; _pose.sy = sc.y; _pose.sz = sc.z;
      if (worldHitToLocal(worldPos.x, worldPos.y, worldPos.z, _pose, _local)) {
        _v0.set(_local.x / Math.max(r.rx, 0.1), _local.y / Math.max(r.ry, 0.1), _local.z / Math.max(r.rz, 0.1));
        if (_v0.lengthSq() > 1e-6) _v0.normalize();
        else _v0.set(0, 0, -1);
      }
    }

    const u = slot.uniforms;
    const hitVecs = [u.uHit0.value, u.uHit1.value, u.uHit2.value];
    const hitCols = [u.uHitCol0.value, u.uHitCol1.value, u.uHitCol2.value];
    const idx = slot.hitCursor % 3;
    slot.hitCursor = (slot.hitCursor + 1) % 3;
    hitVecs[idx].set(_v0.x, _v0.y, _v0.z, 0.0);
    hitCols[idx].setHex(familyHex ?? 0x53f2ff);

    // Encode outer screen vs inner shell state & remaining shield integrity
    const hasScreen = state.screen > 0;
    u.uLayer.value = hasScreen ? 1.0 : 0.0;
    const health = hasScreen
      ? (state.screenMax > 0 ? state.screen / state.screenMax : 1)
      : (state.shellMax > 0 ? state.shell / state.shellMax : 0);
    u.uHealth.value = Math.max(0, Math.min(1, health));
    slot.reveal = 1.0;
    slot.breaking = false;
    slot.breakT = 0;
    u.uReveal.value = 1.0;
    u.uBreak.value = 0.0;
  }

  /** Dramatic shield collapse / fracture animation when screen or shell drops to 0. */
  function triggerShieldBreak(host, state, layer, isPlayer) {
    if (!host || !state) return;
    const reduced = ctx.settings?.reducedMotion === true;
    const fullCollapse = layer === 'shell' || (state.screen <= 0 && state.shell <= 0);

    // Expanding shockwave ring visible even in first-person (for NPCs) or chase view
    if (!(isPlayer && ctx.flags?.firstPerson === true)) {
      const now = ctx.world?.time ?? ctx.elapsed ?? 0;
      const slot = findOrClaimShield(host, now);
      const r = attachShieldSlot(slot, host, state, isPlayer, now);
      const u = slot.uniforms;
      u.uLayer.value = fullCollapse ? 0.0 : 1.0;
      u.uHealth.value = 0.0;
      slot.reveal = 1.0;
      slot.breaking = true;
      slot.breakT = 0.001;
      u.uReveal.value = 1.0;
      u.uBreak.value = 0.01;

      const worldScale = (host.scale?.x || 1) * Math.max(r.rx, r.ry, r.rz);
      spawnShockRing(
        host.position,
        fullCollapse ? 0xff9a38 : 0x53f2ff,
        0xe8ffff,
        worldScale * 1.1,
        worldScale * (fullCollapse ? 3.8 : 2.6),
        fullCollapse ? 0.48 : 0.32,
        fullCollapse ? 2.4 : 1.9,
      );

      if (!reduced && host.position) {
        _v0.set(0, 0, 0);
        emitRingBurst(
          rig.embers,
          host.position,
          _v0,
          fullCollapse ? 22 : 12,
          fullCollapse ? 0x62ecff : 0x53f2ff,
          0,
          fullCollapse ? 32 : 20,
          fullCollapse ? 0.65 : 0.42,
        );
      }
    }
  }

  // ---- Expanding HDR shockwave rings ----
  function spawnShockRing(pos, colorHex, coreHex, s0, s1, ttl, boost = 2.0, axisDir = null) {
    if (!pos || !isFiniteVec3(pos.x, pos.y, pos.z)) return;
    const reduced = ctx.settings?.reducedMotion === true;
    let slot = null;
    for (let i = 0; i < rig.rings.length; i++) {
      if (!rig.rings[i].active) { slot = rig.rings[i]; break; }
    }
    if (!slot) slot = rig.rings[0];

    slot.active = true;
    slot.t = 0;
    slot.ttl = ttl;
    slot.s0 = s0;
    slot.s1 = s1;
    slot.snap = reduced;
    slot.seen = false;
    slot.uniforms.uColor.value.setHex(colorHex);
    slot.uniforms.uCoreColor.value.setHex(coreHex);
    slot.uniforms.uProgress.value = reduced ? 0.45 : 0;
    slot.uniforms.uBoost.value = boost;
    slot.mesh.position.copy(pos);
    const s = reduced ? (s0 + s1) * 0.5 : s0;
    slot.mesh.scale.set(s, s, 1);
    // Optional axis-aligned 3D ring (e.g. psionic muzzle cast); otherwise billboard to camera.
    const hasAxis = !!(axisDir && isFiniteVec3(axisDir.x, axisDir.y, axisDir.z) && axisDir.lengthSq() > 1e-6);
    if (hasAxis) {
      slot.billboard = false;
      _v2.copy(axisDir).normalize();
      _qLook.setFromUnitVectors(_zAxis, _v2);
      slot.mesh.quaternion.copy(_qLook);
    } else {
      slot.billboard = true;
      if (ctx.camera?.quaternion) slot.mesh.quaternion.copy(ctx.camera.quaternion);
    }
    slot.mesh.visible = true;
  }

  // ---- Molten glowing hull burn core ----
  function parkMolten(slot) {
    slot.live = false;
    slot.host = null;
    slot.sprite.visible = false;
    if (slot.sprite.parent !== rig.moltenRoot) rig.moltenRoot.add(slot.sprite);
  }

  function spawnMoltenBurn(worldPos, host, scale = 1.6) {
    if (!host || !worldPos || !isFiniteVec3(worldPos.x, worldPos.y, worldPos.z)) return;
    const p = host.position;
    const q = host.quaternion;
    const sc = host.scale;
    if (!p || !q || !sc) return;
    _pose.px = p.x; _pose.py = p.y; _pose.pz = p.z;
    _pose.qx = q.x; _pose.qy = q.y; _pose.qz = q.z; _pose.qw = q.w;
    _pose.sx = sc.x; _pose.sy = sc.y; _pose.sz = sc.z;
    if (!worldHitToLocal(worldPos.x, worldPos.y, worldPos.z, _pose, _local)) return;
    liftLocalOffset(_local, MOLTEN_LIFT);
    if (!isFiniteVec3(_local.x, _local.y, _local.z)) return;

    let slot = null;
    let oldest = rig.moltens[0];
    for (let i = 0; i < rig.moltens.length; i++) {
      const m = rig.moltens[i];
      if (!m.live) { slot = m; break; }
      if (m.t > oldest.t) oldest = m;
    }
    if (!slot) {
      parkMolten(oldest);
      slot = oldest;
    }
    slot.live = true;
    slot.host = host;
    slot.t = 0;
    slot.ttl = MOLTEN_TTL;
    slot.baseScale = scale;
    slot.sprite.position.set(_local.x, _local.y, _local.z);
    slot.sprite.scale.set(scale, scale, 1);
    slot.sprite.material.color.setHex(0xffb85c).multiplyScalar(2.1);
    slot.sprite.material.opacity = 1;
    host.add(slot.sprite);
    slot.sprite.visible = true;
  }

  // ---- NPC unshielded hull physical flinch ----
  function resetFlinch(slot) {
    if (slot.visual) {
      slot.visual.position.set(0, 0, 0);
      slot.visual.rotation.set(0, 0, 0);
    }
    slot.host = null;
    slot.visual = null;
    slot.off.set(0, 0, 0);
    slot.vel.set(0, 0, 0);
    slot.rot.set(0, 0, 0);
    slot.rotVel.set(0, 0, 0);
    slot.shudder = 0;
    slot.active = false;
  }

  /** Physically jolt/rock an unshielded NPC ship's visual mesh when struck. */
  function triggerHullFlinch(host, state, hitWorldPos, incomingDir, damage) {
    if (ctx.settings?.reducedMotion === true) return;
    const visual = host?.userData?.shipVisual;
    if (!visual || !host.position || !host.quaternion) return;

    let slot = null;
    for (let i = 0; i < rig.flinches.length; i++) {
      if (rig.flinches[i].host === host) { slot = rig.flinches[i]; break; }
    }
    if (!slot) {
      for (let i = 0; i < rig.flinches.length; i++) {
        if (!rig.flinches[i].active) { slot = rig.flinches[i]; break; }
      }
    }
    if (!slot) {
      resetFlinch(rig.flinches[0]);
      slot = rig.flinches[0];
    }

    slot.host = host;
    slot.visual = visual;
    slot.active = true;

    // Transform incoming impact direction into ship-local space
    _qInv.copy(host.quaternion).invert();
    if (incomingDir && incomingDir.lengthSq() > 1e-6) {
      _v0.copy(incomingDir).normalize().applyQuaternion(_qInv);
    } else {
      _v0.set(0, 0, 1);
    }

    // Local hit offset for torque (hitting port wing rocks it clockwise, etc.)
    _v1.subVectors(hitWorldPos, host.position).applyQuaternion(_qInv);
    const len = _v1.length();
    if (len > 1e-4) _v1.multiplyScalar(1 / len);
    else _v1.set(0.3, 0.2, -0.5).normalize();

    // Scale jolt by damage relative to ship hull mass (light ships reel, heavies shudder)
    const hullMax = Math.max(state?.hullMax || 60, 20);
    const weight = Math.max(0.45, Math.min(1.65, (damage || 8) / (hullMax * 0.14)));

    // Linear kick velocity along impact direction
    const kick = 2.6 * weight;
    slot.vel.x = Math.max(-5, Math.min(5, slot.vel.x + _v0.x * kick));
    slot.vel.y = Math.max(-5, Math.min(5, slot.vel.y + _v0.y * kick));
    slot.vel.z = Math.max(-5, Math.min(5, slot.vel.z + _v0.z * kick));

    // Rotational torque = r × F (gives authentic roll/pitch flinch!)
    _v2.crossVectors(_v1, _v0);
    const rotKick = 2.2 * weight;
    slot.rotVel.x = Math.max(-3.6, Math.min(3.6, slot.rotVel.x + _v2.x * rotKick));
    slot.rotVel.y = Math.max(-3.6, Math.min(3.6, slot.rotVel.y + _v2.y * rotKick));
    slot.rotVel.z = Math.max(-4.4, Math.min(4.4, slot.rotVel.z + (_v2.z + (fxRand() - 0.5) * 0.55) * rotKick * 1.25));

    slot.shudder = Math.min(0.28, slot.shudder + 0.16 * weight);
    slot.phase += 2.1;
  }

  /** Rich unshielded hull breach burst: directional molten shrapnel + fire embers + glowing crater + shock ring. */
  function triggerHullBreach(worldPos, incomingDir, host, family, damage, isMissile) {
    if (!worldPos || !isFiniteVec3(worldPos.x, worldPos.y, worldPos.z)) return;
    const reduced = ctx.settings?.reducedMotion === true;

    // Outward deflection vector (back off the armor plate)
    if (incomingDir && incomingDir.lengthSq() > 1e-6) {
      _v0.copy(incomingDir).normalize().negate();
    } else if (host?.position) {
      _v0.subVectors(worldPos, host.position);
      if (_v0.lengthSq() > 1e-6) _v0.normalize();
      else _v0.set(0, 1, 0);
    } else {
      _v0.set(0, 1, 0);
    }

    const isPsionic = family === 'psionic';

    // Incandescent molten crater core that cools over 1.35s
    const scale = isMissile ? 2.6 : Math.max(1.2, Math.min(2.2, 1.0 + (damage || 8) * 0.06));
    spawnMoltenBurn(worldPos, host, scale);

    // Expanding breach ring (psychic rose-aqua pulse for psionic, fiery breach for ballistic/missile)
    spawnShockRing(
      worldPos,
      isMissile ? 0xff741c : (isPsionic ? 0xff4d9e : 0xff9d38),
      isPsionic ? 0xd8fff6 : 0xfff4d0,
      isMissile ? 1.8 : (isPsionic ? 1.1 : 0.9),
      isMissile ? 16.0 : (isPsionic ? 9.4 : 6.2),
      isMissile ? 0.36 : (isPsionic ? 0.30 : 0.22),
      isMissile ? 2.5 : (isPsionic ? 2.2 : 1.9),
    );

    if (!reduced) {
      // Blazing directional shrapnel spray (or bioluminescent aqua/rose synaptic shatter for psionic)
      const count = isMissile ? 28 : (isPsionic ? 16 : 14);
      emitRingBurst(
        rig.embers,
        worldPos,
        _v0,
        isPsionic ? 9 : count,
        isMissile ? 0xff8224 : (isPsionic ? 0x58ffd8 : 0xffaa38),
        isMissile ? 26 : (isPsionic ? 20 : 19),
        isMissile ? 24 : (isPsionic ? 19 : 15),
        isMissile ? 0.72 : (isPsionic ? 0.58 : 0.52),
      );
      if (isPsionic) {
        emitRingBurst(
          rig.embers,
          worldPos,
          _v0,
          9,
          0xff4d9e,
          17,
          18,
          0.62,
        );
      }
      // Warm backlit armor-breach smoke puff (skipped for clean telekinetic psionic rupture)
      if (!isPsionic) {
        emitRingBurst(
          rig.smoke,
          worldPos,
          _v0,
          isMissile ? 6 : 3,
          isMissile ? 0xd97a3a : 0xa07050,
          5,
          isMissile ? 8 : 4.5,
          isMissile ? 1.1 : 0.75,
        );
      }
    }
  }

  /** Missile impact explosion even against shields (big amber shockwave + flash). */
  function triggerMissileDetonation(worldPos, shielded) {
    if (!worldPos || !isFiniteVec3(worldPos.x, worldPos.y, worldPos.z)) return;
    if (!shielded) return; // unshielded missiles already ran triggerHullBreach with isMissile=true
    spawnShockRing(worldPos, 0xff8a2a, 0xfff0c8, 1.8, 13.0, 0.32, 2.3);
    if (ctx.settings?.reducedMotion !== true) {
      _v0.set(0, 0, 0);
      emitRingBurst(rig.embers, worldPos, _v0, 16, 0xff9a38, 0, 24, 0.5);
    }
  }

  /** Forward-oriented 3D psychic resonance ring bloomed on each Psionic cast. */
  function triggerPsionicCast(pos, dir, firstPerson = false) {
    if (!pos || !isFiniteVec3(pos.x, pos.y, pos.z)) return;
    if (dir && isFiniteVec3(dir.x, dir.y, dir.z) && dir.lengthSq() > 1e-6) {
      _v0.copy(dir).normalize();
    } else {
      _v0.set(0, 0, -1);
    }
    _v1.copy(pos).addScaledVector(_v0, firstPerson ? 5.2 : 1.2);
    spawnShockRing(
      _v1,
      0x48ffd8,
      0xff7ab8,
      firstPerson ? 1.2 : 2.2,
      firstPerson ? 6.4 : 11.8,
      firstPerson ? 0.24 : 0.30,
      firstPerson ? 1.85 : 2.35,
      _v0,
    );
  }

  /** Signature concentric twin-ring harmonic shockwave + neural motes on Psionic impact. */
  function triggerPsionicImpact(worldPos, shielded) {
    if (!worldPos || !isFiniteVec3(worldPos.x, worldPos.y, worldPos.z)) return;
    // Fast opalescent aqua inner wave
    spawnShockRing(worldPos, 0x48ffd8, 0xffffff, 1.4, 11.2, 0.26, 2.35);
    // Wider luminous coral-rose outer harmonic wave (shielded hits; unshielded already gets breach ring)
    if (shielded) {
      spawnShockRing(worldPos, 0xff4d9e, 0xd8fff6, 2.2, 17.5, 0.40, 2.15);
    }
    if (ctx.settings?.reducedMotion !== true) {
      _v0.set(0, 0, 0);
      emitRingBurst(rig.embers, worldPos, _v0, 10, 0x48ffd8, 0, 24, 0.48);
      emitRingBurst(rig.embers, worldPos, _v0, 10, 0xff4d9e, 0, 19, 0.56);
    }
  }

  /** Shimmering synaptic motes + periodic expanding 3D psychic wake rings behind live Psionic bolts. */
  function tickPsionicPoolTrails(pool, dt) {
    if (ctx.settings?.reducedMotion === true) return;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active || (p.visualFamily || p.family) !== 'psionic') continue;
      let st = psionicTrailTimers.get(p);
      if (!st) {
        st = { mote: 0, ring: 0.04, flip: false };
        psionicTrailTimers.set(p, st);
      }
      st.mote += dt;
      st.ring += dt;
      const len2 = p.vel.lengthSq();
      if (len2 > 1e-6) {
        _v0.copy(p.vel).multiplyScalar(1 / Math.sqrt(len2)); // forward unit dir
      } else {
        _v0.set(0, 0, -1);
      }
      if (st.mote >= 0.022) {
        st.mote -= 0.022;
        _v1.copy(p.mesh.position).addScaledVector(_v0, -1.6);
        _v2.copy(_v0).negate();
        const col = fxRand() < 0.5 ? 0x48ffd8 : 0xff4d9e;
        emitRingBurst(rig.embers, _v1, _v2, 3, col, 7.5, 12.5, 0.40);
      }
      if (st.ring >= 0.068 && p.traveled > 18) {
        st.ring -= 0.068;
        st.flip = !st.flip;
        _v1.copy(p.mesh.position).addScaledVector(_v0, -2.0);
        spawnShockRing(
          _v1,
          st.flip ? 0x48ffd8 : 0xff4d9e,
          st.flip ? 0xffa6d0 : 0xc8fff4,
          1.2,
          7.6,
          0.26,
          1.95,
          _v0,
        );
      }
    }
  }

  /** Emit fiery exhaust + backlit smoke behind live missiles. */
  function tickMissilePoolTrails(pool, dt) {
    if (ctx.settings?.reducedMotion === true) return;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      let acc = (missileTrailTimers.get(p) || 0) + dt;
      if (acc < 0.022) {
        missileTrailTimers.set(p, acc);
        continue;
      }
      missileTrailTimers.set(p, acc - 0.022);
      const len2 = p.vel.lengthSq();
      if (len2 > 1e-6) {
        _v0.copy(p.vel).multiplyScalar(-1 / Math.sqrt(len2));
      } else {
        _v0.set(0, 0, 1);
      }
      _v1.copy(p.mesh.position).addScaledVector(_v0, 1.2);
      emitRingBurst(rig.embers, _v1, _v0, 2, 0xff9832, 16, 5.5, 0.24);
      emitRingBurst(rig.smoke, _v1, _v0, 1, 0xb88b68, 6, 3.2, 0.65);
    }
  }

  /** Ongoing visual indicators on wounded / disabled / engine-out ships in 3D space. */
  function emitShipDamagePlume(host, state, dt, isPlayer) {
    if (!host?.position || !state || state.destroyed) return;
    if (isPlayer && ctx.flags?.firstPerson === true) return;
    const hullFrac = state.hullMax > 0 ? state.hull / state.hullMax : 1;
    const shieldsDown = state.screen <= 0 && state.shell <= 0;
    const critical = state.disabled === true || hullFrac < 0.30;
    const wounded = shieldsDown && hullFrac < 0.62;
    const engOut = state.engineOut === true;
    if (!critical && !wounded && !engOut) return;

    // Distance cull distant NPCs so combat VFX stay cheap
    if (!isPlayer && ctx.camera?.position) {
      if (host.position.distanceToSquared(ctx.camera.position) > 750 * 750) return;
    }

    const interval = critical ? 0.085 : (engOut ? 0.12 : 0.22);
    let acc = (damageTimers.get(host) || 0) + dt;
    if (acc < interval) {
      damageTimers.set(host, acc);
      return;
    }
    damageTimers.set(host, acc - interval);

    // Pick emission origin on the hull (or aft stern for engineOut)
    const r = Math.max(host.userData?.radius || 2.2, 1.4) * (host.scale?.x || 1);
    if (engOut && (!critical || fxRand() < 0.5)) {
      _v0.set(0, 0, 1).applyQuaternion(host.quaternion); // aft +Z
      _v1.copy(host.position).addScaledVector(_v0, r * 0.72);
    } else {
      _v0.set(fxRand() * 2 - 1, fxRand() * 2 - 1, fxRand() * 2 - 1);
      if (_v0.lengthSq() > 1e-6) _v0.normalize();
      else _v0.set(0, 1, 0);
      _v1.copy(host.position).addScaledVector(_v0, r * 0.48);
    }

    // Venting fiery sparks + smoke plume
    emitRingBurst(
      rig.embers,
      _v1,
      _v0,
      critical ? 3 : 2,
      critical ? 0xff7b22 : 0xffaa44,
      critical ? 11 : 7,
      critical ? 9 : 6,
      critical ? 0.48 : 0.34,
    );
    if (critical || engOut) {
      emitRingBurst(
        rig.smoke,
        _v1,
        _v0,
        1,
        critical ? 0xb86838 : 0x7b726c,
        3.5,
        3.0,
        critical ? 1.05 : 0.8,
      );
    }
    // Occasional blue-white electrical short-circuit arc on disabled / critical hulls
    if (critical && fxRand() < 0.26) {
      emitRingBurst(rig.embers, _v1, _v0, 4, 0x7ceeff, 14, 14, 0.22);
    }
  }

  function parkOnHost(host) {
    if (!host) return;
    for (let i = 0; i < rig.shields.length; i++) {
      if (rig.shields[i].host === host) parkShield(rig.shields[i]);
    }
    for (let i = 0; i < rig.moltens.length; i++) {
      if (rig.moltens[i].host === host) parkMolten(rig.moltens[i]);
    }
    for (let i = 0; i < rig.flinches.length; i++) {
      if (rig.flinches[i].host === host) resetFlinch(rig.flinches[i]);
    }
  }

  function parkAll() {
    for (let i = 0; i < rig.shields.length; i++) parkShield(rig.shields[i]);
    for (let i = 0; i < rig.moltens.length; i++) parkMolten(rig.moltens[i]);
    for (let i = 0; i < rig.flinches.length; i++) resetFlinch(rig.flinches[i]);
    for (let i = 0; i < rig.rings.length; i++) {
      rig.rings[i].active = false;
      rig.rings[i].mesh.visible = false;
    }
    clearParticleRing(rig.embers);
    clearParticleRing(rig.smoke);
  }

  function update(dt, missilePool, npcMissilePool, boltPool) {
    const reduced = ctx.settings?.reducedMotion === true;
    const elapsed = ctx.elapsed || 0;
    rig.boltUniforms.uTime.value = reduced ? 0 : elapsed;
    rig.boltUniforms.uReduced.value = reduced ? 1 : 0;

    // 1. Update volumetric 3D shields
    for (let i = 0; i < rig.shields.length; i++) {
      const s = rig.shields[i];
      if (!s.host) continue;
      if (s.host.parent == null) {
        parkShield(s);
        continue;
      }
      const u = s.uniforms;
      u.uTime.value = reduced ? 0 : elapsed;
      u.uReduced.value = reduced ? 1 : 0;

      let anyHit = false;
      const hits = [u.uHit0.value, u.uHit1.value, u.uHit2.value];
      for (let k = 0; k < 3; k++) {
        if (hits[k].w >= 0) {
          hits[k].w += dt;
          if (hits[k].w > SHIELD_HIT_TTL) hits[k].w = -1;
          else anyHit = true;
        }
      }

      if (s.breaking) {
        s.breakT += dt;
        const bp = Math.min(1, s.breakT / SHIELD_BREAK_TTL);
        u.uBreak.value = bp;
        u.uReveal.value = Math.max(0, 1 - bp);
        if (bp >= 1) {
          parkShield(s);
          continue;
        }
      } else {
        s.reveal = Math.max(0, s.reveal - dt / SHIELD_REVEAL_TTL);
        // Smooth ease-out curve so shield lingers clearly then glides invisible
        u.uReveal.value = s.reveal * s.reveal * (3 - 2 * s.reveal);
        if (s.reveal <= 0 && !anyHit) {
          parkShield(s);
          continue;
        }
      }
    }

    // 2. Update molten hull burns (cool from white-orange HDR → dark ember → off)
    for (let i = 0; i < rig.moltens.length; i++) {
      const m = rig.moltens[i];
      if (!m.live) continue;
      if (!m.host || m.host.parent == null) {
        parkMolten(m);
        continue;
      }
      m.t += dt;
      const k = m.t / m.ttl;
      if (k >= 1) {
        parkMolten(m);
        continue;
      }
      const cool = 1 - k;
      const boost = 0.7 + 1.5 * cool * cool;
      // Shift from white-gold -> fiery orange -> deep cherry ember
      m.sprite.material.color.setRGB(
        1.0 * boost,
        (0.18 + 0.62 * cool * cool) * boost,
        (0.03 + 0.36 * cool * cool * cool) * boost,
      );
      m.sprite.material.opacity = cool * cool;
      const sc = m.baseScale * (0.7 + 0.45 * cool);
      m.sprite.scale.set(sc, sc, 1);
    }

    // 3. Update expanding 3D shockwave rings
    for (let i = 0; i < rig.rings.length; i++) {
      const r = rig.rings[i];
      if (!r.active) continue;
      if (r.snap) {
        if (r.seen) {
          r.active = false;
          r.mesh.visible = false;
          continue;
        }
        r.seen = true;
        if (r.billboard !== false && ctx.camera?.quaternion) r.mesh.quaternion.copy(ctx.camera.quaternion);
        continue;
      }
      r.t += dt;
      const k = r.t / r.ttl;
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - k) * (1 - k);
      const s = r.s0 + (r.s1 - r.s0) * ease;
      r.mesh.scale.set(s, s, 1);
      r.uniforms.uProgress.value = ease;
      if (r.billboard !== false && ctx.camera?.quaternion) r.mesh.quaternion.copy(ctx.camera.quaternion);
    }

    // 4. Update NPC hull physical flinch springs
    const springK = 88;
    const dampK = 14.5;
    for (let i = 0; i < rig.flinches.length; i++) {
      const f = rig.flinches[i];
      if (!f.active) continue;
      if (reduced || !f.host || f.host.parent == null || !f.visual) {
        resetFlinch(f);
        continue;
      }
      // Semi-implicit spring back toward (0,0,0)
      f.vel.x += (-springK * f.off.x - dampK * f.vel.x) * dt;
      f.vel.y += (-springK * f.off.y - dampK * f.vel.y) * dt;
      f.vel.z += (-springK * f.off.z - dampK * f.vel.z) * dt;
      f.off.addScaledVector(f.vel, dt);

      f.rotVel.x += (-springK * 0.72 * f.rot.x - dampK * 0.85 * f.rotVel.x) * dt;
      f.rotVel.y += (-springK * 0.72 * f.rot.y - dampK * 0.85 * f.rotVel.y) * dt;
      f.rotVel.z += (-springK * 0.65 * f.rot.z - dampK * 0.80 * f.rotVel.z) * dt;
      f.rot.addScaledVector(f.rotVel, dt);

      f.shudder *= Math.exp(-13.0 * dt);
      if (f.shudder < 1e-3) f.shudder = 0;

      const sx = f.shudder > 0 ? Math.sin(elapsed * 85 + f.phase) * f.shudder : 0;
      const sy = f.shudder > 0 ? Math.cos(elapsed * 73 + f.phase * 1.4) * f.shudder * 0.7 : 0;

      f.visual.position.set(
        Math.max(-0.85, Math.min(0.85, f.off.x + sx)),
        Math.max(-0.85, Math.min(0.85, f.off.y + sy)),
        Math.max(-0.85, Math.min(0.85, f.off.z)),
      );
      f.visual.rotation.set(
        Math.max(-0.32, Math.min(0.32, f.rot.x)),
        Math.max(-0.32, Math.min(0.32, f.rot.y)),
        Math.max(-0.40, Math.min(0.40, f.rot.z)),
      );

      const energy =
        f.off.lengthSq() + f.vel.lengthSq() * 0.02 +
        f.rot.lengthSq() + f.rotVel.lengthSq() * 0.02 +
        f.shudder;
      if (energy < 1e-5) {
        resetFlinch(f);
      }
    }

    // 5. Missile exhaust trails, psionic synaptic wakes & damaged ship plumes
    if (!reduced && !ctx.flags?.docked) {
      if (missilePool) tickMissilePoolTrails(missilePool, dt);
      if (npcMissilePool) tickMissilePoolTrails(npcMissilePool, dt);
      if (boltPool) tickPsionicPoolTrails(boltPool, dt);
      if (ctx.ships) {
        for (let i = 0; i < ctx.ships.length; i++) {
          const s = ctx.ships[i];
          if (s?.object && s.state && !s.state.destroyed) {
            emitShipDamagePlume(s.object, s.state, dt, false);
          }
        }
      }
      if (ctx.ship?.object && ctx.player && !ctx.player.destroyed) {
        emitShipDamagePlume(ctx.ship.object, ctx.player, dt, true);
      }
    }

    // 6. Integrate pooled ember & smoke rings
    tickParticleRing(rig.embers, dt, reduced);
    tickParticleRing(rig.smoke, dt, reduced);
  }

  return {
    boltUniforms: rig.boltUniforms,
    triggerShieldHit,
    triggerShieldBreak,
    triggerHullFlinch,
    triggerHullBreach,
    triggerMissileDetonation,
    triggerPsionicCast,
    triggerPsionicImpact,
    spawnShockRing,
    parkOnHost,
    parkAll,
    update,
  };
}
