/**
 * Issue #341 focused regression — mid-traffic tier boundaries & docked exclusion.
 *
 * Pins the updated traffic proxy contract:
 *  - the mid-traffic instanced layer (one mesh, MID_CAP 40, 8 Hz) draws ONLY
 *    active mid-band records (NEAR_RANGE < d <= MID_RANGE);
 *  - docked records never show proxy indicators outside stations (at any range),
 *    and near-bubble records (<= NEAR_RANGE) never render as low-poly proxies
 *    (only real GLB hulls from traffic.js render inside 900 u);
 *  - live and terminal records never draw, and far (>2500 u) stays in
 *    far-traffic's band so mid and far never draw the same id;
 *  - promoting a mid record to live (or docking it) hides its proxy on the
 *    next update;
 *  - presentation-only: one layer, class scale/heading/faction colour, no new
 *    ctx field, no live ships, no record mutation.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-341-approach-lane-test.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs, seedBootRandom } from './lib/boot-harness.mjs';

seedBootRandom();
installDomStubs();

const { createCtx } = await import('../src/core/ctx.js');
const { SYSTEMS, U } = await import('../src/game/state.js');
const tiers = await import('../src/game/traffic-tiers.js');
const { initMidTraffic, shouldShowMidProxy } = await import('../src/systems/mid-traffic.js');
const { initFarTraffic } = await import('../src/systems/far-traffic.js');
const { recordPosition } = await import('../src/game/world.js');
const { writeStationHold } = await import('../src/game/traffic-feel.js');
const { scaleFor } = await import('../src/game/ship-scale.js');
const { styleFor } = await import('../src/game/faction-style.js');

// Realistic Freehold geometry: authored station [120,20,620] and primary gate.
const STATION = SYSTEMS.freehold.station.position;
const GATE = SYSTEMS.freehold.gates[0].position;
const PLAYER = STATION;

const rendererStub = () => ({
  domElement: { style: {} }, setSize() {}, setPixelRatio() {}, setAnimationLoop() {}, render() {},
});

function scopedCtx(opts = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1280 / 720, 0.1, 20000);
  const ctx = createCtx({ scene, camera, renderer: rendererStub() });
  ctx.systems = { freehold: SYSTEMS.freehold };
  ctx.world.currentSystem = 'freehold';
  ctx.world.time = 0;
  ctx.settings.reducedMotion = opts.reducedMotion === true;
  ctx.flags.docked = opts.docked === true;
  ctx.ship.object = new THREE.Object3D();
  ctx.ship.object.position.set(...PLAYER);
  ctx.world.records = opts.records ?? [];
  return ctx;
}

function mkRec(id, route, extra = {}) {
  return {
    id, faction: 'freehold', classKey: 'cutter', state: 'enroute', system: 'freehold',
    route, leg: 0, legT: 0.5, dir: 1,
    ...extra,
  };
}

function holdFor(classKey) {
  return writeStationHold({ x: 0, y: 0, z: 0 }, STATION, classKey, GATE);
}

function mkDocked(id, classKey) {
  const hold = holdFor(classKey);
  return mkRec(id, [hold, { x: GATE[0], y: GATE[1], z: GATE[2] }], {
    state: 'docked', classKey, leg: 0, legT: 0,
  });
}

function mkLane(id, offsetX, classKey) {
  const px = PLAYER[0] + offsetX;
  return mkRec(id, [
    { x: px, y: PLAYER[1], z: PLAYER[2] },
    { x: px + 100, y: PLAYER[1], z: PLAYER[2] },
  ], { classKey, legT: 0.5 });
}

function distanceOf(rec, playerPos) {
  const p = new THREE.Vector3();
  recordPosition(rec, p);
  return p.distanceTo(playerPos);
}

function expectedVisible(records, playerPos) {
  const out = [];
  for (const rec of records) {
    const d = distanceOf(rec, playerPos);
    if (shouldShowMidProxy(rec, d)) out.push({ id: rec.id, distance: d });
  }
  out.sort((a, b) => a.distance - b.distance);
  return out;
}

const checks = [];
const check = (name, fn) => {
  try { fn(); checks.push({ name, ok: true }); }
  catch (e) { checks.push({ name, ok: false, error: e.message }); }
};

// ---------------------------------------------------------------------------
// 1. Docked and near-bubble records stay hidden; mid-band approach traffic
//    draws cleanly in the existing mid layer without overlapping far-traffic.
// ---------------------------------------------------------------------------
{
  const records = [
    mkDocked('dock-freighter', 'freighter'),
    mkDocked('dock-cutter', 'cutter'),
    mkLane('near-uninstantiated', 500, 'cutter'),
    mkLane('mid-approach', 1100, 'cutter'),
    mkLane('mid-queue', 1800, 'freighter'),
    mkLane('live-near', 200, 'cutter'),
    mkRec('dead-mid', [{ x: PLAYER[0] + 1300, y: PLAYER[1], z: PLAYER[2] },
      { x: PLAYER[0] + 1400, y: PLAYER[1], z: PLAYER[2] }], { state: 'dead' }),
    mkRec('captured-mid', [{ x: PLAYER[0] + 1400, y: PLAYER[1], z: PLAYER[2] },
      { x: PLAYER[0] + 1500, y: PLAYER[1], z: PLAYER[2] }], { state: 'captured' }),
    mkRec('transit-mid', [{ x: PLAYER[0] + 1600, y: PLAYER[1], z: PLAYER[2] },
      { x: PLAYER[0] + 1700, y: PLAYER[1], z: PLAYER[2] }], { state: 'inTransit' }),
    mkRec('far-lane', [{ x: PLAYER[0] + 3000, y: PLAYER[1], z: PLAYER[2] },
      { x: PLAYER[0] + 3100, y: PLAYER[1], z: PLAYER[2] }]),
  ];
  records[5].live = true;
  const ctx = scopedCtx({ records, docked: true });
  const playerPos = ctx.ship.object.position;
  const expected = expectedVisible(records, playerPos);
  const ctxKeys = new Set(Object.keys(ctx));
  const worldKeys = new Set(Object.keys(ctx.world));
  const shipsBefore = ctx.ships.length;
  const jsonBefore = JSON.stringify(ctx.world.records);
  const inst = initMidTraffic(ctx);
  const mesh = ctx.scene.children.find((o) => o.name === 'mid-traffic-proxies');

  check('approach: one Points drive-light mid layer, no polygon mesh', () => {
    const layers = ctx.scene.children.filter((o) => o.name === 'mid-traffic-proxies');
    assert.equal(layers.length, 1);
    assert.ok(mesh && mesh.isPoints);
    assert.equal(mesh.userData.proxyTriangles, 0);
  });
  check('approach: capacity MID_CAP 40 and 8 Hz cadence kept', () => {
    assert.equal(mesh.userData.capacity, tiers.MID_CAP);
    assert.equal(mesh.userData.refreshSeconds, 1 / 8);
    assert.equal(tiers.MID_CAP, 40);
  });
  check('approach: docked station-hold traders show no indicator outside the station', () => {
    for (const id of ['dock-freighter', 'dock-cutter']) {
      assert.ok(!mesh.userData.visibleRecordIds.includes(id), id + ' should not draw');
      assert.ok(!mesh.userData.nearProxyIds.includes(id), id + ' should not be near');
    }
  });
  check('approach: near-bubble uninstantiated records do not draw proxies', () => {
    assert.ok(!mesh.userData.visibleRecordIds.includes('near-uninstantiated'));
    assert.equal(mesh.userData.nearProxyCount, 0);
    assert.deepEqual(mesh.userData.nearProxyIds, []);
  });
  check('approach: mid-band approach records draw nearest-first', () => {
    assert.deepEqual(mesh.userData.visibleRecordIds, ['mid-approach', 'mid-queue']);
    assert.deepEqual(mesh.userData.visibleRecordIds, expected.map((e) => e.id));
    assert.equal(mesh.userData.visibleCount, 2);
  });
  check('approach: visible slots have non-zero glow colour and record positions', () => {
    const pos = mesh.geometry.attributes.position.array;
    const col = mesh.geometry.attributes.color.array;
    for (const id of expected.map((e) => e.id)) {
      const slot = mesh.userData.instanceRecordIds.indexOf(id);
      assert.ok(slot >= 0, id + ' missing slot');
      const o = slot * 3;
      assert.ok(col[o] + col[o + 1] + col[o + 2] > 0, id + ' zero colour');
      assert.ok(Number.isFinite(pos[o]) && Number.isFinite(pos[o + 1]) && Number.isFinite(pos[o + 2]));
    }
  });
  check('approach: faction drive-glow colour dims across mid band', () => {
    const col = mesh.geometry.attributes.color.array;
    const s0 = mesh.userData.instanceRecordIds.indexOf('mid-approach');
    const s1 = mesh.userData.instanceRecordIds.indexOf('mid-queue');
    assert.ok(s0 >= 0 && s1 >= 0);
    const b0 = col[s0 * 3] + col[s0 * 3 + 1] + col[s0 * 3 + 2];
    const b1 = col[s1 * 3] + col[s1 * 3 + 1] + col[s1 * 3 + 2];
    assert.ok(b0 > 0 && b1 > 0 && b1 < b0, 'farther mid glint should dim vs nearer');
  });
  check('approach: far (>2500 u) record is not drawn by mid', () => {
    assert.ok(!mesh.userData.visibleRecordIds.includes('far-lane'));
  });
  check('approach: live near record is hidden (no duplicate hull/proxy)', () => {
    assert.ok(!mesh.userData.visibleRecordIds.includes('live-near'));
  });
  check('approach: terminal mid records are hidden', () => {
    for (const id of ['dead-mid', 'captured-mid', 'transit-mid']) {
      assert.ok(!mesh.userData.visibleRecordIds.includes(id), id);
    }
  });
  check('approach: no new ctx/world field', () => {
    assert.deepEqual(Object.keys(ctx).filter((k) => !ctxKeys.has(k)), []);
    assert.deepEqual(Object.keys(ctx.world).filter((k) => !worldKeys.has(k)), []);
    assert.equal(Object.hasOwn(ctx.world, 'midTraffic'), false);
  });
  check('approach: no live ships created', () => assert.equal(ctx.ships.length, shipsBefore));
  check('approach: records JSON unchanged', () => {
    assert.equal(JSON.stringify(ctx.world.records), jsonBefore);
  });

  // Mid/far handoff: far-traffic owns >2500 u only.
  const far = initFarTraffic(ctx);
  const farMesh = ctx.scene.children.find((o) => o.name === 'far-traffic-impostors');
  check('approach: far layer draws only the >2500 u record', () => {
    assert.deepEqual(farMesh.userData.visibleRecordIds, ['far-lane']);
  });
  check('approach: mid and far never draw the same id', () => {
    const midIds = new Set(mesh.userData.visibleRecordIds);
    for (const id of farMesh.userData.visibleRecordIds) assert.ok(!midIds.has(id), id + ' duplicated');
  });
  check('approach: live/docked/terminal records are hidden by both layers', () => {
    for (const id of ['live-near', 'dock-freighter', 'dock-cutter', 'dead-mid', 'captured-mid', 'transit-mid']) {
      assert.ok(!mesh.userData.visibleRecordIds.includes(id), id + ' mid');
      assert.ok(!farMesh.userData.visibleRecordIds.includes(id), id + ' far');
    }
  });

  // 8 Hz cadence, not per-frame.
  const before = mesh.userData.instanceRecordIds;
  inst.update(0.1);
  check('approach: no refresh before the 8 Hz cadence', () => {
    assert.equal(mesh.userData.instanceRecordIds, before);
  });
  inst.update(0.03);
  check('approach: refresh at the 8 Hz cadence', () => {
    assert.notEqual(mesh.userData.instanceRecordIds, before);
  });

  check('approach: helper pins the updated predicate boundaries', () => {
    const rec = { state: 'enroute' };
    assert.equal(shouldShowMidProxy(rec, 0), false);
    assert.equal(shouldShowMidProxy(rec, 150), false);
    assert.equal(shouldShowMidProxy(rec, tiers.NEAR_RANGE), false);
    assert.equal(shouldShowMidProxy(rec, tiers.NEAR_RANGE + 0.01), true);
    assert.equal(shouldShowMidProxy(rec, tiers.MID_RANGE), true);
    assert.equal(shouldShowMidProxy(rec, tiers.MID_RANGE + 0.01), false);
    assert.equal(shouldShowMidProxy(rec, Infinity), false);
    assert.equal(shouldShowMidProxy({ state: 'enroute', live: true }, 1500), false);
    assert.equal(shouldShowMidProxy({ state: 'docked' }, 1500), false);
    assert.equal(shouldShowMidProxy({ state: 'dead' }, 1500), false);
  });
}

// ---------------------------------------------------------------------------
// 2. Promoting or docking a mid record hides its proxy on the next update.
// ---------------------------------------------------------------------------
{
  const records = [mkLane('promote-mid', 1200, 'cutter'), mkLane('stay-mid', 1600, 'freighter')];
  const ctx = scopedCtx({ records });
  const inst = initMidTraffic(ctx);
  const mesh = ctx.scene.children.find((o) => o.name === 'mid-traffic-proxies');
  check('promotion: both mid records start visible', () => {
    assert.deepEqual(mesh.userData.visibleRecordIds, ['promote-mid', 'stay-mid']);
    assert.equal(mesh.userData.visibleCount, 2);
  });
  records[0].live = true;
  inst.update(1 / 60);
  check('promotion: live mid proxy is hidden on the next update', () => {
    assert.ok(!mesh.userData.visibleRecordIds.includes('promote-mid'));
    const slot = mesh.userData.instanceRecordIds.indexOf('promote-mid');
    assert.equal(slot, -1);
    const c = mesh.geometry.attributes.color.array;
    assert.equal(c[0] + c[1] + c[2], 0);
    assert.equal(mesh.userData.visibleCount, 1);
  });
  records[1].state = 'docked';
  inst.update(1 / 60);
  check('promotion: docked mid proxy is hidden on the next update', () => {
    assert.ok(!mesh.userData.visibleRecordIds.includes('stay-mid'));
    assert.equal(mesh.userData.visibleCount, 0);
    assert.equal(mesh.visible, false);
  });
  inst.update(1 / 8);
  check('promotion: promoted and docked records stay hidden through the 8 Hz refresh', () => {
    assert.deepEqual(mesh.userData.visibleRecordIds, []);
  });
}

// ---------------------------------------------------------------------------
// 3. reducedMotion must not freeze the mid-band refresh.
// ---------------------------------------------------------------------------
{
  const rec = mkLane('mover', 1400, 'cutter');
  const ctx = scopedCtx({ records: [rec], reducedMotion: true });
  const inst = initMidTraffic(ctx);
  const mesh = ctx.scene.children.find((o) => o.name === 'mid-traffic-proxies');
  const before = Array.from(mesh.geometry.attributes.position.array.slice(0, 3));
  rec.legT = 0.9;
  inst.update(1 / 8);
  const after = Array.from(mesh.geometry.attributes.position.array.slice(0, 3));
  check('reducedMotion: mid drive lights still follow abstract records', () => {
    assert.notDeepEqual(before, after);
  });
}

const failures = checks.filter((c) => !c.ok);
for (const c of checks) console.log((c.ok ? 'ok ' : 'FAIL ') + c.name + (c.ok ? '' : ' — ' + c.error));
if (failures.length > 0) {
  console.error('ISSUE #341 APPROACH LANE FAIL (' + failures.length + ' of ' + checks.length + ')');
  process.exit(1);
}
console.log('ISSUE #341 APPROACH LANE PASS (' + checks.length + ' checks)');
