// Validate the same decoded batches used in flight, including skinned
// vertices after motion and the absolute clearance at the gate's aperture.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import { BORE_RADIUS, GATE_VISUAL_SCALE, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';
import { configureStationAssetFileReader, primeStationAsset } from '../src/systems/station-assets.js';
import { configureGateAssetFileReader, primeGateAsset, mountGateAsset } from '../src/systems/gate-assets.js';
import { configureLandmarkAssetFileReader, primeHollowLandmark } from '../src/systems/landmark-assets.js';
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
const specs = {
  station: ['ListeningRing', 13, 24000], gate: ['Baffles', 4.25, 28000],
  wreck: [null, 0, 22000], beacon: ['Receiver', 4, 22000],
  monument: [null, 0, 22000], anomaly: ['Stones', 0, 22000],
};

function inspect(layer, kind, far) {
  const [joint,,farLimit] = specs[kind];
  const bones = new Set();
  const v = new T.Vector3(), projection = new T.Triangle(), origin = new T.Vector3();
  let draws = 0, triangles = 0, bore = Infinity, radius = 0, outer = 0, inner = Infinity;
  layer.updateWorldMatrix(true, false);
  layer.updateMatrixWorld(true);
  layer.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { attributes: a, index } = mesh.geometry;
    assert.ok(index.count % 3 === 0 && index.array.every(i => i < a.position.count));
    for (const attribute of Object.values(a)) {
      assert.equal(attribute.count, a.position.count);
      assert.ok(attribute.array.every(Number.isFinite));
    }
    assert.ok(a.normal && a.color && mesh.material.vertexColors);
    const vertices = [];
    draws++;
    triangles += index.count / 3;
    for (let i = 0; i < a.position.count; i++) {
      mesh.getVertexPosition(i, v);
      if (mesh.isSkinnedMesh) {
        assert.equal(a.skinWeight.getX(i), 1);
        bones.add(mesh.skeleton.bones[a.skinIndex.getX(i)].name);
        assert.ok(mesh.boundingSphere.containsPoint(v), 'animated bounds ' + mesh.name);
      }
      v.applyMatrix4(mesh.matrixWorld);
      radius = Math.max(radius, v.length());
      if (kind === 'station') {
        assert.ok(v.y >= -25 && v.y <= 31.5 && Math.hypot(v.x,v.z) < 31.8, 'docking envelope');
      } else if (kind === 'gate') {
        assert.ok(Math.abs(v.z) <= 16.5 * GATE_VISUAL_SCALE, 'arrival clearance');
        vertices.push(new T.Vector3(v.x, v.y, 0));
      } else if (kind === 'anomaly') {
        if (mesh.name === 'anomaly-field') outer = Math.max(outer, v.length());
        if (mesh.isSkinnedMesh) vertices.push(v.clone());
      }
    }
    if (kind === 'anomaly' && mesh.isSkinnedMesh) {
      // The central void stone (<6 u) and outer basalt share one drive.
      for (let i = 0; i < index.count; i += 3) {
        const a = vertices[index.getX(i)], b = vertices[index.getX(i+1)], c = vertices[index.getX(i+2)];
        if (Math.max(a.length(), b.length(), c.length()) < 6) continue;
        projection.set(a,b,c).closestPointToPoint(origin, v);
        inner = Math.min(inner, v.length());
      }
    }
    if (kind === 'gate') {
      for (let i = 0; i < index.count; i += 3) {
        const a = vertices[index.getX(i)], b = vertices[index.getX(i+1)], c = vertices[index.getX(i+2)];
        // Include edge-on triangles. A collapsed projection can fool a
        // nearest-face test into returning NaN, so test all edges directly.
        if (projection.set(a,b,c).containsPoint(origin)) assert.fail('gate spans centre');
        for (const [p,q] of [[a,b],[b,c],[c,a]]) {
          v.subVectors(q,p);
          const t = T.MathUtils.clamp(-v.dot(p) / (v.lengthSq() || 1), 0, 1);
          bore = Math.min(bore, v.multiplyScalar(t).add(p).length());
        }
      }
    }
  });
  assert.deepEqual(bones, new Set(joint ? [joint] : []));
  assert.equal(draws, kind === 'anomaly' ? 5 : joint ? 4 : 2);
  assert.ok(triangles > 5000 && triangles <= (far ? farLimit : 100000));
  if (kind === 'gate') {
    assert.ok(bore >= BORE_RADIUS && bore < BORE_RADIUS + 2, 'clear bore ' + bore);
    assert.ok(radius > BORE_RADIUS + OUTLINE_BREAKER_MIN);
  } else assert.ok(radius > 18 && radius < 49, 'scale ' + radius);
  if (kind === 'anomaly') assert.ok(outer > 9 && inner > outer && Number.isFinite(inner), 'field clearance');
  console.log(layer.name, triangles, 'triangles,', draws, 'draws', kind === 'gate' ? 'bore ' + bore : '');
  return triangles;
}

for (const [kind, [joint,degrees]] of Object.entries(specs)) {
  const landmark = !['station','gate'].includes(kind);
  const entry = MODEL_BY_ID.get((landmark ? 'landmark:' : '') + kind + ':hollow');
  const model = await entry.load();
  const [near, far] = ['near','far'].map(t => model.object.getObjectByName('hollow-' + kind + '-' + t));
  const pose = layer => layer.getObjectByName(joint)?.quaternion.toArray();
  const light = near.getObjectByName(kind + '-light').material;
  camera.position.z = 10;
  model.update(2.5, false, camera);
  assert.ok(near.visible && !far.visible);
  if (landmark) {
    assert.equal(light.color.r > 1, kind !== 'monument');
    model.update(3.5, true, camera);
  }
  model.update(landmark ? 6 : 5, false, camera);
  const high = inspect(near,kind,false), active = pose(near), level = light.color.r;
  if (joint) {
    const angle = near.getObjectByName(joint).quaternion.angleTo(new T.Quaternion());
    assert.ok(Math.abs(angle - (degrees ? degrees * Math.PI/180 : .055 * 5)) < .0001, kind);
  }
  camera.position.z = 10000;
  model.update(12, true, camera);
  assert.ok(!near.visible && far.visible);
  assert.deepEqual(pose(near), active);
  assert.deepEqual(pose(far), active);
  if (landmark) assert.equal(light.color.r, level);
  const low = inspect(far,kind,true);
  assert.ok(low < high / 2);
  model.update(15, false, camera);
  const control = await entry.load();
  control.update(8, false, camera);
  assert.deepEqual(pose(near), pose(far));
  assert.deepEqual(pose(near), pose(control.object), 'no catch-up after reduced motion');
  if (landmark) {
    assert.equal(light.color.r, control.object.getObjectByName(kind + '-light').material.color.r);
    model.object.traverse(o => assert.equal(o.userData.poiId, 'model-' + kind + '-hollow'));
    model.dispose();
    control.dispose();
  }
}

const a = mountGateAsset(new T.Group(), 'hollow').field;
const b = mountGateAsset(new T.Group(), 'hollow').field;
a.power.value = 1.4;
a.animate(5, false);
assert.equal(b.power.value, 1);
assert.equal(Math.abs(b.group.getObjectByName('Baffles').rotation.z), 0);
assert.equal(a.group.getObjectByName('gate-paint').geometry, b.group.getObjectByName('gate-paint').geometry);

function context(id) {
  const ctx = createCtx({ scene: new T.Scene(), camera, renderer: {domElement:document.createElement('canvas')} });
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

const ctx = context('hollowreach');
const systems = [initStation(ctx), initGate(ctx), initLandmarks(ctx)];
const ids = ['hollowreach', 'hush', 'verge'];
const signatures = [new Set(), new Set()];
const disposed = new Map();
for (const id of ids) {
  const def = SYSTEMS[id];
  ctx.world.mystery = { visited: def.landmarks.map(l => l.id) };
  visit(ctx, systems, id);
  const station = ctx.scene.getObjectByName('hollow-station');
  const gates = ctx.scene.getObjectsByProperty('name','hollow-gate');
  assert.deepEqual(station.position.toArray(), def.station.position);
  assert.deepEqual(gates.map(g => g.position.toArray()), def.gates.map(g => g.position));
  assert.ok(gates.every(g => g.getObjectByName('watch-track')));
  for (const [i,tier] of station.getObjectByName('listening-array').children.entries()) {
    const g = tier.getObjectByName('station-paint').geometry;
    const tips = g.userData.fittings.aerials.map(([start,end]) => {
      const ys = [];
      for (let j = start; j < end; j++) ys.push(g.attributes.position.getY(j));
      assert.ok(Math.abs(Math.min(...ys) - 23.9) < .01);
      return Math.max(...ys);
    });
    assert.equal(tips.length,6);
    signatures[i].add(tips.join());
  }
  for (const site of def.landmarks) {
    const landmark = ctx.scene.getObjectByName('landmark-glb-' + site.id);
    assert.deepEqual(landmark.position.toArray(), site.position);
    assert.equal(landmark.userData.authored, site.id);
    if (id === 'hollowreach') {
      const field = landmark.getObjectByName('hollow-' + site.kind);
      assert.equal(field.getObjectByName(site.kind + '-light').material.color.r, DIM);
      field.traverse(o => {
        for (const res of [o.material, o.geometry, o.skeleton?.boneTexture]) {
          if (!res || disposed.has(res)) continue;
          disposed.set(res, 0);
          res.addEventListener('dispose', () => disposed.set(res, disposed.get(res) + 1));
        }
      });
    } else assert.ok(!landmark.getObjectByName('hollow-' + site.kind));
  }
}
for (const s of signatures) assert.equal(s.size, ids.length, 'three distinct arrays');
assert.ok(disposed.size > 0);
for (const [resource, count] of disposed) assert.equal(count,1,'dispose '+resource.type);

// Complete a delayed load after leaving the system. No obsolete group
// or lamp can be mounted by the pending read.
let finish;
const pending = new Promise(resolve => { finish = resolve; });
const delayedRead = async path => { await pending; return read(path); };
configureStationAssetFileReader(delayedRead);
configureGateAssetFileReader(delayedRead);
configureLandmarkAssetFileReader(delayedRead);
const cold = context('hollowreach');
const lm = initLandmarks(cold);
const orphan = cold.scene.getObjectByName('landmark-glb-hr_quiet_beacon');
assert.ok(orphan.getObjectByName('landmark-placeholder-hr_quiet_beacon'));
visit(cold, [lm], 'hush');
const arriving = context('hollowreach');
initStation(arriving);
initGate(arriving);
initLandmarks(arriving);
finish();
await Promise.all([primeStationAsset('hollow'),primeGateAsset('hollow'),
  primeHollowLandmark('beacon'),primeHollowLandmark('wreck')]);
assert.ok(!orphan.getObjectByName('hollow-beacon'));
for (const kind of ['station','gate','wreck','beacon']) {
  assert.ok(arriving.scene.getObjectByName('hollow-' + kind + '-near'), kind + ' cold load');
}
console.log('Hollow Reach places PASS');
