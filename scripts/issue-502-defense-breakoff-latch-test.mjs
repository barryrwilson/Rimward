/**
 * Issue #502: defenseSense permanent break-off latch regression suite.
 *
 * Verifies:
 *  1. Pure predicates (`isEngineDisabled`, `criticalDefenseReason`, `shouldReleaseWithdrawal`)
 *     and `REACTIVE_DEFENSE` tuning invariants with zero Math.random() draws.
 *  2. Initial shield break at high hull (e.g. 116/130 = 89% hull, 0/125 shields — #332 Death #2)
 *     does NOT latch permanent break-off; uses bounded evade + reengage and keeps firing.
 *     Wounded hull (<= 60%) with depleted shields (<= 10%) still latches 'defenses' break-off.
 *  3. `engineOut` / `engine <= 30%` on `engage`/`disable` + default `defense: 'evade'`
 *     (#332 Deaths #1 & #3) does NOT latch an unwinnable 30%-crawl break-off: keeps truthful
 *     `movementBlocked: 'engine'` / `modeBlocked: 'engine'`, suppresses drift/burner, turns
 *     under real ship.js physics, and returns sustained fire.
 *  4. Mid-withdrawal `engineOut` (#332 Death #2 follow-on) immediately releases unwinnable
 *     break-off back to `'reengaging'` when not yet clear (`clearSince === null`), while
 *     letting an already-clear disengagement (`clearSince !== null`) finish `'disengaged'`.
 *  5. Stalled non-engineOut break-off on `engage`/`disable` + `evade` releases back to
 *     `'reengaging'` after `maxBreakOff` (6 s) without brisk separation (`closing <= 15 u/s`)
 *     or after the `12 s` hard cap, with an `8 s` retry cooldown, while active brisk separation
 *     still completes `'disengaged'`.
 *  6. Explicit `defense: 'break-off'`, explicit `intent: 'retreat'|'break-off'` (including
 *     completing when actually clear & separating even with `engineOut`, while obstruction
 *     still vetoes clear), `defense: 'off'`, `#299` pursuit critical exit, and capability
 *     discovery / clean `defenseView` telemetry remain intact.
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCtx } from '../src/core/ctx.js';
import { createShipState, REACTIVE_DEFENSE, U } from '../src/game/state.js';
import { localDir, capabilityManifest } from '../src/game/agent-schema.js';
import {
  isEngineDisabled,
  criticalDefenseReason,
  shouldReleaseWithdrawal,
} from '../src/game/agent-defense.js';
import { installDomStubs } from './lib/boot-harness.mjs';
import { initControls, agentControlStatus } from '../src/systems/controls.js';
import { initAgentApi } from '../src/systems/agent-api.js';
import { initShip } from '../src/systems/ship.js';

let checks = 0;
function test(name, fn) {
  fn();
  console.log('PASS', name);
  checks++;
}

function fixture() {
  installDomStubs();
  window.location.search = '?agent=1';
  const ctx = createCtx({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: {} });
  ctx.config.world = { sunPosition: new THREE.Vector3(0, 0, 9000) };
  ctx.world.currentSystem = 'fixture';
  ctx.world.time = 1;
  ctx.systems = {};
  ctx.station = {};
  ctx.asteroids = { list: [] };
  ctx.flags.paused = false;
  ctx.ship.object = new THREE.Object3D();
  ctx.ship.velocity = new THREE.Vector3(0, 0, -80);
  ctx.ship.speed = 80;
  ctx.player = createShipState('light');
  ctx.agent.optIn = true;
  const target = {
    id: 'patrol-502',
    record: { id: 'patrol-502', role: 'patrol', faction: 'freehold', classKey: 'heavy' },
    object: new THREE.Object3D(),
    state: createShipState('heavy'),
  };
  target.object.position.set(0, 0, -260);
  ctx.ships = [target];
  ctx.targets.current = target;
  const controls = initControls(ctx);
  initAgentApi(ctx);
  const api = window.rimward;
  let seq = 0;
  function sample(extra = {}) {
    const p = target.object.position;
    const o = ctx.ship.object.position;
    ctx.targets.aim = {
      targetId: target.id,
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
  const act = (name, args = {}) => api.act({ v: 2, name, args });
  const start = (args = {}) => act('setCombatIntent', {
    seq: ++seq, ttl: 45, targetId: target.id, intent: 'engage', ...args,
  });
  const status = () => agentControlStatus(ctx);
  const tick = (seconds = 1 / 60, fresh = true, extra = {}) => {
    ctx.world.time += seconds;
    if (fresh) sample(extra);
    controls.update(seconds);
  };
  const hit = (data = {}) => {
    ctx.emit('playerHit', { damage: 10, family: 'energy', fromAft: true, ...data });
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  };
  return { ctx, target, act, start, status, tick, sample, hit, api, controls };
}

function flightFixture() {
  const f = fixture();
  f.ctx.config.world.shipSpawn = new THREE.Vector3();
  f.ctx.config.world.stationPosition = new THREE.Vector3(5000, 5000, 5000);
  const flight = initShip(f.ctx);
  f.sample();
  return { ...f, flight };
}

test('pure predicates, tuning constants, and zero RNG draws', () => {
  assert.ok(Object.isFrozen(REACTIVE_DEFENSE));
  assert.equal(REACTIVE_DEFENSE.hull, 0.4);
  assert.equal(REACTIVE_DEFENSE.engine, 0.3);
  assert.equal(REACTIVE_DEFENSE.defenses, 0.1);
  assert.equal(REACTIVE_DEFENSE.defensesHull, 0.6);
  assert.equal(REACTIVE_DEFENSE.maxBreakOff, 6);
  assert.equal(REACTIVE_DEFENSE.breakOffSepSpeed, 15);
  assert.equal(REACTIVE_DEFENSE.withdrawalRetry, 8);

  const origRand = Math.random;
  let draws = 0;
  Math.random = () => { draws++; return origRand(); };
  try {
    assert.equal(isEngineDisabled(null), false);
    assert.equal(isEngineDisabled({ engineOut: true, engine: 100, engineMax: 100 }), true);
    assert.equal(isEngineDisabled({ engineOut: false, engine: 30, engineMax: 100 }), true);
    assert.equal(isEngineDisabled({ engineOut: false, engine: NaN, engineMax: 100 }), true);
    assert.equal(isEngineDisabled({ engineOut: false, engine: 31, engineMax: 100 }), false);
    assert.equal(isEngineDisabled({ engineOut: false, engine: 74, engineMax: 100 }), false);

    // High-hull shield depletion (Death #2: 116/130 = 89% hull, 0/125 shields) is NOT critical.
    assert.equal(criticalDefenseReason({
      hull: 116, hullMax: 130, engine: 74, engineMax: 100, engineOut: false,
      screen: 0, shell: 0, screenMax: 50, shellMax: 75,
    }), '');
    assert.equal(criticalDefenseReason({
      hull: 61, hullMax: 100, engine: 100, engineMax: 100, engineOut: false,
      screen: 0, shell: 0, screenMax: 40, shellMax: 60,
    }), '');
    // Wounded hull (<= 60%) + depleted shields (<= 10%) IS critical ('defenses').
    assert.equal(criticalDefenseReason({
      hull: 60, hullMax: 100, engine: 100, engineMax: 100, engineOut: false,
      screen: 0, shell: 10, screenMax: 40, shellMax: 60,
    }), 'defenses');
    // Critical hull (<= 40%) and corrupt hull denominators remain fail-closed ('hull').
    assert.equal(criticalDefenseReason({
      hull: 40, hullMax: 100, engine: 100, engineMax: 100, engineOut: false,
      screen: 40, shell: 60, screenMax: 40, shellMax: 60,
    }), 'hull');
    assert.equal(criticalDefenseReason({ hull: NaN, hullMax: 100, engine: 100, engineMax: 100 }), 'hull');
    assert.equal(criticalDefenseReason({ hull: 100, hullMax: 0, engine: 100, engineMax: 100 }), 'hull');
    assert.equal(criticalDefenseReason(null), 'hull');
    // Engine disabled still reports 'engine' for callers that want it (e.g. explicit stances).
    assert.equal(criticalDefenseReason({
      hull: 100, hullMax: 100, engine: 24, engineMax: 100, engineOut: true,
      screen: 40, shell: 60, screenMax: 40, shellMax: 60,
    }), 'engine');

    // shouldReleaseWithdrawal guards
    const baseCtx = { world: { time: 20 }, player: { engineOut: false, engine: 100, engineMax: 100 } };
    const baseC = {
      intent: 'engage',
      clearSince: null,
      defense: { stance: 'evade', withdrawal: true, withdrawalSince: 10 },
    };
    assert.equal(shouldReleaseWithdrawal(baseCtx, baseC, { closing: 0 }), true, 'stalled >=6s with closing<=15 releases');
    assert.equal(shouldReleaseWithdrawal(baseCtx, baseC, { closing: 25 }), false, 'brisk separation at 10s (<12s) continues');
    assert.equal(shouldReleaseWithdrawal({ ...baseCtx, world: { time: 22 } }, baseC, { closing: 25 }), true, '12s hard cap releases');
    assert.equal(shouldReleaseWithdrawal({ ...baseCtx, world: { time: 14 } }, baseC, { closing: 0 }), false, 'before 6s does not release');
    assert.equal(shouldReleaseWithdrawal(baseCtx, { ...baseC, clearSince: 19.5 }, { closing: 0 }), false, 'clearSince active never releases');
    assert.equal(shouldReleaseWithdrawal(baseCtx, { ...baseC, intent: 'retreat' }, { closing: 0 }), false, 'explicit retreat never releases');
    assert.equal(shouldReleaseWithdrawal(baseCtx, { ...baseC, intent: 'break-off' }, { closing: 0 }), false, 'explicit break-off never releases');
    assert.equal(shouldReleaseWithdrawal(baseCtx, {
      ...baseC, defense: { ...baseC.defense, stance: 'break-off' },
    }, { closing: 0 }), false, 'explicit defense break-off never releases');
    assert.equal(shouldReleaseWithdrawal({
      world: { time: 10.5 }, player: { engineOut: true, engine: 24, engineMax: 100 },
    }, baseC, { closing: 0 }), true, 'engineOut releases immediately when clearSince is null');
  } finally {
    Math.random = origRand;
  }
  assert.equal(draws, 0, 'zero Math.random() draws');
});

test('Death #2 repro: initial shield break at 89% hull (116/130) does not latch break-off and keeps firing', () => {
  const f = fixture();
  f.ctx.player.hullMax = 130;
  f.ctx.player.hull = 116;
  f.ctx.player.screenMax = 50;
  f.ctx.player.shellMax = 75;
  f.ctx.player.screen = 0;
  f.ctx.player.shell = 0;
  f.ctx.player.engine = 74;
  f.ctx.player.engineOut = false;

  assert.equal(f.start({ defense: 'evade', ttl: 45 }).ok, true);
  let fireSec = 0;
  let breakOffFrames = 0;
  let nextHit = 1.0;
  for (let i = 0; i < 30 * 60; i++) {
    if (f.ctx.world.time >= nextHit) {
      nextHit += 0.9;
      f.hit({ damage: 8, family: 'energy', fromAft: false });
    }
    f.tick(1 / 60, true, { closing: -10 });
    const st = f.status();
    assert.equal(st.owner, 'combat');
    if (st.combat.phase === 'break-off') breakOffFrames++;
    if (f.ctx.input.fireHeld) fireSec += 1 / 60;
  }
  assert.equal(breakOffFrames, 0, 'never latches break-off at 89% hull on shield drop');
  assert.ok(fireSec >= 8, `sustains fire time at 89% hull / 0 shields (got ${fireSec.toFixed(2)} s)`);
});

test('Deaths #1 & #3 repro: engineOut engage+evade does not stall in non-firing break-off and returns fire', () => {
  for (const [label, hull, hullMax, engine, engineOut] of [
    ['Death #1 (35/100 hull, eng 24 OUT)', 35, 100, 24, true],
    ['Death #3 (50/130 hull, eng 27 OUT)', 50, 130, 27, true],
    ['engine <= 30% threshold (eng 30/100)', 90, 100, 30, false],
  ]) {
    const f = fixture();
    f.ctx.player.hullMax = hullMax;
    f.ctx.player.hull = hull;
    f.ctx.player.engine = engine;
    f.ctx.player.engineOut = engineOut;
    f.ctx.player.screen = 0;
    f.ctx.player.shell = 0;

    assert.equal(f.start({ defense: 'evade', ttl: 45 }).ok, true, label);
    let fireSec = 0;
    let breakOffFrames = 0;
    let sawEvading = false;
    let sawEngineBlock = false;
    let nextHit = 1.0;
    for (let i = 0; i < 25 * 60; i++) {
      if (f.ctx.world.time >= nextHit) {
        nextHit += 0.9;
        f.hit({ damage: 6, family: 'energy', fromAft: true });
      }
      f.tick(1 / 60, true, { closing: -40 });
      const st = f.status();
      assert.equal(st.owner, 'combat', `${label} stays active`);
      assert.equal(f.ctx.input.agentBurnerHeld, false, `${label} never requests burner`);
      assert.equal(f.ctx.input.driftHeld, false, `${label} never requests drift`);
      if (st.combat.phase === 'break-off') breakOffFrames++;
      if (st.combat.defense.phase === 'evading') sawEvading = true;
      if (st.combat.movementBlocked === 'engine' && st.combat.defense.modeBlocked === 'engine') sawEngineBlock = true;
      if (f.ctx.input.fireHeld) fireSec += 1 / 60;
    }
    assert.equal(breakOffFrames, 0, `${label}: zero break-off latch frames`);
    assert.equal(sawEvading, true, `${label}: still performs bounded lateral evasion`);
    assert.equal(sawEngineBlock, true, `${label}: reports truthful engine movement/mode block`);
    assert.ok(fireSec >= 6, `${label}: returns sustained fire (got ${fireSec.toFixed(2)} s)`);
  }
});

test('real ship.js physics: engineOut ship starting stern-to-attacker turns around and fires back', () => {
  const f = flightFixture();
  f.ctx.player.hull = 50;
  f.ctx.player.hullMax = 130;
  f.ctx.player.engine = 24;
  f.ctx.player.engineOut = true;
  // Target directly astern (+Z) while player starts facing away at limp speed (~90 u/s).
  f.target.object.position.set(0, 0, 260);
  f.ctx.ship.object.position.set(0, 0, 0);
  f.ctx.ship.velocity.set(0, 0, -90);
  f.ctx.ship.speed = 90;
  const honestSample = () => {
    const p = f.target.object.position;
    const o = f.ctx.ship.object.position;
    const dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z;
    const d = Math.hypot(dx, dy, dz);
    const v = f.ctx.ship.velocity;
    const closing = d > 1e-6 ? (dx * -v.x + dy * -v.y + dz * -v.z) / d : 0;
    f.sample({ speed: 0, closing });
  };
  honestSample();
  assert.equal(f.start({ defense: 'evade', ttl: 45 }).ok, true);
  f.hit({ damage: 10, family: 'energy', fromAft: true });

  let firstFireAt = null;
  let fireFrames = 0;
  let maxLimpedSpeed = 0;
  let sawEngineBlock = false;
  for (let i = 0; i < 16 * 60; i++) {
    if (i > 0 && i % 90 === 0) f.hit({ damage: 5, family: 'energy', fromAft: false });
    f.ctx.world.time += 1 / 60;
    honestSample();
    f.controls.update(1 / 60);
    f.flight.update(1 / 60);
    maxLimpedSpeed = Math.max(maxLimpedSpeed, f.ctx.ship.speed);
    const mb = f.status().combat?.movementBlocked;
    assert.notEqual(f.status().combat?.phase, 'break-off', 'never locks into break-off');
    assert.ok(mb === 'engine' || mb === 'obstructed', `movementBlocked is engine or obstructed (got ${mb})`);
    if (mb === 'engine') sawEngineBlock = true;
    if (f.ctx.input.fireHeld) {
      if (firstFireAt === null) firstFireAt = i / 60;
      fireFrames++;
    }
  }
  assert.equal(sawEngineBlock, true, 'reported engine movement block');
  assert.ok(maxLimpedSpeed < 120, `ship.js actually applied engineOut limp thrust cap (max=${maxLimpedSpeed.toFixed(1)} u/s)`);
  assert.ok(firstFireAt !== null && firstFireAt < 6, `swings 180 deg and opens fire promptly (firstFireAt=${firstFireAt})`);
  assert.ok(fireFrames >= 25, `sustains live fire after turning around (fireFrames=${fireFrames})`);
});

test('mid-withdrawal engineOut immediately releases unwinnable break-off, unless clearSince is already active', () => {
  // Case A: not clear yet (dist=260, closing=-20) -> engineOut releases immediately on the next tick.
  const f = fixture();
  f.ctx.player.hull = 38;
  f.ctx.player.engine = 74;
  f.ctx.player.engineOut = false;
  assert.equal(f.start({ defense: 'evade', ttl: 45 }).ok, true);
  f.hit({ damage: 8, family: 'energy', fromAft: true });
  f.tick(1 / 60, true, { closing: -20 });
  assert.equal(f.status().combat.phase, 'break-off', 'latches break-off while engines are online');
  assert.equal(f.status().combat.defense.reason, 'hull');
  assert.equal(f.ctx.input.fireHeld, false);

  // Aft hit knocks engines offline mid-break-off.
  f.ctx.player.engine = 24;
  f.ctx.player.engineOut = true;
  f.hit({ damage: 12, family: 'energy', fromAft: true });
  f.tick(1 / 60, true, { closing: -20 });
  const after = f.status().combat;
  assert.notEqual(after.phase, 'break-off', 'immediately releases unwinnable break-off on engineOut');
  assert.equal(after.defense.phase, 'reengaging');
  assert.equal(after.defense.reason, 'engine');
  assert.equal(f.ctx.input.fireHeld, true, 'immediately resumes firing when aligned');

  // Case B: already clear and separating (dist=480, closing=+35) -> engineOut lets disengagement finish.
  const g = fixture();
  g.target.object.position.set(0, 0, 480);
  g.ctx.player.hull = 38;
  g.sample({ closing: 35 });
  assert.equal(g.start({ defense: 'evade', ttl: 45 }).ok, true);
  g.hit({ damage: 8, family: 'energy', fromAft: true });
  g.tick(1 / 60, true, { closing: 35 });
  assert.equal(g.status().combat.phase, 'break-off');
  // Engine fails after clearSince is already running: completes 'disengaged'.
  g.ctx.player.engine = 24;
  g.ctx.player.engineOut = true;
  for (let i = 0; i < 130; i++) {
    g.tick(1 / 60, true, { closing: 35 });
    if (g.status().owner !== 'combat') break;
  }
  assert.equal(g.status().owner, 'none');
  assert.equal(g.status().reason, 'disengaged', 'already-clear disengagement still finishes cleanly');
});

test('stalled non-engineOut break-off releases at 6s with 8s retry cooldown, while brisk separation completes', () => {
  // Case A: pursuer matches speed (closing=0, dist=260) -> holds break-off <6s, releases at 6s, fights for 8s.
  const f = fixture();
  f.ctx.player.hull = 35;
  f.ctx.player.engine = 40; // degraded, NOT engineOut
  f.ctx.player.engineOut = false;
  assert.equal(f.start({ defense: 'evade', ttl: 45 }).ok, true);
  f.hit({ damage: 8, family: 'energy', fromAft: false });
  f.tick(1 / 60, true, { closing: 0 });
  assert.equal(f.status().combat.phase, 'break-off');

  // Advance 4.5s: still trying to break off.
  for (let i = 0; i < 270; i++) f.tick(1 / 60, true, { closing: 0 });
  assert.equal(f.status().combat.phase, 'break-off', 'gives break-off a real attempt before 6s');
  assert.equal(f.ctx.input.fireHeld, false);

  // Advance past 6.0s: releases back to reengaging and fires.
  for (let i = 0; i < 100; i++) f.tick(1 / 60, true, { closing: 0 });
  assert.notEqual(f.status().combat.phase, 'break-off', 'stalled break-off releases after 6s');
  assert.equal(f.status().combat.defense.phase, 'reengaging');
  assert.equal(f.ctx.input.fireHeld, true, 'opens fire immediately upon stall release');

  // Hits during the 8s retry cooldown do NOT re-latch break-off.
  for (let i = 0; i < 420; i++) { // 7.0 s
    if (i % 60 === 0) f.hit({ damage: 4, family: 'energy', fromAft: false });
    f.tick(1 / 60, true, { closing: 0 });
    assert.notEqual(f.status().combat.phase, 'break-off', 'does not re-latch break-off during 8s cooldown');
  }
  // Once the 8s cooldown elapses, a fresh hit while still <=40% hull may try break-off again.
  for (let i = 0; i < 70; i++) f.tick(1 / 60, true, { closing: 0 }); // total > 8s since release
  f.hit({ damage: 4, family: 'energy', fromAft: false });
  f.tick(1 / 60, true, { closing: 0 });
  assert.equal(f.status().combat.phase, 'break-off', 'allows retry once 8s cooldown elapses');

  // Case B: brisk separation (closing=30 > 15) stays in break-off past 6s and finishes 'disengaged'.
  const g = fixture();
  g.target.object.position.set(0, 0, 260);
  g.ctx.player.hull = 35;
  g.sample({ closing: 30 });
  assert.equal(g.start({ defense: 'evade', ttl: 45 }).ok, true);
  g.hit({ damage: 8, family: 'energy', fromAft: true });
  g.tick(1 / 60, true, { closing: 30 });
  assert.equal(g.status().combat.phase, 'break-off');
  for (let i = 0; i < 600; i++) {
    g.target.object.position.z += 30 / 60;
    g.tick(1 / 60, true, { closing: 30 });
    if (g.status().owner !== 'combat') break;
  }
  assert.equal(g.status().owner, 'none');
  assert.equal(g.status().reason, 'disengaged', 'brisk separation finishes disengaged without premature abort');

  // Case C: creeping separation (closing=20 > 15, dist fixed at 260) hits 12s hard cap and releases.
  const h = fixture();
  h.ctx.player.hull = 35;
  assert.equal(h.start({ defense: 'evade', ttl: 45 }).ok, true);
  h.hit({ damage: 8, family: 'energy', fromAft: true });
  h.tick(1 / 60, true, { closing: 20 });
  assert.equal(h.status().combat.phase, 'break-off');
  for (let i = 0; i < 420; i++) h.tick(1 / 60, true, { closing: 20 }); // 7s: still breaking off
  assert.equal(h.status().combat.phase, 'break-off', 'brisk closing>15 holds past 6s');
  for (let i = 0; i < 310; i++) h.tick(1 / 60, true, { closing: 20 }); // >12s total
  assert.notEqual(h.status().combat.phase, 'break-off', '12s hard cap releases when clearSince never starts');
});

test('explicit stances/intents, engineOut separation completion, #299 pursuit, and clean defenseView preserved', () => {
  // Explicit defense 'break-off' NEVER flips back to attack even with engineOut and past 12s.
  const a = fixture();
  a.ctx.player.engineOut = true;
  a.ctx.player.engine = 20;
  assert.equal(a.start({ defense: 'break-off', ttl: 45 }).ok, true);
  a.hit({ damage: 6, family: 'energy', fromAft: true });
  for (let i = 0; i < 800; i++) { // 13.3 s
    a.tick(1 / 60, true, { closing: 0 });
    assert.equal(a.status().combat.phase, 'break-off');
    assert.equal(a.ctx.input.fireHeld, false);
  }
  // Once explicit break-off ACTUALLY separates past clear range, engineOut no longer vetoes 'disengaged'.
  a.target.object.position.set(0, 0, 500);
  for (let i = 0; i < 130; i++) {
    a.tick(1 / 60, true, { closing: 20 });
    if (a.status().owner !== 'combat') break;
  }
  assert.equal(a.status().reason, 'disengaged', 'explicit break-off completes when clear despite engineOut');

  // Explicit retreat completes with engineOut when clear, but obstruction still vetoes clear.
  const b = fixture();
  b.ctx.player.engineOut = true;
  b.target.object.position.set(0, 0, 500);
  b.ctx.asteroids.list = [{ id: 0, position: new THREE.Vector3(0, 0, -40), radius: 25 }];
  b.sample({ closing: 20 });
  assert.equal(b.start({ intent: 'retreat', ttl: 45 }).ok, true);
  for (let i = 0; i < 320; i++) b.tick(1 / 60, true, { closing: 20 });
  assert.equal(b.status().owner, 'combat', 'obstruction still vetoes retreat completion');
  b.ctx.asteroids.list = [];
  for (let i = 0; i < 320; i++) {
    b.tick(1 / 60, true, { closing: 20 });
    if (b.status().owner !== 'combat') break;
  }
  assert.equal(b.status().reason, 'retreated', 'explicit retreat completes once unobstructed despite engineOut');

  // #299 pursuit critical hull withdrawal with healthy engines still terminates pursuit.
  const c = fixture();
  c.target.object.position.set(0, 0, -(U.TARGET_RANGE + 150));
  c.sample();
  c.target.object.position.set(0, 0, -300);
  c.sample();
  assert.equal(c.start({ defense: 'evade', ttl: 45 }).ok, true);
  c.target.object.position.set(0, 0, -(U.TARGET_RANGE + 150));
  c.tick();
  assert.equal(c.status().combat.phase, 'pursuit');
  c.ctx.player.hull = 10;
  c.hit({ damage: 50, family: 'energy', fromAft: false });
  c.tick();
  c.tick(1 / 60, false);
  assert.notEqual(c.status().owner, 'combat', '#299 pursuit critical hull withdrawal still ends lease');

  // Clean defenseView telemetry: no internal timer fields leaked; manifest updated.
  const d = fixture();
  d.start({ defense: 'evade', ttl: 45 });
  d.hit({ damage: 6, family: 'energy', fromAft: false });
  d.tick();
  const view = d.api.observe().control.combat.defense;
  assert.equal(Object.hasOwn(view, 'withdrawalSince'), false);
  assert.equal(Object.hasOwn(view, 'withdrawalBlockedUntil'), false);
  assert.equal(Object.hasOwn(view, 'withdrawal'), false);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(view))), JSON.stringify(view));

  const m = capabilityManifest();
  assert.equal(m.version, 2);
  assert.match(m.commands.setCombatIntent.defense.tuning, /hull <=60%/);
  assert.match(m.commands.setCombatIntent.defense.tuning, /engineOut/);
});

console.log(`PASS issue-502 defense break-off latch (${checks} groups)`);
