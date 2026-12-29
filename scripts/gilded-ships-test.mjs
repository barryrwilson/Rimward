// Exercise the real compressed assets, including lower LODs attached after
// the first frame. Check nozzle visibility as well as the effect transforms.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import * as T from 'three';
import { MODEL_CATALOG } from '../src/game/model-catalog.js';
import { scaleFor } from '../src/game/ship-scale.js';
import { animateShipMesh, buildPlayerPlatedMesh, buildShipMesh } from '../src/systems/npc.js';
import { configureShipAssetFileReader, primeShipAsset, releaseShipAsset } from '../src/systems/ship-assets.js';
import { createPreviewHullEntry, disposePreviewHullEntry } from '../src/systems/yard-preview.js';
import { installDomStubs } from './lib/boot-harness.mjs';

installDomStubs();
window.innerHeight = 900;
configureShipAssetFileReader(path => readFile(new URL('../public' + path, import.meta.url)));
const camera = new T.PerspectiveCamera(60, 16 / 9, .1, 20000);
const fleet = { light: 2, ace: 2, cutter: 2, heavy: 4, frigate: 4, freighter: 6 };

async function loaded(ship, levels) {
  const until = Date.now() + 45000;
  while (ship.userData.loadedLods.size < levels && Date.now() < until) await delay(10);
  assert.equal(ship.userData.loadedLods.size, levels, ship.userData.assetInstanceKey);
}

function checkDrives(ship, count, verifyPlume = true) {
  ship.updateMatrixWorld(true);
  const { bead, core, halo, drives } = ship.userData.thruster;
  assert.equal(drives.sockets.length, count);
  const positions = drives.sockets.map(({ joint, bind }, i) => {
    assert.equal(joint, 0);
    const nozzle = new T.Vector3().setFromMatrixPosition(bind).multiplyScalar(drives.meshScale);
    assert.ok(nozzle.z > 0);
    for (const part of verifyPlume ? [bead, core, halo] : [bead]) {
      assert.ok(part.visible && part.isInstancedMesh && part.count === count);
      const m = new T.Matrix4();
      part.getMatrixAt(i, m);
      const offset = new T.Vector3().setFromMatrixPosition(m.premultiply(part.matrixWorld)).sub(nozzle);
      assert.ok(Math.hypot(offset.x, offset.y) < 1e-4, 'effect left its nozzle axis');
      assert.ok(part === bead ? Math.abs(offset.z) < 1e-4 : offset.z > 0, 'misplaced drive effect');
    }
    return nozzle;
  });
  assert.equal(new Set(positions.map(p => p.toArray().join(','))).size, count);
  return positions;
}

function checkLevels(ship, key, count) {
  const { privateMaterials, lod, radius } = ship.userData;
  assert.equal(privateMaterials.size, 3);
  const costs = [];
  for (const [i, { object }] of lod.levels.entries()) {
    camera.position.z = radius * window.innerHeight / (Math.tan(Math.PI / 6) * [520, 145, 50, 14][i]);
    camera.updateMatrixWorld();
    animateShipMesh(ship, i + 1, false, camera, 30);
    assert.equal(lod.getCurrentLevel(), i);
    const root = object.getObjectByName('RIMWARD_SHIP_ROOT');
    assert.deepEqual(root.userData.rig, []);
    const size = new T.Box3().setFromObject(root, true).getSize(new T.Vector3());
    const [min, max] = scaleFor(key).span;
    assert.ok(size.z >= min && size.z <= max);
    let triangles = 0;
    const used = new Set();
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      used.add(mesh.material);
      const { attributes: a, index } = mesh.geometry;
      assert.ok(a._rig.normalized && a._rig.itemSize === 4);
      for (const attr of [a._rig, a.color, a.uv]) assert.equal(attr.count, a.position.count);
      assert.ok(a._rig.array.every((v, i) => i % 4 || v === 0), 'only the rigid frame is used');
      triangles += (index ?? a.position).count / 3;
    });
    assert.deepEqual(used, privateMaterials);
    assert.ok(triangles > 0 && triangles <= [60000, 24000, 8000, 4000][i]);
    if (i) assert.ok(triangles < costs[i - 1]);
    costs.push(triangles);

    // A socket is useless if plating has grown across its face.
    // At distance the game fades the plume out. The bead remains on the disk.
    for (const nozzle of checkDrives(ship, count, false)) {
      const ray = new T.Raycaster(nozzle.clone().add(new T.Vector3(0, 0, size.z)), new T.Vector3(0, 0, -1));
      const [hit] = ray.intersectObject(root);
      assert.ok(hit?.object.material === ship.userData.gilded.materials.emissiveVC,
        key + ' lod' + i + ' obscured nozzle at ' + nozzle.toArray());
    }
  }
  return costs;
}

for (const [key, count] of Object.entries(fleet)) {
  await primeShipAsset('gilded', key);
  const ship = buildShipMesh(key, 'gilded', 'trader');
  const player = buildPlayerPlatedMesh(key, 'gilded');
  const preview = createPreviewHullEntry({ faction: 'gilded', classKey: key, hullKind: 'built' });
  const pirate = await MODEL_CATALOG.find(row => row.id === 'ship:gilded:' + key + ':pirate').load();
  assert.equal(preview.fallback, false);
  const peers = [ship, player, preview.object, pirate.object];
  new T.Scene().add(...peers);
  await Promise.all(peers.map(s => loaded(s, key === 'freighter' ? 4 : 3)));
  const color = s => s.userData.gilded.materials.hullVC.color.getHex();
  assert.notEqual(color(ship), color(pirate.object));
  const costs = checkLevels(ship, key, count);
  for (const [t, reduced] of [[10, false], [40, true], [60, false]]) {
    preview.update(t, reduced);
    pirate.update(t, reduced);
    for (const s of [ship, player]) {
      s.userData.glow.scale.setScalar(reduced ? .35 : 1.6);
      animateShipMesh(s, t, reduced, null, 30);
      checkDrives(s, count);
    }
    for (const s of peers) {
      assert.equal(s.userData.mixer, undefined);
      assert.deepEqual(s.userData.gilded.rig.matrices, [new T.Matrix4()]);
    }
  }
  let disposed = 0;
  for (const m of ship.userData.privateMaterials) m.addEventListener('dispose', () => disposed++);
  releaseShipAsset(ship);
  releaseShipAsset(ship);
  assert.equal(disposed, 3);
  assert.equal(player.userData.privateMaterials.size, 3);
  releaseShipAsset(player);
  disposePreviewHullEntry(preview);
  releaseShipAsset(pirate.object);
  console.log(key, count, 'drives, triangles', costs.join(' / '));
}
configureShipAssetFileReader(null);
console.log('Gilded Chain fleet, nozzle visibility, LOD and preview checks passed.');
