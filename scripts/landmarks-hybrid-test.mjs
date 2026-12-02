/**
 * Regression gate for the Hybrid Landmarks redesign (#433, #437, #438, #439, #440)
 * and the frozen EMPTY sentinel jump-safety invariant (ce718ca).
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/landmarks-hybrid-test.mjs
 */
import * as THREE from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';

installDomStubs();

const { SYSTEMS } = await import('../src/game/state.js');
const { EMPTY, createSession, helpersFor, disposeSession, applyDim, tickSession } = await import('../src/systems/landmarks/kit.js');
const { HERO_GLB_IDS, hasLandmarkGlb } = await import('../src/systems/landmark-assets.js');
const { AUTHORED } = await import('../src/systems/landmarks/authored.js');
const { initLandmarks, buildLandmarkModel } = await import('../src/systems/landmarks.js');

let passed = 0;
let failed = 0;
function check(cond, msg) {
  if (cond) {
    passed++;
  } else {
    failed++;
    console.error('FAIL:', msg);
  }
}

// 1. Frozen EMPTY sentinel & fresh dimmable arrays (jump-crash regression pin)
check(Object.isFrozen(EMPTY) && EMPTY.length === 0, 'EMPTY sentinel is frozen and empty');
{
  const s = createSession();
  const h = helpersFor(s);
  const d = h.registerDimmable('test_dim', 'visited', EMPTY, EMPTY);
  check(d.mats !== EMPTY && d.colors !== EMPTY, 'registerDimmable clones EMPTY into fresh arrays');
  d.colors.push({ mat: { color: new THREE.Color() }, base: new THREE.Color() });
  check(EMPTY.length === 0, 'mutating d.colors never mutates EMPTY');
  disposeSession(s);
}

// 2. All 12 authored GLB heroes registered with procedural fallbacks + FX overlays
const EXPECTED_HEROES = [
  'fh_shepherd', 'vd_hulk_row', 'rm_tithe_stone', 'hr_quiet_beacon', 'hr_first_wreck',
  'th_lanes_end', 'th_first_garden', 'th_veil', 'vg_choir_stones', 'vg_unfinished',
  'convergence', 'deepening',
];
check(HERO_GLB_IDS.size === 12, `HERO_GLB_IDS has 12 heroes (got ${HERO_GLB_IDS.size})`);
for (const id of EXPECTED_HEROES) {
  check(hasLandmarkGlb(id), `hasLandmarkGlb(${id}) is true`);
  const builder = AUTHORED[id];
  check(typeof builder === 'function', `AUTHORED[${id}] procedural fallback exists`);
  check(typeof builder?.fx === 'function', `AUTHORED[${id}].fx overlay hook exists`);
  check(builder?.glbOpts && typeof builder.glbOpts.boundingRadius === 'number', `AUTHORED[${id}].glbOpts.boundingRadius exists`);
}

// 3. th_veil is genuinely authored (no longer generic fallback)
{
  const built = buildLandmarkModel('anomaly', 'hollow', 'th_veil');
  check(built?.object?.userData?.authored === 'th_veil', 'th_veil carries authored userData tag');
  built.dispose();
}

// 4. All 12 factions x 4 generic kinds + clue mote construct, dim, tick, and dispose cleanly
const FACTIONS = [
  'freehold', 'veridian', 'ferrous', 'redledger', 'gilded', 'lamplighter',
  'assembly', 'congregation', 'beautiful', 'unknowables', 'hollow', 'independent',
];
const KINDS = ['wreck', 'beacon', 'monument', 'anomaly'];
for (const fac of FACTIONS) {
  for (const kind of KINDS) {
    const built = buildLandmarkModel(kind, fac);
    check(!!built?.object, `buildLandmarkModel(${kind}, ${fac}) built`);
    built.update(1.5, false);
    built.update(2.5, true);
    built.dispose();
  }
}
{
  const clue = buildLandmarkModel('clue', 'independent');
  check(!!clue?.object, 'buildLandmarkModel(clue, independent) built');
  clue.update(1.0, false);
  clue.dispose();
}

// 5. Multi-system initLandmarks tour across authored + generated systems (0 throws, 0 leaks)
function countResources(root) {
  const geos = new Set();
  const mats = new Set();
  root.traverse((o) => {
    if (o.geometry && !o.geometry.userData?.shared) geos.add(o.geometry);
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) if (m && !m.userData?.shared) mats.add(m);
  });
  return { geos: geos.size, mats: mats.size };
}

{
  const scene = new THREE.Scene();
  const ctx = {
    scene,
    systems: SYSTEMS,
    world: { currentSystem: 'freehold', mystery: { found: [], visited: [] } },
    lastEvents: [],
    elapsed: 0,
    settings: { reducedMotion: false },
  };
  const lmSys = initLandmarks(ctx);
  const startCounts = countResources(scene);
  const tour = ['veridian', 'fh_hearth', 'fh_haven', 'fh_meridian', 'fx_bastion', 'redmarch', 'hollowreach', 'hush', 'verge', 'veil', 'freehold'];
  let threw = false;
  try {
    for (const to of tour) {
      ctx.world.currentSystem = to;
      ctx.lastEvents = [{ type: 'systemLoaded', to }];
      ctx.elapsed += 1.0;
      lmSys.update(0.016);
      ctx.lastEvents = [];
      ctx.elapsed += 0.5;
      lmSys.update(0.016);
    }
  } catch (err) {
    threw = true;
    console.error('Tour exception:', err);
  }
  const endCounts = countResources(scene);
  check(!threw, '11-system initLandmarks jump tour completed with zero exceptions');
  check(endCounts.geos === startCounts.geos && endCounts.mats === startCounts.mats,
    `round-trip resource parity (start=${JSON.stringify(startCounts)}, end=${JSON.stringify(endCounts)})`);
  check(EMPTY.length === 0, 'EMPTY remains empty after 11-system tour');
}

console.log(`landmarks-hybrid-test: ${passed} checks passed, ${failed} failed`);
if (failed > 0) process.exit(1);
console.log('PASS');
