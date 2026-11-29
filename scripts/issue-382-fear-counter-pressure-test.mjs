/**
 * Issue #382 — Fear counter-pressure: non-lethal piracy extortion costs faction
 * standing, lawful patrols hunt the player at fear >= ECON.fear.lawfulClosesAt
 * (50), and lawful patrols never surrender or pay ransom to piracy.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-382-fear-counter-pressure-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { ECON, applyHit } from '../src/game/state.js';
import { EXTORTION_STANDING_DELTA, applyExtortionStanding } from '../src/game/kill-standing.js';
import { mayHuntPlayer, canDemandTerms } from '../src/systems/npc.js';
import { standingLiveNotes } from '../src/systems/station.js';
import { scareDamageTotal, recordScareDamage } from '../src/game/first-scare.js';

let checks = 0;
const check = async (label, fn) => {
  await fn();
  checks++;
  console.log('PASS', label);
};

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();

for (const el of [...dom.walkDom(document.body)]) {
  if (el.dataset?.titleAction === 'new') { el.click(); break; }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.docked = false;
ctx.agent.optIn = true;

const DT = 1 / 60;
const ENCOUNTER = systems.filter(([n]) => ['npc', 'hail', 'world', 'station'].includes(n));

function step(frames = 1, sel = ENCOUNTER) {
  for (let i = 0; i < frames; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, sys] of sel) sys.update?.(DT, ctx);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function clearShips() {
  for (const live of [...ctx.ships]) binds.removeLiveShip(ctx, live);
  ctx.ships.length = 0;
}

clearShips();
ctx.ship.object.position.set(6000, 6000, 6000);
ctx.ship.object.quaternion.identity();

let seq = 0;
async function spawnShip({ name, faction, role, classKey = 'freighter', dist = 220, resolve = 25, cargo }) {
  seq++;
  await binds.primeShipAsset(faction, classKey, role);
  const rec = {
    id: `rec-382-${seq}`,
    name,
    faction,
    role,
    classKey,
    resolve,
    personality: 0,
    system: ctx.world.currentSystem,
    state: 'enroute',
    cargo: cargo ?? [{ commodity: 'provisions', units: 6 }],
  };
  const pos = new THREE.Vector3(6000, 6000 + dist, 6000);
  const live = binds.spawnLiveShip(ctx, rec, pos);
  live.ai.demandSent = true;
  if (!ctx.ships.includes(live)) ctx.ships.push(live);
  return live;
}

// ---------------------------------------------------------------------------
// 1. Non-lethal extortion standing penalty (demandRansom & demandCargo)
// ---------------------------------------------------------------------------
await check('1a demandRansom on a Freehold trader docks Freehold standing by EXTORTION_STANDING_DELTA (-3)', async () => {
  clearShips();
  ctx.world.currentSystem = 'freehold';
  ctx.world.reputation = { freehold: 5, veridian: 0, redledger: 0 };
  ctx.world.fear = 15;
  assert.equal(EXTORTION_STANDING_DELTA, -3, 'extortion delta is -3');

  const trader = await spawnShip({
    name: 'Compact Hauler',
    faction: 'freehold',
    role: 'trader',
    classKey: 'freighter',
    resolve: 25,
  });
  ctx.targets.current = trader;
  ctx.input.hailPressed = true;
  step(1);
  ctx.input.hailPressed = false;

  const card = ctx.hailApi.peek();
  assert.equal(card.open, true, 'terms card opened on bargaining trader');
  assert.ok(card.intents.includes('demandRansom'), 'card offers demandRansom');

  const creditsBefore = ctx.world.credits;
  const fearBefore = ctx.world.fear;
  const token = ctx.hailApi.resolve('demandRansom', card.conversationId);
  assert.equal(token, '');
  assert.ok(ctx.world.credits > creditsBefore, 'ransom paid credits');
  assert.equal(ctx.world.fear, fearBefore + ECON.fear.ransom, 'ransom bumped fear +3');
  assert.equal(ctx.world.reputation.freehold, 5 + EXTORTION_STANDING_DELTA, 'Freehold standing dropped by 3 (5 -> 2)');
  assert.equal(ctx.world.reputation.veridian, 0, 'other factions untouched');
});

await check('1b demandCargo on a Veridian trader docks Veridian standing by EXTORTION_STANDING_DELTA (-3)', async () => {
  clearShips();
  ctx.world.currentSystem = 'veridian';
  ctx.world.reputation = { freehold: 2, veridian: -9, redledger: 0 };
  ctx.world.fear = 20;

  const trader = await spawnShip({
    name: 'Combine Carrier',
    faction: 'veridian',
    role: 'trader',
    classKey: 'freighter',
    resolve: 25,
    cargo: [{ commodity: 'provisions', units: 4 }],
  });
  ctx.targets.current = trader;
  ctx.input.hailPressed = true;
  step(1);
  ctx.input.hailPressed = false;

  const card = ctx.hailApi.peek();
  assert.equal(card.open, true, 'terms card opened on Veridian trader');
  assert.ok(card.intents.includes('demandCargo'), 'card offers demandCargo');

  const token = ctx.hailApi.resolve('demandCargo', card.conversationId);
  assert.equal(token, '');
  assert.equal(ctx.world.reputation.veridian, -9 + EXTORTION_STANDING_DELTA, 'Veridian standing dropped into hostile band (-9 -> -12)');
});

await check('1c extorting pirates, aces, independent ships, or salvaging a disabled wreck applies 0 standing delta', async () => {
  clearShips();
  ctx.world.reputation = { freehold: 4, veridian: 4, redledger: 4 };

  const pirate = await spawnShip({
    name: 'Red Reaver',
    faction: 'redledger',
    role: 'pirate',
    classKey: 'cutter',
    resolve: 25,
  });
  assert.equal(applyExtortionStanding(ctx, pirate).ok, false, 'pirate role is exempt');
  assert.equal(ctx.world.reputation.redledger, 4);

  const indy = await spawnShip({
    name: 'Free Hauler',
    faction: 'independent',
    role: 'trader',
    classKey: 'freighter',
    resolve: 25,
  });
  assert.equal(applyExtortionStanding(ctx, indy).ok, false, 'independent faction is exempt');

  const protoRes = applyExtortionStanding(ctx, {
    record: { role: 'trader', faction: '__proto__', classKey: 'freighter' },
    state: { destroyed: false, faction: '__proto__', classKey: 'freighter' },
  });
  assert.equal(protoRes.ok, false, 'reserved key fails closed');

  // Salvage demandCargo on a disabled hull does not penalize standing twice.
  const wreck = await spawnShip({
    name: 'Disabled Freighter',
    faction: 'freehold',
    role: 'trader',
    classKey: 'freighter',
    resolve: 25,
    cargo: [{ commodity: 'provisions', units: 4 }],
  });
  wreck.state.disabled = true;
  ctx.targets.current = wreck;
  ctx.input.hailPressed = true;
  step(1);
  ctx.input.hailPressed = false;
  const salvageCard = ctx.hailApi.peek();
  assert.equal(salvageCard.open, true);
  assert.equal(salvageCard.kind, 'salvage');
  ctx.hailApi.resolve('demandCargo', salvageCard.conversationId);
  assert.equal(ctx.world.reputation.freehold, 4, 'salvaging a disabled wreck leaves standing unchanged');
});

// ---------------------------------------------------------------------------
// 2. Lawful patrol hostility at high fear (ECON.fear.lawfulClosesAt = 50)
// ---------------------------------------------------------------------------
await check('2a lawful local patrols hunt the player when fear >= ECON.fear.lawfulClosesAt (50) even with positive standing', async () => {
  clearShips();
  ctx.world.currentSystem = 'freehold';
  ctx.world.reputation = { freehold: 10, veridian: 0 };
  const patrol = await spawnShip({
    name: 'Worn Oath',
    faction: 'freehold',
    role: 'patrol',
    classKey: 'heavy',
    resolve: 75,
  });

  ctx.world.fear = ECON.fear.lawfulClosesAt - 1; // 49
  assert.equal(mayHuntPlayer(ctx, patrol), false, 'at fear 49 and standing +10, unscratched patrol does not hunt');

  ctx.world.fear = ECON.fear.lawfulClosesAt; // 50
  assert.equal(mayHuntPlayer(ctx, patrol), true, 'at fear 50 (lawfulClosesAt), local lawful patrol hunts player');

  ctx.world.fear = 100;
  assert.equal(mayHuntPlayer(ctx, patrol), true, 'at fear 100, local lawful patrol hunts player');

  // Foreign law (#125) still holds: a Veridian patrol in Freehold space does not enforce law on fear alone
  const foreignPatrol = await spawnShip({
    name: 'Foreign Watch',
    faction: 'veridian',
    role: 'patrol',
    classKey: 'heavy',
    resolve: 75,
  });
  assert.equal(mayHuntPlayer(ctx, foreignPatrol), false, 'foreign patrol in Freehold does not hunt unscratched');

  // Unlawful/claimless patrol flags (redledger, hollow, independent) do not hunt on lawfulClosesAt
  ctx.world.currentSystem = 'redmarch';
  const ledgerPatrol = await spawnShip({
    name: 'Ledger Guard',
    faction: 'redledger',
    role: 'patrol',
    classKey: 'heavy',
    resolve: 75,
  });
  assert.equal(mayHuntPlayer(ctx, ledgerPatrol), false, 'Red Ledger patrol does not enforce lawfulClosesAt');
});

// ---------------------------------------------------------------------------
// 3. Lawful patrols never surrender or pay ransom to piracy
// ---------------------------------------------------------------------------
await check('3a lawful patrol attacked at fear 100 stays at resolve >= 40 (shaken), never opens bargaining card, and refuses canDemandTerms', async () => {
  clearShips();
  ctx.world.currentSystem = 'freehold';
  ctx.world.fear = 100;
  ctx.world.reputation = { freehold: 0 };

  const patrol = await spawnShip({
    name: 'Silver Oath',
    faction: 'freehold',
    role: 'patrol',
    classKey: 'heavy',
    resolve: 75,
    cargo: [],
  });

  // Inflict repeated player hits down to 20% hull (just above 15% disabled threshold)
  for (let i = 0; i < 15; i++) {
    const before = scareDamageTotal(patrol.state);
    applyHit(patrol.state, { damage: 18, family: 'cannon', facet: 'fore', now: ctx.world.time });
    if (patrol.state.hull / patrol.state.hullMax < 0.2) {
      patrol.state.hull = patrol.state.hullMax * 0.2;
      patrol.state.disabled = false;
    }
    recordScareDamage(patrol, true, before, ctx.world.time);
    patrol.ai.lastAttacker = 'player';
    patrol.state.lastCombatAt = ctx.world.time;
    patrol.ai.resolveAt = 0;
    step(60);
  }

  assert.ok(patrol.state.resolve >= 40, 'patrol resolve is floored at 40 (shaken): got ' + patrol.state.resolve);
  assert.notEqual(patrol.ai.band, 'bargaining', 'patrol never enters bargaining');
  assert.notEqual(patrol.ai.band, 'capitulate', 'patrol never enters capitulate');
  assert.equal(patrol.state.surrendered, false, 'patrol never surrenders');
  assert.equal(ctx.hailApi.peek().open, false, 'no surrender hail card opened by patrol');
  assert.equal(canDemandTerms(ctx, patrol), false, 'canDemandTerms refuses lawful patrol even if resolve were forced');

  // Even if resolve is artificially stamped to 25, canDemandTerms still refuses a lawful patrol
  patrol.state.resolve = 25;
  assert.equal(canDemandTerms(ctx, patrol), false, 'canDemandTerms refuses lawful patrol at resolve 25');
});

await check('3b bound war-contract quarry patrol retains siege erosion to capitulate (#325/#366 compatibility)', async () => {
  clearShips();
  ctx.world.currentSystem = 'freehold';
  ctx.world.fear = 0;

  const quarry = await spawnShip({
    name: 'Bound War Patrol',
    faction: 'veridian',
    role: 'patrol',
    classKey: 'heavy',
    resolve: 45,
  });
  ctx.world.jobs = [{
    id: 'war-freehold-0',
    kind: 'war',
    state: 'accepted',
    originSystem: 'freehold',
    destSystem: 'veridian',
    recordId: quarry.record.id,
    target: quarry.record.name,
  }];

  quarry.state.screen = 0;
  quarry.state.shell = 0;
  quarry.state.hull = quarry.state.hullMax * 0.25;
  const before = scareDamageTotal(quarry.state);
  applyHit(quarry.state, { damage: 4, family: 'cannon', facet: 'fore', now: ctx.world.time });
  recordScareDamage(quarry, true, before, ctx.world.time);
  quarry.ai.lastAttacker = 'player';
  quarry.state.lastCombatAt = ctx.world.time;
  quarry.ai.resolveAt = 0;
  step(60);

  assert.ok(quarry.state.resolve < 40, 'bound war-contract quarry can drop below 40 for siege erosion: got ' + quarry.state.resolve);
  assert.equal(canDemandTerms(ctx, quarry), false, 'war quarry still refuses piracy ransom terms');
  ctx.world.jobs = [];
});

// ---------------------------------------------------------------------------
// 4. Station Standing live notes surface lawfulClosesAt
// ---------------------------------------------------------------------------
await check('4a standingLiveNotes surfaces the lawfulClosesAt patrol hunt threshold', () => {
  const notes = standingLiveNotes();
  assert.ok(
    notes.some((n) => n.includes(`fear ${ECON.fear.lawfulClosesAt}`)),
    'standingLiveNotes names fear ' + ECON.fear.lawfulClosesAt,
  );
});

clearShips();
console.log(`issue-382: ${checks} checks passed`);
