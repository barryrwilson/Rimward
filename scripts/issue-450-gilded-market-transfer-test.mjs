/**
 * Issue #450 focused regression suite — station-aware Market legality styling,
 * faction-accurate open-trade copy (Market & Bar), Gilded Chain people-transfer
 * desk discoverability, and Phase 3 Reinforced Brig holdCap alignment.
 *
 * Boots the real station, trafficking, prisoner, and agent-observe systems
 * through the shared boot harness with explicit berth/cargo/fit fixtures.
 *
 * Run: npm run test:gilded-market-transfer
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS, COMMODITIES, FACTIONS } from '../src/game/state.js';
import { initAgentApi } from '../src/systems/agent-api.js';
import { tickPrices, applyEventPressure } from '../src/game/market.js';
import { trafficLots, TRAFFIC_LIST_UU } from '../src/game/trafficking.js';
import { prisonerHandoverRates } from '../src/game/prisoners.js';
import { mountedRowForFit } from '../src/game/ship-fit.js';
import { WORLD_FIELDS } from '../src/game/save.js';
import {
  DOCK_KEY_SERVICES,
  openTradeMarketNote,
  openTradeBarHint,
  priceOf,
  survivorUnitsForFaction,
} from '../src/systems/station.js';

seedBootRandom(450);
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([name]) => name === 'station')[1];

// Start a fresh session on the Greenhand (Freehold) origin.
for (const n of dom.walkDom(document.body)) {
  if (n.dataset?.titleAction === 'new') {
    n.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.agent.optIn = true;
initAgentApi(ctx);
const api = window.rimward;
const observe = () => api.observe();
const act = (name, args = {}) => api.act({ v: 2, name, args });

// Pod02TraffickingDesign.md §2 forbidden UI words
const FORBIDDEN_UI_RE = /\b(slave|slaves|meat|stock|bargain|special|debug)\b|:\)/i;

const nodes = () => [...dom.walkDom(document.body)];
const byClass = (cls) => nodes().filter((n) => String(n.className || '').split(' ').includes(cls));
const buttons = () => nodes().filter((n) => n.tagName === 'BUTTON');
const texts = () => nodes().map((n) => n.textContent).filter((t) => typeof t === 'string' && t);

let checks = 0;
const check = (label, fn) => {
  fn();
  checks++;
  console.log('PASS', label);
};

function dockAt(sysId) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.combat = false;
  ctx.flags.paused = false;
  const from = ctx.world.currentSystem;
  ctx.world.currentSystem = sysId;
  applyEventPressure(ctx, 'clear', sysId);
  if (from !== sysId) {
    ctx.lastEvents = [{ type: 'systemLoaded', from, to: sysId }];
    tickPrices(ctx, 0);
    station.update(1 / 60);
    ctx.lastEvents = [];
  }
  const p = SYSTEMS[sysId].station.position;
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
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

function resetFixture({ credits = 5000, fear = 0, cargo = [], cap = 40 } = {}) {
  ctx.world.credits = credits;
  ctx.world.fear = fear;
  ctx.world.reputation.freehold = 0;
  ctx.world.reputation.veridian = 0;
  ctx.world.reputation.gilded = 0;
  ctx.world.reputation.redledger = 0;
  ctx.world.marketSupply = {};
  ctx.cargoCapacity = cap;
  ctx.cargo.splice(0, ctx.cargo.length, ...cargo);
  if (!ctx.settings) ctx.settings = {};
  ctx.settings.reducedMotion = false;
}

function rcStatusCell() {
  return nodes().find(
    (n) =>
      n.dataset?.commodity === 'restrictedComponents'
      && String(n.className || '').split(' ').includes('market-cell')
      && (String(n.className || '').includes('market-open-trade') || String(n.className || '').includes('market-illegal'))
  );
}

// ---- 1. Pure copy helpers obey faction accuracy & §2 forbidden words --------
check('openTradeMarketNote & openTradeBarHint are faction-accurate and obey §2 tone', () => {
  for (const fac of ['veridian', 'gilded', 'redledger', 'independent', 'hollow', 'unknown']) {
    const m = openTradeMarketNote(fac);
    const b = openTradeBarHint(fac);
    assert.ok(typeof m === 'string' && m.length > 20, `${fac} market note populated`);
    assert.ok(typeof b === 'string' && b.length > 20, `${fac} bar hint populated`);
    assert.equal(FORBIDDEN_UI_RE.test(m), false, `${fac} market note free of forbidden words: ${m}`);
    assert.equal(FORBIDDEN_UI_RE.test(b), false, `${fac} bar hint free of forbidden words: ${b}`);
    assert.equal(/survivor/i.test(m), false, `${fac} market note never mentions survivor`);
    if (fac !== 'veridian') {
      assert.equal(/combine|patent/i.test(m), false, `${fac} market note never mentions Combine/patent: ${m}`);
      assert.equal(/combine|patent/i.test(b), false, `${fac} bar hint never mentions Combine/patent: ${b}`);
    } else {
      assert.match(m, /Combine/, 'veridian market note mentions Combine');
      assert.match(b, /Combine/, 'veridian bar hint mentions Combine');
    }
  }
});

// ---- 2. Open-trade docks: Gilded, Red Ledger, Independent, Veridian, Hollow -
check('All tradesRestricted factions render Open trade (not red RESTRICTED) and faction-accurate Market & Bar copy', () => {
  const openCases = [
    { id: 'gc_auction', faction: 'gilded', marketRe: /auction floor/i, barRe: /the Chain/i },
    { id: 'gc_lot7', faction: 'gilded', marketRe: /auction floor/i, barRe: /the Chain/i },
    { id: 'redmarch', faction: 'redledger', marketRe: /Ledger/i, barRe: /Ledger/i },
    { id: 'rl_toll', faction: 'redledger', marketRe: /Ledger/i, barRe: /Ledger/i },
    { id: 'blackstation', faction: 'independent', marketRe: /rim dock/i, barRe: /independent rim berth/i },
    { id: 'uc_drift', faction: 'independent', marketRe: /rim dock/i, barRe: /independent rim berth/i },
    { id: 'veridian', faction: 'veridian', marketRe: /Veridian Combine/i, barRe: /Combine/i },
    { id: 'hollowreach', faction: 'hollow', marketRe: /core customs/i, barRe: /the Reach/i },
  ];

  for (const tc of openCases) {
    assert.equal(SYSTEMS[tc.id]?.tradesRestricted, true, `${tc.id} tradesRestricted`);
    assert.equal(SYSTEMS[tc.id]?.faction, tc.faction, `${tc.id} faction`);
    dockAt(tc.id);
    resetFixture({ fear: 0, cargo: [{ commodity: 'restrictedComponents', units: 4 }] });

    ctx.stationDesk.selectService('market');
    const cell = rcStatusCell();
    assert.ok(cell, `${tc.id}: restrictedComponents status cell rendered`);
    const cls = String(cell.className || '').split(' ');
    assert.ok(cls.includes('market-open-trade'), `${tc.id}: styled with .market-open-trade`);
    assert.equal(cls.includes('market-illegal'), false, `${tc.id}: never styled .market-illegal`);
    assert.equal(byClass('market-illegal').length, 0, `${tc.id}: zero .market-illegal cells on open-trade dock`);
    const cellText = [...dom.walkDom(cell)].map((n) => n.textContent || '').join(' ');
    assert.match(cellText, /Open trade/, `${tc.id}: displays Open trade`);
    assert.equal(/RESTRICTED/.test(cellText), false, `${tc.id}: never displays blocked RESTRICTED label`);

    const openNotes = byClass('market-open-trade-note');
    assert.equal(openNotes.length, 1, `${tc.id}: renders market open-trade note`);
    assert.match(openNotes[0].textContent, tc.marketRe, `${tc.id}: faction-accurate market note`);
    assert.equal(FORBIDDEN_UI_RE.test(openNotes[0].textContent), false, `${tc.id}: market note obeys §2`);
    if (tc.faction !== 'veridian') {
      assert.equal(/Combine|patent/i.test(openNotes[0].textContent), false, `${tc.id}: no Combine copy in Market`);
    }

    // observe().market.rows parity: legal stays false (global), localLegal is true, tradeAllowed is true
    const avail = ctx.stationDesk.peekTradeAvailability('restrictedComponents');
    assert.equal(avail.localLegal, true, `${tc.id}: peekTradeAvailability.localLegal === true`);
    assert.equal(avail.tradeAllowed, true, `${tc.id}: peekTradeAvailability.tradeAllowed === true`);
    const obsRow = observe().market.rows.find((r) => r.commodity === 'restrictedComponents');
    assert.equal(obsRow.legal, false, `${tc.id}: global legal stays false`);
    assert.equal(obsRow.localLegal, true, `${tc.id}: localLegal is true`);
    assert.equal(obsRow.tradeAllowed, true, `${tc.id}: tradeAllowed is true`);
    assert.equal(Object.hasOwn(obsRow, 'tradeAllowedReason'), false, `${tc.id}: no refusal reason`);

    const provRow = observe().market.rows.find((r) => r.commodity === 'provisions');
    assert.equal(provRow.legal, true);
    assert.equal(provRow.localLegal, true);

    // Bar hint parity
    ctx.stationDesk.selectService('bar');
    const barHints = byClass('bar-hint');
    assert.equal(barHints.length, 1, `${tc.id}: renders bar hint`);
    assert.match(barHints[0].textContent, tc.barRe, `${tc.id}: faction-accurate bar hint`);
    assert.equal(FORBIDDEN_UI_RE.test(barHints[0].textContent), false, `${tc.id}: bar hint obeys §2`);
    if (tc.faction !== 'veridian') {
      assert.equal(/Combine|patent/i.test(barHints[0].textContent), false, `${tc.id}: no Combine copy in Bar`);
    }
  }

  // Confirm live sell of restrictedComponents succeeds at gc_auction with fear=0
  dockAt('gc_auction');
  resetFixture({ fear: 0, credits: 1000, cargo: [{ commodity: 'restrictedComponents', units: 4 }] });
  ctx.stationDesk.selectService('market');
  const sell = act('trade', { commodity: 'restrictedComponents', qty: 4, side: 'sell' });
  assert.equal(sell.ok, true, 'selling restrictedComponents succeeds openly at gc_auction');
  assert.ok(ctx.world.credits > 1000, 'credits increased from open-floor restricted sale');
});

// ---- 3. Freehold Landing keeps .market-illegal, RESTRICTED, and #317 pins ---
check('Freehold Landing retains .market-illegal, RESTRICTED, localLegal=false, and #317 closed-locker refusal', () => {
  dockAt('freehold');
  resetFixture({ fear: 0, cargo: [{ commodity: 'restrictedComponents', units: 4 }] });
  ctx.stationDesk.selectService('market');

  const cell = rcStatusCell();
  assert.ok(cell, 'Freehold restrictedComponents status cell rendered');
  assert.ok(String(cell.className).split(' ').includes('market-illegal'), 'Freehold keeps .market-illegal');
  assert.equal(String(cell.className).split(' ').includes('market-open-trade'), false);
  const cellText = [...dom.walkDom(cell)].map((n) => n.textContent || '').join(' ');
  assert.match(cellText, /RESTRICTED/, 'Freehold keeps RESTRICTED label');
  assert.equal(byClass('market-refusal').length, 1, '#317 trade refused span preserved');
  assert.equal(byClass('market-refusal-reason').length, 1, '#317 refusal reason preserved');

  const closedRow = observe().market.rows.find((r) => r.commodity === 'restrictedComponents');
  assert.equal(closedRow.legal, false);
  assert.equal(closedRow.localLegal, false);
  assert.equal(closedRow.tradeAllowed, false);
  assert.match(closedRow.tradeAllowedReason, /^Restricted locker closed — /);

  // Even when fear opens the locker at Freehold, it is still a restricted dock (localLegal=false)
  ctx.world.fear = 45;
  ctx.stationDesk.selectService('market');
  const openLockerRow = observe().market.rows.find((r) => r.commodity === 'restrictedComponents');
  assert.equal(openLockerRow.legal, false);
  assert.equal(openLockerRow.localLegal, false);
  assert.equal(openLockerRow.tradeAllowed, true);
  assert.ok(String(rcStatusCell().className).split(' ').includes('market-illegal'));
});

// ---- 4. Gilded Chain transfer desk discoverability (empty & loaded holds) ---
check('Gilded Chain dock surfaces passive People note when empty and badge + Dock Home/Market pointers + two-step confirm when survivors aboard', () => {
  dockAt('gc_auction');
  resetFixture({ credits: 1000, fear: 0, cargo: [] });

  // A. Empty hold: no People badge on Dock Home, passive note in 7 — People, zero Offer/Confirm buttons
  const peopleBtnEmpty = buttons().find((b) => b.textContent === '7 — People');
  assert.ok(peopleBtnEmpty, '7 — People button keeps exact label');
  assert.equal(peopleBtnEmpty.getAttribute?.('data-badge') ?? null, null, 'no People badge on empty hold');

  ctx.stationDesk.selectService('market');
  assert.equal(byClass('market-gilded-transfer-note').length, 0, 'no Market transfer pointer when hold empty');

  ctx.stationDesk.selectService('people');
  const emptyNotes = byClass('people-note').map((n) => n.textContent);
  assert.ok(
    emptyNotes.some((t) => /The Chain keeps a transfer desk here/.test(t) && /None aboard/.test(t)),
    `passive empty-hold note rendered in 7 — People: ${JSON.stringify(emptyNotes)}`
  );
  assert.equal(buttons().some((b) => b.textContent === 'Offer to the Chain'), false, 'zero Offer buttons on empty hold');
  assert.equal(buttons().some((b) => b.textContent === 'Confirm transfer'), false, 'zero Confirm buttons on empty hold');
  for (const t of emptyNotes) assert.equal(FORBIDDEN_UI_RE.test(t), false, `empty note obeys §2: ${t}`);

  // Reduced motion empty hold note
  ctx.settings.reducedMotion = true;
  ctx.stationDesk.selectService('people');
  assert.ok(
    byClass('people-note').some((n) => n.textContent === 'Transfer desk — none aboard.'),
    'reducedMotion short passive note'
  );
  ctx.settings.reducedMotion = false;

  // B. Eligible non-Gilded survivors aboard at gc_auction
  dockAt('gc_auction');
  resetFixture({
    credits: 1000,
    fear: 0,
    cargo: [
      { commodity: 'survivor', units: 2, faction: 'freehold', source: 'other' },
      { commodity: 'survivor', units: 1, faction: 'veridian', source: 'playerKill' },
    ],
  });
  // Redraw Dock Home
  ctx.stationDesk.undock();
  dockAt('gc_auction');

  const peopleBtn = buttons().find((b) => b.textContent === '7 — People');
  assert.ok(peopleBtn, '7 — People textContent unchanged');
  assert.equal(peopleBtn.getAttribute('data-badge'), 'Transfer desk · 3 aboard', 'Dock Home People badge');
  assert.equal(peopleBtn.getAttribute('data-badge-tone'), 'warn', 'Dock Home People badge tone');
  assert.equal(buttons().some((b) => b.textContent === 'Offer to the Chain'), false, 'no Offer button on Dock Home');
  assert.equal(buttons().some((b) => b.textContent === 'Confirm transfer'), false, 'no Confirm button on Dock Home');

  const homeNotes = byClass('people-note').map((n) => n.textContent);
  assert.ok(
    homeNotes.some((t) => t.includes("the Chain's transfer desk is under People (7).")),
    `Dock Home directs to People (7): ${JSON.stringify(homeNotes)}`
  );
  assert.equal(homeNotes.some((t) => /Gilded fence/i.test(t)), false, 'Dock Home never mentions Gilded fence');
  for (const t of homeNotes) assert.equal(FORBIDDEN_UI_RE.test(t), false, `home note obeys §2: ${t}`);

  // Market pointer at gc_auction: points to People (7), never mentions 'survivor'/'Survivor', no Market row
  ctx.stationDesk.selectService('market');
  const marketPointer = byClass('market-gilded-transfer-note');
  assert.equal(marketPointer.length, 1, 'Market renders Gilded transfer pointer note');
  assert.match(marketPointer[0].textContent, /People aboard \(3\).*People \(7\).*transfer desk/);
  assert.equal(FORBIDDEN_UI_RE.test(marketPointer[0].textContent), false, 'Market pointer obeys §2');
  assert.equal(
    texts().some((t) => t.includes('survivor') || t.includes('Survivor')),
    false,
    'Wave 66 marketNoSurvivor invariant preserved'
  );
  assert.equal(priceOf(ctx, 'survivor'), 0, 'priceOf(survivor) === 0');
  assert.equal(Object.hasOwn(COMMODITIES, 'survivor'), false, 'survivor not in COMMODITIES');
  const tradePeopleApi = act('trade', { commodity: 'survivor', qty: 1, side: 'sell' });
  assert.equal(tradePeopleApi.ok, false, 'Agent API refuses survivor trade');
  const tradePeopleDesk = ctx.stationDesk.trade({ commodity: 'survivor', qty: 1, side: 'sell' });
  assert.equal(tradePeopleDesk.ok, false, 'stationDesk refuses survivor trade');
  assert.equal(tradePeopleDesk.notice, 'This dock does not trade in people.');

  // Two-step Offer -> Confirm transfer inside 7 — People
  ctx.stationDesk.selectService('people');
  const peopleNotes = byClass('people-note').map((n) => n.textContent);
  assert.ok(
    peopleNotes.some((t) => t.includes("the Chain's transfer desk is below.")),
    `People pane notes desk is below: ${JSON.stringify(peopleNotes)}`
  );
  assert.equal(peopleNotes.some((t) => /Gilded fence/i.test(t)), false, 'People pane never mentions Gilded fence');
  const offerBtns = buttons().filter((b) => b.textContent === 'Offer to the Chain');
  assert.equal(offerBtns.length, 2, 'two lots offered');

  // Click first Offer (2 freehold other -> 320 UU)
  offerBtns[0].click();
  assert.equal(ctx.world.credits, 1000, 'Offer arms confirm without crediting');
  const confirmBtn = buttons().find((b) => b.textContent === 'Confirm transfer');
  assert.ok(confirmBtn, 'Confirm transfer button rendered');
  confirmBtn.click();
  assert.equal(ctx.world.credits, 1000 + 2 * TRAFFIC_LIST_UU.other, 'Confirm credits 320 UU');
  assert.equal(ctx.world.reputation.gilded, 4, '+2 Gilded standing per unit');
  assert.equal(ctx.cargo.some((r) => r.faction === 'freehold'), false, 'Freehold lot transferred');
  assert.equal(ctx.cargo.some((r) => r.faction === 'veridian'), true, 'Veridian lot remains');

  // C. Gilded-faction survivors at gc_auction (#495): Return only (no self-trafficking);
  //    mixed Gilded + non-Gilded survivors still show Return · Transfer badge + both buttons.
  dockAt('gc_auction');
  resetFixture({ cargo: [{ commodity: 'survivor', units: 2, faction: 'gilded', source: 'other' }] });
  ctx.stationDesk.undock();
  dockAt('gc_auction');
  const gildedSelfBtn = buttons().find((b) => b.textContent === '7 — People');
  assert.equal(gildedSelfBtn.getAttribute('data-badge'), 'Return · 2 aboard');
  assert.equal(
    byClass('people-note').some((n) => /transfer desk/i.test(n.textContent)),
    false,
    'Gilded-only Dock Home does not advertise transfer desk'
  );
  ctx.stationDesk.selectService('people');
  assert.ok(buttons().some((b) => b.textContent === 'Return survivors'), 'Return preserved at Gilded');
  assert.equal(buttons().some((b) => b.textContent === 'Offer to the Chain'), false, 'Chain refuses self-trafficking');
  assert.ok(byClass('people-note').some((n) => n.textContent === 'The desk will not take them.'));

  dockAt('gc_auction');
  resetFixture({
    cargo: [
      { commodity: 'survivor', units: 2, faction: 'gilded', source: 'other' },
      { commodity: 'survivor', units: 1, faction: 'veridian', source: 'playerKill' },
    ],
  });
  ctx.stationDesk.undock();
  dockAt('gc_auction');
  const gildedMixedBtn = buttons().find((b) => b.textContent === '7 — People');
  assert.equal(gildedMixedBtn.getAttribute('data-badge'), 'Return · Transfer (1)');
  assert.ok(byClass('people-note').some((n) => n.textContent.includes("the Chain's transfer desk is under People (7).")));
  ctx.stationDesk.selectService('people');
  assert.ok(buttons().some((b) => b.textContent === 'Return survivors'), 'Return preserved on mixed Gilded hold');
  assert.equal(buttons().filter((b) => b.textContent === 'Offer to the Chain').length, 1, 'Offer rendered for Veridian lot only');

  // D. Unknowables-only at gc_auction: no false badge, no Market pointer, refusal in People
  dockAt('gc_auction');
  resetFixture({ cargo: [{ commodity: 'survivor', units: 2, faction: 'unknowables', source: 'other' }] });
  ctx.stationDesk.undock();
  dockAt('gc_auction');
  const unkPeopleBtn = buttons().find((b) => b.textContent === '7 — People');
  assert.equal(unkPeopleBtn.getAttribute?.('data-badge') ?? null, null, 'Unknowables get no Transfer desk badge');
  assert.equal(
    byClass('people-note').some((n) => /transfer desk/i.test(n.textContent)),
    false,
    'Unknowables-only Dock Home does not advertise transfer desk'
  );
  ctx.stationDesk.selectService('market');
  assert.equal(byClass('market-gilded-transfer-note').length, 0, 'Unknowables-only Market shows no transfer note');
  ctx.stationDesk.selectService('people');
  assert.ok(byClass('people-note').some((n) => n.textContent === 'The desk will not take them.'));
  assert.equal(buttons().some((b) => b.textContent === 'Offer to the Chain'), false);
});

// ---- 5. Non-Gilded docks wording & Return/Prisoner Dock Home badges ---------
check('Non-Gilded docks never say "Gilded fence", keep trafficking absent, and surface Return/Prisoners People badges', () => {
  dockAt('veridian');
  resetFixture({
    cargo: [
      { commodity: 'survivor', units: 2, faction: 'redledger', source: 'other' },
      { commodity: 'survivor', units: 1, faction: 'veridian', source: 'other' },
    ],
  });
  ctx.stationDesk.undock();
  dockAt('veridian');

  const peopleBtn = buttons().find((b) => b.textContent === '7 — People');
  assert.equal(peopleBtn.getAttribute('data-badge'), 'Return · 1 aboard');
  assert.equal(peopleBtn.getAttribute('data-badge-tone'), 'good');

  const notes = byClass('people-note').map((n) => n.textContent);
  assert.ok(
    notes.some((t) => t.includes("a Gilded Chain dock's People (7) transfer desk will take them.")),
    `non-Gilded dock refers accurately to Gilded Chain People (7) transfer desk: ${JSON.stringify(notes)}`
  );
  assert.equal(notes.some((t) => /Gilded fence/i.test(t)), false, 'never says Gilded fence');
  for (const t of notes) assert.equal(FORBIDDEN_UI_RE.test(t), false, `rescue note obeys §2: ${t}`);

  // No trafficking desk on non-Gilded docks
  for (const sysId of ['freehold', 'veridian', 'redmarch', 'blackstation', 'hollowreach']) {
    dockAt(sysId);
    ctx.stationDesk.selectService('people');
    assert.equal(buttons().some((b) => b.textContent === 'Offer to the Chain'), false, `${sysId} has no traffic Offer`);
  }

  // Hunt prisoner Dock Home badge at Freehold
  dockAt('freehold');
  const fhBank = ctx.world.recordBanks?.freehold ?? ctx.world.records ?? [];
  const pirate = fhBank.find((r) => r && r.role === 'pirate' && r.classKey !== 'ace' && r.faction !== 'unknowables');
  assert.ok(pirate, 'Freehold bank has a local pirate record');
  const prevState = pirate.state;
  pirate.state = 'dead';
  resetFixture({
    cargo: [{ commodity: 'survivor', units: 2, faction: pirate.faction, source: 'playerKill' }],
  });
  ctx.stationDesk.undock();
  dockAt('freehold');
  const fhPeopleBtn = buttons().find((b) => b.textContent === '7 — People');
  assert.equal(fhPeopleBtn.getAttribute('data-badge'), 'Prisoners · 2 aboard');
  assert.equal(fhPeopleBtn.getAttribute('data-badge-tone'), 'accent');
  pirate.state = prevState;
});

// ---- 6. Reinforced Brig holdCap alignment (Gilded transfer + faction return) -
check('Phase 3 Reinforced Brig captives exceeding base cargoCapacity transfer at Gilded and return at home faction cleanly', () => {
  const mounted = mountedRowForFit(ctx);
  assert.ok(mounted && mounted.fit, 'mounted hull fit available');
  const prevIntS2 = mounted.fit.int_s2;
  try {
    mounted.fit.int_s2 = { mod: 'int_brig_s1' }; // +4 dedicated brig cells
    const rates = prisonerHandoverRates(ctx);
    assert.equal(rates.brigCapacity, 4, 'Reinforced Brig reports 4 cells');

    // A. 13 captives with base cargoCapacity=10 (total cap 10+4=14): Gilded transfer succeeds
    dockAt('gc_auction');
    resetFixture({
      credits: 1000,
      fear: 0,
      cap: 10,
      cargo: [{ commodity: 'survivor', units: 13, faction: 'veridian', source: 'playerKill' }],
    });
    const lots = trafficLots(ctx);
    assert.equal(lots.length, 1, 'trafficLots accepts 13 captives within cargoCapacity+brigCapacity (14)');
    assert.equal(lots[0].units, 13);
    assert.equal(lots[0].total, 13 * TRAFFIC_LIST_UU.playerKill);

    ctx.stationDesk.undock();
    dockAt('gc_auction');
    ctx.cargoCapacity = 10;
    const brigPeopleBtn = buttons().find((b) => b.textContent === '7 — People');
    assert.equal(brigPeopleBtn.getAttribute('data-badge'), 'Transfer desk · 13 aboard');

    ctx.stationDesk.selectService('people');
    assert.equal(
      byClass('people-note').some((n) => n.textContent === 'The desk will not take them.'),
      false,
      'Reinforced Brig captives are not falsely refused'
    );
    const offerBtn = buttons().find((b) => b.textContent === 'Offer to the Chain');
    assert.ok(offerBtn, 'Offer to the Chain rendered for brig captives');
    offerBtn.click();
    const confirmBtn = buttons().find((b) => b.textContent === 'Confirm transfer');
    assert.ok(confirmBtn, 'Confirm transfer rendered for brig captives');
    confirmBtn.click();
    assert.equal(ctx.world.credits, 1000 + 13 * TRAFFIC_LIST_UU.playerKill, 'paid full 3120 UU for 13 brig captives');
    assert.equal(ctx.cargo.length, 0, 'all 13 brig captives transferred');

    // B. 13 captives at home faction (veridian) with base cargoCapacity=10 (total cap 14): Return succeeds
    dockAt('veridian');
    resetFixture({
      credits: 1000,
      cap: 10,
      cargo: [{ commodity: 'survivor', units: 13, faction: 'veridian', source: 'playerKill' }],
    });
    assert.equal(survivorUnitsForFaction(ctx, 'veridian'), 13, 'survivorUnitsForFaction includes brig capacity');
    ctx.stationDesk.selectService('people');
    const retBtn = buttons().find((b) => b.textContent === 'Return survivors');
    assert.ok(retBtn, 'Return survivors rendered for brig captives at home dock');
    retBtn.click();
    assert.equal(ctx.cargo.length, 0, 'all 13 brig captives returned home');
    assert.equal(ctx.world.reputation.veridian, 13, '+1 standing per playerKill returned');

    // C. Over-cap corrupt row (15 > 10 + 4) STILL fails closed at both desks
    dockAt('gc_auction');
    resetFixture({
      credits: 1000,
      cap: 10,
      cargo: [{ commodity: 'survivor', units: 15, faction: 'veridian', source: 'playerKill' }],
    });
    assert.equal(trafficLots(ctx).length, 0, '15 > 14 still fails closed at Gilded');
    assert.equal(survivorUnitsForFaction(ctx, 'veridian'), 0, '15 > 14 still fails closed at Rescue');
    ctx.stationDesk.selectService('people');
    assert.ok(byClass('people-note').some((n) => n.textContent === 'The desk will not take them.'));

    // D. Archive data cube buy does NOT treat brig cells as general hold space
    dockAt('as_census');
    resetFixture({
      credits: 5000,
      cap: 10,
      cargo: [{ commodity: 'rawOre', units: 10 }],
    });
    ctx.stationDesk.selectService('market');
    const buyCube = buttons().find((b) => /Buy legal cube/i.test(b.textContent || ''));
    if (buyCube) {
      buyCube.click();
      const confirmCube = buttons().find((b) => /Confirm/i.test(b.textContent || ''));
      if (confirmCube) confirmCube.click();
      assert.equal(ctx.cargo.some((c) => c.commodity === 'dataCube'), false, 'cannot store data cube in brig cells');
    }
  } finally {
    if (prevIntS2 === undefined) delete mounted.fit.int_s2;
    else mounted.fit.int_s2 = prevIntS2;
  }
});

// ---- 7. Architecture invariants: frozen DOCK_KEY_SERVICES & WORLD_FIELDS ----
check('DOCK_KEY_SERVICES (10 keys) and WORLD_FIELDS remain unchanged', () => {
  assert.equal(DOCK_KEY_SERVICES.length, 10);
  assert.equal(DOCK_KEY_SERVICES[6], 'people');
  assert.equal(DOCK_KEY_SERVICES[9], 'shipyard');
  assert.equal(WORLD_FIELDS.includes('peopleTrafficked'), false);
  assert.equal(Object.hasOwn(COMMODITIES, 'survivor'), false);
});

console.log(`ISSUE-450 GILDED MARKET & TRANSFER PASS (${checks} scenarios)`);
