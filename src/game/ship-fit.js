/**
 * Lightweight Power / Mass / Thermal Budget & Stat Resolver (Phase 1 — #441).
 *
 * Pure deterministic calculations: no THREE, no DOM, no ctx writes.
 * Computed stats are NEVER persisted on save blobs — always derived from
 * SHIP_CLASSES + HULL_SOCKETS + FACTION_AFFINITIES + MODULE_CATALOG + row.fit.
 */

import { SHIP_CLASSES, HEAT, POWER, DEFENSE, U, cargoHoldFor, subsystemStatus } from './state.js';
import {
  HULL_SOCKETS,
  CORE_SLOT_IDS,
  getHullLayout,
  getFactionAffinity,
  buildStockFit,
} from './hull-sockets.js';
import {
  MODULE_CATALOG,
  getModule,
  canFitModule,
} from './modules.js';
import { canSeat, maxTurretCount, healMissileAmmo } from './weapon-fit.js';

const STOCK_MASS_CACHE = Object.create(null);

const MOUNT_STRIP_ORDER = Object.freeze({
  utility: 0,
  turret: 1,
  ordnance: 2,
  flex: 3,
  fixed: 4,
});

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function r1(n) {
  return Math.round(n * 10) / 10;
}

function r2(n) {
  return Math.round(n * 100) / 100;
}

function r4(n) {
  return Math.round(n * 10000) / 10000;
}

/** Default weapon fire group (1–5) for a hardpoint module, or null for turrets. */
export function defaultFireGroupFor(mod) {
  if (!mod || mod.category === 'turret') return null;
  if (Number.isInteger(mod.defaultGroup) && mod.defaultGroup >= 1 && mod.defaultGroup <= 5) {
    return mod.defaultGroup;
  }
  return 1;
}

/**
 * Baseline mass of a neutral stock T1 fit for classKey (0 cargo).
 * Calibrates optMass so every stock hull starts at massRatio === 1.0.
 */
export function stockTotalMass(classKey) {
  const layout = getHullLayout(classKey) ?? HULL_SOCKETS.light;
  const key = layout.classKey;
  if (Object.hasOwn(STOCK_MASS_CACHE, key)) return STOCK_MASS_CACHE[key];
  let mass = layout.dryMass;
  for (const slotId of layout.slotOrder) {
    if (!Object.hasOwn(layout.stockFit, slotId)) continue;
    const mod = getModule(layout.stockFit[slotId].mod);
    if (mod && Number.isFinite(mod.mass)) mass += mod.mass;
  }
  const rounded = r2(mass);
  STOCK_MASS_CACHE[key] = rounded;
  return rounded;
}

function effectiveCoreMod(layout, fit, coreId) {
  const entry = isObj(fit) && Object.hasOwn(fit, coreId) ? fit[coreId] : null;
  if (entry && typeof entry.mod === 'string' && canFitModule(layout.classKey, coreId, entry.mod)) {
    return getModule(entry.mod);
  }
  return getModule(layout.stockFit[coreId].mod);
}

function computePowerSnapshot(layout, faction, fit) {
  const affinity = getFactionAffinity(faction);
  const reactor = effectiveCoreMod(layout, fit, 'core_reactor');
  const reactorMW = r1(
    (reactor?.reactorMW ?? 28)
    * (layout.reactorMult ?? 1)
    * (affinity?.mods?.reactorMult ?? 1),
  );
  let usedMW = 0;
  for (const slotId of layout.slotOrder) {
    if (slotId === 'core_reactor') continue;
    const slot = layout.slots[slotId];
    let mod = null;
    if (slot.layer === 'core') {
      mod = effectiveCoreMod(layout, fit, slotId);
    } else if (isObj(fit) && Object.hasOwn(fit, slotId)) {
      const entry = fit[slotId];
      if (isObj(entry) && typeof entry.mod === 'string' && canFitModule(layout.classKey, slotId, entry.mod)) {
        mod = getModule(entry.mod);
      }
    }
    if (mod && Number.isFinite(mod.powerMW)) usedMW += mod.powerMW;
  }
  usedMW = r1(usedMW);
  return { reactorMW, usedMW, powerOk: usedMW <= reactorMW + 1e-6 };
}

/**
 * Strip lowest-priority non-core power-drawing modules from a mutable `fit`
 * until `usedMW <= reactorMW`. Appends removed module IDs to `overflowOut`
 * (when provided) so callers can deposit them safely into the Magical Locker.
 */
export function stripOverloadedFit(classKey, faction, fit, overflowOut = null) {
  const layout = getHullLayout(classKey) ?? HULL_SOCKETS.light;
  const stripped = [];
  if (!isObj(fit)) return stripped;

  let pwr = computePowerSnapshot(layout, faction, fit);
  if (pwr.powerOk) return stripped;

  // Build strip candidate queue: power-drawing internals (reverse order),
  // then power-drawing hardpoints (utility -> turret -> ordnance -> flex -> fixed, reverse slot order).
  const intCandidates = [];
  for (let i = layout.internals.length - 1; i >= 0; i--) {
    intCandidates.push(layout.internals[i].id);
  }
  const hpCandidates = layout.hardpoints
    .map((slot, idx) => ({ id: slot.id, rank: MOUNT_STRIP_ORDER[slot.mountType] ?? 9, idx }))
    .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : b.idx - a.idx))
    .map((x) => x.id);

  const queue = [...intCandidates, ...hpCandidates];
  for (const slotId of queue) {
    if (pwr.powerOk) break;
    if (!Object.hasOwn(fit, slotId)) continue;
    const entry = fit[slotId];
    const mod = isObj(entry) ? getModule(entry.mod) : null;
    if (!mod || !(mod.powerMW > 0)) continue;
    delete fit[slotId];
    stripped.push(mod.id);
    if (Array.isArray(overflowOut)) overflowOut.push(mod.id);
    pwr = computePowerSnapshot(layout, faction, fit);
  }
  return stripped;
}

/**
 * Compute ammo capacity multiplier from fitted `int_ammo` internal bays.
 */
export function ammoMultForFit(classKey, fit) {
  const layout = getHullLayout(classKey) ?? HULL_SOCKETS.light;
  let bonus = 0;
  if (isObj(fit)) {
    for (const bay of layout.internals) {
      if (!Object.hasOwn(fit, bay.id)) continue;
      const mod = getModule(fit[bay.id]?.mod);
      if (mod && Number.isFinite(mod.ammoBonus)) bonus += mod.ammoBonus;
    }
  }
  return r2(1 + bonus);
}

/** Effective max ammo for a module given an ammo multiplier. */
export function effectiveAmmoMax(mod, ammoMult = 1) {
  if (!mod || !Number.isInteger(mod.ammoMax) || mod.ammoMax <= 0) return 0;
  return Math.max(1, Math.round(mod.ammoMax * (Number.isFinite(ammoMult) && ammoMult > 0 ? ammoMult : 1)));
}

/**
 * Strictly sanitize a raw `fit` map into a fresh JSON-plain object containing
 * only valid HULL_SOCKETS[classKey] keys and legal MODULE_CATALOG entries.
 * Repairs missing/invalid cores to stock T1 and strips over-MW non-core modules.
 */
export function sanitizeFit(classKey, rawFit, opts = {}) {
  const layout = getHullLayout(classKey) ?? HULL_SOCKETS.light;
  const out = {};
  const rawAmmo = Object.create(null);

  if (isObj(rawFit)) {
    for (const slotId of layout.slotOrder) {
      if (!Object.hasOwn(rawFit, slotId)) continue;
      const entry = rawFit[slotId];
      if (!isObj(entry)) continue;
      const modId = Object.hasOwn(entry, 'mod') ? entry.mod : undefined;
      if (typeof modId !== 'string' || !canFitModule(layout.classKey, slotId, modId)) continue;
      const mod = getModule(modId);
      const slot = layout.slots[slotId];
      const clean = { mod: mod.id };
      if (slot.layer === 'hardpoint') {
        if (mod.category !== 'turret') {
          const g = Object.hasOwn(entry, 'group') ? entry.group : undefined;
          clean.group = (Number.isInteger(g) && g >= 1 && g <= 5) ? g : defaultFireGroupFor(mod);
        }
        if (Number.isInteger(mod.ammoMax) && mod.ammoMax > 0) {
          const a = Object.hasOwn(entry, 'ammo') ? entry.ammo : undefined;
          rawAmmo[slotId] = (Number.isInteger(a) && a >= 0) ? a : 0;
        }
      }
      out[slotId] = clean;
    }
  }

  // Always guarantee all 4 core sockets are populated.
  for (const coreId of CORE_SLOT_IDS) {
    if (!Object.hasOwn(out, coreId)) {
      out[coreId] = { mod: layout.stockFit[coreId].mod };
    }
  }

  // Fail closed on tampered over-MW fits by stripping lowest-priority non-core modules.
  stripOverloadedFit(layout.classKey, opts.faction, out, opts.overflow);

  // Clamp ammo on surviving ammo-fed hardpoints against final ammoMult.
  const mult = ammoMultForFit(layout.classKey, out);
  for (const hp of layout.hardpoints) {
    if (!Object.hasOwn(out, hp.id)) continue;
    const mod = getModule(out[hp.id].mod);
    if (mod && Number.isInteger(mod.ammoMax) && mod.ammoMax > 0) {
      const cap = effectiveAmmoMax(mod, mult);
      const have = Object.hasOwn(rawAmmo, hp.id) ? rawAmmo[hp.id] : 0;
      out[hp.id].ammo = Math.min(have, cap);
    }
  }

  return out;
}

function sumCargoUnits(cargo) {
  if (!Array.isArray(cargo)) return 0;
  let total = 0;
  for (const item of cargo) {
    if (item && Number.isFinite(item.units) && item.units > 0) total += item.units;
  }
  return total;
}

function deriveRoleTags(layout, stats, counts) {
  const tags = [];
  if (stats.miningTier > 0 && (counts.combatGuns >= 2 || counts.turrets >= 1 || counts.ordnance >= 1)) {
    tags.push('Armed Miner');
  } else if (stats.miningTier > 0 && stats.refineryMult > 1) {
    tags.push('Industrial Miner');
  } else if (stats.miningTier > 0) {
    tags.push('Miner');
  }

  if (stats.concealed && (stats.cargoCapacity >= 40 || stats.suspicionMult < 0.85)) {
    tags.push('Blockade Runner');
  } else if (stats.concealed) {
    tags.push('Q-Ship');
  }

  if (stats.brigCapacity > 0 || (counts.disruptor > 0 && counts.ordnance > 0)) {
    tags.push('Bounty Hunter');
  }

  if (stats.suspicionMult <= 0.72 && stats.enemyLockMult <= 0.85) {
    tags.push('Stealth Surveyor');
  } else if (stats.scannerTier >= 3 && stats.scoopRangeMult > 1) {
    tags.push('Deep Surveyor');
  }

  if (stats.passengerSeats >= 8) {
    tags.push('Passenger Liner');
  }

  if (layout.classKey === 'freighter' && stats.cargoCapacity >= 120) {
    tags.push('Heavy Hauler');
  } else if ((layout.classKey === 'ace' || layout.classKey === 'cutter') && stats.speedMult >= 1.05 && counts.combatGuns >= 2) {
    tags.push('Interceptor');
  } else if (layout.classKey === 'frigate') {
    tags.push('Capital Gunship');
  } else if (counts.turrets >= 2 && stats.hullMax >= 180) {
    tags.push('Escort Gunship');
  } else if (counts.combatGuns >= 2 && counts.ordnance >= 1) {
    tags.push('Strike Fighter');
  }

  if (tags.length === 0) {
    tags.push(layout.classKey === 'light' ? 'Generalist' : 'Multi-Role');
  }
  return tags.slice(0, 3);
}

/**
 * Pure deterministic stat/budget resolver for a hangar row.
 * Never mutates `row`; never persists output on saves.
 */
export function resolveShipFit(row, opts = {}) {
  const rawClass = isObj(row) ? row.classKey : 'light';
  const layout = getHullLayout(rawClass) ?? HULL_SOCKETS.light;
  const classKey = layout.classKey;
  const cls = SHIP_CLASSES[classKey] ?? SHIP_CLASSES.light;
  const faction = isObj(row) && typeof row.faction === 'string' ? row.faction : 'independent';
  const affinity = getFactionAffinity(faction);
  const am = affinity?.mods ?? {};

  const fit = isObj(row?.fit) ? row.fit : layout.stockFit;

  // Core modules (always fallback to stock T1 core if missing/invalid).
  const reactor = effectiveCoreMod(layout, fit, 'core_reactor');
  const drives = effectiveCoreMod(layout, fit, 'core_drives');
  const shields = effectiveCoreMod(layout, fit, 'core_shields');
  const sensors = effectiveCoreMod(layout, fit, 'core_sensors');

  // Accumulators
  let usedMW = (drives?.powerMW ?? 0) + (shields?.powerMW ?? 0) + (sensors?.powerMW ?? 0);
  let modulesMass = (reactor?.mass ?? 0) + (drives?.mass ?? 0) + (shields?.mass ?? 0) + (sensors?.mass ?? 0);

  let holdBonus = 0;
  let hiddenCargoCapacity = 0;
  let concealed = false;
  let smugglerBluffBonus = 0;
  let masksContraband = false;
  let masksHotCargo = false;

  let hullBonus = 0;
  let subsysBleedResist = 0;
  let subsysHpBonus = 0;

  let shieldBonus = 0;
  let shieldRegenBonus = 0;
  let shieldDelayMult = 1.0;

  let heatMaxBonus = 0;
  let coolPerSecBonus = 0;
  let overheatUnlockFrac = 0.40;

  let repairHullPerSec = 0;
  let repairSubsysPerSec = 0;
  let repairCalmDelay = 10;
  let repairUnderFire = false;

  let miningRateBonus = 0;
  let refineryRareBonus = 0;

  let stealthLockMult = 1.0;
  let stealthSuspMult = 1.0;
  let stealthSlowerAggro = false;
  let stealthLockBreak = false;

  let passengerSeats = 0;
  let passengerBonus = 0;
  let brigCapacity = 0;
  let brigBonus = 0;
  let brigStandingBonus = 0;

  let chaffMax = 0;
  let chaffSpoof = 0;
  let chaffAntiHeavy = false;

  let ammoBonus = 0;
  let kineticRofBonus = 0;
  let hasAutomine = false;

  const internalMassMult = am.internalMassMult ?? 1.0;
  const heavyArmorMassMult = drives?.heavyArmorMassMult ?? 1.0;

  // Internal bays pass
  for (const bay of layout.internals) {
    if (!Object.hasOwn(fit, bay.id)) continue;
    const entry = fit[bay.id];
    if (!isObj(entry) || !canFitModule(classKey, bay.id, entry.mod)) continue;
    const mod = getModule(entry.mod);
    if (!mod) continue;

    usedMW += mod.powerMW ?? 0;
    let m = (mod.mass ?? 0) * internalMassMult;
    if (mod.familyKey === 'int_armor') m *= heavyArmorMassMult;
    modulesMass += m;

    if (mod.holdBonus) holdBonus += mod.holdBonus;
    if (mod.concealed) {
      concealed = true;
      hiddenCargoCapacity += mod.holdBonus ?? 0;
      smugglerBluffBonus += mod.bluffBonus ?? 0;
      if (mod.masksContraband) masksContraband = true;
      if (mod.masksHotCargo) masksHotCargo = true;
    }
    if (mod.hullBonus) hullBonus += mod.hullBonus;
    if (mod.subsysBleedResist) subsysBleedResist += mod.subsysBleedResist;
    if (mod.subsysHpBonus) subsysHpBonus += mod.subsysHpBonus;

    if (mod.shieldBonus) shieldBonus += mod.shieldBonus;
    if (mod.regenBonus) shieldRegenBonus += mod.regenBonus;
    if (mod.shieldDelayMult && mod.shieldDelayMult < 1) shieldDelayMult *= mod.shieldDelayMult;

    if (mod.heatMaxBonus) heatMaxBonus += mod.heatMaxBonus;
    if (mod.coolPerSecBonus) coolPerSecBonus += mod.coolPerSecBonus;
    if (mod.overheatUnlockFrac && mod.overheatUnlockFrac < overheatUnlockFrac) {
      overheatUnlockFrac = mod.overheatUnlockFrac;
    }

    if (mod.repairHullPerSec) {
      repairHullPerSec += mod.repairHullPerSec;
      repairSubsysPerSec += mod.repairSubsysPerSec ?? 0;
      if (mod.repairCalmDelay < repairCalmDelay) repairCalmDelay = mod.repairCalmDelay;
      if (mod.repairUnderFire) repairUnderFire = true;
    }

    if (mod.miningRateBonus) miningRateBonus += mod.miningRateBonus;
    if (mod.rareOreBonus) refineryRareBonus += mod.rareOreBonus;

    if (mod.lockRangeMult && mod.lockRangeMult < 1) stealthLockMult *= mod.lockRangeMult;
    if (mod.suspicionMult && mod.suspicionMult < 1) stealthSuspMult *= mod.suspicionMult;
    if (mod.slowerAggro) stealthSlowerAggro = true;
    if (mod.lockBreak) stealthLockBreak = true;

    if (mod.seatsBonus) passengerSeats += mod.seatsBonus;
    if (mod.fareBonus) passengerBonus += mod.fareBonus;
    if (mod.brigCapacity) brigCapacity += mod.brigCapacity;
    if (mod.handoverBonus) brigBonus += mod.handoverBonus;
    if (mod.standingBonus && mod.standingBonus > brigStandingBonus) brigStandingBonus = mod.standingBonus;

    if (mod.chaffCharges) {
      chaffMax += mod.chaffCharges;
      if (mod.spoofChance > chaffSpoof) chaffSpoof = mod.spoofChance;
      if (mod.antiHeavy) chaffAntiHeavy = true;
    }

    if (mod.ammoBonus) ammoBonus += mod.ammoBonus;
    if (mod.rofBonus) kineticRofBonus += mod.rofBonus;
    if (mod.hasAutomine === true) hasAutomine = true;
  }

  const ammoMult = r2(1 + ammoBonus);
  const kineticRofMult = r2(1 + kineticRofBonus);

  // External hardpoints pass
  const fireGroups = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  const turrets = [];
  let miningTier = 0;
  let miningExtractPerSec = 0;
  let miningRange = 0;
  let scoopRangeBonus = 0;
  let tractorPullSpeed = 0;
  let tractorCombatGrab = false;
  let dpsEstimate = 0;
  const counts = { combatGuns: 0, turrets: 0, ordnance: 0, disruptor: 0 };

  for (const hp of layout.hardpoints) {
    if (!Object.hasOwn(fit, hp.id)) continue;
    const entry = fit[hp.id];
    if (!isObj(entry) || !canFitModule(classKey, hp.id, entry.mod)) continue;
    const mod = getModule(entry.mod);
    if (!mod) continue;

    usedMW += mod.powerMW ?? 0;
    modulesMass += mod.mass ?? 0;

    if (mod.hardness && mod.hardness > miningTier) miningTier = mod.hardness;
    if (mod.extractPerSec && mod.extractPerSec > miningExtractPerSec) miningExtractPerSec = mod.extractPerSec;
    if (mod.familyKey === 'mining_laser' && mod.range && mod.range > miningRange) miningRange = mod.range;
    if (mod.scoopRangeBonus) scoopRangeBonus += mod.scoopRangeBonus;
    if (mod.pullSpeed && mod.pullSpeed > tractorPullSpeed) tractorPullSpeed = mod.pullSpeed;
    if (mod.combatGrab) tractorCombatGrab = true;

    const rofFactor = (mod.family === 'kinetic' || mod.family === 'rail' || mod.family === 'flak'
      || mod.family === 'missile' || mod.family === 'torpedo' || mod.family === 'swarm')
      ? kineticRofMult
      : 1.0;
    const salvo = mod.salvoCount ?? 1;
    const shotDps = (mod.damage ?? 0) * salvo * (mod.rof ?? 0) * rofFactor;

    const ammoCap = effectiveAmmoMax(mod, ammoMult);
    const ammoVal = ammoCap > 0
      ? (Number.isInteger(entry.ammo) && entry.ammo >= 0 ? Math.min(entry.ammo, ammoCap) : ammoCap)
      : undefined;

    if (mod.category === 'turret') {
      counts.turrets++;
      turrets.push({
        slotId: hp.id,
        modId: mod.id,
        family: mod.family,
        facing: hp.facing,
        ammo: ammoVal,
        ammoMax: ammoCap > 0 ? ammoCap : undefined,
      });
      if (mod.family !== 'turret_util') dpsEstimate += shotDps;
    } else {
      const g = (Number.isInteger(entry.group) && entry.group >= 1 && entry.group <= 5)
        ? entry.group
        : (defaultFireGroupFor(mod) ?? 1);
      fireGroups[g].push({
        slotId: hp.id,
        modId: mod.id,
        family: mod.family,
        facing: hp.facing,
        ammo: ammoVal,
        ammoMax: ammoCap > 0 ? ammoCap : undefined,
      });
      if (mod.weaponKind === 'ordnance') counts.ordnance++;
      if (mod.family === 'disruptor' || mod.family === 'emp') counts.disruptor++;
      if (mod.weaponKind === 'fixed') counts.combatGuns++;
      if (mod.family !== 'mining' && mod.family !== 'tractor') dpsEstimate += shotDps;
    }
  }

  // Power calculations
  const reactorMW = r1(
    (reactor?.reactorMW ?? 28)
    * (layout.reactorMult ?? 1)
    * (am.reactorMult ?? 1),
  );
  usedMW = r1(usedMW);
  const spareMW = Math.max(0, r1(reactorMW - usedMW));
  const powerOk = usedMW <= reactorMW + 1e-6;
  const spareFrac = reactorMW > 0 ? clamp((reactorMW - usedMW) / reactorMW, 0, 0.40) : 0;
  const powerMax = reactor?.powerMax ?? POWER.max;
  const basePowerRegen = reactor?.powerRegen ?? POWER.regenPerSec;
  const powerRegen = r2(basePowerRegen * (1 + spareFrac * 0.65) * (am.powerRegenMult ?? 1));

  // Mass & bounded flight envelope
  const dryMass = layout.dryMass;
  const cargoUnits = Number.isFinite(opts.cargoUnits) && opts.cargoUnits >= 0
    ? opts.cargoUnits
    : sumCargoUnits(row?.cargo);
  const cargoMass = r2(Math.min(cargoUnits * 0.12, 0.15 * dryMass));
  const totalMass = r2(dryMass + modulesMass + cargoMass);

  const baseOpt = stockTotalMass(classKey);
  const stockDrive = getModule(layout.stockFit.core_drives.mod);
  const driveOptScale = (drives?.optMass && stockDrive?.optMass)
    ? (drives.optMass / stockDrive.optMass)
    : 1.0;
  const optMass = r2(baseOpt * driveOptScale);

  const massRatio = r4(clamp(optMass > 0 ? totalMass / optMass : 1.0, 0.55, 1.65));
  const driveCruiseMult = r4((drives?.cruiseMult ?? 1.0) * (am.cruiseMult ?? 1.0));
  const driveTurnMult = r4((drives?.turnMult ?? 1.0) * (am.turnMult ?? 1.0));
  const speedMult = r4(clamp(1 / (0.65 + 0.35 * massRatio), 0.78, 1.22) * driveCruiseMult);
  const turnMult = r4(clamp(1 / (0.60 + 0.40 * massRatio), 0.75, 1.25) * driveTurnMult);
  const stopMult = r4(clamp(0.65 + 0.35 * massRatio, 0.80, 1.30));
  const burnDrainMult = r4((drives?.burnDrainMult ?? 1.0) * (am.burnDrainMult ?? 1.0));

  // Thermal
  const heatMax = HEAT.max + heatMaxBonus;
  const coolPerSec = r2((HEAT.coolPerSec + coolPerSecBonus) * (am.coolMult ?? 1.0));
  const overheatUnlockAt = Math.round(heatMax * overheatUnlockFrac);
  const heatGenMult = reactor?.heatGenMult ?? 1.0;
  const beamHeatMult = am.beamHeatMult ?? 1.0;

  // Defense
  const hullMax = Math.round((cls.hull + hullBonus) * (am.hullMult ?? 1.0));
  const totalShield = Math.round(cls.shield * (shields?.shieldMult ?? 1.0)) + shieldBonus;
  const screenFraction = shields?.screenFraction ?? DEFENSE.screenFraction;
  const screenMax = Math.round(totalShield * screenFraction);
  const shellMax = Math.round((totalShield - screenMax) * (am.shellMult ?? 1.0));
  const subsysHpMult = r2(1 + subsysHpBonus);
  const engineMax = Math.round(cls.engine * (1 + subsysHpBonus));
  const weaponsMax = engineMax;
  const shieldsMax = engineMax;
  const sensorsMax = engineMax;
  const shieldRegenMult = r2((shields?.regenMult ?? 1.0) * (1 + shieldRegenBonus) * (am.screenRegenMult ?? 1.0));
  const screenDelay = r2((shields?.screenDelay ?? DEFENSE.screenRechargeDelay) * shieldDelayMult);
  const shellDelay = r2((shields?.shellDelay ?? DEFENSE.shellRechargeDelay) * (am.shieldRebootMult ?? 1.0) * shieldDelayMult);

  // Cargo & utility
  const baseHold = Math.round(layout.baseHold * (am.baseHoldMult ?? 1.0));
  const cargoCapacity = baseHold + holdBonus;
  const scannerTier = sensors?.scannerTier ?? 0;
  const lockRangeMult = r2(sensors?.lockRangeMult ?? 1.0);
  const suspicionMult = r4((sensors?.suspicionMult ?? 1.0) * stealthSuspMult * (am.suspicionMult ?? 1.0));
  const enemyLockMult = r4(stealthLockMult);
  const scoopRangeMult = r2(1 + scoopRangeBonus);
  const refineryMult = r2(1 + miningRateBonus);

  const stats = {
    classKey,
    faction,
    affinity: affinity ? { label: affinity.label, summary: affinity.summary } : null,
    // Power
    reactorMW,
    usedMW,
    spareMW,
    powerOk,
    powerMax,
    basePowerRegen,
    powerRegen,
    spareFrac: r4(spareFrac),
    // Mass & Flight
    dryMass,
    modulesMass: r2(modulesMass),
    cargoMass,
    totalMass,
    optMass,
    massRatio,
    speedMult,
    turnMult,
    stopMult,
    driveCruiseMult,
    driveTurnMult,
    burnDrainMult,
    // Thermal
    heatMax,
    coolPerSec,
    overheatUnlockAt,
    overheatUnlockFrac,
    heatGenMult,
    beamHeatMult,
    // Defense
    hullMax,
    screenMax,
    shellMax,
    shieldMax: screenMax + shellMax,
    engineMax,
    weaponsMax,
    shieldsMax,
    sensorsMax,
    subsysHpMult,
    subsysBleedResist: r2(clamp(subsysBleedResist, 0, 0.75)),
    shieldRegenMult,
    screenDelay,
    shellDelay,
    // Utility & Cargo
    baseHold,
    cargoCapacity,
    hiddenCargoCapacity,
    scannerTier,
    lockRangeMult,
    landmarkPing: sensors?.landmarkPing === true,
    readsSubsystems: sensors?.readsSubsystems === true,
    miningTier,
    miningRange,
    miningExtractPerSec: r2(miningExtractPerSec * refineryMult),
    concealed,
    smugglerBluffBonus: r2(smugglerBluffBonus),
    masksContraband,
    masksHotCargo,
    suspicionMult,
    sensorSuspMult: r4(sensors?.suspicionMult ?? 1.0),
    stealthSuspMult: r4(stealthSuspMult * (am.suspicionMult ?? 1.0)),
    stealthSlowerAggro,
    stealthLockBreak,
    enemyLockMult,
    scoopRangeMult,
    tractorPullSpeed,
    tractorCombatGrab,
    refineryMult,
    refineryRareBonus: r2(refineryRareBonus),
    passengerSeats,
    passengerBonus: r2(passengerBonus),
    brigCapacity,
    brigBonus: r2(brigBonus),
    brigStandingBonus,
    fieldRepair: {
      hullPerSec: r1(repairHullPerSec),
      subsysPerSec: r1(repairSubsysPerSec),
      calmDelay: repairCalmDelay,
      underFire: repairUnderFire,
    },
    chaffMax,
    chaffSpoof: r2(chaffSpoof),
    chaffAntiHeavy,
    ammoMult,
    kineticRofMult,
    hasAutomine,
    // Weapons & Role
    fireGroups,
    turrets,
    dpsEstimate: r1(dpsEstimate),
    roleTags: [],
  };

  stats.roleTags = deriveRoleTags(layout, stats, counts);
  return stats;
}

/** Pure before/after spec diff helper for Drydock previews (Phase 2). */
export function diffShipFits(beforeRow, afterRow, opts = {}) {
  const before = resolveShipFit(beforeRow, opts);
  const after = resolveShipFit(afterRow, opts);
  const numericKeys = [
    'reactorMW', 'usedMW', 'spareMW', 'powerMax', 'powerRegen',
    'totalMass', 'optMass', 'massRatio', 'speedMult', 'turnMult', 'stopMult',
    'heatMax', 'coolPerSec', 'hullMax', 'screenMax', 'shellMax', 'shieldMax',
    'cargoCapacity', 'scannerTier', 'miningTier', 'scoopRangeMult',
    'refineryMult', 'passengerSeats', 'brigCapacity', 'chaffMax', 'ammoMult',
    'dpsEstimate',
  ];
  const delta = {};
  for (const k of numericKeys) {
    delta[k] = r4((after[k] ?? 0) - (before[k] ?? 0));
  }
  return { before, after, delta };
}

/**
 * Derive legacy flat compatibility mirrors from a row's sanitized `fit`.
 * Keeps existing combat/HUD/hail/mining readers working seamlessly in Phase 1.
 */
export function deriveLegacyMirrors(row, resolvedInput = null) {
  const layout = getHullLayout(row?.classKey) ?? HULL_SOCKETS.light;
  const classKey = layout.classKey;
  const resolved = resolvedInput ?? resolveShipFit(row);
  const fit = isObj(row?.fit) ? row.fit : layout.stockFit;

  const scanner = Math.max(0, Math.min(2, resolved.scannerTier | 0));

  let miningLaser = 0;
  let hasMissile = false;
  let missileAmmoRaw = 0;
  let turretCount = 0;

  for (const hp of layout.hardpoints) {
    if (!Object.hasOwn(fit, hp.id)) continue;
    const entry = fit[hp.id];
    const mod = isObj(entry) ? getModule(entry.mod) : null;
    if (!mod) continue;

    if (mod.familyKey === 'mining_laser' && Number.isInteger(mod.miningIndex)) {
      if (mod.miningIndex > miningLaser) miningLaser = mod.miningIndex;
    }
    if (mod.family === 'missile' && !hasMissile) {
      hasMissile = true;
      missileAmmoRaw = Number.isInteger(entry.ammo) ? entry.ammo : 0;
    }
    if (mod.category === 'turret') {
      turretCount++;
    }
  }

  const launcher = (hasMissile && canSeat(classKey, 'missile')) ? 'dart' : '';
  const missileAmmo = launcher ? healMissileAmmo(launcher, missileAmmoRaw) : 0;

  const maxTur = maxTurretCount(classKey);
  const clampedTur = Math.min(turretCount, maxTur);
  const turret = clampedTur >= 2 ? 'auto2' : clampedTur === 1 ? 'auto' : '';

  return {
    scanner,
    miningLaser: Math.max(0, Math.min(3, miningLaser)),
    concealedMounts: resolved.concealed === true,
    launcher,
    missileAmmo,
    turret,
    cargoCapacity: resolved.cargoCapacity,
  };
}

function nextCargoRackTier(modId) {
  const m = /^int_cargo_([sml])([1-3])$/.exec(modId);
  if (!m) return null;
  const next = `int_cargo_${m[1]}${Number(m[2]) + 1}`;
  return Object.hasOwn(MODULE_CATALOG, next) ? next : null;
}

/**
 * Reconstruct a legal, power-valid v3 `fit` from a legacy v1/v2 hangar row's
 * flat fields (`scanner`, `miningLaser`, `concealedMounts`, `cargoCapacity`,
 * `launcher`, `missileAmmo`, `turret`) with zero data loss.
 * Any displaced stock module is pushed onto `overflowOut` (if provided).
 */
export function buildFitFromLegacyRow(row, overflowOut = null) {
  const layout = getHullLayout(row?.classKey) ?? HULL_SOCKETS.light;
  const classKey = layout.classKey;
  const sz = layout.coreSize.toLowerCase();
  const fit = buildStockFit(classKey);

  // 1. Scanner (Wolfeye Mk I / Mk II)
  const scanner = Number.isInteger(row?.scanner) ? row.scanner : 0;
  if (scanner === 1) fit.core_sensors = { mod: `core_sensors_${sz}2a` };
  else if (scanner >= 2) fit.core_sensors = { mod: `core_sensors_${sz}2b` };

  // 2. Turrets ('auto' -> 1, 'auto2' -> 2)
  const wantTurrets = row?.turret === 'auto2' ? 2 : row?.turret === 'auto' ? 1 : 0;
  if (wantTurrets > 0) {
    let seated = 0;
    for (const hp of layout.hardpoints) {
      if (seated >= wantTurrets) break;
      if (hp.mountType !== 'turret') continue;
      if (!canFitModule(classKey, hp.id, 'turret_energy_s2')) continue;
      fit[hp.id] = { mod: 'turret_energy_s2' };
      seated++;
    }
  }

  // 3. Dart Rack launcher + parked ammo
  const wantLauncher = row?.launcher === 'dart' && canSeat(classKey, 'missile');
  if (wantLauncher) {
    const ammo = healMissileAmmo('dart', row?.missileAmmo);
    // Prefer ordnance slots first (empty before occupied), then flex slots (empty before occupied).
    const ordSlots = layout.hardpoints.filter((h) => h.mountType === 'ordnance');
    const flexSlots = layout.hardpoints.filter((h) => h.mountType === 'flex');
    const target = ordSlots.find((h) => !Object.hasOwn(fit, h.id))
      ?? ordSlots[0]
      ?? flexSlots.find((h) => !Object.hasOwn(fit, h.id))
      ?? flexSlots[0];
    if (target) {
      const dartId = target.size === 'S' ? 'dart_rack_s2' : 'dart_rack_m2';
      if (canFitModule(classKey, target.id, dartId)) {
        if (Object.hasOwn(fit, target.id) && Array.isArray(overflowOut)) {
          overflowOut.push(fit[target.id].mod);
        }
        fit[target.id] = { mod: dartId, group: 4, ammo };
      }
    }
  }

  // 4. Mining Laser ladder (0=Mk I, 1=Mk II, 2=Mk III, 3=Mk IV)
  const miningIdx = Number.isInteger(row?.miningLaser) && row.miningLaser >= 1 && row.miningLaser <= 3
    ? row.miningLaser
    : 0;
  if (miningIdx > 0) {
    const targetMod = `mining_laser_s${miningIdx + 1}`;
    const existingMiningSlot = layout.hardpoints.find((h) => {
      const e = Object.hasOwn(fit, h.id) ? fit[h.id] : null;
      return e && e.mod.startsWith('mining_laser_');
    });
    if (existingMiningSlot) {
      fit[existingMiningSlot.id] = { mod: targetMod, group: 3 };
    } else {
      // Find an empty compatible hardpoint first (e.g. cutter.hp_nose, frigate.hp_ord_r).
      const emptyCompat = layout.hardpoints.find(
        (h) => !Object.hasOwn(fit, h.id) && canFitModule(classKey, h.id, targetMod),
      );
      if (emptyCompat) {
        fit[emptyCompat.id] = { mod: targetMod, group: 3 };
      } else {
        // On a maxed heavy carrying both Dart Rack (hp_belly) and Deepcore Mk IV,
        // seat the mining head on hp_fore_r and preserve the displaced disruptor in locker.
        const fallbackSlot = layout.hardpoints.find(
          (h) => h.id === 'hp_fore_r' && canFitModule(classKey, h.id, targetMod),
        ) ?? layout.hardpoints.find(
          (h) => h.mountType !== 'ordnance' && canFitModule(classKey, h.id, targetMod),
        );
        if (fallbackSlot) {
          if (Object.hasOwn(fit, fallbackSlot.id) && Array.isArray(overflowOut)) {
            overflowOut.push(fit[fallbackSlot.id].mod);
          }
          fit[fallbackSlot.id] = { mod: targetMod, group: 3 };
        }
      }
    }
  }

  // 5. Concealed mounts (int_smuggler_s1)
  const wantConcealed = row?.concealedMounts === true;
  if (wantConcealed) {
    const emptySmall = layout.internals.find((b) => b.size === 'S' && !Object.hasOwn(fit, b.id));
    const emptyAny = emptySmall ?? layout.internals.find((b) => !Object.hasOwn(fit, b.id));
    if (emptyAny) {
      fit[emptyAny.id] = { mod: 'int_smuggler_s1' };
    }
  }

  // 6. Extra cargo racks matching row.cargoCapacity
  const targetCap = (typeof row?.cargoCapacity === 'number' && Number.isFinite(row.cargoCapacity) && row.cargoCapacity > 0)
    ? Math.round(row.cargoCapacity)
    : cargoHoldFor(classKey);

  // Special exact-fit calibration for light hulls with concealed mounts (2 small bays total):
  //   base 10 + int_cargo_s2 (+14) + int_smuggler_s1 (+6) = 30 exact
  //   base 10 + int_cargo_s4 (+24) + int_smuggler_s1 (+6) = 40 exact
  if (classKey === 'light' && wantConcealed && targetCap >= 30) {
    if (targetCap === 30) fit.int_s1 = { mod: 'int_cargo_s2' };
    else if (targetCap >= 40) fit.int_s1 = { mod: 'int_cargo_s4' };
  }

  let curCap = resolveShipFit({ classKey, faction: row?.faction, fit }).cargoCapacity;
  if (curCap < targetCap) {
    // First fill empty bays cleanly from largest fitting step down.
    const steps = [
      { need: 40, size: 'L', mod: 'int_cargo_l1' },
      { need: 20, size: 'M', mod: 'int_cargo_m1' },
      { need: 10, size: 'S', mod: 'int_cargo_s1' },
    ];
    for (const st of steps) {
      while (targetCap - curCap >= st.need) {
        const bay = layout.internals.find((b) => b.size === st.size && !Object.hasOwn(fit, b.id));
        if (!bay) break;
        fit[bay.id] = { mod: st.mod };
        curCap = resolveShipFit({ classKey, faction: row?.faction, fit }).cargoCapacity;
      }
    }
    // Any remaining delta (e.g. +10 when only an M/L bay is empty, or bays full):
    // seat small racks in empty bays, then upgrade existing cargo racks tier-by-tier.
    while (curCap < targetCap) {
      const emptyBay = layout.internals.find((b) => !Object.hasOwn(fit, b.id));
      if (emptyBay) {
        fit[emptyBay.id] = { mod: 'int_cargo_s1' };
        curCap = resolveShipFit({ classKey, faction: row?.faction, fit }).cargoCapacity;
        continue;
      }
      let upgraded = false;
      for (const bay of layout.internals) {
        if (!Object.hasOwn(fit, bay.id)) continue;
        const nextId = nextCargoRackTier(fit[bay.id].mod);
        if (nextId && canFitModule(classKey, bay.id, nextId)) {
          fit[bay.id] = { mod: nextId };
          upgraded = true;
          curCap = resolveShipFit({ classKey, faction: row?.faction, fit }).cargoCapacity;
          if (curCap >= targetCap) break;
        }
      }
      if (!upgraded) break;
    }
  }

  // 7. If legitimate migrated v2 gear exceeds stock T1 reactor (e.g. maxed v2 ace),
  //    upgrade core_reactor to T2 so no earned v2 upgrade is stripped on migration.
  const pwr = computePowerSnapshot(layout, row?.faction, fit);
  if (!pwr.powerOk) {
    const t2Reactor = `core_reactor_${sz}2`;
    if (canFitModule(classKey, 'core_reactor', t2Reactor)) {
      fit.core_reactor = { mod: t2Reactor };
    }
  }

  return fit;
}

const _ctxFitCache = new WeakMap();

export function mountedRowForFit(ctx) {
  const hangar = ctx?.world?.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return null;
  const id = hangar.mountedId;
  for (let i = 0; i < hangar.hulls.length; i++) {
    const h = hangar.hulls[i];
    if (h && h.id === id) return h;
  }
  return null;
}

function fitSnapshotMatches(fit, cache) {
  if (!fit || !cache || cache.fitRef !== fit) return false;
  const slots = cache.slots;
  let count = 0;
  for (const k in fit) {
    if (!Object.prototype.hasOwnProperty.call(fit, k)) continue;
    const e = fit[k];
    if (!e || typeof e !== 'object') continue;
    if (count >= slots.length) return false;
    const c = slots[count];
    if (c.id !== k || c.mod !== e.mod || c.group !== e.group) return false;
    count++;
  }
  return count === slots.length;
}

function makeFitSnapshot(fit) {
  const slots = [];
  if (fit && typeof fit === 'object') {
    for (const k in fit) {
      if (!Object.prototype.hasOwnProperty.call(fit, k)) continue;
      const e = fit[k];
      if (!e || typeof e !== 'object') continue;
      slots.push({ id: k, mod: e.mod, group: e.group });
    }
  }
  return slots;
}

/**
 * Pure, zero-allocation-on-hit cached resolver for the live mounted ship's fit.
 * Safe to import from any pure game module (no save.js/THREE/DOM dependencies).
 */
export function resolveMountedFit(ctx) {
  if (!ctx || typeof ctx !== 'object') return null;
  const row = mountedRowForFit(ctx);
  const cargoUnits = sumCargoUnits(ctx.cargo);
  const cache = _ctxFitCache.get(ctx);
  if (row && isObj(row.fit)) {
    if (
      cache
      && cache.rowId === row.id
      && cache.classKey === row.classKey
      && cache.faction === row.faction
      && cache.cargoUnits === cargoUnits
      && fitSnapshotMatches(row.fit, cache)
    ) {
      return cache.stats;
    }
    const stats = resolveShipFit(row, { cargoUnits });
    _ctxFitCache.set(ctx, {
      rowId: row.id,
      classKey: row.classKey,
      faction: row.faction,
      fitRef: row.fit,
      slots: makeFitSnapshot(row.fit),
      cargoUnits,
      stats,
    });
    return stats;
  }
  const rawClass = ctx.player?.classKey;
  const layout = getHullLayout(rawClass) ?? HULL_SOCKETS.light;
  const classKey = layout.classKey;
  const faction = typeof ctx.player?.faction === 'string' ? ctx.player.faction : 'independent';
  if (
    cache
    && cache.rowId === null
    && cache.classKey === classKey
    && cache.faction === faction
    && cache.cargoUnits === cargoUnits
  ) {
    return cache.stats;
  }
  const stats = resolveShipFit({ classKey, faction, fit: layout.stockFit }, { cargoUnits });
  _ctxFitCache.set(ctx, {
    rowId: null,
    classKey,
    faction,
    fitRef: null,
    slots: [],
    cargoUnits,
    stats,
  });
  return stats;
}

/** Effective player sensor targeting range (U.TARGET_RANGE * sensor lockRangeMult * sensor health). */
export function effectiveTargetRange(ctx) {
  const base = U.TARGET_RANGE;
  const row = mountedRowForFit(ctx);
  let mult = 1;
  if (row && isObj(row.fit)) {
    const fit = resolveMountedFit(ctx);
    if (fit && Number.isFinite(fit.lockRangeMult) && fit.lockRangeMult > 0) {
      mult = fit.lockRangeMult;
    }
  }
  const sns = subsystemStatus(ctx?.player, 'sensors');
  const snsMult = (sns === 'dmg' || sns === 'out') ? 0.6 : 1;
  return Math.round(base * mult * snsMult);
}

/**
 * True iff the currently selected weapon group contains any mining laser or
 * tractor beam (or is an unmapped Group 3 retaining legacy rock-targeting mode).
 */
export function activeGroupHasMining(ctx) {
  const g = (ctx?.input?.weaponGroup | 0);
  const row = mountedRowForFit(ctx);
  if (!row || !isObj(row.fit)) return g === 3;
  const fit = resolveMountedFit(ctx);
  const list = fit?.fireGroups?.[g];
  if (!Array.isArray(list) || list.length === 0) return g === 3;
  for (let i = 0; i < list.length; i++) {
    if (list[i].family === 'mining' || list[i].family === 'tractor') return true;
  }
  return false;
}

/**
 * Primary weapon module for HUD RANGE/lead & agent combat in active fire group `g`.
 * Prefers the first direct-fire / ordnance weapon (with projectile speed for lead,
 * or beam/mining for range). Returns null when group is empty (or no hangar).
 */
export function primaryGroupModule(ctx, groupOverride = null) {
  const row = mountedRowForFit(ctx);
  if (!row || !isObj(row.fit)) return null;
  const g = Number.isInteger(groupOverride) ? groupOverride : (ctx?.input?.weaponGroup | 0);
  const fit = resolveMountedFit(ctx);
  const list = fit?.fireGroups?.[g];
  if (!Array.isArray(list) || list.length === 0) return null;
  let fallback = null;
  for (let i = 0; i < list.length; i++) {
    const mod = getModule(list[i].modId);
    if (!mod) continue;
    if (!fallback) fallback = mod;
    if (mod.family !== 'mining' && mod.family !== 'tractor' && mod.family !== 'mine') {
      return mod;
    }
  }
  return fallback;
}

/**
 * True iff the active ship has an Automine Computer module mounted
 * (or synthetic test player.hasAutomine when no hangar fit is present).
 */
export function hasAutomineInstalled(ctx) {
  if (!ctx || typeof ctx !== 'object') return false;
  const row = mountedRowForFit(ctx);
  if (row && isObj(row.fit)) {
    return resolveMountedFit(ctx)?.hasAutomine === true;
  }
  return ctx.player?.hasAutomine === true;
}

/**
 * Return the strongest fitted mining_laser module on the mounted ship's fit,
 * or null when none is mounted (or when no mounted fit row exists).
 */
export function bestFittedMiningMod(ctx) {
  const row = mountedRowForFit(ctx);
  if (!row || !isObj(row.fit)) return null;
  let best = null;
  for (const k in row.fit) {
    if (!Object.prototype.hasOwnProperty.call(row.fit, k)) continue;
    const mod = getModule(row.fit[k]?.mod);
    if (!mod || mod.familyKey !== 'mining_laser') continue;
    if (
      !best
      || mod.hardness > best.hardness
      || (mod.hardness === best.hardness && mod.extractPerSec > best.extractPerSec)
      || (mod.hardness === best.hardness && mod.extractPerSec === best.extractPerSec && (mod.range ?? 0) > (best.range ?? 0))
    ) {
      best = mod;
    }
  }
  return best;
}
