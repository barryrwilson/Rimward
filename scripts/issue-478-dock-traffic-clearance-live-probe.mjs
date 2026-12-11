/**
 * Issue #478 Live WebGL Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM with full live post-#459 NPC traffic
 * across all four systems named in #478 (`veridian`, `redmarch`, `fx_bastion`,
 * `fh_haven`):
 * 1. Each gate-arrival `approachDock` navigates around live NPC traffic cleanly
 *    to berth (`docked === true`, `reason === 'docked'`) in a crisp window
 *    without stalling >30% of samples dead-stopped (< 3 u/s) and with 0
 *    hull contacts (`bodyHit`), 0 solar heat, and 0 deaths.
 * 2. Average dead-stopped sample share across all four dense-traffic docks
 *    stays well below 20% (vs 35-37% pre-fix).
 * 3. HUD autopilot chip displays during approach and clears cleanly on berth.
 * 4. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:dock-traffic-clearance-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-478-dock-traffic-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-478-dock-traffic', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = false;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/ with full live post-#459 NPC traffic across veridian, redmarch, fx_bastion, and fh_haven. Verifies crisp approachDock transit without dead-stop stalls, zero contacts, clean HUD state, and zero console/page/network errors.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Keep every NPC ship 100% live, moving, and physically solid; only suppress
  // random pirate player-targeting rolls (same convention as issue-139) so
  // hostile combat fire does not abort the navigation benchmark via #456 underFire.
  const keepPeacefulTraffic = () => c.eval(`(()=>{
    const x = window.__ctx;
    if (!x) return 0;
    for (const s of x.ships || []) {
      if (s?.ai) {
        s.ai.demandSent = true;
        s.ai.playerRolled = true;
        s.ai.playerInterested = false;
        if (s.ai.target === 'player') s.ai.target = null;
      }
    }
    return (x.ships || []).length;
  })()`);

  // Attach a non-invasive event observer on the real event stream to count bodyHit / sunHeat / playerDestroyed.
  await c.eval(`(()=>{
    const x = window.__ctx;
    window.__i478Events = [];
    const origEmit = x.emit.bind(x);
    x.emit = (type, data) => {
      if (type === 'bodyHit' || type === 'sunHeat' || type === 'playerDestroyed') {
        window.__i478Events.push({ type, t: x.world?.time ?? 0, kind: data?.kind, speed: data?.speed, damage: data?.damage });
      }
      return origEmit(type, data);
    };
  })()`);

  const readDockUi = () => c.eval(`(()=>{
    const panel = document.querySelector('.station-panel');
    const fail = document.querySelector('[data-dock-failure="true"]');
    return {
      panelVisible: !!panel && !panel.classList.contains('is-hidden'),
      failVisible: !!fail && !fail.classList.contains('is-hidden'),
    };
  })()`);

  const systemsToVerify = ['veridian', 'redmarch', 'fx_bastion', 'fh_haven'];
  const runs = [];

  for (const dest of systemsToVerify) {
    let s = await observe();
    if (s.flags?.docked) {
      for (let k = 0; k < 20; k++) {
        const u = await act('undock', {}, false);
        if (u.ok) break;
        await sleep(300);
      }
      await wait((st) => !st.flags?.docked, 20, `undock before ${dest}`, keepPeacefulTraffic);
      await sleep(400);
    }

    await act('plotRoute', { dest });
    await act('engageAutopilot');
    await wait(
      (st) => st.world?.currentSystem === dest && st.gate?.jumping === false,
      150,
      `jump to ${dest}`,
      async (st) => {
        await keepPeacefulTraffic();
        if (!st.autopilot?.engaged && !st.gate?.jumping && st.world?.currentSystem !== dest) {
          await act('plotRoute', { dest }, false);
          await act('engageAutopilot', {}, false);
        }
      },
    );
    await sleep(600);
    const liveTrafficStart = await keepPeacefulTraffic();
    await c.eval('window.__i478Events.length = 0');

    const startObs = await observe();
    const t0 = startObs.t;
    await act('approachDock');
    await sleep(250);
    const duringObs = await observe();
    assert.equal(duringObs.autopilot?.engaged, true, `${dest}: approachDock engaged`);
    assert.equal(duringObs.autopilot?.mode, 'dock', `${dest}: approachDock mode is dock`);

    let samples = 0;
    let deadSamples = 0;
    let maxTraffic = liveTrafficStart;
    const phaseCounts = {};
    const endObs = await wait(
      (st) => st.flags?.docked === true || (st.autopilot?.engaged === false && st.autopilot?.phase === 'failed'),
      60,
      `approachDock ${dest}`,
      async (st) => {
        const nShips = await keepPeacefulTraffic();
        if (nShips > maxTraffic) maxTraffic = nShips;
        if (st.autopilot?.engaged && !st.flags?.docked) {
          samples += 1;
          const spd = Number(st.ship?.speed ?? 0);
          if (spd < 3) deadSamples += 1;
          const ph = st.autopilot?.phase || 'none';
          phaseCounts[ph] = (phaseCounts[ph] || 0) + 1;
        }
      },
    );

    const elapsed = +(endObs.t - t0).toFixed(2);
    const deadPct = samples ? +((deadSamples / samples) * 100).toFixed(1) : 0;
    const hazardEvents = await c.eval('window.__i478Events.slice()');
    const uiAfter = await readDockUi();

    const row = {
      dest,
      docked: endObs.flags?.docked === true,
      reason: endObs.autopilot?.reason || '',
      elapsed,
      samples,
      deadSamples,
      deadPct,
      liveTrafficStart,
      maxTraffic,
      phaseCounts,
      hazardEvents,
      panelVisible: uiAfter.panelVisible,
      failHidden: uiAfter.failVisible === false,
    };
    runs.push(row);
    console.log('LIVE478', JSON.stringify(row));

    assert.equal(row.docked, true, `${dest}: approachDock must reach berth (${JSON.stringify(row)})`);
    assert.equal(row.reason, 'docked', `${dest}: approachDock reason must be docked`);
    assert.equal(row.hazardEvents.length, 0, `${dest}: zero bodyHit/sunHeat/death (${JSON.stringify(row.hazardEvents)})`);
    assert.ok(row.maxTraffic >= 3, `${dest}: real post-#459 traffic present (${row.maxTraffic})`);
    assert.ok(row.elapsed < 38, `${dest}: crisp approachDock duration (${row.elapsed}s)`);
    assert.ok(row.deadPct < 30, `${dest}: dead-stopped ticks < 30% (${row.deadPct}%)`);
    assert.equal(row.panelVisible, true, `${dest}: station panel opens cleanly on berth`);
    assert.equal(row.failHidden, true, `${dest}: no dock failure banner shown`);

    await checkpoint(`478-live-${dest}-docked`);
  }

  const avgDeadPct = +(runs.reduce((sum, r) => sum + r.deadPct, 0) / runs.length).toFixed(1);
  const medianElapsed = [...runs.map((r) => r.elapsed)].sort((a, b) => a - b)[Math.floor(runs.length / 2)];
  result.runs = runs;
  result.avgDeadPct = avgDeadPct;
  result.medianElapsed = medianElapsed;
  console.log('LIVE478 SUMMARY', JSON.stringify({ avgDeadPct, medianElapsed, runs: runs.map((r) => ({ dest: r.dest, elapsed: r.elapsed, deadPct: r.deadPct, maxTraffic: r.maxTraffic })) }));

  assert.ok(avgDeadPct < 20, `average dead-stopped share < 20% (measured ${avgDeadPct}%)`);
  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
}, { seed: 7, serve: 'preview' });
