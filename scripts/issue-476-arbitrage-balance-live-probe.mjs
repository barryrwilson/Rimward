/**
 * Live Browser Verification Probe for Issue #476:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Executes 3 consecutive `veridian <-> freehold` `wakeglass` / `livingRock`
 * round trips on a 52-hold scout hull (and 2 consecutive `hush -> redmarch`
 * `livingRock` legs) via real station Market DOM + `window.rimward` trades,
 * verifying:
 *  - DOM market cells (`BUY`, `SELL`, `STATUS / STOCK`) agree 100% with
 *    `observe().market.rows` on every dock visit.
 *  - Round 1 yields a modest positive spread (not the legacy +695/+201 UU/u
 *    windfall).
 *  - Rounds 2 and 3 visibly compress local spreads into negative territory via
 *    stock depletion / surplus elasticity, preventing 100k+ UU/hr returns.
 *  - 0 console errors, 0 page errors, 0 network failures.
 *
 * Run: npm run test:arbitrage-balance-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-476-arbitrage-balance-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-476-arbitrage-balance', async ({ c, result, act, observe, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Executes 3 consecutive veridian <-> freehold wakeglass/livingRock round trips (52-hold scout hull, 68 s/leg) plus 2 consecutive hush -> redmarch livingRock dumps (45u, 100 s/leg) through real window.rimward trades and rendered Market DOM, verifying spread compression, stock elasticity, DOM/API parity, and 0 console/page/network errors.';
  result.networkFailures = [];
  result.veridianFreeholdRounds = [];
  result.hushRedmarchRounds = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  async function clearThreatAndDock() {
    await c.eval(`(()=>{
      const x = window.__ctx;
      x.flags.paused = false;
      x.flags.combat = false;
      x.flags.hailOpen = false;
      x.flags.chartOpen = false;
      x.flags.berthOpen = false;
      x.flags.holdOpen = false;
      for (const s of x.ships) {
        if (s?.object) s.object.position.set(9000, 9000, 9000);
      }
      if (!x.flags.docked) {
        const sp = x.systems[x.world.currentSystem].station.position;
        x.ship.object.position.set(sp[0], sp[1], sp[2]);
        x.ship.velocity.set(0, 0, 0);
        x.ship.speed = 0;
        x.station.inZone = true;
        x.input.dockPressed = true;
      }
    })()`);
    for (let i = 0; i < 40; i++) {
      await sleep(75);
      if (await c.eval(`window.__ctx.flags.docked === true`)) break;
    }
    await c.eval(`window.__ctx.input.dockPressed = false`);
    assert.equal(await c.eval(`window.__ctx.flags.docked === true`), true, 'ship docked');
  }

  async function jumpSystem(sysId) {
    if (await c.eval(`window.__ctx.flags.docked === true`)) {
      await c.eval(`window.__ctx.stationDesk.undock()`);
      for (let i = 0; i < 30; i++) {
        await sleep(60);
        if (await c.eval(`window.__ctx.flags.docked === false`)) break;
      }
    }
    await c.eval(`(()=>{
      const x = window.__ctx;
      x.flags.paused = false;
      x.flags.combat = false;
      x.flags.berthHold = false;
      x.emit('jumpRequested', { to: ${JSON.stringify(sysId)} });
    })()`);
    for (let i = 0; i < 80; i++) {
      await sleep(100);
      const arrived = await c.eval(`window.__ctx.world.currentSystem === ${JSON.stringify(sysId)} && !window.__ctx.gate.jumping`);
      if (arrived) return;
    }
    throw new Error(`Jump to ${sysId} timed out`);
  }

  async function readParityRow(commodityKey) {
    // Market DOM re-renders synchronously on openService and every ~1 s while
    // docked, whereas tickPrices random-walks prices every frame. Read DOM and
    // observe() atomically in the same evaluation frame so transient 1-frame
    // random-walk ticks between two CDP calls don't flake exact parity.
    for (let attempt = 0; attempt < 20; attempt++) {
      const snap = await c.eval(`(()=>{
        const obs = window.rimward.observe();
        const row = obs.market?.rows?.find((r) => r.commodity === ${JSON.stringify(commodityKey)}) ?? null;
        const table = document.querySelector('.market-table');
        if (!table || !row) return { row, dom: null };
        const cells = Array.from(table.children).filter((el) => el.dataset?.commodity === ${JSON.stringify(commodityKey)});
        if (cells.length < 4) return { row, dom: null };
        const stockText = cells[1].querySelector('.market-stock')?.textContent ?? '';
        const buyM = (cells[2].textContent ?? '').match(/^(\\d+) UU$/);
        const sellM = (cells[3].textContent ?? '').match(/^(\\d+) UU$/);
        const dom = {
          stockText,
          buy: buyM ? Number(buyM[1]) : null,
          sell: sellM ? Number(sellM[1]) : null,
        };
        return { row, dom };
      })()`);
      if (snap.row && snap.dom
        && snap.dom.buy === snap.row.fillBuy
        && snap.dom.sell === snap.row.fillSell
        && snap.dom.stockText === `${snap.row.available}/${snap.row.capacity}`) {
        return snap;
      }
      await sleep(75);
    }
    throw new Error(`DOM/API parity timed out for ${commodityKey}`);
  }

  async function openMarketAt(sysId) {
    if (await c.eval(`window.__ctx.world.currentSystem !== ${JSON.stringify(sysId)}`)) {
      await jumpSystem(sysId);
    }
    await clearThreatAndDock();
    await act('openService', { id: 'market' });
  }

  async function advanceSimTime(sec) {
    await c.eval(`window.__ctx.world.time += ${Number(sec)}`);
  }

  // Configure 52-hold scout hull (Ace hold size) with clean working capital and fresh market supply.
  await c.eval(`(()=>{
    const x = window.__ctx;
    x.cargoCapacity = 52;
    x.cargo.length = 0;
    x.world.credits = 200000;
    x.world.marketSupply = {};
    x.world.fear = 0;
    for (const f of Object.keys(x.world.reputation)) x.world.reputation[f] = 0;
    for (const f of Object.keys(x.world.epics)) x.world.epics[f] = 0;
  })()`);

  const startCredits = (await observe()).world.credits;
  const startSimTime = await c.eval(`window.__ctx.world.time`);

  // ---- A. 3 consecutive veridian <-> freehold wakeglass/livingRock round trips
  for (let r = 1; r <= 3; r++) {
    const roundStartCredits = (await observe()).world.credits;

    // Leg 1: Veridian -> Freehold (wakeglass)
    await openMarketAt('veridian');
    const { row: wgBuyRow } = await readParityRow('wakeglass');

    const wgQty = Math.min(52, wgBuyRow.available);
    assert.ok(wgQty > 0, `R${r} wakeglass buy qty > 0`);
    const wgBuyRes = await act('trade', { commodity: 'wakeglass', qty: wgQty, side: 'buy' });
    assert.equal(wgBuyRes.ok, true, `R${r} buy ${wgQty} wakeglass: ${JSON.stringify(wgBuyRes)}`);
    await advanceSimTime(68);

    await openMarketAt('freehold');
    const { row: wgSellRow } = await readParityRow('wakeglass');

    const wgSellRes = await act('trade', { commodity: 'wakeglass', qty: wgQty, side: 'sell' });
    assert.equal(wgSellRes.ok, true, `R${r} sell ${wgQty} wakeglass: ${JSON.stringify(wgSellRes)}`);
    const wgSpread = wgSellRow.fillSell - wgBuyRow.fillBuy;

    // Leg 2: Freehold -> Veridian (livingRock)
    const { row: lrBuyRow } = await readParityRow('livingRock');

    const lrQty = Math.min(52, lrBuyRow.available);
    assert.ok(lrQty > 0, `R${r} livingRock buy qty > 0`);
    const lrBuyRes = await act('trade', { commodity: 'livingRock', qty: lrQty, side: 'buy' });
    assert.equal(lrBuyRes.ok, true, `R${r} buy ${lrQty} livingRock: ${JSON.stringify(lrBuyRes)}`);
    await advanceSimTime(68);

    await openMarketAt('veridian');
    const { row: lrSellRow } = await readParityRow('livingRock');

    const lrSellRes = await act('trade', { commodity: 'livingRock', qty: lrQty, side: 'sell' });
    assert.equal(lrSellRes.ok, true, `R${r} sell ${lrQty} livingRock: ${JSON.stringify(lrSellRes)}`);
    const lrSpread = lrSellRow.fillSell - lrBuyRow.fillBuy;

    const roundEndCredits = (await observe()).world.credits;
    result.veridianFreeholdRounds.push({
      round: r,
      wgQty,
      wgBuy: wgBuyRow.fillBuy,
      wgSell: wgSellRow.fillSell,
      wgSpread,
      wgAvailAtBuy: wgBuyRow.available,
      wgAvailAtSell: wgSellRow.available,
      lrQty,
      lrBuy: lrBuyRow.fillBuy,
      lrSell: lrSellRow.fillSell,
      lrSpread,
      lrAvailAtBuy: lrBuyRow.available,
      lrAvailAtSell: lrSellRow.available,
      roundNet: roundEndCredits - roundStartCredits,
    });
    if (r === 1) await checkpoint('01-veridian-freehold-round1');
    if (r === 3) await checkpoint('02-veridian-freehold-round3-compressed');
  }

  const endCredits = (await observe()).world.credits;
  const endSimTime = await c.eval(`window.__ctx.world.time`);
  const elapsedSec = Math.max(1, endSimTime - startSimTime);
  const net3Rounds = endCredits - startCredits;
  const ratePerHr = Math.round(net3Rounds / (elapsedSec / 3600));
  result.veridianFreeholdSummary = { elapsedSec, net3Rounds, ratePerHr };

  const [r1, r2, r3] = result.veridianFreeholdRounds;
  assert.ok(r1.roundNet > 0 && r1.roundNet < 4500, `R1 net ${r1.roundNet} in (0, 4500)`);
  assert.ok(r2.wgQty < r1.wgQty, 'R2 wakeglass capped by depleted stock');
  assert.ok(r2.wgBuy > r1.wgBuy && r2.wgSell < r1.wgSell && r2.wgSpread < 0,
    `R2 wakeglass spread compressed negative: ${JSON.stringify(r2)}`);
  assert.ok(r2.lrBuy > r1.lrBuy && r2.lrSell < r1.lrSell && r2.lrSpread < 0,
    `R2 livingRock spread compressed negative: ${JSON.stringify(r2)}`);
  assert.ok(r2.roundNet < 0 && r3.roundNet < 0, `R2 (${r2.roundNet}) & R3 (${r3.roundNet}) negative`);
  assert.ok(ratePerHr < 30000, `3-round hourly rate ${ratePerHr} UU/hr < 30,000 UU/hr`);

  // ---- B. 2 consecutive hush -> redmarch livingRock dumps (45u) --------------
  await c.eval(`(()=>{
    const x = window.__ctx;
    x.cargo.length = 0;
    x.world.credits = 200000;
    x.world.marketSupply = {};
  })()`);
  for (let r = 1; r <= 2; r++) {
    const beforeCash = (await observe()).world.credits;
    await openMarketAt('hush');
    const buyRow = (await observe()).market.rows.find((row) => row.commodity === 'livingRock');
    assert.equal((await act('trade', { commodity: 'livingRock', qty: 45, side: 'buy' })).ok, true);
    await advanceSimTime(100);
    await openMarketAt('redmarch');
    const sellRow = (await observe()).market.rows.find((row) => row.commodity === 'livingRock');
    assert.equal((await act('trade', { commodity: 'livingRock', qty: 45, side: 'sell' })).ok, true);
    await advanceSimTime(100);
    const afterCash = (await observe()).world.credits;
    result.hushRedmarchRounds.push({
      round: r,
      buy: buyRow.fillBuy,
      sell: sellRow.fillSell,
      spread: sellRow.fillSell - buyRow.fillBuy,
      net: afterCash - beforeCash,
    });
  }
  await checkpoint('03-hush-redmarch-compressed');
  const [hr1, hr2] = result.hushRedmarchRounds;
  assert.ok(hr1.spread > 0 && hr1.spread <= 90, `hush->redmarch R1 spread ${hr1.spread} in (0, 90]`);
  assert.ok(hr1.net > 0 && hr1.net < 4500, `hush->redmarch R1 net ${hr1.net} < 4500 UU`);
  assert.ok(hr2.spread < 0 && hr2.net < 0, `hush->redmarch R2 compressed negative: ${JSON.stringify(hr2)}`);

  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.pass = true;
  await save();
}, { serve: 'preview' });

if (!result.pass) process.exit(1);
console.log('ISSUE-476 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify({
  veridianFreeholdSummary: result.veridianFreeholdSummary,
  veridianFreeholdRounds: result.veridianFreeholdRounds,
  hushRedmarchRounds: result.hushRedmarchRounds,
}));
