/**
 * Unified Drydock — Outfit & Placement (Tab 3) & Magical Module Locker (Tab 4)
 * (Phase 2 — #442).
 *
 * Pure text-safe DOM builder (zero innerHTML). Shares all transaction closures
 * between the live player UI and `window.rimward` Agent API so both paths obey
 * identical validation, standing gates, power caps, credits, and autosave rules.
 */

import { FACTIONS, SHIP_CLASSES, rankFor } from '../game/state.js';
import { dockFactionOf, dockReputation, yardStockFor } from '../game/shipyard.js';
import {
  CORE_SLOT_IDS,
  buildStockFit,
  getFactionAffinity,
  getHullLayout,
  getHullSlot,
  formatHullSocketSummary,
} from '../game/hull-sockets.js';
import {
  BASIC_REFIT_MIN_REP,
  HOSTILE_REFIT_SURCHARGE,
  canFitModule,
  getModule,
  isValidModuleId,
  minRepForModule,
  modulePrice,
  moduleResalePrice,
  yardModulesFor,
} from '../game/modules.js';
import {
  ammoMultForFit,
  defaultFireGroupFor,
  diffShipFits,
  effectiveAmmoMax,
  resolveShipFit,
} from '../game/ship-fit.js';
import {
  LOCKER_CAP,
  PRESET_CAP,
  PRESET_NAME_MAX,
  applyPreset,
  commitRefit,
  lockerCount,
  pullModuleToLocker,
  restockChaff,
  sanitizeHangar,
  sanitizeLocker,
  savePreset,
  sellLockerModule,
  switchTo,
} from '../game/hangar.js';
import { requestAutosave } from '../game/save.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { LAUNCHER_IDS } from '../game/weapon-fit.js';
import {
  cameraTargetForSlot,
  defaultCameraState,
  isDrydockBayInteracting,
  mountDrydockBay,
} from './drydock-bay.js';
import { syncPlayerHardware } from './ship.js';

export const DRYDOCK_TABS = Object.freeze([
  Object.freeze({ id: 'hangar', label: '1 — Hangar', short: 'Hangar' }),
  Object.freeze({ id: 'yard', label: '2 — Yard', short: 'Yard' }),
  Object.freeze({ id: 'outfit', label: '3 — Outfit & Placement', short: 'Outfit' }),
  Object.freeze({ id: 'locker', label: '4 — Locker', short: 'Locker' }),
]);

const ROLE_FILTERS = Object.freeze([
  { id: 'all', label: 'All' },
  { id: 'combat', label: 'Combat' },
  { id: 'mining', label: 'Mining' },
  { id: 'trade', label: 'Trade' },
  { id: 'stealth', label: 'Stealth' },
  { id: 'salvage', label: 'Salvage' },
  { id: 'utility', label: 'Utility' },
]);

const ROLE_FAMILIES = Object.freeze({
  combat: new Set([
    'energy', 'beam', 'plasma', 'kinetic', 'rail', 'flak', 'disruptor', 'emp',
    'missile', 'torpedo', 'swarm', 'turret_energy', 'turret_pd', 'turret_kinetic',
    'int_armor', 'int_shield', 'int_heatsink', 'int_chaff', 'int_ammo', 'int_brig',
    'core_reactor', 'core_drives', 'core_shields',
  ]),
  mining: new Set(['mining', 'turret_util', 'int_refinery', 'int_cargo', 'int_automine']),
  trade: new Set(['int_cargo', 'int_smuggler', 'int_cabin', 'mine', 'turret_pd', 'core_drives']),
  stealth: new Set(['int_stealth', 'int_smuggler', 'disruptor', 'emp', 'core_sensors']),
  salvage: new Set(['tractor', 'turret_util', 'int_repair', 'int_cargo']),
  utility: new Set([
    'tractor', 'mine', 'turret_util', 'turret_pd', 'int_repair', 'int_cabin',
    'int_brig', 'int_chaff', 'int_heatsink', 'int_automine', 'core_reactor',
    'core_drives', 'core_shields', 'core_sensors',
  ]),
});

const LOCKER_FILTERS = Object.freeze([
  { id: 'all', label: 'All' },
  { id: 'weapon', label: 'Weapons' },
  { id: 'turret', label: 'Turrets' },
  { id: 'internal', label: 'Internals' },
  { id: 'core', label: 'Core' },
]);

const REFIT_REFUSE_LINES = Object.freeze({
  dock: 'Dock first to refit.',
  combat: 'Cannot refit while hostiles hold the lane.',
  jump: 'Cannot refit during gate transit.',
  destroyed: 'Hull is destroyed.',
  paused: 'Unpause before refitting.',
  invalid: 'Invalid socket or incompatible module.',
  missing: 'Hull or module not found.',
  core: 'All four core sockets must remain fitted.',
  power: 'Reactor MW exceeded — remove load or fit a larger reactor.',
  cargo: 'Cargo in hold exceeds the new capacity — sell or clear cargo first.',
  stock: 'This station does not stock one or more selected modules.',
  reputation: 'Standing too low for one or more selected modules.',
  credits: 'Not enough UU for this refit.',
  'locker-full': 'Magical Module Locker is full — sell spare parts first.',
  empty: 'That socket is already empty.',
});

const REFIT_REFUSE_TOKENS = Object.freeze({
  dock: 'no-service',
  combat: 'blocked',
  jump: 'jumping',
  destroyed: 'dead',
  paused: 'paused',
  invalid: 'bad-args',
  missing: 'not-offered',
  core: 'bad-args',
  power: 'over-power',
  cargo: 'hold',
  stock: 'not-offered',
  reputation: 'standing',
  credits: 'uu',
  'locker-full': 'hold',
  empty: 'unavailable',
});

function formatMinRepLabel(minRep) {
  if (!Number.isFinite(minRep)) return 'standing 0+';
  if (minRep < 0) return `standing ${minRep}+`;
  const rank = rankFor(minRep)?.name || `Rep ${minRep}`;
  return `${rank} (${minRep})`;
}

function refitReasonLine(reason, extra = null) {
  if (reason === 'power' && extra && Number.isFinite(extra.usedMW) && Number.isFinite(extra.reactorMW)) {
    return `Power overloaded (${extra.usedMW} / ${extra.reactorMW} MW) — Confirm Refit locked.`;
  }
  if (reason === 'reputation' && extra && Number.isFinite(extra.minRep)) {
    return `Standing too low — requires ${formatMinRepLabel(extra.minRep)}.`;
  }
  if (reason === 'credits' && extra && Number.isFinite(extra.cost)) {
    return `Not enough UU — need ${extra.cost} UU.`;
  }
  return REFIT_REFUSE_LINES[reason] || 'Refit refused.';
}

function refitReasonToken(reason) {
  return REFIT_REFUSE_TOKENS[reason] || 'unavailable';
}

function cloneFit(fit) {
  if (!fit || typeof fit !== 'object') return {};
  const out = {};
  for (const k of Object.keys(fit)) {
    const e = fit[k];
    if (!e || typeof e !== 'object' || typeof e.mod !== 'string') continue;
    const copy = { mod: e.mod };
    if (Number.isInteger(e.group)) copy.group = e.group;
    if (Number.isInteger(e.ammo)) copy.ammo = e.ammo;
    out[k] = copy;
  }
  return out;
}

function fitsEqual(a, b, classKey) {
  const layout = getHullLayout(classKey);
  if (!layout) return true;
  for (const slotId of layout.slotOrder) {
    const ea = a && Object.prototype.hasOwnProperty.call(a, slotId) ? a[slotId] : null;
    const eb = b && Object.prototype.hasOwnProperty.call(b, slotId) ? b[slotId] : null;
    if (!ea && !eb) continue;
    if (!ea || !eb) return false;
    if (ea.mod !== eb.mod) return false;
    const ga = Number.isInteger(ea.group) ? ea.group : null;
    const gb = Number.isInteger(eb.group) ? eb.group : null;
    if (ga !== gb) return false;
  }
  return true;
}

function countModulesInFit(fit) {
  const map = new Map();
  if (!fit || typeof fit !== 'object') return map;
  for (const slotId of Object.keys(fit)) {
    const modId = fit[slotId]?.mod;
    if (typeof modId === 'string' && isValidModuleId(modId)) {
      map.set(modId, (map.get(modId) ?? 0) + 1);
    }
  }
  return map;
}

function mountedHangarRow(ctx) {
  const hangar = ctx?.world?.hangar;
  if (!hangar || !Array.isArray(hangar.hulls) || typeof hangar.mountedId !== 'string') return null;
  return hangar.hulls.find((r) => r && r.id === hangar.mountedId) ?? null;
}

function usedCargoUnits(list) {
  if (!Array.isArray(list)) return 0;
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (row && Number.isFinite(row.units) && row.units > 0) total += row.units;
  }
  return total;
}

/** Compact role badge for Hangar & Drydock cards (e.g. "Armed Miner · 3 guns · 48 hold"). */
export function formatRoleSummaryBadge(row) {
  if (!row || typeof row !== 'object') return '';
  const stats = resolveShipFit(row);
  const tag = stats.roleTags?.[0] || 'Multi-Role';
  let guns = stats.turrets?.length ?? 0;
  for (const g of [1, 2, 3, 4, 5]) guns += stats.fireGroups?.[g]?.length ?? 0;
  const gunWord = guns === 1 ? 'gun' : 'guns';
  return `${tag} · ${guns} ${gunWord} · ${stats.cargoCapacity} hold`;
}

/** Summarize 360° turret & hardpoint arc coverage for Right Pane spec readout. */
export function computeArcCoverageSummary(classKey, fit) {
  const layout = getHullLayout(classKey);
  if (!layout) return { label: 'Fore only', turretArcPct: 0 };
  const turretFacings = new Set();
  let foreCount = 0;
  let aftCount = 0;
  for (const hp of layout.hardpoints) {
    const e = fit && Object.prototype.hasOwnProperty.call(fit, hp.id) ? fit[hp.id] : null;
    const mod = e && typeof e.mod === 'string' ? getModule(e.mod) : null;
    if (!mod) continue;
    if (mod.category === 'turret') turretFacings.add(hp.facing);
    else if (hp.facing === 'aft') aftCount++;
    else foreCount++;
  }
  const has360 = (turretFacings.has('dorsal') && turretFacings.has('ventral'))
    || (turretFacings.has('port') && turretFacings.has('starboard'));
  if (has360) {
    return {
      label: `360° Turrets (${[...turretFacings].join('/')})`,
      turretArcPct: 100,
    };
  }
  if (turretFacings.size > 0) {
    return {
      label: `180° ${[...turretFacings].join('/')} turret${foreCount > 0 ? ' + Fore' : ''}`,
      turretArcPct: 50,
    };
  }
  if (aftCount > 0 && foreCount > 0) return { label: 'Fore + Aft arcs', turretArcPct: 0 };
  if (aftCount > 0) return { label: 'Aft arc only', turretArcPct: 0 };
  if (foreCount > 0) return { label: 'Fore arc only', turretArcPct: 0 };
  return { label: 'Unarmed', turretArcPct: 0 };
}

/** Authored per-round ammo restock price for any ammo-fed hardpoint module. */
export function ammoRoundCost(mod) {
  if (!mod || !(mod.ammoMax > 0)) return 0;
  // Preserve classic Dart Rack M2 restock unit price (150 UU / 2 rounds = 75 UU/round).
  if (mod.id === 'dart_rack_m2') {
    const dart = LAUNCHER_IDS.dart;
    if (dart && dart.restockUnit > 0) return Math.round(dart.restockCost / dart.restockUnit);
    return 75;
  }
  return Math.max(1, Math.round((mod.cost * 0.04) / Math.max(1, mod.ammoMax)));
}

/** Compute missing ammo and total restock cost across all ammo-fed hardpoints on a hull. */
export function computeAmmoRestockQuote(row) {
  if (!row || typeof row !== 'object') return { missingRounds: 0, totalCost: 0, slots: [] };
  const layout = getHullLayout(row.classKey);
  const fit = row.fit && typeof row.fit === 'object' ? row.fit : null;
  if (!layout || !fit) return { missingRounds: 0, totalCost: 0, slots: [] };
  const mult = ammoMultForFit(row.classKey, fit);
  let missingRounds = 0;
  let totalCost = 0;
  const slots = [];
  for (const hp of layout.hardpoints) {
    if (!Object.prototype.hasOwnProperty.call(fit, hp.id)) continue;
    const entry = fit[hp.id];
    const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
    if (!mod || !(mod.ammoMax > 0)) continue;
    const cap = effectiveAmmoMax(mod, mult);
    const cur = Number.isInteger(entry.ammo) && entry.ammo >= 0 ? Math.min(entry.ammo, cap) : cap;
    const need = Math.max(0, cap - cur);
    if (need > 0) {
      const unitCost = ammoRoundCost(mod);
      const cost = need * unitCost;
      missingRounds += need;
      totalCost += cost;
      slots.push({ slotId: hp.id, modId: mod.id, name: mod.name, cur, cap, need, unitCost, cost });
    }
  }
  return { missingRounds, totalCost, slots };
}

/**
 * Compute live refit quote for `draftFit` against committed `row.fit` using
 * the exact same locker-first, standing-discounted rules as `commitRefit`.
 */
export function computeRefitQuote(ctx, row, draftFit) {
  if (!ctx?.world || !row) {
    return {
      dirty: false, valid: false, blockReason: 'missing', blockDetail: 'No hull selected.',
      totalCost: 0, toBuy: [], fromLocker: [], toLocker: [],
      powerOk: false, cargoOk: false, lockedModules: [], unstockedModules: [],
    };
  }
  sanitizeLocker(ctx);
  const oldFit = row.fit && typeof row.fit === 'object' ? row.fit : buildStockFit(row.classKey);
  const dirty = !fitsEqual(oldFit, draftFit, row.classKey);
  const nextStats = resolveShipFit({ ...row, fit: draftFit });
  const powerOk = nextStats.powerOk === true;
  const isMounted = ctx.world.hangar?.mountedId === row.id;
  const activeCargo = isMounted ? ctx.cargo : row.cargo;
  const cargoUsed = usedCargoUnits(activeCargo);
  const cargoOk = cargoUsed <= nextStats.cargoCapacity;

  let coresOk = true;
  for (const cid of CORE_SLOT_IDS) {
    if (!draftFit || !Object.prototype.hasOwnProperty.call(draftFit, cid) || !draftFit[cid]?.mod) {
      coresOk = false;
      break;
    }
  }

  const oldCounts = countModulesInFit(oldFit);
  const newCounts = countModulesInFit(draftFit);
  const toBuy = [];
  const fromLocker = [];
  const toLocker = [];
  const lockedModules = [];
  const unstockedModules = [];

  const dockFaction = dockFactionOf(ctx);
  const rep = dockReputation(ctx, dockFaction);
  const stockList = yardModulesFor(dockFaction, rep, { includeLocked: true });
  const stockById = new Map(stockList.map((m) => [m.id, m]));

  let totalCost = 0;
  for (const [modId, wantQty] of newCounts.entries()) {
    const kept = oldCounts.get(modId) ?? 0;
    const netNeed = wantQty - kept;
    if (netNeed <= 0) continue;
    const availLocker = lockerCount(ctx, modId);
    const take = Math.min(netNeed, availLocker);
    const buy = netNeed - take;
    if (take > 0) fromLocker.push({ id: modId, qty: take });
    if (buy > 0) {
      const offer = stockById.get(modId);
      const unitPrice = modulePrice(modId, rep) ?? 0;
      toBuy.push({ id: modId, qty: buy, unitPrice, subtotal: unitPrice * buy });
      totalCost += unitPrice * buy;
      if (!offer) unstockedModules.push(modId);
      else if (!offer.eligible || rep < minRepForModule(modId)) {
        lockedModules.push({ id: modId, minRep: offer.minRep });
      }
    }
  }

  for (const [modId, oldQty] of oldCounts.entries()) {
    const kept = newCounts.get(modId) ?? 0;
    const displaced = oldQty - kept;
    if (displaced > 0) toLocker.push({ id: modId, qty: displaced });
  }

  const credits = Number.isFinite(ctx.world.credits) ? ctx.world.credits : 0;
  let blockReason = '';
  let blockDetail = '';
  if (!coresOk) {
    blockReason = 'core';
    blockDetail = REFIT_REFUSE_LINES.core;
  } else if (!powerOk) {
    blockReason = 'power';
    blockDetail = refitReasonLine('power', nextStats);
  } else if (!cargoOk) {
    blockReason = 'cargo';
    blockDetail = `Hold carries ${cargoUsed} u; new capacity is ${nextStats.cargoCapacity} u.`;
  } else if (unstockedModules.length > 0) {
    blockReason = 'stock';
    blockDetail = REFIT_REFUSE_LINES.stock;
  } else if (lockedModules.length > 0) {
    blockReason = 'reputation';
    blockDetail = refitReasonLine('reputation', lockedModules[0]);
  } else if (credits < totalCost) {
    blockReason = 'credits';
    blockDetail = refitReasonLine('credits', { cost: totalCost });
  }

  return {
    dirty,
    valid: blockReason === '',
    blockReason,
    blockDetail,
    totalCost,
    toBuy,
    fromLocker,
    toLocker,
    powerOk,
    cargoOk,
    lockedModules,
    unstockedModules,
  };
}

/** Ensure per-session Drydock UI state exists on `ui.drydock` and matches live hangar. */
export function ensureDrydockState(ctx, ui) {
  bindDrydockHoldListeners();
  withoutGlobalRandom(() => {
    sanitizeLocker(ctx);
    sanitizeHangar(ctx);
  });
  if (!ui) return null;
  if (!ui.drydock || typeof ui.drydock !== 'object') {
    ui.drydock = {
      tab: 'outfit',
      hullId: null,
      lastMountedId: null,
      draftFit: null,
      dirty: false,
      selectedSlotId: null,
      pickerSource: 'stock',
      roleFilter: 'all',
      tierFilter: 0,
      collapsed: { hardpoint: false, internal: false, core: false, presets: true },
      bay: { viewMode: null, camera: defaultCameraState() },
      lockerFilter: 'all',
      presetDraftName: '',
    };
  }
  const d = ui.drydock;
  if (!d.collapsed || typeof d.collapsed !== 'object') {
    d.collapsed = { hardpoint: false, internal: false, core: false, presets: true };
  } else if (typeof d.collapsed.presets !== 'boolean') {
    d.collapsed.presets = true;
  }
  if (d.tab !== 'outfit' && d.tab !== 'locker') d.tab = 'outfit';
  const hangar = ctx.world?.hangar;
  const hulls = Array.isArray(hangar?.hulls) ? hangar.hulls : [];
  const mountedId = hangar?.mountedId ?? null;
  // When the player mounts a different hull in Hangar (or via switchTo),
  // follow the newly mounted hull automatically so Outfit focuses it immediately.
  if (mountedId && d.lastMountedId !== mountedId) {
    d.lastMountedId = mountedId;
    const mounted = hulls.find((h) => h.id === mountedId) || null;
    if (mounted) {
      d.hullId = mounted.id;
      d.draftFit = cloneFit(mounted.fit || buildStockFit(mounted.classKey));
      d.dirty = false;
      const mLayout = getHullLayout(mounted.classKey);
      d.selectedSlotId = mLayout?.hardpoints?.[0]?.id ?? mLayout?.slotOrder?.[0] ?? null;
    }
  }
  let row = hulls.find((h) => h.id === d.hullId) || null;
  if (!row) {
    row = mountedHangarRow(ctx) || hulls[0] || null;
    d.hullId = row ? row.id : null;
    d.draftFit = row ? cloneFit(row.fit || buildStockFit(row.classKey)) : {};
    d.dirty = false;
  }
  if (!row) return d;

  const layout = getHullLayout(row.classKey) ?? getHullLayout('light');
  if (!d.draftFit || typeof d.draftFit !== 'object') {
    d.draftFit = cloneFit(row.fit || buildStockFit(row.classKey));
    d.dirty = false;
  } else if (!d.dirty) {
    // Keep clean draft synchronized if quick hull work or preset changed row.fit
    d.draftFit = cloneFit(row.fit || buildStockFit(row.classKey));
  }
  if (!d.selectedSlotId || !getHullSlot(row.classKey, d.selectedSlotId)) {
    d.selectedSlotId = layout.hardpoints[0]?.id ?? layout.slotOrder[0] ?? null;
  }
  d.dirty = !fitsEqual(row.fit || buildStockFit(row.classKey), d.draftFit, row.classKey);
  if (!d.bay || typeof d.bay !== 'object') d.bay = { viewMode: null, camera: defaultCameraState() };
  if (!d.bay.camera) d.bay.camera = defaultCameraState();
  return d;
}

const drydockPress = new Set();
let drydockScrollUntil = 0;
let drydockHoldListenersBound = false;

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function inDrydockSurface(target) {
  return !!(target && typeof target.closest === 'function'
    && target.closest('.drydock-panel-wide, .drydock-root, .shipyard-hull'));
}

function bindDrydockHoldListeners() {
  if (drydockHoldListenersBound) return;
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  drydockHoldListenersBound = true;
  window.addEventListener('pointerdown', (e) => {
    if (inDrydockSurface(e?.target)) drydockPress.add(e?.pointerId ?? 0);
  }, true);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, (e) => {
      drydockPress.delete(e?.pointerId ?? 0);
    }, true);
  }
  window.addEventListener('blur', () => {
    drydockPress.clear();
    drydockScrollUntil = 0;
  });
  window.addEventListener('wheel', (e) => {
    if (inDrydockSurface(e?.target)) drydockScrollUntil = nowMs() + 500;
  }, { capture: true, passive: true });
  window.addEventListener('scroll', (e) => {
    if (inDrydockSurface(e?.target)) drydockScrollUntil = nowMs() + 500;
  }, { capture: true, passive: true });
}

bindDrydockHoldListeners();

/** Release any held Drydock pointer token (called on explicit render / undock). */
export function releaseDrydockHold() {
  drydockPress.clear();
}

/** Record recent scroll activity inside Drydock so 1s periodic refresh defers. */
export function markDrydockScrollActivity(ms = 500) {
  const dur = Number.isFinite(ms) ? Math.max(0, ms) : 500;
  drydockScrollUntil = Math.max(drydockScrollUntil, nowMs() + dur);
}

/** Reset Drydock session state on dock entry / undock. */
export function resetDrydockState(ui) {
  drydockPress.clear();
  drydockScrollUntil = 0;
  if (!ui) return;
  ui.drydock = null;
}

/** Discard uncommitted draft edits cleanly (Esc / Reset Draft). Returns true if dirty was cleared. */
export function discardDrydockDraft(ctx, ui) {
  if (!ui?.drydock || !ui.drydock.dirty) return false;
  withoutGlobalRandom(() => sanitizeHangar(ctx));
  const row = ctx.world?.hangar?.hulls?.find((h) => h.id === ui.drydock.hullId) || mountedHangarRow(ctx);
  if (row) {
    ui.drydock.draftFit = cloneFit(row.fit || buildStockFit(row.classKey));
  }
  ui.drydock.dirty = false;
  ui.notice = 'Draft refit discarded.';
  return true;
}

/** True when user is actively typing, scrolling, pressing, or orbiting in Drydock (defers 1s refresh). */
export function isDrydockHoldActive() {
  bindDrydockHoldListeners();
  if (isDrydockBayInteracting()) return true;
  if (drydockPress.size > 0) return true;
  if (drydockScrollUntil > nowMs()) return true;
  if (typeof document === 'undefined') return false;
  const active = document.activeElement;
  if (!active) return false;
  const tag = String(active.tagName || '').toUpperCase();
  if ((tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && active.closest?.('.drydock-root, .shipyard-hull')) {
    return true;
  }
  return false;
}

function targetHullFor(ctx, ui, hullId) {
  const d = ui ? ensureDrydockState(ctx, ui) : null;
  if (!d) withoutGlobalRandom(() => sanitizeHangar(ctx));
  const hulls = ctx.world?.hangar?.hulls;
  if (!Array.isArray(hulls) || hulls.length === 0) return null;
  if (typeof hullId === 'string' && hullId) {
    return hulls.find((h) => h.id === hullId) || null;
  }
  return hulls.find((h) => h.id === d?.hullId) || mountedHangarRow(ctx) || hulls[0];
}

// ---------- Shared Player & Agent API Closures (Single Source of Truth) ----------

export function drydockSelectHull(ctx, ui, hullId) {
  const d = ensureDrydockState(ctx, ui);
  const row = ctx.world?.hangar?.hulls?.find((h) => h.id === hullId);
  if (!row || !d) return { ok: false, token: 'not-offered', notice: 'Hull not found.' };
  d.hullId = row.id;
  d.draftFit = cloneFit(row.fit || buildStockFit(row.classKey));
  d.dirty = false;
  const layout = getHullLayout(row.classKey);
  d.selectedSlotId = layout?.hardpoints?.[0]?.id ?? layout?.slotOrder?.[0] ?? null;
  return { ok: true, hullId: row.id, notice: `Inspecting ${row.name || row.classKey}.` };
}

export function drydockFitSlot(ctx, ui, { slotId, moduleId, fireGroup, hullId } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  const d = ensureDrydockState(ctx, ui);
  if (typeof hullId === 'string' && hullId && d.hullId !== hullId) {
    const sw = drydockSelectHull(ctx, ui, hullId);
    if (!sw.ok) return sw;
  }
  const row = targetHullFor(ctx, ui, hullId);
  if (!row) return { ok: false, token: 'not-offered', notice: 'No hull selected.' };
  if (typeof slotId !== 'string' || !getHullSlot(row.classKey, slotId)) {
    return { ok: false, token: 'bad-args', notice: 'Unknown hull socket.' };
  }
  if (typeof moduleId !== 'string' || !isValidModuleId(moduleId)) {
    return { ok: false, token: 'bad-args', notice: 'Unknown module.' };
  }
  if (!canFitModule(row.classKey, slotId, moduleId)) {
    return { ok: false, token: 'bad-args', notice: 'Module does not fit that socket.' };
  }
  const slot = getHullSlot(row.classKey, slotId);
  const mod = getModule(moduleId);
  const entry = { mod: mod.id };
  if (slot.layer === 'hardpoint' && mod.category !== 'turret') {
    if (fireGroup !== undefined && (!Number.isInteger(fireGroup) || fireGroup < 1 || fireGroup > 5)) {
      return { ok: false, token: 'bad-args', notice: 'Fire group must be 1–5.' };
    }
    const existingGroup = d.draftFit[slotId]?.group;
    entry.group = fireGroup ?? (Number.isInteger(existingGroup) ? existingGroup : defaultFireGroupFor(mod));
  }
  d.draftFit[slotId] = entry;
  d.selectedSlotId = slotId;
  d.dirty = !fitsEqual(row.fit || buildStockFit(row.classKey), d.draftFit, row.classKey);
  const quote = computeRefitQuote(ctx, row, d.draftFit);
  const notice = `Staged ${mod.name} in ${slot.label}.`;
  if (ui) ui.notice = notice;
  return { ok: true, slotId, moduleId: mod.id, fireGroup: entry.group ?? null, quote, notice };
}

export function drydockSetFireGroup(ctx, ui, { slotId, fireGroup, hullId } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  const d = ensureDrydockState(ctx, ui);
  const row = targetHullFor(ctx, ui, hullId);
  if (!row) return { ok: false, token: 'not-offered', notice: 'No hull selected.' };
  if (!Number.isInteger(fireGroup) || fireGroup < 1 || fireGroup > 5) {
    return { ok: false, token: 'bad-args', notice: 'Fire group must be 1–5.' };
  }
  const entry = d.draftFit?.[slotId];
  const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
  if (!mod || mod.layer !== 'hardpoint' || mod.category === 'turret') {
    return { ok: false, token: 'bad-args', notice: 'Fire group applies only to non-turret hardpoints.' };
  }
  entry.group = fireGroup;
  d.dirty = !fitsEqual(row.fit || buildStockFit(row.classKey), d.draftFit, row.classKey);
  const notice = `${mod.name} assigned to Fire Group ${fireGroup}.`;
  if (ui) ui.notice = notice;
  return { ok: true, slotId, fireGroup, notice };
}

export function drydockClearSlot(ctx, ui, { slotId, hullId } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  const d = ensureDrydockState(ctx, ui);
  if (typeof hullId === 'string' && hullId && d.hullId !== hullId) {
    const sw = drydockSelectHull(ctx, ui, hullId);
    if (!sw.ok) return sw;
  }
  const row = targetHullFor(ctx, ui, hullId);
  if (!row) return { ok: false, token: 'not-offered', notice: 'No hull selected.' };
  const slot = typeof slotId === 'string' ? getHullSlot(row.classKey, slotId) : null;
  if (!slot) return { ok: false, token: 'bad-args', notice: 'Unknown hull socket.' };
  if (slot.layer === 'core') {
    const notice = 'Core sockets cannot be cleared empty.';
    if (ui) ui.notice = notice;
    return { ok: false, token: 'bad-args', notice };
  }
  delete d.draftFit[slotId];
  d.selectedSlotId = slotId;
  d.dirty = !fitsEqual(row.fit || buildStockFit(row.classKey), d.draftFit, row.classKey);
  const quote = computeRefitQuote(ctx, row, d.draftFit);
  const notice = `Cleared ${slot.label} in draft.`;
  if (ui) ui.notice = notice;
  return { ok: true, slotId, quote, notice };
}

export function drydockConfirmRefit(ctx, ui, { hullId } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  const d = ensureDrydockState(ctx, ui);
  if (typeof hullId === 'string' && hullId && d.hullId !== hullId) {
    const sw = drydockSelectHull(ctx, ui, hullId);
    if (!sw.ok) return sw;
  }
  const row = targetHullFor(ctx, ui, hullId);
  if (!row) return { ok: false, token: 'not-offered', notice: 'No hull selected.' };

  const res = commitRefit(ctx, d.draftFit, { hullId: row.id });
  if (!res.ok) {
    const notice = refitReasonLine(res.reason, res);
    if (ui) ui.notice = notice;
    return { ok: false, token: refitReasonToken(res.reason), reason: res.reason, notice };
  }
  d.draftFit = cloneFit(res.row.fit);
  d.dirty = false;
  if (ctx.world?.hangar?.mountedId === res.row.id) {
    syncPlayerHardware(ctx, true);
  }
  const movedCount = res.toLocker.reduce((n, x) => n + x.qty, 0);
  const parts = [`Refit confirmed (${res.cost} UU).`];
  if (movedCount > 0) parts.push(`${movedCount} displaced ${movedCount === 1 ? 'module' : 'modules'} stored in Locker.`);
  const notice = parts.join(' ');
  if (ui) ui.notice = notice;
  return { ok: true, cost: res.cost, purchased: res.purchased, fromLocker: res.fromLocker, toLocker: res.toLocker, notice };
}

export function drydockSellModule(ctx, ui, { moduleId, qty = 1 } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  const n = Number.isInteger(qty) ? qty : 1;
  const res = sellLockerModule(ctx, moduleId, n);
  if (!res.ok) {
    const notice = res.reason === 'stock'
      ? 'This dock has no yard buyer for spare modules.'
      : res.reason === 'missing'
        ? 'That module is not in the Magical Locker.'
        : refitReasonLine(res.reason, res);
    if (ui) ui.notice = notice;
    return { ok: false, token: refitReasonToken(res.reason), reason: res.reason, notice };
  }
  const mod = getModule(moduleId);
  const notice = `Sold ${res.qty}× ${mod?.name || moduleId} for ${res.payout} UU (60%).`;
  if (ui) ui.notice = notice;
  return { ok: true, moduleId, qty: res.qty, payout: res.payout, notice };
}

export function drydockPullModule(ctx, ui, { hullId, slotId } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  const res = pullModuleToLocker(ctx, hullId, slotId);
  if (!res.ok) {
    const notice = refitReasonLine(res.reason, res);
    if (ui) ui.notice = notice;
    return { ok: false, token: refitReasonToken(res.reason), reason: res.reason, notice };
  }
  const d = ensureDrydockState(ctx, ui);
  if (d && d.hullId === hullId) {
    d.draftFit = cloneFit(res.row.fit);
    d.dirty = false;
  }
  if (ctx.world?.hangar?.mountedId === hullId) {
    syncPlayerHardware(ctx, true);
  }
  const mod = getModule(res.moduleId);
  const notice = `Pulled ${mod?.name || res.moduleId} to Magical Locker (0 UU).`;
  if (ui) ui.notice = notice;
  return { ok: true, hullId, slotId, moduleId: res.moduleId, notice };
}

export function drydockSavePreset(ctx, ui, { index, name, hullId } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  const row = targetHullFor(ctx, ui, hullId);
  if (!row) return { ok: false, token: 'not-offered', notice: 'No hull selected.' };
  const res = savePreset(ctx, index, name, { hullId: row.id });
  if (!res.ok) {
    const notice = refitReasonLine(res.reason, res);
    if (ui) ui.notice = notice;
    return { ok: false, token: refitReasonToken(res.reason), reason: res.reason, notice };
  }
  const notice = `Saved Preset ${index + 1}: "${res.preset.name}".`;
  if (ui) ui.notice = notice;
  return { ok: true, index, preset: res.preset, notice };
}

export function drydockApplyPreset(ctx, ui, { index, hullId } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  const d = ensureDrydockState(ctx, ui);
  const row = targetHullFor(ctx, ui, hullId);
  if (!row) return { ok: false, token: 'not-offered', notice: 'No hull selected.' };
  const res = applyPreset(ctx, index, { hullId: row.id });
  if (!res.ok) {
    const notice = res.reason === 'missing'
      ? `Preset ${Number.isInteger(index) ? index + 1 : ''} is empty.`
      : refitReasonLine(res.reason, res);
    if (ui) ui.notice = notice;
    return { ok: false, token: refitReasonToken(res.reason), reason: res.reason, notice };
  }
  if (d && d.hullId === row.id) {
    d.draftFit = cloneFit(res.row.fit);
    d.dirty = false;
  }
  if (ctx.world?.hangar?.mountedId === row.id) {
    syncPlayerHardware(ctx, true);
  }
  const presetName = res.row.presets?.[index]?.name || `Preset ${index + 1}`;
  const parts = [`Applied "${presetName}" (0 UU).`];
  if (res.pulledFromParked?.length > 0) {
    parts.push(`Pulled ${res.pulledFromParked.length} from parked hulls.`);
  }
  if (res.missing?.length > 0) {
    const names = res.missing.slice(0, 2).map((m) => getModule(m.moduleId)?.name || m.moduleId).join(', ');
    parts.push(`Missing ${res.missing.length}: ${names}.`);
  }
  const notice = parts.join(' ');
  if (ui) ui.notice = notice;
  return {
    ok: true,
    index,
    missing: res.missing,
    pulledFromParked: res.pulledFromParked,
    notice,
  };
}

export function drydockRestockAll(ctx, ui, { hullId } = {}) {
  if (!ctx?.flags?.docked) return { ok: false, token: 'no-service', notice: 'Dock first.' };
  if (ctx.flags?.combat) return { ok: false, token: 'blocked', notice: 'Cannot restock while hostiles hold the lane.' };
  if (ctx.gate?.jumping) return { ok: false, token: 'jumping', notice: 'Cannot restock during gate transit.' };
  if (ctx.player?.destroyed) return { ok: false, token: 'dead', notice: 'Hull is destroyed.' };
  if (ctx.flags?.paused) return { ok: false, token: 'paused', notice: 'Unpause before restocking.' };

  const d = ui ? ensureDrydockState(ctx, ui) : null;
  const row = targetHullFor(ctx, ui, hullId);
  if (!row) return { ok: false, token: 'not-offered', notice: 'No hull selected.' };
  const isMounted = ctx.world?.hangar?.mountedId === row.id;
  const chaffMissing = isMounted && ctx.player
    && Number.isFinite(ctx.player.chaffMax) && ctx.player.chaffMax > 0
    && (Number.isFinite(ctx.player.chaffCharges) ? ctx.player.chaffCharges : 0) < ctx.player.chaffMax;
  const quote = computeAmmoRestockQuote(row);
  if (quote.missingRounds <= 0) {
    if (chaffMissing) {
      restockChaff(ctx);
      const notice = 'Countermeasure chaff launchers reloaded.';
      if (ui) ui.notice = notice;
      return { ok: true, rounds: 0, chaffRestocked: true, cost: 0, notice };
    }
    const notice = 'All magazines are already full.';
    if (ui) ui.notice = notice;
    return { ok: false, token: 'unavailable', notice };
  }
  const credits = Number.isFinite(ctx.world?.credits) ? ctx.world.credits : 0;
  if (credits < quote.totalCost) {
    const notice = `Not enough UU to restock (${quote.totalCost} UU).`;
    if (ui) ui.notice = notice;
    return { ok: false, token: 'uu', notice };
  }
  ctx.world.credits = credits - quote.totalCost;
  for (const s of quote.slots) {
    if (row.fit && row.fit[s.slotId]) row.fit[s.slotId].ammo = s.cap;
  }
  if (isMounted) restockChaff(ctx);
  // Mirror legacy missileAmmo if a missile launcher is mounted
  let missileSum = 0;
  const layout = getHullLayout(row.classKey);
  if (layout && row.fit) {
    for (const hp of layout.hardpoints) {
      const e = row.fit[hp.id];
      const mod = e && typeof e.mod === 'string' ? getModule(e.mod) : null;
      if (mod?.family === 'missile' && Number.isInteger(e.ammo)) missileSum += e.ammo;
    }
  }
  if (row.launcher === 'dart') {
    row.missileAmmo = missileSum;
    if (ctx.world.hangar?.mountedId === row.id) ctx.world.missileAmmo = missileSum;
  }
  if (d && d.hullId === row.id && d.draftFit) {
    for (const s of quote.slots) {
      if (d.draftFit[s.slotId]?.mod === s.modId) d.draftFit[s.slotId].ammo = s.cap;
    }
  }
  requestAutosave(ctx);
  const notice = chaffMissing
    ? `Restocked ${quote.missingRounds} rounds + chaff (${quote.totalCost} UU).`
    : `Restocked ${quote.missingRounds} rounds (${quote.totalCost} UU).`;
  if (ui) ui.notice = notice;
  return { ok: true, rounds: quote.missingRounds, chaffRestocked: chaffMissing, cost: quote.totalCost, notice };
}

/**
 * Structured, JSON-plain Drydock snapshot for `observe().station.drydock`.
 * Never throws; never exposes mutable internal references.
 */
export function peekDrydockState(ctx, ui) {
  if (!ctx?.flags?.docked || !ctx.world) return null;
  const d = ensureDrydockState(ctx, ui);
  const row = targetHullFor(ctx, ui);
  if (!d || !row) return null;

  const layout = getHullLayout(row.classKey) ?? getHullLayout('light');
  const committedFit = cloneFit(row.fit || buildStockFit(row.classKey));
  const draftFit = cloneFit(d.draftFit || committedFit);
  const diff = diffShipFits({ ...row, fit: committedFit }, { ...row, fit: draftFit });
  const quote = computeRefitQuote(ctx, row, draftFit);
  const ammoQuote = computeAmmoRestockQuote(row);
  const dockFaction = dockFactionOf(ctx);
  const rep = dockReputation(ctx, dockFaction);

  const tab = ui?.service === 'shipyard'
    ? (ui.shipyardPane === 'buy' ? 'yard' : 'hangar')
    : (d.tab === 'locker' ? 'locker' : 'outfit');

  const sockets = layout.slotOrder.map((slotId) => {
    const slot = layout.slots[slotId];
    const cEntry = Object.prototype.hasOwnProperty.call(committedFit, slotId) ? committedFit[slotId] : null;
    const dEntry = Object.prototype.hasOwnProperty.call(draftFit, slotId) ? draftFit[slotId] : null;
    return {
      id: slot.id,
      layer: slot.layer,
      label: slot.label,
      size: slot.size,
      ...(slot.mountType ? { mountType: slot.mountType } : {}),
      ...(slot.facing ? { facing: slot.facing } : {}),
      ...(slot.coreKind ? { coreKind: slot.coreKind } : {}),
      fitted: cEntry ? { ...cEntry } : null,
      draft: dEntry ? { ...dEntry } : null,
    };
  });

  const locker = (Array.isArray(ctx.world.locker) ? ctx.world.locker : []).map((item) => {
    const mod = getModule(item.id);
    return {
      id: item.id,
      name: mod?.name || item.id,
      qty: item.qty,
      tier: mod?.tier ?? 1,
      size: mod?.size ?? 'S',
      layer: mod?.layer ?? 'internal',
      category: mod?.category ?? 'internal',
      resalePrice: moduleResalePrice(item.id) ?? 0,
    };
  });

  const presets = [];
  for (let i = 0; i < PRESET_CAP; i++) {
    const p = Array.isArray(row.presets) ? row.presets[i] : null;
    presets.push({
      index: i,
      name: p?.name || `Preset ${i + 1}`,
      saved: !!(p && p.fit && Object.keys(p.fit).length > 0),
      slotCount: p?.fit ? Object.keys(p.fit).length : 0,
    });
  }

  const stock = yardModulesFor(dockFaction, rep, { includeLocked: true }).map((m) => ({
    id: m.id,
    name: m.name,
    tier: m.tier,
    size: m.size,
    layer: m.layer,
    category: m.category,
    family: m.family,
    ...(m.weaponKind ? { weaponKind: m.weaponKind } : {}),
    ...(m.coreKind ? { coreKind: m.coreKind } : {}),
    role: m.role,
    powerMW: m.powerMW ?? 0,
    mass: m.mass ?? 0,
    price: m.price,
    resalePrice: m.resalePrice,
    minRep: m.minRep,
    eligible: m.eligible === true,
  }));

  return {
    tab,
    hullId: row.id,
    hullName: row.name || row.classKey,
    classKey: row.classKey,
    faction: row.faction || 'independent',
    dirty: d.dirty === true,
    selectedSlotId: d.selectedSlotId || null,
    viewMode: d.bay?.viewMode === '2d' ? '2d' : '3d',
    sockets,
    committedFit,
    draftFit,
    budgets: diff.after,
    committedBudgets: diff.before,
    diff: diff.delta,
    arcCoverage: computeArcCoverageSummary(row.classKey, draftFit),
    quote,
    ammoRestock: ammoQuote,
    locker,
    presets,
    stock,
  };
}

// ---------- Unified 4-Tab Header (Shared by Shipyard & Outfitting) ----------

/**
 * Render the unified 4-tab Drydock navigation header.
 * Preserves `1 — Hangar` and `2 — Yard` labels verbatim for existing tests.
 */
export function renderDrydockTabs(h, btn, panel, ctx, ui, activeTab, switchTab) {
  const bar = h('div', 'screen-btnrow shipyard-tabs drydock-tabs', panel);
  if (typeof bar?.setAttribute === 'function') {
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Drydock workspaces');
  }
  const lockerTotal = Array.isArray(ctx.world?.locker)
    ? ctx.world.locker.reduce((n, e) => n + (Number.isInteger(e?.qty) ? e.qty : 0), 0)
    : 0;
  const dirtyDraft = ui?.drydock?.dirty === true;
  const tabEls = [];

  DRYDOCK_TABS.forEach((t, idx) => {
    const isActive = activeTab === t.id;
    const b = btn(
      bar,
      t.label,
      () => switchTab(t.id),
      isActive ? 'screen-btn screen-btn-warm drydock-tab is-active' : 'screen-btn drydock-tab',
    );
    tabEls.push(b);
    if (typeof b?.setAttribute === 'function') {
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', isActive ? 'true' : 'false');
      b.setAttribute('data-drydock-tab', t.id);
      if (t.id === 'locker' && lockerTotal > 0) b.setAttribute('data-badge', `${lockerTotal}`);
      if (t.id === 'outfit' && dirtyDraft) {
        b.setAttribute('data-badge', 'DRAFT');
        b.setAttribute('data-badge-tone', 'warn');
      }
    }
    if (typeof b?.addEventListener === 'function') {
      b.addEventListener('keydown', (ev) => {
        if (ev.code === 'ArrowRight' || ev.key === 'ArrowRight') {
          ev.preventDefault();
          switchTab(DRYDOCK_TABS[(idx + 1) % DRYDOCK_TABS.length].id);
        } else if (ev.code === 'ArrowLeft' || ev.key === 'ArrowLeft') {
          ev.preventDefault();
          switchTab(DRYDOCK_TABS[(idx + DRYDOCK_TABS.length - 1) % DRYDOCK_TABS.length].id);
        }
      });
    }
  });
  return bar;
}

// ---------- Formatting Helpers (Text-Safe) ----------

function signedNum(n, suffix = '', digits = 1) {
  if (!Number.isFinite(n) || Math.abs(n) < 1e-4) return '';
  const abs = Math.abs(n);
  const str = digits === 0 ? String(Math.round(abs)) : abs.toFixed(digits).replace(/\.0+$/, '');
  return `${n > 0 ? '+' : '−'}${str}${suffix}`;
}

function moduleStatSummary(mod) {
  if (!mod) return '';
  const bits = [];
  if (mod.layer === 'hardpoint') {
    if (mod.damage > 0 && mod.rof > 0) {
      const salvo = mod.salvoCount > 1 ? `${mod.salvoCount}×` : '';
      bits.push(`${salvo}${mod.damage} dmg · ${mod.rof}/s`);
    }
    if (mod.range > 0) bits.push(`${mod.range} r`);
    if (mod.hardness > 0) bits.push(`Hard ${mod.hardness} · ${mod.extractPerSec}/s`);
    if (mod.scoopRangeBonus > 0) bits.push(`+${Math.round(mod.scoopRangeBonus * 100)}% scoop`);
    if (mod.ammoMax > 0) bits.push(`${mod.ammoMax} ammo`);
    if (mod.pdIntercept > 0) bits.push(`${Math.round(mod.pdIntercept * 100)}% PD`);
  } else if (mod.layer === 'core') {
    if (mod.reactorMW) bits.push(`${mod.reactorMW} MW · ${mod.powerMax} pwr`);
    if (mod.optMass) bits.push(`Opt ${mod.optMass} t`);
    if (mod.cruiseMult && mod.cruiseMult !== 1) bits.push(`${signedNum((mod.cruiseMult - 1) * 100, '%', 0)} cruise`);
    if (mod.turnMult && mod.turnMult !== 1) bits.push(`${signedNum((mod.turnMult - 1) * 100, '%', 0)} turn`);
    if (mod.shieldMult) bits.push(`${Math.round(mod.shieldMult * 100)}% shd`);
    if (mod.scannerTier) bits.push(`Scanner Mk ${mod.scannerTier}`);
    if (mod.lockRangeMult && mod.lockRangeMult !== 1) bits.push(`+${Math.round((mod.lockRangeMult - 1) * 100)}% range`);
  } else if (mod.layer === 'internal') {
    if (mod.holdBonus) bits.push(`+${mod.holdBonus} hold`);
    if (mod.concealed) bits.push('Concealed guns');
    if (mod.hullBonus) bits.push(`+${mod.hullBonus} hull`);
    if (mod.shieldBonus) bits.push(`+${mod.shieldBonus} shd`);
    if (mod.heatMaxBonus) bits.push(`+${mod.heatMaxBonus} heat · +${mod.coolPerSecBonus}/s`);
    if (mod.repairHullPerSec) bits.push(`Repair ${mod.repairHullPerSec}/s`);
    if (mod.miningRateBonus) bits.push(`+${Math.round(mod.miningRateBonus * 100)}% mine`);
    if (mod.lockRangeMult && mod.lockRangeMult < 1) bits.push(`${Math.round((mod.lockRangeMult - 1) * 100)}% signature`);
    if (mod.seatsBonus) bits.push(`+${mod.seatsBonus} seats`);
    if (mod.brigCapacity) bits.push(`+${mod.brigCapacity} brig`);
    if (mod.chaffCharges) bits.push(`${mod.chaffCharges} chaff`);
    if (mod.ammoBonus) bits.push(`+${Math.round(mod.ammoBonus * 100)}% ammo`);
    if (mod.hasAutomine === true) bits.push('automine');
  }
  return bits.join(' · ') || mod.role || '';
}

function moduleMatchesRole(mod, roleId) {
  if (roleId === 'all') return true;
  const set = ROLE_FAMILIES[roleId];
  if (!set) return true;
  return set.has(mod.family);
}

function mountRuleLine(slot) {
  if (!slot) return '';
  if (slot.layer === 'core') return `Core ${slot.coreKind} · accepts size ≤ ${slot.size}`;
  if (slot.layer === 'internal') return `Universal Internal Bay · accepts size ≤ ${slot.size}`;
  const map = {
    fixed: 'Direct-fire guns & mining beams',
    flex: 'Direct-fire, mining, utility beams, S ordnance',
    ordnance: slot.allowFlex ? 'Ordnance racks, direct-fire, mining, utility' : 'Ordnance racks (or fixed 1 size smaller)',
    turret: 'Auto turrets (180° hemisphere around normal)',
    utility: 'Aft mines, utility beams, mining, PD turrets',
  };
  return `${slot.size} ${slot.mountType} (${slot.facing}) · ${map[slot.mountType] || ''}`;
}

function formatDiffSummary(diffObj, candidateName = '') {
  const d = diffObj?.delta;
  if (!d) return '';
  const bits = [];
  if (Math.abs(d.dpsEstimate) >= 0.1) bits.push(`DPS ${signedNum(d.dpsEstimate)}`);
  if (Math.abs(d.usedMW) >= 0.1) bits.push(`Power ${signedNum(d.usedMW, ' MW')}`);
  if (Math.abs(d.reactorMW) >= 0.1) bits.push(`Reactor ${signedNum(d.reactorMW, ' MW')}`);
  if (Math.abs(d.cargoCapacity) >= 0.5) bits.push(`Hold ${signedNum(d.cargoCapacity, ' u', 0)}`);
  if (Math.abs(d.hullMax) >= 0.5) bits.push(`Hull ${signedNum(d.hullMax, '', 0)}`);
  if (Math.abs(d.shieldMax) >= 0.5) bits.push(`Shield ${signedNum(d.shieldMax, '', 0)}`);
  if (Math.abs(d.heatMax) >= 0.5) bits.push(`Heat ${signedNum(d.heatMax, '', 0)}`);
  if (Math.abs(d.coolPerSec) >= 0.1) bits.push(`Cool ${signedNum(d.coolPerSec, '/s')}`);
  if (Math.abs(d.speedMult) >= 0.005) bits.push(`Cruise ${signedNum(d.speedMult * 100, '%', 0)}`);
  if (Math.abs(d.turnMult) >= 0.005) bits.push(`Turn ${signedNum(d.turnMult * 100, '%', 0)}`);
  if (Math.abs(d.miningTier) >= 1) bits.push(`Mine T${diffObj.after.miningTier}`);
  const prefix = candidateName ? `Preview (${candidateName}): ` : 'Draft Delta: ';
  return bits.length > 0 ? `${prefix}${bits.join(' · ')}` : `${prefix}No stat change`;
}

// ---------- Tab 3: Three-Pane Outfit & Placement Bay ----------

function findAttrNode(root, attr, val = null) {
  if (!root) return null;
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    const got = node.getAttribute?.(attr);
    if (got !== null && got !== undefined && (val === null || got === val)) {
      return node;
    }
    const kids = node.children;
    if (kids && kids.length > 0) {
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    }
  }
  return null;
}

function captureWorkspaceFocus(root) {
  if (typeof document === 'undefined' || !root) return null;
  const active = document.activeElement;
  if (!active || active === document.body) return null;
  if (typeof root.contains === 'function' && !root.contains(active)) return null;
  const fgSlot = active.getAttribute?.('data-fg-slot');
  const fgNum = active.getAttribute?.('data-fg-num');
  if (fgSlot && fgNum) return { kind: 'fg', slot: fgSlot, num: fgNum };
  const attrs = [
    'data-drydock-slot',
    'data-drydock-mod',
    'data-drydock-group',
    'data-drydock-source',
    'data-drydock-role',
    'data-drydock-tier',
    'data-drydock-clear',
    'data-drydock-reset',
    'data-drydock-confirm',
    'data-drydock-restock',
    'data-drydock-preset-input',
    'data-drydock-preset-apply',
    'data-drydock-preset-save',
  ];
  for (const attr of attrs) {
    const val = active.getAttribute?.(attr);
    if (val !== null && val !== undefined) return { kind: 'attr', attr, val };
  }
  return null;
}

function restoreWorkspaceFocus(root, key) {
  if (!root || !key) return;
  let target = null;
  if (key.kind === 'fg') {
    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) continue;
      if (node.getAttribute?.('data-fg-slot') === key.slot && node.getAttribute?.('data-fg-num') === key.num) {
        target = node;
        break;
      }
      const kids = node.children;
      if (kids && kids.length > 0) {
        for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
      }
    }
  } else if (key.kind === 'attr') {
    target = findAttrNode(root, key.attr, key.val);
  }
  target?.focus?.({ preventScroll: true });
}

function renderOutfitWorkspace(h, btn, panel, ctx, ui, redraw, switchTab) {
  const initialD = ensureDrydockState(ctx, ui);
  const initialRow = targetHullFor(ctx, ui);
  if (!initialD || !initialRow) return;

  const isCapture = panel?.capture === true;

  const computeState = () => {
    const d = ensureDrydockState(ctx, ui);
    const row = targetHullFor(ctx, ui);
    const layout = getHullLayout(row?.classKey) ?? getHullLayout('light');
    const committedFit = row?.fit || buildStockFit(row?.classKey);
    const draftFit = d?.draftFit || cloneFit(committedFit);
    const diff = diffShipFits({ ...row, fit: committedFit }, { ...row, fit: draftFit });
    const stats = diff.after;
    const quote = computeRefitQuote(ctx, row, draftFit);
    const ammoQuote = computeAmmoRestockQuote(row);
    const arcSummary = computeArcCoverageSummary(row?.classKey, draftFit);
    const cls = SHIP_CLASSES[row?.classKey] || SHIP_CLASSES.light;
    return { d, row, layout, committedFit, draftFit, diff, stats, quote, ammoQuote, arcSummary, cls };
  };

  // Compact capture mode for stationDesk.peekView() — keeps VIEW_ROW_CAP headroom
  // for verbatim Quick Hull Work notes while exposing key Drydock actions.
  if (isCapture) {
    const { d, row, draftFit, stats, quote, ammoQuote, arcSummary } = computeState();
    const capBox = h('div', 'drydock-capture-summary', panel);
    h('div', 'drydock-cap-line', capBox,
      `DRYDOCK · ${row.name || row.classKey} (${row.classKey}) · ${formatRoleSummaryBadge(row)}`);
    h('div', 'drydock-cap-line', capBox,
      `Power ${stats.usedMW}/${stats.reactorMW} MW · Mass ${stats.totalMass}/${stats.optMass} t · Heat ${stats.heatMax} (${stats.coolPerSec}/s) · ${arcSummary.label}`);
    if (d.dirty) {
      btn(capBox, `Confirm Refit (${quote.totalCost} UU)`, () => {
        drydockConfirmRefit(ctx, ui);
        redraw();
      }, 'screen-btn screen-btn-warm');
      btn(capBox, 'Reset Draft', () => {
        discardDrydockDraft(ctx, ui);
        redraw();
      });
    }
    if (ammoQuote.missingRounds > 0) {
      btn(capBox, `Restock All Ammo (${ammoQuote.totalCost} UU)`, () => {
        drydockRestockAll(ctx, ui);
        redraw();
      });
    }
    return;
  }

  const root = h('div', 'drydock-root drydock-workspace', panel);

  // Top Compact Hull Strip (spans all 3 columns)
  const hullBarHost = h('div', 'drydock-hull-bar', root);

  // Left Pane: Slot Tree & Collapsible Role Presets
  const left = h('div', 'drydock-pane drydock-pane-left', root);
  left.setAttribute?.('data-scroll-preserve', 'drydock-left-pane');
  left.setAttribute?.('data-scroll-context', initialRow.id);

  // Center Pane: Persistent 3D/2D Bay + Selected Socket + Live Budgets
  const center = h('div', 'drydock-pane drydock-pane-center', root);
  const bayHost = h('div', 'drydock-bay-host', center);
  const selBannerHost = h('div', 'drydock-selected-banner', center);
  const budgetsHost = h('div', 'drydock-card drydock-budgets', center);

  // Right Pane: Module Picker (Header, Controls, Fixed-Height Diff Strip, Scroller) + Cart
  const right = h('div', 'drydock-pane drydock-pane-right', root);
  const pickerBox = h('div', 'drydock-card drydock-picker', right);
  const pickerHeadHost = h('div', 'drydock-picker-head', pickerBox);
  const pickerControlsHost = h('div', 'drydock-picker-controls', pickerBox);
  const diffStrip = h('div', 'drydock-diff-strip', pickerBox, '');
  diffStrip.setAttribute?.('data-drydock-diff', 'true');
  const listWrap = h('div', 'drydock-mod-list', pickerBox);
  listWrap.setAttribute?.('data-scroll-preserve', 'drydock-mod-list');
  const cartHost = h('div', 'drydock-card drydock-cart', right);

  let bayHandle = null;

  const renderHullBar = (st) => {
    const { row, draftFit } = st;
    hullBarHost.textContent = '';
    const hulls = ctx.world?.hangar?.hulls || [];
    const mountedId = ctx.world?.hangar?.mountedId;

    const leftStrip = h('div', 'drydock-hull-bar-left', hullBarHost);
    h('span', 'drydock-hull-bar-title', leftStrip, 'ACTIVE HULL');
    const switcher = h('div', 'drydock-hull-switcher', leftStrip);
    for (let i = 0; i < hulls.length; i++) {
      const hRow = hulls[i];
      const isSel = hRow.id === row.id;
      const isMnt = hRow.id === mountedId;
      const label = `${hRow.name || hRow.classKey} (${hRow.classKey})${isMnt ? ' ★' : ''}`;
      const b = btn(
        switcher,
        label,
        () => {
          drydockSelectHull(ctx, ui, hRow.id);
          redraw();
        },
        isSel ? 'drydock-pill is-active' : 'drydock-pill',
      );
      b.setAttribute?.('data-drydock-hull', hRow.id);
    }
    if (row.id !== mountedId) {
      btn(leftStrip, `Mount ${row.name || row.classKey} Now`, () => {
        const r = switchTo(ctx, row.id);
        ui.notice = r.ok ? `Mounted ${row.name || row.classKey}.` : 'Cannot mount hull right now.';
        redraw();
      }, 'drydock-mini-btn drydock-mount-inline');
    }

    const metaStrip = h('div', 'drydock-hull-bar-meta', hullBarHost);
    h('span', 'drydock-role-badge', metaStrip, formatRoleSummaryBadge({ ...row, fit: draftFit }));
    const affinity = getFactionAffinity(row.faction);
    if (affinity) {
      h('span', 'drydock-affinity-line', metaStrip, `${affinity.label}: ${affinity.summary}`);
    }
  };

  const renderLeftPane = (st) => {
    const { d, row, layout, draftFit } = st;
    const prevLeftScroll = Number.isFinite(left.scrollTop) ? left.scrollTop : 0;
    left.textContent = '';
    left.setAttribute?.('data-scroll-context', row.id);

    const renderSlotGroup = (layerKey, title, slots) => {
      const grp = h('div', 'drydock-slot-group', left);
      const isCollapsed = d.collapsed?.[layerKey] === true;
      const headB = btn(
        grp,
        `${isCollapsed ? '▸' : '▾'} ${title} (${slots.length})`,
        () => {
          d.collapsed[layerKey] = !isCollapsed;
          refreshOutfitInPlace();
        },
        'drydock-group-toggle',
      );
      headB.setAttribute?.('data-drydock-group', layerKey);
      headB.setAttribute?.('aria-expanded', isCollapsed ? 'false' : 'true');
      if (isCollapsed) return;

      const list = h('div', 'drydock-slot-list', grp);
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const entry = Object.prototype.hasOwnProperty.call(draftFit, slot.id) ? draftFit[slot.id] : null;
        const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
        const isSelected = d.selectedSlotId === slot.id;
        const cardCls = isSelected ? 'drydock-slot-item is-selected' : 'drydock-slot-item';
        const item = h('div', cardCls, list);
        item.setAttribute?.('data-slot-row', slot.id);

        const mainBtn = btn(
          item,
          '',
          () => {
            d.selectedSlotId = slot.id;
            if (slot.layer === 'hardpoint') {
              const tgt = cameraTargetForSlot(slot);
              d.bay.camera.targetYaw = tgt.yaw;
              d.bay.camera.targetPitch = tgt.pitch;
              d.bay.camera.targetZoom = tgt.zoom;
              d.bay.camera.snap = tgt.snap;
            }
            refreshOutfitInPlace();
          },
          'drydock-slot-select-btn',
        );
        mainBtn.setAttribute?.('data-drydock-slot', slot.id);
        mainBtn.setAttribute?.('aria-pressed', isSelected ? 'true' : 'false');
        const topLine = h('div', 'drydock-slot-top', mainBtn);
        h('span', 'drydock-size-tag', topLine, slot.size);
        h('span', 'drydock-slot-name', topLine, slot.label);
        if (slot.facing) h('span', 'drydock-facing-tag', topLine, slot.facing.toUpperCase());

        h('div', mod ? 'drydock-slot-mod' : 'drydock-slot-mod is-empty', mainBtn,
          mod ? `${mod.name} (T${mod.tier})` : '— Empty —');

        if ((slot.layer === 'hardpoint' && mod) || (slot.layer !== 'core' && mod)) {
          const controls = h('div', 'drydock-slot-controls', item);
          if (slot.layer === 'hardpoint' && mod) {
            if (mod.category === 'turret') {
              h('span', 'drydock-auto-tag', controls, 'AUTO');
            } else {
              const curGroup = Number.isInteger(entry.group) ? entry.group : defaultFireGroupFor(mod);
              const fgWrap = h('div', 'drydock-fg-pills', controls);
              for (let g = 1; g <= 5; g++) {
                const gb = btn(
                  fgWrap,
                  String(g),
                  () => {
                    const prevNotice = ui.notice;
                    drydockSetFireGroup(ctx, ui, { slotId: slot.id, fireGroup: g, hullId: row.id });
                    ui.notice = prevNotice;
                    refreshOutfitInPlace();
                  },
                  g === curGroup ? 'drydock-fg-pill is-active' : 'drydock-fg-pill',
                );
                gb.setAttribute?.('aria-label', `${slot.label} fire group ${g}`);
                gb.setAttribute?.('data-fg-slot', slot.id);
                gb.setAttribute?.('data-fg-num', String(g));
              }
            }
          }
          if (slot.layer !== 'core' && mod) {
            const clr = btn(controls, '×', () => {
              const prevNotice = ui.notice;
              drydockClearSlot(ctx, ui, { slotId: slot.id, hullId: row.id });
              ui.notice = prevNotice;
              refreshOutfitInPlace();
            }, 'drydock-clear-btn');
            clr.setAttribute?.('aria-label', `Clear ${slot.label}`);
            clr.setAttribute?.('data-drydock-clear', slot.id);
          }
        }
      }
    };

    renderSlotGroup('hardpoint', 'External Hardpoints', layout.hardpoints);
    renderSlotGroup('internal', 'Internal Bays', layout.internals);
    renderSlotGroup('core', 'Core Architecture', layout.cores);

    // Collapsible Role Presets (1–3) below slot groups
    let savedCount = 0;
    for (let pi = 0; pi < PRESET_CAP; pi++) {
      const saved = Array.isArray(row.presets) ? row.presets[pi] : null;
      if (saved && saved.fit && Object.keys(saved.fit).length > 0) savedCount++;
    }
    const presetCard = h('div', 'drydock-slot-group drydock-presets-group', left);
    const presetsCollapsed = d.collapsed?.presets !== false;
    const presetToggle = btn(
      presetCard,
      `${presetsCollapsed ? '▸' : '▾'} Role Presets (${savedCount}/${PRESET_CAP})`,
      () => {
        d.collapsed.presets = !presetsCollapsed;
        refreshOutfitInPlace();
      },
      'drydock-group-toggle',
    );
    presetToggle.setAttribute?.('data-drydock-group', 'presets');
    presetToggle.setAttribute?.('aria-expanded', presetsCollapsed ? 'false' : 'true');

    if (!presetsCollapsed) {
      const presetBody = h('div', 'drydock-preset-body', presetCard);
      const nameRow = h('div', 'drydock-preset-name-row', presetBody);
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.maxLength = PRESET_NAME_MAX;
      nameInput.className = 'drydock-text-input';
      nameInput.placeholder = 'Preset name (optional)…';
      nameInput.value = d.presetDraftName || '';
      nameInput.setAttribute('aria-label', 'Role preset name');
      nameInput.setAttribute('data-drydock-preset-input', 'true');
      nameInput.addEventListener('input', () => {
        d.presetDraftName = nameInput.value.slice(0, PRESET_NAME_MAX);
      });
      nameRow.appendChild(nameInput);

      const presetList = h('div', 'drydock-preset-list', presetBody);
      for (let pi = 0; pi < PRESET_CAP; pi++) {
        const saved = Array.isArray(row.presets) ? row.presets[pi] : null;
        const hasFit = !!(saved && saved.fit && Object.keys(saved.fit).length > 0);
        const pRow = h('div', 'drydock-preset-row', presetList);
        h('span', 'drydock-preset-label', pRow, `${pi + 1}. ${hasFit ? saved.name : 'Empty'}`);
        const pActs = h('span', 'drydock-preset-actions', pRow);
        const applyB = btn(pActs, 'Apply', () => {
          drydockApplyPreset(ctx, ui, { index: pi, hullId: row.id });
          redraw();
        }, 'drydock-mini-btn');
        applyB.disabled = !hasFit;
        applyB.setAttribute?.('data-drydock-preset-apply', String(pi));
        const saveB = btn(pActs, 'Save', () => {
          const wantName = (d.presetDraftName || '').trim() || saved?.name || `Preset ${pi + 1}`;
          drydockSavePreset(ctx, ui, { index: pi, name: wantName, hullId: row.id });
          d.presetDraftName = '';
          redraw();
        }, 'drydock-mini-btn');
        saveB.setAttribute?.('data-drydock-preset-save', String(pi));
      }
    }

    left.scrollTop = prevLeftScroll;
  };

  const renderSelectedBanner = (st) => {
    const { d, row, draftFit } = st;
    selBannerHost.textContent = '';
    const selSlot = getHullSlot(row.classKey, d.selectedSlotId);
    const selEntry = selSlot && Object.prototype.hasOwnProperty.call(draftFit, selSlot.id) ? draftFit[selSlot.id] : null;
    const selMod = selEntry && typeof selEntry.mod === 'string' ? getModule(selEntry.mod) : null;
    h('div', 'drydock-selected-title', selBannerHost,
      selSlot ? `${selSlot.label} — ${selMod ? `${selMod.name} (T${selMod.tier} ${selMod.size})` : 'Empty Socket'}` : 'Select a socket');
    h('div', 'drydock-selected-meta', selBannerHost, mountRuleLine(selSlot));
    if (selMod) {
      h('div', 'drydock-selected-spec', selBannerHost,
        `${moduleStatSummary(selMod)} · ${selMod.powerMW ?? 0} MW · ${selMod.mass ?? 0} t`);
    } else {
      h('div', 'drydock-selected-spec is-empty', selBannerHost,
        'Empty socket — pick a compatible module on the right.');
    }
  };

  const renderBudgets = (st) => {
    const { row, stats, arcSummary, cls } = st;
    const mountedId = ctx.world?.hangar?.mountedId;
    budgetsHost.textContent = '';
    h('div', 'drydock-card-title', budgetsHost, 'LIVE BUDGETS & FLIGHT FEEL');

    const pwrPct = stats.reactorMW > 0 ? Math.min(125, Math.round((stats.usedMW / stats.reactorMW) * 100)) : 100;
    const pwrRow = h('div', stats.powerOk ? 'drydock-meter' : 'drydock-meter is-danger', budgetsHost);
    const pwrHead = h('div', 'drydock-meter-head', pwrRow);
    h('span', '', pwrHead, 'POWER');
    h('span', 'drydock-meter-val', pwrHead,
      `${stats.usedMW} / ${stats.reactorMW} MW (${pwrPct}%)`);
    const pwrTrack = h('div', 'drydock-meter-track', pwrRow);
    const pwrFill = h('div', 'drydock-meter-fill', pwrTrack);
    pwrFill.style.width = `${Math.min(100, pwrPct)}%`;
    if (!stats.powerOk) {
      h('div', 'drydock-danger-note', budgetsHost, 'OVER POWER CAP — Confirm Refit locked until MW ≤ Reactor.');
    } else if (stats.spareFrac > 0.01) {
      h('div', 'drydock-sub-stat', budgetsHost,
        `Spare margin +${Math.round(stats.spareFrac * 65)}% power regen (${stats.powerRegen}/s)`);
    } else {
      h('div', 'drydock-sub-stat', budgetsHost, 'Power at reactor cap (0% spare)');
    }

    const massPct = Math.min(100, Math.round((stats.massRatio / 1.65) * 100));
    const massRow = h('div', 'drydock-meter', budgetsHost);
    const massHead = h('div', 'drydock-meter-head', massRow);
    h('span', '', massHead, 'MASS / ENVELOPE');
    h('span', 'drydock-meter-val', massHead, `${stats.totalMass} / ${stats.optMass} t (${stats.massRatio.toFixed(2)}×)`);
    const massTrack = h('div', 'drydock-meter-track', massRow);
    const massFill = h('div', 'drydock-meter-fill is-mass', massTrack);
    massFill.style.width = `${massPct}%`;
    const cruiseNow = Math.round(cls.cruise * stats.speedMult);
    const burnNow = Math.round(cls.burn * stats.speedMult);
    const stopNow = (cls.stopTime * stats.stopMult).toFixed(2);
    h('div', 'drydock-sub-stat', budgetsHost,
      `Cruise ${cruiseNow} · Burn ${burnNow} · Turn ${Math.round(stats.turnMult * 100)}% · Stop ${stopNow}s`);

    const heatRow = h('div', 'drydock-meter', budgetsHost);
    const heatHead = h('div', 'drydock-meter-head', heatRow);
    h('span', '', heatHead, 'THERMAL');
    h('span', 'drydock-meter-val', heatHead, `Cap ${stats.heatMax} · Cool ${stats.coolPerSec}/s`);

    const specGrid = h('div', 'drydock-spec-grid', budgetsHost);
    const addSpecCell = (label, val) => {
      const c = h('div', 'drydock-spec-cell', specGrid);
      h('span', 'drydock-spec-k', c, label);
      h('span', 'drydock-spec-v', c, val);
    };
    addSpecCell('Screen/Shell', `${stats.screenMax} / ${stats.shellMax}`);
    addSpecCell('Hull', `${stats.hullMax}`);
    addSpecCell('Hold', `${usedCargoUnits(row.id === mountedId ? ctx.cargo : row.cargo)} / ${stats.cargoCapacity} u`);
    addSpecCell('Est. DPS', `${stats.dpsEstimate}`);
    addSpecCell('Mining Tier', stats.miningTier > 0 ? `Hard ${stats.miningTier}` : 'None');
    addSpecCell('Arcs', arcSummary.label);
  };

  const renderPickerAndCart = (st) => {
    const { d, row, draftFit, diff, quote, ammoQuote } = st;
    const mountedId = ctx.world?.hangar?.mountedId;
    const selSlot = getHullSlot(row.classKey, d.selectedSlotId);
    const selEntry = selSlot && Object.prototype.hasOwnProperty.call(draftFit, selSlot.id) ? draftFit[selSlot.id] : null;
    const selMod = selEntry && typeof selEntry.mod === 'string' ? getModule(selEntry.mod) : null;

    // Picker Header (slot context + inline Clear)
    pickerHeadHost.textContent = '';
    const headLeft = h('div', 'drydock-picker-title-wrap', pickerHeadHost);
    h('span', 'drydock-picker-title', headLeft,
      selSlot ? `MODULES FOR: ${selSlot.label}` : 'MODULES');
    if (selSlot) h('span', 'drydock-size-tag', headLeft, selSlot.size);
    if (selSlot && selSlot.layer !== 'core' && selMod) {
      const clrHead = btn(pickerHeadHost, 'Clear', () => {
        const prevNotice = ui.notice;
        drydockClearSlot(ctx, ui, { slotId: selSlot.id, hullId: row.id });
        ui.notice = prevNotice;
        refreshOutfitInPlace();
      }, 'drydock-clear-btn');
      clrHead.setAttribute?.('aria-label', `Clear ${selSlot.label}`);
      clrHead.setAttribute?.('data-drydock-clear', selSlot.id);
    }

    const dockFaction = dockFactionOf(ctx);
    const rep = dockReputation(ctx, dockFaction);
    const allStock = yardModulesFor(dockFaction, rep, { includeLocked: true });
    const compatStock = selSlot ? allStock.filter((m) => canFitModule(row.classKey, selSlot.id, m.id)) : [];
    const lockerItems = Array.isArray(ctx.world?.locker) ? ctx.world.locker : [];
    const compatLocker = selSlot
      ? lockerItems
        .map((e) => ({ qty: e.qty, mod: getModule(e.id) }))
        .filter((x) => x.mod && canFitModule(row.classKey, selSlot.id, x.mod.id))
      : [];

    // Source, Role & Tier filters
    pickerControlsHost.textContent = '';
    const srcBar = h('div', 'drydock-filter-row', pickerControlsHost);
    const lockerSrcBtn = btn(
      srcBar,
      `Owned Locker (0 UU) [${compatLocker.length}]`,
      () => { d.pickerSource = 'locker'; refreshOutfitInPlace(); },
      d.pickerSource === 'locker' ? 'drydock-pill is-active' : 'drydock-pill',
    );
    lockerSrcBtn.setAttribute?.('data-drydock-source', 'locker');
    const stockSrcBtn = btn(
      srcBar,
      `Station Stock (Buy) [${compatStock.length}]`,
      () => { d.pickerSource = 'stock'; refreshOutfitInPlace(); },
      d.pickerSource !== 'locker' ? 'drydock-pill is-active' : 'drydock-pill',
    );
    stockSrcBtn.setAttribute?.('data-drydock-source', 'stock');

    const roleBar = h('div', 'drydock-filter-row is-compact', pickerControlsHost);
    for (const rf of ROLE_FILTERS) {
      const rb = btn(
        roleBar,
        rf.label,
        () => { d.roleFilter = rf.id; refreshOutfitInPlace(); },
        d.roleFilter === rf.id ? 'drydock-chip is-active' : 'drydock-chip',
      );
      rb.setAttribute?.('data-drydock-role', rf.id);
    }
    const tierBar = h('div', 'drydock-filter-row is-compact', pickerControlsHost);
    for (const tVal of [0, 1, 2, 3, 4]) {
      const tb = btn(
        tierBar,
        tVal === 0 ? 'All Tiers' : `T${tVal}`,
        () => { d.tierFilter = tVal; refreshOutfitInPlace(); },
        d.tierFilter === tVal ? 'drydock-chip is-active' : 'drydock-chip',
      );
      tb.setAttribute?.('data-drydock-tier', String(tVal));
    }

    // Live Hover / Draft Before-After Diff Strip (fixed height, zero reflow!)
    const idleDiffText = d.dirty ? formatDiffSummary(diff) : 'Hover or focus a module below to preview stat deltas.';
    diffStrip.textContent = idleDiffText;
    diffStrip.title = idleDiffText;

    // Candidate module list with context-aware scroll preservation
    const nextScrollCtx = `${row.id}:${d.selectedSlotId || ''}:${d.pickerSource}:${d.roleFilter}:${d.tierFilter}`;
    const prevScrollCtx = listWrap.getAttribute?.('data-scroll-context') || '';
    const savedScroll = prevScrollCtx === nextScrollCtx && Number.isFinite(listWrap.scrollTop)
      ? listWrap.scrollTop
      : 0;
    listWrap.setAttribute?.('data-scroll-context', nextScrollCtx);
    listWrap.textContent = '';

    const baseCandidates = d.pickerSource === 'locker'
      ? compatLocker.map((x) => ({
        mod: x.mod,
        source: 'locker',
        qty: x.qty,
        price: 0,
        eligible: true,
        minRep: 0,
      }))
      : compatStock.map((m) => ({
        mod: m,
        source: 'stock',
        qty: lockerCount(ctx, m.id),
        price: lockerCount(ctx, m.id) > 0 ? 0 : m.price,
        eligible: lockerCount(ctx, m.id) > 0 ? true : m.eligible,
        minRep: m.minRep,
      }));

    const filtered = baseCandidates.filter((c) => {
      if (d.tierFilter > 0 && c.mod.tier !== d.tierFilter) return false;
      if (!moduleMatchesRole(c.mod, d.roleFilter)) return false;
      return true;
    });

    if (!selSlot) {
      h('div', 'drydock-empty-note', listWrap, 'Select a socket on the left or hull bay.');
    } else if (filtered.length === 0) {
      h('div', 'drydock-empty-note', listWrap,
        d.pickerSource === 'locker'
          ? 'No compatible spare modules in Locker for this filter.'
          : 'No compatible yard modules match these filters.');
    } else {
      const baseRowForDiff = { ...row, fit: draftFit };
      for (let i = 0; i < filtered.length; i++) {
        const c = filtered[i];
        const mod = c.mod;
        const isCurrent = selMod?.id === mod.id;
        const locked = !c.eligible;
        const previewFit = { ...draftFit, [selSlot.id]: { mod: mod.id } };
        const previewStats = resolveShipFit({ ...row, fit: previewFit });
        const wouldOverPower = !previewStats.powerOk;

        const rowCls = [
          'drydock-mod-row',
          isCurrent ? 'is-fitted' : '',
          locked ? 'is-locked' : '',
          wouldOverPower ? 'is-overpower' : '',
        ].filter(Boolean).join(' ');

        const itemBtn = btn(
          listWrap,
          '',
          () => {
            if (locked) {
              ui.notice = `${mod.name} requires ${formatMinRepLabel(c.minRep)} standing.`;
              redraw();
              return;
            }
            const prevNotice = ui.notice;
            drydockFitSlot(ctx, ui, { slotId: selSlot.id, moduleId: mod.id, hullId: row.id });
            ui.notice = prevNotice;
            refreshOutfitInPlace();
          },
          rowCls,
        );
        itemBtn.setAttribute?.('data-drydock-mod', mod.id);
        if (locked) itemBtn.setAttribute?.('aria-disabled', 'true');

        // Row 1: Name + Price (single crisp row, never wraps price)
        const top = h('div', 'drydock-mod-top', itemBtn);
        h('span', 'drydock-mod-name', top, mod.name);
        const priceText = isCurrent
          ? 'FITTED'
          : c.qty > 0
            ? `0 UU · Locker ×${c.qty}`
            : `${c.price} UU`;
        h('span', 'drydock-mod-price', top, priceText);

        // Row 2: Tier/Size/Faction tag + Stats
        const sub = h('div', 'drydock-mod-sub', itemBtn);
        const factionTag = Array.isArray(mod.factions) && mod.factions.length > 0
          ? ` · ${FACTIONS[mod.factions[0]]?.name ?? mod.factions[0]}`
          : '';
        h('span', 'drydock-mod-tag', sub, `T${mod.tier} ${mod.size}${factionTag}`);
        h('span', 'drydock-mod-meta', sub,
          `${moduleStatSummary(mod)} · ${mod.powerMW ?? 0} MW · ${mod.mass ?? 0} t`);

        if (locked) {
          h('div', 'drydock-lock-note', itemBtn, `LOCKED · Requires ${formatMinRepLabel(c.minRep)} · Current ${Math.round(rep)}`);
        } else if (wouldOverPower) {
          h('div', 'drydock-warn-note', itemBtn, `OVER POWER (${previewStats.usedMW}/${previewStats.reactorMW} MW)`);
        }

        const showPreview = () => {
          const previewDiff = diffShipFits(baseRowForDiff, { ...row, fit: previewFit });
          const txt = formatDiffSummary(previewDiff, mod.name);
          diffStrip.textContent = txt;
          diffStrip.title = txt;
        };
        const clearPreview = () => {
          diffStrip.textContent = idleDiffText;
          diffStrip.title = idleDiffText;
        };
        itemBtn.addEventListener?.('mouseenter', showPreview);
        itemBtn.addEventListener?.('focus', showPreview);
        itemBtn.addEventListener?.('mouseleave', clearPreview);
        itemBtn.addEventListener?.('blur', clearPreview);
      }
    }
    listWrap.scrollTop = savedScroll;

    // Batch Commit Cart (pinned at bottom of Right Pane)
    cartHost.textContent = '';
    const lockerTakeN = quote.fromLocker.reduce((n, x) => n + x.qty, 0);
    const buyN = quote.toBuy.reduce((n, x) => n + x.qty, 0);
    const displacedN = quote.toLocker.reduce((n, x) => n + x.qty, 0);
    h('div', 'drydock-cart-summary', cartHost,
      d.dirty
        ? `Draft: ${buyN} buy (${quote.totalCost} UU) · ${lockerTakeN} from Locker (0 UU) · ${displacedN} → Locker`
        : 'No uncommitted refit edits.');
    if (rep < BASIC_REFIT_MIN_REP) {
      h('div', 'drydock-danger-note', cartHost,
        `Standing ${Math.round(rep)} below ${BASIC_REFIT_MIN_REP} — yard module purchases refused (owned Locker swaps remain free).`);
    } else if (rep < 0) {
      h('div', 'drydock-warn-note', cartHost,
        `Hostile dock surcharge (+${Math.round(HOSTILE_REFIT_SURCHARGE * 100)}%) on basic T1–T2 modules (open down to standing ${BASIC_REFIT_MIN_REP}).`);
    }
    if (d.dirty && !quote.valid && quote.blockDetail) {
      h('div', 'drydock-danger-note', cartHost, quote.blockDetail);
    }
    const cartBtns = h('div', 'drydock-cart-btns', cartHost);
    const confirmBtn = btn(
      cartBtns,
      d.dirty ? `Confirm Refit (${quote.totalCost} UU)` : 'Confirm Refit',
      () => {
        drydockConfirmRefit(ctx, ui, { hullId: row.id });
        redraw();
      },
      'screen-btn screen-btn-warm drydock-confirm-btn',
    );
    confirmBtn.disabled = !d.dirty || !quote.valid;
    confirmBtn.setAttribute?.('data-drydock-confirm', 'true');

    const resetBtn = btn(
      cartBtns,
      'Reset Draft',
      () => {
        const prevNotice = ui.notice;
        discardDrydockDraft(ctx, ui);
        ui.notice = prevNotice;
        refreshOutfitInPlace();
      },
      'screen-btn drydock-reset-btn',
    );
    resetBtn.disabled = !d.dirty;
    resetBtn.setAttribute?.('data-drydock-reset', 'true');

    const chaffNeedsReload = row.id === mountedId && ctx.player
      && Number.isFinite(ctx.player.chaffMax) && ctx.player.chaffMax > 0
      && (Number.isFinite(ctx.player.chaffCharges) ? ctx.player.chaffCharges : 0) < ctx.player.chaffMax;
    if (ammoQuote.missingRounds > 0 || chaffNeedsReload) {
      const restockLabel = ammoQuote.missingRounds > 0
        ? `Restock All Ammo — ${ammoQuote.missingRounds} rds (${ammoQuote.totalCost} UU)`
        : 'Reload Chaff Countermeasures (0 UU)';
      const restockBtn = btn(
        cartHost,
        restockLabel,
        () => {
          drydockRestockAll(ctx, ui, { hullId: row.id });
          redraw();
        },
        'screen-btn drydock-restock-btn',
      );
      restockBtn.setAttribute?.('data-drydock-restock', 'true');
    }
  };

  function refreshOutfitInPlace() {
    const focusKey = captureWorkspaceFocus(root);
    const st = computeState();
    if (!st.d || !st.row) return;
    renderHullBar(st);
    renderLeftPane(st);
    bayHandle?.update?.({
      draftFit: st.draftFit,
      selectedSlotId: st.d.selectedSlotId,
      powerOk: st.stats.powerOk,
    });
    renderSelectedBanner(st);
    renderBudgets(st);
    renderPickerAndCart(st);

    const outfitTabBtn = findAttrNode(panel, 'data-drydock-tab', 'outfit');
    if (outfitTabBtn) {
      if (st.d.dirty) {
        outfitTabBtn.setAttribute?.('data-badge', 'DRAFT');
        outfitTabBtn.setAttribute?.('data-badge-tone', 'warn');
      } else {
        outfitTabBtn.removeAttribute?.('data-badge');
        outfitTabBtn.removeAttribute?.('data-badge-tone');
      }
    }
    restoreWorkspaceFocus(root, focusKey);
  }

  // Initial mount
  const initSt = computeState();
  renderHullBar(initSt);
  renderLeftPane(initSt);
  bayHandle = mountDrydockBay(bayHost, {
    ctx,
    row: initSt.row,
    draftFit: initSt.draftFit,
    selectedSlotId: initSt.d.selectedSlotId,
    powerOk: initSt.stats.powerOk,
    bayState: initSt.d.bay,
    onSelectSlot(slotId) {
      const curD = ensureDrydockState(ctx, ui);
      if (curD) curD.selectedSlotId = slotId;
      refreshOutfitInPlace();
    },
    onToggleMode() {
      redraw();
    },
  });
  renderSelectedBanner(initSt);
  renderBudgets(initSt);
  renderPickerAndCart(initSt);
}

// ---------- Tab 4: Magical Module Locker ----------

function renderLockerWorkspace(h, btn, panel, ctx, ui, redraw, switchTab) {
  const d = ensureDrydockState(ctx, ui);
  const activeRow = targetHullFor(ctx, ui);
  if (!d) return;

  h('div', 'screen-sub', panel, 'MAGICAL MODULE LOCKER — global dock storage');
  const locker = Array.isArray(ctx.world?.locker) ? ctx.world.locker : [];
  const hasYardBuyer = yardStockFor(dockFactionOf(ctx)).length > 0;
  const totalQty = locker.reduce((n, x) => n + (Number.isInteger(x?.qty) ? x.qty : 0), 0);

  const root = h('div', 'drydock-root drydock-locker-grid', panel);

  // Left/Main column: Spare modules in Magical Locker
  const spareCol = h('div', 'drydock-card', root);
  h('div', 'drydock-card-title', spareCol,
    `SPARE MODULES (${locker.length}/${LOCKER_CAP} types · ${totalQty} total · 0 UU transfers)`);

  // Category filter chips
  const filterRow = h('div', 'drydock-filter-row is-compact', spareCol);
  for (const lf of LOCKER_FILTERS) {
    const fb = btn(
      filterRow,
      lf.label,
      () => { d.lockerFilter = lf.id; redraw(); },
      d.lockerFilter === lf.id ? 'drydock-chip is-active' : 'drydock-chip',
    );
    fb.setAttribute?.('data-locker-filter', lf.id);
  }

  // Restock all ammo shortcut on Locker tab
  if (activeRow) {
    const ammoQ = computeAmmoRestockQuote(activeRow);
    const ammoBar = h('div', 'drydock-locker-ammo-bar', spareCol);
    if (ammoQ.missingRounds > 0) {
      const rb = btn(
        ammoBar,
        `Restock ${activeRow.name || activeRow.classKey} Ammo — ${ammoQ.missingRounds} rds (${ammoQ.totalCost} UU)`,
        () => {
          drydockRestockAll(ctx, ui, { hullId: activeRow.id });
          redraw();
        },
        'screen-btn screen-btn-warm',
      );
      rb.setAttribute?.('data-drydock-restock', 'true');
    } else {
      h('div', 'drydock-empty-note', ammoBar, `${activeRow.name || activeRow.classKey}: all weapon magazines full.`);
    }
  }

  const filteredLocker = locker.filter((entry) => {
    const mod = getModule(entry.id);
    if (!mod) return false;
    if (d.lockerFilter === 'all') return true;
    return mod.category === d.lockerFilter;
  });

  if (filteredLocker.length === 0) {
    h('div', 'drydock-empty-note', spareCol,
      locker.length === 0
        ? 'Locker is empty. Displaced modules from refits or pulled modules from parked hulls appear here.'
        : 'No spare modules match this filter.');
  } else {
    for (let i = 0; i < filteredLocker.length; i++) {
      const entry = filteredLocker[i];
      const mod = getModule(entry.id);
      if (!mod) continue;
      const resale = moduleResalePrice(mod.id) ?? 0;
      const rowEl = h('div', 'drydock-locker-row', spareCol);
      rowEl.setAttribute?.('data-locker-mod', mod.id);
      const info = h('div', 'drydock-locker-info', rowEl);
      h('div', 'drydock-mod-name', info, `${mod.name} ×${entry.qty} (T${mod.tier} ${mod.size})`);
      h('div', 'drydock-mod-meta', info, `${moduleStatSummary(mod)} · ${mod.powerMW ?? 0} MW · ${mod.mass ?? 0} t`);

      const acts = h('div', 'drydock-locker-acts', rowEl);
      if (activeRow && d.selectedSlotId && canFitModule(activeRow.classKey, d.selectedSlotId, mod.id)) {
        const eqBtn = btn(acts, 'Stage in Outfit (0 UU)', () => {
          drydockFitSlot(ctx, ui, { slotId: d.selectedSlotId, moduleId: mod.id, hullId: activeRow.id });
          switchTab('outfit');
        }, 'drydock-mini-btn');
        eqBtn.setAttribute?.('data-locker-equip', mod.id);
      }
      const sellBtn = btn(
        acts,
        hasYardBuyer ? `Sell 1 — ${resale} UU (60%)` : 'No yard buyer',
        () => {
          drydockSellModule(ctx, ui, { moduleId: mod.id, qty: 1 });
          redraw();
        },
        'drydock-mini-btn',
      );
      sellBtn.disabled = !hasYardBuyer;
      sellBtn.setAttribute?.('data-locker-sell', mod.id);
    }
  }

  // Right column: Parked hulls' fitted modules with 1-click "Pull to Locker"
  const parkedCol = h('div', 'drydock-card', root);
  h('div', 'drydock-card-title', parkedCol, 'INSTALLED ON PARKED HULLS (PULL TO LOCKER)');
  const hulls = Array.isArray(ctx.world?.hangar?.hulls) ? ctx.world.hangar.hulls : [];
  const mountedId = ctx.world?.hangar?.mountedId;
  const parked = hulls.filter((hr) => hr.id !== mountedId);

  if (parked.length === 0) {
    h('div', 'drydock-empty-note', parkedCol, 'No parked hulls in Hangar. Buy or capture additional hulls to share modules across your fleet.');
  } else {
    for (let pi = 0; pi < parked.length; pi++) {
      const pHull = parked[pi];
      const pLayout = getHullLayout(pHull.classKey);
      if (!pLayout || !pHull.fit) continue;
      const pBox = h('div', 'drydock-parked-hull', parkedCol);
      h('div', 'drydock-parked-title', pBox,
        `${pHull.name || pHull.classKey} (${pHull.classKey} · ${FACTIONS[pHull.faction]?.name || pHull.faction})`);
      let listed = 0;
      for (const slotId of pLayout.slotOrder) {
        const slot = pLayout.slots[slotId];
        if (slot.layer === 'core') continue;
        if (!Object.prototype.hasOwnProperty.call(pHull.fit, slotId)) continue;
        const modId = pHull.fit[slotId]?.mod;
        const mod = typeof modId === 'string' ? getModule(modId) : null;
        if (!mod) continue;
        listed++;
        const mRow = h('div', 'drydock-parked-mod', pBox);
        h('span', 'drydock-parked-mod-name', mRow, `${slot.label}: ${mod.name} (T${mod.tier} ${mod.size})`);
        const pullBtn = btn(mRow, 'Pull to Locker', () => {
          drydockPullModule(ctx, ui, { hullId: pHull.id, slotId });
          redraw();
        }, 'drydock-mini-btn');
        pullBtn.setAttribute?.('data-locker-pull-hull', pHull.id);
        pullBtn.setAttribute?.('data-locker-pull-slot', slotId);
      }
      if (listed === 0) {
        h('div', 'drydock-empty-note', pBox, 'Only stock core modules fitted.');
      }
    }
  }
}

/**
 * Main Drydock Tab 3/4 entry called by `station.js` when `ui.service === 'outfitting'`.
 * Renders the unified 4-tab bar, then either Tab 3 (Outfit & Placement + Quick Hull Work)
 * or Tab 4 (Magical Module Locker).
 */
export function renderOutfittingDesk(h, btn, panel, ctx, ui, redraw, { switchTab, renderQuickHullWork } = {}) {
  const d = ensureDrydockState(ctx, ui);
  const activeTab = d?.tab === 'locker' ? 'locker' : 'outfit';
  renderDrydockTabs(h, btn, panel, ctx, ui, activeTab, switchTab);

  if (activeTab === 'locker') {
    renderLockerWorkspace(h, btn, panel, ctx, ui, redraw, switchTab);
    return;
  }

  // Exact legacy sub-heading preserved for wave30/31/51j/64 compatibility
  h('div', 'screen-sub', panel, 'OUTFITTING — hull work & instruments');
  renderOutfitWorkspace(h, btn, panel, ctx, ui, redraw, switchTab);

  // Quick Hull Work (legacy keys 1–9) kept below the 3-pane bay for instant
  // keyboard access and 100% backward compatibility with existing tests.
  if (typeof renderQuickHullWork === 'function') {
    const quickWrap = h('div', 'drydock-quick-work', panel);
    h('div', 'drydock-quick-title', quickWrap, 'QUICK HULL WORK (KEYS 1–9)');
    renderQuickHullWork(quickWrap);
  }
}

/** Handle digits when on Tab 4 (Locker): 1-4 switch Drydock tabs directly. */
export function handleLockerDigit(n, switchTab) {
  if (n === 1) { switchTab('hangar'); return true; }
  if (n === 2) { switchTab('yard'); return true; }
  if (n === 3) { switchTab('outfit'); return true; }
  if (n === 4) { switchTab('locker'); return true; }
  return false;
}

export { formatHullSocketSummary };
