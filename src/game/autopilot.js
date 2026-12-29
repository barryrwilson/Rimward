/**
 * Autopilot command computer. Owns the live autopilot channel.
 * Does not move the mesh, write input, or emit jumpRequested. A failed dock
 * approach asks controls to latch the human double-tap F full-stop command.
 */

import * as THREE from 'three';
import { PHY } from './physics.js';
import { collectBodies } from './collision.js';
import { JUMP, U, SYSTEMS } from './state.js';
import { destJumpRefused, registerJumpRefusedHandler } from './jump.js';
import { applyAvoidBias, appendSunBody } from '../systems/npc.js';
import { resolveNavGatePos, navSystemName } from '../systems/nav-guidance.js';
import { lookupLiveNavHopKind, GATE_BORE_TRIGGER_RADIUS, pointInGateBore } from '../systems/gate.js';
import { planApPath, throttleForPath, keepRadius, sphereChordHit, AP_KEEP_PAD } from './ap-path.js';
import { getActiveWaypoint, clearWaypoint } from './waypoint.js';
import { berthHeld } from '../systems/overlay-policy.js';
import {
  collectDockCruiseBodies,
  collectDockTransitPlanBodies,
  dockCruiseEvadeAim,
  dockCruiseEvadeSafe,
  dockCruiseExitAim,
  dockCruiseKeepExitAim,
  dockCruiseShouldBrake,
  dockForwardClear,
  dockHoldCanAdvance,
  dockTrafficClears,
  dockTrafficExitAim,
  pickStageTrafficDetour,
} from './dock-cruise.js';
import { agentPulse, agentCombatActive, agentClearFullStop, commandFullStop, markAgentHelm, agentControlStatus, registerAutopilotCancel } from '../systems/controls.js';
import {
  queueDockAt,
  armPendingDock,
  clearQueuedDock,
  queuedDockDest,
  pendingDockDest,
  pendingDockUntil,
} from './dock-queue.js';
import {
  DOCK_STAGE_ARRIVE,
  DOCK_CRUISE_RANGE,
  DOCK_CRUISE_START_RANGE,
  DOCK_STAGE_SPEED,
  DOCK_SETTLE_RANGE,
  DOCK_REQUEST_RANGE,
  DOCK_REQUEST_SPEED,
  DOCK_STAGE_BRAKE_BUFFER,
  DOCK_FINAL_BRAKE_BUFFER,
  DOCK_BLOCK_SECONDS,
  DOCK_PULSE_TIMEOUT,
  DOCK_ALIGN_IN,
  DOCK_CORRIDOR_ALIGN,
  dockApproachPoints,
  dockShouldBrake,
  dockApproachProgress,
  dockDistance,
} from './dock-approach.js';

export const AP_STEER_BREAK = 0.65;

// The watchdog's heading-progress step. Extracted unchanged from the literal
// dockMakingProgress used, and reused as the cruise turn-reference threshold
// so issue #234 adds no new tuning value.
const DOCK_HEADING_EPSILON = 0.05;
const DOCK_TURN_REF_DOT = Math.cos(DOCK_HEADING_EPSILON);
// Float-jitter floor for "this hull is actually rotating". Orders of magnitude
// below a real turn (a hull turning 1 rad/s moves ~0.017 rad per frame) and
// orders of magnitude above quaternion round-off, so it separates genuine
// rotation from a motionless hull without being a tuning value.
const DOCK_TURN_NOISE = 1e-3;

const CHANNEL_KEYS = Object.freeze([
  'engaged', 'mode', 'phase', 'yaw', 'pitch', 'throttle', 'idle',
  'wantJump', 'wantDock', 'wantTravel', 'cycleHub', 'reason',
  'startSystem', 'startRange', 'range', 'progress',
]);

export const AP_LINES = Object.freeze({
  match: 'Autopilot refused — MATCH is on.',
  noDest: 'Autopilot refused — plot a destination first.',
  here: 'Autopilot refused — already in the destination system.',
  docked: 'Autopilot refused — docked.',
  jumping: 'Autopilot refused — jump in progress.',
  paused: 'Autopilot refused — game paused.',
  missingHop: 'Autopilot refused — next hop is not on the route.',
  missingLookup: 'Autopilot refused — next gate is not in this system.',
  lookupFail: 'Autopilot cancelled — next gate is not in this system.',
  missingPath: 'Autopilot cancelled — approach path failed.',
  missingHub: 'Autopilot cancelled — hub does not list the next hop.',
  hubWrap: 'Autopilot cancelled — hub spoke cycle failed.',
  cancel: 'Autopilot cancelled.',
  input: 'Autopilot cancelled — manual helm.',
  missingGate: 'Autopilot cancelled — next gate is missing.',
  arrive: 'Arrived — autopilot off.',
  underFire: 'Autopilot disengaged — taking fire.',
  dockApproach: 'Autopilot refused — dock approach is on.',
  routeRefused: 'Autopilot refused — gate passage refused.',
  jumpRefused: 'Autopilot disengaged — gate passage refused.',
  noWaypoint: 'Autopilot refused — select a spot on the System Map first.',
  waypointArrive: 'Arrived at waypoint — autopilot off.',
  missingWaypoint: 'Autopilot cancelled — waypoint cleared.',
  held: 'Autopilot refused — berth hold is active.',
  drift: 'Autopilot refused — drift is active.',
  automine: 'Autopilot refused — automine is on.',
  flee: 'Autopilot refused — flee is active.',
});

export const DOCK_APPROACH_LINES = Object.freeze({
  docked: 'Dock approach refused — already docked.',
  jumping: 'Dock approach refused — jump in progress.',
  paused: 'Dock approach refused — game paused.',
  held: 'Dock approach refused — berth hold is active.',
  match: 'Dock approach refused — MATCH is on.',
  drift: 'Dock approach refused — drift is active.',
  afterburner: 'Dock approach refused — afterburner is active.',
  autopilot: 'Dock approach refused — autopilot is already on.',
  automine: 'Dock approach refused — automine is on.',
  flee: 'Dock approach refused — flee is active.',
  'no-station': 'Dock approach refused — current station is unavailable.',
  stale: 'Dock approach cancelled — station state became invalid.',
  'lost-station': 'Dock approach cancelled — station was lost.',
  // Issue #234: both cancellations are truthful but gave the pilot no next
  // action. The specific cause is unchanged; only a usable follow-up is
  // appended. The helm is never retaken automatically — approachDock is the
  // public command, so "retry the approach" is the literal next step.
  blocked: 'Dock approach cancelled — route is blocked. Wait for clearance or steer clear, then retry the approach.',
  impact: 'Dock approach cancelled: hull contact. Wait for clearance or steer clear, then retry the approach.',
  'dock-refused': 'Dock approach cancelled — dock pulse was refused.',
  cancel: 'Dock approach cancelled.',
  input: 'Dock approach cancelled — manual helm.',
  // Issue #183: the queued-behind-a-route intent hands over, or gives up.
  'queue-stale': 'Dock approach cancelled — the destination berth never came up.',
  'queue-handoff': 'Route complete — dock approach taking the helm.',
  underFire: 'Dock approach disengaged — taking fire.',
});

const BREAK_LINE = Object.freeze({
  cancel: AP_LINES.cancel,
  input: AP_LINES.input,
  lookupFail: AP_LINES.lookupFail,
  missingPath: AP_LINES.missingPath,
  missingHub: AP_LINES.missingHub,
  hubWrap: AP_LINES.hubWrap,
  missingGate: AP_LINES.missingGate,
  arrive: AP_LINES.arrive,
  underFire: AP_LINES.underFire,
  jumpRefused: AP_LINES.jumpRefused,
  waypointArrive: AP_LINES.waypointArrive,
  missingWaypoint: AP_LINES.missingWaypoint,
});

const _aim = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _local = new THREE.Vector3();
const _inv = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _apBodies = { count: 0, items: [] };
const _dockBodies = { count: 0, items: [] };
const _cruiseBodies = { count: 0, items: [] };
const _cruisePlanBodies = { count: 0, items: [] };
const _stageTrafficBodies = { count: 0, items: [] };
const _cruiseExitAim = { x: 0, y: 0, z: 0 };
const _cruiseKeepExitAim = { x: 0, y: 0, z: 0 };
const _stageTrafficAim = { x: 0, y: 0, z: 0 };
const _trafficExitAim = { x: 0, y: 0, z: 0 };
const _cruiseEvadeAim = { x: 0, y: 0, z: 0 };
const _playerLive = {
  role: 'player',
  id: -1,
  object: null,
  ai: { target: null },
  avoidHits: 0,
  state: { classKey: 'light' },
};

let steerArmed = true;
let hubWrap = 0;
let hubHop = '';
let pathHop = '';
let pathSign = 0;
let megaBypass = null;
let megaBypassKey = '';
let dockBypassBestDist = Infinity;
let dockStartRange = 0;
let dockStartSystem = '';
let dockStationName = '';
let dockBestRange = Infinity;
let dockBestHeading = Infinity;
let dockProgressAt = 0;
let dockWatchAt = 0;
let dockTrafficWaitUsed = 0;
// Issue #234, cruise turn credit. The reference is a FROZEN world direction:
// convergence is measured as the hull's own rotation, so a moving aim can
// never earn time. The used counter is the hard bound and is refilled only by
// real all-time-best range progress.
let dockTurnRefX = 0;
let dockTurnRefY = 0;
let dockTurnRefZ = 0;
let dockTurnRefSet = false;
let dockTurnBest = Infinity;
let dockTurnCreditUsed = 0;
let dockPulseAt = 0;
let dockPhase = '';
let dockRecovering = false;
let dockDetourValid = false;
let dockDetourX = 0;
let dockDetourY = 0;
let dockDetourZ = 0;
let dockStationArc = null;
let dockGateExit = null;
let dockArrivalGate = null;
// Issue #255: ring ids whose keep sphere held the hull on the leg's first
// planner tick (null = not captured yet). Only these may stay open.
let dockOpenRings = null;
let dockReplans = 0;
let dockGateCheckPending = false;

function emptyChannel() {
  return {
    engaged: false,
    mode: '',
    phase: '',
    yaw: 0,
    pitch: 0,
    throttle: 0,
    idle: false,
    wantJump: false,
    wantDock: false,
    wantTravel: false,
    cycleHub: false,
    reason: '',
    startSystem: '',
    startRange: 0,
    range: 0,
    progress: 0,
  };
}

function bindChannel(ctx) {
  const cur = ctx.autopilot;
  if (!cur || typeof cur !== 'object' || Array.isArray(cur)) {
    ctx.autopilot = emptyChannel();
    return ctx.autopilot;
  }
  const names = Object.keys(cur);
  for (let i = 0; i < names.length; i++) {
    const k = names[i];
    if (!CHANNEL_KEYS.includes(k)) delete cur[k];
  }
  const base = emptyChannel();
  const keys = Object.keys(base);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!Object.hasOwn(cur, key)) cur[key] = base[key];
  }
  return cur;
}

function navBag(ctx) {
  const world = ctx && ctx.world;
  const nav = world && world.nav;
  if (!nav || typeof nav !== 'object' || Array.isArray(nav)) return null;
  return nav;
}

function flyingFlag(ctx) {
  const nav = navBag(ctx);
  return !!(nav && Object.hasOwn(nav, 'autopilot') && nav.autopilot === true);
}

export function autopilotEngaged(ctx) {
  const ap = ctx && ctx.autopilot;
  return !!((ap && typeof ap === 'object' && ap.engaged === true) || flyingFlag(ctx));
}

function nextHopId(nav) {
  const path = nav && Array.isArray(nav.path) ? nav.path : null;
  if (!path || path.length < 2) return '';
  const hop = path[1];
  return typeof hop === 'string' ? hop : '';
}

function destIdOf(nav) {
  return nav && typeof nav.dest === 'string' ? nav.dest : '';
}

function zeroCmd(ap) {
  ap.yaw = 0;
  ap.pitch = 0;
  ap.throttle = 0;
  ap.idle = false;
  ap.wantJump = false;
  ap.wantDock = false;
  ap.wantTravel = false;
  ap.cycleHub = false;
}

function resetApproach() {
  hubWrap = 0;
  hubHop = '';
  pathHop = '';
  pathSign = 0;
  megaBypass = null;
  megaBypassKey = '';
}

/**
 * Clean, zero-oscillation 3D orbital bypass around mega-stations.
 * Latches a 1-to-2-point sweeping flank/overpass curve outside the full
 * superstructure (490 u halo rings + 600 u piers) and releases immediately
 * once direct line-of-sight clears the station envelope.
 */
const _bypassBodies = { count: 0, items: [] };

function filterNonStationBodies(src, dst) {
  let n = 0;
  for (let i = 0; i < src.count; i++) {
    const b = src.items[i];
    if (!b || b.kind === 'station' || b.kind === 'station-box' || b.kind === 'station-ring') continue;
    dst.items[n++] = b;
  }
  dst.count = n;
  return dst;
}

function stepMegaStationBypass(p, gx, gy, gz, stPos, goalKey, skipStation) {
  if (skipStation || !stPos || !finitePose(stPos)) {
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

  // Hysteresis release: once clear of the canyon (<= 1 point left) AND strictly
  // outside clearR + 30 with unobstructed line-of-sight to the goal, drop the
  // bypass immediately so the ship aligns and spools Travel Drive smoothly.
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
    // Only pull straight out the +X docking canyon if deep between the canyon walls.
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
      // Destination is directly opposite the station: soar gracefully OVER it.
      px = 0; py = 1; pz = 0;
    }

    // Outer shoulder corner stays strictly outside clearR along the entire sweep
    // while lifting gently above the orbital halo ring plane.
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

    // If the destination is nearly 180 deg behind the station, add one second
    // smooth arc point so B1 -> B2 -> goal never clips clearR.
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

function resetDockScratch() {
  dockReplans = 0;
  dockGateCheckPending = false;
  dockGateExit = null;
  dockArrivalGate = null;
  dockOpenRings = null;
  dockStationArc = null;
  dockBypassBestDist = Infinity;
  dockStartRange = 0;
  dockStartSystem = '';
  dockStationName = '';
  dockBestRange = Infinity;
  dockBestHeading = Infinity;
  dockProgressAt = 0;
  dockWatchAt = 0;
  dockTrafficWaitUsed = 0;
  resetDockTurn();
  dockPulseAt = 0;
  dockPhase = '';
  dockRecovering = false;
  dockDetourValid = false;
  dockDetourX = 0;
  dockDetourY = 0;
  dockDetourZ = 0;
}

function sayLine(ctx, text) {
  if (!text || !ctx || typeof ctx.emit !== 'function') return;
  ctx.emit('commLine', { text });
}

function scanEvents(ctx, type) {
  const a = ctx.lastEvents;
  if (a && a.length) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] && a[i].type === type) return a[i];
    }
  }
  return null;
}

// Issue #184: closing on the berth can graze the station hull at creep speed.
// A row with no damage under this floor is contact, not an impact.
// Issue #200: the same rule holds for every body kind and every dock phase. A
// zero-damage brush against traffic or a rock during cruise cost the helm and
// left the hull stopped in open space, so only damage or speed cancels now.
const DOCK_TOUCH_SPEED = 1;

function dockTouchHarmless(e) {
  if (e.damage !== 0) return false;
  return typeof e.speed === 'number' && Number.isFinite(e.speed)
    && Math.abs(e.speed) < DOCK_TOUCH_SPEED;
}

// Every bodyHit row in the frame is judged, so a harmless kiss batched with a
// real impact can never hide it. Anything malformed still cancels.
function dockImpact(ctx) {
  const a = ctx.lastEvents;
  if (!a || !a.length) return false;
  for (let i = 0; i < a.length; i++) {
    const e = a[i];
    if (!e || e.type !== 'bodyHit') continue;
    if (!dockTouchHarmless(e)) return true;
  }
  return false;
}

const consumedHostileFire = new WeakSet();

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
  if (berthHeld(ctx)) return false;
  if (ctx.gate && ctx.gate.jumping === true) return false;
  return scanHostileFireList(ctx.lastEvents) || scanHostileFireList(ctx.events);
}

function helmSteerLatched(ctx) {
  return (ctx.flags && (ctx.flags.chartOpen === true || ctx.flags.holdOpen === true))
    || berthHeld(ctx)
    || (ctx.agent && ctx.agent.optIn === true);
}

function inputBreak(ctx) {
  const input = ctx.input;
  if (!input) return '';
  const held = berthHeld(ctx);
  // Unlatch reticle so leftover hypot cannot cancel on close/RESUME/disable.
  if (helmSteerLatched(ctx)) {
    steerArmed = false;
  } else if (!steerArmed) {
    if (Math.hypot(input.steerX || 0, input.steerY || 0) < AP_STEER_BREAK) {
      steerArmed = true;
    }
  }
  if (held) return '';
  if (input.strafeX || input.strafeY) return 'input';
  if (input.roll) return 'input';
  if (input.throttleHeld) return 'input';
  // A raw agent burner pulse does not claim the helm (#171). Physical
  // burner presses still cancel, and route autopilot keeps its old break.
  if (input.afterburnerPressed
    && !(ctx.autopilot?.mode === 'dock' && input.agentAfterburnerPressed === true)) return 'input';
  if (input.driftHeld) return 'input';
  if (input.fullStop) return 'input';
  if (steerArmed && Math.hypot(input.steerX || 0, input.steerY || 0) >= AP_STEER_BREAK) {
    return 'input';
  }
  return '';
}

function pathHasRefusedHop(path, reputation) {
  if (!Array.isArray(path) || path.length < 2) return false;
  if (!reputation || typeof reputation !== 'object' || Array.isArray(reputation)) return false;
  for (let i = 1; i < path.length; i++) {
    if (!Object.hasOwn(path, i)) continue;
    if (destJumpRefused(path[i], reputation)) return true;
  }
  return false;
}

function apNeighborsOf(id) {
  const out = [];
  if (typeof id !== 'string' || !id || !Object.hasOwn(SYSTEMS, id)) return out;
  const def = SYSTEMS[id];
  if (!def || typeof def !== 'object') return out;
  const seen = new Set();
  if (Array.isArray(def.gates)) {
    for (let i = 0; i < def.gates.length; i++) {
      if (!Object.hasOwn(def.gates, i)) continue;
      const g = def.gates[i];
      const to = g && typeof g === 'object' && Object.hasOwn(g, 'to') ? g.to : '';
      if (typeof to === 'string' && to && Object.hasOwn(SYSTEMS, to) && !seen.has(to)) {
        seen.add(to);
        out.push(to);
      }
    }
  }
  const routes = def.hub && typeof def.hub === 'object' && Object.hasOwn(def.hub, 'routes') ? def.hub.routes : null;
  if (Array.isArray(routes)) {
    for (let i = 0; i < routes.length; i++) {
      if (!Object.hasOwn(routes, i)) continue;
      const to = routes[i];
      if (typeof to === 'string' && to && Object.hasOwn(SYSTEMS, to) && !seen.has(to)) {
        seen.add(to);
        out.push(to);
      }
    }
  }
  return out;
}

function apCanReach(from, dest, reputation) {
  if (typeof from !== 'string' || typeof dest !== 'string' || !from || !dest || from === dest) return false;
  if (!Object.hasOwn(SYSTEMS, from) || !Object.hasOwn(SYSTEMS, dest)) return false;
  const checkRep = !!(reputation && typeof reputation === 'object' && !Array.isArray(reputation));
  if (checkRep && destJumpRefused(dest, reputation)) return false;
  const seen = new Set([from]);
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    if (cur === dest) return true;
    const ns = apNeighborsOf(cur);
    for (let j = 0; j < ns.length; j++) {
      const n = ns[j];
      if (seen.has(n)) continue;
      if (checkRep && destJumpRefused(n, reputation)) continue;
      seen.add(n);
      q.push(n);
    }
  }
  return false;
}

function standingBlocksNav(ctx, nav) {
  const here = ctx && ctx.world && ctx.world.currentSystem;
  const dest = destIdOf(nav);
  const rep = ctx && ctx.world && ctx.world.reputation;
  if (!here || !dest || here === dest) return false;
  if (!rep || typeof rep !== 'object' || Array.isArray(rep)) return false;
  if (destJumpRefused(dest, rep)) return apCanReach(here, dest, null);
  return !apCanReach(here, dest, rep) && apCanReach(here, dest, null);
}

export function apRefuseToken(ctx) {
  const nav = navBag(ctx);
  const dest = destIdOf(nav);
  const here = ctx.world && ctx.world.currentSystem;
  if (ctx.autopilot && ctx.autopilot.engaged === true && ctx.autopilot.mode === 'dock') {
    return 'dockApproach';
  }
  if (nav && dest && nav.status === 'blocked' && standingBlocksNav(ctx, nav)) {
    return 'routeRefused';
  }
  if (!nav || !dest || !Array.isArray(nav.path) || nav.path.length < 1) return 'noDest';
  if (dest === here) return 'here';
  if (ctx.flags && ctx.flags.docked) return 'docked';
  if (ctx.gate && ctx.gate.jumping) return 'jumping';
  if (ctx.flags && ctx.flags.paused) return 'paused';
  if (ctx.flags && ctx.flags.matchSpeed) return 'match';
  const hop = nextHopId(nav);
  if (dest !== here && !hop) return 'missingHop';
  if (dest !== here && (destJumpRefused(hop, ctx.world?.reputation) || pathHasRefusedHop(nav.path, ctx.world?.reputation))) {
    return 'routeRefused';
  }
  if (dest !== here && !resolveNavGatePos(ctx, hop)) return 'missingLookup';
  return '';
}

export function disengage(ctx, reason, detailText = '') {
  if (!ctx) return;
  const ap = bindChannel(ctx);
  // Issue #183: every lease cancellation ends the queued dock intent too —
  // cancelAutopilot, the Escape handback, a manual break, a restore, and the
  // dock controller's own failures. flyTick reads the wish BEFORE it calls
  // the 'arrive' disengage, so the one handoff path is not caught here.
  clearQueuedDock();
  const routeWas = flyingFlag(ctx) || (ap.engaged === true && ap.mode === 'route');
  const waypointWas = ap.engaged === true && ap.mode === 'waypoint';
  const modeWas = ap.mode;
  const activeWas = ap.engaged === true || routeWas;
  const nav = navBag(ctx);
  if (nav) nav.autopilot = false;
  ap.engaged = false;
  zeroCmd(ap);
  ap.reason = reason || '';
  if (reason === 'restore' || modeWas === 'waypoint') {
    ap.mode = '';
    ap.phase = '';
    ap.startSystem = '';
    ap.startRange = 0;
    ap.range = 0;
    ap.progress = 0;
  } else if (modeWas === 'dock') {
    ap.mode = 'dock';
    ap.phase = reason === 'docked' ? 'complete' : 'failed';
  }
  resetApproach();
  resetDockScratch();
  if (!activeWas) return;
  // Releasing an idle dock channel, a standing-refused route, or a completed
  // waypoint arrival otherwise restores the manual creep floor, carrying the
  // ship past its destination. Preserve higher helm owners.
  if (((modeWas === 'dock' && ['impact', 'blocked', 'stale'].includes(reason))
    || (routeWas && reason === 'jumpRefused')
    || (waypointWas && reason === 'waypointArrive'))
    && ctx.flags?.hailOpen !== true && !agentCombatActive(ctx) && ctx.input) {
    commandFullStop(ctx);
  }
  if (routeWas && reason && reason !== 'restore') {
    ctx.emit('autopilotDisengaged', { reason: String(reason) });
    const line = Object.hasOwn(BREAK_LINE, reason) ? BREAK_LINE[reason] : '';
    sayLine(ctx, line);
  } else if (waypointWas && reason && reason !== 'restore') {
    ctx.emit('autopilotDisengaged', { reason: String(reason) });
    if (reason === 'waypointArrive' && detailText) {
      sayLine(ctx, `Arrived at ${detailText} — autopilot off.`);
    } else {
      const line = Object.hasOwn(BREAK_LINE, reason) ? BREAK_LINE[reason] : AP_LINES.cancel;
      sayLine(ctx, line);
    }
  } else if (modeWas === 'dock' && reason && reason !== 'docked' && Object.hasOwn(DOCK_APPROACH_LINES, reason)) {
    sayLine(ctx, DOCK_APPROACH_LINES[reason]);
  }
}

export function waypointAutopilotActive(ctx) {
  return !!(ctx && ctx.autopilot && ctx.autopilot.engaged === true && ctx.autopilot.mode === 'waypoint');
}

export function waypointRefuseToken(ctx) {
  if (!ctx) return 'noWaypoint';
  const wp = getActiveWaypoint(ctx);
  if (!wp) return 'noWaypoint';
  if (ctx.flags && ctx.flags.docked) return 'docked';
  if (ctx.gate && ctx.gate.jumping) return 'jumping';
  if (ctx.flags && ctx.flags.paused) return 'paused';
  if (berthHeld(ctx)) return 'held';
  if (ctx.flags && ctx.flags.matchSpeed) return 'match';
  if (ctx.ship && ctx.ship.driftActive === true) return 'drift';
  if (ctx.autopilot && ctx.autopilot.engaged === true && ctx.autopilot.mode === 'dock') return 'dockApproach';
  if (ctx.automine && ctx.automine.engaged === true) return 'automine';
  if (ctx.flee && ctx.flee.engaged === true) return 'flee';
  if (!ctx.ship || !ctx.ship.object || !finitePose(ctx.ship.object.position)) return 'missingWaypoint';
  return '';
}

export function tryEngageWaypoint(ctx) {
  const ap = bindChannel(ctx);
  const token = waypointRefuseToken(ctx);
  if (token) return token;
  const wp = getActiveWaypoint(ctx);
  if (!wp) return 'noWaypoint';

  // Targeting the local station delegates straight to the approach-and-dock
  // controller so the ship flies into the docking canyon and lands cleanly.
  if (wp.kind === 'station') {
    const nav = navBag(ctx);
    if (nav) nav.autopilot = false;
    ap.engaged = false;
    ap.mode = '';
    const dockTok = tryApproachDock(ctx);
    if (!dockTok) {
      sayLine(ctx, `Dock approach engaged — ${wp.label}.`);
      return '';
    }
    // If dock approach refused for a non-station reason, fall through to transit.
  }

  const pos = ctx.ship.object.position;
  const startDist = Math.hypot(wp.x - pos.x, wp.y - pos.y, wp.z - pos.z);
  if (startDist <= wp.arrivalRadius) {
    clearWaypoint(ctx, true);
    sayLine(ctx, `Already at ${wp.label}.`);
    return '';
  }

  const nav = navBag(ctx);
  if (nav) nav.autopilot = false;
  ap.engaged = true;
  ap.mode = 'waypoint';
  ap.phase = 'transit';
  ap.reason = '';
  ap.startSystem = wp.system;
  ap.startRange = startDist;
  ap.range = startDist;
  ap.progress = 0;
  zeroCmd(ap);
  resetApproach();
  resetDockScratch();
  steerArmed = helmSteerLatched(ctx) ? false : true;
  agentClearFullStop(ctx);
  sayLine(ctx, `Autopilot engaged — flying to ${wp.label}.`);
  return '';
}

export function tryEngage(ctx) {
  const ap = bindChannel(ctx);
  const token = apRefuseToken(ctx);
  if (token) return token;
  const nav = navBag(ctx);
  const dest = destIdOf(nav);
  nav.autopilot = true;
  ap.engaged = true;
  ap.mode = 'route';
  ap.phase = '';
  ap.reason = '';
  ap.startSystem = '';
  ap.startRange = 0;
  ap.range = 0;
  ap.progress = 0;
  zeroCmd(ap);
  resetApproach();
  resetDockScratch();
  steerArmed = helmSteerLatched(ctx) ? false : true;
  ctx.emit('autopilotEngaged', { dest: String(dest) });
  return '';
}

function finitePose(value) {
  return !!value
    && Number.isFinite(value.x)
    && Number.isFinite(value.y)
    && Number.isFinite(value.z);
}

function currentStationPose(ctx) {
  const system = ctx && ctx.world && ctx.world.currentSystem;
  if (typeof system !== 'string' || !system) return null;
  const live = ctx.station;
  const pos = live && live.position;
  const authored = ctx.systems && ctx.systems[system] && ctx.systems[system].station;
  const arr = authored && authored.position;
  if (!finitePose(pos) || !Array.isArray(arr) || arr.length < 3) return null;
  if (!Number.isFinite(arr[0]) || !Number.isFinite(arr[1]) || !Number.isFinite(arr[2])) return null;
  if (Math.hypot(pos.x - arr[0], pos.y - arr[1], pos.z - arr[2]) > 0.01) return null;
  return {
    system,
    name: typeof live.name === 'string' ? live.name : '',
    x: pos.x,
    y: pos.y,
    z: pos.z,
  };
}

export function dockApproachRefuseToken(ctx) {
  if (!ctx) return 'stale';
  if (ctx.flags && ctx.flags.docked === true) return 'docked';
  if (!ctx.ship || !ctx.ship.object || !finitePose(ctx.ship.object.position)) return 'stale';
  if (ctx.flags && ctx.flags.paused === true) return 'paused';
  if (berthHeld(ctx)) return 'held';
  if (ctx.gate && ctx.gate.jumping === true) return 'jumping';
  if (ctx.flags && ctx.flags.matchSpeed === true) return 'match';
  if (ctx.ship.driftActive === true) return 'drift';
  // The ship owner retires an existing raw burn on explicit dock takeover.
  // Combat and flee owners still refuse below.
  if (autopilotEngaged(ctx)) return 'autopilot';
  if (ctx.automine && ctx.automine.engaged === true) return 'automine';
  if (ctx.flee && ctx.flee.engaged === true) return 'flee';
  if (!currentStationPose(ctx)) return 'no-station';
  return '';
}

function inDockCanyonZone(p, station) {
  if (!finitePose(p) || !finitePose(station)) return false;
  const dx = p.x - station.x;
  const dy = p.y - station.y;
  const dz = p.z - station.z;
  const dist = Math.hypot(dx, dy, dz);
  const maxZone = Math.max(DOCK_REQUEST_RANGE, PHY.STATION_BAY_OFFSET_X + PHY.STATION_BAY_RADIUS) + 60;
  return dx > 0 && Math.abs(dz) <= 150 && Math.abs(dy) <= 110 && dist <= maxZone;
}

export function tryApproachDock(ctx) {
  const ap = bindChannel(ctx);
  const token = dockApproachRefuseToken(ctx);
  if (token) return token;
  const station = currentStationPose(ctx);
  const points = dockApproachPoints(station);
  if (!points) return 'stale';
  const range = dockDistance(ctx.ship.object.position, station);
  if (range === null) return 'stale';
  const nav = navBag(ctx);
  if (nav) nav.autopilot = false;
  ap.engaged = true;
  ap.mode = 'dock';
  ap.phase = (ctx.station.inZone === true && inDockCanyonZone(ctx.ship.object.position, station)) ? 'settle'
    : dockDistance(ctx.ship.object.position, points.stage) > DOCK_CRUISE_START_RANGE
      ? 'cruise' : 'stage';
  ap.reason = '';
  ap.startSystem = station.system;
  ap.startRange = range;
  ap.range = range;
  ap.progress = 0;
  zeroCmd(ap);
  ap.idle = true;
  dockStartRange = range;
  dockReplans = 0;
  dockGateCheckPending = false;
  dockGateExit = null;
  dockArrivalGate = null;
  dockOpenRings = null;
  dockStationArc = null;
  dockBypassBestDist = Infinity;
  dockStartSystem = station.system;
  dockStationName = station.name;
  dockBestRange = Infinity;
  dockBestHeading = Infinity;
  dockProgressAt = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  dockWatchAt = dockProgressAt;
  dockTrafficWaitUsed = 0;
  dockPulseAt = 0;
  dockPhase = ap.phase;
  resetApproach();
  steerArmed = helmSteerLatched(ctx) ? false : true;
  // An accepted retry owns propulsion again. Refused attempts above must
  // leave the cancellation stop latched, including direct helper callers.
  agentClearFullStop(ctx);
  // Slow-turning freighters need the queued arrival's bore exit even when
  // requested directly. Inspect their live pose on the first control tick;
  // preserve established direct cruise entry for the more agile hulls.
  dockGateCheckPending = ctx.player?.classKey === 'freighter';
  return '';
}

/**
 * Issue #183 — the queued dock intent.
 *
 * `approachDock` used to refuse 'autopilot' while a route lease flew the
 * gates, so an agent could not ask for the berth before it arrived. The wish
 * below is destination-bound and session-only: it survives every intermediate
 * jump, and flyTick hands the helm to the SAME cruise/stage/settle controller
 * once the route's final system is loaded.
 */

// Sim seconds the handoff may spend waiting for the destination berth to come
// up after arrival. A station that never appears retires the intent, so the
// wish cannot sit open forever. It does not change the hull's arrival drift:
// the pilot is left coasting exactly as an unqueued arrival leaves them.
const DOCK_QUEUE_GRACE = 20;

// Tokens the handoff re-tries: each one clears on its own within a moment of
// a fresh arrival. Anything else is a hard refusal and drops the wish.
const DOCK_QUEUE_RETRY = Object.freeze(['jumping', 'held', 'paused', 'stale', 'no-station']);

function authoredStation(ctx, id) {
  if (typeof id !== 'string' || !id) return null;
  const bank = ctx && ctx.systems;
  if (!bank || typeof bank !== 'object' || !Object.hasOwn(bank, id)) return null;
  const def = bank[id];
  const station = def && typeof def === 'object' ? def.station : null;
  const arr = station && station.position;
  if (!Array.isArray(arr) || arr.length < 3) return null;
  for (let i = 0; i < 3; i++) if (!Number.isFinite(arr[i])) return null;
  return station;
}

/**
 * The live station is the destination's own, rebuilt. currentStationPose
 * already rejects a pose that disagrees with the authored position, but two
 * systems may sit their stations at the same coordinates, so the rebuilt
 * identity is checked as well: a stale prior station can never be docked at.
 */
function destStationReady(ctx, dest) {
  if (!ctx || !ctx.world || ctx.world.currentSystem !== dest) return false;
  const station = authoredStation(ctx, dest);
  if (!station) return false;
  const pose = currentStationPose(ctx);
  if (!pose || pose.system !== dest) return false;
  const name = typeof station.name === 'string' ? station.name : '';
  return pose.name === name;
}

/**
 * Queue a dock approach behind the engaged route lease. Returns '' when the
 * wish is armed, or the refusal token to answer with. Everything that is not
 * a live multi-hop route lease answers 'autopilot' — the refusal this call
 * already gave before issue #183 — so an invalid request fails closed.
 */
export function queueApproachDock(ctx) {
  if (!ctx) return 'stale';
  const nav = navBag(ctx);
  const ap = ctx.autopilot;
  const here = ctx.world && ctx.world.currentSystem;
  const dest = destIdOf(nav);
  if (!flyingFlag(ctx)) return 'autopilot';
  if (!ap || typeof ap !== 'object' || ap.mode === 'dock') return 'autopilot';
  if (!dest || !here || dest === here) return 'autopilot';
  if (!Array.isArray(nav.path) || nav.path.length < 2) return 'autopilot';
  if (nav.path[nav.path.length - 1] !== dest) return 'autopilot';
  if (nav.status !== 'plotted') return 'autopilot';
  // The route helm owns the ship, so 'autopilot' is the expected token here;
  // every other refusal (docked, paused, held, jumping, match, drift, a bad
  // hull pose) still refuses, and the two helms the token order hides are
  // checked by hand.
  const token = dockApproachRefuseToken(ctx);
  if (token && token !== 'autopilot') return token;
  if (ctx.automine && ctx.automine.engaged === true) return 'automine';
  if (ctx.flee && ctx.flee.engaged === true) return 'flee';
  if (!authoredStation(ctx, dest)) return 'no-station';
  queueDockAt(dest);
  return '';
}

/** Extra radial turn-arc margin around 4x megagates during dock cruise (#234). */
const DOCK_GATE_PAD = 6;

/** Issue #234: true while a gate/hub ring's dock keep sphere holds the hull. */
function ringHolds(p, b) {
  return Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) <= b.r + b.y0 + DOCK_GATE_PAD + PHY.PLAYER_RADIUS + AP_KEEP_PAD;
}

/**
 * Open the handoff window. The berth is normally already rebuilt when this
 * runs (station.js consumes the same systemLoaded ahead of autopilot in the
 * system order), so the grace window is only for an arrival the destination
 * station is not up for yet — a jump fade still running, for instance.
 */
function prepareDockGateExit(ctx) {
  // Explicit and queued approaches both leave the arrival bore along its
  // axis before turning into station cruise.
  // Route path planning deliberately ignores gates (it flies their holes).
  collectBodies(ctx, _apBodies);
  const p = ctx.ship.object.position;
  for (let i = 0; ctx.autopilot.phase === 'cruise' && i < _apBodies.count; i++) {
    const b = _apBodies.items[i];
    if (b.kind !== 'gate') continue;
    const length = Math.hypot(b.x, b.y, b.z);
    const ax = length > 0 ? -b.x / length : 0;
    const ay = length > 0 ? -b.y / length : 0;
    const az = length > 0 ? -b.z / length : 1;
    const dx = p.x - b.x, dy = p.y - b.y, dz = p.z - b.z;
    const axial = dx * ax + dy * ay + dz * az;
    const radial = Math.hypot(dx - axial * ax, dy - axial * ay, dz - axial * az);
    // Include the ordinary 50u spawn and leave enough room to turn outside
    // the ring's padded keep sphere, not merely outside its tube.
    const clearance = 2 * b.r + b.y0 + PHY.PLAYER_RADIUS;
    if (radial >= b.r || Math.abs(axial) >= clearance) continue;
    const stage = dockApproachPoints(currentStationPose(ctx))?.stage;
    const stageAxial = stage && ((stage.x - b.x) * ax
      + (stage.y - b.y) * ay + (stage.z - b.z) * az);
    // A hull already outside the ring, heading farther away from its
    // plane, needs no detour or timing change. Keep the clear #183 path.
    if (Math.abs(axial) >= b.r + b.y0 + PHY.PLAYER_RADIUS
      && Number.isFinite(stageAxial) && axial * (stageAxial - axial) > 0) continue;
    const sign = axial < -PHY.PLAYER_RADIUS ? -1 : 1;
    const outbound = Number.isFinite(stageAxial) && sign * (stageAxial - axial) > 0;
    const clearPlane = 2 * (b.y0 + PHY.PLAYER_RADIUS);
    dockGateExit = {
      x: b.x + ax * sign * clearance,
      y: b.y + ay * sign * clearance,
      z: b.z + az * sign * clearance,
      plane: outbound ? { x: b.x, y: b.y, z: b.z, ax, ay, az, sign, clearPlane } : null,
    };
    // Already past the tube: align to the actual outbound course while
    // stopped. Do not add an axial detour to a clear station-bound flight.
    if (outbound && Math.abs(axial) >= clearPlane) Object.assign(dockGateExit, stage);
    dockArrivalGate = outbound ? null : b.id;
    ctx.autopilot.phase = 'stage';
    resetDockWatch(ctx, ctx.autopilot);
    break;
  }
}

/** True while a raw control lease (manual or combat) owns propulsion. */
function rawOwnerActive(ctx) {
  try {
    const control = agentControlStatus(ctx);
    return !!(control && typeof control.owner === 'string' && control.owner !== 'none');
  } catch {
    // Unreadable ownership is not a licence to take the helm.
    return true;
  }
}

function armQueuedDock(ctx, dest) {
  const now = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  armPendingDock(dest, now + DOCK_QUEUE_GRACE);
}

/**
 * One frame of the waiting handoff, run from the autopilot update while no
 * helm owns the ship.
 *
 * Only flyTick's final arrival opens this window. A queued wish NEVER arms
 * itself off the live system id: between legs the pilot may be flying by
 * hand, and a wish that armed there would steal raw propulsion from a helm
 * nobody handed it. Cancellation clears the window with the wish, so nothing
 * can revive it either.
 */
function queuedDockTick(ctx) {
  const ap = ctx.autopilot;
  if ((ap && ap.engaged === true) || flyingFlag(ctx)) return;
  runPendingDock(ctx);
}

/**
 * Success is the ordinary tryApproachDock takeover; the wish is consumed
 * either way, so it can never resurrect on a later route, even one plotted to
 * the same destination. A berth that never comes up retires the intent at the
 * deadline; the hull's arrival drift is left exactly as it is today.
 */
function runPendingDock(ctx) {
  const dest = pendingDockDest();
  if (!dest) return;
  if (!ctx.world || ctx.world.currentSystem !== dest) {
    clearQueuedDock();
    return;
  }
  // Issue #183 QA: a raw control lease owns propulsion the moment it is
  // granted. agent-api retires the wish as the lease is accepted; this is the
  // belt-and-braces reading of live ownership, so a waiting handoff can never
  // take the ship out from under an owner it was not handed by.
  if (rawOwnerActive(ctx)) {
    clearQueuedDock();
    return;
  }
  const brk = inputBreak(ctx);
  if (brk) {
    clearQueuedDock();
    sayLine(ctx, DOCK_APPROACH_LINES.input);
    return;
  }
  if (hostileFire(ctx)) {
    clearQueuedDock();
    sayLine(ctx, DOCK_APPROACH_LINES.underFire);
    return;
  }
  const ready = destStationReady(ctx, dest);
  const token = ready ? tryApproachDock(ctx) : 'no-station';
  if (!token) {
    prepareDockGateExit(ctx);
    dockGateCheckPending = false;
    clearQueuedDock();
    // The route lease was the agent's; the dock helm it asked for inherits it.
    markAgentHelm(ctx);
    sayLine(ctx, DOCK_APPROACH_LINES['queue-handoff']);
    return;
  }
  if (!DOCK_QUEUE_RETRY.includes(token)) {
    clearQueuedDock();
    sayLine(ctx, dockApproachLine(token));
    return;
  }
  const now = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  if (now >= pendingDockUntil()) {
    clearQueuedDock();
    sayLine(ctx, DOCK_APPROACH_LINES['queue-stale']);
  }
}

export function guardAutopilotSpace(e) {
  if (!e || e.code !== 'Space') return;
  e.preventDefault();
}

export function apLine(token) {
  if (!token) return '';
  if (Object.hasOwn(AP_LINES, token)) return AP_LINES[token];
  return '';
}

export function dockApproachLine(token) {
  if (!token) return '';
  if (Object.hasOwn(DOCK_APPROACH_LINES, token)) return DOCK_APPROACH_LINES[token];
  return '';
}

function aimAtGate(ctx, ap, hop, dt) {
  const obj = ctx.ship && ctx.ship.object;
  const cur = ctx.world && ctx.world.currentSystem;
  const hopKind = lookupLiveNavHopKind(hop, cur);
  const pos = resolveNavGatePos(ctx, hop);
  if (!pos) {
    disengage(ctx, 'lookupFail');
    return;
  }
  if (!obj) {
    zeroCmd(ap);
    return;
  }
  if (ctx.gate && ctx.gate.jumping) {
    zeroCmd(ap);
    return;
  }

  const p = obj.position;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)
    || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
    disengage(ctx, 'lookupFail');
    return;
  }

  _playerLive.object = obj;
  _playerLive.avoidHits = 0;
  collectBodies(ctx, _apBodies);
  appendSunBody(ctx, _apBodies);
  _fwd.set(0, 0, -1).applyQuaternion(obj.quaternion);
  const classKey = (ctx.player && ctx.player.classKey) || 'light';
  const speed = ctx.ship && Number.isFinite(ctx.ship.speed) ? ctx.ship.speed : 0;
  const bypassPt = stepMegaStationBypass(p, pos.x, pos.y, pos.z, ctx.station?.position, `gate:${hop}`, false);
  if (bypassPt) {
    _aim.set(bypassPt.x, bypassPt.y, bypassPt.z);
    applyAvoidBias(_playerLive, _aim, _aim, filterNonStationBodies(_apBodies, _bypassBodies));
    _inv.copy(obj.quaternion).invert();
    _dir.copy(_aim).sub(obj.position);
    _local.copy(_dir).applyQuaternion(_inv);
    let yawErr = Math.atan2(_local.x, -_local.z);
    if (Math.abs(yawErr) > 3.05) yawErr = Math.PI;
    const pitchErr = Math.atan2(_local.y, Math.hypot(_local.x, _local.z) || 1e-8);
    const len = _dir.length() || 1;
    const align = Math.max(0, _fwd.dot(_dir) / len);
    ap.yaw = Math.max(-1, Math.min(1, yawErr * 1.45));
    ap.pitch = Math.max(-1, Math.min(1, pitchErr * 1.45));
    ap.throttle = align > 0.65 ? 1 : Math.max(0.35, align);
    ap.idle = false;
    ap.wantTravel = false;
    ap.wantJump = false;
    ap.cycleHub = false;
    void dt;
    return;
  }
  const planned = planApPath({
    px: p.x, py: p.y, pz: p.z,
    gx: pos.x, gy: pos.y, gz: pos.z,
    hx: _fwd.x, hy: _fwd.y, hz: _fwd.z,
    bodies: _apBodies,
    shipR: PHY.PLAYER_RADIUS,
    classKey,
    speed,
    zone: JUMP.zone,
    sideHint: hop === pathHop ? pathSign : 0,
  });
  if (!planned.ok || !Number.isFinite(planned.ax) || !Number.isFinite(planned.ay) || !Number.isFinite(planned.az)) {
    disengage(ctx, 'missingPath');
    return;
  }
  if (planned.hold === 'detour' || planned.hold === 'widen') {
    pathHop = hop;
    if (planned.sign) pathSign = planned.sign;
  } else {
    pathSign = 0;
    pathHop = hop;
  }
  _aim.set(planned.ax, planned.ay, planned.az);
  // Fly-through gate entry funnel: when approaching a gate obliquely near the
  // ring plane, stage briefly onto the bore centerline so autopilot flies
  // cleanly through the open aperture instead of clipping the torus ring.
  let funneling = false;
  if (planned.hold === 'none' && planned.distGate < 260) {
    let ux = -pos.x;
    let uy = -pos.y;
    let uz = -pos.z;
    const uLen = Math.hypot(ux, uy, uz);
    if (uLen <= 1e-8) {
      ux = 0;
      uy = 0;
      uz = 1;
    } else {
      ux /= uLen;
      uy /= uLen;
      uz /= uLen;
    }
    const qx = p.x - pos.x;
    const qy = p.y - pos.y;
    const qz = p.z - pos.z;
    const axial = qx * ux + qy * uy + qz * uz;
    const radial = Math.hypot(qx - ux * axial, qy - uy * axial, qz - uz * axial);
    if (radial > GATE_BORE_TRIGGER_RADIUS * 0.72 && Math.abs(axial) < radial * 0.55) {
      const side = axial >= 0 ? 1 : -1;
      _aim.set(pos.x + ux * side * 155, pos.y + uy * side * 155, pos.z + uz * side * 155);
      funneling = true;
    }
  }
  applyAvoidBias(_playerLive, _aim, _aim, _apBodies);
  if (planned.hold === 'detour') {
    const n = _apBodies.count;
    for (let i = 0; i < n; i++) {
      const body = _apBodies.items[i];
      const keep = keepRadius(body, PHY.PLAYER_RADIUS);
      if (!(keep > 0)) continue;
      const hit = sphereChordHit(
        p.x, p.y, p.z, _aim.x, _aim.y, _aim.z,
        body.x, body.y, body.z, keep,
      );
      if (hit.hit && !hit.inside) {
        _aim.set(planned.ax, planned.ay, planned.az);
        break;
      }
    }
  }

  const distGate = planned.distGate;

  _inv.copy(obj.quaternion).invert();
  _dir.copy(_aim).sub(obj.position);
  _local.copy(_dir).applyQuaternion(_inv);
  let yawErr = Math.atan2(_local.x, -_local.z);
  if (Math.abs(yawErr) > 3.05) yawErr = pathSign === -1 ? -Math.PI : Math.PI;
  const pitchErr = Math.atan2(_local.y, Math.hypot(_local.x, _local.z) || 1e-8);
  const yaw = Math.max(-1, Math.min(1, yawErr * 1.35));
  const pitch = Math.max(-1, Math.min(1, pitchErr * 1.35));
  const len = _dir.length() || 1;
  const align = Math.max(0, _fwd.dot(_dir) / len);
  let throttle = throttleForPath(
    planned.hold, planned.intercept, align, distGate, planned.turnR,
  );
  if (!funneling && ctx.gate && ctx.gate.inZone && (ctx.gate.nearTo === hop || ctx.gate.nearHub)) {
    throttle = Math.min(throttle, 0.55);
  }
  ap.yaw = yaw;
  ap.pitch = pitch;
  ap.throttle = Math.max(0, Math.min(1, throttle));
  // X4 sector autopilot: engage Travel Drive on long clear inter-POI legs (> 2,400 u)
  // and disengage cleanly with braking headroom before approaching the gate bore.
  ap.wantTravel = planned.hold === 'none'
    && !funneling
    && distGate > 2400
    && align > 0.94
    && ap.throttle > 0.5;

  const inZone = !!(ctx.gate && ctx.gate.inZone);
  const inBore = !!(ctx.gate && ctx.gate.inBore) || pointInGateBore(p.x, p.y, p.z, pos.x, pos.y, pos.z);
  const nearTo = ctx.gate ? ctx.gate.nearTo : null;
  const docked = !!(ctx.flags && ctx.flags.docked);
  ap.wantJump = !!(inZone && inBore && !docked && nearTo === hop);

  if (inZone && ctx.gate.nearHub && nearTo !== hop) {
    if (hopKind !== 'hub') {
      ap.cycleHub = false;
    } else if (!nearTo) {
      ap.cycleHub = false;
    } else {
      const sys = ctx.systems && ctx.world && ctx.systems[ctx.world.currentSystem];
      const routes = sys && sys.hub && sys.hub.routes;
      let listed = false;
      if (Array.isArray(routes)) {
        for (let i = 0; i < routes.length; i++) {
          if (routes[i] === hop) { listed = true; break; }
        }
      }
      if (!listed) {
        disengage(ctx, 'missingHub');
        return;
      }
      if (hop !== hubHop) {
        hubHop = hop;
        hubWrap = 0;
      }
      const cap = ctx.gate.nearRouteCount || 0;
      if (hubWrap > cap) {
        disengage(ctx, 'hubWrap');
        return;
      }
      ap.cycleHub = true;
      hubWrap += 1;
    }
  } else {
    ap.cycleHub = false;
    if (!inZone || !ctx.gate.nearHub) {
      hubWrap = 0;
      hubHop = '';
    }
  }
  void dt;
}

function copyDockBodies(skipStation, skipShips = false) {
  let n = 0;
  const count = _apBodies.count || 0;
  for (let i = 0; i < count; i++) {
    const body = _apBodies.items[i];
    if (!body || (skipStation && body.kind === 'station') || (skipShips && body.kind === 'ship')) continue;
    _dockBodies.items[n] = body;
    n += 1;
  }
  _dockBodies.count = n;
  return _dockBodies;
}

function bodyBlocksStageChord(p, stage, kind) {
  const count = _apBodies.count || 0;
  for (let i = 0; i < count; i++) {
    const body = _apBodies.items[i];
    if (!body || (kind && body.kind !== kind)) continue;
    const keep = keepRadius(body, PHY.PLAYER_RADIUS);
    if (!(keep > 0)) continue;
    const hit = sphereChordHit(
      p.x, p.y, p.z, stage.x, stage.y, stage.z,
      body.x, body.y, body.z, keep,
    );
    // Already inside the conservative station keep ring: a straight
    // outward chord is safe. Latching its tangent makes idle-turn aim
    // oscillate against local station avoidance instead of leaving the pad.
    if (body.kind === 'station' && hit.inside
      && (p.x - body.x) * (stage.x - p.x)
        + (p.y - body.y) * (stage.y - p.y)
        + (p.z - body.z) * (stage.z - p.z) >= 0) continue;
    if (hit.hit) return true;
  }
  return false;
}

function stageChordClear(p, aim, bodies) {
  if (!Number.isFinite(aim.ax) || !Number.isFinite(aim.ay) || !Number.isFinite(aim.az)) return false;
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    const keep = keepRadius(body, PHY.PLAYER_RADIUS);
    if (!(keep > 0)) continue;
    const hit = sphereChordHit(p.x, p.y, p.z, aim.ax, aim.ay, aim.az,
      body.x, body.y, body.z, keep);
    const outward = (p.x - body.x) * (aim.ax - p.x)
      + (p.y - body.y) * (aim.ay - p.y) + (p.z - body.z) * (aim.az - p.z) >= 0;
    if (hit.hit && (!hit.inside || !outward)) return false;
  }
  return true;
}

function stageDetourLength(p, plan, stage) {
  return Math.hypot(plan.ax - p.x, plan.ay - p.y, plan.az - p.z)
    + Math.hypot(stage.x - plan.ax, stage.y - plan.ay, stage.z - plan.az);
}

function stageNoseHitsStation(p, fwd) {
  const count = _apBodies.count || 0;
  for (let i = 0; i < count; i++) {
    const body = _apBodies.items[i];
    if (!body || body.kind !== 'station') continue;
    const hard = body.r + PHY.PLAYER_RADIUS;
    const range = Math.hypot(p.x - body.x, p.y - body.y, p.z - body.z);
    if (!(hard > 0) || !Number.isFinite(range) || range <= hard) continue;
    const hit = sphereChordHit(p.x, p.y, p.z,
      p.x + fwd.x * range, p.y + fwd.y * range, p.z + fwd.z * range,
      body.x, body.y, body.z, hard);
    if (hit.hit) return true;
  }
  return false;
}

function aimDockShip(obj, ap, target, classKey) {
  if (!obj || !finitePose(obj.position) || !obj.quaternion || !finitePose(target)) return null;
  const q = obj.quaternion;
  if (!Number.isFinite(q.x) || !Number.isFinite(q.y)
    || !Number.isFinite(q.z) || !Number.isFinite(q.w)) return null;
  _fwd.set(0, 0, -1).applyQuaternion(q);
  _dir.copy(target).sub(obj.position);
  const len = _dir.length();
  if (!Number.isFinite(len) || len <= 1e-8) {
    ap.yaw = 0;
    ap.pitch = 0;
    return { align: 1, yawAbs: 0 };
  }
  _inv.copy(q).invert();
  _local.copy(_dir).applyQuaternion(_inv);
  const yawErr = Math.atan2(_local.x, -_local.z);
  const pitchErr = Math.atan2(_local.y, Math.hypot(_local.x, _local.z) || 1e-8);
  if (!Number.isFinite(yawErr) || !Number.isFinite(pitchErr)) return null;
  // Use full available RCS cleanly across every hull class instead of
  // spending seconds in slow exponential tail decay; physical turn caps still win.
  const gain = (classKey === 'freighter' || classKey === 'frigate') ? 8.0 : 6.0;
  ap.yaw = Math.max(-1, Math.min(1, yawErr * gain));
  ap.pitch = Math.max(-1, Math.min(1, pitchErr * gain));
  return {
    align: Math.max(0, Math.min(1, _fwd.dot(_dir) / len)),
    yawAbs: Math.abs(yawErr),
  };
}

function resetDockWatch(ctx, ap) {
  dockPhase = ap.phase;
  dockBestRange = Infinity;
  dockBestHeading = Infinity;
  dockProgressAt = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  dockWatchAt = dockProgressAt;
  dockTrafficWaitUsed = 0;
  resetDockTurn();
}

function resetDockTurn() {
  dockTurnRefSet = false;
  dockTurnRefX = 0;
  dockTurnRefY = 0;
  dockTurnRefZ = 0;
  dockTurnBest = Infinity;
  dockTurnCreditUsed = 0;
}

// Issue #234. A cruise hull that yields to traffic is held stationary by the
// align<0.97 turn hold, so it can earn neither range nor (after the aim moved)
// heading credit, and the cruise watchdog call has no traffic/arc credit at
// all. It is then cancelled 'blocked' while it is demonstrably turning back
// onto a clear line.
//
// This credits that turn, and ONLY that turn:
//
//  - Convergence is measured against dockTurnRef, a world direction frozen
//    when the heading target last moved materially. A rotating or jumping aim
//    changes the reference, never the measured error, so target motion alone
//    can never buy time.
//  - Adopting a new reference returns 0. A rebase buys exactly zero seconds
//    and never resets dockProgressAt or dockReplans.
//  - Every credited second is drawn from ONE watchdog window, refilled only by
//    a >=1u all-time-best range gain. Replans and aim oscillation cannot rearm
//    it, so a hull that never actually closes range is finitely bounded.
function dockTurnCredit(p, aim, fwd, elapsed) {
  if (!finitePose(p) || !finitePose(aim) || !finitePose(fwd)) return 0;
  let dx = aim.x - p.x, dy = aim.y - p.y, dz = aim.z - p.z;
  const span = Math.hypot(dx, dy, dz);
  if (!(span > 0) || !Number.isFinite(span)) return 0;
  dx /= span; dy /= span; dz /= span;
  const rebased = !dockTurnRefSet
    || dockTurnRefX * dx + dockTurnRefY * dy + dockTurnRefZ * dz < DOCK_TURN_REF_DOT;
  if (rebased) {
    dockTurnRefX = dx; dockTurnRefY = dy; dockTurnRefZ = dz;
    dockTurnRefSet = true;
  }
  const heading = Math.hypot(fwd.x, fwd.y, fwd.z);
  if (!(heading > 0) || !Number.isFinite(heading)) return 0;
  const dot = Math.max(-1, Math.min(1,
    (fwd.x * dockTurnRefX + fwd.y * dockTurnRefY + fwd.z * dockTurnRefZ) / heading));
  const error = Math.acos(dot);
  if (!Number.isFinite(error)) return 0;
  // Adoption is the yardstick moving, not the hull turning: no credit.
  if (rebased) { dockTurnBest = error; return 0; }
  // Credit the time spent genuinely converging, not a fixed step, so a real
  // recovery turn is covered for as long as it actually takes. DOCK_TURN_NOISE
  // is a float-jitter floor, far below any real turn rate: a motionless hull
  // recomputes the same error and earns nothing.
  if (!(error <= dockTurnBest - DOCK_TURN_NOISE)) return 0;
  dockTurnBest = error;
  if (!Number.isFinite(elapsed) || elapsed <= 0) return 0;
  const credit = Math.min(elapsed, Math.max(0, DOCK_BLOCK_SECONDS - dockTurnCreditUsed));
  dockTurnCreditUsed += credit;
  return credit;
}

// A committed station tangent can increase literal stage range while its
// direct chord clears the keep sphere. Credit only new geometric clearance,
// using a fixed station/goal for the engagement. The entire [0, keep] interval
// buys at most one watchdog window; loops and new tangent choices cannot refill it.
function dockStationArcCredit(p, goal) {
  if (!dockDetourValid || dockRecovering) return 0;
  let body = null;
  for (let i = 0; i < _apBodies.count; i++) {
    if (_apBodies.items[i].kind === 'station') { body = _apBodies.items[i]; break; }
  }
  if (!body) return 0;
  const keep = keepRadius(body, PHY.PLAYER_RADIUS);
  const geometry = [body.x, body.y, body.z, keep, goal.x, goal.y, goal.z];
  if (!(keep > 0) || !geometry.every(Number.isFinite)) return 0;
  if (dockStationArc && geometry.some((n, i) => n !== dockStationArc.geometry[i])) return 0;
  const dx = goal.x - p.x, dy = goal.y - p.y, dz = goal.z - p.z;
  const lengthSq = dx * dx + dy * dy + dz * dz;
  if (!(lengthSq > 0) || !Number.isFinite(lengthSq)) return 0;
  const along = Math.max(0, Math.min(1,
    ((body.x - p.x) * dx + (body.y - p.y) * dy + (body.z - p.z) * dz) / lengthSq));
  const clearance = Math.min(keep, Math.hypot(p.x + along * dx - body.x,
    p.y + along * dy - body.y, p.z + along * dz - body.z));
  if (!Number.isFinite(clearance)) return 0;
  if (!dockStationArc) { dockStationArc = { geometry, best: clearance }; return 0; }
  if (clearance < dockStationArc.best + 1) return 0;
  const gain = clearance - dockStationArc.best;
  dockStationArc.best = clearance;
  const hit = sphereChordHit(p.x, p.y, p.z, dockDetourX, dockDetourY, dockDetourZ,
    body.x, body.y, body.z, keep);
  const outward = (p.x - body.x) * (dockDetourX - p.x)
    + (p.y - body.y) * (dockDetourY - p.y) + (p.z - body.z) * (dockDetourZ - p.z) >= 0;
  if (hit.hit && (!hit.inside || !outward)) return 0;
  return DOCK_BLOCK_SECONDS * gain / keep;
}

function dockMakingProgress(ctx, ap, range, yawAbs, trafficYield = false, arcCredit = 0, turn = null) {
  const now = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  if (dockPhase !== ap.phase) resetDockWatch(ctx, ap);
  const elapsed = Math.max(0, Math.min(0.25, now - dockWatchAt));
  dockWatchAt = now;
  let improved = false;
  if (Number.isFinite(range) && range <= dockBestRange - 1) {
    dockBestRange = range;
    dockTrafficWaitUsed = 0;
    // Real all-time-best range progress is the ONLY thing that refills the
    // cruise turn budget. It is cleared here, before this frame's turn credit
    // is measured, so a rebase can never survive or steal a range reset.
    dockTurnCreditUsed = 0;
    improved = true;
  }
  if (Number.isFinite(yawAbs) && yawAbs <= dockBestHeading - DOCK_HEADING_EPSILON) {
    dockBestHeading = yawAbs;
    improved = true;
  }
  // Cruise only. Passing elapsed 0 on an improved frame keeps the frozen
  // reference current without debiting the budget for time already credited.
  const turnCredit = turn && ap.phase === 'cruise'
    ? dockTurnCredit(turn.p, turn.aim, turn.fwd, improved ? 0 : elapsed) : 0;
  if (improved) dockProgressAt = now;
  else if (ap.phase === 'stage' && Number.isFinite(arcCredit) && arcCredit > 0) {
    dockProgressAt += Math.min(arcCredit, Math.max(0, now - dockProgressAt));
  } else if (turnCredit > 0) {
    dockProgressAt += Math.min(turnCredit, Math.max(0, now - dockProgressAt));
  }
  // Give verified moving traffic at most one watchdog window of waiting
  // credit per episode without distance progress. New blockers or changing
  // headings cannot refill it; a continuously blocked path still times out.
  const yieldHeld = ap.idle || (ctx.ship && Number.isFinite(ctx.ship.speed) && ctx.ship.speed < 1);
  if (trafficYield && yieldHeld && ap.phase === 'stage' && !improved) {
    const credit = Math.min(elapsed, Math.max(0, DOCK_BLOCK_SECONDS - dockTrafficWaitUsed));
    dockTrafficWaitUsed += credit;
    dockProgressAt += credit;
  }
  if (now - dockProgressAt >= DOCK_BLOCK_SECONDS / 2
    && now - dockProgressAt < DOCK_BLOCK_SECONDS
    && (ap.phase === 'cruise' || ap.phase === 'stage') && dockReplans < 1) {
    // One fresh plan under this same helm: discard a stale tangent/side picked
    // while arrival traffic occupied the lane. Preserve the original failure
    // deadline and traffic credit: a replan is not evidence of progress.
    dockReplans++;
    dockDetourValid = false;
    pathSign = 0;
    zeroCmd(ap);
    ap.idle = true;
    return false;
  }
  if (now - dockProgressAt < DOCK_BLOCK_SECONDS) return true;
  disengage(ctx, 'blocked');
  return false;
}

function dockPoseStillValid(ctx, ap) {
  if (scanEvents(ctx, 'systemLoaded')) {
    disengage(ctx, 'lost-station');
    return null;
  }
  const current = ctx.world && ctx.world.currentSystem;
  if (!current || current !== dockStartSystem || current !== ap.startSystem) {
    disengage(ctx, 'lost-station');
    return null;
  }
  const station = currentStationPose(ctx);
  if (!station) {
    disengage(ctx, 'stale');
    return null;
  }
  if (dockStationName && station.name !== dockStationName) {
    disengage(ctx, 'lost-station');
    return null;
  }
  const obj = ctx.ship && ctx.ship.object;
  if (!obj || !finitePose(obj.position)) {
    disengage(ctx, 'stale');
    return null;
  }
  return { station, obj };
}

function dockTick(ctx) {
  const ap = bindChannel(ctx);
  if (!ap.engaged || ap.mode !== 'dock') return;

  if (ctx.flags && ctx.flags.docked === true) {
    disengage(ctx, 'docked');
    return;
  }
  if (dockImpact(ctx)) {
    disengage(ctx, 'impact');
    return;
  }
  const brk = inputBreak(ctx);
  if (brk) {
    disengage(ctx, brk);
    return;
  }
  if ((ctx.flags && ctx.flags.paused) || berthHeld(ctx)) {
    const now = ctx.world?.time ?? 0;
    dockProgressAt += Math.max(0, now - dockWatchAt);
    dockWatchAt = now;
    zeroCmd(ap);
    ap.idle = true;
    return;
  }
  if (ctx.gate && ctx.gate.jumping === true) {
    disengage(ctx, 'jumping');
    return;
  }
  if (ctx.player && ctx.player.destroyed === true) {
    disengage(ctx, 'dead');
    return;
  }
  if (hostileFire(ctx)) {
    disengage(ctx, 'underFire');
    return;
  }

  const live = dockPoseStillValid(ctx, ap);
  if (!live) return;
  const points = dockApproachPoints(live.station);
  const range = dockDistance(live.obj.position, live.station);
  if (!points || range === null) {
    disengage(ctx, 'stale');
    return;
  }
  const speed = ctx.ship && Number.isFinite(ctx.ship.speed) ? Math.max(0, ctx.ship.speed) : null;
  const acceleration = ctx.config && ctx.config.ship && ctx.config.ship.acceleration;
  if (speed === null || !Number.isFinite(acceleration) || acceleration <= 0) {
    disengage(ctx, 'stale');
    return;
  }
  ap.range = range;
  ap.progress = dockApproachProgress(dockStartRange, range, ap.progress);

  if (ap.phase === 'docking') {
    zeroCmd(ap);
    ap.idle = true;
    const now = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
    if (now - dockPulseAt >= DOCK_PULSE_TIMEOUT) disengage(ctx, 'dock-refused');
    return;
  }

  // Gate preparation rebuilds _apBodies; finish it before appending the sun
  // so the first freighter tick plans against the complete obstacle bag.
  if (dockGateCheckPending) {
    prepareDockGateExit(ctx);
    dockGateCheckPending = false;
  }

  _playerLive.object = live.obj;
  _playerLive.avoidHits = 0;
  collectBodies(ctx, _apBodies);
  appendSunBody(ctx, _apBodies);
  _fwd.set(0, 0, -1).applyQuaternion(live.obj.quaternion);
  const p = live.obj.position;
  const classKey = (ctx.player && ctx.player.classKey) || 'light';

  if (dockGateExit) {
    const distance = dockDistance(p, dockGateExit);
    const steer = aimDockShip(live.obj, ap, dockGateExit, classKey);
    if (!steer) { disengage(ctx, 'stale'); return; }
    const plane = dockGateExit.plane;
    const clearOutbound = plane && steer.align >= 0.9999 && plane.sign
      * ((p.x - plane.x) * plane.ax + (p.y - plane.y) * plane.ay + (p.z - plane.z) * plane.az) >= plane.clearPlane;
    if (distance > PHY.PLAYER_RADIUS && !clearOutbound) {
      // Rotate while stopped, then creep inward through the open bore. In particular,
      // never let the ordinary cruise escape-hold advance a turning hull.
      ap.throttle = 0;
      const traffic = collectDockCruiseBodies(_apBodies, ctx.ships, speed,
        acceleration, _cruiseBodies, ctx.asteroids?.list, ctx.world?.time, true);
      ap.idle = steer.align < 0.9999 || !traffic
        || dockCruiseShouldBrake(p, ctx.ship.velocity, acceleration, traffic);
      if (!dockMakingProgress(ctx, ap, distance, steer.yawAbs)) return;
      return;
    }
    dockGateExit = null;
    ap.phase = dockDistance(p, points.stage) > DOCK_CRUISE_START_RANGE ? 'cruise' : 'stage';
    resetDockWatch(ctx, ap);
  }

  // Once outside the bore, a station behind/beside the arrival gate must
  // route around its outer rim instead of turning cruise back through it.
  // This private bag is rebuilt each tick; other gate/route policies keep
  // treating the opening as traversable. Issue #234: every other ring is
  // solid here too. No berth needs a bore, and hub junctions sit near the
  // Redmarch and Hollow Reach approaches, where stage and cruise clipped their
  // tubes. A ring whose keep sphere already holds the hull stays open, because
  // a keep-out around the hull pins the planner. Issue #255: only a ring that
  // held the hull when the leg began, and only until the hull leaves it. A
  // hull that turns into a solid ring's pad on a detour keeps it solid, or
  // the next plan aims straight through the tube.
  const captureOpen = dockOpenRings === null;
  if (captureOpen) dockOpenRings = new Set();
  for (let i = 0; i < _apBodies.count; i++) {
    const b = _apBodies.items[i];
    if (b.kind !== 'gate') continue;
    if (b.id !== dockArrivalGate) {
      if (captureOpen && ringHolds(p, b)) dockOpenRings.add(b.id);
      if (dockOpenRings.has(b.id)) {
        if (ringHolds(p, b)) continue;
        dockOpenRings.delete(b.id);
      }
    }
    b.kind = 'dock-gate';
    b.r += b.y0 + DOCK_GATE_PAD;
  }

  if (ap.phase === 'stage' || ap.phase === 'cruise') {
    const dockBypass = stepMegaStationBypass(
      p, points.stage.x, points.stage.y, points.stage.z, live.station, `dock:${dockStartSystem}`, false,
    );
    if (dockBypass) {
      _aim.set(dockBypass.x, dockBypass.y, dockBypass.z);
      applyAvoidBias(_playerLive, _aim, _aim, filterNonStationBodies(_apBodies, _bypassBodies));
      const bSteer = aimDockShip(live.obj, ap, _aim, classKey);
      if (!bSteer) { disengage(ctx, 'stale'); return; }
      const bDist = dockDistance(p, dockBypass) ?? 0;
      const stageDist = dockDistance(p, points.stage) ?? bDist;
      const bypassTravelDrop = Math.max(3200, (speed * speed) / 480 + 900);
      ap.idle = bSteer.align < 0.2;
      ap.throttle = ap.idle ? 0 : (bSteer.align > 0.65 ? 1 : Math.max(0.35, bSteer.align));
      ap.wantTravel = !ap.idle
        && bDist > bypassTravelDrop
        && stageDist > bypassTravelDrop
        && bSteer.align > 0.94
        && ap.throttle > 0.5;
      const curBypassDist = bDist + stageDist;
      if (Number.isFinite(curBypassDist) && curBypassDist <= dockBypassBestDist - 1) {
        dockBypassBestDist = curBypassDist;
      }
      const trackedBypassDist = Number.isFinite(dockBypassBestDist) ? dockBypassBestDist : curBypassDist;
      if (!dockMakingProgress(ctx, ap, trackedBypassDist, bSteer.yawAbs)) return;
      return;
    }
    const stageTransit = ap.phase === 'stage';
    const stageSpeed = classKey === 'freighter' ? 24 : ctx.config.ship.creep;
    const plannedSpeed = stageTransit ? stageSpeed : ctx.config.ship.maxSpeed;
    const planningBodies = collectDockCruiseBodies(_apBodies, ctx.ships,
      Math.max(speed, Number.isFinite(plannedSpeed) ? plannedSpeed : speed),
      acceleration, _cruiseBodies, ctx.asteroids?.list, ctx.world?.time, stageTransit);
    if (!planningBodies) { disengage(ctx, 'stale'); return; }
    const cruisePlanBodies = collectDockTransitPlanBodies(
      p, points.stage, speed,
      Number.isFinite(plannedSpeed) && plannedSpeed > 0 ? plannedSpeed : Math.max(speed, 30),
      acceleration, planningBodies, _cruisePlanBodies, stageTransit, _fwd,
    );
    if (!cruisePlanBodies) { disengage(ctx, 'stale'); return; }
    const stagePlan = {
      px: p.x, py: p.y, pz: p.z,
      gx: points.stage.x, gy: points.stage.y, gz: points.stage.z,
      hx: _fwd.x, hy: _fwd.y, hz: _fwd.z,
      // Preserve the station/sun tangent; moving traffic is planned against
      // compact TCA intercept spheres instead of inflated isotropic balls.
      bodies: stageTransit ? _apBodies : cruisePlanBodies,
      shipR: PHY.PLAYER_RADIUS,
      classKey,
      speed,
      zone: DOCK_STAGE_ARRIVE,
      sideHint: pathSign,
    };
    let planned = planApPath(stagePlan);
    if (!planned.ok || !Number.isFinite(planned.ax)
      || !Number.isFinite(planned.ay) || !Number.isFinite(planned.az)) {
      disengage(ctx, 'blocked');
      return;
    }
    pathSign = planned.sign || pathSign;
    const stationBlocked = bodyBlocksStageChord(p, points.stage, 'station');
    if (planned.hold === 'detour' && stationBlocked && !dockDetourValid && ap.phase !== 'cruise') {
      // Issue #261: the side hint only carries the cruise side, so a hull
      // stopped by a traffic hold can latch the far way round. At creep it
      // can turn either way: latch the shorter clear side to the stage point.
      // A faster hull keeps its side, because its momentum already commits it.
      const other = speed <= ctx.config.ship.creep
        ? planApPath({ ...stagePlan, sideHint: -(planned.sign || 1) }) : null;
      if (other && other.ok && other.hold === 'detour' && other.sign !== planned.sign
        && stageChordClear(p, other, stagePlan.bodies)
        && stageDetourLength(p, other, points.stage) < stageDetourLength(p, planned, points.stage)) {
        planned = other;
        pathSign = other.sign || pathSign;
      }
      dockDetourValid = true;
      dockDetourX = planned.ax;
      dockDetourY = planned.ay;
      dockDetourZ = planned.az;
    }
    if (!stationBlocked) dockDetourValid = false;
    const routeDetour = planned.hold === 'detour'
      && (ap.phase === 'cruise' || bodyBlocksStageChord(p, points.stage));
    let detouring = dockDetourValid || routeDetour;
    if (dockRecovering) {
      detouring = false;
      _aim.copy(points.stage);
    } else if (dockDetourValid) {
      _aim.set(dockDetourX, dockDetourY, dockDetourZ);
    } else if (detouring) {
      _aim.set(planned.ax, planned.ay, planned.az);
    } else {
      // Ignore route-AP widen. From Freehold spawn the widen waypoint sits
      // toward the pad, so a still-turning hull dives into the cylinder.
      _aim.copy(points.stage);
    }
    // A far-side detour keeps station lookahead and stays at creep so hull
    // inertia cannot cut the tangent. Skip ship bodies here because cruise
    // and stage traffic planners already own ship detours without nose feedback.
    const stageBodies = copyDockBodies(!detouring, true);
    applyAvoidBias(_playerLive, _aim, _aim, stageBodies);
    // Avoidance is a local bias, not permission to cut the planner's safe
    // tangent through the sun (issue #172) or another blocking body.
    if (routeDetour) {
      for (let i = 0; i < cruisePlanBodies.count; i++) {
        const body = cruisePlanBodies.items[i];
        const keep = keepRadius(body, PHY.PLAYER_RADIUS);
        if (!(keep > 0)) continue;
        const hit = sphereChordHit(p.x, p.y, p.z, _aim.x, _aim.y, _aim.z,
          body.x, body.y, body.z, keep);
        if (hit.hit && !hit.inside) {
          if (dockDetourValid) _aim.set(dockDetourX, dockDetourY, dockDetourZ);
          else _aim.set(planned.ax, planned.ay, planned.az);
          break;
        }
      }
    }
    let cruiseExitBlocked = false;
    if (!stageTransit) {
      const exit = dockCruiseExitAim(p, _aim, planningBodies, _cruiseExitAim);
      if (exit === 'clear') _aim.set(_cruiseExitAim.x, _cruiseExitAim.y, _cruiseExitAim.z);
      else if (exit === 'blocked') cruiseExitBlocked = true;
      else {
        const tExit = dockTrafficExitAim(p, _aim, cruisePlanBodies, _trafficExitAim);
        if (tExit === 'clear') _aim.set(_trafficExitAim.x, _trafficExitAim.y, _trafficExitAim.z);
        else if (tExit === 'blocked') cruiseExitBlocked = true;
      }
      // Issue #339: a crowd traffic sidestep can leave the hull just inside
      // the sun's heat keep. The shared planner then hands back its inward
      // inside-tangent waypoint, so cruise rings the keep until the blocked
      // watch fires. Turn that course outward before the throttle decision;
      // the static-keep correction vetoes every other keep sphere itself.
      const keepExit = dockCruiseKeepExitAim(p, _aim, planningBodies, _cruiseKeepExitAim);
      if (keepExit === 'clear') {
        _aim.set(_cruiseKeepExitAim.x, _cruiseKeepExitAim.y, _cruiseKeepExitAim.z);
        cruiseExitBlocked = false;
      } else if (keepExit === 'blocked') cruiseExitBlocked = true;
    }
    let trafficDetour = false;
    let trafficBlocked = false;
    let trafficYield = false;
    if (stageTransit) {
      let count = 0;
      for (let i = 0; i < cruisePlanBodies.count; i++) {
        const body = cruisePlanBodies.items[i];
        if (body.kind === 'cruise-obstacle') _stageTrafficBodies.items[count++] = body;
      }
      _stageTrafficBodies.count = count;
      const detour = pickStageTrafficDetour(
        p, _aim, _fwd, _stageTrafficBodies, _apBodies,
        classKey, speed, pathSign, _stageTrafficAim,
      );
      if (detour.status === 'detour' || detour.status === 'blocked') {
        trafficYield = dockTrafficClears(p, _aim, planningBodies, DOCK_BLOCK_SECONDS);
      }
      if (detour.status === 'detour') {
        _aim.set(_stageTrafficAim.x, _stageTrafficAim.y, _stageTrafficAim.z);
        if (detour.sign && !stationBlocked) pathSign = detour.sign;
        trafficDetour = true;
      } else if (detour.status === 'blocked') {
        trafficBlocked = true;
      }
      if (!trafficBlocked) {
        const shipExit = dockTrafficExitAim(p, _aim, cruisePlanBodies, _trafficExitAim);
        if (shipExit === 'clear') {
          _aim.set(_trafficExitAim.x, _trafficExitAim.y, _trafficExitAim.z);
          trafficDetour = true;
        } else if (shipExit === 'blocked') {
          trafficYield = dockTrafficClears(p, _aim, planningBodies, DOCK_BLOCK_SECONDS);
          trafficBlocked = true;
        }
      }
      if (!trafficBlocked) {
        const exit = dockCruiseKeepExitAim(p, _aim, planningBodies, _cruiseKeepExitAim, true);
        if (exit === 'clear') {
          _aim.set(_cruiseKeepExitAim.x, _cruiseKeepExitAim.y, _cruiseKeepExitAim.z);
          trafficDetour = true;
        } else if (exit === 'blocked') {
          trafficBlocked = true;
        }
      }
    }
    const stageDistance = dockDistance(p, points.stage);
    if (stageDistance === null) {
      disengage(ctx, 'stale');
      return;
    }
    if (stageDistance <= DOCK_STAGE_ARRIVE && speed <= DOCK_STAGE_SPEED) {
      ap.phase = 'corridor';
      resetDockWatch(ctx, ap);
      zeroCmd(ap);
      ap.idle = true;
      return;
    }
    let steer = aimDockShip(live.obj, ap, _aim, classKey);
    if (!steer) {
      disengage(ctx, 'stale');
      return;
    }
    const trafficBrake = dockCruiseShouldBrake(p, ctx.ship.velocity, acceleration, planningBodies);
    const braking = trafficBlocked || cruiseExitBlocked || (stageTransit && trafficBrake)
      || dockShouldBrake(stageDistance, speed, acceleration, DOCK_STAGE_BRAKE_BUFFER);
    // Cruise is the far leg of the same dock helm. Brake early enough for
    // the existing slow stage and keep nearby station tangents at safe creep.
    const cruise = ap.phase === 'cruise' && stageDistance > DOCK_CRUISE_RANGE
      && (!stationBlocked || range > DOCK_CRUISE_START_RANGE) && !dockRecovering;
    const phase = cruise ? 'cruise' : 'stage';
    if (ap.phase !== phase) { ap.phase = phase; resetDockWatch(ctx, ap); }
    if (cruise) {
      let cruiseEvading = false;
      const damp = Number.isFinite(ctx.config.ship.damping) ? ctx.config.ship.damping : 0;
      const creepEff = ctx.config.ship.creep * (ctx.bio?.speedFactor ?? 1);
      if (trafficBrake && !braking
        && dockCruiseEvadeAim(p, ctx.ship.velocity, acceleration, damp, creepEff, planningBodies, _cruiseEvadeAim)) {
        _aim.set(_cruiseEvadeAim.x, _cruiseEvadeAim.y, _cruiseEvadeAim.z);
        const evadeSteer = aimDockShip(live.obj, ap, _aim, classKey);
        if (evadeSteer) {
          steer = evadeSteer;
          if (steer.align >= 0.25
            && dockCruiseEvadeSafe(p, ctx.ship.velocity, _fwd, creepEff, acceleration, damp, planningBodies)) {
            cruiseEvading = true;
          }
        }
      }
      const cruiseCanTurnMoving = steer.align >= DOCK_ALIGN_IN && !braking && !trafficBrake
        && dockForwardClear(p, _fwd, speed, ctx.config.ship.creep, acceleration, cruisePlanBodies);
      ap.idle = braking || (trafficBrake && !cruiseEvading) || (steer.align < 0.97 && !cruiseCanTurnMoving && !cruiseEvading);
      const escapeHold = ap.idle && !ctx.input.fullStop && dockHoldCanAdvance(p, ctx.ship.velocity, _fwd,
        acceleration, ctx.config.ship.creep * (ctx.bio?.speedFactor ?? 1), ctx.config.ship.damping, planningBodies);
      if (escapeHold) { ap.idle = false; ap.yaw = 0; ap.pitch = 0; }
      if (ap.idle || escapeHold || cruiseEvading) {
        ap.throttle = 0;
      } else {
        const baseThrottle = throttleForPath(
          planned.hold, planned.intercept, steer.align, stageDistance, planned.turnR,
        );
        if (steer.align < 0.93) ap.throttle = 0;
        else if (steer.align < 0.97) ap.throttle = baseThrottle * ((steer.align - 0.93) / 0.04);
        else ap.throttle = baseThrottle;
      }
      const cruiseRemaining = stationBlocked
        ? range - DOCK_CRUISE_START_RANGE : stageDistance - DOCK_CRUISE_RANGE;
      if (dockShouldBrake(cruiseRemaining, speed, acceleration,
        DOCK_STAGE_BRAKE_BUFFER)) ap.throttle = 0;
      const travelDropDist = Math.max(3200, (speed * speed) / 480 + 900);
      ap.wantTravel = !ap.idle
        && !cruiseEvading
        && !stationBlocked
        && planned.hold === 'none'
        && steer.align > 0.95
        && cruiseRemaining > travelDropDist
        && ap.throttle > 0.5;
      // Issue #234: the cruise hold is a turn hold. Offer the frozen-reference
      // turn credit so a hull rotating back onto a clear line is not cancelled
      // as blocked; the credit is capped at one watchdog window per real range
      // gain, so a permanently held hull still times out.
      if (!dockMakingProgress(ctx, ap, stageDistance, steer.yawAbs, false, 0,
        { p, aim: _aim, fwd: _fwd })) return;
      return;
    }
    ap.wantTravel = false;
    const aligned = steer.align >= 0.97;
    // A far-side detour must keep creep, or the hull stops on the keep ring
    // and the 10 s blocked watch fires before it reaches +X. A clear chord
    // from live spawn must idle-turn first: spawn faces the station, and
    // thrusting off-axis dives past the pad at 30 u/s.
    // Issue #261: except when the nose points into the station body.
    // Issue #478: on a verified clear traffic detour, allow smooth creep once
    // aligned within DOCK_ALIGN_IN and nose-clear so traffic passes do not stutter-stop.
    const trafficCanCreep = trafficDetour && steer.align >= DOCK_ALIGN_IN
      && !stageNoseHitsStation(p, _fwd)
      && dockForwardClear(p, _fwd, speed, stageSpeed, acceleration, cruisePlanBodies);
    const clearStageCanCreep = !detouring && !trafficDetour && !dockRecovering
      && stageDistance > 80 && steer.align >= DOCK_ALIGN_IN
      && !stageNoseHitsStation(p, _fwd)
      && dockForwardClear(p, _fwd, speed, stageSpeed, acceleration, cruisePlanBodies);
    const needTurn = !aligned && !trafficCanCreep && !clearStageCanCreep
      && (!detouring || trafficDetour || stageNoseHitsStation(p, _fwd));
    const stageOvershot = !dockRecovering
      && !detouring
      && Number.isFinite(dockBestRange)
      && stageDistance > dockBestRange + 2
      && !aligned;
    const now = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
    if (stageOvershot && !dockRecovering) {
      dockRecovering = true;
      dockProgressAt = now;
      dockBestRange = stageDistance;
      dockBestHeading = Infinity;
    }
    // Near the station retain authored creep and full-stop braking. A clear
    // outer-stage leg may glide inside the braking parabola below.
    if (dockRecovering) {
      // Recovery stays on the literal stage point through arrival. Leaving
      // recovery as soon as the nose aligns re-enters planner widen at rest
      // and can oscillate forever between two nearby headings.
      ap.idle = braking || !aligned;
      ap.throttle = 0;
    } else {
      ap.idle = braking || stageOvershot || needTurn;
      ap.throttle = 0;
    }
    if (ap.idle && !ctx.input.fullStop && dockHoldCanAdvance(p, ctx.ship.velocity, _fwd,
      acceleration, ctx.config.ship.creep * (ctx.bio?.speedFactor ?? 1), ctx.config.ship.damping, planningBodies)) {
      ap.idle = false; ap.yaw = 0; ap.pitch = 0;
    }
    if (!ap.idle && !braking && !detouring && !trafficDetour && !dockRecovering) {
      const span = ctx.config.ship.maxSpeed - ctx.config.ship.creep;
      if (aligned && stageDistance > 40 && span > 0) {
        let closeShip = false;
        for (let i = 0; i < _stageTrafficBodies.count; i++) {
          const b = _stageTrafficBodies.items[i];
          if (b && b.bodyKind === 'ship'
            && Math.hypot(b.baseX - p.x, b.baseY - p.y, b.baseZ - p.z) < 100) {
            closeShip = true; break;
          }
        }
        if (!closeShip) {
          const cap = classKey === 'freighter'
            ? Math.min(ctx.config.ship.maxSpeed * 0.80, 44)
            : Math.min(ctx.config.ship.maxSpeed * 0.65, 110);
          const safe = Math.min(cap, Math.sqrt(2 * acceleration * Math.max(0, stageDistance - DOCK_STAGE_BRAKE_BUFFER - 35)));
          if (safe > ctx.config.ship.creep
            && dockForwardClear(p, _fwd, safe, stageSpeed, acceleration, cruisePlanBodies)) {
            ap.throttle = Math.max(0, Math.min(1, (safe - ctx.config.ship.creep) / span));
          }
        }
      }
    }
    const arcCredit = dockStationArcCredit(p, points.stage);
    if (!dockMakingProgress(ctx, ap, stageDistance, steer.yawAbs, trafficYield, arcCredit)) return;
    return;
  }

  if (ap.phase !== 'corridor' && ap.phase !== 'settle') {
    disengage(ctx, 'stale');
    return;
  }
  if (ctx.station && ctx.station.inZone === true && inDockCanyonZone(p, live.station)) ap.phase = 'settle';
  const bodies = copyDockBodies(true);
  const planned = planApPath({
    px: p.x, py: p.y, pz: p.z,
    gx: points.settle.x, gy: points.settle.y, gz: points.settle.z,
    hx: _fwd.x, hy: _fwd.y, hz: _fwd.z,
    bodies,
    shipR: PHY.PLAYER_RADIUS,
    classKey,
    speed,
    zone: DOCK_REQUEST_RANGE - DOCK_SETTLE_RANGE,
    sideHint: 0,
  });
  if (!planned.ok || !Number.isFinite(planned.ax)
    || !Number.isFinite(planned.ay) || !Number.isFinite(planned.az)
    || planned.hold === 'detour') {
    disengage(ctx, 'blocked');
    return;
  }
  _aim.copy(points.settle);
  applyAvoidBias(_playerLive, _aim, _aim, bodies);
  const steer = aimDockShip(live.obj, ap, _aim, classKey);
  const settleDistance = dockDistance(p, points.settle);
  if (!steer || settleDistance === null) {
    disengage(ctx, 'stale');
    return;
  }

  const dxSt = live.station.x - p.x;
  const dySt = live.station.y - p.y;
  const dzSt = live.station.z - p.z;
  const stLen = Math.hypot(dxSt, dySt, dzSt);
  const stationAlign = stLen > 1e-4
    ? (_fwd.x * dxSt + _fwd.y * dySt + _fwd.z * dzSt) / stLen
    : steer.align;

  if (ap.phase === 'settle'
    && ctx.station.inZone === true
    && range <= DOCK_REQUEST_RANGE
    && speed <= DOCK_REQUEST_SPEED
    && (steer.align >= DOCK_ALIGN_IN || stationAlign >= DOCK_ALIGN_IN)) {
    const token = agentPulse(ctx, 'dock');
    if (token) {
      disengage(ctx, 'dock-refused');
      return;
    }
    zeroCmd(ap);
    ap.wantDock = true;
    ap.idle = true;
    ap.phase = 'docking';
    dockPhase = 'docking';
    dockPulseAt = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
    return;
  }

  let nearCorridorShip = false;
  if (ap.phase === 'corridor' && settleDistance > 120) {
    for (let i = 0; i < bodies.count; i++) {
      const b = bodies.items[i];
      if (b && b.kind === 'ship' && Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) < 130) {
        nearCorridorShip = true; break;
      }
    }
  }
  const canBankCorridor = ap.phase === 'corridor'
    && classKey !== 'freighter' && classKey !== 'frigate'
    && settleDistance > 120
    && range > 250
    && !nearCorridorShip
    && _playerLive.avoidHits === 0
    && steer.align >= 0.45
    && dockForwardClear(p, _fwd, speed, ctx.config.ship.creep, acceleration, bodies);
  const corridorAlignReq = canBankCorridor ? 0.45 : DOCK_CORRIDOR_ALIGN;
  let braking = dockShouldBrake(
    settleDistance, speed, acceleration, DOCK_FINAL_BRAKE_BUFFER,
  ) || steer.align < corridorAlignReq;
  if (range > DOCK_REQUEST_RANGE && speed <= 1 && settleDistance > 0.5
    && steer.align >= corridorAlignReq) braking = false;
  ap.idle = braking;
  ap.throttle = 0;
  // Glide briskly down the open 515 u +X mega-station docking canyon on a clean
  // braking parabola so ships arrive smoothly below DOCK_REQUEST_SPEED at +365 u
  // instead of crawling the entire avenue at 8-14 u/s creep.
  if (ap.phase === 'corridor' && !braking && !nearCorridorShip
    && _playerLive.avoidHits === 0 && steer.align >= 0.97 && settleDistance > 45) {
    const span = ctx.config.ship.maxSpeed - ctx.config.ship.creep;
    if (span > 0) {
      const cap = classKey === 'freighter'
        ? Math.min(ctx.config.ship.maxSpeed * 0.80, 40)
        : Math.min(ctx.config.ship.maxSpeed * 0.80, 72);
      const safe = Math.min(
        cap,
        Math.sqrt(
          DOCK_REQUEST_SPEED * DOCK_REQUEST_SPEED
          + 2 * acceleration * Math.max(0, settleDistance - DOCK_FINAL_BRAKE_BUFFER - 30),
        ),
      );
      if (safe > ctx.config.ship.creep
        && dockForwardClear(p, _fwd, safe, ctx.config.ship.creep, acceleration, bodies)) {
        ap.throttle = Math.max(0, Math.min(1, (safe - ctx.config.ship.creep) / span));
      }
    }
  }
  if (!dockMakingProgress(ctx, ap, settleDistance, steer.yawAbs)) return;
}

function flyTick(ctx, dt) {
  const ap = bindChannel(ctx);
  const nav = navBag(ctx);
  if (!flyingFlag(ctx) || !nav) {
    ap.engaged = false;
    zeroCmd(ap);
    return;
  }
  ap.engaged = true;
  ap.mode = 'route';
  ap.idle = false;

  const brk = inputBreak(ctx);
  if (brk) { disengage(ctx, brk); return; }

  if ((ctx.flags && ctx.flags.paused) || (ctx.flags && ctx.flags.docked) || berthHeld(ctx)) {
    zeroCmd(ap);
    return;
  }
  if (ctx.player && ctx.player.destroyed === true) {
    disengage(ctx, 'dead');
    return;
  }
  if (hostileFire(ctx)) {
    disengage(ctx, 'underFire');
    return;
  }

  const loaded = scanEvents(ctx, 'systemLoaded');
  if (loaded) {
    const dest = destIdOf(nav);
    if (ctx.world.currentSystem === dest) {
      // Issue #183: the route helm is held to the final arrival exactly as
      // before, and the arrival receipt is unchanged. A wish bound to THIS
      // destination is read first, because disengage drops it.
      const queued = queuedDockDest() === dest ? dest : '';
      disengage(ctx, 'arrive');
      if (queued) {
        armQueuedDock(ctx, queued);
        runPendingDock(ctx);
      }
      return;
    }
    resetApproach();
  }

  const hop = nextHopId(nav);
  const dest = destIdOf(nav);
  if (!hop || dest === ctx.world.currentSystem) {
    if (dest === ctx.world.currentSystem) disengage(ctx, 'arrive');
    else disengage(ctx, 'missingGate');
    return;
  }
  if (destJumpRefused(hop, ctx.world?.reputation)) {
    disengage(ctx, 'jumpRefused');
    return;
  }

  aimAtGate(ctx, ap, hop, dt);
}

function handleJumpRefused(live) {
  if (!live) return;
  if (flyingFlag(live) || (live.autopilot && live.autopilot.engaged === true && live.autopilot.mode === 'route')) {
    disengage(live, 'jumpRefused');
  }
}

function waypointTick(ctx, dt) {
  const ap = bindChannel(ctx);
  const brk = inputBreak(ctx);
  if (brk) { disengage(ctx, brk); return; }

  if ((ctx.flags && ctx.flags.paused) || (ctx.flags && ctx.flags.docked) || berthHeld(ctx)) {
    zeroCmd(ap);
    if (ctx.flags && ctx.flags.docked) {
      clearWaypoint(ctx, true);
      disengage(ctx, 'restore');
    }
    return;
  }
  if (ctx.player && ctx.player.destroyed === true) {
    disengage(ctx, 'dead');
    return;
  }
  if (hostileFire(ctx)) {
    disengage(ctx, 'underFire');
    return;
  }
  if (scanEvents(ctx, 'systemLoaded')) {
    disengage(ctx, 'missingWaypoint');
    return;
  }

  const wp = getActiveWaypoint(ctx);
  const obj = ctx.ship && ctx.ship.object;
  if (!wp || !obj || !finitePose(obj.position)) {
    disengage(ctx, 'missingWaypoint');
    return;
  }

  const p = obj.position;
  const dist = Math.hypot(wp.x - p.x, wp.y - p.y, wp.z - p.z);
  ap.range = dist;
  const span = Math.max(1, (ap.startRange || dist) - wp.arrivalRadius);
  ap.progress = Math.max(0, Math.min(1, ((ap.startRange || dist) - dist) / span));

  if (dist <= wp.arrivalRadius) {
    const arrivedLabel = wp.label;
    clearWaypoint(ctx, true);
    disengage(ctx, 'waypointArrive', arrivedLabel);
    return;
  }

  _playerLive.object = obj;
  _playerLive.avoidHits = 0;
  collectBodies(ctx, _apBodies);
  appendSunBody(ctx, _apBodies);
  _fwd.set(0, 0, -1).applyQuaternion(obj.quaternion);
  const classKey = (ctx.player && ctx.player.classKey) || 'light';
  const speed = ctx.ship && Number.isFinite(ctx.ship.speed) ? ctx.ship.speed : 0;
  const wpKey = `wpt:${wp.x}:${wp.z}`;

  // Smooth latched orbital bypass around mega-stations (zero ping-ponging).
  const bypassPt = stepMegaStationBypass(
    p, wp.x, wp.y, wp.z, ctx.station?.position, wpKey, wp.kind === 'station',
  );

  let planned = { ok: false, hold: 'none', intercept: true, turnR: 120 };
  let clearDirect = false;
  if (bypassPt) {
    _aim.set(bypassPt.x, bypassPt.y, bypassPt.z);
    // Avoid ships/asteroids along the orbital sweep, without fighting our own
    // pre-computed station clearance arc.
    applyAvoidBias(_playerLive, _aim, _aim, filterNonStationBodies(_apBodies, _bypassBodies));
  } else {
    planned = planApPath({
      px: p.x, py: p.y, pz: p.z,
      gx: wp.x, gy: wp.y, gz: wp.z,
      hx: _fwd.x, hy: _fwd.y, hz: _fwd.z,
      bodies: _apBodies,
      shipR: PHY.PLAYER_RADIUS,
      classKey,
      speed,
      zone: Math.max(160, wp.arrivalRadius * 0.5),
      sideHint: wpKey === pathHop ? pathSign : 0,
    });

    if (planned.ok && Number.isFinite(planned.ax) && Number.isFinite(planned.ay) && Number.isFinite(planned.az)) {
      if (planned.hold === 'detour' || planned.hold === 'widen') {
        pathHop = wpKey;
        if (planned.sign) pathSign = planned.sign;
      } else {
        pathSign = 0;
        pathHop = wpKey;
        clearDirect = true;
      }
      _aim.set(planned.ax, planned.ay, planned.az);
    } else {
      // Fallback for points placed inside a dense rock field: steer direct +
      // local obstacle avoidance instead of refusing the pilot's waypoint.
      _aim.set(wp.x, wp.y, wp.z);
    }

    applyAvoidBias(_playerLive, _aim, _aim, _apBodies);
  }

  _inv.copy(obj.quaternion).invert();
  _dir.copy(_aim).sub(p);
  _local.copy(_dir).applyQuaternion(_inv);
  let yawErr = Math.atan2(_local.x, -_local.z);
  if (Math.abs(yawErr) > 3.05) yawErr = pathSign === -1 ? -Math.PI : Math.PI;
  const pitchErr = Math.atan2(_local.y, Math.hypot(_local.x, _local.z) || 1e-8);
  const yaw = Math.max(-1, Math.min(1, yawErr * 1.45));
  const pitch = Math.max(-1, Math.min(1, pitchErr * 1.45));
  const len = _dir.length() || 1;
  const align = Math.max(0, _fwd.dot(_dir) / len);

  let throttle;
  if (bypassPt) {
    throttle = align > 0.65 ? 1 : Math.max(0.35, align);
  } else {
    throttle = planned.ok
      ? throttleForPath(planned.hold, planned.intercept, align, dist, planned.turnR)
      : Math.max(0.25, align);
    // Ease speed down smoothly inside the final 550 u approach band so we halt cleanly.
    const brakeBand = wp.arrivalRadius + 550;
    if (dist < brakeBand) {
      const frac = Math.max(0, (dist - wp.arrivalRadius) / 550);
      throttle = Math.min(throttle, 0.25 + frac * 0.75);
    }
  }
  ap.yaw = yaw;
  ap.pitch = pitch;
  ap.throttle = Math.max(0, Math.min(1, throttle));
  ap.idle = false;
  ap.wantJump = false;
  ap.wantDock = false;
  ap.cycleHub = false;

  // X4 Travel Drive engages on long clear waypoint legs and drops out with
  // ~1,800 u of braking room before the arrival radius.
  const brakeBand = wp.arrivalRadius + 550;
  const travelCutoff = Math.max(2200, wp.arrivalRadius + 1800);
  ap.wantTravel = !bypassPt
    && clearDirect
    && dist > travelCutoff
    && align > 0.94
    && ap.throttle > 0.5;
  ap.phase = bypassPt ? 'bypass' : (ap.wantTravel ? 'travel' : (dist < brakeBand ? 'approach' : 'transit'));
  void dt;
}

export function initAutopilot(ctx) {
  const ap = bindChannel(ctx);
  ap.engaged = false;
  zeroCmd(ap);
  if (!Object.hasOwn(ap, 'reason')) ap.reason = '';
  registerAutopilotCancel((live, reason) => {
    if (autopilotEngaged(live) || pendingDockDest()) disengage(live, reason);
  });
  registerJumpRefusedHandler(handleJumpRefused);
  return {
    update(_dt, next) {
      const c = next || ctx;
      bindChannel(c);
      if (c.autopilot.engaged === true && c.autopilot.mode === 'dock') dockTick(c);
      else if (c.autopilot.engaged === true && c.autopilot.mode === 'waypoint') waypointTick(c, _dt);
      else if (flyingFlag(c)) flyTick(c, _dt);
      else {
        const ch = c.autopilot;
        const nav = navBag(c);
        if (ch.engaged === true && ch.mode === 'route' && nav && nav.status === 'blocked') {
          disengage(c, standingBlocksNav(c, nav) ? 'jumpRefused' : 'missingGate');
        } else {
          ch.engaged = false;
          zeroCmd(ch);
        }
        // Issue #183: an armed handoff waits here, with no helm engaged.
        queuedDockTick(c);
      }
    },
  };
}

export function apDestName(nav) {
  return navSystemName(destIdOf(nav));
}

export function apNextName(nav) {
  return navSystemName(nextHopId(nav));
}
