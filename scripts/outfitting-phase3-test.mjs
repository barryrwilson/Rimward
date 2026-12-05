/**
 * Issue #443 (Shipyard & Outfitting Phase 3) — Expanded T1–T4 Weapons (16
 * Families + 4 Turret Classes), Configurable Fire Groups (1–5), Lightweight
 * Budgets & Career Equipment Hooks, 3 Blended Builds, Faction Yard Stock
 * Standing Gates & Extreme-Mass Autopilot Docking Safety Test Suite.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/outfitting-phase3-test.mjs
 */

import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import {
  U,
  createShipState,
  applyHit,
  tickShipState,
} from '../src/game/state.js';
import {
  buildStockFit,
} from '../src/game/hull-sockets.js';
import {
  getModule,
  yardModulesFor,
} from '../src/game/modules.js';
import {
  resolveShipFit,
  resolveMountedFit,
  effectiveTargetRange,
  effectiveAmmoMax,
  activeGroupHasMining,
} from '../src/game/ship-fit.js';
import { turnRateFor, hoverTurnRateFor } from '../src/game/flight-feel.js';
import {
  commitRefit,
  switchTo,
  applyResolvedFitToPlayer,
  applyFlightEnvelope,
} from '../src/game/hangar.js';
import { purchaseYardHull } from '../src/game/shipyard.js';
import { getHardpointMuzzleWorld } from '../src/systems/hardpoint-rig.js';
import { spawnPod, spawnSurvivorPod } from '../src/game/pods.js';
import { prisonerHandoverRates, applyPrisonerHandover } from '../src/game/prisoners.js';
import {
  stepShadow,
  freshShadowState,
  shadowDetectable,
} from '../src/game/courier-shadow.js';
import { playerInterestChance, visiblePlayerCargoValue } from '../src/systems/npc.js';
import { drydockRestockAll } from '../src/systems/outfitting-desk.js';
import { weaponHudLabel } from '../src/systems/hud.js';
import { tryApproachDock, disengage } from '../src/game/autopilot.js';

let passed = 0;
let failed = 0;
function pin(name, ok, detail) {
  if (ok) {
    passed++;
    console.log('ok', name);
    return;
  }
  failed++;
  console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 700));
}

// Deterministic PRNG for repeatable combat/docking runs.
let seed = 44301;
const origRandom = Math.random;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const dt = 1 / 60;

const sysMap = Object.fromEntries(systems);
const combatSys = sysMap.combat;
const asteroidsSys = sysMap.asteroids;
const podsSys = sysMap.pods;
const shipSys = sysMap.ship;
const hudSys = sysMap.hud;
const stationSys = sysMap.station;
const hailSys = sysMap.hail;

function tick(n, owners = systems) {
  for (let i = 0; i < n; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    for (const [, system] of owners) system.update?.(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

// Dismiss title & pick origin so live systems run normally.
for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') {
    node.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
tick(10);

function mountedRow() {
  return ctx.world.hangar.hulls.find((h) => h.id === ctx.world.hangar.mountedId);
}

function switchHull(hullId) {
  ctx.flags.docked = true;
  ctx.flags.combat = false;
  ctx.gate.jumping = false;
  if (ctx.world.hangar.mountedId === hullId) return;
  assert.equal(switchTo(ctx, hullId).ok, true, `switchTo ${hullId}`);
}

/** Place player cleanly in open space facing -Z with camera aligned down -Z. */
function placePlayerOpenSpace(pos = [0, 400, 1400]) {
  ctx.world.time += 6;
  ctx.elapsed += 6;
  ctx.flags.docked = false;
  ctx.flags.paused = false;
  ctx.gate.jumping = false;
  ctx.ship.object.position.set(pos[0], pos[1], pos[2]);
  ctx.ship.object.quaternion.identity(); // forward is -Z
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.ship.object.updateMatrixWorld(true);
  // Align camera directly behind hull looking along -Z so reticle ray = forward
  ctx.camera.position.set(pos[0], pos[1] + 2, pos[2] + 18);
  ctx.camera.quaternion.identity();
  ctx.camera.updateMatrixWorld(true);
  ctx.player.heat = 0;
  ctx.player.overheated = false;
  ctx.player.power = ctx.player.powerMax ?? 100;
  ctx.player.hull = ctx.player.hullMax;
  ctx.player.screen = ctx.player.screenMax;
  ctx.player.shell = ctx.player.shellMax;
  ctx.player.engine = ctx.player.engineMax;
  ctx.player.engineOut = false;
  ctx.player.disabled = false;
  ctx.player.destroyed = false;
  ctx.input.fireHeld = false;
  ctx.input.weaponGroup = 1;
  ctx.targets.current = null;
}

/** Apply a direct synthetic fit on the mounted hull and sync live ship/player/mags. */
function setMountedFit(fitMap) {
  const row = mountedRow();
  row.fit = fitMap;
  const resolved = resolveShipFit(row);
  for (const [, entry] of Object.entries(row.fit)) {
    const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
    if (mod && Number.isInteger(mod.ammoMax) && mod.ammoMax > 0) {
      entry.ammo = effectiveAmmoMax(mod, resolved.ammoMult);
    }
  }
  applyResolvedFitToPlayer(ctx, row, resolved);
  applyFlightEnvelope(ctx, row.classKey, resolved);
  ctx.cargoCapacity = resolved.cargoCapacity;
  ctx.world.concealedMounts = resolved.concealed === true;
  ctx.world.scanner = Math.min(2, resolved.scannerTier);
  ctx.world.miningLaser = resolved.miningTier;
  ctx.ship.syncHardware?.();
  return { row, resolved };
}

/** Spawn a minimal target NPC ship cleanly ahead of player (-Z) for combat assertions. */
function makeTargetShip({
  id = 'test-target',
  classKey = 'heavy',
  faction = 'redledger',
  role = 'pirate',
  pos = [0, 400, 1180],
  resolve = 70,
  shield = null,
} = {}) {
  const st = createShipState(classKey, { name: id, faction, resolve });
  if (shield === 0) {
    st.screen = 0;
    st.shell = 0;
  }
  const obj = new THREE.Group();
  obj.position.set(pos[0], pos[1], pos[2]);
  obj.quaternion.identity();
  obj.updateMatrixWorld(true);
  ctx.scene.add(obj);
  const ship = {
    id,
    role,
    object: obj,
    state: st,
    velocity: new THREE.Vector3(),
    ai: {
      role,
      mode: 'hunt',
      target: 'player',
      intent: true,
      fireCd: 0,
      missileCd: 0,
      resolveBoost: 0,
    },
    record: { id, faction, role, classKey, state: 'alive', system: 'freehold', temper: 0.5 },
  };
  ctx.ships.push(ship);
  return ship;
}

function clearTestShips() {
  for (const s of ctx.ships) {
    if (s?.object?.parent) s.object.parent.remove(s.object);
  }
  ctx.ships.length = 0;
  ctx.targets.current = null;
}

/** Fire active weapon group for `frames` ticks and collect all events emitted. */
function fireAndCollect(frames = 25, owners = [['combat', combatSys], ['ship', shipSys]], coastFrames = 45) {
  const emitted = [];
  ctx.input.fireHeld = true;
  for (let i = 0; i < frames; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    for (const [, sys] of owners) sys.update?.(dt);
    emitted.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  ctx.input.fireHeld = false;
  for (let i = 0; i < coastFrames; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    for (const [, sys] of owners) sys.update?.(dt);
    emitted.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  return emitted;
}

// Acquire a heavy, freighter, and cutter into the hangar for multi-hull tests.
ctx.flags.docked = true;
ctx.world.credits = 500000;
const heavyBuy = purchaseYardHull(ctx, 'heavy');
const freighterBuy = purchaseYardHull(ctx, 'freighter');
const cutterBuy = purchaseYardHull(ctx, 'cutter');
assert.equal(heavyBuy.ok, true);
assert.equal(freighterBuy.ok, true);
assert.equal(cutterBuy.ok, true);
const starterLightId = ctx.world.hangar.hulls.find((h) => h.classKey === 'light').id;

// ============================================================================
// 1. ALL 16 WEAPON FAMILIES + 4 TURRET CLASSES MATRIX
// ============================================================================
// Heavy sockets: hp_fore_l(M), hp_fore_r(M), hp_belly(M ord/flex), hp_dorsal(S tur), hp_ventral(S tur)
// Internals: int_s1, int_s2, int_m1, int_m2

switchHull(heavyBuy.row.id);
const baseHeavyFit = () => ({
  ...buildStockFit('heavy'),
  core_reactor: { mod: 'core_reactor_m4a' },
});

// 1.1 Pulse Cannon
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_fore_l: { mod: 'pulse_cannon_m2', group: 1 }, hp_fore_r: null, hp_belly: null });
{
  const tgt = makeTargetShip({ id: 'tgt-pulse', pos: [0, 400, 1180] });
  ctx.targets.current = tgt;
  const screenBefore = tgt.state.screen;
  const evs = fireAndCollect(15);
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'energy');
  pin('1.1 pulse_cannon fires energy bolts and damages target shields',
    fired && tgt.state.screen < screenBefore && ctx.player.heat > 0,
    { fired, screenBefore, screenAfter: tgt.state.screen, heat: ctx.player.heat });
}

// 1.2 Beam Laser — couples with Unknowables (while non-beam pulse does not) + T4 power draw
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_fore_l: { mod: 'pulse_cannon_m2', group: 1 }, hp_fore_r: { mod: 'beam_laser_m4', group: 2 }, hp_belly: null });
{
  const unk = makeTargetShip({ id: 'tgt-unk', faction: 'unknowables', pos: [0, 400, 1180] });
  ctx.targets.current = unk;
  const scr0 = unk.state.screen;
  ctx.input.weaponGroup = 1;
  fireAndCollect(12);
  const pulseBlocked = unk.state.screen === scr0;

  ctx.input.weaponGroup = 2;
  // Set player powerRegen to 0 briefly so we directly observe T4 Resonance Lance powerPerSec draw
  const savedRegen = ctx.player.powerRegen;
  ctx.player.powerRegen = 0;
  ctx.player.power = 100;
  const evs = fireAndCollect(24, [['combat', combatSys], ['ship', shipSys]], 0);
  const pwrAfter = ctx.player.power;
  ctx.player.powerRegen = savedRegen;
  const beamFired = evs.some((e) => e.type === 'playerFire' && e.family === 'beam');
  pin('1.2 beam_laser couples with Unknowables (pulse blocked) and T4 draws power',
    pulseBlocked && beamFired && unk.state.screen < scr0 && pwrAfter < 100,
    { pulseBlocked, beamFired, scr0, scrAfter: unk.state.screen, pwrAfter });
}

// 1.3 Plasma Lance — heavy hull multiplier
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_fore_l: { mod: 'plasma_lance_m2', group: 1 }, hp_fore_r: null, hp_belly: null });
{
  const tgt = makeTargetShip({ id: 'tgt-plasma', pos: [0, 400, 1180], shield: 0 });
  ctx.targets.current = tgt;
  const hull0 = tgt.state.hull;
  const evs = fireAndCollect(25);
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'plasma');
  pin('1.3 plasma_lance fires superheated bolts with heavy hull impact',
    fired && hull0 - tgt.state.hull >= 35,
    { fired, hullDmg: hull0 - tgt.state.hull });
}

// 1.4 Autocannon — low heat, ammo-fed, elevated hull damage
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_fore_l: { mod: 'autocannon_m2', group: 1 }, hp_fore_r: null, hp_belly: null });
{
  const row = mountedRow();
  const ammo0 = row.fit.hp_fore_l.ammo;
  const tgt = makeTargetShip({ id: 'tgt-auto', pos: [0, 400, 1180], shield: 0 });
  ctx.targets.current = tgt;
  const hull0 = tgt.state.hull;
  const evs = fireAndCollect(20);
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'kinetic');
  pin('1.4 autocannon fires ammo-fed low-heat ballistic rounds and decrements slot ammo',
    fired && row.fit.hp_fore_l.ammo < ammo0 && tgt.state.hull < hull0,
    { fired, ammo0, ammoAfter: row.fit.hp_fore_l.ammo, hullDmg: hull0 - tgt.state.hull });
}

// 1.5 Railgun — T3/T4 shell pierce through active shields
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_fore_l: { mod: 'railgun_m4', group: 1 }, hp_fore_r: null, hp_belly: null });
{
  const tgt = makeTargetShip({ id: 'tgt-rail', classKey: 'freighter', pos: [0, 400, 1100] });
  ctx.targets.current = tgt;
  const hull0 = tgt.state.hull;
  const scr0 = tgt.state.screen;
  const evs = fireAndCollect(15);
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'rail');
  pin('1.5 railgun T4 pierces active shields directly into hull/engines',
    fired && tgt.state.screen < scr0 && tgt.state.hull < hull0,
    { fired, scrDmg: scr0 - tgt.state.screen, hullDmg: hull0 - tgt.state.hull });
}

// 1.6 Flak — proximity airburst vs off-center fighter & incoming dart intercept
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_fore_l: { mod: 'flak_m3', group: 1 }, hp_fore_r: null, hp_belly: null });
{
  // Place small target 16u off-center so direct ray misses hull proxy, testing airburst proximity!
  const nimble = makeTargetShip({ id: 'tgt-flak', classKey: 'light', pos: [16, 400, 1180] });
  ctx.targets.current = null;
  const scr0 = nimble.state.screen;
  const evs = fireAndCollect(20);
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'flak');

  // Incoming dart interception by flak airburst
  clearTestShips();
  placePlayerOpenSpace();
  const bomber = makeTargetShip({ id: 'tgt-flak-bomber', pos: [0, 400, 1210] });
  ctx.events.push({ type: 'npcFire', ship: bomber, weapon: 'missile', target: 'player' });
  const pScr0 = ctx.player.screen;
  fireAndCollect(24, [['combat', combatSys]], 20);
  const dartIntercepted = ctx.player.screen === pScr0;

  pin('1.6 flak airbursts in proximity of off-center fighter and intercepts incoming darts',
    fired && nimble.state.screen < scr0 && dartIntercepted,
    { fired, scr0, scrAfter: nimble.state.screen, dartIntercepted, pScr0, pScrAfter: ctx.player.screen });
}

// 1.7 Ion Disruptor — shield/engine strip + T3/T4 power drain
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_fore_l: { mod: 'ion_disruptor_m4', group: 2 }, hp_fore_r: null, hp_belly: null });
{
  const tgt = makeTargetShip({ id: 'tgt-ion', pos: [0, 400, 1180] });
  tgt.state.power = 100;
  ctx.targets.current = tgt;
  ctx.input.weaponGroup = 2;
  const scr0 = tgt.state.screen;
  const evs = fireAndCollect(15);
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'disruptor');
  pin('1.7 ion_disruptor T4 strips shields and drains target power',
    fired && tgt.state.screen < scr0 && tgt.state.power < 100,
    { fired, scrDmg: scr0 - tgt.state.screen, powerAfter: tgt.state.power });
}

// 1.8 EMP Arc — T3 stallSec + T4 25% screen bleed into engines
{
  const stT3 = createShipState('cutter', { faction: 'redledger' });
  const modT3 = getModule('emp_arc_m3');
  applyHit(stT3, { damage: modT3.damage, family: 'emp', facet: 'fore', now: 100, weapon: modT3 });
  const stalled = Number.isFinite(stT3.empStallUntil) && stT3.empStallUntil >= 101.4;

  // Use freighter (screen=100, shell=150) so shields stay active while T4 EMP bleeds 25% straight to engines
  const stT4 = createShipState('freighter', { faction: 'redledger' });
  const modT4 = getModule('emp_arc_s4');
  const eng0 = stT4.engine;
  const hull0 = stT4.hull;
  applyHit(stT4, { damage: modT4.damage, family: 'emp', facet: 'fore', now: 100, weapon: modT4 });
  const bledThroughScreen = (stT4.screen > 0 || stT4.shell > 0) && stT4.engine < eng0 && stT4.hull === hull0;

  clearTestShips();
  placePlayerOpenSpace();
  setMountedFit({ ...baseHeavyFit(), hp_fore_l: { mod: 'emp_arc_m3', group: 2 }, hp_fore_r: null, hp_belly: null });
  const tgt = makeTargetShip({ id: 'tgt-emp', pos: [0, 400, 1180] });
  ctx.targets.current = tgt;
  ctx.input.weaponGroup = 2;
  const evs = fireAndCollect(15);
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'emp');
  pin('1.8 emp_arc fires live, T3 stalls drives/weapons, T4 bleeds 25% past screen to engines',
    fired && stalled && bledThroughScreen && tgt.state.empStallUntil > ctx.world.time - 2,
    { fired, stalled, bledThroughScreen, empStallUntil: tgt.state.empStallUntil });
}

// 1.9 Mining Laser S vs M (hardness 1–4 + 1.5x M extraction) in custom fire group 5
clearTestShips();
placePlayerOpenSpace();
{
  const modS2 = getModule('mining_laser_s2');
  const modM2 = getModule('mining_laser_m2');
  const mRatio = modM2.extractPerSec / modS2.extractPerSec;

  const rock = ctx.asteroids.list.find((r) => !r.depleted && r.ore > 2);
  assert.ok(rock, 'found live asteroid in freehold');
  setMountedFit({ ...baseHeavyFit(), hp_belly: { mod: 'mining_laser_m3', group: 5 }, hp_fore_l: null, hp_fore_r: null });
  const playerPos = rock.position.clone().add(new THREE.Vector3(0, 0, rock.radius + 70));
  placePlayerOpenSpace([playerPos.x, playerPos.y, playerPos.z]);
  ctx.input.weaponGroup = 5;
  const groupHasMining = activeGroupHasMining(ctx);
  const evs = fireAndCollect(20, [['combat', combatSys], ['asteroids', asteroidsSys]], 5);
  const mineHitEv = evs.find((e) => e.type === 'mineHit' && e.actor === 'player');
  pin('1.9 mining_laser S/M scales 1.5x M rate, works in custom group 5, and emits mineHit',
    Math.abs(mRatio - 1.5) < 0.05 && groupHasMining && !!mineHitEv && mineHitEv.laserTier === 3 && mineHitEv.extractPerSec > modS2.extractPerSec,
    { mRatio, groupHasMining, mineHitEv });
}

// 1.10 Tractor Beam — passive scoop range & active pull
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_belly: { mod: 'tractor_beam_m3', group: 3 }, hp_fore_l: null, hp_fore_r: null });
{
  ctx.pods.length = 0;
  ctx.cargo.length = 0;
  const pod = spawnPod(ctx, [{ commodity: 'rawOre', units: 2 }], new THREE.Vector3(0, 400, 1305), new THREE.Vector3(0, 0, 0));
  const dist0 = pod.mesh.position.distanceTo(ctx.ship.object.position);
  ctx.input.weaponGroup = 3;
  ctx.input.fireHeld = true;
  tick(40, [['combat', combatSys], ['pods', podsSys]]);
  ctx.input.fireHeld = false;
  const distAfter = ctx.pods.includes(pod) ? pod.mesh.position.distanceTo(ctx.ship.object.position) : 0;
  pin('1.10 tractor_beam actively pulls distant pod toward hull and expands passive scoop range',
    resolveMountedFit(ctx).scoopRangeMult > 2.0 && distAfter < dist0 - 12,
    { scoopRangeMult: resolveMountedFit(ctx).scoopRangeMult, dist0, distAfter });
}

// 1.11 Dart Rack (S/M seekers)
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_belly: { mod: 'dart_rack_m2', group: 4 }, hp_fore_l: null, hp_fore_r: null });
{
  const row = mountedRow();
  const ammo0 = row.fit.hp_belly.ammo;
  const tgt = makeTargetShip({ id: 'tgt-dart', pos: [0, 400, 1180] });
  ctx.targets.current = tgt;
  ctx.input.weaponGroup = 4;
  const scr0 = tgt.state.screen;
  const evs = fireAndCollect(10);
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'missile');
  pin('1.11 dart_rack fires guided seeker, spends ammo, and impacts locked target',
    fired && row.fit.hp_belly.ammo === ammo0 - 1 && tgt.state.screen < scr0,
    { fired, ammo0, ammoAfter: row.fit.hp_belly.ammo, scrDmg: scr0 - tgt.state.screen });
}

// 1.12 Heavy Torpedo (slow siege ordnance)
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_belly: { mod: 'torpedo_m3', group: 4 }, hp_fore_l: null, hp_fore_r: null });
{
  const row = mountedRow();
  const ammo0 = row.fit.hp_belly.ammo;
  const tgt = makeTargetShip({ id: 'tgt-torp', classKey: 'freighter', pos: [0, 400, 1220] });
  ctx.targets.current = tgt;
  ctx.input.weaponGroup = 4;
  const totalDef0 = tgt.state.screen + tgt.state.shell + tgt.state.hull;
  const evs = fireAndCollect(10, [['combat', combatSys], ['ship', shipSys]], 65);
  const totalDefAfter = tgt.state.screen + tgt.state.shell + tgt.state.hull;
  const fired = evs.some((e) => e.type === 'playerFire' && e.family === 'torpedo');
  pin('1.12 torpedo fires slow siege ordnance with massive impact',
    fired && row.fit.hp_belly.ammo === ammo0 - 1 && (totalDef0 - totalDefAfter) >= 80,
    { fired, ammoAfter: row.fit.hp_belly.ammo, dmg: totalDef0 - totalDefAfter });
}

// 1.13 Swarm Pod — 4-7 micro-seekers + T3 resolveShock
clearTestShips();
placePlayerOpenSpace();
setMountedFit({ ...baseHeavyFit(), hp_belly: { mod: 'swarm_pod_m3', group: 4 }, hp_fore_l: null, hp_fore_r: null });
{
  const row = mountedRow();
  const ammo0 = row.fit.hp_belly.ammo;
  const tgt = makeTargetShip({ id: 'tgt-swarm', classKey: 'heavy', pos: [0, 400, 1220], resolve: 75 });
  ctx.targets.current = tgt;
  ctx.input.weaponGroup = 4;
  const evs = fireAndCollect(10, [['combat', combatSys], ['ship', shipSys]], 60);
  const swarmEv = evs.find((e) => e.type === 'playerFire' && e.family === 'swarm');
  pin('1.13 swarm_pod fires 4-7 micro-seekers in 1 salvo and T3 applies resolveShock',
    !!swarmEv && swarmEv.salvoCount >= 4 && row.fit.hp_belly.ammo === ammo0 - 1 && (tgt.state.resolveShock ?? 0) > 0 && tgt.state.resolve < 75,
    { swarmEv, ammoAfter: row.fit.hp_belly.ammo, resolveShock: tgt.state.resolveShock, resolve: tgt.state.resolve });
}

// 1.14 Aft Mine — proximity detonation, lock break, T3 engine drag, T4 sensor flash (on freighter hp_aft)
switchHull(freighterBuy.row.id);
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...buildStockFit('freighter'),
  core_reactor: { mod: 'core_reactor_m4a' },
  hp_aft: { mod: 'aft_mine_m3', group: 4 },
});
{
  const row = mountedRow();
  const ammo0 = row.fit.hp_aft.ammo;
  ctx.input.weaponGroup = 4;
  const evs = fireAndCollect(6, [['combat', combatSys]], 5);
  const mineFired = evs.some((e) => e.type === 'playerFire' && e.family === 'mine');
  // Place pursuer directly behind player (+Z) where the aft mine drifts and arms after 0.55s
  const pursuer = makeTargetShip({ id: 'tgt-mine-t3', pos: [0, 400, 1418] });
  const scr0 = pursuer.state.screen;
  tick(60, [['combat', combatSys]]);
  const t3Hit = pursuer.state.screen < scr0 && pursuer.state.empStallUntil > ctx.world.time;

  const stT4 = createShipState('cutter', { faction: 'redledger' });
  applyHit(stT4, { damage: 48, family: 'mine', facet: 'fore', now: 200, weapon: getModule('aft_mine_m4') });
  const t4Flash = Number.isFinite(stT4.sensorFlashUntil) && stT4.sensorFlashUntil > 202;

  // Test lock break: drop aft mine while an incoming NPC missile is locked onto player
  clearTestShips();
  placePlayerOpenSpace();
  const shooter = makeTargetShip({ id: 'tgt-mine-lock', pos: [0, 400, 1650] });
  ctx.events.push({ type: 'npcFire', ship: shooter, weapon: 'missile', target: 'player' });
  tick(2, [['combat', combatSys]]);
  ctx.input.weaponGroup = 4;
  const lockBreakEvs = fireAndCollect(6, [['combat', combatSys]], 10);
  const brokeLockComm = lockBreakEvs.some((e) => e.type === 'commLine' && /lock broken/i.test(e.text || ''));

  pin('1.14 aft_mine drops aft, breaks incoming seeker lock, detonates on pursuer with T3 engineDrag, T4 sensorBlind',
    mineFired && row.fit.hp_aft.ammo === ammo0 - 2 && t3Hit && t4Flash && brokeLockComm,
    { mineFired, ammoAfter: row.fit.hp_aft.ammo, t3Hit, t4Flash, brokeLockComm, empStall: pursuer.state.empStallUntil });
}

// 1.15a Turret Energy + Kinetic (ammo-fed) on heavy (hp_dorsal, hp_ventral)
switchHull(heavyBuy.row.id);
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...baseHeavyFit(),
  hp_dorsal: { mod: 'turret_energy_s2' },
  hp_ventral: { mod: 'turret_kinetic_s2' },
});
{
  const row = mountedRow();
  const kinAmmo0 = row.fit.hp_ventral.ammo;
  // Place one hostile dorsal (+Y) and one ventral (-Y) so each hemisphere turret fires!
  const hostileTop = makeTargetShip({ id: 'tgt-turret-top', pos: [0, 520, 1300] });
  const hostileBot = makeTargetShip({ id: 'tgt-turret-bot', pos: [0, 280, 1300] });
  ctx.targets.current = hostileTop;
  const scrTop0 = hostileTop.state.screen;
  const scrBot0 = hostileBot.state.screen;
  const emitted = [];
  for (let i = 0; i < 65; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    combatSys.update(dt);
    emitted.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  const energyFired = emitted.some((e) => e.type === 'playerFire' && e.family === 'turret_energy');
  const kinFired = emitted.some((e) => e.type === 'playerFire' && e.family === 'turret_kinetic');
  pin('1.15a turret_energy and ammo-fed turret_kinetic track and fire in hemisphere',
    energyFired && kinFired && row.fit.hp_ventral.ammo < kinAmmo0
      && (hostileTop.state.screen < scrTop0 || hostileBot.state.screen < scrBot0),
    { energyFired, kinFired, kinAmmo0, kinAmmoAfter: row.fit.hp_ventral.ammo });
}

// 1.15b turret_pd intercepts incoming NPC missile
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...baseHeavyFit(),
  hp_dorsal: { mod: 'turret_pd_s4' },
  hp_ventral: { mod: 'turret_pd_s4' },
});
{
  const bomber = makeTargetShip({ id: 'tgt-bomber', pos: [0, 660, 1400] });
  // Combat consumes same-frame ctx.events 'npcFire' { ship, weapon: 'missile', target: 'player' }
  ctx.events.push({ type: 'npcFire', ship: bomber, weapon: 'missile', target: 'player' });
  const pScr0 = ctx.player.screen;
  let pdShots = 0;
  for (let i = 0; i < 60; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    combatSys.update(dt);
    pdShots += ctx.events.filter((e) => e.type === 'playerFire' && e.family === 'turret_pd').length;
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  pin('1.15b turret_pd tracks and intercepts incoming NPC seeker before hull hit',
    pdShots >= 1 && ctx.player.screen === pScr0,
    { pdShots, pScr0, pScrAfter: ctx.player.screen });
}

// 1.15c turret_util hands-free tractoring & mining on freighter (hp_dorsal, hp_ventral)
switchHull(freighterBuy.row.id);
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...buildStockFit('freighter'),
  core_reactor: { mod: 'core_reactor_m4a' },
  hp_dorsal: { mod: 'turret_util_m2' },
  hp_ventral: { mod: 'turret_util_m2' },
});
{
  ctx.pods.length = 0;
  const pod = spawnPod(ctx, [{ commodity: 'rawOre', units: 1 }], new THREE.Vector3(0, 428, 1400), new THREE.Vector3(0, 0, 0));
  const d0 = pod.mesh.position.distanceTo(ctx.ship.object.position);
  tick(40, [['combat', combatSys]]);
  const dAfter = pod.mesh.position.distanceTo(ctx.ship.object.position);

  ctx.pods.length = 0;
  const rock = ctx.asteroids.list.find((r) => !r.depleted && r.ore > 2);
  ctx.ship.object.position.copy(rock.position).add(new THREE.Vector3(0, -(rock.radius + 55), 0));
  ctx.ship.object.quaternion.identity();
  ctx.ship.object.updateMatrixWorld(true);
  let utilMineHits = 0;
  for (let i = 0; i < 35; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    combatSys.update(dt);
    utilMineHits += ctx.events.filter((e) => e.type === 'mineHit' && e.actor === 'player').length;
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  pin('1.15c turret_util auto-tractors nearby pods and hands-free mines nearby asteroids',
    dAfter < d0 - 2 && utilMineHits >= 1,
    { d0, dAfter, utilMineHits });
}

// ============================================================================
// 2. CONFIGURABLE FIRE GROUPS (1–5), 3D MUZZLES, DRY FIRE & HUD
// ============================================================================

switchHull(starterLightId);
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...buildStockFit('light'),
  core_reactor: { mod: 'core_reactor_s4a' },
  hp_fore_l: { mod: 'pulse_cannon_s2', group: 1 },
  hp_fore_r: { mod: 'autocannon_s2', group: 1 },
  hp_chin: { mod: 'ion_disruptor_s2', group: 4 },
});
{
  const mL = new THREE.Vector3();
  const mR = new THREE.Vector3();
  getHardpointMuzzleWorld(ctx.ship.object, 'hp_fore_l', 'light', mL);
  getHardpointMuzzleWorld(ctx.ship.object, 'hp_fore_r', 'light', mR);
  const muzzleSep = mL.distanceTo(mR);

  ctx.input.weaponGroup = 1;
  const evs1 = fireAndCollect(12);
  const hasPulse = evs1.some((e) => e.type === 'playerFire' && e.slotId === 'hp_fore_l' && e.family === 'energy');
  const hasAuto = evs1.some((e) => e.type === 'playerFire' && e.slotId === 'hp_fore_r' && e.family === 'kinetic');

  // Group 5 on living starter light with empty Group 5 stays Psionic Bolt!
  const row = mountedRow();
  row.hullKind = 'living';
  ctx.player.hullKind = 'living';
  ctx.bio.active = true;
  ctx.input.weaponGroup = 5;
  ctx.player.power = 100;
  const evs5 = fireAndCollect(10);
  const psionicFired = evs5.some((e) => e.type === 'playerFire' && e.weapon === 'psionic');

  // Dry fire at 0 ammo spends ZERO heat and ZERO ammo
  row.fit.hp_fore_r.ammo = 0;
  row.fit.hp_fore_l = null;
  ctx.player.heat = 0;
  ctx.input.weaponGroup = 1;
  const evsDry = fireAndCollect(10);
  const dryOk = evsDry.filter((e) => e.type === 'playerFire').length === 0
    && ctx.player.heat === 0
    && row.fit.hp_fore_r.ammo === 0;

  // HUD multi-weapon label (text-safe) & zero .rw-reticle aim-glass additions
  row.fit.hp_fore_l = { mod: 'pulse_cannon_s2', group: 1 };
  row.fit.hp_fore_r.ammo = 50;
  ctx.input.weaponGroup = 1;
  ctx.elapsed += 0.5;
  hudSys.update(0.1);
  const allNodes = [...dom.walkDom(document.body)];
  const wpnText = weaponHudLabel(ctx);
  const domHasWpn = allNodes.some((n) => n.textContent === wpnText);
  const reticleNode = allNodes.find((n) => n.className === 'rw-reticle');
  const multiLabelOk = wpnText.includes('Militia Pulse') && wpnText.includes('Rotary Repeater') && wpnText.includes('50') && domHasWpn;
  const reticleGaugeLeak = allNodes.some((n) => n.className && /gauge|arc-bar|heat-ring|power-ring/i.test(n.className));

  pin('2.1 Fire groups 1-5 fire multi-socket from distinct 3D muzzles, keep Group 5 Psionic fallback, dry-fire clean, HUD text-safe & reticle clean',
    muzzleSep > 0.5 && hasPulse && hasAuto && psionicFired && dryOk && multiLabelOk && !!reticleNode && !reticleGaugeLeak,
    { muzzleSep, hasPulse, hasAuto, psionicFired, dryOk, wpnText, domHasWpn, reticleGaugeLeak });
}

// ============================================================================
// 3. LIGHTWEIGHT BUDGETS, CORE & INTERNAL EQUIPMENT CAREER HOOKS
// ============================================================================

{
  const stockTurn = turnRateFor('light', 120, 1.0);
  const agileTurn = turnRateFor('light', 120, 1.25);
  const heavyTurn = turnRateFor('light', 120, 0.78);
  const hoverAgile = hoverTurnRateFor('light', 0, 1.25);
  const hoverBase = hoverTurnRateFor('light', 0, 1.0);

  switchHull(heavyBuy.row.id);
  setMountedFit({
    ...buildStockFit('heavy'),
    core_reactor: { mod: 'core_reactor_m4a' },
    core_drives: { mod: 'core_drives_m4a' },
    core_shields: { mod: 'core_shields_m2b' }, // 30/70 deep-shell split
    int_m1: { mod: 'int_heatsink_m3' },
    int_m2: { mod: 'int_armor_m3' },
    int_s1: { mod: 'int_repair_s2' },
    int_s2: { mod: 'int_shield_s3' },
  });
  const fit = resolveMountedFit(ctx);
  const screenFracActual = ctx.player.screenMax / (ctx.player.screenMax + ctx.player.shellMax);

  ctx.player.power = 10;
  ctx.player.heat = ctx.player.heatMax - 5;
  ctx.player.overheated = true;
  tickShipState(ctx.player, 1000, 1.0);
  const powerGain = ctx.player.power - 10;
  const heatDrop = (ctx.player.heatMax - 5) - ctx.player.heat;

  const unarmored = createShipState('heavy');
  unarmored.screen = 0; unarmored.shell = 0;
  const armored = createShipState('heavy');
  armored.screen = 0; armored.shell = 0;
  armored.subsysBleedResist = fit.subsysBleedResist;
  applyHit(unarmored, { damage: 20, family: 'energy', facet: 'aft', now: 500 });
  applyHit(armored, { damage: 20, family: 'energy', facet: 'aft', now: 500 });
  const bleedReduced = (unarmored.engineMax - unarmored.engine) > (armored.engineMax - armored.engine);

  ctx.player.hull = ctx.player.hullMax - 40;
  ctx.player.engine = ctx.player.engineMax - 20;
  ctx.player.lastCombatAt = 1000;
  ctx.player.lastHitAt = 1000;
  const hullMidCombat = ctx.player.hull;
  tickShipState(ctx.player, 1002, 2.0);
  const noCombatHeal = ctx.player.hull === hullMidCombat;
  tickShipState(ctx.player, 1020, 2.0);
  const outCombatHeal = ctx.player.hull > hullMidCombat;

  setMountedFit({
    ...buildStockFit('heavy'),
    core_reactor: { mod: 'core_reactor_m4a' },
    int_m1: { mod: 'int_repair_m4' },
  });
  ctx.player.hull = ctx.player.hullMax - 30;
  ctx.player.lastCombatAt = 2000;
  ctx.player.lastHitAt = 2000;
  const hSym0 = ctx.player.hull;
  tickShipState(ctx.player, 2001, 2.0);
  const symbiontHealedUnderFire = ctx.player.hull > hSym0;

  pin('3.1 Budgets, Drive turnMult, Reactor regen, Heat Sink, Deep-Shell 30/70, Armor bleed resist & Field Repair Rig',
    agileTurn > stockTurn && heavyTurn < stockTurn && hoverAgile > hoverBase
      && Math.abs(screenFracActual - 0.30) < 0.04
      && powerGain > 10 && heatDrop > 15
      && bleedReduced && noCombatHeal && outCombatHeal && symbiontHealedUnderFire,
    { agileTurn, stockTurn, heavyTurn, screenFracActual, powerGain, heatDrop, bleedReduced, noCombatHeal, outCombatHeal, symbiontHealedUnderFire });
}

// 3.2 Chaff Auto-Countermeasures + Ammo Magazine + Restock All
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...buildStockFit('heavy'),
  core_reactor: { mod: 'core_reactor_m4a' },
  hp_fore_l: { mod: 'autocannon_m2', group: 1 },
  int_s1: { mod: 'int_chaff_s4' },
  int_s2: { mod: 'int_ammo_s2' },
});
{
  const row = mountedRow();
  const chaffMax = ctx.player.chaffMax;
  const attacker = makeTargetShip({ id: 'tgt-chaff-shooter', pos: [0, 400, 1240] });
  ctx.events.push({ type: 'npcFire', ship: attacker, weapon: 'missile', target: 'player' });
  tick(30, [['combat', combatSys]]);
  const chaffUsed = ctx.player.chaffCharges < chaffMax;

  row.fit.hp_fore_l.ammo = Math.max(0, row.fit.hp_fore_l.ammo - 20);
  ctx.flags.docked = true;
  ctx.flags.combat = false;
  const restockRes = drydockRestockAll(ctx, null, { hullId: row.id });
  const liveAfterRestock = mountedRow();
  const ammoCap = effectiveAmmoMax(getModule('autocannon_m2'), resolveMountedFit(ctx).ammoMult);
  const baseCap = getModule('autocannon_m2').ammoMax;
  pin('3.2 Chaff auto-deploys against incoming seeker, Ammo Magazine boosts cap, and Restock All refills ammo + chaff',
    chaffMax >= 12 && chaffUsed && ammoCap > baseCap && restockRes.ok
      && liveAfterRestock.fit.hp_fore_l.ammo === ammoCap && ctx.player.chaffCharges === chaffMax,
    { chaffMax, chaffUsed, ammoCap, baseCap, ammoNow: liveAfterRestock.fit.hp_fore_l.ammo, restockRes, chaffNow: ctx.player.chaffCharges });
}

// ============================================================================
// 4. THREE BLENDED BUILDS + CAREER EQUIPMENT HOOKS + FACTION STANDING GATES
// ============================================================================

// 4.1 Blended Build A: Armed Miner (`heavy`)
switchHull(heavyBuy.row.id);
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...buildStockFit('heavy'),
  core_reactor: { mod: 'core_reactor_m3a' },
  hp_fore_l: { mod: 'mining_laser_m3', group: 3 },
  hp_fore_r: { mod: 'pulse_cannon_m2', group: 1 },
  hp_belly: null,
  hp_dorsal: { mod: 'turret_pd_s2' },
  hp_ventral: { mod: 'turret_kinetic_s2' },
  int_m1: { mod: 'int_refinery_m3' },
  int_m2: { mod: 'int_armor_m2' },
  int_s1: { mod: 'int_heatsink_s2' },
  int_s2: { mod: 'int_cargo_s2' },
});
{
  const fit = resolveMountedFit(ctx);
  const rock = ctx.asteroids.list.find((r) => !r.depleted && r.ore >= 6);
  assert.ok(rock, 'live rock for refinery test');
  ctx.pods.length = 0;
  const rockOre0 = rock.ore;
  let totalPodsSpawned = 0;
  let totalOreUnits = 0;
  for (let i = 0; i < 90; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    ctx.lastEvents = [{
      type: 'mineHit',
      asteroidId: rock.id,
      actor: 'player',
      laserTier: 3,
      extractPerSec: getModule('mining_laser_m3').extractPerSec,
      point: rock.position,
    }];
    const beforeLen = ctx.pods.length;
    asteroidsSys.update(dt);
    for (let p = beforeLen; p < ctx.pods.length; p++) {
      totalPodsSpawned++;
      totalOreUnits += ctx.pods[p].contents.reduce((s, c) => s + c.units, 0);
    }
  }
  const rockOreSpent = rockOre0 - rock.ore;
  pin('4.1 Blended Build A (Armed Miner heavy): Refinery Hopper accelerates yield & rolls bonus ore cleanly',
    fit.powerOk && fit.refineryMult > 1.4 && fit.refineryRareBonus > 0 && totalPodsSpawned >= 3 && totalOreUnits >= rockOreSpent,
    { powerOk: fit.powerOk, refineryMult: fit.refineryMult, rareBonus: fit.refineryRareBonus, totalPodsSpawned, totalOreUnits, rockOreSpent });
}

// 4.2 Blended Build B: Q-Ship (`freighter`)
switchHull(freighterBuy.row.id);
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...buildStockFit('freighter'),
  core_reactor: { mod: 'core_reactor_m3a' },
  hp_fore_l: { mod: 'emp_arc_s2', group: 2 },
  hp_fore_r: { mod: 'pulse_cannon_s2', group: 1 },
  hp_aft: { mod: 'aft_mine_m3', group: 4 },
  hp_dorsal: { mod: 'turret_energy_m2' },
  hp_ventral: { mod: 'turret_pd_m2' },
  int_l1: { mod: 'int_smuggler_l4' },
  int_l2: { mod: 'int_cargo_l1' },
  int_l3: null,
  int_m1: { mod: 'int_chaff_m2' },
  int_m2: { mod: 'int_armor_m2' },
});
{
  const fit = resolveMountedFit(ctx);
  ctx.cargo = [
    { commodity: 'restrictedComponents', units: 6 },
    { commodity: 'provisions', units: 10 },
  ];
  const visibleVal = visiblePlayerCargoValue(ctx);
  const rec = { temper: 0.5 };
  const interestMasked = playerInterestChance(ctx, rec);

  const prevBay1 = mountedRow().fit.int_l1;
  mountedRow().fit.int_l1 = { mod: 'int_cargo_l2' };
  const visibleUnmasked = visiblePlayerCargoValue(ctx);
  const interestUnmasked = playerInterestChance(ctx, rec);
  mountedRow().fit.int_l1 = prevBay1;

  const prevRand = Math.random;
  ctx.world.fear = 0;
  const pirate = makeTargetShip({ id: 'tgt-qship-pirate', pos: [0, 400, 1200] });
  pirate.ai.demanding = true;
  ctx.events = [{
    type: 'hailOpened',
    ship: pirate,
    intents: ['payTribute', 'showTeeth', 'refuseFight'],
    line: 'Your cargo or your hull.',
    demand: 200,
    demandHail: true,
  }];
  hailSys.update(dt);
  Math.random = () => 0.50;
  ctx.hailApi.resolve('showTeeth');
  Math.random = prevRand;
  const bluffedWithSmuggler = pirate.ai.demandOutcome === 'bluffed';

  pin('4.2 Blended Build B (Q-Ship freighter): Smuggler Hold masks contraband, lowers pirate interest, and boosts showTeeth bluff odds',
    fit.powerOk && fit.concealed && fit.smugglerBluffBonus === 0.25
      && visibleVal === 0 && visibleUnmasked > 3000
      && interestMasked < interestUnmasked && bluffedWithSmuggler,
    { powerOk: fit.powerOk, visibleVal, visibleUnmasked, interestMasked, interestUnmasked, bluffedWithSmuggler });
}

// 4.3 Blended Build C: Stealth / Bounty (`cutter`)
// Cutter sockets: core(S), hp_fore_l(S), hp_fore_r(S), hp_nose(M ord/flex), hp_aft(S util), int_s1, int_s2, int_m1
switchHull(cutterBuy.row.id);
clearTestShips();
placePlayerOpenSpace();
setMountedFit({
  ...buildStockFit('cutter'),
  core_reactor: { mod: 'core_reactor_s4a' },
  core_sensors: { mod: 'core_sensors_s3' }, // Lamplighter Deep-Eye T3: 1.35x lock range, 0.68 susp
  hp_fore_l: { mod: 'railgun_s3', group: 1 },
  hp_fore_r: { mod: 'ion_disruptor_s2', group: 2 },
  hp_nose: { mod: 'dart_rack_m2', group: 4 },
  hp_aft: { mod: 'aft_mine_s2', group: 4 },
  int_m1: { mod: 'int_brig_m3' }, // Freehold Marshal Brig: 24 cells, +30% handover, +1 standing
  int_s1: { mod: 'int_stealth_s3' }, // Red Ledger Veil: enemyLockMult < 0.6, stealthSuspMult < 0.7, slowerAggro
  int_s2: { mod: 'int_cabin_s2' }, // Transit Cabin: 8 berths, +10% fare
});
{
  const fit = resolveMountedFit(ctx);
  const lockRange = effectiveTargetRange(ctx);
  const detectsAt750 = shadowDetectable(true, 750, lockRange) && !shadowDetectable(true, 750, U.TARGET_RANGE);

  const sh0 = { ...freshShadowState(), deep: { state: 'pursuing', observedSeconds: 0, payQuoted: 900 } };
  const baseStep = stepShadow(sh0, {
    accepted: true, sameSystem: true, courierAlive: true, courierPresent: true,
    certified: true, inCorridor: true, selected: true, distance: 120, sightClear: true,
    acquired: true, scannerTier: 2,
  }, 1.0);
  const stealthStep = stepShadow(sh0, {
    accepted: true, sameSystem: true, courierAlive: true, courierPresent: true,
    certified: true, inCorridor: true, selected: true, distance: 120, sightClear: true,
    acquired: true, scannerTier: 2,
    suspicionMult: (fit.sensorSuspMult / 0.75) * fit.stealthSuspMult,
    stealthCloseMult: fit.stealthSuspMult,
    lockRange,
  }, 1.0);
  const closeStock = stepShadow(freshShadowState(), {
    accepted: true, sameSystem: true, courierAlive: true, courierPresent: true,
    certified: true, inCorridor: true, selected: true, distance: 40, sightClear: true,
    acquired: false, scannerTier: 2,
  }, 1.0);
  const closeStealth = stepShadow(freshShadowState(), {
    accepted: true, sameSystem: true, courierAlive: true, courierPresent: true,
    certified: true, inCorridor: true, selected: true, distance: 40, sightClear: true,
    acquired: false, scannerTier: 2, stealthCloseMult: fit.stealthSuspMult,
  }, 1.0);
  const stealthInterest = playerInterestChance(ctx, { temper: 0.7 });

  ctx.pods.length = 0;
  ctx.cargo = [{ commodity: 'provisions', units: ctx.cargoCapacity }]; // general hold FULL!
  const prisPod = spawnSurvivorPod(ctx, ctx.ship.object.position.clone(), { faction: 'redledger', source: 'playerKill', name: 'Quarry Crew' });
  assert.ok(prisPod, 'prisoner pod spawned');
  tick(2, [['pods', podsSys]]);
  const scoopedIntoBrig = ctx.cargo.some((c) => c.commodity === 'survivor' && c.source === 'playerKill');
  ctx.world.records.push({ id: 'test-quarry-443', role: 'pirate', faction: 'redledger', system: 'freehold', state: 'dead', classKey: 'light' });
  const rates = prisonerHandoverRates(ctx);
  const cr0 = ctx.world.credits;
  const rep0 = ctx.world.reputation.freehold ?? 0;
  const handover = applyPrisonerHandover(ctx, 'freehold', 'freehold');
  const brigPaidOk = !!handover && handover.credits === rates.uuPerHead && rates.uuPerHead > 60
    && (ctx.world.reputation.freehold - rep0) === (1 + rates.standingBonus)
    && ctx.world.credits === cr0 + handover.credits;

  // Dock properly via station berth so Jobs board renders with cabin slots
  ctx.flags.docked = false;
  ctx.ship.object.position.copy(ctx.station.position);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  tick(2, [['station', stationSys]]);
  ctx.input.dockPressed = false;
  ctx.stationDesk.selectService('jobs');
  tick(2, [['station', stationSys]]);
  const cabinPassengerJobs = ctx.world.jobs.filter((j) => j.kind === 'passenger' && j.originSystem === 'freehold');
  const cabinJob = cabinPassengerJobs[0];
  assert.ok(cabinJob, 'passenger job posted');
  const cabinQuoteRes = ctx.stationDesk.acceptJob(cabinJob.id);
  const cabinPay = cabinJob.payQuoted;
  mountedRow().fit.int_s2 = null;
  const stockJob = cabinPassengerJobs[1];
  const stockPayRes = ctx.stationDesk.acceptJob(stockJob.id);
  const stockPay = stockJob.payQuoted;

  pin('4.3 Blended Build C (Stealth/Bounty cutter): Wolfeye T3 range, Stealth suspicion/aggro, Brig cells/payout & Cabin berths/fares',
    fit.powerOk && lockRange > U.TARGET_RANGE && detectsAt750
      && stealthStep.deepSuspicionGain < baseStep.deepSuspicionGain
      && closeStealth.suspicionGain < closeStock.suspicionGain
      && stealthInterest < 0.25
      && scoopedIntoBrig && brigPaidOk
      && cabinPassengerJobs.length >= 3 && cabinQuoteRes.ok && stockPayRes.ok && cabinPay > stockPay,
    {
      powerOk: fit.powerOk, lockRange, detectsAt750,
      deepBase: baseStep.deepSuspicionGain, deepStealth: stealthStep.deepSuspicionGain,
      closeBase: closeStock.suspicionGain, closeStealth: closeStealth.suspicionGain,
      stealthInterest, scoopedIntoBrig, brigPaidOk,
      paxSlots: cabinPassengerJobs.length, cabinPay, stockPay,
    });
}

// 4.4 Faction Yard Stock Standing Gates
{
  const fhZero = yardModulesFor('freehold', 0, { includeLocked: false });
  const fhKnown = yardModulesFor('freehold', 10, { includeLocked: false });
  const fhSworn = yardModulesFor('freehold', 50, { includeLocked: false });
  const ferSworn = yardModulesFor('ferrous', 50, { includeLocked: false });
  const rlSworn = yardModulesFor('redledger', 50, { includeLocked: false });
  const allT1T2UnlockedAt0 = fhZero.every((m) => m.tier <= 2) && fhZero.some((m) => m.tier === 2);
  const fhT3UnlockedAtKnown = fhKnown.some((m) => m.id === 'pulse_cannon_s3') && !fhZero.some((m) => m.id === 'pulse_cannon_s3');
  const fhHasNoFerrousT4 = !fhSworn.some((m) => m.id === 'autocannon_m4') && ferSworn.some((m) => m.id === 'autocannon_m4');
  const rlHasExclusive = rlSworn.some((m) => m.id === 'ion_disruptor_s4') && !ferSworn.some((m) => m.id === 'ion_disruptor_s4');
  let lowRepRes = null;
  const commitRejectsLowRep = (() => {
    ctx.flags.docked = true;
    ctx.flags.combat = false;
    ctx.cargo = [];
    ctx.world.reputation.freehold = 0;
    const row = mountedRow();
    const draft = { ...row.fit, hp_fore_l: { mod: 'pulse_cannon_s3', group: 1 } };
    for (const k of Object.keys(draft)) if (draft[k] == null) delete draft[k];
    lowRepRes = commitRefit(ctx, draft, { hullId: row.id });
    return lowRepRes.ok === false && lowRepRes.reason === 'reputation';
  })();
  pin('4.4 Faction yard stock enforces T1-T2 universal, T3 Known/Trusted, T4 Sworn & faction exclusivity',
    allT1T2UnlockedAt0 && fhT3UnlockedAtKnown && fhHasNoFerrousT4 && rlHasExclusive && commitRejectsLowRep,
    { allT1T2UnlockedAt0, fhT3UnlockedAtKnown, fhHasNoFerrousT4, rlHasExclusive, commitRejectsLowRep, lowRepRes });
}

// ============================================================================
// 5. DOCKING & FLIGHT SAFETY AT MASS EXTREMES (approachDock)
// ============================================================================

function runApproachDockCheck(label, hullId, setupFit, expectMassPredicate) {
  clearTestShips();
  switchHull(hullId);
  setupFit();
  const row = mountedRow();
  const resolved = resolveShipFit(row, { cargoUnits: ctx.cargo.reduce((n, c) => n + c.units, 0) });
  applyFlightEnvelope(ctx, row.classKey, resolved);
  const massOk = expectMassPredicate(resolved.massRatio);

  disengage(ctx, 'reset');
  ctx.flags.docked = false;
  ctx.station.inZone = false;
  const gate = binds.SYSTEMS.freehold.gates.find((g) => g.to === 'veridian');
  ctx.ship.object.position.fromArray(gate.position);
  ctx.ship.object.quaternion.identity();
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.events = [];
  ctx.lastEvents = [];
  // Exclude traffic spawner during synthetic gate-pose docking test so random
  // ambient traders do not spawn overlapping the teleported hull in the gate bore,
  // while keeping full real autopilot, ship physics, asteroids, gate, station & combat active.
  const dockOwners = systems.filter(([name]) => name !== 'traffic');
  assert.equal(tryApproachDock(ctx), '', `${label}: approachDock accepts`);
  tick(1, dockOwners);
  const start = ctx.world.time;
  const hits = [];
  for (let frame = 0; frame < 115 * 60 && !ctx.flags.docked && ctx.autopilot.engaged; frame++) {
    tick(1, dockOwners);
    hits.push(...ctx.lastEvents.filter((e) => ['bodyHit', 'playerDestroyed', 'sunHeat'].includes(e.type)));
  }
  const elapsed = Math.round((ctx.world.time - start) * 10) / 10;
  pin(label,
    massOk && ctx.flags.docked === true && hits.length === 0 && elapsed < 110,
    { massRatio: resolved.massRatio, docked: ctx.flags.docked, elapsed, hits, ap: ctx.autopilot });
}

// 5.1 Max-armored heavy freighter (massRatio > 1.3)
runApproachDockCheck(
  '5.1 Max-armored heavy freighter (massRatio > 1.3) completes approachDock cleanly',
  freighterBuy.row.id,
  () => {
    setMountedFit({
      ...buildStockFit('freighter'),
      core_reactor: { mod: 'core_reactor_m3a' },
      core_drives: { mod: 'core_drives_m1' },
      hp_fore_l: { mod: 'railgun_s2', group: 1 },
      hp_fore_r: { mod: 'railgun_s2', group: 1 },
      hp_dorsal: { mod: 'turret_kinetic_m4' },
      hp_ventral: { mod: 'turret_kinetic_m4' },
      int_l1: { mod: 'int_armor_l4' },
      int_l2: { mod: 'int_armor_l4' },
      int_l3: { mod: 'int_armor_l4' },
      int_m1: { mod: 'int_armor_m4' },
      int_m2: { mod: 'int_armor_m4' },
      int_s1: { mod: 'int_armor_s4' },
      int_s2: { mod: 'int_armor_s4' },
    });
    ctx.cargo = [{ commodity: 'rawOre', units: ctx.cargoCapacity }];
  },
  (ratio) => ratio > 1.3,
);

// 5.2 Stripped light (massRatio < 0.75)
runApproachDockCheck(
  '5.2 Stripped light hull (massRatio < 0.75) completes approachDock cleanly',
  starterLightId,
  () => {
    ctx.cargo = [];
    setMountedFit({
      core_reactor: { mod: 'core_reactor_s1' },
      core_drives: { mod: 'core_drives_s4a' },
      core_shields: { mod: 'core_shields_s1' },
      core_sensors: { mod: 'core_sensors_s1' },
      hp_fore_l: null,
      hp_fore_r: null,
      hp_chin: null,
      int_s1: null,
      int_s2: null,
    });
  },
  (ratio) => ratio < 0.75,
);

Math.random = origRandom;
console.log(`OUTFITTING PHASE 3: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
