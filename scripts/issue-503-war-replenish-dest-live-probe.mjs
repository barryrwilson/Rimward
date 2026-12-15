/**
 * Live Browser Verification Probe for Issue #503:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies BOTH #503 fixes end-to-end in live WebGL:
 *  1. Loads `veridian` and `cg_vigil` banks alongside boot `freehold`, then
 *     drains `freehold` (0/2, room=2) and `veridian` (0/3, room=3) patrols so
 *     both have strictly larger deficits than `cg_vigil` (room=1).
 *  2. Docks at `lastbeacon` (`The Last Beacon`), opens Jobs, and verifies the
 *     live DOM and `observe().jobs.offers` post a real `war-lastbeacon-*`
 *     contract targeting `cg_vigil` (`Vigil Chapel` / Congregation) instead of
 *     `war: 0` (previously starved by 0-patrol `gates[0]` `hollowreach`).
 *  3. Accepts the `war-lastbeacon-*` contract, warps to `cg_vigil`, and
 *     destroys the bound Congregation patrol in live WebGL combat.
 *  4. Verifies exact credit payout, `jobState` `done`+`pay` receipt, faction
 *     standing updates, AND that `replaceWarJob` replenished `cg_vigil` ONLY
 *     (leaving higher-deficit `freehold` and `veridian` banks untouched) and
 *     bound the fresh `cg_vigil` Congregation patrol to the replacement card.
 *  5. Docks back at `lastbeacon`, opens Jobs, dwells 2.5 s across live ticks,
 *     and verifies the replacement war card renders stably on the board (zero
 *     transient `war: 0` invalidation) with 0 console/page/network errors.
 *
 * Run: npm run test:war-replenish-dest-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-503-war-replenish-dest-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-503-war-replenish-dest', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies lastbeacon skips 0-patrol hollowreach to post real cg_vigil war cards, completes a live WebGL patrol kill in cg_vigil while freehold (0/2) and veridian (0/3) have larger deficits, confirms replaceWarJob replenishes cg_vigil ONLY (leaving freehold/veridian untouched) and binds a valid fresh cg_vigil patrol that renders stably at lastbeacon across 2.5 s dwell with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  async function warpTo(sysId) {
    await c.eval(`((to) => {
      const x = window.__ctx;
      if (x.flags.docked) x.stationDesk.undock();
      x.world.currentSystem = to;
      x.emit('systemLoaded', { to });
    })(${JSON.stringify(sysId)})`);
    await wait((s) => s.world.currentSystem === sysId && !s.flags.docked, 15, `systemLoaded ${sysId}`);
    await sleep(450);
  }

  async function dockAt(sysId) {
    await warpTo(sysId);
    await c.eval(`((id) => {
      const x = window.__ctx, p = x.systems[id].station.position;
      for (const s of x.ships) if (s?.object) s.object.position.set(p[0] + 9000, p[1] + 9000, p[2] + 9000);
      x.flags.combat = false;
      x.ship.object.position.set(p[0] + 36, p[1], p[2]);
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 0;
    })(${JSON.stringify(sysId)})`);
    await sleep(250);
    assert.equal((await act('dock')).ok, true, `dock at ${sysId}`);
    await wait((s) => s.flags.docked && s.world.currentSystem === sysId, 15, `docked at ${sysId}`);
    await sleep(250);
  }

  async function undockClean() {
    for (let i = 0; i < 15; i++) {
      const u = await act('undock', {}, false);
      if (u.ok) break;
      await sleep(400);
    }
    await wait((s) => !s.flags.docked, 15, 'undocked');
  }

  // 1. Load veridian and cg_vigil banks, then drain freehold (0/2) and veridian (0/3)
  //    so global open[0] would pick veridian (room=3) or freehold (room=2), NOT cg_vigil (room=1).
  await warpTo('veridian');
  await warpTo('cg_vigil');

  const drainInfo = await c.eval(`(() => {
    const x = window.__ctx;
    for (const sysId of ['freehold', 'veridian']) {
      for (const r of (x.world.recordBanks[sysId] || [])) {
        if (r && r.role === 'patrol' && r.classKey !== 'ace') r.state = 'dead';
      }
    }
    return {
      freeholdLen: (x.world.recordBanks.freehold || []).length,
      veridianLen: (x.world.recordBanks.veridian || []).length,
      cgVigilLen: (x.world.recordBanks.cg_vigil || []).length,
      cgLiving: (x.world.recordBanks.cg_vigil || []).filter((r) => r && r.role === 'patrol' && r.faction === 'congregation' && /^rec-(0|[1-9][0-9]*)$/.test(String(r.id)) && r.state !== 'dead' && r.state !== 'captured').length,
    };
  })()`);
  assert.equal(drainInfo.cgLiving, 1, `cg_vigil has 1 living Congregation patrol: ${JSON.stringify(drainInfo)}`);

  // 2. Dock at lastbeacon, open Jobs, and verify real offered war-lastbeacon-* card targeting cg_vigil.
  await dockAt('lastbeacon');
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs at lastbeacon');
  await sleep(450);

  const lbOffers = (await observe()).jobs.offers.filter((j) => j.kind === 'war');
  assert.equal(lbOffers.length, 1, `lastbeacon posts 1 war card targeting cg_vigil: ${JSON.stringify(lbOffers)}`);
  const chosen = lbOffers[0];
  assert.ok(chosen.id.startsWith('war-lastbeacon-'), `war id prefix: ${chosen.id}`);

  const initialMeta = await c.eval(`((jobId) => {
    const x = window.__ctx;
    const j = x.world.jobs.find((r) => r && r.id === jobId);
    if (!j) return null;
    const rec = (x.world.recordBanks.cg_vigil || []).find((r) => r && r.id === j.recordId);
    const cards = [...document.querySelectorAll('.job-card')].map((el) => el.innerText || '');
    const cardText = cards.find((t) => t.includes(j.target)) || '';
    return {
      destSystem: j.destSystem,
      recordId: j.recordId,
      target: j.target,
      slot: j.slot,
      recSystem: rec?.system || null,
      recFaction: rec?.faction || null,
      cardText,
    };
  })(${JSON.stringify(chosen.id)})`);
  assert.ok(initialMeta, 'resolved initial lastbeacon war metadata');
  assert.equal(initialMeta.destSystem, 'cg_vigil', 'lastbeacon war card destSystem is cg_vigil');
  assert.equal(initialMeta.recSystem, 'cg_vigil', 'bound patrol belongs to cg_vigil');
  assert.equal(initialMeta.recFaction, 'congregation', 'bound patrol flies congregation flag');
  assert.ok(initialMeta.cardText.includes('Vigil Chapel'), `Jobs DOM card names Vigil Chapel: ${initialMeta.cardText}`);
  await checkpoint('01-lastbeacon-war-offer-cg-vigil');

  // 3. Accept contract, warp to cg_vigil, and destroy bound patrol in live WebGL combat.
  assert.equal((await act('acceptJob', { id: chosen.id })).ok, true, `accept ${chosen.id}`);
  await sleep(250);
  const payQuoted = await c.eval(`((jobId) => window.__ctx.world.jobs.find((r) => r && r.id === jobId)?.payQuoted ?? 0)(${JSON.stringify(chosen.id)})`);
  assert.ok(payQuoted > 0, `valid payQuoted: ${payQuoted}`);

  const beforeKill = await c.eval(`(() => {
    const x = window.__ctx;
    return {
      credits: x.world.credits,
      lamplighter: x.world.reputation?.lamplighter ?? 0,
      congregation: x.world.reputation?.congregation ?? 0,
      freeholdLen: (x.world.recordBanks.freehold || []).length,
      veridianLen: (x.world.recordBanks.veridian || []).length,
      cgVigilLen: (x.world.recordBanks.cg_vigil || []).length,
    };
  })()`);

  await undockClean();
  await warpTo('cg_vigil');
  assert.equal((await act('setWeaponGroup', { n: 1 })).ok, true, 'select weapon group 1');

  await c.eval(`((recId) => {
    const x = window.__ctx;
    const rec = (x.world.recordBanks.cg_vigil || []).find((r) => r && r.id === recId);
    if (!rec) return;
    x.asteroids.list = [];
    for (let i = x.ships.length - 1; i >= 0; i--) {
      const s = x.ships[i];
      if (!s || s.record === rec) continue;
      if (s.object && s.object.parent) s.object.parent.remove(s.object);
      if (s.record) s.record.live = false;
      x.ships.splice(i, 1);
    }
    const p = x.systems.cg_vigil.station.position;
    const at = { x: p[0] + 1800, y: p[1], z: p[2] + 1800 };
    rec.state = 'enroute';
    rec.route = [at, { x: at.x + 250, y: at.y, z: at.z }];
    rec.leg = 0;
    rec.legT = 0;
    rec.dir = 1;
    x.ship.object.position.set(at.x, at.y, at.z + 240);
    x.ship.object.lookAt(at.x, at.y, at.z);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(0, 0, -60);
    x.ship.speed = 60;
  })(${JSON.stringify(initialMeta.recordId)})`);

  let liveId = null;
  const spawnDeadline = Date.now() + 20000;
  while (Date.now() < spawnDeadline && !liveId) {
    await sleep(250);
    liveId = await c.eval(`((recId) => {
      const x = window.__ctx;
      const live = x.ships.find((s) => s && s.record && s.record.id === recId);
      if (!live) return null;
      live.state.screen = 0;
      live.state.shell = 0;
      live.state.hull = 22;
      live.ai.mode = 'flee';
      live.ai.fleeFrom = 'player';
      live.ai.lastAttacker = 'player';
      const p = live.object.position;
      x.ship.object.position.set(p.x, p.y, p.z + 210);
      x.ship.object.lookAt(p.x, p.y, p.z);
      x.ship.object.rotateY(Math.PI);
      x.ship.velocity.set(0, 0, -60);
      x.ship.speed = 60;
      x.targets.current = live;
      return live.id;
    })(${JSON.stringify(initialMeta.recordId)})`);
  }
  assert.ok(liveId, 'cg_vigil war patrol instantiated natively');
  await act('selectTarget', { id: liveId }, false);
  await sleep(300);

  let seq = ((await observe()).control?.seq || 0) + 1;
  const eng = await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: liveId, intent: 'engage' });
  assert.equal(eng.ok, true, `engage in cg_vigil ok: ${JSON.stringify(eng)}`);

  let paidEv = null;
  let killed = false;
  const killStart = Date.now();
  while (Date.now() - killStart < 60000) {
    await sleep(250);
    const s = await observe();
    for (const ev of s.events || []) {
      if (ev && ev.type === 'jobState' && ev.outcome === 'done' && ev.id === chosen.id) paidEv = ev;
    }
    const deadNow = await c.eval(`((recId) => {
      const rec = (window.__ctx.world.recordBanks.cg_vigil || []).find((r) => r && r.id === recId);
      return rec?.state === 'dead';
    })(${JSON.stringify(initialMeta.recordId)})`);
    if (deadNow) killed = true;
    if (killed && paidEv) break;
    if (!killed && s.control.state !== 'active') {
      await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: liveId, intent: 'engage' }, false);
    }
  }

  assert.equal(killed, true, `destroyed ${initialMeta.target} in live WebGL combat in cg_vigil`);
  assert.ok(paidEv, 'war-lastbeacon-* settled done');
  assert.equal(paidEv.pay, payQuoted, `exact pay receipt (${paidEv.pay})`);

  // 4. Verify targeted replenish happened ONLY in cg_vigil (leaving higher-deficit freehold & veridian untouched).
  const afterKill = await c.eval(`((slot, oldRecId) => {
    const x = window.__ctx;
    const refill = x.world.jobs.find((j) => j && j.kind === 'war' && j.originSystem === 'lastbeacon' && j.slot === slot && j.state === 'offered');
    const refillRec = refill ? (x.world.recordBanks.cg_vigil || []).find((r) => r && r.id === refill.recordId) : null;
    return {
      credits: x.world.credits,
      lamplighter: x.world.reputation?.lamplighter ?? 0,
      congregation: x.world.reputation?.congregation ?? 0,
      freeholdLen: (x.world.recordBanks.freehold || []).length,
      veridianLen: (x.world.recordBanks.veridian || []).length,
      cgVigilLen: (x.world.recordBanks.cg_vigil || []).length,
      refill: refill ? { id: refill.id, destSystem: refill.destSystem, recordId: refill.recordId, target: refill.target } : null,
      refillRec: refillRec ? { id: refillRec.id, name: refillRec.name, system: refillRec.system, faction: refillRec.faction, state: refillRec.state } : null,
      isFresh: !!(refill && refill.recordId !== oldRecId),
    };
  })(${JSON.stringify(initialMeta.slot)}, ${JSON.stringify(initialMeta.recordId)})`);

  assert.equal(afterKill.credits - beforeKill.credits, payQuoted, `exact +${payQuoted} UU credited`);
  assert.equal(afterKill.lamplighter - beforeKill.lamplighter, 2, 'lamplighter standing +2');
  assert.ok(afterKill.congregation <= beforeKill.congregation - 2,
    `congregation standing dropped (${beforeKill.congregation} -> ${afterKill.congregation})`);
  assert.equal(afterKill.cgVigilLen, beforeKill.cgVigilLen + 1, 'cg_vigil bank replenished by 1');
  assert.equal(afterKill.freeholdLen, beforeKill.freeholdLen, 'freehold bank untouched despite larger deficit');
  assert.equal(afterKill.veridianLen, beforeKill.veridianLen, 'veridian bank untouched despite larger deficit');
  assert.ok(afterKill.refill && afterKill.isFresh, `fresh replacement card bound: ${JSON.stringify(afterKill)}`);
  assert.equal(afterKill.refill.destSystem, 'cg_vigil', 'replacement card targets cg_vigil');
  assert.ok(afterKill.refillRec && afterKill.refillRec.system === 'cg_vigil' && afterKill.refillRec.faction === 'congregation',
    `replacement quarry is live cg_vigil Congregation patrol: ${JSON.stringify(afterKill.refillRec)}`);
  await checkpoint('02-cg-vigil-killed-and-targeted-refill');

  // 5. Dock back at lastbeacon, open Jobs, dwell 2.5 s, and verify the fresh card stays stably offered (no war:0).
  await dockAt('lastbeacon');
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 're-open jobs at lastbeacon');
  await sleep(2500);
  const finalLbOffers = (await observe()).jobs.offers.filter((j) => j.kind === 'war');
  assert.equal(finalLbOffers.length, 1, `lastbeacon stays stably populated after 2.5s dwell: ${JSON.stringify(finalLbOffers)}`);
  assert.equal(finalLbOffers[0].id, afterKill.refill.id, 'board displays the fresh replenished cg_vigil war card');
  await checkpoint('03-lastbeacon-refill-stable-on-board');

  assert.equal(result.consoleErrors.length, 0, `0 console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `0 page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);

  result.initialJob = chosen.id;
  result.initialQuarry = initialMeta.target;
  result.payQuoted = payQuoted;
  result.refillJob = afterKill.refill.id;
  result.refillQuarry = afterKill.refillRec.name;
  result.bankDelta = {
    cg_vigil: afterKill.cgVigilLen - beforeKill.cgVigilLen,
    freehold: afterKill.freeholdLen - beforeKill.freeholdLen,
    veridian: afterKill.veridianLen - beforeKill.veridianLen,
  };

  await save();
  console.log('ISSUE #503 LIVE PROBE SUMMARY', JSON.stringify({
    initialJob: result.initialJob,
    initialQuarry: result.initialQuarry,
    payQuoted: result.payQuoted,
    refillJob: result.refillJob,
    refillQuarry: result.refillQuarry,
    bankDelta: result.bankDelta,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });
