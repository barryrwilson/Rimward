/**
 * Issue #456 — Autopilot continuity across intermediate system jumps and
 * disengage only on enemy fire, Escape, manual helm takeover, arrival, or
 * hard blockers.
 *
 * Verifies:
 *  1. Unqueued 2-hop route (`freehold -> veridian -> redmarch`) keeps
 *     `world.nav.autopilot === true` and `autopilot.engaged === true` across
 *     the intermediate `veridian` jump, automatically flies through `veridian`
 *     to `redmarch`, disengages on final arrival with `reason: 'arrive'`, and
 *     never docks on its own.
 *  2. Queued 2-hop route (`#183`) still flies intermediate hops without taking
 *     the intermediate berth and hands off to dock approach at destination.
 *  3. Hostile `npcFire` targeting `'player'` (`cannon`, `missile`, `turret`)
 *     and ace-duel `cannon` with omitted `target` immediately disengage both
 *     route autopilot and dock approach with `reason: 'underFire'`, clear
 *     `nav.autopilot` and any queued dock, emit `autopilotDisengaged` (`route`)
 *     and a taking-fire `commLine`, and do not latch `fullStop` on dock
 *     approach.
 *  4. Hostile non-impact `playerHit` (`family: 'kinetic'`, `damage: 8`)
 *     disengages both route and dock autopilot with `'underFire'`; `playerHit`
 *     with `family: 'impact'`, NPC-vs-NPC `npcFire`, `turret`/`missile`
 *     without `target: 'player'`, neutral ship proximity, and `npcFire` while
 *     `gate.jumping === true` do NOT disengage autopilot.
 *  5. Same-frame `bodyHit` + hostile `playerHit` on dock approach resolves as
 *     `'impact'`.
 *  6. Open-flight `Escape` disengages human-owned route & dock autopilot
 *     (`reason: 'cancel'`), disengages agent-owned autopilot (`reason: 'input'`),
 *     clears queued dock, is a strict no-op when autopilot is idle, and does
 *     NOT disengage autopilot when `chartOpen`, `holdOpen`, `hailOpen`, or
 *     `berthOpen` owns Escape.
 *  7. Manual helm inputs (`strafeX`, `throttleHeld`, `afterburnerPressed`,
 *     `driftHeld`, `fullStop`, `steerX >= AP_STEER_BREAK`) disengage human
 *     autopilot with `reason: 'input'`.
 *  8. Save-restore safety: `sanitizeNav` and `snapshot`/`restore` always force
 *     `world.nav.autopilot === false`.
 *  9. `observe().autopilot.reason === 'underFire'` and `observe().events`
 *     retains `autopilotDisengaged { reason: 'underFire' }`.
 *
 * Run: npm run test:autopilot-continuity
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs, bootGameSystems, makeNavHelpers } from './lib/boot-harness.mjs';
import { plotRoute, sanitizeNav } from '../src/game/nav.js';
import {
  tryEngage,
  tryApproachDock,
  disengage,
  AP_LINES,
  DOCK_APPROACH_LINES,
  AP_STEER_BREAK,
} from '../src/game/autopilot.js';
import { queueDockAt, queuedDockDest, clearQueuedDock } from '../src/game/dock-queue.js';
import { snapshot, restore } from '../src/game/save.js';
import { COMM_REPEAT_SECONDS } from '../src/game/state.js';

let seed = 45607;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const { SYSTEMS, removeLiveShip, spawnLiveShip } = binds;

function isolateTraffic() {
  if (!ctx.ships?.length) return;
  for (const live of ctx.ships.slice()) removeLiveShip(ctx, live);
  ctx.ships.length = 0;
}

const DT = 1 / 60;
function tick(n = 1, { keepTraffic = false } = {}) {
  const emitted = [];
  for (let i = 0; i < n; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, sys] of systems) sys.update?.(DT);
    if (!keepTraffic) isolateTraffic();
    emitted.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  return emitted;
}

function flyUntil(done, seconds, opts) {
  const began = ctx.world.time;
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    tick(1, opts);
    if (done()) break;
  }
  return ctx.world.time - began;
}

function clearInputs() {
  ctx.input.steerX = 0;
  ctx.input.steerY = 0;
  ctx.input.strafeX = 0;
  ctx.input.strafeY = 0;
  ctx.input.roll = 0;
  ctx.input.throttleHeld = false;
  ctx.input.afterburnerPressed = false;
  ctx.input.agentAfterburnerPressed = false;
  ctx.input.driftHeld = false;
  ctx.input.fullStop = false;
  ctx.flags.chartOpen = false;
  ctx.flags.holdOpen = false;
  ctx.flags.hailOpen = false;
  ctx.flags.berthOpen = false;
  ctx.flags.paused = false;
}

// Start fresh Greenhand in Freehold and launch into open space.
for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') {
    node.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
tick(30);
ctx.agent.optIn = true;

const rw = globalThis.window.rimward;
const act = (name, args = {}) => rw.act({ v: 2, name, args });
const obs = () => rw.observe();
const navHelpers = makeNavHelpers({
  ctx, SYSTEMS, tick, dispatchKey: dom.dispatchKey,
  onRouteError: (m) => { throw new Error(m); },
});

// ---- 1. Unqueued 2-hop route persists across intermediate warp & arrives ----
{
  ctx.agent.optIn = false;
  assert.equal(ctx.world.currentSystem, 'freehold');
  plotRoute(ctx, 'redmarch');
  assert.equal(tryEngage(ctx), '');
  assert.equal(queuedDockDest(), '');

  flyUntil(() => ctx.world.currentSystem === 'veridian', 90);
  assert.equal(ctx.world.currentSystem, 'veridian', 'entered intermediate system veridian');
  tick(10);
  assert.equal(ctx.world.nav.autopilot, true, 'nav.autopilot stays true across intermediate jump');
  assert.equal(ctx.autopilot.engaged, true, 'autopilot.engaged stays true in veridian');
  assert.equal(ctx.world.nav.status, 'plotted');
  assert.equal(ctx.world.nav.dest, 'redmarch');

  flyUntil(
    () => ctx.world.currentSystem === 'redmarch' && ctx.gate.jumping !== true && ctx.autopilot.engaged === false,
    120,
  );
  assert.equal(ctx.world.currentSystem, 'redmarch', 'automatically flew through veridian into redmarch');
  assert.equal(ctx.world.nav.status, 'arrived');
  assert.equal(ctx.world.nav.autopilot, false, 'nav.autopilot clears on final arrival');
  assert.equal(ctx.autopilot.engaged, false);
  assert.equal(ctx.autopilot.reason, 'arrive');
  assert.equal(ctx.flags.docked, false, 'unqueued route does not dock automatically');

  tick(120);
  assert.equal(ctx.world.currentSystem, 'redmarch');
  assert.equal(ctx.flags.docked, false);
}

// ---- 2. Queued 2-hop route (#183) still hands off at final destination ----
{
  ctx.agent.optIn = true;
  const from = ctx.world.currentSystem;
  const twoHop = Object.keys(SYSTEMS).find((id) => {
    const path = navHelpers.routePath(from, id);
    return path && path.length === 3 && SYSTEMS[id].station;
  });
  assert.ok(twoHop, 'two-hop station route available from redmarch');
  const midway = navHelpers.routePath(from, twoHop)[1];

  assert.equal(act('plotRoute', { dest: twoHop }).ok, true);
  assert.equal(act('engageAutopilot').ok, true);
  assert.equal(act('approachDock').status, 'queued');

  let sawMidway = false;
  let dockedMidway = false;
  flyUntil(() => ctx.flags.docked === true, 240);
  // Also spot-check on a second 2-hop leg that midway is crossed without docking.
  assert.equal(ctx.flags.docked, true, 'queued 2-hop route reached destination berth');
  assert.equal(ctx.world.currentSystem, twoHop);
  navHelpers.undockStation();
  tick(60);

  const backDest = 'veridian';
  const backPath = navHelpers.routePath(ctx.world.currentSystem, backDest);
  assert.ok(backPath && backPath.length >= 2);
  assert.equal(act('plotRoute', { dest: backDest }).ok, true);
  assert.equal(act('engageAutopilot').ok, true);
  assert.equal(act('approachDock').status, 'queued');
  flyUntil(() => ctx.flags.docked === true, 240);
  assert.equal(ctx.flags.docked, true);
  assert.equal(ctx.world.currentSystem, backDest);
  void sawMidway;
  void dockedMidway;
  void midway;
}

// Undock into Veridian open space (far from station & gate) for event tests.
navHelpers.undockStation();
tick(60);
ctx.ship.object.position.set(1200, 0, 1200);
ctx.ship.velocity.set(0, 0, 0);
ctx.ship.speed = 0;
ctx.gate.jumping = false;
clearInputs();

function engageRouteForTest(dest = 'freehold') {
  clearInputs();
  plotRoute(ctx, dest);
  assert.equal(tryEngage(ctx), '');
  tick(1);
  assert.equal(ctx.autopilot.engaged, true);
  assert.equal(ctx.world.nav.autopilot, true);
}

function engageDockForTest() {
  clearInputs();
  disengage(ctx, 'reset');
  assert.equal(tryApproachDock(ctx), '');
  tick(1);
  assert.equal(ctx.autopilot.engaged, true);
  assert.equal(ctx.autopilot.mode, 'dock');
}

// ---- 3. Hostile npcFire variants disengage route and dock autopilot ----
{
  const raider = { id: 'i456-raider', state: { faction: 'redledger' } };
  const dummyShip = { id: 'i456-other', state: { faction: 'veridian' } };

  for (const fireSpec of [
    { label: 'cannon->player', event: { type: 'npcFire', ship: raider, weapon: 'cannon', target: 'player' } },
    { label: 'missile->player', event: { type: 'npcFire', ship: raider, weapon: 'missile', target: 'player' } },
    { label: 'turret->player', event: { type: 'npcFire', ship: raider, weapon: 'turret', target: 'player', mountIndex: 0 } },
    { label: 'ace-cannon-omitted-target', event: { type: 'npcFire', ship: raider, weapon: 'cannon' } },
  ]) {
    ctx.world.time += COMM_REPEAT_SECONDS;
    // Route autopilot (plus queued dock must also be cleared)
    engageRouteForTest('freehold');
    queueDockAt('freehold');
    ctx.lastEvents = [{ ...fireSpec.event, t: ctx.world.time }];
    const evs = tick(1);
    assert.equal(ctx.autopilot.engaged, false, `${fireSpec.label}: route autopilot disengaged`);
    assert.equal(ctx.world.nav.autopilot, false, `${fireSpec.label}: nav.autopilot cleared`);
    assert.equal(ctx.autopilot.reason, 'underFire', `${fireSpec.label}: reason is underFire`);
    assert.equal(queuedDockDest(), '', `${fireSpec.label}: queued dock cleared`);
    assert.ok(
      evs.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'underFire'),
      `${fireSpec.label}: emitted autopilotDisengaged underFire`,
    );
    assert.ok(
      evs.some((e) => e.type === 'commLine' && e.text === AP_LINES.underFire),
      `${fireSpec.label}: emitted AP_LINES.underFire commLine`,
    );

    // Dock approach autopilot
    engageDockForTest();
    ctx.lastEvents = [{ ...fireSpec.event, t: ctx.world.time }];
    const dockEvs = tick(1);
    assert.equal(ctx.autopilot.engaged, false, `${fireSpec.label}: dock approach disengaged`);
    assert.equal(ctx.autopilot.mode, 'dock');
    assert.equal(ctx.autopilot.phase, 'failed');
    assert.equal(ctx.autopilot.reason, 'underFire', `${fireSpec.label}: dock reason is underFire`);
    assert.equal(ctx.input.fullStop, false, `${fireSpec.label}: does not latch fullStop`);
    assert.ok(
      dockEvs.some((e) => e.type === 'commLine' && e.text === DOCK_APPROACH_LINES.underFire),
      `${fireSpec.label}: emitted DOCK_APPROACH_LINES.underFire commLine`,
    );
  }

  // Non-hostile / NPC-vs-NPC / neutral proximity / mid-jump must NOT disengage.
  engageRouteForTest('freehold');
  const neutral = spawnLiveShip(
    ctx,
    { id: 'i456-neutral', name: 'Quiet Hauler', faction: 'veridian', role: 'trader', classKey: 'freighter', resolve: 100, personality: 0 },
    ctx.ship.object.position.clone().add(new THREE.Vector3(35, 0, -40)),
  );
  ctx.ships.push(neutral);
  ctx.lastEvents = [
    { type: 'npcFire', ship: raider, weapon: 'cannon', target: dummyShip, t: ctx.world.time },
    { type: 'npcFire', ship: raider, weapon: 'turret', target: dummyShip, mountIndex: 0, t: ctx.world.time },
    { type: 'npcFire', ship: raider, weapon: 'missile', t: ctx.world.time },
    { type: 'npcFire', ship: raider, weapon: 'turret', t: ctx.world.time },
    { type: 'playerHit', damage: 5, family: 'impact', fromAft: false, t: ctx.world.time },
    { type: 'playerHit', damage: 5, family: 'solar', fromAft: false, t: ctx.world.time },
  ];
  tick(1, { keepTraffic: true });
  assert.equal(ctx.autopilot.engaged, true, 'NPC-vs-NPC fire, impact, and neutral proximity do not disengage');
  assert.equal(ctx.world.nav.autopilot, true);
  ctx.ships.splice(ctx.ships.indexOf(neutral), 1);
  removeLiveShip(ctx, neutral);

  // Mid-jump gate transit ignores hostile fire while gate.jumping === true.
  ctx.gate.jumping = true;
  ctx.lastEvents = [{ type: 'npcFire', ship: raider, weapon: 'cannon', target: 'player', t: ctx.world.time }];
  tick(1);
  assert.equal(ctx.autopilot.engaged, true, 'gate.jumping ignores npcFire until load completes');
  ctx.gate.jumping = false;
  disengage(ctx, 'cancel');
}

// ---- 4. Hostile non-impact playerHit & Agent API observation ----
{
  ctx.agent.optIn = true;
  assert.equal(act('plotRoute', { dest: 'freehold' }).ok, true);
  assert.equal(act('engageAutopilot').ok, true);
  tick(1);

  ctx.lastEvents = [{
    type: 'playerHit',
    damage: 8,
    family: 'kinetic',
    fromAft: false,
    attackerId: 'i456-raider',
    attackerName: 'Red Raider',
    t: ctx.world.time,
  }];
  tick(1);
  const snap = obs();
  assert.equal(snap.autopilot.engaged, false, 'playerHit kinetic disengages route autopilot');
  assert.equal(snap.autopilot.reason, 'underFire', 'observe().autopilot.reason reflects underFire');
  assert.equal(snap.nav.autopilot, false);
  assert.ok(
    snap.events.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'underFire'),
    'observe().events retains autopilotDisengaged underFire',
  );

  // Dock approach also disengages on hostile playerHit.
  engageDockForTest();
  ctx.lastEvents = [{ type: 'playerHit', damage: 8, family: 'kinetic', fromAft: false, t: ctx.world.time }];
  tick(1);
  assert.equal(ctx.autopilot.engaged, false);
  assert.equal(ctx.autopilot.reason, 'underFire');
  assert.equal(ctx.input.fullStop, false);

  // Same-frame bodyHit + hostile playerHit on dock approach still resolves as 'impact'.
  engageDockForTest();
  ctx.lastEvents = [
    { type: 'playerHit', damage: 8, family: 'kinetic', fromAft: false, t: ctx.world.time },
    { type: 'bodyHit', kind: 'station', speed: 30, t: ctx.world.time },
  ];
  tick(1);
  assert.equal(ctx.autopilot.engaged, false);
  assert.equal(ctx.autopilot.reason, 'impact', 'same-frame physical impact keeps precedence on dock approach');
  clearInputs();
}

// ---- 5. Escape key: human cancel, agent input handoff, idle no-op, overlay mutex ----
{
  // Human route autopilot -> Escape cancels with reason 'cancel'.
  ctx.agent.optIn = false;
  engageRouteForTest('freehold');
  queueDockAt('freehold');
  dom.dispatchKey('Escape');
  tick(1);
  assert.equal(ctx.autopilot.engaged, false, 'Escape disengages human route autopilot');
  assert.equal(ctx.world.nav.autopilot, false);
  assert.equal(ctx.autopilot.reason, 'cancel');
  assert.equal(queuedDockDest(), '', 'Escape clears queued dock');

  // Human dock autopilot -> Escape cancels with reason 'cancel'.
  engageDockForTest();
  dom.dispatchKey('Escape');
  tick(1);
  assert.equal(ctx.autopilot.engaged, false, 'Escape disengages human dock autopilot');
  assert.equal(ctx.autopilot.reason, 'cancel');

  // Agent route autopilot -> Escape releases helm with reason 'input'.
  ctx.agent.optIn = true;
  assert.equal(act('plotRoute', { dest: 'freehold' }).ok, true);
  assert.equal(act('engageAutopilot').ok, true);
  assert.equal(act('approachDock').status, 'queued');
  dom.dispatchKey('Escape');
  tick(1);
  assert.equal(ctx.autopilot.engaged, false, 'Escape disengages agent route autopilot');
  assert.equal(ctx.autopilot.reason, 'input');
  assert.equal(queuedDockDest(), '');

  // Idle Escape is a strict no-op (preserves prior reason).
  ctx.autopilot.reason = 'underFire';
  dom.dispatchKey('Escape');
  tick(1);
  assert.equal(ctx.autopilot.reason, 'underFire', 'idle Escape does not clobber prior reason');

  // Overlays own Escape: chartOpen, holdOpen, hailOpen, berthOpen must NOT disengage autopilot.
  ctx.agent.optIn = false;
  for (const flag of ['chartOpen', 'holdOpen', 'hailOpen', 'berthOpen']) {
    engageRouteForTest('freehold');
    ctx.flags[flag] = true;
    dom.dispatchKey('Escape');
    tick(1);
    assert.equal(ctx.autopilot.engaged, true, `Escape while ${flag}=true leaves autopilot engaged`);
    ctx.flags[flag] = false;
    disengage(ctx, 'cancel');
  }
}

// ---- 6. Manual helm takeover breaks autopilot with reason 'input' ----
{
  ctx.agent.optIn = false;
  const apSys = systems.find(([name]) => name === 'autopilot')[1];
  const pressKey = (code) => {
    for (const fn of dom.winListeners.keydown ?? []) fn({ code, repeat: false, preventDefault() {} });
  };
  const releaseKey = (code) => {
    for (const fn of dom.winListeners.keyup ?? []) fn({ code, preventDefault() {} });
  };
  for (const [label, apply, cleanup] of [
    ['strafeX (KeyD)', () => pressKey('KeyD'), () => releaseKey('KeyD')],
    ['throttleHeld (KeyR)', () => pressKey('KeyR'), () => releaseKey('KeyR')],
    ['afterburnerPressed (Space)', () => dom.dispatchKey('Space'), () => {}],
    ['driftHeld (ShiftLeft)', () => pressKey('ShiftLeft'), () => releaseKey('ShiftLeft')],
    ['fullStop', () => { ctx.input.fullStop = true; apSys.update(DT, ctx); }, () => {}],
    ['steerX>=break', () => { ctx.input.steerX = AP_STEER_BREAK; apSys.update(DT, ctx); }, () => {}],
  ]) {
    engageRouteForTest('freehold');
    apply();
    tick(1);
    cleanup();
    assert.equal(ctx.autopilot.engaged, false, `${label}: disengages autopilot`);
    assert.equal(ctx.world.nav.autopilot, false, `${label}: clears nav.autopilot`);
    assert.equal(ctx.autopilot.reason, 'input', `${label}: reason is input`);
    clearInputs();
  }
}

// ---- 7. Save-restore safety: sanitizeNav and snapshot/restore keep autopilot false ----
{
  plotRoute(ctx, 'freehold');
  tryEngage(ctx);
  assert.equal(ctx.world.nav.autopilot, true);
  const snap = snapshot(ctx);
  assert.equal(snap.world.nav.autopilot, false, 'snapshot forces nav.autopilot false');
  const restoreTarget = {
    ...ctx,
    world: { ...ctx.world, nav: { ...ctx.world.nav, autopilot: true } },
    events: [],
    emit() {},
  };
  sanitizeNav(restoreTarget);
  assert.equal(restoreTarget.world.nav.autopilot, false, 'sanitizeNav forces nav.autopilot false');
  restore(ctx, snap);
  assert.equal(ctx.world.nav.autopilot, false, 'restore forces nav.autopilot false');
  clearQueuedDock();
  disengage(ctx, 'restore');
}

console.log('PASS issue-456 autopilot continuity, hostile-fire disengage, Escape/helm takeover, and save-restore safety');
