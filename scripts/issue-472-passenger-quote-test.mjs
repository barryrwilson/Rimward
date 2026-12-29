/**
 * Issue #472 — Offered and accepted passenger contracts must quote the exact
 * epic/faction-service/cabin-adjusted fare (`jobPayFor`) via `peekJobReward`
 * so the Jobs board card, acceptance notice, `observe().jobs.offers[].reward`,
 * `observe().jobs.active[].reward`, HUD Active Contract Tracker, and delivery
 * settlement all report and credit the exact same amount.
 *
 * Also verifies legacy accepted passenger saves without `payQuoted` continue
 * to quote and settle cleanly via the derived fallback.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-472-passenger-quote-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems, makeTick } from './lib/boot-harness.mjs';
import { SYSTEMS, FACTION_SERVICES } from '../src/game/state.js';
import { AUTHORED_SYSTEMS } from '../src/game/authored-systems.js';
import { epicEffects } from '../src/game/epics.js';
import { snapshot } from '../src/game/save.js';
import { hopPayMult, routeHops } from '../src/game/job-distance.js';
import { resolveActiveContracts } from '../src/game/job-tracker.js';
import { passengerPayQuote } from '../src/systems/station.js';
import { resolveMountedFit } from '../src/game/ship-fit.js';

const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => { consoleErrors.push(args.map(String).join(' ')); origConsoleError(...args); };

seedBootRandom();
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];

const dt = 1 / 60;
let frame = 0;
let updateErrors = 0;
const tick = makeTick(ctx, systems, {
  get frame() { return frame; },
  set frame(v) { frame = v; },
}, dt, (e, frameNo, label) => {
  updateErrors++;
  console.log(`UPDATE ERR frame ${frameNo} (${label}): ${e.message}`);
});

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };
const nodes = () => [...dom.walkDom(document.body)];
const observe = () => window.rimward.observe();
const act = (name, args = {}) => window.rimward.act({ v: 2, name, args });
const openBoard = () => ctx.stationDesk.selectService('jobs');
const passengerLive = (sys) => ctx.world.jobs.filter((j) => j && j.kind === 'passenger'
  && j.originSystem === sys && (j.state === 'offered' || j.state === 'accepted'));
const apiOffers = () => observe().jobs.offers.filter((j) => j.kind === 'passenger');
const apiActive = () => observe().jobs.active.filter((j) => j.kind === 'passenger');

function expectedOriginPay(sysId, base) {
  const faction = ctx.systems?.[sysId]?.faction;
  const fx = epicEffects(ctx, faction);
  const mult = Number.isFinite(fx?.jobPayMult) ? fx.jobPayMult : 1;
  const svcRaw = AUTHORED_SYSTEMS[sysId] ? 1 : (FACTION_SERVICES[faction]?.jobPayMult ?? 1);
  const svcMult = Number.isFinite(svcRaw) ? svcRaw : 1;
  const n = Math.round(base * mult * svcMult);
  return Number.isFinite(n) ? n : 0;
}

function expectedCabinFareMult() {
  const fit = resolveMountedFit(ctx);
  const seats = fit && Number.isFinite(fit.passengerSeats) && fit.passengerSeats > 0
    ? Math.floor(fit.passengerSeats)
    : 0;
  const fareBonus = fit && Number.isFinite(fit.passengerBonus) && fit.passengerBonus > 0
    ? fit.passengerBonus
    : 0;
  const seatFareBonus = seats > 0 ? Math.min(1.0, (seats / 4) * 0.10) : 0;
  return 1 + fareBonus + seatFareBonus;
}

function expectedPassengerPay(originId, destId) {
  const hops = routeHops(originId, destId) ?? 1;
  const base = Math.round(350 * hopPayMult(hops) * expectedCabinFareMult());
  return expectedOriginPay(originId, base);
}

function renderedPassengerCards() {
  return nodes()
    .filter((n) => n.className === 'job-card' && n.getAttribute?.('data-kind') === 'passenger')
    .map((el) => {
      const descendants = [...dom.walkDom(el)];
      const rewardEl = descendants.find((c) => c.className === 'job-reward');
      const stateEl = descendants.find((c) => String(c.className || '').includes('job-state'));
      const acceptBtn = descendants.find((c) => c.tagName === 'BUTTON' && /^Accept /.test(String(c.textContent)));
      const reward = rewardEl ? String(rewardEl.textContent) : '';
      const m = reward.match(/pays (\d+) UU/);
      return {
        el,
        reward,
        pay: m ? Number(m[1]) : null,
        state: stateEl ? String(stateEl.textContent) : '',
        acceptBtn,
      };
    });
}

function noticeText() {
  const el = nodes().find((n) => n.className === 'station-notice');
  return el ? String(el.textContent) : '';
}

function dock(id) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.world.currentSystem = id;
  ctx.lastEvents = [{ type: 'systemLoaded', to: id }];
  world.update(0);
  const p = ctx.systems[id].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, 'docked at ' + id);
}

// Fresh boot: title -> new -> Freehold Greenhand.
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 200000;

// 1. Pure passengerPayQuote edge cases, prototype safety, clamping, and zero RNG.
check('1 pure passengerPayQuote edge cases, prototype safety, clamping, and zero RNG', () => {
  const prevRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return prevRandom(); };
  try {
    assert.equal(passengerPayQuote(null, null), 0);
    assert.equal(passengerPayQuote(ctx, null), 0);
    assert.equal(passengerPayQuote(ctx, 'bad'), 0);
    assert.equal(passengerPayQuote(ctx, { kind: 'passenger', originSystem: 'nope' }, 'nope'), 0);

    // Prototype-inherited payQuoted / state / originSystem / destSystem are ignored.
    ctx.world.epics.freehold = 0;
    const protoJob = Object.create({
      state: 'accepted',
      payQuoted: 99999,
      originSystem: 'verge',
      destSystem: 'fh_sweetwater',
    });
    assert.equal(passengerPayQuote(ctx, protoJob, 'freehold'), 350,
      'prototype-inherited payQuoted/state/origin/dest ignored');

    // Accepted clamping: negative -> 0, huge -> PAY_QUOTED_MAX (20000).
    assert.equal(passengerPayQuote(ctx, { kind: 'passenger', state: 'accepted', originSystem: 'freehold', destSystem: 'veridian', payQuoted: -25 }), 0);
    assert.equal(passengerPayQuote(ctx, { kind: 'passenger', state: 'accepted', originSystem: 'freehold', destSystem: 'veridian', payQuoted: 999999 }), 20000);

    // Non-finite / non-numeric payQuoted falls back cleanly to derived fare.
    ctx.world.epics.freehold = 2;
    for (const bad of [undefined, null, NaN, Infinity, -Infinity, '402']) {
      assert.equal(
        passengerPayQuote(ctx, { kind: 'passenger', state: 'accepted', originSystem: 'freehold', destSystem: 'veridian', payQuoted: bad }),
        402,
        `malformed payQuoted (${String(bad)}) falls back to 402`,
      );
    }

    // Invalid/missing destSystem falls back to 1-hop primary gate.
    assert.equal(
      passengerPayQuote(ctx, { kind: 'passenger', state: 'offered', originSystem: 'freehold', destSystem: 'unknown_sys' }),
      402,
    );
  } finally {
    Math.random = prevRandom;
    ctx.world.epics.freehold = 0;
  }
  assert.equal(rngCalls, 0, 'passengerPayQuote uses 0 Math.random draws');
});

// 2. Baseline Freehold Epic Stage 0 (1-hop): all surfaces agree at 350 UU.
check('2 baseline Freehold Epic Stage 0 quotes 350 UU across card, peekJobReward, and API offers', () => {
  ctx.world.epics.freehold = 0;
  dock('freehold');
  openBoard();
  tick(20, 'freehold stage 0 board');
  const oneHop = passengerLive('freehold').find((j) => j.state === 'offered' && j.destSystem === 'veridian')
    ?? passengerLive('freehold').find((j) => j.state === 'offered' && routeHops('freehold', j.destSystem) === 1);
  assert.ok(oneHop, '1-hop freehold passenger offer present');
  const destStation = SYSTEMS[oneHop.destSystem].station.name;
  assert.equal(oneHop.reward, 350, 'persisted base reward is 350');
  assert.equal(ctx.stationDesk.peekJobReward(oneHop), 350);
  const apiOffer = apiOffers().find((o) => o.id === oneHop.id);
  assert.ok(apiOffer, 'API offers includes the 1-hop passenger row');
  assert.equal(apiOffer.reward, 350);
  const cards = renderedPassengerCards();
  assert.ok(cards.some((c) => c.reward.includes(destStation) && c.pay === 350),
    `card prints 350 UU: ${JSON.stringify(cards.map((c) => c.reward))}`);
});

// 3. Freehold Epic Stage 2 (jobPayMult: 1.15): offered card, API offer, acceptance notice,
//    active row (reward & payQuoted), HUD tracker, and delivery payout all match at 402 UU.
check('3 Freehold Epic Stage 2 quotes and settles 402 UU across all surfaces (API + DOM accept)', () => {
  ctx.world.epics.freehold = 2;
  dock('freehold');
  openBoard();
  tick(20, 'freehold stage 2 board');

  // Verify live quote on restore-shaped JSON (no object-identity cache).
  ctx.world.jobs = JSON.parse(JSON.stringify(ctx.world.jobs));
  openBoard();

  const liveOne = passengerLive('freehold').find((j) => j.state === 'offered' && j.destSystem === 'veridian')
    ?? passengerLive('freehold').find((j) => j.state === 'offered' && routeHops('freehold', j.destSystem) === 1);
  assert.ok(liveOne, '1-hop freehold passenger offer present at freehold');
  const liveOneDestStation = SYSTEMS[liveOne.destSystem].station.name;
  const want = expectedPassengerPay('freehold', liveOne.destSystem);
  assert.equal(want, 402, 'Freehold Epic Stage 2 1-hop fare is 402 UU');
  assert.equal(liveOne.reward, 350, 'raw persisted reward stays unmultiplied 350');
  assert.equal(snapshot(ctx).world.jobs.find((j) => j.id === liveOne.id).reward, 350,
    'snapshot raw reward stays 350 (no new saved field)');

  // Offered surface parity (also verify every offered passenger row on the board matches).
  for (const offer of passengerLive('freehold').filter((j) => j.state === 'offered')) {
    const exp = expectedPassengerPay('freehold', offer.destSystem);
    assert.equal(ctx.stationDesk.peekJobReward(offer), exp, `peekJobReward matches for ${offer.id}`);
    assert.equal(apiOffers().find((o) => o.id === offer.id)?.reward, exp, `API offer matches for ${offer.id}`);
  }
  assert.equal(ctx.stationDesk.peekJobReward(liveOne), 402);
  const apiOfferOne = apiOffers().find((o) => o.id === liveOne.id);
  assert.ok(apiOfferOne, 'API offers lists liveOne');
  assert.equal(apiOfferOne.reward, 402, 'observe().jobs.offers[].reward === 402');
  const cards = renderedPassengerCards();
  assert.ok(cards.some((c) => c.reward.includes(liveOneDestStation) && c.pay === 402),
    `offered 1-hop card prints 402 UU: ${JSON.stringify(cards.map((c) => c.reward))}`);

  // Accept #1 via Agent API.
  const res = act('acceptJob', { id: liveOne.id });
  assert.equal(res.ok, true, `acceptJob ok: ${JSON.stringify(res)}`);
  assert.match(res.notice, /pays 402 UU/, `API acceptance notice prints 402 UU: ${res.notice}`);
  assert.equal(liveOne.payQuoted, 402, 'stamped payQuoted === 402');
  assert.equal(ctx.stationDesk.peekJobReward(liveOne), 402, 'accepted peekJobReward === 402');
  const apiActOne = apiActive().find((a) => a.id === liveOne.id);
  assert.ok(apiActOne, 'observe().jobs.active lists accepted passenger');
  assert.equal(apiActOne.reward, 402, 'observe().jobs.active[].reward === 402');
  assert.equal(apiActOne.payQuoted, 402, 'observe().jobs.active[].payQuoted === 402');

  // HUD Active Contract Tracker reads 402 UU.
  const tracked = resolveActiveContracts(ctx);
  const obj = tracked.find((t) => t.id === liveOne.id);
  assert.ok(obj, `HUD tracker resolves ${liveOne.id}`);
  assert.equal(obj.payQuoted, 402, `HUD tracker payQuoted === 402 for ${liveOne.id}`);

  // Epic drop after acceptance + JSON save/restore round-trip: accepted contract stays locked at 402 UU
  // while remaining unaccepted offers reflect the new stage (0).
  ctx.world.epics.freehold = 0;
  const saved = JSON.parse(JSON.stringify(snapshot(ctx)));
  ctx.world.jobs = saved.world.jobs;
  openBoard();
  const restored = ctx.world.jobs.find((j) => j.id === liveOne.id);
  assert.ok(restored && restored.state === 'accepted', `restored ${liveOne.id} remains accepted`);
  assert.equal(restored.payQuoted, 402, `restored ${liveOne.id} keeps stamped payQuoted 402`);
  assert.equal(ctx.stationDesk.peekJobReward(restored), 402, `restored ${liveOne.id} peekJobReward stays 402`);
  const apiRow = apiActive().find((a) => a.id === liveOne.id);
  assert.equal(apiRow.reward, 402, `restored ${liveOne.id} active.reward stays 402`);
  assert.equal(apiRow.payQuoted, 402, `restored ${liveOne.id} active.payQuoted stays 402`);
  const unacceptedAfterDrop = passengerLive('freehold').find((j) => j.state === 'offered');
  assert.ok(unacceptedAfterDrop, 'remaining unaccepted passenger offer present');
  assert.equal(
    apiOffers().find((o) => o.id === unacceptedAfterDrop.id)?.reward,
    expectedPassengerPay('freehold', unacceptedAfterDrop.destSystem),
    'unaccepted offer updates live after epic drop',
  );

  // Deliver to destination station (Epic Stage 0) and confirm exact +402 UU payout.
  const creditsBefore = ctx.world.credits;
  const commLines = [];
  const origEmit = ctx.emit;
  ctx.emit = (type, payload) => {
    if (type === 'commLine' && payload?.text) commLines.push(payload.text);
    return origEmit(type, payload);
  };
  try {
    dock(liveOne.destSystem);
    tick(120, 'deliver 402 UU passenger party at ' + liveOne.destSystem);
  } finally {
    ctx.emit = origEmit;
  }
  assert.equal(ctx.world.credits - creditsBefore, 402, '402 UU contract settled exactly');
  const receipt = observe().events.find((e) => e.type === 'jobState' && e.id === liveOne.id);
  assert.ok(receipt, `jobState receipt emitted for ${liveOne.id}`);
  assert.equal(receipt.outcome, 'delivered');
  assert.equal(receipt.pay, 402, `jobState.pay === 402 for ${liveOne.id}`);
  const hist = ctx.world.jobHistory.find((h) => h.id === liveOne.id);
  assert.ok(hist && hist.pay === 402 && hist.outcome === 'delivered', `jobHistory records 402 UU for ${liveOne.id}`);
  assert.ok(commLines.some((t) => t.includes('Party delivered — 402 UU')),
    `commLine logged 402 UU: ${JSON.stringify(commLines)}`);

  // Interactive DOM Accept button path at Freehold Epic Stage 2 (1-hop -> 402 UU).
  ctx.world.epics.freehold = 2;
  dock('freehold');
  openBoard();
  tick(20, 'freehold stage 2 interactive DOM board');
  const liveDom = passengerLive('freehold').find((j) => j.state === 'offered' && j.destSystem === 'veridian')
    ?? passengerLive('freehold').find((j) => j.state === 'offered' && routeHops('freehold', j.destSystem) === 1);
  assert.ok(liveDom, 'fresh 1-hop offer present for DOM accept');
  const domDestStation = SYSTEMS[liveDom.destSystem].station.name;
  const openCard = renderedPassengerCards().find((c) => c.acceptBtn && c.reward.includes(domDestStation));
  assert.ok(openCard?.acceptBtn && openCard.pay === 402, `interactive card shows 402 UU: ${openCard?.reward}`);
  openCard.acceptBtn.click();
  assert.match(noticeText(), /pays 402 UU/, `interactive UI notice prints 402 UU: ${noticeText()}`);
  assert.equal(liveDom.state, 'accepted');
  assert.equal(liveDom.payQuoted, 402);
  assert.equal(apiActive().find((a) => a.id === liveDom.id)?.reward, 402);
  const creditsBeforeDom = ctx.world.credits;
  dock(liveDom.destSystem);
  tick(120, 'deliver interactive DOM 402 UU contract');
  assert.equal(ctx.world.credits - creditsBeforeDom, 402, 'interactive DOM contract settled for exact 402 UU');
});

// 4. Multi-hop passenger fare + Freehold Epic Stage 2 parity.
check('4 multi-hop passenger contract with Freehold Epic Stage 2 quotes and settles identically', () => {
  ctx.world.epics.freehold = 2;
  dock('freehold');
  openBoard();
  tick(20, 'freehold multi-hop board');
  const multi = passengerLive('freehold').find((j) => j.state === 'offered' && (routeHops('freehold', j.destSystem) ?? 1) >= 2);
  assert.ok(multi, 'multi-hop passenger offer exists at freehold');
  const hops = routeHops('freehold', multi.destSystem);
  const want = expectedPassengerPay('freehold', multi.destSystem);
  assert.ok(want > 402, `multi-hop epic fare (${want}) exceeds 1-hop 402 UU (${hops} hops)`);
  assert.equal(ctx.stationDesk.peekJobReward(multi), want, 'multi-hop peekJobReward matches');
  assert.equal(apiOffers().find((o) => o.id === multi.id)?.reward, want, 'multi-hop API offer matches');
  const card = renderedPassengerCards().find((c) => c.reward.includes(`${hops} jumps`));
  assert.ok(card && card.pay === want, `multi-hop card prints ${want} UU: ${card?.reward}`);

  const acc = act('acceptJob', { id: multi.id });
  assert.equal(acc.ok, true);
  assert.match(acc.notice, new RegExp(`pays ${want} UU`));
  assert.equal(multi.payQuoted, want);
  assert.equal(apiActive().find((a) => a.id === multi.id)?.reward, want);
  assert.equal(resolveActiveContracts(ctx).find((t) => t.id === multi.id)?.payQuoted, want);

  const creditsBefore = ctx.world.credits;
  dock(multi.destSystem);
  tick(120, 'deliver multi-hop epic passenger');
  assert.equal(ctx.world.credits - creditsBefore, want, `multi-hop delivered for exact ${want} UU`);
});

// 5. Fitted Passenger Cabin + Epic Stage 2 composition + cabin removal after acceptance.
check('5 Passenger Cabin + Epic Stage 2 composes cleanly across offers, accept lock, and unaccepted live updates', () => {
  ctx.world.epics.freehold = 2;
  dock('freehold');
  const mountedRow = () => ctx.world.hangar?.hulls?.find((h) => h && h.id === ctx.world.hangar.mountedId);
  assert.ok(mountedRow()?.fit, 'mounted hull fit exists');
  const prevSlot = mountedRow().fit.int_s1 ?? null;
  mountedRow().fit.int_s1 = { mod: 'int_cabin_s2' }; // Transit Cabin: 8 berths (+20% seats) + 10% fare = 1.30x
  try {
    openBoard();
    tick(20, 'cabin + epic board');
    const offers = passengerLive('freehold').filter((j) => j.state === 'offered');
    assert.ok(offers.length >= 3, `cabin added extra slots (got ${offers.length})`);
    const first = offers.find((j) => j.destSystem === 'veridian') ?? offers[0];
    const second = offers.find((j) => j.id !== first.id);
    assert.ok(first && second, 'two offered passenger jobs present with cabin fitted');

    const wantCabinEpic = expectedPassengerPay('freehold', first.destSystem);
    if (first.destSystem === 'veridian') {
      // 350 * 1.30 = 455 -> Math.round(455 * 1.15) = 523
      assert.equal(wantCabinEpic, 523, `cabin + epic 1-hop fare is 523 UU (got ${wantCabinEpic})`);
    }
    assert.equal(ctx.stationDesk.peekJobReward(first), wantCabinEpic);
    assert.equal(apiOffers().find((o) => o.id === first.id)?.reward, wantCabinEpic);
    assert.ok(renderedPassengerCards().some((c) => c.pay === wantCabinEpic && c.reward.includes('8 berths')),
      `card shows cabin + epic ${wantCabinEpic} UU`);

    const acc = act('acceptJob', { id: first.id });
    assert.equal(acc.ok, true);
    assert.match(acc.notice, new RegExp(`pays ${wantCabinEpic} UU`));
    assert.equal(first.payQuoted, wantCabinEpic);
    assert.equal(apiActive().find((a) => a.id === first.id)?.reward, wantCabinEpic);

    // Removing the cabin after acceptance: accepted stays locked; unaccepted drops live.
    const secondWithCabin = expectedPassengerPay('freehold', second.destSystem);
    mountedRow().fit.int_s1 = prevSlot;
    assert.equal(expectedCabinFareMult(), 1, 'cabin removed cleanly');
    const wantSecondNoCabin = expectedPassengerPay('freehold', second.destSystem);
    assert.ok(wantSecondNoCabin < secondWithCabin, `unaccepted fare dropped on cabin removal (${secondWithCabin} -> ${wantSecondNoCabin})`);
    assert.equal(ctx.stationDesk.peekJobReward(first), wantCabinEpic, `accepted cabin contract stays locked at ${wantCabinEpic} UU`);
    assert.equal(apiActive().find((a) => a.id === first.id)?.reward, wantCabinEpic);
    assert.equal(ctx.stationDesk.peekJobReward(second), wantSecondNoCabin, `unaccepted offer updates live to ${wantSecondNoCabin} UU`);
    assert.equal(apiOffers().find((o) => o.id === second.id)?.reward, wantSecondNoCabin);

    const creditsBefore = ctx.world.credits;
    dock(first.destSystem);
    tick(120, 'deliver locked cabin+epic contract');
    assert.equal(ctx.world.credits - creditsBefore, wantCabinEpic, `settled exact locked cabin+epic ${wantCabinEpic} UU`);
  } finally {
    if (mountedRow()?.fit) mountedRow().fit.int_s1 = prevSlot;
  }
});

// 6. Non-authored faction service jobPayMult (e.g., Congregation 1.2x or Veridian 1.15x).
check('6 non-authored faction-service jobPayMult matches across offer, peekJobReward, notice, and settlement', () => {
  ctx.world.epics.freehold = 0;
  const svcSys = Object.keys(SYSTEMS).find((id) => !AUTHORED_SYSTEMS[id]
    && FACTION_SERVICES[SYSTEMS[id].faction]?.jobPayMult
    && FACTION_SERVICES[SYSTEMS[id].faction].jobPayMult !== 1
    && SYSTEMS[id].station);
  assert.ok(svcSys, 'found non-authored system with faction-service jobPayMult !== 1');
  dock(svcSys);
  openBoard();
  tick(20, 'faction-service board');
  const offer = passengerLive(svcSys).find((j) => j.state === 'offered');
  assert.ok(offer, `passenger offer exists at ${svcSys}`);
  const want = expectedPassengerPay(svcSys, offer.destSystem);
  const hops = routeHops(svcSys, offer.destSystem) ?? 1;
  const unscaled = Math.round(350 * hopPayMult(hops));
  assert.notEqual(want, unscaled, `${svcSys} (${SYSTEMS[svcSys].faction}) modifies fare (${unscaled} -> ${want})`);
  assert.equal(ctx.stationDesk.peekJobReward(offer), want);
  assert.equal(apiOffers().find((o) => o.id === offer.id)?.reward, want);
  const acc = act('acceptJob', { id: offer.id });
  assert.equal(acc.ok, true);
  assert.match(acc.notice, new RegExp(`pays ${want} UU`));
  assert.equal(offer.payQuoted, want);
  assert.equal(apiActive().find((a) => a.id === offer.id)?.reward, want);

  const creditsBefore = ctx.world.credits;
  dock(offer.destSystem);
  tick(120, 'deliver faction-service passenger');
  assert.equal(ctx.world.credits - creditsBefore, want, 'faction-service passenger settled exact quote');
});

// 7. Legacy accepted passenger saves without payQuoted derive fallback cleanly across peek, API, HUD, and settlement.
check('7 legacy accepted passenger saves without payQuoted quote and settle cleanly (Stage 0 and Stage 2)', () => {
  for (const { stage, want } of [{ stage: 0, want: 350 }, { stage: 2, want: 402 }]) {
    ctx.world.epics.freehold = stage;
    dock('freehold');
    openBoard();
    tick(20, `legacy stage ${stage} setup`);
    const offer = passengerLive('freehold').find((j) => j.state === 'offered' && j.destSystem === 'veridian')
      ?? passengerLive('freehold').find((j) => j.state === 'offered' && routeHops('freehold', j.destSystem) === 1);
    assert.ok(offer, '1-hop offer exists for legacy test');
    const destStation = SYSTEMS[offer.destSystem].station.name;
    assert.equal(ctx.stationDesk.acceptJob(offer.id).ok, true);
    // Simulate a legacy save accepted before payQuoted existed.
    delete offer.payQuoted;

    openBoard();
    assert.equal(ctx.stationDesk.peekJobReward(offer), want, `legacy stage ${stage} peekJobReward === ${want}`);
    const apiRow = apiActive().find((a) => a.id === offer.id);
    assert.ok(apiRow, 'legacy row in observe().jobs.active');
    assert.equal(apiRow.reward, want, `legacy stage ${stage} active.reward === ${want}`);
    assert.equal('payQuoted' in apiRow, false, 'legacy unstamped row omits payQuoted honestly');
    assert.equal(resolveActiveContracts(ctx).find((t) => t.id === offer.id)?.payQuoted, want,
      `HUD tracker resolves legacy stage ${stage} fallback ${want}`);
    const card = renderedPassengerCards().find((c) => c.state.includes('ACCEPTED') && c.reward.includes(destStation));
    assert.ok(card && card.pay === want, `legacy stage ${stage} card prints ${want} UU: ${card?.reward}`);

    const creditsBefore = ctx.world.credits;
    dock(offer.destSystem);
    tick(120, `legacy stage ${stage} settle`);
    assert.equal(ctx.world.credits - creditsBefore, want, `legacy stage ${stage} settled for exact ${want} UU`);
    const receipt = observe().events.find((e) => e.type === 'jobState' && e.id === offer.id);
    assert.ok(receipt && receipt.outcome === 'delivered' && receipt.pay === want,
      `legacy stage ${stage} jobState.pay === ${want}`);
  }
});

console.error = origConsoleError;
assert.equal(updateErrors, 0, `0 update errors (got ${updateErrors})`);
assert.equal(consoleErrors.length, 0, `0 console errors: ${JSON.stringify(consoleErrors)}`);
console.log(`ALL PASS (${checks} checks, 0 update/console errors)`);
