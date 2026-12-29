import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';
import {
  SHIP_CLASSES,
  COURIER_SHADOW,
  COMMODITIES,
  FACTIONS,
  U,
  WEAPONS,
  ECON,
  NAMED_GUNS,
  createShipState,
  tickShipState,
  subsystemStatus,
  computeResolve,
  resolveBand,
  cargoValue,
  HIDDEN_MOUNTS,
  ORIGIN_ARCS,
  MINING_LASERS,
  SYSTEMS,
  ESCAPE,
  PIRACY,
  PIRATE_HAUL, PRIZE, PRIZE_CLAIM,
} from '../game/state.js';
import {
  readEscape,
  escapeActive,
  escapeRouted,
  finishEscape,
  cancelEscape,
  captureCondition,
  applyCondition,
  applyPeace,
  syncCondResolve,
  tickEscape,
  escapeArriveRadius,
  escapeLegViable,
  escapeHeading,
  escapeRoleMode,
  escapeYielded,
  replanEscape,
  writeEscapeWakeSite,
  escapePublicIdentity,
} from '../game/npc-escape.js';
import {
  beginEscapeTransit, systemDisplayName, resumeEscapeRoute, emitSheltered, shadowOwnedRecord,
} from '../game/world.js';
import { isShadowRecordId } from '../game/courier-shadow.js';
import { recoverySiteGuardInfo } from '../game/recovery.js';
import { buildShipAsset, isShipAssetReady, releaseShipAsset, updateShipAsset } from './ship-assets.js';
import { epicEffects } from '../game/epics.js';
import { spawnPod, spawnSurvivorPod, mergePodContents, podUnits, podCommodityKey } from '../game/pods.js';
import { holdFree, holdHeavy } from '../game/pirate-haul.js';
import { rollPrizeChoice, prizeEligible, captivesRowFor, takePrizeHull, owesPrizeFence, fencePrize, tasteOf, isHuntQuarry, isWarQuarry, isKillContractQuarry } from '../game/prize.js'; // issue #265/#325/#500: a contract kill is lawful work
import { cargoValueSafe, isDataCommodity, maybeSpawnDataFromWreck } from '../game/data-trade.js';
import { applyPlayerKillStanding } from '../game/kill-standing.js';
import { maybeGrantPirateSeed } from '../game/bio-seed.js';
import { turnRateFor, hoverTurnRateFor, TURN_MIN_RADIUS } from '../game/flight-feel.js';
import { scaleFor } from '../game/ship-scale.js';
import { PHY } from '../game/physics.js';
import { collectBodies, resolveMover, boxOverlap, horizontalRingOverlap } from '../game/collision.js';
import { stationMeshColliderOverlap } from '../game/mesh-bvh.js';
import { clearTravelDrive } from '../game/travel-drive.js';
import { LAUNCH_CORRIDOR_MARGIN, usableId } from '../game/launch-clearance.js';
import { writeStationHold } from '../game/traffic-feel.js';
import { isUnknowable } from '../game/faction-style.js';
import { tickPoliceLeave } from '../game/police-leave.js';
import { tickPoliceCover, findCoveringWork } from '../game/police-cover.js';
import { markDerelict, applyDerelictLive, tickDerelictLive, syncDerelictLive } from '../game/derelict.js';
import { canSeat, maxTurretCount } from '../game/weapon-fit.js';
import {
  syncTurretRig,
  removeTurretRig,
  pickTurretMountForTarget,
  updateTurretAim,
} from './turret-rig.js';
import { berthHeld, canShowHail } from './overlay-policy.js';
import { takeScareDamage, awardFirstScare } from '../game/first-scare.js';
import { hailEncounterState } from '../game/hail-offer.js'; // issue #291: the yielded read the classifier already publishes
import { resolveMountedFit } from '../game/ship-fit.js';
import {
  isLawfulPatrolFaction,
  destroyedCargoSurvivingUnits,
  patrolEscalationProfile,
} from '../game/piracy-balance.js';

export { isLawfulPatrolFaction };

let _npcNow = 0;

/**
 * NPC system — live GLB ship assets and AI (doc §6.7, §7).
 *
 * Exports the cross-worker API traffic.js imports:
 *   spawnLiveShip(ctx, record, position) → { id, record, object, state, role, ai }
 *   removeLiveShip(ctx, liveShip)
 *
 * record fields read: { id?, classKey, role ('trader'|'patrol'|'pirate'|'ace'|'miner'),
 *   name?, faction?, cargo?, resolve?, personality?, bounty?, route?: Vector3[],
 *   anchor?: Vector3 }
 *
 * AI modes: route (trader), loiter (patrol), hunt (pirate), duel (ace),
 * mine (miner), plus surrender modes flee/drift. Issue #146: a yield that keeps
 * its crew (jettison, cutEngines, flee) runs for a refuge; only a crewPods yield
 * (crew gone) goes dead-stick in 'drift'. Issue #68: 'flee' is owned by
 * an escape plan on the RECORD (game/npc-escape.js) — a chosen physical gate
 * or the station holding lane, its condition snapshot, and its phase. The plan
 * survives range culling, re-instantiation, save/restore and the crossing
 * itself: enterEscapeFlee() is the one entry point, removeLiveShip() is the
 * one capture point, and spawnLiveShip() restores condition and peace instead
 * of handing back a healed hull. Hostiles telegraph ≥3 s before the first
 * shot (§6.1): direct approach + flashing engine glow + a commLine. Fire is
 * emitted as 'npcFire' { ship, weapon:'cannon'|'missile'|'turret', target } — combat.js
 * aims at target ('player' or a live ship) and spawns the projectile.
 * Pirates and aces vs the player fire one dart after telegraph, then cannon.
 * Hostile heavy/ace/frigate may add a turret bolt on its own clock vs the
 * player or vs an already-hostile live NPC. Seat 0 / civilian / Unknowable never.
 *
 * Resolve (§7.2–7.5) is recomputed ~1 Hz for hostiles-with-intent and for any
 * ship recently in combat. Bands drive behavior: defiant presses, shaken
 * weaves with visible power waver, bargaining opens one combat hail,
 * capitulate picks a §7.5 outcome (cut engines / jettison / flee / crew pods).
 * Issue #99: both are attributed at event time by surrenderCauserOf. The
 * bargaining card is offered only for a break the PLAYER caused; any other
 * break still yields the hull, but pays no fear, no seed, and stamps its
 * npcSurrendered receipt causer:'world'. A yielded hull never bargains again.
 *
 * update() performs zero allocations: all scratch vectors/quaternions are
 * module-scope; allocations happen only on spawn, hail, or capitulation
 * (event-time, not per-frame). Death FX is a fixed pool. PHY-04 two-sample
 * lookahead steer and resolveMover bounce reuse module dest/out records.
 *
 * GLB templates provide all NPC hull forms. Each live root exposes its
 * collision proxy, outer engine-effect group, and LOD visual to AI and combat.
 */


// ---------- module-scope scratch (no per-frame allocation) ----------
const NEG_Z = new THREE.Vector3(0, 0, -1);
const UP = new THREE.Vector3(0, 1, 0);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _minerStation = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _aimAvoid = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _toT = new THREE.Vector3();
const _away = new THREE.Vector3();
const _threatAt = new THREE.Vector3(); // last-known pursuer position (issue #68)
const _laneAim = new THREE.Vector3(); // departure-lane clearance point (issue #105)
const _q = new THREE.Quaternion();
const _bodies = { count: 0, items: [] };
let _gax = 0;
let _gay = 0;
let _gaz = 1;
const _hit = {
  px: 0, py: 0, pz: 0,
  vx: 0, vy: 0, vz: 0,
  hit: false, kind: null, speed: 0,
  nx: 0, ny: 0, nz: 0, overlap: 0,
};

let _phyOn = false;

const TELEGRAPH_SECONDS = 3; // §6.1 minimum hostile-intent warning
const NPC_FIRE_INTERVAL = 1 / (WEAPONS.cannon.rof * 0.5); // ~0.5× player rof
const NPC_TURRET_INTERVAL = 1 / (WEAPONS.turret.rof * 0.5); // named pin: 0.5× player turret ROF
const ACE_FURY_INTERVAL = NPC_FIRE_INTERVAL * 0.65;
const LAW_ZONE_RADIUS = 300; // station law zone: no hostile intent develops
const HOSTILE_STANDING = -10; // patrols hunt the player at or below this standing
const RESOLVE_INTERVAL = 1; // s between resolve recomputes
// Issue #339 Phase 2: AI tick LOD for a live hull beyond the spawn bubble. The
// only live hulls out there sit inside the 900–1400 u despawn hysteresis band or
// are the selected escapee the player is chasing. Their AI/physics/state step
// runs on this interval from a session-only accumulator (ai.lodAccum); the
// boundary frame and the mesh animation still run every frame, dead-reckoned
// motion keeps the far hull's pose continuous between ticks, and combat stays
// near-only.
const LOD_FAR_TICK_INTERVAL = 1 / 8; // 8 Hz
const THREAT_MEMORY = 12; // s a ship stays wary after last combat
// Issue #366: bargaining siege erosion. A slow siege pins a bargaining-band
// quarry across the 40-resolve line (shaken <-> bargaining cycling) without
// ever reaching the capitulate threshold, so a war strike absorbs hits for the
// whole job window and the quarry yields only after the contract lapsed. Every
// 1 Hz resolve sample that lands fresh player damage inside a broken band
// bleeds the sampled resolve toward capitulate; the bleed is instance-scoped
// and dies with the fight.
const SIEGE_EROSION_PER_SEC = 2; // resolve lost per damaged bargaining/shaken sample
const SIEGE_EROSION_CAP = 45; // max banked erosion; any sustained broken-band siege can reach capitulate
const TRADER_FLEE_HIT = 10; // s a graze keeps a trader in flee after lastHitAt
const FIRE_FACE_DOT = 0.92; // must roughly face target to fire
const DEATH_CHIP_COUNT = 8; // chips emitted per kill
const DEATH_BURST_SLOTS = 3; // concurrent bursts; ring-reused
const CHIP_LIFE_MIN = 0.4;
const CHIP_LIFE_MAX = 0.8;
const DEMAND_COOLDOWN = 300; // s before the same pirate record may demand the player again (record.demandedAt)
const DEMAND_SECONDS = 20; // session timer from emit; expire = refuse
const WAKE_SITE_DISTANCE = 1400; // = U.DEINSTANTIATE_RANGE (state.js; traffic.js despawns there) — the wake site sits beyond the fold
// Abeam offsets stay inside ~35° of LOS at typical fight range so a chase
// keeps the hull on glass. Old 160/240 parked them just off-screen.
const ENVELOPE_ABEAM = 110;
const ENVELOPE_EXTEND_DIST = 140;
const ENVELOPE_CLOSE_DIST = 220;
const ENVELOPE_CLOSE_RATE = 40; // u/s along LOS
const ENVELOPE_EXTEND_ABEAM = 140;
const ENVELOPE_EXTEND_PAST = 120;
const ENVELOPE_APPROACH_DIST = 350;
const ENVELOPE_APPROACH_OFFSET = 60;
const ACE_HELIX_R = 180;
const ENV_PRESS = 0;
const ENV_EXTEND = 1;
const ENV_APPROACH = 2;
const GUN_PASS_MIN = 80;
const GUN_PASS_HOLD = 1.35; // readable attack run through the player's sights
const TELEGRAPH_HOLD = 200; // stay in cannon range, facing, during the warning // below this, extend only — no hull as flight dest
const MINER_CARGO_CAP = 8;
const MINER_RANGE = MINING_LASERS[0].range;
const MINER_HIT_INTERVAL = 0.22;
const MINER_EXTRACT_PER_SEC = Math.min(0.6, MINING_LASERS[0].extractPerSec);
const MINER_FACE_DOT = 0.88;
const MINER_WORK_TIME = 12;
const MINER_BEAM_MAX = 6;
const MINER_HOLD_PAD = 32; // extra stand-off beyond mega-station exterior + hull (clears writeFrameHold clearR)
const MINER_HOLD_ARRIVE = 28; // dock when this close to the hold, not the pad
const GATE_TUBE_FALLBACK = 8.8; // RING_TUBE if body.y0 is missing
const _minePts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
let _minePtIdx = 0;
const _minerBeams = [];
const _minerBeamMat = new THREE.LineBasicMaterial({
  color: MINING_LASERS[0].beamColor,
  blending: THREE.AdditiveBlending,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
});
let _minerBeamCursor = 0;

// Player-interest model (wave 32): pirates no longer lock the player on
// sight — always-on pursuit read as instant attack on every system entry.
// Each live pirate decides ONCE per instantiation whether the player is
// worth its attention; the rest hunt the lane's traders or loiter. The roll
// is biased by the record's persisted temper (greed), the player's current
// manifest, and fear (they have heard of you). Injected hunters
// (record.alwaysHuntsPlayer — the Ledger's collector) never roll.
const INTEREST = {
  base: 0.005, // empty hold: almost never worth a look
  temperSpan: 0.01, // per-record greed weight — record.temper (persisted, lazy-rolled)
  cargoSpan: 0.10, // a rich manifest still draws the lane's eyes
  cargoNormUU: 800, // manifest value that maxes the draw
  fearRepel: 0.004, // per fear point — your name precedes you
  min: 0.005, // the rim keeps its teeth: never fully safe
  max: 0.20, // fat cargo is still not a certainty
};

// Extra starter window in the origin system. Authored keys only; missing/unknown → 0.
const STARTER_GRACE_SECONDS = {
  greenhand: 180,
  beautiful: 180,
  marked: 0,
  ledgerDebt: 0,
  drifter: 0,
};
const STARTER_SYSTEM = {
  greenhand: 'freehold',
  beautiful: 'bt_cradle',
  marked: 'gc_auction',
  ledgerDebt: 'rl_toll',
  drifter: 'redmarch',
};
const GRACE_CLAMP_SECONDS = 180;
const DEATH_CALM_SECONDS = 90;
let deathCalmLeft = 0;

let nextShipId = 1;

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}


/**
 * Build an NPC hull from its already-primed GLB template. The root pivot,
 * collision proxy, outer engine-effect group, and LOD visual stay stable for
 * combat, traffic, and Q-ship replacement.
 */
export function buildShipMesh(classKey, faction, role) {
  return buildShipAsset(classKey, faction, role);
}

/** Player plated hull from the NPC builder. Null if the SKU is not primed. */
export function buildPlayerPlatedMesh(classKey, faction) {
  const role = 'trader';
  if (!isShipAssetReady(faction, classKey, role)) return null;
  return buildShipMesh(classKey, faction, role);
}

/** Advance asset animation and choose the active distance LOD. Speed is optional; omit = idle swim Hz. */
export function animateShipMesh(object, elapsed, reducedMotion = false, camera, speed) {
  if (!object || !object.userData) return;
  updateShipAsset(object, elapsed, reducedMotion, camera, speed);
}

// ---------- AI construction ----------
/**
 * Issue #139: a station-anchored loiter path keeps clear of the docking
 * lane. The full ring around the station started its first waypoint on the
 * +X axis, and its 80–150 u band straddles the dock stage point (+135 u) and
 * the whole corridor (+40..+135 u) the player's approach and outward launch
 * fly. A loiterer turning at that waypoint hit the hull parked at the stage
 * entry and cancelled the approach with `impact` (the intermittent CI
 * collision). The path is now a sweep along the far side of the station:
 * four points on the −X half (90°..270°), listed out and back so the ordinary
 * wrap-around follower ping-pongs instead of closing the loop through the
 * lane. Every point and every chord stays at x ≤ center.x.
 */
const STATION_ARC_ANGLES = [90, 150, 210, 270, 210, 150];
export function stationLoiterWaypoints(center, radius) {
  return STATION_ARC_ANGLES.map((deg) => {
    const a = (deg * Math.PI) / 180;
    return new THREE.Vector3(
      center.x + Math.cos(a) * radius,
      center.y + (Math.random() - 0.5) * 24,
      center.z + Math.sin(a) * radius,
    );
  });
}

function ring(center, radius, n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(
      new THREE.Vector3(
        center.x + Math.cos(a) * radius,
        center.y + (Math.random() - 0.5) * 24,
        center.z + Math.sin(a) * radius,
      ),
    );
  }
  return pts;
}

/**
 * Fallback patrol ring for pirates/aces lacking an authored route: stays
 * strictly outside LAW_ZONE_RADIUS without consuming Math.random.
 */
export function outerPatrolWaypoints(center, station, radius = 140) {
  let cx = Number.isFinite(center?.x) ? center.x : 0;
  const cy = Number.isFinite(center?.y) ? center.y : 0;
  let cz = Number.isFinite(center?.z) ? center.z : 0;
  if (station && Number.isFinite(station.x) && Number.isFinite(station.z)) {
    const minAnchor = LAW_ZONE_RADIUS + radius + 60;
    const dx = cx - station.x;
    const dz = cz - station.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < minAnchor * minAnchor) {
      const d = Math.sqrt(d2);
      if (d > 1e-4) {
        const s = minAnchor / d;
        cx = station.x + dx * s;
        cz = station.z + dz * s;
      } else {
        cx = station.x + minAnchor;
      }
    }
  }
  const pts = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, cy, cz + Math.sin(a) * radius));
  }
  return pts;
}

/**
 * Issue #68: a hull whose retained escape snapshot says it already yielded
 * (capitulation, ransom, tribute, a landed bluff) does not resume a hunt on
 * re-instantiation or on arrival across a gate. It keeps the ambient loiter
 * behavior instead — the peace the player bought survives the fold.
 * Un-yielded runners are untouched, and no other surrender alternative
 * changes: this reads the snapshot only, never rewrites an outcome.
 */
function standDownMode(record, mode) {
  if (mode !== 'hunt' && mode !== 'duel') return mode;
  return escapeYielded(readEscape(record)) ? 'loiter' : mode;
}

function makeAi(ctx, record, startPos) {
  const role = record.role ?? 'trader';
  const mode = escapeRoleMode(role);
  // Issue #68: a record still carrying an active escape resumes it. The plan
  // — not a fresh role default — is the hull's intent through cull,
  // re-instantiation, save/restore and the crossing itself. A RESOLVED escape
  // still stands the hull down (see standDownMode) so a pirate that yielded
  // and ran cannot pop back, or arrive across a gate, freshly hostile.
  const escaping = escapeActive(record);
  const ai = {
    mode: escaping ? 'flee' : standDownMode(record, mode),
    role,
    t: 0,
    phase: null, // null | 'telegraph' | 'attack'
    phaseStart: 0,
    acePhase: 1,
    target: null, // 'player' | live ship
    intent: false, // hostile intent toward the player (drives ctx.flags.combat)
    commSent: false,
    recognitionSent: false, // ace recognition/rematch line fires once per instance
    hailed: false,
    surrenderDone: false,
    playerSurrendered: false, // issue #391: player yield authorship preserved across escape restore
    demandSent: false, // wave 30: one demand hail per instantiation (reset never)
    demanding: false, // demand card open: hold position, weapons cold
    demandOutcome: null, // paid|bluffed|refused|failed|expired|docked|jumped|voided
    demandPeaceAt: 0, // demand open time; a player hit after this voids the parley
    demandExpiresAt: 0, // session deadline; not persisted
    demandAmount: 0, // session finite UU; not persisted
    resolveBoost: 0, // wave 30: failed-bluff sting (hail.js showTeeth); see updateResolve for lifecycle
    siegeErosion: 0, // issue #366: banked bargaining siege erosion; session only, capped
    playerRolled: false, // wave 32: the interest decision is made once per instantiation
    playerInterested: false,
    scratched: false, // hull or screen dipped this instance (trader/patrol memory)
    lastAttacker: null, // 'player' | live ship | 'npc' — instance only, not saved
    termsAt: -1, // issue #122: sim time the player's own terms card opened; -1 none. Instance only, not saved
    survivorsSpawned: false, // one crew pod per hull; crewPods and destroy share this
    fleeFrom: null, // 'player' | live ship — trader job flee source
    scoop: null, // issue #151: { since, until } while a pirate collects the pods it spilled; session only
    fence: null, // issue #151: { since, holdAt } while a pirate runs its haul to the local station; session only
    band: 'defiant',
    resolveAt: 0,
    fireAt: 0,
    turretFireAt: 0, // independent of cannon fireAt; unset 0 until first try
    dartSpent: false, // one NPC dart after telegraph vs player, then cannon
    gunPassUntil: 0,
    velocity: new THREE.Vector3(),
    wp: 0,
    waypoints: null,
    calmUntil: 0,
    disabledInit: false,
    driftVel: new THREE.Vector3(),
    weaveSeed: Math.random() * Math.PI * 2,
    // Issue #339 Phase 2: AI tick LOD accumulator. Session-only — ai is built on
    // instantiation and dies with the hull, so nothing here is ever persisted.
    // -1 = not accumulating (near, or first far frame not yet stepped); >= 0 is
    // the elapsed debt toward the next 8 Hz far-band step.
    lodAccum: -1,
  };
  const hasAuthoredRoute = Array.isArray(record.route) && record.route.length > 0;
  if (hasAuthoredRoute && record.route.length >= 2 && Number.isInteger(record.leg)) {
    const dir = (record.dir ?? 1) >= 0 ? 1 : -1;
    ai.wp = dir > 0
      ? Math.min(record.route.length - 1, Math.max(0, record.leg + 1))
      : Math.min(record.route.length - 1, Math.max(0, record.leg));
  }
  const stationPos = record.anchor ?? ctx.config.world.stationPosition;
  if (hasAuthoredRoute) {
    ai.waypoints = record.route;
  } else if (mode === 'route' || mode === 'mine') {
    ai.waypoints = ring(startPos, 90, 3);
  } else if (role === 'pirate' || role === 'ace') {
    ai.waypoints = outerPatrolWaypoints(startPos, stationPos, 140);
  } else {
    const loiterR = Math.max(740, (PHY.STATION_EXTERIOR_RADIUS || 252) + 60);
    ai.waypoints = stationLoiterWaypoints(stationPos, loiterR + Math.random() * 140);
  }
  // Issue #151: a pirate folded back in with a heavy hold still owes a fence
  // run. Derived from the record's own manifest, so it needs no saved phase.
  // Issue #147: so does one carrying a hull prize or captives.
  if (!escaping && role === 'pirate' && (holdHeavy(record.classKey, record.cargo) || owesPrizeFence(record))) {
    ai.fence = { since: 0, holdAt: 0 };
  }
  if (escaping) {
    const plan = readEscape(record);
    // The remembered pursuer comes back as the SAME live hull when that hull
    // is in the world; otherwise the handle stays null and threatPos falls
    // back on the last place it was seen. Never the player by default.
    ai.fleeFrom = plan && plan.threat === 'player' ? 'player'
      : (plan && plan.threat === 'ship' ? liveThreatById(ctx, plan.threatId, null) : null);
  }
  return ai;
}

// ---------- cross-worker API (imported by traffic.js) ----------
// Contract (agreed with world/traffic owner): spawnLiveShip ONLY constructs —
/** Visible turret count on an NPC hull so players can read turret threat before engaging. */
function npcVisualTurretCount(classKey, faction, role, cover = false) {
  if (cover) return 0;
  if (isUnknowable(faction)) return 0;
  if (isCivilianRole(role)) return 0;
  if (!canSeat(classKey, 'turret')) return 0;
  return maxTurretCount(classKey);
}

// scene add, state, ai. traffic.js owns the ctx.ships list and pushes the
// returned object itself. removeLiveShip removes the mesh only; traffic
// splices the list (its splice is defensive if the entry is already gone).
export function spawnLiveShip(ctx, record, position) {
  // Disguised Q-ship (wave 31, contract with world.js/hud.js): a pirate
  // record flagged qship and not yet revealed spawns in its COVER identity —
  // freighter mesh, cover faction, trader-looking hull. State below stays
  // REAL (createShipState(record.classKey, …): cutter stats under the
  // freighter skin — the overpowered engines are the in-fiction tell), and
  // live.role stays record.role ('pirate') so other pirates never hunt it.
  const cover = record.qship === true && !record.revealed;
  const meshClass = cover ? (record.coverClass ?? 'freighter') : record.classKey;
  const meshFaction = cover ? (record.coverFaction ?? record.faction) : record.faction;
  const meshRole = cover ? 'trader' : (record.role ?? SHIP_CLASSES[record.classKey]?.role ?? 'trader');
  if (!isShipAssetReady(meshFaction, meshClass, meshRole)) return null;
  const object = buildShipMesh(meshClass, meshFaction, meshRole);
  const visualTurrets = npcVisualTurretCount(meshClass, meshFaction, meshRole, cover);
  if (visualTurrets > 0) {
    syncTurretRig(object, visualTurrets, { classKey: meshClass, force: true });
  }
  object.position.copy(position);
  ctx.scene.add(object);
  // createShipState reads { name, faction, cargo, resolve, personality,
  // bounty } — record carries personality/bounty; records carry resolveSeed
  // (0..1), which createShipState does not read, so map it onto resolve.
  const state = createShipState(record.classKey, {
    ...record,
    resolve: record.resolve ?? Math.round((record.resolveSeed ?? 0.5) * 100),
  });
  // Illyx rematch ladder: he fled a defeat and comes back harder, up to TWO
  // bumps (+15 resolve each, capped at 95). Each bump requires one more
  // recorded ace defeat than bumps already taken. record.rematchCount
  // (JSON-plain, persisted) counts bumps taken; the bump is written back onto
  // record.resolve, which createShipState prefers on every later
  // instantiation, so despawn/re-instantiation reuses it instead of
  // stacking another +15.
  // Issue #68: BEFORE the rematch ladder, put the escapee's real condition
  // back. createShipState hands back a nominal hull; a runner that left the
  // fold at 30% hull with its engine out must come back exactly that way —
  // no fresh-state healing, and the yielded/paid peace comes back with it.
  const escapePlan = readEscape(record);
  const escapeRestored = escapePlan ? applyCondition(escapePlan, state) : false;
  // Issue #68: an escape that has not RESOLVED yet is the same encounter the
  // player is still flying against. Re-instantiating the hull mid-run (a cull
  // and reacquire, a same-system restore) is not a new rematch, so the ladder
  // waits for one — the retained resolve snapshot survives the fold intact.
  // Once the plan resolves, the next instantiation takes the bump as before.
  const midEncounter = escapeActive(record);
  if (
    record.name === 'Carver Illyx' &&
    !midEncounter &&
    (record.rematchCount ?? 0) < 2 &&
    (ctx.world.aceRivalry?.defeats ?? 0) > (record.rematchCount ?? 0) &&
    record.state !== 'dead' &&
    record.state !== 'captured'
  ) {
    record.rematchCount = (record.rematchCount ?? 0) + 1;
    record.resolve = Math.min(95, (record.resolve ?? 55) + 15);
    state.resolve = record.resolve;
    // The ladder is a persisted record value, so it wins over the snapshot's
    // resolve — but it is written THROUGH the snapshot, never silently past
    // it: the retained condition stays internally consistent.
    if (escapeRestored) syncCondResolve(escapePlan, record.resolve);
  }
  // Wave 32: the Ledger's collector never rolls for interest — he has your
  // vector. Name-keyed so saves written before alwaysHuntsPlayer existed
  // self-heal on his next instantiation (world.js injectCollector stamps
  // the flag at injection for new records).
  if (record.name === ORIGIN_ARCS.ledgerDebt.collector.name) record.alwaysHuntsPlayer = true;
  const live = {
    id: record.id ?? `npc-${nextShipId++}`,
    record,
    object,
    state,
    role: record.role ?? SHIP_CLASSES[record.classKey]?.role ?? 'trader',
    ai: null,
  };
  live.ai = makeAi(ctx, record, position);
  // Issue #496: reinforced interceptor plating/shields for escalated patrols
  // hunting Heavy/Ace/Frigate outlaws (session-only; never mutates record or
  // heals an escaping hull).
  if (
    live.role === 'patrol'
    && !escapeRestored
    && record.state !== 'derelict'
    && !state.disabled
  ) {
    const esc = patrolEscalationProfile(ctx, live, {
      huntingPlayer: mayHuntPlayer(ctx, live),
      warQuarry: isKillContractQuarry(ctx, record),
    });
    if (esc.hullMult > 1) {
      state.hullMax = Math.round(state.hullMax * esc.hullMult);
      state.hull = state.hullMax;
    }
    if (esc.shieldMult > 1) {
      state.screenMax = Math.round(state.screenMax * esc.shieldMult);
      state.screen = state.screenMax;
      state.shellMax = Math.round(state.shellMax * esc.shieldMult);
      state.shell = state.shellMax;
    }
  }
  // Peace/hail continuity rides the same snapshot: a hull that already
  // yielded, paid or bluffed its way clear does not wake up mid-parley or
  // freshly hostile toward the same pursuer. The condition itself went on
  // above, before the ladder and the AI — this is only the peace.
  if (escapePlan) applyPeace(escapePlan, live.ai);
  if (midEncounter) applyEscapeMotion(escapePlan, live);
  else if (record.state !== 'derelict' && !live.state.disabled) initLiveMotion(ctx, live);
  // Issue #148: a derelict record comes back as the dead-stick hull it is —
  // yielded, hold empty, crew gone, engines dark — never a healed trader.
  if (record.state === 'derelict') applyDerelictLive(record, live);
  return live;
}

/**
 * Orient a freshly materialized ship along its active operation (route leg or
 * asteroid belt target) with matching initial velocity so systems come alive
 * mid-operation rather than sitting static at spawn.
 */
function initLiveMotion(ctx, live) {
  const ai = live?.ai;
  const obj = live?.object;
  if (!ai || !obj || !obj.position) return;
  if (live.role === 'ace') return;
  let target = null;
  let initSpeed = 0;
  if (ai.mode === 'mine') {
    const laser = minerLaserForSystem(ctx);
    const rock = nearestSoftRock(ctx, obj.position, laser.tier);
    if (rock && rock.position && obj.position.distanceTo(rock.position) <= laser.range * 1.5) {
      target = rock.position;
      initSpeed = 0;
    }
  }
  if (!target && Array.isArray(ai.waypoints) && ai.waypoints.length > 0) {
    target = ai.waypoints[ai.wp] ?? ai.waypoints[0];
    const cap = speedCap(live);
    const shadowBound = shadowOwnedRecord(ctx, live.record);
    const effCap = shadowBound && cap > COURIER_SHADOW.cruiseCap ? COURIER_SHADOW.cruiseCap : cap;
    initSpeed = effCap * (ai.mode === 'route' ? 0.75 : 0.65);
  }
  if (!target) return;
  // Never spawn an NPC pointed straight into the mega-station superstructure:
  // if the initial chord cuts through the station exterior envelope, orient along
  // the clear tangent/departure direction so it departs smoothly on frame 1.
  const stPos = ctx?.station?.position ?? ctx?.config?.world?.stationPosition;
  let aimX = target.x;
  let aimY = target.y;
  let aimZ = target.z;
  if (stPos && Number.isFinite(stPos.x) && Number.isFinite(stPos.z)) {
    const stCol = ctx?.station?.collider;
    const stOuter = stCol && stCol.outerRadius > 0
      ? (stCol.outerRadius * (stCol.scale || 1))
      : (PHY.STATION_EXTERIOR_RADIUS || PHY.STATION_CYL_RADIUS);
    const clearR = Math.max(PHY.STATION_EXTERIOR_RADIUS || 0, stOuter + npcRadius(live) + 28);
    if (segmentEntersSphere(
      obj.position.x, obj.position.y, obj.position.z,
      aimX, aimY, aimZ,
      stPos.x, stPos.y, stPos.z, clearR,
    )) {
      const bypass = computeStationBypassPoint(
        obj.position, aimX, aimY, aimZ,
        stPos.x, stPos.y, stPos.z, clearR, _v3,
      );
      if (bypass) {
        aimX = bypass.x;
        aimY = bypass.y;
        aimZ = bypass.z;
      }
    }
  }
  _v1.set(aimX - obj.position.x, aimY - obj.position.y, aimZ - obj.position.z);
  if (_v1.lengthSq() <= 1e-6) return;
  _v1.normalize();
  if (_v1.z > 0.999999 && Math.abs(_v1.x) < 1e-6 && Math.abs(_v1.y) < 1e-6) {
    _q.setFromAxisAngle(UP, Math.PI);
  } else {
    _q.setFromUnitVectors(NEG_Z, _v1);
  }
  if (Number.isFinite(_q.x)) obj.quaternion.copy(_q);
  if (ai.velocity && typeof ai.velocity.copy === 'function') {
    ai.velocity.copy(_v1).multiplyScalar(initSpeed);
  }
}

/**
 * Movement continuity for a hull coming back from a plan — the ONE copy, used
 * by re-instantiation above and by save.js's same-system restore heal, which
 * were carrying the same rules twice.
 *
 * A runner folded back in mid-flight comes back MOVING the way it was, nose
 * along its own velocity, instead of at rest facing wherever the mesh was
 * built. A DARK hull's motion is its drift, so the captured vector is handed
 * back to updateDisabled as the drift it already had (and marked initialized)
 * — including a genuinely stopped wreck, which must not be re-seeded with a
 * fresh 6 u/s coast. The nose is only turned when there is real motion to
 * point it along.
 */
/**
 * The intent half of coming back from a plan: the hull is still fleeing, and
 * it is still fleeing the SAME pursuer. Shared with save.js's restore heal,
 * which had its own copy that always fell back to the player.
 */
export function applyEscapeIntent(ctx, plan, live) {
  const ai = live && live.ai;
  if (!ai) return false;
  ai.mode = 'flee';
  // Same pursuer resolution makeAi uses on re-instantiation: the remembered
  // NPC hull when it is in the world, otherwise nothing — never the player by
  // default, who may be nowhere near this fight.
  ai.fleeFrom = plan.threat === 'player' ? 'player'
    : (plan.threat === 'ship' ? liveThreatById(ctx, plan.threatId, live) : null);
  ai.intent = false;
  ai.phase = null;
  return true;
}

export function applyEscapeMotion(plan, live) {
  const ai = live && live.ai;
  const vel = plan && Array.isArray(plan.vel) && plan.vel.length === 3
    && plan.vel.every(Number.isFinite) ? plan.vel : null;
  if (!ai || !vel) return false;
  if (ai.velocity && typeof ai.velocity.set === 'function') ai.velocity.set(vel[0], vel[1], vel[2]);
  if (live.state && live.state.disabled === true && ai.driftVel) {
    ai.driftVel.set(vel[0], vel[1], vel[2]);
    ai.disabledInit = true;
  }
  if (live.object && escapeHeading(plan, _v1)) {
    _q.setFromUnitVectors(NEG_Z, _v1);
    if (Number.isFinite(_q.x)) live.object.quaternion.copy(_q);
  }
  return true;
}

/**
 * Mesh teardown. Issue #68: this is the ONE contract boundary both removal
 * paths cross — traffic.js range culling and jump.js's midpoint despawn — so
 * an escaping runner's position, velocity and condition are captured into its
 * record here, before the hull stops existing. That is why jump.js needs no
 * change: the player's own jump cannot strand a half-written plan.
 */
export function removeLiveShip(ctx, liveShip) {
  const object = liveShip && liveShip.object;
  if (object) syncEscapeLive(ctx, liveShip); // no plan: returns immediately
  if (object) syncDerelictLive(liveShip); // issue #148: not a derelict: returns immediately
  if (!object) return;
  removeTurretRig(object);
  if (object.userData) releaseShipAsset(object);
  if (ctx && ctx.scene) ctx.scene.remove(object);
}

// ---------- shared helpers ----------
function say(ctx, live, text) {
  ctx.emit('commLine', { text, from: live.state.name });
}

/** Pirate vs player in the acquire bubble, demand not yet sent — or already demanding. */
function suppressPirateHeaveTo(ctx, live) {
  try {
    const ai = live && live.ai;
    if (!ai || ai.role !== 'pirate') return false;
    if (ctx.flags?.docked === true || berthHeld(ctx)) return true;
    if (ai.demanding === true || ai.demandSent === true) return true;
    if (ai.role === 'pirate' && ai.target === 'player') return true;
    const pObj = ctx && ctx.ship && ctx.ship.object;
    if (!pObj || !live.object) return false;
    return live.object.position.distanceTo(pObj.position) < U.ENCOUNTER_BUBBLE;
  } catch {
    return false;
  }
}

function demandSpeaker(live) {
  try {
    const name = (live && live.record && live.record.pilot) || (live && live.state && live.state.name);
    return typeof name === 'string' && name ? name : 'Pirate';
  } catch {
    return 'Pirate';
  }
}

function finiteDemandAmount(raw) {
  const floor = HIDDEN_MOUNTS.demandMin;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= floor) return Math.round(raw);
  return floor;
}

/** Stamp outcome, drop hold, hailClosed if the hull exists. */
function closePirateDemand(ctx, live, outcome) {
  try {
    const ai = live && live.ai;
    if (!ai || !ai.demanding) return;
    ai.demandOutcome = outcome;
    ai.demanding = false;
    ctx.emit('hailClosed', {
      ship: live,
      demandHail: true,
      demandOutcome: outcome,
      speaker: demandSpeaker(live),
      demand: finiteDemandAmount(ai.demandAmount),
    });
  } catch {
    /* never throw */
  }
}

function bumpFear(ctx, delta) {
  ctx.world.fear = Math.max(0, Math.min(100, ctx.world.fear + delta));
  ctx.emit('fearChanged', { fear: ctx.world.fear });
}

/**
 * Flee wake-site stamping (wave 30, contract with wakes.js): when a pirate
 * or ace breaks off, stamp where its wake can later be trailed — current
 * position + forward heading × WAKE_SITE_DISTANCE (1400 = U.DEINSTANTIATE_RANGE,
 * so the site sits beyond traffic.js's despawn fold). Overwritten on each
 * flee. JSON-plain only (plain array — records serialize through save.js);
 * allocation is event-time, never per-frame. Skips null records and
 * non-pirate/ace ships. Exported for hail.js, which resolves several of the
 * flee entries.
 */
export function stampWakeSite(live) {
  const rec = live.record;
  if (!rec) return;
  const role = live.role ?? rec.role;
  if (role !== 'pirate' && role !== 'ace') return;
  // Issue #68: a runner with a committed escape leaves a trail that points at
  // where it actually went. The site is TAGGED (kind gate|station, plus the
  // destination context) so wakes.js can tell a truthful pursuit story with no
  // fabricated salvage; an untagged site keeps the legacy wreck-field
  // behavior for old saves and for a flee with no route at all.
  const plan = readEscape(rec);
  if (plan && escapeRouted(rec) && writeEscapeWakeSite(rec, plan, role)) return;
  // No viable refuge: the runner still went SOMEWHERE — out along its heading.
  // The trail is tagged 'evade' so wakes.js tells that story honestly. It is
  // deliberately NOT the untagged legacy site: a new no-route flight must not
  // fabricate a wreck field and a salvage reward that nothing produced. Old
  // saves keep their untagged sites and the wave-30 behavior exactly.
  _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
  const p = live.object.position;
  rec.wakeSite = {
    position: [p.x + _fwd.x * WAKE_SITE_DISTANCE, p.y + _fwd.y * WAKE_SITE_DISTANCE, p.z + _fwd.z * WAKE_SITE_DISTANCE],
    found: false,
    kind: 'evade',
    to: null,
    from: rec.system ?? null,
  };
}

// ---------- escape plan bridge (issue #68) ----------

/**
 * The live hull for a remembered pursuer id, or null. The plan persists WHO
 * the runner is fleeing (captureCondition writes the id and the last position
 * seen); this is how that memory becomes a handle again.
 */
function liveThreatById(ctx, id, self) {
  const ships = typeof id === 'string' && id ? ctx.ships : null;
  if (!ships) return null;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (s && s !== self && s.object && s.record && s.record.id === id
      && !(s.state && s.state.destroyed)) {
      return s;
    }
  }
  return null;
}

function escapeSystemOf(ctx, live) {
  const rec = live.record;
  const sysId = rec && typeof rec.system === 'string' ? rec.system : null;
  if (sysId && Object.hasOwn(SYSTEMS, sysId)) return sysId;
  const cur = ctx && ctx.world && ctx.world.currentSystem;
  return typeof cur === 'string' && Object.hasOwn(SYSTEMS, cur) ? cur : null;
}

/**
 * Choose (or re-choose) this runner's refuge and commit it to the record.
 * Announces the destination ONCE per committed choice — a reroute is a new
 * choice and says so; a frame is never a message.
 */
function planEscapeFor(ctx, live) {
  const rec = live.record;
  if (!rec) return null;
  const st = live.state;
  const sysId = escapeSystemOf(ctx, live);
  if (!sysId) return null;
  const now = ctx.world ? ctx.world.time : 0;
  const prior = readEscape(rec);
  // SCALARS, captured before the replan: writeEscapePlan reuses and mutates
  // this very object, so anything read from it afterwards is the new value and
  // can never disagree with itself. writeEscapePlan advances chosenAt only when
  // the committed destination REALLY changed, so these two are the exact test
  // for "the runner is going somewhere else now" — no allocation, and an
  // unchanged 6 s revalidation still re-announces and re-stamps nothing.
  const chosenBefore = prior ? prior.chosenAt : null;
  const priorKind = prior ? prior.kind : undefined;
  const plan = replanEscape(rec, {
    sysId,
    pos: live.object.position,
    threatPos: threatPos(ctx, live),
    engineOut: !!st && st.engineOut === true,
    now,
  });
  if (plan) captureCondition(plan, st, live.ai, now);
  // The trail follows the decision: a reroute that abandons a gate must not
  // leave a trail still naming it. One stamp per real choice, here.
  // A first plan, a moved endpoint, or a route that turned into an evade (and
  // back) each change where the trail leads — a gate trail left standing after
  // the runner lost that route is a lie. An unchanged revalidation changes
  // neither scalar, so it never resets `found` or re-announces.
  if (plan && (chosenBefore === null || plan.chosenAt !== chosenBefore
    || plan.kind !== priorKind)) {
    stampWakeSite(live);
  }
  if (plan && plan.announced !== true) {
    plan.announced = true;
    if (plan.kind === 'gate') {
      say(ctx, live, `Running for the ${systemDisplayName(plan.to)} gate.`);
    } else if (plan.kind === 'station') {
      say(ctx, live, 'Running for the station holding lane.');
    } else {
      say(ctx, live, 'No clear lane. Breaking off.');
    }
  }
  return plan;
}

/**
 * The single flee entry point (issue #68). Sets the mode, remembers the
 * threat, commits a refuge, and stamps the truthful wake trail. hail.js
 * capitulation outcomes and the trader/miner panic path all route through
 * here so one plan owns the runner's destination, movement and condition.
 */
export function enterEscapeFlee(ctx, live, threat) {
  const ai = live && live.ai;
  if (!ai) return null;
  ai.mode = 'flee';
  ai.phase = null;
  ai.intent = false;
  if (threat !== undefined) ai.fleeFrom = threat ?? null;
  // planEscapeFor stamps the trail for the choice it commits (including the
  // no-route 'evade' case), so entry needs no second stamp.
  return planEscapeFor(ctx, live);
}

/** Keep the record's snapshot equal to the live hull. Zero allocation. */
function syncEscapeLive(ctx, live) {
  const plan = readEscape(live.record);
  if (!plan) return;
  captureCondition(plan, live.state, live.ai, ctx.world ? ctx.world.time : 0, live.object);
}

/** Role default the hull returns to once an escape resolves. */
function roleModeOf(live) {
  const mode = escapeRoleMode((live.ai && live.ai.role) ?? live.role);
  // The peace outlives the escape: a hull that yielded resumes ambient work,
  // not the fight it already broke off from.
  const st = live.state;
  const ai = live.ai;
  // escapeYielded covers the retained snapshot, which the per-frame sync keeps
  // equal to this ai — including a paid/bluffed peace that sets no flag.
  if ((mode === 'hunt' || mode === 'duel')
    && ((st && st.surrendered === true) || (ai && ai.surrenderDone === true)
      || escapeYielded(readEscape(live.record)))) {
    return 'loiter';
  }
  return mode;
}

/** Turn one phase-machine token into world effects. */
function applyEscapeToken(ctx, live, plan, token) {
  if (!token) return;
  const rec = live.record;
  if (token === 'replan' || token === 'pressed') {
    // 'pressed': the pursuer followed the runner into the holding lane. The
    // hold is not a sanctuary — re-run the real choice, which may commit to a
    // gate, to a different hold, or keep this one if it is still the best leg.
    planEscapeFor(ctx, live);
    return;
  }
  if (token === 'gate-ready') {
    syncEscapeLive(ctx, live);
    const eta = beginEscapeTransit(ctx, rec, rec.system);
    if (eta === null) return; // guard refused: keep holding, no fake transit
    const who = escapePublicIdentity(rec, ctx.world && ctx.world.scanner);
    const dest = systemDisplayName(plan.to);
    ctx.emit('commLine', {
      text: `${who.name} jumped to ${dest} — target lost. Crossing runs about ${eta} s.`,
      from: 'Echo',
    });
    // The lock is released HERE — at the real departure, not at selection or
    // charge — so the player can watch the whole run and understand the loss.
    if (ctx.targets && ctx.targets.current === live) ctx.targets.current = null;
    return;
  }
  if (token === 'sheltered') {
    const who = emitSheltered(ctx, rec, rec.system ?? (ctx.world ? ctx.world.currentSystem : null));
    if (who) ctx.emit('commLine', { text: `${who.name} reached the station holding lane.`, from: 'Echo' });
    return;
  }
  if (token === 'dwell-over') {
    // tickEscape only issues this token when the caller reported NO pressure,
    // so the hold ends because the encounter ended.
    // Pressure gone: ordinary work resumes. The peace/condition snapshot is
    // retained (finishEscape keeps it) — no repair, no fresh hostility — and
    // the lane route is rebuilt around where the hull actually sits, so a
    // later cull cannot teleport it back onto the leg it abandoned.
    syncEscapeLive(ctx, live);
    finishEscape(rec, 'sheltered');
    resumeEscapeRoute(rec, rec.system ?? (ctx.world ? ctx.world.currentSystem : null));
    live.ai.mode = roleModeOf(live);
    live.ai.fleeFrom = null;
    breakOff(live.ai);
  }
}

/**
 * Reveal a disguised Q-ship (wave 31, contract with world.js/hud.js):
 * world.js stamps rec.qship/coverClass/coverName/coverFaction on designated
 * pirate records; hud.js reads rec.revealed for the CONCEALED MOUNTS tell.
 * Fires exactly once per record — rec.revealed is JSON-plain/persisted, the
 * lane saw it, it stays seen — on the first hostile act (updateHunt
 * acquisition) or the first hull/screen scratch. The mesh is rebuilt in the
 * REAL identity in place; shared geometries/materials are never disposed
 * (removeLiveShip precedent — just scene.remove). userData.glow is set by
 * the builder and every consumer looks it up per-call from live.object, so
 * the swap is safe. say() reads state.name — the REAL name, correct at
 * reveal. The milestone is once-EVER, not per ship.
 *
 * Proxy cache invalidation: testNpcHits caches the proxy on live._proxyRx/Ry/Half
 * and only refreshes when _proxyRx is undefined. Swapping the mesh changes
 * userData.proxy; clear all three fields here so the next hit test re-reads from
 * the new hull's proxy, not from the cover mesh.
 */
function revealQship(ctx, live) {
  const rec = live.record;
  if (!rec?.qship || rec.revealed) return;
  rec.revealed = true; // persisted — the lane saw it, it stays seen
  const realRole = rec.role ?? SHIP_CLASSES[rec.classKey]?.role ?? 'trader';
  const object = buildShipMesh(rec.classKey, rec.faction, realRole);
  const visualTurrets = npcVisualTurretCount(rec.classKey, rec.faction, realRole, false);
  if (visualTurrets > 0) {
    syncTurretRig(object, visualTurrets, { classKey: rec.classKey, force: true });
  }
  object.position.copy(live.object.position);
  object.quaternion.copy(live.object.quaternion);
  removeTurretRig(live.object);
  releaseShipAsset(live.object);
  ctx.scene.remove(live.object);
  ctx.scene.add(object);
  live.object = object;
  // Invalidate the per-ship proxy cache (testNpcHits, combat.js). The cache is
  // keyed to the mesh: a cover freighter proxy must not survive the swap to the
  // real cutter hull. Setting _proxyRx back to undefined triggers a fresh read
  // from live.object.userData.proxy on the very next hit test.
  live._proxyRx  = undefined;
  live._proxyRy  = undefined;
  live._proxyHalf = undefined;
  say(ctx, live, 'The manifest lied.');
  if (!ctx.world.milestones.includes('qshipUnmasked')) {
    ctx.world.milestones.push('qshipUnmasked');
    ctx.emit('milestone', { id: 'qshipUnmasked', line: 'The lane wears masks. You saw one come off.' });
  }
}

function shipClassOf(live) {
  const key = live && live.state && live.state.classKey;
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(SHIP_CLASSES, key)
    ? SHIP_CLASSES[key]
    : undefined;
}

function classCruise(cls) {
  return cls && Number.isFinite(cls.cruise) ? cls.cruise : 0;
}

function classBurn(cls) {
  return cls && Number.isFinite(cls.burn) ? cls.burn : 0;
}

function speedCap(live, now = _npcNow) {
  const st = live && live.state;
  const cruise = classCruise(shipClassOf(live));
  const eng = subsystemStatus(st, 'engine');
  const base = eng === 'out' ? cruise * 0.3 : (eng === 'dmg' ? cruise * 0.75 : cruise);
  if (st && Number.isFinite(st.empStallUntil) && now > 0 && now < st.empStallUntil) {
    return base * 0.55;
  }
  return base;
}

/** Collision sphere for bounce/avoid. Prefer scale.maxRadius; else 3. */
function npcRadius(live) {
  if (live && live.role === 'player') return PHY.PLAYER_RADIUS;
  const sc = scaleFor(live.state.classKey);
  if (sc && Number.isFinite(sc.maxRadius) && sc.maxRadius > 0) return sc.maxRadius;
  const p = sc && sc.proxy;
  if (p) {
    const r = Math.hypot(p.rx || 0, p.ry || 0, p.halfLen || 0);
    if (r > 0) return r;
  }
  return 3;
}

function skipAvoidBody(live, body) {
  if (live && live.role === 'player') {
    if (body.kind === 'player') return true;
    if (body.kind === 'gate') return true;
  }
  if (body.kind === 'ship' && body.id === live.id) return true;
  const target = live.ai.target;
  if (target === 'player' && body.kind === 'player') return true;
  if (target && target !== 'player' && body.kind === 'ship' && body.id === target.id) return true;
  const boardPrize = live.ai?.board?.prize;
  if (boardPrize && body.kind === 'ship' && body.id === boardPrize.id) return true;
  return false;
}

function writeGateAxis(body) {
  const axis = body && body.axis;
  let ax;
  let ay;
  let az;
  if (axis && Number.isFinite(axis.x) && Number.isFinite(axis.y) && Number.isFinite(axis.z)) {
    ax = axis.x;
    ay = axis.y;
    az = axis.z;
  } else if (Array.isArray(axis) && axis.length >= 3) {
    ax = axis[0];
    ay = axis[1];
    az = axis[2];
  } else {
    ax = -(body.x || 0);
    ay = -(body.y || 0);
    az = -(body.z || 0);
  }
  const len = Math.hypot(ax, ay, az);
  if (len < 1e-8) {
    _gax = 0;
    _gay = 0;
    _gaz = 1;
    return;
  }
  _gax = ax / len;
  _gay = ay / len;
  _gaz = az / len;
}

function gateTubeR(body) {
  const t = body && body.y0;
  return Number.isFinite(t) && t > 0 ? t : GATE_TUBE_FALLBACK;
}

/** Torus vs gate ring. Bore is empty; tube is solid. */
export function gateProbeHits(px, py, pz, rad, body) {
  if (!body) return false;
  const R = Number.isFinite(body.r) ? body.r : 0;
  const tube = gateTubeR(body);
  const pr = rad > 0 ? rad : 0;
  writeGateAxis(body);
  const dx = px - body.x;
  const dy = py - body.y;
  const dz = pz - body.z;
  const axial = dx * _gax + dy * _gay + dz * _gaz;
  const rx = dx - axial * _gax;
  const ry = dy - axial * _gay;
  const rz = dz - axial * _gaz;
  const rho = Math.hypot(rx, ry, rz);
  return Math.hypot(rho - R, axial) < tube + pr;
}

/** Nearest point on the ring centerline. Writes out. */
function nearestGateRing(px, py, pz, body, out) {
  writeGateAxis(body);
  const R = Number.isFinite(body.r) ? body.r : 0;
  const dx = px - body.x;
  const dy = py - body.y;
  const dz = pz - body.z;
  const axial = dx * _gax + dy * _gay + dz * _gaz;
  let rx = dx - axial * _gax;
  let ry = dy - axial * _gay;
  let rz = dz - axial * _gaz;
  let rho = Math.hypot(rx, ry, rz);
  if (rho < 1e-8) {
    rx = -_gaz;
    ry = 0;
    rz = _gax;
    rho = Math.hypot(rx, ry, rz);
    if (rho < 1e-8) {
      rx = 1;
      ry = 0;
      rz = 0;
      rho = 1;
    }
  }
  const s = R / rho;
  out.x = body.x + rx * s;
  out.y = body.y + ry * s;
  out.z = body.z + rz * s;
  return out;
}

function stationCylHits(px, py, pz, rad, body) {
  let ymin = body.y + body.y0;
  let ymax = body.y + body.y1;
  if (ymin > ymax) {
    const tmp = ymin;
    ymin = ymax;
    ymax = tmp;
  }
  const pr = rad > 0 ? rad : 0;
  if (py < ymin - pr || py > ymax + pr) return false;
  const rr = body.r + pr;
  const dx = px - body.x;
  const dz = pz - body.z;
  return dx * dx + dz * dz < rr * rr;
}

/** 0 none, 1 path/probe, 2 hull already inside the keep-out. */
function stationKeepOutHits(px, py, pz, sx, sy, sz, rad, body) {
  if (stationCylHits(sx, sy, sz, rad, body)) return 2;
  if (stationCylHits(px, py, pz, rad, body)) return 1;
  let ymin = body.y + body.y0;
  let ymax = body.y + body.y1;
  if (ymin > ymax) {
    const tmp = ymin;
    ymin = ymax;
    ymax = tmp;
  }
  const pr = rad > 0 ? rad : 0;
  if (Math.max(sy, py) < ymin - pr || Math.min(sy, py) > ymax + pr) return 0;
  const abx = px - sx;
  const abz = pz - sz;
  const apx = body.x - sx;
  const apz = body.z - sz;
  const ab2 = abx * abx + abz * abz;
  let t = 0;
  if (ab2 > 1e-12) t = (apx * abx + apz * abz) / ab2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = sx + abx * t - body.x;
  const qz = sz + abz * t - body.z;
  const rr = body.r + pr;
  return qx * qx + qz * qz < rr * rr ? 1 : 0;
}

const _avoidOv = { hit: false, nx: 0, ny: 1, nz: 0, overlap: 0 };

function probeHitsBody(px, py, pz, rad, body) {
  if (body.kind === 'station') return stationCylHits(px, py, pz, rad, body);
  if (body.kind === 'station-box') {
    boxOverlap(px, py, pz, rad, body.x, body.y, body.z, body.r, body.y0, body.y1, _avoidOv);
    return _avoidOv.hit;
  }
  if (body.kind === 'station-ring') {
    horizontalRingOverlap(px, py, pz, rad, body.x, body.y, body.z, body.r, body.y0, _avoidOv);
    return _avoidOv.hit;
  }
  if (body.kind === 'gate') return gateProbeHits(px, py, pz, rad, body);
  const rr = body.r + rad;
  const dx = px - body.x;
  const dy = py - body.y;
  const dz = pz - body.z;
  return dx * dx + dy * dy + dz * dz < rr * rr;
}

function addLateralAway(ox, oy, oz, px, py, pz) {
  _away.set(px - ox, py - oy, pz - oz);
  _away.addScaledVector(_fwd, -_away.dot(_fwd));
  if (_away.lengthSq() < 1e-8) {
    _away.crossVectors(_fwd, UP);
    if (_away.lengthSq() < 1e-8) _away.set(1, 0, 0);
  }
  const len = Math.sqrt(_away.lengthSq());
  _v2.addScaledVector(_away, 1 / len);
}

/** Extra heading probe at half lookahead. Station uses path keep-out instead. */
function addMidChordHit(mx, my, mz, rad, body) {
  if (!body || body.kind === 'station') return 0;
  if (!Number.isFinite(mx) || !Number.isFinite(my) || !Number.isFinite(mz)) return 0;
  if (!probeHitsBody(mx, my, mz, rad, body)) return 0;
  if (body.kind === 'gate') {
    nearestGateRing(mx, my, mz, body, _v3);
    addLateralAway(_v3.x, _v3.y, _v3.z, mx, my, mz);
  } else {
    addLateralAway(body.x, body.y, body.z, mx, my, mz);
  }
  return 1;
}

function addStationOutXZ(sx, sz, cx, cz) {
  let ox = sx - cx;
  let oz = sz - cz;
  let len = Math.hypot(ox, oz);
  if (len < 1e-8) {
    ox = -_fwd.x;
    oz = -_fwd.z;
    len = Math.hypot(ox, oz);
    if (len < 1e-8) {
      ox = 1;
      oz = 0;
      len = 1;
    }
  }
  _v2.x += (ox / len) * 2;
  _v2.z += (oz / len) * 2;
}

/**
 * Bias an aim point laterally around the nearest lookahead obstacle.
 * Writes outAim. Does not replace combat / waypoint aims — only adds offset.
 * Optional `bodies` bag: player AP fills its own world; NPC uses module `_bodies`.
 * Non-station kinds also sample half lookahead. Missing mid helper keeps 40 u.
 */
export function applyAvoidBias(live, targetPos, outAim, bodies) {
  outAim.copy(targetPos);
  const bag = bodies || _bodies;
  if (!live) return outAim;
  live.avoidHits = 0;
  if (!bodies && !_phyOn) return outAim;
  const object = live.object;
  if (!object || !object.position) return outAim;
  const pos = object.position;
  _fwd.copy(NEG_Z).applyQuaternion(object.quaternion);
  const look = PHY.AVOID_LOOKAHEAD;
  const px = pos.x + _fwd.x * look;
  const py = pos.y + _fwd.y * look;
  const pz = pos.z + _fwd.z * look;
  const mid = look * 0.5;
  const mx = pos.x + _fwd.x * mid;
  const my = pos.y + _fwd.y * mid;
  const mz = pos.z + _fwd.z * mid;
  const rad = npcRadius(live);
  _v2.set(0, 0, 0);
  let hits = 0;
  let insideStation = false;
  let stationAvoid = false;
  let playerAvoid = false;
  let shipAvoid = false;
  const isNonHostileNpc = live.role !== 'player'
    && live.ai?.target !== 'player'
    && live.ai?.mode !== 'duel'
    && !isShadowRecordId(live.record?.id);
  const n = bag.count;
  const items = bag.items;
  if (!items) return outAim;
  for (let i = 0; i < n; i++) {
    const body = items[i];
    if (!body || skipAvoidBody(live, body)) continue;
    if (body.kind === 'player' && isNonHostileNpc) {
      const playerLook = Math.max(look, rad * 4.5 + 80);
      const bx = body.x - pos.x;
      const by = body.y - pos.y;
      const bz = body.z - pos.z;
      const proj = bx * _fwd.x + by * _fwd.y + bz * _fwd.z;
      const clearR = rad + body.r + 42;
      if (proj > -clearR) {
        const t = Math.max(0, Math.min(playerLook, proj));
        const cx = pos.x + _fwd.x * t;
        const cy = pos.y + _fwd.y * t;
        const cz = pos.z + _fwd.z * t;
        const dx = cx - body.x;
        const dy = cy - body.y;
        const dz = cz - body.z;
        if (dx * dx + dy * dy + dz * dz < clearR * clearR) {
          addLateralAway(body.x, body.y, body.z, cx, cy, cz);
          playerAvoid = true;
          hits += 1;
        }
      }
      continue;
    }
    const drillingInPlace = live.ai?.mode === 'mine'
      && !live.ai?.haul
      && (live.ai.velocity?.lengthSq?.() ?? 0) < 16;
    if (body.kind === 'ship' && !drillingInPlace && live.role !== 'player' && live.ai?.mode !== 'duel' && !isShadowRecordId(live.record?.id)) {
      const targetShip = live.ai?.target;
      const isCombatTarget = targetShip && targetShip !== 'player' && targetShip.object?.position
        && Math.abs(targetShip.object.position.x - body.x) < 1e-3
        && Math.abs(targetShip.object.position.z - body.z) < 1e-3;
      if (!isCombatTarget) {
        const pairR = rad + body.r;
        const shipLook = Math.max(look, pairR * 2.8 + 45);
        const bx = body.x - pos.x;
        const by = body.y - pos.y;
        const bz = body.z - pos.z;
        const proj = bx * _fwd.x + by * _fwd.y + bz * _fwd.z;
        const clearR = pairR + 24;
        if (proj > -clearR * 0.6 && proj < shipLook) {
          const t = Math.max(0, Math.min(shipLook, proj));
          const cx = pos.x + _fwd.x * t;
          const cy = pos.y + _fwd.y * t;
          const cz = pos.z + _fwd.z * t;
          const dx = cx - body.x;
          const dy = cy - body.y;
          const dz = cz - body.z;
          if (dx * dx + dy * dy + dz * dz < clearR * clearR) {
            addLateralAway(body.x, body.y, body.z, cx, cy, cz);
            shipAvoid = true;
            hits += 1;
          }
        }
        continue;
      }
    }
    if (body.kind === 'station') {
      if (body.collider) {
        const stLook = Math.max(look, rad * 4.5 + 95);
        const probeR = rad + 18;
        if (stationMeshColliderOverlap(body.collider, pos.x, pos.y, pos.z, rad + 10, _avoidOv)) {
          insideStation = true;
          stationAvoid = true;
          _v2.x += _avoidOv.nx * 3.0;
          _v2.y += _avoidOv.ny * 3.0;
          _v2.z += _avoidOv.nz * 3.0;
          hits += 1;
        } else {
          const fracs = [0.45, 0.95, 1.55];
          for (let fi = 0; fi < fracs.length; fi++) {
            const d = stLook * fracs[fi];
            const sx = pos.x + _fwd.x * d;
            const sy = pos.y + _fwd.y * d;
            const sz = pos.z + _fwd.z * d;
            if (stationMeshColliderOverlap(body.collider, sx, sy, sz, probeR, _avoidOv)) {
              const weight = fi === 0 ? 2.4 : (fi === 1 ? 1.8 : 1.2);
              stationAvoid = true;
              _v2.x += _avoidOv.nx * weight;
              _v2.y += _avoidOv.ny * weight;
              _v2.z += _avoidOv.nz * weight;
              hits += 1;
              break;
            }
          }
        }
        continue;
      }
      const how = stationKeepOutHits(px, py, pz, pos.x, pos.y, pos.z, rad, body);
      if (!how) continue;
      stationAvoid = true;
      if (how === 2) {
        insideStation = true;
        addStationOutXZ(pos.x, pos.z, body.x, body.z);
      } else {
        addLateralAway(body.x, body.y, body.z, px, py, pz);
      }
      hits += 1;
      continue;
    }
    if (body.kind === 'station-box' || body.kind === 'station-ring') {
      if (probeHitsBody(px, py, pz, rad + 8, body)) {
        _v2.x += _avoidOv.nx * 1.5;
        _v2.y += _avoidOv.ny * 1.5;
        _v2.z += _avoidOv.nz * 1.5;
        hits += 1;
      }
      continue;
    }
    if (probeHitsBody(px, py, pz, rad, body)) {
      if (body.kind === 'gate') {
        nearestGateRing(px, py, pz, body, _v3);
        addLateralAway(_v3.x, _v3.y, _v3.z, px, py, pz);
      } else {
        addLateralAway(body.x, body.y, body.z, px, py, pz);
      }
      hits += 1;
    }
    if (typeof addMidChordHit === 'function') {
      hits += addMidChordHit(mx, my, mz, rad, body);
    }
  }
  if (hits > 0 && _v2.lengthSq() > 1e-8) {
    _v2.normalize();
    if (playerAvoid || shipAvoid || stationAvoid) {
      // Deflect around a local forward horizon so a distant waypoint (e.g.
      // 20,000 u down-lane) never dilutes ship/station avoidance to 0.3 degrees.
      const localDist = Math.min(outAim.distanceTo(pos), Math.max(look, rad * 4.5 + 95));
      const fwdMix = insideStation ? 0.25 : (stationAvoid ? 0.55 : 0.8);
      const latMix = insideStation ? 1.0 : (stationAvoid ? 0.85 : 0.55);
      outAim.copy(pos)
        .addScaledVector(_fwd, localDist * fwdMix)
        .addScaledVector(_v2, Math.max(localDist * latMix, rad + 55));
    } else {
      const gain = insideStation ? look * PHY.AVOID_GAIN * 2 : look * PHY.AVOID_GAIN;
      outAim.addScaledVector(_v2, gain);
    }
  }
  live.avoidHits = hits;
  return outAim;
}

export function appendSunBody(ctx, dest) {
  const bag = dest || _bodies;
  const sun = ctx.config && ctx.config.world && ctx.config.world.sunPosition;
  const sys = ctx.systems && ctx.systems[ctx.world.currentSystem];
  const sunR0 = sys && sys.sunRadius;
  if (!sun || !Number.isFinite(sunR0) || sunR0 <= 0) return;
  if (!Number.isFinite(sun.x) || !Number.isFinite(sun.y) || !Number.isFinite(sun.z)) return;
  const i = bag.count;
  let slot = bag.items[i];
  if (!slot) {
    slot = { kind: '', x: 0, y: 0, z: 0, r: 0, y0: 0, y1: 0, id: 0 };
    bag.items[i] = slot;
  }
  slot.kind = 'sun';
  slot.x = sun.x;
  slot.y = sun.y;
  slot.z = sun.z;
  slot.r = sunR0 * PHY.SUN_HEAT_MULT;
  slot.y0 = 0;
  slot.y1 = 0;
  slot.id = 0;
  bag.count = i + 1;
}

const NPC_CLASS_MASS = Object.freeze({
  light: 1,
  ace: 1,
  cutter: 2.5,
  heavy: 6,
  frigate: 18,
  freighter: 45,
});

function npcClassMass(classKey) {
  return Object.prototype.hasOwnProperty.call(NPC_CLASS_MASS, classKey) ? NPC_CLASS_MASS[classKey] : 1;
}

/** Safety-net slide. Derives vel from last pos; folds bounce vel into heading. */
function bounceLive(ctx, live, dt) {
  const object = live.object;
  const p = object.position;
  const ai = live.ai;
  let vx;
  let vy;
  let vz;
  if (Number.isFinite(ai._px) && dt > 1e-8) {
    vx = (p.x - ai._px) / dt;
    vy = (p.y - ai._py) / dt;
    vz = (p.z - ai._pz) / dt;
  } else if (live.state.disabled || ai.mode === 'drift') {
    vx = ai.driftVel.x;
    vy = ai.driftVel.y;
    vz = ai.driftVel.z;
  } else {
    _fwd.copy(NEG_Z).applyQuaternion(object.quaternion);
    const spd = speedCap(live);
    vx = _fwd.x * spd;
    vy = _fwd.y * spd;
    vz = _fwd.z * spd;
  }
  if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) {
    vx = 0;
    vy = 0;
    vz = 0;
  }
  ai._vx = vx;
  ai._vy = vy;
  ai._vz = vz;
  const moverCollider = (object.userData && object.userData.collider) || live.collider || null;
  resolveMover(p.x, p.y, p.z, vx, vy, vz, npcRadius(live), _bodies, 'ship', live.id, _hit, moverCollider);
  if (_hit.hit && Number.isFinite(_hit.px) && Number.isFinite(_hit.py) && Number.isFinite(_hit.pz)) {
    p.set(_hit.px, _hit.py, _hit.pz);
    let rvx = _hit.vx;
    let rvy = _hit.vy;
    let rvz = _hit.vz;
    if ((_hit.kind === 'station' || _hit.kind === 'ship' || _hit.kind === 'player') && _hit.speed >= 8) {
      const vOut = rvx * _hit.nx + rvy * _hit.ny + rvz * _hit.nz;
      const minBounce = Math.min(28, Math.max(10, _hit.speed * 0.38));
      if (vOut < minBounce) {
        const kick = minBounce - vOut;
        rvx += _hit.nx * kick;
        rvy += _hit.ny * kick;
        rvz += _hit.nz * kick;
      }
    }
    const n = Math.hypot(rvx, rvy, rvz);
    const oldN = Math.hypot(vx, vy, vz);
    const dirChanged = n > 1e-4 && (oldN <= 1e-4 || (vx * rvx + vy * rvy + vz * rvz) < 0.995 * oldN * n);
    if (dirChanged) {
      _v1.set(rvx / n, rvy / n, rvz / n);
      _q.setFromUnitVectors(NEG_Z, _v1);
      if (Number.isFinite(_q.x)) object.quaternion.copy(_q);
    }
    if ((live.state.disabled || ai.mode === 'drift') && Number.isFinite(rvx)) {
      ai.driftVel.set(rvx, rvy, rvz);
    }
    if (_hit.kind === 'player' && ctx?.ship && !ctx.flags?.docked && !ctx.gate?.jumping) {
      const pv = ctx.ship.velocity;
      const relClose = Math.max(
        _hit.speed,
        -((vx - (pv?.x || 0)) * _hit.nx + (vy - (pv?.y || 0)) * _hit.ny + (vz - (pv?.z || 0)) * _hit.nz),
      );
      const pMass = npcClassMass(ctx.player?.classKey || 'light');
      const nMass = npcClassMass(live.state?.classKey || live.record?.classKey || 'light');
      const sumMass = pMass + nMass;
      const playerRecoil = Math.max(0.25, Math.min(1, nMass / sumMass));
      const npcRecoil = Math.max(0.04, Math.min(0.85, pMass / sumMass));
      if (pv && relClose >= 6) {
        const kick = Math.min(38, Math.max(10, relClose * 0.42 * playerRecoil));
        pv.x -= _hit.nx * kick;
        pv.y -= _hit.ny * kick;
        pv.z -= _hit.nz * kick;
        if (ctx.ship.travelState && ctx.ship.travelState !== 'off') {
          clearTravelDrive(ctx, 'hit');
        }
      }
      if (relClose >= PHY.IMPACT_MIN_SPEED) {
        let alreadyHit = false;
        if (ctx.events) {
          for (let ei = 0; ei < ctx.events.length; ei++) {
            if (ctx.events[ei]?.type === 'bodyHit') { alreadyHit = true; break; }
          }
        }
        if (!alreadyHit) {
          ctx.emit('bodyHit', { kind: 'ship', speed: relClose, damage: 0 });
        }
        live._pendingImpact = { speed: relClose, massRatio: npcRecoil, x: p.x, y: p.y, z: p.z };
      }
    } else if ((_hit.kind === 'station' || _hit.kind === 'ship') && _hit.speed >= PHY.IMPACT_MIN_SPEED * 2.2) {
      live._pendingImpact = { speed: _hit.speed, massRatio: 0.7, x: p.x, y: p.y, z: p.z };
    }
  }
  ai._px = p.x;
  ai._py = p.y;
  ai._pz = p.z;
}

function segmentEntersSphere(ax, ay, az, bx, by, bz, cx, cy, cz, r) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const ab2 = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (ab2 > 1e-8) {
    t = ((cx - ax) * abx + (cy - ay) * aby + (cz - az) * abz) / ab2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const px = ax + abx * t - cx;
  const py = ay + aby * t - cy;
  const pz = az + abz * t - cz;
  return px * px + py * py + pz * pz < r * r;
}

function computeStationBypassPoint(pos, gx, gy, gz, stX, stY, stZ, clearR, out) {
  const sx = pos.x - stX;
  const sy = pos.y - stY;
  const sz = pos.z - stZ;
  const stDist = Math.hypot(sx, sy, sz);

  // Inside the +X docking canyon: exit straight down the open +X centerline
  // instead of banking sideways into the canyon walls!
  if (sx > 100 && sx < clearR - 30 && Math.abs(sz) < 190 && Math.abs(sy) < 140) {
    const outX = stX + clearR + 150;
    if (gx < stX + clearR || Math.abs(gz - stZ) > 90 || Math.abs(gy - stY) > 70) {
      return out.set(outX, stY + 14, stZ);
    }
    return null;
  }

  // Inside the mega-station exterior sphere elsewhere: push cleanly outward first.
  if (stDist < clearR) {
    let ux = sx;
    let uy = sy;
    let uz = sz;
    if (stDist > 1e-4) {
      ux /= stDist; uy /= stDist; uz /= stDist;
    } else {
      ux = 1; uy = 0; uz = 0;
    }
    if (Math.abs(uy) < 0.25) {
      uy = uy >= 0 ? 0.35 : -0.35;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
    }
    return out.set(stX + ux * (clearR + 140), stY + uy * (clearR + 140), stZ + uz * (clearR + 140));
  }

  // Outside clearR, chord to destination clips the mega-station: arc smoothly
  // around an outer 3D tangent shoulder strictly outside clearR.
  const usx = sx / stDist;
  const usy = sy / stDist;
  const usz = sz / stDist;
  const gxRel = gx - stX;
  const gyRel = gy - stY;
  const gzRel = gz - stZ;
  const gLen = Math.hypot(gxRel, gyRel, gzRel) || 1;
  const ugx = gxRel / gLen;
  const ugy = gyRel / gLen;
  const ugz = gzRel / gLen;
  const dot = ugx * usx + ugy * usy + ugz * usz;
  let px = ugx - dot * usx;
  let py = ugy - dot * usy;
  let pz = ugz - dot * usz;
  const pLen = Math.hypot(px, py, pz);
  if (pLen >= 0.15) {
    px /= pLen; py /= pLen; pz /= pLen;
  } else {
    // Goal directly behind station: soar smoothly OVER the halo ring.
    px = 0; py = 1; pz = 0;
  }
  const arcR = clearR + 135;
  let cx = usx * 0.45 + px * 0.85;
  let cy = usy * 0.45 + py * 0.85 + 0.24;
  let cz = usz * 0.45 + pz * 0.85;
  const cLen = Math.hypot(cx, cy, cz) || 1;
  cx /= cLen; cy /= cLen; cz /= cLen;
  return out.set(stX + cx * arcR, stY + cy * arcR, stZ + cz * arcR);
}

const _bypassAim = new THREE.Vector3();

/**
 * Frame-only station hold & mega-station canyon-exit / orbital bypass so NPCs
 * leaving or transiting past a mega-station never bank into the dock walls or
 * clip through orbital rings.
 */
function writeFrameHold(live, dest, out) {
  if (!live || !dest || !out) return dest;
  const ai = live.ai;
  if (!ai || live.role === 'player') return dest;
  const bag = _bodies;
  if (!bag || !bag.items || !bag.count) return dest;
  const object = live.object;
  if (!object || !object.position) return dest;
  if (!Number.isFinite(dest.x) || !Number.isFinite(dest.y) || !Number.isFinite(dest.z)) return dest;
  let station = null;
  const n = bag.count;
  for (let i = 0; i < n; i++) {
    const body = bag.items[i];
    if (body && body.kind === 'station') {
      station = body;
      break;
    }
  }
  if (!station) return dest;
  const pos = object.position;
  const rad = npcRadius(live);
  const stOuter = station.collider && station.collider.outerRadius > 0
    ? (station.collider.outerRadius * (station.collider.scale || 1))
    : (PHY.STATION_EXTERIOR_RADIUS || PHY.STATION_CYL_RADIUS);
  const clearR = Math.max(PHY.STATION_EXTERIOR_RADIUS || 0, stOuter + rad + 24);

  // If destination itself sits inside the mega-station superstructure, push it
  // to the clean exterior holding radius first (for route/loiter modes).
  let goal = dest;
  if (ai.mode === 'route' || ai.mode === 'loiter') {
    const dDest = Math.hypot(dest.x - station.x, dest.y - station.y, dest.z - station.z);
    if (dDest < clearR || stationCylHits(dest.x, dest.y, dest.z, rad, station)) {
      if (live.role === 'miner' && typeof minerHoldFromStation === 'function') {
        minerHoldFromStation(station, pos, rad, out);
        goal = out;
      } else if (typeof writeStationHold === 'function') {
        const classKey = live.state && live.state.classKey;
        writeStationHold(out, station, classKey, pos);
        goal = out;
      }
    }
  }

  // Canyon-exit & 3D orbital bypass whenever the ship is inside clearR or its
  // chord to `goal` passes through the mega-station exterior envelope.
  // Skip the wide 135u kick-out when approaching an already-clear exterior hold
  // point (e.g., fencing pirate or docking miner settling on minerHoldFromStation)
  // or when flying radially outward away from the station toward that hold point.
  const stDist = Math.hypot(pos.x - station.x, pos.y - station.y, pos.z - station.z);
  const gdx = goal.x - station.x;
  const gdy = goal.y - station.y;
  const gdz = goal.z - station.z;
  const dGoal = Math.hypot(gdx, gdy, gdz);
  const baseR = Math.max(PHY.STATION_CYL_RADIUS, PHY.STATION_EXTERIOR_RADIUS || 0);
  const goalIsExteriorHold = dGoal >= baseR + rad;
  const distToGoal = Math.hypot(goal.x - pos.x, goal.y - pos.y, goal.z - pos.z);
  const outwardToGoal = goalIsExteriorHold && stDist > 1e-4 && dGoal > stDist
    && ((pos.x - station.x) * gdx + (pos.y - station.y) * gdy + (pos.z - station.z) * gdz) >= 0.85 * stDist * dGoal;
  const innerClearR = Math.max(PHY.STATION_CYL_RADIUS + rad + 24, baseR + rad);
  const settlingAtExteriorHold = goalIsExteriorHold && dGoal > innerClearR && stDist >= innerClearR
    && !segmentEntersSphere(pos.x, pos.y, pos.z, goal.x, goal.y, goal.z, station.x, station.y, station.z, innerClearR);
  if (!outwardToGoal && !settlingAtExteriorHold && (stDist < clearR || segmentEntersSphere(
    pos.x, pos.y, pos.z,
    goal.x, goal.y, goal.z,
    station.x, station.y, station.z, clearR,
  ))) {
    const bp = computeStationBypassPoint(
      pos, goal.x, goal.y, goal.z,
      station.x, station.y, station.z, clearR, _bypassAim,
    );
    if (bp && Number.isFinite(bp.x) && Number.isFinite(bp.y) && Number.isFinite(bp.z)) {
      out.set(bp.x, bp.y, bp.z);
      return out;
    }
  }

  if (goal === out && (!Number.isFinite(out.x) || !Number.isFinite(out.y) || !Number.isFinite(out.z))) {
    return dest;
  }
  return goal;
}

/** Rotate toward target and advance along -Z. Returns distance to target. */
function steer(object, targetPos, speed, turnRate, dt) {
  _v1.subVectors(targetPos, object.position);
  const dist = _v1.length();
  if (dist > 1e-3) {
    _v1.divideScalar(dist);
    _q.setFromUnitVectors(NEG_Z, _v1);
    object.quaternion.rotateTowards(_q, turnRate * dt);
  }
  if (speed > 0) {
    _fwd.copy(NEG_Z).applyQuaternion(object.quaternion);
    object.position.addScaledVector(_fwd, speed * dt);
  }
  return dist;
}

/**
 * `turnRate` is an OPTIONAL override, used only by a station-keeping hull that
 * is pivoting at ~0 forward speed (issue #236's courier end turns). Every
 * existing caller passes four arguments and keeps the ordinary dogfight law.
 */
function steerLive(live, targetPos, speed, dt, turnRate) {
  let dest = targetPos;
  let effSpeed = speed;
  if (_phyOn) {
    dest = writeFrameHold(live, targetPos, _aimAvoid);
    dest = applyAvoidBias(live, dest, _aimAvoid);
    if (live.avoidHits > 0) {
      const cls = live.state?.classKey;
      const creep = SHIP_CLASSES[cls]?.creep ?? 22;
      const dot = facingDot(live.object, dest);
      if (dot < 0.72) effSpeed = Math.min(effSpeed, Math.max(creep, effSpeed * 0.45));
    }
  }
  const aim = dest;
  const engTurnMult = subsystemStatus(live.state, 'engine') === 'dmg' ? 0.75 : 1;
  const useHoverTurn = live.avoidHits > 0 && facingDot(live.object, aim) < 0.65;
  const rate = Number.isFinite(turnRate) && turnRate > 0
    ? turnRate
    : (useHoverTurn
      ? hoverTurnRateFor(live.state.classKey, effSpeed) * engTurnMult
      : turnRateFor(live.state.classKey, effSpeed) * engTurnMult);
  const dist = steer(live.object, aim, effSpeed, rate, dt);
  _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
  const vel = live.ai && live.ai.velocity;
  if (vel && typeof vel.copy === 'function') vel.copy(_fwd).multiplyScalar(effSpeed);
  return dist;
}

// ---------------------------------------------------------------------------
// Departure-lane evacuation (issue #105). station.js owns the berth but owns no
// hull; when its clearance planner refuses a launch because a live pirate/ace
// is parked in the lane, it asks THIS owner to move that hull with the ordinary
// steering and collision machinery. Nothing here teleports anything, fires
// anything, or touches standing, cargo, or a record.
//
// State is transient and per (context, live hull): a WeakMap keyed by the hull
// itself, so a despawned hull's request dies with it and no id is ever reused
// across hulls. The per-context Set only exists so lifecycle resets can sweep;
// it is pruned on every request and every frame.
const LANE_REQ = new WeakMap();   // live hull -> { ctx, system, openedAt, activeUntil, cooldownUntil, tx, ty, tz }
const LANE_CTX = new WeakMap();   // ctx -> Set<live hull>
/** How long one security order steers a hull (s). */
const LANE_CLEAR_SECONDS = 20;
/** Quiet time after an order ends before security will hail that hull again (s). */
const LANE_CLEAR_COOLDOWN = 15;
/** Extra lateral room beyond the checked corridor, so the retry really clears. */
const LANE_CLEAR_MARGIN = 14;
/** Station-keeping radius at the clearance point: inside it, no thrust. */
const LANE_CLEAR_ARRIVE = 10;

function laneSetFor(ctx) {
  let set = LANE_CTX.get(ctx);
  if (!set) {
    set = new Set();
    LANE_CTX.set(ctx, set);
  }
  return set;
}

/**
 * May this hull be ASKED to clear the lane? Active pirate/ace only. A wreck, a
 * dark hull, a hull that already yielded, one already running for a gate, a
 * civilian, a patrol, or a hull that has left ctx.ships is refused — and so is
 * an unrevealed Q-ship, because ordering "the freighter" out of the lane would
 * announce a role the player has not seen through yet.
 */
export function laneClearEligible(ctx, live) {
  if (!live || !live.object || !live.object.position) return false;
  const st = live.state;
  const ai = live.ai;
  if (!st || !ai) return false;
  if (st.destroyed || st.disabled || st.surrendered) return false;
  if (!ai.velocity || typeof ai.velocity.length !== 'function') return false;
  if (ai.mode === 'flee') return false;
  const role = ai.role ?? live.role ?? (live.record && live.record.role);
  if (role !== 'pirate' && role !== 'ace') return false;
  const rec = live.record;
  if (rec && rec.qship === true && rec.revealed !== true) return false;
  const ships = ctx && ctx.ships;
  if (!ships || ships.indexOf(live) < 0) return false;
  return true;
}

/**
 * A stable point off the departure lane: straight out of the corridor, plus a
 * little further from the station. Lateral distance from the lane axis only
 * grows along the path, so the hull never crosses the axis — it cannot fly
 * through the berth, the station, or the parked player to get there.
 */
function laneClearTarget(ctx, live, lane, out) {
  const s = ctx && ctx.station && ctx.station.position;
  if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.z)) return null;
  let dx = lane && lane.dirX;
  let dy = lane && lane.dirY;
  let dz = lane && lane.dirZ;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) return null;
  const dlen = Math.hypot(dx, dy, dz);
  if (!(dlen > 1e-3)) return null;
  dx /= dlen; dy /= dlen; dz /= dlen;

  const p = live.object.position;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return null;
  const vx = p.x - s.x;
  const vy = p.y - s.y;
  const vz = p.z - s.z;
  const axial = vx * dx + vy * dy + vz * dz;
  let ex = vx - axial * dx;
  let ey = vy - axial * dy;
  let ez = vz - axial * dz;
  let perp = Math.hypot(ex, ey, ez);
  if (!(perp > 1e-3)) {
    // Dead on the axis: any perpendicular will do, chosen deterministically.
    ex = Math.abs(dx) < 0.9 ? 1 - dx * dx : -dx * dy;
    ey = Math.abs(dx) < 0.9 ? -dy * dx : 1 - dy * dy;
    ez = Math.abs(dx) < 0.9 ? -dz * dx : -dz * dy;
    perp = Math.hypot(ex, ey, ez);
    if (!(perp > 1e-3)) return null;
  }
  ex /= perp; ey /= perp; ez /= perp;
  const need = PHY.PLAYER_RADIUS + LAUNCH_CORRIDOR_MARGIN + npcRadius(live) + LANE_CLEAR_MARGIN;
  const lateral = Math.max(need - perp, need * 0.5);
  const outward = lateral * 0.5;
  out.set(
    p.x + ex * lateral + dx * outward,
    p.y + ey * lateral + dy * outward,
    p.z + ez * lateral + dz * outward,
  );
  if (!Number.isFinite(out.x) || !Number.isFinite(out.y) || !Number.isFinite(out.z)) return null;
  return out;
}

function laneNow(ctx) {
  const t = ctx && ctx.world && ctx.world.time;
  return Number.isFinite(t) ? t : 0;
}

function laneSystemOf(ctx) {
  const id = ctx && ctx.world && ctx.world.currentSystem;
  return typeof id === 'string' ? id : '';
}

/**
 * Is this request still about the same berth visit, in the same system, on the
 * same clock? A system load rebuilds the field under the hull, and a restored
 * save can move world.time backwards — either way the window an order was
 * measured against no longer exists, so the order ends rather than standing on
 * a stale deadline.
 */
function laneReqLive(ctx, live, req, now) {
  if (!req || req.ctx !== ctx) return false;
  if (req.system !== laneSystemOf(ctx)) return false;
  if (now < req.openedAt) return false; // clock rewound under it
  if (now >= req.cooldownUntil) return false;
  return true;
}

/** Drop requests that expired, lost eligibility, or belong to another life. */
function pruneLaneClearance(ctx, now) {
  const set = LANE_CTX.get(ctx);
  if (!set || set.size === 0) return;
  // The berth is the only thing that asks; once the player is out of it, every
  // order is finished — the same reset a system load or a despawn produces.
  const docked = !!(ctx && ctx.flags && ctx.flags.docked === true);
  for (const live of set) {
    const req = LANE_REQ.get(live);
    const stale = !laneReqLive(ctx, live, req, now) || !docked || !laneClearEligible(ctx, live);
    if (!stale) continue;
    if (req && req.ctx === ctx) LANE_REQ.delete(live);
    set.delete(live);
  }
}

/**
 * Station security asks the blocking hull to clear the departure lane.
 * `lane` is the refused launch plan (its dirX/dirY/dirZ is the real departure
 * radial). Returns { ok, hail }: `ok` means an order is standing right now,
 * `hail` means THIS call opened it, so only one comm line is spoken per order.
 * Repeated launch attempts inside one order, and attempts inside the quiet
 * window after it, never re-hail. Never throws; a refusal simply leaves the
 * player with the plain hold line.
 */
export function requestLaneClearance(ctx, blockerId, lane) {
  const out = { ok: false, hail: false };
  try {
    if (!ctx || !usableId(blockerId)) return out;
    if (!(ctx.flags && ctx.flags.docked === true)) return out;
    const ships = ctx.ships;
    if (!ships) return out;
    let live = null;
    for (let i = 0; i < ships.length; i++) {
      if (ships[i] && ships[i].id === blockerId) { live = ships[i]; break; }
    }
    if (!live || !laneClearEligible(ctx, live)) return out;
    const now = laneNow(ctx);
    pruneLaneClearance(ctx, now);
    const prev = LANE_REQ.get(live);
    if (laneReqLive(ctx, live, prev, now)) {
      if (now < prev.activeUntil) {
        out.ok = true; // already under way — no second hail, no reset
        return out;
      }
      return out; // quiet window: too soon to order the same hull again
    }
    if (!laneClearTarget(ctx, live, lane, _laneAim)) return out;
    LANE_REQ.set(live, {
      ctx,
      system: laneSystemOf(ctx),
      openedAt: now,
      activeUntil: now + LANE_CLEAR_SECONDS,
      cooldownUntil: now + LANE_CLEAR_SECONDS + LANE_CLEAR_COOLDOWN,
      tx: _laneAim.x, ty: _laneAim.y, tz: _laneAim.z,
    });
    laneSetFor(ctx).add(live);
    out.ok = true;
    out.hail = true;
    return out;
  } catch {
    return out;
  }
}

/** True while an order is standing for this hull in this context. */
export function laneClearanceActive(ctx, live) {
  const now = laneNow(ctx);
  const req = LANE_REQ.get(live);
  return laneReqLive(ctx, live, req, now) && now < req.activeUntil;
}

/**
 * One frame of a standing order, in place of this hull's ordinary mode. Returns
 * true when it owned the motion. The hull flies with the same steerLive / bounce
 * path every NPC uses, so obstacles are still obstacles; inside the arrival
 * radius it holds station instead of drifting back across the lane.
 */
function laneClearStep(ctx, live, dt, now) {
  const req = LANE_REQ.get(live);
  if (!laneReqLive(ctx, live, req, now)) return false;
  if (now >= req.activeUntil) return false; // quiet window only; prune removes it
  if (!laneClearEligible(ctx, live)) {
    LANE_REQ.delete(live);
    const set = LANE_CTX.get(ctx);
    if (set) set.delete(live);
    return false;
  }
  _laneAim.set(req.tx, req.ty, req.tz);
  const dist = live.object.position.distanceTo(_laneAim);
  const speed = dist > LANE_CLEAR_ARRIVE ? speedCap(live) * 0.8 : 0;
  // Complying is not fighting: drop the attack phase and the hostile-intent
  // flag for the frames the hull is under orders. No weapon runs here.
  live.ai.phase = null;
  live.ai.intent = false;
  steerLive(live, _laneAim, speed, dt);
  return true;
}

function abeamSign(ai) {
  return Math.sin(ai.weaveSeed) >= 0 ? 1 : -1;
}

/** Writes unit LOS into _toT. Returns distance. */
function losTo(fromPos, targetPos) {
  _toT.subVectors(targetPos, fromPos);
  const dist = _toT.length();
  if (dist > 1e-3) _toT.divideScalar(dist);
  else _toT.set(0, 0, 1);
  return dist;
}

/** Horizontal unit offset from LOS. Writes _v3. */
function setAbeam(sign) {
  _v3.crossVectors(_toT, UP);
  const lenSq = _v3.lengthSq();
  if (lenSq < 1e-6) _v3.set(sign, 0, 0);
  else _v3.multiplyScalar(sign / Math.sqrt(lenSq));
}

/**
 * Defiant / ace combat aim. Writes outAim. Returns ENV_PRESS | ENV_EXTEND | ENV_APPROACH.
 * targetVel may be null. Uses current heading for "past" vs inbound.
 */
function applyCombatEnvelope(object, targetPos, speed, targetVel, sign, outAim) {
  const dist = losTo(object.position, targetPos);
  setAbeam(sign);
  _fwd.copy(NEG_Z).applyQuaternion(object.quaternion);
  let closing = _fwd.dot(_toT) * speed;
  if (targetVel) closing -= targetVel.dot(_toT);
  const extend = dist < ENVELOPE_EXTEND_DIST || (dist < ENVELOPE_CLOSE_DIST && closing > ENVELOPE_CLOSE_RATE);
  if (extend) {
    if (_fwd.dot(_toT) < 0) {
      outAim.copy(targetPos).addScaledVector(_fwd, ENVELOPE_EXTEND_PAST).addScaledVector(_v3, ENVELOPE_EXTEND_ABEAM);
    } else {
      outAim.copy(targetPos).addScaledVector(_v3, ENVELOPE_EXTEND_ABEAM).addScaledVector(_toT, ENVELOPE_EXTEND_PAST);
    }
    return ENV_EXTEND;
  }
  if (dist > ENVELOPE_APPROACH_DIST) {
    outAim.copy(targetPos).addScaledVector(_v3, ENVELOPE_APPROACH_OFFSET);
    return ENV_APPROACH;
  }
  if (dist < ENVELOPE_ABEAM) {
    outAim.copy(targetPos).addScaledVector(_v3, ENVELOPE_ABEAM);
    return ENV_PRESS;
  }
  outAim.copy(targetPos);
  return ENV_PRESS;
}

/** Attack gun-pass: nose on target so FIRE_FACE_DOT can land, then extend. */
function canGunPass(ai, now, dist) {
  if (ai.phase !== 'attack' || ai.demanding) return false;
  if (ai.band === 'bargaining') return false;
  if (now < (ai.gunPassUntil ?? 0)) return true;
  if (now < (ai.fireAt ?? 0)) return false;
  if (dist >= GUN_PASS_MIN && dist < WEAPONS.cannon.range) {
    ai.gunPassUntil = now + GUN_PASS_HOLD;
    return true;
  }
  return false;
}

function facingDot(object, targetPos) {
  _fwd.copy(NEG_Z).applyQuaternion(object.quaternion);
  _toT.subVectors(targetPos, object.position).normalize();
  return _fwd.dot(_toT);
}

function hideMinerBeams() {
  for (let i = 0; i < _minerBeams.length; i++) _minerBeams[i].visible = false;
  _minerBeamCursor = 0;
}

function showMinerBeam(ctx, from, to, reducedMotion) {
  if (reducedMotion) return;
  if (_minerBeamCursor >= MINER_BEAM_MAX) return;
  let line = _minerBeams[_minerBeamCursor];
  if (!line) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    line = new THREE.Line(geo, _minerBeamMat);
    line.name = 'npc-mine-beam';
    line.frustumCulled = false;
    _minerBeams.push(line);
  }
  if (ctx.scene && line.parent !== ctx.scene) ctx.scene.add(line);
  const arr = line.geometry.attributes.position.array;
  arr[0] = from.x; arr[1] = from.y; arr[2] = from.z;
  arr[3] = to.x; arr[4] = to.y; arr[5] = to.z;
  line.geometry.attributes.position.needsUpdate = true;
  line.visible = true;
  _minerBeamCursor++;
}

export function minerLaserForSystem(ctx) {
  const sysId = ctx?.world?.currentSystem;
  const def = typeof sysId === 'string' && Object.hasOwn(SYSTEMS, sysId) ? SYSTEMS[sysId] : null;
  const band = def && Number.isFinite(def.band) ? (def.band | 0) : 0;
  const idx = Math.min(MINING_LASERS.length - 1, Math.max(0, band));
  return MINING_LASERS[idx] ?? MINING_LASERS[0];
}

function nearestSoftRock(ctx, fromPos, maxHardness = 1) {
  const list = ctx.asteroids && ctx.asteroids.list;
  if (!list) return null;
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a || !(a.radius > 0) || (a.hardness ?? 1) > maxHardness) continue;
    if ((a.ore ?? 1) <= 0) continue;
    const p = a.position;
    if (!p) continue;
    const dx = p.x - fromPos.x;
    const dy = p.y - fromPos.y;
    const dz = p.z - fromPos.z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestD) {
      best = a;
      bestD = d;
    }
  }
  return best;
}

function minerHoldPoint(livePos, rockPos, rockRadius, out, range = MINER_RANGE) {
  _v2.subVectors(livePos, rockPos);
  const stand = Math.min(range * 0.88, Math.max(range * 0.62, (rockRadius || 8) + 18));
  const lenSq = _v2.lengthSq();
  if (lenSq < 1e-6) {
    out.copy(rockPos);
    out.x += stand;
    return;
  }
  out.copy(rockPos).addScaledVector(_v2, stand / Math.sqrt(lenSq));
}

function dockMiner(live, now) {
  const rec = live.record;
  if (!rec) return;
  rec.state = 'docked';
  rec.leg = 0;
  rec.legT = 0;
  rec.dir = 1;
  rec.mineHold = false;
  rec.dwellUntil = now + 30 + Math.random() * 30;
}

/** Station hold outside the mega-station exterior. Writes out. Never aims through the pad. */
export function minerHoldFromStation(station, livePos, hullR, out) {
  if (!out || !station) return out;
  const hull = Number.isFinite(hullR) && hullR > 0 ? hullR : 0;
  const baseR = Math.max(PHY.STATION_CYL_RADIUS, PHY.STATION_EXTERIOR_RADIUS || 0);
  const pad = baseR + hull + MINER_HOLD_PAD;
  let ox = 0;
  let oz = 0;
  if (livePos) {
    ox = livePos.x - station.x;
    oz = livePos.z - station.z;
  }
  const len = Math.hypot(ox, oz);
  if (len < 1e-6) {
    ox = 1;
    oz = 0;
  } else {
    ox /= len;
    oz /= len;
  }
  out.x = station.x + ox * pad;
  out.y = Number.isFinite(station.y) ? station.y : 0;
  out.z = station.z + oz * pad;
  return out;
}

function holdApproachPos(live, station, out) {
  const p = live.object.position;
  const dx = p.x - station.x;
  const dz = p.z - station.z;
  if (dx * dx + dz * dz > 1e-8) {
    live.ai._holdOx = dx;
    live.ai._holdOz = dz;
    out.x = p.x;
    out.y = p.y;
    out.z = p.z;
    return out;
  }
  const lx = live.ai._holdOx;
  const lz = live.ai._holdOz;
  if (Number.isFinite(lx) && Number.isFinite(lz) && lx * lx + lz * lz > 1e-8) {
    out.x = station.x + lx;
    out.y = p.y;
    out.z = station.z + lz;
    return out;
  }
  _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
  let hx = -_fwd.x;
  let hz = -_fwd.z;
  if (hx * hx + hz * hz < 1e-8) {
    hx = 1;
    hz = 0;
  }
  out.x = station.x + hx;
  out.y = p.y;
  out.z = station.z + hz;
  return out;
}

function steerMinerHome(ctx, live, dt, now, reducedMotion) {
  const sysPos = SYSTEMS[ctx.world?.currentSystem]?.station?.position;
  const station = Array.isArray(sysPos)
    ? _minerStation.set(sysPos[0], sysPos[1], sysPos[2])
    : (ctx.station?.position ?? ctx.config?.world?.stationPosition);
  if (!station) {
    updateRoute(ctx, live, dt, now, reducedMotion);
    return;
  }
  holdApproachPos(live, station, _v3);
  minerHoldFromStation(station, _v3, npcRadius(live), _aim);
  const pos = live.object.position;
  const holdDist = Math.hypot(pos.x - _aim.x, pos.y - _aim.y, pos.z - _aim.z);
  const cap = speedCap(live);
  const cls = live.state.classKey;
  const creep = SHIP_CLASSES[cls]?.creep ?? 20;
  const dot = facingDot(live.object, _aim);
  let speed = Math.max(creep, Math.min(cap * 0.85, holdDist * 0.7));
  if (dot < 0.65) speed = Math.min(speed, creep);
  steerLive(live, _aim, speed, dt, dot < 0.35 ? hoverTurnRateFor(cls, speed) : undefined);
  if (holdDist < MINER_HOLD_ARRIVE) {
    dockMiner(live, now);
    live.ai.haul = false;
    live.ai.workUntil = 0;
  }
}

function updateMine(ctx, live, dt, now, reducedMotion) {
  const ai = live.ai;
  const rec = live.record;
  if (rec && rec.state === 'docked') return;
  if (rec) rec.cargo ??= [];
  const cargo = rec?.cargo ?? live.state.cargo;
  const pos = live.object.position;

  if (ai.haul) {
    steerMinerHome(ctx, live, dt, now, reducedMotion);
    return;
  }
  if (ai.workUntil > 0 && now >= ai.workUntil && cargoUnitsOf(cargo) >= MINER_CARGO_CAP) {
    ai.haul = true;
    steerMinerHome(ctx, live, dt, now, reducedMotion);
    return;
  }

  const laser = minerLaserForSystem(ctx);
  const range = laser.range;
  const rock = nearestSoftRock(ctx, pos, laser.tier);
  if (!rock) {
    if (cargoUnitsOf(cargo) > 0) {
      ai.haul = true;
      steerMinerHome(ctx, live, dt, now, reducedMotion);
      return;
    }
    updateRoute(ctx, live, dt, now, reducedMotion);
    return;
  }

  const stand = Math.min(range * 0.88, Math.max(range * 0.62, (rock.radius || 8) + 18));
  const dist = pos.distanceTo(rock.position);
  const facing = facingDot(live.object, rock.position);
  const gap = dist - stand;
  const cap = speedCap(live);
  const cls = live.state.classKey;

  if (dist <= range * 1.45) {
    _aim.copy(rock.position);
    let speed = 0;
    if (gap > 2 && facing > 0.55) {
      const align = Math.min(1, (facing - 0.55) / 0.35);
      const brake = Math.min(1, gap / 180);
      speed = cap * 0.7 * brake * align;
      if (gap > 4 && align > 0.5 && speed < 8) speed = 8;
    }
    steerLive(live, _aim, speed, dt, hoverTurnRateFor(cls, speed));
  } else {
    minerHoldPoint(pos, rock.position, rock.radius, _aim, range);
    const creep = SHIP_CLASSES[cls]?.creep ?? 20;
    let speed = Math.min(cap * 0.75, Math.max(creep, gap * 0.6));
    if (facing < 0.65) speed = Math.min(speed, creep);
    steerLive(live, _aim, speed, dt);
  }

  const inRange = dist <= range;
  if (!inRange || facing <= MINER_FACE_DOT) return;

  _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
  _v1.copy(pos).addScaledVector(_fwd, 6);
  const pt = _minePts[_minePtIdx];
  _minePtIdx = (_minePtIdx + 1) % _minePts.length;
  pt.copy(rock.position);
  _v2.subVectors(pos, rock.position);
  if (_v2.lengthSq() > 1e-6) _v2.normalize();
  else _v2.set(0, 1, 0);
  pt.addScaledVector(_v2, rock.radius || 4);
  showMinerBeam(ctx, _v1, pt, reducedMotion);

  if (now >= (ai.fireAt || 0)) {
    ai.fireAt = now + MINER_HIT_INTERVAL;
    // Issue #119: the internal channel is shared with the player's beam
    // (asteroids.js extracts from either), but only the player's cut is a
    // public receipt. The actor tag lets the agent ring drop this row.
    ctx.emit('mineHit', {
      asteroidId: rock.id,
      actor: 'npc',
      point: pt,
      laserTier: laser.tier,
      extractPerSec: Math.min(0.8, laser.extractPerSec * 0.5),
    });
    if (Array.isArray(cargo) && cargoUnitsOf(cargo) < MINER_CARGO_CAP) {
      if (now - (ai.mineAt || 0) >= 2) {
        ai.mineAt = now;
        addMinerOre(cargo, rock.oreKey || 'rawOre', 1);
      }
    } else {
      if (!ai.workUntil) ai.workUntil = now + MINER_WORK_TIME;
      if (now >= ai.workUntil) ai.haul = true;
    }
  }
  if ((rock.ore ?? 1) <= 0 && cargoUnitsOf(cargo) > 0) ai.haul = true;
}

function playerNear(ctx, live, range) {
  const o = ctx.ship.object;
  return !!o && live.object.position.distanceTo(o.position) < range;
}

/** Live faction standing. Missing table, missing faction, or non-finite → 0. */
export function standingOf(ctx, live) {
  const fac = live.record?.faction ?? live.state?.faction;
  const table = ctx.world && ctx.world.reputation;
  const raw = table && fac != null ? table[fac] : 0;
  return Number.isFinite(raw) ? raw : 0;
}

/** Who last damaged this hull. Dead ship refs clear. Instance-only. */
export function lastAttackerOf(live) {
  const ai = live && live.ai;
  if (!ai) return null;
  const a = ai.lastAttacker;
  if (a === 'player' || a === 'npc') return a;
  if (a && a.state && !a.state.destroyed) return a;
  if (a) ai.lastAttacker = null;
  return null;
}

/**
 * Issue #99 — who caused this hull to break, decided at the instant it breaks.
 * The last EFFECTIVE damaging attacker owns the receipt: combat.js stamps
 * lastAttacker only for a hit that really reduced screen/shell/hull/engine, so
 * the stamp alone is the claim — a shell- or engine-only wound counts. Anything
 * else — an NPC gun, an unknown or dead attacker ref — fails closed to 'world'.
 * Reads instance bookkeeping only (lastAttackerOf may clear a dead ref).
 */
export function surrenderCauserOf(live) {
  const attacker = lastAttackerOf(live);
  if (attacker === 'player') return 'player';
  if (playerTermsClaim(live, attacker)) return 'player';
  const ai = live && live.ai;
  const st = live && live.state;
  if (ai && ai.playerSurrendered === true && ((st && st.surrendered === true) || ai.surrenderDone === true)) {
    return 'player';
  }
  return 'world';
}

/**
 * Issue #122 — the demand is authorship. While the player's OWN terms card
 * is open on this hull (ai.termsAt stamped by tryOpenTermsHail, cleared to -1
 * on that hull's hailClosed) the break is the player's to sell, whoever
 * wounded the hull BEFORE the demand. An NPC that lands a hit AFTER the
 * demand opened takes the fight over, exactly as issue #99 defines a lapsed
 * claim: the card refuses 'stale' and the ordinary loop yields to the world.
 * Instance bookkeeping only; nothing here is persisted.
 */
function playerTermsClaim(live, attacker) {
  const ai = live && live.ai;
  const st = live && live.state;
  if (!ai || !st) return false;
  const at = ai.termsAt;
  if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) return false;
  if (attacker === null || attacker === 'player') return true;
  const hitAt = st.lastHitAt;
  return !(typeof hitAt === 'number' && Number.isFinite(hitAt) && hitAt > at);
}

/** Issue #122: drop the player's terms claim on this hull (card closed). */
export function dropTermsClaim(live) {
  if (live && live.ai) live.ai.termsAt = -1;
}

/**
 * Issue #122 — may the player demand terms from this hull right now? A live,
 * intact, unyielded lock at the bargaining or capitulate band inside the same
 * range the NPC-initiated card uses, and not mid-demand itself. Reads the
 * same facts the shared classifier calls 'willing' plus the two ai guards
 * that mean a card is already spoken for.
 */
export function canDemandTerms(ctx, live, range = U.TARGET_RANGE) {
  if (!live || live.lockKind) return false;
  const st = live.state;
  const ai = live.ai;
  if (!st || !ai || !live.object) return false;
  if (st.destroyed || st.disabled || st.surrendered === true || ai.surrenderDone === true) return false;
  if (ai.demanding === true) return false;
  const role = ai.role ?? live.role ?? live.record?.role;
  const fac = live.record?.faction ?? st.faction;
  if (role === 'patrol' && isLawfulPatrolFaction(fac)) return false;
  if (!ctx || !ctx.ships || !ctx.ships.includes(live)) return false;
  if (!ctx.ship || !ctx.ship.object) return false;
  const band = Number.isFinite(st.resolve) ? resolveBand(st.resolve) : '';
  if (band !== 'bargaining' && band !== 'capitulate') return false;
  return playerNear(ctx, live, range);
}

/**
 * Issue #122 — player-initiated terms on the current lock. Emits the SAME
 * surrender-card hailOpened the band transition emits (hail.js rolls the
 * ransom/tribute and admits it through the issue #99 boundary), stamps the
 * claim, and — for a bargaining hull — the same ai.hailed / ai.band the
 * transition opener stamps, so the hull heaves to and no second card can be
 * drawn on the transition. A capitulate-band hull keeps its unsampled band
 * so the ordinary loop can still yield it. Returns the event, or null.
 */
export function tryOpenTermsHail(ctx) {
  const live = ctx && ctx.targets && ctx.targets.current;
  if (!canDemandTerms(ctx, live)) return null;
  const ai = live.ai;
  const now = ctx.world && typeof ctx.world.time === 'number' ? ctx.world.time : 0;
  ai.termsAt = now;
  ai.hailed = true;
  if (resolveBand(live.state.resolve) === 'bargaining') ai.band = 'bargaining';
  say(ctx, live, 'Heard. Name your terms.');
  const ev = { ship: live, intents: intentsFor(ctx, live), line: 'Name your terms.', terms: true };
  ctx.emit('hailOpened', ev);
  return ev;
}

/**
 * Issue #291 — take the yield of a surrendered bounty target: the capture
 * conversion that settles a pirate bounty without the finishing shot. The
 * combat lease refuses a surrendered hull (#265, by design) and the only
 * other supported finish was raw fire the fled hull outruns, so a player-caused
 * yield stranded the bounty. The verb is the HAIL key on the yielded lock —
 * the classifier already names the state ('yielded') and the bracket prints it —
 * and hail.js runs it only when no card opened.
 *
 * Gates, all read live and failing closed: a locked LIVE ship whose encounter
 * state is exactly 'yielded' (disabled outranks yielded to the classifier, so
 * a wreck stays salvage), the player really broke it (surrenderCauserOf, the
 * #99/#122 attribution), in hail range, not destroyed, not mid-derelict
 * (record must still be a live role, never dead/captured/derelict), an
 * ordinary pirate record (a Named Gun and every civilian keep their own
 * lanes, and a live hunt contract's bound quarry keeps #265/#282's kill), and
 * not already captured here (ai.capturedDone latches once per instance).
 *
 * Effects: the hull stops where it is (drift, engines dark — they have struck
 * colors), the record settles 'captured' (the terminal word traffic tows away,
 * world.js never advances, and settlement already treats as an ended quarry),
 * the escape plan is cancelled outright (a captured hull is not running
 * anywhere and must not respawn mid-flee), the crew is left aboard (no pods,
 * no jettison — capture is not a break), and ONE npcSurrendered receipt flies
 * with outcome 'captured', causer 'player'. world.js's surrendered branch
 * flips the record state, records the incident and pays the player-caused
 * milestones; station.js settlement reads that incident. No fear change: the
 * witnessed capitulation (+2) already paid when the hull yielded, and a
 * capture is not a kill — no atrocity, no killedSurrendered, no npcDestroyed.
 * Instance bookkeeping only; nothing new persisted.
 * Returns true when the capture ran, else false (the caller falls through to
 * the ordinary miss feedback).
 */
export function tryCaptureYieldedTarget(ctx) {
  const live = ctx && ctx.targets && ctx.targets.current;
  if (!live || live.lockKind) return false;
  const st = live.state;
  const ai = live.ai;
  const rec = live.record;
  if (!st || !ai || !live.object || st.destroyed) return false;
  if (ai.capturedDone === true) return false;
  if (hailEncounterState(ctx, live) !== 'yielded') return false;
  if (surrenderCauserOf(live) !== 'player') return false;
  if (!ctx.ships || !ctx.ships.includes(live)) return false;
  if (!ctx.ship || !ctx.ship.object) return false;
  if (live.object.position.distanceTo(ctx.ship.object.position) > U.TARGET_RANGE) return false;
  if (!rec || rec.state !== 'enroute') return false; // dead/captured/derelict/inTransit: not ours to take
  // Bounty lane only (issue #291's scope): ordinary pirate targets. A Named
  // Gun keeps the #265/#269 lawful-kill lane — the rivalry ladder answers
  // kills, never a capture — and civilians were never bounty quarries. A hull
  // an ACCEPTED hunt contract binds keeps that contract's lawful-kill path
  // too (#265/#282): the capture must not end a contracted quarry short of
  // its kill. A merely OFFERED hunt row is a posting, not a bind, and never
  // vetoes the bounty lane.
  if ((live.role ?? rec.role) !== 'pirate') return false;
  const jobs = ctx.world.jobs;
  if (Array.isArray(jobs)) {
    // Issue #394: if the player holds an accepted pirate bounty on this reaver,
    // honor the bounty's "confirmation of the kill or capture" terms even if a
    // duplicate hunt row is also accepted. A pure accepted hunt (with no
    // accepted pirate bounty on this reaver) still keeps the #265/#282 kill-only
    // veto.
    const hasAcceptedPirateBounty = jobs.some((j) => j
      && j.kind === 'bounty'
      && j.state === 'accepted'
      && typeof j.id === 'string'
      && j.id.startsWith('bounty-pirate-')
      && j.target === rec.name);
    if (!hasAcceptedPirateBounty) {
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i];
        if (j && j.kind === 'hunt' && j.state === 'accepted' && j.recordId === rec.id) return false;
      }
    }
  }
  ai.capturedDone = true;
  // They strike their colors: dead-stick drift where they sit (the crewPods
  // shape, minus the crew — nobody leaves a captured hull). Engines dark.
  ai.mode = 'drift';
  ai.target = null;
  ai.intent = false;
  ai.phase = null;
  ai.surrenderDone = true;
  ai.playerSurrendered = true;
  st.surrendered = true;
  _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
  ai.driftVel.copy(_fwd).multiplyScalar(3);
  if (ai.velocity) ai.velocity.set(0, 0, 0);
  const glow = live.object.userData.glow;
  if (glow) glow.visible = false;
  cancelEscape(rec); // a captured hull is not running anywhere
  // The receipt carries the capture; world.js's surrendered branch flips the
  // record, writes the incident and pays the player-caused bookkeeping.
  say(ctx, live, 'We yield. She is yours.');
  ctx.emit('npcSurrendered', { ship: live, outcome: 'captured', causer: 'player' });
  return true;
}

/** Latch + read: hull or screen went below max this instantiation. */
export function isScratched(live) {
  const ai = live.ai;
  if (!ai) return false;
  if (ai.scratched) return true;
  const st = live.state;
  if (!st) return false;
  const hullLow = Number.isFinite(st.hull) && Number.isFinite(st.hullMax) && st.hull < st.hullMax;
  const screenLow = Number.isFinite(st.screen) && Number.isFinite(st.screenMax) && st.screen < st.screenMax;
  if (hullLow || screenLow) {
    ai.scratched = true;
    return true;
  }
  return false;
}

/**
 * Whether this hull may lock the player as a hunt target.
 * Traders and miners never. Patrols only if the player scratched them or
 * standing ≤ -10 with the patrol's own faction — and (issue #125) standing
 * law is LOCAL: it bites only in a system that faction holds. A foreign
 * patrol in an old bank (a Veridian heavy in Freehold Drift) can still be
 * provoked by a scratch, but a Marked player's Veridian board does not
 * follow them into Freehold.
 * An NPC scratch does not authorize a player hunt. Pirates/aces remain
 * eligible; interest/retaliation still decide.
 */
function isCivilianRole(role) {
  return role === 'trader' || role === 'miner';
}

/**
 * Issue #125: true when the current system is KNOWN to run another faction's
 * law than `fac`. An unknown system (no def, no faction) is not foreign — the
 * pre-#125 standing rule stands there, so a bare fixture ctx keeps its law.
 */
function foreignLaw(ctx, fac) {
  const sys = ctx?.world?.currentSystem;
  const def = ctx?.systems && sys != null ? ctx.systems[sys] : null;
  const local = def && typeof def.faction === 'string' ? def.faction : null;
  return local !== null && fac != null && fac !== local;
}

// Issue #495 / #496: isLawfulPatrolFaction lives in src/game/piracy-balance.js
// and is re-exported above for backward compatibility.

export function mayHuntPlayer(ctx, live) {
  const role = live?.ai?.role ?? live?.role ?? live?.record?.role;
  if (isCivilianRole(role)) return false;
  if (role === 'patrol') {
    const fac = live?.record?.faction ?? live?.state?.faction;
    if (!foreignLaw(ctx, fac)) {
      if (standingOf(ctx, live) <= HOSTILE_STANDING) return true;
      const fear = Number.isFinite(ctx?.world?.fear) ? ctx.world.fear : 0;
      if (fear >= ECON.fear.lawfulClosesAt && isLawfulPatrolFaction(fac)) return true;
    }
    return isScratched(live) && lastAttackerOf(live) === 'player';
  }
  return role === 'pirate' || role === 'ace';
}

/** One dart after telegraph vs the player (or escalated patrol intercept darts #496). Fail closed: not Unknowable. */
function canNpcDart(ctx, live, now) {
  if (!live?.ai) return false;
  if (isUnknowable(live.state?.faction)) return false;
  const role = live.ai.role;
  if (role === 'pirate' || role === 'ace') {
    return !live.ai.dartSpent;
  }
  if (role === 'patrol') {
    const esc = patrolEscalationProfile(ctx, live, {
      huntingPlayer: live.ai.target === 'player' && mayHuntPlayer(ctx, live),
      warQuarry: isKillContractQuarry(ctx, live.record),
    });
    if (esc.maxDarts <= 0) return false;
    const fired = live.ai.dartsFired ?? 0;
    if (fired >= esc.maxDarts) return false;
    return now >= (live.ai.nextDartAt ?? 0);
  }
  return false;
}

/**
 * Wave 99 Q1 / Wave 101 vsNPC: class-gated turret.
 * Seats via canSeat as shipped (heavy / ace / frigate). Already-hostile via
 * mayHuntPlayer (do not widen). Seat 0, Unknowable, and civilians never.
 * No faction grant.
 */
export function canNpcTurret(ctx, live) {
  if (!live?.ai) return false;
  if (isUnknowable(live.state?.faction)) return false;
  if (!mayHuntPlayer(ctx, live)) return false;
  const classKey = live.record?.classKey ?? live.state?.classKey;
  return canSeat(classKey, 'turret');
}

/** Independent turret clock. Explicit target 'player' or a live NPC. Telegraph/demand stay cold at the caller. */
function tryNpcTurret(ctx, live, now, dist, targetPos) {
  const ai = live.ai;
  if (!ai || !targetPos) return;
  if (ai.phase !== 'attack') return;
  const wpnStatus = subsystemStatus(live.state, 'weapons');
  if (wpnStatus === 'out') return;
  if (!canNpcTurret(ctx, live)) return;
  if (now < (ai.turretFireAt ?? 0)) return;
  if (dist >= WEAPONS.turret.range) return;
  if (facingDot(live.object, targetPos) <= FIRE_FACE_DOT) return;
  const classKey = live.record?.classKey ?? live.state?.classKey;
  const mounts = maxTurretCount(classKey);
  const mountIndex = pickTurretMountForTarget(live.object, mounts, targetPos);
  if (mountIndex < 0) return;
  const tgt = ai.target;
  if (tgt === 'player') {
    const esc = ai.role === 'patrol'
      ? patrolEscalationProfile(ctx, live, {
        huntingPlayer: true,
        warQuarry: isKillContractQuarry(ctx, live.record),
      })
      : null;
    const tInterval = NPC_TURRET_INTERVAL * (esc ? esc.turretRofMult : 1);
    ai.turretFireAt = now + tInterval;
    if (wpnStatus === 'dmg') ai.turretFireAt += tInterval * 0.25;
    ctx.emit('npcFire', { ship: live, weapon: 'turret', target: 'player', mountIndex });
    return;
  }
  // vs already-hostile NPC. Missing / non-object stays off this emit (vsPlayer branch above).
  if (!tgt || typeof tgt !== 'object') return;
  if (!tgt.object || !tgt.state || tgt.state.destroyed) return;
  if (tgt === live) return;
  ai.turretFireAt = now + NPC_TURRET_INTERVAL;
  if (wpnStatus === 'dmg') ai.turretFireAt += NPC_TURRET_INTERVAL * 0.25;
  ctx.emit('npcFire', { ship: live, weapon: 'turret', target: tgt, mountIndex });
}

function hunterRole(other) {
  return other.role ?? other.record?.role;
}

/** Pirate/ace currently working a trader or the player. */
export function hunterHasWork(other, station) {
  const role = hunterRole(other);
  if (role !== 'pirate' && role !== 'ace') return false;
  const ai = other.ai;
  if (!ai) return false;
  if (ai.mode === 'flee' || ai.mode === 'drift') return false;
  const t = ai.target;
  if (!t) return false;
  if (station && other.object && other.object.position.distanceTo(station) < LAW_ZONE_RADIUS) return false;
  if (t === 'player') return ai.intent === true || ai.mode === 'hunt' || ai.mode === 'duel';
  const tRole = t.role ?? t.record?.role;
  return isCivilianRole(tRole) && !t.state?.destroyed;
}

/** First live pirate/ace whose hunt target is this hull. */
export function findHunterOf(ctx, live) {
  const ships = ctx.ships;
  if (!ships) return null;
  for (let i = 0; i < ships.length; i++) {
    const other = ships[i];
    if (!other || other === live || !other.ai) continue;
    const st = other.state;
    if (!st || st.destroyed || st.disabled || st.surrendered) continue;
    const role = hunterRole(other);
    if (role !== 'pirate' && role !== 'ace') continue;
    if (other.ai.target === live) return other;
  }
  return null;
}

/**
 * Issue #123 — is this civilian hull the player's prize right now? Mirrors
 * police-cover's "player fighting" read (a scratch or the current lock) plus
 * the issue #122 terms claim, with the lock only counting while the player
 * is inside PIRACY.contestRange of the hull and not docked. Fails closed on
 * a missing player, hull or lock.
 */
export function playerContests(ctx, live) {
  if (!ctx || !live || !live.ai || !live.state) return false;
  if (!isCivilianRole(live.ai.role ?? live.role ?? live.record?.role)) return false;
  if (lastAttackerOf(live) === 'player') return true;
  const at = live.ai.termsAt;
  if (typeof at === 'number' && Number.isFinite(at) && at >= 0) return true;
  if (ctx.flags && ctx.flags.docked) return false;
  const cur = ctx.targets && ctx.targets.current;
  if (!cur || cur !== live) return false;
  const pObj = ctx.ship && ctx.ship.object;
  if (!pObj || !live.object) return false;
  const d = pObj.position.distanceTo(live.object.position);
  return Number.isFinite(d) && d < PIRACY.contestRange;
}

/** Issue #123 — live pirates/aces (other than `live`) currently working a trader. */
export function countTraderHunters(ctx, live) {
  const ships = ctx && ctx.ships;
  if (!ships) return 0;
  const station = ctx.config && ctx.config.world && ctx.config.world.stationPosition;
  let n = 0;
  for (let i = 0; i < ships.length; i++) {
    const other = ships[i];
    if (!other || other === live || !other.ai) continue;
    const st = other.state;
    if (!st || st.destroyed || st.disabled || st.surrendered) continue;
    if (!hunterHasWork(other, station)) continue;
    if (other.ai.target === 'player') continue;
    n++;
  }
  return n;
}

/**
 * Issue #123 — may this pirate/ace take a NEW trader prize? False once
 * PIRACY.concurrentCap other hunters already work traders in the bubble.
 */
export function huntSlotOpen(ctx, live) {
  return countTraderHunters(ctx, live) < PIRACY.concurrentCap;
}

/** Nearest in-bubble pirate/ace working a trader or the player. */
export function findPirateWork(ctx, live) {
  const ships = ctx.ships;
  if (!ships || !live.object) return null;
  const station = ctx.config && ctx.config.world && ctx.config.world.stationPosition;
  const pos = live.object.position;
  let best = null;
  let bestD = U.ENCOUNTER_BUBBLE;
  for (let i = 0; i < ships.length; i++) {
    const other = ships[i];
    if (!other || other === live || !other.ai || !other.object) continue;
    const st = other.state;
    if (!st || st.destroyed || st.disabled || st.surrendered) continue;
    if (!hunterHasWork(other, station)) continue;
    const d = pos.distanceTo(other.object.position);
    if (d < bestD) {
      best = other;
      bestD = d;
    }
  }
  return best;
}

/** Recent graze or shields still down — not a lasting hull scratch. */
export function traderHitPanic(st, now) {
  if (!st) return false;
  const hitAt = st.lastHitAt;
  if (Number.isFinite(hitAt) && Number.isFinite(now) && now - hitAt >= 0 && now - hitAt <= TRADER_FLEE_HIT) {
    return true;
  }
  return Number.isFinite(st.screen) && Number.isFinite(st.screenMax) && st.screen < st.screenMax;
}

export function tickTraderJob(ctx, live) {
  const ai = live.ai;
  const st = live.state;
  if (!ai || !st || st.surrendered || ai.mode === 'drift') return;
  const hunter = findHunterOf(ctx, live);
  const now = ctx.world && ctx.world.time;
  if (hunter || traderHitPanic(st, now)) {
    if (ai.mode !== 'flee') enterEscapeFlee(ctx, live, hunter || 'player');
    else ai.fleeFrom = hunter || 'player';
    return;
  }
  // Issue #68: an accepted escape takes precedence over ordinary work until
  // it RESOLVES. Panic subsiding no longer snaps a hull that already
  // committed to a gate or the holding lane back onto its old lane route.
  if (escapeActive(live.record)) return;
  if (ai.mode === 'flee') {
    ai.mode = 'route';
    ai.fleeFrom = null;
    breakOff(ai);
  }
}

function cargoUnitsOf(cargo) {
  if (!Array.isArray(cargo)) return 0;
  let n = 0;
  for (let i = 0; i < cargo.length; i++) n += cargo[i].units | 0;
  return n;
}

function addMinerOre(cargo, key, units) {
  if (!Array.isArray(cargo) || units <= 0) return;
  for (let i = 0; i < cargo.length; i++) {
    if (cargo[i].commodity === key) {
      cargo[i].units = (cargo[i].units | 0) + units;
      return;
    }
  }
  cargo.push({ commodity: key, units });
}

export function tickMinerJob(ctx, live) {
  const ai = live.ai;
  const st = live.state;
  if (!ai || !st || st.surrendered || ai.mode === 'drift') return;
  const hunter = findHunterOf(ctx, live);
  const now = ctx.world && ctx.world.time;
  if (hunter || traderHitPanic(st, now)) {
    if (ai.mode !== 'flee') enterEscapeFlee(ctx, live, hunter || 'player');
    else ai.fleeFrom = hunter || 'player';
    return;
  }
  // Issue #68: same precedence as the trader panic path.
  if (escapeActive(live.record)) return;
  if (ai.mode === 'flee') {
    ai.mode = 'mine';
    ai.fleeFrom = null;
    breakOff(ai);
  }
}

function tickPatrolJob(ctx, live) {
  const ai = live.ai;
  const st = live.state;
  if (!ai || !st || st.surrendered || ai.mode === 'drift' || ai.mode === 'flee') return;
  if (mayHuntPlayer(ctx, live) || findPirateWork(ctx, live) || findCoveringWork(ctx, live)) {
    if (ai.mode !== 'hunt') ai.mode = 'hunt';
    return;
  }
  if (ai.mode === 'hunt') {
    ai.mode = 'loiter';
    breakOff(ai);
  }
}

// ---------- resolve & the fear economy (§7.2–7.5) ----------
function updateResolve(ctx, live, now) {
  const st = live.state;
  const ai = live.ai;
  // Consume even when this sample stands down: old combat cannot earn later.
  const scareReceipt = takeScareDamage(live);
  // Issue #99: a hull that has already yielded is done bargaining. Stop after
  // the receipt is spent so a later band change cannot reopen a card on it or
  // re-enter capitulate. The yield's own physical outcome is untouched.
  if (st.surrendered === true || ai.surrenderDone === true) return;
  const previousResolve = st.resolve;
  const hostile = (ai.mode === 'hunt' || ai.mode === 'duel') && ai.intent;
  const threatened = now - st.lastCombatAt < THREAT_MEMORY;
  // resolveBoost lifecycle (wave 30, failed-bluff sting): instance-scoped —
  // unlike the Illyx rematch ladder it is never written to record, so it
  // dies with the live ship on despawn. It lives only while the ship keeps
  // pressing the fight; every stand-down clears it here: intent dropped
  // (flee/drift via capitulate, breakOff, or a hail resolution) or a calm
  // window (paid off, bluffed, tribute, respect). Disabled ships never
  // reach this function — the update loop clears the boost there instead.
  if (!hostile || now < ai.calmUntil) ai.resolveBoost = 0;
  if (!hostile && !threatened) return;
  if (now < ai.calmUntil) return;

  const shieldFrac = (st.screen + st.shell) / (st.screenMax + st.shellMax);
  const defense = shieldFrac * 0.5 + (st.hull / st.hullMax) * 0.35 + (st.engine / st.engineMax) * 0.15;
  let force = 0.5;
  const p = ctx.player;
  if (p) {
    const playerFrac = ((p.screen + p.shell) / (p.screenMax + p.shellMax)) * 0.5 + (p.hull / p.hullMax) * 0.5;
    const ownFrac = shieldFrac * 0.5 + (st.hull / st.hullMax) * 0.5;
    force = clamp01(0.5 + (playerFrac - ownFrac) * 0.5);
  }
  const patrolFac = live.record?.faction ?? st.faction;
  const lawfulPatrol = (ai.role ?? live.role ?? live.record?.role) === 'patrol'
    && isLawfulPatrolFaction(patrolFac);
  // Pirate resolve gets the faction epic's pirateResolveMod as an additive
  // nudge alongside personality (Red Ledger epic stage 3 = -10: they yield
  // sooner). epicEffects is pure — reads ctx.world.epics, writes nothing.
  // Issue #382: lawful faction patrols are law enforcement — immune to player
  // fear intimidation and floored at the shaken band (40) unless bound as an
  // accepted kill-contract quarry (#325/#366).
  st.resolve = computeResolve(
    {
      defense: clamp01(defense),
      force,
      fear: lawfulPatrol ? 0 : clamp01(ctx.world.fear / 100),
      cargoAtStake: clamp01(cargoValueSafe(st.cargo, ctx.world.prices) / 2000),
      doctrine: FACTIONS[st.faction]?.doctrine ?? 0.5,
    },
    ai.role === 'pirate'
      // Wave 9: no Named Guns left, every pirate has heard — additive -5
      // alongside the epic mod while 'rimWithoutGuns' stands.
      ? st.personality + (epicEffects(ctx, live.record?.faction ?? st.faction).pirateResolveMod ?? 0)
        + (ctx.world.milestones.includes('rimWithoutGuns') ? NAMED_GUNS.brokenResolveMod : 0)
      : st.personality,
  );
  // Failed-bluff sting (wave 30): applied AFTER the recompute so this 1s
  // loop can't erase it; capped at 95 like every resolve write. Cleared on
  // the stand-down gate above, so a paid-off or bluffed-into-flight pirate
  // never carries it — one that fights on keeps it for the encounter.
  st.resolve = Math.min(95, st.resolve + (ai.resolveBoost ?? 0));
  if (Number.isFinite(st.resolveShock) && st.resolveShock > 0) {
    st.resolve = Math.max(0, st.resolve - st.resolveShock);
  }
  if (lawfulPatrol && !isKillContractQuarry(ctx, live.record)) {
    st.resolve = Math.max(40, st.resolve);
  }
  const preBand = resolveBand(st.resolve);
  // Issue #366: sustained player damage inside a broken band erodes resolve.
  // The recompute above is a pure function of the instant, so a slow siege
  // (screen/shell recharging between hits) hovers across the 40 line forever
  // and never reaches the capitulate threshold inside a war job's window. The
  // scare receipt is the per-sample damage trail the loop already consumes:
  // a fresh player-caused hit while the hull stands at bargaining or shaken
  // bleeds the sample toward capitulate. The bleed banks across the samples
  // between hits — the 1 Hz loop samples far more often than a siege lands
  // blows — and clears only when the siege has lifted: the hull left the
  // threat window or fought its band back above shaken. The bank is capped
  // and dies with the instance, so nothing persists and no save record
  // gains a field.
  const brokenBand = preBand === 'bargaining' || preBand === 'shaken';
  const freshPlayerDamage = !!scareReceipt?.player && !scareReceipt?.contested;
  if (brokenBand && freshPlayerDamage) {
    ai.siegeErosion = Math.min(
      SIEGE_EROSION_CAP,
      (ai.siegeErosion ?? 0) + SIEGE_EROSION_PER_SEC * RESOLVE_INTERVAL,
    );
    st.resolve = Math.max(0, st.resolve - ai.siegeErosion);
  } else if (!threatened || !brokenBand) {
    ai.siegeErosion = 0;
  }
  if (lawfulPatrol && !isKillContractQuarry(ctx, live.record)) {
    st.resolve = Math.max(40, st.resolve);
  }
  // The post-erosion resolve decides the transition, so an eroded sample can
  // reach capitulate this pass and the branch below yields the hull.
  const band = resolveBand(st.resolve);
  awardFirstScare(ctx, live, previousResolve, scareReceipt, now, THREAT_MEMORY);
  if (band === ai.band) return;
  ai.band = band;
  // Issue #99: proximity is not authorship. A break the player did not cause
  // opens no bargaining card — the hull simply keeps flying, and the capitulate
  // branch below still yields it later without paying anyone.
  // Issue #382: lawful patrols never open bargaining cards to pay ransom.
  if (band === 'bargaining' && !lawfulPatrol && !ai.hailed && !ai.demanding
    && surrenderCauserOf(live) === 'player' && playerNear(ctx, live, U.TARGET_RANGE)) {
    ai.hailed = true;
    say(ctx, live, 'Terms. Name them.');
    ctx.emit('hailOpened', { ship: live, intents: intentsFor(ctx, live), line: 'They are breaking.' });
  } else if (band === 'capitulate') {
    capitulate(ctx, live);
  }
}

function intentsFor(ctx, live) {
  const st = live.state;
  const intents = [];
  // Issue #98: same nonempty-hold gate the salvage card uses, so an empty hold
  // offers no verb. hail.js owns the existing demandCargo resolution.
  if (shipHasCargo(st)) intents.push('demandCargo');
  intents.push('demandRansom');
  if (cargoValueSafe(st.cargo, ctx.world.prices) > 0) intents.push('acceptTribute');
  // Named-ace respect: a feared pilot can ask a Named Gun to stand down.
  if ((live.record?.role ?? live.role) === 'ace' && ctx.world.fear >= 15) intents.push('respect');
  intents.push('letGo', 'keepFiring');
  return intents;
}

/**
 * Demand-hail intents (wave 30): the pirate's opening offer to the player.
 * 'showTeeth' — the hidden-mounts Q-ship bluff — exists only once the player
 * owns concealed mounts (ctx.world.concealedMounts, worker-B contract).
 */
function demandIntentsFor(ctx, live) {
  const intents = ['payTribute'];
  if (ctx.world.concealedMounts === true || resolveMountedFit(ctx)?.concealed === true) intents.push('showTeeth');
  intents.push('refuseFight');
  return intents;
}

function jettison(ctx, live, crewPods) {
  spillShipCargo(ctx, live);
  if (crewPods) spawnShipSurvivor(ctx, live);
}

function survivorSourceOf(live) {
  return lastAttackerOf(live) === 'player' ? 'playerKill' : 'other';
}

/**
 * One escape-pod survivor from a live hull. Unknowables have no conventional
 * crew. A missing faction (dead wreck record) skips. crewPods and destroy
 * share ai.survivorsSpawned so a later kill cannot dump crew twice.
 */
export function spawnShipSurvivor(ctx, live, drift = null) {
  if (!ctx || !live) return null;
  const ai = live.ai;
  if (ai && ai.survivorsSpawned) return null;
  const faction = live.record?.faction ?? live.state?.faction;
  if (!faction || faction === 'unknowables') return null;
  const pos = live.object && live.object.position;
  if (!pos) return null;
  const source = survivorSourceOf(live);
  const name = live.record?.name;
  const spec = { faction, source };
  if (name) spec.name = name;
  _v1.set(
    pos.x + (Math.random() - 0.5) * 6,
    pos.y + (Math.random() - 0.5) * 6,
    pos.z + (Math.random() - 0.5) * 6,
  );
  const pod = spawnSurvivorPod(ctx, _v1, spec, drift);
  if (ai) ai.survivorsSpawned = true;
  return pod;
}

/**
 * True when the live manifest still holds at least one unit.
 *
 * Issue #98: the shared nonempty-hold gate for the salvage card (hail.js, which
 * re-exports it) and the bargaining card's demandCargo verb (intentsFor above).
 * It lives here beside spillShipCargo so npc.js needs no import from hail.js —
 * hail.js already imports npc.js, and the reverse direction would be circular.
 * Units, not market value: a commodity the local market will not price is still
 * cargo the player can scoop.
 */
export function shipHasCargo(st) {
  const cargo = st && st.cargo;
  if (!cargo || cargo.length === 0) return false;
  for (let i = 0; i < cargo.length; i++) {
    if ((cargo[i].units | 0) > 0) return true;
  }
  return false;
}

/**
 * Spill a live ship's remaining manifest as scoopable pods. Empty holds
 * spawn nothing (no fake loot). Returns the number of cargo pods created.
 * Salvage hail and destroy share this so a dump cannot pay twice.
 *
 * Issue #496: optional `yieldFraction` (default 1 = intact surrender/salvage)
 * lets `handleDestroyed` apply `ECON.destroyedCargoYield` ([0.1, 0.4]) to
 * commodity cargo while keeping captive survivor pods intact.
 */
export function spillShipCargo(ctx, live, yieldFraction = 1) {
  const st = live && live.state;
  const cargo = st && st.cargo;
  const pos = live && live.object && live.object.position;
  if (!cargo || !pos) return 0;
  const spiller = spillerOf(live); // issue #151: read once, before the trail moves
  const reducedYield = typeof yieldFraction === 'number' && Number.isFinite(yieldFraction) && yieldFraction < 1;
  let n = 0;
  for (const entry of cargo) {
    const rawUnits = entry && (entry.units | 0);
    if (rawUnits <= 0 || !entry.commodity) continue;
    // Flattening would drop source/originFaction; data pods are a separate roll.
    if (isDataCommodity(entry.commodity)) continue;
    _v1.set(pos.x + (Math.random() - 0.5) * 8, pos.y + (Math.random() - 0.5) * 8, pos.z + (Math.random() - 0.5) * 8);
    // Issue #147: captives aboard a broken pirate go free as survivor pods —
    // the row keeps its faction/source/name so a rescue or a transfer reads
    // them for who they are. A survivor row never becomes a nameless pod.
    if (entry.commodity === 'survivor') {
      const spec = { faction: entry.faction, source: entry.source };
      if (typeof entry.name === 'string' && entry.name.length > 0) spec.name = entry.name;
      const sp = spawnSurvivorPod(ctx, _v1, spec);
      if (sp) n++;
      continue;
    }
    const units = reducedYield ? destroyedCargoSurvivingUnits(rawUnits, yieldFraction) : rawUnits;
    if (units <= 0) continue;
    const pod = spawnPod(ctx, [{ commodity: entry.commodity, units }], _v1);
    if (pod && spiller) pod.spilledBy = spiller;
    n++;
  }
  cargo.length = 0;
  maybeSpawnDataFromWreck(ctx, live);
  return n;
}

/**
 * Issue #151 — the NPC hunter that caused this spill, as its record id, or
 * null. Only a break the WORLD caused is a pirate's to collect: a player
 * causer (a hit, or the issue #122 terms claim) leaves the pods untagged, so
 * a pirate that merely grazed the hull earlier never scoops the player's
 * prize. A bare 'npc' stamp (a dead shooter) names nobody.
 */
function spillerOf(live) {
  if (!live || !live.ai) return null;
  if (surrenderCauserOf(live) === 'player') return null;
  const attacker = lastAttackerOf(live);
  if (!attacker || attacker === 'player' || attacker === 'npc') return null;
  if (hunterRole(attacker) !== 'pirate') return null;
  const id = attacker.record && attacker.record.id;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/**
 * Issue #488: does an automatic combat capitulation raise pirate fear?
 * Only a player-caused break on a hull NOT bound to an accepted lawful
 * kill contract (hunt, bounty, war) raises fear — fulfilling an accepted
 * faction kill contract is lawful work, not piracy. Deliberate extortion
 * verbs (hail.js demandCargo / demandRansom) keep their own fear bumps.
 */
export function capitulationBumpsFear(ctx, live, causer) {
  if (causer !== 'player' || !live || typeof live !== 'object') return false;
  return !isKillContractQuarry(ctx, live.record);
}

function capitulate(ctx, live) {
  const st = live.state;
  const ai = live.ai;
  if (ai.surrenderDone) return;
  ai.surrenderDone = true;
  st.surrendered = true;
  ai.phase = null;
  ai.intent = false;
  ai.target = null;

  // Issue #99: read the attribution ONCE, before the outcome below spills
  // cargo or starts a flee that would move the trail. The yield is
  // unconditional; the causer only decides whether anyone is owed for it.
  const causer = surrenderCauserOf(live);
  ai.playerSurrendered = causer === 'player';

  // §7.5: critical hull → crew pods; intact cargo → jettison; pirates/aces run.
  let outcome;
  if (st.hull / st.hullMax < 0.4) outcome = 'crewPods';
  else if (st.cargo.length > 0) outcome = 'jettison';
  else if (ai.role === 'pirate' || ai.role === 'ace') outcome = 'flee';
  else outcome = 'cutEngines';

  const glow = live.object.userData.glow;
  let prize = null;
  if (outcome === 'jettison' || outcome === 'crewPods') {
    jettison(ctx, live, outcome === 'crewPods');
    // The seed is a reward for breaking a beautiful hull yourself, so it rides
    // the same event-time attribution as the fear and the receipt below.
    if (causer === 'player') maybeGrantPirateSeed(ctx, live);
  }
  if (outcome === 'crewPods') {
    // The crew is gone: nobody is left to fly the hull. It goes dead-stick
    // (the derelict the companion issue #148 claims and folds away).
    ai.mode = 'drift';
    _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
    ai.driftVel.copy(_fwd).multiplyScalar(8); // dead-stick drift
    glow.visible = false; // engines cut
    say(ctx, live, 'Abandoning ship.');
    // Issue #148: the record becomes the derelict — claimable by the player
    // (recovery board) or a salvager, and folded away unclaimed at 30 min.
    markDerelict(ctx, live, 'crewPods');
  } else if ((prize = prizeChoiceFor(ctx, live, outcome, causer)) && prize.choice !== 'cargo') {
    // Issue #147: the NPC pirate that broke this hull wants more than the
    // cargo. The trader heaves to instead of running; the pirate closes and
    // boards (updateBoarding). Cargo already spilled above, tagged for the
    // #151 scoop the pirate opens once the boarding is done.
    heaveTo(ctx, live, prize.hunter, prize.choice);
  } else {
    // Issue #146: every yield that KEEPS its crew runs. A trader that dumped
    // its hold (jettison) or had nothing to dump (cutEngines) used to park in
    // 'drift' with a live crew, engines dark, until traffic needed the slot;
    // players saw dark hulls parked for a long time. It now takes the same
    // door the break-off ('flee') does — issue #68: pick a real refuge, stamp
    // the truthful trail, fly there, shelter. The receipt below still carries
    // the physical outcome word, and a yielded hull never bargains again.
    say(ctx, live, outcome === 'flee' ? 'Breaking off.' : outcome === 'jettison' ? 'Cargo loose.' : 'We yield.');
    // Run from whoever broke the hull. An NPC-broken trader carries its
    // pirate's live handle as lastAttacker; when the stamp is only the bare
    // 'npc' word, the hunter still working this hull is the threat. The
    // player is the fallback only when nothing else is known.
    const attacker = lastAttackerOf(live);
    const hunter = attacker && attacker !== 'npc' ? null : findHunterOf(ctx, live);
    const from = ai.fleeFrom ?? (attacker && attacker !== 'npc' ? attacker : (hunter ?? 'player'));
    enterEscapeFlee(ctx, live, from);
  }
  // Issue #99: fear is the player's reputation, so it is paid only for a break
  // the player caused. The receipt carries the same verdict so world.js and
  // station.js never re-derive it from a trail that has since moved on.
  // Issue #488: automatic combat capitulation on an accepted lawful
  // kill-contract quarry (hunt, bounty, war) does not raise pirate fear.
  if (capitulationBumpsFear(ctx, live, causer)) bumpFear(ctx, ECON.fear.capitulation); // witnessed capitulation +2
  const receipt = { ship: live, outcome, causer };
  if (prize && prize.choice !== 'cargo') receipt.boarding = prize.choice; // issue #147: additive
  ctx.emit('npcSurrendered', receipt);
}

// ---------- issue #147: a pirate may claim the crew and the hull ----------
/**
 * The live NPC pirate that broke this hull, or null. Only a WORLD-caused
 * break with its crew aboard (jettison / cutEngines) is a pirate's to board:
 * a player causer keeps the #99 rule (the player's prize is the player's),
 * a crewPods break has no crew left to take, and an ace takes no prizes.
 */
function prizeHunterOf(ctx, live, outcome, causer) {
  if (causer !== 'world') return null;
  if (outcome !== 'jettison' && outcome !== 'cutEngines') return null;
  if (!isCivilianRole(live.ai.role)) return null;
  const attacker = lastAttackerOf(live);
  const hunter = attacker && attacker !== 'player' && attacker !== 'npc' ? attacker : findHunterOf(ctx, live);
  if (!hunter || hunter === live || !hunter.ai || !hunter.record || !hunter.object) return null;
  if (hunterRole(hunter) !== 'pirate') return null;
  const st = hunter.state;
  if (!st || st.destroyed || st.disabled || st.surrendered) return null;
  if (hunter.ai.board || hunter.ai.mode === 'flee' || hunter.ai.mode === 'drift') return null;
  if (!ctx.ships.includes(hunter)) return null;
  return hunter;
}

/** Roll the hunter's choice for this yield: { hunter, choice } or null. */
function prizeChoiceFor(ctx, live, outcome, causer) {
  const hunter = prizeHunterOf(ctx, live, outcome, causer);
  if (!hunter) return null;
  if (!prizeEligible(ctx, live.record)) return { hunter, choice: 'cargo' };
  const choice = rollPrizeChoice(hunter.record, {
    captiveRoom: holdFree(hunter.state.classKey, hunter.state.cargo) > 0,
  });
  return { hunter, choice };
}

/**
 * The trader heaves to for its boarder: engines dark, a creeping coast,
 * held (instance-only ai.heldBy) for the pirate whose ai.board names it.
 * Nothing persists: a cull or a save mid-boarding drops the boarding and the
 * trader comes back the enroute hull its record says it is.
 */
function heaveTo(ctx, live, hunter, choice) {
  const ai = live.ai;
  const now = ctx.world.time;
  ai.mode = 'drift';
  // Hove to: engines dark with a little way still on, so the hull clears its
  // own spill while the boarder closes (a pod inside the hull's avoidance
  // sphere is one no steering NPC can reach).
  _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
  ai.driftVel.copy(_fwd).multiplyScalar(3);
  if (ai.velocity) ai.velocity.set(0, 0, 0);
  const glow = live.object.userData.glow;
  if (glow) glow.visible = false;
  ai.heldBy = hunter;
  ai.heldSince = now;
  say(ctx, live, 'Heaving to. Do not fire.');
  breakOff(hunter.ai);
  hunter.ai.scoop = null;
  hunter.ai.board = { prize: live, choice, since: now, holdAt: 0 };
  // The boarder's line reads its trade: a slaver names the crew, a prize-crew
  // captain names the hull, a cargo raider that boards anyway sounds it out.
  const taste = tasteOf(hunter.record);
  say(ctx, hunter, choice === 'hull'
    ? (taste === 'hull' ? 'Stand by to be boarded. Prize crew coming across — she is ours.' : 'Stand by to be boarded. We are taking her.')
    : (taste === 'crew' ? 'Stand by to be boarded. Your crew comes with us.' : 'Stand by to be boarded.'));
}

/** Release a heaved-to trader: it runs for a refuge (issue #146) from its boarder. */
function releaseHeld(ctx, live, threat) {
  const ai = live.ai;
  if (!ai || !ai.heldBy) return;
  const from = threat ?? (ctx.ships.includes(ai.heldBy) && !ai.heldBy.state.destroyed ? ai.heldBy : null);
  ai.heldBy = null;
  ai.heldSince = 0;
  enterEscapeFlee(ctx, live, from ?? 'player');
}

/**
 * Per-frame for a heaved-to trader (npc.js drift case): its boarder is gone,
 * dead, dark, or no longer boarding it, or the wait ran out — nobody is
 * coming, so it runs.
 */
function tickHeld(ctx, live, now) {
  const ai = live.ai;
  const h = ai.heldBy;
  if (!h) return;
  const gone = !ctx.ships.includes(h) || !h.state || h.state.destroyed || h.state.disabled || h.state.surrendered
    || !h.ai || !h.ai.board || h.ai.board.prize !== live;
  if (gone || now - ai.heldSince > PRIZE.heaveSeconds) releaseHeld(ctx, live, null);
}

/** Is the boarding still undisturbed? Any hit on either hull, or the player contesting the prize, ends it. */
function boardingIntact(ctx, live, board) {
  const prize = board.prize;
  if (!prize || !ctx.ships.includes(prize) || !prize.state || prize.state.destroyed) return false;
  if (!prize.ai || prize.ai.heldBy !== live) return false;
  if (live.state.lastHitAt > board.since) return false;
  // The boarder's own bolts still in flight at the yield are not a disturbance.
  if (prize.state.lastHitAt > board.since && lastAttackerOf(prize) !== live) return false;
  if (playerContests(ctx, prize)) return false; // issue #123: the player is on this hull — it is theirs
  return true;
}

/** Break the boarding off. The trader keeps its crew and runs (issue #146). */
function endBoarding(ctx, live, why) {
  const ai = live.ai;
  const board = ai.board;
  ai.board = null;
  if (!board) return;
  const prize = board.prize;
  if (prize && prize.ai && prize.ai.heldBy === live) {
    say(ctx, live, 'Boarding off.');
    releaseHeld(ctx, prize, why === 'player' ? 'player' : live);
  }
}

/**
 * The boarding itself: close to PRIZE.boardRange of the heaved-to hull, hold
 * there boardSeconds, then take what was chosen. Crew: ONE captives row on
 * this pirate's manifest; the hull is a derelict (#148, 'crewTaken'). Hull:
 * the captives too, and the trader record ends 'captured' — the hull leaves
 * the lane by traffic's despawn pass and rides rec.prize to the fence.
 * Returns true while the boarding owns the hull's motion this frame.
 */
function updateBoarding(ctx, live, dt, now) {
  const ai = live.ai;
  const board = ai.board;
  if (!board) return false;
  if (ai.target || !boardingIntact(ctx, live, board)) {
    endBoarding(ctx, live, ai.target === 'player' || lastAttackerOf(live) === 'player' ? 'player' : 'disturbed');
    return false;
  }
  const prize = board.prize;
  const pos = live.object.position;
  const dist = pos.distanceTo(prize.object.position);
  // Contact-relative: the bounce keeps two hulls a radius apart each, so the
  // boarding range is a margin above touching, not an absolute figure.
  const need = npcRadius(live) + npcRadius(prize) + PRIZE.boardRange;
  const cap = speedCap(live);
  const creep = SHIP_CLASSES[live.state.classKey]?.creep ?? cap * 0.25;
  const closeToPrize = (spd) => {
    const rate = turnRateFor(live.state.classKey, spd);
    steer(live.object, prize.object.position, spd, rate, dt);
    _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
    if (ai.velocity && typeof ai.velocity.copy === 'function') ai.velocity.copy(_fwd).multiplyScalar(spd);
  };
  if (dist >= need) {
    // Inside the freighter's avoidance bubble, steerLive's applyAvoidBias repels
    // the boarder away from the very hull it is trying to board; steer directly
    // on the final close (bounceLive still enforces physical hull separation).
    const spd = Math.max(creep, Math.min(cap * 0.8, dist * 0.5));
    if (dist < need + PHY.AVOID_LOOKAHEAD) closeToPrize(spd);
    else steerLive(live, prize.object.position, spd, dt);
    return true;
  }
  // Alongside: keep station (a nudge from the bounce or a passing hull is
  // crept back in), otherwise dead still while the party crosses.
  if (dist > need - 8) closeToPrize(creep * 0.5);
  else if (ai.velocity) ai.velocity.set(0, 0, 0);
  if (!board.holdAt) board.holdAt = now;
  if (now - board.holdAt < PRIZE.boardSeconds) return true;
  completeBoarding(ctx, live, prize, board.choice, now);
  return true;
}

function completeBoarding(ctx, live, prize, choice, now) {
  const ai = live.ai;
  ai.board = null;
  const rec = prize.record;
  const pAi = prize.ai;
  pAi.heldBy = null;
  pAi.heldSince = 0;
  // The crew: one survivor row, merged like a scooped pod so a second
  // boarding of the same faction stacks. No room → the crew stays put.
  let captives = 0;
  const row = captivesRowFor(rec);
  if (row && holdFree(live.state.classKey, live.state.cargo) >= row.units) {
    mergePodContents(live.state.cargo, [row]);
    captives = row.units;
  }
  pAi.survivorsSpawned = true; // the crew is gone: a later kill dumps no pods
  const name = rec.name ?? prize.state.name ?? 'the hull';
  let taken = choice;
  if (choice === 'hull' && takePrizeHull(live.record, rec, now, ctx.world.currentSystem)) {
    cancelEscape(rec);
    if (Array.isArray(rec.cargo)) rec.cargo.length = 0;
    say(ctx, live, `Prize crew aboard ${name}. Taking her in.`);
  } else {
    taken = captives > 0 ? 'crew' : 'cargo';
    if (captives > 0) say(ctx, live, `Crew off ${name}. She is nobody's now.`);
    // Crew gone, hull left: the derelict (issue #148) — claimable, foldable.
    if (!markDerelict(ctx, prize, 'crewTaken')) releaseHeld(ctx, prize, live);
  }
  ctx.emit('npcPrizeTaken', {
    ship: live, prize, targetId: rec.id ?? null, targetName: name, choice: taken, captives, causer: 'world',
  });
  // Then the #151 loop: the spill it tagged is still out there.
  beginScoop(ctx, live, now);
  if (!ai.scoop && !ai.fence && (holdHeavy(live.state.classKey, live.state.cargo) || owesPrizeFence(live.record))) {
    ai.fence = { since: now, holdAt: 0 };
  }
}

// ---------- movement modes ----------
function updateRoute(ctx, live, dt, now, reducedMotion) {
  const ai = live.ai;
  let cap = speedCap(live);
  // Issue #236: a bound shadow courier keeps a mission-local cruise cap no
  // faster than the starter light hull's sustainable speed, so a new pilot can
  // always hold the observation band with ordinary throttle and match-speed.
  // Nothing else about its flight changes, and an unbound hull is untouched.
  const shadowBound = shadowOwnedRecord(ctx, live.record);
  if (shadowBound && cap > COURIER_SHADOW.cruiseCap) cap = COURIER_SHADOW.cruiseCap;
  const glow = live.object.userData.glow;
  const wp = ai.waypoints?.[ai.wp] ?? ai.waypoints?.[0];
  if (!wp) return;
  let speed = cap * 0.85;
  _aim.copy(wp);
  if (ai.band === 'bargaining') {
    speed = cap * 0.12; // holding, waiting on the hail
    glow.scale.setScalar(0.8);
  } else if (ai.band === 'shaken') {
    // wider evasion + power waver (§7.3)
    _v2.subVectors(wp, live.object.position);
    if (_v2.lengthSq() < 1e-6) _v2.set(0, 0, 1);
    else _v2.normalize();
    _v3.crossVectors(_v2, UP);
    if (_v3.lengthSq() < 1e-6) _v3.set(1, 0, 0);
    else _v3.normalize();
    _aim.addScaledVector(_v3, Math.sin(now * 2.1 + ai.weaveSeed) * 40);
    speed = cap * (0.85 + 0.15 * Math.sin(now * 5 + ai.weaveSeed));
    glow.scale.setScalar(reducedMotion ? 1 : 1 + 0.45 * Math.sin(now * 8 + ai.weaveSeed));
  } else {
    glow.scale.setScalar(1);
  }
  // Issue #236 end turns: an ordinary route reversal is a 200 u radius arc,
  // which would carry the courier's hull far outside the frozen 50 u motion
  // corridor and pause the mission for most of every lap. A BOUND courier
  // holds station instead and pivots on the existing hover/station-keep rate
  // until it is pointed at the next waypoint, then flies the leg normally.
  // Nothing is teleported, no global flight law changes, and an unbound hull
  // never reaches this branch.
  let turnOverride;
  if (shadowBound) {
    _v2.subVectors(_aim, live.object.position);
    if (_v2.lengthSq() > 1e-6) {
      _v2.normalize();
      _v3.copy(NEG_Z).applyQuaternion(live.object.quaternion);
      let dot = _v3.dot(_v2);
      if (dot > 1) dot = 1;
      else if (dot < -1) dot = -1;
      if (Math.acos(dot) > COURIER_SHADOW.turnHoldAngle) {
        speed = 0;
        turnOverride = hoverTurnRateFor(live.state.classKey, 0);
      }
    }
  } else if (ai.band !== 'bargaining' && ai.band !== 'shaken') {
    const cls = live.state.classKey;
    const distToWp = live.object.position.distanceTo(_aim);
    const dot = facingDot(live.object, _aim);
    const creep = SHIP_CLASSES[cls]?.creep ?? 18;
    const turnR = TURN_MIN_RADIUS[cls] ?? 120;
    const brakeDist = Math.max(90, turnR * 0.9);
    if (distToWp < brakeDist) {
      speed = Math.max(creep, speed * (distToWp / brakeDist));
    }
    if (dot < 0.7) {
      const turnFrac = Math.max(0, (dot + 0.2) / 0.9);
      speed = Math.min(speed, Math.max(creep * 0.5, speed * turnFrac));
    }
    if (dot < 0.35) turnOverride = hoverTurnRateFor(cls, speed);
  }
  const dist = steerLive(live, _aim, speed, dt, turnOverride);
  const baseArrive = shadowBound ? 25 : Math.max(42, npcRadius(live) * 1.8);
  const arriveDist = !shadowBound && live.avoidHits > 0 ? baseArrive * 1.8 : baseArrive;
  if (dist < arriveDist) ai.wp = (ai.wp + 1) % ai.waypoints.length;
}

function updateLoiter(live, dt) {
  const ai = live.ai;
  const wp = ai.waypoints?.[ai.wp] ?? ai.waypoints?.[0];
  if (!wp) return;
  const cap = speedCap(live);
  const distToWp = live.object.position.distanceTo(wp);
  const dot = facingDot(live.object, wp);
  const cls = live.state.classKey;
  const creep = SHIP_CLASSES[cls]?.creep ?? 20;
  let speed = cap * 0.60;
  if (distToWp < 140) speed = Math.max(creep, speed * (distToWp / 140));
  if (dot < 0.75) {
    const turnFrac = Math.max(0.15, (dot + 0.1) / 0.85);
    speed = Math.min(speed, Math.max(creep * 0.6, speed * turnFrac));
  }
  const turnOverride = dot < 0.35 ? hoverTurnRateFor(cls, speed) : undefined;
  const dist = steerLive(live, wp, speed, dt, turnOverride);
  if (dist < 45) ai.wp = (ai.wp + 1) % ai.waypoints.length;
}

function breakOff(ai) {
  ai.target = null;
  ai.phase = null;
  ai.intent = false;
}

export function setTarget(ai, target) {
  if (target === 'player' && isCivilianRole(ai.role)) return;
  ai.target = target;
  ai.phase = null;
  ai.intent = false;
}

function engageTarget(ctx, live, dt, now, targetPos, reducedMotion) {
  const ai = live.ai;
  const glow = live.object.userData.glow;
  if (!ai.phase) {
    ai.phase = 'telegraph';
    ai.phaseStart = now;
    ai.commSent = false;
    ai.dartSpent = false;
    ai.dartsFired = 0;
    ai.nextDartAt = 0;
  }
  ai.intent = ai.target === 'player';
  const dist = live.object.position.distanceTo(targetPos);
  const cap = speedCap(live);
  let speed = cap;
  _aim.copy(targetPos);

  const shaken = ai.band === 'shaken' || (ai.band === 'bargaining' && ai.hailed);
  if ((ai.band === 'bargaining' && !ai.hailed) || ai.demanding) {
    // mid-offer / demand hail open (wave 30): hold position, weapons cold
    speed = cap * 0.15;
    glow.scale.setScalar(0.7);
  } else if (shaken) {
    // wider evasion + visible power waver (§7.3)
    _v2.subVectors(targetPos, live.object.position);
    if (_v2.lengthSq() < 1e-6) _v2.set(0, 0, 1);
    else _v2.normalize();
    _v3.crossVectors(_v2, UP);
    if (_v3.lengthSq() < 1e-6) _v3.set(1, 0, 0);
    else _v3.normalize();
    _aim.addScaledVector(_v3, Math.sin(now * 2.2 + ai.weaveSeed) * 70).addScaledVector(UP, Math.cos(now * 1.7 + ai.weaveSeed) * 35);
    speed = cap * (0.8 + 0.2 * Math.sin(now * 5 + ai.weaveSeed));
    glow.scale.setScalar(reducedMotion ? 1 : 1 + 0.5 * Math.sin(now * 9 + ai.weaveSeed));
  } else if (ai.phase === 'telegraph') {
    // Warning: face the target. Creep in; do not ram. The first attack
    // shot needs FIRE_FACE_DOT after the 3 s freeze-after-demand.
    _aim.copy(targetPos);
    speed = dist > TELEGRAPH_HOLD ? cap * 0.35 : cap * 0.12;
  } else {
    // defiant: offset approach, abeam press, extend on close/high closure.
    const targetVel = ai.target === 'player' ? ctx.ship?.velocity : (ai.target?.ai?.velocity ?? null);
    const mode = applyCombatEnvelope(live.object, targetPos, cap, targetVel, abeamSign(ai), _aim);
    speed = mode === ENV_EXTEND ? cap * 0.70 : cap;
    if (
      ai.target !== 'player' &&
      ai.phase === 'attack' &&
      dist > 450 &&
      ai.target?.ai?.mode === 'flee' &&
      subsystemStatus(live.state, 'engine') !== 'out'
    ) {
      speed = Math.min(classBurn(shipClassOf(live)), cap * 1.15);
    }
    glow.scale.setScalar(1.3);
  }
  if (canGunPass(ai, now, dist)) {
    _aim.copy(targetPos);
    if (ai.target !== 'player') {
      const tVel = ai.target?.ai?.velocity;
      if (tVel) {
        const leadT = Math.min(0.55, dist / WEAPONS.cannon.speed);
        _aim.addScaledVector(tVel, leadT);
      }
    }
    if (speed > cap * 0.45) speed = cap * 0.45;
  }
  steerLive(live, _aim, speed, dt);

  if (ai.phase === 'telegraph') {
    if (ai.demanding) {
      ai.phaseStart = now; // demand hold: telegraph stays frozen, weapons cold
      return;
    }
    if (!ai.commSent) {
      ai.commSent = true;
      if (ai.role === 'ace') {
        say(ctx, live, 'Run if you like.');
      } else if (ai.role === 'pirate' && ai.target === 'player') {
        // Hail01: nameless Heave-to is not a demand substitute. Card is the path.
      } else if (suppressPirateHeaveTo(ctx, live) || ai.target === 'player') {
        // Pirate in the acquire bubble (trader hunt) or any hunt vs player.
      } else {
        say(ctx, live, 'Heave to. Cargo or hull.');
      }
    }
    glow.scale.setScalar(reducedMotion ? 1 : Math.max(0.3, 1 + 0.7 * Math.sin(now * 14))); // flashing warning
    if (now - ai.phaseStart >= TELEGRAPH_SECONDS) ai.phase = 'attack';
    return;
  }
  if (ai.band === 'bargaining' || ai.demanding) return; // no fire while talking
  const wpnStatus = subsystemStatus(live.state, 'weapons');
  if (wpnStatus === 'out') return; // Phase 4 (#444): weapons offline halts NPC fire & turrets
  const esc = ai.role === 'patrol' && ai.target === 'player'
    ? patrolEscalationProfile(ctx, live, {
      huntingPlayer: mayHuntPlayer(ctx, live),
      warQuarry: isKillContractQuarry(ctx, live.record),
    })
    : null;
  const patrolBase = esc && esc.tier > 0 ? NPC_FIRE_INTERVAL * esc.rofMult : NPC_FIRE_INTERVAL;
  const baseInterval = ai.acePhase === 3 && ai.mode === 'duel'
    ? ACE_FURY_INTERVAL
    : shaken ? patrolBase * 1.5 : patrolBase;
  const interval = wpnStatus === 'dmg' ? baseInterval * 1.35 : baseInterval;
  const fireAligned = facingDot(live.object, targetPos) > FIRE_FACE_DOT
    || (ai.target !== 'player' && facingDot(live.object, _aim) > FIRE_FACE_DOT);
  if (now >= ai.fireAt && dist < WEAPONS.cannon.range && fireAligned) {
    ai.fireAt = now + interval;
    if (ai.target === 'player' && canNpcDart(ctx, live, now)) {
      if (ai.role === 'patrol' && esc && esc.maxDarts > 0) {
        ai.dartsFired = (ai.dartsFired ?? 0) + 1;
        ai.nextDartAt = now + esc.dartCooldown;
        ai.dartSpent = ai.dartsFired >= esc.maxDarts;
      } else {
        ai.dartSpent = true;
      }
      ctx.emit('npcFire', { ship: live, weapon: 'missile', target: 'player' });
    } else {
      ctx.emit('npcFire', { ship: live, weapon: 'cannon', target: ai.target });
    }
  }
  tryNpcTurret(ctx, live, now, dist, targetPos);
}

/** Stamped absolute, or 0. Non-finite / remaining > 180 s → 0 (no sliding cap). */
function graceUntilOrZero(until, now) {
  if (!Number.isFinite(until) || !Number.isFinite(now)) return 0;
  if (until > now + GRACE_CLAMP_SECONDS) return 0;
  return until;
}

function hopGraceUntilNow(world, now) {
  return graceUntilOrZero(world.jumpGraceUntil ?? 0, now);
}

function clampDeathCalmLeft(v) {
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v > GRACE_CLAMP_SECONDS) return GRACE_CLAMP_SECONDS;
  return v;
}

/** Session remaining. Do not compare to world.time. Tamper / NaN → 0. */
function tickDeathCalm(dt) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (!Number.isFinite(deathCalmLeft) || deathCalmLeft > GRACE_CLAMP_SECONDS) {
    deathCalmLeft = 0;
    return;
  }
  if (deathCalmLeft <= 0) {
    deathCalmLeft = 0;
    return;
  }
  deathCalmLeft = Math.max(0, deathCalmLeft - dt);
}

function deathCalmBlocks() {
  return Number.isFinite(deathCalmLeft) && deathCalmLeft > 0 && deathCalmLeft <= GRACE_CLAMP_SECONDS;
}

/** Boot-test pin only. Live play never calls this. */
export function expireSessionDeathCalm() {
  deathCalmLeft = 0;
}

/**
 * Block unsolicited player acquire / demand / duel during hop grace, extra
 * starter window, or session death remaining. Catch → false (live AI-04).
 * alwaysHuntsPlayer bypasses extra starter only. Tampered hop clocks fail
 * closed to 0. Death remaining is not an absolute world.time stamp.
 * Scratch path does not call this.
 */
export function starterGraceBlocksAcquire(ctx, live, now) {
  try {
    const world = ctx.world;
    const hopBlock = now < hopGraceUntilNow(world, now);

    const origin = world.origin;
    const extra = Object.hasOwn(STARTER_GRACE_SECONDS, origin) ? STARTER_GRACE_SECONDS[origin] : 0;
    const startSystem = Object.hasOwn(STARTER_SYSTEM, origin) ? STARTER_SYSTEM[origin] : null;
    const time = world.time;
    const starterExtraBlock =
      live?.record?.alwaysHuntsPlayer !== true &&
      Number.isFinite(time) &&
      Number.isFinite(extra) &&
      extra > 0 &&
      time < extra &&
      world.currentSystem === startSystem;

    const deathBlock = deathCalmBlocks();

    return hopBlock || starterExtraBlock || deathBlock;
  } catch {
    return false;
  }
}

function applyPlayerDestroyedCalm(ctx) {
  try {
    let seen = false;
    const lists = [ctx.events, ctx.lastEvents];
    for (let i = 0; i < lists.length; i++) {
      const list = lists[i];
      if (!list) continue;
      for (let j = 0; j < list.length; j++) {
        if (list[j] && list[j].type === 'playerDestroyed') {
          seen = true;
          break;
        }
      }
      if (seen) break;
    }
    if (!seen) return;
    deathCalmLeft = clampDeathCalmLeft(DEATH_CALM_SECONDS);
    const ships = ctx.ships;
    if (!ships) return;
    for (let i = 0; i < ships.length; i++) {
      const live = ships[i];
      if (!live || !live.ai) continue;
      const role = live.ai.role;
      if (role !== 'pirate' && role !== 'ace') continue;
      if (live.state && live.state.destroyed) continue;
      const ai = live.ai;
      if (ai.target === 'player') breakOff(ai);
      if (live.record?.alwaysHuntsPlayer !== true) {
        ai.playerRolled = false;
        ai.playerInterested = false;
      }
    }
  } catch {
    // fail closed: session calm skipped this frame
  }
}

/**
 * The chance a pirate takes an interest in the player (wave 32). Reads the
 * record's persisted temper and live world state; the ONLY write is the
 * lazy temper stamp (finite-guarded — old saves roll it on first sight, a
 * hand-edited non-numeric temper re-rolls instead of NaN-ing the chance
 * (wave-32 security LOW, closed wave 34); the spawnLiveShip rematch
 * write-back discipline). Exported for the boot test.
 */
/**
 * Cargo value visible to an external pirate scanner (Phase 3 #443).
 * Without a Smuggler/Shielded Hold, returns exact cargoValueSafe. With one
 * fitted, illegal contraband (and hot/stolen cargo on T3/T4) plus up to
 * hiddenCargoCapacity units of highest-value cargo are shielded from scans.
 */
export function visiblePlayerCargoValue(ctx) {
  const cargo = ctx?.cargo;
  const prices = ctx?.world?.prices;
  const fit = resolveMountedFit(ctx);
  if (!fit || !fit.masksContraband || !Array.isArray(cargo) || cargo.length === 0) {
    return cargoValueSafe(cargo, prices);
  }
  const hiddenCap = Number.isFinite(fit.hiddenCargoCapacity) && fit.hiddenCargoCapacity > 0
    ? Math.floor(fit.hiddenCargoCapacity)
    : 0;
  const maskHot = fit.masksHotCargo === true;
  const exposed = [];
  for (let i = 0; i < cargo.length; i++) {
    const row = cargo[i];
    if (!row || !Number.isFinite(row.units) || row.units <= 0) continue;
    const key = row.commodity;
    if (key === 'survivor') continue;
    const def = typeof key === 'string' && Object.hasOwn(COMMODITIES, key) ? COMMODITIES[key] : null;
    if (def && def.legal === false) continue;
    if (maskHot && (row.source === 'stolen' || row.hot === true || isDataCommodity(key))) continue;
    const unitPrice = (prices && Number.isFinite(prices[key])) ? prices[key] : (def?.base ?? 0);
    if (unitPrice <= 0) continue;
    exposed.push({ units: row.units, unitPrice });
  }
  if (exposed.length === 0) return 0;
  if (hiddenCap > 0) {
    exposed.sort((a, b) => b.unitPrice - a.unitPrice);
    let hideLeft = hiddenCap;
    for (let i = 0; i < exposed.length && hideLeft > 0; i++) {
      const take = Math.min(exposed[i].units, hideLeft);
      exposed[i].units -= take;
      hideLeft -= take;
    }
  }
  let total = 0;
  for (let i = 0; i < exposed.length; i++) total += exposed[i].units * exposed[i].unitPrice;
  return total;
}

export function playerInterestChance(ctx, record) {
  if (record?.alwaysHuntsPlayer === true) return 1; // injected hunters (the Ledger's collector)
  // per-record greed — rolled once ever, persisted; non-finite heals
  if (record && !Number.isFinite(record.temper)) record.temper = Math.random();
  const cargo = clamp01(visiblePlayerCargoValue(ctx) / INTEREST.cargoNormUU);
  // Issue #147 follow-up: word of a towed prize travels — every hull on the
  // player's claimed ledger draws the lane's eyes until the yard settles it.
  const claimed = Array.isArray(ctx.world.claimedHulls) ? ctx.world.claimedHulls.length : 0;
  let p = INTEREST.base + (record?.temper ?? 0.5) * INTEREST.temperSpan
    + cargo * INTEREST.cargoSpan - ctx.world.fear * INTEREST.fearRepel
    + claimed * PRIZE_CLAIM.interestPerHull;
  const fit = resolveMountedFit(ctx);
  let stealthMult = 1;
  if (fit) {
    if (fit.stealthSlowerAggro) stealthMult *= 0.65;
    if (Number.isFinite(fit.stealthSuspMult) && fit.stealthSuspMult < 1) {
      stealthMult *= (0.5 + 0.5 * fit.stealthSuspMult);
    }
  }
  if (stealthMult < 1) {
    p *= stealthMult;
    const minP = Math.min(INTEREST.min, Math.max(0.02, INTEREST.min * stealthMult));
    return Math.min(INTEREST.max, Math.max(minP, p));
  }
  return Math.min(INTEREST.max, Math.max(INTEREST.min, p));
}

/** Roll once per instantiation whether this pirate hunts the player. */
function playerInterestedIn(ctx, live) {
  const ai = live.ai;
  if (!ai.playerRolled) {
    ai.playerRolled = true;
    ai.playerInterested = Math.random() < playerInterestChance(ctx, live.record);
  }
  return ai.playerInterested;
}

// ---------- issue #151: a pirate collects what it took ----------
/** Pods this hull spilled that are still in the world. */
function spilledPodCount(ctx, live) {
  const id = live.record && live.record.id;
  const pods = ctx.pods;
  if (!id || !pods) return 0;
  let n = 0;
  for (let i = 0; i < pods.length; i++) if (pods[i].spilledBy === id) n++;
  return n;
}

/** The player is magneting this pod (pods.js draws pods inside SCOOP_RANGE × 3 × scoopRangeMult). */
function playerMagnets(ctx, pod) {
  const pObj = ctx.ship && ctx.ship.object;
  if (!pObj || (ctx.flags && ctx.flags.docked)) return false;
  const fit = resolveMountedFit(ctx);
  const scoopMult = fit && Number.isFinite(fit.scoopRangeMult) && fit.scoopRangeMult > 1
    ? fit.scoopRangeMult
    : 1;
  return pObj.position.distanceTo(pod.mesh.position) < U.SCOOP_RANGE * 3 * scoopMult;
}

/**
 * Open a bounded scoop phase if this pirate has pods of its own in the
 * world and room to hold them. Pirates only; a hunt that ends for any other
 * reason (a kill with nothing aboard, a contested prize) starts nothing.
 */
function beginScoop(ctx, live, now) {
  const ai = live.ai;
  if (!ai || ai.role !== 'pirate' || ai.scoop) return;
  if (live.state.surrendered || live.state.disabled) return;
  if (spilledPodCount(ctx, live) === 0) return;
  if (holdFree(live.state.classKey, live.state.cargo) <= 0) {
    if (!ai.fence) ai.fence = { since: now, holdAt: 0 };
    return;
  }
  ai.scoop = { since: now, until: now + PIRATE_HAUL.scoopSeconds };
  say(ctx, live, 'Cargo loose. Scooping the spill.');
}

/** Nearest pod this pirate may take: its own spill, not the player's, and it fits. */
function pickScoopPod(ctx, live, free) {
  const id = live.record && live.record.id;
  const pods = ctx.pods;
  if (!id || !pods) return null;
  const pos = live.object.position;
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < pods.length; i++) {
    const pod = pods[i];
    if (pod.spilledBy !== id) continue;
    if (podUnits(pod) > free) continue;
    if (playerMagnets(ctx, pod)) continue; // issue #151: inside the player's reach it is theirs
    const d = pos.distanceTo(pod.mesh.position);
    if (d < bestD) {
      best = pod;
      bestD = d;
    }
  }
  return best;
}

function endScoop(ctx, live, now) {
  const ai = live.ai;
  ai.scoop = null;
  if ((holdHeavy(live.state.classKey, live.state.cargo) || owesPrizeFence(live.record)) && !ai.fence) {
    ai.fence = { since: now, holdAt: 0 };
  }
}

/**
 * Scoop: fly to the nearest pod of its own spill, draw it in inside
 * magnetRange, take it inside scoopRange. Ends when the pods are gone, the
 * hold is full, the phase times out, or a hit lands (any shooter). Fence:
 * run to the local station's hold point, hold there fenceHold seconds, sell.
 * Returns true while the haul owns the hull's motion this frame.
 */
function updateHaul(ctx, live, dt, now) {
  const ai = live.ai;
  const st = live.state;
  if (ai.scoop) {
    const scoop = ai.scoop;
    if (st.lastHitAt > scoop.since || now >= scoop.until) {
      // Under fire the spill is not worth the hull; the clock bounds the rest.
      endScoop(ctx, live, now);
      return updateHaul(ctx, live, dt, now);
    }
    const free = holdFree(st.classKey, st.cargo);
    const pod = free > 0 ? pickScoopPod(ctx, live, free) : null;
    if (!pod) {
      endScoop(ctx, live, now);
      return updateHaul(ctx, live, dt, now);
    }
    const pos = live.object.position;
    _v1.subVectors(pos, pod.mesh.position);
    let dist = _v1.length();
    if (dist < PIRATE_HAUL.magnetRange && dist > 1e-4) {
      pod.mesh.position.addScaledVector(_v1.normalize(), Math.min(PIRATE_HAUL.magnetSpeed * dt, dist));
      dist = pos.distanceTo(pod.mesh.position);
    }
    // Close at cruise from afar, then bleed speed off with the range so the
    // turn radius shrinks with it: a cutter that keeps 0.8 × cruise orbits a
    // pod at ~80 u and never comes inside the magnet. Creep once inside.
    const cap = speedCap(live);
    const creep = SHIP_CLASSES[st.classKey]?.creep ?? cap * 0.25;
    const speed = dist > PIRATE_HAUL.magnetRange ? Math.max(creep, Math.min(cap * 0.8, dist * 0.5)) : creep;
    if (dist < PIRATE_HAUL.scoopRange) {
      const units = podUnits(pod);
      mergePodContents(st.cargo, pod.contents);
      const commodity = podCommodityKey(pod);
      ctx.emit('npcPodCollected', commodity ? { ship: live, pod, units, commodity } : { ship: live, pod, units });
      ctx.scene.remove(pod.mesh);
      const i = ctx.pods.indexOf(pod);
      if (i >= 0) ctx.pods.splice(i, 1);
    }
    steerLive(live, pod.mesh.position, speed, dt);
    return true;
  }
  if (ai.fence) {
    const station = ctx.config && ctx.config.world && ctx.config.world.stationPosition;
    if (!station || !(holdHeavy(st.classKey, st.cargo) || owesPrizeFence(live.record))) {
      ai.fence = null; // nothing to fence here (or the hold emptied some other way)
      return false;
    }
    holdApproachPos(live, station, _v3);
    minerHoldFromStation(station, _v3, npcRadius(live), _aim);
    const pos = live.object.position;
    const holdDist = Math.hypot(pos.x - _aim.x, pos.y - _aim.y, pos.z - _aim.z);
    // Approach until the pad is close; a hold already begun is not reset by
    // a nudge (the station bounce, a passing hull) — only a real push-off
    // past twice the arrival radius sends it back in, and the clock waits.
    const settleDist = ai.fence.holdAt ? PIRATE_HAUL.fenceArrive * 2 : PIRATE_HAUL.fenceArrive;
    if (holdDist >= settleDist) {
      const cap = speedCap(live);
      steerLive(live, _aim, Math.max(cap * 0.2, Math.min(cap * 0.85, holdDist * 0.5)), dt);
      return true;
    }
    // At the pad: engines idle (the miner's dock does the same), count the
    // hold, then the sale closes.
    if (ai.velocity) ai.velocity.set(0, 0, 0);
    if (!ai.fence.holdAt) ai.fence.holdAt = now;
    if (now - ai.fence.holdAt < PIRATE_HAUL.fenceHold) return true;
    const systemId = ctx.world.currentSystem;
    // Issue #147: the same sale also moves captives and a hull prize.
    const stationFaction = ctx.systems && ctx.systems[systemId] ? ctx.systems[systemId].faction : null;
    const sale = fencePrize(ctx.world, live.record, systemId, stationFaction);
    ai.fence = null;
    if (sale.units > 0 || sale.captives > 0 || sale.hull) {
      const parts = [];
      if (sale.units > 0) parts.push(`${sale.units} units`);
      if (sale.captives > 0) parts.push(`${sale.captives} ${sale.captives === 1 ? 'captive' : 'captives'}`);
      if (sale.hull) parts.push(`the hull ${sale.hull.name ?? ''}`.trim());
      say(ctx, live, `${sale.hull ? 'Prize' : 'Haul'} fenced. ${parts.join(', ')}, ${sale.credits} UU.`);
      ctx.emit('npcFenced', {
        ship: live, units: sale.units, credits: sale.credits, system: systemId,
        captives: sale.captives, hull: sale.hull ? { id: sale.hull.id, name: sale.hull.name, classKey: sale.hull.classKey } : null,
      });
    }
    return true;
  }
  return false;
}

function updateHunt(ctx, live, dt, now, reducedMotion) {
  const ai = live.ai;
  const station = ctx.config.world.stationPosition;

  // A damage scratch strips the facade (wave 31): screen recharges in
  // combat, but this runs every frame — any hit is caught next frame.
  const st = live.state;
  if (live.record?.qship && !live.record.revealed && (st.hull < st.hullMax || st.screen < st.screenMax)) {
    revealQship(ctx, live);
  }

  // Retaliation (wave 32 / 57): a player scratch overrides the interest
  // roll for the rest of the instantiation. NPC bolts stamp lastAttacker
  // on the victim; only lastAttacker === 'player' turns a pirate/ace or a
  // scratched patrol onto the player. A pirate that shoots a patrol must
  // not send that patrol after the player — they keep pirate work or
  // return to loiter. Law-zone pacifism still holds: no intent develops
  // inside the zone. setTarget re-arms the telegraph. Traders never
  // enter this path. Patrols do not latch pirate interest.
  if (
    ai.role !== 'patrol' &&
    !isCivilianRole(ai.role) &&
    ai.target !== 'player' &&
    lastAttackerOf(live) === 'player' &&
    (st.hull < st.hullMax || st.screen < st.screenMax) &&
    ctx.ship.object &&
    !ctx.flags.docked &&
    ctx.ship.object.position.distanceTo(station) >= LAW_ZONE_RADIUS &&
    live.object.position.distanceTo(station) >= LAW_ZONE_RADIUS
  ) {
    ai.playerRolled = true; // the scratch IS the roll — no dice after notice
    ai.playerInterested = true;
    setTarget(ai, 'player');
  } else if (
    ai.role === 'patrol' &&
    ai.target !== 'player' &&
    isScratched(live) &&
    lastAttackerOf(live) === 'player' &&
    ctx.ship.object &&
    !ctx.flags.docked &&
    ctx.ship.object.position.distanceTo(station) >= LAW_ZONE_RADIUS &&
    live.object.position.distanceTo(station) >= LAW_ZONE_RADIUS
  ) {
    setTarget(ai, 'player');
  }

  // Hostile/scratched patrols drop pirate work only when a player hunt is legal.
  const playerFit = resolveMountedFit(ctx);
  const enemyLockMult = playerFit && Number.isFinite(playerFit.enemyLockMult) && playerFit.enemyLockMult > 0
    ? playerFit.enemyLockMult
    : 1;
  const npcSns = subsystemStatus(live.state, 'sensors');
  const npcSnsMult = npcSns === 'out' ? 0.5 : (npcSns === 'dmg' ? 0.6 : 1);
  const playerDetectBubble = U.ENCOUNTER_BUBBLE * enemyLockMult * npcSnsMult;
  const playerDemandRange = U.TARGET_RANGE * Math.max(0.5, enemyLockMult) * npcSnsMult;

  if (
    ai.role === 'patrol' &&
    ai.target &&
    ai.target !== 'player' &&
    mayHuntPlayer(ctx, live)
  ) {
    const pObj = ctx.ship.object;
    if (
      pObj &&
      !ctx.flags.docked &&
      now >= (ctx.world.jumpGraceUntil ?? 0) &&
      pObj.position.distanceTo(station) >= LAW_ZONE_RADIUS &&
      live.object.position.distanceTo(station) >= LAW_ZONE_RADIUS &&
      live.object.position.distanceTo(pObj.position) < playerDetectBubble
    ) {
      setTarget(ai, 'player');
    }
  }

  // Validate current target.
  let targetPos = null;
  if (ai.target === 'player') {
    if (ctx.ship.object && !ctx.flags.docked) targetPos = ctx.ship.object.position;
    else breakOff(ai);
  } else if (ai.target) {
    const t = ai.target;
    if (t.state.destroyed || t.state.disabled || t.state.surrendered || !ctx.ships.includes(t)) {
      const broke = !!(t.state.destroyed || t.state.disabled || t.state.surrendered);
      breakOff(ai);
      if (broke) beginScoop(ctx, live, now); // issue #151: the prize broke — collect what it spilled
    } else if (playerContests(ctx, t)) {
      // Issue #123: the player is on this hull — it is their prize. Back off
      // once, say so once per hull, and let the acquire loop find another.
      if (ai.yieldedPrize !== t) {
        ai.yieldedPrize = t;
        say(ctx, live, 'Your prize. We take the next one.');
      }
      breakOff(ai);
    } else targetPos = t.object.position;
  }

  if (targetPos) {
    const inLaw =
      targetPos.distanceTo(station) < LAW_ZONE_RADIUS ||
      live.object.position.distanceTo(station) < LAW_ZONE_RADIUS;
    const bubbleLimit = ai.target === 'player' ? playerDetectBubble : U.ENCOUNTER_BUBBLE;
    if (inLaw) breakOff(ai); // station law zone: hostile intent never develops
    else if (live.object.position.distanceTo(targetPos) >= bubbleLimit) breakOff(ai);
  }

  // Issue #151: a pirate with a haul to collect or to fence does that before
  // it looks for the next prize. A scratch from the player above already
  // turned it onto the player (the target is set, so this is skipped and the
  // haul phase is dropped); any other hit drops the scoop inside updateHaul.
  // Issue #147: a boarding in progress owns the hull first; a target set
  // above (a player scratch) or any disturbance breaks it off inside.
  if (ai.board) {
    if (updateBoarding(ctx, live, dt, now)) return;
  }
  if (ai.target) {
    ai.scoop = null;
  } else if (ai.scoop || ai.fence) {
    if (updateHaul(ctx, live, dt, now)) return;
  }

  // Acquire (wave 32): the interest roll decides whether this pirate bothers
  // with the player at all — the rest hunt the lane's traders. Arrival grace
  // shields the player from the roll itself: JUMP.graceSeconds' 'no hostile
  // intent on arrival' now covers targeting, not just the wave-30 demand.
  // Patrols never roll interest and never hunt traders. Traders never acquire.
  if (!ai.target) {
    const pObj = ctx.ship.object;
    if (ai.role === 'patrol') {
      if (
        mayHuntPlayer(ctx, live) &&
        pObj &&
        !ctx.flags.docked &&
        now >= (ctx.world.jumpGraceUntil ?? 0) &&
        pObj.position.distanceTo(station) >= LAW_ZONE_RADIUS &&
        live.object.position.distanceTo(station) >= LAW_ZONE_RADIUS &&
        live.object.position.distanceTo(pObj.position) < playerDetectBubble
      ) {
        setTarget(ai, 'player');
        targetPos = pObj.position;
      } else {
        const work = findPirateWork(ctx, live);
        if (work) {
          setTarget(ai, work);
          targetPos = work.object.position;
        } else {
          const cover = findCoveringWork(ctx, live);
          if (cover) {
            setTarget(ai, cover);
            targetPos = cover.object.position;
          }
        }
      }
    } else if (!isCivilianRole(ai.role)) {
      const siteGuard = ai.role === 'pirate' ? recoverySiteGuardInfo(ctx, live) : null;
      if (
        pObj &&
        !ctx.flags.docked &&
        now >= hopGraceUntilNow(ctx.world, now) &&
        !starterGraceBlocksAcquire(ctx, live, now) &&
        pObj.position.distanceTo(station) >= LAW_ZONE_RADIUS &&
        live.object.position.distanceTo(station) >= LAW_ZONE_RADIUS &&
        live.object.position.distanceTo(pObj.position) < playerDetectBubble &&
        (siteGuard !== null || playerInterestedIn(ctx, live))
      ) {
        setTarget(ai, 'player');
        targetPos = pObj.position;
        // Reveal BEFORE the wave-30 demand-hail block below runs this frame —
        // the hail and bracket already show true colors: a 'freighter' closes,
        // flips, then 'Your cargo or your hull.'
        revealQship(ctx, live);
        // Issue #479: lead raider at a high-hazard recovery wreck contests the
        // salvage directly instead of letting a cheap 50 UU toll hail skip combat.
        if (siteGuard?.aggressive === true && !ai.demandSent) {
          ai.demandSent = true;
          ctx.emit('commLine', {
            from: demandSpeaker(live),
            text: 'Hands off our salvage — peel off or burn!',
          });
        }
      } else if (huntSlotOpen(ctx, live)) {
        // Issue #123: at most PIRACY.concurrentCap hunters work traders at
        // once; a hull the player contests or another hunter already works
        // is skipped, so prizes spread and the player pirate finds a fresh one.
        let best = null;
        let bestD = U.ENCOUNTER_BUBBLE;
        for (const other of ctx.ships) {
          if (!other || other === live || !isCivilianRole(other.role)) continue;
          if (!other.state || other.state.destroyed || other.state.disabled || other.state.surrendered) continue;
          if (!other.object || other.object.position.distanceTo(station) < LAW_ZONE_RADIUS) continue;
          if (playerContests(ctx, other)) continue;
          const hunter = findHunterOf(ctx, other);
          if (hunter && hunter !== live) continue;
          const d = live.object.position.distanceTo(other.object.position);
          if (d < bestD) {
            best = other;
            bestD = d;
          }
        }
        if (best) {
          setTarget(ai, best);
          targetPos = best.object.position;
          // Hostile act against a trader strips the disguise (wave 31).
          revealQship(ctx, live);
        }
      }
    }
  }

  if (!targetPos) {
    ai.phase = null;
    ai.intent = false;
    updateLoiter(live, dt);
    return;
  }

  // Demand hail (wave 30, §29 Q-ship beat): a hunting pirate that closes on
  // the player opens ONE demand hail before pressing the attack — tribute,
  // hidden-mount bluff, or refuse-and-fight, resolved in hail.js. Guards:
  // once per instantiation (ai.demandSent), per-record cooldown across
  // re-instantiation (record.demandedAt), never while docked or inside the
  // law zone (both already broken off above), never during jump grace, and
  // only inside U.TARGET_RANGE. The demand amount is rolled ONCE here so the
  // offer is stable (hail.js ransom pattern): 10× the tribute rate on the
  // player's cargo value, floored at HIDDEN_MOUNTS.demandMin.
  if (
    ai.target === 'player' &&
    ai.role === 'pirate' &&
    !ctx.flags.docked && !berthHeld(ctx) &&
    !ai.demandSent &&
    now >= hopGraceUntilNow(ctx.world, now) &&
    !starterGraceBlocksAcquire(ctx, live, now) &&
    now - (live.record?.demandedAt ?? -Infinity) >= DEMAND_COOLDOWN &&
    live.object.position.distanceTo(targetPos) < playerDemandRange
  ) {
    let show = true;
    try {
      show = canShowHail(ctx, live);
    } catch {
      show = true;
    }
    if (show === false) {
      // Calm: skip emit. Do not leave demanding with no card.
    } else {
      let rolled = NaN;
      if (playerFit && playerFit.masksContraband) {
        try {
          rolled = Math.round(ECON.tributeRate * visiblePlayerCargoValue(ctx) * 10);
        } catch {
          rolled = NaN;
        }
      } else {
        try {
          rolled = Math.round(ECON.tributeRate * cargoValue(ctx.cargo, ctx.world.prices) * 10);
        } catch {
          rolled = NaN;
        }
        if (!Number.isFinite(rolled)) {
          try {
            rolled = Math.round(ECON.tributeRate * cargoValueSafe(ctx.cargo, ctx.world.prices) * 10);
          } catch {
            rolled = NaN;
          }
        }
      }
      const demand = finiteDemandAmount(rolled);
      ai.demandSent = true; // reset never — one demand per instantiation
      ai.demanding = true;
      ai.demandOutcome = null;
      ai.demandPeaceAt = now; // a player hit stamped after this voids the parley
      ai.demandExpiresAt = now + DEMAND_SECONDS;
      ai.demandAmount = demand;
      if (live.record) live.record.demandedAt = now;
      try {
        ctx.emit('hailOpened', {
          ship: live,
          intents: demandIntentsFor(ctx, live),
          line: 'Your cargo or your hull.',
          demand,
          demandHail: true,
          speaker: demandSpeaker(live),
          demandExpiresAt: ai.demandExpiresAt,
          t: DEMAND_SECONDS,
        });
      } catch {
        ai.demanding = false;
        ai.demandSent = false;
        ai.demandPeaceAt = 0;
        ai.demandExpiresAt = 0;
        ai.demandAmount = 0;
      }
    }
  }

  engageTarget(ctx, live, dt, now, targetPos, reducedMotion);
}

function updateDuel(ctx, live, dt, now, reducedMotion) {
  const ai = live.ai;
  const st = live.state;
  const cls = shipClassOf(live);
  const burn = classBurn(cls);
  const pObj = ctx.ship.object;
  if (!pObj || ctx.flags.docked) {
    ai.intent = false;
    updateLoiter(live, dt);
    return;
  }
  const playerPos = pObj.position;
  const station = ctx.config.world.stationPosition;
  const dist = live.object.position.distanceTo(playerPos);

  // Arrival / new-game grace: same shield as hunt acquire. Illyx sits on the
  // gate lane; without this, the first autopilot hop is a guaranteed duel.
  if (
    now < hopGraceUntilNow(ctx.world, now) ||
    starterGraceBlocksAcquire(ctx, live, now)
  ) {
    ai.intent = false;
    ai.target = null;
    ai.phase = null;
    updateLoiter(live, dt);
    return;
  }

  // Wait outside the law zone; approach from beyond the bubble without intent.
  if (playerPos.distanceTo(station) < LAW_ZONE_RADIUS || live.object.position.distanceTo(station) < LAW_ZONE_RADIUS) {
    ai.intent = false;
    ai.phase = null;
    updateLoiter(live, dt);
    return;
  }
  const npcSnsDuel = subsystemStatus(st, 'sensors');
  const duelBubble = U.ENCOUNTER_BUBBLE * (npcSnsDuel === 'out' ? 0.5 : (npcSnsDuel === 'dmg' ? 0.6 : 1));
  if (dist > duelBubble) {
    ai.intent = false;
    ai.phase = null;
    const approachSpeed = speedCap(live);
    steerLive(live, playerPos, approachSpeed, dt);
    return;
  }

  // Ace phase from own hull fraction (§6.7): helix → feint at 2/3 → fury at 1/3.
  const hullFrac = st.hull / st.hullMax;
  const phase = hullFrac > 2 / 3 ? 1 : hullFrac > 1 / 3 ? 2 : 3;
  if (phase !== ai.acePhase) {
    ai.acePhase = phase;
    if (phase === 2) say(ctx, live, 'Not bad.');
    if (phase === 3) say(ctx, live, 'Enough.');
  }

  ai.target = 'player';
  if (!ai.phase) {
    ai.phase = 'telegraph';
    ai.phaseStart = now;
    ai.commSent = false;
    ai.dartSpent = false;
    ai.dartsFired = 0;
    ai.nextDartAt = 0;
  }
  ai.intent = true;
  const glow = live.object.userData.glow;
  const cap = speedCap(live);
  const engDuel = subsystemStatus(st, 'engine');
  const burning = engDuel !== 'out';
  const effBurn = engDuel === 'dmg' ? burn * 0.75 : burn;
  let speed = cap;

  if (ai.band === 'bargaining') {
    speed = cap * 0.15;
    glow.scale.setScalar(0.7);
    _aim.copy(playerPos);
    steerLive(live, _aim, speed, dt);
    return; // no fire while bargaining (capitulation handled globally)
  }

  const sign = abeamSign(ai);
  const pVel = ctx.ship?.velocity ?? null;
  if (ai.acePhase === 1) {
    // Helix around the player.
    const a = now * 0.9 + ai.weaveSeed;
    _aim.set(
      playerPos.x + Math.cos(a) * ACE_HELIX_R,
      playerPos.y + Math.sin(now * 2.3 + ai.weaveSeed) * 40,
      playerPos.z + Math.sin(a) * ACE_HELIX_R,
    );
    if (dist < ENVELOPE_EXTEND_DIST) {
      applyCombatEnvelope(live.object, playerPos, cap, pVel, sign, _aim);
      speed = cap * 0.70;
    }
  } else if (ai.acePhase === 2) {
    // Feint: rush in, then break away on a ~6 s cycle. Extend inside 140 u.
    const cycle = (now + ai.weaveSeed) % 6;
    if (dist < ENVELOPE_EXTEND_DIST) {
      applyCombatEnvelope(live.object, playerPos, cap, pVel, sign, _aim);
      speed = cap * 0.70;
    } else if (cycle < 3) {
      _aim.copy(playerPos);
      speed = burning ? effBurn : cap;
    } else {
      _v2.subVectors(live.object.position, playerPos).normalize();
      _aim.copy(playerPos).addScaledVector(_v2, 250);
      speed = cap;
    }
  } else {
    // Fury: abeam / extend, never copy the player position.
    const mode = applyCombatEnvelope(live.object, playerPos, burning ? effBurn : cap, pVel, sign, _aim);
    speed = mode === ENV_EXTEND ? cap * 0.70 : burning ? effBurn : cap;
  }
  if (canGunPass(ai, now, dist)) _aim.copy(playerPos);
  steerLive(live, _aim, speed, dt);

  if (ai.phase === 'telegraph') {
    if (!ai.commSent) {
      ai.commSent = true;
      // Recognition: a Named Gun acknowledges a known/hunted pilot. Priority:
      // aspirant (wave 10, a new name defines itself against the player) >
      // Sister Vane's first-ever encounter > Illyx lineage/rematch > fear
      // recognition > the generic line.
      let line = 'Run if you like.';
      if (!ai.recognitionSent) {
        ai.recognitionSent = true;
        const recName = live.record?.name;
        if (live.record?.aspirant) {
          // Aspirant cycle (wave 10): no mantle, no lineage — the new name
          // takes its measure from the pilot who broke the old lines.
          line = 'No mantle. No lineage. I take my name from yours.';
        } else if (recName === 'Sister Vane') {
          // Lineage generation: each fallen Vane is succeeded by the next.
          const gen = ctx.world.aceRivalry?.hunterGeneration ?? 0;
          line = gen >= 2
            ? 'The third Vane does not run, legend.'
            : gen === 1
              ? 'You killed her. The name you will have to kill again.'
              : 'The Ledger bought my wing for you.';
        } else if (recName === 'Carver Illyx' && (ctx.world.aceRivalry?.defeats ?? 0) > 0) {
          // Freehold lineage: the successor acknowledges the name he carries
          // before any rematch talk.
          line = (ctx.world.aceRivalry?.illyxGeneration ?? 0) >= 1
            ? 'I fly his wing now. You know how this ends.'
            : (live.record?.rematchCount ?? 0) < 2 ? 'Again.' : 'Again. Again.';
        } else if (ctx.world.fear >= 25) {
          line = 'They pay me to end you. Nothing personal, legend.';
        } else if (ctx.world.fear >= 15) {
          line = 'I know that hull. The whisper runs ahead of you.';
        }
      }
      say(ctx, live, line);
    }
    glow.scale.setScalar(reducedMotion ? 1 : Math.max(0.3, 1 + 0.7 * Math.sin(now * 14)));
    if (now - ai.phaseStart >= TELEGRAPH_SECONDS) ai.phase = 'attack';
    return;
  }
  glow.scale.setScalar(1.3);
  const wpnDuel = subsystemStatus(st, 'weapons');
  if (wpnDuel === 'out') return;
  const baseDuelInterval = ai.acePhase === 3 ? ACE_FURY_INTERVAL : NPC_FIRE_INTERVAL;
  const interval = wpnDuel === 'dmg' ? baseDuelInterval * 1.35 : baseDuelInterval;
  if (now >= ai.fireAt && dist < WEAPONS.cannon.range && facingDot(live.object, playerPos) > FIRE_FACE_DOT) {
    ai.fireAt = now + interval;
    if (canNpcDart(ctx, live, now)) {
      ai.dartSpent = true;
      ctx.emit('npcFire', { ship: live, weapon: 'missile', target: 'player' });
    } else {
      ctx.emit('npcFire', { ship: live, weapon: 'cannon' });
    }
  }
  tryNpcTurret(ctx, live, now, dist, playerPos);
}

function threatPos(ctx, live) {
  const src = live.ai.fleeFrom;
  if (src && src !== 'player' && src.object && !src.state?.destroyed) return src.object.position;
  const pObj = ctx.ship && ctx.ship.object;
  if (src === 'player') return pObj ? pObj.position : null;
  // Issue #68: a re-instantiated or restored runner holds no live pursuer
  // handle. Re-find the SAME hull by the remembered record id when it is in
  // the world (and take the handle back), and otherwise keep running from
  // where that hull was last actually seen. The player is the fallback only
  // when nothing is remembered at all — a runner that fled an NPC is never
  // silently handed the player, who may be nowhere near this fight.
  const plan = readEscape(live.record);
  if (plan && plan.threat === 'ship') {
    const other = liveThreatById(ctx, plan.threatId, live);
    if (other) {
      live.ai.fleeFrom = other;
      return other.object.position;
    }
    const at = plan.threatAt;
    if (Array.isArray(at) && Number.isFinite(at[0]) && Number.isFinite(at[1]) && Number.isFinite(at[2])) {
      return _threatAt.set(at[0], at[1], at[2]);
    }
    return null;
  }
  return pObj ? pObj.position : null;
}

/**
 * Flee steering (issue #68). A runner with a committed refuge flies the leg
 * it chose — gate bore or station holding point — at its ORDINARY allowed
 * speed (class burn, or 30% class cruise with the engine out; the engine-out
 * contract is untouched), brakes inside the arrival radius, and hands the
 * phase machine the real distance. steerLive keeps physical avoidance and
 * bounce active the whole way, so a freighter still rounds the ring instead
 * of driving through the tube.
 *
 * With no viable route the old away-from-threat run is the explicit fallback
 * (phase 'evade'), retried on the ESCAPE.revalidate cadence. Range culling is
 * never an escape, and nothing here invents a transit or a teleport.
 */
/**
 * Issue #487 / #500: true when a fleeing NPC hull must obey the cruise-band
 * flee cap (`classCruise`) instead of uncapped 2x `classBurn`. Covers
 * surrendered combatant roles ('pirate', 'ace', 'patrol') and any patrol
 * fleeing an accepted player war contract, leaving undamaged civilians
 * ('trader', 'miner') and non-surrendered non-quarry patrols unchanged.
 * Pure, fail-closed, zero-RNG.
 */
export function isCruiseCappedFlee(ctx, live) {
  if (!live || typeof live !== 'object') return false;
  const st = live.state;
  const ai = live.ai;
  const role = ai?.role ?? live.role ?? live.record?.role;
  const combatRole = role === 'pirate' || role === 'ace' || role === 'patrol';
  if (combatRole && st?.surrendered === true) return true;
  if (role === 'patrol' && isWarQuarry(ctx, live.record)) return true;
  return false;
}

function updateFlee(ctx, live, dt) {
  const st = live.state;
  const cls = shipClassOf(live);
  const rec = live.record;
  const now = ctx.world ? ctx.world.time : 0;
  let plan = readEscape(rec);
  const engFlee = subsystemStatus(st, 'engine');
  // Issue #487 / #500: capitulated combatant roles ('pirate', 'ace', 'patrol')
  // and fleeing active war-contract patrols run at cruise-band speed instead of
  // infinite free 2x afterburner, giving pursuing pilots a genuine intercept
  // and interdiction window while undamaged civilians and engine-out contracts
  // stay unchanged.
  const fleeBase = isCruiseCappedFlee(ctx, live) ? classCruise(cls) : classBurn(cls);
  let fleeSpeed = engFlee === 'out'
    ? classCruise(cls) * 0.3
    : (engFlee === 'dmg' ? fleeBase * 0.75 : fleeBase);
  if (Number.isFinite(st.empStallUntil) && now < st.empStallUntil) {
    fleeSpeed *= 0.55;
  }
  // A record that already departed, died or was captured never re-plans: the
  // hull is one frame from despawn and must not acquire a second escape.
  const terminal = !rec || rec.state === 'inTransit' || rec.state === 'dead' || rec.state === 'captured';
  if (terminal) {
    fleeAwayFrom(ctx, live, dt, fleeSpeed);
    return;
  }
  // Lazy entry (a save restored mid-flee, or a mode set outside the shared
  // door): commit a refuge AND stamp the matching trail, exactly as
  // enterEscapeFlee would — a flee never runs without a truthful wake.
  if (!plan || plan.phase === 'done') plan = planEscapeFor(ctx, live);
  if (plan && escapeRouted(rec)) {
    const arrive = escapeArriveRadius(plan);
    _aim.set(plan.dest[0], plan.dest[1], plan.dest[2]);
    let dist = live.object.position.distanceTo(_aim);
    // Committed choice: revalidate on a bounded cadence, and then only ABANDON
    // it when the leg stopped being real or the pursuer moved onto it. A hull
    // that merely drifted keeps flying the endpoint it announced.
    if (now - plan.checkedAt >= ESCAPE.revalidate) {
      const sysId = escapeSystemOf(ctx, live);
      if (escapeLegViable(plan, sysId, live.object.position, threatPos(ctx, live), rec)) {
        plan.checkedAt = now;
      } else {
        planEscapeFor(ctx, live);
        plan = readEscape(rec);
        if (!plan || !escapeRouted(rec)) {
          fleeAwayFrom(ctx, live, dt, fleeSpeed);
          return;
        }
        _aim.set(plan.dest[0], plan.dest[1], plan.dest[2]);
        dist = live.object.position.distanceTo(_aim);
      }
    }
    // Braking. A hull that arrives at burn speed cannot turn tightly enough to
    // stay inside the arrival radius — it sails past and circles forever. Bleed
    // speed across the last few radii so the turn circle at arrival fits INSIDE
    // the zone. Nothing here raises any speed: the cap is still the class
    // contract (30% cruise with the engine out).
    const turn = turnRateFor(st.classKey, fleeSpeed);
    const settle = Math.max(
      classCruise(cls) * ESCAPE.holdSpeed,
      Number.isFinite(turn) && turn > 0 ? turn * arrive * ESCAPE.turnSettle : 0,
    );
    let speed = fleeSpeed;
    const brake = arrive * ESCAPE.brakeBand;
    if (dist <= arrive) {
      // Inside the prevalidated hull-safe hold, a station refuge is a PARK,
      // not a slow orbit. Powered station-keeping at holdSpeed kept steering
      // (and avoiding) PAST the point and circling it, which walked the hull
      // back out of its own arrival radius and knocked the phase out of
      // 'hold' — the runner never actually stopped anywhere. It stops here.
      // Steering, avoidance and bounce all still run every frame, so the hull
      // stays visible, lockable, damageable and outside the cylinder; it is
      // simply not going anywhere until a NEW route is committed, which puts
      // the phase back to 'route' and gives it its speed again. The gate bore
      // keeps the old creep — a charging hull is not parked, it is spooling.
      speed = plan.kind === 'station' ? 0 : Math.min(fleeSpeed, classCruise(cls) * ESCAPE.holdSpeed);
    } else if (dist < brake) {
      const f = (dist - arrive) / (brake - arrive);
      speed = Math.min(fleeSpeed, settle + (fleeSpeed - settle) * (f > 0 ? f : 0));
    }
    steerLive(live, _aim, speed, dt);
    live.object.userData.glow.scale.setScalar(dist <= arrive ? 1.2 : 1.6);
    return;
  }
  if (plan && plan.phase === 'evade' && now - plan.checkedAt >= ESCAPE.revalidate) {
    planEscapeFor(ctx, live);
  }
  fleeAwayFrom(ctx, live, dt, fleeSpeed);
}

/** The player presses a hold from inside ESCAPE.pressureRange (issue #101 exemption applies). */
function playerPresses(ctx, live) {
  const st = live.state;
  // Issue #101: after surrender, an idle player near the pad is not an
  // ongoing pursuit; a selected runner retains the close-pursuit behavior.
  if (st?.surrendered === true && ctx.targets?.current !== live) return false;
  const pObj = ctx.ship && ctx.ship.object;
  return !!pObj && live.object.position.distanceTo(pObj.position) <= ESCAPE.pressureRange;
}

/**
 * A live NPC presses a hold only while it still works this hull: it is in
 * the live roster (a culled or dead hull's handle is stale), it targets the
 * hull, and it is inside ESCAPE.pressureRange.
 */
function hullPresses(ctx, live, other) {
  if (!other || !other.object || !other.ai || other.state?.destroyed) return false;
  if (!ctx.ships || !ctx.ships.includes(other)) return false;
  if (other.ai.target !== live) return false;
  return live.object.position.distanceTo(other.object.position) <= ESCAPE.pressureRange;
}

/**
 * Is the runner still under pressure? A holding hull only stands down when
 * the encounter is actually over: no fresh hit, no hunter, and no pursuer
 * still working it inside ESCAPE.pressureRange.
 *
 * Issue #166: a remembered last-seen position (plan.threatAt) is never
 * pressure — a pursuer that died, jumped or was culled is gone, and the point
 * it was last seen at would otherwise press the hold forever. A live NPC
 * presses only while it targets this hull; distance alone is not pursuit.
 */
function escapePressed(ctx, live) {
  const st = live.state;
  const now = ctx.world ? ctx.world.time : 0;
  if (st && Number.isFinite(st.lastHitAt) && now - st.lastHitAt <= ESCAPE.pressureRecent) return true;
  if (findHunterOf(ctx, live)) return true;
  const src = live.ai.fleeFrom;
  if (src === 'player') return playerPresses(ctx, live);
  if (src && typeof src === 'object') {
    if (ctx.ships && ctx.ships.includes(src) && !src.state?.destroyed) return hullPresses(ctx, live, src);
    live.ai.fleeFrom = null; // the pursuer left the world; its handle is stale
  }
  // No live handle (re-instantiated, restored, or the pursuer left). The same
  // hull, when it is back in the world, takes the handle back; otherwise
  // nothing presses — a remembered position is not a pursuer.
  const plan = readEscape(live.record);
  if (plan && plan.threat === 'ship') {
    const other = liveThreatById(ctx, plan.threatId, live);
    if (other) live.ai.fleeFrom = other;
    return hullPresses(ctx, live, other);
  }
  // 'player' or nothing remembered: the player is the only possible pursuer.
  return playerPresses(ctx, live);
}

/**
 * The escape phase machine for a LIVE hull. Runs after the frame's steering
 * AND its physical bounce, so arrival, the charge and the terminal departure
 * are decided on where the ship actually ended up — never on a pre-move
 * estimate that avoidance or a ring bounce then invalidated.
 */
function tickEscapePhase(ctx, live, dt) {
  const rec = live.record;
  const plan = readEscape(rec);
  if (!plan || live.ai.mode !== 'flee' || !escapeRouted(rec)) return;
  if (rec.state === 'inTransit' || rec.state === 'dead' || rec.state === 'captured') return;
  const st = live.state;
  const now = ctx.world ? ctx.world.time : 0;
  const disruptWin = Number.isFinite(ESCAPE.chargeDisruptWindow) && ESCAPE.chargeDisruptWindow > 0
    ? ESCAPE.chargeDisruptWindow
    : 2.5;
  const underFire = plan.kind === 'gate'
    && Number.isFinite(st.lastHitAt)
    && now - st.lastHitAt <= disruptWin;
  _aim.set(plan.dest[0], plan.dest[1], plan.dest[2]);
  const token = tickEscape(plan, {
    dist: live.object.position.distanceTo(_aim),
    dt,
    now,
    canCharge: !st.engineOut && !st.disabled,
    chargeDisrupted: underFire,
    pressure: plan.phase === 'hold' ? escapePressed(ctx, live) : false,
  });
  applyEscapeToken(ctx, live, plan, token);
}

/** Legacy/no-route flight: run from the threat at the existing speed cap. */
function fleeAwayFrom(ctx, live, dt, fleeSpeed) {
  const threat = threatPos(ctx, live);
  if (threat) {
    _v2.subVectors(live.object.position, threat);
    if (_v2.lengthSq() < 1e-6) {
      const station = ctx.config && ctx.config.world && ctx.config.world.stationPosition;
      if (station) _v2.subVectors(station, live.object.position);
    }
    if (_v2.lengthSq() < 1e-6) {
      _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
      _v2.copy(_fwd);
    } else {
      _v2.normalize();
    }
    _aim.copy(live.object.position).addScaledVector(_v2, 300);
  } else {
    const station = ctx.config && ctx.config.world && ctx.config.world.stationPosition;
    if (station) {
      minerHoldFromStation(station, live.object.position, npcRadius(live), _aim);
    } else {
      _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
      _aim.copy(live.object.position).addScaledVector(_fwd, 300);
    }
  }
  steerLive(live, _aim, fleeSpeed, dt);
  live.object.userData.glow.scale.setScalar(1.6);
  // No committed refuge: this is an explicit evade, not an escape. Range
  // culling still folds the hull back into its record — the plan (if any)
  // keeps the identity and condition coherent through it.
}

function updateDrift(live, dt, reducedMotion) {
  // Surrendered, engines cut: drift and gentle tumble, glow dark.
  live.object.position.addScaledVector(live.ai.driftVel, dt);
  // Issue #487: keep ai.velocity truthful to actual motion so HUD lead pip and
  // combat convergence never aim 25-45 u ahead of a dead-stick drifting hull.
  if (live.ai.velocity) live.ai.velocity.copy(live.ai.driftVel);
  if (!reducedMotion) {
    live.object.rotation.x += dt * 0.12;
    live.object.rotation.z += dt * 0.08;
  }
}

function updateDisabled(live, dt, now, reducedMotion) {
  const ai = live.ai;
  if (!ai.disabledInit) {
    ai.disabledInit = true;
    _fwd.copy(NEG_Z).applyQuaternion(live.object.quaternion);
    ai.driftVel.copy(_fwd).multiplyScalar(6);
  }
  live.object.position.addScaledVector(ai.driftVel, dt);
  if (ai.velocity) ai.velocity.copy(ai.driftVel);
  if (!reducedMotion) {
    live.object.rotation.x += dt * 0.35; // slow tumble
    live.object.rotation.y += dt * 0.22;
  }
  // dim flickering lights, no fire (reducedMotion: freeze dark, engines dead)
  live.object.userData.glow.visible = reducedMotion ? false : (now * 6 + ai.weaveSeed) % 1 < 0.18;
}

function hash01(n) {
  const x = Math.sin(n) * 43758.5453;
  return x - Math.floor(x);
}

const DEATH_FIREBALL_VERT = /* glsl */ `
varying vec3 vLocal;
varying vec3 vNormalV;
varying vec3 vViewV;
void main() {
  vLocal = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const DEATH_FIREBALL_FRAG = /* glsl */ `
uniform float uProgress;
uniform float uReduced;
varying vec3 vLocal;
varying vec3 vNormalV;
varying vec3 vViewV;
void main() {
  float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewV))), 0.0, 1.0);
  // Soft volumetric cloud silhouette: zero hard sphere edge!
  float softCloud = pow(ndv, 1.65);
  float coreHot = pow(ndv, 4.2);
  float n1 = 0.5 + 0.5 * sin(vLocal.x * 7.5 + uProgress * 6.0) * cos(vLocal.y * 8.5 - uProgress * 5.0);
  float n2 = 0.5 + 0.5 * sin(vLocal.z * 11.0 + vLocal.x * 5.0 - uProgress * 9.0);
  float turb = mix(0.62 + 0.38 * n1 + 0.24 * n2, 0.90, uReduced);
  float fade = pow(max(0.0, 1.0 - uProgress), 1.45);
  vec3 whiteCore = vec3(1.0, 0.96, 0.80);
  vec3 plasmaMid = vec3(1.0, 0.56, 0.16);
  vec3 emberEdge = vec3(0.92, 0.18, 0.03);
  vec3 col = mix(emberEdge, plasmaMid, smoothstep(0.08, 0.65, ndv * turb));
  col = mix(col, whiteCore, smoothstep(0.35, 0.92, coreHot * (1.2 - uProgress * 0.7)));
  float intensity = (1.65 * softCloud + 1.45 * coreHot * (1.0 - uProgress * 0.5)) * turb * fade;
  col *= intensity;
  if (max(col.r, max(col.g, col.b)) < 0.004) discard;
  gl_FragColor = vec4(col, clamp(intensity, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

const DEATH_RING_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DEATH_RING_FRAG = /* glsl */ `
uniform float uProgress;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float targetR = mix(0.18, 0.94, uProgress);
  float dr = r - targetR;
  float ring = exp(-dr * dr * mix(180.0, 82.0, uProgress));
  float inner = exp(-pow(r - targetR * 0.82, 2.0) * 160.0) * 0.32;
  float fade = pow(max(0.0, 1.0 - uProgress), 1.55);
  vec3 col = mix(vec3(1.0, 0.95, 0.76), vec3(1.0, 0.48, 0.14), uProgress) * ((ring * 2.5 + inner) * fade);
  if (max(col.r, max(col.g, col.b)) < 0.004) discard;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** Fixed chip + flash meshes. Built once; visibility toggled, never spliced. */
function makeDeathBurstPool(scene) {
  const chipGeo = new THREE.BoxGeometry(1, 0.5, 0.12);
  const flashGeo = new THREE.SphereGeometry(1, 20, 14);
  const chips = [];
  const nChips = DEATH_BURST_SLOTS * DEATH_CHIP_COUNT;
  for (let i = 0; i < nChips; i++) {
    const mesh = new THREE.Mesh(
      chipGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffa060,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      }),
    );
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    chips.push({
      mesh,
      vel: new THREE.Vector3(),
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      age: 0,
      life: 0,
    });
  }
  const flashes = [];
  for (let i = 0; i < DEATH_BURST_SLOTS; i++) {
    const uniforms = {
      uProgress: { value: 0 },
      uReduced: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      name: 'RIMWARD_DEATH_FIREBALL',
      vertexShader: DEATH_FIREBALL_VERT,
      fragmentShader: DEATH_FIREBALL_FRAG,
      uniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    mat.userData.shared = true;
    const mesh = new THREE.Mesh(flashGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.userData.shared = true;
    scene.add(mesh);
    flashes.push({ mesh, uniforms, age: 0, life: 0, motion: true, s0: 2, s1: 10 });
  }
  const rings = [];
  withoutGlobalRandom(() => {
    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.userData.shared = true;
    for (let i = 0; i < DEATH_BURST_SLOTS; i++) {
      const ringUniforms = { uProgress: { value: 0 } };
      const ringMat = new THREE.ShaderMaterial({
        name: 'RIMWARD_DEATH_RING',
        vertexShader: DEATH_RING_VERT,
        fragmentShader: DEATH_RING_FRAG,
        uniforms: ringUniforms,
        side: THREE.DoubleSide,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      ringMat.userData.shared = true;
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.visible = false;
      ringMesh.frustumCulled = false;
      ringMesh.userData.shared = true;
      scene.add(ringMesh);
      rings.push({ mesh: ringMesh, uniforms: ringUniforms, age: 0, life: 0, motion: true, s0: 4, s1: 30 });
    }
  });
  return { chips, flashes, rings, chipCursor: 0, flashCursor: 0 };
}

/** Visible death-flash size at typical chase-cam range, keyed to hull size. */
export function deathBurstScale(live, reducedMotion) {
  const proxy = (live && live.object && live.object.userData && live.object.userData.proxy)
    || (live && live.state && scaleFor(live.state.classKey).proxy)
    || null;
  const hullR = proxy
    ? Math.max(proxy.halfLen || 0, proxy.rx || 0, proxy.ry || 0, 2)
    : npcRadius(live);
  if (reducedMotion) {
    const flash = Math.max(14, hullR * 3.4);
    return { hullR, flash0: flash, flash1: flash, chipSize: 0 };
  }
  return {
    hullR,
    flash0: Math.max(7, hullR * 1.8),
    flash1: Math.max(18, hullR * 4.8),
    chipSize: Math.max(0.5, hullR * 0.14),
  };
}

function emitDeathBurst(pool, live, reducedMotion) {
  if (!live || !live.object) return;
  const origin = live.object.position;
  const sc = deathBurstScale(live, reducedMotion);

  const idx = pool.flashCursor;
  pool.flashCursor = (pool.flashCursor + 1) % pool.flashes.length;
  const f = pool.flashes[idx];
  f.mesh.position.copy(origin);
  f.mesh.scale.setScalar(sc.flash0);
  f.uniforms.uProgress.value = 0;
  f.uniforms.uReduced.value = reducedMotion ? 1 : 0;
  f.mesh.visible = true;
  f.age = 0;
  f.life = reducedMotion ? 0.45 : 0.44;
  f.motion = !reducedMotion;
  f.s0 = sc.flash0;
  f.s1 = sc.flash1 * 1.15;

  const r = pool.rings[idx];
  if (r) {
    r.mesh.position.copy(origin);
    r.s0 = sc.flash0 * 1.4;
    r.s1 = sc.flash1 * 2.9;
    r.mesh.scale.set(reducedMotion ? (r.s0 + r.s1) * 0.5 : r.s0, reducedMotion ? (r.s0 + r.s1) * 0.5 : r.s0, 1);
    r.uniforms.uProgress.value = reducedMotion ? 0.4 : 0;
    r.mesh.visible = true;
    r.age = 0;
    r.life = reducedMotion ? 0.35 : 0.52;
    r.motion = !reducedMotion;
  }

  if (reducedMotion) return;

  const chipSize = sc.chipSize;
  const px = origin.x;
  const py = origin.y;
  const pz = origin.z;
  for (let i = 0; i < DEATH_CHIP_COUNT; i++) {
    const c = pool.chips[pool.chipCursor];
    pool.chipCursor = (pool.chipCursor + 1) % pool.chips.length;
    const h1 = hash01(px * 12.9898 + py * 78.233 + pz * 37.719 + i * 17.13);
    const h2 = hash01(px * 4.1414 + py * 19.19 + pz * 9.17 + i * 23.7);
    const h3 = hash01(px * 9.2 + py * 3.7 + pz * 11.3 + i * 5.9);
    const theta = h1 * Math.PI * 2;
    const phi = Math.acos(h2 * 2 - 1);
    const sinPhi = Math.sin(phi);
    _v3.set(sinPhi * Math.cos(theta), Math.cos(phi), sinPhi * Math.sin(theta));
    c.vel.copy(_v3).multiplyScalar(12 + sc.hullR * 1.6 + h3 * 24);
    c.mesh.position.copy(origin).addScaledVector(_v3, sc.hullR * (0.2 + h1 * 0.55));
    c.mesh.rotation.set(h1 * 6.2832, h2 * 6.2832, h3 * 6.2832);
    c.mesh.scale.setScalar(chipSize * (0.7 + h2 * 0.6));
    c.mesh.material.color.setRGB(1.55, (0.58 + h2 * 0.32) * 1.5, (0.24 + h3 * 0.22) * 1.35);
    c.mesh.material.opacity = 1;
    c.mesh.visible = true;
    c.age = 0;
    c.life = CHIP_LIFE_MIN + h3 * (CHIP_LIFE_MAX - CHIP_LIFE_MIN);
    c.spinX = (h1 - 0.5) * 8;
    c.spinY = (h2 - 0.5) * 8;
    c.spinZ = (h3 - 0.5) * 6;
  }
}

function tickDeathBurst(pool, dt, reducedMotion, camera) {
  const chips = pool.chips;
  for (let i = 0; i < chips.length; i++) {
    const c = chips[i];
    if (c.life <= 0) continue;
    if (reducedMotion) {
      c.life = 0;
      c.mesh.visible = false;
      continue;
    }
    c.age += dt;
    if (c.age >= c.life) {
      c.life = 0;
      c.mesh.visible = false;
      continue;
    }
    c.mesh.position.addScaledVector(c.vel, dt);
    c.mesh.rotation.x += c.spinX * dt;
    c.mesh.rotation.y += c.spinY * dt;
    c.mesh.rotation.z += c.spinZ * dt;
    c.vel.multiplyScalar(Math.max(0, 1 - 1.4 * dt));
    c.mesh.material.opacity = 1 - c.age / c.life;
  }
  const flashes = pool.flashes;
  for (let i = 0; i < flashes.length; i++) {
    const f = flashes[i];
    if (f.life <= 0) continue;
    f.age += dt;
    if (f.age >= f.life) {
      f.life = 0;
      f.mesh.visible = false;
      continue;
    }
    const k = f.age / f.life;
    const ease = 1 - (1 - k) * (1 - k);
    if (!reducedMotion && f.motion) {
      const s0 = f.s0 ?? 2;
      const s1 = f.s1 ?? 10;
      f.mesh.scale.setScalar(s0 + ease * (s1 - s0));
    }
    f.uniforms.uProgress.value = k;
    f.uniforms.uReduced.value = reducedMotion ? 1 : 0;
  }
  const rings = pool.rings;
  if (rings) {
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (r.life <= 0) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.life = 0;
        r.mesh.visible = false;
        continue;
      }
      const k = r.age / r.life;
      const ease = 1 - (1 - k) * (1 - k);
      if (!reducedMotion && r.motion) {
        const s = r.s0 + ease * (r.s1 - r.s0);
        r.mesh.scale.set(s, s, 1);
      }
      r.uniforms.uProgress.value = reducedMotion ? 0.45 : ease;
      if (camera?.quaternion) r.mesh.quaternion.copy(camera.quaternion);
    }
  }
}

function handleDestroyed(ctx, live, burst, reducedMotion) {
  // Issue #68: a destroyed hull cannot escape. Drop the plan outright (a
  // resolved-but-retained snapshot would otherwise resurrect condition onto a
  // dead record) — the record's own 'dead' state is the terminal truth.
  if (live && live.record) cancelEscape(live.record);
  // combat.js normally emits npcDestroyed on the killing blow (it runs after
  // us); emit only if nobody else has, so the event fires exactly once.
  let seen = false;
  for (const e of ctx.events) {
    if (e.type === 'npcDestroyed' && e.ship === live) {
      seen = true;
      break;
    }
  }
  if (!seen) {
    for (const e of ctx.lastEvents) {
      if (e.type === 'npcDestroyed' && e.ship === live) {
        seen = true;
        break;
      }
    }
  }
  if (!seen) ctx.emit('npcDestroyed', { ship: live });

  applyPlayerKillStanding(ctx, live);

  // §7.7 fear consequences of the kill. Issue #265: a live hunt's bound
  // quarry is the contract the dock posted — finishing it is lawful work, so
  // the surrendered kill does not also pay killedSurrendered fear (and under
  // issue #488, automatic combat capitulation of an accepted kill-contract
  // quarry does not raise fear either; deliberate hail extortion still pays).
  // Any other surrendered hull keeps the full bump; the ace reward is untouched.
  // Issue #325, same #265 rationale: the bound quarry of an accepted war
  // contract is lawful work too, and a bystander keeps every consequence.
  // Issue #357: an accepted bounty row binds the same way (the settlement pays
  // the witnessed kill of the row's name), so its quarry keeps the same exemption.
  if (live.state.surrendered) {
    if (!isHuntQuarry(ctx, live.record) && !isKillContractQuarry(ctx, live.record)) bumpFear(ctx, ECON.fear.killedSurrendered);
  } else if (live.role === 'ace') bumpFear(ctx, ECON.fear.aceDefeated);

  // Remaining manifest becomes scoopable pods — reduced by ECON.destroyedCargoYield
  // ([0.1, 0.4], issue #496) when the hull explodes instead of yielding intact
  // via surrender/salvage. Salvage already emptied the hold, so this is a no-op
  // after a dump (no double loot). Empty cargo still yields no fake pods. Crew
  // leave as one survivor pod unless capitulate already dumped them.
  const [yieldLo, yieldHi] = ECON.destroyedCargoYield;
  const killYield = yieldLo + Math.random() * (yieldHi - yieldLo);
  spillShipCargo(ctx, live, killYield);
  spawnShipSurvivor(ctx, live);
  if (lastAttackerOf(live) === 'player') maybeGrantPirateSeed(ctx, live);

  // Brief burst; world.js stages the lasting aftermath, we don't.
  emitDeathBurst(burst, live, reducedMotion);

  removeLiveShip(ctx, live);
}

// ---------- system ----------
export function initNpc(ctx) {
  const burst = makeDeathBurstPool(ctx.scene);

  return {
    update(dt) {
      const now = ctx.world.time;
      _npcNow = now;
      tickDeathCalm(dt);
      applyPlayerDestroyedCalm(ctx);
      const reducedMotion = ctx.settings.reducedMotion;
      const playerObj = ctx.ship.object;
      _phyOn = !ctx.gate.jumping;
      if (_phyOn) {
        collectBodies(ctx, _bodies);
        appendSunBody(ctx);
      } else {
        _bodies.count = 0;
      }
      // Issue #105: standing lane-clearance orders expire, end with the berth
      // visit, and die with the hull. Sweeping here keeps the transient state
      // bounded without any subsystem having to remember to reset it.
      pruneLaneClearance(ctx, now);
      let combat = false;
      hideMinerBeams();
      for (let i = ctx.ships.length - 1; i >= 0; i--) {
        const live = ctx.ships[i];
        if (!live) continue;
        const st = live.state;
        if (!st) continue;
        if (st.destroyed) {
          // traffic.js splices destroyed ships from the list on its own
          // schedule, so guard against processing the same wreck twice.
          if (live.ai && !live.ai.deathHandled) {
            live.ai.deathHandled = true;
            handleDestroyed(ctx, live, burst, reducedMotion === true);
          }
          continue;
        }
        const ai = live.ai;
        // WAVE74 KeyT dummy and other harness entries share ctx.ships.
        // Missing ai or velocity: skip this hull this frame.
        if (!ai || !ai.velocity || typeof ai.velocity.length !== 'function') continue;
        if (!live.object) continue;
        // Issue #339 Phase 2 — AI tick LOD. Near (<= U.INSTANTIATE_RANGE, the
        // bubble traffic.js spawns hulls in) keeps the original full-frame path
        // byte-for-byte. A live hull beyond it is only possible inside the
        // 900–1400 u despawn hysteresis band or as the selected escapee the
        // player is chasing; its AI/physics/state step then runs at 8 Hz from a
        // session-only accumulator. The boundary frame steps immediately (no
        // 1/8 s freeze at the tier edge), the mesh animation advances every
        // frame, and skipped frames only dead-reckon the last commanded velocity
        // so the far pose stays continuous without running AI or collision.
        // Combat stays near-only (see the ctx.flags.combat gate below).
        const playerDist = playerObj ? live.object.position.distanceTo(playerObj.position) : 0;
        const nearPlayer = !(playerDist > U.INSTANTIATE_RANGE);
        let stepDt = dt;
        if (!nearPlayer) {
          // Mesh animation every frame; the sim step is deferred to the tick.
          animateShipMesh(live.object, ctx.elapsed, reducedMotion, ctx.camera, st.disabled ? 0 : ai.velocity.length());
          // reducedMotion freezes every glow waver at its amplitude-0 base
          // (exactly 1; a disabled hull's glow goes dark). That is a visual
          // contract, not an AI decision, so a far-band hull must not wait for
          // the 8 Hz tick to settle it.
          const glow = live.object.userData.glow;
          if (reducedMotion && glow) {
            glow.scale.setScalar(1);
            if (st.disabled) glow.visible = false;
          }
          if (ai.lodAccum < 0) {
            // First far frame: the hull was fully simulated until now, so take
            // one immediate step rather than freezing it for up to 1/8 s. The
            // 8 Hz cadence starts after this boundary step.
            ai.lodAccum = 0;
            tickShipState(st, now, dt);
          } else {
            // Visual continuity between AI ticks: advance the far hull along its
            // last commanded velocity only (no AI, collision, combat or state).
            // The tick rewinds exactly this dead-reckoned debt before stepping,
            // so the hull still advances only stepDt per interval — never twice.
            const vel = st.disabled || ai.mode === 'drift' ? ai.driftVel : ai.velocity;
            const debt = ai.lodAccum;
            ai.lodAccum = debt + dt;
            const scoopHit = !!(ai.scoop && st.lastHitAt > ai.scoop.since);
            if (ai.lodAccum < LOD_FAR_TICK_INTERVAL && !scoopHit) {
              if (vel) live.object.position.addScaledVector(vel, dt);
              continue;
            }
            if (vel) live.object.position.addScaledVector(vel, -debt);
            stepDt = ai.lodAccum;
            ai.lodAccum = 0;
            tickShipState(st, now, stepDt);
          }
        } else {
          ai.lodAccum = -1; // not accumulating: the next far frame steps immediately
          tickShipState(st, now, dt);
          animateShipMesh(live.object, ctx.elapsed, reducedMotion, ctx.camera, st.disabled ? 0 : ai.velocity.length());
        }
        // Wave 30 demand-hail upkeep: the parley dies with the hail target
        // (disabled here; destroyed/despawned discard the ai outright, and
        // hail.js's own timeout closes the card on those same conditions),
        // and opening fire on the demanding pirate voids the offer — any hit
        // stamped after the demand opened ends the hold and closes the card.
        if (ai.demanding) {
          if (ctx.flags && ctx.flags.docked === true) {
            closePirateDemand(ctx, live, 'docked');
          } else if (st.disabled) {
            ai.demanding = false;
          } else if (st.lastHitAt > ai.demandPeaceAt) {
            closePirateDemand(ctx, live, 'voided');
          } else if (
            typeof ai.demandExpiresAt === 'number' &&
            Number.isFinite(ai.demandExpiresAt) &&
            ai.demandExpiresAt > 0 &&
            now >= ai.demandExpiresAt
          ) {
            closePirateDemand(ctx, live, 'expired');
          }
        }
        if (st.disabled) {
          ai.resolveBoost = 0; // stand-down: a disabled hull drops the bluff sting (updateResolve never runs here)
          updateDisabled(live, stepDt, now, reducedMotion);
          if (_phyOn) bounceLive(ctx, live, stepDt);
          const disRig = live.object.userData?.turretRig;
          if (disRig && nearPlayer) {
            for (let mi = 0; mi < disRig.mounts.length; mi++) {
              updateTurretAim(live.object, mi, null, stepDt, reducedMotion);
            }
          }
          // Issue #68: a disabled runner keeps its plan, its damage and its
          // place in the world — it simply cannot navigate or charge. The
          // charge is cleared here, so it can never finish on a timer it
          // banked before the hull went dark.
          const dPlan = readEscape(live.record);
          if (dPlan) {
            if (dPlan.charge > 0) dPlan.charge = 0;
            syncEscapeLive(ctx, live);
          }
          continue;
        }
        ai.t += stepDt;
        if (now >= ai.resolveAt) {
          ai.resolveAt = now + RESOLVE_INTERVAL;
          updateResolve(ctx, live, now);
        }
        if (ai.role === 'trader') tickTraderJob(ctx, live);
        else if (ai.role === 'miner') tickMinerJob(ctx, live);
        else if (ai.role === 'patrol') tickPatrolJob(ctx, live);
        // Issue #105: a standing station-security order owns this hull's motion
        // for its window, in place of the ordinary mode. Everything after it —
        // the bounce, the escape sync, the combat flag — still runs.
        const underOrders = laneClearStep(ctx, live, stepDt, now);
        if (!underOrders) switch (ai.mode) {
          case 'hunt':
            updateHunt(ctx, live, stepDt, now, reducedMotion);
            break;
          case 'duel':
            updateDuel(ctx, live, stepDt, now, reducedMotion);
            break;
          case 'flee':
            updateFlee(ctx, live, stepDt);
            break;
          case 'drift':
            updateDrift(live, stepDt, reducedMotion);
            // Issue #148: a derelict bleeds its coast off and keeps its record true.
            if (live.record && live.record.state === 'derelict') tickDerelictLive(live, stepDt);
            // Issue #147: a heaved-to trader whose boarder is gone runs.
            if (ai.heldBy) tickHeld(ctx, live, now);
            break;
          case 'route':
            updateRoute(ctx, live, stepDt, now, reducedMotion);
            break;
          case 'mine':
            updateMine(ctx, live, stepDt, now, reducedMotion);
            break;
          default:
            updateLoiter(live, stepDt);
        }
        if (_phyOn) bounceLive(ctx, live, stepDt);
        // Slew visible NPC turret mounts toward their live attack target (or smoothly back to rest).
        const npcRig = live.object.userData?.turretRig;
        if (npcRig && nearPlayer) {
          let aimPos = null;
          if (ai.phase === 'attack' && !ai.demanding && ai.band !== 'bargaining') {
            if (ai.target === 'player' && playerObj && !ctx.flags.docked) {
              aimPos = playerObj.position;
            } else if (ai.target && typeof ai.target === 'object' && ai.target.object && !ai.target.state?.destroyed) {
              aimPos = ai.target.object.position;
            }
          }
          for (let mi = 0; mi < npcRig.mounts.length; mi++) {
            updateTurretAim(live.object, mi, aimPos, stepDt, reducedMotion);
          }
        }
        // Issue #68: the escape phase machine runs HERE — after steering and
        // after the physical bounce — so arrival, the gate charge and the
        // terminal departure are decided on the hull's real end-of-frame
        // position. Cheap: one distance for ships actually fleeing.
        if (live.ai.mode === 'flee') tickEscapePhase(ctx, live, stepDt);
        // Issue #68: keep the record's escape snapshot equal to the live hull
        // every frame it is fleeing (for a far-band hull, on each 8 Hz LOD tick —
        // the hull itself only moves then) — a mid-flight save, a cull, or the
        // player's own jump then folds the TRUE position and condition back,
        // never a stale one. Runs only for ships that carry a plan (≤ MAX_LIVE
        // of them), writes in place, and allocates nothing. syncEscapeLive is
        // itself the plan guard — a hull with no plan returns immediately.
        syncEscapeLive(ctx, live);
        // Combat contribution stays near-only: the mid/far presentation tiers
        // never fly, and a live hull in the hysteresis band is not a fight.
        // While safely berthed inside a station, outside hostiles do not hold
        // the player in combat (which otherwise blocks shipyard swaps).
        if (!ctx.flags.docked && nearPlayer && ai.intent && playerObj && live.object.position.distanceTo(playerObj.position) < U.ENCOUNTER_BUBBLE) {
          combat = true;
        }
      }
      ctx.flags.combat = combat;

      // Backstop: traffic.js runs before us each frame and may splice a wreck
      // out of ctx.ships before our loop sees it. Catch combat.js's
      // npcDestroyed event so the flash/fear bookkeeping still happens once.
      for (const e of ctx.lastEvents) {
        if (e.type === 'npcDestroyed' && e.ship && e.ship.ai && !e.ship.ai.deathHandled) {
          e.ship.ai.deathHandled = true;
          handleDestroyed(ctx, e.ship, burst, reducedMotion === true); // emit is skipped: event already seen
        }
      }

      // Demand-hail release (wave 30, cross-system via ctx.lastEvents):
      // hail.js resolves demand intents and stamps live.ai.demandOutcome —
      // 'failed'/'refused' clear ai.demanding themselves and press the
      // attack; 'paid'/'bluffed' are already fleeing. On 'hailClosed',
      // release any OUTCOME-STAMPED hold still standing (outcome-gated so a
      // stale hailClosed never steals a demand that opened this frame).
      // Wave 35: the event is ship-scoped — a close names its own ship, and
      // only that ship's hold releases (an unscoped payload is a legacy
      // backstop that releases all). Hail01 defers a demand when another
      // hail is open — do not steal-release demanding on hailOpened.
      for (const e of ctx.lastEvents) {
        if (e.type === 'hailClosed') {
          for (const s of ctx.ships) {
            if (!s || !s.ai) continue;
            if (s.ai.demanding && s.ai.demandOutcome && (!e.ship || s === e.ship)) s.ai.demanding = false;
            // Issue #122: the player's terms claim lives only while that
            // hull's card is up. Any close of it (resolved, keepFiring, the
            // berth, a lapse) drops the claim on the next frame.
            if (!e.ship || s === e.ship) dropTermsClaim(s);
          }
        }
      }

      // Target availability: drop a stale selected live ship (asteroid refs
      // have no .record/.state and are left alone).
      const cur = ctx.targets.current;
      if (cur && cur.record && cur.state && (cur.state.destroyed || !ctx.ships.includes(cur))) {
        ctx.targets.current = null;
      }

      tickDeathBurst(burst, dt, reducedMotion === true, ctx.camera);
      tickPoliceLeave(ctx);
      tickPoliceCover(ctx);
    },
  };
}
