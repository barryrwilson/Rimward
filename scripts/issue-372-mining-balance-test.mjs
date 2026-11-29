/**
 * Issue #372 — Balance uncontracted rawOre mining fallback income vs career job
 * pay. In the #333 salvager playtest at Veridian Spire (field.oreMult 1.5), one
 * uncontracted automine pass on rock id 89 (seeded 18 rawOre) yielded 18 pods
 * (plus 2 nearby pods = 20 rawOre) and sold for +2,120 UU (106 UU/unit), 5–7×
 * a career job payout (recovery 300–450 UU, patrol 300 UU, ferry 350 UU).
 *
 * When the player mines hardness-1 rawOre with no accepted rawOre mining
 * contract in the current system, each extracted pod drains
 * MINING_FALLBACK.uncontractedRawOreDeplete (4) units of rock ore capacity
 * (clamped to remaining rock.ore), yielding ceil(seedOre / 4) pods per rock:
 *   - Veridian Spire rock id 89 (seedOre 18): 5 pods -> 530 UU at 106 UU/unit
 *   - Veridian Spire rawOre field (seedOre 6..18): 2..5 pods -> 212..530 UU
 *   - Freehold Landing rawOre field (seedOre 4..12): 1..3 pods -> 133..399 UU
 *
 * An active (accepted) rawOre mining contract in the current system, any
 * livingRock or exotic ore (hardness >= 2), or an NPC / untagged internal
 * mineHit continues to drain rock ore capacity 1:1. Asteroid RNG draw counts
 * and seeded field tuples stay byte-identical.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-372-mining-balance-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import {
  SYSTEMS,
  COMMODITIES,
  ORE_TYPES,
  MINING_LASERS,
  MINING_FALLBACK,
  createShipState,
} from '../src/game/state.js';
import { initAsteroids } from '../src/systems/asteroids.js';
import { initCombat } from '../src/systems/combat.js';
import { initPods } from '../src/game/pods.js';
import { addCargo } from '../src/systems/station.js';
import { tickPrices, applyEventPressure } from '../src/game/market.js';
import { initAgentApi } from '../src/systems/agent-api.js';

const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(' '));
  origConsoleError(...args);
};

seedBootRandom(372);
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];

for (const n of dom.walkDom(document.body)) {
  if (n.dataset?.titleAction === 'new') {
    n.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
initAgentApi(ctx);
const api = window.rimward;
const act = (name, args = {}) => api.act({ v: 2, name, args });

let checks = 0;
const check = (label, fn) => {
  fn();
  checks++;
  console.log('PASS', label);
};

function scopedMiningCtx(systemId) {
  const sceneS = new THREE.Scene();
  const cameraS = new THREE.PerspectiveCamera(70, 1280 / 720, 0.1, 20000);
  const rendererS = {
    domElement: { style: {} },
    setSize() {},
    setPixelRatio() {},
    setAnimationLoop() {},
    render() {},
  };
  const ctxS = createCtx({ scene: sceneS, camera: cameraS, renderer: rendererS });
  ctxS.systems = SYSTEMS;
  ctxS.world.currentSystem = systemId;
  ctxS.world.time = 0;
  ctxS.settings.reducedMotion = true;
  ctxS.player = createShipState('light');
  ctxS.ship.object = new THREE.Object3D();
  ctxS.scene.add(ctxS.ship.object);
  ctxS.world.miningLaser = 0;
  const astS = initAsteroids(ctxS);
  const combatS = initCombat(ctxS);
  initPods(ctxS);
  return { ctxS, astS, combatS };
}

function stepExtraction(ctxS, astS, asteroidId, actor = 'player', frames = 10, dt = 0.1, extractPerSec = 50, laserTier = 1) {
  for (let i = 0; i < frames; i++) {
    ctxS.lastEvents = [{
      type: 'mineHit',
      asteroidId,
      actor,
      point: ctxS.asteroids.list[asteroidId]?.position ?? null,
      laserTier,
      extractPerSec,
    }];
    astS.update(dt);
    ctxS.world.time += dt;
  }
}

function podUnitsOf(ctxS, commodity) {
  return ctxS.pods.reduce(
    (sum, p) =>
      sum +
      p.contents
        .filter((c) => c.commodity === commodity)
        .reduce((m, c) => m + c.units, 0),
    0,
  );
}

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

// ---- 1. Tuning contract & deterministic field seed preservation -------------
check('MINING_FALLBACK contract and Wave 51 / 69 Freehold first-8 tuples stay byte-identical', () => {
  assert.equal(MINING_FALLBACK.uncontractedRawOreDeplete, 4);
  assert.equal(MINING_FALLBACK.stockMaxLaserTier, 1);
  assert.equal(Object.isFrozen(MINING_FALLBACK), true);
  assert.equal(COMMODITIES.rawOre.base, 140);
  assert.equal(ORE_TYPES.rawOre.unitsMult, 1.0);
  assert.equal(MINING_LASERS[0].extractPerSec, 1.2);

  const { ctxS } = scopedMiningCtx('freehold');
  const first8 = ctxS.asteroids.list.slice(0, 8).map((e) => [e.oreKey, e.radius, e.ore]);
  assert.deepEqual(first8, [
    ['brineIce', 8.330197296655475, 8],
    ['livingRock', 6.9844691390487315, 5],
    ['slagIron', 3.7710742510987254, 11],
    ['livingRock', 4.248511092880373, 7],
    ['rawOre', 11.858896609068687, 11],
    ['slagIron', 5.547035800152279, 10],
    ['rawOre', 11.52513813834408, 4],
    ['slagIron', 3.4849928163142665, 9],
  ]);
});

// ---- 2. Exact #333 playtest scenario: Veridian rock id 89 + max rich rock ---
check('#333 scenario: Veridian rock id 89 (seeded 6 rawOre -> 2 pods = 212 UU) and richest Veridian rawOre rock (seeded 18 -> 5 pods = 530 UU) uncontracted', () => {
  const { ctxS, astS } = scopedMiningCtx('veridian');
  const rock89 = ctxS.asteroids.list[89];
  assert.ok(rock89, 'Veridian field has rock id 89');
  assert.equal(rock89.oreKey, 'rawOre', 'rock 89 is rawOre');
  assert.equal(rock89.ore, 6, 'rock 89 seeds with 6 ore capacity (4 * 1.5 oreMult)');

  let steps = 0;
  while (ctxS.asteroids.list[89].ore > 0 && steps < 40) {
    stepExtraction(ctxS, astS, 89, 'player', 1, 0.1, 12);
    steps++;
  }
  assert.equal(ctxS.asteroids.list[89].ore, 0, 'rock 89 mined to depleted');
  assert.equal(ctxS.world.fieldOre?.veridian?.['89'], 0, 'fieldOre records depletion');

  const rock89Pods = podUnitsOf(ctxS, 'rawOre');
  assert.equal(rock89Pods, Math.ceil(6 / MINING_FALLBACK.uncontractedRawOreDeplete));
  assert.equal(rock89Pods, 2, 'rock 89 yields 2 rawOre pods uncontracted (212 UU)');

  // Now mine the richest Veridian rawOre rock (seeded 18 rawOre = 12 * 1.5 oreMult)
  ctxS.pods.length = 0;
  const richRock = ctxS.asteroids.list.find((r) => r.oreKey === 'rawOre' && r.ore === 18);
  assert.ok(richRock, 'Veridian field has a max-capacity 18-unit rawOre rock');
  steps = 0;
  while (ctxS.asteroids.list[richRock.id].ore > 0 && steps < 40) {
    stepExtraction(ctxS, astS, richRock.id, 'player', 1, 0.1, 12);
    steps++;
  }
  assert.equal(ctxS.asteroids.list[richRock.id].ore, 0, 'rich rock mined to depleted');
  const richPods = podUnitsOf(ctxS, 'rawOre');
  assert.equal(richPods, Math.ceil(18 / MINING_FALLBACK.uncontractedRawOreDeplete));
  assert.equal(richPods, 5, 'max 18-unit Veridian rawOre rock yields 5 pods uncontracted');

  // Sell those 5 units at Veridian Spire market (106 UU/unit -> +530 UU)
  dockAt('veridian');
  ctx.world.credits = 8;
  ctx.world.marketSupply = {};
  ctx.cargo.length = 0;
  addCargo(ctx, 'rawOre', richPods);
  ctx.stationDesk.selectService('market');

  const res = act('trade', { commodity: 'rawOre', qty: richPods, side: 'sell' });
  assert.equal(res.ok, true, 'selling 5 rawOre at Veridian Spire succeeds');
  const payout = ctx.world.credits - 8;
  assert.equal(payout, 530, 'richest Veridian rawOre rock pass pays 530 UU (aligned with 300-450 UU career jobs, down from 2120 UU)');
});

// ---- 3. Full field uncontracted rawOre payout bounds across Freehold/Veridian
check('Uncontracted single-rock rawOre payouts stay bounded across Freehold (133..399 UU) and Veridian (212..530 UU)', () => {
  dockAt('freehold');
  ctx.world.marketSupply = {};
  const fhSellUnit = ctx.stationDesk.peekFillUnit('rawOre', false);
  assert.equal(fhSellUnit, 133, 'Freehold baseline rawOre sell fill is 133 UU');

  const { ctxS: fhCtx } = scopedMiningCtx('freehold');
  const fhRawRocks = fhCtx.asteroids.list.filter((r) => r.oreKey === 'rawOre');
  assert.ok(fhRawRocks.length > 0);
  for (const r of fhRawRocks) {
    const pods = Math.ceil(r.ore / MINING_FALLBACK.uncontractedRawOreDeplete);
    const rev = pods * fhSellUnit;
    assert.ok(pods >= 1 && pods <= 3, `Freehold rock ${r.id} pods=${pods} in 1..3`);
    assert.ok(rev >= 133 && rev <= 399, `Freehold rock ${r.id} rev=${rev} in 133..399 UU`);
  }

  dockAt('veridian');
  ctx.world.marketSupply = {};
  const vdSellUnit = ctx.stationDesk.peekFillUnit('rawOre', false);
  assert.equal(vdSellUnit, 106, 'Veridian baseline rawOre sell fill is 106 UU');

  const { ctxS: vdCtx } = scopedMiningCtx('veridian');
  const vdRawRocks = vdCtx.asteroids.list.filter((r) => r.oreKey === 'rawOre');
  assert.ok(vdRawRocks.length > 0);
  for (const r of vdRawRocks) {
    const pods = Math.ceil(r.ore / MINING_FALLBACK.uncontractedRawOreDeplete);
    const rev = pods * vdSellUnit;
    assert.ok(pods >= 2 && pods <= 5, `Veridian rock ${r.id} pods=${pods} in 2..5`);
    assert.ok(rev >= 212 && rev <= 530, `Veridian rock ${r.id} rev=${rev} in 212..530 UU`);
  }
});

// ---- 4. Accepted rawOre mining contract restores full 1:1 yield -------------
check('Accepted rawOre mining contract in current system extracts 1:1 without fallback penalty', () => {
  const { ctxS, astS } = scopedMiningCtx('veridian');
  ctxS.world.jobs = [{
    id: 'mine-veridian-0',
    kind: 'mining',
    slot: 0,
    originSystem: 'veridian',
    commodity: 'rawOre',
    title: 'Mine Raw ore',
    detail: 'Cut reachable Raw ore in this system and deliver 4 units at Veridian Spire.',
    reward: 627,
    need: 4,
    progress: 0,
    state: 'accepted',
    deadline: 600,
  }];

  const rock89 = ctxS.asteroids.list[89];
  assert.equal(rock89.ore, 6);
  let steps = 0;
  while (ctxS.asteroids.list[89].ore > 0 && steps < 40) {
    stepExtraction(ctxS, astS, 89, 'player', 1, 0.1, 12);
    steps++;
  }
  assert.equal(ctxS.asteroids.list[89].ore, 0);
  assert.equal(podUnitsOf(ctxS, 'rawOre'), 6, 'contracted rawOre rock 89 yields all 6 seeded units 1:1');
});

// ---- 5. Offered or foreign-system contract does NOT grant 1:1 yield ---------
check('Offered rawOre contract or accepted livingRock / foreign contract keeps uncontracted rawOre fallback rate', () => {
  const { ctxS, astS } = scopedMiningCtx('veridian');
  ctxS.world.jobs = [
    {
      id: 'mine-veridian-0',
      kind: 'mining',
      slot: 0,
      originSystem: 'veridian',
      commodity: 'rawOre',
      state: 'offered',
      need: 4,
    },
    {
      id: 'mine-veridian-1',
      kind: 'mining',
      slot: 1,
      originSystem: 'veridian',
      commodity: 'livingRock',
      state: 'accepted',
      need: 4,
    },
    {
      id: 'mine-freehold-0',
      kind: 'mining',
      slot: 0,
      originSystem: 'freehold',
      commodity: 'rawOre',
      state: 'accepted',
      need: 4,
    },
  ];

  let steps = 0;
  while (ctxS.asteroids.list[89].ore > 0 && steps < 40) {
    stepExtraction(ctxS, astS, 89, 'player', 1, 0.1, 12);
    steps++;
  }
  assert.equal(ctxS.asteroids.list[89].ore, 0);
  assert.equal(podUnitsOf(ctxS, 'rawOre'), 2, 'rock 89 still yields 2 pods when no accepted rawOre contract matches current system');
});

// ---- 6. Non-rawOre rocks and NPC / internal hits extract 1:1 ----------------
check('livingRock, exotic ores, and NPC/untagged mineHit events extract 1:1 even without a contract', () => {
  const { ctxS, astS } = scopedMiningCtx('freehold');
  // Rock 1 is livingRock (seeded 5), rock 0 is brineIce (seeded 8), rock 4 is rawOre (seeded 11)
  assert.equal(ctxS.asteroids.list[1].oreKey, 'livingRock');
  assert.equal(ctxS.asteroids.list[1].ore, 5);
  while (ctxS.asteroids.list[1].ore > 0) {
    stepExtraction(ctxS, astS, 1, 'player', 1, 0.1, 20);
  }
  assert.equal(podUnitsOf(ctxS, 'livingRock'), 5, 'livingRock extracts 1:1 uncontracted');

  assert.equal(ctxS.asteroids.list[0].oreKey, 'brineIce');
  assert.equal(ctxS.asteroids.list[0].ore, 8);
  while (ctxS.asteroids.list[0].ore > 0) {
    stepExtraction(ctxS, astS, 0, 'player', 1, 0.1, 20);
  }
  assert.equal(podUnitsOf(ctxS, 'brineIce'), 8, 'exotic brineIce extracts 1:1 uncontracted');

  // Rock 4 is rawOre (seeded 11); cut by NPC miner ('npc') drains 1:1
  assert.equal(ctxS.asteroids.list[4].oreKey, 'rawOre');
  assert.equal(ctxS.asteroids.list[4].ore, 11);
  while (ctxS.asteroids.list[4].ore > 0) {
    stepExtraction(ctxS, astS, 4, 'npc', 1, 0.1, 20);
  }
  assert.equal(podUnitsOf(ctxS, 'rawOre'), 11, 'NPC miner cut on rawOre extracts 1:1');

  // Rock 6 is rawOre (seeded 4); cut by player with upgraded Mk II+ laser (tier 2) drains 1:1
  ctxS.pods.length = 0;
  assert.equal(ctxS.asteroids.list[6].oreKey, 'rawOre');
  assert.equal(ctxS.asteroids.list[6].ore, 4);
  while (ctxS.asteroids.list[6].ore > 0) {
    stepExtraction(ctxS, astS, 6, 'player', 1, 0.1, 20, 2);
  }
  assert.equal(podUnitsOf(ctxS, 'rawOre'), 4, 'Upgraded Mk II+ cutting head (tier >= 2) extracts rawOre 1:1');
});

assert.equal(consoleErrors.length, 0, 'zero console.error calls');
console.log(`ISSUE-372 MINING BALANCE PASS (${checks} checks)`);
