#!/usr/bin/env node
/**
 * Issue #432 focused test: Per-system celestial composition engine &
 * non-cookie-cutter system archetypes.
 *
 * Run with:
 *   node --import ./scripts/with-css-stub.mjs scripts/celestial-profiles-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import { SYSTEMS } from '../src/game/state.js';
import { AUTHORED_SYSTEMS } from '../src/game/authored-systems.js';
import { createCosmicSkyDome } from '../src/systems/celestial-sky.js';
import { createPostFx } from '../src/systems/postfx.js';
import {
  resolveCelestialProfile,
  AUTHORED_PROFILES,
  CELESTIAL_ARCHETYPES,
} from '../src/systems/celestial-profiles.js';
import {
  initSolarSystem,
  buildStarModel,
  buildPlanetModel,
  PLANET_SLOT_COUNT,
} from '../src/systems/solarsystem.js';

let passed = 0;
const failures = [];
function check(cond, label, detail) {
  if (cond) {
    passed++;
    return true;
  }
  const msg = label + (detail !== undefined ? ` (${detail})` : '');
  failures.push(msg);
  console.error('FAIL:', msg);
  return false;
}

const VALID_STAR_KINDS = new Set([
  'main_sequence', 'red_giant', 'binary_pair', 'white_dwarf',
  'pulsar', 'singularity', 'veil_locus',
]);
const VALID_BIOMES = new Set([
  'continental_ocean', 'banded_gas_giant', 'volcanic_magma', 'cryo_ice',
  'arid_canyon', 'cratered_barren', 'shattered_world',
  'living_bioluminescent', 'ecumenopolis',
]);
const VALID_EMISSIVES = new Set(['none', 'cities', 'magma', 'biolum', 'core_rift']);
const VALID_RING_STYLES = new Set(['none', 'icy_wide', 'dusty_narrow', 'debris_arc', 'ionized']);
const CSS_HEX_RE = /^#[0-9a-f]{6}$/i;

const allSystems = Object.values(SYSTEMS);
const authoredIds = Object.keys(AUTHORED_SYSTEMS);
const authoredSet = new Set(authoredIds);

check(allSystems.length === 101, 'SYSTEMS contains all 101 systems', allSystems.length);
check(authoredIds.length === 7, 'AUTHORED_SYSTEMS contains 7 systems', authoredIds.length);
check(Object.keys(AUTHORED_PROFILES).length === 7, 'AUTHORED_PROFILES defines all 7 authored systems');
check(Object.keys(CELESTIAL_ARCHETYPES).length >= 8, 'CELESTIAL_ARCHETYPES defines >= 8 archetypes', Object.keys(CELESTIAL_ARCHETYPES).length);

// ---------------------------------------------------------------------------
// 1. Zero Math.random() draws + full determinism + JSON safety across 101 systems
// ---------------------------------------------------------------------------
let randomCalls = 0;
const realRandom = Math.random;
Math.random = () => {
  randomCalls++;
  return realRandom();
};

const pass1 = new Map();
const pass2 = new Map();
try {
  for (const def of allSystems) pass1.set(def.id, resolveCelestialProfile(def));
  for (const def of allSystems) pass2.set(def.id, resolveCelestialProfile(def));
} finally {
  Math.random = realRandom;
}

check(randomCalls === 0, 'resolveCelestialProfile makes 0 Math.random() calls across all 101 systems', randomCalls);

let deterministicCount = 0;
let jsonSafeCount = 0;
let schemaValidCount = 0;

for (const def of allSystems) {
  const p1 = pass1.get(def.id);
  const p2 = pass2.get(def.id);
  const s1 = JSON.stringify(p1);
  const s2 = JSON.stringify(p2);
  if (s1 === s2) {
    assert.deepStrictEqual(p1, p2);
    deterministicCount++;
  }
  const roundtrip = JSON.parse(s1);
  if (JSON.stringify(roundtrip) === s1) jsonSafeCount++;

  // Schema & invariant validation
  const sunLen = Math.hypot(...p1.star.sunDir);
  const starOk = VALID_STAR_KINDS.has(p1.star.kind)
    && Number.isFinite(p1.star.color)
    && Number.isFinite(p1.star.secondaryColor)
    && Number.isFinite(p1.star.angularScale) && p1.star.angularScale > 0
    && Math.abs(sunLen - 1.0) < 1e-6
    && Array.isArray(p1.star.companionOffset) && p1.star.companionOffset.length === 2
    && Number.isFinite(p1.star.keyIntensityScale) && p1.star.keyIntensityScale >= 0.75;

  const heroOk = VALID_BIOMES.has(p1.hero.biome)
    && Array.isArray(p1.hero.palette) && p1.hero.palette.length === 3
    && p1.hero.palette.every((c) => typeof c === 'string' && CSS_HEX_RE.test(c))
    && Number.isFinite(p1.hero.atmoStrength) && p1.hero.atmoStrength >= 0
    && (p1.hero.biome !== 'cratered_barren' || (p1.hero.atmoStrength === 0 && p1.hero.hasClouds === false))
    && typeof p1.hero.hasClouds === 'boolean'
    && VALID_EMISSIVES.has(p1.hero.emissiveKind)
    && p1.hero.nightLightDensity >= 0 && p1.hero.nightLightDensity <= 1
    && VALID_RING_STYLES.has(p1.hero.rings?.style)
    && p1.hero.dist > 0 && p1.hero.radius > 0;

  const moonSeeds = new Set(p1.moons.map((m) => m.seed));
  const moonsOk = Array.isArray(p1.moons)
    && p1.moons.length >= 0 && p1.moons.length <= 3
    && moonSeeds.size === p1.moons.length
    && p1.moons.every((m) => VALID_BIOMES.has(m.biome)
      && Array.isArray(m.palette) && m.palette.length === 3
      && m.palette.every((c) => typeof c === 'string' && CSS_HEX_RE.test(c))
      && VALID_EMISSIVES.has(m.emissiveKind)
      && Number.isFinite(m.atmoStrength) && m.atmoStrength >= 0
      && typeof m.hasClouds === 'boolean');

  const skyOk = Number.isFinite(p1.sky.band)
    && typeof p1.sky.faction === 'string'
    && (p1.sky.mood === 'warm' || p1.sky.mood === 'cold')
    && Number.isFinite(p1.sky.nebulaPrimary)
    && Number.isFinite(p1.sky.nebulaSecondary)
    && Number.isFinite(p1.sky.dustColor)
    && Number.isFinite(p1.sky.nebulaDensity)
    && Number.isFinite(p1.sky.starRichness);

  if (starOk && heroOk && moonsOk && skyOk && p1.systemId === def.id) {
    schemaValidCount++;
  } else {
    check(false, `schema valid for ${def.id}`, JSON.stringify({ starOk, heroOk, moonsOk, skyOk }));
  }
}

check(deterministicCount === 101, 'all 101 profiles deterministic across repeated runs', deterministicCount);
check(jsonSafeCount === 101, 'all 101 profiles JSON-safe', jsonSafeCount);
check(schemaValidCount === 101, 'all 101 profiles satisfy full schema & lighting floor >= 0.75', schemaValidCount);

// ---------------------------------------------------------------------------
// 2. Signature Authored System Profiles (all 7 unique)
// ---------------------------------------------------------------------------
const authoredArchetypes = new Set();
for (const id of authoredIds) {
  const p = pass1.get(id);
  authoredArchetypes.add(p.archetype);
}
check(authoredArchetypes.size === 7, 'all 7 authored systems have unique signature archetypes', authoredArchetypes.size);

const pFreehold = pass1.get('freehold');
check(
  pFreehold.archetype === 'freehold_ringed_temperate'
    && pFreehold.star.kind === 'main_sequence'
    && pFreehold.star.az === 0.62 && pFreehold.star.el === 0.38
    && pFreehold.hero.biome === 'continental_ocean'
    && pFreehold.hero.emissiveKind === 'cities'
    && pFreehold.hero.rings.style === 'icy_wide'
    && pFreehold.moons.length === 2,
  'freehold signature profile matches spec',
);

const pVeridian = pass1.get('veridian');
check(
  pVeridian.archetype === 'veridian_glacial_ring'
    && pVeridian.star.kind === 'main_sequence'
    && pVeridian.hero.biome === 'cryo_ice'
    && pVeridian.hero.rings.style === 'icy_wide'
    && pVeridian.moons.length === 2
    && pVeridian.moons.some((m) => m.biome === 'cratered_barren')
    && pVeridian.moons.some((m) => m.biome === 'ecumenopolis'),
  'veridian signature profile matches spec',
);

const pRedmarch = pass1.get('redmarch');
check(
  pRedmarch.archetype === 'redmarch_volcanic_giant'
    && pRedmarch.star.kind === 'red_giant'
    && pRedmarch.hero.biome === 'volcanic_magma'
    && pRedmarch.hero.emissiveKind === 'magma'
    && pRedmarch.hero.rings.style === 'dusty_narrow'
    && pRedmarch.moons.length === 2,
  'redmarch signature profile matches spec',
);

const pHollow = pass1.get('hollowreach');
check(
  pHollow.archetype === 'hollowreach_shattered_binary'
    && pHollow.star.kind === 'binary_pair'
    && pHollow.star.companionScale > 0
    && pHollow.hero.biome === 'shattered_world'
    && pHollow.hero.emissiveKind === 'core_rift'
    && pHollow.hero.rings.style === 'debris_arc'
    && pHollow.moons.length === 1,
  'hollowreach signature profile matches spec',
);

const pHush = pass1.get('hush');
check(
  pHush.archetype === 'hush_dwarf_eclipse'
    && pHush.star.kind === 'white_dwarf'
    && pHush.hero.biome === 'cratered_barren'
    && pHush.hero.rings.style === 'none'
    && pHush.hero.atmoStrength === 0
    && pHush.moons.length <= 1,
  'hush signature profile matches spec',
);

const pVerge = pass1.get('verge');
check(
  pVerge.archetype === 'verge_singularity'
    && pVerge.star.kind === 'singularity'
    && pVerge.hero.rings.style === 'none'
    && pVerge.sky.band === 4,
  'verge signature profile matches spec',
);

const pVeil = pass1.get('veil');
check(
  pVeil.archetype === 'veil_unknowable_locus'
    && pVeil.star.kind === 'veil_locus'
    && pVeil.hero.biome === 'living_bioluminescent'
    && pVeil.hero.rings.style === 'ionized',
  'veil signature profile matches spec',
);

// ---------------------------------------------------------------------------
// 3. Generated system variety across all 94 generated systems
// ---------------------------------------------------------------------------
const genArchetypes = new Set();
const genStarKinds = new Set();
const genHeroBiomes = new Set();
let genTotal = 0;
let genRinged = 0;

for (const def of allSystems) {
  if (authoredSet.has(def.id)) continue;
  genTotal++;
  const p = pass1.get(def.id);
  genArchetypes.add(p.archetype);
  genStarKinds.add(p.star.kind);
  genHeroBiomes.add(p.hero.biome);
  if (p.hero.rings.style !== 'none') genRinged++;
}

const ringRatio = genRinged / genTotal;
check(genTotal === 94, 'checked all 94 generated systems', genTotal);
check(genArchetypes.size >= 8, 'generated systems exercise >= 8 distinct archetypes', genArchetypes.size);
check(genStarKinds.size >= 5, 'generated systems exercise >= 5 distinct star kinds', genStarKinds.size);
check(genHeroBiomes.size >= 6, 'generated systems exercise >= 6 distinct hero biomes', genHeroBiomes.size);
check(
  ringRatio > 0.2 && ringRatio < 0.65,
  'generated ring presence strictly between 20% and 65%',
  `${(ringRatio * 100).toFixed(1)}% (${genRinged}/${genTotal})`,
);

// ---------------------------------------------------------------------------
// 4. initSolarSystem build + dispose leak test across all 7 authored systems
// ---------------------------------------------------------------------------
installDomStubs();

function collectResources(root) {
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geos.add(obj.geometry);
    const list = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const m of list) {
      if (!m) continue;
      mats.add(m);
      for (const t of [m.map, m.emissiveMap, m.alphaMap]) {
        if (t && t.isTexture) texs.add(t);
      }
      if (m.uniforms) {
        for (const u of Object.values(m.uniforms)) {
          if (u && u.value && u.value.isTexture) texs.add(u.value);
        }
      }
    }
  });
  return { geos, mats, texs };
}

const disposedGeos = new Set();
const disposedMats = new Set();
const disposedTexs = new Set();

const origGeoDispose = THREE.BufferGeometry.prototype.dispose;
const origMatDispose = THREE.Material.prototype.dispose;
const origTexDispose = THREE.Texture.prototype.dispose;

THREE.BufferGeometry.prototype.dispose = function patchedGeoDispose() {
  disposedGeos.add(this);
  return origGeoDispose.call(this);
};
THREE.Material.prototype.dispose = function patchedMatDispose() {
  disposedMats.add(this);
  return origMatDispose.call(this);
};
THREE.Texture.prototype.dispose = function patchedTexDispose() {
  disposedTexs.add(this);
  return origTexDispose.call(this);
};

try {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 20000);
  const ctx = createCtx({ scene, camera });
  ctx.world.currentSystem = 'freehold';
  ctx.settings = { reducedMotion: false };

  let solarRandomDraws = 0;
  Math.random = () => {
    solarRandomDraws++;
    return realRandom();
  };

  const solar = initSolarSystem(ctx);
  const tour = ['freehold', 'veridian', 'redmarch', 'hollowreach', 'hush', 'verge', 'veil'];

  let prevRes = collectResources(scene);
  for (let i = 0; i < tour.length; i++) {
    const sysId = tour[i];
    if (i > 0) {
      ctx.world.currentSystem = sysId;
      ctx.lastEvents = [{ type: 'systemLoaded', to: sysId }];
      solar.update(0.016);
      ctx.lastEvents = [];

      // Verify 100% of previous system's geometries, materials, and textures were disposed
      const leakedGeos = [...prevRes.geos].filter((g) => !disposedGeos.has(g)).length;
      const leakedMats = [...prevRes.mats].filter((m) => !disposedMats.has(m)).length;
      const leakedTexs = [...prevRes.texs].filter((t) => !disposedTexs.has(t)).length;
      check(
        leakedGeos === 0 && leakedMats === 0 && leakedTexs === 0,
        `zero resource leaks transitioning ${tour[i - 1]} -> ${sysId}`,
        `leaked geos=${leakedGeos} mats=${leakedMats} texs=${leakedTexs}`,
      );
      prevRes = collectResources(scene);
    }

    const celestialGroups = scene.children.filter((c) => c.name === 'celestial-system');
    const lightGroups = scene.children.filter((c) => c.name === 'solar-lights');
    const heroPlanet = scene.getObjectByName('celestial-hero-planet');
    const profile = pass1.get(sysId);
    const ringMesh = scene.getObjectByName('celestial-hero-rings');
    const cloudMesh = scene.getObjectByName('celestial-hero-clouds');
    const atmoMesh = scene.getObjectByName('celestial-hero-atmo');

    check(ctx.config.world.sunRadius === 0, `${sysId}: sunRadius stays 0`);
    check(celestialGroups.length === 1 && lightGroups.length === 1, `${sysId}: exactly 1 celestial-system & 1 solar-lights group`);
    check(Boolean(heroPlanet), `${sysId}: celestial-hero-planet present`);
    check(Boolean(ringMesh) === (profile.hero.rings.style !== 'none'), `${sysId}: ring mesh matches profile`);
    check(Boolean(cloudMesh) === profile.hero.hasClouds, `${sysId}: cloud mesh matches profile`);
    check(Boolean(atmoMesh) === (profile.hero.atmoStrength > 0.01), `${sysId}: atmo halo matches profile`);

    // Tick once normally and once under reducedMotion
    solar.update(0.05);
    const heroMesh = heroPlanet.children[0];
    const rotBefore = heroMesh.rotation.y;
    ctx.settings.reducedMotion = true;
    solar.update(0.5);
    check(heroMesh.rotation.y === rotBefore, `${sysId}: reducedMotion freezes planetary spin`);
    ctx.settings.reducedMotion = false;
  }

  // Final transition veil -> freehold to verify veil's resources also dispose cleanly
  ctx.world.currentSystem = 'freehold';
  ctx.lastEvents = [{ type: 'systemLoaded', to: 'freehold' }];
  solar.update(0.016);
  ctx.lastEvents = [];
  const finalLeakedGeos = [...prevRes.geos].filter((g) => !disposedGeos.has(g)).length;
  const finalLeakedMats = [...prevRes.mats].filter((m) => !disposedMats.has(m)).length;
  const finalLeakedTexs = [...prevRes.texs].filter((t) => !disposedTexs.has(t)).length;
  check(
    finalLeakedGeos === 0 && finalLeakedMats === 0 && finalLeakedTexs === 0,
    'zero resource leaks transitioning veil -> freehold',
    `leaked geos=${finalLeakedGeos} mats=${finalLeakedMats} texs=${finalLeakedTexs}`,
  );
  check(solarRandomDraws === 0, 'initSolarSystem makes 0 global Math.random() calls across full tour', solarRandomDraws);

  // Verify Models Browser exports still work
  Math.random = realRandom;
  const starModel = buildStarModel('freehold');
  const planetModel = buildPlanetModel('freehold', 0);
  check(PLANET_SLOT_COUNT === 5, 'PLANET_SLOT_COUNT === 5', PLANET_SLOT_COUNT);
  check(Boolean(starModel?.object) && typeof starModel.update === 'function', 'buildStarModel export works');
  check(Boolean(planetModel?.object) && typeof planetModel.update === 'function', 'buildPlanetModel export works');
} finally {
  Math.random = realRandom;
  THREE.BufferGeometry.prototype.dispose = origGeoDispose;
  THREE.Material.prototype.dispose = origMatDispose;
  THREE.Texture.prototype.dispose = origTexDispose;
}

// #545: exercise the actual CubeCamera with a recording renderer. Pixel parity
// and seamless sampling still require a real WebGL run.
{
  const outer = {};
  let target = outer, face = 3, level = 1;
  const draws = [];
  const gl = {
    FRAMEBUFFER_COMPLETE: 1,
    checkFramebufferStatus: () => 1,
    isContextLost: () => false,
  };
  const renderer = {
    capabilities: { isWebGL2: true },
    extensions: { has: () => true },
    coordinateSystem: THREE.WebGLCoordinateSystem,
    xr: { enabled: true },
    getContext: () => gl,
    getRenderTarget: () => target,
    getActiveCubeFace: () => face,
    getActiveMipmapLevel: () => level,
    setRenderTarget(t, f = 0, l = 0) { target = t; face = f; level = l; },
    render(sphere) { draws.push({ target, face, sphere }); },
  };
  const restored = () => target === outer && face === 3 && level === 1 && renderer.xr.enabled;
  Math.random = () => { throw Error('sky cache consumed gameplay randomness'); };
  try {
    const dome = createCosmicSkyDome();
    const { mesh } = dome;
    const { uniforms, defines } = mesh.material;
    dome.applyProfile(pass1.get('freehold').sky);
    mesh.onBeforeRender(renderer);
    const { target: cube, sphere } = draws[0];
    assert.deepEqual(draws.map(d => d.face), [0, 1, 2, 3, 4, 5]);
    check(restored(), 'sky capture restores render target, cube face, mip level and XR');
    check(cube.texture.type === THREE.HalfFloatType && !cube.depthBuffer &&
      uniforms.uSkyMap.value === cube.texture && defines.SKY_CACHED, 'sky reads the HDR capture');
    check(sphere !== mesh && sphere.geometry === mesh.geometry && sphere.material.defines.SKY_BAKE,
      'only an isolated sphere renders to the cube');
    mesh.rotation.y += 0.5;
    mesh.onBeforeRender(renderer);
    check(draws.length === 6 && sphere.rotation.y === 0, 'drift does not invalidate or rotate the capture');
    dome.applyProfile(pass1.get('veil').sky);
    mesh.onBeforeRender(renderer);
    check(draws.length === 12 && draws[11].target === cube &&
      sphere.material.uniforms.uNebulaPrimary.value.getHex() === pass1.get('veil').sky.nebulaPrimary,
      'system change refreshes radiance in place with the destination palette');

    gl.checkFramebufferStatus = () => 0;
    dome.applyProfile(pass1.get('freehold').sky);
    mesh.onBeforeRender(renderer);
    check(restored() && !defines.SKY_CACHED && !uniforms.uSkyMap.value && draws.length === 12,
      'incomplete framebuffer falls back without sampling stale sky');
    gl.checkFramebufferStatus = () => 1;
    renderer.capabilities = { isWebGL2: true };
    mesh.onBeforeRender(renderer);
    check(draws.length === 18 && uniforms.uSkyMap.value !== cube.texture && defines.SKY_CACHED,
      'context recovery rebakes before the next draw, even while paused');
    let freed = 0;
    for (const obj of [draws[17].target, draws[17].sphere.material, mesh.geometry, mesh.material]) {
      obj.addEventListener('dispose', () => freed++);
    }
    dome.dispose();
    check(freed === 4, 'disposal releases the cache, both materials and shared geometry exactly once');

    const fallback = createCosmicSkyDome();
    renderer.extensions.has = () => false;
    fallback.mesh.onBeforeRender(renderer);
    check(draws.length === 18 && !fallback.mesh.material.defines.SKY_CACHED,
      'no float color buffer uses the procedural shader');
    renderer.capabilities = { isWebGL2: true };
    renderer.extensions.has = () => true;
    let attempts = 0;
    renderer.render = () => { attempts++; throw Error('interrupted draw'); };
    fallback.mesh.onBeforeRender(renderer);
    fallback.mesh.onBeforeRender(renderer);
    check(restored() && attempts === 1 && !fallback.mesh.material.defines.SKY_CACHED,
      'interrupted capture restores renderer state and avoids a per-frame retry');
    fallback.dispose();
  } finally {
    Math.random = realRandom;
  }
}

// #545: instantiate Three's composer, including its cloned second target.
{
  const renderer = {
    capabilities: { isWebGL2: true },
    getSize: size => size.set(1920, 1080),
    getPixelRatio: () => 1,
  };
  const fx = createPostFx(renderer, new THREE.Scene(), new THREE.PerspectiveCamera(), {
    bgScene: new THREE.Scene(),
    bgCamera: new THREE.PerspectiveCamera(),
  });
  assert.ok(fx.enabled);
  const { composer } = fx;
  const [sky, world] = composer.passes;
  check(sky.clearDepth && world.clearDepth && !world.clear,
    'world starts with fresh depth while retaining sky color');
  for (const [w, h] of [[1920, 1080], [1280, 720]]) {
    fx.setSize(w, h);
    for (const t of [composer.readBuffer, composer.writeBuffer]) {
      check(t.width === w && t.height === h && t.samples === 4 && t.texture.type === THREE.HalfFloatType &&
        t.depthBuffer && !t.depthTexture && t.resolveDepthBuffer === false,
        'HDR composer retains full resolution and 4x depth testing with color-only resolve');
    }
  }
  fx.dispose();
}

console.log('');
console.log(`celestial-profiles-test: ${passed} checks passed, ${failures.length} failed`);
console.log(`  generated summary: ${genArchetypes.size} archetypes, ${genStarKinds.size} star kinds, ${genHeroBiomes.size} hero biomes, ringed ${(ringRatio * 100).toFixed(1)}% (${genRinged}/${genTotal})`);
if (failures.length > 0) {
  process.exit(1);
}
console.log('PASS');
