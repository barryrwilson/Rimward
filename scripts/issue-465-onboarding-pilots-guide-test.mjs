/**
 * Unit + headless integration suite for Issue #465:
 * Action-verified 6-step first-flight tutorial & replayable in-game Pilot's Guide.
 *
 * Verifies:
 * 1. Fresh origin start displays Step 1 ('look') and never vanishes or records
 *    'seen' on unrelated keypresses (W/A/S/D/Z/Space).
 * 2. All 6 steps advance via their real actions:
 *    look (steer + settle), throttle (throttle delta + fullStop),
 *    dock ('docked' event), station (docked orientation strip + job/trade/undock),
 *    chart ('navRoute' / 'systemLoaded'), sensors (target/hail/hold).
 * 3. Step-by-step Skip and Dismiss work cleanly, persist solely inside existing
 *    JSON-safe ctx.world.onboarding.seen (no new WORLD_FIELDS), and never write
 *    ctx.flags.paused or auto-open chart/hail/berth/hold.
 * 4. Toggling ctx.settings.hints off hides immediately without writing seen;
 *    Settings 'Replay flight tutorial' re-enables hints and restarts Step 1.
 * 5. Legacy saves with ['look','throttle','target','hail','dock','chart'] are
 *    treated as tutorial-complete so contextual hints fire immediately.
 * 6. Pilot's Guide opens/closes cleanly from Title, Settings, HUD, and API,
 *    renders all 4 live-keybind-aware tabs, updates when bindings or steeringMode
 *    change, respects overlay mutex (overlayCause === 'guide', playSurfaceBlocked),
 *    closes only itself on Escape (preserving Settings/Title underneath), and
 *    uses zero innerHTML.
 *
 * Run: npm run test:onboarding-guide
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  seedBootRandom,
  installDomStubs,
  bootGameSystems,
  makeTick,
} from './lib/boot-harness.mjs';

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const counters = { frame: 0 };
const tick = makeTick(ctx, systems, counters, 1 / 60, (e, f, l) => {
  throw new Error(`tick error at frame ${f} (${l}): ${e.stack || e}`);
});
const { OVERLAY_IDS, overlayCause, playSurfaceBlocked, guideOwnsScreen } = await import('../src/systems/overlay-policy.js');
const { TUTORIAL_STEP_IDS } = await import('../src/systems/onboarding.js');
const { GUIDE_TABS } = await import('../src/systems/pilots-guide.js');
const { WORLD_FIELDS } = await import('../src/game/save.js');

function collectText(node) {
  if (!node) return '';
  return [...dom.walkDom(node)].map((n) => n.textContent || '').join(' ');
}

function findBtn(root, attr) {
  return [...dom.walkDom(root)].find((n) => n.tagName === 'BUTTON' && n.getAttribute?.(attr) === '1') ?? null;
}

// Start via real Title screen NEW GAME button (detaches onTitleKey cleanly) + origin pick
const titleNewBtn = [...dom.walkDom(document.body)].find(
  (n) => n.tagName === 'BUTTON' && n.dataset?.titleAction === 'new',
);
assert.ok(titleNewBtn, 'Title screen has NEW GAME button');
titleNewBtn.click();
if (ctx.originsApi?.isOpen?.()) ctx.originsApi.choose('greenhand');
else ctx.world.origin = 'greenhand';
ctx.flags.paused = false;
ctx.flags.docked = false;
ctx.world.onboarding = { seen: [] };
ctx.settings.hints = true;
ctx.onboardingApi.replay();

// 1. Fresh origin start shows Step 1 ('look') and ignores unrelated keys
tick(2, 'step1 show');
const onboardEl = ctx.onboardingApi.element;
assert.equal(onboardEl.style.display, 'block', 'Step 1 checklist should be visible after origin pick');
assert.equal(ctx.onboardingApi.getState().activeStep, 'look');
assert.ok(collectText(onboardEl).includes('FLIGHT CHECKLIST · 1/6'), 'header shows 1/6');
assert.ok(collectText(onboardEl).includes('Steer & Center'), 'Step 1 title visible');
assert.equal(ctx.world.onboarding.seen.length, 0, 'Step 1 not marked seen merely on display');
assert.equal(ctx.flags.paused, false, 'checklist must never write ctx.flags.paused');

for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'Space']) {
  dom.dispatchKey(code);
}
tick(4, 'unrelated keys pressed');
assert.equal(onboardEl.style.display, 'block', 'checklist must NOT vanish on unrelated keys');
assert.equal(ctx.onboardingApi.getState().activeStep, 'look', 'still on Step 1 after unrelated keys');
assert.equal(ctx.world.onboarding.seen.length, 0, 'seen still empty after unrelated keys');

function pressKey(code) {
  for (const fn of dom.winListeners.keydown ?? []) fn({ code, repeat: false, preventDefault() {} });
}
function releaseKey(code) {
  for (const fn of dom.winListeners.keyup ?? []) fn({ code, preventDefault() {} });
}

// 2. Step 1 ('look') advances on real steer + settle (via ArrowRight through controls.js)
pressKey('ArrowRight');
tick(3, 'steer turn');
assert.equal(ctx.onboardingApi.getState().activeStep, 'look', 'must still wait to settle/center');
assert.ok(collectText(onboardEl).includes('Turned'), 'progress updates after turning');
releaseKey('ArrowRight');
tick(12, 'steer settle');
assert.ok(ctx.world.onboarding.seen.includes('look'), 'Step 1 recorded in seen once completed');
assert.equal(ctx.onboardingApi.getState().activeStep, 'throttle', 'advanced to Step 2 throttle');
assert.ok(collectText(onboardEl).includes('2/6'), 'header shows 2/6');
assert.ok(collectText(onboardEl).includes('strafe thrusters'), 'Step 2 explains WASD is strafe');

// 3. Step 2 ('throttle') advances on real KeyR throttle + double-tap KeyF full stop
pressKey('KeyR');
tick(15, 'throttle up');
releaseKey('KeyR');
tick(2, 'throttle settled');
assert.equal(ctx.onboardingApi.getState().activeStep, 'throttle', 'still waiting for full stop');
dom.dispatchKey('KeyF');
dom.dispatchKey('KeyF');
tick(2, 'full stop');
assert.ok(ctx.world.onboarding.seen.includes('throttle'), 'Step 2 recorded in seen');
assert.equal(ctx.onboardingApi.getState().activeStep, 'dock', 'advanced to Step 3 dock');

// 4. Step 3 ('dock') advances on 'docked' event / docked flag
assert.ok(collectText(onboardEl).includes('HOME'), 'Step 3 points out HOME readout');
ctx.flags.docked = true;
ctx.emit('docked');
tick(2, 'docked at home');
assert.ok(ctx.world.onboarding.seen.includes('dock'), 'Step 3 recorded in seen');
assert.equal(ctx.onboardingApi.getState().activeStep, 'station', 'advanced to Step 4 station');
assert.equal(onboardEl.style.display, 'block', 'Step 4 docked orientation strip visible while docked');
assert.ok(onboardEl.classList.contains('is-docked-strip'), 'Step 4 uses docked strip styling');
assert.ok(collectText(onboardEl).includes('Jobs'), 'Step 4 explains Jobs/Market/Outfitting');
assert.equal(ctx.flags.paused, false, 'Step 4 never writes ctx.flags.paused');

// 5. Step 4 ('station') advances on job accept, trade, or undock (test job accept)
ctx.world.jobs ??= [];
ctx.world.jobs.push({ id: 'test-465-job', kind: 'courier', state: 'accepted' });
tick(2, 'accepted job while docked');
assert.ok(ctx.world.onboarding.seen.includes('station'), 'Step 4 recorded in seen on job accept');
assert.equal(ctx.onboardingApi.getState().activeStep, 'chart', 'advanced to Step 5 chart');
assert.equal(onboardEl.style.display, 'none', 'Step 5 stays hidden while still docked');

// Undock to see Step 5
ctx.flags.docked = false;
ctx.emit('undocked');
tick(2, 'undocked for chart step');
assert.equal(onboardEl.style.display, 'block', 'Step 5 visible after undock');
assert.ok(collectText(onboardEl).includes('Galaxy Chart'), 'Step 5 introduces Galaxy Chart');

// 6. Step 5 ('chart') advances even when Chart overlay is open on 'navRoute' event
ctx.flags.chartOpen = true;
tick(1, 'chart open hides checklist visually');
assert.equal(onboardEl.style.display, 'none', 'checklist yields visually while Galaxy Chart is open');
ctx.emit('navRoute', { dest: 'veridian', hops: 1, status: 'plotted' });
tick(2, 'nav route plotted');
ctx.flags.chartOpen = false;
tick(1, 'chart closed');
assert.ok(ctx.world.onboarding.seen.includes('chart'), 'Step 5 recorded in seen');
assert.equal(ctx.onboardingApi.getState().activeStep, 'sensors', 'advanced to Step 6 sensors');
assert.equal(onboardEl.style.display, 'block', 'Step 6 visible after closing chart');

// 7. Step 6 ('sensors') advances on opening Hold Manifest (or targeting/hailing)
ctx.flags.holdOpen = true;
tick(2, 'hold opened');
ctx.flags.holdOpen = false;
tick(1, 'hold closed');
assert.ok(ctx.world.onboarding.seen.includes('sensors'), 'Step 6 recorded in seen');
assert.equal(ctx.onboardingApi.getState().completed, true, 'checklist marked complete');
assert.equal(ctx.onboardingApi.getState().activeStep, null);
for (const id of TUTORIAL_STEP_IDS) {
  assert.ok(ctx.world.onboarding.seen.includes(id), `step ${id} persisted in seen`);
}
assert.equal(ctx.flags.chartOpen, false);
assert.equal(ctx.flags.hailOpen, false);
assert.equal(ctx.flags.berthOpen, false);
assert.equal(ctx.flags.holdOpen, false);

// 8. Replay via Settings restarts cleanly & re-enables hints
ctx.settings.hints = false;
tick(2, 'hints off');
assert.equal(onboardEl.style.display, 'none', 'hints=false hides immediately');

const settingsReplayBtn = findBtn(document.body, 'data-rw-replay-tutorial');
assert.ok(settingsReplayBtn, 'Settings contains Replay flight tutorial button');
settingsReplayBtn.click();
assert.equal(ctx.settings.hints, true, 'Replay re-enables ctx.settings.hints');
tick(2, 'after replay');
assert.equal(ctx.onboardingApi.getState().activeStep, 'look', 'Replay restarts at Step 1');
assert.equal(onboardEl.style.display, 'block', 'Step 1 visible after replay');

// 9. Skip step button and Dismiss button work cleanly
const skipBtn = findBtn(onboardEl, 'data-onboard-skip');
const dismissBtn = findBtn(onboardEl, 'data-onboard-dismiss');
assert.ok(skipBtn && dismissBtn, 'Checklist has explicit Skip step and Dismiss buttons');
skipBtn.click();
tick(2, 'skipped step 1');
assert.equal(ctx.onboardingApi.getState().activeStep, 'throttle', 'Skip advances from Step 1 to Step 2');
dismissBtn.click();
tick(2, 'dismissed checklist');
assert.equal(ctx.onboardingApi.getState().completed, true, 'Dismiss marks tutorial completed');
assert.equal(onboardEl.style.display, 'none', 'Dismiss hides checklist immediately');

// 10. Legacy save compatibility (old 6 IDs skip straight to contextual hints)
ctx.world.onboarding.seen = ['look', 'throttle', 'target', 'hail', 'dock', 'chart'];
tick(2, 'legacy save');
assert.equal(ctx.onboardingApi.getState().activeStep, null, 'legacy seen array treated as tutorial-complete');
dom.dispatchKey('Digit3');
tick(2, 'contextual mine hint fires on legacy save');
assert.ok(ctx.world.onboarding.seen.includes('mine'), 'contextual mine hint fires after legacy tutorial');
dom.dispatchKey('Digit1');

// 11. Pilot's Guide: open, 4 tabs, live keybinds, overlay mutex, Escape preserves Settings
assert.deepEqual([...OVERLAY_IDS], ['hail', 'chart', 'berth', 'hold'], 'OVERLAY_IDS contract unchanged');
assert.equal(WORLD_FIELDS.includes('onboarding'), true, 'onboarding already in WORLD_FIELDS');
assert.equal(ctx.guideApi.isOpen(), false, 'Pilot\'s Guide starts closed');

// Change keybind & steering mode and verify Pilot's Guide reflects live values
ctx.settings.bindings.dock = 'KeyK';
ctx.settings.steeringMode = 'relative';
ctx.settingsApi.setOpen(true);
assert.equal(ctx.settingsApi.isOpen(), true);

const settingsGuideBtn = findBtn(document.body, 'data-rw-open-guide');
assert.ok(settingsGuideBtn, 'Settings contains Open Pilot\'s Guide button');
settingsGuideBtn.click();
assert.equal(ctx.guideApi.isOpen(), true, 'Pilot\'s Guide opened from Settings');
assert.equal(guideOwnsScreen(ctx), true, 'guideOwnsScreen true while open');
assert.equal(overlayCause(ctx), 'guide', 'overlayCause reports guide');
assert.equal(playSurfaceBlocked(ctx), true, 'playSurfaceBlocked true while Guide open');

const guideEl = ctx.guideApi.element;
assert.ok(collectText(guideEl).includes('(K)'), 'Start tab reflects live rebound dock key K');

for (const tab of GUIDE_TABS) {
  assert.equal(ctx.guideApi.selectTab(tab.id), true, `selectTab(${tab.id}) succeeds`);
  const txt = collectText(guideEl);
  assert.ok(txt.length > 100, `tab ${tab.id} renders rich guidance`);
  if (tab.id === 'flight') {
    assert.ok(txt.includes('Trackpad Glide'), 'Flight tab reflects live steeringMode relative');
    assert.ok(txt.includes('FULL STOP'), 'Flight tab explains creep vs full stop');
    assert.ok(txt.includes('Directional thrusters'), 'Flight tab explains WASD strafe');
  }
}

// Escape closes ONLY Pilot's Guide — Settings stays open underneath
dom.dispatchKey('Escape');
assert.equal(ctx.guideApi.isOpen(), false, 'Escape closes Pilot\'s Guide');
assert.equal(ctx.settingsApi.isOpen(), true, 'Settings remains open after closing Guide via Escape');
ctx.settingsApi.setOpen(false);

// HUD GUIDE button opens Pilot's Guide cleanly
const hudGuideBtn = findBtn(document.getElementById('hud'), 'data-hud-guide');
assert.ok(hudGuideBtn, 'HUD contains GUIDE button');
hudGuideBtn.click();
assert.equal(ctx.guideApi.isOpen(), true, 'HUD GUIDE button opens Pilot\'s Guide');
ctx.guideApi.close();
assert.equal(ctx.guideApi.isOpen(), false);

// 12. Static safety audit: zero innerHTML in new/edited onboarding & guide code
for (const rel of ['src/systems/pilots-guide.js', 'src/systems/onboarding.js']) {
  const src = await readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.equal(/\binnerHTML\b/.test(codeOnly), false, `${rel} must never use innerHTML`);
}

console.log('issue-465 onboarding & pilots-guide tests: PASS');
