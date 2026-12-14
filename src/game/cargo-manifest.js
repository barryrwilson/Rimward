/**
 * Ship Hold / Manifest — pure cargo descriptions, provenance, unload guidance,
 * brig accounting, pod-scoop toast formatting, and player jettison/discard (#449).
 *
 * DOM-free, JSON-safe, prototype-safe. Reads/mutates existing ctx.cargo rows
 * only (zero new persisted WORLD_FIELDS, zero COMMODITIES schema mutations).
 * All survivor/release copy honors docs/Pod02TraffickingDesign.md §2.
 */

import { COMMODITIES, ECON, FACTIONS, SYSTEMS } from './state.js';
import { cargoSplit, splitLabel } from './consignment.js';
import {
  DATA_CRYSTAL,
  DATA_CUBE,
  DATA_LABELS,
  ARCHIVE_OWN_UU,
  ARCHIVE_RIVAL_UU,
  LAUNDER_UU,
  isDataCargo,
  isDataCommodity,
  isDataOriginFaction,
  isDataSource,
  dataCommodityLabel,
  sanitizeDataCargoRow,
  removeDataCargoUnits,
} from './data-trade.js';
import { prisonerFactions, prisonerHandoverRates } from './prisoners.js';
import { isSurvivorCargo, spawnJettisonedPod } from './pods.js';
import { applyFlightEnvelope, applyResolvedFitToPlayer } from './hangar.js';
import { NAME_MAX, requestAutosave, stripControlChars } from './save.js';

const RESERVED_IDS = new Set([
  '__proto__', 'prototype', 'constructor', 'toString', 'valueOf',
  'hasOwnProperty', '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
]);

const RESTRICTED_REP_GATE = -25;

function safeFactionKey(value) {
  if (typeof value !== 'string' || !value || RESERVED_IDS.has(value)) return '';
  return Object.hasOwn(FACTIONS, value) ? value : '';
}

function factionNameOf(key) {
  const clean = safeFactionKey(key);
  if (!clean) return 'Unknown faction';
  const name = FACTIONS[clean]?.name;
  return typeof name === 'string' && name ? name : clean;
}

function sanitizeUnitInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

function sanitizeNameLabel(value) {
  if (typeof value !== 'string' || !value) return '';
  return stripControlChars(value).trim().slice(0, NAME_MAX);
}

/**
 * Authored player-facing descriptions & baseline unload hints for all 12
 * COMMODITIES keys. Kept separate from COMMODITIES in state.js so existing
 * market/save contracts remain unchanged.
 */
export const COMMODITY_INFO = Object.freeze({
  provisions: Object.freeze({
    description: 'Staple rations, water seals, and galley stores hauled across every lane.',
    unload: 'Sell at any station Market (1). Fronted ferry lots settle on dock at the contract destination.',
  }),
  refinedMetals: Object.freeze({
    description: 'Smelted hull alloys and structural plate ready for yard or market counters.',
    unload: 'Sell at any station Market (1) or turn in for active recovery and trade contracts.',
  }),
  restrictedComponents: Object.freeze({
    description: 'Controlled Veridian Combine patent hardware — sealed cores, regulators, and licensed avionics.',
    unload: 'Bought openly at Veridian Spire, Gilded Chain, Red Ledger, and deep-rim Independent docks; on restricted docks sell via a fence favor in People (7) or once the locker opens (fear 40+ or Freehold standing below -25).',
  }),
  rawOre: Object.freeze({
    description: 'Unrefined mineral rock cut from asteroid belts; distinct from Living rock.',
    unload: 'Sell at any station Market (1) or deliver for mining contracts. Living ships will not eat Raw ore.',
  }),
  livingRock: Object.freeze({
    description: 'Metabolizing silicate-bio ore prized for living-ship nourishment and high-value trade.',
    unload: 'Sell at any station Market (1), or use in Feed & tend (4) to nourish a living ship.',
  }),
  slagIron: Object.freeze({
    description: 'Dense ferrous-belt ore cut from mid-grade industrial seams (Mk II+ mining head).',
    unload: 'Sell at any station Market (1) or deliver for active mining contracts.',
  }),
  brineIce: Object.freeze({
    description: 'Volatile cryo-mineral ice harvested from frontier belts (Mk II+ mining head).',
    unload: 'Sell at any station Market (1) or deliver for active mining contracts.',
  }),
  chromeSalt: Object.freeze({
    description: 'Refractory crystalline industrial salt sought by high-grade smelters (Mk II+ mining head).',
    unload: 'Sell at any station Market (1) or deliver for active mining contracts.',
  }),
  gildvein: Object.freeze({
    description: 'Precious metallic vein ore from deep frontier belts (Mk III+ mining head).',
    unload: 'Sell at any station Market (1) or deliver for active mining contracts.',
  }),
  emberglass: Object.freeze({
    description: 'Vitreous thermal-lode mineral cut from mid-rim and frontier seams (Mk III+ mining head).',
    unload: 'Sell at any station Market (1) or deliver for active mining contracts.',
  }),
  voidPlatinum: Object.freeze({
    description: 'High-mass noble metal extracted from deep-rim seams (Mk IV mining head).',
    unload: 'Sell at any station Market (1) or deliver for active mining contracts.',
  }),
  wakeglass: Object.freeze({
    description: 'Resonant grown mineral formed along ancient lane wakes (Mk IV mining head).',
    unload: 'Sell at any station Market (1) or deliver for active mining contracts.',
  }),
});

/**
 * Determine whether the current docked station allows trading restricted goods,
 * mirroring station.js lockerAllowed() without importing station.js.
 */
function dockRestrictedStatus(ctx, opts = {}) {
  const docked = opts.docked === true || ctx?.flags?.docked === true;
  if (!docked) return { docked: false, tradesOpenly: false, lockerOpen: false, dockFaction: '', sysId: '' };
  const sysId = typeof opts.systemId === 'string' && Object.hasOwn(SYSTEMS, opts.systemId)
    ? opts.systemId
    : (typeof ctx?.world?.currentSystem === 'string' && Object.hasOwn(SYSTEMS, ctx.world.currentSystem)
      ? ctx.world.currentSystem : '');
  const def = sysId ? SYSTEMS[sysId] : null;
  const dockFaction = typeof def?.faction === 'string' ? def.faction : '';
  const tradesOpenly = def?.tradesRestricted === true;
  const fear = Number.isFinite(ctx?.world?.fear) ? ctx.world.fear : 0;
  const freeholdRep = Number.isFinite(ctx?.world?.reputation?.freehold) ? ctx.world.reputation.freehold : 0;
  const fenceUnlocked = opts.fenceUnlocked === true || ctx?.station?.fenceUnlocked === true;
  const lockerOpen = typeof opts.lockerAllowed === 'boolean'
    ? opts.lockerAllowed
    : (tradesOpenly || fenceUnlocked || fear >= ECON.fear.tributeOpensAt || freeholdRep < RESTRICTED_REP_GATE);
  return { docked: true, tradesOpenly, lockerOpen, dockFaction, sysId };
}

function describeCommodityLegality(key, com, dockInfo) {
  const info = Object.hasOwn(COMMODITY_INFO, key) ? COMMODITY_INFO[key] : null;
  const description = info?.description || 'Standard freight commodity carried in the ship hold.';
  const baseUnload = info?.unload || 'Sell at any station Market (1).';
  if (com && com.legal) {
    return {
      legal: true,
      legalityLabel: dockInfo.docked ? 'Legal here' : 'Legal',
      legalityTone: 'legal',
      description,
      unload: baseUnload,
      requiresConfirm: dockInfo.docked,
    };
  }
  if (!dockInfo.docked) {
    return {
      legal: false,
      legalityLabel: 'Restricted hardware',
      legalityTone: 'restricted',
      description,
      unload: baseUnload,
      requiresConfirm: true,
    };
  }
  if (dockInfo.tradesOpenly) {
    return {
      legal: false,
      legalityLabel: 'Openly traded here',
      legalityTone: 'open',
      description,
      unload: 'Traded openly at this dock’s Market (1) — no locker required.',
      requiresConfirm: true,
    };
  }
  if (dockInfo.lockerOpen) {
    return {
      legal: false,
      legalityLabel: 'Restricted · locker open',
      legalityTone: 'open',
      description,
      unload: 'Restricted hardware, but the locker is open here — sell in Market (1).',
      requiresConfirm: true,
    };
  }
  return {
    legal: false,
    legalityLabel: 'Restricted · locker closed',
    legalityTone: 'restricted',
    description,
    unload: 'Locker closed here — sell openly at Veridian Spire, Gilded Chain, Red Ledger, or deep-rim Independent docks, or unlock via a fence in People (7), fear 40+, or Freehold standing below -25.',
    requiresConfirm: true,
  };
}

function describeSurvivorGuidance(faction, factionName, source, dockInfo, isEmployerDock) {
  const isUnknowables = faction === 'unknowables';
  const isGilded = faction === 'gilded';
  const isHomeDock = dockInfo.docked && dockInfo.dockFaction === faction && faction !== '';
  const isGildedDock = dockInfo.docked && dockInfo.dockFaction === 'gilded';

  if (isUnknowables) {
    return {
      description: source === 'playerKill'
        ? 'Recovered crew from an Unknowables hull after your engagement.'
        : 'Recovered crew from a distressed Unknowables hull.',
      guidance: isHomeDock
        ? 'Return at this dock under People (7) for standing. The Gilded Chain transfer desk does not accept Unknowables.'
        : 'Return to an Unknowables dock under People (7) for standing. The Gilded Chain transfer desk does not accept Unknowables.',
      isHomeDock,
      isEmployerDock: false,
      isGildedDock,
    };
  }

  if (isGilded) {
    if (source === 'playerKill') {
      const parts = [];
      if (isEmployerDock) {
        parts.push('Hand over as hunt prisoners at this dock under People (7) for UU and standing.');
      }
      if (isHomeDock) {
        parts.push(`Return at this dock under People (7) for +1 standing with ${factionName}. The transfer desk does not accept Chain citizens.`);
      } else {
        parts.push(`Return to a ${factionName} dock (7 — People) for +1 standing. The transfer desk does not accept Chain citizens.`);
      }
      return {
        description: 'Captured Chain crew recovered from your kill — eligible for Chain return or hunt prisoner handover (not accepted at the transfer desk).',
        guidance: parts.join(' '),
        isHomeDock,
        isEmployerDock,
        isGildedDock,
      };
    }
    return {
      description: 'Recovered Gilded Chain survivor awaiting safe berth.',
      guidance: isHomeDock
        ? `Return at this dock under People (7) for +4 standing with ${factionName}. The transfer desk does not accept Chain citizens.`
        : `Return to a ${factionName} dock (7 — People) for +4 standing. The transfer desk does not accept Chain citizens.`,
      isHomeDock,
      isEmployerDock: false,
      isGildedDock,
    };
  }

  if (source === 'playerKill') {
    const parts = [];
    if (isEmployerDock) {
      parts.push('Hand over as hunt prisoners at this dock under People (7) for UU and standing.');
    }
    if (isHomeDock) {
      parts.push(`Return at this dock under People (7) for +1 standing with ${factionName}.`);
    }
    if (isGildedDock) {
      parts.push('Transfer at the Chain’s transfer desk under People (7).');
    }
    if (parts.length === 0) {
      parts.push(
        `Return to a ${factionName} dock (7 — People) for +1 standing, hand over at the local hunt employer dock (7 — People) if a hunt quarry, or transfer at a Gilded Chain dock’s People (7) transfer desk.`
      );
    } else if (!isHomeDock && !isGildedDock) {
      parts.push(`Or return to a ${factionName} dock (7 — People), or transfer at a Gilded Chain dock’s People (7) transfer desk.`);
    }
    return {
      description: 'Captured crew recovered from your kill — eligible for hunt prisoner handover, faction return, or Chain transfer.',
      guidance: parts.join(' '),
      isHomeDock,
      isEmployerDock,
      isGildedDock,
    };
  }

  const parts = [];
  if (isHomeDock) {
    parts.push(`Return at this dock under People (7) for +4 standing with ${factionName}.`);
  }
  if (isGildedDock) {
    parts.push('Transfer at the Chain’s transfer desk under People (7).');
  }
  if (parts.length === 0) {
    parts.push(
      `Return to a ${factionName} dock (7 — People) for +4 standing, or transfer at a Gilded Chain dock’s People (7) transfer desk.`
    );
  }
  return {
    description: 'Recovered survivor from a broken or distressed hull awaiting safe berth.',
    guidance: parts.join(' '),
    isHomeDock,
    isEmployerDock: false,
    isGildedDock,
  };
}

function describeDataLot(commodity, source, originFaction, dockInfo) {
  const isCube = commodity === DATA_CUBE;
  const originName = factionNameOf(originFaction);
  const legal = source === 'legal';
  const description = isCube
    ? 'Encoded Assembly archive lattice carrying sealed telemetry and historical records.'
    : 'Resonant Unknowables archive crystal storing deep-lane memory.';

  let guidance = '';
  if (legal) {
    if (isCube && originFaction === 'assembly') {
      guidance = dockInfo.docked && dockInfo.dockFaction === 'assembly'
        ? `File at this dock’s Archive desk in Market (1) for ${ARCHIVE_OWN_UU} UU, or at an Unknowables Archive desk for ${ARCHIVE_RIVAL_UU} UU.`
        : `File at an Assembly dock Archive desk in Market (1) for ${ARCHIVE_OWN_UU} UU, or at an Unknowables Archive desk for ${ARCHIVE_RIVAL_UU} UU.`;
    } else if (commodity === DATA_CRYSTAL && originFaction === 'unknowables') {
      guidance = dockInfo.docked && dockInfo.dockFaction === 'unknowables'
        ? `File at this dock’s Archive desk in Market (1) for ${ARCHIVE_OWN_UU} UU, or at an Assembly Archive desk for ${ARCHIVE_RIVAL_UU} UU.`
        : `File at an Unknowables dock Archive desk in Market (1) for ${ARCHIVE_OWN_UU} UU, or at an Assembly Archive desk for ${ARCHIVE_RIVAL_UU} UU.`;
    } else {
      guidance = 'File at an Assembly or Unknowables Archive desk in Market (1).';
    }
  } else {
    const rivalArchive = originFaction === 'assembly' ? 'an Unknowables' : 'an Assembly';
    const fixerHere = dockInfo.docked && (dockInfo.sysId === 'veridian' || dockInfo.sysId === 'redmarch');
    const fixerText = fixerHere
      ? `visit the Fixer at this dock under People (7) (${LAUNDER_UU} UU) to mark the lot legal for ${originName}’s Archive`
      : `visit a Fixer at Veridian Spire or Ledger Anchorage under People (7) (${LAUNDER_UU} UU) to mark the lot legal for ${originName}’s Archive`;
    guidance = `Captured filing (${originName}): ${originName}’s Archive refuses it until you ${fixerText}, or file it directly at ${rivalArchive} Archive desk in Market (1) for ${ARCHIVE_RIVAL_UU} UU.`;
  }

  return {
    name: dataCommodityLabel(commodity) || (isCube ? 'Data cube' : 'Data crystal'),
    originName,
    statusLabel: legal ? 'Legal' : 'Captured',
    legal,
    description,
    guidance,
  };
}

/**
 * Build a complete, sanitized, text-safe view model of the ship's hold for
 * both the in-flight overlay and the docked Hold / Manifest pane.
 */
export function buildHoldManifest(ctx, opts = {}) {
  const cargo = Array.isArray(ctx?.cargo) ? ctx.cargo : [];
  const cargoCapacity = Number.isFinite(ctx?.cargoCapacity) && ctx.cargoCapacity >= 0
    ? Math.floor(ctx.cargoCapacity) : 0;
  const brigRates = prisonerHandoverRates(ctx);
  const brigCapacity = Number.isFinite(brigRates?.brigCapacity) && brigRates.brigCapacity > 0
    ? Math.floor(brigRates.brigCapacity) : 0;
  const dockInfo = dockRestrictedStatus(ctx, opts);
  const employerFactions = dockInfo.docked && dockInfo.sysId
    ? prisonerFactions(ctx, dockInfo.sysId)
    : new Set();

  const commodityTotals = new Map();
  const survivorGroups = new Map();
  const dataGroups = new Map();

  let totalUnits = 0;
  let prisonersTotal = 0;
  let nonPrisonerUnits = 0;

  for (let i = 0; i < cargo.length; i++) {
    const row = cargo[i];
    if (!row || typeof row !== 'object') continue;
    const units = sanitizeUnitInt(row.units);
    if (units < 1) continue;

    if (isSurvivorCargo(row)) {
      const faction = safeFactionKey(row.faction);
      const source = row.source === 'playerKill' ? 'playerKill' : 'other';
      const key = `${faction || 'unknown'}:${source}`;
      let group = survivorGroups.get(key);
      if (!group) {
        group = {
          key,
          faction,
          factionName: factionNameOf(faction),
          source,
          units: 0,
          names: [],
        };
        survivorGroups.set(key, group);
      }
      group.units += units;
      const cleanName = sanitizeNameLabel(row.name);
      if (cleanName && !group.names.includes(cleanName) && group.names.length < 4) {
        group.names.push(cleanName);
      }
      totalUnits += units;
      if (source === 'playerKill') prisonersTotal += units;
      else nonPrisonerUnits += units;
      continue;
    }

    if (isDataCargo(row)) {
      const clean = sanitizeDataCargoRow(row);
      if (!clean) continue;
      const key = `${clean.commodity}:${clean.source}:${clean.originFaction}`;
      let group = dataGroups.get(key);
      if (!group) {
        group = {
          key,
          commodity: clean.commodity,
          source: clean.source,
          originFaction: clean.originFaction,
          units: 0,
        };
        dataGroups.set(key, group);
      }
      group.units += clean.units;
      totalUnits += clean.units;
      nonPrisonerUnits += clean.units;
      continue;
    }

    if (typeof row.commodity === 'string' && Object.hasOwn(COMMODITIES, row.commodity)
      && COMMODITIES[row.commodity] && typeof COMMODITIES[row.commodity] === 'object') {
      commodityTotals.set(row.commodity, (commodityTotals.get(row.commodity) || 0) + units);
      totalUnits += units;
      nonPrisonerUnits += units;
    }
  }

  const prisonersInBrig = Math.min(prisonersTotal, brigCapacity);
  const prisonersInGeneral = Math.max(0, prisonersTotal - brigCapacity);
  const generalUsed = nonPrisonerUnits + prisonersInGeneral;

  let consignedTotal = 0;
  const commodities = [];
  for (const [commodity, units] of commodityTotals.entries()) {
    const com = COMMODITIES[commodity];
    if (!com || typeof com !== 'object') continue;
    const split = cargoSplit(ctx, commodity, units);
    consignedTotal += split.consigned;
    const leg = describeCommodityLegality(commodity, com, dockInfo);
    commodities.push({
      kind: 'commodity',
      key: `commodity:${commodity}`,
      commodity,
      name: typeof com.name === 'string' && com.name ? com.name : commodity,
      units: split.held,
      owned: split.owned,
      consigned: split.consigned,
      splitText: split.consigned > 0 ? splitLabel(split) : '',
      legal: leg.legal,
      legalityLabel: leg.legalityLabel,
      legalityTone: leg.legalityTone,
      description: leg.description,
      unload: leg.unload,
      requiresConfirm: leg.requiresConfirm,
    });
  }

  // Distribute brig occupancy cleanly across playerKill survivor groups in order.
  let brigRemaining = brigCapacity;
  const survivors = [];
  for (const group of survivorGroups.values()) {
    let inBrig = 0;
    let inGeneral = group.units;
    if (group.source === 'playerKill' && brigRemaining > 0) {
      inBrig = Math.min(group.units, brigRemaining);
      brigRemaining -= inBrig;
      inGeneral = group.units - inBrig;
    }
    const isEmployerDock = group.source === 'playerKill' && employerFactions.has(group.faction);
    const info = describeSurvivorGuidance(group.faction, group.factionName, group.source, dockInfo, isEmployerDock);
    survivors.push({
      kind: 'survivor',
      key: `survivor:${group.key}`,
      faction: group.faction,
      factionName: group.factionName,
      source: group.source,
      statusLabel: group.source === 'playerKill'
        ? 'Captured crew / hunt prisoner'
        : 'Rescued survivor',
      units: group.units,
      names: group.names,
      inBrig,
      inGeneral,
      brigCapacity,
      description: info.description,
      guidance: info.guidance,
      isHomeDock: info.isHomeDock,
      isEmployerDock: info.isEmployerDock,
      isGildedDock: info.isGildedDock,
      requiresConfirm: true,
    });
  }

  const dataLots = [];
  for (const group of dataGroups.values()) {
    const info = describeDataLot(group.commodity, group.source, group.originFaction, dockInfo);
    dataLots.push({
      kind: 'data',
      key: `data:${group.key}`,
      commodity: group.commodity,
      name: info.name,
      source: group.source,
      statusLabel: info.statusLabel,
      legal: info.legal,
      originFaction: group.originFaction,
      originName: info.originName,
      units: group.units,
      description: info.description,
      guidance: info.guidance,
      requiresConfirm: true,
    });
  }

  return {
    docked: dockInfo.docked,
    totalUnits,
    generalUsed,
    cargoCapacity,
    brigCapacity,
    prisonersTotal,
    prisonersInBrig,
    prisonersInGeneral,
    consignedTotal,
    empty: commodities.length === 0 && survivors.length === 0 && dataLots.length === 0,
    commodities,
    survivors,
    dataLots,
  };
}

/**
 * Market `YOUR HOLD:` non-commodity reconciliation segments (#449).
 * Returns [] when no survivors or archive data lots are aboard so #373 Market
 * summary strings remain byte-identical for pure commodity holds.
 */
export function nonMarketHoldSummaryParts(ctx, opts = {}) {
  const manifest = buildHoldManifest(ctx, opts);
  const parts = [];
  let survivorUnits = 0;
  for (let i = 0; i < manifest.survivors.length; i++) {
    survivorUnits += manifest.survivors[i].units;
  }
  if (survivorUnits > 0) {
    parts.push({
      key: null,
      text: `People aboard ×${survivorUnits} — see People (7)`,
    });
  }
  let dataUnits = 0;
  for (let i = 0; i < manifest.dataLots.length; i++) {
    dataUnits += manifest.dataLots[i].units;
  }
  if (dataUnits > 0) {
    const dockInfo = dockRestrictedStatus(ctx, opts);
    const archiveHere = dockInfo.docked
      && (dockInfo.dockFaction === 'assembly' || dockInfo.dockFaction === 'unknowables');
    const fixerHere = dockInfo.docked
      && (dockInfo.sysId === 'veridian' || dockInfo.sysId === 'redmarch');
    const pointer = archiveHere
      ? 'file at Archive desk below'
      : fixerHere
        ? 'Fixer in People (7) or Archive docks'
        : 'file at Assembly or Unknowables Archive';
    parts.push({
      key: null,
      text: `Archive data ×${dataUnits} — ${pointer}`,
    });
  }
  return parts;
}

/** Fast change-detection signature for live manifest redraw while open. */
export function manifestSignature(ctx) {
  const cargo = Array.isArray(ctx?.cargo) ? ctx.cargo : [];
  const cap = Number.isFinite(ctx?.cargoCapacity) ? Math.floor(ctx.cargoCapacity) : 0;
  const brig = prisonerHandoverRates(ctx).brigCapacity || 0;
  const docked = ctx?.flags?.docked === true ? '1' : '0';
  const sys = typeof ctx?.world?.currentSystem === 'string' ? ctx.world.currentSystem : '';
  const parts = [docked, sys, String(cap), String(brig)];
  for (let i = 0; i < cargo.length; i++) {
    const r = cargo[i];
    if (!r || typeof r !== 'object') continue;
    parts.push(`${r.commodity || ''}:${r.units || 0}:${r.faction || ''}:${r.source || ''}:${r.originFaction || ''}:${r.name || ''}`);
  }
  return parts.join('|');
}

function refreshFlightEnvelopeAfterCargoChange(ctx) {
  try {
    const resolved = applyResolvedFitToPlayer(ctx);
    if (ctx?.player?.classKey) {
      applyFlightEnvelope(ctx, ctx.player.classKey, resolved);
    }
  } catch {
    /* keep cargo mutation safe even in minimal headless fixtures */
  }
}

function removeCommodityRows(cargo, commodity, qty) {
  let left = qty;
  let removed = 0;
  for (let i = 0; i < cargo.length && left > 0; i++) {
    const row = cargo[i];
    if (!row || isSurvivorCargo(row) || isDataCargo(row) || row.commodity !== commodity) continue;
    const have = sanitizeUnitInt(row.units);
    if (have < 1) {
      cargo.splice(i, 1);
      i -= 1;
      continue;
    }
    const take = Math.min(have, left);
    row.units = have - take;
    left -= take;
    removed += take;
    if (row.units <= 0) {
      cargo.splice(i, 1);
      i -= 1;
    }
  }
  return removed;
}

function removeSurvivorRows(cargo, faction, source, qty) {
  let left = qty;
  let removed = 0;
  let firstName = '';
  for (let i = 0; i < cargo.length && left > 0; i++) {
    const row = cargo[i];
    if (!isSurvivorCargo(row)) continue;
    const rowFaction = safeFactionKey(row.faction);
    const rowSource = row.source === 'playerKill' ? 'playerKill' : 'other';
    if (rowFaction !== faction || rowSource !== source) continue;
    const have = sanitizeUnitInt(row.units);
    if (have < 1) {
      cargo.splice(i, 1);
      i -= 1;
      continue;
    }
    if (!firstName) firstName = sanitizeNameLabel(row.name);
    const take = Math.min(have, left);
    row.units = have - take;
    left -= take;
    removed += take;
    if (row.units <= 0) {
      cargo.splice(i, 1);
      i -= 1;
    }
  }
  return { removed, name: firstName };
}

/**
 * Execute a player-initiated cargo jettison (in flight) or discard (at dock).
 *
 * Guardrails (#449):
 * - Fronted ferry consignment units (#177) are never jettisoned (`owned` only).
 * - In flight: spawns a drifting pod with `JETTISON_SCOOP_COOLDOWN` anti-re-scoop.
 * - At dock: clears cargo and triggers `requestAutosave(ctx)`.
 * - Always refreshes the live cargo-mass flight envelope immediately.
 */
export function jettisonManifestItem(ctx, spec) {
  if (!ctx || !Array.isArray(ctx.cargo) || !spec || typeof spec !== 'object') {
    return { ok: false, token: 'bad-args', removed: 0, pod: null, notice: 'Nothing to jettison.' };
  }
  const docked = ctx.flags?.docked === true;
  const kind = spec.kind;

  if (kind === 'commodity') {
    const commodity = typeof spec.commodity === 'string' ? spec.commodity : '';
    if (!commodity || !Object.hasOwn(COMMODITIES, commodity)) {
      return { ok: false, token: 'bad-args', removed: 0, pod: null, notice: 'Unknown cargo item.' };
    }
    const split = cargoSplit(ctx, commodity);
    if (split.held < 1) {
      return { ok: false, token: 'hold', removed: 0, pod: null, notice: 'That cargo is no longer in the hold.' };
    }
    if (split.owned < 1) {
      return {
        ok: false,
        token: 'consigned',
        removed: 0,
        pod: null,
        notice: commodity === 'refinedMetals'
          ? 'Consigned recovery salvage cannot be jettisoned.'
          : 'Consigned ferry cargo cannot be jettisoned.',
      };
    }
    const want = spec.all === true ? split.owned : sanitizeUnitInt(spec.qty);
    const qty = Math.max(1, Math.min(split.owned, want > 0 ? want : 1));
    const removed = removeCommodityRows(ctx.cargo, commodity, qty);
    if (removed < 1) {
      return { ok: false, token: 'hold', removed: 0, pod: null, notice: 'That cargo is no longer in the hold.' };
    }
    try { ctx.stationDesk?.noteCargoRemoved?.(commodity, removed); } catch { /* arrival tracking optional */ }
    const pod = docked ? null : spawnJettisonedPod(ctx, { commodity, units: removed });
    refreshFlightEnvelopeAfterCargoChange(ctx);
    if (docked) requestAutosave(ctx);
    const label = COMMODITIES[commodity].name || commodity;
    const notice = docked
      ? `Discarded ${removed} ${label} at berth.`
      : `Jettisoned ${removed} ${label}.`;
    return { ok: true, token: '', removed, pod, notice };
  }

  if (kind === 'survivor') {
    const faction = safeFactionKey(spec.faction);
    const source = spec.source === 'playerKill' ? 'playerKill' : 'other';
    if (!faction) {
      return { ok: false, token: 'bad-args', removed: 0, pod: null, notice: 'They are no longer in the hold.' };
    }
    let available = 0;
    for (let i = 0; i < ctx.cargo.length; i++) {
      const r = ctx.cargo[i];
      if (!isSurvivorCargo(r)) continue;
      if (safeFactionKey(r.faction) === faction && (r.source === 'playerKill' ? 'playerKill' : 'other') === source) {
        available += sanitizeUnitInt(r.units);
      }
    }
    if (available < 1) {
      return { ok: false, token: 'hold', removed: 0, pod: null, notice: 'They are no longer in the hold.' };
    }
    const want = spec.all === true ? available : sanitizeUnitInt(spec.qty);
    const qty = Math.max(1, Math.min(available, want > 0 ? want : available));
    const { removed, name } = removeSurvivorRows(ctx.cargo, faction, source, qty);
    if (removed < 1) {
      return { ok: false, token: 'hold', removed: 0, pod: null, notice: 'They are no longer in the hold.' };
    }
    const podRow = { commodity: 'survivor', units: removed, faction, source };
    if (name) podRow.name = name;
    const pod = docked ? null : spawnJettisonedPod(ctx, podRow);
    refreshFlightEnvelopeAfterCargoChange(ctx);
    if (docked) requestAutosave(ctx);
    const facName = factionNameOf(faction);
    const notice = docked
      ? `Released ${removed} ${facName} from the hold at berth.`
      : `Released ${removed} ${facName} in an intact escape pod.`;
    return { ok: true, token: '', removed, pod, notice };
  }

  if (kind === 'data') {
    const commodity = typeof spec.commodity === 'string' ? spec.commodity : '';
    const source = isDataSource(spec.source) ? spec.source : '';
    const originFaction = isDataOriginFaction(spec.originFaction) ? spec.originFaction : '';
    if (!isDataCommodity(commodity) || !source || !originFaction) {
      return { ok: false, token: 'bad-args', removed: 0, pod: null, notice: 'The filing is no longer in the hold.' };
    }
    let available = 0;
    for (let i = 0; i < ctx.cargo.length; i++) {
      const clean = sanitizeDataCargoRow(ctx.cargo[i]);
      if (!clean) continue;
      if (clean.commodity === commodity && clean.source === source && clean.originFaction === originFaction) {
        available += clean.units;
      }
    }
    if (available < 1) {
      return { ok: false, token: 'hold', removed: 0, pod: null, notice: 'The filing is no longer in the hold.' };
    }
    const want = spec.all === true ? available : sanitizeUnitInt(spec.qty);
    const qty = Math.max(1, Math.min(available, want > 0 ? want : available));
    const ok = removeDataCargoUnits(ctx.cargo, { commodity, source, originFaction }, qty);
    if (!ok) {
      return { ok: false, token: 'hold', removed: 0, pod: null, notice: 'The filing is no longer in the hold.' };
    }
    const pod = docked ? null : spawnJettisonedPod(ctx, { commodity, units: qty, source, originFaction });
    refreshFlightEnvelopeAfterCargoChange(ctx);
    if (docked) requestAutosave(ctx);
    const label = dataCommodityLabel(commodity) || commodity;
    const notice = docked
      ? `Discarded ${qty} ${label} at berth.`
      : `Jettisoned ${qty} ${label}.`;
    return { ok: true, token: '', removed: qty, pod, notice };
  }

  return { ok: false, token: 'bad-args', removed: 0, pod: null, notice: 'Nothing to jettison.' };
}

/**
 * Informative HUD toast text for `podCollected` (#449).
 * Names what was secured instead of always emitting generic "Cargo secured."
 */
export function formatPodCollectedToast(e) {
  if (!e || typeof e !== 'object') return { text: '■ Cargo secured.', cls: 'good' };
  const contents = Array.isArray(e.pod?.contents) ? e.pod.contents : [];
  const rawUnits = sanitizeUnitInt(e.units);
  let commodity = typeof e.commodity === 'string' ? e.commodity : '';
  if (!commodity && contents.length > 0) {
    for (let i = 0; i < contents.length; i++) {
      const k = contents[i]?.commodity;
      if (k === 'survivor') { commodity = 'survivor'; break; }
      if (!commodity && typeof k === 'string' && (Object.hasOwn(COMMODITIES, k) || isDataCommodity(k))) {
        commodity = k;
      }
    }
  }

  if (commodity === 'survivor') {
    const row = contents.find((c) => c && c.commodity === 'survivor');
    const facKey = safeFactionKey(row?.faction);
    const facSuffix = facKey ? ` (${factionNameOf(facKey)})` : '';
    const isKill = row?.source === 'playerKill';
    const n = rawUnits > 0 ? rawUnits : sanitizeUnitInt(row?.units) || 1;
    if (isKill) {
      const text = n === 1
        ? `■ Captured crew aboard${facSuffix}.`
        : `■ ${n} captured crew aboard${facSuffix}.`;
      return { text, cls: 'good' };
    }
    const text = n === 1
      ? `■ Survivor aboard${facSuffix}.`
      : `■ ${n} survivors aboard${facSuffix}.`;
    return { text, cls: 'good' };
  }

  if (isDataCommodity(commodity)) {
    const label = DATA_LABELS[commodity] || 'Archive data';
    const row = contents.find((c) => c && c.commodity === commodity);
    const n = rawUnits > 0 ? rawUnits : sanitizeUnitInt(row?.units) || 1;
    const suffix = n > 1 ? ` ×${n}` : '';
    return { text: `■ ${label}${suffix} secured.`, cls: 'good' };
  }

  if (commodity && Object.hasOwn(COMMODITIES, commodity)) {
    const name = COMMODITIES[commodity].name || commodity;
    const distinctKeys = new Set();
    for (let i = 0; i < contents.length; i++) {
      const k = contents[i]?.commodity;
      if (typeof k === 'string' && k) distinctKeys.add(k);
    }
    const extra = distinctKeys.size > 1 ? ' + more' : '';
    const qtySuffix = rawUnits > 0 && distinctKeys.size <= 1 ? ` ×${rawUnits}` : '';
    return { text: `■ ${name}${qtySuffix}${extra} secured.`, cls: 'good' };
  }

  return { text: '■ Cargo secured.', cls: 'good' };
}
