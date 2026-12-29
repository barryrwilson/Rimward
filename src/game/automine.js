/**
 * Automine command computer. Owns the live automine channel.
 * Does not move the mesh. Does not write input.* / ship.* / world.nav.
 */

import * as THREE from 'three';
import { ORE_TYPES, ORE_KEYS, COMMODITIES, U, miningLaserFor } from './state.js';
import { PHY } from './physics.js';
import { collectBodies } from './collision.js';
import { planApPath, sphereChordHit } from './ap-path.js';
import { isTravelActive, stationProximityBrake } from './travel-drive.js';
import { applyAvoidBias, appendSunBody } from '../systems/npc.js';
import {
  hasAutomineInstalled,
  bestFittedMiningMod,
  mountedRowForFit,
  resolveMountedFit,
} from './ship-fit.js';

const STEER_BREAK = 0.65;
const FACE_DOT = 0.92;
const INSIDE_PAD = 8;
const STEER_GAIN = 1.8;
const ALIGN_MIN = 0.55;
const ALIGN_FULL = 0.92;
const BRAKE_SPAN = 260;
const HOLD_PAD = 8;
const SCOOP_DWELL_MAX = 4.5;
const TRANSIT_PLAN_DIST = 420;
const TRAVEL_ENGAGE_MIN = 1200;
const TRAVEL_HYSTERESIS = 450;
const TRAVEL_HOLD_PAD = 650;
const TRAVEL_COAST_DAMP = 1.15;
const TRAVEL_ALIGN_ENGAGE = 0.94;
const TRAVEL_ALIGN_HOLD = 0.90;
const LOCAL_AVOID_CAP = 240;

const CHANNEL_KEYS = Object.freeze([
  'engaged', 'yaw', 'pitch', 'throttle', 'wantMine', 'wantTravel', 'reason', 'ore', 'phase',
]);

export const AM_LINES = Object.freeze({
  noModule: 'Automine refused — install an Automine Computer module first.',
  noLaser: 'Automine refused — mount a mining laser first.',
  badOre: 'Automine refused — unknown ore filter.',
  noRock: 'Automine refused — lock an asteroid first.',
  noMatchingRock: 'Automine refused — no matching cuttable asteroids in system.',
  noShip: 'Automine refused — no ship.',
  docked: 'Automine refused — docked.',
  jumping: 'Automine refused — jump in progress.',
  paused: 'Automine refused — game paused.',
  match: 'Automine refused — MATCH is on.',
  autopilot: 'Automine refused — autopilot is on.',
  hardness: 'Automine refused — laser cannot cut this rock.',
  empty: 'Automine refused — asteroid is empty.',
  cargo: 'Automine refused — hold is full.',
  cancel: 'Automine cancelled.',
  input: 'Automine cancelled — manual helm.',
  depleted: 'Automine cancelled — asteroid depleted.',
  exhausted: 'Automine complete — no matching cuttable asteroids remain.',
  cargoBreak: 'Automine cancelled — hold is full.',
  lostLock: 'Automine cancelled — asteroid lock lost.',
  autopilotBreak: 'Automine cancelled — autopilot.',
  underFire: 'Automine disengaged — taking fire.',
  dockedBreak: 'Automine disengaged — docked.',
  jumpingBreak: 'Automine disengaged — jump in progress.',
});

const BREAK_LINE = Object.freeze({
  cancel: AM_LINES.cancel,
  input: AM_LINES.input,
  depleted: AM_LINES.depleted,
  exhausted: AM_LINES.exhausted,
  cargo: AM_LINES.cargoBreak,
  lostLock: AM_LINES.lostLock,
  autopilot: AM_LINES.autopilotBreak,
  underFire: AM_LINES.underFire,
  docked: AM_LINES.dockedBreak,
  jumping: AM_LINES.jumpingBreak,
  noModule: AM_LINES.noModule,
  noLaser: AM_LINES.noLaser,
});

const _aim = new THREE.Vector3();
const _rawAim = new THREE.Vector3();
const _localAim = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _local = new THREE.Vector3();
const _inv = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _rockPos = new THREE.Vector3();
const _hold = new THREE.Vector3();
const _radial = new THREE.Vector3();
const _toRock = new THREE.Vector3();
const _scoopAnchor = new THREE.Vector3();
const _amBodies = { count: 0, items: [] };
const _amAvoidBodies = { count: 0, items: [] };
const _playerLive = {
  role: 'player',
  id: -1,
  object: null,
  ai: { target: null },
  avoidHits: 0,
  state: { classKey: 'light' },
};

let steerArmed = true;
let scoopWaitLeft = 0;
let scoopWaiting = false;
let scoopAnchorValid = false;
let megaBypass = null;
let megaBypassKey = '';
let pathRockKey = '';
let pathSign = 0;

const consumedHostileFire = new WeakSet();

function emptyChannel() {
  return {
    engaged: false,
    yaw: 0,
    pitch: 0,
    throttle: 0,
    wantMine: false,
    wantTravel: false,
    reason: '',
    ore: 'all',
    phase: '',
  };
}

export function normalizeAutomineOre(value) {
  if (value === undefined || value === null || value === '' || value === 'all') return 'all';
  if (typeof value === 'string' && Object.hasOwn(ORE_TYPES, value)) return value;
  return null;
}

function bindChannel(ctx) {
  const cur = ctx.automine;
  if (!cur || typeof cur !== 'object' || Array.isArray(cur)) {
    ctx.automine = emptyChannel();
    return ctx.automine;
  }
  const names = Object.keys(cur);
  for (let i = 0; i < names.length; i++) {
    const k = names[i];
    if (!CHANNEL_KEYS.includes(k)) delete cur[k];
  }
  if (!Object.hasOwn(cur, 'reason')) cur.reason = '';
  if (!Object.hasOwn(cur, 'wantMine')) cur.wantMine = false;
  if (!Object.hasOwn(cur, 'wantTravel')) cur.wantTravel = false;
  const normOre = normalizeAutomineOre(cur.ore);
  cur.ore = normOre || 'all';
  if (!Object.hasOwn(cur, 'phase') || typeof cur.phase !== 'string') cur.phase = '';
  return cur;
}

function zeroCmd(am) {
  am.yaw = 0;
  am.pitch = 0;
  am.throttle = 0;
  am.wantMine = false;
  am.wantTravel = false;
}

function resetScoopWait() {
  scoopWaitLeft = 0;
  scoopWaiting = false;
  scoopAnchorValid = false;
}

function resetTransitPath() {
  megaBypass = null;
  megaBypassKey = '';
  pathRockKey = '';
  pathSign = 0;
}

function filterAvoidBodies(src, dst, skipStation, targetRockId) {
  let n = 0;
  for (let i = 0; i < src.count; i++) {
    const b = src.items[i];
    if (!b) continue;
    if (skipStation && (b.kind === 'station' || b.kind === 'station-box' || b.kind === 'station-ring')) continue;
    if (b.kind === 'asteroid' && targetRockId !== undefined && b.id === targetRockId) continue;
    dst.items[n++] = b;
  }
  dst.count = n;
  return dst;
}

/**
 * Clean 3D orbital bypass around mega-stations during inter-belt automine
 * transit so the ship clears the 490 u halo rings + 600 u piers before
 * engaging Travel Drive (or brakes smoothly to round a mid-sector station).
 */
function stepMegaStationBypass(p, gx, gy, gz, stPos, goalKey) {
  if (!stPos || !posOk(stPos)) {
    megaBypass = null;
    megaBypassKey = '';
    return null;
  }
  const clearR = Math.max(420, PHY.STATION_CYL_RADIUS * 2.7);
  const arcR = clearR + 280;
  const goalDistFromSt = Math.hypot(gx - stPos.x, gy - stPos.y, gz - stPos.z);
  if (goalDistFromSt <= clearR + 80) {
    megaBypass = null;
    megaBypassKey = '';
    return null;
  }
  if (megaBypassKey !== goalKey) {
    megaBypass = null;
    megaBypassKey = goalKey;
  }

  const sx = p.x - stPos.x;
  const sy = p.y - stPos.y;
  const sz = p.z - stPos.z;
  const stDist = Math.hypot(sx, sy, sz);
  const chordBlocked = sphereChordHit(
    p.x, p.y, p.z, gx, gy, gz,
    stPos.x, stPos.y, stPos.z, clearR,
  ).hit;

  if (megaBypass && megaBypass.length <= 1 && stDist >= clearR + 30 && !chordBlocked) {
    megaBypass = null;
    return null;
  }

  if (megaBypass) {
    while (megaBypass.length > 0) {
      const cur = megaBypass[0];
      if (Math.hypot(p.x - cur.x, p.y - cur.y, p.z - cur.z) <= cur.r) {
        megaBypass.shift();
      } else {
        break;
      }
    }
    if (megaBypass.length === 0) megaBypass = null;
  }

  if (!megaBypass && chordBlocked) {
    const pts = [];
    if (sx > 120 && sx < 580 && Math.abs(sz) < 190 && Math.abs(sy) < 120) {
      pts.push({ x: stPos.x + 820, y: stPos.y + 45, z: stPos.z, r: 190 });
    }
    const anchor = pts.length ? pts[0] : p;
    let usx = anchor.x - stPos.x;
    let usy = anchor.y - stPos.y;
    let usz = anchor.z - stPos.z;
    const usLen = Math.hypot(usx, usy, usz);
    if (usLen > 1e-4) {
      usx /= usLen; usy /= usLen; usz /= usLen;
    } else {
      usx = 1; usy = 0; usz = 0;
    }

    let ugx = gx - stPos.x;
    let ugy = gy - stPos.y;
    let ugz = gz - stPos.z;
    const ugLen = Math.hypot(ugx, ugy, ugz) || 1;
    ugx /= ugLen; ugy /= ugLen; ugz /= ugLen;

    const dotSG = ugx * usx + ugy * usy + ugz * usz;
    let px = ugx - dotSG * usx;
    let py = ugy - dotSG * usy;
    let pz = ugz - dotSG * usz;
    const pLen = Math.hypot(px, py, pz);
    if (pLen >= 0.2) {
      px /= pLen; py /= pLen; pz /= pLen;
    } else {
      px = 0; py = 1; pz = 0;
    }

    let c1x = usx * 0.45 + px * 0.85;
    let c1y = usy * 0.45 + py * 0.85 + 0.28;
    let c1z = usz * 0.45 + pz * 0.85;
    const c1Len = Math.hypot(c1x, c1y, c1z) || 1;
    c1x /= c1Len; c1y /= c1Len; c1z /= c1Len;
    const b1 = {
      x: stPos.x + c1x * arcR,
      y: stPos.y + c1y * arcR,
      z: stPos.z + c1z * arcR,
      r: 220,
    };
    pts.push(b1);

    if (sphereChordHit(b1.x, b1.y, b1.z, gx, gy, gz, stPos.x, stPos.y, stPos.z, clearR).hit) {
      let c2x = px * 0.88 + ugx * 0.42;
      let c2y = py * 0.88 + ugy * 0.42 + 0.25;
      let c2z = pz * 0.88 + ugz * 0.42;
      const c2Len = Math.hypot(c2x, c2y, c2z) || 1;
      c2x /= c2Len; c2y /= c2Len; c2z /= c2Len;
      pts.push({
        x: stPos.x + c2x * arcR,
        y: stPos.y + c2y * arcR,
        z: stPos.z + c2z * arcR,
        r: 220,
      });
    }
    megaBypass = pts;
  }

  return megaBypass && megaBypass.length ? megaBypass[0] : null;
}

function sayLine(ctx, text) {
  if (!text) return;
  ctx.emit('commLine', { text });
}

function navAutopilotOn(ctx) {
  const nav = ctx && ctx.world && ctx.world.nav;
  const channel = ctx && ctx.autopilot;
  return !!((channel && channel.engaged === true)
    || (nav && typeof nav === 'object' && !Array.isArray(nav) && nav.autopilot === true));
}

function fittedMiningLaser(ctx) {
  const row = mountedRowForFit(ctx);
  if (row && typeof row.fit === 'object') {
    const mod = bestFittedMiningMod(ctx);
    if (!mod) return null;
    return {
      tier: Number.isFinite(mod.hardness) ? mod.hardness : 1,
      range: Number.isFinite(mod.range) ? mod.range : miningLaserFor(0).range,
      extractPerSec: Number.isFinite(mod.extractPerSec) ? mod.extractPerSec : miningLaserFor(0).extractPerSec,
      modId: mod.id,
    };
  }
  if (ctx?.player?.hasMiningLaser === false) return null;
  const legacy = miningLaserFor(ctx?.world?.miningLaser);
  return {
    tier: legacy.tier,
    range: legacy.range,
    extractPerSec: legacy.extractPerSec,
    modId: null,
  };
}

function isRockLock(ctx, t) {
  if (!t || !t.position) return false;
  const list = ctx && ctx.asteroids && ctx.asteroids.list;
  if (!list || list.indexOf(t) < 0) return false;
  if (t.lockKind === 'rock') return true;
  if (t.lockKind) return false;
  return !t.object && !t.state;
}

function lockedRock(ctx) {
  const t = ctx && ctx.targets && ctx.targets.current;
  return isRockLock(ctx, t) ? t : null;
}

function reservedId(value) {
  return value === '__proto__' || value === 'constructor' || value === 'prototype';
}

function primitiveRockId(rock) {
  if (!rock) return undefined;
  const id = rock.id;
  if (typeof id === 'number' && Number.isFinite(id)) return id;
  if (typeof id === 'string' && id && !reservedId(id)) return id;
  return undefined;
}

function generalCargoUsed(ctx) {
  const rows = ctx && ctx.cargo;
  if (!Array.isArray(rows)) return Infinity;
  const fit = resolveMountedFit(ctx);
  const brigCap = fit && Number.isFinite(fit.brigCapacity) && fit.brigCapacity > 0
    ? Math.floor(fit.brigCapacity)
    : 0;
  let prisonerUsed = 0;
  let otherUsed = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const u = r && r.units;
    if (!Number.isFinite(u) || u <= 0) continue;
    if (r.commodity === 'survivor' && r.source === 'playerKill') prisonerUsed += u;
    else otherUsed += u;
  }
  return otherUsed + Math.max(0, prisonerUsed - brigCap);
}

function cargoFull(ctx) {
  const cap = ctx && ctx.cargoCapacity;
  if (!Number.isFinite(cap)) return true;
  return generalCargoUsed(ctx) >= cap;
}

function rockEmpty(rock) {
  return !(rock && rock.ore > 0);
}

function posOk(p) {
  return !!(p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
}

function overheated(ctx) {
  return !!(ctx.player && ctx.player.overheated);
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function rockOreKey(rock) {
  if (!rock) return '';
  if (typeof rock.commodity === 'string' && rock.commodity) return rock.commodity;
  if (typeof rock.oreKey === 'string' && rock.oreKey) return rock.oreKey;
  return '';
}

function rockMatchesFilter(rock, ore, laserTier) {
  if (!rock || !posOk(rock.position)) return false;
  if (!(rock.radius > 0) || !(rock.ore > 0)) return false;
  const hard = Number.isFinite(rock.hardness) ? rock.hardness : 1;
  if (hard > laserTier) return false;
  if (ore === 'all') return true;
  return rockOreKey(rock) === ore;
}

function pickNearestMatchingRock(ctx, ore, laserTier) {
  const list = ctx && ctx.asteroids && ctx.asteroids.list;
  const shipPos = ctx && ctx.ship && ctx.ship.object && ctx.ship.object.position;
  if (!Array.isArray(list) || !posOk(shipPos)) return null;
  let best = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < list.length; i++) {
    const rock = list[i];
    if (!rockMatchesFilter(rock, ore, laserTier)) continue;
    const dx = rock.position.x - shipPos.x;
    const dy = rock.position.y - shipPos.y;
    const dz = rock.position.z - shipPos.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = rock;
    }
  }
  return best;
}

function isHostileFireEvent(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return false;
  if (e.type === 'npcFire') {
    if (!Object.hasOwn(e, 'weapon')) return false;
    const w = e.weapon;
    if (w !== 'cannon' && w !== 'missile' && w !== 'turret') return false;
    const target = Object.hasOwn(e, 'target') ? e.target : undefined;
    if (w === 'missile' || w === 'turret') return target === 'player';
    return target == null || target === 'player';
  }
  if (e.type === 'playerHit') {
    if (!Object.hasOwn(e, 'family')) return false;
    const family = e.family;
    if (typeof family !== 'string' || !family || family === 'impact' || family === 'solar') return false;
    if (Object.hasOwn(e, 'damage') && e.damage !== undefined) {
      if (typeof e.damage !== 'number' || !Number.isFinite(e.damage) || !(e.damage > 0)) return false;
    }
    return true;
  }
  return false;
}

function scanHostileFireList(list) {
  if (!Array.isArray(list) || !list.length) return false;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e || typeof e !== 'object' || consumedHostileFire.has(e)) continue;
    if (isHostileFireEvent(e)) {
      consumedHostileFire.add(e);
      return true;
    }
  }
  return false;
}

function hostileFire(ctx) {
  if (!ctx) return false;
  if (ctx.flags && (ctx.flags.docked === true || ctx.flags.paused === true)) return false;
  if (ctx.gate && ctx.gate.jumping === true) return false;
  return scanHostileFireList(ctx.lastEvents) || scanHostileFireList(ctx.events);
}

function hasNearbyMinePod(ctx, anchorPos) {
  const pods = ctx && ctx.pods;
  const obj = ctx && ctx.ship && ctx.ship.object;
  if (!Array.isArray(pods) || pods.length === 0 || !obj || !posOk(obj.position)) return false;
  const now = Number.isFinite(ctx.world?.time) ? ctx.world.time : 0;
  const fit = resolveMountedFit(ctx);
  const scoopMult = fit && Number.isFinite(fit.scoopRangeMult) && fit.scoopRangeMult > 1
    ? fit.scoopRangeMult
    : 1;
  const maxDist = Math.max(180, U.SCOOP_RANGE * 4 * scoopMult);
  const maxDistSq = maxDist * maxDist;
  for (let i = 0; i < pods.length; i++) {
    const pod = pods[i];
    if (!pod || pod.jettisonedByPlayer === true) continue;
    if (Number.isFinite(pod.noScoopUntil) && now < pod.noScoopUntil) continue;
    if (!Array.isArray(pod.contents)) continue;
    let isOrePod = false;
    for (let k = 0; k < pod.contents.length; k++) {
      const c = pod.contents[k];
      if (c && typeof c.commodity === 'string' && Object.hasOwn(ORE_TYPES, c.commodity)) {
        isOrePod = true;
        break;
      }
    }
    if (!isOrePod) continue;
    if (pod.home === true) return true;
    const p = pod.mesh && pod.mesh.position;
    if (!posOk(p)) continue;
    const dxS = p.x - obj.position.x;
    const dyS = p.y - obj.position.y;
    const dzS = p.z - obj.position.z;
    if (dxS * dxS + dyS * dyS + dzS * dzS <= maxDistSq) return true;
    if (anchorPos && posOk(anchorPos)) {
      const dxA = p.x - anchorPos.x;
      const dyA = p.y - anchorPos.y;
      const dzA = p.z - anchorPos.z;
      if (dxA * dxA + dyA * dyA + dzA * dzA <= maxDistSq) return true;
    }
  }
  return false;
}

function helmSteerLatched(ctx) {
  return (ctx.flags && (ctx.flags.chartOpen === true || ctx.flags.holdOpen === true))
    || (ctx.agent && ctx.agent.optIn === true);
}

function inputBreak(ctx) {
  const input = ctx.input;
  if (!input) return '';
  // Unlatch reticle so leftover hypot cannot cancel on chart close / disable.
  if (helmSteerLatched(ctx)) {
    steerArmed = false;
  } else if (!steerArmed) {
    if (Math.hypot(input.steerX || 0, input.steerY || 0) < STEER_BREAK) {
      steerArmed = true;
    }
  }
  if (input.strafeX || input.strafeY) return 'input';
  if (input.roll) return 'input';
  if (input.throttleHeld) return 'input';
  if (input.afterburnerPressed) return 'input';
  if (input.driftHeld) return 'input';
  if (input.fullStop) return 'input';
  if (steerArmed && Math.hypot(input.steerX || 0, input.steerY || 0) >= STEER_BREAK) {
    return 'input';
  }
  return '';
}

export function getAutomineOre(ctx) {
  if (!ctx) return 'all';
  const am = bindChannel(ctx);
  return am.ore;
}

export function setAutomineOre(ctx, ore) {
  if (!ctx) return 'badOre';
  const norm = normalizeAutomineOre(ore);
  if (!norm) return 'badOre';
  const am = bindChannel(ctx);
  if (am.ore === norm) return '';
  am.ore = norm;
  if (am.engaged) {
    resetScoopWait();
    resetTransitPath();
    const laser = fittedMiningLaser(ctx);
    const cur = lockedRock(ctx);
    if (!laser) {
      disengageAutomine(ctx, 'noLaser');
      return '';
    }
    if (!rockMatchesFilter(cur, norm, laser.tier)) {
      const next = pickNearestMatchingRock(ctx, norm, laser.tier);
      if (next && ctx.targets) {
        ctx.targets.current = next;
        am.phase = 'approach';
      } else {
        if (ctx.targets && cur) ctx.targets.current = null;
        disengageAutomine(ctx, 'exhausted');
      }
    }
  }
  return '';
}

export function automineOreStatus(ctx) {
  const installed = hasAutomineInstalled(ctx);
  const laser = fittedMiningLaser(ctx);
  const laserTier = laser ? laser.tier : 0;
  const ore = ctx ? getAutomineOre(ctx) : 'all';
  const counts = Object.create(null);
  const totals = Object.create(null);
  for (let i = 0; i < ORE_KEYS.length; i++) {
    const k = ORE_KEYS[i];
    counts[k] = 0;
    totals[k] = 0;
  }
  const list = ctx && ctx.asteroids && ctx.asteroids.list;
  if (Array.isArray(list)) {
    for (let i = 0; i < list.length; i++) {
      const rock = list[i];
      if (!rock || !(rock.radius > 0) || !(rock.ore > 0)) continue;
      const k = rockOreKey(rock);
      if (k && Object.hasOwn(counts, k)) {
        counts[k] += 1;
        totals[k] += rock.ore;
      }
    }
  }
  const ores = [];
  const availableOres = [];
  for (let i = 0; i < ORE_KEYS.length; i++) {
    const key = ORE_KEYS[i];
    const spec = ORE_TYPES[key];
    const hardness = Number.isFinite(spec?.hardness) ? spec.hardness : 1;
    const count = counts[key];
    const present = count > 0;
    const cuttable = laserTier >= hardness;
    if (present && cuttable) availableOres.push(key);
    ores.push({
      key,
      label: COMMODITIES[key]?.name || key,
      hardness,
      count,
      totalOre: totals[key],
      present,
      cuttable,
    });
  }
  return {
    installed,
    hasLaser: !!laser,
    laserTier,
    ore,
    ores,
    availableOres,
  };
}

export function amRefuseToken(ctx, oreOverride) {
  if (!ctx || !ctx.ship || !ctx.ship.object) return 'noShip';
  if (!hasAutomineInstalled(ctx)) return 'noModule';
  const laser = fittedMiningLaser(ctx);
  if (!laser) return 'noLaser';
  if (ctx.flags && ctx.flags.docked) return 'docked';
  if (ctx.gate && ctx.gate.jumping) return 'jumping';
  if (ctx.flags && ctx.flags.paused) return 'paused';
  if (ctx.flags && ctx.flags.matchSpeed) return 'match';
  if (navAutopilotOn(ctx)) return 'autopilot';
  if (cargoFull(ctx)) return 'cargo';
  const ore = oreOverride !== undefined ? normalizeAutomineOre(oreOverride) : getAutomineOre(ctx);
  if (!ore) return 'badOre';
  const cur = lockedRock(ctx);
  if (rockMatchesFilter(cur, ore, laser.tier)) return '';
  if (pickNearestMatchingRock(ctx, ore, laser.tier)) return '';
  return 'noMatchingRock';
}

export function amLine(token) {
  if (!token) return '';
  if (Object.hasOwn(AM_LINES, token)) return AM_LINES[token];
  return '';
}

export function guardAutomineSpace(e) {
  if (!e || e.code !== 'Space') return;
  e.preventDefault();
}

export function disengageAutomine(ctx, reason) {
  if (!ctx) return;
  const am = bindChannel(ctx);
  const was = am.engaged === true;
  am.engaged = false;
  am.phase = '';
  zeroCmd(am);
  resetScoopWait();
  resetTransitPath();
  am.reason = reason || '';
  if (!was) return;
  if (reason && reason !== 'restore') {
    ctx.emit('automineDisengaged', { reason: String(reason) });
    const line = Object.hasOwn(BREAK_LINE, reason) ? BREAK_LINE[reason] : '';
    sayLine(ctx, line);
  }
}

export function tryEngageAutomine(ctx, opts) {
  if (!ctx) return 'noShip';
  const am = bindChannel(ctx);
  const oreArg = typeof opts === 'string'
    ? opts
    : (opts && typeof opts === 'object' && Object.hasOwn(opts, 'ore') ? opts.ore : undefined);
  const token = amRefuseToken(ctx, oreArg);
  if (token) return token;
  const ore = oreArg !== undefined ? normalizeAutomineOre(oreArg) : am.ore;
  am.ore = ore || 'all';
  const laser = fittedMiningLaser(ctx);
  let rock = lockedRock(ctx);
  if (!rockMatchesFilter(rock, am.ore, laser.tier)) {
    rock = pickNearestMatchingRock(ctx, am.ore, laser.tier);
    if (rock && ctx.targets) ctx.targets.current = rock;
  }
  resetScoopWait();
  resetTransitPath();
  am.engaged = true;
  am.reason = '';
  am.phase = 'approach';
  zeroCmd(am);
  steerArmed = helmSteerLatched(ctx) ? false : true;
  const asteroidId = primitiveRockId(rock);
  if (asteroidId !== undefined) ctx.emit('automineEngaged', { asteroidId, ore: am.ore });
  else ctx.emit('automineEngaged', { ore: am.ore });
  return '';
}

function minerHoldPoint(shipPos, rockPos, stand, out) {
  _radial.subVectors(shipPos, rockPos);
  const lenSq = _radial.lengthSq();
  if (lenSq < 1e-6) {
    out.copy(rockPos);
    out.x += stand;
    return;
  }
  out.copy(rockPos).addScaledVector(_radial, stand / Math.sqrt(lenSq));
}

function flyAim(ctx, am, laser, rock) {
  const obj = ctx.ship && ctx.ship.object;
  if (!obj || !rock || !posOk(obj.position) || !posOk(rock.position)) {
    disengageAutomine(ctx, obj ? 'lostLock' : 'cancel');
    return;
  }

  const range = laser.range;
  const radius = rock.radius || 8;
  const stand = clamp(range * 0.62, radius + 18, range * 0.88);

  _rockPos.set(rock.position.x, rock.position.y, rock.position.z);
  minerHoldPoint(obj.position, _rockPos, stand, _hold);

  const distRock = obj.position.distanceTo(_rockPos);
  const inRange = distRock <= range;

  _fwd.set(0, 0, -1).applyQuaternion(obj.quaternion);

  const sysKey = (ctx.world && ctx.world.currentSystem) || '';
  const rockKey = `${sysKey}:${rock.id ?? ''}:${Math.round(_rockPos.x)}:${Math.round(_rockPos.z)}`;
  const bypassPt = stepMegaStationBypass(
    obj.position, _rockPos.x, _rockPos.y, _rockPos.z, ctx.station?.position, rockKey,
  );

  let detouring = false;
  let rawAimDist = distRock;
  _playerLive.avoidHits = 0;

  if (bypassPt || distRock > TRANSIT_PLAN_DIST) {
    _playerLive.object = obj;
    _playerLive.state.classKey = (ctx.player && ctx.player.classKey) || 'light';
    collectBodies(ctx, _amBodies);
    appendSunBody(ctx, _amBodies);

    if (bypassPt) {
      _rawAim.set(bypassPt.x, bypassPt.y, bypassPt.z);
      rawAimDist = obj.position.distanceTo(_rawAim);
    } else {
      const classKey = (ctx.player && ctx.player.classKey) || 'light';
      const speedNow = ctx.ship && Number.isFinite(ctx.ship.speed) ? ctx.ship.speed : 0;
      const planned = planApPath({
        px: obj.position.x, py: obj.position.y, pz: obj.position.z,
        gx: _rockPos.x, gy: _rockPos.y, gz: _rockPos.z,
        hx: _fwd.x, hy: _fwd.y, hz: _fwd.z,
        bodies: _amBodies,
        shipR: PHY.PLAYER_RADIUS,
        classKey,
        speed: speedNow,
        zone: Math.max(120, stand),
        sideHint: rockKey === pathRockKey ? pathSign : 0,
      });
      if (planned.ok && Number.isFinite(planned.ax) && Number.isFinite(planned.ay) && Number.isFinite(planned.az)) {
        if (planned.hold === 'detour' || planned.hold === 'widen') {
          pathRockKey = rockKey;
          if (planned.sign) pathSign = planned.sign;
          detouring = planned.hold === 'detour';
        } else {
          pathSign = 0;
          pathRockKey = rockKey;
        }
        _rawAim.set(planned.ax, planned.ay, planned.az);
        rawAimDist = obj.position.distanceTo(_rawAim);
      } else {
        pathSign = 0;
        pathRockKey = rockKey;
        _rawAim.copy(_rockPos);
        rawAimDist = distRock;
      }
    }

    _dir.copy(_rawAim).sub(obj.position);
    const rawLen = _dir.length();
    if (rawLen > 1e-4) {
      const cap = Math.min(rawLen, LOCAL_AVOID_CAP);
      _localAim.copy(obj.position).addScaledVector(_dir, cap / rawLen);
    } else {
      _localAim.copy(_rawAim);
    }
    applyAvoidBias(
      _playerLive,
      _localAim,
      _aim,
      filterAvoidBodies(_amBodies, _amAvoidBodies, !!bypassPt, rock.id),
    );
  } else {
    pathSign = 0;
    pathRockKey = rockKey;
    // Point cleanly at the rock so steering never flip-flops across the hold shell.
    _aim.copy(_rockPos);
  }

  _inv.copy(obj.quaternion).invert();
  _dir.copy(_aim).sub(obj.position);
  _local.copy(_dir).applyQuaternion(_inv);
  let yawErr = Math.atan2(_local.x, -_local.z);
  if (Math.abs(yawErr) > 3.05) yawErr = pathSign === -1 ? -Math.PI : Math.PI;
  const pitchErr = Math.atan2(_local.y, Math.hypot(_local.x, _local.z) || 1e-8);
  am.yaw = clamp(yawErr * STEER_GAIN, -1, 1);
  am.pitch = clamp(pitchErr * STEER_GAIN, -1, 1);

  const aimLen = _dir.length();
  const aimAlign = aimLen > 1e-8 ? _fwd.dot(_dir) / aimLen : 0;
  _toRock.copy(_rockPos).sub(obj.position);
  const toLen = _toRock.length();
  const rockFacing = toLen > 1e-8 ? _fwd.dot(_toRock) / toLen : 0;

  // Alignment-gated braking approach: cut throttle to 0 when off-nose so the
  // ship pivots cleanly in place instead of circling at full cruise speed,
  // then brake smoothly into standoff range and hold station to cut.
  const alignScale = clamp((aimAlign - ALIGN_MIN) / (ALIGN_FULL - ALIGN_MIN), 0, 1);
  let throttle = 0;
  if (bypassPt || detouring) {
    if (aimAlign > 0.65) throttle = 1;
    else if (alignScale > 0) throttle = Math.max(0.25, alignScale);
  } else {
    const gap = distRock - stand;
    if (gap <= 0 || (inRange && gap <= HOLD_PAD && rockFacing > 0.88)) {
      throttle = 0;
    } else if (alignScale > 0) {
      throttle = clamp((gap / BRAKE_SPAN) * alignScale, 0, 1);
      if (gap > 4 && alignScale > 0.5 && throttle < 0.03) throttle = 0.03;
    }
  }
  am.throttle = throttle;

  // X4 Travel Drive for inter-belt automining: spool up on long clear transit
  // legs between mining locations and drop out with live coast-down headroom
  // so the ship glides smoothly into the target cluster at local maneuvering speed.
  const travelActive = isTravelActive(ctx);
  const speed = ctx.ship && Number.isFinite(ctx.ship.speed) ? ctx.ship.speed : 0;
  const maxSpd = Number.isFinite(ctx.config?.ship?.maxSpeed) && ctx.config.ship.maxSpeed > 0
    ? ctx.config.ship.maxSpeed
    : 95;
  const coastDist = speed > maxSpd ? (speed - maxSpd) / TRAVEL_COAST_DAMP : 0;
  const brakeMargin = Math.max(260, maxSpd * 3.0);
  const arrivalPad = bypassPt ? (bypassPt.r || 220) : (detouring ? 260 : stand);
  const dropDist = arrivalPad + coastDist + brakeMargin;
  const holdDist = Math.max(arrivalPad + TRAVEL_HOLD_PAD, dropDist);
  const engageDist = Math.max(TRAVEL_ENGAGE_MIN, dropDist + TRAVEL_HYSTERESIS);
  const travelDist = bypassPt ? rawAimDist : (detouring ? Math.min(distRock, rawAimDist) : distRock);
  const stationBrake = stationProximityBrake(ctx, obj.position, ctx.ship?.velocity);
  const alignFloor = travelActive ? TRAVEL_ALIGN_HOLD : TRAVEL_ALIGN_ENGAGE;
  const clearAhead = travelActive || _playerLive.avoidHits === 0;
  am.wantTravel = !inRange
    && !stationBrake
    && clearAhead
    && aimAlign > alignFloor
    && am.throttle > 0.5
    && travelDist > (travelActive ? holdDist : engageDist);

  const outside = distRock > radius + INSIDE_PAD;
  am.wantMine = !!(
    inRange
    && outside
    && !travelActive
    && !am.wantTravel
    && rockFacing > FACE_DOT
    && !rockEmpty(rock)
    && !overheated(ctx)
  );
  am.phase = am.wantMine
    ? 'cutting'
    : (am.wantTravel
      ? 'travel'
      : (bypassPt ? 'bypass' : 'approach'));
}

function flyTick(ctx, dt) {
  const am = bindChannel(ctx);
  if (!am.engaged) {
    am.phase = '';
    zeroCmd(am);
    return;
  }

  if (ctx.player && ctx.player.destroyed === true) { disengageAutomine(ctx, 'dead'); return; }
  if (navAutopilotOn(ctx)) { disengageAutomine(ctx, 'autopilot'); return; }
  if (ctx.flags && ctx.flags.docked === true) { disengageAutomine(ctx, 'docked'); return; }
  if (ctx.gate && ctx.gate.jumping === true) { disengageAutomine(ctx, 'jumping'); return; }

  if (ctx.flags && ctx.flags.paused === true) {
    zeroCmd(am);
    return;
  }

  if (hostileFire(ctx)) { disengageAutomine(ctx, 'underFire'); return; }

  const brk = inputBreak(ctx);
  if (brk) { disengageAutomine(ctx, brk); return; }

  if (!hasAutomineInstalled(ctx)) { disengageAutomine(ctx, 'noModule'); return; }
  const laser = fittedMiningLaser(ctx);
  if (!laser) { disengageAutomine(ctx, 'noLaser'); return; }
  if (cargoFull(ctx)) { disengageAutomine(ctx, 'cargo'); return; }

  let rock = lockedRock(ctx);
  const validMatch = !!(rock && posOk(rock.position) && rockMatchesFilter(rock, am.ore, laser.tier));
  if (!validMatch) {
    if (!scoopWaiting) {
      if (rock && posOk(rock.position)) {
        _scoopAnchor.copy(rock.position);
        scoopAnchorValid = true;
      } else if (ctx.ship?.object?.position && posOk(ctx.ship.object.position)) {
        _scoopAnchor.copy(ctx.ship.object.position);
        scoopAnchorValid = true;
      }
      if (hasNearbyMinePod(ctx, scoopAnchorValid ? _scoopAnchor : null)) {
        scoopWaiting = true;
        scoopWaitLeft = SCOOP_DWELL_MAX;
        am.phase = 'scooping';
        zeroCmd(am);
        return;
      }
    } else {
      scoopWaitLeft -= Math.max(0, Number.isFinite(dt) ? dt : 0);
      if (scoopWaitLeft > 0 && hasNearbyMinePod(ctx, scoopAnchorValid ? _scoopAnchor : null)) {
        am.phase = 'scooping';
        zeroCmd(am);
        return;
      }
    }
    resetScoopWait();

    rock = pickNearestMatchingRock(ctx, am.ore, laser.tier);
    if (!rock) {
      if (ctx.targets && lockedRock(ctx)) ctx.targets.current = null;
      disengageAutomine(ctx, 'exhausted');
      return;
    }
    if (ctx.targets) ctx.targets.current = rock;
  } else {
    resetScoopWait();
  }

  flyAim(ctx, am, laser, rock);
}

export function initAutomine(ctx) {
  const am = bindChannel(ctx);
  am.engaged = false;
  am.phase = '';
  zeroCmd(am);
  resetScoopWait();
  resetTransitPath();
  if (!Object.hasOwn(am, 'reason')) am.reason = '';
  steerArmed = true;
  return {
    update(dt, next) {
      const c = next || ctx;
      bindChannel(c);
      if (c.automine && c.automine.engaged) flyTick(c, dt);
      else {
        const ch = c.automine;
        ch.engaged = false;
        ch.phase = '';
        zeroCmd(ch);
      }
    },
  };
}
