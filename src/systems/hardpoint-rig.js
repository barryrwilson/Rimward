/**
 * Shared 3D Curated Hardpoint Mounting Rig (Phase 2 — #442).
 *
 * Mounts distinct low-poly hardware pods (cannons, beams/plasma/disruptors,
 * railguns, ordnance racks, mining lances, utility clamps) onto curated
 * hull socket anchors snapped to actual hull surfaces via `sampleCuratedSurfacePoint`.
 *
 * Resource & perf contracts:
 * - Geometries and materials are built once and tagged `userData.shared = true`.
 * - Zero per-frame allocations on steady frames (signature cache skips rebuilds).
 * - Never sets `userData.wkey` (reserved for live projectiles in combat.js).
 * - Never modifies living hull swim geometry or `engine-effect` nodes.
 */

import * as THREE from 'three';
import { getHullLayout } from '../game/hull-sockets.js';
import { getModule } from '../game/modules.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import {
  measureHullLocal,
  sampleCuratedSurfacePoint,
  setMountQuaternion,
} from './turret-rig.js';

let _assets = null;

function getSharedAssets() {
  if (_assets) return _assets;
  return withoutGlobalRandom(() => {
    const cradleGeo = new THREE.BoxGeometry(0.46, 0.24, 0.62);
    const collarGeo = new THREE.CylinderGeometry(0.20, 0.24, 0.14, 10);
    const cannonBarrelGeo = new THREE.CylinderGeometry(0.055, 0.072, 1.08, 8);
    cannonBarrelGeo.rotateX(-Math.PI / 2);
    const muzzleGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.14, 8);
    muzzleGeo.rotateX(-Math.PI / 2);

    const emitterBodyGeo = new THREE.CylinderGeometry(0.18, 0.25, 0.72, 10);
    emitterBodyGeo.rotateX(-Math.PI / 2);
    const lensGeo = new THREE.SphereGeometry(0.16, 10, 8);
    const finGeo = new THREE.BoxGeometry(0.06, 0.24, 0.50);

    const railCapGeo = new THREE.BoxGeometry(0.36, 0.24, 0.52);
    const railBarGeo = new THREE.BoxGeometry(0.07, 0.12, 1.48);
    const railCoreGeo = new THREE.BoxGeometry(0.08, 0.06, 1.32);

    const podBoxGeo = new THREE.BoxGeometry(0.56, 0.34, 0.78);
    const tubeGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.20, 8);
    tubeGeo.rotateX(-Math.PI / 2);

    const mineRingGeo = new THREE.TorusGeometry(0.22, 0.045, 8, 14);
    const mineProngGeo = new THREE.BoxGeometry(0.05, 0.05, 0.56);
    const mineCoreGeo = new THREE.SphereGeometry(0.13, 8, 6);

    const utilClampGeo = new THREE.BoxGeometry(0.48, 0.26, 0.52);
    const utilArmGeo = new THREE.BoxGeometry(0.08, 0.10, 0.44);
    const utilGlowGeo = new THREE.BoxGeometry(0.28, 0.08, 0.12);

    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x455266,
      roughness: 0.42,
      metalness: 0.74,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x2c3645,
      roughness: 0.48,
      metalness: 0.78,
    });
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x9aa8bd,
      roughness: 0.26,
      metalness: 0.86,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xd4a446,
      emissive: 0x3f2806,
      emissiveIntensity: 0.3,
      roughness: 0.32,
      metalness: 0.78,
    });

    // Subtle self-lit tips/lenses kept below UnrealBloomPass 1.45 threshold.
    const energyGlowMat = new THREE.MeshBasicMaterial({ color: 0x6fd2e0 });
    const plasmaGlowMat = new THREE.MeshBasicMaterial({ color: 0xff9b42 });
    const disruptorGlowMat = new THREE.MeshBasicMaterial({ color: 0x7b96ff });
    const railGlowMat = new THREE.MeshBasicMaterial({ color: 0xaee8ff });
    const ordnanceTipMat = new THREE.MeshBasicMaterial({ color: 0xe06a5a });
    const miningGlowMat = new THREE.MeshBasicMaterial({ color: 0xffbe55 });
    const utilityGlowMat = new THREE.MeshBasicMaterial({ color: 0x66d9b8 });

    const geos = [
      cradleGeo, collarGeo, cannonBarrelGeo, muzzleGeo,
      emitterBodyGeo, lensGeo, finGeo,
      railCapGeo, railBarGeo, railCoreGeo,
      podBoxGeo, tubeGeo,
      mineRingGeo, mineProngGeo, mineCoreGeo,
      utilClampGeo, utilArmGeo, utilGlowGeo,
    ];
    const mats = [
      housingMat, darkMat, barrelMat, trimMat,
      energyGlowMat, plasmaGlowMat, disruptorGlowMat,
      railGlowMat, ordnanceTipMat, miningGlowMat, utilityGlowMat,
    ];
    for (let i = 0; i < geos.length; i++) geos[i].userData.shared = true;
    for (let i = 0; i < mats.length; i++) mats[i].userData.shared = true;

    _assets = {
      cradleGeo, collarGeo, cannonBarrelGeo, muzzleGeo,
      emitterBodyGeo, lensGeo, finGeo,
      railCapGeo, railBarGeo, railCoreGeo,
      podBoxGeo, tubeGeo,
      mineRingGeo, mineProngGeo, mineCoreGeo,
      utilClampGeo, utilArmGeo, utilGlowGeo,
      housingMat, darkMat, barrelMat, trimMat,
      energyGlowMat, plasmaGlowMat, disruptorGlowMat,
      railGlowMat, ordnanceTipMat, miningGlowMat, utilityGlowMat,
    };
    return _assets;
  });
}

const _center = new THREE.Vector3();
const _size = new THREE.Vector3();
const _m0 = new THREE.Vector3();
const _m1 = new THREE.Vector3();

const FALLBACK_HULL_HALF = Object.freeze({
  light: Object.freeze([3.2, 1.8, 4.4]),
  cutter: Object.freeze([3.6, 1.9, 5.2]),
  heavy: Object.freeze([5.0, 2.6, 6.4]),
  ace: Object.freeze([3.4, 1.7, 5.0]),
  freighter: Object.freeze([6.4, 3.6, 8.8]),
  frigate: Object.freeze([9.5, 4.8, 14.5]),
});
const _aftQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

/** Map a catalog module to its distinct hardware visual archetype. */
export function hardwareArchetypeFor(mod) {
  if (!mod) return 'cannon';
  const fam = mod.family || '';
  if (fam === 'rail') return 'rail';
  if (fam === 'beam' || fam === 'plasma' || fam === 'disruptor' || fam === 'emp') return 'emitter';
  if (fam === 'missile' || fam === 'torpedo' || fam === 'swarm' || mod.weaponKind === 'ordnance') return 'ordnance';
  if (fam === 'mining' || mod.weaponKind === 'mining') return 'mining';
  if (fam === 'tractor' || fam === 'mine' || mod.weaponKind === 'utility_beam' || mod.weaponKind === 'utility_aft') {
    return 'utility';
  }
  return 'cannon';
}

function glowMatFor(a, mod) {
  const fam = mod?.family || '';
  if (fam === 'plasma') return a.plasmaGlowMat;
  if (fam === 'disruptor' || fam === 'emp') return a.disruptorGlowMat;
  if (fam === 'rail') return a.railGlowMat;
  if (fam === 'mining') return a.miningGlowMat;
  if (fam === 'tractor' || fam === 'mine') return a.utilityGlowMat;
  if (fam === 'missile' || fam === 'torpedo' || fam === 'swarm') return a.ordnanceTipMat;
  return a.energyGlowMat;
}

function tagHardpointNode(node) {
  node.userData.hardpointMount = true;
  node.userData.shared = true;
  return node;
}

function buildPodGroup(slotId, mod, normal, localPos, scale, facing) {
  const a = getSharedAssets();
  const group = tagHardpointNode(new THREE.Group());
  group.name = `hardpoint-${slotId}`;
  group.position.copy(localPos);
  if (facing === 'aft') {
    group.quaternion.copy(_aftQuat);
  } else {
    setMountQuaternion(normal, group.quaternion);
  }
  group.scale.setScalar(scale);

  const kind = hardwareArchetypeFor(mod);
  const glow = glowMatFor(a, mod);
  group.userData.hardpointKind = kind;
  group.userData.slotId = slotId;
  group.userData.modId = mod?.id || '';

  // Base collar seated into hull skin
  const collar = tagHardpointNode(new THREE.Mesh(a.collarGeo, a.darkMat));
  collar.position.set(0, 0.06, 0);
  group.add(collar);

  if (kind === 'rail') {
    const cap = tagHardpointNode(new THREE.Mesh(a.railCapGeo, a.housingMat));
    cap.position.set(0, 0.22, 0.08);
    group.add(cap);
    for (const side of [-1, 1]) {
      const rail = tagHardpointNode(new THREE.Mesh(a.railBarGeo, a.barrelMat));
      rail.position.set(side * 0.13, 0.22, -0.58);
      group.add(rail);
    }
    const core = tagHardpointNode(new THREE.Mesh(a.railCoreGeo, glow));
    core.position.set(0, 0.22, -0.54);
    group.add(core);
  } else if (kind === 'emitter') {
    const body = tagHardpointNode(new THREE.Mesh(a.emitterBodyGeo, a.housingMat));
    body.position.set(0, 0.24, -0.14);
    group.add(body);
    const lens = tagHardpointNode(new THREE.Mesh(a.lensGeo, glow));
    lens.position.set(0, 0.24, -0.54);
    group.add(lens);
    for (const side of [-1, 1]) {
      const fin = tagHardpointNode(new THREE.Mesh(a.finGeo, a.trimMat));
      fin.position.set(side * 0.21, 0.24, -0.10);
      group.add(fin);
    }
  } else if (kind === 'ordnance') {
    const box = tagHardpointNode(new THREE.Mesh(a.podBoxGeo, a.housingMat));
    box.position.set(0, 0.26, -0.06);
    group.add(box);
    const tubes = mod?.family === 'torpedo'
      ? [[-0.14, 0.26], [0.14, 0.26]]
      : [[-0.14, 0.34], [0.14, 0.34], [-0.14, 0.19], [0.14, 0.19]];
    for (let i = 0; i < tubes.length; i++) {
      const [tx, ty] = tubes[i];
      const tube = tagHardpointNode(new THREE.Mesh(a.tubeGeo, glow));
      tube.position.set(tx, ty, -0.44);
      group.add(tube);
    }
  } else if (kind === 'mining') {
    const cradle = tagHardpointNode(new THREE.Mesh(a.cradleGeo, a.trimMat));
    cradle.position.set(0, 0.20, 0.0);
    group.add(cradle);
    const ring = tagHardpointNode(new THREE.Mesh(a.mineRingGeo, a.barrelMat));
    ring.position.set(0, 0.24, -0.46);
    group.add(ring);
    const core = tagHardpointNode(new THREE.Mesh(a.mineCoreGeo, glow));
    core.position.set(0, 0.24, -0.42);
    group.add(core);
    for (let p = 0; p < 3; p++) {
      const ang = (p * Math.PI * 2) / 3;
      const prong = tagHardpointNode(new THREE.Mesh(a.mineProngGeo, a.housingMat));
      prong.position.set(Math.cos(ang) * 0.18, 0.24 + Math.sin(ang) * 0.18, -0.34);
      group.add(prong);
    }
  } else if (kind === 'utility') {
    const clamp = tagHardpointNode(new THREE.Mesh(a.utilClampGeo, a.housingMat));
    clamp.position.set(0, 0.20, 0);
    group.add(clamp);
    for (const side of [-1, 1]) {
      const arm = tagHardpointNode(new THREE.Mesh(a.utilArmGeo, a.trimMat));
      arm.position.set(side * 0.22, 0.22, -0.26);
      group.add(arm);
    }
    const bar = tagHardpointNode(new THREE.Mesh(a.utilGlowGeo, glow));
    bar.position.set(0, 0.22, -0.30);
    group.add(bar);
  } else {
    // Cannon / Pulse / Kinetic / Flak
    const cradle = tagHardpointNode(new THREE.Mesh(a.cradleGeo, a.housingMat));
    cradle.position.set(0, 0.20, 0.02);
    group.add(cradle);
    const offsets = mod?.family === 'kinetic' ? [-0.12, 0, 0.12] : [-0.11, 0.11];
    for (let i = 0; i < offsets.length; i++) {
      const ox = offsets[i];
      const barrel = tagHardpointNode(new THREE.Mesh(a.cannonBarrelGeo, a.barrelMat));
      barrel.position.set(ox, 0.22, -0.46);
      group.add(barrel);
      const tip = tagHardpointNode(new THREE.Mesh(a.muzzleGeo, glow));
      tip.position.set(ox, 0.22, -0.96);
      group.add(tip);
    }
  }

  return group;
}

/** Remove any mounted hardpoint rig from `host` without disposing shared assets. */
export function removeHardpointRig(host) {
  const rig = host?.userData?.hardpointRig;
  if (!rig) return;
  if (rig.container?.parent) rig.container.parent.remove(rig.container);
  delete host.userData.hardpointRig;
}

/**
 * Resolve local-space snapped anchor coordinates & outward normals for EVERY
 * external hardpoint socket on `classKey` relative to `spaceRoot`.
 * Reused identically by both `syncHardpointRig` and `drydock-bay.js`.
 */
export function resolveHullSocketAnchors(spaceRoot, measureRoot, classKey) {
  const layout = getHullLayout(classKey);
  if (!layout) return [];
  const meshes = [];
  measureHullLocal(spaceRoot, measureRoot || spaceRoot, classKey, meshes, _center, _size);
  const longest = Math.max(_size.x, _size.y, _size.z, 2.0);
  const baseScale = Math.max(0.38, Math.min(1.45, longest * 0.062));
  const hullCenter = _center.clone();
  const hullSize = _size.clone();

  const out = [];
  for (let i = 0; i < layout.hardpoints.length; i++) {
    const slot = layout.hardpoints[i];
    const sizeMult = slot.size === 'L' ? 1.25 : slot.size === 'M' ? 1.04 : 0.86;
    const scale = Math.max(0.32, Math.min(1.65, baseScale * sizeMult));
    const localPos = new THREE.Vector3();
    const normal = new THREE.Vector3();
    sampleCuratedSurfacePoint(spaceRoot, meshes, slot.anchorHint, hullCenter, hullSize, scale, localPos, normal);
    out.push({
      slot,
      localPos,
      normal,
      scale,
      hullCenter,
      hullSize,
    });
  }
  return out;
}

/**
 * Extract curated turret slot descriptors from a fit so `syncTurretRig` snaps
 * each turret onto its authored socket anchor.
 */
export function extractCuratedTurretSlots(fit, classKey) {
  const layout = getHullLayout(classKey);
  if (!layout || !fit || typeof fit !== 'object') return [];
  const out = [];
  for (let i = 0; i < layout.hardpoints.length; i++) {
    const slot = layout.hardpoints[i];
    if (!Object.prototype.hasOwnProperty.call(fit, slot.id)) continue;
    const modId = fit[slot.id]?.mod;
    const mod = typeof modId === 'string' ? getModule(modId) : null;
    if (!mod || mod.category !== 'turret') continue;
    out.push({
      slotId: slot.id,
      modId: mod.id,
      family: mod.family,
      size: mod.size,
      facing: slot.facing,
      anchorHint: slot.anchorHint,
    });
  }
  return out;
}

/**
 * Build or update visible non-turret external weapon/ordnance/mining/utility
 * hardware pods on `host` from `fit`.
 */
export function syncHardpointRig(host, fit, classKey, opts = {}) {
  if (!host) return null;
  const layout = getHullLayout(classKey);
  const mountParent = opts.mountParent || host;
  const measureRoot = opts.measureRoot || mountParent;
  const existing = host.userData?.hardpointRig;

  if (!layout || !fit || typeof fit !== 'object') {
    if (existing) removeHardpointRig(host);
    return null;
  }

  // Collect fitted non-turret external hardpoints & deterministic signature
  const wanted = [];
  let sig = `${layout.classKey}`;
  for (let i = 0; i < layout.hardpoints.length; i++) {
    const slot = layout.hardpoints[i];
    if (!Object.prototype.hasOwnProperty.call(fit, slot.id)) continue;
    const modId = fit[slot.id]?.mod;
    const mod = typeof modId === 'string' ? getModule(modId) : null;
    if (!mod || mod.category === 'turret') continue;
    wanted.push({ slot, mod });
    sig += `|${slot.id}:${mod.id}`;
  }

  if (wanted.length === 0) {
    if (existing) removeHardpointRig(host);
    return null;
  }

  if (
    existing &&
    !opts.force &&
    existing.sig === sig &&
    existing.mountParent === mountParent
  ) {
    return existing;
  }

  if (existing) removeHardpointRig(host);

  const meshes = [];
  measureHullLocal(mountParent, measureRoot, layout.classKey, meshes, _center, _size);
  const longest = Math.max(_size.x, _size.y, _size.z, 2.0);
  const baseScale = Math.max(0.38, Math.min(1.45, longest * 0.062));

  return withoutGlobalRandom(() => {
    const container = tagHardpointNode(new THREE.Group());
    container.name = 'hardpoint-rig';

    const mounts = [];
    for (let i = 0; i < wanted.length; i++) {
      const { slot, mod } = wanted[i];
      const sizeMult = mod.size === 'L' ? 1.25 : mod.size === 'M' ? 1.04 : 0.86;
      const scale = Math.max(0.32, Math.min(1.65, baseScale * sizeMult));
      const localPos = new THREE.Vector3();
      const normal = new THREE.Vector3();
      sampleCuratedSurfacePoint(mountParent, meshes, slot.anchorHint, _center, _size, scale, localPos, normal);
      const pod = buildPodGroup(slot.id, mod, normal, localPos, scale, slot.facing);
      container.add(pod);
      mounts.push({
        slotId: slot.id,
        modId: mod.id,
        kind: pod.userData.hardpointKind,
        facing: slot.facing,
        localPos,
        normal,
        scale,
        group: pod,
      });
    }

    mountParent.add(container);

    const rig = {
      sig,
      count: mounts.length,
      mountParent,
      container,
      mounts,
    };
    host.userData.hardpointRig = rig;
    return rig;
  });
}

/** Number of active non-turret external hardware pods on `host`. */
export function hardpointMountCount(host) {
  return host?.userData?.hardpointRig?.mounts?.length ?? 0;
}

/**
 * Resolve world-space muzzle origin (and optional forward direction) for curated
 * hardpoint `slotId` on `host`. Uses the snapped 3D pod mount when mounted, or
 * deterministic class socket anchor hints on headless test stubs. Zero allocations.
 */
export function getHardpointMuzzleWorld(host, slotId, classKey, outPos, outForward = null) {
  if (!host || !outPos) return false;
  const rig = host.userData?.hardpointRig;
  if (rig && Array.isArray(rig.mounts)) {
    for (let i = 0; i < rig.mounts.length; i++) {
      const m = rig.mounts[i];
      if (!m || m.slotId !== slotId) continue;
      const dirZ = m.facing === 'aft' ? 1 : -1;
      outPos.copy(m.localPos);
      outPos.z += dirZ * 0.72 * (m.scale || 0.6);
      if (rig.mountParent && rig.mountParent !== host) {
        outPos.multiply(rig.mountParent.scale)
          .applyQuaternion(rig.mountParent.quaternion)
          .add(rig.mountParent.position);
      }
      outPos.applyQuaternion(host.quaternion).add(host.position);
      if (outForward) {
        outForward.set(0, 0, dirZ).applyQuaternion(host.quaternion).normalize();
      }
      return true;
    }
  }
  // Headless / unmounted fallback: derive socket world offset from authored anchorHint
  const layout = getHullLayout(classKey);
  const slot = layout?.slots?.[slotId];
  if (slot && slot.anchorHint) {
    const half = FALLBACK_HULL_HALF[layout.classKey] || FALLBACK_HULL_HALF.light;
    const h = slot.anchorHint;
    const n = h.normal || [0, 0, -1];
    const dirZ = slot.facing === 'aft' ? 1 : -1;
    const lx = (h.xFrac || 0) * half[0] + n[0] * 0.55;
    const ly = n[1] * half[1] * 0.72;
    const lz = (h.zFrac || 0) * half[2] + dirZ * 1.15;
    _m0.set(lx, ly, lz);
    outPos.copy(_m0).applyQuaternion(host.quaternion).add(host.position);
    if (outForward) {
      outForward.set(0, 0, dirZ).applyQuaternion(host.quaternion).normalize();
    }
    return true;
  }
  _m1.set(0, 0, -1).applyQuaternion(host.quaternion);
  outPos.copy(host.position).addScaledVector(_m1, 3.0);
  if (outForward) outForward.copy(_m1);
  return false;
}
