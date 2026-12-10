/**
 * Focused Regression Suite for Jobs Board Scrolling:
 * - Unchanged 1-second docked idle ticks skip redundant Jobs Board DOM rebuilds.
 * - Active wheel/scroll/pointerdown holds defer periodic and tickDeliveryJobs refreshes
 *   until interaction settles, without wedging after release.
 * - Legitimate same-view updates (countdown ticks, credits, Accept, Plot route) swap
 *   panel children in place while keeping `.station-panel` mounted, preserving
 *   `scrollTop` and `<details.jobs-policy>` open state.
 * - Navigating Back and re-entering Jobs Board resets `scrollTop` to 0.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/jobs-board-scroll-test.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { installDomStubs, bootGameSystems, seedBootRandom, makeTick } from './lib/boot-harness.mjs';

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

async function checkAsync(label, fn) {
  try {
    await fn();
    console.log(`ok ${label}`);
    passed++;
  } catch (err) {
    console.error(`FAIL ${label}:`, err?.message || err);
    failed++;
  }
}

check('station.js remains text-safe (zero innerHTML / insertAdjacentHTML)', () => {
  const src = readFileSync(new URL('../src/systems/station.js', import.meta.url), 'utf8');
  assert.equal(/\.innerHTML\b/.test(src), false, 'src/systems/station.js must not use innerHTML');
  assert.equal(/insertAdjacentHTML/.test(src), false, 'src/systems/station.js must not use insertAdjacentHTML');
});

seedBootRandom(20260471);
const dom = installDomStubs();
globalThis.window.location.search = '?agent=1';

const { ctx, systems } = await bootGameSystems({ dom });
const stationSys = systems.find(([name]) => name === 'station')?.[1];
assert.ok(stationSys && typeof stationSys.update === 'function', 'station system initialized');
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

// Dock at Toll Countinghouse (rich Jobs Board postings) or fallback to freehold.
const tollId = Object.keys(ctx.systems).find((k) => (ctx.systems[k]?.station?.name || '').includes('Toll')) || 'freehold';
if (ctx.flags.docked) ctx.stationDesk.undock();
if (ctx.world.currentSystem !== tollId) {
  ctx.world.currentSystem = tollId;
  ctx.emit('systemLoaded', { to: tollId });
  tick(2);
}
const stp = ctx.systems[tollId].station.position;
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
assert.equal(ctx.flags.docked, true, `docked at ${tollId}`);

// Open Jobs Board (Digit2)
dom.dispatchKey('Digit2');
tick(2);

const findByClass = (cls) => [...dom.walkDom(document.body)]
  .find((n) => typeof n.className === 'string' && n.className.split(/\s+/).includes(cls)) || null;

const findAllByClass = (cls) => [...dom.walkDom(document.body)]
  .filter((n) => typeof n.className === 'string' && n.className.split(/\s+/).includes(cls));

const fireWin = (type, event) => {
  for (const fn of dom.winListeners[type] ?? []) fn(event);
};

check('Jobs Board populates scrollable contract cards', () => {
  const panel = findByClass('station-panel');
  const cards = findAllByClass('job-card');
  assert.ok(panel, 'station-panel rendered');
  assert.ok(cards.length >= 10, `expected rich Jobs Board postings (>= 10), got ${cards.length}`);
});

check('1-second docked idle ticks skip redundant rebuilds and preserve Jobs Board DOM + scrollTop', () => {
  const panelBefore = findByClass('station-panel');
  assert.ok(panelBefore);
  panelBefore.scrollTop = 1480;

  // Let the initial 10m -> 9m tick (from tick(2) advancing world.time past exact 600s deadlines) settle once;
  // even across that genuine countdown update, the outer panel stays mounted and scrollTop is preserved.
  stationSys.update(1.1);
  assert.equal(findByClass('station-panel'), panelBefore, 'outer station-panel preserved across initial minute rollover');
  assert.equal(panelBefore.scrollTop, 1480, 'scrollTop preserved across initial minute rollover');

  const cardsBefore = findAllByClass('job-card');
  assert.ok(cardsBefore.length >= 10);

  // Advance >3.5 simulated seconds across multiple 1s refresh cycles without changing board content.
  for (let i = 0; i < 18; i++) {
    stationSys.update(0.2);
  }

  const panelAfter = findByClass('station-panel');
  const cardsAfter = findAllByClass('job-card');
  assert.equal(panelAfter, panelBefore, 'outer station-panel DOM node preserved');
  assert.equal(cardsAfter[0], cardsBefore[0], 'first job card DOM node preserved (zero redundant teardown)');
  assert.equal(cardsAfter[cardsAfter.length - 1], cardsBefore[cardsBefore.length - 1], 'last job card DOM node preserved');
  assert.equal(panelAfter.scrollTop, 1480, 'scrollTop untouched across idle 1s ticks');
});

await checkAsync('active wheel/scroll hold defers live updates until idle, then updates in place preserving panel, scrollTop, and policy disclosure', async () => {
  const panelBefore = findByClass('station-panel');
  const firstCardBefore = findAllByClass('job-card')[0];
  const policyBefore = findByClass('jobs-policy');
  assert.ok(panelBefore && firstCardBefore && policyBefore);

  panelBefore.scrollTop = 1920;
  policyBefore.open = true;

  // Simulate active wheel + scroll activity inside the Jobs Board panel.
  fireWin('wheel', { target: firstCardBefore, deltaY: 160 });
  fireWin('scroll', { target: panelBefore });

  // External change while scrolling (credits + short countdown job < 120s).
  const creditsBefore = ctx.world.credits;
  ctx.world.credits = creditsBefore + 777;
  const timedJob = ctx.world.jobs.find((j) => j && j.state === 'offered' && Number.isFinite(j.deadline) && j.originSystem === tollId);
  if (timedJob) timedJob.deadline = ctx.world.time + 55;

  for (let i = 0; i < 6; i++) {
    stationSys.update(0.2); // 1.2s simulated, < 50ms wall clock
  }
  assert.equal(findAllByClass('job-card')[0], firstCardBefore, 'DOM rebuild deferred while wheel/scroll hold is active');

  // Wait past the 600ms scroll hold grace window, then advance one frame.
  await new Promise((r) => setTimeout(r, 680));
  stationSys.update(1 / 60);

  const panelAfter = findByClass('station-panel');
  const firstCardAfter = findAllByClass('job-card')[0];
  const policyAfter = findByClass('jobs-policy');
  const creditsLine = findByClass('station-credits');
  assert.equal(panelAfter, panelBefore, 'outer station-panel DOM node stays mounted across live update');
  assert.notEqual(firstCardAfter, firstCardBefore, 'deferred content update applied once scroll settled');
  assert.ok((creditsLine?.textContent || '').includes(String(creditsBefore + 777)), 'updated credits rendered');
  assert.equal(panelAfter.scrollTop, 1920, 'scrollTop preserved across in-place Jobs Board update');
  assert.equal(policyAfter?.open, true, '<details.jobs-policy> open state preserved across in-place update');
});

check('pointerdown hold (scrollbar drag / button press) defers refresh and releases cleanly on pointerup and pointermove(buttons===0)', () => {
  const panelBefore = findByClass('station-panel');
  const cardBefore = findAllByClass('job-card')[0];
  panelBefore.scrollTop = 1650;

  // Hold pointerdown on panel (like dragging the scrollbar thumb)
  fireWin('pointerdown', { pointerId: 7, target: panelBefore });
  ctx.world.credits += 123;
  stationSys.update(1.1);
  assert.equal(findAllByClass('job-card')[0], cardBefore, 'refresh deferred while pointerdown is held on Jobs Board');

  // Even if native scrollbar swallows pointerup, pointermove with buttons === 0 clears the hold.
  fireWin('pointermove', { pointerId: 7, buttons: 0, target: panelBefore });
  stationSys.update(1 / 60);
  assert.equal(findByClass('station-panel'), panelBefore, 'panel stays mounted after release');
  assert.notEqual(findAllByClass('job-card')[0], cardBefore, 'deferred update resumes immediately after release');
  assert.equal(panelBefore.scrollTop, 1650, 'scrollTop preserved after pointer hold release');
});

check('accepting a lower-board job and clicking Plot route keep panel mounted and preserve scrollTop; Back + re-open resets to 0', () => {
  const panelBefore = findByClass('station-panel');
  panelBefore.scrollTop = 2250;

  const cards = findAllByClass('job-card');
  let targetBtn = null;
  for (let i = cards.length - 1; i >= 0; i--) {
    const acceptBtn = [...dom.walkDom(cards[i])]
      .find((n) => n.tagName === 'BUTTON' && /^Accept \(\d+\)$/.test(n.textContent || ''));
    if (acceptBtn) {
      targetBtn = acceptBtn;
      break;
    }
  }
  assert.ok(targetBtn, 'found lower-board Accept button');
  targetBtn.click();

  const panelAfterAccept = findByClass('station-panel');
  assert.equal(panelAfterAccept, panelBefore, 'outer station-panel stays mounted when accepting a lower-board job');
  assert.equal(panelAfterAccept.scrollTop, 2250, 'scrollTop stays at lower board after accepting a job');

  // If a Plot route button rendered for the accepted job, clicking it also preserves panel & scrollTop.
  const plotBtn = [...dom.walkDom(panelAfterAccept)]
    .find((n) => n.tagName === 'BUTTON' && n.getAttribute?.('data-job-plot'));
  if (plotBtn) {
    plotBtn.click();
    assert.equal(findByClass('station-panel'), panelBefore, 'panel stays mounted on Plot route click');
    assert.equal(findByClass('station-panel').scrollTop, 2250, 'scrollTop preserved on Plot route click');
  }

  // Navigate Back (Esc) then re-enter Jobs Board (Digit2): scrollTop resets to 0.
  dom.dispatchKey('Escape');
  tick(1);
  dom.dispatchKey('Digit2');
  tick(1);
  const freshPanel = findByClass('station-panel');
  assert.ok(freshPanel, 'Jobs Board re-opened');
  assert.equal(freshPanel.scrollTop || 0, 0, 're-entering Jobs Board from Dock Home resets scrollTop to 0');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
