/**
 * Issue #500 — Surrendered / active war patrols obey the #487 cruise-speed flee
 * cap (`classCruise`) and targeting / `setCombatIntent('engage')` preserves
 * pursuit continuity across non-terminal `hail` (`keepFiring` / `refuseFight` /
 * bystander hail) and `paused` interruptions on the still-locked hull.
 *
 * Run: npm run test:war-patrol-flee
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCtx } from '../src/core/ctx.js';
import { createShipState, SHIP_CLASSES, SYSTEMS, U, WEAPONS } from '../src/game/state.js';
import { localDir } from '../src/game/agent-schema.js';
import { losCloseRate } from '../src/game/los-close.js';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { isCruiseCappedFlee, enterEscapeFlee } from '../src/systems/npc.js';
import {
  initControls,
  agentControlClear,
  agentControlStatus,
} from '../src/systems/controls.js';
import { initAgentApi } from '../src/systems/agent-api.js';
import { initShip } from '../src/systems/ship.js';

let checks = 0;
async function check(label, fn) {
  await fn();
  checks++;
  console.log('PASS', label);
}

const BEYOND_RANGE = Math.max(U.TARGET_RANGE + 250, 853); // matches #332 Silver Reckoning 853 u
const BEYOND_REACH = Math.max(BEYOND_RANGE, WEAPONS.cannon.range * 0.95 + 100); // beyond weapon envelope (#340)

function warJob(recordId, state = 'accepted') {
  return {
    id: 'war-fixture-0',
    kind: 'war',
    slot: 0,
    originSystem: 'fixture',
    destSystem: 'other',
    recordId,
    target: 'Silver Reckoning',
    state,
  };
}

function combatFixture(opts = {}) {
  installDomStubs();
  window.location.search = '?agent=1';
  const ctx = createCtx({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: {} });
  ctx.config.world = { sunPosition: new THREE.Vector3(0, 0, 5000) };
  ctx.world.currentSystem = 'fixture';
  ctx.world.time = 10;
  ctx.systems = {};
  ctx.station = {};
  ctx.asteroids = { list: [] };
  ctx.flags.paused = false;
  ctx.ship.object = new THREE.Object3D();
  ctx.ship.velocity = new THREE.Vector3();
  ctx.ship.speed = 120;
  ctx.player = createShipState('light');
  ctx.agent.optIn = true;

  const recId = opts.recordId ?? 'rec-208';
  const target = {
    id: recId,
    record: { id: recId, name: 'Silver Reckoning', role: 'patrol', classKey: 'heavy', faction: 'veridian' },
    object: new THREE.Object3D(),
    state: createShipState('heavy'),
  };
  target.object.position.set(0, 0, -320);
  const other = {
    id: 'rec-other',
    record: { id: 'rec-other', name: 'Bystander Hull', role: 'trader', classKey: 'freighter', faction: 'independent' },
    object: new THREE.Object3D(),
    state: createShipState('freighter'),
  };
  other.object.position.set(200, 0, -200);

  ctx.ships = [target, other];
  ctx.targets.current = target;
  ctx.world.jobs = opts.job === null ? [] : [opts.job ?? warJob(recId, 'accepted')];

  const controls = initControls(ctx);
  initAgentApi(ctx);
  window.__ctx = ctx;
  const api = window.rimward;
  let seq = 0;

  function sample(ship = target, extra = {}) {
    const p = ship.object.position;
    const o = ctx.ship.object.position;
    ctx.targets.aim = {
      targetId: ship.id,
      system: ctx.world.currentSystem,
      t: ctx.world.time,
      weaponGroup: ctx.input.weaponGroup,
      dist: p.distanceTo(o),
      speed: 180,
      closing: 0,
      bearing: localDir(ctx.ship.object.quaternion, p.x - o.x, p.y - o.y, p.z - o.z),
      ...extra,
    };
  }
  sample();

  function openMockHail({ conversationId = 'hail-7', speakerId = target.id, intents = ['demandRansom', 'letGo', 'keepFiring'] } = {}) {
    ctx.flags.hailOpen = true;
    const card = {
      open: true,
      conversationId,
      kind: 'surrender',
      speaker: { id: speakerId, name: speakerId === target.id ? 'Silver Reckoning' : 'Bystander Hull' },
      intents,
    };
    ctx.hailApi = {
      peek: () => card,
      resolve: (intent, id) => {
        if (id && id !== card.conversationId) return 'stale';
        if (!card.intents.includes(intent)) return 'no-service';
        card.open = false;
        ctx.flags.hailOpen = false;
        return '';
      },
    };
    return card;
  }

  const act = (name, args = {}) => api.act({ v: 2, name, args });
  const start = (args = {}) => act('setCombatIntent', {
    seq: ++seq, ttl: 25, targetId: target.id, intent: 'engage', defense: 'evade', ...args,
  });
  const status = () => agentControlStatus(ctx);
  const tick = (seconds = 1 / 60, fresh = true, extra = {}) => {
    ctx.world.time += seconds;
    if (fresh) sample(ctx.targets.current || target, extra);
    controls.update(seconds);
  };

  return { ctx, target, other, act, start, status, tick, sample, openMockHail, nextSeq: () => ++seq };
}

// ---------------------------------------------------------------------------
// A. Pure predicate: isCruiseCappedFlee (fail-closed, zero RNG).
// ---------------------------------------------------------------------------
await check('A1 isCruiseCappedFlee covers surrendered pirates/aces/patrols and active war patrols with 0 RNG', () => {
  const realRand = Math.random;
  let draws = 0;
  Math.random = () => { draws++; return 0.5; };
  try {
    const emptyCtx = { world: { jobs: [] } };
    const warCtx = { world: { jobs: [warJob('rec-patrol', 'accepted')] } };
    const offeredCtx = { world: { jobs: [warJob('rec-patrol', 'offered')] } };

    // Fail-closed guards
    assert.equal(isCruiseCappedFlee(null, null), false);
    assert.equal(isCruiseCappedFlee(emptyCtx, null), false);
    assert.equal(isCruiseCappedFlee(emptyCtx, {}), false);

    // Surrendered combatant roles
    assert.equal(isCruiseCappedFlee(emptyCtx, { ai: { role: 'pirate' }, state: { surrendered: true } }), true);
    assert.equal(isCruiseCappedFlee(emptyCtx, { ai: { role: 'ace' }, state: { surrendered: true } }), true);
    assert.equal(isCruiseCappedFlee(emptyCtx, { ai: { role: 'patrol' }, state: { surrendered: true } }), true);
    assert.equal(isCruiseCappedFlee(emptyCtx, { record: { role: 'patrol' }, state: { surrendered: true } }), true);

    // Active war-contract patrol fleeing even before surrendered flag
    assert.equal(
      isCruiseCappedFlee(warCtx, { ai: { role: 'patrol' }, record: { id: 'rec-patrol', role: 'patrol' }, state: { surrendered: false } }),
      true,
    );
    // Offered-only / non-war patrol without surrender stays uncapped
    assert.equal(
      isCruiseCappedFlee(offeredCtx, { ai: { role: 'patrol' }, record: { id: 'rec-patrol', role: 'patrol' }, state: { surrendered: false } }),
      false,
    );
    assert.equal(
      isCruiseCappedFlee(emptyCtx, { ai: { role: 'patrol' }, record: { id: 'rec-patrol', role: 'patrol' }, state: { surrendered: false } }),
      false,
    );

    // Civilians (traders & miners) stay unchanged even if surrendered
    assert.equal(isCruiseCappedFlee(emptyCtx, { ai: { role: 'trader' }, state: { surrendered: false } }), false);
    assert.equal(isCruiseCappedFlee(emptyCtx, { ai: { role: 'trader' }, state: { surrendered: true } }), false);
    assert.equal(isCruiseCappedFlee(emptyCtx, { ai: { role: 'miner' }, state: { surrendered: true } }), false);
    assert.equal(draws, 0, 'zero Math.random draws');
  } finally {
    Math.random = realRand;
  }
});

// ---------------------------------------------------------------------------
// B. Real-boot updateFlee speed verification for patrols vs civilians.
// ---------------------------------------------------------------------------
await check('B1 surrendered and war-bound heavy patrols flee at <= heavy cruise (180 u/s), while traders keep burn speed', async () => {
  seedBootRandom();
  installDomStubs();
  const { ctx, systems, binds } = await bootGameSystems();
  const npc = systems.find(([n]) => n === 'npc')[1];
  for (const el of document.body.querySelectorAll?.('[data-title-action="new"]') || []) {
    el.click();
  }
  ctx.flags.paused = false;
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.flags.berthHold = false;
  ctx.world.time = 300;
  ctx.ships.length = 0;

  const gatePos = SYSTEMS.freehold.gates[0].position;
  const measureFleeSpeed = async ({ id, role, classKey, faction, surrendered, boundWar, engDmg = false, engOut = false, warmupSec = 1 }) => {
    ctx.ships.length = 0;
    ctx.world.jobs = boundWar ? [warJob(id, 'accepted')] : [];
    const rec = { id, name: 'Test ' + id, role, classKey, faction, system: 'freehold', state: 'enroute' };
    await binds.primeShipAsset(faction, classKey, role);
    const live = binds.spawnLiveShip(ctx, rec, { x: gatePos[0], y: gatePos[1], z: gatePos[2] + 2200 });
    assert.ok(live, 'spawned ' + id);
    live.state.surrendered = surrendered;
    live.state.lastCombatAt = ctx.world.time;
    live.state.lastHitAt = ctx.world.time;
    live.ai.surrenderDone = surrendered;
    enterEscapeFlee(ctx, live, 'player');
    if (engOut) {
      live.state.engine = 0;
      live.state.engineOut = true;
    } else if (engDmg) {
      live.state.engine = live.state.engineMax * 0.4;
    }
    ctx.ships.push(live);
    ctx.ship.object.position.set(gatePos[0], gatePos[1], gatePos[2] + 2900);
    const dt = 1 / 60;
    for (let i = 0; i < Math.round(warmupSec * 60); i++) {
      ctx.elapsed += dt;
      ctx.world.time += dt;
      live.state.lastCombatAt = ctx.world.time;
      npc.update(dt);
      ctx.lastEvents = ctx.events;
      ctx.events = [];
    }
    const p0 = live.object.position.clone();
    for (let i = 0; i < 60; i++) {
      ctx.elapsed += dt;
      ctx.world.time += dt;
      live.state.lastCombatAt = ctx.world.time;
      npc.update(dt);
      ctx.lastEvents = ctx.events;
      ctx.events = [];
    }
    return live.object.position.distanceTo(p0);
  };

  // Surrendered heavy patrol: capped at 180 u/s (< light cruise 240 u/s, not 360 u/s burn)
  const surPatrol = await measureFleeSpeed({
    id: 'pat-sur', role: 'patrol', classKey: 'heavy', faction: 'freehold', surrendered: true, boundWar: false,
  });
  assert.ok(
    surPatrol <= SHIP_CLASSES.heavy.cruise + 2 && surPatrol < SHIP_CLASSES.light.cruise,
    `surrendered heavy patrol speed ${surPatrol.toFixed(1)} u/s <= heavy cruise ${SHIP_CLASSES.heavy.cruise}`,
  );

  // Active war-contract heavy patrol fleeing even without surrendered flag: capped at 180 u/s
  const warPatrol = await measureFleeSpeed({
    id: 'pat-war', role: 'patrol', classKey: 'heavy', faction: 'freehold', surrendered: false, boundWar: true,
  });
  assert.ok(
    warPatrol <= SHIP_CLASSES.heavy.cruise + 2 && warPatrol < SHIP_CLASSES.light.cruise,
    `active war heavy patrol speed ${warPatrol.toFixed(1)} u/s <= heavy cruise ${SHIP_CLASSES.heavy.cruise}`,
  );

  // Engine-damaged surrendered patrol: 0.75 * heavy cruise = 135 u/s
  const dmgPatrol = await measureFleeSpeed({
    id: 'pat-dmg', role: 'patrol', classKey: 'heavy', faction: 'freehold', surrendered: true, boundWar: true, engDmg: true,
  });
  assert.ok(
    dmgPatrol <= SHIP_CLASSES.heavy.cruise * 0.75 + 2,
    `engine-damaged surrendered patrol speed ${dmgPatrol.toFixed(1)} u/s <= ${(SHIP_CLASSES.heavy.cruise * 0.75).toFixed(1)}`,
  );

  // Engine-out surrendered patrol: 0.30 * heavy cruise = 54 u/s
  const outPatrol = await measureFleeSpeed({
    id: 'pat-out', role: 'patrol', classKey: 'heavy', faction: 'freehold', surrendered: true, boundWar: true, engOut: true,
  });
  assert.ok(
    outPatrol <= SHIP_CLASSES.heavy.cruise * 0.3 + 2,
    `engine-out surrendered patrol speed ${outPatrol.toFixed(1)} u/s <= ${(SHIP_CLASSES.heavy.cruise * 0.3).toFixed(1)}`,
  );

  // Undamaged trader keeps burn speed (> freighter cruise 120 u/s)
  const civTrader = await measureFleeSpeed({
    id: 'trd-civ', role: 'trader', classKey: 'freighter', faction: 'freehold', surrendered: false, boundWar: false, warmupSec: 5,
  });
  assert.ok(
    civTrader > SHIP_CLASSES.freighter.cruise + 40,
    `undamaged trader still runs at burn speed ${civTrader.toFixed(1)} u/s > cruise ${SHIP_CLASSES.freighter.cruise}`,
  );
});

// ---------------------------------------------------------------------------
// C. Pursuit continuity across hailResolve('keepFiring'), bystander hail, & pause.
// ---------------------------------------------------------------------------
await check('C1 Silver Reckoning direct hailResolve(keepFiring) hands back reason=hail and resumes pursuit at 853 u', () => {
  const f = combatFixture();
  assert.equal(f.start().ok, true);
  f.tick();
  // Patrol surrenders and bolts to 853 u (> 600 u ceiling); bound war quarry stays active (#325) in pursuit (#299)
  f.target.state.surrendered = true;
  f.target.object.position.set(0, 0, -BEYOND_RANGE);
  f.tick();
  assert.equal(f.status().owner, 'combat');
  assert.equal(f.status().combat.phase, 'pursuit');

  // Surrender hail resolves with keepFiring: #61 contract hands back reason='hail', fireHeld=false
  f.openMockHail({ conversationId: 'hail-7', speakerId: f.target.id });
  const hRes = f.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-7' });
  assert.equal(hRes.ok, true, JSON.stringify(hRes));
  assert.equal(f.status().owner, 'none');
  assert.equal(f.status().reason, 'hail');
  assert.equal(f.ctx.input.fireHeld, false);

  // Immediate re-engage on the still-locked quarry at 853 u resumes pursuit cleanly (no no-sample!)
  f.tick();
  const re = f.start();
  assert.equal(re.ok, true, 're-engage after keepFiring must not refuse no-sample: ' + JSON.stringify(re));
  assert.equal(f.status().owner, 'combat');
  assert.equal(f.status().combat.phase, 'pursuit');
  f.tick();
  assert.equal(f.status().owner, 'combat');
  assert.equal(f.status().combat.phase, 'pursuit');
  assert.ok(f.ctx.input.throttle > 0, 'pursuit chases toward the fleeing quarry');

  // Beyond weapon reach, resumed pursuit holds fire with fireBlocked='range'
  f.target.object.position.set(0, 0, -BEYOND_REACH);
  f.tick();
  assert.equal(f.status().combat.phase, 'pursuit');
  assert.equal(f.status().combat.fireBlocked, 'range');
  assert.equal(f.ctx.input.fireHeld, false, 'pursuit beyond weapon reach never fires');

  // Closing back inside weapon reach re-arms ordinary combat & fire
  f.target.object.position.set(0, 0, -400);
  f.tick();
  assert.equal(f.status().owner, 'combat');
  assert.ok(['intercept', 'pass'].includes(f.status().combat.phase), 're-arms on re-entry: ' + f.status().combat.phase);
  assert.equal(f.ctx.input.fireHeld, true, 'fires once back inside envelope');
});

await check('C2 Silver Reckoning paused -> unpaused -> hailResolve(keepFiring) -> re-engage resumes at 853 u', () => {
  const f = combatFixture();
  assert.equal(f.start().ok, true);
  f.tick();
  f.target.state.surrendered = true;
  f.target.object.position.set(0, 0, -BEYOND_RANGE);
  f.tick();
  assert.equal(f.status().combat.phase, 'pursuit');

  // Pause drops the lease with reason='paused' (exact #332 trace)
  f.ctx.flags.paused = true;
  agentControlClear(f.ctx, 'paused');
  assert.equal(f.status().owner, 'none');
  assert.equal(f.status().reason, 'paused');

  // Unpause, resolve bystander hail-7 with keepFiring, immediately re-engage
  f.ctx.flags.paused = false;
  f.openMockHail({ conversationId: 'hail-7', speakerId: f.other.id });
  assert.equal(f.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-7' }).ok, true);
  f.tick();
  const re = f.start();
  assert.equal(re.ok, true, 'paused + hailResolve re-engage must succeed: ' + JSON.stringify(re));
  assert.equal(f.status().owner, 'combat');
  assert.equal(f.status().combat.phase, 'pursuit');
});

await check('C3 Low Reckoning paused -> unpaused -> immediate re-engage resumes at 809 u', () => {
  const f = combatFixture();
  assert.equal(f.start().ok, true);
  f.tick();
  f.target.state.surrendered = true;
  f.target.object.position.set(0, 0, -809);
  f.tick();
  assert.equal(f.status().combat.phase, 'pursuit');

  f.ctx.flags.paused = true;
  agentControlClear(f.ctx, 'paused');
  f.ctx.flags.paused = false;
  f.tick();

  const re = f.start();
  assert.equal(re.ok, true, 'paused re-engage at 809 u succeeds: ' + JSON.stringify(re));
  assert.equal(f.status().owner, 'combat');
  assert.equal(f.status().combat.phase, 'pursuit');
});

await check('C4 in-envelope combat crossing targeting ceiling during hailResolve(keepFiring) gap resumes pursuit', () => {
  const f = combatFixture();
  f.target.object.position.set(0, 0, -560);
  f.sample();
  assert.equal(f.start().ok, true);
  f.tick();
  assert.notEqual(f.status().combat.phase, 'pursuit');

  f.openMockHail({ conversationId: 'hail-8', speakerId: f.target.id });
  assert.equal(f.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-8' }).ok, true);
  // Target crosses past ceiling during the half-second before re-engage
  f.target.object.position.set(0, 0, -740);
  f.tick(0.5);
  const re = f.start();
  assert.equal(re.ok, true, 'resumes pursuit after crossing ceiling during hail gap: ' + JSON.stringify(re));
  assert.equal(f.status().combat.phase, 'pursuit');
});

await check('C5 resolving a bystander hail with letGo preserves pursuit continuity on the locked quarry', () => {
  const f = combatFixture();
  assert.equal(f.start().ok, true);
  f.tick();
  f.target.object.position.set(0, 0, -BEYOND_RANGE);
  f.tick();
  assert.equal(f.status().combat.phase, 'pursuit');

  f.openMockHail({ conversationId: 'hail-9', speakerId: f.other.id, intents: ['demandRansom', 'letGo', 'keepFiring'] });
  assert.equal(f.act('hailResolve', { intent: 'letGo', expectedConversationId: 'hail-9' }).ok, true);
  assert.equal(f.status().reason, 'hail');
  f.tick();
  const re = f.start();
  assert.equal(re.ok, true, 'bystander letGo preserves locked-quarry pursuit: ' + JSON.stringify(re));
  assert.equal(f.status().combat.phase, 'pursuit');
});

// ---------------------------------------------------------------------------
// D. Fail-closed negative guards (#61 / #299 / #316 / #325 invariants).
// ---------------------------------------------------------------------------
await check('D1 cold acquisition, explicit clearControl, stand-down hail on target, lock switch, stale digest, and window expiry all refuse no-sample', () => {
  // 1. Cold acquisition beyond ceiling
  const cold = combatFixture();
  cold.target.object.position.set(0, 0, -BEYOND_RANGE);
  cold.sample();
  const rCold = cold.start();
  assert.equal(rCold.ok, false);
  assert.equal(rCold.token, 'no-sample');

  // 2. Explicit clearControl after hail drop
  const clr = combatFixture();
  assert.equal(clr.start().ok, true);
  clr.tick();
  clr.target.object.position.set(0, 0, -BEYOND_RANGE);
  clr.tick();
  clr.openMockHail({ conversationId: 'hail-clr', speakerId: clr.target.id });
  assert.equal(clr.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-clr' }).ok, true);
  assert.equal(clr.act('clearControl').ok, true);
  clr.tick();
  const rClr = clr.start();
  assert.equal(rClr.ok, false);
  assert.equal(rClr.token, 'no-sample');

  // 3. Stand-down verb (letGo) on the locked target itself clears continuity
  const sd = combatFixture();
  assert.equal(sd.start().ok, true);
  sd.tick();
  sd.target.object.position.set(0, 0, -BEYOND_RANGE);
  sd.tick();
  sd.openMockHail({ conversationId: 'hail-sd', speakerId: sd.target.id, intents: ['demandRansom', 'letGo', 'keepFiring'] });
  assert.equal(sd.act('hailResolve', { intent: 'letGo', expectedConversationId: 'hail-sd' }).ok, true);
  sd.tick();
  const rSd = sd.start();
  assert.equal(rSd.ok, false);
  assert.equal(rSd.token, 'no-sample');

  // 4. Lock switch clears continuity
  const sw = combatFixture();
  assert.equal(sw.start().ok, true);
  sw.tick();
  sw.target.object.position.set(0, 0, -BEYOND_RANGE);
  sw.tick();
  sw.openMockHail({ conversationId: 'hail-sw', speakerId: sw.target.id });
  assert.equal(sw.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-sw' }).ok, true);
  assert.equal(sw.act('selectTarget', { id: sw.other.id }).ok, true);
  // Even if lock is restored directly on ctx, continuity was cleared on lock switch
  sw.ctx.targets.current = sw.target;
  sw.tick();
  const rSw = sw.start();
  assert.equal(rSw.ok, false);
  assert.equal(rSw.token, 'no-sample');

  // 5. Stale HUD aim digest refuses no-sample with age detail, and retry succeeds once fresh
  const stale = combatFixture();
  assert.equal(stale.start().ok, true);
  stale.tick();
  stale.target.object.position.set(0, 0, -BEYOND_RANGE);
  stale.tick();
  stale.openMockHail({ conversationId: 'hail-st', speakerId: stale.target.id });
  assert.equal(stale.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-st' }).ok, true);
  stale.ctx.targets.aim.t = stale.ctx.world.time - 1.0;
  const rStale = stale.start();
  assert.equal(rStale.ok, false);
  assert.equal(rStale.token, 'no-sample');
  assert.match(rStale.detail || '', /age .* exceeds 0\.25 s/);
  stale.tick(); // fresh HUD digest arrives
  assert.equal(stale.start().ok, true, 'retry succeeds once HUD digest refreshes');

  // 6. Expiry beyond 15 s sim-time window clears continuity
  const exp = combatFixture();
  assert.equal(exp.start().ok, true);
  exp.tick();
  exp.target.object.position.set(0, 0, -BEYOND_RANGE);
  exp.tick();
  exp.openMockHail({ conversationId: 'hail-exp', speakerId: exp.target.id });
  assert.equal(exp.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-exp' }).ok, true);
  exp.tick(16); // > 15 s PURSUIT_RESUME_WINDOW
  const rExp = exp.start();
  assert.equal(rExp.ok, false);
  assert.equal(rExp.token, 'no-sample');

  // 7. Changing intent / defense / weaponGroup or manual helm takeover does not resume past ceiling
  const chg = combatFixture();
  assert.equal(chg.start().ok, true);
  chg.tick();
  chg.target.object.position.set(0, 0, -BEYOND_RANGE);
  chg.tick();
  chg.openMockHail({ conversationId: 'hail-chg', speakerId: chg.target.id });
  assert.equal(chg.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-chg' }).ok, true);
  chg.tick();
  assert.equal(chg.start({ intent: 'disable' }).token, 'no-sample', 'different intent refuses');
  assert.equal(chg.start({ defense: 'off' }).token, 'no-sample', 'different defense stance refuses');
  assert.equal(chg.act('setControl', { seq: chg.nextSeq(), ttl: 1, throttle: 0.5 }).ok, true);
  assert.equal(chg.act('clearControl').ok, true);
  chg.tick();
  assert.equal(chg.start().token, 'no-sample', 'manual lease clears interrupted pursuit');

  // 8. Non-quarry surrendered hull still refuses target-surrendered after keepFiring
  const nonQ = combatFixture({ job: null });
  assert.equal(nonQ.start().ok, true);
  nonQ.tick();
  nonQ.target.object.position.set(0, 0, -BEYOND_RANGE);
  nonQ.tick();
  nonQ.openMockHail({ conversationId: 'hail-nq', speakerId: nonQ.target.id });
  assert.equal(nonQ.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-nq' }).ok, true);
  nonQ.target.state.surrendered = true;
  nonQ.tick();
  assert.equal(nonQ.start().token, 'target-surrendered', 'non-quarry surrendered still refuses target-surrendered');
});

await check('D2 real flight closes on cruise-capped fleeing war patrol after hailResolve(keepFiring) and re-arms', () => {
  const f = combatFixture();
  const ctx = f.ctx;
  ctx.config.world.shipSpawn = new THREE.Vector3();
  ctx.config.world.stationPosition = new THREE.Vector3(5000, 5000, 5000);
  const flight = initShip(ctx);
  ctx.ship.velocity.set(0, 0, -180);
  ctx.ship.speed = 180;
  ctx.input.throttle = 0.9;
  f.target.object.position.set(0, 0, -500);
  f.sample();
  assert.equal(f.start({ ttl: 45 }).ok, true);
  f.tick();
  // Patrol surrenders and opens to 760 u before hailResolve('keepFiring'), then flees at heavy cruise 180 u/s
  f.target.state.surrendered = true;
  f.target.object.position.set(0, 0, -760);
  f.tick();
  f.openMockHail({ conversationId: 'hail-fly', speakerId: f.target.id });
  assert.equal(f.act('hailResolve', { intent: 'keepFiring', expectedConversationId: 'hail-fly' }).ok, true);
  f.tick();
  const re = f.start({ ttl: 60 });
  assert.equal(re.ok, true, 'real-flight resume accepted: ' + JSON.stringify(re));
  assert.equal(f.status().combat.phase, 'pursuit');

  let reArmedAt = null;
  for (let n = 0; n < 30 * 60; n++) {
    const dt = 1 / 60;
    f.target.object.position.z -= SHIP_CLASSES.heavy.cruise * dt;
    const rel = { x: -ctx.ship.velocity.x, y: -ctx.ship.velocity.y, z: -SHIP_CLASSES.heavy.cruise - ctx.ship.velocity.z };
    f.tick(dt, true, {
      speed: SHIP_CLASSES.heavy.cruise,
      closing: losCloseRate(ctx.ship.object.position, f.target.object.position, rel),
    });
    flight.update(dt);
    const s = f.status();
    if (s.owner !== 'combat') throw new Error('resumed pursuit dropped at ' + (n / 60).toFixed(2) + ' s: ' + s.reason);
    if (s.combat.phase !== 'pursuit' && ctx.targets.aim.dist <= U.TARGET_RANGE && ctx.input.fireHeld) {
      reArmedAt = n / 60;
      break;
    }
  }
  assert.ok(reArmedAt !== null, 'starter light closed on 180 u/s fleeing war patrol and resumed firing');
});

console.log(`issue-500 war patrol flee & re-engage: ${checks} checks passed`);
