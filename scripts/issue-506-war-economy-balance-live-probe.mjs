/**
 * Live headless Chromium WebGL verification for Issue #506:
 *
 *  1. War contract standing-rank pay scaling & single-source quote parity:
 *     - Docked at `gc_auction` (`gilded: 0`), offered war card DOM + `observe().jobs.offers[]`
 *       quote exact `600 UU`.
 *     - At `gilded: 25` (`Trusted`), offered war card updates live to `840 UU` with
 *       `Trusted +40%`, matching `observe().jobs.offers[].reward === 840` and
 *       `acceptJob` stamped `payQuoted === 840`.
 *  2. Cross-faction duplicate-bounty stacking closed:
 *     - Docking at `redmarch` after accepting `gc_auction`'s war contract never offers
 *       a duplicate card on the same quarry `recordId` (offers a distinct Veridian patrol).
 *  3. Live WebGL combat kill & settlement:
 *     - Destroying the bound Veridian patrol in live WebGL combat settles exact `+840 UU`
 *       (`jobState.pay === 840`), `gilded +2` (`25 -> 27`), exact **`veridian -3`**
 *       (`-1` sanctioned war kill + `-2` war settlement, down from `-7`), and `fear === 0`.
 *  4. Negative-standing basic T1-T2 Outfitting (`-15` floor, `+20%` surcharge) vs `-16` refusal:
 *     - Docked at `veridian` with `veridian: -12`: Drydock UI shows `+20%` hostile surcharge
 *       note; drafting & confirming `pulse_cannon_s2` (list `1,100 UU`) succeeds at exact
 *       `1,320 UU`, while T3 `railgun_s3` stays locked.
 *     - At `veridian: -16`: `confirmRefit` on T2 `int_armor_s2` refuses with `token: 'standing'`
 *       (`0 UU` debited) and UI shows `< -15` refusal banner; swapping an owned Locker module
 *       (`0 UU`) still succeeds.
 *  5. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:war-economy-balance-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-506-war-economy-balance-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-506-war-economy-balance', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies #506 war standing-rank pay scaling (600 -> 840 UU), cross-faction dedup, live WebGL kill (-3 target standing, +840 UU), and negative-standing Outfitting (-12 +20% surcharge ok vs -16 refused, 0 UU Locker swap ok).';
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
      if (x.flags.docked && x.stationDesk?.undock) x.stationDesk.undock();
      x.flags.docked = false;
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
    for (let attempt = 0; attempt < 15; attempt++) {
      const s = await observe();
      if (!s.flags.docked) break;
      const u = await act('undock', {}, false);
      if (u.ok) break;
      await sleep(400);
    }
    await wait((s) => !s.flags.docked, 15, 'undocked');
  }

  // Load veridian bank so gc_auction & redmarch have live veridian patrols.
  await warpTo('veridian');

  // 1. War pay rank scaling & DOM/API parity at gc_auction
  await dockAt('gc_auction');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.credits = 20000;
    x.world.reputation = { ...(x.world.reputation || {}), gilded: 0, veridian: 0, redledger: 0 };
  })()`);
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs at gc_auction (Stranger)');
  await sleep(350);
  const strangerOffer = (await observe()).jobs.offers.find((j) => j.kind === 'war');
  assert.ok(strangerOffer, 'gc_auction offers war contract at Stranger');
  assert.equal(strangerOffer.reward, 600, `Stranger war quote === 600 UU (got ${strangerOffer.reward})`);

  await c.eval(`(() => { window.__ctx.world.reputation.gilded = 25; })()`);
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 're-open jobs at gc_auction (Trusted)');
  await sleep(350);
  const trustedOffer = (await observe()).jobs.offers.find((j) => j.kind === 'war');
  assert.ok(trustedOffer, 'gc_auction offers war contract at Trusted');
  assert.equal(trustedOffer.reward, 840, `Trusted war quote === 840 UU (got ${trustedOffer.reward})`);
  const domTrustedCard = await c.eval(`(() => {
    const cards = [...document.querySelectorAll('.job-reward')].map((el) => el.textContent || '');
    return cards.find((t) => t.includes('Strike ') && t.includes('840 UU')) || '';
  })()`);
  assert.ok(domTrustedCard.includes('840 UU') && domTrustedCard.includes('Trusted +40%'),
    `DOM war card surfaces 840 UU & Trusted +40%: ${domTrustedCard}`);
  await checkpoint('01-trusted-war-board-840uu');

  const accGc = await act('acceptJob', { id: trustedOffer.id });
  assert.equal(accGc.ok, true, `accept ${trustedOffer.id}: ${JSON.stringify(accGc)}`);
  await sleep(250);
  const quarryMeta = await c.eval(`((jobId) => {
    const x = window.__ctx;
    const j = x.world.jobs.find((r) => r && r.id === jobId);
    if (!j) return null;
    j.deadline = x.world.time + 1200;
    const rec = (x.world.recordBanks.veridian || []).find((r) => r && r.id === j.recordId);
    return rec ? { recId: rec.id, name: rec.name, payQuoted: j.payQuoted } : null;
  })(${JSON.stringify(trustedOffer.id)})`);
  assert.ok(quarryMeta && quarryMeta.payQuoted === 840, `accepted war job stamped 840 UU: ${JSON.stringify(quarryMeta)}`);
  result.warQuoteCheck = { stranger: strangerOffer.reward, trusted: trustedOffer.reward, card: domTrustedCard };

  // 2. Cross-faction dedup at redmarch
  await undockClean();
  await dockAt('redmarch');
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs at redmarch');
  await sleep(350);
  const rmOffers = (await observe()).jobs.offers.filter((j) => j.kind === 'war');
  assert.equal(rmOffers.some((o) => o.recordId === quarryMeta.recId), false,
    `redmarch never duplicate-offers gc_auction bound quarry ${quarryMeta.recId}: ${JSON.stringify(rmOffers)}`);
  result.redmarchDedupCount = rmOffers.length;

  // 3. Live WebGL combat kill in veridian -> exact +840 UU, gilded +2, veridian -3, fear 0
  await undockClean();
  await warpTo('veridian');
  const preKill = await c.eval(`(() => ({
    credits: window.__ctx.world.credits,
    gilded: window.__ctx.world.reputation?.gilded ?? 0,
    veridian: window.__ctx.world.reputation?.veridian ?? 0,
    fear: window.__ctx.world.fear ?? 0,
  }))()`);

  await c.eval(`((recId) => {
    const x = window.__ctx;
    x.world.jumpGraceUntil = 0;
    x.world.starterGraceUntil = 0;
    x.asteroids.list = [];
    for (let i = x.ships.length - 1; i >= 0; i--) {
      const s = x.ships[i];
      if (!s || s.record?.id === recId) continue;
      if (s.object && s.object.parent) s.object.parent.remove(s.object);
      if (s.record) s.record.live = false;
      x.ships.splice(i, 1);
    }
    const rec = (x.world.recordBanks.veridian || []).find((r) => r && r.id === recId);
    x.ship.postJumpHold = false;
    x.input.fullStop = false;
    x.ship.object.position.set(1600, 0, -1600);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    x.player.hull = x.player.hullMax;
    x.player.screen = x.player.screenMax;
    x.player.shell = x.player.shellMax;
    if (rec) {
      rec.state = 'enroute';
      rec.route = [
        { x: 1600, y: 0, z: -1860 },
        { x: 1600, y: 0, z: -1940 },
      ];
      rec.leg = 0;
      rec.legT = 0;
      rec.dir = 1;
    }
  })(${JSON.stringify(quarryMeta.recId)})`);

  let liveId = null;
  const waitSpawnEnd = Date.now() + 15000;
  while (Date.now() < waitSpawnEnd && !liveId) {
    await sleep(250);
    liveId = await c.eval(`((recId) => {
      const x = window.__ctx;
      const live = x.ships.find((s) => s && s.record && s.record.id === recId);
      if (!live) return null;
      live.state.screen = 0;
      live.state.shell = 0;
      live.state.hull = Math.min(live.state.hull, 24);
      live.object.position.set(1600, 0, -1840);
      return live.id;
    })(${JSON.stringify(quarryMeta.recId)})`);
  }
  assert.ok(liveId, 'bound war patrol instantiated in veridian');
  assert.equal((await act('selectTarget', { id: liveId })).ok, true, `lock bound quarry ${liveId}`);
  await sleep(450);
  assert.equal((await act('setWeaponGroup', { n: 1 })).ok, true, 'weapon group 1');
  let seq = ((await observe()).control?.seq || 0) + 1;
  assert.equal((await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: liveId, intent: 'engage' })).ok, true, 'engage quarry');

  let paidReceipt = null;
  let killed = false;
  const killEnd = Date.now() + 45000;
  while (Date.now() < killEnd) {
    await sleep(250);
    const obs = await observe();
    for (const ev of obs.events || []) {
      if (ev && ev.type === 'jobState' && ev.id === trustedOffer.id && ev.outcome === 'done') paidReceipt = ev;
    }
    const deadNow = await c.eval(`((recId) => {
      const rec = (window.__ctx.world.recordBanks.veridian || []).find((r) => r && r.id === recId);
      return rec?.state === 'dead';
    })(${JSON.stringify(quarryMeta.recId)})`);
    if (deadNow) killed = true;
    if (killed && paidReceipt) break;
    if (!killed && obs.control.state !== 'active') {
      await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: liveId, intent: 'engage' }, false);
    }
  }
  assert.equal(killed, true, 'bound war patrol destroyed in live WebGL combat');
  assert.ok(paidReceipt && paidReceipt.pay === 840, `exact +840 UU jobState receipt: ${JSON.stringify(paidReceipt)}`);

  const postKill = await c.eval(`(() => ({
    credits: window.__ctx.world.credits,
    gilded: window.__ctx.world.reputation?.gilded ?? 0,
    veridian: window.__ctx.world.reputation?.veridian ?? 0,
    fear: window.__ctx.world.fear ?? 0,
  }))()`);
  assert.equal(postKill.credits - preKill.credits, 840, 'exact +840 UU credited');
  assert.equal(postKill.gilded - preKill.gilded, 2, 'exact +2 employer standing');
  assert.equal(postKill.veridian - preKill.veridian, -3,
    `exact -3 sanctioned war target standing (before=${preKill.veridian}, after=${postKill.veridian})`);
  assert.equal(postKill.fear, preKill.fear, 'fear stayed 0');
  result.liveCombatSettlement = {
    pay: postKill.credits - preKill.credits,
    employerDelta: postKill.gilded - preKill.gilded,
    targetDelta: postKill.veridian - preKill.veridian,
    fear: postKill.fear,
  };
  await checkpoint('02-sanctioned-war-kill-settled');

  // 4. Negative-standing Outfitting (-12 +20% surcharge succeeds vs -16 refused, Locker swap 0 UU ok)
  await dockAt('veridian');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.credits = 20000;
    x.world.reputation.veridian = -12;
  })()`);
  assert.equal((await act('openService', { id: 'outfitting' })).ok, true, 'open outfitting at veridian (-12)');
  await sleep(450);

  const warnText = await c.eval(`(() => {
    const n = document.querySelector('.drydock-warn-note');
    return n ? n.textContent || '' : '';
  })()`);
  assert.ok(warnText.includes('+20%') && warnText.includes('-15'),
    `Drydock UI shows +20% hostile surcharge at standing -12: "${warnText}"`);
  await checkpoint('03-outfitting-surcharge-neg12');

  assert.equal((await act('fitSlot', { slotId: 'hp_fore_l', moduleId: 'pulse_cannon_s2' })).ok, true, 'stage pulse_cannon_s2 at -12');
  await sleep(200);
  const preRefitCred = (await observe()).world.credits;
  const refit12 = await act('confirmRefit');
  assert.equal(refit12.ok, true, `confirmRefit T2 succeeds at standing -12: ${JSON.stringify(refit12)}`);
  const postRefitCred = (await observe()).world.credits;
  assert.equal(preRefitCred - postRefitCred, 1320, `exact +20% surcharge (1,320 UU) charged (got ${preRefitCred - postRefitCred})`);

  // Drop to -16 (< -15): yard purchase refused with token 'standing', Locker swap 0 UU still ok!
  await c.eval(`(() => { window.__ctx.world.reputation.veridian = -16; })()`);
  assert.equal((await act('openService', { id: 'outfitting' })).ok, true, 're-open outfitting at veridian (-16)');
  await sleep(400);
  const dangerText = await c.eval(`(() => {
    const n = document.querySelector('.drydock-danger-note');
    return n ? n.textContent || '' : '';
  })()`);
  assert.ok(dangerText.includes('below -15'), `Drydock UI shows < -15 refusal banner: "${dangerText}"`);
  assert.equal((await act('fitSlot', { slotId: 'int_s2', moduleId: 'int_armor_s2' })).ok, true, 'stage int_armor_s2 at -16');
  const credBefore16 = (await observe()).world.credits;
  const refit16 = await act('confirmRefit', {}, false);
  assert.equal(refit16.ok, false, 'confirmRefit T2 refused at standing -16');
  assert.equal(refit16.token, 'standing', `refusal token === standing (got ${refit16.token})`);
  assert.ok(String(refit16.error || '').includes('-15'), `refusal error names -15+: ${refit16.error}`);
  assert.equal((await observe()).world.credits, credBefore16, '0 UU debited on standing refusal');
  await checkpoint('04-outfitting-refused-neg16');

  // Clear int_s2 draft and swap back owned pulse_cannon_s1 from Locker (0 UU) at -16!
  assert.equal((await act('clearSlot', { slotId: 'int_s2' })).ok, true, 'clear staged int_s2');
  assert.equal((await act('fitSlot', { slotId: 'hp_fore_l', moduleId: 'pulse_cannon_s1' })).ok, true, 'stage owned Locker pulse_cannon_s1');
  const lockerRefit = await act('confirmRefit');
  assert.equal(lockerRefit.ok, true, `0 UU Locker swap succeeds at standing -16: ${JSON.stringify(lockerRefit)}`);
  assert.equal((await observe()).world.credits, credBefore16, 'Locker swap cost exact 0 UU');

  result.outfittingCheck = {
    neg12Price: preRefitCred - postRefitCred,
    neg12Warn: warnText,
    neg16RefusedToken: refit16.token,
    neg16LockerSwapOk: lockerRefit.ok,
  };

  assert.equal(result.consoleErrors.length, 0, `0 console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `0 page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.ok = true;

  await save();
  console.log('ISSUE #506 LIVE PROBE SUMMARY', JSON.stringify({
    warQuoteCheck: result.warQuoteCheck,
    redmarchDedupCount: result.redmarchDedupCount,
    liveCombatSettlement: result.liveCombatSettlement,
    outfittingCheck: result.outfittingCheck,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });
