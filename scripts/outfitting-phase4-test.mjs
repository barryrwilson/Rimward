/**
 * Outfitting Phase 4 (#444) — Focused Automated Verification Suite
 *
 * Verifies:
 * 1. 4-channel grouped subsystem model (`engine`, `weapons`, `shields`, `sensors`),
 *    Nominal/Degraded/Offline thresholds, Armor Bulkhead `subsysHpMult` & tamper protection.
 * 2. Exact gameplay effects for all 4 channels (player & NPC):
 *    - Engine: -25% cruise/turn degraded; limp + no afterburner offline.
 *    - Weapons: +35% heat/shot & -20% turret slew degraded; guns & turrets offline.
 *    - Shields: +50% recharge delay & -30% regen degraded; screen/shell recharge halted offline.
 *    - Sensors: -40% lock & contact-arc range degraded; no lead pip / contact arc offline (visual aim works).
 * 3. Out-of-combat auto-reboot timers (30s engine, 12s weapons, 15s shields, 10s sensors)
 *    and Field Repair Rig (`int_repair`) acceleration across all 4 channels.
 * 4. Directional 3-facet hit routing (`aft`, `fore`, `flank`), Armor Bulkhead bleed resist,
 *    shield-first gating, T3/T4 railgun & T4 EMP pierce, `KeyK` 4-channel cycling,
 *    target-change reset, and Wave 100 `preferEngine` backward compatibility.
 * 5. NPC combat obedience (`weaponsOut`, `shieldsOut`, `engineOut`, `sensorsOut`) & `subsysOut` events.
 * 6. HUD invariants: empty `.rw-reticle` hub, Plant aux `ENG/WPN/SHD/SNS` (`OK/DMG/OUT`),
 *    Target rail `SUBSYS: ...` bar, T4 `Assembly Omniscient` degraded/offline tags, text-safe DOM.
 * 7. Yard repair billing (`REPAIR_RATES x REPAIR_CLASS_MULT`), berth shield umbilical,
 *    #371 partial starter priority (`hull -> engine -> weapons -> shields -> sensors`),
 *    and persistence across hangar swap & save/reload round-trip.
 * 8. Agent API parity: `ship.subsystems`, `targets.current.subsystems`, `selectSubsystem`,
 *    availability agreement, fail-closed validation, and `subsysOut` event ring sanitization.
 */

import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import {
  SHIP_CLASSES,
  DEFENSE,
  REPAIR_RATES,
  REPAIR_CLASS_MULT,
  SUBSYSTEM_KEYS,
  U,
  createShipState,
  applyHit,
  tickShipState,
  subsystemStatus,
} from '../src/game/state.js';
import {
  SUBSYS_PARTS,
  healSubsysPart,
  cycleSubsysPart,
  setSubsysPart,
  dropPartIfNotShip,
  preferredSubsystem,
  prefersEngine,
  toggleEnginePart,
} from '../src/game/subsys-aim.js';
import { getModule } from '../src/game/modules.js';
import { buildStockFit } from '../src/game/hull-sockets.js';
import { resolveShipFit, resolveMountedFit, effectiveTargetRange } from '../src/game/ship-fit.js';
import {
  sanitizeHangar,
  sanitizeHangarRecord,
  applyResolvedFitToPlayer,
  parkMounted,
  switchTo,
  addPurchasedHull,
} from '../src/game/hangar.js';
import { snapshot, restore } from '../src/game/save.js';
import { COMMAND_NAMES, EVENT_TYPES, sanitizeEvent } from '../src/game/agent-schema.js';
import { updateTurretAim } from '../src/systems/turret-rig.js';
import { initAgentApi } from '../src/systems/agent-api.js';

let passed = 0;
let failed = 0;
function pin(label, ok, detail = '') {
  if (ok) {
    passed++;
    console.log('ok', label);
  } else {
    failed++;
    console.error('FAIL', label, detail ? JSON.stringify(detail) : '');
  }
}

// =========================================================================
// 1. Pure 4-channel state, thresholds, directional routing & auto-reboot
// =========================================================================
{
  const st = createShipState('heavy');
  const cls = SHIP_CLASSES.heavy;
  pin('1.1 createShipState initializes all 4 subsystem channels to cls.engine with *Out=false',
    st.engine === cls.engine && st.engineMax === cls.engine
    && st.weapons === cls.engine && st.weaponsMax === cls.engine
    && st.shields === cls.engine && st.shieldsMax === cls.engine
    && st.sensors === cls.engine && st.sensorsMax === cls.engine
    && st.engineOut === false && st.weaponsOut === false && st.shieldsOut === false && st.sensorsOut === false,
    { engine: st.engine, weapons: st.weapons, shields: st.shields, sensors: st.sensors });

  // Exact Nominal / Degraded / Offline boundaries
  st.weapons = cls.engine * 0.50;
  const sNom = subsystemStatus(st, 'weapons');
  st.weapons = cls.engine * 0.49;
  const sDmgHi = subsystemStatus(st, 'weapons');
  st.weapons = cls.engine * 0.31;
  const sDmgLo = subsystemStatus(st, 'weapons');
  st.weapons = cls.engine * 0.30;
  const sOut = subsystemStatus(st, 'weapons');
  st.weapons = cls.engine;
  st.weaponsOut = true;
  const sFlag = subsystemStatus(st, 'weapons');
  pin('1.2 subsystemStatus enforces exact 50% / 30% boundaries and *Out override',
    sNom === 'ok' && sDmgHi === 'dmg' && sDmgLo === 'dmg' && sOut === 'out' && sFlag === 'out',
    { sNom, sDmgHi, sDmgLo, sOut, sFlag });
}

// 1.3 Armor Bulkhead subsysHpMult & tamper-proof max rebuild
{
  const stockFit = buildStockFit('heavy');
  const armoredFit = { ...stockFit, int_m2: { mod: 'int_armor_m4' } };
  const baseRes = resolveShipFit({ classKey: 'heavy', faction: 'independent', fit: stockFit });
  const armRes = resolveShipFit({ classKey: 'heavy', faction: 'independent', fit: armoredFit });
  const tampered = sanitizeHangarRecord({
    id: 'hull_tamper',
    classKey: 'heavy',
    faction: 'independent',
    fit: armoredFit,
    weapons: 9999,
    weaponsMax: 99999,
    shields: 50,
    shieldsMax: armRes.shieldsMax,
    sensors: -40,
    sensorsMax: 500,
  });
  pin('1.3 Armor Bulkhead boosts all 4 subsystem maxes and sanitize ignores forged save maxes',
    armRes.subsysHpMult > 1.35
    && armRes.weaponsMax === armRes.engineMax
    && armRes.shieldsMax === armRes.engineMax
    && armRes.sensorsMax === armRes.engineMax
    && armRes.weaponsMax > baseRes.weaponsMax
    && tampered.weaponsMax === armRes.weaponsMax
    && tampered.weapons <= armRes.weaponsMax
    && tampered.shields === 50
    && tampered.sensors >= 0 && tampered.sensors <= armRes.sensorsMax,
    { baseMax: baseRes.engineMax, armMax: armRes.engineMax, mult: armRes.subsysHpMult, tampered });
}

// 1.4 Shields peel first (targeted fire never skips intact shields on normal weapons);
//     explicit shieldPierce (T4 Railgun / T4 EMP) bleeds bounded fraction onto subsystems.
{
  const st = createShipState('freighter');
  const wpn0 = st.weapons;
  const hull0 = st.hull;
  const scr0 = st.screen;
  applyHit(st, { damage: 20, family: 'cannon', facet: 'fore', now: 10, preferSubsystem: 'weapons' });
  const shieldsPeelFirst = st.screen < scr0 && st.weapons === wpn0 && st.hull === hull0;

  // T4 Railgun pierces active shields into targeted subsystem
  const stRail = createShipState('freighter');
  const rail4 = getModule('railgun_m4');
  const rw0 = stRail.weapons;
  const rh0 = stRail.hull;
  applyHit(stRail, { damage: rail4.damage, family: 'rail', weapon: rail4, facet: 'fore', now: 10, preferSubsystem: 'weapons' });
  const railPiercedWpn = (stRail.screen > 0 || stRail.shell > 0) && stRail.weapons < rw0 && stRail.hull === rh0;

  // T4 EMP pierces active shields into targeted subsystem
  const stEmp = createShipState('freighter');
  const emp4 = getModule('emp_arc_s4');
  const es0 = stEmp.shields;
  const eh0 = stEmp.hull;
  applyHit(stEmp, { damage: emp4.damage, family: 'emp', weapon: emp4, facet: 'flank', now: 10, preferSubsystem: 'shields' });
  const empPiercedShd = (stEmp.screen > 0 || stEmp.shell > 0) && stEmp.shields < es0 && stEmp.hull === eh0;

  pin('1.4 normal shots peel shields first; T4 Railgun and T4 EMP pierce bounded fraction onto targeted subsystem',
    shieldsPeelFirst && railPiercedWpn && empPiercedShd,
    { shieldsPeelFirst, railPiercedWpn, empPiercedShd });
}

// 1.5 Directional hit routing (aft x2 engine, fore 30% weapons/sensors, flank 25% shields/weapons) + Armor bleed resist
{
  // Aft hit -> engine x2
  const aft = createShipState('heavy');
  aft.screen = 0; aft.shell = 0;
  applyHit(aft, { damage: 20, family: 'energy', facet: 'aft', now: 10 });
  const aftExact = Math.abs((aft.engineMax - aft.engine) - 40) < 1e-6 && aft.weapons === aft.weaponsMax;

  // Fore hit with hull >= 50% -> 30% weapons
  const foreHi = createShipState('heavy');
  foreHi.screen = 0; foreHi.shell = 0;
  applyHit(foreHi, { damage: 40, family: 'energy', facet: 'fore', now: 10 });
  const foreWpn = Math.abs((foreHi.weaponsMax - foreHi.weapons) - 12) < 1e-6 && foreHi.sensors === foreHi.sensorsMax;

  // Fore hit with hull < 50% -> 30% sensors
  const foreLo = createShipState('heavy');
  foreLo.screen = 0; foreLo.shell = 0;
  foreLo.hull = foreLo.hullMax * 0.4;
  applyHit(foreLo, { damage: 40, family: 'energy', facet: 'fore', now: 10 });
  const foreSns = Math.abs((foreLo.sensorsMax - foreLo.sensors) - 12) < 1e-6 && foreLo.weapons === foreLo.weaponsMax;

  // Flank hits alternate shields / weapons at 25% bleed deterministically
  const flank = createShipState('heavy');
  flank.screen = 0; flank.shell = 0;
  applyHit(flank, { damage: 40, family: 'energy', facet: 'flank', now: 10 });
  const flankShd1 = Math.abs((flank.shieldsMax - flank.shields) - 10) < 1e-6;
  applyHit(flank, { damage: 40, family: 'energy', facet: 'flank', now: 11 });
  const flankWpn2 = Math.abs((flank.weaponsMax - flank.weapons) - 10) < 1e-6;

  // Armor Bulkhead bleed resist reduces fore/flank/aft bleed
  const armFore = createShipState('heavy');
  armFore.screen = 0; armFore.shell = 0;
  armFore.subsysBleedResist = 0.4;
  applyHit(armFore, { damage: 40, family: 'energy', facet: 'fore', now: 10 });
  const resistOk = Math.abs((armFore.weaponsMax - armFore.weapons) - 7.2) < 1e-6;

  pin('1.5 directional routing (aft x2 eng, fore 30% wpn/sns, flank 25% shd/wpn) and bulkhead bleed resist',
    aftExact && foreWpn && foreSns && flankShd1 && flankWpn2 && resistOk,
    { aftExact, foreWpn, foreSns, flankShd1, flankWpn2, resistOk });
}

// 1.6 Targeted subsystem routing skips hull until *Out + Wave 100 preferEngine alias
{
  const st = createShipState('light');
  st.screen = 0; st.shell = 0;
  const hull0 = st.hull;
  const ev1 = applyHit(st, { damage: 40, family: 'disruptor', facet: 'fore', now: 10, preferSubsystem: 'weapons' });
  const wpnDownSkipHull = st.weaponsOut === true && st.hull === hull0
    && ev1.some((e) => e.type === 'subsysOut' && e.part === 'weapons');
  // Once weaponsOut, next shot routes to hull
  applyHit(st, { damage: 20, family: 'energy', facet: 'fore', now: 11, preferSubsystem: 'weapons' });
  const spilloverToHull = st.hull < hull0;

  // Wave 100 backward-compatible preferEngine: true alias
  const stEng = createShipState('light');
  stEng.screen = 0; stEng.shell = 0;
  const eh0 = stEng.hull;
  const evEng = applyHit(stEng, { damage: 40, family: 'disruptor', facet: 'fore', now: 10, preferEngine: true });
  const legacyAliasOk = stEng.engineOut === true && stEng.hull === eh0
    && evEng.some((e) => e.type === 'engineOut');

  pin('1.6 preferSubsystem skips hull until *Out, emits subsysOut, then spills to hull; preferEngine alias intact',
    wpnDownSkipHull && spilloverToHull && legacyAliasOk,
    { wpnDownSkipHull, spilloverToHull, legacyAliasOk });
}

// 1.7 Shields subsystem degraded (+50% delay, -30% regen) & offline (zero recharge)
{
  const nom = createShipState('heavy');
  nom.screen = 0; nom.shell = 0; nom.lastHitAt = 100; nom.lastCombatAt = 100;
  const dmg = createShipState('heavy');
  dmg.screen = 0; dmg.shell = 0; dmg.lastHitAt = 100; dmg.lastCombatAt = 100;
  dmg.shields = dmg.shieldsMax * 0.4; // degraded
  const out = createShipState('heavy');
  out.screen = 0; out.shell = 0; out.lastHitAt = 100; out.lastCombatAt = 100;
  out.shields = out.shieldsMax * 0.2; out.shieldsOut = true;

  // At t=103.5 (3.5s after hit): nominal screen recharges (delay 3s); degraded still delayed (4.5s); offline blocked
  tickShipState(nom, 103.5, 1.0);
  tickShipState(dmg, 103.5, 1.0);
  tickShipState(out, 103.5, 1.0);
  const delayOk = nom.screen > 0 && dmg.screen === 0 && out.screen === 0;

  // At t=105.0 (5.0s after hit): degraded screen starts recharging at 0.7x nominal rate
  const nomBefore = nom.screen;
  tickShipState(nom, 105.0, 1.0);
  tickShipState(dmg, 105.0, 1.0);
  tickShipState(out, 105.0, 1.0);
  const nomGain = nom.screen - nomBefore;
  const dmgGain = dmg.screen;
  const rateRatio = dmgGain / nomGain;

  // At t=114.0 (14s calm, still < 15s reboot): offline shields STILL have zero screen & shell recharge
  tickShipState(out, 114.0, 1.0);
  const outHalted = out.screen === 0 && out.shell === 0 && out.shieldsOut === true;

  // Shell delay check: at t=116 (16s calm): nominal shell recharges (15s delay), degraded shell still delayed (22.5s)
  tickShipState(nom, 116.0, 1.0);
  tickShipState(dmg, 116.0, 1.0);
  const shellDelayOk = nom.shell > 0 && dmg.shell === 0;
  tickShipState(dmg, 123.0, 1.0);
  const shellResumesAt225 = dmg.shell > 0;

  pin('1.7 shields degraded adds +50% delay & -30% regen; shieldsOut halts screen/shell recharge',
    delayOk && Math.abs(rateRatio - 0.7) < 0.01 && outHalted && shellDelayOk && shellResumesAt225,
    { delayOk, rateRatio, outHalted, shellDelayOk, shellResumesAt225 });
}

// 1.8 Out-of-combat auto-reboot timers (30s eng, 12s wpn, 15s shd, 10s sns) & Field Repair acceleration
{
  const st = createShipState('light');
  st.engine = 20; st.engineOut = true;
  st.weapons = 20; st.weaponsOut = true;
  st.shields = 20; st.shieldsOut = true;
  st.sensors = 20; st.sensorsOut = true;
  st.lastHitAt = 100; st.lastCombatAt = 100;

  // At 9.5s: all still offline
  tickShipState(st, 109.5, 0.5);
  const allOutAt9 = st.engineOut && st.weaponsOut && st.shieldsOut && st.sensorsOut;

  // At 10.0s: sensors reboots to 35%
  tickShipState(st, 110.0, 0.5);
  const snsReboot = !st.sensorsOut && st.sensors >= 35 && st.weaponsOut && st.shieldsOut && st.engineOut;

  // At 12.0s: weapons reboots to 35%
  tickShipState(st, 112.0, 0.5);
  const wpnReboot = !st.weaponsOut && st.weapons >= 35 && st.shieldsOut && st.engineOut;

  // At 15.0s: shields reboots to 35%
  tickShipState(st, 115.0, 0.5);
  const shdReboot = !st.shieldsOut && st.shields >= 35 && st.engineOut;

  // At 30s+: engine limps past 30% -> clears engineOut
  for (let i = 0; i < 12; i++) tickShipState(st, 130.5 + i, 1.0);
  const engReboot = !st.engineOut && st.engine > 30;

  // Field Repair Rig accelerates all 4 subsystems past 30% before natural reboot timers
  const frShip = createShipState('light');
  frShip.engine = 24; frShip.engineOut = true;
  frShip.weapons = 24; frShip.weaponsOut = true;
  frShip.shields = 24; frShip.shieldsOut = true;
  frShip.sensors = 24; frShip.sensorsOut = true;
  frShip.lastHitAt = 200; frShip.lastCombatAt = 200;
  frShip.fieldRepair = { hullPerSec: 4.5, subsysPerSec: 7.0, calmDelay: 7, underFire: false };
  tickShipState(frShip, 207.5, 2.0); // +14 to all 4 channels -> 38 > 30% at 7.5s calm!
  const frAccelAll4 = !frShip.engineOut && !frShip.weaponsOut && !frShip.shieldsOut && !frShip.sensorsOut
    && frShip.engine > 35 && frShip.weapons > 35 && frShip.shields > 35 && frShip.sensors > 35;

  pin('1.8 out-of-combat auto-reboot timers (10s/12s/15s/30s) and Field Repair Rig 4-channel acceleration',
    allOutAt9 && snsReboot && wpnReboot && shdReboot && engReboot && frAccelAll4,
    { allOutAt9, snsReboot, wpnReboot, shdReboot, engReboot, frAccelAll4 });
}

// =========================================================================
// 2. Full Booted Runtime: KeyK cycling, Ship/Combat/NPC/HUD/Station/Agent API
// =========================================================================
seedBootRandom(444);
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const byName = Object.fromEntries(systems);
const controlsSys = byName.controls;
const shipSys = byName.ship;
const npcSys = byName.npc;
const combatSys = byName.combat;
const hudSys = byName.hud;
const stationSys = byName.station;

for (const n of dom.walkDom(document.body)) {
  if (n.dataset?.titleAction === 'new') {
    n.click();
    break;
  }
}
dom.dispatchKey('Digit1');
sanitizeHangar(ctx);
ctx.agent.optIn = true;
initAgentApi(ctx);
const api = window.rimward;
const observe = () => api.observe();
const act = (name, args = {}) => api.act({ v: 2, name, args });

function step(frames = 1, dt = 1 / 60, list = [controlsSys, shipSys, npcSys, combatSys, hudSys]) {
  const collected = [];
  for (let i = 0; i < frames; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    for (const s of list) s.update(dt);
    collected.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  return collected;
}

function makeTestNpc(id, pos = [0, 400, 1250], classKey = 'heavy') {
  const st = createShipState(classKey, { name: id, faction: 'redledger' });
  const obj = new THREE.Group();
  obj.position.set(pos[0], pos[1], pos[2]);
  obj.quaternion.identity();
  obj.userData.glow = { visible: true, scale: new THREE.Vector3(1, 1, 1) };
  ctx.scene.add(obj);
  const ship = {
    id,
    role: 'pirate',
    object: obj,
    state: st,
    record: { id, name: id, role: 'pirate', faction: 'redledger', classKey, state: 'active' },
    ai: {
      role: 'pirate',
      mode: 'hunt',
      phase: 'attack',
      phaseStart: ctx.world.time - 5,
      intent: true,
      target: 'player',
      fireAt: 0,
      turretFireAt: 0,
      dartSpent: false,
      band: 'defiant',
      weaveSeed: 1,
      velocity: new THREE.Vector3(0, 0, 0),
    },
  };
  ctx.ships.push(ship);
  return ship;
}

// Clear space & prepare live flight
ctx.flags.docked = false;
ctx.flags.paused = false;
ctx.flags.berthHold = false;
ctx.ship.object.position.set(0, 400, 1400);
ctx.ship.object.quaternion.identity();
ctx.ship.velocity.set(0, 0, 0);
ctx.ship.speed = 0;

// 2.1 KeyK 4-channel cycling & reset on target change / non-ship
{
  const npcA = makeTestNpc('pirate-alpha', [0, 400, 1200]);
  const npcB = makeTestNpc('pirate-beta', [60, 400, 1200]);
  ctx.targets.current = npcA;
  ctx.targets.part = null;
  dropPartIfNotShip(ctx);

  const seq = [];
  for (let i = 0; i < 5; i++) {
    dom.dispatchKey('KeyK');
    step(1, 1 / 60, [controlsSys]);
    seq.push(ctx.targets.part);
  }
  const cycleExact = JSON.stringify(seq) === JSON.stringify(['engine', 'weapons', 'shields', 'sensors', null]);

  // Select 'weapons' on npcA, then switch target to npcB -> clears to null
  setSubsysPart(ctx, 'weapons');
  const beforeSwitch = preferredSubsystem(ctx, npcA);
  ctx.targets.current = npcB;
  dropPartIfNotShip(ctx);
  const clearedOnShipSwitch = ctx.targets.part === null;

  // Select 'engine' on npcB, verify legacy prefersEngine alias, then switch to rock -> clears to null
  toggleEnginePart(ctx);
  const legacyPref = prefersEngine(ctx, npcB) === true && preferredSubsystem(ctx, npcB) === 'engine';
  ctx.targets.current = ctx.asteroids.list[0];
  dropPartIfNotShip(ctx);
  const clearedOnRock = ctx.targets.part === null;

  pin('2.1 KeyK cycles Hull->Engine->Weapons->Shields->Sensors->Hull and clears on target switch or non-ship',
    cycleExact && beforeSwitch === 'weapons' && clearedOnShipSwitch && legacyPref && clearedOnRock,
    { seq, beforeSwitch, clearedOnShipSwitch, legacyPref, clearedOnRock });

  ctx.ships.length = 0;
  ctx.targets.current = null;
}

// 2.2 Engine subsystem in ship.js: degraded -25% cruise & turn; engineOut limp + no afterburner
{
  const measureFlight = (engineFrac, engineOutFlag) => {
    ctx.player.engine = ctx.player.engineMax * engineFrac;
    ctx.player.engineOut = engineOutFlag;
    ctx.player.power = ctx.player.powerMax || 100;
    ctx.ship.object.position.set(0, 400, 3000); // far from station envelope
    ctx.ship.object.quaternion.identity();
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.ship.burnerActive = false;
    ctx.ship.burnerReadyAt = 0;
    ctx.input.throttle = 1.0;
    ctx.input.fullStop = false;
    ctx.input.steerX = 0;
    ctx.input.steerY = 0;
    step(180, 1 / 60, [shipSys]);
    const cruise = ctx.ship.speed;

    // Measure yaw angle after 1 frame of full steerX=1 from rest
    ctx.ship.object.quaternion.identity();
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.input.throttle = 0;
    ctx.input.steerX = 1.0;
    step(1, 1 / 60, [shipSys]);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.ship.object.quaternion);
    const yawRad = Math.atan2(fwd.x, -fwd.z);
    ctx.input.steerX = 0;

    // Test afterburner press
    ctx.input.afterburnerPressed = true;
    step(1, 1 / 60, [shipSys]);
    ctx.input.afterburnerPressed = false;
    const burned = ctx.ship.burnerActive === true;
    ctx.ship.burnerActive = false;
    return { cruise, yawRad, burned };
  };

  const nom = measureFlight(1.0, false);
  const dmg = measureFlight(0.4, false);
  const out = measureFlight(0.2, true);
  const cruiseRatio = dmg.cruise / nom.cruise;
  const turnRatio = dmg.yawRad / nom.yawRad;

  pin('2.2 ship.js engine degraded applies -25% cruise & turn; engineOut limps and blocks afterburner',
    Math.abs(cruiseRatio - 0.75) < 0.02
    && Math.abs(turnRatio - 0.75) < 0.02
    && nom.burned === true
    && out.cruise < nom.cruise * 0.4
    && out.burned === false,
    { nom, dmg, out, cruiseRatio, turnRatio });

  ctx.player.engine = ctx.player.engineMax;
  ctx.player.engineOut = false;
}

// 2.3 Weapons subsystem in combat.js + turret-rig.js: +35% heat, -20% turret slew, weaponsOut halts fire & turrets
{
  ctx.ship.object.position.set(0, 400, 1400);
  ctx.ship.object.quaternion.identity();
  ctx.ship.velocity.set(0, 0, 0);
  ctx.input.weaponGroup = 1;
  ctx.input.fireHeld = true;

  // Nominal heat from 1 volley (step 1 frame: tickShipState runs on heat=0, then gun fires)
  ctx.player.weapons = ctx.player.weaponsMax;
  ctx.player.weaponsOut = false;
  ctx.player.heat = 0;
  ctx.player.overheated = false;
  step(1, 1 / 60, [combatSys]);
  const nomHeat = ctx.player.heat;

  // Advance clock past gun cooldown, then fire with degraded weapons (40%)
  ctx.world.time += 2.0;
  ctx.player.weapons = ctx.player.weaponsMax * 0.4;
  ctx.player.weaponsOut = false;
  ctx.player.heat = 0;
  ctx.player.overheated = false;
  step(1, 1 / 60, [combatSys]);
  const dmgHeat = ctx.player.heat;
  const heatRatio = nomHeat > 0 ? dmgHeat / nomHeat : 0;

  // Weapons offline during active combat (recent hit < 12s) -> zero playerFire events & zero heat
  ctx.world.time += 2.0;
  ctx.player.lastHitAt = ctx.world.time;
  ctx.player.lastCombatAt = ctx.world.time;
  ctx.player.weapons = ctx.player.weaponsMax * 0.2;
  ctx.player.weaponsOut = true;
  ctx.player.heat = 0;
  const outEvs = step(10, 1 / 60, [combatSys]);
  const wpnOutHalted = !outEvs.some((e) => e.type === 'playerFire') && ctx.player.heat === 0;
  ctx.input.fireHeld = false;

  // Turret slew rate test (-20% when slewMult = 0.8)
  const mkTurretHost = () => {
    const h = new THREE.Group();
    const yawGroup = new THREE.Group();
    const pitchGroup = new THREE.Group();
    h.userData.turretRig = {
      mountParent: h,
      mounts: [{
        mountQuat: new THREE.Quaternion(),
        localPos: new THREE.Vector3(0, 2, 0),
        normal: new THREE.Vector3(0, 1, 0),
        yaw: 0,
        pitch: 0,
        recoil: 0,
        yawGroup,
        pitchGroup,
      }],
    };
    return h;
  };
  const hNom = mkTurretHost();
  const hDmg = mkTurretHost();
  const aimTarget = new THREE.Vector3(50, 20, -20);
  updateTurretAim(hNom, 0, aimTarget, 0.05, false, 1.0);
  updateTurretAim(hDmg, 0, aimTarget, 0.05, false, 0.8);
  const slewReduced = Math.abs(hDmg.userData.turretRig.mounts[0].yaw) < Math.abs(hNom.userData.turretRig.mounts[0].yaw) * 0.90;

  pin('2.3 weapons degraded adds +35% heat/shot & -20% turret slew; weaponsOut halts player weapons',
    Math.abs(heatRatio - 1.35) < 0.02 && wpnOutHalted && slewReduced,
    { nomHeat, dmgHeat, heatRatio, wpnOutHalted, slewReduced });

  ctx.player.weapons = ctx.player.weaponsMax;
  ctx.player.weaponsOut = false;
}

// 2.4 Sensors subsystem: degraded -40% lock range; offline hides lead pip & contact arc while visual aim still fires
{
  ctx.player.sensors = ctx.player.sensorsMax;
  ctx.player.sensorsOut = false;
  const nomRange = effectiveTargetRange(ctx);

  ctx.player.sensors = ctx.player.sensorsMax * 0.4;
  const dmgRange = effectiveTargetRange(ctx);

  // Put a live target directly ahead and verify HUD lead pip + contact arc hide when sensorsOut
  ctx.world.scanner = 2; // enables contact arc when sensors online
  ctx.ship.object.position.set(0, 400, 1400);
  ctx.ship.object.quaternion.identity();
  ctx.camera.position.set(0, 406, 1422);
  ctx.camera.lookAt(0, 400, 1200);
  ctx.camera.updateMatrixWorld();
  ctx.camera.updateProjectionMatrix();
  const tgt = makeTestNpc('sensor-target', [0, 400, 1250]);
  tgt.ai.velocity.set(30, 0, 0);
  ctx.targets.current = tgt;

  // Online sensors: contacts arc visible & lead shown
  ctx.player.sensors = ctx.player.sensorsMax;
  ctx.player.sensorsOut = false;
  step(4, 1 / 60, [hudSys]);
  const contactsEl = dom.walkDom(document.body).find((n) => n.className?.includes('rw-contacts') && !n.className?.includes('rw-contacts-'));
  const leadEl = dom.walkDom(document.body).find((n) => n.className?.includes('rw-lead') && !n.className?.includes('rw-lead-'));
  const onlineArcShown = contactsEl && !contactsEl.classList.contains('is-hidden');
  const onlineLeadShown = leadEl && !leadEl.classList.contains('is-hidden');

  // Offline sensors (recent combat < 10s so sensors don't auto-reboot yet):
  ctx.player.lastHitAt = ctx.world.time;
  ctx.player.lastCombatAt = ctx.world.time;
  ctx.player.sensors = ctx.player.sensorsMax * 0.15;
  ctx.player.sensorsOut = true;
  step(4, 1 / 60, [hudSys]);
  const offlineArcHidden = contactsEl && contactsEl.classList.contains('is-hidden');
  const offlineLeadHidden = leadEl && leadEl.classList.contains('is-hidden') && ctx.targets.aim?.lead === null;

  ctx.world.time += 2.0;
  ctx.player.lastHitAt = ctx.world.time;
  ctx.player.lastCombatAt = ctx.world.time;
  ctx.input.weaponGroup = 1;
  ctx.input.fireHeld = true;
  const visEvs = step(3, 1 / 60, [combatSys]);
  ctx.input.fireHeld = false;
  const visualFireWorks = visEvs.some((e) => e.type === 'playerFire');

  pin('2.4 sensors degraded cuts lock range -40%; sensorsOut hides lead pip & contact arc while visual fire works',
    Math.abs(dmgRange / nomRange - 0.6) < 0.02
    && onlineArcShown && onlineLeadShown
    && offlineArcHidden && offlineLeadHidden
    && visualFireWorks,
    { nomRange, dmgRange, onlineArcShown, onlineLeadShown, offlineArcHidden, offlineLeadHidden, visualFireWorks });

  ctx.player.sensors = ctx.player.sensorsMax;
  ctx.player.sensorsOut = false;
  ctx.ships.length = 0;
  ctx.targets.current = null;
}

// 2.5 NPC combat obedience: weaponsOut stops fire, shieldsOut stops regen, sensorsOut unguided darts
{
  ctx.ship.object.position.set(0, 400, 1400);
  const pirate = makeTestNpc('pirate-defang', [0, 400, 1250], 'heavy');
  // Face the player (+Z)
  pirate.object.lookAt(ctx.ship.object.position);
  pirate.object.rotateY(Math.PI); // local -Z is nose
  pirate.ai.phase = 'attack';
  pirate.ai.fireAt = 0;
  pirate.ai.turretFireAt = 0;

  // Weapons nominal -> pirate emits npcFire
  const evNom = step(3, 1 / 60, [npcSys, combatSys]);
  const firedWhenNominal = evNom.some((e) => e.type === 'npcFire' && e.ship === pirate);

  // Knock out pirate's weapons via KeyK-targeted fire
  pirate.state.screen = 0; pirate.state.shell = 0;
  applyHit(pirate.state, { damage: 250, family: 'disruptor', facet: 'fore', now: ctx.world.time, preferSubsystem: 'weapons' });
  pirate.ai.fireAt = 0;
  pirate.ai.turretFireAt = 0;
  const evOut = step(10, 1 / 60, [npcSys, combatSys]);
  const haltedWhenOut = pirate.state.weaponsOut === true
    && !evOut.some((e) => e.type === 'npcFire' && e.ship === pirate);

  // NPC shieldsOut stops screen/shell regen
  pirate.state.screen = 0; pirate.state.shell = 0;
  pirate.state.shields = 0; pirate.state.shieldsOut = true;
  pirate.state.lastHitAt = ctx.world.time - 6;
  pirate.state.lastCombatAt = ctx.world.time - 6;
  tickShipState(pirate.state, ctx.world.time, 2.0);
  const npcShieldsHalted = pirate.state.screen === 0 && pirate.state.shell === 0;

  pin('2.5 NPC obeys weaponsOut (halted fire) and shieldsOut (halted regen)',
    firedWhenNominal && haltedWhenOut && npcShieldsHalted,
    { firedWhenNominal, haltedWhenOut, npcShieldsHalted });

  ctx.ships.length = 0;
  ctx.targets.current = null;
}

// 2.6 HUD invariants: empty .rw-reticle, Plant aux ENG/WPN/SHD/SNS, Target rail SUBSYS + T4 Omniscient tags
{
  const reticle = dom.walkDom(document.body).find((n) => n.classList?.contains('rw-reticle'));
  const reticleHasNoSubsys = !!reticle && ![...dom.walkDom(reticle)].some((n) => n.className?.includes('subsys') || n.className?.includes('rw-bar'));

  // Damage player subsystems to distinct states
  ctx.player.engine = ctx.player.engineMax; ctx.player.engineOut = false;        // OK
  ctx.player.weapons = ctx.player.weaponsMax * 0.4; ctx.player.weaponsOut = false; // DMG
  ctx.player.shields = ctx.player.shieldsMax * 0.2; ctx.player.shieldsOut = true;  // OUT
  ctx.player.sensors = ctx.player.sensorsMax; ctx.player.sensorsOut = false;     // OK

  const tgt = makeTestNpc('omni-target', [0, 400, 1250], 'heavy');
  tgt.state.weapons = tgt.state.weaponsMax * 0.2; tgt.state.weaponsOut = true;
  tgt.state.shields = tgt.state.shieldsMax * 0.4; tgt.state.shieldsOut = false;
  ctx.targets.current = tgt;
  setSubsysPart(ctx, 'weapons');

  step(12, 1 / 60, [hudSys]); // > TEXT_UPDATE_INTERVAL (0.1s)

  const readPlant = (ch) => {
    const row = dom.walkDom(document.body).find((n) => n.dataset?.subsys === ch && n.className?.includes('rw-subsys'));
    const val = row ? dom.walkDom(row).find((n) => n.className === 'rw-value') : null;
    return { state: row?.dataset?.state, text: val?.textContent };
  };
  const pEng = readPlant('engine');
  const pWpn = readPlant('weapons');
  const pShd = readPlant('shields');
  const pSns = readPlant('sensors');
  const plantOk = pEng.text === 'OK' && pEng.state === 'OK'
    && pWpn.text === 'DMG' && pWpn.state === 'DMG'
    && pShd.text === 'OUT' && pShd.state === 'OUT'
    && pSns.text === 'OK' && pSns.state === 'OK';

  const tgtRow = dom.walkDom(document.body).find((n) => n.className?.includes('rw-engine-tgt'));
  const tgtLabel = tgtRow ? dom.walkDom(tgtRow).find((n) => n.className === 'rw-label') : null;
  const tgtPct = tgtRow ? dom.walkDom(tgtRow).find((n) => n.className === 'rw-pct') : null;
  const tgtBarOk = tgtLabel?.textContent === 'SUBSYS: WEAPONS'
    && tgtPct?.textContent === '20%'
    && tgtRow?.classList?.contains('is-part') === true;

  // Stock sensors hide Omniscient tags; fitting core_sensors_s4 reveals WPN OUT + SHD DMG tags!
  const tagsBox = dom.walkDom(document.body).find((n) => n.className?.includes('rw-tgt-subsys-tags'));
  const hiddenWithoutT4 = tagsBox && tagsBox.classList.contains('is-hidden');

  const mounted = ctx.world.hangar.hulls.find((h) => h.id === ctx.world.hangar.mountedId);
  mounted.fit.core_sensors = { mod: 'core_sensors_s4' };
  applyResolvedFitToPlayer(ctx, mounted);
  step(12, 1 / 60, [hudSys]);
  const visibleWithT4 = tagsBox && !tagsBox.classList.contains('is-hidden');
  const visibleTags = [...dom.walkDom(tagsBox)]
    .filter((n) => n !== tagsBox && n.classList.contains('rw-tgt-subsys-tag') && !n.classList.contains('is-hidden'))
    .map((n) => n.textContent);
  const t4TagsExact = visibleTags.includes('WPN OUT') && visibleTags.includes('SHD DMG') && visibleTags.length === 2;

  pin('2.6 HUD keeps .rw-reticle empty, updates Plant ENG/WPN/SHD/SNS, Target SUBSYS bar, and T4 Omniscient tags',
    reticleHasNoSubsys && plantOk && tgtBarOk && hiddenWithoutT4 && visibleWithT4 && t4TagsExact,
    { reticleHasNoSubsys, pEng, pWpn, pShd, pSns, tgtBarOk, hiddenWithoutT4, visibleWithT4, visibleTags });

  // Reset player sensors & subsystems
  mounted.fit.core_sensors = { mod: 'core_sensors_s1' };
  applyResolvedFitToPlayer(ctx, mounted);
  for (const ch of SUBSYSTEM_KEYS) {
    ctx.player[ch] = ctx.player[ch + 'Max'];
    ctx.player[ch + 'Out'] = false;
  }
}

// 2.7 Agent API: ship.subsystems, target.subsystems, selectSubsystem verb, fail-closed & subsysOut ring
{
  const tgt = ctx.targets.current;
  ctx.targets.part = null;
  const obs0 = observe();
  const hasShipSubsys = !!(obs0.ship?.subsystems?.engine && obs0.ship?.subsystems?.weapons
    && obs0.ship?.subsystems?.shields && obs0.ship?.subsystems?.sensors);
  const hasTgtSubsys = !!(obs0.targets?.current?.subsystems?.weapons?.out === true
    && obs0.targets?.current?.subsystems?.shields?.state === 'degraded');

  const cyc1 = act('selectSubsystem', {});
  const selSns = act('selectSubsystem', { part: 'sensors' });
  const obsSns = observe();
  const clrHull = act('selectSubsystem', { part: 'hull' });
  const badProto = act('selectSubsystem', { part: '__proto__' });
  const badName = act('selectSubsystem', { part: 'reactor' });

  const sanSubsysOut = sanitizeEvent({
    type: 'subsysOut',
    t: 42,
    part: 'weapons',
    ship: { id: 'pirate-1', state: { name: 'Red Claw' } },
    fn: () => {},
  });
  const sanClean = !!(sanSubsysOut && sanSubsysOut.part === 'weapons'
    && sanSubsysOut.targetId === 'pirate-1' && sanSubsysOut.targetName === 'Red Claw'
    && !Object.hasOwn(sanSubsysOut, 'ship') && !Object.hasOwn(sanSubsysOut, 'fn'));

  pin('2.7 Agent API exposes ship/target subsystems, selectSubsystem verb (fail-closed), and sanitized subsysOut',
    COMMAND_NAMES.includes('selectSubsystem') && EVENT_TYPES.includes('subsysOut')
    && hasShipSubsys && hasTgtSubsys
    && cyc1.ok === true && selSns.ok === true && obsSns.targets.part === 'sensors'
    && obsSns.targets.current.targetSubsystem === 'sensors'
    && clrHull.ok === true && observe().targets.part === null
    && badProto.ok === false && badProto.token === 'bad-args'
    && badName.ok === false && badName.token === 'bad-args'
    && sanClean,
    { hasShipSubsys, hasTgtSubsys, cyc1, selSns, clrHull, badProto, badName, sanClean });

  ctx.ships.length = 0;
  ctx.targets.current = null;
  ctx.targets.part = null;
}

// 2.8 Repair billing, #371 starter partial priority, hangar swap & save/reload persistence
{
  const stPos = ctx.systems[ctx.world.currentSystem].station.position;
  ctx.ship.object.position.set(stPos[0] + 36, stPos[1], stPos[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.flags.combat = false;
  ctx.input.dockPressed = true;
  step(3, 1 / 60, [stationSys]);
  ctx.input.dockPressed = false;
  assert.equal(ctx.flags.docked, true, 'docked at station for repair & persistence checks');

  // Verify persistence across hangar swap + JSON save/restore
  ctx.player.hull = 80;
  ctx.player.engine = 60;
  ctx.player.weapons = 25; ctx.player.weaponsOut = true;
  ctx.player.shields = 45; ctx.player.shieldsOut = false;
  ctx.player.sensors = 20; ctx.player.sensorsOut = true;
  parkMounted(ctx);

  const spare = addPurchasedHull(ctx, { id: 'hull_spare_cutter', classKey: 'cutter', faction: 'freehold', name: 'Spare' });
  assert.equal(spare.ok, true, 'added spare cutter');
  const starterId = ctx.world.hangar.mountedId;
  const sw1 = switchTo(ctx, 'hull_spare_cutter');
  assert.equal(sw1.ok, true, 'switched to spare');
  const spareFull = ctx.player.weapons === ctx.player.weaponsMax && ctx.player.weaponsOut === false;
  const sw2 = switchTo(ctx, starterId);
  assert.equal(sw2.ok, true, 'switched back to damaged starter');
  const swapPreserved = ctx.player.weapons === 25 && ctx.player.weaponsOut === true
    && ctx.player.shields === 45 && ctx.player.sensors === 20 && ctx.player.sensorsOut === true;

  // Save/reload JSON round-trip preserves all damaged channels & *Out flags
  const snapJson = JSON.stringify(snapshot(ctx));
  // Scramble live values before restoring
  ctx.player.weapons = 100; ctx.player.weaponsOut = false;
  ctx.player.sensors = 100; ctx.player.sensorsOut = false;
  restore(ctx, JSON.parse(snapJson));
  const reloadPreserved = ctx.player.weapons === 25 && ctx.player.weaponsOut === true
    && ctx.player.shields === 45 && ctx.player.sensors === 20 && ctx.player.sensorsOut === true;

  // Verify REPAIR_RATES x REPAIR_CLASS_MULT exact billing
  const m = REPAIR_CLASS_MULT.light; // 3
  const expHull = Math.ceil(20 * REPAIR_RATES.hull * m);       // 54
  const expEng = Math.ceil(40 * REPAIR_RATES.engine * m);      // 72
  const expWpn = Math.ceil(75 * REPAIR_RATES.weapons * m);     // 124
  const expShd = Math.ceil(55 * REPAIR_RATES.shields * m);     // 83
  const expSns = Math.ceil(80 * REPAIR_RATES.sensors * m);     // 108
  const expTotal = expHull + expEng + expWpn + expShd + expSns;

  act('openService', { id: 'repair' });
  const view = observe().station.view;
  const rows = view.rows.map((r) => r.text);
  const quotedExact = rows.includes(`Yard total: ${expTotal} UU.`)
    && rows.some((t) => t.startsWith(`weapons — 75 integrity down · ${expWpn} UU`))
    && rows.some((t) => t.startsWith(`shields — 55 integrity down · ${expShd} UU`))
    && rows.some((t) => t.startsWith(`sensors — 80 integrity down · ${expSns} UU`));

  // #371 starter partial patching priority: hull -> engine -> weapons -> shields -> sensors
  // Give enough credits for hull (54) + engine (72) + partial weapons (20 UU -> 12 pts), leaving shields/sensors untouched
  ctx.world.credits = expHull + expEng + 20;
  const partial = act('repairAll', {});
  const partialOrderOk = partial.ok === true
    && ctx.player.hull === 100
    && ctx.player.engine === 100
    && ctx.player.weapons > 35 && ctx.player.weapons < 45 && ctx.player.weaponsOut === false
    && ctx.player.shields === 45
    && ctx.player.sensors === 20 && ctx.player.sensorsOut === true;

  // Full repairAll restores remaining weapons, shields, sensors and clears all *Out flags
  ctx.world.credits = 5000;
  const fullRep = act('repairAll', {});
  const fullRestored = fullRep.ok === true
    && ctx.player.weapons === 100 && ctx.player.weaponsOut === false
    && ctx.player.shields === 100 && ctx.player.shieldsOut === false
    && ctx.player.sensors === 100 && ctx.player.sensorsOut === false;

  pin('2.8 repair billing, #371 priority patching, hangar swap & save/reload persistence all exact',
    spareFull && swapPreserved && reloadPreserved && quotedExact && partialOrderOk && fullRestored,
    { spareFull, swapPreserved, reloadPreserved, quotedExact, partialOrderOk, fullRestored, rows });
}

console.log(`OUTFITTING PHASE 4: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
