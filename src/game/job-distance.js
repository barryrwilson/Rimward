/**
 * Galaxy-wide shortest-path distance and scaling for cross-system job postings
 * (MSN-02, Issue #176, Issue #474).
 *
 * The job board posts cross-system `trade`, `passenger`, and `ferry` work to a
 * NAMED far station anywhere in the navigable 101-system galaxy — traversing
 * both direct gate rings (`gates[]`) and hub slipstream spokes (`hub.routes[]`)
 * using the exact same adjacency as `findRoutePath` in `nav.js`.
 *
 * Distance is DERIVED, never persisted. A job already stores `originSystem`
 * and `destSystem`; `routeHops` / `postingHops` turns that pair back into the
 * shortest-path jump count, so no new persisted field exists for saves to carry
 * or an attacker to stuff.
 *
 * Pure data + pure functions (no DOM, no THREE, no CSS, no save/nav import
 * cycle). Only imports the pure system tables so every subsystem and test can
 * read it directly.
 */
import { SYSTEMS } from './state.js';
import { AUTHORED_SYSTEMS } from './authored-systems.js';

/** Minimum jumps for a multi-hop long-run posting. */
export const LONG_RUN_MIN_HOPS = 2;

/**
 * Maximum hops allowed for a cross-system posting.
 * Issue #474: unbounded — any reachable charted stationed system in the galaxy
 * is eligible, with hop-scaled rewards and hop-scaled delivery deadlines.
 */
export const JOB_MAX_HOPS = Infinity;

/**
 * Pay multiplier step per additional jump beyond 1 hop.
 * Preserves the issue-176 ladder at 1–2 hops (1.00× / 1.25×, i.e., 140% / 175%
 * of buy cost on trade) and scales monotonically (+0.25× per extra jump) across
 * arbitrary multi-hop cross-rim runs.
 */
const HOP_PAY_STEP = 0.25;

/**
 * Multi-hop distance tiers for board destination sampling so hubs and rim docks
 * offer a natural mix of 2-hop, 3–4 hop regional, and 5+ hop cross-rim runs.
 */
const LONG_RUN_TIERS = [
  { min: 2, max: 2, weight: 0.30 },
  { min: 3, max: 4, weight: 0.45 },
  { min: 5, max: Infinity, weight: 0.25 },
];

const RESERVED_IDS = new Set([
  '__proto__', 'prototype', 'constructor', 'toString', 'valueOf',
  'hasOwnProperty', '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
]);

function reservedId(value) {
  if (typeof value !== 'string' || !value) return true;
  return RESERVED_IDS.has(value) || RESERVED_IDS.has(value.toLowerCase());
}

/** The authored, charted, stationed system for `id`, or null. */
function authoredChartedDef(id) {
  if (reservedId(id) || !Object.hasOwn(AUTHORED_SYSTEMS, id)) return null;
  const def = AUTHORED_SYSTEMS[id];
  if (!def || typeof def !== 'object' || Array.isArray(def)) return null;
  if (!Array.isArray(def.chart) || def.chart.length !== 2) return null;
  if (!def.station || typeof def.station !== 'object') return null;
  return def;
}

/** Any galaxy system definition for `id` with chart coordinates and a dock. */
function chartedSystemDef(id) {
  if (reservedId(id) || !Object.hasOwn(SYSTEMS, id)) return null;
  const def = SYSTEMS[id];
  if (!def || typeof def !== 'object' || Array.isArray(def)) return null;
  if (!Array.isArray(def.chart) || def.chart.length !== 2) return null;
  if (!def.station || typeof def.station !== 'object') return null;
  return def;
}

/** True when `id` is one of the authored core systems with chart + station. */
export function chartedAuthored(id) {
  return authoredChartedDef(id) !== null;
}

/** True when `id` is a charted, stationed system a posting may name. */
export function chartedSystem(id) {
  return chartedSystemDef(id) !== null;
}

/** All charted, stationed system ids in stable `SYSTEMS` table order. */
const CHARTED_SYSTEM_IDS = Object.freeze(Object.keys(SYSTEMS).filter(chartedSystem));

/**
 * Outbound navigable links matching `nav.js` (`findRoutePath`):
 * gate rings first, then hub routes.
 */
function neighborsOf(id) {
  const out = [];
  if (reservedId(id) || !Object.hasOwn(SYSTEMS, id)) return out;
  const def = SYSTEMS[id];
  if (!def || typeof def !== 'object' || Array.isArray(def)) return out;
  const seen = new Set();
  const add = (to) => {
    if (reservedId(to) || to === id || seen.has(to)) return;
    if (!Object.hasOwn(SYSTEMS, to)) return;
    seen.add(to);
    out.push(to);
  };
  const gates = def.gates;
  if (Array.isArray(gates)) {
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      if (!g || typeof g !== 'object' || Array.isArray(g)) continue;
      add(g.to);
    }
  }
  const hub = def.hub;
  if (hub && typeof hub === 'object' && !Array.isArray(hub) && Array.isArray(hub.routes)) {
    for (let i = 0; i < hub.routes.length; i++) add(hub.routes[i]);
  }
  return out;
}

/**
 * Whole-galaxy BFS distance table built once at module load.
 * 101 systems / ~268 directed links makes this < 1 ms once, keeping every
 * per-frame board refresh and delivery tick O(1).
 */
const HOPS = (() => {
  const table = new Map();
  const allIds = Object.keys(SYSTEMS);
  for (let i = 0; i < allIds.length; i++) {
    const from = allIds[i];
    if (reservedId(from)) continue;
    const dist = new Map([[from, 0]]);
    const queue = [from];
    let qi = 0;
    while (qi < queue.length) {
      const cur = queue[qi++];
      const ns = neighborsOf(cur);
      const next = dist.get(cur) + 1;
      for (let k = 0; k < ns.length; k++) {
        if (dist.has(ns[k])) continue;
        dist.set(ns[k], next);
        queue.push(ns[k]);
      }
    }
    table.set(from, dist);
  }
  return table;
})();

/**
 * Shortest jump distance across the full navigable galaxy (`gates[]` +
 * `hub.routes[]`) between two charted, stationed systems.
 * 0 for the same system, a positive integer when reachable, null otherwise.
 */
export function routeHops(from, to) {
  if (!chartedSystem(from) || !chartedSystem(to)) return null;
  const dist = HOPS.get(from);
  if (!dist || !dist.has(to)) return null;
  return dist.get(to);
}

/**
 * Shortest jump distance between two charted systems (Issue #176 name retained
 * for callers; widened in Issue #474 to the full navigable galaxy graph).
 */
export function authoredHops(from, to) {
  return routeHops(from, to);
}

/** Direct 1-jump charted destinations from `origin` (`gates[]` then `hub.routes[]`). */
export function nearRunDests(origin) {
  if (!chartedSystem(origin)) return [];
  return neighborsOf(origin).filter(chartedSystem);
}

/** Direct 1-jump destinations listed on `origin`'s `hub.routes[]`. */
export function hubRunDests(origin) {
  const def = chartedSystemDef(origin);
  if (!def) return [];
  const hub = def.hub;
  if (!hub || typeof hub !== 'object' || Array.isArray(hub) || !Array.isArray(hub.routes)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < hub.routes.length; i++) {
    const to = hub.routes[i];
    if (to === origin || seen.has(to) || !chartedSystem(to)) continue;
    seen.add(to);
    out.push(to);
  }
  return out;
}

/**
 * Reachable charted destinations at multi-hop distance from `origin`
 * (`minHops >= 2` by default, up to `maxHops`, unbounded by default).
 */
export function longRunDests(origin, opts = null) {
  const dist = chartedSystem(origin) ? HOPS.get(origin) : null;
  if (!dist) return [];
  const minHops = opts && Number.isInteger(opts.minHops) && opts.minHops >= 1
    ? opts.minHops : LONG_RUN_MIN_HOPS;
  const maxHops = opts && typeof opts.maxHops === 'number' && opts.maxHops >= minHops
    ? opts.maxHops : JOB_MAX_HOPS;
  const out = [];
  for (let i = 0; i < CHARTED_SYSTEM_IDS.length; i++) {
    const id = CHARTED_SYSTEM_IDS[i];
    const h = dist.get(id);
    if (h !== undefined && h >= minHops && h <= maxHops) out.push(id);
  }
  return out;
}

/**
 * Pick one multi-hop destination from `origin` using distance tiers (2 jumps,
 * 3–4 jumps, 5+ jumps) so boards surface both regional and deep-rim runs.
 * Honors optional `filter(id)` and `exclude` Set without ever failing when
 * fallback candidates exist.
 */
export function pickWeightedLongRunDest(origin, opts = null) {
  const dist = chartedSystem(origin) ? HOPS.get(origin) : null;
  if (!dist) return null;
  const all = longRunDests(origin, opts);
  if (!all.length) return null;
  const rng = opts && typeof opts.rng === 'function' ? opts.rng : Math.random;
  const filter = opts && typeof opts.filter === 'function' ? opts.filter : null;
  const exclude = opts && opts.exclude && typeof opts.exclude.has === 'function' ? opts.exclude : null;

  let pool = filter ? all.filter(filter) : all;
  if (!pool.length) pool = all;
  if (exclude) {
    const fresh = pool.filter((id) => !exclude.has(id));
    if (fresh.length) pool = fresh;
  }

  const buckets = [];
  let totalWeight = 0;
  for (let t = 0; t < LONG_RUN_TIERS.length; t++) {
    const tier = LONG_RUN_TIERS[t];
    const items = [];
    for (let i = 0; i < pool.length; i++) {
      const id = pool[i];
      const h = dist.get(id);
      if (h !== undefined && h >= tier.min && h <= tier.max) items.push(id);
    }
    if (items.length) {
      buckets.push({ weight: tier.weight, items });
      totalWeight += tier.weight;
    }
  }
  if (!buckets.length) {
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
    return pool[idx];
  }
  let roll = rng() * totalWeight;
  let chosen = buckets[buckets.length - 1].items;
  for (let i = 0; i < buckets.length; i++) {
    roll -= buckets[i].weight;
    if (roll < 0) {
      chosen = buckets[i].items;
      break;
    }
  }
  const idx = Math.min(chosen.length - 1, Math.max(0, Math.floor(rng() * chosen.length)));
  return chosen[idx];
}

/** True when `dest` is a reachable charted destination a board at `origin` may post. */
export function postingHopsOk(origin, dest) {
  const hops = routeHops(origin, dest);
  return hops !== null && hops >= 1 && hops <= JOB_MAX_HOPS;
}

/** The jump count a posted origin/dest pair represents; 1 when underivable. */
export function postingHops(origin, dest) {
  const hops = routeHops(origin, dest);
  if (hops === null || hops < 1 || hops > JOB_MAX_HOPS) return 1;
  return hops;
}

/** Pay multiplier for a jump count, relative to the one-jump agreement. */
export function hopPayMult(hops) {
  const n = Number.isInteger(hops) && hops >= 1 ? Math.min(hops, JOB_MAX_HOPS) : 1;
  return 1 + HOP_PAY_STEP * (n - 1);
}

/** Deadline multiplier for a jump count: one generous window per gate. */
export function hopSpanMult(hops) {
  return Number.isInteger(hops) && hops >= 1 ? Math.min(hops, JOB_MAX_HOPS) : 1;
}

/** Player-facing distance phrase for contract copy. */
export function hopsLabel(hops) {
  const n = Number.isInteger(hops) && hops >= 1 ? hops : 1;
  return n === 1 ? '1 jump' : `${n} jumps`;
}
