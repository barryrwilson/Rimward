/**
 * Issue #349 focused regression — mid/far traffic layers render soft distant
 * drive-light glints (THREE.Points, 0 triangles), never polygon placeholders.
 *
 * Covers the acceptance criteria that can be pinned headlessly:
 *  - mid-traffic-proxies and far-traffic-impostors are THREE.Points layers
 *    with 0 polygon triangles, a soft radial glow texture, AdditiveBlending,
 *    and depthWrite: false;
 *  - per-point colour derives from the faction drive-glow palette and dims
 *    across (NEAR_RANGE, MID_RANGE] for a smooth handoff into far-traffic;
 *  - strict boundaries: near bubble (<= 900 u), live, docked, and terminal
 *    records never draw; mid owns (900, 2500], far owns > 2500 u.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-349-proxy-shape-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs, seedBootRandom } from './lib/boot-harness.mjs';

seedBootRandom();
installDomStubs();

const { createCtx } = await import('../src/core/ctx.js');
const tiers = await import('../src/game/traffic-tiers.js');
const { initMidTraffic, shouldShowMidProxy } = await import('../src/systems/mid-traffic.js');
const { initFarTraffic, shouldShowImpostor } = await import('../src/systems/far-traffic.js');

const rendererStub = () => ({
  domElement: { style: {} }, setSize() {}, setPixelRatio() {}, setAnimationLoop() {}, render() {},
});

function scopedCtx(systemId = 'freehold', opts = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1280 / 720, 0.1, 20000);
  const ctx = createCtx({ scene, camera, renderer: rendererStub() });
  ctx.systems = { freehold: { id: 'freehold' } };
  ctx.world.currentSystem = systemId;
  ctx.world.time = 0;
  ctx.settings.reducedMotion = opts.reducedMotion === true;
  ctx.ship.object = new THREE.Object3D();
  if (Array.isArray(opts.player)) ctx.ship.object.position.fromArray(opts.player);
  return ctx;
}

function mkRec(id, x, extra = {}) {
  return {
    id, faction: 'freehold', classKey: 'freighter', state: 'enroute', system: 'freehold',
    route: [{ x, y: 0, z: 0 }, { x: x + 100, y: 0, z: 0 }],
    leg: 0, legT: 0.5, dir: 1,
    ...extra,
  };
}

const checks = [];
const check = (name, fn) => {
  try { fn(); checks.push({ name, ok: true }); }
  catch (e) { checks.push({ name, ok: false, error: e.message }); }
};

// ---------------------------------------------------------------------------
// 1. Zero polygon meshes — both mid and far layers use soft radial Points.
// ---------------------------------------------------------------------------
{
  const ctx = scopedCtx('freehold', { player: [0, 0, 0] });
  ctx.world.records = [mkRec('innerMid', 1800), mkRec('bandEdge', 4100), mkRec('farShip', 5200)];
  initMidTraffic(ctx);
  initFarTraffic(ctx);
  const mid = ctx.scene.children.find((o) => o.name === 'mid-traffic-proxies');
  const far = ctx.scene.children.find((o) => o.name === 'far-traffic-impostors');

  check('shape: mid layer is a 0-triangle Points drive-light layer (no polygons)', () => {
    assert.ok(mid && mid.isPoints);
    assert.equal(mid.isInstancedMesh, undefined);
    assert.equal(mid.userData.proxyTriangles, 0);
  });
  check('shape: far layer is a 0-triangle Points drive-light layer (no polygons)', () => {
    assert.ok(far && far.isPoints);
    assert.equal(far.isInstancedMesh, undefined);
    assert.equal(far.userData.proxyTriangles, 0);
  });
  check('material: mid & far use soft radial glow sprite with additive blending', () => {
    for (const layer of [mid, far]) {
      assert.equal(layer.material.isPointsMaterial, true);
      assert.ok(layer.material.map && layer.material.map.isTexture, 'radial glow map attached');
      assert.equal(layer.material.transparent, true);
      assert.equal(layer.material.depthWrite, false);
      assert.equal(layer.material.blending, THREE.AdditiveBlending);
    }
  });
  check('colour: outer mid glint dims smoothly vs inner mid glint', () => {
    const col = mid.geometry.attributes.color.array;
    const b0 = col[0] + col[1] + col[2];
    const b1 = col[3] + col[4] + col[5];
    assert.ok(b0 > 0 && b1 > 0 && b1 < b0, 'outer ' + b1 + ' should dim vs inner ' + b0);
  });
  check('colour: far glint is dimmer than inner mid glint', () => {
    const mCol = mid.geometry.attributes.color.array;
    const fCol = far.geometry.attributes.color.array;
    const bMid = mCol[0] + mCol[1] + mCol[2];
    const farSlot = far.userData.instanceRecordIds.indexOf('farShip');
    assert.ok(farSlot >= 0);
    const bFar = fCol[farSlot * 3] + fCol[farSlot * 3 + 1] + fCol[farSlot * 3 + 2];
    assert.ok(bFar > 0 && bFar < bMid, 'far ' + bFar + ' should be dimmer than inner mid ' + bMid);
  });
}

// ---------------------------------------------------------------------------
// 2. Draw boundaries: strictly (NEAR_RANGE, MID_RANGE] and > MID_RANGE.
// ---------------------------------------------------------------------------
check('boundaries: near bubble (<=NEAR_RANGE) never draws distant drive lights', () => {
  assert.equal(shouldShowMidProxy(mkRec('a', 0), 0), false);
  assert.equal(shouldShowMidProxy(mkRec('b', tiers.NEAR_RANGE), tiers.NEAR_RANGE), false);
  assert.equal(shouldShowImpostor(mkRec('b', tiers.NEAR_RANGE), tiers.NEAR_RANGE), false);
});
check('boundaries: mid band owns (NEAR_RANGE, MID_RANGE] and far owns >MID_RANGE', () => {
  assert.equal(shouldShowMidProxy(mkRec('c', tiers.NEAR_RANGE + 1), tiers.NEAR_RANGE + 0.01), true);
  assert.equal(shouldShowMidProxy(mkRec('d', tiers.MID_RANGE), tiers.MID_RANGE), true);
  assert.equal(shouldShowMidProxy(mkRec('e', tiers.MID_RANGE + 1), tiers.MID_RANGE + 0.01), false);
  assert.equal(shouldShowImpostor(mkRec('d', tiers.MID_RANGE), tiers.MID_RANGE), false);
  assert.equal(shouldShowImpostor(mkRec('e', tiers.MID_RANGE + 1), tiers.MID_RANGE + 0.01), true);
});
check('boundaries: live, docked, and terminal records never draw in mid or far', () => {
  for (const rec of [
    { state: 'enroute', live: true },
    { state: 'docked' },
    { state: 'dead' },
    { state: 'captured' },
    { state: 'inTransit' },
  ]) {
    assert.equal(shouldShowMidProxy(rec, 2200), false);
    assert.equal(shouldShowImpostor(rec, 5200), false);
  }
});

const failures = checks.filter((c) => !c.ok);
for (const c of checks) console.log((c.ok ? 'ok ' : 'FAIL ') + c.name + (c.ok ? '' : ' — ' + c.error));
if (failures.length > 0) {
  console.error('ISSUE #349 PROXY SHAPE FAIL (' + failures.length + ' of ' + checks.length + ')');
  process.exit(1);
}
console.log('ISSUE #349 PROXY SHAPE PASS (' + checks.length + ' checks)');
