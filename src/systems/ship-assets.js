import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  SWIM_IDLE_HZ,
  SWIM_CRUISE_HZ,
  cadenceFor,
  classCruise,
} from '../game/living-cadence.js';
import { gaitFor } from '../game/living-gait.js';
import { styleFor } from '../game/faction-style.js';
import { CLASS_RENDER_SCALE, scaleFor } from '../game/ship-scale.js';
import { buildBvhFromMeshes, buildHullProbes } from '../game/mesh-bvh.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { attachThruster, updateThruster, releaseThruster, driveSockets } from './thruster-fx.js';
import { createMechanicalShip, hasMechanicalRig } from './mechanical-ships.js';

export { SWIM_IDLE_HZ, SWIM_CRUISE_HZ };

export const NPC_FACTIONS = Object.freeze([
  'veridian', 'ferrous', 'freehold', 'redledger', 'gilded', 'beautiful',
  'unknowables', 'assembly', 'congregation', 'lamplighter', 'independent', 'hollow',
]);
export const NPC_CLASSES = Object.freeze(['light', 'ace', 'cutter', 'heavy', 'frigate', 'freighter']);

const ASSET_ROOT = '/assets/ships';
const MATERIAL_ROOT = `${ASSET_ROOT}/materials`;
const FALLBACK_FACTION = 'independent';
const FALLBACK_CLASS = 'light';
const templatePromises = new Map();
const materialPromises = new Map();
const templates = new Map();
const templateColliders = new Map();
const materialSets = new Map();
const instances = new Map();

// Disk inventory. The old Unknowables GLBs remain available to the asset
// tools, but the game builds their animated fields without a GLB or atlas.
export const NPC_SHIP_ASSETS = Object.freeze(Object.fromEntries(
  NPC_FACTIONS.flatMap((faction) => NPC_CLASSES.map((classKey) => {
    const lods = classKey === 'freighter' ? ['lod0', 'lod1', 'lod2', 'lod3'] : ['lod0', 'lod1', 'lod2'];
    return [`${faction}:${classKey}`, Object.freeze({
      lods: Object.freeze(lods.map((lod) => `${ASSET_ROOT}/${faction}/${classKey}/${lod}.glb`)),
      materials: Object.freeze({
        trader: `${MATERIAL_ROOT}/${faction}/trader`,
        pirate: `${MATERIAL_ROOT}/${faction}/pirate`,
      }),
      engineNode: 'RIMWARD_ENGINE_GLOW',
      idleClip: faction === 'beautiful' || faction === 'unknowables' ? 'idle' : null,
    })];
  })),
));

let assetFileReader = null;
const glowGeometry = new THREE.SphereGeometry(1, 12, 8);
const flareMaterials = new Map();
let renderer = null;
let ktx2Loader = null;

// Soft Fresnel-faded additive flare for mechanical drive cores (RIMWARD_ENGINE_GLOW).
// A flat-colored MeshBasicMaterial sphere against black space reads as a solid
// hard-edged ball; weighting by |n·v|^2.4 melts the silhouette smoothly into
// space and lifts the center toward incandescent white-hot. Shared per faction.
const FLARE_VERTEX = /* glsl */ `
varying float vFacing;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  vec3 n = normalize(transformedNormal);
  vec3 v = normalize(-mvPosition.xyz);
  vFacing = abs(dot(n, v));
}
`;
const FLARE_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vFacing;
void main() {
  // MSAA can extrapolate vFacing above 1 at triangle edges. The powers
  // below would turn a single outlier into a bright bloom flash (#530).
  float f = clamp(vFacing, 0.001, 1.0);
  float halo = pow(f, 2.4);
  float hot = pow(f, 5.0);
  vec3 col = mix(uColor, vec3(1.0), hot * 0.72) * (halo * 1.85);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

function engineFlareMaterial(faction) {
  let mat = flareMaterials.get(faction);
  if (!mat) {
    // Scene/material construction calls THREE.MathUtils.generateUUID() (which
    // reads Math.random). Scope it so the seeded world/boot RNG stream stays
    // byte-identical regardless of when a faction's flare is first cached.
    withoutGlobalRandom(() => {
      const st = styleFor(faction);
      mat = new THREE.ShaderMaterial({
        name: `RIMWARD_ENGINE_FLARE:${faction}`,
        vertexShader: FLARE_VERTEX,
        fragmentShader: FLARE_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(st.glow) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      flareMaterials.set(faction, mat);
    });
  }
  return mat;
}

// The six authored strokes are baked into the GLBs as two harmonics, including
// the normal changes. The gait controls add effort along each anatomical axis
// at speed while leaving the authored idle poses intact.
const SWIM_PROGRAM_KEY = 'rimward-beautiful-swim-gait-harmonics';
const TAU = Math.PI * 2;

function makeSwimUniforms() {
  return {
    uSwimHz: { value: 0 },
    uSwimPhase: { value: 0 },
    uSwimAmp: { value: 0 },
    uSwimSweep: { value: 1 },
    uSwimSpineX: { value: 1 },
    uSwimFlapY: { value: 1 },
    uSwimKickZ: { value: 1 },
    uSwimRadial: { value: 0 },
    uStroke: { value: new THREE.Vector4(0, 0, 0, 0) },
    uSheen: { value: new THREE.Color() },
  };
}

function injectSwim(uniforms) {
  return (shader) => {
    Object.assign(shader.uniforms, uniforms);
    // GLTFLoader lowercases application-specific attributes. Position deltas
    // use quarter-length units in normalized mesh space, normal deltas use 2.
    shader.vertexShader = /* glsl */ `
attribute vec4 _wave0, _wave1, _wave2, _wave3, _wave4, _wave5, _lumen;
uniform vec4 uStroke;
uniform float uSwimPhase;
uniform float uSwimAmp;
uniform float uSwimSweep;
uniform float uSwimSpineX;
uniform float uSwimFlapY;
uniform float uSwimKickZ;
uniform float uSwimRadial;
varying vec4 vLumen;
` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
vec3 effort = vec3(uSwimSpineX, uSwimFlapY * uSwimSweep, uSwimKickZ);
objectNormal += 2.0 * effort * vec3(dot(_wave3, uStroke), dot(_wave4, uStroke), dot(_wave5, uStroke));`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
float flap = dot(_wave1, uStroke) * uSwimFlapY;
transformed += 0.25 * vec3(dot(_wave0, uStroke) * uSwimSpineX,
                          flap * uSwimSweep, dot(_wave2, uStroke) * uSwimKickZ);
transformed.xy *= 1.0 + uSwimRadial * uStroke.y;
float wave = 0.5 + 0.5 * cos(uSwimPhase - 6.2831853 * _lumen.w);
vLumen = vec4(2.0 * _lumen.rgb, mix(0.5, wave, min(1.0, uSwimAmp)));`);
    shader.fragmentShader = /* glsl */ `
varying vec4 vLumen;
uniform vec3 uSheen;
` + shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
float glint = pow(max(vLumen.w, 0.0), 5.0);
totalEmissiveRadiance = vLumen.rgb * (0.69 + 1.16 * glint)
  + uSheen * glint * 0.14 * diffuseColor.b;`);
  };
}

function cloneSwimMaterials(materials, uniforms, privateMaterials) {
  const compile = injectSwim(uniforms);
  const wrap = (material) => {
    const cloned = material.clone();
    cloned.onBeforeCompile = compile;
    cloned.customProgramCacheKey = () => SWIM_PROGRAM_KEY;
    cloned.userData.swimUniforms = uniforms;
    cloned.needsUpdate = true;
    // Instance-owned clone: registered (even when this slot is never bound to
    // a mesh) so releaseShipAsset can dispose every private copy exactly once.
    privateMaterials?.add(cloned);
    return cloned;
  };
  return {
    hull: wrap(materials.hull),
    hullVC: wrap(materials.hullVC),
    emissive: wrap(materials.emissive),
    emissiveVC: wrap(materials.emissiveVC),
    field: wrap(materials.field),
    fieldVC: wrap(materials.fieldVC),
  };
}

function materialsForInstance(materials, swimUniforms, privateMaterials) {
  return swimUniforms ? cloneSwimMaterials(materials, swimUniforms, privateMaterials) : materials;
}

function canonicalFaction(faction) {
  return NPC_FACTIONS.includes(faction) ? faction : FALLBACK_FACTION;
}

function canonicalClass(classKey) {
  return NPC_CLASSES.includes(classKey) ? classKey : FALLBACK_CLASS;
}

function canonicalRole(role) {
  return role === 'pirate' ? 'pirate' : 'trader';
}

function templateKey(faction, classKey) {
  return `${canonicalFaction(faction)}:${canonicalClass(classKey)}`;
}

function materialKey(faction, role, classKey) {
  const resolvedFaction = canonicalFaction(faction);
  const membrane = resolvedFaction === 'beautiful' && canonicalClass(classKey) === 'frigate';
  return `${resolvedFaction}:${canonicalRole(role)}${membrane ? ':membrane' : ''}`;
}

export function getSharedKtx2Loader(targetRenderer = renderer) {
  if (!ktx2Loader) {
    ktx2Loader = new KTX2Loader().setTranscoderPath('/assets/basis/');
  }
  const activeRenderer = targetRenderer || renderer;
  if (activeRenderer) ktx2Loader.detectSupport(activeRenderer);
  return ktx2Loader;
}

function ensureLoader() {
  return new GLTFLoader().setKTX2Loader(getSharedKtx2Loader()).setMeshoptDecoder(MeshoptDecoder);
}

// Per-faction physical hull PBR profiles calibrated for the 360-degree HDR
// space-studio PMREM. The baked KTX2 ORM maps are legacy-capped at plastic
// metalness (<0.27) and matte roughness (~0.65) from before an environment map
// existed; the hull PBR hook remaps those texture channels into real metallic
// and ceramic ranges while adding subtle tri-planar plate seams & brushed grain.
const HULL_PBR_PROFILES = Object.freeze({
  ferrous:      { metalMin: 0.56, metalMax: 0.86, roughMin: 0.28, roughMax: 0.54, clearcoat: 0.16, clearcoatRough: 0.34, grain: 0.055 },
  gilded:       { metalMin: 0.46, metalMax: 0.84, roughMin: 0.16, roughMax: 0.36, clearcoat: 0.62, clearcoatRough: 0.16, grain: 0.03 },
  veridian:     { metalMin: 0.50, metalMax: 0.80, roughMin: 0.24, roughMax: 0.44, clearcoat: 0.30, clearcoatRough: 0.24, grain: 0.035 },
  redledger:    { metalMin: 0.52, metalMax: 0.82, roughMin: 0.32, roughMax: 0.60, clearcoat: 0.12, clearcoatRough: 0.44, grain: 0.065 },
  freehold:     { metalMin: 0.34, metalMax: 0.68, roughMin: 0.34, roughMax: 0.62, clearcoat: 0.10, clearcoatRough: 0.46, grain: 0.06 },
  assembly:     { metalMin: 0.36, metalMax: 0.72, roughMin: 0.28, roughMax: 0.52, clearcoat: 0.22, clearcoatRough: 0.28, grain: 0.048 },
  congregation: { metalMin: 0.44, metalMax: 0.78, roughMin: 0.24, roughMax: 0.46, clearcoat: 0.36, clearcoatRough: 0.22, grain: 0.04 },
  lamplighter:  { metalMin: 0.46, metalMax: 0.78, roughMin: 0.34, roughMax: 0.58, clearcoat: 0.12, clearcoatRough: 0.40, grain: 0.06 },
  independent:  { metalMin: 0.38, metalMax: 0.70, roughMin: 0.34, roughMax: 0.60, clearcoat: 0.14, clearcoatRough: 0.40, grain: 0.055 },
  hollow:       { metalMin: 0.40, metalMax: 0.72, roughMin: 0.32, roughMax: 0.58, clearcoat: 0.16, clearcoatRough: 0.38, grain: 0.05 },
  unknowables:  { metalMin: 0.55, metalMax: 0.85, roughMin: 0.20, roughMax: 0.40, clearcoat: 0.45, clearcoatRough: 0.18, grain: 0.025 },
});

const HULL_PBR_PROGRAM_KEY = 'rimward-hull-pbr-microdetail-v1';

function applyHullPbrEnhancement(material, faction) {
  const prof = Object.hasOwn(HULL_PBR_PROFILES, faction)
    ? HULL_PBR_PROFILES[faction]
    : HULL_PBR_PROFILES.independent;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHullMetalRange = { value: new THREE.Vector2(prof.metalMin, prof.metalMax) };
    shader.uniforms.uHullRoughRange = { value: new THREE.Vector2(prof.roughMin, prof.roughMax) };
    shader.uniforms.uHullGrain = { value: prof.grain };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vHullObjPos;\nvarying vec3 vHullObjNorm;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvHullObjPos = position;\nvHullObjNorm = normalize(normal);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec2 uHullMetalRange;
uniform vec2 uHullRoughRange;
uniform float uHullGrain;
varying vec3 vHullObjPos;
varying vec3 vHullObjNorm;

float rwHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 rwPanelDetail(vec2 uv) {
  // Subtle multi-plate hull panel grid + per-panel tone & brushed-metal grain.
  vec2 cell = floor(uv * 1.15);
  vec2 f = fract(uv * 1.15);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float seam = 1.0 - smoothstep(0.012, 0.034, edge);
  float plateTone = (rwHash21(cell) - 0.5) * 2.0;
  float brush = (rwHash21(floor(vec2(uv.x * 26.0, uv.y * 5.0))) - 0.5) * 2.0;
  return vec2(seam, plateTone * 0.65 + brush * 0.35);
}
vec2 rwTriplanarHull(vec3 p, vec3 n) {
  vec3 a = abs(n);
  vec3 a2 = a * a;
  vec3 w = a2 * a2 * a2;
  w /= max(w.x + w.y + w.z, 1e-4);
  vec2 dx = rwPanelDetail(p.zy);
  vec2 dy = rwPanelDetail(p.xz);
  vec2 dz = rwPanelDetail(p.xy);
  return dx * w.x + dy * w.y + dz * w.z;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 rwHullDet = rwTriplanarHull(vHullObjPos, normalize(vHullObjNorm));
        float rwSeam = rwHullDet.x;
        float rwVar = rwHullDet.y;
        diffuseColor.rgb *= (1.0 + rwVar * uHullGrain - rwSeam * 0.14);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          // Remap legacy matte ORM roughness (~0.45..0.80) into real metallic/ceramic range.
          float normR = clamp((roughnessFactor - 0.42) / 0.38, 0.0, 1.0);
          float baseR = mix(uHullRoughRange.x, uHullRoughRange.y, normR);
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            float vcLuma = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
            // Dark recessed parts read rougher/grittier; bright armor/trim stays crisper.
            baseR += (1.0 - smoothstep(0.08, 0.45, vcLuma)) * 0.16;
          #endif
          roughnessFactor = clamp(baseR - rwVar * (uHullGrain * 1.1) + rwSeam * 0.18, 0.12, 0.92);
        }`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        {
          // Remap legacy low ORM metalness (~0.04..0.28) into faction metalness range.
          float normM = clamp((metalnessFactor - 0.04) / 0.24, 0.0, 1.0);
          float baseM = mix(uHullMetalRange.x, uHullMetalRange.y, normM);
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            float vcLumaM = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
            baseM *= mix(0.68, 1.0, smoothstep(0.06, 0.35, vcLumaM));
          #endif
          metalnessFactor = clamp(baseM * (1.0 - rwSeam * 0.45), 0.05, 0.95);
        }`,
      );
  };
  material.customProgramCacheKey = () => HULL_PBR_PROGRAM_KEY;
}

function texture(path, color) {
  if (assetFileReader) return Promise.resolve(null);
  return ktx2Loader.loadAsync(path).then((value) => {
    // three.js requires NoColorSpace for non-colour data (normal, ORM); only
    // base colour and emissive carry an sRGB transfer function.
    // https://threejs.org/docs/pages/MeshStandardMaterial.html
    value.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    value.flipY = false;
    value.wrapS = THREE.RepeatWrapping;
    value.wrapT = THREE.RepeatWrapping;
    if (renderer?.capabilities?.getMaxAnisotropy) {
      value.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    }
    return value;
  });
}

function loadMaterials(faction, role, classKey) {
  const key = materialKey(faction, role, classKey);
  if (!materialPromises.has(key)) {
    const [resolvedFaction, resolvedRole, surface] = key.split(':');
    if (hasMechanicalRig(resolvedFaction)) {
      // The new hulls carry their own colours and PBR finish instead of
      // addressing the legacy trader and pirate texture atlases.
      const set = { bindRig: (spec) => createMechanicalShip(spec, resolvedFaction, resolvedRole) };
      materialSets.set(key, set);
      materialPromises.set(key, Promise.resolve(set));
      return materialPromises.get(key);
    }
    const tissue = resolvedFaction === 'beautiful';
    const membrane = surface === 'membrane';
    const path = `${MATERIAL_ROOT}/${resolvedFaction}/${resolvedRole}`;
    const maps = assetFileReader || tissue
      ? Promise.resolve([null, null, null, null])
      : Promise.all([
        texture(`${path}/basecolor.ktx2`, true),
        texture(`${path}/normal.ktx2`, false),
        texture(`${path}/orm.ktx2`, false),
        texture(`${path}/emissive.ktx2`, true),
      ]);
    materialPromises.set(key, maps.then(([map, normalMap, ormMap, emissiveMap]) => {
      // Match the approved review's soft tissue finish. Do not multiply its
      // baked pigment by the old striped atlas or add full-body vein emission.
      const prof = Object.hasOwn(HULL_PBR_PROFILES, resolvedFaction)
        ? HULL_PBR_PROFILES[resolvedFaction]
        : HULL_PBR_PROFILES.independent;
      const hull = tissue ? new THREE.MeshPhysicalMaterial({
        name: `RIMWARD_HULL:${key}`,
        color: 0xffffff,
        metalness: 0.14,
        roughness: 0.37,
        transmission: membrane ? 0.32 : 0,
        thickness: membrane ? 0.3 : 0,
        side: THREE.DoubleSide,
      }) : new THREE.MeshPhysicalMaterial({
        name: `RIMWARD_HULL:${key}`,
        map,
        normalMap,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughnessMap: ormMap,
        metalnessMap: ormMap,
        roughness: 1,
        metalness: 1,
        clearcoat: prof.clearcoat,
        clearcoatRoughness: prof.clearcoatRough,
        color: 0xffffff,
      });
      if (!tissue) applyHullPbrEnhancement(hull, resolvedFaction);
      const emissive = new THREE.MeshStandardMaterial({
        name: `RIMWARD_EMISSIVE:${key}`,
        emissive: 0xffffff,
        emissiveMap,
        emissiveIntensity: tissue ? 1 : 2.8,
        side: tissue ? THREE.DoubleSide : THREE.FrontSide,
        roughness: tissue ? 0.3 : 0.42,
        metalness: tissue ? 0.06 : 0.15,
      });
      const field = new THREE.MeshBasicMaterial({
        name: `RIMWARD_FIELD:${key}`,
        color: 0xffffff,
        map: emissiveMap,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const hullVC = hull.clone();
      hullVC.vertexColors = true;
      const emissiveVC = emissive.clone();
      emissiveVC.vertexColors = true;
      const fieldVC = field.clone();
      fieldVC.vertexColors = true;
      // Beautiful swim inject is per instance (cloneSwimMaterials). Shared
      // materials stay static so one NPC's speed cannot drive the fleet.
      const set = { hull, hullVC, emissive, emissiveVC, field, fieldVC };
      materialSets.set(key, set);
      return set;
    }));
  }
  return materialPromises.get(key);
}

function assertSelfContainedGlb(bytes, path) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546C67 || view.getUint32(4, true) !== 2) {
    throw new Error(`Invalid GLB asset: ${path}`);
  }
  let offset = 12;
  let json = null;
  while (offset + 8 <= bytes.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + length > bytes.byteLength) throw new Error(`Truncated GLB asset: ${path}`);
    if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(bytes.subarray(offset, offset + length)));
    offset += length;
  }
  if (!json) throw new Error(`GLB JSON chunk missing: ${path}`);
  if (json.buffers?.some((buffer) => typeof buffer.uri === 'string') || json.images?.some((image) => typeof image.uri === 'string')) {
    throw new Error(`External GLB resource is not allowed in asset tests: ${path}`);
  }
}

async function loadTemplate(faction, classKey, lod) {
  const key = `${templateKey(faction, classKey)}:${lod}`;
  if (!templatePromises.has(key)) {
    const [resolvedFaction, resolvedClass] = templateKey(faction, classKey).split(':');
    const path = `${ASSET_ROOT}/${resolvedFaction}/${resolvedClass}/${lod}.glb`;
    const loader = ensureLoader();
    const request = assetFileReader
      ? assetFileReader(path).then((data) => {
        const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
        assertSelfContainedGlb(bytes, path);
        return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), `${ASSET_ROOT}/${resolvedFaction}/${resolvedClass}/`);
      })
      : loader.loadAsync(path);
    templatePromises.set(key, request.then((template) => {
      templates.set(key, template);
      const renderScale = CLASS_RENDER_SCALE[resolvedClass] ?? 1;
      if (renderScale !== 1) {
        const scaledGeos = new Set();
        template.scene.traverse((node) => {
          if (node !== template.scene && node.position) {
            node.position.multiplyScalar(renderScale);
          }
          if (node.isMesh && node.geometry && !scaledGeos.has(node.geometry)) {
            scaledGeos.add(node.geometry);
            // Keep the quantized rest shape and its packed displacements
            // in the same local frame, including the smaller Spore-Ark.
            if (resolvedFaction === 'beautiful' || hasMechanicalRig(resolvedFaction)) node.scale.multiplyScalar(renderScale);
            else node.geometry.scale(renderScale, renderScale, renderScale);
          }
        });
      }
      if (hasMechanicalRig(resolvedFaction)) {
        // Rigged ships use the third mesh for windows. Keep empty drive
        // sockets on the template, outside the tree cloned for each LOD.
        template.flareSocket = removeEngineNode(template.scene);
        template.flareSocket.scale.multiplyScalar(renderScale);
        if (template.flareSocket.userData.sockets) {
          const meshScale = template.scene.getObjectByName('RIMWARD_HULL').scale.x;
          template.drives = driveSockets(template.flareSocket, renderScale, meshScale);
        }
      }
      if (resolvedFaction === 'beautiful') {
        // Bind the authored idle roll to the shared visual parent. Its phase
        // then survives LOD switches and never rotates the simulation root.
        const idle = template.animations.find((clip) => clip.name === 'idle');
        for (const track of idle?.tracks ?? []) {
          if (track.name === 'RIMWARD_SHIP_ROOT.quaternion') track.name = '.quaternion';
        }
      }
      return template;
    }));
  }
  return templatePromises.get(key);
}

function bindMaterials(root, materials, mechanical) {
  root.traverse((object) => {
    if (!object.isMesh) return;
    const material = Array.isArray(object.material) ? object.material[0] : object.material;
    const hasVC = !!object.geometry?.attributes.color;
    if (material?.name === 'RIMWARD_HULL') object.material = hasVC ? materials.hullVC : materials.hull;
    else if (material?.name === 'RIMWARD_EMISSIVE') object.material = hasVC ? materials.emissiveVC : materials.emissive;
    else if (material?.name === 'RIMWARD_FIELD') object.material = hasVC ? materials.fieldVC : materials.field;
    else if (material?.name === 'RIMWARD_GLASS') object.material = materials.glassVC;
    mechanical?.bindBounds(object);
  });
}

function removeEngineNode(root) {
  const engine = root.getObjectByName('RIMWARD_ENGINE_GLOW');
  if (engine?.parent) engine.parent.remove(engine);
  return engine;
}

function proxyFor(bounds) {
  const size = bounds.getSize(new THREE.Vector3());
  return {
    rx: Math.max(size.x * 0.62, 0.1),
    ry: Math.max(size.y * 0.62, 0.1),
    halfLen: Math.max(size.z * 0.67 - Math.max(size.x * 0.62, size.y * 0.62), 0.1),
  };
}

function isUnderEngineGlow(node) {
  let cur = node;
  while (cur) {
    if (cur.name === 'RIMWARD_ENGINE_GLOW') return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Per-template cached 3D triangle-mesh BVH + tight multi-sphere hull probes.
 * Built lazily on first close proximity so priming 12+ ship classes on system
 * boot adds zero startup frame stutter while giving exact hull-mesh collision.
 */
function getOrBuildShipTemplateCollider(faction, classKey, template) {
  const key = `${faction}:${classKey}`;
  const cached = templateColliders.get(key);
  if (cached) return cached;

  template.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(template.scene);
  const mx = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), 0.5);
  const my = Math.max(Math.abs(box.min.y), Math.abs(box.max.y), 0.5);
  const mz = Math.max(Math.abs(box.min.z), Math.abs(box.max.z), 0.5);

  const entry = {
    built: false,
    bvh: null,
    probes: null,
    outerRadius: Math.hypot(mx, my, mz),
    ensure() {
      if (entry.built) return entry;
      entry.built = true;
      template.scene.updateMatrixWorld(true);
      const invRoot = template.scene.matrixWorld.clone().invert();
      const hullMeshes = [];
      const fallbackMeshes = [];
      template.scene.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
        if (isUnderEngineGlow(obj)) return;
        const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const mName = mat?.name || '';
        const nName = obj.name || '';
        if (
          nName === 'RIMWARD_HULL'
          || mName === 'RIMWARD_HULL'
          || mName === 'RIMWARD_FIELD'
        ) {
          hullMeshes.push(obj);
        } else if (nName !== 'RIMWARD_EMISSIVE' && mName !== 'RIMWARD_EMISSIVE') {
          fallbackMeshes.push(obj);
        }
      });
      const chosen = hullMeshes.length > 0 ? hullMeshes : fallbackMeshes;
      const bvh = buildBvhFromMeshes(chosen, invRoot);
      entry.bvh = bvh;
      entry.probes = bvh ? buildHullProbes(bvh) : null;
      if (bvh && bvh.verts && bvh.verts.length >= 3) {
        let maxR2 = 0;
        const verts = bvh.verts;
        for (let i = 0; i < verts.length; i += 3) {
          const r2 = verts[i] * verts[i] + verts[i + 1] * verts[i + 1] + verts[i + 2] * verts[i + 2];
          if (r2 > maxR2) maxR2 = r2;
        }
        if (maxR2 > 0) entry.outerRadius = Math.sqrt(maxR2);
      }
      return entry;
    },
  };
  templateColliders.set(key, entry);
  return entry;
}

const LOD_PIXEL_BANDS = [Infinity, 240, 80, 24];

function addLevel(instance, lod, template, materials) {
  const visual = cloneSkinned(template.scene);
  const { mechanical, swimUniforms, privateMaterials } = instance.userData;
  bindMaterials(visual, mechanical?.materials ?? materialsForInstance(materials, swimUniforms, privateMaterials), mechanical);
  removeEngineNode(visual);
  // THREE.LOD inserts by distance. An earlier level may have already been
  // projected to camera units by the time a second download completes.
  let distance = lod.distance;
  if (mechanical) {
    visual.userData.lodIndex = lod.distance;
    if (mechanical.diameterPixels) distance = mechanical.diameterPixels / LOD_PIXEL_BANDS[lod.distance];
  }
  instance.userData.lod.addLevel(visual, distance, lod.hysteresis);
}

function updateDistanceBands(instance, camera) {
  const lod = instance.userData.lod;
  const radius = instance.userData.radius;
  if (!camera?.isPerspectiveCamera || !radius) return;
  const pixelsPerUnit = window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
  const mechanical = instance.userData.mechanical;
  const diameterPixels = radius * 2 * pixelsPerUnit;
  if (mechanical) mechanical.diameterPixels = diameterPixels;
  for (let i = 1; i < lod.levels.length; i++) {
    const level = lod.levels[i];
    level.distance = diameterPixels / LOD_PIXEL_BANDS[mechanical ? level.object.userData.lodIndex : i];
  }
}

function attachLowerLods(faction, classKey, role) {
  const key = `${templateKey(faction, classKey)}:${canonicalRole(role)}`;
  const active = instances.get(key);
  if (!active) return;
  const lodNames = canonicalClass(classKey) === 'freighter' ? ['lod1', 'lod2', 'lod3'] : ['lod1', 'lod2'];
  for (const lodName of lodNames) {
    Promise.all([loadTemplate(faction, classKey, lodName), loadMaterials(faction, role, classKey)]).then(([template, materials]) => {
      for (const instance of active) {
        if (!instance.parent || instance.userData.released || instance.userData.loadedLods?.has(lodName)) continue;
        const level = lodName === 'lod1' ? { distance: 1, hysteresis: 0.1 } : lodName === 'lod2' ? { distance: 2, hysteresis: 0.1 } : { distance: 3, hysteresis: 0.1 };
        addLevel(instance, level, template, materials);
        instance.userData.loadedLods.add(lodName);
      }
    }).catch((error) => console.error(`Ship LOD load failed for ${key}:${lodName}`, error));
  }
}

// The review sculpts have a ten-unit major axis. Bank the narrow fields
// around their travel axis and fit the wider orbits to the class charter.
// These are presentation transforms only. Nothing rotates the flight root.
const FIELD_FIT = {
  light: { beam: 1.035 },
  ace: { beam: 1.1 },
  cutter: { bank: -34 },
  heavy: { length: 1.19 },
  frigate: { bank: -6, beam: 1.03 },
  freighter: { beam: 1.16 },
};

// Give each Three construction its own UUID stream without drawing from
// the simulation. A fixed seed would give sibling ships identical UUIDs.
let fieldSeed = 0x4649454c;
let mechanicalFlareSeed = 0x464c4152;

function primeField(classKey) {
  const key = `unknowables:${classKey}:field`;
  if (!templatePromises.has(key)) {
    const task = import('./unknowable-fields.js').then(({ prepareUnknowableField, createUnknowableField, fieldBounds }) => {
      const count = classKey === 'freighter' ? 4 : 3;
      withoutGlobalRandom(() => {
        for (let i = 0; i < count; i++) prepareUnknowableField(classKey, i);
      }, ++fieldSeed);
      // A test-reader reset can invalidate an outstanding async prime.
      if (templatePromises.get(key) === task) templates.set(key, { count, createUnknowableField, fieldBounds });
    });
    templatePromises.set(key, task);
  }
  return templatePromises.get(key);
}

function buildField(classKey, role, template) {
  const root = new THREE.Group();
  root.name = 'npc-ship-asset';
  const lod = new THREE.LOD();
  const glow = new THREE.Group();
  glow.name = 'engine-effect';
  root.add(lod, glow);

  const time = { value: 0 };
  const power = { value: 1 };
  const privateMaterials = new Set();
  const loadedLods = new Set();
  const { bank = 0, length = 1, beam = 1 } = FIELD_FIT[classKey];
  const scale = scaleFor(classKey).target / 10;
  for (let i = 0; i < template.count; i++) {
    const field = template.createUnknowableField(classKey, i, time, power, role === 'pirate');
    field.rotateZ(THREE.MathUtils.degToRad(bank));
    field.scale.set(beam * scale, scale, length * scale);
    field.traverse((child) => {
      if (child.material) privateMaterials.add(child.material);
    });
    field.visible = i === 0;
    lod.addLevel(field, i, 0.1);
    loadedLods.add(`lod${i}`);
  }
  template.bounds ??= template.fieldBounds(lod.levels[0].object);
  Object.assign(root.userData, {
    classKey, glow, lod, shipVisual: lod, loadedLods, privateMaterials,
    field: { time, power },
    proxy: proxyFor(template.bounds),
    radius: template.bounds.getBoundingSphere(new THREE.Sphere()).radius,
  });
  return root;
}

/** Configure KTX2 decoding for a renderer before its first NPC asset load. */
export function configureShipAssets(nextRenderer) {
  renderer = nextRenderer;
  if (ktx2Loader) ktx2Loader.detectSupport(renderer);
}

/**
 * Configure an injected binary reader for Node asset-contract tests.
 * Production callers must leave this unset, so all runtime asset fetches use
 * the browser GLTFLoader and KTX2Loader paths.
 */
export function configureShipAssetFileReader(nextReader = null) {
  instances.clear();
  assetFileReader = nextReader;
  templatePromises.clear();
  materialPromises.clear();
  templates.clear();
  templateColliders.clear();
  materialSets.clear();
}

/** Prime the shared visual resources without creating a placeholder. */
export async function primeShipAsset(faction, classKey, role = 'trader') {
  if (faction === 'unknowables') return primeField(canonicalClass(classKey));
  await Promise.all([loadTemplate(faction, classKey, 'lod0'), loadMaterials(faction, role, classKey)]);
  attachLowerLods(faction, classKey, role);
}

export function isShipAssetReady(faction, classKey, role = 'trader') {
  if (faction === 'unknowables') return templates.has(`unknowables:${canonicalClass(classKey)}:field`);
  return templates.has(`${templateKey(faction, classKey)}:lod0`) && materialSets.has(materialKey(faction, role, classKey));
}

/** Build a new NPC visual synchronously after primeShipAsset resolves. */
export function buildShipAsset(classKey, faction, role = 'trader') {
  const resolvedFaction = canonicalFaction(faction);
  const resolvedClass = canonicalClass(classKey);
  const resolvedRole = canonicalRole(role);
  if (resolvedFaction === 'unknowables') {
    const field = templates.get(`unknowables:${resolvedClass}:field`);
    if (!field) throw new Error(`NPC asset not primed: ${resolvedFaction}:${resolvedClass}:${resolvedRole}`);
    return withoutGlobalRandom(() => buildField(resolvedClass, resolvedRole, field), ++fieldSeed);
  }
  const template = templates.get(`${resolvedFaction}:${resolvedClass}:lod0`);
  const resolvedMaterials = materialSets.get(materialKey(resolvedFaction, resolvedRole, resolvedClass));
  if (!template || !resolvedMaterials) throw new Error(`NPC asset not primed: ${resolvedFaction}:${resolvedClass}:${resolvedRole}`);
  const root = new THREE.Group();
  root.name = 'npc-ship-asset';
  const lod = new THREE.LOD();
  const visual = cloneSkinned(template.scene);
  const swimUniforms = resolvedFaction === 'beautiful' ? makeSwimUniforms() : null;
  if (swimUniforms) swimUniforms.uSheen.value.setHex(visual.getObjectByName('RIMWARD_SHIP_ROOT').userData.tint);
  // Beautiful clones its swim materials per LOD level so each ship owns its
  // uniforms; the set lets releaseShipAsset free every clone, bound or not.
  const mechanical = resolvedMaterials.bindRig
    ? resolvedMaterials.bindRig(visual.getObjectByName('RIMWARD_SHIP_ROOT').userData.rig)
    : null;
  const privateMaterials = mechanical
    ? new Set(Object.values(mechanical.materials))
    : swimUniforms ? new Set() : null;
  const boundMaterials = mechanical?.materials ?? materialsForInstance(resolvedMaterials, swimUniforms, privateMaterials);
  bindMaterials(visual, boundMaterials, mechanical);
  const engine = removeEngineNode(visual);
  lod.addLevel(visual, 0, 0.1);
  root.add(lod);
  const glow = new THREE.Group();
  glow.name = 'engine-effect';
  let bead = engine;
  if (engine) {
    // Beautiful Ones swim organically with no propulsion nozzle or glow pod;
    // keep the node in the glow group for contract parity, hidden from render.
    if (resolvedFaction === 'beautiful') {
      engine.material = engine.geometry?.attributes.color ? boundMaterials.fieldVC : boundMaterials.field;
      engine.visible = false;
    } else {
      engine.material = engineFlareMaterial(resolvedFaction);
    }
    glow.add(engine);
  } else if (mechanical) {
    const socket = template.flareSocket;
    const material = engineFlareMaterial(resolvedFaction);
    bead = withoutGlobalRandom(() => template.drives
      ? new THREE.InstancedMesh(glowGeometry, material, template.drives.sockets.length)
      : new THREE.Mesh(glowGeometry, material), ++mechanicalFlareSeed);
    bead.name = socket.name;
    // NPC drive signals scale the entire effect. Anchor that scale at the
    // nozzle so a brightening pulse cannot move the flare away from the hull.
    if (!template.drives) glow.position.copy(socket.position);
    bead.scale.copy(socket.scale);
    glow.add(bead);
  } else {
    bead = new THREE.Mesh(glowGeometry, engineFlareMaterial(resolvedFaction));
    if (resolvedFaction === 'beautiful') bead.visible = false;
    glow.add(bead);
  }
  root.add(glow);
  root.userData.proxy = proxyFor(new THREE.Box3().setFromObject(visual));
  root.userData.glow = glow;
  root.userData.shipVisual = lod;
  root.userData.lod = lod;
  root.userData.radius = new THREE.Box3().setFromObject(visual).getBoundingSphere(new THREE.Sphere()).radius;
  root.userData.loadedLods = new Set(['lod0']);
  root.userData.classKey = resolvedClass;
  const baseCol = getOrBuildShipTemplateCollider(resolvedFaction, resolvedClass, template);
  root.userData.collider = {
    position: root.position,
    quaternion: root.quaternion,
    scale: root.scale,
    scaleRef: null,
    scaleRef2: null,
    get bvh() { return baseCol.bvh; },
    get probes() { return baseCol.probes; },
    get outerRadius() { return baseCol.outerRadius; },
    ensure: baseCol.ensure,
  };
  if (mechanical) {
    root.userData.mechanical = mechanical;
    root.userData[resolvedFaction] = mechanical;
    root.userData.previewDirection = [-0.85, 0.42, -0.8];
    root.userData.privateMaterials = privateMaterials;
  }
  // Velocity-driven drive plume behind the flare (thruster-fx.js). Built hulls
  // only: the Beautiful Ones swim (no nozzle) and the Unknowables are light
  // fields (no hull), so attach is a no-op for both.
  attachThruster(root, resolvedFaction, resolvedClass, glow, bead, template.drives);
  const idle = template.animations.find((clip) => clip.name === 'idle');
  if (idle) {
    const mixer = new THREE.AnimationMixer(swimUniforms ? lod : visual);
    mixer.clipAction(idle).play();
    root.userData.mixer = mixer;
  }
  if (swimUniforms) {
    root.userData.swimUniforms = swimUniforms;
    root.userData.privateMaterials = privateMaterials;
    root.userData.swimPeriod = idle.duration;
    root.userData.swimPhase = Math.random() * TAU;
    // Keep the rest pose until the first visual update. Shipyard framing
    // and hull measurements during construction must not depend on phase.
    swimUniforms.uSwimHz.value = 1 / idle.duration;
  }
  const key = `${resolvedFaction}:${resolvedClass}:${resolvedRole}`;
  root.userData.assetInstanceKey = key;
  if (!instances.has(key)) instances.set(key, new Set());
  instances.get(key).add(root);
  attachLowerLods(resolvedFaction, resolvedClass, resolvedRole);
  return root;
}

/** Release a live ship: unregister it and dispose its instance-owned materials. */
export function releaseShipAsset(root) {
  root.userData.mixer?.stopAllAction();
  if (!root.userData.released) {
    root.userData.released = true;
    // Swim, mechanical rig and animated field materials are private. Shared geometries,
    // textures and cached base material sets stay alive for other ships.
    const privateMaterials = root.userData.privateMaterials;
    if (privateMaterials) {
      for (const material of privateMaterials) material.dispose();
      privateMaterials.clear();
    }
    releaseThruster(root); // plume materials are per instance too
  }
  const key = root.userData.assetInstanceKey;
  if (!key) return;
  const active = instances.get(key);
  active?.delete(root);
  if (active?.size === 0) instances.delete(key);
}

export function updateShipAsset(object, elapsed, reducedMotion = false, camera, speed) {
  const data = object.userData;
  if (data.mixer && !data.swimUniforms && !reducedMotion) data.mixer.setTime(elapsed);
  if (camera) {
    updateDistanceBands(object, camera);
    data.lod?.update(camera);
  }
  const rawBurn = data.burnIntensity;
  const burn = Number.isFinite(rawBurn) && rawBurn > 0 ? Math.min(rawBurn, 1) : 0;
  if (data.field) {
    // The drive signal modulates the whole field.
    // Freezing the clock also stops the moving cells and the shader currents.
    const field = data.field;
    if (Number.isFinite(elapsed)) {
      if (!reducedMotion) field.time.value += Math.max(0, elapsed - (field.last ?? 0));
      field.last = elapsed;
    }
    field.power.value = data.glow.visible ? data.glow.scale.x * (1 + 0.18 * burn) : 0.28;
    return;
  }
  data.mechanical?.update(elapsed, reducedMotion);
  updateThruster(object, speed, elapsed, reducedMotion, camera, burn);
  const u = data.swimUniforms;
  if (!u) return;
  const spd = Number.isFinite(speed) ? Math.max(speed, 0) : 0;
  const cruise = Math.min(spd / classCruise(data.classKey), 1);
  const hz = (1 + 0.7 * cruise) * (1 + 0.48 * burn) / data.swimPeriod;
  // Integrate cadence: changing throttle must not jump to elapsed * newHz.
  const dt = Math.max(0, elapsed - (data.swimTime ?? elapsed));
  data.swimTime = elapsed;
  if (!reducedMotion) data.swimPhase = (data.swimPhase + dt * TAU * hz) % TAU;
  const p = data.swimPhase;
  const gait = gaitFor(data.classKey);
  const effort = 0.08 * cruise + 0.28 * burn;
  u.uSwimHz.value = hz;
  u.uSwimPhase.value = p;
  u.uSwimAmp.value = reducedMotion ? 0 : 1;
  u.uSwimSweep.value = 1 + 0.08 * cruise * cadenceFor(data.classKey).sweepScale;
  u.uSwimSpineX.value = 1 + effort * gait.spineX;
  u.uSwimFlapY.value = 1 + 0.28 * burn * gait.flapY;
  u.uSwimKickZ.value = 1 + effort * gait.kickZ;
  u.uSwimRadial.value = 0.1 * effort * gait.radial;
  u.uStroke.value.set(Math.cos(p), Math.sin(p), Math.cos(2 * p), Math.sin(2 * p)).multiplyScalar(u.uSwimAmp.value);
  if (reducedMotion) data.lod.quaternion.identity();
  else data.mixer.setTime(data.swimPeriod * p / TAU);
}
