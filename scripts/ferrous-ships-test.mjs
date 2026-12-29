// Exercise the compressed fleet with actual LOD, effect and preview bindings.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import * as THREE from 'three';
import { MODEL_CATALOG } from '../src/game/model-catalog.js';
import { scaleFor } from '../src/game/ship-scale.js';
import { animateShipMesh, buildPlayerPlatedMesh, buildShipMesh } from '../src/systems/npc.js';
import {
  configureShipAssetFileReader,
  primeShipAsset,
  releaseShipAsset,
} from '../src/systems/ship-assets.js';
import { createPreviewHullEntry, disposePreviewHullEntry } from '../src/systems/yard-preview.js';
import { installDomStubs } from './lib/boot-harness.mjs';

installDomStubs();
window.innerHeight = 900;
const faction = 'ferrous';
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 20000);
const fleet = { light: 2, ace: 2, cutter: 2, heavy: 4, frigate: 4, freighter: 6 };
const identity = new THREE.Matrix4();
configureShipAssetFileReader((path) => readFile(new URL('../public' + path, import.meta.url)));

async function ready(ship, count) {
  const stop = Date.now() + 45000;
  while (ship.userData.loadedLods.size < count && Date.now() < stop) await delay(10);
  assert.equal(ship.userData.loadedLods.size, count, ship.userData.assetInstanceKey);
}

function checkLevel(root, materials, key) {
  assert.deepEqual(root.userData.rig, []);
  const size = new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3());
  const [min, max] = scaleFor(key).span;
  assert.ok(size.z >= min && size.z <= max, key + ' length ' + size.z);
  const used = new Set();
  let triangles = 0;
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    used.add(mesh.material);
    const { attributes: a, index } = mesh.geometry;
    assert.ok(a._rig.normalized && a._rig.itemSize === 4);
    for (const attr of [a._rig, a.color, a.uv]) assert.equal(attr.count, a.position.count);
    assert.ok(
      a._rig.array.every((v, i) => i % 4 !== 0 || v === 0),
      'only the fixed slot is used',
    );
    triangles += (index ?? a.position).count / 3;
  });
  assert.deepEqual(used, materials);
  return triangles;
}

function checkDrives(ship, count) {
  ship.updateMatrixWorld(true);
  const { bead, core, halo, drives } = ship.userData.thruster;
  assert.equal(drives.sockets.length, count);
  const sites = new Set();
  for (const [i, { joint, bind }] of drives.sockets.entries()) {
    assert.equal(joint, 0);
    const pos = new THREE.Vector3().setFromMatrixPosition(bind).multiplyScalar(drives.meshScale);
    assert.ok(pos.z > 0);
    sites.add(pos.toArray().join(','));
    for (const mesh of [bead, core, halo]) {
      assert.ok(mesh.visible && mesh.isInstancedMesh && mesh.count === count);
      const m = new THREE.Matrix4();
      mesh.getMatrixAt(i, m);
      m.premultiply(mesh.matrixWorld);
      const offset = new THREE.Vector3().setFromMatrixPosition(m).sub(pos);
      assert.ok(Math.hypot(offset.x, offset.y) < 1e-4, 'plume left axis');
      assert.ok(mesh === bead ? Math.abs(offset.z) < 1e-4 : offset.z > 0, 'misplaced drive effect');
    }
  }
  assert.equal(sites.size, count, 'each flare has its own nozzle');
}

for (const [key, count] of Object.entries(fleet)) {
  const levels = key === 'freighter' ? 4 : 3;
  await primeShipAsset(faction, key);
  const preview = createPreviewHullEntry({ faction, classKey: key, hullKind: 'built' });
  assert.equal(preview.fallback, false);
  const pirate = await MODEL_CATALOG.find((row) => row.id === 'ship:ferrous:' + key + ':pirate').load();
  const ship = buildShipMesh(key, faction, 'trader');
  const player = buildPlayerPlatedMesh(key, faction);
  const peers = [ship, player, preview.object, pirate.object];
  const scene = new THREE.Scene();
  scene.add(...peers);
  await Promise.all(peers.map((s) => ready(s, levels)));
  const { lod, radius, ferrous, privateMaterials } = ship.userData;
  assert.equal(privateMaterials.size, 3);
  assert.notEqual(
    ferrous.materials.hullVC.color.getHex(),
    pirate.object.userData.ferrous.materials.hullVC.color.getHex(),
  );

  const costs = [];
  for (const [i, { object }] of lod.levels.entries()) {
    if (i) assert.equal(object.userData.lodIndex, i);
    const root = object.getObjectByName('RIMWARD_SHIP_ROOT');
    const tris = checkLevel(root, privateMaterials, key);
    assert.ok(tris > 0 && tris <= [60000, 24000, 8000, 4000][i]);
    if (i) assert.ok(tris < costs[i - 1]);
    costs.push(tris);
    camera.position.z = (radius * window.innerHeight) / (Math.tan(Math.PI / 6) * [520, 145, 50, 14][i]);
    camera.updateMatrixWorld();
    animateShipMesh(ship, i + 1, false, camera, 30);
    assert.equal(lod.getCurrentLevel(), i);
  }

  for (const [t, reduced] of [
    [10, false],
    [40, true],
    [60, false],
  ]) {
    preview.update(t, reduced);
    pirate.update(t, reduced);
    for (const s of [player, ship]) {
      s.userData.glow.scale.setScalar(reduced ? 0.4 : 1.7);
      animateShipMesh(s, t, reduced, null, 30);
      checkDrives(s, count);
    }
    for (const s of peers) {
      assert.equal(s.userData.mixer, undefined);
      assert.deepEqual(s.userData.ferrous.rig.matrices, [identity]);
    }
  }
  let disposed = 0;
  for (const m of privateMaterials) m.addEventListener('dispose', () => disposed++);
  releaseShipAsset(ship);
  releaseShipAsset(ship);
  assert.equal(disposed, 3);
  assert.equal(player.userData.privateMaterials.size, 3);
  releaseShipAsset(player);
  disposePreviewHullEntry(preview);
  releaseShipAsset(pirate.object);
  console.log(key, count, 'fixed drives, triangles', costs.join(' / '));
}
configureShipAssetFileReader(null);
console.log('Ferrous rigid fleet, drive socket, LOD and preview checks passed.');
