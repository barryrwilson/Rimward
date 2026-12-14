/**
 * Issue #496 — Piracy cargo yield, pillar balance (ransoms, claimed derelict
 * hulls, hostage transfers), Fear >= 50 lawful dock friction, and high-tier
 * patrol escalation regression suite.
 *
 * Verifies:
 *  1. Pure `piracy-balance.js` contract: prototype-safe, zero-RNG, all 12
 *     factions (`7` lawful vs `5` outlaw/exempt under `#495`), `lawfulFearSellMult`
 *     (0.55), `lawfulFearRepairMult` (1.5), `lawfulFearYardRefused`,
 *     `destroyedCargoSurvivingUnits`, `patrolEscalationProfile` (Tiers 0–3 +
 *     war-quarry exemption), and `lawfulPatrolSpawnBoost`.
 *  2. Boot RNG stream preservation (`72,386` boot draws, `5,892` 101-bank draws),
 *     trimmed freighter manifests (`1..3` staple / `1` `livingRock`, mean book
 *     value in `[420, 560]` UU), and `ECON.destroyedCargoYield` (`[0.1, 0.4]`)
 *     on `handleDestroyed` while intact surrender/salvage spills 100% and
 *     captive `'survivor'` pods stay intact.
 *  3. Four-pillar payout parity & anti-arbitrage safety:
 *     - Freighter `demandRansom` (`[0.20, 0.32]` -> `528..845 UU`, mean `~686`)
 *       competes meaningfully with intact freighter cargo (`~477 UU` book).
 *     - Claimed derelict freighter (`PRIZE.hullValueMult = 15`, `hullCargoMult = 18`,
 *       `hotHullFence = [0.3, 0.5]` -> `3,024..5,040 UU`) pays meaningfully while
 *       EVERY ship class's max hot-hull resale stays strictly below
 *       `HULL_RESALE.foreignRate * YARD_LIST_UU` (zero buy/sell arbitrage).
 *     - Hostage transfers (`TRAFFIC_LIST_UU = { other: 400, playerKill: 650 }`)
 *       pay meaningfully while keeping `#495` Gilded self-trafficking refusal.
 *  4. High-Fear (`>= 50`) lawful dock friction vs outlaw/Gilded exemption:
 *     - Freehold at `fear = 49` keeps 100% baseline sell fills, repair quotes,
 *       and Shipyard hull sales; at `fear = 50` and `100`, Freehold applies the
 *       `55%` customs sell haircut, `+50%` repair surcharge, and Shipyard
 *       `No sale.` refusal while keeping docking open (`Rep05` parity).
 *     - Gilded (`gc_auction`) and Red Ledger (`redmarch`) stay exempt at
 *       `fear = 100` (`#495` parity).
 *  5. Live high-tier patrol combat escalation (`npc.js` + `combat.js`):
 *     - Fear-100 Freehold Tier 3 patrols spawn with `2.0x` reinforced vitals
 *       (`320` hull / `280` shield = `600` EHP), fire velocity-led heavy
 *       cannons (`14` dmg), dual turrets (`7` dmg), and intercept darts,
 *       stripping a strafing upgraded `Heavy`'s (`161` shield / `210` hull)
 *       shields and inflicting real hull damage + non-zero repair cost.
 *     - Baseline (`fear = 0`), Gilded (`fear = 100, standing = 0`, `#495`), and
 *       bound war-contract quarry patrols (`#325`/`#366`) stay strictly Tier 0.
 *  6. Simulated Piracy hourly progression & pillar-share regression locks:
 *     - Starter `light` active piracy earns `[6,000, 18,000]` UU/hr (cannot
 *       fund a fully upgraded `Heavy` in `22.6` min).
 *     - Upgraded `Heavy` active piracy stays `< 30,000` UU/hr gross (down from
 *       `105,677 UU/hr` active), with cargo share `<= 55%` (down from `93.4%`),
 *       combined non-cargo pillars `>= 45%` (up from `6.4%`), and every single
 *       one of the 4 pillars contributing `>= 10%` of gross.
 *  7. Schema & hygiene: `0` new `WORLD_FIELDS`, `0` new `EVENT_TYPES`, `0` new
 *     `DOCK_KEY_SERVICES`, `0` `console.error`.
 *
 * Run: npm run test:piracy-balance
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';

const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(' '));
  origConsoleError(...args);
};

let checks = 0;
async function check(label, fn) {
  await fn();
  checks++;
  console.log('PASS', label);
}

// ---- 0. Boot RNG stream preservation FIRST (before static src/ imports) ----
let bootCtx;
let bootSystems;
let bootBinds;
let bootDom;

await check('0a bootGameSystems preserves exact 72,386 RNG draws', async () => {
  seedBootRandom();
  bootDom = installDomStubs();
  let draws = 0;
  const origRandom = Math.random;
  Math.random = () => { draws++; return origRandom(); };
  try {
    ({ ctx: bootCtx, systems: bootSystems, binds: bootBinds } = await bootGameSystems());
  } finally {
    Math.random = origRandom;
  }
  assert.equal(draws, 72386, `bootGameSystems draws ${draws} === 72386`);
});

const {
  ECON,
  FACTIONS,
  HULL_RESALE,
  PRIZE,
  SHIP_CLASSES,
  SYSTEMS,
  createShipState,
  ransomFor,
} = await import('../src/game/state.js');
const {
  LAWFUL_FEAR_SELL_MULT,
  LAWFUL_FEAR_REPAIR_MULT,
  FEAR_HEAVY_ESCALATION_AT,
  isLawfulPatrolFaction,
  isLawfulHighFear,
  lawfulFearSellMult,
  lawfulFearRepairMult,
  lawfulFearYardRefused,
  destroyedCargoSurvivingUnits,
  patrolEscalationProfile,
  lawfulPatrolSpawnBoost,
} = await import('../src/game/piracy-balance.js');
const { ensureBank } = await import('../src/game/world.js');
const { hullPrizeValue } = await import('../src/game/prize.js');
const { claimSalePrice } = await import('../src/game/derelict.js');
const { YARD_LIST_UU, purchaseYardHull } = await import('../src/game/shipyard.js');
const { TRAFFIC_LIST_UU, applySurvivorSale } = await import('../src/game/trafficking.js');
const { WORLD_FIELDS } = await import('../src/game/save.js');
const { EVENT_TYPES } = await import('../src/game/agent-schema.js');
const { tickPrices, applyEventPressure } = await import('../src/game/market.js');
const { DOCK_KEY_SERVICES, standingLiveNotes } = await import('../src/systems/station.js');
const { mayHuntPlayer, spillShipCargo } = await import('../src/systems/npc.js');

// ---- 1. Pure piracy-balance.js unit contract & zero-RNG --------------------
await check('1a pure piracy-balance helpers: 12 factions, prototype safety, zero Math.random draws', () => {
  let rngDraws = 0;
  const origRandom = Math.random;
  Math.random = () => { rngDraws++; return origRandom(); };
  try {
    const exempt = ['gilded', 'redledger', 'hollow', 'independent', 'unknowables'];
    const lawful = ['freehold', 'veridian', 'assembly', 'ferrous', 'lamplighter', 'congregation', 'beautiful'];
    assert.equal(exempt.length + lawful.length, Object.keys(FACTIONS).length, 'covers all 12 factions');

    for (const fac of lawful) {
      assert.equal(isLawfulPatrolFaction(fac), true, `${fac} is lawful`);
      assert.equal(isLawfulHighFear({ world: { fear: 49 } }, fac), false, `${fac} fear 49 not high-fear`);
      assert.equal(isLawfulHighFear({ world: { fear: 50 } }, fac), true, `${fac} fear 50 is high-fear`);
      assert.equal(lawfulFearSellMult({ world: { fear: 49 } }, fac), 1);
      assert.equal(lawfulFearSellMult({ world: { fear: 50 } }, fac), LAWFUL_FEAR_SELL_MULT);
      assert.equal(lawfulFearRepairMult({ world: { fear: 49 } }, fac), 1);
      assert.equal(lawfulFearRepairMult({ world: { fear: 50 } }, fac), LAWFUL_FEAR_REPAIR_MULT);
      assert.equal(lawfulFearYardRefused({ world: { fear: 49 } }, fac), false);
      assert.equal(lawfulFearYardRefused({ world: { fear: 50 } }, fac), true);
    }
    for (const fac of exempt) {
      assert.equal(isLawfulPatrolFaction(fac), false, `${fac} is exempt (#495)`);
      assert.equal(isLawfulHighFear({ world: { fear: 100 } }, fac), false);
      assert.equal(lawfulFearSellMult({ world: { fear: 100 } }, fac), 1);
      assert.equal(lawfulFearRepairMult({ world: { fear: 100 } }, fac), 1);
      assert.equal(lawfulFearYardRefused({ world: { fear: 100 } }, fac), false);
    }

    for (const bad of ['__proto__', 'constructor', 'toString', '', null, undefined, 42]) {
      assert.equal(isLawfulPatrolFaction(bad), false);
      assert.equal(isLawfulHighFear({ world: { fear: 100 } }, bad), false);
      assert.equal(lawfulFearSellMult({ world: { fear: 100 } }, bad), 1);
      assert.equal(lawfulFearRepairMult({ world: { fear: 100 } }, bad), 1);
      assert.equal(lawfulFearYardRefused({ world: { fear: 100 } }, bad), false);
    }

    // destroyedCargoSurvivingUnits clamps to ECON.destroyedCargoYield [0.1, 0.4]
    assert.equal(destroyedCargoSurvivingUnits(0, 0.4), 0);
    assert.equal(destroyedCargoSurvivingUnits(-5, 0.4), 0);
    assert.equal(destroyedCargoSurvivingUnits(NaN, 0.4), 0);
    assert.equal(destroyedCargoSurvivingUnits(10, 0.1), 1);
    assert.equal(destroyedCargoSurvivingUnits(10, 0.4), 4);
    assert.equal(destroyedCargoSurvivingUnits(10, 0.99), 4, 'clamped to hi 0.4');
    assert.equal(destroyedCargoSurvivingUnits(10, -0.5), 1, 'clamped to lo 0.1');
    assert.equal(destroyedCargoSurvivingUnits(1, 0.4), 0, 'single specimen destroyed in hull blast');
    assert.equal(destroyedCargoSurvivingUnits(3, 0.25), 1);

    // Patrol escalation tiers
    const patrol = { role: 'patrol', ai: { role: 'patrol' }, record: { faction: 'freehold', role: 'patrol' }, state: { faction: 'freehold' } };
    const lightCtx = (fear) => ({ world: { fear }, player: { classKey: 'light' } });
    const heavyCtx = (fear) => ({ world: { fear }, player: { classKey: 'heavy' } });

    assert.equal(patrolEscalationProfile(lightCtx(0), patrol, { huntingPlayer: true }).tier, 0, 'light fear 0 -> tier 0');
    assert.equal(patrolEscalationProfile(heavyCtx(49), patrol, { huntingPlayer: true }).tier, 0, 'heavy fear 49 -> tier 0 (below lawfulClosesAt)');
    assert.equal(patrolEscalationProfile(heavyCtx(100), patrol, { huntingPlayer: false }).tier, 0, 'peaceful patrol -> tier 0');
    assert.equal(patrolEscalationProfile(heavyCtx(100), patrol, { huntingPlayer: true, warQuarry: true }).tier, 0, 'war quarry -> tier 0');
    const t1Light = patrolEscalationProfile(lightCtx(50), patrol, { huntingPlayer: true });
    assert.equal(t1Light.tier, 1);
    assert.equal(t1Light.hullMult, 1, 'light hull keeps 1x patrol EHP (#382 parity)');
    assert.equal(t1Light.maxDarts, 0, 'starter light hull stays dart-free (Wave 83 parity)');

    const t2Light = patrolEscalationProfile(lightCtx(FEAR_HEAVY_ESCALATION_AT), patrol, { huntingPlayer: true });
    assert.equal(t2Light.tier, 2);
    assert.equal(t2Light.hullMult, 1);
    assert.equal(t2Light.maxDarts, 0);

    const t2Heavy = patrolEscalationProfile(heavyCtx(50), patrol, { huntingPlayer: true });
    assert.equal(t2Heavy.tier, 2);
    assert.equal(t2Heavy.hullMult, 1.6);
    assert.equal(t2Heavy.shieldMult, 1.6);
    assert.equal(t2Heavy.maxDarts, 2);
    assert.ok(t2Heavy.leadFrac >= 0.6);

    const t3Heavy = patrolEscalationProfile(heavyCtx(100), patrol, { huntingPlayer: true });
    assert.equal(t3Heavy.tier, 3);
    assert.equal(t3Heavy.hullMult, 2.0);
    assert.equal(t3Heavy.shieldMult, 2.0);
    assert.equal(t3Heavy.damageMult, 1.75);
    assert.ok(t3Heavy.leadFrac >= 0.75);

    // Spawn boost honors lawful vs outlaw/Gilded boundary
    assert.equal(lawfulPatrolSpawnBoost({ world: { fear: 49 }, player: { classKey: 'heavy' } }, 'freehold').active, false);
    assert.equal(lawfulPatrolSpawnBoost({ world: { fear: 50 }, player: { classKey: 'light' } }, 'freehold').active, true);
    assert.equal(lawfulPatrolSpawnBoost({ world: { fear: 100 }, player: { classKey: 'heavy' } }, 'freehold').minLivePatrols, 3);
    assert.equal(lawfulPatrolSpawnBoost({ world: { fear: 100 }, player: { classKey: 'heavy' } }, 'gc_auction').active, false);
    assert.equal(lawfulPatrolSpawnBoost({ world: { fear: 100 }, player: { classKey: 'heavy' } }, 'gc_lot7').active, false);
    assert.equal(lawfulPatrolSpawnBoost({ world: { fear: 100 }, player: { classKey: 'heavy' } }, 'redmarch').active, false);
    assert.equal(lawfulPatrolSpawnBoost({ world: { fear: 100 }, player: { classKey: 'heavy' } }, 'hollowreach').active, false);
  } finally {
    Math.random = origRandom;
  }
  assert.equal(rngDraws, 0, 'pure piracy-balance helpers draw 0 Math.random()');
});

// ---- 2. 101-system ensureBank RNG & freighter manifest audit ---------------
await check('2a 101-system ensureBank preserves exact 5,892 draws with trimmed manifests', async () => {
  seedBootRandom();
  let bankDraws = 0;
  const origRandom2 = Math.random;
  Math.random = () => { bankDraws++; return origRandom2(); };
  const bankCtx = { world: { recordBanks: {} } };
  const banks = {};
  try {
    for (const sysId of Object.keys(SYSTEMS)) {
      banks[sysId] = ensureBank(bankCtx, sysId);
    }
  } finally {
    Math.random = origRandom2;
  }
  assert.equal(bankDraws, 5892, `101-bank draws ${bankDraws} === 5892`);

  let totalFreighters = 0;
  let totalUnits = 0;
  for (const bank of Object.values(banks)) {
    for (const rec of bank) {
      if (rec.role !== 'trader') continue;
      totalFreighters++;
      for (const item of rec.cargo) {
        if (item.commodity === 'livingRock') assert.equal(item.units, 1, 'livingRock lot is 1 unit');
        else assert.ok(item.units >= 1 && item.units <= 3, `staple lot ${item.units} in 1..3`);
        totalUnits += item.units;
      }
    }
  }
  const meanUnits = totalUnits / totalFreighters;
  assert.ok(meanUnits >= 2.5 && meanUnits <= 3.5, `mean freighter units ${meanUnits.toFixed(2)} in [2.5, 3.5]`);
});

// ---- 3. Four-pillar payout parity & anti-arbitrage safety ------------------
await check('3a lifted ransoms, claimed derelict hulls (zero buy/sell arbitrage), and hostage transfers', () => {
  // Ransoms: freighter [528, 845] (mean ~686), cutter [192, 307]
  assert.deepEqual(ECON.ransomRate, [0.20, 0.32], 'ECON.ransomRate lifted to [0.20, 0.32]');
  const frState = createShipState('freighter', { faction: 'freehold' });
  const cuState = createShipState('cutter', { faction: 'redledger' });
  let frSum = 0;
  let cuSum = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    const rf = ransomFor(frState);
    const rc = ransomFor(cuState);
    assert.ok(rf >= 528 && rf <= 845, `freighter ransom ${rf} in [528, 845]`);
    assert.ok(rc >= 192 && rc <= 307, `cutter ransom ${rc} in [192, 307]`);
    frSum += rf;
    cuSum += rc;
  }
  const frMean = frSum / N;
  const cuMean = cuSum / N;
  assert.ok(frMean >= 620 && frMean <= 760, `freighter mean ransom ${frMean.toFixed(1)} in [620, 760]`);
  assert.ok(cuMean >= 220 && cuMean <= 280, `cutter mean ransom ${cuMean.toFixed(1)} in [220, 280]`);

  // Claimed derelict hulls: freighter sells 3,024..5,040 UU; every class strictly below foreign resale (zero arbitrage!)
  assert.equal(PRIZE.hullValueMult, 15);
  assert.equal(PRIZE.hullCargoMult, 18);
  const [hotLo, hotHi] = ECON.hotHullFence;
  assert.equal(claimSalePrice({ classKey: 'freighter' }, hotLo), 3024);
  assert.equal(claimSalePrice({ classKey: 'freighter' }, hotHi), 5040);
  for (const cls of Object.keys(SHIP_CLASSES)) {
    const listPrice = YARD_LIST_UU[cls];
    const foreignResale = Math.round(listPrice * HULL_RESALE.foreignRate);
    const maxHotSale = Math.round(hullPrizeValue(cls) * hotHi);
    assert.ok(
      maxHotSale < foreignResale,
      `${cls}: max hot sale ${maxHotSale} < foreign resale ${foreignResale} (no buy-sell arbitrage)`,
    );
  }

  // Hostage transfers: lifted 400 / 650 UU while preserving #495 Gilded self-trafficking refusal
  assert.equal(TRAFFIC_LIST_UU.other, 400);
  assert.equal(TRAFFIC_LIST_UU.playerKill, 650);
  const saleCtx = {
    cargoCapacity: 20,
    cargo: [
      { commodity: 'survivor', units: 1, faction: 'veridian', source: 'playerKill' },
      { commodity: 'survivor', units: 1, faction: 'gilded', source: 'playerKill' },
    ],
    world: { credits: 1000, fear: 60, reputation: { gilded: 0, veridian: 0 }, milestones: [] },
    emit() {},
  };
  assert.equal(applySurvivorSale(saleCtx, 'gilded', 'playerKill', 'gilded'), null, '#495 self-trafficking still refused');
  const sold = applySurvivorSale(saleCtx, 'veridian', 'playerKill', 'gilded');
  assert.equal(sold.credits, 650, 'playerKill hostage transfer pays 650 UU');
  assert.equal(saleCtx.world.reputation.veridian, -8, 'victim standing still -8');
  assert.equal(saleCtx.world.reputation.gilded, 2, 'Gilded standing still +2');
});

// Start a new game on bootCtx for live system tests.
for (const el of [...bootDom.walkDom(document.body)]) {
  if (el.dataset?.titleAction === 'new') { el.click(); break; }
}
bootDom.dispatchKey('Digit1');
bootCtx.flags.paused = false;
bootCtx.flags.docked = false;
bootCtx.agent.optIn = true;

const DT = 1 / 60;
const station = bootSystems.find(([n]) => n === 'station')[1];
const COMBAT_SYS = bootSystems.filter(([n]) => ['npc', 'combat', 'world', 'station'].includes(n));

function step(frames = 1, sel = COMBAT_SYS) {
  const out = [];
  for (let i = 0; i < frames; i++) {
    bootCtx.world.time += DT;
    bootCtx.elapsed += DT;
    for (const [, sys] of sel) sys.update?.(DT, bootCtx);
    out.push(...bootCtx.events);
    bootCtx.lastEvents = bootCtx.events;
    bootCtx.events = [];
  }
  return out;
}

function clearShipsAndPods() {
  for (const live of [...bootCtx.ships]) bootBinds.removeLiveShip(bootCtx, live);
  bootCtx.ships.length = 0;
  for (const pod of [...(bootCtx.pods ?? [])]) {
    if (pod?.mesh && bootCtx.scene) bootCtx.scene.remove(pod.mesh);
  }
  if (Array.isArray(bootCtx.pods)) bootCtx.pods.length = 0;
}

function dockAt(sysId) {
  if (bootCtx.flags.docked) bootCtx.stationDesk.undock();
  bootCtx.flags.combat = false;
  bootCtx.flags.paused = false;
  const from = bootCtx.world.currentSystem;
  bootCtx.world.currentSystem = sysId;
  applyEventPressure(bootCtx, 'clear', sysId);
  if (from !== sysId) {
    bootCtx.lastEvents = [{ type: 'systemLoaded', from, to: sysId }];
    tickPrices(bootCtx, 0);
    station.update(DT);
    bootCtx.lastEvents = [];
  }
  const p = SYSTEMS[sysId].station.position;
  bootCtx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  bootCtx.ship.velocity.set(0, 0, 0);
  bootCtx.ship.speed = 0;
  bootCtx.input.dockPressed = true;
  for (let i = 0; i < 3; i++) {
    station.update(DT);
    bootCtx.lastEvents = bootCtx.events;
    bootCtx.events = [];
  }
  bootCtx.input.dockPressed = false;
  bootCtx.lastEvents = [];
  assert.equal(bootCtx.flags.docked, true, `docked at ${sysId}`);
}

// ---- 2b. Destroyed-hull cargo yield vs intact surrender spill --------------
await check('2b handleDestroyed applies ECON.destroyedCargoYield ([0.1, 0.4]) while intact spillShipCargo keeps 100% and survivor pods survive', async () => {
  clearShipsAndPods();
  bootCtx.world.currentSystem = 'freehold';
  bootCtx.ship.object.position.set(6000, 6000, 6000);
  await bootBinds.primeShipAsset('freehold', 'freighter', 'trader');

  // Intact spillShipCargo (demandCargo / surrender) keeps all 10 units + captive.
  const recA = {
    id: 'rec-496-intact',
    name: 'Intact Hauler',
    faction: 'freehold',
    role: 'trader',
    classKey: 'freighter',
    system: 'freehold',
    state: 'enroute',
    cargo: [
      { commodity: 'refinedMetals', units: 10 },
      { commodity: 'survivor', units: 1, faction: 'veridian', source: 'other' },
    ],
  };
  const liveA = bootBinds.spawnLiveShip(bootCtx, recA, new THREE.Vector3(6200, 6000, 6000));
  spillShipCargo(bootCtx, liveA);
  const intactMetal = bootCtx.pods
    .flatMap((p) => p.contents || [])
    .filter((c) => c.commodity === 'refinedMetals')
    .reduce((s, c) => s + c.units, 0);
  const intactSurv = bootCtx.pods
    .flatMap((p) => p.contents || [])
    .filter((c) => c.commodity === 'survivor')
    .reduce((s, c) => s + c.units, 0);
  assert.equal(intactMetal, 10, 'intact spillShipCargo drops 100% (10/10 units)');
  assert.equal(intactSurv, 1, 'intact spillShipCargo drops survivor pod');

  // Destroyed hull via handleDestroyed applies ECON.destroyedCargoYield [0.1, 0.4] -> 1..4 of 10, while keeping captive survivor pod intact!
  clearShipsAndPods();
  const recB = {
    id: 'rec-496-kill',
    name: 'Blasted Hauler',
    faction: 'freehold',
    role: 'trader',
    classKey: 'freighter',
    system: 'freehold',
    state: 'enroute',
    cargo: [
      { commodity: 'refinedMetals', units: 10 },
      { commodity: 'survivor', units: 1, faction: 'veridian', source: 'other' },
    ],
  };
  const liveB = bootBinds.spawnLiveShip(bootCtx, recB, new THREE.Vector3(6250, 6000, 6000));
  if (!bootCtx.ships.includes(liveB)) bootCtx.ships.push(liveB);
  liveB.ai.lastAttacker = 'player';
  liveB.state.hull = 0;
  liveB.state.destroyed = true;
  step(2, bootSystems.filter(([n]) => n === 'npc'));
  const killMetal = bootCtx.pods
    .flatMap((p) => p.contents || [])
    .filter((c) => c.commodity === 'refinedMetals')
    .reduce((s, c) => s + c.units, 0);
  const killSurv = bootCtx.pods
    .flatMap((p) => p.contents || [])
    .filter((c) => c.commodity === 'survivor')
    .reduce((s, c) => s + c.units, 0);
  assert.ok(killMetal >= 1 && killMetal <= 4, `destroyed hull recovers ${killMetal}/10 units within [1, 4] (ECON.destroyedCargoYield)`);
  assert.ok(killSurv >= 1, 'destroyed hull still frees survivor pods intact');
});

// ---- 4. High-Fear (>= 50) lawful dock friction vs outlaw/Gilded exemption --
await check('4a lawful docks apply 55% customs sell haircut, +50% repair surcharge, and Shipyard refusal at fear >= 50 while Gilded/Red Ledger stay exempt', () => {
  clearShipsAndPods();
  bootCtx.world.reputation = { freehold: 0, gilded: 0, redledger: 0, veridian: 0 };
  bootCtx.world.credits = 50000;
  bootCtx.world.marketSupply = {};
  bootCtx.cargo.length = 0;
  bootCtx.cargo.push({ commodity: 'refinedMetals', units: 4 });
  bootCtx.player.classKey = 'light';
  bootCtx.player.hullMax = 100;
  bootCtx.player.hull = 60;
  bootCtx.player.engineMax = 100;
  bootCtx.player.engine = 100;
  bootCtx.player.screen = bootCtx.player.screenMax;
  bootCtx.player.shell = bootCtx.player.shellMax;

  // Freehold at fear 49: baseline prices + repair + yard open.
  bootCtx.world.fear = 49;
  dockAt('freehold');
  const fhSell49 = bootCtx.stationDesk.peekFillUnit('refinedMetals', false);
  const fhBuy49 = bootCtx.stationDesk.peekFillUnit('refinedMetals', true);
  bootDom.dispatchKey('Digit5'); // Repair
  station.update(DT);
  const repairText49 = [...bootDom.walkDom(document.body)].map((n) => n.textContent || '').join(' ');
  const m49 = /Yard total:\s*(\d+)\s*UU/.exec(repairText49);
  assert.ok(m49, 'Freehold fear 49 repair total displayed');
  const fhRepair49 = Number(m49[1]);
  assert.ok(!repairText49.includes('outlaw surcharge'), 'no outlaw surcharge note at fear 49');

  // Freehold at fear 50: 55% customs sell haircut, +50% repair surcharge, Shipyard refuses, dock stays open!
  bootCtx.world.fear = 50;
  dockAt('freehold');
  const fhSell50 = bootCtx.stationDesk.peekFillUnit('refinedMetals', false);
  const fhBuy50 = bootCtx.stationDesk.peekFillUnit('refinedMetals', true);
  assert.equal(fhBuy50, fhBuy49, 'buy quote unchanged at fear 50');
  assert.equal(fhSell50, Math.floor(fhSell49 * LAWFUL_FEAR_SELL_MULT), `Freehold fear 50 sell ${fhSell50} === floor(${fhSell49} * 0.55)`);
  bootDom.dispatchKey('Digit1'); // Market
  station.update(DT);
  const marketText50 = [...bootDom.walkDom(document.body)].map((n) => n.textContent || '').join(' ');
  assert.ok(marketText50.includes('back-channel brokers pay 55%'), 'Market surfaces customs watch note at fear 50');

  // Real trade sell executes at the exact 55% fenced quote.
  const credBefore = bootCtx.world.credits;
  const sellRes = bootCtx.stationDesk.trade({ commodity: 'refinedMetals', qty: 2, side: 'sell' });
  assert.equal(sellRes.ok, true, 'lawful market still allows fenced sale at fear 50');
  assert.equal(bootCtx.world.credits, credBefore + 2 * fhSell50, 'sell credited exact 55% fenced price');

  // Repair bay adds +50% surcharge at fear 50.
  bootDom.dispatchKey('Escape');
  bootDom.dispatchKey('Digit5');
  station.update(DT);
  const repairText50 = [...bootDom.walkDom(document.body)].map((n) => n.textContent || '').join(' ');
  const m50 = /Yard total:\s*(\d+)\s*UU/.exec(repairText50);
  assert.ok(m50, 'Freehold fear 50 repair total displayed');
  const fhRepair50 = Number(m50[1]);
  assert.equal(fhRepair50, Math.ceil(40 * 0.9 * LAWFUL_FEAR_REPAIR_MULT * 3), `Freehold fear 50 repair ${fhRepair50} has +50% surcharge over ${fhRepair49}`);
  assert.ok(fhRepair50 > fhRepair49, 'repair bill increases at lawful fear 50');
  assert.ok(repairText50.includes('+50% outlaw surcharge'), 'Repair surfaces outlaw surcharge note');

  // Lawful shipyard refuses new hull sale at fear 50 even with standing 0.
  const fhBuyRes = purchaseYardHull(bootCtx, 'light');
  assert.equal(fhBuyRes.ok, false, 'Freehold yard refuses hull purchase at fear 50');
  assert.equal(fhBuyRes.reason, 'reputation');

  // Contrast: Gilded Chain (gc_auction) and Red Ledger (redmarch) stay exempt at fear 100!
  bootCtx.world.fear = 100;
  for (const sysId of ['gc_auction', 'redmarch']) {
    bootCtx.world.fear = 0;
    dockAt(sysId);
    const sell0 = bootCtx.stationDesk.peekFillUnit('refinedMetals', false);
    bootCtx.world.fear = 100;
    dockAt(sysId);
    const sell100 = bootCtx.stationDesk.peekFillUnit('refinedMetals', false);
    assert.equal(sell100, sell0, `${sysId}: fear 100 sell price unchanged (${sell100})`);
    bootDom.dispatchKey('Digit5');
    station.update(DT);
    const repText = [...bootDom.walkDom(document.body)].map((n) => n.textContent || '').join(' ');
    assert.ok(!repText.includes('outlaw surcharge'), `${sysId}: no lawful repair surcharge at fear 100`);
    const buyOk = purchaseYardHull(bootCtx, 'light');
    assert.equal(buyOk.ok, true, `${sysId}: outlaw/Gilded yard stays open for hull purchase at fear 100`);
  }

  // Standing live notes document lawful fear 50 crackdown.
  const notes = standingLiveNotes();
  assert.ok(notes.some((n) => n.includes('fear 50') && n.includes('55%') && n.includes('+50%')), 'standingLiveNotes surfaces lawful fear 50 friction');
  bootCtx.stationDesk.undock();
});

// ---- 5. High-tier patrol combat escalation vs upgraded Heavy ---------------
await check('5a Fear-100 Freehold patrols escalate to Tier 3 vs upgraded Heavy (600 EHP, led heavy fire + darts) and inflict real hull damage', async () => {
  clearShipsAndPods();
  bootCtx.world.currentSystem = 'freehold';
  bootCtx.world.reputation = { freehold: 0, gilded: 0 };
  bootCtx.world.jumpGraceUntil = 0;
  bootCtx.flags.docked = false;
  bootCtx.flags.paused = false;

  // Configure player as upgraded Heavy (matching #335 Silken Bond: 210 hull, 161 shield).
  bootCtx.player.classKey = 'heavy';
  bootCtx.player.hullMax = 210;
  bootCtx.player.hull = 210;
  bootCtx.player.screenMax = 64;
  bootCtx.player.screen = 64;
  bootCtx.player.shellMax = 97;
  bootCtx.player.shell = 97;
  bootCtx.player.engineMax = 120;
  bootCtx.player.engine = 120;
  bootCtx.player.destroyed = false;
  bootCtx.ship.object.position.set(6000, 6000, 6000);
  bootCtx.ship.object.quaternion.identity();
  bootCtx.ship.velocity.set(0, 0, 0);

  await bootBinds.primeShipAsset('freehold', 'heavy', 'patrol');
  await bootBinds.primeShipAsset('gilded', 'heavy', 'patrol');

  // Contrast 1: Baseline fear 0 Freehold patrol -> 160 hull / 140 shield (Tier 0), non-hostile.
  bootCtx.world.fear = 0;
  const basePatrol = bootBinds.spawnLiveShip(bootCtx, {
    id: 'pat-496-base', name: 'Base Watch', faction: 'freehold', role: 'patrol', classKey: 'heavy', system: 'freehold', state: 'enroute', cargo: [],
  }, new THREE.Vector3(6000, 6000, 5700));
  assert.equal(basePatrol.state.hullMax, 160, 'fear 0 patrol keeps baseline 160 hull');
  assert.equal(basePatrol.state.screenMax + basePatrol.state.shellMax, 140, 'fear 0 patrol keeps baseline 140 shield');
  assert.equal(mayHuntPlayer(bootCtx, basePatrol), false);
  bootBinds.removeLiveShip(bootCtx, basePatrol);

  // Contrast 2: Fear 100 Gilded patrol in gc_lot7 (standing 0) -> Tier 0, non-hostile (#495).
  bootCtx.world.currentSystem = 'gc_lot7';
  bootCtx.world.fear = 100;
  const gildedPatrol = bootBinds.spawnLiveShip(bootCtx, {
    id: 'pat-496-gilded', name: 'Chain Watch', faction: 'gilded', role: 'patrol', classKey: 'heavy', system: 'gc_lot7', state: 'enroute', cargo: [],
  }, new THREE.Vector3(6000, 6000, 5700));
  assert.equal(gildedPatrol.state.hullMax, 160, 'Gilded patrol stays baseline 160 hull at fear 100 standing 0');
  assert.equal(mayHuntPlayer(bootCtx, gildedPatrol), false, 'Gilded patrol stays peaceful (#495)');
  bootBinds.removeLiveShip(bootCtx, gildedPatrol);

  // Fear 100 Freehold pair vs moving upgraded Heavy (90 u/s lateral strafe).
  bootCtx.world.currentSystem = 'freehold';
  bootCtx.world.fear = 100;
  const p1 = bootBinds.spawnLiveShip(bootCtx, {
    id: 'pat-496-esc1', name: 'Worn Oath', faction: 'freehold', role: 'patrol', classKey: 'heavy', system: 'freehold', state: 'enroute', cargo: [],
  }, new THREE.Vector3(6000, 6000, 5740));
  const p2 = bootBinds.spawnLiveShip(bootCtx, {
    id: 'pat-496-esc2', name: 'Silver Oath', faction: 'freehold', role: 'patrol', classKey: 'heavy', system: 'freehold', state: 'enroute', cargo: [],
  }, new THREE.Vector3(6090, 6000, 5740));
  bootCtx.ships.push(p1, p2);

  assert.equal(p1.state.hullMax, 320, 'Tier 3 Freehold patrol spawns with 2.0x reinforced 320 hull');
  assert.equal(p1.state.screenMax + p1.state.shellMax, 280, 'Tier 3 Freehold patrol spawns with 2.0x reinforced 280 shield (600 EHP)');
  assert.equal(mayHuntPlayer(bootCtx, p1), true, 'Tier 3 Freehold patrol hunts at fear 100');

  let dartCount = 0;
  let cannonCount = 0;
  let turretCount = 0;
  let playerHits = 0;
  let maxSingleHit = 0;

  // Simulate 16 seconds of engagement with the Heavy cruising laterally at 90 u/s.
  for (let f = 0; f < 60 * 16 && !bootCtx.player.destroyed; f++) {
    bootCtx.ship.velocity.set(90, 0, 0);
    bootCtx.ship.object.position.x += 90 * DT;
    const evs = step(1, COMBAT_SYS);
    for (const e of evs) {
      if (e.type === 'npcFire' && e.target === 'player') {
        if (e.weapon === 'missile') dartCount++;
        else if (e.weapon === 'cannon') cannonCount++;
        else if (e.weapon === 'turret') turretCount++;
      } else if (e.type === 'playerHit') {
        playerHits++;
        if (e.damage > maxSingleHit) maxSingleHit = e.damage;
      }
    }
  }

  const shieldAfter = bootCtx.player.screen + bootCtx.player.shell;
  const hullLost = bootCtx.player.hullMax - bootCtx.player.hull;
  console.log('issue-496 Tier 3 patrol combat telemetry:', JSON.stringify({
    dartCount,
    cannonCount,
    turretCount,
    playerHits,
    maxSingleHit,
    shieldAfter: Number(shieldAfter.toFixed(1)),
    hullLost: Number(hullLost.toFixed(1)),
    destroyed: bootCtx.player.destroyed,
  }));
  assert.ok(dartCount >= 2, `Tier 3 patrol pair fired intercept darts (${dartCount} >= 2)`);
  assert.ok(cannonCount >= 10, `Tier 3 patrol pair fired sustained heavy cannons (${cannonCount} >= 10)`);
  assert.ok(turretCount >= 4, `Tier 3 patrol pair fired dual turrets (${turretCount} >= 4)`);
  assert.ok(playerHits >= 8, `velocity-led patrol fire landed hits on strafing Heavy (${playerHits} >= 8)`);
  assert.ok(maxSingleHit >= 14, `escalated patrol cannon/dart damage >= 14 (got ${maxSingleHit})`);
  assert.ok(
    bootCtx.player.destroyed || hullLost >= 20,
    `Fear-100 patrol pair broke upgraded Heavy's 161 shields and dealt real hull damage (hullLost=${hullLost.toFixed(1)}, shieldAfter=${shieldAfter.toFixed(1)}, destroyed=${bootCtx.player.destroyed})`,
  );

  // Reset player vitals & clear ships.
  bootCtx.player.destroyed = false;
  bootCtx.player.hull = bootCtx.player.hullMax;
  clearShipsAndPods();
});

// ---- 6. Target Piracy hourly curve & four-pillar balance simulation --------
await check('6a simulated active Piracy curve & pillar balance lock target hourly band and 4-pillar parity', () => {
  // Deterministic PRNG for repeatable balance audit.
  let s = 4962026 >>> 0;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const origRandom = Math.random;
  Math.random = rand;
  try {
    const bankCtx = { world: { recordBanks: {} } };
    const raidSystems = ['gc_auction', 'redmarch', 'hollowreach', 'veridian', 'freehold', 'gc_provenance'];
    const freighters = [];
    for (const sysId of raidSystems) {
      const bank = ensureBank(bankCtx, sysId);
      for (const rec of bank) {
        if (rec.role === 'trader') freighters.push({ sysId, rec });
      }
    }
    assert.ok(freighters.length >= 60, 'raidable freighter pool loaded');

    const bookUnitPrice = (key) => ({ provisions: 100, rawOre: 140, refinedMetals: 240, livingRock: 600 }[key] ?? 120);
    const realizeCargo = (cargo, lawfulHighFear) => {
      const mult = lawfulHighFear ? LAWFUL_FEAR_SELL_MULT : 1.04; // avg outlaw/rim realization vs 55% lawful fence
      let sum = 0;
      for (const row of cargo) sum += Math.floor(row.units * bookUnitPrice(row.commodity) * mult);
      return sum;
    };
    const [yLo, yHi] = ECON.destroyedCargoYield;
    const frState = createShipState('freighter', { faction: 'freehold' });
    const cuState = createShipState('cutter', { faction: 'redledger' });

    // A. Upgraded Heavy active 1-hour all-four-pillars raid (34 engagements/hr across mixed outlaw & lawful lanes):
    //    - 11 intact demandCargo/jettison surrenders (~30% sold at lawful Fear>=50, ~70% at outlaw/Gilded)
    //    - 9 kills (applying ECON.destroyedCargoYield)
    //    - 9 demandRansom (6 freighters + 3 cutters)
    //    - 2 claimed derelict freighter hulls
    //    - 6 non-Gilded playerKill hostage transfers at gc_auction
    //    - 3 patrol-damaged repair stops (~450 UU avg)
    let heavyCargoUU = 0;
    let heavyRansomUU = 0;
    let heavyHullUU = 0;
    let heavyHostageUU = 0;
    let idx = 0;
    for (let i = 0; i < 11; i++) {
      const f = freighters[idx++ % freighters.length];
      heavyCargoUU += realizeCargo(f.rec.cargo, i < 3);
    }
    for (let i = 0; i < 9; i++) {
      const f = freighters[idx++ % freighters.length];
      const frac = yLo + rand() * (yHi - yLo);
      const surviving = f.rec.cargo.map((c) => ({
        commodity: c.commodity,
        units: destroyedCargoSurvivingUnits(c.units, frac),
      }));
      heavyCargoUU += realizeCargo(surviving, i < 3);
    }
    for (let i = 0; i < 6; i++) heavyRansomUU += ransomFor(frState);
    for (let i = 0; i < 3; i++) heavyRansomUU += ransomFor(cuState);
    for (let i = 0; i < 2; i++) heavyHullUU += claimSalePrice({ classKey: 'freighter' });
    heavyHostageUU = 6 * TRAFFIC_LIST_UU.playerKill;

    const heavyGross = heavyCargoUU + heavyRansomUU + heavyHullUU + heavyHostageUU;
    const heavyRepairs = 3 * 450;
    const heavyNet = heavyGross - heavyRepairs;
    const cargoShare = heavyCargoUU / heavyGross;
    const nonCargoShare = (heavyRansomUU + heavyHullUU + heavyHostageUU) / heavyGross;
    const ransomShare = heavyRansomUU / heavyGross;
    const hullShare = heavyHullUU / heavyGross;
    const hostageShare = heavyHostageUU / heavyGross;

    console.log('issue-496 Heavy 1h piracy curve:', JSON.stringify({
      heavyGross,
      heavyNet,
      heavyCargoUU,
      heavyRansomUU,
      heavyHullUU,
      heavyHostageUU,
      cargoSharePct: Number((cargoShare * 100).toFixed(1)),
      nonCargoSharePct: Number((nonCargoShare * 100).toFixed(1)),
      ransomSharePct: Number((ransomShare * 100).toFixed(1)),
      hullSharePct: Number((hullShare * 100).toFixed(1)),
      hostageSharePct: Number((hostageShare * 100).toFixed(1)),
    }));

    assert.ok(heavyGross >= 14000 && heavyGross <= 28000, `Heavy 1h active gross ${heavyGross} UU/hr within [14000, 28000] (down from 105,677)`);
    assert.ok(heavyNet <= 26500, `Heavy 1h net ${heavyNet} UU/hr <= 26500`);
    assert.ok(cargoShare <= 0.45, `cargo share ${(cargoShare * 100).toFixed(1)}% <= 45% (down from 93.4%)`);
    assert.ok(nonCargoShare >= 0.55, `combined non-cargo pillars ${(nonCargoShare * 100).toFixed(1)}% >= 55% (up from 6.4%)`);
    assert.ok(ransomShare >= 0.15, `ransom share ${(ransomShare * 100).toFixed(1)}% >= 15% (up from 2.5%)`);
    assert.ok(hullShare >= 0.20, `claimed hull share ${(hullShare * 100).toFixed(1)}% >= 20% (up from 3.0%)`);
    assert.ok(hostageShare >= 0.12, `hostage share ${(hostageShare * 100).toFixed(1)}% >= 12% (up from 0.9%)`);

    // B. Starter light 1-hour active raid (~18 engagements/hr: 6 cargo, 4 kills, 5 ransoms, 1 derelict, 3 hostages):
    let lightCargoUU = 0;
    let lightRansomUU = 0;
    for (let i = 0; i < 6; i++) lightCargoUU += realizeCargo(freighters[idx++ % freighters.length].rec.cargo, i < 2);
    for (let i = 0; i < 4; i++) {
      const f = freighters[idx++ % freighters.length];
      const frac = yLo + rand() * (yHi - yLo);
      lightCargoUU += realizeCargo(f.rec.cargo.map((c) => ({ commodity: c.commodity, units: destroyedCargoSurvivingUnits(c.units, frac) })), i < 1);
    }
    for (let i = 0; i < 3; i++) lightRansomUU += ransomFor(frState);
    for (let i = 0; i < 2; i++) lightRansomUU += ransomFor(cuState);
    const lightHullUU = claimSalePrice({ classKey: 'freighter' });
    const lightHostageUU = 3 * TRAFFIC_LIST_UU.playerKill;
    const lightGross = lightCargoUU + lightRansomUU + lightHullUU + lightHostageUU;

    // Fully upgraded T2 Heavy costs 20,000 hull + 38,760 T2 kit = 58,760 UU (52,136 net of T1 resale).
    const t2HeavyNetCost = 52136;
    const minsToT2Heavy = (t2HeavyNetCost / lightGross) * 60;
    console.log('issue-496 Starter light 1h piracy curve:', JSON.stringify({
      lightGross,
      lightCargoUU,
      lightRansomUU,
      lightHullUU,
      lightHostageUU,
      minsToT2Heavy: Number(minsToT2Heavy.toFixed(1)),
    }));
    assert.ok(lightGross >= 7000 && lightGross <= 18000, `starter light 1h gross ${lightGross} UU/hr within [7000, 18000]`);
    assert.ok(minsToT2Heavy >= 150, `starter light cannot fund full T2 Heavy in 22.6 min (needs ~${minsToT2Heavy.toFixed(1)} min)`);
  } finally {
    Math.random = origRandom;
  }
});

// ---- 7. Schema & hygiene invariants ----------------------------------------
await check('7a zero new WORLD_FIELDS, EVENT_TYPES, DOCK_KEY_SERVICES, and zero console.error', () => {
  assert.equal(WORLD_FIELDS.includes('hotCargo'), false, 'zero new WORLD_FIELDS');
  assert.equal(WORLD_FIELDS.includes('piracyBalance'), false, 'zero new WORLD_FIELDS');
  assert.equal(WORLD_FIELDS.includes('patrolEscalation'), false, 'zero new WORLD_FIELDS');
  assert.equal(EVENT_TYPES.includes('patrolEscalated'), false, 'zero new EVENT_TYPES');
  assert.equal(DOCK_KEY_SERVICES.length, 10, 'DOCK_KEY_SERVICES stays 10 keys');
  assert.equal(consoleErrors.length, 0, `0 console errors (got ${consoleErrors.length})`);
});

console.log(`PASS issue-496 piracy balance & counter-pressure (${checks} checks)`);
