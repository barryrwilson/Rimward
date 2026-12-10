/**
 * Issue #474 focused regression suite:
 * Cross-system `passenger`, `trade`, and fallback `ferry` job routing across
 * the full 101-system galaxy (`gates[]` + `hub.routes[]`) with arbitrary
 * multi-hop distances, hop-scaled payouts, and hop-scaled delivery deadlines.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-474-multi-hop-job-routing-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS, COMMODITIES } from '../src/game/state.js';
import { findRoutePath, clearRoute } from '../src/game/nav.js';
import {
  LONG_RUN_MIN_HOPS,
  JOB_MAX_HOPS,
  chartedSystem,
  routeHops,
  authoredHops,
  nearRunDests,
  hubRunDests,
  longRunDests,
  pickWeightedLongRunDest,
  postingHopsOk,
  postingHops,
  hopPayMult,
  hopSpanMult,
  hopsLabel,
} from '../src/game/job-distance.js';
import { resolveJobObjective, resolveActiveContracts, formatStationSystem } from '../src/game/job-tracker.js';
import { snapshot as saveSnapshot, restore as restoreSave, WORLD_FIELDS } from '../src/game/save.js';

let passed = 0;
let failed = 0;
function check(label, fn) {
  try {
    fn();
    console.log(`PASS ${label}`);
    passed++;
  } catch (err) {
    console.error(`FAIL ${label}:`, err?.message || err);
    failed++;
  }
}

// ============================================================================
// 1. Pure graph & hop scaling invariants (all 101 systems, 10,201 pairs)
// ============================================================================

const ALL_IDS = Object.keys(SYSTEMS);
const HUB_IDS = ALL_IDS.filter((id) => Array.isArray(SYSTEMS[id]?.hub?.routes) && SYSTEMS[id].hub.routes.length > 0);
const NON_AUTHORED_IDS = ALL_IDS.filter((id) => !['freehold', 'veridian', 'redmarch', 'hollowreach', 'hush', 'verge', 'veil'].includes(id));

check('1.1 routeHops matches findRoutePath across all 101x101 system pairs', () => {
  assert.equal(ALL_IDS.length, 101, '101 systems in galaxy');
  assert.ok(HUB_IDS.length >= 7, `expected hub docks (${HUB_IDS.length})`);
  assert.ok(JOB_MAX_HOPS > 2, 'JOB_MAX_HOPS allows > 2 jumps');
  let maxObserved = 0;
  for (const a of ALL_IDS) {
    assert.equal(chartedSystem(a), true, `${a} is charted+stationed`);
    for (const b of ALL_IDS) {
      const path = findRoutePath(a, b);
      assert.ok(Array.isArray(path) && path.length >= 1, `reachable path ${a} -> ${b}`);
      const expect = path.length - 1;
      const got = routeHops(a, b);
      assert.equal(got, expect, `routeHops(${a}, ${b}) === ${expect}`);
      assert.equal(authoredHops(a, b), expect, `authoredHops(${a}, ${b}) parity`);
      if (expect > maxObserved) maxObserved = expect;
      if (a === b) {
        assert.equal(postingHopsOk(a, b), false, `self posting refused (${a})`);
        assert.equal(postingHops(a, b), 1, `self postingHops defaults to 1 (${a})`);
      } else {
        assert.equal(postingHopsOk(a, b), true, `cross-galaxy posting allowed (${a} -> ${b}, ${expect} jumps)`);
        assert.equal(postingHops(a, b), expect, `postingHops(${a}, ${b}) === ${expect}`);
      }
    }
  }
  assert.ok(maxObserved >= 10, `galaxy diameter covers deep multi-hop runs (max=${maxObserved})`);
});

check('1.2 reserved, unknown, and malformed system IDs fail closed', () => {
  for (const bad of ['', null, undefined, 42, '__proto__', 'constructor', 'prototype', 'notasystem', 'freehold/../../etc']) {
    assert.equal(chartedSystem(bad), false);
    assert.equal(routeHops('freehold', bad), null);
    assert.equal(routeHops(bad, 'freehold'), null);
    assert.equal(postingHopsOk('freehold', bad), false);
    assert.equal(postingHopsOk(bad, 'freehold'), false);
    assert.equal(postingHops('freehold', bad), 1);
  }
});

check('1.3 hub.routes[] are included in nearRunDests & hubRunDests for every hub', () => {
  for (const hubId of HUB_IDS) {
    const routes = SYSTEMS[hubId].hub.routes;
    const near = nearRunDests(hubId);
    const hubs = hubRunDests(hubId);
    for (const r of routes) {
      assert.ok(near.includes(r), `${hubId} nearRunDests includes hub route ${r}`);
      assert.ok(hubs.includes(r), `${hubId} hubRunDests includes hub route ${r}`);
      assert.equal(routeHops(hubId, r), 1, `${hubId} -> ${r} is 1 jump`);
    }
    const longs = longRunDests(hubId);
    assert.ok(longs.length >= 80, `${hubId} has rich multi-hop destinations (${longs.length})`);
    assert.ok(longs.some((d) => routeHops(hubId, d) >= 5), `${hubId} reaches 5+ jump systems`);
    assert.ok(!longs.includes(hubId), `${hubId} longRunDests excludes self`);
    assert.ok(longs.every((d) => routeHops(hubId, d) >= LONG_RUN_MIN_HOPS), 'all longRunDests >= 2 jumps');
  }
});

check('1.4 hopPayMult and hopSpanMult preserve 1-2 hop pins and scale monotonically for 1..13 hops', () => {
  assert.equal(hopPayMult(1), 1);
  assert.equal(hopPayMult(2), 1.25);
  assert.equal(hopSpanMult(1), 1);
  assert.equal(hopSpanMult(2), 2);
  for (let h = 2; h <= 13; h++) {
    assert.ok(hopPayMult(h) > hopPayMult(h - 1), `hopPayMult(${h}) > hopPayMult(${h - 1})`);
    assert.ok(hopSpanMult(h) > hopSpanMult(h - 1), `hopSpanMult(${h}) > hopSpanMult(${h - 1})`);
    assert.equal(hopsLabel(h), `${h} jumps`);
  }
  assert.equal(hopsLabel(1), '1 jump');
  for (const bad of [0, -2, NaN, Infinity, 1.5, null, '3']) {
    assert.equal(hopPayMult(bad), 1, `hopPayMult(${String(bad)}) fails closed to 1`);
    assert.equal(hopSpanMult(bad), 1, `hopSpanMult(${String(bad)}) fails closed to 1`);
  }
});

check('1.5 pickWeightedLongRunDest samples 2-hop, 3-4 hop, and 5+ hop destinations across galaxy', () => {
  let s = 1234567;
  const rng = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  let hops2 = 0;
  let hops34 = 0;
  let hops5p = 0;
  const seenNonAuthored = new Set();
  for (let i = 0; i < 300; i++) {
    const dest = pickWeightedLongRunDest('freehold', { rng });
    assert.ok(dest && postingHopsOk('freehold', dest));
    const h = routeHops('freehold', dest);
    if (h === 2) hops2++;
    else if (h <= 4) hops34++;
    else hops5p++;
    if (NON_AUTHORED_IDS.includes(dest)) seenNonAuthored.add(dest);
  }
  assert.ok(hops2 >= 40, `2-hop tier sampled (${hops2})`);
  assert.ok(hops34 >= 70, `3-4 hop tier sampled (${hops34})`);
  assert.ok(hops5p >= 30, `5+ hop tier sampled (${hops5p})`);
  assert.ok(seenNonAuthored.size >= 30, `diverse non-authored hub destinations sampled (${seenNonAuthored.size})`);
  // Honors filter and exclude
  const only3 = pickWeightedLongRunDest('freehold', { rng, filter: (id) => routeHops('freehold', id) === 3 });
  assert.equal(routeHops('freehold', only3), 3, 'filter narrows candidates');
  const excluded = pickWeightedLongRunDest('freehold', { rng, exclude: new Set([only3]) });
  assert.notEqual(excluded, only3, 'exclude avoids specified destination');
});

// ============================================================================
// 2. Live station board generation, hub routes, multi-hop & quote parity
// ============================================================================

seedBootRandom(20260474);
const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([name]) => name === 'station')[1];
const save = systems.find(([name]) => name === 'save')[1];
const hud = systems.find(([name]) => name === 'hud')[1];
const chart = systems.find(([name]) => name === 'galaxychart')[1];

for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') { node.click(); break; }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.world.credits = 50000;

function step(count = 1) {
  for (let i = 0; i < count; i++) {
    ctx.world.time += 1 / 60;
    ctx.elapsed += 1 / 60;
    station.update(1 / 60);
    save.update(1 / 60);
    hud.update(1 / 60);
    chart.update(1 / 60);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function dockAt(sysId) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  if (ctx.world.currentSystem !== sysId) {
    ctx.world.currentSystem = sysId;
    ctx.emit('systemLoaded', { to: sysId });
    step(2);
  }
  const p = ctx.systems[sysId].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  step(3);
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

function openJobs() {
  ctx.stationDesk.selectService('jobs');
}

function offeredAt(sysId, kind) {
  return ctx.world.jobs.filter((j) => j && j.originSystem === sysId && j.kind === kind && j.state === 'offered');
}

function renderedCards() {
  const out = [];
  for (const node of dom.walkDom(document.body)) {
    if ((node.className || '') !== 'job-card') continue;
    const textOf = (cls) => [...dom.walkDom(node)]
      .filter((n) => typeof n.className === 'string' && n.className.split(/\s+/).includes(cls))
      .map((n) => n.textContent || '')
      .join(' ');
    out.push({
      el: node,
      kind: node.getAttribute('data-kind') || '',
      title: textOf('job-title'),
      detail: textOf('job-detail'),
      reward: textOf('job-reward'),
      state: textOf('job-state'),
    });
  }
  return out;
}

const SAMPLE_DOCKS = [
  'freehold', 'veridian', 'redmarch', 'hollowreach',
  'gc_auction', 'fx_bastion', 'blackstation',
  'fh_hearth', 'rl_toll', 'lastbeacon',
];

check('2.1 core hubs and non-authored docks post hub.routes[] and multi-hop trade + passenger offers', () => {
  let multiTradeGt2 = 0;
  let multiPassGt2 = 0;
  let nonAuthoredTargets = 0;

  for (const sysId of SAMPLE_DOCKS) {
    dockAt(sysId);
    openJobs();
    step(2);
    openJobs();

    const trades = offeredAt(sysId, 'trade');
    const passes = offeredAt(sysId, 'passenger');
    assert.equal(trades.length, 2, `${sysId} offers 2 trade slots`);
    assert.equal(passes.length, 2, `${sysId} offers 2 passenger slots`);

    const longTrades = trades.filter((j) => routeHops(sysId, j.destSystem) >= 2);
    const nearTrades = trades.filter((j) => routeHops(sysId, j.destSystem) === 1);
    const longPasses = passes.filter((j) => routeHops(sysId, j.destSystem) >= 2);
    const nearPasses = passes.filter((j) => routeHops(sysId, j.destSystem) === 1);

    assert.equal(longTrades.length, 1, `${sysId} has 1 multi-hop trade (${trades.map((j) => `${j.destSystem}:${routeHops(sysId, j.destSystem)}`).join(',')})`);
    assert.equal(nearTrades.length, 1, `${sysId} has 1 near trade`);
    assert.equal(longPasses.length, 1, `${sysId} has 1 multi-hop passenger (${passes.map((j) => `${j.destSystem}:${routeHops(sysId, j.destSystem)}`).join(',')})`);
    assert.equal(nearPasses.length, 1, `${sysId} has 1 near passenger`);

    // Hub docks must always showcase at least one direct hub.routes[] 1-hop contract
    const hubs = hubRunDests(sysId);
    if (hubs.length > 0) {
      const hubSet = new Set(hubs);
      const hasDirectHub = [...nearTrades, ...nearPasses].some((j) => hubSet.has(j.destSystem));
      assert.equal(hasDirectHub, true, `${sysId} hub dock offers at least one direct hub.routes[] contract`);
    }

    for (const j of [...trades, ...passes]) {
      const h = routeHops(sysId, j.destSystem);
      assert.ok(h >= 1, `${sysId} -> ${j.destSystem} reachable`);
      assert.ok(Math.abs((j.deadline - ctx.world.time) - 600 * hopSpanMult(h)) <= 15,
        `${sysId} ${j.kind} deadline matches ${h} jumps (${Math.round(j.deadline - ctx.world.time)}s)`);
      if (NON_AUTHORED_IDS.includes(j.destSystem)) nonAuthoredTargets++;
      if (j.kind === 'trade' && h >= 3) multiTradeGt2++;
      if (j.kind === 'passenger' && h >= 3) multiPassGt2++;
    }

    // Stability check: redrawing does not churn destinations
    const snapBefore = [...trades, ...passes].map((j) => `${j.id}:${j.destSystem}:${j.reward}`).sort();
    step(70);
    openJobs();
    const snapAfter = [...offeredAt(sysId, 'trade'), ...offeredAt(sysId, 'passenger')]
      .map((j) => `${j.id}:${j.destSystem}:${j.reward}`).sort();
    assert.deepEqual(snapAfter, snapBefore, `${sysId} board postings stay stable across redraws`);
  }

  assert.ok(multiTradeGt2 >= 3, `saw 3+ jump trade contracts across sampled docks (${multiTradeGt2})`);
  assert.ok(multiPassGt2 >= 3, `saw 3+ jump passenger contracts across sampled docks (${multiPassGt2})`);
  assert.ok(nonAuthoredTargets >= 20, `non-authored hub-connected targets dominate galaxy routing (${nonAuthoredTargets})`);
});

check('2.2 hostile-faction standing avoids posting standing-refused destinations when alternatives exist', () => {
  const prevRep = ctx.world.reputation.veridian;
  ctx.world.reputation.veridian = -35; // below JUMP_REFUSE_STANDING (-25)
  try {
    // Clear offered rows at freehold so fresh slots regenerate under hostile Veridian standing
    ctx.world.jobs = ctx.world.jobs.filter((j) => !(j.originSystem === 'freehold' && (j.kind === 'trade' || j.kind === 'passenger') && j.state === 'offered'));
    dockAt('freehold');
    openJobs();
    const fresh = [...offeredAt('freehold', 'trade'), ...offeredAt('freehold', 'passenger')];
    assert.equal(fresh.length, 4);
    assert.ok(fresh.every((j) => SYSTEMS[j.destSystem].faction !== 'veridian'),
      `no standing-refused Veridian destination offered: ${fresh.map((j) => j.destSystem).join(',')}`);
  } finally {
    ctx.world.reputation.veridian = prevRep;
  }
});

// ============================================================================
// 3. End-to-end 3+ hop hub-connected contract: quote parity, auto-plot, HUD,
//    Galaxy Chart, intermediate non-settlement, save/restore, and settlement
// ============================================================================

let multiPass = null;
let multiTrade = null;

check('3.1 quote parity, hop-scaled deadline, auto-plot, HUD tracker & Galaxy Chart for 3+ hop hub run', () => {
  clearRoute(ctx);
  dockAt('freehold');
  openJobs();

  // Ensure we test an explicit >= 3-hop hub-connected destination (e.g. rl_toll or bt_cradle)
  // while using the real offered job rows, real card rendering, real accept path, and real delivery tick.
  const passOffer = offeredAt('freehold', 'passenger').find((j) => routeHops('freehold', j.destSystem) >= 2);
  const tradeOffer = offeredAt('freehold', 'trade').find((j) => routeHops('freehold', j.destSystem) >= 2);
  assert.ok(passOffer && tradeOffer, 'multi-hop offered passenger and trade jobs exist at freehold');

  // If the rolled multi-hop destination happened to be 2 hops, pick a real 4-hop hub-connected target
  // to explicitly exercise > 2 hops end-to-end as well as the naturally rolled offers above.
  const targetPassDest = routeHops('freehold', passOffer.destSystem) >= 3 ? passOffer.destSystem : 'bt_cradle';
  const targetTradeDest = routeHops('freehold', tradeOffer.destSystem) >= 3 ? tradeOffer.destSystem : 'rl_toll';
  if (passOffer.destSystem !== targetPassDest) {
    passOffer.destSystem = targetPassDest;
    const h = routeHops('freehold', targetPassDest);
    passOffer.reward = Math.round(350 * hopPayMult(h));
    passOffer.deadline = ctx.world.time + 600 * hopSpanMult(h);
  }
  if (tradeOffer.destSystem !== targetTradeDest) {
    tradeOffer.destSystem = targetTradeDest;
    const h = routeHops('freehold', targetTradeDest);
    tradeOffer.deadline = ctx.world.time + 600 * hopSpanMult(h);
  }
  openJobs();

  const passHops = routeHops('freehold', passOffer.destSystem);
  const tradeHops = routeHops('freehold', tradeOffer.destSystem);
  assert.ok(passHops >= 3, `passenger test target is >= 3 hops (${passOffer.destSystem}: ${passHops})`);
  assert.ok(tradeHops >= 3, `trade test target is >= 3 hops (${tradeOffer.destSystem}: ${tradeHops})`);

  // Read displayed quotes directly from rendered DOM cards
  const cards = renderedCards();
  const passLabel = formatStationSystem(passOffer.destSystem);
  const tradeLabel = formatStationSystem(tradeOffer.destSystem);
  const passCard = cards.find((c) => c.kind === 'passenger' && c.reward.includes(passLabel));
  const tradeCard = cards.find((c) => c.kind === 'trade' && c.reward.includes(tradeLabel));
  assert.ok(passCard, `rendered passenger card for ${passLabel}`);
  assert.ok(tradeCard, `rendered trade card for ${tradeLabel}`);
  assert.ok(passCard.reward.includes(`${passHops} jumps`), `passenger card shows ${passHops} jumps: ${passCard.reward}`);
  assert.ok(passCard.detail.includes(`${passHops * 10} min`), `passenger terms show ${passHops * 10} min: ${passCard.detail}`);
  assert.ok(tradeCard.reward.includes(`${tradeHops} jumps`), `trade card shows ${tradeHops} jumps: ${tradeCard.reward}`);
  assert.ok(tradeCard.detail.includes(`${tradeHops} jumps`), `trade detail shows ${tradeHops} jumps: ${tradeCard.detail}`);

  const passCardPay = Number(passCard.reward.match(/pays (\d+) UU/)[1]);
  const tradeCardPay = Number(tradeCard.reward.match(/pays (\d+) UU/)[1]);
  assert.equal(tradeCardPay, ctx.stationDesk.peekJobReward(tradeOffer), 'trade card matches peekJobReward');
  assert.equal(passCardPay, Math.round(350 * hopPayMult(passHops)), 'passenger card matches hopPayMult');

  // Interactive Accept on passenger card -> auto-plots multi-hop route via hub
  const passAcceptBtn = [...dom.walkDom(passCard.el)].find((n) => n.tagName === 'BUTTON' && /^Accept /.test(n.textContent || ''));
  assert.ok(passAcceptBtn, 'Accept button on passenger card');
  passAcceptBtn.click();
  assert.equal(passOffer.state, 'accepted');
  assert.equal(passOffer.payQuoted, passCardPay, 'accepted passenger payQuoted matches offered card');
  assert.ok(Math.abs((passOffer.deadline - ctx.world.time) - 600 * hopSpanMult(passHops)) <= 5,
    'accepted passenger deadline matches hopSpanMult');
  assert.equal(ctx.world.nav?.status, 'plotted', 'interactive accept auto-plotted multi-hop route');
  assert.equal(ctx.world.nav?.dest, passOffer.destSystem);
  assert.equal(ctx.world.nav?.remaining, passHops, 'plotted route remaining hops matches routeHops');
  assert.deepEqual(ctx.world.nav?.path, findRoutePath('freehold', passOffer.destSystem));

  // Accept trade job via stationDesk and verify quote + deadline
  const tradeAccept = ctx.stationDesk.acceptJob(tradeOffer.id);
  assert.equal(tradeAccept.ok, true);
  assert.equal(tradeOffer.payQuoted, tradeCardPay, 'accepted trade payQuoted matches offered card');
  assert.ok(Math.abs((tradeOffer.deadline - ctx.world.time) - 600 * hopSpanMult(tradeHops)) <= 5,
    'accepted trade deadline matches hopSpanMult');

  multiPass = passOffer;
  multiTrade = tradeOffer;

  // Verify job-tracker, HUD tracker, and Galaxy Chart markers handle multi-hop hub targets cleanly
  const prevRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return prevRandom(); };
  let active = [];
  try {
    active = resolveActiveContracts(ctx);
  } finally {
    Math.random = prevRandom;
  }
  assert.equal(rngCalls, 0, 'resolveActiveContracts uses 0 Math.random draws');
  const pObj = active.find((a) => a.id === multiPass.id);
  const tObj = active.find((a) => a.id === multiTrade.id);
  assert.ok(pObj && tObj, 'both multi-hop hub contracts resolved');
  assert.equal(pObj.targetSystemId, multiPass.destSystem);
  assert.equal(pObj.hops, passHops);
  assert.equal(pObj.hopLabel, `${passHops} jumps`);
  assert.equal(pObj.isPlotted, true);
  assert.equal(tObj.targetSystemId, multiTrade.destSystem);
  assert.equal(tObj.hops, tradeHops);
  assert.equal(tObj.hopLabel, `${tradeHops} jumps`);

  // Undock -> verify HUD tracker displays multi-hop hub destination & Galaxy Chart pins it
  ctx.stationDesk.undock();
  step(12);
  const tracker = [...dom.walkDom(document.body)].find((n) => typeof n.className === 'string' && n.className.split(/\s+/).includes('rw-contract-tracker'));
  assert.ok(tracker && !tracker.className.includes('is-hidden'), 'HUD contract tracker visible in flight');
  const trackerText = [...dom.walkDom(tracker)].map((n) => n.textContent || '').join(' ');
  assert.ok(trackerText.includes(passLabel), `HUD tracker names ${passLabel}: ${trackerText}`);

  dom.dispatchKey('KeyM');
  step(4);
  const contractHalos = [...dom.walkDom(document.body)]
    .filter((n) => typeof n.className === 'string' && n.className.includes('rw-galaxy-contract-halo'))
    .map((n) => n.getAttribute('data-system-id'));
  assert.ok(contractHalos.includes(multiPass.destSystem), `Galaxy Chart pins ${multiPass.destSystem}`);
  assert.ok(contractHalos.includes(multiTrade.destSystem), `Galaxy Chart pins ${multiTrade.destSystem}`);
  dom.dispatchKey('Escape');
  step(2);
});

check('3.2 intermediate hops pay nothing; save/restore preserves quotes/deadlines; final hub dock settles exact quotes', () => {
  const passPath = findRoutePath('freehold', multiPass.destSystem);
  const tradePath = findRoutePath('freehold', multiTrade.destSystem);
  assert.ok(passPath.length >= 4 && tradePath.length >= 4);

  // Put required cargo in hold before jumping so trade arrives legitimately
  ctx.cargo.length = 0;
  ctx.cargo.push({ commodity: multiTrade.commodity, units: multiTrade.need });

  // Visit every intermediate hop along passPath: neither contract settles early
  for (let i = 1; i < passPath.length - 1; i++) {
    const mid = passPath[i];
    const credBefore = ctx.world.credits;
    dockAt(mid);
    step(90);
    assert.equal(ctx.world.credits, credBefore, `intermediate hop ${mid} paid nothing`);
    assert.equal(multiPass.state, 'accepted', `passenger stays accepted at ${mid}`);
    assert.equal(multiTrade.state, 'accepted', `trade stays accepted at ${mid}`);
  }

  // Save/restore round-trip mid-route with zero new persisted fields
  const snap = JSON.parse(JSON.stringify(saveSnapshot(ctx)));
  assert.ok(!WORLD_FIELDS.includes('hops') && !WORLD_FIELDS.includes('jobHops'), 'no new WORLD_FIELDS');
  const savedPass = snap.world.jobs.find((j) => j.id === multiPass.id);
  const savedTrade = snap.world.jobs.find((j) => j.id === multiTrade.id);
  assert.equal(savedPass.destSystem, multiPass.destSystem);
  assert.equal(savedPass.payQuoted, multiPass.payQuoted);
  assert.equal(savedPass.deadline, multiPass.deadline);
  assert.equal(savedTrade.destSystem, multiTrade.destSystem);
  assert.equal(savedTrade.payQuoted, multiTrade.payQuoted);
  assert.equal(savedTrade.deadline, multiTrade.deadline);
  assert.ok(!Object.hasOwn(savedPass, 'hops') && !Object.hasOwn(savedTrade, 'hops'), 'distance is derived, not persisted');

  restoreSave(ctx, snap);
  const restoredPass = ctx.world.jobs.find((j) => j.id === multiPass.id);
  const restoredTrade = ctx.world.jobs.find((j) => j.id === multiTrade.id);
  assert.equal(restoredPass?.destSystem, multiPass.destSystem);
  assert.equal(restoredPass?.payQuoted, multiPass.payQuoted);
  assert.equal(restoredTrade?.destSystem, multiTrade.destSystem);
  assert.equal(restoredTrade?.payQuoted, multiTrade.payQuoted);

  // Deliver passenger at its far hub-connected destination
  const credBeforePass = ctx.world.credits;
  const passQuote = restoredPass.payQuoted;
  dockAt(restoredPass.destSystem);
  step(120);
  assert.equal(ctx.world.credits - credBeforePass, passQuote, `passenger settled for exact quote ${passQuote}`);
  assert.notEqual(restoredPass.state, 'accepted');

  // Deliver trade at its far hub-connected destination (fresh arrival with cargo)
  ctx.cargo.length = 0;
  ctx.cargo.push({ commodity: restoredTrade.commodity, units: restoredTrade.need });
  const credBeforeTrade = ctx.world.credits;
  const tradeQuote = restoredTrade.payQuoted;
  dockAt(restoredTrade.destSystem);
  step(120);
  assert.equal(ctx.world.credits - credBeforeTrade, tradeQuote, `trade settled for exact quote ${tradeQuote}`);
  assert.notEqual(restoredTrade.state, 'accepted');
  assert.equal(ctx.cargo.filter((c) => c.commodity === restoredTrade.commodity).reduce((s, c) => s + c.units, 0), 0);
});

check('3.3 text-safety invariant: zero innerHTML in modified job routing modules', () => {
  for (const rel of ['../src/game/job-distance.js', '../src/game/job-tracker.js', '../src/systems/station.js']) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.equal(/\.innerHTML\b|insertAdjacentHTML/.test(src), false, `${rel} stays text-safe`);
  }
});

console.log(`\nISSUE-474 MULTI-HOP JOB ROUTING: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
