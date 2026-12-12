/**
 * Live Browser Verification Probe for Issue #486:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + Transit UI + Agent API v2 flows:
 *  1. Manual high-throttle flight (`setControl`) into Freehold's multi-destination
 *     Lamplighter Hub bore with a plotted route (`fh_meridian`, `autopilot: false`):
 *     - Enters `observe().gate.selecting === true`, `jumping === true`,
 *       `destination === null`, and publishes `observe().gate.selectRoutes`.
 *     - Renders `.rw-transit-select` with all route buttons and the plotted route tag.
 *     - Holds ship stationary (`speed === 0`, `< 1 u` drift across 2.5 s) inside the
 *       aperture while `progress` holds at `0.36`, even with non-zero `input.throttle`.
 *  2. Fail-closed Agent API validation while live in the selector:
 *     - Unlisted destination (`veridian`) refuses `unlisted` and keeps selector open.
 *     - Standing-refused destination (`fx_bastion` at `ferrous = -40`) refuses `refused`
 *       (`No passage.`) and keeps selector open.
 *  3. `abortGateSelection` live recovery:
 *     - Exits cleanly without jumping, hides `.rw-transit-select`, places ship clear
 *       of the bore in Freehold without re-triggering, and immediately restores
 *       `setControl` flight.
 *  4. Re-entry + `selectGateDestination({ dest: 'fh_meridian' })`:
 *     - Completes the slipstream warp smoothly into `fh_meridian`, clearing `selecting`,
 *       `selectRoutes`, and `jumping`, and marking `nav.status === 'arrived'`.
 *  5. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:hub-selection-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-486-hub-selection-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-486-hub-selection', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live manual high-throttle flight into Freehold Lamplighter Hub, zero deep-space drift over 2.5s slipstream hold, observe().gate.selecting/selectRoutes + DOM picker parity, fail-closed unlisted/refused validation, abortGateSelection recovery, selectGateDestination warp to fh_meridian, and 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Ensure open flight in Freehold with no hostile clutter on the hub approach lane.
  const startSnap = await observe();
  if (startSnap.flags.docked) {
    assert.equal((await act('undock')).ok, true, 'undock from freehold');
    await wait((s) => !s.flags.docked, 15, 'undocked');
  }

  // Plot route to fh_meridian (autopilot OFF) to match the exact #486 playtest setup.
  assert.equal((await act('plotRoute', { dest: 'fh_meridian' })).ok, true, 'plotRoute fh_meridian');

  let seq = 0;
  const stageHubRunIn = async (dist = 240) => {
    const staged = await c.eval(`((dist) => {
      const x = window.__ctx;
      const hub = x.systems.freehold.hub;
      const hp = hub.position;
      const len = Math.hypot(hp[0], hp[1], hp[2]) || 1;
      const ux = -hp[0] / len, uy = -hp[1] / len, uz = -hp[2] / len;
      for (const s of x.ships) {
        if (s?.object) s.object.position.set(hp[0] + 9000, hp[1] + 9000, hp[2] + 9000);
      }
      x.ship.postJumpHold = false;
      x.input.fullStop = false;
      x.ship.object.position.set(hp[0] + ux * dist, hp[1] + uy * dist, hp[2] + uz * dist);
      // Object3D lookAt points +Z at target and nose is -Z, so look away from hub to aim nose at hub.
      x.ship.object.lookAt(hp[0] + ux * (dist + 200), hp[1] + uy * (dist + 200), hp[2] + uz * (dist + 200));
      x.ship.velocity.set(-ux * 160, -uy * 160, -uz * 160);
      x.ship.speed = 160;
      return { routes: hub.routes.slice(), hubPos: hp.slice() };
    })(${dist})`);
    assert.ok(staged && Array.isArray(staged.routes) && staged.routes.length > 1, 'staged hub run-in');
    return staged;
  };

  const flyManuallyIntoHub = async (label) => {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const s = await observe();
      if (s.gate.selecting === true) return s;
      const b = s.gate.bearing;
      const steerX = b ? Math.max(-1, Math.min(1, b[0] * 1.8)) : 0;
      const steerY = b ? Math.max(-1, Math.min(1, -b[1] * 1.8)) : 0;
      await act('setControl', { seq: ++seq, ttl: 1.5, steerX, steerY, throttle: 0.85 }, false);
      await sleep(120);
    }
    throw new Error(`Timed out flying manually into hub (${label})`);
  };

  // --- Flow 1: First manual high-throttle fly-through & sustained zero-drift hold ---
  const staged1 = await stageHubRunIn(230);
  const entered = await flyManuallyIntoHub('run-1');

  // Wait until progress reaches SELECT_HOLD_PROGRESS (~0.36) and capture anchor position.
  const holdStart = await wait((s) => s.gate.selecting === true && s.gate.progress >= 0.35, 10, 'select-hold-reached');
  const pos0 = holdStart.ship.pos.slice();

  // Hold for 2.5 real seconds inside the selector and verify zero drift.
  await sleep(2500);
  const holdEnd = await observe();
  const pos1 = holdEnd.ship.pos.slice();
  const drift = Math.hypot(pos1[0] - pos0[0], pos1[1] - pos0[1], pos1[2] - pos0[2]);
  const distToHub = Math.hypot(
    pos1[0] - staged1.hubPos[0],
    pos1[1] - staged1.hubPos[1],
    pos1[2] - staged1.hubPos[2],
  );

  assert.equal(holdEnd.gate.selecting, true, 'selector stays open during hold');
  assert.equal(holdEnd.gate.jumping, true, 'gate.jumping stays true during hold');
  assert.equal(holdEnd.gate.destination, null, 'destination remains null during hold');
  assert.deepEqual(holdEnd.gate.selectRoutes, staged1.routes, 'observe().gate.selectRoutes matches hub routes');
  assert.ok(Math.abs(holdEnd.gate.progress - 0.36) < 0.02, `progress holds at 0.36 (got ${holdEnd.gate.progress})`);
  assert.equal(holdEnd.ship.speed, 0, `ship.speed is 0 in selector (got ${holdEnd.ship.speed})`);
  assert.ok(drift < 0.5, `ship did not drift during 2.5s hold (drift=${drift.toFixed(4)} u)`);
  assert.ok(distToHub < 80, `ship stays anchored at hub aperture (distToHub=${distToHub.toFixed(1)} u)`);
  assert.equal(holdEnd.availability.selectGateDestination.ok, true, 'selectGateDestination available');
  assert.equal(holdEnd.availability.abortGateSelection.ok, true, 'abortGateSelection available');
  assert.equal(holdEnd.availability.setControl.reason, 'jumping', 'setControl reports jumping while selecting');

  // Verify live transit selector DOM dialog.
  const domSelect = await c.eval(`(() => {
    const panel = document.querySelector('.rw-transit-select');
    const btns = Array.from(document.querySelectorAll('.rw-transit-route')).map((b) => ({
      dest: b.dataset.dest || '',
      text: (b.textContent || '').trim(),
      focused: b.classList.contains('is-focused'),
    }));
    return {
      visible: !!panel && getComputedStyle(panel).display === 'flex',
      count: btns.length,
      btns,
    };
  })()`);
  assert.equal(domSelect.visible, true, 'transit selector dialog visible in DOM');
  assert.equal(domSelect.count, staged1.routes.length, 'DOM shows one button per hub route');
  const meridianBtn = domSelect.btns.find((b) => b.dest === 'fh_meridian');
  assert.ok(meridianBtn && meridianBtn.text.includes('ROUTE'), `plotted fh_meridian tagged ROUTE: ${JSON.stringify(meridianBtn)}`);

  await checkpoint('hub-selecting-hold');
  result.holdCheck = {
    enteredProgress: entered.gate.progress,
    holdProgress: holdEnd.gate.progress,
    selectRoutes: holdEnd.gate.selectRoutes,
    speed: holdEnd.ship.speed,
    drift: +drift.toFixed(4),
    distToHub: +distToHub.toFixed(2),
    domCount: domSelect.count,
  };

  // --- Flow 2: Fail-closed validation while selecting ---
  const unlistedRes = await act('selectGateDestination', { dest: 'veridian' }, false);
  assert.equal(unlistedRes.ok, false, 'unlisted destination rejected');
  assert.equal(unlistedRes.token, 'unlisted', `unlisted token matches (got ${unlistedRes.token})`);

  await c.eval(`(() => { window.__prevFerrous = window.__ctx.world.reputation.ferrous; window.__ctx.world.reputation.ferrous = -40; return true; })()`);
  const refusedRes = await act('selectGateDestination', { dest: 'fx_bastion' }, false);
  await c.eval(`(() => { window.__ctx.world.reputation.ferrous = window.__prevFerrous; delete window.__prevFerrous; return true; })()`);
  assert.equal(refusedRes.ok, false, 'standing-refused destination rejected');
  assert.equal(refusedRes.token, 'refused', `refused token matches (got ${refusedRes.token})`);
  assert.equal(refusedRes.error, 'No passage.', 'refused error matches No passage.');

  const stillSelecting = await observe();
  assert.equal(stillSelecting.gate.selecting, true, 'selector stays open after failed picks');
  result.refusalCheck = {
    unlistedToken: unlistedRes.token,
    refusedToken: refusedRes.token,
    refusedError: refusedRes.error,
  };

  // --- Flow 3: abortGateSelection recovery & flight resumption ---
  const abortRes = await act('abortGateSelection');
  assert.equal(abortRes.ok, true, 'abortGateSelection accepted');

  const afterAbort = await wait((s) => !s.gate.selecting && !s.gate.jumping, 5, 'abort-settled');
  assert.deepEqual(afterAbort.gate.selectRoutes, [], 'selectRoutes empty after abort');
  assert.equal(afterAbort.world.currentSystem, 'freehold', 'abort keeps ship in freehold');

  // Wait 1.2s to verify ship never re-enters bore and selector stays closed.
  await sleep(1200);
  const postAbortSettled = await observe();
  assert.equal(postAbortSettled.gate.selecting, false, 'no bounce-back into selector');
  assert.equal(postAbortSettled.gate.jumping, false, 'no bounce-back into jump');
  assert.equal(postAbortSettled.world.currentSystem, 'freehold', 'still in freehold after abort');
  const domHiddenAfterAbort = await c.eval(`(() => {
    const panel = document.querySelector('.rw-transit-select');
    return !panel || getComputedStyle(panel).display === 'none';
  })()`);
  assert.equal(domHiddenAfterAbort, true, 'transit selector hidden after abort');

  // Verify flight control resumes immediately.
  const resumeCtrl = await act('setControl', { seq: ++seq, ttl: 1, steerX: 0, steerY: 0, throttle: 0 });
  assert.equal(resumeCtrl.ok, true, 'setControl accepted after abortGateSelection');
  await act('clearControl');
  result.abortCheck = {
    ok: abortRes.ok,
    system: postAbortSettled.world.currentSystem,
    domHidden: domHiddenAfterAbort,
    resumeCtrlOk: resumeCtrl.ok,
  };

  // --- Flow 4: Second manual fly-in & selectGateDestination warp to fh_meridian ---
  await stageHubRunIn(230);
  await flyManuallyIntoHub('run-2');
  const readyPick = await wait((s) => s.gate.selecting === true && s.gate.progress >= 0.2, 10, 'run-2-selecting');
  assert.ok(readyPick.gate.selectRoutes.includes('fh_meridian'), 'fh_meridian offered on run-2');

  const pickRes = await act('selectGateDestination', { dest: 'fh_meridian' });
  assert.equal(pickRes.ok, true, 'selectGateDestination(fh_meridian) accepted');

  const arrived = await wait(
    (s) => s.world.currentSystem === 'fh_meridian' && !s.gate.jumping,
    25,
    'arrived-fh-meridian',
  );
  assert.equal(arrived.gate.selecting, false, 'selecting false on arrival');
  assert.deepEqual(arrived.gate.selectRoutes, [], 'selectRoutes empty on arrival');
  assert.equal(arrived.nav.status, 'arrived', 'plotted route arrived at fh_meridian');

  const domHiddenAfterWarp = await c.eval(`(() => {
    const panel = document.querySelector('.rw-transit-select');
    return !panel || getComputedStyle(panel).display === 'none';
  })()`);
  assert.equal(domHiddenAfterWarp, true, 'transit selector hidden after warp');

  await checkpoint('arrived-fh-meridian');
  result.selectWarpCheck = {
    ok: pickRes.ok,
    arrivedSystem: arrived.world.currentSystem,
    navStatus: arrived.nav.status,
    domHidden: domHiddenAfterWarp,
  };

  // --- Flow 5: Error hygiene ---
  assert.equal(result.consoleErrors.length, 0, `console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `network failures: ${JSON.stringify(result.networkFailures)}`);

  result.pass = true;
  await save();
  console.log('LIVE PROBE #486 PASS', JSON.stringify({
    holdCheck: result.holdCheck,
    refusalCheck: result.refusalCheck,
    abortCheck: result.abortCheck,
    selectWarpCheck: result.selectWarpCheck,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-486 LIVE PROBE PASS (0 console/page/network errors)');
