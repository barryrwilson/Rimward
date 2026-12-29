// Exercise the actual compressed orbital meshes in Models and in each live
// Independent system, including a delayed response from a departed system.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import { BORE_RADIUS, GATE_VISUAL_SCALE, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';
import { configureStationAssetFileReader, primeStationAsset } from '../src/systems/station-assets.js';
import { configureGateAssetFileReader, primeGateAsset, mountGateAsset } from '../src/systems/gate-assets.js';
import { configureLandmarkAssetFileReader, primeIndependentLandmark } from '../src/systems/landmark-assets.js';
import { DIM } from '../src/systems/landmarks/kit.js';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const { initStation } = await import('../src/systems/station.js');
const { initGate } = await import('../src/systems/gate.js');
const { initLandmarks } = await import('../src/systems/landmarks.js');
const { SYSTEMS } = await import('../src/game/state.js');
const read = path => readFile(new URL('../public' + path, import.meta.url));
configureStationAssetFileReader(read);
configureGateAssetFileReader(read);
configureLandmarkAssetFileReader(read);
const camera = new T.PerspectiveCamera(55, 1, .1, 1e5);
const joints = {
  station: ['Centrifuge'], gate: ['Carriage'], wreck: ['Debris'],
  beacon: ['PortDish','StarboardDish'], monument: [], anomaly: ['Crystal','FieldLines'],
};

// The minimum radius of a projected triangle occurs on an edge unless
// the triangle straddles the gate centre. Include the light fittings.
function clearance(index, vertices) {
  const edge = new T.Line3(), point = new T.Vector3(), origin = new T.Vector3();
  const cross = (a,b) => a.x*b.y - a.y*b.x;
  let radius = Infinity;
  for (let i = 0; i < index.length; i += 3) {
    const a = vertices[index[i]], b = vertices[index[i+1]], c = vertices[index[i+2]];
    const x = cross(a,b), y = cross(b,c), z = cross(c,a);
    assert.ok(Math.min(x,y,z) <= 0 && Math.max(x,y,z) >= 0, 'triangle spans gate centre');
    for (const [v,w] of [[a,b],[b,c],[c,a]]) {
      const closest = v.equals(w) ? v : edge.set(v,w).closestPointToPoint(origin,true,point);
      radius = Math.min(radius, closest.length());
    }
  }
  return radius;
}

function inspect(layer, kind) {
  const bones = new Set();
  let draws = 0, triangles = 0, crystal = 0, bore = Infinity, radius = 0, painted = 0;
  layer.updateWorldMatrix(true, false);
  layer.updateMatrixWorld(true); // SkinnedMesh refreshes its inverse bind matrix here.
  layer.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { attributes: a, index } = mesh.geometry;
    assert.ok(index.count % 3 === 0 && index.array.every(i => i < a.position.count));
    for (const attribute of Object.values(a)) {
      assert.equal(attribute.count, a.position.count);
      assert.ok(attribute.array.every(Number.isFinite));
    }
    draws++;
    triangles += index.count / 3;
    const field = kind === 'anomaly' && mesh.isSkinnedMesh;
    if (field) crystal += index.count / 3;
    const vertices = [], v = new T.Vector3();
    for (let i = 0; i < a.position.count; i++) {
      const uv = a.uv.getX(i) + a.uv.getY(i);
      if (field) assert.equal(uv, 0, 'no weathering on crystal');
      if (uv > 0 && mesh.name.endsWith('-paint')) painted++;
      mesh.getVertexPosition(i, v);
      if (mesh.isSkinnedMesh) {
        assert.equal(a.skinWeight.getX(i), 1);
        bones.add(mesh.skeleton.bones[a.skinIndex.getX(i)].name);
        assert.ok(mesh.boundingSphere.containsPoint(v), 'animated bounds ' + mesh.name);
      }
      v.applyMatrix4(mesh.matrixWorld);
      if (kind === 'station') {
        assert.ok(v.y >= -18 && v.y <= 33 && Math.hypot(v.x,v.z) < 31.8, 'docking envelope');
        if (mesh.isSkinnedMesh) assert.ok(Math.hypot(v.x,v.z) > 13, 'station rotates clear of spine');
      }
      if (kind === 'gate') {
        assert.ok(Math.abs(v.z) <= 16.5 * GATE_VISUAL_SCALE, 'arrival clearance');
        vertices.push(new T.Vector3(v.x, v.y, 0));
      }
      radius = Math.max(radius, v.length());
    }
    if (vertices.length) bore = Math.min(bore, clearance(index.array, vertices));
  });
  assert.deepEqual(bones, new Set(joints[kind]));
  assert.ok(draws <= 4 && triangles > 0 && triangles < 100000 && painted > 0, layer.name);
  if (kind === 'gate') {
    assert.ok(bore >= BORE_RADIUS && bore < BORE_RADIUS + 2, 'bore ' + bore);
    assert.ok(radius > BORE_RADIUS + OUTLINE_BREAKER_MIN);
  } else assert.ok(radius > 18 && radius < 35, 'scale ' + radius);
  if (kind === 'anomaly' && layer.name.endsWith('near')) {
    assert.equal(crystal, 7922, 'all 186 approved crystal and field pieces');
  }
  console.log(layer.name, triangles, 'triangles,', draws, 'draws', kind === 'gate' ? 'bore ' + bore : '');
  return triangles;
}

for (const [kind, names] of Object.entries(joints)) {
  const landmark = kind !== 'station' && kind !== 'gate';
  const id = (landmark ? 'landmark:' : '') + kind + ':independent';
  const entry = MODEL_BY_ID.get(id);
  if (kind === 'station') {
    assert.ok(entry?.load && !entry.build, id + ' should use X4 mega-station GLB');
    await primeStationAsset('independent');
    continue;
  }
  const model = await entry.load();
  const [near, far] = ['near', 'far'].map(t => model.object.getObjectByName('independent-' + kind + '-' + t));
  const pose = layer => names.map(name => {
    const bone = layer.getObjectByName(name);
    return [...bone.position.toArray(), ...bone.quaternion.toArray()];
  });
  const rest = pose(near);
  camera.position.z = 12;
  model.update(3, false, camera);
  assert.ok(near.visible && !far.visible);
  assert.ok(near.getObjectByName(kind + '-light').material.vertexColors);
  const high = inspect(near,kind), live = pose(near);
  names.forEach((name,i) => assert.notDeepEqual(rest[i], live[i], name));
  camera.position.z = 10000;
  model.update(12, true, camera);
  assert.ok(!near.visible && far.visible);
  assert.deepEqual(pose(near), live);
  assert.deepEqual(pose(far), live);
  const low = inspect(far,kind);
  assert.ok(low < high / 2, 'distant budget ' + id);
  model.update(15, false, camera);
  const control = await entry.load();
  control.update(6, false, camera);
  assert.deepEqual(pose(near), pose(far));
  assert.deepEqual(pose(near), pose(control.object), 'no catch-up after reduced motion');
  if (landmark) {
    model.object.traverse(o => assert.equal(o.userData.poiId, 'model-' + kind + '-independent'));
    model.dispose();
    control.dispose();
  }
}

const a = mountGateAsset(new T.Group(), 'independent').field;
const b = mountGateAsset(new T.Group(), 'independent').field;
a.power.value = 1.4;
a.animate(6, false);
assert.equal(b.power.value, 1);
assert.equal(Math.abs(b.group.getObjectByName('Carriage').rotation.z), 0);
assert.equal(a.group.getObjectByName('gate-paint').geometry, b.group.getObjectByName('gate-paint').geometry);

function context(id) {
  const scene = new T.Scene();
  const ctx = createCtx({ scene, camera, renderer: {domElement:document.createElement('canvas')} });
  ctx.systems = SYSTEMS;
  ctx.world.currentSystem = id;
  return ctx;
}
function visit(ctx, systems, id) {
  ctx.world.currentSystem = id;
  ctx.lastEvents.length = 0;
  ctx.lastEvents.push({ type:'systemLoaded', to:id });
  for (const system of systems) system.update(1/60);
}

// Measure the actual load and trolley vertices in yard coordinates. A
// different root orientation or seed label cannot manufacture variation.
function quayLayout(tier) {
  const geometry = tier.getObjectByName('station-paint').geometry;
  const p = geometry.attributes.position;
  const point = new T.Vector3();
  function bounds(name) {
    const box = new T.Box3();
    for (const [start,end] of geometry.userData.fittings[name]) {
      for (let i = start; i < end; i++) box.expandByPoint(point.fromBufferAttribute(p, i));
    }
    return box;
  }
  const left = bounds('port'), right = bounds('starboard'), hoist = bounds('trolley');
  assert.ok(left.max.x < -1.4 && right.min.x > 1.4);
  assert.ok(hoist.min.x >= -4.6 && hoist.max.x <= 4.6 && hoist.min.y > 13);
  for (const box of [left,right]) {
    assert.ok(Math.abs(box.min.y - 8.97) < .02, 'cargo seated on rack');
    assert.ok(box.max.y < hoist.min.y && box.max.y > 10.5, 'crane clearance');
    assert.ok(box.min.z > 10 && box.max.z < 19, 'lead-in clear');
  }
  return [left.max.y, right.max.y, hoist.min.x];
}
const stationSeeds = new Set();
const ctx = context('blackstation');
const systems = [initStation(ctx), initGate(ctx), initLandmarks(ctx)];
const places = Object.entries(SYSTEMS).filter(([,s]) => s.faction === 'independent');
assert.equal(places.length, 13);
for (const [id, def] of places) {
  const site = def.landmarks[0];
  ctx.world.mystery = { visited: [site.id] };
  visit(ctx, systems, id);
  const station = ctx.scene.getObjectByName('independent-station');
  assert.ok(station?.userData?.glbStation === true && station.getObjectByName('station-static-lod'), 'mega-station GLB');
  stationSeeds.add(station.userData.systemSeed);
  const gates = ctx.scene.getObjectsByProperty('name','independent-gate');
  const landmark = ctx.scene.getObjectByName('independent-' + site.kind);
  assert.deepEqual(station.position.toArray(), def.station.position);
  assert.deepEqual(gates.map(g => g.position.toArray()), def.gates.map(g => g.position));
  assert.ok(gates.every(g => g.getObjectByName('guild-track')));
  assert.equal(landmark.userData.poiId, site.id);
  assert.deepEqual(landmark.position.toArray(), site.position);
  assert.equal(landmark.getObjectByName(site.kind + '-light').material.color.r, DIM);
}
assert.equal(stationSeeds.size, places.length);
console.log('Distinct independent system station seeds:', stationSeeds.size);
const disposed = new Map();
for (const name of ['independent-station', 'guild-track', 'independent-wreck']) {
  ctx.scene.getObjectByName(name).traverse(o => {
    if (!o.isMesh) return;
    for (const res of [o.material, o.geometry, o.skeleton?.boneTexture]) {
      if (!res || disposed.has(res)) continue;
      disposed.set(res, 0);
      res.addEventListener('dispose', () => disposed.set(res, disposed.get(res) + 1));
    }
  });
}
visit(ctx, systems, 'lastbeacon');
assert.ok(!ctx.scene.getObjectByName('independent-wreck'));
for (const [res,n] of disposed) assert.equal(n, res.userData?.shared ? 0 : 1, 'dispose ' + res.type);

// Delay a first visit, leave for another faction, then resolve the old file.
let finish;
const block = new Promise(resolve => { finish = resolve; });
configureLandmarkAssetFileReader(async path => { await block; return read(path); });
const cold = context('blackstation');
const landmarks = initLandmarks(cold);
assert.ok(cold.scene.getObjectByName('independent-wreck'), 'cold procedural fallback');
visit(cold, [landmarks], 'lastbeacon');
const current = cold.scene.getObjectByName('landmarks');
finish();
await primeIndependentLandmark('wreck');
assert.equal(cold.scene.getObjectByName('landmarks'), current);
assert.ok(!cold.scene.getObjectByName('independent-wreck'));
// In a system we stay in, all three procedural fallbacks are replaced
// at their original anchors as soon as the templates are ready.
const pending = new Promise(resolve => { finish = resolve; });
const delayedRead = async path => { await pending; return read(path); };
configureStationAssetFileReader(delayedRead);
configureGateAssetFileReader(delayedRead);
configureLandmarkAssetFileReader(delayedRead);
const arriving = context('uc_nowhere');
initStation(arriving);
initGate(arriving);
initLandmarks(arriving);
for (const kind of ['gate', 'anomaly']) {
  assert.ok(arriving.scene.getObjectByName('independent-' + kind));
  assert.ok(!arriving.scene.getObjectByName('independent-' + kind + '-near'));
}
assert.ok(arriving.scene.getObjectByName('independent-station'));
assert.ok(!arriving.scene.getObjectByName('independent-station').userData.glbStation);
finish();
await Promise.all([
  primeStationAsset('independent'), primeGateAsset('independent'), primeIndependentLandmark('anomaly'),
]);
for (const kind of ['gate', 'anomaly']) {
  assert.ok(arriving.scene.getObjectByName('independent-' + kind + '-near'), kind + ' cold load');
}
assert.ok(arriving.scene.getObjectByName('independent-station').userData.glbStation === true, 'station cold load');
console.log('Independent places PASS');
