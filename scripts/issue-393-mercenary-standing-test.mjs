/**
 * Issue #393 — Mercenary patrol-lane re-offering and pirate bounty standing
 * progression balance.
 *
 * Measured in the 2-hour Mercenary playtest (#336):
 * 1. `patrol-lane` completed once at t = 678.6 s (+300 UU, +5 Freehold Compact
 *    standing) and stayed permanently hidden in `state === 'done'` across the
 *    remaining 40 board snapshots (108.7 unpaused minutes).
 * 2. All 7 paid `bounty-pirate-*` contracts (3,150 UU total) granted 0 faction
 *    standing, leaving the Mercenary stuck at 5/10 Stranger with Freehold
 *    Compact and 0/10 Stranger with Veridian Combine after 2 hours.
 *
 * This test verifies against real booted systems and the real station desk:
 * - Completing `patrol-lane` (+300 UU, +5 Freehold standing) sets `state: 'done'`,
 *   and the next dock visit (or direct `acceptJob('patrol-lane')`) re-offers
 *   `patrol-lane` with `state: 'offered'` and `progress: 0` so it can be
 *   repeated across a multi-hour career to reach Known (>= 10) and beyond.
 * - Settling a `bounty-pirate-*` contract (by witnessed kill or #291 capture)
 *   awards `+2` standing (`MINING_REP`) with the issuing dock's faction
 *   (`SYSTEMS[job.system].faction`, e.g. Freehold Compact at `freehold`,
 *   Veridian Combine at `veridian`) and includes the standing credit in the
 *   completion commLine receipt.
 * - Save/restore preserves JSON-plain job and reputation state across cycles.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-393-mercenary-standing-test.mjs
 */
import assert from 'node:assert/strict';
import { PATROL_REWARD, PATROL_REP, PATROL_NEED } from '../src/game/patrol.js';
import { snapshot as saveSnapshot, restore } from '../src/game/save.js';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };

const nodes = () => [...dom.walkDom(document.body)];
const byClass = (cls) => nodes().filter((n) => String(n.className).split(' ').includes(cls));
const openBoard = () => ctx.stationDesk.selectService('jobs');
const patrolJob = () => ctx.world.jobs.find((j) => j && j.id === 'patrol-lane');
const pirateBounties = () => ctx.world.jobs.filter(
  (j) => j && j.kind === 'bounty' && typeof j.id === 'string' && j.id.startsWith('bounty-pirate-'),
);

const commLines = [];
function step(seconds = 1) {
  const dt = 1 / 60;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    for (const [, s] of systems) {
      try { s?.update?.(dt, ctx); } catch { /* frame error guard */ }
    }
    for (const ev of ctx.events) {
      if (ev && ev.type === 'commLine' && typeof ev.text === 'string') commLines.push(ev.text);
    }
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

for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 50000;



// ---------------------------------------------------------------------------
// A. Patrol contract completes, then re-offers on the next dock visit and can
//    be completed a second time to reach Known (+10) Freehold standing.
// ---------------------------------------------------------------------------
check('A1 patrol-lane completes once (+300 UU, +5 Freehold standing) and marks done in flight', () => {
  dock('freehold');
  openBoard();
  const job = patrolJob();
  assert.ok(job, 'patrol-lane exists');
  assert.equal(job.state, 'offered', 'patrol-lane starts offered');
  const repBefore = ctx.world.reputation.freehold ?? 0;
  const creditsBefore = ctx.world.credits;

  const acc = ctx.stationDesk.acceptJob({ id: 'patrol-lane' });
  assert.equal(acc.ok, true, 'patrol-lane accepted');
  assert.equal(job.state, 'accepted');
  assert.equal(job.progress, 0);

  ctx.stationDesk.undock();
  assert.equal(ctx.flags.docked, false, 'undocked for patrol');

  for (let k = 0; k < PATROL_NEED; k++) {
    ctx.lastEvents = [{
      type: 'npcDestroyed',
      causer: 'player',
      ship: { role: 'pirate', record: { role: 'pirate' } },
    }];
    station.update(1 / 60);
    ctx.lastEvents = [];
  }

  assert.equal(job.state, 'done', 'patrol-lane transitions to done on completion');
  assert.equal(ctx.world.reputation.freehold, repBefore + PATROL_REP, 'Freehold standing +5');
  assert.equal(ctx.world.credits, creditsBefore + PATROL_REWARD, 'credits +300 UU');
});

check('A2 docking for the next visit re-offers patrol-lane on the board and in observe().jobs.offers', () => {
  dock('freehold');
  openBoard();
  const job = patrolJob();
  assert.equal(job.state, 'offered', 'patrol-lane re-offered on next dock visit');
  assert.equal(job.progress, 0, 'patrol-lane progress reset to 0');

  const offers = window.rimward.observe().jobs.offers;
  const observed = offers.find((j) => j.id === 'patrol-lane');
  assert.ok(observed, 'patrol-lane appears in observe().jobs.offers');
  assert.equal(observed.state, 'offered');

  const cardTitles = byClass('job-title').map((n) => String(n.textContent));
  assert.ok(cardTitles.some((t) => t.includes('Patrol the lane')), 'DOM board renders Patrol the lane card');
});

check('A3 a second patrol-lane cycle can be accepted and completed, reaching Known (>= 10) Freehold standing', () => {
  const repBefore = ctx.world.reputation.freehold;
  const creditsBefore = ctx.world.credits;
  const acc = window.rimward.act({ v: 2, name: 'acceptJob', args: { id: 'patrol-lane' } });
  assert.equal(acc.ok, true, 'Agent API accepts re-offered patrol-lane');
  const job = patrolJob();
  assert.equal(job.state, 'accepted');
  assert.equal(job.progress, 0);

  ctx.stationDesk.undock();
  for (let k = 0; k < PATROL_NEED; k++) {
    ctx.lastEvents = [{
      type: 'npcSurrendered',
      causer: 'player',
      ship: { role: 'pirate', record: { role: 'pirate' } },
    }];
    station.update(1 / 60);
    ctx.lastEvents = [];
  }

  assert.equal(job.state, 'done', 'second patrol-lane cycle completes');
  assert.equal(ctx.world.reputation.freehold, repBefore + PATROL_REP, 'second patrol adds another +5 Freehold standing');
  assert.ok(ctx.world.reputation.freehold >= 10, 'Freehold standing reaches Known (>= 10)');
  assert.ok(ctx.world.credits > creditsBefore, 'second patrol pays out');
});

check('A4 acceptJobDesk also permits direct re-accept when patrol-lane is done while already docked', () => {
  dock('veridian');
  openBoard();
  const job = patrolJob();
  // Simulate completing patrol-lane while docked (or a save loaded at a berth with state: 'done')
  job.state = 'done';
  job.progress = PATROL_NEED;
  const res = ctx.stationDesk.acceptJob('patrol-lane');
  assert.equal(res.ok, true, 'acceptJobDesk re-accepts a done patrol-lane');
  assert.equal(job.state, 'accepted', 'patrol-lane is accepted');
  assert.equal(job.progress, 0, 'patrol-lane progress is reset to 0 on re-accept');
  // Duplicate accept while already accepted is refused
  const dup = ctx.stationDesk.acceptJob('patrol-lane');
  assert.equal(dup.ok, false, 'duplicate accept while accepted is refused');
  assert.equal(job.state, 'accepted');
  // Reset back to offered for subsequent checks
  job.state = 'offered';
  job.progress = 0;
});

// ---------------------------------------------------------------------------
// B. Settling a pirate bounty awards standing with the issuing dock's faction.
// ---------------------------------------------------------------------------
check('B1 settling a Freehold pirate bounty awards +2 Freehold Compact standing', () => {
  dock('freehold');
  openBoard();
  let row = pirateBounties().find((j) => j.state === 'offered' && j.system === 'freehold');
  if (!row) {
    const rec = {
      id: 'rec-393-fh', name: 'Gallows Wren 393', classKey: 'cutter',
      faction: 'independent', role: 'pirate', system: 'freehold',
      state: 'enroute', bounty: 375,
      route: [[1000, 0, 0], [500, 0, 0]], leg: 0, legT: 0.5, dir: 1,
    };
    (ctx.world.recordBanks?.freehold ?? ctx.world.records).push(rec);
    openBoard();
    row = pirateBounties().find((j) => j.state === 'offered' && j.target === 'Gallows Wren 393');
  }
  assert.ok(row, 'an offered Freehold pirate bounty exists');
  const acceptRes = ctx.stationDesk.acceptJob({ id: row.id });
  assert.equal(acceptRes.ok, true, 'Freehold pirate bounty accepted');

  const repBefore = ctx.world.reputation.freehold ?? 0;
  const creditsBefore = ctx.world.credits;
  commLines.length = 0;

  ctx.world.incidents.push({
    kind: 'destroyed',
    name: row.target,
    causer: 'player',
  });
  step(0.6);

  assert.equal(row.state, 'done', 'Freehold pirate bounty settled done');
  assert.ok(ctx.world.credits > creditsBefore, 'bounty UU paid');
  assert.equal(ctx.world.reputation.freehold, repBefore + 2, 'Freehold standing increased by +2 (MINING_REP)');
  assert.ok(
    commLines.some((line) => line.includes(`Bounty confirmed: ${row.target}`) && line.includes('Freehold Compact standing +2.')),
    'commLine receipt names the +2 Freehold Compact standing reward — got: ' + commLines.join(' | '),
  );
});

check('B2 settling a Veridian pirate bounty (including off-dock in another system) awards +2 Veridian Combine standing', () => {
  dock('veridian');
  openBoard();
  const veridianBank = ctx.world.recordBanks?.veridian ?? ctx.world.records;
  const rec = {
    id: 'rec-393-vr', name: 'Sable Ilex 393', classKey: 'cutter',
    faction: 'independent', role: 'pirate', system: 'veridian',
    state: 'enroute', bounty: 525,
    route: [[900, 0, 0], [450, 0, 0]], leg: 0, legT: 0.5, dir: 1,
  };
  veridianBank.unshift(rec);
  // Ensure room under PIRATE_BOUNTY_CAP for the fixture card
  for (let i = ctx.world.jobs.length - 1; i >= 0; i--) {
    const j = ctx.world.jobs[i];
    if (j && j.kind === 'bounty' && j.id.startsWith('bounty-pirate-') && j.system === 'veridian' && j.state === 'offered') {
      ctx.world.jobs.splice(i, 1);
    }
  }
  openBoard();
  const row = pirateBounties().find((j) => j.state === 'offered' && j.target === 'Sable Ilex 393');
  assert.ok(row, 'Veridian pirate bounty posted');
  assert.equal(row.system, 'veridian', 'bounty home system is veridian');

  const acceptRes = ctx.stationDesk.acceptJob({ id: row.id });
  assert.equal(acceptRes.ok, true, 'Veridian pirate bounty accepted');

  // Settle while in Freehold space (as after a cross-gate pursuit or capture)
  dock('freehold');
  ctx.stationDesk.undock();
  const veridianRepBefore = ctx.world.reputation.veridian ?? 0;
  const freeholdRepBefore = ctx.world.reputation.freehold ?? 0;
  commLines.length = 0;

  ctx.world.incidents.push({
    kind: 'surrendered',
    outcome: 'captured',
    name: row.target,
    causer: 'player',
  });
  step(0.6);

  assert.equal(row.state, 'done', 'Veridian pirate bounty settled on capture');
  assert.equal(ctx.world.reputation.veridian, veridianRepBefore + 2, 'Veridian Combine standing increased by +2 even when settled in another system');
  assert.equal(ctx.world.reputation.freehold, freeholdRepBefore, 'Freehold standing untouched by Veridian-issued bounty');
  assert.ok(
    commLines.some((line) => line.includes(`Bounty confirmed: ${row.target}`) && line.includes('Veridian Combine standing +2.')),
    'commLine receipt names Veridian Combine standing +2 — got: ' + commLines.join(' | '),
  );
});

// ---------------------------------------------------------------------------
// C. Save/restore round-trip preserves JSON-plain state.
// ---------------------------------------------------------------------------
check('C1 save round-trip preserves re-offered patrol-lane and bounty standing', () => {
  dock('freehold');
  openBoard();
  const fhRep = ctx.world.reputation.freehold;
  const vrRep = ctx.world.reputation.veridian;
  const snap = JSON.parse(JSON.stringify(saveSnapshot(ctx)));
  restore(ctx, snap);
  assert.equal(ctx.world.reputation.freehold, fhRep, 'Freehold reputation survives save/restore');
  assert.equal(ctx.world.reputation.veridian, vrRep, 'Veridian reputation survives save/restore');
  const job = patrolJob();
  assert.ok(job && job.state === 'offered' && job.progress === 0, 're-offered patrol-lane survives save/restore');
});

console.log(`issue-393 mercenary standing: ${checks} checks passed`);
