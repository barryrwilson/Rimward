import {
  createShipState,
  SHIP_CLASSES,
  FACTIONS,
  DEFENSE,
  SUBSYSTEM_KEYS,
  ORIGINS,
  SYSTEMS,
  YARD_HULL_NAMES,
  cargoHoldFor,
  cargoHoldMax,
  HOLD_RACK_STEP,
} from './state.js';
import {
  sanitizeCargoList,
  sanitizeFaction,
  stripControlChars,
  requestAutosave,
  SAFE_ID,
  ID_MAX,
  NAME_MAX,
} from './save.js';
import {
  isLauncherId,
  isTurretId,
  healMissileAmmo,
  canSeat,
  maxTurretCount,
  turretCountFor,
} from './weapon-fit.js';
import { GRAFT_LIST_UU, livingTrainDests, minRepFor, trainListPrice, yardStockFor } from './shipyard.js';
import {
  HULL_SOCKETS,
  CORE_SLOT_IDS,
  getHullLayout,
  getHullSlot,
  buildStockFit,
} from './hull-sockets.js';
import {
  isValidModuleId,
  getModule,
  canFitModule,
  minRepForModule,
  modulePrice,
  moduleResalePrice,
  yardModulesFor,
} from './modules.js';
import {
  resolveShipFit,
  resolveMountedFit,
  sanitizeFit,
  deriveLegacyMirrors,
  buildFitFromLegacyRow,
  ammoMultForFit,
  effectiveAmmoMax,
  defaultFireGroupFor,
} from './ship-fit.js';

/**
 * Hangar persist + switch helpers — JSON-plain hull rows on ctx.world.hangar.
 * Wave 64: sanitize, park, starter migrate, player hullKind allowlist, switchTo.
 * Outfitter writes mounted-row gear, then mirrors to world. Envelope is authored
 * SHIP_CLASSES numbers. Mesh remount lives in ship.js. No THREE. SHP owns
 * player.hullKind; HUD reads only.
 */

export const HANGAR_CAP = 8;
export const LOCKER_CAP = 128;
export const LOCKER_QTY_MAX = 32;
export const PRESET_CAP = 3;
export const PRESET_NAME_MAX = 24;
const STARTER_ID = 'hull_starter';
const GIFT_HULL_ID = 'hull_seed_gift';
const RESERVED_IDS = new Set([
  '__proto__', 'prototype', 'constructor', 'toString', 'valueOf',
  'hasOwnProperty', '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
]);

function own(raw, key) {
  return Object.prototype.hasOwnProperty.call(raw, key) ? raw[key] : undefined;
}

function isPlainObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Allowlisted Magical Module Locker list: [{ id, qty }], cap 128, qty 1..32. */
export function sanitizeLockerList(raw) {
  if (!Array.isArray(raw)) return [];
  const counts = new Map();
  for (const item of raw) {
    if (!isPlainObj(item)) continue;
    const id = own(item, 'id');
    const qty = own(item, 'qty');
    if (!isValidModuleId(id)) continue;
    if (!Number.isInteger(qty) || qty < 1) continue;
    if (!counts.has(id) && counts.size >= LOCKER_CAP) continue;
    counts.set(id, Math.min(LOCKER_QTY_MAX, (counts.get(id) ?? 0) + qty));
  }
  const out = [];
  for (const [id, qty] of counts.entries()) out.push({ id, qty });
  return out;
}

/** Rebuild ctx.world.locker as fresh allowlisted literals. */
export function sanitizeLocker(ctx) {
  if (!ctx?.world) return [];
  const clean = sanitizeLockerList(ctx.world.locker);
  ctx.world.locker = clean;
  return clean;
}

/** Owned quantity of moduleId currently stored in ctx.world.locker. */
export function lockerCount(ctx, moduleId) {
  if (!isValidModuleId(moduleId)) return 0;
  const list = ctx?.world?.locker;
  if (!Array.isArray(list)) return 0;
  let total = 0;
  for (const item of list) {
    if (isPlainObj(item) && own(item, 'id') === moduleId && Number.isInteger(item.qty) && item.qty > 0) {
      total += item.qty;
    }
  }
  return total;
}

/** Add qty of a valid moduleId to ctx.world.locker (respecting caps). */
export function lockerAdd(ctx, moduleId, qty = 1) {
  if (!ctx?.world || !isValidModuleId(moduleId) || !Number.isInteger(qty) || qty < 1) {
    return { ok: false, reason: 'invalid', qtyAdded: 0 };
  }
  const list = sanitizeLocker(ctx);
  const existing = list.find((e) => e.id === moduleId);
  if (existing) {
    const room = LOCKER_QTY_MAX - existing.qty;
    if (room <= 0) return { ok: false, reason: 'locker-full', qtyAdded: 0 };
    const take = Math.min(qty, room);
    existing.qty += take;
    return { ok: take === qty, reason: take === qty ? null : 'locker-full', qtyAdded: take };
  }
  if (list.length >= LOCKER_CAP) return { ok: false, reason: 'locker-full', qtyAdded: 0 };
  const take = Math.min(qty, LOCKER_QTY_MAX);
  list.push({ id: moduleId, qty: take });
  return { ok: take === qty, reason: take === qty ? null : 'locker-full', qtyAdded: take };
}

/** Remove qty of a valid moduleId from ctx.world.locker. Fails closed if short. */
export function lockerTake(ctx, moduleId, qty = 1) {
  if (!ctx?.world || !isValidModuleId(moduleId) || !Number.isInteger(qty) || qty < 1) {
    return { ok: false, reason: 'invalid' };
  }
  const list = sanitizeLocker(ctx);
  const idx = list.findIndex((e) => e.id === moduleId);
  if (idx < 0 || list[idx].qty < qty) return { ok: false, reason: 'missing' };
  list[idx].qty -= qty;
  if (list[idx].qty <= 0) list.splice(idx, 1);
  return { ok: true };
}

function sanitizePresets(rawPresets, classKey) {
  if (!Array.isArray(rawPresets)) return [];
  const layout = getHullLayout(classKey) ?? HULL_SOCKETS.light;
  const out = [];
  for (const item of rawPresets) {
    if (out.length >= PRESET_CAP) break;
    if (!isPlainObj(item)) continue;
    const rawName = own(item, 'name');
    const cleaned = typeof rawName === 'string'
      ? stripControlChars(rawName).trim().slice(0, PRESET_NAME_MAX)
      : '';
    const name = cleaned || `Preset ${out.length + 1}`;
    const rawFit = own(item, 'fit');
    const fit = {};
    if (isPlainObj(rawFit)) {
      for (const slotId of layout.slotOrder) {
        if (!Object.prototype.hasOwnProperty.call(rawFit, slotId)) continue;
        const entry = rawFit[slotId];
        if (!isPlainObj(entry)) continue;
        const modId = own(entry, 'mod');
        if (typeof modId !== 'string' || !canFitModule(layout.classKey, slotId, modId)) continue;
        const mod = getModule(modId);
        const slot = layout.slots[slotId];
        const clean = { mod: mod.id };
        if (slot.layer === 'hardpoint' && mod.category !== 'turret') {
          const g = own(entry, 'group');
          clean.group = (Number.isInteger(g) && g >= 1 && g <= 5) ? g : defaultFireGroupFor(mod);
        }
        fit[slotId] = clean;
      }
    }
    out.push({ name, fit });
  }
  return out;
}

function classKeyOf(value) {
  return Object.prototype.hasOwnProperty.call(SHIP_CLASSES, value) ? value : 'light';
}

function healScanner(value) {
  return [0, 1, 2].includes(value) ? value : 0;
}

function healMiningLaser(value) {
  return [0, 1, 2, 3].includes(value) ? value : 0;
}

function healConcealed(value) {
  return value === true;
}

function healLauncher(classKey, value) {
  if (!canSeat(classKey, 'missile')) return '';
  return isLauncherId(value) ? value : '';
}

function healTurret(classKey, value) {
  const cap = maxTurretCount(classKey);
  if (cap <= 0 || !isTurretId(value)) return '';
  if (turretCountFor(value) > cap) return 'auto';
  return value;
}

function healCargoCapacity(value, classKey) {
  const floor = cargoHoldFor(classKey);
  const max = cargoHoldMax(classKey);
  if (typeof value !== 'number' || !Number.isFinite(value)) return floor;
  let n = value;
  if (n < floor) {
    const racks = Math.max(0, Math.round((n - 20) / HOLD_RACK_STEP) * HOLD_RACK_STEP);
    n = floor + Math.min(racks, HOLD_RACK_STEP * 2);
  }
  if (n < floor) n = floor;
  if (n > max) n = max;
  return n;
}

function trimCargoToCapacity(list, cap) {
  const out = [];
  let used = 0;
  for (const row of list) {
    if (used >= cap) break;
    const take = Math.min(row.units, cap - used);
    if (take <= 0) continue;
    if (take === row.units) out.push(row);
    else out.push({ ...row, units: take });
    used += take;
  }
  return out;
}

function graftedOwnTrue(obj) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, 'grafted') && obj.grafted === true;
}

function applyUnknowablesKind(obj, faction) {
  if (faction === 'unknowables') {
    obj.hullKind = 'living';
    delete obj.grafted;
  }
}

/** grafted: true only. Living / Unknowables never keep the flag. */
function applyGraftedAllowlist(row, raw) {
  if (graftedOwnTrue(raw)) row.grafted = true;
  if (row.hullKind === 'living') delete row.grafted;
  applyUnknowablesKind(row, row.faction);
}

function copyGraftedFromRow(p, row) {
  if (graftedOwnTrue(row)) p.grafted = true;
  else delete p.grafted;
  if (p.hullKind === 'living' || p.faction === 'unknowables') delete p.grafted;
}

function healPlayerGrafted(p) {
  if (!graftedOwnTrue(p)) delete p.grafted;
  if (p.hullKind === 'living' || p.faction === 'unknowables') delete p.grafted;
}

/** Patrol hunt floor. Same value as npc.js HOSTILE_STANDING (not exported). */
const HOSTILE_STANDING = -10;

function dockBannerOf(ctx) {
  const id = ctx?.world?.currentSystem;
  const raw = ctx?.systems?.[id]?.faction;
  return typeof raw === 'string' ? raw : '';
}

function standingOf(ctx, faction) {
  const bag = ctx?.world?.reputation;
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return 0;
  if (typeof faction !== 'string' || !Object.prototype.hasOwnProperty.call(bag, faction)) return 0;
  if (RESERVED_IDS.has(faction)) return 0;
  const n = bag[faction];
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

/** True when any sanitized hangar row still owns grafted: true. */
export function anyGrafted(ctx) {
  const hulls = ctx?.world?.hangar?.hulls;
  if (!Array.isArray(hulls)) return false;
  for (const row of hulls) {
    if (graftedOwnTrue(row)) return true;
  }
  return false;
}

/** Cap Beautiful standing at HOSTILE_STANDING while any grafted row remains. */
export function applyAbominationStanding(ctx) {
  if (!anyGrafted(ctx)) return;
  const world = ctx.world;
  if (!world) return;
  let bag = world.reputation;
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) {
    bag = {};
    world.reputation = bag;
  }
  const key = 'beautiful';
  if (RESERVED_IDS.has(key)) return;
  if (!Object.prototype.hasOwnProperty.call(FACTIONS, key)) return;
  const raw = Object.prototype.hasOwnProperty.call(bag, key) ? bag[key] : 0;
  const current = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
  bag[key] = Math.min(current, HOSTILE_STANDING);
}

function sanitizeName(value, classKey) {
  if (typeof value !== 'string') return SHIP_CLASSES[classKey]?.role ?? 'hull';
  const cleaned = stripControlChars(value).trim().slice(0, NAME_MAX);
  return cleaned || (SHIP_CLASSES[classKey]?.role ?? 'hull');
}

function isSafeHullId(value) {
  if (typeof value !== 'string' || !value || value.length > ID_MAX) return false;
  if (RESERVED_IDS.has(value)) return false;
  return SAFE_ID.test(value);
}

function vitalsFromResolved(resolved, raw) {
  const out = {
    hullMax: resolved.hullMax,
    screenMax: resolved.screenMax,
    shellMax: resolved.shellMax,
    engineMax: resolved.engineMax,
    weaponsMax: resolved.weaponsMax ?? resolved.engineMax,
    shieldsMax: resolved.shieldsMax ?? resolved.engineMax,
    sensorsMax: resolved.sensorsMax ?? resolved.engineMax,
  };
  for (const k of ['hull', 'screen', 'shell', 'engine', 'weapons', 'shields', 'sensors']) {
    const maxKey = k + 'Max';
    const nextMax = out[maxKey];
    const hasVal = raw && typeof raw[k] === 'number' && Number.isFinite(raw[k]);
    const hasOldMax = raw && typeof raw[maxKey] === 'number' && Number.isFinite(raw[maxKey]) && raw[maxKey] > 0;
    if (!hasVal) {
      out[k] = nextMax;
    } else if (hasOldMax && raw[maxKey] !== nextMax) {
      const missing = Math.max(0, raw[maxKey] - Math.max(0, raw[k]));
      const kept = Math.max(0, Math.min(nextMax, nextMax - missing));
      out[k] = raw[k] > 0 && kept <= 0 ? 1 : kept;
    } else {
      out[k] = Math.max(0, Math.min(raw[k], nextMax));
    }
  }
  const heatMax = resolved.heatMax ?? 100;
  const heat = raw && typeof raw.heat === 'number' && Number.isFinite(raw.heat) && raw.heat >= 0
    ? Math.min(raw.heat, heatMax)
    : 0;
  out.heat = heat;
  return out;
}

/** True when hangar can take one more purchased row. */
export function canAcceptPurchase(ctx) {
  if (!ctx?.world) return false;
  sanitizeHangar(ctx);
  const hulls = ctx.world.hangar?.hulls;
  return Array.isArray(hulls) && hulls.length < HANGAR_CAP;
}

/** Park the live mount, then append a sanitized row. Does not remount. */
export function addPurchasedHull(ctx, raw) {
  sanitizeHangar(ctx);
  const rec = sanitizeHangarRecord(raw);
  if (!rec) return { ok: false, reason: 'invalid' };
  const hangar = ctx.world.hangar;
  if (!hangar || !Array.isArray(hangar.hulls) || hangar.hulls.length >= HANGAR_CAP) {
    return { ok: false, reason: 'full' };
  }
  parkMounted(ctx);
  hangar.hulls.push(rec);
  return { ok: true, row: rec };
}

/** Fresh allowlisted hull row, or null if the id is unusable. */
export function sanitizeHangarRecord(raw, opts = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = own(raw, 'id');
  if (!isSafeHullId(id)) return null;
  const classKey = classKeyOf(own(raw, 'classKey'));
  const factionRaw = sanitizeFaction(own(raw, 'faction'));
  const faction = (factionRaw && !RESERVED_IDS.has(factionRaw)) ? factionRaw : 'independent';
  const rawFit = own(raw, 'fit');
  const hasExplicitFit = isPlainObj(rawFit);
  const overflow = Array.isArray(opts?.overflow) ? opts.overflow : null;

  let scanner;
  let miningLaser;
  let concealedMounts;
  let launcher;
  let turret;
  let missileAmmo;
  let cargoCapacity;
  let fit;

  if (hasExplicitFit) {
    fit = sanitizeFit(classKey, rawFit, { faction, overflow });
    const mirrors = deriveLegacyMirrors({ classKey, faction, fit });
    scanner = mirrors.scanner;
    miningLaser = mirrors.miningLaser;
    concealedMounts = mirrors.concealedMounts;
    launcher = mirrors.launcher;
    turret = mirrors.turret;
    missileAmmo = mirrors.missileAmmo;
    cargoCapacity = mirrors.cargoCapacity;
  } else {
    cargoCapacity = healCargoCapacity(own(raw, 'cargoCapacity'), classKey);
    launcher = healLauncher(classKey, own(raw, 'launcher'));
    turret = healTurret(classKey, own(raw, 'turret'));
    scanner = healScanner(own(raw, 'scanner'));
    miningLaser = healMiningLaser(own(raw, 'miningLaser'));
    concealedMounts = healConcealed(own(raw, 'concealedMounts'));
    missileAmmo = healMissileAmmo(launcher, own(raw, 'missileAmmo'));
    fit = buildFitFromLegacyRow({
      classKey,
      faction,
      scanner,
      miningLaser,
      concealedMounts,
      launcher,
      turret,
      missileAmmo,
      cargoCapacity,
    }, overflow);
  }

  const resolved = resolveShipFit({ classKey, faction, fit });
  const vitals = vitalsFromResolved(resolved, raw);

  const presets = sanitizePresets(own(raw, 'presets'), classKey);
  const row = {
    id,
    faction,
    classKey,
    name: sanitizeName(own(raw, 'name'), classKey),
    scanner,
    miningLaser,
    concealedMounts,
    launcher,
    turret,
    missileAmmo,
    cargoCapacity,
    cargo: trimCargoToCapacity(sanitizeCargoList(own(raw, 'cargo')), cargoCapacity),
    ...vitals,
    fit,
    presets,
  };
  const kind = own(raw, 'hullKind');
  if (kind === 'living' || kind === 'built') row.hullKind = kind;
  applyGraftedAllowlist(row, raw);
  // Issue #158/#159: a claimed prize kept in the hangar is `hot: true` only.
  // The flag never clears by itself; a sale pays the hot-hull rate.
  if (own(raw, 'hot') === true) row.hot = true;
  return row;
}

function packLiveHull(ctx, rowId) {
  const p = ctx.player;
  const world = ctx.world ?? {};
  const classKey = classKeyOf(p?.classKey);
  const factionRaw = sanitizeFaction(p?.faction);
  const faction = (factionRaw && !RESERVED_IDS.has(factionRaw)) ? factionRaw : 'independent';
  const existing = Array.isArray(world.hangar?.hulls)
    ? world.hangar.hulls.find((h) => h && h.id === rowId) ?? null
    : null;
  const raw = {
    id: rowId,
    faction,
    classKey,
    name: typeof world.shipName === 'string' ? world.shipName : p?.name,
    scanner: world.scanner,
    miningLaser: world.miningLaser,
    concealedMounts: world.concealedMounts,
    launcher: world.launcher,
    missileAmmo: world.missileAmmo,
    turret: world.turret,
    cargoCapacity: ctx.cargoCapacity,
    cargo: ctx.cargo,
    hull: p?.hull,
    hullMax: p?.hullMax,
    screen: p?.screen,
    screenMax: p?.screenMax,
    shell: p?.shell,
    shellMax: p?.shellMax,
    engine: p?.engine,
    engineMax: p?.engineMax,
    weapons: p?.weapons,
    weaponsMax: p?.weaponsMax,
    shields: p?.shields,
    shieldsMax: p?.shieldsMax,
    sensors: p?.sensors,
    sensorsMax: p?.sensorsMax,
    heat: p?.heat,
    hullKind: p?.hullKind,
  };
  if (existing && existing.classKey === classKey && isPlainObj(existing.fit)) {
    const clonedFit = JSON.parse(JSON.stringify(existing.fit));
    // Sync legacy missileAmmo spend only when an external caller mutated world.missileAmmo
    // directly (multi-rack fits keep authoritative per-slot ammo via spendSlotAmmo).
    if (
      existing.launcher === 'dart'
      && Number.isInteger(world.missileAmmo)
      && world.missileAmmo >= 0
      && existing.missileAmmo !== world.missileAmmo
    ) {
      for (const slotId of Object.keys(clonedFit)) {
        const mod = getModule(clonedFit[slotId]?.mod);
        if (mod && mod.family === 'missile') {
          clonedFit[slotId].ammo = world.missileAmmo;
          break;
        }
      }
    }
    raw.fit = clonedFit;
  }
  if (existing && Array.isArray(existing.presets)) {
    raw.presets = JSON.parse(JSON.stringify(existing.presets));
  }
  if (graftedOwnTrue(p)) raw.grafted = true;
  return sanitizeHangarRecord(raw);
}

const DEFAULT_START_SYSTEM = 'freehold';
const LIVING_STARTER_ORIGIN = 'beautiful';

/**
 * Authored starter hull spec for a chosen origin id.
 * Only 'beautiful' (Beautiful Ones Initiate) starts with the Player Living Hull
 * (procedural living light, faction 'independent'). Every other origin starts
 * with the smallest mechanical hull ('light', hullKind 'built') of the starting
 * system's faction. Missing/unknown origin falls back to the legacy independent
 * living light so pre-origin / legacy v1 save migrations stay backwards-compatible.
 */
export function starterShipSpecForOrigin(originId) {
  if (typeof originId !== 'string' || !originId || RESERVED_IDS.has(originId) || !Object.hasOwn(ORIGINS, originId)) {
    return {
      startSystem: DEFAULT_START_SYSTEM,
      faction: 'independent',
      classKey: 'light',
      hullKind: 'living',
      name: null,
    };
  }
  const fx = ORIGINS[originId]?.effects || {};
  const startSystem = (typeof fx.startSystem === 'string' && Object.hasOwn(SYSTEMS, fx.startSystem))
    ? fx.startSystem
    : DEFAULT_START_SYSTEM;
  const sysFaction = SYSTEMS[startSystem]?.faction;
  const isLiving = originId === LIVING_STARTER_ORIGIN;
  const faction = isLiving
    ? 'independent'
    : (typeof sysFaction === 'string' && sysFaction && !RESERVED_IDS.has(sysFaction) ? sysFaction : 'freehold');
  const classKey = 'light';
  const hullKind = isLiving ? 'living' : 'built';
  const names = Object.hasOwn(YARD_HULL_NAMES, faction) ? YARD_HULL_NAMES[faction] : null;
  const name = Array.isArray(names) && typeof names[0] === 'string' ? names[0] : null;
  return { startSystem, faction, classKey, hullKind, name };
}

function buildStarterRow(ctx, { stock = false, originId, keepCargo = false } = {}) {
  const p = ctx.player;
  const world = ctx.world ?? {};
  const hasExplicitOrigin = typeof originId === 'string' && Object.hasOwn(ORIGINS, originId);
  const useOriginSpec = hasExplicitOrigin || (stock && typeof world.origin === 'string' && Object.hasOwn(ORIGINS, world.origin));
  const spec = useOriginSpec ? starterShipSpecForOrigin(hasExplicitOrigin ? originId : world.origin) : null;
  const classKey = spec ? spec.classKey : classKeyOf(p?.classKey);
  const factionRaw = spec ? spec.faction : sanitizeFaction(p?.faction);
  const faction = (factionRaw && !RESERVED_IDS.has(factionRaw)) ? factionRaw : 'independent';
  const hullKind = spec ? spec.hullKind : 'living';
  const fresh = stock ? createShipState(classKey, { name: spec?.name ?? world.shipName ?? p?.name, faction, personality: 0 }) : null;
  const name = spec?.name
    ?? (typeof world.shipName === 'string' ? world.shipName : p?.name);
  const raw = {
    id: STARTER_ID,
    faction,
    classKey,
    name,
    scanner: stock ? 0 : world.scanner,
    miningLaser: stock ? 0 : world.miningLaser,
    concealedMounts: stock ? false : world.concealedMounts,
    cargoCapacity: stock ? cargoHoldFor(classKey) : ctx.cargoCapacity,
    cargo: (stock && !keepCargo) ? [] : ctx.cargo,
    hull: fresh ? fresh.hull : p?.hull,
    hullMax: fresh ? fresh.hullMax : p?.hullMax,
    screen: fresh ? fresh.screen : p?.screen,
    screenMax: fresh ? fresh.screenMax : p?.screenMax,
    shell: fresh ? fresh.shell : p?.shell,
    shellMax: fresh ? fresh.shellMax : p?.shellMax,
    engine: fresh ? fresh.engine : p?.engine,
    engineMax: fresh ? fresh.engineMax : p?.engineMax,
    weapons: fresh ? fresh.weapons : p?.weapons,
    weaponsMax: fresh ? fresh.weaponsMax : p?.weaponsMax,
    shields: fresh ? fresh.shields : p?.shields,
    shieldsMax: fresh ? fresh.shieldsMax : p?.shieldsMax,
    sensors: fresh ? fresh.sensors : p?.sensors,
    sensorsMax: fresh ? fresh.sensorsMax : p?.sensorsMax,
    heat: fresh ? 0 : p?.heat,
    hullKind,
  };
  if (stock) {
    raw.fit = buildStockFit(classKey);
    raw.presets = [];
  }
  const row = sanitizeHangarRecord(raw);
  if (row) {
    row.hullKind = hullKind;
    delete row.grafted;
    applyUnknowablesKind(row, row.faction);
    return row;
  }
  const fallback = sanitizeHangarRecord({
    id: STARTER_ID,
    hullKind,
    faction: spec ? spec.faction : 'independent',
    classKey: 'light',
    name: spec?.name ?? undefined,
    fit: buildStockFit('light'),
    presets: [],
  });
  fallback.hullKind = hullKind;
  delete fallback.grafted;
  return fallback;
}

function capHulls(rows, mountedId) {
  if (rows.length <= HANGAR_CAP) return rows;
  const extra = [];
  for (const row of rows) {
    if (row.id === mountedId) continue;
    extra.push(row);
    if (extra.length >= HANGAR_CAP - 1) break;
  }
  const keep = new Set([mountedId, ...extra.map((r) => r.id)]);
  return rows.filter((r) => keep.has(r.id));
}

function writeStarterHangar(ctx, { stock = false, originId, keepCargo = false } = {}) {
  const starter = buildStarterRow(ctx, { stock, originId, keepCargo });
  ctx.world.hangar = { mountedId: starter.id, hulls: [starter] };
  // Align player with the starter row so a later park cannot wipe it.
  if (ctx.player) {
    ctx.player.faction = starter.faction;
    ctx.player.classKey = starter.classKey;
    ctx.player.hullKind = starter.hullKind;
    delete ctx.player.grafted;
  }
  if (typeof starter.name === 'string' && starter.name) {
    ctx.world.shipName = starter.name;
  }
  return starter;
}

/**
 * Rebuild ctx.world.hangar to `{ mountedId, hulls }`.
 * Missing / empty hangar → one living starter from live player + world mirrors.
 */
export function sanitizeHangar(ctx) {
  if (!ctx.world) return;
  const rawHangar = ctx.world.hangar;
  if (!rawHangar || typeof rawHangar !== 'object' || Array.isArray(rawHangar)) {
    writeStarterHangar(ctx, { stock: false });
    applyAbominationStanding(ctx);
    return;
  }
  const src = own(rawHangar, 'hulls');
  if (!Array.isArray(src)) {
    writeStarterHangar(ctx, { stock: false });
    applyAbominationStanding(ctx);
    return;
  }
  const seen = new Set();
  const rows = [];
  const overflow = [];
  for (const item of src) {
    const rec = sanitizeHangarRecord(item, { overflow });
    if (!rec) continue;
    if (seen.has(rec.id)) continue;
    seen.add(rec.id);
    rows.push(rec);
  }
  if (overflow.length > 0) {
    sanitizeLocker(ctx);
    for (const modId of overflow) lockerAdd(ctx, modId, 1);
  }
  if (rows.length === 0) {
    writeStarterHangar(ctx, { stock: false });
    applyAbominationStanding(ctx);
    return;
  }
  const want = own(rawHangar, 'mountedId');
  let mountedId = typeof want === 'string' && seen.has(want) ? want : rows[0].id;
  const hulls = capHulls(rows, mountedId);
  if (!hulls.some((r) => r.id === mountedId)) mountedId = hulls[0].id;
  ctx.world.hangar = { mountedId, hulls };
  applyAbominationStanding(ctx);
}

/** Missing hangar → one living starter. Existing hangar is sanitized. */
export function ensureHangar(ctx) {
  sanitizeHangar(ctx);
}

/** Copy live mounted hull into its hangar row. JSON only. */
export function parkMounted(ctx) {
  const hangar = ctx.world?.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return;
  const packed = packLiveHull(ctx, hangar.mountedId);
  if (!packed) return;
  const idx = hangar.hulls.findIndex((h) => h.id === hangar.mountedId);
  // The live player carries no `hot` field: the flag rides the row (#158).
  if (idx >= 0 && hangar.hulls[idx]?.hot === true) packed.hot = true;
  if (idx < 0) hangar.hulls.unshift(packed);
  else hangar.hulls[idx] = packed;
}

/**
 * Player hullKind allowlist. Extra tokens deleted. Unknowables → living.
 * Live hold is ctx.cargo — drop player.cargo if present.
 */
export function healPlayerHullKind(ctx) {
  const p = ctx.player;
  if (!p) return;
  p.classKey = classKeyOf(p.classKey);
  const factionRaw = sanitizeFaction(p.faction);
  p.faction = (factionRaw && !RESERVED_IDS.has(factionRaw)) ? factionRaw : 'independent';
  if (p.hullKind !== 'living' && p.hullKind !== 'built') delete p.hullKind;
  if (p.faction === 'unknowables') p.hullKind = 'living';
  healPlayerGrafted(p);
  if (Object.prototype.hasOwnProperty.call(p, 'cargo')) delete p.cargo;
  if (Object.prototype.hasOwnProperty.call(p, 'hangarId')) delete p.hangarId;
  if (Object.prototype.hasOwnProperty.call(p, 'launcher')) delete p.launcher;
  if (Object.prototype.hasOwnProperty.call(p, 'turret')) delete p.turret;
  if (Object.prototype.hasOwnProperty.call(p, 'missileAmmo')) delete p.missileAmmo;
}

/** After hangar sanitize: mounted row identity wins on the player. */
export function syncMountedToPlayer(ctx) {
  const p = ctx.player;
  const hangar = ctx.world?.hangar;
  if (!p || !hangar || !Array.isArray(hangar.hulls)) return;
  const row = hangar.hulls.find((h) => h.id === hangar.mountedId);
  if (!row) return;
  p.faction = row.faction;
  p.classKey = row.classKey;
  if (row.hullKind === 'living' || row.hullKind === 'built') p.hullKind = row.hullKind;
  else delete p.hullKind;
  if (row.faction === 'unknowables' || p.faction === 'unknowables') p.hullKind = 'living';
  copyGraftedFromRow(p, row);
  if (!Array.isArray(ctx.cargo)) ctx.cargo = [];
  else ctx.cargo.length = 0;
  for (const item of row.cargo) ctx.cargo.push({ ...item });
  ctx.cargoCapacity = row.cargoCapacity;
  applyResolvedFitToPlayer(ctx, row);
}

function mirrorStarterGear(ctx, starter) {
  ctx.world.scanner = starter.scanner;
  ctx.world.miningLaser = starter.miningLaser;
  ctx.world.concealedMounts = starter.concealedMounts;
  ctx.world.launcher = starter.launcher;
  ctx.world.missileAmmo = starter.missileAmmo;
  ctx.world.turret = starter.turret;
}

function mountedHangarRow(ctx) {
  const hangar = ctx.world?.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return null;
  return hangar.hulls.find((h) => h.id === hangar.mountedId) ?? null;
}

/** Hangar row wins. Missing hangar / starter rebuild force empty racks. */
export function syncMountedWeaponMirrors(ctx) {
  const world = ctx?.world;
  if (!world) return;
  const row = mountedHangarRow(ctx);
  if (!row) {
    world.launcher = '';
    world.missileAmmo = 0;
    world.turret = '';
    return;
  }
  world.launcher = row.launcher;
  world.missileAmmo = row.missileAmmo;
  world.turret = row.turret;
}

/**
 * Write allowlisted scanner / miningLaser / concealedMounts / cargoCapacity
 * plus launcher / missileAmmo / turret on the mounted hangar row, keep row.fit
 * synchronized, and mirror those fields to world (and hold). Unknown patch keys
 * are ignored. Does not remount. Does not write combat stats. Does not accept loadout.
 */
export function writeMountedGear(ctx, patch) {
  if (!ctx?.world || !patch || typeof patch !== 'object' || Array.isArray(patch)) return null;
  ensureHangar(ctx);
  const row = mountedHangarRow(ctx);
  if (!row) return null;
  let fitTouched = false;
  if (Object.prototype.hasOwnProperty.call(patch, 'scanner')) {
    row.scanner = healScanner(patch.scanner);
    ctx.world.scanner = row.scanner;
    fitTouched = true;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'miningLaser')) {
    row.miningLaser = healMiningLaser(patch.miningLaser);
    ctx.world.miningLaser = row.miningLaser;
    fitTouched = true;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'concealedMounts')) {
    row.concealedMounts = healConcealed(patch.concealedMounts);
    ctx.world.concealedMounts = row.concealedMounts;
    fitTouched = true;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'cargoCapacity')) {
    row.cargoCapacity = healCargoCapacity(patch.cargoCapacity, row.classKey);
    row.cargo = trimCargoToCapacity(sanitizeCargoList(row.cargo), row.cargoCapacity);
    ctx.cargoCapacity = row.cargoCapacity;
    fitTouched = true;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'launcher')) {
    row.launcher = healLauncher(row.classKey, patch.launcher);
    ctx.world.launcher = row.launcher;
    row.missileAmmo = healMissileAmmo(row.launcher, row.missileAmmo);
    ctx.world.missileAmmo = row.missileAmmo;
    fitTouched = true;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'missileAmmo')) {
    row.missileAmmo = healMissileAmmo(row.launcher, patch.missileAmmo);
    ctx.world.missileAmmo = row.missileAmmo;
    fitTouched = true;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'turret')) {
    row.turret = healTurret(row.classKey, patch.turret);
    ctx.world.turret = row.turret;
    fitTouched = true;
  }
  if (fitTouched) {
    // Rebuild row.fit faithfully from the patched legacy gear so v3 saves stay consistent.
    row.fit = buildFitFromLegacyRow(row);
    const resolved = resolveShipFit(row, { cargoUnits: usedCargoUnitsOf(ctx.cargo) });
    applyResolvedFitToPlayer(ctx, row, resolved);
    applyFlightEnvelope(ctx, row.classKey, resolved);
  }
  return row;
}

export const resolveMountedShipFit = resolveMountedFit;

/**
 * Apply resolved non-persisted fit stats (maxes, thermal, power, shields,
 * armor bleed resist, field repair, chaff) onto the mounted player ship state.
 * Preserves existing missing damage across max changes (zero free-repair exploit).
 */
export function applyResolvedFitToPlayer(ctx, row, resolvedInput = null) {
  const p = ctx?.player;
  if (!p) return null;
  const targetRow = row || mountedHangarRow(ctx);
  const resolved = resolvedInput ?? (targetRow
    ? resolveShipFit(targetRow, { cargoUnits: usedCargoUnitsOf(ctx.cargo) })
    : resolveMountedShipFit(ctx));
  if (!resolved) return null;

  for (const k of ['hull', 'screen', 'shell', 'engine', 'weapons', 'shields', 'sensors']) {
    const maxKey = k + 'Max';
    const nextMax = resolved[maxKey] ?? resolved.engineMax;
    const oldMax = Number.isFinite(p[maxKey]) && p[maxKey] > 0 ? p[maxKey] : nextMax;
    const oldVal = Number.isFinite(p[k]) ? p[k] : nextMax;
    if (oldMax !== nextMax) {
      const missing = Math.max(0, oldMax - Math.max(0, oldVal));
      const nextVal = Math.max(0, Math.min(nextMax, nextMax - missing));
      p[maxKey] = nextMax;
      p[k] = oldVal > 0 && nextVal <= 0 ? 1 : nextVal;
    } else {
      p[maxKey] = nextMax;
      p[k] = Math.max(0, Math.min(oldVal, nextMax));
    }
    if (targetRow) {
      targetRow[maxKey] = nextMax;
      targetRow[k] = p[k];
    }
  }

  // Thermal & power parameters (read by tickShipState, combat.js, hud.js)
  p.heatMax = resolved.heatMax;
  p.coolPerSec = resolved.coolPerSec;
  p.overheatUnlockAt = resolved.overheatUnlockAt;
  p.heatGenMult = resolved.heatGenMult;
  p.beamHeatMult = resolved.beamHeatMult;
  if (Number.isFinite(p.heat) && p.heat > p.heatMax) p.heat = p.heatMax;

  const oldPwrMax = Number.isFinite(p.powerMax) && p.powerMax > 0 ? p.powerMax : 100;
  p.powerMax = resolved.powerMax;
  p.powerRegen = resolved.powerRegen;
  if (ctx.flags?.docked || !Number.isFinite(p.power) || p.power >= oldPwrMax - 1e-6) {
    p.power = p.powerMax;
  } else {
    p.power = Math.max(0, Math.min(p.powerMax, p.power));
  }

  // Defense & recovery parameters
  p.screenDelay = resolved.screenDelay;
  p.shellDelay = resolved.shellDelay;
  p.shieldRegenMult = resolved.shieldRegenMult;
  p.subsysBleedResist = resolved.subsysBleedResist;
  p.fieldRepair = {
    hullPerSec: resolved.fieldRepair.hullPerSec,
    subsysPerSec: resolved.fieldRepair.subsysPerSec,
    calmDelay: resolved.fieldRepair.calmDelay,
    underFire: resolved.fieldRepair.underFire === true,
  };

  // Countermeasures & stealth parameters
  p.chaffMax = resolved.chaffMax;
  p.chaffSpoof = resolved.chaffSpoof;
  p.chaffAntiHeavy = resolved.chaffAntiHeavy === true;
  if (ctx.flags?.docked || !Number.isInteger(p.chaffCharges)) {
    p.chaffCharges = resolved.chaffMax;
  } else {
    p.chaffCharges = Math.max(0, Math.min(resolved.chaffMax, p.chaffCharges));
  }
  p.stealthLockBreak = resolved.stealthLockBreak === true;
  p.hasAutomine = resolved.hasAutomine === true;

  rebuildCombatFlags(p);
  return resolved;
}

/** Restore chaff countermeasure charges to full (called at dock / restock). */
export function restockChaff(ctx) {
  const p = ctx?.player;
  if (!p) return 0;
  const max = Number.isInteger(p.chaffMax) && p.chaffMax >= 0 ? p.chaffMax : 0;
  p.chaffCharges = max;
  return max;
}

/**
 * Spend `n` rounds from a specific fitted hardpoint slot on the mounted hull.
 * Syncs legacy missileAmmo mirrors when the slot holds a missile launcher.
 * Returns actual rounds spent (0 on empty/invalid; never adds heat).
 */
export function spendSlotAmmo(ctx, slotId, n = 1) {
  if (!Number.isInteger(n) || n <= 0) return 0;
  if (typeof slotId !== 'string' || !slotId || RESERVED_IDS.has(slotId)) return 0;
  const row = mountedHangarRow(ctx);
  if (!row || !isPlainObj(row.fit)) return 0;
  if (!Object.prototype.hasOwnProperty.call(row.fit, slotId)) return 0;
  const entry = row.fit[slotId];
  const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
  if (!mod || !(mod.ammoMax > 0)) return 0;
  const have = Number.isInteger(entry.ammo) && entry.ammo >= 0 ? entry.ammo : 0;
  if (have <= 0) return 0;
  const spent = Math.min(n, have);
  entry.ammo = have - spent;

  // Keep legacy missileAmmo mirror synchronized across fitted missile racks.
  if (mod.family === 'missile') {
    let totalMissile = 0;
    for (const k of Object.keys(row.fit)) {
      const m = getModule(row.fit[k]?.mod);
      if (m && m.family === 'missile' && Number.isInteger(row.fit[k].ammo) && row.fit[k].ammo > 0) {
        totalMissile += row.fit[k].ammo;
      }
    }
    row.missileAmmo = totalMissile;
    if (ctx.world) ctx.world.missileAmmo = totalMissile;
  }
  return spent;
}

/**
 * Decrement mounted hangar missileAmmo, the fitted missile slot ammo, and the
 * world mirror together. n must be a positive integer. No hangar / no row /
 * empty launcher / bad n spend 0. Does not add heat.
 */
export function spendMissileAmmo(ctx, n) {
  if (!Number.isInteger(n) || n <= 0) return 0;
  const row = mountedHangarRow(ctx);
  if (!row) return 0;
  if (row.launcher === '') return 0;
  const have = healMissileAmmo(row.launcher, row.missileAmmo);
  const spent = Math.min(n, have);
  row.missileAmmo = have - spent;
  if (isPlainObj(row.fit)) {
    for (const slotId of Object.keys(row.fit)) {
      const mod = getModule(row.fit[slotId]?.mod);
      if (mod && mod.family === 'missile') {
        row.fit[slotId].ammo = row.missileAmmo;
        break;
      }
    }
  }
  if (ctx.world) ctx.world.missileAmmo = row.missileAmmo;
  return spent;
}

const LIGHT_ACCEL_PER_CRUISE = 115 / 95;

let remountImpl = null;

/** ship.js registers mesh remount. Hangar stays THREE-free. */
export function registerPlayerRemount(fn) {
  remountImpl = typeof fn === 'function' ? fn : null;
}

function callRemount(ctx) {
  if (!remountImpl) return;
  remountImpl(ctx);
}

/**
 * Copy authored SHIP_CLASSES onto ctx.config.ship, modulated by the mounted
 * hull's resolved mass/drive multipliers (bounded 0.78–1.25x for docking safety).
 * Stock T1 fits have exact 1.0 multipliers. Do not persist ctx.config.ship.
 */
export function applyFlightEnvelope(ctx, classKey, resolvedInput = null) {
  const key = classKeyOf(classKey);
  const cls = SHIP_CLASSES[key];
  const ship = ctx.config?.ship;
  if (!cls || !ship) return key;

  let resolved = resolvedInput;
  if (!resolved) {
    const row = mountedHangarRow(ctx);
    if (row && row.classKey === key) {
      resolved = resolveMountedShipFit(ctx);
    }
  }
  const rawSpeedMult = Number.isFinite(resolved?.speedMult) && resolved.speedMult > 0 ? resolved.speedMult : 1;
  const rawStopMult = Number.isFinite(resolved?.stopMult) && resolved.stopMult > 0 ? resolved.stopMult : 1;
  const rawTurnMult = Number.isFinite(resolved?.turnMult) && resolved.turnMult > 0 ? resolved.turnMult : 1;
  // Snap tiny ±2% stock-baseline wiggles (e.g. a few cargo pods or Freehold
  // internal-mass trim on stock racks) to exact class numbers while preserving
  // full flight-feel modulation for real armor, drive, laden, or stripped refits.
  const speedMult = Math.abs(rawSpeedMult - 1) < 0.02 ? 1 : rawSpeedMult;
  const stopMult = Math.abs(rawStopMult - 1) < 0.02 ? 1 : rawStopMult;
  const turnMult = Math.abs(rawTurnMult - 1) < 0.02 ? 1 : rawTurnMult;
  const burnDrainMult = Number.isFinite(resolved?.burnDrainMult) && resolved.burnDrainMult > 0 ? resolved.burnDrainMult : 1;

  ship.maxSpeed = cls.cruise * speedMult;
  ship.travelSpeed = (cls.travel ?? 1550) * speedMult;
  ship.creep = cls.creep * Math.max(0.85, Math.min(1.15, speedMult));
  if (!ship.afterburner || typeof ship.afterburner !== 'object') {
    ship.afterburner = { multiplier: 2, burnTime: 6, cooldown: 8 };
  }
  ship.afterburner.multiplier = cls.cruise > 0 ? cls.burn / cls.cruise : 2;
  const stop = (cls.stopTime > 0 ? cls.stopTime : 2) * stopMult;
  ship.damping = 1 / stop;
  ship.acceleration = ship.maxSpeed * LIGHT_ACCEL_PER_CRUISE;
  ship.turnMult = turnMult;
  ship.burnDrainMult = burnDrainMult;
  return key;
}

function copyShipCfg(cfg) {
  if (!cfg) return null;
  return {
    maxSpeed: cfg.maxSpeed,
    travelSpeed: cfg.travelSpeed,
    creep: cfg.creep,
    acceleration: cfg.acceleration,
    damping: cfg.damping,
    turnMult: cfg.turnMult,
    burnDrainMult: cfg.burnDrainMult,
    afterburner: cfg.afterburner && typeof cfg.afterburner === 'object'
      ? { ...cfg.afterburner }
      : null,
  };
}

function restoreShipCfg(ship, snap) {
  if (!ship || !snap) return;
  if (snap.maxSpeed !== undefined) ship.maxSpeed = snap.maxSpeed;
  if (snap.travelSpeed !== undefined) ship.travelSpeed = snap.travelSpeed;
  if (snap.creep !== undefined) ship.creep = snap.creep;
  if (snap.acceleration !== undefined) ship.acceleration = snap.acceleration;
  if (snap.damping !== undefined) ship.damping = snap.damping;
  if (snap.turnMult !== undefined) ship.turnMult = snap.turnMult;
  if (snap.burnDrainMult !== undefined) ship.burnDrainMult = snap.burnDrainMult;
  if (snap.afterburner && ship.afterburner) Object.assign(ship.afterburner, snap.afterburner);
}

function captureSwitch(ctx) {
  const hangar = ctx.world?.hangar;
  const locker = ctx.world?.locker;
  return {
    player: ctx.player ? { ...ctx.player } : null,
    cargo: Array.isArray(ctx.cargo) ? ctx.cargo.map((row) => ({ ...row })) : [],
    cargoCapacity: ctx.cargoCapacity,
    hangar: hangar ? JSON.parse(JSON.stringify(hangar)) : undefined,
    locker: Array.isArray(locker) ? JSON.parse(JSON.stringify(locker)) : undefined,
    scanner: ctx.world?.scanner,
    miningLaser: ctx.world?.miningLaser,
    concealedMounts: ctx.world?.concealedMounts,
    launcher: ctx.world?.launcher,
    missileAmmo: ctx.world?.missileAmmo,
    turret: ctx.world?.turret,
    shipName: ctx.world?.shipName,
    configShip: copyShipCfg(ctx.config?.ship),
  };
}

function restoreSwitch(ctx, snap) {
  if (!snap) return;
  if (ctx.player && snap.player) {
    for (const k of Object.keys(ctx.player)) delete ctx.player[k];
    Object.assign(ctx.player, snap.player);
  }
  if (!Array.isArray(ctx.cargo)) ctx.cargo = [];
  else ctx.cargo.length = 0;
  for (const row of snap.cargo) ctx.cargo.push({ ...row });
  ctx.cargoCapacity = snap.cargoCapacity;
  if (ctx.world) {
    if (snap.hangar !== undefined) ctx.world.hangar = snap.hangar;
    if (snap.locker !== undefined) ctx.world.locker = snap.locker;
    ctx.world.scanner = snap.scanner;
    ctx.world.miningLaser = snap.miningLaser;
    ctx.world.concealedMounts = snap.concealedMounts;
    ctx.world.launcher = snap.launcher;
    ctx.world.missileAmmo = snap.missileAmmo;
    ctx.world.turret = snap.turret;
    ctx.world.shipName = snap.shipName;
  }
  restoreShipCfg(ctx.config?.ship, snap.configShip);
}

function rebuildCombatFlags(p) {
  if (!p) return;
  p.destroyed = false;
  p.disabled = false;
  p.surrendered = false;
  p.overheated = false;
  p.disabledDamage = 0;
  p.disabledSince = null;
  for (const ch of SUBSYSTEM_KEYS) {
    const max = p[ch + 'Max'] > 0 ? p[ch + 'Max'] : 1;
    p[ch + 'Out'] = Number.isFinite(p[ch]) ? (p[ch] / max) <= DEFENSE.engineOutAt : false;
  }
}

function loadMountedRow(ctx, row) {
  const p = ctx.player;
  const personality = p?.personality;
  const baseline = createShipState(row.classKey, { name: row.name, faction: row.faction, personality: 0 });
  delete baseline.personality;
  delete baseline.cargo;
  if (p) {
    Object.assign(p, baseline);
    if (personality !== undefined) p.personality = personality;
    else delete p.personality;
    for (const k of [
      'hull', 'hullMax', 'screen', 'screenMax', 'shell', 'shellMax',
      'engine', 'engineMax', 'weapons', 'weaponsMax', 'shields', 'shieldsMax', 'sensors', 'sensorsMax',
      'heat',
    ]) {
      if (Number.isFinite(row[k])) p[k] = row[k];
    }
    if (row.hullKind === 'living' || row.hullKind === 'built') p.hullKind = row.hullKind;
    else delete p.hullKind;
    p.faction = row.faction;
    p.classKey = row.classKey;
    if (row.faction === 'unknowables') p.hullKind = 'living';
    copyGraftedFromRow(p, row);
    if (Object.prototype.hasOwnProperty.call(p, 'cargo')) delete p.cargo;
    rebuildCombatFlags(p);
  }
  applyAbominationStanding(ctx);
  if (ctx.world) {
    ctx.world.scanner = row.scanner;
    ctx.world.miningLaser = row.miningLaser;
    ctx.world.concealedMounts = row.concealedMounts;
    ctx.world.launcher = row.launcher;
    ctx.world.missileAmmo = row.missileAmmo;
    ctx.world.turret = row.turret;
    ctx.world.shipName = row.name;
  }
  if (!Array.isArray(ctx.cargo)) ctx.cargo = [];
  else ctx.cargo.length = 0;
  for (const item of sanitizeCargoList(row.cargo)) ctx.cargo.push({ ...item });
  ctx.cargoCapacity = row.cargoCapacity;
  applyResolvedFitToPlayer(ctx, row);
}

function switchRefuseReason(ctx, id) {
  if (!ctx.flags?.docked) return 'not-docked';
  if (ctx.flags?.combat) return 'combat';
  if (ctx.gate?.jumping) return 'jump';
  if (ctx.player?.destroyed) return 'destroyed';
  if (ctx.flags?.paused) return 'paused';
  sanitizeHangar(ctx);
  const hangar = ctx.world?.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return 'missing';
  const row = hangar.hulls.find((h) => h.id === id);
  if (!row) return 'missing';
  if (hangar.mountedId === id) return 'already-mounted';
  return null;
}

/** Dock-only hangar swap. Station UI calls this. Mesh remount is registered by ship.js. */
export function switchTo(ctx, id) {
  const reason = switchRefuseReason(ctx, id);
  if (reason) return { ok: false, reason };
  const snap = captureSwitch(ctx);
  try {
    parkMounted(ctx);
    sanitizeHangar(ctx);
    const hangar = ctx.world.hangar;
    const row = hangar.hulls.find((h) => h.id === id);
    if (!row) return { ok: false, reason: 'missing' };
    loadMountedRow(ctx, row);
    hangar.mountedId = row.id;
    if (ctx.player?.faction === 'unknowables') ctx.player.hullKind = 'living';
    applyFlightEnvelope(ctx, row.classKey);
    callRemount(ctx);
    applyAbominationStanding(ctx);
    requestAutosave(ctx);
    return { ok: true };
  } catch {
    restoreSwitch(ctx, snap);
    try { callRemount(ctx); } catch { /* keep restored records */ }
    return { ok: false, reason: 'failed' };
  }
}

/** Restore / freshStart: envelope from the mounted class, then remount if a mesh exists. */
export function applyMountedFlight(ctx) {
  const row = mountedHangarRow(ctx);
  const key = ctx.player?.classKey;
  const resolved = row ? applyResolvedFitToPlayer(ctx, row) : null;
  applyFlightEnvelope(ctx, key, resolved);
  if (ctx.player?.faction === 'unknowables') ctx.player.hullKind = 'living';
  if (ctx.player) healPlayerGrafted(ctx.player);
  applyAbominationStanding(ctx);
  callRemount(ctx);
}

/** Mounted built hull only. Debits GRAFT_LIST_UU. No remount. */
export function graftMounted(ctx) {
  if (!ctx?.flags?.docked) return { ok: false, reason: 'dock' };
  if (ctx.flags?.combat) return { ok: false, reason: 'combat' };
  if (ctx.gate?.jumping) return { ok: false, reason: 'jump' };
  if (ctx.player?.destroyed) return { ok: false, reason: 'destroyed' };
  if (ctx.flags?.paused) return { ok: false, reason: 'paused' };
  if (dockBannerOf(ctx) !== 'gilded') return { ok: false, reason: 'banner' };
  if (standingOf(ctx, 'gilded') < 0) return { ok: false, reason: 'reputation' };
  sanitizeHangar(ctx);
  const hangar = ctx.world?.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return { ok: false, reason: 'missing' };
  const row = hangar.hulls.find((h) => h.id === hangar.mountedId);
  if (!row) return { ok: false, reason: 'missing' };
  if (row.faction === 'unknowables' || ctx.player?.faction === 'unknowables') {
    return { ok: false, reason: 'living' };
  }
  if (row.hullKind !== 'built') return { ok: false, reason: 'living' };
  if (graftedOwnTrue(row) || graftedOwnTrue(ctx.player)) return { ok: false, reason: 'already' };
  const price = GRAFT_LIST_UU;
  if (price == null || !Number.isInteger(price) || price < 0) {
    return { ok: false, reason: 'credits' };
  }
  const credits = ctx.world.credits;
  if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < price) {
    return { ok: false, reason: 'credits' };
  }
  row.grafted = true;
  if (ctx.player) copyGraftedFromRow(ctx.player, row);
  ctx.world.credits = credits - price;
  if (!(ctx.world.credits >= 0)) ctx.world.credits = 0;
  applyAbominationStanding(ctx);
  return { ok: true };
}

/** First dest in livingTrainDests, or null. */
export function nextTrainClass(classKey) {
  const dests = livingTrainDests(classKey);
  return dests.length ? dests[0] : null;
}

let trainInFlight = false;

function trainMountedUnlocked(ctx, destClass) {
  if (!ctx?.flags?.docked) return { ok: false, reason: 'dock' };
  if (ctx.flags?.combat) return { ok: false, reason: 'combat' };
  if (ctx.gate?.jumping) return { ok: false, reason: 'jump' };
  if (ctx.player?.destroyed) return { ok: false, reason: 'destroyed' };
  if (ctx.flags?.paused) return { ok: false, reason: 'paused' };
  if (dockBannerOf(ctx) !== 'beautiful') return { ok: false, reason: 'banner' };
  sanitizeHangar(ctx);
  const hangar = ctx.world?.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return { ok: false, reason: 'missing' };
  const row = hangar.hulls.find((h) => h.id === hangar.mountedId);
  if (!row) return { ok: false, reason: 'missing' };
  if (row.faction === 'unknowables' || ctx.player?.faction === 'unknowables') {
    return { ok: false, reason: 'faction' };
  }
  if (row.hullKind !== 'living') return { ok: false, reason: 'living' };
  if (graftedOwnTrue(row) || graftedOwnTrue(ctx.player)) return { ok: false, reason: 'living' };
  const dest = typeof destClass === 'string' ? destClass : '';
  const dests = livingTrainDests(row.classKey);
  if (!dest || dest === row.classKey || !dests.includes(dest)
    || !Object.prototype.hasOwnProperty.call(SHIP_CLASSES, dest)) {
    return { ok: false, reason: 'class' };
  }
  const rep = standingOf(ctx, 'beautiful');
  if (rep < 0 || rep < minRepFor(dest)) return { ok: false, reason: 'reputation' };
  const price = trainListPrice(rep, dest);
  if (price == null || !Number.isInteger(price) || price < 0) {
    return { ok: false, reason: 'credits' };
  }
  const credits = ctx.world.credits;
  if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < price) {
    return { ok: false, reason: 'credits' };
  }

  const snap = captureSwitch(ctx);
  try {
    parkMounted(ctx);
    const hangar2 = ctx.world.hangar;
    const idx = hangar2.hulls.findIndex((h) => h.id === hangar2.mountedId);
    if (idx < 0) throw new Error('train-missing');
    const parked = hangar2.hulls[idx];
    if (parked.faction === 'unknowables') throw new Error('train-faction');
    if (parked.hullKind !== 'living' || graftedOwnTrue(parked)) throw new Error('train-living');
    if (!livingTrainDests(parked.classKey).includes(dest)) throw new Error('train-class');
    const raw = {
      id: parked.id,
      hullKind: 'living',
      faction: parked.faction,
      classKey: dest,
      name: parked.name,
      scanner: parked.scanner,
      miningLaser: parked.miningLaser,
      concealedMounts: parked.concealedMounts,
      launcher: parked.launcher,
      missileAmmo: parked.missileAmmo,
      turret: parked.turret,
      cargoCapacity: parked.cargoCapacity,
      cargo: parked.cargo,
      hull: parked.hull,
      hullMax: parked.hullMax,
      screen: parked.screen,
      screenMax: parked.screenMax,
      shell: parked.shell,
      shellMax: parked.shellMax,
      engine: parked.engine,
      engineMax: parked.engineMax,
      weapons: parked.weapons,
      weaponsMax: parked.weaponsMax,
      shields: parked.shields,
      shieldsMax: parked.shieldsMax,
      sensors: parked.sensors,
      sensorsMax: parked.sensorsMax,
      heat: parked.heat,
      hot: parked.hot,
    };
    const rec = sanitizeHangarRecord(raw);
    if (!rec || rec.id !== parked.id || rec.classKey !== dest || rec.hullKind !== 'living') {
      throw new Error('train-record');
    }
    rec.hullKind = 'living';
    delete rec.grafted;
    hangar2.hulls[idx] = rec;
    loadMountedRow(ctx, rec);
    hangar2.mountedId = rec.id;
    applyFlightEnvelope(ctx, dest);
    callRemount(ctx);
    ctx.world.credits = credits - price;
    if (!(ctx.world.credits >= 0)) ctx.world.credits = 0;
    requestAutosave(ctx);
    return { ok: true, dest, price };
  } catch {
    restoreSwitch(ctx, snap);
    try { callRemount(ctx); } catch { /* keep restored records */ }
    return { ok: false, reason: 'failed' };
  }
}

/** Mounted living non-grafted hull. Debits yardPrice(dest). Same-row remount. */
export function trainMounted(ctx, destClass) {
  if (trainInFlight) return { ok: false, reason: 'busy' };
  trainInFlight = true;
  try {
    return trainMountedUnlocked(ctx, destClass);
  } finally {
    trainInFlight = false;
  }
}

function nextSeedId(hangar, stem) {
  if (typeof stem !== 'string' || !/^[a-z0-9_]+$/.test(stem)) return null;
  const used = new Set();
  for (const row of hangar?.hulls ?? []) {
    if (typeof row?.id === 'string') used.add(row.id);
  }
  for (let i = 1; i < 100; i++) {
    const id = `hull_${stem}_${i}`;
    if (!used.has(id) && id !== GIFT_HULL_ID && !RESERVED_IDS.has(id)) return id;
  }
  return null;
}

function livingSeedRaw(id) {
  const fresh = createShipState('light', { name: 'light', faction: 'beautiful' });
  return {
    id,
    hullKind: 'living',
    faction: 'beautiful',
    classKey: 'light',
    name: 'light',
    scanner: 0,
    miningLaser: 0,
    concealedMounts: false,
    launcher: '',
    missileAmmo: 0,
    turret: '',
    cargoCapacity: cargoHoldFor('light'),
    cargo: [],
    hull: fresh.hull,
    hullMax: fresh.hullMax,
    screen: fresh.screen,
    screenMax: fresh.screenMax,
    shell: fresh.shell,
    shellMax: fresh.shellMax,
    engine: fresh.engine,
    engineMax: fresh.engineMax,
    weapons: fresh.weapons,
    weaponsMax: fresh.weaponsMax,
    shields: fresh.shields,
    shieldsMax: fresh.shieldsMax,
    sensors: fresh.sensors,
    sensorsMax: fresh.sensorsMax,
    heat: 0,
  };
}

/**
 * Park, then append one living light Beautiful seed. Does not remount.
 * spec.id is an exact hull id. spec.stem mints hull_<stem>_N.
 */
export function grantLivingSeedRow(ctx, spec) {
  if (!ctx?.world) return { ok: false, reason: 'invalid' };
  sanitizeHangar(ctx);
  if (!canAcceptPurchase(ctx)) return { ok: false, reason: 'full' };
  const hangar = ctx.world.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return { ok: false, reason: 'full' };

  const wantId = spec && Object.prototype.hasOwnProperty.call(spec, 'id')
    ? spec.id : undefined;
  const stem = spec && Object.prototype.hasOwnProperty.call(spec, 'stem')
    ? spec.stem : undefined;
  let id;
  if (typeof wantId === 'string') id = wantId;
  else if (typeof stem === 'string') id = nextSeedId(hangar, stem);
  else return { ok: false, reason: 'invalid' };
  if (typeof id !== 'string' || !isSafeHullId(id) || RESERVED_IDS.has(id)) {
    return { ok: false, reason: 'invalid' };
  }
  if (typeof stem === 'string' && id === GIFT_HULL_ID) {
    return { ok: false, reason: 'invalid' };
  }
  if (hangar.hulls.some((row) => row && row.id === id)) {
    return { ok: false, reason: 'already' };
  }

  const rec = sanitizeHangarRecord(livingSeedRaw(id));
  if (!rec) return { ok: false, reason: 'invalid' };
  rec.hullKind = 'living';
  delete rec.grafted;
  if (rec.id !== id || rec.classKey !== 'light' || rec.faction !== 'beautiful') {
    return { ok: false, reason: 'invalid' };
  }
  if (rec.hullKind !== 'living') return { ok: false, reason: 'invalid' };

  const mountedId = hangar.mountedId;
  const added = addPurchasedHull(ctx, rec);
  if (!added.ok) return { ok: false, reason: added.reason === 'full' ? 'full' : 'invalid' };
  if (ctx.world.hangar.mountedId !== mountedId) ctx.world.hangar.mountedId = mountedId;
  requestAutosave(ctx);
  return { ok: true, row: added.row };
}

/**
 * Issue #158: take one UNMOUNTED row out of the hangar (the yard bought it).
 * The mounted row is never removed here; the mirrors stay untouched because
 * the live hull is not the one that left. Returns { ok, row } or a reason.
 */
export function removeHangarRow(ctx, id) {
  if (!ctx?.world) return { ok: false, reason: 'missing' };
  sanitizeHangar(ctx);
  const hangar = ctx.world.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return { ok: false, reason: 'missing' };
  if (typeof id !== 'string' || !isSafeHullId(id)) return { ok: false, reason: 'missing' };
  const idx = hangar.hulls.findIndex((h) => h.id === id);
  if (idx < 0) return { ok: false, reason: 'missing' };
  if (hangar.mountedId === id) return { ok: false, reason: 'mounted' };
  const [row] = hangar.hulls.splice(idx, 1);
  sanitizeHangar(ctx);
  return { ok: true, row };
}

/** Origin choice: mount the origin's starter hull, keep origin cargo, remount mesh. */
export function applyOriginStarterHull(ctx, originId) {
  if (!ctx?.world) return null;
  const starter = writeStarterHangar(ctx, { stock: true, originId, keepCargo: true });
  loadMountedRow(ctx, starter);
  applyMountedFlight(ctx);
  return starter;
}

/** Death no-save: one stock starter for the active origin. Do not keep parked rows. */
export function rebuildStarterHangar(ctx) {
  if (!ctx.world) return;
  const starter = writeStarterHangar(ctx, { stock: true });
  loadMountedRow(ctx, starter);
  mirrorStarterGear(ctx, starter);
  if (!Array.isArray(ctx.cargo)) ctx.cargo = [];
  else ctx.cargo.length = 0;
  ctx.cargoCapacity = cargoHoldFor(starter?.classKey);
}

// ---------- Phase 1 (#441): Locker, Refit & Preset Mutators ----------

function refitRefuseReason(ctx) {
  if (!ctx?.world || !ctx.flags?.docked) return 'dock';
  if (ctx.flags?.combat) return 'combat';
  if (ctx.gate?.jumping) return 'jump';
  if (ctx.player?.destroyed) return 'destroyed';
  if (ctx.flags?.paused) return 'paused';
  return null;
}

function usedCargoUnitsOf(list) {
  if (!Array.isArray(list)) return 0;
  let total = 0;
  for (const row of list) {
    if (row && Number.isFinite(row.units) && row.units > 0) total += row.units;
  }
  return total;
}

function syncRowMirrors(ctx, row, resolvedInput = null) {
  const resolved = resolvedInput ?? resolveShipFit(row);
  const mirrors = deriveLegacyMirrors(row, resolved);
  row.scanner = mirrors.scanner;
  row.miningLaser = mirrors.miningLaser;
  row.concealedMounts = mirrors.concealedMounts;
  row.launcher = mirrors.launcher;
  row.missileAmmo = mirrors.missileAmmo;
  row.turret = mirrors.turret;
  row.cargoCapacity = mirrors.cargoCapacity;
  row.cargo = trimCargoToCapacity(sanitizeCargoList(row.cargo), row.cargoCapacity);

  if (ctx?.world?.hangar?.mountedId === row.id) {
    ctx.world.scanner = row.scanner;
    ctx.world.miningLaser = row.miningLaser;
    ctx.world.concealedMounts = row.concealedMounts;
    ctx.world.launcher = row.launcher;
    ctx.world.missileAmmo = row.missileAmmo;
    ctx.world.turret = row.turret;
    ctx.cargoCapacity = row.cargoCapacity;
    if (Array.isArray(ctx.cargo)) {
      const trimmed = trimCargoToCapacity(sanitizeCargoList(ctx.cargo), row.cargoCapacity);
      ctx.cargo.length = 0;
      for (const item of trimmed) ctx.cargo.push(item);
    }
    const liveResolved = resolveShipFit(row, { cargoUnits: usedCargoUnitsOf(ctx.cargo) });
    applyResolvedFitToPlayer(ctx, row, liveResolved);
    applyFlightEnvelope(ctx, row.classKey, liveResolved);
  }
  return mirrors;
}

function countFitModules(fit) {
  const map = new Map();
  if (!isPlainObj(fit)) return map;
  for (const slotId of Object.keys(fit)) {
    const modId = fit[slotId]?.mod;
    if (typeof modId === 'string' && isValidModuleId(modId)) {
      map.set(modId, (map.get(modId) ?? 0) + 1);
    }
  }
  return map;
}

function simulateLockerDelta(lockerList, takes, adds) {
  const counts = new Map();
  for (const item of lockerList) counts.set(item.id, item.qty);
  for (const [id, qty] of takes.entries()) {
    const have = counts.get(id) ?? 0;
    if (have < qty) return { ok: false, reason: 'missing' };
    const next = have - qty;
    if (next <= 0) counts.delete(id);
    else counts.set(id, next);
  }
  for (const [id, qty] of adds.entries()) {
    if (!counts.has(id) && counts.size >= LOCKER_CAP) {
      return { ok: false, reason: 'locker-full' };
    }
    const next = (counts.get(id) ?? 0) + qty;
    if (next > LOCKER_QTY_MAX) return { ok: false, reason: 'locker-full' };
    counts.set(id, next);
  }
  const nextLocker = [];
  for (const [id, qty] of counts.entries()) nextLocker.push({ id, qty });
  return { ok: true, locker: nextLocker };
}

/**
 * Atomically commit a drafted `fit` onto the mounted (or specified) hull.
 * - Fails closed on dock/combat/jump/destroyed/paused, invalid slots/modules,
 *   missing core sockets, over-MW power, cargo overflow, missing dock stock,
 *   insufficient faction standing, locker overflow, or insufficient credits.
 * - Pulls owned modules from ctx.world.locker first (0 UU), buys only net new
 *   modules at standing-discounted yard prices, returns displaced owned modules
 *   to ctx.world.locker, debits net UU once, and writes through legacy mirrors.
 */
export function commitRefit(ctx, draftFit, opts = {}) {
  const block = refitRefuseReason(ctx);
  if (block) return { ok: false, reason: block };
  if (!isPlainObj(draftFit)) return { ok: false, reason: 'invalid' };

  sanitizeLocker(ctx);
  sanitizeHangar(ctx);
  const hangar = ctx.world.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return { ok: false, reason: 'missing' };

  const targetId = typeof opts.hullId === 'string' ? opts.hullId : hangar.mountedId;
  const row = hangar.hulls.find((h) => h.id === targetId);
  if (!row) return { ok: false, reason: 'missing' };

  const layout = getHullLayout(row.classKey);
  if (!layout) return { ok: false, reason: 'invalid' };

  // Reject any unknown, reserved, oversized, or mount-incompatible slot entry.
  const cleanDraft = {};
  for (const slotId of Object.keys(draftFit)) {
    if (RESERVED_IDS.has(slotId) || !Object.prototype.hasOwnProperty.call(layout.slots, slotId)) {
      return { ok: false, reason: 'invalid', slotId };
    }
    const entry = draftFit[slotId];
    if (entry === null || entry === undefined) continue;
    if (!isPlainObj(entry)) return { ok: false, reason: 'invalid', slotId };
    const modId = own(entry, 'mod');
    if (typeof modId !== 'string' || !canFitModule(row.classKey, slotId, modId)) {
      return { ok: false, reason: 'invalid', slotId };
    }
    const mod = getModule(modId);
    const slot = layout.slots[slotId];
    const clean = { mod: mod.id };
    if (slot.layer === 'hardpoint' && mod.category !== 'turret') {
      const g = own(entry, 'group');
      if (g !== undefined && (!Number.isInteger(g) || g < 1 || g > 5)) {
        return { ok: false, reason: 'invalid', slotId };
      }
      clean.group = g ?? defaultFireGroupFor(mod);
    }
    cleanDraft[slotId] = clean;
  }

  // All 4 core sockets must be present.
  for (const coreId of CORE_SLOT_IDS) {
    if (!Object.prototype.hasOwnProperty.call(cleanDraft, coreId)) {
      return { ok: false, reason: 'core', slotId: coreId };
    }
  }

  // Validate power cap & cargo room before any transaction.
  const nextStats = resolveShipFit({ ...row, fit: cleanDraft });
  if (!nextStats.powerOk) {
    return { ok: false, reason: 'power', usedMW: nextStats.usedMW, reactorMW: nextStats.reactorMW };
  }
  const activeCargo = row.id === hangar.mountedId ? ctx.cargo : row.cargo;
  if (usedCargoUnitsOf(activeCargo) > nextStats.cargoCapacity) {
    return { ok: false, reason: 'cargo', needed: usedCargoUnitsOf(activeCargo), capacity: nextStats.cargoCapacity };
  }

  // Compute net module delta (retained on hull = 0 UU; locker = 0 UU; yard = priced).
  const oldFit = isPlainObj(row.fit) ? row.fit : buildStockFit(row.classKey);
  const oldCounts = countFitModules(oldFit);
  const newCounts = countFitModules(cleanDraft);

  const takesFromLocker = new Map();
  const displacedToLocker = new Map();
  const toBuy = new Map();

  for (const [modId, wantQty] of newCounts.entries()) {
    const kept = oldCounts.get(modId) ?? 0;
    const netNeed = wantQty - kept;
    if (netNeed <= 0) continue;
    const availLocker = lockerCount(ctx, modId);
    const take = Math.min(netNeed, availLocker);
    const buy = netNeed - take;
    if (take > 0) takesFromLocker.set(modId, take);
    if (buy > 0) toBuy.set(modId, buy);
  }
  for (const [modId, oldQty] of oldCounts.entries()) {
    const kept = newCounts.get(modId) ?? 0;
    const displaced = oldQty - kept;
    if (displaced > 0) displacedToLocker.set(modId, displaced);
  }

  // Validate dock stock, standing gates, and net credit price for any purchased modules.
  let totalCost = 0;
  if (toBuy.size > 0) {
    const dockFaction = dockBannerOf(ctx);
    const rep = standingOf(ctx, dockFaction);
    const stockList = yardModulesFor(dockFaction, rep, { capital: opts.capital !== false, includeLocked: true });
    const stockById = new Map(stockList.map((m) => [m.id, m]));
    for (const [modId, buyQty] of toBuy.entries()) {
      const offer = stockById.get(modId);
      if (!offer) return { ok: false, reason: 'stock', moduleId: modId };
      if (!offer.eligible || rep < minRepForModule(modId)) {
        return { ok: false, reason: 'reputation', moduleId: modId, minRep: offer.minRep };
      }
      const unitPrice = modulePrice(modId, rep);
      if (unitPrice == null || !Number.isInteger(unitPrice) || unitPrice < 0) {
        return { ok: false, reason: 'stock', moduleId: modId };
      }
      totalCost += unitPrice * buyQty;
    }
  }

  const credits = ctx.world.credits;
  if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < totalCost) {
    return { ok: false, reason: 'credits', cost: totalCost };
  }

  // Simulate locker transfer to ensure we never overflow caps on displaced gear.
  const lockerSim = simulateLockerDelta(ctx.world.locker, takesFromLocker, displacedToLocker);
  if (!lockerSim.ok) return { ok: false, reason: lockerSim.reason };

  // Initialize ammo on ammo-fed hardpoints cleanly:
  // - Kept on the hull: preserve existing ammo clamped to new cap.
  // - Newly purchased at the yard: load full effectiveAmmoMax.
  // - Pulled from locker: starts at 0 (no free locker-swap ammo reload).
  const ammoMult = ammoMultForFit(row.classKey, cleanDraft);
  const oldAmmoPool = new Map();
  for (const slotId of Object.keys(oldFit)) {
    const e = oldFit[slotId];
    if (isPlainObj(e) && typeof e.mod === 'string' && Number.isInteger(e.ammo) && e.ammo >= 0) {
      if (!oldAmmoPool.has(e.mod)) oldAmmoPool.set(e.mod, []);
      oldAmmoPool.get(e.mod).push(e.ammo);
    }
  }
  const boughtRemaining = new Map(toBuy);
  for (const hp of layout.hardpoints) {
    if (!Object.prototype.hasOwnProperty.call(cleanDraft, hp.id)) continue;
    const entry = cleanDraft[hp.id];
    const mod = getModule(entry.mod);
    if (!mod || !(mod.ammoMax > 0)) continue;
    const cap = effectiveAmmoMax(mod, ammoMult);
    const pool = oldAmmoPool.get(mod.id);
    if (pool && pool.length > 0) {
      entry.ammo = Math.min(pool.shift(), cap);
    } else if ((boughtRemaining.get(mod.id) ?? 0) > 0) {
      boughtRemaining.set(mod.id, boughtRemaining.get(mod.id) - 1);
      entry.ammo = cap;
    } else {
      entry.ammo = 0;
    }
  }

  // Atomic commit: debit once, apply locker, apply fit, write-through mirrors, autosave.
  ctx.world.credits = credits - totalCost;
  if (!(ctx.world.credits >= 0)) ctx.world.credits = 0;
  ctx.world.locker = lockerSim.locker;
  row.fit = cleanDraft;
  const finalStats = resolveShipFit(row);
  syncRowMirrors(ctx, row, finalStats);
  requestAutosave(ctx);

  return {
    ok: true,
    cost: totalCost,
    purchased: [...toBuy.entries()].map(([id, qty]) => ({ id, qty })),
    fromLocker: [...takesFromLocker.entries()].map(([id, qty]) => ({ id, qty })),
    toLocker: [...displacedToLocker.entries()].map(([id, qty]) => ({ id, qty })),
    stats: finalStats,
    row,
  };
}

/**
 * Sell `qty` of an owned module from ctx.world.locker at 60% authored resale price.
 * Dock-only at any station with a yard; fails closed on invalid/missing stock.
 */
export function sellLockerModule(ctx, moduleId, qty = 1) {
  const block = refitRefuseReason(ctx);
  if (block) return { ok: false, reason: block };
  if (yardStockFor(dockBannerOf(ctx)).length === 0) return { ok: false, reason: 'stock' };
  if (!isValidModuleId(moduleId) || !Number.isInteger(qty) || qty < 1) {
    return { ok: false, reason: 'invalid' };
  }
  sanitizeLocker(ctx);
  if (lockerCount(ctx, moduleId) < qty) return { ok: false, reason: 'missing' };

  const unitPrice = moduleResalePrice(moduleId);
  if (unitPrice == null || !Number.isInteger(unitPrice) || unitPrice < 0) {
    return { ok: false, reason: 'invalid' };
  }
  const taken = lockerTake(ctx, moduleId, qty);
  if (!taken.ok) return { ok: false, reason: 'missing' };

  const payout = unitPrice * qty;
  const purse = typeof ctx.world.credits === 'number' && Number.isFinite(ctx.world.credits)
    ? ctx.world.credits
    : 0;
  ctx.world.credits = purse + payout;
  requestAutosave(ctx);
  return { ok: true, moduleId, qty, unitPrice, payout };
}

/**
 * Move one non-core fitted module from a hangar hull into ctx.world.locker (0 UU).
 * Refuses core sockets, empty slots, cargo-stranding removals, or full locker.
 */
export function pullModuleToLocker(ctx, hullId, slotId) {
  const block = refitRefuseReason(ctx);
  if (block) return { ok: false, reason: block };

  sanitizeLocker(ctx);
  sanitizeHangar(ctx);
  const hangar = ctx.world.hangar;
  if (!hangar || !Array.isArray(hangar.hulls)) return { ok: false, reason: 'missing' };
  if (typeof hullId !== 'string' || typeof slotId !== 'string' || RESERVED_IDS.has(slotId)) {
    return { ok: false, reason: 'invalid' };
  }
  const row = hangar.hulls.find((h) => h.id === hullId);
  if (!row) return { ok: false, reason: 'missing' };

  const slot = getHullSlot(row.classKey, slotId);
  if (!slot) return { ok: false, reason: 'invalid' };
  if (slot.layer === 'core') return { ok: false, reason: 'core' };
  if (!isPlainObj(row.fit) || !Object.prototype.hasOwnProperty.call(row.fit, slotId)) {
    return { ok: false, reason: 'empty' };
  }
  const modId = row.fit[slotId]?.mod;
  if (!isValidModuleId(modId)) return { ok: false, reason: 'empty' };

  const nextFit = JSON.parse(JSON.stringify(row.fit));
  delete nextFit[slotId];
  const nextStats = resolveShipFit({ ...row, fit: nextFit });
  const activeCargo = row.id === hangar.mountedId ? ctx.cargo : row.cargo;
  if (usedCargoUnitsOf(activeCargo) > nextStats.cargoCapacity) {
    return { ok: false, reason: 'cargo' };
  }

  const lockerSim = simulateLockerDelta(ctx.world.locker, new Map(), new Map([[modId, 1]]));
  if (!lockerSim.ok) return { ok: false, reason: lockerSim.reason };

  ctx.world.locker = lockerSim.locker;
  row.fit = nextFit;
  syncRowMirrors(ctx, row, nextStats);
  requestAutosave(ctx);
  return { ok: true, hullId: row.id, slotId, moduleId: modId, stats: nextStats, row };
}

/** Save the current fit of a hull into preset slot `index` (0..2). */
export function savePreset(ctx, index, name, opts = {}) {
  const block = refitRefuseReason(ctx);
  if (block) return { ok: false, reason: block };
  if (!Number.isInteger(index) || index < 0 || index >= PRESET_CAP) {
    return { ok: false, reason: 'invalid' };
  }
  sanitizeHangar(ctx);
  const hangar = ctx.world.hangar;
  const targetId = typeof opts.hullId === 'string' ? opts.hullId : hangar?.mountedId;
  const row = hangar?.hulls?.find((h) => h.id === targetId);
  if (!row) return { ok: false, reason: 'missing' };

  const cleaned = typeof name === 'string' ? stripControlChars(name).trim().slice(0, PRESET_NAME_MAX) : '';
  const presetName = cleaned || `Preset ${index + 1}`;
  const layout = getHullLayout(row.classKey) ?? HULL_SOCKETS.light;
  const fitCopy = {};
  for (const slotId of layout.slotOrder) {
    if (!Object.prototype.hasOwnProperty.call(row.fit, slotId)) continue;
    const e = row.fit[slotId];
    const clean = { mod: e.mod };
    if (Number.isInteger(e.group)) clean.group = e.group;
    fitCopy[slotId] = clean;
  }
  if (!Array.isArray(row.presets)) row.presets = [];
  while (row.presets.length < index) {
    row.presets.push({ name: `Preset ${row.presets.length + 1}`, fit: {} });
  }
  row.presets[index] = { name: presetName, fit: fitCopy };
  row.presets = sanitizePresets(row.presets, row.classKey);
  requestAutosave(ctx);
  return { ok: true, index, preset: row.presets[index], row };
}

/**
 * Apply saved preset `index` (0..2) onto a hull, automatically pulling needed
 * owned modules from ctx.world.locker (and optionally unmounted parked hulls)
 * and returning displaced owned modules to ctx.world.locker (0 UU).
 */
export function applyPreset(ctx, index, opts = {}) {
  const block = refitRefuseReason(ctx);
  if (block) return { ok: false, reason: block };
  if (!Number.isInteger(index) || index < 0 || index >= PRESET_CAP) {
    return { ok: false, reason: 'invalid' };
  }
  sanitizeLocker(ctx);
  sanitizeHangar(ctx);
  const hangar = ctx.world.hangar;
  const targetId = typeof opts.hullId === 'string' ? opts.hullId : hangar?.mountedId;
  const row = hangar?.hulls?.find((h) => h.id === targetId);
  if (!row) return { ok: false, reason: 'missing' };
  const preset = Array.isArray(row.presets) ? row.presets[index] : null;
  if (!preset || !isPlainObj(preset.fit)) return { ok: false, reason: 'missing' };

  const layout = getHullLayout(row.classKey) ?? HULL_SOCKETS.light;
  const oldFit = isPlainObj(row.fit) ? row.fit : buildStockFit(row.classKey);
  const poolOnHull = countFitModules(oldFit);
  const lockerAvail = new Map(ctx.world.locker.map((e) => [e.id, e.qty]));
  const allowParked = opts.pullFromParked !== false;

  // Snapshot parked hulls so we can simulate pulls atomically.
  const parkedClones = new Map();
  for (const h of hangar.hulls) {
    if (h.id === row.id) continue;
    parkedClones.set(h.id, JSON.parse(JSON.stringify(h)));
  }

  const nextFit = {};
  const missing = [];
  const pulledFromParked = [];
  const takesFromLocker = new Map();

  function tryClaimModule(modId, isCore) {
    if ((poolOnHull.get(modId) ?? 0) > 0) {
      poolOnHull.set(modId, poolOnHull.get(modId) - 1);
      return true;
    }
    if ((lockerAvail.get(modId) ?? 0) > 0) {
      lockerAvail.set(modId, lockerAvail.get(modId) - 1);
      takesFromLocker.set(modId, (takesFromLocker.get(modId) ?? 0) + 1);
      return true;
    }
    if (allowParked && !isCore) {
      for (const parked of parkedClones.values()) {
        if (parked.id === hangar.mountedId) continue;
        const pLayout = getHullLayout(parked.classKey);
        if (!pLayout || !isPlainObj(parked.fit)) continue;
        for (const pSlotId of pLayout.slotOrder) {
          const pSlot = pLayout.slots[pSlotId];
          if (pSlot.layer === 'core') continue;
          if (!Object.prototype.hasOwnProperty.call(parked.fit, pSlotId)) continue;
          if (parked.fit[pSlotId]?.mod !== modId) continue;
          const testFit = { ...parked.fit };
          delete testFit[pSlotId];
          if (usedCargoUnitsOf(parked.cargo) > resolveShipFit({ ...parked, fit: testFit }).cargoCapacity) {
            continue;
          }
          delete parked.fit[pSlotId];
          pulledFromParked.push({ hullId: parked.id, slotId: pSlotId, moduleId: modId });
          return true;
        }
      }
    }
    return false;
  }

  // Claim core sockets first so the hull always keeps valid core modules.
  for (const coreId of CORE_SLOT_IDS) {
    const want = Object.prototype.hasOwnProperty.call(preset.fit, coreId) ? preset.fit[coreId]?.mod : null;
    if (want && canFitModule(row.classKey, coreId, want) && tryClaimModule(want, true)) {
      nextFit[coreId] = { mod: want };
    } else {
      if (want) missing.push({ slotId: coreId, moduleId: want });
      const fallbackCore = oldFit[coreId]?.mod ?? layout.stockFit[coreId].mod;
      if ((poolOnHull.get(fallbackCore) ?? 0) > 0) {
        poolOnHull.set(fallbackCore, poolOnHull.get(fallbackCore) - 1);
      }
      nextFit[coreId] = { mod: fallbackCore };
    }
  }

  // Claim non-core slots from preset.
  for (const slotId of layout.slotOrder) {
    const slot = layout.slots[slotId];
    if (slot.layer === 'core') continue;
    if (!Object.prototype.hasOwnProperty.call(preset.fit, slotId)) continue;
    const entry = preset.fit[slotId];
    if (!isPlainObj(entry) || !canFitModule(row.classKey, slotId, entry.mod)) continue;
    if (!tryClaimModule(entry.mod, false)) {
      missing.push({ slotId, moduleId: entry.mod });
      continue;
    }
    const mod = getModule(entry.mod);
    const clean = { mod: mod.id };
    if (slot.layer === 'hardpoint' && mod.category !== 'turret') {
      clean.group = (Number.isInteger(entry.group) && entry.group >= 1 && entry.group <= 5)
        ? entry.group
        : defaultFireGroupFor(mod);
    }
    nextFit[slotId] = clean;
  }

  // Any remaining unclaimed modules from oldFit go into locker.
  const displacedToLocker = new Map();
  for (const [modId, qty] of poolOnHull.entries()) {
    if (qty > 0) displacedToLocker.set(modId, qty);
  }

  const nextStats = resolveShipFit({ ...row, fit: nextFit });
  if (!nextStats.powerOk) {
    return { ok: false, reason: 'power', usedMW: nextStats.usedMW, reactorMW: nextStats.reactorMW };
  }
  const activeCargo = row.id === hangar.mountedId ? ctx.cargo : row.cargo;
  if (usedCargoUnitsOf(activeCargo) > nextStats.cargoCapacity) {
    return { ok: false, reason: 'cargo' };
  }

  const lockerSim = simulateLockerDelta(ctx.world.locker, takesFromLocker, displacedToLocker);
  if (!lockerSim.ok) return { ok: false, reason: lockerSim.reason };

  // Preserve ammo for kept modules on hull; clamp to effectiveAmmoMax.
  const ammoMult = ammoMultForFit(row.classKey, nextFit);
  const oldAmmoPool = new Map();
  for (const slotId of Object.keys(oldFit)) {
    const e = oldFit[slotId];
    if (isPlainObj(e) && typeof e.mod === 'string' && Number.isInteger(e.ammo) && e.ammo >= 0) {
      if (!oldAmmoPool.has(e.mod)) oldAmmoPool.set(e.mod, []);
      oldAmmoPool.get(e.mod).push(e.ammo);
    }
  }
  for (const hp of layout.hardpoints) {
    if (!Object.prototype.hasOwnProperty.call(nextFit, hp.id)) continue;
    const mod = getModule(nextFit[hp.id].mod);
    if (!mod || !(mod.ammoMax > 0)) continue;
    const cap = effectiveAmmoMax(mod, ammoMult);
    const pool = oldAmmoPool.get(mod.id);
    nextFit[hp.id].ammo = (pool && pool.length > 0) ? Math.min(pool.shift(), cap) : 0;
  }

  // Commit atomically: apply parked pulls, update locker, apply fit & mirrors.
  for (const h of hangar.hulls) {
    if (h.id === row.id) continue;
    const clone = parkedClones.get(h.id);
    if (clone) {
      h.fit = clone.fit;
      syncRowMirrors(ctx, h);
    }
  }
  ctx.world.locker = lockerSim.locker;
  row.fit = nextFit;
  const finalStats = resolveShipFit(row);
  syncRowMirrors(ctx, row, finalStats);
  requestAutosave(ctx);

  return {
    ok: true,
    index,
    missing,
    pulledFromParked,
    toLocker: [...displacedToLocker.entries()].map(([id, qty]) => ({ id, qty })),
    stats: finalStats,
    row,
  };
}
