import * as THREE from 'three';
import { styleFor } from '../game/faction-style.js';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Player Afterburner Visual Effects — volumetric, turn-bending, restrained 3D FX
 * tailored distinctly to Mech (built) vs Living ships.
 *
 * No solid ribbon lines, no screen-edge speed lines, no flat geometric rings,
 * and no spaced-out smoke-ball puffs. Both styles stay gracefully proportioned
 * to the ship and bend dynamically with live turn inertia:
 *
 *   MECH ('mech', built hulls):
 *     - Nozzle-anchored 3-layer volumetric 3D-FBM plasma jet aligned directly
 *       to RIMWARD_ENGINE_GLOW, curving smoothly opposite live yaw/pitch turns:
 *         1. Supersonic inner Mach core with subtle standing shock-diamond cells
 *            in faction beacon/glow colors.
 *         2. Roiling domain-warped 3D-FBM outer plasma flame whose tail erodes
 *            into turbulent fiery tongues.
 *         3. Subtle gossamer vacuum-expansion ion bell + compact nozzle throat
 *            glow + dynamic stern PointLight illuminating the rear hull plates.
 *     - Fine velocity-aligned 3D micro-spark needles shooting swiftly aft from
 *       the nozzle throat and burning out quickly.
 *
 *   LIVING ('living', Player Living Hull, Beautiful Ones, Unknowables):
 *     - No nozzle, no rocket flame — pairs with ship.js's faster/deeper swim
 *       stroke and surging bioluminescent veins.
 *     - Unfurling, swim-undulating, turn-bending 3D gossamer pelagic fin-veils
 *       sweeping seamlessly from the trailing wing edges and tail, eroded into
 *       feathery FBM tendrils with shimmering comb-jelly iridescent cilia threads
 *       in live mood teal/aqua + deep neural violet (or Beautiful nacre /
 *       Unknowables ultraviolet). Stars glimmer cleanly through the veil.
 *     - Whisper-subtle grazing-Fresnel 3D-FBM skin current wave sweeping head
 *       to tail across the living hull.
 *     - Delicate pinpoint twinkling bioluminescent plankton motes curling gently
 *       off the flapping wings and tail.
 *
 * Contracts:
 * - Zero per-frame allocations (all geometries, materials, instanced pools, and
 *   scratch vectors preallocated at init).
 * - Exact 5-UUID boot RNG parity (same count as replaced initShip trailPoints);
 *   all other allocations run inside withoutGlobalRandom and scatter uses a
 *   deterministic local LCG (never Math.random).
 * - All shared geometries, materials, textures, and roots carry userData.shared = true.
 * - Respects ctx.settings.reducedMotion (calm steady overdrive glow, zero
 *   flicker/strobe/particle emission).
 */

const MECH_SPARK_COUNT = 84;
const MAX_MECH_DRIVES = 6; // Veridian freighter
const BIO_SPORE_COUNT = 220;

const BURN_ATTACK_RATE = 9.0; // 1/s
const BURN_DECAY_RATE = 4.2; // 1/s
const BEND_LERP_RATE = 7.5; // 1/s — smooth turn inertia bend

// ---- Deterministic local visual PRNG (never touches Math.random) ----
let _fxSeed = 0x9e3779b9;
function fxRand() {
  _fxSeed = (Math.imul(_fxSeed, 1664525) + 1013904223) >>> 0;
  return _fxSeed / 4294967296;
}

// ---- Module-scope scratch objects (zero per-frame allocations) ----
const _fwd = new THREE.Vector3();
const _prevFwd = new THREE.Vector3();
const _deltaFwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _qSpark = new THREE.Quaternion();
const _m0 = new THREE.Matrix4();
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _vScale = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _c0 = new THREE.Color();
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _localPos = new THREE.Vector3();
const _bodyWorld = new THREE.Vector3();
const _wingLeftWorld = new THREE.Vector3();
const _wingRightWorld = new THREE.Vector3();
const _tailWorld = new THREE.Vector3();
const _emitPos = new THREE.Vector3();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function getPixelRatio() {
  return typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
    ? Math.min(window.devicePixelRatio, 2)
    : 1;
}

// ============================================================================
// 1. SHARED GLSL PROCEDURAL NOISE (compact, ANGLE/WebGL2 safe)
// ============================================================================

const GLSL_NOISE_2D = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.54;
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p = p * 2.07 + vec2(13.1, -9.4);
    a *= 0.5;
  }
  return v;
}
`;

const GLSL_NOISE_3D = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.54;
  for (int i = 0; i < 3; i++) {
    v += a * noise3(p);
    p = p * 2.05 + vec3(7.3, -11.1, 5.9);
    a *= 0.5;
  }
  return v;
}
`;

// ============================================================================
// 2. PROCEDURAL THROAT TEXTURE
// ============================================================================

function makeSoftThroatTex() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const c = size / 2;

  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.20, 'rgba(255,248,236,0.75)');
  grad.addColorStop(0.48, 'rgba(255,220,180,0.22)');
  grad.addColorStop(0.80, 'rgba(255,190,140,0.04)');
  grad.addColorStop(1.0, 'rgba(255,180,120,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  return tex;
}

// ============================================================================
// 3. HDR SHADERS — MECH VS LIVING
// ============================================================================

// ---- MECH Layer 1: Supersonic Inner Mach Core (turn-bending, subtle shock cells) ----
// One instance per nozzle. Project the bent jet with its own transform,
// including the inverse scale for the normal on long, narrow flames.
const MECH_PROJECT = /* glsl */ `
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vec3 transformed = pos;
  #include <project_vertex>
  vFacing = max(abs(dot(normalize(transformedNormal), normalize(-mvPosition.xyz))), 0.001);
`;
const MECH_CORE_VERT = /* glsl */ `
uniform vec2 uBend;
varying float vZ;
varying float vFacing;
varying vec3 vLocal;
void main() {
  vZ = clamp(position.z, 0.0, 1.0);
  vLocal = position;
  vec3 pos = position;
  pos.xy += uBend * (vZ * vZ);
  ${MECH_PROJECT}
}
`;

const MECH_CORE_FRAG = /* glsl */ `
uniform vec3 uBeacon;
uniform vec3 uGlow;
uniform float uTime;
uniform float uBurn;
uniform float uIgnition;
uniform float uReduced;

varying float vZ;
varying float vFacing;
varying vec3 vLocal;

${GLSL_NOISE_3D}

void main() {
  float edgeSoft = pow(max(vFacing, 0.0001), 1.55);
  float lenFade = pow(max(1.0 - vZ, 0.0001), 1.25);
  float throat = exp(-vZ * 5.8);

  float tAnim = mix(uTime, 0.0, uReduced);
  // 4 refined standing Mach shock-diamond compressions
  float machWave = max(0.0, cos((vZ * 4.4 - 0.14 + sin(tAnim * 44.0) * 0.018) * 3.14159265));
  float diamonds = pow(max(machWave, 0.0001), 6.0)
    * smoothstep(0.03, 0.12, vZ)
    * (1.0 - smoothstep(0.18, 0.92, vZ));

  float turb = fbm3(vec3(vLocal.xy * 3.0, vZ * 6.0 - tAnim * 28.0));
  float breakup = mix(0.78 + 0.44 * turb, 0.94, uReduced);

  vec3 bodyCol = mix(uGlow, uBeacon, clamp(0.24 + 0.72 * throat + 0.80 * diamonds, 0.0, 1.0));
  float rad = (0.62 + 1.35 * throat + 1.45 * diamonds) * breakup * (1.0 + 0.42 * uIgnition) * uBurn;

  gl_FragColor = vec4(max(bodyCol * rad * edgeSoft * lenFade, vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}
`;

// ---- MECH Layer 2: Roiling 3D-FBM Turbulent Outer Plasma Flame (turn-bending) ----
const MECH_PLUME_VERT = /* glsl */ `
uniform vec2 uBend;
uniform float uTime;
uniform float uReduced;
varying float vZ;
varying float vFacing;
varying vec3 vLocal;
void main() {
  vZ = clamp(position.z, 0.0, 1.0);
  vLocal = position;
  vec3 pos = position;
  float tAnim = mix(uTime, 0.0, uReduced);
  // Subtle turbulent aerodynamic flutter near the flame tips
  float flutter = sin(vZ * 10.0 - tAnim * 32.0 + atan(position.y, position.x) * 3.0) * 0.06 * vZ;
  pos.xy *= 1.0 + flutter * (1.0 - uReduced);
  pos.xy += uBend * (vZ * vZ) * 1.15;
  ${MECH_PROJECT}
}
`;

const MECH_PLUME_FRAG = /* glsl */ `
uniform vec3 uBeacon;
uniform vec3 uGlow;
uniform vec3 uAccent;
uniform float uTime;
uniform float uBurn;
uniform float uIgnition;
uniform float uReduced;

varying float vZ;
varying float vFacing;
varying vec3 vLocal;

${GLSL_NOISE_3D}

void main() {
  float tAnim = mix(uTime, 0.0, uReduced);
  vec3 q = vec3(vLocal.xy * 2.4, vZ * 4.2 - tAnim * 24.0);
  float n1 = fbm3(q);
  float n2 = fbm3(q * 1.9 + vec3(n1 * 1.1, -n1 * 0.9, -tAnim * 10.0));
  float flameNoise = n1 * 0.55 + n2 * 0.45;

  float edgeMask = pow(max(vFacing, 0.0001), 1.72);
  float tailErode = smoothstep(0.0, 0.45, (1.0 - vZ) + (flameNoise - 0.48) * 0.76);
  float mouthSoft = smoothstep(0.0, 0.06, vZ);
  float density = edgeMask * tailErode * (0.48 + 0.52 * mouthSoft) * pow(max(1.0 - vZ, 0.0001), 1.02);

  vec3 col = mix(uBeacon, uGlow, smoothstep(0.0, 0.25, vZ));
  col = mix(col, uAccent, smoothstep(0.45, 0.95, vZ) * 0.58);

  float intensity = (0.78 + 0.85 * flameNoise + 0.52 * uIgnition) * uBurn;
  gl_FragColor = vec4(max(col * intensity * density, vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}
`;

// ---- MECH Layer 3: Subtle Vacuum-Expansion Ionization Bell (turn-bending) ----
const MECH_BELL_VERT = /* glsl */ `
uniform vec2 uBend;
varying float vZ;
varying float vFacing;
varying float vAngle;
void main() {
  vZ = clamp(position.z, 0.0, 1.0);
  vAngle = atan(position.y, position.x);
  vec3 pos = position;
  pos.xy += uBend * (vZ * vZ) * 1.35;
  ${MECH_PROJECT}
}
`;

const MECH_BELL_FRAG = /* glsl */ `
uniform vec3 uGlow;
uniform vec3 uAccent;
uniform float uTime;
uniform float uBurn;
uniform float uReduced;

varying float vZ;
varying float vFacing;
varying float vAngle;

${GLSL_NOISE_2D}

void main() {
  float tAnim = mix(uTime, 0.0, uReduced);
  float edge = pow(max(vFacing, 0.0001), 2.1);
  float fade = smoothstep(0.0, 0.12, vZ) * pow(max(1.0 - vZ, 0.0001), 1.55);
  float streaks = fbm2(vec2(vAngle * 2.4, vZ * 5.0 - tAnim * 16.0));
  vec3 col = mix(uGlow, uAccent, smoothstep(0.25, 0.95, vZ) * 0.52);
  float alpha = edge * fade * (0.48 + 0.52 * streaks) * 0.44 * uBurn;
  gl_FragColor = vec4(max(col * alpha, vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}
`;

// ---- MECH Velocity-Aligned 3D Hot Micro-Sparks (tiny crisp glints, no puffs) ----
const MECH_SPARK_VERT = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  vec4 worldPos = instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const MECH_SPARK_FRAG = /* glsl */ `
uniform vec3 uBeacon;
uniform vec3 uGlow;
varying vec2 vUv;
varying float vAlpha;
void main() {
  if (vAlpha <= 0.005) discard;
  float env = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
  vec3 col = mix(uGlow, uBeacon, smoothstep(0.3, 0.9, vUv.y) * vAlpha);
  gl_FragColor = vec4(max(col * (1.45 * env * vAlpha), vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}
`;

// ---- LIVING Layer 1: Whisper-Subtle 3D-FBM Skin Current Wave ----
const LIVING_AURA_VERT = /* glsl */ `
varying float vFresnel;
varying vec3 vLocal;
void main() {
  vLocal = position;
  vec3 n = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 v = normalize(-mv.xyz);
  vFresnel = pow(max(1.0 - abs(dot(n, v)), 0.0001), 2.8);
  gl_Position = projectionMatrix * mv;
}
`;

const LIVING_AURA_FRAG = /* glsl */ `
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uCore;
uniform float uTime;
uniform float uBurn;
uniform float uIgnition;
uniform float uReduced;

varying float vFresnel;
varying vec3 vLocal;

${GLSL_NOISE_3D}

void main() {
  float tAnim = mix(uTime, 0.0, uReduced);
  vec3 p = vec3(vLocal.xy * 2.2, vLocal.z * 2.6 - tAnim * 3.8);
  float f = fbm3(p);
  float veinMask = smoothstep(0.36, 0.78, f);
  float pulseWave = 0.5 + 0.5 * sin(vLocal.z * 6.5 - tAnim * 9.5 + f * 3.0);

  float igFront = mix(-1.1, 1.25, 1.0 - uIgnition);
  float igCrest = exp(-pow((vLocal.z - igFront) * 4.2, 2.0)) * uIgnition * 0.65;

  vec3 col = mix(uPrimary, uSecondary, clamp(0.18 + 0.65 * (1.0 - f), 0.0, 1.0)) * (0.74 + 0.42 * pulseWave)
           + uCore * (igCrest + 0.24 * veinMask * pulseWave * (1.0 - uReduced));

  float alpha = vFresnel * (0.30 + 0.70 * veinMask) * uBurn * 0.40;
  gl_FragColor = vec4(max(col * alpha, vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}
`;

// ---- LIVING Layer 2: Unfurling Swim-Undulating Gossamer Pelagic Silk Fin-Veils ----
const LIVING_VEIL_VERT = /* glsl */ `
uniform float uTime;
uniform float uBurn;
uniform float uReduced;
uniform vec2 uBend;

varying vec2 vUv;      // x: -1..+1 span (left wing -> right wing), y: 0 (leading edge) -> 1 (trailing fringe)
varying float vCamDist;

void main() {
  vUv = uv;
  float zProg = uv.y;
  float absSpan = abs(uv.x);
  vec3 pos = position;

  // Smoothly unfurl aft during surge and retract on cooldown
  pos.z *= (0.18 + 0.82 * uBurn);

  float tAnim = mix(uTime, 0.0, uReduced);
  // Pelagic ribbon-fin undulation synchronized with manta wing flap & tail whip
  float wingWave = sin(zProg * 6.8 - tAnim * 9.0 + absSpan * 2.6) * (0.68 * zProg) * (0.45 + 0.55 * absSpan);
  float tailWhip = sin(zProg * 5.2 - tAnim * 8.2) * (0.52 * zProg * zProg) * (1.0 - 0.45 * absSpan);
  float silkRipple = sin(uv.x * 8.5 + zProg * 7.5 - tAnim * 10.5) * 0.16 * zProg;

  pos.y += (wingWave + silkRipple) * (1.0 - uReduced);
  pos.x += tailWhip * (1.0 - uReduced);

  // Bend gracefully opposite ship turns like underwater silk
  pos.xy += uBend * (zProg * zProg) * 4.8;

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vCamDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const LIVING_VEIL_FRAG = /* glsl */ `
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uCore;
uniform float uTime;
uniform float uBurn;
uniform float uIgnition;
uniform float uReduced;

varying vec2 vUv;
varying float vCamDist;

${GLSL_NOISE_2D}

void main() {
  float z = clamp(vUv.y, 0.0, 1.0);
  float absSpan = abs(vUv.x);
  float tAnim = mix(uTime, 0.0, uReduced);

  // Domain-warped 2D FBM pelagic ocean-silk currents streaming off wings & tail
  vec2 flowUv = vec2(vUv.x * 2.8, z * 2.6 - tAnim * 2.1);
  float w1 = fbm2(flowUv);
  float w2 = fbm2(flowUv * 1.9 + vec2(w1 * 1.05 - 0.52, -tAnim * 1.05));
  float silk = w1 * 0.55 + w2 * 0.45;

  // Transverse pulsing ctenophore / jellyfish bioluminescent wave crests
  // sweeping softly from wings to trailing tips (organic caustics, zero straight lines)
  float wavePhase = z * 11.5 - tAnim * 9.8 + w1 * 5.2 + absSpan * 2.6;
  float pulseCrest = pow(max(0.5 + 0.5 * sin(wavePhase), 0.0001), 3.4);
  float caustic = smoothstep(0.46, 0.84, w2) * (0.45 + 0.55 * pulseCrest);

  // Soft attachment along manta trailing edge & feathery FBM dissipation at tips
  float headAttach = smoothstep(0.0, 0.14, z);
  float spanFeather = 1.0 - smoothstep(0.76, 1.0, absSpan);
  float trailErode = smoothstep(0.0, 0.48, (1.0 - z) + (silk - 0.46) * 0.88);
  float tailFade = pow(max(1.0 - z, 0.0001), 1.10);
  float nearFade = smoothstep(1.8, 5.2, vCamDist);

  // Rich translucent pelagic palette: mood aqua/teal <-> deep neural violet
  float irid = clamp(0.18 + 0.64 * absSpan + (w2 - 0.5) * 0.58, 0.0, 1.0);
  vec3 baseCol = mix(uPrimary, uSecondary, irid);
  vec3 col = baseCol * (0.44 + 0.68 * silk)
           + mix(baseCol, uCore, 0.48) * (0.78 * caustic * (1.0 - 0.30 * z));

  float flash = 1.0 + 0.36 * uIgnition;
  float alpha = headAttach * spanFeather * trailErode * tailFade * nearFade * uBurn * flash * 0.46;
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(max(col * alpha, vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}
`;

// ---- LIVING Layer 3: Delicate Pinpoint Bioluminescent Plankton Motes ----
const BIO_SPORE_VERT = /* glsl */ `
attribute float aSize;
attribute float aLife;
attribute float aHue;
attribute float aPhase;

uniform float uPixelRatio;

varying float vLife;
varying float vHue;
varying float vPhase;
varying float vCamDist;

void main() {
  vLife = aLife;
  vHue = aHue;
  vPhase = aPhase;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vCamDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 1.0);
  float swell = sin(clamp(aLife, 0.0, 1.0) * 3.14159265);
  gl_PointSize = clamp(aSize * uPixelRatio * (340.0 / dist) * (0.45 + 0.55 * swell), 0.0, 8.5);
}
`;

const BIO_SPORE_FRAG = /* glsl */ `
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uCore;
uniform float uTime;

varying float vLife;
varying float vHue;
varying float vPhase;
varying float vCamDist;

void main() {
  if (vLife <= 0.005) discard;
  vec2 p = gl_PointCoord - 0.5;
  float r2 = dot(p, p);
  if (r2 > 0.25) discard;

  float core = exp(-r2 * 38.0);
  float halo = exp(-r2 * 10.0) * 0.34;
  float twinkle = 0.65 + 0.35 * sin(uTime * 7.8 + vPhase);
  float env = smoothstep(0.0, 0.22, vLife) * (1.0 - smoothstep(0.84, 1.0, vLife));
  float nearFade = smoothstep(5.0, 14.0, vCamDist);

  vec3 baseCol = mix(uPrimary, uSecondary, vHue);
  vec3 col = baseCol * (halo + 1.24 * core) + uCore * (0.52 * core);

  gl_FragColor = vec4(max(col * env * twinkle * nearFade, vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}
`;

// ============================================================================
// 4. GEOMETRY & ANCHOR HELPERS
// ============================================================================

function makeTaperLathe(power, bulge = 0, radialSegs = 18, lengthSegs = 16) {
  const profile = [];
  for (let i = 0; i <= lengthSegs; i++) {
    const z = i / lengthSegs;
    const r = Math.pow(Math.max(1 - z, 0), power) * (1 + bulge * Math.sin(z * Math.PI));
    profile.push(new THREE.Vector2(Math.max(r, 0.001), z));
  }
  const geo = new THREE.LatheGeometry(profile, radialSegs);
  geo.rotateX(Math.PI / 2); // base at z = 0 -> tip at z = +1 (aft)
  geo.userData.shared = true;
  return geo;
}

/** Gently flared vacuum-expansion bell lathe for Mech outer ionization sheath. */
function makeVacuumBellLathe(radialSegs = 18, lengthSegs = 14) {
  const profile = [];
  for (let i = 0; i <= lengthSegs; i++) {
    const z = i / lengthSegs;
    const flare = 0.42 + 0.65 * Math.pow(Math.sin(z * Math.PI * 0.72), 0.75);
    const r = flare * Math.pow(Math.max(1 - z * 0.75, 0.05), 0.7);
    profile.push(new THREE.Vector2(r, z));
  }
  const geo = new THREE.LatheGeometry(profile, radialSegs);
  geo.rotateX(Math.PI / 2);
  geo.userData.shared = true;
  return geo;
}

/**
 * Sculpted 3D gossamer pelagic fin-veil trailing behind the Living hull's
 * curved wings and whip tail. Normalized to restScale = 1 (scaled per ship
 * class at runtime). Consists of two subtly crossed curved silk sheets
 * (dorsal sweeping mantle + faint ventral keel veil) so it reads richly 3D
 * from chase, third-person, and steep banked angles.
 */
function makeLivingVeilGeo() {
  const spanSegs = 28;
  const lenSegs = 22;
  const vertsMantle = (spanSegs + 1) * (lenSegs + 1);
  // Sheet 0: Ventral-draping sweeping wing-to-wing pelagic mantle (curves gently
  //          downward & outward so chase cam never sees it collapsed edge-on)
  // Sheet 1: Dorsal arched jellyfish-crest veil billowing gently above the spine
  // Sheet 2: Vertical dorsal-ventral spinal ribbon-fin for 3D depth on steep rolls
  const dorsalSpanSegs = 18;
  const vertsDorsal = (dorsalSpanSegs + 1) * (lenSegs + 1);
  const keelSpanSegs = 12;
  const vertsKeel = (keelSpanSegs + 1) * (lenSegs + 1);
  const totalVerts = vertsMantle + vertsDorsal + vertsKeel;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = [];

  // Sheet 0: Manta trailing wing-edge -> draping 3-lobe pelagic silk mantle
  for (let iy = 0; iy <= lenSegs; iy++) {
    const zNorm = iy / lenSegs; // 0 leading attach -> 1 aft tip
    for (let ix = 0; ix <= spanSegs; ix++) {
      const s = (ix / spanSegs) * 2 - 1; // -1 left wingtip -> +1 right wingtip
      const absS = Math.abs(s);

      // Swept-back manta trailing edge (wingtips slightly forward, spine aft)
      const zStart = 0.28 + (1 - absS) * 1.12;
      // Graceful 3-lobe sea-angel / manta silk proportions (~14-17u aft at 320 u/s)
      const wingLobe = Math.exp(-Math.pow((absS - 0.72) / 0.28, 2)) * 9.8;
      const spineLobe = Math.exp(-Math.pow(absS / 0.36, 2)) * 12.6;
      const veilLen = 3.2 + wingLobe + spineLobe;

      // Subtle fluid billow outward then graceful inward taper toward feathered tips
      const widthCurve = 1.0 + 0.16 * Math.sin(zNorm * Math.PI * 0.8) - 0.24 * zNorm * (1 - 0.45 * absS);
      const x = s * 3.15 * widthCurve;
      // Draped pelagic arch: wingtips curl gently downward-outward like deep-sea silk
      // so the veil shows rich 3D volume even from straight chase (~9° elevation)
      const drape = -(0.45 + 1.35 * absS * absS) * Math.pow(zNorm, 1.15);
      const camber = 0.28 * (1 - absS * absS) * (1 - 0.55 * zNorm);
      const y = camber + drape;
      const z = zStart + zNorm * veilLen;

      const vi = iy * (spanSegs + 1) + ix;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = s;
      uvs[vi * 2 + 1] = zNorm;
    }
  }
  for (let iy = 0; iy < lenSegs; iy++) {
    for (let ix = 0; ix < spanSegs; ix++) {
      const a = iy * (spanSegs + 1) + ix;
      const b = a + 1;
      const c = (iy + 1) * (spanSegs + 1) + ix;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  // Sheet 1: Translucent dorsal arching crest-veil billowing gently above the wake
  const baseD = vertsMantle;
  for (let iy = 0; iy <= lenSegs; iy++) {
    const zNorm = iy / lenSegs;
    for (let ix = 0; ix <= dorsalSpanSegs; ix++) {
      const s = (ix / dorsalSpanSegs) * 2 - 1;
      const absS = Math.abs(s);
      const zStart = 0.65 + (1 - absS) * 0.85;
      const veilLen = 7.2 + 5.8 * (1 - absS * absS);
      const x = s * 2.35 * (0.85 + 0.25 * Math.sin(zNorm * Math.PI * 0.75)) * (1 - 0.28 * zNorm);
      const y = 0.22 + (1.45 * (1 - 0.45 * absS * absS)) * Math.sin(zNorm * Math.PI * 0.78) - 0.25 * zNorm;
      const z = zStart + zNorm * veilLen;

      const vi = baseD + iy * (dorsalSpanSegs + 1) + ix;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = s;
      uvs[vi * 2 + 1] = zNorm;
    }
  }
  for (let iy = 0; iy < lenSegs; iy++) {
    for (let ix = 0; ix < dorsalSpanSegs; ix++) {
      const a = baseD + iy * (dorsalSpanSegs + 1) + ix;
      const b = a + 1;
      const c = baseD + (iy + 1) * (dorsalSpanSegs + 1) + ix;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  // Sheet 2: Vertical dorsal-ventral spinal ribbon-fin for 3D silhouette on steep banks
  const baseV = vertsMantle + vertsDorsal;
  for (let iy = 0; iy <= lenSegs; iy++) {
    const zNorm = iy / lenSegs;
    for (let ix = 0; ix <= keelSpanSegs; ix++) {
      const s = (ix / keelSpanSegs) * 2 - 1; // -1 ventral -> +1 dorsal
      const absS = Math.abs(s);
      const zStart = 1.25 + (1 - absS) * 0.45;
      const veilLen = 9.0 + 5.2 * (1 - absS * absS);
      const y = s * 1.55 * (0.42 + 0.72 * Math.sin(zNorm * Math.PI * 0.85)) * (1 - 0.22 * zNorm);
      const z = zStart + zNorm * veilLen;

      const vi = baseV + iy * (keelSpanSegs + 1) + ix;
      positions[vi * 3] = 0;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = s;
      uvs[vi * 2 + 1] = zNorm;
    }
  }
  for (let iy = 0; iy < lenSegs; iy++) {
    for (let ix = 0; ix < keelSpanSegs; ix++) {
      const a = baseV + iy * (keelSpanSegs + 1) + ix;
      const b = a + 1;
      const c = baseV + (iy + 1) * (keelSpanSegs + 1) + ix;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.userData.shared = true;
  return geo;
}

/** Use the live cruise flares so the afterburner follows articulated drives. */
function resolveMechNozzles(rig, root, restScale, forward, nozzles, result) {
  const th = rig?.plated?.userData?.thruster;
  const primary = nozzles[0];
  primary.rotation.copy(_q0);
  primary.ratio = 1;
  if (th && th.core && th.bead) {
    const count = th.drives ? th.bead.count : 1;
    if (th.drives) {
      let firstScale;
      for (let i = 0; i < count; i++) {
        const nozzle = nozzles[i];
        th.bead.getMatrixAt(i, _m0);
        _m0.premultiply(th.bead.matrixWorld).decompose(nozzle.position, nozzle.rotation, _vScale);
        if (!i) firstScale = _vScale.x;
        nozzle.ratio = _vScale.x / firstScale;
      }
    } else th.core.getWorldPosition(primary.position);
    const wrapScale = rig.hull?.scale?.x || 1;
    result.width = Math.max(th.plumeWidth * wrapScale, 0.34 * restScale);
    result.radius = Math.max((th.hullRadius || 2.2) * wrapScale, 2.2 * restScale);
    result.count = count;
    return;
  }
  primary.position.copy(root.position).addScaledVector(forward, -2.1 * restScale);
  result.width = 0.44 * restScale;
  result.radius = 2.6 * restScale;
  result.count = 1;
}

/** Resolve live world-space left wingtip, right wingtip, and tail for a Living hull. */
function resolveLivingAnchors(rig, root, restScale, forward, right, up, t, outLeft, outRight, outTail) {
  if (rig && rig.arr && Number.isInteger(rig.tipLeftIdx) && rig.hull) {
    const arr = rig.arr;
    const mat = rig.hull.matrixWorld;
    const li = rig.tipLeftIdx * 3;
    _localPos.set(arr[li], arr[li + 1], arr[li + 2]).applyMatrix4(mat);
    outLeft.copy(_localPos);

    const ri = rig.tipRightIdx * 3;
    _localPos.set(arr[ri], arr[ri + 1], arr[ri + 2]).applyMatrix4(mat);
    outRight.copy(_localPos);

    const ti = rig.tailIdx * 3;
    _localPos.set(arr[ti], arr[ti + 1], arr[ti + 2]).applyMatrix4(mat);
    outTail.copy(_localPos);
    return;
  }

  const flap = Math.sin(t * 7.5) * 0.25 * restScale;
  const wag = Math.sin(t * 7.5 - 1.2) * 0.22 * restScale;
  outLeft.copy(root.position)
    .addScaledVector(right, -2.0 * restScale)
    .addScaledVector(up, flap)
    .addScaledVector(forward, -0.35 * restScale);
  outRight.copy(root.position)
    .addScaledVector(right, 2.0 * restScale)
    .addScaledVector(up, flap)
    .addScaledVector(forward, -0.35 * restScale);
  outTail.copy(root.position)
    .addScaledVector(right, wag)
    .addScaledVector(forward, -2.2 * restScale);
}

/** Resolve Living hull bioluminescent palette from live mood / faction. */
function resolveLivingPalette(faction, moodColor, moodKey, outPrimary, outSecondary, outCore) {
  if (faction === 'unknowables') {
    const st = styleFor('unknowables');
    outPrimary.setHex(st.accent);
    outSecondary.setHex(st.glow);
    outCore.setHex(st.beacon);
    return;
  }
  if (faction === 'beautiful') {
    const st = styleFor('beautiful');
    outPrimary.setHex(st.glow);
    outSecondary.setHex(st.trim);
    outCore.setHex(st.beacon);
    return;
  }
  if (moodColor) {
    outPrimary.copy(moodColor);
  } else {
    outPrimary.setHex(0x4fe0c8);
  }
  if (moodKey === 'feral') {
    outSecondary.setHex(0xff4a8a);
    outCore.setHex(0xffd6e6);
  } else if (moodKey === 'pained') {
    outSecondary.setHex(0x6e60a8);
    outCore.setHex(0xd4ceee);
  } else {
    outSecondary.setHex(0x9b5de5); // deep bioluminescent vein violet
    outCore.setHex(0xc8fff2); // cool pelagic seafoam
  }
}

// ============================================================================
// 5. MAIN FACTORY
// ============================================================================

export function createAfterburnerFx(scene) {
  // Allocate the 5 structural scene groups up front (matching the exact 5 UUID
  // draws of the replaced initShip trailPoints so seeded boot RNG stays
  // byte-identical); every pooled geometry, material, texture, and mesh below
  // runs inside withoutGlobalRandom so total boot RNG parity is preserved.
  const fxRoot = new THREE.Group();
  fxRoot.name = 'player-afterburner-fx';
  fxRoot.userData.shared = true;
  scene.add(fxRoot);

  const mechGroup = new THREE.Group();
  mechGroup.name = 'mech-afterburner-group';
  mechGroup.userData.shared = true;
  fxRoot.add(mechGroup);

  const livingGroup = new THREE.Group();
  livingGroup.name = 'living-afterburner-group';
  livingGroup.userData.shared = true;
  fxRoot.add(livingGroup);

  const mechJetRig = new THREE.Group();
  mechJetRig.name = 'mech-afterburner-jet';
  mechJetRig.visible = false;

  const livingAuraRig = new THREE.Group();
  livingAuraRig.name = 'living-surge-aura';
  livingAuraRig.visible = false;

  return withoutGlobalRandom(() => {
    const throatTex = makeSoftThroatTex();
    const pixelRatio = getPixelRatio();
    const bendVec = new THREE.Vector2(0, 0);

    // ------------------------------------------------------------------------
    // MECH ASSETS (3-Layer Turn-Bending FBM Plasma Jet + Fine Micro-Sparks)
    // ------------------------------------------------------------------------
    const mechCoreGeo = makeTaperLathe(0.68, 0.0, 16, 16);
    const mechPlumeGeo = makeTaperLathe(0.46, 0.26, 18, 16);
    const mechBellGeo = makeVacuumBellLathe(18, 14);

    const mechCoreMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_AB_MECH_CORE',
      vertexShader: MECH_CORE_VERT,
      fragmentShader: MECH_CORE_FRAG,
      uniforms: {
        uBeacon: { value: new THREE.Color(0xffdca0) },
        uGlow: { value: new THREE.Color(0xffb454) },
        uBend: { value: bendVec },
        uTime: { value: 0 },
        uBurn: { value: 0 },
        uIgnition: { value: 0 },
        uReduced: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mechCoreMat.userData.shared = true;

    const mechPlumeMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_AB_MECH_PLUME',
      vertexShader: MECH_PLUME_VERT,
      fragmentShader: MECH_PLUME_FRAG,
      uniforms: {
        uBeacon: { value: new THREE.Color(0xffdca0) },
        uGlow: { value: new THREE.Color(0xffb454) },
        uAccent: { value: new THREE.Color(0x9a4436) },
        uBend: { value: bendVec },
        uTime: { value: 0 },
        uBurn: { value: 0 },
        uIgnition: { value: 0 },
        uReduced: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mechPlumeMat.userData.shared = true;

    const mechBellMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_AB_MECH_BELL',
      vertexShader: MECH_BELL_VERT,
      fragmentShader: MECH_BELL_FRAG,
      uniforms: {
        uGlow: { value: new THREE.Color(0xffb454) },
        uAccent: { value: new THREE.Color(0x9a4436) },
        uBend: { value: bendVec },
        uTime: { value: 0 },
        uBurn: { value: 0 },
        uReduced: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mechBellMat.userData.shared = true;

    const mechCoreMesh = new THREE.InstancedMesh(mechCoreGeo, mechCoreMat, MAX_MECH_DRIVES);
    mechCoreMesh.name = 'mech-mach-core';
    mechCoreMesh.frustumCulled = false;
    mechCoreMesh.renderOrder = 3;

    const mechPlumeMesh = new THREE.InstancedMesh(mechPlumeGeo, mechPlumeMat, MAX_MECH_DRIVES);
    mechPlumeMesh.name = 'mech-fbm-plume';
    mechPlumeMesh.frustumCulled = false;
    mechPlumeMesh.renderOrder = 2;

    const mechBellMesh = new THREE.InstancedMesh(mechBellGeo, mechBellMat, MAX_MECH_DRIVES);
    mechBellMesh.name = 'mech-vacuum-bell';
    mechBellMesh.frustumCulled = false;
    mechBellMesh.renderOrder = 1;

    const mechThroatMat = new THREE.SpriteMaterial({
      map: throatTex,
      color: new THREE.Color(0xffdca0),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    mechThroatMat.userData.shared = true;
    const driveSize = { width: 0, radius: 0, count: 0 };
    const nozzles = Array.from({ length: MAX_MECH_DRIVES }, () => {
      const throat = new THREE.Sprite(mechThroatMat);
      throat.name = 'mech-nozzle-throat';
      throat.renderOrder = 4;
      mechJetRig.add(throat);
      return { throat, position: new THREE.Vector3(), rotation: new THREE.Quaternion(), ratio: 1 };
    });

    function poseJets(mesh, count, radius, length) {
      mesh.count = count;
      for (let i = 0; i < count; i++) {
        const { throat, rotation, ratio } = nozzles[i];
        _vScale.set(radius, radius, Math.max(0.01, length)).multiplyScalar(ratio);
        mesh.setMatrixAt(i, _m0.compose(throat.position, rotation, _vScale));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    const mechEngineLight = new THREE.PointLight(0xffb454, 0, 26);
    mechEngineLight.name = 'mech-afterburner-light';
    mechEngineLight.position.set(0, 0, 1.0);

    mechJetRig.add(mechBellMesh, mechPlumeMesh, mechCoreMesh, mechEngineLight);
    mechGroup.add(mechJetRig);

    // Mech fine velocity-aligned 3D micro-spark needles (short kinetic glints)
    const sparkGeo = new THREE.CylinderGeometry(0.012, 0.032, 1.0, 4, 1, true);
    sparkGeo.rotateX(Math.PI / 2);
    sparkGeo.userData.shared = true;
    const sparkAlphas = new Float32Array(MECH_SPARK_COUNT);
    const sparkAlphaAttr = new THREE.InstancedBufferAttribute(sparkAlphas, 1);
    sparkAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    sparkGeo.setAttribute('aAlpha', sparkAlphaAttr);

    const sparkMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_AB_MECH_SPARKS',
      vertexShader: MECH_SPARK_VERT,
      fragmentShader: MECH_SPARK_FRAG,
      uniforms: {
        uBeacon: { value: new THREE.Color(0xffdca0) },
        uGlow: { value: new THREE.Color(0xffb454) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    sparkMat.userData.shared = true;
    const mechSparks = new THREE.InstancedMesh(sparkGeo, sparkMat, MECH_SPARK_COUNT);
    mechSparks.name = 'mech-exhaust-sparks';
    mechSparks.visible = false;
    mechSparks.frustumCulled = false;
    mechSparks.renderOrder = 3;
    mechGroup.add(mechSparks);

    const sparkData = [];
    for (let i = 0; i < MECH_SPARK_COUNT; i++) {
      sparkData.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.22,
        len: 0.6,
        thick: 0.8,
      });
    }
    let sparkHead = 0;
    let liveMechSparks = 0;

    // ------------------------------------------------------------------------
    // LIVING ASSETS (Skin Current + Undulating Gossamer Silk Fin-Veils + Plankton)
    // ------------------------------------------------------------------------
    const livingAuraGeo = new THREE.SphereGeometry(1, 28, 18);
    livingAuraGeo.userData.shared = true;
    const livingAuraMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_AB_LIVING_AURA',
      vertexShader: LIVING_AURA_VERT,
      fragmentShader: LIVING_AURA_FRAG,
      uniforms: {
        uPrimary: { value: new THREE.Color(0x4fe0c8) },
        uSecondary: { value: new THREE.Color(0x9b5de5) },
        uCore: { value: new THREE.Color(0xc8fff2) },
        uTime: { value: 0 },
        uBurn: { value: 0 },
        uIgnition: { value: 0 },
        uReduced: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    livingAuraMat.userData.shared = true;

    const livingAuraMesh = new THREE.Mesh(livingAuraGeo, livingAuraMat);
    livingAuraMesh.name = 'living-skin-current';
    livingAuraMesh.frustumCulled = false;
    livingAuraMesh.renderOrder = 2;

    const livingVeilGeo = makeLivingVeilGeo();
    const livingVeilMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_AB_LIVING_VEIL',
      vertexShader: LIVING_VEIL_VERT,
      fragmentShader: LIVING_VEIL_FRAG,
      uniforms: {
        uPrimary: { value: new THREE.Color(0x4fe0c8) },
        uSecondary: { value: new THREE.Color(0x9b5de5) },
        uCore: { value: new THREE.Color(0xc8fff2) },
        uBend: { value: bendVec },
        uTime: { value: 0 },
        uBurn: { value: 0 },
        uIgnition: { value: 0 },
        uReduced: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    livingVeilMat.userData.shared = true;

    const livingVeilMesh = new THREE.Mesh(livingVeilGeo, livingVeilMat);
    livingVeilMesh.name = 'living-pelagic-veil';
    livingVeilMesh.frustumCulled = false;
    livingVeilMesh.renderOrder = 2;

    livingAuraRig.add(livingAuraMesh, livingVeilMesh);
    livingGroup.add(livingAuraRig);

    // Living delicate pinpoint twinkling bioluminescent plankton motes
    const sporePos = new Float32Array(BIO_SPORE_COUNT * 3);
    const sporeVel = new Float32Array(BIO_SPORE_COUNT * 3);
    const sporeSize = new Float32Array(BIO_SPORE_COUNT);
    const sporeLife = new Float32Array(BIO_SPORE_COUNT);
    const sporeMaxLife = new Float32Array(BIO_SPORE_COUNT);
    const sporeHue = new Float32Array(BIO_SPORE_COUNT);
    const sporePhase = new Float32Array(BIO_SPORE_COUNT);
    const sporeGeo = new THREE.BufferGeometry();
    sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePos, 3));
    sporeGeo.setAttribute('aSize', new THREE.BufferAttribute(sporeSize, 1));
    sporeGeo.setAttribute('aLife', new THREE.BufferAttribute(sporeLife, 1));
    sporeGeo.setAttribute('aHue', new THREE.BufferAttribute(sporeHue, 1));
    sporeGeo.setAttribute('aPhase', new THREE.BufferAttribute(sporePhase, 1));
    sporeGeo.userData.shared = true;

    const sporeMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_AB_LIVING_SPORES',
      vertexShader: BIO_SPORE_VERT,
      fragmentShader: BIO_SPORE_FRAG,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uPrimary: { value: new THREE.Color(0x4fe0c8) },
        uSecondary: { value: new THREE.Color(0x9b5de5) },
        uCore: { value: new THREE.Color(0xc8fff2) },
        uTime: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    sporeMat.userData.shared = true;
    const bioSpores = new THREE.Points(sporeGeo, sporeMat);
    bioSpores.name = 'living-bio-spores';
    bioSpores.visible = false;
    bioSpores.frustumCulled = false;
    bioSpores.renderOrder = 3;
    livingGroup.add(bioSpores);
    let sporeHead = 0;
    let liveBioSpores = 0;

    // ------------------------------------------------------------------------
    // RUNTIME STATE
    // ------------------------------------------------------------------------
    let burnLevel = 0;
    let wasBurning = false;
    let ignitionAge = 10;
    let activeStyle = 'living';
    let lastRigRef = null;
    let hasPrevFwd = false;

    // ------------------------------------------------------------------------
    // SPAWN HELPERS (zero allocation)
    // ------------------------------------------------------------------------
    function emitMechSpark(origin, forward, right, up, nozzleW, exhaustSpeed, scale, backOffset = 0) {
      const s = sparkData[sparkHead];
      sparkHead = (sparkHead + 1) % MECH_SPARK_COUNT;
      const a = fxRand() * Math.PI * 2;
      const r = Math.sqrt(fxRand()) * nozzleW * 0.48;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const aft = nozzleW * (0.4 + fxRand() * 0.8) + backOffset;

      s.pos.set(
        origin.x - forward.x * aft + (right.x * ca + up.x * sa) * r,
        origin.y - forward.y * aft + (right.y * ca + up.y * sa) * r,
        origin.z - forward.z * aft + (right.z * ca + up.z * sa) * r,
      );
      const spd = exhaustSpeed * (0.85 + fxRand() * 0.70);
      const spread = nozzleW * (2.2 + fxRand() * 3.8);
      s.vel.set(
        -forward.x * spd + (right.x * ca + up.x * sa) * spread,
        -forward.y * spd + (right.y * ca + up.y * sa) * spread,
        -forward.z * spd + (right.z * ca + up.z * sa) * spread,
      );
      s.maxLife = 0.16 + fxRand() * 0.15;
      s.life = 1.0;
      s.len = (0.55 + fxRand() * 0.75) * Math.sqrt(scale);
      s.thick = (0.72 + fxRand() * 0.65) * Math.sqrt(scale);
    }

    function pickLivingOrigin(wingL, wingR, tail, outPos) {
      const roll = fxRand();
      if (roll < 0.38) {
        const u = 0.20 + fxRand() * 0.80;
        outPos.lerpVectors(tail, wingL, u);
        return 0.42 + 0.48 * u;
      }
      if (roll < 0.76) {
        const u = 0.20 + fxRand() * 0.80;
        outPos.lerpVectors(tail, wingR, u);
        return 0.42 + 0.48 * u;
      }
      outPos.copy(tail);
      return 0.12 + fxRand() * 0.25;
    }

    function emitBioSpore(origin, forward, right, up, scale, driftSpeed, hueBias, backOffset = 0) {
      const i = sporeHead;
      sporeHead = (sporeHead + 1) % BIO_SPORE_COUNT;
      const i3 = i * 3;
      const a = fxRand() * Math.PI * 2;
      const r = fxRand() * 0.55 * scale;
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      sporePos[i3] = origin.x - forward.x * backOffset + (right.x * ca + up.x * sa) * r;
      sporePos[i3 + 1] = origin.y - forward.y * backOffset + (right.y * ca + up.y * sa) * r;
      sporePos[i3 + 2] = origin.z - forward.z * backOffset + (right.z * ca + up.z * sa) * r;

      const outKick = (1.2 + fxRand() * 2.8) * Math.sqrt(scale);
      sporeVel[i3] = -forward.x * driftSpeed + (right.x * ca + up.x * sa) * outKick;
      sporeVel[i3 + 1] = -forward.y * driftSpeed + (right.y * ca + up.y * sa) * outKick;
      sporeVel[i3 + 2] = -forward.z * driftSpeed + (right.z * ca + up.z * sa) * outKick;

      sporeMaxLife[i] = 0.46 + fxRand() * 0.36;
      sporeLife[i] = 1.0;
      sporeSize[i] = (0.34 + fxRand() * 0.42) * Math.sqrt(scale);
      sporeHue[i] = clamp(hueBias + (fxRand() - 0.5) * 0.28, 0, 1);
      sporePhase[i] = fxRand() * Math.PI * 2;
    }

    // ------------------------------------------------------------------------
    // RESET
    // ------------------------------------------------------------------------
    function reset() {
      burnLevel = 0;
      wasBurning = false;
      ignitionAge = 10;
      hasPrevFwd = false;
      bendVec.set(0, 0);
      liveMechSparks = 0;
      liveBioSpores = 0;

      mechJetRig.visible = false;
      mechEngineLight.intensity = 0;
      for (let i = 0; i < MECH_SPARK_COUNT; i++) {
        sparkData[i].life = 0;
        sparkAlphas[i] = 0;
      }
      sparkAlphaAttr.needsUpdate = true;
      mechSparks.visible = false;

      livingAuraRig.visible = false;
      sporeLife.fill(0);
      sporeGeo.attributes.aLife.needsUpdate = true;
      bioSpores.visible = false;
    }

    // ------------------------------------------------------------------------
    // PER-FRAME UPDATE (zero allocations)
    // ------------------------------------------------------------------------
    function update(opts) {
      const {
        dt,
        elapsed,
        rig,
        root,
        camMode,
        faction,
        moodKey,
        moodColor,
        burnerActive,
        speed,
        restScale,
        docked,
        jumping,
        dead,
        reducedMotion,
      } = opts;

      if (rig !== lastRigRef) {
        lastRigRef = rig;
        reset();
      }
      if (dead || docked || jumping || !root) {
        if (burnLevel > 0 || wasBurning || liveMechSparks > 0 || liveBioSpores > 0) {
          reset();
        }
        return 0;
      }

      const style = rig && rig.kind === 'built' ? 'mech' : 'living';
      if (style !== activeStyle) {
        activeStyle = style;
        reset();
      }

      const scale = Number.isFinite(restScale) && restScale > 0 ? restScale : 1;
      const isFirst = camMode === 'first';
      const burning = burnerActive === true;

      const targetBurn = burning ? 1 : 0;
      const rate = burning ? BURN_ATTACK_RATE : BURN_DECAY_RATE;
      burnLevel += (targetBurn - burnLevel) * (1 - Math.exp(-rate * dt));
      if (Math.abs(targetBurn - burnLevel) < 1e-3) burnLevel = targetBurn;

      const justIgnited = burning && !wasBurning;
      wasBurning = burning;
      if (justIgnited) {
        ignitionAge = 0;
      } else {
        ignitionAge = Math.min(ignitionAge + dt, 10);
      }
      const ignitionFlash = reducedMotion
        ? 0
        : Math.max(0, 1 - ignitionAge / 0.28) * Math.max(0, 1 - ignitionAge / 0.28);

      root.updateMatrixWorld(true);
      const bodyNode = rig?.flesh || root;
      bodyNode.getWorldQuaternion(_q0);
      bodyNode.getWorldPosition(_bodyWorld);
      _fwd.set(0, 0, -1).applyQuaternion(_q0).normalize();
      _right.set(1, 0, 0).applyQuaternion(_q0).normalize();
      _up.set(0, 1, 0).applyQuaternion(_q0).normalize();

      // Compute smooth turn-inertia bend vector (opposite ship yaw/pitch rate)
      if (!reducedMotion && hasPrevFwd && dt > 1e-4) {
        _deltaFwd.copy(_fwd).sub(_prevFwd).multiplyScalar(1 / dt);
        const targetBx = clamp(-_deltaFwd.dot(_right) * 0.42, -0.55, 0.55);
        const targetBy = clamp(-_deltaFwd.dot(_up) * 0.42, -0.55, 0.55);
        const bk = 1 - Math.exp(-BEND_LERP_RATE * dt);
        bendVec.x += (targetBx - bendVec.x) * bk;
        bendVec.y += (targetBy - bendVec.y) * bk;
      } else {
        bendVec.set(0, 0);
      }
      _prevFwd.copy(_fwd);
      hasPrevFwd = true;

      const reducedFloat = reducedMotion ? 1.0 : 0.0;

      // ======================================================================
      // STYLE A: MECH AFTERBURNER (3-Layer Turn-Bending FBM Plasma Flame +
      //          Vacuum-Expansion Ion Bell + Fine Velocity Micro-Sparks)
      // ======================================================================
      if (style === 'mech') {
        const st = styleFor(faction);
        _c0.setHex(st.beacon);
        _c1.setHex(st.glow);
        _c2.setHex(st.accent);

        if (burning || burnLevel > 0.01) resolveMechNozzles(rig, root, scale, _fwd, nozzles, driveSize);
        const { width: nozzleW, radius: hullR, count } = driveSize;

        // 1. Nozzle-anchored 3-layer volumetric FBM plasma jet + stern armor light
        if (burnLevel > 0.01 && !isFirst) {
          mechJetRig.visible = true;
          mechJetRig.position.copy(nozzles[0].position);
          const throatScale = nozzleW * (2.1 + 1.6 * ignitionFlash) * burnLevel;
          mechEngineLight.position.set(0, 0, 0);
          for (let i = 0; i < nozzles.length; i++) {
            const { throat, position, ratio } = nozzles[i];
            throat.visible = i < count;
            if (!throat.visible) continue;
            throat.position.subVectors(position, mechJetRig.position);
            throat.scale.set(throatScale * ratio, throatScale * ratio, 1);
            mechEngineLight.position.add(throat.position);
          }

          const flicker = reducedMotion
            ? 1
            : 1 + 0.05 * Math.sin(elapsed * 49.0) * Math.sin(elapsed * 29.3);
          const jetLen = Math.min(hullR * (4.25 + 0.85 * ignitionFlash), 28) * burnLevel * flicker;
          const coreRad = nozzleW * (0.78 + 0.16 * ignitionFlash) * (0.76 + 0.24 * burnLevel);
          const plumeRad = nozzleW * (1.48 + 0.32 * ignitionFlash) * (0.74 + 0.26 * burnLevel);
          const bellRad = nozzleW * (2.65 + 0.42 * ignitionFlash) * (0.72 + 0.28 * burnLevel);

          poseJets(mechCoreMesh, count, coreRad, jetLen * 0.82);
          poseJets(mechPlumeMesh, count, plumeRad, jetLen * 1.18);
          poseJets(mechBellMesh, count, bellRad, jetLen * 1.42);

          mechCoreMat.uniforms.uBeacon.value.copy(_c0);
          mechCoreMat.uniforms.uGlow.value.copy(_c1);
          mechCoreMat.uniforms.uTime.value = elapsed;
          mechCoreMat.uniforms.uBurn.value = burnLevel;
          mechCoreMat.uniforms.uIgnition.value = ignitionFlash;
          mechCoreMat.uniforms.uReduced.value = reducedFloat;

          mechPlumeMat.uniforms.uBeacon.value.copy(_c0);
          mechPlumeMat.uniforms.uGlow.value.copy(_c1);
          mechPlumeMat.uniforms.uAccent.value.copy(_c2);
          mechPlumeMat.uniforms.uTime.value = elapsed;
          mechPlumeMat.uniforms.uBurn.value = burnLevel;
          mechPlumeMat.uniforms.uIgnition.value = ignitionFlash;
          mechPlumeMat.uniforms.uReduced.value = reducedFloat;

          mechBellMat.uniforms.uGlow.value.copy(_c1);
          mechBellMat.uniforms.uAccent.value.copy(_c2);
          mechBellMat.uniforms.uTime.value = elapsed;
          mechBellMat.uniforms.uBurn.value = burnLevel;
          mechBellMat.uniforms.uReduced.value = reducedFloat;

          mechThroatMat.color.copy(_c0).lerp(_c1, 0.35);
          mechThroatMat.opacity = clamp((0.55 + 0.32 * ignitionFlash) * burnLevel, 0, 0.90);

          mechEngineLight.color.copy(_c1);
          mechEngineLight.position.divideScalar(count).addScaledVector(_fwd, -Math.max(0.65 * scale, nozzleW * 1.5));
          mechEngineLight.distance = 26 * scale;
          mechEngineLight.intensity = (20 + 16 * ignitionFlash) * burnLevel;
        } else {
          mechJetRig.visible = false;
          mechEngineLight.intensity = 0;
        }

        // 2. Fine velocity-aligned 3D micro-spark needles shooting out the exhaust
        sparkMat.uniforms.uBeacon.value.copy(_c0);
        sparkMat.uniforms.uGlow.value.copy(_c1);
        const frameDist = Math.min((speed || 0) * dt, 8 * scale);
        if (!reducedMotion && burning) {
          const emitN = justIgnited ? 16 : 4;
          const exhaustSpd = 46 + Math.min(speed || 0, 260) * 0.14;
          for (let n = 0; n < emitN; n++) {
            const nozzle = nozzles[sparkHead % count];
            _v0.set(0, 0, -1).applyQuaternion(nozzle.rotation);
            emitMechSpark(nozzle.position, _v0, _right, _up, nozzleW * nozzle.ratio, exhaustSpd, scale, frameDist * (n / emitN));
          }
        }
        let sparksAlive = 0;
        for (let i = 0; i < MECH_SPARK_COUNT; i++) {
          const s = sparkData[i];
          if (s.life <= 0) {
            sparkAlphas[i] = 0;
            continue;
          }
          s.life -= dt / (s.maxLife || 0.2);
          if (s.life <= 0 || reducedMotion) {
            s.life = 0;
            sparkAlphas[i] = 0;
            continue;
          }
          const drag = Math.exp(-2.2 * dt);
          s.vel.multiplyScalar(drag);
          s.pos.addScaledVector(s.vel, dt);
          _v0.copy(s.vel);
          const vLen = _v0.length();
          if (vLen > 1e-4) {
            _v0.multiplyScalar(1 / vLen);
            _qSpark.setFromUnitVectors(_zAxis, _v0);
          } else {
            _qSpark.copy(_q0);
          }
          _vScale.set(s.thick, s.thick, s.len * (0.45 + 0.55 * s.life));
          _m0.compose(s.pos, _qSpark, _vScale);
          mechSparks.setMatrixAt(i, _m0);
          sparkAlphas[i] = s.life;
          sparksAlive++;
        }
        liveMechSparks = sparksAlive;
        mechSparks.visible = sparksAlive > 0 && !reducedMotion && !isFirst;
        if (sparksAlive > 0 || !reducedMotion) {
          mechSparks.instanceMatrix.needsUpdate = true;
          sparkAlphaAttr.needsUpdate = true;
        }

        // Ensure Living visuals stay hidden on Mech hulls
        livingAuraRig.visible = false;
        bioSpores.visible = false;
      } else {
        // ====================================================================
        // STYLE B: LIVING BIOLUMINESCENT SURGE (Skin Currents + Unfurling
        //          Undulating Gossamer Pelagic Fin-Veils + Pinpoint Plankton)
        // ====================================================================
        resolveLivingPalette(faction, moodColor, moodKey, _c0, _c1, _c2);
        resolveLivingAnchors(rig, root, scale, _fwd, _right, _up, elapsed, _wingLeftWorld, _wingRightWorld, _tailWorld);

        // 1. Skin-hugging FBM current + unfurling undulating pelagic silk fin-veils
        if (burnLevel > 0.01 && !isFirst) {
          livingAuraRig.visible = true;
          livingAuraRig.position.copy(_bodyWorld);
          livingAuraRig.quaternion.copy(_q0);

          const breathPulse = reducedMotion ? 1 : (1 + 0.03 * Math.sin(elapsed * 10.0));
          const sx = (rig?.plated ? 2.45 : 3.35) * scale * breathPulse;
          const sy = (rig?.plated ? 0.98 : 0.62) * scale * breathPulse;
          const sz = (rig?.plated ? 2.65 : 2.25) * scale * (1 + 0.08 * burnLevel);
          livingAuraMesh.scale.set(sx, sy, sz);

          livingAuraMat.uniforms.uPrimary.value.copy(_c0);
          livingAuraMat.uniforms.uSecondary.value.copy(_c1);
          livingAuraMat.uniforms.uCore.value.copy(_c2);
          livingAuraMat.uniforms.uTime.value = elapsed;
          livingAuraMat.uniforms.uBurn.value = burnLevel;
          livingAuraMat.uniforms.uIgnition.value = ignitionFlash;
          livingAuraMat.uniforms.uReduced.value = reducedFloat;

          // Scale pelagic trailing silk veil to match the living ship's charter scale
          const veilScaleX = (rig?.plated ? 0.82 : 1.0) * scale;
          const veilScaleY = scale;
          const veilScaleZ = scale;
          livingVeilMesh.scale.set(veilScaleX, veilScaleY, veilScaleZ);

          livingVeilMat.uniforms.uPrimary.value.copy(_c0);
          livingVeilMat.uniforms.uSecondary.value.copy(_c1);
          livingVeilMat.uniforms.uCore.value.copy(_c2);
          livingVeilMat.uniforms.uTime.value = elapsed;
          livingVeilMat.uniforms.uBurn.value = burnLevel;
          livingVeilMat.uniforms.uIgnition.value = ignitionFlash;
          livingVeilMat.uniforms.uReduced.value = reducedFloat;
        } else {
          livingAuraRig.visible = false;
        }

        // 2. Delicate pinpoint twinkling bioluminescent plankton motes
        sporeMat.uniforms.uPrimary.value.copy(_c0);
        sporeMat.uniforms.uSecondary.value.copy(_c1);
        sporeMat.uniforms.uCore.value.copy(_c2);
        sporeMat.uniforms.uTime.value = elapsed;

        const bioFrameDist = Math.min((speed || 0) * dt, 10 * scale);
        let sporeTouched = false;
        if (!reducedMotion && burning) {
          const emitN = justIgnited ? 22 : 5;
          const driftSpd = 6 + Math.min(speed || 0, 220) * 0.03;
          for (let n = 0; n < emitN; n++) {
            const hueBias = pickLivingOrigin(_wingLeftWorld, _wingRightWorld, _tailWorld, _emitPos);
            emitBioSpore(_emitPos, _fwd, _right, _up, scale, driftSpd, hueBias, bioFrameDist * (n / emitN));
          }
          sporeTouched = true;
        }
        let sporesAlive = 0;
        for (let i = 0; i < BIO_SPORE_COUNT; i++) {
          if (sporeLife[i] <= 0) continue;
          const ml = sporeMaxLife[i] || 0.85;
          sporeLife[i] -= dt / ml;
          if (sporeLife[i] <= 0 || reducedMotion) {
            sporeLife[i] = 0;
            sporeTouched = true;
            continue;
          }
          const i3 = i * 3;
          const drag = Math.exp(-1.35 * dt);
          sporeVel[i3] *= drag;
          sporeVel[i3 + 1] *= drag;
          sporeVel[i3 + 2] *= drag;
          const ph = sporePhase[i];
          const swirl = 1.25 * dt;
          sporePos[i3] += sporeVel[i3] * dt + Math.sin(elapsed * 3.4 + ph) * swirl;
          sporePos[i3 + 1] += sporeVel[i3 + 1] * dt + Math.cos(elapsed * 2.9 + ph * 1.2) * swirl;
          sporePos[i3 + 2] += sporeVel[i3 + 2] * dt + Math.sin(elapsed * 2.5 - ph) * swirl;
          sporesAlive++;
          sporeTouched = true;
        }
        liveBioSpores = sporesAlive;
        bioSpores.visible = sporesAlive > 0 && !reducedMotion && !isFirst;
        if (sporeTouched) {
          sporeGeo.attributes.position.needsUpdate = true;
          sporeGeo.attributes.aSize.needsUpdate = true;
          sporeGeo.attributes.aLife.needsUpdate = true;
          sporeGeo.attributes.aHue.needsUpdate = true;
          sporeGeo.attributes.aPhase.needsUpdate = true;
        }

        // Ensure Mech visuals stay hidden on Living hulls
        mechJetRig.visible = false;
        mechEngineLight.intensity = 0;
        mechSparks.visible = false;
      }

      return burnLevel;
    }

    const api = {
      root: fxRoot,
      update,
      reset,
      getBurnLevel: () => burnLevel,
      getStyle: () => activeStyle,
      getState: () => ({
        style: activeStyle,
        burnLevel,
        mechJetVisible: mechJetRig.visible,
        mechBellVisible: mechJetRig.visible && mechBellMesh.visible,
        mechSparksVisible: mechSparks.visible,
        mechSparkCount: liveMechSparks,
        mechLightIntensity: mechEngineLight.intensity,
        mechCoreColor: mechCoreMat.uniforms.uGlow.value.getHex(),
        mechBeaconColor: mechCoreMat.uniforms.uBeacon.value.getHex(),
        livingAuraVisible: livingAuraRig.visible,
        livingVeilVisible: livingAuraRig.visible && livingVeilMesh.visible,
        livingSporesVisible: bioSpores.visible,
        livingSporeCount: liveBioSpores,
        livingPrimaryColor: livingAuraMat.uniforms.uPrimary.value.getHex(),
        livingSecondaryColor: livingAuraMat.uniforms.uSecondary.value.getHex(),
      }),
    };
    fxRoot.userData.afterburnerFx = api;
    return api;
  });
}
