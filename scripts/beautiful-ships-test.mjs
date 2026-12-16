// All production LODs must carry the same sculpt and the same swim rig.
// Run through the game loader to exercise Meshopt and GLTFLoader semantics.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import {
  NPC_CLASSES,
  buildShipAsset,
  configureShipAssetFileReader,
  primeShipAsset,
  releaseShipAsset,
  updateShipAsset,
} from '../src/systems/ship-assets.js';

const designs = {
  light: ['harp', 2.48, 7.8],
  ace: ['thorn', 1.52, 7.2],
  cutter: ['chalice', 3.48, 11],
  heavy: ['shell', 4.45, 17],
  frigate: ['spire', 4.86, 32],
  freighter: ['ark', 6.16, 51],
};

configureShipAssetFileReader((path) => readFile(new URL('../public' + path, import.meta.url)));
const scene = new THREE.Scene();
for (const key of NPC_CLASSES) {
  const [sculpt, period, length] = designs[key];
  await primeShipAsset('beautiful', key);
  const ship = buildShipAsset(key, 'beautiful');
  scene.add(ship);
  try {
    const { lod, swimUniforms: u, glow } = ship.userData;
    const count = key === 'freighter' ? 4 : 3;
    const deadline = Date.now() + 15000;
    while (lod.levels.length < count && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(lod.levels.length, count, key);
    assert.equal(glow.getObjectByName('RIMWARD_ENGINE_GLOW').visible, false);
    assert.ok(Math.abs(u.uSwimHz.value - 1 / period) < 1e-6);
    assert.ok(lod.quaternion.equals(new THREE.Quaternion()), key + ' starts in its rest pose');
    for (const { object } of lod.levels) {
      const root = object.getObjectByName('RIMWARD_SHIP_ROOT');
      assert.equal(root.userData.sculpt, sculpt);
      const bounds = new THREE.Box3().setFromObject(root, true);
      const span = bounds.max.z - bounds.min.z;
      assert.ok(Math.abs(span / length - 1) < 0.06, key + ' length ' + span);
      for (const slot of ['RIMWARD_HULL', 'RIMWARD_EMISSIVE']) {
        const { geometry, material } = root.getObjectByName(slot);
        assert.equal(material.userData.swimUniforms, u);
        assert.equal(material.side, THREE.DoubleSide);
        assert.equal(geometry.morphAttributes.position, undefined);
        const attrs = geometry.attributes;
        for (const name of ['_lumen', '_wave0', '_wave1', '_wave2', '_wave3', '_wave4', '_wave5']) {
          assert.equal(attrs[name].itemSize, 4);
          assert.equal(attrs[name].normalized, true);
          assert.equal(attrs[name].count, attrs.position.count);
        }
        // The Chalice's luminous pearl is stationary while the hull closes around it.
        if (slot === 'RIMWARD_HULL') {
          assert.ok(attrs._wave1.array.some((v) => v !== 0), key + ' has a vertical stroke');
        } else {
          assert.ok(attrs._lumen.array.some((v, i) => i % 4 !== 3 && v > 0), key + ' has luminous tissue');
        }
      }
    }

    updateShipAsset(ship, 2);
    const phase = u.uSwimPhase.value;
    const idle = u.uSwimHz.value;
    updateShipAsset(ship, 2, false, null, 1000);
    assert.equal(u.uSwimPhase.value, phase, 'a speed change must not jump phase');
    assert.ok(u.uSwimHz.value > idle);
    const cruising = u.uSwimHz.value;
    ship.userData.burnIntensity = 1;
    updateShipAsset(ship, 2.1, false, null, 1000);
    assert.ok(u.uSwimHz.value > cruising * 1.35);
    assert.notEqual(u.uSwimPhase.value, phase);
    assert.ok(u.uStroke.value.length() > 1);
    assert.ok(lod.quaternion.angleTo(new THREE.Quaternion()) > 0);
    updateShipAsset(ship, 3, true);
    assert.equal(u.uStroke.value.length(), 0);
    assert.equal(lod.quaternion.w, 1);
    const stopped = u.uSwimPhase.value;
    updateShipAsset(ship, 4, true);
    assert.equal(u.uSwimPhase.value, stopped);
    updateShipAsset(ship, 4.1);
    assert.notEqual(u.uSwimPhase.value, stopped);
    assert.ok(ship.quaternion.equals(new THREE.Quaternion()), 'visual roll stays off the simulation root');
    console.log(key, sculpt, count, 'levels OK');
  } finally {
    releaseShipAsset(ship);
    scene.remove(ship);
  }
}
