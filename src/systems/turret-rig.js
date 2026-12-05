import * as THREE from 'three';
import { scaleFor } from '../game/ship-scale.js';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Shared 3D auto-turret mount rig for both player and NPC ships.
 *
 * Placement law:
 * - Measure the hull's transverse dimensions (spanX width vs spanY height).
 * - If spanX >= spanY (wider than tall): mount on dorsal (+Y) and ventral (-Y)
 *   so each turret covers its respective half-sphere cleanly.
 * - If spanY > spanX (taller than wide): mount on starboard (+X) and port (-X).
 * - Slot 0 (1 turret) covers one hemisphere; slot 1 (2nd turret) covers the
 *   opposite hemisphere for full 360° coverage.
 *
 * Visual identity:
 * - Armored gunmetal barbette + warm burnished-gold mounting collar + octagonal
 *   slewing cupola + bright golden targeting optic brow + elevating twin steel
 *   barrels with glowing gold muzzle tips, clearly readable before engaging.
 *
 * Resource & perf contracts:
 * - Geometries and materials are built once and tagged `userData.shared = true`.
 * - Zero per-frame allocations on aim/hemisphere/muzzle paths (module scratch).
 * - Never sets `userData.wkey` (reserved for live projectiles in combat.js).
 */

/** Slight horizon overlap (~4.5°) so targets dead ahead/abeam never flicker out. */
export const HEMISPHERE_DOT = -0.08;

const SLEW_RATE = 11.0; // rad/s turret tracking speed
const REST_RATE = 4.0; // rad/s return-to-forward speed
const RECOIL_KICK = 0.24; // local +Z barrel kick (scaled by turret scale)
const RECOIL_DECAY = 16.0;
const MAX_PITCH = 1.42; // ~81° above hull tangent plane
const REST_PITCH = 0.08;

// ---- shared geometry & material cache (built once, never per ship) ----
let _assets = null;

function getSharedAssets() {
  if (_assets) return _assets;
  return withoutGlobalRandom(() => {
    const baseGeo = new THREE.CylinderGeometry(0.56, 0.74, 0.26, 12);
    const collarGeo = new THREE.TorusGeometry(0.60, 0.085, 8, 16);
    collarGeo.rotateX(Math.PI / 2);
    const domeGeo = new THREE.CylinderGeometry(0.36, 0.52, 0.36, 8);
    const visorGeo = new THREE.BoxGeometry(0.38, 0.13, 0.16);
    const crownGeo = new THREE.SphereGeometry(0.13, 8, 6);
    const barrelGeo = new THREE.CylinderGeometry(0.06, 0.078, 1.02, 8);
    barrelGeo.rotateX(-Math.PI / 2); // align along local -Z (forward)
    const tipGeo = new THREE.CylinderGeometry(0.086, 0.086, 0.16, 8);
    tipGeo.rotateX(-Math.PI / 2);

    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x505d72,
      roughness: 0.40,
      metalness: 0.72,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xe6b13c,
      emissive: 0x523406,
      emissiveIntensity: 0.35,
      roughness: 0.30,
      metalness: 0.80,
    });
    const domeMat = new THREE.MeshStandardMaterial({
      color: 0x384457,
      roughness: 0.34,
      metalness: 0.78,
    });
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x9aa8bd,
      roughness: 0.24,
      metalness: 0.86,
    });
    // Kept just under the UnrealBloomPass 1.45 threshold so the golden optic
    // reads as a crisp bright glint without washing out the turret silhouette.
    const opticMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffcf40).multiplyScalar(1.18),
    });
    const tipMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffe066).multiplyScalar(1.12),
    });

    const geos = [baseGeo, collarGeo, domeGeo, visorGeo, crownGeo, barrelGeo, tipGeo];
    const mats = [baseMat, collarMat, domeMat, barrelMat, opticMat, tipMat];
    for (let i = 0; i < geos.length; i++) geos[i].userData.shared = true;
    for (let i = 0; i < mats.length; i++) mats[i].userData.shared = true;

    _assets = {
      baseGeo, collarGeo, domeGeo, visorGeo, crownGeo, barrelGeo, tipGeo,
      baseMat, collarMat, domeMat, barrelMat, opticMat, tipMat,
    };
    return _assets;
  });
}

// ---- module-scope scratch (zero per-frame allocs) ----
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _m0 = new THREE.Matrix4();
const _box = new THREE.Box3();
const _subBox = new THREE.Box3();
const _center = new THREE.Vector3();
const _size = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _backAxis = new THREE.Vector3(0, 0, 1);
const _upAxis = new THREE.Vector3(0, 1, 0);
const _rightAxis = new THREE.Vector3();
const _fwdAxis = new THREE.Vector3();

/** Build a right-handed mount basis where +Y = mount normal and -Z = ship forward (when possible). */
export function setMountQuaternion(normal, outQuat) {
  _v3.copy(normal);
  if (_v3.lengthSq() < 1e-8) _v3.set(0, 1, 0);
  else _v3.normalize();
  if (Math.abs(_v3.z) > 0.95) {
    // Aft/fore normal parallel to Z: orient right = +X, up = normal, back = cross(right, normal)
    _rightAxis.crossVectors(_upAxis, _v3);
    if (_rightAxis.lengthSq() < 1e-6) _rightAxis.set(1, 0, 0);
    else _rightAxis.normalize();
    _fwdAxis.crossVectors(_rightAxis, _v3).normalize();
    _m0.makeBasis(_rightAxis, _v3, _fwdAxis);
  } else {
    _rightAxis.crossVectors(_v3, _backAxis);
    if (_rightAxis.lengthSq() < 1e-6) _rightAxis.set(1, 0, 0);
    else _rightAxis.normalize();
    _fwdAxis.crossVectors(_rightAxis, _v3).normalize();
    _m0.makeBasis(_rightAxis, _v3, _fwdAxis);
  }
  outQuat.setFromRotationMatrix(_m0);
  return outQuat;
}

function isMeasureSkip(obj) {
  if (!obj) return true;
  if (obj.userData?.turretMount === true) return true;
  if (obj.userData?.hardpointMount === true) return true;
  if (obj.userData?.drydockArc === true) return true;
  if (obj.name === 'engine-effect' || obj.name === 'turret-rig' || obj.name === 'hardpoint-rig' || obj.name === 'drydock-arcs') return true;
  return false;
}

/** Collect hull-only meshes & local bounds inside `measureRoot` relative to `spaceRoot`. */
export function measureHullLocal(spaceRoot, measureRoot, classKey, meshesOut, outCenter = null, outSize = null) {
  meshesOut.length = 0;
  _box.makeEmpty();
  if (spaceRoot && measureRoot) {
    spaceRoot.updateMatrixWorld(true);
    _m0.copy(spaceRoot.matrixWorld).invert();
    measureRoot.traverse((node) => {
      if (isMeasureSkip(node)) return;
      // Skip anything nested under a skipped parent (engine glow, turret rig, hardpoint rig)
      let p = node.parent;
      while (p && p !== spaceRoot) {
        if (isMeasureSkip(p)) return;
        p = p.parent;
      }
      if (!node.isMesh || !node.geometry) return;
      if (node.userData?.wkey) return;
      meshesOut.push(node);
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      if (node.geometry.boundingBox && !node.geometry.boundingBox.isEmpty()) {
        _subBox.copy(node.geometry.boundingBox);
        _subBox.applyMatrix4(node.matrixWorld);
        _subBox.applyMatrix4(_m0);
        _box.union(_subBox);
      }
    });
  }
  if (_box.isEmpty()) {
    const proxy = spaceRoot?.userData?.proxy ?? scaleFor(classKey).proxy;
    const rx = proxy?.rx || 2.2;
    const ry = proxy?.ry || 1.2;
    const halfLen = proxy?.halfLen || 2.5;
    _box.min.set(-rx, -ry, -halfLen);
    _box.max.set(rx, ry, halfLen);
  }
  _box.getCenter(_center);
  _box.getSize(_size);
  if (outCenter) outCenter.copy(_center);
  if (outSize) outSize.copy(_size);
}

/**
 * Sample actual hull skin along `normal` so the turret barbette sits solidly
 * on the ship hull instead of floating at an antenna/wing bounding-box peak.
 */
export function sampleSurfacePoint(spaceRoot, meshes, normal, spanAxis, zSpan, center, turretScale, outLocal) {
  const isY = Math.abs(normal.y) > 0.5;
  const sign = isY ? Math.sign(normal.y) : Math.sign(normal.x);
  // Candidate Z stations near midship (slightly forward first for clean silhouette)
  const zOffsets = [-zSpan * 0.08, 0, zSpan * 0.08, -zSpan * 0.18];
  const castDist = Math.max(spanAxis * 1.25, 4);

  if (spaceRoot && meshes.length > 0 && typeof _raycaster.intersectObjects === 'function') {
    spaceRoot.updateMatrixWorld(true);
    _m0.copy(spaceRoot.matrixWorld).invert();
    for (let k = 0; k < zOffsets.length; k++) {
      const zLocal = center.z + zOffsets[k];
      if (isY) _v0.set(center.x, center.y + sign * castDist, zLocal);
      else _v0.set(center.x + sign * castDist, center.y, zLocal);
      _rayOrigin.copy(_v0).applyMatrix4(spaceRoot.matrixWorld);
      _rayDir.copy(normal).negate().transformDirection(spaceRoot.matrixWorld).normalize();
      _raycaster.set(_rayOrigin, _rayDir);
      _raycaster.near = 0;
      _raycaster.far = castDist * 2;
      let hits;
      try {
        hits = _raycaster.intersectObjects(meshes, false);
      } catch {
        hits = null;
      }
      if (hits && hits.length > 0) {
        outLocal.copy(hits[0].point).applyMatrix4(_m0);
        // Embed barbette slightly into skin so there is never an air gap.
        outLocal.addScaledVector(normal, -0.04 * turretScale);
        return outLocal;
      }
    }
  }

  // Fallback when mesh cannot be raycast (test stubs or open frame): seat on box flank.
  const halfExtent = spanAxis * 0.44;
  if (isY) {
    outLocal.set(center.x, center.y + sign * halfExtent, center.z - zSpan * 0.06);
  } else {
    outLocal.set(center.x + sign * halfExtent, center.y, center.z - zSpan * 0.06);
  }
  return outLocal;
}

const CURATED_FALLBACK_STEPS = Object.freeze([
  [1.0, 1.0],
  [0.72, 0.90],
  [0.45, 0.78],
  [0.0, 0.45],
]);

/**
 * Snap a curated hull socket (`anchorHint: { normal, zFrac, xFrac }`) directly
 * onto the actual hull mesh skin via raycast, falling back inward along the
 * hull silhouette on tapered wings/noses before box-flank clamping.
 */
export function sampleCuratedSurfacePoint(spaceRoot, meshes, anchorHint, center, size, podScale, outLocal, outNormal = null) {
  const nArr = anchorHint?.normal;
  const nx = Array.isArray(nArr) && Number.isFinite(nArr[0]) ? nArr[0] : 0;
  const ny = Array.isArray(nArr) && Number.isFinite(nArr[1]) ? nArr[1] : 1;
  const nz = Array.isArray(nArr) && Number.isFinite(nArr[2]) ? nArr[2] : 0;
  const nVec = outNormal || _v1;
  nVec.set(nx, ny, nz);
  if (nVec.lengthSq() < 1e-8) nVec.set(0, 1, 0);
  else nVec.normalize();

  const zFrac = Number.isFinite(anchorHint?.zFrac) ? anchorHint.zFrac : 0;
  const xFrac = Number.isFinite(anchorHint?.xFrac) ? anchorHint.xFrac : 0;
  const longest = Math.max(size.x, size.y, size.z, 2.0);
  const castDist = Math.max(longest * 1.35, 4.0);

  if (spaceRoot && meshes.length > 0 && typeof _raycaster.intersectObjects === 'function') {
    spaceRoot.updateMatrixWorld(true);
    _m0.copy(spaceRoot.matrixWorld).invert();
    for (let k = 0; k < CURATED_FALLBACK_STEPS.length; k++) {
      const [mx, mz] = CURATED_FALLBACK_STEPS[k];
      const tx = center.x + xFrac * mx * size.x;
      const ty = center.y;
      const tz = center.z + zFrac * mz * size.z;
      _v0.set(tx, ty, tz).addScaledVector(nVec, castDist);
      _rayOrigin.copy(_v0).applyMatrix4(spaceRoot.matrixWorld);
      _rayDir.copy(nVec).negate().transformDirection(spaceRoot.matrixWorld).normalize();
      _raycaster.set(_rayOrigin, _rayDir);
      _raycaster.near = 0;
      _raycaster.far = castDist * 2.2;
      let hits;
      try {
        hits = _raycaster.intersectObjects(meshes, false);
      } catch {
        hits = null;
      }
      if (hits && hits.length > 0) {
        outLocal.copy(hits[0].point).applyMatrix4(_m0);
        outLocal.addScaledVector(nVec, -0.04 * podScale);
        return outLocal;
      }
    }
  }

  // Fallback when mesh cannot be raycast (headless stubs or open frames): seat on box envelope.
  const hx = size.x * 0.44;
  const hy = size.y * 0.44;
  const hz = size.z * 0.44;
  const px = Math.abs(nVec.x) > 0.5 ? center.x + Math.sign(nVec.x) * hx : center.x + xFrac * hx;
  const py = Math.abs(nVec.y) > 0.5 ? center.y + Math.sign(nVec.y) * hy : center.y;
  const pz = Math.abs(nVec.z) > 0.5 ? center.z + Math.sign(nVec.z) * hz : center.z + zFrac * hz;
  outLocal.set(px, py, pz);
  return outLocal;
}

/** Construct one distinct twin-barrel auto-turret assembly (all shared geos/mats). */
function createTurretUnit(slotIndex, normal, localPos, scale) {
  const a = getSharedAssets();
  const group = new THREE.Group();
  group.name = `turret-mount-${slotIndex}`;
  group.userData.turretMount = true;
  group.userData.shared = true;
  group.position.copy(localPos);
  setMountQuaternion(normal, group.quaternion);
  group.scale.setScalar(scale);

  // Armored barbette base + golden trim collar
  const base = new THREE.Mesh(a.baseGeo, a.baseMat);
  base.position.set(0, 0.10, 0);
  base.userData.turretMount = true;
  group.add(base);

  const collar = new THREE.Mesh(a.collarGeo, a.collarMat);
  collar.position.set(0, 0.19, 0);
  collar.userData.turretMount = true;
  group.add(collar);

  // Slewing head (rotates around local +Y = mount normal)
  const yawGroup = new THREE.Group();
  yawGroup.name = `turret-yaw-${slotIndex}`;
  yawGroup.position.set(0, 0.24, 0);
  yawGroup.userData.turretMount = true;
  group.add(yawGroup);

  const dome = new THREE.Mesh(a.domeGeo, a.domeMat);
  dome.position.set(0, 0.16, 0);
  dome.userData.turretMount = true;
  yawGroup.add(dome);

  // Warm-gold targeting optic brow & crown lens (distinct silhouette tell)
  const visor = new THREE.Mesh(a.visorGeo, a.opticMat);
  visor.position.set(0, 0.25, -0.37);
  visor.userData.turretMount = true;
  yawGroup.add(visor);

  const crown = new THREE.Mesh(a.crownGeo, a.opticMat);
  crown.position.set(0, 0.37, 0.04);
  crown.userData.turretMount = true;
  yawGroup.add(crown);

  // Elevating twin barrels (rotates around local +X, always above mount plane)
  const pitchGroup = new THREE.Group();
  pitchGroup.name = `turret-pitch-${slotIndex}`;
  pitchGroup.position.set(0, 0.16, -0.10);
  pitchGroup.rotation.x = REST_PITCH;
  pitchGroup.userData.turretMount = true;
  yawGroup.add(pitchGroup);

  for (const side of [-1, 1]) {
    const barrel = new THREE.Mesh(a.barrelGeo, a.barrelMat);
    barrel.position.set(side * 0.17, 0, -0.48);
    barrel.userData.turretMount = true;
    pitchGroup.add(barrel);

    const tip = new THREE.Mesh(a.tipGeo, a.tipMat);
    tip.position.set(side * 0.17, 0, -0.94);
    tip.userData.turretMount = true;
    pitchGroup.add(tip);
  }

  return {
    slot: slotIndex,
    group,
    yawGroup,
    pitchGroup,
    normal: normal.clone(),
    mountQuat: group.quaternion.clone(),
    localPos: localPos.clone(),
    scale,
    yaw: 0,
    pitch: REST_PITCH,
    recoil: 0,
    muzzleLocal: new THREE.Vector3(0, 0, -1.04),
  };
}

/**
 * Remove any mounted turret rig from `host`. Shared geometries/materials stay
 * alive in the cache so releasing a ship never leaks or double-disposes them.
 */
export function removeTurretRig(host) {
  const rig = host?.userData?.turretRig;
  if (!rig) return;
  if (rig.container?.parent) rig.container.parent.remove(rig.container);
  delete host.userData.turretRig;
}

/**
 * Build or update visible turret mounts on `host` (`count` = 0, 1, or 2).
 *
 * Options:
 * - `mountParent`: Object3D where the visual container attaches (e.g. `rig.flesh`
 *   on the player ship so first-person visibility & bank follow the hull).
 * - `measureRoot`: Object3D whose meshes define hull bounds (defaults to `mountParent || host`).
 * - `classKey`: fallback scale class when no geometry exists yet.
 * - `force`: rebuild even if `count` matches (e.g. after async GLB swap).
 */
export function syncTurretRig(host, count, opts = {}) {
  if (!host) return null;
  const curatedSlots = Array.isArray(opts.turretSlots) && opts.turretSlots.length > 0
    ? opts.turretSlots.slice(0, 4)
    : null;
  const n = curatedSlots
    ? curatedSlots.length
    : (Number.isInteger(count) ? Math.max(0, Math.min(2, count)) : 0);
  const mountParent = opts.mountParent || host;
  const measureRoot = opts.measureRoot || mountParent;
  const existing = host.userData?.turretRig;

  if (n === 0) {
    if (existing) removeTurretRig(host);
    return null;
  }

  const sig = curatedSlots
    ? curatedSlots.map((s) => `${s.slotId || ''}:${s.modId || ''}:${s.size || 'S'}`).join('|')
    : `legacy:${n}`;

  if (
    existing &&
    !opts.force &&
    existing.count === n &&
    existing.sig === sig &&
    existing.mountParent === mountParent
  ) {
    return existing;
  }

  if (existing) removeTurretRig(host);

  const meshes = [];
  measureHullLocal(mountParent, measureRoot, opts.classKey, meshes);

  const useTopBottom = _size.x >= _size.y;
  const axisSpan = useTopBottom ? _size.y : _size.x;
  const longest = Math.max(_size.x, _size.y, _size.z, 2.0);
  const baseTurretScale = Math.max(0.42, Math.min(1.55, longest * 0.068));

  return withoutGlobalRandom(() => {
    const container = new THREE.Group();
    container.name = 'turret-rig';
    container.userData.turretMount = true;
    container.userData.shared = true;

    const mounts = [];
    if (curatedSlots) {
      for (let i = 0; i < curatedSlots.length; i++) {
        const slot = curatedSlots[i];
        const sizeMult = slot.size === 'L' ? 1.24 : slot.size === 'M' ? 1.06 : 0.90;
        const turretScale = Math.max(0.36, Math.min(1.75, baseTurretScale * sizeMult));
        const pos = new THREE.Vector3();
        const normal = new THREE.Vector3();
        sampleCuratedSurfacePoint(mountParent, meshes, slot.anchorHint, _center, _size, turretScale, pos, normal);
        const unit = createTurretUnit(i, normal, pos, turretScale);
        unit.slotId = typeof slot.slotId === 'string' ? slot.slotId : `turret_${i}`;
        unit.modId = typeof slot.modId === 'string' ? slot.modId : '';
        container.add(unit.group);
        mounts.push(unit);
      }
    } else {
      const normals = useTopBottom
        ? [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0)]
        : [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0)];
      for (let i = 0; i < n; i++) {
        const pos = new THREE.Vector3();
        sampleSurfacePoint(mountParent, meshes, normals[i], axisSpan, _size.z, _center, baseTurretScale, pos);
        const unit = createTurretUnit(i, normals[i], pos, baseTurretScale);
        container.add(unit.group);
        mounts.push(unit);
      }
    }

    mountParent.add(container);

    const rig = {
      count: n,
      sig,
      axis: useTopBottom ? 'y' : 'x',
      mountParent,
      container,
      mounts,
    };
    host.userData.turretRig = rig;
    return rig;
  });
}

/** Number of active mounted turrets on `host` (0..2). */
export function turretMountCount(host) {
  return host?.userData?.turretRig?.mounts?.length ?? 0;
}

/**
 * Compute world origin and outward hemisphere normal for turret `mountIndex`.
 * Works even for unmounted test stubs (falls back to dorsal/ventral ±Y on `host`).
 */
export function getTurretFrameWorld(host, mountIndex, outOrigin, outNormal) {
  const rig = host?.userData?.turretRig;
  const mount = rig?.mounts?.[mountIndex];
  if (mount && host) {
    // Use host transform + mount local position/normal (safe even before render updates matrixWorld).
    outOrigin.copy(mount.localPos);
    if (rig.mountParent && rig.mountParent !== host) {
      outOrigin.multiply(rig.mountParent.scale).applyQuaternion(rig.mountParent.quaternion).add(rig.mountParent.position);
    }
    outOrigin.applyQuaternion(host.quaternion).add(host.position);
    outNormal.copy(mount.normal).applyQuaternion(host.quaternion).normalize();
    return mount;
  }
  // Fallback for bare test Object3D without a visual rig: slot 0 = top (+Y), slot 1 = bottom (-Y).
  const sign = mountIndex === 1 ? -1 : 1;
  outNormal.set(0, sign, 0).applyQuaternion(host.quaternion).normalize();
  outOrigin.copy(host.position).addScaledVector(outNormal, 1.2);
  return null;
}

/**
 * World position of the barrel tips for turret `mountIndex`.
 * Spawns bolts directly from the physical turret barrels when present.
 */
export function getTurretMuzzleWorld(host, mountIndex, aimDirWorld, outPos) {
  const mount = getTurretFrameWorld(host, mountIndex, _v0, _v1);
  const scale = mount ? mount.scale : 0.6;
  // Start slightly above barbette center along mount normal, then step along firing direction to barrel tip.
  outPos.copy(_v0)
    .addScaledVector(_v1, 0.40 * scale)
    .addScaledVector(aimDirWorld, 1.05 * scale);
  return outPos;
}

/**
 * True iff `targetWorldPos` lies inside turret `mountIndex`'s coverage hemisphere.
 * Returns the dot product with the mount's outward normal, or -2 on degenerate vector.
 */
export function turretHemisphereDot(host, mountIndex, targetWorldPos) {
  getTurretFrameWorld(host, mountIndex, _v0, _v1);
  _v2.subVectors(targetWorldPos, _v0);
  const lenSq = _v2.lengthSq();
  if (lenSq < 1e-8) return 1;
  _v2.multiplyScalar(1 / Math.sqrt(lenSq));
  return _v2.dot(_v1);
}

export function isInTurretHemisphere(host, mountIndex, targetWorldPos) {
  return turretHemisphereDot(host, mountIndex, targetWorldPos) >= HEMISPHERE_DOT;
}

/**
 * Pick the NPC turret mount (0 or 1) that best covers `targetWorldPos`.
 * Returns -1 when no mounted turret covers that hemisphere.
 * When `host` has no visual rig (headless test stub), returns 0 if count >= 1.
 */
export function pickTurretMountForTarget(host, count, targetWorldPos) {
  if (!host || !targetWorldPos || count <= 0) return -1;
  let bestIdx = -1;
  let bestDot = HEMISPHERE_DOT - 1e-6;
  for (let i = 0; i < count; i++) {
    const d = turretHemisphereDot(host, i, targetWorldPos);
    if (d >= HEMISPHERE_DOT && d > bestDot) {
      bestDot = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Smoothly slew turret `mountIndex` toward `targetWorldPos` (or back to forward
 * rest when `targetWorldPos` is null) and decay barrel recoil.
 */
export function updateTurretAim(host, mountIndex, targetWorldPos, dt, reducedMotion = false, slewMult = 1) {
  const rig = host?.userData?.turretRig;
  const mount = rig?.mounts?.[mountIndex];
  if (!mount) return;

  let wantYaw = 0;
  let wantPitch = REST_PITCH;
  let tracking = false;

  if (targetWorldPos) {
    getTurretFrameWorld(host, mountIndex, _v0, _v1);
    _v2.subVectors(targetWorldPos, _v0);
    const lenSq = _v2.lengthSq();
    if (lenSq > 1e-6) {
      _v2.multiplyScalar(1 / Math.sqrt(lenSq));
      // Transform world target direction into mountGroup's local basis (+Y = normal, -Z = forward).
      _q0.copy(host.quaternion);
      if (rig.mountParent && rig.mountParent !== host) {
        _q0.multiply(rig.mountParent.quaternion);
      }
      _q0.multiply(mount.mountQuat);
      _qInv.copy(_q0).invert();
      _v3.copy(_v2).applyQuaternion(_qInv);
      if (_v3.y >= HEMISPHERE_DOT) {
        wantYaw = Math.atan2(-_v3.x, -_v3.z);
        const horiz = Math.hypot(_v3.x, _v3.z);
        wantPitch = Math.max(0, Math.min(MAX_PITCH, Math.atan2(_v3.y, horiz)));
        tracking = true;
      }
    }
  }

  const mul = Number.isFinite(slewMult) && slewMult > 0 ? slewMult : 1;
  const rate = (tracking ? SLEW_RATE : REST_RATE) * mul;
  const step = reducedMotion ? 1 : (1 - Math.exp(-rate * Math.max(dt, 0)));
  mount.yaw += shortestAngleDelta(mount.yaw, wantYaw) * step;
  mount.pitch += (wantPitch - mount.pitch) * step;
  mount.yawGroup.rotation.y = mount.yaw;
  mount.pitchGroup.rotation.x = mount.pitch;

  // Barrel recoil decay
  if (mount.recoil > 0) {
    mount.recoil = reducedMotion ? 0 : mount.recoil * Math.exp(-RECOIL_DECAY * Math.max(dt, 0));
    if (mount.recoil < 1e-4) mount.recoil = 0;
  }
  mount.pitchGroup.position.z = -0.10 + mount.recoil;
}

/** Kick barrel recoil on turret `mountIndex` when a shot spawns. */
export function kickTurretRecoil(host, mountIndex, reducedMotion = false) {
  if (reducedMotion) return;
  const mount = host?.userData?.turretRig?.mounts?.[mountIndex];
  if (!mount) return;
  mount.recoil = RECOIL_KICK;
}
