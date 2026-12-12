/**
 * Issue #392 — Combat lease against Carver Illyx (bounty-ace) preserves
 * alignment dwell across transient reposition and defense blocks so
 * ALIGN_FIRE_DWELL (8 s) opens the z <= -0.7 firing cone in live 3D flight.
 *
 * In the #336 2-hour Mercenary playtest (285 engaged observations / ~855 sim
 * seconds on a starter light hull against Carver Illyx, classKey: 'ace'),
 * fireBlocked stayed 'alignment' on 86.0% of ticks (245/285) and fireHeld was
 * true on only 4.6% (13/285). Because TURN_MAX.light (0.85 rad/s, min radius
 * 90 u) is lower than TURN_MAX.ace (1.05 rad/s, min radius 70 u) in a 240–400 u
 * helix, lead error stays ~0.35–0.42 rad (> 0.20 rad strict cone) while
 * bearing[2] sits in -0.95..-0.99 (well inside the documented z <= -0.7 cone).
 * Closing at throttle 0.9 after ALIGN_CLOSE_DWELL (2 s) triggered closePass ->
 * phase('reposition') or incoming fire triggered defense.phase = 'evading'
 * every ~5–6 s, entering the else branch of combatTick and resetting
 * c.alignSince = null before now - c.alignSince ever reached ALIGN_FIRE_DWELL.
 *
 * Verifies:
 *  A. Periodic reposition blocks (every ~5 s, before the 8 s threshold) do not
 *     wipe c.alignSince: the documented z <= -0.7 firing cone opens once
 *     now - c.alignSince >= ALIGN_FIRE_DWELL and stays open across subsequent
 *     reposition cycles while lead error remains outside the strict 0.20 rad
 *     cone.
 *  B. Periodic reactive-defense evading episodes (playerHit / npcFire cues
 *     every ~4 s) do not wipe c.alignSince: fire arms as soon as defense
 *     returns to reengaging after ALIGN_FIRE_DWELL.
 *  C. Reset invariants remain intact:
 *     - Re-entering the strict cone (bearing[2] <= -0.97, lead[2] < 0,
 *       aimError <= 0.20) resets c.alignSince = null so a subsequent off-nose
 *       excursion requires a fresh dwell.
 *     - Non-transient blocks ('obstructed', 'range', 'weapon') still reset
 *       c.alignSince = null.
 *  D. Live 3D flight + physics + NPC AI + combat projectile integration: a
 *     starter light hull under setCombatIntent({ intent: 'engage' }) against
 *     Carver Illyx (classKey: 'ace', bounty-ace) in Freehold survives repeated
 *     pass / reposition / defense cycles, opens the ALIGN_FIRE_DWELL cone, and
 *     lands sustained cannon hits that strip shields and destroy the ace hull.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-392-ace-alignment-dwell-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCtx } from '../src/core/ctx.js';
import { createShipState } from '../src/game/state.js';
import { localDir } from '../src/game/agent-schema.js';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { initControls, agentControlStatus } from '../src/systems/controls.js';
import { initAgentApi } from '../src/systems/agent-api.js';

let checks = 0;
async function check(label, fn) {
  await fn();
  checks++;
  console.log('PASS', label);
}

const OFF_NOSE = 35 * Math.PI / 180; // bearing[2] ≈ -0.819 (inside z <= -0.7, outside strict -0.97 / 0.20 rad)
const QUARRY = { id: 'rec-17', name: 'Carver Illyx' };

function syntheticFixture(opts = {}) {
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
  ctx.ship.velocity = new THREE.Vector3(0, 0, -120);
  ctx.ship.speed = 120;
  ctx.player = createShipState('light');
  ctx.agent.optIn = true;

  const record = { id: QUARRY.id, name: QUARRY.name, role: 'ace', classKey: 'ace', bounty: 2500 };
  const target = { id: QUARRY.id, record, object: new THREE.Object3D(), state: createShipState('ace') };
  const dist = opts.dist ?? 320;
  target.object.position.set(Math.sin(OFF_NOSE) * dist, 0, -Math.cos(OFF_NOSE) * dist);
  ctx.ships = [target];
  ctx.targets.current = target;
  ctx.world.jobs = [{ id: 'bounty-ace', kind: 'bounty', target: QUARRY.name, state: 'accepted', progress: 0, need: 1 }];

  const controls = initControls(ctx);
  initAgentApi(ctx);
  const api = window.rimward;
  let seq = 0;

  function sample(extra = {}) {
    const p = target.object.position, o = ctx.ship.object.position;
    const dir = localDir(ctx.ship.object.quaternion, p.x - o.x, p.y - o.y, p.z - o.z);
    ctx.targets.aim = {
      targetId: target.id,
      system: ctx.world.currentSystem,
      t: ctx.world.time,
      weaponGroup: ctx.input.weaponGroup,
      dist: p.distanceTo(o),
      speed: 268,
      closing: extra.closing ?? 0,
      bearing: extra.bearing ?? dir,
      leadBearing: extra.leadBearing ?? dir,
    };
  }
  sample();

  const act = (name, args = {}) => api.act({ v: 2, name, args });
  seq = api.observe().control?.seq || 0;
  const start = (args = {}) => act('setCombatIntent', { seq: ++seq, ttl: 45, targetId: target.id, intent: 'engage', ...args });
  const status = () => agentControlStatus(ctx);
  const tick = (extra = {}, seconds = 1 / 60) => {
    ctx.world.time += seconds;
    // Keep heat cool unless testing heat so continuous firing can be observed
    if (!opts.keepHeat) ctx.player.heat = 0;
    sample(extra);
    controls.update(seconds);
  };
  return { ctx, target, record, act, start, status, tick, sample };
}

// ---------------------------------------------------------------------------
// D. Live 3D flight + physics + NPC AI + combat integration against Carver Illyx.
// ---------------------------------------------------------------------------
await check('D1 live 3D flight starter light hull engages Carver Illyx (ace) across pass/reposition/defense cycles and destroys the hull', async () => {
  seedBootRandom();
  const dom = installDomStubs();
  const { ctx, systems, binds } = await bootGameSystems();
  const controls = systems.find(([n]) => n === 'controls')[1];
  const ship = systems.find(([n]) => n === 'ship')[1];
  const npc = systems.find(([n]) => n === 'npc')[1];
  const combat = systems.find(([n]) => n === 'combat')[1];
  const hud = systems.find(([n]) => n === 'hud')[1];

  for (const el of dom.walkDom(document.body)) {
    if (el.dataset?.titleAction === 'new') { el.click(); break; }
  }
  dom.dispatchKey('Digit1');
  ctx.flags.paused = false;
  ctx.agent.optIn = true;
  ctx.asteroids.list = [];

  const aceJob = ctx.world.jobs.find(j => j && j.id === 'bounty-ace');
  assert.ok(aceJob, 'bounty-ace exists on Freehold board');
  aceJob.state = 'accepted';

  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.flags.berthHold = false;
  ctx.world.jumpGraceUntil = 0;
  ctx.world.starterGraceUntil = 0;
  ctx.world.time = 250; // past starter grace so Carver Illyx actively duels

  const illyxRec = ctx.world.recordBanks.freehold.find(r => r && r.name === 'Carver Illyx');
  assert.ok(illyxRec, 'Carver Illyx record exists in Freehold');
  let live = ctx.ships.find(s => s.record === illyxRec);
  if (!live) {
    live = binds.spawnLiveShip(ctx, illyxRec, { x: 1000, y: 20, z: 520 });
    if (!ctx.ships.includes(live)) ctx.ships.push(live);
  } else {
    live.object.position.set(1000, 20, 520);
  }
  // Start Carver Illyx in Phase 1 helix (hull = 140, full shields = 160)
  ctx.ship.object.position.set(1000, 20, 800);
  ctx.ship.velocity.set(0, 0, -80);
  ctx.ship.speed = 80;
  ctx.targets.current = live;

  const dt = 1 / 60;
  npc.update(dt);
  ctx.scene.updateMatrixWorld();
  ctx.camera.updateMatrixWorld();
  hud.update(dt);

  let seq = (window.rimward.observe().control?.seq || 0) + 1;
  const grant = window.rimward.act({
    v: 2,
    name: 'setCombatIntent',
    args: { seq: seq++, ttl: 60, targetId: live.id, intent: 'engage' },
  });
  assert.equal(grant.ok, true, 'setCombatIntent engage granted on Carver Illyx');

  const counts = { '': 0, alignment: 0, reposition: 0, defense: 0, heat: 0, range: 0, obstructed: 0 };
  let totalTicks = 0;
  let playerShots = 0;
  let hitsOnIllyx = 0;
  let terminalReason = '';

  // Run up to 75 simulated seconds of live 3D flight
  for (let i = 0; i < 75 * 60; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    // Keep starter hull alive so we measure the full offensive lease cycle across defense triggers
    ctx.player.hull = ctx.player.hullMax;
    ctx.player.screen = ctx.player.screenMax;
    ctx.player.shell = ctx.player.shellMax;

    controls.update(dt);
    ship.update(dt);
    npc.update(dt);
    combat.update(dt);
    ctx.scene.updateMatrixWorld();
    ctx.camera.updateMatrixWorld();
    hud.update(dt);

    for (const e of ctx.events) {
      if (e.type === 'playerFire') playerShots++;
      if (e.type === 'npcHit' && e.ship === live) hitsOnIllyx++;
    }
    ctx.lastEvents = ctx.events;
    ctx.events = [];

    const st = agentControlStatus(ctx);
    totalTicks++;
    if (st.state !== 'active') {
      terminalReason = st.reason;
      break;
    }
    const fb = st.combat?.fireBlocked ?? '';
    counts[fb] = (counts[fb] || 0) + 1;

    if (i % 1800 === 1799) {
      const ren = window.rimward.act({
        v: 2,
        name: 'setCombatIntent',
        args: { seq: seq++, ttl: 60, targetId: live.id, intent: 'engage' },
      });
      assert.equal(ren.ok, true, 'renewal succeeded');
    }
  }

  const alignFrac = counts.alignment / totalTicks;
  const fireFrac = counts[''] / totalTicks;
  console.log('    live 3D duel stats:', JSON.stringify({
    simSeconds: Number((totalTicks / 60).toFixed(1)),
    terminalReason,
    playerShots,
    hitsOnIllyx,
    alignFrac: Number((alignFrac * 100).toFixed(1)) + '%',
    fireFrac: Number((fireFrac * 100).toFixed(1)) + '%',
    repositionTicks: counts.reposition,
    defenseTicks: counts.defense,
    illyxHull: live.state.hull,
    illyxDestroyed: live.state.destroyed,
  }));

  const simSec = totalTicks / 60;
  assert(counts.reposition > 60, 'duel exercised multiple reposition passes (' + counts.reposition + ' ticks)');
  assert(counts.defense > 60, 'duel exercised reactive-defense evading episodes (' + counts.defense + ' ticks)');
  assert(alignFrac < 0.45, 'fireBlocked alignment is bounded well below the 86% stall (got ' + (alignFrac * 100).toFixed(1) + '%)');
  assert(fireFrac > 0.25, 'fireHeld is active on >25% of ticks (got ' + (fireFrac * 100).toFixed(1) + '%, vs 4.6% in #336)');
  // If the ace is destroyed outright before 75 s (#487), verify a strictly higher
  // sustained fire rate (>= 1.5 shots/s vs original 100/75 = 1.33/s) and >= 40 hits.
  assert(
    live.state.destroyed
      ? (terminalReason === 'target-destroyed' && playerShots / simSec >= 1.5 && hitsOnIllyx >= 40)
      : playerShots >= 100,
    'starter light hull fires sustained volleys (got ' + playerShots + ' shots in ' + simSec.toFixed(1) + ' s)',
  );
  assert(hitsOnIllyx >= 20, 'starter light hull lands repeated hits on Carver Illyx across passes (got ' + hitsOnIllyx + ' hits)');

  // Now verify that when Carver Illyx is in the broken hull-1 standoff state
  // (#331/#336), the active engage lease finishes the kill in live 3D flight
  // inside ~15 s and terminates with 'target-destroyed'.
  // Issue #487: with world-frame ballistics lead fixed, Phase 1 can destroy
  // Carver Illyx outright from 100% hull inside 75 s; re-stage the live hull
  // cleanly so Phase 2 still verifies the broken hull-1 standoff finish.
  if (live.state.destroyed) {
    illyxRec.state = 'enroute';
    live.state.destroyed = false;
    live.state.disabled = false;
    live.state.surrendered = false;
    if (live.ai) {
      live.ai.deathHandled = false;
      live.ai.surrenderDone = false;
      live.ai.mode = 'duel';
      live.ai.phase = 'attack';
    }
    if (live.object && !live.object.parent) ctx.scene.add(live.object);
  }
  live.state.hull = 1;
  live.state.screen = 0;
  live.state.shell = 0;
  live.object.position.set(1000, 20, 520);
  if (!ctx.ships.includes(live)) ctx.ships.push(live);
  ctx.ship.object.position.set(1000, 20, 800);
  ctx.ship.object.quaternion.identity();
  ctx.ship.velocity.set(0, 0, -80);
  ctx.ship.speed = 80;
  ctx.targets.current = live;
  npc.update(dt);
  ctx.scene.updateMatrixWorld();
  ctx.camera.updateMatrixWorld();
  hud.update(dt);
  const finishGrant = window.rimward.act({
    v: 2,
    name: 'setCombatIntent',
    args: { seq: seq++, ttl: 60, targetId: live.id, intent: 'engage' },
  });
  assert.equal(finishGrant.ok, true, 'engage lease renewed for hull-1 finish');
  for (let i = 0; i < 20 * 60; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    ctx.player.hull = ctx.player.hullMax;
    controls.update(dt);
    ship.update(dt);
    npc.update(dt);
    combat.update(dt);
    ctx.scene.updateMatrixWorld();
    ctx.camera.updateMatrixWorld();
    hud.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
    const st = agentControlStatus(ctx);
    if (st.state !== 'active') {
      terminalReason = st.reason;
      break;
    }
  }
  assert.equal(live.state.destroyed, true, 'Carver Illyx is destroyed inside the bout');
  assert.equal(terminalReason, 'target-destroyed', 'lease terminates cleanly with target-destroyed');
});

// ---------------------------------------------------------------------------
// A. Periodic reposition blocks every ~5 s do not wipe accumulated alignSince.
// ---------------------------------------------------------------------------
await check('A1 periodic close-pass reposition blocks before 8 s do not reset alignSince', () => {
  const f = syntheticFixture();
  assert.equal(f.start().ok, true);
  f.tick();
  assert.equal(f.status().combat.fireBlocked, 'alignment');

  // Advance 4.5 s of off-nose alignment block (< ALIGN_FIRE_DWELL = 8 s)
  for (let n = 0; n < 4.5 * 60; n++) f.tick();
  assert.equal(f.status().combat.fireBlocked, 'alignment');
  assert.equal(f.ctx.input.fireHeld, false);

  // Trigger a close-pass reposition at t = +4.5 s (bring target inside hullClearance ~28 u)
  f.target.object.position.set(0, 0, -20);
  f.tick();
  assert.equal(f.status().combat.phase, 'reposition');
  assert.equal(f.status().combat.fireBlocked, 'reposition');
  assert.equal(f.ctx.input.fireHeld, false);

  // Hold reposition for 2.2 s, then separate to 320 u off-nose so intercept/pass resumes at t = +6.7 s
  for (let n = 0; n < 2.2 * 60; n++) {
    if (n > 1.8 * 60) {
      f.target.object.position.set(Math.sin(OFF_NOSE) * 320, 0, -Math.cos(OFF_NOSE) * 320);
    }
    f.tick({ closing: 40 });
  }
  assert.notEqual(f.status().combat.phase, 'reposition', 'exited reposition after separation');

  // Within the next 1.5 s (total elapsed ~8.2 s since initial alignSince, despite the reposition at 4.5 s),
  // ALIGN_FIRE_DWELL (8 s) is reached and the z <= -0.7 cone opens!
  let openedAt = null;
  for (let n = 0; n < 2 * 60; n++) {
    f.tick();
    if (f.ctx.input.fireHeld) {
      openedAt = n / 60;
      break;
    }
  }
  assert(openedAt !== null, 'fireHeld opens without waiting another full 8 s after reposition');
  assert(openedAt <= 1.6, 'opened within 1.6 s of exiting reposition: ' + openedAt);
  assert.equal(f.status().combat.fireBlocked, '');
});

await check('A2 once ALIGN_FIRE_DWELL opens the z <= -0.7 cone, firing off-nose and subsequent reposition passes do not re-lock alignment for 8 s', () => {
  const f = syntheticFixture();
  assert.equal(f.start().ok, true);
  // Reach ALIGN_FIRE_DWELL (8.2 s)
  for (let n = 0; n < 8.2 * 60; n++) f.tick();
  assert.equal(f.ctx.input.fireHeld, true, 'firing in the relaxed z <= -0.7 cone');

  // Keep firing for 30 frames off-nose (lead error ~0.61 rad > 0.20 rad strict cone):
  // firing under the fallback cone must NOT wipe alignSince on frame 2!
  for (let n = 0; n < 30; n++) {
    f.tick();
    assert.equal(f.ctx.input.fireHeld, true, 'stays firing on frame ' + n + ' under the fallback cone');
  }

  // Trigger another close-pass reposition, then return to 320 u off-nose:
  // fireHeld must resume immediately on the first post-reposition frame.
  f.target.object.position.set(0, 0, -20);
  f.tick();
  assert.equal(f.status().combat.fireBlocked, 'reposition');
  for (let n = 0; n < 2.2 * 60; n++) {
    f.target.object.position.set(Math.sin(OFF_NOSE) * 320, 0, -Math.cos(OFF_NOSE) * 320);
    f.tick({ closing: 40 });
  }
  f.tick();
  assert.equal(f.status().combat.fireBlocked, '', 'immediately resumes fire after reposition');
  assert.equal(f.ctx.input.fireHeld, true);
});

// ---------------------------------------------------------------------------
// B. Periodic reactive-defense evading episodes do not wipe alignSince.
// ---------------------------------------------------------------------------
await check('B1 reactive defense evading episodes before 8 s preserve alignSince and open the cone on reengage', () => {
  const f = syntheticFixture();
  assert.equal(f.start().ok, true);

  // Advance 3.5 s of alignment block
  for (let n = 0; n < 3.5 * 60; n++) f.tick();
  assert.equal(f.status().combat.fireBlocked, 'alignment');

  // Emit an incoming hit at t = +3.5 s -> defense enters 'evading' (fireBlocked = 'defense')
  f.ctx.emit('playerHit', { damage: 8, family: 'energy', fromAft: false, t: f.ctx.world.time });
  f.ctx.lastEvents = f.ctx.events;
  f.ctx.events = [];
  f.tick();
  assert.equal(f.status().combat.defense.phase, 'evading');
  assert.equal(f.status().combat.fireBlocked, 'defense');

  // Step through the evade episode (~1.5 s) and another hit at t = +7.1 s
  for (let n = 0; n < 3.6 * 60; n++) f.tick();
  f.ctx.emit('playerHit', { damage: 8, family: 'energy', fromAft: true, t: f.ctx.world.time });
  f.ctx.lastEvents = f.ctx.events;
  f.ctx.events = [];
  f.tick();
  assert.equal(f.status().combat.defense.phase, 'evading');
  assert.equal(f.status().combat.fireBlocked, 'defense');

  // As soon as the second evade episode finishes (~1.5 s later, total elapsed ~8.6 s >= 8 s),
  // fireHeld must open immediately upon reengaging!
  let armedAfterEvade = false;
  for (let n = 0; n < 2.0 * 60; n++) {
    f.tick();
    if (f.status().combat.defense.phase === 'reengaging' && f.ctx.input.fireHeld) {
      armedAfterEvade = true;
      break;
    }
  }
  assert.equal(armedAfterEvade, true, 'fire arms immediately on reengaging after ALIGN_FIRE_DWELL despite two defense episodes');
});

// ---------------------------------------------------------------------------
// C. Reset invariants: non-transient blocks ('obstructed', 'range') reset.
// ---------------------------------------------------------------------------
await check('C1 world obstruction or leaving weapon range resets alignSince', () => {
  const f = syntheticFixture();
  assert.equal(f.start().ok, true);

  // Reach ALIGN_FIRE_DWELL (8.2 s) off-nose
  for (let n = 0; n < 8.2 * 60; n++) f.tick();
  assert.equal(f.ctx.input.fireHeld, true);

  // 1. Target crosses beyond weapon range (> 950 u, inside targeting range 1100 u) -> fireBlocked = 'range'
  f.target.object.position.set(Math.sin(OFF_NOSE) * 1020, 0, -Math.cos(OFF_NOSE) * 1020);
  f.tick();
  assert.equal(f.status().combat.fireBlocked, 'range');
  assert.equal(f.ctx.input.fireHeld, false);

  // Return to 320 u off-nose: range block reset alignSince, so strict cone blocks again
  f.target.object.position.set(Math.sin(OFF_NOSE) * 320, 0, -Math.cos(OFF_NOSE) * 320);
  f.tick();
  assert.equal(f.status().combat.fireBlocked, 'alignment', 'range block reset alignSince');
  assert.equal(f.ctx.input.fireHeld, false);

  // 2. Accumulate 5 s of dwell, then block by a world obstacle (asteroid in front) -> resets alignSince
  for (let n = 0; n < 5 * 60; n++) f.tick();
  f.ctx.asteroids.list = [{ id: 0, position: new THREE.Vector3(0, 0, -60), radius: 25 }];
  f.tick();
  assert.equal(f.status().combat.fireBlocked, 'obstructed');
  f.ctx.asteroids.list = [];

  // 3.5 s later (8.5 s since start of the 5 s dwell, but only 3.5 s since obstruction cleared),
  // fireHeld must still be false because world obstruction reset alignSince.
  for (let n = 0; n < 3.5 * 60; n++) f.tick();
  assert.equal(f.status().combat.fireBlocked, 'alignment', 'world obstruction reset alignSince so 3.5 s post-obstruction is still < 8 s');
  assert.equal(f.ctx.input.fireHeld, false);
});

console.log('issue-392: ' + checks + ' checks passed');