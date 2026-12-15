import { SYSTEMS, COMMODITIES } from './state.js';
import { stripControlChars, NAME_MAX } from './save.js';
import { sanitizeSystemId, findRoutePath } from './nav.js';
import { postingHopsOk, hopsLabel } from './job-distance.js';
import { resolveExploreSite } from './survey-nav.js';
import { patrolObjective } from './patrol.js';
import { parseChainId, chainDestSystem, chainOriginSystem } from './jobs-chains.js';
import { isShadowJob } from './courier-shadow.js';

/**
 * Shared read-only active-contract objective resolver (Issue #466).
 *
 * Pure, DOM-free, THREE-free, JSON-safe projection of every accepted job in
 * `ctx.world.jobs`. Reads only live world/nav/cargo state — never mutates
 * `ctx`, never reads `Math.random()`, and introduces no persisted save fields.
 */

export const CONTRACT_URGENT_SECONDS = 90;

const HAUL_DEFAULT_UNITS = 5;
const FERRY_DEFAULT_UNITS = 4;

function cleanText(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const s = stripControlChars(raw).trim().slice(0, NAME_MAX);
  return s || fallback;
}

function validSystemId(id) {
  return sanitizeSystemId(id);
}

function isChartedSystem(id) {
  const sid = validSystemId(id);
  if (!sid) return false;
  const def = SYSTEMS[sid];
  return !!(def && Array.isArray(def.chart));
}

export function systemDisplayName(sysId, fallback = '') {
  const sid = validSystemId(sysId);
  if (!sid) return fallback;
  return cleanText(SYSTEMS[sid]?.name, sid) || fallback;
}

export function stationDisplayName(sysId, fallback = '') {
  const sid = validSystemId(sysId);
  if (!sid) return fallback;
  const st = cleanText(SYSTEMS[sid]?.station?.name, '');
  return st || systemDisplayName(sid, fallback);
}

/**
 * Player-facing `<Station Name> (<System Name>)` label for contract cards,
 * HUD tracker, and Galaxy Chart active-contract rows.
 */
export function formatStationSystem(sysId, fallback = 'the far dock') {
  const sid = validSystemId(sysId);
  if (!sid) return fallback;
  const sysName = systemDisplayName(sid, sid);
  const stName = cleanText(SYSTEMS[sid]?.station?.name, '');
  if (stName && sysName && stName !== sysName) {
    return `${stName} (${sysName})`;
  }
  return stName || sysName || fallback;
}

/**
 * Galaxy Chart destination picker & hover label: `<System Name> — <Station Name>`
 * when the system carries a distinct station name, else `<System Name>`.
 */
export function formatSystemStation(sysId, fallback = '') {
  const sid = validSystemId(sysId);
  if (!sid) return fallback;
  const sysName = systemDisplayName(sid, sid);
  const stName = cleanText(SYSTEMS[sid]?.station?.name, '');
  if (stName && sysName && stName !== sysName) {
    return `${sysName} — ${stName}`;
  }
  return sysName || fallback;
}

/** Format remaining seconds as `MM:SS` (`''` when untimed or invalid). */
export function formatRemainingTime(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return '';
  const clamped = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function holdUnitsFor(ctx, commodityKey) {
  if (typeof commodityKey !== 'string' || !commodityKey) return 0;
  const cargo = ctx && Array.isArray(ctx.cargo) ? ctx.cargo : null;
  if (!cargo) return 0;
  let total = 0;
  for (let i = 0; i < cargo.length; i++) {
    const c = cargo[i];
    if (!c || c.commodity !== commodityKey) continue;
    if (typeof c.units === 'number' && Number.isFinite(c.units) && c.units > 0) {
      total += c.units;
    }
  }
  return Math.floor(total);
}

function fallbackFarSystem(originId) {
  const sid = validSystemId(originId);
  if (!sid) return null;
  const gates = SYSTEMS[sid]?.gates;
  if (Array.isArray(gates)) {
    for (let i = 0; i < gates.length; i++) {
      const to = validSystemId(gates[i]?.to);
      if (to && to !== sid) return to;
    }
  }
  const routes = SYSTEMS[sid]?.hub?.routes;
  if (Array.isArray(routes)) {
    for (let i = 0; i < routes.length; i++) {
      const to = validSystemId(routes[i]);
      if (to && to !== sid) return to;
    }
  }
  return null;
}

function warQuarryInCurrentSystem(ctx, job, curSys) {
  if (!curSys || !job || job.state !== 'accepted') return false;
  const recId = typeof job.recordId === 'string' ? job.recordId : '';
  if (!recId) return false;
  const dest = validSystemId(job.destSystem);
  const targetFac = dest && Object.hasOwn(SYSTEMS, dest) ? SYSTEMS[dest].faction : null;
  const lists = [];
  if (Array.isArray(ctx?.world?.records)) lists.push(ctx.world.records);
  const rb = ctx?.world?.recordBanks;
  if (rb && typeof rb === 'object' && !Array.isArray(rb) && Object.hasOwn(rb, curSys) && Array.isArray(rb[curSys])) {
    if (rb[curSys] !== ctx?.world?.records) lists.push(rb[curSys]);
  }
  for (let b = 0; b < lists.length; b++) {
    const list = lists[b];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object' || rec.id !== recId) continue;
      if (rec.role !== 'patrol' || rec.role === 'ace' || rec.classKey === 'ace') continue;
      if (rec.state === 'dead' || rec.state === 'captured' || rec.state === 'inTransit') continue;
      if (rec.system !== curSys) continue;
      if (typeof targetFac === 'string' && rec.faction !== targetFac) continue;
      return true;
    }
  }
  return false;
}

function resolveAceSystem(ctx, job) {
  const target = typeof job?.target === 'string' ? job.target : '';
  const banks = [];
  if (Array.isArray(ctx?.world?.records)) banks.push(ctx.world.records);
  const rb = ctx?.world?.recordBanks;
  if (rb && typeof rb === 'object' && !Array.isArray(rb)) {
    const keys = Object.keys(rb).sort();
    for (let i = 0; i < keys.length; i++) {
      const list = rb[keys[i]];
      if (Array.isArray(list)) banks.push(list);
    }
  }
  for (let b = 0; b < banks.length; b++) {
    const list = banks[b];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || (rec.role !== 'ace' && rec.classKey !== 'ace')) continue;
      if (rec.state === 'dead' || rec.state === 'captured') continue;
      if (target && rec.name !== target) continue;
      const sys = validSystemId(rec.system);
      if (sys) return sys;
    }
  }
  return validSystemId(job?.system) || validSystemId(job?.originSystem) || validSystemId(ctx?.world?.currentSystem);
}

function resolvePayQuoted(ctx, job) {
  if (typeof job?.payQuoted === 'number' && Number.isFinite(job.payQuoted) && job.payQuoted > 0) {
    return Math.round(job.payQuoted);
  }
  try {
    const peek = ctx?.stationDesk?.peekJobReward?.(job);
    if (typeof peek === 'number' && Number.isFinite(peek) && peek > 0) {
      return Math.round(peek);
    }
  } catch { /* read-only fallback */ }
  if (typeof job?.reward === 'number' && Number.isFinite(job.reward) && job.reward > 0) {
    return Math.round(job.reward);
  }
  return 0;
}

function navSnapshot(ctx) {
  const nav = ctx?.world?.nav;
  if (!nav || typeof nav !== 'object' || Array.isArray(nav)) return null;
  const status = typeof nav.status === 'string' ? nav.status : '';
  const dest = validSystemId(nav.dest);
  const path = Array.isArray(nav.path) ? nav.path : [];
  const nextHop = path.length >= 2 ? validSystemId(path[1]) : null;
  return { status, dest, nextHop, path };
}

function routeDistanceHops(fromId, toId) {
  if (!fromId || !toId) return null;
  if (fromId === toId) return 0;
  const path = findRoutePath(fromId, toId);
  return path && path.length >= 2 ? path.length - 1 : null;
}

function resolveJobTitle(job) {
  const raw = cleanText(job?.title, '');
  if (raw) return raw;
  const kind = typeof job?.kind === 'string' ? job.kind : 'contract';
  if (kind === 'passenger') return 'Escort passengers';
  if (kind === 'ferry') return 'Ferry a consignment';
  if (kind === 'recovery') return 'Recovery: wreck salvage';
  if (kind === 'patrol') return 'Patrol the lane';
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/**
 * Project one contract row into a player-facing, JSON-safe objective record.
 * Returns `null` if `job` is invalid. Works for offered or accepted rows (so
 * station.js can also query target system/labels on demand); callers filtering
 * live contracts should use `resolveActiveContracts(ctx)`.
 */
export function resolveJobObjective(ctx, job, opts = {}) {
  if (!job || typeof job !== 'object' || Array.isArray(job)) return null;
  const id = typeof job.id === 'string' ? job.id : '';
  const kind = typeof job.kind === 'string' ? job.kind : '';
  if (!id || !kind) return null;

  const curSys = validSystemId(ctx?.world?.currentSystem);
  const now = typeof ctx?.world?.time === 'number' && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  const dockKey = typeof opts.dockKey === 'string' && opts.dockKey ? opts.dockKey : 'J';
  const chartKey = typeof opts.chartKey === 'string' && opts.chartKey ? opts.chartKey : 'M';

  const originId = validSystemId(job.originSystem) || curSys;
  const shadow = isShadowJob(job);
  const title = resolveJobTitle(job);
  const payQuoted = resolvePayQuoted(ctx, job);

  let remainingSec = null;
  if (typeof job.deadline === 'number' && Number.isFinite(job.deadline)) {
    remainingSec = Math.max(0, Math.ceil(job.deadline - now));
  }
  const remainingLabel = remainingSec !== null ? formatRemainingTime(remainingSec) : '';
  const urgent = remainingSec !== null && remainingSec < CONTRACT_URGENT_SECONDS;

  let targetSystemId = null;
  let exploreSite = null;
  let exploreVisited = false;
  let chainParsed = null;
  let pursuingDeep = false;

  if (kind === 'passenger') {
    targetSystemId = (originId
      ? (postingHopsOk(originId, job.destSystem) ? validSystemId(job.destSystem) : null)
      : validSystemId(job.destSystem))
      || fallbackFarSystem(originId);
  } else if (kind === 'ferry') {
    targetSystemId = (originId && postingHopsOk(originId, job.destSystem) && validSystemId(job.destSystem))
      || validSystemId(job.destSystem)
      || fallbackFarSystem(originId);
  } else if (kind === 'trade') {
    targetSystemId = (originId
      ? (postingHopsOk(originId, job.destSystem) ? validSystemId(job.destSystem) : null)
      : validSystemId(job.destSystem))
      || fallbackFarSystem(originId);
  } else if (kind === 'haul') {
    targetSystemId = validSystemId(job.destSystem) || fallbackFarSystem(originId);
  } else if (kind === 'mining') {
    targetSystemId = originId;
  } else if (kind === 'explore') {
    const slot = Object.hasOwn(job, 'slot') && Number.isInteger(job.slot) && job.slot >= 0 ? job.slot : null;
    if (originId && slot != null) {
      exploreSite = resolveExploreSite(ctx, originId, slot);
    }
    const visited = ctx?.world?.mystery?.visited;
    exploreVisited = !!(exploreSite?.landmark?.id && Array.isArray(visited) && visited.includes(exploreSite.landmark.id));
    if (exploreVisited) {
      targetSystemId = originId;
    } else {
      targetSystemId = validSystemId(exploreSite?.siteSystem) || originId;
    }
  } else if (kind === 'espionage') {
    const acquired = Number.isFinite(job.progress) && job.progress >= 1;
    pursuingDeep = !!(shadow && job.shadow?.deep?.state === 'pursuing');
    if (acquired && !pursuingDeep) {
      targetSystemId = originId;
    } else {
      targetSystemId = validSystemId(job.destSystem) || originId;
    }
  } else if (kind === 'war') {
    targetSystemId = warQuarryInCurrentSystem(ctx, job, curSys)
      ? curSys
      : (validSystemId(job.destSystem) || fallbackFarSystem(originId) || originId);
  } else if (kind === 'hunt') {
    targetSystemId = originId;
  } else if (kind === 'bounty') {
    if (id === 'bounty-ace') {
      targetSystemId = resolveAceSystem(ctx, job);
    } else {
      targetSystemId = validSystemId(job.system) || originId || curSys;
    }
  } else if (kind === 'patrol') {
    targetSystemId = validSystemId(job.originSystem) || validSystemId(job.system) || validSystemId('freehold') || curSys;
  } else if (kind === 'chain') {
    chainParsed = parseChainId(id);
    if (chainParsed && chainParsed.step === 2) {
      targetSystemId = validSystemId(job.destSystem) || chainDestSystem(chainParsed.employerKey, 2) || originId;
    } else {
      targetSystemId = originId || (chainParsed ? chainOriginSystem(chainParsed.employerKey) : null) || curSys;
    }
  } else if (kind === 'recovery') {
    targetSystemId = originId;
  } else {
    targetSystemId = validSystemId(job.destSystem) || originId || curSys;
  }

  const targetSystemName = systemDisplayName(targetSystemId, '');
  const targetStationName = stationDisplayName(targetSystemId, targetSystemName);
  const destinationLabel = targetSystemId ? formatStationSystem(targetSystemId, targetSystemName) : '';
  const originStationName = stationDisplayName(originId, 'origin dock');

  const needsJump = !!(targetSystemId && curSys && targetSystemId !== curSys);
  const hops = curSys && targetSystemId ? routeDistanceHops(curSys, targetSystemId) : null;
  const nav = navSnapshot(ctx);
  const isPlotted = !!(needsJump && nav && nav.status === 'plotted' && nav.dest === targetSystemId);
  const nextHopName = isPlotted && nav.nextHop ? systemDisplayName(nav.nextHop, '') : '';
  const canPlot = !!(needsJump && isChartedSystem(targetSystemId));

  const combatRelevant = kind === 'bounty'
    || kind === 'hunt'
    || kind === 'war'
    || kind === 'patrol'
    || kind === 'recovery'
    || shadow;

  // Build concise, live, context-aware next-step guidance.
  const travelPrefix = isPlotted && nextHopName
    ? `Follow gate marker to ${nextHopName}`
    : `Fly to ${targetSystemName || destinationLabel} (plot route / ${chartKey})`;
  let nextStep = '';

  if (kind === 'passenger') {
    nextStep = needsJump
      ? `${travelPrefix} → dock at ${targetStationName}`
      : `In system — dock at ${targetStationName} (${dockKey}) to drop off passengers`;
  } else if (kind === 'ferry') {
    const need = Number.isInteger(job.need) && job.need >= 1 ? job.need : FERRY_DEFAULT_UNITS;
    const have = holdUnitsFor(ctx, 'provisions');
    nextStep = needsJump
      ? `${travelPrefix} → dock at ${targetStationName}`
      : `In system — dock at ${targetStationName} (${dockKey}) to deliver consignment (${have}/${need})`;
  } else if (kind === 'trade' || kind === 'haul') {
    const commKey = kind === 'haul' ? 'provisions' : (typeof job.commodity === 'string' ? job.commodity : '');
    const commName = commKey && Object.hasOwn(COMMODITIES, commKey) ? COMMODITIES[commKey].name : 'cargo';
    const need = Number.isInteger(job.need) && job.need >= 1 ? job.need : HAUL_DEFAULT_UNITS;
    const have = commKey ? holdUnitsFor(ctx, commKey) : 0;
    if (needsJump) {
      nextStep = `${travelPrefix} → dock at ${targetStationName} (${have}/${need} ${commName})`;
    } else if (have >= need) {
      nextStep = `In system — dock at ${targetStationName} (${dockKey}) to deliver ${need} ${commName}`;
    } else {
      nextStep = `Hold ${have}/${need} ${commName} → dock at ${targetStationName} (${dockKey})`;
    }
  } else if (kind === 'mining') {
    const commKey = typeof job.commodity === 'string' && Object.hasOwn(COMMODITIES, job.commodity) ? job.commodity : '';
    const oreName = commKey ? COMMODITIES[commKey].name : 'ore';
    const need = Number.isFinite(job.need) && job.need >= 1 ? Math.floor(job.need) : FERRY_DEFAULT_UNITS;
    const have = commKey ? holdUnitsFor(ctx, commKey) : 0;
    if (have >= need) {
      nextStep = needsJump
        ? `Quota ready (${have}/${need}) — ${travelPrefix} → dock at ${targetStationName}`
        : `Quota ready (${have}/${need} ${oreName}) — dock at ${targetStationName} (${dockKey})`;
    } else if (needsJump) {
      nextStep = `${travelPrefix} → mine ${oreName} (${have}/${need}) → dock at ${targetStationName}`;
    } else {
      nextStep = `Mine ${oreName} in ${targetSystemName} (${have}/${need} aboard) → dock at ${targetStationName}`;
    }
  } else if (kind === 'explore') {
    const lmName = cleanText(exploreSite?.landmark?.name, 'survey site');
    if (exploreVisited) {
      nextStep = needsJump
        ? `Survey witnessed — ${travelPrefix} → file at ${originStationName}`
        : `Survey witnessed — dock at ${originStationName} (${dockKey}) to file`;
    } else if (needsJump) {
      nextStep = `${travelPrefix} → survey ${lmName}`;
    } else {
      nextStep = `Survey ${lmName} in ${targetSystemName} → return to ${originStationName} to file`;
    }
  } else if (kind === 'espionage') {
    const acquired = Number.isFinite(job.progress) && job.progress >= 1;
    if (shadow) {
      const courier = cleanText(job.target, 'courier');
      if (acquired && !pursuingDeep) {
        nextStep = needsJump
          ? `Report acquired — ${travelPrefix} → file at ${originStationName}`
          : `Report acquired — dock at ${originStationName} (${dockKey}) to file`;
      } else if (needsJump) {
        nextStep = `${travelPrefix} → shadow ${courier}`;
      } else {
        nextStep = pursuingDeep
          ? `Shadow ${courier} (deep dossier) → file at ${originStationName}`
          : `Shadow ${courier} in ${targetSystemName} → file at ${originStationName}`;
      }
    } else if (acquired) {
      nextStep = needsJump
        ? `Intel aboard — ${travelPrefix} → file at ${originStationName}`
        : `Intel aboard — dock at ${originStationName} (${dockKey}) to file`;
    } else if (needsJump) {
      nextStep = `${travelPrefix} → gather intel at ${targetStationName}`;
    } else {
      nextStep = `Dock at ${targetStationName} (${dockKey}) to gather intel → file at ${originStationName}`;
    }
  } else if (kind === 'war' || kind === 'hunt' || kind === 'bounty') {
    const quarry = cleanText(job.target, kind === 'war' ? 'rival patrol' : 'target');
    nextStep = needsJump
      ? `${travelPrefix} → engage ${quarry}`
      : `Engage ${quarry} in ${targetSystemName}`;
  } else if (kind === 'patrol') {
    const obj = patrolObjective(ctx, job);
    nextStep = needsJump
      ? `${travelPrefix} → patrol lane (${obj.progress}/${obj.need})`
      : `Patrol lane (${obj.progress}/${obj.need}) in ${targetSystemName}`;
  } else if (kind === 'chain') {
    if (chainParsed && chainParsed.step === 2) {
      nextStep = needsJump
        ? `${travelPrefix} → dock at ${targetStationName}`
        : `In system — dock at ${targetStationName} (${dockKey}) to file brief`;
    } else {
      nextStep = needsJump
        ? `${travelPrefix} → file at ${targetStationName}`
        : `In system — dock at ${targetStationName} (${dockKey}) to file`;
    }
  } else if (kind === 'recovery') {
    if (job.collected === true) {
      nextStep = needsJump
        ? `Pod aboard — ${travelPrefix} → dock at ${targetStationName}`
        : `Pod aboard — dock at ${targetStationName} (${dockKey}) for payment`;
    } else if (needsJump) {
      nextStep = `${travelPrefix} → scoop recovery pod`;
    } else {
      nextStep = `Scoop recovery pod in ${targetSystemName} → return to ${targetStationName}`;
    }
  } else {
    nextStep = needsJump
      ? `${travelPrefix} → ${destinationLabel}`
      : (destinationLabel ? `Active in ${destinationLabel}` : 'Active contract');
  }

  return {
    id,
    kind,
    title,
    targetSystemId,
    targetSystemName,
    targetStationName,
    destinationLabel,
    nextStep,
    remainingSec,
    remainingLabel,
    urgent,
    payQuoted,
    needsJump,
    hops,
    hopLabel: hops != null && hops > 0 ? hopsLabel(hops) : (targetSystemId && !needsJump ? 'In system' : ''),
    isPlotted,
    canPlot,
    combatRelevant,
    isShadow: shadow,
  };
}

/** Resolve all currently accepted contracts in `ctx.world.jobs` order. */
export function resolveActiveContracts(ctx, opts = {}) {
  const jobs = ctx?.world?.jobs;
  if (!Array.isArray(jobs) || jobs.length === 0) return [];
  const out = [];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || j.state !== 'accepted') continue;
    const obj = resolveJobObjective(ctx, j, opts);
    if (obj) out.push(obj);
  }
  return out;
}

/** Group accepted contract objectives by `targetSystemId` for Galaxy Chart pins & hover. */
export function activeContractsBySystem(ctx, opts = {}) {
  const list = resolveActiveContracts(ctx, opts);
  const bySystem = new Map();
  for (let i = 0; i < list.length; i++) {
    const obj = list[i];
    if (!obj.targetSystemId) continue;
    let bucket = bySystem.get(obj.targetSystemId);
    if (!bucket) {
      bucket = [];
      bySystem.set(obj.targetSystemId, bucket);
    }
    bucket.push(obj);
  }
  return bySystem;
}
