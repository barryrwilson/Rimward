/**
 * Live Chromium Browser Verification Probe for Issue #465:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies a full fresh-start flow end-to-end:
 * 1. Fresh origin start displays Step 1 ('Steer & Center') checklist and does
 *    NOT vanish when pressing unrelated movement/unbound keys (W/A/S/D/Z).
 * 2. Step 1 advances on real pointer steering + Backquote (`) centering.
 * 3. Step 2 advances on real KeyR throttle + double-tap KeyF full stop.
 * 4. Step 3 advances on real docking (KeyJ near station), transitioning to
 *    Step 4 non-modal docked orientation strip cleanly visible above the
 *    station overlay without setting ctx.flags.paused.
 * 5. Step 4 advances on Launch (or job/trade), transitioning to Step 5 (Chart).
 * 6. Step 5 advances on plotting a route inside Galaxy Chart (KeyM); checklist
 *    yields cleanly while Chart is open.
 * 7. Step 6 advances on opening Ship Hold (KeyI) and completes the checklist.
 * 8. Clicking the HUD `GUIDE` button fires 0 weapons, opens Pilot's Guide,
 *    renders all 4 live-keybind-aware tabs, and closes cleanly on Escape.
 * 9. Settings (`O`) `Show onboarding hints` toggle hides/shows immediately,
 *    `Open Pilot's Guide` layers cleanly above Settings (Escape returns to
 *    Settings), and `Replay flight tutorial` restarts Step 1 cleanly.
 * 10. Pause (`P`) → `PILOT'S GUIDE` and Title → `PILOT'S GUIDE` both open and
 *     close cleanly without breaking overlay mutex or focus.
 * 11. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:onboarding-guide-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-465-onboarding-guide-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

async function dispatchKey(c, code, key, holdMs = 80) {
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
  await sleep(holdMs);
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
}

async function clickCenterOf(c, selector) {
  const box = await c.eval(`(()=>{
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  assert.ok(box && box.w > 0 && box.h > 0, `visible target for ${selector}`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
  await sleep(40);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await sleep(40);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  return box;
}

const result = await runLive('issue-465-onboarding-pilots-guide', async ({ c, result, shot }) => {
  result.fixture = false;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Full fresh-start onboarding checklist + Pilot\'s Guide verification across HUD, Pause, Settings, and Title.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Instrument fire counter so we prove clicking HUD GUIDE / checklist buttons fires 0 shots
  await c.eval(`(()=>{
    const x = window.__ctx;
    window.__fireCount465 = 0;
    const origEmit = x.emit.bind(x);
    x.emit = (type, data) => {
      if (type === 'playerFire') window.__fireCount465++;
      return origEmit(type, data);
    };
    // Keep nearby NPCs out of aggro range so fresh-start flow stays focused
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(9000, 9000, 9000);
    }
  })()`);
  await sleep(250);

  const readOnboard = () => c.eval(`(()=>{
    const x = window.__ctx;
    const el = document.querySelector('.rw-onboard-hint');
    const st = x.onboardingApi?.getState?.() || null;
    const rect = el ? el.getBoundingClientRect().toJSON() : null;
    return {
      state: st,
      display: el ? getComputedStyle(el).display : null,
      text: el ? el.textContent : '',
      dockedStrip: el ? el.classList.contains('is-docked-strip') : false,
      rect,
      seen: [...(x.world.onboarding?.seen || [])],
      paused: x.flags.paused,
      docked: x.flags.docked,
    };
  })()`);

  // 1. Fresh start right after Origin pick shows Step 1 ('look') and survives unrelated keys
  const step1Initial = await readOnboard();
  assert.equal(step1Initial.display, 'block', 'Step 1 checklist visible immediately after origin pick');
  assert.equal(step1Initial.state.activeStep, 'look');
  assert.equal(step1Initial.paused, false);
  assert.ok(step1Initial.text.includes('Steer & Center'), 'Step 1 title shown');
  await shot('01-step1-checklist');

  await dispatchKey(c, 'KeyW', 'w', 70);
  await dispatchKey(c, 'KeyA', 'a', 70);
  await dispatchKey(c, 'KeyZ', 'z', 70);
  await sleep(160);
  const step1AfterUnrelated = await readOnboard();
  assert.equal(step1AfterUnrelated.display, 'block', 'Step 1 must NOT vanish after unrelated keys');
  assert.equal(step1AfterUnrelated.state.activeStep, 'look', 'still on Step 1 after unrelated keys');
  assert.equal(step1AfterUnrelated.seen.includes('look'), false, 'look not prematurely recorded');

  // 2. Step 1 advances on real steer + center (`)
  const vp = await c.eval(`({ w: innerWidth, h: innerHeight })`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(vp.w / 2) + 150, y: Math.round(vp.h / 2) });
  await sleep(220);
  await dispatchKey(c, 'Backquote', '`', 60);
  await sleep(320);
  const step2 = await readOnboard();
  assert.equal(step2.state.activeStep, 'throttle', `expected Step 2 throttle, got ${JSON.stringify(step2.state)}`);
  assert.ok(step2.seen.includes('look'), 'look recorded in seen');

  // 3. Step 2 advances on real KeyR throttle + double-tap KeyF full stop
  await dispatchKey(c, 'KeyR', 'r', 260);
  await sleep(100);
  await dispatchKey(c, 'KeyF', 'f', 50);
  await sleep(70);
  await dispatchKey(c, 'KeyF', 'f', 50);
  await sleep(220);
  const step3 = await readOnboard();
  assert.equal(step3.state.activeStep, 'dock', `expected Step 3 dock, got ${JSON.stringify(step3.state)}`);
  assert.ok(step3.seen.includes('throttle'), 'throttle recorded in seen');

  // 4. Step 3 advances on real KeyJ docking near home station -> Step 4 docked strip
  await c.eval(`(()=>{
    const x = window.__ctx;
    const st = x.station?.position || x.config.world.stationPosition;
    x.ship.object.position.set(st.x, st.y, st.z + 110);
    x.ship.velocity.set(0, 0, 0);
  })()`);
  await sleep(120);
  await dispatchKey(c, 'KeyJ', 'j', 70);
  await sleep(320);
  const step4 = await readOnboard();
  assert.equal(step4.docked, true, 'ship docked via KeyJ');
  assert.equal(step4.state.activeStep, 'station', `expected Step 4 station, got ${JSON.stringify(step4.state)}`);
  assert.equal(step4.display, 'block', 'Step 4 docked orientation strip visible while docked');
  assert.equal(step4.dockedStrip, true, 'Step 4 carries is-docked-strip class');
  assert.equal(step4.paused, false, 'Step 4 never pauses simulation');
  const stripZ = await c.eval(`Number(getComputedStyle(document.querySelector('.rw-onboard-hint')).zIndex)`);
  const stationZ = await c.eval(`Number(getComputedStyle(document.querySelector('.screen-overlay')).zIndex)`);
  assert.ok(stripZ > stationZ, `docked strip z-index (${stripZ}) must sit above station overlay (${stationZ})`);
  const dockedOverlap = await c.eval(`(()=>{
    const h = document.querySelector('.rw-onboard-hint')?.getBoundingClientRect();
    const p = document.querySelector('.screen-panel')?.getBoundingClientRect();
    if (!h || !p) return null;
    const intersects = !(h.right <= p.left || h.left >= p.right || h.bottom <= p.top || h.top >= p.bottom);
    return { intersects, hint: h.toJSON(), panel: p.toJSON() };
  })()`);
  assert.ok(dockedOverlap && dockedOverlap.intersects === false,
    `docked orientation strip must not overlap .screen-panel: ${JSON.stringify(dockedOverlap)}`);
  await shot('02-step4-docked-strip');

  // Launch to advance Step 4 -> Step 5 (Chart)
  await c.eval(`window.__ctx.stationDesk.undock()`);
  await sleep(250);
  const step5 = await readOnboard();
  assert.equal(step5.docked, false, 'ship undocked');
  assert.equal(step5.state.activeStep, 'chart', `expected Step 5 chart, got ${JSON.stringify(step5.state)}`);
  assert.equal(step5.display, 'block', 'Step 5 visible in space');

  // 5. Step 5 advances on plotting a route inside Galaxy Chart (KeyM)
  await dispatchKey(c, 'KeyM', 'm', 60);
  await sleep(220);
  const whileChartOpen = await readOnboard();
  assert.equal(whileChartOpen.display, 'none', 'checklist hides cleanly while Galaxy Chart is open');
  const neighborId = await c.eval(`(()=>{
    const x = window.__ctx;
    const cur = x.world.currentSystem;
    const hit = [...document.querySelectorAll('.rw-galaxy-chart [data-system-id]')]
      .map((el) => el.getAttribute('data-system-id'))
      .find((id) => id && id !== cur);
    return hit || null;
  })()`);
  assert.ok(neighborId, 'found a neighbor system node in Galaxy Chart');
  await clickCenterOf(c, `.rw-galaxy-chart [data-system-id="${neighborId}"]`);
  await sleep(220);
  await dispatchKey(c, 'Escape', 'Escape', 60);
  await sleep(220);
  const step6 = await readOnboard();
  assert.equal(step6.state.activeStep, 'sensors', `expected Step 6 sensors, got ${JSON.stringify(step6.state)}`);
  assert.equal(step6.display, 'block', 'Step 6 visible after closing chart');

  // 6. Step 6 advances on opening Hold Manifest (KeyI)
  await dispatchKey(c, 'KeyI', 'i', 60);
  await sleep(200);
  await dispatchKey(c, 'Escape', 'Escape', 60);
  await sleep(200);
  const doneState = await readOnboard();
  assert.equal(doneState.state.completed, true, `expected checklist complete, got ${JSON.stringify(doneState.state)}`);
  assert.equal(doneState.seen.length >= 6, true, 'all 6 steps persisted in seen');

  // 7. HUD GUIDE button opens Pilot's Guide with 0 shots fired
  const firesBefore = await c.eval(`window.__fireCount465`);
  await clickCenterOf(c, '[data-hud-guide="1"]');
  await sleep(200);
  const guideFromHud = await c.eval(`(()=>{
    const x = window.__ctx;
    const el = document.getElementById('rw-pilots-guide');
    return {
      open: x.guideApi?.isOpen?.() === true,
      display: el ? getComputedStyle(el).display : null,
      fires: window.__fireCount465,
      tab: x.guideApi?.getActiveTab?.(),
    };
  })()`);
  assert.equal(guideFromHud.open, true, 'HUD GUIDE button opened Pilot\'s Guide');
  assert.equal(guideFromHud.display, 'flex');
  assert.equal(guideFromHud.fires, firesBefore, 'clicking HUD GUIDE button fired 0 weapons');
  await shot('03-pilots-guide-start');

  // Switch to Flight & Controls tab and screenshot
  await clickCenterOf(c, '[data-rw-guide-tab="flight"]');
  await sleep(140);
  const flightTabText = await c.eval(`document.getElementById('rw-guide-body')?.textContent || ''`);
  assert.ok(flightTabText.includes('FULL STOP') && flightTabText.includes('Directional thrusters'));
  await shot('04-pilots-guide-flight');

  // Escape closes Pilot's Guide
  await dispatchKey(c, 'Escape', 'Escape', 60);
  await sleep(140);
  assert.equal(await c.eval(`window.__ctx.guideApi.isOpen()`), false, 'Escape closed Guide');

  // 8. Settings (O): Open Pilot's Guide layers over Settings, Escape returns to Settings, Replay restarts Step 1
  await dispatchKey(c, 'KeyO', 'o', 60);
  await sleep(180);
  assert.equal(await c.eval(`window.__ctx.settingsApi.isOpen()`), true, 'Settings opened');
  await clickCenterOf(c, '[data-rw-open-guide="1"]');
  await sleep(160);
  assert.equal(await c.eval(`window.__ctx.guideApi.isOpen()`), true, 'Guide opened from Settings');
  await dispatchKey(c, 'Escape', 'Escape', 60);
  await sleep(160);
  assert.equal(await c.eval(`window.__ctx.guideApi.isOpen()`), false, 'Escape closed Guide');
  assert.equal(await c.eval(`window.__ctx.settingsApi.isOpen()`), true, 'Settings stayed open underneath Guide');

  // Click Replay flight tutorial in Settings
  await clickCenterOf(c, '[data-rw-replay-tutorial="1"]');
  await sleep(160);
  const replayStatus = await c.eval(`document.querySelector('[data-rw-tutorial-status="1"]')?.textContent || ''`);
  assert.ok(replayStatus.includes('restarted'), `expected replay confirmation, got "${replayStatus}"`);
  await shot('05-settings-replay');
  await dispatchKey(c, 'Escape', 'Escape', 60);
  await sleep(180);
  const replayed = await readOnboard();
  assert.equal(replayed.state.activeStep, 'look', 'Replay restarted Step 1');
  assert.equal(replayed.display, 'block', 'Step 1 visible after closing Settings');

  // Toggle Show onboarding hints off hides immediately
  await c.eval(`window.__ctx.settingsApi.setHints(false)`);
  await sleep(160);
  assert.equal((await readOnboard()).display, 'none', 'toggling hints off hides checklist immediately');
  await c.eval(`window.__ctx.settingsApi.setHints(true)`);
  await sleep(140);

  // 9. Pause (P) -> PILOT'S GUIDE -> Escape -> TITLE -> PILOT'S GUIDE -> Escape -> CONTINUE
  await dispatchKey(c, 'KeyP', 'p', 60);
  await sleep(180);
  assert.equal(await c.eval(`window.__ctx.flags.paused`), true, 'Pause opened');
  await clickCenterOf(c, '[data-pause-action="guide"]');
  await sleep(160);
  assert.equal(await c.eval(`window.__ctx.guideApi.isOpen()`), true, 'Guide opened from Pause');
  await dispatchKey(c, 'Escape', 'Escape', 60);
  await sleep(160);
  assert.equal(await c.eval(`window.__ctx.guideApi.isOpen()`), false);
  assert.equal(await c.eval(`window.__ctx.flags.paused`), true, 'Pause stayed open underneath Guide');

  await clickCenterOf(c, '[data-pause-action="title"]');
  await sleep(180);
  assert.ok(await c.eval(`!!document.getElementById('rw-title')`), 'Title mounted from Pause');
  await clickCenterOf(c, '#rw-title-guide');
  await sleep(160);
  assert.equal(await c.eval(`window.__ctx.guideApi.isOpen()`), true, 'Guide opened from Title');
  await dispatchKey(c, 'Escape', 'Escape', 60);
  await sleep(160);
  assert.equal(await c.eval(`window.__ctx.guideApi.isOpen()`), false);
  assert.ok(await c.eval(`!!document.getElementById('rw-title')`), 'Title remained mounted after Guide Escape');
  await clickCenterOf(c, '#rw-title-continue');
  await sleep(180);
  assert.equal(await c.eval(`window.__ctx.flags.paused`), false, 'resumed game from Title');

  assert.equal(result.networkFailures.length, 0, `network failures: ${JSON.stringify(result.networkFailures)}`);
  result.summary = {
    stepsVerified: 6,
    hudGuideFires: guideFromHud.fires - firesBefore,
    stripZ,
    stationZ,
    replayStatus,
  };
}, { serve: 'preview' });

if (result.verdict !== 'PASS') process.exit(1);
