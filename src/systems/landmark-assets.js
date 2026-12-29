/**
 * Runtime GLB hero asset loader, PBR/HDR material pipeline, LOD manager, and
 * discovery dimming for RIMWARD authored hero landmarks.
 *
 * Mirrors src/systems/station-assets.js & src/systems/gate-assets.js:
 *  - Loads Meshopt-compressed GLB LODs from /assets/landmarks/<id>/lod{0,1,2}.glb
 *  - Upgrades RIMWARD_HULL / RIMWARD_EMISSIVE / RIMWARD_GLAZE / RIMWARD_FIELD
 *    for PBR/IBL lighting and selective HDR bloom
 *  - Extracts optional RIMWARD_SPIN_GROUP* subassemblies and RIMWARD_FX_ANCHOR_*
 *    empties for runtime rotation and shader FX placement
 *  - Uses THREE.LOD (0 / 260 / 680u) with a shared invisible bounding placeholder
 *    while lod0 streams in so reticle-aim.js locks accurately on frame 0
 *  - Marks cached template geometries with userData.shared = true and disposes
 *    per-instance materials cleanly in dispose() (0-leak under boot-test)
 *  - Headless-safe: returns null in Node/headless runs so procedural fallbacks
 *    render synchronously without throwing or hanging
 */
import * as THREE from 'three';
import { buildHollowPlace } from './hollow-places.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Registry of authored hero landmark IDs that have baked GLB LODs ready under
 * /assets/landmarks/<id>/lod{0,1,2}.glb. Wave 3 (#439 & #440) populates IDs
 * here as each hero sculpt is baked, compressed, and validated.
 */
export const HERO_GLB_IDS = new Set([
  'fh_shepherd',
  'vd_hulk_row',
  'rm_tithe_stone',
  'hr_quiet_beacon',
  'hr_first_wreck',
  'th_lanes_end',
  'th_first_garden',
  'th_veil',
  'vg_choir_stones',
  'vg_unfinished',
  'convergence',
  'deepening',
]);

const ASSET_ROOT = '/assets/landmarks';
const DIM_FACTOR = 0.35;
const DEFAULT_LOD_DISTANCES = Object.freeze([0, 260, 680]);

const LANDMARK_HULL_PBR_KEY = 'rimward-landmark-hull-pbr-v1';
const LANDMARK_EMISSIVE_KEY = 'rimward-landmark-emissive-vc-v1';
const LANDMARK_GLAZE_KEY = 'rimward-landmark-glaze-vc-v1';

const templatePromises = new Map();
const templates = new Map();

let renderer = null;
let assetFileReader = null;

// Shared zero-leak placeholder assets used while lod0 streams in asynchronously.
// Lazily allocated inside withoutGlobalRandom so importing this module consumes
// zero global Math.random() draws (preserving deterministic boot RNG streams).
let _placeholderGeo = null;
let _placeholderMat = null;
function getPlaceholderAssets() {
  if (!_placeholderGeo || !_placeholderMat) {
    withoutGlobalRandom(() => {
      _placeholderGeo = new THREE.BoxGeometry(2, 2, 2);
      _placeholderGeo.userData.shared = true;
      _placeholderMat = new THREE.MeshBasicMaterial({ visible: false });
      _placeholderMat.userData.shared = true;
    });
  }
  return { geo: _placeholderGeo, mat: _placeholderMat };
}

export function hasLandmarkGlb(id) {
  return typeof id === 'string' && HERO_GLB_IDS.has(id);
}

const packedKinds = new Set(['wreck', 'beacon', 'monument', 'anomaly']);

export function independentLandmarkTemplate(kind) {
  return templates.get(`independent:${kind}`);
}

export function primeIndependentLandmark(kind) {
  if (!packedKinds.has(kind) || !canLoadLandmarkAssets()) return null;
  return loadTemplate('independent', kind);
}

const hollowHeroes = new Map([['hr_first_wreck', 'wreck'], ['hr_quiet_beacon', 'beacon']]);

export function hollowLandmarkTemplate(kind) {
  return templates.get(`hollow:${kind}`);
}

export function primeHollowLandmark(kind) {
  if (!packedKinds.has(kind) || !canLoadLandmarkAssets()) return null;
  return loadTemplate('hollow', kind);
}

export function canLoadLandmarkAssets() {
  if (assetFileReader) return true;
  return typeof globalThis.window !== 'undefined'
    && typeof globalThis.fetch === 'function'
    && typeof globalThis.window.location?.origin === 'string'
    && globalThis.window.location.origin.startsWith('http');
}

export function configureLandmarkAssets(nextRenderer) {
  renderer = nextRenderer;
}

export function configureLandmarkAssetFileReader(nextReader = null) {
  assetFileReader = nextReader;
  templatePromises.clear();
  templates.clear();
}

function ensureLoader() {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
}

function assertSelfContainedGlb(bytes, path) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546C67 || view.getUint32(4, true) !== 2) {
    throw new Error(`Invalid landmark GLB asset: ${path}`);
  }
  let offset = 12;
  let json = null;
  while (offset + 8 <= bytes.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + length > bytes.byteLength) throw new Error(`Truncated landmark GLB asset: ${path}`);
    if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(bytes.subarray(offset, offset + length)));
    offset += length;
  }
  if (!json) throw new Error(`Landmark GLB JSON chunk missing: ${path}`);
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

async function loadTemplate(id, lod) {
  const key = `${id}:${lod}`;
  if (!templatePromises.has(key)) {
    const path = `${ASSET_ROOT}/${id}/${lod}.glb`;
    const loader = ensureLoader();
    const req = assetFileReader
      ? assetFileReader(path).then((data) => {
        const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
        assertSelfContainedGlb(bytes, path);
        return loader.parseAsync(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
          `${ASSET_ROOT}/${id}/`,
        );
      })
      : loader.loadAsync(path);
    const settled = req.then((gltf) => {
      markTemplateShared(gltf.scene);
      templates.set(key, gltf);
      return gltf;
    }).catch((err) => {
      templatePromises.delete(key);
      throw err;
    });
    templatePromises.set(key, settled);
  }
  return templatePromises.get(key);
}

export async function primeLandmarkAsset(id) {
  if (!hasLandmarkGlb(id) || !canLoadLandmarkAssets()) return null;
  if (hollowHeroes.has(id)) return primeHollowLandmark(hollowHeroes.get(id));
  return loadTemplate(id, 'lod0');
}

function applyLandmarkHullPbr(material, grain = 0.055) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLmGrain = { value: grain };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLmObjPos;\nvarying vec3 vLmObjNorm;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvLmObjPos = position;\nvLmObjNorm = normalize(normal);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uLmGrain;
varying vec3 vLmObjPos;
varying vec3 vLmObjNorm;

float rwLmHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}
vec2 rwLmSurfaceDetail(vec2 uv) {
  vec2 cell = floor(uv * 0.45);
  vec2 f = fract(uv * 0.45);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float seam = 1.0 - smoothstep(0.012, 0.036, edge);
  float tone = (rwLmHash21(cell) - 0.5) * 2.0;
  float micro = (rwLmHash21(floor(uv * 3.8)) - 0.5) * 2.0;
  return vec2(seam, tone * 0.62 + micro * 0.38);
}
vec2 rwLmTriplanar(vec3 p, vec3 n) {
  vec3 a = abs(n);
  vec3 w = a * a * a * a;
  w /= max(w.x + w.y + w.z, 1e-4);
  vec2 dx = rwLmSurfaceDetail(p.zy);
  vec2 dy = rwLmSurfaceDetail(p.xz);
  vec2 dz = rwLmSurfaceDetail(p.xy);
  return dx * w.x + dy * w.y + dz * w.z;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 rwLmDet = rwLmTriplanar(vLmObjPos, normalize(vLmObjNorm));
        diffuseColor.rgb *= (1.0 + rwLmDet.y * uLmGrain - rwLmDet.x * 0.12);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - rwLmDet.y * (uLmGrain * 0.9) + rwLmDet.x * 0.14, 0.14, 0.95);`,
      );
  };
  material.customProgramCacheKey = () => LANDMARK_HULL_PBR_KEY;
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

function createInstanceMaterials(id, opts = {}) {
  let materials;
  withoutGlobalRandom(() => {
    const hull = new THREE.MeshPhysicalMaterial({
      name: `RIMWARD_LANDMARK_HULL:${id}`,
      color: 0xffffff,
      vertexColors: true,
      metalness: opts.metalness ?? 0.44,
      roughness: opts.roughness ?? 0.56,
      clearcoat: opts.clearcoat ?? 0.16,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.36,
    });
    applyLandmarkHullPbr(hull, opts.grain ?? 0.055);
    hull.userData.baseColor = hull.color.clone();

    const emissive = new THREE.MeshStandardMaterial({
      name: `RIMWARD_LANDMARK_EMISSIVE:${id}`,
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xffffff,
      emissiveIntensity: opts.emissiveIntensity ?? 2.2,
      roughness: 0.30,
      metalness: 0.10,
    });
    applyVertexColorEmissive(emissive, LANDMARK_EMISSIVE_KEY);
    emissive.userData.baseColor = emissive.color.clone();
    emissive.userData.baseEmissiveIntensity = emissive.emissiveIntensity;

    const glaze = new THREE.MeshPhysicalMaterial({
      name: `RIMWARD_LANDMARK_GLAZE:${id}`,
      color: 0xffffff,
      vertexColors: true,
      metalness: opts.glazeMetalness ?? 0.14,
      roughness: opts.glazeRoughness ?? 0.12,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      transparent: opts.glazeTransparent ?? true,
      opacity: opts.glazeOpacity ?? 0.88,
      emissive: 0xffffff,
      emissiveIntensity: opts.glazeEmissiveIntensity ?? 0.85,
    });
    applyVertexColorEmissive(glaze, LANDMARK_GLAZE_KEY);
    glaze.userData.baseColor = glaze.color.clone();
    glaze.userData.baseEmissiveIntensity = glaze.emissiveIntensity;
    glaze.userData.baseOpacity = glaze.opacity;

    const field = new THREE.MeshBasicMaterial({
      name: `RIMWARD_LANDMARK_FIELD:${id}`,
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: opts.fieldOpacity ?? 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    field.userData.baseColor = field.color.clone();
    field.userData.baseOpacity = field.opacity;

    materials = {
      hull,
      emissive,
      glaze,
      field,
      dim: 1,
      list: [hull, emissive, glaze, field],
    };
  });
  return materials;
}

function resolveMaterial(origMat, materials) {
  const name = origMat?.name ?? '';
  if (name === 'RIMWARD_EMISSIVE') return materials.emissive;
  if (name === 'RIMWARD_GLAZE') return materials.glaze;
  if (name === 'RIMWARD_FIELD') return materials.field;
  return materials.hull;
}

function isSpinNodeName(name) {
  return name === 'RIMWARD_SPIN_GROUP' || name.startsWith('RIMWARD_SPIN_GROUP_');
}

function extractPartsFromTemplate(gltf, materials) {
  const staticHolder = new THREE.Group();
  const spinNodes = [];
  const spinHolders = new Map();
  const fxAnchors = {};

  gltf.scene.updateMatrixWorld(true);

  gltf.scene.traverse((obj) => {
    const name = obj.name || '';
    if (isSpinNodeName(name)) {
      spinNodes.push(obj);
      spinHolders.set(name, {
        name,
        position: obj.position.clone(),
        quaternion: obj.quaternion.clone(),
        invWorld: obj.matrixWorld.clone().invert(),
        holder: new THREE.Group(),
      });
    } else if (name.startsWith('RIMWARD_FX_ANCHOR_')) {
      const key = name.slice('RIMWARD_FX_ANCHOR_'.length);
      const pos = new THREE.Vector3();
      obj.getWorldPosition(pos);
      fxAnchors[key] = pos;
    }
  });

  const findSpinOwner = (obj) => {
    for (let p = obj; p; p = p.parent) {
      if (p.name && spinHolders.has(p.name)) return spinHolders.get(p.name);
    }
    return null;
  };

  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const mat = resolveMaterial(origMat, materials);
    const mesh = new THREE.Mesh(obj.geometry, mat);
    mesh.name = obj.name;
    mesh.matrixAutoUpdate = true;

    const spinOwner = findSpinOwner(obj);
    if (spinOwner) {
      const localMat = spinOwner.invWorld.clone().multiply(obj.matrixWorld);
      localMat.decompose(mesh.position, mesh.quaternion, mesh.scale);
      spinOwner.holder.add(mesh);
    } else {
      obj.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
      staticHolder.add(mesh);
    }
  });

  return { staticHolder, spinHolders, fxAnchors };
}

/**
 * Apply discovery dimming cleanly to a GLB hero landmark's per-instance materials.
 * Accepts either the `materials` object returned by `createLandmarkGlbGroup` or
 * an array of Three.js materials.
 */
export function applyGlbDim(materials, discovered) {
  if (!materials) return;
  const factor = discovered ? DIM_FACTOR : 1.0;
  if (materials.place) materials.place.power.value = factor;
  const list = Array.isArray(materials)
    ? materials
    : (Array.isArray(materials.list) ? materials.list : [materials.hull, materials.emissive, materials.glaze, materials.field]);

  if (!Array.isArray(materials)) materials.dim = factor;

  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m) continue;
    const ud = m.userData || {};
    if (m.color && ud.baseColor) {
      m.color.copy(ud.baseColor).multiplyScalar(factor);
    }
    if (typeof m.emissiveIntensity === 'number' && typeof ud.baseEmissiveIntensity === 'number') {
      m.emissiveIntensity = ud.baseEmissiveIntensity * factor;
    }
    if (m.blending === THREE.AdditiveBlending && typeof ud.baseOpacity === 'number') {
      m.opacity = ud.baseOpacity * factor;
    }
  }
}

/**
 * Create a live GLB hero landmark group with LOD switching, spin group extraction,
 * FX anchor collection, immediate bounding placeholder, and clean teardown.
 *
 * Returns null when `id` is not registered in `HERO_GLB_IDS` or when running in
 * headless Node (without a configured asset file reader), so callers can fall
 * back synchronously to procedural geometry.
 *
 * @param {string} id
 * @param {object} [opts]
 * @returns {null | {
 *   group: THREE.Group,
 *   readyPromise: Promise<object | null>,
 *   materials: object,
 *   spinGroups: Array<{ name: string, object: THREE.Group, lod: THREE.LOD, axis: string, speed: number }>,
 *   fxAnchors: Record<string, THREE.Vector3>,
 *   updateLod: (camera: THREE.Camera) => void,
 *   dispose: () => void,
 * }}
 */
export function createLandmarkGlbGroup(id, opts = {}) {
  if (!hasLandmarkGlb(id) || !canLoadLandmarkAssets()) return null;

  const lodDistances = opts.lodDistances ?? DEFAULT_LOD_DISTANCES;
  const boundingRadius = Number.isFinite(opts.boundingRadius) && opts.boundingRadius > 0
    ? opts.boundingRadius
    : 14;

  const group = new THREE.Group();
  group.name = `landmark-glb-${id}`;
  group.userData.glbLandmark = true;
  group.userData.landmarkId = id;
  group.userData.boundingRadius = boundingRadius;

  const hollowKind = hollowHeroes.get(id);
  const materials = hollowKind ? { list: [] } : createInstanceMaterials(id, opts);
  const spinGroups = [];
  const spinMap = new Map();
  const fxAnchors = {};
  const loadedLods = new Set();

  let staticLod = null;
  let disposed = false;

  // Lightweight invisible bounding placeholder so reticle-aim.js locks accurately
  // before lod0 finishes streaming, with zero draw cost and zero leak.
  const { geo: placeholderGeo, mat: placeholderMat } = getPlaceholderAssets();
  const placeholder = new THREE.Mesh(placeholderGeo, placeholderMat);
  placeholder.name = `landmark-placeholder-${id}`;
  placeholder.visible = false;
  placeholder.scale.setScalar(boundingRadius * 0.58);
  group.add(placeholder);

  // The two Hollow Reach heroes share their packed tiers with Models.
  // Keep the authored position, placeholder, dim and FX lifetimes intact.
  if (hollowKind) {
    function attach(template) {
      if (disposed) return null;
      const place = buildHollowPlace(hollowKind, template);
      materials.place = place;
      group.remove(placeholder);
      group.add(place.group);
      group.userData.previewDirection = hollowKind === 'wreck' ? [.34, .35, 1] : [.55, .24, 1];
      return { group, materials, spinGroups, fxAnchors };
    }
    const cached = hollowLandmarkTemplate(hollowKind);
    const readyPromise = cached ? Promise.resolve(attach(cached))
      : primeHollowLandmark(hollowKind).then(attach).catch(err => {
        if (!disposed) console.error(`Hollow Reach landmark failed to load: ${id}`, err);
        return null;
      });
    return {
      group, materials, spinGroups, fxAnchors, readyPromise,
      animate: (time, reduced) => materials.place?.animate(time, reduced),
      updateLod: camera => materials.place?.updateLod(camera),
      dispose() {
        if (disposed) return;
        disposed = true;
        group.remove(placeholder);
        const place = materials.place;
        if (!place) return;
        for (const mat of place.materials.values()) mat.dispose();
        place.group.traverse(part => part.geometry?.dispose());
        materials.place = null;
      },
    };
  }

  const attachLod0 = (gltf) => {
    if (disposed) return null;
    withoutGlobalRandom(() => {
      if (placeholder.parent === group) group.remove(placeholder);
      const { staticHolder, spinHolders, fxAnchors: anchors } = extractPartsFromTemplate(gltf, materials);

      staticLod = new THREE.LOD();
      staticLod.name = `landmark-static-lod-${id}`;
      staticLod.addLevel(staticHolder, lodDistances[0] ?? 0, 0.1);
      group.add(staticLod);

      const defaultAxis = opts.spinAxis ?? 'y';
      const defaultSpeed = opts.spinSpeed ?? 0.22;
      for (const [name, entry] of spinHolders.entries()) {
        const spinObj = new THREE.Group();
        spinObj.name = name;
        spinObj.position.copy(entry.position);
        spinObj.quaternion.copy(entry.quaternion);
        const spinLod = new THREE.LOD();
        spinLod.name = `${name}-lod`;
        spinLod.addLevel(entry.holder, lodDistances[0] ?? 0, 0.1);
        spinObj.add(spinLod);
        group.add(spinObj);

        const rec = {
          name,
          object: spinObj,
          lod: spinLod,
          axis: defaultAxis,
          speed: defaultSpeed,
        };
        spinGroups.push(rec);
        spinMap.set(name, rec);
      }

      for (const key of Object.keys(anchors)) {
        fxAnchors[key] = anchors[key];
      }
      loadedLods.add('lod0');
    });

    // Stream lower LODs in the background without blocking readyPromise.
    const lowerPairs = [
      ['lod1', lodDistances[1] ?? 260],
      ['lod2', lodDistances[2] ?? 680],
    ];
    for (const [lodName, dist] of lowerPairs) {
      loadTemplate(id, lodName).then((lowerGltf) => {
        if (disposed || loadedLods.has(lodName)) return;
        withoutGlobalRandom(() => {
          const { staticHolder, spinHolders } = extractPartsFromTemplate(lowerGltf, materials);
          if (staticLod) staticLod.addLevel(staticHolder, dist, 0.1);
          for (const [name, entry] of spinHolders.entries()) {
            const rec = spinMap.get(name);
            if (rec) rec.lod.addLevel(entry.holder, dist, 0.1);
          }
          loadedLods.add(lodName);
        });
      }).catch((err) => {
        if (!disposed) console.error(`Landmark LOD load failed for ${id}:${lodName}`, err);
      });
    }

    return { group, materials, spinGroups, fxAnchors };
  };

  let readyPromise;
  const cachedLod0 = templates.get(`${id}:lod0`);
  if (cachedLod0) {
    const res = attachLod0(cachedLod0);
    readyPromise = Promise.resolve(res);
  } else {
    readyPromise = loadTemplate(id, 'lod0')
      .then((gltf) => attachLod0(gltf))
      .catch((err) => {
        if (!disposed) console.error(`Landmark GLB load failed for ${id}:lod0`, err);
        return null;
      });
  }

  const updateLod = (camera) => {
    if (disposed || !camera?.isPerspectiveCamera) return;
    if (staticLod) staticLod.update(camera);
    for (let i = 0; i < spinGroups.length; i++) {
      spinGroups[i].lod.update(camera);
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (placeholder.parent === group) group.remove(placeholder);
    for (let i = 0; i < materials.list.length; i++) {
      const m = materials.list[i];
      if (m && !m.userData?.shared) m.dispose();
    }
    spinGroups.length = 0;
    spinMap.clear();
  };

  return {
    group,
    readyPromise,
    materials,
    spinGroups,
    fxAnchors,
    updateLod,
    dispose,
  };
}
