// Exercise the real packed fleet from flight, the shipyard and Models.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import * as T from 'three';
import { MODEL_CATALOG } from '../src/game/model-catalog.js';
import { animateShipMesh, buildPlayerPlatedMesh, buildShipMesh } from '../src/systems/npc.js';
import { configureShipAssetFileReader, primeShipAsset, releaseShipAsset } from '../src/systems/ship-assets.js';
import { createPreviewHullEntry, disposePreviewHullEntry } from '../src/systems/yard-preview.js';
import { installDomStubs } from './lib/boot-harness.mjs';

installDomStubs();
window.innerHeight = 900;
configureShipAssetFileReader(path => readFile(new URL('../public' + path, import.meta.url)));
const camera = new T.PerspectiveCamera(60, 16 / 9, .1, 20000);
const fleet = {
  light: [7.878, 1], ace: [8.106, 2], cutter: [11.178, 2],
  heavy: [18.452, 4], frigate: [31.285, 4], freighter: [50.26, 7],
};

async function ready(object, count) {
  const until = Date.now() + 45000;
  while (object.userData.loadedLods.size < count && Date.now() < until) await delay(10);
  assert.equal(object.userData.loadedLods.size, count, object.userData.assetInstanceKey);
}

function checkLevel(ship, level, length, engines) {
  const { lod, thruster, congregation, radius } = ship.userData;
  camera.position.z = radius * window.innerHeight / (Math.tan(Math.PI / 6) * [520, 145, 50, 14][level]);
  camera.updateMatrixWorld();
  animateShipMesh(ship, level + 1, false, camera, 30);
  ship.updateMatrixWorld(true);
  assert.equal(lod.getCurrentLevel(), level);
  const root = lod.levels[level].object.getObjectByName('RIMWARD_SHIP_ROOT');
  assert.deepEqual(root.userData.rig, []);
  const bounds = new T.Box3().setFromObject(root, true);
  const size = bounds.getSize(new T.Vector3());
  assert.ok(Math.abs(size.z - length) < .01, 'preserve the previous flight length');
  assert.ok(size.x > .26 * length && size.y > .31 * length, 'foils lost at distance');
  const { hullVC, emissiveVC, glassVC } = congregation.materials;
  const batches = [];
  let triangles = 0;
  root.traverse(part => {
    if (!part.isMesh) return;
    batches.push(part.material);
    const { attributes: a, index } = part.geometry;
    triangles += (index ?? a.position).count / 3;
    assert.equal(a._rig.itemSize, 4);
    assert.ok(a._rig.normalized && a._rig.array.every((v, i) => i % 4 || v === 0));
    for (const attr of [a._rig, a.color, a.uv]) assert.equal(attr.count, a.position.count);
    if (part.material === glassVC) {
      const glass = new T.Box3().setFromObject(part, true);
      assert.ok(glass.min.z < -.3 * length && glass.max.z < 0, 'forward Wakeglass nave');
    }
  });
  assert.equal(batches.length, 3);
  assert.deepEqual(new Set(batches), new Set([hullVC, emissiveVC, glassVC]));
  assert.ok(triangles > 0 && triangles <= [60000, 24000, 8000, 4000][level]);
  // Every drive must sit on an unobstructed, illuminated opening.
  const { drives, bead } = thruster;
  assert.equal(drives.sockets.length, engines);
  assert.equal(bead.count, engines);
  const sockets = new Set();
  for (const [i, socket] of drives.sockets.entries()) {
    const nozzle = new T.Vector3().setFromMatrixPosition(socket.bind).multiplyScalar(drives.meshScale);
    assert.ok(nozzle.z > length * .4);
    const m = new T.Matrix4();
    bead.getMatrixAt(i, m);
    assert.ok(new T.Vector3().setFromMatrixPosition(m.premultiply(bead.matrixWorld)).distanceTo(nozzle) < 1e-4);
    sockets.add(nozzle.toArray().join(','));
    const ray = new T.Raycaster(nozzle.add(new T.Vector3(0, 0, length)), new T.Vector3(0, 0, -1));
    assert.ok(ray.intersectObject(root)[0]?.object.material === emissiveVC, 'drive hidden behind plating');
  }
  assert.equal(sockets.size, engines);
  return triangles;
}

for (const [key, [length, engines]] of Object.entries(fleet)) {
  const faction = 'congregation';
  await primeShipAsset(faction, key);
  const ship = buildShipMesh(key, faction, 'trader');
  const player = buildPlayerPlatedMesh(key, faction);
  const yard = createPreviewHullEntry({ faction, classKey: key, hullKind: 'built' });
  assert.equal(yard.fallback, false);
  const pirate = await MODEL_CATALOG.find(row => row.id === 'ship:congregation:' + key + ':pirate').load();
  const objects = [ship, player, yard.object, pirate.object];
  new T.Scene().add(...objects);
  await Promise.all(objects.map(s => ready(s, key === 'freighter' ? 4 : 3)));
  const finish = s => s.userData.congregation.materials.hullVC.color.getHex();
  assert.notEqual(finish(ship), finish(pirate.object));
  const costs = ship.userData.lod.levels.map((_, i) => checkLevel(ship, i, length, engines));
  assert.ok(costs.every((v, i) => !i || v < costs[i - 1]));
  for (const reduced of [false, true]) {
    yard.update(10, reduced);
    pirate.update(10, reduced);
    animateShipMesh(player, 10, reduced, null, 30);
    for (const o of objects) assert.deepEqual(o.userData.congregation.rig.matrices, [new T.Matrix4()]);
  }
  let disposed = 0;
  for (const m of ship.userData.privateMaterials) m.addEventListener('dispose', () => disposed++);
  releaseShipAsset(ship);
  releaseShipAsset(ship);
  assert.equal(disposed, 3);
  assert.equal(player.userData.privateMaterials.size, 3);
  releaseShipAsset(player);
  disposePreviewHullEntry(yard);
  releaseShipAsset(pirate.object);
  console.log(key, engines, 'drives, triangles', costs.join(' / '));
}
configureShipAssetFileReader(null);
console.log('Congregation flight, shipyard, Models, nave and nozzle checks passed.');
