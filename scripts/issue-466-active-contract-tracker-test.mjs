/**
 * Issue #466 — Active contract HUD tracker, auto/one-click route plotting,
 * `<Station> (<System>)` naming, and Galaxy Chart active-contract strip & pins.
 *
 * Run: npm run test:active-contract-tracker
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS, COMMODITIES } from '../src/game/state.js';
import { WORLD_FIELDS } from '../src/game/save.js';
import { clearRoute, plotRoute } from '../src/game/nav.js';
import {
  formatStationSystem,
  formatSystemStation,
  formatRemainingTime,
  resolveJobObjective,
  resolveActiveContracts,
  activeContractsBySystem,
} from '../src/game/job-tracker.js';
import { makeChainJob, chainCardCopy } from '../src/game/jobs-chains.js';
import { DOCK_KEY_SERVICES } from '../src/systems/station.js';
import { initAgentApi } from '../src/systems/agent-api.js';
import { applyEventPressure, tickPrices } from '../src/game/market.js';

const here = dirname(fileURLToPath(import.meta.url));
const readSrc = (rel) => readFileSync(join(here, '..', rel), 'utf8');

seedBootRandom(466);
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const hudSys = systems.find(([name]) => name === 'hud')[1];
const chartSys = systems.find(([name]) => name === 'galaxychart')[1];
const controlsSys = systems.find(([name]) => name === 'controls')[1];
const navSys = systems.find(([name]) => name === 'nav')[1];

// Dismiss title & choose starter origin.
for (const n of dom.walkDom(document.body)) {
  if (n.dataset?.titleAction === 'new') {
    n.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.agent.optIn = true;
initAgentApi(ctx);

const allNodes = () => [...dom.walkDom(document.body)];
const byId = (id) => allNodes().find((n) => n.id === id) || null;
const byClass = (cls, root = document.body) => [...dom.walkDom(root)]
  .filter((n) => typeof n.className === 'string' && n.className.split(/\s+/).includes(cls));
const hasClass = (node, cls) => !!(node && (
  node.classList?.contains?.(cls)
  || (typeof node.className === 'string' && node.className.split(/\s+/).includes(cls))
));

let checks = 0;
const check = (label, fn) => {
  fn();
  checks++;
  console.log('PASS', label);
};

function stepHud(frames = 20) {
  for (let i = 0; i < frames; i++) {
    ctx.elapsed += 0.05;
    controlsSys.update(0.05);
    navSys.update(0.05);
    chartSys.update(0.05);
    hudSys.update(0.05);
  }
}

function dockAt(sysId) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.combat = false;
  ctx.flags.paused = false;
  const stationSys = systems.find(([name]) => name === 'station')[1];
  const from = ctx.world.currentSystem;
  ctx.world.currentSystem = sysId;
  applyEventPressure(ctx, 'clear', sysId);
  if (from !== sysId) {
    ctx.events.push({ type: 'systemLoaded', from, to: sysId });
    ctx.lastEvents = [{ type: 'systemLoaded', from, to: sysId }];
    tickPrices(ctx, 0);
    navSys.update(0.05);
    stationSys.update(1 / 60);
    ctx.lastEvents = [];
  }
  const p = SYSTEMS[sysId].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  for (let i = 0; i < 3; i++) {
    stationSys.update(1 / 60);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

function undockNow() {
  if (!ctx.flags.docked) return;
  const res = ctx.stationDesk.undock();
  assert.equal(res.ok, true, `undock succeeded: ${JSON.stringify(res)}`);
  stepHud(10);
}

// ============================================================================
// 1. Pure job-tracker.js formatting & multi-kind resolution
// ============================================================================

check('1.1 formatStationSystem, formatSystemStation, formatRemainingTime & prototype safety', () => {
  assert.equal(formatStationSystem('veridian'), 'Veridian Spire (Veridian Reach)');
  assert.equal(formatStationSystem('redmarch'), 'Ledger Anchorage (The Redmarch)');
  assert.equal(formatStationSystem('__proto__', 'fallback'), 'fallback');
  assert.equal(formatStationSystem('constructor', 'fallback'), 'fallback');
  assert.equal(formatSystemStation('veridian'), 'Veridian Reach — Veridian Spire');
  assert.equal(formatSystemStation('redmarch'), 'The Redmarch — Ledger Anchorage');
  assert.equal(formatSystemStation('__proto__', ''), '');
  assert.equal(formatRemainingTime(275), '04:35');
  assert.equal(formatRemainingTime(45), '00:45');
  assert.equal(formatRemainingTime(0), '00:00');
  assert.equal(formatRemainingTime(NaN), '');
});

check('1.2 resolveJobObjective covers every contract family cleanly and JSON-safely', () => {
  const prevRng = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return prevRng(); };
  try {
    const fakeCtx = {
      world: {
        currentSystem: 'freehold',
        time: 100,
        nav: { dest: 'veridian', path: ['freehold', 'veridian'], remaining: 1, status: 'plotted', autopilot: false },
        mystery: { visited: [] },
        records: [],
        jobs: [],
      },
      cargo: [{ commodity: 'ore', units: 2 }, { commodity: 'provisions', units: 4 }],
      systems: SYSTEMS,
    };

    const cases = [
      { id: 'passenger-freehold-1', kind: 'passenger', state: 'accepted', originSystem: 'freehold', destSystem: 'veridian', title: 'Escort passengers', payQuoted: 350, deadline: 160, need: 1 },
      { id: 'ferry-consignment', kind: 'ferry', state: 'accepted', originSystem: 'freehold', destSystem: 'redmarch', title: 'Ferry a consignment', payQuoted: 438, deadline: 500, need: 4 },
      { id: 'trade-freehold-1', kind: 'trade', state: 'accepted', originSystem: 'freehold', destSystem: 'veridian', commodity: 'provisions', title: 'Haul Provisions', payQuoted: 290, deadline: 400, need: 5 },
      { id: 'haul-provisions', kind: 'haul', state: 'accepted', originSystem: 'freehold', destSystem: 'veridian', title: 'Haul provisions', payQuoted: 280, need: 5 },
      { id: 'mining-freehold-1', kind: 'mining', state: 'accepted', originSystem: 'freehold', commodity: 'ore', title: 'Mine Raw Ore', payQuoted: 210, deadline: 400, need: 4 },
      { id: 'explore-freehold-1', kind: 'explore', state: 'accepted', originSystem: 'freehold', slot: 0, title: 'Survey site', payQuoted: 220, deadline: 600, need: 1 },
      { id: 'spy-freehold-1', kind: 'espionage', state: 'accepted', originSystem: 'freehold', destSystem: 'veridian', title: 'Spy at Veridian Spire', payQuoted: 340, deadline: 500, need: 1, progress: 0 },
      { id: 'war-freehold-1', kind: 'war', state: 'accepted', originSystem: 'freehold', destSystem: 'veridian', target: 'Watchful Apt', title: 'Strike Watchful Apt', payQuoted: 300, deadline: 500, need: 1 },
      { id: 'hunt-freehold-1', kind: 'hunt', state: 'accepted', originSystem: 'freehold', target: 'Red Marlow', title: 'Hunt Red Marlow', payQuoted: 420, deadline: 500, need: 1 },
      { id: 'bounty-pirate-1', kind: 'bounty', state: 'accepted', system: 'veridian', target: 'Ash Oath', title: 'Bounty: Ash Oath', reward: 450, need: 1 },
      { id: 'patrol-lane', kind: 'patrol', state: 'accepted', originSystem: 'freehold', title: 'Patrol the lane', reward: 300, progress: 1, need: 3 },
      { ...makeChainJob('freehold', 2), state: 'accepted', payQuoted: 300 },
      { id: 'recovery-1', kind: 'recovery', state: 'accepted', originSystem: 'freehold', title: 'Recovery: wreck salvage', payQuoted: 375, deadline: 300, collected: false },
    ];

    for (const j of cases) {
      const obj = resolveJobObjective(fakeCtx, j, { dockKey: 'J', chartKey: 'M' });
      assert.ok(obj, `resolved ${j.kind}`);
      assert.equal(obj.id, j.id);
      assert.equal(obj.kind, j.kind);
      assert.ok(obj.destinationLabel.length > 0, `${j.kind} has destinationLabel`);
      assert.ok(obj.nextStep.length > 0, `${j.kind} has nextStep`);
      assert.deepEqual(JSON.parse(JSON.stringify(obj)), obj, `${j.kind} is JSON-safe`);
    }

    // Plotted passenger shows gate follow + urgent under 90s (deadline 160 - time 100 = 60s)
    const pObj = resolveJobObjective(fakeCtx, cases[0]);
    assert.equal(pObj.destinationLabel, 'Veridian Spire (Veridian Reach)');
    assert.equal(pObj.isPlotted, true);
    assert.equal(pObj.urgent, true);
    assert.equal(pObj.remainingLabel, '01:00');
    assert.match(pObj.nextStep, /Follow gate marker to Veridian Reach/);
    assert.equal(pObj.combatRelevant, false);

    // Arrival in destination system updates nextStep to dock prompt
    fakeCtx.world.currentSystem = 'veridian';
    const pArr = resolveJobObjective(fakeCtx, cases[0]);
    assert.equal(pArr.needsJump, false);
    assert.equal(pArr.canPlot, false);
    assert.match(pArr.nextStep, /dock at Veridian Spire \(J\) to drop off passengers/i);

    // Espionage progress >= 1 switches destination back to originSystem
    const spyDone = resolveJobObjective(fakeCtx, { ...cases[6], progress: 1 });
    assert.equal(spyDone.targetSystemId, 'freehold');
    assert.match(spyDone.nextStep, /Intel aboard/);

    // Combat/recovery/war/hunt/bounty/patrol stay combatRelevant
    assert.equal(resolveJobObjective(fakeCtx, cases[7]).combatRelevant, true, 'war is combatRelevant');
    assert.equal(resolveJobObjective(fakeCtx, cases[8]).combatRelevant, true, 'hunt is combatRelevant');
    assert.equal(resolveJobObjective(fakeCtx, cases[9]).combatRelevant, true, 'bounty is combatRelevant');
    assert.equal(resolveJobObjective(fakeCtx, cases[10]).combatRelevant, true, 'patrol is combatRelevant');
    assert.equal(resolveJobObjective(fakeCtx, cases[12]).combatRelevant, true, 'recovery is combatRelevant');

    // Chain step 2 card copy names both station and system
    const chain2 = chainCardCopy('freehold', 2);
    assert.ok(chain2.detail.includes('Veridian Spire (Veridian Reach)'), `chain step 2 detail: ${chain2.detail}`);

    assert.equal(rngCalls, 0, 'job-tracker consumes zero Math.random draws');
  } finally {
    Math.random = prevRng;
  }
});

// ============================================================================
// 2. Station Jobs desk: <Station> (<System>), auto-plot, Plot route button
// ============================================================================

clearRoute(ctx);
dockAt('freehold');
ctx.stationDesk.selectService('jobs');

check('2.1 offered cross-system cards display formatted station/system destination labels', () => {
  const cards = byClass('job-card');
  assert.ok(cards.length > 0, 'jobs board rendered cards');
  const passengerOffer = ctx.world.jobs.find((j) => j.kind === 'passenger' && j.originSystem === 'freehold' && j.state === 'offered');
  const passengerCard = cards.find((c) => c.getAttribute('data-kind') === 'passenger');
  assert.ok(passengerCard && passengerOffer, 'passenger card present');
  const passengerText = [...dom.walkDom(passengerCard)].map((n) => n.textContent || '').join(' ');
  const wantPassLabel = formatStationSystem(passengerOffer.destSystem);
  assert.ok(passengerText.includes(wantPassLabel), `passenger card includes destination label ${wantPassLabel}: ${passengerText}`);

  const ferryCard = cards.find((c) => c.getAttribute('data-kind') === 'ferry');
  assert.ok(ferryCard, 'ferry card present');
  const ferryText = [...dom.walkDom(ferryCard)].map((n) => n.textContent || '').join(' ');
  assert.ok(ferryText.includes('Veridian Spire (Veridian Reach)') || /\([A-Z][^)]+\)/.test(ferryText),
    `ferry card includes station + system: ${ferryText}`);

  const tradeOffer = ctx.world.jobs.find((j) => j.kind === 'trade' && j.originSystem === 'freehold' && j.state === 'offered');
  const tradeCard = cards.find((c) => c.getAttribute('data-kind') === 'trade');
  assert.ok(tradeCard && tradeOffer, 'trade card present');
  const tradeText = [...dom.walkDom(tradeCard)].map((n) => n.textContent || '').join(' ');
  const wantTradeLabel = formatStationSystem(tradeOffer.destSystem);
  assert.ok(tradeText.includes(wantTradeLabel), `trade card includes destination label ${wantTradeLabel}: ${tradeText}`);

  const warCard = cards.find((c) => c.getAttribute('data-kind') === 'war');
  if (warCard) {
    const warText = [...dom.walkDom(warCard)].map((n) => n.textContent || '').join(' ');
    assert.match(warText, /\([A-Z][^)]+\)/, `war card includes (<System Name>): ${warText}`);
  }
  const spyCard = cards.find((c) => c.getAttribute('data-kind') === 'espionage'
    && !([...dom.walkDom(c)].map((n) => n.textContent || '').join(' ').includes('Shadow courier')));
  if (spyCard) {
    const spyText = [...dom.walkDom(spyCard)].map((n) => n.textContent || '').join(' ');
    assert.match(spyText, /\([A-Z][^)]+\)/, `espionage card includes (<System Name>): ${spyText}`);
  }
});

let acceptedPassenger = null;
check('2.2 interactive Accept on passenger card auto-plots route and prints next-step notice', () => {
  assert.equal(ctx.world.nav, undefined, 'no route plotted before accept');
  const passengerCard = byClass('job-card').find((c) => c.getAttribute('data-kind') === 'passenger');
  const acceptBtn = [...dom.walkDom(passengerCard)].find((n) => n.tagName === 'BUTTON' && /^Accept /.test(n.textContent || ''));
  assert.ok(acceptBtn, 'Accept button found on passenger card');
  acceptBtn.click();

  acceptedPassenger = ctx.world.jobs.find((j) => j.kind === 'passenger' && j.state === 'accepted');
  assert.ok(acceptedPassenger, 'passenger job accepted');
  assert.ok(ctx.world.nav, 'route was auto-plotted on interactive accept');
  assert.equal(ctx.world.nav.status, 'plotted');
  assert.equal(ctx.world.nav.dest, acceptedPassenger.destSystem, 'plotted route targets passenger destination');

  const noticeEl = byClass('station-notice')[0];
  assert.ok(noticeEl && /Route plotted to /.test(noticeEl.textContent || ''),
    `notice announces plotted route: ${noticeEl?.textContent}`);
  assert.ok(/cyan gate marker/.test(noticeEl.textContent || ''), 'notice tells player what to do after launch');

  // Accepted card displays <Station> (<System>) and Plot route button (Route plotted state)
  const acceptedCard = byClass('job-card').find((c) => c.getAttribute('data-kind') === 'passenger'
    && byClass('job-accepted', c).length > 0);
  assert.ok(acceptedCard, 'accepted passenger card present');
  const plotBtn = byClass('job-plot-btn', acceptedCard)[0];
  assert.ok(plotBtn, 'Plot route button rendered on accepted cross-system card');
  assert.equal(plotBtn.textContent, 'Route plotted', 'button shows Route plotted when active');
});

check('2.3 programmatic stationDesk.acceptJob preserves nav untouched; Plot route button switches route', () => {
  clearRoute(ctx);
  assert.equal(ctx.world.nav, undefined);
  const tradeOffer = ctx.world.jobs.find((j) => j.kind === 'trade' && j.state === 'offered' && j.originSystem === 'freehold');
  assert.ok(tradeOffer, 'offered trade contract present');
  const res = ctx.stationDesk.acceptJob(tradeOffer.id);
  assert.equal(res.ok, true, 'programmatic acceptJob succeeds');
  assert.equal(ctx.world.nav, undefined, 'programmatic acceptJob does not overwrite world.nav');

  // Re-open jobs view so accepted trade card renders Plot route button and click it
  ctx.stationDesk.selectService('jobs');
  const tradePlotBtn = byClass('job-plot-btn').find((b) => b.getAttribute('data-job-plot') === tradeOffer.id);
  assert.ok(tradePlotBtn, 'Plot route button present on accepted trade card');
  assert.equal(tradePlotBtn.textContent, 'Plot route');
  tradePlotBtn.click();
  assert.equal(ctx.world.nav?.status, 'plotted');
  assert.equal(ctx.world.nav?.dest, tradeOffer.destSystem, 'Plot route button plots trade destination');
});

// ============================================================================
// 3. In-Flight HUD Active Contract Tracker & click-fire safety
// ============================================================================

check('3.1 HUD tracker hides while docked and appears cleanly upon launch', () => {
  stepHud(10);
  const tracker = byClass('rw-contract-tracker')[0];
  assert.ok(tracker, 'HUD contract tracker exists');
  assert.ok(hasClass(tracker, 'is-hidden'), 'tracker hidden while docked');

  undockNow();
  stepHud(15);
  assert.ok(!hasClass(tracker, 'is-hidden'), 'tracker visible in flight with accepted contracts');

  const titleEl = byClass('rw-contract-title', tracker)[0];
  const payEl = byClass('rw-contract-pay', tracker)[0];
  const destEl = byClass('rw-contract-dest', tracker)[0];
  const stepEl = byClass('rw-contract-step', tracker)[0];
  const timerEl = byClass('rw-contract-timer', tracker)[0];
  const pagerEl = byClass('rw-contract-pager', tracker)[0];
  const countEl = byClass('rw-contract-count', tracker)[0];

  assert.ok(titleEl.textContent.length > 0, `tracker title: ${titleEl.textContent}`);
  assert.match(payEl.textContent, /\d+ UU/, `tracker payout: ${payEl.textContent}`);
  assert.ok(destEl.textContent.trim().length > 0, `tracker destination populated: ${destEl.textContent}`);
  assert.ok(stepEl.textContent.length > 0, `tracker next step: ${stepEl.textContent}`);
  assert.match(timerEl.textContent, /^\d{2}:\d{2}$/, `tracker countdown MM:SS: ${timerEl.textContent}`);
  assert.ok(!hasClass(pagerEl, 'is-hidden'), 'multi-contract pager shown when >= 2 accepted');
  assert.equal(countEl.textContent, '1/2');
});

check('3.2 HUD tracker cycles contracts, plots on click, blocks weapon fire, and fades politely in combat', () => {
  clearRoute(ctx);
  stepHud(10);
  const tracker = byClass('rw-contract-tracker')[0];
  const nextBtn = byClass('rw-contract-cycle', tracker)[1];
  const plotBtn = byClass('rw-contract-plot', tracker)[0];
  const countEl = byClass('rw-contract-count', tracker)[0];
  const actionsEl = byClass('rw-contract-actions', tracker)[0];

  assert.ok(!hasClass(actionsEl, 'is-hidden'), 'Plot button shown when route not plotted');

  // Verify mousedown + click on tracker buttons does not trigger weapon fire
  ctx.input.fireHeld = false;
  let fireEvents = 0;
  const origEmit = ctx.emit;
  ctx.emit = (t, d) => { if (t === 'playerFire') fireEvents++; return origEmit.call(ctx, t, d); };
  try {
    for (const fn of dom.winListeners.mousedown || []) {
      fn({ type: 'mousedown', button: 0, target: nextBtn, preventDefault() {}, stopPropagation() {} });
    }
    nextBtn.click();
    stepHud(5);
    assert.equal(ctx.input.fireHeld, false, 'clicking tracker cycle button does not fire weapons');
    assert.equal(fireEvents, 0, 'zero playerFire events on tracker click');
    assert.equal(countEl.textContent, '2/2', 'cycle button advanced to 2/2');

    for (const fn of dom.winListeners.mousedown || []) {
      fn({ type: 'mousedown', button: 0, target: plotBtn, preventDefault() {}, stopPropagation() {} });
    }
    plotBtn.click();
    stepHud(5);
    assert.equal(ctx.input.fireHeld, false, 'clicking tracker Plot button does not fire weapons');
    assert.equal(ctx.world.nav?.status, 'plotted', 'HUD Plot button plotted route');
    assert.ok(hasClass(actionsEl, 'is-hidden'), 'Plot button hides once tracked job destination is plotted');
  } finally {
    ctx.emit = origEmit;
  }

  // Non-combat contract (passenger/trade) gets .rw-fade in combat
  assert.ok(hasClass(tracker, 'rw-fade'), 'non-combat contract tracker carries rw-fade');

  // Combat-relevant contract (e.g. patrol) does NOT fade in combat
  const patrolJob = ctx.world.jobs.find((j) => j.id === 'patrol-lane');
  if (patrolJob) {
    const prevState = patrolJob.state;
    patrolJob.state = 'accepted';
    stepHud(6);
    // Cycle to patrol-lane
    for (let k = 0; k < 5 && tracker.dataset.contractId !== 'patrol-lane'; k++) {
      nextBtn.click();
      stepHud(4);
    }
    assert.equal(tracker.dataset.contractId, 'patrol-lane', 'cycled to combat-relevant patrol contract');
    assert.equal(hasClass(tracker, 'rw-fade'), false, 'combat-relevant contract does not fade in combat');
    patrolJob.state = prevState;
    stepHud(6);
  }

  // Urgent amber styling under 90s
  const trackedId = tracker.dataset.contractId;
  const trackedJob = ctx.world.jobs.find((j) => j.id === trackedId);
  const savedDeadline = trackedJob.deadline;
  trackedJob.deadline = ctx.world.time + 45;
  stepHud(10);
  const timerEl = byClass('rw-contract-timer', tracker)[0];
  assert.ok(hasClass(timerEl, 'is-urgent'), 'timer enters urgent amber state under 90s');
  trackedJob.deadline = savedDeadline;

  // Arrival in destination system updates next step to dock prompt
  const prevSys = ctx.world.currentSystem;
  ctx.world.currentSystem = trackedJob.destSystem;
  stepHud(10);
  const stepEl = byClass('rw-contract-step', tracker)[0];
  assert.match(stepEl.textContent, /dock at /i, `in-system nextStep points pilot to dock: ${stepEl.textContent}`);
  ctx.world.currentSystem = prevSys;
  stepHud(10);
});

// ============================================================================
// 4. Galaxy Chart: station labels, active contract strip, SVG pins & hover
// ============================================================================

check('4.1 Galaxy Chart destination picker lists <System> — <Station> labels', () => {
  const destSelect = byId('rw-galaxy-dest');
  assert.ok(destSelect, '#rw-galaxy-dest present');
  const opts = destSelect.children || [];
  const verOpt = opts.find((o) => o.value === 'veridian');
  const redOpt = opts.find((o) => o.value === 'redmarch');
  assert.ok(verOpt, 'veridian option exists');
  assert.equal(verOpt.textContent, 'Veridian Reach — Veridian Spire');
  assert.ok(redOpt, 'redmarch option exists');
  assert.equal(redOpt.textContent, 'The Redmarch — Ledger Anchorage');
});

check('4.2 Galaxy Chart opens with Active Contracts strip, SVG diamond pins, and hover notes', () => {
  clearRoute(ctx);
  dom.dispatchKey('KeyM');
  stepHud(10);
  assert.equal(ctx.flags.chartOpen, true, 'Galaxy Chart opened');

  const chartRoot = byClass('rw-galaxy-chart')[0];
  const contractsSec = byClass('rw-galaxy-contracts', chartRoot)[0];
  assert.ok(contractsSec && contractsSec.hidden === false, 'Active Contracts strip visible');

  const rows = byClass('rw-galaxy-contract-row', contractsSec);
  assert.equal(rows.length, 2, `2 active contracts listed in chart (got ${rows.length})`);
  const rowText = [...dom.walkDom(rows[0])].map((n) => n.textContent || '').join(' ');
  assert.match(rowText, /\([^)]+\)/, `chart contract row shows <Station> (<System>): ${rowText}`);

  // SVG diamond halo + pin rendered for destination system
  const halos = byClass('rw-galaxy-contract-halo', chartRoot);
  const pins = byClass('rw-galaxy-contract-pin', chartRoot);
  assert.ok(halos.length >= 1, 'SVG contract halo rendered');
  assert.ok(pins.length >= 1, 'SVG contract pin rendered');
  const destSysId = acceptedPassenger.destSystem;
  assert.ok(halos.some((h) => h.getAttribute('data-system-id') === destSysId),
    `halo marks passenger destination ${destSysId}`);
  const destNode = byClass('rw-galaxy-node', chartRoot).find((n) => n.getAttribute('data-system-id') === destSysId);
  assert.ok(hasClass(destNode, 'is-contract-dest'), 'destination node carries .is-contract-dest');

  // One-click Plot button in chart strip plots route
  const rowPlotBtn = byClass('rw-galaxy-contract-plot', rows[0])[0];
  assert.ok(rowPlotBtn && !rowPlotBtn.disabled, 'chart contract Plot button enabled');
  rowPlotBtn.click();
  stepHud(5);
  assert.equal(ctx.world.nav?.status, 'plotted', 'chart contract Plot plotted route');
  assert.equal(rowPlotBtn.textContent, 'Plotted', 'chart contract Plot button updates to Plotted');

  // Hovering destination system displays station name + active contract without touching hover-prices
  const destHit = byClass('rw-galaxy-hit', chartRoot).find((n) => n.getAttribute('data-system-id') === destSysId);
  const svgEl = byClass('rw-galaxy-svg', chartRoot)[0];
  for (const fn of svgEl._listeners?.pointerover || []) fn({ type: 'pointerover', target: destHit });
  stepHud(5);
  const hoverName = byClass('rw-galaxy-hover-name', chartRoot)[0];
  const hoverJobs = byClass('rw-galaxy-hover-jobs', chartRoot)[0];
  const hoverPrices = byClass('rw-galaxy-hover-prices', chartRoot)[0];
  assert.equal(hoverName.textContent, formatSystemStation(destSysId));
  assert.ok(!hasClass(hoverJobs, 'is-hidden') && /Active contract/i.test(hoverJobs.textContent),
    `hover lists active contracts: ${hoverJobs.textContent}`);
  assert.ok(hoverPrices.textContent.length > 0, 'hover prices line preserved');

  // Faction filter keeps active contract destination anchored & visible
  const facSel = byId('rw-galaxy-filter-faction');
  facSel.value = 'lamplighter';
  for (const fn of facSel._listeners?.change || []) fn({ type: 'change', target: facSel });
  stepHud(5);
  assert.ok(!hasClass(destNode, 'is-filter-hidden'), 'contract destination stays visible under unrelated faction filter');
  facSel.value = '';
  for (const fn of facSel._listeners?.change || []) fn({ type: 'change', target: facSel });

  // Switching to System view hides Active Contracts strip cleanly
  const sysTab = byClass('rw-chart-viewtab', chartRoot).find((b) => b.getAttribute('data-view') === 'system');
  sysTab.click();
  stepHud(5);
  assert.ok(hasClass(contractsSec, 'is-view-hidden'), 'Active Contracts strip hidden in System view');

  // Switch back and test one-click Autopilot button on active contract row
  const galTab = byClass('rw-chart-viewtab', chartRoot).find((b) => b.getAttribute('data-view') === 'galaxy');
  galTab.click();
  stepHud(5);
  clearRoute(ctx);
  stepHud(5);
  ctx.flags.combat = false;
  const rowApBtn = byClass('rw-galaxy-contract-ap', rows[0])[0];
  assert.ok(rowApBtn && !rowApBtn.disabled, 'chart contract Autopilot button enabled');
  rowApBtn.click();
  stepHud(5);
  assert.equal(ctx.world.nav?.status, 'plotted', 'chart contract Autopilot plotted route');
  assert.equal(ctx.world.nav?.autopilot, true, 'chart contract Autopilot engaged autopilot');
  assert.equal(ctx.flags.chartOpen, false, 'chart closed upon engaging autopilot');
});

// ============================================================================
// 5. Architecture & security invariants
// ============================================================================

check('5.1 architecture invariants: WORLD_FIELDS, DOCK_KEY_SERVICES, textContent-only, boot pins', () => {
  assert.equal(WORLD_FIELDS.includes('trackedJobId'), false, 'no new top-level trackedJobId in WORLD_FIELDS');
  assert.equal(WORLD_FIELDS.includes('activeContracts'), false, 'no new top-level activeContracts in WORLD_FIELDS');
  assert.deepEqual([...DOCK_KEY_SERVICES], [
    'market', 'jobs', 'bar', 'feed', 'repair', 'outfitting', 'people', 'launch', 'epics', 'shipyard',
  ], 'DOCK_KEY_SERVICES untouched');

  const trackerSrc = readSrc('src/game/job-tracker.js');
  const hudSrc = readSrc('src/systems/hud.js');
  const chartSrc = readSrc('src/systems/galaxychart.js');
  assert.equal(trackerSrc.includes('innerHTML'), false, 'job-tracker has zero innerHTML');
  assert.equal(hudSrc.includes('innerHTML'), false, 'hud.js has zero innerHTML');
  assert.equal(chartSrc.includes('innerHTML'), false, 'galaxychart.js has zero innerHTML');
  assert.equal((hudSrc.match(/aria-live/g) || []).length, 4, 'hud.js keeps exact 4 aria-live occurrences');
  assert.equal(chartSrc.includes('preventDefault('), false, 'galaxychart.js has zero preventDefault(');
  assert.equal(chartSrc.includes('stopPropagation('), false, 'galaxychart.js has zero stopPropagation(');
  assert.equal(chartSrc.includes('mystery'), false, 'galaxychart.js has zero mystery token');
});

console.log(`\nALL ${checks} CHECKS PASSED (issue-466-active-contract-tracker-test)`);
process.exit(0);
