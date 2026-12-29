/**
 * Consolidated Minable Asteroid Groups — deterministic 3–8 dense clusters per system.
 *
 * Pure data + mulberry32 — no THREE, no DOM, no Math.random, JSON-safe.
 * Every system gets a deterministic count of 3 to 8 tight, richly populated,
 * 100% minable asteroid clusters (no unminable decorative far-field blobs).
 *
 * Group 0 stays anchored at `def.field.center` (tightened to a dense navigable
 * boulder cluster), while Groups 1..(N-1) fan out cleanly across the sector
 * away from the sun, station, gates, hub, and each other so miners can click
 * any cluster on the System Map, Travel-Drive straight to it, and drop into a
 * dense field of boulders immediately ready to mine.
 */

export const ASTEROID_GROUP_MIN = 3;
export const ASTEROID_GROUP_MAX = 8;
export const ASTEROID_MINABLE_CAP = 320;
export const ASTEROID_NEAR_CAP = ASTEROID_MINABLE_CAP;
export const ASTEROID_TOTAL_CAP = ASTEROID_MINABLE_CAP;
export const ASTEROID_SCENERY_MIN_FIELDS = 0;
export const ASTEROID_SCENERY_MAX_FIELDS = 0;

const GROUP_NAMES = Object.freeze([
  'Belt Alpha',
  'Belt Beta',
  'Belt Gamma',
  'Belt Delta',
  'Belt Epsilon',
  'Belt Zeta',
  'Belt Eta',
  'Belt Theta',
]);

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fin(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function hashSeed(def) {
  let h = ((def?.worldSeed | 0) ^ 0x5a7e91c3) >>> 0;
  const id = typeof def?.id === 'string' ? def.id : '';
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  }
  return h >>> 0;
}

function sectorRadiusOf(def) {
  let maxR = 0;
  const check = (p, pad = 0) => {
    if (!Array.isArray(p) || !fin(p[0]) || !fin(p[2])) return;
    const d = Math.hypot(p[0], p[2]) + pad;
    if (d > maxR) maxR = d;
  };
  check(def?.station?.position, 600);
  check(def?.field?.center, 400);
  check(def?.hub?.position, 400);
  if (Array.isArray(def?.gates)) {
    for (let i = 0; i < def.gates.length; i++) check(def.gates[i]?.position, 400);
  }
  if (Array.isArray(def?.regions)) {
    for (let i = 0; i < def.regions.length; i++) check(def.regions[i]?.center, def.regions[i]?.radius || 0);
  }
  return maxR;
}

/**
 * Deterministic 3–8 dense minable asteroid groups for a system definition.
 * @returns {{ id: string, index: number, name: string, center: number[], radius: number, count: number, primary: boolean }[]}
 */
export function minableAsteroidGroups(def) {
  if (!def || !def.field) return [];
  const primaryCenter = Array.isArray(def.field.center) && fin(def.field.center[0]) && fin(def.field.center[2])
    ? [def.field.center[0], fin(def.field.center[1]) ? def.field.center[1] : 0, def.field.center[2]]
    : [1200, 0, -900];

  const rng = makeRng(hashSeed(def));
  const groupCount = ASTEROID_GROUP_MIN
    + Math.floor(rng() * (ASTEROID_GROUP_MAX - ASTEROID_GROUP_MIN + 1));

  const sectorR = sectorRadiusOf(def);
  const primaryDist = Math.hypot(primaryCenter[0], primaryCenter[2]);
  const x4Scale = sectorR > 5000 || primaryDist > 4000;

  // Tight, richly packed cluster radii so boulders fill the viewport on arrival.
  const baseRadius = Math.min(300, Math.max(210, fin(def.field.radius) ? def.field.radius : 260));
  const rawCounts = [];
  let sumCounts = 0;
  for (let i = 0; i < groupCount; i++) {
    const c = i === 0
      ? 42 + Math.floor(rng() * 8) // 42–49 rocks in primary belt
      : 34 + Math.floor(rng() * 12); // 34–45 rocks per additional cluster
    rawCounts.push(c);
    sumCounts += c;
  }
  // Keep total real instanced rocks within ASTEROID_MINABLE_CAP while ensuring
  // every cluster keeps at least 28 boulders.
  const counts = rawCounts.slice();
  if (sumCounts > ASTEROID_MINABLE_CAP) {
    const scale = ASTEROID_MINABLE_CAP / sumCounts;
    let used = 0;
    for (let i = 0; i < groupCount; i++) {
      counts[i] = Math.max(28, Math.floor(rawCounts[i] * scale));
      used += counts[i];
    }
    let rem = ASTEROID_MINABLE_CAP - used;
    for (let i = 0; rem > 0 && i < groupCount; i++) {
      counts[i] += 1;
      rem -= 1;
    }
    for (let i = groupCount - 1; rem < 0 && i >= 0; i--) {
      if (counts[i] > 28) {
        counts[i] -= 1;
        rem += 1;
      }
    }
  }

  // Collect avoidance anchors (station, gates, hub) so no cluster spawns on top of them.
  const avoids = [];
  if (Array.isArray(def.station?.position) && fin(def.station.position[0]) && fin(def.station.position[2])) {
    avoids.push({ x: def.station.position[0], z: def.station.position[2], minR: x4Scale ? 1800 : 660 });
  }
  if (Array.isArray(def.gates)) {
    for (let i = 0; i < def.gates.length; i++) {
      const p = def.gates[i]?.position;
      if (Array.isArray(p) && fin(p[0]) && fin(p[2])) {
        avoids.push({ x: p[0], z: p[2], minR: x4Scale ? 1300 : 440 });
      }
    }
  }
  if (Array.isArray(def.hub?.position) && fin(def.hub.position[0]) && fin(def.hub.position[2])) {
    avoids.push({ x: def.hub.position[0], z: def.hub.position[2], minR: x4Scale ? 1300 : 440 });
  }

  const sunMinR = Math.max((fin(def.sunRadius) ? def.sunRadius : 40) * 6, x4Scale ? 1800 : 420);
  const groupMinGap = x4Scale ? 4400 : 580;

  const groups = [{
    id: 'belt-0',
    index: 0,
    name: (typeof def.field.name === 'string' && def.field.name.trim()) ? def.field.name.trim() : GROUP_NAMES[0],
    center: [Math.round(primaryCenter[0]), Math.round(primaryCenter[1]), Math.round(primaryCenter[2])],
    radius: Math.round(baseRadius),
    count: counts[0],
    primary: true,
  }];

  const isClear = (x, z, r) => {
    const sunD = Math.hypot(x, z);
    if (sunD < sunMinR + r) return false;
    for (let i = 0; i < avoids.length; i++) {
      const a = avoids[i];
      if (Math.hypot(x - a.x, z - a.z) < a.minR + r) return false;
    }
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (Math.hypot(x - g.center[0], z - g.center[2]) < groupMinGap + r + g.radius) return false;
    }
    return true;
  };

  // Optional anchor: if a system authors a 'field'-kind sub-region (like Hollows Claim),
  // seed Group 1 near it when clear so sub-region expeditions yield real mining.
  const fieldRegions = Array.isArray(def.regions)
    ? def.regions.filter((r) => r && r.kind === 'field' && Array.isArray(r.center) && fin(r.center[0]) && fin(r.center[2]))
    : [];
  let regionCursor = 0;

  const baseAngle = Math.atan2(primaryCenter[2], primaryCenter[0]);
  const goldenStep = 2.39996323; // ~137.5 deg — naturally spreads 3–8 clusters around the whole sector
  const minDist = x4Scale ? 5200 : 820;
  const maxDist = x4Scale ? Math.min(23500, Math.max(17500, sectorR * 0.86)) : Math.max(2000, sectorR * 0.88);
  const ySpan = x4Scale ? 260 : 80;

  for (let i = 1; i < groupCount; i++) {
    const r = Math.round(215 + rng() * 85); // 215–300 u dense boulder clusters
    let chosen = null;

    if (regionCursor < fieldRegions.length) {
      const reg = fieldRegions[regionCursor++];
      const rx = reg.center[0] + (rng() - 0.5) * 400;
      const ry = (fin(reg.center[1]) ? reg.center[1] : 0) + (rng() - 0.5) * 80;
      const rz = reg.center[2] + (rng() - 0.5) * 400;
      if (isClear(rx, rz, r)) chosen = [rx, ry, rz];
    }

    for (let attempt = 0; !chosen && attempt < 48; attempt++) {
      const ang = baseAngle + i * goldenStep + (rng() - 0.5) * 0.65 + attempt * 0.27;
      // Mix inner (easy quick mining trips) and outer frontier belts.
      const bandT = (i % 2 === 1)
        ? (0.12 + rng() * 0.36)
        : (0.45 + rng() * 0.52);
      const dist = minDist + (maxDist - minDist) * bandT;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      const y = (rng() - 0.5) * 2 * ySpan;
      if (isClear(x, z, r)) chosen = [x, y, z];
    }

    if (!chosen) {
      const ang = baseAngle + (i / groupCount) * Math.PI * 2;
      const dist = (minDist + maxDist) * 0.5;
      chosen = [Math.cos(ang) * dist, (rng() - 0.5) * ySpan, Math.sin(ang) * dist];
    }

    groups.push({
      id: `belt-${i}`,
      index: i,
      name: GROUP_NAMES[i] || `Belt ${i + 1}`,
      center: [Math.round(chosen[0]), Math.round(chosen[1]), Math.round(chosen[2])],
      radius: r,
      count: counts[i],
      primary: false,
    });
  }

  return groups;
}

/**
 * Legacy far-scenery layout — consolidated into real minable asteroid groups
 * above so every cluster shown on the map or in space is genuinely minable.
 */
export function asteroidSceneryLayout() {
  return [];
}

/** Total real, minable 3D asteroid count across all groups in one system. */
export function asteroidMinableCount(def) {
  const groups = minableAsteroidGroups(def);
  let total = 0;
  for (let i = 0; i < groups.length; i++) total += groups[i].count;
  return Math.min(ASTEROID_MINABLE_CAP, total);
}

/** System-wide visible rock count. */
export function asteroidTotalCount(def) {
  return asteroidMinableCount(def);
}
