// Exercise the same builders and object lifetimes as Models and flight.
import assert from 'node:assert/strict';
import * as T from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import { BORE_RADIUS, GATE_VISUAL_SCALE, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';
import { buildRedledgerPlace } from '../src/systems/redledger-places.js';
import { buildVeridianPlace } from '../src/systems/veridian-places.js';
import { buildCoreFactionLandmark } from '../src/systems/landmarks/kinds-core.js';
import { createSession, helpersFor, applyDim, disposeSession, tickSession, DIM } from '../src/systems/landmarks/kit.js';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const camera = new T.PerspectiveCamera(60, 1, 0.1, 1e5);
const joints = {
  station: ['Refinery', 'UpperJaw', 'LowerJaw', 'FreightLift'],
  gate: ['Inspection', 'Counterseal', 'Sunspots'],
  wreck: Array.from({ length: 31 }, (_, i) => 'Scrap' + i),
  beacon: ['Searchlight', 'Receiver', 'Reflector'],
  monument: ['Balance', 'Debt', 'Payment'],
  anomaly: ['Fault', 'Slag', 'Heart', 'Rift'],
};

const point = new T.Vector3();
const origin = new T.Vector3();
const triangle = new T.Triangle();
const edge = new T.Line3();

// The guide chain can move. Check the deformed faces and edge-on
// projections, including chords with both endpoints outside the bore.
function checkGate(mesh) {
  if (mesh.name === 'gate-field') {
    assert.ok(mesh.material.transparent && !mesh.material.depthWrite);
    assert.equal(mesh.material.blending, T.AdditiveBlending);
    return Infinity;
  }
  const indices = mesh.geometry.index.array;
  const verts = [triangle.a, triangle.b, triangle.c];
  let radius = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const v = mesh.getVertexPosition(indices[i + j], verts[j]).applyMatrix4(mesh.matrixWorld);
      assert.ok(Math.abs(v.z) <= 16.5 * GATE_VISUAL_SCALE, 'gate approach');
      v.z = 0;
    }
    triangle.closestPointToPoint(origin, point);
    if (Number.isFinite(point.lengthSq())) radius = Math.min(radius, point.length());
    else for (let j = 0; j < 3; j++) {
      edge.set(verts[j], verts[(j + 1) % 3]);
      if (!edge.start.equals(edge.end))
        radius = Math.min(radius, edge.closestPointToPoint(origin, true, point).length());
    }
  }
  return radius;
}

function inspect(layer, kind) {
  layer.updateWorldMatrix(true, false);
  layer.updateMatrixWorld(true);
  const samples = new Map();
  let tris = 0, batches = 0, radius = 0, bore = Infinity;
  layer.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { attributes, index } = mesh.geometry;
    const n = attributes.position.count;
    assert.ok(index.count && index.count % 3 === 0 && index.array.every((i) => i < n));
    for (const attr of Object.values(attributes)) {
      assert.equal(attr.count, n);
      assert.ok(attr.array.every(Number.isFinite));
    }
    tris += index.count / 3;
    batches++;
    for (let i = 0; i < n; i++) {
      mesh.getVertexPosition(i, point);
      if (mesh.isSkinnedMesh) {
        assert.equal(attributes.skinWeight.getX(i), 1);
        assert.ok(mesh.boundingSphere.containsPoint(point), kind + ' bounds');
        const name = mesh.skeleton.bones[attributes.skinIndex.getX(i)].name;
        // Several joints use a central pivot vertex. Check the full
        // surface so a stationary axle cannot mask a moving rim.
        if (!samples.has(name)) samples.set(name, []);
        samples.get(name).push(point.x, point.y, point.z);
      }
      point.applyMatrix4(mesh.matrixWorld);
      if (kind === 'station') assert.ok(point.y >= -26 && point.y <= 33);
      radius = Math.max(radius, Math.hypot(point.x, kind === 'gate' ? point.y : point.z));
    }
    if (kind === 'gate') bore = Math.min(bore, checkGate(mesh));
  });
  assert.ok(batches <= (kind === 'gate' ? 6 : 5), layer.name + ' draw calls');
  assert.deepEqual(new Set(samples.keys()), new Set(joints[kind]));
  if (kind === 'gate') {
    assert.ok(bore >= BORE_RADIUS && bore < BORE_RADIUS + 2, 'bore ' + bore);
    assert.ok(radius > BORE_RADIUS + OUTLINE_BREAKER_MIN);
  } else assert.ok(radius >= (kind === 'station' ? 25 : 10) && radius <= 32, kind + ' radius ' + radius);
  return { samples, tris };
}

function pose(layer, kind) {
  return joints[kind].map((name) => {
    const node = layer.getObjectByName(name);
    return [...node.position.toArray(), ...node.rotation.toArray().slice(0, 3), ...node.scale.toArray()];
  });
}

function audit(root) {
  const disposals = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) assert.ok(o.skeleton.boneTexture?.isDataTexture);
    for (const item of [o.geometry, o.material, o.material.map, o.skeleton?.boneTexture]) {
      if (!item || disposals.has(item)) continue;
      disposals.set(item, 0);
      item.addEventListener('dispose', () => disposals.set(item, disposals.get(item) + 1));
    }
  });
  return () => {
    for (const [item, count] of disposals)
      assert.equal(count, item.userData?.shared ? 0 : 1, root.name + ' ' + item.type + ' release');
  };
}

// Cold and warm construction must not disturb gameplay random draws.
const saved = Math.random;
try {
  Math.random = () => { throw Error('simulation RNG consumed'); };
  for (const kind of Object.keys(joints)) buildRedledgerPlace(kind);
  const gate = buildRedledgerPlace('gate'), other = buildRedledgerPlace('gate');
  gate.power.value = 1.68;
  gate.animate(3, false);
  assert.equal(other.power.value, 1);
  assert.equal(other.group.getObjectByName('Inspection').rotation.z, 0);
  assert.equal(gate.materials.get('field').opacity, 1.68);
  assert.notEqual(gate.materials.get('light'), other.materials.get('light'));
  assert.equal(gate.group.getObjectByName('gate-paint').geometry, other.group.getObjectByName('gate-paint').geometry);
} finally {
  Math.random = saved;
}

// The Ledger's balance needs more clearance than Veridian's monument.
// Exercise both sides of the detail switch at unit scale and a 90° field of view.
const rangeCamera = new T.PerspectiveCamera(90, 1, 0.1, 100);
for (const [build, expectedNear] of [
  [buildVeridianPlace, [true, false, false, false, true]],
  [buildRedledgerPlace, [true, true, false, true, true]],
]) {
  const { group, updateLod } = build('monument');
  const near = group.getObjectByName(group.name + '-near');
  const states = [10, 33, 40, 29, 26].map(z => {
    rangeCamera.position.z = z;
    updateLod(rangeCamera);
    return near.visible;
  });
  assert.deepEqual(states, expectedNear, group.name + ' detail transitions');
}

for (const kind of Object.keys(joints)) {
  const landmark = !['station', 'gate'].includes(kind);
  const id = (landmark ? 'landmark:' : '') + kind + ':redledger';
  const entry = MODEL_BY_ID.get(id);
  if (kind === 'station') {
    assert.ok(entry?.load && !entry.build, id);
    continue;
  }
  assert.ok(entry.build && !entry.load, id);
  const model = entry.build();
  const near = model.object.getObjectByName('redledger-' + kind + '-near');
  const far = model.object.getObjectByName('redledger-' + kind + '-far');
  const initial = inspect(near, kind);
  camera.position.z = 10;
  model.update(1.5, false, camera);
  assert.ok(near.visible && !far.visible);
  const moved = inspect(near, kind);
  for (const [name, start] of initial.samples) {
    const end = moved.samples.get(name);
    assert.ok(start.some((x, i) => Math.abs(x - end[i]) > 1e-5), 'frozen ' + name);
  }
  const live = pose(near, kind);
  camera.position.z = 1e4;
  model.update(9.5, true, camera);
  assert.ok(!near.visible && far.visible);
  assert.deepEqual(pose(near, kind), live);
  assert.deepEqual(pose(far, kind), live);
  const distant = inspect(far, kind);
  assert.ok(initial.tris <= 1e5 && distant.tris > 0 && distant.tris < initial.tris / 2);
  camera.position.z = 10;
  model.update(11, false, camera);
  const resumed = pose(near, kind);
  assert.deepEqual(resumed, pose(far, kind));
  assert.notDeepEqual(resumed, live);
  if (kind === 'station') {
    assert.ok(Math.abs(resumed[0][3] - Math.PI / 4) < 1e-6, 'three seconds of motion');
    assert.equal(resumed[0][4], 0);
    assert.equal(resumed[1][5], -resumed[2][5]);
    model.update(14, false, camera);
    assert.ok(Math.abs(pose(near, kind)[3][1] + 1.6) < 1e-6);
    inspect(near, kind);
  }
  if (kind === 'gate') assert.equal(resumed[1][5], -2 * resumed[0][5]);
  if (kind === 'monument') {
    assert.equal(resumed[0][5], -resumed[1][5]);
    assert.equal(resumed[0][5], -resumed[2][5]);
  }
  if (landmark) {
    model.object.traverse((o) => assert.equal(o.userData.poiId, 'model-' + kind + '-redledger'));
    const disposed = audit(model.object);
    model.dispose();
    disposed();
    const session = createSession();
    const second = buildCoreFactionLandmark('redledger', kind, { id }, helpersFor(session));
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
  console.log(id, initial.tris, distant.tris);
}

const { SYSTEMS } = await import('../src/game/state.js');
const { initGate } = await import('../src/systems/gate.js');
const { initStation } = await import('../src/systems/station.js');
const scene = new T.Scene();
const ctx = createCtx({ scene, camera, renderer: { domElement: document.createElement('canvas') } });
ctx.systems = SYSTEMS;
ctx.world.currentSystem = 'redmarch';
const station = initStation(ctx), gates = initGate(ctx);
const tracked = ['the-bookkeeper', 'tribute-crossing'].map((name) => {
  const root = scene.getObjectByName(name);
  return { name, root, disposed: audit(root) };
});
ctx.world.currentSystem = 'rl_toll';
ctx.lastEvents.push({ type: 'systemLoaded', to: ctx.world.currentSystem });
station.update(1 / 60);
gates.update(1 / 60);
for (const { name, root, disposed } of tracked) {
  const next = scene.getObjectByName(name);
  assert.ok(next && next !== root);
  disposed();
}
console.log('Red Ledger places PASS');
