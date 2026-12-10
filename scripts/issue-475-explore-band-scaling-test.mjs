/**
 * Issue #475 — Band-scaled Explore survey rewards & Explorer progression curve:
 *  1. Pure BANDS[band].explorePayMult + exploreSurveyBasePay invariants across
 *     all 5 bands (0..4), cross-system fallback (`veil -> hush`), prototype
 *     safety, zero Math.random() draws, and zero new save.js WORLD_FIELDS.
 *  2. Galaxy-wide Explorer progression envelope: Band 0 core stays modest
 *     (180 UU x 2 = 360 UU cap), Band 0-2 funds a Lamplighter Cutter (11,000 UU),
 *     and galaxy landmarks comfortably fund Cutter + Ace (28,000 UU) +
 *     Lamplighter Wayfarer S3 (6,200 UU) + Lamplighter Deep-Eye S3 (4,200 UU).
 *  3. Live station/API/HUD Active Contract Tracker quote-to-settlement parity
 *     across Band 0 (freehold), Band 1 (redmarch, vd_survey), Band 2
 *     (hollowreach), Band 3 (lastbeacon, hush, cross-system veil -> hush), and
 *     Band 4 (verge, generated Congregation Band 4) with epic + faction service
 *     multipliers, save/restore drift immunity, and legacy unstamped fallback.
 *  4. #327 witnessed-site permanent retirement across bands and cross-dock
 *     shared fallback sites (`veil` witnessing `th_lanes_end` retires `hush` too).
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-475-explore-band-scaling-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems, makeTick } from './lib/boot-harness.mjs';
import {
  SYSTEMS,
  BANDS,
  FACTION_SERVICES,
  EXPLORE_REWARD_BASE,
  EXPLORE_CROSS_HOP_STEP,
} from '../src/game/state.js';
import { AUTHORED_SYSTEMS } from '../src/game/authored-systems.js';
import { YARD_LIST_UU } from '../src/game/shipyard.js';
import { getModule } from '../src/game/modules.js';
import {
  resolveExploreSite,
  exploreBandFor,
  exploreBandPayMult,
  exploreSiteHops,
  exploreSurveyBasePay,
} from '../src/game/survey-nav.js';
import { resolveActiveContracts } from '../src/game/job-tracker.js';
import { epicEffects } from '../src/game/epics.js';
import { snapshot, restore, WORLD_FIELDS } from '../src/game/save.js';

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
const act = (name, args = {}) => window.rimward.act({ v: 2, name, args });
const openBoard = () => ctx.stationDesk.selectService('jobs');
const exploreLive = (sys) => ctx.world.jobs.filter((j) => j && j.kind === 'explore'
  && j.originSystem === sys && (j.state === 'offered' || j.state === 'accepted'));
const apiOffers = () => observe().jobs.offers.filter((j) => j.kind === 'explore');
const apiActive = () => observe().jobs.active.filter((j) => j.kind === 'explore');

function expectedOriginPay(ctx2, sysId, base) {
  const faction = ctx2.systems?.[sysId]?.faction;
  const fx = epicEffects(ctx2, faction);
  const mult = Number.isFinite(fx?.jobPayMult) ? fx.jobPayMult : 1;
  const svcRaw = AUTHORED_SYSTEMS[sysId] ? 1 : (FACTION_SERVICES[faction]?.jobPayMult ?? 1);
  const svcMult = Number.isFinite(svcRaw) ? svcRaw : 1;
  const n = Math.round(base * mult * svcMult);
  return Number.isFinite(n) ? n : 0;
}

function cardReward(job) {
  const card = nodes().find((n) => n.className === 'job-card'
    && [...dom.walkDom(n)].some((c) => c.className === 'job-title'
      && String(c.textContent).includes(job.title)));
  assert.ok(card, 'rendered card names ' + job.title);
  const line = [...dom.walkDom(card)].find((n) => n.className === 'job-reward');
  assert.ok(line, 'card carries job-reward line');
  const text = String(line.textContent);
  const m = text.match(/pays (\d+) UU/);
  assert.ok(m, 'reward line prints UU quote: ' + text);
  return { text, pay: Number(m[1]) };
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

// Boot into fresh Greenhand session.
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 5000;
ctx.world.epics = {};
ctx.world.mystery ??= { found: [], visited: [], charted: [] };
ctx.world.mystery.visited = [];

// 1. Pure BANDS multiplier ladder, prototype safety, zero RNG, zero new WORLD_FIELDS.
check('1 BANDS[0..4].explorePayMult strictly monotonic, pure, zero RNG, no new WORLD_FIELDS', () => {
  assert.equal(EXPLORE_REWARD_BASE, 180);
  assert.equal(EXPLORE_CROSS_HOP_STEP, 0.25);
  const expectedMults = [1.0, 1.25, 2.25, 3.5, 5.0];
  const expectedPays = [180, 225, 405, 630, 900];
  for (let b = 0; b <= 4; b++) {
    assert.equal(BANDS[b].explorePayMult, expectedMults[b], `BANDS[${b}].explorePayMult`);
    assert.equal(exploreBandPayMult(b), expectedMults[b]);
    assert.equal(Math.round(EXPLORE_REWARD_BASE * BANDS[b].explorePayMult), expectedPays[b]);
    if (b > 0) assert.ok(BANDS[b].explorePayMult > BANDS[b - 1].explorePayMult, `band ${b} > band ${b - 1}`);
  }

  // Zero Math.random draws across all 101 systems + malformed inputs.
  let rngCalls = 0;
  const origRand = Math.random;
  Math.random = () => { rngCalls++; return origRand(); };
  try {
    for (const id of Object.keys(SYSTEMS)) {
      const b = exploreBandFor(id);
      assert.ok(b >= 0 && b <= 4, `valid band for ${id}: ${b}`);
      const p0 = exploreSurveyBasePay(ctx, id, 0);
      assert.ok(Number.isInteger(p0) && p0 >= 180, `valid base pay for ${id}: ${p0}`);
    }
    // Prototype-safe malformed inputs fail closed to Band 0 baseline (180 UU).
    for (const bad of ['__proto__', 'constructor', 'toString', 'not_a_system', '', null, undefined, 42]) {
      assert.equal(exploreBandFor(bad), 0);
      assert.equal(exploreSiteHops(ctx, bad, 0), 0);
      assert.equal(exploreSurveyBasePay(ctx, bad, 0), 180);
    }
    assert.equal(exploreBandPayMult(-1), 1);
    assert.equal(exploreBandPayMult(99), 1);
    assert.equal(exploreBandPayMult('__proto__'), 1);
    assert.equal(exploreSurveyBasePay(ctx, 'verge', null), 900, 'null slot falls back cleanly to origin band');
  } finally {
    Math.random = origRand;
  }
  assert.equal(rngCalls, 0, 'pure explore pay helpers consume 0 Math.random() draws');
  assert.ok(!WORLD_FIELDS.includes('exploreBand'), 'no new WORLD_FIELDS added');
});

// 2. Galaxy-wide Explorer progression curve: Cutter + Ace + T3 Lamplighter refit.
check('2 galaxy-wide landmark economy funds Cutter -> Ace + T3 Explorer refit while keeping Band 0 modest', () => {
  const cutterCost = YARD_LIST_UU.cutter;
  const aceCost = YARD_LIST_UU.ace;
  const wayfarerS3 = getModule('core_drives_s3a').cost;
  const deepEyeS3 = getModule('core_sensors_s3').cost;
  assert.equal(cutterCost, 11000);
  assert.equal(aceCost, 28000);
  assert.equal(wayfarerS3, 6200);
  assert.equal(deepEyeS3, 4200);

  let band0Total = 0;
  let band0to2Total = 0;
  let galaxyRawTotal = 0;
  let galaxySvcTotal = 0;
  let totalLandmarks = 0;

  for (const [id, sys] of Object.entries(SYSTEMS)) {
    const lms = sys.landmarks?.length ?? 0;
    if (lms === 0) continue;
    totalLandmarks += lms;
    const base = exploreSurveyBasePay(ctx, id, 0);
    const svc = AUTHORED_SYSTEMS[id] ? 1 : (FACTION_SERVICES[sys.faction]?.jobPayMult ?? 1);
    const paid = Math.round(base * svc);
    galaxyRawTotal += base * lms;
    galaxySvcTotal += paid * lms;
    if ((sys.band ?? 0) === 0) band0Total += paid * lms;
    if ((sys.band ?? 0) <= 2) band0to2Total += paid * lms;
  }

  assert.equal(totalLandmarks, 104, '104 total galaxy landmarks');
  assert.equal(band0Total, 360, 'Band 0 core surveys remain modest (180 x 2 = 360 UU)');
  assert.ok(band0to2Total >= cutterCost,
    `Band 0-2 surveys (${band0to2Total} UU) fund Lamplighter Cutter (${cutterCost} UU)`);
  const fullExplorerCareerCost = cutterCost + aceCost + wayfarerS3 + deepEyeS3; // 49,400 UU
  assert.ok(galaxyRawTotal >= fullExplorerCareerCost + 10000,
    `galaxy raw total (${galaxyRawTotal} UU) comfortably exceeds Cutter+Ace+T3 refit (${fullExplorerCareerCost} UU)`);
  assert.ok(galaxySvcTotal >= galaxyRawTotal,
    `galaxy total with faction services (${galaxySvcTotal} UU) >= raw (${galaxyRawTotal} UU)`);
});

// 3. All 5 bands live on real station desk + API + HUD tracker + settlement parity.
check('3 authored systems across Bands 0..4 quote, accept, track, and settle exact band-scaled pay', () => {
  const cases = [
    { sys: 'freehold', band: 0, wantPay: 180, wantSpan: 240 },
    { sys: 'redmarch', band: 1, wantPay: 225, wantSpan: 240 },
    { sys: 'hollowreach', band: 2, wantPay: 405, wantSpan: 240 },
    { sys: 'lastbeacon', band: 3, wantPay: 630, wantSpan: 240 },
    { sys: 'verge', band: 4, wantPay: 900, wantSpan: 240 },
  ];

  for (const tc of cases) {
    assert.equal(SYSTEMS[tc.sys].band, tc.band);
    dock(tc.sys);
    openBoard();
    tick(10, `board ${tc.sys}`);
    const job = exploreLive(tc.sys)[0];
    assert.ok(job, `survey offer exists at ${tc.sys}`);
    assert.equal(job.reward, 300, 'persisted raw reward remains RECOVERY_REWARD');
    assert.equal(ctx.stationDesk.peekJobReward(job), tc.wantPay, `peekJobReward at ${tc.sys}`);
    assert.equal(apiOffers().find((o) => o.id === job.id).reward, tc.wantPay, `API offer at ${tc.sys}`);
    assert.equal(cardReward(job).pay, tc.wantPay, `card line at ${tc.sys}`);
    const offerSpan = job.deadline - ctx.world.time;
    assert.ok(Math.abs(offerSpan - tc.wantSpan) <= 3, `offer deadline at ${tc.sys}: ${offerSpan}`);

    // Accept & verify HUD tracker + API active + card parity.
    const r = act('acceptJob', { id: job.id });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(job.payQuoted, tc.wantPay);
    assert.equal(apiActive().find((a) => a.id === job.id).reward, tc.wantPay);
    assert.equal(apiActive().find((a) => a.id === job.id).payQuoted, tc.wantPay);
    assert.equal(cardReward(job).pay, tc.wantPay);
    const tracked = resolveActiveContracts(ctx).find((c) => c.id === job.id);
    assert.ok(tracked, `HUD tracker includes accepted ${tc.sys} survey`);
    assert.equal(tracked.payQuoted, tc.wantPay, `HUD tracker pay matches at ${tc.sys}`);

    // Witness & file -> exact credit, exact jobState.pay, exact history row, slot retired.
    const site = resolveExploreSite(ctx, tc.sys, job.slot);
    const creditsBefore = ctx.world.credits;
    ctx.world.mystery.visited.push(site.landmark.id);
    for (let i = 0; i < 40; i++) {
      tick(1, `file ${tc.sys}`);
      if (!ctx.world.jobs.some((j) => j.id === job.id)) break;
    }
    assert.equal(ctx.world.credits, creditsBefore + tc.wantPay, `credited exact ${tc.wantPay} UU at ${tc.sys}`);
    const ringRow = observe().events.find((e) => e.type === 'jobState' && e.id === job.id && e.outcome === 'delivered');
    assert.ok(ringRow, `jobState receipt emitted at ${tc.sys}`);
    assert.equal(ringRow.pay, tc.wantPay, `jobState.pay matches at ${tc.sys}`);
    const histRow = (ctx.world.jobHistory ?? []).find((h) => h.id === job.id);
    assert.ok(histRow && histRow.pay === tc.wantPay, `jobHistory row matches at ${tc.sys}`);
    // Re-open board: witnessed slot must NOT re-post.
    openBoard();
    tick(2, `recheck ${tc.sys}`);
    assert.ok(!exploreLive(tc.sys).some((j) => resolveExploreSite(ctx, tc.sys, j.slot)?.landmark?.id === site.landmark.id),
      `witnessed site ${site.landmark.id} stayed retired at ${tc.sys}`);
  }
});

// 4. Cross-system fallback (`veil -> hush`): +25% hop scaling (788 UU), 480 s
//    deadline, and cross-dock #327 retirement so `hush` cannot double-pay.
check('4 cross-system fallback veil -> hush scales pay to 788 UU, widens deadline to 480 s, and retires hush too', () => {
  assert.equal(SYSTEMS.veil.band, 3);
  assert.equal(SYSTEMS.veil.landmarks?.length ?? 0, 0);
  assert.equal(exploreSiteHops(ctx, 'veil', 0), 1);
  assert.equal(exploreSurveyBasePay(ctx, 'veil', 0), 788, 'round(180 * 3.5 * 1.25) = 788');

  dock('veil');
  openBoard();
  tick(10, 'veil board');
  const veilJob = exploreLive('veil').find((j) => j.slot === 0);
  assert.ok(veilJob, 'veil posts slot 0 fallback survey');
  assert.equal(ctx.stationDesk.peekJobReward(veilJob), 788);
  assert.equal(apiOffers().find((o) => o.id === veilJob.id).reward, 788);
  assert.equal(cardReward(veilJob).pay, 788);
  assert.ok(Math.abs((veilJob.deadline - ctx.world.time) - 480) <= 3,
    'veil 1-hop fallback offer deadline is 480 s');

  const r = act('acceptJob', { id: veilJob.id });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(veilJob.payQuoted, 788);
  assert.ok(Math.abs((veilJob.deadline - ctx.world.time) - 480) <= 3,
    'veil accept stamps 480 s deadline');

  const site = resolveExploreSite(ctx, 'veil', 0);
  assert.equal(site.siteSystem, 'hush');
  const creditsBefore = ctx.world.credits;
  ctx.world.mystery.visited.push(site.landmark.id);
  for (let i = 0; i < 40; i++) {
    tick(1, 'file veil fallback');
    if (!ctx.world.jobs.some((j) => j.id === veilJob.id)) break;
  }
  assert.equal(ctx.world.credits, creditsBefore + 788, 'veil fallback paid 788 UU once');

  // Dock at hush: the landmark witnessed via veil must stay retired at hush,
  // while hush's two remaining unwitnessed landmarks (th_first_garden + th_veil,
  // #473) fill the 2 open board seats at Band 3 (630 UU each).
  dock('hush');
  openBoard();
  tick(10, 'hush after veil');
  const hushLive = exploreLive('hush');
  assert.equal(hushLive.length, 2, 'hush offers its two remaining unwitnessed landmarks (th_first_garden + th_veil)');
  for (const hJob of hushLive) {
    assert.notEqual(resolveExploreSite(ctx, 'hush', hJob.slot).landmark.id, site.landmark.id);
    assert.equal(ctx.stationDesk.peekJobReward(hJob), 630, 'hush local Band 3 survey quotes 630 UU');
  }
});

// 5. Generated Band 4 faction service + epic composition + save/restore drift immunity.
check('5 generated Band 4 faction service + epic composition and save/restore parity', () => {
  const genBand4Cong = Object.keys(SYSTEMS).find((id) => !AUTHORED_SYSTEMS[id]
    && SYSTEMS[id].band === 4 && SYSTEMS[id].faction === 'congregation' && resolveExploreSite(ctx, id, 0));
  assert.ok(genBand4Cong, 'generated Band 4 Congregation system exists');

  dock(genBand4Cong);
  openBoard();
  tick(10, 'band4 cong board');
  const job = exploreLive(genBand4Cong)[0];
  assert.ok(job);
  const basePay = exploreSurveyBasePay(ctx, genBand4Cong, job.slot);
  assert.equal(basePay, 900);
  const wantSvcOnly = Math.round(900 * FACTION_SERVICES.congregation.jobPayMult); // 1080
  assert.equal(wantSvcOnly, 1080);
  assert.equal(ctx.stationDesk.peekJobReward(job), 1080);
  assert.equal(apiOffers().find((o) => o.id === job.id).reward, 1080);
  assert.equal(cardReward(job).pay, 1080);

  // Also check generated Band 4 Veridian with Veridian Epic Stage 2 (1.15 x 1.15).
  const genBand4Verd = Object.keys(SYSTEMS).find((id) => !AUTHORED_SYSTEMS[id]
    && SYSTEMS[id].band === 4 && SYSTEMS[id].faction === 'veridian' && resolveExploreSite(ctx, id, 0));
  assert.ok(genBand4Verd, 'generated Band 4 Veridian system exists');
  ctx.world.epics.veridian = 2;
  dock(genBand4Verd);
  openBoard();
  tick(10, 'band4 veridian epic board');
  const vJob = exploreLive(genBand4Verd)[0];
  assert.ok(vJob);
  const wantEpic = expectedOriginPay(ctx, genBand4Verd, 900); // round(900 * 1.15 * 1.15) = 1190
  assert.equal(ctx.stationDesk.peekJobReward(vJob), wantEpic);
  assert.equal(cardReward(vJob).pay, wantEpic);
  assert.equal(act('acceptJob', { id: vJob.id }).ok, true);
  assert.equal(vJob.payQuoted, wantEpic);

  // Save/restore + epic drop -> accepted contract keeps stamped payQuoted.
  const saved = JSON.parse(JSON.stringify(snapshot(ctx)));
  ctx.world.epics.veridian = 0;
  restore(ctx, saved);
  ctx.world.epics.veridian = 0;
  const restored = ctx.world.jobs.find((j) => j.id === vJob.id);
  assert.ok(restored && restored.payQuoted === wantEpic, 'restored Band 4 survey keeps stamped payQuoted');
  assert.equal(ctx.stationDesk.peekJobReward(restored), wantEpic, 'peekJobReward stays locked after epic drift');
});

// 6. Legacy accepted survey without payQuoted at Band 4 derives band-scaled fallback.
check('6 legacy accepted Band 4 survey without payQuoted derives 900 UU fallback on peek and filing', () => {
  dock('verge');
  openBoard();
  tick(10, 'verge slot 1 board');
  const live = exploreLive('verge')[0];
  assert.ok(live, 'verge second landmark still available');
  const legacy = JSON.parse(JSON.stringify(live));
  legacy.state = 'accepted';
  legacy.deadline = ctx.world.time + 240;
  delete legacy.payQuoted;
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.id !== legacy.id);
  ctx.world.jobs.push(legacy);
  openBoard();
  assert.equal(ctx.stationDesk.peekJobReward(legacy), 900, 'unstamped Band 4 row peeks 900 UU');
  assert.equal(cardReward(legacy).pay, 900, 'unstamped Band 4 card prints 900 UU');

  const creditsBefore = ctx.world.credits;
  const site = resolveExploreSite(ctx, 'verge', legacy.slot);
  ctx.world.mystery.visited.push(site.landmark.id);
  tick(40, 'file legacy verge');
  assert.equal(ctx.world.credits, creditsBefore + 900, 'legacy Band 4 survey settles at 900 UU');
});

assert.equal(updateErrors, 0, 'no update-loop errors');
assert.equal(consoleErrors.length, 0, 'no console errors: ' + consoleErrors.join(' | '));
console.log(`ISSUE #475 PASS (${checks} checks)`);
