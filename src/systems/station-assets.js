/**
 * Runtime GLB asset loader & PBR/HDR material pipeline for faction stations.
 *
 * Mirrors src/systems/ship-assets.js:
 *  - Loads Meshopt-compressed GLB LODs from /assets/stations/<faction>/lod{0,1,2}.glb
 *  - Reuses the faction KTX2 PBR material atlases from /assets/ships/materials/<faction>/trader
 *  - Applies station-scale tri-planar hull PBR micro-detail + HDR selective bloom emissives
 *  - Separates RIMWARD_RING_GROUP into a dedicated rotating THREE.Group child so
 *    station.js spins the ring across all LODs with zero per-frame allocations
 *  - Marks shared template geometries & materials with userData.shared = true so
 *    station.js teardownMesh never disposes cached assets
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { getSharedKtx2Loader } from './ship-assets.js';
import { buildHollowPlace, tuneArray } from './hollow-places.js';
import { buildIndependentPlace, dressIndependentYard } from './independent-places.js';

export const STATION_GLB_FACTIONS = Object.freeze([
  'independent',
  'hollow',
]);

const GLB_FACTION_SET = new Set(STATION_GLB_FACTIONS);
const ASSET_ROOT = '/assets/stations';
const MATERIAL_ROOT = '/assets/ships/materials';

const templatePromises = new Map();
const materialPromises = new Map();
const templates = new Map();
const materialSets = new Map();
const activeInstances = new Map();

let renderer = null;
let assetFileReader = null;

// Station-calibrated physical PBR profiles matching ship-assets.js HULL_PBR_PROFILES.
const STATION_PBR_PROFILES = Object.freeze({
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

const STATION_HULL_PBR_KEY = 'rimward-station-hull-pbr-v1';
const STATION_EMISSIVE_KEY = 'rimward-station-emissive-vc-v1';
const STATION_GLAZE_KEY = 'rimward-station-glaze-vc-v1';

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

function applyStationHullPbr(material, faction) {
  const prof = Object.hasOwn(STATION_PBR_PROFILES, faction)
    ? STATION_PBR_PROFILES[faction]
    : STATION_PBR_PROFILES.independent;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStMetalRange = { value: new THREE.Vector2(prof.metalMin, prof.metalMax) };
    shader.uniforms.uStRoughRange = { value: new THREE.Vector2(prof.roughMin, prof.roughMax) };
    shader.uniforms.uStGrain = { value: prof.grain };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vStObjPos;\nvarying vec3 vStObjNorm;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvStObjPos = position;\nvStObjNorm = normalize(normal);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec2 uStMetalRange;
uniform vec2 uStRoughRange;
uniform float uStGrain;
varying vec3 vStObjPos;
varying vec3 vStObjNorm;

float rwStHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 rwStPanelDetail(vec2 uv) {
  // Architectural panel plate grid scaled for orbital station hulls.
  vec2 cell = floor(uv * 0.42);
  vec2 f = fract(uv * 0.42);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float seam = 1.0 - smoothstep(0.010, 0.032, edge);
  float plateTone = (rwStHash21(cell) - 0.5) * 2.0;
  float brush = (rwStHash21(floor(vec2(uv.x * 11.0, uv.y * 2.5))) - 0.5) * 2.0;
  return vec2(seam, plateTone * 0.68 + brush * 0.32);
}
vec2 rwStTriplanar(vec3 p, vec3 n) {
  vec3 a = abs(n);
  vec3 a2 = a * a;
  vec3 w = a2 * a2 * a2;
  w /= max(w.x + w.y + w.z, 1e-4);
  vec2 dx = rwStPanelDetail(p.zy);
  vec2 dy = rwStPanelDetail(p.xz);
  vec2 dz = rwStPanelDetail(p.xy);
  return dx * w.x + dy * w.y + dz * w.z;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 rwStDet = rwStTriplanar(vStObjPos, normalize(vStObjNorm));
        float rwStSeam = rwStDet.x;
        float rwStVar = rwStDet.y;
        diffuseColor.rgb *= (1.0 + rwStVar * uStGrain - rwStSeam * 0.14);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          float normR = clamp((roughnessFactor - 0.42) / 0.38, 0.0, 1.0);
          float baseR = mix(uStRoughRange.x, uStRoughRange.y, normR);
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            float vcLuma = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
            baseR += (1.0 - smoothstep(0.08, 0.45, vcLuma)) * 0.16;
          #endif
          roughnessFactor = clamp(baseR - rwStVar * (uStGrain * 1.1) + rwStSeam * 0.18, 0.14, 0.92);
        }`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        {
          float normM = clamp((metalnessFactor - 0.04) / 0.24, 0.0, 1.0);
          float baseM = mix(uStMetalRange.x, uStMetalRange.y, normM);
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
            float vcLumaM = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
            baseM *= mix(0.68, 1.0, smoothstep(0.06, 0.35, vcLumaM));
          #endif
          metalnessFactor = clamp(baseM * (1.0 - rwStSeam * 0.45), 0.05, 0.95);
        }`,
      );
  };
  material.customProgramCacheKey = () => STATION_HULL_PBR_KEY;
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
        const prof = Object.hasOwn(STATION_PBR_PROFILES, faction)
          ? STATION_PBR_PROFILES[faction]
          : STATION_PBR_PROFILES.independent;
        const hull = tissue ? new THREE.MeshPhysicalMaterial({
          name: `RIMWARD_STATION_HULL:${faction}`,
          color: 0xffffff,
          vertexColors: true,
          metalness: 0.06,
          roughness: 0.44,
          clearcoat: 0.35,
          clearcoatRoughness: 0.34,
          iridescence: 0.38,
          iridescenceIOR: 1.3,
          iridescenceThicknessRange: [160, 360],
        }) : new THREE.MeshPhysicalMaterial({
          name: `RIMWARD_STATION_HULL:${faction}`,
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
        if (!tissue) applyStationHullPbr(hull, faction);
        hull.userData.shared = true;

        const glaze = new THREE.MeshPhysicalMaterial({
          name: `RIMWARD_STATION_GLAZE:${faction}`,
          color: 0xffffff,
          vertexColors: true,
          metalness: 0.16,
          roughness: 0.14,
          clearcoat: 0.92,
          clearcoatRoughness: 0.08,
          emissive: 0xffffff,
          emissiveIntensity: 0.95,
        });
        applyVertexColorEmissive(glaze, STATION_GLAZE_KEY);
        glaze.userData.shared = true;

        const field = new THREE.MeshBasicMaterial({
          name: `RIMWARD_STATION_FIELD:${faction}`,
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
      name: `RIMWARD_STATION_EMISSIVE:${faction}`,
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xffffff,
      emissiveIntensity: tissue ? 1.85 : 2.35,
      roughness: 0.32,
      metalness: 0.10,
    });
    applyVertexColorEmissive(mat, STATION_EMISSIVE_KEY);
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
  const ringHolder = new THREE.Group();
  let ringY = 0;
  let beaconY = 31;

  gltf.scene.updateMatrixWorld(true);
  const ringSrc = gltf.scene.getObjectByName('RIMWARD_RING_GROUP');
  if (ringSrc) ringY = ringSrc.position.y;
  const beaconSrc = gltf.scene.getObjectByName('RIMWARD_BEACON');
  if (beaconSrc) beaconY = beaconSrc.position.y;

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

  return { staticHolder, ringHolder, ringY, beaconY };
}

function attachLowerLods(faction) {
  const set = activeInstances.get(faction);
  if (!set || set.size === 0) return;
  for (const [lodName, dist] of [['lod1', 260], ['lod2', 650]]) {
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

export function configureStationAssetFileReader(nextReader = null) {
  activeInstances.clear();
  assetFileReader = nextReader;
  templatePromises.clear();
  materialPromises.clear();
  templates.clear();
  materialSets.clear();
}

export async function primeStationAsset(faction) {
  if (!isStationGlbFaction(faction)) return;
  if (faction === 'hollow') return loadTemplate(faction, 'array');
  if (faction === 'independent') return loadTemplate(faction, 'yard');
  await Promise.all([loadTemplate(faction, 'lod0'), loadMaterials(faction)]);
  attachLowerLods(faction);
}

export function isStationAssetReady(faction) {
  if (faction === 'hollow') return templates.has('hollow:array');
  if (faction === 'independent') return templates.has('independent:yard');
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

    if (faction === 'independent' || faction === 'hollow') {
      const hollow = faction === 'hollow';
      const field = hollow
        ? buildHollowPlace('station', templates.get('hollow:array'))
        : buildIndependentPlace('station', templates.get('independent:yard'));
      field.group.name = hollow ? 'listening-array' : 'transfer-yard';
      group.userData.previewDirection = [.52, .31, 1];
      if (systemId !== faction) {
        if (hollow) tuneArray(field.group, group.userData.systemSeed);
        else dressIndependentYard(field.group, group.userData.systemSeed);
        field.group.rotation.y = (group.userData.systemSeed & 3) * Math.PI / 2;
      }
      group.add(field.group);
      out = {
        group, field, ringGroup: field.group.getObjectByName(hollow ? 'ListeningRing' : 'Centrifuge'),
        lightMat: field.materials.get('light'), beaconY: 31,
        updateLod: field.updateLod,
      };
      return;
    }

    const emissiveMat = makeInstanceEmissiveMaterial(faction, sharedMats.tissue);
    const { staticHolder, ringHolder, ringY, beaconY } = extractPartsFromTemplate(template, sharedMats, emissiveMat);

    const staticLod = new THREE.LOD();
    staticLod.name = 'station-static-lod';
    staticLod.addLevel(staticHolder, 0, 0.1);
    // Deterministic per-system orientation & ring-phase dressing for multi-system
    // frontier factions (independent & hollow) so each system reads distinctly
    // while keeping envelope bounds strictly intact (max xz radius <= 31.8).
    if ((faction === 'independent' || faction === 'hollow') && typeof systemId === 'string' && systemId !== faction) {
      const seed = group.userData.systemSeed;
      // Cardinal 90-degree yaw steps vary silhouette orientation per system
      // without inflating conservative AABB bounds past the 32u docking envelope.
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

    out = {
      group,
      ringGroup,
      lightMat: emissiveMat,
      beaconY,
      updateLod,
      release,
    };
  });

  attachLowerLods(faction);
  return out;
}
