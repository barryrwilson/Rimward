/**
 * Live Browser Verification Probe for Issue #467:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies:
 * 1. Virtual-stick center deadzone holds steerX/steerY at 0 near screen center,
 *    applies response curve off-center, and Backquote (`) centers the reticle.
 * 2. Clicking interactive HUD controls (`CONTROLS ▸`) does NOT fire weapons or
 *    yank the ship's nose toward the top-left corner, and displays updated help lines.
 * 3. Keyboard pitch/yaw (`ArrowUp`/`ArrowRight`) turns the live 3D ship cleanly
 *    with reticle centered and flies dead straight on release; secondary fire
 *    (`Slash` `/`) fires live weapons without holding mouse click.
 * 4. Scroll-wheel (`mouseWheel`) steps throttle up and down to fullStop cleanly
 *    in open flight.
 * 5. Settings (`O`) renders collapsed `JOYSTICK — none detected ▸` when no stick
 *    is connected, toggles cleanly, applies `Laptop / Trackpad` preset (`relative`
 *    trackpad glide with lift-to-stop decay), and supports `Hold RMB` drag steering.
 * 6. Zero console errors, zero uncaught page errors, zero network failures.
 *
 * Run: npm run test:laptop-flight-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-467-laptop-flight-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-467-laptop-trackpad-flight', async ({ c, result, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies laptop/trackpad flight steering modes, deadzone/curve, keyboard pitch/yaw + alt fire, scroll throttle, HUD click-fire fix, and Settings presets/collapsible JOYSTICK.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Ensure clean open flight in Freehold with enemies parked out of range.
  await c.eval(`(()=>{
    const x = window.__ctx;
    if (x.flags.docked) x.stationDesk.undock();
    x.flags.paused = false;
    x.flags.combat = false;
    x.flags.hailOpen = false;
    x.flags.chartOpen = false;
    x.flags.berthOpen = false;
    x.flags.holdOpen = false;
    x.input.weaponGroup = 1;
    x.input.throttle = 0.2;
    x.input.fullStop = false;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(9000, 9000, 9000);
    }
    window.__fireCount467 = 0;
    const origEmit = x.emit.bind(x);
    x.emit = (type, data) => {
      if (type === 'playerFire') window.__fireCount467++;
      return origEmit(type, data);
    };
  })()`);
  await sleep(250);

  const vp = await c.eval(`({ w: innerWidth, h: innerHeight })`);
  const cx = Math.round(vp.w / 2);
  const cy = Math.round(vp.h / 2);

  // 1. Virtual-stick deadzone, curve & Backquote recenter
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 8, y: cy + 4 });
  await sleep(120);
  const dzSample = await c.eval(`(()=>{
    const x = window.__ctx;
    return { sx: x.input.steerX, sy: x.input.steerY, rx: x.targets.reticleScreen.x, ry: x.targets.reticleScreen.y };
  })()`);
  assert.equal(dzSample.sx, 0, `expected 0 steerX inside deadzone, got ${dzSample.sx}`);
  assert.equal(dzSample.sy, 0, `expected 0 steerY inside deadzone, got ${dzSample.sy}`);

  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 140, y: cy });
  await sleep(120);
  const curveSample = await c.eval(`(()=>{
    const x = window.__ctx;
    return { sx: x.input.steerX, rx: x.targets.reticleScreen.x };
  })()`);
  assert.ok(curveSample.sx > 0.15 && curveSample.sx < 0.85,
    `expected curved steerX in (0.15, 0.85), got ${curveSample.sx}`);

  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Backquote', key: '`' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Backquote', key: '`' });
  await sleep(120);
  const centeredSample = await c.eval(`(()=>{
    const x = window.__ctx;
    return { sx: x.input.steerX, sy: x.input.steerY, rx: x.targets.reticleScreen.x, ry: x.targets.reticleScreen.y };
  })()`);
  assert.equal(centeredSample.sx, 0, 'Backquote zeroed steerX');
  assert.equal(centeredSample.rx, 0, 'Backquote centered reticleScreen.x');

  // 2. Clicking CONTROLS ▸ HUD button must NOT fire weapons or yank steering
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 220, y: cy });
  await sleep(100);
  const btnRect = await c.eval(`(()=>{
    window.__fireCount467 = 0;
    const b = document.querySelector('.rw-controls-toggle');
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: btnRect.x, y: btnRect.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x: btnRect.x, y: btnRect.y });
  await sleep(80);
  const duringHudPress = await c.eval(`({
    fireHeld: window.__ctx.input.fireHeld,
    fireCount: window.__fireCount467,
    sx: window.__ctx.input.steerX,
    sy: window.__ctx.input.steerY,
  })`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: btnRect.x, y: btnRect.y });
  await sleep(120);
  const afterHudClick = await c.eval(`(()=>{
    const b = document.querySelector('.rw-controls-toggle');
    const items = [...document.querySelectorAll('.rw-controls-body li')].map(li => li.textContent);
    return {
      expanded: b.getAttribute('aria-expanded'),
      fireHeld: window.__ctx.input.fireHeld,
      fireCount: window.__fireCount467,
      sx: window.__ctx.input.steerX,
      sy: window.__ctx.input.steerY,
      rx: window.__ctx.targets.reticleScreen.x,
      ry: window.__ctx.targets.reticleScreen.y,
      hasArrows: items.some(t => t.includes('Up — pitch up')),
      hasAltFire: items.some(t => t.includes('/ (hold) — fire')),
      hasScroll: items.some(t => t.includes('Scroll')),
    };
  })()`);
  assert.equal(duringHudPress.fireHeld, false, 'holding mouse down on CONTROLS did not set fireHeld');
  assert.equal(duringHudPress.fireCount, 0, 'clicking CONTROLS emitted 0 playerFire events');
  assert.equal(afterHudClick.expanded, 'true', 'CONTROLS expanded cleanly');
  assert.equal(afterHudClick.fireCount, 0, '0 shots fired after CONTROLS click');
  assert.equal(afterHudClick.sx, 0, 'steerX neutralized after CONTROLS click');
  assert.equal(afterHudClick.sy, 0, 'steerY neutralized after CONTROLS click');
  assert.equal(afterHudClick.rx, 0, 'reticle centered after CONTROLS click');
  assert.equal(afterHudClick.hasArrows, true, 'CONTROLS lists Arrow pitch/yaw');
  assert.equal(afterHudClick.hasAltFire, true, 'CONTROLS lists / keyboard alt fire');
  assert.equal(afterHudClick.hasScroll, true, 'CONTROLS lists scroll throttle');
  await checkpoint('hud-controls-expanded-no-fire');

  // Collapse CONTROLS again cleanly
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x: btnRect.x, y: btnRect.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: btnRect.x, y: btnRect.y });
  await sleep(80);

  // 3. Keyboard Arrow pitch/yaw + Slash secondary keyboard fire
  const quatBefore = await c.eval(`window.__ctx.ship.object.quaternion.toArray()`);
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowRight', key: 'ArrowRight' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowUp', key: 'ArrowUp' });
  await sleep(260);
  const kbSteer = await c.eval(`({
    sx: window.__ctx.input.steerX,
    sy: window.__ctx.input.steerY,
    rx: window.__ctx.targets.reticleScreen.x,
    quat: window.__ctx.ship.object.quaternion.toArray(),
  })`);
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowRight', key: 'ArrowRight' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowUp', key: 'ArrowUp' });
  await sleep(120);
  const kbAfterRelease = await c.eval(`({ sx: window.__ctx.input.steerX, sy: window.__ctx.input.steerY })`);
  const quatDelta = Math.hypot(
    kbSteer.quat[0] - quatBefore[0],
    kbSteer.quat[1] - quatBefore[1],
    kbSteer.quat[2] - quatBefore[2],
    kbSteer.quat[3] - quatBefore[3],
  );
  assert.ok(kbSteer.sx > 0.5 && kbSteer.sy > 0.5, `Arrow keys steered ship (${kbSteer.sx}, ${kbSteer.sy})`);
  assert.equal(kbSteer.rx, 0, 'Arrow steering keeps reticle centered');
  assert.ok(quatDelta > 0.02, `Arrow steering physically rotated ship (delta=${quatDelta.toFixed(4)})`);
  assert.equal(kbAfterRelease.sx, 0, 'releasing ArrowRight zeroes steerX');
  assert.equal(kbAfterRelease.sy, 0, 'releasing ArrowUp zeroes steerY');

  // Secondary keyboard fire (Slash)
  await c.eval(`window.__fireCount467 = 0`);
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Slash', key: '/' });
  await sleep(220);
  const altFireActive = await c.eval(`({ fireHeld: window.__ctx.input.fireHeld, count: window.__fireCount467 })`);
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Slash', key: '/' });
  await sleep(100);
  const altFireReleased = await c.eval(`window.__ctx.input.fireHeld`);
  assert.equal(altFireActive.fireHeld, true, 'Slash holds fireHeld true');
  assert.ok(altFireActive.count >= 1, `Slash fired live cannon (count=${altFireActive.count})`);
  assert.equal(altFireReleased, false, 'releasing Slash clears fireHeld');

  // 4. Scroll-wheel throttle in open flight
  await c.eval(`(()=>{ window.__ctx.input.throttle = 0.2; window.__ctx.input.fullStop = true; })()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -150 });
  await sleep(80);
  const thrUp = await c.eval(`({ t: window.__ctx.input.throttle, fs: window.__ctx.input.fullStop })`);
  assert.ok(thrUp.t > 0.25 && thrUp.fs === false, `scroll up increased throttle (${JSON.stringify(thrUp)})`);

  for (let i = 0; i < 6; i++) {
    await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: 180 });
    await sleep(30);
  }
  await sleep(80);
  const thrDown = await c.eval(`({ t: window.__ctx.input.throttle, fs: window.__ctx.input.fullStop })`);
  assert.equal(thrDown.t, 0, 'scroll down reached 0 throttle');
  assert.equal(thrDown.fs, true, 'scroll down to 0 engaged fullStop');

  // 5. Settings (O): collapsed JOYSTICK, Laptop/Trackpad preset, Relative & Hold RMB modes
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyO', key: 'o' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyO', key: 'o' });
  await sleep(200);

  const settingsInit = await c.eval(`(()=>{
    const joyBtn = document.querySelector('[data-rw-joy-toggle="1"]');
    const joyBody = document.querySelector('[data-rw-joy-body="1"]');
    const laptopBtn = document.querySelector('[data-rw-flight-preset="laptop"]');
    const stdBtn = document.querySelector('[data-rw-flight-preset="standard"]');
    return {
      open: window.__ctx.settingsApi.isOpen(),
      joyExpanded: joyBtn?.getAttribute('aria-expanded'),
      joyText: joyBtn?.textContent || '',
      joyBodyHidden: joyBody?.style.display === 'none',
      hasLaptopBtn: !!laptopBtn,
      stdPressed: stdBtn?.getAttribute('aria-pressed'),
    };
  })()`);
  assert.equal(settingsInit.open, true, 'Settings opened via KeyO');
  assert.equal(settingsInit.joyExpanded, 'false', 'JOYSTICK starts collapsed when no stick detected');
  assert.ok(settingsInit.joyText.includes('none detected'), `JOYSTICK label says none detected (${settingsInit.joyText})`);
  assert.equal(settingsInit.joyBodyHidden, true, 'JOYSTICK body hidden when collapsed');
  assert.equal(settingsInit.hasLaptopBtn, true, 'Laptop / Trackpad preset button rendered');
  assert.equal(settingsInit.stdPressed, 'true', 'Standard preset active by default');
  await checkpoint('settings-flight-presets-joystick-collapsed');

  // Click Laptop / Trackpad preset
  await c.eval(`document.querySelector('[data-rw-flight-preset="laptop"]').click()`);
  await sleep(100);
  const afterLaptop = await c.eval(`(()=>{
    const s = window.__ctx.settings;
    const saved = JSON.parse(localStorage.getItem('rimward-settings-v1') || '{}');
    return {
      mode: s.steeringMode,
      dz: s.mouseDeadzone,
      curve: s.mouseCurve,
      scroll: s.scrollThrottle,
      savedMode: saved.steeringMode,
      pressed: document.querySelector('[data-rw-flight-preset="laptop"]').getAttribute('aria-pressed'),
    };
  })()`);
  assert.equal(afterLaptop.mode, 'relative', 'Laptop preset sets relative steering mode');
  assert.equal(afterLaptop.dz, 0.1, 'Laptop preset sets 10% deadzone');
  assert.equal(afterLaptop.curve, 1.8, 'Laptop preset sets 1.8 curve');
  assert.equal(afterLaptop.savedMode, 'relative', 'Laptop preset persisted to localStorage');
  assert.equal(afterLaptop.pressed, 'true', 'Laptop preset button highlighted');
  await checkpoint('settings-laptop-preset-active');

  // Close Settings and test live Trackpad Glide ('relative') swipe + decay
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape' });
  await sleep(150);

  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
  await sleep(40);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 90, y: cy });
  await sleep(40);
  const relMove = await c.eval(`window.__ctx.input.steerX`);
  await sleep(650);
  const relSettled = await c.eval(`({ sx: window.__ctx.input.steerX, rx: window.__ctx.targets.reticleScreen.x })`);
  assert.ok(relMove > 0.15, `Trackpad Glide turned on swipe (steerX=${relMove})`);
  assert.equal(relSettled.sx, 0, `Trackpad Glide decayed to 0 after stopping (${relSettled.sx})`);
  assert.equal(relSettled.rx, 0, 'Trackpad Glide recentered reticle at rest');

  // Switch to Hold RMB mode and verify drag-only steering
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyO', key: 'o' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyO', key: 'o' });
  await sleep(150);
  await c.eval(`document.querySelector('[data-rw-steer-mode="holdToSteer"]').click()`);
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape' });
  await sleep(120);

  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 260, y: cy });
  await sleep(100);
  const rmbIdle = await c.eval(`window.__ctx.input.steerX`);
  assert.equal(rmbIdle, 0, 'Hold RMB ignores free cursor movement');

  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'right', clickCount: 1, x: cx, y: cy });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 180, y: cy });
  await sleep(100);
  const rmbDragging = await c.eval(`window.__ctx.input.steerX`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'right', clickCount: 1, x: cx + 180, y: cy });
  await sleep(100);
  const rmbReleased = await c.eval(`window.__ctx.input.steerX`);
  assert.ok(rmbDragging > 0.25, `Hold RMB drag steered cleanly (${rmbDragging})`);
  assert.equal(rmbReleased, 0, 'Releasing RMB immediately stopped steering');

  assert.equal(result.consoleErrors.length, 0, `zero console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `zero page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);

  result.summary = {
    dzSample,
    curveSample,
    centeredSample,
    afterHudClick,
    kbSteer: { sx: kbSteer.sx, sy: kbSteer.sy, quatDelta },
    altFireShots: altFireActive.count,
    thrUp,
    thrDown,
    settingsInit,
    afterLaptop,
    relMove,
    relSettled,
    rmbIdle,
    rmbDragging,
    rmbReleased,
  };
  result.pass = true;
}, { serve: 'preview' });

if (!result.pass) process.exit(1);
console.log('ISSUE-467 LIVE PROBE PASS:', JSON.stringify(result.summary));
