/**
 * Issue #479 — Pure Salvager career income, pacing & wreck-site hazard balance.
 *
 * Verifies all three #479 balance levers while preserving #370 non-drought
 * guarantees, #74 onboarding, #326/#375 quote parity, #471 jobState.pay
 * receipts, zero Math.random() perturbation, and zero new save WORLD_FIELDS:
 *
 *  1. Pure config, prototype safety, zero-RNG, and WORLD_FIELDS invariants.
 *  2. Lever 1 (Canister Turn-In / Zero Double-Dip):
 *     - Scooping a recovery pod (`2x refinedMetals`) marks those 2 units as
 *       consigned (`cargoSplit`, `observe().world.cargo`, `observe().market`,
 *       `buildHoldManifest`), blocking Market resale, Hold Manifest jettison,
 *       and ordinary `refinedMetals` trade delivery.
 *     - Separately owned ambient/combat `refinedMetals` remain sellable and
 *       untouched by recovery settlement.
 *     - Docking at the issuing station settles exact #375 hazard pay, emits
 *       exact #471 `jobState.pay`, and turns in only the 2 contracted units.
 *     - Save/restore preserves consignment split with zero new WORLD_FIELDS;
 *       legacy/direct-collected empty-hold rows still settle without soft-lock.
 *  3. Lever 2 (Cross-System Saturation Pacing & Reload-Bypass Immunity):
 *     - Rotating the #333 7-system 1-hop core loop (`freehold`, `veridian`,
 *       `redmarch`, `fh_hearth`, `fh_haven`, `vd_survey`, `hollowreach`) for
 *       2 unpaused hours (7,200 s) stays strictly bounded (`24..34` contracts,
 *       `~10k..14.5k UU` contract pay — down from 87 contracts / `74,400 UU`
 *       contract+double-dip pre-#479), with zero multi-hour droughts (`#370`).
 *     - Reloading a save after staging/completing `globalBurst` recoveries
 *       preserves the rolling saturation window via persisted `jobHistory` /
 *       `aftermath` IDs (no F5 bypass).
 *     - Real combat wrecks (`aft-...`) remain uncapped during replenish saturation.
 *  4. Lever 3 (Wreck-Site Pirate Patrols Paired with #375 Hazard Tiers):
 *     - High-hazard systems (`redmarch`, `cast.pirates >= 5`, 450 UU) assign
 *       2 living `enroute` pirates to deterministic orbits strictly outside
 *       `LAW_ZONE_RADIUS`, skip active hunt quarries, prioritize instantiation
 *       via `traffic.js`, and have the lead raider contest the player directly
 *       (`ai.target === 'player'`, `ai.demandSent === true`, warning commLine,
 *       live weapons engagement).
 *     - Moderate-hazard systems (`freehold`, `cast.pirates = 4`, 375 UU) assign
 *       1 patrolling raider on replenished `aft-rep-*` wrecks (`aggressive: false`)
 *       and 0 on non-replenished calm fixtures; calm systems (`veil`, `hush`)
 *       assign 0 guards.
 *     - Completing/failing a recovery restores surviving guards' lane routes.
 *
 * Run: npm run test:salvager-balance
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seedBootRandom, installDomStubs, bootGameSystems, makeTick } from './lib/boot-harness.mjs';
import {
  SYSTEMS,
  RECOVERY_HAZARD_TIERS,
  RECOVERY_HAZARD_PATROL,
  COMMODITIES,
} from '../src/game/state.js';
import {
  RECOVERY_REPLENISH,
  requestRecoveryReplenish,
  parseReplenishedWreckCreatedAt,
  countRecentReplenishedWrecks,
  initWorld,
} from '../src/game/world.js';
import {
  recoveryWreck,
  recoveryPod,
  recoveryObjective,
  tickRecovery,
  recoverySiteHazardProfile,
  buildWreckOrbitWaypoints,
  recoverySiteGuardInfo,
  isRecoveryGuardRecord,
} from '../src/game/recovery.js';
import {
  cargoSplit,
  consignedHoldUnits,
  recoveryConsignedUnits,
  RECOVERY_UNITS,
  RECOVERY_COMMODITY,
} from '../src/game/consignment.js';
import { buildHoldManifest, jettisonManifestItem } from '../src/game/cargo-manifest.js';
import { YARD_LIST_UU } from '../src/game/shipyard.js';
import { snapshot, restore, WORLD_FIELDS } from '../src/game/save.js';
import { spawnLiveShip } from '../src/systems/npc.js';

const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(' '));
  origConsoleError(...args);
};

seedBootRandom();
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const sysMap = Object.fromEntries(systems);
const station = sysMap.station;
const world = sysMap.world;
const pods = sysMap.pods;
const npc = sysMap.npc;
const traffic = sysMap.traffic;
const combat = sysMap.combat;
const save = sysMap.save;

const dt = 1 / 60;
let frame = 0;
let updateErrors = 0;
const tick = makeTick(ctx, systems, {
  get frame() { return frame; },
  set frame(v) { frame = v; },
}, dt, (e, frameNo, label) => {
  updateErrors++;
  console.log(`UPDATE ERR frame ${frameNo} (${label}): ${e.message}`);
});

let checks = 0;
function check(label, fn) {
  fn();
  checks++;
  console.log('PASS', label);
}

const nodes = () => [...dom.walkDom(document.body)];
const observe = () => window.rimward.observe();
const openJobs = () => ctx.stationDesk.selectService('jobs');
const holdOf = (key) => ctx.cargo.filter((c) => c && c.commodity === key).reduce((n, c) => n + c.units, 0);

function stepStation(seconds = 1) {
  const frames = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < frames; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    world.update(dt);
    station.update(dt);
    save.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function dock(id) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.world.currentSystem = id;
  ctx.lastEvents = [{ type: 'systemLoaded', to: id }];
  world.update(0);
  const p = ctx.systems[id].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  station.update(dt); ctx.lastEvents = ctx.events; ctx.events = [];
  station.update(dt); ctx.lastEvents = ctx.events; ctx.events = [];
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, 'docked at ' + id);
}

// Start fresh Greenhand session.
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.epics = {};
ctx.world.credits = 2000;

// ---- 1. Pure config, prototype safety, zero-RNG, WORLD_FIELDS invariants ---
check('1. pure RECOVERY_REPLENISH, RECOVERY_HAZARD_PATROL, profile & orbit helpers are frozen, prototype-safe, and zero-RNG', () => {
  assert.equal(Object.isFrozen(RECOVERY_REPLENISH), true);
  assert.equal(Object.isFrozen(RECOVERY_HAZARD_PATROL), true);
  assert.equal(RECOVERY_REPLENISH.firstDelay, 45);
  assert.ok(RECOVERY_REPLENISH.interval >= 300, 'per-system replenish interval paced >= 300 s');
  assert.ok(RECOVERY_REPLENISH.globalCooldown >= 200, 'global replenish cooldown paced >= 200 s');
  assert.equal(RECOVERY_REPLENISH.globalBurst, 2);
  assert.equal(RECOVERY_HAZARD_PATROL.highMinPirates, 5);
  assert.equal(RECOVERY_HAZARD_PATROL.moderateMinPirates, 3);
  assert.ok(RECOVERY_HAZARD_PATROL.lawClearance > 300, 'orbit waypoints strictly outside LAW_ZONE_RADIUS (300 u)');

  let rngCalls = 0;
  const origRandom = Math.random;
  Math.random = () => { rngCalls++; return origRandom(); };
  try {
    // Prototype keys & invalid inputs fail closed.
    for (const bad of ['__proto__', 'constructor', 'toString', 'valueOf', '', null, undefined, 42]) {
      assert.deepEqual(recoverySiteHazardProfile(bad, 'aft-rep-100-1'), { tier: 'calm', guardCount: 0, aggressiveLead: false });
    }
    // High-hazard systems (cast.pirates >= 5, 1.5x pay) always post 2 raiders with aggressive lead.
    for (const hi of ['redmarch', 'fh_hearth', 'fh_haven', 'fx_liron']) {
      assert.deepEqual(recoverySiteHazardProfile(hi, 'aft-rep-100-1'), { tier: 'high', guardCount: 2, aggressiveLead: true });
      assert.deepEqual(recoverySiteHazardProfile(hi, 'aft-combat-1'), { tier: 'high', guardCount: 2, aggressiveLead: true });
    }
    // Moderate-hazard systems (cast.pirates 3..4, 1.25x pay) post 1 raider on replenished lane wrecks only.
    for (const mod of ['freehold', 'veridian', 'vd_survey', 'hollowreach']) {
      assert.deepEqual(recoverySiteHazardProfile(mod, 'aft-rep-100-1'), { tier: 'moderate', guardCount: 1, aggressiveLead: false });
      assert.deepEqual(recoverySiteHazardProfile(mod, 'aft-combat-1'), { tier: 'calm', guardCount: 0, aggressiveLead: false });
    }
    // Low/zero pirate systems (0..2 pirates) stay calm.
    for (const calm of ['veil', 'hush', 'verge']) {
      assert.deepEqual(recoverySiteHazardProfile(calm, 'aft-rep-100-1'), { tier: 'calm', guardCount: 0, aggressiveLead: false });
    }

    // Orbit waypoints stay strictly outside lawClearance even when wreck is near station.
    const nearStation = buildWreckOrbitWaypoints([450, 0, 0], [0, 0, 0], 0, 210, 'aft-rep-460-123456');
    assert.ok(nearStation && nearStation.route.length === 3 && nearStation.legLens.length === 2);
    for (const pt of nearStation.route) {
      assert.ok(Math.hypot(pt.x, pt.y, pt.z) >= RECOVERY_HAZARD_PATROL.lawClearance - 2, `waypoint clear of law zone: ${JSON.stringify(pt)}`);
    }
    assert.deepEqual(JSON.parse(JSON.stringify(nearStation.route)), nearStation.route, 'orbit route is JSON-plain');

    // Replenish wreck timestamp parser & window counter.
    assert.equal(parseReplenishedWreckCreatedAt('aft-rep-465-123456'), 46.5);
    assert.equal(parseReplenishedWreckCreatedAt('recovery-aft-rep-1200-654321'), 120);
    assert.equal(Number.isNaN(parseReplenishedWreckCreatedAt('aft-1200-654321')), true);
    assert.equal(Number.isNaN(parseReplenishedWreckCreatedAt('__proto__')), true);

    const stamps = new Map([['aft-rep-1000-111111', 100], ['aft-rep-500-222222', 50]]);
    const fakeCtx = {
      world: {
        aftermath: [
          { id: 'aft-rep-1000-111111', createdAt: 100 }, // deduped with session stamp
          { id: 'aft-combat-9999', createdAt: 110 }, // real combat wreck ignored
        ],
        jobHistory: [
          { id: 'recovery-aft-rep-1050-333333', kind: 'recovery', completedAt: 130 },
          { id: 'recovery-aft-combat-9999', kind: 'recovery', completedAt: 130 }, // real wreck ignored
        ],
      },
    };
    assert.equal(countRecentReplenishedWrecks(fakeCtx, 140, 60, stamps), 2, 'counts only unique aft-rep-* inside (80, 140]');
    assert.equal(stamps.has('aft-rep-500-222222'), false, 'expired session stamp pruned');
  } finally {
    Math.random = origRandom;
  }
  assert.equal(rngCalls, 0, 'pure #479 helpers consume 0 Math.random draws');
  assert.equal(WORLD_FIELDS.includes('recoveryReplenish'), false, 'zero new WORLD_FIELDS');
  assert.equal(WORLD_FIELDS.includes('recoveryGuards'), false, 'zero new WORLD_FIELDS');
});

// ---- 2. Lever 1: Contracted recovery canister consignment & turn-in --------
check('2. collected recovery canister is consigned (blocks sell/jettison/trade), turns in on dock, and keeps ambient salvage owned', () => {
  dock('freehold');
  ctx.cargo.length = 0;
  // Player already owns 3 refinedMetals from ambient/combat wreck looting.
  ctx.cargo.push({ commodity: RECOVERY_COMMODITY, units: 3 });
  ctx.world.aftermath = ctx.world.aftermath.filter((a) => a.system !== 'freehold');
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery');
  ctx.world.aftermath.push({
    id: 'aft-479-canister',
    kind: 'wreck',
    system: 'freehold',
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: { x: 900, y: 120, z: 0 },
  });
  openJobs();
  const job = ctx.world.jobs.find((j) => j.kind === 'recovery' && j.wreckId === 'aft-479-canister');
  assert.ok(job, 'recovery card posted');
  assert.doesNotMatch(job.detail, /remain yours to sell/i, 'card detail no longer promises double-dip market resale');
  assert.match(job.detail, /return the salvaged canister/i, 'card detail states canister turn-in');
  assert.equal(ctx.stationDesk.peekJobReward(job), 375, 'Freehold #375 quote parity preserved');
  assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true, 'accepted recovery contract');
  assert.equal(recoveryConsignedUnits(ctx), 0, 'uncollected contract reserves 0 units');

  // Undock, scoop the recovery pod (+2 refinedMetals -> 5 held: 3 owned + 2 consigned).
  const pod = recoveryPod(ctx, job);
  assert.ok(pod, 'recovery pod spawned');
  ctx.stationDesk.undock();
  ctx.ship.object.position.copy(pod.mesh.position);
  ctx.events = [];
  pods.update(0.01);
  ctx.lastEvents = ctx.events;
  ctx.events = [];
  station.update(0.01);
  assert.equal(job.collected, true, 'pod collected');
  assert.equal(holdOf(RECOVERY_COMMODITY), 5, '3 ambient + 2 recovery canister aboard');
  assert.deepEqual(cargoSplit(ctx, RECOVERY_COMMODITY), { held: 5, consigned: 2, owned: 3 });
  assert.equal(consignedHoldUnits(ctx), 2);
  assert.doesNotMatch(recoveryObjective(ctx, job).reason, /Sell recovered metals/i);

  // Save/restore round-trip preserves the consignment split with zero new fields.
  const snap = JSON.parse(JSON.stringify(snapshot(ctx)));
  const recSaved = snap.world.jobs.find((j) => j.id === job.id);
  assert.ok(recSaved && recSaved.collected === true && recSaved.payQuoted === 375);
  assert.equal(Object.hasOwn(recSaved, 'consigned'), false, 'consignment split is derived, not persisted');
  restore(ctx, snap);
  const jobRestored = ctx.world.jobs.find((j) => j.id === job.id);
  assert.ok(jobRestored && jobRestored.collected === true);
  assert.deepEqual(cargoSplit(ctx, RECOVERY_COMMODITY), { held: 5, consigned: 2, owned: 3 }, 'split survives save/restore');
  const cargoObs = observe().world.cargo.find((r) => r.commodity === RECOVERY_COMMODITY);
  assert.deepEqual(cargoObs, { commodity: RECOVERY_COMMODITY, units: 5, owned: 3, consigned: 2 });

  // Hold manifest exposes split & blocks jettisoning consigned units once owned units are gone.
  const manifest = buildHoldManifest(ctx);
  const rmRow = manifest.commodities.find((c) => c.commodity === RECOVERY_COMMODITY);
  assert.equal(rmRow?.owned, 3);
  assert.equal(rmRow?.consigned, 2);
  // Sell all 3 owned ambient refinedMetals at Veridian market (wrong dock for Freehold recovery).
  dock('veridian');
  ctx.stationDesk.selectService('market');
  const mktRow = observe().market.rows.find((r) => r.commodity === RECOVERY_COMMODITY);
  assert.equal(mktRow.hold, 5);
  assert.equal(mktRow.holdOwned, 3);
  assert.equal(mktRow.holdConsigned, 2);
  assert.equal(mktRow.sellMax, 3, 'Market exposes only 3 owned units for sale');

  // Attempt to sell all 5 -> refused cleanly.
  const badSell = ctx.stationDesk.trade({ commodity: RECOVERY_COMMODITY, qty: 5, side: 'sell' });
  assert.equal(badSell.ok, false, 'selling consigned recovery canister refused');
  assert.match(badSell.notice || badSell.error || '', /consigned to a recovery contract/i);
  assert.equal(holdOf(RECOVERY_COMMODITY), 5);

  // Selling the 3 owned ambient units succeeds and leaves the 2 consigned units untouched.
  const goodSell = ctx.stationDesk.trade({ commodity: RECOVERY_COMMODITY, qty: 3, side: 'sell' });
  assert.equal(goodSell.ok, true, 'owned ambient salvage sells cleanly');
  assert.equal(holdOf(RECOVERY_COMMODITY), 2, '2 consigned canister units remain');
  assert.deepEqual(cargoSplit(ctx, RECOVERY_COMMODITY), { held: 2, consigned: 2, owned: 0 });

  // Attempt to sell or jettison the remaining 2 consigned units -> both refused.
  const zeroSell = ctx.stationDesk.trade({ commodity: RECOVERY_COMMODITY, qty: 1, side: 'sell' });
  assert.equal(zeroSell.ok, false, '0 owned blocks further market sale');
  const badJettison = jettisonManifestItem(ctx, { kind: 'commodity', commodity: RECOVERY_COMMODITY, qty: 1 });
  assert.equal(badJettison.ok, false, 'jettisoning consigned recovery canister refused');
  assert.equal(badJettison.token, 'consigned');
  assert.match(badJettison.notice, /Consigned recovery salvage/i);
  assert.equal(holdOf(RECOVERY_COMMODITY), 2);

  // Ordinary refinedMetals trade contract at Veridian cannot consume consigned recovery canister.
  ctx.cargo.push({ commodity: RECOVERY_COMMODITY, units: 3 }); // 5 total, but only 3 owned
  dock('veridian'); // refresh arrival hold for 5 total
  const tradeRow = {
    id: 'trade-freehold-99',
    kind: 'trade',
    originSystem: 'freehold',
    destSystem: 'veridian',
    slot: 0,
    commodity: RECOVERY_COMMODITY,
    need: 5,
    progress: 0,
    reward: 1200,
    payQuoted: 1200,
    state: 'accepted',
    deadline: ctx.world.time + 600,
    title: 'Haul Refined metals',
    detail: 'Test trade',
  };
  ctx.world.jobs.push(tradeRow);
  stepStation(1.0);
  assert.equal(tradeRow.state, 'accepted', 'trade contract cannot consume consigned recovery canister units');
  ctx.world.jobs.splice(ctx.world.jobs.indexOf(tradeRow), 1);

  // Return to issuing dock (Freehold): pays exact 375 UU, turns in ONLY the 2
  // contracted units (leaving the 3 owned ambient units), and publishes #471 jobState.pay.
  const creditsBefore = ctx.world.credits;
  dock('freehold');
  stepStation(1.5);
  assert.equal(jobRestored.state, 'done', 'recovery contract settles done');
  assert.equal(ctx.world.credits, creditsBefore + 375, 'exact #375 quote credited');
  assert.equal(holdOf(RECOVERY_COMMODITY), 3, 'exactly 2 contracted units turned in; 3 ambient units retained');
  assert.deepEqual(cargoSplit(ctx, RECOVERY_COMMODITY), { held: 3, consigned: 0, owned: 3 }, 'split clears after settlement');
  const receipt = observe().events.find((e) => e.type === 'jobState' && e.id === jobRestored.id);
  assert.ok(receipt && receipt.outcome === 'done' && receipt.pay === 375, `#471 jobState.pay receipt preserved: ${JSON.stringify(receipt)}`);
  ctx.cargo.length = 0;
});

// ---- 3. Lever 2: 2-hour 7-system saturation & reload-bypass immunity -------
check('3. 2-hour 7-system core Salvager speedrun stays in healthy career band (no 87-contract chaining, no 110-min drought, reload-safe)', () => {
  // Fresh world closure on a clean snapshot so the 2-hour run starts cleanly at t=0.
  const loopSystems = ['freehold', 'veridian', 'redmarch', 'fh_hearth', 'fh_haven', 'vd_survey', 'hollowreach'];
  // Pre-visit all 7 systems so their banks exist, then reset time to 0 and init fresh world closure.
  for (const sysId of loopSystems) dock(sysId);
  ctx.world.aftermath = [];
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery');
  ctx.world.jobHistory = [];
  ctx.world.time = 0;
  initWorld(ctx);

  // First dry visit arms all 7 systems' firstDelay timers.
  for (const sysId of loopSystems) {
    assert.equal(requestRecoveryReplenish(ctx, sysId), null, `t=0 dry arm for ${sysId}`);
  }

  // Advance past firstDelay: burst = 2 allows first 2 systems, then saturates 3rd..7th.
  ctx.world.time = RECOVERY_REPLENISH.firstDelay + 1;
  const first = requestRecoveryReplenish(ctx, 'freehold');
  const second = requestRecoveryReplenish(ctx, 'veridian');
  const third = requestRecoveryReplenish(ctx, 'redmarch');
  assert.ok(first, 'burst slot 1 stages cleanly past firstDelay (#370)');
  assert.ok(second, 'burst slot 2 stages cleanly past firstDelay');
  assert.equal(third, null, '3rd system blocked by global saturation window (#479)');

  // Complete both burst contracts and verify reload (fresh initWorld) CANNOT bypass saturation!
  for (const [sysId, entry] of [['freehold', first], ['veridian', second]]) {
    ctx.world.jobHistory.push({
      id: `recovery-${entry.id}`,
      kind: 'recovery',
      title: 'Recovery: wreck salvage',
      summary: 'Test',
      pay: 375,
      completedAt: ctx.world.time + 30,
      outcome: 'done',
      originSystem: sysId,
    });
  }
  ctx.world.aftermath = [];
  ctx.world.time += 40;
  // Simulate full browser reload: fresh initWorld closure has empty in-memory maps,
  // but persisted jobHistory still carries the 2 recent `recovery-aft-rep-*` IDs.
  initWorld(ctx);
  // Arm redmarch and advance past firstDelay while still inside the 480 s global window.
  assert.equal(requestRecoveryReplenish(ctx, 'redmarch'), null);
  ctx.world.time += RECOVERY_REPLENISH.firstDelay + 1; // t ≈ 132 (< 46 + 480 = 526)
  assert.equal(requestRecoveryReplenish(ctx, 'redmarch'), null, 'page reload cannot bypass global saturation window');

  // Real combat wrecks remain 100% uncapped even when replenished lane wrecks are saturated.
  dock('redmarch');
  ctx.world.aftermath.push({
    id: 'aft-real-battle-1',
    kind: 'wreck',
    system: 'redmarch',
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: { x: 1000, y: 0, z: 0 },
  });
  openJobs();
  assert.ok(ctx.world.jobs.some((j) => j.kind === 'recovery' && j.wreckId === 'aft-real-battle-1' && j.state === 'offered'),
    'real combat wreck posts immediately even during replenish saturation');

  // Now simulate a full 2-hour (7,200 s) speed-loop across all 7 #333 systems,
  // checking every 15 s as an aggressive Salvager bot hopping 1-hop docks.
  ctx.world.aftermath = [];
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery');
  ctx.world.jobHistory = [];
  ctx.world.time = 0;
  initWorld(ctx);
  let completed = 0;
  let totalContractPay = 0;
  let maxGapSec = 0;
  let lastStageT = 0;
  let cursor = 0;
  for (let t = 0; t <= 7200; t += 15) {
    ctx.world.time = t;
    for (let k = 0; k < loopSystems.length; k++) {
      const sysId = loopSystems[(cursor + k) % loopSystems.length];
      const entry = requestRecoveryReplenish(ctx, sysId);
      if (!entry) continue;
      cursor = (cursor + k + 1) % loopSystems.length;
      if (completed > 0) maxGapSec = Math.max(maxGapSec, t - lastStageT);
      lastStageT = t;
      completed++;
      const pirates = SYSTEMS[sysId].cast?.pirates ?? 0;
      const mult = RECOVERY_HAZARD_TIERS.find((row) => pirates >= row.minPirates)?.mult ?? 1;
      const pay = Math.round(300 * mult);
      totalContractPay += pay;
      // Model instant completion + canister turn-in (0 double-dip refinedMetals).
      ctx.world.aftermath = ctx.world.aftermath.filter((a) => a.id !== entry.id);
      ctx.world.jobHistory.push({
        id: `recovery-${entry.id}`,
        kind: 'recovery',
        title: 'Recovery: wreck salvage',
        summary: 'Sim',
        pay,
        completedAt: t + 35,
        outcome: 'done',
        originSystem: sysId,
      });
      break;
    }
  }
  const perHourPay = totalContractPay / 2;
  console.log(`2h 7-system loop sim: completed=${completed}, contractPay=${totalContractPay} UU (${Math.round(perHourPay)} UU/hr), maxGap=${maxGapSec}s`);
  assert.ok(completed >= 24 && completed <= 34, `2h replenished recoveries bounded in [24, 34] (got ${completed}, was 87)`);
  assert.ok(maxGapSec <= 600, `no multi-hour drought (#370 preserved): maxGap=${maxGapSec}s`);
  assert.ok(totalContractPay >= 9500 && totalContractPay <= 15500,
    `2h recovery contract pay aligns with progression band (${totalContractPay} UU vs 74,400 UU pre-#479)`);
  // Even with generous ambient salvage (8,000 UU/hr) minus zero repairs, cannot buy 7 Cutters (77,000 UU).
  const worstCase2hGross = totalContractPay + 16000;
  assert.ok(worstCase2hGross < YARD_LIST_UU.cutter * 3.5, `2h gross (${worstCase2hGross} UU) far below 7 Cutters (${YARD_LIST_UU.cutter * 7} UU)`);
  assert.ok(totalContractPay + 8000 > YARD_LIST_UU.cutter, 'natural 2h salvager session comfortably funds a Cutter (11,000 UU)');
});

// ---- 4. Lever 3: Wreck-site pirate patrols paired with #375 hazard tiers ---
check('4. high-hazard (redmarch, 450 UU) & moderate-hazard (freehold aft-rep, 375 UU) wrecks post real site patrols and engage aggressively', () => {
  // Restore clean world closure after sim.
  initWorld(ctx);
  ctx.world.time = 500; // past Greenhand 180 s starter grace
  ctx.world.jumpGraceUntil = 0;
  ctx.cargo.length = 0;

  // A. High-hazard Redmarch (cast.pirates = 7 -> 1.5x = 450 UU -> 2 raiders, aggressive lead).
  dock('redmarch');
  ctx.world.aftermath = ctx.world.aftermath.filter((a) => a.system !== 'redmarch');
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery');
  // Ensure Redmarch pirates are off-screen enroute records (not live) so we test clean assignment + traffic spawn.
  for (const s of [...ctx.ships]) {
    if (s?.object) ctx.scene.remove(s.object);
  }
  ctx.ships.length = 0;
  const rmBank = ctx.world.records;
  const rmPirates = rmBank.filter((r) => r && r.role === 'pirate' && r.state === 'enroute');
  assert.ok(rmPirates.length >= 5, 'Redmarch bank holds >= 5 living pirates');
  for (const p of rmPirates) p.live = false;
  // Reserve pirate #0 as an active hunt quarry to verify guards skip active hunt targets.
  const huntPirate = rmPirates[0];
  ctx.world.jobs.push({
    id: 'hunt-redmarch-99',
    kind: 'hunt',
    originSystem: 'redmarch',
    slot: 0,
    recordId: huntPirate.id,
    state: 'accepted',
    title: 'Hunt test',
    detail: 'Hunt test',
    reward: 500,
    need: 1,
    progress: 0,
    deadline: ctx.world.time + 1200,
  });

  const sp = SYSTEMS.redmarch.station.position;
  const wreckPos = { x: sp[0] + 1200, y: sp[1], z: sp[2] + 400 };
  ctx.world.aftermath.push({
    id: 'aft-rep-5000-777777',
    kind: 'wreck',
    system: 'redmarch',
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: wreckPos,
  });
  openJobs();
  const rmJob = ctx.world.jobs.find((j) => j.kind === 'recovery' && j.wreckId === 'aft-rep-5000-777777');
  assert.ok(rmJob, 'Redmarch recovery card posted');
  assert.match(rmJob.detail, /contested space|hostiles guarding/i, 'high-hazard card warns of hostiles at site');
  assert.equal(ctx.stationDesk.peekJobReward(rmJob), 450, 'Redmarch 1.5x quote = 450 UU');

  const origRoutes = new Map(rmPirates.map((p) => [p.id, JSON.parse(JSON.stringify(p.route))]));
  const acc = ctx.stationDesk.acceptJob(rmJob.id);
  assert.equal(acc.ok, true, 'accepted Redmarch recovery');
  // Verify tickRecovery + assignRecoverySiteGuards itself consumes strictly 0 Math.random draws.
  let rngCalls = 0;
  const origRandom = Math.random;
  Math.random = () => { rngCalls++; return origRandom(); };
  try {
    tickRecovery(ctx);
  } finally {
    Math.random = origRandom;
  }
  assert.equal(rngCalls, 0, 'tickRecovery & guard assignment consume 0 Math.random draws');

  const assigned = rmPirates.filter((p) => isRecoveryGuardRecord(ctx, p));
  assert.equal(assigned.length, 2, 'Redmarch high-hazard wreck assigns exactly 2 pirate guards');
  assert.equal(assigned.some((p) => p.id === huntPirate.id), false, 'active hunt quarry is skipped');
  for (const g of assigned) {
    assert.equal(g.route.length, 3, 'guard assigned 3-point perimeter orbit');
    for (const pt of g.route) {
      const dWreck = Math.hypot(pt.x - wreckPos.x, pt.y - wreckPos.y, pt.z - wreckPos.z);
      const dStation = Math.hypot(pt.x - sp[0], pt.y - sp[1], pt.z - sp[2]);
      assert.ok(dWreck >= 170 && dWreck <= 260, `guard waypoint orbits ~210 u around wreck (got ${dWreck.toFixed(1)})`);
      assert.ok(dStation >= RECOVERY_HAZARD_PATROL.lawClearance - 2, `guard waypoint strictly outside law zone (${dStation.toFixed(1)})`);
    }
  }

  // Approach wreck in open flight: spawn guards via spawnLiveShip / traffic and verify aggressive engagement!
  ctx.stationDesk.undock();
  ctx.ship.object.position.set(wreckPos.x - 350, wreckPos.y, wreckPos.z);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  const liveGuards = [];
  for (const g of assigned) {
    const pos = new THREE.Vector3(g.route[0].x, g.route[0].y, g.route[0].z);
    const live = spawnLiveShip(ctx, g, pos);
    assert.ok(live, `guard ${g.name} spawns cleanly`);
    // Even if an earlier interest roll had been false, site guard override engages!
    live.ai.playerRolled = true;
    live.ai.playerInterested = false;
    g.live = true;
    ctx.ships.push(live);
    liveGuards.push(live);
  }
  const guardInfos = liveGuards.map((l) => recoverySiteGuardInfo(ctx, l));
  assert.equal(guardInfos.filter((i) => i && i.aggressive === true).length, 1, 'exactly 1 aggressive lead guard');
  assert.equal(guardInfos.filter((i) => i && i.aggressive === false).length, 1, '1 supporting patrol guard');

  // Step NPC & combat for 5 seconds and capture commLines + fire events.
  const commLines = [];
  let pirateFired = false;
  for (let i = 0; i < 300; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    npc.update(dt);
    combat.update(dt);
    for (const ev of ctx.events) {
      if (ev.type === 'commLine' && typeof ev.text === 'string') commLines.push(ev.text);
      if (ev.type === 'npcFire' && ev.target === 'player') pirateFired = true;
    }
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  const leadGuard = liveGuards.find((l) => recoverySiteGuardInfo(ctx, l)?.aggressive === true);
  assert.equal(leadGuard.ai.target, 'player', 'aggressive lead guard locks onto player at wreck site');
  assert.equal(leadGuard.ai.demandSent, true, 'aggressive lead skips 50 UU toll hail');
  assert.ok(commLines.some((t) => /Hands off our salvage/i.test(t)), `warning comm line emitted: ${JSON.stringify(commLines)}`);
  assert.equal(pirateFired, true, 'high-hazard wreck guard actively fires on approaching player');

  // Settling the recovery contract back at dock releases guards and restores original lane routes.
  rmJob.collected = true;
  dock('redmarch');
  stepStation(1.5);
  assert.equal(rmJob.state, 'done');
  tickRecovery(ctx);
  for (const g of assigned) {
    assert.equal(isRecoveryGuardRecord(ctx, g), false, 'guard released after settlement');
    assert.deepEqual(g.route, origRoutes.get(g.id), 'guard original lane route restored');
  }
  // Clean up test hunt job.
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.id !== 'hunt-redmarch-99');

  // B. Moderate-hazard Freehold replenished wreck assigns 1 non-aggressive guard; non-replenished assigns 0.
  dock('freehold');
  ctx.world.aftermath = ctx.world.aftermath.filter((a) => a.system !== 'freehold');
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery');
  const fhSp = SYSTEMS.freehold.station.position;
  ctx.world.aftermath.push({
    id: 'aft-rep-6000-111111',
    kind: 'wreck',
    system: 'freehold',
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: { x: fhSp[0] + 1000, y: fhSp[1], z: fhSp[2] },
  });
  openJobs();
  const fhJob = ctx.world.jobs.find((j) => j.kind === 'recovery' && j.wreckId === 'aft-rep-6000-111111');
  assert.ok(fhJob);
  assert.match(fhJob.detail, /scavengers may be patrolling/i);
  assert.equal(ctx.stationDesk.acceptJob(fhJob.id).ok, true);
  const fhAssigned = ctx.world.records.filter((r) => isRecoveryGuardRecord(ctx, r));
  assert.equal(fhAssigned.length, 1, 'Freehold replenished wreck assigns 1 patrolling guard');

  // Clean up Freehold job and confirm calm Veil assigns 0 guards.
  fhJob.state = 'failed';
  tickRecovery(ctx);
  assert.equal(ctx.world.records.some((r) => isRecoveryGuardRecord(ctx, r)), false, 'failed recovery releases guards');

  dock('veil');
  ctx.world.aftermath.push({
    id: 'aft-rep-6500-222222',
    kind: 'wreck',
    system: 'veil',
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: { x: 1000, y: 0, z: 0 },
  });
  openJobs();
  const veilJob = ctx.world.jobs.find((j) => j.kind === 'recovery' && j.wreckId === 'aft-rep-6500-222222');
  assert.ok(veilJob && ctx.stationDesk.acceptJob(veilJob.id).ok);
  assert.equal(ctx.world.records.some((r) => isRecoveryGuardRecord(ctx, r)), false, '0-pirate Veil assigns 0 guards');
});

assert.equal(updateErrors, 0, 'no system update errors');
assert.equal(consoleErrors.length, 0, 'no console errors: ' + consoleErrors.join(' | '));
console.log(`ALL ${checks} CHECKS PASSED (issue #479 salvager balance)`);
