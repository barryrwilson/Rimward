/**
 * Issue #457 deterministic test:
 * Equippable Automine Computer module (`int_automine`), resource selector
 * (`'all'` or specific ore), continuous system-wide multi-rock automining,
 * pod-scoop dwell, interrupts, HUD selector, and Agent API parity.
 *
 * Run: npm run test:automine-module
 */

import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { BASIC_REFIT_MIN_REP, getModule, canFitModule, yardModulesFor } from '../src/game/modules.js';
import { HULL_SOCKETS, buildStockFit } from '../src/game/hull-sockets.js';
import { resolveShipFit, hasAutomineInstalled, bestFittedMiningMod } from '../src/game/ship-fit.js';
import {
  AM_LINES,
  tryEngageAutomine,
  disengageAutomine,
  amRefuseToken,
  amLine,
  setAutomineOre,
  getAutomineOre,
  automineOreStatus,
} from '../src/game/automine.js';
import { ORE_TYPES } from '../src/game/state.js';
import { applyResolvedFitToPlayer } from '../src/game/hangar.js';
import { buildObservation } from '../src/game/agent-observe.js';

const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const sysMap = new Map(systems);
const rw = globalThis.window?.rimward;
assert.ok(rw, 'rimward agent API mounted');

for (const node of dom.walkDom(globalThis.document.body)) {
  if (node.dataset?.titleAction === 'new') {
    node.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
for (let i = 0; i < 10; i++) {
  ctx.world.time += 1 / 60;
  ctx.elapsed += 1 / 60;
  for (const [, sys] of systems) sys.update?.(1 / 60);
  ctx.lastEvents.length = 0;
  while (ctx.events.length) ctx.lastEvents.push(ctx.events.shift());
}
ctx.agent.optIn = true;

// ---- 1. Catalog, universal dock stock, and all-6-class fit compatibility ----
const amMod = getModule('int_automine');
assert.ok(amMod, 'int_automine exists in MODULE_CATALOG');
assert.equal(amMod.size, 'S');
assert.equal(amMod.layer, 'internal');
assert.equal(amMod.tier, 1);
assert.equal(amMod.minRep, BASIC_REFIT_MIN_REP);
assert.equal(amMod.hasAutomine, true);

for (const fac of ['freehold', 'veridian', 'independent', 'hollow', 'redledger', 'gilded']) {
  const stock = yardModulesFor(fac, 0);
  const found = stock.find((m) => m.id === 'int_automine');
  assert.ok(found && found.eligible === true, `${fac} stocks int_automine at rep 0`);
}

for (const ck of Object.keys(HULL_SOCKETS)) {
  const layout = HULL_SOCKETS[ck];
  const intBay = layout.internals.find((b) => b.size === 'S') || layout.internals[0];
  assert.ok(intBay, `${ck} has internal bay`);
  assert.equal(canFitModule(ck, intBay.id, 'int_automine'), true, `${ck} accepts int_automine in ${intBay.id}`);

  const stockFit = buildStockFit(ck);
  const stockResolved = resolveShipFit({ classKey: ck, faction: 'independent', fit: stockFit });
  assert.equal(stockResolved.hasAutomine, false, `${ck} stock fit has hasAutomine=false`);

  const amFit = { ...stockFit, [intBay.id]: { mod: 'int_automine' } };
  const amResolved = resolveShipFit({ classKey: ck, faction: 'independent', fit: amFit });
  assert.equal(amResolved.hasAutomine, true, `${ck} fitted with int_automine resolves hasAutomine=true`);
  assert.equal(amResolved.powerOk, true, `${ck} stock reactor powers int_automine cleanly`);
}

// ---- 2. Refusal gating without module / without laser / bad ore / no match ----
ctx.flags.docked = false;
ctx.flags.berthHold = false;
ctx.flags.paused = false;
ctx.flags.matchSpeed = false;
ctx.flags.chartOpen = false;
ctx.flags.berthOpen = false;
ctx.flags.holdOpen = false;
ctx.flags.hailOpen = false;
ctx.gate.jumping = false;
ctx.targets.current = null;
ctx.cargo.length = 0;

const mountedRow = ctx.world.hangar.hulls.find((h) => h.id === ctx.world.hangar.mountedId);
assert.ok(mountedRow, 'mounted starter row exists');

assert.equal(hasAutomineInstalled(ctx), false, 'starter hull has no Automine Computer');
assert.equal(amRefuseToken(ctx), 'noModule');
assert.equal(amLine('noModule'), AM_LINES.noModule);
const noModAct = rw.act({ v: 2, name: 'engageAutomine', args: {} });
assert.equal(noModAct.ok, false);
assert.equal(noModAct.token, 'noModule');

// Install int_automine, temporarily remove mining laser -> noLaser refusal
const savedFit = structuredClone(mountedRow.fit);
mountedRow.fit.int_s2 = { mod: 'int_automine' };
delete mountedRow.fit.hp_chin;
applyResolvedFitToPlayer(ctx, mountedRow);
assert.equal(hasAutomineInstalled(ctx), true);
assert.equal(bestFittedMiningMod(ctx), null);
assert.equal(amRefuseToken(ctx), 'noLaser');
assert.equal(amLine('noLaser'), AM_LINES.noLaser);
const noLaserAct = rw.act({ v: 2, name: 'engageAutomine', args: {} });
assert.equal(noLaserAct.ok, false);
assert.equal(noLaserAct.token, 'noLaser');

// Restore mining laser (Mk I)
mountedRow.fit.hp_chin = { mod: 'mining_laser_s1', group: 3 };
applyResolvedFitToPlayer(ctx, mountedRow);
assert.equal(bestFittedMiningMod(ctx)?.id, 'mining_laser_s1');

// Bad ore & prototype safety
assert.equal(amRefuseToken(ctx, '__proto__'), 'badOre');
assert.equal(amRefuseToken(ctx, 'constructor'), 'badOre');
assert.equal(amRefuseToken(ctx, 'not_an_ore'), 'badOre');
const badTypeAct = rw.act({ v: 2, name: 'engageAutomine', args: { ore: 42 } });
assert.equal(badTypeAct.ok, false);
assert.equal(badTypeAct.token, 'bad-args');
const badOreAct = rw.act({ v: 2, name: 'engageAutomine', args: { ore: 'not_an_ore' } });
assert.equal(badOreAct.ok, false);
assert.equal(badOreAct.token, 'badOre');

// ---- 3. Continuous multi-rock mining + pod scoop + resource filter ----
const savedAsteroids = ctx.asteroids.list.slice();
const savedPods = ctx.pods.slice();
const savedShipPos = ctx.ship.object.position.clone();
const savedShipQuat = ctx.ship.object.quaternion.clone();

function makeMockRock(id, pos, commodity, ore, hardness = ORE_TYPES[commodity]?.hardness ?? 1) {
  return {
    id,
    position: new THREE.Vector3(pos[0], pos[1], pos[2]),
    radius: 8,
    ore,
    commodity,
    oreKey: commodity,
    hardness,
  };
}

function stepLoop(dt = 1 / 60) {
  ctx.world.time += dt;
  ctx.elapsed += dt;
  sysMap.get('controls').update(dt, ctx);
  sysMap.get('automine').update(dt, ctx);
  sysMap.get('ship').update(dt, ctx);
  sysMap.get('pods').update(dt, ctx);
  sysMap.get('hud').update(dt, ctx);
  ctx.lastEvents.length = 0;
  while (ctx.events.length) ctx.lastEvents.push(ctx.events.shift());
}

ctx.ship.object.position.set(0, 0, 0);
ctx.ship.object.quaternion.identity();
ctx.ship.velocity.set(0, 0, 0);
ctx.ship.speed = 0;
ctx.targets.current = null;
ctx.cargo.length = 0;

// Place 3 rocks: r0 rawOre (near), r1 rawOre (second), r2 livingRock (should be skipped on rawOre filter),
// r3 emberglass hardness 3 (too hard for Mk I)
const r0 = makeMockRock(0, [0, 0, -55], 'rawOre', 2, 1);
const r1 = makeMockRock(1, [0, 0, -140], 'rawOre', 2, 1);
const r2 = makeMockRock(2, [40, 0, -55], 'livingRock', 2, 1);
const r3 = makeMockRock(3, [-40, 0, -55], 'emberglass', 3, 3);
ctx.asteroids.list = [r0, r1, r2, r3];
ctx.pods.length = 0;

// Uncuttable ore refuses noMatchingRock
assert.equal(amRefuseToken(ctx, 'emberglass'), 'noMatchingRock');
assert.equal(amRefuseToken(ctx, 'voidPlatinum'), 'noMatchingRock');

// Status inspection
const st0 = automineOreStatus(ctx);
assert.equal(st0.installed, true);
assert.equal(st0.hasLaser, true);
assert.equal(st0.laserTier, 1);
assert.deepEqual(st0.availableOres.sort(), ['livingRock', 'rawOre'].sort());

// Engage with NO pre-locked rock on rawOre filter
const engRaw = rw.act({ v: 2, name: 'engageAutomine', args: { ore: 'rawOre' } });
assert.equal(engRaw.ok, true, 'engageAutomine succeeds with no pre-locked rock');
assert.equal(ctx.automine.engaged, true);
assert.equal(ctx.automine.ore, 'rawOre');
assert.equal(ctx.targets.current, r0, 'auto-locked nearest matching rawOre asteroid r0');

const obsEngaged = buildObservation(ctx);
assert.equal(obsEngaged.automine.installed, true);
assert.equal(obsEngaged.automine.hasLaser, true);
assert.equal(obsEngaged.automine.laserTier, 1);
assert.equal(obsEngaged.automine.ore, 'rawOre');
assert.ok(Array.isArray(obsEngaged.automine.availableOres));

// Simulate mining r0 to depletion and spawning a homing pod
for (let i = 0; i < 40; i++) stepLoop();
assert.equal(ctx.automine.wantMine, true, 'aims and activates wantMine on r0');
r0.ore = 0;
const podMat = new THREE.MeshBasicMaterial();
const pod0 = {
  id: 'mock-pod-0',
  mesh: new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), podMat),
  contents: [{ commodity: 'rawOre', units: 2 }],
  velocity: new THREE.Vector3(),
  bornAt: ctx.world.time,
  ttl: 300,
  home: true,
};
pod0.mesh.position.copy(r0.position);
ctx.scene.add(pod0.mesh);
ctx.pods.push(pod0);

// Should dwell in scooping while pod0 homes in, then auto-advance to r1
stepLoop();
assert.equal(ctx.automine.engaged, true, 'stays engaged after r0 depletes');
assert.equal(ctx.automine.phase, 'scooping', 'dwells in scooping phase while homing pod is inbound');
for (let i = 0; i < 300 && ctx.pods.length > 0; i++) stepLoop();
assert.equal(ctx.pods.length, 0, 'homing ore pod scooped into hold');
assert.equal(ctx.cargo.find((c) => c.commodity === 'rawOre')?.units, 2, 'cargo gained 2 rawOre');

stepLoop();
assert.equal(ctx.automine.engaged, true, 'stays engaged after pod scoop');
assert.equal(ctx.targets.current, r1, 'automatically acquired second matching rawOre asteroid r1');

// Deplete r1 (no pods left -> should exhaust cleanly because r2 is livingRock and r3 is hardness 3)
r1.ore = 0;
stepLoop();
assert.equal(ctx.automine.engaged, false, 'stops cleanly when all rawOre rocks are exhausted');
assert.equal(ctx.automine.reason, 'exhausted');
assert.equal(r2.ore, 2, 'livingRock was skipped under rawOre filter');

// ---- 4. 'all' filter + pre-locked rock priority + cargo-full stop ----
const r4 = makeMockRock(4, [0, 0, -65], 'slagIron', 3, 1);
const r5 = makeMockRock(5, [0, 0, -130], 'rawOre', 3, 1);
ctx.asteroids.list = [r2, r3, r4, r5];
ctx.targets.current = r2; // pre-locked matching cuttable rock under 'all'
ctx.cargo.length = 0;

const engAll = rw.act({ v: 2, name: 'engageAutomine', args: { ore: 'all' } });
assert.equal(engAll.ok, true);
assert.equal(ctx.targets.current, r2, 'pre-locked matching cuttable rock r2 is mined first');

r2.ore = 0;
stepLoop();
assert.equal(ctx.automine.engaged, true);
assert.equal(ctx.targets.current, r4, 'advances from livingRock r2 to slagIron r4 under All');

// Fill hold -> stops with reason 'cargo'
ctx.cargo.push({ commodity: 'rawOre', units: ctx.cargoCapacity });
stepLoop();
assert.equal(ctx.automine.engaged, false);
assert.equal(ctx.automine.reason, 'cargo');

// ---- 5. Interrupts: Escape (human), manual helm, hostile fire, autopilot/dock/jump ----
ctx.cargo.length = 0;
r4.ore = 3;
ctx.targets.current = null;
ctx.agent.optIn = false;
stepLoop(); // flush helmMarks after agent-owned automine ended

// Human engage via tryEngageAutomine + open-flight Escape cancel
assert.equal(tryEngageAutomine(ctx, { ore: 'all' }), '');
assert.equal(ctx.automine.engaged, true);
const keydownListeners = dom.winListeners?.keydown || [];
for (const fn of keydownListeners) fn({ code: 'Escape', repeat: false, preventDefault() {} });
assert.equal(ctx.automine.engaged, false);
assert.equal(ctx.automine.reason, 'cancel');

// Hostile fire disengage (solar/impact/NPC-vs-NPC ignored, player-targeted npcFire disengages)
assert.equal(tryEngageAutomine(ctx, { ore: 'all' }), '');
ctx.lastEvents.push({ type: 'playerHit', family: 'solar', damage: 2 });
ctx.lastEvents.push({ type: 'npcFire', weapon: 'cannon', target: 'otherNpc' });
stepLoop();
assert.equal(ctx.automine.engaged, true, 'solar hit and NPC-vs-NPC fire do not interrupt automine');

ctx.lastEvents.push({ type: 'npcFire', weapon: 'cannon', target: 'player' });
stepLoop();
assert.equal(ctx.automine.engaged, false);
assert.equal(ctx.automine.reason, 'underFire');

// Manual helm input break (human automine)
assert.equal(tryEngageAutomine(ctx, { ore: 'all' }), '');
for (const fn of keydownListeners) fn({ code: 'KeyD', repeat: false, preventDefault() {} });
stepLoop();
for (const fn of dom.winListeners?.keyup || []) fn({ code: 'KeyD', preventDefault() {} });
stepLoop();
assert.equal(ctx.automine.engaged, false);
assert.equal(ctx.automine.reason, 'input');

// Docked & jumping disengage
assert.equal(tryEngageAutomine(ctx, { ore: 'all' }), '');
ctx.flags.docked = true;
stepLoop();
assert.equal(ctx.automine.engaged, false);
assert.equal(ctx.automine.reason, 'docked');
ctx.flags.docked = false;

assert.equal(tryEngageAutomine(ctx, { ore: 'all' }), '');
ctx.gate.jumping = true;
stepLoop();
assert.equal(ctx.automine.engaged, false);
assert.equal(ctx.automine.reason, 'jumping');
ctx.gate.jumping = false;

// ---- 6. HUD automine chip & ore selector DOM checks ----
const hudRoot = globalThis.document.getElementById('hud');
function findByClass(node, cls) {
  if (!node) return null;
  if (typeof node.className === 'string' && node.className.split(/\s+/).includes(cls)) return node;
  for (const ch of node.children || []) {
    const hit = findByClass(ch, cls);
    if (hit) return hit;
  }
  return null;
}
const amChipEl = findByClass(hudRoot, 'rw-automine');
const amOreEl = findByClass(hudRoot, 'rw-automine-ore');
assert.ok(amChipEl && amOreEl, 'HUD automine chip and ore selector exist');
stepLoop();
assert.equal(amChipEl.classList.contains('is-hidden'), false, 'HUD automine chip visible when module installed');
assert.ok(amOreEl.children.length >= 2, 'HUD ore selector populated with All + ores');
assert.ok(amOreEl.children[0].textContent.includes('All cuttable'), 'All cuttable option labeled via textContent');

// Change ore via HUD selector
amOreEl.value = 'slagIron';
for (const fn of amOreEl._listeners?.change || []) fn({ type: 'change', target: amOreEl });
assert.equal(getAutomineOre(ctx), 'slagIron', 'HUD select change updates automine ore filter');

// ---- 7. Inter-belt Travel Drive fast travel, station bypass, and clean cancel ----
const amStateEl = findByClass(hudRoot, 'rw-automine-state');
assert.ok(amStateEl, 'HUD automine state readout exists');
setAutomineOre(ctx, 'all');
ctx.cargo.length = 0;
ctx.pods.length = 0;

// 7a. Long-range inter-belt transit: deplete Belt Alpha rock, fast-travel 10,000 u to Belt Beta
const beltA = makeMockRock(0, [-9500, -180, -6800], 'rawOre', 2, 1);
const beltB = makeMockRock(1, [-9500, -180, -16800], 'rawOre', 4, 1);
ctx.asteroids.list = [beltA, beltB];
ctx.targets.current = beltA;
ctx.ship.object.position.set(-9500, -180, -6740);
ctx.ship.object.quaternion.identity();
ctx.ship.velocity.set(0, 0, 0);
ctx.ship.speed = 0;
ctx.ship.travelState = 'off';
ctx.ship.travelSpool = 0;
ctx.ship.travelFactor = 0;
ctx.ship.travelCooldownUntil = 0;

assert.equal(tryEngageAutomine(ctx, { ore: 'all' }), '');
for (let i = 0; i < 30; i++) stepLoop();
assert.equal(ctx.automine.wantMine, true, 'cuts near Belt Alpha rock without Travel Drive');
assert.equal(ctx.automine.wantTravel, false, 'short in-belt approach does not engage Travel Drive');
assert.equal(ctx.ship.travelState, 'off', 'Travel Drive stays off inside the belt');

// Deplete Belt Alpha rock -> auto-locks Belt Beta 10,000 u away and fast-travels there
beltA.ore = 0;
let sawSpool = false;
let sawEngaged = false;
let sawHudTravel = false;
let maxSpeed = 0;
let travelEngageTransitions = 0;
let prevTravelOn = false;
let arrivedAtBeltB = false;
const tStartBelt = ctx.world.time;
for (let i = 0; i < 60 * 30; i++) {
  stepLoop(1 / 60);
  const ts = ctx.ship.travelState;
  const on = ts === 'spooling' || ts === 'engaged';
  if (on && !prevTravelOn) travelEngageTransitions += 1;
  prevTravelOn = on;
  if (ts === 'spooling') sawSpool = true;
  if (ts === 'engaged') sawEngaged = true;
  if (amStateEl.textContent === 'TRAVEL DRIVE') sawHudTravel = true;
  if (ctx.ship.speed > maxSpeed) maxSpeed = ctx.ship.speed;
  if (ctx.targets.current === beltB && ctx.automine.wantMine === true) {
    arrivedAtBeltB = true;
    break;
  }
}
const beltTripSec = ctx.world.time - tStartBelt;
assert.equal(sawSpool, true, 'inter-belt automine spools Travel Drive');
assert.equal(sawEngaged, true, 'inter-belt automine engages Travel Drive');
assert.equal(sawHudTravel, true, 'HUD automine chip displays TRAVEL DRIVE');
assert.ok(maxSpeed > 800, `inter-belt Travel Drive reaches fast-travel speed (got ${Math.round(maxSpeed)} u/s)`);
assert.equal(travelEngageTransitions, 1, `no Travel Drive chatter during coast-down (transitions=${travelEngageTransitions})`);
assert.equal(arrivedAtBeltB, true, 'arrived at Belt Beta rock and resumed cutting');
assert.equal(ctx.ship.travelState, 'off', 'Travel Drive cleanly off on arrival');
assert.ok(beltTripSec < 22, `10,000 u inter-belt trip completed briskly (${beltTripSec.toFixed(1)} s)`);
disengageAutomine(ctx, 'cancel');

// 7b. Mega-station bypass before Travel Drive: Freehold spawn -> Belt Alpha across Freehold Landing
const farRock = makeMockRock(0, [-9500, -180, -6800], 'rawOre', 4, 1);
ctx.asteroids.list = [farRock];
ctx.targets.current = null;
ctx.ship.object.position.set(2180, 48, 2400);
ctx.ship.object.quaternion.identity();
ctx.ship.velocity.set(0, 0, 0);
ctx.ship.speed = 0;
ctx.ship.travelState = 'off';
ctx.ship.travelSpool = 0;
ctx.ship.travelFactor = 0;
ctx.ship.travelCooldownUntil = 0;

assert.equal(tryEngageAutomine(ctx, { ore: 'all' }), '');
let sawBypass = false;
let sawBypassTravel = false;
let arrivedFromStation = false;
let stationHits = 0;
for (let i = 0; i < 60 * 45; i++) {
  stepLoop(1 / 60);
  if (ctx.automine.phase === 'bypass') sawBypass = true;
  if (ctx.ship.travelState === 'engaged') sawBypassTravel = true;
  for (const ev of ctx.lastEvents) {
    if (ev && ev.type === 'bodyHit' && ev.kind === 'station') stationHits += 1;
  }
  if (ctx.automine.wantMine === true) {
    arrivedFromStation = true;
    break;
  }
}
assert.equal(sawBypass, true, 'station-obstructed automine routes around mega-station first');
assert.equal(stationHits, 0, 'mega-station bypass avoids station collisions');
assert.equal(sawBypassTravel, true, 'engages Travel Drive once clear of mega-station');
assert.equal(arrivedFromStation, true, 'arrived at distant Belt Alpha from station spawn');
disengageAutomine(ctx, 'cancel');

// 7c. Cancelling automine mid-Travel Drive disengages Travel Drive cleanly
ctx.asteroids.list = [beltB];
ctx.targets.current = beltB;
ctx.ship.object.position.set(-9500, -180, -6800);
ctx.ship.object.quaternion.identity();
ctx.ship.velocity.set(0, 0, 0);
ctx.ship.speed = 0;
ctx.ship.travelState = 'off';
ctx.ship.travelSpool = 0;
ctx.ship.travelFactor = 0;
ctx.ship.travelCooldownUntil = 0;
assert.equal(tryEngageAutomine(ctx, { ore: 'all' }), '');
for (let i = 0; i < 60 * 5 && ctx.ship.travelState !== 'engaged'; i++) stepLoop(1 / 60);
assert.equal(ctx.ship.travelState, 'engaged', 'Travel Drive engaged before cancel test');
for (const fn of keydownListeners) fn({ code: 'Escape', repeat: false, preventDefault() {} });
stepLoop(1 / 60);
assert.equal(ctx.automine.engaged, false, 'Escape cancels automine during Travel Drive');
assert.equal(ctx.ship.travelState, 'off', 'cancelling automine mid-Travel Drive disengages Travel Drive');

// Removing int_automine hides HUD chip
delete mountedRow.fit.int_s2;
applyResolvedFitToPlayer(ctx, mountedRow);
stepLoop();
assert.equal(amChipEl.classList.contains('is-hidden'), true, 'HUD automine chip hidden when module not mounted');

// Restore state cleanly
mountedRow.fit = savedFit;
applyResolvedFitToPlayer(ctx, mountedRow);
setAutomineOre(ctx, 'all');
disengageAutomine(ctx, 'restore');
ctx.asteroids.list = savedAsteroids;
ctx.pods.length = 0;
ctx.pods.push(...savedPods);
ctx.cargo.length = 0;
ctx.targets.current = null;
ctx.ship.object.position.copy(savedShipPos);
ctx.ship.object.quaternion.copy(savedShipQuat);

console.log('ISSUE457 AUTOMINE MODULE PASS');
