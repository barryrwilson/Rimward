/**
 * Issue #456 Live WebGL Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM:
 * 1. Plotting a 2-hop route (`freehold -> veridian -> redmarch`) without a
 *    queued dock keeps autopilot engaged across the intermediate `veridian`
 *    jump (`.rw-autopilot` chip remains visible and `nav.autopilot === true`)
 *    and flies automatically to `redmarch`, disengaging cleanly on arrival.
 * 2. Hostile `npcFire` targeting `'player'` while autopilot is engaged
 *    immediately disengages autopilot (`reason: 'underFire'`), hides the AP
 *    chip, and renders the `.warn` taking-fire HUD toast.
 * 3. Human `Escape` (`reason: 'cancel'`) and manual helm input (`KeyD`,
 *    `reason: 'input'`) disengage autopilot cleanly in live Chromium.
 * 4. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:autopilot-continuity-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-456-autopilot-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-456-autopilot', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies multi-hop unqueued autopilot continuity across warps, hostile-fire disengage + HUD toast, Escape cancel, and manual helm takeover with zero console/page/network errors.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Launch into open space and keep ambient pirates away during the route leg.
  const s0 = await observe();
  if (s0.flags?.docked) {
    await act('undock');
    await wait((s) => !s.flags.docked, 15, 'undock');
  }
  const isolateTraffic = () => c.eval(`(()=>{
    const x=window.__ctx;
    for(const s of x.ships){
      if(s?.object)s.object.position.set(9000,9000,9000);
      if(s?.ai){s.ai.target=null;s.ai.mode='patrol';}
    }
    x.flags.combat=false;
  })()`);
  await isolateTraffic();

  const readHudAp = () => c.eval(`(()=>{
    const chip=document.querySelector('#hud .rw-autopilot');
    const toasts=[...document.querySelectorAll('#hud .rw-toast')].map((el)=>({
      cls:el.className,
      text:el.textContent?.trim()||'',
    }));
    return {
      chipVisible:!!chip&&!chip.classList.contains('is-hidden'),
      chipText:chip?.textContent?.trim()||'',
      toasts,
    };
  })()`);

  // ---- 1. Unqueued 2-hop route persists through intermediate jump ----
  await act('plotRoute', { dest: 'redmarch' });
  await act('engageAutopilot');

  const mid = await wait(
    (s) => s.world?.currentSystem === 'veridian' && s.gate?.jumping === false,
    90,
    'arrive intermediate veridian',
    async () => { await isolateTraffic(); },
  );
  assert.equal(mid.nav?.autopilot, true, 'nav.autopilot stays true in intermediate veridian');
  assert.equal(mid.autopilot?.engaged, true, 'autopilot.engaged stays true in intermediate veridian');
  assert.equal(mid.nav?.dest, 'redmarch');
  const midHud = await readHudAp();
  assert.equal(midHud.chipVisible, true, 'HUD autopilot chip stays visible in intermediate system');
  await checkpoint('456-live-intermediate-veridian');

  const arrived = await wait(
    (s) => s.world?.currentSystem === 'redmarch' && s.gate?.jumping === false && s.autopilot?.engaged === false,
    90,
    'arrive final redmarch',
    async () => { await isolateTraffic(); },
  );
  assert.equal(arrived.nav?.status, 'arrived');
  assert.equal(arrived.nav?.autopilot, false);
  assert.equal(arrived.autopilot?.reason, 'arrive');
  assert.equal(arrived.flags?.docked, false);
  const arrivedHud = await readHudAp();
  assert.equal(arrivedHud.chipVisible, false, 'HUD autopilot chip hides on arrival');
  await checkpoint('456-live-arrived-redmarch');

  // ---- 2. Hostile npcFire disengages autopilot & surfaces warn toast ----
  await act('plotRoute', { dest: 'freehold' });
  await act('engageAutopilot');
  await wait((s) => s.autopilot?.engaged === true, 5, 're-engage autopilot');
  await c.eval(`(()=>{
    const x=window.__ctx;
    x.emit('npcFire',{ship:{id:'live-456-raider',state:{faction:'redledger'}},weapon:'cannon',target:'player'});
  })()`);
  const afterFire = await wait(
    (s) => s.autopilot?.engaged === false && s.autopilot?.reason === 'underFire',
    5,
    'underFire disengage',
  );
  assert.equal(afterFire.nav?.autopilot, false);
  const fireHud = await readHudAp();
  assert.equal(fireHud.chipVisible, false, 'AP chip hides on underFire disengage');
  assert.ok(
    fireHud.toasts.some((t) => t.cls.includes('warn') && t.text.includes('Autopilot disengaged — taking fire.')),
    `expected warn toast on underFire, got ${JSON.stringify(fireHud.toasts)}`,
  );
  await checkpoint('456-live-under-fire');

  // ---- 3. Human Escape and manual helm takeover ----
  await act('engageAutopilot');
  await wait((s) => s.autopilot?.engaged === true, 5, 'engage before Escape');
  await c.eval('window.__ctx.agent.optIn = false;');
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  const afterEsc = await wait((s) => s.autopilot?.engaged === false, 5, 'Escape disengage');
  assert.equal(afterEsc.autopilot?.reason, 'cancel', 'Escape sets reason cancel for human autopilot');

  await c.eval('window.__ctx.agent.optIn = true;');
  await act('engageAutopilot');
  await wait((s) => s.autopilot?.engaged === true, 5, 'engage before KeyD');
  await c.eval('window.__ctx.agent.optIn = false;');
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
  const afterHelm = await wait((s) => s.autopilot?.engaged === false, 5, 'KeyD helm disengage');
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
  assert.equal(afterHelm.autopilot?.reason, 'input', 'manual KeyD sets reason input');

  await sleep(200);
  assert.equal(result.networkFailures.length, 0, 'zero network failures');
}, { serve: 'preview', origin: 'greenhand' });
