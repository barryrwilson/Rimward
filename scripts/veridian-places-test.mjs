// Verify the public Models builds, including deformed positions, not just
// the names of the joints. A pivot can move while its vertices stay behind.
import assert from 'node:assert/strict';
import * as T from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { BORE_RADIUS, OUTLINE_BREAKER_MIN, GATE_VISUAL_SCALE, ARRIVAL_OFFSET } from '../src/game/gate-scale.js';
import { buildVeridianPlace } from '../src/systems/veridian-places.js';
import {
  createSession,
  helpersFor,
  applyDim,
  disposeSession,
  tickSession,
  DIM,
} from '../src/systems/landmarks/kit.js';
import { buildCoreFactionLandmark } from '../src/systems/landmarks/kinds-core.js';
import { createCtx } from '../src/core/ctx.js';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const camera = new T.PerspectiveCamera(60, 1, 0.1, 1e5);
const mechanisms = {
  station: ['SurveyHead0', 'SurveyHead1', 'OreIndexer', 'PilotLaunch'],
  gate: ['A', 'B'].flatMap((side) => Array.from({ length: 4 }, (_, i) => 'Refraction' + side + i)),
  wreck: Array.from({ length: 41 }, (_, i) => 'LooseOre' + i),
  beacon: ['DishAzimuth', 'ElevationB', 'ElevationA', 'OpticalSweep'],
  monument: ['Meridian', 'Calibration'],
  anomaly: ['InnerBridle', 'Inclusion', 'OreDrift', 'Diffraction'],
};
const point = new T.Vector3();

// Test projected triangles, including a face spanning the centre or a
// chord crossing the bore whose two endpoints are both outside.
function checkGate(layer) {
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    origin = new T.Vector3();
  const tri = new T.Triangle(a, b, c);
  let min = Infinity,
    max = 0;
  const solids = [];
  layer.traverse((o) => {
    if (!o.isMesh) return;
    const {
      index,
      attributes: { position, color },
    } = o.geometry;
    if (o.name === 'gate-field') {
      assert.ok(o.material.transparent && !o.material.depthWrite && o.material.blending === T.AdditiveBlending);
      if (!o.isSkinnedMesh)
        assert.ok(
          color.array.every((v) => v >= 0 && v <= 0.15),
          'opaque lens at idle',
        );
      return;
    }
    assert.ok(!o.isSkinnedMesh);
    solids.push(o);
    for (let i = 0; i < index.count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const v = (j === 0 ? a : j === 1 ? b : c)
          .fromBufferAttribute(position, index.getX(i + j))
          .applyMatrix4(o.matrixWorld);
        assert.ok(Math.abs(v.z) <= 16.5 * GATE_VISUAL_SCALE, 'approach depth');
        v.z = 0;
        max = Math.max(max, v.length());
      }
      tri.closestPointToPoint(origin, point);
      if (Number.isFinite(point.length())) min = Math.min(min, point.length());
      else {
        // An edge-on triangle projects to a line. Test the chords even
        // when its degenerate barycentric denominator was zero.
        for (const [a, b] of [
          [tri.a, tri.b],
          [tri.b, tri.c],
          [tri.c, tri.a],
        ]) {
          if (a.equals(b)) min = Math.min(min, a.length());
          else min = Math.min(min, new T.Line3(a, b).closestPointToPoint(origin, true, point).length());
        }
      }
    }
  });
  assert.ok(min >= BORE_RADIUS && min < BORE_RADIUS + 2, 'bore ' + min);
  assert.ok(max >= BORE_RADIUS + OUTLINE_BREAKER_MIN);
  for (const side of [-1, 1]) {
    const ray = new T.Raycaster(
      new T.Vector3(0, 0, side * ARRIVAL_OFFSET),
      new T.Vector3(0, 0, -side),
      0,
      2 * ARRIVAL_OFFSET,
    );
    assert.equal(ray.intersectObjects(solids, false).length, 0);
  }
}

function inspect(layer, kind) {
  layer.updateWorldMatrix(true, false);
  layer.updateMatrixWorld(true);
  let tris = 0,
    batches = 0,
    radius = 0;
  const attached = new Set();
  layer.traverse((o) => {
    if (!o.isMesh) return;
    const { index, attributes } = o.geometry;
    const count = attributes.position.count;
    assert.equal(attributes.normal.count, count);
    assert.equal(attributes.color.count, count);
    assert.equal(attributes.uv.count, count);
    assert.ok(index && index.count > 0 && index.count % 3 === 0 && index.array.every((i) => i < count));
    for (const a of Object.values(attributes)) assert.ok(a.array.every(Number.isFinite));
    tris += index.count / 3;
    batches++;
    for (let i = 0; i < count; i++) {
      if (o.isSkinnedMesh) {
        const bone = o.skeleton.bones[attributes.skinIndex.getX(i)];
        assert.equal(attributes.skinWeight.getX(i), 1);
        attached.add(bone.name);
      }
      o.getVertexPosition(i, point);
      assert.ok(point.toArray().every(Number.isFinite));
      if (o.isSkinnedMesh) assert.ok(o.boundingSphere.containsPoint(point), kind + ' animated bounds');
      point.applyMatrix4(o.matrixWorld);
      radius = Math.max(radius, Math.hypot(point.x, point.z));
      if (kind === 'station') assert.ok(point.y >= -26 && point.y <= 33);
    }
  });
  assert.deepEqual(attached, new Set(mechanisms[kind]));
  assert.ok(batches <= 6 && batches > 1, kind + ' ' + batches + ' draw calls');
  if (kind === 'gate') checkGate(layer);
  else assert.ok(radius >= (kind === 'station' ? 25 : 10) && radius <= 32, kind + ' radius ' + radius);
  return tris;
}

function pose(layer, kind) {
  return mechanisms[kind].map((name) => {
    const node = layer.getObjectByName(name);
    return [...node.position.toArray(), ...node.rotation.toArray().slice(0, 3), ...node.scale.toArray()];
  });
}

function checkMotion(layer, kind, initial, t) {
  const f = (t * Math.PI) / 12;
  const current = pose(layer, kind);
  const equal = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, kind + ' expected ' + b + ', got ' + a);
  for (let i = 0; i < current.length; i++) {
    const [x, y, z, rx, ry, rz, s] = current[i];
    assert.notDeepEqual(current[i], initial[i]);
    if (kind === 'wreck') {
      const [x0, y0, z0, phase] = initial[i];
      equal(x - x0, 0.227 * (Math.sin(phase + f) - Math.sin(phase)));
      equal(y - y0, 0.366 * (Math.cos(phase + f) - Math.cos(phase)));
      equal(z - z0, 0.462 * (Math.sin(phase + f) - Math.sin(phase)));
      equal(rx, phase + f * ((i % 3) - 1));
      equal(ry, phase * 0.576 + f * (i % 2 ? 1 : -1));
      equal(rz, phase + 0.35 * Math.cos(f + phase));
    }
    if (kind === 'gate') {
      const j = i % 4,
        k = 0.5 + 0.5 * Math.sin(f * 4 - j * 1.16);
      equal(z, 0.085 + 0.357 * j + 0.199 * k);
      equal(s, 0.194 + 0.223 * j + 0.197 * k);
    }
  }
  if (kind === 'station') {
    equal(current[0][4], -0.595 + 2 * f);
    equal(current[1][4], -0.595 - f);
    equal(current[2][4], -f);
    const u = (0.5 - 0.5 * Math.cos(2 * f + 0.84)) ** 1.65;
    equal(current[3][2], -7.56 - 3.382 * u);
  }
  return current;
}

function capture(layer) {
  layer.updateWorldMatrix(true, false);
  layer.updateMatrixWorld(true);
  const vertices = new Map();
  layer.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const attr = o.geometry.attributes.skinIndex;
    for (let i = 0; i < attr.count; i++) {
      const bone = o.skeleton.bones[attr.getX(i)];
      if (vertices.has(bone.name)) continue;
      vertices.set(bone.name, o.getVertexPosition(i, new T.Vector3()).applyMatrix4(o.matrixWorld));
    }
  });
  return vertices;
}

function resources(root) {
  const resources = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const r of [o.geometry, o.material, o.material.map]) if (r) resources.add(r);
    if (o.skeleton) {
      assert.ok(o.skeleton.boneTexture?.isDataTexture, 'bone textures prepared before first render');
      resources.add(o.skeleton.boneTexture);
    }
  });
  return resources;
}
function audit(root) {
  const counts = new Map();
  for (const r of resources(root)) {
    counts.set(r, 0);
    r.addEventListener('dispose', () => counts.set(r, counts.get(r) + 1));
  }
  return (next) => {
    const active = next ? resources(next) : new Set();
    for (const [r, n] of counts) {
      const reusable = r.userData?.shared === true;
      assert.equal(n, reusable ? 0 : 1, root.name + ' ' + r.type + ' disposal');
      if (next) assert.equal(active.has(r), reusable);
    }
  };
}

// Include cold construction in the independence check.
const saved = Math.random;
try {
  Math.random = () => {
    throw Error('artwork consumed simulation randomness');
  };
  for (const kind of Object.keys(mechanisms)) buildVeridianPlace(kind);
  const gate = buildVeridianPlace('gate'),
    other = buildVeridianPlace('gate');
  gate.power.value = 1.68;
  gate.animate(3, false);
  assert.equal(other.power.value, 1);
  assert.equal(gate.materials.get('field').opacity, 1.68);
  assert.notEqual(gate.materials.get('light'), other.materials.get('light'));
  assert.equal(
    gate.group.getObjectByName('gate-paint').geometry,
    other.group.getObjectByName('gate-paint').geometry,
  );
  assert.notEqual(
    gate.group.getObjectByName('RefractionA0').scale.x,
    other.group.getObjectByName('RefractionA0').scale.x,
  );
} finally {
  Math.random = saved;
}

for (const kind of Object.keys(mechanisms)) {
  const landmark = !['station', 'gate'].includes(kind);
  const id = (landmark ? 'landmark:' : '') + kind + ':veridian';
  const entry = MODEL_BY_ID.get(id);
  if (kind === 'station') {
    assert.ok(entry?.load && !entry.build, id);
    continue;
  }
  assert.ok(entry.build && !entry.load, id);
  const model = entry.build();
  const near = model.object.getObjectByName('veridian-' + kind + '-near');
  const far = model.object.getObjectByName('veridian-' + kind + '-far');
  const initial = pose(near, kind),
    before = capture(near);
  camera.position.z = 10;
  model.update(2, false, camera);
  assert.ok(near.visible && !far.visible);
  const live = checkMotion(near, kind, initial, 2);
  const after = capture(near);
  for (const name of mechanisms[kind])
    assert.ok(before.get(name).distanceTo(after.get(name)) > 1e-5, 'frozen ' + name);
  const high = inspect(near, kind);
  camera.position.z = 1e4;
  model.update(10, true, camera);
  assert.ok(!near.visible && far.visible);
  assert.deepEqual(pose(near, kind), live);
  assert.deepEqual(pose(far, kind), live);
  const low = inspect(far, kind);
  assert.ok(high <= 1e5 && low > 0 && low < high / 2, id + ' ' + high + '/' + low);
  camera.position.z = 10;
  model.update(10.1, false, camera);
  assert.deepEqual(checkMotion(near, kind, initial, 2.1), pose(far, kind));
  if (kind === 'station') {
    // Include the instant of greatest extension of the tender beyond
    // its mooring. The eight seconds in reduced motion did not count.
    const peak = 6 - (6 * 0.84) / Math.PI;
    model.update(8 + peak, false, camera);
    checkMotion(near, kind, initial, peak);
    assert.equal(inspect(near, kind), high);
  }
  if (landmark) {
    model.object.traverse((o) => assert.equal(o.userData.poiId, 'model-' + kind + '-veridian'));
    const disposed = audit(model.object);
    model.dispose();
    disposed();
    const session = createSession();
    const second = buildCoreFactionLandmark('veridian', kind, { id }, helpersFor(session));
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
ctx.world.currentSystem = 'veridian';
const station = initStation(ctx),
  gates = initGate(ctx);
const tracked = ['veridian-spire', 'assay-crossing'].map((name) => {
  const root = scene.getObjectByName(name);
  return { name, root, disposed: audit(root) };
});
ctx.world.currentSystem = 'vd_survey';
ctx.lastEvents.push({ type: 'systemLoaded', to: ctx.world.currentSystem });
station.update(1 / 60);
gates.update(1 / 60);
for (const { name, root, disposed } of tracked) {
  const next = scene.getObjectByName(name);
  assert.notEqual(next, root);
  disposed(next);
}
console.log('Veridian Combine places PASS');
