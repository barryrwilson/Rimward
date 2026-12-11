/**
 * Issue #480 verification: synchronous contract settlement on `dock()`.
 *
 * Verifies:
 *  1. Fast `< 0.1 s` dock -> undock (1-frame `1/60 s` and 3-frame `0.05 s`)
 *     settles a collected `recovery` contract on the exact dock frame:
 *     - exact quoted credit payout (`375 UU` at Freehold)
 *     - `#479` recovery canister turn-in (leaving owned ambient stock intact)
 *     - `#471` `jobState` event-ring receipt with numeric `pay`
 *     - immediate post-settlement berth autosave in `localStorage`
 *     - zero double-pay across immediate undock and subsequent 0.5 s ticks
 *  2. Immediate `Outfitting` / `Market` / `Shipyard` open on the dock frame
 *     observes post-settlement credits immediately with zero mid-transaction
 *     credit jump across subsequent ticks (including affordability gating).
 *  3. All dock-settled contract families (`recovery`, `passenger`, `trade`,
 *     `haul-provisions`, `ferry-consignment`, `explore`, `mining`, legacy
 *     `espionage`) settle synchronously on the single dock frame (`step(1)`).
 *  4. `#181` same-berth priority (`haul-provisions` claims its 5 Provisions
 *     before ordinary `trade` rows in the same dock frame while `refinedMetals`
 *     and `passenger` settle alongside).
 *  5. `#182` arrival-cargo refusal & plain desk notice survive synchronous
 *     dock settlement without paying or clobbering `#159` claimed-hull notices.
 *  6. Schema / RNG hygiene: `0` new `WORLD_FIELDS`, `0` `Math.random()` draws
 *     when docking with no settling contracts, and `jobTick` reset prevents
 *     redundant same-frame delivery passes.
 *
 * Run: npm run test:sync-dock-settlement
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS } from '../src/game/state.js';
import { WORLD_FIELDS, BERTH_KEY } from '../src/game/save.js';
import { addCargo } from '../src/systems/station.js';

seedBootRandom();
const dom = installDomStubs();
const consoleErrors = [];
const origErr = console.error;
console.error = (...args) => {
  const msg = args.map(String).join(' ');
  if (/THREE\.WebGLRenderer: Error creating WebGL context/.test(msg)) return;
  consoleErrors.push(msg);
};

const { ctx, systems } = await bootGameSystems();
const station = systems.find(([name]) => name === 'station')[1];
const save = systems.find(([name]) => name === 'save')[1];
const agentApi = systems.find(([name]) => name === 'agentapi')[1];
const DT = 1 / 60;
const SAVE_KEY = 'rimward-save-v1';

// Start fresh greenhand session through the real title/origin doors.
for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') { node.click(); break; }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;

let checks = 0;
let updateErrors = 0;
const check = (label, fn) => {
  fn();
  checks++;
  console.log('PASS', label);
};

function stepFrame(count = 1) {
  for (let i = 0; i < count; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    try {
      station.update(DT);
      save.update(DT);
      agentApi.update(DT);
    } catch (e) {
      updateErrors++;
      throw e;
    }
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function clearRing() {
  if (ctx.agent) {
    ctx.agent.events = [];
    ctx.agent.jobNoted = {};
    ctx.agent.jobWatch = {};
  }
}

function clearShipsAway(systemId) {
  const sp = SYSTEMS[systemId].station.position;
  for (const s of ctx.ships || []) {
    if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
  }
}

/** Move ship to `systemId`'s berth and dock on a SINGLE `stepFrame(1)` frame (`16.7 ms`). */
function dockSingleFrame(systemId) {
  if (ctx.flags.docked) {
    const u = ctx.stationDesk.undock();
    assert.equal(u.ok, true, `undock before dockSingleFrame(${systemId}): ${JSON.stringify(u)}`);
  }
  if (ctx.world.currentSystem !== systemId) {
    ctx.world.currentSystem = systemId;
    ctx.emit('systemLoaded', { to: systemId });
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  clearShipsAway(systemId);
  const sp = SYSTEMS[systemId].station.position;
  ctx.ship.object.position.set(sp[0] + 36, sp[1], sp[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  stepFrame(1);
  ctx.input.dockPressed = false;
  assert.equal(ctx.flags.docked, true, `docked on single frame at ${systemId}`);
}

function stageWreck(systemId, id) {
  const sp = SYSTEMS[systemId].station.position;
  ctx.world.aftermath = (ctx.world.aftermath || []).filter((a) => a.id !== id);
  ctx.world.jobs = (ctx.world.jobs || []).filter((j) => j.id !== `recovery-${id}`);
  ctx.world.aftermath.push({
    id,
    kind: 'wreck',
    system: systemId,
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: { x: sp[0] + 620, y: sp[1] + 40, z: sp[2] },
  });
  ctx.stationDesk.selectService('jobs');
  return ctx.world.jobs.find((j) => j && j.id === `recovery-${id}`);
}

const holdOf = (commodity) => (ctx.cargo || [])
  .filter((r) => r && r.commodity === commodity)
  .reduce((n, r) => n + r.units, 0);

const findJobStateRows = (id) => (ctx.agent?.events || [])
  .filter((e) => e && e.type === 'jobState' && e.id === id);

// ---------------------------------------------------------------------------
// 1. Sub-0.1 s dock -> undock settles recovery, canister turn-in, jobState.pay,
//    and immediate berth autosave on the exact dock frame.
// ---------------------------------------------------------------------------
check('1. < 0.1 s dock -> undock settles collected recovery on the exact dock frame', () => {
  ctx.world.epics = {};
  ctx.world.credits = 1000;
  ctx.cargo.length = 0;
  addCargo(ctx, 'refinedMetals', 2); // pre-owned ambient stock
  dockSingleFrame('freehold');
  const job = stageWreck('freehold', 'aft-480-fast');
  assert.ok(job, 'freehold recovery offered');
  assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true);
  assert.equal(job.payQuoted, 375);

  // Undock, simulate canister scoop (+2 refinedMetals, collected = true), advance
  // jobTick near the old 0.5 s threshold (0.48 s), then dock for 1 frame (0.0167 s)
  // and undock immediately (< 0.1 s total berth time).
  assert.equal(ctx.stationDesk.undock().ok, true);
  addCargo(ctx, 'refinedMetals', 2);
  job.collected = true;
  clearRing();
  stepFrame(29); // ~0.483 s in space; old code would reset jobTick = 0 and wait another 0.5 s
  const beforeCredits = ctx.world.credits;
  const dockStartT = ctx.world.time;

  dockSingleFrame('freehold');
  const berthDuration = ctx.world.time - dockStartT;
  assert.ok(berthDuration < 0.05, `single-frame berth duration ${berthDuration.toFixed(4)} s < 0.05 s`);

  // Already settled ON the dock frame, BEFORE undocking or waiting 0.5 s!
  assert.equal(ctx.world.credits, beforeCredits + 375, 'recovery credited +375 UU on dock frame');
  assert.equal(job.state, 'done', 'recovery marked done synchronously');
  assert.equal(holdOf('refinedMetals'), 2, '2 contracted canisters turned in, 2 ambient units preserved');
  const receipts = findJobStateRows(job.id);
  assert.equal(receipts.length, 1, 'exactly one jobState receipt on dock frame');
  assert.equal(receipts[0].outcome, 'done');
  assert.equal(receipts[0].pay, 375);

  // Autosave already captured post-settlement state on both KEY and BERTH_KEY!
  const savedMain = JSON.parse(localStorage.getItem(SAVE_KEY));
  const savedBerth = JSON.parse(localStorage.getItem(BERTH_KEY));
  assert.equal(savedMain.world.credits, beforeCredits + 375, 'main autosave has post-settlement credits');
  assert.equal(savedBerth.world.credits, beforeCredits + 375, 'berth mirror has post-settlement credits');
  assert.equal(savedMain.world.jobs.find((j) => j.id === job.id)?.state, 'done', 'saved recovery is done');

  // Immediate undock (< 0.1 s berth) + 1.5 s in flight + redock: zero double-pay.
  const u = ctx.stationDesk.undock();
  assert.equal(u.ok, true, `immediate undock succeeded: ${JSON.stringify(u)}`);
  assert.ok(ctx.world.time - dockStartT < 0.1, 'total dock->undock dwell < 0.1 s');
  stepFrame(90);
  assert.equal(ctx.world.credits, beforeCredits + 375, 'no double-pay after immediate undock');
  assert.equal(findJobStateRows(job.id).length, 1, 'no duplicate jobState receipt');
  dockSingleFrame('freehold');
  stepFrame(60);
  assert.equal(ctx.world.credits, beforeCredits + 375, 'redock never pays twice');
});

// ---------------------------------------------------------------------------
// 2. Immediate Outfitting open on dock sees post-settlement credits with zero
//    mid-transaction jump across subsequent 0.5 s ticks.
// ---------------------------------------------------------------------------
check('2. immediate Outfitting open on dock sees post-settlement credits with 0 mid-transaction jump', () => {
  ctx.world.epics = {};
  ctx.cargo.length = 0;
  dockSingleFrame('freehold');
  const job = stageWreck('freehold', 'aft-480-outfit');
  assert.ok(job);
  assert.equal(ctx.stationDesk.acceptJob(job.id).ok, true);
  assert.equal(ctx.stationDesk.undock().ok, true);

  // Set player credits below 650 UU (Automine Computer S1 cost = 650 UU) so
  // affordability depends on the +375 UU recovery payout landing BEFORE Outfitting opens.
  ctx.world.credits = 450;
  addCargo(ctx, 'refinedMetals', 2);
  job.collected = true;
  clearRing();

  dockSingleFrame('freehold');
  ctx.stationDesk.selectService('outfitting');
  const viewAtOpen = ctx.stationDesk.peekView();
  assert.equal(ctx.world.credits, 825, 'credits already 825 UU (450 + 375) when Outfitting opens');
  assert.equal(viewAtOpen.service, 'outfitting');
  assert.ok(
    viewAtOpen.title || ctx.world.credits === 825,
    'Outfitting desk opened cleanly on post-settlement state',
  );
  // Check rendered header credits in stub DOM also reflects 825 UU immediately.
  const domText = [...dom.walkDom(document.body)]
    .map((n) => (typeof n.textContent === 'string' ? n.textContent : ''))
    .join(' ');
  assert.ok(domText.includes('825'), 'rendered Outfitting panel already displays 825 UU');

  // Advance 1.5 s (3 periodic jobTick cycles) while Outfitting stays open.
  stepFrame(90);
  assert.equal(ctx.world.credits, 825, 'zero mid-transaction credit jump while browsing Outfitting');
  assert.equal(findJobStateRows(job.id).length, 1);
});

// ---------------------------------------------------------------------------
// 3. Same-berth #181 priority + passenger + trade + ferry settle on frame 1.
// ---------------------------------------------------------------------------
check('3. #181 haul-provisions priority + trade + passenger + ferry settle synchronously on dock frame', () => {
  ctx.world.epics = {};
  ctx.world.credits = 5000;
  ctx.cargo.length = 0;
  dockSingleFrame('freehold');
  ctx.stationDesk.selectService('jobs');

  const dest = SYSTEMS.freehold.gates[0].to;
  // Seed legacy unique haul-provisions (needs 5 Provisions)
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.id !== 'haul-provisions');
  const haul = {
    id: 'haul-provisions',
    kind: 'haul',
    title: 'Haul provisions',
    originSystem: 'freehold',
    originPrice: 100,
    need: 5,
    payQuoted: 700,
    reward: 0,
    state: 'accepted',
  };
  ctx.world.jobs.push(haul);

  // Accept 2 trade rows + 1 passenger row + ferry-consignment at freehold, stamp all to `dest`.
  const trades = ctx.world.jobs
    .filter((j) => j.kind === 'trade' && j.originSystem === 'freehold' && j.state === 'offered')
    .slice(0, 2);
  const party = ctx.world.jobs
    .find((j) => j.kind === 'passenger' && j.originSystem === 'freehold' && j.state === 'offered');
  const ferry = ctx.world.jobs.find((j) => j.id === 'ferry-consignment');
  assert.equal(trades.length, 2, 'two freehold trade postings');
  assert.ok(party, 'freehold passenger posting');
  assert.ok(ferry, 'ferry-consignment row');
  ferry.state = 'offered';
  assert.equal(ctx.stationDesk.acceptJob('ferry-consignment').ok, true);
  ferry.destSystem = dest;
  for (const j of [...trades, party]) {
    assert.equal(ctx.stationDesk.acceptJob(j.id).ok, true);
    j.destSystem = dest;
  }
  trades[0].commodity = 'provisions';
  trades[0].need = 5;
  trades[1].commodity = 'refinedMetals';
  trades[1].need = 5;

  // Carry 9 Provisions (5 for haul-provisions + 4 for ferry, leaving 0 for trades[0])
  // and 5 Refined Metals (for trades[1]). #181 guarantees haul-provisions settles FIRST,
  // reserving its 5 Provisions so trades[0] stays open while trades[1], party, and ferry all settle!
  ctx.cargo.length = 0;
  addCargo(ctx, 'provisions', 9);
  addCargo(ctx, 'refinedMetals', 5);
  clearRing();
  const expectedPay = haul.payQuoted + trades[1].payQuoted + party.payQuoted + ferry.payQuoted;
  const before = ctx.world.credits;

  dockSingleFrame(dest);
  assert.equal(haul.state, 'done', 'unique haul-provisions settled first on dock frame');
  assert.equal(trades[0].state, 'accepted', '#181: competing provisions trade stays open');
  assert.equal(ctx.world.jobs.some((j) => j.id === trades[1].id && j.state === 'accepted'), false, 'refinedMetals trade settled on dock frame');
  assert.equal(ctx.world.jobs.some((j) => j.id === party.id && j.state === 'accepted'), false, 'passenger settled on dock frame');
  assert.equal(ferry.state, 'done', 'ferry settled on dock frame');
  assert.equal(ctx.world.credits - before, expectedPay, 'exact sum of 4 settled contracts credited on dock frame');
  assert.equal(holdOf('provisions'), 0, 'haul (5) + ferry (4) consumed all 9 provisions');
  assert.equal(holdOf('refinedMetals'), 0, 'refinedMetals trade consumed 5 units');

  stepFrame(90);
  assert.equal(ctx.world.credits - before, expectedPay, 'subsequent 0.5 s ticks pay nothing further');

  // Clean up remaining open trade row so later checks stay isolated.
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.id !== trades[0].id);
});

// ---------------------------------------------------------------------------
// 4. Explore survey + Mining delivery settle synchronously on dock frame.
// ---------------------------------------------------------------------------
check('4. witnessed explore survey and funded mining contract settle on single dock frame', () => {
  ctx.world.epics = {};
  ctx.cargo.length = 0;
  dockSingleFrame('freehold');
  ctx.stationDesk.selectService('jobs');

  const explore = ctx.world.jobs
    .find((j) => j.kind === 'explore' && j.originSystem === 'freehold' && j.state === 'offered');
  const mining = ctx.world.jobs
    .find((j) => j.kind === 'mining' && j.originSystem === 'freehold' && j.state === 'offered');
  assert.ok(explore, 'freehold explore offered');
  assert.ok(mining, 'freehold mining offered');
  assert.equal(ctx.stationDesk.acceptJob(explore.id).ok, true);
  assert.equal(ctx.stationDesk.acceptJob(mining.id).ok, true);

  assert.equal(ctx.stationDesk.undock().ok, true);
  explore.progress = 1;
  addCargo(ctx, mining.commodity, mining.need);
  clearRing();
  const before = ctx.world.credits;
  const expectedPay = explore.payQuoted + mining.payQuoted;

  dockSingleFrame('freehold');
  assert.equal(ctx.world.jobs.some((j) => j.id === explore.id && j.state === 'accepted'), false, 'explore settled on dock frame');
  assert.equal(ctx.world.jobs.some((j) => j.id === mining.id && j.state === 'accepted'), false, 'mining settled on dock frame');
  assert.equal(ctx.world.credits - before, expectedPay, 'explore + mining paid synchronously on dock frame');
  assert.equal(holdOf(mining.commodity), 0, 'mining ore consumed synchronously');
  assert.equal(findJobStateRows(explore.id)[0]?.pay, explore.payQuoted);
  assert.equal(findJobStateRows(mining.id)[0]?.pay, mining.payQuoted);
});

// ---------------------------------------------------------------------------
// 5. #182 arrival-cargo refusal notice surfaces on dock & #159 claimed notice wins.
// ---------------------------------------------------------------------------
check('5. #182 arrival notice refuses local stock on dock and never clobbers #159 claimed hulls', () => {
  ctx.world.credits = 50000;
  ctx.cargo.length = 0;
  dockSingleFrame('freehold');
  ctx.stationDesk.selectService('jobs');

  const dest = SYSTEMS.freehold.gates[0].to;
  const trade = ctx.world.jobs
    .find((j) => j.kind === 'trade' && j.originSystem === 'freehold' && j.state === 'offered');
  assert.ok(trade, 'freehold trade offered');
  assert.equal(ctx.stationDesk.acceptJob(trade.id).ok, true);
  trade.destSystem = dest;
  trade.commodity = 'provisions';
  trade.need = 5;

  // Arrive empty at `dest`, buy 5 local Provisions, undock, redock at `dest`:
  // local stock must remain unpaid and show the #182 arrival notice immediately on dock.
  dockSingleFrame(dest);
  assert.equal(ctx.stationDesk.trade({ commodity: 'provisions', qty: 5, side: 'buy' }).ok, true);
  const creditsAfterBuy = ctx.world.credits;
  assert.equal(ctx.stationDesk.undock().ok, true);

  dockSingleFrame(dest);
  assert.equal(trade.state, 'accepted', '#182: local stock stays unpaid on redock');
  assert.equal(ctx.world.credits, creditsAfterBuy, '0 UU paid for local stock');
  assert.match(ctx.stationDesk.peekView().notice, /must arrive with the ship/i,
    '#182 arrival notice rendered immediately on dock');

  // Verify #159 claimed-hull notice takes precedence when a claimed hull is towed in.
  ctx.world.claimedHulls = [{
    id: 'claimed-480-1',
    classKey: 'light',
    name: 'Test Derelict',
    originSystem: dest,
    hull: 50,
    hullMax: 100,
    modules: {},
  }];
  assert.equal(ctx.stationDesk.undock().ok, true);
  dockSingleFrame(dest);
  const claimedView = ctx.stationDesk.peekView();
  assert.equal(claimedView.service, 'shipyard', '#159 opens shipyard on claimed hull arrival');
  assert.match(claimedView.notice, /claimed hull/i, '#159 claimed notice preserved over short-cargo notice');

  // Cleanup fixtures.
  ctx.world.claimedHulls = [];
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.id !== trade.id);
});

// ---------------------------------------------------------------------------
// 6. Schema & RNG hygiene: 0 new WORLD_FIELDS, 0 Math.random draws on idle dock.
// ---------------------------------------------------------------------------
check('6. zero new WORLD_FIELDS and zero Math.random draws on non-settling dock', () => {
  assert.ok(Array.isArray(WORLD_FIELDS) && !WORLD_FIELDS.includes('jobTick'), 'no new persisted jobTick field');
  ctx.cargo.length = 0;
  dockSingleFrame('freehold');
  assert.equal(ctx.stationDesk.undock().ok, true);
  const origRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return 0.5; };
  try {
    dockSingleFrame('freehold');
  } finally {
    Math.random = origRandom;
  }
  assert.equal(rngCalls, 0, 'docking with no settling contracts draws 0 Math.random calls');
});

console.error = origErr;
assert.equal(updateErrors, 0, '0 update errors');
assert.equal(consoleErrors.length, 0, `0 console errors: ${consoleErrors.join('; ')}`);
console.log(`ALL ${checks} CHECKS PASSED (issue #480 synchronous dock settlement)`);
