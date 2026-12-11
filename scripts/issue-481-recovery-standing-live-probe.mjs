/**
 * Live Browser Verification Probe for Issue #481:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + HUD + Station DOM + Agent API flows:
 *  1. Jobs board standing policy note accurately displays
 *     `recovery contracts credit +1` while preserving `#377`'s
 *     `explore surveys credit +1`.
 *  2. Live Freehold recovery sortie (`freehold` -> Freehold Compact):
 *     - Accept `375 UU` Freehold recovery, undock, fly via public bearing and
 *       physically scoop the recovery pod in live flight.
 *     - Dock at Freehold and verify synchronously on dock:
 *       * `credits` increased by exact `+375 UU` (`#375` quote parity)
 *       * `observe().world.reputation.freehold.standing` increased by `+1`
 *       * all other 11 factions stayed unchanged (`delta === 0`)
 *       * `#471` `jobState.pay === 375` landed in `observe().events`
 *       * `localStorage` autosave already persisted the incremented standing
 *       * HUD comm log received `Freehold Compact standing +1.`
 *     - Open the Standing (`epics`) desk and confirm rendered UI reflects the
 *       incremented Freehold Compact standing.
 *  3. Live second-faction recovery sortie (`veridian` -> Veridian Combine):
 *     - Dock at Veridian, accept and physically scoop a Veridian recovery,
 *       redock, and verify ONLY `veridian` standing increments by `+1`
 *       (`freehold` and all other 10 factions untouched), with zero
 *       double-credit across `1.5 s` of subsequent ticks.
 *  4. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:recovery-standing-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-481-recovery-standing-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-481-recovery-standing', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies Jobs board recovery standing note, live WebGL scoop + dock recovery settlement awarding +1 dock-flag standing at both Freehold Compact (freehold) and Veridian Combine (veridian), #375 quote parity, #471 jobState.pay receipt, autosave persistence, Standing desk display, and 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Capture commLine emissions directly on the live window.__ctx event stream
  // without interfering with HUD rendering.
  await c.eval(`(() => {
    const x = window.__ctx;
    window.__probeComms = [];
    const origEmit = x.emit.bind(x);
    x.emit = (type, payload) => {
      if (type === 'commLine' && payload && typeof payload.text === 'string') {
        window.__probeComms.push(payload.text);
      }
      return origEmit(type, payload);
    };
    return true;
  })()`);

  const stageWreck = (sysId, wreckId) => c.eval(`(() => {
    const x = window.__ctx;
    const sp = x.systems[${JSON.stringify(sysId)}].station.position;
    x.world.epics = {};
    x.world.aftermath = x.world.aftermath.filter((a) => a.system !== ${JSON.stringify(sysId)});
    x.world.jobs = x.world.jobs.filter((j) => j.kind !== 'recovery');
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
    x.world.aftermath.push({
      id: ${JSON.stringify(wreckId)},
      kind: 'wreck',
      system: ${JSON.stringify(sysId)},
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

  const dockAtBerth = (sysId) => c.eval(`(async () => {
    const x = window.__ctx;
    const sp = x.systems[${JSON.stringify(sysId)}].station.position;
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
        if (frames > 45) return reject(new Error('inZone never latched'));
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
        if (frames > 45) return reject(new Error('dock never latched'));
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    });
    const obs = window.rimward.observe();
    const saved = JSON.parse(localStorage.getItem('rimward-save-v1') || 'null');
    return {
      dockRes,
      obs,
      savedReputation: saved?.world?.reputation ?? null,
      comms: window.__probeComms.slice(),
    };
  })()`);

  function standingMap(repObj) {
    const out = {};
    for (const [k, v] of Object.entries(repObj || {})) {
      out[k] = v?.standing ?? 0;
    }
    return out;
  }

  function assertOnlyMoved(before, after, expectedFac, expectedDelta, label) {
    for (const fac of Object.keys(before)) {
      const delta = (after[fac] ?? 0) - (before[fac] ?? 0);
      const want = fac === expectedFac ? expectedDelta : 0;
      assert.equal(delta, want, `${label}: ${fac} delta expected ${want}, got ${delta}`);
    }
  }

  // ---- Flow 1: Jobs board standing note & Freehold Compact (+1) recovery ---
  await act('approachDock');
  await wait((s) => s.flags.docked, 120, 'initial freehold dock');
  await c.eval('window.__ctx.cargo.length = 0');
  await stageWreck('freehold', 'aft-481-live-fh');
  await act('openService', { id: 'jobs' });
  await sleep(250);

  const boardNotes = await c.eval(
    `Array.from(document.querySelectorAll('.screen-note')).map((el) => el.textContent || '')`,
  );
  assert.ok(
    boardNotes.some((t) => t.includes('explore surveys credit +1')),
    `Jobs board note preserves explore +1: ${JSON.stringify(boardNotes)}`,
  );
  assert.ok(
    boardNotes.some((t) => t.includes('recovery contracts credit +1')),
    `Jobs board note states recovery contracts credit +1: ${JSON.stringify(boardNotes)}`,
  );
  result.boardStandingNote = boardNotes.find((t) => t.includes('recovery contracts credit +1')) || '';

  let snap = await checkpoint('01-freehold-jobs-board-note');
  const fhOffer = snap.jobs.offers.find((j) => j.id === 'recovery-aft-481-live-fh');
  assert.ok(fhOffer && fhOffer.reward === 375, `freehold 375 UU recovery offered: ${JSON.stringify(fhOffer)}`);
  assert.equal((await act('acceptJob', { id: fhOffer.id })).ok, true);
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock for freehold recovery');

  await flyAndScoop(fhOffer.id);
  snap = await checkpoint('02-freehold-recovery-scooped');
  const beforeFhCredits = snap.world.credits;
  const beforeFhRep = standingMap(snap.world.reputation);
  await c.eval('window.__probeComms.length = 0');

  const fhDock = await dockAtBerth('freehold');
  const afterFhRep = standingMap(fhDock.obs.world.reputation);
  assert.equal(fhDock.obs.world.credits - beforeFhCredits, 375, 'Freehold recovery pays exact +375 UU');
  assertOnlyMoved(beforeFhRep, afterFhRep, 'freehold', 1, 'Freehold live recovery');
  assert.equal(
    fhDock.savedReputation?.freehold,
    beforeFhRep.freehold + 1,
    `autosave persisted Freehold standing ${beforeFhRep.freehold + 1}: ${JSON.stringify(fhDock.savedReputation)}`,
  );
  const fhReceipt = fhDock.obs.events.find((e) => e.type === 'jobState' && e.id === fhOffer.id);
  assert.ok(
    fhReceipt && fhReceipt.outcome === 'done' && fhReceipt.pay === 375,
    `#471 jobState.pay === 375: ${JSON.stringify(fhReceipt)}`,
  );
  assert.ok(
    fhDock.comms.some((t) => t.includes('Salvage accounted — 375 UU from the yard. Freehold Compact standing +1.')),
    `commLine includes Freehold Compact standing +1: ${JSON.stringify(fhDock.comms)}`,
  );

  // Open Standing desk and verify UI displays updated Freehold Compact standing.
  assert.equal((await act('openService', { id: 'epics' })).ok, true);
  await sleep(200);
  const standingPanelText = await c.eval(`document.querySelector('.screen-panel')?.textContent || ''`);
  assert.ok(
    standingPanelText.includes('Freehold Compact') && standingPanelText.includes(String(afterFhRep.freehold)),
    `Standing panel shows Freehold Compact standing ${afterFhRep.freehold}: ${standingPanelText.slice(0, 300)}`,
  );
  await checkpoint('03-freehold-standing-desk');

  // ---- Flow 2: Second faction system (Veridian Combine +1) & no double-pay -
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock before switching to veridian');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.currentSystem = 'veridian';
    x.emit('systemLoaded', { to: 'veridian' });
    x.cargo.length = 0;
    return true;
  })()`);
  await sleep(300);
  await dockAtBerth('veridian');
  await stageWreck('veridian', 'aft-481-live-vr');
  await act('openService', { id: 'jobs' });
  await sleep(250);

  snap = await observe();
  const vrOffer = snap.jobs.offers.find((j) => j.id === 'recovery-aft-481-live-vr');
  assert.ok(vrOffer && vrOffer.reward === 375, `veridian 375 UU recovery offered: ${JSON.stringify(vrOffer)}`);
  assert.equal((await act('acceptJob', { id: vrOffer.id })).ok, true);
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock for veridian recovery');

  await flyAndScoop(vrOffer.id);
  snap = await observe();
  const beforeVrCredits = snap.world.credits;
  const beforeVrRep = standingMap(snap.world.reputation);
  await c.eval('window.__probeComms.length = 0');

  const vrDock = await dockAtBerth('veridian');
  const afterVrRep = standingMap(vrDock.obs.world.reputation);
  assert.equal(vrDock.obs.world.credits - beforeVrCredits, 375, 'Veridian recovery pays exact +375 UU');
  assertOnlyMoved(beforeVrRep, afterVrRep, 'veridian', 1, 'Veridian live recovery');
  assert.ok(
    vrDock.comms.some((t) => t.includes('Salvage accounted — 375 UU from the yard. Veridian Combine standing +1.')),
    `commLine includes Veridian Combine standing +1: ${JSON.stringify(vrDock.comms)}`,
  );

  // Wait 1.5 s of periodic ticks to guarantee zero double-credit of standing or credits.
  await sleep(1500);
  snap = await checkpoint('04-veridian-post-settlement-steady');
  const steadyRep = standingMap(snap.world.reputation);
  assert.deepEqual(steadyRep, afterVrRep, 'standing stays steady across 1.5 s (zero double-credit)');
  assert.equal(snap.world.credits, beforeVrCredits + 375, 'credits stay steady across 1.5 s');
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);

  result.freeholdFlow = {
    creditsDelta: fhDock.obs.world.credits - beforeFhCredits,
    freeholdBefore: beforeFhRep.freehold,
    freeholdAfter: afterFhRep.freehold,
    receipt: fhReceipt,
  };
  result.veridianFlow = {
    creditsDelta: vrDock.obs.world.credits - beforeVrCredits,
    veridianBefore: beforeVrRep.veridian,
    veridianAfter: afterVrRep.veridian,
    freeholdUnchanged: afterVrRep.freehold === beforeVrRep.freehold,
  };
  result.pass = true;
  await save();
  console.log('LIVE PROBE PASSED:', JSON.stringify({
    boardStandingNote: result.boardStandingNote,
    freeholdFlow: result.freeholdFlow,
    veridianFlow: result.veridianFlow,
  }));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-481 LIVE PROBE PASS (0 console/page/network errors)');
