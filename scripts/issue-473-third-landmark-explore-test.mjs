/**
 * Issue #473 — Multi-landmark systems with > 2 landmarks (currently `hush`:
 * `th_lanes_end`, `th_first_garden`, `th_veil`) must offer every unwitnessed
 * landmark as an Explore survey contract instead of permanently skipping
 * `landmarks[2+]`, while preserving `EXPLORE_SLOTS_PER_SYSTEM = 2` concurrent
 * cards, `#327` permanent retirement once all sites are witnessed, accurate
 * `observe().jobs.active[].objective` / HUD Active Contract Tracker / HUD
 * survey marker tracking across save/restore, and zero new `WORLD_FIELDS`.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-473-third-landmark-explore-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems, makeTick } from './lib/boot-harness.mjs';
import { SYSTEMS } from '../src/game/state.js';
import {
  exploreSiteCount,
  isExploreSlotValid,
  resolveExploreSite,
  exploreSiteHops,
  exploreSurveyBasePay,
  hasSurveyMarker,
} from '../src/game/survey-nav.js';
import { resolveActiveContracts } from '../src/game/job-tracker.js';
import { snapshot, restore } from '../src/game/save.js';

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
const notes = () => nodes()
  .filter((n) => String(n.className ?? '').split(' ').includes('screen-note'))
  .map((n) => String(n.textContent ?? ''));
const observe = () => window.rimward.observe();
const act = (name, args = {}) => window.rimward.act({ v: 2, name, args });
const openBoard = () => ctx.stationDesk.selectService('jobs');
const exploreLive = (sys) => ctx.world.jobs.filter((j) => j && j.kind === 'explore'
  && j.originSystem === sys && (j.state === 'offered' || j.state === 'accepted'));
const apiOffers = () => observe().jobs.offers.filter((j) => j.kind === 'explore');
const apiActive = () => observe().jobs.active.filter((j) => j.kind === 'explore');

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

function resetExploreFixtures(visited = []) {
  ctx.world.mystery = { found: [], visited: visited.slice(), charted: [] };
  ctx.world.jobs = (ctx.world.jobs ?? []).filter((j) => !(j && j.kind === 'explore'
    && (j.originSystem === 'hush' || j.originSystem === 'veil')));
}

// Fresh boot: title -> new -> Freehold Greenhand.
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 200000;

// 1. Pure survey-nav.js invariants for 1-, 2-, and 3-landmark systems + veil fallback.
check('1 survey-nav resolves slots 0..2 for hush and veil fallback, rejects out-of-range/proto, uses 0 RNG', () => {
  const prevRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return prevRandom(); };
  try {
    assert.equal(exploreSiteCount(ctx, 'hush'), 3);
    assert.equal(exploreSiteCount(null, 'hush'), 3);
    assert.equal(exploreSiteCount(ctx, 'veil'), 3);
    assert.equal(exploreSiteCount(null, 'veil'), 3);
    assert.equal(exploreSiteCount(ctx, 'hollowreach'), 2);
    assert.equal(exploreSiteCount(ctx, 'freehold'), 1);

    assert.equal(resolveExploreSite(ctx, 'hush', 0)?.landmark?.id, 'th_lanes_end');
    assert.equal(resolveExploreSite(ctx, 'hush', 1)?.landmark?.id, 'th_first_garden');
    assert.equal(resolveExploreSite(ctx, 'hush', 2)?.landmark?.id, 'th_veil');
    assert.equal(resolveExploreSite(ctx, 'hush', 3), null);

    // veil falls back to hush for all 3 landmarks (1 hop, 788 UU)
    const veil2 = resolveExploreSite(ctx, 'veil', 2);
    assert.equal(veil2?.siteSystem, 'hush');
    assert.equal(veil2?.landmark?.id, 'th_veil');
    assert.equal(resolveExploreSite(ctx, 'veil', 3), null);
    assert.equal(exploreSiteHops(ctx, 'hush', 2), 0);
    assert.equal(exploreSiteHops(ctx, 'veil', 2), 1);
    assert.equal(exploreSurveyBasePay(ctx, 'hush', 2), 630);
    assert.equal(exploreSurveyBasePay(ctx, 'veil', 2), 788);

    // 1-landmark (freehold) preserves legacy slot 1 twin-collapse parity but rejects slot 2+
    assert.equal(isExploreSlotValid(ctx, 'freehold', 0), true);
    assert.equal(isExploreSlotValid(ctx, 'freehold', 1), true);
    assert.equal(isExploreSlotValid(ctx, 'freehold', 2), false);
    assert.equal(resolveExploreSite(ctx, 'freehold', 0)?.landmark?.id, 'fh_shepherd');
    assert.equal(resolveExploreSite(ctx, 'freehold', 1)?.landmark?.id, 'fh_shepherd');
    assert.equal(resolveExploreSite(ctx, 'freehold', 2), null);

    // 2-landmark (hollowreach) rejects slot 2
    assert.equal(isExploreSlotValid(ctx, 'hollowreach', 2), false);
    assert.equal(resolveExploreSite(ctx, 'hollowreach', 2), null);

    // Invalid / negative / non-integer / prototype inputs fail closed
    assert.equal(isExploreSlotValid(ctx, 'hush', -1), false);
    assert.equal(isExploreSlotValid(ctx, 'hush', 1.5), false);
    assert.equal(isExploreSlotValid(ctx, 'hush', '2'), false);
    assert.equal(isExploreSlotValid(ctx, '__proto__', 0), false);
    assert.equal(resolveExploreSite(ctx, '__proto__', 0), null);
    assert.equal(resolveExploreSite(ctx, 'hush', -1), null);
  } finally {
    Math.random = prevRandom;
  }
  assert.equal(rngCalls, 0, 'survey-nav helpers use 0 Math.random draws');
});

// 2. Fresh hush board caps concurrent explore offers at 2, then advances freed seat to th_veil.
check('2 fresh hush board caps at 2 concurrent offers and advances freed seat to th_veil after filing slot 0', () => {
  resetExploreFixtures([]);
  dock('hush');
  openBoard();
  tick(15, 'fresh hush board');
  const live = exploreLive('hush');
  assert.equal(live.length, 2, 'fresh hush posts max 2 concurrent explore cards');
  assert.deepEqual(live.map((j) => j.slot).sort(), [0, 1]);

  // Accept slot 0 (th_lanes_end), witness, and file: freed seat advances immediately to slot 2 (th_veil).
  const slot0 = live.find((j) => j.slot === 0);
  assert.equal(act('acceptJob', { id: slot0.id }).ok, true);
  ctx.world.mystery.visited.push('th_lanes_end');
  const creditsBefore = ctx.world.credits;
  for (let i = 0; i < 40; i++) {
    tick(1, 'file th_lanes_end');
    if (!ctx.world.jobs.some((j) => j.id === slot0.id)) break;
  }
  assert.equal(ctx.world.credits, creditsBefore + 630);
  const after = exploreLive('hush');
  assert.equal(after.length, 2, 'hush keeps 2 concurrent explore cards after slot 0 retires');
  assert.deepEqual(after.map((j) => j.slot).sort(), [1, 2], 'slots 1 (th_first_garden) and 2 (th_veil) fill the 2 seats');
  const veilOffer = after.find((j) => j.slot === 2);
  assert.equal(veilOffer.title, 'Survey The Veil');
  assert.equal(ctx.stationDesk.peekJobReward(veilOffer), 630);
});

// 3. Exact #473 playtest flow: th_lanes_end and th_first_garden already witnessed ->
//    hush offers Survey The Veil (slot 2), tracking survives save/restore, witnessing
//    + filing pays 630 UU and retires both hush and veil cleanly.
check('3 hush offers Survey The Veil after th_lanes_end & th_first_garden are witnessed, tracks across save/restore, and retires cleanly', () => {
  resetExploreFixtures(['th_lanes_end', 'th_first_garden']);
  dock('hush');
  openBoard();
  tick(15, 'hush with first two landmarks witnessed');

  const live = exploreLive('hush');
  assert.equal(live.length, 1, 'hush offers 1 survey for remaining 3rd landmark');
  const veilJob = live[0];
  assert.equal(veilJob.slot, 2);
  assert.equal(veilJob.title, 'Survey The Veil');
  assert.equal(ctx.stationDesk.peekJobReward(veilJob), 630);
  assert.ok(!notes().some((t) => t.includes('every survey site for this dock is already witnessed')),
    'board is NOT exhausted while th_veil remains unwitnessed');

  const offers = apiOffers();
  assert.equal(offers.length, 1);
  assert.equal(offers[0].id, veilJob.id);
  assert.equal(offers[0].title, 'Survey The Veil');
  assert.equal(offers[0].reward, 630);
  assert.ok(!JSON.stringify(offers[0]).includes('th_veil'), 'offered row hides landmark id th_veil');

  // Accept Survey The Veil.
  const acc = act('acceptJob', { id: veilJob.id });
  assert.equal(acc.ok, true, JSON.stringify(acc));
  assert.equal(veilJob.state, 'accepted');
  assert.equal(veilJob.payQuoted, 630);

  // Verify observe().jobs.active[].objective, HUD Active Contract Tracker, and HUD survey marker.
  const thVeilLm = SYSTEMS.hush.landmarks.find((l) => l.id === 'th_veil');
  assert.ok(thVeilLm, 'th_veil landmark exists in SYSTEMS.hush');
  assert.equal(hasSurveyMarker(ctx, thVeilLm), true, 'HUD survey marker activates for th_veil');
  assert.equal(hasSurveyMarker(ctx, SYSTEMS.hush.landmarks[0]), false, 'marker does not activate for th_lanes_end');

  const actRowBefore = apiActive().find((a) => a.id === veilJob.id);
  assert.ok(actRowBefore?.objective, 'active explore row carries objective');
  assert.equal(actRowBefore.objective.id, 'th_veil');
  assert.equal(actRowBefore.objective.name, 'The Veil');
  assert.equal(actRowBefore.objective.system, 'hush');
  assert.equal(actRowBefore.objective.discovered, false);

  const trackedBefore = resolveActiveContracts(ctx).find((t) => t.id === veilJob.id);
  assert.ok(trackedBefore, 'HUD Active Contract Tracker tracks slot-2 explore');
  assert.equal(trackedBefore.payQuoted, 630);
  assert.match(trackedBefore.nextStep, /Survey The Veil in The Hush/, `HUD step: ${trackedBefore.nextStep}`);

  // Save/restore round-trip: slot 2 survives with zero new WORLD_FIELDS and tracking stays locked on th_veil.
  const saved = JSON.parse(JSON.stringify(snapshot(ctx)));
  assert.ok(!Object.hasOwn(saved.world, 'explored'), 'no new WORLD_FIELDS added');
  const savedRow = saved.world.jobs.find((j) => j.id === veilJob.id);
  assert.ok(savedRow && savedRow.slot === 2 && savedRow.state === 'accepted', 'snapshot preserves slot-2 explore job');

  restore(ctx, saved);
  dock('hush');
  const restoredJob = ctx.world.jobs.find((j) => j.id === veilJob.id);
  assert.ok(restoredJob && restoredJob.slot === 2 && restoredJob.state === 'accepted', 'restore preserves slot-2 explore job');
  assert.equal(hasSurveyMarker(ctx, thVeilLm), true, 'HUD survey marker survives save/restore');
  const actRowAfter = apiActive().find((a) => a.id === veilJob.id);
  assert.equal(actRowAfter?.objective?.id, 'th_veil', 'observe().jobs.active[].objective survives save/restore');
  assert.equal(actRowAfter?.objective?.name, 'The Veil');
  assert.equal(actRowAfter?.objective?.system, 'hush');
  const trackedAfter = resolveActiveContracts(ctx).find((t) => t.id === veilJob.id);
  assert.ok(trackedAfter && /Survey The Veil in The Hush/.test(trackedAfter.nextStep),
    'HUD Active Contract Tracker survives save/restore');

  // Witness th_veil: objective transitions to discovered without shifting off th_veil.
  ctx.world.mystery.visited.push('th_veil');
  const actDiscovered = apiActive().find((a) => a.id === veilJob.id);
  assert.equal(actDiscovered?.objective?.id, 'th_veil');
  assert.equal(actDiscovered?.objective?.discovered, true);
  assert.equal(actDiscovered?.objective?.status, 'discovered');
  const trackedDiscovered = resolveActiveContracts(ctx).find((t) => t.id === veilJob.id);
  assert.match(trackedDiscovered?.nextStep ?? '', /Survey witnessed/, `HUD witnessed step: ${trackedDiscovered?.nextStep}`);

  // File at hush dock: pays exact 630 UU once, emits jobState, records jobHistory, retires hush & veil.
  const creditsBefore = ctx.world.credits;
  for (let i = 0; i < 40; i++) {
    tick(1, 'file th_veil at hush');
    if (!ctx.world.jobs.some((j) => j.id === veilJob.id)) break;
  }
  assert.equal(ctx.world.credits, creditsBefore + 630, 'th_veil filed for exact 630 UU');
  const receipt = observe().events.find((e) => e.type === 'jobState' && e.id === veilJob.id && e.outcome === 'delivered');
  assert.ok(receipt && receipt.pay === 630, `jobState receipt confirms 630 UU: ${JSON.stringify(receipt)}`);
  const hist = ctx.world.jobHistory.find((h) => h.id === veilJob.id);
  assert.ok(hist && hist.title === 'Survey The Veil' && hist.pay === 630, `jobHistory records Survey The Veil: ${JSON.stringify(hist)}`);

  assert.equal(exploreLive('hush').length, 0, 'hush explore slots retired after all 3 landmarks witnessed');
  openBoard();
  tick(2, 'hush exhausted board');
  assert.equal(exploreLive('hush').length, 0);
  assert.equal(apiOffers().length, 0);
  assert.ok(notes().some((t) => t.includes('every survey site for this dock is already witnessed')),
    'hush Jobs board shows #327 exhaustion notice once all 3 landmarks are witnessed');

  // Cross-dock check: veil (whose fallback is hush) is also cleanly exhausted.
  dock('veil');
  openBoard();
  tick(10, 'veil exhausted board');
  assert.equal(exploreLive('veil').length, 0, 'veil fallback retired once all 3 hush landmarks are witnessed');
  assert.ok(notes().some((t) => t.includes('every survey site for this dock is already witnessed')),
    'veil Jobs board shows #327 exhaustion notice');
});

// 4. veil cross-system fallback can also offer th_veil (slot 2, 788 UU, 480 s) when earlier two are witnessed.
check('4 veil fallback offers Survey The Veil (slot 2, 788 UU, 480 s) and retires hush on filing', () => {
  resetExploreFixtures(['th_lanes_end', 'th_first_garden']);
  dock('veil');
  openBoard();
  tick(15, 'veil slot 2 board');
  const live = exploreLive('veil');
  assert.equal(live.length, 1);
  const job = live[0];
  assert.equal(job.slot, 2);
  assert.equal(job.title, 'Survey The Veil');
  assert.equal(ctx.stationDesk.peekJobReward(job), 788);
  assert.ok(Math.abs((job.deadline - ctx.world.time) - 480) <= 5, '1-hop veil -> hush fallback deadline is 480 s');

  assert.equal(act('acceptJob', { id: job.id }).ok, true);
  assert.equal(job.payQuoted, 788);
  const obj = apiActive().find((a) => a.id === job.id)?.objective;
  assert.equal(obj?.id, 'th_veil');
  assert.equal(obj?.system, 'hush');
  assert.equal(obj?.status, 'different-system');

  ctx.world.mystery.visited.push('th_veil');
  const creditsBefore = ctx.world.credits;
  for (let i = 0; i < 40; i++) {
    tick(1, 'file veil slot 2');
    if (!ctx.world.jobs.some((j) => j.id === job.id)) break;
  }
  assert.equal(ctx.world.credits, creditsBefore + 788);
  assert.equal(exploreLive('veil').length, 0);

  dock('hush');
  openBoard();
  tick(10, 'hush after veil filed th_veil');
  assert.equal(exploreLive('hush').length, 0, 'hush stays retired after veil filed th_veil');
});

// 5. Save sanitizer hardening: rejects out-of-range explore slots and trims >2 offered explore rows per origin.
check('5 save sanitizer rejects slot 2 on freehold & slot 3 on hush, and caps stuffed offered explore rows at 2', () => {
  const base = JSON.parse(JSON.stringify(snapshot(ctx)));
  base.world.jobs = [
    ...(base.world.jobs ?? []).filter((j) => j.kind !== 'explore'),
    // Out-of-range slots must be dropped
    {
      id: 'explore-freehold-99', kind: 'explore', slot: 2, originSystem: 'freehold',
      title: 'Survey Fake', detail: 'Bad slot 2 on 1-landmark dock.', reward: 300,
      need: 1, progress: 0, state: 'offered', deadline: 1e9,
    },
    {
      id: 'explore-hush-99', kind: 'explore', slot: 3, originSystem: 'hush',
      title: 'Survey Fake', detail: 'Bad slot 3 on 3-landmark dock.', reward: 300,
      need: 1, progress: 0, state: 'offered', deadline: 1e9,
    },
    // Valid 3 offered rows for hush -> sanitizer trims to max 2 concurrent offered rows
    {
      id: 'explore-hush-10', kind: 'explore', slot: 0, originSystem: 'hush',
      title: "Survey The Lane's End", detail: "Fly to The Lane's End in The Hush. Redock here to file.",
      reward: 300, need: 1, progress: 0, state: 'offered', deadline: 1e9,
    },
    {
      id: 'explore-hush-11', kind: 'explore', slot: 1, originSystem: 'hush',
      title: 'Survey The First Garden', detail: 'Fly to The First Garden in The Hush. Redock here to file.',
      reward: 300, need: 1, progress: 0, state: 'offered', deadline: 1e9,
    },
    {
      id: 'explore-hush-12', kind: 'explore', slot: 2, originSystem: 'hush',
      title: 'Survey The Veil', detail: 'Fly to The Veil in The Hush. Redock here to file.',
      reward: 300, need: 1, progress: 0, state: 'offered', deadline: 1e9,
    },
  ];
  restore(ctx, base);
  assert.equal(ctx.world.jobs.some((j) => j.id === 'explore-freehold-99'), false, 'slot 2 on freehold rejected');
  assert.equal(ctx.world.jobs.some((j) => j.id === 'explore-hush-99'), false, 'slot 3 on hush rejected');
  const hushOffered = ctx.world.jobs.filter((j) => j.kind === 'explore' && j.originSystem === 'hush' && j.state === 'offered');
  assert.ok(hushOffered.length <= 2, `stuffed hush offered explore rows bounded to <= 2 (got ${hushOffered.length})`);
});

console.error = origConsoleError;
assert.equal(updateErrors, 0, `0 update errors (got ${updateErrors})`);
assert.equal(consoleErrors.length, 0, `0 console errors: ${JSON.stringify(consoleErrors)}`);
console.log(`ISSUE #473 PASS (${checks} checks, 0 update/console errors)`);
