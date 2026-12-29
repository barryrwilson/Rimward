import '../ui/screens.css';
import { createShipState, SHIP_CLASSES, SYSTEMS, FACTIONS, U, JUMP, COMMODITIES, ORE_TYPES, DEFENSE, SUBSYSTEM_KEYS } from './state.js';
import { PHY } from './physics.js';
import { COURIER_SHADOW } from './state.js';
import { sanitizeShadowState, isShadowRecordId, shadowRecordId, shadowConflictJobValid } from './courier-shadow.js';
import {
  sanitizeHangar,
  sanitizeLocker,
  parkMounted,
  healPlayerHullKind,
  rebuildStarterHangar,
  starterShipSpecForOrigin,
  syncMountedToPlayer,
  syncMountedWeaponMirrors,
  applyMountedFlight,
} from './hangar.js';
import { isDataCommodity, sanitizeDataCargoRow } from './data-trade.js';
import { sanitizeNav } from './nav.js';
import { canOpenPlayCard, playSurfaceBlocked, setBerthHold, settingsOwnsScreen } from '../systems/overlay-policy.js';
import { decodeKeyCode } from '../systems/key-code.js';
import { codeOf } from '../systems/bindings.js';
import { noteSessionEvent } from './agent-schema.js';
import { disengageFlee } from './agent-flee.js';
import {
  sanitizeEscapeRecord, readEscape, escapeActive, applyCondition, applyPeace,
  captureCondition, escapeRoleMode, escapeYielded,
} from './npc-escape.js';
import { sanitizeDerelictRecord, applyDerelictLive, sanitizeClaimedHulls } from './derelict.js';
import { sanitizeHaulRecord } from './pirate-haul.js';
import { sanitizePrizeRecord } from './prize.js';
import { asteroidMinableCount, ASTEROID_MINABLE_CAP } from './asteroid-fields.js';
// The re-entry hydration both paths share (issue #68). npc.js does not import
// save.js, so this direction adds no cycle.
import { applyEscapeMotion, applyEscapeIntent } from '../systems/npc.js';
import { disengage as disengageAutopilot } from './autopilot.js';
import { normalizeMarketSupply } from './market-supply.js';
import { normalizePriceMemory } from './price-memory.js';
// Issue #340 / #441: pure v1->v2->v3 save migration chain.
import { SAVE_VERSION, migrateSnapshot } from './save-migrate.js';
import { isExploreSlotValid } from './survey-nav.js';

/**
 * Save system — localStorage 'rimward-save-v1', {v:2} envelope (doc §4.4).
 * Issue #340: the envelope is v:2. Historical v:1 blobs — and the berth mirror
 * and manual slots below, which keep their 'rimward-save-v1*' key names — are
 * accepted on load and upgraded ONCE through save-migrate.js before any
 * sanitize/restore/heal: every persisted system-local absolute position is
 * scaled x2 on x/z (authored y is unchanged). The envelope version is the
 * migration signal and the only persisted field the upgrade adds, so a
 * load -> re-save -> load cycle can never double-scale.
 *
 * - AUTOSAVE on 'docked'/'undocked' events, on 'systemLoaded' when
 *   JUMP.saveOnJump (gate travel is the dock/undock analog §4.4), and every
 *   60 s idle in space. Event triggers are consumed via ctx.lastEvents.
 *   Completed station delivery passes, trades, accepted jobs and services
 *   with persisted effects request saves after their complete mutations.
 * - SAVE BLOCKED while ctx.gate.jumping (mid-swap state is incoherent — the
 *   'systemLoaded' autosave fires once the jump completes) and during active
 *   encounters: a hostile live ship within U.ENCOUNTER_BUBBLE while the
 *   combat flag is set. Blocked or failed autosaves retain a session-only
 *   request and retry in 5 s, including while docked, through the same gates.
 *   Mid-jump, encounter and storage failures emit 'saveBlocked' with their
 *   reason; identical pending warnings are deduplicated. Restore clears
 *   pending requests so a discarded timeline cannot write later.
 * - LOAD at init (save.js is constructed second-to-last, after ship/world):
 *   a stored snapshot is restored wholesale — world fields (including
 *   currentSystem, per-system markets, record banks, jumpGraceUntil), cargo,
 *   bio, player state record, ship position/quaternion. When the restored
 *   system differs from the live one, ctx.world.prices is rebound to that
 *   system's market table and 'systemLoaded' is emitted so every module
 *   (station, solarsystem, asteroids, world/traffic, hud) rebuilds into the
 *   saved system on the next frame. Restore also re-adopts any live ships'
 *   record refs into the restored bank (healLiveRecords — live ships can
 *   outlive a restore with orphaned pre-restore record objects) and heals
 *   bank `live` flags, so same-system restores (death recovery, no
 *   'systemLoaded' emit) can't strand a record as never-re-instantiable.
 * - MANUAL SLOTS ("Berth Records", KeyL — SPACE ONLY): three manual slots
 *   beside the autosave, localStorage keys 'rimward-save-v1-slot-1..3' with
 *   the same v:2 snapshot envelope (a v:1 slot migrates on load). KeyL toggles the panel — opens only
 *   while flying (!docked, !paused, not dead). Session berthHold freezes
 *   player flight, AP steering, gate emit, jump charge, and player DPS.
 *   This is not KeyP pause. L/Escape close unless a gate charge, jump, or
 *   flying Autopilot was interrupted — then the desk stays until RESUME
 *   or LOAD. Each row shows its berth's date,
 *   system name, and credits; manual rows get a Save button, every row a
 *   Load button (disabled while the berth is empty or corrupt). Manual
 *   saves share the autosave gating (hostile within the encounter bubble
 *   → 'saveBlocked'), except a mid-jump manual save is refused with a
 *   'Mid-jump — berth record refused.' toast; an autosave reports that it
 *   will retry instead. The panel closes itself if the ship docks or dies.
 *   Boot load and death recovery still read ONLY the autosave key — manual berths
 *   are only ever restored explicitly from the panel.
 * - TITLE SCREEN (wave 40, src/systems/title.js): queries hasAutosave() to
 *   decide whether to show CONTINUE; a confirmed NEW GAME calls clearAutosave()
 *   then reloads with a sessionStorage marker — manual berths survive this
 *   path, so an explicitly-saved berth is never erased by starting fresh.
 * - DEATH (§4.4 / RW-005 option 1): consumes 'playerDestroyed' → overlay →
 *   reload the last save (or a fresh start at Freehold when no save exists).
 *   No corpse run, no insurance, no UU charge. Copy must say that. Emits the
 *   commLine 'She limped home.' on recovery, a second commLine receipt
 *   (rewind seconds and the hold's loss), then authored `recovered`
 *   { source: 'autosave'|'berth'|'fresh', rewindSeconds, lostCargo, lostUnits }.
 *   Issue #125 BERTH RECOVERY: the docked / undocked checkpoints (and any
 *   save taken while docked) mirror their blob into BERTH_KEY and stamp the
 *   autosave lineage (`berth: true` on the checkpoint, `berthSavedAt` on
 *   every later autosave). A death within BERTH_RECOVERY_WINDOW of a
 *   mid-flight autosave — the fight had already begun when that save was
 *   taken — returns to the berth mirror when its savedAt matches the stamp;
 *   otherwise, and for any legacy blob, the autosave restores as before.
 *   The bio companion survives
 *   either path (§ Bio companion): reload-from-save leaves her mood
 *   'anxious'; freshStart keeps her, wounded +0.4, mood 'pained', bond +0.02.
 *   Restore never copies ctx.agent (optIn / ring). recover() appends recovered
 *   onto the session ring after restore so a world wipe cannot drop it.
 *   Recovery requested while paused (hold timer or skip input) is deferred
 *   and completed from update() on the first unpaused frame: a mid-pause
 *   restore's 'systemLoaded' would rotate out of the frozen loop's event
 *   queue unseen, leaving the environment desynced from the restored system.
 *
 * The snapshot is pure JSON: world.records/recordBanks/incidents/aftermath/
 * markets must stay JSON-plain (they are — world.js/market.js contract).
 * The v1->v2 upgrade (save-migrate.js) rewrites only x/z of absolute positions
 * and recomputes route legLens; it adds no persisted field beyond the envelope
 * version.
 * update() performs no allocation beyond the rare serialize call.
 */

// The storage KEY name is historical and unchanged: the envelope version is
// the migration signal (issue #340), not the key name.
const KEY = 'rimward-save-v1';
// Issue #125: the last BERTH snapshot — the docked / launch checkpoint — kept
// beside the rolling autosave so a death inside an encounter can return to
// the berth instead of the open-space autosave the fight already reached.
// Same v:2 envelope (a v:1 mirror migrates on load); written only by the berth checkpoints below, never by
// an idle or jump autosave. Boot load never reads it.
export const BERTH_KEY = 'rimward-save-v1-berth';
const SLOT_KEYS = ['rimward-save-v1-slot-1', 'rimward-save-v1-slot-2', 'rimward-save-v1-slot-3'];
const IDLE_INTERVAL = 60; // s between in-space autosaves
const BLOCK_RETRY = 5; // s before retrying a combat-blocked autosave
// Issue #125: a mid-flight autosave taken this close before the death was
// taken inside the encounter that killed the hull (saves are refused only
// once a hostile is already in the bubble). Recover at the berth instead.
export const BERTH_RECOVERY_WINDOW = 120; // s
// Session-only requests survive a blocked dock checkpoint. Never persist this
// bookkeeping: a restore must not retry writes from the abandoned timeline.
const pendingAutosaves = new WeakMap();
// Session-only: savedAt of the berth snapshot this timeline descends from.
// Seeded from the restored blob's berthSavedAt; a berth write refreshes it.
const berthStamps = new WeakMap();
const DEATH_HOLD_MS = 2500; // overlay hold before recovery
const DEATH_TITLE = 'SHIP LOST';
const DEATH_LINE_BERTH = 'No UU charge. Credits, cargo, and hull return as they were at your last berth.';
const DEATH_LINE_AUTOSAVE = 'No UU charge. Credits, cargo, and hull return as they were at your last autosave.';
const DEATH_LINE_FRESH = 'No berth record. Credits stay. A starter hull waits at Freehold Drift.';
const DEATH_HINT_BERTH = 'Returning to your last berth… (Enter to skip)';
const DEATH_HINT_AUTOSAVE = 'Returning to your last autosave… (Enter to skip)';
const DEATH_HINT_FRESH = 'Returning to Freehold Drift… (Enter to skip)';

// Whitelist: only these world fields persist. Anything world.js adds for the
// multi-system swap (recordBanks et al.) must stay JSON-plain to ride along.
// 'mystery' ({found:[clueIds], visited:[landmarkIds]}) is created lazily by
// the mystery module (§25) and persists once present.
export const WORLD_FIELDS = [
  'time', 'credits', 'fear', 'reputation', 'currentSystem', 'markets', 'marketSupply', 'priceMemory',
  'recordBanks', 'records', 'incidents', 'aftermath', 'prices',
  'activeEvent', 'milestones', 'jobs', 'scanner', 'shipName',
  'jumpGraceUntil', 'contacts', 'mystery',
  'claimedHulls', // issue #147 follow-up: the player's claimed-hull ledger (derelict.js)
  // wave 6: epics {faction:stageCount} (epics.js), origin id (origins.js),
  // onboarding {seen:[hintIds]} (onboarding.js), aceRivalry (world.js ace arc)
  'epics', 'origin', 'onboarding', 'aceRivalry',
  // wave 7: originArc {calls,lastCallAt,debtCleared,collectorSent,...payoff
  // flags} (world.js origin payoff arcs)
  'originArc',
  // wave 30: concealedMounts Q-ship ownership flag (station.js outfitting,
  // §29 hidden-mounts bluff)
  'concealedMounts',
  // wave 51: miningLaser ladder index 0..3 into MINING_LASERS (station.js
  // outfitting; ctx.world.miningLaser is the only writer target)
  'miningLaser',
  // wave 64: magical hangar { mountedId, hulls } — live hull is a row
  'hangar',
  // Write-through mirrors of the mounted row. Restore overwrites from the row.
  'launcher', 'missileAmmo', 'turret',
  // AST: sparse remaining units { [systemId]: { [indexString]: remainingInt } }
  'fieldOre',
  // Issue #149: mined-out slots { [systemId]: { [indexString]: { at, due, ore, seed, grown } } }
  'fieldRespawn',
  // wave 85: plotted route { dest, path, remaining, status, autopilot }
  'nav',
  // issue #441: magical dock-global spare module locker [{ id, qty }]
  'locker',
  // completed contracts history log [{ id, kind, title, summary, pay, ... }]
  'jobHistory',
];

const SURVIVOR = 'survivor';
export const SAFE_ID = /^[a-z0-9_]+$/i;
export const NAME_MAX = 40;
export const ID_MAX = 64;
const COMMODITY_MAX = 64;
// SAFE_ID matches __proto__; those ids must never become a faction key.
const RESERVED_IDS = new Set([
  '__proto__', 'prototype', 'constructor', 'toString', 'valueOf',
  'hasOwnProperty', '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
]);
const FIELD_ORE_INDEX = /^(0|[1-9][0-9]*)$/;
const FIELD_ORE_SYS_CAP = 32;
const FIELD_ORE_MAX_COUNT = Math.max(360, ASTEROID_MINABLE_CAP);
const FIELD_ORE_MAX_REMAINING = 64;
const MINING_SLOTS_PER_SYSTEM = 2;
const TRADE_SLOTS_PER_SYSTEM = 2;
const HUNT_SLOTS_PER_SYSTEM = 2;
const PASSENGER_SLOTS_PER_SYSTEM = 2;
const EXPLORE_SLOTS_PER_SYSTEM = 2;
const ESPIONAGE_SLOTS_PER_SYSTEM = 2;
// Issue #236: the courier-shadow subtype owns slot 2 and its OWN room, so a
// full board of introductory spy work plus one shadow posting per system
// round-trips without truncating either family.
const SHADOW_SLOTS_PER_SYSTEM = COURIER_SHADOW.slotsPerSystem;
const WAR_SLOTS_PER_SYSTEM = 2;
const JOBS_OVERLAY_HEADROOM = 16;
const CHAIN_ROOM = 7; // UNIQUE_FOUR_HEADROOM + CHAIN_STEPS; do not reset spy/war rooms
const N_SYSTEMS = Object.keys(SYSTEMS).length;
// Live mining+trade+hunt+passenger+explore cap plus espionage room only, plus war room only.
const JOBS_SANITIZE_MAX = 4
  + MINING_SLOTS_PER_SYSTEM * N_SYSTEMS
  + TRADE_SLOTS_PER_SYSTEM * N_SYSTEMS
  + HUNT_SLOTS_PER_SYSTEM * N_SYSTEMS
  + PASSENGER_SLOTS_PER_SYSTEM * N_SYSTEMS
  + EXPLORE_SLOTS_PER_SYSTEM * N_SYSTEMS
  + ESPIONAGE_SLOTS_PER_SYSTEM * N_SYSTEMS
  + SHADOW_SLOTS_PER_SYSTEM * N_SYSTEMS
  + WAR_SLOTS_PER_SYSTEM * N_SYSTEMS
  + JOBS_OVERLAY_HEADROOM
  + CHAIN_ROOM;
const PAY_QUOTED_MAX = 20000;
const TRADE_NEED = 5; // HAUL_UNITS; stuffed other values drop, never heal.
const HUNT_NEED = 1;
const PASSENGER_NEED = 1;
const EXPLORE_NEED = 1;
const ESPIONAGE_NEED = 1;
const WAR_NEED = 1;
const CHAIN_NEED = 1;
const RECORD_ID = /^rec-(0|[1-9][0-9]*)$/;
const JOB_TITLE_MAX = 240;
const JOB_DETAIL_MAX = 720;
export const JOB_HISTORY_MAX = 100;
const JOB_HISTORY_SUMMARY_MAX = 240;
const JOB_HISTORY_OUTCOMES = new Set(['done', 'delivered', 'betrayed']);
const JOB_HISTORY_FIELD_ALLOW = new Set([
  'id', 'kind', 'title', 'summary', 'pay', 'originSystem', 'destSystem',
  'completedAt', 'outcome', 'target',
]);
const JOB_KINDS = new Set(['bounty', 'patrol', 'haul', 'ferry', 'recovery', 'mining', 'trade', 'hunt', 'passenger', 'explore', 'espionage', 'war', 'chain']);
const JOB_STATES = new Set(['offered', 'accepted', 'done', 'failed']);
const UNIQUE_JOB_KIND = {
  'bounty-ace': 'bounty',
  'patrol-lane': 'patrol',
  'haul-provisions': 'haul',
  'ferry-consignment': 'ferry',
};
const JOB_FIELD_ALLOW = new Set([
  'id', 'kind', 'state', 'title', 'detail', 'reward', 'need', 'progress',
  'originSystem', 'destSystem', 'system', 'payQuoted', 'originPrice',
  'target', 'wreckId', 'collected', 'commodity', 'deadline', 'slot',
  'recordId', 'mission', 'shadow',
]);
const CHAIN_ORIGIN = Object.freeze({
  freehold: 'freehold',
  redledger: 'redmarch',
  veridian: 'veridian',
  hollow: 'hollowreach',
});
const CHAIN_DEST2 = Object.freeze({
  freehold: 'veridian',
  redledger: 'veridian',
  veridian: 'freehold',
  hollow: 'redmarch',
});
const CHAIN_IDS = new Set([
  'chain-freehold-1', 'chain-freehold-2', 'chain-freehold-3',
  'chain-redledger-1', 'chain-redledger-2', 'chain-redledger-3',
  'chain-veridian-1', 'chain-veridian-2', 'chain-veridian-3',
  'chain-hollow-1', 'chain-hollow-2', 'chain-hollow-3',
]);

function sanitizeFieldOre(ctx) {
  const raw = ctx.world.fieldOre;
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    delete ctx.world.fieldOre;
    return;
  }
  const keep = new Set();
  const cur = ctx.world.currentSystem;
  if (typeof cur === 'string') keep.add(cur);
  const banks = ctx.world.recordBanks;
  if (banks && typeof banks === 'object' && !Array.isArray(banks)) {
    const bk = Object.keys(banks);
    for (let i = 0; i < bk.length; i++) keep.add(bk[i]);
  }
  const out = {};
  const takeSys = (k) => {
    if (Object.keys(out).length >= FIELD_ORE_SYS_CAP) return;
    if (Object.hasOwn(out, k)) return;
    if (RESERVED_IDS.has(k) || k === '__proto__') return;
    if (!Object.hasOwn(SYSTEMS, k)) return;
    const child = Object.hasOwn(raw, k) ? raw[k] : undefined;
    if (child == null || typeof child !== 'object' || Array.isArray(child)) return;
    const def = SYSTEMS[k];
    let maxIdx = FIELD_ORE_MAX_COUNT;
    if (def && def.field) {
      const cap = Math.max(
        Number.isFinite(def.field.count) ? (def.field.count | 0) : 0,
        asteroidMinableCount(def),
      );
      maxIdx = Math.min(Math.max(0, cap), FIELD_ORE_MAX_COUNT);
    }
    const childOut = {};
    const ck = Object.keys(child);
    for (let j = 0; j < ck.length; j++) {
      const ik = ck[j];
      if (RESERVED_IDS.has(ik) || ik === '__proto__') continue;
      if (!FIELD_ORE_INDEX.test(ik)) continue;
      const idx = +ik;
      if (idx < 0 || idx >= maxIdx) continue;
      const v = Object.hasOwn(child, ik) ? child[ik] : undefined;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > FIELD_ORE_MAX_REMAINING) continue;
      childOut[ik] = v;
    }
    if (Object.keys(childOut).length > 0) out[k] = childOut;
  };
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i++) {
    if (keep.has(keys[i])) takeSys(keys[i]);
  }
  for (let i = 0; i < keys.length; i++) {
    if (!keep.has(keys[i])) takeSys(keys[i]);
  }
  ctx.world.fieldOre = out;
}

// Issue #149: same system/index envelope as fieldOre; a record must name a
// real ore kind and carry finite non-negative times. Bad records drop.
const FIELD_RESPAWN_MAX_TIME = 1e9;
function sanitizeFieldRespawn(ctx) {
  const raw = ctx.world.fieldRespawn;
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    delete ctx.world.fieldRespawn;
    return;
  }
  const out = {};
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (Object.keys(out).length >= FIELD_ORE_SYS_CAP) break;
    if (RESERVED_IDS.has(k) || k === '__proto__') continue;
    if (!Object.hasOwn(SYSTEMS, k)) continue;
    const child = Object.hasOwn(raw, k) ? raw[k] : undefined;
    if (child == null || typeof child !== 'object' || Array.isArray(child)) continue;
    const def = SYSTEMS[k];
    let maxIdx = FIELD_ORE_MAX_COUNT;
    if (def && def.field) {
      const cap = Math.max(
        Number.isFinite(def.field.count) ? (def.field.count | 0) : 0,
        asteroidMinableCount(def),
      );
      maxIdx = Math.min(Math.max(0, cap), FIELD_ORE_MAX_COUNT);
    }
    const childOut = {};
    const ck = Object.keys(child);
    for (let j = 0; j < ck.length; j++) {
      const ik = ck[j];
      if (RESERVED_IDS.has(ik) || ik === '__proto__') continue;
      if (!FIELD_ORE_INDEX.test(ik)) continue;
      const idx = +ik;
      if (idx < 0 || idx >= maxIdx) continue;
      const rec = Object.hasOwn(child, ik) ? child[ik] : undefined;
      if (rec == null || typeof rec !== 'object' || Array.isArray(rec)) continue;
      const at = rec.at;
      const due = rec.due;
      const ore = rec.ore;
      const seed = rec.seed;
      if (typeof at !== 'number' || !Number.isFinite(at) || at < 0 || at > FIELD_RESPAWN_MAX_TIME) continue;
      if (typeof due !== 'number' || !Number.isFinite(due) || due < 0 || due > FIELD_RESPAWN_MAX_TIME) continue;
      if (typeof ore !== 'string' || RESERVED_IDS.has(ore) || !Object.hasOwn(ORE_TYPES, ore)) continue;
      if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > 0x7fffffff) continue;
      childOut[ik] = { at, due, ore, seed, grown: rec.grown === true };
    }
    if (Object.keys(childOut).length > 0) out[k] = childOut;
  }
  if (Object.keys(out).length === 0) {
    delete ctx.world.fieldRespawn;
    return;
  }
  ctx.world.fieldRespawn = out;
}

function reservedId(value) {
  if (typeof value !== 'string' || !value) return true;
  return RESERVED_IDS.has(value) || RESERVED_IDS.has(value.toLowerCase());
}

/** Hyphen-token job ids. Do not SAFE_ID.test the full string (hyphens on live ids). */
function jobIdTokens(id) {
  if (typeof id !== 'string' || id.length < 1 || id.length > ID_MAX) return null;
  if (id.charAt(0) === '-' || id.charAt(id.length - 1) === '-') return null;
  if (id.includes('--')) return null;
  if (reservedId(id)) return null;
  const tokens = id.split('-');
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t || !SAFE_ID.test(t) || reservedId(t)) return null;
  }
  return tokens;
}

function sanitizeJobSystem(value) {
  if (typeof value !== 'string' || !value || value.length > ID_MAX) return null;
  if (reservedId(value)) return null;
  return Object.hasOwn(SYSTEMS, value) ? value : null;
}

function espionageDestEligible(origin, dest) {
  if (!origin || !dest || origin === dest) return false;
  if (!Object.hasOwn(SYSTEMS, origin) || !Object.hasOwn(SYSTEMS, dest)) return false;
  const home = SYSTEMS[origin];
  const far = SYSTEMS[dest];
  if (!home || !far || !home.station || !far.station) return false;
  const employer = home.faction;
  const targetFac = far.faction;
  if (typeof employer !== 'string' || !Object.hasOwn(FACTIONS, employer) || employer === 'unknowables') {
    return false;
  }
  if (typeof targetFac !== 'string' || !Object.hasOwn(FACTIONS, targetFac) || targetFac === 'unknowables') {
    return false;
  }
  return targetFac !== employer;
}

function clampQuoted(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const u = Math.round(value);
  if (u < 0) return 0;
  return u > PAY_QUOTED_MAX ? PAY_QUOTED_MAX : u;
}

function jobText(value, max) {
  if (typeof value !== 'string') return null;
  const cleaned = stripControlChars(value).trim().slice(0, max);
  return cleaned || null;
}

function uniqueJobId(id) {
  return Object.hasOwn(UNIQUE_JOB_KIND, id);
}

function miningNFromId(id) {
  const parts = id.split('-');
  return +parts[parts.length - 1];
}

function sanitizeOneJob(raw) {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const keys = Object.keys(raw);
  const src = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (reservedId(k) || k === '__proto__') continue;
    if (!JOB_FIELD_ALLOW.has(k)) continue;
    if (!Object.hasOwn(raw, k)) continue;
    src[k] = raw[k];
  }
  const kind = src.kind;
  const state = src.state;
  if (!JOB_KINDS.has(kind) || !JOB_STATES.has(state)) return null;
  // Issue #236: the subtype markers exist for the espionage family only. A
  // stuffed `mission`/`shadow` on any other kind is malformed input, never a
  // silent upgrade — and it can never become a payable introductory job.
  if (kind !== 'espionage' && (src.mission !== undefined || src.shadow !== undefined)) return null;
  const tokens = jobIdTokens(src.id);
  if (!tokens) return null;
  const id = src.id;
  if (uniqueJobId(id)) {
    if (UNIQUE_JOB_KIND[id] !== kind) return null;
  } else if (kind === 'mining') {
    if (tokens.length !== 3 || tokens[0] !== 'mine') return null;
    if (!Object.hasOwn(SYSTEMS, tokens[1])) return null;
    if (!FIELD_ORE_INDEX.test(tokens[2])) return null;
  } else if (kind === 'trade') {
    if (tokens.length !== 3 || tokens[0] !== 'trade') return null;
    if (!Object.hasOwn(SYSTEMS, tokens[1])) return null;
    if (!FIELD_ORE_INDEX.test(tokens[2])) return null;
  } else if (kind === 'hunt') {
    if (tokens.length !== 3 || tokens[0] !== 'hunt') return null;
    if (!Object.hasOwn(SYSTEMS, tokens[1])) return null;
    if (!FIELD_ORE_INDEX.test(tokens[2])) return null;
  } else if (kind === 'passenger') {
    if (tokens.length !== 3 || tokens[0] !== 'passenger') return null;
    if (!Object.hasOwn(SYSTEMS, tokens[1])) return null;
    if (!FIELD_ORE_INDEX.test(tokens[2])) return null;
  } else if (kind === 'explore') {
    if (tokens.length !== 3 || tokens[0] !== 'explore') return null;
    if (!Object.hasOwn(SYSTEMS, tokens[1])) return null;
    if (!FIELD_ORE_INDEX.test(tokens[2])) return null;
  } else if (kind === 'espionage') {
    if (tokens.length !== 3 || tokens[0] !== 'spy') return null;
    if (!Object.hasOwn(SYSTEMS, tokens[1])) return null;
    if (!FIELD_ORE_INDEX.test(tokens[2])) return null;
  } else if (kind === 'war') {
    if (tokens.length !== 3 || tokens[0] !== 'war') return null;
    if (!Object.hasOwn(SYSTEMS, tokens[1])) return null;
    if (!FIELD_ORE_INDEX.test(tokens[2])) return null;
  } else if (kind === 'chain') {
    if (!CHAIN_IDS.has(id)) return null;
    if (tokens.length !== 3 || tokens[0] !== 'chain') return null;
    if (!Object.hasOwn(CHAIN_ORIGIN, tokens[1])) return null;
    if (tokens[2] !== '1' && tokens[2] !== '2' && tokens[2] !== '3') return null;
  } else if (kind === 'bounty') {
    if (!id.startsWith('bounty-pirate-') || tokens.length < 3) return null;
  } else if (kind === 'recovery') {
    if (!id.startsWith('recovery-') || tokens.length < 2) return null;
  } else {
    return null;
  }
  const title = jobText(src.title, JOB_TITLE_MAX);
  const detail = jobText(src.detail, JOB_DETAIL_MAX);
  if (!title || !detail) return null;
  const reward = src.reward;
  const need = src.need;
  const progress = src.progress;
  if (typeof reward !== 'number' || !Number.isFinite(reward)) return null;
  if (typeof need !== 'number' || !Number.isFinite(need) || need < 1) return null;
  if (kind === 'trade' && (!Number.isInteger(need) || need !== TRADE_NEED)) return null;
  if (kind === 'hunt' && (!Number.isInteger(need) || need !== HUNT_NEED)) return null;
  if (kind === 'passenger' && (!Number.isInteger(need) || need !== PASSENGER_NEED)) return null;
  if (kind === 'explore' && (!Number.isInteger(need) || need !== EXPLORE_NEED)) return null;
  if (kind === 'espionage' && (!Number.isInteger(need) || need !== ESPIONAGE_NEED)) return null;
  if (kind === 'war' && (!Number.isInteger(need) || need !== WAR_NEED)) return null;
  if (kind === 'chain' && (!Number.isInteger(need) || need !== CHAIN_NEED)) return null;
  if (typeof progress !== 'number' || !Number.isFinite(progress) || progress < 0) return null;
  const job = {
    id,
    kind,
    state,
    title,
    detail,
    reward,
    need,
    progress: progress > need ? need : progress,
  };
  const origin = src.originSystem === undefined ? undefined : sanitizeJobSystem(src.originSystem);
  const dest = src.destSystem === undefined ? undefined : sanitizeJobSystem(src.destSystem);
  const system = src.system === undefined ? undefined : sanitizeJobSystem(src.system);
  if (kind === 'mining') {
    if (origin !== tokens[1]) return null;
    if (src.slot !== 0 && src.slot !== 1) return null;
    if (!Number.isInteger(src.slot)) return null;
    const commodity = src.commodity;
    if (typeof commodity !== 'string' || reservedId(commodity)) return null;
    if (!Object.hasOwn(ORE_TYPES, commodity) || !Object.hasOwn(COMMODITIES, commodity)) return null;
    job.originSystem = origin;
    job.slot = src.slot;
    job.commodity = commodity;
  } else if (kind === 'trade') {
    if (origin !== tokens[1]) return null;
    if (src.slot !== 0 && src.slot !== 1) return null;
    if (!Number.isInteger(src.slot)) return null;
    const commodity = src.commodity;
    if (typeof commodity !== 'string' || reservedId(commodity)) return null;
    if (!Object.hasOwn(COMMODITIES, commodity) || COMMODITIES[commodity].bulk !== true) return null;
    if (commodity === 'livingRock') return null;
    if (!dest || dest === origin) return null;
    job.originSystem = origin;
    job.destSystem = dest;
    job.slot = src.slot;
    job.commodity = commodity;
  } else if (kind === 'hunt') {
    if (origin !== tokens[1]) return null;
    if (src.slot !== 0 && src.slot !== 1) return null;
    if (!Number.isInteger(src.slot)) return null;
    const recordId = typeof src.recordId === 'string' ? src.recordId : '';
    if (recordId.length > ID_MAX || reservedId(recordId)) return null;
    if (!RECORD_ID.test(recordId) || !jobIdTokens(recordId)) return null;
    job.originSystem = origin;
    job.slot = src.slot;
    job.recordId = recordId;
  } else if (kind === 'passenger') {
    if (origin !== tokens[1]) return null;
    if (src.slot !== 0 && src.slot !== 1) return null;
    if (!Number.isInteger(src.slot)) return null;
    if (src.commodity !== undefined) return null;
    if (!dest || dest === origin) return null;
    job.originSystem = origin;
    job.destSystem = dest;
    job.slot = src.slot;
  } else if (kind === 'explore') {
    if (origin !== tokens[1]) return null;
    if (!isExploreSlotValid(null, origin, src.slot)) return null;
    job.originSystem = origin;
    job.slot = src.slot;
  } else if (kind === 'espionage') {
    if (origin !== tokens[1]) return null;
    if (!Number.isInteger(src.slot)) return null;
    if (!dest || !espionageDestEligible(origin, dest)) return null;
    if (src.mission !== undefined) {
      // Issue #236/#237 courier-shadow subtype. An unknown mission value FAILS
      // rather than degrading into an introductory job, and every bounded
      // field below must agree with THIS job before the row is preserved.
      if (src.mission !== COURIER_SHADOW.mission) return null;
      if (src.slot !== COURIER_SHADOW.slot) return null;
      const wantRecord = shadowRecordId(id);
      const recordId = typeof src.recordId === 'string' ? src.recordId : '';
      if (!wantRecord || !isShadowRecordId(recordId) || recordId !== wantRecord) return null;
      // The approved table REJECTS an out-of-bound name; it does not repair
      // one. Check the raw string before any normalization, so a 41-character
      // target drops the whole job instead of being truncated into a legal
      // accepted contract. A legal 40 still normalizes exactly as before.
      if (typeof src.target !== 'string' || src.target.length > NAME_MAX) return null;
      const target = jobText(src.target, NAME_MAX);
      if (!target) return null;
      if (progress !== 0 && progress !== 1) return null;
      const shadow = sanitizeShadowState(src.shadow, { state, progress, reward: src.reward, payQuoted: src.payQuoted });
      if (!shadow) return null;
      job.originSystem = origin;
      job.destSystem = dest;
      job.slot = src.slot;
      job.mission = COURIER_SHADOW.mission;
      job.recordId = recordId;
      job.target = target;
      job.shadow = shadow;
    } else {
      // Old espionage validation is NOT relaxed: slots 0/1 only. `target` and
      // `recordId` stay INERT here exactly as they were before the subtype
      // existed — stripped, never a reason to drop a legacy row.
      //
      // `shadow` is different. It is a newly reserved subtype marker, so a row
      // carrying one without the `mission` that explains it is malformed
      // subtype input, not a legacy field: reject the whole job rather than
      // let a half-written subtype downgrade into a payable introductory spy
      // contract.
      if (src.slot !== 0 && src.slot !== 1) return null;
      if (src.shadow !== undefined) return null;
      job.originSystem = origin;
      job.destSystem = dest;
      job.slot = src.slot;
    }
  } else if (kind === 'war') {
    if (origin !== tokens[1]) return null;
    if (src.slot !== 0 && src.slot !== 1) return null;
    if (!Number.isInteger(src.slot)) return null;
    if (!dest || dest === origin) return null;
    const recordId = typeof src.recordId === 'string' ? src.recordId : '';
    if (recordId.length > ID_MAX || reservedId(recordId)) return null;
    if (!RECORD_ID.test(recordId) || !jobIdTokens(recordId)) return null;
    job.originSystem = origin;
    job.destSystem = dest;
    job.slot = src.slot;
    job.recordId = recordId;
  } else if (kind === 'chain') {
    const employerKey = tokens[1];
    const stepTok = tokens[2];
    const home = CHAIN_ORIGIN[employerKey];
    if (!origin || origin !== home) return null;
    job.originSystem = origin;
    if (stepTok === '2') {
      const authoredDest = CHAIN_DEST2[employerKey];
      if (!dest || dest === origin || dest !== authoredDest) return null;
      if (!Object.hasOwn(SYSTEMS, dest) || !SYSTEMS[dest].station) return null;
      job.destSystem = dest;
    } else if (dest && dest !== origin && Object.hasOwn(SYSTEMS, dest) && SYSTEMS[dest].station) {
      job.destSystem = dest;
    }
  } else if (kind === 'recovery') {
    if (!origin) return null;
    const wreckRaw = typeof src.wreckId === 'string' ? stripControlChars(src.wreckId).trim().slice(0, ID_MAX) : '';
    if (!jobIdTokens(wreckRaw)) return null;
    if (src.collected !== undefined && typeof src.collected !== 'boolean') return null;
    job.originSystem = origin;
    job.wreckId = wreckRaw;
    job.collected = src.collected === true;
  } else if (kind === 'bounty' && !uniqueJobId(id)) {
    if (!system) return null;
    job.system = system;
  }
  if (kind !== 'mining' && origin) job.originSystem = origin;
  if (dest && kind !== 'chain') job.destSystem = dest;
  if (kind !== 'bounty' || uniqueJobId(id)) {
    if (system && !job.system) job.system = system;
  }
  if (kind === 'bounty' || kind === 'hunt' || kind === 'war') {
    const target = jobText(src.target, NAME_MAX);
    if (!target) return null;
    job.target = target;
  }
  if (src.payQuoted !== undefined) {
    const pay = clampQuoted(src.payQuoted);
    if (pay !== null) job.payQuoted = pay;
  }
  if (src.originPrice !== undefined) {
    const price = clampQuoted(src.originPrice);
    if (price !== null) job.originPrice = price;
  }
  if (src.deadline !== undefined) {
    const d = src.deadline;
    if (typeof d === 'number' && Number.isFinite(d) && d >= 0) job.deadline = d;
  }
  if (kind === 'trade' && job.deadline === undefined) return null;
  if (kind === 'hunt' && job.deadline === undefined) return null;
  if (kind === 'passenger' && job.deadline === undefined) return null;
  if (kind === 'explore' && job.deadline === undefined) return null;
  if (kind === 'espionage' && job.deadline === undefined) return null;
  if (kind === 'war' && job.deadline === undefined) return null;
  // Issue #240: the LATE second pass. The shadow call above validated the v3
  // base/deep structure and the conflict shape without being able to claim the
  // accepted quote or the deadline were available. Now they are — and they are
  // the CHECKED values on `job`, never the unchecked raw row — so the complete
  // v3 contract (exact scenario pairing, job/record identity, finite accepted
  // quote and deadline, nested state coherence) is re-checked here. Either
  // pass failing rejects the whole row; nothing downgrades to a payable v2.
  if (!shadowConflictJobValid(job)) return null;
  return job;
}

/**
 * Issue #240: duplicate v3 evidence tokens inside ONE loaded save.
 *
 * The same completed dossier can never be owned twice, so a collision is not a
 * contest to be won — EVERY colliding row is rejected, whatever its state.
 * This is deliberately NOT the hunt/war cap-reduction pattern: that pattern
 * protects `accepted` rows and only runs above the save cap, which would let a
 * malformed fixture keep a payable duplicate entitlement below the cap. Here
 * an accepted collision is dropped exactly like an offered or terminal one,
 * unconditionally and independent of `dropJobsUntilCap`. Unrelated rows,
 * credits and standing are untouched.
 */
function dropDuplicateEvidence(rows) {
  const counts = new Map();
  for (let i = 0; i < rows.length; i++) {
    const token = rows[i]?.shadow?.conflict?.evidenceId;
    if (typeof token !== 'string' || !token) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  let collided = false;
  counts.forEach((n) => { if (n > 1) collided = true; });
  if (!collided) return rows;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const token = rows[i]?.shadow?.conflict?.evidenceId;
    if (typeof token === 'string' && token && counts.get(token) > 1) continue;
    out.push(rows[i]);
  }
  return out;
}

function huntOriginBank(ctx, origin) {
  const banks = ctx.world.recordBanks;
  if (!banks || typeof banks !== 'object' || Array.isArray(banks)) return null;
  if (typeof origin !== 'string' || reservedId(origin)) return null;
  const keys = Object.keys(banks);
  let found = false;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (reservedId(k) || k === '__proto__') continue;
    if (!Object.hasOwn(banks, k)) continue;
    if (k === origin) found = true;
  }
  if (!found || !Object.hasOwn(banks, origin)) return null;
  const bank = banks[origin];
  return Array.isArray(bank) ? bank : null;
}

function huntRecordMatches(bank, recordId, origin) {
  for (let i = 0; i < bank.length; i++) {
    const rec = bank[i];
    if (rec == null || typeof rec !== 'object' || Array.isArray(rec)) continue;
    if (rec.id !== recordId) continue;
    if (rec.role !== 'pirate') continue;
    if (rec.system !== origin) continue;
    if (rec.role === 'ace' || rec.classKey === 'ace') continue;
    return true;
  }
  return false;
}

function huntSanitizeKeepsRecord(ctx, job) {
  if (job.kind !== 'hunt') return true;
  const banks = ctx.world.recordBanks;
  if (!banks || typeof banks !== 'object' || Array.isArray(banks)) return true;
  const origin = job.originSystem;
  const bank = huntOriginBank(ctx, origin);
  if (!bank) return true;
  return huntRecordMatches(bank, job.recordId, origin);
}

function warSanitizeBanks(ctx, origin, dest) {
  const banks = ctx.world.recordBanks;
  if (!banks || typeof banks !== 'object' || Array.isArray(banks)) {
    return { originBank: null, destBank: null, originExists: false, destExists: false };
  }
  const keys = Object.keys(banks);
  let originExists = false;
  let destExists = false;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (reservedId(k) || k === '__proto__') continue;
    if (!Object.hasOwn(banks, k)) continue;
    if (k === origin) originExists = true;
    if (k === dest) destExists = true;
  }
  const originBank = originExists && Object.hasOwn(banks, origin) && Array.isArray(banks[origin])
    ? banks[origin]
    : null;
  const destBank = destExists && Object.hasOwn(banks, dest) && Array.isArray(banks[dest])
    ? banks[dest]
    : null;
  return { originBank, destBank, originExists, destExists };
}

function warRecordMatches(bank, recordId, origin, dest, anySystemId = null) {
  if (!Array.isArray(bank) || typeof recordId !== 'string') return false;
  const targetFac = anySystemId && Object.hasOwn(SYSTEMS, dest) ? SYSTEMS[dest].faction : null;
  for (let i = 0; i < bank.length; i++) {
    const rec = bank[i];
    if (rec == null || typeof rec !== 'object' || Array.isArray(rec)) continue;
    if (rec.id !== recordId) continue;
    if (rec.role !== 'patrol') continue;
    if (rec.role === 'ace' || rec.classKey === 'ace') continue;
    if (anySystemId) {
      if (typeof rec.system !== 'string' || !Object.hasOwn(SYSTEMS, rec.system)) continue;
      if (rec.system !== anySystemId) continue;
      if (typeof targetFac !== 'string' || rec.faction !== targetFac) continue;
    } else if (rec.system !== origin && rec.system !== dest) {
      continue;
    }
    return true;
  }
  return false;
}

function bankHasRecordId(bank, recordId) {
  if (!Array.isArray(bank) || typeof recordId !== 'string') return false;
  for (let i = 0; i < bank.length; i++) {
    const rec = bank[i];
    if (rec != null && typeof rec === 'object' && !Array.isArray(rec) && rec.id === recordId) return true;
  }
  return false;
}

function warSanitizeKeepsRecord(ctx, job) {
  if (job.kind !== 'war') return true;
  const banks = ctx.world.recordBanks;
  if (!banks || typeof banks !== 'object' || Array.isArray(banks)) return true;
  const origin = job.originSystem;
  const dest = job.destSystem;
  const found = warSanitizeBanks(ctx, origin, dest);
  if (job.state !== 'accepted') {
    if (!found.originExists && !found.destExists) return true;
    if (warRecordMatches(found.originBank, job.recordId, origin, dest)) return true;
    if (warRecordMatches(found.destBank, job.recordId, origin, dest)) return true;
    return false;
  }
  // Issue #501: an accepted war contract keeps its bound quarry across any
  // valid system bank it escaped into (or is inTransit from), while still
  // failing closed on non-patrol, ace, wrong-faction, or corrupt records.
  if (warRecordMatches(found.originBank, job.recordId, origin, dest)) return true;
  if (warRecordMatches(found.destBank, job.recordId, origin, dest)) return true;
  let seenConflictingId = bankHasRecordId(found.originBank, job.recordId)
    || bankHasRecordId(found.destBank, job.recordId);
  const keys = Object.keys(banks);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k === origin || k === dest) continue;
    if (reservedId(k) || k === '__proto__') continue;
    if (!Object.hasOwn(banks, k) || !Object.hasOwn(SYSTEMS, k)) continue;
    const bank = banks[k];
    if (!Array.isArray(bank)) continue;
    if (warRecordMatches(bank, job.recordId, origin, dest, k)) return true;
    if (bankHasRecordId(bank, job.recordId)) seenConflictingId = true;
  }
  if (seenConflictingId) return false;
  if (!found.originExists && !found.destExists) return true;
  return false;
}

function extraOfferedFamily(jobs, kind) {
  const extra = new Set();
  const bySysSlot = new Map();
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== kind) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    const key = j.originSystem + '\0' + j.slot;
    let list = bySysSlot.get(key);
    if (!list) {
      list = [];
      bySysSlot.set(key, list);
    }
    list.push(j);
  }
  const keys = [];
  bySysSlot.forEach((_list, key) => { keys.push(key); });
  for (let k = 0; k < keys.length; k++) {
    const list = bySysSlot.get(keys[k]);
    list.sort((a, b) => miningNFromId(a.id) - miningNFromId(b.id));
    for (let i = 1; i < list.length; i++) {
      if (list[i].state !== 'accepted') extra.add(list[i]);
    }
  }
  return extra;
}

function extraOfferedMining(jobs) {
  return extraOfferedFamily(jobs, 'mining');
}

function extraOfferedTrade(jobs) {
  return extraOfferedFamily(jobs, 'trade');
}

function extraOfferedHunt(jobs) {
  return extraOfferedFamily(jobs, 'hunt');
}

function extraOfferedPassenger(jobs) {
  return extraOfferedFamily(jobs, 'passenger');
}

function extraOfferedExplore(jobs) {
  return extraOfferedFamily(jobs, 'explore');
}

function overCapOfferedExplore(jobs) {
  // Issue #473: multi-landmark origins (e.g. `hush`, `veil` with slots 0..2)
  // still cap live concurrent board seats at EXPLORE_SLOTS_PER_SYSTEM (2).
  const excess = new Set();
  const bySys = new Map();
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'explore' || (j.state !== 'offered' && j.state !== 'accepted')) continue;
    let list = bySys.get(j.originSystem);
    if (!list) {
      list = [];
      bySys.set(j.originSystem, list);
    }
    list.push(j);
  }
  bySys.forEach((list) => {
    if (list.length <= EXPLORE_SLOTS_PER_SYSTEM) return;
    list.sort((a, b) => {
      const sa = a.state === 'accepted' ? 0 : 1;
      const sb = b.state === 'accepted' ? 0 : 1;
      if (sa !== sb) return sa - sb;
      if (a.slot !== b.slot) return a.slot - b.slot;
      return miningNFromId(a.id) - miningNFromId(b.id);
    });
    for (let i = EXPLORE_SLOTS_PER_SYSTEM; i < list.length; i++) {
      if (list[i].state !== 'accepted') excess.add(list[i]);
    }
  });
  return excess;
}

function extraOfferedEspionage(jobs) {
  return extraOfferedFamily(jobs, 'espionage');
}

function extraOfferedWar(jobs) {
  return extraOfferedFamily(jobs, 'war');
}

function extraChainRows(jobs) {
  const extra = new Set();
  const liveByEmp = new Map();
  const doneByEmp = new Map();
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'chain') continue;
    const parts = typeof j.id === 'string' ? j.id.split('-') : [];
    const emp = parts[1];
    if (!emp || !Object.hasOwn(CHAIN_ORIGIN, emp)) continue;
    if (j.state === 'offered' || j.state === 'accepted') {
      let list = liveByEmp.get(emp);
      if (!list) {
        list = [];
        liveByEmp.set(emp, list);
      }
      list.push(j);
    } else if (j.state === 'done') {
      let list = doneByEmp.get(emp);
      if (!list) {
        list = [];
        doneByEmp.set(emp, list);
      }
      list.push(j);
    }
  }
  liveByEmp.forEach((list) => {
    list.sort((a, b) => {
      if (a.state === 'accepted' && b.state !== 'accepted') return -1;
      if (b.state === 'accepted' && a.state !== 'accepted') return 1;
      return a.id.localeCompare(b.id);
    });
    for (let i = 1; i < list.length; i++) {
      if (list[i].state !== 'accepted') extra.add(list[i]);
    }
  });
  doneByEmp.forEach((list) => {
    list.sort((a, b) => a.id.localeCompare(b.id));
    for (let i = 1; i < list.length; i++) extra.add(list[i]);
  });
  return extra;
}

function extraDuplicateHuntRecords(jobs) {
  const extra = new Set();
  const byRec = new Map();
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'hunt') continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    const rid = j.recordId;
    if (typeof rid !== 'string' || !rid) continue;
    let list = byRec.get(rid);
    if (!list) {
      list = [];
      byRec.set(rid, list);
    }
    list.push(j);
  }
  const keys = [];
  byRec.forEach((_list, key) => { keys.push(key); });
  for (let k = 0; k < keys.length; k++) {
    const list = byRec.get(keys[k]);
    list.sort((a, b) => {
      if (a.state === 'accepted' && b.state !== 'accepted') return -1;
      if (b.state === 'accepted' && a.state !== 'accepted') return 1;
      return miningNFromId(a.id) - miningNFromId(b.id);
    });
    for (let i = 1; i < list.length; i++) {
      if (list[i].state !== 'accepted') extra.add(list[i]);
    }
  }
  return extra;
}

function extraDuplicateWarRecords(jobs) {
  const extra = new Set();
  const byRec = new Map();
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'war') continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    const rid = j.recordId;
    if (typeof rid !== 'string' || !rid) continue;
    let list = byRec.get(rid);
    if (!list) {
      list = [];
      byRec.set(rid, list);
    }
    list.push(j);
  }
  const keys = [];
  byRec.forEach((_list, key) => { keys.push(key); });
  for (let k = 0; k < keys.length; k++) {
    const list = byRec.get(keys[k]);
    list.sort((a, b) => {
      if (a.state === 'accepted' && b.state !== 'accepted') return -1;
      if (b.state === 'accepted' && a.state !== 'accepted') return 1;
      return miningNFromId(a.id) - miningNFromId(b.id);
    });
    for (let i = 1; i < list.length; i++) {
      if (list[i].state !== 'accepted') extra.add(list[i]);
    }
  }
  return extra;
}

function dropJobsUntilCap(jobs, canDrop) {
  if (jobs.length <= JOBS_SANITIZE_MAX) return jobs;
  let extra = jobs.length - JOBS_SANITIZE_MAX;
  const out = [];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (extra > 0 && canDrop(j)) {
      extra -= 1;
      continue;
    }
    out.push(j);
  }
  return out;
}

function sanitizeJobs(ctx) {
  const raw = ctx.world.jobs;
  if (!Array.isArray(raw)) {
    ctx.world.jobs = [];
    return;
  }
  const valid = [];
  for (let i = 0; i < raw.length; i++) {
    const job = sanitizeOneJob(raw[i]);
    if (!job) continue;
    if (!huntSanitizeKeepsRecord(ctx, job)) continue;
    if (!warSanitizeKeepsRecord(ctx, job)) continue;
    valid.push(job);
  }
  // Issue #240: single-job evidence ownership, over the structurally valid
  // rows and BEFORE duplicate job-id elimination — two rows sharing a token
  // are both dropped even when they also share an id.
  const out = [];
  const seen = new Set();
  const unique = dropDuplicateEvidence(valid);
  for (let i = 0; i < unique.length; i++) {
    const job = unique[i];
    if (seen.has(job.id)) continue;
    seen.add(job.id);
    out.push(job);
  }
  const extraMine = extraOfferedMining(out);
  const extraTrade = extraOfferedTrade(out);
  const extraHunt = extraOfferedHunt(out);
  const extraHuntDup = extraDuplicateHuntRecords(out);
  const extraPassenger = extraOfferedPassenger(out);
  const extraExplore = extraOfferedExplore(out);
  const excessExplore = overCapOfferedExplore(out);
  const extraEspionage = extraOfferedEspionage(out);
  const extraWar = extraOfferedWar(out);
  const extraWarDup = extraDuplicateWarRecords(out);
  const extraChain = extraChainRows(out);
  let jobs = excessExplore.size ? out.filter((j) => !excessExplore.has(j)) : out;
  jobs = dropJobsUntilCap(jobs, (j) => extraMine.has(j) && !uniqueJobId(j.id) && j.state !== 'accepted');
  jobs = dropJobsUntilCap(jobs, (j) => extraTrade.has(j) && !uniqueJobId(j.id) && j.state !== 'accepted');
  jobs = dropJobsUntilCap(jobs, (j) => (
    (extraHunt.has(j) || extraHuntDup.has(j)) && !uniqueJobId(j.id) && j.state !== 'accepted'
  ));
  jobs = dropJobsUntilCap(jobs, (j) => extraPassenger.has(j) && !uniqueJobId(j.id) && j.state !== 'accepted');
  jobs = dropJobsUntilCap(jobs, (j) => extraExplore.has(j) && !uniqueJobId(j.id) && j.state !== 'accepted');
  jobs = dropJobsUntilCap(jobs, (j) => extraEspionage.has(j) && !uniqueJobId(j.id) && j.state !== 'accepted');
  jobs = dropJobsUntilCap(jobs, (j) => (
    (extraWar.has(j) || extraWarDup.has(j)) && !uniqueJobId(j.id) && j.state !== 'accepted'
  ));
  jobs = dropJobsUntilCap(jobs, (j) => extraChain.has(j) && !uniqueJobId(j.id) && j.state !== 'accepted');
  jobs = dropJobsUntilCap(jobs, (j) => (
    (j.kind === 'mining' || j.kind === 'trade' || j.kind === 'hunt' || j.kind === 'passenger'
      || j.kind === 'explore' || j.kind === 'espionage' || j.kind === 'war')
    && (j.state === 'done' || j.state === 'failed') && !uniqueJobId(j.id)
  ));
  jobs = dropJobsUntilCap(jobs, (j) => {
    if (uniqueJobId(j.id) || j.state === 'accepted') return false;
    if (j.kind === 'recovery') return j.state !== 'offered';
    if (j.kind === 'bounty' && j.id.startsWith('bounty-pirate-') && j.state === 'done') return true;
    return false;
  });
  const cur = ctx.world.currentSystem;
  jobs = dropJobsUntilCap(jobs, (j) => {
    if (uniqueJobId(j.id) || j.state === 'accepted') return false;
    if (j.kind === 'mining' && j.state === 'offered' && !extraMine.has(j)) return false;
    if (j.kind === 'trade' && j.state === 'offered' && !extraTrade.has(j)) return false;
    if (j.kind === 'hunt' && j.state === 'offered' && !extraHunt.has(j) && !extraHuntDup.has(j)) return false;
    if (j.kind === 'passenger' && j.state === 'offered' && !extraPassenger.has(j)) return false;
    if (j.kind === 'explore' && j.state === 'offered' && !extraExplore.has(j)) return false;
    if (j.kind === 'espionage' && j.state === 'offered' && !extraEspionage.has(j)) return false;
    if (j.kind === 'war' && j.state === 'offered' && !extraWar.has(j) && !extraWarDup.has(j)) return false;
    if (j.kind === 'chain' && !extraChain.has(j)) return false;
    if (j.kind === 'bounty' && j.id.startsWith('bounty-pirate-') && j.state === 'offered') {
      return j.system !== cur;
    }
    if (j.kind === 'recovery' && j.state === 'offered') return j.originSystem !== cur;
    return false;
  });
  ctx.world.jobs = jobs;
}

function sanitizeOneJobHistory(raw) {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const keys = Object.keys(raw);
  const src = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (reservedId(k) || k === '__proto__') continue;
    if (!JOB_HISTORY_FIELD_ALLOW.has(k)) continue;
    if (!Object.hasOwn(raw, k)) continue;
    src[k] = raw[k];
  }
  if (!JOB_KINDS.has(src.kind)) return null;
  if (!jobIdTokens(src.id)) return null;
  const title = jobText(src.title, JOB_TITLE_MAX);
  if (!title) return null;
  const summary = src.summary === undefined ? '' : (jobText(src.summary, JOB_HISTORY_SUMMARY_MAX) ?? '');
  const pay = src.pay === undefined ? 0 : (clampQuoted(src.pay) ?? 0);
  const completedAt = (typeof src.completedAt === 'number' && Number.isFinite(src.completedAt) && src.completedAt >= 0)
    ? src.completedAt
    : 0;
  const outcome = JOB_HISTORY_OUTCOMES.has(src.outcome) ? src.outcome : 'done';
  const entry = {
    id: src.id,
    kind: src.kind,
    title,
    summary,
    pay,
    completedAt,
    outcome,
  };
  const origin = sanitizeJobSystem(src.originSystem);
  if (origin) entry.originSystem = origin;
  const dest = sanitizeJobSystem(src.destSystem);
  if (dest) entry.destSystem = dest;
  const target = src.target === undefined ? null : jobText(src.target, NAME_MAX);
  if (target) entry.target = target;
  return entry;
}

function sanitizeJobHistory(ctx) {
  const raw = ctx.world.jobHistory;
  if (!Array.isArray(raw)) {
    ctx.world.jobHistory = [];
    return;
  }
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = sanitizeOneJobHistory(raw[i]);
    if (entry) out.push(entry);
  }
  ctx.world.jobHistory = out.length > JOB_HISTORY_MAX
    ? out.slice(out.length - JOB_HISTORY_MAX)
    : out;
}

export function stripControlChars(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code < 32 || code === 127 || (code >= 128 && code <= 159)) continue;
    if ((code >= 0x200B && code <= 0x200F) || (code >= 0x202A && code <= 0x202E)
        || (code >= 0x2060 && code <= 0x2064) || (code >= 0x2066 && code <= 0x206F)
        || code === 0xFEFF) continue;
    out += s[i];
  }
  return out;
}

function sanitizeUnits(value) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  const u = Math.trunc(n);
  if (u < 0) return 0;
  return u > Number.MAX_SAFE_INTEGER ? Number.MAX_SAFE_INTEGER : u;
}

export function sanitizeFaction(value) {
  if (typeof value !== 'string' || !value || value.length > ID_MAX) return null;
  if (RESERVED_IDS.has(value)) return null;
  if (Object.prototype.hasOwnProperty.call(FACTIONS, value)
      || Object.prototype.hasOwnProperty.call(SYSTEMS, value)) {
    return value;
  }
  return SAFE_ID.test(value) ? value : null;
}

function sanitizeSurvivorName(value) {
  if (typeof value !== 'string') return null;
  const cleaned = stripControlChars(value).trim().slice(0, NAME_MAX);
  return cleaned || null;
}

/** JSON-plain cargo row. Ordinary goods stay {commodity, units}; survivors keep faction/source/name; data keeps source+originFaction. */
function sanitizeCargoRow(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.commodity !== 'string' || !raw.commodity || raw.commodity.length > COMMODITY_MAX) {
    return null;
  }
  const commodity = raw.commodity;
  if (RESERVED_IDS.has(commodity) || commodity === '__proto__') return null;
  const units = sanitizeUnits(raw.units);
  if (commodity === SURVIVOR) {
    if (units <= 0) return null;
    // Omit-faction would leave a hold row; reserved ids fail closed.
    if (typeof raw.faction === 'string' && RESERVED_IDS.has(raw.faction)) return null;
    const row = {
      commodity: SURVIVOR,
      units,
      source: raw.source === 'playerKill' ? 'playerKill' : 'other',
    };
    const faction = sanitizeFaction(raw.faction);
    if (faction) row.faction = faction;
    const name = sanitizeSurvivorName(raw.name);
    if (name) row.name = name;
    return row;
  }
  if (isDataCommodity(commodity)) return sanitizeDataCargoRow(raw);
  if (Object.hasOwn(COMMODITIES, commodity)) {
    if (units <= 0) return null;
    return { commodity, units };
  }
  return null;
}

/** Fresh bag. Reserved, non-faction, and non-finite keys drop. Missing stays missing. */
export function sanitizeReputation(ctx) {
  const world = ctx && ctx.world;
  if (!world) return;
  const raw = world.reputation;
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    world.reputation = {};
    return;
  }
  const out = {};
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (RESERVED_IDS.has(key) || key === '__proto__') continue;
    if (!Object.hasOwn(FACTIONS, key)) continue;
    if (!Object.hasOwn(raw, key)) continue;
    const value = raw[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    out[key] = value;
  }
  world.reputation = out;
}

export function sanitizeCargoList(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (let i = 0; i < list.length; i++) {
    const row = sanitizeCargoRow(list[i]);
    if (row) out.push(row);
  }
  return out;
}

function replaceCargo(ctx, list) {
  if (!Array.isArray(ctx.cargo)) ctx.cargo = [];
  else ctx.cargo.length = 0;
  for (let i = 0; i < list.length; i++) ctx.cargo.push(list[i]);
}

/** Keep the mounted hangar row aligned with the live hold after a cargo reseal. */
function replaceMountedHangarCargo(ctx, list) {
  const hangar = ctx.world && ctx.world.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return;
  let mounted = null;
  for (let i = 0; i < hangar.hulls.length; i++) {
    const row = hangar.hulls[i];
    if (row && row.id === hangar.mountedId) {
      mounted = row;
      break;
    }
  }
  if (!mounted) return;
  mounted.cargo = sanitizeCargoList(list);
}

/**
 * Issue #68: fold every live runner's REAL position, velocity and condition
 * into its record before the blob is built. main.js runs save AFTER combat and
 * hail, so a hull hit — or one that paid off a demand — in this same frame
 * would otherwise be serialized one frame stale, and the load would put the
 * damage back the way it was before the shot landed.
 */
function captureLiveEscapes(ctx) {
  const ships = ctx.ships;
  if (!Array.isArray(ships)) return;
  const now = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  for (const ship of ships) {
    const plan = readEscape(ship && ship.record);
    if (plan) captureCondition(plan, ship.state, ship.ai, now, ship.object);
  }
}

export function snapshot(ctx) {
  captureLiveEscapes(ctx);
  sanitizeLocker(ctx);
  sanitizeHangar(ctx);
  if (ctx.world.jobHistory !== undefined) sanitizeJobHistory(ctx);
  // sanitizeNav heals the route for the record but rewrites the live bag
  // with autopilot:false (a restore never resumes the helm — nav.js wave 85).
  // A snapshot taken mid-flight (idle/dock/jump autosave) must not silently
  // cancel a flying autopilot: remember the flag, heal for the blob, then
  // hand the live bag its flag back. The blob gets its own nav copy, so the
  // persisted record still says autopilot:false.
  const navBefore = ctx.world && ctx.world.nav;
  const apFlying = !!(navBefore && typeof navBefore === 'object' && !Array.isArray(navBefore)
    && navBefore.autopilot === true);
  sanitizeNav(ctx);
  parkMounted(ctx);
  healPlayerHullKind(ctx);
  if (apFlying && ctx.world.nav && typeof ctx.world.nav === 'object') {
    ctx.world.nav.autopilot = true;
  }
  const world = {};
  for (const k of WORLD_FIELDS) {
    if (k === 'priceMemory') {
      world[k] = normalizePriceMemory(ctx.world[k], ctx.world.time);
      continue;
    }
    if (k === 'marketSupply') {
      world[k] = normalizeMarketSupply(ctx.world[k], ctx.world.time, Object.hasOwn(ctx.world, k));
      continue;
    }
    if (ctx.world[k] === undefined) continue;
    world[k] = (k === 'nav' && ctx.world.nav && typeof ctx.world.nav === 'object')
      ? { ...ctx.world.nav, autopilot: false }
      : ctx.world[k];
  }
  return {
    v: SAVE_VERSION,
    savedAt: Date.now(),
    world,
    cargo: sanitizeCargoList(ctx.cargo),
    cargoCapacity: ctx.cargoCapacity,
    bio: { ...ctx.bio, songEvent: null },
    player: ctx.player,
    ship: ctx.ship.object
      ? {
          position: ctx.ship.object.position.toArray(),
          quaternion: ctx.ship.object.quaternion.toArray(),
        }
      : null,
  };
}

function loadSnapshot(key = KEY) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    if (!snap || typeof snap !== 'object' || Array.isArray(snap)
      || !snap.world || typeof snap.world !== 'object' || Array.isArray(snap.world)) {
      return null;
    }
    // Issue #340 / #441: v1->v2->v3 runs HERE, before restore/sanitize/heal
    // and for every storage read (boot autosave, berth mirror, manual slots).
    const migrated = migrateSnapshot(snap);
    const v = migrated.v;
    return v === SAVE_VERSION || v === 1 || v === 2 ? migrated : null;
  } catch {
    return null; // corrupt blob or storage unavailable → fresh start
  }
}

/** Returns true when the autosave key holds a restorable snapshot. */
export function hasAutosave() {
  return loadSnapshot() !== null;
}

function hostileEncounterBlock(ctx) {
  if (!ctx.flags?.combat) return null;
  const shipObj = ctx.ship?.object;
  if (!shipObj) return null;
  const ships = ctx.ships;
  if (!Array.isArray(ships)) return null;
  for (const s of ships) {
    if (!s?.object || s.state?.destroyed) continue;
    const hostile =
      s.role === 'pirate' || s.role === 'ace' ||
      s.record?.role === 'pirate' || s.record?.role === 'ace' ||
      s.ai?.hostile === true;
    if (!hostile) continue;
    if (s.object.position.distanceTo(shipObj.position) <= U.ENCOUNTER_BUBBLE) {
      return 'Hostiles within the encounter bubble — berth record refused.';
    }
  }
  return null;
}

/**
 * Same gates as trySave(autosave key). The autosave key stays the one rolling
 * record; a BERTH checkpoint (issue #125: the docked / launch events, or any
 * save taken while docked) is mirrored into BERTH_KEY and stamps the lineage
 * so death recovery can prove the berth belongs to this timeline.
 */
export function requestAutosave(ctx, opts) {
  if (!ctx?.player || !ctx.ship?.object || ctx.player.destroyed) return false;
  const prior = pendingAutosaves.get(ctx);
  // A refused berth checkpoint keeps its berth-ness through the retry.
  const berth = opts?.berth === true || ctx.flags?.docked === true || prior?.berth === true;
  const held = (reason) => {
    pendingAutosaves.set(ctx, { elapsed: 0, reason, berth });
    if (prior?.reason !== reason) ctx.emit?.('saveBlocked', { reason, source: 'autosave' });
    return false;
  };
  if (ctx.gate?.jumping) return held('Mid-jump — autosave will retry.');
  const reason = hostileEncounterBlock(ctx);
  if (reason) return held(reason);
  try {
    const blob = snapshot(ctx);
    if (berth) {
      blob.berth = true;
      blob.berthSavedAt = blob.savedAt;
    } else {
      const stamp = berthStamps.get(ctx);
      if (Number.isFinite(stamp)) blob.berthSavedAt = stamp;
    }
    const json = JSON.stringify(blob);
    localStorage.setItem(KEY, json);
    if (berth) {
      // The autosave is already on disk; a failed mirror leaves the stamps
      // disagreeing, which recovery reads as "no berth" (fail closed).
      localStorage.setItem(BERTH_KEY, json);
      berthStamps.set(ctx, blob.savedAt);
    }
    pendingAutosaves.delete(ctx);
    return true;
  } catch {
    return held('Storage unavailable — progress is not saved; autosave will retry.');
  }
}

/**
 * Clears the autosave key and its berth mirror; manual berth slots survive so
 * a New Game never destroys an explicitly-saved berth.
 */
export function clearAutosave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage denied — silently fail */
  }
  try {
    localStorage.removeItem(BERTH_KEY);
  } catch {
    /* storage denied — silently fail */
  }
}

/**
 * Issue #125: which record a death returns to. Pure — reads storage and the
 * death time only, so the overlay copy and recover() agree.
 *   fresh    — no autosave.
 *   berth    — the autosave is a mid-flight snapshot taken within
 *              BERTH_RECOVERY_WINDOW of the death (the fight had already
 *              begun) AND the berth mirror provably belongs to this timeline
 *              (its savedAt matches the autosave's berthSavedAt stamp and it
 *              is not from the future). Also when the autosave itself is the
 *              berth checkpoint.
 *   autosave — every other case, including a legacy blob with no stamps.
 */
export function readRecoveryPlan(ctx, deathAt) {
  const snap = loadSnapshot();
  if (!snap) return { source: 'fresh', snap: null };
  if (snap.berth === true) return { source: 'berth', snap };
  const t = snap.world.time;
  if (Number.isFinite(deathAt) && Number.isFinite(t) && deathAt - t <= BERTH_RECOVERY_WINDOW
    && Number.isFinite(snap.berthSavedAt)) {
    const berth = loadSnapshot(BERTH_KEY);
    if (berth && berth.berth === true && berth.savedAt === snap.berthSavedAt
      && Number.isFinite(berth.world.time) && berth.world.time <= t) {
      return { source: 'berth', snap: berth };
    }
  }
  return { source: 'autosave', snap };
}

/**
 * Issue #125: the hold's loss receipt. Units the death-time hold carried that
 * the restored hold does not, per commodity, as ring-safe strings
 * ('14 rawOre') plus the unit total. A fresh start loses everything.
 */
export function lostCargoRows(before, after) {
  const had = new Map();
  for (const row of sanitizeCargoList(before)) had.set(row.commodity, (had.get(row.commodity) ?? 0) + row.units);
  for (const row of sanitizeCargoList(after)) {
    if (had.has(row.commodity)) had.set(row.commodity, had.get(row.commodity) - row.units);
  }
  const lostCargo = [];
  let lostUnits = 0;
  for (const [commodity, units] of had) {
    if (!(units > 0)) continue;
    lostCargo.push(`${units} ${commodity}`);
    lostUnits += units;
  }
  return { lostCargo, lostUnits };
}

function lostCargoLine(before, after) {
  const { lostCargo } = lostCargoRows(before, after);
  if (lostCargo.length === 0) return 'Nothing lost from the hold.';
  const names = lostCargo.map((row) => {
    const i = row.indexOf(' ');
    const key = row.slice(i + 1);
    return `${row.slice(0, i)} ${COMMODITIES[key]?.name ?? key}`;
  });
  return `Lost from the hold: ${names.join(', ')}.`;
}

/**
 * Rebind ctx.world.prices to the current system's table inside
 * ctx.world.markets — the live-reference invariant market.js maintains.
 * A deserialized snapshot holds twin copies; without the rebind, drift after
 * a load would update prices but never the banked table.
 */
function rebindPrices(ctx) {
  const sys = ctx.world.currentSystem;
  if (!sys) return;
  const markets = (ctx.world.markets ??= {});
  if (!markets[sys] && ctx.world.prices && Object.keys(ctx.world.prices).length) {
    markets[sys] = ctx.world.prices; // table missing: adopt whatever prices we hold
  }
  if (markets[sys]) ctx.world.prices = markets[sys];
}

/**
 * Boundary heal for restored snapshots. Saves cross builds and JSON cannot
 * hold NaN — a NaN written by any past bug lands as null on the next load.
 * Any non-finite numeric on the player record, credits/fear, bio, or the
 * ship transform is reset to its baseline so a corrupt snapshot can never
 * NaN the sim (repair bills, HUD, flight math) again. Same class of guard as
 * the legacy currentSystem/markets handling above.
 */
function sanitizeRestored(ctx) {
  const p = ctx.player;
  if (p) {
    const fresh = createShipState(SHIP_CLASSES[p.classKey] ? p.classKey : 'light', { name: p.name, faction: p.faction });
    for (const k of [
      'hull', 'hullMax', 'screen', 'screenMax', 'shell', 'shellMax',
      'engine', 'engineMax', 'weapons', 'weaponsMax', 'shields', 'shieldsMax', 'sensors', 'sensorsMax',
      'heat', 'lastHitAt', 'lastCombatAt', 'disabledDamage',
    ]) {
      if (!Number.isFinite(p[k])) p[k] = fresh[k];
    }
    for (const k of ['hull', 'screen', 'shell', 'engine', 'weapons', 'shields', 'sensors']) {
      p[k] = Math.max(0, Math.min(p[k], p[k + 'Max']));
    }
    for (const ch of SUBSYSTEM_KEYS) {
      const max = p[ch + 'Max'];
      p[ch + 'Out'] = max > 0 ? (p[ch] / max) <= DEFENSE.engineOutAt : false;
    }
    if (!Number.isFinite(p.heat) || p.heat < 0) p.heat = 0;
  }
  if (!Number.isFinite(ctx.world.credits)) ctx.world.credits = 350; // fresh-start purse §9
  if (!Number.isFinite(ctx.world.fear)) ctx.world.fear = 0;
  // Wave 30: only a literal true restores the Q-ship flag — anything else
  // (legacy save, corrupted value) heals to unpurchased.
  if (ctx.world.concealedMounts !== true) ctx.world.concealedMounts = false;
  // Wave 34: the Wolfeye ladder is 0/1/2 — a hand-edited scanner (99, '2')
  // would otherwise restore with the Mk II pierce and the station
  // 'installed' note for free (wave-31 security LOW).
  if (![0, 1, 2].includes(ctx.world.scanner)) ctx.world.scanner = 0;
  // Wave 51: the mining-head ladder is 0/1/2/3 — a hand-edited miningLaser
  // (99, '2') would otherwise restore with the Deepcore lance's reach,
  // damage, and hardness-4 access for free (same reasoning as the scanner
  // heal above). Legacy saves with no key land here too and start on the
  // stock head, as intended.
  if (![0, 1, 2, 3].includes(ctx.world.miningLaser)) ctx.world.miningLaser = 0;
  const bio = ctx.bio;
  if (bio) {
    if (!Number.isFinite(bio.hunger)) bio.hunger = 0.15;
    if (!Number.isFinite(bio.wounds)) bio.wounds = 0;
    if (!Number.isFinite(bio.bond)) bio.bond = 0.1;
    if (!Number.isFinite(bio.growth)) bio.growth = 0;
    if (!Number.isFinite(bio.fedCount)) bio.fedCount = 0;
    if (!Number.isFinite(bio.speedFactor)) bio.speedFactor = 1;
    if (!Number.isFinite(bio.turnFactor)) bio.turnFactor = 1;
  }
  const so = ctx.ship.object;
  if (so && ![so.position.x, so.position.y, so.position.z, so.quaternion.x, so.quaternion.y, so.quaternion.z, so.quaternion.w].every(Number.isFinite)) {
    so.position.copy(ctx.config.world.shipSpawn);
    so.quaternion.identity();
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.ship.postJumpHold = false;
  }
  if (!Array.isArray(ctx.cargo)) ctx.cargo = [];
  const cargo = sanitizeCargoList(ctx.cargo);
  ctx.cargo.length = 0;
  for (const row of cargo) ctx.cargo.push(row);
  if (!Number.isFinite(ctx.world.time) || ctx.world.time < 0) ctx.world.time = 0;
  ctx.world.priceMemory = normalizePriceMemory(ctx.world.priceMemory, ctx.world.time);
  ctx.world.marketSupply = normalizeMarketSupply(ctx.world.marketSupply, ctx.world.time,
    Object.hasOwn(ctx.world, 'marketSupply'));
  sanitizeFieldOre(ctx);
  sanitizeFieldRespawn(ctx);
  sanitizeJobs(ctx);
  sanitizeJobHistory(ctx);
  sanitizeClaimedHulls(ctx.world); // issue #147 follow-up: corrupt ledger dropped, entries healed
  sanitizeReputation(ctx);
  sanitizeEscapes(ctx);
}

/**
 * Issue #68: validate every restored NPC escape plan. The field is OPTIONAL —
 * a legacy save simply has none and the record keeps ordinary behavior — and
 * a corrupt, foreign-version, or hand-edited plan fails SAFE: npc-escape.js
 * drops it entirely rather than letting an unbounded blob steer a hull or
 * restore an impossible hull value. Terminal records lose their plan too, so
 * a dead or captured hull can never resume an escape.
 */
function sanitizeEscapes(ctx) {
  const banks = ctx.world.recordBanks;
  const seen = new Set();
  const sweep = (bank) => {
    if (!Array.isArray(bank) || seen.has(bank)) return;
    seen.add(bank);
    for (const rec of bank) {
      if (rec && typeof rec === 'object') {
        sanitizeEscapeRecord(rec);
        sanitizeDerelictRecord(rec); // issue #148: same fail-safe discipline
        sanitizeHaulRecord(rec); // issue #151: a pirate purse must be a finite non-negative integer
        sanitizePrizeRecord(rec); // issue #147: a hull prize must be a well-formed blob
      }
    }
  };
  if (banks && typeof banks === 'object' && !Array.isArray(banks)) {
    for (const key in banks) {
      if (Object.hasOwn(banks, key)) sweep(banks[key]);
    }
  }
  sweep(ctx.world.records);
}

/**
 * Boundary heal for live ships surviving a restore. ctx.ships entries
 * instantiated BEFORE the restore (death recovery keeps NPCs running) still
 * point at ORPHANED pre-restore record objects — mutations (state, vouched,
 * callowReturns) never reach the bank, and traffic's despawn would write
 * rec.live = false to the orphan while the restored bank record may carry a
 * serialized stale live: true (snapshot taken while ships were live), which
 * traffic's spawn pass would then refuse to re-instantiate. Traffic only
 * heals stale live flags on 'systemLoaded'; a same-system restore emits no
 * such event. Re-adopt each live ship's bank record by id, then rebuild the
 * live flags: cleared on every record in every bank, set on exactly the
 * records referenced by live ships in the current-system bank.
 */
function healLiveRecords(ctx) {
  const records = ctx.world.records;
  if (!Array.isArray(records)) return;
  // Re-adopt: re-point each live ship's record ref at the restored bank
  // record sharing its id (records carry stable string ids 'rec-N'). Ships
  // whose record id is absent (cannot happen with a coherent snapshot;
  // defensive) are left for traffic's range despawn to retire.
  const byId = new Map();
  for (const rec of records) byId.set(rec.id, rec);
  for (const ship of ctx.ships ?? []) {
    if (!ship.record) continue;
    const bankRec = byId.get(ship.record.id);
    if (bankRec !== undefined && bankRec !== ship.record) ship.record = bankRec;
  }
  // Rebuild live flags: exactly the records referenced by live ships carry
  // live: true across every bank (clears stale serialized live: true).
  const banks = ctx.world.recordBanks ?? { [ctx.world.currentSystem]: records };
  for (const k in banks) {
    const bank = banks[k];
    if (!Array.isArray(bank)) continue;
    for (const rec of bank) rec.live = false;
  }
  const currentBank = ctx.world.recordBanks?.[ctx.world.currentSystem] ?? records;
  for (const ship of ctx.ships ?? []) {
    if (!ship.record) continue;
    let inBank = false;
    for (const rec of currentBank) if (rec === ship.record) { inBank = true; break; }
    if (inBank) ship.record.live = true;
  }
  // Issue #68: a SAME-SYSTEM restore keeps its live ships running, so the
  // direction of this heal matters. The RESTORED record is the truth: push
  // its escape condition, peace and intent back onto the surviving live hull.
  // Without this the live ship's pre-restore hull/engine/plan would be
  // written straight back over the restored snapshot on the next frame's
  // sync, and loading a save mid-escape would silently do nothing.
  for (const ship of ctx.ships ?? []) {
    const rec = ship.record;
    const ai = ship.ai;
    if (!rec || !ai) continue;
    // The restored record ALREADY ended (or already left). The surviving hull
    // is stood down here and retired by traffic.js's despawn pass, which runs
    // before npc.js every frame — so it never gets one more update as a live
    // ship the save says does not exist.
    // Issue #148: the restored record is a derelict — the surviving hull
    // becomes the dead-stick it describes (traffic re-instantiates the same).
    if (rec.state === 'derelict') {
      applyDerelictLive(rec, ship);
      continue;
    }
    if (rec.state === 'dead' || rec.state === 'captured' || rec.state === 'inTransit') {
      ai.mode = 'drift';
      ai.intent = false;
      ai.fleeFrom = null;
      ai.target = null;
      if (ai.velocity && typeof ai.velocity.set === 'function') ai.velocity.set(0, 0, 0);
      continue;
    }
    const plan = readEscape(rec);
    if (!plan) {
      // The SAVE is the truth in both directions. A restored record with NO
      // escape was not escaping, so a hull still flying a pre-restore plan is
      // returned to its ordinary role work instead of running for a gate that
      // this save never chose.
      if (ai.mode === 'flee') {
        ai.mode = escapeRoleMode(ai.role ?? ship.role);
        ai.fleeFrom = null;
        ai.intent = false;
        ai.phase = null;
      }
      continue;
    }
    applyCondition(plan, ship.state);
    applyPeace(plan, ai);
    if (!escapeActive(rec)) {
      // The saved plan is FINISHED (it departed, or it sheltered and dwelt).
      // A hull still flying a flee from a LATER encounter must not carry that
      // intent across the load: the next tick would treat the completed plan
      // as a lazy entry and overwrite the save with a fresh escape. It stands
      // down exactly as a resolved escape does — ordinary role work, or the
      // peace this hull actually bought, which stays peaceful. No position and
      // no motion is applied for a completed plan.
      if (ai.mode === 'flee') {
        const base = escapeRoleMode(ai.role ?? ship.role);
        ai.mode = (base === 'hunt' || base === 'duel') && escapeYielded(plan) ? 'loiter' : base;
        ai.fleeFrom = null;
        ai.target = null;
        ai.intent = false;
        ai.phase = null;
      }
      continue;
    }
    applyEscapeIntent(ctx, plan, ship);
    // Only an ACTIVE plan owns the hull's position; a resolved one keeps its
    // condition snapshot but must never teleport a flying ship.
    if (ship.object && Array.isArray(plan.pos) && plan.pos.length === 3
      && plan.pos.every((n) => Number.isFinite(n))) {
      ship.object.position.set(plan.pos[0], plan.pos[1], plan.pos[2]);
    }
    // …and it comes back MOVING the way it was — velocity, a dark hull's drift
    // and the nose — through the SAME hydration npc.js's re-instantiation uses.
    applyEscapeMotion(plan, ship);
  }
}

export function restore(ctx, snap) {
  // Every production caller (boot load, death recovery, manual berth/slot load)
  // passes a snapshot already upgraded by loadSnapshot(). Do NOT migrate here:
  // a raw v:1 in-memory fixture handed straight to restore() (tests, probes)
  // keeps its positions as authored; the envelope version owns the decision.
  pendingAutosaves.delete(ctx);
  if (!snap || typeof snap !== 'object' || !snap.world || typeof snap.world !== 'object') return;
  // Issue #125: the restored timeline descends from the berth its blob names
  // (its own savedAt when it IS the berth). A legacy blob names none, so no
  // berth recovery can claim an unrelated mirror until the next checkpoint.
  const stamp = snap.berth === true ? snap.savedAt : snap.berthSavedAt;
  if (Number.isFinite(stamp)) berthStamps.set(ctx, stamp);
  else berthStamps.delete(ctx);
  disengageAutopilot(ctx, 'restore');
  // Session channel: never copy optIn or the event ring from a blob.
  const fromSystem = ctx.world.currentSystem;
  ctx.flags.saveRestored = true; // origins.js: a restore means no origin pick
  for (const k of WORLD_FIELDS) {
    if (snap.world[k] !== undefined) ctx.world[k] = snap.world[k];
  }
  // A legacy save must not inherit remembered prices from another timeline.
  ctx.world.priceMemory = Object.hasOwn(snap.world, 'priceMemory') ? snap.world.priceMemory : undefined;
  // An absent legacy envelope must not inherit depletion from another timeline.
  // Present undefined is malformed, just like null/arrays; retain that distinction.
  if (!Object.hasOwn(snap.world, 'marketSupply')) delete ctx.world.marketSupply;
  else ctx.world.marketSupply = snap.world.marketSupply;
  // Legacy blob with no hangar must not keep a prior session's hulls.
  const omitHangar = snap.world.hangar === undefined;
  if (omitHangar) delete ctx.world.hangar;
  // Legacy blob with no locker must not inherit a prior timeline's spares.
  if (!Object.hasOwn(snap.world, 'locker') || snap.world.locker === undefined) {
    ctx.world.locker = [];
  }
  // Omitted fieldOre is missing (contract §6.3) — do not keep a live bag.
  if (snap.world.fieldOre === undefined) delete ctx.world.fieldOre;
  if (snap.world.fieldRespawn === undefined) delete ctx.world.fieldRespawn;
  // Omitted jobs is missing (MSN contract §1.2) — do not keep a live board.
  if (snap.world.jobs === undefined) delete ctx.world.jobs;
  // Legacy blob with no jobHistory must not inherit a prior timeline's completed log.
  if (!Object.hasOwn(snap.world, 'jobHistory') || snap.world.jobHistory === undefined) {
    ctx.world.jobHistory = [];
  }
  // Omitted nav is idle — do not keep a live plot from a prior session.
  if (snap.world.nav === undefined) delete ctx.world.nav;
  // A system id the current build doesn't know (stale/modded save) must not
  // propagate — every module indexes SYSTEMS with it.
  if (!ctx.systems?.[ctx.world.currentSystem]) ctx.world.currentSystem = 'freehold';
  // JSON duplicated the live bank: pre-save ctx.world.records IS
  // recordBanks[currentSystem] (one shared array, swapToSystem discipline),
  // but the snapshot serializes them as two copies. Re-unify so consumers
  // that key on bank-record identity (traffic instantiation, wave-11
  // hermit-pirate beats/vouch) see ONE record set; without this a
  // same-system restore never re-adopts (no systemLoaded → no swapToSystem).
  if (ctx.world.recordBanks && ctx.world.records) {
    ctx.world.recordBanks[ctx.world.currentSystem] = ctx.world.records;
  }
  // Issue #68: validate restored escape plans BEFORE the live-ship heal reads
  // them — a corrupt plan must never reach a hull, even for one frame.
  sanitizeEscapes(ctx);
  healLiveRecords(ctx);
  // Legacy save (no markets envelope): adopt the restored prices as the
  // current system's table — otherwise the rebind below would rebind to the
  // fresh baseline table world init built and the restored drift is lost.
  if (snap.world.markets === undefined && snap.world.prices && ctx.world.markets) {
    ctx.world.markets[ctx.world.currentSystem] = ctx.world.prices;
  }
  rebindPrices(ctx);
  const restoredCargo = sanitizeCargoList(snap.cargo);
  replaceCargo(ctx, restoredCargo);
  if (typeof snap.cargoCapacity === 'number') ctx.cargoCapacity = snap.cargoCapacity;
  if (snap.bio) {
    Object.assign(ctx.bio, snap.bio);
    ctx.bio.songEvent = null;
  }
  if (snap.player && ctx.player) Object.assign(ctx.player, snap.player);
  if (snap.ship && ctx.ship.object) {
    ctx.ship.object.position.fromArray(snap.ship.position);
    ctx.ship.object.quaternion.fromArray(snap.ship.quaternion);
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.ship.postJumpHold = false;
  }
  // Announce the system swap so station/solar/asteroid/world modules rebuild
  // into the restored system (consumed via lastEvents next frame). Covers
  // boot (live is 'freehold') and death-recovery in either direction.
  const sys = ctx.world.currentSystem;
  if (sys && sys !== fromSystem) ctx.emit('systemLoaded', { to: sys });
  sanitizeRestored(ctx);
  sanitizeLocker(ctx);
  sanitizeHangar(ctx);
  sanitizeNav(ctx);
  healPlayerHullKind(ctx);
  syncMountedToPlayer(ctx);
  syncMountedWeaponMirrors(ctx);
  applyMountedFlight(ctx);
  // Missing hangar rebuilds a starter and trims the hold to class max.
  // Re-seal snap cargo so a legacy blob cannot drop restored units.
  // Present hangar rows stay the source of truth (WAVE64 cargo swap).
  if (omitHangar) {
    const cargo = sanitizeCargoList(restoredCargo);
    replaceCargo(ctx, cargo);
    replaceMountedHangarCargo(ctx, cargo);
  }
}

/**
 * Issue #307: a respawn must not hand the pilot a hull already pointed at the
 * live star. #95 gave the fresh BOOT the same outward opening view, but the
 * boot-time restore still preserves an exact saved heading — so this runs only
 * on the two respawn placements (fresh start and death recovery), never on an
 * ordinary load. Object3D.lookAt aims local +Z at the target and the ship's nose
 * is local -Z, so the nose ends up pointing away from the star. A hull sitting
 * exactly on the star keeps whatever heading it already has.
 */
function faceAwayFromSun(ctx) {
  const obj = ctx && ctx.ship && ctx.ship.object;
  const sun = ctx && ctx.config && ctx.config.world && ctx.config.world.sunPosition;
  if (!obj || !obj.position || !sun) return false;
  if (!Number.isFinite(sun.x) || !Number.isFinite(sun.y) || !Number.isFinite(sun.z)) return false;
  const p = obj.position;
  const dx = p.x - sun.x, dy = p.y - sun.y, dz = p.z - sun.z;
  if (!(dx * dx + dy * dy + dz * dz > 1e-9)) return false;
  obj.lookAt(sun.x, sun.y, sun.z);
  return true;
}

/** Fresh start at the Freehold station when death finds no save (§4.4). */
function freshStart(ctx) {
  pendingAutosaves.delete(ctx);
  const fromSystem = ctx.world.currentSystem;
  const spec = starterShipSpecForOrigin(ctx.world?.origin);
  const name = spec.name ?? ctx.world.shipName ?? ctx.player?.name;
  if (ctx.player) {
    Object.assign(ctx.player, createShipState(spec.classKey, { name, faction: spec.faction }));
    healPlayerHullKind(ctx);
    ctx.player.faction = spec.faction;
    ctx.player.hullKind = spec.hullKind;
  }
  ctx.cargo.length = 0;
  ctx.cargoCapacity = 20;
  sanitizeLocker(ctx);
  rebuildStarterHangar(ctx);
  applyMountedFlight(ctx);
  // A living companion SURVIVES death wounded — never factory-reset (§ Bio
  // companion: ordinary defeat creates recovery and tenderness, not
  // surprise permanent loss). Mechanical starters keep neutral bio factors.
  const bio = ctx.bio;
  if (spec.hullKind === 'living') {
    bio.wounds = Math.min(1, (bio.wounds ?? 0) + 0.4);
    bio.mood = 'pained';
    bio.hunger = Math.max(0.4, bio.hunger ?? 0);
    bio.bond = Math.min(1, (bio.bond ?? 0) + 0.02);
  } else if (bio) {
    bio.speedFactor = 1;
    bio.turnFactor = 1;
  }
  const home = ctx.systems?.freehold?.station?.position ?? [1200, 20, 2400];
  if (ctx.ship.object) {
    // Keep fresh respawn safely outside the 8x mega-station exterior along the
    // anti-sunward radial (matching origins.js parkShip) so ordinary flight
    // clears both the station superstructure and the star.
    const standOff = Math.max((PHY.STATION_EXTERIOR_RADIUS || 0) + 132, PHY.STATION_CYL_RADIUS + 560);
    const rLen = Math.hypot(home[0], home[2]);
    const ux = rLen > 1e-3 ? home[0] / rLen : 0;
    const uz = rLen > 1e-3 ? home[2] / rLen : 1;
    ctx.ship.object.position.set(home[0] + ux * standOff, home[1] + 10, home[2] + uz * standOff);
    // Issue #307: the pad standoff is outward from the sun, so face that way
    // instead of leaving the identity heading pointed back into the star.
    faceAwayFromSun(ctx);
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.ship.postJumpHold = false;
  }
  // Death always returns you to Freehold Drift — the Compact's berth is home.
  ctx.world.currentSystem = 'freehold';
  rebindPrices(ctx);
  if (fromSystem !== 'freehold') ctx.emit('systemLoaded', { to: 'freehold' });
}

export function initSave(ctx) {
  // ---- death overlay (screens.css shared with station screens) ----
  const overlay = document.createElement('div');
  overlay.className = 'screen-overlay death-overlay';
  overlay.style.display = 'none';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'rw-death-title');
  const panel = document.createElement('div');
  panel.className = 'screen-panel death-panel';
  const title = document.createElement('div');
  title.className = 'death-title';
  title.id = 'rw-death-title';
  title.textContent = DEATH_TITLE;
  const line = document.createElement('div');
  line.className = 'death-line';
  line.setAttribute('role', 'status');
  line.textContent = DEATH_LINE_BERTH;
  const hint = document.createElement('div');
  hint.className = 'death-hint';
  hint.textContent = DEATH_HINT_BERTH;
  panel.append(title, line, hint);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  // Issue #125: the moment of loss. The plan and the hold receipt both read
  // these, so the overlay copy and the recovery agree on where she goes.
  let deathAt = 0;
  let deathCargo = [];

  function paintDeathCopy() {
    let source = 'fresh';
    try { source = readRecoveryPlan(ctx, deathAt).source; } catch { source = 'fresh'; }
    try {
      title.textContent = DEATH_TITLE;
      line.textContent = source === 'berth' ? DEATH_LINE_BERTH
        : source === 'autosave' ? DEATH_LINE_AUTOSAVE : DEATH_LINE_FRESH;
      hint.textContent = source === 'berth' ? DEATH_HINT_BERTH
        : source === 'autosave' ? DEATH_HINT_AUTOSAVE : DEATH_HINT_FRESH;
    } catch {
      /* never throw from death overlay paint */
    }
  }

  let dead = false;
  let deathTimer = 0;
  // Paused frames discard events without running consumers. Hold recovery
  // until update() can deliver the restored system's rebuild event.
  let recoveryPending = false;

  ctx.deathApi = {
    isOpen() { return dead === true; },
    // Agent API v2: the same recovery the Enter/click/auto-timer path runs.
    recover() { recover(); },
  };

  function recover() {
    if (!dead) return;
    if (ctx.flags.paused) {
      recoveryPending = true;
      return;
    }
    recoveryPending = false;
    try { disengageFlee(ctx, 'destroyed'); } catch { /* session helm must not block death recovery */ }
    dead = false;
    if (deathTimer) { clearTimeout(deathTimer); deathTimer = 0; }
    overlay.style.display = 'none';
    const { source, snap } = readRecoveryPlan(ctx, deathAt);
    // RW-005 option 1: never charge UU. Restore or freshStart only.
    if (snap) {
      restore(ctx, snap);
      // Issue #307: the restored berth/autosave heading may still point at the
      // star. The boot-time restore keeps its exact saved heading; this is the
      // death respawn, where the first ordinary throttle flight must survive.
      faceAwayFromSun(ctx);
      // Death-recovery aftermath: she remembers the dark (§ Bio companion).
      // Guarded to this death reload and living hulls — boot load and built hulls skip it.
      if (ctx.player?.faction === 'unknowables' || ctx.player?.hullKind !== 'built') {
        ctx.bio.mood = 'anxious';
      }
    } else {
      freshStart(ctx);
    }
    idleAccum = 0;
    nextDue = IDLE_INTERVAL;
    // Issue #125: the receipt says what the rewind cost. Seconds are the
    // sim clock the agent already reads; the hold diff is per commodity.
    const rewindSeconds = Math.max(0, Math.round(deathAt - ctx.world.time));
    const { lostCargo, lostUnits } = lostCargoRows(deathCargo, ctx.cargo);
    ctx.emit('commLine', { text: 'She limped home.' });
    ctx.emit('commLine', {
      text: `${source === 'fresh' ? 'No berth record.' : `Rewound ${rewindSeconds} s to your last ${source}.`} ${lostCargoLine(deathCargo, ctx.cargo)}`,
    });
    ctx.emit('recovered', { source, rewindSeconds, lostCargo, lostUnits });
    try {
      noteSessionEvent(ctx, { type: 'recovered', t: ctx.world.time, source, rewindSeconds, lostCargo, lostUnits });
    } catch {
      /* session ring must not block death recovery */
    }
    deathCargo = [];
  }

  function onPlayerDestroyed() {
    try { disengageFlee(ctx, 'destroyed'); } catch { /* session helm must not block death overlay */ }
    if (dead) return;
    dead = true;
    deathAt = Number.isFinite(ctx.world?.time) ? ctx.world.time : 0;
    deathCargo = sanitizeCargoList(ctx.cargo);
    paintDeathCopy();
    overlay.style.display = 'flex';
    deathTimer = setTimeout(recover, DEATH_HOLD_MS);
  }

  overlay.addEventListener('click', recover);
  window.addEventListener('keydown', (e) => {
    if (!dead) return;
    if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Digit1') recover();
  });

  // ---- berth records panel (KeyL, space-only) ----
  // Plain DOM in the settings.js inline-style pattern; display:none when
  // closed so it never swallows gameplay input. Manual slots sit beside the
  // autosave under SLOT_KEYS — boot load and death recovery never touch them.
  const berthRoot = document.createElement('div');
  berthRoot.id = 'rw-berth-records';
  berthRoot.style.cssText =
    'position:fixed;inset:0;display:none;align-items:center;justify-content:center;' +
    'background:rgba(2,5,11,0.72);z-index:60;pointer-events:none;' +
    "font-family:'Consolas','Cascadia Mono','Courier New',monospace;color:#dce8f4;";

  const berthPanel = document.createElement('div');
  berthPanel.style.cssText =
    'pointer-events:auto;min-width:380px;max-width:92vw;max-height:82vh;overflow-y:auto;' +
    'padding:18px 22px 16px;background:linear-gradient(180deg,#101826 0%,#0a101b 100%);' +
    'border:1px solid #2c3d52;border-radius:2px;font-size:13px;line-height:1.5;' +
    'box-shadow:0 0 0 1px rgba(111,210,224,0.06),0 12px 48px rgba(0,0,0,0.65);';
  berthPanel.setAttribute('role', 'dialog');
  berthPanel.setAttribute('aria-label', 'Berth Records');
  // Clicks on the panel must not reach the canvas (fire input).
  berthPanel.addEventListener('mousedown', (e) => e.stopPropagation());
  berthPanel.addEventListener('click', (e) => e.stopPropagation());
  berthRoot.appendChild(berthPanel);

  const berthTitle = document.createElement('div');
  berthTitle.textContent = 'BERTH RECORDS';
  berthTitle.style.cssText =
    'font-size:15px;letter-spacing:0.3em;color:#6fd2e0;margin-bottom:4px;' +
    'border-bottom:1px solid #22303f;padding-bottom:8px;';
  berthPanel.appendChild(berthTitle);

  const BERTH_HINT_HOLD = 'L or ESC to close — your ship holds. This is not Pause (P).';
  const BERTH_HINT_INTERRUPT = 'Ship holds. RESUME continues the interrupted leg. This is not Pause (P).';
  const BERTH_RESUME_AP = 'Autopilot is waiting. RESUME continues that leg.';
  const BERTH_RESUME_GATE = 'Gate charge is waiting. RESUME continues that jump.';
  const BERTH_RESUME_BOTH = 'Autopilot and gate charge are waiting. RESUME continues.';

  const berthHint = document.createElement('div');
  berthHint.textContent = BERTH_HINT_HOLD;
  berthHint.style.cssText = 'color:#5f7185;font-size:11px;letter-spacing:0.1em;margin:6px 0 12px;';
  berthPanel.appendChild(berthHint);

  document.body.appendChild(berthRoot);

  let berthOpen = false;
  let berthInterruptAp = false;
  let berthInterruptGate = false;

  function captureBerthInterrupt() {
    try {
      if (ctx.world && ctx.world.nav && ctx.world.nav.autopilot === true) berthInterruptAp = true;
    } catch { /* missing nav is not interrupt */ }
    try {
      const g = ctx.gate;
      if (g && (g.jumping || (typeof g.progress === 'number' && g.progress > 0))) {
        berthInterruptGate = true;
      }
    } catch { /* missing gate is not interrupt */ }
  }

  function clearBerthInterrupt() {
    berthInterruptAp = false;
    berthInterruptGate = false;
  }

  function berthInterruptArmed() {
    return berthInterruptAp === true || berthInterruptGate === true;
  }

  function applyBerthHoldFlag(next) {
    try {
      setBerthHold(ctx, next === true);
    } catch {
      try {
        if (ctx.flags) ctx.flags.berthHold = next === true;
      } catch { /* never fall back to paused */ }
    }
  }

  function setBerthOpen(next) {
    if (next) {
      try {
        if (canOpenPlayCard(ctx, 'berth') === false) return;
      } catch { /* skip mutex */ }
    }
    berthOpen = next;
    try {
      if (ctx.flags) ctx.flags.berthOpen = next;
    } catch { /* session flag is optional */ }
    if (next) {
      applyBerthHoldFlag(true);
      captureBerthInterrupt();
    } else {
      applyBerthHoldFlag(false);
      clearBerthInterrupt();
    }
    berthRoot.style.display = next ? 'flex' : 'none';
    berthRoot.setAttribute('aria-hidden', String(!next));
    if (next) {
      refreshBerth();
      syncBerthHoldUi();
    } else {
      syncBerthHoldUi();
      try {
        const ae = typeof document !== 'undefined' ? document.activeElement : null;
        if (ae && typeof berthRoot.contains === 'function' && berthRoot.contains(ae) && typeof ae.blur === 'function') {
          ae.blur();
        }
      } catch { /* close still wins */ }
    }
  }

  function requestBerthClose() {
    captureBerthInterrupt();
    if (berthInterruptArmed()) {
      syncBerthHoldUi();
      return;
    }
    setBerthOpen(false);
  }

  function resumeBerthHold() {
    clearBerthInterrupt();
    setBerthOpen(false);
  }

  function saveToSlot(slotKey, n) {
    if (trySave(slotKey)) {
      ctx.emit('commLine', { text: 'Berth record sealed — slot ' + n + '.' });
      refreshBerth();
    }
  }

  function loadFromSlot(slotKey) {
    // Paused: system updates are frozen (main.js skips the loop), so a
    // cross-system restore's 'systemLoaded' would rotate out of the event
    // queue unseen — station/gates/environment would stay desynced from the
    // restored world until the next jump. Refuse like the docked gate.
    if (ctx.flags.paused) return;
    if (ctx.gate?.jumping) {
      ctx.emit('saveBlocked', { reason: 'Mid-jump — berth record refused.', source: 'berth' });
      return;
    }
    // saveBlockReason does not emit on its own (trySave does) — toast here.
    const reason = saveBlockReason();
    if (reason) {
      ctx.emit('saveBlocked', { reason, source: 'berth' });
      return;
    }
    const snap = loadSnapshot(slotKey);
    if (!snap) return; // empty or corrupt berth — nothing to restore
    restore(ctx, snap);
    clearBerthInterrupt();
    applyBerthHoldFlag(false);
    setBerthOpen(false);
    ctx.emit('commLine', { text: 'Berth record restored.' });
  }

  const berthRows = [];
  const BERTH_SLOTS = [
    ['auto', KEY, 'AUTOSAVE'],
    ['1', SLOT_KEYS[0], 'SLOT 1'],
    ['2', SLOT_KEYS[1], 'SLOT 2'],
    ['3', SLOT_KEYS[2], 'SLOT 3'],
  ];
  for (const [slot, slotKey, labelText] of BERTH_SLOTS) {
    const row = document.createElement('div');
    row.className = 'rw-berth-row';
    row.setAttribute('data-slot', slot);
    row.style.cssText =
      'display:flex;align-items:center;gap:10px;padding:8px 2px;' +
      'border-bottom:1px solid #1a2634;';

    const textWrap = document.createElement('div');
    textWrap.style.cssText = 'flex:1;min-width:0;';
    const label = document.createElement('div');
    label.textContent = labelText;
    label.style.cssText = 'color:#9fb2c6;font-size:11px;letter-spacing:0.2em;';
    const meta = document.createElement('div');
    meta.className = 'rw-berth-meta';
    meta.style.cssText = 'color:#7d93ab;font-size:12px;margin-top:2px;';
    textWrap.appendChild(label);
    textWrap.appendChild(meta);
    row.appendChild(textWrap);

    if (slot !== 'auto') {
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'screen-btn rw-berth-save';
      saveBtn.textContent = 'SAVE';
      saveBtn.style.cssText = 'width:auto;padding:4px 12px;';
      saveBtn.addEventListener('click', () => saveToSlot(slotKey, slot));
      row.appendChild(saveBtn);
    }

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'screen-btn rw-berth-load';
    loadBtn.textContent = 'LOAD';
    loadBtn.style.cssText = 'width:auto;padding:4px 12px;';
    loadBtn.addEventListener('click', () => loadFromSlot(slotKey));
    row.appendChild(loadBtn);

    berthPanel.appendChild(row);
    berthRows.push({ key: slotKey, meta, loadBtn });
  }

  const berthResumeWrap = document.createElement('div');
  berthResumeWrap.setAttribute('aria-hidden', 'true');
  berthResumeWrap.style.cssText = 'display:none;margin-top:14px;padding-top:12px;border-top:1px solid #2c3d52;';
  const berthResumeWhy = document.createElement('div');
  berthResumeWhy.style.cssText = 'color:#9fb2c6;font-size:12px;line-height:1.45;margin:0 0 10px;';
  berthResumeWhy.id = 'rw-berth-resume-why';
  const berthResumeBtn = document.createElement('button');
  berthResumeBtn.type = 'button';
  berthResumeBtn.className = 'screen-btn screen-btn-warm rw-berth-resume';
  berthResumeBtn.textContent = 'RESUME';
  berthResumeBtn.setAttribute('aria-describedby', 'rw-berth-resume-why');
  berthResumeBtn.style.cssText =
    'width:100%;padding:10px 16px;font-size:14px;letter-spacing:0.18em;text-align:center;';
  berthResumeBtn.addEventListener('click', resumeBerthHold);
  berthResumeWrap.appendChild(berthResumeWhy);
  berthResumeWrap.appendChild(berthResumeBtn);
  berthPanel.appendChild(berthResumeWrap);

  function syncBerthHoldUi() {
    try {
      const interrupt = berthInterruptArmed();
      berthHint.textContent = interrupt ? BERTH_HINT_INTERRUPT : BERTH_HINT_HOLD;
      berthResumeWrap.style.display = interrupt ? 'block' : 'none';
      berthResumeWrap.setAttribute('aria-hidden', interrupt ? 'false' : 'true');
      if (berthInterruptAp && berthInterruptGate) berthResumeWhy.textContent = BERTH_RESUME_BOTH;
      else if (berthInterruptAp) berthResumeWhy.textContent = BERTH_RESUME_AP;
      else if (berthInterruptGate) berthResumeWhy.textContent = BERTH_RESUME_GATE;
      else berthResumeWhy.textContent = '';
    } catch { /* skip UI; never throw; never pause */ }
  }

  function refreshBerth() {
    let paused = false;
    try { paused = !!(ctx.flags && ctx.flags.paused); } catch { paused = false; }
    for (const row of berthRows) {
      const snap = loadSnapshot(row.key);
      if (snap) {
        const sysId = snap.world.currentSystem;
        const sysName = SYSTEMS[sysId] ? SYSTEMS[sysId].name : sysId;
        row.meta.textContent =
          new Date(snap.savedAt).toLocaleString() + ' · ' + sysName + ' · ' + snap.world.credits + ' UU';
        if (paused) {
          row.loadBtn.disabled = true;
          row.loadBtn.textContent = 'LOAD — resume first';
        } else {
          row.loadBtn.disabled = false;
          row.loadBtn.textContent = 'LOAD';
        }
      } else {
        row.meta.textContent = '— empty berth —';
        row.loadBtn.disabled = true;
        row.loadBtn.textContent = 'LOAD';
      }
    }
  }

  function liveBerthCode() {
    try {
      const c = codeOf(ctx, 'berth');
      if (typeof c === 'string' && c) return c;
    } catch {
      /* last-ditch */
    }
    return 'KeyL';
  }

  function settingsMutexOwns() {
    try {
      if (settingsOwnsScreen()) return true;
      if (ctx.settingsApi && typeof ctx.settingsApi.isOpen === 'function' && ctx.settingsApi.isOpen() === true) {
        return true;
      }
    } catch {
      /* fail open to existing guards */
    }
    return false;
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const code = decodeKeyCode(e);
    if (code === liveBerthCode()) {
      if (settingsMutexOwns()) return;
      // Never intercept: no preventDefault/stopPropagation. While docked or
      // paused other overlays own the screen, and while dead the death
      // overlay does — only allow closing in those states.
      if (berthOpen) requestBerthClose();
      else if (!ctx.flags.docked && !ctx.flags.paused && !dead) {
        let blocked = false;
        try { blocked = playSurfaceBlocked(ctx) === true; } catch { blocked = false; }
        if (!blocked) setBerthOpen(true);
      }
    } else if (code === 'Escape' && berthOpen) {
      requestBerthClose();
    }
  });

  ctx.berthApi = {
    isOpen() { return berthOpen === true; },
    openFromPause() {
      try {
        if (berthOpen) return;
        if (dead) return;
        try { if (ctx.flags && ctx.flags.docked) return; } catch { /* docked read is optional */ }
        setBerthOpen(true);
      } catch { /* mutex / pause-open skip; never throw */ }
    },
    closeIfOpen() {
      try {
        if (berthOpen) setBerthOpen(false);
      } catch { /* close is best-effort */ }
    },
    syncPausedLoad() {
      try { if (berthOpen) refreshBerth(); } catch { /* LOAD label is optional */ }
    },
  };

  // ---- save gating ----

  /** Null when a save is allowed; a refusal reason string when blocked. */
  function saveBlockReason() {
    return hostileEncounterBlock(ctx);
  }

  /** Attempt a save. Returns true when written. */
  function trySave(key = KEY, opts) {
    if (!ctx.player || !ctx.ship.object || dead) return false;
    if (key === KEY) return requestAutosave(ctx, opts);
    // Mid-jump state is incoherent (ships despawned, system half-swapped);
    // the 'systemLoaded' autosave waits until the jump completes. Autosaves
    // retain a retry request; this manual berth save only reports refusal.
    if (ctx.gate?.jumping) {
      ctx.emit('saveBlocked', { reason: 'Mid-jump — berth record refused.', source: 'berth' });
      return false;
    }
    const reason = saveBlockReason();
    if (reason) {
      ctx.emit('saveBlocked', { reason, source: 'berth' });
      return false;
    }
    try {
      localStorage.setItem(key, JSON.stringify(snapshot(ctx)));
      return true;
    } catch {
      return false; // storage full/unavailable — stay silent, game continues
    }
  }

  // ---- boot-time load (constructed after ship/world; restores wholesale) ----
  const bootSnap = loadSnapshot();
  if (bootSnap) restore(ctx, bootSnap);

  let idleAccum = 0;
  let nextDue = IDLE_INTERVAL;
  // 'systemLoaded' fires at the jump MIDPOINT while ctx.gate.jumping is still
  // true (jump.js ends the sequence ~half a charge later) — the save must
  // wait for a coherent post-jump state, not be dropped.
  let jumpSavePending = false;
  let pendingRetry = 0;

  return {
    update(dt) {
      if (berthOpen && (ctx.flags.docked || dead)) setBerthOpen(false);
      for (const ev of ctx.lastEvents) {
        if (ev.type === 'playerDestroyed') { onPlayerDestroyed(); continue; }
        if (dead) continue;
        if (ev.type === 'docked' || ev.type === 'undocked') {
          // Issue #125: the berth checkpoints. The launch save is taken with
          // flags.docked already false, so the berth-ness is explicit here.
          if (trySave(KEY, { berth: true })) jumpSavePending = false;
          idleAccum = 0;
          nextDue = IDLE_INTERVAL;
        } else if (ev.type === 'systemLoaded' && JUMP.saveOnJump) {
          jumpSavePending = true;
          pendingRetry = 0;
        }
      }
      // recover() clears the request once the simulation can consume its events.
      if (recoveryPending) recover();
      // Complete a deferred jump autosave once the swap has finished.
      if (jumpSavePending && !dead) {
        if (!ctx.gate.jumping) {
          pendingRetry += dt;
          if (pendingRetry >= 0.5) { // retry cadence if combat-blocked
            pendingRetry = 0;
            if (trySave()) {
              jumpSavePending = false;
              idleAccum = 0;
              nextDue = IDLE_INTERVAL;
            }
          }
        }
        return;
      }
      // Completed transactions and arrival saves can be refused. Retry even
      // at a berth, through exactly the same encounter and jump gates.
      const pending = pendingAutosaves.get(ctx);
      if (pending && !dead && !ctx.player?.destroyed) {
        pending.elapsed += dt;
        if (pending.elapsed >= BLOCK_RETRY) trySave();
        return;
      }
      // Idle autosave in space only; dock transactions save at completion.
      if (dead || ctx.flags.docked) return;
      idleAccum += dt;
      if (idleAccum >= nextDue) {
        idleAccum = 0;
        nextDue = trySave() ? IDLE_INTERVAL : BLOCK_RETRY;
      }
    },
  };
}
