/**
 * Issue #391 — yielded pirate bounty targets preserve player authorship across
 * despawn/re-instantiation, station shelter, gate crossing, and save/restore
 * so hail capture (#291) succeeds when the hull re-enters the bubble.
 *
 * Measured evidence (2-hour Mercenary playtest #336, 2026-11-29 UTC):
 * 12 act('hail') capture probes on 5 distinct player-broken pirate bounty
 * quarries (Red Marlow, Sable Ilex, Hollow Quill, Bracken-12, Ash Oath) that
 * had yielded to the player, fled or crossed a gate, and later re-instantiated
 * inside 600 u all published surrendered: true and hail.state: 'yielded'
 * ("They have yielded. Hail to take their surrender."), yet pressing KeyH /
 * act('hail') refused capture because captureCondition / applyPeace did not
 * preserve player surrender authorship in rec.escape.peace.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-391-yielded-bounty-restore-test.mjs
 *      (npm run test:yielded-bounty-restore)
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import {
  captureCondition, applyCondition, applyPeace, sanitizeEscapeRecord, readEscape,
} from '../src/game/npc-escape.js';
import {
  surrenderCauserOf, enterEscapeFlee,
} from '../src/systems/npc.js';
import { beginEscapeTransit } from '../src/game/world.js';
import { hailOffer } from '../src/game/hail-offer.js';

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };

const nodes = () => [...dom.walkDom(document.body)];
const openBoard = () => ctx.stationDesk.selectService('jobs');
const pirateBounties = () => ctx.world.jobs.filter(
  (j) => j && j.kind === 'bounty' && typeof j.id === 'string' && j.id.startsWith('bounty-pirate-'),
);
const bank = (sysId = ctx.world.currentSystem) => ctx.world.recordBanks?.[sysId] ?? ctx.world.records ?? [];
const latestIncident = (name) => {
  const incs = ctx.world.incidents || [];
  for (let i = incs.length - 1; i >= 0; i--) {
    if (incs[i] && incs[i].name === name) return incs[i];
  }
  return null;
};

function step(seconds = 1) {
  const dt = 1 / 60;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    for (const [, s] of systems) {
      try { s?.update?.(dt, ctx); } catch { /* one frame's error must not stop the probe */ }
    }
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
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

const spawnShip = (rec, offset = [140, 0, 0]) => {
  const p = ctx.ship.object.position;
  const live = binds.spawnLiveShip(ctx, rec, {
    x: p.x + offset[0],
    y: p.y + offset[1],
    z: p.z + offset[2],
  });
  if (live && !ctx.ships.includes(live)) ctx.ships.push(live);
  rec.live = true;
  return live;
};

const despawnShip = (live) => {
  if (!live) return;
  const idx = ctx.ships.indexOf(live);
  if (idx >= 0) ctx.ships.splice(idx, 1);
  binds.removeLiveShip(ctx, live);
  if (live.record) live.record.live = false;
};

function lockNear(live, dist = 330) {
  const p = ctx.ship.object.position;
  live.object.position.set(p.x + dist, p.y, p.z);
  ctx.targets.current = live;
}

function pressHail() {
  dom.dispatchKey('KeyH');
  step(1 / 60);
}

for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 200000;

let seq = 0;
function makePirateBountyFixture(name, sysId = 'freehold') {
  seq++;
  const stPos = ctx.systems[sysId].station.position;
  // Clear unaccepted offered pirate bounties in this system so PIRATE_BOUNTY_CAP
  // has a free slot on the board for the named fixture record.
  for (let i = ctx.world.jobs.length - 1; i >= 0; i--) {
    const j = ctx.world.jobs[i];
    if (j && j.kind === 'bounty' && j.id.startsWith('bounty-pirate-') && j.state === 'offered') {
      ctx.world.jobs.splice(i, 1);
    }
  }
  const rec = {
    id: `rec-391-${seq}`,
    name,
    classKey: 'cutter',
    faction: 'independent',
    role: 'pirate',
    system: sysId,
    state: 'enroute',
    bounty: 500,
    cargo: [{ commodity: 'provisions', units: 4 }],
    route: [
      [stPos[0] + 900, stPos[1], stPos[2]],
      [stPos[0] + 450, 0, stPos[2]],
    ],
    leg: 0,
    legT: 0.5,
    dir: 1,
  };
  bank(sysId).unshift(rec);
  openBoard();
  const row = pirateBounties().find((j) => j.target === name);
  assert.ok(row, `pirate bounty posted for ${name}`);
  if (row.state === 'offered') {
    ctx.stationDesk.acceptJob({ id: row.id });
  }
  assert.equal(row.state, 'accepted', `bounty accepted for ${name}`);
  return { rec, row };
}

// ---------------------------------------------------------------------------
// 1. Unit contract: captureCondition, applyPeace, and sanitizeEscapeRecord
//    preserve playerSurrendered inside rec.escape.peace without adding
//    top-level record fields.
// ---------------------------------------------------------------------------
check('1. captureCondition / applyPeace / sanitizeEscapeRecord preserve playerSurrendered inside plan.peace only', () => {
  const rec = {
    id: 'unit-391-player',
    classKey: 'cutter',
    role: 'pirate',
    state: 'enroute',
    escape: {
      v: 1,
      phase: 'route',
      kind: 'station',
      to: null,
      from: 'freehold',
      dest: [100, 0, 100],
      pos: [0, 0, 0],
      vel: [10, 0, 0],
      speed: 10,
      charge: 0,
      dwellUntil: 0,
      reason: 'station',
      threat: 'player',
      threatId: null,
      threatAt: null,
      chosenAt: 10,
      checkedAt: 10,
      updatedAt: 10,
      announced: true,
      sheltered: false,
      departed: false,
      cond: null,
      peace: null,
    },
  };
  const keysBefore = Object.keys(rec).sort().join(',');
  const state = {
    hull: 12, hullMax: 40, screen: 0, screenMax: 20, shell: 0, shellMax: 20,
    engine: 30, engineMax: 30, heat: 0, power: 100, resolve: 8,
    lastHitAt: 5, lastCombatAt: 9, disabledDamage: 0,
    engineOut: false, disabled: false, destroyed: false, surrendered: true,
  };
  const ai = {
    surrenderDone: true,
    playerSurrendered: true,
    demandSent: true,
    hailed: true,
    scratched: true,
    revealedByFlight: false,
    demandOutcome: null,
    calmUntil: 40,
    lastAttacker: 'player',
    fleeFrom: 'player',
  };

  captureCondition(rec.escape, state, ai, 12);
  assert.equal(Object.keys(rec).sort().join(','), keysBefore, 'no top-level fields added to record');
  assert.equal(rec.escape.peace.playerSurrendered, true, 'playerSurrendered captured in plan.peace');

  // Even when a later frame sync runs on a re-instantiated hull where lastAttacker is null,
  // captureCondition retains peace.playerSurrendered.
  const freshAi = { surrenderDone: false, playerSurrendered: false, lastAttacker: null, termsAt: -1 };
  const freshState = { hull: 40, hullMax: 40, surrendered: false };
  applyCondition(rec.escape, freshState);
  applyPeace(rec.escape, freshAi);
  assert.equal(freshState.surrendered, true, 'surrendered restored on state');
  assert.equal(freshAi.surrenderDone, true, 'surrenderDone restored on ai');
  assert.equal(freshAi.playerSurrendered, true, 'playerSurrendered restored on ai');
  assert.equal(surrenderCauserOf({ state: freshState, ai: freshAi }), 'player', 'surrenderCauserOf reads player after restore');

  // Re-capturing from the restored hull keeps playerSurrendered === true
  captureCondition(rec.escape, freshState, freshAi, 15);
  assert.equal(rec.escape.peace.playerSurrendered, true, 're-capture preserves playerSurrendered');

  // sanitizeEscapeRecord preserves boolean playerSurrendered and rejects non-booleans
  assert.equal(sanitizeEscapeRecord(rec), true, 'sanitizeEscapeRecord succeeds');
  assert.equal(rec.escape.peace.playerSurrendered, true, 'sanitizeEscapeRecord retains playerSurrendered === true');

  rec.escape.peace.playerSurrendered = 'yes';
  sanitizeEscapeRecord(rec);
  assert.equal(rec.escape.peace.playerSurrendered, false, 'non-boolean playerSurrendered sanitizes to false');
});

// ---------------------------------------------------------------------------
// 2. Despawn / range-cull re-instantiation after capitulate() yield (Bracken-12
//    / Sable Ilex / Hollow Quill / Ash Oath playtest scenario).
// ---------------------------------------------------------------------------
check('2. A pirate bounty target that yields via capitulate(), flees, despawns, and re-instantiates inside 600 u can be captured via hail and settles the bounty', () => {
  dock('freehold');
  const { rec, row } = makePirateBountyFixture('Bracken-12');
  ctx.stationDesk.undock();
  step(0.2);

  const live1 = spawnShip(rec, [180, 0, 0]);
  assert.ok(live1, 'initial quarry instantiated');

  // Player wounds the pirate into capitulation through the real resolve pass
  live1.ai.lastAttacker = 'player';
  live1.state.screen = 0;
  live1.state.shell = 0;
  live1.state.hull = Math.max(1, Math.round(live1.state.hullMax * 0.45));
  live1.state.lastCombatAt = ctx.world.time;
  live1.ai.resolveAt = 0;
  live1.ai.calmUntil = 0;
  const savedFear = ctx.world.fear;
  ctx.world.fear = 100;
  step(1.2);
  ctx.world.fear = savedFear;

  assert.equal(live1.state.surrendered, true, 'quarry yielded via capitulate');
  assert.equal(live1.ai.playerSurrendered, true, 'capitulate stamped playerSurrendered');
  assert.ok(readEscape(rec), 'escape plan committed on yield');

  // Despawn the fleeing ship (range cull boundary calls removeLiveShip -> syncEscapeLive -> captureCondition)
  despawnShip(live1);
  assert.equal(rec.escape.peace?.playerSurrendered, true, 'despawn captured playerSurrendered in rec.escape.peace');

  // Later re-instantiation inside U.TARGET_RANGE (e.g. 380 u)
  const live2 = spawnShip(rec, [380, 0, 0]);
  assert.ok(live2, 'quarry re-instantiated');
  assert.equal(live2.state.surrendered, true, 're-instantiated quarry is surrendered');
  assert.equal(live2.ai.lastAttacker, null, 'fresh instance has null lastAttacker');
  assert.equal(live2.ai.playerSurrendered, true, 'applyPeace restored playerSurrendered');
  assert.equal(surrenderCauserOf(live2), 'player', 'surrenderCauserOf returns player on re-instantiated quarry');

  lockNear(live2, 380);
  const offer = hailOffer(ctx, live2);
  assert.equal(offer.state, 'yielded', 'HUD/public hail state is yielded');
  assert.equal(offer.next, 'They have yielded. Hail to take their surrender.');

  // Hail to capture (#291)
  const creditsBefore = ctx.world.credits;
  pressHail();
  step(2 / 60);

  assert.equal(rec.state, 'captured', 'record state settled to captured');
  const inc = latestIncident(rec.name);
  assert.ok(inc && inc.kind === 'surrendered' && inc.outcome === 'captured' && inc.causer === 'player',
    'captured incident recorded with causer player');

  // Advance job tick to settle bounty
  for (let i = 0; i < 10 && row.state === 'accepted'; i++) step(0.6);
  assert.equal(row.state, 'done', 'accepted pirate bounty settled done on capture');
  assert.ok(ctx.world.credits > creditsBefore, 'bounty reward paid out');
});

// ---------------------------------------------------------------------------
// 3. Ransom / demandCargo hail yield + gate crossing + re-instantiation
//    (Red Marlow playtest scenario: ransomed for 125 UU, fled across gate /
//    despawned, later re-instantiated at 441 u and hailed to capture).
// ---------------------------------------------------------------------------
check('3. A pirate bounty target that yields via demandRansom (or player-terms hail), crosses a gate, and re-instantiates can still be captured via hail', () => {
  dock('freehold');
  const { rec, row } = makePirateBountyFixture('Red Marlow');
  ctx.stationDesk.undock();
  step(0.2);

  const live1 = spawnShip(rec, [160, 0, 0]);
  assert.ok(live1, 'Red Marlow instantiated');

  // Yield via player-initiated terms hail (#122) + demandRansom resolution
  live1.state.resolve = 25; // bargaining band
  lockNear(live1, 160);
  pressHail(); // opens terms card (#122)
  const peek = ctx.hailApi.peek();
  assert.equal(peek.open, true, 'terms surrender card opened on Red Marlow');
  const res = ctx.hailApi.resolve('demandRansom', peek.conversationId);
  assert.equal(res, '', 'demandRansom resolved cleanly');
  assert.equal(live1.state.surrendered, true, 'Red Marlow surrendered after ransom');
  assert.equal(live1.ai.playerSurrendered, true, 'demandRansom stamped playerSurrendered');

  // Move ship to the gate bore, despawn, and complete gate crossing into Veridian
  const gatePos = ctx.systems.freehold.gates[0].position;
  live1.object.position.set(gatePos[0], gatePos[1], gatePos[2]);
  const plan = readEscape(rec);
  assert.ok(plan, 'escape plan active after ransom flee');
  plan.kind = 'gate';
  plan.to = 'veridian';
  plan.dest = [...gatePos];
  plan.pos = [...gatePos];
  plan.phase = 'charge';
  plan.charge = 10;
  despawnShip(live1);

  const eta = beginEscapeTransit(ctx, rec, 'freehold');
  assert.ok(eta !== null, 'Red Marlow departed through gate into transit');
  assert.equal(rec.state, 'inTransit');
  assert.equal(rec.escape.phase, 'done', 'escape phase marked done on departure');
  assert.equal(rec.escape.peace?.playerSurrendered, true, 'playerSurrendered preserved across gate transit');

  // Arrive in destination system bank
  ctx.world.time = (rec.transitEta ?? ctx.world.time) + 1;
  step(1.2);
  assert.equal(rec.system, 'veridian', 'Red Marlow arrived in veridian');
  assert.equal(rec.state, 'enroute', 'Red Marlow state reset to enroute on arrival');

  // Re-instantiate Red Marlow and verify hail capture via public window.rimward.act('hail')
  ctx.world.currentSystem = 'veridian';
  const live2 = spawnShip(rec, [441, 0, 0]);
  assert.ok(live2, 'Red Marlow re-instantiated in Veridian');
  assert.equal(live2.state.surrendered, true, 'Red Marlow still surrendered after gate crossing');
  assert.equal(surrenderCauserOf(live2), 'player', 'player authorship preserved after gate crossing');

  lockNear(live2, 441);
  const actRes = window.rimward.act({ v: 2, name: 'hail', args: {} });
  assert.equal(actRes.ok, true, 'window.rimward.act("hail") succeeded');
  step(2 / 60);

  assert.equal(rec.state, 'captured', 'Red Marlow captured via act("hail") at 441 u');
  for (let i = 0; i < 10 && row.state === 'accepted'; i++) step(0.6);
  assert.equal(row.state, 'done', 'Red Marlow pirate bounty settled done');
});

// ---------------------------------------------------------------------------
// 4. Negative guard: an NPC-caused ('world') yield still refuses player
//    capture after despawn and re-instantiation.
// ---------------------------------------------------------------------------
check('4. A hull that yielded to an NPC ("world") still refuses player capture after despawn and re-instantiation', () => {
  ctx.world.currentSystem = 'freehold';
  dock('freehold');
  const { rec, row } = makePirateBountyFixture('World Broken');
  ctx.stationDesk.undock();
  step(0.2);

  const live1 = spawnShip(rec, [200, 0, 0]);
  assert.ok(live1, 'World Broken instantiated');

  // NPC breaks the hull into capitulation
  live1.ai.lastAttacker = 'npc';
  live1.state.screen = 0;
  live1.state.shell = 0;
  live1.state.hull = Math.max(1, Math.round(live1.state.hullMax * 0.45));
  live1.state.lastCombatAt = ctx.world.time;
  live1.ai.resolveAt = 0;
  live1.ai.calmUntil = 0;
  const savedFear = ctx.world.fear;
  ctx.world.fear = 100;
  step(1.2);
  ctx.world.fear = savedFear;

  assert.equal(live1.state.surrendered, true, 'NPC-broken hull yielded via capitulate');
  assert.equal(live1.ai.playerSurrendered, false, 'playerSurrendered is false for world-caused yield');
  if (!readEscape(rec)) enterEscapeFlee(ctx, live1, 'npc');

  despawnShip(live1);
  assert.equal(rec.escape.peace?.playerSurrendered, false, 'rec.escape.peace.playerSurrendered is false');

  // Re-instantiate and attempt player capture
  const live2 = spawnShip(rec, [320, 0, 0]);
  assert.ok(live2, 'World Broken re-instantiated');
  assert.equal(live2.state.surrendered, true, 'still surrendered');
  assert.equal(surrenderCauserOf(live2), 'world', 'surrenderCauserOf remains world after restore');

  lockNear(live2, 320);
  const incsBefore = ctx.world.incidents.length;
  pressHail();
  step(2 / 60);

  const incsAfter = ctx.world.incidents.slice(incsBefore);
  assert.equal(
    incsAfter.some((i) => i.kind === 'surrendered' && i.outcome === 'captured'),
    false,
    'no captured incident emitted for world-caused yield',
  );
  assert.equal(rec.state, 'enroute', 'record remains enroute, not captured');
  assert.equal(row.state, 'accepted', 'bounty remains open');
  despawnShip(live2);
});

console.log(`PASS issue-391 yielded bounty restore (${checks} checks)`);
