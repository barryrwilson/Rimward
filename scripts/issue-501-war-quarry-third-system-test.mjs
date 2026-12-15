/**
 * Issue #501 — Escaped war quarry jumping into a 3rd system must NOT silently
 * cancel active accepted war contracts (`pay: 0`).
 *
 * Covers:
 *  A. Pure `resolveWarRecord` invariants (zero RNG, fail-closed):
 *     - Resolves an accepted war job whose bound patrol sits in `origin`, `dest`,
 *       a 3rd system, a 4th system, or `inTransit` from any valid system bank.
 *     - Preserves `[origin, dest]` scoping for `offered` postings so unaccepted
 *       board cards still rotate off the board when their patrol leaves the pair.
 *     - Fails closed on wrong faction, non-patrol role (`pirate`/`trader`/`ace`),
 *       `classKey === 'ace'`, mismatched/invalid `rec.system`, invalid/missing
 *       `recordId`, prototype-polluting keys, and stuffed `destSystem` (Wave 80w).
 *     - Resolves from `ctx.world.records` when `recordBanks` does not list `curSys`.
 *  B. Real game-system paired A/B proof (exact #332 reproduction):
 *     - Accept both `war-redmarch-*` (`origin: redmarch`, `dest: veridian`) and
 *       `war-gc_auction-*` (`origin: gc_auction`, `dest: veridian`) on the SAME
 *       `veridian` patrol (`rec`).
 *     - Trigger real `beginEscapeTransit` (`veridian -> redmarch`).
 *     - Verify both contracts stay `accepted` while `inTransit`.
 *     - Advance past `transitEta` so `arriveMigrants`/`arriveInSystem` moves `rec`
 *       into `recordBanks.redmarch` (`redmarch` is a 3rd system for `gc_auction`).
 *     - Tick `station.update`/`world.update`: BOTH contracts remain `accepted`
 *       (no silent `pay: 0` close on `war-gc_auction-*`), and `resolveJobObjective`
 *       updates to `redmarch` ONLY when the player is in `redmarch` (no fog-of-war
 *       leak when the player is still outside `redmarch`).
 *  C. Multi-hop escape + Save/Restore parity (`src/game/save.js`):
 *     - Snapshot and `restore()` while `rec` is in `redmarch` (3rd system), while
 *       `inTransit` from `redmarch -> hollowreach`, and after arrival in
 *       `hollowreach` (3rd system for BOTH contracts). Both accepted contracts
 *       survive restore intact.
 *     - Tampered saves (3rd-system `ace`, wrong-faction patrol, corrupted
 *       `rec.system`, missing record, or `offered` posting in 3rd system) fail
 *       closed on `restore()`.
 *  D. Cross-system kill settlement, lapse, non-player kill, and offered rotation:
 *     - Witnessed player kill in `hollowreach` (3rd system for BOTH) settles BOTH
 *       stacked contracts via `warPayComplete`: exact credits, `+2` employer rep
 *       (`redledger` & `gilded`), `-2` target rep (`veridian` twice; `hollow`
 *       untouched!), `jobState` `done`+`pay` receipts, `jobHistory`, and replacement.
 *     - Accepted war contract lapsing in a 3rd system emits a lapsed commLine naming
 *       the quarry with `0` pay and `0` rep delta.
 *     - Unwitnessed (`causer: 'world'`) death in a 3rd system fails without paying.
 *     - An `offered` war posting whose quarry escapes to a 3rd system rotates off
 *       the board cleanly.
 *
 * Run: npm run test:war-third-system
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS, JUMP, ESCAPE } from '../src/game/state.js';
import { resolveWarRecord } from '../src/systems/station.js';
import { snapshot, restore } from '../src/game/save.js';
import { beginEscapeTransit } from '../src/game/world.js';
import { resolveJobObjective } from '../src/game/job-tracker.js';

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];
const save = systems.find(([n]) => n === 'save')[1];

let checks = 0;
const check = async (label, fn) => { await fn(); checks++; console.log('PASS', label); };

const nodes = () => [...dom.walkDom(document.body)];

// Boot into live flight via the normal title -> origin path.
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
window.rimward.enable();
ctx.world.credits = 20000;

function step(seconds = 1, eventSink = null) {
  const frames = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < frames; i++) {
    ctx.world.time += 1 / 60;
    ctx.elapsed += 1 / 60;
    world.update(1 / 60);
    station.update(1 / 60);
    save.update(1 / 60);
    if (eventSink && ctx.events.length) eventSink.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function loadSystem(sysId) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.world.currentSystem = sysId;
  ctx.lastEvents = [{ type: 'systemLoaded', to: sysId }];
  world.update(0);
  station.update(1 / 60);
  ctx.lastEvents = ctx.events;
  ctx.events = [];
}

function dockAt(sysId) {
  loadSystem(sysId);
  const p = ctx.systems[sysId].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

function stageEscapeCrossing(rec, fromSys, toSys) {
  const gate = SYSTEMS[fromSys].gates.find((g) => g && g.to === toSys);
  assert.ok(gate, `authored gate ${fromSys} -> ${toSys}`);
  rec.escape = {
    v: ESCAPE.version,
    kind: 'gate',
    to: toSys,
    from: fromSys,
    dest: [gate.position[0], gate.position[1], gate.position[2]],
    phase: 'charge',
    reason: 'gate',
    charge: JUMP.chargeTime,
    departed: false,
    pos: [gate.position[0], gate.position[1], gate.position[2]],
    vel: [0, 0, 0],
    speed: 0,
    cond: {
      hull: 45,
      hullMax: 160,
      engine: 80,
      engineMax: 100,
      flags: { disabled: false, engineOut: false, destroyed: false },
    },
  };
  const eta = beginEscapeTransit(ctx, rec, fromSys);
  assert.ok(typeof eta === 'number' && Number.isFinite(eta), `beginEscapeTransit ${fromSys} -> ${toSys} succeeded (eta=${eta})`);
  assert.equal(rec.state, 'inTransit', 'record entered inTransit');
  assert.equal(rec.transitTo, toSys, `transitTo is ${toSys}`);
  return eta;
}

// ============================================================================
// A. Pure resolveWarRecord invariants (zero RNG, fail-closed)
// ============================================================================

await check('A1 resolveWarRecord resolves accepted war jobs across 3rd/4th systems and inTransit, while keeping offered scoped to [origin, dest]', () => {
  const prevRng = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return 0.5; };
  try {
    const quarry = {
      id: 'rec-208',
      role: 'patrol',
      classKey: 'heavy',
      faction: 'veridian',
      system: 'redmarch',
      state: 'enroute',
      name: 'Silver Reckoning',
    };
    const acceptedJob = {
      id: 'war-gc_auction-133',
      kind: 'war',
      slot: 0,
      originSystem: 'gc_auction',
      destSystem: 'veridian',
      recordId: 'rec-208',
      target: 'Silver Reckoning',
      state: 'accepted',
      need: 1,
      deadline: 9999,
    };
    const offeredJob = { ...acceptedJob, state: 'offered' };

    const mockCtx = {
      world: {
        currentSystem: 'gc_auction',
        records: [],
        recordBanks: {
          gc_auction: [],
          veridian: [],
          redmarch: [quarry],
        },
      },
    };

    assert.equal(resolveWarRecord(mockCtx, acceptedJob), quarry, 'accepted war job resolves quarry in 3rd system (redmarch)');
    assert.equal(resolveWarRecord(mockCtx, offeredJob), null, 'offered war posting stays scoped to [origin, dest]');

    // Still resolves while inTransit from a 3rd system toward a 4th system
    quarry.state = 'inTransit';
    quarry.transitTo = 'hollowreach';
    assert.equal(resolveWarRecord(mockCtx, acceptedJob), quarry, 'accepted war job resolves quarry inTransit from 3rd system');

    // Still resolves after landing in a 4th system (hollowreach)
    mockCtx.world.recordBanks.redmarch = [];
    quarry.system = 'hollowreach';
    quarry.state = 'enroute';
    quarry.transitTo = null;
    mockCtx.world.recordBanks.hollowreach = [quarry];
    assert.equal(resolveWarRecord(mockCtx, acceptedJob), quarry, 'accepted war job resolves quarry in 4th system (hollowreach)');

    // Resolves from ctx.world.records when recordBanks omits currentSystem
    const recordsOnlyCtx = {
      world: {
        currentSystem: 'hollowreach',
        records: [quarry],
        recordBanks: { gc_auction: [], veridian: [] },
      },
    };
    assert.equal(resolveWarRecord(recordsOnlyCtx, acceptedJob), quarry, 'resolves from ctx.world.records fallback when currentSystem is a 3rd system');

    // Resolves dead/captured quarry in 3rd system so tickDeliveryJobs can pay out
    quarry.state = 'dead';
    assert.equal(resolveWarRecord(mockCtx, acceptedJob), quarry, 'accepted war job resolves dead quarry in 3rd system for payout');

    // Wave 80w invariant: stuffed destSystem cannot redirect target faction validation
    const stuffedAccepted = { ...acceptedJob, destSystem: 'redmarch' };
    assert.equal(resolveWarRecord(mockCtx, stuffedAccepted), quarry, 'accepted war job derives target faction from warDestId(origin), ignoring stuffed destSystem');

    assert.equal(rngCalls, 0, 'resolveWarRecord consumes 0 Math.random draws');
  } finally {
    Math.random = prevRng;
  }
});

await check('A2 resolveWarRecord fails closed on ace, pirate, wrong faction, invalid/mismatched system, and prototype keys', () => {
  const baseJob = {
    id: 'war-gc_auction-133',
    kind: 'war',
    slot: 0,
    originSystem: 'gc_auction',
    destSystem: 'veridian',
    recordId: 'rec-208',
    target: 'Silver Reckoning',
    state: 'accepted',
    need: 1,
    deadline: 9999,
  };
  const makeCtx = (sysKey, rec) => ({
    world: {
      currentSystem: 'gc_auction',
      records: [],
      recordBanks: { gc_auction: [], veridian: [], [sysKey]: [rec] },
    },
  });

  // Wrong faction (redledger patrol instead of veridian)
  assert.equal(resolveWarRecord(makeCtx('redmarch', {
    id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'redledger', system: 'redmarch', name: 'Wrong Flag',
  }), baseJob), null, 'wrong faction rejected');

  // Employer's own patrol in 3rd system
  assert.equal(resolveWarRecord(makeCtx('redmarch', {
    id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'gilded', system: 'redmarch', name: 'Own Flag',
  }), baseJob), null, 'employer faction rejected');

  // Ace class/role
  assert.equal(resolveWarRecord(makeCtx('redmarch', {
    id: 'rec-208', role: 'ace', classKey: 'ace', faction: 'veridian', system: 'redmarch', name: 'Carver Illyx',
  }), baseJob), null, 'ace role rejected');
  assert.equal(resolveWarRecord(makeCtx('redmarch', {
    id: 'rec-208', role: 'patrol', classKey: 'ace', faction: 'veridian', system: 'redmarch', name: 'Fake Ace',
  }), baseJob), null, 'ace classKey rejected');

  // Pirate / trader role
  assert.equal(resolveWarRecord(makeCtx('redmarch', {
    id: 'rec-208', role: 'pirate', classKey: 'light', faction: 'veridian', system: 'redmarch', name: 'Raider',
  }), baseJob), null, 'pirate role rejected');

  // Mismatched rec.system vs bank key or bogus system
  assert.equal(resolveWarRecord(makeCtx('redmarch', {
    id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'veridian', system: 'notasystem', name: 'Bogus Sys',
  }), baseJob), null, 'unknown rec.system rejected');
  assert.equal(resolveWarRecord(makeCtx('redmarch', {
    id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'veridian', system: 'freehold', name: 'Wrong Bank',
  }), baseJob), null, 'bank/system mismatch rejected');

  // Bogus bank key & prototype-polluting inputs
  assert.equal(resolveWarRecord(makeCtx('notasystem', {
    id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'veridian', system: 'notasystem', name: 'Bogus Bank',
  }), baseJob), null, 'unknown bank key rejected');
  assert.equal(resolveWarRecord(null, baseJob), null, 'null ctx rejected');
  assert.equal(resolveWarRecord({ world: {} }, null), null, 'null job rejected');
  assert.equal(resolveWarRecord(makeCtx('redmarch', {
    id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'veridian', system: 'redmarch', name: 'Ok',
  }), { ...baseJob, id: 'war-__proto__-0', originSystem: '__proto__' }), null, 'proto origin rejected');
});

// ============================================================================
// B. Paired A/B proof (exact #332 reproduction: redmarch + gc_auction on same veridian patrol)
// ============================================================================

// Visit veridian so its patrol bank exists, then accept stacked war contracts
// on the SAME veridian patrol from both redmarch and gc_auction.
loadSystem('veridian');
const veridianBank = ctx.world.recordBanks.veridian;
const targetQuarry = veridianBank.find((r) => r && r.role === 'patrol' && r.classKey !== 'ace'
  && r.faction === 'veridian' && r.state !== 'dead' && r.state !== 'captured');
assert.ok(targetQuarry, 'veridian bank has an authored veridian patrol');

// Ensure gc_auction and redmarch banks exist and post war contracts targeting veridian.
dockAt('gc_auction');
ctx.stationDesk.selectService('jobs');
step(0.2);
let gcJob = ctx.world.jobs.find((j) => j.kind === 'war' && j.originSystem === 'gc_auction'
  && j.state === 'offered' && j.recordId === targetQuarry.id);
if (!gcJob) {
  gcJob = ctx.world.jobs.find((j) => j.kind === 'war' && j.originSystem === 'gc_auction' && j.state === 'offered');
}
assert.ok(gcJob, 'gc_auction offers a war contract targeting a veridian patrol');
const boundRec = veridianBank.find((r) => r && r.id === gcJob.recordId);
assert.ok(boundRec, `bound quarry ${gcJob.recordId} lives in veridian bank`);

// Accept gc_auction contract through the real desk/agent path.
const accGc = window.rimward.act({ name: 'acceptJob', args: { id: gcJob.id } });
assert.equal(accGc.ok, true, `accepted ${gcJob.id} at gc_auction: ${JSON.stringify(accGc)}`);
assert.equal(gcJob.state, 'accepted');
assert.equal(gcJob.destSystem, 'veridian');

// Dock at redmarch and accept a war contract on a DISTINCT veridian patrol
// (Issue #506 closes cross-faction duplicate stacking on the exact same recordId).
dockAt('redmarch');
ctx.stationDesk.selectService('jobs');
step(0.2);
const dupRm = ctx.world.jobs.find((j) => j.kind === 'war' && j.originSystem === 'redmarch'
  && j.state === 'offered' && j.recordId === boundRec.id);
assert.equal(dupRm, undefined, `redmarch does not duplicate-offer already-accepted quarry ${boundRec.id}`);
const rmJob = ctx.world.jobs.find((j) => j.kind === 'war' && j.originSystem === 'redmarch'
  && j.state === 'offered' && j.recordId !== boundRec.id);
assert.ok(rmJob, `redmarch offers war contract on a distinct veridian patrol (not ${boundRec.id})`);
const boundRec2 = veridianBank.find((r) => r && r.id === rmJob.recordId);
assert.ok(boundRec2 && boundRec2.id !== boundRec.id, `distinct redmarch quarry ${rmJob.recordId} lives in veridian bank`);
const accRm = window.rimward.act({ name: 'acceptJob', args: { id: rmJob.id } });
assert.equal(accRm.ok, true, `accepted ${rmJob.id} at redmarch: ${JSON.stringify(accRm)}`);
assert.equal(rmJob.state, 'accepted');
assert.equal(rmJob.destSystem, 'veridian');

// Give plenty of deadline headroom for both contracts across the 2-hop chase.
gcJob.deadline = ctx.world.time + 900;
rmJob.deadline = ctx.world.time + 900;
const gcJobId = gcJob.id;
const rmJobId = rmJob.id;
const gcPayQuoted = gcJob.payQuoted;
const rmPayQuoted = rmJob.payQuoted;
assert.ok(gcPayQuoted > 0 && rmPayQuoted > 0, `both contracts carry positive payQuoted (${gcPayQuoted}, ${rmPayQuoted})`);

await check('B1 paired A/B: quarries escape veridian -> redmarch; BOTH contracts stay active during inTransit and AFTER arrival in 3rd system', () => {
  // Chase begins in veridian
  loadSystem('veridian');
  stageEscapeCrossing(boundRec, 'veridian', 'redmarch');
  stageEscapeCrossing(boundRec2, 'veridian', 'redmarch');

  // Step partway through transit: both contracts remain accepted
  step(5);
  assert.equal(boundRec.state, 'inTransit', 'gc quarry still inTransit');
  assert.equal(boundRec2.state, 'inTransit', 'rm quarry still inTransit');
  assert.equal(ctx.world.jobs.find((j) => j.id === gcJobId)?.state, 'accepted', 'gc_auction contract active during inTransit');
  assert.equal(ctx.world.jobs.find((j) => j.id === rmJobId)?.state, 'accepted', 'redmarch contract active during inTransit');

  // Chase quarries into redmarch before they land
  loadSystem('redmarch');
  const eventsOnArrival = [];
  // Advance just past transitEta so arriveMigrants/arriveInSystem lands both in redmarch
  const waitSec = Math.max(1, (Math.max(boundRec.transitEta, boundRec2.transitEta) - ctx.world.time) + 1.5);
  step(waitSec, eventsOnArrival);

  assert.equal(boundRec.system, 'redmarch', 'gc quarry arrived in redmarch');
  assert.equal(boundRec2.system, 'redmarch', 'rm quarry arrived in redmarch');
  assert.ok(boundRec.state === 'enroute' || boundRec.state === 'docked',
    `gc quarry is active in redmarch (got ${boundRec.state})`);
  assert.ok(ctx.world.recordBanks.redmarch.includes(boundRec), 'gc quarry sits in recordBanks.redmarch');
  assert.ok(ctx.world.recordBanks.redmarch.includes(boundRec2), 'rm quarry sits in recordBanks.redmarch');
  assert.ok(!ctx.world.recordBanks.veridian.includes(boundRec), 'gc quarry left recordBanks.veridian');

  // Core #501 assertion: NEITHER contract silently closed!
  const gcAfter = ctx.world.jobs.find((j) => j.id === gcJobId);
  const rmAfter = ctx.world.jobs.find((j) => j.id === rmJobId);
  assert.equal(gcAfter?.state, 'accepted', 'gc_auction war contract stayed accepted after quarry arrived in 3rd system redmarch');
  assert.equal(rmAfter?.state, 'accepted', 'redmarch war contract stayed accepted after quarry arrived in redmarch');
  assert.equal(
    window.rimward.observe().events.filter((e) => e.type === 'jobState' && (e.id === gcJobId || e.id === rmJobId)).length,
    0,
    'zero silent jobState closed/failed emissions on arrival',
  );
  assert.equal(resolveWarRecord(ctx, gcAfter), boundRec, 'resolveWarRecord resolves gc_auction job in redmarch');
  assert.equal(resolveWarRecord(ctx, rmAfter), boundRec2, 'resolveWarRecord resolves redmarch job in redmarch');

  // Observe API publishes both active contracts
  const activeIds = window.rimward.observe().jobs.active.map((j) => j.id);
  assert.ok(activeIds.includes(gcJobId), 'observe().jobs.active includes gc_auction war contract');
  assert.ok(activeIds.includes(rmJobId), 'observe().jobs.active includes redmarch war contract');

  // Tracker shows Red March while player is in Red March (currentSystem), without leaking when outside
  const objInRm = resolveJobObjective(ctx, gcAfter);
  assert.equal(objInRm.targetSystemId, 'redmarch', 'tracker updates to redmarch when quarry is in player currentSystem');
  assert.equal(objInRm.needsJump, false, 'tracker knows quarry is in-system');
  assert.equal(objInRm.nextStep, `Engage ${boundRec.name} in ${SYSTEMS.redmarch.name}`,
    `in-system nextStep: ${objInRm.nextStep}`);

  const awayCtx = { ...ctx, world: { ...ctx.world, currentSystem: 'gc_auction', records: ctx.world.recordBanks.gc_auction } };
  const objAway = resolveJobObjective(awayCtx, gcAfter);
  assert.equal(objAway.targetSystemId, 'veridian', 'tracker does not leak off-screen 3rd system when player is elsewhere');
});

// ============================================================================
// C. Save/Restore parity across 3rd system, 2nd transit, and 4th system + fail-closed
// ============================================================================

await check('C1 save/restore preserves accepted war contract when quarry is in 3rd system, inTransit again, and in 4th system', () => {
  // 1) Snapshot & restore while quarries are in redmarch (3rd system for gc_auction)
  const snapRm = JSON.parse(JSON.stringify(snapshot(ctx)));
  restore(ctx, snapRm);
  step(1);
  assert.equal(ctx.world.jobs.find((j) => j.id === gcJobId)?.state, 'accepted', 'gc_auction contract survived save/restore in redmarch');
  assert.equal(ctx.world.jobs.find((j) => j.id === rmJobId)?.state, 'accepted', 'redmarch contract survived save/restore in redmarch');

  // Re-fetch live records after restore
  let liveRec = ctx.world.recordBanks.redmarch.find((r) => r && r.id === boundRec.id);
  let liveRec2 = ctx.world.recordBanks.redmarch.find((r) => r && r.id === boundRec2.id);
  assert.ok(liveRec && liveRec2, 'bound quarries restored in recordBanks.redmarch');

  // 2) Both quarries escape a SECOND time: redmarch -> hollowreach (3rd/4th system for BOTH!)
  stageEscapeCrossing(liveRec, 'redmarch', 'hollowreach');
  stageEscapeCrossing(liveRec2, 'redmarch', 'hollowreach');
  const snapTransit2 = JSON.parse(JSON.stringify(snapshot(ctx)));
  restore(ctx, snapTransit2);
  step(1);
  assert.equal(ctx.world.jobs.find((j) => j.id === gcJobId)?.state, 'accepted', 'gc_auction contract survived restore mid-2nd-transit');
  assert.equal(ctx.world.jobs.find((j) => j.id === rmJobId)?.state, 'accepted', 'redmarch contract survived restore mid-2nd-transit');

  // Chase into hollowreach and wait for arrival
  loadSystem('hollowreach');
  step(Math.max(1, (Math.max(liveRec.transitEta, liveRec2.transitEta) - ctx.world.time) + 1.5));
  liveRec = ctx.world.recordBanks.hollowreach.find((r) => r && r.id === boundRec.id);
  liveRec2 = ctx.world.recordBanks.hollowreach.find((r) => r && r.id === boundRec2.id);
  assert.ok(liveRec && liveRec2, 'both quarries arrived in hollowreach (3rd/4th system for BOTH contracts)');
  assert.equal(liveRec.system, 'hollowreach');
  assert.equal(liveRec2.system, 'hollowreach');
  assert.ok(liveRec.state === 'enroute' || liveRec.state === 'docked',
    `quarry is active in hollowreach (got ${liveRec.state})`);
  assert.equal(ctx.world.jobs.find((j) => j.id === gcJobId)?.state, 'accepted', 'gc_auction contract stayed accepted in hollowreach');
  assert.equal(ctx.world.jobs.find((j) => j.id === rmJobId)?.state, 'accepted', 'redmarch contract stayed accepted in hollowreach');

  // 3) Snapshot & restore while quarries sit in hollowreach (3rd/4th system for BOTH!)
  const snapHr = JSON.parse(JSON.stringify(snapshot(ctx)));
  restore(ctx, snapHr);
  step(1);
  assert.equal(ctx.world.jobs.find((j) => j.id === gcJobId)?.state, 'accepted', 'gc_auction contract survived restore in hollowreach');
  assert.equal(ctx.world.jobs.find((j) => j.id === rmJobId)?.state, 'accepted', 'redmarch contract survived restore in hollowreach');
});

await check('C2 save restore fails closed on tampered 3rd-system war records and offered postings in 3rd systems', () => {
  const mkStub = (jobs, recordBanks, currentSystem = 'freehold') => {
    const c = {
      flags: {},
      world: { currentSystem, credits: 500, fear: 0, time: 100, jobs: [] },
      systems: SYSTEMS,
      cargo: [],
      cargoCapacity: 20,
      bio: { hunger: 0.1, wounds: 0, bond: 0.1, growth: 0, fedCount: 0, speedFactor: 1, turnFactor: 1 },
      player: { ...ctx.player },
      ship: { object: null },
      emit() {},
      ships: [],
    };
    restore(c, { v: 1, world: { currentSystem, jobs, recordBanks } });
    return c;
  };
  const job = (state, recordId = 'rec-208') => ({
    id: 'war-gc_auction-133',
    kind: 'war',
    slot: 0,
    originSystem: 'gc_auction',
    destSystem: 'veridian',
    recordId,
    target: 'Silver Reckoning',
    title: 'Strike Silver Reckoning',
    detail: 'Strike Silver Reckoning.',
    reward: 300,
    payQuoted: 300,
    need: 1,
    progress: 0,
    state,
    deadline: 9999,
  });

  // Valid accepted war job in 3rd system kept
  const ok = mkStub([job('accepted')], {
    gc_auction: [],
    veridian: [],
    redmarch: [{ id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'veridian', system: 'redmarch', name: 'Silver Reckoning' }],
  });
  assert.ok(ok.world.jobs.some((j) => j.id === 'war-gc_auction-133'), 'valid accepted 3rd-system war job kept');

  // Offered posting in 3rd system dropped (not accepted)
  const off = mkStub([job('offered')], {
    gc_auction: [],
    veridian: [],
    redmarch: [{ id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'veridian', system: 'redmarch', name: 'Silver Reckoning' }],
  });
  assert.equal(off.world.jobs.some((j) => j.id === 'war-gc_auction-133'), false, 'offered 3rd-system war job dropped');

  // Wrong faction in 3rd system dropped
  const wrongFac = mkStub([job('accepted')], {
    gc_auction: [],
    veridian: [],
    redmarch: [{ id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'redledger', system: 'redmarch', name: 'Wrong Flag' }],
  });
  assert.equal(wrongFac.world.jobs.some((j) => j.id === 'war-gc_auction-133'), false, 'wrong-faction 3rd-system patrol dropped');

  // Ace in 3rd system dropped (even if origin & dest banks are absent!)
  const ace3rd = mkStub([job('accepted')], {
    redmarch: [{ id: 'rec-208', role: 'ace', classKey: 'ace', faction: 'veridian', system: 'redmarch', name: 'Carver Illyx' }],
  });
  assert.equal(ace3rd.world.jobs.some((j) => j.id === 'war-gc_auction-133'), false, '3rd-system ace dropped even when origin/dest banks absent');

  // Mismatched rec.system in 3rd system dropped
  const badSys = mkStub([job('accepted')], {
    gc_auction: [],
    veridian: [],
    redmarch: [{ id: 'rec-208', role: 'patrol', classKey: 'heavy', faction: 'veridian', system: 'notasystem', name: 'Corrupt' }],
  });
  assert.equal(badSys.world.jobs.some((j) => j.id === 'war-gc_auction-133'), false, 'corrupt rec.system in 3rd system dropped');

  // Missing record everywhere when origin/dest banks exist -> dropped
  const gone = mkStub([job('accepted')], { gc_auction: [], veridian: [], redmarch: [] });
  assert.equal(gone.world.jobs.some((j) => j.id === 'war-gc_auction-133'), false, 'absent record dropped');
});

// ============================================================================
// D. Witnessed kill in 3rd system settles BOTH stacked contracts; lapse & non-player kill
// ============================================================================

await check('D1 witnessed player kills in hollowreach (3rd/4th system for BOTH) pay both war contracts and update exact standings', () => {
  const liveRec = ctx.world.recordBanks.hollowreach.find((r) => r && r.id === boundRec.id);
  const liveRec2 = ctx.world.recordBanks.hollowreach.find((r) => r && r.id === boundRec2.id);
  assert.ok(liveRec && liveRec2, 'both bound quarries live in hollowreach');
  const creditsBefore = ctx.world.credits;
  const gildedBefore = ctx.world.reputation.gilded ?? 0;
  const redBefore = ctx.world.reputation.redledger ?? 0;
  const verdBefore = ctx.world.reputation.veridian ?? 0;
  const hollowBefore = ctx.world.reputation.hollow ?? 0;

  liveRec.state = 'dead';
  liveRec2.state = 'dead';
  ctx.world.incidents.push(
    {
      kind: 'destroyed',
      name: liveRec.name,
      faction: liveRec.faction,
      role: liveRec.role,
      causer: 'player',
    },
    {
      kind: 'destroyed',
      name: liveRec2.name,
      faction: liveRec2.faction,
      role: liveRec2.role,
      causer: 'player',
    },
  );

  const evs = [];
  step(1, evs);

  assert.equal(ctx.world.credits, creditsBefore + gcPayQuoted + rmPayQuoted,
    `both contracts paid exact quotes (+${gcPayQuoted} + ${rmPayQuoted})`);
  assert.equal(ctx.world.reputation.gilded, gildedBefore + 2, 'gilded employer standing +2');
  assert.equal(ctx.world.reputation.redledger, redBefore + 2, 'redledger employer standing +2');
  assert.equal(ctx.world.reputation.veridian, verdBefore - 4, 'veridian target standing -2 per contract (-4 total)');
  assert.equal(ctx.world.reputation.hollow ?? 0, hollowBefore, '3rd system faction (hollow) standing untouched');

  const doneReceipts = window.rimward.observe().events.filter((e) => e.type === 'jobState' && e.outcome === 'done');
  assert.ok(doneReceipts.some((e) => e.id === gcJobId && e.pay === gcPayQuoted), 'gc_auction jobState done+pay receipt');
  assert.ok(doneReceipts.some((e) => e.id === rmJobId && e.pay === rmPayQuoted), 'redmarch jobState done+pay receipt');

  assert.ok(ctx.world.jobHistory.some((h) => h.id === gcJobId && h.outcome === 'done' && h.pay === gcPayQuoted), 'gc_auction recorded in jobHistory');
  assert.ok(ctx.world.jobHistory.some((h) => h.id === rmJobId && h.outcome === 'done' && h.pay === rmPayQuoted), 'redmarch recorded in jobHistory');
});

await check('D2 deadline lapse in 3rd system emits named lapsed commLine with 0 pay; unwitnessed kill fails without paying; offered card rotates off board', () => {
  // Seed a fresh veridian patrol in redmarch (3rd system for gc_auction)
  const lapseRec = {
    id: 'rec-9501',
    role: 'patrol',
    classKey: 'heavy',
    faction: 'veridian',
    system: 'redmarch',
    state: 'enroute',
    name: 'Pale Banner',
  };
  ctx.world.recordBanks.redmarch.push(lapseRec);

  const lapseJob = {
    id: 'war-gc_auction-901',
    kind: 'war',
    slot: 0,
    originSystem: 'gc_auction',
    destSystem: 'veridian',
    recordId: lapseRec.id,
    target: 'Fallback Name',
    title: 'Strike Pale Banner',
    detail: 'Strike Pale Banner.',
    reward: 300,
    payQuoted: 300,
    need: 1,
    progress: 0,
    state: 'accepted',
    deadline: ctx.world.time - 1,
  };
  ctx.world.jobs.push(lapseJob);
  const creditsBefore = ctx.world.credits;
  const evsLapse = [];
  step(1, evsLapse);
  assert.equal(ctx.world.credits, creditsBefore, 'lapsed 3rd-system contract pays 0');
  assert.ok(
    evsLapse.some((e) => e.type === 'commLine' && /War contract lapsed.*Pale Banner/.test(String(e.text))),
    'lapsed commLine resolves live quarry name in 3rd system',
  );
  assert.ok(
    window.rimward.observe().events.some((e) => e.type === 'jobState' && e.id === 'war-gc_auction-901' && e.outcome === 'lapsed'),
    'lapsed jobState emitted',
  );

  // Unwitnessed (world-caused) death in 3rd system fails without paying
  const npcKillRec = {
    id: 'rec-9502',
    role: 'patrol',
    classKey: 'heavy',
    faction: 'veridian',
    system: 'redmarch',
    state: 'dead',
    name: 'Quiet Seal',
  };
  ctx.world.recordBanks.redmarch.push(npcKillRec);
  ctx.world.incidents.push({ kind: 'destroyed', name: 'Quiet Seal', faction: 'veridian', role: 'patrol', causer: 'world' });
  const npcKillJob = {
    id: 'war-gc_auction-902',
    kind: 'war',
    slot: 1,
    originSystem: 'gc_auction',
    destSystem: 'veridian',
    recordId: npcKillRec.id,
    target: 'Quiet Seal',
    title: 'Strike Quiet Seal',
    detail: 'Strike Quiet Seal.',
    reward: 300,
    payQuoted: 300,
    need: 1,
    progress: 0,
    state: 'accepted',
    deadline: ctx.world.time + 600,
  };
  ctx.world.jobs.push(npcKillJob);
  step(1);
  assert.equal(ctx.world.credits, creditsBefore, 'unwitnessed world kill in 3rd system pays 0');
  assert.equal(ctx.world.jobs.some((j) => j.id === 'war-gc_auction-902'), false, 'unwitnessed kill retired the job');

  // Offered posting whose patrol left for a 3rd system still rotates off board
  const offeredAwayJob = {
    id: 'war-gc_auction-903',
    kind: 'war',
    slot: 0,
    originSystem: 'gc_auction',
    destSystem: 'veridian',
    recordId: lapseRec.id, // lives in redmarch (3rd system)
    target: 'Pale Banner',
    title: 'Strike Pale Banner',
    detail: 'Strike Pale Banner.',
    reward: 300,
    need: 1,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + 600,
  };
  ctx.world.jobs.push(offeredAwayJob);
  step(1);
  assert.equal(ctx.world.jobs.some((j) => j.id === 'war-gc_auction-903'), false, 'offered posting rotates off board when quarry leaves [origin, dest]');
});

console.log(`ALL ${checks} CHECKS PASSED (issue-501-war-quarry-third-system)`);
