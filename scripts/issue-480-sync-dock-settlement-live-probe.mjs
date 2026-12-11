/**
 * Live Browser Verification Probe for Issue #480:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies two live WebGL + HUD + Station + Agent API flows:
 *  1. Fast `< 0.1 s` dock -> undock with a live collected `recovery` contract:
 *     - Accept Freehold recovery (`375 UU`), undock, fly via public bearing and
 *       scoop the recovery pod in live flight (`job.collected === true`).
 *     - Dock at Freehold and IMMEDIATELY (within `< 100 ms` of docking — far
 *       below the old `500 ms` `jobTick` interval!) confirm `credits` increased
 *       by exact `+375 UU`, contracted canisters turned in, `jobState.pay === 375`
 *       landed in `observe().events`, `localStorage` autosave already persisted
 *       the settled credits & `'done'` state, and immediately call `undock()`.
 *     - Confirm after undock and 1.5 s of flight that credits remain exact
 *       (never left unpaid, never double-paid).
 *  2. Immediate `Outfitting` open on dock:
 *     - Stage & collect a second recovery at Freehold, dock, and immediately
 *       open `Outfitting` with 0 delay on the dock transition.
 *     - Confirm credits (both `observe().world.credits` and rendered station UI)
 *       already include `+375 UU` on open, and stay constant (`delta === 0`)
 *       across 1.5 s of periodic ticks (no mid-transaction credit jump).
 *  3. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:sync-dock-settlement-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-480-sync-dock-settlement-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-480-sync-dock-settlement', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live <0.1 s dock->undock synchronous recovery settlement (+375 UU, canister turn-in, #471 jobState.pay, autosave) and immediate Outfitting open on dock with zero mid-transaction credit jumps and 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Helper: stage a wreck at freehold ~520 u from station, clear nearby ships.
  const stageFreeholdWreck = (wreckId) => c.eval(`(()=>{
    const x = window.__ctx;
    const sp = x.systems.freehold.station.position;
    x.world.epics = {};
    x.world.aftermath = x.world.aftermath.filter((a) => a.system !== 'freehold');
    x.world.jobs = x.world.jobs.filter((j) => j.kind !== 'recovery');
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
    x.world.aftermath.push({
      id: ${JSON.stringify(wreckId)},
      kind: 'wreck',
      system: 'freehold',
      createdAt: x.world.time,
      expiresAt: x.world.time + 600,
      position: { x: sp[0] + 520, y: sp[1] + 40, z: sp[2] },
    });
    return true;
  })()`);

  let controlSeq = 0;
  const flyAndScoop = async (jobId) => {
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
      const snap = await observe();
      const active = snap.jobs.active.find((j) => j.id === jobId);
      if (active?.collected) {
        await act('setControl', { seq: ++controlSeq, ttl: 2, steerX: 0, steerY: 0, throttle: 0 });
        return snap;
      }
      const obj = active?.objective;
      assert.ok(obj?.bearing, `active recovery bearing present: ${JSON.stringify(active)}`);
      const [x, y, z] = obj.bearing;
      const steerX = Math.max(-1, Math.min(1, Math.atan2(x, -z) * 1.6));
      const steerY = Math.max(-1, Math.min(1, -Math.atan2(y, Math.hypot(x, z)) * 1.6));
      const desiredSpeed = Math.max(4, Math.min(110, (obj.range - 3) * 0.22));
      const throttle = z < -0.9 && snap.ship.speed < desiredSpeed + 2
        ? Math.max(0.02, Math.min(0.55, (obj.range - 2) / 900))
        : 0;
      await act('setControl', { seq: ++controlSeq, ttl: 2, steerX, steerY, throttle });
      await sleep(160);
    }
    throw new Error(`Timed out scooping ${jobId}`);
  };

  // ---- Flow 1: Live scoop + < 0.1 s dock -> undock synchronous settlement ---
  await act('approachDock');
  await wait((s) => s.flags.docked, 120, 'initial freehold dock');
  await c.eval('window.__ctx.cargo.length = 0');
  await stageFreeholdWreck('aft-480-live-fast');
  await act('openService', { id: 'jobs' });
  await sleep(250);

  let snap = await checkpoint('01-fast-recovery-offered');
  const fastOffer = snap.jobs.offers.find((j) => j.id === 'recovery-aft-480-live-fast');
  assert.ok(fastOffer && fastOffer.reward === 375, `freehold 375 UU recovery offered: ${JSON.stringify(fastOffer)}`);
  assert.equal((await act('acceptJob', { id: fastOffer.id })).ok, true);
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock for fast recovery');

  await flyAndScoop(fastOffer.id);
  snap = await checkpoint('02-fast-recovery-collected');
  const beforeFastCredits = snap.world.credits;

  // Position safely in berth zone and execute a single tight < 0.1 s dock -> inspect -> undock
  // inside Chromium's rAF loop so the dwell is measured directly in real sim & wall time.
  const fastResult = await c.eval(`(async () => {
    const x = window.__ctx;
    const sp = x.systems.freehold.station.position;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
    x.ship.object.position.set(sp[0] + 36, sp[1], sp[2]);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    // Wait for station.update() to latch ctx.station.inZone = true before calling act('dock').
    await new Promise((resolve, reject) => {
      let frames = 0;
      const waitZone = () => {
        frames++;
        if (x.station.inZone) return resolve();
        if (frames > 30) return reject(new Error('inZone never latched'));
        requestAnimationFrame(waitZone);
      };
      requestAnimationFrame(waitZone);
    });
    const t0Wall = performance.now();
    const t0Sim = x.world.time;
    const dockRes = window.rimward.act({ v: 2, name: 'dock', args: {} });
    if (!dockRes.ok) throw new Error('act(dock) refused: ' + JSON.stringify(dockRes));
    // Wait strictly for the very first animation frame where flags.docked flips true.
    await new Promise((resolve, reject) => {
      let frames = 0;
      const poll = () => {
        frames++;
        if (x.flags.docked) return resolve();
        if (frames > 30) return reject(new Error('dock never latched within 30 frames'));
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    });
    const tDockWall = performance.now();
    const tDockSim = x.world.time;
    const obsDocked = window.rimward.observe();
    const saved = JSON.parse(localStorage.getItem('rimward-save-v1') || 'null');
    const undockRes = window.rimward.act({ v: 2, name: 'undock', args: {} });
    const tUndockWall = performance.now();
    const tUndockSim = x.world.time;
    return {
      dockRes,
      undockRes,
      dwellWallMs: tUndockWall - tDockWall,
      totalWallMs: tUndockWall - t0Wall,
      dwellSimSec: tUndockSim - tDockSim,
      simToDockSec: tDockSim - t0Sim,
      creditsOnDock: obsDocked.world.credits,
      activeCountOnDock: obsDocked.jobs.active.filter((j) => j.id === ${JSON.stringify(fastOffer.id)}).length,
      cargoOnDock: obsDocked.world.cargo,
      receiptOnDock: obsDocked.events.find((e) => e.type === 'jobState' && e.id === ${JSON.stringify(fastOffer.id)}) || null,
      savedCreditsOnDock: saved?.world?.credits ?? null,
      savedJobStateOnDock: saved?.world?.jobs?.find((j) => j.id === ${JSON.stringify(fastOffer.id)})?.state ?? null,
      dockedAfterUndock: x.flags.docked,
    };
  })()`);

  result.fastDockUndock = fastResult;
  assert.equal(fastResult.dockRes.ok, true, `dock ok: ${JSON.stringify(fastResult.dockRes)}`);
  assert.equal(fastResult.undockRes.ok, true, `immediate undock ok: ${JSON.stringify(fastResult.undockRes)}`);
  assert.equal(fastResult.dockedAfterUndock, false, 'ship actually undocked');
  assert.ok(fastResult.dwellWallMs < 100, `berth dwell ${fastResult.dwellWallMs.toFixed(1)} ms < 100 ms`);
  assert.ok(fastResult.dwellSimSec < 0.1, `sim dwell ${fastResult.dwellSimSec.toFixed(4)} s < 0.1 s`);
  assert.equal(fastResult.creditsOnDock - beforeFastCredits, 375, 'exact +375 UU credited synchronously on dock frame');
  assert.equal(fastResult.activeCountOnDock, 0, 'recovery cleared from active jobs synchronously on dock frame');
  assert.equal(fastResult.cargoOnDock.filter((r) => r.commodity === 'refinedMetals').length, 0, '2 contracted canisters turned in synchronously');
  assert.ok(
    fastResult.receiptOnDock && fastResult.receiptOnDock.outcome === 'done' && fastResult.receiptOnDock.pay === 375,
    `#471 jobState.pay === 375 on dock frame: ${JSON.stringify(fastResult.receiptOnDock)}`,
  );
  assert.equal(fastResult.savedCreditsOnDock, beforeFastCredits + 375, 'autosave persisted post-settlement credits before undock');
  assert.equal(fastResult.savedJobStateOnDock, 'done', 'autosave persisted done state before undock');

  // Verify 1.5 s of subsequent flight neither loses nor double-pays the payout.
  await sleep(1500);
  snap = await checkpoint('03-after-fast-undock-flight');
  assert.equal(snap.world.credits, beforeFastCredits + 375, 'credits steady after fast undock (no double-pay)');
  assert.equal(
    snap.events.filter((e) => e.type === 'jobState' && e.id === fastOffer.id).length,
    1,
    'exactly one jobState receipt across the whole cycle',
  );

  // ---- Flow 2: Immediate Outfitting open on dock (0 mid-transaction jump) ---
  await act('approachDock');
  await wait((s) => s.flags.docked, 120, 'redock for Outfitting flow');
  await stageFreeholdWreck('aft-480-live-outfit');
  await act('openService', { id: 'jobs' });
  await sleep(250);
  const outfitOffer = (await observe()).jobs.offers.find((j) => j.id === 'recovery-aft-480-live-outfit');
  assert.ok(outfitOffer && outfitOffer.reward === 375, 'second freehold recovery offered');
  assert.equal((await act('acceptJob', { id: outfitOffer.id })).ok, true);
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock for Outfitting flow');

  // Scoop via live flight, then dock and immediately open Outfitting on the first docked frame.
  await flyAndScoop(outfitOffer.id);
  const beforeOutfitCredits = (await observe()).world.credits;

  const outfitOpen = await c.eval(`(async () => {
    const x = window.__ctx;
    const sp = x.systems.freehold.station.position;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
    x.ship.object.position.set(sp[0] + 36, sp[1], sp[2]);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    await new Promise((resolve, reject) => {
      let frames = 0;
      const waitZone = () => {
        frames++;
        if (x.station.inZone) return resolve();
        if (frames > 30) return reject(new Error('inZone never latched'));
        requestAnimationFrame(waitZone);
      };
      requestAnimationFrame(waitZone);
    });
    const dockRes = window.rimward.act({ v: 2, name: 'dock', args: {} });
    if (!dockRes.ok) throw new Error('act(dock) refused: ' + JSON.stringify(dockRes));
    await new Promise((resolve, reject) => {
      let frames = 0;
      const poll = () => {
        frames++;
        if (x.flags.docked) return resolve();
        if (frames > 30) return reject(new Error('dock never latched'));
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    });
    const openRes = window.rimward.act({ v: 2, name: 'openService', args: { id: 'outfitting' } });
    const obsAtOpen = window.rimward.observe();
    const panelText = document.querySelector('.screen-panel')?.textContent || '';
    return {
      dockRes,
      openRes,
      creditsAtOpen: obsAtOpen.world.credits,
      serviceAtOpen: obsAtOpen.station.service,
      panelShowsSettledCredits: panelText.includes(String(obsAtOpen.world.credits)),
      receiptAtOpen: obsAtOpen.events.find((e) => e.type === 'jobState' && e.id === ${JSON.stringify(outfitOffer.id)}) || null,
    };
  })()`);

  assert.equal(outfitOpen.dockRes.ok, true);
  assert.equal(outfitOpen.openRes.ok, true);
  assert.equal(outfitOpen.serviceAtOpen, 'outfitting');
  assert.equal(outfitOpen.creditsAtOpen - beforeOutfitCredits, 375, 'Outfitting opened with post-settlement credits');
  assert.equal(outfitOpen.panelShowsSettledCredits, true, 'rendered Outfitting panel already shows settled credits');
  assert.ok(outfitOpen.receiptAtOpen && outfitOpen.receiptAtOpen.pay === 375, 'jobState.pay ready when Outfitting opened');

  // Wait 1.5 s (3x old 0.5 s throttle) while Outfitting stays open -> 0 mid-transaction credit jump.
  await sleep(1500);
  snap = await checkpoint('04-outfitting-no-credit-jump');
  assert.equal(snap.world.credits, outfitOpen.creditsAtOpen, 'zero mid-transaction credit jump during Outfitting');
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);

  result.outfittingFlow = {
    beforeOutfitCredits,
    creditsAtOpen: outfitOpen.creditsAtOpen,
    creditsAfter1500ms: snap.world.credits,
    midTransactionDelta: snap.world.credits - outfitOpen.creditsAtOpen,
  };
  result.pass = true;
  await save();
  console.log('LIVE PROBE PASSED:', JSON.stringify({ fastDockUndock: result.fastDockUndock, outfittingFlow: result.outfittingFlow }));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-480 LIVE PROBE PASS (0 console/page/network errors)');
