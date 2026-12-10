/**
 * Focused Regression Suite for Jobs Board Completed Clearing & Completed History Tab:
 * - Completed (`done`) jobs — including recovery and pirate bounties — are cleared
 *   from the main Postings tab (never lingering as DONE cards or creating numbering gaps)
 *   while preserving their underlying dedup rows in `ctx.world.jobs`.
 * - A separate `Completed (N)` tab displays completed contract history newest-first
 *   across all contract families (recovery, pirate bounty, mining, passenger, patrol,
 *   etc.) with title, category/route metadata, summary, payout, and total paid.
 * - Switching tabs resets scrollTop to 0; digit keys do not accept hidden postings
 *   while viewing the Completed tab; re-entering Jobs Board resets to Postings.
 * - Legacy saves with `done` rows in `ctx.world.jobs` and no `jobHistory` hide them
 *   from Postings and display them in Completed without duplicating new settlements
 *   or silenced hunt-overlap pirate bounties.
 * - `ctx.world.jobHistory` persists cleanly through snapshot/restore, clears on legacy
 *   blob restore, and strips/bounds malformed or over-cap entries on sanitize.
 * - Expired recovery failures (`state === 'failed'`) remain local to issuing board
 *   and do not enter Completed history.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/jobs-board-completed-tab-test.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { installDomStubs, bootGameSystems, seedBootRandom, makeTick } from './lib/boot-harness.mjs';
import { WORLD_FIELDS, JOB_HISTORY_MAX, snapshot as saveSnapshot, restore as restoreSave } from '../src/game/save.js';
import { tickRecovery } from '../src/game/recovery.js';

let passed = 0;
let failed = 0;

function check(label, fn) {
  try {
    fn();
    console.log(`ok ${label}`);
    passed++;
  } catch (err) {
    console.error(`FAIL ${label}:`, err?.message || err);
    failed++;
  }
}

check('station.js and save.js remain text-safe (zero innerHTML / insertAdjacentHTML)', () => {
  for (const rel of ['../src/systems/station.js', '../src/game/save.js']) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.equal(/\.innerHTML\b/.test(src), false, `${rel} must not use innerHTML`);
    assert.equal(/insertAdjacentHTML/.test(src), false, `${rel} must not use insertAdjacentHTML`);
  }
});

check('WORLD_FIELDS includes jobHistory for save persistence', () => {
  assert.equal(WORLD_FIELDS.includes('jobHistory'), true, 'WORLD_FIELDS includes jobHistory');
});

seedBootRandom(20260472);
const dom = installDomStubs();
globalThis.window.location.search = '?agent=1';

const { ctx, systems } = await bootGameSystems({ dom });
const stationSys = systems.find(([name]) => name === 'station')?.[1];
const saveSys = systems.find(([name]) => name === 'save')?.[1];
assert.ok(stationSys && saveSys, 'station and save systems initialized');

const counters = { frame: 0 };
const tick = makeTick(ctx, systems, counters, 1 / 60, (err) => {
  throw err;
});

const rw = globalThis.window.rimward;
rw.act({ v: 2, name: 'startGame', args: {} });
tick(2);
const origObs = rw.observe();
if (origObs.session.phase === 'origin') {
  rw.act({ v: 2, name: 'chooseOrigin', args: { id: origObs.session.origins[0].id } });
  tick(2);
}

const findAllByClass = (cls, root = document.body) => [...dom.walkDom(root)]
  .filter((n) => typeof n.className === 'string' && n.className.split(/\s+/).includes(cls));

const findByClass = (cls, root = document.body) => findAllByClass(cls, root)[0] || null;

const textOf = (node) => [...dom.walkDom(node)].map((n) => n.textContent || '').join(' ');

function dockAt(sysId = 'freehold') {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  if (ctx.world.currentSystem !== sysId) {
    ctx.world.currentSystem = sysId;
    ctx.emit('systemLoaded', { to: sysId });
    tick(2);
  }
  const stp = ctx.systems[sysId].station.position;
  for (const s of ctx.ships) {
    if (s?.object) s.object.position.set(stp[0] + 9000, stp[1] + 9000, stp[2] + 9000);
  }
  ctx.flags.combat = false;
  ctx.ship.object.position.set(stp[0] + 36, stp[1], stp[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  tick(2);
  ctx.input.dockPressed = true;
  tick(3);
  ctx.input.dockPressed = false;
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

function openJobs() {
  ctx.stationDesk.selectService('jobs');
}

function jobsTabButton(tabId) {
  return findAllByClass('jobs-tab').find((b) => b.getAttribute?.('data-jobs-tab') === tabId) || null;
}

function advanceHalfSec() {
  for (let i = 0; i < 35; i++) {
    ctx.world.time += 1 / 60;
    ctx.elapsed += 1 / 60;
    stationSys.update(1 / 60);
    saveSys.update(1 / 60);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

dockAt('freehold');
openJobs();

check('Jobs Board renders Postings and Completed tabs with empty history initially', () => {
  const boardTab = jobsTabButton('board');
  const historyTab = jobsTabButton('history');
  assert.ok(boardTab, 'Postings tab rendered');
  assert.ok(historyTab, 'Completed tab rendered');
  assert.equal(boardTab.getAttribute('aria-selected'), 'true');
  assert.equal(historyTab.getAttribute('aria-selected'), 'false');
  assert.match(historyTab.textContent, /^Completed \(0\)$/);

  // Switch to Completed tab and verify empty state + no Accept buttons.
  historyTab.click();
  assert.equal(jobsTabButton('history').getAttribute('aria-selected'), 'true');
  assert.equal(jobsTabButton('board').getAttribute('aria-selected'), 'false');
  assert.ok(findByClass('jobs-history-empty'), 'empty-state message shown');
  assert.equal(findAllByClass('job-card').length, 0, 'no job cards in empty history');

  // Pressing Digit1 on Completed tab must NOT accept any hidden posting.
  const acceptedBefore = ctx.world.jobs.filter((j) => j.state === 'accepted').length;
  dom.dispatchKey('Digit1');
  tick(1);
  assert.equal(ctx.world.jobs.filter((j) => j.state === 'accepted').length, acceptedBefore,
    'Digit1 inert while viewing Completed tab');

  // Switch back to Postings.
  jobsTabButton('board').click();
  assert.equal(jobsTabButton('board').getAttribute('aria-selected'), 'true');
});

check('completing recovery jobs clears them from Postings tab immediately and logs them in Completed tab', () => {
  ctx.world.aftermath = [];
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery');

  // Create and complete two recovery jobs (mirroring the reported bug screenshot).
  const completedIds = [];
  for (const wid of ['wreck-qa-1', 'wreck-qa-2']) {
    ctx.world.aftermath.push({
      id: wid,
      kind: 'wreck',
      system: 'freehold',
      createdAt: ctx.world.time,
      expiresAt: ctx.world.time + 600,
      position: { x: 700, y: 200, z: 0 },
    });
    openJobs();
    const rec = ctx.world.jobs.find((j) => j.wreckId === wid);
    assert.ok(rec, `recovery offer posted for ${wid}`);
    const acc = ctx.stationDesk.acceptJob(rec.id);
    assert.equal(acc.ok, true, `accepted recovery ${wid}`);
    rec.collected = true;
    advanceHalfSec();
    assert.equal(rec.state, 'done', `recovery ${wid} settled as done`);
    completedIds.push(rec.id);
  }

  // Main Postings tab must contain ZERO DONE cards and ZERO completed recovery cards,
  // while keeping persisted rows in ctx.world.jobs so wrecks never repost.
  openJobs();
  const postingCards = findAllByClass('job-card');
  assert.ok(postingCards.length > 0, 'other postings still shown');
  for (const card of postingCards) {
    const states = findAllByClass('job-state', card).map((n) => n.textContent || '');
    assert.equal(states.some((s) => s.trim() === 'DONE'), false,
      `no DONE card remains on main Jobs Board: ${textOf(card)}`);
  }
  assert.equal(postingCards.some((c) => /Recovery: wreck salvage/.test(textOf(c)) && /DONE/.test(textOf(c))), false,
    'completed recovery cards cleared from main Jobs Board');

  // Slot numbering on Postings tab is contiguous 1..N with no skipped numbers.
  const titles = postingCards.map((c) => findByClass('job-title', c)?.textContent || '');
  titles.forEach((t, idx) => {
    assert.ok(t.startsWith(`${idx + 1}. `), `card ${idx} numbered contiguously (${t})`);
  });

  // Underlying rows stay in ctx.world.jobs as state==='done' (hide != splice).
  for (const id of completedIds) {
    assert.equal(ctx.world.jobs.find((j) => j.id === id)?.state, 'done', `${id} preserved as done in world.jobs`);
  }

  // Completed tab lists both completed recoveries newest-first with pay & total.
  const historyTab = jobsTabButton('history');
  assert.match(historyTab.textContent, /^Completed \(2\)$/);
  const panelBeforeSwitch = findByClass('station-panel');
  panelBeforeSwitch.scrollTop = 420;
  historyTab.click();
  assert.equal(findByClass('station-panel').scrollTop || 0, 0, 'switching tabs resets scrollTop to 0');

  const histCards = findAllByClass('job-history-card');
  assert.equal(histCards.length, 2, 'Completed tab shows 2 completed recovery cards');
  assert.equal(histCards[0].getAttribute('data-job-id'), completedIds[1], 'newest completed job shown first');
  assert.equal(histCards[1].getAttribute('data-job-id'), completedIds[0], 'older completed job shown second');
  assert.equal(histCards[0].getAttribute('data-kind'), 'recovery');
  assert.match(textOf(histCards[0]), /RECOVERY/);
  assert.match(textOf(histCards[0]), /Paid: \d+ UU/);
  assert.match(textOf(histCards[0]), /COMPLETED/);
  assert.match(findByClass('jobs-history-summary')?.textContent || '', /Completed contracts: 2 · Total paid: \d+ UU/);
});

check('completing pirate bounty, mining, and passenger jobs clears Postings and records all in Completed tab', () => {
  openJobs();
  // 1. Pirate bounty
  const pirateBounty = ctx.world.jobs.find((j) => j.kind === 'bounty' && j.id.startsWith('bounty-pirate-') && j.state === 'offered');
  if (pirateBounty) {
    assert.equal(ctx.stationDesk.acceptJob(pirateBounty.id).ok, true, 'accepted pirate bounty');
    ctx.world.incidents.push({ kind: 'destroyed', name: pirateBounty.target, causer: 'player', t: ctx.world.time });
    advanceHalfSec();
    assert.equal(pirateBounty.state, 'done', 'pirate bounty settled');
  }

  // 2. Mining contract (slot-replaced on completion)
  openJobs();
  const mineJob = ctx.world.jobs.find((j) => j.kind === 'mining' && j.state === 'offered' && j.originSystem === 'freehold');
  assert.ok(mineJob, 'mining offer present');
  assert.equal(ctx.stationDesk.acceptJob(mineJob.id).ok, true, 'accepted mining offer');
  const mineNeed = mineJob.need || 5;
  ctx.cargo.push({ commodity: mineJob.commodity, units: mineNeed });
  advanceHalfSec();
  assert.equal(ctx.world.jobs.includes(mineJob), false, 'completed mining job spliced & replaced');

  // 3. Passenger contract (cross-system delivery, slot-replaced on completion)
  openJobs();
  const paxJob = ctx.world.jobs.find((j) => j.kind === 'passenger' && j.state === 'offered' && j.originSystem === 'freehold');
  assert.ok(paxJob, 'passenger offer present');
  assert.equal(ctx.stationDesk.acceptJob(paxJob.id).ok, true, 'accepted passenger offer');
  const paxDest = paxJob.destSystem;
  dockAt(paxDest);
  advanceHalfSec();
  assert.equal(ctx.world.jobs.includes(paxJob), false, 'completed passenger job spliced & replaced');

  // Postings tab at destination has ZERO DONE cards (even the completed pirate bounty from Freehold is hidden!).
  openJobs();
  const boardCards = findAllByClass('job-card');
  assert.equal(boardCards.some((c) => findAllByClass('job-state', c).some((s) => s.textContent?.trim() === 'DONE')), false,
    'no DONE card (including pirate bounty) appears on destination Jobs Board');

  // Completed tab shows all completed jobs across systems newest-first.
  jobsTabButton('history').click();
  const histCards = findAllByClass('job-history-card');
  const expectedCount = pirateBounty ? 5 : 4;
  assert.equal(histCards.length, expectedCount, `expected ${expectedCount} completed cards, got ${histCards.length}`);
  assert.equal(histCards[0].getAttribute('data-kind'), 'passenger', 'most recent completion is passenger');
  assert.match(textOf(histCards[0]), /→/, 'cross-system passenger history shows origin → dest route');
  assert.match(textOf(histCards[0]), /DELIVERED/);
  assert.equal(histCards[1].getAttribute('data-kind'), 'mining', 'second most recent completion is mining');
  if (pirateBounty) {
    assert.equal(histCards[2].getAttribute('data-kind'), 'bounty', 'pirate bounty logged in Completed tab');
  }

  // Re-entering Jobs Board from Dock Home resets back to Postings tab.
  dom.dispatchKey('Escape');
  tick(1);
  openJobs();
  assert.equal(jobsTabButton('board').getAttribute('aria-selected'), 'true',
    're-entering Jobs Board resets active tab to Postings');
});

check('agent API peekView/perform can switch to Completed tab and inspect history rows', () => {
  openJobs();
  const viewBoard = ctx.stationDesk.peekView();
  const compAction = viewBoard.actions.find((a) => /^Completed \(\d+\)$/.test(a.label));
  assert.ok(compAction, 'Completed tab exposed as standard action in peekView()');
  const res = ctx.stationDesk.perform({ n: compAction.n, expect: compAction.label });
  assert.equal(res.ok, true, 'perform() switches to Completed tab');
  const viewHist = ctx.stationDesk.peekView();
  assert.ok(viewHist.rows.some((r) => /JOBS BOARD — Completed contracts/.test(r.text)),
    'peekView() reflects Completed tab heading');
  assert.ok(viewHist.rows.some((r) => /Completed contracts: \d+ · Total paid: \d+ UU/.test(r.text)),
    'peekView() reflects Completed summary row');
});

check('jobHistory persists across save/restore and sanitizes malformed or over-cap entries', () => {
  const beforeLen = ctx.world.jobHistory.length;
  assert.ok(beforeLen >= 4, 'history populated before snapshot');
  const snap = JSON.parse(JSON.stringify(saveSnapshot(ctx)));
  assert.ok(Array.isArray(snap.world.jobHistory), 'snapshot includes world.jobHistory');
  assert.equal(snap.world.jobHistory.length, beforeLen);

  // Corrupt/malformed entries + over-cap flood sanitize cleanly.
  const injected = [
    null,
    { id: '__proto__', kind: 'mining', title: 'Bad proto', pay: 10 },
    { id: 'mine-freehold-99', kind: 'invalidKind', title: 'Bad kind', pay: 10 },
    { id: 'mine-freehold-100', kind: 'mining', title: '', pay: 10 },
    ...Array.from({ length: JOB_HISTORY_MAX + 15 }, (_, idx) => ({
      id: `mine-freehold-${idx + 1}`,
      kind: 'mining',
      title: `Mine Ore\u0007 #${idx + 1}`,
      summary: `Delivered\u0000 #${idx + 1}`,
      pay: 250,
      originSystem: 'freehold',
      completedAt: idx + 1,
      outcome: 'delivered',
    })),
  ];
  const corruptSnap = JSON.parse(JSON.stringify(snap));
  corruptSnap.world.jobHistory = injected;
  restoreSave(ctx, corruptSnap);
  assert.equal(ctx.world.jobHistory.length, JOB_HISTORY_MAX, `capped at JOB_HISTORY_MAX (${JOB_HISTORY_MAX})`);
  assert.equal(ctx.world.jobHistory[0].title, 'Mine Ore #16', 'oldest entries dropped; control chars stripped');
  assert.equal(ctx.world.jobHistory[ctx.world.jobHistory.length - 1].title, `Mine Ore #${JOB_HISTORY_MAX + 15}`);

  // Restore clean snapshot and verify exact round-trip.
  restoreSave(ctx, snap);
  assert.equal(ctx.world.jobHistory.length, beforeLen, 'exact history count restored');
});

check('legacy save with done jobs in world.jobs and no jobHistory clears Postings and backfills Completed tab', () => {
  const snap = JSON.parse(JSON.stringify(saveSnapshot(ctx)));
  delete snap.world.jobHistory;
  // Ensure two legacy done recovery rows exist in snap.world.jobs (the exact pre-fix save state).
  const doneRecoveries = snap.world.jobs.filter((j) => j.kind === 'recovery' && j.state === 'done');
  assert.ok(doneRecoveries.length >= 2, 'legacy save fixture has >= 2 done recovery rows');

  restoreSave(ctx, snap);
  assert.deepEqual(ctx.world.jobHistory, [], 'legacy blob restore clears prior timeline jobHistory');

  dockAt('freehold');
  openJobs();
  // Postings tab has ZERO DONE recovery cards.
  assert.equal(findAllByClass('job-card').some((c) => /DONE/.test(textOf(c))), false,
    'legacy done recovery cards hidden from main Postings tab');

  // Completed tab immediately shows the legacy done recovery jobs!
  const historyTab = jobsTabButton('history');
  assert.ok(historyTab && /\([2-9]\d*\)/.test(historyTab.textContent),
    `Completed tab backfills legacy done rows: ${historyTab?.textContent}`);
  historyTab.click();
  const histCards = findAllByClass('job-history-card');
  assert.ok(histCards.some((c) => c.getAttribute('data-job-id') === doneRecoveries[0].id),
    'legacy done recovery #1 shown in Completed tab');
  assert.ok(histCards.some((c) => c.getAttribute('data-job-id') === doneRecoveries[1].id),
    'legacy done recovery #2 shown in Completed tab');
});

check('expired recovery failure stays local to Postings board and does not enter Completed tab', () => {
  ctx.world.jobHistory = [];
  ctx.world.aftermath = [];
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery' && j.state !== 'done');
  dockAt('freehold');
  ctx.world.aftermath.push({
    id: 'wreck-expire-qa',
    kind: 'wreck',
    system: 'freehold',
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: { x: 700, y: 200, z: 0 },
  });
  openJobs();
  const rec = ctx.world.jobs.find((j) => j.wreckId === 'wreck-expire-qa');
  assert.ok(rec);
  assert.equal(ctx.stationDesk.acceptJob(rec.id).ok, true);
  ctx.world.time = rec.deadline + 1;
  tickRecovery(ctx);
  assert.equal(rec.state, 'failed');

  openJobs();
  assert.match(jobsTabButton('history').textContent, /^Completed \(0\)$/,
    'expired failed recovery is NOT counted in Completed history');
  assert.ok(ctx.stationDesk.peekView().rows.some((r) => /wreck or marker expired/i.test(r.text)),
    'expired recovery notice still shows locally on issuing dock');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
