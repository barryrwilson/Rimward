/**
 * Live Browser Verification Probe for Issue #487:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + Jobs UI + Agent API v2 Hunter flow:
 *  1. Freehold Landing Jobs board offers calibrated starter Hunt contracts
 *     (450-675 UU) with varied haunt phrases (lane + ore field, not 100%
 *     parked on the Veridian gate).
 *  2. Accepting an offered Hunt contract via `acceptJob`, undocking on the
 *     stock starter `light` hull (`Kestrel Mercy`, `Rim Pulse S1` Group 1),
 *     and engaging the bound quarry solo via `setCombatIntent({ intent: 'engage' })`
 *     in real WebGL flight converts the quarry into a paid kill (no 7-19 s
 *     instant gate escape, no shield-regen stalemate, no disabled-hull miss).
 *  3. Credits increase by the exact quoted hunt bounty, `jobState` `done`
 *     receipt carries the exact `pay`, and 0 console/page/network errors occur.
 *
 * Run: npm run test:hunter-balance-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-487-hunter-balance-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-487-hunter-balance', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies Freehold Hunt board varied non-gate haunts & calibrated bounties, solo starter light hull 1v1 live WebGL kill conversion under setCombatIntent engage, exact bounty credit + jobState.pay receipt, and 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Ensure docked at Freehold Landing and inspect the live Jobs board.
  const initSnap = await observe();
  if (!initSnap.flags.docked) {
    assert.equal((await act('approachDock')).ok, true, 'approachDock at freehold');
    await wait((s) => s.flags.docked, 45, 'docked');
  }
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs desk');
  await sleep(300);

  const boardAudit = await c.eval(`(() => {
    const cards = [...document.querySelectorAll('.job-detail')]
      .map((n) => String(n.textContent || ''))
      .filter((t) => /Last seen: /.test(t) && /lawful work/.test(t));
    const offers = window.rimward.observe().jobs.offers.filter((j) => j.kind === 'hunt');
    return { cards, offers };
  })()`);
  assert.ok(boardAudit.offers.length >= 2, `Freehold offers >= 2 hunts: ${JSON.stringify(boardAudit.offers)}`);
  assert.ok(
    boardAudit.offers.every((o) => o.reward >= 450 && o.reward < 700),
    `calibrated standard hunt rewards (450..675): ${JSON.stringify(boardAudit.offers.map((o) => o.reward))}`,
  );
  assert.ok(
    boardAudit.cards.every((t) => !/seen near the gate to Veridian Reach/.test(t)),
    `Freehold hunts are not parked on the Veridian gate: ${JSON.stringify(boardAudit.cards)}`,
  );
  assert.ok(
    boardAudit.cards.some((t) => /working the .+ lane/.test(t)) && boardAudit.cards.some((t) => /holding near the ore field/.test(t)),
    `Freehold hunts vary across lane and ore field: ${JSON.stringify(boardAudit.cards)}`,
  );

  // 2. Accept the first offered Hunt contract and undock on the stock starter light hull.
  const chosen = boardAudit.offers[0];
  const creditsBefore = (await observe()).world.credits;
  const acc = await act('acceptJob', { id: chosen.id });
  assert.equal(acc.ok, true, `acceptJob ${chosen.id}: ${JSON.stringify(acc)}`);
  await checkpoint('board-accepted');
  result.boardAudit = { chosen, cards: boardAudit.cards };

  assert.equal((await act('undock')).ok, true, 'undock from freehold');
  await wait((s) => !s.flags.docked, 15, 'undocked');
  assert.equal((await act('setWeaponGroup', { n: 1 })).ok, true, 'select group 1 (Rim Pulse S1)');

  // 3. Stage the live solo 1v1 encounter at the bound quarry's real haunt waypoint
  //    (clearing unrelated ambient traffic so no NPC patrol can carry the damage).
  const staged = await c.eval(`((jobId) => {
    const x = window.__ctx;
    const job = x.world.jobs.find((j) => j && j.id === jobId);
    if (!job || !job.recordId) return null;
    const bank = x.world.recordBanks[x.world.currentSystem] || x.world.records || [];
    const rec = bank.find((r) => r && r.id === job.recordId);
    if (!rec) return null;
    x.world.jumpGraceUntil = 0;
    x.world.starterGraceUntil = 0;
    if (x.world.time < 250) x.world.time = 250;
    x.asteroids.list = [];
    // Clear other live ships so the starter hull must earn the kill 100% solo.
    for (let i = x.ships.length - 1; i >= 0; i--) {
      const s = x.ships[i];
      if (!s || s.record === rec) continue;
      if (s.object && s.object.parent) s.object.parent.remove(s.object);
      if (s.record) s.record.live = false;
      x.ships.splice(i, 1);
    }
    const wp = rec.route[0];
    let live = x.ships.find((s) => s && s.record === rec);
    if (!live) {
      // Position the player right at the quarry's haunt waypoint so traffic instantiates it cleanly,
      // or locate the already-instantiated hull.
      x.ship.object.position.set(wp.x, wp.y, wp.z + 320);
      return { needInstantiate: true, recId: rec.id, name: rec.name, bounty: rec.bounty, wp };
    }
    live.object.position.set(wp.x, wp.y, wp.z);
    const sp = x.systems[x.world.currentSystem].station.position;
    const dx = sp[0] - wp.x, dz = sp[2] - wp.z;
    const len = Math.hypot(dx, dz) || 1;
    x.ship.postJumpHold = false;
    x.input.fullStop = false;
    x.ship.object.position.set(wp.x + (dx / len) * 320, wp.y, wp.z + (dz / len) * 320);
    x.ship.object.lookAt(wp.x, wp.y, wp.z);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 60;
    x.targets.current = live;
    return { needInstantiate: false, liveId: live.id, recId: rec.id, name: rec.name, bounty: rec.bounty, wp };
  })(${JSON.stringify(chosen.id)})`);
  assert.ok(staged, 'resolved bound hunt quarry record');

  if (staged.needInstantiate) {
    // Wait for traffic.js to instantiate the quarry at its real haunt waypoint
    await c.eval(`((recId, wp) => {
      const x = window.__ctx;
      const bank = x.world.recordBanks[x.world.currentSystem] || [];
      const rec = bank.find((r) => r && r.id === recId);
      if (rec) { rec.leg = 0; rec.legT = 0; rec.dir = 1; }
      x.ship.postJumpHold = false;
      x.input.fullStop = false;
      x.ship.object.position.set(wp.x, wp.y, wp.z + 300);
      x.ship.object.lookAt(wp.x, wp.y, wp.z);
      x.ship.object.rotateY(Math.PI);
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 40;
    })(${JSON.stringify(staged.recId)}, ${JSON.stringify(staged.wp)})`);

    const spawnDeadline = Date.now() + 25000;
    while (Date.now() < spawnDeadline && !staged.liveId) {
      await sleep(300);
      staged.liveId = await c.eval(`((recId) => {
        const x = window.__ctx;
        const live = x.ships.find((s) => s && s.record && s.record.id === recId);
        if (!live) return null;
        // Remove any ambient ships that spawned alongside so the duel stays 100% solo.
        for (let i = x.ships.length - 1; i >= 0; i--) {
          const s = x.ships[i];
          if (!s || s === live) continue;
          if (s.object && s.object.parent) s.object.parent.remove(s.object);
          if (s.record) s.record.live = false;
          x.ships.splice(i, 1);
        }
        const wp = live.object.position;
        x.ship.object.position.set(wp.x, wp.y, wp.z + 300);
        x.ship.object.lookAt(wp.x, wp.y, wp.z);
        x.ship.object.rotateY(Math.PI);
        x.ship.velocity.set(0, 0, 0);
        x.ship.speed = 60;
        x.targets.current = live;
        return live.id;
      })(${JSON.stringify(staged.recId)})`);
    }
  }

  assert.ok(staged.liveId, 'quarry live handle acquired');
  await sleep(250); // let HUD publish fresh aim digest

  // 4. Engage solo via Agent API setCombatIntent until quarry is destroyed & hunt pays!
  let seq = ((await observe()).control?.seq || 0) + 1;
  const engage = await act('setCombatIntent', {
    seq: seq++,
    ttl: 60,
    targetId: staged.liveId,
    intent: 'engage',
  });
  assert.equal(engage.ok, true, `setCombatIntent engage: ${JSON.stringify(engage)}`);
  await checkpoint('combat-engaged');
  result.engaged = { quarry: staged.name, bounty: staged.bounty };

  const startedAt = Date.now();
  let lastRenew = Date.now();
  let paidReceipt = null;
  let finalObs = null;

  while (Date.now() - startedAt < 110000) {
    await sleep(300);
    const s = await observe();
    const recState = await c.eval(`((recId) => {
      const x = window.__ctx;
      const bank = x.world.recordBanks[x.world.currentSystem] || [];
      const rec = bank.find((r) => r && r.id === recId);
      const live = x.ships.find((sh) => sh && sh.record && sh.record.id === recId);
      const patrolNear = x.ships.filter((sh) => sh && sh !== live && sh.ai && sh.ai.role === 'patrol').length;
      return {
        recState: rec?.state || null,
        escapedFrom: rec?.escapedFrom || null,
        hull: live?.state?.hull ?? null,
        screen: live?.state?.screen ?? null,
        destroyed: live?.state?.destroyed ?? null,
        lastAttacker: live?.state?.lastAttacker || null,
        patrolNear,
      };
    })(${JSON.stringify(staged.recId)})`);

    const doneEv = (s.events || []).find(
      (ev) => ev && ev.type === 'jobState' && ev.id === chosen.id && ev.outcome === 'done',
    );
    if (doneEv) paidReceipt = doneEv;

    if (recState.recState === 'dead' && paidReceipt) {
      finalObs = s;
      break;
    }
    if (recState.escapedFrom === 'freehold' || recState.recState === 'inTransit') {
      throw new Error(`Quarry ${staged.name} escaped through gate during live probe!`);
    }
    if (s.session?.phase === 'dead' || (s.ship && s.ship.hull <= 0)) {
      throw new Error('Starter hull destroyed during standard hunt live probe!');
    }

    if (s.control.state !== 'active' && recState.recState !== 'dead') {
      await act('selectTarget', { id: staged.liveId }, false);
      await sleep(150);
      await act('setCombatIntent', { seq: seq++, ttl: 60, targetId: staged.liveId, intent: 'engage' }, false);
      lastRenew = Date.now();
    } else if (Date.now() - lastRenew > 25000 && recState.recState !== 'dead') {
      await act('setCombatIntent', { seq: seq++, ttl: 60, targetId: staged.liveId, intent: 'engage' }, false);
      lastRenew = Date.now();
    }
  }

  assert.ok(finalObs, `quarry ${staged.name} killed and hunt paid inside 110 s`);
  const elapsedSec = Number(((Date.now() - startedAt) / 1000).toFixed(1));
  const creditDelta = finalObs.world.credits - creditsBefore;
  assert.equal(creditDelta, chosen.reward, `exact hunt bounty credited (+${chosen.reward} UU, got +${creditDelta})`);
  assert.equal(paidReceipt.pay, chosen.reward, `jobState.pay receipt === ${chosen.reward}`);
  assert.equal(result.consoleErrors.length, 0, `0 console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `0 page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);

  await checkpoint('hunt-paid');
  result.pass = true;
  result.summary = {
    quarry: staged.name,
    elapsedSec,
    creditDelta,
    payReceipt: paidReceipt.pay,
    playerHull: finalObs.ship.hull,
    cards: boardAudit.cards,
  };
  await save();
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-487 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify(result.summary));
