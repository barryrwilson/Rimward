/**
 * Issue #370 — Salvager recovery-card supply drought.
 *
 * In the #333 2-hour salvager playtest, 63 Jobs-board snapshots across 120
 * unpaused minutes in Freehold and Veridian offered 0 recovery cards: live
 * NPC-vs-NPC combat resolves via resolve break (jettison/flee, #146) or
 * disables at 15% hull without sustained overkill, and abstract casualties
 * only fired inside the 1/6 pirateBlockade dynamic event.
 *
 * The fix: world.js replenishRecoveryForSystem stages a deterministic
 * lane-wreck aftermath entry along the station-to-gate corridor when an
 * inhabited pirate-lane system (cast.traders > 0 && cast.pirates > 0) has no
 * unclaimed unexpired wreck/derelict and its per-system replenish timer is due
 * (firstDelay 45s, interval 90s band-scaled), requested on demand by
 * station.js syncRecoveryJob. Deterministic hash draws consume 0 Math.random()
 * calls, preserving the boot harness's seeded RNG stream and every #74/#375
 * recovery policy invariant.
 *
 *  A. Fresh t=0 board (< firstDelay): no fabricated wreck, preserves the #74
 *     no-aftermath onboarding guide.
 *  B. Once world.time >= firstDelay, opening the Jobs board at Freehold
 *     Landing and Veridian Spire replenishes an in-system lane wreck and posts
 *     a recovery offer on both starter boards, consuming 0 Math.random() draws.
 *  C. Full salvager loop on a replenished recovery card: accept -> stamps
 *     hazard-derived payQuoted (#375: 375 UU in Freehold) and deadline ->
 *     spawns live recovery marker pod at the wreck position -> undock ->
 *     scoop pod (+2 refinedMetals) -> redock at issuing station -> settles
 *     once for 375 UU.
 *  D. Renewable multi-cycle supply: after completing or expiring a recovery
 *     contract, advancing past the replenish interval posts a fresh recovery
 *     card on the board (no 2-hour starvation).
 *  E. Bounds & exclusions: never generates an unvisited bank, never stages in
 *     a system without pirate+trader traffic (e.g. veil, cast.pirates = 0),
 *     never double-stages while an unclaimed wreck or offered recovery card is
 *     already live, and keeps aftermath + job records JSON-plain.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-370-recovery-supply-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS } from '../src/game/state.js';
import { RECOVERY_REPLENISH, requestRecoveryReplenish } from '../src/game/world.js';
import { recoveryWreck, recoveryPod, recoveryObjective, tickRecovery } from '../src/game/recovery.js';
import { snapshot } from '../src/game/save.js';

seedBootRandom();
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];
const pods = systems.find(([n]) => n === 'pods')[1];
const save = systems.find(([n]) => n === 'save')[1];

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };
const nodes = () => [...dom.walkDom(document.body)];

function step(seconds = 1) {
  const frames = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < frames; i++) {
    ctx.world.time += 1 / 60;
    ctx.elapsed += 1 / 60;
    world.update(1 / 60);
    station.update(1 / 60);
    save.update(1 / 60);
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
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, 'docked at ' + id);
}

const openJobs = () => ctx.stationDesk.selectService('jobs');
const recoveryOffersAt = (sysId) => ctx.world.jobs.filter((j) => j && j.kind === 'recovery'
  && j.originSystem === sysId && j.state === 'offered');
const wrecksAt = (sysId) => (ctx.world.aftermath || []).filter((a) => a && a.kind === 'wreck'
  && a.system === sysId && a.expiresAt > ctx.world.time);

for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.epics = {};

// A. Fresh t=0 board (< firstDelay): preserves #74 fresh no-aftermath guide.
check('A. fresh t<firstDelay board stages no wreck and shows no-aftermath guide', () => {
  dock('freehold');
  openJobs();
  assert.ok(ctx.world.time < RECOVERY_REPLENISH.firstDelay, 'before firstDelay');
  assert.equal(recoveryOffersAt('freehold').length, 0, 'no recovery card at t=0');
  const rows = ctx.stationDesk.peekView().rows;
  assert.ok(rows.some((r) => /SALVAGE.*No confirmed local recovery/.test(r.text)), 'no-aftermath guide shown');
});

// B. Past firstDelay: both starter systems (Freehold & Veridian) replenish
// lane wrecks and post recovery cards with 0 Math.random() draws.
let firstFreeholdJob = null;
check('B1. Freehold board past firstDelay replenishes one lane wreck and posts recovery card with 0 Math.random draws', () => {
  ctx.world.time += RECOVERY_REPLENISH.firstDelay + 1;
  let randCalls = 0;
  const origRandom = Math.random;
  Math.random = () => { randCalls++; return origRandom(); };
  let replenished = null;
  try {
    replenished = requestRecoveryReplenish(ctx, 'freehold');
  } finally {
    Math.random = origRandom;
  }
  assert.ok(replenished, 'requestRecoveryReplenish stages a wreck entry');
  assert.equal(randCalls, 0, 'replenishment consumes 0 Math.random draws');
  openJobs();
  world.update(1 / 60);
  const offers = recoveryOffersAt('freehold');
  assert.equal(offers.length, 1, 'one recovery offer posted at Freehold Landing');
  firstFreeholdJob = offers[0];
  const wreck = recoveryWreck(ctx, firstFreeholdJob);
  assert.ok(wreck, 'recovery offer is backed by a live in-system aftermath wreck');
  assert.equal(wreck.system, 'freehold');
  // Verify corridor placement: between station and gate within system bounds.
  const sp = SYSTEMS.freehold.station.position;
  const gp = SYSTEMS.freehold.gates[0].position;
  const distStation = Math.hypot(wreck.position.x - sp[0], wreck.position.y - sp[1], wreck.position.z - sp[2]);
  const distGate = Math.hypot(wreck.position.x - gp[0], wreck.position.y - gp[1], wreck.position.z - gp[2]);
  assert.ok(distStation > 300 && distGate > 300, 'wreck sits along the station-to-gate corridor');
  // Calling openJobs again while the card is offered does not double-stage.
  openJobs();
  assert.equal(wrecksAt('freehold').length, 1, 'no duplicate wreck while one is unclaimed');
  assert.equal(recoveryOffersAt('freehold').length, 1, 'still one offered card');
});

check('B2. Veridian board also replenishes a lane wreck and posts a recovery card', () => {
  dock('veridian');
  openJobs(); // first dry visit arms Veridian's replenish timer
  ctx.world.time += RECOVERY_REPLENISH.firstDelay + 1;
  openJobs();
  const offers = recoveryOffersAt('veridian');
  assert.equal(offers.length, 1, 'one recovery offer posted at Veridian Spire');
  const wreck = recoveryWreck(ctx, offers[0]);
  assert.ok(wreck, 'Veridian recovery offer is backed by a live Veridian wreck');
  assert.equal(wreck.system, 'veridian');
  const obsOffers = window.rimward.observe().jobs.offers.filter((o) => o.kind === 'recovery');
  assert.equal(obsOffers.length, 1, 'agent observe().jobs.offers publishes the recovery offer');
  assert.equal(obsOffers[0].id, offers[0].id);
});

// C. Full salvager loop on the replenished Freehold recovery card:
// accept -> undock -> follow objective -> scoop pod -> return & settle.
check('C. full salvager loop on replenished Freehold card: accept -> scoop pod -> dock settlement', () => {
  dock('freehold');
  openJobs();
  const job = recoveryOffersAt('freehold')[0];
  assert.ok(job, 'Freehold recovery offer is ready');
  const quote = ctx.stationDesk.peekJobReward(job);
  assert.equal(quote, 375, 'Freehold hazard-derived recovery quote is 375 UU (#375)');
  const res = ctx.stationDesk.acceptJob(job.id);
  assert.equal(res.ok, true, 'acceptJob succeeds');
  assert.equal(job.state, 'accepted');
  assert.equal(job.payQuoted, 375);
  const pod = recoveryPod(ctx, job);
  assert.ok(pod, 'accepting spawns the live recovery marker pod at the replenished wreck');

  ctx.stationDesk.undock();
  assert.equal(ctx.flags.docked, false);
  const obj = recoveryObjective(ctx, job);
  assert.equal(obj.status, 'available');
  assert.ok(obj.range > 300 && Array.isArray(obj.bearing), 'flight marker objective has range and bearing');

  // Fly to the pod and scoop it through the real pods system.
  ctx.ship.object.position.copy(pod.mesh.position);
  ctx.Events = [];
  pods.update(0.01);
  ctx.lastEvents = ctx.events;
  ctx.events = [];
  station.update(0.01);
  assert.equal(job.collected, true, 'scooping the marker pod marks the contract collected');
  assert.ok(ctx.cargo.some((c) => c.commodity === 'refinedMetals' && c.units === 2), '2 refinedMetals in hold');

  // Return to Freehold Landing for settlement.
  const creditsBefore = ctx.world.credits;
  dock('freehold');
  step(1.5);
  assert.equal(job.state, 'done', 'contract settles done on dock');
  assert.equal(ctx.world.credits, creditsBefore + 375, 'settlement credits 375 UU');
});

// D. Renewable multi-cycle supply: after completing a contract, advancing past
// the replenish interval posts a fresh recovery card on the board.
check('D. renewable supply: advancing past the replenish interval posts a fresh recovery card', () => {
  openJobs();
  assert.equal(recoveryOffersAt('freehold').length, 0, 'immediately after completion, before interval, no new card yet');
  // Advance past the max jittered interval (90 * 1.25 = 112.5s).
  ctx.world.time += RECOVERY_REPLENISH.interval * 1.3;
  openJobs();
  const nextOffers = recoveryOffersAt('freehold');
  assert.equal(nextOffers.length, 1, 'fresh recovery card posts after replenish interval');
  assert.notEqual(nextOffers[0].id, firstFreeholdJob.id, 'new recovery card has a distinct id');
  assert.ok(recoveryWreck(ctx, nextOffers[0]), 'new recovery card has a fresh live wreck');
});

// E. Bounds & exclusions: unvisited banks and 0-pirate systems never stage,
// and snapshot remains JSON-plain.
check('E. exclusions and JSON-plain persistence', () => {
  assert.equal(ctx.world.recordBanks?.redmarch, undefined, 'redmarch is unvisited');
  assert.equal(requestRecoveryReplenish(ctx, 'redmarch'), null, 'unvisited system refuses replenish');
  assert.ok(!ctx.world.aftermath.some((a) => a.system === 'redmarch'), 'unvisited system has no staged wrecks');

  // Veil has cast.pirates === 0: docking and opening Jobs past interval stages nothing.
  dock('veil');
  ctx.world.time += RECOVERY_REPLENISH.interval * 5;
  openJobs();
  assert.equal(recoveryOffersAt('veil').length, 0, '0-pirate system (veil) stages no pirate-lane wreck');

  const snap = snapshot(ctx);
  const roundTrip = JSON.parse(JSON.stringify(snap));
  assert.deepEqual(roundTrip.world.aftermath, snap.world.aftermath, 'aftermath is JSON-plain');
  const recJobs = snap.world.jobs.filter((j) => j.kind === 'recovery' && j.state === 'offered');
  const rtRecJobs = roundTrip.world.jobs.filter((j) => j.kind === 'recovery' && j.state === 'offered');
  assert.deepEqual(rtRecJobs, recJobs, 'offered recovery jobs are JSON-plain');
});

console.log('PASS issue #370 recovery supply (' + checks + ' checks)');
