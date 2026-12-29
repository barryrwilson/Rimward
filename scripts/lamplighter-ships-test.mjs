// Validate the packed Guild fleet through each consumer, with the real
// LOD thresholds and drive sockets. No import of the generator here.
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
  light: [8.112, 2], ace: [7.662, 3], cutter: [11.348, 2],
  heavy: [17.084, 4], frigate: [33.035, 4], freighter: [49.132, 8],
};
const pose = o => o.userData.lamplighter.rig.matrices.map(m => m.toArray());

async function ready(object, count) {
  const until = Date.now() + 45000;
  while (object.userData.loadedLods.size < count && Date.now() < until) await delay(10);
  assert.equal(object.userData.loadedLods.size, count, object.userData.assetInstanceKey);
}

function checkLevel(ship, level, length, engines) {
  const { lod, thruster, lamplighter, radius } = ship.userData;
  camera.position.z = radius * window.innerHeight / (Math.tan(Math.PI / 6) * [520, 145, 50, 14][level]);
  camera.updateMatrixWorld();
  const before = pose(ship);
  animateShipMesh(ship, 1.5, false, camera, 30);
  if (level) assert.deepEqual(pose(ship), before, 'changing detail moved a bearing');
  ship.updateMatrixWorld(true);
  assert.equal(lod.getCurrentLevel(), level);
  const root = lod.levels[level].object.getObjectByName('RIMWARD_SHIP_ROOT');
  assert.deepEqual(root.userData.rig.map(j => j.name), ['Port', 'Starboard', 'Drum']);
  assert.deepEqual(root.userData.rig, lod.levels[0].object.getObjectByName('RIMWARD_SHIP_ROOT').userData.rig);
  const size = new T.Box3().setFromObject(root, true).getSize(new T.Vector3());
  assert.ok(Math.abs(size.z - length) < .01, 'preserve flight length');
  assert.ok(size.x > .39 * length && size.y > .28 * length, 'lost a shoulder or deck');
  const { hullVC, emissiveVC, glassVC } = lamplighter.materials;
  const batches = [], joints = new Set();
  let triangles = 0;
  root.traverse(part => {
    if (!part.isMesh) return;
    batches.push(part.material);
    const { attributes: a, index } = part.geometry;
    triangles += (index ?? a.position).count / 3;
    assert.ok(a._rig.normalized && a._rig.itemSize === 4);
    for (const attr of [a._rig, a.color, a.uv]) assert.equal(attr.count, a.position.count);
    for (let i = 0; i < a._rig.count; i++) {
      const joint = a._rig.array[i * 4];
      joints.add(joint);
      if (part.material === glassVC) assert.equal(joint, 0, 'glass separated from fixed bridge');
    }
  });
  assert.deepEqual(joints, new Set([0, 1, 2, 3]));
  assert.equal(batches.length, 3);
  assert.deepEqual(new Set(batches), new Set([hullVC, emissiveVC, glassVC]));
  assert.ok(triangles > 0 && triangles <= [60000, 24000, 8000, 4000][level]);
  // The clamps move independently of the drives. Each drive must sit
  // on its own unobstructed, illuminated opening, even at low detail.
  const { drives, bead } = thruster;
  assert.equal(drives.sockets.length, engines);
  assert.equal(bead.count, engines);
  const sockets = new Set();
  for (const [i, socket] of drives.sockets.entries()) {
    assert.equal(socket.joint, 0);
    const nozzle = new T.Vector3().setFromMatrixPosition(socket.bind).multiplyScalar(drives.meshScale);
    assert.ok(nozzle.z > length * .4);
    const m = new T.Matrix4();
    bead.getMatrixAt(i, m);
    assert.ok(new T.Vector3().setFromMatrixPosition(m.premultiply(bead.matrixWorld)).distanceTo(nozzle) < 1e-4);
    sockets.add(nozzle.toArray().join(','));
    const ray = new T.Raycaster(nozzle.add(new T.Vector3(0, 0, length)), new T.Vector3(0, 0, -1));
    assert.equal(ray.intersectObject(root)[0]?.object.material === emissiveVC, true, 'drive hidden behind plating');
  }
  assert.equal(sockets.size, engines);
  return triangles;
}

for (const [key, [length, engines]] of Object.entries(fleet)) {
  const faction = 'lamplighter';
  await primeShipAsset(faction, key);
  const ship = buildShipMesh(key, faction, 'trader');
  const player = buildPlayerPlatedMesh(key, faction);
  const yard = createPreviewHullEntry({ faction, classKey: key, hullKind: 'built' });
  assert.equal(yard.fallback, false);
  const pirate = await MODEL_CATALOG.find(row => row.id === 'ship:lamplighter:' + key + ':pirate').load();
  const objects = [ship, player, yard.object, pirate.object];
  new T.Scene().add(...objects);
  await Promise.all(objects.map(s => ready(s, key === 'freighter' ? 4 : 3)));
  const finish = s => s.userData.lamplighter.materials.hullVC.color.getHex();
  assert.notEqual(finish(ship), finish(pirate.object));
  const rest = pose(ship);
  const costs = ship.userData.lod.levels.map((_, i) => checkLevel(ship, i, length, engines));
  assert.ok(costs.every((v, i) => !i || v < costs[i - 1]));
  const moving = pose(ship);
  assert.deepEqual(moving[0], rest[0]);
  for (const slot of [1, 2, 3]) assert.notDeepEqual(moving[slot], rest[slot]);
  // The jaws swing outwards by equal angles while the cable reel
  // moves around a transverse axis, leaving the centreline fixed.
  const [frame, port, starboard, reel] = ship.userData.lamplighter.rig.matrices;
  assert.ok(frame.equals(new T.Matrix4()));
  const reach = new T.Vector3(0, 0, -1);
  const left = reach.clone().transformDirection(port);
  const right = reach.clone().transformDirection(starboard);
  assert.ok(left.x < -.05 && Math.abs(left.x + right.x) < 1e-6);
  assert.ok(Math.abs(reach.transformDirection(reel).y) > .5);
  for (const time of [4, 19]) animateShipMesh(ship, time, true);
  assert.deepEqual(pose(ship), moving);
  animateShipMesh(ship, 20, false);
  animateShipMesh(player, 2.5, false);
  pirate.update(2.5, false);
  yard.update(2.5, false);
  for (const o of objects) assert.deepEqual(pose(o), pose(ship), 'joint clock drift after motion resumed');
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
console.log('Guild ship levels, paired jaws and winches, sockets, preview contexts and disposal passed.');
