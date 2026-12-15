/**
 * Faction War economy, standing & contract-deduplication helpers (Issue #506).
 *
 * Pure, prototype-safe, zero-THREE, zero-DOM, zero-RNG single source of truth
 * shared by `station.js` (war contract quotes, cross-faction quarry dedup,
 * settlement) and `kill-standing.js` (sanctioned war-quarry kill standing).
 *
 * Invariants:
 *  - Zero new save `WORLD_FIELDS` (payQuoted is stamped on accept using the
 *    existing job schema; standing writes stay on `ctx.world.reputation`).
 *  - Zero `Math.random()` draws.
 *  - `PATROL_REWARD = 300`, `KILL_STANDING_DELTA = -5`, `WAR_TARGET_DELTA = -2`,
 *    and `RESTITUTION_UU = 1200` / `REMOTE_RESTITUTION_UU = 1500` stay intact
 *    for non-war contracts and uncontracted criminal kills.
 */

import { SYSTEMS, FACTIONS, rankFor } from './state.js';
import { standingRead } from './data-trade.js';

const RESERVED_KEYS = new Set([
  '__proto__', 'prototype', 'constructor', 'toString', 'valueOf',
  'hasOwnProperty', '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
]);

const WAR_RECORD_ID = /^rec-(0|[1-9][0-9]*)$/;

/** Default base payout (UU) for a sanctioned faction-war patrol strike. */
export const WAR_REWARD_BASE = 600;

/**
 * Authored war-strike base payout by target hull class (UU), before employer
 * standing-rank scaling and origin epic / faction-service multipliers.
 * Live faction patrols spawn as `heavy` (`600 UU`, scaling up to `990 UU` at
 * Sworn before epic/service modifiers).
 */
export const WAR_CLASS_BASE_UU = Object.freeze({
  light: 450,
  cutter: 525,
  heavy: 600,
  freighter: 550,
  ace: 750,
  frigate: 950,
});

/**
 * Employer standing-rank payout multiplier for war contracts:
 * - tier <= 0 (Marked / Suspect / Stranger): 1.00x
 * - tier === 1 (Known, +10..+24): 1.20x (+20%)
 * - tier === 2 (Trusted, +25..+49): 1.40x (+40%)
 * - tier >= 3 (Sworn, +50+): 1.65x (+65%)
 */
export const WAR_RANK_PAY_MULT = Object.freeze({
  0: 1.0,
  1: 1.2,
  2: 1.4,
  3: 1.65,
});

/**
 * Target-faction standing delta applied on destruction (`kill-standing.js`)
 * when the destroyed patrol is the bound quarry of a live, accepted faction
 * war contract. Combined with `WAR_TARGET_DELTA = -2` on war settlement
 * (`station.js`), each sanctioned strike totals `-3` target standing (8 strikes
 * before `< -25` gate lockout; 9th locks out at `-27`), while uncontracted
 * patrol/civilian kills keep full `KILL_STANDING_DELTA = -5`.
 */
export const WAR_KILL_STANDING_DELTA = -1;

function isSafeKey(value) {
  return typeof value === 'string' && value.length > 0 && !RESERVED_KEYS.has(value);
}

function ownString(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return '';
  if (!Object.hasOwn(obj, key)) return '';
  const v = obj[key];
  return typeof v === 'string' ? v : '';
}

/** Authored war-strike base pay (UU) for a target hull `classKey`. */
export function warClassBasePay(classKey) {
  if (!isSafeKey(classKey) || !Object.hasOwn(WAR_CLASS_BASE_UU, classKey)) {
    return WAR_REWARD_BASE;
  }
  const n = WAR_CLASS_BASE_UU[classKey];
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : WAR_REWARD_BASE;
}

/** Employer standing-rank pay multiplier for war contracts (`1.0`..`1.65`). */
export function warRankPayMult(rep = 0) {
  const r = typeof rep === 'number' && Number.isFinite(rep) ? rep : 0;
  const rank = rankFor(r);
  const rawTier = rank && typeof rank.tier === 'number' && Number.isFinite(rank.tier) ? rank.tier : 0;
  const tier = rawTier <= 0 ? 0 : (rawTier >= 3 ? 3 : rawTier);
  return WAR_RANK_PAY_MULT[tier] ?? 1.0;
}

/** Employer faction standing at `originSystem` (fail-closed `0`). */
export function warEmployerStanding(ctx, originSystem) {
  if (!isSafeKey(originSystem) || !Object.hasOwn(SYSTEMS, originSystem)) return 0;
  const fac = SYSTEMS[originSystem]?.faction;
  if (!isSafeKey(fac) || !Object.hasOwn(FACTIONS, fac)) return 0;
  return standingRead(ctx?.world?.reputation, fac);
}

/**
 * Unclamped base payout (UU) for a war contract posted at `originSystem`
 * against `rec` (or fallback `WAR_REWARD_BASE` when `rec` is unavailable),
 * scaling with target hull class and employer standing rank. Callers pass this
 * into `jobPayFor(ctx, originSystem, base)` and `clampJobPay(...)`.
 */
export function warPayBase(ctx, originSystem, rec = null) {
  const classKey = ownString(rec, 'classKey');
  const base = warClassBasePay(classKey);
  const rep = warEmployerStanding(ctx, originSystem);
  const mult = warRankPayMult(rep);
  const out = Math.round(base * mult);
  return Number.isFinite(out) && out > 0 ? out : WAR_REWARD_BASE;
}

/**
 * Set of patrol `recordId`s currently bound by any `accepted` war contract
 * across all origin systems (excluding optional `skipJob`).
 */
export function acceptedWarRecordIds(jobs, skipJob = null) {
  const ids = new Set();
  if (!Array.isArray(jobs)) return ids;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || j === skipJob || typeof j !== 'object') continue;
    if (j.kind !== 'war' || j.state !== 'accepted') continue;
    const rid = ownString(j, 'recordId');
    if (rid) ids.add(rid);
  }
  return ids;
}

/**
 * True when `recordId` is already bound by an `accepted` war contract
 * (excluding optional `skipJob`), preventing cross-faction duplicate-bounty
 * stacking on the same patrol record.
 */
export function isWarRecordAlreadyAccepted(jobs, recordId, skipJob = null) {
  if (typeof recordId !== 'string' || !recordId || !Array.isArray(jobs)) return false;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || j === skipJob || typeof j !== 'object') continue;
    if (j.kind !== 'war' || j.state !== 'accepted') continue;
    if (ownString(j, 'recordId') === recordId) return true;
  }
  return false;
}

function validRivalPatrolDests(origin) {
  if (!isSafeKey(origin) || !Object.hasOwn(SYSTEMS, origin)) return [];
  const def = SYSTEMS[origin];
  const originFac = def?.faction;
  if (!isSafeKey(originFac) || !Object.hasOwn(FACTIONS, originFac)) return [];
  const gates = def?.gates;
  if (!Array.isArray(gates)) return [];
  const out = [];
  for (let i = 0; i < gates.length; i++) {
    const to = gates[i]?.to;
    if (!isSafeKey(to) || !Object.hasOwn(SYSTEMS, to) || to === origin) continue;
    const far = SYSTEMS[to];
    const farFac = far?.faction;
    if (!isSafeKey(farFac) || !Object.hasOwn(FACTIONS, farFac)) continue;
    if (farFac === originFac) continue;
    const patrols = far?.cast?.patrols;
    if (!Number.isFinite(patrols) || patrols <= 0) continue;
    if (!out.includes(to)) out.push(to);
  }
  return out;
}

/**
 * Fail-closed predicate for `kill-standing.js`: returns `true` iff `ship` is
 * a patrol hull (`role === 'patrol'`, non-ace) bound by a live, non-expired,
 * accepted faction war contract whose validated target faction matches
 * `victimFaction`. Civilians, uncontracted patrols, offered-only or expired
 * rows, and tampered records return `false` so they take full
 * `KILL_STANDING_DELTA = -5`.
 */
export function isSanctionedWarPatrolKill(ctx, ship, victimFaction) {
  if (!isSafeKey(victimFaction) || victimFaction === 'independent' || !Object.hasOwn(FACTIONS, victimFaction)) {
    return false;
  }
  const rec = ship && typeof ship === 'object' ? ship.record : null;
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
  const recId = ownString(rec, 'id');
  if (!recId || !WAR_RECORD_ID.test(recId)) return false;
  if (ownString(rec, 'role') !== 'patrol') return false;
  if (ownString(rec, 'classKey') === 'ace') return false;
  const jobs = ctx?.world?.jobs;
  if (!Array.isArray(jobs)) return false;
  const now = ctx?.world?.time;
  const hasNow = typeof now === 'number' && Number.isFinite(now);
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || typeof j !== 'object' || Array.isArray(j)) continue;
    if (j.kind !== 'war' || j.state !== 'accepted') continue;
    if (ownString(j, 'recordId') !== recId) continue;
    if (Object.hasOwn(j, 'need') && j.need !== 1) continue;
    if (hasNow && typeof j.deadline === 'number' && Number.isFinite(j.deadline) && now >= j.deadline) {
      continue;
    }
    const origin = ownString(j, 'originSystem');
    if (!origin || !Object.hasOwn(SYSTEMS, origin)) continue;
    const originFac = SYSTEMS[origin]?.faction;
    if (!isSafeKey(originFac) || !Object.hasOwn(FACTIONS, originFac) || originFac === victimFaction) {
      continue;
    }
    const candidates = validRivalPatrolDests(origin);
    if (candidates.length === 0) continue;
    const rawDest = ownString(j, 'destSystem');
    const dest = rawDest && candidates.includes(rawDest) ? rawDest : candidates[0];
    if (SYSTEMS[dest]?.faction === victimFaction) return true;
  }
  return false;
}
