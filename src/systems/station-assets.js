/**
 * Runtime GLB asset loader & multi-scale tri-planar PBR/HDR material pipeline
 * for all 12 faction megastructures.
 *
 * Mirrors src/systems/ship-assets.js:
 *  - Loads Meshopt-compressed GLB LODs from /assets/stations/<faction>/lod{0,1,2}.glb
 *  - Loads all 6 dedicated faction KTX2 maps from /assets/stations/materials/<faction>/:
 *      hull_albedo.ktx2, hull_normal.ktx2, hull_orm.ktx2,
 *      detail_normal.ktx2, emissive.ktx2, glaze.ktx2
 *  - Applies object-space multi-scale tri-planar PBR + Whiteout macro/micro normals
 *    + real crevice AO + curvature edge-wear + faction signature surface modes
 *  - Applies tri-planar interior-parallax emissive windows, architectural glaze
 *    (with tidal lagoon caustics & crystal dispersion), and animated phase fields
 *  - Separates RIMWARD_RING_GROUP into a dedicated rotating THREE.Group child so
 *    station.js spins the ring across all LODs with zero per-frame allocations
 *  - Marks all shared template geometries, cached materials, and KTX2 textures with
 *    userData.shared = true so station.js teardownMesh never disposes shared assets
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { getSharedKtx2Loader } from './ship-assets.js';
import { buildBvhFromMeshes } from '../game/mesh-bvh.js';

export const STATION_GLB_FACTIONS = Object.freeze([
  'veridian',
  'freehold',
  'ferrous',
  'redledger',
  'gilded',
  'assembly',
  'congregation',
  'lamplighter',
  'beautiful',
  'unknowables',
  'independent',
  'hollow',
]);

const GLB_FACTION_SET = new Set(STATION_GLB_FACTIONS);
// All 12 faction Blender GLBs integrate the full unified X4 mega-station
// superstructure (+X docking canyon, outer wings, sky-rings, rotating wheel)
// so station.js attaches only live FX (runway strobes & mass traffic).
export const MEGA_GLB_FACTIONS = Object.freeze([
  'veridian',
  'freehold',
  'ferrous',
  'redledger',
  'gilded',
  'assembly',
  'congregation',
  'lamplighter',
  'beautiful',
  'unknowables',
  'independent',
  'hollow',
]);
const MEGA_GLB_FACTION_SET = new Set(MEGA_GLB_FACTIONS);

export function isMegaGlbFaction(faction) {
  return typeof faction === 'string' && MEGA_GLB_FACTION_SET.has(faction);
}

const ASSET_ROOT = '/assets/stations';
const MATERIAL_ROOT = '/assets/stations/materials';

// Single shared shader time uniform updated once per frame with zero allocations.
// Frozen cleanly to 0 under reducedMotion so all animated ripples, room shimmers,
// bioluminescent breathing, and holographic phase waves hold still gracefully.
const SHARED_SHADER_TIME = { value: 0 };

// Locked normal-map Y sign matching scripts/station_textures/core.py height_to_normal():
// Standard OpenGL PNG tangent normals (nx = -gx, ny = +gy, nz = +1) paired with
// tex.flipY = false and upright wall projection uvX=(z,-y), uvY=(x,-z), uvZ=(x,-y).
const STATION_NORMAL_Y_SIGN = 1.0;

export function updateStationShaderTime(elapsed, reducedMotion = false) {
  if (reducedMotion) {
    SHARED_SHADER_TIME.value = 0;
    return;
  }
  SHARED_SHADER_TIME.value = Number.isFinite(elapsed) ? elapsed : 0;
}

const templatePromises = new Map();
const materialPromises = new Map();
const templates = new Map();
const templateColliders = new Map();
const materialSets = new Map();
const activeInstances = new Map();

let renderer = null;
let assetFileReader = null;

// Station-calibrated physical PBR, tri-planar scale, normal, parallax & faction
// signature profiles tuned for 8x megastructures + 360-degree HDR PMREM studio rig.
const STATION_PBR_PROFILES = Object.freeze({
  veridian: Object.freeze({
    metalMin: 0.42, metalMax: 0.84, roughMin: 0.20, roughMax: 0.48,
    clearcoat: 0.34, clearcoatRough: 0.22, clearcoatNormalBlend: 0.22,
    macroScale: 0.088, detailMult: 5.5, normalStrength: 1.18, detailStrength: 0.74,
    aoStrength: 0.80, albedoGain: 1.24, macroVar: 0.08, edgeWear: 0.62,
    winScale: 0.28, glazeScale: 0.24, parallaxDepth: 0.14,
    emissiveIntensity: 2.10, glazeEmissive: 0.74, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  ferrous: Object.freeze({
    metalMin: 0.50, metalMax: 0.88, roughMin: 0.24, roughMax: 0.58,
    clearcoat: 0.18, clearcoatRough: 0.32, clearcoatNormalBlend: 0.32,
    macroScale: 0.080, detailMult: 5.4, normalStrength: 1.38, detailStrength: 0.85,
    aoStrength: 0.86, albedoGain: 1.28, macroVar: 0.10, edgeWear: 0.82,
    winScale: 0.28, glazeScale: 0.24, parallaxDepth: 0.16,
    emissiveIntensity: 2.20, glazeEmissive: 0.70, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  freehold: Object.freeze({
    metalMin: 0.18, metalMax: 0.68, roughMin: 0.30, roughMax: 0.68,
    clearcoat: 0.12, clearcoatRough: 0.44, clearcoatNormalBlend: 0.30,
    macroScale: 0.095, detailMult: 5.6, normalStrength: 1.25, detailStrength: 0.80,
    aoStrength: 0.82, albedoGain: 1.18, macroVar: 0.11, edgeWear: 0.55,
    winScale: 0.30, glazeScale: 0.22, parallaxDepth: 0.16,
    emissiveIntensity: 2.15, glazeEmissive: 0.72, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  redledger: Object.freeze({
    metalMin: 0.44, metalMax: 0.84, roughMin: 0.30, roughMax: 0.64,
    clearcoat: 0.14, clearcoatRough: 0.42, clearcoatNormalBlend: 0.34,
    macroScale: 0.085, detailMult: 5.6, normalStrength: 1.42, detailStrength: 0.90,
    aoStrength: 0.88, albedoGain: 1.30, macroVar: 0.12, edgeWear: 0.78,
    winScale: 0.36, glazeScale: 0.25, parallaxDepth: 0.15,
    emissiveIntensity: 2.25, glazeEmissive: 0.72, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 1, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  gilded: Object.freeze({
    metalMin: 0.18, metalMax: 0.92, roughMin: 0.16, roughMax: 0.44,
    clearcoat: 0.52, clearcoatRough: 0.20, clearcoatNormalBlend: 0.20,
    macroScale: 0.085, detailMult: 5.8, normalStrength: 1.18, detailStrength: 0.74,
    aoStrength: 0.78, albedoGain: 1.24, macroVar: 0.07, edgeWear: 0.68,
    winScale: 0.24, glazeScale: 0.22, parallaxDepth: 0.16,
    emissiveIntensity: 1.85, glazeEmissive: 0.64, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 1, lagoon: 0, crystal: 0,
  }),
  assembly: Object.freeze({
    metalMin: 0.12, metalMax: 0.82, roughMin: 0.24, roughMax: 0.64,
    clearcoat: 0.24, clearcoatRough: 0.28, clearcoatNormalBlend: 0.26,
    macroScale: 0.092, detailMult: 5.5, normalStrength: 1.28, detailStrength: 0.82,
    aoStrength: 0.84, albedoGain: 1.12, macroVar: 0.10, edgeWear: 0.64,
    winScale: 0.36, glazeScale: 0.26, parallaxDepth: 0.14,
    emissiveIntensity: 2.10, glazeEmissive: 0.78, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  congregation: Object.freeze({
    metalMin: 0.08, metalMax: 0.84, roughMin: 0.24, roughMax: 0.76,
    clearcoat: 0.28, clearcoatRough: 0.26, clearcoatNormalBlend: 0.28,
    macroScale: 0.082, detailMult: 5.5, normalStrength: 1.38, detailStrength: 0.86,
    aoStrength: 0.88, albedoGain: 1.28, macroVar: 0.10, edgeWear: 0.56,
    winScale: 0.19, glazeScale: 0.22, parallaxDepth: 0.18,
    emissiveIntensity: 2.05, glazeEmissive: 0.76, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  lamplighter: Object.freeze({
    metalMin: 0.42, metalMax: 0.80, roughMin: 0.30, roughMax: 0.62,
    clearcoat: 0.14, clearcoatRough: 0.38, clearcoatNormalBlend: 0.32,
    macroScale: 0.090, detailMult: 5.6, normalStrength: 1.32, detailStrength: 0.84,
    aoStrength: 0.86, albedoGain: 1.32, macroVar: 0.11, edgeWear: 0.76,
    winScale: 0.38, glazeScale: 0.26, parallaxDepth: 0.16,
    emissiveIntensity: 2.25, glazeEmissive: 0.76, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  independent: Object.freeze({
    metalMin: 0.30, metalMax: 0.70, roughMin: 0.32, roughMax: 0.66,
    clearcoat: 0.14, clearcoatRough: 0.40, clearcoatNormalBlend: 0.30,
    macroScale: 0.095, detailMult: 5.6, normalStrength: 1.26, detailStrength: 0.80,
    aoStrength: 0.82, albedoGain: 1.22, macroVar: 0.12, edgeWear: 0.65,
    winScale: 0.42, glazeScale: 0.28, parallaxDepth: 0.16,
    emissiveIntensity: 2.15, glazeEmissive: 0.74, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  hollow: Object.freeze({
    metalMin: 0.34, metalMax: 0.74, roughMin: 0.30, roughMax: 0.64,
    clearcoat: 0.16, clearcoatRough: 0.38, clearcoatNormalBlend: 0.32,
    macroScale: 0.084, detailMult: 5.8, normalStrength: 1.36, detailStrength: 0.88,
    aoStrength: 0.88, albedoGain: 1.30, macroVar: 0.12, edgeWear: 0.72,
    winScale: 0.36, glazeScale: 0.25, parallaxDepth: 0.17,
    emissiveIntensity: 2.00, glazeEmissive: 0.68, fieldScale: 0.14,
    organic: 0, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 0,
  }),
  beautiful: Object.freeze({
    metalMin: 0.04, metalMax: 0.22, roughMin: 0.24, roughMax: 0.58,
    clearcoat: 0.44, clearcoatRough: 0.24, clearcoatNormalBlend: 0.20,
    macroScale: 0.088, detailMult: 5.4, normalStrength: 1.18, detailStrength: 0.72,
    aoStrength: 0.76, albedoGain: 0.94, macroVar: 0.08, edgeWear: 0.32,
    winScale: 0.24, glazeScale: 0.18, parallaxDepth: 0.14,
    emissiveIntensity: 1.65, glazeEmissive: 0.44, fieldScale: 0.14,
    organic: 1, diffraction: 0, rockIron: 0, goldGlint: 0, lagoon: 1, crystal: 0,
  }),
  unknowables: Object.freeze({
    metalMin: 0.38, metalMax: 0.94, roughMin: 0.09, roughMax: 0.36,
    clearcoat: 0.56, clearcoatRough: 0.12, clearcoatNormalBlend: 0.16,
    macroScale: 0.096, detailMult: 5.8, normalStrength: 1.22, detailStrength: 0.78,
    aoStrength: 0.74, albedoGain: 1.32, macroVar: 0.06, edgeWear: 0.85,
    winScale: 0.28, glazeScale: 0.24, parallaxDepth: 0.16,
    emissiveIntensity: 2.00, glazeEmissive: 0.76, fieldScale: 0.15,
    organic: 0, diffraction: 1, rockIron: 0, goldGlint: 0, lagoon: 0, crystal: 1,
  }),
});

const STATION_HULL_TRIPLANAR_KEY = 'rimward-station-hull-triplanar-v2';
const STATION_HULL_FALLBACK_KEY = 'rimward-station-hull-fallback-v2';
const STATION_EMISSIVE_TRIPLANAR_KEY = 'rimward-station-emissive-triplanar-v2';
const STATION_EMISSIVE_FALLBACK_KEY = 'rimward-station-emissive-fallback-v2';
const STATION_GLAZE_TRIPLANAR_KEY = 'rimward-station-glaze-triplanar-v2';
const STATION_GLAZE_FALLBACK_KEY = 'rimward-station-glaze-fallback-v2';
const STATION_FIELD_TRIPLANAR_KEY = 'rimward-station-field-triplanar-v2';
const STATION_FIELD_FALLBACK_KEY = 'rimward-station-field-fallback-v2';

// Shared GLSL tri-planar & procedural noise helpers (zero pow() NaN risk).
const GLSL_TRIPLANAR_COMMON = /* glsl */ `
float rwStHash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float rwStSmoothNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = rwStHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = rwStHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = rwStHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = rwStHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = rwStHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = rwStHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = rwStHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = rwStHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}
vec3 rwStTriWeights(vec3 n) {
  vec3 a = abs(n);
  vec3 a2 = a * a;
  vec3 w = a2 * a2 * a2;
  return w / max(w.x + w.y + w.z, 1e-4);
}
vec3 rwStSampleTri(sampler2D tex, vec3 p, vec3 w) {
  vec3 sx = texture2D(tex, vec2(p.z, -p.y)).rgb;
  vec3 sy = texture2D(tex, vec2(p.x, -p.z)).rgb;
  vec3 sz = texture2D(tex, vec2(p.x, -p.y)).rgb;
  return sx * w.x + sy * w.y + sz * w.z;
}
vec3 rwStDecodeNorm(vec3 s, float strength, float ySign) {
  vec3 t = s * 2.0 - 1.0;
  t.y *= ySign;
  t.xy *= strength;
  t.z = max(t.z, 0.05);
  return normalize(t);
}
vec3 rwStWhiteoutCombine(vec3 m, vec3 d) {
  return normalize(vec3(m.xy + d.xy, m.z * d.z));
}
`;

function profileFor(faction) {
  return Object.hasOwn(STATION_PBR_PROFILES, faction)
    ? STATION_PBR_PROFILES[faction]
    : STATION_PBR_PROFILES.independent;
}

export function isStationGlbFaction(faction) {
  return typeof faction === 'string' && GLB_FACTION_SET.has(faction);
}

export function canLoadStationAssets() {
  if (assetFileReader) return true;
  return typeof globalThis.window !== 'undefined'
    && typeof globalThis.fetch === 'function'
    && typeof globalThis.window.location?.origin === 'string'
    && globalThis.window.location.origin.startsWith('http');
}

function ensureLoader() {
  return new GLTFLoader()
    .setKTX2Loader(getSharedKtx2Loader(renderer))
    .setMeshoptDecoder(MeshoptDecoder);
}

/**
 * Multi-scale tri-planar hull PBR shader (RIMWARD_STATION_HULL):
 *  - Zero UV seam artifacts via object-space tri-planar projection (uvX=(z,-y), uvY=(x,-z), uvZ=(x,-y))
 *  - Macro cladding (hull_albedo, hull_normal, hull_orm) + anti-repetition megastructure plate drift
 *  - Close-range micro-detail normals (detail_normal) smoothly faded by scale-normalized distance
 *  - True Whiteout normal blending preserving exact face signs on all 6 axes
 *  - Real crevice AO on both direct diffuse & Frostbite indirect diffuse/specular/clearcoat
 *  - Close-range curvature edge-wear polish + faction signature surface modes
 */
function applyStationHullPbr(material, faction, maps) {
  const prof = profileFor(faction);
  const hasMaps = !!(maps.hullAlbedo && maps.hullNormal && maps.hullOrm && maps.detailNormal);

  if (!hasMaps) {
    const uniforms = {
      uStMetalRange: { value: new THREE.Vector2(prof.metalMin, prof.metalMax) },
      uStRoughRange: { value: new THREE.Vector2(prof.roughMin, prof.roughMax) },
    };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uStMetalRange = uniforms.uStMetalRange;
      shader.uniforms.uStRoughRange = uniforms.uStRoughRange;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec2 uStMetalRange;\nuniform vec2 uStRoughRange;',
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = clamp(mix(uStRoughRange.x, uStRoughRange.y, 0.5), 0.10, 0.94);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          metalnessFactor = clamp(mix(uStMetalRange.x, uStMetalRange.y, 0.5), 0.04, 0.95);`,
        );
    };
    material.customProgramCacheKey = () => STATION_HULL_FALLBACK_KEY;
    return;
  }

  const uniforms = {
    uStTime: SHARED_SHADER_TIME,
    uStAlbedoMap: { value: maps.hullAlbedo },
    uStNormalMap: { value: maps.hullNormal },
    uStOrmMap: { value: maps.hullOrm },
    uStDetailNormalMap: { value: maps.detailNormal },
    uStMetalRange: { value: new THREE.Vector2(prof.metalMin, prof.metalMax) },
    uStRoughRange: { value: new THREE.Vector2(prof.roughMin, prof.roughMax) },
    uStMacroScale: { value: prof.macroScale },
    uStDetailMult: { value: prof.detailMult },
    uStNormalStrength: { value: prof.normalStrength },
    uStDetailStrength: { value: prof.detailStrength },
    uStNormalYSign: { value: STATION_NORMAL_Y_SIGN },
    uStAoStrength: { value: prof.aoStrength },
    uStAlbedoGain: { value: prof.albedoGain },
    uStMacroVar: { value: prof.macroVar },
    uStEdgeWear: { value: prof.edgeWear },
    uStClearcoatNormalBlend: { value: prof.clearcoatNormalBlend },
    uStModes: { value: new THREE.Vector4(prof.organic, prof.diffraction, prof.rockIron, prof.goldGlint) },
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aStModelPos;
varying vec3 vStObjPos;
varying vec3 vStObjNorm;
varying float vStObjScale;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vStObjPos = aStModelPos.xyz;
vStObjNorm = normalize(normal);
vStObjScale = max(length(modelViewMatrix[0].xyz) / max(aStModelPos.w, 1e-4), 0.01);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#ifndef USE_NORMALMAP_OBJECTSPACE
uniform mat3 normalMatrix;
#endif
uniform float uStTime;
uniform sampler2D uStAlbedoMap;
uniform sampler2D uStNormalMap;
uniform sampler2D uStOrmMap;
uniform sampler2D uStDetailNormalMap;
uniform vec2 uStMetalRange;
uniform vec2 uStRoughRange;
uniform float uStMacroScale;
uniform float uStDetailMult;
uniform float uStNormalStrength;
uniform float uStDetailStrength;
uniform float uStNormalYSign;
uniform float uStAoStrength;
uniform float uStAlbedoGain;
uniform float uStMacroVar;
uniform float uStEdgeWear;
uniform float uStClearcoatNormalBlend;
uniform vec4 uStModes;
varying vec3 vStObjPos;
varying vec3 vStObjNorm;
varying float vStObjScale;
${GLSL_TRIPLANAR_COMMON}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 rwObjN = normalize(vStObjNorm);
vec3 rwTriW = rwStTriWeights(rwObjN);
vec3 rwMacP = vStObjPos * uStMacroScale;
vec2 rwUvX = vec2(rwMacP.z, -rwMacP.y);
vec2 rwUvY = vec2(rwMacP.x, -rwMacP.z);
vec2 rwUvZ = vec2(rwMacP.x, -rwMacP.y);

float rwDistEquiv = length(vViewPosition) * (8.0 / vStObjScale);
float rwMicroFade = 1.0 - smoothstep(260.0, 2200.0, rwDistEquiv);

vec3 rwMacroAlb = texture2D(uStAlbedoMap, rwUvX).rgb * rwTriW.x
                + texture2D(uStAlbedoMap, rwUvY).rgb * rwTriW.y
                + texture2D(uStAlbedoMap, rwUvZ).rgb * rwTriW.z;
vec3 rwOrm = texture2D(uStOrmMap, rwUvX).rgb * rwTriW.x
           + texture2D(uStOrmMap, rwUvY).rgb * rwTriW.y
           + texture2D(uStOrmMap, rwUvZ).rgb * rwTriW.z;
float rwStAo = clamp(rwOrm.r, 0.28, 1.0);
float rwStOrmRough = clamp(rwOrm.g, 0.0, 1.0);
float rwStOrmMetal = clamp(rwOrm.b, 0.0, 1.0);

// Large-scale megastructure bulkhead tonal variation prevents 2km tiling repetition
float rwMacroPlate = (rwStHash31(floor(vStObjPos * 0.055)) - 0.5) * 2.0;
float rwMacroDrift = (rwStSmoothNoise3(vStObjPos * 0.028) - 0.5) * 2.0;
float rwMacroVar = rwMacroPlate * 0.45 + rwMacroDrift * 0.55;

// Red Ledger vertex-color chroma-aware rock-vs-iron classifier:
// Earthy basalt browns become gritty matte mineral rock while dark iron, crimson,
// and copper trim stay crisp forged metal.
float rwRockMask = 0.0;
if (uStModes.z > 0.5) {
  #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
    vec3 rwVc = vColor.rgb;
    float rwRmb = rwVc.r - rwVc.b;
    float rwGmb = rwVc.g - rwVc.b;
    float rwHueWarm = rwGmb / max(rwRmb, 1e-4);
    float rwSat = rwRmb / max(rwVc.r, 1e-4);
    float rwIsBasalt = smoothstep(0.008, 0.022, rwRmb)
      * smoothstep(0.14, 0.24, rwHueWarm)
      * (1.0 - smoothstep(0.46, 0.62, rwHueWarm))
      * (1.0 - smoothstep(0.71, 0.80, rwSat) * smoothstep(0.18, 0.24, rwVc.r));
    rwRockMask = clamp(rwIsBasalt, 0.0, 1.0);
  #endif
}

// Close-range geometric curvature edge-wear (suppressed on basalt rock)
float rwEdgeCurv = clamp(length(fwidth(rwObjN)) * 2.2, 0.0, 1.0) * rwMicroFade;
float rwEdgeWear = smoothstep(0.14, 0.78, rwEdgeCurv) * uStEdgeWear * (1.0 - rwRockMask);

// Luminance-aware albedo gain: lifts dark obsidian/iron hulls so surface detail reads
// clearly while keeping bright ivory/cream/nacre trim below HDR bloom glare.
float rwVcLumaA = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
float rwAdaptiveGain = mix(uStAlbedoGain, min(uStAlbedoGain, 1.0), smoothstep(0.28, 0.65, rwVcLumaA));
vec3 rwAlbedMod = clamp(rwMacroAlb * rwAdaptiveGain, vec3(0.16), vec3(1.02));
diffuseColor.rgb *= rwAlbedMod * (1.0 + rwMacroVar * uStMacroVar) * mix(1.0, rwStAo, 0.34);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.15 + vec3(0.022), rwEdgeWear * 0.55);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  float rwBaseR = mix(uStRoughRange.x, uStRoughRange.y, rwStOrmRough);
  #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
    float rwVcLuma = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
    rwBaseR += (1.0 - smoothstep(0.04, 0.32, rwVcLuma)) * 0.09 * (1.0 - uStModes.y);
  #endif
  rwBaseR += (1.0 - rwStAo) * 0.18 - rwMacroVar * (uStMacroVar * 0.65) - rwEdgeWear * 0.15;
  if (uStModes.w > 0.5) {
    // Gilded hammered gold inlays & lacquered relief polish tighter
    float rwGoldMask = smoothstep(0.58, 0.85, rwStOrmMetal);
    rwBaseR = mix(rwBaseR, max(0.11, rwBaseR * 0.68), rwGoldMask);
  }
  if (rwRockMask > 0.01) {
    rwBaseR = mix(rwBaseR, clamp(0.78 + rwStOrmRough * 0.16, 0.74, 0.95), rwRockMask);
  }
  roughnessFactor = clamp(rwBaseR, 0.09, 0.96);
}`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
{
  float rwBaseM = mix(uStMetalRange.x, uStMetalRange.y, rwStOrmMetal);
  rwBaseM = rwBaseM * mix(0.62, 1.0, rwStAo) + rwEdgeWear * 0.10;
  if (uStModes.w > 0.5) {
    float rwGoldMaskM = smoothstep(0.58, 0.85, rwStOrmMetal);
    rwBaseM = mix(rwBaseM, max(rwBaseM, 0.90), rwGoldMaskM);
  }
  if (rwRockMask > 0.01) {
    rwBaseM = mix(rwBaseM, 0.05, rwRockMask);
  }
  metalnessFactor = clamp(rwBaseM, 0.03, 0.96);
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float rwNormBoost = 1.0 + rwRockMask * 0.35;
  float rwMacStr = uStNormalStrength * rwNormBoost;
  float rwDetStr = uStDetailStrength * rwMicroFade * rwNormBoost;

  vec3 rwMX = rwStDecodeNorm(texture2D(uStNormalMap, rwUvX).xyz, rwMacStr, uStNormalYSign);
  vec3 rwMY = rwStDecodeNorm(texture2D(uStNormalMap, rwUvY).xyz, rwMacStr, uStNormalYSign);
  vec3 rwMZ = rwStDecodeNorm(texture2D(uStNormalMap, rwUvZ).xyz, rwMacStr, uStNormalYSign);

  if (rwDetStr > 0.005) {
    vec3 rwDX = rwStDecodeNorm(texture2D(uStDetailNormalMap, rwUvX * uStDetailMult).xyz, rwDetStr, uStNormalYSign);
    vec3 rwDY = rwStDecodeNorm(texture2D(uStDetailNormalMap, rwUvY * uStDetailMult).xyz, rwDetStr, uStNormalYSign);
    vec3 rwDZ = rwStDecodeNorm(texture2D(uStDetailNormalMap, rwUvZ * uStDetailMult).xyz, rwDetStr, uStNormalYSign);
    rwMX = rwStWhiteoutCombine(rwMX, rwDX);
    rwMY = rwStWhiteoutCombine(rwMY, rwDY);
    rwMZ = rwStWhiteoutCombine(rwMZ, rwDZ);
  }

  vec3 rwNX = vec3(rwObjN.x * rwMX.z, rwObjN.y + rwMX.y, rwObjN.z + rwMX.x);
  vec3 rwNY = vec3(rwObjN.x + rwMY.x, rwObjN.y * rwMY.z, rwObjN.z + rwMY.y);
  vec3 rwNZ = vec3(rwObjN.x + rwMZ.x, rwObjN.y + rwMZ.y, rwObjN.z * rwMZ.z);
  vec3 rwPerturbedObj = normalize(rwNX * rwTriW.x + rwNY * rwTriW.y + rwNZ * rwTriW.z);
  normal = normalize(normalMatrix * rwPerturbedObj) * faceDirection;
}`,
      )
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, uStClearcoatNormalBlend));
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec3 rwViewDir = normalize(vViewPosition);
  float rwNdotV = saturate(dot(normalize(normal), rwViewDir));
  float rwFres = pow(1.0 - rwNdotV, 2.8);

  // Beautiful Ones: warm/turquoise living nacre subsurface Fresnel + subtle bioluminescent micro-veins
  if (uStModes.x > 0.5) {
    vec3 rwSubTint = mix(vec3(0.24, 0.84, 0.88), vec3(0.94, 0.58, 0.74), 0.5 + 0.5 * sin(vStObjPos.y * 0.16 + rwMacroDrift * 2.4));
    float rwBioBreath = 0.76 + 0.24 * sin(uStTime * 0.85 + vStObjPos.x * 0.10 + vStObjPos.z * 0.10);
    float rwVeinMask = smoothstep(0.54, 0.84, 1.0 - rwStAo) * (0.40 + 0.60 * rwMicroFade);
    totalEmissiveRadiance += rwSubTint * rwFres * 0.15 + vec3(0.30, 0.86, 0.90) * rwVeinMask * rwBioBreath * 0.18;
  }

  // Unknowables: mirror-gloss obsidian etched golden/cyan grazing Fresnel diffraction sheen
  if (uStModes.y > 0.5) {
    float rwGraz = pow(1.0 - rwNdotV, 3.0);
    float rwDiffPhase = rwNdotV * 8.0 + dot(vStObjPos, vec3(0.08, 0.14, 0.08)) + uStTime * 0.32;
    vec3 rwDiffCol = mix(vec3(0.30, 0.88, 1.0), vec3(1.0, 0.84, 0.42), 0.5 + 0.5 * sin(rwDiffPhase));
    float rwRuneGlow = smoothstep(0.66, 0.92, rwStOrmMetal) * (0.35 + 0.65 * rwMicroFade);
    totalEmissiveRadiance += rwDiffCol * (rwGraz * 0.32 + rwRuneGlow * (0.14 + 0.26 * rwGraz));
  }

  // Gilded Chain: subtle hammered-gold micro-facet specular catch-glints on close fly-bys
  if (uStModes.w > 0.5) {
    float rwGoldInlay = smoothstep(0.62, 0.88, rwStOrmMetal) * rwMicroFade;
    float rwSparkle = pow(rwStHash31(floor(vStObjPos * 1.4 + rwViewDir * 0.35)), 10.0);
    totalEmissiveRadiance += vec3(1.0, 0.82, 0.42) * rwGoldInlay * rwSparkle * 0.38;
  }
}`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
{
  float rwAo = mix(1.0, rwStAo, uStAoStrength);
  reflectedLight.indirectDiffuse *= rwAo;
  #if defined( USE_CLEARCOAT )
    clearcoatSpecularIndirect *= rwAo;
  #endif
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float rwAoDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
    reflectedLight.indirectSpecular *= computeSpecularOcclusion( rwAoDotNV, rwAo, material.roughness );
  #endif
}`,
      );
  };
  material.customProgramCacheKey = () => STATION_HULL_TRIPLANAR_KEY;
}

/**
 * Tri-planar interior-parallax emissive window shader (RIMWARD_STATION_EMISSIVE):
 *  - Samples emissive.ktx2 tri-planarly at human architectural deck scale
 *  - Keeps exterior mullions crisp & locked to the wall while parallax-shifting
 *    recessed interior rooms inward along the object-space view ray
 *  - Subtle per-room warm/cool occupancy variation & living shimmer (uStTime,
 *    frozen cleanly under reducedMotion)
 */
function applyStationEmissiveShader(material, faction, emissiveMap) {
  const prof = profileFor(faction);

  if (!emissiveMap) {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
  totalEmissiveRadiance *= vColor.rgb * diffuseColor.rgb;
#else
  totalEmissiveRadiance *= diffuseColor.rgb;
#endif`,
      );
    };
    material.customProgramCacheKey = () => STATION_EMISSIVE_FALLBACK_KEY;
    return;
  }

  const uniforms = {
    uStTime: SHARED_SHADER_TIME,
    uStEmissiveMap: { value: emissiveMap },
    uStWinScale: { value: prof.winScale },
    uStParallaxDepth: { value: prof.parallaxDepth },
    uStOrganic: { value: prof.organic },
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aStModelPos;
varying vec3 vStObjPos;
varying vec3 vStObjNorm;
varying vec3 vStViewObj;
varying float vStObjScale;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vStObjPos = aStModelPos.xyz;
vStObjNorm = normalize(normal);
vStObjScale = max(length(modelViewMatrix[0].xyz) / max(aStModelPos.w, 1e-4), 0.01);
vStViewObj = vec3(
  dot(-mvPosition.xyz, modelViewMatrix[0].xyz),
  dot(-mvPosition.xyz, modelViewMatrix[1].xyz),
  dot(-mvPosition.xyz, modelViewMatrix[2].xyz)
);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uStTime;
uniform sampler2D uStEmissiveMap;
uniform float uStWinScale;
uniform float uStParallaxDepth;
uniform float uStOrganic;
varying vec3 vStObjPos;
varying vec3 vStObjNorm;
varying vec3 vStViewObj;
varying float vStObjScale;
${GLSL_TRIPLANAR_COMMON}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 rwBaseTint = diffuseColor.rgb;
vec3 rwObjN = normalize(vStObjNorm);
vec3 rwTriW = rwStTriWeights(rwObjN);
float rwDistEquiv = length(vViewPosition) * (8.0 / vStObjScale);
float rwMicroFade = 1.0 - smoothstep(260.0, 2200.0, rwDistEquiv);

vec3 rwTexOuter = rwStSampleTri(uStEmissiveMap, vStObjPos * uStWinScale, rwTriW);
float rwOuterLuma = dot(rwTexOuter, vec3(0.299, 0.587, 0.114));
float rwPaneMask = smoothstep(0.04, 0.18, rwOuterLuma);

// Keep diffuse dark on mullions & restrained on glass panes so direct sunlight
// never washes out recessed emissive detail into flat white glare.
diffuseColor.rgb = rwBaseTint * mix(0.20, 0.42, rwPaneMask);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec3 rwVObj = normalize(vStViewObj);
  float rwNdv = max(abs(dot(rwVObj, rwObjN)), 0.42);
  vec3 rwWinCol = rwTexOuter;

  if (rwMicroFade > 0.02) {
    // Zero-ghost 3D interior room parallax behind fixed exterior window mullions:
    // stepping strictly along -rwVObj produces zero UV shift head-on (razor-sharp
    // arches/tracery) and true physical recessed room parallax at oblique fly-by angles!
    vec3 rwPIn = vStObjPos - rwVObj * (uStParallaxDepth * rwMicroFade / rwNdv);
    vec3 rwTexInner = rwStSampleTri(uStEmissiveMap, rwPIn * uStWinScale, rwTriW);
    float rwDepthVignette = 0.78 + 0.22 * rwNdv;
    vec3 rwRoomBackdrop = mix(rwTexOuter, max(rwTexInner, rwTexOuter * 0.55) * 1.12, 0.58 * rwMicroFade) * rwDepthVignette;
    rwWinCol = mix(rwTexOuter * 0.22, rwRoomBackdrop, rwPaneMask);
  } else {
    rwWinCol = mix(rwTexOuter * 0.26, rwTexOuter, rwPaneMask);
  }

  // Room-to-room warm/cool occupancy shimmer & living pulse (frozen cleanly at uStTime=0)
  float rwRoomSeed = rwStHash31(floor(vStObjPos * (uStWinScale * 3.5)));
  vec3 rwOccTint = mix(vec3(1.07, 0.96, 0.86), vec3(0.88, 0.98, 1.08), rwRoomSeed);
  float rwShimmer = 0.90 + 0.10 * sin(uStTime * (0.45 + rwRoomSeed * 0.65) + rwRoomSeed * 6.28318);
  if (uStOrganic > 0.5) {
    // Living bioluminescent nerve-vein wave ripple for Beautiful Ones
    // (0.84 attenuation balances emissiveIntensity=1.65 against bright ivory/lagoon vertex colors)
    rwShimmer = 0.84 + 0.16 * sin(uStTime * 1.1 - length(vStObjPos.xz) * 0.14 + vStObjPos.y * 0.12);
    rwOccTint = vec3(0.84);
  }

  // Preserve faction COLOR_0 tint while allowing multi-hued stained glass & holo-screens
  // inside emissive.ktx2 to shine cleanly without single-channel crushing.
  float rwTintLuma = dot(rwBaseTint, vec3(0.299, 0.587, 0.114));
  vec3 rwHarmonizedTint = mix(vec3(rwTintLuma), rwBaseTint, 0.74);
  totalEmissiveRadiance *= rwHarmonizedTint * rwWinCol * rwOccTint * rwShimmer;
}`,
      );
  };
  material.customProgramCacheKey = () => STATION_EMISSIVE_TRIPLANAR_KEY;
}

/**
 * Tri-planar architectural glaze shader (RIMWARD_STATION_GLAZE):
 *  - Samples glaze.ktx2 tri-planarly with crisp dark structural mullions/ribs
 *    and interior parallax depth inside conservatory/dome/stained-glass panes
 *  - Subtle mullion/ripple normal perturbation from detail_normal.ktx2
 *  - Beautiful Ones tidal lagoon: dual-layer animated caustic UV drift & wave ripples
 *  - Unknowables crystal vaults: prismatic rainbow Fresnel dispersion sheen
 */
function applyStationGlazeShader(material, faction, glazeMap, detailNormalMap) {
  const prof = profileFor(faction);

  if (!glazeMap) {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
  totalEmissiveRadiance *= vColor.rgb * diffuseColor.rgb;
#else
  totalEmissiveRadiance *= diffuseColor.rgb;
#endif`,
      );
    };
    material.customProgramCacheKey = () => STATION_GLAZE_FALLBACK_KEY;
    return;
  }

  const uniforms = {
    uStTime: SHARED_SHADER_TIME,
    uStGlazeMap: { value: glazeMap },
    uStDetailNormalMap: { value: detailNormalMap || glazeMap },
    uStHasDetailNorm: { value: detailNormalMap ? 1.0 : 0.0 },
    uStGlazeScale: { value: prof.glazeScale },
    uStParallaxDepth: { value: prof.parallaxDepth },
    uStNormalYSign: { value: STATION_NORMAL_Y_SIGN },
    uStLagoon: { value: prof.lagoon },
    uStCrystal: { value: prof.crystal },
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aStModelPos;
varying vec3 vStObjPos;
varying vec3 vStObjNorm;
varying vec3 vStViewObj;
varying float vStObjScale;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vStObjPos = aStModelPos.xyz;
vStObjNorm = normalize(normal);
vStObjScale = max(length(modelViewMatrix[0].xyz) / max(aStModelPos.w, 1e-4), 0.01);
vStViewObj = vec3(
  dot(-mvPosition.xyz, modelViewMatrix[0].xyz),
  dot(-mvPosition.xyz, modelViewMatrix[1].xyz),
  dot(-mvPosition.xyz, modelViewMatrix[2].xyz)
);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#ifndef USE_NORMALMAP_OBJECTSPACE
uniform mat3 normalMatrix;
#endif
uniform float uStTime;
uniform sampler2D uStGlazeMap;
uniform sampler2D uStDetailNormalMap;
uniform float uStHasDetailNorm;
uniform float uStGlazeScale;
uniform float uStParallaxDepth;
uniform float uStNormalYSign;
uniform float uStLagoon;
uniform float uStCrystal;
varying vec3 vStObjPos;
varying vec3 vStObjNorm;
varying vec3 vStViewObj;
varying float vStObjScale;
${GLSL_TRIPLANAR_COMMON}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 rwBaseTint = diffuseColor.rgb;
vec3 rwObjN = normalize(vStObjNorm);
vec3 rwTriW = rwStTriWeights(rwObjN);
float rwDistEquiv = length(vViewPosition) * (8.0 / vStObjScale);
float rwMicroFade = 1.0 - smoothstep(260.0, 2200.0, rwDistEquiv);

vec3 rwGlazeP = vStObjPos * uStGlazeScale;
vec3 rwGlazeOuter;
float rwGlassMask;
vec3 rwGlazeInterior;

if (uStLagoon > 0.5) {
  // Beautiful Ones: dual-layer animated tidal lagoon caustic wave drift
  vec3 rwDriftA = vec3(uStTime * 0.032, uStTime * 0.014, uStTime * 0.022);
  vec3 rwDriftB = vec3(-uStTime * 0.024, -uStTime * 0.012, uStTime * 0.028);
  vec3 rwCausticA = rwStSampleTri(uStGlazeMap, rwGlazeP + rwDriftA, rwTriW);
  vec3 rwCausticB = rwStSampleTri(uStGlazeMap, rwGlazeP * 1.37 + rwDriftB + vec3(0.31, 0.17, 0.43), rwTriW);
  rwGlazeOuter = mix(rwCausticA, max(rwCausticA, rwCausticB), 0.52);
  rwGlassMask = smoothstep(0.06, 0.24, dot(rwGlazeOuter, vec3(0.299, 0.587, 0.114)));
  rwGlazeInterior = rwGlazeOuter;
  diffuseColor.rgb = rwBaseTint * clamp(rwGlazeOuter * 0.85, vec3(0.10), vec3(0.88));
} else {
  rwGlazeOuter = rwStSampleTri(uStGlazeMap, rwGlazeP, rwTriW);
  float rwOutLuma = dot(rwGlazeOuter, vec3(0.299, 0.587, 0.114));
  rwGlassMask = smoothstep(0.09, 0.28, rwOutLuma);
  rwGlazeInterior = rwGlazeOuter;
  if (rwMicroFade > 0.02) {
    vec3 rwVObj = normalize(vStViewObj);
    float rwNdv = max(abs(dot(rwVObj, rwObjN)), 0.40);
    vec3 rwPIn = vStObjPos - rwVObj * (uStParallaxDepth * 1.15 * rwMicroFade / rwNdv);
    vec3 rwInner = rwStSampleTri(uStGlazeMap, rwPIn * uStGlazeScale, rwTriW);
    rwGlazeInterior = mix(rwGlazeOuter * 0.24, mix(rwGlazeOuter, max(rwInner, rwGlazeOuter * 0.55) * 1.08, 0.52 * rwMicroFade), rwGlassMask);
  } else {
    rwGlazeInterior = mix(rwGlazeOuter * 0.28, rwGlazeOuter, rwGlassMask);
  }
  vec3 rwGlazeHarm = mix(vec3(dot(rwBaseTint, vec3(0.299, 0.587, 0.114))), rwBaseTint, 0.50);
  diffuseColor.rgb = rwGlazeHarm * mix(vec3(0.22), clamp(rwGlazeInterior * 1.12, vec3(0.14), vec3(1.05)), rwGlassMask);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(0.40, uStLagoon > 0.5 ? 0.08 : 0.12, rwGlassMask);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor = mix(0.58, uStCrystal > 0.5 ? 0.26 : 0.12, rwGlassMask);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float rwGlazeNormStr = (uStLagoon > 0.5 ? 0.36 : 0.28) * rwMicroFade;
  if (uStHasDetailNorm > 0.5 && rwGlazeNormStr > 0.005) {
    vec3 rwNP = vStObjPos * (uStGlazeScale * 2.2) + vec3(uStTime * 0.04 * uStLagoon, 0.0, -uStTime * 0.03 * uStLagoon);
    vec3 rwDX = rwStDecodeNorm(texture2D(uStDetailNormalMap, vec2(rwNP.z, -rwNP.y)).xyz, rwGlazeNormStr, uStNormalYSign);
    vec3 rwDY = rwStDecodeNorm(texture2D(uStDetailNormalMap, vec2(rwNP.x, -rwNP.z)).xyz, rwGlazeNormStr, uStNormalYSign);
    vec3 rwDZ = rwStDecodeNorm(texture2D(uStDetailNormalMap, vec2(rwNP.x, -rwNP.y)).xyz, rwGlazeNormStr, uStNormalYSign);
    vec3 rwNX = vec3(rwObjN.x * rwDX.z, rwObjN.y + rwDX.y, rwObjN.z + rwDX.x);
    vec3 rwNY = vec3(rwObjN.x + rwDY.x, rwObjN.y * rwDY.z, rwObjN.z + rwDY.y);
    vec3 rwNZ = vec3(rwObjN.x + rwDZ.x, rwObjN.y + rwDZ.y, rwObjN.z * rwDZ.z);
    vec3 rwPertObj = normalize(rwNX * rwTriW.x + rwNY * rwTriW.y + rwNZ * rwTriW.z);
    if (uStLagoon > 0.5) {
      // Gentle living water surface ripple wave
      float rwRip1 = cos(vStObjPos.x * 0.95 + uStTime * 1.15) * 0.06;
      float rwRip2 = sin(vStObjPos.z * 1.10 - uStTime * 0.92) * 0.06;
      rwPertObj = normalize(rwPertObj + vec3(rwRip1, 0.0, rwRip2) * rwMicroFade);
    }
    normal = normalize(normalMatrix * rwPertObj) * faceDirection;
  }
}`,
      )
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, uStLagoon > 0.5 ? 0.55 : 0.22));
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  float rwNdotV = saturate(dot(normalize(normal), normalize(vViewPosition)));
  float rwFres = pow(1.0 - rwNdotV, 2.6);
  float rwTintLuma = dot(rwBaseTint, vec3(0.299, 0.587, 0.114));
  vec3 rwGlazeTint = mix(vec3(rwTintLuma), rwBaseTint, 0.52);
  totalEmissiveRadiance *= rwGlazeTint * rwGlazeInterior;

  // Crisp architectural glass Fresnel sheen (suppressed on dark mullions)
  totalEmissiveRadiance += mix(vec3(0.18, 0.28, 0.36), rwBaseTint, 0.55) * rwFres * rwGlassMask * (uStLagoon > 0.5 ? 0.22 : 0.34);

  // Unknowables crystal vaults: subtle prismatic rainbow Fresnel dispersion
  if (uStCrystal > 0.5) {
    float rwPhase = rwFres * 1.25 + dot(vStObjPos, vec3(0.06, 0.11, 0.06)) + uStTime * 0.22;
    vec3 rwPrism = 0.5 + 0.5 * cos(6.28318 * (rwPhase + vec3(0.0, 0.33, 0.67)));
    totalEmissiveRadiance += rwPrism * rwFres * (0.28 + 0.36 * rwGlassMask);
  }
}`,
      );
  };
  material.customProgramCacheKey = () => STATION_GLAZE_TRIPLANAR_KEY;
}

/**
 * Animated holographic phase-field shader (RIMWARD_STATION_FIELD):
 *  - Samples emissive.ktx2 tri-planarly with harmonic phase drift
 *  - Animated radial & vertical interference waves + golden/cyan/violet Fresnel edge glow
 *  - Frozen cleanly under reducedMotion (uStTime = 0)
 */
function applyStationFieldShader(material, faction, emissiveMap) {
  const prof = profileFor(faction);
  const hasMap = !!emissiveMap;

  const uniforms = {
    uStTime: SHARED_SHADER_TIME,
    uStFieldScale: { value: prof.fieldScale },
    ...(hasMap ? { uStEmissiveMap: { value: emissiveMap } } : {}),
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aStModelPos;
varying vec3 vStObjPos;
varying vec3 vStObjNorm;
varying vec3 vStViewPos;
varying vec3 vStViewNorm;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vStObjPos = aStModelPos.xyz;
vStObjNorm = normalize(normal);
vStViewPos = -mvPosition.xyz;
vStViewNorm = normalize(normalMatrix * normal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uStTime;
uniform float uStFieldScale;
${hasMap ? 'uniform sampler2D uStEmissiveMap;' : ''}
varying vec3 vStObjPos;
varying vec3 vStObjNorm;
varying vec3 vStViewPos;
varying vec3 vStViewNorm;
${GLSL_TRIPLANAR_COMMON}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 rwObjN = normalize(vStObjNorm);
  vec3 rwTriW = rwStTriWeights(rwObjN);
  float rwR = length(vStObjPos.xz);
  float rwWave1 = 0.5 + 0.5 * sin(rwR * 0.42 - uStTime * 1.35 + vStObjPos.y * 0.16);
  float rwWave2 = 0.5 + 0.5 * sin(vStObjPos.y * 0.46 + uStTime * 0.95 - rwR * 0.20);
  float rwHarmonic = 0.60 + 0.40 * (rwWave1 * 0.60 + rwWave2 * 0.40);

  float rwLattice = 0.85;
  ${hasMap ? `
  vec3 rwDriftP = vStObjPos * uStFieldScale + vec3(uStTime * 0.030, -uStTime * 0.045, uStTime * 0.022);
  vec3 rwFieldTex = rwStSampleTri(uStEmissiveMap, rwDriftP, rwTriW);
  rwLattice = clamp(dot(rwFieldTex, vec3(0.333)) * 1.45, 0.28, 1.35);
  ` : ''}

  float rwNdvF = abs(dot(normalize(vStViewNorm), normalize(vStViewPos)));
  float rwFres = pow(1.0 - saturate(rwNdvF), 1.85);
  vec3 rwSpectral = mix(
    mix(vec3(0.42, 0.88, 1.0), vec3(0.74, 0.52, 1.0), rwWave2),
    vec3(1.0, 0.88, 0.50),
    rwFres * 0.58
  );

  vec3 rwBaseCol = diffuseColor.rgb;
  diffuseColor.rgb = mix(rwBaseCol, rwBaseCol * rwSpectral * 1.32, 0.50)
    * (0.46 + 0.74 * rwFres) * rwHarmonic * mix(0.55, 1.22, rwLattice);
}`,
      );
  };
  material.customProgramCacheKey = () => (hasMap ? STATION_FIELD_TRIPLANAR_KEY : STATION_FIELD_FALLBACK_KEY);
}

function loadKtxTexture(path, isColor) {
  if (assetFileReader) return Promise.resolve(null);
  return getSharedKtx2Loader(renderer).loadAsync(path).then((tex) => {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.flipY = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.userData.shared = true;
    if (renderer?.capabilities?.getMaxAnisotropy) {
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
    return tex;
  });
}

function loadMaterials(faction) {
  if (!materialPromises.has(faction)) {
    const tissue = faction === 'beautiful';
    const path = `${MATERIAL_ROOT}/${faction}`;
    const mapsPromise = assetFileReader
      ? Promise.resolve([null, null, null, null, null, null])
      : Promise.all([
        loadKtxTexture(`${path}/hull_albedo.ktx2`, true),
        loadKtxTexture(`${path}/hull_normal.ktx2`, false),
        loadKtxTexture(`${path}/hull_orm.ktx2`, false),
        loadKtxTexture(`${path}/detail_normal.ktx2`, false),
        loadKtxTexture(`${path}/emissive.ktx2`, true),
        loadKtxTexture(`${path}/glaze.ktx2`, true),
      ]);

    materialPromises.set(faction, mapsPromise.then(([
      hullAlbedo, hullNormal, hullOrm, detailNormal, emissiveMap, glazeMap,
    ]) => {
      let set;
      withoutGlobalRandom(() => {
        const prof = profileFor(faction);
        const maps = { hullAlbedo, hullNormal, hullOrm, detailNormal, emissiveMap, glazeMap };

        // Do NOT bind legacy UV-mapped material.map/normalMap/roughnessMap/metalnessMap:
        // all 6 KTX2 maps are sampled object-space tri-planarly via shader uniforms so
        // there are zero GLB box-UV seam discontinuities anywhere on the megastructure.
        const hullOpts = {
          name: `RIMWARD_STATION_HULL:${faction}`,
          color: 0xffffff,
          vertexColors: true,
          roughness: tissue ? 0.42 : 1,
          metalness: tissue ? 0.08 : 1,
          clearcoat: prof.clearcoat,
          clearcoatRoughness: prof.clearcoatRough,
        };
        if (tissue) {
          hullOpts.iridescence = 0.48;
          hullOpts.iridescenceIOR = 1.32;
          hullOpts.iridescenceThicknessRange = [150, 380];
        }
        const hull = new THREE.MeshPhysicalMaterial(hullOpts);
        applyStationHullPbr(hull, faction, maps);
        hull.userData.shared = true;

        const glaze = new THREE.MeshPhysicalMaterial({
          name: `RIMWARD_STATION_GLAZE:${faction}`,
          color: 0xffffff,
          vertexColors: true,
          metalness: 0.14,
          roughness: 0.12,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          ior: 1.52,
          emissive: 0xffffff,
          emissiveIntensity: prof.glazeEmissive,
        });
        applyStationGlazeShader(glaze, faction, glazeMap, detailNormal);
        glaze.userData.shared = true;

        const field = new THREE.MeshBasicMaterial({
          name: `RIMWARD_STATION_FIELD:${faction}`,
          color: 0xffffff,
          vertexColors: true,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        applyStationFieldShader(field, faction, emissiveMap);
        field.userData.shared = true;

        set = { hull, glaze, field, tissue, maps };
        materialSets.set(faction, set);
      });
      return set;
    }));
  }
  return materialPromises.get(faction);
}

function makeInstanceEmissiveMaterial(faction, sharedMats) {
  let mat;
  withoutGlobalRandom(() => {
    const prof = profileFor(faction);
    mat = new THREE.MeshStandardMaterial({
      name: `RIMWARD_STATION_EMISSIVE:${faction}`,
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xffffff,
      emissiveIntensity: prof.emissiveIntensity,
      roughness: 0.34,
      metalness: 0.12,
    });
    // Per-instance emissiveMat is NOT marked shared so teardownMesh disposes it on jump,
    // while sharedMats.maps.emissiveMap has userData.shared = true and is only referenced
    // via shader uniform (never mat.map), keeping w39sharedDisposed === 0.
    applyStationEmissiveShader(mat, faction, sharedMats?.maps?.emissiveMap ?? null);
  });
  return mat;
}

function assertSelfContainedGlb(bytes, path) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546C67 || view.getUint32(4, true) !== 2) {
    throw new Error(`Invalid station GLB asset: ${path}`);
  }
  let offset = 12;
  let json = null;
  while (offset + 8 <= bytes.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + length > bytes.byteLength) throw new Error(`Truncated station GLB asset: ${path}`);
    if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(bytes.subarray(offset, offset + length)));
    offset += length;
  }
  if (!json) throw new Error(`Station GLB JSON chunk missing: ${path}`);
  if (json.buffers?.some((b) => typeof b.uri === 'string') || json.images?.some((i) => typeof i.uri === 'string')) {
    throw new Error(`External GLB resource not allowed: ${path}`);
  }
}

/**
 * Attach a dedicated vec4 `aStModelPos` attribute once per cached GLB template
 * without mutating `geometry.attributes.position` or node transforms (keeping
 * wave45/wave46 raw-attribute geometry checks and BVH colliders 100% untouched):
 *  - aStModelPos.xyz: dequantized model-space position in true [-80, +80] units
 *    (static meshes relative to station root; ring meshes relative to RIMWARD_RING_GROUP)
 *  - aStModelPos.w: KHR_mesh_quantization node scale (~34..79, or 1 if unquantized)
 *    so shaders recover exact world-to-model scale (8.0 live / 1.0 Models Browser)
 */
function attachModelPosAttribute(scene) {
  scene.updateMatrixWorld(true);
  const ringSrc = scene.getObjectByName('RIMWARD_RING_GROUP');
  const ringInv = ringSrc ? ringSrc.matrixWorld.clone().invert() : null;
  const isUnderRing = (obj) => {
    for (let p = obj; p; p = p.parent) if (p === ringSrc) return true;
    return false;
  };

  const seenGeos = new Set();
  const posV = new THREE.Vector3();
  const localMat = new THREE.Matrix4();
  const col0 = new THREE.Vector3();

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
    const underRing = !!(ringInv && isUnderRing(obj));
    if (underRing) localMat.multiplyMatrices(ringInv, obj.matrixWorld);
    else localMat.copy(obj.matrixWorld);

    let geo = obj.geometry;
    if (seenGeos.has(geo)) {
      geo = geo.clone();
      obj.geometry = geo;
    }
    seenGeos.add(geo);

    const e = localMat.elements;
    col0.set(e[0], e[1], e[2]);
    const quantScale = Math.max(col0.length(), 1e-4);

    const srcPos = geo.attributes.position;
    const count = srcPos.count;
    const dst = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      posV.set(srcPos.getX(i), srcPos.getY(i), srcPos.getZ(i)).applyMatrix4(localMat);
      const i4 = i * 4;
      dst[i4] = posV.x;
      dst[i4 + 1] = posV.y;
      dst[i4 + 2] = posV.z;
      dst[i4 + 3] = quantScale;
    }
    geo.setAttribute('aStModelPos', new THREE.BufferAttribute(dst, 4));
  });
}

function markTemplateShared(scene) {
  scene.traverse((obj) => {
    if (obj.geometry) obj.geometry.userData.shared = true;
    const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
    for (const m of mats) m.userData.shared = true;
  });
}

async function loadTemplate(faction, lod) {
  const key = `${faction}:${lod}`;
  if (!templatePromises.has(key)) {
    const path = `${ASSET_ROOT}/${faction}/${lod}.glb`;
    const loader = ensureLoader();
    const req = assetFileReader
      ? assetFileReader(path).then((data) => {
        const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
        assertSelfContainedGlb(bytes, path);
        return loader.parseAsync(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
          `${ASSET_ROOT}/${faction}/`,
        );
      })
      : loader.loadAsync(path);
    templatePromises.set(key, req.then((gltf) => {
      withoutGlobalRandom(() => {
        attachModelPosAttribute(gltf.scene);
        markTemplateShared(gltf.scene);
      });
      templates.set(key, gltf);
      return gltf;
    }));
  }
  return templatePromises.get(key);
}

function resolveMaterial(origMat, sharedMats, emissiveMat) {
  const name = origMat?.name ?? '';
  if (name === 'RIMWARD_HULL') return sharedMats.hull;
  if (name === 'RIMWARD_EMISSIVE') return emissiveMat;
  if (name === 'RIMWARD_GLAZE') return sharedMats.glaze;
  if (name === 'RIMWARD_FIELD') return sharedMats.field;
  return sharedMats.hull;
}

function extractPartsFromTemplate(gltf, sharedMats, emissiveMat) {
  const staticHolder = new THREE.Group();
  const ringHolder = new THREE.Group();
  let ringY = 0;
  let beaconY = 31;
  let beaconPos = [0, 31, 0];

  gltf.scene.updateMatrixWorld(true);
  const ringSrc = gltf.scene.getObjectByName('RIMWARD_RING_GROUP');
  if (ringSrc) ringY = ringSrc.position.y;
  const beaconSrc = gltf.scene.getObjectByName('RIMWARD_BEACON');
  if (beaconSrc) {
    beaconY = beaconSrc.position.y;
    beaconPos = [beaconSrc.position.x, beaconSrc.position.y, beaconSrc.position.z];
  }

  const isUnderRing = (obj) => {
    for (let p = obj; p; p = p.parent) if (p === ringSrc) return true;
    return false;
  };

  const ringInv = ringSrc ? ringSrc.matrixWorld.clone().invert() : null;

  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const mat = resolveMaterial(origMat, sharedMats, emissiveMat);
    const mesh = new THREE.Mesh(obj.geometry, mat);
    mesh.name = obj.name;
    mesh.matrixAutoUpdate = true;
    if (isUnderRing(obj) && ringInv) {
      const localMat = ringInv.clone().multiply(obj.matrixWorld);
      localMat.decompose(mesh.position, mesh.quaternion, mesh.scale);
      ringHolder.add(mesh);
    } else {
      obj.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
      staticHolder.add(mesh);
    }
  });

  return { staticHolder, ringHolder, ringY, beaconY, beaconPos };
}

function attachLowerLods(faction) {
  const set = activeInstances.get(faction);
  if (!set || set.size === 0) return;
  // Calibrated for 8x mega-station visual scale (~4.8 km wide) so lod0 stays
  // razor-crisp throughout exterior orbits and fly-in canyon approaches.
  for (const [lodName, dist] of [['lod1', 2800], ['lod2', 8000]]) {
    Promise.all([loadTemplate(faction, lodName), loadMaterials(faction)]).then(([gltf, sharedMats]) => {
      for (const rec of set) {
        if (rec.released || rec.loadedLods.has(lodName)) continue;
        withoutGlobalRandom(() => {
          const { staticHolder, ringHolder } = extractPartsFromTemplate(gltf, sharedMats, rec.emissiveMat);
          rec.staticLod.addLevel(staticHolder, dist, 0.1);
          rec.ringLod.addLevel(ringHolder, dist, 0.1);
          rec.loadedLods.add(lodName);
        });
      }
    }).catch((err) => console.error(`Station LOD load failed for ${faction}:${lodName}`, err));
  }
}

export function configureStationAssets(nextRenderer) {
  renderer = nextRenderer;
  getSharedKtx2Loader(renderer);
}

function getOrBuildTemplateCollider(faction, gltf) {
  const cached = templateColliders.get(faction);
  if (cached) return cached;

  gltf.scene.updateMatrixWorld(true);
  const ringSrc = gltf.scene.getObjectByName('RIMWARD_RING_GROUP');
  const ringY = ringSrc ? ringSrc.position.y : 0;
  const ringInv = ringSrc ? ringSrc.matrixWorld.clone().invert() : null;
  const isUnderRing = (obj) => {
    for (let p = obj; p; p = p.parent) if (p === ringSrc) return true;
    return false;
  };

  const staticMeshes = [];
  const ringMeshes = [];
  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matName = origMat?.name ?? '';
    // Build collision from solid structural hull + glass conservatory meshes
    // (skip non-solid energy fields and tiny flush window-decal strips).
    if (matName === 'RIMWARD_FIELD' || matName === 'RIMWARD_EMISSIVE') return;
    if (isUnderRing(obj)) ringMeshes.push(obj);
    else staticMeshes.push(obj);
  });

  const staticBvh = buildBvhFromMeshes(staticMeshes, null);
  const ringBvh = buildBvhFromMeshes(ringMeshes, ringInv);

  let outerRadius = 32;
  const checkBvh = (bvh, yOff) => {
    if (!bvh) return;
    const mx = Math.max(Math.abs(bvh.minX), Math.abs(bvh.maxX));
    const my = Math.max(Math.abs(bvh.minY + yOff), Math.abs(bvh.maxY + yOff));
    const mz = Math.max(Math.abs(bvh.minZ), Math.abs(bvh.maxZ));
    const r = Math.hypot(mx, my, mz);
    if (r > outerRadius) outerRadius = r;
  };
  checkBvh(staticBvh, 0);
  checkBvh(ringBvh, ringY);

  const entry = { staticBvh, ringBvh, ringY, outerRadius };
  templateColliders.set(faction, entry);
  return entry;
}

export function configureStationAssetFileReader(nextReader = null) {
  activeInstances.clear();
  assetFileReader = nextReader;
  templatePromises.clear();
  materialPromises.clear();
  templates.clear();
  templateColliders.clear();
  materialSets.clear();
}

export async function primeStationAsset(faction) {
  if (!isStationGlbFaction(faction)) return;
  await Promise.all([loadTemplate(faction, 'lod0'), loadMaterials(faction)]);
  attachLowerLods(faction);
}

export function isStationAssetReady(faction) {
  return isStationGlbFaction(faction)
    && templates.has(`${faction}:lod0`)
    && materialSets.has(faction);
}

function hashSystemId(systemId) {
  const s = typeof systemId === 'string' ? systemId : '';
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Synchronously build a station GLB instance once primeStationAsset(faction) resolved.
 * Returns { group, ringGroup, lightMat, beaconY, updateLod(camera), release() }.
 */
export function buildStationAsset(faction, systemId = faction) {
  if (!isStationAssetReady(faction)) {
    throw new Error(`Station asset not primed: ${faction}`);
  }
  const template = templates.get(`${faction}:lod0`);
  const sharedMats = materialSets.get(faction);

  let out;
  withoutGlobalRandom(() => {
    const group = new THREE.Group();
    group.name = `${faction}-station`;
    group.userData.glbStation = true;
    group.userData.stationFaction = faction;
    group.userData.systemSeed = hashSystemId(systemId);

    const emissiveMat = makeInstanceEmissiveMaterial(faction, sharedMats);
    const { staticHolder, ringHolder, ringY, beaconY, beaconPos } = extractPartsFromTemplate(template, sharedMats, emissiveMat);

    const staticLod = new THREE.LOD();
    staticLod.name = 'station-static-lod';
    staticLod.addLevel(staticHolder, 0, 0.1);
    // Deterministic per-system orientation & ring-phase dressing for multi-system
    // frontier factions (independent & hollow). Only apply cardinal static yaw
    // to non-mega stations; unified mega-stations keep their +X docking canyon
    // aligned with +X (PHY.STATION_BAY_OFFSET_X and station-mega.js runway strobes).
    if (!isMegaGlbFaction(faction) && (faction === 'independent' || faction === 'hollow') && typeof systemId === 'string' && systemId !== faction) {
      const seed = group.userData.systemSeed;
      staticLod.rotation.y = (seed & 3) * (Math.PI * 0.5);
    }
    group.add(staticLod);

    // Exactly ONE direct Group child on `group`: the spinning ringGroup.
    const ringGroup = new THREE.Group();
    ringGroup.name = 'station-ring-group';
    ringGroup.position.y = ringY;
    if ((faction === 'independent' || faction === 'hollow') && typeof systemId === 'string' && systemId !== faction) {
      ringGroup.rotation.y = (((group.userData.systemSeed >>> 8) & 0xff) / 256) * Math.PI * 2;
    }
    const ringLod = new THREE.LOD();
    ringLod.name = 'station-ring-lod';
    ringLod.addLevel(ringHolder, 0, 0.1);
    ringGroup.add(ringLod);
    group.add(ringGroup);

    const rec = {
      faction,
      staticLod,
      ringLod,
      emissiveMat,
      loadedLods: new Set(['lod0']),
      released: false,
    };
    if (!activeInstances.has(faction)) activeInstances.set(faction, new Set());
    activeInstances.get(faction).add(rec);

    const release = () => {
      if (rec.released) return;
      rec.released = true;
      const bucket = activeInstances.get(faction);
      bucket?.delete(rec);
      if (bucket?.size === 0) activeInstances.delete(faction);
    };

    const updateLod = (camera) => {
      if (!camera?.isPerspectiveCamera) return;
      staticLod.update(camera);
      ringLod.update(camera);
    };

    const baseCol = getOrBuildTemplateCollider(faction, template);
    const collider = {
      position: group.position,
      scale: 1,
      staticBvh: baseCol.staticBvh,
      ringBvh: baseCol.ringBvh,
      ringY: baseCol.ringY,
      outerRadius: baseCol.outerRadius,
      staticGroup: staticLod,
      ringGroup,
    };

    out = {
      group,
      ringGroup,
      collider,
      lightMat: emissiveMat,
      beaconY,
      beaconPos,
      updateLod,
      release,
    };
  });

  attachLowerLods(faction);
  return out;
}
