/**
 * RIMWARD web — shared simulation core. Pure data + math, no three.js, no DOM.
 * Every gameplay constant traces to docs/rimward-game-elements-omp.md (noted
 * as §). Numbers scaled ×1.5 from doc m/s to our world units (player cruise
 * 120 u/s = doc 80 m/s). Issue #340 (system scale/population Phase 3): the
 * playable system extent is ×2 on x/z, so cruise/burn are doubled here to keep
 * crossing times at their pre-Phase-3 values (player cruise 240 u/s = doc
 * 160 m/s); creep, turn and stop time stay authored so docking precision and
 * the turn-rate caps are unchanged.
 *
 * This file is READ-ONLY for feature workers: import, don't modify. If a
 * worker needs a change here, it must report back instead.
 * Wave 68 PR0 is the exclusive writer of WEAPONS and MOUNT_TABLE catalog rows.
 * Wave 92 BIO-04 writes WEAPONS.psionic only (OwnerDecisionsWave92.md).
 * Wave 94 writes POWER and WEAPONS.psionic.powerPerShot (OwnerDecisionsWave94.md).
 */

// Wave 19 (100-system rim): authored systems live in authored-systems.js,
// generated systems in galaxy.generated.js (scripts/generate-galaxy.mjs —
// deterministic, seeded; it also derives its authored stubs from
// authored-systems.js so the two never drift). The SYSTEMS spread below lists
// the authored six first so their key order leads; generator validation
// rejects generated/authored id collisions, so no authored record is ever
// overwritten by the merge.
import { GENERATED_SYSTEMS } from './galaxy.generated.js';
import { AUTHORED_SYSTEMS } from './authored-systems.js';
import { isUnknowable } from './faction-style.js';

// ---------- Ranges (units) ----------
export const U = {
  ENCOUNTER_BUBBLE: 800, // §6.8 "8 km" scaled
  INSTANTIATE_RANGE: 1600, // §8.6 records become live ships (widened for X4 mega-stations)
  DEINSTANTIATE_RANGE: 2400, // hysteresis on removal
  DOCK_RANGE: 340, // one-key docking envelope around 8x mega-station core (+ open +X bay)
  SCOOP_RANGE: 10,
  TARGET_RANGE: 600, // §6.2 ~4 km scaled
  WEAPON_EXCHANGE: 500, // effective exchanges 300–800 m scaled
};

// ---------- Ship classes (§5.3, ×1.5) ----------
export const SHIP_CLASSES = {
  // X4 two-gear flight model: slower, weighty local maneuvering speeds so 4.5 km
  // stations, 400 u gates, and freighters feel monumental, paired with a spool-up
  // Travel Drive (`travel`) for brisk 15-35 s crossings across 80-150 km sectors.
  light: { cruise: 95, burn: 190, travel: 1600, creep: 14, stopTime: 2.0, turn: 1.55, hull: 100, shield: 100, engine: 100, cargo: 20, role: 'player' },
  heavy: { cruise: 72, burn: 144, travel: 1250, creep: 10, stopTime: 2.6, turn: 1.05, hull: 160, shield: 140, engine: 120, cargo: 48, role: 'combat' },
  freighter: { cruise: 48, burn: 96, travel: 980, creep: 8, stopTime: 3.8, turn: 0.65, hull: 220, shield: 120, engine: 140, cargo: 160, role: 'trade' },
  ace: { cruise: 112, burn: 224, travel: 1850, creep: 16, stopTime: 1.8, turn: 1.9, hull: 140, shield: 160, engine: 120, cargo: 20, role: 'ace' },
  cutter: { cruise: 85, burn: 170, travel: 1450, creep: 12, stopTime: 2.2, turn: 1.45, hull: 80, shield: 80, engine: 90, cargo: 32, role: 'pirate' },
  frigate: { cruise: 30, burn: 60, travel: 740, creep: 5, stopTime: 5.5, turn: 0.32, hull: 900, shield: 600, engine: 300, cargo: 80, role: 'capital' },
};

/** X4-style Travel Drive tuning (session-only; never persisted). */
export const TRAVEL_DRIVE = Object.freeze({
  spoolSeconds: 2.2,
  accelRate: 1.35, // smooth thrust ramp while engaged
  coastDamping: 0.55, // graceful X4 deceleration glide on disengage
  turnMult: 0.34, // high-speed turning weight
  fovKick: 15,
  highwayFovKick: 21,
  highwayCruise: 3400, // u/s (~12.4 km/s) inside an orbital highway ring
  proximityRange: 1350, // gentle safety disengage when diving fast at mega-station core
  interruptCooldown: 3.0,
});

/** Outfitter hold racks. Extra on top of class cargo. Not persisted as a count. */
export const HOLD_RACK_STEP = 10;
export const HOLD_RACK_MAX = 2;

/** Authored class hold. Unknown classKey → light 20. */
export function cargoHoldFor(classKey) {
  const cls = Object.prototype.hasOwnProperty.call(SHIP_CLASSES, classKey)
    ? SHIP_CLASSES[classKey]
    : SHIP_CLASSES.light;
  const n = cls?.cargo;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 20;
}

/** Class hold plus two outfitter racks. */
export function cargoHoldMax(classKey) {
  return cargoHoldFor(classKey) + HOLD_RACK_STEP * HOLD_RACK_MAX;
}

// ---------- Yard repair pricing (§12 repair bays) ----------
// UU per integrity point restored, per channel. Hull is structural and dear;
// screens are cheap laminate; shell and engine sit between. Cost scales
// strictly and linearly with the integrity missing, so damage severity IS the
// amount down — there is no separate surcharge band above it.
export const REPAIR_RATES = Object.freeze({
  hull: 0.9,
  screen: 0.3,
  shell: 0.5,
  engine: 0.6,
  weapons: 0.55,
  shields: 0.5,
  sensors: 0.45,
});

// Issue #208 owner decision: repair scales with hull class and damage taken,
// never with cargo value. A bigger hull is dearer to make whole than its larger
// maxima alone would price it. station.js applies this BEFORE the per-channel
// ceil, composed with the existing epic and faction repair multipliers.
export const REPAIR_CLASS_MULT = Object.freeze({
  light: 3, cutter: 3, heavy: 4, ace: 5, freighter: 6, frigate: 8,
});

/**
 * Authored class repair multiplier. Unknown, unauthored or non-finite
 * classKey → light, the same own-property discipline as cargoHoldFor. Hull kind
 * is not consulted: a living hull of a class pays its class rate.
 */
export function repairClassMultiplier(classKey) {
  const m = Object.prototype.hasOwnProperty.call(REPAIR_CLASS_MULT, classKey)
    ? REPAIR_CLASS_MULT[classKey]
    : REPAIR_CLASS_MULT.light;
  return typeof m === 'number' && Number.isFinite(m) && m > 0 ? m : REPAIR_CLASS_MULT.light;
}

// Seat counts are the mass law. Do not persist. Unknown classKey → light at
// weapon-fit.js call sites — never by mutating this table.
export const MOUNT_TABLE = Object.freeze({
  light: Object.freeze({ general: 2, mining: 1, scanner: 1, qship: 1, missile: 0, turret: 0 }),
  cutter: Object.freeze({ general: 2, mining: 1, scanner: 1, qship: 1, missile: 0, turret: 0 }),
  freighter: Object.freeze({ general: 2, mining: 1, scanner: 1, qship: 1, missile: 0, turret: 0 }),
  heavy: Object.freeze({ general: 2, mining: 1, scanner: 1, qship: 1, missile: 2, turret: 2 }),
  ace: Object.freeze({ general: 2, mining: 1, scanner: 1, qship: 1, missile: 2, turret: 1 }),
  frigate: Object.freeze({ general: 2, mining: 1, scanner: 1, qship: 1, missile: 4, turret: 4 }),
});

// ---------- Mining ladder (§10.3, wave 51) ----------
// Four cutting heads, bought in order at any station outfitter. `tier` is the
// ORE_TYPES.hardness a head can cut: a rock harder than the installed tier
// scatters the beam and yields nothing (combat.js emits 'mineBlocked').
// Index in this array IS ctx.world.miningLaser (0..3) — the persisted ladder
// position, same discipline as ctx.world.scanner. extractPerSec is the raw
// units/second before ORE_TYPES.extractResist divides it, so a Mk IV on soft
// rawOre is genuinely fast and a Mk IV on wakeglass is merely possible.
export const MINING_LASERS = [
  {
    key: 'mk1', name: 'Mining laser Mk I', tier: 1,
    extractPerSec: 1.2, range: 140, heatPerShot: 2, damage: 4, cost: 0,
    beamColor: 0x51ff9e, coreColor: 0xd8fff0, beamWidth: 0.22,
    line: 'The stock head. It chews soft rock and complains about the rest.',
  },
  {
    key: 'mk2', name: 'Bore laser Mk II', tier: 2,
    extractPerSec: 2.0, range: 175, heatPerShot: 2.6, damage: 6, cost: 1400,
    beamColor: 0x6effc4, coreColor: 0xe8fff4, beamWidth: 0.26,
    line: 'Bore head seated. Slag iron and brine ice come apart now.',
  },
  {
    key: 'mk3', name: 'Ferrous cutting head Mk III', tier: 3,
    extractPerSec: 3.1, range: 210, heatPerShot: 3.4, damage: 9, cost: 4200,
    beamColor: 0xa8ff9e, coreColor: 0xf4ffe8, beamWidth: 0.30,
    line: 'Hegemony pattern, stamped and billed. Salt, gildvein and emberglass open to it.',
  },
  {
    key: 'mk4', name: 'Deepcore lance Mk IV', tier: 4,
    extractPerSec: 4.4, range: 250, heatPerShot: 4.2, damage: 13, cost: 11000,
    beamColor: 0xfff0a8, coreColor: 0xffffff, beamWidth: 0.34,
    line: 'A lance, not a laser. Nothing in the rim is harder than what it will open.',
  },
];

/** Installed head for a persisted ladder position; out-of-range heals to Mk I. */
export function miningLaserFor(tier) {
  const i = Number.isInteger(tier) ? tier : 0;
  return MINING_LASERS[i] ?? MINING_LASERS[0];
}

// ---------- Weapons (§6.3; ×1.5 pre-Phase-3, ×2 again for issue #340) ----------
// Issue #340 (system scale/population Phase 3, P5a): the playable extent and
// ship speeds are uniformly x2. Combat projectile speed and range scale with
// them so the relative dogfight envelope is unchanged; damage/rof/heat stay.
export const WEAPONS = {
  cannon: { name: 'Energy cannon', damage: 8, rof: 6, speed: 1800, range: 1000, heatPerShot: 4, family: 'energy' },
  disruptor: { name: 'Disruptor', damage: 10, rof: 2.5, speed: 1400, range: 700, heatPerShot: 6, family: 'disruptor', shieldMult: 2, engineMult: 2, hullMult: 0.25 },
  // Wave 51: the 'mining' family entry IS the stock Mk I head, derived from
  // MINING_LASERS[0] so the ladder is the single source of truth. applyHit
  // resolves damage families by this key, and combat.js reads the INSTALLED
  // head via miningLaserFor(ctx.world.miningLaser) — never this row's numbers.
  mining: {
    name: MINING_LASERS[0].name, damage: MINING_LASERS[0].damage, rof: 4, speed: 0,
    range: MINING_LASERS[0].range, heatPerShot: MINING_LASERS[0].heatPerShot,
    family: 'mining', beam: true, extractPerSec: MINING_LASERS[0].extractPerSec,
  },
  missile: {
    name: 'Dart rack', damage: 22, rof: 0.45, speed: 520, range: 1440, heatPerShot: 14,
    family: 'missile',
    // rad/s; below cutter.turn 1.5 so a cutter can still cut the dart.
    turn: 0.85,
  },
  turret: {
    name: 'Auto turret', damage: 4, rof: 3, speed: 1600, range: 760, heatPerShot: 2,
    family: 'energy',
  },
  // Wave 92 BIO-04: Digit 5 projectile. Not beam, not seeker. Owner numbers.
  psionic: {
    name: 'Psionic bolt', damage: 12, rof: 3, speed: 1040, range: 840, heatPerShot: 8,
    powerPerShot: 10,
    family: 'psionic',
  },
};
export const HEAT = { max: 100, coolPerSec: 12, overheatUnlockAt: 40 }; // §6.3 heat-limited
export const POWER = { max: 100, regenPerSec: 8, afterburnerPerSec: 16, afterburnerMin: 15 };

// Session-only agent tuning; never persisted on ship records.
// Issue #267: reengage 2s — the ~1.5-2s nose realignment after an evade excursion
// must fit inside the fire window, or a shooter that lands a hit per episode starves
// the lease of fire time even after the hit-triggered re-entry bypass was removed.
// Issue #502: gate shield-depletion withdrawal on wounded hull (defensesHull 0.6)
// so an initial shield break at 89% hull does not turn the stern into enemy fire,
// and bound stalled evade-stance break-off attempts (maxBreakOff 6s without
// brisk separation >15 u/s, 12s hard cap, 8s retry cooldown).
export const REACTIVE_DEFENSE = Object.freeze({ hull: 0.4, engine: 0.3, defenses: 0.1,
  defensesHull: 0.6, heatHigh: 0.9, heatLow: 0.75, cueAge: 0.25, minEpisode: 1, maxEpisode: 3,
  quiet: 0.75, reengage: 2, driftTime: 0.35, burnTime: 0.5,
  maxBreakOff: 6, breakOffSepSpeed: 15, withdrawalRetry: 8 });

// ---------- Defense model (§6.4/§6.5 + Phase 4 #444 grouped subsystems) ----------
export const SUBSYSTEM_KEYS = Object.freeze(['engine', 'weapons', 'shields', 'sensors']);
const SUBSYSTEM_SET = new Set(SUBSYSTEM_KEYS);

export const DEFENSE = {
  screenFraction: 0.4, // outer layer share of total shield
  screenRechargeDelay: 3, // s after last hit
  screenRechargeTime: 12, // s to full
  shellRechargeDelay: 15, // s clean out-of-combat interval
  shellRechargeTime: 20, // s to full — inner layer recovers slower than screen
  engineOutAt: 0.3, // subsystem offline integrity fraction (<= 30%)
  subsysOutAt: 0.3, // alias for 4-channel offline threshold
  subsysDegradedAt: 0.5, // degraded when 30% < f < 50%
  subsysRebootFrac: 0.35, // out-of-combat reboot floor (35%)
  weaponsRebootDelay: 12, // s without hit before weapons reboot to 35%
  shieldsRebootDelay: 15, // s calm before shields emitter reboots to 35%
  sensorsRebootDelay: 10, // s calm before sensors reboot to 35%
  aftEngineMult: 2, // aft hits ×2 engine damage
  foreBleedFrac: 0.3, // fore hits 30% bleed to weapons (or sensors when hull < 50%)
  flankBleedFrac: 0.25, // flank hits 25% bleed to shields or weapons
  disableAtHull: 0.15, // non-boss ships disable instead of exploding
  overkillSeconds: 2, // continued fire destroys a disabled ship
  playerHitPadding: 1.25, // player projectiles vs NPCs §6.1
};

/**
 * Pure 3-state classifier for one grouped subsystem channel:
 *   'ok'  -> Nominal  (f >= 50%)
 *   'dmg' -> Degraded (30% < f < 50%)
 *   'out' -> Offline  (f <= 30% or *Out === true)
 * Missing/non-finite fields on minimal legacy fixtures fail safe to 'ok'.
 */
export function subsystemStatus(state, channel) {
  if (!state || typeof state !== 'object' || !SUBSYSTEM_SET.has(channel)) return 'ok';
  if (state[channel + 'Out'] === true) return 'out';
  const max = state[channel + 'Max'];
  const cur = state[channel];
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(cur)) return 'ok';
  const f = cur / max;
  if (f <= DEFENSE.engineOutAt) return 'out';
  if (f < DEFENSE.subsysDegradedAt) return 'dmg';
  return 'ok';
}

/**
 * Create a ship state record (player or NPC).
 * Screen = outer 40% of shield, Shell = inner 60% (§6.4).
 * Phase 4 (#444): 4 grouped subsystem channels (engine, weapons, shields, sensors).
 */
export function createShipState(classKey, opts = {}) {
  const cls = SHIP_CLASSES[classKey];
  const screenMax = Math.round(cls.shield * DEFENSE.screenFraction);
  return {
    classKey,
    name: opts.name ?? cls.role,
    faction: opts.faction ?? 'independent',
    hull: cls.hull, hullMax: cls.hull,
    screen: screenMax, screenMax,
    shell: cls.shield - screenMax, shellMax: cls.shield - screenMax,
    engine: cls.engine, engineMax: cls.engine,
    weapons: cls.engine, weaponsMax: cls.engine,
    shields: cls.engine, shieldsMax: cls.engine,
    sensors: cls.engine, sensorsMax: cls.engine,
    heat: 0, overheated: false,
    power: POWER.max,
    lastHitAt: -1e9, lastCombatAt: -1e9,
    engineOut: false, weaponsOut: false, shieldsOut: false, sensorsOut: false,
    disabled: false, destroyed: false, surrendered: false,
    disabledDamage: 0, disabledSince: null,
    cargo: opts.cargo ?? [], // [{ commodity, units }]
    bookValue: cls.hull * 12, // UU, for ransom/prize math §7.8
    bounty: opts.bounty ?? 0,
    resolve: opts.resolve ?? 70, // NPC willingness §7.2
    personality: opts.personality ?? (Math.random() * 20 - 10), // ±10 modest adjust
  };
}

// Phase 3 (#443): baseline family damage profiles for the expanded 16-family
// catalog. Preserves exact WEAPONS keys for legacy/NPC callers while allowing
// applyHit to resolve new families cleanly even without an explicit module row.
export const WEAPON_FAMILY_DEFAULTS = Object.freeze({
  energy: Object.freeze({ shieldMult: 1, hullMult: 1, engineMult: 1 }),
  beam: Object.freeze({ beam: true, shieldMult: 1, hullMult: 1, engineMult: 1 }),
  plasma: Object.freeze({ shieldMult: 1, hullMult: 1.2, engineMult: 1 }),
  kinetic: Object.freeze({ shieldMult: 0.75, hullMult: 1.35, engineMult: 1 }),
  rail: Object.freeze({ shieldMult: 1, hullMult: 1, engineMult: 1.2, subsysMult: 1.2 }),
  flak: Object.freeze({ shieldMult: 1, hullMult: 1, engineMult: 1 }),
  disruptor: Object.freeze({ shieldMult: 2, hullMult: 0.25, engineMult: 2 }),
  emp: Object.freeze({ shieldMult: 1.8, hullMult: 0.15, engineMult: 2.0, subsysMult: 2.0 }),
  mining: Object.freeze({ beam: true, shieldMult: 1, hullMult: 1, engineMult: 1 }),
  tractor: Object.freeze({ beam: true, shieldMult: 0, hullMult: 0, engineMult: 0 }),
  missile: Object.freeze({ shieldMult: 1, hullMult: 1, engineMult: 1 }),
  torpedo: Object.freeze({ shieldMult: 1.1, hullMult: 1.25, engineMult: 1.1 }),
  swarm: Object.freeze({ shieldMult: 1, hullMult: 1, engineMult: 1 }),
  mine: Object.freeze({ shieldMult: 1, hullMult: 1.1, engineMult: 1.2 }),
  turret_energy: Object.freeze({ shieldMult: 1, hullMult: 1, engineMult: 1 }),
  turret_pd: Object.freeze({ shieldMult: 1, hullMult: 0.85, engineMult: 1 }),
  turret_kinetic: Object.freeze({ shieldMult: 0.75, hullMult: 1.3, engineMult: 1 }),
  psionic: Object.freeze({ shieldMult: 1, hullMult: 1, engineMult: 1 }),
});

/**
 * Apply a hit. Returns an array of event descriptors (may be empty).
 * facet: 'fore'|'aft'|'flank' — determined by attacker geometry at call site.
 * preferSubsystem: Phase 4 (#444) player subsystem-select after shields
 * ('engine'|'weapons'|'shields'|'sensors'); skips hull on that hit until *Out.
 * preferEngine: Wave 100 backward-compatible alias for preferSubsystem: 'engine'.
 * NPC shots must pass false/null/omit.
 * Optional weapon/override fields carry Phase 3 T1-T4 multipliers, shell
 * pierce, power drain, EMP stall, resolve shock, and armor bleed resist.
 */
export function applyHit(state, {
  damage,
  family = 'energy',
  facet = 'fore',
  now,
  preferEngine = false,
  preferSubsystem = null,
  weapon = null,
  shieldMult: optShieldMult,
  hullMult: optHullMult,
  engineMult: optEngineMult,
  subsysMult: optSubsysMult,
  shieldPierce: optShieldPierce,
  beam: optBeam,
  powerDrain: optPowerDrain,
  stallSec: optStallSec,
  resolveShock: optResolveShock,
  engineDrag: optEngineDrag,
  sensorBlind: optSensorBlind,
}) {
  const w = Object.hasOwn(WEAPONS, family)
    ? WEAPONS[family]
    : (Object.hasOwn(WEAPON_FAMILY_DEFAULTS, family) ? WEAPON_FAMILY_DEFAULTS[family] : {});
  const isBeam = optBeam === true || weapon?.beam === true || w.beam === true;
  // Unknowable fields couple only to beam weapons; a projectile miss must
  // not stall screen/shell recharge.
  if (isUnknowable(state.faction) && !isBeam) return [];
  const events = [];
  state.lastHitAt = now;
  state.lastCombatAt = now;

  const shieldMult = optShieldMult ?? weapon?.shieldMult ?? w.shieldMult ?? 1;
  const hullMult = optHullMult ?? weapon?.hullMult ?? w.hullMult ?? 1;
  const engineMult = optEngineMult ?? weapon?.engineMult ?? weapon?.subsysMult ?? w.engineMult ?? w.subsysMult ?? 1;
  const subsysMult = optSubsysMult ?? optEngineMult ?? weapon?.subsysMult ?? weapon?.engineMult ?? w.subsysMult ?? w.engineMult ?? 1;
  const rawPierce = optShieldPierce ?? weapon?.shieldPierce ?? w.shieldPierce ?? 0;
  const shieldPierce = Number.isFinite(rawPierce) ? Math.max(0, Math.min(0.6, rawPierce)) : 0;
  const bleedResist = Number.isFinite(state.subsysBleedResist)
    ? Math.max(0, Math.min(0.75, state.subsysBleedResist))
    : 0;
  const isEmp = family === 'emp' || weapon?.family === 'emp';
  const engineDrag = optEngineDrag === true || weapon?.engineDrag === true;
  const sensorBlind = optSensorBlind === true || weapon?.sensorBlind === true;

  const wantedSubsys = (typeof preferSubsystem === 'string' && SUBSYSTEM_SET.has(preferSubsystem))
    ? preferSubsystem
    : (preferEngine === true ? 'engine' : null);

  const canTargetSubsys = (ch) => !!(
    ch
    && state[ch + 'Out'] !== true
    && Number.isFinite(state[ch + 'Max'])
    && state[ch + 'Max'] > 0
    && Number.isFinite(state[ch])
  );

  const damageSubsys = (ch, rawDmg) => {
    if (!(rawDmg > 0) || !canTargetSubsys(ch)) return;
    const max = state[ch + 'Max'];
    state[ch] = Math.max(0, state[ch] - rawDmg);
    if (state[ch] / max <= DEFENSE.engineOutAt) {
      state[ch + 'Out'] = true;
      if (ch === 'engine') events.push({ type: 'engineOut' });
      else events.push({ type: 'subsysOut', part: ch });
    }
  };

  // Pick flank bleed channel deterministically (no RNG): prefer shields while
  // intact and at >= weapons fraction, else weapons (or whichever is still online).
  const pickFlankChannel = () => {
    const shdUp = canTargetSubsys('shields');
    const wpnUp = canTargetSubsys('weapons');
    if (shdUp && !wpnUp) return 'shields';
    if (wpnUp && !shdUp) return 'weapons';
    if (!shdUp && !wpnUp) return null;
    const shdFrac = state.shields / state.shieldsMax;
    const wpnFrac = state.weapons / state.weaponsMax;
    return shdFrac >= wpnFrac ? 'shields' : 'weapons';
  };

  const applyDirectionalBleed = (rawAmt, resistMul) => {
    if (!(rawAmt > 0) || family === 'impact') return;
    if (facet === 'aft') {
      damageSubsys('engine', rawAmt * engineMult * DEFENSE.aftEngineMult * resistMul);
    } else if (facet === 'fore') {
      const hullFrac = (Number.isFinite(state.hullMax) && state.hullMax > 0 && Number.isFinite(state.hull))
        ? state.hull / state.hullMax
        : 1;
      const foreCh = hullFrac < 0.5 ? 'sensors' : 'weapons';
      damageSubsys(foreCh, rawAmt * DEFENSE.foreBleedFrac * subsysMult * resistMul);
    } else if (facet === 'flank') {
      const flankCh = pickFlankChannel();
      if (flankCh) {
        damageSubsys(flankCh, rawAmt * DEFENSE.flankBleedFrac * subsysMult * resistMul);
      }
    }
    if (facet !== 'aft' && (isEmp || engineDrag)) {
      damageSubsys('engine', rawAmt * engineMult * resistMul);
    }
    if (sensorBlind) {
      damageSubsys('sensors', rawAmt * 0.45 * subsysMult * resistMul);
    }
  };

  let remaining = damage;
  let pierceRaw = 0;
  if (shieldPierce > 0 && (state.screen > 0 || state.shell > 0)) {
    pierceRaw = damage * shieldPierce;
    remaining = Math.max(0, damage - pierceRaw);
  }

  if (remaining > 0 && state.screen > 0) {
    const absorbed = Math.min(state.screen, remaining * shieldMult);
    state.screen -= absorbed;
    remaining -= shieldMult > 0 ? absorbed / shieldMult : remaining;
    if (state.screen <= 0) { state.screen = 0; events.push({ type: 'shieldDown', layer: 'screen' }); }
  }
  if (remaining > 0 && state.shell > 0) {
    const absorbed = Math.min(state.shell, remaining * shieldMult);
    state.shell -= absorbed;
    remaining -= shieldMult > 0 ? absorbed / shieldMult : remaining;
    if (state.shell <= 0) { state.shell = 0; events.push({ type: 'shieldDown', layer: 'shell' }); }
  }

  // Railgun T3/T4 shell pierce (subsystems/hull) & EMP T4 screen bleed (subsystems).
  if (pierceRaw > 0) {
    const subsysFirst = canTargetSubsys(wantedSubsys);
    const resistMul = 1 - bleedResist;
    if (isEmp) {
      if (subsysFirst) {
        const mult = wantedSubsys === 'engine' ? engineMult : subsysMult;
        damageSubsys(wantedSubsys, pierceRaw * mult * resistMul);
      } else {
        damageSubsys('engine', pierceRaw * engineMult * resistMul);
        if (facet !== 'aft') applyDirectionalBleed(pierceRaw * 0.5, resistMul);
      }
    } else {
      if (subsysFirst) {
        const mult = wantedSubsys === 'engine' ? engineMult : subsysMult;
        const aftMul = (wantedSubsys === 'engine' && facet === 'aft') ? DEFENSE.aftEngineMult : 1;
        damageSubsys(wantedSubsys, pierceRaw * mult * aftMul);
      } else {
        applyDirectionalBleed(pierceRaw, resistMul);
        state.hull = Math.max(0, state.hull - pierceRaw * hullMult);
      }
    }
  }

  if (remaining > 0) {
    const subsysFirst = canTargetSubsys(wantedSubsys);
    // Subsystem-select (KeyK / Wave 100 preferEngine generalized to 4 channels):
    // after shields, routes remaining damage x subsysMult directly into that
    // channel and skips hull on that hit until it goes *Out.
    if (subsysFirst) {
      const mult = wantedSubsys === 'engine' ? engineMult : subsysMult;
      const aftMul = (wantedSubsys === 'engine' && facet === 'aft') ? DEFENSE.aftEngineMult : 1;
      damageSubsys(wantedSubsys, remaining * mult * aftMul);
    } else {
      applyDirectionalBleed(remaining, 1 - bleedResist);
      state.hull = Math.max(0, state.hull - remaining * hullMult);
    }
  }

  // Secondary electronic & ordnance effects (Phase 3 #443)
  const powerDrain = optPowerDrain ?? weapon?.powerDrain ?? 0;
  if (Number.isFinite(powerDrain) && powerDrain > 0 && Number.isFinite(state.power)) {
    state.power = Math.max(0, state.power - powerDrain);
  }
  const stallSec = optStallSec ?? weapon?.stallSec ?? (engineDrag ? 2.5 : 0);
  if (Number.isFinite(stallSec) && stallSec > 0) {
    const prevStall = Number.isFinite(state.empStallUntil) ? state.empStallUntil : -1e9;
    state.empStallUntil = Math.max(prevStall, now + stallSec);
  }
  if (sensorBlind) {
    const prevFlash = Number.isFinite(state.sensorFlashUntil) ? state.sensorFlashUntil : -1e9;
    state.sensorFlashUntil = Math.max(prevFlash, now + 3.5);
  }
  const resolveShock = optResolveShock ?? weapon?.resolveShock ?? 0;
  if (Number.isFinite(resolveShock) && resolveShock > 0) {
    const prevShock = Number.isFinite(state.resolveShock) ? state.resolveShock : 0;
    state.resolveShock = Math.min(35, prevShock + resolveShock);
    state.resolveShockUntil = now + 8;
    if (Number.isFinite(state.resolve)) {
      state.resolve = Math.max(0, state.resolve - resolveShock);
    }
  }

  // Disabled vs destroyed (§6.5): disabled at 15% hull; overkill destroys.
  if (!state.disabled && !state.destroyed && state.hull / state.hullMax <= DEFENSE.disableAtHull && state.hull > 0) {
    state.disabled = true;
    state.disabledSince = now;
    state.disabledDamage = 0;
    events.push({ type: 'disabled' });
  }
  if (state.disabled && !state.destroyed) {
    state.disabledDamage += damage;
    // ~2 s of sustained overkill: approximate via accumulated damage.
    if (state.disabledDamage > state.hullMax * 0.12 || state.hull <= 0) {
      state.destroyed = true;
      events.push({ type: 'destroyed' });
    }
  }
  if (state.hull <= 0 && !state.destroyed) {
    state.destroyed = true;
    events.push({ type: 'destroyed' });
  }
  return events;
}

/** Shield recharge + heat cooling + dynamic fit & 4-channel subsystem recovery. Call once per frame per live ship. */
export function tickShipState(state, now, dt) {
  if (state.destroyed) return;
  const shdStatus = subsystemStatus(state, 'shields');
  const shdDelayMult = shdStatus === 'dmg' ? 1.5 : 1;
  const shdRegenFactor = shdStatus === 'out' ? 0 : (shdStatus === 'dmg' ? 0.7 : 1);
  const screenDelay = (Number.isFinite(state.screenDelay) && state.screenDelay > 0
    ? state.screenDelay : DEFENSE.screenRechargeDelay) * shdDelayMult;
  const shellDelay = (Number.isFinite(state.shellDelay) && state.shellDelay > 0
    ? state.shellDelay : DEFENSE.shellRechargeDelay) * shdDelayMult;
  const shieldRegenMult = (Number.isFinite(state.shieldRegenMult) && state.shieldRegenMult > 0
    ? state.shieldRegenMult : 1) * shdRegenFactor;
  if (shdRegenFactor > 0 && state.screen < state.screenMax && now - state.lastHitAt >= screenDelay) {
    state.screen = Math.min(
      state.screenMax,
      state.screen + (state.screenMax / DEFENSE.screenRechargeTime) * shieldRegenMult * dt,
    );
  }
  if (shdRegenFactor > 0 && state.shell < state.shellMax && now - state.lastCombatAt >= shellDelay) {
    state.shell = Math.min(
      state.shellMax,
      state.shell + (state.shellMax / DEFENSE.shellRechargeTime) * shieldRegenMult * dt,
    );
  }
  const coolPerSec = Number.isFinite(state.coolPerSec) && state.coolPerSec > 0
    ? state.coolPerSec : HEAT.coolPerSec;
  const overheatUnlockAt = Number.isFinite(state.overheatUnlockAt) && state.overheatUnlockAt >= 0
    ? state.overheatUnlockAt : HEAT.overheatUnlockAt;
  if (state.heat > 0) {
    state.heat = Math.max(0, state.heat - coolPerSec * dt);
    if (state.overheated && state.heat <= overheatUnlockAt) state.overheated = false;
  }
  if (Number.isFinite(state.power)) {
    const powerMax = Number.isFinite(state.powerMax) && state.powerMax > 0
      ? state.powerMax : POWER.max;
    const powerRegen = Number.isFinite(state.powerRegen) && state.powerRegen > 0
      ? state.powerRegen : POWER.regenPerSec;
    if (state.powerDrainThisFrame !== true) {
      state.power += powerRegen * dt;
    }
    state.power = Math.max(0, Math.min(powerMax, state.power));
    state.powerDrainThisFrame = false;
  }
  // Field Repair Rig (Phase 3 #443 + Phase 4 #444): out-of-combat hull & 4-channel
  // subsystem recovery (or reduced trickle under fire on T4 Beautiful Symbiont).
  const fr = state.fieldRepair;
  if (fr && !state.disabled && (fr.hullPerSec > 0 || fr.subsysPerSec > 0)) {
    const calmDelay = Number.isFinite(fr.calmDelay) && fr.calmDelay >= 0 ? fr.calmDelay : 10;
    const isCalm = now - state.lastCombatAt >= calmDelay;
    const scale = isCalm ? 1 : (fr.underFire === true ? 0.25 : 0);
    if (scale > 0) {
      if (fr.hullPerSec > 0 && state.hull < state.hullMax) {
        state.hull = Math.min(state.hullMax, state.hull + fr.hullPerSec * scale * dt);
      }
      if (fr.subsysPerSec > 0) {
        const step = fr.subsysPerSec * scale * dt;
        for (let i = 0; i < SUBSYSTEM_KEYS.length; i++) {
          const ch = SUBSYSTEM_KEYS[i];
          const maxKey = ch + 'Max';
          const outKey = ch + 'Out';
          const max = state[maxKey];
          if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(state[ch])) continue;
          if (state[ch] < max) {
            state[ch] = Math.min(max, state[ch] + step);
            if (state[outKey] && state[ch] / max > DEFENSE.engineOutAt) {
              state[outKey] = false;
            }
          }
        }
      }
    }
  }
  // Swarm resolve shock decays once its window expires.
  if (state.resolveShock > 0 && (!Number.isFinite(state.resolveShockUntil) || now >= state.resolveShockUntil)) {
    state.resolveShock = Math.max(0, state.resolveShock - 8 * dt);
  }
  // Out-of-combat subsystem auto-reboot (no hard lockouts §4.4 / Phase 4 #444):
  // Engine: existing 30 s calm limp-back past 35%.
  if (state.engineOut && state.engineMax > 0 && now - state.lastCombatAt >= 30 && state.engine / state.engineMax < DEFENSE.engineOutAt + 0.05) {
    state.engine = Math.min(state.engineMax, state.engine + state.engineMax * 0.02 * dt);
    if (state.engine / state.engineMax > DEFENSE.engineOutAt) state.engineOut = false;
  }
  // Weapons: after 12 s without hit, reboots to 35%.
  if (state.weaponsOut && state.weaponsMax > 0 && now - state.lastHitAt >= DEFENSE.weaponsRebootDelay) {
    state.weapons = Math.max(state.weapons, state.weaponsMax * DEFENSE.subsysRebootFrac);
    state.weaponsOut = false;
  }
  // Shields: after 15 s calm, reboots to 35%.
  if (state.shieldsOut && state.shieldsMax > 0 && now - state.lastCombatAt >= DEFENSE.shieldsRebootDelay) {
    state.shields = Math.max(state.shields, state.shieldsMax * DEFENSE.subsysRebootFrac);
    state.shieldsOut = false;
  }
  // Sensors: after 10 s calm, reboots to 35%.
  if (state.sensorsOut && state.sensorsMax > 0 && now - state.lastCombatAt >= DEFENSE.sensorsRebootDelay) {
    state.sensors = Math.max(state.sensors, state.sensorsMax * DEFENSE.subsysRebootFrac);
    state.sensorsOut = false;
  }
}

// ---------- Resolve & the fear economy (§7) ----------
export const RESOLVE_WEIGHTS = { defense: 0.35, force: 0.25, fear: 0.2, cargo: 0.1, doctrine: 0.1 }; // §7.2
export const RESOLVE_BANDS = [
  { min: 70, band: 'defiant' },
  { min: 40, band: 'shaken' },
  { min: 20, band: 'bargaining' },
  { min: 0, band: 'capitulate' },
];

/**
 * inputs: { defense 0..1, force 0..1 (player advantage), fear 0..1,
 *           cargoAtStake 0..1, doctrine 0..1 (willingness to yield) }
 * Returns 0..100. Personality nudges ±10 (§7.2).
 */
export function computeResolve(inputs, personality = 0) {
  const r =
    inputs.defense * RESOLVE_WEIGHTS.defense * 100 +
    (1 - inputs.force) * RESOLVE_WEIGHTS.force * 100 -
    inputs.fear * RESOLVE_WEIGHTS.fear * 100 -
    inputs.cargoAtStake * RESOLVE_WEIGHTS.cargo * 100 * 0.5 +
    (1 - inputs.doctrine) * RESOLVE_WEIGHTS.doctrine * 100 +
    personality;
  return Math.max(0, Math.min(100, Math.round(r)));
}
export function resolveBand(resolve) {
  for (const { min, band } of RESOLVE_BANDS) if (resolve >= min) return band;
  return 'capitulate';
}

// ---------- Economy (§7.7/§7.8, §9) ----------
// Issue #224: identical sender/text comms reach the player at most once per window.
export const COMM_REPEAT_SECONDS = 5;

export const ECON = {
  counterSellPercent: 95, // issue #175: sell cap as a percent of the rounded buy fill
  destroyedCargoYield: [0.1, 0.4], // fraction of manifest recoverable from a kill
  fenceRate: [0.55, 0.7], // fenced cargo return vs book
  ransomRate: [0.20, 0.32], // of target book value (lifted #496 so ransoms compete with looted cargo)
  tributeRate: 0.02, // of route cargo value per pass
  hotHullFence: [0.3, 0.5], // claimed hull after laundering
  fear: { capitulation: 2, ransom: 3, aceDefeated: 5, killedSurrendered: 8, decayPerWeek: 1, tributeOpensAt: 40, lawfulClosesAt: 50 },
};
// Wave 60: station rescue of scooped survivors (POD-01). Not a market price.
// source === 'other' is the larger bump; source === 'playerKill' still pays
// the small bump. Lines are spoken; {faction} is the display name only.
export const RESCUE = {
  otherRep: 4,
  playerKillRep: 1,
  lineOther: 'They walk the deck as neighbors. The {faction} will remember.',
  lineKill: 'You brought them home. The {faction} take them in.',
};
// Wave 30: concealed mounts — the Q-ship path (§29 product test 'bluffed the
// other with hidden mounts'). A Q-ship reads harmless on a manifest until
// the guns run out. Success roll on the bluff is bluffBase +
// bluffPerFear × fear; on failure the pirate's resolve takes the
// failResolveBump sting; calmSeconds is the stand-down after a refused
// demand; demandMin is the floor of a pirate's demand (UU).
export const HIDDEN_MOUNTS = { cost: 900, bluffBase: 0.35, bluffPerFear: 0.01, failResolveBump: 20, calmSeconds: 90, demandMin: 50 };
// Issue #123: NPC pirates share the lane with a player pirate. concurrentCap
// is the most pirates/aces that may work trader prizes at once in one
// bubble; the rest loiter until a hunter finishes. A trader the player is
// already engaging (a lock inside contestRange, a scratch, or an open terms
// card) is the player's prize: no NPC pirate acquires it, and one already
// on it backs off. Sit-on hunts against the player are never capped.
export const PIRACY = { concurrentCap: 2, contestRange: 800 };
// Issue #151: an NPC pirate collects what it took. After its prize yields
// (or dies) with cargo aboard, the pirate scoops the pods that spill from
// THAT hull (pod.spilledBy = the pirate's record id) into its own hold, then
// — once the hold is fenceAt-full — flies to the local station and fences the
// haul at ECON.fenceRate against that station's prices. Credits land on the
// pirate record (rec.credits, JSON-plain) and the sale feeds the station's
// market supply exactly as a player sale does. Pods inside the player's own
// magnet reach are the player's; a pirate under fire drops the scoop.
export const PIRATE_HAUL = Object.freeze({
  scoopRange: 12, // u: an NPC pirate collects a pod inside this range
  magnetRange: 40, // u: a pod this close is drawn to the pirate (player: SCOOP_RANGE × 3)
  magnetSpeed: 15, // u/s the pod closes at (matches the player's magnet)
  scoopSeconds: 90, // s a scoop phase may last before the pirate gives up
  fenceAt: 0.5, // fraction of cargoHoldFor(classKey) that sends the pirate to fence
  fenceHold: 12, // s the pirate holds at the station pad while the sale closes
  fenceArrive: 28, // u from the hold point that counts as arrived (miner hold)
});
// Issue #147: a pirate may take more than the cargo. When a trader yields
// with its crew aboard (jettison / cutEngines) to an NPC pirate, that pirate
// rolls ONE choice from its persisted temper (greed): cargo only (the #146
// run and the #151 scoop), crew and cargo, or crew, cargo and hull. A crew or
// hull choice makes the trader heave to; the pirate closes to boardRange,
// holds boardSeconds, and then takes the crew as ONE captives row on its own
// manifest (`{ commodity: 'survivor', units: 1, faction, source: 'other',
// name }` — the wave-60 survivor row, JSON-plain). Crew only: the hull is a
// derelict (#148, reason 'crewTaken'). Hull too: the trader record ends
// 'captured' (it leaves the finite population) and `rec.prize` on the pirate
// carries the hull to the fence, where it sells at ECON.hotHullFence of
// hullPrizeValue and captives sell at TRAFFIC_LIST_UU.other (a Gilded Chain
// station) or captiveRansom (anywhere else). A boarding disturbed before the
// crew is taken breaks off and the trader runs (#146); a heaved-to trader
// whose boarder is gone runs after heaveSeconds. Player-caused breaks never
// enter this path (issue #99: the player's prize is the player's).
// Pirates differ in how they like to be paid: each record rolls ONE persisted
// taste (`rec.taste`, weights below) — a cargo raider, a slaver who wants the
// crew, or a prize-crew captain who wants the hull — and that taste sets the
// base odds, with temper (greed) scaling on top. A cargo raider at temper 0
// only ever wants the cargo; a slaver boards more often than not.
export const PRIZE = Object.freeze({
  tasteWeights: Object.freeze({ cargo: 0.5, crew: 0.3, hull: 0.2 }),
  // per taste: p(crew and cargo) = crew[0] + temper × crew[1]; hull likewise
  odds: Object.freeze({
    cargo: Object.freeze({ crew: [0, 0.12], hull: [0, 0.06] }),
    crew: Object.freeze({ crew: [0.35, 0.35], hull: [0, 0.08] }),
    hull: Object.freeze({ crew: [0.10, 0.10], hull: [0.30, 0.35] }),
  }),
  boardRange: 22, // u: the pirate holds inside this range of the heaved-to hull
  boardSeconds: 18, // s the boarding party needs
  heaveSeconds: 120, // s a heaved-to trader waits for its boarder before it runs
  captiveRansom: 90, // UU per head the pirate gets for a captive at a non-Chain station
  hullValueMult: 15, // hullPrizeValue = (hull + shield + engine) × mult + cargo × cargoMult (#496)
  hullCargoMult: 18,
});
// Issue #147 follow-up: a crewless hull is claimable by ANY passing ship, the
// player included. A hail (H) on a locked derelict offers `claimHull`: the
// hull leaves the lane under the player's claim and rides world.claimedHulls
// (JSON-plain, at most `max`) to the next berth. Issue #159: nothing settles
// on dock — the shipyard desk's Claimed hulls pane offers the choice per
// hull: Keep (an owned `hot` hangar row with an empty loadout; needs a yard
// and hangar room), Sell (ECON.hotHullFence of hullPrizeValue, anywhere) or
// Return (a station of the hull's OWN faction only: no pay, the standing the
// claim cost comes back). The risk and the impact pass with the claim: the hull's
// faction logs her as taken (repHit), and word of a towed prize draws the
// lane's pirates (interestPerHull on the wave-32 interest roll) until it is
// settled. A hull the player already holds a recovery contract on is that
// contract's, not a hail claim.
export const PRIZE_CLAIM = Object.freeze({
  max: 8, // claimed hulls the ledger carries; a ninth claim is refused
  repHit: 3, // standing the hull's faction docks at the claim (returned at their own yard)
  interestPerHull: 0.04, // added to a pirate's interest chance per unsettled hull
});
// Issue #158: the yard buys an owned hull BACK from the hangar. Any unmounted
// hangar row sells at a berth with a hull catalog (yardStockFor); the mounted
// hull never does. The yard pays a fraction of YARD_LIST_UU for the class:
// homeRate when the hull flies the yard's own banner, foreignRate for any
// other faction's hull (a hangar row does not record which yard sold it, so
// the banner is the proxy). A living hull is traded only where living hulls
// are sold (Beautiful Ones / Unknowables yards); a grafted plated hull only at
// the Gilded Chain that grafts. A `hot` hull (a claimed prize kept in the
// hangar, issue #159) sells anywhere at ECON.hotHullFence of hullPrizeValue
// instead, whatever its banner. Equipment aboard goes with the hull.
export const HULL_RESALE = Object.freeze({
  homeRate: 0.5, // of YARD_LIST_UU when the hull's faction is the yard's banner
  foreignRate: 0.35, // of YARD_LIST_UU for a hull of another faction
});
// Issue #148: a yielded hull whose crew is GONE (crewPods) is a derelict. The
// record flips to state 'derelict' and carries rec.derelict (JSON-plain:
// since/due/claimAt, the dead-stick position and coast, the hull left, and
// the aftermath wreck id the recovery board posts against). Anyone may claim
// it: the player through the issue #74 recovery flow, or a local salvager
// after npcClaimAfter (+ a random spread). An unclaimed derelict folds away
// at due = since + foldAfter and the record resolves ('expired' → dead).
export const DERELICT = Object.freeze({
  version: 1,
  foldAfter: 1800, // s of world time an unclaimed derelict stays in the lane
  npcClaimAfter: 420, // s before a salvager may take it under tow
  npcClaimSpan: 480, // s of random spread on the salvager's arrival
  claimDefer: 60, // s the salvager holds off while the player keeps the hull locked
  driftDecay: 0.08, // per-second fraction of the dead-stick coast bled off
  driftStop: 0.4, // u/s under which the coast counts as stopped
  tickEvery: 1, // s between record-bank sweeps
});
// `bulk: true` marks the staples an NPC freighter actually hauls. Wave 51 added
// seven exotic ores; without this flag world.js's LEGAL_KEYS manifest roll
// would put void platinum in a Freehold grain hauler's hold. The four bulk
// keys are exactly the pre-wave-51 legal set, so trader manifests are
// unchanged. Exotic ore reaches a market by being MINED and sold, not by
// spawning in traffic.
export const COMMODITIES = {
  provisions: { name: 'Provisions', base: 100, legal: true, bulk: true },
  refinedMetals: { name: 'Refined metals', base: 240, legal: true, bulk: true },
  restrictedComponents: { name: 'Restricted components', base: 550, legal: false },
  rawOre: { name: 'Raw ore', base: 140, legal: true, bulk: true },
  livingRock: { name: 'Living rock', base: 600, legal: true, bulk: true }, // premium bio food §10.3
  // --- wave 51: the seven exotic ores, hardness 2..4 (see ORE_TYPES) ---
  slagIron: { name: 'Slag iron', base: 210, legal: true },
  brineIce: { name: 'Brine ice', base: 265, legal: true },
  chromeSalt: { name: 'Chrome salt', base: 430, legal: true },
  gildvein: { name: 'Gildvein', base: 790, legal: true },
  emberglass: { name: 'Emberglass', base: 650, legal: true },
  voidPlatinum: { name: 'Void platinum', base: 1180, legal: true },
  wakeglass: { name: 'Wakeglass', base: 1450, legal: true },
};
export const REFINED_ORE_MULT = [1.6, 2.2]; // §10.3
export const PRICE_BAND = 0.4; // prices stay within ±40% of baseline §8.4
// Issue #55: station sale stock. Player sales remain uncapped at the counter.
// Issue #476: per-commodity elasticity overrides for thin-demand luxury / exotic
// goods (`depthScale` sets the fraction of nominal capacity that saturates full
// pricePressure; bulk staples keep depthScale 1 / pricePressure 0.50).
export const MARKET_SUPPLY = Object.freeze({
  bulkCapacity: 160,
  otherCapacity: 20,
  refillSeconds: 1200,
  pricePressure: 0.5,
  elasticity: Object.freeze({
    livingRock: Object.freeze({ depthScale: 0.25, pricePressure: 0.65 }),
    emberglass: Object.freeze({ depthScale: 0.5, pricePressure: 0.65 }),
    gildvein: Object.freeze({ depthScale: 0.5, pricePressure: 0.65 }),
    voidPlatinum: Object.freeze({ depthScale: 0.5, pricePressure: 0.65 }),
    wakeglass: Object.freeze({ depthScale: 0.5, pricePressure: 0.65 }),
  }),
});

// ---------- Ore types (§6.8 terrain, §10.3 miner — wave 51) ----------
// One entry per minable commodity. asteroids.js builds ONE InstancedMesh per
// ore type present in a field, so `rock` is a full recipe for that mesh's
// geometry and material; combat.js reads `sparkColor`/`dustColor` to tint the
// contact burst; pods.js tints the mined pod with `podTint`; hud.js names the
// rock and compares `hardness` against the installed head's tier.
//
// hardness  = MINING_LASERS tier required to cut it at all (1..4).
// extractResist = divisor on the head's extractPerSec. Hard rock is slow even
//   with the right head, so the ladder buys speed as well as access.
// unitsMult = multiplier on the 4..12 base units a rock holds. Valuable ore
//   comes in small pockets: a wakeglass rock is worth more per unit AND holds
//   fewer units, so a full hold is a decision, not a formality.
// blockedLine = the world-tells-first refusal (§13.1) when the head is too weak.
//
// shape drives makeRockGeometry: 'lumpy' (pitted stone), 'blocky' (fractured
// slab), 'crystal' (faceted prism cluster), 'shard' (splintered glass),
// 'bloom' (grown, near-spherical — living rock and wakeglass).
export const ORE_TYPES = {
  rawOre: {
    commodity: 'rawOre', hardness: 1, extractResist: 1.0, unitsMult: 1.0,
    sparkColor: 0xffb066, dustColor: 0x8a7a68, podTint: 0x8a7a68,
    blockedLine: null,
    rock: {
      shape: 'lumpy', detail: 3, wobble: [0.80, 1.20], scaleMult: 1.0,
      hue: [0.07, 0.05], sat: [0.05, 0.08], light: [0.11, 0.10],
      roughness: 1.0, metalness: 0.0, emissive: 0, emissiveIntensity: 0,
      // Wave 52 rawOre pilot — a real rock, not a tinted facet:
      // craters  -> makeRockGeometry carves bowls + rims (asteroids.js)
      // axisJitter -> per-instance axis ratios, so one shared geometry
      //   never reads as a field of clones (asteroids.js build)
      // surface  -> procedural in-shader detail recipe (rock-surface.js)
      craters: { count: 6, radius: [0.16, 0.44], depth: 0.17, rim: 0.055 },
      axisJitter: 0.34,
      surface: {
        style: 'regolith', scale: 9.0, contrast: 0.62, bump: 1.6, roughVar: 0.22,
        darkColor: 0x241d16, lightColor: 0xa8977c,
      },
    },
  },
  livingRock: {
    commodity: 'livingRock', hardness: 1, extractResist: 1.15, unitsMult: 0.8,
    sparkColor: 0x9fffd0, dustColor: 0x4fbf90, podTint: 0x6fe0b0,
    blockedLine: null,
    rock: {
      shape: 'bloom', detail: 2, wobble: [0.88, 1.12], scaleMult: 0.9,
      hue: [0.40, 0.05], sat: [0.28, 0.14], light: [0.16, 0.10],
      roughness: 0.55, metalness: 0.02, emissive: 0x2f8f66, emissiveIntensity: 0.18,
      axisJitter: 0.22, // grown bodies are lopsided, not stretched
      surface: {
        style: 'bloom', scale: 9.0, contrast: 0.30, bump: 1.0, roughVar: 0.18,
        darkColor: 0x0c2116, lightColor: 0x4f9e74, flat: false,
      },
    },
  },
  slagIron: {
    commodity: 'slagIron', hardness: 2, extractResist: 1.4, unitsMult: 1.1,
    sparkColor: 0xffd08a, dustColor: 0x6a6a72, podTint: 0x7d7f88,
    blockedLine: 'Slag iron. The stock head skates off it — you need a bore.',
    rock: {
      shape: 'blocky', detail: 1, wobble: [0.62, 1.30], scaleMult: 1.15,
      hue: [0.60, 0.03], sat: [0.04, 0.06], light: [0.12, 0.08],
      roughness: 0.85, metalness: 0.30, emissive: 0, emissiveIntensity: 0,
      craters: { count: 5, radius: [0.14, 0.38], depth: 0.15, rim: 0.05 },
      axisJitter: 0.30,
      surface: {
        style: 'metal', scale: 12.0, contrast: 0.32, bump: 1.5, roughVar: 0.25,
        darkColor: 0x14161a, lightColor: 0x5c5e66, rustColor: 0x4a2a14, flat: true,
      },
    },
  },
  brineIce: {
    commodity: 'brineIce', hardness: 2, extractResist: 1.25, unitsMult: 1.2,
    sparkColor: 0xcdf4ff, dustColor: 0x9fd8e8, podTint: 0xb8e8f4,
    blockedLine: 'Brine ice. It flashes to vapour and refreezes — cut it with a bore, not a candle.',
    rock: {
      // Wave 52: the shard splinter silhouette stays (reviewed and kept);
      // the paper-thin tip fins were a makeShardRock clipping bug, fixed
      // there. Only the surface recipe changed: pale frost instead of a
      // uniform mid-blue body, with blue confined to cavity troughs.
      shape: 'shard', detail: 1, wobble: [0.55, 1.35], scaleMult: 1.05,
      hue: [0.53, 0.04], sat: [0.14, 0.10], light: [0.44, 0.14],
      roughness: 0.22, metalness: 0.05, emissive: 0, emissiveIntensity: 0,
      axisJitter: 0.28,
      surface: {
        style: 'ice', scale: 13.0, contrast: 0.30, bump: 1.1, roughVar: 0.45,
        darkColor: 0x2e6d86, lightColor: 0xeaf6ff, flat: true,
      },
    },
  },
  chromeSalt: {
    commodity: 'chromeSalt', hardness: 3, extractResist: 1.9, unitsMult: 0.75,
    sparkColor: 0xf0f4ff, dustColor: 0xc8cede, podTint: 0xd8dcea,
    blockedLine: 'Chrome salt. A bore polishes it. Bring a cutting head.',
    rock: {
      shape: 'crystal', detail: 1, wobble: [0.70, 1.22], scaleMult: 0.85,
      hue: [0.58, 0.06], sat: [0.06, 0.08], light: [0.38, 0.12],
      roughness: 0.35, metalness: 0.55, emissive: 0x30384a, emissiveIntensity: 0.10,
      axisJitter: 0.24,
      surface: {
        style: 'facet', scale: 14.0, contrast: 0.34, bump: 0.8, roughVar: 0.28,
        darkColor: 0x2b323c, lightColor: 0xc4ccd8, flat: true,
      },
    },
  },
  gildvein: {
    commodity: 'gildvein', hardness: 3, extractResist: 2.0, unitsMult: 0.6,
    sparkColor: 0xffe08a, dustColor: 0xb8913a, podTint: 0xd4af37,
    blockedLine: 'Gildvein. Every chain in the rim wants it and none of them lend a bore.',
    rock: {
      shape: 'lumpy', detail: 3, wobble: [0.72, 1.24], scaleMult: 0.9,
      hue: [0.12, 0.03], sat: [0.22, 0.12], light: [0.12, 0.07],
      roughness: 0.70, metalness: 0.25, emissive: 0x6a4c10, emissiveIntensity: 0.10,
      craters: { count: 5, radius: [0.15, 0.40], depth: 0.16, rim: 0.05 },
      axisJitter: 0.32,
      surface: {
        style: 'vein', scale: 9.5, contrast: 0.34, bump: 1.4, roughVar: 0.22,
        darkColor: 0x1a150e, lightColor: 0x6a5f4c,
        veinColor: 0xe8b73a, veinWidth: 0.10, flat: false,
      },
    },
  },
  emberglass: {
    commodity: 'emberglass', hardness: 3, extractResist: 2.1, unitsMult: 0.65,
    sparkColor: 0xffa050, dustColor: 0xc0602a, podTint: 0xe07838,
    blockedLine: 'Emberglass. It holds its heat and your beam with it — a cutting head or nothing.',
    rock: {
      shape: 'shard', detail: 2, wobble: [0.60, 1.32], scaleMult: 0.95,
      hue: [0.05, 0.03], sat: [0.40, 0.16], light: [0.10, 0.07],
      roughness: 0.30, metalness: 0.20, emissive: 0xa03a08, emissiveIntensity: 0.22,
      axisJitter: 0.30,
      surface: {
        style: 'ember', scale: 11.0, contrast: 0.36, bump: 1.3, roughVar: 0.20,
        darkColor: 0x0d0705, lightColor: 0x3c1c10,
        crackColor: 0xff7a2a, crackWidth: 0.09, crackGlow: 1.1, flat: true,
      },
    },
  },
  voidPlatinum: {
    commodity: 'voidPlatinum', hardness: 4, extractResist: 2.7, unitsMult: 0.42,
    sparkColor: 0xeaf0ff, dustColor: 0x8e96a8, podTint: 0xc6ccd8,
    blockedLine: 'Void platinum. Nothing short of a deepcore lance marks it.',
    rock: {
      shape: 'blocky', detail: 2, wobble: [0.80, 1.16], scaleMult: 0.75,
      hue: [0.62, 0.04], sat: [0.05, 0.06], light: [0.20, 0.08],
      roughness: 0.28, metalness: 0.90, emissive: 0x1e2634, emissiveIntensity: 0.10,
      craters: { count: 4, radius: [0.12, 0.30], depth: 0.12, rim: 0.04 },
      axisJitter: 0.26,
      surface: {
        style: 'metal', scale: 9.0, contrast: 0.30, bump: 1.0, roughVar: 0.20,
        darkColor: 0x0e1014, lightColor: 0x6a7280, rustColor: 0x1e242e, flat: true,
      },
    },
  },
  wakeglass: {
    commodity: 'wakeglass', hardness: 4, extractResist: 2.9, unitsMult: 0.35,
    sparkColor: 0xe0c0ff, dustColor: 0x8a5ac0, podTint: 0xb088e8,
    blockedLine: 'Wakeglass. The Further Shore cuts it with prayer and a lance. You have neither yet.',
    rock: {
      shape: 'bloom', detail: 2, wobble: [0.84, 1.18], scaleMult: 0.7,
      hue: [0.76, 0.05], sat: [0.34, 0.14], light: [0.14, 0.09],
      roughness: 0.25, metalness: 0.10, emissive: 0x6a30b0, emissiveIntensity: 0.30,
      axisJitter: 0.24,
      surface: {
        style: 'wake', scale: 8.5, contrast: 0.34, bump: 1.1, roughVar: 0.22,
        darkColor: 0x120a1e, lightColor: 0x6a4ba8,
        glowColor: 0x7a3ce0, glowWidth: 0.14, flat: false,
      },
    },
  },
};

export const ORE_KEYS = Object.keys(ORE_TYPES);

// Field composition by BAND (§15), not by per-system data: all 100 systems get
// a coherent mix with zero churn in authored-systems.js or the generated
// galaxy. Rimward means richer AND harder — band 0 is a rawOre field with a
// little slag, band 4 is where void platinum and wakeglass actually live.
// Band 0's livingRock weight reproduces the pre-wave-51 ~5% roll exactly.
// Weights are relative, not percentages; pickOreType normalises.
export const ORE_BAND_WEIGHTS = {
  0: { rawOre: 62, livingRock: 5, slagIron: 22, brineIce: 8, chromeSalt: 3 },
  1: { rawOre: 46, livingRock: 5, slagIron: 22, brineIce: 10, chromeSalt: 10, gildvein: 5, emberglass: 2 },
  2: { rawOre: 32, livingRock: 5, slagIron: 18, brineIce: 10, chromeSalt: 14, gildvein: 9, emberglass: 7, voidPlatinum: 4, wakeglass: 1 },
  3: { rawOre: 20, livingRock: 4, slagIron: 12, brineIce: 8, chromeSalt: 14, gildvein: 12, emberglass: 12, voidPlatinum: 11, wakeglass: 7 },
  4: { rawOre: 12, livingRock: 3, slagIron: 8, brineIce: 6, chromeSalt: 11, gildvein: 12, emberglass: 13, voidPlatinum: 18, wakeglass: 17 },
};

/**
 * Deterministic ore pick for one rock. `roll` is a 0..1 draw from the field's
 * seeded RNG, so a system's composition is stable run to run. An unknown band
 * falls back to band 0 — the safe, soft mix.
 */
export function pickOreType(band, roll) {
  const weights = ORE_BAND_WEIGHTS[band] ?? ORE_BAND_WEIGHTS[0];
  let total = 0;
  for (const key in weights) total += weights[key];
  let acc = roll * total;
  for (const key in weights) {
    acc -= weights[key];
    if (acc <= 0) return key;
  }
  return 'rawOre'; // unreachable with finite weights; defensive
}

/** The ore keys a band can actually produce — asteroids.js sizes its meshes by this. */
export function oreKeysForBand(band) {
  return Object.keys(ORE_BAND_WEIGHTS[band] ?? ORE_BAND_WEIGHTS[0]);
}

// Issue #149: a rock mined to zero ore breaks up and leaves the field; a new
// rock of ANOTHER ore kind seeds the same slot delaySeconds + [0, spreadSeconds)
// of world time later. Animation lengths are the break-up collapse, the shard
// burst, and the grow-in (reducedMotion snaps all three).
// Issue #372: uncontracted stock-head fallback mining vs contracted / upgraded
// mining. In the #333 salvager playtest at Veridian Spire (field.oreMult 1.5),
// one uncontracted automine pass on rock id 89 (seeded 18 rawOre) with the
// free stock Mk I laser yielded 18 pods (plus 2 nearby pods = 20 rawOre) and
// sold for 2,120 UU (106 UU/unit), 5-7x career job pay (~300-450 UU). When the
// player cuts hardness-1 rawOre with the stock Mk I laser (laserTier <= 1) and
// holds no accepted rawOre mining contract in the current system, each
// extracted pod drains uncontractedRawOreDeplete (4) units of rock ore capacity
// (clamped to remaining rock.ore), yielding ceil(seedOre / 4) pods per rock
// (2-5 pods at Veridian = 212-530 UU, 1-3 pods at Freehold = 133-399 UU). An
// accepted rawOre mining contract, an upgraded cutting head (Mk II+,
// laserTier > stockMaxLaserTier), or any exotic / livingRock ore drains 1:1.
export const MINING_FALLBACK = Object.freeze({
  uncontractedRawOreDeplete: 4,
  stockMaxLaserTier: 1,
});

export const ASTEROID_RESPAWN = Object.freeze({
  delaySeconds: 180,
  spreadSeconds: 120,
  collapseSeconds: 0.5,
  shardSeconds: 0.9,
  growSeconds: 0.6,
});

/**
 * Ore kind for a respawned rock (issue #149). Draws from the band's weights
 * restricted to `allowedKeys` (the ore kinds the built field can render) and
 * skips `excludeKey` (the mined-out kind) whenever another kind is allowed.
 * `roll` is 0..1. Falls back to excludeKey, then 'rawOre', so it never throws.
 */
export function pickRespawnOreType(band, roll, allowedKeys, excludeKey) {
  const weights = ORE_BAND_WEIGHTS[band] ?? ORE_BAND_WEIGHTS[0];
  const keys = [];
  let total = 0;
  for (const key in weights) {
    if (!Object.hasOwn(weights, key) || !(weights[key] > 0)) continue;
    if (allowedKeys && !allowedKeys.has(key)) continue;
    if (key === excludeKey) continue;
    keys.push(key);
    total += weights[key];
  }
  if (keys.length === 0 || !(total > 0)) {
    if (typeof excludeKey === 'string' && Object.hasOwn(ORE_TYPES, excludeKey)) return excludeKey;
    return 'rawOre';
  }
  const r = Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0;
  let acc = r * total;
  for (let i = 0; i < keys.length; i++) {
    acc -= weights[keys[i]];
    if (acc <= 0) return keys[i];
  }
  return keys[keys.length - 1];
}

// ---------- Star systems (§15.1/§15.3) ----------
// Deterministic X4 sector expansion for generated systems (leaves
// galaxy.generated.js byte-identical and never mutates GENERATED_SYSTEMS).
const X4_REGION_KINDS = Object.freeze(['outpost', 'field', 'wreck', 'anomaly']);
const X4_REGION_NOUNS = Object.freeze({
  outpost: Object.freeze(['Relay', 'Watch', 'Beacon', 'Post', 'Depot']),
  field: Object.freeze(['Drift', 'Belt', 'Reach', 'Claim', 'Expanse']),
  wreck: Object.freeze(['Hulk Yard', 'Scrapline', 'Boneyard', 'Graveyard']),
  anomaly: Object.freeze(['Rift', 'Shimmer', 'Undertow', 'Echo']),
});

function x4Mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function x4HashSeed(def) {
  let h = ((def?.worldSeed | 0) ^ 0x4a7f219d) >>> 0;
  const id = typeof def?.id === 'string' ? def.id : '';
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  }
  return h >>> 0;
}

function x4Clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function x4WrapAngle(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x <= -Math.PI) x += Math.PI * 2;
  return x;
}

function x4Dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function x4DistPointSeg3(p, a, b) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = lenSq > 0 ? ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / lenSq : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(p[0] - (a[0] + abx * t), p[1] - (a[1] + aby * t), p[2] - (a[2] + abz * t));
}

function x4ClearOfDockCanyon(pos, stationPos) {
  const dx = pos[0] - stationPos[0];
  const dz = pos[2] - stationPos[2];
  if (dx <= 0) return true;
  if (dx < 3800 && Math.abs(dz) < 950) return false;
  return true;
}

function x4RayClearOfDockCanyon(targetPos, stationPos) {
  const ang = Math.atan2(targetPos[2] - stationPos[2], targetPos[0] - stationPos[0]);
  return Math.abs(ang) >= 0.46; // >= ~26.4 deg away from +X mega-station docking canyon
}

/**
 * Pure, deterministic, JSON-safe X4 sector scale expansion for a generated
 * system definition. Never mutates `def`; returns a fresh plain object with
 * X4-scale station, dense primary field, distant gates/hub, clear landmarks,
 * and 2–3 outer sub-regions linked by a closed, convex, sun-safe superhighway
 * ring (`core -> r1 -> r2 [-> r3] -> core`).
 */
export function expandGeneratedSystemToX4(def) {
  if (!def || typeof def !== 'object') return def;
  const rng = x4Mulberry32(x4HashSeed(def));
  const origin = [0, 0, 0];

  // 1. Station: 2,350–3,350 u from sun, preserving radial direction while
  // keeping the origin [0,0,0] out of the +X mega-station docking canyon ray.
  const origSt = Array.isArray(def.station?.position) ? def.station.position : [1000, 30, 0];
  const origStR = Math.hypot(origSt[0], origSt[2]);
  let stAng = origStR > 10 ? Math.atan2(origSt[2], origSt[0]) : rng() * Math.PI * 2;
  const fromNegX = x4WrapAngle(stAng - Math.PI);
  if (Math.abs(fromNegX) < 0.36) {
    stAng = x4WrapAngle(Math.PI + (fromNegX >= 0 ? 0.38 : -0.38));
  }
  const stR = Math.round(2350 + Math.min(1, origStR / 1850) * 800 + rng() * 180);
  const stPos = [
    Math.round(Math.cos(stAng) * stR),
    Math.round(Number.isFinite(origSt[1]) ? origSt[1] : 30),
    Math.round(Math.sin(stAng) * stR),
  ];
  const station = { ...def.station, position: stPos };

  // 2. Outer sub-regions (2 or 3) + closed convex orbital superhighway ring.
  const srcRegions = Array.isArray(def.regions) ? def.regions : [];
  const regionSeeds = srcRegions.map((r) => ({ ...r }));
  if (regionSeeds.length === 1) {
    const r1 = regionSeeds[0];
    const kIdx = Math.max(0, X4_REGION_KINDS.indexOf(r1.kind));
    const kind = X4_REGION_KINDS[(kIdx + 1 + Math.floor(rng() * 3)) % X4_REGION_KINDS.length];
    const nouns = X4_REGION_NOUNS[kind] || X4_REGION_NOUNS.outpost;
    const baseName = typeof def.name === 'string' && def.name ? def.name : def.id;
    let name = baseName + ' ' + nouns[Math.floor(rng() * nouns.length)];
    for (let k = 0; name === r1.name && k < nouns.length; k++) {
      name = baseName + ' ' + nouns[k];
    }
    regionSeeds.push({
      id: def.id + '_r2',
      name,
      kind,
      center: [0, Math.round((rng() - 0.5) * 260), 0],
      radius: Math.round(240 + rng() * 140),
    });
  }

  let regions = [];
  let lanes = [];
  const laneSegs = [];
  if (regionSeeds.length >= 2) {
    const n = regionSeeds.length;
    const deg = Math.PI / 180;
    const presets = n === 3
      ? [
        [82, 180, 278],
        [68, 174, 286],
        [104, 198, 290],
        [72, 162, 254],
        [96, 184, 266],
      ]
      : [
        [112, 248],
        [64, 296],
        [124, 236],
        [82, 278],
        [96, 224],
        [136, 264],
      ];

    const jitter = regionSeeds.map(() => (rng() - 0.5) * 14);
    const radii = regionSeeds.map((r) => {
      const origRad = Array.isArray(r.center) ? Math.hypot(r.center[0], r.center[2]) : 5500;
      const t = x4Clamp((origRad - 3500) / 4500, 0, 1);
      return Math.round(19800 + t * 5400 + rng() * 1400); // 19,800–26,600 u
    });
    const ys = regionSeeds.map((r) => {
      const oy = Array.isArray(r.center) && Number.isFinite(r.center[1]) ? r.center[1] : 0;
      return Math.round(x4Clamp(oy * 1.6, -240, 240));
    });
    const discRadii = regionSeeds.map((r) => {
      const or = Number.isFinite(r.radius) ? r.radius : 300;
      const t = x4Clamp((or - 180) / 240, 0, 1);
      return Math.round(1550 + t * 600); // 1,550–2,150 u
    });

    let chosenCenters = null;
    for (let p = 0; p < presets.length && !chosenCenters; p++) {
      const baseOffs = presets[p];
      const useJit = p === 0;
      const cands = [];
      for (let i = 0; i < n; i++) {
        const ang = stAng + (baseOffs[i] + (useJit ? jitter[i] : 0)) * deg;
        const rad = radii[i];
        cands.push([Math.round(Math.cos(ang) * rad), ys[i], Math.round(Math.sin(ang) * rad)]);
      }
      if (!x4RayClearOfDockCanyon(cands[0], stPos)) continue;
      if (!x4RayClearOfDockCanyon(cands[n - 1], stPos)) continue;
      const pts = [stPos, ...cands];
      let ok = true;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const legLen = x4Dist3(a, b);
        if (legLen < 15000 || legLen > 47000) { ok = false; break; }
        if (x4DistPointSeg3(origin, a, b) < 1700) { ok = false; break; }
      }
      for (let i = 0; ok && i < cands.length; i++) {
        for (let j = i + 1; j < cands.length; j++) {
          if (x4Dist3(cands[i], cands[j]) < 12000) { ok = false; break; }
        }
      }
      if (ok) chosenCenters = cands;
    }

    if (!chosenCenters) {
      const fallback = presets[0];
      chosenCenters = fallback.map((off, i) => {
        const ang = stAng + off * deg;
        const rad = radii[i];
        return [Math.round(Math.cos(ang) * rad), ys[i], Math.round(Math.sin(ang) * rad)];
      });
    }

    regions = regionSeeds.map((r, i) => ({
      id: def.id + '_r' + (i + 1),
      name: r.name,
      kind: r.kind,
      center: chosenCenters[i],
      radius: discRadii[i],
    }));

    lanes = [{ from: 'core', to: regions[0].id }];
    for (let i = 1; i < regions.length; i++) {
      lanes.push({ from: regions[i - 1].id, to: regions[i].id });
    }
    lanes.push({ from: regions[regions.length - 1].id, to: 'core' });

    const ringPts = [stPos, ...regions.map((r) => r.center)];
    for (let i = 0; i < ringPts.length; i++) {
      laneSegs.push([ringPts[i], ringPts[(i + 1) % ringPts.length]]);
    }
  }

  const clearOfLanes = (pos, minLaneGap) => {
    for (let i = 0; i < laneSegs.length; i++) {
      if (x4DistPointSeg3(pos, laneSegs[i][0], laneSegs[i][1]) < minLaneGap) return false;
    }
    return true;
  };
  const clearOfRegions = (pos, extraPad) => {
    for (let i = 0; i < regions.length; i++) {
      if (x4Dist3(pos, regions[i].center) < regions[i].radius + extraPad) return false;
    }
    return true;
  };

  // Helper to place an anchor near a preferred angle/radius while guaranteeing clearances.
  const placeAnchor = (prefAng, minR, maxR, yVal, checkFn) => {
    const midR = (minR + maxR) * 0.5;
    const rSteps = [0, 0.25, -0.25, 0.45, -0.45];
    const span = maxR - minR;
    for (let ring = 0; ring < 36; ring++) {
      const aOff = ring === 0 ? 0 : ((ring % 2 === 1 ? 1 : -1) * Math.ceil(ring / 2) * 0.1745);
      const ang = x4WrapAngle(prefAng + aOff);
      for (let ri = 0; ri < rSteps.length; ri++) {
        const rad = x4Clamp(midR + rSteps[ri] * span, minR, maxR);
        const pos = [Math.round(Math.cos(ang) * rad), yVal, Math.round(Math.sin(ang) * rad)];
        if (checkFn(pos)) return pos;
      }
    }
    // Wide golden-angle fallback sweep with slightly relaxed radius search.
    for (let k = 0; k < 120; k++) {
      const ang = x4WrapAngle(prefAng + k * 2.39996323);
      const rad = minR + ((k % 7) / 6) * (maxR - minR);
      const pos = [Math.round(Math.cos(ang) * rad), yVal, Math.round(Math.sin(ang) * rad)];
      if (checkFn(pos)) return pos;
    }
    return [Math.round(Math.cos(prefAng) * midR), yVal, Math.round(Math.sin(prefAng) * midR)];
  };

  // 3. Gates (17,000–24,500 u) & optional Lamplighter hub (18,500–24,500 u).
  const placedMajor = [];
  const origGates = Array.isArray(def.gates) ? def.gates : [];
  const gates = origGates.map((g, idx) => {
    const op = Array.isArray(g?.position) ? g.position : [2000, 60, 0];
    const prefAng = Math.hypot(op[0], op[2]) > 10 ? Math.atan2(op[2], op[0]) : (stAng + (idx + 1) * 2.1);
    const yVal = Math.round(x4Clamp((Number.isFinite(op[1]) ? op[1] : 60) * 2, -240, 240));
    const checkGate = (pos, minPeer, minLane, minRegPad) => (
      x4Dist3(pos, stPos) >= 12000
      && x4ClearOfDockCanyon(pos, stPos)
      && clearOfRegions(pos, minRegPad)
      && clearOfLanes(pos, minLane)
      && placedMajor.every((p) => x4Dist3(pos, p) >= minPeer)
    );
    let pos = placeAnchor(prefAng, 17500, 24200, yVal, (p) => checkGate(p, 8500, 2000, 2400));
    if (!checkGate(pos, 8500, 2000, 2400)) {
      pos = placeAnchor(prefAng, 16800, 24800, yVal, (p) => checkGate(p, 6000, 1400, 1400));
    }
    placedMajor.push(pos);
    return { ...g, position: pos };
  });

  let hub;
  if (def.hub && typeof def.hub === 'object') {
    const op = Array.isArray(def.hub.position) ? def.hub.position : [2000, 80, -2000];
    const prefAng = Math.hypot(op[0], op[2]) > 10 ? Math.atan2(op[2], op[0]) : (stAng + 2.4);
    const yVal = Math.round(x4Clamp((Number.isFinite(op[1]) ? op[1] : 80) * 2.4, -260, 260));
    const checkHub = (pos, minPeer, minLane, minRegPad) => (
      x4Dist3(pos, stPos) >= 12000
      && x4ClearOfDockCanyon(pos, stPos)
      && clearOfRegions(pos, minRegPad)
      && clearOfLanes(pos, minLane)
      && placedMajor.every((p) => x4Dist3(pos, p) >= minPeer)
    );
    let pos = placeAnchor(prefAng, 18500, 24500, yVal, (p) => checkHub(p, 8500, 2000, 2400));
    if (!checkHub(pos, 8500, 2000, 2400)) {
      pos = placeAnchor(prefAng, 18000, 24800, yVal, (p) => checkHub(p, 6000, 1400, 1400));
    }
    placedMajor.push(pos);
    hub = { ...def.hub, position: pos };
  }

  // 4. Primary asteroid field (9,000–14,500 u, dense cluster radius 240–300 u).
  let field = def.field;
  if (def.field && typeof def.field === 'object') {
    const oc = Array.isArray(def.field.center) ? def.field.center : [900, -40, 900];
    const prefAng = Math.hypot(oc[0], oc[2]) > 10 ? Math.atan2(oc[2], oc[0]) : (stAng + Math.PI);
    const yVal = Math.round(x4Clamp((Number.isFinite(oc[1]) ? oc[1] : -40) * 2.5, -240, 240));
    const radius = Math.round(x4Clamp(Number.isFinite(def.field.radius) ? def.field.radius : 260, 240, 300));
    const checkField = (pos, minLane, minMajor, minRegPad) => (
      x4Dist3(pos, stPos) >= 6500
      && x4ClearOfDockCanyon(pos, stPos)
      && clearOfRegions(pos, minRegPad)
      && clearOfLanes(pos, minLane)
      && placedMajor.every((p) => x4Dist3(pos, p) >= minMajor)
    );
    let center = placeAnchor(prefAng, 9200, 14500, yVal, (p) => checkField(p, 1600, 4500, 1800));
    if (!checkField(center, 1600, 4500, 1800)) {
      center = placeAnchor(prefAng, 8600, 14900, yVal, (p) => checkField(p, 1000, 3200, 1200));
    }
    field = { ...def.field, center, radius };
  }

  // 5. Landmarks (12,500–21,000 u, distinct from every anchor and corridor).
  const placedLandmarks = [];
  const landmarks = (Array.isArray(def.landmarks) ? def.landmarks : []).map((lm, idx) => {
    const op = Array.isArray(lm?.position) ? lm.position : [-1200, 60, 1200];
    const prefAng = Math.hypot(op[0], op[2]) > 10 ? Math.atan2(op[2], op[0]) : (stAng + 1.3 + idx * 1.9);
    const yVal = Math.round(x4Clamp((Number.isFinite(op[1]) ? op[1] : 60) * 2.4, -280, 280));
    const checkLm = (pos, minLane, minPeer, minRegPad) => (
      x4Dist3(pos, stPos) >= 4500
      && x4ClearOfDockCanyon(pos, stPos)
      && clearOfRegions(pos, minRegPad)
      && clearOfLanes(pos, minLane)
      && placedMajor.every((p) => x4Dist3(pos, p) >= minPeer)
      && (!field?.center || x4Dist3(pos, field.center) >= minPeer)
      && placedLandmarks.every((p) => x4Dist3(pos, p) >= minPeer)
    );
    let pos = placeAnchor(prefAng, 12800, 21200, yVal, (p) => checkLm(p, 1400, 3800, 1600));
    if (!checkLm(pos, 1400, 3800, 1600)) {
      pos = placeAnchor(prefAng, 12200, 21800, yVal, (p) => checkLm(p, 900, 2600, 1000));
    }
    placedLandmarks.push(pos);
    return { ...lm, position: pos };
  });

  const out = {
    ...def,
    station,
    field,
    gates,
    landmarks,
  };
  if (hub) out.hub = hub;
  if (regions.length) {
    out.regions = regions;
    out.lanes = lanes;
  }
  return out;
}

const EXPANDED_GENERATED_SYSTEMS = {};
for (const key of Object.keys(GENERATED_SYSTEMS)) {
  EXPANDED_GENERATED_SYSTEMS[key] = expandGeneratedSystemToX4(GENERATED_SYSTEMS[key]);
}

// Wave 19: merged galaxy — authored lane first (contacts.js ledger iteration
// rides SYSTEMS key order), then the 94 generated systems expanded to X4 scale.
// Generator validation prevents id collisions, so the spread order here fixes
// key order, not collision precedence.
export const SYSTEMS = { ...AUTHORED_SYSTEMS, ...EXPANDED_GENERATED_SYSTEMS };
export const JUMP = {
  // 4x megagate scale: BORE_RADIUS = 120, RING_TUBE = 8.8 (outer span ~360-440u,
  // half-depth <= 64u). ZONE/ARRIVAL_OFFSET stay in sync with gate-scale.js so
  // approach prompts open at the outer perimeter and arrivals spawn cleanly in
  // front of the bore face before drifting out of the jump zone.
  zone: 175, // activation range from gate
  chargeTime: 2.5, // s of tunnel/fade before arrival
  arrivalOffset: 145, // u past the destination gate toward system center
  arrivalDrift: 5, // u/s forward momentum an idle arrival keeps (#255 hold)
  graceSeconds: 60, // no hostile intent on arrival or new-game start (covers a gate hop)
  saveOnJump: true, // like dock/undock autosave §4.4
};

/**
 * Courier shadowing (issues #236/#237). Tuning only — the contract, geometry
 * and the frame integrator live in game/courier-shadow.js. These are the
 * design's PROVISIONAL playtest values, not measured balance conclusions.
 * Distances are world units; times are simulation seconds.
 *
 * No new event name, key, gauge, equipment SKU or currency belongs here: the
 * subtype reuses the espionage job family, existing comms and the Jobs desk.
 */
export const COURIER_SHADOW = Object.freeze({
  version: 2,
  deepSeconds: 30,
  deepPremium: 0.50,
  deepSuspicionGain: 4,
  // Issue #239: the effective dossier-pursuit rate by MOUNTED scanner tier,
  // indexed 0/1/2 (stock / Wolfeye Mk I / Wolfeye Mk II). Index 0 repeats
  // deepSuspicionGain above, which stays the compatibility default every
  // missing, malformed or out-of-range tier falls back to. Better instruments
  // corroborate with less revealing work; they never widen detection, change
  // the 150–400 band, the 10/s close rate, timing, grace or selection. No
  // version bump: this is tuning only and nothing new is persisted.
  deepSuspicionByScanner: Object.freeze([4, 3.5, 3]),
  slot: 2, // reserved for this subtype only; introductory spy keeps 0/1
  slotsPerSystem: 1,
  mission: 'courier-shadow',
  classKey: 'freighter',
  cruiseCap: 60, // <= SHIP_CLASSES.light.cruise: a starter hull can always keep station
  requiredSeconds: 30,
  minRange: 150, // inclusive lower edge of the safe observation band
  maxRange: 400, // inclusive upper edge
  suspicionMax: 100,
  suspicionGain: 10, // points/s inside minRange with clear sight
  suspicionDecay: 5, // points/s at any other distance or with sight broken
  warnAt: 40,
  graceSeconds: 8, // cumulative dangerous seconds AFTER a presented warning
  frameSeconds: 0.1, // hard cap of mission time per visible rendered frame
  deadlineSeconds: 900,
  rendezvousRange: 900, // |offset| from the station along the perpendicular T
  farRange: 1500, // the route's far waypoint along the same T
  corridorRadius: 50, // courier-motion corridor around the route segment
  // End turns: a freighter's ordinary minimum turn radius is 200 u, so an
  // arcing reversal would swing the hull far outside the 50 u corridor. The
  // courier instead holds station and pivots while its heading error exceeds
  // this angle (rad), then resumes ordinary route flight. 200*(1-cos 0.25) is
  // about 6 u of residual arc — well inside the 50 u corridor once the 34.6 u
  // freighter hull extent is taken out of it.
  turnHoldAngle: 0.25,
  observationEnvelope: 400, // the whole qualifying-ray volume beyond the corridor
  safetyMargin: 50,
});

/**
 * Issue #240: the ONE authored dossier-conflict scenario. Fixed scenario
 * tuning only — the mechanism lives in game/courier-shadow.js (validation and
 * copy) and systems/station.js (offer, choice, settlement).
 *
 * Exactly one employer/buyer pairing acquires conflict behaviour: a Red Ledger
 * shadow assignment posted at Ledger Anchorage (The Redmarch) whose courier
 * runs out of Veridian Spire (Veridian Reach). The Veridian Combine buys the
 * COMPLETED dossier exclusively, and only at that destination dock. No other
 * station, faction pairing, job family or mission is touched, and no new
 * currency, event, key, gauge or equipment SKU is introduced.
 *
 * The premium and the standing deltas below are provisional first-playtest
 * terms recorded in docs/missions/issue-240.md, not established economy
 * balance. Display names are NOT duplicated here: they are read from FACTIONS
 * and SYSTEMS so the copy can never drift from the authored world.
 */
export const DOSSIER_CONFLICT = Object.freeze({
  version: 1,
  /** The exact persisted literal. A row carrying anything else is rejected. */
  scenario: 'ledger-veridian-dossier-v1',
  originSystem: 'redmarch',
  destSystem: 'veridian',
  employerFaction: 'redledger',
  buyerFaction: 'veridian',
  /** C = D + round(D * buyerPremium), clamped to the existing pay bound. */
  buyerPremium: 0.50,
  /** Betrayal only. Honour, decline, abandonment and expiry are unchanged. */
  betrayEmployerStanding: -5,
  betrayBuyerStanding: 2,
  /**
   * The ordinary completion standing this scenario's copy QUOTES. It is not a
   * second writer: settlement still goes through the existing job path. It
   * must equal station.js MINING_REP, and a focused test pins the honoured
   * payout's real delta against this value so the disclosure cannot drift.
   */
  honorEmployerStanding: 2,
  /** Public evidence reference length; the full token stays internal. */
  refLength: 8,
  states: Object.freeze(['open', 'declined', 'honored', 'betrayed', 'void']),
});

/**
 * NPC escape (issue #68): a fleeing hull runs for a real physical gate or the
 * station holding lane instead of open space. Tuning only — the contract,
 * scoring and phase machine live in game/npc-escape.js. No damage, repair or
 * migration-timing value is introduced here: gate arrival reuses JUMP.zone and
 * JUMP.chargeTime, and the crossing itself reuses the existing migration ETA.
 */
export const ESCAPE = {
  version: 1,
  threatBubble: 260, // u — a pursuer inside this tube of the leg screens the route
  threatAheadMin: 0.02, // segment parameter: a threat behind the runner never screens
  threatBearingWeight: 1.6, // score penalty for a destination lying toward the threat
  noReturnPenalty: 1.25, // an edge without a return gate is a worse pursuit story
  engineOutStationBias: 0.6, // a limping hull weighs the near refuge higher
  gateArrive: JUMP.zone, // physical arrival radius at the gate bore (same zone the player uses)
  stationArrive: 34, // u from the prevalidated hull-safe hold point
  holdSpeed: 0.12, // fraction of class cruise while braking/holding at the destination
  brakeBand: 4, // start braking this many arrival radii out, so the hull settles
  turnSettle: 0.7, // arrival-speed share of turnRate×radius: turn circle fits inside
  sameDest: 40, // u — a recomputed endpoint this close is the SAME committed one
  revalidate: 6, // s between route revalidations (commit a choice, do not switch per frame)
  pressureRange: 900, // u — a threat this close to a holding hull is renewed pressure
  pressureRecent: 8, // s since the last hit that still counts as pressure
  dwellMin: 20, // s held outside the station before ordinary work may resume
  dwellSpan: 16,
  chargeDisruptWindow: 2.5, // s after a weapon hit that active fire disrupts gate-charge spool (#487)
  chargeDisruptDecay: 1.5, // s/s charge bleed rate while under active fire (#487)
  maxSpeed: 400, // sanity clamp for a restored/persisted speed
  maxCoord: 1e6, // sanity clamp for restored positions
};
// Yard papers give each purchased hull a name in its banner's idiom.
export const YARD_HULL_NAMES = Object.freeze({
  freehold: Object.freeze(['Kestrel Mercy', 'Slow Orison', 'Innisfree']),
  veridian: Object.freeze(['Patient Sorrow', 'Tessellate', 'Low Meridian']),
  redledger: Object.freeze(['Ninth Tooth', 'Sable Ilex', 'Copper Vane']),
  ferrous: Object.freeze(['Iron Warrant', 'Steadfast Anvil', 'Last Bastion']),
  gilded: Object.freeze(['Golden Promise', 'Silken Bond', 'Precious Debt']),
  assembly: Object.freeze(['Common Purpose', 'Quiet Consensus', 'Shared Horizon']),
  congregation: Object.freeze(['Further Dawn', 'Patient Pilgrim', 'Shoreward Hymn']),
  lamplighter: Object.freeze(['Kindled Hope', 'Night Lantern', 'Guiding Ember']),
  beautiful: Object.freeze(['Soft Awakening', 'Petal in Moonlight', 'Dreaming Tide']),
  unknowables: Object.freeze(['Between Stars', 'Unspoken Answer', 'Beyond Silence']),
});

export const FACTIONS = {
  freehold: { name: 'Freehold Compact', color: 0xb0703a, doctrine: 0.4 },
  redledger: { name: 'Red Ledger', color: 0xa03434, doctrine: 0.7 },
  veridian: { name: 'Veridian Combine', color: 0x58c49a, doctrine: 0.5 }, // wave 37: graphite/emerald per reference art (D1)
  hollow: { name: 'Hollow Reach', color: 0x7a6a8a, doctrine: 0.3 },
  independent: { name: 'Independent', color: 0x9aa7b8, doctrine: 0.5 },
  // Wave 19: the Ten Banners (docs/rimward-faction-lore-omp.md). 'hollow'
  // stays the deep-rim unclaimed key (EPICS.hollow depends on it).
  ferrous: { name: 'Ferrous Hegemony', color: 0x6e7b8a, doctrine: 0.9 },
  gilded: { name: 'Gilded Chain', color: 0xd4af37, doctrine: 0.6 },
  beautiful: { name: 'Beautiful Ones', color: 0x7fe0a8, doctrine: 0.2 },
  congregation: { name: 'Congregation of the Further Shore', color: 0xd8c690, doctrine: 0.3 },
  assembly: { name: 'The Assembly', color: 0x7fb8b8, doctrine: 0.5 }, // wave 37: teal optics per reference art
  lamplighter: { name: 'Lamplighter Guild', color: 0xffd27a, doctrine: 0.5 },
  unknowables: { name: 'Unknowables', color: 0xe8e8ff, doctrine: 0.0 },
};

// §15 bands: pacing and explore-survey pay multipliers moving rimward —
// farther out, longer silences and higher survey payouts (Issue #475).
export const BANDS = {
  0: { eventGapMult: 1.0, chatterMult: 1.0, songGapMult: 1.0, explorePayMult: 1.0 },
  1: { eventGapMult: 1.4, chatterMult: 0.6, songGapMult: 1.5, explorePayMult: 1.25 },
  2: { eventGapMult: 2.2, chatterMult: 0.25, songGapMult: 2.5, explorePayMult: 2.25 },
  3: { eventGapMult: 3.5, chatterMult: 0.1, songGapMult: 4.0, explorePayMult: 3.5 }, // the Hush: near-total silence
  4: { eventGapMult: 5.0, chatterMult: 0.05, songGapMult: 6.0, explorePayMult: 5.0 }, // the Verge: past silence — events almost never come
};

// Issue #377 / #475: explorer-tuned Band 0 survey pay baseline and cross-system
// fallback hop step (e.g. veil -> hush). Derived at quote time via
// BANDS[band].explorePayMult; never persisted separately (payQuoted stamps the
// accepted agreement).
export const EXPLORE_REWARD_BASE = 180;
export const EXPLORE_CROSS_HOP_STEP = 0.25;

// Wave 9: hermit economy (§15 band 4). SYSTEMS[id].hermit opts a station in.
// station.js prices trades with these multipliers, market.js slows the random
// walk by walkMult, and the first successful trade fires milestone
// 'hermitMarket' with this line.
export const HERMIT = {
  buyMult: 1.25, // scarcity markup on what the station sells
  sellMult: 1.25, // premium it pays for anything hauled out here
  walkMult: 0.25, // a market with no traffic barely drifts
  line: 'The Vigil trades without ceremony — weights, measures, payment. What you brought is the first new thing here in a long time.',
};

// Wave 24: generated-faction station services (generated-system depth, part 2).
// One distinctive modifier per faction flown by the 94 generated systems, each
// with a flavor line station.js surfaces in the matching service UI (the
// 'Comped by the keepers' precedent — a note line, never a new service).
// station.js applies each modifier in its own transaction path, composed
// multiplicatively AFTER the wave-6 epic multiplier: epic first, faction
// second. Ruling (wave 24): freehold/veridian/redledger entries apply ONLY at
// generated stations flying those flags — station.js guards the authored six
// by id, so authored-system pricing stays byte-identical; 'hollow' is
// authored-only and holds no entry. §25: no authored-mystery references.
export const FACTION_SERVICES = {
  freehold: { repairMult: 0.9, line: 'The grange keeps a yard crew — neighbors’ rates.' },
  veridian: { jobPayMult: 1.15, line: 'The Combine pays contract rates, on the dot, audited to the digit.' },
  redledger: { buyMult: 1.15, line: 'Every credit is counted twice — once by you, once by the Ledger.' },
  ferrous: { repairMult: 0.85, line: 'The yard owes the Bastion.' },
  gilded: { sellMult: 1.15, line: 'Everything has a price, and the Chain pays it on the fall of the gavel.' },
  beautiful: { sellMult: 0.85, line: 'They pay for beauty, not ballast — the offer is the offer.' },
  congregation: { jobPayMult: 1.2, line: 'The porters of the Further Shore are paid from the tithe chest.' },
  assembly: { repairMult: 1.1, line: 'Every rivet is stamped, logged, and billed.' },
  independent: { jobPayMult: 1.1, line: 'No tithe, no tariff — work pays what the hand that posted it can carry.' },
  lamplighter: { buyMult: 0.85, line: 'The Guild keeps the lights; no traveler pays full fare at the Last Beacon.' },
};

// Issue #375: hazard-aware recovery pay. A measured pirate ambush at starter
// gear cost 143 UU in repairs — 48% of the flat 300 UU recovery payout — so the
// payout scales with the ORIGIN system's pirate stock (SYSTEMS[id].cast.pirates,
// the bounty-bearing stock world.js spawns; bounty-0 crowd pirates are ambient
// traffic and stay out of the measure). Tier table maps cast.pirates -> pay
// multiplier, first matching band wins (highest minPirates first). JSON-plain
// and additive: a system with no cast reads as 0 pirates -> 1.0 (unchanged pay).
export const RECOVERY_HAZARD_TIERS = [
  { minPirates: 5, mult: 1.5 },
  { minPirates: 3, mult: 1.25 },
  { minPirates: 1, mult: 1.1 },
  { minPirates: 0, mult: 1.0 },
];

// Issue #479: pair #375 hazard-pay tiers with real wreck-site pirate risk.
// High-hazard tiers (cast.pirates >= 5, 1.5x pay) post 2 patrolling raiders at
// recovery wrecks (lead contests salvage directly without a cheap toll hail);
// moderate-hazard tiers (3..4 pirates, 1.25x pay) post 1 patrolling raider at
// replenished lane wrecks (`aft-rep-*`). All guard waypoints stay strictly
// outside station LAW_ZONE_RADIUS (300 u). Zero new persisted fields.
export const RECOVERY_HAZARD_PATROL = Object.freeze({
  highMinPirates: 5,
  moderateMinPirates: 3,
  highCount: 2,
  moderateCount: 1,
  orbitRadius: 210,
  minStationDist: 420,
  lawClearance: 380,
  guardRange: 800,
});

// Wave 25: generated-faction dockmaster voice (generated-system depth, part 3).
// One recognition greeting + one rumor preface per faction flown by the 94
// generated systems — contacts.js reads them behind AUTHORED_SYSTEMS by-id
// guards (the wave-24 ruling, same as FACTION_SERVICES), so the authored six
// stay byte-identical; 'hollow' is authored-only and holds no entry. The
// greeting carries no ship name — the trust-60 comp line owns ship
// recognition — and the preface adds voice only, never an event (Witness
// Rule §8.7): each one reads naturally before a space + any of rumorFor's
// three bodies. Voices follow generate-galaxy.mjs's CT_TONE tones. §25: no
// authored-mystery references.
export const FACTION_RECOGNITION = {
  freehold: 'Back on the porch already? There’s always a berth for a neighbor.',
  veridian: 'Your charter reads clean. The Combine notes a returning account.',
  redledger: 'You again. Your tally holds — the Ledger counts a pilot who pays.',
  ferrous: 'The watch logged your last pass. Standing orders: you’re cleared to berth.',
  gilded: 'A returning consignor — the Chain remembers a good account.',
  beautiful: 'Back beneath the chandeliers — the salon remembers every lovely silhouette.',
  congregation: 'The vigil kept your lamp lit. Welcome back to the fold, traveler.',
  assembly: 'Your berth filing is current — welcome back, registered pilot.',
  independent: 'Look who drifted back. No flag, no paperwork — just glad you made it.',
  lamplighter: 'The lamps held the lane for you. The Guild lights the way home.',
};
export const FACTION_RUMOR = {
  freehold: 'Word travels porch to porch.',
  veridian: 'The filings record it plainly.',
  redledger: 'The Ledger counted it twice, so it happened.',
  ferrous: 'The muster saw it. The Bastion doesn’t repeat hearsay.',
  gilded: 'It came under the gavel’s notice, certified and cataloged.',
  beautiful: 'The salon whispered it before the mirrors did.',
  congregation: 'It was sung at vigil; the psalms do not lie.',
  assembly: 'The log has it, stamped and filed.',
  independent: 'The drift talks, if you know how to listen.',
  lamplighter: 'The lights carried the word down the lane.',
};

// Wave 26: generated-faction comp voice (generated-system depth, part 4).
// One line per faction flown by the 94 generated systems — what a generated
// dockmaster's spent favor says when it comps the yard. station.js uses each
// line DUAL-USE: spoken in the people-card notice and shown verbatim as the
// repair screen's note (the 'Comped by the keepers' precedent), so every
// line is plain recorded speech, never an invented event. Same wave-24
// ruling: the authored six are guarded by id, so they stay byte-identical;
// 'hollow' is authored-only and holds no entry. Voices follow
// generate-galaxy.mjs's CT_TONE tones. §25: no authored-mystery references.
export const FACTION_COMP = {
  freehold: 'The grange covers a neighbor’s yard bill — mend her and sit a spell.',
  veridian: 'This berth’s yard work posts to the Combine’s account — waived, audited to the digit.',
  redledger: 'Your marker covers the yard tally; the Ledger calls the account even.',
  ferrous: 'Standing orders: the Bastion’s yard crews mend you — no charge logged.',
  gilded: 'The gavel falls — the Chain buys out the yard’s bill, certified and cataloged.',
  beautiful: 'The salon insists — a lovely hull mends on the house, beneath the chandeliers.',
  congregation: 'The tithe chest opens for a traveler — the yard’s labor is this vigil’s offering.',
  assembly: 'Yard charges waived — form-stamped, filed, and read into the record as paid.',
  independent: 'No flag, no bill — the drift fixes its own, and the yard owes you one.',
  lamplighter: 'The lamps keep the lane; the Guild keeps the yard bill — mend and travel lit.',
};

// ---------- Faction ranks (§12.x station depth) ----------
/**
 * Reputation → named rank. First rung whose min <= rep wins, so the ladder
 * is ordered best-to-worst. tier > 0 grants sell-price goodwill at stations
 * flying that faction's flag (station.js applies the bonus).
 */
export const RANK_LADDER = [
  { min: 50, name: 'Sworn', tier: 3 },
  { min: 25, name: 'Trusted', tier: 2 },
  { min: 10, name: 'Known', tier: 1 },
  { min: -10, name: 'Stranger', tier: 0 },
  { min: -25, name: 'Suspect', tier: -1 },
  { min: -1000, name: 'Marked', tier: -2 },
];
export function rankFor(rep) {
  for (const rung of RANK_LADDER) if (rep >= rung.min) return rung;
  return RANK_LADDER[RANK_LADDER.length - 1];
}

// ---------- Wave 6: origins, faction epics, named aces, mystery convergence ----------

/**
 * ORIGINS (§25 narrative & agency: "origins create situations without imposing
 * personalities"). Chosen once on a fresh boot (origins.js, only when no save
 * was restored); the choice adjusts starting conditions only and is remembered
 * in ctx.world.origin. Effects vocabulary:
 *   setCredits/setFear — absolute set; addCredits — delta on the 350 default;
 *   reputation — deltas merged into ctx.world.reputation;
 *   setBond/setHunger — ctx.bio overrides; addCargo — pushed into ctx.cargo;
 *   startSystem — restore-style rebind to another system (origins.js mirrors
 *     save.js's restore path: currentSystem, prices rebind, ship placement at
 *     that system's station, 'systemLoaded' emit);
 *   cluesFound — ids pre-pushed into ctx.world.mystery.found.
 */
export const ORIGINS = {
  greenhand: {
    name: 'Freehold Greenhand',
    line: 'A berth, a Freehold runabout, and no story yet.',
    effects: {},
  },
  ledgerDebt: {
    name: 'Ledger Debt',
    line: 'The Red Ledger owns your hull papers. Fly it off.',
    effects: { startSystem: 'rl_toll', addCredits: -1500, reputation: { redledger: -5, freehold: 10 } },
  },
  marked: {
    name: 'Marked',
    line: 'Veridian space has your face on a board. Someone downstream taught them to be careful.',
    effects: { startSystem: 'gc_auction', setFear: 15, reputation: { veridian: -15, redledger: 10 } },
  },
  beautiful: {
    name: 'Beautiful Ones Initiate',
    line: 'You were raised among grown ships. Yours chose you back.',
    effects: {
      startSystem: 'bt_cradle',
      setBond: 0.35,
      setHunger: 0.4,
      addCargo: [{ commodity: 'livingRock', units: 2 }],
    },
  },
  drifter: {
    name: 'Rim Drifter',
    line: 'You came in from the Redmarch with more questions than money.',
    effects: { setCredits: 600, setFear: 5, startSystem: 'redmarch', cluesFound: ['rm_c_tally'] },
  },
};

/**
 * EPICS (ladder #10 faction epics, derived from §29 + glossary — the §1-24
 * epic specs are truncated). One systemic arc per faction: three rank/clue
 * stages (wave 6) plus a fourth CAPSTONE stage (wave 7) gated on a systemic
 * condition, not a scripted quest. epics.js advances a stage the moment its
 * requirements hold, emits 'epicStage', and records progress in
 * ctx.world.epics = { [faction]: stageCount }.
 * Requirement vocabulary (stageHolds, epics.js):
 *   rankTier — rankFor(ctx.world.reputation[faction]).tier >= value
 *   cluesFound — ctx.world.mystery.found.length >= value
 *   landmarkVisited — id present in ctx.world.mystery.visited
 *   converged / deepened — ctx.world.mystery flags true
 *   credits — ctx.world.credits >= value (multiples of 500 only: the
 *     watched-value cache quantizes credits to 500-UU buckets)
 *   fear — ctx.world.fear >= value
 * Effect vocabulary (all read live at transaction/AI time; nothing here is
 * applied by mutating other modules' state). Effects MERGE by Object.assign
 * across achieved stages — a later stage's value REPLACES an earlier one
 * under the same key; capstone values below are totals, not deltas:
 *   sellMult/buyMult — station.js trade prices at stations of this faction
 *   repairMult — station.js refit pricing at this faction's station
 *   jobPayMult — station.js job payouts at this faction's station
 *   restrictedSellMult — station.js restricted-components sales (stacks with
 *     the wave-4 fixer markup)
 *   pirateResolveMod — npc.js adds this to computeResolve's personality arg
 *     for pirates of this faction (negative = they yield sooner)
 */
export const EPICS = {
  freehold: {
    faction: 'freehold',
    name: "The Shepherd's Lane",
    stages: [
      { requires: { rankTier: 1 }, effect: { repairMult: 0.9 },
        line: "The Compact posts your name under the Shepherd's old lane. Nobody has flown it in years; they are glad someone might." },
      { requires: { rankTier: 2 }, effect: { jobPayMult: 1.15 },
        line: 'Dock crews wave you into the short queue. The Shepherd blinks a little brighter when you pass. Nobody admits to maintaining it.' },
      { requires: { rankTier: 3 }, effect: { sellMult: 1.1 },
        line: 'The lane the Shepherd still broadcasts ends somewhere past the rim charts. The Compact swears you to it: when you find what is there, come home and tell them.' },
      // Capstone (wave 7): the lane's end exists — a second beacon in the Hush.
      { requires: { rankTier: 3, landmarkVisited: 'th_lanes_end' }, effect: { sellMult: 1.15 },
        line: 'You have flown the Shepherd\'s lane to its end and come home to say so. The Compact keeps no higher standing than a witness.' },
    ],
  },
  redledger: {
    faction: 'redledger',
    name: 'The Unfinished Column',
    stages: [
      { requires: { rankTier: 1 }, effect: { restrictedSellMult: 1.1 },
        line: "A Ledger clerk notes your name in a fresh column. 'Accounts in good standing,' she says, and doesn't smile." },
      { requires: { rankTier: 2 }, effect: { buyMult: 0.9 },
        line: "The Tithe Stone's unfinished column — a clerk asks, casual, what you would carve there. Every answer is written down." },
      { requires: { rankTier: 3 }, effect: { pirateResolveMod: -10 },
        line: "The Ledger strikes your tithe. Their pirates are told your hull is bad luck. The column stays unfinished, and now you know they are afraid to finish it." },
      // Capstone (wave 7): the column stays unfinished by your choice now.
      { requires: { rankTier: 3, credits: 8000 }, effect: { buyMult: 0.85 },
        line: "You could carve the column's last name a hundred times over. You don't. The Ledger respects an account that chooses to stay open." },
    ],
  },
  veridian: {
    faction: 'veridian',
    name: 'The Sixth Berth',
    stages: [
      { requires: { rankTier: 1 }, effect: { sellMult: 1.1 },
        line: "The Combine opens Hulk Row's manifests to you. Five hulls, no distress logs, and one berth scrubbed from every copy." },
      { requires: { rankTier: 2 }, effect: { repairMult: 0.85 },
        line: "Refinery crews leave a sixth bracket empty on the Row. 'Tradition,' they say. They won't say whose." },
      { requires: { rankTier: 3 }, effect: { jobPayMult: 1.25 },
        line: 'The Combine names you a partner of the Reach — and quietly asks you to stop asking about the sixth berth. The price of silence is excellent.' },
      // Capstone (wave 7): stand on the Row as Sworn and the berth answers.
      { requires: { rankTier: 3, landmarkVisited: 'vd_hulk_row' }, effect: { repairMult: 0.75 },
        line: 'Standing on the Row, you finally see it: the sixth bracket is not empty. It is reserved. The crews meet your eyes and say nothing at all.' },
    ],
  },
  hollow: {
    faction: 'hollow',
    name: 'What the Beacon Repeats',
    stages: [
      { requires: { cluesFound: 1 }, effect: { buyMult: 0.9 },
        line: "The anchorage has no ranks to give. The keeper logs your name beside the Quiet Beacon's one-word message, like you are part of the answer." },
      { requires: { cluesFound: 3 }, effect: { sellMult: 1.15 },
        line: "Out here your ship's song carries further than it should. The keeper says the Beacon changed its interval the day you arrived." },
      { requires: { cluesFound: 4 }, effect: { repairMult: 0.8 },
        line: "Whatever the Beacon repeats, your ship has started harmonizing with it. The keeper won't translate. She says you are closer than the colonies ever got." },
      // Capstone (wave 7): the mystery's second rung, witnessed.
      { requires: { deepened: true }, effect: { repairMult: 0.7 },
        line: 'The keeper closes her log. "It has your voice now," she says. "Whatever it becomes, it began with you." Her care costs you less; some debts the anchorage will not name.' },
    ],
  },
};

/**
 * Named aces with world.js-managed lineages (glossary: Named ace / Named
 * Gun). The hunter ace is NOT in any system's cast: world.js injects her
 * record into the redmarch record bank once ctx.world.fear crosses
 * fearThreshold (tracked in ctx.world.aceRivalry.hunterSpawned so the
 * injection happens exactly once, persisted). She hunts the player like an
 * ace and never migrates. Carver Illyx IS authored in the Freehold cast
 * (createRecords); his entry here exists so world.js can spawn his kin.
 */
export const ACES = {
  hunter: {
    name: 'Sister Vane',
    system: 'redmarch',
    faction: 'redledger',
    classKey: 'ace',
    bounty: 4000,
    cargo: [{ commodity: 'restrictedComponents', units: 6 }],
    fearThreshold: 25,
    // Named-Gun lineage (wave 7): the name is a mantle, not a person. Each
    // time the hunter is defeated, a successor takes up the name after
    // lineage.respawnDelay world-seconds — same name, new pilot, harder
    // (record.resolve seeded base + resolvePerGeneration × generation, bounty
    // scaled by bountyGrowth^generation). The line ends at maxGenerations;
    // defeating the last bearer fires milestone 'namedGunBroken'. Progress
    // lives on ctx.world.aceRivalry { hunterGeneration, hunterDownAt }.
    lineage: { maxGenerations: 3, respawnDelay: 90, resolvePerGeneration: 12, bountyGrowth: 1.5 },
  },
  illyx: {
    name: 'Carver Illyx',
    system: 'freehold',
    faction: 'redledger',
    classKey: 'ace',
    bounty: 2500,
    // Freehold lineage (wave 8): where the Ledger's Vane is an institutional
    // mantle, Illyx's name is carried by kin. Each defeat lets the next
    // bearer take up the name after lineage.respawnDelay world-seconds —
    // same name, harder (record.resolve seeded base + resolvePerGeneration ×
    // generation, bounty scaled by bountyGrowth^generation). maxGenerations
    // 2 means exactly TWO bearers: Carver himself plus one successor —
    // defeating the successor breaks the line (milestone 'illyxLineBroken').
    // Progress lives on ctx.world.aceRivalry { illyxGeneration,
    // illyxDownAt }. No cargo field: the successor copies the Freehold
    // cast ace's restrictedComponents load in world.js.
    lineage: { maxGenerations: 2, respawnDelay: 120, resolvePerGeneration: 10, bountyGrowth: 1.4 },
  },
};

/**
 * NAMED_GUNS (wave 9): the rim reacts to having no Named Guns left. When
 * BOTH broken-line milestones ('namedGunBroken' + 'illyxLineBroken') sit in
 * ctx.world.milestones, world.js fires 'rimWithoutGuns' once and bumps
 * ctx.world.fear by fearBonus — the wave-7/8 lines were the Ledger's long
 * arm, and the lanes notice when the arm is gone. npc.js folds
 * brokenResolveMod into every pirate's resolve while the milestone stands
 * (systemic §7.2 shift, additive like the epic pirateResolveMod).
 *
 * Wave 10 — ASPIRANTS: once 'rimWithoutGuns' stands and fear sits at the top
 * of the economy (ECON.fear.lawfulClosesAt is 50, hence fearThreshold 50),
 * the rim grows NEW Named Guns. Aspirants are new names, not mantles — no
 * lineage, no Ledger contract — and each rises exactly once, in order,
 * while fear stays maxed. One flies at a time (aceRivalry.aspirantFlying);
 * the next rises aspirants.respawnDelay world-seconds after the last fell
 * (aspirantDownAt). When the third name is spent, no more rise. world.js
 * emits 'gunRisen' on each rise and fires milestone 'aspirantBroken' on the
 * first aspirant defeat. Progress lives on ctx.world.aceRivalry
 * { aspirantRisen, aspirantDownAt, aspirantFlying }.
 * Wave 11: when the third name falls the rim gets a final word — milestone
 * 'rimAnswered' + 'songShift' { reason: 'aftermath' } — not an ending (§25).
 */
export const NAMED_GUNS = {
  brokenResolveMod: -5, // pirates rim-wide yield sooner once no Named Gun flies
  fearBonus: 5, // one-time fear bump when the second line breaks
  aspirants: {
    fearThreshold: 50, // fear must be maxed (ECON.fear.lawfulClosesAt)
    respawnDelay: 150, // world-seconds after a defeat before the next name rises
    resolve: 75, // aspirants start hard — they studied two broken lines
    bounty: 4000,
    names: ['Harrow Quist', 'Saint Ruvic', 'Ash Bell'],
    lines: [
      'No line bought this one. Harrow Quist rides the lanes to see what broke the Guns.',
      'Saint Ruvic carries no mantle. He carries a heading — yours.',
      'Ash Bell learned your shape from two broken lines. The lanes have a third name now.',
    ],
  },
};

/**
 * CALLOW (wave 11): Old Callow sells what memory is worth — ONE vouch into
 * the keepers' second column, witness-rule safe (§8.7: nothing enters
 * world.incidents; the record's `vouched` flag, keeper trust/favors, and
 * milestone 'callowVouched' carry the witness). returnLines are his memory
 * of the lane — one per verge visit, rotating via rec.callowReturns on the
 * verge pirate record (persisted free through recordBanks). hailRange gates
 * the vouch OFFER: his live ship must be near, not just the record route.
 * The purchase itself lives in hail.js ('callowVouch' intent).
 * Wave 12: he keeps books on the player too. Once the record's `vouched`
 * flag stands (witness-rule safe §8.7 — recorded state, nothing invented),
 * his return lines come from vouchedReturnLines instead (same
 * rec.callowReturns cursor; he never asks how the word was spent, §25), and
 * a second sale is refused — refuseLines rotate via rec.callowRefusals, one
 * refusal per verge visit, no hail card, no price ('I sell it once').
 */
export const CALLOW = {
  hailRange: 800, // vouch offer range (u) — his live ship must be near
  vouchCost: 600,
  vouchTrust: 15, // trust granted to each deep-rim keeper on a vouch
  offerLine: "Back for more quiet? I can put your name in the keepers' second column. 600, and I sell it once.",
  vouchLine: "Done. The keepers write their own columns — but they'll write you in.",
  vouchMilestoneLine: 'Old Callow sold you a word in the two-column ledger. The keepers will honor it.',
  returnLines: [
    'Back again. The lane remembers you now — I keep its books.',
    "Nothing comes through here that I don't count. You're counted twice over.",
    "The quiet out here isn't empty. You know that better than most.",
  ],
  vouchedReturnLines: [
    'Your name is in their column now. I keep the books that say so.',
    'Back again. Some entries I balance in one column. Yours I balance in two.',
    "The keepers hold a column for owed words. You're written in it — I checked the sum.",
  ],
  refuseLines: [
    'One word is what I sold. The column doesn\'t take seconds.',
    "It's entered. It's balanced. Books like mine don't sell the same line twice.",
  ],
};

/**
 * Mystery next rung (§25: "the mystery increases curiosity before it increases
 * explanation" — this NEVER restates the buried truth). Once the player holds
 * cluesNeeded clues, mystery.js voices hintLine once and the site becomes
 * discoverable in its system (landmarks.js renders it only after the hint).
 * Proximity discovery at radius fires milestone 'convergence', the site line,
 * and 'songShift' — the §29 bio-path payoff: her song changes from here.
 * Progress persists inside ctx.world.mystery {convergeHinted, converged}.
 */
export const CONVERGENCE = {
  cluesNeeded: 3,
  hintLine: 'The clues you carry pull the same way — rimward, and down. The ship keeps singing one note longer than she used to.',
  site: {
    id: 'convergence',
    name: 'The Convergence',
    system: 'hollowreach',
    kind: 'anomaly',
    position: [-9800, 320, -6800],
    radius: 60,
    line: 'The tally, the shanty, the garden — they were never scattered. They were a heading. Your ship hums the last note of it, and something in the dark hums back in the same key.',
  },
};

/**
 * Mystery rung AFTER convergence (wave 7; §25 curiosity-before-explanation,
 * §27 — reference, never restate the buried truth). Once the player has
 * converged AND holds cluesNeeded clues (5 of the 6 authored — the last two
 * live in the Hush, so the chain pulls rimward), Echo voices hintLine once
 * (mystery.deepHinted); approaching the site then fires milestone
 * 'deepening', a 'deepening' event, and a second 'songShift'
 * { reason: 'deepening' } once ever (mystery.deepened).
 */
export const DEEPENING = {
  cluesNeeded: 5,
  hintLine: 'Since the dark first answered, her song has become a question asked twice. The second asking points past Hollow Reach — to the place the lane was always going.',
  site: {
    id: 'deepening',
    name: 'The Answer',
    system: 'hush',
    kind: 'anomaly',
    position: [4200, 380, 13400],
    radius: 60,
    line: 'It was never a place. It was a correspondence, and you have flown the whole length of it. Her song and the dark are one voice now — and it is not finished becoming.',
  },
};

/**
 * Origin payoff arcs (wave 7). Origins set situations; these close them.
 * world.js owns the checks; progress persists in ctx.world.originArc
 * (WORLD_FIELDS 'originArc'), a flat JSON-plain record:
 *   { calls, lastCallAt, debtCleared, collectorSent,
 *     calls2, lastCallAt2, collectorSent2, reenteredDebt, debtClearedAgain,
 *     marked, beautiful, drifter, greenhand,
 *     beautiful1, beautiful2, marked1, marked2,
 *     drifter1, drifter2, greenhand1, greenhand2 }
 * ledgerDebt is the deep arc, in two rounds. Round 1: while credits < 0 the
 * Ledger calls every callInterval world-seconds (escalating lines,
 * 'creditorCall' {stage,line}); the maxCalls-th call also injects the
 * collector (a named cutter, role 'pirate', hunts the player) into the
 * CURRENT system's record bank, once. Reaching credits >= 0 closes it:
 * milestone 'debtCleared', redledger rep +clearRepBonus. Round 2 (repeat
 * debtor): after debtCleared, dipping negative again sets reenteredDebt and
 * re-arms the arc — round2.maxCalls colder calls on round2.callInterval
 * ('creditorCall' stage 4/5), the last re-injecting Dresk once plus a
 * Whisper 'commLine'; climbing back to >= 0 fires milestone
 * 'debtClearedAgain' + round2.clearRepBonus. There is no third round. The
 * other four arcs fire one-time payoffs ('originPayoff' {id, line}) on
 * their condition; all four also grow two mid-beats each ('originBeat'
 * {id,line}, lines in beats) ahead of the payoff — beautiful/marked since
 * wave 8, drifter/greenhand added wave 9:
 *   marked — beats at fear 25 (veridian rep < 0) and veridian rep >= -5;
 *     payoff at veridian reputation >= 0 (the board comes down)
 *   beautiful — beats at growth 0.4 and 0.75; payoff at growth 1 (she
 *     finishes becoming)
 *   drifter — beats at the first EARNED clue (mystery.found reaches 2 —
 *     the origin grants rm_c_tally at pick) and at mystery.convergeHinted;
 *     payoff at mystery.converged (the tally's question, stood inside)
 *   greenhand — beats when any faction |reputation| or fear first reaches
 *     10 (the rim learns the name) and when any faction reputation first
 *     reaches 25 (a berth that is yours); payoff at any epic stage
 *     recorded (no story yet → a story)
 */
export const ORIGIN_ARCS = {
  ledgerDebt: {
    callInterval: 240, // world-seconds between come-due calls while in debt
    maxCalls: 3,
    repPerCall: -3, // each unanswered call costs redledger standing
    clearRepBonus: 10,
    callLines: [
      'Ledger hail: your account is past due, pilot. Fly it off faster.',
      'Ledger hail: the Column does not forget a name. Yours is written in red.',
      'Ledger hail: enough. A collector has your vector. Pay, or be collected.',
    ],
    collector: {
      name: 'Collector Dresk',
      classKey: 'cutter',
      faction: 'redledger',
      cargo: [{ commodity: 'restrictedComponents', units: 4 }],
      bounty: 0,
    },
    clearLine: 'Ledger hail: account closed. The Column strikes your name in black. The clerk almost smiles.',
    // Round 2 (repeat debtor): re-armed by dipping negative after
    // debtCleared. Colder, shorter — and Dresk never lost the vector.
    round2: {
      callInterval: 180,
      maxCalls: 2,
      repPerCall: -5,
      clearRepBonus: 5,
      callLines: [
        'Ledger hail: again. The Column noted the black ink; it notes the red twice as fast.',
        'Ledger hail: no patience this time. Collector Dresk kept your vector — and your name.',
      ],
      clearLine: 'Ledger hail: account closed a second time. The clerk does not almost-smile. The Column does not extend a third.',
    },
  },
  beats: {
    beautiful: [
      { id: 'beautiful1', line: 'She molts for the first time under your care — a slow hush of shed hull-skin drifting loose, and new growth beneath, soft and bright as morning.' },
      { id: 'beautiful2', line: 'Her new growth has begun to answer the dark on its own — small chords, unsolicited, curious. She is listening to something out there, and learning its shape.' },
    ],
    marked: [
      { id: 'marked1', line: 'The board in Veridian spacedock has a second sketch under your face now. Someone is paying to keep it current.' },
      { id: 'marked2', line: "A Combine clerk quietly misfiles your dossier. The board's copy of your face has begun to blur." },
    ],
    // Wave 9 mid-beats: drifter/greenhand grow two 'originBeat' steps each
    // ahead of their payoffs, same shape as beautiful/marked.
    drifter: [
      { id: 'drifter1', line: 'You found a second count the colonies stopped keeping. The tally-board was never alone — the rim keeps its own ledger of questions, and yours is not the longest.' },
      { id: 'drifter2', line: 'The pull rimward is not new to you. You have been following it since before you knew it had a direction.' },
    ],
    greenhand: [
      { id: 'greenhand1', line: "A dockhand you have never met uses your ship's name. Word travels the lanes faster than you do." },
      { id: 'greenhand2', line: 'You know which berth is yours, which clerk skims, which lane runs quiet. The Drift has stopped feeling like a question.' },
    ],
  },
  payoffs: {
    marked: 'The board in Veridian spacedock comes down. No announcement; one morning your face simply is not there. The Combine does not apologize — it un-remembers.',
    beautiful: 'She stretches the whole length of her new growth against the dark and hums, content. Whatever she is becoming, she is becoming it with you.',
    drifter: 'The tally ends where you are standing. You came in with more questions than money; you leave this one answered, and the rest no longer feel like debts.',
    greenhand: 'A berth, a Freehold runabout — and now a story. The Drift will want to hear it.',
  },
};

/** Ransom offer for a disabled/bargaining target (§7.8). */
export function ransomFor(state) {
  const [lo, hi] = ECON.ransomRate;
  return Math.round(state.bookValue * (lo + Math.random() * (hi - lo)));
}
/** Cargo value at current prices. */
export function cargoValue(cargo, prices) {
  return cargo.reduce((sum, c) => sum + (prices[c.commodity] ?? COMMODITIES[c.commodity]?.base ?? 0) * c.units, 0);
}
