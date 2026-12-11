import * as THREE from 'three';
import { U, SYSTEMS, RECOVERY_HAZARD_PATROL } from './state.js';
import { spawnPod } from './pods.js';
import { localDir, vec3 } from './agent-schema.js';

// Only the contract persists. Its bounded marker and session-only site guards
// are rebuilt from real aftermath with zero new persisted fields.
const markers = new WeakMap();
const siteGuards = new WeakMap();
const zero = new THREE.Vector3();
export const RECOVERY_COLD = 'Cannot recover: wreck or marker expired. Check Jobs for another posting.';
export const RECOVERY_POD_TINT = 0xd4a44a;

function hashStringUnit(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) / 4294967296;
}

/**
 * Pure, prototype-safe, zero-RNG wreck-site hazard profile (#479).
 * Pairs #375's pirate-stock hazard tiers with real site guards:
 *  - High hazard (`cast.pirates >= 5`, 1.5x pay): 2 raiders, aggressive lead.
 *  - Moderate hazard (`cast.pirates >= 3`, 1.25x pay) on replenished lane
 *    wrecks (`aft-rep-*`): 1 patrolling raider.
 *  - Low/zero pirate systems (0..2 pirates) & calm fixtures: 0 guards.
 */
export function recoverySiteHazardProfile(sysId, wreckId = '') {
  if (typeof sysId !== 'string' || !Object.hasOwn(SYSTEMS, sysId)) {
    return { tier: 'calm', guardCount: 0, aggressiveLead: false };
  }
  const raw = SYSTEMS[sysId]?.cast?.pirates;
  const pirates = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
  const isReplenished = typeof wreckId === 'string' && wreckId.startsWith('aft-rep-');
  if (pirates >= RECOVERY_HAZARD_PATROL.highMinPirates) {
    return { tier: 'high', guardCount: RECOVERY_HAZARD_PATROL.highCount, aggressiveLead: true };
  }
  if (pirates >= RECOVERY_HAZARD_PATROL.moderateMinPirates && isReplenished) {
    return { tier: 'moderate', guardCount: RECOVERY_HAZARD_PATROL.moderateCount, aggressiveLead: false };
  }
  return { tier: 'calm', guardCount: 0, aggressiveLead: false };
}

/**
 * Deterministic, zero-RNG 3-waypoint triangular patrol orbit around `wreckPos`,
 * with every waypoint strictly pushed outside `lawClearance` from `stationPos`.
 */
export function buildWreckOrbitWaypoints(
  wreckPos,
  stationPos = null,
  guardIndex = 0,
  orbitRadius = RECOVERY_HAZARD_PATROL.orbitRadius,
  salt = '',
) {
  const wp = vec3(wreckPos);
  if (!wp) return null;
  const sp = vec3(stationPos);
  const r = Number.isFinite(orbitRadius) && orbitRadius > 20 ? orbitRadius : RECOVERY_HAZARD_PATROL.orbitRadius;
  const clearance = RECOVERY_HAZARD_PATROL.lawClearance;
  const baseAngle = hashStringUnit(String(salt || '')) * Math.PI * 2 + (Number(guardIndex) || 0) * Math.PI;
  const ySign = (Number(guardIndex) || 0) % 2 === 0 ? 1 : -1;
  const route = [];
  for (let i = 0; i < 3; i++) {
    const a = baseAngle + (i / 3) * Math.PI * 2;
    let x = wp[0] + Math.cos(a) * r;
    let y = wp[1] + ySign * (i === 1 ? 24 : -14);
    let z = wp[2] + Math.sin(a) * r;
    if (sp) {
      const dx = x - sp[0];
      const dy = y - sp[1];
      const dz = z - sp[2];
      const d = Math.hypot(dx, dy, dz);
      if (d < clearance) {
        if (d > 1e-4) {
          const scale = clearance / d;
          x = sp[0] + dx * scale;
          y = sp[1] + dy * scale;
          z = sp[2] + dz * scale;
        } else {
          x = sp[0] + clearance;
        }
      }
    }
    route.push({ x: Math.round(x), y: Math.round(y), z: Math.round(z) });
  }
  const legLens = [];
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i];
    const b = route[i + 1];
    legLens.push(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  return { route, legLens };
}

function cloneRoutePlain(route) {
  if (!Array.isArray(route) || route.length < 2) return null;
  const out = [];
  for (let i = 0; i < route.length; i++) {
    const p = vec3(route[i]);
    if (!p) return null;
    out.push({ x: p[0], y: p[1], z: p[2] });
  }
  return out;
}

function liveShipForRecord(ctx, recId) {
  const ships = ctx?.ships;
  if (!Array.isArray(ships) || !recId) return null;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (s && s.record && s.record.id === recId) return s;
  }
  return null;
}

function releaseRecoverySiteGuards(ctx, entry) {
  if (!entry || !(entry.guards instanceof Map)) return;
  for (const [recId, saved] of entry.guards) {
    const rec = saved?.rec;
    if (!rec || rec.state !== 'enroute') continue;
    if (!Array.isArray(saved.origRoute) || saved.origRoute.length < 2) continue;
    rec.route = saved.origRoute;
    rec.legLens = Array.isArray(saved.origLegLens) ? saved.origLegLens.slice() : undefined;
    if (!rec.live) {
      rec.leg = 0;
      rec.legT = 0;
      rec.dir = 1;
    } else {
      const live = liveShipForRecord(ctx, recId);
      if (live?.ai && !live.ai.target && live.ai.mode !== 'flee' && live.ai.mode !== 'drift') {
        live.ai.waypoints = saved.origRoute;
        live.ai.wp = 0;
      }
    }
  }
  entry.guards.clear();
}

function assignRecoverySiteGuards(ctx, job, wreck) {
  if (!ctx?.world || !job || !wreck) return;
  let map = siteGuards.get(ctx);
  if (!map) siteGuards.set(ctx, map = new Map());
  const existing = map.get(job.id);
  if (existing && existing.job === job) return;
  if (existing) {
    releaseRecoverySiteGuards(ctx, existing);
    map.delete(job.id);
  }
  const wp = vec3(wreck.position);
  const sysId = job.originSystem;
  const profile = recoverySiteHazardProfile(sysId, job.wreckId);
  const entry = {
    job,
    system: sysId,
    wreckPos: wp,
    aggressiveRecId: null,
    guards: new Map(),
  };
  map.set(job.id, entry);
  if (profile.guardCount <= 0 || !wp) return;

  const sp = vec3(SYSTEMS[sysId]?.station?.position);
  if (sp) {
    const stDist = Math.hypot(wp[0] - sp[0], wp[1] - sp[1], wp[2] - sp[2]);
    if (!(stDist >= RECOVERY_HAZARD_PATROL.minStationDist)) return;
  }

  const records = Array.isArray(ctx.world.records) ? ctx.world.records : [];
  if (records.length === 0) return;

  const activeHuntRecs = new Set();
  const jobs = Array.isArray(ctx.world.jobs) ? ctx.world.jobs : [];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j && j.kind === 'hunt' && (j.state === 'offered' || j.state === 'accepted') && typeof j.recordId === 'string') {
      activeHuntRecs.add(j.recordId);
    }
  }
  const alreadyGuarding = new Set();
  for (const other of map.values()) {
    if (!other || other === entry) continue;
    for (const rid of other.guards.keys()) alreadyGuarding.add(rid);
  }

  const offscreen = [];
  const idleLive = [];
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (!rec || rec.role !== 'pirate' || rec.state !== 'enroute') continue;
    if (rec.system && rec.system !== sysId) continue;
    if (typeof rec.id !== 'string' || !rec.id) continue;
    if (rec.escape) continue;
    if (activeHuntRecs.has(rec.id) || alreadyGuarding.has(rec.id)) continue;
    if (!rec.live) {
      offscreen.push(rec);
    } else {
      const live = liveShipForRecord(ctx, rec.id);
      if (!live || !live.state || !live.ai) continue;
      if (live.state.destroyed || live.state.disabled || live.state.surrendered) continue;
      if (live.ai.mode === 'flee' || live.ai.mode === 'drift' || live.ai.target) continue;
      idleLive.push({ rec, live });
    }
  }

  const picked = [];
  for (let i = 0; i < offscreen.length && picked.length < profile.guardCount; i++) {
    picked.push({ rec: offscreen[i], live: null });
  }
  for (let i = 0; i < idleLive.length && picked.length < profile.guardCount; i++) {
    picked.push(idleLive[i]);
  }

  for (let gIdx = 0; gIdx < picked.length; gIdx++) {
    const { rec, live } = picked[gIdx];
    const orbit = buildWreckOrbitWaypoints(wp, sp, gIdx, RECOVERY_HAZARD_PATROL.orbitRadius, job.wreckId);
    if (!orbit) continue;
    const origRoute = cloneRoutePlain(rec.route);
    const origLegLens = Array.isArray(rec.legLens) ? rec.legLens.slice() : null;
    rec.route = orbit.route;
    rec.legLens = orbit.legLens;
    if (!rec.live) {
      rec.leg = 0;
      rec.legT = 0;
      rec.dir = 1;
    } else if (live?.ai) {
      live.ai.waypoints = orbit.route;
      live.ai.wp = 0;
    }
    entry.guards.set(rec.id, { rec, origRoute, origLegLens });
    if (gIdx === 0 && profile.aggressiveLead) {
      entry.aggressiveRecId = rec.id;
    }
  }
}

/**
 * Session-only lookup for npc.js: returns guard metadata when `live` is
 * currently assigned to contest an active recovery wreck in the current system.
 */
export function recoverySiteGuardInfo(ctx, live) {
  const map = ctx ? siteGuards.get(ctx) : null;
  if (!map || map.size === 0) return null;
  const recId = live?.record?.id;
  if (typeof recId !== 'string' || !recId) return null;
  const curSys = ctx.world?.currentSystem;
  for (const [jobId, entry] of map) {
    if (!entry || entry.system !== curSys) continue;
    if (!entry.guards.has(recId)) continue;
    return {
      jobId,
      aggressive: entry.aggressiveRecId === recId,
      wreckPos: entry.wreckPos,
    };
  }
  return null;
}

/**
 * Session-only lookup for traffic.js: true when `rec` is assigned to guard an
 * active uncollected recovery wreck in the current system.
 */
export function isRecoveryGuardRecord(ctx, rec) {
  const map = ctx ? siteGuards.get(ctx) : null;
  if (!map || map.size === 0) return false;
  const recId = rec?.id;
  if (typeof recId !== 'string' || !recId) return false;
  const curSys = ctx.world?.currentSystem;
  for (const entry of map.values()) {
    if (!entry || entry.system !== curSys) continue;
    if (entry.job?.collected === true) continue;
    if (entry.guards.has(recId)) return true;
  }
  return false;
}

const emptyRaycast = () => {};
let sharedBeacon = null;

function ensureRecoveryBeaconShared() {
  if (sharedBeacon) return sharedBeacon;
  const innerGeo = new THREE.TorusGeometry(4.5, 0.22, 8, 32);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerGeo = new THREE.TorusGeometry(7.2, 0.16, 8, 32);
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0x7dd87d,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  let flareMat = null;
  try {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const g = canvas.getContext && canvas.getContext('2d');
      if (g && typeof g.createRadialGradient === 'function') {
        const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0.0, 'rgba(255, 250, 224, 1.0)');
        grad.addColorStop(0.24, 'rgba(255, 210, 122, 0.75)');
        grad.addColorStop(0.58, 'rgba(125, 216, 125, 0.24)');
        grad.addColorStop(1.0, 'rgba(125, 216, 125, 0.0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        flareMat = new THREE.SpriteMaterial({
          map: tex,
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
      }
    }
  } catch {
    flareMat = null;
  }
  sharedBeacon = { innerGeo, innerMat, outerGeo, outerMat, flareMat };
  return sharedBeacon;
}

function attachRecoveryBeacon(pod) {
  if (!pod || !pod.mesh) return;
  const shared = ensureRecoveryBeaconShared();
  const group = new THREE.Group();
  group.name = 'recovery-beacon';
  const innerRing = new THREE.Mesh(shared.innerGeo, shared.innerMat);
  innerRing.rotation.set(0.65, 0.25, 0);
  const outerRing = new THREE.Mesh(shared.outerGeo, shared.outerMat);
  outerRing.rotation.set(-0.55, 0, 0.85);
  group.add(innerRing);
  group.add(outerRing);
  let flare = null;
  if (shared.flareMat) {
    flare = new THREE.Sprite(shared.flareMat);
    flare.scale.set(18, 18, 1);
    group.add(flare);
  }
  group.raycast = emptyRaycast;
  group.traverse((o) => { o.raycast = emptyRaycast; });
  pod.mesh.add(group);
  pod.recoveryBeacon = { group, innerRing, outerRing, flare };
}

export function recoveryWreck(ctx, job) {
  return (ctx.world.aftermath || []).find(a => a.id === job.wreckId
    && a.kind === 'wreck' && a.system === job.originSystem
    && a.expiresAt > ctx.world.time && vec3(a.position));
}

export function recoveryPod(ctx, job) {
  return markers.get(ctx)?.get(job.id) || null;
}

export function tickRecovery(ctx) {
  let changed = false;
  let live = markers.get(ctx);
  if (!live) markers.set(ctx, live = new Map());
  const jobs = ctx.world.jobs || [];
  for (const [id, pod] of live) {
    const job = jobs.find(j => j.id === id && j.kind === 'recovery');
    if (job === pod.recoveryJob && job?.state === 'accepted' && !job.collected && job.deadline === pod.recoveryDeadline
      && ctx.world.time >= pod.bornAt) {
      if ((ctx.lastEvents || []).some(ev => ev.type === 'podCollected' && ev.pod === pod
        && ev.t < job.deadline && ev.t >= pod.bornAt)) {
        job.collected = true;
        changed = true;
        ctx.emit('commLine', { text: 'Recovery canister aboard. Return to the issuing dock for payment.' });
      } else if (ctx.world.currentSystem === job.originSystem && ctx.world.time < job.deadline
        && ctx.pods.includes(pod) && recoveryWreck(ctx, job)) continue;
    }
    ctx.scene.remove(pod.mesh);
    const i = ctx.pods.indexOf(pod);
    if (i >= 0) ctx.pods.splice(i, 1);
    live.delete(id);
  }
  // Issue #479: release session-only wreck-site pirate patrols once a recovery
  // contract settles, fails, changes system, or the pilot returns safely to dock.
  const guardMap = siteGuards.get(ctx);
  if (guardMap && guardMap.size > 0) {
    for (const [id, entry] of guardMap) {
      const job = jobs.find((j) => j && j.id === id && j.kind === 'recovery');
      const keep = job === entry.job
        && job?.state === 'accepted'
        && entry.system === ctx.world.currentSystem
        && !(job.collected && ctx.flags?.docked === true);
      if (!keep) {
        releaseRecoverySiteGuards(ctx, entry);
        guardMap.delete(id);
      }
    }
  }
  for (const job of jobs) {
    if (job.kind !== 'recovery' || job.state !== 'accepted' || job.collected) continue;
    const wreck = recoveryWreck(ctx, job);
    if (!wreck || !Number.isFinite(job.deadline) || ctx.world.time >= job.deadline) {
      job.state = 'failed';
      changed = true;
      ctx.emit('commLine', { text: RECOVERY_COLD });
      continue;
    }
    if (job.originSystem !== ctx.world.currentSystem) continue;
    if (!live.has(job.id)) {
      const pod = spawnPod(
        ctx,
        [{ commodity: 'refinedMetals', units: 2 }],
        new THREE.Vector3().fromArray(vec3(wreck.position)),
        zero,
        RECOVERY_POD_TINT,
      );
      attachRecoveryBeacon(pod);
      pod.ttl = job.deadline - pod.bornAt;
      pod.recoveryDeadline = job.deadline;
      pod.recoveryJob = job; // restore replaces jobs: discard that timeline's pod/events
      live.set(job.id, pod);
    }
    assignRecoverySiteGuards(ctx, job, wreck);
  }
  return changed;
}

/** Same position drives the flight mark and public ship-local bearing. */
export function recoveryObjective(ctx, job) {
  const out = { kind: 'pod', id: job.id, name: 'Recovery pod', system: job.originSystem,
    status: 'unavailable', reason: RECOVERY_COLD, range: null, bearing: null, arrivalRange: U.SCOOP_RANGE };
  if (job.state !== 'accepted') return out;
  if (job.collected) {
    out.status = 'collected'; out.reason = 'Return the recovered canister to the issuing dock for payment.';
  } else if (!Number.isFinite(job.deadline) || ctx.world.time >= job.deadline || !recoveryWreck(ctx, job)) {
    return out;
  } else if (ctx.world.currentSystem !== job.originSystem) {
    out.status = 'different-system'; out.reason = 'Return to the named system before the marker expires.';
  } else if (ctx.flags.docked) {
    out.status = 'docked'; out.reason = 'Launch and follow the Recovery pod flight marker. Keep 2 hold units free.';
  } else {
    const pod = recoveryPod(ctx, job), origin = ctx.ship?.object;
    if (!pod || !origin) return out;
    const p = pod.mesh.position, q = origin.position;
    out.range = p.distanceTo(q);
    out.bearing = localDir(origin.quaternion, p.x - q.x, p.y - q.y, p.z - q.z);
    out.status = 'available'; out.reason = 'Follow the Recovery pod marker; slow down to scoop within 10u. Keep 2 hold units free.';
  }
  return out;
}
