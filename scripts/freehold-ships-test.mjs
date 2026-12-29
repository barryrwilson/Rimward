// Exercise player, traffic, Models and shipyard paths against the compressed
// production assets. No mock geometry or replacement animation driver.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { MODEL_CATALOG } from '../src/game/model-catalog.js';
import { scaleFor } from '../src/game/ship-scale.js';
import { animateShipMesh, buildPlayerPlatedMesh, buildShipMesh } from '../src/systems/npc.js';
import {
  NPC_CLASSES, configureShipAssetFileReader, isShipAssetReady,
  primeShipAsset, releaseShipAsset,
} from '../src/systems/ship-assets.js';
import { createPreviewHullEntry, disposePreviewHullEntry } from '../src/systems/yard-preview.js';

const joints = {
  light: ['Aerial1'],
  ace: ['DrivePivot1', 'DrivePivot2', 'Flap1', 'Flap2'],
  cutter: ['Lamp1', 'Lamp2', 'Crane1', 'Cable1', 'Hook1'],
  heavy: ['Aerial1', 'WatchDome1', 'WatchDome2'],
  frigate: ['Aerial1', 'WatchDome1', 'WatchDome2', 'WatchDome3', 'LaunchSled1', 'LaunchSled2'],
  freighter: ['Aerial1', 'HabitatWheel1'],
};
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 20000);
globalThis.window = { innerHeight: 900 };
// Hold the final Light download until the camera has set tier one's real
// distance. Inserting the late level at its raw index would swap the two.
let releaseLight;
const lightGate = new Promise(resolve => { releaseLight = resolve; });
configureShipAssetFileReader(async path => {
  if (path.endsWith('/freehold/light/lod2.glb')) await lightGate;
  return readFile(new URL('../public' + path, import.meta.url));
});

const pose = ship => ship.userData.freehold.rig.matrices.map(m => m.toArray());
async function waitForLevels(ship, count) {
  const deadline = Date.now() + 15000;
  while (ship.userData.lod.levels.length < count && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(ship.userData.lod.levels.length, count);
}

for (const key of NPC_CLASSES) {
  assert.equal(buildPlayerPlatedMesh(key, 'freehold'), null);
  await primeShipAsset('freehold', key);
  assert.equal(isShipAssetReady('freehold', key), true);
  if (key === 'light') assert.equal(isShipAssetReady('freehold', key, 'pirate'), false);
  const entry = MODEL_CATALOG.find(row => row.id === 'ship:freehold:' + key + ':pirate');
  const pirate = await entry.load();
  const preview = createPreviewHullEntry({ faction: 'freehold', classKey: key, hullKind: 'built' });
  assert.equal(preview.fallback, false);
  const player = buildPlayerPlatedMesh(key, 'freehold');
  const ship = buildShipMesh(key, 'freehold', 'trader');
  const stale = buildShipMesh(key, 'freehold', 'trader');
  scene.add(ship, player, pirate.object, preview.object, stale);
  releaseShipAsset(stale);
  const count = key === 'freighter' ? 4 : 3;
  let middleTier;
  if (key === 'light') {
    await waitForLevels(ship, 2);
    camera.position.z = 52;
    camera.updateMatrixWorld();
    animateShipMesh(ship, 0, false, camera);
    middleTier = ship.userData.lod.levels[1].object;
    assert.equal(ship.userData.lod.getCurrentLevel(), 1);
    releaseLight();
  }
  await Promise.all([ship, player, preview.object, pirate.object].map(root => waitForLevels(root, count)));
  assert.equal(stale.userData.loadedLods.size, 1, 'released instance did not acquire late LODs');

  const { lod, radius, freehold, glow, privateMaterials, thruster, proxy } = ship.userData;
  if (middleTier) {
    assert.equal(lod.levels[1].object, middleTier, 'streaming preserves the middle tier');
    assert.ok(lod.levels[2].distance > lod.levels[1].distance);
  }
  const { materials, rig } = freehold;
  assert.equal(privateMaterials.size, 3);
  assert.notEqual(materials.hullVC, player.userData.freehold.materials.hullVC);
  assert.notEqual(materials.hullVC.color.getHex(), pirate.object.userData.freehold.materials.hullVC.color.getHex());
  assert.equal(materials.glassVC.depthWrite, false);
  assert.equal(materials.glassVC.transparent, true);
  assert.equal(glow.getObjectByName('RIMWARD_ENGINE_GLOW'), thruster.bead);
  assert.match(thruster.bead.material.fragmentShader, /clamp\s*\(\s*vFacing\s*,\s*0?\.001\s*,\s*1\.0\s*\)/,
    '#530: bound the interpolated facing before the drive flare powers');
  const nozzle = thruster.bead.getWorldPosition(new THREE.Vector3());
  assert.ok(thruster.bead.isMesh && nozzle.z > 0);
  for (const pulse of [0.3, 1.7, 1]) {
    glow.scale.setScalar(pulse);
    assert.deepEqual(thruster.bead.getWorldPosition(new THREE.Vector3()), nozzle, 'fixed flare origin');
  }
  assert.ok(pirate.object.userData.previewDirection[2] < 0, 'Models opens toward the cockpit');
  assert.ok(thruster.core.position.z > thruster.bead.position.z);
  const standard = THREE.ShaderLib.physical;
  for (const material of privateMaterials) {
    const source = { vertexShader: standard.vertexShader, fragmentShader: standard.fragmentShader, uniforms: {} };
    material.onBeforeCompile(source);
    assert.equal(source.uniforms.uShipJoints.value, rig.matrices);
    assert.match(source.vertexShader, /uShipJoints\[joint\]/);
    assert.match(source.fragmentShader, /totalEmissiveRadiance = diffuseColor.rgb/);
  }
  const rest = pose(ship);
  const counts = [];
  const baseSpec = lod.levels[0].object.getObjectByName('RIMWARD_SHIP_ROOT').userData.rig;
  assert.deepEqual(new Set(baseSpec.map(j => j.name)), new Set(joints[key]), key);
  for (const [i, { object }] of lod.levels.entries()) {
    const root = object.getObjectByName('RIMWARD_SHIP_ROOT');
    assert.deepEqual(root.userData.rig, baseSpec, 'same bind frame across detail levels');
    const [min, max] = scaleFor(key).span;
    const size = new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3());
    assert.ok(size.z >= min && size.z <= max, key + ' length ' + size.z);
    if (!i) {
      assert.ok(Math.abs(proxy.rx / size.x - 0.62) < 0.002);
      assert.ok(Math.abs(proxy.ry / size.y - 0.62) < 0.002);
    }
    let cost = 0;
    const used = new Set();
    const slots = new Set();
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      assert.ok(privateMaterials.has(mesh.material));
      slots.add(mesh.material);
      const { attributes, index } = mesh.geometry;
      const joint = attributes._rig;
      assert.equal(joint.itemSize, 4);
      assert.equal(joint.normalized, true);
      assert.equal(joint.count, attributes.position.count);
      assert.equal(attributes.color.count, joint.count);
      assert.equal(attributes.uv.count, joint.count);
      for (let k = 0; k < joint.count; k++) {
        const id = Math.round(joint.getX(k) * 255);
        assert.ok(id >= 0 && id <= baseSpec.length);
        used.add(id);
      }
      cost += (index ?? attributes.position).count / 3;
    });
    assert.equal(slots.size, 3);
    assert.equal(used.size, baseSpec.length + 1, key + ' LOD ' + i + ' joint coverage');
    assert.ok(cost > 0 && cost <= [60000, 24000, 8000, 4000][i]);
    if (i) assert.ok(cost < counts[i - 1], key + ' LOD cost');
    counts.push(cost);

    // Move the camera across a distance boundary without advancing time.
    camera.position.z = radius * window.innerHeight / (Math.tan(Math.PI / 6) * [520, 145, 50, 14][i]);
    camera.updateMatrixWorld();
    const before = pose(ship);
    animateShipMesh(ship, 1.7, false, camera, 30);
    assert.equal(lod.getCurrentLevel(), i);
    assert.equal(lod.levels.filter(level => level.object.visible).length, 1);
    if (i) assert.deepEqual(pose(ship), before);
    else assert.ok(thruster.core.visible);
  }

  const moving = pose(ship);
  assert.deepEqual(moving[0], rest[0]);
  for (let i = 1; i <= baseSpec.length; i++) {
    assert.ok(moving[i].every(Number.isFinite));
    assert.notDeepEqual(moving[i], rest[i], baseSpec[i - 1].name);
  }
  assert.deepEqual(pose(player), rest);
  animateShipMesh(ship, 2, true);
  animateShipMesh(ship, 82, true);
  assert.deepEqual(pose(ship), moving, 'reduced motion freezes the current pose');
  animateShipMesh(ship, 82.2);
  animateShipMesh(player, 1.9);
  preview.update(1.9, false);
  pirate.update(1.9, false);
  for (const peer of [player, preview.object, pirate.object]) {
    pose(peer).forEach((matrix, i) => matrix.forEach((v, j) => {
      assert.ok(Math.abs(v - rig.matrices[i].elements[j]) < 1e-6, 'no catch-up after pause');
    }));
  }

  let disposed = 0;
  for (const m of [...privateMaterials, thruster.core.material, thruster.halo.material]) {
    m.addEventListener('dispose', () => disposed++);
  }
  releaseShipAsset(ship);
  releaseShipAsset(ship);
  assert.equal(disposed, 5);
  assert.equal(privateMaterials.size, 0);
  assert.equal(player.userData.privateMaterials.size, 3);
  releaseShipAsset(player);
  disposePreviewHullEntry(preview);
  releaseShipAsset(pirate.object);
  scene.clear();
  console.log(key, joints[key].length, 'joints, triangles', counts.join(' / '));
}
configureShipAssetFileReader(null);
console.log('Freehold ship detail, controls, shared poses, role colours and disposal passed.');
