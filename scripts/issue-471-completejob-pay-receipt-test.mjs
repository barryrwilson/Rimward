/**
 * Issue #471 — completeJob publishes settled `pay` on Agent API `jobState`
 * event-ring receipts across every completeJob-settled contract family
 * (`recovery`, `patrol`, `bounty` pirate & ace, `ferry`, `haul`, `chain`
 * step 3), while keeping zero-pay and non-numeric fallback rows safe and
 * JSON-plain with `noteJobOutcome`'s guard and `outcome: 'done'` vocabulary
 * preserved.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-471-completejob-pay-receipt-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems, makeTick } from './lib/boot-harness.mjs';
import { SYSTEMS, FACTION_SERVICES, RECOVERY_HAZARD_TIERS } from '../src/game/state.js';
import { AUTHORED_SYSTEMS } from '../src/game/authored-systems.js';
import { epicEffects } from '../src/game/epics.js';
import { WORLD_FIELDS } from '../src/game/save.js';
import { VERSION, EVENT_TYPES, sanitizeEvent } from '../src/game/agent-schema.js';
import { resolveCompleteJobPay, addCargo } from '../src/systems/station.js';
import { makeChainJob } from '../src/game/jobs-chains.js';

const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => { consoleErrors.push(args.map(String).join(' ')); origConsoleError(...args); };

seedBootRandom();
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];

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
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };
const nodes = () => [...dom.walkDom(document.body)];
const observe = () => window.rimward.observe();

function assertJsonPlain(row, label) {
  const roundTripped = JSON.parse(JSON.stringify(row));
  assert.deepEqual(roundTripped, row, `${label}: JSON-plain round-trip`);
}

function clearRing() {
  ctx.agent.events.length = 0;
  ctx.agent.jobNoted = {};
}

function findJobStateRows(id) {
  return observe().events.filter((e) => e && e.type === 'jobState' && e.id === id);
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

function stepStation(n = 90) {
  for (let i = 0; i < n; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    station.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function stageWreck(sysId, id) {
  ctx.world.aftermath = ctx.world.aftermath
    .filter((a) => a.id !== id && a.system !== sysId);
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery' || j.wreckId === id);
  ctx.world.aftermath.push({
    id,
    kind: 'wreck',
    system: sysId,
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: { x: 700, y: 200, z: 0 },
  });
  ctx.stationDesk.selectService('jobs');
  return ctx.world.jobs.find((j) => j.kind === 'recovery' && j.wreckId === id);
}

function expectedRecoveryPay(sysId) {
  const pirates = SYSTEMS[sysId]?.cast?.pirates ?? 0;
  const tier = RECOVERY_HAZARD_TIERS.find((t) => pirates >= t.minPirates);
  const base = Math.round(300 * (tier?.mult ?? 1));
  const faction = ctx.systems?.[sysId]?.faction;
  const fx = epicEffects(ctx, faction);
  const mult = Number.isFinite(fx?.jobPayMult) ? fx.jobPayMult : 1;
  const svcRaw = AUTHORED_SYSTEMS[sysId] ? 1 : (FACTION_SERVICES[faction]?.jobPayMult ?? 1);
  const svcMult = Number.isFinite(svcRaw) ? svcRaw : 1;
  return Math.round(base * mult * svcMult);
}

// Fresh boot: Title -> New -> Freehold Greenhand.
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 20000;
ctx.world.epics = {};

// 1. Pure resolveCompleteJobPay & schema/save boundary invariants.
check('resolveCompleteJobPay: numeric, zero-pay, non-numeric, prototype-safe, zero-RNG', () => {
  const origRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return origRandom(); };
  try {
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { pay: 375 }), 375);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { pay: 431.4 }), 431);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { pay: 0 }), 0);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { pay: NaN }), undefined);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { pay: Infinity }), undefined);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { pay: -50 }), undefined);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { pay: '375' }), undefined);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { pay: null }), undefined);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, { title: 'no pay key' }), undefined);
    assert.equal(resolveCompleteJobPay({ id: 'r1', reward: 300 }, Object.create({ pay: 9999 })), undefined);

    // Omitted historyMeta fallback order: payQuoted -> reward -> undefined.
    assert.equal(resolveCompleteJobPay({ id: 'r2', payQuoted: 410, reward: 300 }, null), 410);
    assert.equal(resolveCompleteJobPay({ id: 'r2', reward: 300 }, null), 300);
    assert.equal(resolveCompleteJobPay({ id: 'r2', reward: 0 }, null), 0);
    assert.equal(resolveCompleteJobPay({ id: 'r2', payQuoted: NaN, reward: 'bad' }, null), undefined);
    assert.equal(resolveCompleteJobPay({ id: 'r2', payQuoted: -10, reward: -5 }, null), undefined);
    assert.equal(resolveCompleteJobPay(Object.create({ payQuoted: 777, reward: 555 }), null), undefined);
    assert.equal(resolveCompleteJobPay(null, null), undefined);

    // Array historyMeta treated as non-meta, falling back safely to job.
    assert.equal(resolveCompleteJobPay({ id: 'r3', payQuoted: 222 }, []), 222);

    // Schema version, event vocabulary, and persisted fields unchanged.
    assert.equal(VERSION, 2, 'Agent API VERSION stays 2');
    assert.ok(EVENT_TYPES.includes('jobState'), 'jobState stays authored');
    assert.ok(Array.isArray(WORLD_FIELDS) && !WORLD_FIELDS.includes('jobState'), 'no new WORLD_FIELDS');

    // sanitizeEvent keeps omitted pay omitted and numeric pay plain.
    const omittedRow = sanitizeEvent({ type: 'jobState', t: 10, id: 'r-x', kind: 'recovery', outcome: 'done' });
    assert.deepEqual(omittedRow, { type: 'jobState', t: 10, id: 'r-x', kind: 'recovery', outcome: 'done' });
    assert.equal(Object.hasOwn(omittedRow, 'pay'), false);
    const zeroRow = sanitizeEvent({ type: 'jobState', t: 10, id: 'r-0', kind: 'recovery', outcome: 'done', pay: 0 });
    assert.deepEqual(zeroRow, { type: 'jobState', t: 10, id: 'r-0', kind: 'recovery', outcome: 'done', pay: 0 });
  } finally {
    Math.random = origRandom;
  }
  assert.equal(rngCalls, 0, 'resolveCompleteJobPay consumes 0 Math.random draws');
});

// 2. Recovery (Freehold hazard-scaled 375 UU).
check('recovery settlement publishes exact hazard-scaled jobState.pay (375 UU)', () => {
  dock('freehold');
  ctx.stationDesk.selectService('jobs');
  tick(5, 'freehold recovery setup');
  clearRing();
  const job = stageWreck('freehold', 'aft-471-fh');
  assert.ok(job, 'recovery job offered at freehold');
  const wantPay = expectedRecoveryPay('freehold');
  assert.equal(wantPay, 375);
  assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true);
  job.collected = true;
  dock('freehold');
  const before = ctx.world.credits;
  stepStation(90);
  tick(5, 'post-recovery watcher pass');
  const credited = ctx.world.credits - before;
  assert.equal(credited, wantPay, 'credits delta matches 375 UU');
  const rows = findJobStateRows(job.id);
  assert.equal(rows.length, 1, 'exactly one terminal jobState receipt');
  assert.equal(rows[0].kind, 'recovery');
  assert.equal(rows[0].outcome, 'done');
  assert.equal(rows[0].pay, credited);
  assertJsonPlain(rows[0], 'recovery 375');
  const hist = ctx.world.jobHistory.at(-1);
  assert.equal(hist.id, job.id);
  assert.equal(hist.pay, credited);
});

// 3. Recovery with Freehold Epic Stage 2 bonus (375 * 1.15 -> 431 UU, matching #334 playtest).
check('recovery settlement publishes epic-scaled jobState.pay (431 UU)', () => {
  ctx.world.epics = { freehold: 2 };
  dock('freehold');
  ctx.stationDesk.selectService('jobs');
  clearRing();
  const job = stageWreck('freehold', 'aft-471-fh-epic');
  assert.ok(job, 'epic recovery job offered');
  const wantPay = expectedRecoveryPay('freehold');
  assert.equal(wantPay, 431, 'Freehold Stage 2 1.15x scales 375 -> 431');
  assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true);
  job.collected = true;
  dock('freehold');
  const before = ctx.world.credits;
  stepStation(90);
  tick(5, 'post-epic-recovery watcher pass');
  const credited = ctx.world.credits - before;
  assert.equal(credited, wantPay);
  const rows = findJobStateRows(job.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'recovery');
  assert.equal(rows[0].outcome, 'done');
  assert.equal(rows[0].pay, 431);
  assertJsonPlain(rows[0], 'recovery 431');
  ctx.world.epics = {};
});

// 4. Recovery malformed non-numeric fallback stays zero-pay, safe, and JSON-plain.
check('recovery non-numeric fallback settles with pay: 0 and JSON-plain receipt', () => {
  dock('freehold');
  clearRing();
  const job = stageWreck('freehold', 'aft-471-bad');
  assert.ok(job, 'fallback recovery job offered');
  assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true);
  delete job.payQuoted;
  job.reward = 'not-a-number';
  job.collected = true;
  dock('freehold');
  const before = ctx.world.credits;
  stepStation(90);
  tick(5, 'post-fallback-recovery watcher pass');
  assert.equal(ctx.world.credits, before, 'malformed fallback credits 0');
  const rows = findJobStateRows(job.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].outcome, 'done');
  assert.equal(rows[0].pay, 0);
  assert.equal(Number.isFinite(rows[0].pay), true);
  assertJsonPlain(rows[0], 'recovery fallback 0');
});

// 5. Patrol contract (`patrol-lane`).
check('patrol settlement publishes numeric jobState.pay equal to credited payout', () => {
  dock('freehold');
  ctx.stationDesk.selectService('jobs');
  clearRing();
  const patrol = ctx.world.jobs.find((j) => j.id === 'patrol-lane');
  assert.ok(patrol, 'patrol-lane exists');
  patrol.state = 'offered';
  patrol.progress = 0;
  assert.equal(ctx.stationDesk.acceptJob('patrol-lane').ok, true);
  ctx.stationDesk.undock();
  const before = ctx.world.credits;
  const need = patrol.need || 3;
  for (let i = 0; i < need; i++) {
    ctx.lastEvents = [{
      type: 'npcDestroyed',
      causer: 'player',
      ship: { role: 'pirate', record: { role: 'pirate', name: `Raider ${i}` } },
    }];
    station.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  tick(5, 'post-patrol watcher pass');
  const credited = ctx.world.credits - before;
  assert.ok(credited > 0, 'patrol credited positive UU');
  const rows = findJobStateRows('patrol-lane');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'patrol');
  assert.equal(rows[0].outcome, 'done');
  assert.equal(rows[0].pay, credited);
  assertJsonPlain(rows[0], 'patrol');
});

// 6. Pirate bounty & Ace bounty (`bounty-ace`).
check('pirate bounty and ace bounty settlements publish exact jobState.pay', () => {
  dock('freehold');
  ctx.stationDesk.selectService('jobs');
  clearRing();

  // Pirate bounty
  const pirateBounty = ctx.world.jobs.find((j) => j.kind === 'bounty' && j.id !== 'bounty-ace' && j.state === 'offered');
  assert.ok(pirateBounty, 'pirate bounty offered at freehold');
  assert.equal(ctx.stationDesk.acceptJob(pirateBounty.id).ok, true);
  ctx.world.incidents.push({
    kind: 'destroyed',
    name: pirateBounty.target,
    causer: 'player',
    system: 'freehold',
    t: ctx.world.time,
  });
  const beforePirate = ctx.world.credits;
  stepStation(90);
  tick(5, 'post-pirate-bounty watcher pass');
  const pirateCredited = ctx.world.credits - beforePirate;
  assert.ok(pirateCredited > 0, 'pirate bounty credited positive UU');
  const pirateRows = findJobStateRows(pirateBounty.id);
  assert.equal(pirateRows.length, 1);
  assert.equal(pirateRows[0].kind, 'bounty');
  assert.equal(pirateRows[0].outcome, 'done');
  assert.equal(pirateRows[0].pay, pirateCredited);
  assertJsonPlain(pirateRows[0], 'pirate bounty');

  // Ace bounty (`bounty-ace`)
  clearRing();
  const aceBounty = ctx.world.jobs.find((j) => j.id === 'bounty-ace');
  assert.ok(aceBounty, 'bounty-ace exists');
  aceBounty.state = 'offered';
  assert.equal(ctx.stationDesk.acceptJob('bounty-ace').ok, true);
  const allBanks = [
    ...(Array.isArray(ctx.world.records) ? [ctx.world.records] : []),
    ...Object.values(ctx.world.recordBanks ?? {}).filter(Array.isArray),
  ];
  let aceRec = null;
  for (const bank of allBanks) {
    const found = bank.find((r) => r && r.name === aceBounty.target && (r.role === 'ace' || r.classKey === 'ace'));
    if (found) { aceRec = found; break; }
  }
  if (!aceRec) {
    aceRec = {
      id: 'ace-471-fixture',
      name: aceBounty.target,
      role: 'ace',
      classKey: 'ace',
      bounty: aceBounty.reward,
      state: 'dead',
    };
    ctx.world.records.push(aceRec);
  } else {
    aceRec.state = 'dead';
  }
  ctx.world.incidents.push({
    kind: 'destroyed',
    name: aceBounty.target,
    causer: 'player',
    system: 'freehold',
    t: ctx.world.time + 1,
  });
  const beforeAce = ctx.world.credits;
  stepStation(90);
  tick(5, 'post-ace-bounty watcher pass');
  const aceCredited = ctx.world.credits - beforeAce;
  assert.ok(aceCredited > 0, 'ace bounty credited positive UU');
  const aceRows = findJobStateRows('bounty-ace');
  assert.equal(aceRows.length, 1);
  assert.equal(aceRows[0].kind, 'bounty');
  assert.equal(aceRows[0].outcome, 'done');
  assert.equal(aceRows[0].pay, aceCredited);
  assertJsonPlain(aceRows[0], 'ace bounty');
});

// 7. Ferry consignment (`ferry-consignment`).
check('ferry settlement publishes numeric jobState.pay and preserves outcome done', () => {
  dock('freehold');
  ctx.cargo.length = 0;
  ctx.stationDesk.selectService('jobs');
  clearRing();
  const ferry = ctx.world.jobs.find((j) => j.id === 'ferry-consignment');
  assert.ok(ferry, 'ferry-consignment exists');
  ferry.state = 'offered';
  const res = ctx.stationDesk.acceptJob('ferry-consignment');
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.ok(ferry.destSystem && Object.hasOwn(SYSTEMS, ferry.destSystem), 'ferry destSystem assigned');
  const dest = ferry.destSystem;
  const before = ctx.world.credits;
  dock(dest);
  stepStation(90);
  tick(5, 'post-ferry watcher pass');
  const credited = ctx.world.credits - before;
  assert.ok(credited > 0, 'ferry credited positive UU');
  const rows = findJobStateRows('ferry-consignment');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'ferry');
  assert.equal(rows[0].outcome, 'done');
  assert.equal(rows[0].pay, credited);
  assertJsonPlain(rows[0], 'ferry');
});

// 8. Legacy haul consignment (`haul-provisions`, settled via `settleHaulJob`).
check('haul settlement publishes numeric jobState.pay and preserves outcome done', () => {
  dock('freehold');
  ctx.cargo.length = 0;
  clearRing();
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.id !== 'haul-provisions');
  const haul = {
    id: 'haul-provisions',
    kind: 'haul',
    title: 'Haul 5 Provisions',
    originSystem: 'freehold',
    originPrice: 50,
    payQuoted: 350,
    reward: 350,
    state: 'accepted',
  };
  ctx.world.jobs.push(haul);
  addCargo(ctx, 'provisions', 5);
  const primaryGateDest = SYSTEMS.freehold.gates[0].to;
  const before = ctx.world.credits;
  dock(primaryGateDest);
  stepStation(90);
  tick(5, 'post-haul watcher pass');
  const credited = ctx.world.credits - before;
  assert.equal(credited, 350, 'haul credited exact quoted 350 UU');
  const rows = findJobStateRows('haul-provisions');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'haul');
  assert.equal(rows[0].outcome, 'done');
  assert.equal(rows[0].pay, credited);
  assertJsonPlain(rows[0], 'haul');
});

// 9. Chain step 3: both quoted positive payout and zero-pay unstamped fallback.
check('chain step 3 publishes quoted pay and zero-pay fallback cleanly', () => {
  dock('freehold');
  clearRing();

  // Paid chain step 3
  const paidChain = makeChainJob('freehold', 3);
  assert.ok(paidChain, 'freehold chain step 3 created');
  paidChain.state = 'accepted';
  paidChain.payQuoted = 420;
  ctx.world.jobs.push(paidChain);
  const beforePaid = ctx.world.credits;
  stepStation(90);
  tick(5, 'post-chain-paid watcher pass');
  // Credits may include +2 fallback thank-you if gear cannot seat, while pay is 420.
  assert.ok(ctx.world.credits >= beforePaid + 420, 'chain paid at least payQuoted');
  const paidRows = findJobStateRows(paidChain.id);
  assert.equal(paidRows.length, 1);
  assert.equal(paidRows[0].kind, 'chain');
  assert.equal(paidRows[0].outcome, 'done');
  assert.equal(paidRows[0].pay, 420);
  assertJsonPlain(paidRows[0], 'chain paid');

  // Zero-pay chain step 3 (payQuoted omitted)
  dock('veridian');
  clearRing();
  const zeroChain = makeChainJob('veridian', 3);
  assert.ok(zeroChain, 'veridian chain step 3 created');
  zeroChain.state = 'accepted';
  delete zeroChain.payQuoted;
  ctx.world.jobs.push(zeroChain);
  stepStation(90);
  tick(5, 'post-chain-zero watcher pass');
  const zeroRows = findJobStateRows(zeroChain.id);
  assert.equal(zeroRows.length, 1);
  assert.equal(zeroRows[0].kind, 'chain');
  assert.equal(zeroRows[0].outcome, 'done');
  assert.equal(zeroRows[0].pay, 0);
  assertJsonPlain(zeroRows[0], 'chain zero-pay');
});

assert.equal(updateErrors, 0, 'zero system update errors');
assert.equal(consoleErrors.length, 0, 'zero console errors: ' + consoleErrors.join('; '));
console.log(`ALL ${checks} CHECKS PASSED (issue #471 completeJob jobState pay receipt)`);
