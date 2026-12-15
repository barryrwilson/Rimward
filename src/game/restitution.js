import { SYSTEMS, FACTIONS } from './state.js';
import { standingRead } from './data-trade.js';
import { applyAbominationStanding } from './hangar.js';
import { JUMP_REFUSE_STANDING, JUMP_REFUSE_SKIP } from './jump.js';

export const RESTITUTION_UU = 1200;

/**
 * Brokered restitution cost at another dock for a gate-locked faction
 * (standing < JUMP_REFUSE_STANDING, Issue #504). Keeps local dock restitution
 * (RESTITUTION_UU = 1200) strictly cheaper while preventing permanent lockout.
 */
export const REMOTE_RESTITUTION_UU = 1500;

export function offendedFaction(systemId) {
  if (typeof systemId !== 'string' || !Object.hasOwn(SYSTEMS, systemId)) return null;
  const key = SYSTEMS[systemId].faction;
  if (typeof key !== 'string' || !Object.hasOwn(FACTIONS, key)) return null;
  return key;
}

export function restitutionStanding(ctx, systemId) {
  const faction = offendedFaction(systemId);
  if (!faction) return 0;
  return standingRead(ctx?.world?.reputation, faction);
}

function finiteCredits(ctx) {
  const n = ctx?.world?.credits;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

export function restitutionOffered(ctx, systemId) {
  if (!ctx?.flags?.docked) return false;
  const faction = offendedFaction(systemId);
  if (!faction) return false;
  if (standingRead(ctx.world?.reputation, faction) >= 0) return false;
  return finiteCredits(ctx) >= RESTITUTION_UU;
}

export function restitutionShort(ctx, systemId) {
  if (!ctx?.flags?.docked) return false;
  const faction = offendedFaction(systemId);
  if (!faction) return false;
  if (standingRead(ctx.world?.reputation, faction) >= 0) return false;
  return finiteCredits(ctx) < RESTITUTION_UU;
}

/**
 * Pay RESTITUTION_UU at the offended dock. Sets that FACTIONS key to 0 if it
 * was negative, then reapplies the graft Beautiful cap.
 */
export function applyRestitution(ctx, systemId) {
  if (!ctx?.flags?.docked) return { ok: false, reason: 'dock' };
  const faction = offendedFaction(systemId);
  if (!faction) return { ok: false, reason: 'faction' };
  if (ctx.world.currentSystem !== systemId) return { ok: false, reason: 'dock' };
  const world = ctx.world;
  if (!world) return { ok: false, reason: 'dock' };
  let bag = world.reputation;
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) {
    bag = {};
    world.reputation = bag;
  }
  const cur = standingRead(bag, faction);
  if (cur >= 0) return { ok: false, reason: 'standing' };
  const credits = finiteCredits(ctx);
  if (credits < RESTITUTION_UU) return { ok: false, reason: 'short' };
  world.credits = credits - RESTITUTION_UU;
  bag[faction] = 0;
  applyAbominationStanding(ctx);
  const line = `Restitution posted — ${RESTITUTION_UU} UU. Standing with the dock flag returns to 0.`;
  if (typeof ctx.emit === 'function') ctx.emit('commLine', { text: line });
  return { ok: true, faction, line };
}

/** True when `systemId` is a docked non-Unknowables station that can wire brokered restitution. */
export function isBrokerDock(systemId) {
  if (typeof systemId !== 'string' || !Object.hasOwn(SYSTEMS, systemId)) return false;
  const def = SYSTEMS[systemId];
  if (!def || def.station == null) return false;
  const fac = def.faction;
  if (typeof fac !== 'string' || !Object.hasOwn(FACTIONS, fac)) return false;
  if (fac === 'unknowables') return false;
  return true;
}

/**
 * True when `faction` currently enforces inbound gate lockout (`standing < -25`
 * and not in `JUMP_REFUSE_SKIP`), matching `destJumpRefused` in `jump.js`.
 */
export function isGateLockedFaction(faction, reputation) {
  if (typeof faction !== 'string' || !Object.hasOwn(FACTIONS, faction)) return false;
  if (JUMP_REFUSE_SKIP.has(faction)) return false;
  return standingRead(reputation, faction) < JUMP_REFUSE_STANDING;
}

/**
 * Ordered list of OTHER lockable factions currently gate-locked (`< -25`) that
 * can be cleared via brokered restitution while docked at `systemId`.
 */
export function remoteRestitutionFactions(ctx, systemId) {
  if (!ctx?.flags?.docked) return [];
  if (!isBrokerDock(systemId)) return [];
  const dockFac = offendedFaction(systemId);
  const rep = ctx.world?.reputation;
  const out = [];
  const keys = Object.keys(FACTIONS);
  for (let i = 0; i < keys.length; i++) {
    const fac = keys[i];
    if (fac === dockFac) continue;
    if (isGateLockedFaction(fac, rep)) out.push(fac);
  }
  return out;
}

export function remoteRestitutionOffered(ctx, systemId, targetFaction) {
  if (!ctx?.flags?.docked) return false;
  if (!isBrokerDock(systemId)) return false;
  if (typeof targetFaction !== 'string' || !Object.hasOwn(FACTIONS, targetFaction)) return false;
  if (targetFaction === offendedFaction(systemId)) return false;
  if (!isGateLockedFaction(targetFaction, ctx.world?.reputation)) return false;
  return finiteCredits(ctx) >= REMOTE_RESTITUTION_UU;
}

export function remoteRestitutionShort(ctx, systemId, targetFaction) {
  if (!ctx?.flags?.docked) return false;
  if (!isBrokerDock(systemId)) return false;
  if (typeof targetFaction !== 'string' || !Object.hasOwn(FACTIONS, targetFaction)) return false;
  if (targetFaction === offendedFaction(systemId)) return false;
  if (!isGateLockedFaction(targetFaction, ctx.world?.reputation)) return false;
  return finiteCredits(ctx) < REMOTE_RESTITUTION_UU;
}

/**
 * Pay REMOTE_RESTITUTION_UU at a non-Unknowables dock to clear another
 * faction's inbound gate lockout (`standing < -25`). Sets that FACTIONS key to
 * 0, then reapplies the Beautiful graft cap (`-10`, which still clears `< -25`
 * gate refusal).
 */
export function applyRemoteRestitution(ctx, systemId, targetFaction) {
  if (!ctx?.flags?.docked) return { ok: false, reason: 'dock' };
  if (!isBrokerDock(systemId)) return { ok: false, reason: 'dock' };
  const world = ctx.world;
  if (!world || world.currentSystem !== systemId) return { ok: false, reason: 'dock' };
  if (typeof targetFaction !== 'string' || !Object.hasOwn(FACTIONS, targetFaction)) {
    return { ok: false, reason: 'faction' };
  }
  if (targetFaction === offendedFaction(systemId)) {
    return { ok: false, reason: 'local' };
  }
  if (JUMP_REFUSE_SKIP.has(targetFaction)) {
    return { ok: false, reason: 'standing' };
  }
  let bag = world.reputation;
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) {
    bag = {};
    world.reputation = bag;
  }
  const cur = standingRead(bag, targetFaction);
  if (cur >= JUMP_REFUSE_STANDING) return { ok: false, reason: 'standing' };
  const credits = finiteCredits(ctx);
  if (credits < REMOTE_RESTITUTION_UU) return { ok: false, reason: 'short' };
  world.credits = credits - REMOTE_RESTITUTION_UU;
  bag[targetFaction] = 0;
  applyAbominationStanding(ctx);
  const after = standingRead(bag, targetFaction);
  const facName = typeof FACTIONS[targetFaction]?.name === 'string' && FACTIONS[targetFaction].name
    ? FACTIONS[targetFaction].name
    : targetFaction;
  const standingNote = after < 0
    ? `Standing with ${facName} returns to ${after} (graft cap); gate lockout cleared.`
    : `Standing with ${facName} returns to 0; gate lockout cleared.`;
  const line = `Brokered restitution posted for ${facName} — ${REMOTE_RESTITUTION_UU} UU. ${standingNote}`;
  if (typeof ctx.emit === 'function') ctx.emit('commLine', { text: line });
  return { ok: true, faction: targetFaction, standing: after, cost: REMOTE_RESTITUTION_UU, line };
}
