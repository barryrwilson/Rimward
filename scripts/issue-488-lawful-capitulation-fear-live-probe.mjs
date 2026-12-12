/**
 * Live Browser Verification Probe for Issue #488:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + Agent API v2 lawful Hunter flow:
 *  1. Fresh `greenhand` profile starts at `fear === 0`.
 *  2. Accept an offered Freehold Hunt contract (`hunt-*`), undock on the stock
 *     starter `light` hull, and engage the bound quarry solo in live WebGL
 *     combat (`setCombatIntent({ intent: 'engage' })`, choosing `keepFiring`
 *     if a bargaining hail card opens).
 *  3. Confirm the quarry hits automatic combat capitulation (`surrendered` /
 *     `npcSurrendered`), is destroyed solo by the player, and settles paid —
 *     with `observe().world.fear === 0` throughout (no +2 capitulation leak,
 *     no `fearChanged` event, Sister Vane not spawned).
 *  4. Confirm deliberate piracy extortion (`demandRansom` on an unbound
 *     bargaining hull) still bumps `fear` by `+3`, proving `#382` piracy
 *     counter-pressure remains intact, with 0 console/page/network errors.
 *
 * Run: npm run test:lawful-capitulation-fear-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-488-lawful-capitulation-fear-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-488-lawful-capitulation-fear', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live WebGL solo starter-hull Hunter combat capitulation + kill of an accepted Freehold Hunt quarry keeps fear === 0, pays exact bounty, emits 0 fearChanged events, keeps deliberate hail demandRansom fear (+3) intact, and produces 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Verify fresh greenhand starts at fear === 0 and accept an offered Freehold Hunt.
  const initSnap = await observe();
  assert.equal(initSnap.world.fear, 0, `fresh greenhand starts at fear 0 (got ${initSnap.world.fear})`);
  if (!initSnap.flags.docked) {
    assert.equal((await act('approachDock')).ok, true, 'approachDock at freehold');
    await wait((s) => s.flags.docked, 45, 'docked');
  }
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs desk');
  await sleep(300);

  const huntOffers = (await observe()).jobs.offers.filter((j) => j.kind === 'hunt');
  assert.ok(huntOffers.length >= 1, `Freehold offers at least 1 hunt: ${JSON.stringify(huntOffers)}`);
  const chosen = huntOffers[0];
  const creditsBefore = (await observe()).world.credits;
  const acc = await act('acceptJob', { id: chosen.id });
  assert.equal(acc.ok, true, `acceptJob ${chosen.id}: ${JSON.stringify(acc)}`);

  assert.equal((await act('undock')).ok, true, 'undock from freehold');
  await wait((s) => !s.flags.docked, 15, 'undocked');
  assert.equal((await act('setWeaponGroup', { n: 1 })).ok, true, 'select group 1 (Rim Pulse S1)');

  // 2. Stage the live solo 1v1 encounter at the bound quarry's real haunt waypoint.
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
    for (let i = x.ships.length - 1; i >= 0; i--) {
      const s = x.ships[i];
      if (!s || s.record === rec) continue;
      if (s.object && s.object.parent) s.object.parent.remove(s.object);
      if (s.record) s.record.live = false;
      x.ships.splice(i, 1);
    }
    const wp = rec.route[0];
    const live = x.ships.find((s) => s && s.record === rec);
    if (!live) {
      rec.leg = 0; rec.legT = 0; rec.dir = 1;
      x.ship.postJumpHold = false;
      x.input.fullStop = false;
      x.ship.object.position.set(wp.x, wp.y, wp.z + 300);
      x.ship.object.lookAt(wp.x, wp.y, wp.z);
      x.ship.object.rotateY(Math.PI);
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 40;
      return { needInstantiate: true, recId: rec.id, name: rec.name, bounty: rec.bounty, wp };
    }
    live.object.position.set(wp.x, wp.y, wp.z);
    x.ship.postJumpHold = false;
    x.input.fullStop = false;
    x.ship.object.position.set(wp.x, wp.y, wp.z + 300);
    x.ship.object.lookAt(wp.x, wp.y, wp.z);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 60;
    x.targets.current = live;
    return { needInstantiate: false, liveId: live.id, recId: rec.id, name: rec.name, bounty: rec.bounty, wp };
  })(${JSON.stringify(chosen.id)})`);
  assert.ok(staged, 'resolved bound hunt quarry record');

  if (staged.needInstantiate) {
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline && !staged.liveId) {
      await sleep(300);
      staged.liveId = await c.eval(`((recId) => {
        const x = window.__ctx;
        const live = x.ships.find((s) => s && s.record && s.record.id === recId);
        if (!live) return null;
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
  await sleep(250);

  // Install an in-page event spy for npcSurrendered and fearChanged during combat.
  await c.eval(`(() => {
    const x = window.__ctx;
    window.__probe488 = { surrendered: 0, fearChanged: 0, maxFear: x.world.fear, sawKeepFiring: 0 };
    const origEmit = x.emit.bind(x);
    x.emit = (type, data) => {
      if (type === 'npcSurrendered') window.__probe488.surrendered += 1;
      if (type === 'fearChanged') window.__probe488.fearChanged += 1;
      if (x.world.fear > window.__probe488.maxFear) window.__probe488.maxFear = x.world.fear;
      return origEmit(type, data);
    };
  })()`);

  // 3. Engage solo in live WebGL combat until the quarry capitulates, dies, and pays.
  let seq = ((await observe()).control?.seq || 0) + 1;
  assert.equal(
    (await act('setCombatIntent', { seq: seq++, ttl: 60, targetId: staged.liveId, intent: 'engage' })).ok,
    true,
    'setCombatIntent engage started',
  );
  await checkpoint('combat-engaged');

  const startedAt = Date.now();
  let lastRenew = Date.now();
  let paidReceipt = null;
  let finalObs = null;

  while (Date.now() - startedAt < 110000) {
    await sleep(250);
    const s = await observe();
    // If the quarry opens a bargaining hail card, choose keepFiring like a pure lawful Hunter.
    if (s.hail?.open && Array.isArray(s.hail.intents) && s.hail.intents.includes('keepFiring')) {
      await act('hailResolve', { intent: 'keepFiring', expectedConversationId: s.hail.conversationId }, false);
      await c.eval('window.__probe488.sawKeepFiring += 1');
    }
    assert.equal(s.world.fear, 0, `fear must remain 0 during lawful hunt combat (got ${s.world.fear})`);

    const recState = await c.eval(`((recId) => {
      const x = window.__ctx;
      const bank = x.world.recordBanks[x.world.currentSystem] || [];
      const rec = bank.find((r) => r && r.id === recId);
      const live = x.ships.find((sh) => sh && sh.record && sh.record.id === recId);
      return {
        recState: rec?.state || null,
        escapedFrom: rec?.escapedFrom || null,
        surrendered: live?.state?.surrendered ?? false,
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
      throw new Error(`Quarry ${staged.name} escaped through gate during #488 live probe`);
    }
    if (s.session?.phase === 'dead' || (s.ship && s.ship.hull <= 0)) {
      throw new Error('Starter hull destroyed during #488 live probe');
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

  assert.ok(finalObs, `quarry ${staged.name} destroyed and hunt paid within 110 s`);
  const spy = await c.eval('({ ...window.__probe488, fear: window.__ctx.world.fear, hunterSpawned: !!window.__ctx.world.aceRivalry?.hunterSpawned })');
  const elapsedSec = Number(((Date.now() - startedAt) / 1000).toFixed(1));
  assert.equal(finalObs.world.fear, 0, `final fear === 0 after lawful hunt kill (got ${finalObs.world.fear})`);
  assert.equal(spy.maxFear, 0, `maxFear stayed 0 throughout hunt (got ${spy.maxFear})`);
  assert.equal(spy.fearChanged, 0, `0 fearChanged events during hunt (got ${spy.fearChanged})`);
  assert.ok(spy.surrendered >= 1, `quarry hit live automatic combat capitulation before death (surrendered=${spy.surrendered})`);
  assert.equal(spy.hunterSpawned, false, 'Sister Vane did not spawn');
  assert.equal(finalObs.world.credits - creditsBefore, chosen.reward, 'exact hunt bounty credited');
  assert.equal(paidReceipt.pay, chosen.reward, 'jobState.pay matches reward');
  await checkpoint('hunt-settled-zero-fear');

  // 4. Verify deliberate extortion (hail demandRansom) still bumps fear +3 live.
  const ransomCheck = await c.eval(`(() => {
    const x = window.__ctx;
    const before = x.world.fear;
    const rec = (x.world.recordBanks.freehold || []).find((r) => r && r.role === 'trader' && r.state !== 'dead');
    if (!rec) return { skipped: true };
    let live = x.ships.find((s) => s && s.record === rec);
    if (!live) {
      live = x.ships.find((s) => s && s.state && !s.state.destroyed && !s.state.surrendered && !s.state.disabled);
    }
    if (!live) return { skipped: true };
    live.ai.lastAttacker = 'player';
    x.emit('hailOpened', { ship: live, intents: ['demandRansom', 'letGo'] });
    return { skipped: false, before };
  })()`);
  let ransomVerified = false;
  if (!ransomCheck.skipped) {
    await sleep(150);
    const hailObs = await observe();
    if (hailObs.hail?.open && hailObs.hail.intents.includes('demandRansom')) {
      const rAct = await act('hailResolve', { intent: 'demandRansom', expectedConversationId: hailObs.hail.conversationId });
      assert.equal(rAct.ok, true, `hailResolve demandRansom ok: ${JSON.stringify(rAct)}`);
      await sleep(150);
      const afterRansom = (await observe()).world.fear;
      assert.equal(afterRansom, ransomCheck.before + 3, `deliberate demandRansom still bumps fear +3 (${ransomCheck.before} -> ${afterRansom})`);
      ransomVerified = true;
    }
  }

  assert.equal(result.consoleErrors.length, 0, `0 console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `0 page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);

  result.pass = true;
  result.summary = {
    quarry: staged.name,
    elapsedSec,
    creditDelta: finalObs.world.credits - creditsBefore,
    payReceipt: paidReceipt.pay,
    surrenderedInCombat: spy.surrendered,
    sawKeepFiring: spy.sawKeepFiring,
    fearAfterHunt: spy.fear,
    maxFearDuringHunt: spy.maxFear,
    fearChangedEvents: spy.fearChanged,
    ransomVerified,
  };
  await save();
}, { serve: 'preview' });
