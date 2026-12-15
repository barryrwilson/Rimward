/**
 * Issue #441 (Shipyard & Outfitting Phase 1) — Curated Hull Sockets, Complete
 * T1–T4 Catalog, Power/Mass/Thermal Resolver, Magical Locker, Refit Atomicity,
 * Tamper Hardening & v1->v2->v3 Save Migration Test Suite.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/outfitting-phase1-test.mjs
 */

import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SHIP_CLASSES, HEAT, POWER, DEFENSE, cargoHoldFor, createShipState } from '../src/game/state.js';
import {
  HULL_SOCKETS,
  HULL_CLASS_KEYS,
  FACTION_AFFINITIES,
  AFFINITY_FACTION_KEYS,
  CORE_SLOT_IDS,
  MOUNT_TYPES,
  FACINGS,
  SOCKET_SIZES,
  sizeFits,
  isSizeSmaller,
  getHullLayout,
  getHullSlot,
  getFactionAffinity,
  buildStockFit,
  formatHullSocketSummary,
} from '../src/game/hull-sockets.js';
import {
  BASIC_REFIT_MIN_REP,
  MODULE_CATALOG,
  MODULE_IDS,
  MODULE_RESALE_RATE,
  isValidModuleId,
  getModule,
  canFitModule,
  minRepForModule,
  modulePrice,
  moduleResalePrice,
  yardModulesFor,
} from '../src/game/modules.js';
import {
  resolveShipFit,
  diffShipFits,
  stockTotalMass,
  sanitizeFit,
  deriveLegacyMirrors,
  buildFitFromLegacyRow,
} from '../src/game/ship-fit.js';
import {
  SAVE_VERSION,
  migrateSnapshotV1ToV2,
  migrateSnapshotV2ToV3,
  migrateSnapshot,
  demoteSnapshotV2ToV1,
} from '../src/game/save-migrate.js';
import {
  LOCKER_CAP,
  LOCKER_QTY_MAX,
  PRESET_CAP,
  sanitizeLockerList,
  sanitizeLocker,
  lockerCount,
  lockerAdd,
  lockerTake,
  sanitizeHangar,
  sanitizeHangarRecord,
  commitRefit,
  sellLockerModule,
  pullModuleToLocker,
  savePreset,
  applyPreset,
  switchTo,
  spendMissileAmmo,
} from '../src/game/hangar.js';
import { purchaseYardHull } from '../src/game/shipyard.js';
import { WORLD_FIELDS, snapshot, restore } from '../src/game/save.js';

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

const clone = (v) => JSON.parse(JSON.stringify(v));

// ============================================================================
// 1. CURATED HULL SOCKETS & STOCK PARITY (AC 1)
// ============================================================================

pin('all 6 hull classes present in HULL_SOCKETS',
  HULL_CLASS_KEYS.length === 6
    && ['light', 'cutter', 'heavy', 'ace', 'freighter', 'frigate'].every((k) => getHullLayout(k) !== null),
  HULL_CLASS_KEYS);

pin('all 10 faction banners present in FACTION_AFFINITIES',
  AFFINITY_FACTION_KEYS.length === 10
    && ['freehold', 'ferrous', 'veridian', 'redledger', 'gilded', 'congregation', 'assembly', 'lamplighter', 'beautiful', 'unknowables']
      .every((f) => getFactionAffinity(f) !== null),
  AFFINITY_FACTION_KEYS);

pin('prototype-safe lookups return null for reserved/unknown keys',
  getHullLayout('__proto__') === null
    && getHullLayout('constructor') === null
    && getHullSlot('light', '__proto__') === null
    && getFactionAffinity('__proto__') === null
    && getModule('__proto__') === null
    && !isValidModuleId('constructor')
    && !canFitModule('light', 'hp_fore_l', '__proto__'));

pin('size down-fitting law (S <= M <= L)',
  sizeFits('S', 'S') && sizeFits('S', 'M') && sizeFits('S', 'L')
    && !sizeFits('M', 'S') && sizeFits('M', 'M') && sizeFits('M', 'L')
    && !sizeFits('L', 'S') && !sizeFits('L', 'M') && sizeFits('L', 'L')
    && isSizeSmaller('S', 'M') && !isSizeSmaller('M', 'M') && isSizeSmaller('M', 'L'));

// Verify every hardpoint anchorHint & enum validity across all 6 classes
{
  let allValid = true;
  for (const ck of HULL_CLASS_KEYS) {
    const layout = getHullLayout(ck);
    if (!SOCKET_SIZES.includes(layout.coreSize)) allValid = false;
    if (!(layout.dryMass > 0 && layout.baseHold > 0)) allValid = false;
    if (layout.cores.length !== 4) allValid = false;
    for (const h of layout.hardpoints) {
      if (!SOCKET_SIZES.includes(h.size)) allValid = false;
      if (!MOUNT_TYPES.includes(h.mountType)) allValid = false;
      if (!FACINGS.includes(h.facing)) allValid = false;
      const ah = h.anchorHint;
      if (!ah || !Array.isArray(ah.normal) || ah.normal.length !== 3
        || !ah.normal.every(Number.isFinite)
        || !Number.isFinite(ah.zFrac) || !Number.isFinite(ah.xFrac)) {
        allValid = false;
      }
    }
    if (!formatHullSocketSummary(ck).includes('Bays')) allValid = false;
  }
  pin('all 6 hull classes have valid socket enums, 4 cores, and finite anchorHints', allValid);
}

// Verify exact stock cargo, massRatio === 1.0, powerOk, and baseline vitals for all 6 classes
{
  const expectedHold = { light: 20, cutter: 32, heavy: 48, ace: 20, freighter: 160, frigate: 80 };
  for (const ck of HULL_CLASS_KEYS) {
    const stockFit = buildStockFit(ck);
    const stats = resolveShipFit({ classKey: ck, faction: 'independent', fit: stockFit, cargo: [] });
    const cls = SHIP_CLASSES[ck];
    const base = createShipState(ck);
    pin(`stock ${ck}: hold=${expectedHold[ck]}, massRatio===1.0, powerOk, exact vitals`,
      stats.cargoCapacity === expectedHold[ck]
        && stats.cargoCapacity === cargoHoldFor(ck)
        && stats.massRatio === 1.0
        && stats.speedMult === 1.0
        && stats.turnMult === 1.0
        && stats.stopMult === 1.0
        && stats.powerOk === true
        && stats.usedMW <= stats.reactorMW
        && stats.hullMax === cls.hull
        && stats.screenMax === base.screenMax
        && stats.shellMax === base.shellMax
        && stats.engineMax === cls.engine
        && stats.heatMax === HEAT.max
        && stats.coolPerSec === HEAT.coolPerSec
        && stats.overheatUnlockAt === HEAT.overheatUnlockAt
        && stats.powerMax === POWER.max
        && stats.totalMass === stockTotalMass(ck),
      { ck, hold: stats.cargoCapacity, massRatio: stats.massRatio, usedMW: stats.usedMW, reactorMW: stats.reactorMW });
  }
}

// Starter light exact stock modules
{
  const lf = buildStockFit('light');
  pin('starter light has T1 Pulse, T1 Disruptor, T1 Mining Mk I, T1 Cargo S1, T1 S Core',
    lf.hp_fore_l?.mod === 'pulse_cannon_s1' && lf.hp_fore_l?.group === 1
      && lf.hp_fore_r?.mod === 'ion_disruptor_s1' && lf.hp_fore_r?.group === 2
      && lf.hp_chin?.mod === 'mining_laser_s1' && lf.hp_chin?.group === 3
      && lf.int_s1?.mod === 'int_cargo_s1'
      && lf.core_reactor?.mod === 'core_reactor_s1'
      && lf.core_drives?.mod === 'core_drives_s1'
      && lf.core_shields?.mod === 'core_shields_s1'
      && lf.core_sensors?.mod === 'core_sensors_s1',
    lf);
}

// Faction chassis affinities measurably modulate stats
{
  const baseLight = resolveShipFit({ classKey: 'light', faction: 'independent', fit: buildStockFit('light') });
  const fh = resolveShipFit({ classKey: 'light', faction: 'freehold', fit: buildStockFit('light') });
  const fx = resolveShipFit({ classKey: 'light', faction: 'ferrous', fit: buildStockFit('light') });
  const vd = resolveShipFit({ classKey: 'light', faction: 'veridian', fit: buildStockFit('light') });
  const rl = resolveShipFit({ classKey: 'light', faction: 'redledger', fit: buildStockFit('light') });
  const gd = resolveShipFit({ classKey: 'light', faction: 'gilded', fit: buildStockFit('light') });
  const cg = resolveShipFit({ classKey: 'light', faction: 'congregation', fit: buildStockFit('light') });
  const as = resolveShipFit({ classKey: 'light', faction: 'assembly', fit: buildStockFit('light') });
  const ll = resolveShipFit({ classKey: 'light', faction: 'lamplighter', fit: buildStockFit('light') });
  const be = resolveShipFit({ classKey: 'light', faction: 'beautiful', fit: buildStockFit('light') });
  const uk = resolveShipFit({ classKey: 'light', faction: 'unknowables', fit: buildStockFit('light') });
  pin('all 10 faction chassis affinities apply subtle built-in bonuses',
    fh.modulesMass < baseLight.modulesMass
      && fx.hullMax === 112
      && vd.reactorMW > baseLight.reactorMW
      && rl.suspicionMult < baseLight.suspicionMult
      && gd.cargoCapacity === 22
      && cg.shellMax > baseLight.shellMax && cg.shellDelay < baseLight.shellDelay
      && as.coolPerSec > baseLight.coolPerSec
      && ll.speedMult > baseLight.speedMult && ll.burnDrainMult < baseLight.burnDrainMult
      && be.turnMult > baseLight.turnMult && be.powerRegen > baseLight.powerRegen
      && uk.shieldRegenMult > baseLight.shieldRegenMult && uk.beamHeatMult < baseLight.beamHeatMult);
}

// Mass & drive envelope clamping bounds remain autopilot-safe
{
  const stripped = {
    core_reactor: { mod: 'core_reactor_s1' },
    core_drives: { mod: 'core_drives_s1' },
    core_shields: { mod: 'core_shields_s1' },
    core_sensors: { mod: 'core_sensors_s1' },
  };
  const heavyFit = {
    ...buildStockFit('freighter'),
    int_s1: { mod: 'int_armor_s4' },
    int_s2: { mod: 'int_armor_s4' },
    int_m1: { mod: 'int_armor_m4' },
    int_m2: { mod: 'int_armor_m4' },
    int_l1: { mod: 'int_armor_l4' },
    int_l2: { mod: 'int_armor_l4' },
    int_l3: { mod: 'int_armor_l4' },
  };
  const sLow = resolveShipFit({ classKey: 'light', faction: 'independent', fit: stripped });
  const sHigh = resolveShipFit({ classKey: 'freighter', faction: 'independent', fit: heavyFit }, { cargoUnits: 160 });
  pin('mass & flight multipliers stay clamped within autopilot-safe bounds',
    sLow.massRatio >= 0.55 && sLow.massRatio < 1.0 && sLow.speedMult <= 1.22 && sLow.turnMult <= 1.25
      && sHigh.massRatio <= 1.65 && sHigh.massRatio > 1.0 && sHigh.speedMult >= 0.78 && sHigh.turnMult >= 0.75
      && sHigh.stopMult >= 0.80 && sHigh.stopMult <= 1.30,
    { low: { r: sLow.massRatio, s: sLow.speedMult, t: sLow.turnMult }, high: { r: sHigh.massRatio, s: sHigh.speedMult, t: sHigh.turnMult, st: sHigh.stopMult } });
}

// ============================================================================
// 2. COMPLETE T1–T4 CATALOG INTEGRITY & ZERO ARBITRAGE (AC 2)
// ============================================================================

{
  pin('MODULE_CATALOG is frozen null-prototype with >= 300 modules',
    Object.isFrozen(MODULE_CATALOG)
      && Object.getPrototypeOf(MODULE_CATALOG) === null
      && MODULE_IDS.length >= 300,
    { count: MODULE_IDS.length });

  let allValid = true;
  let badDetail = null;
  const families = new Set();
  const factionExclusives = new Map(AFFINITY_FACTION_KEYS.map((f) => [f, 0]));

  for (const id of MODULE_IDS) {
    const m = MODULE_CATALOG[id];
    families.add(m.familyKey);
    const buySworn = modulePrice(id, 50);
    const buyStranger = modulePrice(id, 0);
    const buyHostile = modulePrice(id, -10);
    const resale = moduleResalePrice(id);
    const expectedMinRep = m.tier <= 2 ? BASIC_REFIT_MIN_REP : (m.tier === 3 ? (m.size === 'L' ? 25 : 10) : 50);

    if (!Object.isFrozen(m)
      || id.length > 64 || !/^[a-z0-9_]+$/.test(id)
      || !SOCKET_SIZES.includes(m.size)
      || ![1, 2, 3, 4].includes(m.tier)
      || !Number.isFinite(m.cost) || m.cost < 250
      || !Number.isFinite(m.mass) || m.mass <= 0
      || !Number.isFinite(m.powerMW) || m.powerMW < 0
      || m.minRep !== expectedMinRep
      || minRepForModule(id) !== expectedMinRep
      || resale !== Math.floor(m.cost * MODULE_RESALE_RATE)
      || !(resale < buySworn && buySworn <= buyStranger && buyStranger < buyHostile)) {
      allValid = false;
      badDetail = { id, m, buySworn, resale };
      break;
    }
    if (Array.isArray(m.factions)) {
      for (const f of m.factions) {
        if (factionExclusives.has(f)) factionExclusives.set(f, factionExclusives.get(f) + 1);
      }
    }
  }
  pin('every catalog module has valid ID, frozen finite stats, standing gates, and resale < 85% Sworn buy',
    allValid, badDetail);

  const requiredFamilies = [
    'pulse_cannon', 'beam_laser', 'plasma_lance', 'autocannon', 'railgun', 'flak',
    'ion_disruptor', 'emp_arc', 'mining_laser', 'tractor_beam',
    'dart_rack', 'torpedo', 'swarm_pod', 'aft_mine',
    'turret_energy', 'turret_pd', 'turret_kinetic', 'turret_util',
    'core_reactor', 'core_drives', 'core_shields', 'core_sensors',
    'int_cargo', 'int_smuggler', 'int_armor', 'int_shield', 'int_heatsink',
    'int_repair', 'int_refinery', 'int_stealth', 'int_cabin', 'int_brig',
    'int_chaff', 'int_ammo',
  ];
  const missingFamilies = requiredFamilies.filter((f) => !families.has(f));
  pin('all 18 weapon/turret + 4 core + 12 internal families exist across T1-T4',
    missingFamilies.length === 0, missingFamilies);

  const dryFactions = [...factionExclusives.entries()].filter(([, n]) => n < 4);
  pin('all 10 factions have exclusive T3/T4 modules stocked at their yards',
    dryFactions.length === 0
      && AFFINITY_FACTION_KEYS.every((f) => {
        const stock = yardModulesFor(f, 50);
        return stock.some((m) => (m.tier === 3 || m.tier === 4) && m.factions?.includes(f) && m.eligible);
      }),
    dryFactions);

  // Classic authored live prices & stats preserved
  pin('classic authored prices & stats preserved (Mining Mk I-IV, Dart Rack M2, Auto Turret S2, Wolfeye Mk I/II, False Bulkhead)',
    getModule('mining_laser_s1').cost === 250 && getModule('mining_laser_s1').hardness === 1
      && getModule('mining_laser_s2').cost === 1400 && getModule('mining_laser_s2').hardness === 2
      && getModule('mining_laser_s3').cost === 4200 && getModule('mining_laser_s3').hardness === 3
      && getModule('mining_laser_s4').cost === 11000 && getModule('mining_laser_s4').hardness === 4
      && getModule('dart_rack_m2').cost === 6500 && getModule('dart_rack_m2').ammoMax === 8
      && getModule('turret_energy_s2').cost === 4200
      && getModule('core_sensors_s2a').cost === 400 && getModule('core_sensors_s2b').cost === 900
      && getModule('int_smuggler_s1').cost === 900 && getModule('int_smuggler_s1').concealed === true
      && getModule('beam_laser_s1').beam === true);
}

// ============================================================================
// 3. SAVE MIGRATION v1 -> v2 -> v3 & ROUND-TRIP (AC 3)
// ============================================================================

pin('SAVE_VERSION is 3 and locker is in WORLD_FIELDS',
  SAVE_VERSION === 3 && WORLD_FIELDS.includes('locker'));

{
  // Full v1 -> v2 -> v3 migration with every legacy upgrade on a heavy + light + ace
  const legacyV1 = {
    v: 1,
    savedAt: 1700000000000,
    ship: { position: [250, 20, -400], quaternion: [0, 0, 0, 1] },
    cargo: [{ commodity: 'rawOre', units: 12 }],
    cargoCapacity: 68,
    player: createShipState('heavy', { name: 'Old Iron', faction: 'freehold' }),
    bio: { hunger: 0.2, wounds: 0, bond: 0.4, growth: 0.5, fedCount: 3, speedFactor: 1, turnFactor: 1 },
    world: {
      time: 500,
      credits: 12000,
      fear: 0,
      currentSystem: 'freehold',
      scanner: 2,
      miningLaser: 3,
      concealedMounts: true,
      launcher: 'dart',
      missileAmmo: 6,
      turret: 'auto2',
      hangar: {
        mountedId: 'hull_heavy_1',
        hulls: [
          {
            id: 'hull_heavy_1',
            hullKind: 'built',
            faction: 'freehold',
            classKey: 'heavy',
            name: 'Old Iron',
            scanner: 2,
            miningLaser: 3,
            concealedMounts: true,
            launcher: 'dart',
            missileAmmo: 6,
            turret: 'auto2',
            cargoCapacity: 68,
            cargo: [{ commodity: 'rawOre', units: 12 }],
          },
          {
            id: 'hull_starter',
            hullKind: 'living',
            faction: 'independent',
            classKey: 'light',
            name: 'She',
            scanner: 2,
            miningLaser: 3,
            concealedMounts: true,
            cargoCapacity: 40,
            cargo: [],
          },
          {
            id: 'hull_ace_1',
            hullKind: 'built',
            faction: 'veridian',
            classKey: 'ace',
            name: 'Needle',
            scanner: 1,
            miningLaser: 2,
            concealedMounts: true,
            launcher: 'dart',
            missileAmmo: 7,
            turret: 'auto',
            cargoCapacity: 30,
            cargo: [],
          },
        ],
      },
    },
  };

  const mig = migrateSnapshot(clone(legacyV1));
  pin('v1 -> v2 -> v3 chain scales x/z positions x2, bumps v to 3, and initializes locker',
    mig.v === 3
      && mig.ship.position[0] === 500 && mig.ship.position[1] === 20 && mig.ship.position[2] === -800
      && Array.isArray(mig.world.locker),
    { v: mig.v, pos: mig.ship.position, locker: mig.world.locker });

  const hRow = mig.world.hangar.hulls.find((h) => h.id === 'hull_heavy_1');
  const lRow = mig.world.hangar.hulls.find((h) => h.id === 'hull_starter');
  const aRow = mig.world.hangar.hulls.find((h) => h.id === 'hull_ace_1');

  const hStats = resolveShipFit(hRow);
  const hMirrors = deriveLegacyMirrors(hRow, hStats);
  pin('migrated heavy preserves Wolfeye Mk II, Deepcore Mk IV, concealed, extra racks, Dart Rack + 6 ammo, Twin Turrets, powerOk',
    hRow.fit.core_sensors?.mod === 'core_sensors_m2b'
      && hRow.fit.hp_belly?.mod === 'dart_rack_m2' && hRow.fit.hp_belly?.ammo === 6
      && hRow.fit.hp_dorsal?.mod === 'turret_energy_s2' && hRow.fit.hp_ventral?.mod === 'turret_energy_s2'
      && Object.values(hRow.fit).some((e) => e.mod === 'mining_laser_s4')
      && Object.values(hRow.fit).some((e) => e.mod === 'int_smuggler_s1')
      && hStats.powerOk === true
      && hStats.cargoCapacity >= 68
      && hMirrors.scanner === 2 && hMirrors.miningLaser === 3 && hMirrors.concealedMounts === true
      && hMirrors.launcher === 'dart' && hMirrors.missileAmmo === 6 && hMirrors.turret === 'auto2'
      // Displaced stock ion_disruptor_m1 preserved in locker with zero loss
      && mig.world.locker.some((e) => e.id === 'ion_disruptor_m1' && e.qty >= 1),
    { fit: hRow.fit, mirrors: hMirrors, locker: mig.world.locker, usedMW: hStats.usedMW, reactorMW: hStats.reactorMW });

  const lStats = resolveShipFit(lRow);
  const lMirrors = deriveLegacyMirrors(lRow, lStats);
  pin('migrated light preserves Wolfeye Mk II, Deepcore Mk IV, concealed, 40 hold, powerOk',
    lRow.fit.core_sensors?.mod === 'core_sensors_s2b'
      && lRow.fit.hp_chin?.mod === 'mining_laser_s4'
      && lRow.fit.int_s2?.mod === 'int_smuggler_s1'
      && lStats.cargoCapacity === 40 && lStats.powerOk === true
      && lMirrors.scanner === 2 && lMirrors.miningLaser === 3 && lMirrors.concealedMounts === true,
    { fit: lRow.fit, cap: lStats.cargoCapacity, usedMW: lStats.usedMW, reactorMW: lStats.reactorMW });

  const aStats = resolveShipFit(aRow);
  const aMirrors = deriveLegacyMirrors(aRow, aStats);
  pin('migrated ace preserves Mk I scanner, Mk III mining, Dart Pod + 7 ammo, Auto Turret, powerOk',
    aRow.fit.core_sensors?.mod === 'core_sensors_s2a'
      && Object.values(aRow.fit).some((e) => e.mod === 'mining_laser_s3')
      && Object.values(aRow.fit).some((e) => e.mod === 'dart_rack_s2' && e.ammo === 7)
      && aRow.fit.hp_dorsal?.mod === 'turret_energy_s2'
      && aStats.powerOk === true && aStats.cargoCapacity >= 30
      && aMirrors.scanner === 1 && aMirrors.miningLaser === 2
      && aMirrors.launcher === 'dart' && aMirrors.missileAmmo === 7 && aMirrors.turret === 'auto',
    { fit: aRow.fit, mirrors: aMirrors, usedMW: aStats.usedMW, reactorMW: aStats.reactorMW });

  // Idempotence: re-migrating v3 never double-scales or mutates locker
  const migAgain = migrateSnapshot(clone(mig));
  pin('v3 snapshot migration is strictly idempotent',
    JSON.stringify(migAgain) === JSON.stringify(mig));

  // Step-by-step v1 -> v2 -> v3 matches migrateSnapshot
  const step1 = migrateSnapshotV1ToV2(clone(legacyV1));
  const step2 = migrateSnapshotV2ToV3(clone(step1));
  pin('step-by-step v1->v2 then v2->v3 equals migrateSnapshot',
    step1.v === 2 && step2.v === 3 && JSON.stringify(step2) === JSON.stringify(mig));

  // Demote helper compatibility
  const demoted = demoteSnapshotV2ToV1(clone(mig));
  pin('demoteSnapshotV2ToV1 accepts v3 snapshots cleanly',
    demoted.v === 1 && demoted.ship.position[0] === 250 && demoted.ship.position[2] === -400);
}

// ============================================================================
// 4. TAMPER HARDENING (AC 4)
// ============================================================================

{
  // Oversized modules, wrong mount types, prototype smuggling, bad ammo
  const tamperedFit = JSON.parse(
    '{"hp_fore_l":{"mod":"pulse_cannon_l4","group":1},"hp_fore_r":{"mod":"turret_energy_s2","group":1},"hp_chin":{"mod":"torpedo_m4","group":4,"ammo":"999"},"int_s1":{"mod":"pulse_cannon_s1"},"int_s2":{"mod":"int_cargo_l4"},"core_reactor":{"mod":"core_drives_s1"},"core_drives":{"mod":"core_drives_l4a"},"__proto__":{"mod":"pulse_cannon_s4"},"unknown_slot":{"mod":"pulse_cannon_s1"}}',
  );
  const cleanLight = sanitizeFit('light', tamperedFit, { faction: 'independent' });
  pin('tampered light fit drops oversized/wrong-mount/unknown/__proto__ and heals cores to stock T1',
    !Object.hasOwn(cleanLight, 'hp_fore_l')
      && !Object.hasOwn(cleanLight, 'hp_fore_r')
      && !Object.hasOwn(cleanLight, 'hp_chin')
      && !Object.hasOwn(cleanLight, 'int_s1')
      && !Object.hasOwn(cleanLight, 'int_s2')
      && !Object.hasOwn(cleanLight, 'unknown_slot')
      && !Object.hasOwn(cleanLight, '__proto__')
      && cleanLight.core_reactor?.mod === 'core_reactor_s1'
      && cleanLight.core_drives?.mod === 'core_drives_s1'
      && cleanLight.core_shields?.mod === 'core_shields_s1'
      && cleanLight.core_sensors?.mod === 'core_sensors_s1'
      && ({}).mod === undefined,
    cleanLight);

  // Pure ordnance slot on frigate accepts M ordnance and S fixed (one size down), rejects M fixed
  pin('frigate pure ordnance slot (hp_ord_l) enforces one-size-smaller fixed rule',
    canFitModule('frigate', 'hp_ord_l', 'torpedo_m4') === true
      && canFitModule('frigate', 'hp_ord_l', 'dart_rack_m2') === true
      && canFitModule('frigate', 'hp_ord_l', 'pulse_cannon_s4') === true
      && canFitModule('frigate', 'hp_ord_l', 'pulse_cannon_m1') === false
      && canFitModule('frigate', 'hp_ord_l', 'turret_energy_s2') === false);

  // Negative / string / float / overflow ammo fails closed
  const ammoFit = sanitizeFit('heavy', {
    hp_fore_l: { mod: 'autocannon_m1', group: 1, ammo: -10 },
    hp_fore_r: { mod: 'railgun_m1', group: 1, ammo: '30' },
    hp_belly: { mod: 'dart_rack_m2', group: 4, ammo: 999 },
    core_reactor: { mod: 'core_reactor_m1' },
    core_drives: { mod: 'core_drives_m1' },
    core_shields: { mod: 'core_shields_m1' },
    core_sensors: { mod: 'core_sensors_m1' },
  }, { faction: 'freehold' });
  pin('negative/string/excess ammo heals strictly to 0 or catalog max',
    ammoFit.hp_fore_l?.ammo === 0
      && ammoFit.hp_fore_r?.ammo === 0
      && ammoFit.hp_belly?.ammo === 8,
    ammoFit);

  // Over-MW hacked save strips lowest-priority non-core modules into locker until usedMW <= reactorMW
  const overCtx = {
    player: createShipState('light', { name: 'Hack', faction: 'independent' }),
    cargo: [],
    cargoCapacity: 20,
    world: {
      currentSystem: 'freehold',
      locker: [],
      hangar: {
        mountedId: 'hull_over',
        hulls: [{
          id: 'hull_over',
          hullKind: 'built',
          faction: 'independent',
          classKey: 'light',
          name: 'Hack',
          fit: {
            // T1 S reactor = 28 MW; cores draw 10 MW; these weapons + internals draw 45 MW!
            hp_fore_l: { mod: 'railgun_s4', group: 1, ammo: 48 }, // 12 MW
            hp_fore_r: { mod: 'plasma_lance_s4', group: 1 }, // 11 MW
            hp_chin: { mod: 'emp_arc_s4', group: 2 }, // 10 MW
            int_s1: { mod: 'int_shield_s4' }, // 7 MW
            int_s2: { mod: 'int_repair_s4' }, // 5 MW
            core_reactor: { mod: 'core_reactor_s1' },
            core_drives: { mod: 'core_drives_s1' },
            core_shields: { mod: 'core_shields_s1' },
            core_sensors: { mod: 'core_sensors_s1' },
          },
        }],
      },
    },
  };
  sanitizeHangar(overCtx);
  const fixedRow = overCtx.world.hangar.hulls[0];
  const fixedStats = resolveShipFit(fixedRow);
  pin('over-MW tampered save auto-strips non-core modules into locker until usedMW <= reactorMW',
    fixedStats.powerOk === true
      && fixedStats.usedMW <= fixedStats.reactorMW
      && CORE_SLOT_IDS.every((c) => Object.hasOwn(fixedRow.fit, c))
      && overCtx.world.locker.length >= 2
      && lockerCount(overCtx, 'int_repair_s4') === 1
      && lockerCount(overCtx, 'int_shield_s4') === 1,
    { usedMW: fixedStats.usedMW, reactorMW: fixedStats.reactorMW, locker: overCtx.world.locker, fit: fixedRow.fit });

  // Tampered locker list (prototype keys, bad qty, duplicate IDs, >128 cap)
  const rawLocker = [
    { id: '__proto__', qty: 5 },
    { id: 'not_real', qty: 2 },
    { id: 'pulse_cannon_s1', qty: -3 },
    { id: 'pulse_cannon_s1', qty: '4' },
    { id: 'pulse_cannon_s1', qty: 2.5 },
    { id: 'pulse_cannon_s1', qty: 20 },
    { id: 'pulse_cannon_s1', qty: 25 }, // sums to 45 -> clamped to 32
  ];
  for (let i = 0; i < 140 && i < MODULE_IDS.length; i++) {
    rawLocker.push({ id: MODULE_IDS[i], qty: 1 });
  }
  const cleanLocker = sanitizeLockerList(rawLocker);
  pin('locker sanitizer drops bad IDs/qtys, merges duplicates capped at 32, caps distinct entries at 128',
    cleanLocker.length === LOCKER_CAP
      && cleanLocker.find((e) => e.id === 'pulse_cannon_s1')?.qty === LOCKER_QTY_MAX
      && cleanLocker.every((e) => isValidModuleId(e.id) && Number.isInteger(e.qty) && e.qty >= 1 && e.qty <= LOCKER_QTY_MAX)
      && !cleanLocker.some((e) => e.id === '__proto__' || e.id === 'not_real'),
    { len: cleanLocker.length, pulseQty: cleanLocker.find((e) => e.id === 'pulse_cannon_s1')?.qty });

  // Tampered presets (>3 cap, >24 char name with control chars, bad modules)
  const recPresets = sanitizeHangarRecord({
    id: 'hull_p',
    classKey: 'light',
    faction: 'freehold',
    presets: [
      { name: '  Miner\x07 Build Super Long Preset Name 12345  ', fit: { hp_fore_l: { mod: 'pulse_cannon_l4' }, hp_chin: { mod: 'mining_laser_s2', group: 3 } } },
      { name: 'Two', fit: {} },
      { name: 'Three', fit: {} },
      { name: 'Four Should Drop', fit: {} },
    ],
  });
  pin('presets sanitized to cap 3, name <= 24 chars control-stripped, invalid slots dropped',
    recPresets.presets.length === PRESET_CAP
      && recPresets.presets[0].name.length <= 24
      && !recPresets.presets[0].name.includes('\x07')
      && !Object.hasOwn(recPresets.presets[0].fit, 'hp_fore_l')
      && recPresets.presets[0].fit.hp_chin?.mod === 'mining_laser_s2',
    recPresets.presets);
}

// ============================================================================
// 5. LOCKER, REFIT ATOMICITY, PRESETS & LEGACY MIRRORS (AC 5)
// ============================================================================

{
  seedBootRandom();
  installDomStubs();
  const { ctx } = await bootGameSystems();

  // Dock at Freehold with standing & funds
  ctx.flags.docked = true;
  ctx.flags.combat = false;
  ctx.flags.paused = false;
  ctx.gate.jumping = false;
  ctx.world.currentSystem = 'freehold';
  ctx.world.credits = 50000;
  ctx.world.reputation = { freehold: 15, veridian: 0, ferrous: 0 }; // Known (tier 1 -> 5% discount) at Freehold
  sanitizeLocker(ctx);
  sanitizeHangar(ctx);

  const mountedRow = () => ctx.world.hangar.hulls.find((h) => h.id === ctx.world.hangar.mountedId);
  const starterId = mountedRow().id;
  pin('booted starter hull is living light with stock T1 fit & 20 hold',
    mountedRow().classKey === 'light'
      && mountedRow().hullKind === 'living'
      && mountedRow().fit.hp_fore_l.mod === 'pulse_cannon_s1'
      && mountedRow().cargoCapacity === 20
      && resolveShipFit(mountedRow()).massRatio === 1.0);

  // Refusal: undocked fails closed
  ctx.flags.docked = false;
  const undockedRes = commitRefit(ctx, buildStockFit('light'));
  pin('commitRefit refuses undocked with zero mutation', undockedRes.ok === false && undockedRes.reason === 'dock');
  ctx.flags.docked = true;

  // Refusal: faction exclusive from another faction (Veridian railgun T3 at Freehold dock)
  const wrongFactionDraft = clone(mountedRow().fit);
  wrongFactionDraft.hp_fore_l = { mod: 'railgun_s3', group: 1 };
  const wrongStock = commitRefit(ctx, wrongFactionDraft);
  pin('commitRefit refuses foreign-faction T3 exclusive at Freehold dock',
    wrongStock.ok === false && wrongStock.reason === 'stock' && ctx.world.credits === 50000,
    wrongStock);

  // Refusal: standing too low for Freehold T3 Repeater (Known = rep 10)
  ctx.world.reputation.freehold = 5;
  const t3Draft = clone(mountedRow().fit);
  t3Draft.hp_fore_l = { mod: 'pulse_cannon_s3', group: 1 };
  const lowRepRes = commitRefit(ctx, t3Draft);
  pin('commitRefit refuses T3 module below Known (rep 10) with zero debit',
    lowRepRes.ok === false && lowRepRes.reason === 'reputation' && ctx.world.credits === 50000,
    lowRepRes);

  // Refusal: over-MW refit fails closed
  ctx.world.reputation.freehold = 15;
  const overDraft = clone(mountedRow().fit);
  overDraft.hp_fore_l = { mod: 'railgun_s2', group: 1 }; // 8.5 MW
  overDraft.hp_fore_r = { mod: 'plasma_lance_s2', group: 1 }; // 7 MW
  overDraft.hp_chin = { mod: 'mining_laser_s3', group: 3 }; // 6 MW
  overDraft.int_s2 = { mod: 'int_shield_s2' }; // 4 MW -> total 35.5 > 28 MW
  const overRes = commitRefit(ctx, overDraft);
  pin('commitRefit enforces usedMW <= reactorMW atomically',
    overRes.ok === false && overRes.reason === 'power' && ctx.world.credits === 50000,
    overRes);

  // Happy path atomic refit: upgrade pulse_cannon_s3 (Freehold T3), Wolfeye Mk II, Bore Mk II, False Bulkhead S1
  const goodDraft = clone(mountedRow().fit);
  goodDraft.hp_fore_l = { mod: 'pulse_cannon_s3', group: 1 };
  goodDraft.hp_chin = { mod: 'mining_laser_s2', group: 3 };
  goodDraft.core_sensors = { mod: 'core_sensors_s2b' };
  goodDraft.int_s2 = { mod: 'int_smuggler_s1' };
  const expectedCost = modulePrice('pulse_cannon_s3', 15)
    + modulePrice('mining_laser_s2', 15)
    + modulePrice('core_sensors_s2b', 15)
    + modulePrice('int_smuggler_s1', 15);
  const creditsBefore = ctx.world.credits;
  const okRefit = commitRefit(ctx, goodDraft);
  pin('commitRefit debits net UU once, moves displaced modules to locker, mirrors legacy world fields, preserves living hullKind',
    okRefit.ok === true
      && okRefit.cost === expectedCost
      && ctx.world.credits === creditsBefore - expectedCost
      && lockerCount(ctx, 'pulse_cannon_s1') === 1
      && lockerCount(ctx, 'mining_laser_s1') === 1
      && lockerCount(ctx, 'core_sensors_s1') === 1
      && ctx.world.scanner === 2
      && ctx.world.miningLaser === 1
      && ctx.world.concealedMounts === true
      && ctx.cargoCapacity === 26
      && mountedRow().hullKind === 'living',
    { okRefit: { ok: okRefit.ok, cost: okRefit.cost }, expectedCost, locker: ctx.world.locker, cap: ctx.cargoCapacity });

  // Diff helper check
  const diff = diffShipFits(
    { classKey: 'light', faction: 'independent', fit: buildStockFit('light') },
    mountedRow(),
  );
  pin('diffShipFits reports positive DPS & cargo deltas accurately',
    diff.delta.cargoCapacity === 6 && diff.delta.dpsEstimate > 0 && diff.delta.scannerTier === 2,
    diff.delta);

  // Save Preset 0 ("Smuggler Rig"), swap back to stock modules from Locker (0 UU!), apply Preset 0 (0 UU!)
  const sv0 = savePreset(ctx, 0, 'Smuggler Rig');
  pin('savePreset saves preset 0 cleanly', sv0.ok === true && mountedRow().presets[0]?.name === 'Smuggler Rig');

  const creditsPreSwap = ctx.world.credits;
  const backStock = commitRefit(ctx, buildStockFit('light'));
  pin('swapping back to owned modules from locker costs 0 UU and returns upgraded modules to locker',
    backStock.ok === true
      && backStock.cost === 0
      && ctx.world.credits === creditsPreSwap
      && lockerCount(ctx, 'pulse_cannon_s3') === 1
      && lockerCount(ctx, 'int_smuggler_s1') === 1
      && ctx.world.scanner === 0 && ctx.world.miningLaser === 0 && ctx.world.concealedMounts === false && ctx.cargoCapacity === 20,
    { cost: backStock.cost, locker: ctx.world.locker });

  // Apply Preset 0: pulls upgraded gear right back from locker at 0 UU
  const ap0 = applyPreset(ctx, 0);
  pin('applyPreset restores Smuggler Rig from locker at 0 UU and updates legacy mirrors',
    ap0.ok === true && ap0.missing.length === 0
      && ctx.world.credits === creditsPreSwap
      && mountedRow().fit.hp_fore_l.mod === 'pulse_cannon_s3'
      && ctx.world.scanner === 2 && ctx.world.concealedMounts === true && ctx.cargoCapacity === 26,
    ap0);

  // Buy a Heavy hull at Freehold Yard -> verify stock T1 fit + 48 hold -> pull module from starter into locker -> mount on Heavy at 0 UU!
  const buyHeavy = purchaseYardHull(ctx, 'heavy');
  pin('shipyard purchaseYardHull creates heavy with stock T1 fit & 48 hold',
    buyHeavy.ok === true
      && buyHeavy.row.classKey === 'heavy'
      && buyHeavy.row.cargoCapacity === 48
      && buyHeavy.row.fit.hp_fore_l.mod === 'pulse_cannon_m1'
      && buyHeavy.row.fit.hp_belly.mod === 'mining_laser_s1',
    buyHeavy.row && { cap: buyHeavy.row.cargoCapacity, fit: buyHeavy.row.fit });

  // Pull core refused; pull non-core succeeds
  const pullCore = pullModuleToLocker(ctx, starterId, 'core_reactor');
  const pullSmug = pullModuleToLocker(ctx, starterId, 'int_s2');
  pin('pullModuleToLocker refuses core sockets and moves non-core modules to locker at 0 UU',
    pullCore.ok === false && pullCore.reason === 'core'
      && pullSmug.ok === true && pullSmug.moduleId === 'int_smuggler_s1'
      && lockerCount(ctx, 'int_smuggler_s1') === 1
      && ctx.world.concealedMounts === false && ctx.cargoCapacity === 20);

  // Mount Dart Rack M2 + Twin Auto Turrets + pulled False Bulkhead onto Heavy hull, switchTo Heavy, verify mirrors & spendMissileAmmo
  const heavyId = buyHeavy.row.id;
  const heavyDraft = clone(buyHeavy.row.fit);
  heavyDraft.hp_belly = { mod: 'dart_rack_m2', group: 4 };
  heavyDraft.hp_dorsal = { mod: 'turret_energy_s2' };
  heavyDraft.hp_ventral = { mod: 'turret_energy_s2' };
  heavyDraft.int_s2 = { mod: 'int_smuggler_s1' }; // pulled from locker -> 0 UU!
  const heavyCostExpect = modulePrice('dart_rack_m2', 15) + modulePrice('turret_energy_s2', 15) * 2;
  const creditsPreHeavy = ctx.world.credits;
  const heavyRefit = commitRefit(ctx, heavyDraft, { hullId: heavyId });
  const liveHeavy = ctx.world.hangar.hulls.find((h) => h.id === heavyId);
  pin('cross-hull locker transfer onto unmounted heavy works atomically (0 UU for locker module)',
    heavyRefit.ok === true
      && heavyRefit.cost === heavyCostExpect
      && ctx.world.credits === creditsPreHeavy - heavyCostExpect
      && lockerCount(ctx, 'int_smuggler_s1') === 0
      && liveHeavy.launcher === 'dart' && liveHeavy.missileAmmo === 8 && liveHeavy.turret === 'auto2'
      && liveHeavy.concealedMounts === true,
    { ok: heavyRefit.ok, cost: heavyRefit.cost, heavyCostExpect });

  const sw = switchTo(ctx, heavyId);
  const spent = spendMissileAmmo(ctx, 3);
  pin('switchTo heavy mirrors launcher/turret/ammo and spendMissileAmmo syncs row.fit ammo',
    sw.ok === true && spent === 3
      && ctx.world.launcher === 'dart' && ctx.world.missileAmmo === 5 && ctx.world.turret === 'auto2'
      && mountedRow().fit.hp_belly.ammo === 5,
    { sw, spent, ammo: ctx.world.missileAmmo, fitAmmo: mountedRow().fit.hp_belly.ammo });

  // Sell a locker module at 60% resale
  const creditsPreSell = ctx.world.credits;
  const sellRes = sellLockerModule(ctx, 'pulse_cannon_s1', 1);
  pin('sellLockerModule pays 60% resale strictly below Sworn buy price',
    sellRes.ok === true
      && sellRes.unitPrice === moduleResalePrice('pulse_cannon_s1')
      && sellRes.unitPrice < modulePrice('pulse_cannon_s1', 50)
      && ctx.world.credits === creditsPreSell + sellRes.payout
      && lockerCount(ctx, 'pulse_cannon_s1') === 0,
    sellRes);

  // Full snapshot -> JSON -> restore round-trip preserves v3 envelope, fit, presets, locker, ammo
  const snap = snapshot(ctx);
  const round = JSON.parse(JSON.stringify(snap));
  restore(ctx, round);
  const restoredHeavy = ctx.world.hangar.hulls.find((h) => h.id === heavyId);
  const restoredStarter = ctx.world.hangar.hulls.find((h) => h.id === starterId);
  pin('v3 snapshot -> JSON -> restore round-trip preserves fit, presets, locker, and spent ammo',
    snap.v === 3
      && restoredHeavy.fit.hp_belly.mod === 'dart_rack_m2'
      && restoredHeavy.fit.hp_belly.ammo === 5
      && restoredHeavy.turret === 'auto2'
      && restoredStarter.presets[0].name === 'Smuggler Rig'
      && Array.isArray(ctx.world.locker)
      && lockerCount(ctx, 'mining_laser_s1') >= 1,
    { v: snap.v, ammo: restoredHeavy?.fit?.hp_belly?.ammo, locker: ctx.world.locker });
}

console.log(`OUTFITTING PHASE 1: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
