/**
 * Fronted-consignment & contracted-recovery accounting (issues #177, #479).
 *
 * Two contract families place cargo in the player's hold that belongs to the
 * contract rather than the player's own tradable stock:
 *  - `ferry`: fronts `FERRY_UNITS` (4) Provisions free on accept and reclaims
 *    them on delivery.
 *  - `recovery`: spawns a `RECOVERY_UNITS` (2) Refined Metals salvage canister
 *    at the wreck; once scooped (`collected === true`), those units are held on
 *    consignment for the issuing yard and turned in on settlement so recovery
 *    contracts cannot double-dip full market resale on top of hazard pay (#479).
 *
 * Nothing new is persisted: consigned quantities are DERIVED from the live
 * contract list, so accept, scoop, delivery, short landing, save, and reload
 * all move the split with no migration and no new save field.
 *
 * Ownership rule: consigned units are counted first, so the units the player
 * can sell, jettison, or spend on trade runs are whatever is left over. A hold
 * that is already short reports every remaining unit as consigned and none as
 * owned — the contract still wants them back.
 */

const FERRY_COMMODITY = 'provisions';
export const RECOVERY_COMMODITY = 'refinedMetals';
/**
 * Units a ferry contract fronts on accept and reclaims on settlement. This is
 * the canonical quantity for BOTH sides of the deal (station.js acceptJob and
 * tickDeliveryJobs), so the reservation is taken from it and never from the
 * job row's mutable `need`: a row carrying need=1 would otherwise release
 * three fronted units for sale that settlement still demands back.
 */
export const FERRY_UNITS = 4;
/**
 * Units carried by a contracted recovery salvage pod (recovery.js) and turned
 * in to the issuing dock on settlement (station.js, #479).
 */
export const RECOVERY_UNITS = 2;

/** Units of `commodity` aboard, ignoring nothing — same sum as holdUnits(). */
export function heldUnitsOf(cargo, commodity) {
  if (!Array.isArray(cargo)) return 0;
  let n = 0;
  for (let i = 0; i < cargo.length; i++) {
    const row = cargo[i];
    if (!row || typeof row !== 'object') continue;
    if (row.commodity !== commodity) continue;
    const units = Number(row.units);
    if (Number.isFinite(units) && units > 0) n += units;
  }
  return n;
}

/** Units reserved by accepted+collected recovery contracts (before hold clamp). */
export function recoveryDemand(ctx) {
  const jobs = ctx?.world?.jobs;
  if (!Array.isArray(jobs)) return 0;
  let n = 0;
  const seen = new Set();
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    if (!job || typeof job !== 'object') continue;
    if (job.kind !== 'recovery' || job.state !== 'accepted' || job.collected !== true) continue;
    const id = typeof job.id === 'string' && job.id ? job.id : null;
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    n += RECOVERY_UNITS;
  }
  return n;
}

/** Units of recovery salvage currently reserved on consignment aboard the ship. */
export function recoveryConsignedUnits(ctx, held) {
  const aboard = Number.isFinite(held) && held > 0 ? Math.floor(held) : heldUnitsOf(ctx?.cargo, RECOVERY_COMMODITY);
  return Math.min(aboard, recoveryDemand(ctx));
}

/** Units still held on consignment by accepted contracts, before any hold clamp. */
function frontedDemand(ctx, commodity) {
  if (commodity === RECOVERY_COMMODITY) return recoveryDemand(ctx);
  if (commodity !== FERRY_COMMODITY) return 0;
  const jobs = ctx?.world?.jobs;
  if (!Array.isArray(jobs)) return 0;
  let n = 0;
  const seen = new Set();
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    if (!job || typeof job !== 'object') continue;
    if (job.kind !== 'ferry' || job.state !== 'accepted') continue;
    // The board keeps duplicate handles of a unique posting; count it once.
    const id = typeof job.id === 'string' && job.id ? job.id : null;
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    n += FERRY_UNITS; // canonical fronting, not the row's mutable `need`
  }
  return n;
}

/**
 * The hold split for one commodity: what is aboard, what a contract fronted,
 * and what the player actually owns. `held` may be passed in when the caller
 * already summed the hold.
 */
export function cargoSplit(ctx, commodity, held) {
  const aboard = Number.isFinite(held) && held > 0 ? Math.floor(held) : heldUnitsOf(ctx?.cargo, commodity);
  const consigned = Math.min(aboard, frontedDemand(ctx, commodity));
  return { held: aboard, consigned, owned: aboard - consigned };
}

/** Units of `commodity` the player owns outright and may sell. */
export function ownedUnits(ctx, commodity, held) {
  return cargoSplit(ctx, commodity, held).owned;
}

/** Units of `commodity` aboard on consignment. */
export function consignedUnits(ctx, commodity, held) {
  return cargoSplit(ctx, commodity, held).consigned;
}

/** Every fronted unit aboard, across commodities. */
export function consignedHoldUnits(ctx) {
  const cargo = ctx?.cargo;
  if (!Array.isArray(cargo)) return 0;
  const seen = new Set();
  let n = 0;
  for (let i = 0; i < cargo.length; i++) {
    const key = cargo[i]?.commodity;
    if (typeof key !== 'string' || !key || seen.has(key)) continue;
    seen.add(key); // one split per commodity, never once per row
    n += cargoSplit(ctx, key).consigned;
  }
  return n;
}

/** Player-facing split, e.g. `3 yours · 4 consigned`. Empty when none is fronted. */
export function splitLabel(split) {
  if (!split || !(split.consigned > 0)) return '';
  return `${split.owned} yours · ${split.consigned} consigned`;
}
