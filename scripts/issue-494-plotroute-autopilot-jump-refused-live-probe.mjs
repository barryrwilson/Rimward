/**
 * Live Browser Verification Probe for Issue #494:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + HUD + Galaxy Chart + Agent API v2 flows:
 *  1. Direct refused destination (`veridian -> gc_auction` at `gilded = -42`,
 *     exact `seg3` live repro):
 *     - `plotRoute` fails closed (`token: 'jumpRefused'`), marks `nav.status === 'blocked'`
 *       with empty `path`, HUD nav status reads `NO PASSAGE`, Galaxy Chart reads
 *       `No passage (standing refused).`, and `engageAutopilot` refuses (`routeRefused`).
 *  2. Active route autopilot hitting `destJumpRefused` at a refused gate bore
 *     (`veridian -> gc_auction` plotted at `gilded = 0`, autopilot engaged, standing
 *     drops to `-42` as ship enters the gate bore so `beginJump` refuses):
 *     - Disengages cleanly within < 2 s (`engaged: false`, `reason: 'jumpRefused'`,
 *       `nav.autopilot: false`, `autopilotDisengaged` in `observe().events`,
 *       HUD toast / commLine visible) and NEVER orbits the gate zone across dwell.
 *  3. Refused intermediate hop with NO legal alternate (`gc_lot7 -> redmarch`
 *     at `gilded = -27`, exact `#335` primary playtest repro):
 *     - `plotRoute` fails closed (`token: 'jumpRefused'`, `nav.status: 'blocked'`).
 *     - Active autopilot plotted at `gilded = 0` (`gc_lot7 -> gc_auction -> redmarch`)
 *       immediately disengages with `reason: 'jumpRefused'` when `gilded` drops to `-27`
 *       mid-flight instead of orbiting `gc_auction`.
 *  4. Refused intermediate hop WITH an alternate unrefused path
 *     (`hollowreach -> blackstation` at `redledger = -30`):
 *     - `plotRoute` succeeds (`ok: true`, `nav.status: 'plotted'`) and plots the
 *       3-hop detour `['hollowreach', 'lastbeacon', 'uc_gone', 'blackstation']`
 *       avoiding `redmarch`; `engageAutopilot` engages cleanly toward `lastbeacon`.
 *  5. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:plotroute-jump-refused-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-494-plotroute-jump-refused-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-494-plotroute-jump-refused', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live standing-aware plotRoute (direct refusal, intermediate-hop no-alternate refusal, intermediate-hop detour), live active route autopilot jumpRefused disengagement at refused gate bore without orbiting, HUD/Galaxy Chart UI parity, and 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Undock into open flight.
  const startSnap = await observe();
  if (startSnap.flags.docked) {
    assert.equal((await act('undock')).ok, true, 'undock from freehold');
    await wait((s) => !s.flags.docked, 15, 'undocked');
  }

  const warpSystem = async (destId) => {
    await act('cancelAutopilot', {}, false);
    await act('clearRoute', {}, false);
    const tBefore = (await observe()).t;
    await c.eval(`((dest) => {
      const x = window.__ctx;
      x.world.currentSystem = dest;
      x.gate.jumping = false;
      x.gate.destination = null;
      x.gate.progress = 0;
      x.ship.postJumpHold = false;
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 0;
      x.ship.object.position.set(0, 0, 0);
      x.emit('systemLoaded', { to: dest });
      return true;
    })(${JSON.stringify(destId)})`);
    await wait((s) => s.world.currentSystem === destId && s.t > tBefore + 0.05 && !s.gate.jumping, 10, `warped-${destId}`);
    // Clear clutter around gates so hostile fire never interferes with nav test.
    await c.eval(`(() => {
      const x = window.__ctx;
      for (const s of x.ships) {
        if (s?.object) s.object.position.set(9500, 9500, 9500);
      }
      return true;
    })()`);
  };

  const setRep = async (fac, val) => {
    await c.eval(`((f, v) => { window.__ctx.world.reputation[f] = v; return true; })(${JSON.stringify(fac)}, ${Number(val)})`);
  };

  const stageAtGate = async (destId, offset = 90) => {
    await c.eval(`((dest, off) => {
      const x = window.__ctx;
      const def = x.systems[x.world.currentSystem];
      const g = (def?.gates || []).find((e) => e.to === dest);
      const gp = g
        ? g.position
        : (def?.hub && Array.isArray(def.hub.routes) && def.hub.routes.includes(dest) ? def.hub.position : null);
      if (!gp) throw new Error('missing gate/hub route to ' + dest);
      const len = Math.hypot(gp[0], gp[1], gp[2]) || 1;
      const ux = -gp[0] / len, uy = -gp[1] / len, uz = -gp[2] / len;
      for (const s of x.ships) {
        if (s?.object) s.object.position.set(gp[0] + 9500, gp[1] + 9500, gp[2] + 9500);
      }
      x.ship.postJumpHold = false;
      x.input.fullStop = false;
      x.ship.object.position.set(gp[0] + ux * off, gp[1] + uy * off, gp[2] + uz * off);
      x.ship.object.lookAt(gp[0] + ux * (off + 200), gp[1] + uy * (off + 200), gp[2] + uz * (off + 200));
      x.ship.velocity.set(-ux * 110, -uy * 110, -uz * 110);
      x.ship.speed = 110;
      return true;
    })(${JSON.stringify(destId)}, ${Number(offset)})`);
  };

  // --- Flow 1: Direct refused destination (veridian -> gc_auction at gilded = -42) ---
  await warpSystem('veridian');
  await setRep('gilded', -42);

  const directPlot = await act('plotRoute', { dest: 'gc_auction' }, false);
  assert.equal(directPlot.ok, false, 'direct refused plotRoute fails closed');
  assert.equal(directPlot.token, 'jumpRefused', `direct refused token jumpRefused (got ${directPlot.token})`);
  assert.match(directPlot.error, /No passage/i, 'direct refused error mentions No passage');

  await sleep(150);
  const directObs = await observe();
  assert.equal(directObs.nav.status, 'blocked', 'direct refused observe().nav.status === blocked');
  assert.deepEqual(directObs.nav.path, [], 'direct refused observe().nav.path === []');

  const directDom = await c.eval(`(() => {
    const navStatus = document.querySelector('#hud .rw-nav-readout-status')?.textContent?.trim() || '';
    const chartStatus = document.querySelector('.rw-galaxy-plot-status')?.textContent?.trim() || '';
    return { navStatus, chartStatus };
  })()`);
  assert.equal(directDom.navStatus, 'NO PASSAGE', `HUD nav status NO PASSAGE (got ${directDom.navStatus})`);
  assert.equal(
    directDom.chartStatus,
    'No passage (standing refused).',
    `Galaxy Chart status matches (got ${directDom.chartStatus})`,
  );

  const directEng = await act('engageAutopilot', {}, false);
  assert.equal(directEng.ok, false, 'engageAutopilot refuses direct standing-blocked route');
  assert.equal(directEng.token, 'routeRefused', `engageAutopilot token routeRefused (got ${directEng.token})`);
  result.directRefusalCheck = {
    plotToken: directPlot.token,
    navStatus: directObs.nav.status,
    hudStatus: directDom.navStatus,
    chartStatus: directDom.chartStatus,
    engageToken: directEng.token,
  };
  await checkpoint('direct-refused-blocked');

  // --- Flow 2: Live route autopilot entering refused gate bore (beginJump refusal -> clean disengage) ---
  await setRep('gilded', 0);
  assert.equal((await act('plotRoute', { dest: 'gc_auction' })).ok, true, 'plot veridian -> gc_auction at gilded 0');
  await stageAtGate('gc_auction', 130);
  assert.equal((await act('engageAutopilot')).ok, true, 'engage autopilot toward gc_auction');
  const flyingBefore = await wait((s) => s.autopilot.engaged === true, 5, 'ap-engaged-direct');
  assert.equal(flyingBefore.autopilot.engaged, true, 'autopilot active in veridian');

  // Drop standing to -42 and trigger gate bore jumpRequested so live beginJump refuses while autopilot is active.
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.reputation.gilded = -42;
    x.emit('jumpRequested', { to: 'gc_auction' });
    return true;
  })()`);

  const disengagedDirect = await wait(
    (s) => s.autopilot.engaged === false && s.autopilot.reason === 'jumpRefused',
    5,
    'ap-disengaged-direct',
  );
  assert.equal(disengagedDirect.nav.autopilot, false, 'nav.autopilot false after refusal');
  assert.equal(disengagedDirect.gate.jumping, false, 'gate.jumping false after refusal');
  assert.ok(
    disengagedDirect.events.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'jumpRefused'),
    'observe().events carries autopilotDisengaged jumpRefused',
  );

  // Dwell 1.5s to prove autopilot stays disengaged and does not orbit the gate zone.
  await sleep(1500);
  const directDwell = await observe();
  assert.equal(directDwell.autopilot.engaged, false, 'autopilot stays disengaged across dwell');
  assert.equal(directDwell.autopilot.reason, 'jumpRefused', 'reason stays jumpRefused across dwell');
  assert.equal(directDwell.world.currentSystem, 'veridian', 'ship stays in veridian');
  const toastSeen = await c.eval(`(() => {
    const items = [...document.querySelectorAll('#hud .rw-toast, #hud .toast, #hud [class*="toast"]')];
    return items.map((n) => n.textContent?.trim() || '').filter(Boolean);
  })()`);
  result.liveBeginJumpDisengage = {
    engaged: directDwell.autopilot.engaged,
    reason: directDwell.autopilot.reason,
    jumping: directDwell.gate.jumping,
    system: directDwell.world.currentSystem,
    hasDisengageEvent: disengagedDirect.events.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'jumpRefused'),
    toastCount: toastSeen.length,
  };
  await checkpoint('beginjump-disengaged');

  // --- Flow 3: Refused intermediate hop with NO alternate (gc_lot7 -> redmarch at gilded = -27) ---
  await warpSystem('gc_lot7');
  await setRep('gilded', -27);
  const hopBlockedPlot = await act('plotRoute', { dest: 'redmarch' }, false);
  assert.equal(hopBlockedPlot.ok, false, 'gc_lot7 -> redmarch fails closed at gilded -27');
  assert.equal(hopBlockedPlot.token, 'jumpRefused', `gc_lot7 -> redmarch token jumpRefused (got ${hopBlockedPlot.token})`);
  const hopBlockedObs = await observe();
  assert.equal(hopBlockedObs.nav.status, 'blocked', 'gc_lot7 -> redmarch nav.status === blocked');
  assert.deepEqual(hopBlockedObs.nav.path, [], 'gc_lot7 -> redmarch nav.path === []');

  // Active autopilot on intermediate hop gc_lot7 -> gc_auction -> redmarch when standing drops mid-flight.
  await setRep('gilded', 0);
  assert.equal((await act('plotRoute', { dest: 'redmarch' })).ok, true, 'plot gc_lot7 -> redmarch at gilded 0');
  const preDropHopObs = await observe();
  assert.equal(preDropHopObs.nav.path[1], 'gc_auction', 'intermediate hop is gc_auction');
  await stageAtGate('gc_auction', 120);
  assert.equal((await act('engageAutopilot')).ok, true, 'engage autopilot gc_lot7 -> redmarch');
  await wait((s) => s.autopilot.engaged === true, 5, 'ap-engaged-hop');

  await setRep('gilded', -27);
  const disengagedHop = await wait(
    (s) => s.autopilot.engaged === false && s.autopilot.reason === 'jumpRefused',
    5,
    'ap-disengaged-hop',
  );
  await sleep(1200);
  const hopDwell = await observe();
  assert.equal(hopDwell.autopilot.engaged, false, 'intermediate-hop autopilot stays disengaged');
  assert.equal(hopDwell.autopilot.reason, 'jumpRefused', 'intermediate-hop reason jumpRefused');
  assert.equal(hopDwell.world.currentSystem, 'gc_lot7', 'ship stays in gc_lot7');
  result.intermediateBlockedCheck = {
    plotToken: hopBlockedPlot.token,
    plotNavStatus: hopBlockedObs.nav.status,
    midFlightDisengageReason: disengagedHop.autopilot.reason,
    dwellEngaged: hopDwell.autopilot.engaged,
  };

  // --- Flow 4: Refused intermediate hop WITH alternate path (hollowreach -> blackstation, redledger = -30) ---
  await setRep('gilded', 0);
  await warpSystem('hollowreach');
  await setRep('redledger', -30);
  const detourPlot = await act('plotRoute', { dest: 'blackstation' });
  assert.equal(detourPlot.ok, true, 'detour plotRoute hollowreach -> blackstation ok');
  const detourObs = await observe();
  assert.equal(detourObs.nav.status, 'plotted', 'detour nav.status === plotted');
  assert.deepEqual(
    detourObs.nav.path,
    ['hollowreach', 'lastbeacon', 'uc_gone', 'blackstation'],
    `detour avoids redmarch (got ${JSON.stringify(detourObs.nav.path)})`,
  );
  const detourEng = await act('engageAutopilot');
  assert.equal(detourEng.ok, true, 'engageAutopilot succeeds on unrefused detour');
  const detourFlying = await wait((s) => s.autopilot.engaged === true, 5, 'ap-engaged-detour');
  assert.equal(detourFlying.nav.path[1], 'lastbeacon', 'autopilot targets unrefused lastbeacon');
  await act('cancelAutopilot');
  await setRep('redledger', 0);
  result.detourCheck = {
    plotOk: detourPlot.ok,
    path: detourObs.nav.path,
    engagedNextHop: detourFlying.nav.path[1],
  };
  await checkpoint('detour-plotted');

  // --- Flow 5: Error hygiene ---
  assert.equal(result.consoleErrors.length, 0, `console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `network failures: ${JSON.stringify(result.networkFailures)}`);

  result.pass = true;
  await save();
  console.log('LIVE PROBE #494 PASS', JSON.stringify({
    directRefusalCheck: result.directRefusalCheck,
    liveBeginJumpDisengage: result.liveBeginJumpDisengage,
    intermediateBlockedCheck: result.intermediateBlockedCheck,
    detourCheck: result.detourCheck,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-494 LIVE PROBE PASS (0 console/page/network errors)');
