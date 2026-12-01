import { styleFor } from '../game/faction-style.js';

/**
 * Per-system celestial composition engine (Issue #432).
 *
 * Pure, deterministic, JSON-safe profile resolver. Given any system definition
 * `def` from `SYSTEMS`, `resolveCelestialProfile(def)` produces the complete
 * sky, star, hero-planet, ring, and companion-moon composition using a local
 * mulberry32 PRNG seeded solely from `def.worldSeed` (zero `Math.random()`).
 *
 * - All 7 authored systems resolve to hand-crafted signature profiles in
 *   `AUTHORED_PROFILES`.
 * - All 94 generated systems resolve through `CELESTIAL_ARCHETYPES`, weighted
 *   by `def.band` and `def.faction` so neighboring systems read as distinct
 *   places rather than cookie-cutter copies.
 */

// ---------------------------------------------------------------------------
// Deterministic PRNG & pure math/color helpers (zero Math.random, zero THREE)
// ---------------------------------------------------------------------------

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

function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str ?? 'unknown');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function dirFromAzEl(az, el) {
  const ce = Math.cos(el);
  const x = ce * Math.sin(az);
  const y = Math.sin(el);
  const z = -ce * Math.cos(az);
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function hexToRgb(hex) {
  const n = typeof hex === 'string'
    ? parseInt(hex.replace(/^#/, ''), 16)
    : (hex >>> 0);
  return [(n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function rgbToHex(r, g, b) {
  const rr = clamp(Math.round(r), 0, 255);
  const gg = clamp(Math.round(g), 0, 255);
  const bb = clamp(Math.round(b), 0, 255);
  return (rr << 16) | (gg << 8) | bb;
}

function hexToCss(hex) {
  const n = typeof hex === 'string'
    ? parseInt(hex.replace(/^#/, ''), 16)
    : (hex >>> 0);
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0');
}

function lerpHex(a, b, t) {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(lerp(ar, br, t), lerp(ag, bg, t), lerp(ab, bb, t));
}

function tintCssPalette(palette, tintHex, strength = 0.35) {
  if (tintHex == null || strength <= 0) return palette.slice();
  return palette.map((css) => {
    const base = hexToRgb(css);
    const tint = hexToRgb(tintHex);
    const mulR = (base[0] * tint[0]) / 255;
    const mulG = (base[1] * tint[1]) / 255;
    const mulB = (base[2] * tint[2]) / 255;
    return hexToCss(rgbToHex(
      lerp(base[0], mulR, strength),
      lerp(base[1], mulG, strength),
      lerp(base[2], mulB, strength),
    ));
  });
}

function wrapAngle(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

// ---------------------------------------------------------------------------
// Biome palette library (9 distinct planetary biomes)
// ---------------------------------------------------------------------------

const BIOME_PALETTES = Object.freeze({
  continental_ocean: [
    ['#2a5884', '#4d8a6e', '#c6a474'],
    ['#244c78', '#3c7a82', '#b8986c'],
    ['#2e628c', '#688c58', '#d4b482'],
  ],
  banded_gas_giant: [
    ['#c69e6a', '#e4c494', '#8e6840'],
    ['#7ea4bc', '#bcd4e4', '#4c6e88'],
    ['#b87c5a', '#dfab84', '#7a4834'],
    ['#8ca28e', '#c6d4c0', '#586c60'],
  ],
  volcanic_magma: [
    ['#361c18', '#6e2c1e', '#cc5628'],
    ['#2a181c', '#5e2422', '#b84624'],
    ['#3e2216', '#7c3a20', '#de6a32'],
  ],
  cryo_ice: [
    ['#90bfd0', '#d8eef6', '#4a7a8e'],
    ['#a4c4da', '#e2f0fa', '#6484a2'],
    ['#7eb4bc', '#c4e4ea', '#3e6e78'],
  ],
  arid_canyon: [
    ['#a85c3a', '#d48e62', '#6e3422'],
    ['#b47848', '#dcb07e', '#7c4c2a'],
    ['#98644c', '#c6987a', '#643e30'],
  ],
  cratered_barren: [
    ['#545864', '#7e8492', '#343842'],
    ['#685e58', '#968a80', '#403a36'],
    ['#3e4252', '#646a7e', '#242632'],
  ],
  shattered_world: [
    ['#3c3448', '#6a587a', '#221c2a'],
    ['#48363a', '#7c5658', '#2a1e22'],
    ['#343e4c', '#586c82', '#1e242e'],
  ],
  living_bioluminescent: [
    ['#244a5c', '#54a890', '#b8e8d4'],
    ['#2c3c68', '#6886c4', '#98e4c4'],
    ['#1e444e', '#489888', '#8ae0e8'],
  ],
  ecumenopolis: [
    ['#3c444c', '#687684', '#262c34'],
    ['#424844', '#74847a', '#2a302e'],
    ['#4a443c', '#827868', '#2e2a24'],
  ],
});

const NO_RINGS = Object.freeze({
  style: 'none',
  innerMult: 0,
  outerMult: 0,
  colorA: 0x000000,
  colorB: 0x000000,
  opacity: 0,
});

// ---------------------------------------------------------------------------
// 7 Hand-Crafted Authored System Signature Profiles
// ---------------------------------------------------------------------------

export const AUTHORED_PROFILES = Object.freeze({
  freehold: Object.freeze({
    archetype: 'freehold_ringed_temperate',
    star: Object.freeze({
      kind: 'main_sequence',
      color: 0xffe0b0,
      secondaryColor: 0xffb86c,
      angularScale: 1.06,
      az: 0.62,
      el: 0.38,
      companionOffset: Object.freeze([0, 0]),
      companionScale: 0,
      keyIntensityScale: 1.05,
    }),
    hero: Object.freeze({
      biome: 'continental_ocean',
      palette: Object.freeze(['#2e5b88', '#4e8a6e', '#c8a878']),
      atmoColor: 0x6ec0ff,
      sunsetColor: 0xff8244,
      atmoStrength: 0.95,
      hasClouds: true,
      cloudTint: 0xfff8ee,
      nightLightDensity: 0.85,
      emissiveKind: 'cities',
      az: 0.62 - 1.68, // dramatic crescent framing (-1.68 phaseAngle)
      el: -0.26,
      dist: 3450,
      radius: 1420,
      tiltZ: 0.28,
      tiltX: 0.14,
      spinSpeed: 0.0038,
      rings: Object.freeze({
        style: 'icy_wide',
        innerMult: 1.32,
        outerMult: 2.22,
        colorA: 0xe6d4b8,
        colorB: 0xb49670,
        opacity: 0.56,
      }),
    }),
    moons: Object.freeze([
      Object.freeze({
        biome: 'cratered_barren',
        palette: Object.freeze(['#6c7078', '#969aa4', '#444850']),
        atmoColor: 0x98aac0,
        sunsetColor: 0xc8a484,
        atmoStrength: 0,
        hasClouds: false,
        emissiveKind: 'none',
        az: 0.62 - 1.68 + 1.24,
        el: 0.22,
        dist: 6900,
        radius: 360,
        tiltZ: 0.12,
        spinSpeed: 0.0062,
      }),
      Object.freeze({
        biome: 'cryo_ice',
        palette: Object.freeze(['#94b8cc', '#d4e8f4', '#587c92']),
        atmoColor: 0x8cd0ff,
        sunsetColor: 0xdca884,
        atmoStrength: 0.28,
        hasClouds: false,
        emissiveKind: 'none',
        az: 0.62 - 1.68 - 1.42,
        el: -0.06,
        dist: 9400,
        radius: 290,
        tiltZ: 0.34,
        spinSpeed: 0.0074,
      }),
    ]),
    sky: Object.freeze({
      band: 0,
      faction: 'freehold',
      mood: 'warm',
      nebulaPrimary: 0x263c5e,
      nebulaSecondary: 0x6b4b32,
      dustColor: 0x3b2c22,
      nebulaDensity: 0.62,
      dustLaneTilt: 0.34,
      dustLaneYaw: 0.85,
      starRichness: 1.15,
    }),
  }),

  veridian: Object.freeze({
    archetype: 'veridian_glacial_ring',
    star: Object.freeze({
      kind: 'main_sequence',
      color: 0xcfe8ff,
      secondaryColor: 0x7ae2d0,
      angularScale: 0.96,
      az: -0.78,
      el: 0.44,
      companionOffset: Object.freeze([0, 0]),
      companionScale: 0,
      keyIntensityScale: 1.04,
    }),
    hero: Object.freeze({
      biome: 'cryo_ice',
      palette: Object.freeze(['#8cc0d0', '#dcf0f8', '#467a8c']),
      atmoColor: 0x6ae0c2,
      sunsetColor: 0xd8a888,
      atmoStrength: 0.9,
      hasClouds: true,
      cloudTint: 0xe8f8ff,
      nightLightDensity: 0.48,
      emissiveKind: 'cities',
      az: -0.78 + 1.56,
      el: -0.22,
      dist: 3350,
      radius: 1540,
      tiltZ: -0.24,
      tiltX: 0.18,
      spinSpeed: 0.0034,
      rings: Object.freeze({
        style: 'icy_wide',
        innerMult: 1.28,
        outerMult: 2.34,
        colorA: 0xdaf4fa,
        colorB: 0x64b2be,
        opacity: 0.62,
      }),
    }),
    moons: Object.freeze([
      Object.freeze({
        biome: 'cratered_barren',
        palette: Object.freeze(['#586470', '#8694a0', '#323a44']),
        atmoColor: 0x7cb8c8,
        sunsetColor: 0xb0a498,
        atmoStrength: 0,
        hasClouds: false,
        emissiveKind: 'none',
        az: -0.78 + 1.56 + 1.18,
        el: 0.18,
        dist: 6600,
        radius: 310,
        tiltZ: 0.09,
        spinSpeed: 0.0068,
      }),
      Object.freeze({
        biome: 'ecumenopolis',
        palette: Object.freeze(['#3a4a48', '#6c8880', '#24302e']),
        atmoColor: 0x58c49a,
        sunsetColor: 0x98c4b0,
        atmoStrength: 0.34,
        hasClouds: false,
        emissiveKind: 'cities',
        az: -0.78 + 1.56 - 1.28,
        el: -0.11,
        dist: 8700,
        radius: 380,
        tiltZ: -0.18,
        spinSpeed: 0.0054,
      }),
    ]),
    sky: Object.freeze({
      band: 0,
      faction: 'veridian',
      mood: 'cold',
      nebulaPrimary: 0x1c4452,
      nebulaSecondary: 0x2c6862,
      dustColor: 0x1a2c38,
      nebulaDensity: 0.56,
      dustLaneTilt: -0.42,
      dustLaneYaw: 2.1,
      starRichness: 1.08,
    }),
  }),

  redmarch: Object.freeze({
    archetype: 'redmarch_volcanic_giant',
    star: Object.freeze({
      kind: 'red_giant',
      color: 0xff8a68,
      secondaryColor: 0xd63620,
      angularScale: 1.58,
      az: 2.12,
      el: 0.28,
      companionOffset: Object.freeze([0, 0]),
      companionScale: 0,
      keyIntensityScale: 0.96,
    }),
    hero: Object.freeze({
      biome: 'volcanic_magma',
      palette: Object.freeze(['#3a1c18', '#782c1c', '#d65828']),
      atmoColor: 0xe86c42,
      sunsetColor: 0xff4c24,
      atmoStrength: 0.74,
      hasClouds: true,
      cloudTint: 0xc88a72,
      nightLightDensity: 0.9,
      emissiveKind: 'magma',
      az: 2.12 - 1.54,
      el: -0.24,
      dist: 3600,
      radius: 1380,
      tiltZ: 0.36,
      tiltX: -0.12,
      spinSpeed: 0.0042,
      rings: Object.freeze({
        style: 'dusty_narrow',
        innerMult: 1.38,
        outerMult: 1.84,
        colorA: 0xc06e4a,
        colorB: 0x6e3222,
        opacity: 0.48,
      }),
    }),
    moons: Object.freeze([
      Object.freeze({
        biome: 'arid_canyon',
        palette: Object.freeze(['#9e5438', '#cc8258', '#622e1e']),
        atmoColor: 0xd87a52,
        sunsetColor: 0xf05830,
        atmoStrength: 0.32,
        hasClouds: false,
        emissiveKind: 'none',
        az: 2.12 - 1.54 + 1.3,
        el: 0.16,
        dist: 6800,
        radius: 340,
        tiltZ: 0.24,
        spinSpeed: 0.0058,
      }),
      Object.freeze({
        biome: 'cratered_barren',
        palette: Object.freeze(['#5a4846', '#846e68', '#342826']),
        atmoColor: 0xa87664,
        sunsetColor: 0xc86444,
        atmoStrength: 0,
        hasClouds: false,
        emissiveKind: 'none',
        az: 2.12 - 1.54 - 1.36,
        el: -0.09,
        dist: 9200,
        radius: 260,
        tiltZ: -0.14,
        spinSpeed: 0.0082,
      }),
    ]),
    sky: Object.freeze({
      band: 1,
      faction: 'redledger',
      mood: 'warm',
      nebulaPrimary: 0x5c2220,
      nebulaSecondary: 0x864228,
      dustColor: 0x381816,
      nebulaDensity: 0.68,
      dustLaneTilt: 0.52,
      dustLaneYaw: -1.15,
      starRichness: 0.96,
    }),
  }),

  hollowreach: Object.freeze({
    archetype: 'hollowreach_shattered_binary',
    star: Object.freeze({
      kind: 'binary_pair',
      color: 0xa68ec4,
      secondaryColor: 0xe69854,
      angularScale: 0.88,
      az: -2.06,
      el: 0.34,
      companionOffset: Object.freeze([0.16, -0.07]),
      companionScale: 0.62,
      keyIntensityScale: 0.88,
    }),
    hero: Object.freeze({
      biome: 'shattered_world',
      palette: Object.freeze(['#3d3448', '#685678', '#221c2c']),
      atmoColor: 0x8e78b0,
      sunsetColor: 0xd47858,
      atmoStrength: 0.38,
      hasClouds: false,
      cloudTint: 0x9e92b4,
      nightLightDensity: 0.82,
      emissiveKind: 'core_rift',
      az: -2.06 + 1.62,
      el: -0.2,
      dist: 3550,
      radius: 1260,
      tiltZ: -0.44,
      tiltX: 0.22,
      spinSpeed: 0.0031,
      rings: Object.freeze({
        style: 'debris_arc',
        innerMult: 1.24,
        outerMult: 2.08,
        colorA: 0xa290b0,
        colorB: 0x524662,
        opacity: 0.56,
      }),
    }),
    moons: Object.freeze([
      Object.freeze({
        biome: 'cratered_barren',
        palette: Object.freeze(['#4c4658', '#746c84', '#2a2632']),
        atmoColor: 0x7c7098,
        sunsetColor: 0xb08070,
        atmoStrength: 0,
        hasClouds: false,
        emissiveKind: 'none',
        az: -2.06 + 1.62 + 1.15,
        el: 0.14,
        dist: 7600,
        radius: 300,
        tiltZ: 0.31,
        spinSpeed: 0.0064,
      }),
    ]),
    sky: Object.freeze({
      band: 2,
      faction: 'hollow',
      mood: 'cold',
      nebulaPrimary: 0x382a4c,
      nebulaSecondary: 0x5c3e4c,
      dustColor: 0x221a2e,
      nebulaDensity: 0.5,
      dustLaneTilt: -0.28,
      dustLaneYaw: 1.4,
      starRichness: 0.84,
    }),
  }),

  hush: Object.freeze({
    archetype: 'hush_dwarf_eclipse',
    star: Object.freeze({
      kind: 'white_dwarf',
      color: 0xdce6ff,
      secondaryColor: 0x7c72a8,
      angularScale: 0.44,
      az: 0.24,
      el: 0.16,
      companionOffset: Object.freeze([0, 0]),
      companionScale: 0,
      keyIntensityScale: 0.80,
    }),
    hero: Object.freeze({
      biome: 'cratered_barren',
      palette: Object.freeze(['#1e1b26', '#343042', '#121018']),
      atmoColor: 0x8890b8,
      sunsetColor: 0x5a5880,
      atmoStrength: 0,
      hasClouds: false,
      cloudTint: 0x8a92b0,
      nightLightDensity: 0,
      emissiveKind: 'none',
      az: 0.24 - 2.28, // stark eclipsed obsidian crescent
      el: -0.14,
      dist: 3900,
      radius: 1220,
      tiltZ: 0.16,
      tiltX: -0.08,
      spinSpeed: 0.0024,
      rings: NO_RINGS,
    }),
    moons: Object.freeze([
      Object.freeze({
        biome: 'cratered_barren',
        palette: Object.freeze(['#2c2a36', '#4a4658', '#181620']),
        atmoColor: 0x6a6e8a,
        sunsetColor: 0x4c4a64,
        atmoStrength: 0,
        hasClouds: false,
        emissiveKind: 'none',
        az: 0.24 + 1.55,
        el: 0.19,
        dist: 10800,
        radius: 220,
        tiltZ: 0.05,
        spinSpeed: 0.0042,
      }),
    ]),
    sky: Object.freeze({
      band: 3,
      faction: 'hollow',
      mood: 'cold',
      nebulaPrimary: 0x222038,
      nebulaSecondary: 0x342c4c,
      dustColor: 0x141222,
      nebulaDensity: 0.28,
      dustLaneTilt: 0.18,
      dustLaneYaw: -2.4,
      starRichness: 0.62,
    }),
  }),

  verge: Object.freeze({
    archetype: 'verge_singularity',
    star: Object.freeze({
      kind: 'singularity',
      color: 0xd8a8ff,
      secondaryColor: 0xf0b858,
      angularScale: 1.18,
      az: -1.18,
      el: 0.26,
      companionOffset: Object.freeze([0, 0]),
      companionScale: 0,
      keyIntensityScale: 0.78,
    }),
    hero: Object.freeze({
      biome: 'shattered_world',
      palette: Object.freeze(['#1c1824', '#382c44', '#100d16']),
      atmoColor: 0x765ca0,
      sunsetColor: 0xc89050,
      atmoStrength: 0.22,
      hasClouds: false,
      cloudTint: 0x6e6088,
      nightLightDensity: 0.55,
      emissiveKind: 'core_rift',
      az: -1.18 + 1.88,
      el: -0.28,
      dist: 4100,
      radius: 1180,
      tiltZ: 0.52,
      tiltX: 0.12,
      spinSpeed: 0.0018,
      rings: NO_RINGS,
    }),
    moons: Object.freeze([]),
    sky: Object.freeze({
      band: 4,
      faction: 'hollow',
      mood: 'cold',
      nebulaPrimary: 0x181224,
      nebulaSecondary: 0x2c1e3c,
      dustColor: 0x0e0b16,
      nebulaDensity: 0.14,
      dustLaneTilt: -0.62,
      dustLaneYaw: 0.4,
      starRichness: 0.45,
    }),
  }),

  veil: Object.freeze({
    archetype: 'veil_unknowable_locus',
    star: Object.freeze({
      kind: 'veil_locus',
      color: 0x6fd8e8,
      secondaryColor: 0x7a5cff,
      angularScale: 0.94,
      az: 1.44,
      el: 0.32,
      companionOffset: Object.freeze([0, 0]),
      companionScale: 0,
      keyIntensityScale: 0.84,
    }),
    hero: Object.freeze({
      biome: 'living_bioluminescent',
      palette: Object.freeze(['#1c2848', '#3c6898', '#6fd8e8']),
      atmoColor: 0x6fd8e8,
      sunsetColor: 0x8a68ff,
      atmoStrength: 0.92,
      hasClouds: true,
      cloudTint: 0xb8ecff,
      nightLightDensity: 0.95,
      emissiveKind: 'biolum',
      az: 1.44 - 1.62,
      el: -0.18,
      dist: 3500,
      radius: 1320,
      tiltZ: -0.32,
      tiltX: 0.24,
      spinSpeed: 0.0044,
      rings: Object.freeze({
        style: 'ionized',
        innerMult: 1.36,
        outerMult: 2.12,
        colorA: 0x6fd8e8,
        colorB: 0x7a5cff,
        opacity: 0.62,
      }),
    }),
    moons: Object.freeze([
      Object.freeze({
        biome: 'living_bioluminescent',
        palette: Object.freeze(['#24325a', '#5278b8', '#8ae8f4']),
        atmoColor: 0x8aa0ff,
        sunsetColor: 0x6fd8e8,
        atmoStrength: 0.48,
        hasClouds: false,
        emissiveKind: 'biolum',
        az: 1.44 - 1.62 + 1.32,
        el: 0.24,
        dist: 7800,
        radius: 280,
        tiltZ: 0.22,
        spinSpeed: 0.0072,
      }),
    ]),
    sky: Object.freeze({
      band: 3,
      faction: 'unknowables',
      mood: 'cold',
      nebulaPrimary: 0x1e2658,
      nebulaSecondary: 0x2c6478,
      dustColor: 0x12162e,
      nebulaDensity: 0.44,
      dustLaneTilt: 0.74,
      dustLaneYaw: -0.92,
      starRichness: 0.76,
    }),
  }),
});

// ---------------------------------------------------------------------------
// 11 Distinct Generated System Archetypes
// ---------------------------------------------------------------------------

export const CELESTIAL_ARCHETYPES = Object.freeze({
  low_orbit_ringed_giant: Object.freeze({
    id: 'low_orbit_ringed_giant',
    starKinds: Object.freeze(['main_sequence']),
    heroBiomes: Object.freeze(['banded_gas_giant']),
    ringChance: 1.0,
    ringStyles: Object.freeze(['icy_wide', 'dusty_narrow']),
    moonRange: Object.freeze([2, 3]),
    moonBiomes: Object.freeze(['cryo_ice', 'cratered_barren', 'arid_canyon']),
    heroDistRange: Object.freeze([3150, 3850]),
    heroRadiusRange: Object.freeze([1420, 1740]),
    angularScaleRange: Object.freeze([0.88, 1.15]),
    keyIntensityRange: Object.freeze([0.96, 1.08]),
  }),

  close_binary_horizon: Object.freeze({
    id: 'close_binary_horizon',
    starKinds: Object.freeze(['binary_pair']),
    heroBiomes: Object.freeze(['continental_ocean', 'arid_canyon']),
    ringChance: 0.16,
    ringStyles: Object.freeze(['dusty_narrow', 'icy_wide']),
    moonRange: Object.freeze([1, 2]),
    moonBiomes: Object.freeze(['cratered_barren', 'arid_canyon', 'cryo_ice']),
    heroDistRange: Object.freeze([3350, 4100]),
    heroRadiusRange: Object.freeze([1160, 1440]),
    angularScaleRange: Object.freeze([0.82, 1.06]),
    keyIntensityRange: Object.freeze([0.94, 1.1]),
  }),

  volcanic_scorched_basin: Object.freeze({
    id: 'volcanic_scorched_basin',
    starKinds: Object.freeze(['main_sequence', 'red_giant']),
    heroBiomes: Object.freeze(['volcanic_magma']),
    ringChance: 0.18,
    ringStyles: Object.freeze(['dusty_narrow', 'debris_arc']),
    moonRange: Object.freeze([0, 2]),
    moonBiomes: Object.freeze(['cratered_barren', 'arid_canyon']),
    heroDistRange: Object.freeze([3250, 4050]),
    heroRadiusRange: Object.freeze([1140, 1460]),
    angularScaleRange: Object.freeze([1.05, 1.48]),
    keyIntensityRange: Object.freeze([0.92, 1.04]),
  }),

  ice_giant_moon_chain: Object.freeze({
    id: 'ice_giant_moon_chain',
    starKinds: Object.freeze(['main_sequence', 'white_dwarf']),
    heroBiomes: Object.freeze(['cryo_ice']),
    ringChance: 0.42,
    ringStyles: Object.freeze(['icy_wide']),
    moonRange: Object.freeze([2, 3]),
    moonBiomes: Object.freeze(['cryo_ice', 'cratered_barren', 'shattered_world']),
    heroDistRange: Object.freeze([3300, 4000]),
    heroRadiusRange: Object.freeze([1320, 1620]),
    angularScaleRange: Object.freeze([0.52, 0.96]),
    keyIntensityRange: Object.freeze([0.84, 1.02]),
  }),

  shattered_debris_arc: Object.freeze({
    id: 'shattered_debris_arc',
    starKinds: Object.freeze(['white_dwarf', 'binary_pair', 'main_sequence']),
    heroBiomes: Object.freeze(['shattered_world']),
    ringChance: 0.78,
    ringStyles: Object.freeze(['debris_arc']),
    moonRange: Object.freeze([1, 2]),
    moonBiomes: Object.freeze(['cratered_barren', 'shattered_world']),
    heroDistRange: Object.freeze([3400, 4150]),
    heroRadiusRange: Object.freeze([1100, 1380]),
    angularScaleRange: Object.freeze([0.55, 1.02]),
    keyIntensityRange: Object.freeze([0.82, 0.96]),
  }),

  twin_tidally_locked: Object.freeze({
    id: 'twin_tidally_locked',
    starKinds: Object.freeze(['main_sequence', 'binary_pair']),
    heroBiomes: Object.freeze(['continental_ocean', 'arid_canyon']),
    ringChance: 0.0,
    ringStyles: Object.freeze(['none']),
    moonRange: Object.freeze([1, 2]),
    moonBiomes: Object.freeze(['arid_canyon', 'cryo_ice', 'continental_ocean']),
    heroDistRange: Object.freeze([3450, 4200]),
    heroRadiusRange: Object.freeze([1180, 1420]),
    angularScaleRange: Object.freeze([0.88, 1.12]),
    keyIntensityRange: Object.freeze([0.94, 1.06]),
    twinSister: true,
  }),

  dying_red_giant_vista: Object.freeze({
    id: 'dying_red_giant_vista',
    starKinds: Object.freeze(['red_giant']),
    heroBiomes: Object.freeze(['arid_canyon', 'cratered_barren']),
    ringChance: 0.0,
    ringStyles: Object.freeze(['none']),
    moonRange: Object.freeze([1, 2]),
    moonBiomes: Object.freeze(['cratered_barren', 'volcanic_magma']),
    heroDistRange: Object.freeze([3500, 4300]),
    heroRadiusRange: Object.freeze([1120, 1440]),
    angularScaleRange: Object.freeze([1.48, 1.88]),
    keyIntensityRange: Object.freeze([0.9, 1.02]),
  }),

  deep_rim_pulsar_remnant: Object.freeze({
    id: 'deep_rim_pulsar_remnant',
    starKinds: Object.freeze(['pulsar']),
    heroBiomes: Object.freeze(['cratered_barren', 'shattered_world']),
    ringChance: 0.25,
    ringStyles: Object.freeze(['ionized']),
    moonRange: Object.freeze([0, 1]),
    moonBiomes: Object.freeze(['cratered_barren']),
    heroDistRange: Object.freeze([3650, 4400]),
    heroRadiusRange: Object.freeze([1080, 1340]),
    angularScaleRange: Object.freeze([0.44, 0.62]),
    keyIntensityRange: Object.freeze([0.8, 0.92]),
  }),

  living_sanctuary_world: Object.freeze({
    id: 'living_sanctuary_world',
    starKinds: Object.freeze(['main_sequence']),
    heroBiomes: Object.freeze(['living_bioluminescent']),
    ringChance: 0.25,
    ringStyles: Object.freeze(['ionized', 'icy_wide']),
    moonRange: Object.freeze([1, 2]),
    moonBiomes: Object.freeze(['cryo_ice', 'living_bioluminescent', 'cratered_barren']),
    heroDistRange: Object.freeze([3250, 3900]),
    heroRadiusRange: Object.freeze([1260, 1520]),
    angularScaleRange: Object.freeze([0.9, 1.12]),
    keyIntensityRange: Object.freeze([0.94, 1.06]),
  }),

  ecumenopolis_foundry: Object.freeze({
    id: 'ecumenopolis_foundry',
    starKinds: Object.freeze(['main_sequence', 'binary_pair']),
    heroBiomes: Object.freeze(['ecumenopolis']),
    ringChance: 0.15,
    ringStyles: Object.freeze(['dusty_narrow']),
    moonRange: Object.freeze([1, 2]),
    moonBiomes: Object.freeze(['cratered_barren', 'ecumenopolis', 'arid_canyon']),
    heroDistRange: Object.freeze([3200, 3850]),
    heroRadiusRange: Object.freeze([1280, 1560]),
    angularScaleRange: Object.freeze([0.88, 1.12]),
    keyIntensityRange: Object.freeze([0.96, 1.08]),
  }),

  void_singularity_rim: Object.freeze({
    id: 'void_singularity_rim',
    starKinds: Object.freeze(['singularity']),
    heroBiomes: Object.freeze(['cratered_barren', 'shattered_world']),
    ringChance: 0.0,
    ringStyles: Object.freeze(['none']),
    moonRange: Object.freeze([0, 1]),
    moonBiomes: Object.freeze(['cratered_barren']),
    heroDistRange: Object.freeze([3800, 4500]),
    heroRadiusRange: Object.freeze([1080, 1320]),
    angularScaleRange: Object.freeze([1.02, 1.28]),
    keyIntensityRange: Object.freeze([0.76, 0.84]),
  }),
});

const ARCHETYPE_IDS = Object.freeze(Object.keys(CELESTIAL_ARCHETYPES));

/**
 * Compute band- and faction-aware archetype weights so adjacent systems feel
 * genuinely varied while honoring galactic band progression and faction tone.
 */
function weightsForSystem(def) {
  const band = Number.isFinite(def?.band) ? def.band : 1;
  const faction = def?.faction ?? 'independent';

  // Base weights by band (core/mid richer in habitable & ringed worlds;
  // deep rim richer in dying giants, pulsars, shattered arcs, singularities).
  const w = {
    low_orbit_ringed_giant: band <= 2 ? 1.5 : 1.0,
    close_binary_horizon: band <= 2 ? 1.6 : 1.1,
    volcanic_scorched_basin: 1.2,
    ice_giant_moon_chain: band >= 2 ? 1.4 : 1.0,
    shattered_debris_arc: band >= 2 ? 1.4 : 0.7,
    twin_tidally_locked: band <= 2 ? 1.6 : 0.85,
    dying_red_giant_vista: band >= 2 ? 1.5 : 0.9,
    deep_rim_pulsar_remnant: band >= 3 ? 1.85 : band === 2 ? 0.55 : 0.0,
    living_sanctuary_world: band <= 2 ? 0.45 : 0.25,
    ecumenopolis_foundry: band <= 1 ? 1.6 : band === 2 ? 1.1 : 0.35,
    void_singularity_rim: band >= 4 ? 0.95 : band === 3 ? 0.45 : 0.0,
  };

  // Faction affinity modifiers.
  if (faction === 'beautiful') {
    w.living_sanctuary_world += 6.0;
    w.ice_giant_moon_chain += 0.6;
    w.volcanic_scorched_basin *= 0.2;
    w.ecumenopolis_foundry = 0;
  } else if (faction === 'veridian' || faction === 'gilded' || faction === 'ferrous') {
    w.ecumenopolis_foundry += band <= 2 ? 2.4 : 0.8;
    w.ice_giant_moon_chain += 0.5;
    w.low_orbit_ringed_giant += 0.3;
  } else if (faction === 'redledger') {
    w.volcanic_scorched_basin += 1.6;
    w.dying_red_giant_vista += 1.2;
    w.shattered_debris_arc += 0.9;
    w.living_sanctuary_world *= 0.15;
  } else if (faction === 'freehold') {
    w.twin_tidally_locked += 0.9;
    w.close_binary_horizon += 0.8;
    w.low_orbit_ringed_giant += 0.6;
  } else if (faction === 'congregation') {
    w.deep_rim_pulsar_remnant += 1.2;
    w.dying_red_giant_vista += 0.9;
    w.void_singularity_rim += band >= 3 ? 0.8 : 0;
  } else if (faction === 'assembly') {
    w.shattered_debris_arc += 1.4;
    w.deep_rim_pulsar_remnant += 1.2;
    w.ice_giant_moon_chain += 0.8;
  } else if (faction === 'lamplighter') {
    w.ecumenopolis_foundry += 1.2;
    w.close_binary_horizon += 1.0;
  } else if (faction === 'hollow') {
    w.shattered_debris_arc += 1.2;
    w.deep_rim_pulsar_remnant += 1.2;
    w.void_singularity_rim += band >= 3 ? 0.9 : 0;
  }

  return w;
}

function pickGeneratedArchetype(def, rng) {
  const weights = weightsForSystem(def);
  let total = 0;
  for (let i = 0; i < ARCHETYPE_IDS.length; i++) {
    total += Math.max(0, weights[ARCHETYPE_IDS[i]] || 0);
  }
  let roll = rng() * (total || 1);
  for (let i = 0; i < ARCHETYPE_IDS.length; i++) {
    const id = ARCHETYPE_IDS[i];
    roll -= Math.max(0, weights[id] || 0);
    if (roll <= 0) return CELESTIAL_ARCHETYPES[id];
  }
  return CELESTIAL_ARCHETYPES.low_orbit_ringed_giant;
}

// ---------------------------------------------------------------------------
// Component builders for generated profiles
// ---------------------------------------------------------------------------

function buildGeneratedStar(def, arch, st, rng) {
  const kind = pick(rng, arch.starKinds);
  const baseSun = Number.isFinite(def?.sunColor) ? (def.sunColor >>> 0) : 0xffe0b0;
  const az = wrapAngle(rng() * Math.PI * 2);
  const el = lerp(0.16, 0.52, rng());
  let color = baseSun;
  let secondaryColor = lerpHex(baseSun, st.accent ?? 0x88b8ff, 0.45);
  let companionOffset = [0, 0];
  let companionScale = 0;

  if (kind === 'red_giant') {
    color = lerpHex(baseSun, 0xff6e44, 0.65);
    secondaryColor = 0xc8321c;
  } else if (kind === 'white_dwarf') {
    color = lerpHex(baseSun, 0xdceaff, 0.72);
    secondaryColor = 0x8ca8e8;
  } else if (kind === 'binary_pair') {
    const warmPrimary = rng() < 0.55;
    color = warmPrimary ? lerpHex(baseSun, 0xffd49a, 0.45) : lerpHex(baseSun, 0xbfdfff, 0.5);
    secondaryColor = warmPrimary ? 0x8ec4ff : 0xff9a58;
    const signAz = rng() < 0.5 ? 1 : -1;
    companionOffset = [
      signAz * lerp(0.11, 0.22, rng()),
      lerp(-0.09, 0.09, rng()),
    ];
    companionScale = lerp(0.48, 0.74, rng());
  } else if (kind === 'pulsar') {
    color = 0xa8e8ff;
    secondaryColor = lerpHex(0x6e78ff, st.glow ?? 0x80d8ff, 0.4);
  } else if (kind === 'singularity') {
    color = lerpHex(0xd4a4ff, st.glow ?? 0xffb868, 0.35);
    secondaryColor = 0xf2b458;
  } else if (kind === 'veil_locus') {
    color = 0x6fd8e8;
    secondaryColor = 0x7a5cff;
  }

  const angularScale = lerp(arch.angularScaleRange[0], arch.angularScaleRange[1], rng());
  const keyIntensityScale = Math.max(
    0.75,
    lerp(arch.keyIntensityRange[0], arch.keyIntensityRange[1], rng()),
  );

  return {
    kind,
    color,
    secondaryColor,
    angularScale,
    az,
    el,
    sunDir: dirFromAzEl(az, el),
    companionOffset,
    companionScale,
    keyIntensityScale,
  };
}

function biomeAtmosphereAndEmissive(biome, st, mood, starColor, band, rng) {
  let atmoColor = st.accent != null
    ? lerpHex(st.accent, mood === 'cold' ? 0x76c4ff : 0xffc688, 0.5)
    : (mood === 'cold' ? 0x7ac8ff : lerpHex(starColor, 0x68b8ff, 0.45));
  let sunsetColor = mood === 'cold' ? 0xe49c74 : 0xff8244;
  let atmoStrength = 0.85;
  let hasClouds = true;
  let cloudTint = mood === 'cold' ? 0xe8f4ff : 0xfff8ee;
  let emissiveKind = 'none';
  let nightLightDensity = 0;

  switch (biome) {
    case 'cratered_barren':
      atmoStrength = 0;
      hasClouds = false;
      emissiveKind = 'none';
      nightLightDensity = 0;
      break;
    case 'shattered_world':
      atmoStrength = lerp(0.2, 0.42, rng());
      atmoColor = lerpHex(atmoColor, 0x8a78b0, 0.45);
      sunsetColor = 0xd87650;
      hasClouds = false;
      emissiveKind = 'core_rift';
      nightLightDensity = lerp(0.55, 0.9, rng());
      break;
    case 'volcanic_magma':
      atmoStrength = lerp(0.65, 0.85, rng());
      atmoColor = 0xe86c42;
      sunsetColor = 0xff4820;
      hasClouds = true;
      cloudTint = 0xc88e78;
      emissiveKind = 'magma';
      nightLightDensity = lerp(0.68, 0.96, rng());
      break;
    case 'arid_canyon':
      atmoStrength = lerp(0.46, 0.68, rng());
      atmoColor = lerpHex(0xd8a272, atmoColor, 0.35);
      sunsetColor = 0xf07842;
      hasClouds = rng() < 0.45;
      cloudTint = 0xf2dec8;
      if (band <= 2 && rng() < 0.5) {
        emissiveKind = 'cities';
        nightLightDensity = band <= 1 ? lerp(0.35, 0.65, rng()) : lerp(0.18, 0.4, rng());
      }
      break;
    case 'cryo_ice':
      atmoStrength = lerp(0.76, 0.92, rng());
      atmoColor = lerpHex(0x7cd8f0, atmoColor, 0.35);
      sunsetColor = 0xd8a888;
      hasClouds = rng() < 0.8;
      cloudTint = 0xeaf8ff;
      if (band <= 2 && rng() < 0.45) {
        emissiveKind = 'cities';
        nightLightDensity = lerp(0.2, 0.5, rng());
      }
      break;
    case 'banded_gas_giant':
      atmoStrength = lerp(0.86, 1.0, rng());
      hasClouds = true;
      cloudTint = mood === 'cold' ? 0xdceeff : 0xfaf0df;
      emissiveKind = 'none';
      nightLightDensity = 0;
      break;
    case 'living_bioluminescent':
      atmoStrength = lerp(0.88, 1.0, rng());
      atmoColor = lerpHex(0x64e2b8, st.accent ?? 0x7fe0a8, 0.45);
      sunsetColor = 0x9882f0;
      hasClouds = true;
      cloudTint = 0xd4f8ee;
      emissiveKind = 'biolum';
      nightLightDensity = lerp(0.72, 0.98, rng());
      break;
    case 'ecumenopolis':
      atmoStrength = lerp(0.82, 0.96, rng());
      atmoColor = lerpHex(st.accent ?? 0x78b8d8, 0x8cc8e8, 0.4);
      sunsetColor = 0xf09252;
      hasClouds = true;
      cloudTint = 0xdce4ea;
      emissiveKind = 'cities';
      nightLightDensity = lerp(0.78, 1.0, rng());
      break;
    case 'continental_ocean':
    default:
      atmoStrength = lerp(0.88, 0.98, rng());
      atmoColor = lerpHex(0x68beff, atmoColor, 0.3);
      sunsetColor = 0xff8446;
      hasClouds = true;
      cloudTint = 0xfaf8f2;
      if (band <= 2) {
        emissiveKind = 'cities';
        nightLightDensity = band <= 1 ? lerp(0.55, 0.9, rng()) : lerp(0.25, 0.55, rng());
      }
      break;
  }

  return {
    atmoColor,
    sunsetColor,
    atmoStrength,
    hasClouds,
    cloudTint,
    emissiveKind,
    nightLightDensity,
  };
}

function buildGeneratedRings(arch, palette, st, rng) {
  if (arch.ringChance <= 0 || rng() >= arch.ringChance) {
    return { ...NO_RINGS };
  }
  const style = pick(rng, arch.ringStyles);
  if (style === 'none') return { ...NO_RINGS };

  if (style === 'icy_wide') {
    return {
      style,
      innerMult: lerp(1.26, 1.38, rng()),
      outerMult: lerp(2.08, 2.42, rng()),
      colorA: lerpHex(hexToRgb(palette[1]).reduce((acc, v, idx) => acc | (v << (16 - idx * 8)), 0), 0xe6f0fa, 0.4),
      colorB: lerpHex(hexToRgb(palette[0]).reduce((acc, v, idx) => acc | (v << (16 - idx * 8)), 0), 0x90a8bc, 0.35),
      opacity: lerp(0.5, 0.64, rng()),
    };
  }
  if (style === 'dusty_narrow') {
    return {
      style,
      innerMult: lerp(1.34, 1.48, rng()),
      outerMult: lerp(1.76, 1.98, rng()),
      colorA: lerpHex(hexToRgb(palette[1]).reduce((acc, v, idx) => acc | (v << (16 - idx * 8)), 0), 0xc49c78, 0.4),
      colorB: lerpHex(hexToRgb(palette[2]).reduce((acc, v, idx) => acc | (v << (16 - idx * 8)), 0), 0x6a5040, 0.45),
      opacity: lerp(0.4, 0.54, rng()),
    };
  }
  if (style === 'debris_arc') {
    return {
      style,
      innerMult: lerp(1.22, 1.34, rng()),
      outerMult: lerp(1.92, 2.24, rng()),
      colorA: lerpHex(hexToRgb(palette[1]).reduce((acc, v, idx) => acc | (v << (16 - idx * 8)), 0), 0xa89ea8, 0.45),
      colorB: lerpHex(hexToRgb(palette[2]).reduce((acc, v, idx) => acc | (v << (16 - idx * 8)), 0), 0x4c4452, 0.5),
      opacity: lerp(0.48, 0.62, rng()),
    };
  }
  // 'ionized'
  return {
    style: 'ionized',
    innerMult: lerp(1.32, 1.46, rng()),
    outerMult: lerp(1.96, 2.26, rng()),
    colorA: lerpHex(st.glow ?? 0x6fd8e8, 0x80e8ff, 0.45),
    colorB: lerpHex(st.accent ?? 0x7a5cff, 0x886cff, 0.45),
    opacity: lerp(0.52, 0.66, rng()),
  };
}

function buildGeneratedMoons(arch, hero, star, st, mood, baseSeed, rng) {
  const [minM, maxM] = arch.moonRange;
  const count = minM + Math.floor(rng() * (maxM - minM + 1));
  const moons = [];
  const usedBiomes = new Set();

  for (let i = 0; i < count; i++) {
    // Prefer distinct biomes across companion moons when possible.
    let biome = arch.moonBiomes[i % arch.moonBiomes.length];
    if (usedBiomes.has(biome) && arch.moonBiomes.length > usedBiomes.size) {
      const unused = arch.moonBiomes.filter((b) => !usedBiomes.has(b));
      biome = pick(rng, unused);
    }
    usedBiomes.add(biome);

    const basePal = pick(rng, BIOME_PALETTES[biome] || BIOME_PALETTES.cratered_barren);
    const palette = tintCssPalette(basePal, st.planetTint, 0.25);

    let atmoStrength = 0;
    let hasClouds = false;
    let emissiveKind = 'none';
    if (biome === 'cratered_barren') {
      atmoStrength = 0;
    } else if (biome === 'cryo_ice') {
      atmoStrength = lerp(0.18, 0.34, rng());
    } else if (biome === 'arid_canyon') {
      atmoStrength = lerp(0.22, 0.38, rng());
    } else if (biome === 'volcanic_magma') {
      atmoStrength = lerp(0.32, 0.5, rng());
      emissiveKind = 'magma';
    } else if (biome === 'shattered_world') {
      atmoStrength = lerp(0.12, 0.28, rng());
      emissiveKind = 'core_rift';
    } else if (biome === 'living_bioluminescent') {
      atmoStrength = lerp(0.42, 0.62, rng());
      hasClouds = rng() < 0.5;
      emissiveKind = 'biolum';
    } else if (biome === 'ecumenopolis') {
      atmoStrength = lerp(0.3, 0.48, rng());
      emissiveKind = 'cities';
    } else {
      atmoStrength = lerp(0.35, 0.55, rng());
      hasClouds = rng() < 0.5;
    }

    const isTwinSister = arch.twinSister === true && i === 0;
    const azSign = i % 2 === 0 ? 1 : -1;
    const azOffset = isTwinSister
      ? azSign * lerp(0.56, 0.84, rng())
      : azSign * lerp(0.95 + i * 0.28, 1.55 + i * 0.32, rng());
    const az = wrapAngle(hero.az + azOffset);
    const el = isTwinSister
      ? lerp(-0.04, 0.16, rng())
      : lerp(-0.18, 0.28, rng());
    const dist = isTwinSister
      ? lerp(4300, 5200, rng())
      : lerp(6000 + i * 1800, 7800 + i * 2100, rng());
    const radius = isTwinSister
      ? lerp(580, 760, rng())
      : lerp(230, 440, rng());

    const atmoColor = lerpHex(st.accent ?? 0x80c0f0, star.color, 0.35);
    const sunsetColor = mood === 'cold' ? 0xdca07c : 0xf48448;

    moons.push({
      biome,
      palette,
      atmoColor,
      sunsetColor,
      atmoStrength,
      hasClouds,
      emissiveKind,
      az,
      el,
      dist,
      radius,
      tiltZ: lerp(-0.42, 0.42, rng()),
      spinSpeed: lerp(0.0042, 0.0092, rng()),
      seed: ((baseSeed + (i + 1) * 313) ^ ((i + 1) * 0x9e37)) >>> 0,
    });
  }

  return moons;
}

function buildGeneratedSky(def, star, st, mood, baseSeed, rng) {
  const band = Number.isFinite(def?.band) ? def.band : 1;
  const faction = def?.faction ?? 'independent';

  const basePrimary = st.hullDark ?? 0x202838;
  const baseAccent = st.accent ?? 0x6a8ab0;
  const nebulaPrimary = lerpHex(basePrimary, baseAccent, 0.38);
  const nebulaSecondary = lerpHex(st.glow ?? star.secondaryColor, basePrimary, 0.52);
  const dustColor = lerpHex(basePrimary, 0x10141c, 0.5);

  // Nebula thins and starfield turns sparser toward Band 4.
  const bandScale = clamp(1 - band * 0.18, 0.22, 1.0);
  const nebulaDensity = clamp(lerp(0.28, 0.78, rng()) * bandScale, 0.12, 0.85);
  const starRichness = clamp(lerp(0.85, 1.25, rng()) * clamp(1 - band * 0.11, 0.45, 1.0), 0.42, 1.3);

  return {
    band,
    faction,
    mood,
    nebulaPrimary,
    nebulaSecondary,
    dustColor,
    nebulaDensity,
    dustLaneTilt: lerp(-0.85, 0.85, rng()),
    dustLaneYaw: wrapAngle(rng() * Math.PI * 2),
    starRichness,
    seed: (baseSeed ^ 0x5c7a1d) >>> 0,
  };
}

// ---------------------------------------------------------------------------
// Public API: resolveCelestialProfile(def)
// ---------------------------------------------------------------------------

/**
 * Resolve the complete, deterministic, JSON-safe celestial profile for `def`.
 *
 * @param {object} def System definition from `SYSTEMS[id]`.
 * @returns {object}
 */
export function resolveCelestialProfile(def) {
  const systemId = def?.id ?? 'unknown';
  const worldSeed = Number.isFinite(def?.worldSeed)
    ? (def.worldSeed | 0)
    : hashString(systemId);
  const baseSeed = ((worldSeed + 1) * 101) >>> 0;
  const rng = makeRng((Math.imul(worldSeed, 2654435761) ^ hashString(systemId)) >>> 0);

  // 1. Hand-crafted signature profile for the 7 Authored Systems.
  if (Object.hasOwn(AUTHORED_PROFILES, systemId)) {
    const spec = AUTHORED_PROFILES[systemId];
    const star = {
      kind: spec.star.kind,
      color: spec.star.color,
      secondaryColor: spec.star.secondaryColor,
      angularScale: spec.star.angularScale,
      az: spec.star.az,
      el: spec.star.el,
      sunDir: dirFromAzEl(spec.star.az, spec.star.el),
      companionOffset: [spec.star.companionOffset[0], spec.star.companionOffset[1]],
      companionScale: spec.star.companionScale,
      keyIntensityScale: Math.max(0.75, spec.star.keyIntensityScale),
    };
    const hero = {
      biome: spec.hero.biome,
      palette: spec.hero.palette.slice(),
      atmoColor: spec.hero.atmoColor,
      sunsetColor: spec.hero.sunsetColor,
      atmoStrength: spec.hero.atmoStrength,
      hasClouds: spec.hero.hasClouds,
      cloudTint: spec.hero.cloudTint,
      nightLightDensity: spec.hero.nightLightDensity,
      emissiveKind: spec.hero.emissiveKind,
      az: spec.hero.az,
      el: spec.hero.el,
      dist: spec.hero.dist,
      radius: spec.hero.radius,
      tiltZ: spec.hero.tiltZ,
      tiltX: spec.hero.tiltX,
      spinSpeed: spec.hero.spinSpeed,
      seed: baseSeed,
      rings: {
        style: spec.hero.rings.style,
        innerMult: spec.hero.rings.innerMult,
        outerMult: spec.hero.rings.outerMult,
        colorA: spec.hero.rings.colorA,
        colorB: spec.hero.rings.colorB,
        opacity: spec.hero.rings.opacity,
      },
    };
    const moons = spec.moons.map((m, idx) => ({
      biome: m.biome,
      palette: m.palette.slice(),
      atmoColor: m.atmoColor,
      sunsetColor: m.sunsetColor,
      atmoStrength: m.atmoStrength,
      hasClouds: m.hasClouds,
      emissiveKind: m.emissiveKind,
      az: m.az,
      el: m.el,
      dist: m.dist,
      radius: m.radius,
      tiltZ: m.tiltZ,
      spinSpeed: m.spinSpeed,
      seed: ((baseSeed + (idx + 1) * 313) ^ ((idx + 1) * 0x9e37)) >>> 0,
    }));
    const sky = {
      band: spec.sky.band,
      faction: spec.sky.faction,
      mood: spec.sky.mood,
      nebulaPrimary: spec.sky.nebulaPrimary,
      nebulaSecondary: spec.sky.nebulaSecondary,
      dustColor: spec.sky.dustColor,
      nebulaDensity: spec.sky.nebulaDensity,
      dustLaneTilt: spec.sky.dustLaneTilt,
      dustLaneYaw: spec.sky.dustLaneYaw,
      starRichness: spec.sky.starRichness,
      seed: (baseSeed ^ 0x5c7a1d) >>> 0,
    };

    return {
      systemId,
      archetype: spec.archetype,
      star,
      hero,
      moons,
      sky,
    };
  }

  // 2. Archetype-driven composition for generated systems.
  const st = styleFor(def?.faction);
  const mood = st.planetMood ?? 'warm';
  const band = Number.isFinite(def?.band) ? def.band : 1;
  const arch = pickGeneratedArchetype(def, rng);

  const star = buildGeneratedStar(def, arch, st, rng);
  const biome = pick(rng, arch.heroBiomes);
  const rawPalette = pick(rng, BIOME_PALETTES[biome] || BIOME_PALETTES.continental_ocean);
  const palette = tintCssPalette(rawPalette, st.planetTint, biome === 'volcanic_magma' ? 0.15 : 0.32);

  const phaseSign = rng() < 0.5 ? 1 : -1;
  const phaseAngle = phaseSign * lerp(1.22, 2.24, rng());
  const heroAz = wrapAngle(star.az + phaseAngle);
  const heroEl = lerp(-0.36, -0.14, rng());
  const heroDist = lerp(arch.heroDistRange[0], arch.heroDistRange[1], rng());
  const heroRadius = lerp(arch.heroRadiusRange[0], arch.heroRadiusRange[1], rng());
  const tiltZ = lerp(-0.46, 0.46, rng());
  const tiltX = lerp(-0.22, 0.22, rng());
  const spinSpeed = lerp(0.0026, 0.0054, rng());

  const surfaceProps = biomeAtmosphereAndEmissive(biome, st, mood, star.color, band, rng);
  const rings = buildGeneratedRings(arch, palette, st, rng);

  const hero = {
    biome,
    palette,
    atmoColor: surfaceProps.atmoColor,
    sunsetColor: surfaceProps.sunsetColor,
    atmoStrength: surfaceProps.atmoStrength,
    hasClouds: surfaceProps.hasClouds,
    cloudTint: surfaceProps.cloudTint,
    nightLightDensity: surfaceProps.nightLightDensity,
    emissiveKind: surfaceProps.emissiveKind,
    az: heroAz,
    el: heroEl,
    dist: heroDist,
    radius: heroRadius,
    tiltZ,
    tiltX,
    spinSpeed,
    seed: baseSeed,
    rings,
  };

  const moons = buildGeneratedMoons(arch, hero, star, st, mood, baseSeed, rng);
  const sky = buildGeneratedSky(def, star, st, mood, baseSeed, rng);

  return {
    systemId,
    archetype: arch.id,
    star,
    hero,
    moons,
    sky,
  };
}
