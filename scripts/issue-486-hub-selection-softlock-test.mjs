/**
 * Issue #486 regression suite:
 * Manual Lamplighter Hub fly-through slipstream hold + Agent API v2 visibility,
 * destination selection, and abort without deep-space drift or softlock.
 *
 * Verifies:
 *  1. Schema & capability manifest expose `selectGateDestination` and
 *     `abortGateSelection` under `pilot` with v2 parity and zero forbidden/extra roles.
 *  2. Inactive, docked, paused, berthHold, and opt-out gating agree 1:1 between
 *     `observe().availability` and `act()` refusals.
 *  3. Manual high-speed + afterburner fly-through of Freehold's multi-destination
 *     Lamplighter Hub enters `ctx.gate.selecting === true`, immediately freezes
 *     ship position/velocity (`speed === 0`, `burnerActive === false`) without
 *     writing `ctx.input.throttle`, holds at `SELECT_HOLD_PROGRESS` across
 *     sustained ticks with zero drift, and publishes bounded JSON-plain
 *     `observe().gate.selecting` + `observe().gate.selectRoutes`.
 *  4. Fail-closed Agent API validation rejects missing/invalid/prototype/inherited
 *     `dest`, unlisted systems, unknown systems, and standing-refused destinations
 *     while keeping the selector intact; `observe().gate.selectRoutes` strips
 *     non-SYSTEMS/reserved/duplicate entries and returns a fresh defensive copy.
 *  5. `abortGateSelection` exits synchronously, clears `selecting`/`jumping`,
 *     places the ship clear of the bore facing inward without re-triggering,
 *     restores flight/helm availability, and rejects repeat calls as `inactive`.
 *  6. `selectGateDestination` clears `selecting` synchronously (preventing
 *     double-dispatch or select-then-abort races), resumes slipstream progress
 *     without resetting to 0, hides the selector panel, and completes the jump
 *     to the chosen hub destination (`fh_meridian`).
 *  7. Player death (`ctx.player.destroyed`) cleanly clears an active selector
 *     instead of trapping the death flow behind `ctx.gate.selecting`.
 *
 * Usage:
 *   node --import ./scripts/with-css-stub.mjs scripts/issue-486-hub-selection-softlock-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { JUMP } from '../src/game/state.js';
import { SELECT_HOLD_PROGRESS } from '../src/game/jump.js';
import {
  VERSION,
  COMMAND_NAMES,
  isAuthoredCommand,
  isLiveCommand,
  isForbiddenName,
  capabilityManifest,
} from '../src/game/agent-schema.js';

let seed = 486;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const { SYSTEMS } = binds;

const DT = 1 / 60;
function tick(n = 1) {
  for (let i = 0; i < n; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, sys] of systems) sys.update?.(DT);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function findByClass(root, cls) {
  const out = [];
  for (const n of dom.walkDom(root)) {
    if (typeof n.className === 'string' && n.className.split(/\s+/).includes(cls)) out.push(n);
  }
  return out;
}

// Start a fresh session (Greenhand in Freehold).
for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') { node.click(); break; }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
tick(30);
ctx.agent.optIn = true;

const rw = globalThis.window.rimward;
const observe = () => rw.observe();
const act = (name, args = {}) => rw.act({ v: 2, name, args });

// ---------------------------------------------------------------------------
// 1. Schema & capability manifest pins
// ---------------------------------------------------------------------------
{
  assert.equal(VERSION, 2, 'Agent API remains v2');
  for (const cmd of ['selectGateDestination', 'abortGateSelection']) {
    assert.ok(COMMAND_NAMES.includes(cmd), `${cmd} in COMMAND_NAMES`);
    assert.equal(isAuthoredCommand(cmd), true, `${cmd} is authored`);
    assert.equal(isLiveCommand(cmd), true, `${cmd} is live`);
    assert.equal(isForbiddenName(cmd), false, `${cmd} is not forbidden`);
  }
  const manifest = capabilityManifest();
  assert.equal(Object.keys(manifest.roles).length, 10, 'role count unchanged (10)');
  assert.ok(manifest.roles.pilot.commands.includes('selectGateDestination'), 'pilot role lists selectGateDestination');
  assert.ok(manifest.roles.pilot.commands.includes('abortGateSelection'), 'pilot role lists abortGateSelection');
  assert.ok(manifest.commands.selectGateDestination?.args?.dest, 'selectGateDestination spec documents dest arg');
  assert.ok(manifest.commands.abortGateSelection?.args, 'abortGateSelection spec present');
  console.log('PASS 1: Schema & capability manifest pins');
}

// ---------------------------------------------------------------------------
// 2. Inactive, docked, paused, berthHold, and opt-out gating + availability parity
// ---------------------------------------------------------------------------
{
  const snap = observe();
  assert.equal(snap.gate.selecting, false, 'inactive observe().gate.selecting is false');
  assert.deepEqual(snap.gate.selectRoutes, [], 'inactive observe().gate.selectRoutes is empty array');
  assert.deepEqual(snap.availability.selectGateDestination, { ok: false, reason: 'inactive' });
  assert.deepEqual(snap.availability.abortGateSelection, { ok: false, reason: 'inactive' });

  const rSel = act('selectGateDestination', { dest: 'fh_haven' });
  assert.equal(rSel.ok, false);
  assert.equal(rSel.token, 'inactive', 'inactive selectGateDestination refuses inactive');
  const rAbort = act('abortGateSelection');
  assert.equal(rAbort.ok, false);
  assert.equal(rAbort.token, 'inactive', 'inactive abortGateSelection refuses inactive');

  // Docked gating parity
  ctx.flags.docked = true;
  const dockSnap = observe();
  assert.equal(dockSnap.availability.selectGateDestination.reason, 'docked');
  assert.equal(dockSnap.availability.abortGateSelection.reason, 'docked');
  assert.equal(act('selectGateDestination', { dest: 'fh_haven' }).token, 'docked');
  assert.equal(act('abortGateSelection').token, 'docked');
  ctx.flags.docked = false;

  // Paused gating parity
  ctx.flags.paused = true;
  assert.equal(observe().availability.selectGateDestination.reason, 'paused');
  assert.equal(observe().availability.abortGateSelection.reason, 'paused');
  assert.equal(act('selectGateDestination', { dest: 'fh_haven' }).token, 'paused');
  assert.equal(act('abortGateSelection').token, 'paused');
  ctx.flags.paused = false;

  // Berth-hold gating parity
  ctx.flags.berthHold = true;
  assert.equal(observe().availability.selectGateDestination.reason, 'held');
  assert.equal(observe().availability.abortGateSelection.reason, 'held');
  assert.equal(act('selectGateDestination', { dest: 'fh_haven' }).token, 'held');
  assert.equal(act('abortGateSelection').token, 'held');
  ctx.flags.berthHold = false;

  // Opt-out gating
  ctx.agent.optIn = false;
  assert.equal(act('selectGateDestination', { dest: 'fh_haven' }).token, 'opt-in');
  assert.equal(act('abortGateSelection').token, 'opt-in');
  ctx.agent.optIn = true;

  console.log('PASS 2: Inactive/docked/paused/held/opt-out gating & availability parity');
}

// ---------------------------------------------------------------------------
// 3. High-speed manual hub fly-through holds ship stationary (zero deep-space drift)
// ---------------------------------------------------------------------------
const hub = SYSTEMS.freehold.hub;
const hubPos = new THREE.Vector3(hub.position[0], hub.position[1], hub.position[2]);
const expectedRoutes = hub.routes.slice();
assert.ok(expectedRoutes.length > 1, 'Freehold Lamplighter Hub has multiple routes');
assert.ok(expectedRoutes.includes('fh_meridian'), 'Freehold hub serves fh_meridian');

{
  // Reproduce exact #486 setup: nav plotted to fh_meridian, autopilot OFF, manual cruise + burn into bore.
  assert.equal(act('plotRoute', { dest: 'fh_meridian' }).ok, true, 'plotted route to fh_meridian');
  assert.equal(ctx.world.nav.autopilot, false, 'autopilot is off');
  ctx.ship.postJumpHold = false;
  ctx.input.fullStop = false;
  ctx.input.throttle = 0.85;
  ctx.ship.burnerActive = true;
  ctx.ship.driftActive = true;
  ctx.ship.object.position.copy(hubPos);
  ctx.ship.velocity.set(0, 0, -240);
  ctx.ship.speed = 240;

  tick(2);
  assert.equal(ctx.gate.jumping, true, 'hub fly-in sets gate.jumping');
  assert.equal(ctx.gate.selecting, true, 'hub fly-in sets gate.selecting');
  assert.equal(ctx.gate.destination, null, 'destination stays null until chosen');
  assert.equal(ctx.ship.burnerActive, false, 'afterburner disengages cleanly in hub selector');
  assert.equal(ctx.ship.driftActive, false, 'drift clears in hub selector');
  assert.equal(ctx.ship.speed, 0, 'ship speed zeroes immediately in hub selector');
  assert.equal(ctx.ship.velocity.length(), 0, 'ship velocity vector zeroes in hub selector');
  assert.equal(ctx.input.throttle, 0.85, 'ship.js does not mutate ctx.input.throttle');

  const anchorPos = ctx.ship.object.position.clone();
  assert.ok(anchorPos.distanceTo(hubPos) < 10, `ship anchored at hub bore (${anchorPos.distanceTo(hubPos).toFixed(2)} u)`);

  // Simulate 30 full seconds (1800 ticks) holding inside selector with throttle still 0.85.
  tick(1800);
  const driftAfter30s = ctx.ship.object.position.distanceTo(anchorPos);
  assert.equal(driftAfter30s, 0, `zero position drift over 30s in selector (got ${driftAfter30s})`);
  assert.equal(ctx.ship.speed, 0, 'speed remains 0 over 30s hold');
  assert.equal(ctx.world.currentSystem, 'freehold', 'stays in freehold while selecting');
  assert.ok(
    Math.abs(ctx.gate.progress - SELECT_HOLD_PROGRESS) < 1e-6,
    `progress holds at SELECT_HOLD_PROGRESS (${ctx.gate.progress})`,
  );

  // Verify observe().gate publishes selecting + selectRoutes cleanly and JSON-plain.
  const obs = observe();
  assert.equal(obs.gate.jumping, true);
  assert.equal(obs.gate.selecting, true);
  assert.equal(obs.gate.destination, null);
  assert.deepEqual(obs.gate.selectRoutes, expectedRoutes);
  assert.ok(obs.gate.range < 10, `observe().gate.range stays at hub bore (${obs.gate.range})`);
  assert.equal(obs.ship.speed, 0);
  assert.deepEqual(obs.availability.selectGateDestination, { ok: true, reason: '' });
  assert.deepEqual(obs.availability.abortGateSelection, { ok: true, reason: '' });
  assert.equal(obs.availability.setControl.ok, false);
  assert.equal(obs.availability.setControl.reason, 'jumping');
  assert.equal(obs.availability.setCombatIntent.ok, false);
  assert.equal(obs.availability.setCombatIntent.reason, 'jumping');
  assert.deepEqual(JSON.parse(JSON.stringify(obs.gate)), obs.gate, 'observe().gate is JSON-plain');

  // Defensive copy: mutating observed selectRoutes cannot taint ctx.gate.selectRoutes.
  obs.gate.selectRoutes.push('veridian');
  assert.deepEqual(ctx.gate.selectRoutes, expectedRoutes, 'ctx.gate.selectRoutes isolated from observe() mutation');

  console.log('PASS 3: High-speed manual hub fly-through holds stationary with full observe().gate visibility');
}

// ---------------------------------------------------------------------------
// 4. Fail-closed Agent API validation & selectRoutes sanitization
// ---------------------------------------------------------------------------
{
  // Missing / non-string / reserved / prototype-inherited dest -> bad-args
  for (const badArgs of [
    {},
    { dest: '' },
    { dest: 123 },
    { dest: null },
    { dest: '__proto__' },
    { dest: 'constructor' },
    { dest: 'toString' },
    Object.create({ dest: expectedRoutes[0] }),
  ]) {
    const res = act('selectGateDestination', badArgs);
    assert.equal(res.ok, false, `bad args refused: ${JSON.stringify(badArgs)}`);
    assert.equal(res.token, 'bad-args', `bad args token is bad-args (got ${res.token})`);
    assert.ok(res.detail.includes('observe().gate.selectRoutes'), 'bad-args detail points to selectRoutes');
    assert.equal(ctx.gate.selecting, true, 'selector stays open after bad-args');
  }

  // Unlisted real system & unknown system -> unlisted
  for (const dest of ['veridian', 'hollowreach', 'not_a_real_system']) {
    const res = act('selectGateDestination', { dest });
    assert.equal(res.ok, false, `unlisted ${dest} refused`);
    assert.equal(res.token, 'unlisted', `unlisted ${dest} returns token unlisted (got ${res.token})`);
    assert.ok(res.detail.includes(expectedRoutes[0]), 'unlisted detail lists live routes');
    assert.equal(ctx.gate.selecting, true, 'selector stays open after unlisted');
  }

  // Standing-refused listed destination (fx_bastion -> ferrous < -25) -> refused
  const prevFerrous = ctx.world.reputation.ferrous;
  ctx.world.reputation.ferrous = -40;
  const refused = act('selectGateDestination', { dest: 'fx_bastion' });
  assert.equal(refused.ok, false, 'standing-refused route fails closed');
  assert.equal(refused.token, 'refused', 'standing-refused route returns token refused');
  assert.equal(refused.error, 'No passage.', 'standing-refused route carries No passage. copy');
  assert.equal(ctx.gate.selecting, true, 'selector remains open after standing refusal');
  assert.equal(ctx.gate.destination, null, 'no destination committed on refusal');
  ctx.world.reputation.ferrous = prevFerrous;

  // Defensive sanitization of tainted ctx.gate.selectRoutes on observe().gate
  const savedRoutes = ctx.gate.selectRoutes;
  ctx.gate.selectRoutes = [
    expectedRoutes[0],
    expectedRoutes[0], // duplicate
    '__proto__',
    'constructor',
    'bogus_system',
    42,
    { id: 'fh_haven' },
    expectedRoutes[1],
  ];
  const cleanObs = observe();
  assert.deepEqual(
    cleanObs.gate.selectRoutes,
    [expectedRoutes[0], expectedRoutes[1]],
    'observe().gate.selectRoutes strips duplicates, reserved keys, unknown ids, and handles',
  );
  ctx.gate.selectRoutes = savedRoutes;

  console.log('PASS 4: Fail-closed validation (bad-args, unlisted, refused, prototype & sanitization)');
}

// ---------------------------------------------------------------------------
// 5. Agent API abortGateSelection exits synchronously and restores flight
// ---------------------------------------------------------------------------
{
  const panel = findByClass(document.body, 'rw-transit-select')[0];
  assert.ok(panel && panel.style.display === 'flex', 'selector panel visible before abort');

  let seq = 100;
  const abortRes = act('abortGateSelection');
  assert.equal(abortRes.ok, true, 'abortGateSelection succeeds');

  // Immediate synchronous observation (before next tick!) reflects closed selector.
  const syncObs = observe();
  assert.equal(syncObs.gate.selecting, false, 'sync observe() sees selecting === false after abort');
  assert.deepEqual(syncObs.gate.selectRoutes, [], 'sync observe() sees empty selectRoutes after abort');
  assert.equal(syncObs.gate.jumping, false, 'sync observe() sees jumping === false after abort');
  assert.equal(syncObs.availability.abortGateSelection.reason, 'inactive');
  assert.equal(syncObs.availability.selectGateDestination.reason, 'inactive');
  assert.equal(syncObs.availability.setControl.ok, true, 'setControl immediately available again');

  // Repeat abort fails closed immediately.
  assert.equal(act('abortGateSelection').token, 'inactive', 'repeat abort refuses inactive');

  // Ship positioned clear of hub bore facing inward toward system center.
  const distFromHub = ctx.ship.object.position.distanceTo(hubPos);
  assert.ok(
    Math.abs(distFromHub - JUMP.arrivalOffset) < 1,
    `abort places ship at JUMP.arrivalOffset (${distFromHub.toFixed(1)} vs ${JUMP.arrivalOffset})`,
  );
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.ship.object.quaternion);
  const towardCenter = hubPos.clone().negate().normalize();
  assert.ok(nose.dot(towardCenter) > 0.999, 'abort faces ship inward away from hub');
  assert.ok(Math.abs(ctx.ship.speed - JUMP.arrivalDrift) < 0.05, 'abort syncs ctx.ship.speed');

  // Tick 60 frames: stays in freehold, never re-enters bore, panel hides, setControl works.
  ctx.input.throttle = 0;
  tick(60);
  assert.equal(ctx.world.currentSystem, 'freehold', 'remains in freehold after abort');
  assert.equal(ctx.gate.jumping, false, 'no bounce-back jump after abort');
  assert.equal(ctx.gate.selecting, false, 'no bounce-back selector after abort');
  assert.equal(panel.style.display, 'none', 'selector dialog hidden after abort');

  const ctrlRes = act('setControl', { seq: ++seq, ttl: 1, steerX: 0, steerY: 0, throttle: 0 });
  assert.equal(ctrlRes.ok, true, 'setControl accepted cleanly after abortGateSelection');
  act('clearControl');

  console.log('PASS 5: abortGateSelection synchronous exit, safe placement, and flight restoration');
}

// ---------------------------------------------------------------------------
// 6. Agent API selectGateDestination resolves atomically & completes hub jump
// ---------------------------------------------------------------------------
{
  ctx.ship.postJumpHold = false;
  ctx.input.throttle = 0.7;
  ctx.ship.object.position.copy(hubPos);
  ctx.ship.velocity.set(0, 0, -180);
  tick(40);
  assert.equal(ctx.gate.selecting, true, 're-entry opens hub selector');
  const progressBefore = ctx.gate.progress;
  assert.ok(progressBefore > 0.1, `slipstream already charged (${progressBefore.toFixed(3)})`);

  // Zero-RNG check on selectGateDestination + observe().
  const origRandom = Math.random;
  let rngDraws = 0;
  Math.random = () => { rngDraws++; return origRandom(); };
  let pickRes;
  let syncObs;
  let doublePick;
  let raceAbort;
  try {
    pickRes = act('selectGateDestination', { dest: 'fh_meridian' });
    syncObs = observe();
    doublePick = act('selectGateDestination', { dest: 'fh_haven' });
    raceAbort = act('abortGateSelection');
  } finally {
    Math.random = origRandom;
  }

  assert.equal(rngDraws, 0, 'zero Math.random() draws on selectGateDestination/observe');
  assert.equal(pickRes.ok, true, 'selectGateDestination succeeds for fh_meridian');
  assert.equal(syncObs.gate.selecting, false, 'selecting clears synchronously on pick');
  assert.deepEqual(syncObs.gate.selectRoutes, [], 'selectRoutes clears synchronously on pick');
  assert.equal(syncObs.gate.jumping, true, 'jumping stays true during handoff');
  assert.equal(doublePick.ok, false, 'double selectGateDestination before next tick refused');
  assert.equal(doublePick.token, 'inactive', 'double selectGateDestination refuses inactive');
  assert.equal(raceAbort.ok, false, 'abortGateSelection right after pick refused');
  assert.equal(raceAbort.token, 'inactive', 'race abortGateSelection refuses inactive');

  // Next tick consumes jumpRequested cleanly without resetting progress to 0.
  tick(1);
  assert.equal(ctx.gate.destination, 'fh_meridian', 'jump.js commits fh_meridian on next tick');
  assert.ok(ctx.gate.progress >= progressBefore, `progress resumes smoothly (${ctx.gate.progress} >= ${progressBefore})`);
  const panel = findByClass(document.body, 'rw-transit-select')[0];
  assert.equal(panel.style.display, 'none', 'selector dialog hides after pick');

  // Finish the jump.
  for (let i = 0; i < 60 * 5 && ctx.gate.jumping; i++) tick(1);
  assert.equal(ctx.world.currentSystem, 'fh_meridian', 'arrived in fh_meridian');
  assert.equal(ctx.gate.jumping, false, 'jump completed cleanly');
  assert.equal(ctx.gate.selecting, false, 'selecting remains false on arrival');
  assert.equal(ctx.gate.destination, null, 'destination reset on arrival');
  const arrivalObs = observe();
  assert.equal(arrivalObs.gate.selecting, false);
  assert.deepEqual(arrivalObs.gate.selectRoutes, []);
  assert.equal(arrivalObs.nav.status, 'arrived', 'plotted route marked arrived');

  console.log('PASS 6: selectGateDestination atomic handoff & smooth hub jump completion');
}

// ---------------------------------------------------------------------------
// 7. Player destroyed safety cleanup while selecting
// ---------------------------------------------------------------------------
{
  // Return to Freehold via fh_meridian's back gate.
  const backGate = SYSTEMS.fh_meridian.gates.find((g) => g.to === 'freehold');
  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.set(backGate.position[0], backGate.position[1], backGate.position[2]);
  tick(2);
  for (let i = 0; i < 60 * 5 && ctx.gate.jumping; i++) tick(1);
  assert.equal(ctx.world.currentSystem, 'freehold', 'returned to freehold');

  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.copy(hubPos);
  tick(2);
  assert.equal(ctx.gate.selecting, true, 'entered hub selector');

  const prevDestroyed = ctx.player.destroyed;
  ctx.player.destroyed = true;
  tick(2);
  assert.equal(ctx.gate.selecting, false, 'player death clears gate.selecting');
  assert.equal(ctx.gate.jumping, false, 'player death clears un-committed gate.jumping');
  assert.equal(ctx.gate.selectRoutes, null, 'player death clears selectRoutes');
  ctx.player.destroyed = prevDestroyed;

  console.log('PASS 7: Player death cleanly clears active hub selector');
}

console.log('ALL ISSUE #486 HUB SELECTION SOFTLOCK TESTS PASS');
process.exit(0);
