/**
 * Complete T1–T4 Weapons, Core & Internal Equipment Catalog (Phase 1 — #441).
 *
 * Pure data + helpers: no THREE, no DOM, no ctx writes.
 * Prototype-safe null-prototype frozen catalog; safe IDs (<= 64 chars);
 * anti-arbitrage resale law (60% of list < 85% Sworn purchase price).
 */

import { rankFor, MINING_LASERS } from './state.js';
import { getHullSlot, sizeFits, isSizeSmaller, AFFINITY_FACTION_KEYS } from './hull-sockets.js';

export const MODULE_ID_MAX = 64;
export const MODULE_RESALE_RATE = 0.60;
/**
 * Issue #506: basic universal T1–T2 outfitting remains accessible at mildly
 * negative standing down to `-15` with a `+20%` hostile-dock surcharge so
 * two-sided war pilots are not locked out of basic refits at standing `-1`.
 * Faction-exclusive T3 (`10`/`25`) and T4 (`50`) gear keep their rank gates.
 */
export const BASIC_REFIT_MIN_REP = -15;
export const HOSTILE_REFIT_SURCHARGE = 0.20;

export const SIZE_COST_SCALE = Object.freeze({ S: 1.0, M: 2.2, L: 4.8 });
export const SIZE_POWER_MASS_SCALE = Object.freeze({ S: 1.0, M: 1.7, L: 2.8 });
export const SIZE_WEAPON_OUTPUT_SCALE = Object.freeze({ S: 1.0, M: 1.65, L: 2.6 });
export const SIZE_INTERNAL_SCALE = Object.freeze({ S: 1.0, M: 2.0, L: 4.0 });
export const SIZE_CORE_SCALE = Object.freeze({ S: 1.0, M: 1.8, L: 3.6 });

const SAFE_MODULE_ID = /^[a-z0-9_]+$/;
const RESERVED_KEYS = new Set([
  '__proto__', 'prototype', 'constructor', 'toString', 'valueOf',
  'hasOwnProperty', '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
]);

const YARD_FACTIONS = new Set(AFFINITY_FACTION_KEYS);
const UNIVERSAL_DOCK_FACTIONS = new Set(['independent', 'hollow']);

function r1(n) {
  return Math.round(n * 10) / 10;
}

function r2(n) {
  return Math.round(n * 100) / 100;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function tierMinRep(tier, size) {
  if (tier <= 2) return BASIC_REFIT_MIN_REP;
  if (tier === 3) return size === 'L' ? 25 : 10;
  return 50;
}

function freezeFactions(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  return Object.freeze(list.slice());
}

const rawModules = Object.create(null);

function registerModule(entry) {
  const id = entry.id;
  if (typeof id !== 'string' || !id || id.length > MODULE_ID_MAX || !SAFE_MODULE_ID.test(id) || RESERVED_KEYS.has(id)) {
    throw new Error(`Invalid module id: ${String(id)}`);
  }
  if (Object.hasOwn(rawModules, id)) {
    throw new Error(`Duplicate module id: ${id}`);
  }
  const minRep = Number.isInteger(entry.minRep) ? entry.minRep : tierMinRep(entry.tier, entry.size);
  const frozen = Object.freeze({
    ...entry,
    minRep,
    factions: freezeFactions(entry.factions),
  });
  rawModules[id] = frozen;
}

/** Expand a direct-fire / beam / kinetic / electronic weapon across S, M, L. */
function addScaledWeapons(familyKey, weaponKind, family, defaultGroup, sizes, tiers) {
  for (const t of tiers) {
    for (const size of sizes) {
      const sz = size.toLowerCase();
      const cMult = SIZE_COST_SCALE[size];
      const pmMult = SIZE_POWER_MASS_SCALE[size];
      const outMult = SIZE_WEAPON_OUTPUT_SCALE[size];
      const id = `${familyKey}_${sz}${t.tier}`;
      const base = {
        id,
        name: `${t.name} ${size}${t.tier}`,
        layer: 'hardpoint',
        category: 'weapon',
        weaponKind,
        family,
        familyKey,
        size,
        tier: t.tier,
        defaultGroup,
        cost: Math.round(t.cost * cMult),
        powerMW: r1(t.powerMW * pmMult),
        mass: r1(t.mass * pmMult),
        damage: r1(t.damage * outMult),
        rof: t.rof,
        range: Math.round(t.range * (size === 'S' ? 1 : size === 'M' ? 1.08 : 1.16)),
        speed: t.speed ?? 0,
        heatPerShot: r1(t.heatPerShot * (size === 'S' ? 1 : size === 'M' ? 1.45 : 2.1)),
        factions: t.factions ?? null,
        role: t.role,
      };
      if (t.beam) base.beam = true;
      if (t.powerPerSec) base.powerPerSec = r1(t.powerPerSec * pmMult);
      if (t.ammoMax) base.ammoMax = Math.round(t.ammoMax * (size === 'S' ? 1 : size === 'M' ? 1.25 : 1.5));
      if (t.restockCost) base.restockCost = Math.round(t.restockCost * cMult);
      if (t.shieldMult !== undefined) base.shieldMult = t.shieldMult;
      if (t.hullMult !== undefined) base.hullMult = t.hullMult;
      if (t.engineMult !== undefined) base.engineMult = t.engineMult;
      if (t.subsysMult !== undefined) base.subsysMult = t.subsysMult;
      if (t.shieldPierce !== undefined) base.shieldPierce = t.shieldPierce;
      if (t.burstRadius !== undefined) base.burstRadius = Math.round(t.burstRadius * (size === 'S' ? 1 : size === 'M' ? 1.2 : 1.4));
      if (t.powerDrain !== undefined) base.powerDrain = r1(t.powerDrain * outMult);
      if (t.stallSec !== undefined) base.stallSec = t.stallSec;
      registerModule(base);
    }
  }
}

// ============================================================================
// 1. DIRECT-FIRE ENERGY & BEAM WEAPONS (fixed / flex)
// ============================================================================

addScaledWeapons('pulse_cannon', 'fixed', 'energy', 1, ['S', 'M', 'L'], [
  { tier: 1, name: 'Rim Pulse', damage: 8, rof: 6.0, speed: 1800, range: 1000, heatPerShot: 4.0, powerMW: 4.0, mass: 3.0, cost: 350, role: 'Balanced energy repeater' },
  { tier: 2, name: 'Militia Pulse', damage: 10, rof: 6.2, speed: 1850, range: 1080, heatPerShot: 4.2, powerMW: 5.0, mass: 3.5, cost: 1100, role: 'Commercial energy repeater' },
  { tier: 3, name: 'Freehold Repeater', damage: 12, rof: 6.8, speed: 1920, range: 1150, heatPerShot: 4.0, powerMW: 6.0, mass: 4.0, cost: 3800, factions: ['freehold'], role: 'High-cadence Compact repeater' },
  { tier: 4, name: 'Assembly Sun-Pulse', damage: 15, rof: 7.2, speed: 2000, range: 1220, heatPerShot: 4.6, powerMW: 8.0, mass: 4.5, cost: 10500, factions: ['assembly'], role: 'Apex coherent pulse cannon' },
]);

addScaledWeapons('beam_laser', 'fixed', 'beam', 1, ['S', 'M', 'L'], [
  { tier: 1, name: 'Cutter Beam', beam: true, damage: 5.0, rof: 5.0, range: 620, heatPerShot: 5.0, powerMW: 5.0, mass: 3.5, cost: 500, role: 'Continuous beam; couples with Unknowables' },
  { tier: 2, name: 'Tracking Beam', beam: true, damage: 6.5, rof: 5.0, range: 720, heatPerShot: 5.8, powerMW: 6.0, mass: 4.0, cost: 1500, role: 'Stabilized continuous beam' },
  { tier: 3, name: 'Assembly Coherent Beam', beam: true, damage: 8.0, rof: 5.0, range: 840, heatPerShot: 5.5, powerMW: 7.0, mass: 4.5, cost: 4600, factions: ['assembly'], role: 'Precision long-reach coherent beam' },
  { tier: 4, name: 'Unknowable Resonance Lance', beam: true, damage: 10.5, rof: 5.0, range: 960, heatPerShot: 6.5, powerPerSec: 3.0, powerMW: 9.0, mass: 4.0, cost: 12800, factions: ['unknowables', 'beautiful'], role: 'Harmonic apex resonance beam' },
]);

addScaledWeapons('plasma_lance', 'fixed', 'plasma', 1, ['S', 'M', 'L'], [
  { tier: 1, name: 'Torch Bolt', damage: 18, rof: 1.8, speed: 1050, range: 760, heatPerShot: 10.0, powerMW: 6.0, mass: 4.5, cost: 650, hullMult: 1.15, role: 'Heavy superheated bolt vs shell & hull' },
  { tier: 2, name: 'Slag Lance', damage: 23, rof: 1.9, speed: 1080, range: 820, heatPerShot: 11.0, powerMW: 7.0, mass: 5.0, cost: 1900, hullMult: 1.2, role: 'Heavy commercial plasma lance' },
  { tier: 3, name: 'Gilded Thermal Lance', damage: 29, rof: 2.0, speed: 1120, range: 880, heatPerShot: 12.5, powerMW: 9.0, mass: 5.5, cost: 5400, factions: ['gilded'], hullMult: 1.25, role: 'Chain-forged thermal breaker' },
  { tier: 4, name: 'Solar Crucible', damage: 38, rof: 2.1, speed: 1160, range: 940, heatPerShot: 15.0, powerMW: 11.0, mass: 6.0, cost: 13500, factions: ['congregation'], hullMult: 1.3, shieldMult: 1.3, role: 'Punishing solar plasma siege bolt' },
]);

// ============================================================================
// 2. DIRECT-FIRE KINETIC WEAPONS (fixed / flex — Low Heat, Ammo-Fed)
// ============================================================================

addScaledWeapons('autocannon', 'fixed', 'kinetic', 1, ['S', 'M', 'L'], [
  { tier: 1, name: 'Rivet Gun', damage: 7, rof: 7.5, speed: 1500, range: 860, heatPerShot: 1.4, ammoMax: 180, restockCost: 90, powerMW: 2.0, mass: 5.0, cost: 450, shieldMult: 0.75, hullMult: 1.2, role: 'Low-heat ballistic hull shredder' },
  { tier: 2, name: 'Rotary Repeater', damage: 9, rof: 8.0, speed: 1560, range: 920, heatPerShot: 1.6, ammoMax: 220, restockCost: 110, powerMW: 2.5, mass: 5.5, cost: 1400, shieldMult: 0.75, hullMult: 1.25, role: 'High-cadence rotary ballistic' },
  { tier: 3, name: 'Ferrous Shredder', damage: 11, rof: 8.5, speed: 1620, range: 980, heatPerShot: 1.8, ammoMax: 260, restockCost: 140, powerMW: 3.0, mass: 6.5, cost: 4400, factions: ['ferrous'], shieldMult: 0.75, hullMult: 1.35, role: 'Hegemony armor-chewing autocannon' },
  { tier: 4, name: 'Bastion Vulcan', damage: 14, rof: 9.0, speed: 1680, range: 1040, heatPerShot: 2.2, ammoMax: 320, restockCost: 180, powerMW: 4.0, mass: 7.5, cost: 11800, factions: ['ferrous'], shieldMult: 0.8, hullMult: 1.5, subsysMult: 1.5, role: 'Apex hull & subsystem shredder' },
]);

addScaledWeapons('railgun', 'fixed', 'rail', 1, ['S', 'M', 'L'], [
  { tier: 1, name: 'Slug Driver', damage: 24, rof: 0.9, speed: 3200, range: 1350, heatPerShot: 8.0, ammoMax: 30, restockCost: 140, powerMW: 7.0, mass: 5.5, cost: 750, subsysMult: 1.2, role: 'High-velocity sniper rail' },
  { tier: 2, name: 'Gauss Rifle', damage: 31, rof: 0.95, speed: 3300, range: 1500, heatPerShot: 9.0, ammoMax: 36, restockCost: 170, powerMW: 8.5, mass: 6.0, cost: 2100, subsysMult: 1.25, role: 'Precision long-range gauss driver' },
  { tier: 3, name: 'Veridian Precision Rail', damage: 39, rof: 1.0, speed: 3450, range: 1680, heatPerShot: 10.0, ammoMax: 42, restockCost: 220, powerMW: 10.0, mass: 6.5, cost: 5800, factions: ['veridian'], shieldPierce: 0.20, subsysMult: 1.35, role: 'Combine surgical railgun (20% shell pierce)' },
  { tier: 4, name: 'Audit Needle', damage: 50, rof: 1.05, speed: 3600, range: 1850, heatPerShot: 12.0, ammoMax: 48, restockCost: 280, powerMW: 12.0, mass: 7.0, cost: 14000, factions: ['veridian'], shieldPierce: 0.30, subsysMult: 1.5, role: 'Apex armor & shell-piercing rail' },
]);

addScaledWeapons('flak', 'fixed', 'flak', 1, ['S', 'M', 'L'], [
  { tier: 1, name: 'Shrapnel Gun', damage: 14, burstRadius: 24, rof: 2.0, speed: 1250, range: 640, heatPerShot: 3.5, ammoMax: 60, restockCost: 110, powerMW: 3.0, mass: 5.0, cost: 600, role: 'Proximity airburst anti-fighter flak' },
  { tier: 2, name: 'Militia Flak', damage: 18, burstRadius: 28, rof: 2.2, speed: 1300, range: 700, heatPerShot: 4.0, ammoMax: 72, restockCost: 140, powerMW: 3.5, mass: 5.5, cost: 1700, role: 'Wider-envelope militia flak' },
  { tier: 3, name: 'Freehold Airburst', damage: 22, burstRadius: 34, rof: 2.4, speed: 1360, range: 760, heatPerShot: 4.2, ammoMax: 84, restockCost: 180, powerMW: 4.5, mass: 6.0, cost: 4800, factions: ['freehold'], role: 'Compact proximity shrapnel cannon' },
  { tier: 4, name: 'Iron Curtain Flak', damage: 28, burstRadius: 40, rof: 2.6, speed: 1420, range: 820, heatPerShot: 5.0, ammoMax: 96, restockCost: 240, powerMW: 5.5, mass: 7.0, cost: 12200, factions: ['ferrous'], role: 'Heavy defensive airburst wall' },
]);

// ============================================================================
// 3. ELECTRONIC & CONTROL WEAPONS (fixed / flex — Piracy & Capture)
// ============================================================================

addScaledWeapons('ion_disruptor', 'fixed', 'disruptor', 2, ['S', 'M', 'L'], [
  { tier: 1, name: 'Disruptor', damage: 10, rof: 2.5, speed: 1400, range: 700, heatPerShot: 6.0, powerMW: 5.0, mass: 3.5, cost: 400, shieldMult: 2.0, engineMult: 2.0, hullMult: 0.25, role: 'Shield stripper & non-lethal capture gun' },
  { tier: 2, name: 'Surge Disruptor', damage: 13, rof: 2.7, speed: 1460, range: 780, heatPerShot: 6.5, powerMW: 6.0, mass: 4.0, cost: 1350, shieldMult: 2.0, engineMult: 2.0, hullMult: 0.25, role: 'Upgraded ion disruptor' },
  { tier: 3, name: 'Red Ledger Leech', damage: 16, rof: 2.9, speed: 1520, range: 860, heatPerShot: 7.0, powerMW: 7.5, mass: 4.5, cost: 4500, factions: ['redledger'], shieldMult: 2.2, engineMult: 2.2, hullMult: 0.25, powerDrain: 6, role: 'Drains target power & weapons' },
  { tier: 4, name: 'Silence Emitter', damage: 20, rof: 3.1, speed: 1600, range: 940, heatPerShot: 8.0, powerMW: 9.0, mass: 5.0, cost: 11500, factions: ['redledger'], shieldMult: 2.4, engineMult: 2.4, subsysMult: 2.4, hullMult: 0.20, powerDrain: 10, role: 'Apex non-lethal capture emitter' },
]);

addScaledWeapons('emp_arc', 'fixed', 'emp', 2, ['S', 'M', 'L'], [
  { tier: 1, name: 'Static Arc', damage: 14, rof: 1.2, speed: 1200, range: 460, heatPerShot: 9.0, powerMW: 6.0, mass: 4.0, cost: 650, shieldMult: 1.8, subsysMult: 2.0, hullMult: 0.15, role: 'Close-range subsystem & shield disabler' },
  { tier: 2, name: 'Breaker Arc', damage: 19, rof: 1.3, speed: 1260, range: 520, heatPerShot: 10.0, powerMW: 7.0, mass: 4.5, cost: 1800, shieldMult: 1.9, subsysMult: 2.1, hullMult: 0.15, role: 'Commercial EMP brawler pulse' },
  { tier: 3, name: 'Ledger Lock-Breaker', damage: 25, rof: 1.4, speed: 1320, range: 580, heatPerShot: 11.0, powerMW: 8.5, mass: 5.0, cost: 5200, factions: ['redledger'], shieldMult: 2.0, subsysMult: 2.25, hullMult: 0.15, stallSec: 1.5, role: 'Stalls target weapons & drives' },
  { tier: 4, name: 'Null-Wave Arc', damage: 33, rof: 1.5, speed: 1380, range: 640, heatPerShot: 13.0, powerMW: 10.0, mass: 5.5, cost: 13000, factions: ['unknowables', 'gilded'], shieldMult: 2.2, subsysMult: 2.5, hullMult: 0.15, shieldPierce: 0.25, role: 'Bleeds 25% past thin screen into subsystems' },
]);

// ============================================================================
// 4. MINING & UTILITY BEAMS (fixed / flex / utility)
// ============================================================================

const MINING_TIERS = [
  { tier: 1, idx: 0, name: 'Mining Laser Mk I', powerMW: 3.0, mass: 3.0, cost: 250, factions: null, stockAnywhere: true },
  { tier: 2, idx: 1, name: 'Bore Laser Mk II', powerMW: 4.5, mass: 3.5, cost: 1400, factions: null, stockAnywhere: true },
  { tier: 3, idx: 2, name: 'Ferrous Cutting Head Mk III', powerMW: 6.0, mass: 4.5, cost: 4200, factions: ['ferrous'], stockAnywhere: true },
  { tier: 4, idx: 3, name: 'Deepcore Lance Mk IV', powerMW: 8.0, mass: 5.5, cost: 11000, factions: ['veridian', 'ferrous'], stockCapitals: true },
];

for (const mt of MINING_TIERS) {
  const live = MINING_LASERS[mt.idx];
  for (const size of ['S', 'M']) {
    const sz = size.toLowerCase();
    const isM = size === 'M';
    registerModule({
      id: `mining_laser_${sz}${mt.tier}`,
      name: isM ? `${mt.name} (M)` : mt.name,
      layer: 'hardpoint',
      category: 'weapon',
      weaponKind: 'mining',
      family: 'mining',
      familyKey: 'mining_laser',
      size,
      tier: mt.tier,
      defaultGroup: 3,
      beam: true,
      hardness: live.tier,
      miningIndex: mt.idx,
      extractPerSec: r2(live.extractPerSec * (isM ? 1.5 : 1.0)),
      range: Math.round(live.range * (isM ? 1.15 : 1.0)),
      damage: r1(live.damage * (isM ? 1.5 : 1.0)),
      rof: 4,
      speed: 0,
      heatPerShot: r1(live.heatPerShot * (isM ? 1.35 : 1.0)),
      powerMW: r1(mt.powerMW * SIZE_POWER_MASS_SCALE[size]),
      mass: r1(mt.mass * SIZE_POWER_MASS_SCALE[size]),
      cost: Math.round(mt.cost * SIZE_COST_SCALE[size]),
      factions: mt.factions,
      stockAnywhere: mt.stockAnywhere === true,
      stockCapitals: mt.stockCapitals === true,
      role: `Hardness ${live.tier} extraction beam`,
    });
  }
}

const TRACTOR_TIERS = [
  { tier: 1, name: 'Pull Clamp', scoopRangeBonus: 0.40, pullSpeed: 18, powerMW: 2.0, mass: 3.0, cost: 500, factions: null },
  { tier: 2, name: 'Salvage Beam', scoopRangeBonus: 0.80, pullSpeed: 28, powerMW: 3.0, mass: 3.5, cost: 1400, factions: null },
  { tier: 3, name: 'Lamplighter Tether', scoopRangeBonus: 1.30, pullSpeed: 40, powerMW: 4.0, mass: 4.0, cost: 3900, factions: ['lamplighter'] },
  { tier: 4, name: 'Gilded Snare Beam', scoopRangeBonus: 1.80, pullSpeed: 55, combatGrab: true, powerMW: 5.0, mass: 4.5, cost: 9800, factions: ['gilded'] },
];

for (const tt of TRACTOR_TIERS) {
  for (const size of ['S', 'M']) {
    const sz = size.toLowerCase();
    const isM = size === 'M';
    registerModule({
      id: `tractor_beam_${sz}${tt.tier}`,
      name: `${tt.name} ${size}${tt.tier}`,
      layer: 'hardpoint',
      category: 'weapon',
      weaponKind: 'utility_beam',
      family: 'tractor',
      familyKey: 'tractor_beam',
      size,
      tier: tt.tier,
      defaultGroup: 3,
      beam: true,
      scoopRangeBonus: r2(tt.scoopRangeBonus * (isM ? 1.35 : 1.0)),
      pullSpeed: Math.round(tt.pullSpeed * (isM ? 1.35 : 1.0)),
      combatGrab: tt.combatGrab === true,
      damage: 0,
      rof: 1,
      range: Math.round((14 + tt.scoopRangeBonus * 10) * (isM ? 1.25 : 1.0)),
      heatPerShot: 0.5,
      powerMW: r1(tt.powerMW * SIZE_POWER_MASS_SCALE[size]),
      mass: r1(tt.mass * SIZE_POWER_MASS_SCALE[size]),
      cost: Math.round(tt.cost * SIZE_COST_SCALE[size]),
      factions: tt.factions,
      role: 'Pod scoop range & salvage tractor beam',
    });
  }
}

// ============================================================================
// 5. ORDNANCE LAUNCHERS & AFT MINES (S Pod & M Rack)
// ============================================================================

const DART_VARIANTS = [
  // Small pods (fits S flex / S ord / M ord)
  { id: 'dart_rack_s1', name: 'Light Dart Pod S1', size: 'S', tier: 1, damage: 16, rof: 0.50, speed: 540, range: 1250, turn: 0.85, ammoMax: 6, restockCost: 280, heatPerShot: 12, powerMW: 3.0, mass: 4.0, cost: 1800, factions: null },
  { id: 'dart_rack_s2', name: 'Dart Pod S2', size: 'S', tier: 2, damage: 18, rof: 0.48, speed: 540, range: 1340, turn: 0.88, ammoMax: 8, restockCost: 340, heatPerShot: 12.5, powerMW: 3.5, mass: 4.5, cost: 3200, factions: null },
  { id: 'dart_rack_s3', name: 'Freehold Hunter Pod S3', size: 'S', tier: 3, damage: 22, rof: 0.50, speed: 560, range: 1420, turn: 1.05, ammoMax: 8, restockCost: 420, heatPerShot: 13, powerMW: 4.5, mass: 5.0, cost: 6400, factions: ['freehold'] },
  { id: 'dart_rack_s4', name: 'Beautiful Needle-Pod S4', size: 'S', tier: 4, damage: 26, rof: 0.52, speed: 600, range: 1520, turn: 1.20, ammoMax: 10, restockCost: 520, heatPerShot: 10, powerMW: 5.0, mass: 4.5, cost: 12800, factions: ['beautiful'] },
  // Medium racks (M2 is exact live classic 6500 UU Dart Rack!)
  { id: 'dart_rack_m1', name: 'Standard Dart Rack M1', size: 'M', tier: 1, damage: 19, rof: 0.45, speed: 520, range: 1340, turn: 0.85, ammoMax: 8, restockCost: 360, heatPerShot: 13, powerMW: 4.5, mass: 6.0, cost: 3600, factions: null },
  { id: 'dart_rack_m2', name: 'Dart Rack M2', size: 'M', tier: 2, damage: 22, rof: 0.45, speed: 520, range: 1440, turn: 0.85, ammoMax: 8, restockCost: 400, heatPerShot: 14, powerMW: 5.0, mass: 6.5, cost: 6500, factions: null },
  { id: 'dart_rack_m3', name: 'Freehold Hunter Rack M3', size: 'M', tier: 3, damage: 28, rof: 0.48, speed: 560, range: 1560, turn: 1.05, ammoMax: 10, restockCost: 500, heatPerShot: 15, powerMW: 6.0, mass: 7.0, cost: 12000, factions: ['freehold'] },
  { id: 'dart_rack_m4', name: 'Beautiful Needle-Pod M4', size: 'M', tier: 4, damage: 34, rof: 0.50, speed: 600, range: 1680, turn: 1.20, ammoMax: 12, restockCost: 620, heatPerShot: 11, powerMW: 7.0, mass: 6.0, cost: 24000, factions: ['beautiful'] },
];

for (const d of DART_VARIANTS) {
  registerModule({
    ...d,
    layer: 'hardpoint',
    category: 'weapon',
    weaponKind: 'ordnance',
    family: 'missile',
    familyKey: 'dart_rack',
    defaultGroup: 4,
    role: 'Agile anti-fighter guided seeker darts',
  });
}

// Heavy Torpedoes (M-only)
const TORPEDO_VARIANTS = [
  { id: 'torpedo_m1', name: 'Siege Tube M1', tier: 1, damage: 55, rof: 0.22, speed: 280, range: 1600, turn: 0.45, ammoMax: 3, restockCost: 450, heatPerShot: 18, powerMW: 5.0, mass: 9.0, cost: 3200, factions: null },
  { id: 'torpedo_m2', name: 'Breaker Torpedo M2', tier: 2, damage: 75, rof: 0.22, speed: 300, range: 1750, turn: 0.45, ammoMax: 4, restockCost: 600, heatPerShot: 20, powerMW: 6.0, mass: 10.0, cost: 7800, factions: null },
  { id: 'torpedo_m3', name: 'Ferrous Hammer M3', tier: 3, damage: 98, rof: 0.24, speed: 320, range: 1900, turn: 0.48, ammoMax: 5, restockCost: 780, heatPerShot: 22, powerMW: 7.5, mass: 11.5, cost: 15500, hullMult: 1.4, factions: ['ferrous'] },
  { id: 'torpedo_m4', name: 'Congregation Leviathan M4', tier: 4, damage: 130, rof: 0.25, speed: 340, range: 2050, turn: 0.50, ammoMax: 6, restockCost: 980, heatPerShot: 24, powerMW: 9.0, mass: 12.5, cost: 29000, shieldMult: 1.25, hullMult: 1.35, factions: ['congregation'] },
];

for (const tp of TORPEDO_VARIANTS) {
  registerModule({
    ...tp,
    size: 'M',
    layer: 'hardpoint',
    category: 'weapon',
    weaponKind: 'ordnance',
    family: 'torpedo',
    familyKey: 'torpedo',
    defaultGroup: 4,
    role: 'Heavy slow capital-killer torpedo',
  });
}

// Swarm Pods (S & M)
const SWARM_VARIANTS = [
  { id: 'swarm_pod_s1', name: 'Wasp Pod S1', size: 'S', tier: 1, salvoCount: 4, damage: 5, rof: 0.35, speed: 580, range: 1100, turn: 0.95, ammoMax: 5, restockCost: 300, heatPerShot: 14, powerMW: 3.5, mass: 4.5, cost: 2200, factions: null },
  { id: 'swarm_pod_s2', name: 'Hornet Pod S2', size: 'S', tier: 2, salvoCount: 4, damage: 6, rof: 0.38, speed: 600, range: 1200, turn: 1.0, ammoMax: 6, restockCost: 380, heatPerShot: 15, powerMW: 4.5, mass: 5.0, cost: 4200, factions: null },
  { id: 'swarm_pod_s3', name: 'Red Ledger Terror Pod S3', size: 'S', tier: 3, salvoCount: 5, damage: 6.5, rof: 0.40, speed: 620, range: 1280, turn: 1.05, ammoMax: 6, restockCost: 480, heatPerShot: 16, powerMW: 5.5, mass: 5.5, cost: 7600, resolveShock: 8, factions: ['redledger'] },
  { id: 'swarm_pod_s4', name: 'Gilded Locust Pod S4', size: 'S', tier: 4, salvoCount: 6, damage: 7.5, rof: 0.42, speed: 640, range: 1360, turn: 1.1, ammoMax: 7, restockCost: 600, heatPerShot: 17, powerMW: 6.5, mass: 6.0, cost: 14500, pdSaturation: true, factions: ['gilded'] },
  { id: 'swarm_pod_m1', name: 'Wasp Rack M1', size: 'M', tier: 1, salvoCount: 5, damage: 5, rof: 0.35, speed: 580, range: 1150, turn: 0.95, ammoMax: 6, restockCost: 380, heatPerShot: 15, powerMW: 4.5, mass: 6.5, cost: 4200, factions: null },
  { id: 'swarm_pod_m2', name: 'Hornet Rack M2', size: 'M', tier: 2, salvoCount: 5, damage: 6, rof: 0.38, speed: 600, range: 1250, turn: 1.0, ammoMax: 6, restockCost: 460, heatPerShot: 16, powerMW: 5.5, mass: 7.0, cost: 7200, factions: null },
  { id: 'swarm_pod_m3', name: 'Red Ledger Terror Pod M3', size: 'M', tier: 3, salvoCount: 6, damage: 7, rof: 0.40, speed: 620, range: 1350, turn: 1.05, ammoMax: 7, restockCost: 580, heatPerShot: 17, powerMW: 7.0, mass: 7.5, cost: 13500, resolveShock: 12, factions: ['redledger'] },
  { id: 'swarm_pod_m4', name: 'Gilded Locust M4', size: 'M', tier: 4, salvoCount: 7, damage: 8, rof: 0.42, speed: 640, range: 1450, turn: 1.1, ammoMax: 8, restockCost: 720, heatPerShot: 18, powerMW: 8.5, mass: 8.0, cost: 25500, pdSaturation: true, factions: ['gilded'] },
];

for (const sw of SWARM_VARIANTS) {
  registerModule({
    ...sw,
    layer: 'hardpoint',
    category: 'weapon',
    weaponKind: 'ordnance',
    family: 'swarm',
    familyKey: 'swarm_pod',
    defaultGroup: 4,
    role: 'Saturation micro-missile salvo',
  });
}

// Aft Mine / Decoy Dispensers (S & M, utility slots)
const MINE_VARIANTS = [
  { id: 'aft_mine_s1', name: 'Chaff-Mine Dropper S1', size: 'S', tier: 1, damage: 26, rof: 0.5, range: 160, ammoMax: 6, restockCost: 180, heatPerShot: 4, powerMW: 2.0, mass: 4.0, cost: 1100, breaksLock: true, factions: null },
  { id: 'aft_mine_s2', name: 'Pursuit Mine Pod S2', size: 'S', tier: 2, damage: 32, rof: 0.5, range: 180, ammoMax: 7, restockCost: 220, heatPerShot: 4.5, powerMW: 2.5, mass: 4.5, cost: 2200, breaksLock: true, factions: null },
  { id: 'aft_mine_s3', name: 'Red Ledger Snare Pod S3', size: 'S', tier: 3, damage: 26, rof: 0.5, range: 200, ammoMax: 8, restockCost: 280, heatPerShot: 5, powerMW: 3.0, mass: 5.0, cost: 4800, engineDrag: true, breaksLock: true, factions: ['redledger'] },
  { id: 'aft_mine_s4', name: 'Lamplighter Star-Snare S4', size: 'S', tier: 4, damage: 38, rof: 0.55, range: 220, ammoMax: 10, restockCost: 360, heatPerShot: 5.5, powerMW: 4.0, mass: 5.5, cost: 9600, sensorBlind: true, breaksLock: true, factions: ['lamplighter'] },
  { id: 'aft_mine_m1', name: 'Freighter Mine Bay M1', size: 'M', tier: 1, damage: 32, rof: 0.5, range: 180, ammoMax: 7, restockCost: 240, heatPerShot: 5, powerMW: 2.5, mass: 5.5, cost: 2100, breaksLock: true, factions: null },
  { id: 'aft_mine_m2', name: 'Freighter Mine Rack M2', size: 'M', tier: 2, damage: 38, rof: 0.5, range: 200, ammoMax: 8, restockCost: 300, heatPerShot: 5.5, powerMW: 3.0, mass: 6.0, cost: 3400, breaksLock: true, factions: null },
  { id: 'aft_mine_m3', name: 'Red Ledger Snare Mine M3', size: 'M', tier: 3, damage: 30, rof: 0.5, range: 220, ammoMax: 10, restockCost: 360, heatPerShot: 6, powerMW: 4.0, mass: 6.5, cost: 7500, engineDrag: true, breaksLock: true, factions: ['redledger'] },
  { id: 'aft_mine_m4', name: 'Lamplighter Star-Snare M4', size: 'M', tier: 4, damage: 48, rof: 0.55, range: 240, ammoMax: 12, restockCost: 460, heatPerShot: 6.5, powerMW: 5.0, mass: 7.0, cost: 16500, sensorBlind: true, breaksLock: true, factions: ['lamplighter'] },
];

for (const mn of MINE_VARIANTS) {
  registerModule({
    ...mn,
    layer: 'hardpoint',
    category: 'weapon',
    weaponKind: 'utility_aft',
    family: 'mine',
    familyKey: 'aft_mine',
    defaultGroup: 4,
    speed: 0,
    role: 'Aft defensive proximity mine & pursuit breaker',
  });
}

// ============================================================================
// 6. AUTO TURRETS (S & M — Hemisphere-Bound Automatic Tracking)
// ============================================================================

function addTurretFamily(familyKey, weaponKind, tiers) {
  for (const t of tiers) {
    for (const size of ['S', 'M']) {
      const sz = size.toLowerCase();
      const cMult = SIZE_COST_SCALE[size];
      const pmMult = SIZE_POWER_MASS_SCALE[size];
      const outMult = SIZE_WEAPON_OUTPUT_SCALE[size];
      const base = {
        id: `${familyKey}_${sz}${t.tier}`,
        name: `${t.name} ${size}${t.tier}`,
        layer: 'hardpoint',
        category: 'turret',
        weaponKind,
        family: familyKey,
        familyKey,
        size,
        tier: t.tier,
        cost: Math.round(t.cost * cMult),
        powerMW: r1(t.powerMW * pmMult),
        mass: r1(t.mass * pmMult),
        damage: r1(t.damage * outMult),
        rof: t.rof,
        speed: t.speed,
        range: Math.round(t.range * (size === 'M' ? 1.12 : 1.0)),
        heatPerShot: r1(t.heatPerShot * (size === 'M' ? 1.4 : 1.0)),
        factions: t.factions ?? null,
        role: t.role,
      };
      if (t.ammoMax) base.ammoMax = Math.round(t.ammoMax * (size === 'M' ? 1.35 : 1.0));
      if (t.restockCost) base.restockCost = Math.round(t.restockCost * cMult);
      if (t.hullMult !== undefined) base.hullMult = t.hullMult;
      if (t.interceptChance !== undefined) base.interceptChance = r2(Math.min(0.98, t.interceptChance + (size === 'M' ? 0.04 : 0)));
      if (t.antiSwarm) base.antiSwarm = true;
      registerModule(base);
    }
  }
}

addTurretFamily('turret_energy', 'turret', [
  { tier: 1, name: 'Watch Turret', damage: 3.5, rof: 2.8, speed: 1550, range: 700, heatPerShot: 1.8, powerMW: 4.0, mass: 5.0, cost: 2200, role: 'Baseline hemisphere pulse auto turret' },
  { tier: 2, name: 'Auto Turret', damage: 4.5, rof: 3.0, speed: 1600, range: 760, heatPerShot: 2.0, powerMW: 5.0, mass: 5.5, cost: 4200, role: 'Classic hemisphere pulse auto turret' },
  { tier: 3, name: 'Assembly Sentinel', damage: 6.0, rof: 3.4, speed: 1700, range: 860, heatPerShot: 1.9, powerMW: 6.5, mass: 6.0, cost: 8500, factions: ['assembly'], role: 'Precision Assembly sentinel turret' },
  { tier: 4, name: 'Veridian Overwatch', damage: 8.0, rof: 3.8, speed: 1800, range: 980, heatPerShot: 2.2, powerMW: 8.0, mass: 6.5, cost: 17500, factions: ['veridian'], role: 'Long-reach Combine overwatch turret' },
]);

addTurretFamily('turret_pd', 'turret_pd', [
  { tier: 1, name: 'PD Repeater', damage: 2.0, rof: 5.0, speed: 2000, range: 520, interceptChance: 0.65, heatPerShot: 1.0, powerMW: 3.0, mass: 4.0, cost: 1600, role: 'Anti-missile point-defense turret' },
  { tier: 2, name: 'Aegis PD', damage: 2.5, rof: 6.0, speed: 2100, range: 600, interceptChance: 0.78, heatPerShot: 1.1, powerMW: 4.0, mass: 4.5, cost: 3600, role: 'High-intercept point-defense turret' },
  { tier: 3, name: 'Assembly Aegis PD', damage: 3.0, rof: 7.0, speed: 2200, range: 680, interceptChance: 0.88, heatPerShot: 1.0, powerMW: 5.0, mass: 5.0, cost: 7400, factions: ['assembly'], role: 'Dart & torpedo point-defense array' },
  { tier: 4, name: 'Congregation Ward PD', damage: 4.0, rof: 8.0, speed: 2350, range: 760, interceptChance: 0.94, antiSwarm: true, heatPerShot: 1.2, powerMW: 6.5, mass: 5.5, cost: 15500, factions: ['congregation'], role: 'Apex anti-swarm & missile ward' },
]);

addTurretFamily('turret_kinetic', 'turret', [
  { tier: 1, name: 'Ball Turret', damage: 4.0, rof: 3.5, speed: 1450, range: 640, heatPerShot: 0.8, ammoMax: 200, restockCost: 110, powerMW: 2.5, mass: 6.0, cost: 1900, role: 'Low-heat kinetic ball turret' },
  { tier: 2, name: 'Escort Ball', damage: 5.5, rof: 4.0, speed: 1500, range: 700, heatPerShot: 0.9, ammoMax: 260, restockCost: 140, powerMW: 3.0, mass: 6.5, cost: 3900, role: 'Escort autocannon ball turret' },
  { tier: 3, name: 'Ferrous Flak-Ball', damage: 7.0, rof: 4.5, speed: 1560, range: 760, heatPerShot: 1.0, ammoMax: 320, restockCost: 180, powerMW: 4.0, mass: 7.5, cost: 8200, hullMult: 1.3, factions: ['ferrous'], role: 'Hegemony hull-shredding turret' },
  { tier: 4, name: 'Bastion Twin-Ball', damage: 9.5, rof: 5.0, speed: 1640, range: 820, heatPerShot: 1.2, ammoMax: 400, restockCost: 230, powerMW: 5.0, mass: 8.5, cost: 17000, hullMult: 1.4, factions: ['ferrous'], role: 'Apex twin ballistic turret' },
]);

// Utility Mining / Tractor Turrets (S & M)
const TURRET_UTIL_VARIANTS = [
  { id: 'turret_util_s1', name: 'Deck Clamp Turret S1', size: 'S', tier: 1, pullRange: 32, hardness: 0, extractPerSec: 0, powerMW: 2.5, mass: 4.5, cost: 1500, factions: null },
  { id: 'turret_util_s2', name: 'Auto-Scoop Turret S2', size: 'S', tier: 2, pullRange: 40, hardness: 1, extractPerSec: 0.9, powerMW: 3.5, mass: 5.0, cost: 3100, factions: null },
  { id: 'turret_util_s3', name: 'Veridian Clamp Turret S3', size: 'S', tier: 3, pullRange: 46, hardness: 2, extractPerSec: 1.4, powerMW: 4.5, mass: 5.5, cost: 6400, factions: ['veridian'] },
  { id: 'turret_util_s4', name: 'Ferrous Rig Turret S4', size: 'S', tier: 4, pullRange: 54, hardness: 3, extractPerSec: 2.0, powerMW: 5.5, mass: 6.5, cost: 12500, factions: ['ferrous'] },
  { id: 'turret_util_m1', name: 'Deck Clamp Turret M1', size: 'M', tier: 1, pullRange: 38, hardness: 1, extractPerSec: 1.0, powerMW: 4.0, mass: 7.0, cost: 3100, factions: null },
  { id: 'turret_util_m2', name: 'Auto-Cutter Turret M2', size: 'M', tier: 2, pullRange: 42, hardness: 2, extractPerSec: 1.4, powerMW: 5.0, mass: 8.0, cost: 5400, factions: null },
  { id: 'turret_util_m3', name: 'Veridian Survey Turret M3', size: 'M', tier: 3, pullRange: 45, hardness: 3, extractPerSec: 2.2, powerMW: 6.5, mass: 9.0, cost: 11500, factions: ['veridian'] },
  { id: 'turret_util_m4', name: 'Ferrous Quarry Rig M4', size: 'M', tier: 4, pullRange: 60, hardness: 4, extractPerSec: 3.2, powerMW: 8.0, mass: 10.5, cost: 22000, factions: ['ferrous'] },
];

for (const tu of TURRET_UTIL_VARIANTS) {
  registerModule({
    ...tu,
    layer: 'hardpoint',
    category: 'turret',
    weaponKind: 'turret_util',
    family: 'turret_util',
    familyKey: 'turret_util',
    damage: tu.hardness > 0 ? tu.hardness * 2 : 0,
    rof: 4,
    speed: 0,
    range: tu.hardness > 0 ? 110 + tu.tier * 15 : tu.pullRange,
    heatPerShot: tu.hardness > 0 ? 1.5 : 0.4,
    role: 'Automated industrial mining & salvage turret',
  });
}

// ============================================================================
// 7. CORE ARCHITECTURE MATRIX (T1–T4, Sized S / M / L)
// ============================================================================

const REACTOR_SPECS = [
  { suffix: '1', tier: 1, name: 'Stock Plant', reactorMW: 28, powerMax: 100, powerRegen: 8.0, mass: 8.0, cost: 600, factions: null },
  { suffix: '2', tier: 2, name: 'Militia Plant', reactorMW: 36, powerMax: 115, powerRegen: 9.2, mass: 9.0, cost: 2200, factions: null },
  { suffix: '3a', tier: 3, name: 'Veridian Grid', reactorMW: 45, powerMax: 125, powerRegen: 10.5, mass: 9.5, cost: 6400, factions: ['veridian'] },
  { suffix: '3b', tier: 3, name: 'Gilded Overclock', reactorMW: 50, powerMax: 130, powerRegen: 10.8, heatGenMult: 1.15, mass: 9.5, cost: 6800, factions: ['gilded'] },
  { suffix: '4a', tier: 4, name: 'Assembly Fusion Heart', reactorMW: 58, powerMax: 145, powerRegen: 12.5, mass: 10.0, cost: 15000, factions: ['assembly'] },
  { suffix: '4b', tier: 4, name: 'Beautiful Living Core', reactorMW: 52, powerMax: 160, powerRegen: 14.0, mass: 8.5, cost: 15500, factions: ['beautiful'] },
];

for (const sp of REACTOR_SPECS) {
  for (const size of ['S', 'M', 'L']) {
    const sz = size.toLowerCase();
    const cs = SIZE_CORE_SCALE[size];
    const cMult = SIZE_COST_SCALE[size];
    registerModule({
      id: `core_reactor_${sz}${sp.suffix}`,
      name: `${sp.name} ${size}${sp.tier}`,
      layer: 'core',
      category: 'core',
      coreKind: 'reactor',
      family: 'core_reactor',
      familyKey: 'core_reactor',
      size,
      tier: sp.tier,
      cost: Math.round(sp.cost * cMult),
      powerMW: 0,
      reactorMW: r1(sp.reactorMW * cs),
      powerMax: sp.powerMax,
      powerRegen: sp.powerRegen,
      heatGenMult: sp.heatGenMult ?? 1.0,
      mass: r1(sp.mass * cs),
      factions: sp.factions,
      role: 'Primary power plant',
    });
  }
}

const DRIVE_SPECS = [
  { suffix: '1', tier: 1, name: 'Stock Drives', optMass: 68, cruiseMult: 1.0, turnMult: 1.0, burnDrainMult: 1.0, powerMW: 4.0, mass: 7.0, cost: 600, factions: null },
  { suffix: '2a', tier: 2, name: 'Agile Thrusters', optMass: 74, cruiseMult: 1.0, turnMult: 1.10, burnDrainMult: 1.0, powerMW: 5.0, mass: 7.5, cost: 2100, factions: null },
  { suffix: '2b', tier: 2, name: 'Cruise Drives', optMass: 78, cruiseMult: 1.10, turnMult: 1.0, burnDrainMult: 0.95, powerMW: 5.0, mass: 8.0, cost: 2100, factions: null },
  { suffix: '3a', tier: 3, name: 'Lamplighter Wayfarer', optMass: 88, cruiseMult: 1.16, turnMult: 1.04, burnDrainMult: 0.85, powerMW: 6.0, mass: 8.5, cost: 6200, factions: ['lamplighter'] },
  { suffix: '3b', tier: 3, name: 'Freehold Vector', optMass: 86, cruiseMult: 1.04, turnMult: 1.16, burnDrainMult: 0.92, powerMW: 6.0, mass: 8.0, cost: 6200, factions: ['freehold'] },
  { suffix: '4a', tier: 4, name: 'Beautiful Slip-Gait', optMass: 98, cruiseMult: 1.14, turnMult: 1.20, burnDrainMult: 0.85, powerMW: 7.5, mass: 7.5, cost: 14500, factions: ['beautiful'] },
  { suffix: '4b', tier: 4, name: 'Ferrous Heavy-Haul', optMass: 125, cruiseMult: 1.05, turnMult: 1.05, burnDrainMult: 0.90, heavyArmorMassMult: 0.50, powerMW: 7.5, mass: 10.0, cost: 14500, factions: ['ferrous'] },
];

for (const sp of DRIVE_SPECS) {
  for (const size of ['S', 'M', 'L']) {
    const sz = size.toLowerCase();
    const cs = SIZE_CORE_SCALE[size];
    const cMult = SIZE_COST_SCALE[size];
    registerModule({
      id: `core_drives_${sz}${sp.suffix}`,
      name: `${sp.name} ${size}${sp.tier}`,
      layer: 'core',
      category: 'core',
      coreKind: 'drives',
      family: 'core_drives',
      familyKey: 'core_drives',
      size,
      tier: sp.tier,
      cost: Math.round(sp.cost * cMult),
      powerMW: r1(sp.powerMW * cs),
      mass: r1(sp.mass * cs),
      optMass: r1(sp.optMass * cs),
      cruiseMult: sp.cruiseMult,
      turnMult: sp.turnMult,
      burnDrainMult: sp.burnDrainMult,
      heavyArmorMassMult: sp.heavyArmorMassMult ?? 1.0,
      factions: sp.factions,
      role: 'Main drive & RCS flight assembly',
    });
  }
}

const SHIELD_SPECS = [
  { suffix: '1', tier: 1, name: 'Stock Emitter', shieldMult: 1.00, screenFraction: 0.40, screenDelay: 3.0, shellDelay: 15.0, regenMult: 1.0, powerMW: 4.0, mass: 6.0, cost: 650, factions: null },
  { suffix: '2a', tier: 2, name: 'Quick-Screen', shieldMult: 1.15, screenFraction: 0.45, screenDelay: 2.2, shellDelay: 14.0, regenMult: 1.10, powerMW: 5.0, mass: 6.5, cost: 2300, factions: null },
  { suffix: '2b', tier: 2, name: 'Deep-Shell', shieldMult: 1.25, screenFraction: 0.30, screenDelay: 3.2, shellDelay: 15.0, regenMult: 1.00, powerMW: 5.0, mass: 7.0, cost: 2300, factions: null },
  { suffix: '3', tier: 3, name: 'Congregation Aegis', shieldMult: 1.42, screenFraction: 0.38, screenDelay: 2.5, shellDelay: 12.0, regenMult: 1.15, powerMW: 6.0, mass: 7.5, cost: 6800, factions: ['congregation'] },
  { suffix: '4', tier: 4, name: 'Unknowable Field Loom', shieldMult: 1.60, screenFraction: 0.42, screenDelay: 1.8, shellDelay: 11.5, regenMult: 1.25, powerMW: 7.5, mass: 7.0, cost: 16000, factions: ['unknowables', 'veridian'] },
];

for (const sp of SHIELD_SPECS) {
  for (const size of ['S', 'M', 'L']) {
    const sz = size.toLowerCase();
    const cs = SIZE_CORE_SCALE[size];
    const cMult = SIZE_COST_SCALE[size];
    registerModule({
      id: `core_shields_${sz}${sp.suffix}`,
      name: `${sp.name} ${size}${sp.tier}`,
      layer: 'core',
      category: 'core',
      coreKind: 'shields',
      family: 'core_shields',
      familyKey: 'core_shields',
      size,
      tier: sp.tier,
      cost: Math.round(sp.cost * cMult),
      powerMW: r1(sp.powerMW * cs),
      mass: r1(sp.mass * cs),
      shieldMult: sp.shieldMult,
      screenFraction: sp.screenFraction,
      screenDelay: sp.screenDelay,
      shellDelay: sp.shellDelay,
      regenMult: sp.regenMult,
      factions: sp.factions,
      role: 'Screen & shell shield generator',
    });
  }
}

const SENSOR_SPECS = [
  { suffix: '1', tier: 1, name: 'Stock Array', scannerTier: 0, lockRangeMult: 1.00, suspicionMult: 1.00, readsSubsystems: false, powerMW: 2.0, mass: 3.0, cost: 300, factions: null },
  { suffix: '2a', tier: 2, name: 'Wolfeye Mk I', scannerTier: 1, lockRangeMult: 1.08, suspicionMult: 0.875, readsSubsystems: false, powerMW: 2.0, mass: 3.0, cost: 400, factions: null },
  { suffix: '2b', tier: 2, name: 'Wolfeye Mk II', scannerTier: 2, lockRangeMult: 1.15, suspicionMult: 0.75, readsSubsystems: false, powerMW: 2.0, mass: 3.2, cost: 900, factions: null },
  { suffix: '3', tier: 3, name: 'Lamplighter Deep-Eye', scannerTier: 3, lockRangeMult: 1.35, suspicionMult: 0.68, readsSubsystems: false, landmarkPing: true, powerMW: 3.5, mass: 3.5, cost: 4200, factions: ['lamplighter', 'veridian'] },
  { suffix: '4', tier: 4, name: 'Assembly Omniscient', scannerTier: 4, lockRangeMult: 1.55, suspicionMult: 0.62, readsSubsystems: true, landmarkPing: true, powerMW: 4.5, mass: 4.0, cost: 11000, factions: ['assembly', 'veridian'] },
];

for (const sp of SENSOR_SPECS) {
  for (const size of ['S', 'M', 'L']) {
    const sz = size.toLowerCase();
    const cs = SIZE_CORE_SCALE[size];
    const cMult = SIZE_COST_SCALE[size];
    registerModule({
      id: `core_sensors_${sz}${sp.suffix}`,
      name: `${sp.name} ${size}${sp.tier}`,
      layer: 'core',
      category: 'core',
      coreKind: 'sensors',
      family: 'core_sensors',
      familyKey: 'core_sensors',
      size,
      tier: sp.tier,
      cost: Math.round(sp.cost * cMult),
      powerMW: r1(sp.powerMW * cs),
      mass: r1(sp.mass * cs),
      scannerTier: sp.scannerTier,
      lockRangeMult: sp.lockRangeMult,
      suspicionMult: sp.suspicionMult,
      readsSubsystems: sp.readsSubsystems,
      landmarkPing: sp.landmarkPing === true,
      factions: sp.factions,
      role: 'Tactical sensor & targeting suite',
    });
  }
}

// ============================================================================
// 8. INTERNAL BAY EQUIPMENT MATRIX (12 Families, T1–T4, Sized S / M / L)
// ============================================================================

function addInternalFamily(familyKey, role, tiers, buildEffects) {
  for (const t of tiers) {
    for (const size of ['S', 'M', 'L']) {
      const sz = size.toLowerCase();
      const cMult = SIZE_COST_SCALE[size];
      const pmMult = SIZE_POWER_MASS_SCALE[size];
      const effMult = SIZE_INTERNAL_SCALE[size];
      registerModule({
        id: `${familyKey}_${sz}${t.tier}`,
        name: `${t.name} ${size}${t.tier}`,
        layer: 'internal',
        category: 'internal',
        family: familyKey,
        familyKey,
        size,
        tier: t.tier,
        cost: Math.round(t.cost * cMult),
        powerMW: r1(t.powerMW * pmMult),
        mass: r1(t.mass * pmMult),
        factions: t.factions ?? null,
        role,
        ...buildEffects(t, effMult, size),
      });
    }
  }
}

addInternalFamily('int_cargo', 'Bulk cargo storage rack', [
  { tier: 1, name: 'Cargo Rack', hold: 10, powerMW: 0, mass: 2.0, cost: 300 },
  { tier: 2, name: 'Cargo Rack', hold: 14, powerMW: 0, mass: 2.5, cost: 600 },
  { tier: 3, name: 'Gilded High-Density Rack', hold: 18, powerMW: 0, mass: 3.0, cost: 2400, factions: ['gilded'] },
  { tier: 4, name: 'Gilded Vault Rack', hold: 24, powerMW: 0, mass: 3.5, cost: 6800, factions: ['gilded'] },
], (t, eff) => ({
  holdBonus: Math.round(t.hold * eff),
}));

addInternalFamily('int_smuggler', 'Concealed mounts & shielded smuggler bay', [
  { tier: 1, name: 'False Bulkhead', hold: 6, bluffBonus: 0, masksContraband: false, powerMW: 1.0, mass: 3.0, cost: 900 },
  { tier: 2, name: 'Shielded Hold', hold: 10, bluffBonus: 0.05, masksContraband: true, powerMW: 1.5, mass: 3.5, cost: 2200 },
  { tier: 3, name: 'Red Ledger Ghost Bay', hold: 14, bluffBonus: 0.15, masksContraband: true, powerMW: 2.0, mass: 4.0, cost: 5200, factions: ['redledger'] },
  { tier: 4, name: 'Gilded Phantom Vault', hold: 18, bluffBonus: 0.25, masksContraband: true, masksHotCargo: true, powerMW: 2.5, mass: 4.5, cost: 12000, factions: ['gilded', 'redledger'] },
], (t, eff) => ({
  holdBonus: Math.round(t.hold * eff),
  concealed: true,
  bluffBonus: t.bluffBonus,
  masksContraband: t.masksContraband,
  masksHotCargo: t.masksHotCargo === true,
}));

addInternalFamily('int_armor', 'Structural hull plating & subsystem bleed resist', [
  { tier: 1, name: 'Steel Plate', hull: 30, bleedResist: 0.10, subsysHp: 0, powerMW: 0, mass: 7.0, cost: 500 },
  { tier: 2, name: 'Composite Plate', hull: 50, bleedResist: 0.18, subsysHp: 0.08, powerMW: 0, mass: 9.0, cost: 1600 },
  { tier: 3, name: 'Ferrous Reactive Plate', hull: 75, bleedResist: 0.28, subsysHp: 0.20, powerMW: 0, mass: 11.0, cost: 4600, factions: ['ferrous'] },
  { tier: 4, name: 'Bastion Monolith Plate', hull: 110, bleedResist: 0.38, subsysHp: 0.35, powerMW: 0, mass: 13.0, cost: 11500, factions: ['ferrous'] },
], (t, eff, size) => ({
  hullBonus: Math.round(t.hull * eff),
  subsysBleedResist: r2(clamp(t.bleedResist * (size === 'S' ? 1 : size === 'M' ? 1.15 : 1.3), 0, 0.55)),
  subsysHpBonus: r2(t.subsysHp * (size === 'S' ? 1 : size === 'M' ? 1.15 : 1.3)),
}));

addInternalFamily('int_shield', 'Auxiliary shield capacitor bank', [
  { tier: 1, name: 'Cap Bank', shield: 25, regenBonus: 0, delayMult: 1.0, powerMW: 3.0, mass: 3.5, cost: 550 },
  { tier: 2, name: 'Cap Bank', shield: 45, regenBonus: 0.10, delayMult: 1.0, powerMW: 4.0, mass: 4.5, cost: 1750 },
  { tier: 3, name: 'Veridian Barrier Bank', shield: 70, regenBonus: 0.18, delayMult: 0.95, powerMW: 5.5, mass: 5.0, cost: 5000, factions: ['veridian'] },
  { tier: 4, name: 'Congregation Sanctuary', shield: 105, regenBonus: 0.25, delayMult: 0.85, powerMW: 7.0, mass: 6.0, cost: 12500, factions: ['congregation'] },
], (t, eff) => ({
  shieldBonus: Math.round(t.shield * eff),
  regenBonus: t.regenBonus,
  shieldDelayMult: t.delayMult,
}));

addInternalFamily('int_heatsink', 'Thermal sink & weapon radiator loop', [
  { tier: 1, name: 'Coolant Loop', heatMax: 18, cool: 2.5, unlockFrac: 0.40, powerMW: 1.0, mass: 3.0, cost: 450 },
  { tier: 2, name: 'Vane Radiator', heatMax: 32, cool: 4.5, unlockFrac: 0.40, powerMW: 1.5, mass: 3.5, cost: 1400 },
  { tier: 3, name: 'Assembly Cryo-Bus', heatMax: 50, cool: 7.0, unlockFrac: 0.36, powerMW: 2.0, mass: 4.0, cost: 4200, factions: ['assembly'] },
  { tier: 4, name: 'Assembly Zero-Sink', heatMax: 75, cool: 10.5, unlockFrac: 0.30, powerMW: 2.5, mass: 4.5, cost: 10500, factions: ['assembly'] },
], (t, eff) => ({
  heatMaxBonus: Math.round(t.heatMax * eff),
  coolPerSecBonus: r1(t.cool * eff),
  overheatUnlockFrac: t.unlockFrac,
}));

addInternalFamily('int_repair', 'Out-of-combat field repair rig', [
  { tier: 1, name: 'Patch Kit', hullSec: 1.5, subsysSec: 2.5, calmDelay: 10, underFire: false, powerMW: 2.0, mass: 4.0, cost: 800 },
  { tier: 2, name: 'Auto-Patcher', hullSec: 2.8, subsysSec: 4.5, calmDelay: 9, underFire: false, powerMW: 3.0, mass: 4.5, cost: 2400 },
  { tier: 3, name: 'Congregation Mender', hullSec: 4.5, subsysSec: 7.0, calmDelay: 7, underFire: false, powerMW: 4.0, mass: 5.0, cost: 6000, factions: ['congregation'] },
  { tier: 4, name: 'Beautiful Symbiont', hullSec: 6.5, subsysSec: 10.0, calmDelay: 5, underFire: true, powerMW: 5.0, mass: 4.5, cost: 14000, factions: ['beautiful', 'congregation'] },
], (t, eff) => ({
  repairHullPerSec: r1(t.hullSec * eff),
  repairSubsysPerSec: r1(t.subsysSec * eff),
  repairCalmDelay: t.calmDelay,
  repairUnderFire: t.underFire,
}));

addInternalFamily('int_refinery', 'Industrial ore refinery hopper', [
  { tier: 1, name: 'Sifter', rate: 0.15, rare: 0, powerMW: 2.0, mass: 4.0, cost: 700 },
  { tier: 2, name: 'Crusher Hopper', rate: 0.28, rare: 0.05, powerMW: 3.0, mass: 5.0, cost: 2100 },
  { tier: 3, name: 'Veridian Assay Mill', rate: 0.42, rare: 0.15, powerMW: 4.0, mass: 5.5, cost: 5500, factions: ['veridian'] },
  { tier: 4, name: 'Ferrous Deep-Smelter', rate: 0.60, rare: 0.25, powerMW: 5.0, mass: 6.5, cost: 13000, factions: ['ferrous'] },
], (t, _eff, size) => ({
  miningRateBonus: r2(t.rate * (size === 'S' ? 1 : size === 'M' ? 1.25 : 1.5)),
  rareOreBonus: r2(t.rare * (size === 'S' ? 1 : size === 'M' ? 1.2 : 1.4)),
}));

addInternalFamily('int_stealth', 'Cold-running signature & espionage baffle rig', [
  { tier: 1, name: 'Baffle Vent', lockCut: 0.18, suspCut: 0.18, powerMW: 2.0, mass: 3.0, cost: 750 },
  { tier: 2, name: 'Shadow Shroud', lockCut: 0.30, suspCut: 0.30, powerMW: 3.0, mass: 3.5, cost: 2200 },
  { tier: 3, name: 'Red Ledger Veil', lockCut: 0.42, suspCut: 0.35, slowerAggro: true, powerMW: 4.0, mass: 4.0, cost: 5800, factions: ['redledger'] },
  { tier: 4, name: 'Unknowable Hush Rig', lockCut: 0.55, suspCut: 0.45, slowerAggro: true, lockBreak: true, powerMW: 5.0, mass: 4.0, cost: 13500, factions: ['unknowables', 'redledger'] },
], (t, _eff, size) => {
  const boost = size === 'S' ? 1 : size === 'M' ? 1.08 : 1.16;
  return {
    lockRangeMult: r2(clamp(1 - t.lockCut * boost, 0.30, 1.0)),
    suspicionMult: r2(clamp(1 - t.suspCut * boost, 0.35, 1.0)),
    slowerAggro: t.slowerAggro === true,
    lockBreak: t.lockBreak === true,
  };
});

addInternalFamily('int_cabin', 'Passenger berth & fare cabin', [
  { tier: 1, name: 'Berth', seats: 4, fare: 0, powerMW: 1.0, mass: 3.5, cost: 500 },
  { tier: 2, name: 'Transit Cabin', seats: 8, fare: 0.10, powerMW: 1.5, mass: 4.5, cost: 1600 },
  { tier: 3, name: 'Congregation Pilgrim Deck', seats: 14, fare: 0.20, powerMW: 2.0, mass: 5.5, cost: 4400, factions: ['congregation'] },
  { tier: 4, name: 'Gilded Stateroom', seats: 20, fare: 0.35, powerMW: 2.5, mass: 6.0, cost: 11000, factions: ['gilded'] },
], (t, eff) => ({
  seatsBonus: Math.round(t.seats * eff),
  fareBonus: t.fare,
}));

addInternalFamily('int_brig', 'Reinforced prisoner holding cells', [
  { tier: 1, name: 'Holding Cells', cap: 4, handover: 0.10, standing: 0, powerMW: 1.0, mass: 4.0, cost: 600 },
  { tier: 2, name: 'Bounty Brig', cap: 8, handover: 0.20, standing: 0, powerMW: 1.5, mass: 5.0, cost: 1800 },
  { tier: 3, name: 'Freehold Marshal Brig', cap: 12, handover: 0.30, standing: 1, powerMW: 2.0, mass: 6.0, cost: 4800, factions: ['freehold'] },
  { tier: 4, name: 'Veridian Detainer', cap: 18, handover: 0.45, standing: 1, powerMW: 2.5, mass: 7.0, cost: 11500, factions: ['veridian'] },
], (t, eff) => ({
  brigCapacity: Math.round(t.cap * eff),
  handoverBonus: t.handover,
  standingBonus: t.standing,
}));

addInternalFamily('int_chaff', 'Automatic anti-missile countermeasure bay', [
  { tier: 1, name: 'Flare Tube', charges: 4, spoof: 0.60, antiHeavy: false, powerMW: 1.0, mass: 2.5, cost: 650 },
  { tier: 2, name: 'Chaff Pod', charges: 6, spoof: 0.75, antiHeavy: false, powerMW: 1.5, mass: 3.0, cost: 1800 },
  { tier: 3, name: 'Freehold Decoy Bus', charges: 9, spoof: 0.85, antiHeavy: false, powerMW: 2.0, mass: 3.5, cost: 4500, factions: ['freehold'] },
  { tier: 4, name: 'Assembly Prism Array', charges: 12, spoof: 0.92, antiHeavy: true, powerMW: 2.5, mass: 4.0, cost: 10800, factions: ['assembly'] },
], (t, eff) => ({
  chaffCharges: Math.round(t.charges * eff),
  spoofChance: t.spoof,
  antiHeavy: t.antiHeavy,
}));

addInternalFamily('int_ammo', 'Expanded ballistic & ordnance magazine', [
  { tier: 1, name: 'Feed Drum', ammo: 0.35, rof: 0, powerMW: 0, mass: 3.5, cost: 450 },
  { tier: 2, name: 'Auto-Loader', ammo: 0.65, rof: 0.08, powerMW: 1.0, mass: 4.5, cost: 1400 },
  { tier: 3, name: 'Ferrous Munitions Bay', ammo: 1.00, rof: 0.14, powerMW: 1.5, mass: 5.5, cost: 4200, factions: ['ferrous'] },
  { tier: 4, name: 'Bastion Arsenal', ammo: 1.50, rof: 0.20, powerMW: 2.0, mass: 6.5, cost: 10500, factions: ['ferrous'] },
], (t, _eff, size) => ({
  ammoBonus: r2(t.ammo * (size === 'S' ? 1 : size === 'M' ? 1.25 : 1.5)),
  rofBonus: r2(t.rof * (size === 'S' ? 1 : size === 'M' ? 1.1 : 1.2)),
}));

registerModule({
  id: 'int_automine',
  name: 'Automine Computer S1',
  layer: 'internal',
  category: 'internal',
  family: 'int_automine',
  familyKey: 'int_automine',
  size: 'S',
  tier: 1,
  cost: 650,
  powerMW: 1.0,
  mass: 1.5,
  factions: null,
  role: 'Autonomous system-wide asteroid mining computer',
  hasAutomine: true,
});

/** Complete frozen null-prototype module catalog. */
export const MODULE_CATALOG = Object.freeze(rawModules);
export const MODULE_IDS = Object.freeze(Object.keys(MODULE_CATALOG));

/** True iff id is a valid own module key in MODULE_CATALOG (prototype-safe). */
export function isValidModuleId(id) {
  if (typeof id !== 'string' || !id || id.length > MODULE_ID_MAX) return false;
  if (RESERVED_KEYS.has(id)) return false;
  return Object.hasOwn(MODULE_CATALOG, id);
}

/** Return frozen catalog entry for id, or null if unknown/invalid. */
export function getModule(id) {
  return isValidModuleId(id) ? MODULE_CATALOG[id] : null;
}

/** Standing floor required to buy a module at a yard. */
export function minRepForModule(id) {
  const mod = getModule(id);
  return mod ? mod.minRep : 0;
}

/**
 * Standing multiplier for yard module purchases:
 * - Sworn (tier >= 3): 0.85 (-15%)
 * - Trusted (tier >= 2): 0.90 (-10%)
 * - Known (tier >= 1): 0.95 (-5%)
 * - Neutral Stranger (0..9): 1.00
 * - Mildly negative / hostile (< 0): 1.20 (+20% surcharge; basic T1–T2 refits
 *   stay open down to BASIC_REFIT_MIN_REP = -15, Issue #506).
 */
export function moduleStandingMult(rep = 0) {
  const r = typeof rep === 'number' && Number.isFinite(rep) ? rep : 0;
  if (r < 0) return 1 + HOSTILE_REFIT_SURCHARGE;
  const rank = rankFor(r);
  if (rank.tier >= 3) return 0.85;
  if (rank.tier >= 2) return 0.90;
  if (rank.tier >= 1) return 0.95;
  return 1;
}

/**
 * Authored standing-adjusted buy price for a module (5/10/15% positive rank
 * discounts, +20% surcharge below standing 0). Returns null for unknown ids.
 */
export function modulePrice(id, rep = 0) {
  const mod = getModule(id);
  if (!mod || !Number.isFinite(mod.cost) || mod.cost < 0) return null;
  return Math.round(mod.cost * moduleStandingMult(rep));
}

/**
 * Anti-arbitrage resale price: flat 60% of authored list price (rounded down),
 * strictly below the 85% Sworn purchase price floor.
 */
export function moduleResalePrice(id) {
  const mod = getModule(id);
  if (!mod || !Number.isFinite(mod.cost) || mod.cost < 0) return null;
  return Math.floor(mod.cost * MODULE_RESALE_RATE);
}

/**
 * Check whether moduleId can legally mount in (classKey, slotId).
 * Enforces layer match, S/M/L down-fitting rule, and mountType compatibility.
 */
export function canFitModule(classKey, slotId, moduleId) {
  const slot = getHullSlot(classKey, slotId);
  const mod = getModule(moduleId);
  if (!slot || !mod) return false;
  if (slot.layer !== mod.layer) return false;
  if (!sizeFits(mod.size, slot.size)) return false;

  if (slot.layer === 'core') {
    return mod.coreKind === slot.coreKind;
  }
  if (slot.layer === 'internal') {
    return true;
  }
  if (slot.layer === 'hardpoint') {
    const wk = mod.weaponKind;
    switch (slot.mountType) {
      case 'fixed':
        return wk === 'fixed' || wk === 'mining';
      case 'flex':
        return wk === 'fixed'
          || wk === 'mining'
          || wk === 'utility_beam'
          || (wk === 'ordnance' && mod.family !== 'torpedo' && mod.size === 'S');
      case 'ordnance':
        if (wk === 'ordnance') return true;
        if (slot.allowFlex === true) {
          return wk === 'fixed' || wk === 'mining' || wk === 'utility_beam';
        }
        return (wk === 'fixed' || wk === 'mining') && isSizeSmaller(mod.size, slot.size);
      case 'turret':
        return wk === 'turret' || wk === 'turret_pd' || wk === 'turret_util';
      case 'utility':
        return wk === 'utility_aft'
          || wk === 'utility_beam'
          || wk === 'mining'
          || wk === 'turret_pd';
      default:
        return false;
    }
  }
  return false;
}

/**
 * List purchasable yard stock for a dock's faction and the player's standing.
 * - Every dock (including independent/hollow) stocks universal T1–T2 baseline gear.
 * - Major faction yards additionally stock their T3 exclusives (Known/Trusted) and
 *   T4 exclusives (Sworn, unless opts.capital === false).
 * - Returned entries include price, resalePrice, minRep, and eligible flag.
 */
export function yardModulesFor(faction, rep = 0, opts = {}) {
  if (typeof faction !== 'string' || !faction || RESERVED_KEYS.has(faction)) return [];
  const isYardFaction = YARD_FACTIONS.has(faction);
  const isUniversalDock = UNIVERSAL_DOCK_FACTIONS.has(faction);
  if (!isYardFaction && !isUniversalDock) return [];

  const r = typeof rep === 'number' && Number.isFinite(rep) ? rep : 0;
  const allowCapital = opts.capital !== false;
  const includeLocked = opts.includeLocked !== false;
  const out = [];

  for (const id of MODULE_IDS) {
    const mod = MODULE_CATALOG[id];
    let stocked = false;
    if (mod.tier <= 2 && !mod.factions) {
      stocked = true;
    } else if (mod.tier === 3) {
      if (mod.stockAnywhere === true) stocked = true;
      else if (isYardFaction && mod.factions && mod.factions.includes(faction)) stocked = true;
    } else if (mod.tier === 4 && allowCapital && isYardFaction) {
      if (mod.stockCapitals === true) stocked = true;
      else if (mod.factions && mod.factions.includes(faction)) stocked = true;
    }
    if (!stocked) continue;

    const eligible = r >= mod.minRep;
    if (!includeLocked && !eligible) continue;

    out.push({
      ...mod,
      price: modulePrice(id, r),
      resalePrice: moduleResalePrice(id),
      minRep: mod.minRep,
      eligible,
    });
  }
  return out;
}
