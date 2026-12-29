// Compare the actual Models entries with the same motion and geometry used in flight.
import assert from 'node:assert/strict';
import * as T from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { BORE_RADIUS, GATE_VISUAL_SCALE, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';
import { buildFreeholdPlace } from '../src/systems/freehold-places.js';
import {
  createSession,
  helpersFor,
  applyDim,
  disposeSession,
  tickSession,
  DIM,
} from '../src/systems/landmarks/kit.js';
import { buildCoreFactionLandmark } from '../src/systems/landmarks/kinds-core.js';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const camera = new T.PerspectiveCamera(60, 1, 0.1, 1e5);
const pivots = {
  station: 'farm-ring',
  gate: 'outer-wheel',
  wreck: 'debris',
  beacon: 'fresnel',
  monument: 'lantern',
  anomaly: 'survey',
};

// A chord across the bore can obstruct travel even when its ends are clear.
function edgeRadius(a, b) {
  const x = b.x - a.x,
    y = b.y - a.y;
  const d = x * x + y * y;
  const t = d > 0 ? T.MathUtils.clamp(-(a.x * x + a.y * y) / d, 0, 1) : 0;
  return Math.hypot(a.x + x * t, a.y + y * t);
}

function measure(root, kind) {
  root.updateMatrixWorld(true);
  const v = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3();
  let tris = 0,
    calls = 0,
    inner = Infinity,
    falloff = Infinity,
    outer = 0;
  root.traverseVisible((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry,
      { position, normal, color } = geo.attributes;
    assert.equal(position.count, normal.count);
    assert.equal(position.count, color.count);
    for (const attr of Object.values(geo.attributes)) assert.ok(attr.array.every(Number.isFinite));
    const index = geo.index;
    const instances = o.isInstancedMesh ? o.count : 1;
    tris += (instances * index.count) / 3;
    calls++;
    const matrix = new T.Matrix4();
    for (let j = 0; j < instances; j++) {
      if (o.isInstancedMesh) o.getMatrixAt(j, matrix);
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(matrix).applyMatrix4(o.matrixWorld);
        const radius = kind === 'gate' ? Math.hypot(v.x, v.y) : Math.hypot(v.x, v.z);
        outer = Math.max(outer, radius);
        if (kind === 'station') {
          assert.ok(v.y >= -26 && v.y <= 33);
          if (o.parent.name === 'farm-ring') assert.ok(v.y < -3, 'farm rotor rises into the berths');
        }
        if (kind === 'gate') assert.ok(Math.abs(v.z) <= 16.5 * GATE_VISUAL_SCALE, 'gate is too deep');
      }
    }
    if (kind === 'gate')
      for (let i = 0; i < index.count; i++) {
        a.fromBufferAttribute(position, index.getX(i)).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(position, index.getX(i % 3 === 2 ? i - 2 : i + 1)).applyMatrix4(o.matrixWorld);
        // Only the transparent, non-depth-writing optical falloff can
        // extend into the fly-through lane. Even the moving lamps stay out.
        if (o.name === 'gate-field') {
          assert.ok(
            o.material.transparent && !o.material.depthWrite && o.material.blending === T.AdditiveBlending,
          );
          falloff = Math.min(falloff, edgeRadius(a, b));
        } else inner = Math.min(inner, edgeRadius(a, b));
      }
  });
  if (kind === 'gate') {
    assert.ok(inner >= BORE_RADIUS, 'transit aperture ' + inner);
    assert.ok(outer >= BORE_RADIUS + OUTLINE_BREAKER_MIN);
    assert.ok(falloff > BORE_RADIUS * 0.7 && falloff < BORE_RADIUS * 0.8, 'soft blue falloff ' + falloff);
  } else if (kind === 'station') {
    assert.ok(outer >= 25 && outer <= 32, 'station radius ' + outer);
    for (let i = 0; i < 7; i++) {
      const s = [1, 0.89, 0.74, 0.9, 0.77, 1, 0.8][i];
      const axis = new T.Vector3(0, 1, 0),
        angle = (i * 2 * Math.PI) / 7;
      const start = new T.Vector3(0, 1.8, 6.5 + s * 20).multiplyScalar(1.2).applyAxisAngle(axis, angle);
      const dir = new T.Vector3(0, 0, -1).applyAxisAngle(axis, angle);
      const ray = new T.Raycaster(start, dir, 0, s * 6 * 1.2);
      assert.equal(
        ray.intersectObjects(
          root.children.filter((c) => c.visible),
          true,
        ).length,
        0,
        'blocked arrival lane ' + i,
      );
    }
  } else assert.ok(outer > 10 && outer < 32);
  if (kind === 'wreck') assert.ok(calls <= 4);
  assert.ok(calls <= (kind === 'station' || kind === 'gate' ? 6 : 5), kind + ' draw calls ' + calls);
  return tris;
}

// Compare every fragment and lamp against its own phase and speed.
function inspectWreck(near, far, time) {
  const debris = near.getObjectByName('debris'),
    distant = far.getObjectByName('debris');
  assert.equal(debris.count, 52);
  assert.equal(distant.count, 14);
  const seed = (i) => {
    const n = Math.sin(i * 93.17 + 12.78) * 21312.412;
    return n - Math.floor(n);
  };
  const actual = new T.Matrix4(),
    expected = new T.Object3D(),
    center = new T.Vector3();
  for (let i = 0; i < debris.count; i++) {
    debris.getMatrixAt(i, actual);
    const d = 0.17 + seed(i + 33) ** 2 * 1.46;
    expected.position.set(
      (seed(i) - 0.5) * 24,
      (seed(i + 71) - 0.5) * 19 + 0.63 * Math.sin(i + 0.29 * time),
      (seed(i + 133) - 0.5) * 19,
    );
    expected.scale.set(d, 0.14 * d, 0.66 * d);
    expected.rotation.set(i, i * 0.37 + time * (0.058 + seed(i) * 0.27), i * 0.673);
    expected.updateMatrix();
    assert.ok(
      actual.elements.every((v, j) => Math.abs(v - expected.matrix.elements[j]) < 1e-5),
      'shard pose ' + i,
    );
    assert.ok(debris.boundingSphere.containsPoint(center.setFromMatrixPosition(actual)));
    if (i < distant.count) {
      const other = new T.Matrix4();
      distant.getMatrixAt(i, other);
      assert.ok(other.equals(actual), 'shard moved across tiers ' + i);
    }
  }
  const hue = new T.Color(0xff6c1b);
  for (const layer of [near, far]) {
    const colors = layer.getObjectByName('wreck-light').geometry.attributes.color;
    const count = colors.count / 8;
    assert.ok(Number.isInteger(count) && count > 0);
    for (let i = 0; i < 8; i++) {
      const brightness =
        0.04 + 1.04 * (0.5 + 0.5 * Math.sin(1.9 * time + i * 3 + 0.5 * Math.sin(13 * time + i))) ** 3;
      for (let j = i * count; j < (i + 1) * count; j++) {
        assert.ok(Math.abs(colors.getX(j) - brightness * hue.r) < 1e-6, 'window ' + i);
        assert.ok(Math.abs(colors.getY(j) - brightness * hue.g) < 1e-6);
        assert.ok(Math.abs(colors.getZ(j) - brightness * hue.b) < 1e-6);
      }
    }
  }
}

for (const [kind, pivot] of Object.entries(pivots)) {
  const landmark = kind !== 'gate' && kind !== 'station';
  const id = (landmark ? 'landmark:' : '') + kind + ':freehold';
  const entry = MODEL_BY_ID.get(id);
  if (kind === 'station') {
    assert.ok(entry?.load && !entry.build, id + ' should use X4 mega-station GLB');
    continue;
  }
  assert.ok(entry.build && !entry.load, id + ' should use the animated sculpt');
  const model = entry.build();
  const near = model.object.getObjectByName('freehold-' + kind + '-near');
  const far = model.object.getObjectByName('freehold-' + kind + '-far');
  if (kind === 'wreck') inspectWreck(near, far, 0);
  const pose = (layer) => {
    const part = layer.getObjectByName(pivot);
    return part.isInstancedMesh ? part.instanceMatrix.array.slice(0, 14 * 16) : part.quaternion.toArray();
  };
  const start = pose(near);
  camera.position.z = 10;
  model.update(2, false, camera);
  assert.ok(near.visible && !far.visible);
  const count = measure(near, kind);
  const live = pose(near);
  if (kind === 'wreck') inspectWreck(near, far, 2);
  assert.notDeepEqual(start, live);
  camera.position.z = 10000;
  model.update(10, true, camera);
  assert.ok(!near.visible && far.visible);
  assert.deepEqual(pose(far), live);
  assert.deepEqual(pose(near), live);
  if (kind === 'wreck') inspectWreck(near, far, 2);
  const small = measure(far, kind);
  assert.ok(count <= 100000 && small > 0 && small < count / 2, kind + ' triangle counts ' + count + '/' + small);
  camera.position.z = 10;
  model.update(10.1, false, camera);
  assert.notDeepEqual(pose(near), live);
  assert.deepEqual(pose(near), pose(far));
  if (kind === 'wreck') inspectWreck(near, far, 2.1);
  if (landmark) {
    const owned = new Set();
    model.object.traverse((o) => {
      assert.equal(o.userData.poiId, 'model-' + kind + '-freehold');
      if (o.isMesh) {
        if (o.isInstancedMesh) owned.add(o);
        owned.add(o.geometry);
        owned.add(o.material);
      }
    });
    for (const r of owned) r.addEventListener('dispose', () => assert.ok(owned.delete(r)));
    model.dispose();
    assert.equal(owned.size, 0);
    const session = createSession();
    const second = buildCoreFactionLandmark('freehold', kind, { id }, helpersFor(session));
    const [dim] = session.dimmables;
    assert.equal(dim.list, 'visited');
    const light = second.getObjectByName(kind + '-light').material;
    const base = light.color.clone();
    applyDim(dim, true);
    assert.ok(light.color.equals(base.clone().multiplyScalar(DIM)));
    tickSession(session, 8, true, camera);
    assert.ok(light.color.equals(base.clone().multiplyScalar(DIM)));
    if (kind === 'wreck') {
      tickSession(session, 8.25, false, camera);
      inspectWreck(second.children[0], second.children[1], 0.25);
      assert.ok(light.color.equals(base.clone().multiplyScalar(DIM)));
    }
    applyDim(dim, false);
    assert.ok(light.color.equals(base));
    disposeSession(session);
  }
  console.log(id, count, small);
}

// Scene construction must not shift simulation randomness. Two adjacent
// gates have independent charge, animation and materials.
const saved = Math.random;
try {
  Math.random = () => {
    throw Error('Freehold artwork used world RNG');
  };
  const gate = buildFreeholdPlace('gate'),
    other = buildFreeholdPlace('gate');
  gate.power.value = 1.6;
  gate.animate(3, false);
  assert.equal(other.power.value, 1);
  assert.equal(other.group.getObjectByName('outer-wheel').rotation.z, 0);
  assert.notEqual(gate.materials.get('light'), other.materials.get('light'));
  assert.equal(
    gate.group.getObjectByName('gate-paint').geometry,
    other.group.getObjectByName('gate-paint').geometry,
  );
} finally {
  Math.random = saved;
}
// Visit a second Freehold system through the real flight controllers.
// Every instance-owned resource goes away once, even when several meshes
// (the two detail tiers and the moving/static parts) reference it.
{
  const { createCtx } = await import('../src/core/ctx.js');
  const { SYSTEMS } = await import('../src/game/state.js');
  const { initStation } = await import('../src/systems/station.js');
  const { initGate } = await import('../src/systems/gate.js');
  const scene = new T.Scene();
  const ctx = createCtx({ scene, camera, renderer: { domElement: document.createElement('canvas') } });
  ctx.systems = SYSTEMS;
  ctx.world.currentSystem = 'freehold';
  const station = initStation(ctx);
  const gates = initGate(ctx);

  function resources(root) {
    const entries = new Set();
    root.traverse((o) => {
      for (const r of [o.geometry, o.material, o.material?.map]) if (r) entries.add(r);
    });
    return entries;
  }

  const tracked = ['common-yard', 'orchard-crossing'].map((name) => {
    const root = scene.getObjectByName(name);
    const counts = new Map();
    for (const r of resources(root)) {
      counts.set(r, 0);
      r.addEventListener('dispose', () => counts.set(r, counts.get(r) + 1));
    }
    return { name, root, counts };
  });
  ctx.world.currentSystem = 'fh_hearth';
  ctx.lastEvents.push({ type: 'systemLoaded', to: ctx.world.currentSystem });
  station.update(1 / 60);
  gates.update(1 / 60);
  for (const { name, root, counts } of tracked) {
    const current = scene.getObjectByName(name);
    assert.notEqual(current, root);
    const next = resources(current);
    for (const [r, count] of counts) {
      const shared = Boolean(r.isBufferGeometry || r.isTexture);
      assert.equal(count, shared ? 0 : 1, name + ' disposal count for ' + r.type);
      assert.equal(next.has(r), shared, name + ' resource ownership for ' + r.type);
    }
  }
}
console.log('Freehold Compact places PASS');
