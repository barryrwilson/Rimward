/**
 * Issue #488 — automatic combat capitulation of accepted lawful kill-contract
 * quarries (hunt, bounty, war) does not increment pirate fear.
 *
 * Post-#382, ECON.fear.lawfulClosesAt (50) makes lawful patrols hunt the player
 * and closes lawful docks, and ACES.hunter.fearThreshold (25) spawns Sister
 * Vane. Previously, npc.js capitulate() unconditionally applied +2 Fear on any
 * player-caused automatic combat break, pushing pure lawful Hunters toward
 * outlaw lockouts even when taking zero pirate actions.
 *
 * This suite pins:
 *  1. capitulationBumpsFear pure predicate & fail-closed edge cases (0 RNG).
 *  2. Real-system updateResolve -> capitulate -> handleDestroyed on an accepted
 *     Freehold Hunt quarry keeps fear === 0 (while emitting npcSurrendered
 *     with causer === 'player' and paying the hunt).
 *  3. Pure lawful Hunter breaking & killing 26 consecutive accepted hunt
 *     quarries stays at fear === 0, never spawns Sister Vane (25), and never
 *     triggers lawful patrol hostility (50).
 *  4. Real-system accepted bounty-pirate-* and accepted war quarries also add
 *     0 fear on automatic combat capitulation.
 *  5. Unbound pirates and offered-only (unaccepted) hunt quarries still add
 *     +ECON.fear.capitulation (+2) on player-caused automatic capitulation,
 *     while NPC-caused breaks (#99) still add 0.
 *  6. Deliberate extortion via hail.js (demandCargo on a bound hunt quarry
 *     [#284] and demandRansom [#382]) still raises fear as before, while
 *     choosing keepFiring on a bound hunt quarry's surrender hail leaves
 *     fear === 0 through capitulation and kill.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-488-lawful-capitulation-fear-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { ECON, ACES, applyHit } from '../src/game/state.js';
import { capitulationBumpsFear, mayHuntPlayer } from '../src/systems/npc.js';
import { scareDamageTotal, recordScareDamage } from '../src/game/first-scare.js';

let checks = 0;
const check = async (label, fn) => {
  await fn();
  checks++;
  console.log('PASS', label);
};

// ---------------------------------------------------------------------------
// 1. Pure predicate & fail-closed pins (zero RNG)
// ---------------------------------------------------------------------------
await check('1a capitulationBumpsFear exempts accepted hunt/bounty/war and fails closed with 0 RNG', () => {
  const realRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return 0.5; };
  try {
    const rec = { id: 'pir-1', name: 'Red Marlow', role: 'pirate' };
    const live = { id: 'pir-1', record: rec };

    // Non-player causers & malformed live inputs never bump fear.
    assert.equal(capitulationBumpsFear({ world: { jobs: [] } }, live, 'world'), false);
    assert.equal(capitulationBumpsFear({ world: { jobs: [] } }, live, 'npc'), false);
    assert.equal(capitulationBumpsFear({ world: { jobs: [] } }, live, null), false);
    assert.equal(capitulationBumpsFear({ world: { jobs: [] } }, live, undefined), false);
    assert.equal(capitulationBumpsFear({ world: { jobs: [] } }, null, 'player'), false);
    assert.equal(capitulationBumpsFear({ world: { jobs: [] } }, 'bad', 'player'), false);

    // Unbound / missing jobs / missing record fail closed to true (bystander bumps fear).
    assert.equal(capitulationBumpsFear({}, live, 'player'), true);
    assert.equal(capitulationBumpsFear({ world: { jobs: [] } }, live, 'player'), true);
    assert.equal(capitulationBumpsFear({ world: { jobs: [] } }, { record: null }, 'player'), true);
    assert.equal(capitulationBumpsFear({ world: { jobs: 'bad' } }, live, 'player'), true);

    // Prototype-polluting record ids/names fail closed cleanly.
    assert.equal(
      capitulationBumpsFear({ world: { jobs: [] } }, { record: { id: '__proto__', name: 'constructor' } }, 'player'),
      true,
    );

    // Accepted kill contracts exempt automatic capitulation fear.
    assert.equal(
      capitulationBumpsFear({ world: { jobs: [{ kind: 'hunt', state: 'accepted', recordId: 'pir-1' }] } }, live, 'player'),
      false,
      'accepted hunt exempt',
    );
    assert.equal(
      capitulationBumpsFear({ world: { jobs: [{ kind: 'bounty', state: 'accepted', id: 'bounty-pirate-red-marlow', target: 'Red Marlow' }] } }, live, 'player'),
      false,
      'accepted pirate bounty exempt',
    );
    assert.equal(
      capitulationBumpsFear({ world: { jobs: [{ kind: 'bounty', state: 'accepted', id: 'bounty-ace', target: 'Carver Illyx' }] } }, { record: { id: 'ace-1', name: 'Carver Illyx' } }, 'player'),
      false,
      'accepted ace bounty exempt',
    );
    assert.equal(
      capitulationBumpsFear({ world: { jobs: [{ kind: 'war', state: 'accepted', recordId: 'pat-1' }] } }, { record: { id: 'pat-1', name: 'Silver Oath' } }, 'player'),
      false,
      'accepted war exempt',
    );

    // Offered / failed / expired / completed / mismatched contracts do NOT exempt.
    for (const st of ['offered', 'failed', 'expired', 'completed']) {
      assert.equal(
        capitulationBumpsFear({ world: { jobs: [{ kind: 'hunt', state: st, recordId: 'pir-1' }] } }, live, 'player'),
        true,
        `hunt state=${st} is not exempt`,
      );
      assert.equal(
        capitulationBumpsFear({ world: { jobs: [{ kind: 'bounty', state: st, target: 'Red Marlow' }] } }, live, 'player'),
        true,
        `bounty state=${st} is not exempt`,
      );
      assert.equal(
        capitulationBumpsFear({ world: { jobs: [{ kind: 'war', state: st, recordId: 'pir-1' }] } }, live, 'player'),
        true,
        `war state=${st} is not exempt`,
      );
    }
    assert.equal(
      capitulationBumpsFear({ world: { jobs: [{ kind: 'hunt', state: 'accepted', recordId: 'other-id' }] } }, live, 'player'),
      true,
      'other hunt recordId not exempt',
    );
    assert.equal(
      capitulationBumpsFear({ world: { jobs: [{ kind: 'bounty', state: 'accepted', target: 'Other Reaver' }] } }, live, 'player'),
      true,
      'other bounty target not exempt',
    );
    assert.equal(rngCalls, 0, '0 Math.random() calls in capitulationBumpsFear');
  } finally {
    Math.random = realRandom;
  }
});

// ---------------------------------------------------------------------------
// Real-system harness
// ---------------------------------------------------------------------------
seedBootRandom();
const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];

for (const el of [...dom.walkDom(document.body)]) {
  if (el.dataset?.titleAction === 'new') { el.click(); break; }
}
// Digit1 = greenhand origin (fear: 0, all standings 0 Stranger).
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;

const DT = 1 / 60;
const ENCOUNTER = systems.filter(([n]) => ['npc', 'hail', 'world', 'station', 'bio'].includes(n));
const eventLog = [];

function step(frames = 1, sel = ENCOUNTER) {
  for (let i = 0; i < frames; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, sys] of sel) sys.update?.(DT, ctx);
    for (const ev of ctx.events) eventLog.push(ev);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function clearShips() {
  for (const live of [...ctx.ships]) binds.removeLiveShip(ctx, live);
  ctx.ships.length = 0;
}

function dockAt(sysId) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.world.currentSystem = sysId;
  ctx.lastEvents = [{ type: 'systemLoaded', to: sysId }];
  world.update(0);
  const p = ctx.systems[sysId].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  station.update(DT); ctx.lastEvents = ctx.events; ctx.events = [];
  station.update(DT); ctx.lastEvents = ctx.events; ctx.events = [];
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

function undockClear() {
  for (let i = 0; i < 20 && ctx.flags.docked; i++) {
    ctx.stationDesk.undock();
    if (!ctx.flags.docked) break;
    step(30);
  }
  assert.equal(ctx.flags.docked, false, 'undocked');
  clearShips();
  ctx.ship.object.position.set(6000, 6000, 6000);
  ctx.ship.object.quaternion.identity();
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.player.hull = ctx.player.hullMax;
  ctx.player.screen = ctx.player.screenMax;
  ctx.player.shell = ctx.player.shellMax;
}

/**
 * Drive a live hull naturally through updateResolve() -> capitulate() via real
 * player combat hits (using keepFiring whenever a bargaining hail card opens,
 * matching a pure lawful Hunter who refuses to extort their quarry).
 */
function driveToAutoCapitulate(live, { causer = 'player', chooseKeepFiring = true } = {}) {
  const startLog = eventLog.length;
  live.state.screen = 0;
  live.state.shell = 0;
  // Bring hull low enough to cross resolve < 20 (capitulate) without killing.
  live.state.hull = Math.max(2, live.state.hullMax * 0.22);
  live.state.engine = Math.max(1, live.state.engineMax * 0.2);
  live.state.personality = -15;
  live.ai.demandSent = true;
  live.ai.calmUntil = 0;

  for (let round = 0; round < 20 && !live.state.surrendered; round++) {
    const before = scareDamageTotal(live.state);
    applyHit(live.state, { damage: 0.2, family: 'cannon', facet: 'fore', now: ctx.world.time });
    if (live.state.hull < 2) live.state.hull = 2;
    live.state.disabled = false;
    live.state.destroyed = false;
    if (causer === 'player') {
      recordScareDamage(live, true, before, ctx.world.time);
      live.ai.lastAttacker = 'player';
      live.state.lastAttacker = 'player';
    } else {
      recordScareDamage(live, false, before, ctx.world.time);
      live.ai.lastAttacker = 'npc';
      live.state.lastAttacker = 'npc';
    }
    live.state.lastCombatAt = ctx.world.time;
    live.ai.resolveAt = 0;
    step(2);

    const card = ctx.hailApi.peek();
    if (chooseKeepFiring && card.open && card.ship === live && card.intents.includes('keepFiring')) {
      const res = ctx.hailApi.resolve('keepFiring', card.conversationId);
      assert.equal(res, '', 'keepFiring resolved cleanly');
      step(2);
    }
  }
  return eventLog.slice(startLog);
}

function finishHullAsPlayer(live) {
  live.ai.lastAttacker = 'player';
  live.state.lastAttacker = 'player';
  ctx.emit('npcHit', { ship: live, damage: live.state.hull });
  live.state.destroyed = true;
  ctx.emit('npcDestroyed', { ship: live });
  step(4);
}

// ---------------------------------------------------------------------------
// 2. Pure lawful Hunter breaking & killing an accepted Freehold Hunt quarry
// ---------------------------------------------------------------------------
await check('2a accepted Hunt quarry auto-capitulation + keepFiring + witnessed kill leaves fear === 0 and pays bounty', async () => {
  dockAt('freehold');
  ctx.world.fear = 0;
  ctx.stationDesk.selectService('jobs');
  step(2);

  const offered = ctx.world.jobs.find((j) => j && j.kind === 'hunt' && j.originSystem === 'freehold' && j.state === 'offered');
  assert.ok(offered, 'Freehold offers a hunt contract');
  const accept = ctx.stationDesk.acceptJob({ id: offered.id });
  assert.equal(accept.ok, true, `accepted hunt ${offered.id}`);

  const bank = ctx.world.recordBanks.freehold ?? ctx.world.records ?? [];
  const rec = bank.find((r) => r && r.id === offered.recordId);
  assert.ok(rec, 'bound hunt record exists');

  undockClear();
  await binds.primeShipAsset(rec.faction, rec.classKey, rec.role);
  const live = binds.spawnLiveShip(ctx, rec, new THREE.Vector3(6000, 6000, 5780));
  assert.ok(live, 'bound hunt quarry instantiated');
  if (!ctx.ships.includes(live)) ctx.ships.push(live);

  const creditsBefore = ctx.world.credits;
  const events = driveToAutoCapitulate(live, { causer: 'player', chooseKeepFiring: true });
  assert.equal(live.state.surrendered, true, 'quarry reached automatic capitulation');
  assert.equal(live.ai.surrenderDone, true, 'surrenderDone set');
  const surEv = events.find((e) => e.type === 'npcSurrendered' && e.ship === live);
  assert.ok(surEv && surEv.causer === 'player', 'npcSurrendered receipt emitted with causer === player');
  assert.equal(
    events.some((e) => e.type === 'fearChanged'),
    false,
    'no fearChanged event emitted on lawful hunt capitulation',
  );
  assert.equal(ctx.world.fear, 0, 'fear remains 0 after lawful hunt automatic capitulation');

  finishHullAsPlayer(live);
  assert.equal(ctx.world.fear, 0, 'fear remains 0 after finishing surrendered hunt quarry');
  assert.equal(rec.state, 'dead', 'quarry settled dead');

  // Settle hunt bounty through the delivery tick.
  let paid = false;
  for (let i = 0; i < 60 && !paid; i++) {
    step(30);
    paid = ctx.world.credits >= creditsBefore + offered.payQuoted;
  }
  assert.equal(ctx.world.credits, creditsBefore + offered.payQuoted, `exact hunt bounty paid (+${offered.payQuoted} UU)`);
  assert.equal(ctx.world.fear, 0, 'fear remains 0 after hunt payout');
  assert.ok(!ctx.world.aceRivalry?.hunterSpawned, 'Sister Vane did not spawn');
});

// ---------------------------------------------------------------------------
// 3. Pure lawful Hunter completing 26 consecutive hunt capitulations stays fear === 0
// ---------------------------------------------------------------------------
await check('3a 26 consecutive lawful hunt auto-capitulations keep fear === 0 (no Sister Vane at 25, no lawful lockout at 50)', async () => {
  undockClear();
  ctx.world.fear = 0;
  ctx.world.reputation = { freehold: 10, veridian: 0, redledger: 0 };
  if (ctx.world.aceRivalry) ctx.world.aceRivalry.hunterSpawned = false;

  await binds.primeShipAsset('independent', 'cutter', 'pirate');
  for (let i = 0; i < 26; i++) {
    const rec = {
      id: `rec-${90000 + i}`,
      name: `Lawful Quarry ${i}`,
      faction: 'independent',
      role: 'pirate',
      classKey: 'cutter',
      system: 'freehold',
      state: 'enroute',
      bounty: 500,
      resolve: 40,
      personality: -15,
      cargo: [],
    };
    const job = {
      id: `hunt-freehold-${i}`,
      kind: 'hunt',
      slot: i,
      state: 'accepted',
      originSystem: 'freehold',
      recordId: rec.id,
      target: rec.name,
      need: 1,
      progress: 0,
      reward: 500,
      payQuoted: 500,
      deadline: ctx.world.time + 600,
    };
    const bank = ctx.world.recordBanks.freehold ?? ctx.world.records;
    bank.push(rec);
    ctx.world.jobs.push(job);
    const live = binds.spawnLiveShip(ctx, rec, new THREE.Vector3(6000, 6000, 5780));
    if (!ctx.ships.includes(live)) ctx.ships.push(live);

    driveToAutoCapitulate(live, { causer: 'player', chooseKeepFiring: true });
    assert.equal(job.state, 'accepted', `hunt job ${i} stayed accepted during capitulation`);
    assert.equal(live.state.surrendered, true, `quarry ${i} auto-capitulated`);
    assert.equal(ctx.world.fear, 0, `fear stayed 0 after quarry ${i} capitulated`);

    finishHullAsPlayer(live);
    assert.equal(ctx.world.fear, 0, `fear stayed 0 after quarry ${i} killed`);
    ctx.world.jobs = ctx.world.jobs.filter((j) => j !== job);
    const idx = bank.indexOf(rec);
    if (idx >= 0) bank.splice(idx, 1);
    clearShips();
  }

  // Advance world ticks to confirm Sister Vane does not spawn and Freehold patrol does not hunt.
  step(120);
  assert.equal(ctx.world.fear, 0, 'career fear still 0 after 26 lawful hunts');
  assert.ok(ctx.world.fear < ACES.hunter.fearThreshold, 'below Sister Vane threshold (25)');
  assert.ok(ctx.world.fear < ECON.fear.lawfulClosesAt, 'below lawfulClosesAt threshold (50)');
  assert.ok(!ctx.world.aceRivalry?.hunterSpawned, 'Sister Vane never spawned');

  await binds.primeShipAsset('freehold', 'heavy', 'patrol');
  const patrolRec = {
    id: 'pat-488-check',
    name: 'Compact Watch',
    faction: 'freehold',
    role: 'patrol',
    classKey: 'heavy',
    system: 'freehold',
    state: 'enroute',
    resolve: 75,
    personality: 0,
    cargo: [],
  };
  const patrolLive = binds.spawnLiveShip(ctx, patrolRec, new THREE.Vector3(6000, 6000, 5700));
  assert.equal(mayHuntPlayer(ctx, patrolLive), false, 'lawful Freehold patrol does not hunt pure lawful Hunter');
  clearShips();
});

// ---------------------------------------------------------------------------
// 4. Accepted bounty-pirate-* and accepted war quarries also add 0 fear
// ---------------------------------------------------------------------------
await check('4a accepted bounty-pirate-* quarry auto-capitulation adds 0 fear', async () => {
  undockClear();
  ctx.world.fear = 0;
  await binds.primeShipAsset('independent', 'cutter', 'pirate');
  const rec = {
    id: 'rec-90101',
    name: 'Kestrel Bane',
    faction: 'independent',
    role: 'pirate',
    classKey: 'cutter',
    system: 'freehold',
    state: 'enroute',
    bounty: 550,
    resolve: 40,
    personality: -15,
    cargo: [],
  };
  const bountyJob = {
    id: 'bounty-pirate-kestrel-bane',
    kind: 'bounty',
    state: 'accepted',
    system: 'freehold',
    target: rec.name,
    reward: 550,
    need: 1,
    progress: 0,
  };
  const bank = ctx.world.recordBanks.freehold ?? ctx.world.records;
  bank.push(rec);
  ctx.world.jobs.push(bountyJob);
  const live = binds.spawnLiveShip(ctx, rec, new THREE.Vector3(6000, 6000, 5780));
  if (!ctx.ships.includes(live)) ctx.ships.push(live);

  const events = driveToAutoCapitulate(live, { causer: 'player', chooseKeepFiring: true });
  assert.equal(live.state.surrendered, true, 'bounty quarry capitulated');
  assert.ok(events.some((e) => e.type === 'npcSurrendered' && e.ship === live && e.causer === 'player'), 'npcSurrendered emitted');
  assert.equal(ctx.world.fear, 0, 'accepted pirate bounty capitulation adds 0 fear');

  finishHullAsPlayer(live);
  assert.equal(ctx.world.fear, 0, 'killing surrendered pirate bounty adds 0 fear');
  ctx.world.jobs = ctx.world.jobs.filter((j) => j !== bountyJob);
  const bIdx = bank.indexOf(rec);
  if (bIdx >= 0) bank.splice(bIdx, 1);
  clearShips();
});

await check('4b accepted war quarry auto-capitulation adds 0 fear', async () => {
  undockClear();
  ctx.world.fear = 0;
  await binds.primeShipAsset('veridian', 'heavy', 'patrol');
  const rec = {
    id: 'rec-90102',
    name: 'Combine Spear',
    faction: 'veridian',
    role: 'patrol',
    classKey: 'heavy',
    system: 'veridian',
    state: 'enroute',
    resolve: 40,
    personality: -15,
    cargo: [],
  };
  const warJob = {
    id: 'war-freehold-99',
    kind: 'war',
    slot: 99,
    state: 'accepted',
    originSystem: 'freehold',
    destSystem: 'veridian',
    recordId: rec.id,
    target: rec.name,
    need: 1,
    progress: 0,
    reward: 800,
    payQuoted: 800,
    deadline: ctx.world.time + 600,
  };
  const bank = ctx.world.recordBanks.veridian ?? (ctx.world.recordBanks.veridian = []);
  bank.push(rec);
  ctx.world.jobs.push(warJob);
  const live = binds.spawnLiveShip(ctx, rec, new THREE.Vector3(6000, 6000, 5780));
  if (!ctx.ships.includes(live)) ctx.ships.push(live);

  const events = driveToAutoCapitulate(live, { causer: 'player', chooseKeepFiring: true });
  assert.equal(live.state.surrendered, true, 'war quarry capitulated via siege erosion');
  assert.ok(events.some((e) => e.type === 'npcSurrendered' && e.ship === live && e.causer === 'player'), 'npcSurrendered emitted');
  assert.equal(ctx.world.fear, 0, 'accepted war quarry capitulation adds 0 fear');

  ctx.world.jobs = ctx.world.jobs.filter((j) => j !== warJob);
  const wIdx = bank.indexOf(rec);
  if (wIdx >= 0) bank.splice(wIdx, 1);
  clearShips();
});

// ---------------------------------------------------------------------------
// 5. Unbound / offered-only hulls still pay +2 Fear on player auto-capitulation;
//    NPC-caused breaks still pay 0 (#99 parity)
// ---------------------------------------------------------------------------
await check('5a unbound pirate & offered-only hunt pirate still raise fear +2 on player auto-capitulation; world causer adds 0', async () => {
  undockClear();
  ctx.world.fear = 0;
  await binds.primeShipAsset('independent', 'cutter', 'pirate');

  // Unbound pirate
  const unboundRec = {
    id: 'rec-488-unbound-0',
    name: 'Loose Reaver',
    faction: 'independent',
    role: 'pirate',
    classKey: 'cutter',
    system: 'freehold',
    state: 'enroute',
    bounty: 450,
    resolve: 40,
    personality: -15,
    cargo: [],
  };
  const unboundLive = binds.spawnLiveShip(ctx, unboundRec, new THREE.Vector3(6000, 6000, 5780));
  if (!ctx.ships.includes(unboundLive)) ctx.ships.push(unboundLive);
  const evUnbound = driveToAutoCapitulate(unboundLive, { causer: 'player', chooseKeepFiring: true });
  assert.equal(unboundLive.state.surrendered, true, 'unbound pirate capitulated');
  assert.equal(ctx.world.fear, ECON.fear.capitulation, 'unbound pirate adds +2 capitulation fear');
  assert.ok(evUnbound.some((e) => e.type === 'fearChanged' && e.fear === ECON.fear.capitulation), 'fearChanged emitted');
  clearShips();

  // Offered-only (unaccepted) hunt pirate
  const offeredRec = {
    id: 'rec-90104',
    name: 'Unaccepted Reaver',
    faction: 'independent',
    role: 'pirate',
    classKey: 'cutter',
    system: 'freehold',
    state: 'enroute',
    bounty: 450,
    resolve: 40,
    personality: -15,
    cargo: [],
  };
  const offeredJob = {
    id: 'hunt-freehold-98',
    kind: 'hunt',
    slot: 98,
    state: 'offered',
    originSystem: 'freehold',
    recordId: offeredRec.id,
    target: offeredRec.name,
    need: 1,
    progress: 0,
    reward: 450,
    deadline: ctx.world.time + 600,
  };
  ctx.world.jobs.push(offeredJob);
  const offeredLive = binds.spawnLiveShip(ctx, offeredRec, new THREE.Vector3(6000, 6000, 5780));
  if (!ctx.ships.includes(offeredLive)) ctx.ships.push(offeredLive);
  const fearBeforeOffered = ctx.world.fear;
  driveToAutoCapitulate(offeredLive, { causer: 'player', chooseKeepFiring: true });
  assert.equal(offeredLive.state.surrendered, true, 'offered-only hunt pirate capitulated');
  assert.equal(ctx.world.fear, fearBeforeOffered + ECON.fear.capitulation, 'offered-only hunt still adds +2 fear');
  ctx.world.jobs = ctx.world.jobs.filter((j) => j !== offeredJob);
  clearShips();

  // NPC-caused break (#99) on unbound hull adds 0 fear.
  const worldRec = {
    id: 'rec-488-world-0',
    name: 'NPC Broken',
    faction: 'independent',
    role: 'pirate',
    classKey: 'cutter',
    system: 'freehold',
    state: 'enroute',
    bounty: 450,
    resolve: 40,
    personality: -15,
    cargo: [],
  };
  const worldLive = binds.spawnLiveShip(ctx, worldRec, new THREE.Vector3(6000, 6000, 5780));
  if (!ctx.ships.includes(worldLive)) ctx.ships.push(worldLive);
  const fearBeforeWorld = ctx.world.fear;
  driveToAutoCapitulate(worldLive, { causer: 'world', chooseKeepFiring: false });
  assert.equal(worldLive.state.surrendered, true, 'NPC-broken pirate capitulated');
  assert.equal(ctx.world.fear, fearBeforeWorld, 'NPC-caused capitulation adds 0 fear (#99)');
  clearShips();
});

// ---------------------------------------------------------------------------
// 6. Deliberate extortion via hail.js still raises Fear (#284 & #382 parity)
// ---------------------------------------------------------------------------
await check('6a deliberate demandCargo on accepted hunt quarry (+2) and demandRansom (+3) still raise fear', async () => {
  undockClear();
  ctx.world.fear = 0;
  await binds.primeShipAsset('independent', 'cutter', 'pirate');
  await binds.primeShipAsset('freehold', 'freighter', 'trader');

  // Deliberate demandCargo on an accepted bound hunt quarry (#284 pin).
  const recQ = {
    id: 'rec-90105',
    name: 'Extorted Quarry',
    faction: 'independent',
    role: 'pirate',
    classKey: 'cutter',
    system: 'freehold',
    state: 'enroute',
    bounty: 500,
    resolve: 25,
    personality: 0,
    cargo: [{ commodity: 'provisions', units: 4 }],
  };
  const huntJob = {
    id: 'hunt-freehold-97',
    kind: 'hunt',
    slot: 97,
    state: 'accepted',
    originSystem: 'freehold',
    recordId: recQ.id,
    target: recQ.name,
    need: 1,
    progress: 0,
    reward: 500,
    payQuoted: 500,
    deadline: ctx.world.time + 600,
  };
  const bankQ = ctx.world.recordBanks.freehold ?? ctx.world.records;
  bankQ.push(recQ);
  ctx.world.jobs.push(huntJob);
  const liveQ = binds.spawnLiveShip(ctx, recQ, new THREE.Vector3(6000, 6000, 5800));
  if (!ctx.ships.includes(liveQ)) ctx.ships.push(liveQ);
  liveQ.ai.lastAttacker = 'player';
  ctx.emit('hailOpened', { ship: liveQ, intents: ['demandCargo', 'demandRansom', 'keepFiring'] });
  step(2);
  const resCargo = ctx.hailApi.resolve('demandCargo');
  assert.equal(resCargo, '', 'demandCargo resolved on bound hunt quarry');
  assert.equal(ctx.world.fear, ECON.fear.capitulation, 'deliberate demandCargo still raises fear +2 (#284)');
  ctx.world.jobs = ctx.world.jobs.filter((j) => j !== huntJob);
  const qIdx = bankQ.indexOf(recQ);
  if (qIdx >= 0) bankQ.splice(qIdx, 1);
  clearShips();

  // Deliberate demandRansom on a trader (#382 pin).
  const recT = {
    id: 'rec-488-extort-t',
    name: 'Compact Hauler',
    faction: 'freehold',
    role: 'trader',
    classKey: 'freighter',
    system: 'freehold',
    state: 'enroute',
    resolve: 25,
    personality: 0,
    cargo: [{ commodity: 'provisions', units: 6 }],
  };
  const liveT = binds.spawnLiveShip(ctx, recT, new THREE.Vector3(6000, 6000, 5800));
  if (!ctx.ships.includes(liveT)) ctx.ships.push(liveT);
  liveT.ai.lastAttacker = 'player';
  const fearBeforeRansom = ctx.world.fear;
  ctx.emit('hailOpened', { ship: liveT, intents: ['demandRansom', 'demandCargo', 'letGo'] });
  step(2);
  const resRansom = ctx.hailApi.resolve('demandRansom');
  assert.equal(resRansom, '', 'demandRansom resolved on trader');
  assert.equal(ctx.world.fear, fearBeforeRansom + ECON.fear.ransom, 'deliberate demandRansom still raises fear +3 (#382)');
  clearShips();
});

console.log(`issue-488: ${checks} checks passed`);
