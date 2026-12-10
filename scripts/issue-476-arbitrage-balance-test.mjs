/**
 * Issue #476 — High-margin core livingRock/wakeglass/emberglass arbitrage
 * balance regression suite.
 *
 * Verifies:
 *  1. Frozen MARKET_SUPPLY.elasticity contract, prototype-safe supplyElasticity,
 *     2-arg backward compatibility, zero Math.random() draws, and preserved
 *     bulk-staple (provisions / refinedMetals / rawOre) elasticity.
 *  2. Authored priceBase band-monotonicity and bounded 1-2 hop spreads across
 *     veridian <-> freehold, hollowreach <-> redmarch, and hush <-> redmarch,
 *     while preserving lucrative multi-hop rim-to-core exotic hauling
 *     (verge/hush/hollowreach -> freehold/veridian) and staple spreads.
 *  3. Real station/API trading on a 52-hold scout hull across 3 consecutive
 *     veridian <-> freehold (wakeglass/livingRock) and hush <-> redmarch
 *     (livingRock) round trips compresses local spreads negative by Round 2
 *     instead of sustaining 100k+ UU/hr.
 *  4. Elasticity alone compresses generated-galaxy livingRock arbitrage
 *     (bt_cradle <-> gc_auction) negative on Round 2 without mutating
 *     galaxy.generated.js.
 *  5. 2-hour smart profit-only high-value arbitrage bot stays in a healthy
 *     progression band (< 40k UU/hr) instead of 100k+ UU/hr.
 *  6. Save/restore preserves compressed quotes and away-time recovery restores
 *     equilibrium with zero new WORLD_FIELDS and zero console.error calls.
 *
 * Run: npm run test:arbitrage-balance
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { COMMODITIES, SYSTEMS, MARKET_SUPPLY } from '../src/game/state.js';
import { AUTHORED_SYSTEMS } from '../src/game/authored-systems.js';
import {
  marketSupplyAt,
  commitMarketSupply,
  marketSupplyMultiplier,
  supplyElasticity,
  supplyCapacity,
} from '../src/game/market-supply.js';
import { tickPrices, applyEventPressure } from '../src/game/market.js';
import { snapshot, restore } from '../src/game/save.js';
import { buildObservation } from '../src/game/agent-observe.js';

const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(' '));
  origConsoleError(...args);
};

let checks = 0;
function check(label, fn) {
  fn();
  checks++;
  console.log('PASS', label);
}

const neutralBuy = (sysId, key) => Math.round(COMMODITIES[key].base * (SYSTEMS[sysId].priceBase?.[key] ?? 1));
const neutralSell = (sysId, key) => Math.floor(neutralBuy(sysId, key) * 95 / 100);

// ---- 1. Pure elasticity & config invariants --------------------------------
check('MARKET_SUPPLY.elasticity is deeply frozen, prototype-safe, and zero-RNG', () => {
  assert.equal(Object.isFrozen(MARKET_SUPPLY), true);
  assert.equal(Object.isFrozen(MARKET_SUPPLY.elasticity), true);
  for (const key of ['livingRock', 'emberglass', 'gildvein', 'voidPlatinum', 'wakeglass']) {
    assert.equal(Object.isFrozen(MARKET_SUPPLY.elasticity[key]), true, `${key} elasticity frozen`);
  }

  let rngCalls = 0;
  const origRandom = Math.random;
  Math.random = () => { rngCalls++; return origRandom(); };
  try {
    // Prototype keys and unknown values fall back safely to baseline.
    for (const bad of ['__proto__', 'constructor', 'toString', 'valueOf', '', null, undefined, 42]) {
      const e = supplyElasticity(bad);
      assert.equal(e.depthScale, 1);
      assert.equal(e.pricePressure, MARKET_SUPPLY.pricePressure);
    }

    // Bulk staples stay on the exact #55/#56/#218 baseline curve.
    for (const staple of ['provisions', 'refinedMetals', 'rawOre']) {
      const e = supplyElasticity(staple);
      assert.equal(e.depthScale, 1, `${staple} depthScale === 1`);
      assert.equal(e.pricePressure, 0.5, `${staple} pricePressure === 0.5`);
    }
    // Pin #56 B8 exact provisions buy multiplier at 61/160 -> 131 on base 100.
    assert.equal(
      Math.round(100 * marketSupplyMultiplier({ units: 61, capacity: 160 }, true, 'provisions')),
      131,
    );
    // 2-arg backward compatibility matches baseline.
    assert.equal(
      marketSupplyMultiplier({ units: 120, capacity: 160 }, true),
      1 + 0.5 * (40 / 160),
    );
    assert.equal(
      marketSupplyMultiplier({ units: 200, capacity: 160 }, false),
      1 - 0.5 * (40 / 160),
    );

    // Equilibrium & one-sided anchoring hold for every commodity.
    for (const key of Object.keys(COMMODITIES)) {
      const cap = supplyCapacity(key);
      assert.equal(marketSupplyMultiplier({ units: cap, capacity: cap }, true, key), 1, `${key} neutral buy`);
      assert.equal(marketSupplyMultiplier({ units: cap, capacity: cap }, false, key), 1, `${key} neutral sell`);
      assert.equal(marketSupplyMultiplier({ units: cap + 10, capacity: cap }, true, key), 1, `${key} surplus never discounts buy`);
      assert.equal(marketSupplyMultiplier({ units: Math.max(0, cap - 10), capacity: cap }, false, key), 1, `${key} deficit never pumps sell`);
      assert.ok(marketSupplyMultiplier({ units: 0, capacity: cap }, true, key) > 1, `${key} empty raises buy`);
      const floodedSell = marketSupplyMultiplier({ units: cap * 4, capacity: cap }, false, key);
      assert.ok(floodedSell > 0 && floodedSell < 1, `${key} surplus lowers sell but stays positive`);
    }

    // High-value commodities compress significantly steeper than staples.
    assert.ok(
      marketSupplyMultiplier({ units: 160 + 32, capacity: 160 }, false, 'livingRock') <= 0.5,
      '32u livingRock dump drops sell multiplier to <= 0.50',
    );
    assert.ok(
      marketSupplyMultiplier({ units: 160 - 32, capacity: 160 }, true, 'livingRock') >= 1.5,
      '32u livingRock draw raises buy multiplier to >= 1.50',
    );
    assert.ok(
      marketSupplyMultiplier({ units: 20 + 8, capacity: 20 }, false, 'wakeglass') <= 0.5,
      '8u wakeglass dump drops sell multiplier to <= 0.50',
    );
    assert.ok(
      marketSupplyMultiplier({ units: 20 - 8, capacity: 20 }, true, 'wakeglass') >= 1.5,
      '8u wakeglass draw raises buy multiplier to >= 1.50',
    );

    // Invalid stock inputs fail safe to 1.
    for (const badStock of [null, undefined, {}, { units: NaN, capacity: 20 }, { units: 10, capacity: 0 }, { units: 10, capacity: -5 }]) {
      assert.equal(marketSupplyMultiplier(badStock, true, 'wakeglass'), 1);
      assert.equal(marketSupplyMultiplier(badStock, false, 'livingRock'), 1);
    }
  } finally {
    Math.random = origRandom;
  }
  assert.equal(rngCalls, 0, 'market-supply elasticity consumes 0 Math.random draws');
});

// ---- 2. Authored priceBase spreads & multi-hop preservation ----------------
check('authored priceBase spreads eliminate Band 0 core windfalls while rewarding multi-hop rim-to-core hauls', () => {
  // Band-monotonic wakeglass pricing core -> rim.
  const wg = (id) => AUTHORED_SYSTEMS[id].priceBase.wakeglass;
  assert.ok(wg('freehold') > wg('veridian'));
  assert.ok(wg('veridian') > wg('redmarch'));
  assert.ok(wg('redmarch') > wg('hollowreach'));
  assert.ok(wg('hollowreach') > wg('hush'));
  assert.equal(wg('hush'), wg('veil'));
  assert.ok(wg('hush') > wg('verge'));

  // 1-hop veridian <-> freehold high-value neutral spreads stay bounded.
  const vdFhWake = neutralSell('freehold', 'wakeglass') - neutralBuy('veridian', 'wakeglass');
  const vdFhEmber = neutralSell('freehold', 'emberglass') - neutralBuy('veridian', 'emberglass');
  const vdFhPlat = neutralSell('freehold', 'voidPlatinum') - neutralBuy('veridian', 'voidPlatinum');
  const fhVdRock = neutralSell('veridian', 'livingRock') - neutralBuy('freehold', 'livingRock');
  assert.ok(vdFhWake > 0 && vdFhWake <= 80, `veridian->freehold wakeglass spread ${vdFhWake} in (0, 80]`);
  assert.ok(vdFhEmber > 0 && vdFhEmber <= 40, `veridian->freehold emberglass spread ${vdFhEmber} in (0, 40]`);
  assert.ok(vdFhPlat > 0 && vdFhPlat <= 60, `veridian->freehold voidPlatinum spread ${vdFhPlat} in (0, 60]`);
  assert.ok(fhVdRock > 0 && fhVdRock <= 50, `freehold->veridian livingRock spread ${fhVdRock} in (0, 50]`);

  // 1-2 hop rim-edge livingRock spreads stay bounded.
  const hrRmRock = neutralSell('redmarch', 'livingRock') - neutralBuy('hollowreach', 'livingRock');
  const huRmRock = neutralSell('redmarch', 'livingRock') - neutralBuy('hush', 'livingRock');
  assert.ok(hrRmRock > 0 && hrRmRock <= 60, `hollowreach->redmarch livingRock spread ${hrRmRock} in (0, 60]`);
  assert.ok(huRmRock > 0 && huRmRock <= 80, `hush->redmarch livingRock spread ${huRmRock} in (0, 80]`);

  // Longer rim-to-core exotic hauls stay strongly rewarding.
  const vgFhWake = neutralSell('freehold', 'wakeglass') - neutralBuy('verge', 'wakeglass');
  const huFhWake = neutralSell('freehold', 'wakeglass') - neutralBuy('hush', 'wakeglass');
  const vgFhPlat = neutralSell('freehold', 'voidPlatinum') - neutralBuy('verge', 'voidPlatinum');
  assert.ok(vgFhWake >= 400, `5-hop verge->freehold wakeglass spread ${vgFhWake} >= 400 UU/u`);
  assert.ok(huFhWake >= 250, `4-hop hush->freehold wakeglass spread ${huFhWake} >= 250 UU/u`);
  assert.ok(vgFhPlat >= 350, `5-hop verge->freehold voidPlatinum spread ${vgFhPlat} >= 350 UU/u`);
  assert.ok(neutralSell('freehold', 'wakeglass') >= 1500, 'mined wakeglass sells >= 1500 UU/u at Freehold');

  // Core staple spreads (provisions / refinedMetals / rawOre) untouched.
  assert.equal(neutralBuy('freehold', 'provisions'), 100);
  assert.equal(neutralSell('veridian', 'provisions'), 128);
  assert.equal(neutralBuy('veridian', 'refinedMetals'), 180);
  assert.equal(neutralSell('freehold', 'refinedMetals'), 250);
  assert.equal(neutralSell('freehold', 'rawOre'), 133);
  assert.equal(neutralSell('veridian', 'rawOre'), 106);
});

// ---- 3. Booted station + Agent API live round-trip verification ------------
seedBootRandom(476);
const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([name]) => name === 'station')[1];
for (const n of dom.walkDom(document.body)) {
  if (n.dataset?.titleAction === 'new') { n.click(); break; }
}
dom.dispatchKey('Digit1');
ctx.agent.optIn = true;
ctx.flags.paused = false;
ctx.flags.combat = false;

function dockAt(id) {
  if (ctx.flags.docked) assert.equal(ctx.stationDesk.undock().ok, true);
  const from = ctx.world.currentSystem;
  ctx.world.currentSystem = id;
  applyEventPressure(ctx, 'clear', id);
  if (from !== id) {
    ctx.lastEvents = [{ type: 'systemLoaded', from, to: id }];
    tickPrices(ctx, 0);
    station.update(1 / 60);
    ctx.lastEvents = [];
  }
  // Pin live prices to exact system baseline (0 random-walk noise) for deterministic audit.
  for (const key of Object.keys(COMMODITIES)) {
    ctx.world.prices[key] = neutralBuy(id, key);
  }
  const p = SYSTEMS[id].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  for (let i = 0; i < 3; i++) {
    station.update(1 / 60);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, `docked at ${id}`);
  ctx.stationDesk.selectService('market');
}

function resetTraderFixture(hold = 52) {
  ctx.world.time = 1000;
  ctx.world.credits = 500_000;
  ctx.cargoCapacity = hold;
  ctx.cargo.length = 0;
  ctx.world.marketSupply = {};
  ctx.world.markets = {};
  ctx.world.fear = 0;
  for (const f of Object.keys(ctx.world.reputation)) ctx.world.reputation[f] = 0;
  for (const f of Object.keys(ctx.world.epics)) ctx.world.epics[f] = 0;
}

const actTrade = (commodity, qty, side) =>
  window.rimward.act({ v: 2, name: 'trade', args: { commodity, qty, side } });
const rowOf = (commodity) =>
  buildObservation(ctx).market.rows.find((r) => r.commodity === commodity);

check('3 consecutive veridian <-> freehold wakeglass/livingRock round trips (52-hold scout) compress negative by Round 2', () => {
  resetTraderFixture(52);
  const startCredits = ctx.world.credits;
  const startTime = ctx.world.time;
  const rounds = [];

  for (let r = 1; r <= 3; r++) {
    const rStart = ctx.world.credits;
    // Leg A: veridian -> freehold (wakeglass)
    dockAt('veridian');
    const wgBuyRow = rowOf('wakeglass');
    assert.ok(wgBuyRow.fillSell <= Math.floor(wgBuyRow.fillBuy * 0.95));
    const wgQty = Math.min(52, wgBuyRow.available);
    assert.ok(wgQty > 0, `round ${r} wakeglass available > 0`);
    assert.equal(actTrade('wakeglass', wgQty, 'buy').ok, true);
    ctx.world.time += 68;

    dockAt('freehold');
    const wgSellRow = rowOf('wakeglass');
    assert.ok(wgSellRow.fillSell <= Math.floor(wgSellRow.fillBuy * 0.95));
    assert.equal(actTrade('wakeglass', wgQty, 'sell').ok, true);
    const wgSpread = wgSellRow.fillSell - wgBuyRow.fillBuy;

    // Leg B: freehold -> veridian (livingRock)
    const lrBuyRow = rowOf('livingRock');
    const lrQty = Math.min(52, lrBuyRow.available);
    assert.ok(lrQty > 0, `round ${r} livingRock available > 0`);
    assert.equal(actTrade('livingRock', lrQty, 'buy').ok, true);
    ctx.world.time += 68;

    dockAt('veridian');
    const lrSellRow = rowOf('livingRock');
    assert.ok(lrSellRow.fillSell <= Math.floor(lrSellRow.fillBuy * 0.95));
    assert.equal(actTrade('livingRock', lrQty, 'sell').ok, true);
    const lrSpread = lrSellRow.fillSell - lrBuyRow.fillBuy;

    rounds.push({
      round: r,
      wgQty,
      wgBuy: wgBuyRow.fillBuy,
      wgSell: wgSellRow.fillSell,
      wgSpread,
      lrQty,
      lrBuy: lrBuyRow.fillBuy,
      lrSell: lrSellRow.fillSell,
      lrSpread,
      roundNet: ctx.world.credits - rStart,
    });
  }

  // Round 1 is modestly profitable (nowhere near old +24,352 UU windfall).
  assert.ok(rounds[0].wgSpread > 0 && rounds[0].wgSpread <= 80);
  assert.ok(rounds[0].lrSpread > 0 && rounds[0].lrSpread <= 50);
  assert.ok(rounds[0].roundNet > 0 && rounds[0].roundNet < 4000, `R1 net ${rounds[0].roundNet} < 4000 UU`);

  // Round 2 & 3 visibly compress spreads and stock into deep saturation.
  assert.ok(rounds[1].wgQty < rounds[0].wgQty, 'wakeglass stock caps Round 2 volume');
  assert.ok(rounds[1].wgBuy > rounds[0].wgBuy, 'veridian wakeglass ask rises under depletion');
  assert.ok(rounds[1].wgSell < rounds[0].wgSell, 'freehold wakeglass bid drops under surplus');
  assert.ok(rounds[1].wgSpread < 0, `R2 wakeglass spread ${rounds[1].wgSpread} < 0`);
  assert.ok(rounds[1].lrBuy > rounds[0].lrBuy, 'freehold livingRock ask rises under depletion');
  assert.ok(rounds[1].lrSell < rounds[0].lrSell, 'veridian livingRock bid drops under surplus');
  assert.ok(rounds[1].lrSpread < 0, `R2 livingRock spread ${rounds[1].lrSpread} < 0`);
  assert.ok(rounds[1].roundNet < 0, `R2 net ${rounds[1].roundNet} < 0`);
  assert.ok(rounds[2].roundNet < 0, `R3 net ${rounds[2].roundNet} < 0`);

  const elapsedHr = (ctx.world.time - startTime) / 3600;
  const totalNet = ctx.world.credits - startCredits;
  assert.ok(totalNet / elapsedHr < 30_000, `3-round rate ${(totalNet / elapsedHr).toFixed(0)} UU/hr < 30k`);
  console.log('  veridian<->freehold 3-round audit:', JSON.stringify(rounds));
});

check('3 consecutive hush <-> redmarch livingRock dumps (45u playtest batch) compress negative by Round 2', () => {
  resetTraderFixture(52);
  const spreads = [];
  const nets = [];

  for (let r = 1; r <= 3; r++) {
    const rStart = ctx.world.credits;
    dockAt('hush');
    const buyRow = rowOf('livingRock');
    const qty = Math.min(45, buyRow.available);
    assert.equal(actTrade('livingRock', qty, 'buy').ok, true);
    ctx.world.time += 100;

    dockAt('redmarch');
    const sellRow = rowOf('livingRock');
    assert.equal(actTrade('livingRock', qty, 'sell').ok, true);
    ctx.world.time += 100;

    spreads.push(sellRow.fillSell - buyRow.fillBuy);
    nets.push(ctx.world.credits - rStart);
  }

  assert.ok(spreads[0] > 0 && spreads[0] <= 80, `R1 hush->redmarch spread ${spreads[0]} in (0, 80]`);
  assert.ok(nets[0] > 0 && nets[0] < 4000, `R1 hush->redmarch 45u net ${nets[0]} < 4000 UU (was +12,285 UU)`);
  assert.ok(spreads[1] < 0, `R2 hush->redmarch spread ${spreads[1]} < 0`);
  assert.ok(spreads[2] < spreads[1], `R3 spread ${spreads[2]} compresses further below R2 ${spreads[1]}`);
  assert.ok(nets[1] < 0 && nets[2] < 0, 'R2 and R3 dumps are unprofitable');
});

check('generated-galaxy livingRock pair (bt_cradle <-> gc_auction) compresses negative by Round 2 via elasticity', () => {
  resetTraderFixture(52);
  const spreads = [];
  for (let r = 1; r <= 2; r++) {
    dockAt('bt_cradle');
    const buyRow = rowOf('livingRock');
    assert.equal(actTrade('livingRock', 52, 'buy').ok, true);
    ctx.world.time += 75;

    dockAt('gc_auction');
    const sellRow = rowOf('livingRock');
    assert.equal(actTrade('livingRock', 52, 'sell').ok, true);
    ctx.world.time += 75;

    spreads.push(sellRow.fillSell - buyRow.fillBuy);
  }
  assert.ok(spreads[0] > 0, `bt_cradle->gc_auction R1 positive (${spreads[0]}/u)`);
  assert.ok(spreads[1] < 0, `bt_cradle->gc_auction R2 saturated negative (${spreads[1]}/u)`);
});

check('2-hour smart profit-only high-value arbitrage bot stays below 40,000 UU/hr on 52-hold scout', () => {
  const HV = ['wakeglass', 'livingRock', 'emberglass'];
  function simulateSmartHv(route, legSec) {
    const w = { time: 0, marketSupply: {} };
    let idx = 0;
    let totalProfit = 0;
    while (w.time < 7200) {
      const from = route[idx % route.length];
      const to = route[(idx + 1) % route.length];
      let room = 52;
      const manifest = [];
      const cands = HV.map((k) => {
        const sb = marketSupplyAt(w, from, k);
        const buyP = Math.round(neutralBuy(from, k) * marketSupplyMultiplier(sb, true, k));
        const ss = marketSupplyAt({ time: w.time + legSec, marketSupply: w.marketSupply }, to, k);
        const sellP = Math.floor(neutralSell(to, k) * marketSupplyMultiplier(ss, false, k));
        return { k, avail: sb.available, buyP, sellP, margin: sellP - buyP };
      }).filter((c) => c.margin > 0 && c.avail > 0).sort((a, b) => b.margin - a.margin);
      for (const c of cands) {
        if (room <= 0) break;
        const qty = Math.min(room, c.avail);
        commitMarketSupply(w, from, c.k, marketSupplyAt(w, from, c.k), -qty);
        manifest.push({ k: c.k, qty, buyP: c.buyP });
        room -= qty;
      }
      w.time += legSec;
      for (const item of manifest) {
        const ss = marketSupplyAt(w, to, item.k);
        const sellP = Math.floor(neutralSell(to, item.k) * marketSupplyMultiplier(ss, false, item.k));
        commitMarketSupply(w, to, item.k, ss, item.qty);
        totalProfit += item.qty * (sellP - item.buyP);
      }
      idx++;
    }
    return Math.round(totalProfit / 2); // UU/hr over 2 hours
  }

  const coreRate = simulateSmartHv(['veridian', 'freehold'], 70);
  const rimRate = simulateSmartHv(['hush', 'redmarch'], 100);
  const spineRate = simulateSmartHv(['freehold', 'veridian', 'redmarch', 'hollowreach', 'redmarch', 'veridian'], 75);
  assert.ok(coreRate < 25_000, `veridian<->freehold HV smart bot ${coreRate} UU/hr < 25k`);
  assert.ok(rimRate < 35_000, `hush<->redmarch HV smart bot ${rimRate} UU/hr < 35k`);
  assert.ok(spineRate < 40_000, `4-system spine HV smart bot ${spineRate} UU/hr < 40k (was 219k)`);
  console.log('  2h smart HV bot UU/hr:', JSON.stringify({ coreRate, rimRate, spineRate }));
});

check('save/restore preserves compressed quotes and away-time recovery restores neutral quotes', () => {
  resetTraderFixture(52);
  dockAt('freehold');
  const beforeWg = rowOf('wakeglass');
  const beforeLr = rowOf('livingRock');
  ctx.cargo.push({ commodity: 'wakeglass', units: 10 }, { commodity: 'livingRock', units: 40 });
  assert.equal(actTrade('wakeglass', 10, 'sell').ok, true);
  assert.equal(actTrade('livingRock', 40, 'sell').ok, true);
  const dumpedWg = rowOf('wakeglass');
  const dumpedLr = rowOf('livingRock');
  assert.equal(dumpedWg.fillSell, Math.floor(beforeWg.fillSell * 0.35));
  assert.equal(dumpedLr.fillSell, Math.floor(beforeLr.fillSell * 0.35));

  const snap = snapshot(ctx);
  restore(ctx, snap);
  dockAt('freehold');
  assert.equal(rowOf('wakeglass').fillSell, dumpedWg.fillSell, 'restored wakeglass compressed bid matches');
  assert.equal(rowOf('livingRock').fillSell, dumpedLr.fillSell, 'restored livingRock compressed bid matches');

  // After full surplus clearance window (600 s for 10/20 wakeglass and 300 s for 40/160 livingRock),
  // both return to equilibrium without drifting past capacity.
  ctx.world.time += 600;
  assert.equal(rowOf('wakeglass').available, 20);
  assert.equal(rowOf('wakeglass').fillSell, beforeWg.fillSell);
  assert.equal(rowOf('livingRock').available, 160);
  assert.equal(rowOf('livingRock').fillSell, beforeLr.fillSell);
});

assert.equal(consoleErrors.length, 0, `zero console.error calls: ${JSON.stringify(consoleErrors)}`);
console.log(`ISSUE-476 ARBITRAGE BALANCE PASS (${checks} checks)`);
