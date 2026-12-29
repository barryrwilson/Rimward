// Exercise the actual Models entries, including the same LOD and motion hooks as flight.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { BORE_RADIUS, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const { buildRimFactionLandmark } = await import('../src/systems/landmarks/kinds-rim.js');
const { createSession, helpersFor, applyDim, disposeSession } = await import(
  '../src/systems/landmarks/kit.js'
);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1e5);

function bounds(object, kind) {
  object.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  let inner = Infinity,
    outer = 0,
    low = Infinity,
    high = -Infinity,
    triangles = 0;
  object.traverseVisible((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry;
    const attr = geo.attributes.position;
    const mat = new THREE.Matrix4();
    const instances = o.isInstancedMesh ? o.count : 1;
    triangles += (instances * (geo.index?.count ?? attr.count)) / 3;
    for (let j = 0; j < instances; j++) {
      if (o.isInstancedMesh) o.getMatrixAt(j, mat);
      for (let i = 0; i < attr.count; i++) {
        p.fromBufferAttribute(attr, i).applyMatrix4(mat).applyMatrix4(o.matrixWorld);
        assert.ok(Number.isFinite(p.x + p.y + p.z));
        const r = kind === 'gate' ? Math.hypot(p.x, p.y) : Math.hypot(p.x, p.z);
        inner = Math.min(inner, r);
        outer = Math.max(outer, r);
        low = Math.min(low, p.y);
        high = Math.max(high, p.y);
      }
    }
  });
  if (kind === 'gate') {
    assert.ok(inner >= BORE_RADIUS, 'gate passage obstructed at ' + inner);
    assert.ok(outer >= BORE_RADIUS + OUTLINE_BREAKER_MIN);
  } else if (kind === 'station') {
    assert.ok(outer >= 25 && outer <= 32 && low >= -26 && high <= 33, JSON.stringify({ outer, low, high }));
  }
  return triangles;
}

function checkCradle(model, shell, bend) {
  const pads = model.object.getObjectsByProperty('name', 'beautiful-pad');
  const [close, distant] = model.object.getObjectByName('cradle-crown').children;
  assert.equal(pads.length, 5);
  assert.equal(close.children.length, 19);
  const triangle = new THREE.Triangle();
  const matrix = new THREE.Matrix4();
  for (const t of [0, 2, 4, 7, 12]) {
    camera.position.z = 10;
    model.update(t, false, camera);
    model.object.updateMatrixWorld(true);
    assert.ok(close.visible && shell.visible);
    for (const pad of pads) {
      // Bound the deck, rings and lights in the moving pad's own frame.
      const deck = new THREE.Box3();
      for (const part of pad.children) {
        part.geometry.computeBoundingBox();
        deck.union(part.geometry.boundingBox.clone().applyMatrix4(part.matrix));
      }
      for (const mesh of shell.children) {
        const { attributes, index, boundingSphere } = mesh.geometry;
        // Arc length bounds the shader's displacement at every bend phase.
        const reach = boundingSphere.center.length() + boundingSphere.radius;
        const clearance = deck.clone().expandByScalar(reach * Math.abs(bend));
        matrix.copy(pad.matrixWorld).invert().multiply(mesh.matrixWorld);
        const vertices = attributes.position.clone().applyMatrix4(matrix);
        for (let i = 0; i < index.count; i += 3) {
          triangle.setFromAttributeAndIndices(vertices, index.getX(i), index.getX(i + 1), index.getX(i + 2));
          if (clearance.intersectsTriangle(triangle))
            assert.fail(`${mesh.name} intersects pad ${pad.userData.pad} clearance at ${t}s`);
        }
      }
    }
    // Cross the threshold with motion frozen, then keep animating at distance.
    camera.position.z = 10000;
    for (const frozen of [true, false]) {
      model.update(t + 0.5, frozen, camera);
      model.object.updateMatrixWorld(true);
      assert.ok(distant.visible && !close.visible);
      let n = 0;
      for (const whorl of distant.children) {
        for (let i = 0; i < whorl.count; i++) {
          whorl.getMatrixAt(i, matrix);
          matrix.premultiply(whorl.matrixWorld);
          const petal = close.children[n++].children[0];
          assert.ok(
            matrix.elements.every((x, k) => Math.abs(x - petal.matrixWorld.elements[k]) < 1e-5),
            `Petal ${n} lost its pose at ${t}s (frozen=${frozen})`,
          );
        }
      }
      assert.equal(n, close.children.length);
    }
  }
}

for (const kind of ['station', 'gate', 'wreck', 'beacon', 'monument', 'anomaly']) {
  const landmark = kind !== 'station' && kind !== 'gate';
  const id = (landmark ? 'landmark:' : '') + kind + ':beautiful';
  const entry = MODEL_BY_ID.get(id);
  if (kind === 'station') {
    assert.ok(entry?.load && !entry.build, id + ' should use X4 mega-station GLB');
    continue;
  }
  assert.ok(entry?.build && !entry.load, id + ' should use its living sculpt');
  const model = entry.build();
  const name =
    kind === 'station' ? 'cradle-nursery' : kind === 'gate' ? 'beautiful-mantle' : 'beautiful-' + kind;
  const field = model.object.getObjectByName(name);
  if (kind === 'monument') {
    const mirror = model.object.getObjectByName('mirror-obelisk');
    assert.equal(mirror.userData.poiId, 'model-monument-beautiful');
    assert.ok(mirror.material.metalness > 0.5);
  }
  const [near, far] = field.children;
  const owned = new Set();
  let time, bend;
  field.traverse((part) => {
    if (landmark) assert.equal(part.userData.poiId, 'model-' + kind + '-beautiful');
    if (!part.geometry) return;
    const { position, normal, color } = part.geometry.attributes;
    assert.equal(position.count, normal.count);
    assert.equal(position.count, color.count);
    assert.ok(normal.array.every(Number.isFinite) && color.array.every(Number.isFinite));
    owned.add(part.geometry);
    owned.add(part.material);
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    part.material.onBeforeCompile(shader);
    time ??= shader.uniforms.uTime;
    bend ??= shader.uniforms.uBend.value;
    assert.equal(shader.uniforms.uTime, time);
    assert.ok(shader.vertexShader.includes('transformed.xy') && shader.fragmentShader.includes('uPower'));
  });
  if (kind === 'station') checkCradle(model, near, bend);
  camera.position.z = 10;
  model.update(1, false, camera);
  assert.ok(time.value > 0 && near.visible && !far.visible);
  const nearCount = bounds(model.object, kind);
  const phase = time.value;
  camera.position.z = 10000;
  model.update(3, true, camera);
  assert.ok(!near.visible && far.visible);
  assert.equal(time.value, phase);
  const farCount = bounds(model.object, kind);
  assert.ok(
    nearCount > 10000 && nearCount < 100000 && farCount > 0 && farCount < nearCount * 0.5,
    kind + ' near/far triangles ' + nearCount + '/' + farCount,
  );
  camera.position.z = 10;
  model.update(3.25, false, camera);
  assert.ok(time.value > phase && near.visible && !far.visible);
  if (landmark) {
    for (const resource of owned)
      resource.addEventListener('dispose', () => assert.ok(owned.delete(resource)));
    model.dispose();
    assert.equal(owned.size, 0);
    const session = createSession();
    const other = buildRimFactionLandmark('beautiful', kind, { id }, helpersFor(session));
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    other.getObjectByName('Photophores').material.onBeforeCompile(shader);
    assert.notEqual(shader.uniforms.uTime, time);
    const [dim] = session.dimmables;
    assert.equal(dim.list, 'visited');
    applyDim(dim, true);
    assert.ok(shader.uniforms.uPower.value > 0 && shader.uniforms.uPower.value < 1);
    applyDim(dim, false);
    assert.equal(shader.uniforms.uPower.value, 1);
    disposeSession(session);
  }
  console.log(kind, nearCount, farCount);
}
console.log('Beautiful Ones places PASS');
