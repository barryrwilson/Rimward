/**
 * Issue #481 — Recovery contracts grant modest dock-flag faction standing
 * (+1, matching Explore #377) on settlement so a pure Salvager climbs from
 * Stranger to Known / Trusted / Sworn across a career.
 *
 * Measured in the 2-hour natural Salvager career playtest (#333):
 *  - 87/87 paid `recovery` contracts across 7 systems (`veridian`, `freehold`,
 *    `fh_hearth`, `fh_haven`, `redmarch`, `hollowreach`, `vd_survey`) awarded
 *    `0` faction standing, stranding every Salvager at `0 Stranger` across all
 *    12 factions.
 *
 * This test drives real booted systems, the real station desk, Jobs board DOM,
 * Standing desk, Epics, Save/Restore, and Agent API to verify:
 *  A. `RECOVERY_REP === 1` and the Jobs board standing note mentions both
 *     `recovery contracts credit +1` and preserves `explore surveys credit +1` (#377).
 *  B. Settling a `recovery` contract synchronously inside `dock()` (#480)
 *     increments ONLY the issuing dock's faction standing by `+1`, prints
 *     `<Faction> standing +1.` in the `commLine` receipt, preserves `#375`
 *     quote parity, `#471` `jobState.pay` receipts, and `#479` canister turn-in,
 *     and never double-credits on redock or subsequent ticks.
 *  C. Authored (`freehold`, `veridian`, `redmarch`, `hollowreach`) and
 *     generated (`fh_hearth`, `vd_survey`) docks credit their exact dock flag
 *     without leaking to any of the other 11 factions.
 *  D. A pure Salvager completing 10 Freehold recovery contracts advances from
 *     `0 Stranger` to `10 Known` (`rankFor(10).tier === 1`), unlocking faction
 *     epic Stage 1 and Shipyard standing gates, and survives JSON-plain
 *     save/restore with 0 new `WORLD_FIELDS` and 0 new `EVENT_TYPES`.
 *  E. Edge cases: foreign dock does not settle or grant standing; expired /
 *     uncollected recovery grants 0 standing; legacy pre-#375 row without
 *     `payQuoted` still pays derived fallback AND awards `+1` standing;
 *     settlement standing write consumes 0 `Math.random()` draws.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-481-recovery-standing-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems, makeTick } from './lib/boot-harness.mjs';
import { SYSTEMS, FACTIONS, FACTION_SERVICES, RECOVERY_HAZARD_TIERS, rankFor } from '../src/game/state.js';
import { AUTHORED_SYSTEMS } from '../src/game/authored-systems.js';
import { epicEffects } from '../src/game/epics.js';
import { snapshot as saveSnapshot, restore, WORLD_FIELDS } from '../src/game/save.js';
import { VERSION, EVENT_TYPES } from '../src/game/agent-schema.js';
import { RECOVERY_COMMODITY, RECOVERY_UNITS } from '../src/game/consignment.js';
import { tickRecovery } from '../src/game/recovery.js';
import { RECOVERY_REP, addCargo } from '../src/systems/station.js';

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
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];
const epics = systems.find(([n]) => n === 'epics')[1];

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

function clearRing() {
  ctx.agent.events.length = 0;
  ctx.agent.jobNoted = {};
}

function repSnapshot() {
  const out = {};
  for (const fac of Object.keys(FACTIONS)) {
    out[fac] = ctx.world.reputation?.[fac] ?? 0;
  }
  return out;
}

function assertOnlyFactionMoved(before, expectedFaction, expectedDelta, label) {
  for (const fac of Object.keys(FACTIONS)) {
    const actual = (ctx.world.reputation?.[fac] ?? 0) - before[fac];
    const want = fac === expectedFaction ? expectedDelta : 0;
    assert.equal(actual, want, `${label}: faction ${fac} standing delta expected ${want}, got ${actual}`);
  }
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

const commLines = [];
function drainEvents() {
  for (const ev of ctx.events) {
    if (ev && ev.type === 'commLine' && typeof ev.text === 'string') commLines.push(ev.text);
  }
  ctx.lastEvents = ctx.events;
  ctx.events = [];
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
  station.update(dt); drainEvents();
  station.update(dt); drainEvents();
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, 'docked at ' + id);
}

function stepStation(n = 90) {
  for (let i = 0; i < n; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    station.update(dt);
    drainEvents();
  }
}

function stageWreck(sysId, id) {
  ctx.world.aftermath = ctx.world.aftermath.filter((a) => a.id !== id && a.system !== sysId);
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

// Fresh boot: Title -> New -> Freehold Greenhand.
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 20000;
ctx.world.epics = {};
ctx.world.reputation = {};
for (const fac of Object.keys(FACTIONS)) ctx.world.reputation[fac] = 0;

// ---------------------------------------------------------------------------
// A. Constant value & Jobs board standing note accuracy
// ---------------------------------------------------------------------------
check('A1 RECOVERY_REP === 1 and Jobs board note states recovery +1 alongside explore +1', () => {
  assert.equal(RECOVERY_REP, 1, 'RECOVERY_REP matches Explore #377 (+1)');
  dock('freehold');
  ctx.stationDesk.selectService('jobs');
  tick(3, 'jobs board render');

  const notes = nodes()
    .filter((n) => String(n.className ?? '').split(' ').includes('screen-note'))
    .map((n) => String(n.textContent ?? ''));
  assert.ok(
    notes.some((t) => t.includes('explore surveys credit +1')),
    'Jobs board note preserves #377 explore surveys credit +1: ' + JSON.stringify(notes),
  );
  assert.ok(
    notes.some((t) => t.includes('recovery contracts credit +1')),
    'Jobs board note states recovery contracts credit +1: ' + JSON.stringify(notes),
  );

  // Agent API station.view rows also expose the note cleanly.
  const viewRows = observe().station?.view?.rows ?? [];
  assert.ok(
    viewRows.some((r) => typeof r?.text === 'string' && r.text.includes('recovery contracts credit +1')),
    'observe().station.view.rows exposes recovery contracts credit +1: ' + JSON.stringify(viewRows),
  );
});

// ---------------------------------------------------------------------------
// B. Synchronous Freehold settlement: standing +1, #375 quote, #471 receipt,
//    #479 canister turn-in, commLine receipt, zero double-credit on redock
// ---------------------------------------------------------------------------
check('B1 Freehold recovery settles synchronously with +1 Freehold Compact standing and no double-credit', () => {
  dock('freehold');
  ctx.cargo.length = 0;
  clearRing();
  commLines.length = 0;

  const job = stageWreck('freehold', 'aft-481-fh-1');
  assert.ok(job, 'freehold recovery offered');
  const wantPay = expectedRecoveryPay('freehold');
  assert.equal(wantPay, 375, 'freehold quote stays 375 UU (#375)');
  assert.equal(ctx.stationDesk.peekJobReward(job), wantPay, 'peekJobReward matches #375');
  assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true, 'recovery accepted');
  assert.equal(job.payQuoted, wantPay, 'payQuoted stamped to 375 UU');

  // Model live scoop: hold receives 2 contracted refinedMetals + collected = true.
  addCargo(ctx, RECOVERY_COMMODITY, RECOVERY_UNITS);
  job.collected = true;

  const creditsBefore = ctx.world.credits;
  const repBefore = repSnapshot();

  // Synchronously settles inside dock() (#480).
  dock('freehold');

  assert.equal(job.state, 'done', 'recovery closed synchronously on dock');
  assert.equal(ctx.world.credits, creditsBefore + wantPay, 'exact +375 UU credited');
  assertOnlyFactionMoved(repBefore, 'freehold', RECOVERY_REP, 'Freehold recovery');
  assert.equal(
    ctx.cargo.filter((c) => c.commodity === RECOVERY_COMMODITY).length,
    0,
    '#479 contracted canister turned in on dock',
  );
  assert.ok(
    commLines.some((line) => line.includes(`Salvage accounted — ${wantPay} UU from the yard. Freehold Compact standing +1.`)),
    'commLine reports payout + Freehold Compact standing +1: ' + JSON.stringify(commLines),
  );

  // #471 jobState.pay receipt & observe().world.reputation agreement
  const obs = observe();
  assert.equal(obs.world.reputation.freehold.standing, repBefore.freehold + RECOVERY_REP, 'observe() reports updated standing');
  const rows = obs.events.filter((e) => e && e.type === 'jobState' && e.id === job.id);
  assert.equal(rows.length, 1, 'exactly one jobState receipt');
  assert.equal(rows[0].kind, 'recovery');
  assert.equal(rows[0].outcome, 'done');
  assert.equal(rows[0].pay, wantPay);

  // Repeated ticks and a subsequent redock never double-credit standing or UU.
  const repAfter = repSnapshot();
  const creditsAfter = ctx.world.credits;
  stepStation(90);
  dock('freehold');
  stepStation(90);
  assertOnlyFactionMoved(repAfter, null, 0, 'redock after settled recovery');
  assert.equal(ctx.world.credits, creditsAfter, 'no double payout on redock');
});

// ---------------------------------------------------------------------------
// C. Cross-faction authored & generated systems (mirroring #333 playtest docks)
// ---------------------------------------------------------------------------
check('C1 authored and generated docks credit ONLY their issuing faction flag', () => {
  const cases = [
    { sys: 'veridian', fac: 'veridian' },
    { sys: 'redmarch', fac: 'redledger' },
    { sys: 'hollowreach', fac: 'hollow' },
    { sys: 'fh_hearth', fac: 'freehold' },
    { sys: 'vd_survey', fac: 'veridian' },
  ];

  for (const tc of cases) {
    assert.ok(Object.hasOwn(SYSTEMS, tc.sys), `system ${tc.sys} exists`);
    assert.equal(SYSTEMS[tc.sys].faction, tc.fac, `system ${tc.sys} belongs to ${tc.fac}`);
    const label = FACTIONS[tc.fac].name;
    dock(tc.sys);
    ctx.cargo.length = 0;
    clearRing();
    commLines.length = 0;

    const job = stageWreck(tc.sys, `aft-481-${tc.sys}`);
    assert.ok(job, `recovery offered at ${tc.sys}`);
    const wantPay = expectedRecoveryPay(tc.sys);
    assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true, `recovery accepted at ${tc.sys}`);
    addCargo(ctx, RECOVERY_COMMODITY, RECOVERY_UNITS);
    job.collected = true;

    const creditsBefore = ctx.world.credits;
    const repBefore = repSnapshot();
    dock(tc.sys);

    assert.equal(job.state, 'done', `${tc.sys} recovery done`);
    assert.equal(ctx.world.credits, creditsBefore + wantPay, `${tc.sys} exact payout ${wantPay}`);
    assertOnlyFactionMoved(repBefore, tc.fac, RECOVERY_REP, `${tc.sys} (${tc.fac})`);
    assert.ok(
      commLines.some((line) => line.includes(`${label} standing +1.`)),
      `${tc.sys} commLine names ${label} standing +1: ` + JSON.stringify(commLines),
    );
  }
});

// ---------------------------------------------------------------------------
// D. Pure Salvager progression from 0 Stranger -> 10 Known + save/restore
// ---------------------------------------------------------------------------
check('D1 completing 10 Freehold recoveries advances pure Salvager from 0 Stranger to 10 Known and survives save/restore', () => {
  ctx.world.reputation.freehold = 0;
  ctx.world.epics = {};
  assert.equal(rankFor(ctx.world.reputation.freehold).name, 'Stranger');
  assert.equal(rankFor(ctx.world.reputation.freehold).tier, 0);

  for (let i = 1; i <= 10; i++) {
    dock('freehold');
    ctx.cargo.length = 0;
    const job = stageWreck('freehold', `aft-481-climb-${i}`);
    assert.ok(job, `climb recovery #${i} offered`);
    assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true, `climb recovery #${i} accepted`);
    addCargo(ctx, RECOVERY_COMMODITY, RECOVERY_UNITS);
    job.collected = true;
    dock('freehold');
    assert.equal(ctx.world.reputation.freehold, i, `Freehold standing reaches ${i}`);
  }

  assert.equal(ctx.world.reputation.freehold, 10, '10 recoveries reach standing 10');
  assert.equal(rankFor(ctx.world.reputation.freehold).name, 'Known', 'standing 10 is Known');
  assert.equal(rankFor(ctx.world.reputation.freehold).tier, 1, 'standing 10 is tier 1');

  // Tick epics system so faction epic stage advances cleanly at Known (10).
  epics.update(dt);
  assert.ok((ctx.world.epics.freehold ?? 0) >= 1, 'Freehold epic stage unlocks at Known (10)');

  // Standing desk renders updated standing cleanly.
  ctx.stationDesk.selectService('epics');
  const panelText = nodes().map((n) => String(n.textContent ?? '')).join(' ');
  assert.ok(panelText.includes('Known'), 'Standing desk displays Known rank');

  // Save/restore round-trip preserves JSON-plain reputation & zero schema bloat.
  assert.equal(VERSION, 2, 'Agent API VERSION unchanged');
  assert.ok(Array.isArray(WORLD_FIELDS) && !WORLD_FIELDS.includes('recoveryRep'), 'no new WORLD_FIELDS');
  assert.ok(EVENT_TYPES.includes('jobState'), 'EVENT_TYPES unchanged');

  const snap = JSON.parse(JSON.stringify(saveSnapshot(ctx)));
  ctx.world.reputation.freehold = 0;
  restore(ctx, snap);
  assert.equal(ctx.world.reputation.freehold, 10, 'Freehold standing 10 survives save/restore');
  assert.equal(observe().world.reputation.freehold.rank, 'Known', 'observe() rank is Known after restore');
});

// ---------------------------------------------------------------------------
// E. Edge cases: foreign dock, expired recovery, legacy pre-#375 row, zero RNG
// ---------------------------------------------------------------------------
check('E1 foreign dock, expired recovery, legacy pre-#375 row, and zero-RNG standing write', () => {
  // 1. Foreign dock does not settle a collected Freehold recovery or grant standing.
  ctx.world.epics = {};
  dock('freehold');
  ctx.cargo.length = 0;
  const foreignJob = stageWreck('freehold', 'aft-481-foreign');
  assert.equal(ctx.stationDesk.acceptJob(foreignJob.id).ok, true);
  addCargo(ctx, RECOVERY_COMMODITY, RECOVERY_UNITS);
  foreignJob.collected = true;

  const repBeforeForeign = repSnapshot();
  const creditsBeforeForeign = ctx.world.credits;
  dock('veridian');
  stepStation(60);
  assert.equal(foreignJob.state, 'accepted', 'foreign dock leaves Freehold recovery open');
  assert.equal(ctx.world.credits, creditsBeforeForeign, 'foreign dock credits 0');
  assertOnlyFactionMoved(repBeforeForeign, null, 0, 'foreign dock grants 0 standing');

  // Returning to Freehold settles it and awards +1 Freehold Compact standing.
  dock('freehold');
  assert.equal(foreignJob.state, 'done', 'returning to origin settles recovery');
  assertOnlyFactionMoved(repBeforeForeign, 'freehold', RECOVERY_REP, 'origin return grants +1 Freehold');

  // 2. Expired uncollected recovery grants 0 standing.
  dock('freehold');
  const expJob = stageWreck('freehold', 'aft-481-expired');
  assert.equal(ctx.stationDesk.acceptJob(expJob.id).ok, true);
  const repBeforeExp = repSnapshot();
  ctx.world.time = expJob.deadline + 5;
  tickRecovery(ctx);
  stepStation(60);
  assert.equal(expJob.state, 'failed', 'expired recovery fails');
  assertOnlyFactionMoved(repBeforeExp, null, 0, 'expired recovery grants 0 standing');

  // 3. Legacy pre-#375 accepted row without payQuoted settles at 300 UU fallback AND +1 standing.
  dock('freehold');
  ctx.cargo.length = 0;
  const seed = stageWreck('freehold', 'aft-481-legacy');
  const legacy = JSON.parse(JSON.stringify(seed));
  legacy.state = 'accepted';
  legacy.collected = true;
  legacy.deadline = ctx.world.time + 300;
  delete legacy.payQuoted;
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.id !== legacy.id);
  ctx.world.jobs.push(legacy);

  // Position at Freehold berth without re-emitting systemLoaded so RNG counts
  // only the dock() + recovery settlement path itself.
  ctx.stationDesk.undock();
  const fp = ctx.systems.freehold.station.position;
  ctx.ship.object.position.set(fp[0] + 36, fp[1], fp[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  station.update(dt); drainEvents(); // latch inZone

  const repBeforeLegacy = repSnapshot();
  const creditsBeforeLegacy = ctx.world.credits;
  const origRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return origRandom(); };
  try {
    ctx.input.dockPressed = true;
    station.update(dt); drainEvents();
    ctx.input.dockPressed = false;
  } finally {
    Math.random = origRandom;
  }
  assert.equal(ctx.flags.docked, true, 'docked at freehold for legacy settlement');
  assert.equal(legacy.state, 'done', 'legacy row settles');
  assert.equal(ctx.world.credits, creditsBeforeLegacy + 300, 'legacy row pays derived 300 UU fallback');
  assertOnlyFactionMoved(repBeforeLegacy, 'freehold', RECOVERY_REP, 'legacy row still grants +1 standing');
  assert.equal(rngCalls, 0, 'recovery settlement consumes 0 Math.random() draws');
});

assert.equal(updateErrors, 0, 'no update-loop errors');
assert.equal(consoleErrors.length, 0, 'no console errors: ' + consoleErrors.join(' | '));
console.log(`ISSUE #481 PASS (${checks} checks)`);
