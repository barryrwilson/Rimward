import * as THREE from 'three';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * 3D Curving Volumetric Warp Tunnel — true 3D hyperspace wormhole rendered in
 * an isolated Three.js scene/camera synced to the main viewport lens.
 *
 * Layers (all bending along the exact same live 3D S-curve spline):
 *   1. Outer 3D Wormhole Plasma Membrane (BackSide segmented cylinder, 3D FBM
 *      domain-warped nebula currents, dark cosmic rifts, faction hand-off).
 *   2. Inner 3D Counter-Rotating Energy Vortex (AdditiveBlending plasma silk
 *      ribbons + helical conduit seams for genuine 3D volumetric parallax).
 *   3. 14 real 3D Rushing Slipstream Rings (InstancedMesh torus hoops flying
 *      past the camera along the curved 3D spline with HDR bloom).
 *   4. 260 real 3D Relativistic Tachyon Star-Streaks (InstancedMesh tapered 3D
 *      needles whipping past in full 3D perspective).
 *   5. Blazing 3D Exit Aperture at the distant curved throat that grows brighter
 *      as the ship approaches emergence.
 *
 * Works identically under WebGL2 EffectComposer (with selective HDR bloom) and
 * direct-render fallback, with zero allocations per frame and zero global
 * Math.random draws.
 */

const TUNNEL_Z_NEAR = 28;
const TUNNEL_Z_FAR = -640;
const TUNNEL_LEN = TUNNEL_Z_NEAR - TUNNEL_Z_FAR; // 668
const OUTER_RADIUS = 36;
const INNER_RADIUS = 28.5;
const RING_COUNT = 14;
const STREAK_COUNT = 260;

// Shared GLSL spline offset — must match evalCurveOffset() below identically.
const GLSL_CURVE_FN = /* glsl */ `
  vec2 evalCurveOffset(float d, vec2 bend1, vec2 bend2) {
    float d2 = d * d;
    return bend1 * d2 * 165.0 + bend2 * sin(d * 3.14159265) * d * 68.0;
  }
`;

const GLSL_NOISE_FN = /* glsl */ `
  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);

    float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash13(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, u.x);
    float nx10 = mix(n010, n110, u.x);
    float nx01 = mix(n001, n101, u.x);
    float nx11 = mix(n011, n111, u.x);

    float nxy0 = mix(nx00, nx10, u.y);
    float nxy1 = mix(nx01, nx11, u.y);
    return mix(nxy0, nxy1, u.z);
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.04 + vec3(11.3, -7.9, 5.7);
      a *= 0.5;
    }
    return v;
  }

  vec3 enrichHue(vec3 c, float boost) {
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return max(mix(vec3(lum), c, boost), vec3(0.0));
  }
`;

const TUBE_VERT = /* glsl */ `
  uniform vec2 uBend1;
  uniform vec2 uBend2;
  uniform float uZFar;
  uniform float uPulse;
  uniform float uTravel;

  varying float vDepth;
  varying float vAngle;
  varying vec3 vLocalDir;

  ${GLSL_CURVE_FN}

  void main() {
    // Cylinder lies along Z in [uZFar .. zNear].
    float d = clamp(-position.z / max(-uZFar, 1.0), 0.0, 1.0);
    float ang = atan(position.y, position.x);

    // Subtle organic breathing along the bore as plasma surges past.
    float breath = 1.0 + uPulse * 0.038 * sin(d * 18.0 - uTravel * 7.0 + ang * 2.0);
    // Gentle pinch toward the far vanishing throat for dramatic funnel depth.
    float taper = mix(1.04, 0.66, pow(d, 1.35));

    vec2 xy = position.xy * breath * taper;
    vec2 curve = evalCurveOffset(d, uBend1, uBend2);

    vec3 displaced = vec3(xy + curve, position.z);
    vDepth = d;
    vAngle = ang;
    vLocalDir = normalize(vec3(position.xy, 0.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const OUTER_FRAG = /* glsl */ `
  precision highp float;

  uniform float uProgress;
  uniform float uTravel;
  uniform float uTime;
  uniform float uReducedMotion;
  uniform float uBand;
  uniform vec3 uOriginGlow;
  uniform vec3 uOriginAccent;
  uniform vec3 uOriginSun;
  uniform vec3 uDestGlow;
  uniform vec3 uDestAccent;
  uniform vec3 uDestSun;

  varying float vDepth;
  varying float vAngle;
  varying vec3 vLocalDir;

  ${GLSL_NOISE_FN}

  void main() {
    float p = clamp(uProgress, 0.0, 1.0);
    float d = clamp(vDepth, 0.0, 1.0);

    float handoff = smoothstep(0.24, 0.70, p);
    vec3 cGlow = enrichHue(mix(uOriginGlow, uDestGlow, handoff), 1.40);
    vec3 cAccent = enrichHue(mix(uOriginAccent, uDestAccent, handoff), 1.38);
    vec3 cSun = enrichHue(mix(uOriginSun, uDestSun, handoff), 1.15);

    // Entry/exit spatial envelope: sweeps from far throat -> camera on punch-in,
    // holds 100% opaque across the midpoint swap (p = 0.30..0.68), then peels
    // away smoothly from the throat outward during emergence.
    float entryFront = smoothstep(0.0, 0.30, p);
    float entryReveal = smoothstep(1.0 - entryFront * 1.28, 1.0 - entryFront * 1.28 + 0.32, d);
    float entryAlpha = max(entryReveal * smoothstep(0.0, 0.14, p), smoothstep(0.18, 0.30, p));

    float exitProg = smoothstep(0.66, 0.96, p);
    float exitKeep = 1.0 - smoothstep(0.0, 0.38, d - (1.0 - exitProg * 1.32));
    float exitAlpha = clamp(exitKeep * (1.0 - smoothstep(0.84, 0.97, p)), 0.0, 1.0);

    float wallAlpha = p < 0.50 ? entryAlpha : exitAlpha;
    if (p >= 0.30 && p <= 0.66) wallAlpha = 1.0;

    if (uReducedMotion > 0.5) {
      // Serene, non-moving deep-space nebula corridor for reduced-motion comfort.
      float rmAlpha = p < 0.32
        ? smoothstep(0.0, 0.32, p)
        : (p > 0.68 ? 1.0 - smoothstep(0.68, 1.0, p) : 1.0);
      vec3 cyl = vec3(cos(vAngle) * 1.4, sin(vAngle) * 1.4, d * 3.2 + 0.5);
      float n = fbm3(cyl);
      vec3 base = mix(vec3(0.008, 0.013, 0.026), cAccent * 0.18, smoothstep(0.1, 0.9, d));
      vec3 col = base + cGlow * (0.28 * n * smoothstep(0.05, 0.85, d)) + cSun * (0.35 * pow(d, 3.0));
      gl_FragColor = vec4(col, rmAlpha);
      return;
    }

    if (wallAlpha <= 0.002) discard;

    // Helical twist flowing toward the viewer along the 3D cylinder.
    float twist = d * 2.8 - uTravel * 0.32;
    float sAng = vAngle + twist;
    vec3 p1 = vec3(cos(sAng) * 1.65, sin(sAng) * 1.65, d * 6.8 - uTravel * 2.05);
    float n1 = fbm3(p1);

    vec3 p2 = vec3(
      cos(sAng + n1 * 1.95) * 2.35,
      sin(sAng + n1 * 1.95) * 2.35,
      d * 9.6 - uTravel * 3.10 + n1 * 1.15
    );
    float n2 = fbm3(p2);

    // Sculpt rich dark cosmic rifts between glowing volumetric plasma clouds.
    float rimDark = mix(1.0, 0.78, clamp(uBand / 4.0, 0.0, 1.0));
    float cloud = smoothstep(0.42, 0.86, n2);
    float ridge = pow(clamp(1.0 - abs(n2 * 2.0 - 1.0), 0.0, 1.0), 5.8);
    float fineStrands = pow(clamp(1.0 - abs(n1 * 2.0 - 1.0), 0.0, 1.0), 4.6) * smoothstep(0.22, 0.78, n2);

    vec3 abyss = mix(vec3(0.004, 0.007, 0.018), cAccent * 0.055, smoothstep(0.08, 0.92, d)) * rimDark;
    vec3 plasma = mix(cAccent * 0.48, cGlow * 0.72, cloud);
    plasma = mix(plasma, cSun * 0.88 + cGlow * 0.35, ridge * 0.45);

    // Rich deep-space contrast: valleys stay velvety dark while veins glow selectively.
    vec3 col = abyss
      + plasma * (cloud * 0.42 + ridge * 0.70 + fineStrands * 0.28) * rimDark;

    // Subtle 8-rib architectural warp-field striations receding into the throat.
    float ribs = pow(abs(cos(vAngle * 4.0 + d * 1.8 - uTravel * 0.18)), 40.0);
    float ribPulse = 0.5 + 0.5 * sin(d * 24.0 - uTravel * 8.5);
    col += mix(cGlow, cSun, 0.28) * ribs * ribPulse * 0.36 * smoothstep(0.04, 0.35, d);

    // Focused atmospheric glow toward the distant curved exit aperture (never whiteouts).
    float throatGlow = pow(d, 3.2);
    float emergenceSurge = smoothstep(0.50, 0.76, p) * (1.0 - smoothstep(0.78, 0.96, p));
    col += mix(cGlow * 0.65, cSun * 0.92 + vec3(0.08), 0.48) * throatGlow * (0.30 + emergenceSurge * 0.42);

    // Subtle depth darkening right around the camera perimeter to frame the tunnel.
    float nearVignette = smoothstep(0.0, 0.14, d);
    col *= mix(0.62, 1.0, nearVignette);

    gl_FragColor = vec4(max(col, vec3(0.0)), wallAlpha);
  }
`;

const INNER_FRAG = /* glsl */ `
  precision highp float;

  uniform float uProgress;
  uniform float uTravel;
  uniform float uReducedMotion;
  uniform vec3 uOriginGlow;
  uniform vec3 uOriginAccent;
  uniform vec3 uOriginSun;
  uniform vec3 uDestGlow;
  uniform vec3 uDestAccent;
  uniform vec3 uDestSun;

  varying float vDepth;
  varying float vAngle;

  ${GLSL_NOISE_FN}

  void main() {
    if (uReducedMotion > 0.5) discard;

    float p = clamp(uProgress, 0.0, 1.0);
    float d = clamp(vDepth, 0.0, 1.0);
    float env = smoothstep(0.06, 0.28, p) * (1.0 - smoothstep(0.68, 0.94, p));
    if (env <= 0.002) discard;

    float handoff = smoothstep(0.26, 0.68, p);
    vec3 cGlow = enrichHue(mix(uOriginGlow, uDestGlow, handoff), 1.45);
    vec3 cSun = enrichHue(mix(uOriginSun, uDestSun, handoff), 1.20);

    // Counter-rotating helical energy streams for rich 3D parallax against the outer wall.
    float sAng = vAngle - d * 3.6 + uTravel * 0.45;
    vec3 p1 = vec3(cos(sAng) * 2.2, sin(sAng) * 2.2, d * 11.5 - uTravel * 4.4);
    float n = fbm3(p1);
    float filament = pow(clamp(1.0 - abs(n * 2.0 - 1.0), 0.0, 1.0), 7.5);
    float helix = pow(abs(sin(vAngle * 3.0 - d * 9.0 + uTravel * 3.2)), 14.0);

    float depthFade = smoothstep(0.04, 0.24, d) * (1.0 - smoothstep(0.84, 1.0, d));
    vec3 col = mix(cGlow * 0.92, cSun * 1.08, filament * 0.55)
      * (filament * 0.52 + helix * 0.18 * smoothstep(0.40, 0.82, n))
      * depthFade * env;

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  }
`;

const PORTAL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PORTAL_FRAG = /* glsl */ `
  precision highp float;

  uniform float uProgress;
  uniform float uTime;
  uniform float uReducedMotion;
  uniform vec3 uOriginGlow;
  uniform vec3 uDestGlow;
  uniform vec3 uDestSun;

  varying vec2 vUv;

  void main() {
    vec2 q = (vUv - 0.5) * 2.0;
    float r = length(q);
    if (r > 1.0) discard;

    float p = clamp(uProgress, 0.0, 1.0);
    float env = smoothstep(0.04, 0.26, p) * (1.0 - smoothstep(0.72, 0.95, p));
    if (env <= 0.002) discard;

    float handoff = smoothstep(0.24, 0.66, p);
    vec3 glow = mix(uOriginGlow, uDestGlow, handoff);
    vec3 coreCol = mix(glow * 1.25, uDestSun * 1.45 + vec3(0.35), 0.68);

    float ang = atan(q.y, q.x);
    float rays = uReducedMotion > 0.5
      ? 1.0
      : (0.82 + 0.18 * sin(ang * 7.0 - uTime * 3.4) * cos(ang * 3.0 + uTime * 2.1));

    float core = exp(-r * r * 14.0);
    float halo = exp(-r * r * 3.4) * 0.38;
    float ring = exp(-pow((r - 0.38) * 11.0, 2.0)) * 0.55;

    // Brighten cleanly as the ship hurtles into the exit aperture without whitewashing the frame.
    float approachBoost = uReducedMotion > 0.5
      ? 0.55
      : (0.62 + smoothstep(0.50, 0.76, p) * 0.68);

    vec3 col = (coreCol * core * 1.08 + glow * (halo + ring) * rays) * approachBoost * env;
    float edgeFade = smoothstep(1.0, 0.44, r);
    gl_FragColor = vec4(max(col * edgeFade, vec3(0.0)), 1.0);
  }
`;

function evalCurveOffset(d, bend1, bend2, out) {
  const d2 = d * d;
  const s = Math.sin(d * Math.PI) * d;
  out.x = bend1.x * d2 * 165.0 + bend2.x * s * 68.0;
  out.y = bend1.y * d2 * 165.0 + bend2.y * s * 68.0;
  return out;
}

function buildStreakSeedTable(count) {
  const list = [];
  let s = 0x51a7c9e3;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    list.push({
      angle: next() * Math.PI * 2,
      radius: 13.0 + Math.pow(next(), 0.72) * 20.5,
      phase: next(),
      speed: 0.85 + next() * 1.25,
      length: 0.65 + next() * 1.05,
      thickness: 0.65 + next() * 0.75,
      tintMix: next(),
      spinRate: (next() - 0.5) * 0.35,
    });
  }
  return list;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Create the isolated 3D warp tunnel scene, camera, RenderPass, and per-frame
 * updater. Starts disabled (0 ms GPU cost when idle).
 */
export function createGateTransitTunnel() {
  return withoutGlobalRandom(() => {
    const tunnelScene = new THREE.Scene();
    const tunnelCamera = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 1600);
    tunnelCamera.position.set(0, 0, 0);
    tunnelCamera.lookAt(0, 0, -1);

    const sharedOriginGlow = new THREE.Color(0xffb454);
    const sharedOriginAccent = new THREE.Color(0x9a4436);
    const sharedOriginSun = new THREE.Color(0xffe0b0);
    const sharedDestGlow = new THREE.Color(0x58c49a);
    const sharedDestAccent = new THREE.Color(0x3a5a4b);
    const sharedDestSun = new THREE.Color(0xcfe8ff);
    const bend1 = new THREE.Vector2(0, 0);
    const bend2 = new THREE.Vector2(0, 0);

    // 1. Outer 3D Wormhole Membrane
    const outerGeo = new THREE.CylinderGeometry(OUTER_RADIUS, OUTER_RADIUS, TUNNEL_LEN, 48, 88, true);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(0, 0, (TUNNEL_Z_NEAR + TUNNEL_Z_FAR) * 0.5);

    const outerMat = new THREE.ShaderMaterial({
      uniforms: {
        uBend1: { value: bend1 },
        uBend2: { value: bend2 },
        uZFar: { value: TUNNEL_Z_FAR },
        uPulse: { value: 1 },
        uProgress: { value: 0 },
        uTravel: { value: 0 },
        uTime: { value: 0 },
        uReducedMotion: { value: 0 },
        uBand: { value: 0 },
        uOriginGlow: { value: sharedOriginGlow },
        uOriginAccent: { value: sharedOriginAccent },
        uOriginSun: { value: sharedOriginSun },
        uDestGlow: { value: sharedDestGlow },
        uDestAccent: { value: sharedDestAccent },
        uDestSun: { value: sharedDestSun },
      },
      vertexShader: TUBE_VERT,
      fragmentShader: OUTER_FRAG,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: true,
      depthTest: true,
    });
    const outerMesh = new THREE.Mesh(outerGeo, outerMat);
    outerMesh.frustumCulled = false;
    outerMesh.renderOrder = 0;
    tunnelScene.add(outerMesh);

    // 2. Inner Counter-Rotating 3D Energy Vortex Shell
    const innerGeo = new THREE.CylinderGeometry(INNER_RADIUS, INNER_RADIUS, TUNNEL_LEN, 36, 64, true);
    innerGeo.rotateX(Math.PI / 2);
    innerGeo.translate(0, 0, (TUNNEL_Z_NEAR + TUNNEL_Z_FAR) * 0.5);

    const innerMat = new THREE.ShaderMaterial({
      uniforms: {
        uBend1: { value: bend1 },
        uBend2: { value: bend2 },
        uZFar: { value: TUNNEL_Z_FAR },
        uPulse: { value: 1.25 },
        uProgress: { value: 0 },
        uTravel: { value: 0 },
        uReducedMotion: { value: 0 },
        uOriginGlow: { value: sharedOriginGlow },
        uOriginAccent: { value: sharedOriginAccent },
        uOriginSun: { value: sharedOriginSun },
        uDestGlow: { value: sharedDestGlow },
        uDestAccent: { value: sharedDestAccent },
        uDestSun: { value: sharedDestSun },
      },
      vertexShader: TUBE_VERT,
      fragmentShader: INNER_FRAG,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.frustumCulled = false;
    innerMesh.renderOrder = 1;
    tunnelScene.add(innerMesh);

    // 3. 14 Real 3D Rushing Slipstream Conduit Rings (InstancedMesh)
    const ringGeo = new THREE.TorusGeometry(30.5, 0.28, 8, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    const ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, RING_COUNT);
    ringMesh.frustumCulled = false;
    ringMesh.renderOrder = 2;
    ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const _initCol = new THREE.Color(1, 1, 1);
    for (let i = 0; i < RING_COUNT; i++) ringMesh.setColorAt(i, _initCol);
    tunnelScene.add(ringMesh);

    // 4. 260 Real 3D Relativistic Tachyon Star-Streak Needles (InstancedMesh)
    const streakGeo = new THREE.BoxGeometry(0.068, 0.068, 28.0);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    const streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, STREAK_COUNT);
    streakMesh.frustumCulled = false;
    streakMesh.renderOrder = 3;
    streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < STREAK_COUNT; i++) streakMesh.setColorAt(i, _initCol);
    tunnelScene.add(streakMesh);

    const streakSeeds = buildStreakSeedTable(STREAK_COUNT);

    // 5. Blazing 3D Exit Aperture at the distant curved throat
    const portalGeo = new THREE.PlaneGeometry(118, 118);
    const portalMat = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uReducedMotion: { value: 0 },
        uOriginGlow: { value: sharedOriginGlow },
        uDestGlow: { value: sharedDestGlow },
        uDestSun: { value: sharedDestSun },
      },
      vertexShader: PORTAL_VERT,
      fragmentShader: PORTAL_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const portalMesh = new THREE.Mesh(portalGeo, portalMat);
    portalMesh.frustumCulled = false;
    portalMesh.renderOrder = 4;
    tunnelScene.add(portalMesh);

    // RenderPass mounted inside EffectComposer (between mainPass and transitPass).
    const renderPass = new RenderPass(tunnelScene, tunnelCamera);
    renderPass.clear = false;
    renderPass.clearDepth = true;
    renderPass.enabled = false;

    // Preallocated scratch objects (zero per-frame heap allocations).
    const _dummy = new THREE.Object3D();
    const _cPos = { x: 0, y: 0 };
    const _cNext = { x: 0, y: 0 };
    const _look = new THREE.Vector3();
    const _col = new THREE.Color();
    const _glowMix = new THREE.Color();
    const _sunMix = new THREE.Color();
    const _whiteHot = new THREE.Color(1.45, 1.55, 1.75);

    let active = false;

    function setPalette(originPal, destPal) {
      sharedOriginGlow.setHex(originPal.glow);
      sharedOriginAccent.setHex(originPal.accent);
      sharedOriginSun.setHex(originPal.sunColor);
      sharedDestGlow.setHex(destPal.glow);
      sharedDestAccent.setHex(destPal.accent);
      sharedDestSun.setHex(destPal.sunColor);
      outerMat.uniforms.uBand.value = destPal.band || 0;
    }

    function setActive(on) {
      const next = !!on;
      active = next;
      renderPass.enabled = next;
    }

    function syncLens(mainCamera) {
      if (!mainCamera) return;
      if (tunnelCamera.fov !== mainCamera.fov || tunnelCamera.aspect !== mainCamera.aspect) {
        tunnelCamera.fov = mainCamera.fov;
        tunnelCamera.aspect = mainCamera.aspect;
        tunnelCamera.updateProjectionMatrix();
      }
    }

    function update({ progress, travel, speed, time, reducedMotion, camera }) {
      const p = Math.max(0, Math.min(1, progress || 0));
      const rm = reducedMotion ? 1 : 0;

      syncLens(camera);

      // Smooth banking 3D S-curve: begins straight, sweeps gracefully through
      // hyperspace mid-fold, then straightens out for emergence.
      const curveEnv = rm > 0.5
        ? 0
        : smoothstep(0.06, 0.30, p) * (1 - smoothstep(0.66, 0.94, p));
      bend1.set(
        (Math.sin(time * 0.92 + 0.4) * 0.85 + Math.cos(time * 0.41) * 0.35) * curveEnv,
        (Math.cos(time * 0.78 - 0.3) * 0.58 + Math.sin(time * 0.33) * 0.22) * curveEnv,
      );
      bend2.set(
        Math.cos(time * 1.15 + 1.1) * 0.55 * curveEnv,
        Math.sin(time * 0.95 - 0.7) * 0.42 * curveEnv,
      );

      // Update tube & portal uniforms.
      const ou = outerMat.uniforms;
      ou.uProgress.value = p;
      ou.uTravel.value = travel;
      ou.uTime.value = time;
      ou.uReducedMotion.value = rm;
      ou.uPulse.value = rm > 0.5 ? 0 : 1;

      const iu = innerMat.uniforms;
      iu.uProgress.value = p;
      iu.uTravel.value = travel;
      iu.uReducedMotion.value = rm;
      iu.uPulse.value = rm > 0.5 ? 0 : 1.25;

      const pu = portalMat.uniforms;
      pu.uProgress.value = p;
      pu.uTime.value = time;
      pu.uReducedMotion.value = rm;

      // Position blazing 3D exit aperture at the curved distant throat.
      // As emergence nears (p > 0.56), the portal glides closer without blowing out the screen.
      const portalRush = rm > 0.5 ? 0 : smoothstep(0.56, 0.86, p);
      const portalD = 0.96 - portalRush * 0.42;
      const portalZ = portalD * TUNNEL_Z_FAR;
      evalCurveOffset(portalD, bend1, bend2, _cPos);
      portalMesh.position.set(_cPos.x, _cPos.y, portalZ);
      const portalScale = 0.68 + smoothstep(0.08, 0.50, p) * 0.34 + portalRush * 0.92;
      portalMesh.scale.setScalar(portalScale);

      const handoff = smoothstep(0.24, 0.70, p);
      _glowMix.copy(sharedOriginGlow).lerp(sharedDestGlow, handoff);
      _sunMix.copy(sharedOriginSun).lerp(sharedDestSun, handoff);

      const fxEnv = rm > 0.5
        ? 0
        : smoothstep(0.06, 0.26, p) * (1 - smoothstep(0.70, 0.94, p));

      // Update 14 real 3D rushing slipstream rings along the curved spline.
      ringMesh.visible = fxEnv > 0.01;
      if (ringMesh.visible) {
        const ringRoll = travel * 0.55;
        for (let i = 0; i < RING_COUNT; i++) {
          // Move from distant throat (d = 1) straight toward camera (d = 0).
          const raw = (i / RING_COUNT) - travel * 0.46;
          const d = ((raw % 1) + 1) % 1;
          const z = TUNNEL_Z_NEAR + (TUNNEL_Z_FAR - TUNNEL_Z_NEAR) * d;
          const dNext = Math.min(1, d + 0.03);
          const zNext = TUNNEL_Z_NEAR + (TUNNEL_Z_FAR - TUNNEL_Z_NEAR) * dNext;

          evalCurveOffset(d, bend1, bend2, _cPos);
          evalCurveOffset(dNext, bend1, bend2, _cNext);

          const taper = 1.04 + (0.66 - 1.04) * Math.pow(d, 1.35);
          _dummy.position.set(_cPos.x, _cPos.y, z);
          _look.set(_cNext.x, _cNext.y, zNext);
          _dummy.lookAt(_look);
          _dummy.rotateZ(ringRoll + i * 0.45);
          _dummy.scale.set(taper, taper, 1.0 + speed * 0.45);
          _dummy.updateMatrix();
          ringMesh.setMatrixAt(i, _dummy.matrix);

          // Depth brightness: rich jewel-toned glowing hoops without whiteout.
          const fadeIn = smoothstep(0.99, 0.78, d);
          const fadeOut = smoothstep(0.0, 0.12, d);
          const lum = fadeIn * fadeOut * fxEnv * (0.88 + (i % 2) * 0.34);
          _col.copy(_glowMix).lerp(_sunMix, 0.28).multiplyScalar(lum);
          ringMesh.setColorAt(i, _col);
        }
        ringMesh.instanceMatrix.needsUpdate = true;
        if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;
      }

      // Update 260 real 3D relativistic tachyon star-streak needles.
      streakMesh.visible = fxEnv > 0.01;
      if (streakMesh.visible) {
        const stretch = 0.60 + Math.min(2.2, speed) * 0.75;
        for (let i = 0; i < STREAK_COUNT; i++) {
          const st = streakSeeds[i];
          const raw = st.phase - travel * 0.72 * st.speed;
          const d = ((raw % 1) + 1) % 1;
          const z = TUNNEL_Z_NEAR + (TUNNEL_Z_FAR - TUNNEL_Z_NEAR) * d;
          const dNext = Math.min(1, d + 0.025);
          const zNext = TUNNEL_Z_NEAR + (TUNNEL_Z_FAR - TUNNEL_Z_NEAR) * dNext;

          evalCurveOffset(d, bend1, bend2, _cPos);
          evalCurveOffset(dNext, bend1, bend2, _cNext);

          const taper = 1.04 + (0.66 - 1.04) * Math.pow(d, 1.35);
          const ang = st.angle + travel * st.spinRate;
          const r = st.radius * taper;
          const ox = Math.cos(ang) * r;
          const oy = Math.sin(ang) * r;

          _dummy.position.set(_cPos.x + ox, _cPos.y + oy, z);
          _look.set(_cNext.x + ox * 0.98, _cNext.y + oy * 0.98, zNext);
          _dummy.lookAt(_look);
          _dummy.scale.set(
            st.thickness,
            st.thickness,
            st.length * stretch,
          );
          _dummy.updateMatrix();
          streakMesh.setMatrixAt(i, _dummy.matrix);

          const fade = smoothstep(0.99, 0.80, d) * smoothstep(0.0, 0.10, d) * fxEnv;
          if (st.tintMix > 0.76) {
            _col.copy(_whiteHot).lerp(_sunMix, 0.45);
          } else if (st.tintMix > 0.36) {
            _col.copy(_sunMix).lerp(_glowMix, 0.55);
          } else {
            _col.copy(_glowMix);
          }
          _col.multiplyScalar(fade * (0.72 + st.tintMix * 0.56));
          streakMesh.setColorAt(i, _col);
        }
        streakMesh.instanceMatrix.needsUpdate = true;
        if (streakMesh.instanceColor) streakMesh.instanceColor.needsUpdate = true;
      }
    }

    function dispose() {
      outerGeo.dispose();
      outerMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      streakGeo.dispose();
      streakMat.dispose();
      portalGeo.dispose();
      portalMat.dispose();
    }

    return {
      scene: tunnelScene,
      camera: tunnelCamera,
      renderPass,
      get active() { return active; },
      setActive,
      setPalette,
      syncLens,
      update,
      dispose,
    };
  });
}
