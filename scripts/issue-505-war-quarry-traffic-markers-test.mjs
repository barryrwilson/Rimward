/**
 * Issue #505 — War quarry MAX_LIVE crowd eviction, disjoint patrol naming,
 * contract-target HUD/System Chart markers, and Agent API v2 parity.
 *
 * Verifies:
 *   A. Disjoint patrol naming across all 101 systems + repeated war replenishes:
 *      - Exact 101-system `ensureBank` Math.random() draw parity (5,892 draws)
 *      - Zero name overlap between featured/replenished war patrols (`rec-N`)
 *        and ANY trader, miner, pirate, Q-ship cover, ace, or `crowd-*` ship
 *        (including `CrowdPatrol`) across all 101 systems
 *      - Zero overlap with Named Guns / Aces; authored PATROL_NAMES preserved
 *   B. `traffic.js` MAX_LIVE eviction & arrival priority:
 *      - Pure helpers (`isRecentEscapedArrival`, `isPriorityTrafficRecord`,
 *        `pickAmbientEvictionTarget`) fail closed and respect all protection guards
 *      - Crowded `redmarch` hub with MAX_LIVE = 10 ambient ships packed inside
 *        ENCOUNTER_BUBBLE immediately evicts an unengaged ambient hull to spawn:
 *          1. an accepted war-contract quarry entering INSTANTIATE_RANGE
 *          2. an escaped hull arriving via real `world.js` `arriveInSystem`
 *             (even during `arrivalHoldActive` and without `systemLoaded`)
 *          3. an accepted hunt/bounty pirate even when `pirateCap` is saturated
 *      - Active priority quarries are never evicted by ambient traffic, recovery
 *        guards, or patrol boost; `ctx.ships.length <= 10` on every frame
 *   C. `prize.js` + `observe()` positive contract identification & Q-ship safety:
 *      - Bound war patrol vs same-name + same-faction civilian trader (`Gilt Whisper`):
 *        `targets.nearby[]` and `targets.current` expose mask-safe `role`,
 *        `recordId`, `isContractTarget`, and `contract: true` ONLY on the bound quarry
 *      - `jobs.active[]` & `jobs.offers[]` expose `recordId` on `war`/`hunt` rows
 *        and `objective` on accepted `war` rows (never `lastSeen`/`heat` on `war`)
 *      - Masked Q-ship keeps `role: 'trader'` until Mk II scanner pierces it
 *   D. `warQuarryObjective` witness safety, bearing math, & state transitions:
 *      - Off-screen (> 1000 u) and live in-system targets report exact unit
 *        bearing, range, `live` flag, and authored coordinate-free `sector`
 *      - Docked, in-transit inbound, different-system, 3rd-system witness-safe
 *        non-leakage, expired, and prototype-polluted jobs fail closed
 *   E. HUD flight marker, Target Bracket/Rail `CONTRACT` badges, Contact Arc &
 *      System Chart reticles:
 *      - Off-screen/dead-astern clamps to edge with `.is-war-target.is-offscreen`
 *        + rotated `.rw-chartmark-arrow`; on-screen hides arrow and never yields
 *      - Stacked war contracts on the same `recordId` dedupe to 1 HUD marker
 *      - Locking the bound quarry hides `.rw-chartmark.is-war-target` and prints
 *        `CONTRACT` on both `.rw-target-meta` and `.rw-tgt-name`; same-name
 *        civilian never prints `CONTRACT`
 *      - System Chart renders & live-updates `.rw-system-war-target-ring` + label
 *        with zero `three` import
 *   F. Architecture & persistence invariants:
 *      - 0 new WORLD_FIELDS, 0 new EVENT_TYPES, 0 persisted marker/objective
 *        fields on jobs, 0 Math.random() draws in observation/marker paths,
 *        and `escapePlan.updatedAt` survives `save.js` snapshot/restore.
 *
 * Run: npm run test:war-quarry-traffic-markers
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';

let checks = 0;
async function check(label, fn) {
  await fn();
  checks++;
  console.log('PASS', label);
}

function assertZeroRng(label, fn) {
  const orig = Math.random;
  let calls = 0;
  Math.random = () => { calls++; return orig(); };
  try {
    return fn();
  } finally {
    Math.random = orig;
    assert.equal(calls, 0, `${label}: expected 0 Math.random() draws, got ${calls}`);
  }
}

const isUnit = (b) => Array.isArray(b) && b.length === 3 && b.every(Number.isFinite)
  && Math.abs(Math.hypot(b[0], b[1], b[2]) - 1) < 1e-6;

// Measure fresh boot Math.random() draws BEFORE any standalone module imports.
seedBootRandom();
let realBootDraws = 0;
const dom = installDomStubs();
const boot = await (async () => {
  const orig = Math.random;
  Math.random = () => { realBootDraws++; return orig(); };
  try {
    return await bootGameSystems();
  } finally {
    Math.random = orig;
  }
})();
const { ctx, systems, binds } = boot;
const sysMap = Object.fromEntries(systems);
const worldSys = sysMap.world;
const trafficSys = sysMap.traffic;
const hudSys = sysMap.hud;

const { SYSTEMS, U, ESCAPE, ACES, NAMED_GUNS } = await import('../src/game/state.js');
const { ensureBank, requestWarReplenish } = await import('../src/game/world.js');
const { replanEscape, readEscape } = await import('../src/game/npc-escape.js');
const { isActiveContractTargetRecord, isContractTargetRecord } = await import('../src/game/prize.js');
const {
  ESCAPE_ARRIVAL_PRIORITY_WINDOW,
  isRecentEscapedArrival,
  isPriorityTrafficRecord,
  pickAmbientEvictionTarget,
} = await import('../src/game/traffic.js');
const {
  describePatrolSector,
  collectWarQuarryMarkers,
  warQuarryObjective,
} = await import('../src/game/war-target.js');
const { buildObservation } = await import('../src/game/agent-observe.js');
const { primeShipAsset } = await import('../src/systems/ship-assets.js');
const { buildSystemChartModel, renderSystemChart, systemChartIdentity } = await import('../src/systems/systemchart.js');
const { WORLD_FIELDS } = await import('../src/game/save.js');
const { EVENT_TYPES } = await import('../src/game/agent-schema.js');

// ---------------------------------------------------------------------------
// A. Disjoint patrol naming across all 101 systems + exact RNG draw parity
// ---------------------------------------------------------------------------
await check('A1 all 101 systems keep exact 5,892 ensureBank draws and disjoint patrol names', () => {
  seedBootRandom();
  const origRandom = Math.random;
  let bankDraws = 0;
  Math.random = () => { bankDraws++; return origRandom(); };
  const probeCtx = { world: { recordBanks: {} } };
  try {
    for (const sysId of Object.keys(SYSTEMS)) {
      ensureBank(probeCtx, sysId);
    }
  } finally {
    Math.random = origRandom;
  }
  assert.equal(bankDraws, 5892, `exact 101-system ensureBank draws: got ${bankDraws}`);

  const featuredPatrolNames = new Set();
  const crowdPatrolNames = new Set();
  const nonPatrolNames = new Set();
  const namedGuns = new Set([ACES.hunter.name, ACES.illyx.name, ...(NAMED_GUNS.aspirants?.names ?? [])]);

  for (const [sysId, bank] of Object.entries(probeCtx.world.recordBanks)) {
    for (const rec of bank) {
      const isCrowd = typeof rec.id === 'string' && rec.id.startsWith('crowd-');
      if (rec.role === 'patrol' && !isCrowd) {
        featuredPatrolNames.add(rec.name);
        assert.ok(!namedGuns.has(rec.name), `${sysId}/${rec.id}: patrol collides with Named Gun`);
      } else if (rec.role === 'patrol' && isCrowd) {
        crowdPatrolNames.add(rec.name);
      } else {
        nonPatrolNames.add(rec.name);
        if (rec.coverName) nonPatrolNames.add(rec.coverName);
      }
    }
  }

  for (const name of featuredPatrolNames) {
    assert.equal(nonPatrolNames.has(name), false, `featured patrol "${name}" collided with a civilian/pirate/cover name`);
    assert.equal(crowdPatrolNames.has(name), false, `featured patrol "${name}" collided with a crowd patrol name`);
  }
  for (const name of crowdPatrolNames) {
    assert.equal(nonPatrolNames.has(name), false, `crowd patrol "${name}" collided with a civilian/pirate/cover name`);
  }

  // Authored PATROL_NAMES stay byte-identical.
  const authoredNames = (sysId) => probeCtx.world.recordBanks[sysId]
    .filter((r) => r.role === 'patrol' && !r.id.startsWith('crowd-'))
    .map((r) => r.name);
  assert.deepEqual(authoredNames('freehold'), ['Watchful Apt', 'Lancer Po']);
  assert.deepEqual(authoredNames('veridian'), ['Steadfast Ivo', 'Pale Warrant', 'Crescent Anh']);
  assert.deepEqual(authoredNames('redmarch'), ['Assessor Vex']);
});

await check('A2 exact boot RNG draw parity (72,386) and 25 replenished war patrols never collide with civilians', () => {
  assert.equal(realBootDraws, 72386, `boot draws exact parity: got ${realBootDraws}`);

  // Build full galaxy civilian name set from a separate clean context.
  const refCtx = { world: { recordBanks: {} } };
  const allCivilianAndCrowd = new Set();
  for (const sysId of Object.keys(SYSTEMS)) {
    for (const r of ensureBank(refCtx, sysId)) {
      const isCrowd = typeof r.id === 'string' && r.id.startsWith('crowd-');
      if (r.role !== 'patrol' || isCrowd) {
        allCivilianAndCrowd.add(r.name);
        if (r.coverName) allCivilianAndCrowd.add(r.coverName);
      }
    }
  }

  ensureBank(ctx, 'redmarch');
  ensureBank(ctx, 'veridian');
  const namedGuns = new Set([ACES.hunter.name, ACES.illyx.name, ...(NAMED_GUNS.aspirants?.names ?? [])]);
  const replenished = [];
  for (let i = 0; i < 25; i++) {
    const sysId = i % 2 === 0 ? 'redmarch' : 'veridian';
    for (const r of ctx.world.recordBanks[sysId]) {
      if (r.role === 'patrol' && /^rec-/.test(String(r.id))) r.state = 'dead';
    }
    const fresh = requestWarReplenish(ctx, sysId);
    assert.ok(fresh, `replenish #${i} produced patrol in ${sysId}`);
    assert.equal(allCivilianAndCrowd.has(fresh.name), false, `replenished "${fresh.name}" never collides with any civilian/crowd in 101 systems`);
    assert.equal(namedGuns.has(fresh.name), false, `replenished "${fresh.name}" is never a Named Gun`);
    replenished.push(fresh.name);
  }
  assert.equal(new Set(replenished).size, replenished.length, 'all 25 replenished war patrol names are unique');
});

// Start a fresh greenhand session.
for (const n of dom.walkDom(document.body)) {
  if (n.dataset?.titleAction === 'new') { n.click(); break; }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.flags.docked = false;
ctx.agent.optIn = true;

const DT = 1 / 60;
function tick(n, subset = systems) {
  for (let i = 0; i < n; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, s] of subset) s.update?.(DT);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function switchSystem(sysId) {
  for (const live of [...ctx.ships]) binds.removeLiveShip(ctx, live);
  ctx.ships.length = 0;
  ctx.targets.current = null;
  ctx.flags.docked = false;
  ctx.world.currentSystem = sysId;
  ctx.lastEvents = [{ type: 'systemLoaded', to: sysId }];
  worldSys.update(0);
  trafficSys.update(0);
  ctx.lastEvents = [];
}

// Prime assets needed for redmarch/veridian live traffic tests.
await Promise.all([
  primeShipAsset('redledger', 'freighter', 'trader'),
  primeShipAsset('redledger', 'heavy', 'patrol'),
  primeShipAsset('redledger', 'cutter', 'pirate'),
  primeShipAsset('independent', 'freighter', 'trader'),
  primeShipAsset('independent', 'cutter', 'pirate'),
  primeShipAsset('veridian', 'heavy', 'patrol'),
  primeShipAsset('freehold', 'freighter', 'trader'),
  primeShipAsset('freehold', 'cutter', 'pirate'),
]);

// ---------------------------------------------------------------------------
// B. traffic.js MAX_LIVE crowd eviction & arrival priority
// ---------------------------------------------------------------------------
await check('B1 pure traffic helpers fail closed and enforce arrival window + eviction protection', () => {
  assert.equal(isRecentEscapedArrival(null, null, 'redmarch'), false);
  assert.equal(isPriorityTrafficRecord(null, null, 'redmarch'), false);
  assert.equal(pickAmbientEvictionTarget(null, 'redmarch'), null);

  const rec = {
    id: 'rec-900',
    role: 'patrol',
    faction: 'veridian',
    system: 'redmarch',
    state: 'enroute',
    escape: { v: ESCAPE.version, phase: 'done', reason: 'departed', from: 'redmarch', updatedAt: 100 },
  };
  assert.equal(isRecentEscapedArrival({ world: { time: 100 } }, rec, 'redmarch'), true, 'fresh arrival age=0');
  assert.equal(isRecentEscapedArrival({ world: { time: 100 + ESCAPE_ARRIVAL_PRIORITY_WINDOW } }, rec, 'redmarch'), true, 'arrival at window edge');
  assert.equal(isRecentEscapedArrival({ world: { time: 100 + ESCAPE_ARRIVAL_PRIORITY_WINDOW + 1 } }, rec, 'redmarch'), false, 'expired arrival window');
  assert.equal(isRecentEscapedArrival({ world: { time: 100 } }, rec, 'veridian'), false, 'wrong system fails closed');
  assert.equal(isRecentEscapedArrival({ world: { time: 100 } }, { ...rec, escape: { ...rec.escape, reason: 'sheltered' } }, 'redmarch'), false, 'sheltered is not departed arrival');

  // Eviction protection: selected, combat, recent hit, disabled, ace, priority quarry.
  const makeLive = (id, x, opts = {}) => ({
    id,
    role: opts.role || 'trader',
    object: { position: new THREE.Vector3(x, 0, 0) },
    record: { id, role: opts.role || 'trader', classKey: opts.classKey || 'freighter', system: 'redmarch', state: 'enroute', ...opts.rec },
    state: { disabled: !!opts.disabled, destroyed: false, lastHitAt: opts.lastHitAt ?? -999 },
    ai: { target: opts.aiTarget ?? null, intent: !!opts.aiIntent },
  });
  const selected = makeLive('crowd-redmarch-trader-0', 950);
  const fighting = makeLive('crowd-redmarch-trader-1', 940, { aiIntent: true });
  const recentHit = makeLive('crowd-redmarch-trader-2', 930, { lastHitAt: 199 });
  const disabled = makeLive('crowd-redmarch-trader-3', 920, { disabled: true });
  const ace = makeLive('rec-ace', 910, { role: 'ace', classKey: 'ace' });
  const quarry = makeLive('rec-208', 900, { role: 'patrol', classKey: 'heavy' });
  const closeCrowd = makeLive('crowd-redmarch-trader-4', 520);
  const closeNonCrowd = makeLive('rec-500', 600);
  const mockCtx = {
    world: {
      time: 200,
      jobs: [{ id: 'war-redmarch-0', kind: 'war', state: 'accepted', recordId: 'rec-208' }],
    },
    ship: { object: { position: new THREE.Vector3(0, 0, 0) } },
    targets: { current: selected },
    ships: [selected, fighting, recentHit, disabled, ace, quarry, closeNonCrowd, closeCrowd],
  };
  assert.equal(pickAmbientEvictionTarget(mockCtx, 'redmarch'), null, 'without allowCloseCrowd, no hull > ENCOUNTER_BUBBLE is eligible');
  assert.equal(pickAmbientEvictionTarget(mockCtx, 'redmarch', { allowCloseCrowd: true }), closeCrowd,
    'with allowCloseCrowd, prefers unengaged crowd-* hull over protected hulls and featured non-crowd');
});

await check('B2 crowded redmarch hub (MAX_LIVE=10 inside ENCOUNTER_BUBBLE) evicts ambient hull for active war quarry', () => {
  switchSystem('redmarch');
  const gatePos = new THREE.Vector3(...SYSTEMS.redmarch.gates.find((g) => g.to === 'veridian').position);
  ctx.ship.object.position.copy(gatePos).add(new THREE.Vector3(0, 0, 120));
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;

  // Build isolated redmarch bank with 10 ambient crowd ships inside ENCOUNTER_BUBBLE (380..640 u)
  // plus 1 unspawned accepted war quarry right near the gate (260 u).
  const bank = [];
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const r = 380 + i * 26;
    const p = ctx.ship.object.position.clone().add(new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
    const rec = {
      id: `crowd-redmarch-trader-${i}`,
      name: `Ambient ${i}`,
      role: 'trader',
      classKey: 'freighter',
      faction: 'redledger',
      system: 'redmarch',
      state: 'enroute',
      live: false,
      route: [{ x: p.x, y: p.y, z: p.z }, { x: p.x + 200, y: p.y, z: p.z }],
      legLens: [200], leg: 0, legT: 0, dir: 1, dwellUntil: ctx.world.time + 500,
      cargo: [],
    };
    bank.push(rec);
    const live = binds.spawnLiveShip(ctx, rec, p);
    assert.ok(live, `ambient ${i} spawned`);
    ctx.ships.push(live);
    rec.live = true;
  }
  assert.equal(ctx.ships.length, 10, 'bubble saturated at MAX_LIVE=10');

  const quarryPos = gatePos.clone().add(new THREE.Vector3(140, 0, 0));
  const warQuarry = {
    id: 'rec-208',
    name: 'Vigilant Warden',
    role: 'patrol',
    classKey: 'heavy',
    faction: 'veridian',
    system: 'redmarch',
    state: 'enroute',
    live: false,
    route: [{ x: quarryPos.x, y: quarryPos.y, z: quarryPos.z }, { x: quarryPos.x, y: quarryPos.y, z: quarryPos.z + 200 }],
    legLens: [200], leg: 0, legT: 0, dir: 1, dwellUntil: ctx.world.time + 500,
    cargo: [],
  };
  bank.push(warQuarry);
  ctx.world.records = bank;
  ctx.world.recordBanks.redmarch = bank;
  ctx.world.jobs = [{
    id: 'war-redmarch-132',
    kind: 'war',
    state: 'accepted',
    originSystem: 'redmarch',
    destSystem: 'veridian',
    recordId: 'rec-208',
    target: 'Vigilant Warden',
    reward: 300,
    need: 1,
    progress: 0,
    deadline: ctx.world.time + 600,
  }];

  trafficSys.update(DT);
  assert.equal(ctx.ships.length, 10, 'hard MAX_LIVE cap respected on eviction');
  assert.equal(warQuarry.live, true, 'bound war quarry materialized immediately at MAX_LIVE');
  assert.ok(ctx.ships.some((s) => s.record.id === 'rec-208'), 'bound war quarry is in ctx.ships');

  // Stability: 30 more frames must NOT evict the war quarry.
  for (let i = 0; i < 30; i++) {
    ctx.world.time += DT;
    trafficSys.update(DT);
    assert.ok(ctx.ships.length <= 10, 'cap never exceeded');
    assert.ok(ctx.ships.some((s) => s.record.id === 'rec-208'), 'war quarry stays live without churn');
  }
});

await check('B3 escaped hull arriving via real world.js arriveInSystem materializes at MAX_LIVE even during arrivalHoldActive', () => {
  switchSystem('redmarch');
  // Simulate fresh warp-in so arrivalHoldActive is true for 10 seconds, then
  // clear any auto-spawned hulls before staging the exact 10-ship MAX_LIVE crowd.
  ctx.gate.jumping = true;
  ctx.lastEvents = [{ type: 'systemLoaded', to: 'redmarch' }];
  trafficSys.update(DT);
  ctx.gate.jumping = false;
  ctx.lastEvents = [];
  for (const live of [...ctx.ships]) binds.removeLiveShip(ctx, live);
  ctx.ships.length = 0;

  const gateDef = SYSTEMS.redmarch.gates.find((g) => g.to === 'veridian');
  const gatePos = new THREE.Vector3(...gateDef.position);
  // Park player 150 u off arrival gate (inside the old < 240 u arrivalHold skip!).
  ctx.ship.object.position.copy(gatePos).add(new THREE.Vector3(0, 0, 150));
  ctx.ship.velocity.set(0, 0, -200); // moving fast toward gate too!

  const bank = [];
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const r = 420 + i * 20;
    const p = ctx.ship.object.position.clone().add(new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
    const rec = {
      id: `crowd-redmarch-trader-${i}`,
      name: `Hub Crowd ${i}`,
      role: 'trader',
      classKey: 'freighter',
      faction: 'redledger',
      system: 'redmarch',
      state: 'enroute',
      live: false,
      route: [{ x: p.x, y: p.y, z: p.z }, { x: p.x + 200, y: p.y, z: p.z }],
      legLens: [200], leg: 0, legT: 0, dir: 1, dwellUntil: ctx.world.time + 500,
      cargo: [],
    };
    bank.push(rec);
    const live = binds.spawnLiveShip(ctx, rec, p);
    ctx.ships.push(live);
    rec.live = true;
  }
  ctx.world.records = bank;
  ctx.world.recordBanks.redmarch = bank;
  ctx.world.jobs = []; // Even WITHOUT an active contract, a freshly arrived escapee gets priority!

  // Stage an in-transit escaped hull in veridian bank arriving right now into redmarch.
  const verBank = ensureBank(ctx, 'veridian');
  const escapee = {
    id: 'rec-209',
    name: 'Stern Bulwark',
    role: 'patrol',
    classKey: 'heavy',
    faction: 'veridian',
    system: 'veridian',
    state: 'inTransit',
    transitTo: 'redmarch',
    transitEta: ctx.world.time + 0.01,
    escapeTransit: true,
    live: false,
    route: [{ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }],
    legLens: [100], leg: 0, legT: 0, dir: 1, dwellUntil: 0,
    cargo: [],
  };
  const escPlan = replanEscape(escapee, { sysId: 'veridian', pos: { x: 0, y: 0, z: 0 }, threatPos: null, now: ctx.world.time - 50 });
  assert.ok(escPlan, 'escape plan created');
  verBank.push(escapee);
  // Trigger world.js in-transit registry rebuild via bank swap awareness (same-system restore / systemLoaded).
  ctx.world.recordBanks = { ...ctx.world.recordBanks };
  ctx.world.time += 1.0;
  worldSys.update(1.0); // fires arriveMigrants -> arriveInSystem(ctx, escapee, 'redmarch')

  assert.equal(escapee.system, 'redmarch', 'arriveInSystem moved escapee to redmarch');
  assert.equal(escapee.state, 'enroute', 'arriveInSystem restored enroute state');
  const postPlan = readEscape(escapee);
  assert.equal(postPlan?.phase, 'done');
  assert.equal(postPlan?.reason, 'departed');
  assert.equal(postPlan?.from, 'redmarch');
  assert.equal(postPlan?.updatedAt, ctx.world.time, 'arriveInSystem stamped arrival world-time on updatedAt');
  assert.equal(isRecentEscapedArrival(ctx, escapee, 'redmarch'), true, 'recognized as recent escaped arrival');

  trafficSys.update(DT);
  assert.equal(ctx.ships.length, 10, 'MAX_LIVE preserved');
  assert.equal(escapee.live, true, 'arrived escapee materialized immediately at MAX_LIVE during arrivalHoldActive');
  assert.ok(ctx.ships.some((s) => s.record.id === 'rec-209'), 'escaped hull is live in ctx.ships');

  // Verify escapePlan.updatedAt survives save.js snapshot/restore cleanly.
  const snap = JSON.parse(JSON.stringify(binds.snapshot(ctx)));
  const savedEsc = snap.world?.recordBanks?.redmarch?.find((r) => r && r.id === 'rec-209');
  assert.ok(savedEsc && savedEsc.escape && savedEsc.escape.updatedAt === postPlan.updatedAt,
    'escapePlan.updatedAt persisted through existing PLAN_TIMES schema');
  binds.restore(ctx, snap);
  const restoredEsc = ctx.world.recordBanks?.redmarch?.find((r) => r && r.id === 'rec-209');
  assert.ok(restoredEsc && readEscape(restoredEsc)?.updatedAt === postPlan.updatedAt,
    'escapePlan.updatedAt survives save.js restore()');
});

await check('B4 accepted hunt pirate quarry bypasses pirateCap and evicts ambient hull at MAX_LIVE', () => {
  switchSystem('freehold');
  ctx.ship.object.position.set(2000, 0, 2000);
  ctx.ship.velocity.set(0, 0, 0);
  const bank = [];
  // Fill MAX_LIVE=10 with 5 crowd pirates (saturating pirateCap!) + 5 crowd traders inside ENCOUNTER_BUBBLE.
  for (let i = 0; i < 10; i++) {
    const isPirate = i < 5;
    const angle = (i / 10) * Math.PI * 2;
    const p = ctx.ship.object.position.clone().add(new THREE.Vector3(Math.cos(angle) * 480, 0, Math.sin(angle) * 480));
    const rec = {
      id: `crowd-freehold-${isPirate ? 'pirate' : 'trader'}-${i}`,
      name: `Crowd ${i}`,
      role: isPirate ? 'pirate' : 'trader',
      classKey: isPirate ? 'cutter' : 'freighter',
      faction: isPirate ? 'independent' : 'freehold',
      system: 'freehold',
      state: 'enroute',
      live: false,
      route: [{ x: p.x, y: p.y, z: p.z }, { x: p.x + 200, y: p.y, z: p.z }],
      legLens: [200], leg: 0, legT: 0, dir: 1, dwellUntil: ctx.world.time + 500,
      cargo: [],
    };
    bank.push(rec);
    const live = binds.spawnLiveShip(ctx, rec, p);
    ctx.ships.push(live);
    rec.live = true;
  }
  const huntPos = ctx.ship.object.position.clone().add(new THREE.Vector3(0, 0, -500));
  const huntQuarry = {
    id: 'rec-777',
    name: 'Red Marlow',
    role: 'pirate',
    classKey: 'cutter',
    faction: 'redledger',
    system: 'freehold',
    state: 'enroute',
    live: false,
    bounty: 450,
    route: [{ x: huntPos.x, y: huntPos.y, z: huntPos.z }, { x: huntPos.x + 200, y: huntPos.y, z: huntPos.z }],
    legLens: [200], leg: 0, legT: 0, dir: 1, dwellUntil: ctx.world.time + 500,
    cargo: [],
  };
  bank.push(huntQuarry);
  ctx.world.records = bank;
  ctx.world.recordBanks.freehold = bank;
  ctx.world.jobs = [{
    id: 'hunt-freehold-0',
    kind: 'hunt',
    state: 'accepted',
    originSystem: 'freehold',
    recordId: 'rec-777',
    target: 'Red Marlow',
    reward: 450,
    need: 1,
    progress: 0,
    deadline: ctx.world.time + 600,
  }];

  trafficSys.update(DT);
  assert.equal(ctx.ships.length, 10);
  assert.equal(huntQuarry.live, true, 'accepted hunt pirate bypassed pirateCap and evicted ambient hull');
});

// ---------------------------------------------------------------------------
// C. observe() positive contract identification & Q-ship mask safety
// ---------------------------------------------------------------------------
await check('C1 same-name + same-faction civilian disambiguation in observe() & prize predicates', () => {
  switchSystem('redmarch');
  ctx.ship.object.position.set(0, 0, 0);
  ctx.ship.object.quaternion.identity();
  ctx.world.scanner = 0;

  const patrolRec = {
    id: 'rec-117',
    name: 'Gilt Whisper',
    role: 'patrol',
    classKey: 'heavy',
    faction: 'redledger',
    system: 'redmarch',
    state: 'enroute',
    live: true,
    route: [{ x: 0, y: 0, z: -320 }, { x: 0, y: 0, z: -600 }],
    legLens: [280], leg: 0, legT: 0, dir: 1, dwellUntil: 0, cargo: [],
  };
  const civRec = {
    id: 'rec-183',
    name: 'Gilt Whisper',
    role: 'trader',
    classKey: 'freighter',
    faction: 'redledger',
    system: 'redmarch',
    state: 'enroute',
    live: true,
    route: [{ x: 240, y: 0, z: -240 }, { x: 400, y: 0, z: -240 }],
    legLens: [160], leg: 0, legT: 0, dir: 1, dwellUntil: 0, cargo: [],
  };
  const qshipRec = {
    id: 'rec-199',
    name: 'Gallows Wren',
    role: 'pirate',
    classKey: 'cutter',
    faction: 'redledger',
    qship: true,
    revealed: false,
    coverName: 'Tallow Hauler',
    coverFaction: 'freehold',
    coverClass: 'freighter',
    system: 'redmarch',
    state: 'enroute',
    live: true,
    route: [{ x: -240, y: 0, z: -240 }, { x: -400, y: 0, z: -240 }],
    legLens: [160], leg: 0, legT: 0, dir: 1, dwellUntil: 0, cargo: [],
  };
  ctx.world.records = [patrolRec, civRec, qshipRec];
  ctx.world.recordBanks.redmarch = ctx.world.records;

  const livePatrol = binds.spawnLiveShip(ctx, patrolRec, new THREE.Vector3(0, 0, -320));
  const liveCiv = binds.spawnLiveShip(ctx, civRec, new THREE.Vector3(240, 0, -240));
  const liveQ = binds.spawnLiveShip(ctx, qshipRec, new THREE.Vector3(-240, 0, -240));
  ctx.ships.push(livePatrol, liveCiv, liveQ);

  ctx.world.jobs = [
    {
      id: 'war-hollowreach-62',
      kind: 'war',
      state: 'accepted',
      originSystem: 'hollowreach',
      destSystem: 'redmarch',
      recordId: 'rec-117',
      target: 'Gilt Whisper',
      reward: 300,
      need: 1,
      progress: 0,
      deadline: ctx.world.time + 500,
    },
    {
      id: 'bounty-pirate-0',
      kind: 'bounty',
      state: 'accepted',
      system: 'redmarch',
      target: 'Gilt Whisper',
      reward: 500,
    },
  ];

  // Even with a same-name bounty, the civilian trader MUST NOT match isActiveContractTargetRecord!
  assert.equal(isActiveContractTargetRecord(ctx, patrolRec), true, 'bound war patrol is active contract target');
  assert.equal(isContractTargetRecord(ctx, patrolRec), true, 'bound war patrol gets CONTRACT badge');
  assert.equal(isActiveContractTargetRecord(ctx, civRec), false, 'same-name civilian trader is NOT active contract target');
  assert.equal(isContractTargetRecord(ctx, civRec), false, 'same-name civilian trader never gets CONTRACT badge');

  ctx.targets.current = livePatrol;
  const obs = assertZeroRng('buildObservation in flight', () => buildObservation(ctx));
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(obs))), JSON.stringify(obs), 'observe() is JSON-plain');

  const nearbyPatrol = obs.targets.nearby.find((r) => r.id === 'rec-117');
  const nearbyCiv = obs.targets.nearby.find((r) => r.id === 'rec-183');
  const nearbyQ = obs.targets.nearby.find((r) => r.id === 'rec-199');
  assert.ok(nearbyPatrol && nearbyCiv && nearbyQ, 'all three ships appear in targets.nearby');

  assert.equal(nearbyPatrol.role, 'patrol');
  assert.equal(nearbyPatrol.recordId, 'rec-117');
  assert.equal(nearbyPatrol.isContractTarget, true);
  assert.equal(nearbyPatrol.contract, true);
  assert.equal(obs.targets.current.role, 'patrol');
  assert.equal(obs.targets.current.recordId, 'rec-117');
  assert.equal(obs.targets.current.isContractTarget, true);
  assert.equal(obs.targets.current.contract, true);

  assert.equal(nearbyCiv.role, 'trader');
  assert.equal(nearbyCiv.recordId, 'rec-183');
  assert.equal(nearbyCiv.isContractTarget, false);
  assert.equal(Object.hasOwn(nearbyCiv, 'contract'), false, 'civilian omits contract: true');

  // Masked Q-ship never leaks role: 'pirate' before Mk II scanner pierces it.
  assert.equal(nearbyQ.role, 'trader', 'masked Q-ship publishes cover role trader at scanner 0');
  assert.equal(nearbyQ.name, 'Tallow Hauler');
  ctx.world.scanner = 2;
  const obsMk2 = buildObservation(ctx);
  const nearbyQMk2 = obsMk2.targets.nearby.find((r) => r.id === 'rec-199');
  assert.equal(nearbyQMk2.role, 'pirate', 'Mk II scanner reveals real role pirate');
  ctx.world.scanner = 0;

  // jobs.active carries recordId AND objective (and NO lastSeen/heat on war!).
  const activeWar = obs.jobs.active.find((j) => j.id === 'war-hollowreach-62');
  assert.ok(activeWar, 'accepted war job in jobs.active');
  assert.equal(activeWar.recordId, 'rec-117', 'jobs.active war row publishes recordId matching nearby');
  assert.equal(Object.hasOwn(activeWar, 'lastSeen'), false, 'war row keeps #489 non-hunt/bounty lastSeen rule');
  assert.equal(Object.hasOwn(activeWar, 'heat'), false, 'war row keeps #489 non-hunt/bounty heat rule');
  assert.ok(activeWar.objective && activeWar.objective.kind === 'war-quarry');
  assert.equal(activeWar.objective.recordId, 'rec-117');
  assert.equal(activeWar.objective.status, 'available');
  assert.equal(activeWar.objective.live, true);
  assert.equal(activeWar.objective.system, 'redmarch');
  assert.ok(Math.abs(activeWar.objective.range - 320) < 1e-4, `exact range 320, got ${activeWar.objective.range}`);
  assert.ok(isUnit(activeWar.objective.bearing) && Math.abs(activeWar.objective.bearing[2] + 1) < 1e-6,
    `dead ahead bearing [0,0,-1], got ${JSON.stringify(activeWar.objective.bearing)}`);
  assert.ok(typeof activeWar.objective.sector === 'string' && activeWar.objective.sector.length > 0 && !/rec-/.test(activeWar.objective.sector),
    `coordinate-free authored sector phrase: "${activeWar.objective.sector}"`);
});

// ---------------------------------------------------------------------------
// D. warQuarryObjective witness safety, off-screen bearing, & fail-closed
// ---------------------------------------------------------------------------
await check('D1 warQuarryObjective covers off-screen > 1000u, docked, in-transit, 3rd-system witness safety, and fail-closed', () => {
  switchSystem('veridian');
  ctx.ship.object.position.set(0, 0, 0);
  ctx.ship.object.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); // turned 90 deg left

  const farPos = { x: 0, y: 0, z: -1500 }; // > 690u Tier-2 scanner and > 900u INSTANTIATE_RANGE!
  const farPatrol = {
    id: 'rec-301',
    name: 'Sovereign Aegis',
    role: 'patrol',
    classKey: 'heavy',
    faction: 'veridian',
    system: 'veridian',
    state: 'enroute',
    live: false,
    route: [farPos, { x: 100, y: 0, z: -1500 }],
    legLens: [100], leg: 0, legT: 0, dir: 1, dwellUntil: 0, cargo: [],
  };
  ctx.world.records = [farPatrol];
  ctx.world.recordBanks.veridian = ctx.world.records;

  const job = {
    id: 'war-freehold-1',
    kind: 'war',
    state: 'accepted',
    originSystem: 'freehold',
    destSystem: 'veridian',
    recordId: 'rec-301',
    target: 'Sovereign Aegis',
    reward: 300,
    need: 1,
    progress: 0,
    deadline: ctx.world.time + 500,
  };

  const offObj = assertZeroRng('warQuarryObjective off-screen', () => warQuarryObjective(ctx, job));
  assert.equal(offObj.status, 'available');
  assert.equal(offObj.live, false, 'off-screen beyond INSTANTIATE_RANGE reports live: false');
  assert.ok(Math.abs(offObj.range - 1500) < 1e-4);
  const wantBearing = new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.ship.object.quaternion.clone().invert());
  assert.ok(isUnit(offObj.bearing) && Math.abs(offObj.bearing[0] - wantBearing.x) < 1e-6 && Math.abs(offObj.bearing[2] - wantBearing.z) < 1e-6,
    'bearing matches THREE inverse-rotation frame');

  // Docked in veridian: range/bearing null, sector still populated.
  ctx.flags.docked = true;
  const dockObj = warQuarryObjective(ctx, job);
  assert.equal(dockObj.status, 'docked');
  assert.equal(dockObj.range, null);
  assert.equal(dockObj.bearing, null);
  assert.ok(dockObj.sector.length > 0);
  ctx.flags.docked = false;

  // Witness safety: quarry escaped to 3rd system (redmarch) while player is in freehold or veridian.
  ctx.world.records = [];
  ctx.world.recordBanks.veridian = [];
  ctx.world.recordBanks.redmarch = [{ ...farPatrol, system: 'redmarch' }];
  const inDestAway = warQuarryObjective(ctx, job);
  assert.equal(inDestAway.status, 'unavailable', 'in veridian when quarry escaped elsewhere: unavailable');
  assert.equal(inDestAway.system, 'veridian', 'never leaks 3rd-system redmarch');
  assert.equal(inDestAway.range, null);
  assert.equal(inDestAway.bearing, null);

  ctx.world.currentSystem = 'freehold';
  const diffSys = warQuarryObjective(ctx, job);
  assert.equal(diffSys.status, 'different-system');
  assert.equal(diffSys.system, 'veridian', 'in origin system: points to destSystem, never leaks redmarch');

  // Inbound in-transit: player is in redmarch and quarry is inTransit toward redmarch.
  ctx.world.currentSystem = 'redmarch';
  ctx.world.records = [];
  ctx.world.recordBanks.redmarch = [];
  ctx.world.recordBanks.veridian = [{ ...farPatrol, system: 'veridian', state: 'inTransit', transitTo: 'redmarch' }];
  const inbound = warQuarryObjective(ctx, job);
  assert.equal(inbound.status, 'in-transit');
  assert.equal(inbound.system, 'redmarch');
  assert.match(inbound.sector, /inbound from Veridian/i);
  assert.equal(inbound.range, null);
  assert.equal(inbound.bearing, null);

  // Sector phrase coverage across station / gate / lane.
  const sp = SYSTEMS.veridian.station.position;
  assert.match(describePatrolSector('veridian', { x: sp[0], y: sp[1], z: sp[2] }), /^near /);
  const gp = SYSTEMS.veridian.gates[0].position;
  assert.match(describePatrolSector('veridian', { x: gp[0], y: gp[1], z: gp[2] }), /^near the gate to /);

  // Fail closed on offered, expired, corrupt recordId, prototype keys.
  assert.equal(warQuarryObjective(ctx, { ...job, state: 'offered' }).status, 'unavailable');
  assert.equal(warQuarryObjective(ctx, { ...job, deadline: ctx.world.time - 1 }).status, 'unavailable');
  assert.equal(warQuarryObjective(ctx, { ...job, recordId: 'bad-id' }).status, 'unavailable');
  assert.equal(warQuarryObjective(ctx, { ...job, originSystem: '__proto__' }).status, 'unavailable');
  assert.equal(warQuarryObjective(ctx, { ...job, destSystem: 'constructor' }).status, 'unavailable');
  assert.equal(warQuarryObjective(null, null).status, 'unavailable');
});

// ---------------------------------------------------------------------------
// E. HUD flight marker, Target Bracket/Rail CONTRACT, & System Chart
// ---------------------------------------------------------------------------
await check('E1 HUD .rw-chartmark.is-war-target (off-screen arrow, on-screen, dedupe, lock hide, bracket/rail CONTRACT)', () => {
  switchSystem('redmarch');
  ctx.flags.docked = false;
  ctx.flags.combat = false;
  ctx.targets.current = null;

  const quarryRec = {
    id: 'rec-404',
    name: 'Stark Sentinel',
    role: 'patrol',
    classKey: 'heavy',
    faction: 'redledger',
    system: 'redmarch',
    state: 'enroute',
    live: true,
    route: [{ x: 0, y: 0, z: 900 }, { x: 0, y: 0, z: 1100 }],
    legLens: [200], leg: 0, legT: 0, dir: 1, dwellUntil: 0, cargo: [],
  };
  const sameNameCiv = {
    id: 'rec-405',
    name: 'Stark Sentinel',
    role: 'trader',
    classKey: 'freighter',
    faction: 'redledger',
    system: 'redmarch',
    state: 'enroute',
    live: true,
    route: [{ x: 0, y: 0, z: -260 }, { x: 100, y: 0, z: -260 }],
    legLens: [100], leg: 0, legT: 0, dir: 1, dwellUntil: 0, cargo: [],
  };
  ctx.world.records = [quarryRec, sameNameCiv];
  ctx.world.recordBanks.redmarch = ctx.world.records;

  const liveQuarry = binds.spawnLiveShip(ctx, quarryRec, new THREE.Vector3(0, 0, 900));
  const liveCiv = binds.spawnLiveShip(ctx, sameNameCiv, new THREE.Vector3(0, 0, -260));
  ctx.ships.push(liveQuarry, liveCiv);

  // Two stacked war contracts targeting the SAME recordId -> must dedupe to 1 HUD marker!
  ctx.world.jobs = [
    {
      id: 'war-hollowreach-10',
      kind: 'war',
      state: 'accepted',
      originSystem: 'hollowreach',
      destSystem: 'redmarch',
      recordId: 'rec-404',
      target: 'Stark Sentinel',
      reward: 300,
      need: 1,
      progress: 0,
      deadline: ctx.world.time + 500,
    },
    {
      id: 'war-blackstation-11',
      kind: 'war',
      state: 'accepted',
      originSystem: 'blackstation',
      destSystem: 'redmarch',
      recordId: 'rec-404',
      target: 'Stark Sentinel',
      reward: 330,
      need: 1,
      progress: 0,
      deadline: ctx.world.time + 400,
    },
  ];
  assert.equal(assertZeroRng('collectWarQuarryMarkers dedupe', () => collectWarQuarryMarkers(ctx)).length, 1,
    'stacked contracts on same recordId deduplicate to 1 marker');

  const hudRoot = document.getElementById('hud');
  const findWarMarks = () => [...dom.walkDom(hudRoot)]
    .filter((n) => n.classList?.contains('rw-chartmark') && n.classList?.contains('is-war-target') && !n.classList?.contains('is-hidden'));
  const findChild = (node, cls) => (node?.children || [])
    .find((c) => c.classList?.contains(cls) || String(c.className).split(' ').includes(cls)) || null;

  function pose(quarryPos) {
    ctx.ship.object.position.set(0, 0, 0);
    ctx.ship.object.quaternion.identity();
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.camera.position.set(0, 0, 0);
    ctx.camera.quaternion.identity();
    ctx.camera.aspect = 1280 / 720;
    ctx.camera.updateProjectionMatrix();
    ctx.camera.updateMatrixWorld(true);
    liveQuarry.object.position.set(quarryPos[0], quarryPos[1], quarryPos[2]);
    ctx.world.time += 0.25;
    ctx.elapsed += 0.25;
    hudSys.update(0.25);
  }

  // 1. Dead-astern off-screen -> clamped to viewport edge with directional arrow.
  pose([0, 0, 1200]);
  const asternMarks = findWarMarks();
  assert.equal(asternMarks.length, 1, 'exactly 1 deduplicated war target marker renders');
  const markAstern = asternMarks[0];
  assert.equal(markAstern.classList.contains('is-offscreen'), true, 'astern war target sets .is-offscreen');
  const arrowAstern = findChild(markAstern, 'rw-chartmark-arrow');
  assert.ok(arrowAstern && !arrowAstern.classList.contains('is-hidden'), 'off-screen war target shows directional arrow');
  const labelAstern = findChild(markAstern, 'rw-chartmark-label');
  assert.match(labelAstern.textContent, /^TARGET · Stark Sentinel · 1\.2k$/);

  // 2. Dead-ahead on-screen (directly under center reticle) -> hides arrow, never yields label.
  pose([0, 0, -450]);
  const aheadMarks = findWarMarks();
  assert.equal(aheadMarks.length, 1);
  assert.equal(aheadMarks[0].classList.contains('is-offscreen'), false, 'on-screen clears .is-offscreen');
  assert.equal(findChild(aheadMarks[0], 'rw-chartmark-arrow').classList.contains('is-hidden'), true, 'on-screen hides arrow');
  const labelAhead = findChild(aheadMarks[0], 'rw-chartmark-label');
  assert.equal(labelAhead.classList.contains('rw-yield'), false, 'war target label never yields under center reticle');
  assert.match(labelAhead.textContent, /^TARGET · Stark Sentinel · 450u$/);

  // 3. Locking the bound war quarry hides .rw-chartmark.is-war-target and prints CONTRACT on bracket & Target Rail!
  ctx.targets.current = liveQuarry;
  pose([0, 0, -450]);
  assert.equal(findWarMarks().length, 0, 'locking bound quarry hides chartmark to avoid double-clutter');
  const tMeta = [...dom.walkDom(hudRoot)].find((n) => n.classList?.contains('rw-target-meta'));
  const tgtName = [...dom.walkDom(hudRoot)].find((n) => n.classList?.contains('rw-combat-name'));
  assert.ok(tMeta && /· CONTRACT/.test(tMeta.textContent), `target bracket prints CONTRACT: "${tMeta?.textContent}"`);
  assert.ok(tgtName && /· CONTRACT/.test(tgtName.textContent), `target rail prints CONTRACT: "${tgtName?.textContent}"`);

  // 4. Locking the same-name same-faction civilian prints NO CONTRACT and brings back the war target marker!
  ctx.targets.current = liveCiv;
  pose([0, 0, -450]);
  assert.equal(findWarMarks().length, 1, 'locking civilian keeps war target marker visible');
  assert.equal(/CONTRACT/.test(tMeta.textContent), false, `same-name civilian bracket never prints CONTRACT: "${tMeta.textContent}"`);
  assert.equal(/CONTRACT/.test(tgtName.textContent), false, `same-name civilian rail never prints CONTRACT: "${tgtName.textContent}"`);

  // 5. Text-safety: control chars stripped and markup treated as literal textContent.
  quarryRec.name = '\x07<img src=x>';
  ctx.targets.current = null;
  pose([0, 0, -450]);
  const safeLabel = findChild(findWarMarks()[0], 'rw-chartmark-label');
  assert.equal(safeLabel.textContent.includes('\x07'), false, 'control chars stripped');
  assert.equal(safeLabel.children.length, 0, 'no HTML injection in chartmark label');
  quarryRec.name = 'Stark Sentinel';
});

await check('E2 System Chart models, renders, and live-updates active war targets without THREE', () => {
  const sysChartSrc = readFileSync(new URL('../src/systems/systemchart.js', import.meta.url), 'utf8');
  assert.equal(sysChartSrc.includes("from 'three'"), false, 'systemchart.js imports no THREE');

  const idWith = systemChartIdentity(ctx);
  assert.ok(idWith.includes('rec-404'), `systemChartIdentity includes active war recordId: "${idWith}"`);

  const model = buildSystemChartModel(ctx);
  assert.ok(model && Array.isArray(model.warTargets) && model.warTargets.length === 1);
  assert.equal(model.warTargets[0].recordId, 'rec-404');
  assert.equal(model.warTargets[0].name, 'Stark Sentinel');

  const host = document.createElement('div');
  const rendered = renderSystemChart(host, ctx);
  assert.ok(rendered && typeof rendered.update === 'function');
  const rings = [...dom.walkDom(host)].filter((n) => String(n.getAttribute?.('class') || '').includes('rw-system-war-target-ring'));
  const labels = [...dom.walkDom(host)].filter((n) => String(n.getAttribute?.('class') || '').includes('rw-system-war-target-label'));
  assert.equal(rings.length, 1, 'renders 1 war target ring');
  assert.equal(labels.length, 1, 'renders 1 war target label');
  assert.match(labels[0].textContent, /^TARGET · Stark Sentinel$/);

  // Move live quarry and confirm live update refreshes ring coordinates.
  const liveQuarry = ctx.ships.find((s) => s.record.id === 'rec-404');
  liveQuarry.object.position.set(610, 0, -820);
  rendered.update(ctx);
  const movedRings = [...dom.walkDom(host)].filter((n) => String(n.getAttribute?.('class') || '').includes('rw-system-war-target-ring'));
  assert.equal(Number(movedRings[0].getAttribute('cx')), 610);
  assert.equal(Number(movedRings[0].getAttribute('cy')), -820);
});

// ---------------------------------------------------------------------------
// F. Architecture invariants
// ---------------------------------------------------------------------------
await check('F1 architecture invariants: 0 new WORLD_FIELDS, 0 new EVENT_TYPES, 0 persisted marker keys on jobs', () => {
  assert.equal(WORLD_FIELDS.includes('warTargets'), false);
  assert.equal(WORLD_FIELDS.includes('contractTargets'), false);
  assert.equal(EVENT_TYPES.includes('warTargetSpotted'), false);
  for (const j of ctx.world.jobs) {
    assert.equal(Object.hasOwn(j, 'objective'), false, 'objective never persisted on job');
    assert.equal(Object.hasOwn(j, 'isContractTarget'), false, 'isContractTarget never persisted on job');
  }
});

console.log(`ALL ${checks} CHECKS PASSED (issue-505-war-quarry-traffic-markers)`);
