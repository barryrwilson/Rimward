/**
 * Issue #377 — Explorer survey loop balance:
 *  A. Explorer-tuned quote base (EXPLORE_REWARD_BASE = 180 UU instead of the
 *     borrowed round(RECOVERY_REWARD * HAUL_MARGIN) = 420 UU pod-haul formula),
 *     scaled rimward by BANDS[band].explorePayMult (Issue #475):
 *     Band 0 authored dock (Freehold) stays 180 UU; Band 1 generated Veridian
 *     dock (vd_survey) quotes round(180 * 1.25 * 1.15) = 259 UU; card reward
 *     line === peekJobReward === observe().jobs.offers[].reward ===
 *     accept-stamped payQuoted === one-time settlement credit; persisted raw
 *     job.reward stays RECOVERY_REWARD = 300.
 *     At the measured 67 s zero-risk core loop, Band 0 baseline throughput
 *     drops from ~3,002 UU/h to ~967 UU/h (~1,260 UU/h at 7 surveys/h).
 *  B. Binding survey deadline (EXPLORE_DEADLINE = 240 s instead of borrowing
 *     the 600 s MINING_DEADLINE): stamped on offer and re-stamped on accept;
 *     comfortably covers worst-case in-system landmark round trip (3089 u each
 *     way -> ~52 s on a 240 u/s starter light hull, ~103 s on a 120 u/s
 *     freighter) while lapsing against detours; mining/trade/espionage retain
 *     the 600 s MINING_DEADLINE and espionage retains explorePayBase() = 420.
 *  C. Tamed passive standing accrual (EXPLORE_REP = +1 instead of +2 MINING_REP
 *     per survey filing): dock flag standing advances by +1 per filed survey
 *     (10 filings from 0 to Known 10 instead of 5), while mining deliveries
 *     still credit +2 (MINING_REP).
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-377-explorer-balance-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems, makeTick } from './lib/boot-harness.mjs';
import { SYSTEMS, BANDS, FACTION_SERVICES, SHIP_CLASSES, TRAVEL_DRIVE, EXPLORE_REWARD_BASE } from '../src/game/state.js';
import { AUTHORED_SYSTEMS } from '../src/game/authored-systems.js';
import { resolveExploreSite, exploreSurveyBasePay } from '../src/game/survey-nav.js';
import { epicEffects } from '../src/game/epics.js';
import { snapshot } from '../src/game/save.js';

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

const EXPLORE_DEADLINE = 240;
const EXPLORE_REP = 1;
const MINING_DEADLINE = 600;
const STAMP_TOLERANCE = 3;

function expectedOriginPay(ctx2, sysId, base = exploreSurveyBasePay(ctx2, sysId, 0)) {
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
  assert.ok(card, 'a rendered card names ' + job.title);
  const line = [...dom.walkDom(card)].find((n) => n.className === 'job-reward');
  assert.ok(line, 'the card carries a job-reward line');
  const text = String(line.textContent);
  const m = text.match(/pays (\d+) UU/);
  assert.ok(m, 'the reward line prints a UU quote: ' + text);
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

// Fresh boot: title -> new -> first origin (Freehold Greenhand).
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 20000;
ctx.world.epics = {};
ctx.world.mystery ??= { found: [], visited: [], charted: [] };
ctx.world.mystery.visited = [];

// A1. Explorer-tuned quote base at Freehold (180 UU) and hourly income bound.
check('A1 Freehold survey quotes 180 UU (not borrowed 420) and bounds 67s loop income', () => {
  dock('freehold');
  openBoard();
  tick(10, 'freehold board');
  const live = exploreLive('freehold');
  assert.equal(live.length, 1);
  const job = live[0];
  assert.equal(job.reward, 300, 'raw persisted reward stays RECOVERY_REWARD = 300');
  const quote = expectedOriginPay(ctx, 'freehold');
  assert.equal(quote, 180, 'Freehold baseline survey quote is 180 UU');
  assert.equal(apiOffers()[0].reward, 180, 'API offer reward is 180 UU');
  assert.equal(cardReward(job).pay, 180, 'rendered card line quotes 180 UU');
  assert.equal(ctx.stationDesk.peekJobReward(job), 180, 'peekJobReward quotes 180 UU');
  // At the #334 playtest's 7 surveys/unpaused-hour pace (14 paid in 2.001 h),
  // 180 UU/survey brings baseline throughput to ~1,260 UU/h (down from ~3,002 UU/h).
  const hourlyAt7PerHour = quote * 7;
  assert.equal(hourlyAt7PerHour, 1260, '7 surveys/h baseline rate is 1,260 UU/h');
});

// A2. Generated Veridian Band 1 dock applies BANDS[1].explorePayMult (1.25)
// and FACTION_SERVICES.veridian.jobPayMult (1.15) -> round(225 * 1.15) = 259 UU.
check('A2 generated Veridian Band 1 dock quotes band-scaled 225 x 1.15 = 259 UU', () => {
  const genVeridian = Object.keys(SYSTEMS).find((id) => !AUTHORED_SYSTEMS[id]
    && SYSTEMS[id].faction === 'veridian' && resolveExploreSite(ctx, id, 0));
  assert.ok(genVeridian, 'a generated Veridian system with a survey site exists');
  dock(genVeridian);
  openBoard();
  tick(10, 'generated veridian board');
  const job = exploreLive(genVeridian)[0];
  assert.ok(job, 'survey offer posted at ' + genVeridian);
  const band = SYSTEMS[genVeridian].band ?? 0;
  const bandBase = Math.round(EXPLORE_REWARD_BASE * BANDS[band].explorePayMult);
  const expected = Math.round(bandBase * FACTION_SERVICES.veridian.jobPayMult);
  const quote = expectedOriginPay(ctx, genVeridian, exploreSurveyBasePay(ctx, genVeridian, job.slot));
  assert.equal(quote, expected, `generated Veridian Band ${band} survey quote is ${expected} UU`);
  assert.equal(apiOffers()[0].reward, expected);
  assert.equal(cardReward(job).pay, expected);
  assert.equal(ctx.stationDesk.peekJobReward(job), expected);
});

// B1. Dedicated EXPLORE_DEADLINE = 240 s on offer and re-stamped on accept.
check('B1 survey offer and accept stamp the 240 s EXPLORE_DEADLINE (not 600 s)', () => {
  dock('freehold');
  openBoard();
  tick(5, 'freehold deadline check');
  const job = exploreLive('freehold')[0];
  assert.ok(job);
  const offerSpan = job.deadline - ctx.world.time;
  assert.ok(Math.abs(offerSpan - EXPLORE_DEADLINE) <= STAMP_TOLERANCE,
    'offered survey carries 240s window: got ' + offerSpan);
  // Age the clock before accepting to prove accept re-stamps a fresh 240 s window.
  tick(180, 'age before accept');
  const receipt = act('acceptJob', { id: job.id });
  assert.equal(receipt.ok, true);
  assert.equal(job.state, 'accepted');
  assert.equal(job.payQuoted, 180);
  const acceptSpan = job.deadline - ctx.world.time;
  assert.ok(Math.abs(acceptSpan - EXPLORE_DEADLINE) <= STAMP_TOLERANCE,
    'accepted survey re-stamps a fresh 240s window: got ' + acceptSpan);
  assert.equal(apiActive()[0].payQuoted, 180);
  assert.equal(apiActive()[0].reward, 180);
});

// B2. Arithmetic envelope: 240 s comfortably covers worst-case in-system landmark
// round trip on both light and freighter hulls, while binding before 600 s.
check('B2 240 s deadline covers worst-case in-system landmark round trip and lapses on expiry', () => {
  let worstDist = 0;
  for (const [id, sys] of Object.entries(SYSTEMS)) {
    if (!sys.station) continue;
    const sp = sys.station.position;
    for (let slot = 0; slot < 2; slot++) {
      const site = resolveExploreSite(ctx, id, slot);
      if (!site || site.siteSystem !== id) continue;
      const lp = site.landmark.position;
      const d = Math.hypot(lp[0] - sp[0], lp[1] - sp[1], lp[2] - sp[2]);
      if (d > worstDist) worstDist = d;
    }
  }
  const spoolRT = 2 * TRAVEL_DRIVE.spoolSeconds;
  const lightRT = (2 * worstDist) / SHIP_CLASSES.light.travel + spoolRT;
  const freighterRT = (2 * worstDist) / SHIP_CLASSES.freighter.travel + spoolRT;
  assert.ok(lightRT < 60, 'starter light hull worst Travel Drive round trip < 60s: ' + lightRT.toFixed(1));
  assert.ok(freighterRT < 120, 'freighter worst Travel Drive round trip < 120s: ' + freighterRT.toFixed(1));
  assert.ok(EXPLORE_DEADLINE >= 2 * freighterRT, '240s deadline gives >= 2x freighter flight time');
  assert.ok(EXPLORE_DEADLINE < MINING_DEADLINE, '240s survey window is strictly tighter than 600s mining deadline');

  // Verify mining and espionage still use their own deadlines/bases.
  const miningRow = ctx.world.jobs.find((j) => j.kind === 'mining' && j.originSystem === 'freehold' && j.state === 'offered');
  assert.ok(miningRow, 'offered mining row at Freehold');
  assert.ok(Math.abs((miningRow.deadline - ctx.world.time) - MINING_DEADLINE) <= STAMP_TOLERANCE + 5,
    'mining row keeps 600s MINING_DEADLINE');
  const spyRow = ctx.world.jobs.find((j) => j.kind === 'espionage' && !j.mission && j.originSystem === 'freehold' && j.state === 'offered');
  assert.ok(spyRow, 'offered introductory espionage row at Freehold');
  assert.equal(spyRow.reward, 420, 'espionage keeps explorePayBase() = 420');
});

// C1. Filing credits payQuoted once, retires the witnessed slot, and grants +1
// dock-flag standing (EXPLORE_REP = 1 instead of MINING_REP = 2).
check('C1 filing survey pays 180 UU once, grants +1 standing (not +2), and retires the slot', () => {
  const job = exploreLive('freehold').find((j) => j.state === 'accepted');
  assert.ok(job, 'accepted Freehold survey from B1');
  const repBefore = ctx.world.reputation.freehold ?? 0;
  const hollowBefore = ctx.world.reputation.hollow ?? 0;
  const creditsBefore = ctx.world.credits;
  ctx.world.mystery.visited.push('fh_shepherd'); // fixture: witness landmark

  const comms = [];
  for (let i = 0; i < 40; i++) {
    tick(1, 'file survey');
    for (const e of ctx.lastEvents) {
      if (e && e.type === 'commLine') comms.push(e.text);
    }
    if (!ctx.world.jobs.some((j) => j.id === job.id)) break;
  }

  assert.equal(ctx.world.credits, creditsBefore + 180, 'paid exact 180 UU quote');
  assert.equal(ctx.world.reputation.freehold, repBefore + EXPLORE_REP, 'Freehold standing increased by +1 (not +2)');
  assert.equal(ctx.world.reputation.hollow ?? 0, hollowBefore, 'Freehold filing does not move Hollow standing');
  assert.ok(comms.some((t) => t.includes('180 UU posted.') && t.includes('Freehold Compact standing +1.')),
    'filing commLine reports 180 UU and standing +1: ' + JSON.stringify(comms));
  assert.equal(exploreLive('freehold').length, 0, 'witnessed slot retired');

  // Verify board note explains +1 for explore surveys and +2 for mining/hunt/passenger/spy/war.
  openBoard();
  tick(2, 'board note check');
  const notes = nodes()
    .filter((n) => String(n.className ?? '').split(' ').includes('screen-note'))
    .map((n) => String(n.textContent ?? ''));
  assert.ok(notes.some((t) => t.includes('explore surveys credit +1')),
    'Jobs board note states explore surveys credit +1: ' + JSON.stringify(notes));
});

// C2. Legacy accepted survey without payQuoted falls back to surveyPayBase (180 UU).
check('C2 legacy accepted survey without payQuoted settles at derived 180 UU fallback and +1 standing', () => {
  dock('veridian');
  openBoard();
  tick(10, 'veridian board');
  const live = exploreLive('veridian')[0];
  assert.ok(live, 'Veridian survey offer exists');
  const row = JSON.parse(JSON.stringify(live));
  row.state = 'accepted';
  row.deadline = ctx.world.time + EXPLORE_DEADLINE;
  delete row.payQuoted;
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.id !== row.id);
  ctx.world.jobs.push(row);
  openBoard();
  assert.equal(ctx.stationDesk.peekJobReward(row), 180, 'unstamped accepted row derives 180 UU at authored Veridian');

  const repBefore = ctx.world.reputation.veridian ?? 0;
  const creditsBefore = ctx.world.credits;
  const lmId = resolveExploreSite(ctx, 'veridian', row.slot).landmark.id;
  ctx.world.mystery.visited.push(lmId);
  tick(40, 'file legacy veridian survey');
  assert.equal(ctx.world.credits, creditsBefore + 180, 'legacy row settles at 180 UU');
  assert.equal(ctx.world.reputation.veridian, repBefore + EXPLORE_REP, 'Veridian standing +1');
});

assert.equal(updateErrors, 0, 'no update-loop errors');
assert.equal(consoleErrors.length, 0, 'no console errors: ' + consoleErrors.join(' | '));
console.log(`ISSUE #377 PASS (${checks} checks)`);
