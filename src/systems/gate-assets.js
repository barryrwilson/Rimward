/**
 * Runtime GLB asset loader & PBR/HDR material pipeline for faction jump gates.
 *
 * Mirrors src/systems/station-assets.js & src/systems/ship-assets.js:
 *  - Loads Meshopt-compressed GLB LODs from /assets/gates/<faction>/lod{0,1,2}.glb
 *  - Reuses the faction KTX2 PBR material atlases from /assets/ships/materials/<faction>/trader
 *  - Applies megastructure tri-planar hull PBR micro-detail + HDR selective bloom emissives
 *  - Scales canonical 1x Blender sculpts (BORE = 30) by GATE_VISUAL_SCALE (4x -> BORE = 120)
 *  - Separates RIMWARD_SHUTTER_GROUP into a dedicated rotating THREE.Group child so
 *    gate.js spins the shutter around Z across all LODs with zero per-frame allocations
 *  - Marks shared template geometries & materials with userData.shared = true so
 *    gate.js rebuild teardown never disposes cached assets
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { GATE_VISUAL_SCALE } from '../game/gate-scale.js';
import { getSharedKtx2Loader } from './ship-assets.js';
import { buildHollowPlace } from './hollow-places.js';
import { buildIndependentPlace } from './independent-places.js';

export const GATE_GLB_FACTIONS = Object.freeze([
  'independent',
  'hollow',
]);

const GLB_FACTION_SET = new Set(GATE_GLB_FACTIONS);
const ASSET_ROOT = '/assets/gates';
const MATERIAL_ROOT = '/assets/ships/materials';

// LOD switch distances in world units (calibrated for 4x ~400u megagates).
const LOD1_DIST = 950;
const LOD2_DIST = 2400;

const templatePromises = new Map();
const materialPromises = new Map();
const templates = new Map();
const materialSets = new Map();
const activeInstances = new Map();

let renderer = null;
let assetFileReader = null;

const _worldPos = new THREE.Vector3();
const _camPos = new THREE.Vector3();

// Calibrated physical PBR profiles matching ship-assets.js & station-assets.js.
const GATE_PBR_PROFILES = Object.freeze({
  ferrous:      { metalMin: 0.56, metalMax: 0.86, roughMin: 0.28, roughMax: 0.54, clearcoat: 0.16, clearcoatRough: 0.34, grain: 0.055 },
  gilded:       { metalMin: 0.46, metalMax: 0.84, roughMin: 0.16, roughMax: 0.36, clearcoat: 0.62, clearcoatRough: 0.16, grain: 0.030 },
  veridian:     { metalMin: 0.50, metalMax: 0.80, roughMin: 0.24, roughMax: 0.44, clearcoat: 0.30, clearcoatRough: 0.24, grain: 0.035 },
  redledger:    { metalMin: 0.52, metalMax: 0.82, roughMin: 0.32, roughMax: 0.60, clearcoat: 0.12, clearcoatRough: 0.44, grain: 0.065 },
  freehold:     { metalMin: 0.34, metalMax: 0.68, roughMin: 0.34, roughMax: 0.62, clearcoat: 0.10, clearcoatRough: 0.46, grain: 0.060 },
  assembly:     { metalMin: 0.36, metalMax: 0.72, roughMin: 0.28, roughMax: 0.52, clearcoat: 0.22, clearcoatRough: 0.28, grain: 0.048 },
  congregation: { metalMin: 0.44, metalMax: 0.78, roughMin: 0.24, roughMax: 0.46, clearcoat: 0.36, clearcoatRough: 0.22, grain: 0.040 },
  lamplighter:  { metalMin: 0.46, metalMax: 0.78, roughMin: 0.34, roughMax: 0.58, clearcoat: 0.12, clearcoatRough: 0.40, grain: 0.060 },
  independent:  { metalMin: 0.38, metalMax: 0.70, roughMin: 0.34, roughMax: 0.60, clearcoat: 0.14, clearcoatRough: 0.40, grain: 0.055 },
  hollow:       { metalMin: 0.40, metalMax: 0.72, roughMin: 0.32, roughMax: 0.58, clearcoat: 0.16, clearcoatRough: 0.38, grain: 0.050 },
  unknowables:  { metalMin: 0.55, metalMax: 0.85, roughMin: 0.20, roughMax: 0.40, clearcoat: 0.45, clearcoatRough: 0.18, grain: 0.025 },
});

const GATE_HULL_PBR_KEY = 'rimward-gate-hull-pbr-v1';
const GATE_EMISSIVE_KEY = 'rimward-gate-emissive-vc-v1';
const GATE_GLAZE_KEY = 'rimward-gate-glaze-vc-v1';

export function isGateGlbFaction(faction) {
  return typeof faction === 'string' && GLB_FACTION_SET.has(faction);
}

export function canLoadGateAssets() {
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

function applyGateHullPbr(material, faction) {
  const prof = Object.hasOwn(GATE_PBR_PROFILES, faction)
    ? GATE_PBR_PROFILES[faction]
    : GATE_PBR_PROFILES.independent;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGtMetalRange = { value: new THREE.Vector2(prof.metalMin, prof.metalMax) };
    shader.uniforms.uGtRoughRange = { value: new THREE.Vector2(prof.roughMin, prof.roughMax) };
    shader.uniforms.uGtGrain = { value: prof.grain };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vGtObjPos;\nvarying vec3 vGtObjNorm;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvGtObjPos = position;\nvGtObjNorm = normalize(normal);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec2 uGtMetalRange;
uniform vec2 uGtRoughRange;
uniform float uGtGrain;
varying vec3 vGtObjPos;
varying vec3 vGtObjNorm;

float rwGtHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 rwGtPanelDetail(vec2 uv) {
  // Megastructure panel plate grid in canonical 1x gate space.
  vec2 cell = floor(uv * 0.38);
  vec2 f = fract(uv * 0.38);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float seam = 1.0 - smoothstep(0.010, 0.032, edge);
  float plateTone = (rwGtHash21(cell) - 0.5) * 2.0;
  float brush = (rwGtHash21(floor(vec2(uv.x * 10.0, uv.y * 2.2))) - 0.5) * 2.0;
  return vec2(seam, plateTone * 0.68 + brush * 0.32);
}
vec2 rwGtTriplanar(vec3 p, vec3 n) {
  vec3 a = abs(n);
  vec3 a2 = a * a;
  vec3 w = a2 * a2 * a2;
  w /= max(w.x + w.y + w.z, 1e-4);
  vec2 dx = rwGtPanelDetail(p.zy);
  vec2 dy = rwGtPanelDetail(p.xz);
  vec2 dz = rwGtPanelDetail(p.xy);
  return dx * w.x + dy * w.y + dz * w.z;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 rwGtDet = rwGtTriplanar(vGtObjPos, normalize(vGtObjNorm));
        float rwGtSeam = rwGtDet.x;
        float rwGtVar = rwGtDet.y;
        diffuseColor.rgb *= (1.0 + rwGtVar * uGtGrain - rwGtSeam * 0.14);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          float normR = clamp((roughnessFactor - 0.42) / 0.38, 0.0, 1.0);
          float baseR = mix(uGtRoughRange.x, uGtRoughRange.y, normR);
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            float vcLuma = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
            baseR += (1.0 - smoothstep(0.08, 0.45, vcLuma)) * 0.16;
          #endif
          roughnessFactor = clamp(baseR - rwGtVar * (uGtGrain * 1.1) + rwGtSeam * 0.18, 0.14, 0.92);
        }`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        {
          float normM = clamp((metalnessFactor - 0.04) / 0.24, 0.0, 1.0);
          float baseM = mix(uGtMetalRange.x, uGtMetalRange.y, normM);
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            float vcLumaM = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
            baseM *= mix(0.68, 1.0, smoothstep(0.06, 0.35, vcLumaM));
          #endif
          metalnessFactor = clamp(baseM * (1.0 - rwGtSeam * 0.45), 0.05, 0.95);
        }`,
      );
  };
  material.customProgramCacheKey = () => GATE_HULL_PBR_KEY;
}

function applyVertexColorEmissive(material, programKey) {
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
  material.customProgramCacheKey = () => programKey;
}

function loadKtxTexture(path, color) {
  if (assetFileReader) return Promise.resolve(null);
  return getSharedKtx2Loader(renderer).loadAsync(path).then((tex) => {
    tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.flipY = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.userData.shared = true;
    if (renderer?.capabilities?.getMaxAnisotropy) {
      tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    }
    return tex;
  });
}

function loadMaterials(faction) {
  if (!materialPromises.has(faction)) {
    const tissue = faction === 'beautiful';
    const path = `${MATERIAL_ROOT}/${faction}/trader`;
    const maps = assetFileReader || tissue
      ? Promise.resolve([null, null, null])
      : Promise.all([
        loadKtxTexture(`${path}/basecolor.ktx2`, true),
        loadKtxTexture(`${path}/normal.ktx2`, false),
        loadKtxTexture(`${path}/orm.ktx2`, false),
      ]);
    materialPromises.set(faction, maps.then(([map, normalMap, ormMap]) => {
      let set;
      withoutGlobalRandom(() => {
        const prof = Object.hasOwn(GATE_PBR_PROFILES, faction)
          ? GATE_PBR_PROFILES[faction]
          : GATE_PBR_PROFILES.independent;
        const hull = tissue ? new THREE.MeshPhysicalMaterial({
          name: `RIMWARD_GATE_HULL:${faction}`,
          color: 0xffffff,
          vertexColors: true,
          metalness: 0.06,
          roughness: 0.42,
          clearcoat: 0.38,
          clearcoatRoughness: 0.30,
          iridescence: 0.42,
          iridescenceIOR: 1.3,
          iridescenceThicknessRange: [160, 380],
        }) : new THREE.MeshPhysicalMaterial({
          name: `RIMWARD_GATE_HULL:${faction}`,
          map,
          normalMap,
          normalScale: new THREE.Vector2(1.25, 1.25),
          roughnessMap: ormMap,
          metalnessMap: ormMap,
          roughness: 1,
          metalness: 1,
          clearcoat: prof.clearcoat,
          clearcoatRoughness: prof.clearcoatRough,
          color: 0xffffff,
          vertexColors: true,
        });
        if (!tissue) applyGateHullPbr(hull, faction);
        hull.userData.shared = true;

        const glaze = new THREE.MeshPhysicalMaterial({
          name: `RIMWARD_GATE_GLAZE:${faction}`,
          color: 0xffffff,
          vertexColors: true,
          metalness: 0.16,
          roughness: 0.14,
          clearcoat: 0.92,
          clearcoatRoughness: 0.08,
          emissive: 0xffffff,
          emissiveIntensity: 0.95,
        });
        applyVertexColorEmissive(glaze, GATE_GLAZE_KEY);
        glaze.userData.shared = true;

        const field = new THREE.MeshBasicMaterial({
          name: `RIMWARD_GATE_FIELD:${faction}`,
          color: 0xffffff,
          vertexColors: true,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        field.userData.shared = true;

        set = { hull, glaze, field, tissue };
        materialSets.set(faction, set);
      });
      return set;
    }));
  }
  return materialPromises.get(faction);
}

function makeInstanceEmissiveMaterial(faction, tissue) {
  let mat;
  withoutGlobalRandom(() => {
    mat = new THREE.MeshStandardMaterial({
      name: `RIMWARD_GATE_EMISSIVE:${faction}`,
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xffffff,
      emissiveIntensity: tissue ? 1.85 : 2.35,
      roughness: 0.30,
      metalness: 0.10,
    });
    applyVertexColorEmissive(mat, GATE_EMISSIVE_KEY);
  });
  return mat;
}

function assertSelfContainedGlb(bytes, path) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546C67 || view.getUint32(4, true) !== 2) {
    throw new Error(`Invalid gate GLB asset: ${path}`);
  }
  let offset = 12;
  let json = null;
  while (offset + 8 <= bytes.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + length > bytes.byteLength) throw new Error(`Truncated gate GLB asset: ${path}`);
    if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(bytes.subarray(offset, offset + length)));
    offset += length;
  }
  if (!json) throw new Error(`Gate GLB JSON chunk missing: ${path}`);
  if (json.buffers?.some((b) => typeof b.uri === 'string') || json.images?.some((i) => typeof i.uri === 'string')) {
    throw new Error(`External GLB resource not allowed: ${path}`);
  }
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
      markTemplateShared(gltf.scene);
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
  const shutterMeshes = [];
  let beaconPos = [0, 48, 0];

  gltf.scene.updateMatrixWorld(true);
  const shutterSrc = gltf.scene.getObjectByName('RIMWARD_SHUTTER_GROUP');
  const beaconSrc = gltf.scene.getObjectByName('RIMWARD_BEACON');
  if (beaconSrc) {
    beaconPos = [beaconSrc.position.x, beaconSrc.position.y, beaconSrc.position.z];
  }

  const isUnderShutter = (obj) => {
    for (let p = obj; p; p = p.parent) if (p === shutterSrc) return true;
    return false;
  };

  const shutterInv = shutterSrc ? shutterSrc.matrixWorld.clone().invert() : null;

  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const mat = resolveMaterial(origMat, sharedMats, emissiveMat);
    const mesh = new THREE.Mesh(obj.geometry, mat);
    mesh.name = obj.name;
    mesh.matrixAutoUpdate = true;
    if (isUnderShutter(obj) && shutterInv) {
      const localMat = shutterInv.clone().multiply(obj.matrixWorld);
      localMat.decompose(mesh.position, mesh.quaternion, mesh.scale);
      shutterMeshes.push(mesh);
    } else {
      obj.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
      staticHolder.add(mesh);
    }
  });

  return { staticHolder, shutterMeshes, beaconPos };
}

function attachLowerLods(faction) {
  const set = activeInstances.get(faction);
  if (!set || set.size === 0) return;
  for (const [lodName, dist] of [['lod1', LOD1_DIST], ['lod2', LOD2_DIST]]) {
    Promise.all([loadTemplate(faction, lodName), loadMaterials(faction)]).then(([gltf, sharedMats]) => {
      for (const rec of set) {
        if (rec.released || rec.loadedLods.has(lodName)) continue;
        withoutGlobalRandom(() => {
          const { staticHolder, shutterMeshes } = extractPartsFromTemplate(gltf, sharedMats, rec.emissiveMat);
          rec.staticLod.addLevel(staticHolder, dist, 0.1);
          const idx = lodName === 'lod1' ? 1 : 2;
          rec.shutterLevels[idx] = shutterMeshes;
          for (const m of shutterMeshes) {
            m.visible = rec.activeShutterLod === idx;
            rec.shutterGroup.add(m);
          }
          rec.loadedLods.add(lodName);
        });
      }
    }).catch((err) => console.error(`Gate LOD load failed for ${faction}:${lodName}`, err));
  }
}

export function configureGateAssets(nextRenderer) {
  renderer = nextRenderer;
  getSharedKtx2Loader(renderer);
}

export function configureGateAssetFileReader(nextReader = null) {
  activeInstances.clear();
  assetFileReader = nextReader;
  templatePromises.clear();
  materialPromises.clear();
  templates.clear();
  materialSets.clear();
}

export async function primeGateAsset(faction) {
  if (!isGateGlbFaction(faction)) return;
  if (faction === 'independent' || faction === 'hollow') return loadTemplate(faction, 'track');
  await Promise.all([loadTemplate(faction, 'lod0'), loadMaterials(faction)]);
  attachLowerLods(faction);
}

export function isGateAssetReady(faction) {
  if (faction === 'independent' || faction === 'hollow') return templates.has(`${faction}:track`);
  return isGateGlbFaction(faction)
    && templates.has(`${faction}:lod0`)
    && materialSets.has(faction);
}

/**
 * Synchronously build a 4x-scaled faction gate GLB assembly once primed.
 * Mounts staticLod and an unnamed spinning shutterGroup directly onto `targetGroup`
 * so live gate animation, Models Browser framing, and wave-38 hooks work seamlessly.
 *
 * Returns { hull, shutter, emissiveMat, baseEmissiveIntensity, beaconPos, updateLod(camera), release() }.
 */
export function mountGateAsset(targetGroup, faction) {
  if (!isGateAssetReady(faction)) {
    throw new Error(`Gate asset not primed: ${faction}`);
  }
  const template = templates.get(`${faction}:lod0`);
  const sharedMats = materialSets.get(faction);

  let out;
  withoutGlobalRandom(() => {
    targetGroup.userData.glbGate = true;
    targetGroup.userData.gateFaction = faction;

    if (faction === 'independent' || faction === 'hollow') {
      const hollow = faction === 'hollow';
      const field = hollow
        ? buildHollowPlace('gate', templates.get('hollow:track'))
        : buildIndependentPlace('gate', templates.get('independent:track'));
      field.group.name = hollow ? 'watch-track' : 'guild-track';
      field.group.scale.setScalar(GATE_VISUAL_SCALE);
      targetGroup.add(field.group);
      out = {
        field, hull: field.group, updateLod: field.updateLod,
        beaconPos: [0, (hollow ? 56 : 40.65) * GATE_VISUAL_SCALE, 0],
        disposeMats: [...field.materials.values()],
      };
      return;
    }

    const emissiveMat = makeInstanceEmissiveMaterial(faction, sharedMats.tissue);
    const baseEmissiveIntensity = emissiveMat.emissiveIntensity;
    const { staticHolder, shutterMeshes, beaconPos } = extractPartsFromTemplate(template, sharedMats, emissiveMat);

    const staticLod = new THREE.LOD();
    staticLod.name = 'gate-static-lod';
    staticLod.scale.setScalar(GATE_VISUAL_SCALE);
    staticLod.addLevel(staticHolder, 0, 0.1);
    targetGroup.add(staticLod);

    // Unnamed direct Group child holding the spinning shutter meshes (scaled 4x).
    const shutterGroup = new THREE.Group();
    shutterGroup.scale.setScalar(GATE_VISUAL_SCALE);
    for (const m of shutterMeshes) {
      m.visible = true;
      shutterGroup.add(m);
    }
    targetGroup.add(shutterGroup);

    const shutterLevels = [shutterMeshes, null, null];
    const rec = {
      faction,
      staticLod,
      shutterGroup,
      shutterLevels,
      activeShutterLod: 0,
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
      targetGroup.getWorldPosition(_worldPos);
      camera.getWorldPosition(_camPos);
      const d = _worldPos.distanceTo(_camPos);
      let want = 0;
      if (d >= LOD2_DIST && shutterLevels[2]) want = 2;
      else if (d >= LOD1_DIST && shutterLevels[1]) want = 1;
      if (want !== rec.activeShutterLod) {
        const prev = shutterLevels[rec.activeShutterLod];
        if (prev) for (let i = 0; i < prev.length; i++) prev[i].visible = false;
        const next = shutterLevels[want];
        if (next) for (let i = 0; i < next.length; i++) next[i].visible = true;
        rec.activeShutterLod = want;
      }
    };

    const scaledBeacon = [
      beaconPos[0] * GATE_VISUAL_SCALE,
      beaconPos[1] * GATE_VISUAL_SCALE,
      beaconPos[2] * GATE_VISUAL_SCALE,
    ];

    out = {
      hull: staticLod,
      shutter: shutterGroup,
      emissiveMat,
      baseEmissiveIntensity,
      beaconPos: scaledBeacon,
      updateLod,
      release,
    };
  });

  attachLowerLods(faction);
  return out;
}
