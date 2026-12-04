/**
 * Curated Hull Socket Blueprints & Faction Chassis Affinities (Phase 1 — #441).
 *
 * Pure data + helpers: no THREE, no DOM, no ctx writes, prototype-safe
 * Object.hasOwn lookups on null-prototype frozen tables.
 *
 * Coordinate convention for anchorHint (consumed by Phase 2 sampleSurfacePoint):
 *   - Local -Z is forward (nose), +Z is aft (stern)
 *   - Local +Y is dorsal, -Y is ventral
 *   - Local -X is port, +X is starboard
 */

export const SOCKET_SIZES = Object.freeze(['S', 'M', 'L']);
export const MOUNT_TYPES = Object.freeze(['fixed', 'flex', 'ordnance', 'turret', 'utility']);
export const FACINGS = Object.freeze(['fore', 'aft', 'dorsal', 'ventral', 'port', 'starboard']);
export const CORE_SLOT_IDS = Object.freeze(['core_reactor', 'core_drives', 'core_shields', 'core_sensors']);

const RESERVED_KEYS = new Set([
  '__proto__', 'prototype', 'constructor', 'toString', 'valueOf',
  'hasOwnProperty', '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
]);

function makeNullMap(entries) {
  const map = Object.create(null);
  for (const [k, v] of entries) {
    if (typeof k !== 'string' || !k || RESERVED_KEYS.has(k)) continue;
    map[k] = v;
  }
  return Object.freeze(map);
}

export const SIZE_RANK = makeNullMap([
  ['S', 1],
  ['M', 2],
  ['L', 3],
]);

/** Down-fitting rule: S fits S/M/L, M fits M/L, L fits L only. */
export function sizeFits(modSize, slotSize) {
  if (typeof modSize !== 'string' || typeof slotSize !== 'string') return false;
  if (!Object.hasOwn(SIZE_RANK, modSize) || !Object.hasOwn(SIZE_RANK, slotSize)) return false;
  return SIZE_RANK[modSize] <= SIZE_RANK[slotSize];
}

/** Strict smaller-size check (e.g. ordnance slot accepting fixed weapon one size down). */
export function isSizeSmaller(modSize, slotSize) {
  if (typeof modSize !== 'string' || typeof slotSize !== 'string') return false;
  if (!Object.hasOwn(SIZE_RANK, modSize) || !Object.hasOwn(SIZE_RANK, slotSize)) return false;
  return SIZE_RANK[modSize] < SIZE_RANK[slotSize];
}

function hp(id, label, size, mountType, facing, normal, zFrac, xFrac, opts = {}) {
  const entry = {
    id,
    layer: 'hardpoint',
    label,
    size,
    mountType,
    facing,
    anchorHint: Object.freeze({
      normal: Object.freeze([normal[0], normal[1], normal[2]]),
      zFrac,
      xFrac,
    }),
  };
  if (opts.allowFlex === true) entry.allowFlex = true;
  return Object.freeze(entry);
}

function bay(id, label, size) {
  return Object.freeze({
    id,
    layer: 'internal',
    label,
    size,
  });
}

function coreSlotsFor(coreSize) {
  return Object.freeze([
    Object.freeze({ id: 'core_reactor', layer: 'core', coreKind: 'reactor', label: 'Reactor', size: coreSize }),
    Object.freeze({ id: 'core_drives', layer: 'core', coreKind: 'drives', label: 'Drives', size: coreSize }),
    Object.freeze({ id: 'core_shields', layer: 'core', coreKind: 'shields', label: 'Shield Gen', size: coreSize }),
    Object.freeze({ id: 'core_sensors', layer: 'core', coreKind: 'sensors', label: 'Sensors', size: coreSize }),
  ]);
}

function stockCoreEntries(coreSize) {
  const sz = coreSize.toLowerCase();
  return {
    core_reactor: { mod: `core_reactor_${sz}1` },
    core_drives: { mod: `core_drives_${sz}1` },
    core_shields: { mod: `core_shields_${sz}1` },
    core_sensors: { mod: `core_sensors_${sz}1` },
  };
}

function buildClassLayout({
  classKey,
  coreSize,
  dryMass,
  baseHold,
  reactorMult = 1.0,
  hardpoints,
  internals,
  stockNonCore,
}) {
  const frozenHp = Object.freeze(hardpoints);
  const frozenInt = Object.freeze(internals);
  const frozenCores = coreSlotsFor(coreSize);
  const allSlots = [...frozenHp, ...frozenInt, ...frozenCores];
  const slotEntries = allSlots.map((slot) => [slot.id, slot]);
  const slots = makeNullMap(slotEntries);
  const slotOrder = Object.freeze(allSlots.map((slot) => slot.id));

  const mergedStock = { ...stockNonCore, ...stockCoreEntries(coreSize) };
  const stockEntries = [];
  for (const slotId of slotOrder) {
    if (!Object.hasOwn(mergedStock, slotId)) continue;
    const raw = mergedStock[slotId];
    const clean = { mod: raw.mod };
    if (Number.isInteger(raw.group)) clean.group = raw.group;
    if (Number.isInteger(raw.ammo)) clean.ammo = raw.ammo;
    stockEntries.push([slotId, Object.freeze(clean)]);
  }
  const stockFit = makeNullMap(stockEntries);

  return Object.freeze({
    classKey,
    coreSize,
    dryMass,
    baseHold,
    reactorMult,
    hardpoints: frozenHp,
    internals: frozenInt,
    cores: frozenCores,
    slots,
    slotOrder,
    stockFit,
  });
}

/** Curated hull socket definitions for all 6 ship classes. */
export const HULL_SOCKETS = makeNullMap([
  ['light', buildClassLayout({
    classKey: 'light',
    coreSize: 'S',
    dryMass: 45,
    baseHold: 10,
    hardpoints: [
      hp('hp_fore_l', 'Fore Port', 'S', 'fixed', 'fore', [-1, 0, 0], -0.30, -0.46),
      hp('hp_fore_r', 'Fore Starboard', 'S', 'fixed', 'fore', [1, 0, 0], -0.30, 0.46),
      hp('hp_chin', 'Chin Flex', 'S', 'flex', 'fore', [0, -1, 0], -0.26, 0.0),
    ],
    internals: [
      bay('int_s1', 'Small Bay 1', 'S'),
      bay('int_s2', 'Small Bay 2', 'S'),
    ],
    stockNonCore: {
      hp_fore_l: { mod: 'pulse_cannon_s1', group: 1 },
      hp_fore_r: { mod: 'ion_disruptor_s1', group: 2 },
      hp_chin: { mod: 'mining_laser_s1', group: 3 },
      int_s1: { mod: 'int_cargo_s1' },
    },
  })],

  ['cutter', buildClassLayout({
    classKey: 'cutter',
    coreSize: 'S',
    dryMass: 58,
    baseHold: 12,
    hardpoints: [
      hp('hp_fore_l', 'Fore Port', 'S', 'fixed', 'fore', [-1, 0, 0], -0.32, -0.44),
      hp('hp_fore_r', 'Fore Starboard', 'S', 'fixed', 'fore', [1, 0, 0], -0.32, 0.44),
      hp('hp_nose', 'Nose Ordnance/Flex', 'M', 'ordnance', 'fore', [0, -1, 0], -0.42, 0.0, { allowFlex: true }),
      hp('hp_aft', 'Aft Utility', 'S', 'utility', 'aft', [0, 0, 1], 0.44, 0.0),
    ],
    internals: [
      bay('int_s1', 'Small Bay 1', 'S'),
      bay('int_s2', 'Small Bay 2', 'S'),
      bay('int_m1', 'Medium Bay 1', 'M'),
    ],
    stockNonCore: {
      hp_fore_l: { mod: 'pulse_cannon_s1', group: 1 },
      hp_fore_r: { mod: 'ion_disruptor_s1', group: 2 },
      int_m1: { mod: 'int_cargo_m1' },
    },
  })],

  ['heavy', buildClassLayout({
    classKey: 'heavy',
    coreSize: 'M',
    dryMass: 115,
    baseHold: 18,
    hardpoints: [
      hp('hp_fore_l', 'Fore Port', 'M', 'fixed', 'fore', [-1, 0, 0], -0.30, -0.50),
      hp('hp_fore_r', 'Fore Starboard', 'M', 'fixed', 'fore', [1, 0, 0], -0.30, 0.50),
      hp('hp_belly', 'Belly Ordnance/Flex', 'M', 'ordnance', 'fore', [0, -1, 0], -0.22, 0.0, { allowFlex: true }),
      hp('hp_dorsal', 'Dorsal Turret', 'S', 'turret', 'dorsal', [0, 1, 0], -0.06, 0.0),
      hp('hp_ventral', 'Ventral Turret', 'S', 'turret', 'ventral', [0, -1, 0], 0.06, 0.0),
    ],
    internals: [
      bay('int_s1', 'Small Bay 1', 'S'),
      bay('int_s2', 'Small Bay 2', 'S'),
      bay('int_m1', 'Medium Bay 1', 'M'),
      bay('int_m2', 'Medium Bay 2', 'M'),
    ],
    stockNonCore: {
      hp_fore_l: { mod: 'pulse_cannon_m1', group: 1 },
      hp_fore_r: { mod: 'ion_disruptor_m1', group: 2 },
      hp_belly: { mod: 'mining_laser_s1', group: 3 },
      int_m1: { mod: 'int_cargo_m1' },
      int_s1: { mod: 'int_cargo_s1' },
    },
  })],

  ['ace', buildClassLayout({
    classKey: 'ace',
    coreSize: 'S',
    dryMass: 64,
    baseHold: 10,
    // High-Output S-core chassis tune supporting twin M forward cannons + wings + dorsal turret.
    reactorMult: 1.35,
    hardpoints: [
      hp('hp_fore_l', 'Fore Port', 'M', 'fixed', 'fore', [-1, 0, 0], -0.34, -0.38),
      hp('hp_fore_r', 'Fore Starboard', 'M', 'fixed', 'fore', [1, 0, 0], -0.34, 0.38),
      hp('hp_wing_l', 'Port Wing', 'S', 'flex', 'fore', [0, -1, 0], -0.08, -0.68),
      hp('hp_wing_r', 'Starboard Wing', 'S', 'flex', 'fore', [0, -1, 0], -0.08, 0.68),
      hp('hp_dorsal', 'Dorsal Turret', 'S', 'turret', 'dorsal', [0, 1, 0], 0.04, 0.0),
    ],
    internals: [
      bay('int_s1', 'Small Bay 1', 'S'),
      bay('int_s2', 'Small Bay 2', 'S'),
      bay('int_m1', 'Medium Bay 1', 'M'),
    ],
    stockNonCore: {
      hp_fore_l: { mod: 'pulse_cannon_m1', group: 1 },
      hp_fore_r: { mod: 'ion_disruptor_m1', group: 2 },
      hp_wing_l: { mod: 'mining_laser_s1', group: 3 },
      int_s1: { mod: 'int_cargo_s1' },
    },
  })],

  ['freighter', buildClassLayout({
    classKey: 'freighter',
    coreSize: 'M',
    dryMass: 180,
    baseHold: 40,
    hardpoints: [
      hp('hp_fore_l', 'Fore Port Flex', 'S', 'flex', 'fore', [-1, 0, 0], -0.34, -0.44),
      hp('hp_fore_r', 'Fore Starboard Flex', 'S', 'flex', 'fore', [1, 0, 0], -0.34, 0.44),
      hp('hp_dorsal', 'Dorsal Turret', 'M', 'turret', 'dorsal', [0, 1, 0], -0.06, 0.0),
      hp('hp_ventral', 'Ventral Turret', 'M', 'turret', 'ventral', [0, -1, 0], 0.06, 0.0),
      hp('hp_aft', 'Aft Utility', 'M', 'utility', 'aft', [0, 0, 1], 0.45, 0.0),
    ],
    internals: [
      bay('int_s1', 'Small Bay 1', 'S'),
      bay('int_s2', 'Small Bay 2', 'S'),
      bay('int_m1', 'Medium Bay 1', 'M'),
      bay('int_m2', 'Medium Bay 2', 'M'),
      bay('int_l1', 'Large Bay 1', 'L'),
      bay('int_l2', 'Large Bay 2', 'L'),
      bay('int_l3', 'Large Bay 3', 'L'),
    ],
    stockNonCore: {
      hp_fore_l: { mod: 'pulse_cannon_s1', group: 1 },
      hp_fore_r: { mod: 'mining_laser_s1', group: 3 },
      int_l1: { mod: 'int_cargo_l1' },
      int_l2: { mod: 'int_cargo_l1' },
      int_l3: { mod: 'int_cargo_l1' },
    },
  })],

  ['frigate', buildClassLayout({
    classKey: 'frigate',
    coreSize: 'L',
    dryMass: 480,
    baseHold: 40,
    hardpoints: [
      hp('hp_bow_l', 'Bow Port Battery', 'L', 'fixed', 'fore', [-1, 0, 0], -0.38, -0.34),
      hp('hp_bow_r', 'Bow Starboard Battery', 'L', 'fixed', 'fore', [1, 0, 0], -0.38, 0.34),
      hp('hp_ord_l', 'Port Ordnance Pod', 'M', 'ordnance', 'fore', [-1, 0, 0], -0.22, -0.52),
      hp('hp_ord_r', 'Starboard Ordnance Pod', 'M', 'ordnance', 'fore', [1, 0, 0], -0.22, 0.52),
      hp('hp_tur_d1', 'Dorsal Turret', 'M', 'turret', 'dorsal', [0, 1, 0], -0.08, 0.0),
      hp('hp_tur_v1', 'Ventral Turret', 'M', 'turret', 'ventral', [0, -1, 0], 0.08, 0.0),
      hp('hp_tur_p1', 'Port Broadside Turret', 'M', 'turret', 'port', [-1, 0, 0], 0.02, -0.54),
      hp('hp_tur_s1', 'Starboard Broadside Turret', 'M', 'turret', 'starboard', [1, 0, 0], 0.02, 0.54),
    ],
    internals: [
      bay('int_s1', 'Small Bay 1', 'S'),
      bay('int_s2', 'Small Bay 2', 'S'),
      bay('int_m1', 'Medium Bay 1', 'M'),
      bay('int_m2', 'Medium Bay 2', 'M'),
      bay('int_m3', 'Medium Bay 3', 'M'),
      bay('int_l1', 'Large Bay 1', 'L'),
      bay('int_l2', 'Large Bay 2', 'L'),
      bay('int_l3', 'Large Bay 3', 'L'),
    ],
    stockNonCore: {
      hp_bow_l: { mod: 'pulse_cannon_l1', group: 1 },
      hp_bow_r: { mod: 'ion_disruptor_l1', group: 2 },
      int_l1: { mod: 'int_cargo_l1' },
    },
  })],
]);

function affinity(faction, label, summary, mods) {
  return Object.freeze({
    faction,
    label,
    summary,
    mods: Object.freeze(mods),
  });
}

/** Subtle built-in chassis affinities across all 10 faction banners. */
export const FACTION_AFFINITIES = makeNullMap([
  ['freehold', affinity(
    'freehold',
    'Grange Frame',
    '+10% internal bay mass efficiency',
    { internalMassMult: 0.90 },
  )],
  ['ferrous', affinity(
    'ferrous',
    'Bastion Plate',
    '+12% base hull & armor integrity',
    { hullMult: 1.12 },
  )],
  ['veridian', affinity(
    'veridian',
    'Combine Bus',
    '+10% reactor MW output',
    { reactorMult: 1.10 },
  )],
  ['redledger', affinity(
    'redledger',
    'Low-Profile Baffles',
    '-15% espionage suspicion & manifest signature',
    { suspicionMult: 0.85 },
  )],
  ['gilded', affinity(
    'gilded',
    'Merchant Charter',
    '+15% base hull hold capacity',
    { baseHoldMult: 1.15 },
  )],
  ['congregation', affinity(
    'congregation',
    'Vigil Shell',
    '+12% shield shell capacity & faster shield reboot',
    { shellMult: 1.12, shieldRebootMult: 0.88 },
  )],
  ['assembly', affinity(
    'assembly',
    'Precision Radiators',
    '+12% base thermal cooling rate',
    { coolMult: 1.12 },
  )],
  ['lamplighter', affinity(
    'lamplighter',
    'Wayfarer Trim',
    '+8% cruise & afterburner efficiency',
    { cruiseMult: 1.08, burnDrainMult: 0.92 },
  )],
  ['beautiful', affinity(
    'beautiful',
    'Living Grace',
    '+10% turn agility & +15% power regen',
    { turnMult: 1.10, powerRegenMult: 1.15 },
  )],
  ['unknowables', affinity(
    'unknowables',
    'Harmonic Lattice',
    '+12% screen regen & beam heat efficiency',
    { screenRegenMult: 1.12, beamHeatMult: 0.88 },
  )],
]);

export const HULL_CLASS_KEYS = Object.freeze(Object.keys(HULL_SOCKETS));
export const AFFINITY_FACTION_KEYS = Object.freeze(Object.keys(FACTION_AFFINITIES));

/** Prototype-safe hull layout lookup. Returns null for unknown/reserved keys. */
export function getHullLayout(classKey) {
  if (typeof classKey !== 'string' || !classKey || RESERVED_KEYS.has(classKey)) return null;
  return Object.hasOwn(HULL_SOCKETS, classKey) ? HULL_SOCKETS[classKey] : null;
}

/** Prototype-safe single-slot lookup on a class layout. */
export function getHullSlot(classKey, slotId) {
  const layout = getHullLayout(classKey);
  if (!layout || typeof slotId !== 'string' || !slotId || RESERVED_KEYS.has(slotId)) return null;
  return Object.hasOwn(layout.slots, slotId) ? layout.slots[slotId] : null;
}

/** Prototype-safe faction chassis affinity lookup (null for independent/hollow/unknown). */
export function getFactionAffinity(faction) {
  if (typeof faction !== 'string' || !faction || RESERVED_KEYS.has(faction)) return null;
  return Object.hasOwn(FACTION_AFFINITIES, faction) ? FACTION_AFFINITIES[faction] : null;
}

/** Return a fresh mutable copy of the stock T1 yard fit for a classKey (fallback light). */
export function buildStockFit(classKey) {
  const layout = getHullLayout(classKey) ?? HULL_SOCKETS.light;
  const out = {};
  for (const slotId of layout.slotOrder) {
    if (!Object.hasOwn(layout.stockFit, slotId)) continue;
    const src = layout.stockFit[slotId];
    const entry = { mod: src.mod };
    if (Number.isInteger(src.group)) entry.group = src.group;
    if (Number.isInteger(src.ammo)) entry.ammo = src.ammo;
    out[slotId] = entry;
  }
  return out;
}

/** Concise Yard/Drydock socket badge (e.g. "2M Fore · 1M Ord · 2S Tur · 4 Bays"). */
export function formatHullSocketSummary(classKey) {
  const layout = getHullLayout(classKey);
  if (!layout) return '';
  const groups = [];
  const buckets = new Map();
  for (const h of layout.hardpoints) {
    const tag = h.mountType === 'turret'
      ? 'Tur'
      : h.mountType === 'ordnance'
        ? 'Ord'
        : h.mountType === 'utility'
          ? 'Util'
          : 'Fore';
    const key = `${h.size} ${tag}`;
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  for (const [k, count] of buckets.entries()) {
    const [sz, tag] = k.split(' ');
    groups.push(`${count}${sz} ${tag}`);
  }
  groups.push(`${layout.internals.length} Bays`);
  return groups.join(' · ');
}
