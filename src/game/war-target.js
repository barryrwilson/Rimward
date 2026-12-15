import { SYSTEMS, FACTIONS } from './state.js';
import { stripControlChars, NAME_MAX } from './save.js';
import { localDir } from './agent-schema.js';
import { recordPosition } from './world.js';

/**
 * Shared read-only war-quarry target marker & objective resolver (Issue #505).
 *
 * Pure, DOM-free, THREE-free, zero-RNG, prototype-safe single source of truth
 * shared by `agent-observe.js` (`jobs.active[].objective`), `hud.js` (flight
 * target markers & off-screen directional arrows), and `systemchart.js`
 * (System Chart target reticles).
 *
 * Witness-safe: when the player is not in the quarry's system, never leaks an
 * off-screen 3rd-system escape destination. Introduces zero persisted fields.
 */

const WAR_RECORD_ID = /^rec-(0|[1-9][0-9]*)$/;
const STATION_SECTOR_R = 420;
const GATE_SECTOR_R = 420;
const PLANET_SECTOR_R = 520;

const _scratch = {
  x: 0,
  y: 0,
  z: 0,
  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  },
};

function fin(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function own(obj, key) {
  return obj && typeof obj === 'object' && Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function cleanText(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const s = stripControlChars(raw).trim().slice(0, NAME_MAX);
  return s || fallback;
}

function validSystemId(id) {
  return typeof id === 'string' && id.length > 0 && Object.hasOwn(SYSTEMS, id) ? id : null;
}

/**
 * Validate a war contract's destination system against the origin's opposing-
 * faction gate neighbors (mirroring station.js `warJobDest` without importing
 * station.js).
 */
function validWarDest(originId, rawDest) {
  const origin = validSystemId(originId);
  if (!origin) return null;
  const oDef = SYSTEMS[origin];
  if (!oDef || oDef.station == null) return null;
  const oFac = oDef.faction;
  if (typeof oFac !== 'string' || !Object.hasOwn(FACTIONS, oFac)) return null;
  const gates = Array.isArray(oDef.gates) ? oDef.gates : [];

  const isNeighborTarget = (id) => {
    if (!validSystemId(id) || id === origin) return false;
    const fDef = SYSTEMS[id];
    if (!fDef || fDef.station == null) return false;
    if (typeof fDef.faction !== 'string' || !Object.hasOwn(FACTIONS, fDef.faction)) return false;
    if (fDef.faction === oFac) return false;
    return gates.some((g) => g && g.to === id);
  };

  if (rawDest !== undefined && rawDest !== null) {
    return typeof rawDest === 'string' && isNeighborTarget(rawDest) ? rawDest : null;
  }
  for (let i = 0; i < gates.length; i++) {
    const to = gates[i]?.to;
    if (isNeighborTarget(to) && Number.isFinite(SYSTEMS[to]?.cast?.patrols) && SYSTEMS[to].cast.patrols > 0) {
      return to;
    }
  }
  for (let i = 0; i < gates.length; i++) {
    const to = gates[i]?.to;
    if (isNeighborTarget(to)) return to;
  }
  return null;
}

function planetAnchorFor(def) {
  const g0 = Array.isArray(def?.gates) && Array.isArray(def.gates[0]?.position)
    ? def.gates[0].position
    : null;
  if (!g0 || !fin(g0[0]) || !fin(g0[1]) || !fin(g0[2])) return null;
  const len = Math.hypot(g0[0], g0[1], g0[2]);
  if (!(len > 1e-4)) return null;
  const scale = (len + 350) / len;
  return {
    x: g0[0] * scale + (g0[2] < 0 ? -150 : 150),
    y: 10,
    z: g0[2] * scale,
  };
}

/**
 * Derive an authored, coordinate-free patrol sector cue for a position in
 * `sysId` (station, nearest physical gate, outer planet approach, or lane).
 */
export function describePatrolSector(sysId, pos) {
  const sid = validSystemId(sysId);
  if (!sid || !pos || !fin(pos.x) || !fin(pos.y) || !fin(pos.z)) return '';
  const def = SYSTEMS[sid];
  if (!def) return '';
  const stationName = cleanText(def.station?.name, cleanText(def.name, sid));
  const sp = Array.isArray(def.station?.position) ? def.station.position : null;
  if (sp && fin(sp[0]) && fin(sp[1]) && fin(sp[2])) {
    const dSt = Math.hypot(pos.x - sp[0], pos.y - sp[1], pos.z - sp[2]);
    if (dSt <= STATION_SECTOR_R) return `near ${stationName}`;
  }
  const gates = Array.isArray(def.gates) ? def.gates : [];
  let bestGate = null;
  let bestGateDist = GATE_SECTOR_R;
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i];
    const gp = Array.isArray(g?.position) ? g.position : null;
    if (!gp || !fin(gp[0]) || !fin(gp[1]) || !fin(gp[2])) continue;
    const dG = Math.hypot(pos.x - gp[0], pos.y - gp[1], pos.z - gp[2]);
    if (dG <= bestGateDist) {
      bestGateDist = dG;
      bestGate = g;
    }
  }
  if (bestGate) {
    const destId = validSystemId(bestGate.to);
    const destName = destId ? cleanText(SYSTEMS[destId]?.name, '') : '';
    return destName ? `near the gate to ${destName}` : 'near the system gate';
  }
  const pl = planetAnchorFor(def);
  if (pl) {
    const dPl = Math.hypot(pos.x - pl.x, pos.y - pl.y, pos.z - pl.z);
    if (dPl <= PLANET_SECTOR_R) {
      const g0To = validSystemId(gates[0]?.to);
      const g0Name = g0To ? cleanText(SYSTEMS[g0To]?.name, '') : '';
      return g0Name ? `outer patrol lane beyond ${g0Name} gate` : 'outer patrol sector';
    }
  }
  return `along the ${stationName}\u2013gate lane`;
}

function isLivingWarPatrol(rec, targetFac) {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
  if (rec.role !== 'patrol' || rec.role === 'ace' || rec.classKey === 'ace') return false;
  if (rec.state === 'dead' || rec.state === 'captured') return false;
  if (typeof targetFac === 'string' && targetFac && rec.faction !== targetFac) return false;
  return true;
}

function findInCurrentSystem(ctx, recordId, curSys, targetFac) {
  const lists = [];
  if (Array.isArray(ctx?.world?.records)) lists.push(ctx.world.records);
  const rb = ctx?.world?.recordBanks;
  if (rb && typeof rb === 'object' && !Array.isArray(rb) && Object.hasOwn(rb, curSys) && Array.isArray(rb[curSys])) {
    if (rb[curSys] !== ctx?.world?.records) lists.push(rb[curSys]);
  }
  for (let b = 0; b < lists.length; b++) {
    const list = lists[b];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object' || rec.id !== recordId) continue;
      if (!isLivingWarPatrol(rec, targetFac)) return null;
      if (rec.state === 'inTransit') return null;
      if (rec.system && rec.system !== curSys) return null;
      return rec;
    }
  }
  return null;
}

function findInboundToCurrentSystem(ctx, recordId, curSys, targetFac) {
  const rb = ctx?.world?.recordBanks;
  if (!rb || typeof rb !== 'object' || Array.isArray(rb)) return null;
  for (const sysId of Object.keys(rb)) {
    if (!Object.hasOwn(SYSTEMS, sysId)) continue;
    const bank = rb[sysId];
    if (!Array.isArray(bank)) continue;
    for (let i = 0; i < bank.length; i++) {
      const rec = bank[i];
      if (!rec || typeof rec !== 'object' || rec.id !== recordId) continue;
      if (!isLivingWarPatrol(rec, targetFac)) return null;
      if (rec.state === 'inTransit' && rec.transitTo === curSys) {
        return { rec, fromSystem: validSystemId(rec.system) || sysId };
      }
      return null;
    }
  }
  return null;
}

function findLiveShipForRecord(ctx, recordId) {
  const ships = ctx?.ships;
  if (!Array.isArray(ships)) return null;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (!s || !s.record || s.record.id !== recordId) continue;
    if (s.state?.destroyed === true) continue;
    const p = s.object?.position;
    if (p && fin(p.x) && fin(p.y) && fin(p.z)) return s;
  }
  return null;
}

function readQuarryPosition(ctx, rec) {
  const live = findLiveShipForRecord(ctx, rec.id);
  if (live) {
    const p = live.object.position;
    return { x: p.x, y: p.y, z: p.z, live: true, ship: live };
  }
  try {
    const p = recordPosition(rec, _scratch);
    if (p && fin(p.x) && fin(p.y) && fin(p.z)) {
      return { x: p.x, y: p.y, z: p.z, live: false, ship: null };
    }
  } catch { /* fall through */ }
  return null;
}

/**
 * Collect deduplicated in-system flight/chart markers for every accepted war
 * contract whose bound living quarry is currently in `ctx.world.currentSystem`.
 * Returns plain objects `{ jobId, recordId, name, faction, x, y, z, live, sector, deadline }`.
 */
export function collectWarQuarryMarkers(ctx) {
  const out = [];
  if (!ctx || typeof ctx !== 'object') return out;
  const curSys = validSystemId(ctx.world?.currentSystem);
  const jobs = ctx.world?.jobs;
  if (!curSys || !Array.isArray(jobs) || jobs.length === 0) return out;
  const now = fin(ctx.world?.time) ? ctx.world.time : 0;
  const byRecord = new Map();

  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || typeof j !== 'object' || Array.isArray(j)) continue;
    if (own(j, 'kind') !== 'war' || own(j, 'state') !== 'accepted') continue;
    const jobId = own(j, 'id');
    const recordId = own(j, 'recordId');
    if (typeof jobId !== 'string' || !jobId) continue;
    if (typeof recordId !== 'string' || !WAR_RECORD_ID.test(recordId)) continue;
    const deadline = own(j, 'deadline');
    if (fin(deadline) && now >= deadline) continue;
    const dest = validWarDest(own(j, 'originSystem'), own(j, 'destSystem'));
    if (!dest) continue;
    const targetFac = SYSTEMS[dest].faction;

    const existing = byRecord.get(recordId);
    if (existing) {
      if (fin(deadline) && (!fin(existing.deadline) || deadline < existing.deadline)) {
        existing.deadline = deadline;
      }
      continue;
    }

    const rec = findInCurrentSystem(ctx, recordId, curSys, targetFac);
    if (!rec) continue;
    const pos = readQuarryPosition(ctx, rec);
    if (!pos) continue;

    const name = cleanText(rec.name, cleanText(own(j, 'target'), 'Patrol'));
    const entry = {
      jobId,
      recordId,
      name,
      faction: targetFac,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      live: pos.live,
      sector: describePatrolSector(curSys, pos),
      deadline: fin(deadline) ? deadline : NaN,
    };
    byRecord.set(recordId, entry);
    out.push(entry);
  }
  return out;
}

/**
 * Fresh JSON-plain objective projection for an accepted war contract
 * (`observe().jobs.active[].objective`), mirroring `surveyObjective` and
 * `recoveryObjective`. Witness-safe and zero-RNG.
 */
export function warQuarryObjective(ctx, job) {
  const id = typeof own(job, 'id') === 'string' ? own(job, 'id') : '';
  const recordId = typeof own(job, 'recordId') === 'string' && WAR_RECORD_ID.test(own(job, 'recordId'))
    ? own(job, 'recordId')
    : null;
  const dest = validWarDest(own(job, 'originSystem'), own(job, 'destSystem'));
  const targetFac = dest ? SYSTEMS[dest].faction : null;
  const fallbackName = cleanText(own(job, 'target'), 'Patrol');

  const out = {
    kind: 'war-quarry',
    id,
    recordId,
    name: fallbackName,
    faction: targetFac,
    system: dest,
    status: 'unavailable',
    live: false,
    sector: '',
    range: null,
    bearing: null,
    reason: 'War contract target is unavailable or expired.',
  };

  if (!ctx || typeof ctx !== 'object' || !job || typeof job !== 'object' || Array.isArray(job)) return out;
  if (own(job, 'kind') !== 'war' || own(job, 'state') !== 'accepted') return out;
  if (!id || !recordId || !dest || !targetFac) return out;

  const now = fin(ctx.world?.time) ? ctx.world.time : 0;
  const deadline = own(job, 'deadline');
  if (fin(deadline) && now >= deadline) return out;

  const curSys = validSystemId(ctx.world?.currentSystem);
  const rec = curSys ? findInCurrentSystem(ctx, recordId, curSys, targetFac) : null;

  if (rec) {
    const pos = readQuarryPosition(ctx, rec);
    const name = cleanText(rec.name, fallbackName);
    out.name = name;
    out.system = curSys;
    out.live = !!(pos && pos.live);
    out.sector = pos ? describePatrolSector(curSys, pos) : '';

    if (ctx.flags?.docked === true) {
      out.status = 'docked';
      out.reason = out.sector
        ? `Undock and follow the contract target marker toward ${name} (${out.sector}).`
        : `Undock and follow the contract target marker toward ${name}.`;
      return out;
    }

    const shipObj = ctx.ship?.object;
    const origin = shipObj?.position;
    if (!pos || !origin || !fin(origin.x) || !fin(origin.y) || !fin(origin.z)) return out;
    const dx = pos.x - origin.x;
    const dy = pos.y - origin.y;
    const dz = pos.z - origin.z;
    const range = Math.hypot(dx, dy, dz);
    const bearing = localDir(shipObj.quaternion, dx, dy, dz);
    if (!fin(range) || !bearing) return out;

    out.status = 'available';
    out.range = range;
    out.bearing = bearing;
    out.reason = out.sector
      ? `Follow the contract target marker to intercept ${name} (${out.sector}).`
      : `Follow the contract target marker to intercept ${name}.`;
    return out;
  }

  const inbound = curSys ? findInboundToCurrentSystem(ctx, recordId, curSys, targetFac) : null;
  if (inbound) {
    const fromName = inbound.fromSystem ? cleanText(SYSTEMS[inbound.fromSystem]?.name, '') : '';
    out.name = cleanText(inbound.rec.name, fallbackName);
    out.system = curSys;
    out.status = 'in-transit';
    out.sector = fromName ? `inbound from ${fromName}` : 'inbound to system gate';
    out.reason = fromName
      ? `${out.name} is in gate transit from ${fromName} toward this system.`
      : `${out.name} is in gate transit toward this system.`;
    return out;
  }

  if (curSys && curSys !== dest) {
    const destDef = SYSTEMS[dest];
    const destSysName = cleanText(destDef?.name, dest);
    const destStationName = cleanText(destDef?.station?.name, destSysName);
    out.status = 'different-system';
    out.system = dest;
    out.sector = destStationName ? `patrolling ${destStationName}` : '';
    out.reason = `Fly to ${destSysName} to intercept ${fallbackName}.`;
    return out;
  }

  out.status = 'unavailable';
  out.reason = `${fallbackName} is not detected in this system.`;
  return out;
}
