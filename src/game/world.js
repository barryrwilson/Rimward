import * as THREE from 'three';
import { COMMODITIES, SHIP_CLASSES, SYSTEMS, BANDS, ACES, ORIGIN_ARCS, NAMED_GUNS, CALLOW, JUMP, ESCAPE, DEFENSE, FACTIONS } from './state.js'; // FACTIONS: issue #367 war-linked dock walk
import { initPrices, tickPrices, applyEventPressure } from './market.js';
import { writeStationHold } from './traffic-feel.js';
import { PHY } from './physics.js';
import { tickDerelicts, writeDerelictPosition } from './derelict.js';
import { minableAsteroidGroups } from './asteroid-fields.js';
// Issue #367: the war-quarry replenish sanitizes generated names exactly the
// way station.js's warDisplayName does. stripControlChars is a hoisted
// function declaration read only at tick time, so this edge never fires at
// module init (the same runtime-only discipline save.js documents for npc.js).
import { stripControlChars, NAME_MAX } from './save.js';
import {
  shadowJobForRecordId, shadowRoute, isShadowRecordId,
  certifyShadowSystem, shadowPlanetsClear, shadowHullExtent,
} from './courier-shadow.js';
import {
  readEscape,
  escapeActive,
  escapeRouted,
  writeEscapePosition,
  stepEscapeToward,
  driftEscape,
  tickEscape,
  escapeArriveRadius,
  authoredGate,
  escapeVec,
  replanEscape,
  writeEscapeWakeSite,
  finishEscape,
  escapePublicIdentity,
} from './npc-escape.js';
import { initDistantChatter } from './distant-chatter.js';

/**
 * World — the persistent layer (doc §8 Living World), multi-system.
 *
 * - RECORD BANKS §8.2/§15.3: each star system owns a bank of persistent NPC
 *   identities generated lazily from SYSTEMS[id].cast (traders/pirates/
 *   patrols/ace flag) on first need. Miner count is derived from
 *   cast.traders (busy systems 1–2, hush/verge 0) — not a cast field.
 *   ctx.world.recordBanks = { sysId: [...] };
 *   ctx.world.records REMAINS the current system's array (station.js/npc.js
 *   keep reading it). On 'systemLoaded' the outgoing array is stashed under
 *   its own system id and the destination bank is swapped in (generated on
 *   first visit). The named ace 'Carver Illyx' exists ONLY in the Freehold
 *   cast — his bounty lives there.
 * - ROUTES §15.3: traders fly a station hold (outside the D5 cylinder) →
 *   one physical dest gate (def.gates). Patrols keep a station hold → gate →
 *   planet. Miners keep a station hold → asteroid field center (never a
 *   planet). Stored JSON-plain so save.js can serialize them. Waypoint 0
 *   is the "home" stop (station hold for traders/miners/patrols).
 * - INTER-SYSTEM MIGRATION §8.2: a trader that reaches its outbound gate
 *   dwells there. Only the ~90s pickMigrant interval may mark one
 *   gate-ready trader 'inTransit' toward that gate's `.to` (physical
 *   gates only — never hub routes). Unpicked lingerers reverse to the
 *   station so the current system keeps local traffic. When the eta
 *   passes the record moves to the destination bank at that system's
 *   arrival gate, heading station-ward. The ace, pirates, and miners NEVER migrate.
 * - GALAXY TICK: every existing recordBanks entry advances ~once per
 *   second. Unvisited systems stay ungenerated. One pickMigrant per
 *   interval may take a gate-ready trader from any existing bank.
 * - DYNAMIC EVENTS §8.5: one major event at a time (§8.4), 3–6 min apart,
 *   2–4 min duration, with market pressure and traffic weighting. Scope is
 *   the current system, unchanged from wave 1.
 * - INCIDENTS + AFTERMATH §8.7 WITNESS RULE: wrecks are staged ONLY from real
 *   npcDestroyed incidents (never fabricated). Wreck records are JSON-plain
 *   and carry a `system` tag; meshes live in a module map and are torn down
 *   on jump (data survives), then rebuilt for the current system's unmeshed
 *   entries — the same path that covers save restores.
 * - MILESTONES §8.8: first-time beats, non-interrupting, fired once each as
 *   emit('milestone', {id, line}) in the terse voice of §13.5.
 * - WAVE 7 — NAMED-GUN LINEAGE + ORIGIN ARCS: defeating Sister Vane schedules
 *   a successor (same name, harder resolve, grown bounty) after
 *   ACES.hunter.lineage.respawnDelay world-seconds, until the last bearer
 *   falls and milestone 'namedGunBroken' ends the line. Wave 8 gives the
 *   Freehold's Carver Illyx a kin-carried lineage of the same shape —
 *   exactly one successor, then milestone 'illyxLineBroken' ends his line.
 *   Wave 9 closes the pair: once both broken-line milestones stand, the rim
 *   itself reacts — milestone 'rimWithoutGuns' fires once, fear takes a
 *   one-time bump, and pirates everywhere yield sooner (NAMED_GUNS).
 *   Wave 10 answers the vacuum: while 'rimWithoutGuns' stands and fear sits
 *   maxed, new names rise to hunt the player — aspirants, not line-bearers,
 *   one at a time, three total ('gunRisen' per rise, milestone
 *   'aspirantBroken' on the first fall), then the rim stays quiet.
 *   Wave 11: after the third aspirant falls the rim answers once —
 *   milestone 'rimAnswered' plus a 'songShift' { reason: 'aftermath' } —
 *   and Old Callow remembers: each verge visit near him voices a rotating
 *   return line, and once he sells a single vouch into the keepers'
 *   second column ('callowVouch' hail intent, 'callowVouched' milestone).
 *   Wave 12: the hermit keeps books on the player too — post-vouch visits
 *   draw from CALLOW.vouchedReturnLines (same callowReturns cursor), and a
 *   hail press near a vouched Callow is refused (rotating refuseLines, one
 *   per verge visit, no hail card — he sold the word once).
 *   Wave 10 names the Verge's lone pirate ('Old Callow') and gives him a
 *   one-time proximity beat — the hermit who remembers the lane, his line
 *   gone cold if the rim already stands without Guns ('hermitPirateMet').
 *   Origin payoff arcs
 *   close the situations origins opened: ledgerDebt gets escalating creditor
 *   calls (and a collector) while credits < 0, and a colder second round
 *   (Dresk again, milestone 'debtClearedAgain') if the player re-enters debt
 *   after clearing; the other four origins fire one-time 'originPayoff'
 *   beats, with all four growing two 'originBeat' mid-beats each ahead
 *   of the payoff — beautiful/marked since wave 8, drifter/greenhand
 *   added wave 9 (clue count/hint, and faction reputation thresholds). State lives in ctx.world.aceRivalry
 *   { hunterGeneration, hunterDownAt, illyxGeneration, illyxDownAt,
 *   aspirantRisen, aspirantDownAt, aspirantFlying } and
 *   the flat JSON-plain
 *   ctx.world.originArc — both persisted via WORLD_FIELDS
 *   'aceRivalry'/'originArc' and re-resolved per frame (save.js swaps world
 *   fields wholesale on restore).
 *
 * ctx.world.time is advanced by main.js before systems run.
 */

// ---------- Geography (per-system, from SYSTEMS defs §15.1/§15.3) ----------
function gatePoint(def) {
  // Primary gate (gates[0]) anchors routes/planet layout for the system.
  const p = def.gates[0].position;
  return new THREE.Vector3(p[0], p[1], p[2]);
}

function plusXOf(station) {
  return { x: station.x + 1, y: station.y, z: station.z };
}

// One shared route serves mixed classes; freighter hold fits every hull.
function stationHoldVec(station, fromPos) {
  const hold = new THREE.Vector3();
  writeStationHold(hold, station, 'freighter', fromPos);
  return hold;
}

/**
 * Build diversified sector destinations for traders: physical gates, Lamplighter
 * hub junctions (weighted for multi-route hubs), and outer sub-regions.
 * Only physical `gates[n]` entries carry a non-null `outboundTo` for migration.
 */
function sectorTraderDestinations(def) {
  const dests = [];
  const gates = Array.isArray(def?.gates) ? def.gates : [];
  for (let g = 0; g < gates.length; g++) {
    const p = gates[g]?.position;
    if (Array.isArray(p) && p.length >= 3) {
      dests.push({ pos: new THREE.Vector3(p[0], p[1], p[2]), outboundTo: gates[g].to ?? null, kind: 'gate' });
    }
  }
  const hub = def?.hub;
  if (hub && Array.isArray(hub.position) && hub.position.length >= 3 && Array.isArray(hub.routes) && hub.routes.length > 0) {
    const hp = hub.position;
    // A multi-route Lamplighter hub handles heavy multi-system traffic; give it
    // 2 slots when serving 3+ destinations so traffic balances naturally.
    const slots = hub.routes.length >= 3 ? 2 : 1;
    for (let s = 0; s < slots; s++) {
      dests.push({ pos: new THREE.Vector3(hp[0], hp[1], hp[2]), outboundTo: null, kind: 'hub' });
    }
  }
  const regions = Array.isArray(def?.regions) ? def.regions : [];
  for (let r = 0; r < regions.length; r++) {
    const c = regions[r]?.center;
    if (Array.isArray(c) && c.length >= 3) {
      dests.push({ pos: new THREE.Vector3(c[0], c[1], c[2]), outboundTo: null, kind: 'region' });
    }
  }
  return dests;
}

/** Station hold → diversified sector destination (gates, Lamplighter hub, sub-regions). */
export function traderRouteWaypoints(def, i) {
  const station = stationPoint(def);
  const dests = sectorTraderDestinations(def);
  if (!dests.length) {
    return { waypoints: [stationHoldVec(station, plusXOf(station))], outboundTo: null };
  }
  const idx = ((i % dests.length) + dests.length) % dests.length;
  const pick = dests[idx];
  return {
    waypoints: [stationHoldVec(station, pick.pos), pick.pos.clone()],
    outboundTo: pick.outboundTo,
  };
}

/**
 * Diversified outer-sector patrol / pirate lane anchors (hub, physical gates,
 * asteroid belt, and inhabited sub-regions) so security and raiders spread across
 * the whole sector rather than crowding a single gate.
 */
function sectorAxisPoints(def) {
  const pts = [];
  for (const g of def?.gates ?? []) {
    if (Array.isArray(g?.position) && g.position.length >= 3) {
      pts.push(new THREE.Vector3(g.position[0], g.position[1], g.position[2]));
    }
  }
  if (Array.isArray(def?.hub?.position) && def.hub.position.length >= 3) {
    pts.push(new THREE.Vector3(def.hub.position[0], def.hub.position[1], def.hub.position[2]));
  }
  for (const r of def?.regions ?? []) {
    if (Array.isArray(r?.center) && r.center.length >= 3) {
      pts.push(new THREE.Vector3(r.center[0], r.center[1], r.center[2]));
    }
  }
  const field = rawFieldVec(def);
  if (field) pts.push(field);
  return pts;
}

function traderArrivalWaypoints(def, fromId) {
  const station = stationPoint(def);
  const gates = def.gates;
  if (!gates?.length) {
    return { waypoints: [stationHoldVec(station, plusXOf(station))], outboundTo: null };
  }
  let idx = fromId ? gates.findIndex((g) => g.to === fromId) : 0;
  if (idx < 0) idx = 0;
  const dest = gates[idx];
  const p = dest.position;
  const gate = new THREE.Vector3(p[0], p[1], p[2]);
  return {
    waypoints: [stationHoldVec(station, gate), gate],
    outboundTo: dest.to,
  };
}
function stationPoint(def) {
  const p = def.station.position;
  return new THREE.Vector3(p[0], p[1], p[2]);
}
function fieldPoint(def, groupIndex = 0) {
  // Pick among the system's 3–8 consolidated minable asteroid clusters so NPC
  // miners fan out across belts instead of piling into one spot.
  const groups = minableAsteroidGroups(def);
  if (groups.length > 0) {
    const idx = Number.isInteger(groupIndex) && groupIndex >= 0 ? (groupIndex % groups.length) : 0;
    const c = groups[idx]?.center;
    if (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Number.isFinite(c[2])) {
      return new THREE.Vector3(c[0], c[1], c[2]);
    }
  }
  const f = def.field;
  const c = f && f.center;
  if (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Number.isFinite(c[2])) {
    return new THREE.Vector3(c[0], c[1], c[2]);
  }
  const s = stationPoint(def);
  return jitter(new THREE.Vector3(s.x + 320, s.y - 24, s.z - 280), 50);
}

/** Busy systems get 1–2 miners; hush/verge (0–1 traders) get none. */
export function minerCountForCast(cast) {
  const traders = (cast && cast.traders) | 0;
  return Math.min(2, Math.max(0, (traders / 4) | 0));
}

export const MINER_CARGO_CAP = 8;
const MINER_OFFSCREEN_INTERVAL = 5;

function cargoUnitsOf(rec) {
  const cargo = rec && rec.cargo;
  if (!Array.isArray(cargo)) return 0;
  let n = 0;
  for (let i = 0; i < cargo.length; i++) n += cargo[i].units | 0;
  return n;
}

function addMinerOre(rec, units) {
  rec.cargo ??= [];
  const room = MINER_CARGO_CAP - cargoUnitsOf(rec);
  if (room <= 0 || units <= 0) return 0;
  const add = units < room ? units : room;
  const key = 'rawOre';
  for (let i = 0; i < rec.cargo.length; i++) {
    if (rec.cargo[i].commodity === key) {
      rec.cargo[i].units = (rec.cargo[i].units | 0) + add;
      return add;
    }
  }
  rec.cargo.push({ commodity: key, units: add });
  return add;
}

function minerAtField(rec) {
  if (!rec || rec.role !== 'miner' || !rec.route || rec.route.length < 2) return false;
  const lastLeg = rec.route.length - 2;
  return rec.leg === lastLeg && rec.legT >= 0.98 && rec.dir > 0;
}

function tickMinerExtract(rec, ctx) {
  if (rec.live) return;
  rec.cargo ??= [];
  rec.mineAt ??= 0;
  if (cargoUnitsOf(rec) >= MINER_CARGO_CAP) return;
  const now = Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  if (now - rec.mineAt < MINER_OFFSCREEN_INTERVAL) return;
  rec.mineAt = now;
  addMinerOre(rec, 1);
}

function planetPoint(def) {
  // Beyond the gate down-lane: the far colony approach. Mirrors the wave-1
  // Freehold layout exactly (gate dir × (|gate| + 350), y flattened, 150u
  // lateral offset flipping with the gate's z side).
  const g = gatePoint(def);
  const len = g.length();
  const p = g.multiplyScalar((len + 350) / len);
  p.y = 10;
  p.x += def.gates[0].position[2] < 0 ? -150 : 150;
  return p;
}
function systemAnchor(sysId) {
  // JSON-plain station point; npc.js ring modes (pirates/patrols/ace) orbit
  // record.anchor instead of the wave-1 global stationPosition.
  const p = SYSTEMS[sysId].station.position;
  return { x: Math.round(p[0]), y: Math.round(p[1]), z: Math.round(p[2]) };
}

// ---------- Record generation §8.2 ----------
// Issue #270: every cast slot needs a readable name. Authored systems get
// authored pools below; generated systems (94 reachable hubs) have no pools,
// so poolName falls through to a deterministic name instead of the old
// `<Role> <sysId>-<n>` debug label. The generator is seeded by system id,
// role and slot, so a record keeps its name across save/reload; role offsets
// keep generated names unique within one system (cast counts stay far below
// the 40-name stride). scripts/issue-270-npc-names-test.mjs covers every
// system and fails if a cast outgrows its authored pool.
const GEN_NAME_ADJECTIVES = [
  'Red', 'Pale', 'Iron', 'Quiet', 'Slow', 'Gilt', 'Ash', 'Marrow',
  'Broken', 'Still', 'Late', 'Hollow', 'Cinder', 'Salt', 'Copper', 'Long',
  'Low', 'Old', 'Grey', 'Bitter', 'Bright', 'Black', 'Worn', 'Silver',
];
const GEN_NAME_NOUNS = [
  'Vane', 'Marlow', 'Wren', 'Quill', 'Tooth', 'Ilex', 'Tally', 'Rook',
  'Oath', 'Jack', 'Bell', 'Whisper', 'Harrow', 'Mercy', 'Consign', 'Orchard',
  'Cart', 'Tithe', 'Reckoning', 'Lantern', 'Reed', 'Sparrow', 'Gale', 'Frost',
];
const GEN_NAME_SPACE = GEN_NAME_ADJECTIVES.length * GEN_NAME_NOUNS.length;
// Issue #505: disjoint martial vocabularies for featured/replenished war
// patrols vs ambient crowd patrols so war-contract quarries can never collide
// with civilian trader/miner/pirate/Q-ship names or crowd patrol names in any
// system (visited or unvisited). Zero Math.random() draws at bank creation.
const PATROL_GEN_ADJECTIVES = [
  'Vigilant', 'Sovereign', 'Stern', 'Stark', 'Sworn', 'Vanguard', 'Firm', 'Keen',
  'Resolute', 'Cold', 'Hard', 'High', 'True', 'Bold', 'Grim', 'Dour',
  'Fleet', 'Stout', 'Valiant', 'Sharp', 'Clear', 'Solemn', 'Brisk', 'Brazen',
];
const PATROL_GEN_NOUNS = [
  'Warden', 'Marshal', 'Bulwark', 'Aegis', 'Bastion', 'Sentinel', 'Halberd', 'Arbiter',
  'Garrison', 'Outrider', 'Rampart', 'Picket', 'Cordon', 'Justicar', 'Banner', 'Scepter',
  'Shield', 'Pike', 'Vigil', 'Standard',
];
const CROWD_PATROL_GEN_NOUNS = [
  'Cutter', 'Escort', 'Aux', 'Watch', 'Guard', 'Sweeper',
  'Skiff', 'Corvette', 'Barge', 'Pinnace', 'Sloop', 'Vedette',
];
const PATROL_GEN_SPACE = PATROL_GEN_ADJECTIVES.length * PATROL_GEN_NOUNS.length;
const CROWD_PATROL_GEN_SPACE = PATROL_GEN_ADJECTIVES.length * CROWD_PATROL_GEN_NOUNS.length;
const GEN_ROLE_OFFSET = {
  Freighter: 0, Reaver: 40, Patrol: 80, Miner: 120, Hauler: 240,
  // Issue #339: crowd roles use offsets beyond the legacy 0-240 range so an
  // ambient name can never collide with a featured cast or Q-ship cover.
  CrowdFreighter: 300, CrowdReaver: 340, CrowdPatrol: 380, CrowdMiner: 420,
};

function nameHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function generatedName(sysId, role, i) {
  const offset = GEN_ROLE_OFFSET[role] ?? 300;
  if (role === 'Patrol') {
    const k = ((nameHash(sysId) + offset + i) % PATROL_GEN_SPACE + PATROL_GEN_SPACE) % PATROL_GEN_SPACE;
    return `${PATROL_GEN_ADJECTIVES[k % PATROL_GEN_ADJECTIVES.length]} ${PATROL_GEN_NOUNS[(k / PATROL_GEN_ADJECTIVES.length) | 0]}`;
  }
  if (role === 'CrowdPatrol') {
    const k = ((nameHash(sysId) + offset + i) % CROWD_PATROL_GEN_SPACE + CROWD_PATROL_GEN_SPACE) % CROWD_PATROL_GEN_SPACE;
    return `${PATROL_GEN_ADJECTIVES[k % PATROL_GEN_ADJECTIVES.length]} ${CROWD_PATROL_GEN_NOUNS[(k / PATROL_GEN_ADJECTIVES.length) | 0]}`;
  }
  const k = (nameHash(sysId) + offset + i) % GEN_NAME_SPACE;
  return `${GEN_NAME_ADJECTIVES[k % GEN_NAME_ADJECTIVES.length]} ${GEN_NAME_NOUNS[(k / GEN_NAME_ADJECTIVES.length) | 0]}`;
}

// ---------- Issue #339: deterministic ambient crowd records ----------
// Crowd records are appended AFTER the featured cast so the legacy
// createRecords loops keep their exact Math.random draw order (the boot
// harness seeds Math.random, and the issue-201 route fixture depends on that
// stream). Every crowd value below comes from a per-system hash/xorshift, so
// generating the crowd consumes ZERO global Math.random draws.
function crowdUnit(sysId, role, slot, salt) {
  let x = nameHash('crowd:' + sysId + ':' + role + ':' + slot + ':' + salt) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 2246822507) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489909) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function crowdJitter(v, amount, sysId, role, slot, salt) {
  v.x += (crowdUnit(sysId, role, slot, salt + ':x') - 0.5) * 2 * amount;
  v.y += (crowdUnit(sysId, role, slot, salt + ':y') - 0.5) * 2 * amount * 0.4;
  v.z += (crowdUnit(sysId, role, slot, salt + ':z') - 0.5) * 2 * amount;
  return v;
}

// Issue #381 / #496: weight freighter bulk cargo so mundane staples
// (provisions, refinedMetals, rawOre) make up ~95% of freighter commodity
// slots in compact 1–3 unit lots and rare livingRock makes up ~5% in 1-unit
// specimen lots. Quartiles 0..2 of the [0, 1) draw stay on the three mundane
// staples; quartile 3 [0.75, 1.0) splits into provisions [0.75, 0.85), rawOre
// [0.85, 0.95), and livingRock [0.95, 1.0), preserving the exact 4-quartile
// collision loop and Math.random draw count of traderCargo().
const STAPLE_BULK_KEYS = ['provisions', 'refinedMetals', 'rawOre'];

function freighterCommodityFromRoll(r) {
  if (r < 0.25) return 'provisions';
  if (r < 0.50) return 'refinedMetals';
  if (r < 0.75) return 'rawOre';
  if (r < 0.85) return 'provisions';
  if (r < 0.95) return 'rawOre';
  return 'livingRock';
}

function resolveFreighterCommodity(r, usedKeys) {
  const key = freighterCommodityFromRoll(r);
  if (!usedKeys.has(key)) return key;
  const start = Math.max(0, STAPLE_BULK_KEYS.indexOf(key));
  for (let k = 1; k <= STAPLE_BULK_KEYS.length; k++) {
    const alt = STAPLE_BULK_KEYS[(start + k) % STAPLE_BULK_KEYS.length];
    if (!usedKeys.has(alt)) return alt;
  }
  return key;
}

function freighterUnitsFromRoll(key, uRoll) {
  return key === 'livingRock'
    ? 1
    : 1 + ((uRoll * 3) | 0);
}

/** Deterministic 1-2 commodity manifest, mirroring traderCargo without draws. */
function crowdCargo(sysId, slot) {
  const n = 1 + ((crowdUnit(sysId, 'trader', slot, 'cargoN') * 2) | 0);
  const manifest = [];
  const usedIdx = new Set();
  const usedKeys = new Set();
  for (let i = 0; i < n; i++) {
    const r = crowdUnit(sysId, 'trader', slot, 'cargoKey:' + i);
    let idx = (r * LEGAL_KEYS.length) | 0;
    let guard = 0;
    let collided = false;
    while (usedIdx.has(idx) && guard++ < LEGAL_KEYS.length) {
      idx = (idx + 1) % LEGAL_KEYS.length;
      collided = true;
    }
    usedIdx.add(idx);
    const sub = r * LEGAL_KEYS.length - Math.floor(r * LEGAL_KEYS.length);
    const effRoll = collided ? (idx + sub) / LEGAL_KEYS.length : r;
    const key = resolveFreighterCommodity(effRoll, usedKeys);
    usedKeys.add(key);
    const uRoll = crowdUnit(sysId, 'trader', slot, 'cargoUnits:' + i);
    manifest.push({ commodity: key, units: freighterUnitsFromRoll(key, uRoll) });
  }
  return manifest;
}

/** Deterministic crowd name, probed past any legacy/crowd collision. */
function crowdName(sysId, role, slot, seen) {
  const space = role === 'CrowdPatrol'
    ? CROWD_PATROL_GEN_SPACE
    : (role === 'Patrol' ? PATROL_GEN_SPACE : GEN_NAME_SPACE);
  for (let attempt = 0; attempt < space; attempt++) {
    const name = generatedName(sysId, role, slot + attempt);
    if (!seen.has(name)) {
      seen.add(name);
      return name;
    }
  }
  return generatedName(sysId, role, slot);
}

const TRADER_NAMES = {
  freehold: ['Hauler Mink', 'Vesper-9', 'Cartwheel Ann', 'Slow Orison', 'Pale Freida', 'Kestrel Mercy', 'Tallow-3', 'Innisfree'],
  veridian: ['Cinder Halvard', 'Loom-5', 'Patient Sorrow', 'Glass Ansel', 'Tessellate', 'Wrenhollow', 'Low Meridian'],
  redmarch: ['Tithe Mule', 'Ledger-7', 'Slow Reckoning', 'Gilt Hauler', 'Ash Cart'],
  hollowreach: ['Last Light', 'Quiet Cart'],
  hush: ['Quiet Consign'],
};
const PIRATE_NAMES = {
  freehold: ['Red Marlow', 'Gallows Wren', 'Ninth Tooth', 'Sable Ilex'],
  veridian: ['Copper Vane', 'Hollow Quill', 'Bracken-12'],
  redmarch: ['Iron Tally', 'Debt Hound', 'Cinder Rook', 'Broken Oath', 'Toll Keeper', 'Ash Vane', 'Marrow Jack'],
  hollowreach: ['Hollow Bell', 'Stillwater Jack', 'Pale Harrow'],
  hush: ['Mute Bell', 'Last Whisper'],
  verge: ['Old Callow'],
};
const QSHIP_COVERS = {
  freehold: ['Mercy of Tarsus', 'Long Orchard'],
  veridian: ['Pale Consign'],
  redmarch: ['Gilt Promise', 'Quiet Tithe', 'Late Mercy'],
  hollowreach: ['Silent Orchard'],
  hush: ['Still Mercy'],
};
const PATROL_NAMES = {
  freehold: ['Watchful Apt', 'Lancer Po'],
  veridian: ['Steadfast Ivo', 'Pale Warrant', 'Crescent Anh'],
  redmarch: ['Assessor Vex'],
};
const MINER_NAMES = {
  freehold: ['Claim Wren', 'Pit Lamp'],
  veridian: ['Surveyor Kel'],
  redmarch: ['Tithe Pick'],
};
// Wave 51: filter on `bulk`, not just `legal`. The wave added 7 exotic ores
// (slagIron … wakeglass) to COMMODITIES, all legal — but an exotic reaches a
// market only by being mined and sold by a player, never by spawning in
// traffic. The four bulk staples (provisions, refinedMetals, rawOre,
// livingRock) are exactly the pre-wave-51 legal set, so Freehold grain
// haulers keep byte-identical manifests and never carry void platinum.
const LEGAL_KEYS = Object.keys(COMMODITIES).filter((k) => COMMODITIES[k].legal && COMMODITIES[k].bulk);

let nextRecordNum = 1;

function jitter(v, amount) {
  v.x += (Math.random() - 0.5) * 2 * amount;
  v.y += (Math.random() - 0.5) * 2 * amount * 0.4;
  v.z += (Math.random() - 0.5) * 2 * amount;
  return v;
}

/**
 * Push any route waypoint outside the station law-zone envelope in XZ without
 * consuming Math.random, recomputing legLens when adjusted.
 */
function ensureRouteOutsideLawZone(rec, station, minDist = 380) {
  if (!rec || !Array.isArray(rec.route) || !station) return rec;
  let moved = false;
  for (let i = 0; i < rec.route.length; i++) {
    const pt = rec.route[i];
    if (!pt) continue;
    const dx = pt.x - station.x;
    const dz = pt.z - station.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minDist * minDist) continue;
    const d = Math.sqrt(d2);
    if (d > 1e-4) {
      const s = minDist / d;
      pt.x = Math.round(station.x + dx * s);
      pt.z = Math.round(station.z + dz * s);
    } else {
      pt.x = Math.round(station.x + minDist);
    }
    moved = true;
  }
  if (moved) rec.legLens = computeLegLens(rec.route);
  return rec;
}

export const PIRATE_GATE_CLEARANCE = 450;

/**
 * Issue #487: deterministic pirate haunt anchor triplets (zero Math.random()
 * draws). Distributes cast pirates and replenished reavers across mid-lane,
 * ore-field, cross-lane flank, and outer-approach haunts rather than parking
 * every hunt quarry on top of the gate jump bore.
 */
export function pirateHauntAnchors(station, gate, rawField, variant = 0) {
  const dx = gate.x - station.x;
  const dz = gate.z - station.z;
  const len = Math.hypot(dx, dz);
  const ux = len > 1e-4 ? dx / len : 0;
  const uz = len > 1e-4 ? dz / len : -1;
  const px = -uz;
  const pz = ux;
  const along = (t, lat = 0) => {
    const v = new THREE.Vector3().lerpVectors(station, gate, t);
    v.x += px * lat;
    v.z += pz * lat;
    return v;
  };
  const v = ((variant | 0) % 4 + 4) % 4;
  if (v === 1 && rawField) {
    return [
      rawField.clone(),
      along(0.26, -520),
      along(0.76, -500),
    ];
  }
  if (v === 1) {
    return [along(0.30, 620), along(0.80, 560), along(0.32, 680)];
  }
  if (v === 2) {
    return [along(0.30, 760), along(0.80, 680), along(0.32, 740)];
  }
  if (v === 3) {
    return [along(0.80, -620), along(0.30, -680), along(0.78, -560)];
  }
  return [along(0.80, 520), along(0.30, 600), along(0.78, 460)];
}

/**
 * Issue #487: push any pirate route waypoint outside `minDist` of every
 * authored physical gate in XZ (zero Math.random() draws), recomputing legLens
 * if adjusted so hunt quarries never spawn/patrol inside the gate jump bore.
 */
export function ensureRouteClearOfGates(rec, def, station, minDist = PIRATE_GATE_CLEARANCE) {
  if (!rec || !Array.isArray(rec.route) || !def || !Array.isArray(def.gates) || def.gates.length === 0) return rec;
  let moved = false;
  for (let i = 0; i < rec.route.length; i++) {
    const pt = rec.route[i];
    if (!pt) continue;
    for (let gIdx = 0; gIdx < def.gates.length; gIdx++) {
      const gp = def.gates[gIdx]?.position;
      if (!Array.isArray(gp) || gp.length < 3) continue;
      const gx = gp[0];
      const gz = gp[2];
      const dx = pt.x - gx;
      const dz = pt.z - gz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minDist * minDist) continue;
      const d = Math.sqrt(d2);
      if (d > 1e-4) {
        const s = minDist / d;
        pt.x = Math.round(gx + dx * s);
        pt.z = Math.round(gz + dz * s);
      } else if (station) {
        const sx = station.x - gx;
        const sz = station.z - gz;
        const sd = Math.hypot(sx, sz);
        if (sd > 1e-4) {
          pt.x = Math.round(gx + (sx / sd) * minDist);
          pt.z = Math.round(gz + (sz / sd) * minDist);
        } else {
          pt.x = Math.round(gx + minDist);
        }
      } else {
        pt.x = Math.round(gx + minDist);
      }
      moved = true;
    }
  }
  if (moved) {
    ensureRouteOutsideLawZone(rec, station);
    rec.legLens = computeLegLens(rec.route);
  }
  return rec;
}

function rawFieldVec(def) {
  const c = def?.field?.center;
  if (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Number.isFinite(c[2])) {
    return new THREE.Vector3(c[0], c[1], c[2]);
  }
  return null;
}

function plainRoute(waypoints) {
  // JSON-plain [{x,y,z}...]; waypoint 0 is the "home" stop (station for
  // traders, gate for patrols/pirates — only station stops count as docked).
  return waypoints.map((w) => ({ x: Math.round(w.x), y: Math.round(w.y), z: Math.round(w.z) }));
}

function computeLegLens(plain) {
  const legLens = [];
  for (let i = 0; i < plain.length - 1; i++) {
    const a = plain[i];
    const b = plain[i + 1];
    legLens.push(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  return legLens;
}

function poolName(pool, sysId, i, role) {
  const names = pool[sysId];
  return (names && names[i]) ?? generatedName(sysId, role, i);
}

function makeRecord(ctx, { name, classKey, faction, role, route, cargo, bounty = 0, system, outboundTo = null, id = null, legT = null, personality = null, resolveSeed = null }) {
  const plain = plainRoute(route);
  return {
    // Issue #236: a mission-owned hull carries its own namespaced id so the
    // job binding survives a reload; every other record keeps the counter.
    id: typeof id === 'string' && id ? id : `rec-${nextRecordNum++}`,
    name,
    classKey,
    faction,
    cargo, // [{ commodity, units }]
    route: plain,
    legLens: computeLegLens(plain),
    leg: 0,
    // Issue #339: crowd records pass explicit deterministic values; legacy
    // callers omit them and keep the original seeded Math.random draws.
    legT: Number.isFinite(legT) ? legT : Math.random(), // scatter along first leg at boot
    dir: 1,
    dwellUntil: 0,
    role, // trader | pirate | patrol | ace | miner
    personality: Number.isFinite(personality) ? personality : Math.random() * 20 - 10, // ±10 resolve nudge §7.2
    resolveSeed: Number.isFinite(resolveSeed) ? resolveSeed : Math.random(), // npc.js derives base resolve from this
    bounty,
    system, // owning star system id (bank membership)
    anchor: systemAnchor(system), // ring-mode orbit center for npc.js
    state: 'enroute', // enroute | docked | dead | captured | inTransit
    live: false, // currently instantiated by traffic.js
    outboundTo: outboundTo ?? null, // dest system id; physical gates[n].to only
    gateLinger: false, // parked at dest gate; pickMigrant may take this hull
  };
}

function traderCargo() {
  const n = 1 + ((Math.random() * 2) | 0); // 1–2 commodity kinds
  const manifest = [];
  const usedIdx = new Set();
  const usedKeys = new Set();
  for (let i = 0; i < n; i++) {
    let r = Math.random();
    let idx = (r * LEGAL_KEYS.length) | 0;
    while (usedIdx.has(idx)) {
      r = Math.random();
      idx = (r * LEGAL_KEYS.length) | 0;
    }
    usedIdx.add(idx);
    const key = resolveFreighterCommodity(r, usedKeys);
    usedKeys.add(key);
    manifest.push({ commodity: key, units: freighterUnitsFromRoll(key, Math.random()) });
  }
  return manifest;
}

function createRecords(ctx, sysId) {
  const def = SYSTEMS[sysId];
  const station = stationPoint(def);
  const gate = gatePoint(def);
  const planet = planetPoint(def);
  const otherFaction = SYSTEMS[def.gates?.[0]?.to]?.faction ?? 'independent';
  const traderFactions = [def.faction, otherFaction, 'independent'];
  const cast = def.cast;
  const records = [];

  for (let i = 0; i < cast.traders; i++) {
    const planned = traderRouteWaypoints(def, i);
    const destWp = (planned.waypoints[1] ?? planned.waypoints[0]).clone();
    records.push(
      makeRecord(ctx, {
        name: poolName(TRADER_NAMES, sysId, i, 'Freighter'),
        classKey: 'freighter',
        faction: traderFactions[i % traderFactions.length],
        role: 'trader',
        route: [planned.waypoints[0].clone(), jitter(destWp, 60)],
        cargo: traderCargo(),
        system: sysId,
        outboundTo: planned.outboundTo,
      }),
    );
  }
  const rawField = rawFieldVec(def);
  const axes = sectorAxisPoints(def);
  for (let i = 0; i < cast.pirates; i++) {
    // Spread pirates across ALL busy sector trade axes (gates, Lamplighter hub,
    // asteroid belt, and outer sub-regions) rather than crowding one gate.
    const axisAnchor = axes.length ? axes[i % axes.length] : gate;
    const [hauntA, hauntB, hauntC] = pirateHauntAnchors(station, axisAnchor, rawField, i);
    jitter(hauntB, 90);
    const rec = makeRecord(ctx, {
      name: poolName(PIRATE_NAMES, sysId, i, 'Reaver'),
      classKey: 'cutter',
      faction: i === 0 ? 'redledger' : 'independent',
      role: 'pirate',
      route: [jitter(hauntA, 90), hauntB, jitter(hauntC, 120)],
      cargo: [],
      bounty: 450 + i * 75, // posted price — station.js hunt/bounty jobs read this (#487)
      system: sysId,
    });
    ensureRouteOutsideLawZone(rec, station);
    ensureRouteClearOfGates(rec, def, station);
    // wave 31: odd-index pirates fly as disguised Q-ships — these fields are
    // read by npc.js (spawn alias / reveal on first hostile act) and hud.js
    // (target bracket tells under the Mk II scanner). Index 0 (the redledger
    // leader — Verge's 'Old Callow') and all even indices stay classic.
    if (i % 2 === 1) {
      rec.qship = true;
      rec.coverClass = 'freighter';
      rec.coverName = poolName(QSHIP_COVERS, sysId, (i - 1) / 2, 'Hauler');
      rec.coverFaction = def.faction;
    }
    records.push(rec);
  }
  for (let i = 0; i < cast.patrols; i++) {
    const legA = axes.length ? axes[i % axes.length] : gate;
    const legB = axes.length > 1 ? axes[(i + 1) % axes.length] : planet;
    records.push(
      makeRecord(ctx, {
        name: poolName(PATROL_NAMES, sysId, i, 'Patrol'),
        classKey: 'heavy',
        faction: def.faction,
        role: 'patrol',
        route: [writeStationHold(new THREE.Vector3(), station, 'heavy', legA), jitter(legA.clone(), 120), jitter(legB.clone(), 140)],
        cargo: [],
        system: sysId,
      }),
    );
  }
  const minerN = minerCountForCast(cast);
  const minerFactions = [def.faction, 'independent'];
  for (let i = 0; i < minerN; i++) {
    const destWp = fieldPoint(def, i);
    records.push(
      makeRecord(ctx, {
        name: poolName(MINER_NAMES, sysId, i, 'Miner'),
        classKey: i % 2 === 0 ? 'light' : 'cutter',
        faction: minerFactions[i % minerFactions.length],
        role: 'miner',
        route: [
          writeStationHold(new THREE.Vector3(), station, i % 2 === 0 ? 'light' : 'cutter', destWp),
          jitter(destWp, 50),
        ],
        cargo: [],
        system: sysId,
      }),
    );
  }
  if (cast.ace) {
    // The named ace — Milestone-1 bounty target (§10.4). Freehold only.
    const aceRec = makeRecord(ctx, {
      name: 'Carver Illyx',
      classKey: 'ace',
      faction: 'redledger',
      role: 'ace',
      route: [jitter(gate.clone(), 70), jitter(planet.clone(), 100), jitter(gate.clone(), 150)],
      cargo: [{ commodity: 'restrictedComponents', units: 4 }],
      bounty: 2500,
      system: sysId,
    });
    ensureRouteOutsideLawZone(aceRec, station);
    records.push(aceRec);
  }

  // Issue #339 (system scale/population Phase 2): append the deterministic
  // ambient crowd AFTER the featured cast. These records are content-only data
  // and consume no global Math.random draws (see crowdUnit above), so the boot
  // harness's seeded stream and every legacy record stay byte-identical. Crowd
  // pirates carry bounty 0: ambient traffic is not job-bearing, so the explicit
  // PIRATE_BOUNTY_CAP 2 board and the #272 reaver replenish keep their featured
  // supply. Names are deterministic and probed past every legacy/crowd name.
  const crowd = def.crowd;
  if (crowd && typeof crowd === 'object') {
    const seen = new Set();
    for (const r of records) {
      if (typeof r.name === 'string') seen.add(r.name);
      if (typeof r.coverName === 'string') seen.add(r.coverName);
    }
    const traderCrowd = crowd.traders | 0;
    const regionPts = (Array.isArray(def.regions) ? def.regions : [])
      .filter((r) => Array.isArray(r?.center) && r.center.length >= 3)
      .map((r) => new THREE.Vector3(r.center[0], r.center[1], r.center[2]));
    const hubVec = (Array.isArray(def.hub?.position) && def.hub.position.length >= 3)
      ? new THREE.Vector3(def.hub.position[0], def.hub.position[1], def.hub.position[2])
      : null;
    for (let i = 0; i < traderCrowd; i++) {
      // Every 3rd crowd freighter runs an outer orbital ring / hub-to-outpost
      // trade route when sub-regions exist, so commerce flows across the entire
      // X4 sector instead of only radiating from one gate!
      let wp0;
      let wp1;
      let outTo = null;
      if (regionPts.length >= 2 && i % 3 === 2) {
        const ringIndex = Math.floor(i / 3);
        const startPts = hubVec ? [...regionPts, hubVec] : regionPts;
        const fromPt = startPts[ringIndex % startPts.length].clone();
        const toPt = startPts[(ringIndex + 1) % startPts.length].clone();
        wp0 = crowdJitter(fromPt, 160, sysId, 'CrowdFreighter', i, 'ringA');
        wp1 = crowdJitter(toPt, 160, sysId, 'CrowdFreighter', i, 'ringB');
      } else {
        const planned = traderRouteWaypoints(def, i + cast.traders);
        wp0 = planned.waypoints[0].clone();
        const destWp = (planned.waypoints[1] ?? planned.waypoints[0]).clone();
        wp1 = crowdJitter(destWp, 120, sysId, 'CrowdFreighter', i, 'dest');
        outTo = planned.outboundTo;
      }
      records.push(
        makeRecord(ctx, {
          // Crowd ids use their own namespace so every legacy 'rec-N' id is
          // unchanged across systems (fixtures, old saves and job bindings).
          id: `crowd-${sysId}-trader-${i}`,
          name: crowdName(sysId, 'CrowdFreighter', i, seen),
          classKey: 'freighter',
          faction: traderFactions[i % traderFactions.length],
          role: 'trader',
          route: [wp0, wp1],
          cargo: crowdCargo(sysId, i),
          system: sysId,
          outboundTo: outTo,
          legT: crowdUnit(sysId, 'CrowdFreighter', i, 'legT'),
          personality: crowdUnit(sysId, 'CrowdFreighter', i, 'personality') * 20 - 10,
          resolveSeed: crowdUnit(sysId, 'CrowdFreighter', i, 'resolve'),
        }),
      );
    }
    const pirateCrowd = crowd.pirates | 0;
    for (let i = 0; i < pirateCrowd; i++) {
      const axis = axes.length ? axes[(i + cast.pirates) % axes.length] : gate;
      const laneMid = new THREE.Vector3().lerpVectors(station, axis, 0.45 + 0.25 * (i % 2));
      crowdJitter(laneMid, 240, sysId, 'CrowdReaver', i, 'lane');
      const rec = makeRecord(ctx, {
        id: `crowd-${sysId}-pirate-${i}`,
        name: crowdName(sysId, 'CrowdReaver', i, seen),
        classKey: 'cutter',
        faction: i % 2 === 0 ? 'redledger' : 'independent',
        role: 'pirate',
        route: [
          crowdJitter(axis.clone(), 280, sysId, 'CrowdReaver', i, 'gateA'),
          laneMid,
          crowdJitter(axis.clone(), 340, sysId, 'CrowdReaver', i, 'gateB'),
        ],
        cargo: [],
        bounty: 0,
        system: sysId,
        legT: crowdUnit(sysId, 'CrowdReaver', i, 'legT'),
        personality: crowdUnit(sysId, 'CrowdReaver', i, 'personality') * 20 - 10,
        resolveSeed: crowdUnit(sysId, 'CrowdReaver', i, 'resolve'),
      });
      ensureRouteOutsideLawZone(rec, station);
      ensureRouteClearOfGates(rec, def, station);
      records.push(rec);
    }
    const patrolCrowd = crowd.patrols | 0;
    for (let i = 0; i < patrolCrowd; i++) {
      const legA = axes.length ? axes[(i + cast.patrols) % axes.length] : gate;
      const legB = axes.length > 1 ? axes[(i + cast.patrols + 1) % axes.length] : planet;
      records.push(
        makeRecord(ctx, {
          id: `crowd-${sysId}-patrol-${i}`,
          name: crowdName(sysId, 'CrowdPatrol', i, seen),
          classKey: 'heavy',
          faction: def.faction,
          role: 'patrol',
          route: [
            writeStationHold(new THREE.Vector3(), station, 'heavy', legA),
            crowdJitter(legA.clone(), 160, sysId, 'CrowdPatrol', i, 'gate'),
            crowdJitter(legB.clone(), 180, sysId, 'CrowdPatrol', i, 'planet'),
          ],
          cargo: [],
          system: sysId,
          legT: crowdUnit(sysId, 'CrowdPatrol', i, 'legT'),
          personality: crowdUnit(sysId, 'CrowdPatrol', i, 'personality') * 20 - 10,
          resolveSeed: crowdUnit(sysId, 'CrowdPatrol', i, 'resolve'),
        }),
      );
    }
    const minerCrowd = crowd.miners | 0;
    for (let i = 0; i < minerCrowd; i++) {
      const classKey = i % 2 === 0 ? 'light' : 'cutter';
      const targetBelt = fieldPoint(def, i + minerN);
      records.push(
        makeRecord(ctx, {
          id: `crowd-${sysId}-miner-${i}`,
          name: crowdName(sysId, 'CrowdMiner', i, seen),
          classKey,
          faction: minerFactions[i % minerFactions.length],
          role: 'miner',
          route: [
            writeStationHold(new THREE.Vector3(), station, classKey, targetBelt),
            crowdJitter(targetBelt.clone(), 50, sysId, 'CrowdMiner', i, 'field'),
          ],
          cargo: [],
          system: sysId,
          legT: crowdUnit(sysId, 'CrowdMiner', i, 'legT'),
          personality: crowdUnit(sysId, 'CrowdMiner', i, 'personality') * 20 - 10,
          resolveSeed: crowdUnit(sysId, 'CrowdMiner', i, 'resolve'),
        }),
      );
    }
  }
  return records;
}

/**
 * Lazily generate (once) and return a system's record bank. Exported for
 * scripts/issue-270-npc-names-test.mjs, which needs every authored bank
 * without visiting each system in a live boot.
 */
export function ensureBank(ctx, sysId) {
  const banks = ctx.world.recordBanks ?? (ctx.world.recordBanks = {});
  return banks[sysId] ?? (banks[sysId] = createRecords(ctx, sysId));
}

// ---------- Inter-system migration registry §8.2 ----------
// In-transit registry: pickMigrant registers each record it sends off, and
// arriveMigrants iterates ONLY this list — per-frame cost is O(in transit),
// never O(visited banks) (a long save visits dozens of systems; scanning
// every bank every frame scaled with that). Entries are { rec, sysId } where
// sysId keys the bank currently holding the record — migrants ride their
// SOURCE bank until the eta passes, so a player jump mid-transit never
// strands one. save.js restores recordBanks wholesale, so the registry is
// REBUILT by scanning all banks once on every 'systemLoaded' (which covers
// cross-system restores) AND whenever the recordBanks reference itself is
// swapped — a same-system restore emits no 'systemLoaded', so the world's
// update detects the swap by identity before each arriveMigrants pass.
// Restore-time O(banks) is fine; per-frame stays O(in transit) plus one
// reference compare.
const inTransitRegistry = [];

function rebuildTransitRegistry(ctx) {
  inTransitRegistry.length = 0;
  const banks = ctx.world.recordBanks;
  if (!banks) return;
  for (const sysId in banks) {
    const bank = banks[sysId];
    for (let i = 0; i < bank.length; i++) {
      const rec = bank[i];
      if (rec.role === 'trader') normalizeTraderRecord(rec, ctx);
      if (rec.role === 'miner') normalizeMinerRecord(rec);
      if (rec.role === 'patrol') healPadHome(rec);
      if (rec.state === 'inTransit') inTransitRegistry.push({ rec, sysId });
    }
  }
}

/**
 * Issue #68 / #380: is a bearer of `name` still flying BECAUSE IT FLED — in
 * this bank, mid-crossing, or in another system's bank? Dead, captured and
 * crew-gone derelict records do not count. Every surrender outcome where the
 * bearer survives and flees ('flee', 'ransom', 'jettison') stands a pending
 * successor timer down so a second living bearer of the same name is never
 * spawned while the original is still flying. Bounded scan over live records
 * and already-generated banks, run only when a lineage timer comes due.
 */
const SURVIVED_BY_FLIGHT_OUTCOMES = new Set(['flee', 'ransom', 'jettison']);
function livingFledBearerExists(ctx, name) {
  if (!ctx?.world || typeof name !== 'string') return false;
  const escapedAndAlive = (rec) => {
    if (!rec || rec.name !== name) return false;
    if (rec.state === 'dead' || rec.state === 'captured' || rec.state === 'derelict') return false;
    if (rec.survivedByFlight === true) return true;
    if (typeof rec.escapedFrom === 'string' && rec.escapedFrom.length > 0) return true;
    if (rec.escapeTransit === true) return true;
    if (readEscape(rec) !== null) return true;
    return false;
  };
  if (Array.isArray(ctx.world.records)) {
    for (let i = 0; i < ctx.world.records.length; i++) {
      if (escapedAndAlive(ctx.world.records[i])) return true;
    }
  }
  const banks = ctx.world.recordBanks;
  if (!banks || typeof banks !== 'object') return false;
  for (const sysId in banks) {
    if (!Object.hasOwn(banks, sysId)) continue;
    const bank = banks[sysId];
    if (!Array.isArray(bank)) continue;
    for (let i = 0; i < bank.length; i++) {
      if (escapedAndAlive(bank[i])) return true;
    }
  }
  return false;
}

/**
 * Named-Gun hunter injection (glossary: Named ace / Named Gun). Once, when
 * fear crosses ACES.hunter.fearThreshold, Sister Vane joins the redmarch
 * record bank with the same jittered gate↔lane ace route Carver Illyx uses.
 * Persisted via ctx.world.aceRivalry.hunterSpawned so old saves and reloads
 * never double-spawn her. She is role 'ace' — pickMigrant moves traders
 * only, so she never leaves the Redmarch. When the player is IN redmarch,
 * ctx.world.records IS that bank, so the push suffices either way.
 */
function spawnHunterAce(ctx) {
  const rivalry = (ctx.world.aceRivalry ??= { defeats: 0, lastOutcome: null, hunterSpawned: false, hunterGeneration: 0, hunterDownAt: null, illyxGeneration: 0, illyxDownAt: null, aspirantRisen: 0, aspirantDownAt: null, aspirantFlying: false });
  if (rivalry.hunterSpawned) return;
  const def = SYSTEMS[ACES.hunter.system];
  if (!def) return;
  rivalry.hunterSpawned = true;
  const gate = gatePoint(def);
  const planet = planetPoint(def);
  const station = stationPoint(def);
  const bank = ensureBank(ctx, ACES.hunter.system);
  const rec = makeRecord(ctx, {
    name: ACES.hunter.name,
    classKey: ACES.hunter.classKey,
    faction: ACES.hunter.faction,
    role: 'ace',
    route: [jitter(gate.clone(), 70), jitter(planet.clone(), 100), jitter(gate.clone(), 150)],
    cargo: ACES.hunter.cargo.map((c) => ({ commodity: c.commodity, units: c.units })),
    bounty: ACES.hunter.bounty,
    system: ACES.hunter.system,
  });
  ensureRouteOutsideLawZone(rec, station);
  bank.push(rec);
  ctx.emit('commLine', {
    text: 'The Ledger has bought a Named Gun. Sister Vane flies the Redmarch now.',
    from: 'Whisper',
  });
}

// Successor hail lines, indexed generation - 1 (generations 1 and 2; the
// third defeat breaks the line instead — see the ace-defeat handlers).
const LINEAGE_LINES = [
  'Sister Vane is dead. Sister Vane flies. The Ledger does not bury its Guns.',
  'The third Vane hails you. She knows exactly how you fly.',
];

/**
 * Named-Gun lineage (wave 7): the name is a mantle. When a defeated Vane's
 * respawnDelay has elapsed, the next generation takes up the name in the
 * redmarch bank — same jittered gate↔planet route and cargo copy as
 * spawnHunterAce, record.resolve seeded per generation (createShipState
 * prefers the record field), bounty scaled by bountyGrowth^generation.
 * Caller bumps hunterGeneration and clears hunterDownAt first; the
 * ace-defeat handlers decide whether the line continues at all.
 */
function spawnHunterSuccessor(ctx) {
  const rivalry = ctx.world.aceRivalry; // re-resolved per frame; save.js swaps wholesale
  // Issue #68: a bearer who FLED is alive somewhere — in this bank, mid-
  // crossing, or in another system's bank. A pending successor timer left
  // over from an older outcome must never put a second living bearer of the
  // same name in the galaxy. Stand the timer down instead.
  if (livingFledBearerExists(ctx, ACES.hunter.name)) {
    rivalry.hunterDownAt = null;
    return;
  }
  rivalry.hunterGeneration++;
  rivalry.hunterDownAt = null;
  const gen = rivalry.hunterGeneration;
  const def = SYSTEMS[ACES.hunter.system];
  if (!def) return;
  const gate = gatePoint(def);
  const planet = planetPoint(def);
  const station = stationPoint(def);
  const bank = ensureBank(ctx, ACES.hunter.system);
  const rec = makeRecord(ctx, {
    name: ACES.hunter.name,
    classKey: ACES.hunter.classKey,
    faction: ACES.hunter.faction,
    role: 'ace',
    route: [jitter(gate.clone(), 70), jitter(planet.clone(), 100), jitter(gate.clone(), 150)],
    cargo: ACES.hunter.cargo.map((c) => ({ commodity: c.commodity, units: c.units })),
    bounty: Math.round(ACES.hunter.bounty * Math.pow(ACES.hunter.lineage.bountyGrowth, gen)),
    system: ACES.hunter.system,
  });
  ensureRouteOutsideLawZone(rec, station);
  rec.resolve = 55 + ACES.hunter.lineage.resolvePerGeneration * gen;
  bank.push(rec);
  ctx.emit('lineagePassed', { name: ACES.hunter.name, generation: gen, line: LINEAGE_LINES[gen - 1] });
}

// Freehold lineage lines, indexed generation - 1 (only generation 1 exists;
// defeating the successor breaks the line instead — see the ace-defeat
// handlers).
const ILLYX_LINEAGE_LINES = [
  'Carver Illyx is dead. His kin flies his wing, and his grudge. The Drift does not let a Gun stay buried.',
];

/**
 * Freehold lineage (wave 8): the name is carried by kin. When a defeated
 * Illyx's respawnDelay has elapsed, the next bearer takes up the name in
 * the freehold bank — same jittered gate↔planet route and restrictedComponents
 * cargo copy as the Freehold cast ace in createRecords, record.resolve seeded
 * per generation (createShipState prefers the record field), bounty scaled
 * by bountyGrowth^generation. The successor has not rematched, so
 * rematchCount starts at 0. Caller bumps illyxGeneration and clears
 * illyxDownAt first; the ace-defeat handlers decide whether the line
 * continues at all.
 */
function spawnIllyxSuccessor(ctx) {
  const rivalry = ctx.world.aceRivalry; // re-resolved per frame; save.js swaps wholesale
  // Issue #68: same guard as the hunter line — kin do not take up a name its
  // living bearer is still flying, wherever the escape carried them.
  if (livingFledBearerExists(ctx, ACES.illyx.name)) {
    rivalry.illyxDownAt = null;
    return;
  }
  rivalry.illyxGeneration++;
  rivalry.illyxDownAt = null;
  const gen = rivalry.illyxGeneration;
  const def = SYSTEMS[ACES.illyx.system];
  if (!def) return;
  const gate = gatePoint(def);
  const planet = planetPoint(def);
  const station = stationPoint(def);
  const bank = ensureBank(ctx, ACES.illyx.system);
  const rec = makeRecord(ctx, {
    name: ACES.illyx.name,
    classKey: ACES.illyx.classKey,
    faction: ACES.illyx.faction,
    role: 'ace',
    route: [jitter(gate.clone(), 70), jitter(planet.clone(), 100), jitter(gate.clone(), 150)],
    cargo: [{ commodity: 'restrictedComponents', units: 4 }],
    bounty: Math.round(ACES.illyx.bounty * Math.pow(ACES.illyx.lineage.bountyGrowth, gen)),
    system: ACES.illyx.system,
  });
  ensureRouteOutsideLawZone(rec, station);
  rec.resolve = 55 + ACES.illyx.lineage.resolvePerGeneration * gen;
  rec.rematchCount = 0;
  bank.push(rec);
  ctx.emit('lineagePassed', { name: ACES.illyx.name, generation: gen, line: ILLYX_LINEAGE_LINES[gen - 1] });
}

/**
 * Aspirant cycle (wave 10): with no Named Guns left and fear at the top of
 * the economy, the rim grows NEW names — not mantles, not kin. The next
 * unrisen aspirant joins the CURRENT system's record bank with the same
 * jittered gate↔planet ace route the hunter/Illyx spawns use, carrying the
 * restrictedComponents load, rec.aspirant = true so the ace-defeat handlers
 * can tell a new name from a line-bearer. Caller (the update tick) gates on
 * rimWithoutGuns + fear + one-at-a-time; here we bump aspirantRisen and
 * mark the name flying first, mirroring the successor spawns. Emits
 * 'gunRisen' { name, line }.
 */
function spawnAspirant(ctx) {
  const rivalry = ctx.world.aceRivalry; // re-resolved per frame; save.js swaps wholesale
  rivalry.aspirantRisen ??= 0; // pre-wave-10 saves lack the field
  rivalry.aspirantDownAt ??= null;
  rivalry.aspirantFlying ??= false;
  const idx = rivalry.aspirantRisen;
  rivalry.aspirantRisen++;
  rivalry.aspirantDownAt = null;
  rivalry.aspirantFlying = true;
  const sysId = ctx.world.currentSystem;
  const def = SYSTEMS[sysId];
  if (!def) return;
  const gate = gatePoint(def);
  const planet = planetPoint(def);
  const station = stationPoint(def);
  const bank = ensureBank(ctx, sysId);
  const rec = makeRecord(ctx, {
    name: NAMED_GUNS.aspirants.names[idx],
    classKey: 'cutter',
    faction: 'independent',
    role: 'ace',
    route: [jitter(gate.clone(), 70), jitter(planet.clone(), 100), jitter(gate.clone(), 150)],
    cargo: [{ commodity: 'restrictedComponents', units: 4 }],
    bounty: NAMED_GUNS.aspirants.bounty,
    system: sysId,
  });
  ensureRouteOutsideLawZone(rec, station);
  rec.resolve = NAMED_GUNS.aspirants.resolve;
  rec.aspirant = true;
  bank.push(rec);
  ctx.emit('gunRisen', { name: rec.name, line: NAMED_GUNS.aspirants.lines[idx] });
}

// Escape scratch — module scope, never allocated per frame.
const _escapePos = { x: 0, y: 0, z: 0 };

/**
 * Abstract route position estimate (§8.2). Writes into `out` (Vector3) —
 * zero allocation. traffic.js uses this as the spawn point.
 */
export function recordPosition(rec, out) {
  // Issue #148: a derelict sits where its crew left it; the lane is not its
  // position any more and it never advances.
  if (rec.state === 'derelict' && writeDerelictPosition(rec, out)) return out;
  // Issue #68: an active escape OWNS this record's position — the abstract
  // lane route is stale the moment the hull broke for a gate or the station,
  // and traffic.js must re-instantiate the runner where it actually is.
  if (escapeActive(rec) && writeEscapePosition(readEscape(rec), _escapePos)) {
    return out.set(_escapePos.x, _escapePos.y, _escapePos.z);
  }
  const route = rec.route;
  if (!route || route.length === 0) return out.set(0, 0, 0);
  if (rec.state === 'docked' || route.length === 1) {
    const w = route[0];
    return out.set(w.x, w.y, w.z);
  }
  const a = route[rec.leg];
  const b = route[rec.leg + 1];
  if (!a || !b) {
    const w = a ?? route[0];
    return out.set(w.x, w.y, w.z);
  }
  return out.set(a.x + (b.x - a.x) * rec.legT, a.y + (b.y - a.y) * rec.legT, a.z + (b.z - a.z) * rec.legT);
}

/** Issue #341: plain-pose callback for distant-chatter (writes a scratch vector). */
const _chatterPos = new THREE.Vector3();
function chatterPosition(rec) {
  return recordPosition(rec, _chatterPos);
}

// ---------- Dynamic events §8.5 ----------
const EVENT_KINDS = ['pirateBlockade', 'strikeRush', 'laborStrike', 'commodityGlut', 'convoySurge', 'oreRush'];
const EVENT_GAP = [180, 360]; // 3–6 min between events
const EVENT_DURATION = [120, 240]; // 2–4 min
const BLOCKADE_KILL_INTERVAL = 45; // abstract lane casualties during blockade

/**
 * Roll the next dynamic-event gap, scaled by the CURRENT system's band
 * (designed silence — the rim schedules events farther apart). Evaluated
 * each time the gap is rolled so jumping changes cadence immediately.
 */
function rollEventGap(ctx) {
  const mult = BANDS[ctx.systems[ctx.world.currentSystem].band ?? 0].eventGapMult;
  return (EVENT_GAP[0] + Math.random() * (EVENT_GAP[1] - EVENT_GAP[0])) * mult;
}

// ---------- Issue #341: far-lane convoy variant (Phase 4 ambient life) ----------
// The existing convoySurge dynamic event gains a far-lane variant that names a
// gate destination system beyond the player's bubble. Selection is a stable
// hash of the system id — no extra Math.random draw, so the seeded boot stream
// is untouched. The persisted activeEvent object stays exactly
// {kind, startedAt, endsAt, system}; the variant/line ride only the
// session-only worldEvent payload and the HUD toast (no new saved field).
function convoyHashUnit(sysId, salt) {
  let x = (2166136261 ^ nameHash('convoy:' + (sysId ?? '') + ':' + salt)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 2246822507) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489909) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/**
 * Which convoy variant a system's event takes. The rim's convoys always come
 * in from beyond (farLane); core systems roll a stable per-system variant.
 * Exported for the focused #341 regression.
 */
export function convoyVariantFor(ctx) {
  const sysId = ctx?.world?.currentSystem ?? null;
  const band = Number(ctx?.systems?.[sysId]?.band);
  if (Number.isFinite(band) && band >= 1) return 'farLane';
  return convoyHashUnit(sysId, 'variant') < 0.5 ? 'farLane' : 'standard';
}

/**
 * Player-facing start line naming a real distant place: the current station
 * plus a gate destination system (or the system itself when it has no gate).
 * Exported for the focused #341 regression.
 */
export function convoyStartLine(ctx, variant) {
  const sysId = ctx?.world?.currentSystem ?? null;
  const def = ctx?.systems?.[sysId];
  const station = typeof def?.station?.name === 'string' && def.station.name ? def.station.name : (def?.name ?? 'the station');
  const gates = Array.isArray(def?.gates) ? def.gates : [];
  const idx = gates.length > 0 ? Math.min(gates.length - 1, Math.floor(convoyHashUnit(sysId, 'gate') * gates.length)) : -1;
  const destId = idx >= 0 ? gates[idx]?.to : null;
  const neighbor = destId && ctx?.systems?.[destId]?.name ? ctx.systems[destId].name : (def?.name ?? 'the outer lane');
  if (variant === 'farLane') {
    return 'Convoy inbound from ' + neighbor + ' — ' + station + ' approach stacked.';
  }
  return 'Convoy surge on the ' + station + ' lane — holds inbound from ' + neighbor + '.';
}

// ---------- Inter-system migration §8.2 destinations ----------
const MIGRATION_INTERVAL = 90; // ~s between departure picks
const MIGRATION_ETA = [60, 120]; // s spent inTransit
const GATE_HOLD = [30, 50]; // s parked at dest gate before reverse

// Issue #272 — hunt supply. A system's pirate cast is finite (Freehold 4,
// Veridian 3, the Verge 1), so the hunt/bounty boards ran dry after a few
// kills and a career meant a gate jump every ~10 minutes. Reavers drift in
// over time: an EXISTING bank whose living pirate count fell below its cast
// slowly tops back up. Never generates a bank (unvisited systems stay
// ungenerated), never exceeds the authored cast, and never reuses a name —
// bounty-pirate-* job ids and incident ledgers key on the NAME, so a fresh
// reaver takes a fresh generated name from the same #270 generator the cast
// uses. The pick cadence is stretched by the system's band like event gaps,
// so the deep rim replenishes slower than the core.
export const REAVER_REPLENISH = Object.freeze({
  interval: 150, // world-seconds between top-up picks in the current system
  firstDelay: 90, // first pick early in a session, like migration's first pick
  bountyBase: 550, // a drifted-in reaver's posted price before the tier roll (#487: 550 standard / 1100 veteran)
});
// Tier roll for a replenished reaver (issue #272: danger should scale with
// pay). A `veteran` posts a higher bounty and flies a harder resolve seed —
// station.js reads rec.bounty for the hunt quote and npc.js derives resolve
// from rec.resolve, so one field roll prices both surfaces.
const REAVER_TIERS = [
  { key: 'standard', weight: 0.7, bountyMult: 1, resolve: null }, // record keeps the makeRecord seed
  { key: 'veteran', weight: 0.3, bountyMult: 2, resolve: 70 }, // studied the lanes; yields late
];

// Issue #367 — war supply. The war boards draw their quarry ONLY from the two
// war-linked systems' featured patrol banks (station.js pickWarQuarry), and a
// war kill settles the record 'dead' forever, so the authored patrol casts
// (freehold 2, veridian 3) were a one-shot pool: after ~5 kills both faction
// boards went to war:0 permanently (87 wall-minutes of war:0 across 109
// snapshots in the #332 playtest). War patrols drift in over time, mirroring
// the #272 reaver replenish: an EXISTING bank whose living war-quarry patrol
// count fell below its authored cast.patrols slowly tops back up with fresh
// eligible hulls. Never generates a bank (unvisited systems stay
// ungenerated), never exceeds the authored patrol cast, never reuses a name,
// and never touches a dead record — replenish only ADDS, so a kill stays a
// kill. The pick cadence is stretched by the current system's band like the
// reaver picks, so the deep rim replenishes slower than the core. Session-
// only timer in this closure: no persisted field, no state.js change.
const WAR_REPLENISH = {
  interval: 180, // world-seconds between top-up picks (band-scaled, then jittered)
  firstDelay: 120, // first pick early in a session, like the reaver first pick
};
// Issue #367: session forwarder — station.js's replaceWarJob asks the LIVE
// world closure for one bounded replenish pick (the tick itself is nested
// beside tickReaverReplenish, sharing this module's boot state). Installed by
// initWorld; null before boot and fail-closed on any stray early request.
let activeWarReplenish = null;
export function requestWarReplenish(ctx, preferredDest) {
  return activeWarReplenish ? activeWarReplenish(ctx, preferredDest) : null;
}

// Issue #370 / #479 — recovery-card supply & cross-system saturation pacing.
// Inhabited pirate-lane systems (cast.traders > 0 && cast.pirates > 0)
// replenish unclaimed lane-wreck aftermath over time when no unexpired
// unclaimed wreck or derelict already awaits recovery in that bank's system.
// Issue #479 adds longer per-system pacing (interval 360 s) plus a rolling
// galaxy-wide saturation window (at most globalBurst = 2 replenished wrecks
// per globalBurst * globalCooldown = 480 s across all systems, persisted via
// aftermath/jobHistory IDs with zero new WORLD_FIELDS) so rotating 1-hop core
// docks cannot chain 43+ recoveries/hour indefinitely while preserving #370's
// 45 s early-session non-drought guarantee. Deterministic hash jitter
// (convoyHashUnit) consumes zero Math.random() draws.
export const RECOVERY_REPLENISH = Object.freeze({
  interval: 360, // world-seconds between per-system aftermath replenish checks (band-scaled)
  firstDelay: 45, // first check early in a session (#370 non-drought guarantee)
  globalCooldown: 240, // galaxy-wide average spacing across all systems (#479)
  globalBurst: 2, // max replenished lane wrecks per (globalBurst * globalCooldown) window
});
const REPLENISH_WRECK_RE = /^(?:recovery-)?aft-rep-(\d+)-\d+$/;
export function parseReplenishedWreckCreatedAt(id) {
  if (typeof id !== 'string') return NaN;
  const m = REPLENISH_WRECK_RE.exec(id);
  if (!m) return NaN;
  const tenths = Number(m[1]);
  return Number.isFinite(tenths) && tenths >= 0 ? tenths / 10 : NaN;
}
/**
 * Count distinct replenished lane wrecks (`aft-rep-*`) created within the
 * rolling `(now - windowSec, now]` window across session stamps, live
 * `ctx.world.aftermath`, and persisted `ctx.world.jobHistory`. Real combat
 * wrecks and derelicts are excluded (uncapped). Pure / zero Math.random().
 */
export function countRecentReplenishedWrecks(ctx, now, windowSec, sessionStamps = null) {
  if (!Number.isFinite(now) || !Number.isFinite(windowSec) || windowSec <= 0) return 0;
  const cutoff = now - windowSec;
  const seen = new Map();
  if (sessionStamps instanceof Map) {
    for (const [id, t] of sessionStamps) {
      if (!Number.isFinite(t) || t > now || t <= cutoff) {
        sessionStamps.delete(id);
      } else {
        seen.set(id, t);
      }
    }
  }
  const aftermath = ctx?.world?.aftermath;
  if (Array.isArray(aftermath)) {
    for (let i = 0; i < aftermath.length; i++) {
      const a = aftermath[i];
      if (!a || typeof a.id !== 'string' || !a.id.startsWith('aft-rep-')) continue;
      if (seen.has(a.id)) continue;
      const t = Number.isFinite(a.createdAt) ? a.createdAt : parseReplenishedWreckCreatedAt(a.id);
      if (Number.isFinite(t) && t <= now && t > cutoff) seen.set(a.id, t);
    }
  }
  const history = ctx?.world?.jobHistory;
  if (Array.isArray(history)) {
    for (let i = 0; i < history.length; i++) {
      const h = history[i];
      if (!h || h.kind !== 'recovery' || typeof h.id !== 'string' || !h.id.startsWith('recovery-aft-rep-')) continue;
      const wreckId = h.id.slice('recovery-'.length);
      if (seen.has(wreckId)) continue;
      const parsed = parseReplenishedWreckCreatedAt(wreckId);
      const completedAt = Number.isFinite(h.completedAt) ? h.completedAt : NaN;
      const t = Number.isFinite(parsed) && parsed <= now && (!Number.isFinite(completedAt) || parsed <= completedAt + 1)
        ? parsed
        : completedAt;
      if (Number.isFinite(t) && t <= now && t > cutoff) seen.set(wreckId, t);
    }
  }
  return seen.size;
}
const recoveryReplenishByCtx = new WeakMap();
export function requestRecoveryReplenish(ctx, sysId) {
  const fn = ctx ? recoveryReplenishByCtx.get(ctx) : null;
  return fn ? fn(ctx, sysId) : null;
}

const PAD_HOME_EPS = 0.5;

function holdClassFor(rec) {
  if (rec.role === 'trader') return 'freighter';
  const key = rec.classKey;
  if (rec.role === 'patrol') {
    if (key === 'light' || key === 'ace' || key === 'cutter' || key === 'heavy' || key === 'frigate' || key === 'freighter') {
      return key;
    }
    return 'heavy';
  }
  if (key === 'light' || key === 'cutter') return key;
  return 'light';
}

function holdFromPos(rec, def, station) {
  const wp1 = rec.route && rec.route[1];
  if (wp1) {
    const x = wp1.x;
    const y = wp1.y;
    const z = wp1.z;
    if (Number.isFinite(x) && Number.isFinite(z)) {
      return { x, y: Number.isFinite(y) ? y : station.y, z };
    }
  }
  const g = def.gates?.[0]?.position;
  if (g) {
    const gx = Number.isFinite(g.x) ? g.x : g[0];
    const gy = Number.isFinite(g.y) ? g.y : g[1];
    const gz = Number.isFinite(g.z) ? g.z : g[2];
    if (Number.isFinite(gx) && Number.isFinite(gz)) {
      return { x: gx, y: Number.isFinite(gy) ? gy : station.y, z: gz };
    }
  }
  return plusXOf(station);
}

/**
 * Old saves park route[0] on the station pad. Rewrite that home waypoint
 * through writeStationHold so it sits outside the D5 cylinder.
 * Missing/NaN system or station is a no-op.
 */
export function healPadHome(rec) {
  if (!rec) return rec;
  const role = rec.role;
  if (role !== 'trader' && role !== 'miner' && role !== 'patrol') return rec;
  if (typeof writeStationHold !== 'function') return rec;
  const sysId = rec.system;
  if (!sysId || !Object.hasOwn(SYSTEMS, sysId)) return rec;
  const def = SYSTEMS[sysId];
  const pos = def && def.station && def.station.position;
  if (!pos) return rec;
  const sx = Number.isFinite(pos.x) ? pos.x : pos[0];
  const sy = Number.isFinite(pos.y) ? pos.y : pos[1];
  const sz = Number.isFinite(pos.z) ? pos.z : pos[2];
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) return rec;
  const route = rec.route;
  if (!Array.isArray(route) || route.length === 0) return rec;
  const wp0 = route[0];
  if (!wp0) return rec;
  const wx = wp0.x;
  const wz = wp0.z;
  if (!Number.isFinite(wx) || !Number.isFinite(wz)) return rec;
  const minClear = Math.max(PAD_HOME_EPS, (PHY.STATION_EXTERIOR_RADIUS || PHY.STATION_CYL_RADIUS) - 20);
  if (Math.hypot(wx - sx, wz - sz) > minClear) return rec;
  const station = { x: sx, y: sy, z: sz };
  route[0] = writeStationHold({ x: 0, y: 0, z: 0 }, station, holdClassFor(rec), holdFromPos(rec, def, station));
  rec.legLens = computeLegLens(route);
  return rec;
}

/** Heal outboundTo and clamp old 3-waypoint trader routes to station↔gate. */
export function normalizeTraderRecord(rec, ctx = null) {
  if (!rec || rec.role !== 'trader') return rec;
  // Issue #236: a courier bound to an ACCEPTED shadow assignment keeps the
  // exact authored off-lane route the briefing and the API both quote. The
  // ownership test reads the live job, never a flag on the record, so the
  // moment that job ends the hull is ordinary traffic again.
  if (shadowOwnedRecord(ctx, rec)) return rec;
  rec.outboundTo ??= null;
  if (rec.system && SYSTEMS[rec.system]?.gates?.length) traderOutboundDest(rec, rec.system);
  const route = rec.route;
  if (!Array.isArray(route) || route.length === 0) return rec;
  if (route.length > 2) {
    rec.route = [route[0], route[1]];
    rec.legLens = computeLegLens(rec.route);
    if (rec.leg >= rec.route.length - 1) {
      rec.leg = rec.route.length - 2;
      rec.legT = 1;
    }
  }
  if (!Number.isFinite(rec.leg) || rec.leg < 0) rec.leg = 0;
  const maxLeg = Math.max(0, rec.route.length - 2);
  if (rec.leg > maxLeg) rec.leg = maxLeg;
  if (rec.dir !== 1 && rec.dir !== -1) rec.dir = 1;
  rec.gateLinger ??= false;
  if (!Number.isFinite(rec.legT)) rec.legT = 0;
  if (rec.legT > 1) rec.legT = 1;
  if (rec.legT < 0) rec.legT = 0;
  healPadHome(rec);
  if (!Array.isArray(rec.legLens) || rec.legLens.length !== rec.route.length - 1) {
    rec.legLens = computeLegLens(rec.route);
  }
  return rec;
}

// ---------- Courier shadowing (#236/#237): mission-owned hull lifecycle ----------

/** The exact fixed identity a shadow courier must keep to stay adoptable. */
const SHADOW_CLASS = 'freighter';

/**
 * Is `rec` the bound courier of an ACCEPTED shadow assignment right now?
 *
 * Ownership is derived from the live job's exact `recordId` — never from a
 * flag written on the record — so a dropped, paid, abandoned or expired job
 * leaves the hull as ordinary traffic on the very next read. The id-shape
 * test runs first so this costs nothing for the other records in a bank.
 */
export function shadowOwnedRecord(ctx, rec) {
  if (!ctx || !rec || typeof rec.id !== 'string') return false;
  if (!isShadowRecordId(rec.id)) return false;
  const world = ctx.world;
  if (!world) return false;
  return shadowJobForRecordId(world.jobs, rec.id) !== null;
}

/** Can this existing record be adopted as `job`'s courier instead of duplicated? */
function shadowRecordAdoptable(rec, destId) {
  return !!rec
    && rec.role === 'trader'
    && rec.classKey === SHADOW_CLASS
    && rec.system === destId
    && rec.state !== 'dead'
    && rec.state !== 'captured'
    && rec.state !== 'inTransit';
}

/** The bank a courier belongs to, or null while that system is unvisited. */
function shadowBank(ctx, destId) {
  const banks = ctx && ctx.world && ctx.world.recordBanks;
  if (!banks || typeof banks !== 'object' || Array.isArray(banks)) return null;
  if (!Object.hasOwn(banks, destId)) return null;
  const bank = banks[destId];
  return Array.isArray(bank) ? bank : null;
}

/** The bound record, or null. Never falls back on a nearest or similar ship. */
export function findShadowCourier(ctx, job) {
  if (!job || typeof job.recordId !== 'string' || typeof job.destSystem !== 'string') return null;
  const bank = shadowBank(ctx, job.destSystem);
  if (!bank) return null;
  for (let i = 0; i < bank.length; i++) {
    if (bank[i] && bank[i].id === job.recordId) return bank[i];
  }
  return null;
}

/** Has the destination bank been materialized yet? */
export function shadowBankReady(ctx, destId) {
  return shadowBank(ctx, destId) !== null;
}

/**
 * Recertify the destination at MATERIALIZATION, not just at offer time.
 *
 * The whole static certificate is re-run against the destination's actual
 * gate/hub/station/field geometry, and when the destination is the system the
 * player is standing in, against the REAL live planet bounds the renderer is
 * publishing this frame rather than the seeded build phase. A destination that
 * no longer certifies gets no courier: the caller ends the assignment.
 */
export function shadowMaterializationCertified(ctx, destId) {
  const cert = certifyShadowSystem(destId, { hullRadius: shadowHullExtent() });
  if (!cert.ok) return false;
  if (!ctx || !ctx.world || ctx.world.currentSystem !== destId) return true;
  return shadowPlanetsClear(cert.route, ctx.planetBodies);
}

/**
 * ONE creation attempt for one accepted assignment, in an already
 * materialized destination bank.
 *
 * Before inserting, the exact id is checked: a valid matching record is
 * ADOPTED, not duplicated. Returns the record on success, or null — the
 * caller (station.js) owns what a failure means for the job, so nothing here
 * writes job state, standing or credits.
 */
export function createShadowCourier(ctx, job, destId) {
  if (!ctx || !job) return null;
  if (typeof destId !== 'string' || !Object.hasOwn(SYSTEMS, destId)) return null;
  const recordId = job.recordId;
  if (typeof recordId !== 'string' || !isShadowRecordId(recordId)) return null;
  const name = typeof job.target === 'string' && job.target ? job.target : null;
  if (!name) return null;
  const bank = shadowBank(ctx, destId);
  if (!bank) return null;
  // Recertify BEFORE any insert or adoption. A route that has stopped being
  // safe must not gain a hull, and an existing matching record must not be
  // adopted onto geometry that no longer clears.
  if (!shadowMaterializationCertified(ctx, destId)) return null;
  for (let i = 0; i < bank.length; i++) {
    const rec = bank[i];
    if (!rec || rec.id !== recordId) continue;
    return shadowRecordAdoptable(rec, destId) ? rec : null;
  }
  const route = shadowRoute(SYSTEMS[destId]);
  if (!route.ok) return null;
  const rec = makeRecord(ctx, {
    id: recordId,
    name,
    classKey: SHADOW_CLASS,
    faction: SYSTEMS[destId].faction, // an ordinary local hull; no mission flag
    role: 'trader',
    route: [route.near, route.far],
    cargo: [],
    bounty: 0,
    system: destId,
    outboundTo: null,
  });
  // Deterministic start at the posted rendezvous end of its own route.
  rec.legT = 0;
  rec.leg = 0;
  rec.dir = 1;
  bank.push(rec);
  return rec;
}

/**
 * Terminal release of a shadow courier.
 *
 * Dropping ownership alone is not enough: the hull keeps the mission's custom
 * two-waypoint route forever (normalizeTraderRecord only truncates routes
 * LONGER than two), so every finished assignment would leave one more
 * permanent freighter in the destination bank. Retire the exact bound record
 * instead — one bank splice, by id.
 *
 * A hull that happens to be instantiated is not killed, wrecked or modified:
 * it simply stops being a bank record, so traffic.js retires it on its
 * ordinary range pass and the spawn pass can never re-instantiate it. No
 * unrelated record is touched. Returns true when a record was retired.
 */
export function releaseShadowCourier(ctx, job) {
  if (!job || typeof job.recordId !== 'string' || !isShadowRecordId(job.recordId)) return false;
  const banks = ctx && ctx.world && ctx.world.recordBanks;
  if (!banks || typeof banks !== 'object' || Array.isArray(banks)) return false;
  let released = false;
  for (const sysId in banks) {
    if (!Object.hasOwn(banks, sysId)) continue;
    const bank = banks[sysId];
    if (!Array.isArray(bank)) continue;
    for (let i = bank.length - 1; i >= 0; i--) {
      const rec = bank[i];
      if (!rec || rec.id !== job.recordId) continue;
      bank.splice(i, 1);
      rec.live = false;
      released = true;
    }
  }
  return released;
}

export function normalizeMinerRecord(rec) {
  if (!rec || rec.role !== 'miner') return rec;
  healPadHome(rec);
  return rec;
}

export function traderOutboundDest(rec, sysId) {
  const id = sysId ?? rec.system;
  if (!id || !Object.hasOwn(SYSTEMS, id)) return null;
  const gates = SYSTEMS[id].gates;
  if (!gates?.length) return null;
  // Local hub / sub-region freighters keep outboundTo === null so they shuttle
  // cleanly across the sector without teleporting through an unrelated gate.
  if (rec.outboundTo === null && Array.isArray(rec.route) && rec.route.length >= 2) {
    const destPt = rec.route[rec.route.length - 1];
    const nearGate = destPt && gates.some((g) => {
      const gp = g?.position;
      return Array.isArray(gp) && Math.hypot((destPt.x || 0) - gp[0], (destPt.z || 0) - gp[2]) <= 600;
    });
    if (!nearGate) return null;
  }
  if (rec.outboundTo && gates.some((g) => g.to === rec.outboundTo)) return rec.outboundTo;
  let pick = 0;
  const n = rec.id;
  if (typeof n === 'string') {
    let h = 0;
    for (let i = 0; i < n.length; i++) h = (h + n.charCodeAt(i)) | 0;
    pick = Math.abs(h) % gates.length;
  }
  rec.outboundTo = gates[pick].to;
  return rec.outboundTo;
}

export function traderAtOutboundGate(rec, ctx = null) {
  if (!rec || rec.role !== 'trader' || rec.state !== 'enroute') return false;
  // A bound courier never becomes a migration candidate: its assignment ends
  // at the system line. No other trader gets this guard.
  if (shadowOwnedRecord(ctx, rec)) return false;
  // Issue #68: a runner's frozen lane position is not a gate dwell. An
  // escaping record is never an ordinary migration candidate.
  if (escapeActive(rec)) return false;
  normalizeTraderRecord(rec);
  if (!rec.outboundTo) return false;
  const lastLeg = rec.route.length - 2;
  if (lastLeg < 0) return false;
  if (rec.leg !== lastLeg || rec.legT < 0.98) return false;
  return rec.dir > 0 || rec.gateLinger === true;
}

/**
 * Start an inter-system crossing for `rec`.
 *
 * Default policy is UNCHANGED: ordinary migration is trader-only, so ambient
 * pirate/ace migration stays impossible. `opts.escape === true` is the single
 * narrow opt-in added by issue #68 — it relaxes the ROLE gate and nothing
 * else. Every other guard (terminal state, already inTransit, a real physical
 * outbound edge to a known non-self destination, one registry membership)
 * still applies to both paths.
 */
export function beginTransit(ctx, rec, dest, bankSysId, opts) {
  if (!rec || rec.state === 'inTransit') return false;
  if (rec.state === 'dead' || rec.state === 'captured') return false;
  const escapeMode = opts != null && opts.escape === true;
  if (!escapeMode && rec.role !== 'trader') return false;
  if (!dest || !Object.hasOwn(SYSTEMS, dest)) return false;
  const sysId = bankSysId ?? rec.system ?? ctx.world?.currentSystem;
  if (!sysId || dest === sysId) return false;
  const gates = Object.hasOwn(SYSTEMS, sysId) ? SYSTEMS[sysId].gates : null;
  if (!gates?.some((g) => g.to === dest)) return false;
  const lo = MIGRATION_ETA[0];
  const hi = MIGRATION_ETA[1];
  const span = hi - lo;
  let eta = ctx.world.time + lo + Math.random() * (Number.isFinite(span) ? span : 0);
  if (!Number.isFinite(eta)) eta = (Number.isFinite(ctx.world.time) ? ctx.world.time : 0) + lo;
  rec.state = 'inTransit';
  rec.transitTo = dest;
  rec.transitEta = eta;
  rec.escapeTransit = escapeMode === true;
  inTransitRegistry.push({ rec, sysId });
  return true;
}

/**
 * Issue #68 terminal departure: a fleeing hull that physically reached its
 * chosen gate and completed the charge crosses for real, through the SAME
 * migration lifecycle a trader uses. Returns the eta in seconds on success,
 * or null when the plan is not entitled to depart (no gate committed, charge
 * incomplete, engine out, disabled, terminal record, already departed).
 *
 * Emits exactly one sanitized `npcEscaped` receipt per successful departure —
 * `plan.departed` makes a repeated world update or a restore idempotent.
 */
export function beginEscapeTransit(ctx, rec, bankSysId) {
  const plan = readEscape(rec);
  if (!plan || plan.departed === true) return null;
  if (plan.kind !== 'gate' || typeof plan.to !== 'string') return null;
  if (plan.phase !== 'charge' || !(plan.charge >= JUMP.chargeTime)) return null;
  const sysId = bankSysId ?? rec.system ?? ctx.world?.currentSystem;
  // PHYSICAL guard. A phase word and a charge number are just persisted data:
  // a corrupt or hand-edited plan must not teleport a hull off an imaginary
  // gate. Re-derive the AUTHORED edge of this system and require the record's
  // tracked position to actually be inside its zone right now.
  const gate = authoredGate(sysId, plan.to);
  const at = gate && escapeVec(gate.position);
  if (!at) return null;
  if (!writeEscapePosition(plan, _escapePos)) return null;
  if (Math.hypot(_escapePos.x - at[0], _escapePos.y - at[1], _escapePos.z - at[2]) > JUMP.zone) return null;
  // Condition guard, FAIL CLOSED. No snapshot at all means the plan never
  // captured a real ship, so it cannot claim a real crossing — and neither can
  // one whose numbers do not describe a hull that could fly through a gate.
  // Flags alone are not enough: a hand-edited `cond: { flags: {} }`, a missing
  // or non-finite hull, or an engine at zero with every flag politely false
  // all used to pass. What is required is what the game itself would produce —
  // a finite positive hull, a finite engine against a real maximum, and an
  // integrity ratio ABOVE the same DEFENSE.engineOutAt threshold state.js uses
  // to declare an engine out. Nothing here is a new rule; it is the existing
  // one, applied to persisted data instead of trusted from it.
  const cond = plan.cond;
  const flags = cond && typeof cond === 'object' ? cond.flags : null;
  if (!cond || !flags || typeof flags !== 'object') return null;
  if (flags.disabled === true || flags.engineOut === true || flags.destroyed === true) return null;
  if (!Number.isFinite(cond.hull) || cond.hull <= 0) return null;
  if (!Number.isFinite(cond.engine) || !Number.isFinite(cond.engineMax) || cond.engineMax <= 0) return null;
  if (cond.engine / cond.engineMax <= DEFENSE.engineOutAt) return null;
  if (!beginTransit(ctx, rec, plan.to, sysId, { escape: true })) return null;
  plan.departed = true;
  plan.phase = 'done';
  plan.reason = 'departed';
  // Durable PRIVATE outcome. Contract bookkeeping (station.js's local hunt)
  // needs to know this record left the contract system even when nobody was
  // watching, and it must survive the record's migration into another bank.
  // It carries no destination and publishes nothing on its own.
  rec.escapedFrom = typeof sysId === 'string' ? sysId : null;
  const eta = Math.max(0, Math.round((rec.transitEta ?? ctx.world.time) - ctx.world.time));
  // The PUBLIC receipt is scoped to what the player could actually observe:
  // the hull was live in the current system. An off-screen departure in a
  // bank the player has never flown is real, but it is not news they witnessed
  // — publishing it would hand a controller free galaxy-wide intelligence.
  if (escapeWitnessed(ctx, rec, sysId)) {
    const who = escapePublicIdentity(rec, ctx.world && ctx.world.scanner);
    ctx.emit('npcEscaped', {
      targetId: who.id,
      targetName: who.name,
      from: typeof sysId === 'string' ? sysId : null,
      to: plan.to,
      kind: 'gate',
      reason: 'gate',
      eta,
    });
  }
  return eta;
}

/**
 * Could the player actually see this? A receipt is published only for a hull
 * that was live in the system the player is flying — the same visibility the
 * HUD, the lock and the comm line already obey.
 */
function escapeWitnessed(ctx, rec, sysId) {
  if (!ctx || !ctx.world) return false;
  if (typeof sysId === 'string' && sysId !== ctx.world.currentSystem) return false;
  if (rec && rec.live === true) return true;
  const cur = ctx.targets && ctx.targets.current;
  return !!cur && cur.record === rec;
}

/**
 * The station-shelter receipt, emitted from ONE place for both runners — the
 * live hull (npc.js) and the off-screen record. Visibility-scoped exactly like
 * the departure receipt: a hull reaching a holding lane in a bank the player
 * is not flying is real, but it is not news they witnessed. Returns the public
 * identity when it published, so the caller can voice a matching line.
 */
export function emitSheltered(ctx, rec, sysId) {
  if (!escapeWitnessed(ctx, rec, sysId)) return null;
  const who = escapePublicIdentity(rec, ctx.world && ctx.world.scanner);
  ctx.emit('npcSheltered', {
    targetId: who.id,
    targetName: who.name,
    system: typeof sysId === 'string' ? sysId : null,
    kind: 'station',
    reason: 'station',
  });
  return who;
}

/** Display name for escape copy. Unknown ids fall back to the id itself. */
export function systemDisplayName(id) {
  return Object.hasOwn(SYSTEMS, id) ? (SYSTEMS[id].name ?? id) : id;
}

// ---------- Aftermath §8.7 ----------
const WRECK_TTL = 600; // ~10 min world time
const MAX_AFTERMATH = 24;
const MAX_INCIDENTS = 40;

// ---------- Update cadence ----------
const GALAXY_TICK = 1; // s between abstract route advances
// Issue #339 Phase 2 — abstract tick LOD: the player's CURRENT system keeps the
// 1 Hz cadence above; every other visited bank is ticked only on every Nth
// galaxy tick (0.2 Hz). See galaxyTick for the fidelity tradeoff.
const OTHER_BANK_TICK_EVERY = 5; // galaxy ticks between off-screen bank ticks (5 s)

/**
 * Off-screen escape progress (issue #68). Scalars and one vector per record,
 * on the existing galaxy tick — no bank instantiation, no physics, no meshes.
 * The runner uses the SAME speed contract as its live flight (30% class cruise
 * with the engine out) and stops at its destination; a disabled hull drifts
 * nowhere and cannot charge.
 */
function tickEscapeRecord(rec, sysId, ctx) {
  const plan = readEscape(rec);
  if (!plan) return;
  const cls = SHIP_CLASSES[rec.classKey];
  const cond = plan.cond;
  const flags = (cond && cond.flags) || null;
  // Existing timed repair, off screen: the SAME state.js rule (30 s clean, the
  // same 2%/s crawl, the same engineOutAt threshold), applied to the snapshot
  // over elapsed world time. Nothing else regenerates and nothing is healed.
  if (cond && flags && flags.engineOut === true && flags.disabled !== true
    && Number.isFinite(cond.engine) && Number.isFinite(cond.engineMax) && cond.engineMax > 0
    && Number.isFinite(cond.lastCombatAt) && ctx.world.time - cond.lastCombatAt >= 30
    && cond.engine / cond.engineMax < DEFENSE.engineOutAt + 0.05) {
    cond.engine = Math.min(cond.engineMax, cond.engine + cond.engineMax * 0.02 * GALAXY_TICK);
    if (cond.engine / cond.engineMax > DEFENSE.engineOutAt) flags.engineOut = false;
  }
  const engineOut = !!flags && flags.engineOut === true;
  const disabled = !!flags && flags.disabled === true;
  const cruise = cls && Number.isFinite(cls.cruise) ? cls.cruise : 90;
  const burn = cls && Number.isFinite(cls.burn) ? cls.burn : cruise * 2;
  let speed = engineOut ? cruise * 0.3 : burn;
  let dist = Infinity;
  if (disabled) {
    // A dark hull does not navigate — but it does not stop dead either. It
    // keeps the drift the live loop gave it (updateDisabled's driftVel, folded
    // into the plan at capture), so a wreck culled mid-coast stays where its
    // motion actually put it. `dist` deliberately stays Infinity: drifting can
    // never spool a gate charge or claim a station arrival.
    driftEscape(plan, GALAXY_TICK, cruise);
  } else if (escapeRouted(rec)) {
    const arrive = escapeArriveRadius(plan);
    // Hold speed inside the arrival radius so a braking hull does not teleport
    // through its own destination on a 1 s tick. A zero-length step is the
    // distance query — stepEscapeToward returns the remaining range and moves
    // nothing when it cannot take a step.
    const remaining = stepEscapeToward(plan, 0, 0);
    // Coherent with the live hull: a station hold is PARKED (npc.js updateFlee),
    // a gate bore still creeps while it spools.
    if (Number.isFinite(remaining) && remaining <= arrive) {
      speed = plan.kind === 'station' ? 0 : Math.min(speed, cruise * ESCAPE.holdSpeed);
    }
    dist = stepEscapeToward(plan, speed, GALAXY_TICK);
  } else if (plan.phase === 'evade') {
    // No committed leg: the runner said it was running from something, and it
    // really is — coarsely, along the heading it had when it left the bubble,
    // under the same speed cap, until the retry cadence below finds it a
    // route. Standing still off screen was the one thing it was not doing.
    driftEscape(plan, GALAXY_TICK, speed);
  }
  const token = tickEscape(plan, {
    dist,
    dt: GALAXY_TICK,
    now: ctx.world.time,
    canCharge: !engineOut && !disabled,
  });
  if (token === 'gate-ready') {
    beginEscapeTransit(ctx, rec, sysId);
  } else if (token === 'sheltered') {
    emitSheltered(ctx, rec, sysId);
  } else if (token === 'dwell-over') {
    finishEscape(rec, 'sheltered');
    // Ordinary work resumes from where the hull actually sits: rebuild the
    // lane route around the tracked position rather than snapping it home.
    resumeEscapeRoute(rec, sysId);
  } else if (token === 'replan') {
    offscreenReplan(rec, plan, sysId, ctx);
  }
}

/**
 * Off-screen route retry. An evading record has no live pursuer to steer away
 * from, but the world moves on: a destination that was screened when the hull
 * broke off may be perfectly clear now. Re-run the SAME choice from the
 * tracked position with no threat, so a runner never freezes in 'evade'
 * forever. It fabricates no arrival — if nothing is reachable it simply
 * refreshes the cadence and drifts on its last intent.
 */
function offscreenReplan(rec, plan, sysId, ctx) {
  plan.checkedAt = ctx.world.time;
  const id = Object.hasOwn(SYSTEMS, sysId) ? sysId : rec.system;
  if (!writeEscapePosition(plan, _escapePos)) return;
  const flags = plan.cond && plan.cond.flags;
  if (flags && flags.disabled === true) return; // a dark hull chooses nothing
  const chosenBefore = plan.chosenAt;
  const kindBefore = plan.kind;
  replanEscape(rec, {
    sysId: id,
    pos: _escapePos,
    threatPos: null,
    engineOut: !!flags && flags.engineOut === true,
    now: ctx.world.time,
  });
  // Off screen the trail is the only thing the player can still follow, so a
  // retry that finally found a route must not leave the old evade site (or an
  // abandoned gate) behind. Same shared writer the live stamp uses.
  if (plan.chosenAt !== chosenBefore || plan.kind !== kindBefore) {
    writeEscapeWakeSite(rec, plan, rec.role);
  }
}

/**
 * Rejoin ordinary traffic after a resolved station shelter. The record keeps
 * its identity, cargo, condition snapshot and peace; only the lane route is
 * rebuilt, anchored on where the escape actually left it.
 */
export function resumeEscapeRoute(rec, sysId) {
  const id = Object.hasOwn(SYSTEMS, sysId) ? sysId : rec.system;
  if (!Object.hasOwn(SYSTEMS, id)) return;
  const def = SYSTEMS[id];
  const station = stationPoint(def);
  const plan = readEscape(rec);
  const here = plan && writeEscapePosition(plan, _escapePos)
    ? new THREE.Vector3(_escapePos.x, _escapePos.y, _escapePos.z)
    : station.clone();
  const hold = stationHoldVec(station, here);
  rec.route = plainRoute([hold, here]);
  rec.legLens = computeLegLens(rec.route);
  rec.leg = 0;
  rec.legT = 1;
  rec.dir = -1;
  rec.dwellUntil = 0;
  rec.gateLinger = false;
}

/**
 * Advance one existing bank. Never starts transit (pickMigrant only) — the
 * one exception is a completed issue-#68 gate escape, which departs through
 * the same beginTransit machinery under its own explicit guards.
 * Blockade/strike hurry pirates only when `sysId` is the event's system.
 */
export function tickBank(bank, sysId, ctx) {
  if (!bank) return;
  const ev = ctx.world.activeEvent;
  const hurry = ev
    && (ev.kind === 'pirateBlockade' || ev.kind === 'strikeRush')
    && (ev.system ?? ctx.world.currentSystem) === sysId;
  for (let i = 0; i < bank.length; i++) {
    const rec = bank[i];
    if (rec.state === 'dead' || rec.state === 'captured' || rec.state === 'inTransit') continue;
    if (rec.state === 'derelict') continue; // issue #148: derelict.js owns it
    // Issue #68: an escaping record's ordinary route is not its intent any
    // more. Skip normalization, lane progress and dwell entirely; advance the
    // small scalar/vector plan instead. A LIVE runner is driven by npc.js, so
    // this path never double-moves it — both layers recognize plan ownership.
    if (escapeActive(rec)) {
      if (!rec.live) tickEscapeRecord(rec, sysId, ctx);
      continue;
    }
    // Issue #236: offline lane progress would walk a bound courier off the
    // certified corridor while nobody is watching. Live local movement stays
    // enabled — npc.js drives the instantiated hull on the same route.
    if (shadowOwnedRecord(ctx, rec)) continue;
    if (rec.role === 'trader') normalizeTraderRecord(rec, ctx);
    if (rec.role === 'miner') {
      normalizeMinerRecord(rec);
      rec.cargo ??= [];
      rec.mineAt ??= 0;
      rec.mineHold ??= false;
    }
    if (rec.role === 'patrol') healPadHome(rec);
    if (!rec.route || rec.route.length === 0) continue;
    if (rec.state === 'docked') {
      if (ctx.world.time >= rec.dwellUntil) rec.state = 'enroute';
      continue;
    }
    if (rec.role === 'miner' && minerAtField(rec) && rec.mineHold) {
      if (ctx.world.time < rec.dwellUntil) {
        tickMinerExtract(rec, ctx);
        continue;
      }
      rec.mineHold = false;
      rec.dir = -1;
      rec.dwellUntil = ctx.world.time + 8 + Math.random() * 12;
      rec.gateLinger = false;
      continue;
    }
    if (ctx.world.time < rec.dwellUntil) continue;
    let speed = SHIP_CLASSES[rec.classKey]?.cruise ?? 90;
    const legs = rec.legLens;
    const legLen = (legs && legs[rec.leg]) || 1;
    // X4 sector Travel Drive parity for off-screen NPC traffic: ships on long
    // inter-POI legs (> 4,000 u) engage Travel Drive so 100 km lanes stay lively.
    if (legLen > 4000) {
      const travelSpd = SHIP_CLASSES[rec.classKey]?.travel ?? (speed * 10);
      speed = Math.max(speed, travelSpd * 0.65);
    }
    if (hurry && rec.role === 'pirate') speed *= 1.6;
    rec.legT += (speed * GALAXY_TICK * rec.dir) / legLen;
    if (!Number.isFinite(rec.legT)) rec.legT = 0;
    if (rec.legT >= 1) {
      if (rec.leg + 1 >= rec.route.length - 1) {
        rec.legT = 1;
        // Traders park at the dest gate. pickMigrant is the only transit
        // start; unpicked lingerers reverse so the lane stays populated.
        if (rec.role === 'trader' && rec.dir > 0) {
          if (!rec.gateLinger) {
            rec.gateLinger = true;
            const span = GATE_HOLD[1] - GATE_HOLD[0];
            let hold = GATE_HOLD[0] + Math.random() * (Number.isFinite(span) ? span : 0);
            if (!Number.isFinite(hold)) hold = GATE_HOLD[0];
            const now = Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
            rec.dwellUntil = now + hold;
            continue;
          }
          rec.gateLinger = false;
          rec.dir = -1;
          rec.dwellUntil = ctx.world.time + 8 + Math.random() * 12;
          continue;
        }
        if (rec.role === 'miner' && rec.dir > 0) {
          rec.gateLinger = false;
          rec.cargo ??= [];
          rec.mineAt ??= 0;
          rec.mineHold = true;
          rec.dwellUntil = ctx.world.time + 20 + Math.random() * 16;
          continue;
        }
        rec.dir = -1;
        rec.dwellUntil = ctx.world.time + 10 + Math.random() * 20; // brief turnaround
      } else {
        rec.leg++;
        rec.legT = 0;
      }
    } else if (rec.legT <= 0) {
      if (rec.leg === 0) {
        rec.legT = 0;
        rec.dir = 1;
        // Waypoint 0 is home: traders/patrols/miners dock at the station.
        if (rec.role === 'trader' || rec.role === 'patrol' || rec.role === 'miner') {
          rec.state = 'docked';
          rec.dwellUntil = ctx.world.time + 30 + Math.random() * 60;
        } else {
          rec.dwellUntil = ctx.world.time + 10;
        }
      } else {
        rec.leg--;
        rec.legT = 1;
      }
    }
  }
}

// ---------- Milestones §8.8 ----------
// Issue #360: `cause` separates player-caused milestones from ambient world
// ones in the session ring. Every caller below is player-driven except the
// three ambient sites that pass 'ambient' explicitly.
function fireMilestone(ctx, id, line, cause = 'player') {
  if (ctx.world.milestones.includes(id)) return false;
  ctx.world.milestones.push(id);
  ctx.emit('milestone', { id, line, cause });
  return true;
}

// ---------- Origin payoff arcs (wave 7) ----------
/**
 * Ledger collector injection: the maxCalls-th unanswered come-due call sends
 * ORIGIN_ARCS.ledgerDebt.collector after the player — role 'pirate' (so
 * pickMigrant never moves him) on a jittered gate↔planet route, pushed into
 * the CURRENT system's bank. Same aliasing note as the hunter: when the
 * player is in that system, the bank IS ctx.world.records.
 */
function injectCollector(ctx) {
  const sysId = ctx.world.currentSystem;
  const def = SYSTEMS[sysId];
  if (!def) return;
  const col = ORIGIN_ARCS.ledgerDebt.collector;
  const gate = gatePoint(def);
  const planet = planetPoint(def);
  const bank = ensureBank(ctx, sysId);
  const rec = makeRecord(ctx, {
    name: col.name,
    classKey: col.classKey,
    faction: col.faction,
    role: 'pirate',
    route: [jitter(gate.clone(), 70), jitter(planet.clone(), 100), jitter(gate.clone(), 150)],
    cargo: col.cargo.map((c) => ({ commodity: c.commodity, units: c.units })),
    bounty: col.bounty,
    system: sysId,
  });
  rec.alwaysHuntsPlayer = true; // wave 32: the collector never rolls for interest — he has your vector (npc.js playerInterestChance)
  bank.push(rec);
}

/**
 * Per-frame origin-arc checks. Cheap scalar compares, zero allocation in
 * the common path; ctx.world.originArc is re-resolved every call (save.js
 * swaps world fields wholesale on restore) and stays JSON-plain —
 * lastCallAt starts at 0, never Infinity.
 */
function originArcTick(ctx) {
  const origin = ctx.world.origin;
  if (!origin) return; // old saves may lack an origin
  const arc = (ctx.world.originArc ??= {
    calls: 0,
    lastCallAt: 0,
    debtCleared: false,
    collectorSent: false,
    calls2: 0,
    lastCallAt2: 0,
    collectorSent2: false,
    reenteredDebt: false,
    debtClearedAgain: false,
    marked: false,
    beautiful: false,
    drifter: false,
    greenhand: false,
    beautiful1: false,
    beautiful2: false,
    marked1: false,
    marked2: false,
    drifter1: false,
    drifter2: false,
    greenhand1: false,
    greenhand2: false,
  });
  // Old saves predate round 2 and the mid-beats — normalize in place.
  arc.calls2 ??= 0;
  arc.lastCallAt2 ??= 0;
  arc.collectorSent2 ??= false;
  arc.reenteredDebt ??= false;
  arc.debtClearedAgain ??= false;
  arc.beautiful1 ??= false;
  arc.beautiful2 ??= false;
  arc.marked1 ??= false;
  arc.marked2 ??= false;
  arc.drifter1 ??= false;
  arc.drifter2 ??= false;
  arc.greenhand1 ??= false;
  arc.greenhand2 ??= false;

  // a. Ledger come-due: while credits < 0 the Ledger calls every
  // callInterval world-seconds (max maxCalls, each costing redledger
  // standing; the last call sends the collector). Climbing back to
  // credits >= 0 closes the arc once.
  if (origin === 'ledgerDebt' && !arc.debtCleared) {
    if (ctx.world.credits >= 0) {
      arc.debtCleared = true;
      ctx.world.reputation.redledger = (ctx.world.reputation.redledger ?? 0) + ORIGIN_ARCS.ledgerDebt.clearRepBonus;
      fireMilestone(ctx, 'debtCleared', ORIGIN_ARCS.ledgerDebt.clearLine);
    } else if (arc.calls < ORIGIN_ARCS.ledgerDebt.maxCalls && ctx.world.time - arc.lastCallAt >= ORIGIN_ARCS.ledgerDebt.callInterval) {
      arc.calls++;
      arc.lastCallAt = ctx.world.time;
      ctx.world.reputation.redledger = (ctx.world.reputation.redledger ?? 0) + ORIGIN_ARCS.ledgerDebt.repPerCall;
      ctx.emit('creditorCall', { stage: arc.calls, line: ORIGIN_ARCS.ledgerDebt.callLines[arc.calls - 1] });
      if (arc.calls === ORIGIN_ARCS.ledgerDebt.maxCalls && !arc.collectorSent) {
        arc.collectorSent = true;
        injectCollector(ctx);
      }
    }
  }

  // a2. Repeat debtor (round 2): after the arc closed once, dipping negative
  // again re-arms it — colder calls on round2's interval ('creditorCall'
  // stage 4/5), the last one sending Dresk back out; climbing clear fires
  // milestone 'debtClearedAgain'. reenteredDebt is the only gate for the
  // second clearing — the calls themselves are optional. No third round.
  if (origin === 'ledgerDebt' && arc.debtCleared && !arc.debtClearedAgain) {
    const r2 = ORIGIN_ARCS.ledgerDebt.round2;
    if (ctx.world.credits < 0) {
      arc.reenteredDebt = true;
      if (arc.calls2 < r2.maxCalls && ctx.world.time - arc.lastCallAt2 >= r2.callInterval) {
        arc.calls2++;
        arc.lastCallAt2 = ctx.world.time;
        ctx.world.reputation.redledger = (ctx.world.reputation.redledger ?? 0) + r2.repPerCall;
        ctx.emit('creditorCall', { stage: 3 + arc.calls2, line: r2.callLines[arc.calls2 - 1] });
        if (arc.calls2 === r2.maxCalls && !arc.collectorSent2) {
          arc.collectorSent2 = true;
          injectCollector(ctx);
          ctx.emit('commLine', {
            from: 'Whisper',
            text: 'Dresk kept your vector. The Ledger kept your name.',
          });
        }
      }
    } else if (arc.reenteredDebt) {
      arc.debtClearedAgain = true;
      ctx.world.reputation.redledger = (ctx.world.reputation.redledger ?? 0) + r2.clearRepBonus;
      fireMilestone(ctx, 'debtClearedAgain', r2.clearLine);
    }
  }

  // b. Mid-beats — each non-ledger origin grows two 'originBeat' steps
  // ahead of its payoff (beautiful/marked wave 8, drifter/greenhand wave
  // 9); each fires exactly once.
  if (origin === 'beautiful') {
    const growth = ctx.bio?.growth ?? 0;
    if (!arc.beautiful1 && growth >= 0.4) {
      arc.beautiful1 = true;
      ctx.emit('originBeat', { id: 'beautiful1', line: ORIGIN_ARCS.beats.beautiful[0].line });
    }
    if (!arc.beautiful2 && growth >= 0.75) {
      arc.beautiful2 = true;
      ctx.emit('originBeat', { id: 'beautiful2', line: ORIGIN_ARCS.beats.beautiful[1].line });
    }
  }
  if (origin === 'marked') {
    const veridian = ctx.world.reputation.veridian ?? 0;
    if (!arc.marked1 && ctx.world.fear >= 25 && veridian < 0) {
      arc.marked1 = true;
      ctx.emit('originBeat', { id: 'marked1', line: ORIGIN_ARCS.beats.marked[0].line });
    }
    if (!arc.marked2 && veridian >= -5) {
      arc.marked2 = true;
      ctx.emit('originBeat', { id: 'marked2', line: ORIGIN_ARCS.beats.marked[1].line });
    }
  }
  // Wave 9: drifter beats at the first EARNED clue (mystery.found hits 2 —
  // the origin grants rm_c_tally at pick) and at mystery.convergeHinted.
  if (origin === 'drifter') {
    if (!arc.drifter1 && (ctx.world.mystery?.found?.length ?? 0) >= 2) {
      arc.drifter1 = true;
      ctx.emit('originBeat', { id: 'drifter1', line: ORIGIN_ARCS.beats.drifter[0].line });
    }
    if (!arc.drifter2 && ctx.world.mystery?.convergeHinted) {
      arc.drifter2 = true;
      ctx.emit('originBeat', { id: 'drifter2', line: ORIGIN_ARCS.beats.drifter[1].line });
    }
  }
  // Wave 9: greenhand beats when the rim first learns the name (any
  // faction |rep| or fear at 10) and when a berth becomes yours (any
  // faction rep at 25). One pass, both maxima, zero allocation.
  if (origin === 'greenhand') {
    let maxAbsRep = 0;
    let maxRep = 0;
    for (const f in ctx.world.reputation) {
      const rep = ctx.world.reputation[f] ?? 0;
      if (Math.abs(rep) > maxAbsRep) maxAbsRep = Math.abs(rep);
      if (rep > maxRep) maxRep = rep;
    }
    if (!arc.greenhand1 && (maxAbsRep >= 10 || ctx.world.fear >= 10)) {
      arc.greenhand1 = true;
      ctx.emit('originBeat', { id: 'greenhand1', line: ORIGIN_ARCS.beats.greenhand[0].line });
    }
    if (!arc.greenhand2 && maxRep >= 25) {
      arc.greenhand2 = true;
      ctx.emit('originBeat', { id: 'greenhand2', line: ORIGIN_ARCS.beats.greenhand[1].line });
    }
  }

  // c. One-time payoffs — each fires exactly once when its condition first
  // holds.
  if (origin === 'marked' && !arc.marked && (ctx.world.reputation.veridian ?? 0) >= 0) {
    arc.marked = true;
    ctx.emit('originPayoff', { id: 'marked', line: ORIGIN_ARCS.payoffs.marked });
  }
  if (origin === 'beautiful' && !arc.beautiful && (ctx.bio?.growth ?? 0) >= 1) {
    arc.beautiful = true;
    ctx.emit('originPayoff', { id: 'beautiful', line: ORIGIN_ARCS.payoffs.beautiful });
  }
  if (origin === 'drifter' && !arc.drifter && ctx.world.mystery?.converged) {
    arc.drifter = true;
    ctx.emit('originPayoff', { id: 'drifter', line: ORIGIN_ARCS.payoffs.drifter });
  }
  if (origin === 'greenhand' && !arc.greenhand) {
    for (const key in ctx.world.epics ?? {}) {
      if (ctx.world.epics[key] > 0) {
        arc.greenhand = true;
        ctx.emit('originPayoff', { id: 'greenhand', line: ORIGIN_ARCS.payoffs.greenhand });
        break;
      }
    }
  }
}

/**
 * Hermit pirate beat (wave 10): the Verge's lone pirate — 'Old Callow' —
 * remembers the lane and says so, once ever, when the player first comes
 * within 350u of his RECORD position (recordPosition into module _v1 —
 * works whether or not traffic.js has instantiated him, zero allocation).
 * Witness-Rule-safe: he voices only himself. Dead records (state 'dead',
 * the defeat path) never voice it. Persisted via world.milestones
 * ('hermitPirateMet'), already a WORLD_FIELD; a colder line stands in if
 * 'rimWithoutGuns' has fired. The meet also DISARMS the wave-11 return
 * flag: a return line on the same visit as the meeting would be no
 * return at all — the next verge arrival re-arms it.
 */
function hermitPirateBeat(ctx) {
  if (ctx.world.currentSystem !== 'verge') return;
  if (ctx.world.milestones.includes('hermitPirateMet')) return;
  if (!ctx.ship.object) return;
  const bank = ensureBank(ctx, 'verge');
  const rec = bank.find((r) => r.role === 'pirate');
  if (!rec || rec.state === 'dead') return;
  if (recordPosition(rec, _v1).distanceTo(ctx.ship.object.position) > 350) return;
  ctx.world.milestones.push('hermitPirateMet');
  callowVisitArmed = false; // wave 11: returns voice on LATER visits only
  ctx.emit('commLine', {
    from: rec.name,
    text: ctx.world.milestones.includes('rimWithoutGuns')
      ? 'You broke the Guns. This lane had teeth once. I remember teeth.'
      : "Flew this lane when the Shepherd's broadcast still had takers. First hull in longer than I bothered counting.",
  });
}

/**
 * Callow return beats (wave 11): once 'hermitPirateMet' stands, the hermit
 * remembers RETURNS — one rotating line per verge visit. consumeSystemLoaded
 * arms the module flag on a 'systemLoaded' to 'verge'; the first time the
 * player drifts within 350u of his RECORD position that visit, the line
 * fires and the flag disarms (at most one line per visit — the flag never
 * persists, so jumping back in re-arms it). rec.callowReturns rotates the
 * line and rides the verge pirate record, persisted free through
 * recordBanks. Same recordPosition-into-_v1 zero-allocation discipline as
 * hermitPirateBeat; a dead Callow never speaks (Witness Rule §8.7).
 */
function callowReturnBeat(ctx) {
  if (!callowVisitArmed) return;
  if (!ctx.world.milestones.includes('hermitPirateMet')) return;
  if (ctx.flags.docked) return; // no lane hails through the station wall
  if (!ctx.ship.object) return;
  const bank = ensureBank(ctx, 'verge');
  const rec = bank.find((r) => r.role === 'pirate');
  if (!rec || rec.state === 'dead') return;
  if (recordPosition(rec, _v1).distanceTo(ctx.ship.object.position) > 350) return;
  rec.callowReturns ??= 0; // pre-wave-11 saves lack the field
  // Wave 12: once the vouch stands, his books on the player change — same
  // cursor, different page.
  const lines = rec.vouched ? CALLOW.vouchedReturnLines : CALLOW.returnLines;
  ctx.emit('commLine', {
    from: rec.name,
    text: lines[rec.callowReturns % lines.length],
  });
  rec.callowReturns++;
  callowVisitArmed = false;
}

/**
 * Callow vouch offer (wave 11): the one thing he SELLS. A hail
 * (input.hailPressed) in the verge — hermit met, not yet vouched, credits
 * covering CALLOW.vouchCost, his record within CALLOW.hailRange and a LIVE
 * ship carrying that record — opens the hail card with the 'callowVouch'
 * intent (hail.js carries the purchase; he was never bargaining, so no
 * resolve/band machinery here). No live ship, no offer: silence is his
 * price of admission.
 * Wave 12: he sells it once. The same hail gating against a VOUCHED record
 * voices a rotating CALLOW.refuseLines entry instead — a commLine, never a
 * hail card — throttled to one refusal per verge visit by the module
 * callowRefusalArmed flag (armed beside callowVisitArmed on a real verge
 * arrival, disarmed when it fires). rec.callowRefusals rotates the line and
 * rides the record's persistence free; no credits move, no milestone — he
 * was never bargaining.
 */
function callowVouchOffer(ctx) {
  if (!ctx.input.hailPressed) return;
  if (ctx.world.currentSystem !== 'verge') return;
  if (!ctx.world.milestones.includes('hermitPirateMet')) return;
  if (!ctx.ship.object) return;
  const bank = ensureBank(ctx, 'verge');
  const rec = bank.find((r) => r.role === 'pirate');
  if (!rec || rec.state === 'dead') return;
  if (recordPosition(rec, _v1).distanceTo(ctx.ship.object.position) > CALLOW.hailRange) return;
  const live = ctx.ships.find((s) => s.record === rec && !s.state?.destroyed);
  if (!live) return; // no live ship — the offer stays silent
  if (live.state?.disabled) return; // dead hulk: hail.js owns salvage, not the vouch
  if (rec.vouched) {
    // Wave 12: the column doesn't take seconds — one refusal per visit.
    if (!callowRefusalArmed) return;
    callowRefusalArmed = false;
    rec.callowRefusals ??= 0; // pre-wave-12 saves lack the field
    ctx.emit('commLine', {
      from: rec.name,
      text: CALLOW.refuseLines[rec.callowRefusals % CALLOW.refuseLines.length],
    });
    rec.callowRefusals++;
    return;
  }
  if (ctx.world.credits < CALLOW.vouchCost) return;
  ctx.emit('hailOpened', { ship: live, intents: ['callowVouch', 'keepFiring'], line: CALLOW.offerLine });
}

// ---------- Module state (never serialized) ----------
const wreckMeshes = new Map(); // aftermath.id → { group, emberMat }
// Wave 11: armed per verge arrival (consumeSystemLoaded), disarmed when Old
// Callow's return line fires — never serialized; a jump back in re-arms it.
let callowVisitArmed = false;
// Wave 12: same arm/disarm discipline for the post-vouch refusal — at most
// one 'the column doesn't take seconds' per verge visit.
let callowRefusalArmed = false;
let debrisGeoBox = null;
let debrisGeoTetra = null;
let debrisMat = null;
let emberGeo = null;
const _v1 = new THREE.Vector3();

// Issue #370: deterministic hash draw for replenished wreck meshes so
// replenishment never perturbs the global Math.random stream while player/combat
// wrecks keep their exact original Math.random draws.
function wreckMeshUnit(id, salt) {
  return convoyHashUnit(String(id ?? 'wreck'), salt);
}

function makeWreckMesh(ctx, entry) {
  const replenished = typeof entry?.id === 'string' && entry.id.startsWith('aft-rep-');
  const savedRandom = Math.random;
  let hashStep = 0;
  const wid = String(entry?.id ?? 'wreck');
  if (replenished) {
    Math.random = () => wreckMeshUnit(wid, 'rng:' + (hashStep++));
  }
  try {
    debrisGeoBox ??= new THREE.BoxGeometry(1, 1, 1);
    debrisGeoTetra ??= new THREE.TetrahedronGeometry(1, 0);
    debrisMat ??= new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.95, metalness: 0.35 });
    emberGeo ??= (() => {
      const n = 10;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 6;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 6;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 6;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      return g;
    })();

    const group = new THREE.Group();
    group.position.set(entry.position.x, entry.position.y, entry.position.z);
    const pieces = 3 + ((Math.random() * 3) | 0); // 3–5 dark hull fragments
    for (let i = 0; i < pieces; i++) {
      const m = new THREE.Mesh(Math.random() < 0.5 ? debrisGeoBox : debrisGeoTetra, debrisMat);
      m.position.set((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7);
      m.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      m.scale.setScalar(0.8 + Math.random() * 1.8);
      group.add(m);
    }
    const emberMat = new THREE.PointsMaterial({
      color: 0xff8844,
      size: 1.6,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const embers = new THREE.Points(emberGeo, emberMat);
    group.add(embers);
    ctx.scene.add(group);
    return { group, emberMat, phase: Math.random() * Math.PI * 2 };
  } finally {
    if (replenished) Math.random = savedRandom;
  }
}

function removeWreckMesh(ctx, id) {
  const wreck = wreckMeshes.get(id);
  if (!wreck) return;
  ctx.scene.remove(wreck.group);
  wreck.emberMat.dispose();
  wreckMeshes.delete(id);
}

function teardownWreckMeshes(ctx) {
  // Jump swaps the scene's space: wreck MESHES belong to the old system's
  // coordinates. The aftermath DATA survives; entries for the destination
  // system are re-meshed by the per-frame rebuild below.
  for (const wreck of wreckMeshes.values()) {
    ctx.scene.remove(wreck.group);
    wreck.emberMat.dispose();
  }
  wreckMeshes.clear();
}

function stageAftermath(ctx, incident) {
  if (incident.kind !== 'destroyed') return null; // wrecks only from kills
  const entry = {
    id: `aft-${Math.round(ctx.world.time * 10)}-${(Math.random() * 1e6) | 0}`,
    incidentId: incident.id,
    kind: 'wreck',
    position: { ...incident.position },
    system: ctx.world.currentSystem, // which system's space the wreck drifts in
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + WRECK_TTL,
  };
  ctx.world.aftermath.push(entry);
  if (ctx.world.aftermath.length > MAX_AFTERMATH) {
    const dropped = ctx.world.aftermath.shift();
    removeWreckMesh(ctx, dropped.id);
  }
  return entry;
}

function addIncident(ctx, kind, { name, faction, role, position, causer, outcome }) {
  const incident = {
    id: `inc-${Math.round(ctx.world.time * 10)}-${(Math.random() * 1e6) | 0}`,
    t: ctx.world.time,
    kind, // 'destroyed' | 'surrendered'
    name,
    faction,
    role,
    position: { x: Math.round(position.x), y: Math.round(position.y), z: Math.round(position.z) },
    causer, // 'player' | 'world'
  };
  if (outcome !== undefined) incident.outcome = outcome;
  ctx.world.incidents.push(incident);
  if (ctx.world.incidents.length > MAX_INCIDENTS) ctx.world.incidents.shift();
  return incident;
}

export function initWorld(ctx) {
  initPrices(ctx);
  // initWorld runs BEFORE initSave (main.js init order), so no restore has
  // happened yet — banks are always fresh here. Restores swap
  // ctx.world.recordBanks wholesale AFTER this; knownBanks below tracks the
  // reference so the update loop can detect the swap.
  const banks = ctx.world.recordBanks ??= {};
  if (ctx.world.records.length === 0) {
    ctx.world.records = ensureBank(ctx, ctx.world.currentSystem);
  } else {
    banks[ctx.world.currentSystem] ??= ctx.world.records;
  }
  rebuildTransitRegistry(ctx);
  let knownBanks = ctx.world.recordBanks;
  // System id of the bank currently sitting in ctx.world.records. Save
  // restores can swap records after init, so swapToSystem re-derives it
  // from the records' own `system` tag whenever possible.
  let activeSystemId = ctx.world.currentSystem;

  // Player ship name for milestone lines; ship.js may overwrite later.
  ctx.world.shipName = ctx.world.shipName ?? 'she';

  // Named-ace rivalry state (JSON-plain, persisted via WORLD_FIELDS
  // 'aceRivalry'). Old saves lack it — same ??= discipline as recordBanks.
  ctx.world.aceRivalry ??= { defeats: 0, lastOutcome: null, hunterSpawned: false, hunterGeneration: 0, hunterDownAt: null, illyxGeneration: 0, illyxDownAt: null, aspirantRisen: 0, aspirantDownAt: null, aspirantFlying: false };

  // Origin payoff arcs (wave 7): flat JSON-plain record persisted via
  // WORLD_FIELDS 'originArc'. Re-resolved per frame where used — save.js
  // restores swap world fields wholesale.
  ctx.world.originArc ??= {
    calls: 0,
    lastCallAt: 0,
    debtCleared: false,
    collectorSent: false,
    calls2: 0,
    lastCallAt2: 0,
    collectorSent2: false,
    reenteredDebt: false,
    debtClearedAgain: false,
    marked: false,
    beautiful: false,
    drifter: false,
    greenhand: false,
    beautiful1: false,
    beautiful2: false,
    marked1: false,
    marked2: false,
    drifter1: false,
    drifter2: false,
    greenhand1: false,
    greenhand2: false,
  };

  let nextEventAt = rollEventGap(ctx);
  // Issue #341: each newly loaded system's first scheduled dynamic event is a
  // convoy (variant by band) so the ambient-life outcome is observable in a
  // normal flight window. Session-only; later events stay random.
  let convoyFirstPending = true;
  let nextMigrationAt = MIGRATION_INTERVAL * (0.5 + Math.random() * 0.5); // first pick ~45–90s in
  let nextReaverAt = REAVER_REPLENISH.firstDelay; // issue #272: first hunt-supply pick
  let nextWarReplenishAt = WAR_REPLENISH.firstDelay; // issue #367: first war-supply pick
  let recoveryReplenishSeq = 0; // issue #370: session-only deterministic wreck counter
  const nextRecoveryAtBySystem = new Map(); // sysId -> next due world.time
  const recentRecoveryStamps = new Map(); // wreckId -> createdAt world.time (#479 global saturation)
  let lastBlockadeKillAt = 0;
  // Issue #341 distant-traffic comms: session-only timer/counter in this
  // closure; no ctx field, no record mutation, no persisted state.
  const distantChatter = initDistantChatter(ctx);
  let tickAccum = 0;
  // Issue #339 Phase 2 — abstract tick LOD. Session-only counters (inside this
  // closure, never on ctx.world): the CURRENT system's bank keeps tickAccum's
  // 1 Hz cadence, while every other bank advances only every
  // OTHER_BANK_TICK_EVERY galaxy ticks. otherTickCount resets on a real system
  // change (consumeSystemLoaded) so a newly-current bank is not delayed by the
  // previous system's off-screen phase. No persistent field, no save change.
  let otherTickCount = 0;
  // ship.id → world time of last player-caused hit (causer attribution).
  const playerHitAt = new Map();

  /**
   * 'systemLoaded' { to }: stash the outgoing bank under its own system id,
   * swap the destination bank into ctx.world.records (generating it on first
   * visit), and tear down wreck meshes (their coordinates are meaningless in
   * the new space; data survives and re-meshes on return).
   */
  function swapToSystem(ctx, to) {
    const banks = ctx.world.recordBanks ?? (ctx.world.recordBanks = {});
    const cur = ctx.world.records;
    const curSys = (cur.length && cur[0].system) || activeSystemId;
    if (curSys === to) {
      // Boot-restore path: save.js already placed the destination's records
      // in ctx.world.records — adopt them as the bank instead of regenerating.
      banks[to] = cur;
    } else {
      // Empty cur (every record dead, or a pathological save) is never
      // stashed over a real bank — a live bank already references it.
      if (curSys && cur.length) banks[curSys] = cur;
      ctx.world.records = banks[to] ?? (banks[to] = createRecords(ctx, to));
    }
    activeSystemId = to;
  }

  function consumeSystemLoaded(ctx) {
    for (const ev of ctx.lastEvents) {
      if (ev.type !== 'systemLoaded') continue;
      const changed = ev.to !== activeSystemId; // boot restore into the live system re-emits same-system
      swapToSystem(ctx, ev.to);
      // Issue #339 Phase 2: the outgoing system is now an off-screen bank. Reset
      // its throttle phase so the new CURRENT bank starts on the ordinary 1 Hz
      // tickAccum cadence immediately (and no off-screen bank ticks early).
      if (changed) otherTickCount = 0;
      if (changed) convoyFirstPending = true;
      teardownWreckMeshes(ctx);
      // Cross-system restores (and jumps) reach the new banks through this
      // event — re-derive the in-transit registry from the banks themselves.
      // One O(banks) scan per jump/restore, never per frame. knownBanks is
      // synced so the update loop's swap check doesn't rebuild a second
      // time for the same restore.
      rebuildTransitRegistry(ctx);
      knownBanks = ctx.world.recordBanks;
      // Wave 11: a verge arrival arms Old Callow's return beat — only on a
      // real jump in (a death-restore re-emitting the same system is no
      // return, and must not leak a line into docked/station-side ticks).
      if (ev.to === 'verge' && changed) callowVisitArmed = true;
      // Wave 12: the post-vouch refusal re-arms on the same real arrival.
      if (ev.to === 'verge' && changed) callowRefusalArmed = true;
    }
  }

  // ---------- Issue #272: hunt supply — reavers drift back in ----------

  /**
   * True when `name` is free across every EXISTING bank. bounty-pirate-* job
   * ids and the incident ledger key on the name, so a replenished reaver must
   * never take one any bank — living or dead — has already carried.
   */
  function reaverNameTaken(name) {
    for (const bank of Object.values(ctx.world.recordBanks ?? {})) {
      if (!Array.isArray(bank)) continue;
      for (const r of bank) if (r && r.name === name) return true;
    }
    return false;
  }

  /**
   * A fresh reaver record for `sysId`: generated #270 name (unique galaxy-
   * wide), cast cutter shape, the same gate-lane route the cast flies, and a
   * tier roll — `veteran` posts a higher bounty and flies a harder resolve
   * seed so higher pay plays harder (issue #272).
   */
  function makeReaverRecord(ctx, sysId) {
    const def = SYSTEMS[sysId];
    const gate = gatePoint(def);
    const station = stationPoint(def);
    const rawField = rawFieldVec(def);
    const existingBank = ctx.world?.recordBanks?.[sysId];
    let pirateCount = 0;
    if (Array.isArray(existingBank)) {
      for (let i = 0; i < existingBank.length; i++) {
        if (existingBank[i]?.role === 'pirate' && existingBank[i]?.bounty > 0) pirateCount++;
      }
    }
    const [hauntA, hauntB, hauntC] = pirateHauntAnchors(station, gate, rawField, pirateCount);
    jitter(hauntB, 90);
    const role = 'Reaver';
    let name = null;
    for (let attempt = 0; attempt < 40 && !name; attempt++) {
      const candidate = generatedName(sysId, role, (Math.random() * GEN_NAME_SPACE) | 0);
      if (!reaverNameTaken(candidate)) name = candidate;
    }
    if (!name) return null; // 40 collisions in a 600-name space: give up this pick, try next tick
    const roll = Math.random();
    let acc = 0;
    let tier = REAVER_TIERS[REAVER_TIERS.length - 1];
    for (const t of REAVER_TIERS) {
      acc += t.weight;
      if (roll < acc) { tier = t; break; }
    }
    const rec = makeRecord(ctx, {
      name,
      classKey: 'cutter',
      faction: 'independent',
      role: 'pirate',
      route: [jitter(hauntA, 90), hauntB, jitter(hauntC, 120)],
      cargo: [],
      bounty: Math.round(REAVER_REPLENISH.bountyBase * tier.bountyMult), // posted price — station.js hunt/bounty jobs read this
      system: sysId,
    });
    ensureRouteOutsideLawZone(rec, station);
    ensureRouteClearOfGates(rec, def, station);
    if (tier.resolve != null) rec.resolve = tier.resolve;
    rec.reaverTier = tier.key;
    return rec;
  }

  /**
   * Top up ONE existing bank per pick: the current system first (the player
   * sees the board refill where they fly), else the earliest existing bank.
   * A system that is AT its authored cast is skipped. Never generates a bank.
   * Emits a plain commLine only in the current system — the player watches a
   * new name drift onto the board they just emptied.
   */
  function tickReaverReplenish(ctx) {
    const banks = ctx.world.recordBanks;
    if (!banks || typeof banks !== 'object') return;
    const cur = ctx.world.currentSystem;
    const sysIds = Object.keys(banks).filter((id) => Array.isArray(banks[id]) && Object.hasOwn(SYSTEMS, id));
    if (sysIds.length === 0) return;
    const order = sysIds.includes(cur) ? [cur, ...sysIds.filter((id) => id !== cur)] : sysIds;
    for (const sysId of order) {
      const bank = banks[sysId];
      const cast = SYSTEMS[sysId].cast;
      const want = cast && Number.isFinite(cast.pirates) ? cast.pirates : 0;
      if (want <= 0) continue;
      let living = 0;
      for (const r of bank) {
        // Issue #339: only board-bearing pirates count against the authored
        // supply. Bounty-0 ambient crowd pirates are background traffic and
        // must not starve the #272 reaver replenish.
        if (r && r.role === 'pirate' && (r.bounty > 0)
          && r.state !== 'dead' && r.state !== 'captured' && r.state !== 'derelict') living++;
      }
      if (living >= want) continue;
      const rec = makeReaverRecord(ctx, sysId);
      if (!rec) continue;
      bank.push(rec);
      if (sysId === cur) {
        const sysName = ctx.systems?.[sysId]?.name ?? sysId;
        ctx.emit('commLine', { text: `A new reaver — ${rec.name} — is working the lanes of ${sysName}.` });
      }
      return; // one hull per pick: arrivals read as drift, not a wave
    }
  }

  // ---------- Issue #367: war supply — war-quarry patrols drift back in ----------

  // Same record-id shape station.js's HUNT_RECORD_ID enforces for a war
  // quarry. Duplicated as a literal because station.js imports world.js —
  // the reverse edge must not exist (world.js initializes first and is
  // load-bearing for that order).
  const WAR_RECORD_ID = /^rec-(0|[1-9][0-9]*)$/;

  /**
   * True when `name` is carried by ANY record in ANY existing bank. War job
   * bindings and strike cards key on the name, so a replenished patrol must
   * never take a name any bank — living or dead — has already carried.
   */
  function warNameTaken(name) {
    for (const bank of Object.values(ctx.world.recordBanks ?? {})) {
      if (!Array.isArray(bank)) continue;
      for (const r of bank) if (r && r.name === name) return true;
    }
    return false;
  }

  /**
   * The war board display gate station.js applies (warDisplayName): control
   * chars stripped, trimmed, NAME_MAX capped. A replenished name must survive
   * the same sanitizer the card will run it through.
   */
  function warSanitizeName(raw) {
    if (typeof raw !== 'string') return '';
    return stripControlChars(raw).trim().slice(0, NAME_MAX);
  }

  /**
   * Named-Gun name guard, mirroring station.js isNamedGunName (station.js
   * imports world.js, so the check cannot be imported from there). The
   * generated #270 name space is small enough to collide with a Named Gun
   * aspirant — 'Ash Bell' is one generator draw away — and a war card must
   * never post a Named Gun as contract quarry.
   */
  function isWarNamedGunName(name) {
    if (typeof name !== 'string' || !name) return false;
    if (name === ACES.hunter.name || name === ACES.illyx.name) return true;
    const names = NAMED_GUNS.aspirants?.names;
    if (!Array.isArray(names)) return false;
    for (let i = 0; i < names.length; i++) if (names[i] === name) return true;
    return false;
  }

  /**
   * Every authored dock whose gate reaches a DIFFERENT faction's dock — the
   * same walk station.js warDestId runs per job. These are the systems whose
   * boards post war cards; replenish serves only their banks.
   */
  function warLinkedSystemIds() {
    const ids = [];
    for (const id of Object.keys(SYSTEMS)) {
      const def = SYSTEMS[id];
      if (!def || def.station == null || typeof def.faction !== 'string'
        || !Object.hasOwn(FACTIONS, def.faction)) continue;
      if (!Array.isArray(def.gates)) continue;
      for (const gate of def.gates) {
        const to = gate?.to;
        if (typeof to !== 'string' || to === id || !Object.hasOwn(SYSTEMS, to)) continue;
        const far = SYSTEMS[to];
        if (!far || far.station == null || typeof far.faction !== 'string'
          || !Object.hasOwn(FACTIONS, far.faction) || far.faction === def.faction) continue;
        ids.push(id);
        break;
      }
    }
    return ids;
  }

  /**
   * Living war-quarry patrols already in `bank`: role patrol, the system's
   * own faction, no ace shape, not dead/captured, a real rec-N id and a
   * board-displayable name — the same quarry gate station.js's
   * isEligibleWarQuarry applies, so the cap counts only hulls a war board
   * can actually post.
   */
  function livingWarQuarries(bank, faction) {
    let n = 0;
    for (const r of bank) {
      if (!r || r.role !== 'patrol') continue;
      if (r.classKey === 'ace' || r.role === 'ace') continue;
      if (r.state === 'dead' || r.state === 'captured') continue;
      if (r.faction !== faction) continue;
      if (typeof r.id !== 'string' || !WAR_RECORD_ID.test(r.id)) continue;
      if (!warSanitizeName(r.name)) continue;
      n++;
    }
    return n;
  }

  /**
   * A fresh war-quarry patrol record for the war-linked system `sysId`: the
   * system's own faction flag (issue #125 — patrols fly their home flag),
   * the authored patrol shape (heavy, station hold → gate → planet route,
   * the same route the authored cast flies), and a generated #270 name that
   * is unique across every bank and clear of every Named Gun. The record is
   * makeRecord output: JSON-plain, a fresh rec-N id, no new fields.
   */
  function makeWarPatrolRecord(ctx, sysId) {
    const def = SYSTEMS[sysId];
    const faction = def?.faction;
    if (typeof faction !== 'string' || !Object.hasOwn(FACTIONS, faction)) return null;
    const station = stationPoint(def);
    const gate = gatePoint(def);
    const planet = planetPoint(def);
    let name = null;
    for (let attempt = 0; attempt < 40 && !name; attempt++) {
      const candidate = generatedName(sysId, 'Patrol', (Math.random() * PATROL_GEN_SPACE) | 0);
      if (warNameTaken(candidate)) continue;
      if (warSanitizeName(candidate) !== candidate) continue;
      if (isWarNamedGunName(candidate)) continue;
      name = candidate;
    }
    if (!name) return null; // 40 collisions: give up this pick, try next tick
    return makeRecord(ctx, {
      name,
      classKey: 'heavy',
      faction,
      role: 'patrol',
      route: [writeStationHold(new THREE.Vector3(), station, 'heavy', gate), jitter(gate.clone(), 50), jitter(planet.clone(), 60)],
      cargo: [],
      system: sysId,
    });
  }

  /**
   * Top up ONE war-linked bank per pick: when `preferredDest` is supplied
   * (issue #503, from station.js replaceWarJob), target ONLY that war-linked
   * system's existing bank (failing closed without spawning elsewhere if it is
   * invalid, unlinked, unvisited, has 0 patrol cast, or is already at cap).
   * When omitted (background world tick), pick whichever linked system is
   * furthest below its authored patrol cast, current system first on a tie —
   * the player watches the board refill where they fly. A system without an
   * EXISTING bank is never generated; its dock posts nothing until the
   * player first visits. One hull per pick: arrivals read as drift, not a
   * wave. Emits a plain commLine only when the pick lands in the current
   * system, like the reaver line.
   */
  function tickWarReplenish(ctx, preferredDest) {
    const banks = ctx?.world?.recordBanks;
    if (!banks || typeof banks !== 'object' || Array.isArray(banks)) return null;
    const cur = ctx.world.currentSystem;
    const linkIds = warLinkedSystemIds();
    if (linkIds.length === 0) return null;
    let pick = null;
    const hasPreferred = preferredDest !== undefined && preferredDest !== null;
    if (hasPreferred) {
      if (typeof preferredDest !== 'string' || !Object.hasOwn(SYSTEMS, preferredDest)) return null;
      if (!linkIds.includes(preferredDest)) return null;
      const bank = Object.hasOwn(banks, preferredDest) ? banks[preferredDest] : null;
      if (!Array.isArray(bank)) return null; // never generate a bank
      const cast = SYSTEMS[preferredDest]?.cast;
      const want = cast && Number.isFinite(cast.patrols) ? cast.patrols : 0;
      if (want <= 0) return null;
      const faction = SYSTEMS[preferredDest].faction;
      const living = livingWarQuarries(bank, faction);
      if (living >= want) return null;
      pick = { sysId: preferredDest, bank, room: want - living, cur: preferredDest === cur };
    } else {
      const open = [];
      for (const sysId of linkIds) {
        const bank = Object.hasOwn(banks, sysId) ? banks[sysId] : null;
        if (!Array.isArray(bank)) continue; // never generate a bank
        const cast = SYSTEMS[sysId]?.cast;
        const want = cast && Number.isFinite(cast.patrols) ? cast.patrols : 0;
        if (want <= 0) continue;
        const faction = SYSTEMS[sysId].faction;
        const living = livingWarQuarries(bank, faction);
        if (living >= want) continue;
        open.push({ sysId, bank, room: want - living, cur: sysId === cur });
      }
      if (open.length === 0) return null;
      open.sort((a, b) => (b.room - a.room) || ((b.cur ? 1 : 0) - (a.cur ? 1 : 0)));
      pick = open[0];
    }
    const rec = makeWarPatrolRecord(ctx, pick.sysId);
    if (!rec) return null;
    pick.bank.push(rec);
    if (pick.cur) {
      const sysName = ctx.systems?.[pick.sysId]?.name ?? pick.sysId;
      ctx.emit('commLine', { text: `A new patrol — ${rec.name} — is working the lanes of ${sysName}.` });
    }
    return rec;
  }

  // Issue #367 / #503: expose this closure's replenish pick to station.js's
  // replaceWarJob slot refill (module forwarder above).
  activeWarReplenish = (c, preferredDest) => tickWarReplenish(c, preferredDest);

  // ---------- Issue #370: recovery-card supply — lane wrecks ----------

  /**
   * True when `sysId` already has an unexpired wreck in ctx.world.aftermath
   * that is still available for the recovery board to offer (or is already
   * currently offered on that system's board), OR when an existing recovery
   * row in `sysId` is currently offered or accepted.
   */
  function hasUnclaimedRecoveryWreck(ctx, sysId, now) {
    const aftermath = ctx.world.aftermath;
    const jobs = Array.isArray(ctx.world.jobs) ? ctx.world.jobs : [];
    for (let j = 0; j < jobs.length; j++) {
      const row = jobs[j];
      if (!row || row.kind !== 'recovery' || row.originSystem !== sysId) continue;
      if (row.state === 'offered' || row.state === 'accepted') return true;
    }
    if (!Array.isArray(aftermath)) return false;
    for (let i = 0; i < aftermath.length; i++) {
      const a = aftermath[i];
      if (!a || a.kind !== 'wreck' || a.system !== sysId || !(a.expiresAt > now)) continue;
      const jobId = `recovery-${a.id}`;
      if (jobs.some((row) => row && row.id === jobId && row.state !== 'offered')) continue;
      return true;
    }
    return false;
  }

  /**
   * Stage one deterministic lane-wreck aftermath entry for `sysId` along its
   * station-to-gate corridor (30–75% of the way from station to gate, with a
   * bounded lateral/vertical offset). Consumes zero Math.random() draws and
   * mutates no NPC record or incident ledger, preserving every #74/#375
   * recovery contract and the boot harness's seeded RNG stream.
   */
  function stageReplenishedWreck(ctx, sysId, now) {
    const def = SYSTEMS[sysId];
    if (!def || !def.station || !Array.isArray(def.gates) || def.gates.length === 0) return null;
    recoveryReplenishSeq += 1;
    const seq = recoveryReplenishSeq;
    const salt = `${Math.round(now)}:${seq}`;
    const gateIdx = Math.min(def.gates.length - 1, Math.floor(convoyHashUnit(sysId, 'rgate:' + salt) * def.gates.length));
    const gp = def.gates[gateIdx]?.position ?? def.gates[0].position;
    const sp = def.station.position;
    const t = 0.30 + convoyHashUnit(sysId, 'rt:' + salt) * 0.45;
    const jx = (convoyHashUnit(sysId, 'rjx:' + salt) - 0.5) * 280;
    const jy = (convoyHashUnit(sysId, 'rjy:' + salt) - 0.5) * 80;
    const jz = (convoyHashUnit(sysId, 'rjz:' + salt) - 0.5) * 280;
    const position = {
      x: Math.round(sp[0] + (gp[0] - sp[0]) * t + jx),
      y: Math.round(sp[1] + (gp[1] - sp[1]) * t + jy),
      z: Math.round(sp[2] + (gp[2] - sp[2]) * t + jz),
    };
    const tag = Math.floor(convoyHashUnit(sysId, 'rid:' + salt) * 900000) + 100000;
    const entry = {
      id: `aft-rep-${Math.round(now * 10)}-${tag}`,
      kind: 'wreck',
      position,
      system: sysId,
      createdAt: now,
      expiresAt: now + WRECK_TTL,
    };
    const list = ctx.world.aftermath ?? (ctx.world.aftermath = []);
    list.push(entry);
    if (list.length > MAX_AFTERMATH) {
      const dropped = list.shift();
      if (dropped) removeWreckMesh(ctx, dropped.id);
    }
    return entry;
  }

  /**
   * Issue #370: replenish one unclaimed lane-wreck aftermath entry for `sysId`
   * when that system is an inhabited pirate-lane system, has no unclaimed
   * unexpired wreck/derelict, and its per-system replenish timer is due
   * (world.time >= RECOVERY_REPLENISH.firstDelay on first check, then spaced
   * by RECOVERY_REPLENISH.interval * bandMult * jitter). Invoked on demand by
   * station.js syncRecoveryJob so recovery cards post only when the Jobs board
   * is actually inspected/synced and never perturb unrelated flight/soak state.
   */
  function replenishRecoveryForSystem(ctx, sysId) {
    if (!ctx || !ctx.world || typeof sysId !== 'string' || !Object.hasOwn(SYSTEMS, sysId)) return null;
    const now = ctx.world.time;
    if (!Number.isFinite(now)) return null;
    const def = SYSTEMS[sysId];
    if (!def || def.station == null || !Array.isArray(def.gates) || def.gates.length === 0) return null;
    const cast = def.cast;
    const traders = cast && Number.isFinite(cast.traders) ? cast.traders : 0;
    const pirates = cast && Number.isFinite(cast.pirates) ? cast.pirates : 0;
    if (traders <= 0 || pirates <= 0) return null;
    const banks = ctx.world.recordBanks;
    const hasBank = (banks && Array.isArray(banks[sysId]))
      || (ctx.world.currentSystem === sysId && Array.isArray(ctx.world.records) && ctx.world.records.length > 0);
    if (!hasBank) return null;
    if (hasUnclaimedRecoveryWreck(ctx, sysId, now)) return null;
    const bandMult = BANDS[def.band ?? 0]?.eventGapMult || 1;
    let dueAt = nextRecoveryAtBySystem.get(sysId);
    // Backward time jump on save restore: discard stale far-future per-system dueAt.
    if (dueAt !== undefined && dueAt > now + RECOVERY_REPLENISH.interval * bandMult * 1.5) {
      nextRecoveryAtBySystem.delete(sysId);
      dueAt = undefined;
    }
    if (dueAt === undefined) {
      // First dry board inspection in this system: arm the per-system
      // replenish timer so the firstdock visit preserves the #74 no-aftermath
      // onboarding guide and a subsequent check after firstDelay posts work.
      nextRecoveryAtBySystem.set(sysId, now + RECOVERY_REPLENISH.firstDelay * bandMult);
      return null;
    }
    if (now < dueAt) return null;
    // Issue #479: galaxy-wide rolling saturation cap prevents hopping across
    // 1-hop core docks to chain infinite back-to-back replenished recoveries.
    const globalWindow = RECOVERY_REPLENISH.globalBurst * RECOVERY_REPLENISH.globalCooldown;
    if (countRecentReplenishedWrecks(ctx, now, globalWindow, recentRecoveryStamps) >= RECOVERY_REPLENISH.globalBurst) {
      return null;
    }
    const entry = stageReplenishedWreck(ctx, sysId, now);
    if (!entry) return null;
    recentRecoveryStamps.set(entry.id, now);
    const jitterMult = 0.75 + convoyHashUnit(sysId, 'recNext:' + Math.round(now) + ':' + recoveryReplenishSeq) * 0.5;
    nextRecoveryAtBySystem.set(sysId, now + RECOVERY_REPLENISH.interval * bandMult * jitterMult);
    return entry;
  }

  recoveryReplenishByCtx.set(ctx, replenishRecoveryForSystem);

  // ---------- Inter-system migration §8.2 ----------
  function pickMigrant(ctx) {
    // Prefer traders already at their outbound gate. Mid-lane vanishing
    // reads as a pop; skip the interval if nobody is gate-ready.
    // Wave 22 (lore decision): physical gates ONLY — hub routes are never
    // migration destinations. Lamplighter junctions are player/Guild
    // infrastructure; NPC traffic rides the old ring network.
    // Wave 57: any existing bank may supply the one pick; never generate.
    const banks = ctx.world.recordBanks;
    if (!banks) return;
    let chosen = null;
    let chosenSys = null;
    let count = 0;
    for (const sysId in banks) {
      if (!Object.hasOwn(banks, sysId) || !Object.hasOwn(SYSTEMS, sysId)) continue;
      const gates = SYSTEMS[sysId].gates;
      if (!gates || gates.length === 0) continue;
      const bank = banks[sysId];
      if (!bank) continue;
      for (let i = 0; i < bank.length; i++) {
        // Ace and pirates never migrate. Live ships at the gate may leave —
        // traffic.js despawns inTransit. Mid-lane live ships are not yanked.
        const rec = bank[i];
        if (!traderAtOutboundGate(rec, ctx)) continue;
        count++;
        if (Math.random() < 1 / count) { // reservoir pick, no alloc
          chosen = rec;
          chosenSys = sysId;
        }
      }
    }
    if (!chosen) return;
    const dest = traderOutboundDest(chosen, chosen.system ?? chosenSys);
    beginTransit(ctx, chosen, dest, chosenSys);
  }

  // Migrants live in their SOURCE bank until the eta passes (the player may
  // jump away meanwhile). The registry — rebuilt on every 'systemLoaded', at
  // init, and on any recordBanks reference swap (same-system restore) — is
  // the only per-frame scan: O(in transit), never O(visited banks). Timing
  // semantics are unchanged: arrival when world.time reaches the same
  // persisted transitEta, through the same arriveInSystem path.
  function arriveMigrants(ctx) {
    const now = ctx.world.time;
    for (let i = inTransitRegistry.length - 1; i >= 0; i--) {
      const entry = inTransitRegistry[i];
      const rec = entry.rec;
      if (rec.state !== 'inTransit') continue;
      if (!Number.isFinite(rec.transitEta)) rec.transitEta = now + MIGRATION_ETA[0];
      if (now < rec.transitEta) continue;
      inTransitRegistry.splice(i, 1);
      // Defensive membership check: a stale entry (banks swapped without a
      // rebuild) must never resurrect a record no bank holds.
      const bank = ctx.world.recordBanks?.[entry.sysId];
      const idx = bank ? bank.indexOf(rec) : -1;
      if (idx < 0) continue;
      bank.splice(idx, 1);
      arriveInSystem(ctx, rec, rec.transitTo);
    }
  }

  function arriveInSystem(ctx, rec, destId) {
    const def = destId && Object.hasOwn(SYSTEMS, destId) ? SYSTEMS[destId] : null;
    if (!def) {
      // Should never happen (gate.to is validated data) — fail safe home.
      rec.state = 'enroute';
      rec.transitTo = null;
      rec.transitEta = 0;
      rec.escapeTransit = false;
      if (readEscape(rec)) finishEscape(rec, 'cancelled');
      const home = ctx.world.recordBanks?.[rec.system];
      if (home && home.indexOf(rec) < 0) home.push(rec);
      return;
    }
    const destBank = ensureBank(ctx, destId);
    const fromId = rec.system;
    // Issue #68: an escapee arrives as the SAME logical record — same id,
    // name, faction, class, cargo, bounty and condition snapshot. Only its
    // lane geometry is rebuilt (source coordinates mean nothing here), and
    // the consumed source-system wake trail is dropped deliberately so it can
    // never be read against this system's space.
    const escapePlan = readEscape(rec);
    if (escapePlan) {
      finishEscape(rec, 'departed');
      escapePlan.from = destId;
      escapePlan.pos = [0, 0, 0];
      escapePlan.vel = [0, 0, 0];
      escapePlan.speed = 0;
      escapePlan.charge = 0;
      // Issue #505: stamp arrival world-time on the existing whitelisted
      // PLAN_TIMES updatedAt field so traffic.js can prioritize freshly
      // arrived escapees at MAX_LIVE without adding any persisted field.
      if (Number.isFinite(ctx.world?.time)) escapePlan.updatedAt = ctx.world.time;
      if (rec.wakeSite) delete rec.wakeSite;
    }
    rec.escapeTransit = false;
    const planned = traderArrivalWaypoints(def, fromId);
    const destWp = (planned.waypoints[1] ?? planned.waypoints[0]).clone();
    // Route rebuilt station-ward: the record sits exactly ON the arrival
    // gate waypoint (leg 0, legT 1, dir −1) heading home, so a player
    // present in the destination system sees it materialize at the gate.
    // Issue #68: an escapee arrives on the AUTHORED gate itself, unjittered —
    // the player who followed it through is looking straight at that bore, and
    // a 60 u scatter would read as the ship having gone somewhere else.
    rec.route = plainRoute([planned.waypoints[0], escapePlan ? destWp : jitter(destWp, 60)]);
    rec.legLens = computeLegLens(rec.route);
    rec.leg = 0;
    rec.legT = 1;
    rec.dir = -1;
    rec.dwellUntil = 0;
    rec.system = destId;
    rec.anchor = systemAnchor(destId);
    rec.state = 'enroute';
    rec.live = false;
    rec.transitTo = null;
    rec.transitEta = 0;
    rec.outboundTo = planned.outboundTo;
    rec.gateLinger = false;
    destBank.push(rec);
  }

  function startEvent(ctx, kind, forcedConvoyVariant = null) {
    const now = ctx.world.time;
    const dur = EVENT_DURATION[0] + Math.random() * (EVENT_DURATION[1] - EVENT_DURATION[0]);
    ctx.world.activeEvent = { kind, startedAt: now, endsAt: now + dur, system: ctx.world.currentSystem };
    applyEventPressure(ctx, kind);
    // Issue #341: the persisted activeEvent object is unchanged (no new saved
    // field); the far-lane variant and its place-referencing line ride only the
    // session-only worldEvent payload consumed by the HUD toast.
    if (kind === 'convoySurge') {
      const variant = forcedConvoyVariant ?? convoyVariantFor(ctx);
      ctx.emit('worldEvent', { kind, phase: 'start', variant, line: convoyStartLine(ctx, variant) });
    } else {
      ctx.emit('worldEvent', { kind, phase: 'start' });
    }
    if (kind === 'strikeRush') {
      fireMilestone(ctx, 'firstStrikeRush', 'Strike rush. Word spreads.', 'ambient');
    }
    if (kind === 'pirateBlockade') lastBlockadeKillAt = now;
  }

  function endEvent(ctx) {
    const ev = ctx.world.activeEvent;
    ctx.world.activeEvent = null;
    applyEventPressure(ctx, 'clear', ev?.system); // clear the system the event pressured, wherever the player is now
    if (ev) ctx.emit('worldEvent', { kind: ev.kind, phase: 'end' });
    const now = ctx.world.time;
    nextEventAt = now + rollEventGap(ctx);
  }

  // Abstract blockade casualty: the lane kills a trader the player never met.
  function blockadeCasualty(ctx) {
    let chosen = null;
    let count = 0;
    for (const rec of ctx.world.records) {
      // A restore clears live flags before traffic can rematerialize hulls.
      // The bound courier must not become an abstract offscreen casualty in
      // that gap. Live combat and genuine terminal record states still apply.
      if (rec.role === 'trader' && rec.state === 'enroute' && !rec.live && !shadowOwnedRecord(ctx, rec)) {
        count++;
        if (Math.random() < 1 / count) chosen = rec; // reservoir pick, no alloc
      }
    }
    if (!chosen) return;
    chosen.state = 'dead';
    recordPosition(chosen, _v1);
    const incident = addIncident(ctx, 'destroyed', {
      name: chosen.name,
      faction: chosen.faction,
      role: chosen.role,
      position: _v1,
      causer: 'world',
    });
    const entry = stageAftermath(ctx, incident);
    if (entry) fireMilestone(ctx, 'theWorldDidThat', 'The world did that. You just found it.', 'ambient');
  }

  function consumeIncidents(ctx) {
    for (const ev of ctx.lastEvents) {
      if (ev.type === 'npcHit' && ev.ship) {
        playerHitAt.set(ev.ship.id, ctx.world.time);
      } else if (ev.type === 'npcDestroyed' && ev.ship) {
        const ship = ev.ship;
        const rec = ship.record;
        if (rec) rec.state = 'dead';
        const lastHit = playerHitAt.get(ship.id);
        const causer = lastHit !== undefined && ctx.world.time - lastHit < 8 ? 'player' : 'world';
        const pos = ship.object ? ship.object.position : rec ? recordPosition(rec, _v1) : null;
        if (!pos) continue;
        const incident = addIncident(ctx, 'destroyed', {
          name: rec?.name ?? ship.state?.name ?? 'unknown hull',
          faction: rec?.faction ?? ship.state?.faction ?? 'independent',
          role: rec?.role ?? ship.role ?? 'trader',
          position: pos,
          causer,
        });
        const entry = stageAftermath(ctx, incident);
        if (rec?.role === 'ace') {
          const rivalry = (ctx.world.aceRivalry ??= { defeats: 0, lastOutcome: null, hunterSpawned: false, hunterGeneration: 0, hunterDownAt: null, illyxGeneration: 0, illyxDownAt: null, aspirantRisen: 0, aspirantDownAt: null, aspirantFlying: false });
          rivalry.aspirantRisen ??= 0; // pre-wave-10 saves lack the field
          rivalry.aspirantDownAt ??= null;
          rivalry.aspirantFlying ??= false;
          rivalry.defeats++;
          rivalry.lastOutcome = 'destroyed';
          fireMilestone(ctx, 'firstAceDefeated', `${ctx.world.shipName ?? 'your ship'} — your name in the dark now.`);
          // Aspirant cycle (wave 10): the defeated ace is a new name, not a
          // line-bearer — mark it downed; the tick rises the next name after
          // aspirants.respawnDelay. First fall ever fires 'aspirantBroken'
          // (fireMilestone guards duplicates). Generic ace bookkeeping above
          // still counts these defeats.
          if (rec.aspirant) {
            rivalry.aspirantFlying = false;
            rivalry.aspirantDownAt = ctx.world.time;
            fireMilestone(ctx, 'aspirantBroken', 'A new name goes out. The lanes have more where that came from.');
            // Wave 11: when the THIRD name falls the rim answers once — a
            // final word and one shift in her song, not an ending (§25).
            // fireMilestone guards the once-ever; the shift rides its
            // first-fire return so it, too, sounds exactly once.
            if (rivalry.aspirantRisen >= NAMED_GUNS.aspirants.names.length && fireMilestone(ctx, 'rimAnswered', 'The lanes are done sending names. The quiet after is yours to fly.')) {
              ctx.emit('songShift', { reason: 'aftermath' });
            }
          }
          // Named-Gun lineage (wave 7): the defeated ace is the hunter →
          // schedule the next generation, or break the line at the last.
          if (rec.name === ACES.hunter.name && rec.role === 'ace' && rec.faction === ACES.hunter.faction) {
            rivalry.hunterGeneration ??= 0; // pre-wave-7 saves lack the field
            if (rivalry.hunterGeneration >= ACES.hunter.lineage.maxGenerations - 1) {
              fireMilestone(ctx, 'namedGunBroken', 'There will be no fourth Vane. Even the Ledger calls it enough.');
            } else {
              rivalry.hunterDownAt = ctx.world.time;
            }
          }
          // Freehold lineage (wave 8): Illyx's name is carried by kin. One
          // successor only — defeating him breaks the line for good.
          if (rec.name === ACES.illyx.name && rec.role === 'ace' && rec.faction === ACES.illyx.faction) {
            rivalry.illyxGeneration ??= 0; // pre-wave-8 saves lack the field
            if (rivalry.illyxGeneration >= ACES.illyx.lineage.maxGenerations - 1) {
              fireMilestone(ctx, 'illyxLineBroken', 'There will be no third Illyx. Freehold Landing leaves his berth lit.');
            } else {
              rivalry.illyxDownAt = ctx.world.time;
            }
          }
        }
        if (entry && causer !== 'player') {
          fireMilestone(ctx, 'theWorldDidThat', 'The world did that. You just found it.', 'ambient');
        }
      } else if (ev.type === 'npcSurrendered' && ev.ship) {
        const ship = ev.ship;
        const rec = ship.record;
        const outcome = ev.outcome ?? 'ransom';
        if (rec && (outcome === 'captured' || outcome === 'capture')) rec.state = 'captured';
        const pos = ship.object ? ship.object.position : rec ? recordPosition(rec, _v1) : null;
        // Issue #99: the receipt names its own causer, decided where the break
        // happened. This branch used to hard-code 'player', which wrote a
        // player attribution into the ledger for a hull two pirates broke
        // between themselves. Read it, and fail closed to 'world' for anything
        // that is not the explicit player word — an older or hand-made event
        // with no attribution is exactly the case that must not pay.
        const causer = ev.causer === 'player' ? 'player' : 'world';
        if (pos) {
          // The incident itself is neutral bookkeeping and is still recorded
          // for both: the lane remembers that a hull yielded here regardless
          // of who broke it. Only the credit below is withheld.
          addIncident(ctx, 'surrendered', {
            name: rec?.name ?? ship.state?.name ?? 'unknown hull',
            faction: rec?.faction ?? ship.state?.faction ?? 'independent',
            role: rec?.role ?? ship.role ?? 'trader',
            position: pos,
            causer,
            outcome,
          });
        }
        // Milestones are the player's story. A capitulation the player did not
        // cause cannot fire "first capitulation" or spend the tribute line.
        if (causer === 'player') {
          fireMilestone(ctx, 'firstCapitulation', 'They yield. First capitulation.');
          if (outcome === 'tribute') fireMilestone(ctx, 'firstTribute', 'Tribute paid. The lane remembers.');
        }
        // The rematch ladder, the lineages and the aspirant cycle all answer
        // the question "has the player put this name down?". An ace broken by
        // someone else answers it 'no', so the whole block is player-only.
        if (causer === 'player' && rec?.role === 'ace') {
          const rivalry = (ctx.world.aceRivalry ??= { defeats: 0, lastOutcome: null, hunterSpawned: false, hunterGeneration: 0, hunterDownAt: null, illyxGeneration: 0, illyxDownAt: null, aspirantRisen: 0, aspirantDownAt: null, aspirantFlying: false });
          rivalry.aspirantRisen ??= 0; // pre-wave-10 saves lack the field
          rivalry.aspirantDownAt ??= null;
          rivalry.aspirantFlying ??= false;
          rivalry.defeats++;
          rivalry.lastOutcome = outcome; // 'flee' | 'jettison' | 'ransom' | ...
          fireMilestone(ctx, 'firstAceDefeated', `${ctx.world.shipName ?? 'your ship'} — your name in the dark now.`);
          // Issue #68 / #380: a bearer that BROKE OFF or surrendered non-lethally
          // via ransom/jettison and is still flying (enterEscapeFlee) is a
          // witnessed defeat — counted above, rematch ladder untouched — but
          // it is not a death. Flight must not schedule a successor, break a
          // line, or tell an ending story about a hull the player can still
          // chase through a gate. Terminal surrenders (captured, crewPods/derelict)
          // still schedule the successor or break the line.
          const survivedByFlight = SURVIVED_BY_FLIGHT_OUTCOMES.has(outcome)
            && rec.state !== 'dead' && rec.state !== 'captured' && rec.state !== 'derelict';
          // Durable and JSON-plain: the pending-timer guard below (and after a
          // reload) has to know this bearer is alive because it RAN, not
          // because some other yield left it breathing.
          if (survivedByFlight) rec.survivedByFlight = true;
          if (!survivedByFlight) {
            // Aspirant cycle (wave 10): the defeated ace is a new name, not a
            // line-bearer — mark it downed; the tick rises the next name after
            // aspirants.respawnDelay. First fall ever fires 'aspirantBroken'
            // (fireMilestone guards duplicates). Generic ace bookkeeping above
            // still counts these defeats.
            if (rec.aspirant) {
              rivalry.aspirantFlying = false;
              rivalry.aspirantDownAt = ctx.world.time;
              fireMilestone(ctx, 'aspirantBroken', 'A new name goes out. The lanes have more where that came from.');
              // Wave 11: when the THIRD name falls the rim answers once — a
              // final word and one shift in her song, not an ending (§25).
              // fireMilestone guards the once-ever; the shift rides its
              // first-fire return so it, too, sounds exactly once.
              if (rivalry.aspirantRisen >= NAMED_GUNS.aspirants.names.length && fireMilestone(ctx, 'rimAnswered', 'The lanes are done sending names. The quiet after is yours to fly.')) {
                ctx.emit('songShift', { reason: 'aftermath' });
              }
            }
            // Named-Gun lineage (wave 7): the defeated ace is the hunter →
            // schedule the next generation, or break the line at the last.
            if (rec.name === ACES.hunter.name && rec.role === 'ace' && rec.faction === ACES.hunter.faction) {
              rivalry.hunterGeneration ??= 0; // pre-wave-7 saves lack the field
              if (rivalry.hunterGeneration >= ACES.hunter.lineage.maxGenerations - 1) {
                fireMilestone(ctx, 'namedGunBroken', 'There will be no fourth Vane. Even the Ledger calls it enough.');
              } else {
                rivalry.hunterDownAt = ctx.world.time;
              }
            }
            // Freehold lineage (wave 8): Illyx's name is carried by kin. One
            // successor only — defeating him breaks the line for good.
            if (rec.name === ACES.illyx.name && rec.role === 'ace' && rec.faction === ACES.illyx.faction) {
              rivalry.illyxGeneration ??= 0; // pre-wave-8 saves lack the field
              if (rivalry.illyxGeneration >= ACES.illyx.lineage.maxGenerations - 1) {
                fireMilestone(ctx, 'illyxLineBroken', 'There will be no third Illyx. Freehold Landing leaves his berth lit.');
              } else {
                rivalry.illyxDownAt = ctx.world.time;
              }
            }
          }
        }
      }
    }
    // Trim stale causer attributions (cheap pass, tiny map).
    if (playerHitAt.size > 64) {
      for (const [id, t] of playerHitAt) {
        if (ctx.world.time - t > 30) playerHitAt.delete(id);
      }
    }
  }

  function galaxyTick(ctx) {
    // dest banks: tickBank runs gateLinger; this loop never beginTransit
    const banks = ctx.world.recordBanks;
    if (!banks) return;
    // Issue #339 Phase 2 — abstract tick LOD. The bank sitting in
    // ctx.world.records (the player's current system) keeps the original 1 Hz
    // galaxy cadence; every other visited bank advances only every
    // OTHER_BANK_TICK_EVERY galaxy ticks (0.2 Hz). tickBank's per-tick progress
    // semantics stay GALAXY_TICK=1 with no dt compensation: an off-screen bank
    // therefore advances at 1/5 real-time rate. That is the documented fidelity
    // tradeoff — off-screen traffic is background texture (docked dwells, gate
    // linger and lane progress resolve up to 5 s later) while the system the
    // player is actually in is never throttled. Every visited bank still
    // advances; nothing is frozen forever, and migration/arrivals ride the
    // separate per-frame registry below, untouched.
    const currentBank = banks[activeSystemId] ?? ctx.world.records;
    if (currentBank) tickBank(currentBank, activeSystemId, ctx);
    otherTickCount += 1;
    if (otherTickCount < OTHER_BANK_TICK_EVERY) return;
    otherTickCount = 0;
    for (const sysId in banks) {
      if (!Object.hasOwn(banks, sysId)) continue;
      if (sysId === activeSystemId) continue;
      tickBank(banks[sysId], sysId, ctx);
    }
  }

  return {
    update(dt) {
      const now = ctx.world.time;

      // Jump handoff first: swap record banks + tear down foreign wreck
      // meshes before anything else reads ctx.world.records this frame.
      consumeSystemLoaded(ctx);

      // Legacy wave-1 saves restored records without a system tag — adopt
      // them into the active system's bank so traffic's system filter and
      // the bank stash keep working.
      for (const rec of ctx.world.records) {
        if (!rec.system) {
          rec.system = activeSystemId;
          if (!rec.anchor) rec.anchor = systemAnchor(activeSystemId);
        }
      }

      // Market random walk (§8.4 band enforced inside tickPrices).
      tickPrices(ctx, dt);

      // Dynamic world events §8.5 — one at a time.
      if (ctx.world.activeEvent) {
        if (now >= ctx.world.activeEvent.endsAt) endEvent(ctx);
        else if (ctx.world.activeEvent.kind === 'pirateBlockade' && now - lastBlockadeKillAt >= BLOCKADE_KILL_INTERVAL) {
          lastBlockadeKillAt = now;
          blockadeCasualty(ctx);
        }
      } else if (now >= nextEventAt) {
        // The guaranteed first event of each visited system is a far-lane
        // convoy: its place-referencing line is the issue's observable outcome.
        // Always consume the pre-#341 scheduler's single Math.random draw (then
        // override the kind) so the boot harness's seeded stream is unchanged.
        const rolled = EVENT_KINDS[(Math.random() * EVENT_KINDS.length) | 0];
        const first = convoyFirstPending;
        convoyFirstPending = false;
        if (first) {
          // Seeded-stream parity: base's rolled kind would consume one more
          // Math.random draw only when it is commodityGlut (applyEventPressure
          // picks a commodity). Mimic that draw so the boot harness's stream is
          // byte-identical while the guaranteed first event is a far-lane convoy.
          if (rolled === 'commodityGlut') Math.random();
          startEvent(ctx, 'convoySurge', 'farLane');
        } else {
          startEvent(ctx, rolled, null);
        }
      }

      // Galaxy tick: abstract route progress.
      tickAccum += dt;
      if (tickAccum >= GALAXY_TICK) {
        tickAccum -= GALAXY_TICK;
        galaxyTick(ctx);
      }

      // Inter-system migration §8.2: one departure from any existing bank,
      // arrivals into whichever bank the migrant left from.
      if (now >= nextMigrationAt) {
        nextMigrationAt = now + MIGRATION_INTERVAL * (0.75 + Math.random() * 0.5);
        pickMigrant(ctx);
      }
      // Issue #272 hunt supply: dead reavers are replaced over time so the
      // hunt/bounty boards keep a small live supply in every visited system.
      if (now >= nextReaverAt) {
        nextReaverAt = now + REAVER_REPLENISH.interval
          * (BANDS[ctx.systems[ctx.world.currentSystem].band ?? 0].eventGapMult || 1)
          * (0.75 + Math.random() * 0.5);
        tickReaverReplenish(ctx);
      }
      // Issue #367 war supply: dead war quarries are replaced over time so
      // the faction war boards keep ~1 card per dock per cycle past the
      // authored patrol pool.
      if (now >= nextWarReplenishAt) {
        nextWarReplenishAt = now + WAR_REPLENISH.interval
          * (BANDS[ctx.systems[ctx.world.currentSystem].band ?? 0].eventGapMult || 1)
          * (0.75 + Math.random() * 0.5);
        tickWarReplenish(ctx);
      }
      // Same-system save restores swap ctx.world.recordBanks wholesale but
      // emit NO 'systemLoaded' (save.js only emits when the system changes)
      // — restored in-transit migrants would never arrive without this.
      // One reference compare per frame; the O(banks) rebuild runs only on
      // a restore swap. Cross-system restores also swap the reference but
      // consumeSystemLoaded already rebuilt and re-synced knownBanks, so
      // they never trip this.
      if (ctx.world.recordBanks !== knownBanks) {
        knownBanks = ctx.world.recordBanks ?? (ctx.world.recordBanks = {});
        rebuildTransitRegistry(ctx);
      }
      arriveMigrants(ctx);

      // Issue #341: distant-traffic comms on the existing comms/toast channel
      // (rate-limited, band-scaled; suppressed while an overlay/jump owns the
      // screen). Presentation-only: no record mutation, no save field.
      distantChatter.update(dt, chatterPosition);

      // Witness Rule: incidents → aftermath, only from real events.
      consumeIncidents(ctx);

      // Issue #148: derelict claims and the 30-minute fold, every bank.
      tickDerelicts(ctx);

      // Named-Gun hunter: fear crossing the threshold buys Sister Vane, once
      // ever (cheap per-frame guard; spawn itself allocates once).
      if (!ctx.world.aceRivalry?.hunterSpawned && ctx.world.fear >= ACES.hunter.fearThreshold) {
        spawnHunterAce(ctx);
      }

      // Named-Gun lineage (wave 7): a defeated Vane's successor takes up the
      // name after respawnDelay world-seconds — until the line is broken.
      const rivalry = ctx.world.aceRivalry;
      // wave 10: pre-wave-10 saves lack the aspirant fields — same ??=
      // discipline as the wave-8 illyx guards in the defeat handlers.
      if (rivalry) {
        rivalry.aspirantRisen ??= 0;
        rivalry.aspirantDownAt ??= null;
        rivalry.aspirantFlying ??= false;
      }
      if (rivalry && rivalry.hunterDownAt != null && now - rivalry.hunterDownAt >= ACES.hunter.lineage.respawnDelay) {
        spawnHunterSuccessor(ctx);
      }
      // Freehold lineage (wave 8): a defeated Illyx's kin takes up the name
      // after respawnDelay world-seconds — one successor, then the line ends.
      if (rivalry && rivalry.illyxDownAt != null && now - rivalry.illyxDownAt >= ACES.illyx.lineage.respawnDelay) {
        spawnIllyxSuccessor(ctx);
      }

      // Rim without Named Guns (wave 9): once both lines are broken the rim
      // reacts — one milestone, one fear bump. fireMilestone's guard makes
      // this fire exactly once; fear is applied only on that first fire.
      if (ctx.world.milestones.includes('namedGunBroken') && ctx.world.milestones.includes('illyxLineBroken')) {
        if (fireMilestone(ctx, 'rimWithoutGuns', 'No Named Gun flies the rim. The lanes know it — small crews fly taller, and the dark gets checked a little less.')) {
          ctx.world.fear += NAMED_GUNS.fearBonus;
        }
      }

      // Aspirant cycle (wave 10): no Named Guns left + fear maxed → the rim
      // grows new names. One flies at a time; the first rise is immediate
      // (aspirantDownAt starts null), later rises wait respawnDelay after a
      // defeat; the cycle ends when all three names are spent. Cheap
      // per-frame guard; the spawn allocates once.
      if (
        rivalry &&
        ctx.world.milestones.includes('rimWithoutGuns') &&
        ctx.world.fear >= NAMED_GUNS.aspirants.fearThreshold &&
        !rivalry.aspirantFlying &&
        rivalry.aspirantRisen < NAMED_GUNS.aspirants.names.length &&
        (rivalry.aspirantDownAt == null || now - rivalry.aspirantDownAt >= NAMED_GUNS.aspirants.respawnDelay)
      ) {
        spawnAspirant(ctx);
      }

      // Origin payoff arcs (wave 7): creditor come-due + one-time payoffs.
      originArcTick(ctx);

      // Hermit pirate (wave 10): the Verge's Old Callow hails once, near.
      hermitPirateBeat(ctx);
      // Wave 11: he remembers returns (one line per verge visit, armed by
      // the jump scan) and sells a single vouch into the keepers' second
      // column (hail intent 'callowVouch').
      callowReturnBeat(ctx);
      callowVouchOffer(ctx);

      // Aftermath lifecycle: expire old wrecks, build meshes for the CURRENT
      // system's entries lacking one (covers save restores and jump returns —
      // foreign-system entries keep their data but stay unmeshed until the
      // player returns).
      const curSys = ctx.world.currentSystem;
      for (let i = ctx.world.aftermath.length - 1; i >= 0; i--) {
        const entry = ctx.world.aftermath[i];
        if (now >= entry.expiresAt) {
          removeWreckMesh(ctx, entry.id);
          ctx.world.aftermath.splice(i, 1);
          continue;
        }
        // Issue #148: a derelict's entry has the hull itself for a visual.
        if ((entry.system ?? curSys) === curSys && !entry.derelictId && !wreckMeshes.has(entry.id)) {
          wreckMeshes.set(entry.id, makeWreckMesh(ctx, entry));
        }
      }
      for (const wreck of wreckMeshes.values()) {
        wreck.group.rotation.y += dt * 0.04;
        wreck.emberMat.opacity = 0.45 + 0.3 * Math.sin(ctx.elapsed * 2.5 + wreck.phase);
      }
    },
  };
}
