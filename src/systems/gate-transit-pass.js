import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Gate Transit Optical Post-Processing ShaderPass.
 *
 * Complements the true 3D curving wormhole tunnel in gate-transit-tunnel.js
 * with relativistic camera optics:
 *   - Dithered radial speed-blur during punch-in and emergence.
 *   - Prismatic RGB chromatic dispersion along peripheral radial velocity.
 *   - Subtle Einstein barrel pull during acceleration into the fold.
 *   - Refractive caustic emergence shockwave sweeping across the newly arrived
 *     star system (p = 0.64..0.90).
 *   - Clean pass-through under reducedMotion (zero distortion, zero strobe).
 *
 * Mounted by main.js right after tunnelPass and before UnrealBloomPass in
 * postfx.js; stays disabled (0 ms GPU cost) when idle.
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
  uniform vec3 uOriginGlow;
  uniform vec3 uDestGlow;
  uniform vec3 uDestSun;

  varying vec2 vUv;

  vec3 enrichHue(vec3 c, float boost) {
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return max(mix(vec3(lum), c, boost), vec3(0.0));
  }

  // Uniform-control-flow radial speed blur + RGB dispersion (zero ANGLE X3595/X4000 warnings).
  vec3 sampleOpticalWarp(vec2 uv, vec2 centerUv, float blurAmt, float chromaAmt, float lensAmt) {
    vec2 d = uv - centerUv;
    float dist = length(d);
    vec2 dir = d / max(dist, 0.0001);

    float lens = 1.0 - lensAmt * 0.18 * exp(-dist * 2.2);
    vec2 baseUv = centerUv + d * lens;

    vec3 acc = vec3(0.0);
    float wSum = 0.0;
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    const int TAPS = 10;
    for (int i = 0; i < TAPS; i++) {
      float fi = (float(i) + dither * 0.85) / float(TAPS);
      float w = 1.0 - fi * 0.58;
      float radialStep = fi * blurAmt * (0.03 + dist * 0.22);
      vec2 tapUv = baseUv - dir * radialStep;

      vec2 cShift = dir * chromaAmt * (0.004 + dist * 0.018);
      float rCh = texture2D(tDiffuse, clamp(tapUv + cShift, 0.001, 0.999)).r;
      float gCh = texture2D(tDiffuse, clamp(tapUv, 0.001, 0.999)).g;
      float bCh = texture2D(tDiffuse, clamp(tapUv - cShift, 0.001, 0.999)).b;
      acc += vec3(rCh, gCh, bCh) * w;
      wSum += w;
    }
    return acc / max(wSum, 0.0001);
  }

  void main() {
    float p = clamp(uProgress, 0.0, 1.0);

    if (uReducedMotion > 0.5) {
      gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0);
      return;
    }

    vec2 pScreen = (vUv - 0.5) * vec2(uAspect, 1.0);
    float r = length(pScreen);
    float safeR = max(r, 0.001);
    float ang = atan(pScreen.y, pScreen.x);
    float maxR = length(vec2(uAspect * 0.5, 0.5)) + 0.18;

    // Punch-in & emergence acceleration envelopes.
    float entryPulse = smoothstep(0.02, 0.24, p) * (1.0 - smoothstep(0.28, 0.44, p));
    float cruiseWarp = smoothstep(0.20, 0.38, p) * (1.0 - smoothstep(0.66, 0.88, p));
    float exitPulse = smoothstep(0.64, 0.74, p) * (1.0 - smoothstep(0.76, 0.97, p));

    // Emergence refractive shockwave sweeping outward across p = 0.66..0.90.
    float waveT = clamp((p - 0.66) / 0.24, 0.0, 1.0);
    float waveEase = 1.0 - pow(1.0 - waveT, 2.8);
    float waveR = waveEase * maxR;
    float waveBand = exp(-pow((r - waveR) * 16.0, 2.0))
      * smoothstep(0.0, 0.08, waveT)
      * (1.0 - smoothstep(0.74, 1.0, waveT));

    vec2 sampleUv = vUv;
    if (waveBand > 0.001) {
      vec2 radialDir = pScreen / safeR;
      sampleUv -= (radialDir / vec2(uAspect, 1.0)) * waveBand * 0.032 * sin((r - waveR) * 42.0);
    }

    // Keep deep 3D tunnel crisp in the center while feathering velocity blur at edges.
    float blurAmt = entryPulse * 0.95 + cruiseWarp * 0.24 + exitPulse * 0.78;
    float chromaAmt = entryPulse * 0.85 + cruiseWarp * 0.36 + exitPulse * 0.72 + waveBand * 1.15;
    float lensAmt = entryPulse * 0.75 + exitPulse * 0.38;

    vec3 outCol = sampleOpticalWarp(sampleUv, vec2(0.5), blurAmt, chromaAmt, lensAmt);

    // Subtle luminous breach flash right as the ship bursts out of the wormhole (p = 0.66..0.75).
    float breachFlash = exp(-pow((p - 0.70) * 20.0, 2.0)) * exp(-r * r * 2.8) * 0.28;
    vec3 destRich = enrichHue(uDestGlow, 1.35);
    outCol += mix(destRich, uDestSun * 1.10 + vec3(0.12), 0.50) * breachFlash;

    // Refractive emergence caustic ring sweeping across the newly arrived system.
    if (waveBand > 0.001) {
      float caustic = 0.74 + 0.26 * sin(ang * 10.0 + uTime * 8.5);
      vec3 waveCol = mix(destRich * 1.45, uDestSun * 1.25 + vec3(0.22), 0.45);
      outCol += waveCol * waveBand * caustic * 1.45;
    }

    // Gentle framing vignette during transit that relaxes to 1.0 at both ends.
    float vigEnv = smoothstep(0.0, 0.22, p) * (1.0 - smoothstep(0.76, 1.0, p));
    float vig = mix(1.0, 1.0 - smoothstep(0.54, 1.32, r) * 0.30, vigEnv);
    outCol *= vig;

    gl_FragColor = vec4(max(outCol, vec3(0.0)), 1.0);
  }
`;

/**
 * Create the optical warp ShaderPass for postfx.js. Starts disabled (0 GPU cost when idle).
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
        uOriginGlow: { value: new THREE.Color(0xffb454) },
        uDestGlow: { value: new THREE.Color(0x58c49a) },
        uDestSun: { value: new THREE.Color(0xcfe8ff) },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
    });
    pass.enabled = false;
    return pass;
  });
}
