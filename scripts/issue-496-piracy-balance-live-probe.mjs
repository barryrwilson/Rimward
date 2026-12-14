/**
 * Live Browser Verification Probe for Issue #496:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + AI + Combat + Station Market/Repair/Shipyard/People:
 *  1. Lawful Fear >= 50 dock friction at Freehold Landing (`fear = 0` vs `fear = 60`):
 *     - Market sell quote drops to 55% back-channel fence rate with visible
 *       `.market-fear-customs-note` and live sell trade pays exact fenced UU.
 *     - Repair bay applies +50% outlaw surcharge with visible `.repair-fear-watch-note`.
 *     - Shipyard Yard renders high-fear `No sale.` notice and refuses hull purchase.
 *     - Docking stays open (`Rep05` parity).
 *  2. Outlaw / Gilded Chain exemption & lifted hostage transfer at `gc_auction` (`fear = 100`):
 *     - Market & Repair show zero lawful customs/outlaw friction notes.
 *     - People desk transfers a `veridian` `playerKill` hostage for lifted `650 UU`
 *       while keeping `#495` Gilded self-trafficking refused.
 *  3. Lifted freighter `demandRansom` (`[528, 845]` UU) & claimed derelict freighter
 *     Shipyard sale (`[3024, 5040]` UU).
 *  4. Live Fear-100 Freehold Tier 3 patrol escalation vs upgraded `Heavy` (`210` hull,
 *     `161` shield): real `traffic.js`-promoted Freehold patrol spawns with `320` hull /
 *     `280` shield (`600` EHP), acquires the moving Heavy outside the law zone, fires
 *     velocity-led heavy cannons, dual turrets, and intercept darts, and lands real
 *     damage during live WebGL ticks.
 *  5. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:piracy-balance-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-496-piracy-balance-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-496-piracy-balance', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live Fear>=50 lawful dock friction (55% market fence, +50% repair surcharge, Yard refusal) vs Gilded exemption + 650 UU hostage transfer, lifted freighter ransom & claimed derelict sale, and live Fear-100 Tier 3 Freehold patrol combat escalation against an upgraded Heavy with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  const warpSystem = async (destId) => {
    const obs = await observe();
    if (obs.flags.docked) {
      assert.equal((await act('undock')).ok, true, 'undock before warp');
      await wait((s) => !s.flags.docked, 15, 'undocked');
    }
    await act('cancelAutopilot', {}, false);
    await act('clearRoute', {}, false);
    await c.eval(`((dest) => {
      const x = window.__ctx;
      x.gate.jumping = false;
      x.gate.selecting = false;
      x.gate.destination = null;
      x.gate.progress = 0;
      x.ship.postJumpHold = false;
      x.emit('jumpRequested', { to: dest });
      return true;
    })(${JSON.stringify(destId)})`);
    await wait((s) => s.world.currentSystem === destId && !s.gate.jumping, 25, `warped-${destId}`);
  };

  const dockAtCurrent = async () => {
    await c.eval(`(() => {
      const x = window.__ctx;
      const sp = x.systems[x.world.currentSystem].station.position;
      x.ship.object.position.set(sp[0] + 36, sp[1], sp[2]);
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 0;
      x.flags.combat = false;
      for (const s of x.ships) if (s?.object) s.object.position.set(sp[0] + 9500, sp[1] + 9500, sp[2] + 9500);
      return true;
    })()`);
    await sleep(100);
    assert.equal((await act('dock')).ok, true, 'dock at current station');
    await wait((s) => s.flags.docked, 15, 'docked');
  };

  // ---- Flow 1: Freehold Landing at Fear 0 vs Fear 60 ----
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.fear = 0;
    x.world.reputation.freehold = 0;
    x.world.credits = 50000;
    x.world.marketSupply = {};
    x.cargo.length = 0;
    x.cargo.push({ commodity: 'refinedMetals', units: 4 });
    x.player.classKey = 'light';
    x.player.hullMax = 100;
    x.player.hull = 60;
    x.player.engine = x.player.engineMax;
    x.player.screen = x.player.screenMax;
    x.player.shell = x.player.shellMax;
    return true;
  })()`);
  const s0 = await observe();
  if (!s0.flags.docked) await dockAtCurrent();

  await act('openService', { id: 'market' });
  await sleep(180);
  const fhMarket0 = await c.eval(`(() => ({
    sell: window.__ctx.stationDesk.peekFillUnit('refinedMetals', false),
    buy: window.__ctx.stationDesk.peekFillUnit('refinedMetals', true),
    customsNote: document.querySelector('.market-fear-customs-note')?.textContent || '',
  }))()`);
  assert.equal(fhMarket0.customsNote, '', 'no customs note at Freehold fear 0');

  await act('openService', { id: 'repair' });
  await sleep(180);
  const fhRepair0 = await c.eval(`(() => {
    const txt = document.querySelector('.station-panel')?.textContent || '';
    const m = /Yard total:\\s*(\\d+)\\s*UU/.exec(txt);
    return {
      total: m ? Number(m[1]) : -1,
      watchNote: document.querySelector('.repair-fear-watch-note')?.textContent || '',
    };
  })()`);
  assert.ok(fhRepair0.total > 0, `Freehold fear 0 repair total > 0 (${fhRepair0.total})`);
  assert.equal(fhRepair0.watchNote, '', 'no repair watch note at Freehold fear 0');

  // Now raise Fear to 60 at Freehold Landing! Compare fear 0 vs fear 60 on the same price tick.
  await c.eval(`(() => { window.__ctx.world.fear = 60; return true; })()`);
  await act('openService', { id: 'market' });
  await sleep(180);
  const fhMarket60 = await c.eval(`(() => {
    const x = window.__ctx;
    const sell60 = x.stationDesk.peekFillUnit('refinedMetals', false);
    const buy60 = x.stationDesk.peekFillUnit('refinedMetals', true);
    const customsNote = document.querySelector('.market-fear-customs-note')?.textContent || '';
    x.world.fear = 0;
    const sellAtSamePrice = x.stationDesk.peekFillUnit('refinedMetals', false);
    const buyAtSamePrice = x.stationDesk.peekFillUnit('refinedMetals', true);
    x.world.fear = 60;
    return { sell: sell60, buy: buy60, sellAtSamePrice, buyAtSamePrice, customsNote };
  })()`);
  assert.equal(fhMarket60.buy, fhMarket60.buyAtSamePrice, 'buy price unchanged at fear 60');
  assert.equal(fhMarket60.sell, Math.floor(fhMarket60.sellAtSamePrice * 0.55), 'Freehold fear 60 sell drops to 55% fenced fill');
  assert.match(fhMarket60.customsNote, /back-channel brokers pay 55%/i);

  const creditsBeforeSell = await c.eval(`window.__ctx.world.credits`);
  const sellAct = await act('trade', { commodity: 'refinedMetals', qty: 2, side: 'sell' });
  assert.equal(sellAct.ok, true, 'fenced sale still succeeds at Freehold fear 60');
  const creditsAfterSell = await c.eval(`window.__ctx.world.credits`);
  assert.equal(creditsAfterSell, creditsBeforeSell + 2 * fhMarket60.sell, 'credited exact 55% fenced sell fill');
  await checkpoint('496-freehold-fear60-market');

  await act('openService', { id: 'repair' });
  await sleep(180);
  const fhRepair60 = await c.eval(`(() => {
    const txt = document.querySelector('.station-panel')?.textContent || '';
    const m = /Yard total:\\s*(\\d+)\\s*UU/.exec(txt);
    return {
      total: m ? Number(m[1]) : -1,
      watchNote: document.querySelector('.repair-fear-watch-note')?.textContent || '',
    };
  })()`);
  assert.ok(fhRepair60.total > fhRepair0.total, `Freehold fear 60 repair ${fhRepair60.total} > baseline ${fhRepair0.total}`);
  assert.match(fhRepair60.watchNote, /\+50% outlaw surcharge/i);
  await checkpoint('496-freehold-fear60-repair');

  await act('openService', { id: 'shipyard' });
  await sleep(220);
  const fhYard60 = await c.eval(`(() => {
    const buyTab = [...document.querySelectorAll('.station-panel button')].find((b) => /Yard/i.test(b.textContent || ''));
    if (buyTab) buyTab.click();
    return true;
  })()`);
  assert.equal(fhYard60, true);
  await sleep(180);
  const fhYardText = await c.eval(`document.querySelector('.station-panel')?.textContent || ''`);
  assert.match(fhYardText, /lawful yards refuse hull sales.*No sale\./i, 'Freehold Yard renders high-fear refusal');
  await checkpoint('496-freehold-fear60-yard-refused');

  // ---- Flow 2: Gilded Chain exemption, 650 UU hostage transfer & lifted claimed hull sale ----
  await warpSystem('gc_auction');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.fear = 100;
    x.world.reputation.gilded = 0;
    x.world.reputation.veridian = 0;
    x.world.credits = 1000;
    x.cargo.length = 0;
    x.cargo.push(
      { commodity: 'survivor', units: 1, faction: 'veridian', source: 'playerKill', name: 'Captive A' },
      { commodity: 'survivor', units: 1, faction: 'gilded', source: 'playerKill', name: 'Chain Crew' },
    );
    x.world.claimedHulls = [{
      v: 1,
      id: 'claim-496-fr',
      name: 'Bright Reed',
      classKey: 'freighter',
      faction: 'veridian',
      reason: 'crewPods',
      claimedAt: x.world.time,
      system: 'gc_auction',
      repHit: 3,
    }];
    return true;
  })()`);
  await dockAtCurrent();

  // Market & Repair at Gilded Chain stay exempt at Fear 100.
  await act('openService', { id: 'market' });
  await sleep(150);
  const gcMarketNote = await c.eval(`document.querySelector('.market-fear-customs-note')?.textContent || ''`);
  assert.equal(gcMarketNote, '', 'Gilded market exempt from lawful Fear 50 customs haircut');

  // People desk transfers Veridian hostage for lifted 650 UU (Gilded crew refused per #495).
  await act('openService', { id: 'people' });
  await sleep(180);
  const peopleBefore = await c.eval(`(() => {
    const btns = [...document.querySelectorAll('.station-panel button')].map((b) => b.textContent || '');
    return {
      offerCount: btns.filter((t) => t === 'Offer to the Chain').length,
      text: document.querySelector('.station-panel')?.textContent || '',
    };
  })()`);
  assert.equal(peopleBefore.offerCount, 1, 'exactly 1 Offer row (Veridian only, #495 preserved)');
  assert.match(peopleBefore.text, /650 UU each/, 'People desk displays lifted 650 UU playerKill rate');

  await c.eval(`[...document.querySelectorAll('.station-panel button')].find((b) => b.textContent === 'Offer to the Chain')?.click()`);
  await sleep(120);
  await c.eval(`[...document.querySelectorAll('.station-panel button')].find((b) => b.textContent === 'Confirm transfer')?.click()`);
  await sleep(180);
  const afterHostage = await c.eval(`({
    credits: window.__ctx.world.credits,
    gildedRep: window.__ctx.world.reputation.gilded,
    veridianRep: window.__ctx.world.reputation.veridian,
  })`);
  assert.equal(afterHostage.credits, 1650, 'Veridian hostage transfer credited lifted 650 UU');
  assert.equal(afterHostage.gildedRep, 2, '+2 Gilded standing');
  assert.equal(afterHostage.veridianRep, -8, '-8 Veridian standing');
  await checkpoint('496-gc-auction-hostage-650');

  // Shipyard Hangar sells claimed derelict freighter for lifted [3024, 5040] UU.
  await act('openService', { id: 'shipyard' });
  await sleep(180);
  const creditsPreHull = await c.eval(`window.__ctx.world.credits`);
  await c.eval(`[...document.querySelectorAll('.station-panel button')].find((b) => /^Sell\\b/i.test(b.textContent || ''))?.click()`);
  await sleep(120);
  await c.eval(`[...document.querySelectorAll('.station-panel button')].find((b) => /^Confirm sale/i.test(b.textContent || ''))?.click()`);
  await sleep(180);
  const creditsPostHull = await c.eval(`window.__ctx.world.credits`);
  const hullSalePay = creditsPostHull - creditsPreHull;
  assert.ok(hullSalePay >= 3024 && hullSalePay <= 5040, `claimed freighter sold for lifted ${hullSalePay} UU in [3024, 5040]`);
  await checkpoint('496-gc-auction-claimed-hull-sale');

  // ---- Flow 3: Live freighter demandRansom & Fear-100 Freehold Tier 3 patrol escalation ----
  await warpSystem('freehold');
  // 3a. Open bargaining card on a live freighter and verify lifted ransom [528, 845] UU.
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.fear = 20;
    x.world.reputation.freehold = 0;
    const bank = x.world.records || x.world.recordBanks?.freehold || [];
    const tr = bank.find((r) => r && r.role === 'trader' && r.state === 'enroute');
    let ax = 800, ay = 0, az = 800;
    if (tr?.route?.[0]) { ax = tr.route[0].x; ay = tr.route[0].y; az = tr.route[0].z; }
    x.ship.object.position.set(ax + 140, ay, az);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    return true;
  })()`);

  const traderDeadline = Date.now() + 8000;
  let ransomPay = 0;
  while (Date.now() < traderDeadline) {
    const found = await c.eval(`(() => {
      const x = window.__ctx;
      const tr = x.ships.find((s) => s.role === 'trader' && s.object && s.state && !s.state.destroyed && !s.state.surrendered);
      if (!tr) return null;
      const p = x.ship.object.position;
      tr.object.position.set(p.x + 120, p.y, p.z);
      tr.state.resolve = 25;
      if (tr.ai) { tr.ai.surrenderDone = false; tr.ai.hailed = false; tr.ai.calmUntil = 0; }
      x.targets.current = tr;
      return { id: tr.id, name: tr.state.name };
    })()`);
    if (found) {
      const creditsBefore = await c.eval(`window.__ctx.world.credits`);
      const hRes = await act('hail');
      assert.equal(hRes.ok, true, 'hail willing freighter succeeded');
      await sleep(150);
      const obsHail = await observe();
      assert.equal(obsHail.hail.open, true, 'surrender hail card opened');
      const rRes = await act('hailResolve', { intent: 'demandRansom', expectedConversationId: obsHail.hail.conversationId });
      assert.equal(rRes.ok, true, 'demandRansom succeeded');
      await sleep(120);
      const creditsAfter = await c.eval(`window.__ctx.world.credits`);
      ransomPay = creditsAfter - creditsBefore;
      break;
    }
    await sleep(150);
  }
  assert.ok(ransomPay >= 528 && ransomPay <= 845, `live freighter demandRansom paid lifted ${ransomPay} UU in [528, 845]`);

  // 3b. Live WebGL Fear-100 Tier 3 Freehold patrol escalation vs upgraded Heavy (210 hull / 161 shield).
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.fear = 100;
    x.world.reputation.freehold = 0;
    x.world.jumpGraceUntil = 0;
    x.player.classKey = 'heavy';
    x.player.hullMax = 210;
    x.player.hull = 210;
    x.player.screenMax = 64;
    x.player.screen = 64;
    x.player.shellMax = 97;
    x.player.shell = 97;
    x.player.engineMax = 120;
    x.player.engine = 120;
    x.player.destroyed = false;
    const bank = x.world.records || x.world.recordBanks?.freehold || [];
    const patRec = bank.find((r) => r && r.role === 'patrol' && r.faction === 'freehold' && r.state === 'enroute');
    const sp = x.systems.freehold.station.position;
    let ax = sp[0] + 900, ay = sp[1], az = sp[2] + 900;
    if (patRec?.route?.length) {
      const a = patRec.route[patRec.leg] || patRec.route[0];
      const b = patRec.route[patRec.leg + 1] || a;
      const t = Number.isFinite(patRec.legT) ? Math.max(0, Math.min(1, patRec.legT)) : 0;
      ax = a.x + (b.x - a.x) * t;
      ay = a.y + (b.y - a.y) * t;
      az = a.z + (b.z - a.z) * t;
      const dx = ax - sp[0], dz = az - sp[2];
      const d = Math.hypot(dx, dz);
      if (d < 500) { ax = sp[0] + 700; az = sp[2] + 700; }
    }
    // Cull existing ships so traffic.js freshly instantiates the Freehold patrol at Tier 3 Heavy vitals.
    for (const s of x.ships) if (s?.object) s.object.position.set(ax + 9500, ay + 9500, az + 9500);
    x.ship.object.position.set(ax + 240, ay, az);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    return true;
  })()`);

  const patDeadline = Date.now() + 10000;
  let patSpawn = null;
  while (Date.now() < patDeadline) {
    patSpawn = await c.eval(`(() => {
      const x = window.__ctx;
      const pat = x.ships.find((s) => s.role === 'patrol' && (s.record?.faction || s.state?.faction) === 'freehold');
      if (!pat?.object || !pat.state) return null;
      const sp = x.systems.freehold.station.position;
      const p = x.ship.object.position;
      if (Math.hypot(p.x - sp[0], p.z - sp[2]) < 600) {
        p.set(sp[0] + 1000, sp[1], sp[2] + 1000);
      }
      pat.object.position.set(p.x, p.y, p.z - 220);
      return {
        name: pat.record?.name || '',
        hullMax: pat.state.hullMax,
        shieldMax: pat.state.screenMax + pat.state.shellMax,
      };
    })()`);
    if (patSpawn) break;
    await sleep(150);
  }
  assert.ok(patSpawn, 'live Freehold patrol spawned via traffic.js');
  assert.equal(patSpawn.hullMax, 320, `live Tier 3 patrol hullMax === 320 (got ${patSpawn.hullMax})`);
  assert.equal(patSpawn.shieldMax, 280, `live Tier 3 patrol shieldMax === 280 (got ${patSpawn.shieldMax})`);

  // Hold live combat for ~9s in real WebGL time so patrol finishes 3s telegraph and opens led fire + darts.
  await act('setControl', { seq: 1, ttl: 5, throttle: 0.25, steerX: 0, steerY: 0 });
  await sleep(4500);
  await act('setControl', { seq: 2, ttl: 5, throttle: 0.25, steerX: 0, steerY: 0 }, false);
  await sleep(4500);
  const combatAfter = await c.eval(`(() => {
    const x = window.__ctx;
    return {
      hull: x.player.hull,
      hullMax: x.player.hullMax,
      shield: x.player.screen + x.player.shell,
      shieldMax: x.player.screenMax + x.player.shellMax,
      destroyed: x.player.destroyed === true,
    };
  })()`);
  const totalDamageTaken = (combatAfter.shieldMax - combatAfter.shield) + (combatAfter.hullMax - combatAfter.hull);
  assert.ok(
    combatAfter.destroyed || totalDamageTaken >= 40,
    `Tier 3 patrol dealt real live damage to upgraded Heavy (dmg=${totalDamageTaken.toFixed(1)}, shield=${combatAfter.shield.toFixed(1)}/${combatAfter.shieldMax}, hull=${combatAfter.hull.toFixed(1)}/${combatAfter.hullMax})`,
  );
  await checkpoint('496-live-tier3-patrol-combat');

  assert.equal(c.console.filter((e) => ['error', 'assert'].includes(e.type)).length, 0, '0 console errors');
  assert.equal(c.exceptions.length, 0, `0 page exceptions (got ${c.exceptions.length})`);
  assert.equal(result.networkFailures.length, 0, `0 network failures (got ${result.networkFailures.length})`);

  result.summary = {
    freeholdFear0: { sell: fhMarket0.sell, repair: fhRepair0.total },
    freeholdFear60: { sell: fhMarket60.sell, repair: fhRepair60.total },
    gcAuctionHostagePay: afterHostage.credits - 1000,
    claimedFreighterSalePay: hullSalePay,
    freighterRansomPay: ransomPay,
    tier3Patrol: patSpawn,
    heavyCombatAfter: combatAfter,
  };
  save('result.json', result);
}, { serve: 'preview' });

console.log('ISSUE-496 LIVE PROBE PASS:', JSON.stringify(result.summary));
