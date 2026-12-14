import { ECON, FACTIONS, SHIP_CLASSES, SYSTEMS } from './state.js';
import { isUnknowable } from './faction-style.js';

/**
 * Issue #496 — Piracy cargo yield, lawful Fear >= 50 dock friction, and
 * high-tier patrol escalation.
 *
 * Pure, prototype-safe, zero-DOM, zero-Three.js, zero-RNG single source of
 * truth shared by npc.js, combat.js, traffic.js, station.js, shipyard.js,
 * and shipyard-desk.js. Adds zero WORLD_FIELDS and zero EVENT_TYPES.
 */

// Issue #495: the Gilded Chain runs the galaxy's sole hostage transfer desk
// and is the Marked pirate starting enclave; treat it as an outlaw-tolerant
// transactional faction under lawfulClosesAt rather than lawful police.
export const LAWFUL_PATROL_SKIP = new Set(['redledger', 'hollow', 'independent', 'unknowables', 'gilded']);

/** Lawful market sell fill multiplier at fear >= ECON.fear.lawfulClosesAt (55% back-channel fence). */
export const LAWFUL_FEAR_SELL_MULT = ECON.fenceRate[0];

/** Lawful repair-bay cost multiplier at fear >= ECON.fear.lawfulClosesAt (+50% outlaw surcharge). */
export const LAWFUL_FEAR_REPAIR_MULT = 1.5;

/** Notorious fear threshold where patrol escalation steps up to maximum response. */
export const FEAR_HEAVY_ESCALATION_AT = 80;

/** High-tier combat hull classes that draw reinforced interceptor patrol response. */
export const HEAVY_PLAYER_CLASSES = Object.freeze(['heavy', 'ace', 'frigate']);
const HEAVY_PLAYER_SET = new Set(HEAVY_PLAYER_CLASSES);

const TIER_0 = Object.freeze({
  tier: 0,
  hullMult: 1,
  shieldMult: 1,
  damageMult: 1,
  rofMult: 1,
  turretRofMult: 1,
  leadFrac: 0,
  aimSpreadMult: 1,
  maxDarts: 0,
  dartCooldown: 12,
  spawnPriority: 1,
  spawnRangeMult: 1,
});

const TIER_1 = Object.freeze({
  tier: 1,
  hullMult: 1,
  shieldMult: 1,
  damageMult: 1.25,
  rofMult: 0.85,
  turretRofMult: 0.85,
  leadFrac: 0.75,
  aimSpreadMult: 0.55,
  maxDarts: 0,
  dartCooldown: 12,
  spawnPriority: 0.5,
  spawnRangeMult: 1.25,
});

const TIER_2_LIGHT = Object.freeze({
  tier: 2,
  hullMult: 1,
  shieldMult: 1,
  damageMult: 1.35,
  rofMult: 0.8,
  turretRofMult: 0.8,
  leadFrac: 0.9,
  aimSpreadMult: 0.4,
  maxDarts: 0,
  dartCooldown: 10,
  spawnPriority: 0.45,
  spawnRangeMult: 1.3,
});

const TIER_2_HEAVY = Object.freeze({
  tier: 2,
  hullMult: 1.6,
  shieldMult: 1.6,
  damageMult: 1.5,
  rofMult: 0.7,
  turretRofMult: 0.75,
  leadFrac: 1.0,
  aimSpreadMult: 0.24,
  maxDarts: 2,
  dartCooldown: 10,
  spawnPriority: 0.45,
  spawnRangeMult: 1.3,
});

const TIER_3_HEAVY = Object.freeze({
  tier: 3,
  hullMult: 2.0,
  shieldMult: 2.0,
  damageMult: 1.75,
  rofMult: 0.65,
  turretRofMult: 0.7,
  leadFrac: 1.0,
  aimSpreadMult: 0.15,
  maxDarts: 2,
  dartCooldown: 9,
  spawnPriority: 0.4,
  spawnRangeMult: 1.35,
});

const NO_PATROL_BOOST = Object.freeze({
  active: false,
  rangeMult: 1,
  scoreMult: 1,
  minLivePatrols: 0,
});

const HIGH_FEAR_PATROL_BOOST = Object.freeze({
  active: true,
  rangeMult: 1.3,
  scoreMult: 0.45,
  minLivePatrols: 2,
});

const NOTORIOUS_PATROL_BOOST = Object.freeze({
  active: true,
  rangeMult: 1.35,
  scoreMult: 0.4,
  minLivePatrols: 3,
});

function finiteNum(n, fallback = 0) {
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

/** True for the 7 lawful police factions subject to ECON.fear.lawfulClosesAt (50). */
export function isLawfulPatrolFaction(fac) {
  return typeof fac === 'string'
    && fac.length > 0
    && Object.hasOwn(FACTIONS, fac)
    && !LAWFUL_PATROL_SKIP.has(fac);
}

/** True when the player is at or above ECON.fear.lawfulClosesAt (50) at a lawful faction dock/system. */
export function isLawfulHighFear(ctx, faction) {
  if (!isLawfulPatrolFaction(faction)) return false;
  const fear = finiteNum(ctx?.world?.fear, 0);
  return fear >= ECON.fear.lawfulClosesAt;
}

/** Market sell-fill multiplier for a dock faction under high-fear customs pressure. */
export function lawfulFearSellMult(ctx, faction) {
  return isLawfulHighFear(ctx, faction) ? LAWFUL_FEAR_SELL_MULT : 1;
}

/** Repair-bay cost multiplier for a dock faction under high-fear outlaw watch. */
export function lawfulFearRepairMult(ctx, faction) {
  return isLawfulHighFear(ctx, faction) ? LAWFUL_FEAR_REPAIR_MULT : 1;
}

/** Lawful shipyards refuse new hull purchases at fear >= ECON.fear.lawfulClosesAt. */
export function lawfulFearYardRefused(ctx, faction) {
  return isLawfulHighFear(ctx, faction);
}

/**
 * Surviving commodity units when a hull is destroyed in combat instead of
 * forced to surrender/disabled, honoring ECON.destroyedCargoYield ([0.1, 0.4]).
 * Non-finite inputs fail closed to 0.
 */
export function destroyedCargoSurvivingUnits(units, yieldFrac) {
  const u = Number.isFinite(units) ? Math.floor(units) : 0;
  if (u <= 0) return 0;
  const [lo, hi] = ECON.destroyedCargoYield;
  const clamped = Number.isFinite(yieldFrac)
    ? Math.max(lo, Math.min(hi, yieldFrac))
    : lo;
  return Math.max(0, Math.min(u, Math.round(u * clamped)));
}

/** True when the player's mounted ship is a Heavy, Ace, or Frigate combat hull. */
export function isHeavyPlayerHull(ctx) {
  const key = ctx?.player?.classKey;
  return typeof key === 'string'
    && Object.hasOwn(SHIP_CLASSES, key)
    && HEAVY_PLAYER_SET.has(key);
}

/**
 * Combat escalation profile for a patrol ship hunting the player.
 * Preserves Tier 0 baseline for non-patrols, peaceful patrols, war-contract
 * quarries (#325/#366), Unknowables, and starter-hull engagements below fear 50.
 * Scales smoothly against high-Fear outlaws and Heavy/Ace/Frigate hulls so an
 * upgraded Heavy cannot ignore Fear 50–100 patrols at 0 UU repair cost.
 */
export function patrolEscalationProfile(ctx, live, opts = {}) {
  if (!ctx || !live || typeof live !== 'object') return TIER_0;
  const role = live.ai?.role ?? live.role ?? live.record?.role;
  if (role !== 'patrol') return TIER_0;
  const fac = live.record?.faction ?? live.state?.faction;
  if (typeof fac !== 'string' || !Object.hasOwn(FACTIONS, fac) || isUnknowable(fac)) return TIER_0;
  if (opts.warQuarry === true) return TIER_0;
  if (opts.huntingPlayer !== true) return TIER_0;

  const fear = finiteNum(ctx.world?.fear, 0);
  const highFear = fear >= ECON.fear.lawfulClosesAt;
  if (!highFear) return TIER_0;
  const notorious = fear >= FEAR_HEAVY_ESCALATION_AT;
  const heavyHull = isHeavyPlayerHull(ctx);

  if (notorious && heavyHull) return TIER_3_HEAVY;
  if (heavyHull) return TIER_2_HEAVY;
  if (notorious) return TIER_2_LIGHT;
  return TIER_1;
}

/**
 * Traffic instantiation boost for local lawful patrols when the player enters
 * lawful space at fear >= ECON.fear.lawfulClosesAt (50). Gilded, Red Ledger,
 * Hollow, Independent, and Unknowables systems stay unboosted (#495).
 */
export function lawfulPatrolSpawnBoost(ctx, sysId) {
  if (!ctx || typeof sysId !== 'string' || !Object.hasOwn(SYSTEMS, sysId)) return NO_PATROL_BOOST;
  const fac = SYSTEMS[sysId]?.faction;
  if (!isLawfulHighFear(ctx, fac)) return NO_PATROL_BOOST;
  const fear = finiteNum(ctx.world?.fear, 0);
  if (fear >= FEAR_HEAVY_ESCALATION_AT || isHeavyPlayerHull(ctx)) return NOTORIOUS_PATROL_BOOST;
  return HIGH_FEAR_PATROL_BOOST;
}
