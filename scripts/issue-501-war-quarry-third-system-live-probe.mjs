/**
 * Live Browser Verification Probe for Issue #501:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Reproduces the exact #332 paired A/B scenario end-to-end in live WebGL:
 *  1. Loads `veridian` so its authored patrol bank exists.
 *  2. Docks at `gc_auction` (`gilded`), opens Jobs, and accepts a real offered
 *     `war-gc_auction-*` contract (`dest: veridian`).
 *  3. Docks at `redmarch` (`redledger`), opens Jobs, and accepts the paired
 *     offered `war-redmarch-*` contract (`dest: veridian`) bound to the SAME
 *     `veridian` patrol (`rec`).
 *  4. Flies to `veridian`, stages the live bound patrol into a real gate escape
 *     toward `redmarch`, waits for live `npcEscaped` + `inTransit`, and confirms
 *     BOTH contracts remain in `observe().jobs.active` while `inTransit`.
 *  5. Chases into `redmarch` (`3rd system` for `war-gc_auction-*`), lets
 *     `world.js` `arriveMigrants`/`arriveInSystem` land the patrol in `redmarch`,
 *     waits across live ticks, and verifies BOTH contracts remain `accepted`
 *     with ZERO silent `closed` / `pay: 0` events — and the live HUD contract
 *     tracker shows `Engage <name> in The Redmarch`.
 *  6. Docks at Red March to write a real `localStorage` berth autosave, reloads
 *     the browser page (`Page.reload`), resumes via Continue (`startGame`), and
 *     verifies BOTH contracts survive real browser save/load intact while the
 *     quarry sits in `redmarch`.
 *  7. Undocks in `redmarch`, engages and destroys the escaped quarry in real
 *     WebGL combat, and verifies BOTH contracts settle paid (`gcPay + rmPay`)
 *     with exact `jobState` `done`+`pay` receipts and 0 console/page/network errors.
 *
 * Run: npm run test:war-third-system-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-501-war-quarry-third-system-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-501-war-quarry-third-system', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Reproduces #332 paired A/B stacked war contracts (gc_auction + redmarch on same veridian patrol), triggers real live gate escape veridian -> redmarch, chases into redmarch (3rd system for gc_auction), verifies arrival keeps both contracts active (no silent pay:0 close) and HUD tracker targets The Redmarch, verifies real browser Page.reload + localStorage restore keeps both active, then destroys the quarry in live WebGL combat in redmarch and confirms exact dual payout with 0 console/page/network errors.';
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
    await sleep(500);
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

  // 1. Load veridian bank so gc_auction and redmarch offer war contracts targeting veridian patrols.
  await warpTo('veridian');

  // 2. Dock at gc_auction, open Jobs, and accept a real offered war contract.
  await dockAt('gc_auction');
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs at gc_auction');
  await sleep(400);
  const gcOffers = (await observe()).jobs.offers.filter((j) => j.kind === 'war');
  assert.ok(gcOffers.length >= 1, `gc_auction offers war contracts: ${JSON.stringify(gcOffers)}`);
  const gcChosen = gcOffers[0];
  assert.equal((await act('acceptJob', { id: gcChosen.id })).ok, true, `accept ${gcChosen.id}`);
  await sleep(250);

  const quarryMeta = await c.eval(`((jobId) => {
    const x = window.__ctx;
    const j = x.world.jobs.find((r) => r && r.id === jobId);
    if (!j) return null;
    const rec = (x.world.recordBanks.veridian || []).find((r) => r && r.id === j.recordId);
    return rec ? { recId: rec.id, name: rec.name, payQuoted: j.payQuoted } : null;
  })(${JSON.stringify(gcChosen.id)})`);
  assert.ok(quarryMeta, 'resolved bound veridian patrol for gc_auction war contract');
  result.quarry = quarryMeta;

  // 3. Dock at redmarch, open Jobs, and accept the paired war contract on the SAME veridian patrol.
  await undockClean();
  await dockAt('redmarch');
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs at redmarch');
  await sleep(400);
  const rmPairedId = await c.eval(`((recId) => {
    const x = window.__ctx;
    const j = x.world.jobs.find((r) => r && r.kind === 'war' && r.originSystem === 'redmarch'
      && r.state === 'offered' && r.recordId === recId);
    return j ? j.id : null;
  })(${JSON.stringify(quarryMeta.recId)})`);
  assert.ok(rmPairedId, `redmarch offers paired war contract on ${quarryMeta.recId} (${quarryMeta.name})`);
  assert.equal((await act('acceptJob', { id: rmPairedId })).ok, true, `accept ${rmPairedId}`);
  await sleep(250);

  const rmPayQuoted = await c.eval(`((jobId) => {
    const x = window.__ctx;
    const j = x.world.jobs.find((r) => r && r.id === jobId);
    return j ? j.payQuoted : 0;
  })(${JSON.stringify(rmPairedId)})`);
  assert.ok(rmPayQuoted > 0, `redmarch contract has positive payQuoted (${rmPayQuoted})`);

  // Give ample deadline headroom so real WebGL flight/reload/combat never races the timer.
  await c.eval(`((ids) => {
    const x = window.__ctx;
    for (const id of ids) {
      const j = x.world.jobs.find((r) => r && r.id === id);
      if (j) j.deadline = x.world.time + 1200;
    }
  })(${JSON.stringify([gcChosen.id, rmPairedId])})`);

  // 4. Fly to veridian, instantiate the bound patrol near the redmarch gate, and let live escape jump it veridian -> redmarch.
  await undockClean();
  await warpTo('veridian');

  const staged = await c.eval(`((recId) => {
    const x = window.__ctx;
    const rec = (x.world.recordBanks.veridian || []).find((r) => r && r.id === recId);
    if (!rec) return null;
    const gate = (x.systems.veridian.gates || []).find((g) => g && g.to === 'redmarch');
    if (!gate) return null;
    x.world.jumpGraceUntil = 0;
    x.world.starterGraceUntil = 0;
    x.asteroids.list = [];
    for (let i = x.ships.length - 1; i >= 0; i--) {
      const s = x.ships[i];
      if (!s || s.record === rec) continue;
      if (s.object && s.object.parent) s.object.parent.remove(s.object);
      if (s.record) s.record.live = false;
      x.ships.splice(i, 1);
    }
    const gp = gate.position;
    rec.state = 'enroute';
    rec.route = [
      { x: gp[0], y: gp[1], z: gp[2] },
      { x: gp[0] + 100, y: gp[1], z: gp[2] + 100 },
    ];
    rec.leg = 0;
    rec.legT = 0;
    rec.dir = 1;
    x.ship.postJumpHold = false;
    x.input.fullStop = false;
    x.ship.object.position.set(gp[0], gp[1], gp[2] + 420);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    return { gatePos: gp };
  })(${JSON.stringify(quarryMeta.recId)})`);
  assert.ok(staged, 'staged bound patrol at veridian -> redmarch gate');

  // Wait for traffic.js to instantiate the patrol natively, then put it into flee charging the redmarch gate.
  let liveInVerd = false;
  const instEnd = Date.now() + 20000;
  while (Date.now() < instEnd && !liveInVerd) {
    await sleep(250);
    liveInVerd = await c.eval(`((recId) => {
      const x = window.__ctx;
      const live = x.ships.find((s) => s && s.record && s.record.id === recId);
      if (!live) return false;
      const gate = (x.systems.veridian.gates || []).find((g) => g && g.to === 'redmarch');
      const gp = gate.position;
      live.object.position.set(gp[0], gp[1], gp[2]);
      live.ai.mode = 'flee';
      live.ai.fleeFrom = 'player';
      live.ai.lastAttacker = 'player';
      live.state.surrendered = true;
      live.state.hull = Math.max(40, Math.round((live.state.hullMax || 160) * 0.45));
      live.state.lastHitAt = 0;
      live.state.lastCombatAt = x.world.time;
      live.record.escape = {
        v: 1,
        phase: 'charge',
        kind: 'gate',
        to: 'redmarch',
        from: 'veridian',
        dest: [gp[0], gp[1], gp[2]],
        pos: [gp[0], gp[1], gp[2]],
        vel: [0, 0, 0],
        speed: 0,
        charge: 1.8,
        dwellUntil: 0,
        reason: 'gate',
        threat: 'player',
        chosenAt: x.world.time - 2,
        checkedAt: x.world.time,
        updatedAt: x.world.time,
        announced: true,
        sheltered: false,
        departed: false,
        cond: {
          hull: live.state.hull,
          hullMax: live.state.hullMax || 160,
          engine: live.state.engine || 100,
          engineMax: live.state.engineMax || 100,
          flags: { disabled: false, engineOut: false, destroyed: false, surrendered: true },
        },
      };
      return true;
    })(${JSON.stringify(quarryMeta.recId)})`);
  }
  assert.equal(liveInVerd, true, 'bound patrol instantiated in veridian and began real gate charge');

  // Wait for live npc.js/world.js to finish charging and emit real npcEscaped -> inTransit.
  let transitInfo = null;
  const escEnd = Date.now() + 15000;
  while (Date.now() < escEnd) {
    await sleep(250);
    transitInfo = await c.eval(`((recId) => {
      const x = window.__ctx;
      const rec = (x.world.recordBanks.veridian || []).find((r) => r && r.id === recId);
      if (!rec || rec.state !== 'inTransit') return null;
      return { state: rec.state, transitTo: rec.transitTo, transitEta: rec.transitEta, now: x.world.time };
    })(${JSON.stringify(quarryMeta.recId)})`);
    if (transitInfo) break;
  }
  assert.ok(transitInfo && transitInfo.transitTo === 'redmarch',
    `quarry completed live gate escape veridian -> redmarch: ${JSON.stringify(transitInfo)}`);
  result.liveEscapeTransit = transitInfo;

  // Verify BOTH contracts stay active while inTransit.
  const activeTransit = (await observe()).jobs.active.map((j) => j.id);
  assert.ok(activeTransit.includes(gcChosen.id), 'gc_auction war contract active during inTransit');
  assert.ok(activeTransit.includes(rmPairedId), 'redmarch war contract active during inTransit');

  // 5. Chase into redmarch (3rd system for gc_auction) and let arriveMigrants/arriveInSystem land the quarry naturally.
  await warpTo('redmarch');
  await c.eval(`((recId) => {
    const x = window.__ctx;
    const rec = (x.world.recordBanks.veridian || []).find((r) => r && r.id === recId);
    if (rec && rec.state === 'inTransit') rec.transitEta = x.world.time + 2;
  })(${JSON.stringify(quarryMeta.recId)})`);

  let arrived = null;
  const arrEnd = Date.now() + 15000;
  while (Date.now() < arrEnd) {
    await sleep(250);
    arrived = await c.eval(`((recId) => {
      const x = window.__ctx;
      const rec = (x.world.recordBanks.redmarch || []).find((r) => r && r.id === recId);
      return rec ? { system: rec.system, state: rec.state, name: rec.name } : null;
    })(${JSON.stringify(quarryMeta.recId)})`);
    if (arrived) break;
  }
  assert.ok(arrived && arrived.system === 'redmarch', `quarry arrived in redmarch: ${JSON.stringify(arrived)}`);

  // Dwell 2.5 seconds across live station.update / tickDeliveryJobs frames in redmarch!
  await sleep(2500);
  const obsAfterArrival = await observe();
  const activeAfterArrival = obsAfterArrival.jobs.active.map((j) => j.id);
  assert.ok(activeAfterArrival.includes(gcChosen.id),
    `#501 core: gc_auction war contract stayed active in 3rd system redmarch (active=${JSON.stringify(activeAfterArrival)})`);
  assert.ok(activeAfterArrival.includes(rmPairedId),
    `paired redmarch war contract stayed active in redmarch (active=${JSON.stringify(activeAfterArrival)})`);
  const silentClose = (obsAfterArrival.events || []).filter(
    (e) => e && e.type === 'jobState' && (e.id === gcChosen.id || e.id === rmPairedId),
  );
  assert.equal(silentClose.length, 0, `zero silent jobState closes on 3rd-system arrival: ${JSON.stringify(silentClose)}`);

  const trackerInfo = await c.eval(`(() => {
    const el = document.querySelector('[data-contract-id]');
    return el ? { id: el.dataset.contractId || '', kind: el.dataset.kind || '', text: el.innerText || '' } : null;
  })()`);
  result.trackerInRedmarch = trackerInfo;
  assert.ok(trackerInfo && trackerInfo.text.includes('The Redmarch'),
    `live HUD tracker points to The Redmarch while chasing in redmarch: ${JSON.stringify(trackerInfo)}`);
  await checkpoint('01-both-active-in-third-system');

  // 6. Real browser save/load verification: dock at Red March (berth autosave -> localStorage),
  //    reload the browser page, click Continue (`startGame`), and verify BOTH contracts survive!
  await dockAt('redmarch');
  await sleep(600);
  await c.send('Page.reload', { ignoreCache: false });
  for (let i = 0; i < 160; i++) {
    try {
      if (await c.eval('!!window.rimward')) break;
    } catch { /* context resetting during navigation */ }
    await sleep(300);
  }
  await sleep(400);
  const postReloadObs = await observe();
  if (postReloadObs.session?.phase === 'title') {
    assert.equal((await act('startGame')).ok, true, 'resume autosaved game via Continue after reload');
    await wait((s) => s.session?.phase === 'playing', 15, 'playing after reload');
  }
  await sleep(1000);
  const obsAfterReload = await observe();
  const activeAfterReload = obsAfterReload.jobs.active.map((j) => j.id);
  assert.equal(obsAfterReload.world.currentSystem, 'redmarch', 'reloaded into redmarch');
  assert.ok(activeAfterReload.includes(gcChosen.id),
    `gc_auction war contract survived real browser reload in 3rd system (active=${JSON.stringify(activeAfterReload)})`);
  assert.ok(activeAfterReload.includes(rmPairedId),
    `redmarch war contract survived real browser reload (active=${JSON.stringify(activeAfterReload)})`);
  result.survivedBrowserReload = true;
  await checkpoint('02-both-survived-browser-reload');

  // 7. Undock in redmarch, instantiate & destroy the escaped quarry in real WebGL combat,
  //    and verify BOTH stacked contracts settle paid!
  const creditsBeforeKill = (await observe()).world.credits;
  const repBeforeKill = await c.eval(`(() => ({
    gilded: window.__ctx.world.reputation?.gilded ?? 0,
    redledger: window.__ctx.world.reputation?.redledger ?? 0,
    veridian: window.__ctx.world.reputation?.veridian ?? 0,
  }))()`);

  await undockClean();
  assert.equal((await act('setWeaponGroup', { n: 1 })).ok, true, 'select group 1');

  await c.eval(`((recId) => {
    const x = window.__ctx;
    const rec = (x.world.recordBanks.redmarch || []).find((r) => r && r.id === recId);
    if (!rec) return;
    x.asteroids.list = [];
    for (let i = x.ships.length - 1; i >= 0; i--) {
      const s = x.ships[i];
      if (!s || s.record === rec) continue;
      if (s.object && s.object.parent) s.object.parent.remove(s.object);
      if (s.record) s.record.live = false;
      x.ships.splice(i, 1);
    }
    const p = x.systems.redmarch.station.position;
    const at = { x: p[0] + 1800, y: p[1], z: p[2] + 1800 };
    rec.state = 'enroute';
    rec.route = [at, { x: at.x + 250, y: at.y, z: at.z }];
    rec.leg = 0;
    rec.legT = 0;
    rec.dir = 1;
    x.ship.object.position.set(at.x, at.y, at.z + 260);
    x.ship.object.lookAt(at.x, at.y, at.z);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(0, 0, -60);
    x.ship.speed = 60;
  })(${JSON.stringify(quarryMeta.recId)})`);

  let liveId = null;
  const rmInstEnd = Date.now() + 20000;
  while (Date.now() < rmInstEnd && !liveId) {
    await sleep(250);
    liveId = await c.eval(`((recId) => {
      const x = window.__ctx;
      const live = x.ships.find((s) => s && s.record && s.record.id === recId);
      if (!live) return null;
      // Leave hull low (damaged from prior engagement in veridian) so live WebGL fire finishes it swiftly.
      live.state.screen = 0;
      live.state.shell = 0;
      live.state.hull = 22;
      live.ai.mode = 'flee';
      live.ai.fleeFrom = 'player';
      live.ai.lastAttacker = 'player';
      const p = live.object.position;
      x.ship.object.position.set(p.x, p.y, p.z + 220);
      x.ship.object.lookAt(p.x, p.y, p.z);
      x.ship.object.rotateY(Math.PI);
      x.ship.velocity.set(0, 0, -60);
      x.ship.speed = 60;
      x.targets.current = live;
      return live.id;
    })(${JSON.stringify(quarryMeta.recId)})`);
  }
  assert.ok(liveId, 'escaped war quarry instantiated natively in redmarch');

  let seq = ((await observe()).control?.seq || 0) + 1;
  const eng = await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: liveId, intent: 'engage' });
  assert.equal(eng.ok, true, `engage in redmarch ok: ${JSON.stringify(eng)}`);

  let gcPaid = null;
  let rmPaid = null;
  let killed = false;
  const killStart = Date.now();
  while (Date.now() - killStart < 60000) {
    await sleep(250);
    const s = await observe();
    for (const ev of s.events || []) {
      if (ev && ev.type === 'jobState' && ev.outcome === 'done') {
        if (ev.id === gcChosen.id) gcPaid = ev;
        if (ev.id === rmPairedId) rmPaid = ev;
      }
    }
    const deadNow = await c.eval(`((recId) => {
      const rec = (window.__ctx.world.recordBanks.redmarch || []).find((r) => r && r.id === recId);
      return rec?.state === 'dead';
    })(${JSON.stringify(quarryMeta.recId)})`);
    if (deadNow) killed = true;
    if (killed && gcPaid && rmPaid) break;
    if (!killed && s.control.state !== 'active') {
      await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: liveId, intent: 'engage' }, false);
    }
  }

  assert.equal(killed, true, `destroyed escaped quarry ${quarryMeta.name} in live WebGL combat in redmarch`);
  assert.ok(gcPaid, 'gc_auction 3rd-system war contract settled done');
  assert.ok(rmPaid, 'redmarch paired war contract settled done');
  assert.equal(gcPaid.pay, quarryMeta.payQuoted, `gc_auction exact pay receipt (${gcPaid.pay})`);
  assert.equal(rmPaid.pay, rmPayQuoted, `redmarch exact pay receipt (${rmPaid.pay})`);

  const finalObs = await observe();
  const expectedTotal = quarryMeta.payQuoted + rmPayQuoted;
  assert.equal(finalObs.world.credits - creditsBeforeKill, expectedTotal,
    `exact dual payout credited (+${expectedTotal} UU)`);
  const repAfterKill = await c.eval(`(() => ({
    gilded: window.__ctx.world.reputation?.gilded ?? 0,
    redledger: window.__ctx.world.reputation?.redledger ?? 0,
    veridian: window.__ctx.world.reputation?.veridian ?? 0,
  }))()`);
  assert.equal(repAfterKill.gilded - repBeforeKill.gilded, 2, 'gilded standing +2');
  assert.equal(repAfterKill.redledger - repBeforeKill.redledger, 2, 'redledger standing +2');
  assert.ok(repAfterKill.veridian <= repBeforeKill.veridian - 4,
    `veridian standing dropped by at least -4 (before=${repBeforeKill.veridian}, after=${repAfterKill.veridian})`);

  result.dualPayTotal = expectedTotal;
  result.gcPay = gcPaid.pay;
  result.rmPay = rmPaid.pay;
  result.repDelta = {
    gilded: repAfterKill.gilded - repBeforeKill.gilded,
    redledger: repAfterKill.redledger - repBeforeKill.redledger,
    veridian: repAfterKill.veridian - repBeforeKill.veridian,
  };
  await checkpoint('03-both-paid-in-third-system');

  assert.equal(result.consoleErrors.length, 0, `0 console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `0 page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);

  await save();
  console.log('ISSUE #501 LIVE PROBE SUMMARY', JSON.stringify({
    quarry: quarryMeta.name,
    gcJob: gcChosen.id,
    rmJob: rmPairedId,
    survivedArrivalInThirdSystem: true,
    survivedBrowserReload: result.survivedBrowserReload,
    gcPay: result.gcPay,
    rmPay: result.rmPay,
    dualPayTotal: result.dualPayTotal,
    repDelta: result.repDelta,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });
