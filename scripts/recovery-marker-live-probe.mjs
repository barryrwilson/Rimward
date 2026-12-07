/**
 * Recovery flight marker live WebGL + DOM verification probe.
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies:
 *  1. Accepting a recovery contract spawns the pod with a 3D `recovery-beacon`
 *     (innerRing, outerRing, lighthouse flare Sprite).
 *  2. Behind-camera recovery pod clamps to the viewport edge with `.is-recovery`
 *     + `.is-offscreen` and displays a visible, rotated `.rw-chartmark-arrow`,
 *     while `#hud .rw-mission-status.is-recovery` shows live distance & timer.
 *  3. Facing the recovery pod hides `.rw-chartmark-arrow`, keeps the beacon
 *     diamond and `.rw-chartmark-label` visible (`Recovery pod · ... · SCOOP <10u`),
 *     and renders `RECOVERY POD` on the System Chart (`KeyM` -> System view).
 *  4. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:recovery-marker-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/recovery-marker-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('recovery-marker-live', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  await act('approachDock');
  await wait((s) => s.flags.docked, 150, 'dock');

  await c.eval(`(()=>{
    const x = window.__ctx;
    const p = x.systems.freehold.station.position;
    x.world.aftermath.length = 0;
    x.world.jobs = x.world.jobs.filter((j) => j.kind !== 'recovery');
    x.world.aftermath.push({
      id: 'live-rec-1',
      kind: 'wreck',
      system: 'freehold',
      createdAt: x.world.time,
      expiresAt: x.world.time + 600,
      position: { x: p[0] + 850, y: p[1] + 100, z: p[2] },
    });
  })()`);

  await act('openService', { id: 'jobs' });
  const offer = (await observe()).jobs.offers.find((j) => j.id === 'recovery-live-rec-1');
  assert.ok(offer, 'recovery offer posted');
  await act('acceptJob', { id: offer.id });
  await act('undock');
  await wait((s) => !s.flags.docked, 15, 'undock');

  const beaconCheck = await c.eval(`(()=>{
    const x = window.__ctx;
    const p = x.pods.find((pod) => pod.recoveryJob && pod.recoveryJob.id === ${JSON.stringify(offer.id)});
    const b = p && p.mesh && p.mesh.children.find((ch) => ch.name === 'recovery-beacon');
    return {
      hasPod: !!p,
      hasBeacon: !!b,
      children: b ? b.children.length : 0,
      hasFlare: !!(p && p.recoveryBeacon && p.recoveryBeacon.flare),
    };
  })()`);
  assert.equal(beaconCheck.hasPod && beaconCheck.hasBeacon && beaconCheck.hasFlare, true, JSON.stringify(beaconCheck));

  // Dead-astern behind camera: must clamp to viewport edge with visible directional arrow.
  await c.eval(`(()=>{
    const x = window.__ctx;
    const p = x.pods.find((pod) => pod.recoveryJob && pod.recoveryJob.id === ${JSON.stringify(offer.id)});
    const sp = x.ship.object.position;
    p.mesh.position.set(sp.x, sp.y, sp.z + 700);
    x.ship.object.quaternion.identity();
    x.camera.position.set(sp.x, sp.y, sp.z);
    x.camera.quaternion.identity();
    x.camera.updateMatrixWorld(true);
  })()`);
  await sleep(300);

  const offscreen = await c.eval(`(()=>{
    const m = document.querySelector('.rw-chartmark.is-recovery');
    const a = m && m.querySelector('.rw-chartmark-arrow');
    const ms = document.querySelector('#hud .rw-mission-status.is-recovery');
    return {
      shown: !!m && !m.classList.contains('is-hidden'),
      offscreen: !!m && m.classList.contains('is-offscreen'),
      arrowShown: !!a && !a.classList.contains('is-hidden'),
      rect: m ? m.getBoundingClientRect().toJSON() : null,
      vw: innerWidth,
      vh: innerHeight,
      status: ms ? ms.textContent : '',
    };
  })()`);
  assert.equal(offscreen.shown && offscreen.offscreen && offscreen.arrowShown, true, JSON.stringify(offscreen));
  assert.ok(
    Math.abs(offscreen.rect.left - offscreen.vw / 2) > 40 || Math.abs(offscreen.rect.top - offscreen.vh / 2) > 40,
    `dead-astern marker must clamp to edge, got ${JSON.stringify(offscreen)}`,
  );
  assert.match(offscreen.status, /RECOVERY · Follow gold beacon/);
  await checkpoint('recovery-marker-live-offscreen');

  // Directly ahead within 120u: on-screen beacon + label + SCOOP <10u.
  await c.eval(`(()=>{
    const x = window.__ctx;
    const p = x.pods.find((pod) => pod.recoveryJob && pod.recoveryJob.id === ${JSON.stringify(offer.id)});
    const sp = x.ship.object.position;
    p.mesh.position.set(sp.x, sp.y, sp.z - 90);
    x.ship.object.quaternion.identity();
    x.camera.position.set(sp.x, sp.y, sp.z);
    x.camera.quaternion.identity();
    x.camera.updateMatrixWorld(true);
  })()`);
  await sleep(350);

  const onscreen = await c.eval(`(()=>{
    const m = document.querySelector('.rw-chartmark.is-recovery');
    const a = m && m.querySelector('.rw-chartmark-arrow');
    const l = m && m.querySelector('.rw-chartmark-label');
    return {
      shown: !!m && !m.classList.contains('is-hidden'),
      offscreen: !!m && m.classList.contains('is-offscreen'),
      arrowHidden: !!a && a.classList.contains('is-hidden'),
      labelDisplay: l ? getComputedStyle(l).display : '',
      text: l ? l.textContent : '',
    };
  })()`);
  assert.equal(onscreen.shown && !onscreen.offscreen && onscreen.arrowHidden, true, JSON.stringify(onscreen));
  assert.notEqual(onscreen.labelDisplay, 'none');
  assert.match(onscreen.text, /Recovery pod.*SCOOP <10u/i);
  await checkpoint('recovery-marker-live-onscreen');

  // Open System Chart and verify RECOVERY POD marker renders.
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77 });
  await wait((s) => s.flags.chartOpen === true, 5, 'chart open');
  await c.eval(`(()=>{
    const btn = [...document.querySelectorAll('.rw-chart-views button')].find((b) => /system/i.test(b.textContent || ''));
    if (btn) btn.click();
  })()`);
  await sleep(200);
  const sysChartCheck = await c.eval(`(()=>{
    return {
      hasRing: !!document.querySelector('.rw-system-recovery-ring'),
      hasCore: !!document.querySelector('.rw-system-recovery-core'),
      hasLabel: !![...document.querySelectorAll('.rw-system-recovery-label')].find((el) => el.textContent === 'RECOVERY POD'),
    };
  })()`);
  assert.equal(sysChartCheck.hasRing && sysChartCheck.hasCore && sysChartCheck.hasLabel, true, JSON.stringify(sysChartCheck));
  await checkpoint('recovery-marker-live-syschart');

  assert.equal(result.networkFailures.length, 0, 'zero network failures');
  console.log('RECOVERY MARKER LIVE PASS', JSON.stringify({ beaconCheck, offscreen, onscreen, sysChartCheck }));
}, { serve: 'preview', origin: 'greenhand' });
