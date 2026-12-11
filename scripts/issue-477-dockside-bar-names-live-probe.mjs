/**
 * Live Browser Verification Probe for Issue #477:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Visits `freehold`, `veridian`, `redmarch`, `hollowreach`, and `lastbeacon`
 * in live Chromium, docks at each station, opens the Bar pane, and verifies
 * each displays its distinct lore-appropriate bar heading cleanly with
 * 0 console/page/network errors.
 *
 * Run: npm run test:dockside-bar-names-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-477-dockside-bar-names-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const EXPECTED = [
  { sysId: 'freehold', want: 'THE SODIUM LAMP — dockside bar' },
  { sysId: 'veridian', want: 'THE GLASS CONCOURSE — dockside bar' },
  { sysId: 'redmarch', want: 'THE COPPER TALLY — dockside bar' },
  { sysId: 'hollowreach', want: 'THE SHUTTERED LANTERN — dockside bar' },
  { sysId: 'lastbeacon', want: 'THE ARC LAMP — dockside bar' },
];

const result = await runLive('issue-477-dockside-bar-names', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Docks at freehold, veridian, redmarch, hollowreach, and lastbeacon, opens the Bar pane at each, and verifies distinct live DOM & Agent API headings with 0 console/page/network errors.';
  result.networkFailures = [];
  result.bars = {};

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  const seen = new Set();
  for (let i = 0; i < EXPECTED.length; i++) {
    const { sysId, want } = EXPECTED[i];
    await c.eval(`(()=>{
      const x = window.__ctx;
      if (x.flags.docked) x.stationDesk.undock();
      if (x.world.currentSystem !== ${JSON.stringify(sysId)}) {
        x.world.currentSystem = ${JSON.stringify(sysId)};
        x.emit('systemLoaded', { to: ${JSON.stringify(sysId)} });
      }
    })()`);
    await sleep(450);
    await c.eval(`(()=>{
      const x = window.__ctx;
      const sp = x.systems[${JSON.stringify(sysId)}].station.position;
      for (const s of x.ships) {
        if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
      }
      x.ship.object.position.set(sp[0] + 190, sp[1], sp[2]);
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 0;
    })()`);
    await act('approachDock');
    await wait((s) => s.flags.docked && s.world.currentSystem === sysId, 120, `dock at ${sysId}`);
    await act('openService', { id: 'bar' });
    await sleep(250);

    const domBar = await c.eval(`({
      heading: document.querySelector('.station-overlay .screen-sub')?.textContent || '',
      hint: document.querySelector('.station-overlay .bar-hint')?.textContent || '',
      hasRoundBtn: Array.from(document.querySelectorAll('.station-overlay button')).some((b) => /Buy a round/.test(b.textContent || '')),
    })`);
    const snap = await checkpoint(`0${i + 1}-bar-${sysId}`);
    assert.equal(domBar.heading, want, `${sysId} DOM heading: got ${JSON.stringify(domBar.heading)}`);
    assert.ok(domBar.hint.trim().length > 10, `${sysId} bar hint present`);
    assert.equal(domBar.hasRoundBtn, true, `${sysId} Buy a round button present`);
    assert.equal(snap.station?.view?.service, 'bar', `${sysId} observe().station.view service is bar`);
    assert.ok(snap.station.view.rows.some((r) => String(r.text).includes(want)),
      `${sysId} observe().station.view contains ${want}`);
    assert.equal(seen.has(domBar.heading), false, `distinct bar heading at ${sysId}: ${domBar.heading}`);
    seen.add(domBar.heading);
    result.bars[sysId] = domBar.heading;
  }

  assert.equal(seen.size, EXPECTED.length, 'all 5 live stations showed distinct bar headings');
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.pass = true;
  await save();
  console.log('LIVE PROBE PASSED:', JSON.stringify(result.bars));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-477 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify(result.bars));
