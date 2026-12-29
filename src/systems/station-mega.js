/**
 * X4-Scale Mega-Station Orbital Superstructure + Bespoke Per-Faction Live FX & Mass Traffic.
 *
 * For GLB mega-stations (`opts.liveFxOnly === true`), mounts faction-tailored live FX:
 *  - Bespoke `+X` runway approach beacons (`x = +365..+965`) matching each faction's
 *    architectural silhouette, geometry, color harmony, and pulse cadence (1 InstancedMesh)
 *  - Bespoke 7-lane orbital/cluster mass-traffic topologies tailored to each of the 12
 *    faction megastructure archetypes (2 InstancedMeshes: hulls + drive glows)
 *
 * When `!opts.liveFxOnly` (procedural fallback before GLBs load or for unknown factions),
 * also constructs the modular X4 orbital superstructure (counter-rotating upper/lower halo
 * rings, three radial piers, illuminated +X docking canyon, and instanced window strips).
 *
 * Zero per-frame heap allocations; deterministic seeding via `withoutGlobalRandom`;
 * clean disposal via returned `dispose()`.
 */

import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

const MASS_TRAFFIC_COUNT = 140;
const RUNWAY_PAIRS = 14;
const TWO_PI = Math.PI * 2;

const _dummy = new THREE.Object3D();
const _pos = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _color = new THREE.Color();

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

function hashId(id) {
  const s = typeof id === 'string' ? id : 'freehold';
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Evaluate a smooth C1 periodic Catmull-Rom spline over pre-allocated [x,y,z] tuples.
 * Zero heap allocations; wraps smoothly at u = 0 / 1.
 */
function sampleClosedLoop(pts, u, out) {
  const n = pts.length;
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const i1 = Math.floor(scaled) % n;
  const t = scaled - Math.floor(scaled);
  const p0 = pts[(i1 - 1 + n) % n];
  const p1 = pts[i1];
  const p2 = pts[(i1 + 1) % n];
  const p3 = pts[(i1 + 2) % n];
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * (
    (2 * p1[0]) +
    (-p0[0] + p2[0]) * t +
    (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
    (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
  );
  const y = 0.5 * (
    (2 * p1[1]) +
    (-p0[1] + p2[1]) * t +
    (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
    (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
  );
  const z = 0.5 * (
    (2 * p1[2]) +
    (-p0[2] + p2[2]) * t +
    (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 +
    (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3
  );
  out.set(x, y, z);
}

/**
 * Evaluate a crisp straight-segmented closed polyline with tight C1 quadratic-Bezier
 * corner fillets (for hexagonal corporate freight corridors). Zero heap allocations.
 */
function sampleRoundedPolyline(pts, u, out, corner = 0.11) {
  const n = pts.length;
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const idx = Math.floor(scaled) % n;
  const t = scaled - Math.floor(scaled);
  const prev = pts[(idx - 1 + n) % n];
  const curr = pts[idx];
  const next = pts[(idx + 1) % n];
  const next2 = pts[(idx + 2) % n];

  if (t < corner) {
    const s = 0.5 + 0.5 * (t / corner);
    const inv = 1 - s;
    const ax = curr[0] + (prev[0] - curr[0]) * corner;
    const ay = curr[1] + (prev[1] - curr[1]) * corner;
    const az = curr[2] + (prev[2] - curr[2]) * corner;
    const bx = curr[0] + (next[0] - curr[0]) * corner;
    const by = curr[1] + (next[1] - curr[1]) * corner;
    const bz = curr[2] + (next[2] - curr[2]) * corner;
    out.set(
      inv * inv * ax + 2 * inv * s * curr[0] + s * s * bx,
      inv * inv * ay + 2 * inv * s * curr[1] + s * s * by,
      inv * inv * az + 2 * inv * s * curr[2] + s * s * bz,
    );
    return;
  }
  if (t > 1 - corner) {
    const s = 0.5 * ((t - (1 - corner)) / corner);
    const inv = 1 - s;
    const ax = next[0] + (curr[0] - next[0]) * corner;
    const ay = next[1] + (curr[1] - next[1]) * corner;
    const az = next[2] + (curr[2] - next[2]) * corner;
    const bx = next[0] + (next2[0] - next[0]) * corner;
    const by = next[1] + (next2[1] - next[1]) * corner;
    const bz = next[2] + (next2[2] - next[2]) * corner;
    out.set(
      inv * inv * ax + 2 * inv * s * next[0] + s * s * bx,
      inv * inv * ay + 2 * inv * s * next[1] + s * s * by,
      inv * inv * az + 2 * inv * s * next[2] + s * s * bz,
    );
    return;
  }
  out.set(
    curr[0] + (next[0] - curr[0]) * t,
    curr[1] + (next[1] - curr[1]) * t,
    curr[2] + (next[2] - curr[2]) * t,
  );
}

/** Build a pre-allocated regular hexagon vertex loop at (cx, y, cz) with radius r. */
function makeHexLoop(cx, y, cz, r, phaseDeg = 30, ccw = true) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const idx = ccw ? i : (6 - i) % 6;
    const a = ((phaseDeg + idx * 60) * Math.PI) / 180;
    pts.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
  }
  return pts;
}

// ============================================================================
// PRE-ALLOCATED WAYPOINT LOOPS FOR BESPOKE FACTION TRAFFIC TOPOLOGIES
// ============================================================================

const BEAUTIFUL_NORTH_ATOLL_LOOP = [
  [260, 138, 560], [-140, 195, 595], [-435, 168, 465],
  [-635, 108, 55], [-290, 178, -145], [140, 105, 225],
];
const BEAUTIFUL_SOUTH_ATOLL_LOOP = [
  [-445, 148, -465], [-90, 215, -580], [265, 128, -555],
  [380, 168, -165], [-95, 225, -225], [-575, 92, -165],
];

const UNKNOWABLES_NW_OBELISK_STREAM = [
  [-320, -305, -535], [-320, 15, -545], [-320, 320, -535],
  [-455, 345, -355], [-585, 315, -165], [-595, -5, -165],
  [-585, -305, -165], [-455, -335, -355],
];
const UNKNOWABLES_SW_OBELISK_STREAM = [
  [-420, -305, 470], [-425, 10, 475], [-420, 320, 470],
  [-155, 345, 555], [120, 315, 610], [125, -10, 615],
  [120, -305, 610], [-155, -335, 555],
];

const CONGREGATION_NW_CLOISTER_LOOP = [
  [195, 132, 625], [-210, 102, 435], [-565, 155, 385],
  [-395, 185, 110], [35, 168, 295],
];
const CONGREGATION_SW_CLOISTER_LOOP = [
  [195, 132, -625], [35, 168, -295], [-395, 185, -110],
  [-565, 155, -385], [-210, 102, -435],
];

const VERIDIAN_OUTER_HEX = makeHexLoop(0, 126, 0, 620, 30, true);
const VERIDIAN_INNER_HEX = makeHexLoop(0, 102, 0, 385, 30, false);
const VERIDIAN_SILO_LOOP = [
  [-295, 138, -275], [-295, 138, -565], [40, 138, -565],
  [345, 138, -460], [345, 138, -215], [15, 138, -215],
];
const VERIDIAN_SPIRE_HEX = makeHexLoop(-112, 162, -128, 215, 0, true);
const VERIDIAN_SURVEY_WING_HEX = [
  [-565, 96, 85], [-425, 96, 485], [-80, 96, 565],
  [245, 96, 405], [140, 96, 135], [-265, 96, 45],
];
const VERIDIAN_CAMPUS_TRUNK = [
  [-595, 148, -140], [-215, 148, -140], [85, 148, 125],
  [545, 148, 125], [545, 148, -140], [115, 148, -140],
  [-215, 148, 165], [-595, 148, 165],
];
const VERIDIAN_TERMINAL_DECK_LOOP = [
  [165, 114, -225], [585, 114, -225], [645, 114, -95],
  [645, 114, 95], [585, 114, 225], [165, 114, 225],
];

const FERROUS_NORTH_SORTIE = [
  [585, 96, 80], [465, 106, 465], [0, 92, 628],
  [-455, 92, 455], [-265, 128, 185], [265, 116, 118],
];
const FERROUS_SOUTH_SORTIE = [
  [585, 96, -80], [265, 116, -118], [-265, 128, -185],
  [-455, 92, -455], [0, 92, -628], [465, 106, -465],
];

const FREEHOLD_WEST_COMMONS_LOOP = [
  [-525, 122, -245], [-360, 136, -85], [-115, 118, -175], [-285, 92, -345],
];
const FREEHOLD_NW_COOP_LOOP = [
  [-475, 52, 435], [-265, 86, 395], [-115, 92, 160], [-345, 32, 195],
];
const FREEHOLD_NORTH_FOUNDRY_LOOP = [
  [95, 148, 565], [265, 126, 345], [180, 118, 120], [-95, 134, 365],
];
const FREEHOLD_SOUTH_HOMESTEAD_LOOP = [
  [-110, 74, -590], [95, 88, -385], [-120, 104, -235], [-325, 70, -415],
];
const FREEHOLD_GRAND_VILLAGE_LOOP = [
  [-475, 128, -210], [-425, 68, 385], [75, 152, 545],
  [295, 112, 165], [285, 104, -185], [-90, 82, -560],
];

const REDLEDGER_ORE_CRUSHER_HAUL = [
  [-560, 215, -360], [-330, 165, -260], [-60, 128, -120],
  [40, 92, 95], [-220, 66, -40], [-480, 86, -165],
];
const REDLEDGER_SALVAGE_ROCK_HAUL = [
  [-445, -18, 495], [-220, -32, 320], [-20, -96, 130],
  [-180, -145, 220], [-395, -205, 360], [-485, -125, 465],
];
const REDLEDGER_TRIBUTE_VAULT_HAUL = [
  [95, 225, -565], [190, 165, -360], [145, 118, -135],
  [-35, 155, -220], [-55, 185, -460],
];
const REDLEDGER_OUTER_CLUSTER_HAUL = [
  [-545, 220, -355], [-435, -35, 485], [-80, -160, 280],
  [185, 175, -340], [85, 235, -575], [-240, 215, -470],
];
const REDLEDGER_CLAW_UPPER_SWEEP = [
  [280, 108, 120], [655, 88, 215], [710, 118, 0],
  [655, 88, -215], [280, 108, -120], [195, 165, 0],
];
const REDLEDGER_CLAW_LOWER_SWEEP = [
  [260, -105, -150], [630, -88, -190], [675, -105, 0],
  [630, -88, 190], [260, -105, 150], [180, -145, 0],
];

const GILDED_NORTH_VIP_PROMENADE = [
  [-575, 192, -335], [-220, 178, -460], [140, 228, -575],
  [260, 145, -240], [80, 108, -280], [-260, 128, -220],
];
const GILDED_SOUTH_VIP_PROMENADE = [
  [-495, 18, 445], [-160, 15, 495], [165, 8, 575],
  [265, -18, 260], [60, -68, 275], [-250, -55, 240],
];
const GILDED_WEST_VILLA_PROMENADE = [
  [-635, 108, 65], [-480, 138, 220], [-240, 118, 245],
  [-180, 105, -245], [-460, 128, -195], [-610, 72, -60],
];
const GILDED_FIVE_PAVILION_GALA = [
  [-570, 198, -320], [-615, 92, 65], [-485, 22, 435],
  [160, 12, 575], [310, 115, 180], [310, 115, -180], [145, 225, -565],
];

const ASSEMBLY_CLIFF_ASCENT = [
  [-120, 215, -110], [-340, 295, -225], [-610, 335, -360],
  [-615, 220, -210], [-360, 145, -140], [-180, 120, -225],
];
const ASSEMBLY_VAULT_PERIMETER = [
  [-490, 88, 180], [-420, 62, 575], [-60, 82, 645],
  [245, 76, 460], [210, 115, 165], [-190, 98, 220],
];

const LAMPLIGHTER_BONEYARD_SOUTH = [
  [-595, 38, -210], [-595, 42, -575], [-180, 48, -595],
  [110, 36, -490], [90, 44, -220], [-260, 52, -390],
];
const LAMPLIGHTER_BONEYARD_WEST = [
  [-605, 44, -340], [-615, 38, 120], [-565, 46, 445],
  [-420, 54, 415], [-440, 48, 20], [-445, 58, -320],
];

const HOLLOW_DORSAL_SPINE_DRIFT = [
  [-645, 55, -375], [-220, 145, -40], [265, 225, 335],
  [185, 165, 445], [-180, 95, 130], [-560, 10, -210],
];
const HOLLOW_PORT_SPINE_DRIFT = [
  [-655, -95, -245], [-390, -25, 10], [-45, 75, 285],
  [275, 135, 395], [325, 45, 240], [-140, -105, -165], [-570, -175, -445],
];
const HOLLOW_VENTRAL_KEEL_DRIFT = [
  [-625, -225, -365], [-210, -195, -55], [220, -115, 290],
  [110, -180, 110], [-280, -245, -195],
];
const HOLLOW_STARBOARD_VIGIL = [
  [-640, -55, -460], [-240, 35, -320], [150, 115, -80],
  [120, -65, -240], [-290, -145, -475],
];

const INDEPENDENT_WRECK_JENGA_CROSS = [
  [-495, 138, -345], [-260, 128, -90], [-250, 185, 360],
  [-395, 195, 465], [-460, 95, 110], [-520, 88, -195],
];
const INDEPENDENT_TANK_BARGE_CROSS = [
  [95, 35, -555], [210, 48, -240], [205, 118, 120],
  [175, 215, 540], [15, 195, 485], [-85, 105, 120],
  [-125, -18, -320], [-45, -135, -525],
];
const INDEPENDENT_WEST_BARGE_HAUL = [
  [-615, -45, 155], [-525, 45, -180], [-395, 135, -365],
  [-180, 95, -240], [-160, -85, -30], [-460, -165, 145],
];
const INDEPENDENT_JENGA_SLIPWAY_LOOP = [
  [-380, 188, 455], [-110, 195, 535], [165, 208, 535],
  [385, 112, 235], [480, 98, -135], [190, 125, -190], [-140, 135, 225],
];
const INDEPENDENT_TANK_WRECK_GAS = [
  [125, -12, -530], [-195, 78, -460], [-490, 135, -335],
  [-465, 12, -195], [-140, -110, -340], [70, -148, -515],
];
const INDEPENDENT_HAB_WHEEL_SCRAP = [
  [-595, -165, 85], [-260, -185, 330], [180, -165, 280],
  [285, -145, -140], [-60, -175, -340], [-385, -155, -240],
];

// ============================================================================
// 12 BESPOKE PER-FACTION LIVE-FX PROFILES + DEFAULT FALLBACK
// ============================================================================

const DEFAULT_FX_PROFILE = Object.freeze({
  id: 'default',
  trafficCount: MASS_TRAFFIC_COUNT,
  speedMin: 0.010,
  speedSpan: 0.012,
  scaleMin: 0.85,
  scaleSpan: 0.75,
  shuttleKind: 'skiff',
  hullHex: 0xcbd4df,
  glowPalette: [0x88f5ff, 0xffd288, 0xffffff, 0x6ff2e0],
  glowStretch: 1.45,
  runwayGeo: 'block',
  runwayScale: [4.5, 2.2, 2.2],
  runwayAnim: 'chase',
  runwayWaveSpeed: 3.8,
  runwayColors: [0x6ff2e0, 0xffc66e, 0xffc66e],
  runwayCurve: { z0: 70, zFlare: 40, zArch: 0, yLow: -34, yLowFlare: 20, yHigh: 44, yFlare: 26, yArch: 0 },
});

const FACTION_FX_PROFILES = Object.freeze({
  beautiful: Object.freeze({
    id: 'beautiful',
    trafficCount: 124,
    speedMin: 0.007,
    speedSpan: 0.007,
    scaleMin: 0.90,
    scaleSpan: 0.70,
    shuttleKind: 'organic',
    hullHex: 0xe4daf6,
    glowPalette: [0x7fe0a8, 0x6ff5e0, 0xb896ff, 0xfdf6ec],
    glowStretch: 1.35,
    runwayGeo: 'orb',
    runwayScale: [3.3, 3.3, 3.3],
    runwayAnim: 'breathe',
    runwayWaveSpeed: 2.4,
    runwayColors: [0x7fe0a8, 0xfdf6ec, 0x6ff5e0],
    runwayCurve: { z0: 70, zFlare: 54, zArch: 16, yLow: -32, yLowFlare: 14, yHigh: 46, yFlare: 32, yArch: 14 },
  }),
  unknowables: Object.freeze({
    id: 'unknowables',
    trafficCount: 112,
    speedMin: 0.006,
    speedSpan: 0.005,
    scaleMin: 0.85,
    scaleSpan: 0.65,
    shuttleKind: 'prism',
    hullHex: 0x1c202c,
    glowPalette: [0x6fd8e8, 0x8aa0ff, 0x9884ff, 0xf0eeff],
    glowStretch: 1.25,
    runwayGeo: 'prism',
    runwayScale: [2.6, 5.4, 2.6],
    runwayAnim: 'prism',
    runwayWaveSpeed: 2.6,
    runwayColors: [0x6fd8e8, 0xb8a8ff, 0xf0eeff],
    runwayCurve: { z0: 76, zFlare: 48, zArch: 0, yLow: -34, yLowFlare: 18, yHigh: 56, yFlare: 36, yArch: 0 },
  }),
  congregation: Object.freeze({
    id: 'congregation',
    trafficCount: 118,
    speedMin: 0.007,
    speedSpan: 0.006,
    scaleMin: 0.85,
    scaleSpan: 0.65,
    shuttleKind: 'yacht',
    hullHex: 0xa8b0b8,
    glowPalette: [0xffc466, 0xffe2a8, 0xa894ec, 0xffd280],
    glowStretch: 1.38,
    runwayGeo: 'lantern',
    runwayScale: [1.9, 4.6, 1.9],
    runwayAnim: 'candle',
    runwayWaveSpeed: 2.2,
    runwayColors: [0xffb858, 0xffe0a8, 0xa894ec],
    runwayCurve: { z0: 72, zFlare: 38, zArch: 0, yLow: -32, yLowFlare: 12, yHigh: 48, yFlare: 24, yArch: 0 },
  }),
  veridian: Object.freeze({
    id: 'veridian',
    trafficCount: 140,
    speedMin: 0.011,
    speedSpan: 0.008,
    scaleMin: 0.90,
    scaleSpan: 0.70,
    shuttleKind: 'freight',
    hullHex: 0x949e96,
    glowPalette: [0x58e4a8, 0xd8fff0, 0x70d8b0, 0xe8d898],
    glowStretch: 1.42,
    runwayGeo: 'bar',
    runwayScale: [6.0, 1.4, 2.2],
    runwayAnim: 'crisp',
    runwayWaveSpeed: 4.6,
    runwayColors: [0x58c49a, 0xd8fff0, 0x58c49a],
    runwayCurve: { z0: 70, zFlare: 32, zArch: 0, yLow: -32, yLowFlare: 10, yHigh: 44, yFlare: 18, yArch: 0 },
  }),
  ferrous: Object.freeze({
    id: 'ferrous',
    trafficCount: 132,
    speedMin: 0.013,
    speedSpan: 0.008,
    scaleMin: 0.90,
    scaleSpan: 0.65,
    shuttleKind: 'gunship',
    hullHex: 0x586068,
    glowPalette: [0xff6a38, 0xe84238, 0xffd088, 0xff824c],
    glowStretch: 1.50,
    runwayGeo: 'block',
    runwayScale: [4.2, 2.8, 2.8],
    runwayAnim: 'strobe',
    runwayWaveSpeed: 5.2,
    runwayColors: [0xe86a3a, 0xffe0b0, 0xd84638],
    runwayCurve: { z0: 70, zFlare: 28, zArch: 0, yLow: -32, yLowFlare: 12, yHigh: 46, yFlare: 20, yArch: 0 },
  }),
  freehold: Object.freeze({
    id: 'freehold',
    trafficCount: 136,
    speedMin: 0.009,
    speedSpan: 0.007,
    scaleMin: 0.85,
    scaleSpan: 0.70,
    shuttleKind: 'tug',
    hullHex: 0xd8c9a8,
    glowPalette: [0xffb858, 0xffe6b0, 0xd8f0a8, 0xe07858],
    glowStretch: 1.35,
    runwayGeo: 'lantern',
    runwayScale: [2.0, 3.2, 2.0],
    runwayAnim: 'warm',
    runwayWaveSpeed: 3.2,
    runwayColors: [0xffb454, 0xffdca0, 0xffb454],
    runwayCurve: { z0: 70, zFlare: 42, zArch: 8, yLow: -32, yLowFlare: 12, yHigh: 44, yFlare: 24, yArch: 0 },
  }),
  redledger: Object.freeze({
    id: 'redledger',
    trafficCount: 126,
    speedMin: 0.008,
    speedSpan: 0.008,
    scaleMin: 0.95,
    scaleSpan: 0.75,
    shuttleKind: 'freight',
    hullHex: 0x4c3a2e,
    glowPalette: [0xe88a34, 0xc83a2c, 0xffc06a, 0xe06a30],
    glowStretch: 1.48,
    runwayGeo: 'block',
    runwayScale: [5.2, 2.6, 2.6],
    runwayAnim: 'strobe',
    runwayWaveSpeed: 4.2,
    runwayColors: [0xd88a3a, 0xc83a2c, 0xffc06a],
    runwayCurve: { z0: 74, zFlare: 56, zArch: 0, yLow: -34, yLowFlare: 18, yHigh: 48, yFlare: 34, yArch: 0 },
  }),
  gilded: Object.freeze({
    id: 'gilded',
    trafficCount: 126,
    speedMin: 0.008,
    speedSpan: 0.005,
    scaleMin: 0.90,
    scaleSpan: 0.70,
    shuttleKind: 'yacht',
    hullHex: 0xd4b678,
    glowPalette: [0x58e0e0, 0xffe0a0, 0xf4f0e4, 0x80f0e8],
    glowStretch: 1.42,
    runwayGeo: 'prism',
    runwayScale: [2.0, 5.0, 2.0],
    runwayAnim: 'regal',
    runwayWaveSpeed: 2.8,
    runwayColors: [0xe2be74, 0x58e0e0, 0xf4ebd0],
    runwayCurve: { z0: 74, zFlare: 30, zArch: 0, yLow: -32, yLowFlare: 10, yHigh: 50, yFlare: 24, yArch: 0 },
  }),
  assembly: Object.freeze({
    id: 'assembly',
    trafficCount: 140,
    speedMin: 0.015,
    speedSpan: 0.011,
    scaleMin: 0.80,
    scaleSpan: 0.65,
    shuttleKind: 'probe',
    hullHex: 0xc2beb2,
    glowPalette: [0x4fe0e0, 0xe0863e, 0xa8f5f5, 0x58c8c8],
    glowStretch: 1.28,
    runwayGeo: 'hex',
    runwayScale: [2.6, 2.8, 2.8],
    runwayAnim: 'crisp',
    runwayWaveSpeed: 5.0,
    runwayColors: [0x4faeae, 0xd8843c, 0xa8f0f0],
    runwayCurve: { z0: 70, zFlare: 38, zArch: 0, yLow: -32, yLowFlare: 12, yHigh: 46, yFlare: 26, yArch: 0 },
  }),
  lamplighter: Object.freeze({
    id: 'lamplighter',
    trafficCount: 140,
    speedMin: 0.011,
    speedSpan: 0.008,
    scaleMin: 0.90,
    scaleSpan: 0.70,
    shuttleKind: 'freight',
    hullHex: 0xd8a83a,
    glowPalette: [0xffc864, 0xffe8b0, 0x5a9aff, 0xffb84c],
    glowStretch: 1.42,
    runwayGeo: 'block',
    runwayScale: [4.6, 2.6, 2.6],
    runwayAnim: 'chase',
    runwayWaveSpeed: 4.0,
    runwayColors: [0xffc06a, 0x5a8ae0, 0xffe8c0],
    runwayCurve: { z0: 72, zFlare: 38, zArch: 0, yLow: -32, yLowFlare: 14, yHigh: 48, yFlare: 26, yArch: 0 },
  }),
  hollow: Object.freeze({
    id: 'hollow',
    trafficCount: 64,
    speedMin: 0.0045,
    speedSpan: 0.004,
    scaleMin: 0.80,
    scaleSpan: 0.55,
    shuttleKind: 'skiff',
    hullHex: 0x584e66,
    glowPalette: [0xb8a2d4, 0xd8a86a, 0xe0d0f0, 0x9888b8],
    glowStretch: 1.35,
    runwayGeo: 'prism',
    runwayScale: [1.9, 3.8, 1.9],
    runwayAnim: 'vigil',
    runwayWaveSpeed: 1.6,
    runwayColors: [0xb09ac0, 0xd8a86a, 0xe0d0ea],
    runwayCurve: { z0: 74, zFlare: 46, zArch: 0, yLow: -32, yLowFlare: 14, yHigh: 56, yFlare: 30, yArch: 0 },
  }),
  independent: Object.freeze({
    id: 'independent',
    trafficCount: 140,
    speedMin: 0.013,
    speedSpan: 0.011,
    scaleMin: 0.85,
    scaleSpan: 0.75,
    shuttleKind: 'skiff',
    hullHex: 0x8e98a4,
    glowPalette: [0xffa54a, 0xffe8c4, 0x88d8f0, 0xff7838],
    glowStretch: 1.45,
    runwayGeo: 'block',
    runwayScale: [4.2, 2.4, 2.4],
    runwayAnim: 'chase',
    runwayWaveSpeed: 3.8,
    runwayColors: [0xffa54a, 0xffe0b0, 0x88c8e0],
    runwayCurve: { z0: 72, zFlare: 44, zArch: 6, yLow: -32, yLowFlare: 14, yHigh: 46, yFlare: 26, yArch: 0 },
  }),
});

function profileForFaction(faction) {
  return (typeof faction === 'string' && Object.hasOwn(FACTION_FX_PROFILES, faction))
    ? FACTION_FX_PROFILES[faction]
    : DEFAULT_FX_PROFILE;
}

/**
 * Sample one of 7 looping faction-tailored mass-traffic lanes around the megastructure.
 * Writes directly into `out` (zero heap allocations).
 */
function sampleTrafficLane(profile, lane, u, out) {
  const ang = u * TWO_PI;
  switch (profile.id) {
    case 'beautiful': {
      // Undulating bioluminescent reef-current waves over the turquoise lagoon
      // and meandering out around the 5 curved coral atolls (y in +40..+260).
      switch (lane) {
        case 0:
          out.set(
            -48 + Math.sin(ang) * 260,
            128 + Math.cos(ang) * 55 + Math.sin(ang * 3) * 22,
            Math.sin(ang * 2) * 220,
          );
          return;
        case 1:
          out.set(
            -70 + Math.cos(ang) * 330,
            195 + Math.sin(ang * 2) * 42 + Math.cos(ang * 3) * 18,
            Math.sin(ang) * 310 + Math.sin(ang * 2) * 72,
          );
          return;
        case 2: {
          const r = 605 + Math.sin(ang * 5 - 0.5) * 58;
          out.set(
            Math.cos(ang) * r,
            138 + Math.cos(ang * 5) * 58 + Math.sin(ang * 2) * 24,
            Math.sin(ang) * r,
          );
          return;
        }
        case 3: {
          const r = 435 + Math.cos(ang * 5) * 55;
          out.set(
            Math.cos(-ang) * r,
            104 + Math.sin(ang * 3) * 38 + Math.cos(ang * 2) * 18,
            Math.sin(-ang) * r,
          );
          return;
        }
        case 4:
          sampleClosedLoop(BEAUTIFUL_NORTH_ATOLL_LOOP, u, out);
          return;
        case 5:
          sampleClosedLoop(BEAUTIFUL_SOUTH_ATOLL_LOOP, u, out);
          return;
        default:
          out.set(
            450 + Math.cos(ang) * 225,
            158 + Math.cos(ang * 2) * 48 + Math.sin(ang) * 24,
            Math.sin(ang) * 255,
          );
          return;
      }
    }

    case 'unknowables': {
      // 4 staggered silent harmonic orbital rings (y = -260, -90, +110, +290)
      // plus vertical ascending/descending phase-light streams along outer obelisks.
      switch (lane) {
        case 0: {
          const r = 420 + Math.cos(ang * 6) * 18;
          out.set(Math.cos(-ang) * r, -260 + Math.sin(ang * 6) * 10, Math.sin(-ang) * r);
          return;
        }
        case 1: {
          const r = 585 + Math.cos(ang * 5) * 22;
          out.set(Math.cos(ang) * r, -90 + Math.sin(ang * 5) * 10, Math.sin(ang) * r);
          return;
        }
        case 2: {
          const r = 560 + Math.sin(ang * 5) * 22;
          out.set(Math.cos(-ang) * r, 110 + Math.cos(ang * 5) * 10, Math.sin(-ang) * r);
          return;
        }
        case 3: {
          const r = 395 + Math.cos(ang * 6) * 16;
          out.set(Math.cos(ang) * r, 290 + Math.sin(ang * 6) * 12, Math.sin(ang) * r);
          return;
        }
        case 4:
          sampleClosedLoop(UNKNOWABLES_NW_OBELISK_STREAM, u, out);
          return;
        case 5:
          sampleClosedLoop(UNKNOWABLES_SW_OBELISK_STREAM, u, out);
          return;
        default:
          out.set(Math.cos(ang) * 242, Math.sin(ang * 3) * 310, Math.sin(ang) * 242);
          return;
      }
    }

    case 'congregation': {
      // Serene 5-point pilgrim processional arcs between the 5 nave spires (0,72,144,216,288 deg)
      // and high gentle astrolabe halo orbits around the central spire (y = +180..+300).
      switch (lane) {
        case 0: {
          const r = 560 + 105 * Math.cos(ang * 5);
          out.set(Math.cos(ang) * r, 145 + 65 * Math.cos(ang * 5), Math.sin(ang) * r);
          return;
        }
        case 1: {
          const r = 510 + 95 * Math.cos(ang * 5);
          out.set(Math.cos(-ang) * r, 195 + 55 * Math.cos(ang * 5), Math.sin(-ang) * r);
          return;
        }
        case 2:
          out.set(Math.cos(-ang) * 285, 215 + Math.sin(ang * 5) * 22, Math.sin(-ang) * 285);
          return;
        case 3:
          out.set(Math.cos(ang) * 235, 262 + Math.cos(ang) * 32, Math.sin(ang) * 235);
          return;
        case 4:
          sampleClosedLoop(CONGREGATION_NW_CLOISTER_LOOP, u, out);
          return;
        case 5:
          sampleClosedLoop(CONGREGATION_SW_CLOISTER_LOOP, u, out);
          return;
        default:
          out.set(460 + Math.cos(ang) * 250, 162 + Math.sin(ang * 2) * 30, Math.sin(ang) * 205);
          return;
      }
    }

    case 'veridian': {
      // Crisp straight-segmented hexagonal-grid freighter transit corridors
      // across the flat corporate deck expanse (y = +90..+165), ore-silo farm & command spire.
      switch (lane) {
        case 0:
          sampleRoundedPolyline(VERIDIAN_OUTER_HEX, u, out, 0.09);
          return;
        case 1:
          sampleRoundedPolyline(VERIDIAN_INNER_HEX, u, out, 0.10);
          return;
        case 2:
          sampleRoundedPolyline(VERIDIAN_SILO_LOOP, u, out, 0.10);
          return;
        case 3:
          sampleRoundedPolyline(VERIDIAN_SPIRE_HEX, u, out, 0.11);
          return;
        case 4:
          sampleRoundedPolyline(VERIDIAN_SURVEY_WING_HEX, u, out, 0.10);
          return;
        case 5:
          sampleRoundedPolyline(VERIDIAN_CAMPUS_TRUNK, u, out, 0.09);
          return;
        default:
          sampleRoundedPolyline(VERIDIAN_TERMINAL_DECK_LOOP, u, out, 0.10);
          return;
      }
    }

    case 'ferrous': {
      // Disciplined militarized orbital defense patrol rings (r = 560..640, y = +80..-120)
      // and crisp drydock sortie loops circling the star-fortress bastions.
      switch (lane) {
        case 0:
          out.set(Math.cos(-ang) * 580, 78, Math.sin(-ang) * 580);
          return;
        case 1:
          out.set(Math.cos(ang) * 636, 64, Math.sin(ang) * 636);
          return;
        case 2:
          out.set(Math.cos(ang) * 568, -116, Math.sin(ang) * 568);
          return;
        case 3:
          out.set(Math.cos(-ang) * 620, -76, Math.sin(-ang) * 620);
          return;
        case 4:
          sampleClosedLoop(FERROUS_NORTH_SORTIE, u, out);
          return;
        case 5:
          sampleClosedLoop(FERROUS_SOUTH_SORTIE, u, out);
          return;
        default:
          out.set(Math.cos(ang) * 275, 245 + Math.sin(ang * 4) * 10, Math.sin(ang) * 275);
          return;
      }
    }

    case 'freehold': {
      // Cozy shuttle lanes connecting the 4 asymmetric homestead neighborhood clusters
      // ((-448,+48,-192), (-384,-48,+368), (+64,+64,+496), (-80,-32,-512)) & ventral farm wheel.
      switch (lane) {
        case 0:
          sampleClosedLoop(FREEHOLD_WEST_COMMONS_LOOP, u, out);
          return;
        case 1:
          sampleClosedLoop(FREEHOLD_NW_COOP_LOOP, u, out);
          return;
        case 2:
          sampleClosedLoop(FREEHOLD_NORTH_FOUNDRY_LOOP, u, out);
          return;
        case 3:
          sampleClosedLoop(FREEHOLD_SOUTH_HOMESTEAD_LOOP, u, out);
          return;
        case 4:
          sampleClosedLoop(FREEHOLD_GRAND_VILLAGE_LOOP, u, out);
          return;
        case 5:
          out.set(Math.cos(ang) * 415, -155 + Math.sin(ang * 3) * 16, Math.sin(ang) * 415);
          return;
        default:
          out.set(Math.cos(-ang) * 325, -205 + Math.cos(ang * 2) * 14, Math.sin(-ang) * 325);
          return;
      }
    }

    case 'redledger': {
      // Rugged irregular ore-barge haul routes between the central counting-house asteroid
      // and the 3 satellite asteroids ((-480,+128,-304), (-368,-112,+416), (+64,+112,-496))
      // plus sweeping around the +X forked boarding claws.
      switch (lane) {
        case 0:
          sampleClosedLoop(REDLEDGER_ORE_CRUSHER_HAUL, u, out);
          return;
        case 1:
          sampleClosedLoop(REDLEDGER_SALVAGE_ROCK_HAUL, u, out);
          return;
        case 2:
          sampleClosedLoop(REDLEDGER_TRIBUTE_VAULT_HAUL, u, out);
          return;
        case 3:
          sampleClosedLoop(REDLEDGER_OUTER_CLUSTER_HAUL, u, out);
          return;
        case 4:
          sampleClosedLoop(REDLEDGER_CLAW_UPPER_SWEEP, u, out);
          return;
        case 5:
          sampleClosedLoop(REDLEDGER_CLAW_LOWER_SWEEP, u, out);
          return;
        default: {
          const r = 285 + Math.sin(ang * 3) * 20;
          out.set(-112 + Math.cos(-ang) * r, -235 + Math.cos(ang * 2) * 18, -32 + Math.sin(-ang) * r);
          return;
        }
      }
    }

    case 'gilded': {
      // Regal yacht promenade loops gliding from the central obsidian dome palace out to all 5
      // floating VIP satellite pavilions and sweeping over the golden yacht fingers.
      switch (lane) {
        case 0:
          sampleClosedLoop(GILDED_NORTH_VIP_PROMENADE, u, out);
          return;
        case 1:
          sampleClosedLoop(GILDED_SOUTH_VIP_PROMENADE, u, out);
          return;
        case 2:
          sampleClosedLoop(GILDED_WEST_VILLA_PROMENADE, u, out);
          return;
        case 3:
          out.set(-48 + Math.cos(ang) * 355, 88 + Math.sin(ang * 5) * 18, Math.sin(ang) * 355);
          return;
        case 4:
          sampleClosedLoop(GILDED_FIVE_PAVILION_GALA, u, out);
          return;
        case 5:
          out.set(460 + Math.cos(ang) * 255, 128 + Math.cos(ang * 2) * 22, Math.sin(ang) * 175);
          return;
        default:
          out.set(-48 + Math.cos(-ang) * 375, -192 + Math.sin(ang * 6) * 14, Math.sin(-ang) * 375);
          return;
      }
    }

    case 'assembly': {
      // Buzzing recursive drone figure-8 swarms orbiting the off-center Probe Sphere (-80,+64,-48),
      // ascending the diagonal fractal hex cliff (-544,+256,-304), and weaving across data-vaults.
      switch (lane) {
        case 0:
          out.set(
            -80 + Math.cos(ang) * 245,
            64 + Math.sin(ang * 2) * 165,
            -48 + Math.sin(ang) * 245,
          );
          return;
        case 1:
          out.set(
            -80 + Math.sin(ang * 2) * 225,
            64 + Math.cos(ang) * 248,
            -48 + Math.sin(ang) * 235,
          );
          return;
        case 2:
          sampleClosedLoop(ASSEMBLY_CLIFF_ASCENT, u, out);
          return;
        case 3:
          out.set(
            -140 + Math.sin(ang) * 330,
            105 + Math.cos(ang * 3) * 38,
            355 + Math.sin(ang * 2) * 225,
          );
          return;
        case 4:
          sampleClosedLoop(ASSEMBLY_VAULT_PERIMETER, u, out);
          return;
        case 5:
          out.set(
            -90 + Math.cos(-ang) * 360,
            -175 + Math.sin(ang * 3) * 62,
            -30 + Math.sin(-ang) * 360,
          );
          return;
        default:
          out.set(
            420 + Math.cos(ang) * 205,
            128 + Math.sin(ang) * 34,
            -20 + Math.sin(ang * 2) * 165,
          );
          return;
      }
    }

    case 'lamplighter': {
      // Repair-skiff & tugboat loops threading RIGHT THROUGH the open hollow torus well
      // centered at (-96, 8, 0) (vertical dive/climb!), plus -X/-Z spare-parts boneyard shuttles.
      switch (lane) {
        case 0: {
          // Vertical dive/climb poloidal loop through hollow well at azimuth +110 deg
          const phi = 1.91986;
          const r = 285 + Math.cos(ang) * 195;
          out.set(-96 + Math.cos(phi) * r, 8 + Math.sin(ang) * 185, Math.sin(phi) * r);
          return;
        }
        case 1: {
          // Counter-flowing vertical climb/dive poloidal loop through hollow well at azimuth +60 deg
          const phi = 1.04720;
          const r = 285 + Math.cos(-ang) * 195;
          out.set(-96 + Math.cos(phi) * r, 8 + Math.sin(-ang) * 185, Math.sin(phi) * r);
          return;
        }
        case 2: {
          // Vertical dive/climb poloidal loop threading center & sweeping SW rim (-105 deg)
          const phi = -1.83260;
          const r = 290 + Math.cos(ang) * 205;
          out.set(-96 + Math.cos(phi) * r, 8 + Math.sin(ang) * 195, Math.sin(phi) * r);
          return;
        }
        case 3:
          // Dead-center vertical figure-8 threading straight through (-96, 8, 0) over N & S rims!
          out.set(
            -96 + Math.cos(ang) * 28,
            8 + Math.sin(ang * 2) * 195,
            Math.sin(ang) * 445,
          );
          return;
        case 4:
          sampleClosedLoop(LAMPLIGHTER_BONEYARD_SOUTH, u, out);
          return;
        case 5:
          sampleClosedLoop(LAMPLIGHTER_BONEYARD_WEST, u, out);
          return;
        default:
          out.set(430 + Math.cos(ang) * 215, 112 + Math.sin(ang * 2) * 20, Math.sin(ang) * 155);
          return;
      }
    }

    case 'hollow': {
      // Sparse, slow, eerie salvage/vigil drift lanes tracing diagonally along the broken
      // Leviathan backbone (-608,-112,-352) -> (+224,+80,+304) and high around snapped debris arc.
      switch (lane) {
        case 0:
          sampleClosedLoop(HOLLOW_DORSAL_SPINE_DRIFT, u, out);
          return;
        case 1:
          sampleClosedLoop(HOLLOW_PORT_SPINE_DRIFT, u, out);
          return;
        case 2:
          sampleClosedLoop(HOLLOW_VENTRAL_KEEL_DRIFT, u, out);
          return;
        case 3:
          out.set(Math.cos(-ang) * 415, 208 + Math.sin(ang * 2) * 24, Math.sin(-ang) * 415);
          return;
        case 4:
          out.set(Math.cos(ang) * 315, 245 + Math.cos(ang * 3) * 22, Math.sin(ang) * 315);
          return;
        case 5:
          sampleClosedLoop(HOLLOW_STARBOARD_VIGIL, u, out);
          return;
        default:
          out.set(450 + Math.cos(ang) * 205, 148 + Math.sin(ang * 2) * 22, Math.sin(ang) * 165);
          return;
      }
    }

    case 'independent': {
      // Lively crisscross multi-elevation scrapper traffic zipping between the shipbreaker wreck,
      // ISO container Jenga tower, propellant sphere tank farm, and floating drifter barges.
      switch (lane) {
        case 0:
          sampleClosedLoop(INDEPENDENT_WRECK_JENGA_CROSS, u, out);
          return;
        case 1:
          sampleClosedLoop(INDEPENDENT_TANK_BARGE_CROSS, u, out);
          return;
        case 2:
          sampleClosedLoop(INDEPENDENT_WEST_BARGE_HAUL, u, out);
          return;
        case 3:
          sampleClosedLoop(INDEPENDENT_JENGA_SLIPWAY_LOOP, u, out);
          return;
        case 4:
          sampleClosedLoop(INDEPENDENT_TANK_WRECK_GAS, u, out);
          return;
        case 5:
          sampleClosedLoop(INDEPENDENT_HAB_WHEEL_SCRAP, u, out);
          return;
        default:
          out.set(415 + Math.cos(ang) * 235, 118 + Math.sin(ang * 3) * 32, Math.sin(ang) * 195);
          return;
      }
    }

    default: {
      // Classic fallback orbital lanes for unknown factions / procedural fallback.
      switch (lane) {
        case 0: {
          const r = 468;
          out.set(Math.cos(ang) * r, 162 + Math.sin(ang * 3) * 8, Math.sin(ang) * r);
          return;
        }
        case 1: {
          const r = 516;
          out.set(Math.cos(-ang) * r, 188 + Math.cos(ang * 2) * 10, Math.sin(-ang) * r);
          return;
        }
        case 2: {
          const r = 486;
          out.set(Math.cos(ang) * r, -168 + Math.sin(ang * 4) * 9, Math.sin(ang) * r);
          return;
        }
        case 3:
          out.set(-140 + Math.cos(ang) * 440, -45 + Math.sin(ang * 2) * 58, 120 + Math.sin(ang) * 410);
          return;
        case 4:
          out.set(-120 + Math.cos(-ang) * 430, 55 + Math.cos(ang * 2) * 52, -140 + Math.sin(-ang) * 410);
          return;
        case 5:
          out.set(430 + Math.cos(ang) * 210, 92 + Math.sin(ang * 2) * 18, Math.sin(ang) * 135);
          return;
        default: {
          const r = 246 + Math.sin(ang * 3) * 16;
          out.set(Math.cos(ang) * r, Math.sin(ang * 2) * 215, Math.sin(ang) * r);
          return;
        }
      }
    }
  }
}

function makeRunwayGeometry(kind, unitBox, trackGeo) {
  switch (kind) {
    case 'orb':
      return trackGeo(new THREE.OctahedronGeometry(1.0, 1));
    case 'prism':
      return trackGeo(new THREE.OctahedronGeometry(1.0, 0));
    case 'lantern':
      return trackGeo(new THREE.CylinderGeometry(0.85, 1.15, 1.0, 6));
    case 'hex': {
      const g = trackGeo(new THREE.CylinderGeometry(1.0, 1.0, 1.0, 6));
      g.rotateZ(Math.PI * 0.5);
      return g;
    }
    default:
      return unitBox ?? trackGeo(new THREE.BoxGeometry(1, 1, 1));
  }
}

function makeShuttleGeometries(kind, trackGeo) {
  switch (kind) {
    case 'organic': {
      const hull = trackGeo(new THREE.OctahedronGeometry(0.72, 1));
      hull.scale(0.85, 0.55, 2.0);
      const glow = trackGeo(new THREE.OctahedronGeometry(0.58, 1));
      glow.scale(0.85, 0.65, 1.9);
      return { hull, glow };
    }
    case 'prism': {
      const hull = trackGeo(new THREE.OctahedronGeometry(0.74, 0));
      hull.scale(0.75, 1.35, 1.65);
      const glow = trackGeo(new THREE.OctahedronGeometry(0.62, 0));
      glow.scale(0.70, 1.15, 1.50);
      return { hull, glow };
    }
    case 'freight': {
      const hull = trackGeo(new THREE.BoxGeometry(0.95, 0.72, 2.5));
      const glow = trackGeo(new THREE.BoxGeometry(0.62, 0.52, 1.85));
      return { hull, glow };
    }
    case 'yacht': {
      const hull = trackGeo(new THREE.ConeGeometry(0.52, 3.0, 6));
      hull.rotateX(Math.PI * 0.5);
      const glow = trackGeo(new THREE.OctahedronGeometry(0.52, 0));
      glow.scale(0.75, 0.75, 2.2);
      return { hull, glow };
    }
    case 'probe': {
      const hull = trackGeo(new THREE.OctahedronGeometry(0.76, 0));
      hull.scale(1.0, 0.9, 1.35);
      const glow = trackGeo(new THREE.BoxGeometry(0.58, 0.58, 1.45));
      return { hull, glow };
    }
    case 'gunship': {
      const hull = trackGeo(new THREE.ConeGeometry(0.68, 2.65, 4));
      hull.rotateX(Math.PI * 0.5);
      const glow = trackGeo(new THREE.BoxGeometry(0.62, 0.48, 1.95));
      return { hull, glow };
    }
    case 'tug': {
      const hull = trackGeo(new THREE.CylinderGeometry(0.56, 0.68, 2.25, 7));
      hull.rotateX(Math.PI * 0.5);
      const glow = trackGeo(new THREE.BoxGeometry(0.58, 0.58, 1.75));
      return { hull, glow };
    }
    default: {
      const hull = trackGeo(new THREE.ConeGeometry(0.62, 2.4, 5));
      hull.rotateX(Math.PI * 0.5);
      const glow = trackGeo(new THREE.BoxGeometry(0.55, 0.55, 1.9));
      return { hull, glow };
    }
  }
}

function addBox(parent, geo, mat, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/**
 * Build the X4-scale modular superstructure + bespoke per-faction mass traffic & runway FX
 * mounted at def.station.position.
 * Returns { group, update(dt, elapsed, reducedMotion), dispose() }.
 */
export function buildMegaStationComplex(ctx, systemId, def, scheme, opts = {}) {
  const liveFxOnly = opts && opts.liveFxOnly === true;
  const profile = profileForFaction(def?.faction);
  const trafficCount = profile.trafficCount;
  const totalRunway = RUNWAY_PAIRS * 4;

  let root = null;
  let upperHalo = null;
  let lowerHalo = null;
  let runwayInst = null;
  let trafficHullInst = null;
  let trafficGlowInst = null;
  let strobeMat = null;
  let runwayMat = null;

  const ownedGeos = [];
  const ownedMats = [];
  const trackGeo = (g) => { ownedGeos.push(g); return g; };
  const trackMat = (m) => { ownedMats.push(m); return m; };

  // Pre-seeded traffic lane state (flat typed arrays, zero per-frame GC).
  const trafficLane = new Uint8Array(trafficCount);
  const trafficPhase = new Float32Array(trafficCount);
  const trafficSpeed = new Float32Array(trafficCount);
  const trafficScale = new Float32Array(trafficCount);

  // Pre-seeded runway state (flat typed arrays, zero per-frame GC).
  const runwayX = new Float32Array(totalRunway);
  const runwayY = new Float32Array(totalRunway);
  const runwayZ = new Float32Array(totalRunway);
  const runwayOrder = new Uint8Array(totalRunway);
  const runwaySignZ = new Int8Array(totalRunway);
  const runwaySignY = new Int8Array(totalRunway);

  // Precomputed linear-safe sRGB components for zero-allocation runway animation.
  const rwColA = new THREE.Color();
  const rwColB = new THREE.Color();
  const rwColC = new THREE.Color();
  const runwayNeedsMatrixAnim =
    profile.runwayAnim === 'breathe' ||
    profile.runwayAnim === 'prism' ||
    profile.runwayAnim === 'regal' ||
    profile.runwayAnim === 'vigil';
  const rwScaleX = profile.runwayScale[0];
  const rwScaleY = profile.runwayScale[1];
  const rwScaleZ = profile.runwayScale[2];
  const glowStretch = profile.glowStretch;

  withoutGlobalRandom(() => {
    const rng = makeRng(hashId(systemId) ^ 0x4d36a001);
    root = new THREE.Group();
    root.name = liveFxOnly ? 'mega-station-live-fx' : 'mega-station-complex';
    root.position.fromArray(def.station.position);

    const hullHex = scheme?.hull ?? 0x8f5b35;
    const darkHex = scheme?.dark ?? 0x2a2f38;
    const accentHex = scheme?.accent ?? 0x6ff2e0;
    const beaconHex = scheme?.beacon ?? 0xffc66e;
    const lightHex = scheme?.light ?? 0xffdfb0;
    const patchList = Array.isArray(scheme?.patch) && scheme.patch.length
      ? scheme.patch
      : [0xb4794a, 0xcab99c, 0x5d728a];

    const unitBox = !liveFxOnly ? trackGeo(new THREE.BoxGeometry(1, 1, 1)) : null;

    if (!liveFxOnly) {
    const hullMat = trackMat(new THREE.MeshStandardMaterial({
      color: hullHex,
      metalness: 0.46,
      roughness: 0.48,
    }));
    const darkMat = trackMat(new THREE.MeshStandardMaterial({
      color: darkHex,
      metalness: 0.62,
      roughness: 0.42,
    }));
    const trimMat = trackMat(new THREE.MeshStandardMaterial({
      color: patchList[0],
      metalness: 0.34,
      roughness: 0.52,
    }));
    const deckMat = trackMat(new THREE.MeshStandardMaterial({
      color: patchList[1 % patchList.length],
      metalness: 0.28,
      roughness: 0.56,
    }));
    const glassMat = trackMat(new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.85,
      metalness: 0.2,
      roughness: 0.18,
    }));
    const padGlowMat = trackMat(new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.88,
    }));
    const warmGlowMat = trackMat(new THREE.MeshBasicMaterial({
      color: lightHex,
    }));
    strobeMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xff5a36,
    }));

    const unitCyl = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 18));
    const ringTorus = trackGeo(new THREE.TorusGeometry(490, 12, 10, 84));
    const ringRail = trackGeo(new THREE.TorusGeometry(490, 2.6, 6, 84));
    const outerSpokeCyl = trackGeo(new THREE.CylinderGeometry(7.5, 9.5, 475, 10));

    // Collect crisp human-scale window light transforms for 1-draw-call InstancedMesh.
    const windowTransforms = [];
    const pushWindowCluster = (cx, cy, cz, normalAxis, countX, countY, pitchX, pitchY, w, h, warmBias = 0.72) => {
      for (let ix = 0; ix < countX; ix++) {
        for (let iy = 0; iy < countY; iy++) {
          if (rng() < 0.18) continue; // organic lit/unlit occupancy
          const ox = (ix - (countX - 1) * 0.5) * pitchX;
          const oy = (iy - (countY - 1) * 0.5) * pitchY;
          let x = cx, y = cy + oy, z = cz, ry = 0;
          if (normalAxis === 'x') {
            z += ox;
            ry = Math.PI * 0.5;
          } else {
            x += ox;
          }
          windowTransforms.push({ x, y, z, ry, w, h, warm: rng() < warmBias });
        }
      }
    };

    // =========================================================================
    // 1. COUNTER-ROTATING UPPER & LOWER ORBITAL HALO RINGS (r = 490 u, ~3.6 km)
    //    Positioned at y = +/-175 u so the +X docking canyon stays completely
    //    open and the giant ring sails directly OVER your cockpit on approach!
    // =========================================================================
    upperHalo = new THREE.Group();
    upperHalo.position.y = 175;
    const upperTorus = new THREE.Mesh(ringTorus, darkMat);
    upperTorus.rotation.x = Math.PI * 0.5;
    upperHalo.add(upperTorus);
    const upperAccent = new THREE.Mesh(ringRail, padGlowMat);
    upperAccent.rotation.x = Math.PI * 0.5;
    upperAccent.position.y = -11.5;
    upperHalo.add(upperAccent);
    const upperHub = new THREE.Mesh(unitCyl, darkMat);
    upperHub.scale.set(34, 34, 34);
    upperHalo.add(upperHub);

    lowerHalo = new THREE.Group();
    lowerHalo.position.y = -175;
    const lowerTorus = new THREE.Mesh(ringTorus, darkMat);
    lowerTorus.rotation.x = Math.PI * 0.5;
    lowerHalo.add(lowerTorus);
    const lowerHub = new THREE.Mesh(unitCyl, darkMat);
    lowerHub.scale.set(34, 32, 34);
    lowerHalo.add(lowerHub);

    // 12 monumental modular decks around the upper halo + 6 around lower halo.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rx = Math.cos(a) * 490;
      const rz = Math.sin(a) * 490;
      const mod = new THREE.Group();
      mod.position.set(rx, 0, rz);
      mod.rotation.y = -a;
      // Wide modular habitat/greenhouse hull block
      addBox(mod, unitBox, i % 2 === 0 ? trimMat : hullMat, 0, 0, 0, 38, 28, 86);
      // Glowing greenhouse/viewport skylight spine
      addBox(mod, unitBox, i % 3 === 0 ? glassMat : warmGlowMat, 0, -14.5, 0, 14, 1.8, 70);
      addBox(mod, unitBox, darkMat, 22, 6, 0, 12, 8, 56);
      // Structural radial spoke bridging outer ring straight into the axial bearing hub
      if (i % 3 === 0) {
        const spoke = new THREE.Mesh(outerSpokeCyl, darkMat);
        spoke.rotation.z = Math.PI * 0.5;
        spoke.position.set(-245, 0, 0);
        mod.add(spoke);
      }
      upperHalo.add(mod);

      if (i % 2 === 0) {
        const lmod = new THREE.Group();
        lmod.position.set(rx, 0, rz);
        lmod.rotation.y = -a;
        addBox(lmod, unitBox, hullMat, 0, 0, 0, 34, 24, 72);
        addBox(lmod, unitBox, warmGlowMat, 0, 12.5, 0, 10, 1.4, 54);
        // Three 120-deg radial spokes tying the lower halo ring into its axial hub
        if (i % 4 === 0) {
          const lspoke = new THREE.Mesh(outerSpokeCyl, darkMat);
          lspoke.rotation.z = Math.PI * 0.5;
          lspoke.position.set(-245, 0, 0);
          lmod.add(lspoke);
        }
        lowerHalo.add(lmod);
      }
    }
    root.add(upperHalo);
    root.add(lowerHalo);

    // =========================================================================
    // 2. THREE COLOSSAL RADIAL INDUSTRIAL PIERS (-X, +Z, -Z out to ~610 u)
    // =========================================================================
    const pierAngles = [Math.PI, Math.PI * 0.5, -Math.PI * 0.5];
    for (let p = 0; p < pierAngles.length; p++) {
      const a = pierAngles[p];
      const pier = new THREE.Group();
      pier.rotation.y = a;

      // Twin massive lattice truss spines bridging deep from the core (120 u) out to 580 u
      addBox(pier, unitBox, darkMat, 350, 16, 22, 460, 10, 10);
      addBox(pier, unitBox, darkMat, 350, 16, -22, 460, 10, 10);
      addBox(pier, unitBox, darkMat, 350, -16, 22, 460, 10, 10);
      addBox(pier, unitBox, darkMat, 350, -16, -22, 460, 10, 10);
      // Cross-bracing bulkheads along the spine
      for (let bx = 260; bx <= 540; bx += 70) {
        addBox(pier, unitBox, hullMat, bx, 0, 0, 16, 46, 56);
      }

      // Colossal terminal tower & silo complex at x = 500 u (matches collision pod!)
      const tower = new THREE.Mesh(unitCyl, trimMat);
      tower.position.set(500, 0, 0);
      tower.scale.set(56, 210, 56);
      pier.add(tower);
      // Ringed cargo drums + docking collar balconies
      const capTop = new THREE.Mesh(unitCyl, darkMat);
      capTop.position.set(500, 118, 0);
      capTop.scale.set(66, 26, 66);
      pier.add(capTop);
      const capBot = new THREE.Mesh(unitCyl, darkMat);
      capBot.position.set(500, -118, 0);
      capBot.scale.set(66, 26, 66);
      pier.add(capBot);
      // Solar / agrarian fin wings fanning horizontally off the terminal tower
      addBox(pier, unitBox, deckMat, 560, 22, 86, 92, 6, 110);
      addBox(pier, unitBox, deckMat, 560, 22, -86, 92, 6, 110);
      addBox(pier, unitBox, glassMat, 560, 25.5, 86, 76, 1.2, 92);
      addBox(pier, unitBox, glassMat, 560, 25.5, -86, 76, 1.2, 92);
      // Tall antenna / beacon spire reaching y = +/-340 u
      const mast = new THREE.Mesh(unitCyl, darkMat);
      mast.position.set(500, 225, 0);
      mast.scale.set(4.5, 220, 4.5);
      pier.add(mast);
      // Aviation red warning strobes at spire tips & outer wingtips
      addBox(pier, unitBox, strobeMat, 500, 338, 0, 6.5, 6.5, 6.5);
      addBox(pier, unitBox, strobeMat, 608, 24, 142, 5.5, 5.5, 5.5);
      addBox(pier, unitBox, strobeMat, 608, 24, -142, 5.5, 5.5, 5.5);

      root.add(pier);

      // Compute world-local coords for human-scale window clusters on each terminal tower.
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const tx = ca * 500;
      const tz = -sa * 500;
      pushWindowCluster(tx + 58, 0, tz, 'x', 6, 12, 11, 13, 2.2, 0.85, 0.78);
      pushWindowCluster(tx - 58, 0, tz, 'x', 6, 12, 11, 13, 2.2, 0.85, 0.78);
      pushWindowCluster(tx, 0, tz + 58, 'z', 6, 12, 11, 13, 2.2, 0.85, 0.78);
      pushWindowCluster(tx, 0, tz - 58, 'z', 6, 12, 11, 13, 2.2, 0.85, 0.78);
    }

    // =========================================================================
    // 3. HERO FLY-IN +X DOCKING CANYON & ILLUMINATED BERTH DECK (x = 250..625)
    //    A 144 u wide x 108 u tall open orbital avenue leading to the Berth Pad
    //    at x = +365 u, y = 0, z = 0.
    // =========================================================================
    const dockBay = new THREE.Group();
    dockBay.name = 'mega-docking-canyon';

    // Flanking monumental gantry walls (z = +/-84 u, inner clearance = 144 u wide!)
    for (const side of [-1, 1]) {
      const zWall = side * 84;
      addBox(dockBay, unitBox, hullMat, 440, 6, zWall, 360, 96, 24);
      addBox(dockBay, unitBox, darkMat, 440, 56, zWall, 376, 12, 32);
      addBox(dockBay, unitBox, trimMat, 440, -42, zWall, 376, 14, 32);
      // Glowing interior docking bay strip lights running the length of the canyon
      addBox(dockBay, unitBox, warmGlowMat, 440, 22, side * 71.2, 340, 2.2, 1.4);
      addBox(dockBay, unitBox, padGlowMat, 440, -24, side * 71.2, 340, 2.4, 1.4);
      // Tall exterior crane buttresses & beacon pylons flanking the mouth
      for (let gx = 300; gx <= 600; gx += 75) {
        addBox(dockBay, unitBox, darkMat, gx, 14, side * 102, 18, 128, 18);
      }
      addBox(dockBay, unitBox, strobeMat, 616, 80, side * 102, 6, 6, 6);
      addBox(dockBay, unitBox, strobeMat, 616, -54, side * 102, 6, 6, 6);

      // Dense tiny human-scale control-tower & concourse windows facing INTO the canyon!
      pushWindowCluster(440, 2, side * 71.5, 'z', 24, 5, 13.5, 11.5, 2.4, 0.8, 0.72);
    }

    // Five monumental overhead bridge arches spanning across the canyon (y = +66 u)
    for (let ax = 305; ax <= 595; ax += 72) {
      addBox(dockBay, unitBox, darkMat, ax, 68, 0, 16, 14, 196);
      addBox(dockBay, unitBox, warmGlowMat, ax, 60.5, 0, 4, 1.6, 136);
    }

    // Lower illuminated Docking Apron / Berth Deck (y = -44 u, well below y = 0 flight path)
    addBox(dockBay, unitBox, darkMat, 440, -48, 0, 360, 12, 152);
    addBox(dockBay, unitBox, deckMat, 395, -41.5, 0, 220, 2, 108);
    // Glowing landing pad chevron / berth perimeter centered at x = +365 u!
    addBox(dockBay, unitBox, padGlowMat, 365, -40.2, 42, 92, 1.0, 2.4);
    addBox(dockBay, unitBox, padGlowMat, 365, -40.2, -42, 92, 1.0, 2.4);
    addBox(dockBay, unitBox, padGlowMat, 319, -40.2, 0, 2.4, 1.0, 86);
    addBox(dockBay, unitBox, padGlowMat, 411, -40.2, 0, 2.4, 1.0, 86);
    // Illuminated airlock bulkhead doors at the back of the canyon (x = +262 u)
    // plus an anchor collar bridging back into the core (x = 136..260 u)
    addBox(dockBay, unitBox, darkMat, 198, -4, 0, 124, 56, 84);
    addBox(dockBay, unitBox, darkMat, 260, -4, 0, 16, 88, 138);
    addBox(dockBay, unitBox, glassMat, 268.5, -2, 0, 1.5, 36, 72);

    root.add(dockBay);

    // Tall central dorsal & ventral command spires rooted inside the core and
    // threading through both rotating halo hubs (y = +110..+384 and -110..-352)
    const centralMast = new THREE.Mesh(unitCyl, darkMat);
    centralMast.position.set(0, 247, 0);
    centralMast.scale.set(14, 274, 14);
    root.add(centralMast);
    addBox(root, unitBox, strobeMat, 0, 384, 0, 8, 8, 8);
    const keelMast = new THREE.Mesh(unitCyl, darkMat);
    keelMast.position.set(0, -231, 0);
    keelMast.scale.set(13, 242, 13);
    root.add(keelMast);
    addBox(root, unitBox, strobeMat, 0, -352, 0, 8, 8, 8);

    // =========================================================================
    // 4. HUMAN-SCALE WINDOW CITY (1 InstancedMesh draw call)
    // =========================================================================
    if (windowTransforms.length > 0) {
      const winMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xffffff,
      }));
      const winInst = new THREE.InstancedMesh(unitBox, winMat, windowTransforms.length);
      winInst.name = 'mega-station-windows';
      const warmCol = new THREE.Color(lightHex).multiplyScalar(1.35);
      const coolCol = new THREE.Color(accentHex).multiplyScalar(1.25);
      for (let i = 0; i < windowTransforms.length; i++) {
        const w = windowTransforms[i];
        _dummy.position.set(w.x, w.y, w.z);
        _dummy.rotation.set(0, w.ry, 0);
        _dummy.scale.set(w.w, w.h, 0.5);
        _dummy.updateMatrix();
        winInst.setMatrixAt(i, _dummy.matrix);
        winInst.setColorAt(i, w.warm ? warmCol : coolCol);
      }
      winInst.instanceMatrix.needsUpdate = true;
      if (winInst.instanceColor) winInst.instanceColor.needsUpdate = true;
      root.add(winInst);
    }
    } // end if (!liveFxOnly)

    // =========================================================================
    // 5. BESPOKE PER-FACTION +X APPROACH RUNWAY BEACONS (1 InstancedMesh)
    //    Leads cleanly from x = +965 u in to the berth at x = +365 u!
    // =========================================================================
    const rwHexA = profile.id === 'default' ? accentHex : profile.runwayColors[0];
    const rwHexB = profile.id === 'default' ? beaconHex : profile.runwayColors[1];
    const rwHexC = profile.id === 'default' ? beaconHex : profile.runwayColors[2];
    rwColA.setHex(rwHexA);
    rwColB.setHex(rwHexB);
    rwColC.setHex(rwHexC);

    const runwayGeo = makeRunwayGeometry(profile.runwayGeo, unitBox, trackGeo);
    runwayMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
    }));
    runwayInst = new THREE.InstancedMesh(runwayGeo, runwayMat, totalRunway);
    runwayInst.name = 'mega-station-runway';
    const rc = profile.runwayCurve;
    let rIdx = 0;
    for (let i = 0; i < RUNWAY_PAIRS; i++) {
      const t = i / (RUNWAY_PAIRS - 1); // 0 = far approach mouth (+965), 1 = berth (+365)
      const invT = 1 - t;
      const arch = Math.sin(t * Math.PI);
      const x = 965 - t * 600;
      const spreadZ = rc.z0 + invT * rc.zFlare + arch * rc.zArch;
      const yBot = rc.yLow - invT * rc.yLowFlare;
      const yTop = rc.yHigh + invT * rc.yFlare + arch * rc.yArch;
      for (const sz of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const y = sy < 0 ? yBot : yTop;
          const z = sz * spreadZ;
          runwayX[rIdx] = x;
          runwayY[rIdx] = y;
          runwayZ[rIdx] = z;
          runwayOrder[rIdx] = i;
          runwaySignZ[rIdx] = sz;
          runwaySignY[rIdx] = sy;
          _dummy.position.set(x, y, z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(rwScaleX, rwScaleY, rwScaleZ);
          _dummy.updateMatrix();
          runwayInst.setMatrixAt(rIdx, _dummy.matrix);
          _color.copy(i % 2 === 0 ? rwColA : rwColB);
          runwayInst.setColorAt(rIdx, _color);
          rIdx++;
        }
      }
    }
    runwayInst.instanceMatrix.needsUpdate = true;
    if (runwayInst.instanceColor) runwayInst.instanceColor.needsUpdate = true;
    root.add(runwayInst);

    // =========================================================================
    // 6. BESPOKE PER-FACTION STATION MASS TRAFFIC (2 InstancedMeshes)
    // =========================================================================
    const shuttleGeos = makeShuttleGeometries(profile.shuttleKind, trackGeo);
    const shuttleMat = trackMat(new THREE.MeshStandardMaterial({
      color: profile.hullHex,
      metalness: 0.40,
      roughness: 0.38,
    }));
    const pipMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xffffff,
    }));

    trafficHullInst = new THREE.InstancedMesh(shuttleGeos.hull, shuttleMat, trafficCount);
    trafficHullInst.name = 'mega-station-mass-traffic-hulls';
    trafficHullInst.frustumCulled = false;

    trafficGlowInst = new THREE.InstancedMesh(shuttleGeos.glow, pipMat, trafficCount);
    trafficGlowInst.name = 'mega-station-mass-traffic-lights';
    trafficGlowInst.frustumCulled = false;

    const palette = [];
    for (let i = 0; i < profile.glowPalette.length; i++) {
      const hex = (profile.id === 'default' && i === 3) ? accentHex : profile.glowPalette[i];
      palette.push(new THREE.Color(hex).multiplyScalar(1.38));
    }

    for (let i = 0; i < trafficCount; i++) {
      trafficLane[i] = i % 7;
      trafficPhase[i] = rng();
      trafficSpeed[i] = profile.speedMin + rng() * profile.speedSpan;
      trafficScale[i] = profile.scaleMin + rng() * profile.scaleSpan;
      trafficGlowInst.setColorAt(i, palette[i % palette.length]);
    }
    if (trafficGlowInst.instanceColor) trafficGlowInst.instanceColor.needsUpdate = true;

    root.add(trafficHullInst);
    root.add(trafficGlowInst);

    // Seed initial traffic transforms so frame 0 renders cleanly even when paused.
    for (let i = 0; i < trafficCount; i++) {
      const lane = trafficLane[i];
      const u = trafficPhase[i];
      sampleTrafficLane(profile, lane, u, _pos);
      sampleTrafficLane(profile, lane, (u + 0.005) % 1, _nextPos);
      const sc = trafficScale[i];
      _dummy.position.copy(_pos);
      _dummy.lookAt(_nextPos);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      trafficHullInst.setMatrixAt(i, _dummy.matrix);
      _dummy.scale.set(sc * 0.9, sc * 0.9, sc * glowStretch);
      _dummy.updateMatrix();
      trafficGlowInst.setMatrixAt(i, _dummy.matrix);
    }
    trafficHullInst.instanceMatrix.needsUpdate = true;
    trafficGlowInst.instanceMatrix.needsUpdate = true;

    ctx.scene.add(root);
  });

  function update(dt, elapsed, reducedMotion) {
    if (!root) return;
    if (!reducedMotion) {
      if (upperHalo) upperHalo.rotation.y -= 0.024 * dt;
      if (lowerHalo) lowerHalo.rotation.y += 0.016 * dt;

      // Blinking aviation hazard strobes on outer spires (fallback superstructure)
      if (strobeMat) {
        const pulse = (elapsed % 1.8) < 0.28 ? 1.8 : 0.22;
        strobeMat.color.setRGB(1.0 * pulse, 0.30 * pulse, 0.16 * pulse);
      }

      // Bespoke per-faction inward-chasing +X runway approach beacons
      if (runwayInst) {
        const wave = (elapsed * profile.runwayWaveSpeed) % RUNWAY_PAIRS;
        const anim = profile.runwayAnim;
        for (let i = 0; i < totalRunway; i++) {
          const order = runwayOrder[i];
          let d = order - wave;
          if (d < -RUNWAY_PAIRS * 0.5) d += RUNWAY_PAIRS;
          if (d > RUNWAY_PAIRS * 0.5) d -= RUNWAY_PAIRS;

          let intensity;
          let srcCol = (order & 1) === 0 ? rwColA : rwColB;

          if (anim === 'breathe') {
            const glow = Math.exp(-d * d * 0.28);
            const breath = 0.5 + 0.5 * Math.sin(elapsed * 2.1 + order * 0.55);
            const mix = 0.25 + glow * 0.55 + breath * 0.2;
            intensity = 0.52 + glow * 1.15 + breath * 0.28;
            _color.setRGB(
              (rwColA.r * (1 - mix) + rwColB.r * mix) * intensity,
              (rwColA.g * (1 - mix) + rwColB.g * mix) * intensity,
              (rwColA.b * (1 - mix) + rwColB.b * mix) * intensity,
            );
            const sc = 0.84 + glow * 0.36 + breath * 0.14;
            _dummy.position.set(runwayX[i], runwayY[i], runwayZ[i]);
            _dummy.rotation.set(0, elapsed * 0.3 * runwaySignZ[i], 0);
            _dummy.scale.set(rwScaleX * sc, rwScaleY * sc, rwScaleZ * sc);
            _dummy.updateMatrix();
            runwayInst.setMatrixAt(i, _dummy.matrix);
          } else if (anim === 'prism') {
            const glow = Math.exp(-d * d * 0.45);
            const harmonic = 0.5 + 0.5 * Math.cos(elapsed * 1.8 - order * 0.9);
            srcCol = (order % 3 === 0) ? rwColC : ((order & 1) === 0 ? rwColA : rwColB);
            intensity = 0.44 + glow * 1.50 + harmonic * 0.24;
            _color.setRGB(srcCol.r * intensity, srcCol.g * intensity, srcCol.b * intensity);
            const pulseY = 0.88 + glow * 0.36;
            _dummy.position.set(runwayX[i], runwayY[i], runwayZ[i]);
            _dummy.rotation.set(0, elapsed * 0.55 * runwaySignZ[i] + order * 0.45, 0);
            _dummy.scale.set(rwScaleX, rwScaleY * pulseY, rwScaleZ);
            _dummy.updateMatrix();
            runwayInst.setMatrixAt(i, _dummy.matrix);
          } else if (anim === 'regal') {
            const glow = Math.exp(-d * d * 0.36);
            srcCol = runwaySignY[i] < 0 ? rwColA : rwColB;
            intensity = 0.48 + glow * 1.42;
            _color.setRGB(srcCol.r * intensity, srcCol.g * intensity, srcCol.b * intensity);
            _dummy.position.set(runwayX[i], runwayY[i], runwayZ[i]);
            _dummy.rotation.set(0, elapsed * 0.35 * runwaySignZ[i] + order * 0.3, 0);
            _dummy.scale.set(rwScaleX, rwScaleY * (0.94 + glow * 0.2), rwScaleZ);
            _dummy.updateMatrix();
            runwayInst.setMatrixAt(i, _dummy.matrix);
          } else if (anim === 'vigil') {
            const glow = Math.exp(-d * d * 0.35);
            const flicker = 0.88 + 0.12 * Math.sin(elapsed * 1.9 + i * 1.3);
            srcCol = (order % 3 === 0) ? rwColB : rwColA;
            intensity = (0.24 + glow * 1.42) * flicker;
            _color.setRGB(srcCol.r * intensity, srcCol.g * intensity, srcCol.b * intensity);
            _dummy.position.set(runwayX[i], runwayY[i], runwayZ[i]);
            _dummy.rotation.set(0, elapsed * 0.22 * runwaySignZ[i], 0);
            _dummy.scale.set(rwScaleX, rwScaleY, rwScaleZ);
            _dummy.updateMatrix();
            runwayInst.setMatrixAt(i, _dummy.matrix);
          } else if (anim === 'candle') {
            const glow = Math.exp(-d * d * 0.38);
            const shimmer = 0.91 + 0.09 * Math.sin(elapsed * 4.3 + i * 1.7);
            srcCol = (order % 4 === 0 && runwaySignY[i] > 0) ? rwColC : ((order & 1) === 0 ? rwColA : rwColB);
            intensity = (0.48 + glow * 1.38) * shimmer;
            _color.setRGB(srcCol.r * intensity, srcCol.g * intensity, srcCol.b * intensity);
          } else if (anim === 'strobe') {
            const glow = Math.exp(-d * d * 0.95);
            intensity = 0.28 + glow * 1.85;
            _color.setRGB(srcCol.r * intensity, srcCol.g * intensity, srcCol.b * intensity);
          } else if (anim === 'crisp') {
            const glow = Math.exp(-d * d * 0.72);
            intensity = 0.34 + glow * 1.66;
            _color.setRGB(srcCol.r * intensity, srcCol.g * intensity, srcCol.b * intensity);
          } else {
            const glow = Math.exp(-d * d * 0.55);
            intensity = 0.38 + glow * 1.62;
            _color.setRGB(srcCol.r * intensity, srcCol.g * intensity, srcCol.b * intensity);
          }
          runwayInst.setColorAt(i, _color);
        }
        if (runwayInst.instanceColor) runwayInst.instanceColor.needsUpdate = true;
        if (runwayNeedsMatrixAnim) runwayInst.instanceMatrix.needsUpdate = true;
      }

      // Advance bespoke orbiting / cluster / hollow-well mass-traffic shuttles!
      if (trafficHullInst && trafficGlowInst) {
        for (let i = 0; i < trafficCount; i++) {
          const lane = trafficLane[i];
          let u = trafficPhase[i] + trafficSpeed[i] * dt;
          if (u >= 1) u -= 1;
          trafficPhase[i] = u;
          sampleTrafficLane(profile, lane, u, _pos);
          sampleTrafficLane(profile, lane, (u + 0.005) % 1, _nextPos);
          const sc = trafficScale[i];
          _dummy.position.copy(_pos);
          _dummy.lookAt(_nextPos);
          _dummy.scale.setScalar(sc);
          _dummy.updateMatrix();
          trafficHullInst.setMatrixAt(i, _dummy.matrix);
          _dummy.scale.set(sc * 0.9, sc * 0.9, sc * glowStretch);
          _dummy.updateMatrix();
          trafficGlowInst.setMatrixAt(i, _dummy.matrix);
        }
        trafficHullInst.instanceMatrix.needsUpdate = true;
        trafficGlowInst.instanceMatrix.needsUpdate = true;
      }
    }
  }

  function dispose() {
    if (root && root.parent) root.parent.remove(root);
    for (let i = 0; i < ownedGeos.length; i++) ownedGeos[i].dispose();
    for (let i = 0; i < ownedMats.length; i++) ownedMats[i].dispose();
    ownedGeos.length = 0;
    ownedMats.length = 0;
    root = null;
    upperHalo = null;
    lowerHalo = null;
    runwayInst = null;
    trafficHullInst = null;
    trafficGlowInst = null;
    strobeMat = null;
    runwayMat = null;
  }

  return { group: root, update, dispose };
}
