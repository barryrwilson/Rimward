import { bestRememberedPrices } from './price-memory.js';
/**
 * Agent observe snapshot v2. Authored fields only into a fresh object.
 * Never JSON.stringify(ctx). Never returns functions, THREE, desks, or npc.ai.
 *
 * v2 (mission 43b34db25ae32972): capability manifest + dynamic availability,
 * active in-flight jobs, HUD-derived aim/lead geometry, full station view,
 * and the control-lease status. Every field maps to something a docked or
 * flying player can presently see; scanner-tier gates mirror the HUD.
 */

import { U, COMMODITIES, FACTIONS, SYSTEMS, ORE_TYPES, MINING_LASERS, miningLaserFor, resolveBand, rankFor, subsystemStatus } from './state.js';
import { healSubsysPart, lockIsShip } from './subsys-aim.js';
import { standingRead, isDataCommodity, isDataSource, isDataOriginFaction } from './data-trade.js'; // issue #315 / #449
import { hailOffer, hailEncounterState } from './hail-offer.js';
import { lookupLiveNavGate, lookupLiveNavHopKind, lookupNearestLiveGate } from '../systems/gate.js';
import { losCloseRate } from './los-close.js';
import { agentControlStatus, agentFrameClock, agentTargetRangeRead } from '../systems/controls.js';
import { surveyObjective } from './survey-nav.js';
import { queuedDockDest } from './dock-queue.js';
import { originChoices } from './origins.js';
import { recoveryObjective } from './recovery.js';
import { patrolObjective } from './patrol.js'; // issue #294: the accepted patrol row self-describes
import { escapeStatus } from './npc-escape.js';
import { isActiveContractTargetRecord, isContractTargetRecord } from './prize.js'; // issue #271/#505: bound quarries publish CONTRACT + isContractTarget
import { warQuarryObjective } from './war-target.js'; // issue #505: accepted war quarry bearing + patrol sector cue
import { podUnits } from './pods.js';
import { cargoSplit } from './consignment.js'; // issue #177: fronted units are not the player's stock
import { PHY } from './physics.js';
import { overlayCause } from '../systems/overlay-policy.js'; // issue #267: name the overlay that owns the screen
import { sunZone } from './collision.js';
import { buildStockFit, getHullLayout } from './hull-sockets.js';
import { getModule } from './modules.js';
import { resolveShipFit, effectiveTargetRange } from './ship-fit.js';
import { automineOreStatus } from './automine.js';
import {
  VERSION,
  NEARBY_CAP,
  DOCK_KEY_SERVICES,
  EVENT_CAP,
  COMMAND_NAMES,
  capabilityManifest,
  num,
  str,
  finiteOrNull,
  vec3,
  fwdFromQuat,
  localDir,
  copyLastIntent,
  noCtxObservation,
  sanitizeEvent,
  isDockService,
  reservedName,
} from './agent-schema.js';

const CAMERA = new Set(['chase', 'third', 'first']);

/** Live solar geometry, never the authored table or a cached previous system. */
function solarHazard(ctx, origin) {
  const world = ctx.config?.world;
  const radius = finiteOrNull(world?.sunRadius);
  const position = vec3(world?.sunPosition);
  if (radius === null || radius <= 0 || !position) return null;
  const heatRadius = radius * PHY.SUN_HEAT_MULT;
  const lethalRadius = radius * PHY.SUN_LETHAL_MULT;
  if (!Number.isFinite(heatRadius) || !Number.isFinite(lethalRadius)) return null;
  const row = { position, radius, heatRadius, lethalRadius,
    distance: null, zone: null, intensity: null, heatDps: null };
  if (origin) {
    const sample = {};
    sunZone(...origin, ...position, radius, sample);
    if (Number.isFinite(sample.dist)) {
      row.distance = sample.dist;
      row.zone = ['clear', 'heat', 'lethal'][sample.zone];
      row.intensity = sample.t;
      row.heatDps = sample.zone === 1 ? PHY.SUN_HEAT_DPS + sample.t * PHY.SUN_HEAT_RAMP
        : sample.zone === 0 ? 0 : null;
    }
  }
  return row;
}

function missingCtx(ctx) {
  return ctx == null || typeof ctx !== 'object';
}

function own(obj, key) {
  return obj && typeof obj === 'object' && Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function weaponGroup(input) {
  const n = num(input && input.weaponGroup, 1);
  if (n === null) return 1;
  if (n < 1) return 1;
  if (n > 5) return 5;
  return n | 0;
}

function cameraMode(flags) {
  const c = flags && flags.camera;
  return typeof c === 'string' && CAMERA.has(c) ? c : 'chase';
}

function playerNum(player, key) {
  if (!player || typeof player !== 'object') return null;
  return finiteOrNull(own(player, key));
}

function isRockLock(ctx, t) {
  if (!t || typeof t !== 'object' || !t.position) return false;
  const list = ctx.asteroids && ctx.asteroids.list;
  if (!list || list.indexOf(t) < 0) return false;
  if (t.lockKind === 'rock') return true;
  if (t.lockKind) return false;
  return !t.object && !t.state;
}

function lockKind(t) {
  const k = t && t.lockKind;
  if (k === 'station' || k === 'gate' || k === 'pod' || k === 'landmark' || k === 'rock') return k;
  return null;
}

function isLiveShip(t) {
  return !!(t && typeof t === 'object' && t.object && t.state && !t.lockKind);
}

function posOf(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.position) return vec3(obj.position);
  return vec3(obj);
}

function rangeTo(from, to) {
  if (!from || !to) return 0;
  return Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
}

function idOf(value) {
  if (typeof value === 'string' || typeof value === 'number') return value;
  return null;
}

function targetRow(kind, id, name, range) {
  return {
    kind,
    id: idOf(id),
    name: str(name),
    range: num(range, 0),
  };
}

// Issue #266: the locked row carries the same ship-local bearing as its
// nearby row (x right, y up, nose -z) for the kinds nearby rows bear.
function withBearing(row, origin, p, quat) {
  if (origin && p && quat) {
    const b = localDir(quat, p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
    if (b) row.bearing = b;
  }
  return row;
}

function describeTarget(ctx, origin, t, extended, quat) {
  if (!t || typeof t !== 'object') return null;
  if (isLiveShip(t)) {
    const p = posOf(t.object);
    const row = targetRow('ship', own(t, 'id'), shipDisplayName(ctx, t), rangeTo(origin, p));
    if (extended) shipCondition(ctx, t, row);
    else shipPublicCondition(ctx, t, row);
    return withBearing(row, origin, p, quat);
  }
  if (isRockLock(ctx, t)) {
    const list = ctx.asteroids && ctx.asteroids.list;
    const idx = list ? list.indexOf(t) : -1;
    const p = posOf(t);
    const row = targetRow('rock', idx >= 0 ? idx : null, 'rock', rangeTo(origin, p));
    if (extended) rockCondition(ctx, t, row);
    return withBearing(row, origin, p, quat);
  }
  const kind = lockKind(t);
  if (kind === 'station') {
    const st = ctx.station;
    const name = st && typeof st.name === 'string' ? st.name : 'station';
    const p = st && st.position ? vec3(st.position) : posOf(t);
    return targetRow('station', null, name, rangeTo(origin, p));
  }
  if (kind === 'gate') {
    const to = typeof t.to === 'string' ? t.to : null;
    return targetRow('gate', to, to || 'gate', rangeTo(origin, posOf(t)));
  }
  if (kind === 'pod') {
    const pod = t.pod;
    const id = pod && Object.hasOwn(pod, 'id') ? pod.id : null;
    const p = posOf(t);
    const row = targetRow('pod', id, 'pod', rangeTo(origin, p));
    row.units = podUnits(pod);
    return withBearing(row, origin, p, quat);
  }
  if (kind === 'landmark') {
    const id = typeof t.id === 'string' ? t.id : null;
    const name = typeof t.name === 'string' && t.name ? t.name : (id || 'landmark');
    return targetRow('landmark', id, name, rangeTo(origin, posOf(t)));
  }
  return null;
}

/** HUD-true ship display name: a masked Q-ship's cover holds until the Mk II eye. */
function shipDisplayName(ctx, t) {
  const rec = t && t.record;
  const st = t && t.state;
  const scanner = ctx && ctx.world && Number.isFinite(ctx.world.scanner) ? ctx.world.scanner : 0;
  const masked = !!(rec && rec.qship) && !rec.revealed;
  const pierced = masked && scanner >= 2;
  if (masked && !pierced) {
    const cover = rec && typeof rec.coverName === 'string' && rec.coverName ? rec.coverName : '';
    if (cover) return cover;
  }
  // HUD bracket law (hud.js 2604): record name, then state name, else CONTACT.
  const named = (rec && typeof rec.name === 'string' && rec.name)
    || (st && typeof st.name === 'string' && st.name)
    || '';
  return named || 'CONTACT';
}

/**
 * Issue #116: the prize-ranking subset of the bracket, published on EVERY
 * nearby ship row so a pirate can pick a hull without cycling the real lock.
 * Same tier rules as the locked bracket: a masked Q-ship publishes its cover
 * faction until the Mk II eye pierces it; the resolve band is the word the
 * bracket prints with no scanner; numeric resolve and the concealed-mounts
 * mark stay on the extended (locked) row. `hailState` is the persistent
 * encounter verdict of the shared classifier (`salvage` / `yielded` /
 * `willing` / `no-hail`) — no transient blocker, no range check, so it costs
 * no overlay probe per row. No cargo, no ai internals, no record identity.
 */
function shipPublicCondition(ctx, t, row) {
  const st = t && t.state;
  const rec = t && t.record;
  if (!st || typeof st !== 'object') return;
  const scanner = ctx && ctx.world && Number.isFinite(ctx.world.scanner) ? ctx.world.scanner : 0;
  const masked = !!(rec && rec.qship) && !rec.revealed;
  const pierced = masked && scanner >= 2;
  let key = (typeof st.faction === 'string' && st.faction)
    || (rec && typeof rec.faction === 'string' ? rec.faction : '')
    || 'independent';
  if (masked && !pierced && rec && typeof rec.coverFaction === 'string' && rec.coverFaction) {
    key = rec.coverFaction;
  }
  row.faction = key;
  row.factionName = Object.hasOwn(FACTIONS, key) ? str(FACTIONS[key].name) : key;
  // Issue #505: expose mask-safe role, recordId, and isContractTarget so
  // players/agents can positively identify bound contract quarries and never
  // confuse them with same-name civilians. Masked Q-ships keep cover role
  // ('trader') until pierced by Mk II scanner or revealed.
  const rawRole = (rec && typeof rec.role === 'string' && rec.role)
    || (typeof t.role === 'string' && t.role)
    || 'trader';
  row.role = (masked && !pierced) ? 'trader' : rawRole;
  const recId = (rec && typeof rec.id === 'string' && rec.id)
    || (typeof row.id === 'string' && row.id ? row.id : '');
  if (recId) row.recordId = recId;
  // The HUD hostile-enter cue / combat flag is the player-visible source.
  row.hostile = !!(t.ai && t.ai.intent === true);
  row.disabled = st.disabled === true;
  if (typeof st.resolve === 'number' && Number.isFinite(st.resolve)) {
    row.resolveBand = resolveBand(st.resolve);
  }
  row.surrendered = st.surrendered === true;
  row.hailState = str(hailEncounterState(ctx, t));
  // Issue #271 / #505: the bracket prints CONTRACT for a bound hunt/war/bounty
  // quarry; the observation publishes the same word plus isContractTarget for
  // accepted kill contracts. A masked Q-ship's cover shows it too — the mark
  // never unmasks what the scanner has not.
  const activeTarget = !!(rec && isActiveContractTargetRecord(ctx, rec));
  row.isContractTarget = activeTarget;
  if (activeTarget || (rec && isContractTargetRecord(ctx, rec))) row.contract = true;
}

/**
 * Player-visible condition of a locked ship (HUD bracket + rail, hud.js
 * 2548-2672): faction, hostility cue, resolve band, disabled state, and the
 * rail vitals. Numeric resolve and the concealed-mounts mark follow the
 * Wolfeye scanner tiers exactly like the pane.
 */
function shipCondition(ctx, t, row) {
  const st = t && t.state;
  const rec = t && t.record;
  if (!st || typeof st !== 'object') return;
  const scanner = ctx && ctx.world && Number.isFinite(ctx.world.scanner) ? ctx.world.scanner : 0;
  const masked = !!(rec && rec.qship) && !rec.revealed;
  const pierced = masked && scanner >= 2;
  shipPublicCondition(ctx, t, row);
  if (typeof st.resolve === 'number' && Number.isFinite(st.resolve) && scanner >= 1) {
    row.resolve = Math.round(st.resolve);
  }
  if (pierced) row.concealedMounts = true;
  // Issue #67: public parity with the HUD bracket + prompt. `surrendered` is
  // the completed yield the npcSurrendered receipt already announces;
  // `hail` is the shared classifier verdict, so a controller reads the same
  // state, the same refusal reason, and the same next step the player sees.
  // No cargo, no ai internals, no Q-ship identity leak.
  // Issue #68: publish EXACTLY the escape word the bracket prints — where the
  // runner is going, which phase it is in, and why. Same helper, same string;
  // no plan internals, no AI object, no snapshot, no private route data.
  const escape = escapeStatus(rec);
  if (escape) {
    row.escape = {
      kind: str(escape.kind),
      to: escape.to ? str(escape.to) : null,
      destName: str(escape.destName),
      phase: str(escape.phase),
      reason: str(escape.reason),
      label: str(escape.label),
    };
  }
  const offer = hailOffer(ctx, t);
  row.hail = {
    state: str(offer.state),
    available: offer.available === true,
    blocked: str(offer.blocked),
    reason: str(offer.reason),
    next: str(offer.next),
  };
  const frac = (cur, max) => {
    const c = finiteOrNull(cur);
    const m = finiteOrNull(max);
    if (c === null || m === null || m <= 0) return null;
    return Math.max(0, Math.min(1, c / m));
  };
  const screen = frac(st.screen, st.screenMax);
  const shell = frac(st.shell, st.shellMax);
  const engine = frac(st.engine, st.engineMax);
  const hull = frac(st.hull, st.hullMax);
  if (screen !== null) row.screen = screen;
  if (shell !== null) row.shell = shell;
  if (engine !== null) row.engine = engine;
  if (hull !== null) row.hull = hull;
  row.targetSubsystem = healSubsysPart(ctx?.targets?.part);
  row.subsystems = subsystemsBlock(st);
}

/** Grouped 4-channel subsystem integrity & offline flags (Phase 4 — #444). */
function subsystemsBlock(st) {
  if (!st || typeof st !== 'object') return null;
  const read = (ch) => {
    const val = finiteOrNull(st[ch]);
    const max = finiteOrNull(st[ch + 'Max']);
    const f = (val !== null && max !== null && max > 0)
      ? Math.max(0, Math.min(1, val / max))
      : 1;
    const status = subsystemStatus(st, ch);
    return {
      val: val ?? 0,
      max: max ?? 0,
      frac: f,
      out: status === 'out' || st[ch + 'Out'] === true,
      state: status === 'out' ? 'out' : (status === 'dmg' ? 'degraded' : 'nominal'),
    };
  };
  return {
    engine: read('engine'),
    weapons: read('weapons'),
    shields: read('shields'),
    sensors: read('sensors'),
  };
}

/** Locked-rock ore readout — the same fields the bracket prints (hud.js 2591-2614). */
function rockCondition(ctx, t, row) {
  const oreKey = typeof t.commodity === 'string' ? t.commodity : '';
  const oreName = (oreKey && Object.hasOwn(COMMODITIES, oreKey) && str(COMMODITIES[oreKey].name)) || 'Ore';
  const hardness = Number.isFinite(t.hardness)
    ? t.hardness
    : (ORE_TYPES[t.oreKey] && Number.isFinite(ORE_TYPES[t.oreKey].hardness) ? ORE_TYPES[t.oreKey].hardness : 1);
  const laser = miningLaserFor(ctx.world && Number.isFinite(ctx.world.miningLaser) ? ctx.world.miningLaser : 0);
  row.ore = oreName;
  row.hardness = hardness;
  if (Number.isFinite(t.ore)) row.unitsLeft = Math.round(t.ore);
  if (hardness > laser.tier) {
    row.blocked = true;
    let needs = MINING_LASERS[MINING_LASERS.length - 1];
    for (let li = 0; li < MINING_LASERS.length; li++) {
      if (MINING_LASERS[li].tier >= hardness) { needs = MINING_LASERS[li]; break; }
    }
    row.needsHead = str(needs.name);
  }
}

/** Copy of the HUD aim digest for the selected target. null when no lock. */
function aimDigestOf(ctx) {
  const aim = ctx && ctx.targets && typeof ctx.targets === 'object' ? ctx.targets.aim : null;
  if (!aim || typeof aim !== 'object') return null;
  const out = {
    targetId: typeof aim.targetId === 'string' ? aim.targetId : null,
    system: str(aim.system),
    t: finiteOrNull(aim.t),
    weaponGroup: finiteOrNull(aim.weaponGroup),
    onScreen: aim.onScreen === true,
    behind: aim.behind === true,
    nx: num(aim.nx, 0),
    ny: num(aim.ny, 0),
    dist: num(aim.dist, 0),
    closing: num(aim.closing, 0),
    speed: num(aim.speed, 0),
  };
  if (Array.isArray(aim.edge)) {
    const e = vec3([aim.edge[0], aim.edge[1], 0]);
    if (e) out.edge = [e[0], e[1]];
  }
  if (Array.isArray(aim.bearing)) {
    const b = vec3(aim.bearing);
    if (b) out.bearing = b;
  }
  if (aim.lead && typeof aim.lead === 'object') {
    const lead = { nx: num(aim.lead.nx, 0), ny: num(aim.lead.ny, 0) };
    if (Array.isArray(aim.leadBearing)) {
      const lb = vec3(aim.leadBearing);
      if (lb) lead.bearing = lb;
    }
    out.lead = lead;
  }
  return out;
}


function nearbyTargets(ctx, origin, current, group, quat) {
  const rangeMax = effectiveTargetRange(ctx);
  const range2 = rangeMax * rangeMax;
  const rows = [];
  const seen = new Set();
  const bearingOf = (p) => {
    if (!origin || !p || !quat) return null;
    return localDir(quat, p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
  };
  const ships = Array.isArray(ctx.ships) ? ctx.ships : [];
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (!isLiveShip(s) || s.state.destroyed) continue;
    const p = posOf(s.object);
    if (!origin || !p) continue;
    const d2 = (p[0] - origin[0]) ** 2 + (p[1] - origin[1]) ** 2 + (p[2] - origin[2]) ** 2;
    if (d2 > range2) continue;
    const row = describeTarget(ctx, origin, s);
    if (!row) continue;
    row.hostile = !!(s.ai && s.ai.intent === true);
    const b = bearingOf(p);
    if (b) row.bearing = b;
    rows.push(row);
    seen.add(s);
  }
  const includeRocks = group === 3 || isRockLock(ctx, current);
  if (includeRocks) {
    const list = ctx.asteroids && ctx.asteroids.list;
    if (list && typeof list.length === 'number') {
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a || !a.position || !(a.radius > 0)) continue; // #149: removed slot, no row
        const p = vec3(a.position);
        if (!origin || !p) continue;
        const d2 = (p[0] - origin[0]) ** 2 + (p[1] - origin[1]) ** 2 + (p[2] - origin[2]) ** 2;
        if (d2 > range2) continue;
        const row = targetRow('rock', i, 'rock', Math.sqrt(d2));
        const b = bearingOf(p);
        if (b) row.bearing = b;
        rows.push(row);
        seen.add(a);
      }
    }
  }
  // Pods are world-visible and scoopable by proximity; the V-lock name is the
  // player-visible identity (SURVIVOR / ore / CARGO).
  const pods = Array.isArray(ctx.pods) ? ctx.pods : [];
  for (let i = 0; i < pods.length; i++) {
    const pod = pods[i];
    const p = pod && pod.mesh ? vec3(pod.mesh.position) : null;
    if (!origin || !p) continue;
    const d2 = (p[0] - origin[0]) ** 2 + (p[1] - origin[1]) ** 2 + (p[2] - origin[2]) ** 2;
    if (d2 > range2) continue;
    // Issue #115: id matches the podCollected/podBlocked receipt; units lets
    // a runner compare against cargo free space before flying to the pod.
    const row = targetRow('pod', Object.hasOwn(pod, 'id') ? pod.id : null, podDisplayName(pod), Math.sqrt(d2));
    row.units = podUnits(pod);
    const b = bearingOf(p);
    if (b) row.bearing = b;
    rows.push(row);
  }
  rows.sort((a, b) => a.range - b.range);
  if (current && !seen.has(current)) {
    const extra = describeTarget(ctx, origin, current, false, quat);
    if (extra) rows.unshift(extra);
  }
  if (rows.length > NEARBY_CAP) rows.length = NEARBY_CAP;
  return rows;
}

/** The V-lock bracket name for a pod (hud.js podLockName equivalent). */
function podDisplayName(pod) {
  const contents = pod && Array.isArray(pod.contents) ? pod.contents : [];
  if (!contents.length) return 'CARGO';
  let oreName = '';
  for (let i = 0; i < contents.length; i++) {
    const key = contents[i] && contents[i].commodity;
    if (key === 'survivor') return 'SURVIVOR';
    if (!oreName && typeof key === 'string' && Object.hasOwn(COMMODITIES, key)) {
      const n = COMMODITIES[key].name;
      if (typeof n === 'string' && n) oreName = n;
    }
  }
  return oreName || 'CARGO';
}

function cargoRows(ctx) {
  const cargo = ctx?.cargo;
  if (!Array.isArray(cargo)) return [];
  const out = [];
  // Issue #177: fronted consignment units ride in the same row as owned stock.
  // The contract's claim is spent over the rows of that commodity in order, so
  // `owned` across the rows is exactly what the market will buy back.
  // Issue #449: preserve existing fields and add sanitized provenance metadata
  // (`faction`, `source`, `originFaction`) on survivor and archive data rows.
  const left = new Map();
  for (let i = 0; i < cargo.length; i++) {
    const row = cargo[i];
    if (!row || typeof row !== 'object') continue;
    const commodity = str(own(row, 'commodity'));
    const units = num(own(row, 'units'), 0);
    if (!commodity) continue;
    if (!left.has(commodity)) left.set(commodity, cargoSplit(ctx, commodity).consigned);
    const consigned = Math.max(0, Math.min(units, left.get(commodity)));
    left.set(commodity, left.get(commodity) - consigned);
    const entry = { commodity, units, owned: units - consigned, consigned };
    if (commodity === 'survivor') {
      const rawFaction = own(row, 'faction');
      if (typeof rawFaction === 'string' && Object.hasOwn(FACTIONS, rawFaction)) {
        entry.faction = rawFaction;
      }
      entry.source = own(row, 'source') === 'playerKill' ? 'playerKill' : 'other';
    } else if (isDataCommodity(commodity)) {
      const rawSource = own(row, 'source');
      if (isDataSource(rawSource)) entry.source = rawSource;
      const rawOrigin = own(row, 'originFaction');
      if (isDataOriginFaction(rawOrigin)) entry.originFaction = rawOrigin;
    }
    out.push(entry);
  }
  return out;
}

/** Player-visible contract row (jobs board card fields). */
function jobRow(ctx, j) {
  const row = {
    id: str(own(j, 'id')),
    kind: str(own(j, 'kind')),
    state: str(own(j, 'state')),
    reward: num(own(j, 'reward'), 0),
  };
  const quote = ctx.stationDesk?.peekJobReward?.(j);
  if (Number.isFinite(quote)) row.reward = quote;
  // Issue 181: the desk and the API give the same bounded reason an accepted
  // delivery at its own dock has not paid. Absent means nothing is holding it.
  const hold = ctx.stationDesk?.peekJobHold?.(j);
  if (typeof hold === 'string' && hold) row.holdReason = hold;
  const report = ctx.stationDesk?.peekJobReturn?.(j);
  if (report && typeof report.payAt === 'string' && typeof report.status === 'string') {
    row.payAt = report.payAt;
    row.status = report.status;
  }
  const title = own(j, 'title');
  if (row.kind === 'explore' && row.state === 'accepted') row.objective = surveyObjective(ctx, j);
  if (row.kind === 'recovery' && row.state === 'accepted') row.objective = recoveryObjective(ctx, j);
  // Issue #294: same objective convention for the accepted patrol row — the
  // counting rule restated from the constants the board card prints.
  if (row.kind === 'patrol' && row.state === 'accepted') row.objective = patrolObjective(ctx, j);
  // Issue #505: accepted war contracts publish a directional quarry objective
  // (range, ship-local bearing, patrol sector cue, recordId) matching explore/recovery.
  if (row.kind === 'war' && row.state === 'accepted') row.objective = warQuarryObjective(ctx, j);
  if (row.kind === 'war' || row.kind === 'hunt') {
    const recordId = own(j, 'recordId');
    if (typeof recordId === 'string' && recordId) row.recordId = recordId;
  }
  // Issue #301 / #489: the agent row quotes the same last-seen read the Jobs
  // card derives (#292/#301 pirate bounties, #271/#489 hunts) — one source of
  // truth, no second rule set, and absent means no living quarry/lane evidence.
  if (row.kind === 'bounty' && row.state !== 'done'
    && typeof row.id === 'string' && row.id.startsWith('bounty-pirate-')) {
    const phrase = ctx.stationDesk?.bountyLastSeenPhrase?.(j);
    if (typeof phrase === 'string' && phrase) row.lastSeen = phrase;
  } else if (row.kind === 'hunt' && (row.state === 'offered' || row.state === 'accepted')) {
    const phrase = ctx.stationDesk?.huntLastSeenPhrase?.(j);
    if (typeof phrase === 'string' && phrase) row.lastSeen = phrase;
  }
  // Issue #315 / #489: the quarry heat the row binds — the posted price on the
  // living quarry plus #272's danger tier — on both bounty and hunt rows. Same
  // desk evaluator the card reads; absent means no living quarry behind the row.
  if ((row.kind === 'bounty' && row.state !== 'done')
    || (row.kind === 'hunt' && (row.state === 'offered' || row.state === 'accepted'))) {
    const heat = row.kind === 'hunt'
      ? ctx.stationDesk?.peekHuntHeat?.(j)
      : ctx.stationDesk?.peekBountyHeat?.(j);
    const hb = heat && typeof heat === 'object' ? own(heat, 'bounty') : undefined;
    const ht = heat && typeof heat === 'object' ? own(heat, 'tier') : undefined;
    if (typeof hb === 'number' && Number.isFinite(hb)
      && (row.kind !== 'hunt' || hb > 0)
      && (ht === 'standard' || ht === 'hard')) {
      row.heat = { bounty: Math.round(hb), tier: ht };
    }
  }
  if (typeof title === 'string' && title) row.title = title;
  const commodity = own(j, 'commodity');
  if (typeof commodity === 'string' && commodity) row.commodity = commodity;
  const count = own(j, 'count');
  if (typeof count === 'number' && Number.isFinite(count)) row.count = count;
  const units = own(j, 'units');
  if (typeof units === 'number' && Number.isFinite(units)) row.units = units;
  const need = own(j, 'need');
  if (typeof need === 'number' && Number.isFinite(need)) row.need = need;
  const progress = own(j, 'progress');
  if (typeof progress === 'number' && Number.isFinite(progress)) row.progress = progress;
  const destSystem = own(j, 'destSystem');
  if (typeof destSystem === 'string' && destSystem) row.destSystem = destSystem;
  const originSystem = own(j, 'originSystem');
  if (typeof originSystem === 'string' && originSystem) row.originSystem = originSystem;
  const destination = own(j, 'destination');
  if (typeof destination === 'string' && destination) row.destination = destination;
  const target = own(j, 'target');
  if (typeof target === 'string' && target) row.target = target;
  // Issue #236/#237: the read-only courier-shadow projection. Same evaluator
  // the Jobs card and the HUD status line read — never a second rule set, and
  // never the hidden record position, occluder identity or NPC intent.
  const shadow = ctx.stationDesk && typeof ctx.stationDesk.peekShadow === 'function'
    ? ctx.stationDesk.peekShadow(j)
    : null;
  if (shadow && typeof shadow === 'object') row.shadow = shadow;
  if (own(j, 'collected') === true) row.collected = true;
  const payQuoted = own(j, 'payQuoted');
  if (typeof payQuoted === 'number' && Number.isFinite(payQuoted)) row.payQuoted = payQuoted;
  const deadline = own(j, 'deadline');
  if (typeof deadline === 'number' && Number.isFinite(deadline)) {
    row.deadline = deadline;
    const now = ctx && ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : null;
    if (now !== null) row.secondsLeft = Math.max(0, Math.floor(deadline - now));
  }
  return row;
}

/**
 * v2 jobs block: board offers only while docked; accepted contracts stay
 * observable in flight through their terminal jobState ring outcome.
 */
function jobsBlock(ctx, docked) {
  const jobs = ctx.world && Array.isArray(ctx.world.jobs) ? ctx.world.jobs : [];
  const offers = [];
  const active = [];
  // Share the rendered board's origin, relay and standing gates.
  const board = docked && typeof ctx.stationDesk?.peekOffers === 'function'
    ? ctx.stationDesk.peekOffers() : [];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || typeof j !== 'object') continue;
    const state = str(own(j, 'state'));
    if (state === 'accepted') {
      active.push(jobRow(ctx, j));
      continue;
    }
    if (docked && state === 'offered' && board.includes(j)) offers.push(jobRow(ctx, j));
  }
  return { offers, active };
}

/**
 * Issue #315: the faction standing the dock's rank line already prints, as a
 * JSON-plain map keyed by every authored FACTIONS id — its name, the rank word
 * rankFor derives, and the rounded standing. Sourced from the live
 * ctx.world.reputation bag through the desk's own standingRead, so reserved
 * ids, unknown keys and non-finite values read as 0/Stranger exactly as the
 * desk shows them. Derived per observe: no persisted field, no ctx.world write.
 */
function reputationBlock(ctx) {
  const bag = ctx.world ? ctx.world.reputation : null;
  const out = {};
  for (const key of Object.keys(FACTIONS)) {
    const faction = FACTIONS[key];
    const rep = standingRead(bag, key);
    out[key] = {
      name: str(faction && faction.name),
      rank: rankFor(rep).name,
      standing: Math.round(rep),
    };
  }
  return out;
}

function holdOf(cargo, key) {
  if (!Array.isArray(cargo)) return 0;
  let n = 0;
  for (let i = 0; i < cargo.length; i++) {
    const row = cargo[i];
    if (!row || typeof row !== 'object') continue;
    if (str(own(row, 'commodity')) !== key) continue;
    const u = num(own(row, 'units'), 0);
    if (u) n += u;
  }
  return n;
}

function postedPrice(ctx, key) {
  // Posted table price only. Desk fill may apply hermit/epic/rank modifiers (T3 pane copy).
  const prices = ctx && ctx.world && ctx.world.prices && typeof ctx.world.prices === 'object'
    ? ctx.world.prices
    : null;
  if (prices && Object.hasOwn(prices, key)) {
    const n = num(prices[key]);
    if (n !== null) return n;
  }
  if (Object.hasOwn(COMMODITIES, key)) {
    const n = num(COMMODITIES[key] && COMMODITIES[key].base);
    if (n !== null) return n;
  }
  return 0;
}

function peekFill(ctx, key, buying) {
  const desk = ctx && ctx.stationDesk;
  if (!desk || typeof desk.peekFillUnit !== 'function') return null;
  try {
    const n = desk.peekFillUnit(key, buying);
    if (typeof n === 'number' && Number.isFinite(n)) return n;
  } catch {
    // omit
  }
  return null;
}

function marketBlock(ctx, docked, service) {
  if (!docked || service !== 'market') return null;
  const remembered = bestRememberedPrices(ctx.world);
  const sysId = str(own(ctx.world, 'currentSystem'));
  const sysBag = ctx.systems && typeof ctx.systems === 'object' ? ctx.systems : SYSTEMS;
  const sysDef = sysId && Object.hasOwn(sysBag, sysId) ? sysBag[sysId] : null;
  const tradesRestrictedHere = sysDef?.tradesRestricted === true;
  const rows = [];
  try {
    const keys = Object.keys(COMMODITIES);
    for (let i = 0; i < keys.length; i++) {
      const commodity = keys[i];
      if (typeof commodity !== 'string' || !commodity) continue;
      if (reservedName(commodity)) continue;
      if (!Object.hasOwn(COMMODITIES, commodity)) continue;
      const com = COMMODITIES[commodity];
      if (!com || typeof com !== 'object') continue;
      const hold = holdOf(ctx.cargo, commodity);
      const split = cargoSplit(ctx, commodity, hold);
      const row = {
        commodity,
        name: str(own(com, 'name')) || commodity,
        posted: postedPrice(ctx, commodity),
        remembered: remembered[commodity] || null,
        hold,
        holdOwned: split.owned,
        holdConsigned: split.consigned,
        legal: com.legal === true,
        localLegal: com.legal === true || tradesRestrictedHere,
      };
      const fillB = peekFill(ctx, commodity, true);
      const fillS = peekFill(ctx, commodity, false);
      if (fillB !== null) row.fillBuy = fillB;
      if (fillS !== null) row.fillSell = fillS;
      const availability = ctx.stationDesk?.peekTradeAvailability?.(commodity);
      if (availability) {
        for (const key of ['available', 'capacity', 'buyMax', 'sellMax']) {
          const value = availability[key];
          if (Number.isInteger(value) && value >= 0) row[key] = value;
        }
        if (typeof availability.localLegal === 'boolean') row.localLegal = availability.localLegal;
        row.tradeAllowed = availability.tradeAllowed === true;
        const reason = availability.tradeAllowedReason;
        if (typeof reason === 'string' && reason) row.tradeAllowedReason = reason;
      }
      rows.push(row);
    }
  } catch {
    // keep rows collected so far
  }
  return { rows };
}

/**
 * Issue #116: the gate a pilot would fly to right now. The plotted nav next
 * hop wins (the same live zone origin the in-world NAV ring marks); with no
 * plotted hop, the nearest live gate assembly of the current system. Live
 * assemblies only — never an authored ghost — so a dropped systemLoaded
 * publishes null rather than a stale position. Primitives only.
 */
function activeGateSnap(ctx, origin, quat) {
  if (!origin) return null;
  const world = ctx && ctx.world && typeof ctx.world === 'object' ? ctx.world : null;
  const cur = world && typeof world.currentSystem === 'string' ? world.currentSystem : '';
  if (!cur) return null;
  let to = null;
  let kind = null;
  let source = null;
  let pos = null;
  const nav = world && own(world, 'nav');
  const path = nav && typeof nav === 'object' && Array.isArray(nav.path) ? nav.path : null;
  const status = nav && typeof nav === 'object' ? own(nav, 'status') : '';
  const nextTo = status === 'plotted' && path && path.length >= 2 && typeof path[1] === 'string' ? path[1] : '';
  if (nextTo) {
    let hop = null;
    try { hop = lookupLiveNavGate(nextTo, cur); } catch { hop = null; }
    if (hop) {
      to = nextTo;
      let hk = '';
      try { hk = lookupLiveNavHopKind(nextTo, cur); } catch { hk = ''; }
      kind = hk === 'hub' ? 'hub' : 'ring';
      source = 'nav';
      pos = hop;
    }
  }
  if (!pos) {
    let near = null;
    try { near = lookupNearestLiveGate(origin[0], origin[1], origin[2], cur); } catch { near = null; }
    if (!near) return null;
    to = near.to;
    kind = near.kind;
    source = 'nearest';
    pos = near;
  }
  const dx = num(pos.x, 0) - origin[0];
  const dy = num(pos.y, 0) - origin[1];
  const dz = num(pos.z, 0) - origin[2];
  const range = Math.hypot(dx, dy, dz);
  return {
    to: str(to),
    kind: str(kind),
    source,
    range: Number.isFinite(range) ? range : 0,
    bearing: quat ? localDir(quat, dx, dy, dz) : null,
  };
}

function gateSelectRoutes(gate) {
  if (!gate || gate.selecting !== true || (typeof gate.destination === 'string' && gate.destination)) {
    return [];
  }
  const raw = Array.isArray(gate.selectRoutes) ? gate.selectRoutes : null;
  if (!raw) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < raw.length && out.length < 16; i++) {
    const id = raw[i];
    if (typeof id !== 'string' || !id || reservedName(id) || !Object.hasOwn(SYSTEMS, id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function navSnap(ctx, world) {
  const n = world && own(world, 'nav');
  if (!n || typeof n !== 'object') return null;
  const path = Array.isArray(n.path) ? n.path.filter((id) => typeof id === 'string') : [];
  const remaining = Array.isArray(n.remaining) ? n.remaining.filter((id) => typeof id === 'string') : [];
  // Issue #268: the bag can read 'arrived' while the jump fade is still
  // charging — recalcOnLoad writes the arrival mid-swap — and until the
  // 'arrive' disengage runs, every helm act refuses 'jumping'. The transient
  // is read straight off the live ctx (the fade is ctx-owned state, not bag
  // state), so a poll can never mistake this window for a ready berth run.
  let settling = false;
  if (own(n, 'status') === 'arrived'
    && ctx && ctx.gate && typeof ctx.gate === 'object'
    && ctx.gate.jumping === true) {
    settling = true;
  }
  const out = {
    dest: str(own(n, 'dest')),
    path,
    remaining,
    status: str(own(n, 'status')),
    autopilot: own(n, 'autopilot') === true,
  };
  if (settling) out.settling = true;
  return out;
}

function stationService(ctx) {
  const desk = ctx.stationDesk;
  if (!desk || typeof desk.peekService !== 'function') return null;
  try {
    const id = desk.peekService();
    return isDockService(id) ? id : null;
  } catch {
    return null;
  }
}

const HAIL_KINDS = new Set(['demand', 'surrender', 'salvage', 'conversation']);
const HAIL_AMOUNTS = Object.freeze(['ransom', 'tribute', 'demand', 'vouchCost']);

function hailOptionRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const intent = str(own(raw, 'intent'));
  if (!intent) return null;
  return { index: num(own(raw, 'index'), 0), intent, label: str(own(raw, 'label')) };
}

function hailAmounts(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (let i = 0; i < HAIL_AMOUNTS.length; i++) {
    const key = HAIL_AMOUNTS[i];
    const n = finiteOrNull(own(raw, key));
    if (n !== null) out[key] = n;
  }
  return out;
}

/**
 * Issue #66 hail block. Identity comes from ONE authoritative snapshot of the
 * live card (`ctx.hailApi.peek()`) — the speaker in the card header, the hail
 * family, the token that binds `hailResolve`, and the terms the player can
 * read. There is no fallback of any kind: a missing `hailApi`, a `peek()` that
 * throws, or a snapshot that reports the card closed publishes the authored
 * empty block. The bounded session ring, the selected target and a flags-only
 * stale card never name a conversation, a speaker, a family or terms — a
 * historical row cannot describe something the agent can act on now.
 *
 * Every field is copied out of that one snapshot as an OWN primitive, so an
 * inherited property cannot smuggle a value out and no live array, card or
 * ship object is ever shared with the caller.
 */
function hailBlock(ctx, hailOpen) {
  const block = {
    open: false,
    intents: [],
    conversationId: '',
    kind: '',
    speaker: null,
    terms: null,
  };
  const api = ctx && ctx.hailApi;
  if (!api || typeof api.peek !== 'function') return block;
  let peek = null;
  try {
    const raw = api.peek();
    if (raw && typeof raw === 'object') peek = raw;
  } catch {
    peek = null; // fail closed: no card, no identity, no history
  }
  if (!peek || own(peek, 'open') !== true) return block;
  block.open = true;
  const rawIntents = own(peek, 'intents');
  if (Array.isArray(rawIntents)) {
    for (let i = 0; i < rawIntents.length; i++) {
      if (typeof rawIntents[i] === 'string') block.intents.push(rawIntents[i]);
    }
  }
  const id = str(own(peek, 'conversationId'));
  if (id && !reservedName(id)) block.conversationId = id;
  const kind = str(own(peek, 'kind'));
  if (HAIL_KINDS.has(kind)) block.kind = kind;
  const speaker = own(peek, 'speaker');
  if (speaker && typeof speaker === 'object') {
    const sid = own(speaker, 'id');
    const idOk = typeof sid === 'string'
      || (typeof sid === 'number' && Number.isFinite(sid));
    block.speaker = {
      id: idOk ? sid : null,
      name: str(own(speaker, 'name')),
    };
  }
  const terms = own(peek, 'terms');
  if (terms && typeof terms === 'object') {
    const options = [];
    const rawOptions = own(terms, 'options');
    if (Array.isArray(rawOptions)) {
      for (let i = 0; i < rawOptions.length; i++) {
        const row = hailOptionRow(rawOptions[i]);
        if (row) options.push(row);
      }
    }
    block.terms = {
      line: str(own(terms, 'line')),
      options,
      amounts: hailAmounts(own(terms, 'amounts')),
    };
  }
  return block;
}

function copyEvents(agent) {
  const src = agent && Array.isArray(agent.events) ? agent.events : [];
  const out = [];
  const start = src.length > EVENT_CAP ? src.length - EVENT_CAP : 0;
  for (let i = start; i < src.length; i++) {
    const row = sanitizeEvent(src[i]);
    if (row) out.push(row);
  }
  return out;
}

function channel(src, paused) {
  const o = src && typeof src === 'object' ? src : null;
  let reason = o ? str(o.reason) : '';
  if (reason === 'pause' && paused !== true) reason = '';
  const out = {
    engaged: !!(o && o.engaged === true),
    reason,
  };
  const mode = o ? str(o.mode) : '';
  if (mode) out.mode = mode;
  const phase = o ? str(o.phase) : '';
  if (phase) out.phase = phase;
  if (mode === 'dock') {
    out.range = num(o.range, 0);
    out.progress = Math.max(0, Math.min(1, num(o.progress, 0)));
  }
  return out;
}

/**
 * Issue #183: the route helm channel, plus the queued dock intent when one is
 * armed. `queuedDock` is the destination system the berth was asked for; it is
 * absent whenever nothing is queued, and it disappears the moment the dock
 * helm takes over (autopilot.mode is 'dock' from then on).
 */
function apChannel(ctx, paused) {
  const out = channel(ctx && ctx.autopilot, paused);
  let dest = '';
  try {
    dest = queuedDockDest();
  } catch {
    dest = '';
  }
  if (typeof dest === 'string' && dest) out.queuedDock = dest;
  return out;
}

function amChannel(ctx, paused) {
  const out = channel(ctx && ctx.automine, paused);
  const status = automineOreStatus(ctx);
  out.installed = status.installed === true;
  out.hasLaser = status.hasLaser === true;
  out.laserTier = status.laserTier;
  out.ore = status.ore;
  out.phase = str(ctx?.automine?.phase);
  out.availableOres = status.availableOres.slice();
  return out;
}

function sessionPhase(ctx) {
  const death = ctx && ctx.deathApi;
  if (death && typeof death.isOpen === 'function') {
    try {
      if (death.isOpen() === true) return 'dead';
    } catch {
      /* treat as closed */
    }
  }
  const title = ctx && ctx.titleApi;
  if (title && typeof title.isOpen === 'function') {
    try {
      if (title.isOpen() === true) return 'title';
    } catch {
      /* treat as closed */
    }
  }
  const origins = ctx && ctx.originsApi;
  if (origins && typeof origins.isOpen === 'function') {
    try {
      if (origins.isOpen() === true) return 'origin';
    } catch {
      /* treat as closed */
    }
  }
  return 'playing';
}

/**
 * Issue #204: the session block. While the origin overlay owns the screen the
 * agent cannot read the rows a player sees, and chooseOrigin wants an id — so
 * the live menu rides the observation as {id,title,digit} in Digit order.
 * Authored fields into a fresh array every call: no overlay object escapes,
 * and a malformed row is dropped rather than published. Outside the origin
 * phase the key is absent, so a flying or docked session is unchanged.
 */
function sessionBlock(phase) {
  const out = { phase };
  if (phase !== 'origin') return out;
  let rows = null;
  try {
    rows = originChoices();
  } catch {
    rows = null;
  }
  const origins = [];
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const id = str(row.id);
      const title = str(row.title);
      const digit = num(row.digit, 0);
      if (!id || !title || !Number.isInteger(digit) || digit < 1) continue;
      origins.push({ id, title, digit });
    }
  }
  out.origins = origins;
  return out;
}

/**
 * Dynamic per-command availability (v2 discovery): phase, dock/service,
 * overlay, helm ownership and targeting-range reasons. Cheap flag-level gating
 * only — the authoritative validation still happens inside act().
 */
function availabilityBlock(ctx, phase, control) {
  const flags = ctx.flags && typeof ctx.flags === 'object' ? ctx.flags : {};
  const paused = flags.paused === true;
  const held = flags.berthHold === true;
  const docked = flags.docked === true;
  const hailOpenF = flags.hailOpen === true;
  const gateSelecting = !!(
    ctx.gate
    && ctx.gate.selecting === true
    && !(typeof ctx.gate.destination === 'string' && ctx.gate.destination)
  );
  const helm = !!(
    (ctx.autopilot && ctx.autopilot.engaged === true)
    || (ctx.world && ctx.world.nav && ctx.world.nav.autopilot === true)
    || (ctx.automine && ctx.automine.engaged === true)
    || (ctx.flee && ctx.flee.engaged === true)
  );
  const combat = control.owner === 'combat';
  const out = {};
  for (let i = 0; i < COMMAND_NAMES.length; i++) {
    const name = COMMAND_NAMES[i];
    let reason = '';
    let overlayDetail = ''; // issue #267: the surface an 'overlay' refusal names
    let rangeDetail = ''; // issue #316: the targeting-ceiling sentence selectTarget refuses with
    if (name === 'clearControl') {
      // Idempotent cancellation is available through overlays and pause.
    } else if (paused && !(name === 'ping' || name === 'disable' || name === 'startGame' || name === 'chooseOrigin')) {
      reason = 'paused';
    } else if (held && name !== 'ping' && name !== 'disable') {
      reason = 'held';
    } else if (name === 'chooseShadowDossier') {
      if (docked) reason = 'docked';
      else if (ctx.gate?.jumping) reason = 'jumping';
      else if (phase !== 'playing') reason = 'phase';
      else if (!(ctx.world.jobs || []).some((j) => j.state === 'accepted'
        && (ctx.stationDesk?.peekShadow?.(j)?.deep?.canStart || j.shadow?.deep?.state === 'pursuing'))) reason = 'no-eligible-assignment';
    } else if (name === 'dock') {
      if (!(ctx.station && ctx.station.inZone === true)) reason = 'range';
    } else if (name === 'undock' || name === 'openService' || name === 'acceptJob' || name === 'abandonJob'
      || name === 'trade' || name === 'repairAll' || name === 'feed' || name === 'stationAction') {
      if (!docked || (name === 'abandonJob' && stationService(ctx) !== 'jobs')) reason = 'no-service';
    } else if (name === 'fitSlot' || name === 'clearSlot' || name === 'confirmRefit'
      || name === 'sellModule' || name === 'applyPreset' || name === 'savePreset' || name === 'restockAll') {
      const svc = stationService(ctx);
      if (!docked || (svc !== 'outfitting' && svc !== 'shipyard')) reason = 'no-service';
    } else if (combat && ['engageAutopilot', 'engageAutomine', 'afterburner', 'approachDock'].includes(name)) {
      reason = 'helm';
    } else if (name === 'selectTarget') {
      if (docked) reason = 'docked';
      else {
        // Issue #316: discovery agrees with act(). When no cycle candidate sits
        // inside the targeting ceiling, the entry carries reason 'range' and
        // the same detail sentence an id-specific refusal would quote for the
        // nearest known target, so a runner flies closer instead of retrying.
        const read = agentTargetRangeRead(ctx);
        if (!read.inRange && read.detail) {
          reason = 'range';
          rangeDetail = read.detail;
        }
      }
    } else if (name === 'selectSubsystem') {
      if (docked) reason = 'docked';
      else if (flags.chartOpen === true) { reason = 'overlay'; overlayDetail = 'galaxy chart open'; }
      else if (ctx.gate && ctx.gate.jumping === true) reason = 'jumping';
      else if (!lockIsShip(ctx.targets?.current)) reason = ctx.targets?.current ? 'lock-kind' : 'no-service';
    } else if (name === 'selectGateDestination' || name === 'abortGateSelection') {
      if (docked) reason = 'docked';
      else if (!gateSelecting) reason = 'inactive';
      else if (!ctx.gateApi
        || typeof ctx.gateApi.selectDestination !== 'function'
        || typeof ctx.gateApi.abortSelection !== 'function') {
        reason = 'no-service';
      }
    } else if (name === 'setWeaponGroup' || name === 'afterburner' || name === 'approachDock') {
      if (docked) reason = 'docked';
    } else if (name === 'setControl' || name === 'setCombatIntent') {
      // Issue #267: 'overlay' always names its surface via entry.detail —
      // the published card flags (hail/chart/berth) and the play surfaces
      // the flags don't publish (title, models browser, typing focus,
      // settings) so observe() agrees with the act() refusal receipt.
      if (docked) reason = 'docked';
      else if (phase !== 'playing') reason = 'phase';
      else if (ctx.gate && ctx.gate.jumping === true) reason = 'jumping';
      else if (flags.chartOpen === true) { reason = 'overlay'; overlayDetail = 'galaxy chart open'; }
      else if (flags.berthOpen === true) { reason = 'overlay'; overlayDetail = 'berth panel open'; }
      else if (name === 'setControl' && hailOpenF) { reason = 'overlay'; overlayDetail = 'hail card open'; }
      else {
        const oc = overlayCause(ctx);
        if (oc) { reason = 'overlay'; overlayDetail = oc + ' owns the screen'; }
      }
      if (!reason) {
        if (helm) reason = 'helm';
        else if (name === 'setControl' && combat) reason = 'helm';
        else if (name === 'setCombatIntent' && control.owner === 'manual') reason = 'helm';
        else if (name === 'setCombatIntent' && flags.matchSpeed) reason = 'match-speed';
      }
    } else if (name === 'recover') {
      if (phase !== 'dead') reason = 'no-service';
    } else if (name === 'startGame') {
      if (phase !== 'title') reason = 'no-service';
    } else if (name === 'chooseOrigin') {
      if (phase !== 'origin') reason = 'no-service';
    } else if (name === 'hailResolve') {
      // Issue #100: discovery agrees with act(). The berth outranks the card,
      // so a docked planner is told 'docked' and never sees an open hail it
      // could not resolve anyway.
      if (docked) reason = 'docked';
      else if (!hailOpenF) reason = 'closed';
    }
    const entry = { ok: reason === '', reason };
    // Issue #267: the entry names the surface the same way act() detail does.
    if (reason === 'overlay' && overlayDetail) entry.detail = overlayDetail;
    // Issue #316: the entry quotes the same targeting-ceiling sentence.
    else if (reason === 'range' && rangeDetail) entry.detail = rangeDetail;
    out[name] = entry;
  }
  return out;
}

/** Structured docked panel view (v2): rows + clickable actions + notice. */
function stationView(ctx, docked) {
  if (!docked) return null;
  const desk = ctx.stationDesk;
  if (!desk || typeof desk.peekView !== 'function') return null;
  try {
    const view = desk.peekView();
    if (!view || typeof view !== 'object') return null;
    return {
      level: view.level === 2 ? 2 : 1,
      service: typeof view.service === 'string' && view.service ? view.service : null,
      notice: str(view.notice),
      pending: view.pending === true,
      rows: Array.isArray(view.rows) ? view.rows : [],
      actions: Array.isArray(view.actions) ? view.actions : [],
    };
  } catch {
    return null;
  }
}

/** Mounted hull active fit & computed Power/Mass/Heat budgets (Phase 2 — #442). */
function shipFitBlock(ctx, player) {
  try {
    const hangar = ctx?.world?.hangar;
    const mounted = hangar && Array.isArray(hangar.hulls) && typeof hangar.mountedId === 'string'
      ? (hangar.hulls.find((r) => r && r.id === hangar.mountedId) ?? null)
      : null;
    const classKey = mounted?.classKey || player?.classKey || 'light';
    const faction = mounted?.faction || player?.faction || 'independent';
    const layout = getHullLayout(classKey) ?? getHullLayout('light');
    const rawFit = mounted?.fit && typeof mounted.fit === 'object' ? mounted.fit : buildStockFit(layout.classKey);
    const cargoList = Array.isArray(ctx.cargo) ? ctx.cargo : (Array.isArray(mounted?.cargo) ? mounted.cargo : []);
    let cargoUnits = 0;
    for (let i = 0; i < cargoList.length; i++) {
      const c = cargoList[i];
      if (c && Number.isFinite(c.units) && c.units > 0) cargoUnits += c.units;
    }
    const resolved = resolveShipFit({ classKey: layout.classKey, faction, fit: rawFit }, { cargoUnits });
    const sockets = {};
    for (let i = 0; i < layout.slotOrder.length; i++) {
      const sid = layout.slotOrder[i];
      if (!Object.prototype.hasOwnProperty.call(rawFit, sid)) continue;
      const e = rawFit[sid];
      const mod = e && typeof e.mod === 'string' ? getModule(e.mod) : null;
      if (!mod) continue;
      sockets[sid] = {
        mod: mod.id,
        name: mod.name,
        tier: mod.tier,
        size: mod.size,
        layer: mod.layer,
        ...(Number.isInteger(e.group) ? { group: e.group } : {}),
        ...(Number.isInteger(e.ammo) ? { ammo: e.ammo } : {}),
      };
    }
    return {
      fit: {
        hullId: mounted?.id || null,
        classKey: layout.classKey,
        faction,
        sockets,
        fireGroups: resolved.fireGroups,
        turrets: resolved.turrets,
        roleTags: resolved.roleTags,
      },
      budgets: {
        reactorMW: resolved.reactorMW,
        usedMW: resolved.usedMW,
        spareMW: resolved.spareMW,
        powerOk: resolved.powerOk,
        powerMax: resolved.powerMax,
        powerRegen: resolved.powerRegen,
        dryMass: resolved.dryMass,
        modulesMass: resolved.modulesMass,
        cargoMass: resolved.cargoMass,
        totalMass: resolved.totalMass,
        optMass: resolved.optMass,
        massRatio: resolved.massRatio,
        speedMult: resolved.speedMult,
        turnMult: resolved.turnMult,
        stopMult: resolved.stopMult,
        heatMax: resolved.heatMax,
        coolPerSec: resolved.coolPerSec,
        overheatUnlockAt: resolved.overheatUnlockAt,
        hullMax: resolved.hullMax,
        screenMax: resolved.screenMax,
        shellMax: resolved.shellMax,
        shieldMax: resolved.shieldMax,
        cargoCapacity: resolved.cargoCapacity,
        dpsEstimate: resolved.dpsEstimate,
        miningTier: resolved.miningTier,
        scannerTier: resolved.scannerTier,
        hasAutomine: resolved.hasAutomine === true,
      },
    };
  } catch {
    return { fit: null, budgets: null };
  }
}

/** Structured Drydock snapshot when docked on outfitting or shipyard. */
function drydockBlock(ctx, docked, service) {
  if (!docked || (service !== 'outfitting' && service !== 'shipyard')) return null;
  const desk = ctx.stationDesk;
  if (!desk || typeof desk.peekDrydock !== 'function') return null;
  try {
    return desk.peekDrydock() || null;
  } catch {
    return null;
  }
}

/**
 * v2 snapshot. Missing ctx → no-ctx envelope and omit the rest.
 */
export function buildObservation(ctx) {
  try {
    if (missingCtx(ctx)) return noCtxObservation();

    // A suspended tab can cross the combat wall deadline between frames.
    // Expire before copying ship holds, then use one coherent control snapshot.
    const control = agentControlStatus(ctx);
    // Issue #121: wall age of the latest rendered frame, so a frozen t with
    // paused false reads as a suspended loop rather than a crash.
    const frame = agentFrameClock(ctx);

    const flags = ctx.flags && typeof ctx.flags === 'object' ? ctx.flags : {};
    const world = ctx.world && typeof ctx.world === 'object' ? ctx.world : {};
    const ship = ctx.ship && typeof ctx.ship === 'object' ? ctx.ship : {};
    const player = ctx.player && typeof ctx.player === 'object' ? ctx.player : null;
    const input = ctx.input && typeof ctx.input === 'object' ? ctx.input : {};
    const bio = ctx.bio && typeof ctx.bio === 'object' ? ctx.bio : {};
    const gate = ctx.gate && typeof ctx.gate === 'object' ? ctx.gate : {};
    const station = ctx.station && typeof ctx.station === 'object' ? ctx.station : {};
    const agent = ctx.agent && typeof ctx.agent === 'object' ? ctx.agent : null;
    const object = ship.object && typeof ship.object === 'object' ? ship.object : null;
    const origin = object ? vec3(object.position) : null;
    const group = weaponGroup(input);
    const current = ctx.targets && ctx.targets.current ? ctx.targets.current : null;
    const docked = flags.docked === true;
    const hailOpen = flags.hailOpen === true;
    const service = stationService(ctx);
    const stationPos = station.position && typeof station.position === 'object'
      ? station.position
      : null;
    const stationVec = stationPos ? vec3(stationPos) : null;
    const stationRange = rangeTo(origin, stationVec);
    // Issue #116: ship-local unit bearings (x right, y up, nose -z), the
    // jobs.active[].objective convention, so a runner can fly home or to the
    // active gate with setControl from the public surface alone.
    const quat = object ? object.quaternion : null;
    const stationBearing = origin && stationVec && quat
      ? localDir(quat, stationVec[0] - origin[0], stationVec[1] - origin[1], stationVec[2] - origin[2])
      : null;
    const activeGate = activeGateSnap(ctx, origin, quat);
    const velocity = ship.velocity && typeof ship.velocity === 'object' ? ship.velocity : null;
    const stationClosing = object && stationPos && velocity
      ? losCloseRate(object.position, stationPos, {
        x: -num(velocity.x, 0),
        y: -num(velocity.y, 0),
        z: -num(velocity.z, 0),
      })
      : 0;

    const shipSnap = {
      pos: origin,
      fwd: object ? fwdFromQuat(object.quaternion) : null,
      speed: num(ship.speed, 0),
      throttle: num(input.throttle, 0),
      weaponGroup: group,
      hull: playerNum(player, 'hull'),
      hullMax: playerNum(player, 'hullMax'),
      screen: playerNum(player, 'screen'),
      screenMax: playerNum(player, 'screenMax'),
      shell: playerNum(player, 'shell'),
      shellMax: playerNum(player, 'shellMax'),
      engine: playerNum(player, 'engine'),
      engineMax: playerNum(player, 'engineMax'),
      power: playerNum(player, 'power'),
      heat: playerNum(player, 'heat'),
      overheated: !!(player && player.overheated === true),
      engineOut: !!(player && player.engineOut === true),
      subsystems: subsystemsBlock(player),
      burnerActive: ship.burnerActive === true,
      driftActive: ship.driftActive === true,
      fleeEngaged: !!(ctx.flee && ctx.flee.engaged === true),
    };
    const burnerReadyAt = finiteOrNull(ship.burnerReadyAt);
    if (burnerReadyAt !== null) shipSnap.burnerReadyAt = burnerReadyAt;

    const phase = sessionPhase(ctx);

    const shipSnap2 = shipSnap;
    shipSnap2.fireHeld = input.fireHeld === true;
    const fitInfo = shipFitBlock(ctx, player);
    shipSnap2.fit = fitInfo.fit;
    shipSnap2.budgets = fitInfo.budgets;

    return {
      v: VERSION,
      t: num(world.time, 0),
      frameAgeMs: num(frame.frameAgeMs, 0),
      ok: true,
      error: '',
      agentOptIn: agent ? agent.optIn === true : false,
      capabilities: capabilityManifest(),
      availability: availabilityBlock(ctx, phase, control),
      session: sessionBlock(phase),
      control,
      ship: shipSnap,
      hazards: { sun: solarHazard(ctx, origin) },
      flags: {
        docked,
        combat: flags.combat === true,
        paused: flags.paused === true,
        suspended: frame.suspended === true,
        chartOpen: flags.chartOpen === true,
        hailOpen,
        berthOpen: flags.berthOpen === true,
        berthHold: flags.berthHold === true,
        holdOpen: flags.holdOpen === true,
        matchSpeed: flags.matchSpeed === true,
        camera: cameraMode(flags),
        fullStop: input.fullStop === true,
      },
      world: {
        currentSystem: str(world.currentSystem),
        credits: num(world.credits, 0),
        fear: num(world.fear, 0),
        reputation: reputationBlock(ctx),
        cargoCapacity: num(ctx.cargoCapacity, 0),
        cargo: cargoRows(ctx),
        scanner: num(world.scanner, 0),
        miningLaser: num(world.miningLaser, 0),
        concealedMounts: world.concealedMounts === true,
      },
      bio: {
        mood: str(bio.mood) || 'serene',
        hunger: num(bio.hunger, 0),
        wounds: num(bio.wounds, 0),
        bond: num(bio.bond, 0),
      },
      nav: navSnap(ctx, world),
      gate: {
        inZone: gate.inZone === true,
        nearTo: typeof gate.nearTo === 'string' ? gate.nearTo : null,
        jumping: gate.jumping === true,
        selecting: gate.selecting === true && !(typeof gate.destination === 'string' && gate.destination),
        selectRoutes: gateSelectRoutes(gate),
        progress: num(gate.progress, 0),
        destination: typeof gate.destination === 'string' ? gate.destination : null,
        to: activeGate ? activeGate.to : null,
        kind: activeGate ? activeGate.kind : null,
        source: activeGate ? activeGate.source : null,
        range: activeGate ? activeGate.range : null,
        bearing: activeGate ? activeGate.bearing : null,
      },
      station: {
        inZone: station.inZone === true,
        name: str(station.name),
        systemName: str(station.systemName),
        range: num(stationRange, 0),
        bearing: stationBearing,
        closingSpeed: num(stationClosing, 0),
        service,
        services: docked ? DOCK_KEY_SERVICES.slice() : [],
        view: stationView(ctx, docked),
        drydock: drydockBlock(ctx, docked, service),
      },
      jobs: jobsBlock(ctx, docked),
      market: marketBlock(ctx, docked, service),
      targets: {
        current: describeTarget(ctx, origin, current, true, quat),
        part: healSubsysPart(ctx?.targets?.part),
        nearby: nearbyTargets(ctx, origin, current, group, object ? object.quaternion : null),
        aim: aimDigestOf(ctx),
      },
      hail: hailBlock(ctx, hailOpen),
      autopilot: apChannel(ctx, flags.paused === true),
      automine: amChannel(ctx, flags.paused === true),
      lastIntent: copyLastIntent(agent && agent.lastIntent),
      events: copyEvents(agent),
    };
  } catch {
    return noCtxObservation();
  }
}
