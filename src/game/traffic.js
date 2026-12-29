import * as THREE from 'three';
import { U, ESCAPE, SYSTEMS } from './state.js';
import { PHY } from './physics.js';
import { recordPosition, minerCountForCast } from './world.js';
import { escapeActive, readEscape } from './npc-escape.js';
import { spawnLiveShip, removeLiveShip, findHunterOf } from '../systems/npc.js';
import { isShipAssetReady, primeShipAsset } from '../systems/ship-assets.js';
import { spawnBlocked, pirateLiveCap, visualClassFor, closeSpawn, hullRadiusFor, SEPARATION_PAD } from './traffic-feel.js';
import { NEAR_CAP } from './traffic-tiers.js';
import { isRecoveryGuardRecord } from './recovery.js';
import { lawfulPatrolSpawnBoost } from './piracy-balance.js';
import { isKillContractQuarry, isJobQuarry } from './prize.js';

/**
 * Traffic — the instantiation bubble (doc §8.6).
 *
 * Persistent records (world.js) become live ships when their abstract route
 * position enters U.INSTANTIATE_RANGE of the player, and fold back into the
 * record beyond U.DEINSTANTIATE_RANGE (hysteresis). Off-screen ships never
 * run physics (§8.2); while live, npc.js drives them and the record keeps
 * advancing abstractly as their intended route — despawned enroute records
 * simply resume that route next time they materialize. Dead/captured records
 * never respawn. Cap ~10 live ships.
 *
 * During a pirateBlockade world event, pirate records are weighted toward
 * instantiation near the lane/station (longer range, priority bonus) and
 * world.js hurries their abstract routes toward the lane.
 *
 * spawnLiveShip only CONSTRUCTS the live ship; this module owns ctx.ships.
 *
 * ESCAPE OWNERSHIP (issue #68): a record carrying an active escape plan is
 * NOT an ordinary enroute hull folding back onto its lane. Nothing in this
 * pass needed to change — the two shared contracts already carry it:
 *   • removeLiveShip (npc.js) captures the runner's real position, velocity
 *     and condition into the record before the mesh goes, so the despawn
 *     below cannot lose the encounter;
 *   • recordPosition (world.js) returns the plan's tracked position, so the
 *     re-instantiation below puts the SAME hull back on its escape route
 *     rather than teleporting it onto a stale lane waypoint.
 * The one behavioral addition: a runner the player still has SELECTED holds
 * its instantiation past the hysteresis range (see the despawn pass) so an
 * active chase is not ended by an invisible line. Range culling is still a
 * rendering optimization, never an escape, and MAX_LIVE and the pirate mix
 * cap are untouched.
 *
 * Multi-system: ctx.world.records is always the CURRENT system's bank
 * (world.js swaps on 'systemLoaded'). The spawn pass is system-tagged as a
 * belt-and-suspenders guard for the jump frame itself, when jump.js has
 * already flipped ctx.world.currentSystem but world.js swaps banks a frame
 * later. jump.js empties ctx.ships at the midpoint; the despawn pass then
 * no-ops gracefully, and stale `live` flags on the old bank are healed once
 * via lastEvents. Records arriving from inter-system migration sit exactly
 * on the destination gate waypoint, so they materialize at the gate.
 */

const MAX_LIVE = NEAR_CAP; // issue #339: one shared source for the near full-sim cap
const BLOCKADE_PIRATE_RANGE_MULT = 1.3;
const BLOCKADE_PIRATE_PRIORITY = 0.5; // score multiplier: pirates spawn sooner
// Issue #505: freshly arrived escapees (arriveInSystem) receive MAX_LIVE
// ambient-eviction priority for this window so crowded hubs never starve a
// quarry the player followed through a jump gate.
export const ESCAPE_ARRIVAL_PRIORITY_WINDOW = 60;

const _pos = new THREE.Vector3();
const _skipped = [];
const _remaining = [];
const inFlightAssets = new Set();

function canonicalAssetRole(role) {
  return role === 'pirate' ? 'pirate' : 'trader';
}

function recordAssetSpecs(rec) {
  const specs = [];
  if (!rec) return specs;
  specs.push({
    faction: rec.faction,
    classKey: rec.classKey,
    role: rec.role ?? 'trader',
  });
  if (rec.qship === true && !rec.revealed) {
    specs.push({
      faction: rec.coverFaction ?? rec.faction,
      classKey: rec.coverClass ?? 'freighter',
      role: 'trader',
    });
  }
  return specs;
}

function isRecordAssetReady(rec) {
  if (!rec) return false;
  const realReady = isShipAssetReady(rec.faction, rec.classKey, rec.role ?? 'trader');
  if (!realReady) return false;
  if (rec.qship === true && !rec.revealed) {
    return isShipAssetReady(rec.coverFaction ?? rec.faction, rec.coverClass ?? 'freighter', 'trader');
  }
  return true;
}

function primeAssetSpec(faction, classKey, role = 'trader') {
  if (!faction || !classKey) return;
  const cRole = canonicalAssetRole(role);
  if (isShipAssetReady(faction, classKey, cRole)) return;
  const key = `${faction}:${classKey}:${cRole}`;
  if (inFlightAssets.has(key)) return;
  inFlightAssets.add(key);
  Promise.resolve(primeShipAsset(faction, classKey, cRole))
    .catch((error) => console.error(`NPC asset prime failed for ${key}`, error))
    .finally(() => {
      inFlightAssets.delete(key);
    });
}

function primeRecordAssets(rec) {
  const specs = recordAssetSpecs(rec);
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    primeAssetSpec(s.faction, s.classKey, s.role);
  }
}

/**
 * Collect unique { faction, classKey, role } asset specs needed for a system's
 * traffic cohort (without creating banks or consuming Math.random).
 */
export function collectSystemAssetSpecs(ctx, sysId) {
  if (typeof sysId !== 'string' || !sysId) return [];
  const specs = [];
  const seen = new Set();
  const addSpec = (faction, classKey, role) => {
    if (!faction || !classKey) return;
    const cRole = canonicalAssetRole(role);
    const key = `${faction}:${classKey}:${cRole}`;
    if (seen.has(key)) return;
    seen.add(key);
    specs.push({ faction, classKey, role: cRole });
  };
  const banks = ctx?.world?.recordBanks;
  const existingBank = banks && Array.isArray(banks[sysId]) ? banks[sysId] : null;
  if (existingBank) {
    for (let i = 0; i < existingBank.length; i++) {
      const rec = existingBank[i];
      if (!rec || rec.state === 'dead' || rec.state === 'captured') continue;
      const recSpecs = recordAssetSpecs(rec);
      for (let j = 0; j < recSpecs.length; j++) {
        addSpec(recSpecs[j].faction, recSpecs[j].classKey, recSpecs[j].role);
      }
    }
  } else if (Object.hasOwn(SYSTEMS, sysId)) {
    const def = SYSTEMS[sysId];
    const otherFaction = SYSTEMS[def.gates?.[0]?.to]?.faction ?? 'independent';
    const traderFactions = [def.faction, otherFaction, 'independent'];
    const minerFactions = [def.faction, 'independent'];
    const cast = def.cast ?? {};
    const crowd = def.crowd ?? {};
    if ((cast.traders | 0) > 0 || (crowd.traders | 0) > 0) {
      for (const fac of traderFactions) addSpec(fac, 'freighter', 'trader');
    }
    if ((cast.pirates | 0) > 0 || (crowd.pirates | 0) > 0) {
      addSpec('redledger', 'cutter', 'pirate');
      addSpec('independent', 'cutter', 'pirate');
      if ((cast.pirates | 0) > 1) addSpec(def.faction, 'freighter', 'trader');
    }
    if ((cast.patrols | 0) > 0 || (crowd.patrols | 0) > 0) {
      addSpec(def.faction, 'heavy', 'patrol');
    }
    if (minerCountForCast(cast) > 0 || (crowd.miners | 0) > 0) {
      for (const fac of minerFactions) {
        addSpec(fac, 'light', 'miner');
        addSpec(fac, 'cutter', 'miner');
      }
    }
    if (cast.ace) {
      addSpec('redledger', 'ace', 'ace');
    }
  }
  if (banks && typeof banks === 'object') {
    for (const bankId in banks) {
      if (!Object.hasOwn(banks, bankId) || !Array.isArray(banks[bankId])) continue;
      const bank = banks[bankId];
      for (let i = 0; i < bank.length; i++) {
        const rec = bank[i];
        if (!rec || rec.state !== 'inTransit' || rec.transit?.to !== sysId) continue;
        const recSpecs = recordAssetSpecs(rec);
        for (let j = 0; j < recSpecs.length; j++) {
          addSpec(recSpecs[j].faction, recSpecs[j].classKey, recSpecs[j].role);
        }
      }
    }
  }
  return specs;
}

/** Kick off parallel ship asset priming for a destination or current system. */
export function primeSystemAssets(ctx, sysId) {
  const specs = collectSystemAssetSpecs(ctx, sysId);
  for (let i = 0; i < specs.length; i++) {
    primeAssetSpec(specs[i].faction, specs[i].classKey, specs[i].role);
  }
  return specs.length;
}

/**
 * Completed station yields get spare capacity after unfinished encounters.
 * They can fold to their existing record when a new encounter needs a slot;
 * they are never permanently excluded from the finite population. Named Guns
 * and offered/accepted job quarry remain ordinary-priority candidates.
 */
function shelteredYield(ctx, rec, state = readEscape(rec)?.cond?.flags) {
  const plan = readEscape(rec);
  if (!plan || plan.phase !== 'done' || plan.reason !== 'sheltered'
    || !state || state.surrendered !== true || state.disabled || state.destroyed) return false;
  if (rec.role === 'ace' || rec.classKey === 'ace') return false;
  for (const job of ctx.world.jobs ?? []) {
    if (job.state !== 'offered' && job.state !== 'accepted') continue;
    if (job.recordId === rec.id) return false;
    if (job.kind === 'bounty' && job.target === rec.name && job.system === rec.system) return false;
  }
  return true;
}

/**
 * Issue #505: true when `rec` recently arrived in `sysId` through a jump gate
 * via an escape crossing (`world.js` `arriveInSystem` stamps `phase: 'done'`,
 * `reason: 'departed'`, `from: destId`, `updatedAt: now`). Pure, zero-RNG.
 */
export function isRecentEscapedArrival(ctx, rec, sysId) {
  if (!rec || typeof rec !== 'object' || rec.state !== 'enroute') return false;
  if (typeof sysId !== 'string' || !sysId) return false;
  if (rec.system && rec.system !== sysId) return false;
  const plan = readEscape(rec);
  if (!plan || plan.phase !== 'done' || plan.reason !== 'departed' || plan.from !== sysId) return false;
  const now = ctx?.world?.time;
  if (!Number.isFinite(now) || !Number.isFinite(plan.updatedAt)) return false;
  const age = now - plan.updatedAt;
  return age >= 0 && age <= ESCAPE_ARRIVAL_PRIORITY_WINDOW;
}

/**
 * Issue #505: active kill-contract quarry (accepted war/hunt/bounty) or
 * freshly arrived escaped hull in `sysId`. Gets ambient-eviction priority at
 * MAX_LIVE and protection from eviction so crowded hubs never starve quarries.
 */
export function isPriorityTrafficRecord(ctx, rec, sysId) {
  if (!rec || typeof rec !== 'object') return false;
  if (rec.state !== 'enroute' && rec.state !== 'derelict') return false;
  if (typeof sysId === 'string' && sysId && rec.system && rec.system !== sysId) return false;
  if (isKillContractQuarry(ctx, rec)) return true;
  return isRecentEscapedArrival(ctx, rec, sysId);
}

/**
 * Issue #505: choose one unengaged ambient hull to fold back to its record at
 * MAX_LIVE so a priority record (active kill-contract quarry, arrived escapee,
 * recovery guard, or fear-escalated patrol) can materialize.
 *
 * Never evicts the player's selected lock, disabled hulls, recently hit hulls,
 * active combatants/hunted hulls, Named Aces, recovery guards, active escapees,
 * priority quarries/arrivals, or job-bound hulls.
 *
 * Always prefers the farthest eligible hull beyond ENCOUNTER_BUBBLE; when
 * `allowCloseCrowd` is true (active kill-contract quarry or arrived escapee)
 * and every eligible ambient hull sits inside ENCOUNTER_BUBBLE (crowded hub),
 * falls back to the farthest eligible `crowd-*` hull first, then the farthest
 * eligible ambient hull.
 */
export function pickAmbientEvictionTarget(ctx, curSys, opts = {}) {
  const ships = ctx?.ships;
  const pp = ctx?.ship?.object?.position;
  if (!Array.isArray(ships) || !pp) return null;
  const skipRole = typeof opts.skipRole === 'string' && opts.skipRole ? opts.skipRole : null;
  const allowCloseCrowd = opts.allowCloseCrowd === true;
  const now = ctx?.world?.time;

  let farCandidate = null;
  let farDist = U.ENCOUNTER_BUBBLE;
  let closeCrowdCandidate = null;
  let closeCrowdDist = -1;
  let closeAnyCandidate = null;
  let closeAnyDist = -1;

  for (let i = ships.length - 1; i >= 0; i--) {
    const live = ships[i];
    if (!live || !live.object || !live.record) continue;
    if (ctx.targets?.current === live) continue;
    if (skipRole && live.role === skipRole) continue;
    if (live.state?.disabled === true || live.state?.destroyed === true) continue;
    if (Number.isFinite(now) && Number.isFinite(live.state?.lastHitAt)
      && now - live.state.lastHitAt <= ESCAPE.pressureRecent) continue;
    if (live.ai?.target || live.ai?.intent || findHunterOf(ctx, live)) continue;
    const rec = live.record;
    if (rec.role === 'ace' || rec.classKey === 'ace') continue;
    if (isRecoveryGuardRecord(ctx, rec) || escapeActive(rec)) continue;
    if (isPriorityTrafficRecord(ctx, rec, curSys) || isJobQuarry(ctx, rec)) continue;
    const d = live.object.position.distanceTo(pp);
    if (!Number.isFinite(d)) continue;
    if (d > farDist) {
      farDist = d;
      farCandidate = live;
    } else if (allowCloseCrowd) {
      const isCrowd = typeof rec.id === 'string' && rec.id.startsWith('crowd-');
      if (isCrowd && d > closeCrowdDist) {
        closeCrowdDist = d;
        closeCrowdCandidate = live;
      }
      if (d > closeAnyDist) {
        closeAnyDist = d;
        closeAnyCandidate = live;
      }
    }
  }
  return farCandidate || closeCrowdCandidate || closeAnyCandidate || null;
}

export function initTraffic(ctx) {
  ctx.ships = ctx.ships ?? [];
  let primedJumpDest = null;
  let primedSystemId = null;
  let arrivalClearUntil = -1;

  return {
    update(dt) {
      const playerObj = ctx.ship.object;
      if (!playerObj) return;
      const pp = playerObj.position;
      const blockade = ctx.world.activeEvent?.kind === 'pirateBlockade';

      // Warp-window parallel asset priming: start loading destination GLBs as
      // soon as a jump destination is locked (p = 0 -> 0.5 -> 1.0).
      const jumpDest = ctx.gate?.jumping === true && typeof ctx.gate.destination === 'string' && ctx.gate.destination
        ? ctx.gate.destination
        : null;
      if (jumpDest) {
        if (primedJumpDest !== jumpDest) {
          primedJumpDest = jumpDest;
          primeSystemAssets(ctx, jumpDest);
        }
      } else {
        primedJumpDest = null;
      }

      // Jump handoff: ctx.ships was emptied by jump.js, so any record still
      // flagged live (in ANY bank) is stale — clear flags once, next frame.
      for (const ev of ctx.lastEvents) {
        if (ev.type !== 'systemLoaded') continue;
        primedSystemId = null;
        if (ctx.gate?.jumping === true) arrivalClearUntil = (ctx.world.time ?? 0) + 10;
        const banks = ctx.world.recordBanks;
        if (!banks) break;
        for (const sysId in banks) {
          const bank = banks[sysId];
          for (let i = 0; i < bank.length; i++) bank[i].live = false;
        }
      }

      const curSys = ctx.world.currentSystem;
      const records = ctx.world.records;
      const patrolBoost = lawfulPatrolSpawnBoost(ctx, curSys);
      if (primedSystemId !== curSys && Array.isArray(records) && records.length > 0 && (!records[0].system || records[0].system === curSys)) {
        primedSystemId = curSys;
        for (let i = 0; i < records.length; i++) {
          const rec = records[i];
          if (!rec || rec.state === 'dead' || rec.state === 'captured') continue;
          primeRecordAssets(rec);
        }
      }

      // Despawn pass: beyond hysteresis range, or the record ended while live
      // (captured towed away; destroyed ships are removed by npc.js itself).
      for (let i = ctx.ships.length - 1; i >= 0; i--) {
        const live = ctx.ships[i];
        const rec = live.record;
        const d = live.object.position.distanceTo(pp);
        // Beyond hysteresis range, or the record ended while live. npc.js
        // marks death exactly once and leaves the splice to us (agreed).
        // inTransit is defensive: migration only picks off-screen records,
        // but a ship mid-jump bookkeeping must never linger.
        const ended = rec.state === 'captured' || rec.state === 'dead' || rec.state === 'inTransit';
        // Issue #68: the ONE case the fold must not swallow is the chase the
        // player is actively flying. A hull the player still has SELECTED and
        // that is running for a real refuge stays instantiated past the
        // hysteresis range, so the pursuit reads as a pursuit instead of the
        // target evaporating at an invisible line. It counts against the same
        // MAX_LIVE as everything else, and the moment the player drops the
        // lock (or the escape resolves) it culls like any other ship.
        const chased = !ended && ctx.targets && ctx.targets.current === live && escapeActive(rec);
        if ((d > U.DEINSTANTIATE_RANGE && !chased) || ended) {
          removeLiveShip(ctx, live);
          if (ctx.ships[i] === live) ctx.ships.splice(i, 1);
          rec.live = false;
        }
      }

      // Spawn pass: during occluded second half of warp (p = 0.5 -> 1.0),
      // pre-populate up to MAX_LIVE across roles; in normal flight, strictly
      // at most one instantiation per frame.
      const warpingIn = ctx.gate?.jumping === true && ctx.gate.destination === curSys && (ctx.gate.progress ?? 0) >= 0.5;
      const arrivalHoldActive = warpingIn || (ctx.world.time ?? 0) < arrivalClearUntil;
      const maxSpawns = warpingIn ? Math.max(1, MAX_LIVE - ctx.ships.length) : 1;
      const roleCounts = { trader: 0, pirate: 0, patrol: 0, miner: 0, ace: 0 };

      for (let spawned = 0; spawned < maxSpawns; spawned++) {
        let retire = null;
        let retireFor = '';
        if (ctx.ships.length >= MAX_LIVE) {
          if (ctx.ships.length > MAX_LIVE) break;
          for (let i = ctx.ships.length - 1; i >= 0; i--) {
            const live = ctx.ships[i];
            const recentHit = Number.isFinite(live.state?.lastHitAt)
              && ctx.world.time - live.state.lastHitAt <= ESCAPE.pressureRecent;
            if (ctx.targets?.current !== live && shelteredYield(ctx, live.record, live.state)
              && !recentHit && !live.ai?.target && !live.ai?.intent && !findHunterOf(ctx, live)) {
              retire = live;
              retireFor = 'sheltered';
              break;
            }
          }
          if (!retire) {
            // Issue #505: active kill-contract quarries (war/hunt/bounty) and
            // freshly arrived escaped hulls within INSTANTIATE_RANGE get first
            // ambient-eviction claim at MAX_LIVE (also priming foreign assets
            // immediately while capped so arrived quarries never stall).
            let priorityPending = false;
            for (let r = 0; r < records.length; r++) {
              const rec = records[r];
              if (!rec || rec.live || rec.assetPending) continue;
              if (!isPriorityTrafficRecord(ctx, rec, curSys)) continue;
              recordPosition(rec, _pos);
              if (_pos.distanceTo(pp) > U.INSTANTIATE_RANGE) continue;
              if (!isRecordAssetReady(rec)) {
                primeRecordAssets(rec);
                continue;
              }
              priorityPending = true;
              break;
            }
            if (priorityPending) {
              retire = pickAmbientEvictionTarget(ctx, curSys, { allowCloseCrowd: true });
              if (retire) retireFor = 'priorityQuarry';
            }
          }
          if (!retire) {
            // Issue #479: if an unspawned recovery-site guard is within
            // INSTANTIATE_RANGE, retire the farthest unengaged ambient hull
            // beyond ENCOUNTER_BUBBLE so crowded stations never starve wreck patrols.
            let guardPending = false;
            for (let r = 0; r < records.length; r++) {
              const rec = records[r];
              if (!rec || rec.live || rec.state !== 'enroute') continue;
              if (rec.system && rec.system !== curSys) continue;
              if (!isRecoveryGuardRecord(ctx, rec)) continue;
              recordPosition(rec, _pos);
              if (_pos.distanceTo(pp) <= U.INSTANTIATE_RANGE && isRecordAssetReady(rec)) {
                guardPending = true;
                break;
              }
            }
            if (guardPending) {
              retire = pickAmbientEvictionTarget(ctx, curSys);
              if (retire) retireFor = 'recoveryGuard';
            } else if (patrolBoost.active) {
              // Issue #496: in lawful space at fear >= 50, prevent ambient crowd
              // traders from starving the local patrol response bubble.
              let livePatrols = 0;
              for (let i = 0; i < ctx.ships.length; i++) {
                if (ctx.ships[i]?.role === 'patrol') livePatrols++;
              }
              if (livePatrols < patrolBoost.minLivePatrols) {
                const patrolRange = U.INSTANTIATE_RANGE * patrolBoost.rangeMult;
                let patrolPending = false;
                for (let r = 0; r < records.length; r++) {
                  const rec = records[r];
                  if (!rec || rec.live || rec.state !== 'enroute' || rec.role !== 'patrol') continue;
                  if (rec.system && rec.system !== curSys) continue;
                  recordPosition(rec, _pos);
                  if (_pos.distanceTo(pp) <= patrolRange && isRecordAssetReady(rec)) {
                    patrolPending = true;
                    break;
                  }
                }
                if (patrolPending) {
                  retire = pickAmbientEvictionTarget(ctx, curSys, { skipRole: 'patrol' });
                  if (retire) retireFor = 'patrolBoost';
                }
              }
            }
          }
          if (!retire) break;
        }
        // Clearance and mix are measured against the proposed post-fold bubble.
        // Do not actually remove anything until a ready replacement is found.
        _remaining.length = 0;
        let pirateLive = 0;
        roleCounts.trader = 0; roleCounts.pirate = 0; roleCounts.patrol = 0; roleCounts.miner = 0; roleCounts.ace = 0;
        for (let i = 0; i < ctx.ships.length; i++) {
          const s = ctx.ships[i];
          if (s === retire) continue;
          _remaining.push(s);
          if (s.role === 'pirate') pirateLive++;
          if (Object.hasOwn(roleCounts, s.role)) roleCounts[s.role]++;
        }
        const pirateCap = pirateLiveCap(_remaining.length + 1, blockade);

        const recCount = records.length;
        _skipped.length = 0;
        let best = null;
        for (let attempt = 0; attempt < recCount; attempt++) {
          best = null;
          let bestScore = Infinity;
          let bestFinished = true;
          let bestPriority = false;
          for (let i = 0; i < recCount; i++) {
            const rec = records[i];
            // Issue #148: a derelict record instantiates too — as the dead hull.
            if (rec.live || rec.assetPending || (rec.state !== 'enroute' && rec.state !== 'derelict')) continue;
            const finished = shelteredYield(ctx, rec);
            // Never exchange one finished encounter for another at the cap.
            if (retire && finished) continue;
            // Stale-bank guard: on the jump frame records still point at the old
            // system's bank while currentSystem has already flipped. Untagged
            // legacy records (wave-1 saves) pass through.
            if (rec.system && rec.system !== curSys) continue;
            if (_skipped.includes(rec)) continue;
            const isPriority = isPriorityTrafficRecord(ctx, rec, curSys);
            // When eviction was triggered for a priority quarry/arrival, only
            // admit a priority quarry/arrival — never let a closer ambient hull
            // steal the evicted slot.
            if (retireFor === 'priorityQuarry' && !isPriority) continue;
            recordPosition(rec, _pos);
            const d = _pos.distanceTo(pp);
            let range = U.INSTANTIATE_RANGE;
            if (blockade && rec.role === 'pirate') range *= BLOCKADE_PIRATE_RANGE_MULT;
            else if (patrolBoost.active && rec.role === 'patrol') range *= patrolBoost.rangeMult;
            if (d > range) continue;
            // Avoid arrival-gate clumping during warp emergence and arrival
            // staging (exempt active escapees, priority quarries/arrivals, and
            // authored sit-on pirates/aces).
            const close = closeSpawn(d);
            const sitOnSpecial = close
              && (rec.role === 'pirate' || rec.role === 'ace')
              && !(typeof rec.id === 'string' && rec.id.startsWith('crowd-'));
            if (arrivalHoldActive && !escapeActive(rec) && !isPriority && !sitOnSpecial && d < 240) continue;
            // Never pop an ambient hull directly into a moving player's forward flight corridor.
            const pv = ctx.ship?.velocity;
            if (pv && !escapeActive(rec) && !isPriority) {
              const pSpdSq = pv.x * pv.x + pv.y * pv.y + pv.z * pv.z;
              if (pSpdSq > 6400) {
                const pSpd = Math.sqrt(pSpdSq);
                const rx = _pos.x - pp.x;
                const ry = _pos.y - pp.y;
                const rz = _pos.z - pp.z;
                const ahead = (rx * pv.x + ry * pv.y + rz * pv.z) / pSpd;
                const ownR = hullRadiusFor(visualClassFor(rec));
                const stopBand = Math.max(120, pSpd * 0.6 + ownR);
                if (ahead > -20 && ahead < stopBand) {
                  const latSq = Math.max(0, d * d - ahead * ahead);
                  const corridorR = ownR + 2.4 + 28;
                  if (latSq < corridorR * corridorR) continue;
                }
              }
            }
            // Non-blocking asset check: prime any unready record in parallel
            // and keep scanning so ready candidates materialize immediately.
            if (!isRecordAssetReady(rec)) {
              primeRecordAssets(rec);
              continue;
            }
            const recGuard = isRecoveryGuardRecord(ctx, rec);
            let score = blockade && rec.role === 'pirate' ? d * BLOCKADE_PIRATE_PRIORITY : d;
            if (patrolBoost.active && rec.role === 'patrol') score *= patrolBoost.scoreMult;
            if (recGuard) score *= 0.35;
            if (!close && !recGuard && !isPriority && !(blockade && rec.role === 'pirate')) {
              const rc = roleCounts[rec.role] ?? 0;
              if (rc === 0) score *= 0.55;
              else if (rc === 1) score *= 0.80;
            }
            const beatsBest = !best
              || (bestFinished && !finished)
              || (bestFinished === finished && isPriority && !bestPriority)
              || (bestFinished === finished && isPriority === bestPriority && score < bestScore);
            if (beatsBest) {
              bestScore = score;
              bestFinished = finished;
              bestPriority = isPriority;
              best = rec;
            }
          }
          if (!best) break;
          recordPosition(best, _pos);
          const close = closeSpawn(_pos.distanceTo(pp));
          // Sit-on authored pirates (Callow, Named Guns), active recovery-site
          // guards, and priority kill-contract quarries / arrived escapees must
          // instantiate without being starved by ambient crowd pirates.
          if (!close && !blockade && !isRecoveryGuardRecord(ctx, best)
            && !isPriorityTrafficRecord(ctx, best, curSys)
            && best.role === 'pirate' && pirateLive + 1 > pirateCap) {
            _skipped.push(best);
            best = null;
            continue;
          }
          if (!close && spawnBlocked(_pos, visualClassFor(best), _remaining)) {
            _skipped.push(best);
            best = null;
            continue;
          }
          break;
        }
        if (!best) break;
        recordPosition(best, _pos);
        // Never materialize a live hull inside the mega-station superstructure or
        // dock canyon walls (even from legacy/saved route[0] coordinates).
        const stObjPos = ctx.station?.position ?? ctx.config?.world?.stationPosition;
        if (stObjPos && Number.isFinite(stObjPos.x) && Number.isFinite(stObjPos.z)) {
          const stCol = ctx.station?.collider;
          const stOuter = stCol && stCol.outerRadius > 0
            ? (stCol.outerRadius * (stCol.scale || 1))
            : (PHY.STATION_EXTERIOR_RADIUS || PHY.STATION_CYL_RADIUS);
          const ownHullR = hullRadiusFor(visualClassFor(best));
          const minStClear = Math.max(PHY.STATION_EXTERIOR_RADIUS || 0, stOuter + 24) + ownHullR + 20;
          const sdx = _pos.x - stObjPos.x;
          const sdy = _pos.y - stObjPos.y;
          const sdz = _pos.z - stObjPos.z;
          const stDist = Math.hypot(sdx, sdy, sdz);
          if (stDist < minStClear) {
            if (sdx > 80 && Math.abs(sdz) < 220 && Math.abs(sdy) < 160) {
              // Departing the +X dock side: stage cleanly straight out the open canyon mouth.
              _pos.set(stObjPos.x + minStClear, stObjPos.y + 12, stObjPos.z);
            } else if (stDist > 1e-4) {
              const s = minStClear / stDist;
              _pos.set(stObjPos.x + sdx * s, stObjPos.y + sdy * s, stObjPos.z + sdz * s);
            } else {
              _pos.set(stObjPos.x + minStClear, stObjPos.y + 12, stObjPos.z);
            }
          }
        }
        // Never materialize a live hull overlapping the player's collision sphere.
        const minPlayerClear = hullRadiusFor(visualClassFor(best)) + 2.4 + SEPARATION_PAD + 4;
        const playerDist = _pos.distanceTo(pp);
        if (playerDist < minPlayerClear) {
          if (playerDist > 1e-4) {
            const push = (minPlayerClear - playerDist) / playerDist;
            _pos.x += (_pos.x - pp.x) * push;
            _pos.y += (_pos.y - pp.y) * push;
            _pos.z += (_pos.z - pp.z) * push;
          } else {
            _pos.x += minPlayerClear;
          }
        }
        const live = spawnLiveShip(ctx, best, _pos);
        if (live) {
          if (retire) {
            removeLiveShip(ctx, retire);
            ctx.ships.splice(ctx.ships.indexOf(retire), 1);
            retire.record.live = false;
          }
          if (!ctx.ships.includes(live)) ctx.ships.push(live);
          best.live = true;
        } else {
          break;
        }
      }
    },
  };
}
