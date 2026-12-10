import { SYSTEMS, BANDS, EXPLORE_REWARD_BASE, EXPLORE_CROSS_HOP_STEP } from './state.js';
import { LANDMARK_RADIUS } from './mystery.js';
import { localDir, vec3 } from './agent-schema.js';
import { routeHops } from './job-distance.js';

// Station cards, HUD marks and API guidance share the ordinary landmark
// resolver. Clues/gated mystery sites never enter it; no save state is written.
export function exploreLandmarkOk(lm) {
  return !!(lm && typeof lm === 'object' && !Array.isArray(lm)
    && typeof lm.id === 'string' && lm.id
    && typeof lm.name === 'string' && lm.name.trim());
}

function exploreSitePool(ctx, origin) {
  if (typeof origin !== 'string' || !Object.hasOwn(SYSTEMS, origin)) return null;
  const ownLms = SYSTEMS[origin]?.landmarks;
  if (Array.isArray(ownLms) && ownLms.some(exploreLandmarkOk)) {
    return { siteSystem: origin, landmarks: ownLms };
  }
  const gates = ctx?.systems?.[origin]?.gates ?? SYSTEMS[origin]?.gates;
  const fallback = Array.isArray(gates) ? gates[0]?.to : null;
  if (typeof fallback !== 'string' || !fallback || fallback === origin || !Object.hasOwn(SYSTEMS, fallback)) {
    return null;
  }
  const fbLms = SYSTEMS[fallback]?.landmarks;
  if (Array.isArray(fbLms) && fbLms.some(exploreLandmarkOk)) {
    return { siteSystem: fallback, landmarks: fbLms };
  }
  return null;
}

/** Number of surveyable landmarks in `origin` (or its primary-gate fallback). */
export function exploreSiteCount(ctx, origin) {
  const pool = exploreSitePool(ctx, origin);
  return pool ? pool.landmarks.length : 0;
}

/**
 * True when `slot` is a valid explore landmark slot index for `origin`.
 * Keeps slots 0..1 valid for legacy 1-landmark saves (twin-collapse parity)
 * while allowing slots 2..N-1 for multi-landmark systems (Issue #473, e.g.
 * `hush` and its `veil` fallback: 0=th_lanes_end, 1=th_first_garden, 2=th_veil).
 */
export function isExploreSlotValid(ctx, origin, slot) {
  if (typeof origin !== 'string' || !Object.hasOwn(SYSTEMS, origin)) return false;
  if (!Number.isInteger(slot) || slot < 0) return false;
  if (slot === 0 || slot === 1) return true;
  return slot < exploreSiteCount(ctx, origin);
}

export function resolveExploreSite(ctx, origin, slot, out = {}) {
  if (typeof origin !== 'string' || !Object.hasOwn(SYSTEMS, origin)) return null;
  if (!Number.isInteger(slot) || slot < 0) return null;
  const pool = exploreSitePool(ctx, origin);
  if (!pool) return null;
  const lms = pool.landmarks;
  let landmark = null;
  if (slot < lms.length) {
    landmark = lms[slot];
  } else if (slot === 1 && lms.length === 1) {
    // Preserve legacy 1-landmark slot-1 twin-collapse parity (Wave 78e / #327).
    landmark = lms[0];
  }
  if (!exploreLandmarkOk(landmark)) return null;
  out.siteSystem = pool.siteSystem;
  out.landmark = landmark;
  return out;
}

/** Prototype-safe system depth band lookup for explore survey scaling (Issue #475). */
export function exploreBandFor(sysId) {
  if (typeof sysId !== 'string' || !Object.hasOwn(SYSTEMS, sysId)) return 0;
  const raw = SYSTEMS[sysId]?.band;
  return Number.isInteger(raw) && Object.hasOwn(BANDS, raw) ? raw : 0;
}

/** Band pay multiplier from BANDS[band].explorePayMult (falls back safely to 1). */
export function exploreBandPayMult(band) {
  const b = Number.isInteger(band) && Object.hasOwn(BANDS, band) ? band : 0;
  const mult = BANDS[b]?.explorePayMult;
  return Number.isFinite(mult) && mult > 0 ? mult : 1;
}

/**
 * Jump distance between the issuing dock and the resolved survey site.
 * Returns 0 for in-system landmarks and >= 1 for cross-system fallback sites
 * (e.g. `veil` -> `hush`), or 0 when unresolvable.
 */
export function exploreSiteHops(ctx, origin, slot) {
  if (typeof origin !== 'string' || !Object.hasOwn(SYSTEMS, origin)) return 0;
  const site = isExploreSlotValid(ctx, origin, slot) ? resolveExploreSite(ctx, origin, slot) : null;
  if (!site || !site.siteSystem || site.siteSystem === origin) return 0;
  const hops = routeHops(origin, site.siteSystem);
  return Number.isInteger(hops) && hops >= 1 ? hops : 1;
}

/**
 * Derived band- and fallback-hop-scaled base payout for an explore survey
 * before origin epic / faction-service multipliers (`jobPayFor`).
 * Never persisted separately; `acceptJob` stamps the quoted agreement into
 * `job.payQuoted` so offer cards, API rows, HUD tracker, and settlement match.
 */
export function exploreSurveyBasePay(ctx, origin, slot) {
  const originBand = exploreBandFor(origin);
  const site = (typeof origin === 'string' && Object.hasOwn(SYSTEMS, origin) && isExploreSlotValid(ctx, origin, slot))
    ? resolveExploreSite(ctx, origin, slot)
    : null;
  const siteBand = site?.siteSystem ? exploreBandFor(site.siteSystem) : originBand;
  const band = Math.max(originBand, siteBand);
  const bandMult = exploreBandPayMult(band);
  const hops = site && site.siteSystem && site.siteSystem !== origin
    ? (() => {
      const h = routeHops(origin, site.siteSystem);
      return Number.isInteger(h) && h >= 1 ? h : 1;
    })()
    : 0;
  const hopMult = hops > 0 ? 1 + EXPLORE_CROSS_HOP_STEP * hops : 1;
  return Math.round(EXPLORE_REWARD_BASE * bandMult * hopMult);
}

function acceptedSite(ctx, job, out) {
  if (!job || typeof job !== 'object' || job.kind !== 'explore' || job.state !== 'accepted' || job.need !== 1) return null;
  const origin = Object.hasOwn(job, 'originSystem') ? job.originSystem : undefined;
  const slot = Object.hasOwn(job, 'slot') ? job.slot : undefined;
  if (!isExploreSlotValid(ctx, origin, slot)
    || (Number.isFinite(job.deadline) && ctx.world?.time >= job.deadline)) return null;
  return resolveExploreSite(ctx, origin, slot, out);
}

const markerSite = {};
/** Allocation-free membership check for the HUD's existing landmark pool. */
export function hasSurveyMarker(ctx, landmark) {
  const jobs = ctx.world?.jobs;
  if (!Array.isArray(jobs)) return false;
  for (let i = 0; i < jobs.length; i++) {
    const site = acceptedSite(ctx, jobs[i], markerSite);
    if (site && site.siteSystem === ctx.world.currentSystem
      && site.landmark === landmark) return true;
  }
  return false;
}

/** Fresh JSON-only guidance for the accepted contract's player-visible mark. */
export function surveyObjective(ctx, job) {
  const out = {
    kind: 'landmark', status: 'unavailable',
    reason: 'Survey site unavailable or contract expired. Return to the issuing dock and check the Jobs board.',
    range: null, bearing: null, arrivalRange: LANDMARK_RADIUS, discovered: false,
  };
  const site = acceptedSite(ctx, job);
  if (!site) return out;
  const lm = site.landmark;
  out.id = lm.id;
  out.name = lm.name.trim();
  out.system = site.siteSystem;
  out.discovered = ctx.world?.mystery?.visited?.includes(lm.id) === true;
  if (out.discovered) {
    out.status = 'discovered';
    out.reason = 'Survey witnessed. Return to the issuing dock to file for the quoted payment.';
    return out;
  }
  if (ctx.world?.currentSystem !== site.siteSystem) {
    out.status = 'different-system';
    out.reason = 'Use plotRoute with objective.system, then engageAutopilot. Local guidance appears in that system.';
    return out;
  }
  if (ctx.flags?.docked) {
    out.status = 'docked';
    out.reason = 'Undock to follow the survey marker. No scanner upgrade is required.';
    return out;
  }
  const position = vec3(lm.position);
  const origin = vec3(ctx.ship?.object?.position);
  if (!position || !origin) return out;
  const dx = position[0] - origin[0], dy = position[1] - origin[1], dz = position[2] - origin[2];
  const bearing = localDir(ctx.ship?.object?.quaternion, dx, dy, dz);
  if (!bearing) return out;
  out.status = 'available';
  out.reason = 'Follow the survey marker with setControl. Fly within arrivalRange to witness it; no scanner is required.';
  out.range = Math.hypot(dx, dy, dz);
  out.bearing = bearing;
  return out;
}
