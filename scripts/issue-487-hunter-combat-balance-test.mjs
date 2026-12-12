/**
 * Issue #487 — Starter-hull Hunter combat conversion, world-frame ballistics
 * lead, disabled-hull velocity sync, varied pirate haunt routes, active-fire
 * gate-charge disruption, broken-pirate flee speed, and Hunter career pacing.
 *
 * Verifies:
 *  A. World-frame ballistic intercept (`worldInterceptTime`) is exact for
 *     stationary, transverse, receding, and approaching targets, fails closed
 *     on degenerate inputs, draws 0 Math.random(), and fixes lateral aim miss
 *     when firing from a fast-moving ship.
 *  B. `updateDisabled` and `updateDrift` sync `live.ai.velocity` to `driftVel`
 *     so disabled/dead-stick hunt quarries never keep a stale 210 u/s velocity
 *     that causes follow-up shots to aim 25-45 u ahead of the drifting hull.
 *  C. `pirateHauntAnchors` + `ensureRouteClearOfGates` draw 0 Math.random(),
 *     place waypoints clear of law zones and physical gate bores (>= 450 u)
 *     across all 101 systems, produce varied Freehold haunt phrases (lane +
 *     ore field, not 100% gate-parked), and tune cast + replenished bounties
 *     (450/525/600/675 cast; 550 standard / 1100 veteran replenish).
 *  D. `tickEscape` active-fire gate-charge disruption stalls/bleeds spool
 *     while under fire (unhit runners still jump in exact JUMP.chargeTime),
 *     and surrendered fleeing pirates fly at cruise-band speed (<= 210 u/s)
 *     instead of infinite 420 u/s afterburner.
 *  E. `setCombatIntent({ intent: 'engage' })` opens chase throttle above the
 *     0.12 creep floor when a quarry ahead is opening range.
 *  F. Live 3D solo starter-hull (`light`, Rim Pulse S1, zero patrol help)
 *     conversion across Freehold's 4 initial hunt quarries + near-gate stress
 *     case converts >= 4/5 into paid kills with exact quoted payouts and
 *     healthy 2-hour career pacing (sustaining repairs, T2 refits, and Cutter
 *     progression without exploit-level income).
 *
 * Run: npm run test:hunter-balance
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { worldInterceptTime } from '../src/game/los-close.js';
import {
  SYSTEMS, SHIP_CLASSES, JUMP, ESCAPE, REPAIR_RATES, repairClassMultiplier, createShipState,
} from '../src/game/state.js';
import { tickEscape, writeEscapePlan } from '../src/game/npc-escape.js';
import {
  pirateHauntAnchors, ensureRouteClearOfGates, PIRATE_GATE_CLEARANCE, REAVER_REPLENISH,
} from '../src/game/world.js';
import { createCtx } from '../src/core/ctx.js';
import { localDir } from '../src/game/agent-schema.js';
import { initControls, agentControlStatus } from '../src/systems/controls.js';
import { initAgentApi } from '../src/systems/agent-api.js';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';

let checks = 0;
async function check(label, fn) {
  await fn();
  checks++;
  console.log('PASS', label);
}

// ---------------------------------------------------------------------------
// A. Pure world-frame ballistic intercept math + live moving-shooter hit test.
// ---------------------------------------------------------------------------
await check('A1 worldInterceptTime solves exact world-frame intercept with 0 RNG and fail-closed guards', () => {
  const realRand = Math.random;
  let draws = 0;
  Math.random = () => { draws++; return 0.5; };
  try {
    const o = { x: 0, y: 0, z: 0 };
    // Stationary target at 360 u, bolt 1800 u/s -> exact 0.2 s
    const tStat = worldInterceptTime(o, { x: 0, y: 0, z: -360 }, { x: 0, y: 0, z: 0 }, 1800);
    assert.ok(Math.abs(tStat - 0.2) < 1e-9, `stationary t=${tStat}`);

    // Transverse target: 200 u/s perpendicular at 360 u, bolt 1800 u/s
    const tv = { x: 200, y: 0, z: 0 };
    const tp = { x: 0, y: 0, z: -360 };
    const tTrans = worldInterceptTime(o, tp, tv, 1800);
    const ix = tp.x + tv.x * tTrans;
    const iy = tp.y + tv.y * tTrans;
    const iz = tp.z + tv.z * tTrans;
    const hitDist = Math.hypot(ix - o.x, iy - o.y, iz - o.z);
    assert.ok(Math.abs(hitDist - 1800 * tTrans) < 1e-6, `transverse residual=${Math.abs(hitDist - 1800 * tTrans)}`);

    // Receding target: 210 u/s directly away at 360 u -> 360 / (1800 - 210)
    const tRec = worldInterceptTime(o, tp, { x: 0, y: 0, z: -210 }, 1800);
    assert.ok(Math.abs(tRec - 360 / 1590) < 1e-6, `receding t=${tRec}`);

    // Approaching target: 210 u/s directly toward at 360 u -> 360 / (1800 + 210)
    const tApp = worldInterceptTime(o, tp, { x: 0, y: 0, z: 210 }, 1800);
    assert.ok(Math.abs(tApp - 360 / 2010) < 1e-6, `approaching t=${tApp}`);

    // Fail-closed degenerate inputs
    assert.equal(worldInterceptTime(null, tp, tv, 1800), 0);
    assert.equal(worldInterceptTime(o, null, tv, 1800), 0);
    assert.equal(worldInterceptTime(o, tp, tv, 0), 0);
    assert.equal(worldInterceptTime(o, tp, tv, -100), 0);
    assert.equal(worldInterceptTime(o, tp, tv, NaN), 0);
    assert.equal(worldInterceptTime(o, o, tv, 1800), 0);
    assert.equal(draws, 0, 'worldInterceptTime draws 0 Math.random()');
  } finally {
    Math.random = realRand;
  }
});

await check('A2 live cannon volley from a fast sideways-moving player hits a stationary target cleanly', async () => {
  seedBootRandom();
  const dom = installDomStubs();
  const { ctx, systems, binds } = await bootGameSystems();
  const combat = systems.find(([n]) => n === 'combat')[1];
  for (const el of dom.walkDom(document.body)) {
    if (el.dataset?.titleAction === 'new') { el.click(); break; }
  }
  dom.dispatchKey('Digit1');
  ctx.flags.paused = false;
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.flags.berthHold = false;
  ctx.world.time = 200;
  ctx.ships.length = 0;

  const rec = ctx.world.recordBanks.freehold.find((r) => r && r.role === 'pirate' && r.bounty > 0);
  const live = binds.spawnLiveShip(ctx, rec, { x: 0, y: 0, z: -360 });
  live.ai.velocity.set(0, 0, 0);
  ctx.ships.push(live);

  // Player flying rapidly sideways at 200 u/s (would previously miss by ~40 u due to -pv*tof)
  ctx.ship.object.position.set(0, 0, 0);
  ctx.ship.object.quaternion.identity();
  ctx.ship.velocity.set(200, 0, 0);
  ctx.ship.speed = 200;
  ctx.targets.current = live;
  ctx.input.weaponGroup = 1;
  ctx.input.fireHeld = true;

  let hits = 0;
  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    // Keep ship velocity 200 u/s sideways while firing from origin
    ctx.ship.object.position.set(0, 0, 0);
    ctx.ship.velocity.set(200, 0, 0);
    combat.update(dt);
    for (const e of ctx.events) if (e.type === 'npcHit' && e.ship === live) hits++;
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  ctx.input.fireHeld = false;
  assert.ok(hits >= 3, `sideways-moving player landed ${hits} hits on stationary target (expected >= 3)`);
});

// ---------------------------------------------------------------------------
// B. updateDisabled & updateDrift sync live.ai.velocity to driftVel.
// ---------------------------------------------------------------------------
await check('B1 disabled and dead-stick drifting NPCs sync ai.velocity to driftVel so follow-up shots land', async () => {
  seedBootRandom();
  const dom = installDomStubs();
  const { ctx, systems, binds } = await bootGameSystems();
  const npc = systems.find(([n]) => n === 'npc')[1];
  const combat = systems.find(([n]) => n === 'combat')[1];
  for (const el of dom.walkDom(document.body)) {
    if (el.dataset?.titleAction === 'new') { el.click(); break; }
  }
  dom.dispatchKey('Digit1');
  ctx.flags.paused = false;
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.flags.berthHold = false;
  ctx.world.time = 250;
  ctx.ships.length = 0;

  const rec = ctx.world.recordBanks.freehold.find((r) => r && r.role === 'pirate' && r.bounty > 0);
  ctx.ship.object.position.set(500, 0, 0);
  ctx.ship.object.quaternion.identity();
  const live = binds.spawnLiveShip(ctx, rec, { x: 500, y: 0, z: -320 });
  ctx.ships.push(live);

  // Seed a stale 210 u/s velocity, then mark the ship disabled (simulating mid-flee disable)
  live.ai.velocity.set(210, 0, 0);
  live.state.disabled = true;
  live.state.hull = 4;
  live.state.screen = 0;
  live.state.shell = 0;
  live.state.disabledSince = ctx.world.time - 3; // past overkill window

  const dt = 1 / 60;
  ctx.elapsed += dt;
  ctx.world.time += dt;
  npc.update(dt);
  ctx.lastEvents = ctx.events;
  ctx.events = [];

  assert.ok(
    live.ai.velocity.length() < 15 && live.ai.velocity.distanceTo(live.ai.driftVel) < 1e-5,
    `disabled ai.velocity synced to driftVel (got |v|=${live.ai.velocity.length().toFixed(2)})`,
  );

  // Dead-stick drift also syncs ai.velocity
  live.state.disabled = false;
  live.ai.mode = 'drift';
  live.ai.driftVel.set(0, 0, -8);
  live.ai.velocity.set(210, 0, 0);
  ctx.elapsed += dt;
  ctx.world.time += dt;
  npc.update(dt);
  assert.ok(
    live.ai.velocity.distanceTo(live.ai.driftVel) < 1e-5,
    `drift ai.velocity synced to driftVel (got |v|=${live.ai.velocity.length().toFixed(2)})`,
  );

  // Follow-up fire finishes the disabled hull cleanly
  live.state.disabled = true;
  live.state.hull = 4;
  live.state.screen = 0;
  live.state.shell = 0;
  ctx.ship.object.position.set(500, 0, 0);
  ctx.ship.object.quaternion.identity();
  ctx.ship.velocity.set(0, 0, -80);
  ctx.targets.current = live;
  ctx.input.weaponGroup = 1;
  ctx.input.fireHeld = true;
  for (let i = 0; i < 60 && !live.state.destroyed; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    npc.update(dt);
    combat.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  ctx.input.fireHeld = false;
  assert.equal(live.state.destroyed, true, 'disabled hunt quarry destroyed cleanly by follow-up fire');
});

// ---------------------------------------------------------------------------
// C. Varied pirate haunt routes, gate-bore clearance, and bounty calibration.
// ---------------------------------------------------------------------------
await check('C1 pirateHauntAnchors + ensureRouteClearOfGates keep all 101 systems clear of gates with 0 RNG', () => {
  const realRand = Math.random;
  let draws = 0;
  Math.random = () => { draws++; return 0.5; };
  try {
    let checkedSystems = 0;
    for (const [sysId, def] of Object.entries(SYSTEMS)) {
      if (!def?.station?.position || !Array.isArray(def.gates) || def.gates.length === 0) continue;
      const st = new THREE.Vector3(...def.station.position);
      const gt = new THREE.Vector3(...def.gates[0].position);
      const rf = Array.isArray(def.field?.center) ? new THREE.Vector3(...def.field.center) : null;
      for (let v = 0; v < 4; v++) {
        const anchors = pirateHauntAnchors(st, gt, rf, v);
        assert.equal(anchors.length, 3, `${sysId} variant ${v} produces 3 anchors`);
        const rec = {
          route: anchors.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) })),
          legLens: [],
        };
        ensureRouteClearOfGates(rec, def, st, PIRATE_GATE_CLEARANCE);
        for (const pt of rec.route) {
          assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z), `${sysId} finite`);
          for (const g of def.gates) {
            const d = Math.hypot(pt.x - g.position[0], pt.z - g.position[2]);
            // Only assert gate clearance when the gate isn't closer than 2*minDist to another gate/station
            const stToGate = Math.hypot(st.x - g.position[0], st.z - g.position[2]);
            if (stToGate >= PIRATE_GATE_CLEARANCE + 400) {
              assert.ok(d >= PIRATE_GATE_CLEARANCE - 2, `${sysId} v${v} gate clearance ${d.toFixed(1)} < ${PIRATE_GATE_CLEARANCE}`);
            }
          }
        }
      }
      checkedSystems++;
    }
    assert.ok(checkedSystems >= 100, `verified ${checkedSystems} stationed systems`);
    assert.equal(draws, 0, 'haunt anchor & gate-clearance helpers draw 0 Math.random()');
  } finally {
    Math.random = realRand;
  }
});

await check('C2 Freehold hunt quarries vary haunts away from the Veridian gate and carry calibrated bounties', async () => {
  seedBootRandom();
  const dom = installDomStubs();
  const { ctx, systems } = await bootGameSystems();
  const station = systems.find(([n]) => n === 'station')[1];
  for (const el of dom.walkDom(document.body)) {
    if (el.dataset?.titleAction === 'new') { el.click(); break; }
  }
  dom.dispatchKey('Digit1');
  ctx.flags.paused = false;
  if (!ctx.flags.docked) {
    const sp = SYSTEMS.freehold.station.position;
    ctx.ship.object.position.set(sp[0] + 36, sp[1], sp[2]);
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.input.dockPressed = true;
    station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
    station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
    ctx.input.dockPressed = false;
  }
  assert.equal(ctx.flags.docked, true, 'docked at Freehold Landing');
  const bank = ctx.world.recordBanks.freehold;
  const pirates = bank.filter((r) => r && r.role === 'pirate' && r.bounty > 0);
  assert.equal(pirates.length, 4, '4 featured Freehold pirates');

  const gatePos = SYSTEMS.freehold.gates[0].position;
  for (let i = 0; i < pirates.length; i++) {
    const rec = pirates[i];
    assert.equal(rec.bounty, 450 + i * 75, `cast pirate ${i} bounty = ${450 + i * 75}`);
    assert.ok(rec.bounty < 700, `initial Freehold cast pirate ${i} stays standard tier (< 700)`);
    for (const wp of rec.route) {
      const gDist = Math.hypot(wp.x - gatePos[0], wp.z - gatePos[2]);
      assert.ok(gDist >= PIRATE_GATE_CLEARANCE - 2, `${rec.name} wp gate clearance ${gDist.toFixed(0)} >= ${PIRATE_GATE_CLEARANCE}`);
    }
  }

  // Verify the rendered Jobs board carries varied non-gate-parked haunt phrases
  ctx.stationDesk.selectService('jobs');
  const details = [...dom.walkDom(document.body)]
    .filter((n) => String(n.className).split(' ').includes('job-detail'))
    .map((n) => String(n.textContent))
    .filter((t) => /Last seen: /.test(t) && /lawful work/.test(t));
  assert.ok(details.length >= 2, 'at least 2 hunt cards rendered');
  assert.ok(
    details.every((d) => !/seen near the gate to Veridian Reach/.test(d)),
    `Freehold hunt cards are no longer parked on the Veridian gate: ${details.join(' | ')}`,
  );
  assert.ok(
    details.some((d) => /working the .+ lane/.test(d)) && details.some((d) => /holding near the ore field/.test(d)),
    `Freehold hunt cards include both lane and ore-field haunts: ${details.join(' | ')}`,
  );

  assert.equal(REAVER_REPLENISH.bountyBase, 550, 'replenish base = 550 UU (standard 550 / veteran 1100)');
  assert.equal(REAVER_REPLENISH.interval, 150, 'replenish interval preserved at 150 s');
});

// ---------------------------------------------------------------------------
// D. Active-fire gate-charge disruption & broken-pirate cruise-band flee speed.
// ---------------------------------------------------------------------------
await check('D1 tickEscape active-fire disruption stalls/bleeds gate charge while unhit jumps in JUMP.chargeTime', () => {
  const rec = { id: 'rec-esc', system: 'freehold', classKey: 'cutter', role: 'pirate' };
  const gatePos = SYSTEMS.freehold.gates[0].position.slice();
  const plan = writeEscapePlan(
    rec,
    { ok: true, kind: 'gate', to: 'veridian', dest: gatePos, reason: 'gate' },
    { now: 100, pos: gatePos, sysId: 'freehold' },
  );

  // Spool halfway (1.5 s unhit)
  let tok = '';
  for (let i = 0; i < 15; i++) {
    tok = tickEscape(plan, { dist: 20, dt: 0.1, now: 100 + i * 0.1, canCharge: true, chargeDisrupted: false });
    assert.equal(tok, '');
  }
  const midCharge = plan.charge;
  assert.ok(midCharge >= 1.4 && midCharge < JUMP.chargeTime, `spooled to ${midCharge.toFixed(2)} s`);

  // Sustained weapons fire (chargeDisrupted: true) bleeds spool down and never returns 'gate-ready'
  for (let i = 0; i < 30; i++) {
    tok = tickEscape(plan, { dist: 20, dt: 0.1, now: 102 + i * 0.1, canCharge: true, chargeDisrupted: true });
    assert.equal(tok, '', 'active fire blocks gate-ready');
  }
  assert.equal(plan.charge, 0, 'sustained fire bleeds accrued charge to 0');

  // Once fire stops, unhit runner still completes jump in exact JUMP.chargeTime (2.5 s)
  let readyAt = null;
  for (let i = 1; i <= 30; i++) {
    tok = tickEscape(plan, { dist: 20, dt: 0.1, now: 106 + i * 0.1, canCharge: true, chargeDisrupted: false });
    if (tok === 'gate-ready') { readyAt = i * 0.1; break; }
  }
  assert.ok(readyAt !== null && Math.abs(readyAt - JUMP.chargeTime) <= 0.15, `unhit jump completed at ${readyAt} s`);
});

await check('D2 surrendered fleeing pirate flies at cruise-band speed (<= 210 u/s) and active fire blocks gate jump live', async () => {
  seedBootRandom();
  const dom = installDomStubs();
  const { ctx, systems, binds } = await bootGameSystems();
  const npc = systems.find(([n]) => n === 'npc')[1];
  for (const el of dom.walkDom(document.body)) {
    if (el.dataset?.titleAction === 'new') { el.click(); break; }
  }
  ctx.flags.paused = false;
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.flags.berthHold = false;
  ctx.world.time = 300;
  ctx.ships.length = 0;

  const rec = ctx.world.recordBanks.freehold.find((r) => r && r.role === 'pirate' && r.bounty > 0);
  const gatePos = SYSTEMS.freehold.gates[0].position;
  // Place surrendered fleeing pirate 900 u away from gate and measure sustained flee speed
  const live = binds.spawnLiveShip(ctx, rec, { x: gatePos[0], y: gatePos[1], z: gatePos[2] + 900 });
  live.state.surrendered = true;
  live.ai.surrenderDone = true;
  live.ai.mode = 'flee';
  live.ai.fleeFrom = 'player';
  ctx.ships.push(live);
  ctx.ship.object.position.set(gatePos[0], gatePos[1], gatePos[2] + 1500);

  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    npc.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  const p0 = live.object.position.clone();
  for (let i = 0; i < 60; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    npc.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  const moved1s = live.object.position.distanceTo(p0);
  assert.ok(
    moved1s <= SHIP_CLASSES.cutter.cruise + 2 && moved1s < SHIP_CLASSES.light.cruise,
    `surrendered pirate flee speed ${moved1s.toFixed(1)} u/s <= cutter cruise ${SHIP_CLASSES.cutter.cruise} (< light ${SHIP_CLASSES.light.cruise})`,
  );

  // Now stage the runner inside the gate bore while taking repeated hits (lastHitAt refreshed)
  live.object.position.set(gatePos[0] + 15, gatePos[1], gatePos[2]);
  for (let i = 0; i < 240; i++) { // 4 s > JUMP.chargeTime (2.5 s)
    ctx.elapsed += dt;
    ctx.world.time += dt;
    live.state.lastHitAt = ctx.world.time;
    npc.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  assert.notEqual(rec.state, 'inTransit', 'sustained hits disrupt gate jump beyond JUMP.chargeTime');

  // Stop hitting for 6 s -> runner spools cleanly and jumps out
  for (let i = 0; i < 360 && rec.state !== 'inTransit'; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    npc.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  assert.equal(rec.state, 'inTransit', 'unhit runner still completes gate jump cleanly');
});

// ---------------------------------------------------------------------------
// E. Combat-lease chase throttle opens above creep when target is receding.
// ---------------------------------------------------------------------------
await check('E1 engage lease opens chase throttle when quarry ahead is receding at mid-range', () => {
  installDomStubs();
  window.location.search = '?agent=1';
  const ctx = createCtx({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: {} });
  ctx.config.world = { sunPosition: new THREE.Vector3(0, 0, 5000) };
  ctx.config.ship = { maxSpeed: 240, acceleration: 120, creep: 30, afterburner: { multiplier: 2 }, drift: { realign: 0.8 } };
  ctx.world.currentSystem = 'freehold';
  ctx.world.time = 10;
  ctx.systems = {};
  ctx.station = {};
  ctx.asteroids = { list: [] };
  ctx.flags.paused = false;
  ctx.ship.object = new THREE.Object3D();
  ctx.ship.velocity = new THREE.Vector3(0, 0, -100);
  ctx.ship.speed = 100;
  ctx.player = createShipState('light');
  ctx.agent.optIn = true;

  const record = { id: 'rec-flee', name: 'Runner', role: 'pirate', classKey: 'cutter', bounty: 550 };
  const target = { id: 'rec-flee', record, object: new THREE.Object3D(), state: createShipState('cutter') };
  target.object.position.set(0, 0, -450);
  ctx.ships = [target];
  ctx.targets.current = target;

  const controls = initControls(ctx);
  initAgentApi(ctx);
  const sample = (closing) => {
    const p = target.object.position, o = ctx.ship.object.position;
    const dir = localDir(ctx.ship.object.quaternion, p.x - o.x, p.y - o.y, p.z - o.z);
    ctx.targets.aim = {
      targetId: target.id, system: 'freehold', t: ctx.world.time,
      weaponGroup: ctx.input.weaponGroup, dist: 450, speed: 210, closing,
      bearing: dir, leadBearing: dir,
    };
  };
  sample(95);
  const seq = (window.rimward.observe().control?.seq || 0) + 1;
  assert.equal(
    window.rimward.act({ v: 2, name: 'setCombatIntent', args: { seq, ttl: 30, targetId: target.id, intent: 'engage' } }).ok,
    true,
  );
  for (let i = 0; i < 120; i++) {
    ctx.world.time += 1 / 60;
    sample(95);
    controls.update(1 / 60);
  }
  assert.ok(ctx.input.throttle >= 0.8, `chase throttle opens to ${ctx.input.throttle.toFixed(2)} for receding quarry (was 0.12)`);
});

// ---------------------------------------------------------------------------
// F. Solo starter-hull 3D hunt conversion & 2-hour career pacing check.
// ---------------------------------------------------------------------------
function calcRepairCost(player) {
  const mult = repairClassMultiplier(player.classKey);
  let total = 0;
  for (const [k, rate] of Object.entries(REPAIR_RATES)) {
    const max = player[k + 'Max'] ?? 0;
    const cur = player[k] ?? max;
    total += Math.ceil(Math.max(0, max - cur) * rate * mult);
  }
  return total;
}

await check('F1 fresh starter light hull converts >= 4/5 Freehold hunts solo with healthy 2-hour pacing', async () => {
  const cases = [
    { quarryIndex: 0, nearGateDist: null },
    { quarryIndex: 1, nearGateDist: null },
    { quarryIndex: 2, nearGateDist: null },
    { quarryIndex: 3, nearGateDist: null },
    { quarryIndex: 0, nearGateDist: 350 },
  ];
  const outcomes = [];
  for (const sc of cases) {
    seedBootRandom();
    const dom = installDomStubs();
    const { ctx, systems, binds } = await bootGameSystems();
    const [controls, ship, npc, combat, hud, world, station] =
      ['controls', 'ship', 'npc', 'combat', 'hud', 'world', 'station'].map((k) => systems.find(([n]) => n === k)[1]);

    for (const el of dom.walkDom(document.body)) {
      if (el.dataset?.titleAction === 'new') { el.click(); break; }
    }
    dom.dispatchKey('Digit1');
    ctx.flags.paused = false;
    ctx.agent.optIn = true;
    ctx.asteroids.list = [];
    if (ctx.flags.docked) ctx.stationDesk.undock();
    ctx.flags.docked = false;
    ctx.flags.berthHold = false;
    ctx.world.jumpGraceUntil = 0;
    ctx.world.starterGraceUntil = 0;
    ctx.world.time = 250;

    const pirates = ctx.world.recordBanks.freehold.filter((r) => r && r.role === 'pirate' && r.bounty > 0);
    const rec = pirates[sc.quarryIndex];
    ctx.ships.length = 0;

    const hunt = {
      id: `hunt-freehold-t${sc.quarryIndex}`,
      kind: 'hunt',
      slot: 0,
      originSystem: 'freehold',
      recordId: rec.id,
      target: rec.name,
      reward: rec.bounty,
      state: 'accepted',
      need: 1,
      progress: 0,
      deadline: ctx.world.time + 1200,
      payQuoted: rec.bounty,
    };
    ctx.world.jobs.push(hunt);

    let qPos;
    if (sc.nearGateDist != null) {
      const gp = SYSTEMS.freehold.gates[0].position;
      const sp = SYSTEMS.freehold.station.position;
      const dx = sp[0] - gp[0], dz = sp[2] - gp[2];
      const len = Math.hypot(dx, dz) || 1;
      qPos = { x: gp[0] + (dx / len) * sc.nearGateDist, y: gp[1], z: gp[2] + (dz / len) * sc.nearGateDist };
    } else {
      const wp = rec.route[0];
      qPos = { x: wp.x, y: wp.y, z: wp.z };
    }
    const live = binds.spawnLiveShip(ctx, rec, qPos);
    ctx.ships.push(live);

    const sp = SYSTEMS.freehold.station.position;
    const toStX = sp[0] - qPos.x, toStZ = sp[2] - qPos.z;
    const toStLen = Math.hypot(toStX, toStZ) || 1;
    ctx.ship.object.position.set(qPos.x + (toStX / toStLen) * 320, qPos.y, qPos.z + (toStZ / toStLen) * 320);
    ctx.ship.object.lookAt(qPos.x, qPos.y, qPos.z);
    ctx.ship.object.rotateY(Math.PI);
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 60;
    ctx.targets.current = live;

    const dt = 1 / 60;
    npc.update(dt);
    ctx.scene.updateMatrixWorld();
    ctx.camera.updateMatrixWorld();
    hud.update(dt);

    let seq = (window.rimward.observe().control?.seq || 0) + 1;
    assert.equal(
      window.rimward.act({ v: 2, name: 'setCombatIntent', args: { seq: seq++, ttl: 60, targetId: live.id, intent: 'engage' } }).ok,
      true,
    );

    const creditsBefore = ctx.world.credits;
    let killedAt = null, escapedAt = null, renewT = 0;
    for (let i = 0; i < 180 * 60; i++) {
      ctx.elapsed += dt;
      ctx.world.time += dt;
      renewT += dt;
      controls.update(dt);
      ship.update(dt);
      npc.update(dt);
      combat.update(dt);
      world.update(dt);
      station.update(dt);
      ctx.scene.updateMatrixWorld();
      ctx.camera.updateMatrixWorld();
      hud.update(dt);
      ctx.lastEvents = ctx.events;
      ctx.events = [];

      if (rec.state === 'dead') { killedAt = i / 60; break; }
      if (rec.escapedFrom === 'freehold' || rec.state === 'inTransit') { escapedAt = i / 60; break; }
      if (ctx.player.destroyed) break;

      const st = agentControlStatus(ctx);
      if (st.state !== 'active' && !live.state.destroyed && ctx.ships.includes(live)) {
        ctx.targets.current = live;
        hud.update(0);
        window.rimward.act({ v: 2, name: 'setCombatIntent', args: { seq: seq++, ttl: 60, targetId: live.id, intent: 'engage' } });
      } else if (renewT >= 30 && st.state === 'active') {
        renewT = 0;
        window.rimward.act({ v: 2, name: 'setCombatIntent', args: { seq: seq++, ttl: 60, targetId: live.id, intent: 'engage' } });
      }
    }
    for (let i = 0; i < 60; i++) {
      ctx.elapsed += dt;
      ctx.world.time += dt;
      station.update(dt);
      ctx.lastEvents = ctx.events;
      ctx.events = [];
    }
    const paid = ctx.world.credits - creditsBefore;
    if (killedAt !== null) {
      assert.equal(paid, rec.bounty, `${rec.name} kill credited exact hunt bounty ${rec.bounty} UU (got ${paid})`);
    }
    outcomes.push({
      name: rec.name,
      nearGate: sc.nearGateDist,
      killed: killedAt !== null,
      escaped: escapedAt !== null,
      sec: Number((killedAt ?? escapedAt ?? 180).toFixed(1)),
      paid,
      repair: calcRepairCost(ctx.player),
    });
  }

  const kills = outcomes.filter((o) => o.killed);
  const timeouts = outcomes.filter((o) => !o.killed && !o.escaped);
  const avgCombatSec = kills.reduce((s, o) => s + o.sec, 0) / Math.max(1, kills.length);
  const avgNetPerSortie = outcomes.reduce((s, o) => s + o.paid - o.repair, 0) / outcomes.length;
  // Realistic 2-hour career model: combat + 240 s natural patrol/dock/transit overhead per sortie
  const sortiesPerHr = 3600 / (avgCombatSec + 240);
  const projectedNetPerHr = sortiesPerHr * avgNetPerSortie;
  console.log('    solo starter-hull summary:', JSON.stringify({
    conversion: `${kills.length}/${outcomes.length}`,
    timeouts: timeouts.length,
    avgCombatSec: Number(avgCombatSec.toFixed(1)),
    projectedNetPerHr: Math.round(projectedNetPerHr),
    outcomes,
  }));

  assert.ok(kills.length >= 4, `solo starter hull converted ${kills.length}/${outcomes.length} hunts (expected >= 4/5)`);
  assert.equal(timeouts.length, 0, 'zero shield-regen timeouts');
  assert.ok(
    projectedNetPerHr >= 4500 && projectedNetPerHr <= 12000,
    `projected net UU/hr ${Math.round(projectedNetPerHr)} sits in healthy progression band (4500..12000)`,
  );
});

console.log(`issue-487 hunter combat balance: ${checks} checks passed`);
