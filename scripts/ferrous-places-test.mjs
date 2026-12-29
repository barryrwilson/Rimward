// Exercise both levels of the six Ferrous models and the flight rebuild path.
import assert from 'node:assert/strict';
import * as T from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import { BORE_RADIUS, GATE_VISUAL_SCALE, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';
import { buildFerrousPlace } from '../src/systems/ferrous-places.js';
import { buildCoreFactionLandmark } from '../src/systems/landmarks/kinds-core.js';
import { createSession, helpersFor, applyDim, disposeSession, tickSession, DIM } from '../src/systems/landmarks/kit.js';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const camera = new T.PerspectiveCamera(60, 1, 0.1, 1e5);
const joints = {
  station: ['Watch'], gate: ['Governor', 'Wake'],
  wreck: [], beacon: ['Sweep'], monument: [], anomaly: ['Arc'],
};

const point = new T.Vector3(), origin = new T.Vector3();
const triangle = new T.Triangle(), edge = new T.Line3();

// A clear bore must fit inside the chords, not just their endpoints.
// Project deformed faces onto the entrance plane, including edge-on ones.
function clearance(mesh) {
  if (mesh.name === 'gate-field') {
    assert.ok(mesh.material.transparent && !mesh.material.depthWrite);
    assert.equal(mesh.material.blending, T.AdditiveBlending);
    return Infinity;
  }
  const verts = [triangle.a, triangle.b, triangle.c];
  const index = mesh.geometry.index.array;
  let radius = Infinity;
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const v = mesh.getVertexPosition(index[i + j], verts[j]).applyMatrix4(mesh.matrixWorld);
      assert.ok(Math.abs(v.z) <= 16.5 * GATE_VISUAL_SCALE, 'gate approach');
      v.z = 0;
    }
    const signs = verts.map((a, j) => {
      const b = verts[(j + 1) % 3];
      return a.x * b.y - a.y * b.x;
    });
    assert.ok(Math.min(...signs) <= 0 && Math.max(...signs) >= 0, 'gate spans origin');
    for (let j = 0; j < 3; j++) {
      edge.set(verts[j], verts[(j + 1) % 3]);
      if (edge.start.equals(edge.end)) radius = Math.min(radius, edge.start.length());
      else radius = Math.min(radius, edge.closestPointToPoint(origin, true, point).length());
    }
  }
  return radius;
}

// The fixed structures taper to a spar or a pole beneath the hull. Check
// the lowest 15% on both tiers so a broad mounting foot cannot return.
function checkKeel(mesh) {
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox;
  const span = Math.max(max.x - min.x, max.z - min.z);
  const p = mesh.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < .85 * min.y) {
      assert.ok(Math.hypot(p.getX(i), p.getZ(i)) < span / 6, mesh.name + ' ventral taper');
    }
  }
}

function inspect(layer, kind) {
  layer.updateWorldMatrix(true, false);
  layer.updateMatrixWorld(true);
  const active = new Set();
  let tris = 0, count = 0, radius = 0, bore = Infinity;
  layer.traverse((o) => {
    if (!o.isMesh) return;
    if (kind !== 'wreck' && !o.isSkinnedMesh && o.name === kind + '-paint') checkKeel(o);
    const { attributes, index } = o.geometry;
    const n = attributes.position.count;
    assert.ok(index.count && index.count % 3 === 0 && index.array.every((i) => i < n));
    for (const attr of Object.values(attributes)) {
      assert.equal(attr.count, n);
      assert.ok(attr.array.every(Number.isFinite));
    }
    count++;
    tris += index.count / 3;
    for (let i = 0; i < n; i++) {
      o.getVertexPosition(i, point);
      if (o.isSkinnedMesh) {
        assert.equal(attributes.skinWeight.getX(i), 1);
        assert.ok(o.boundingSphere.containsPoint(point), layer.name + ' swept bounds');
        active.add(o.skeleton.bones[attributes.skinIndex.getX(i)].name);
      }
      point.applyMatrix4(o.matrixWorld);
      if (kind === 'station') assert.ok(point.y >= -26 && point.y <= 33);
      radius = Math.max(radius, Math.hypot(point.x, kind === 'gate' ? point.y : point.z));
    }
    if (kind === 'gate') bore = Math.min(bore, clearance(o));
  });
  assert.ok(count <= 5, layer.name + ' draw calls');
  assert.deepEqual(active, new Set(joints[kind]));
  if (kind === 'gate') {
    assert.ok(bore >= BORE_RADIUS && bore < BORE_RADIUS + 2, 'bore ' + bore);
    assert.ok(radius > BORE_RADIUS + OUTLINE_BREAKER_MIN);
  } else assert.ok(radius >= (kind === 'station' ? 25 : 10) && radius <= 32, kind + ' radius ' + radius);
  return tris;
}

function pose(layer) {
  const result = [];
  layer.traverse((o) => {
    if (o.isBone || o.isMesh) result.push([...o.position, ...o.quaternion, ...o.scale]);
  });
  return result;
}

function track(root) {
  const disposed = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) assert.ok(o.skeleton.boneTexture?.isDataTexture);
    for (const resource of [o.material, o.geometry, o.material.map, o.skeleton?.boneTexture]) {
      if (!resource || disposed.has(resource)) continue;
      disposed.set(resource, 0);
      resource.addEventListener('dispose', () => disposed.set(resource, disposed.get(resource) + 1));
    }
  });
  return () => {
    for (const [item, n] of disposed) assert.equal(n, item.userData?.shared ? 0 : 1, root.name + ' release');
  };
}

const random = Math.random;
try {
  Math.random = () => { throw Error('simulation RNG consumed'); };
  for (const kind of Object.keys(joints)) buildFerrousPlace(kind);
  const a = buildFerrousPlace('gate'), b = buildFerrousPlace('gate');
  a.power.value = 1.6;
  a.animate(3, false);
  assert.equal(a.materials.get('field').opacity, 1.6);
  assert.equal(b.power.value, 1);
  assert.equal(b.group.getObjectByName('Governor').rotation.z, 0);
  assert.notEqual(a.materials.get('light'), b.materials.get('light'));
  assert.equal(a.group.getObjectByName('gate-paint').geometry, b.group.getObjectByName('gate-paint').geometry);
} finally {
  Math.random = random;
}

for (const [kind, names] of Object.entries(joints)) {
  const landmark = !['station', 'gate'].includes(kind);
  const id = (landmark ? 'landmark:' : '') + kind + ':ferrous';
  const entry = MODEL_BY_ID.get(id);
  if (kind === 'station') {
    assert.ok(entry?.load && !entry.build, id);
    continue;
  }
  assert.ok(entry.build && !entry.load, id);
  const model = entry.build();
  const near = model.object.getObjectByName('ferrous-' + kind + '-near');
  const far = model.object.getObjectByName('ferrous-' + kind + '-far');
  const start = pose(near);
  const high = inspect(near, kind);
  camera.position.z = 10;
  model.update(1.5, false, camera);
  assert.ok(near.visible && !far.visible);
  for (const name of names) assert.ok(near.getObjectByName(name).quaternion.w < 1);
  const live = pose(near);
  if (!names.length) assert.deepEqual(live, start, id + ' must stay still');
  camera.position.z = 1e4;
  model.update(9.5, true, camera);
  assert.ok(!near.visible && far.visible);
  assert.deepEqual(pose(near), live);
  assert.deepEqual(pose(far), live);
  const low = inspect(far, kind);
  assert.ok(high <= 1e5 && low > 0 && low < high / 2, id + ' detail reduction');
  camera.position.z = 10;
  model.update(11, false, camera);
  assert.deepEqual(pose(near), pose(far));
  if (!names.length) assert.deepEqual(pose(near), start);
  else assert.notDeepEqual(pose(near), live);
  if (kind === 'station') assert.ok(Math.abs(near.getObjectByName('Watch').rotation.y - Math.PI / 2) < 1e-6);
  if (kind === 'gate') inspect(near, kind);
  if (landmark) {
    model.object.traverse((o) => assert.equal(o.userData.poiId, 'model-' + kind + '-ferrous'));
    const released = track(model.object);
    model.dispose();
    released();
    const session = createSession();
    const second = buildCoreFactionLandmark('ferrous', kind, { id }, helpersFor(session));
    const [dim] = session.dimmables;
    assert.equal(dim.list, 'visited');
    const light = second.getObjectByName(kind + '-light').material;
    const full = light.color.clone();
    applyDim(dim, true);
    tickSession(session, 8, true, camera);
    assert.ok(light.color.equals(full.clone().multiplyScalar(DIM)));
    applyDim(dim, false);
    assert.ok(light.color.equals(full));
    disposeSession(session);
  }
  console.log(id, high, low);
}

const { SYSTEMS } = await import('../src/game/state.js');
const { initGate } = await import('../src/systems/gate.js');
const { initStation } = await import('../src/systems/station.js');
const scene = new T.Scene();
const ctx = createCtx({ scene, camera, renderer: { domElement: document.createElement('canvas') } });
ctx.systems = SYSTEMS;
ctx.world.currentSystem = 'fx_bastion';
const station = initStation(ctx), gates = initGate(ctx);
const tracked = ['iron-bastion', 'sentinel-arch'].map((name) => {
  const root = scene.getObjectByName(name);
  return { name, root, released: track(root) };
});
ctx.world.currentSystem = 'fx_liron';
ctx.lastEvents.push({ type: 'systemLoaded', to: ctx.world.currentSystem });
station.update(1 / 60);
gates.update(1 / 60);
for (const { name, root, released } of tracked) {
  const next = scene.getObjectByName(name);
  assert.ok(next && next !== root);
  released();
}
console.log('Ferrous Hegemony places PASS');
