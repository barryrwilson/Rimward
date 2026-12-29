// Exercise the delivered GLBs through the game, Models and yard paths.
// The source exporter and optimizer are deliberately not test oracles.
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
const fleet = {
  light: [7.04230, 2, ['Petalled ear']],
  ace: [7.54595, 2, ['Port fold', 'Starboard fold']],
  cutter: [11.06382, 4, ['Picket ear']],
  heavy: [17.54303, 6, ['Listening bearing / center', 'Listening bearing / aft']],
  frigate: [32.61461, 8, ['Listening bearing / outer', 'Listening bearing / aft']],
  freighter: [47.44911, 8, ['Listening bearing / fore', 'Listening bearing / inner']],
};
const sweeps = {
  light: [13], ace: [4, -4], cutter: [16],
  heavy: [11, 11], frigate: [9, 9], freighter: [7, 8],
};

// Imported axes are game-space axes. The vanes turn against one another
// around Z, while dishes sweep around Y at the authored listening cadence.
function checkMotion(ship) {
  const { classKey, lod, hollow } = ship.userData;
  const spec = lod.levels[0].object.getObjectByName('RIMWARD_SHIP_ROOT').userData.rig;
  const axis = classKey === 'ace' ? 'z' : 'y';
  const periods = classKey === 'ace' ? [10, 10] : spec.length === 1 ? [20] : [13, 16.5];
  for (const [i, joint] of spec.entries()) {
    const { motion, base, position } = joint;
    assert.equal(motion.axis, axis);
    assert.equal(motion.period, periods[i]);
    const origin = new T.Vector3(...position).applyMatrix4(new T.Matrix4().fromArray(base));
    for (const sign of [1, -1]) {
      hollow.rig.update(motion.period * (sign === 1 ? .25 : .75));
      const transform = hollow.rig.matrices[i + 1];
      const angle = new T.Euler().setFromRotationMatrix(transform)[axis];
      assert.ok(Math.abs(T.MathUtils.radToDeg(angle) - sign * sweeps[classKey][i]) < 1e-6);
      assert.ok(origin.clone().applyMatrix4(transform).distanceTo(origin) < 1e-6, 'bearing migrated');
    }
  }
  hollow.rig.update(0);
}

const camera = new T.PerspectiveCamera(60, 16 / 9, .1, 20000);
const pose = ship => ship.userData.hollow.rig.matrices.map(m => m.toArray());

async function ready(ship, count) {
  const deadline = Date.now() + 45000;
  while (ship.userData.loadedLods.size < count && Date.now() < deadline) await delay(10);
  assert.equal(ship.userData.loadedLods.size, count, ship.userData.assetInstanceKey);
}

function checkLevel(ship, level, length, engines, names) {
  const { lod, radius, hollow, thruster, proxy, classKey } = ship.userData;
  camera.position.z = radius * window.innerHeight / (Math.tan(Math.PI / 6) * [500, 150, 50, 14][level]);
  camera.updateMatrixWorld();
  const before = pose(ship);
  animateShipMesh(ship, 1.5, false, camera, 30);
  ship.updateMatrixWorld(true);
  assert.equal(lod.getCurrentLevel(), level);
  if (level) assert.deepEqual(pose(ship), before, 'a distance change moved a joint');
  const root = lod.levels[level].object.getObjectByName('RIMWARD_SHIP_ROOT');
  assert.deepEqual(root.userData.rig.map(j => j.name), names);
  assert.deepEqual(root.userData.rig, lod.levels[0].object.getObjectByName('RIMWARD_SHIP_ROOT').userData.rig);
  const box = new T.Box3().setFromObject(root, true);
  const size = box.getSize(new T.Vector3());
  assert.ok(Math.abs(size.z - length) < (level ? .02 * length : .001), classKey + ' lost flight length');
  assert.ok(size.x > .30 * length && size.y > .23 * length, classKey + ' lost a shoulder or deck');
  if (!level) {
    assert.ok(Math.abs(size.x * .62 - proxy.rx) < .001 && Math.abs(size.y * .62 - proxy.ry) < .001);
    assert.ok(Math.abs(.67 * length - Math.max(proxy.rx, proxy.ry) - proxy.halfLen) < .001);
  }
  const { hullVC, emissiveVC, glassVC } = hollow.materials;
  assert.ok(glassVC.depthWrite && !glassVC.transparent, 'pressure shield exposes the deck');
  const batches = [], joints = new Set(), colors = new Set();
  let triangles = 0;
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    batches.push(mesh.material);
    const { attributes: a, index } = mesh.geometry;
    triangles += index.count / 3;
    assert.ok(a._rig.normalized && a._rig.itemSize === 4);
    for (const attr of [a._rig, a.normal, a.color, a.uv]) assert.equal(attr.count, a.position.count);
    for (let i = 0; i < a.position.count; i++) {
      joints.add(a._rig.array[i * 4]);
      if (mesh.material === hullVC) {
        const c = a.color.array;
        colors.add(c[3 * i] * 65536 + c[3 * i + 1] * 256 + c[3 * i + 2]);
      }
    }
  });
  assert.equal(batches.length, 3);
  assert.deepEqual(new Set(batches), new Set([hullVC, emissiveVC, glassVC]));
  assert.deepEqual(joints, new Set([0, ...names.map((_, i) => i + 1)]));
  assert.ok(colors.size >= 12, 'lost mixed paint');
  assert.ok(triangles > 0 && triangles <= [60000, 24000, 8000, 4000][level]);
  const { drives, bead } = thruster;
  assert.equal(drives.sockets.length, engines);
  assert.equal(bead.count, engines);
  const sockets = new Set();
  for (const [i, socket] of drives.sockets.entries()) {
    assert.equal(socket.joint, 0);
    const nozzle = new T.Vector3().setFromMatrixPosition(socket.bind).multiplyScalar(drives.meshScale);
    assert.ok(nozzle.z > length * .37);
    const m = new T.Matrix4();
    bead.getMatrixAt(i, m);
    assert.ok(new T.Vector3().setFromMatrixPosition(m.premultiply(bead.matrixWorld)).distanceTo(nozzle) < 1e-4);
    sockets.add(nozzle.toArray().join(','));
    const ray = new T.Raycaster(nozzle.add(new T.Vector3(0, 0, length)), new T.Vector3(0, 0, -1));
    assert.ok(ray.intersectObject(root)[0]?.object.material === emissiveVC, classKey + ' obstructed drive ' + i);
  }
  assert.equal(sockets.size, engines);
  return triangles;
}

for (const [key, [length, engines, names]] of Object.entries(fleet)) {
  const faction = 'hollow';
  await primeShipAsset(faction, key);
  const ship = buildShipMesh(key, faction, 'trader');
  const player = buildPlayerPlatedMesh(key, faction);
  const yard = createPreviewHullEntry({ faction, classKey: key, hullKind: 'built' });
  assert.equal(yard.fallback, false);
  const pirate = await MODEL_CATALOG.find(row => row.id === 'ship:hollow:' + key + ':pirate').load();
  const objects = [ship, player, yard.object, pirate.object];
  new T.Scene().add(...objects);
  await Promise.all(objects.map(s => ready(s, key === 'freighter' ? 4 : 3)));
  const finish = s => s.userData.hollow.materials.hullVC.color.getHex();
  assert.notEqual(finish(ship), finish(pirate.object));
  checkMotion(ship);
  const rest = pose(ship);
  const costs = ship.userData.lod.levels.map((_, i) => checkLevel(ship, i, length, engines, names));
  assert.ok(costs.every((v, i) => !i || v < costs[i - 1]));
  const moving = pose(ship);
  assert.deepEqual(moving[0], rest[0]);
  names.forEach((name, i) => assert.notDeepEqual(moving[i + 1], rest[i + 1], name));
  for (const time of [4, 19]) animateShipMesh(ship, time, true);
  assert.deepEqual(pose(ship), moving);
  assert.deepEqual(pose(pirate.object), rest);
  for (let i = 0; i < costs.length; i++) {
    assert.equal(checkLevel(pirate.object, i, length, engines, names), costs[i]);
  }
  animateShipMesh(ship, 20, false);
  animateShipMesh(player, 2.5, false);
  pirate.update(2.5, false);
  yard.update(2.5, false);
  for (const o of objects) assert.deepEqual(pose(o), pose(ship), 'joint clock drift after motion resumed');
  const disposed = new Set();
  for (const m of ship.userData.privateMaterials) m.addEventListener('dispose', () => {
    assert.ok(!disposed.has(m));
    disposed.add(m);
  });
  releaseShipAsset(ship);
  releaseShipAsset(ship);
  assert.equal(disposed.size, 3);
  for (const m of player.userData.privateMaterials) assert.ok(!disposed.has(m));
  releaseShipAsset(player);
  disposePreviewHullEntry(yard);
  releaseShipAsset(pirate.object);
  console.log(key, engines, 'drives, triangles', costs.join(' / '));
}
configureShipAssetFileReader(null);
console.log('Hollow Reach paint, rigs, reduced motion, sockets, bounds, detail levels and disposal passed.');
