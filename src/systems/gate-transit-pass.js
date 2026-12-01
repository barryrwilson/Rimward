import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Gate Transit HDR Post-Processing ShaderPass.
 *
 * Kept separate from gate-transit.js (imported by gate.js) so Three.js
 * postprocessing module-scope geometry/camera UUIDs never touch the seeded
 * headless boot Math.random stream. Mounted by main.js right before
 * UnrealBloomPass in postfx.js; stays disabled (0 ms GPU cost) when idle.
 */

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D tDiffuse;
  uniform float uProgress;
  uniform float uTravel;
  uniform float uSpeed;
  uniform float uTime;
  uniform float uAspect;
  uniform float uReducedMotion;
  uniform float uBand;
  uniform vec3 uOriginGlow;
  uniform vec3 uOriginAccent;
  uniform vec3 uOriginSun;
  uniform vec3 uDestGlow;
  uniform vec3 uDestAccent;
  uniform vec3 uDestSun;

  varying vec2 vUv;

  const float PI = 3.14159265359;
  const float TAU = 6.28318530718;

  // Deterministic hashes (no texture lookups, crisp across GPUs).
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Smooth 3D value noise sampled on a cylinder (cos a, sin a, z) — zero polar seams.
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
      p = p * 2.03 + vec3(13.7, -9.2, 5.3);
      a *= 0.5;
    }
    return v;
  }

  // Push linear faction hues toward vivid jewel tones so ACES never desaturates them.
  vec3 enrichHue(vec3 c, float boost) {
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return max(mix(vec3(lum), c, boost), vec3(0.0));
  }

  // Dithered radial zoom blur with prismatic RGB dispersion on live 3D frame.
  vec3 sampleWarpedScene(vec2 uv, vec2 centerUv, float blurAmt, float chromaAmt, float lensAmt) {
    vec2 d = uv - centerUv;
    float dist = length(d);
    vec2 dir = d / max(dist, 0.0001);

    // Subtle Einstein-lens barrel pull near the aperture center.
    float lens = 1.0 - lensAmt * 0.24 * exp(-dist * 2.4);
    vec2 baseUv = centerUv + d * lens;

    if (blurAmt < 0.001 && chromaAmt < 0.0005) {
      return texture2D(tDiffuse, clamp(baseUv, 0.001, 0.999)).rgb;
    }

    vec3 acc = vec3(0.0);
    float wSum = 0.0;
    // Interleaved gradient noise dither turns discrete radial taps into silky motion blur.
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    const int TAPS = 12;
    for (int i = 0; i < TAPS; i++) {
      float fi = (float(i) + dither * 0.85) / float(TAPS);
      float w = 1.0 - fi * 0.60;
      float radialStep = fi * blurAmt * (0.05 + dist * 0.27);
      vec2 tapUv = baseUv - dir * radialStep;

      // Chromatic dispersion: red trails outer, blue pulls inner.
      vec2 cShift = dir * chromaAmt * (0.007 + dist * 0.022);
      float rCh = texture2D(tDiffuse, clamp(tapUv + cShift, 0.001, 0.999)).r;
      float gCh = texture2D(tDiffuse, clamp(tapUv, 0.001, 0.999)).g;
      float bCh = texture2D(tDiffuse, clamp(tapUv - cShift, 0.001, 0.999)).b;
      acc += vec3(rCh, gCh, bCh) * w;
      wSum += w;
    }
    return acc / max(wSum, 0.0001);
  }

  // Razor-thin perspective-corrected relativistic star-streak layer.
  vec3 streakLayer(
    float ang01,
    float r,
    float invR,
    float travel,
    float lanes,
    float speedMul,
    float seedOffset,
    float intensity,
    vec3 tintA,
    vec3 tintB
  ) {
    float laneF = ang01 * lanes;
    float laneId = floor(laneF);
    float laneFrac = fract(laneF) - 0.5;

    float h1 = hash12(vec2(laneId, seedOffset + 1.37));
    float h2 = hash12(vec2(laneId, seedOffset + 7.91));
    float h3 = hash12(vec2(laneId, seedOffset + 19.43));

    // Keep ~48% of lanes lit so deep obsidian space breathes between needles.
    if (h1 < 0.52) return vec3(0.0);

    // Divide angular width by r so streaks stay crisp 1.5-3px needles at screen edges.
    float width = mix(0.045, 0.105, h2) / (0.35 + r * 2.8);
    float angMask = smoothstep(width, 0.0, abs(laneFrac));

    // Radial dash flowing rapidly from horizon -> outer viewport.
    float cell = fract(invR * mix(0.24, 0.48, h3) - travel * speedMul + h2 * 17.0);
    float head = smoothstep(0.10, 0.0, abs(cell - 0.84));
    float tail = smoothstep(0.28, 0.84, cell) * smoothstep(0.92, 0.82, cell);
    float streak = (tail * 0.48 + head * 1.15) * angMask;

    // Saturated faction/sun hue along tail; crisp hot white-tinted pinpoint at head.
    vec3 col = mix(tintA, tintB, h3);
    col = mix(col, vec3(1.15, 1.22, 1.35) * mix(vec3(1.0), tintB, 0.4), head * 0.55);

    return col * streak * intensity * mix(0.55, 1.35, h1);
  }

  // Reduced-motion calm nebula crossfade (zero spin, zero streaks, zero distortion).
  vec3 renderReducedMotion(vec2 uv, vec2 p, float progress, vec3 cGlow, vec3 cAccent, vec3 cSun) {
    vec3 live = texture2D(tDiffuse, uv).rgb;
    float r = length(p);
    float alpha = progress < 0.36
      ? smoothstep(0.0, 0.36, progress)
      : (progress > 0.64 ? 1.0 - smoothstep(0.64, 1.0, progress) : 1.0);

    float n = fbm3(vec3(p * 2.4, 1.7 + progress * 0.35));
    vec3 voidCol = mix(vec3(0.008, 0.011, 0.022), cAccent * 0.11, smoothstep(0.95, 0.1, r));
    vec3 neb = voidCol + cGlow * (0.14 * n * exp(-r * 1.25)) + cSun * (0.06 * exp(-r * 2.8));

    float ring1 = smoothstep(0.007, 0.0, abs(r - 0.22)) * 0.30;
    float ring2 = smoothstep(0.005, 0.0, abs(r - 0.36)) * 0.15;
    neb += cGlow * (ring1 + ring2);

    vec2 cell = floor(p * 52.0);
    vec2 f = fract(p * 52.0) - 0.5;
    float h = hash12(cell);
    float star = step(0.985, h) * smoothstep(0.18, 0.0, length(f)) * (0.5 + 0.5 * h);
    neb += mix(vec3(0.85, 0.92, 1.0), cSun, 0.35) * star * 0.85;

    return mix(live, neb, alpha);
  }

  void main() {
    float p = clamp(uProgress, 0.0, 1.0);

    // Chromatic faction hand-off across the fold (origin -> destination).
    float handoff = smoothstep(0.28, 0.70, p);
    vec3 cGlow = enrichHue(mix(uOriginGlow, uDestGlow, handoff), 1.35);
    vec3 cAccent = enrichHue(mix(uOriginAccent, uDestAccent, handoff), 1.35);
    vec3 cSun = enrichHue(mix(uOriginSun, uDestSun, handoff), 1.15);

    vec2 pScreen = (vUv - 0.5) * vec2(uAspect, 1.0);

    if (uReducedMotion > 0.5) {
      vec3 calm = renderReducedMotion(vUv, pScreen, p, cGlow, cAccent, cSun);
      gl_FragColor = vec4(calm, 1.0);
      return;
    }

    // Living slipstream banking curve (centered during lock & late settle).
    float slipEnv = smoothstep(0.12, 0.42, p) * (1.0 - smoothstep(0.60, 0.92, p));
    vec2 sway = vec2(
      sin(uTime * 2.15) * 0.036 + cos(uTime * 0.95) * 0.014,
      cos(uTime * 1.72) * 0.022
    ) * slipEnv;
    vec2 q = pScreen - sway;
    vec2 centerUv = vec2(0.5) + sway / vec2(uAspect, 1.0);

    float r = length(q);
    float safeR = max(r, 0.001);
    float ang = atan(q.y, q.x);
    float ang01 = (ang + PI) / TAU;
    float maxR = length(vec2(uAspect * 0.5, 0.5)) + 0.16;

    // -------------------------------------------------------------------------
    // 1. Live 3D Scene (tDiffuse) with lensing, radial smear & emergence wave
    // -------------------------------------------------------------------------
    float entryRamp = smoothstep(0.0, 0.42, p);
    float exitFade = 1.0 - smoothstep(0.56, 0.96, p);

    // Expanding emergence shockwave sweeps center -> corners over p = 0.57..0.85.
    float waveT = clamp((p - 0.57) / 0.28, 0.0, 1.0);
    float waveEase = 1.0 - pow(1.0 - waveT, 3.0);
    float waveR = waveEase * maxR;
    float waveBand = exp(-pow((r - waveR) * 18.0, 2.0))
      * smoothstep(0.0, 0.08, waveT)
      * (1.0 - smoothstep(0.74, 1.0, waveT));

    vec2 sceneUv = vUv;
    if (waveBand > 0.001) {
      // Refractive caustic ripple along the emergence shockwave ring.
      vec2 radialDir = q / safeR;
      sceneUv -= (radialDir / vec2(uAspect, 1.0)) * waveBand * 0.036 * sin((r - waveR) * 44.0);
    }

    float blurAmt = p < 0.52
      ? entryRamp * entryRamp * 1.15
      : exitFade * exitFade * 0.80;
    float chromaAmt = p < 0.52
      ? entryRamp * entryRamp * 1.25
      : exitFade * 0.85 + waveBand * 1.05;
    float lensAmt = p < 0.52
      ? entryRamp * 1.05
      : exitFade * 0.50;

    vec3 sceneCol = sampleWarpedScene(sceneUv, centerUv, blurAmt, chromaAmt, lensAmt);

    // -------------------------------------------------------------------------
    // 2. Volumetric Slipstream Conduit (Deep-Space Contrast + Selective HDR)
    // -------------------------------------------------------------------------
    float invR = 1.0 / (r + 0.095);

    // Velvety obsidian-indigo abyss so every plasma rib and needle pops with depth.
    float rimDark = mix(1.0, 0.72, clamp(uBand / 4.0, 0.0, 1.0));
    vec3 abyss = mix(vec3(0.004, 0.007, 0.016), cAccent * 0.042, smoothstep(0.95, 0.14, r)) * rimDark;

    // Layer A: Dual-current domain-warped cylindrical plasma nebula (below bloom threshold).
    float twist = invR * 0.30 - uTravel * 0.16;
    float sAng = ang + twist;
    vec3 cylCoord = vec3(cos(sAng) * 1.45, sin(sAng) * 1.45, invR * 0.44 - uTravel * 0.95);
    float n1 = fbm3(cylCoord);
    vec3 warpCoord = vec3(
      cos(sAng + n1 * 1.75) * 2.0,
      sin(sAng + n1 * 1.75) * 2.0,
      invR * 0.62 - uTravel * 1.42 + n1 * 0.95
    );
    float n2 = fbm3(warpCoord);

    // Sculpt dark interstellar rifts between luminous faction-colored silk filaments.
    float cloud = smoothstep(0.42, 0.84, n2);
    float silkVein = pow(clamp(1.0 - abs(n2 * 2.0 - 1.0), 0.0, 1.0), 5.5);
    float throatFade = smoothstep(0.075, 0.24, r);

    vec3 nebulaCol = mix(cAccent * 0.55, cGlow * 0.78, cloud);
    nebulaCol = mix(nebulaCol, cSun * 0.92, silkVein * 0.42);
    vec3 conduit = abyss
      + nebulaCol * (cloud * 0.46 + silkVein * 0.62) * throatFade * rimDark;

    // Layer B: Circular Slipstream Harmonic Rings (crisp round HDR rim halos).
    float ringCycle = fract(invR * 0.54 - uTravel * 1.40);
    float ringLead = smoothstep(0.030, 0.0, abs(ringCycle - 0.86));
    float ringWake = smoothstep(0.45, 0.86, ringCycle) * smoothstep(0.93, 0.86, ringCycle);
    float ringDepthMask = smoothstep(0.095, 0.22, r) * (1.0 - smoothstep(0.85, 1.45, r) * 0.25);
    vec3 ringCoreCol = mix(cGlow * 1.55, cSun * 1.25 + cGlow * 0.65, ringLead * 0.6);
    conduit += ringCoreCol * (ringLead * 1.25 + ringWake * 0.24) * ringDepthMask;

    // Longitudinal slipstream guide-rails (8 slender cardinal ribs receding into throat).
    float railPattern = pow(abs(cos(ang * 4.0 + invR * 0.12 - uTravel * 0.05)), 48.0);
    float railPulse = 0.5 + 0.5 * sin(invR * 2.2 - uTravel * 5.0);
    conduit += mix(cAccent, cGlow, 0.75) * railPattern * railPulse * 0.48 * throatFade;

    // Layer C: Dual-depth Razor-Thin Relativistic Tachyon Star-Streaks.
    float speedGain = clamp(uSpeed, 0.3, 2.0);
    vec3 streaksOuter = streakLayer(ang01, r, invR, uTravel, 88.0, 2.20, 3.0, 0.92 * speedGain, cGlow, cSun);
    vec3 streaksInner = streakLayer(ang01 + 0.006, r, invR * 1.18, uTravel, 148.0, 3.10, 41.0, 0.72 * speedGain, cAccent, cGlow * 1.15);
    float streakMask = smoothstep(0.11, 0.22, r);
    conduit += (streaksOuter + streaksInner) * streakMask;

    // Layer D: Gravitational Event Horizon Throat + Blazing Circular Einstein Accretion Ring.
    float horizonR = 0.168 + 0.004 * sin(uTime * 4.2);
    float throatDarken = mix(0.08, 1.0, smoothstep(horizonR * 0.62, horizonR * 1.12, r));
    conduit *= throatDarken;

    float einsteinRing = exp(-pow((r - horizonR) * 32.0, 2.0));
    float einsteinHalo = exp(-pow((r - horizonR) * 9.5, 2.0)) * 0.28;
    float shimmer = 0.90 + 0.10 * sin(ang * 2.0 - uTime * 4.5);
    vec3 horizonCol = mix(cGlow * 1.25, cSun * 1.15 + vec3(0.18), 0.42);
    conduit += horizonCol * (einsteinRing * 1.18 * shimmer + einsteinHalo);

    // Subtle crisp horizontal anamorphic lens glint hugging the accretion ring edges.
    float anamorphic = exp(-abs(q.y) * 76.0) * exp(-abs(q.x) * 3.2) * smoothstep(0.08, 0.19, abs(q.x)) * 0.54;
    conduit += mix(cGlow, cSun, 0.5) * anamorphic;

    // -------------------------------------------------------------------------
    // 3. Seamless Compositing & Guaranteed 100% Occlusion Across p = 0.42..0.57
    // -------------------------------------------------------------------------
    float entryAlpha = smoothstep(0.02, 0.41, p);
    float entryVignette = clamp(
      entryAlpha * 1.16 + smoothstep(0.18, 0.85, r) * smoothstep(0.0, 0.28, p) * 0.34 - 0.08,
      0.0,
      1.0
    );
    entryVignette = max(entryVignette, smoothstep(0.32, 0.42, p));

    // Emergence iris mask: 1 outside waveR (retreating slipstream), 0 inside waveR (new system).
    float waveReveal = smoothstep(waveR - 0.09, waveR + 0.05, r);
    float exitTail = 1.0 - smoothstep(0.76, 0.97, p);
    float postAlpha = p < 0.57 ? 1.0 : clamp(waveReveal * exitTail, 0.0, 1.0);

    float tunnelMask = p < 0.50 ? entryVignette : postAlpha;
    if (p >= 0.42 && p <= 0.57) {
      tunnelMask = 1.0;
    }

    vec3 outCol = mix(sceneCol, conduit, tunnelMask);

    // Focused aperture breach corona pulse right on the Einstein ring (p = 0.38..0.52).
    float breachPulse = exp(-pow((p - 0.44) * 16.0, 2.0));
    float breachRing = exp(-pow((r - horizonR * 1.18) * 11.5, 2.0));
    outCol += mix(cGlow, cSun * 1.15 + vec3(0.18), 0.48) * breachPulse * breachRing * 1.15;

    // Emergence shockwave caustic ring (p = 0.57..0.85) sweeping across the newly loaded system.
    if (waveBand > 0.001) {
      float caustic = 0.72 + 0.28 * sin(ang * 12.0 + uTime * 9.0);
      vec3 destRich = enrichHue(uDestGlow, 1.35);
      vec3 waveCol = mix(destRich * 1.45, uDestSun * 1.25 + vec3(0.25), 0.42);
      outCol += waveCol * waveBand * caustic * 1.55;
    }

    // Residual decelerating destination star-streaks dissolving smoothly over the new system.
    if (p > 0.57 && p < 0.95) {
      float linger = (1.0 - smoothstep(0.62, 0.93, p)) * smoothstep(0.57, 0.63, p);
      float insideMask = 1.0 - waveReveal;
      outCol += streaksOuter * linger * insideMask * 0.65 * streakMask;
    }

    // Subtle cinematic edge vignette during transit that relaxes cleanly to 1.0 at ends.
    float vigAmt = smoothstep(0.0, 0.25, p) * (1.0 - smoothstep(0.75, 1.0, p));
    float vig = mix(1.0, 1.0 - smoothstep(0.50, 1.30, r) * 0.34, vigAmt);
    outCol *= vig;

    gl_FragColor = vec4(max(outCol, vec3(0.0)), 1.0);
  }
`;

/**
 * Create the HDR ShaderPass for postfx.js. Starts disabled (0 GPU cost when idle).
 */
export function createGateTransitPass() {
  return withoutGlobalRandom(() => {
    const pass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uProgress: { value: 0 },
        uTravel: { value: 0 },
        uSpeed: { value: 1 },
        uTime: { value: 0 },
        uAspect: { value: 16 / 9 },
        uReducedMotion: { value: 0 },
        uBand: { value: 0 },
        uOriginGlow: { value: new THREE.Color(0xffb454) },
        uOriginAccent: { value: new THREE.Color(0x9a4436) },
        uOriginSun: { value: new THREE.Color(0xffe0b0) },
        uDestGlow: { value: new THREE.Color(0x58c49a) },
        uDestAccent: { value: new THREE.Color(0x3a5a4b) },
        uDestSun: { value: new THREE.Color(0xcfe8ff) },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
    });
    pass.enabled = false;
    return pass;
  });
}
