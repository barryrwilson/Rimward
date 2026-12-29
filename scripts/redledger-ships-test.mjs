// Exercise the delivered GLBs through the flight, Models and shipyard paths.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import * as THREE from 'three';
import { MODEL_CATALOG } from '../src/game/model-catalog.js';
import { scaleFor } from '../src/game/ship-scale.js';
import { animateShipMesh, buildPlayerPlatedMesh, buildShipMesh } from '../src/systems/npc.js';
import {
  NPC_CLASSES, configureShipAssetFileReader, primeShipAsset, releaseShipAsset,
} from '../src/systems/ship-assets.js';
import { createPreviewHullEntry, disposePreviewHullEntry } from '../src/systems/yard-preview.js';
import { installDomStubs } from './lib/boot-harness.mjs';

installDomStubs();
window.innerHeight = 900;
const faction = 'redledger';
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 20000);
const fleet = {
  light: [2, ['Receiver', 'Lockbox']],
  ace: [2, ['Spur', 'Drive_L', 'Drive_R']],
  cutter: [4, ['Jaw_L', 'Jaw_R', 'Lock']],
  heavy: [4, ['Upper_L', 'Upper_R', 'Lower_L', 'Lower_R', 'Ram']],
  frigate: [4, ['Tender', 'Dock', 'Director', 'Fork_L', 'Fork_R']],
  freighter: [6, ['Crane', 'Hoist', 'Vault', 'Count_L', 'Count_R']],
};

// Force LOD1 to arrive after LOD2 and LOD3 on the barge.
let resume;
const hold = new Promise(resolve => { resume = resolve; });
configureShipAssetFileReader(async path => {
  if (path.endsWith('/freighter/lod1.glb')) await hold;
  return readFile(new URL('../public' + path, import.meta.url));
});
async function waitForLevels(ship, count) {
  const until = Date.now() + 15000;
  while (ship.userData.lod.levels.length < count && Date.now() < until) await delay(10);
  assert.equal(ship.userData.lod.levels.length, count, ship.userData.assetInstanceKey);
}

const pose = ship => ship.userData.redledger.rig.matrices.map(m => m.toArray());
const origin = m => new THREE.Vector3().setFromMatrixPosition(m);
const axis = m => new THREE.Vector3(0, 0, 1).transformDirection(m);
function checkDrives(ship, spec, key) {
  const { thruster, redledger } = ship.userData;
  const { bead, core, halo, drives } = thruster;
  const attached = [];
  assert.equal(drives.sockets.length, fleet[key][0]);
  for (const [i, { joint, bind }] of drives.sockets.entries()) {
    attached.push(joint ? spec[joint - 1].name : null);
    const frame = redledger.rig.matrices[joint].clone().multiply(bind);
    const socket = origin(frame).multiplyScalar(drives.meshScale);
    assert.ok(socket.z > 0);
    for (const mesh of [bead, core, halo]) {
      assert.ok(mesh.visible && mesh.isInstancedMesh && mesh.count === drives.sockets.length);
      const actual = new THREE.Matrix4();
      mesh.getMatrixAt(i, actual);
      actual.premultiply(mesh.matrixWorld);
      assert.ok(axis(actual).distanceTo(axis(frame)) < 1e-5);
      const offset = origin(actual).sub(socket);
      if (mesh === bead) assert.ok(offset.length() < 1e-4, key + ' flare left its socket');
      else assert.ok(offset.normalize().distanceTo(axis(frame)) < 1e-4, key + ' plume is off axis');
    }
  }
  if (key === 'ace') assert.deepEqual(attached.sort(), ['Drive_L', 'Drive_R']);
  else assert.ok(attached.every(name => name === null));
}

function checkLevel(root, spec, privateMaterials, tier, key) {
  assert.deepEqual(root.userData.rig, spec);
  const size = new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3());
  const [min, max] = scaleFor(key).span;
  assert.ok(size.z >= min && size.z <= max, key + ' length ' + size.z);
  const used = new Set(), materials = new Set();
  let triangles = 0;
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    materials.add(mesh.material);
    const { attributes: a, index } = mesh.geometry;
    assert.ok(a._rig.normalized && a._rig.itemSize === 4);
    for (const attr of [a._rig, a.color, a.uv]) assert.equal(attr.count, a.position.count);
    for (let i = 0; i < a._rig.count; i++) used.add(Math.round(a._rig.getX(i) * 255));
    triangles += (index ?? a.position).count / 3;
  });
  assert.deepEqual(materials, privateMaterials);
  assert.deepEqual(used, new Set(Array.from({ length: spec.length + 1 }, (_, i) => i)));
  assert.ok(triangles > 0 && triangles <= [60000, 24000, 8000, 4000][tier]);
  return triangles;
}

for (const key of NPC_CLASSES) {
  const [, joints] = fleet[key];
  await primeShipAsset(faction, key);
  const pirate = await MODEL_CATALOG.find(row => row.id === 'ship:redledger:' + key + ':pirate').load();
  const preview = createPreviewHullEntry({ faction, classKey: key, hullKind: 'built' });
  assert.equal(preview.fallback, false);
  const player = buildPlayerPlatedMesh(key, faction);
  const ship = buildShipMesh(key, faction, 'trader');
  const stale = buildShipMesh(key, faction, 'trader');
  const peers = [player, preview.object, pirate.object];
  scene.add(ship, stale, ...peers);
  releaseShipAsset(stale);
  const { lod, radius, glow, privateMaterials, redledger, thruster } = ship.userData;
  const spec = lod.levels[0].object.getObjectByName('RIMWARD_SHIP_ROOT').userData.rig;
  assert.deepEqual(new Set(spec.map(j => j.name)), new Set(joints));
  assert.equal(privateMaterials.size, 3);
  assert.notEqual(redledger.materials.hullVC.color.getHex(), pirate.object.userData.redledger.materials.hullVC.color.getHex());
  for (const m of privateMaterials) {
    const shader = { ...THREE.ShaderLib.physical, uniforms: {} };
    m.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uShipJoints.value, redledger.rig.matrices);
    assert.match(shader.vertexShader, /uShipNormals\[joint\]/);
  }

  const rest = pose(ship);
  if (key === 'freighter') {
    await waitForLevels(ship, 3);
    animateShipMesh(ship, 0, false, camera);
    assert.deepEqual(lod.levels.slice(1).map(level => level.object.userData.lodIndex), [2, 3]);
    resume();
  }
  await Promise.all([ship, ...peers].map(root => waitForLevels(root, key === 'freighter' ? 4 : 3)));
  assert.equal(stale.userData.loadedLods.size, 1);
  const costs = [];
  for (const [tier, { object }] of lod.levels.entries()) {
    const root = object.getObjectByName('RIMWARD_SHIP_ROOT');
    if (tier) assert.equal(object.userData.lodIndex, tier);
    costs.push(checkLevel(root, spec, privateMaterials, tier, key));
    if (tier) assert.ok(costs[tier] < costs[tier - 1]);
    camera.position.z = radius * window.innerHeight / (Math.tan(Math.PI / 6) * [520, 145, 50, 14][tier]);
    camera.updateMatrixWorld();
    const before = pose(ship);
    animateShipMesh(ship, 1.5, false, camera, 30);
    assert.equal(lod.getCurrentLevel(), tier);
    if (tier) assert.deepEqual(pose(ship), before);
  }

  const moving = new Set();
  for (const t of [2, 4, 7, 11]) {
    glow.scale.setScalar(t === 2 ? 0.3 : 1.7);
    animateShipMesh(ship, t, false, null, 30);
    ship.updateMatrixWorld(true);
    checkDrives(ship, spec, key);
    pose(ship).forEach((m, i) => {
      assert.ok(m.every(Number.isFinite));
      if (m.some((v, j) => Math.abs(v - rest[i][j]) > 1e-5)) moving.add(spec[i - 1].name);
    });
  }
  assert.deepEqual(moving, new Set(joints));
  // The full salvage cycle returns to the bind pose. Check both sides of
  // the wrap so a discontinuity can't hide behind a reset at 12 seconds.
  for (const t of [11.99999, 12, 12.00001]) {
    animateShipMesh(ship, t);
    pose(ship).forEach((m, i) => {
      assert.ok(m.every((v, j) => Math.abs(v - rest[i][j]) < 0.0001), key + ' loop discontinuity');
    });
  }
  animateShipMesh(ship, 14);
  const frozen = pose(ship);
  assert.notDeepEqual(frozen, rest);
  animateShipMesh(ship, 15, true);
  animateShipMesh(ship, 95, true);
  assert.deepEqual(pose(ship), frozen);
  assert.deepEqual(pose(player), rest);
  animateShipMesh(ship, 96);
  assert.notDeepEqual(pose(ship), frozen);
  animateShipMesh(player, 15);
  preview.update(15, false);
  pirate.update(15, false);
  for (const peer of peers) assert.deepEqual(pose(peer), pose(ship), 'no catch-up after reduced motion');

  const owned = [...privateMaterials, ...thruster.effects, thruster.core.material, thruster.halo.material];
  const disposals = owned.map(() => 0);
  owned.forEach((item, i) => item.addEventListener('dispose', () => disposals[i]++));
  releaseShipAsset(ship);
  releaseShipAsset(ship);
  assert.ok(disposals.every(count => count === 1));
  assert.equal(privateMaterials.size, 0);
  assert.equal(player.userData.privateMaterials.size, 3);
  releaseShipAsset(player);
  disposePreviewHullEntry(preview);
  releaseShipAsset(pirate.object);
  scene.remove(ship, stale, ...peers);
  console.log(key, joints.length, 'joints, triangles', costs.join(' / '));
}
configureShipAssetFileReader(null);
console.log('Red Ledger ship rigs, sockets, streaming, previews and disposal passed.');
