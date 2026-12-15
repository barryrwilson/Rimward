/**
 * Live Browser Verification Probe for Issue #500:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + Agent API v2 Faction War flow:
 *  1. Loads Freehold's war neighbor bank (`veridian`) via `systemLoaded`,
 *     docks at Freehold Landing, accepts an offered war contract (`war-freehold-*`),
 *     and travels to `veridian` where the bound `heavy` war patrol naturally lives.
 *  2. Verifies that when the bound `heavy` war patrol (`role: 'patrol'`) surrenders
 *     (`surrendered: true`) and flees toward the gate, its live WebGL speed is
 *     capped at `<= heavy.cruise` (~180 u/s, NOT 360 u/s `classBurn`).
 *  3. Locks the patrol, engages (`setCombatIntent('engage')`), enters `pursuit`
 *     past the targeting ceiling (`> 750 u`), opens a surrender hail (`keepFiring`),
 *     resolves `hailResolve({ intent: 'keepFiring', expectedConversationId })`
 *     (confirming `control.reason === 'hail'`), and verifies immediate
 *     `setCombatIntent('engage')` accepts (`ok: true`, `phase: 'pursuit'`, NO `no-sample`).
 *  4. Presses real `KeyP` to pause (`control.reason === 'paused'`), unpauses with
 *     `KeyP`, and verifies immediate `setCombatIntent('engage')` past the targeting
 *     ceiling also resumes pursuit (`ok: true`, `phase: 'pursuit'`).
 *  5. Lets the live WebGL starter `light` overtake the cruise-capped fleeing war
 *     patrol, re-arm inside weapon reach, destroy it solo, and settle the war
 *     contract paid — with 0 console/page/network errors.
 *
 * Run: npm run test:war-patrol-flee-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-500-war-patrol-flee-reengage-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-500-war-patrol-flee-reengage', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Loads veridian war bank, accepts a real Freehold war contract, verifies surrendered heavy war patrol live flee speed stays in cruise band (<= 180 u/s), confirms hailResolve(keepFiring) and real KeyP pause/unpause resume pursuit past targeting range without no-sample, and verifies starter light overtakes and destroys the fleeing war patrol to settle the contract paid with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Load Freehold's war neighbor bank (`veridian`) so Freehold posts real war contracts.
  const dest = await c.eval(`(() => {
    const x = window.__ctx, f = x.systems.freehold.faction;
    const g = (x.systems.freehold.gates || []).find(
      (g) => g && g.to && g.to !== 'freehold' && x.systems[g.to]?.station && x.systems[g.to]?.faction && x.systems[g.to].faction !== f,
    );
    return g ? g.to : null;
  })()`);
  assert.ok(dest, 'freehold has a war destination neighbor');
  result.warDest = dest;

  await c.eval(`((to) => {
    const x = window.__ctx;
    if (x.flags.docked) x.stationDesk.undock();
    x.world.currentSystem = to;
    x.emit('systemLoaded', { to });
  })(${JSON.stringify(dest)})`);
  await wait((s) => s.world.currentSystem === dest, 15, 'dest bank load');
  await sleep(600);

  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.currentSystem = 'freehold';
    x.emit('systemLoaded', { to: 'freehold' });
  })()`);
  await wait((s) => s.world.currentSystem === 'freehold', 15, 'return to freehold');
  await sleep(600);

  // Place safely at Freehold dock zone, dock, open Jobs, and accept a real offered war contract.
  await c.eval(`(() => {
    const x = window.__ctx, p = x.systems.freehold.station.position;
    for (const s of x.ships) if (s?.object) s.object.position.set(p[0] + 9000, p[1] + 9000, p[2] + 9000);
    x.flags.combat = false;
    x.ship.object.position.set(p[0] + 36, p[1], p[2]);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
  })()`);
  await sleep(250);
  assert.equal((await act('dock')).ok, true, 'dock at freehold');
  await wait((s) => s.flags.docked && s.world.currentSystem === 'freehold', 15, 'docked at freehold');
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs desk');
  await sleep(400);

  const warOffers = (await observe()).jobs.offers.filter((j) => j.kind === 'war');
  assert.ok(warOffers.length >= 1, `Freehold offers at least 1 war contract: ${JSON.stringify(warOffers)}`);
  const chosen = warOffers[0];
  const creditsBefore = (await observe()).world.credits;
  const acc = await act('acceptJob', { id: chosen.id });
  assert.equal(acc.ok, true, `acceptJob ${chosen.id}: ${JSON.stringify(acc)}`);

  // 2. Undock and move to dest system where the bound war patrol naturally lives in recordBanks[dest].
  for (let i = 0; i < 15; i++) {
    const u = await act('undock', {}, false);
    if (u.ok) break;
    await sleep(500);
  }
  await wait((s) => !s.flags.docked, 15, 'undocked');

  await c.eval(`((to) => {
    const x = window.__ctx;
    x.world.currentSystem = to;
    x.emit('systemLoaded', { to });
  })(${JSON.stringify(dest)})`);
  await wait((s) => s.world.currentSystem === dest, 15, 'arrived in war dest system');
  await sleep(600);
  assert.equal((await act('setWeaponGroup', { n: 1 })).ok, true, 'select group 1');

  // Stage the bound war patrol far from the gate (open space to measure cruise cap & chase) and let traffic.js instantiate it.
  const staged = await c.eval(`((jobId) => {
    const x = window.__ctx;
    const job = x.world.jobs.find((j) => j && j.id === jobId);
    if (!job || !job.recordId) return null;
    const bank = x.world.recordBanks[x.world.currentSystem] || [];
    const rec = bank.find((r) => r && r.id === job.recordId);
    if (!rec) return null;
    x.world.jumpGraceUntil = 0;
    x.world.starterGraceUntil = 0;
    if (x.world.time < 300) x.world.time = 300;
    x.asteroids.list = [];
    for (let i = x.ships.length - 1; i >= 0; i--) {
      const s = x.ships[i];
      if (!s || s.record === rec) continue;
      if (s.object && s.object.parent) s.object.parent.remove(s.object);
      if (s.record) s.record.live = false;
      x.ships.splice(i, 1);
    }
    const gate = x.systems[x.world.currentSystem].gates[0].position;
    const startPos = { x: gate[0], y: gate[1], z: gate[2] + 2400 };
    rec.state = 'enroute';
    rec.route = [
      { x: startPos.x, y: startPos.y, z: startPos.z },
      { x: startPos.x + 300, y: startPos.y, z: startPos.z + 200 },
    ];
    rec.leg = 0;
    rec.legT = 0;
    rec.dir = 1;
    const live = x.ships.find((s) => s && s.record === rec);
    if (live) live.object.position.set(startPos.x, startPos.y, startPos.z);

    x.ship.postJumpHold = false;
    x.input.fullStop = false;
    x.ship.object.position.set(startPos.x, startPos.y, startPos.z + 320);
    x.ship.object.lookAt(startPos.x, startPos.y, startPos.z);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(0, 0, -120);
    x.ship.speed = 120;
    return { recId: rec.id, name: rec.name, classKey: rec.classKey, role: rec.role, liveId: live ? live.id : null };
  })(${JSON.stringify(chosen.id)})`);
  assert.ok(staged, 'resolved bound war patrol record in dest bank');

  let liveId = staged.liveId;
  const instDeadline = Date.now() + 25000;
  while (Date.now() < instDeadline && !liveId) {
    await sleep(250);
    liveId = await c.eval(`((recId) => {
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
      const p = live.object.position;
      x.ship.object.position.set(p.x, p.y, p.z + 320);
      x.ship.object.lookAt(p.x, p.y, p.z);
      x.ship.object.rotateY(Math.PI);
      x.ship.velocity.set(0, 0, -120);
      x.ship.speed = 120;
      x.targets.current = live;
      return live.id;
    })(${JSON.stringify(staged.recId)})`);
  }
  assert.ok(liveId, 'bound war patrol instantiated natively');
  await sleep(300);

  // 3. Engage the fleeing active war patrol, cross past targeting ceiling (> 750 u)
  //    with an open bargaining surrender hail, resolve keepFiring, and verify
  //    immediate re-engage resumes pursuit cleanly (NO no-sample!).
  await c.eval(`((recId) => {
    const x = window.__ctx;
    const live = x.ships.find((s) => s && s.record && s.record.id === recId);
    live.ai.mode = 'flee';
    live.ai.fleeFrom = 'player';
    live.ai.lastAttacker = 'player';
    live.state.lastCombatAt = x.world.time;
    const p = live.object.position;
    x.ship.object.position.set(p.x, p.y, p.z + 320);
    x.ship.object.lookAt(p.x, p.y, p.z);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(0, 0, -140);
    x.ship.speed = 140;
    x.targets.current = live;
  })(${JSON.stringify(staged.recId)})`);
  await sleep(300);

  let seq = ((await observe()).control?.seq || 0) + 1;
  const eng1 = await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: liveId, intent: 'engage' });
  assert.equal(eng1.ok, true, `initial engage ok: ${JSON.stringify(eng1)}`);
  await sleep(250);

  // Place player > 820 u behind the patrol along its heading (past 600 u targeting ceiling) and emit a bargaining surrender hail.
  await c.eval(`((recId) => {
    const x = window.__ctx;
    const live = x.ships.find((s) => s && s.record && s.record.id === recId);
    const p = live.object.position;
    const v = live.ai.velocity;
    const len = Math.hypot(v.x, v.y, v.z);
    const bx = len > 1 ? -v.x / len : 0;
    const by = len > 1 ? -v.y / len : 0;
    const bz = len > 1 ? -v.z / len : 1;
    x.ship.object.position.set(p.x + bx * 820, p.y + by * 820, p.z + bz * 820);
    x.ship.object.lookAt(p.x, p.y, p.z);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(-bx * 180, -by * 180, -bz * 180);
    x.ship.speed = 180;
    live.ai.lastAttacker = 'player';
    x.emit('hailOpened', { ship: live, intents: ['demandRansom', 'letGo', 'keepFiring'], line: 'Terms. Name them.' });
  })(${JSON.stringify(staged.recId)})`);
  await sleep(300);

  const preHail = await observe();
  assert.equal(preHail.control.owner, 'combat', 'combat active before hailResolve');
  assert.equal(preHail.control.combat?.phase, 'pursuit', `in pursuit past targeting range: ${JSON.stringify(preHail.control)}`);
  assert.equal(preHail.hail.open, true, 'surrender hail is open');
  assert.ok(preHail.targets.aim?.dist > 600, `target past ceiling (${preHail.targets.aim?.dist})`);
  await checkpoint('pursuit-with-surrender-hail');

  const hRes = await act('hailResolve', { intent: 'keepFiring', expectedConversationId: preHail.hail.conversationId });
  assert.equal(hRes.ok, true, `hailResolve keepFiring ok: ${JSON.stringify(hRes)}`);
  const postHail = await observe();
  assert.equal(postHail.control.owner, 'none', 'hailResolve hands back combat lease (#61)');
  assert.equal(postHail.control.reason, 'hail', 'hailResolve reason is hail (#61)');

  const reHail = await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: liveId, intent: 'engage' });
  assert.equal(reHail.ok, true, `re-engage after keepFiring past ceiling must succeed (no no-sample): ${JSON.stringify(reHail)}`);
  const resumedHail = await observe();
  assert.equal(resumedHail.control.owner, 'combat');
  assert.equal(resumedHail.control.combat?.phase, 'pursuit');
  result.keepFiringResumeDist = Math.round(resumedHail.targets.aim?.dist || 0);

  // 4. Now capitulate the patrol (`surrendered: true`), measure its live WebGL
  //    flee speed (must obey <= 180 u/s cruise cap, NOT 360 u/s burn), and verify
  //    real KeyP pause -> unpause resumes pursuit past targeting ceiling cleanly.
  await c.eval(`((recId) => {
    const x = window.__ctx;
    const live = x.ships.find((s) => s && s.record && s.record.id === recId);
    live.state.surrendered = true;
    live.ai.surrenderDone = true;
    live.ai.mode = 'flee';
    live.ai.fleeFrom = 'player';
    live.state.screen = 0;
    live.state.shell = 0;
    live.state.hull = Math.min(live.state.hull, 35);
    live.ai.lastAttacker = 'player';
  })(${JSON.stringify(staged.recId)})`);

  const sample0 = await c.eval(`((recId) => {
    const x = window.__ctx;
    const live = x.ships.find((s) => s && s.record && s.record.id === recId);
    return { t: x.world.time, x: live.object.position.x, y: live.object.position.y, z: live.object.position.z };
  })(${JSON.stringify(staged.recId)})`);
  await sleep(1200);
  const sample1 = await c.eval(`((recId) => {
    const x = window.__ctx;
    const live = x.ships.find((s) => s && s.record && s.record.id === recId);
    return { t: x.world.time, x: live.object.position.x, y: live.object.position.y, z: live.object.position.z };
  })(${JSON.stringify(staged.recId)})`);
  const dtMeasure = sample1.t - sample0.t;
  const distMeasure = Math.hypot(sample1.x - sample0.x, sample1.y - sample0.y, sample1.z - sample0.z);
  const measuredSpeed = dtMeasure > 0 ? distMeasure / dtMeasure : 0;
  result.measuredSurrenderedPatrolSpeed = Number(measuredSpeed.toFixed(1));
  assert.ok(
    measuredSpeed > 80 && measuredSpeed <= 185,
    `surrendered heavy war patrol live flee speed ${measuredSpeed.toFixed(1)} u/s must stay in cruise band (<= 185 u/s, not 360 u/s burn)`,
  );

  // 5. Real KeyP pause -> unpause -> immediate re-engage past targeting ceiling also resumes pursuit.
  await c.eval(`((recId) => {
    const x = window.__ctx;
    const live = x.ships.find((s) => s && s.record && s.record.id === recId);
    const p = live.object.position;
    const v = live.ai.velocity;
    const len = Math.hypot(v.x, v.y, v.z);
    const bx = len > 1 ? -v.x / len : 0;
    const by = len > 1 ? -v.y / len : 0;
    const bz = len > 1 ? -v.z / len : 1;
    x.ship.object.position.set(p.x + bx * 760, p.y + by * 760, p.z + bz * 760);
    x.ship.object.lookAt(p.x, p.y, p.z);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(-bx * 180, -by * 180, -bz * 180);
    x.ship.speed = 180;
  })(${JSON.stringify(staged.recId)})`);
  await sleep(250);
  await c.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p', bubbles: true }))`);
  await sleep(250);
  const pausedObs = await observe();
  assert.equal(pausedObs.flags.paused, true, 'KeyP paused the simulation');
  assert.equal(pausedObs.control.owner, 'none', 'pause dropped combat lease');
  assert.equal(pausedObs.control.reason, 'paused', 'pause drop reason is paused');

  await c.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p', bubbles: true }))`);
  await sleep(250);
  const rePause = await act('setCombatIntent', { seq: seq++, ttl: 60, targetId: liveId, intent: 'engage' });
  assert.equal(rePause.ok, true, `re-engage after KeyP pause past ceiling must succeed: ${JSON.stringify(rePause)}`);
  const resumedPause = await observe();
  assert.equal(resumedPause.control.owner, 'combat');
  result.pauseResumeDist = Math.round(resumedPause.targets.aim?.dist || 0);
  await checkpoint('pursuit-resumed-after-hail-and-pause');

  // 6. Let live WebGL pursuit overtake the 180 u/s fleeing war patrol, re-arm, destroy it, and settle the war contract!
  const chaseStart = Date.now();
  let lastRenew = Date.now();
  let paidReceipt = null;
  let killed = false;
  while (Date.now() - chaseStart < 90000) {
    await sleep(250);
    const s = await observe();
    const doneEv = (s.events || []).find(
      (ev) => ev && ev.type === 'jobState' && ev.id === chosen.id && ev.outcome === 'done',
    );
    if (doneEv) paidReceipt = doneEv;
    const stateNow = await c.eval(`((recId) => {
      const x = window.__ctx;
      const bank = x.world.recordBanks[x.world.currentSystem] || [];
      const rec = bank.find((r) => r && r.id === recId);
      return { recState: rec?.state || null };
    })(${JSON.stringify(staged.recId)})`);
    if (stateNow.recState === 'dead') killed = true;
    if (killed && paidReceipt) break;
    if (s.control.state !== 'active' && !killed) {
      await act('setCombatIntent', { seq: seq++, ttl: 60, targetId: liveId, intent: 'engage' }, false);
      lastRenew = Date.now();
    } else if (Date.now() - lastRenew > 25000 && !killed) {
      await act('setCombatIntent', { seq: seq++, ttl: 60, targetId: liveId, intent: 'engage' }, false);
      lastRenew = Date.now();
    }
  }

  assert.ok(killed, `starter light overtook and destroyed fleeing war patrol ${staged.name} within 90 s`);
  assert.ok(paidReceipt, 'war contract settled done');
  const finalObs = await observe();
  assert.equal(finalObs.world.credits - creditsBefore, chosen.reward, 'exact war reward credited');
  assert.equal(paidReceipt.pay, chosen.reward, 'jobState.pay matches war reward');
  result.chaseKillSec = Number(((Date.now() - chaseStart) / 1000).toFixed(1));
  result.warContractPaid = paidReceipt.pay;
  await checkpoint('war-patrol-overtaken-and-paid');

  assert.equal(result.consoleErrors.length, 0, `0 console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `0 page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);

  await save();
  console.log('ISSUE #500 LIVE PROBE SUMMARY', JSON.stringify({
    patrol: staged.name,
    measuredSurrenderedPatrolSpeed: result.measuredSurrenderedPatrolSpeed,
    keepFiringResumeDist: result.keepFiringResumeDist,
    pauseResumeDist: result.pauseResumeDist,
    chaseKillSec: result.chaseKillSec,
    warContractPaid: result.warContractPaid,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });
