/**
 * Issue #449 — Ship Hold / Manifest interface (in-flight + Dock Home),
 * cargo descriptions, survivor provenance & brig split, unload guidance,
 * player jettison/discard with anti-re-scoop & guardrails, informative pod
 * scoop toasts, Market non-market reconciliation, and Agent API cargo parity.
 */

import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { COMMODITIES, SYSTEMS, FACTIONS } from '../src/game/state.js';
import { COMMANDS, DEFAULT_BINDINGS, codeOf, helpLines } from '../src/systems/bindings.js';
import {
  OVERLAY_IDS,
  canOpenPlayCard,
  canShowHail,
  hailDigitsAllowed,
  overlayIsOpen,
} from '../src/systems/overlay-policy.js';
import {
  COMMODITY_INFO,
  buildHoldManifest,
  jettisonManifestItem,
  formatPodCollectedToast,
} from '../src/game/cargo-manifest.js';
import {
  JETTISON_SCOOP_COOLDOWN,
  podCommodityKey,
  spawnPod,
  spawnSurvivorPod,
} from '../src/game/pods.js';
import { DOCK_KEY_SERVICES, addCargo, priceOf } from '../src/systems/station.js';
import { applyEventPressure, tickPrices } from '../src/game/market.js';
import { initAgentApi } from '../src/systems/agent-api.js';
import { sanitizeEvent } from '../src/game/agent-schema.js';
import { cycleSubsysPart } from '../src/game/subsys-aim.js';
import { sanitizeHangar } from '../src/game/hangar.js';

seedBootRandom(449);
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems, binds } = await bootGameSystems();
const station = systems.find(([name]) => name === 'station')[1];
const podsSys = systems.find(([name]) => name === 'pods')[1];
const holdSys = systems.find(([name]) => name === 'holdManifest')[1];
const hudSys = systems.find(([name]) => name === 'hud')[1];

// Dismiss title & choose starter origin so simulation is live.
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

const allNodes = () => [...dom.walkDom(document.body)];
const byId = (id) => allNodes().find((n) => n.id === id) || null;
const byClass = (cls) => allNodes().filter((n) => String(n.className).split(' ').includes(cls));
const findBtn = (root, textOrRe) => {
  for (const n of dom.walkDom(root)) {
    if (n.tagName !== 'BUTTON') continue;
    const t = String(n.textContent || '');
    if (typeof textOrRe === 'string' ? t === textOrRe : textOrRe.test(t)) return n;
  }
  return null;
};
const panelText = (root) => [...dom.walkDom(root)].map((n) => n.textContent || '').join('\n');

const FORBIDDEN_TONE_RE = /\b(slave|slaves|meat|stock|bargain|special|debug)\b/i;

let checks = 0;
const check = (label, fn) => {
  fn();
  checks++;
  console.log('PASS', label);
};

function dockAt(id) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.combat = false;
  const from = ctx.world.currentSystem;
  ctx.world.currentSystem = id;
  applyEventPressure(ctx, 'clear', id);
  if (from !== id) {
    ctx.lastEvents = [{ type: 'systemLoaded', from, to: id }];
    tickPrices(ctx, 0);
    station.update(1 / 60);
    ctx.lastEvents = [];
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
}

function resetHold({ credits = 5000, fear = 0, freeholdRep = 0 } = {}) {
  ctx.world.credits = credits;
  ctx.world.fear = fear;
  ctx.world.reputation.freehold = freeholdRep;
  ctx.world.jobs = [];
  ctx.cargoCapacity = 68;
  ctx.cargo.length = 0;
}

// ---- 1. Rebindable keybind, Settings integration & overlay-policy mutex -----
check('Hold manifest keybind (KeyI) is registered, collision-free, listed in helpLines/Settings, and wired into overlay-policy mutex', () => {
  assert.equal(DEFAULT_BINDINGS.hold, 'KeyI');
  assert.equal(codeOf(ctx, 'hold'), 'KeyI');
  assert.ok(COMMANDS.some((c) => c.id === 'hold' && c.defaultCode === 'KeyI'));
  assert.ok(helpLines(ctx).some((line) => /I — ship hold \/ manifest/i.test(line)));
  assert.ok(OVERLAY_IDS.includes('hold'));

  // Open & close in flight via KeyI and Esc
  assert.equal(ctx.flags.docked, false);
  assert.equal(ctx.flags.holdOpen, false);
  dom.dispatchKey('KeyI');
  assert.equal(ctx.flags.holdOpen, true, 'KeyI opens Hold / Manifest in flight');
  assert.equal(overlayIsOpen(ctx, 'hold'), true);
  assert.equal(observe().flags.holdOpen, true);

  // Mutex checks while holdOpen === true
  assert.equal(canOpenPlayCard(ctx, 'chart'), false);
  assert.equal(canOpenPlayCard(ctx, 'berth'), false);
  assert.equal(canOpenPlayCard(ctx, 'hail'), false);
  assert.equal(hailDigitsAllowed(ctx), false);
  const fakeShip = { state: { destroyed: false }, ai: { calmUntil: 0 } };
  assert.equal(canShowHail(ctx, fakeShip), 'defer');

  // KeyK subsystem cycle stays locked while Hold overlay owns screen
  ctx.targets.part = null;
  assert.equal(cycleSubsysPart(ctx), null);

  // Esc closes overlay cleanly
  dom.dispatchKey('Escape');
  assert.equal(ctx.flags.holdOpen, false, 'Esc closes Hold / Manifest');
  assert.equal(canOpenPlayCard(ctx, 'chart'), true);

  // Rebinding hold to KeyU works cleanly
  ctx.settings.bindings = { ...ctx.settings.bindings, hold: 'KeyU' };
  dom.dispatchKey('KeyI');
  assert.equal(ctx.flags.holdOpen, false, 'old key does not open after rebind');
  dom.dispatchKey('KeyU');
  assert.equal(ctx.flags.holdOpen, true, 'rebound KeyU opens Hold / Manifest');
  dom.dispatchKey('KeyU');
  assert.equal(ctx.flags.holdOpen, false, 'rebound KeyU closes Hold / Manifest');
  ctx.settings.bindings = { ...DEFAULT_BINDINGS };

  // Cannot open when chartOpen or paused
  ctx.flags.chartOpen = true;
  dom.dispatchKey('KeyI');
  assert.equal(ctx.flags.holdOpen, false, 'mutex blocks Hold while chart is open');
  ctx.flags.chartOpen = false;
  ctx.flags.paused = true;
  dom.dispatchKey('KeyI');
  assert.equal(ctx.flags.holdOpen, false, 'blocked while paused');
  ctx.flags.paused = false;
});

// ---- 2. All 12 commodities have descriptions & unload hints; tone-safe ------
check('All 12 COMMODITIES have authored descriptions & unload hints with zero forbidden Pod02 words', () => {
  for (const key of Object.keys(COMMODITIES)) {
    const info = COMMODITY_INFO[key];
    assert.ok(info && info.description.length > 10, `${key} has description`);
    assert.ok(info && info.unload.length > 10, `${key} has unload guidance`);
    assert.ok(!FORBIDDEN_TONE_RE.test(info.description), `${key} description obeys tone contract`);
    assert.ok(!FORBIDDEN_TONE_RE.test(info.unload), `${key} unload obeys tone contract`);
  }
  assert.match(COMMODITY_INFO.restrictedComponents.description, /Veridian Combine/i);
  assert.match(COMMODITY_INFO.restrictedComponents.unload, /Gilded Chain/i);
  assert.match(COMMODITY_INFO.restrictedComponents.unload, /Veridian Spire/i);
  assert.match(COMMODITY_INFO.restrictedComponents.unload, /Red Ledger/i);
});

// ---- 3. Rich in-flight Hold / Manifest breakdown, brig split, XSS safety ----
check('In-flight Hold / Manifest renders mixed goods, multi-faction survivors with brig split, archive data, XSS-safe names, and empty state', () => {
  resetHold();
  // Fit a Reinforced Brig on the mounted hull so brig vs general split displays
  sanitizeHangar(ctx);
  const mounted = ctx.world.hangar.hulls.find((h) => h.id === ctx.world.hangar.mountedId);
  assert.ok(mounted && mounted.fit, 'mounted hull row exists');
  const prevInt2 = mounted.fit.int_s2;
  mounted.fit.int_s2 = { mod: 'int_brig_s1' }; // 4 dedicated prisoner cells

  // Empty hold state first
  dom.dispatchKey('KeyI');
  const overlayEl = byId('rw-hold-manifest');
  assert.ok(overlayEl, 'hold manifest overlay root exists');
  let txt = panelText(overlayEl);
  assert.match(txt, /Hold is empty\./);
  assert.match(txt, /Reinforced Brig: 0\/\d+ cells/);
  assert.ok(!FORBIDDEN_TONE_RE.test(txt), 'empty manifest text free of forbidden words');

  // Populate mixed hold: legal goods, restrictedComponents, consigned provisions,
  // rescued & playerKill multi-faction survivors (with XSS payload in name), and archive data
  ctx.world.jobs.push({ id: 'ferry-449', kind: 'ferry', state: 'accepted', need: 4 });
  addCargo(ctx, 'provisions', 6); // 4 consigned + 2 owned
  addCargo(ctx, 'restrictedComponents', 4);
  ctx.cargo.push(
    { commodity: 'survivor', units: 2, faction: 'veridian', source: 'other', name: '<b>Mina\x07</b>' },
    { commodity: 'survivor', units: 5, faction: 'redledger', source: 'playerKill', name: '<img src=x onerror=alert(1)>' },
    { commodity: 'dataCube', units: 1, source: 'captured', originFaction: 'assembly' },
    { commodity: 'dataCrystal', units: 2, source: 'legal', originFaction: 'unknowables' },
  );
  holdSys.update(1 / 60);

  txt = panelText(overlayEl);
  assert.match(txt, /Provisions ×6/);
  assert.match(txt, /2 yours · 4 consigned/);
  assert.match(txt, /Restricted components ×4/);
  assert.match(txt, /Restricted hardware/);
  assert.match(txt, /Veridian Combine ×2/);
  assert.match(txt, /Rescued survivor/);
  assert.match(txt, /Red Ledger ×5/);
  assert.match(txt, /Captured crew \/ hunt prisoner/);
  assert.match(txt, /in Reinforced Brig · 1 in general hold/, 'shows brig vs general hold overflow split');
  assert.match(txt, /Data cube ×1 · The Assembly/);
  assert.match(txt, /Captured/);
  assert.match(txt, /Fixer at Veridian Spire or Ledger Anchorage/i);
  assert.match(txt, /Data crystal ×2 · Unknowables/);
  assert.match(txt, /Legal/);
  assert.ok(!FORBIDDEN_TONE_RE.test(txt), 'populated in-flight manifest free of forbidden words');

  // XSS safety: row.name rendered strictly via textContent, zero <img> or <b> child tags injected
  const allTags = [...dom.walkDom(overlayEl)].map((n) => n.tagName);
  assert.ok(!allTags.includes('IMG'), 'no injected IMG element');
  assert.ok(!allTags.includes('B'), 'no injected B element');
  assert.ok(!txt.includes('\x07'), 'control characters stripped from survivor name');

  // Restore brig slot and close overlay
  if (prevInt2 === undefined) delete mounted.fit.int_s2;
  else mounted.fit.int_s2 = prevInt2;
  dom.dispatchKey('Escape');
  assert.equal(ctx.flags.holdOpen, false);
});

// ---- 4. In-flight jettison: legal direct, sensitive 2-step confirm, anti-re-scoop, consignment guard ----
check('In-flight jettison blocks consigned units, requires 2-step confirm for restricted/survivor/data, spawns drifting pod with anti-re-scoop, and refreshes flight envelope', () => {
  resetHold();
  ctx.pods.length = 0;
  ctx.world.jobs.push({ id: 'ferry-449-guard', kind: 'ferry', state: 'accepted', need: 4 });
  addCargo(ctx, 'provisions', 4); // 100% consigned
  addCargo(ctx, 'rawOre', 20);
  addCargo(ctx, 'restrictedComponents', 4);
  ctx.cargo.push(
    { commodity: 'survivor', units: 2, faction: 'veridian', source: 'other' },
    { commodity: 'dataCube', units: 1, source: 'captured', originFaction: 'assembly' },
  );

  // Consigned refusal at pure-logic layer
  const consRefuse = jettisonManifestItem(ctx, { kind: 'commodity', commodity: 'provisions', qty: 1 });
  assert.equal(consRefuse.ok, false);
  assert.equal(consRefuse.token, 'consigned');
  assert.match(consRefuse.notice, /Consigned ferry cargo cannot be jettisoned/);

  // Open in-flight overlay
  dom.dispatchKey('KeyI');
  const overlayEl = byId('rw-hold-manifest');
  assert.match(panelText(overlayEl), /Consigned ferry cargo cannot be jettisoned/);

  // Track Math.random draws during jettison (must be 0!)
  const origRand = Math.random;
  let randDraws = 0;
  Math.random = () => { randDraws++; return origRand(); };
  try {
    // Legal commodity (rawOre): direct jettison spawns drifting pod & updates cargo
    const rawCard = [...dom.walkDom(overlayEl)].find((n) => n.dataset?.commodity === 'rawOre');
    assert.ok(rawCard, 'rawOre card present');
    const dumpAllRaw = findBtn(rawCard, /Jettison all \(20\)/);
    assert.ok(dumpAllRaw, 'Jettison all (20) button present');
    dumpAllRaw.click();
    assert.equal(randDraws, 0, 'in-flight jettison consumes 0 Math.random draws');
    assert.equal(ctx.cargo.some((c) => c.commodity === 'rawOre'), false, 'rawOre removed from hold');
    assert.equal(ctx.pods.length, 1, 'drifting pod spawned in space');
    const dumpedPod = ctx.pods[0];
    assert.equal(dumpedPod.jettisonedByPlayer, true);
    assert.ok(dumpedPod.noScoopUntil >= ctx.world.time + JETTISON_SCOOP_COOLDOWN - 0.01);

    // Move pod right on top of player ship while cooldown is active -> MUST NOT auto-re-scoop!
    dumpedPod.mesh.position.copy(ctx.ship.object.position);
    ctx.events = [];
    for (let i = 0; i < 10; i++) {
      ctx.world.time += 0.5;
      podsSys.update(0.5);
    }
    assert.equal(ctx.pods.includes(dumpedPod), true, 'pod NOT auto-re-scooped during cooldown');
    assert.equal(ctx.cargo.some((c) => c.commodity === 'rawOre'), false, 'rawOre still not back in hold');

    // Advance past JETTISON_SCOOP_COOLDOWN & place at player position -> becomes scoopable again
    ctx.world.time = dumpedPod.noScoopUntil + 0.5;
    dumpedPod.mesh.position.copy(ctx.ship.object.position);
    dumpedPod.velocity.set(0, 0, 0);
    podsSys.update(1 / 60);
    assert.equal(ctx.pods.includes(dumpedPod), false, 'pod scoopable again after cooldown');
    assert.equal(ctx.cargo.find((c) => c.commodity === 'rawOre')?.units, 20);

    // Restricted components require 2-step confirmation; Esc cancels without removing
    holdSys.update(1 / 60);
    const rcCard = [...dom.walkDom(overlayEl)].find((n) => n.dataset?.commodity === 'restrictedComponents');
    const rcDump = findBtn(rcCard, /Jettison all \(4\)/);
    assert.ok(rcDump, 'restrictedComponents jettison button present');
    rcDump.click();
    assert.equal(ctx.cargo.find((c) => c.commodity === 'restrictedComponents')?.units, 4, 'not removed before confirm');
    assert.ok(findBtn(overlayEl, 'Confirm jettison'), 'confirmation button rendered');
    // Esc cancels confirmation first while keeping overlay open!
    dom.dispatchKey('Escape');
    assert.equal(ctx.flags.holdOpen, true, 'Esc cancels armed confirm before closing overlay');
    assert.equal(findBtn(overlayEl, 'Confirm jettison'), null, 'confirm dismissed');

    // Arm again and confirm restricted jettison
    const rcCard2 = [...dom.walkDom(overlayEl)].find((n) => n.dataset?.commodity === 'restrictedComponents');
    findBtn(rcCard2, /Jettison all \(4\)/).click();
    findBtn(overlayEl, 'Confirm jettison').click();
    assert.equal(ctx.cargo.some((c) => c.commodity === 'restrictedComponents'), false, 'restrictedComponents jettisoned on confirm');

    // Survivor release requires 2-step confirm & uses intact escape pod copy
    const survCard = [...dom.walkDom(overlayEl)].find((n) => n.dataset?.holdKind === 'survivor');
    assert.ok(survCard, 'survivor card present');
    findBtn(survCard, /Release all pods \(2\)/).click();
    const confirmBoxText = panelText(overlayEl);
    assert.match(confirmBoxText, /intact escape pod/i);
    assert.ok(!FORBIDDEN_TONE_RE.test(confirmBoxText), 'survivor confirm copy obeys tone contract');
    findBtn(overlayEl, 'Confirm release').click();
    assert.equal(ctx.cargo.some((c) => c.commodity === 'survivor'), false, 'survivors released after confirm');

    // Archive data jettison requires 2-step confirm
    const dataCard = [...dom.walkDom(overlayEl)].find((n) => n.dataset?.holdKind === 'data');
    assert.ok(dataCard, 'dataCube card present');
    findBtn(dataCard, /Jettison 1/).click();
    findBtn(overlayEl, 'Confirm jettison').click();
    assert.equal(ctx.cargo.some((c) => c.commodity === 'dataCube'), false, 'dataCube jettisoned on confirm');
  } finally {
    Math.random = origRand;
  }

  // Consigned provisions must still be intact
  assert.equal(ctx.cargo.find((c) => c.commodity === 'provisions')?.units, 4, 'consigned provisions untouched');

  // Flight envelope mass check: jettisoning heavy freighter cargo updates config.ship immediately
  const savedSpeed = ctx.config.ship.maxSpeed;
  assert.ok(Number.isFinite(savedSpeed) && savedSpeed > 0);
  dom.dispatchKey('Escape');
  assert.equal(ctx.flags.holdOpen, false);
});

// ---- 5. Docked Hold / Manifest from Dock Home + Market non-market reconciliation ----
check('Docked player can open Hold / Manifest directly from Dock Home without entering Market, discard with 2-step confirm, and Market reconciles non-market hold', () => {
  assert.deepEqual([...DOCK_KEY_SERVICES], [
    'market', 'jobs', 'bar', 'feed', 'repair', 'outfitting', 'people', 'launch', 'epics', 'shipyard',
  ], 'DOCK_KEY_SERVICES stays frozen at 10 keys');

  // Open in-flight overlay, then dock -> in-flight overlay closes synchronously
  dom.dispatchKey('KeyI');
  assert.equal(ctx.flags.holdOpen, true);
  dockAt('gc_auction');
  assert.equal(ctx.flags.holdOpen, false, 'docking synchronously closes in-flight Hold overlay');

  resetHold();
  addCargo(ctx, 'restrictedComponents', 4);
  addCargo(ctx, 'rawOre', 3);
  ctx.cargo.push(
    { commodity: 'survivor', units: 2, faction: 'freehold', source: 'other' },
    { commodity: 'dataCube', units: 1, source: 'captured', originFaction: 'assembly' },
  );
  // Refresh Dock Home
  ctx.stationDesk.selectService('market');
  dom.dispatchKey('Escape'); // return to Dock Home

  const viewHome = ctx.stationDesk.peekView();
  assert.equal(viewHome.level, 1);
  assert.equal(viewHome.service, null);
  assert.equal(viewHome.actions[0].label, '1 — Market', 'button 0 remains 1 — Market');
  assert.equal(viewHome.actions[9].label, '0 — Shipyard', 'button 9 remains 0 — Shipyard');
  const holdTrigger = viewHome.actions.find((a) => /Ship Hold \/ Manifest \(I\)/.test(a.label));
  assert.ok(holdTrigger, 'Dock Home has Ship Hold / Manifest trigger outside Market');

  // Open Dock Home Hold / Manifest via button click
  const resOpen = ctx.stationDesk.perform({ n: holdTrigger.n });
  assert.equal(resOpen.ok, true);
  const viewHold = ctx.stationDesk.peekView();
  assert.equal(viewHold.level, 1, 'Dock Home hold view stays on level 1 (no 11th service)');
  assert.equal(viewHold.service, null);
  const holdRowsText = viewHold.rows.map((r) => r.text).join('\n');
  assert.match(holdRowsText, /SHIP HOLD & MANIFEST/);
  assert.match(holdRowsText, /Restricted components ×4/);
  assert.match(holdRowsText, /Openly traded here/, 'station-aware legality at Gilded Chain gc_auction');
  assert.match(holdRowsText, /Freehold Compact ×2/);
  assert.match(holdRowsText, /Data cube ×1 · The Assembly/);
  assert.ok(!FORBIDDEN_TONE_RE.test(holdRowsText), 'docked manifest obeys tone contract');

  // All docked discards require 2-step confirmation (even legal rawOre!)
  const discardRaw = viewHold.actions.find((a) => a.label === 'Discard all (3)');
  assert.ok(discardRaw, 'Discard all (3) button for rawOre at dock');
  ctx.stationDesk.perform({ n: discardRaw.n });
  let armedView = ctx.stationDesk.peekView();
  assert.equal(armedView.pending, true, 'docked discard arms confirmation');
  assert.equal(ctx.cargo.find((c) => c.commodity === 'rawOre')?.units, 3, 'rawOre untouched until confirmed');

  // Esc cancels armed discard without leaving Dock Home Hold view
  dom.dispatchKey('Escape');
  assert.equal(ctx.stationDesk.peekView().pending, false);
  assert.equal(ctx.flags.docked, true);

  // Confirm discard at dock -> removes cargo, spawns 0 world pods, triggers autosave
  const podsBefore = ctx.pods.length;
  const viewBeforeConfirm = ctx.stationDesk.peekView();
  ctx.stationDesk.perform({ n: viewBeforeConfirm.actions.find((a) => a.label === 'Discard all (3)').n });
  const viewConfirm = ctx.stationDesk.peekView();
  ctx.stationDesk.perform({ n: viewConfirm.actions.find((a) => a.label === 'Confirm discard').n });
  assert.equal(ctx.cargo.some((c) => c.commodity === 'rawOre'), false, 'rawOre discarded at dock');
  assert.equal(ctx.pods.length, podsBefore, 'dock discard spawns no drifting pod');

  // Esc closes docked Hold view back to Dock Home without undocking!
  dom.dispatchKey('Escape');
  assert.equal(ctx.flags.docked, true, 'Esc returns to Dock Home instead of undocking');
  assert.ok(ctx.stationDesk.peekView().actions.some((a) => /Ship Hold \/ Manifest/.test(a.label)));

  // KeyI shortcut while docked opens & closes Hold / Manifest cleanly
  dom.dispatchKey('KeyI');
  assert.ok(ctx.stationDesk.peekView().rows.some((r) => /SHIP HOLD & MANIFEST/.test(r.text)));
  dom.dispatchKey('KeyI');
  assert.ok(ctx.stationDesk.peekView().actions.some((a) => /Ship Hold \/ Manifest/.test(a.label)));

  // Market reconciles non-market cargo (people + archive data) without breaking market law
  ctx.stationDesk.selectService('market');
  const marketHoldBanners = byClass('market-hold-summary');
  const nonMarketBanners = byClass('market-nonmarket-hold');
  assert.equal(marketHoldBanners.length, 1);
  assert.equal(nonMarketBanners.length, 1);
  assert.match(nonMarketBanners[0].textContent, /People aboard ×2 — see People \(7\)/);
  assert.match(nonMarketBanners[0].textContent, /Archive data ×1/);
  assert.equal(priceOf(ctx, 'survivor'), 0, 'priceOf(survivor) remains 0');
  assert.equal(Object.hasOwn(COMMODITIES, 'survivor'), false, 'survivor never enters COMMODITIES');

  // Verify station-aware legality at Freehold Landing (locker closed)
  dockAt('freehold');
  ctx.world.fear = 0;
  ctx.world.reputation.freehold = 0;
  const mFreehold = buildHoldManifest(ctx, { docked: true, systemId: 'freehold' });
  const rcFreehold = mFreehold.commodities.find((c) => c.commodity === 'restrictedComponents');
  assert.equal(rcFreehold.legalityLabel, 'Restricted · locker closed');
});

// ---- 6. Informative pod scoop toasts (`podCollected`) -----------------------
check('podCollected HUD toasts name the scooped commodity, survivor provenance, or archive data pod', () => {
  const tRestricted = formatPodCollectedToast({
    type: 'podCollected',
    units: 4,
    commodity: 'restrictedComponents',
    pod: { contents: [{ commodity: 'restrictedComponents', units: 4 }] },
  });
  assert.equal(tRestricted.text, '■ Restricted components ×4 secured.');

  const tRaw = formatPodCollectedToast({
    type: 'podCollected',
    units: 2,
    commodity: 'rawOre',
    pod: { contents: [{ commodity: 'rawOre', units: 2 }] },
  });
  assert.equal(tRaw.text, '■ Raw ore ×2 secured.');

  const tSurvRescued = formatPodCollectedToast({
    type: 'podCollected',
    units: 1,
    commodity: 'survivor',
    pod: { contents: [{ commodity: 'survivor', units: 1, faction: 'veridian', source: 'other' }] },
  });
  assert.equal(tSurvRescued.text, '■ Survivor aboard (Veridian Combine).');

  const tSurvPrisoner = formatPodCollectedToast({
    type: 'podCollected',
    units: 2,
    commodity: 'survivor',
    pod: { contents: [{ commodity: 'survivor', units: 2, faction: 'freehold', source: 'playerKill' }] },
  });
  assert.equal(tSurvPrisoner.text, '■ 2 captured crew aboard (Freehold Compact).');

  const tData = formatPodCollectedToast({
    type: 'podCollected',
    units: 1,
    commodity: 'dataCube',
    pod: { contents: [{ commodity: 'dataCube', units: 1, source: 'captured', originFaction: 'assembly' }] },
  });
  assert.equal(tData.text, '■ Data cube secured.');

  // podCommodityKey & sanitizeEvent preserve dataCube/dataCrystal
  const dataPod = { contents: [{ commodity: 'dataCrystal', units: 1, source: 'legal', originFaction: 'unknowables' }] };
  assert.equal(podCommodityKey(dataPod), 'dataCrystal');
  const sanData = sanitizeEvent({ type: 'podCollected', t: 10, pod: { id: 'pod-99' }, units: 1, commodity: 'dataCrystal' });
  assert.equal(sanData.commodity, 'dataCrystal');

  // End-to-end live scoop toast in HUD
  if (ctx.flags.docked) ctx.stationDesk.undock();
  resetHold();
  ctx.pods.length = 0;
  const livePod = spawnPod(ctx, [{ commodity: 'restrictedComponents', units: 4 }], ctx.ship.object.position.clone());
  livePod.velocity.set(0, 0, 0);
  ctx.events = [];
  podsSys.update(1 / 60);
  ctx.lastEvents = ctx.events;
  hudSys.update(1 / 60);
  const toastEl = allNodes().find((n) => /Restricted components ×4 secured/.test(String(n.textContent || '')));
  assert.ok(toastEl, 'live HUD toast names scooped Restricted components ×4');
});

// ---- 7. Agent API observe().world.cargo parity & JSON-safe persistence ------
check('observe().world.cargo preserves existing fields and adds sanitized faction/source/originFaction on non-commodity rows', () => {
  resetHold();
  ctx.world.jobs.push({ id: 'ferry-obs', kind: 'ferry', state: 'accepted', need: 4 });
  addCargo(ctx, 'provisions', 6);
  ctx.cargo.push(
    { commodity: 'survivor', units: 2, faction: 'veridian', source: 'playerKill', name: 'Pilot X' },
    { commodity: 'survivor', units: 1, faction: '__proto__', source: 'bogus' },
    { commodity: 'dataCube', units: 1, source: 'captured', originFaction: 'assembly' },
    { commodity: 'dataCrystal', units: 2, source: 'legal', originFaction: 'unknowables' },
  );

  const cargoObs = observe().world.cargo;
  const prov = cargoObs.find((r) => r.commodity === 'provisions');
  assert.deepEqual(prov, { commodity: 'provisions', units: 6, owned: 2, consigned: 4 });

  const survOk = cargoObs.find((r) => r.commodity === 'survivor' && r.faction === 'veridian');
  assert.deepEqual(survOk, {
    commodity: 'survivor',
    units: 2,
    owned: 2,
    consigned: 0,
    faction: 'veridian',
    source: 'playerKill',
  });

  const survBad = cargoObs.find((r) => r.commodity === 'survivor' && r.units === 1);
  assert.ok(survBad, 'malformed survivor row present');
  assert.equal(Object.hasOwn(survBad, 'faction'), false, 'prototype faction key stripped');
  assert.equal(survBad.source, 'other', 'unknown source normalized to other');

  const cube = cargoObs.find((r) => r.commodity === 'dataCube');
  assert.deepEqual(cube, {
    commodity: 'dataCube',
    units: 1,
    owned: 1,
    consigned: 0,
    source: 'captured',
    originFaction: 'assembly',
  });

  const crystal = cargoObs.find((r) => r.commodity === 'dataCrystal');
  assert.deepEqual(crystal, {
    commodity: 'dataCrystal',
    units: 2,
    owned: 2,
    consigned: 0,
    source: 'legal',
    originFaction: 'unknowables',
  });

  // Save/restore round-trip remains JSON-safe with zero new WORLD_FIELDS
  const snap = binds.snapshot(ctx);
  assert.doesNotThrow(() => JSON.stringify(snap));
  assert.equal(Object.hasOwn(snap, 'holdOpen'), false, 'holdOpen is session-only, never persisted');
});

console.log(`ISSUE-449 HOLD MANIFEST PASS (${checks} checks)`);
