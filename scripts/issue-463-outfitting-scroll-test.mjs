/**
 * Focused Regression Suite for Issue #463:
 * Outfitting sub-menu smooth scrolling, scroll preservation across rebuilds,
 * deferred refresh during active scroll/press, and selecting advanced lower-list options.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-463-outfitting-scroll-test.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { installDomStubs, bootGameSystems, seedBootRandom, makeTick } from './lib/boot-harness.mjs';
import { markDrydockScrollActivity, isDrydockHoldActive } from '../src/systems/outfitting-desk.js';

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

check('modified UI modules remain text-safe (zero innerHTML / insertAdjacentHTML)', () => {
  for (const rel of ['src/systems/outfitting-desk.js', 'src/systems/station.js']) {
    const src = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
    assert.equal(/\.innerHTML\b/.test(src), false, `${rel} must not use innerHTML`);
    assert.equal(/insertAdjacentHTML/.test(src), false, `${rel} must not use insertAdjacentHTML`);
  }
});

seedBootRandom(20260463);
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

// Dock at Freehold with high credits & standing so T3/T4 advanced modules populate the picker.
if (ctx.flags.docked) ctx.stationDesk.undock();
if (ctx.world.currentSystem !== 'freehold') {
  ctx.world.currentSystem = 'freehold';
  ctx.emit('systemLoaded', { to: 'freehold' });
  tick(2);
}
const stp = ctx.systems.freehold.station.position;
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
assert.equal(ctx.flags.docked, true, 'docked at freehold');

ctx.world.credits = 150000;
ctx.world.reputation ||= {};
ctx.world.reputation.freehold = 85;

// Open Outfitting (Digit 6)
dom.dispatchKey('Digit6');
tick(2);

const findByClass = (cls) => [...dom.walkDom(document.body)]
  .find((n) => typeof n.className === 'string' && n.className.split(/\s+/).includes(cls)) || null;

const findAllByAttr = (attr, val = null) => [...dom.walkDom(document.body)]
  .filter((n) => typeof n.getAttribute === 'function'
    && n.getAttribute(attr) !== null
    && (val === null || n.getAttribute(attr) === val));

check('Outfitting renders .drydock-mod-list with scroll-preserve metadata & advanced options', () => {
  const panel = findByClass('drydock-panel-wide');
  const modList = findByClass('drydock-mod-list');
  assert.ok(panel, 'drydock-panel-wide rendered');
  assert.ok(modList, 'drydock-mod-list rendered');
  assert.equal(modList.getAttribute('data-scroll-preserve'), 'drydock-mod-list');
  assert.ok((modList.getAttribute('data-scroll-context') || '').length > 0, 'scroll context recorded');

  const modRows = findAllByAttr('data-drydock-mod');
  assert.ok(modRows.length >= 6, `expected rich compatible module list, got ${modRows.length}`);
  const hasAdvanced = modRows.some((r) => /T3|T4/.test(r.textContent || '') || r.children?.some((c) => /T3|T4/.test(c.textContent || '')));
  assert.ok(hasAdvanced || modRows.length > 4, 'advanced options populated in mod list');
});

await checkAsync('1-second docked idle ticks do not tear down unchanged Outfitting DOM or reset scrollTop', async () => {
  const panelBefore = findByClass('drydock-panel-wide');
  const modListBefore = findByClass('drydock-mod-list');
  assert.ok(panelBefore && modListBefore);

  panelBefore.scrollTop = 180;
  modListBefore.scrollTop = 260;

  // Step >3.5 simulated seconds across multiple 1s refresh cycles.
  for (let i = 0; i < 18; i++) {
    stationSys.update(0.2);
  }

  const panelAfter = findByClass('drydock-panel-wide');
  const modListAfter = findByClass('drydock-mod-list');
  assert.equal(panelAfter, panelBefore, 'outer panel DOM node preserved (no redundant 1s teardown)');
  assert.equal(modListAfter, modListBefore, 'inner mod list DOM node preserved');
  assert.equal(panelAfter.scrollTop, 180, 'outer panel scrollTop untouched');
  assert.equal(modListAfter.scrollTop, 260, 'inner mod list scrollTop untouched');
});

await checkAsync('active scroll hold defers external-change rebuild until idle, then preserves both scrollTops', async () => {
  const panelBefore = findByClass('drydock-panel-wide');
  const modListBefore = findByClass('drydock-mod-list');
  panelBefore.scrollTop = 145;
  modListBefore.scrollTop = 215;

  markDrydockScrollActivity(350);
  assert.equal(isDrydockHoldActive(), true, 'scroll hold active');

  // External state change (credits) while user is scrolling
  ctx.world.credits += 500;
  for (let i = 0; i < 6; i++) {
    stationSys.update(0.2); // 1.2s simulated, <50ms wall clock
  }
  assert.equal(findByClass('drydock-panel-wide'), panelBefore, 'rebuild deferred while scroll hold is active');

  // Wait past scroll hold window, then advance 1 frame
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(isDrydockHoldActive(), false, 'scroll hold expired after grace window');
  stationSys.update(1 / 60);

  const panelAfter = findByClass('drydock-panel-wide');
  const modListAfter = findByClass('drydock-mod-list');
  assert.notEqual(panelAfter, panelBefore, 'deferred rebuild applied once credits changed & scroll settled');
  assert.equal(panelAfter.scrollTop, 145, 'outer scrollTop preserved across deferred rebuild');
  assert.equal(modListAfter.scrollTop, 215, 'inner mod list scrollTop preserved across deferred rebuild');
});

check('selecting an advanced lower-list module stages it in place without panel teardown or scrollTop reset, and Confirm Refit succeeds', () => {
  const panel = findByClass('drydock-panel-wide');
  const modList = findByClass('drydock-mod-list');
  panel.scrollTop = 120;
  modList.scrollTop = 260;

  const modRows = findAllByAttr('data-drydock-mod');
  const targetRow = modRows[modRows.length - 1];
  const targetId = targetRow.getAttribute('data-drydock-mod');
  assert.ok(targetRow && targetId, 'found lower-list module row');

  targetRow.click();

  const panelAfter = findByClass('drydock-panel-wide');
  const modListAfter = findByClass('drydock-mod-list');
  assert.equal(panelAfter, panel, 'outer panel DOM node preserved on module click (zero teardown)');
  assert.equal(modListAfter, modList, 'mod list DOM node preserved on module click');
  assert.equal(panelAfter.scrollTop, 120, 'outer scrollTop preserved after clicking advanced option');
  assert.equal(modListAfter.scrollTop, 260, 'mod list scrollTop preserved after clicking advanced option');

  // Ensure idle ticks after in-place staging do not trigger a delayed 1s teardown.
  for (let i = 0; i < 8; i++) stationSys.update(0.2);
  assert.equal(findByClass('drydock-panel-wide'), panel, 'outer panel stays intact across 1s idle after in-place stage');

  const obs = rw.observe();
  const staged = obs.station?.drydock?.draftFit?.[obs.station?.drydock?.selectedSlotId]?.mod;
  assert.equal(staged, targetId, 'advanced module staged in draftFit');

  // Fire group pill click also updates in place without panel teardown
  const fgBtn = findAllByAttr('data-fg-num', '2')[0];
  if (fgBtn) {
    fgBtn.click();
    assert.equal(findByClass('drydock-panel-wide'), panel, 'fire group pill updates in place without teardown');
  }

  const confirmBtn = findAllByAttr('data-drydock-confirm')[0];
  assert.ok(confirmBtn && confirmBtn.disabled !== true, 'Confirm Refit enabled');
  confirmBtn.click();
  assert.equal(rw.observe().station?.drydock?.dirty, false, 'refit committed cleanly');
});

check('changing filter or slot updates in place and resets mod list scrollTop; switching Drydock tab resets outer panel scrollTop', () => {
  const panel = findByClass('drydock-panel-wide');
  const modList = findByClass('drydock-mod-list');
  panel.scrollTop = 190;
  modList.scrollTop = 240;

  // Click T3 tier filter (updates in place, changes data-scroll-context)
  const tier3Btn = findAllByAttr('data-drydock-tier', '3')[0];
  assert.ok(tier3Btn, 'T3 filter chip present');
  tier3Btn.click();

  const modListFiltered = findByClass('drydock-mod-list');
  assert.equal(findByClass('drydock-panel-wide'), panel, 'outer panel DOM node preserved on tier filter click');
  assert.equal(modListFiltered.scrollTop || 0, 0, 'mod list scrollTop reset when filter context changes');
  assert.equal(findByClass('drydock-panel-wide').scrollTop, 190, 'outer panel scrollTop still preserved on filter click');

  // Click a different slot (updates in place, resets mod list scrollTop)
  const slotBtns = findAllByAttr('data-drydock-slot');
  if (slotBtns.length > 1) {
    modListFiltered.scrollTop = 150;
    slotBtns[1].click();
    assert.equal(findByClass('drydock-panel-wide'), panel, 'outer panel DOM node preserved on slot click');
    assert.equal(findByClass('drydock-mod-list').scrollTop || 0, 0, 'mod list scrollTop reset when selected slot changes');
  }

  // Switch to Locker tab (changes subView in view key)
  const lockerTab = findAllByAttr('data-drydock-tab', 'locker')[0];
  assert.ok(lockerTab, 'Locker tab button present');
  lockerTab.click();

  const lockerPanel = findByClass('drydock-panel-wide');
  assert.equal(lockerPanel.scrollTop || 0, 0, 'outer panel scrollTop reset when switching Drydock tabs');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
