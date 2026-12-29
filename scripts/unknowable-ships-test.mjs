// Exercise the same asset API used by traffic, the player and the model browser.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  NPC_CLASSES, buildShipAsset, configureShipAssetFileReader, isShipAssetReady,
  primeShipAsset, releaseShipAsset, updateShipAsset,
} from '../src/systems/ship-assets.js';
import { scaleFor } from '../src/game/ship-scale.js';

const faction = 'unknowables';
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 20000);
globalThis.window = { innerHeight: 900 };
configureShipAssetFileReader(async (path) => assert.fail('Unexpected legacy asset ' + path));
const budgets = [120000, 24000, 8000, 4000];

for (const key of NPC_CLASSES) {
  assert.equal(isShipAssetReady(faction, key), false);
  assert.throws(() => buildShipAsset(key, faction), /not primed/);
  const saved = Math.random;
  let ship, other;
  try {
    Math.random = () => assert.fail('Field construction consumed the simulation RNG');
    await Promise.all(['trader', 'pirate'].map(role => primeShipAsset(faction, key, role)));
    assert.ok(isShipAssetReady(faction, key));
    ship = buildShipAsset(key, faction);
    other = buildShipAsset(key, faction, 'pirate');
  } finally {
    Math.random = saved;
  }

  const { lod, field, glow, radius, privateMaterials } = ship.userData;
  assert.notEqual(ship.uuid, other.uuid);
  assert.notEqual(field.time, other.userData.field.time);
  assert.equal(ship.userData.shipVisual, lod);
  assert.equal(lod.levels.length, key === 'freighter' ? 4 : 3);
  assert.ok(glow.isGroup && !glow.children.length);
  assert.equal(ship.getObjectByName('RIMWARD_ENGINE_GLOW'), undefined);
  assert.equal(ship.userData.mixer, undefined);
  const [min, max] = scaleFor(key).span;
  const span = new THREE.Box3().setFromObject(lod).getSize(new THREE.Vector3());
  assert.ok(Math.max(...span.toArray()) >= min && Math.max(...span.toArray()) <= max);
  ship.updateMatrixWorld(true);
  const counts = [];
  let disposed = 0;
  const onSharedDispose = () => assert.fail('Disposed a shared field resource');
  for (const [index, { object }] of lod.levels.entries()) {
    const peer = other.userData.lod.levels[index].object;
    assert.equal(object.name, 'unknowables-' + key + '-lod' + index);
    assert.ok(object.getObjectByName('Flux filaments'));
    assert.ok(object.getObjectByName('Anchor masses'));
    assert.ok(object.children.length <= (index >= 2 ? 3 : 6));
    let triangles = 0;
    for (const child of object.children) {
      const { material, geometry } = child;
      const sibling = peer.getObjectByName(child.name);
      assert.equal(geometry, sibling.geometry);
      assert.notEqual(material, sibling.material);
      assert.ok(material.isShaderMaterial && privateMaterials.has(material));
      assert.equal(material.uniforms.uTime, field.time);
      if (material.transparent) {
        assert.equal(material.uniforms.uFieldPower, field.power);
        assert.equal(material.uniforms.uPirate.value, false);
        assert.equal(sibling.material.uniforms.uPirate.value, true);
        assert.equal(material.depthWrite, false);
      }
      material.addEventListener('dispose', () => disposed++);
      geometry.addEventListener('dispose', onSharedDispose);
      if (child.isMesh) triangles += geometry.index.count / 3 * (geometry.instanceCount ?? 1);
    }
    assert.ok(triangles > 0 && triangles <= budgets[index], key + ' tier ' + index + ' cost ' + triangles);
    if (index) assert.ok(triangles < counts[index - 1]);
    counts.push(triangles);
    const pixels = [520, 145, 50, 14][index];
    camera.position.z = radius * window.innerHeight / (Math.tan(Math.PI / 6) * pixels);
    camera.updateMatrixWorld();
    updateShipAsset(ship, index + 1, false, camera);
    assert.equal(lod.getCurrentLevel(), index);
    assert.equal(lod.levels.filter(level => level.object.visible).length, 1);
    assert.equal(field.time.value, index + 1);
  }
  const moving = lod.levels[0].object.getObjectByName('Cell streams');
  const cells = { cutter: 22, frigate: 36, freighter: 2304 }[key] ?? 0;
  assert.equal(moving?.geometry.instanceCount ?? 0, cells);
  if (moving) assert.equal(moving.geometry.attributes.route.count, cells);

  const frozen = field.time.value;
  updateShipAsset(ship, 10, true);
  updateShipAsset(ship, 20, true);
  assert.equal(field.time.value, frozen);
  assert.equal(other.userData.field.time.value, 0);
  glow.visible = false;
  updateShipAsset(ship, 20.25);
  assert.equal(field.time.value, frozen + 0.25);
  assert.ok(field.power.value < 1);
  assert.equal(other.userData.field.power.value, 1);
  const materials = privateMaterials.size;
  releaseShipAsset(ship);
  releaseShipAsset(ship);
  assert.equal(disposed, materials);
  assert.equal(privateMaterials.size, 0);
  updateShipAsset(other, 2);
  assert.equal(other.userData.field.time.value, 2);
  other.traverse(child => child.geometry?.removeEventListener('dispose', onSharedDispose));
  releaseShipAsset(other);
  console.log(key, 'triangles by tier', counts.join(' / '));
}
configureShipAssetFileReader(null);
assert.equal(isShipAssetReady(faction, 'light'), false);
console.log('Unknowables: all six fields, detail tiers, motion, livery and release passed.');
