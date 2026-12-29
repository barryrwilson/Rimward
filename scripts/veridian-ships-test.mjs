// Exercise the actual compressed models in all four consumers. The late
// Ace tier deliberately arrives after the camera has set distance bands.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { MODEL_CATALOG } from '../src/game/model-catalog.js';
import { scaleFor } from '../src/game/ship-scale.js';
import { createAfterburnerFx } from '../src/systems/afterburner-fx.js';
import { animateShipMesh, buildPlayerPlatedMesh, buildShipMesh } from '../src/systems/npc.js';
import {
  NPC_CLASSES, configureShipAssetFileReader, isShipAssetReady, primeShipAsset, releaseShipAsset,
} from '../src/systems/ship-assets.js';
import { createPreviewHullEntry, disposePreviewHullEntry } from '../src/systems/yard-preview.js';

installDomStubs();
window.innerHeight = 900;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 20000);
const burner = createAfterburnerFx(scene);
const joints = {
  light: ['Parallax_Scan', 'Parallax_Vane_L', 'Parallax_Vane_R'],
  ace: [...Array.from({ length: 10 }, (_, i) => 'Patent_Leaf_' + i), 'Patent_Drive_L', 'Patent_Drive_R'],
  cutter: [...Array.from({ length: 6 }, (_, i) => 'Custody_Shoe_' + i), 'Custody_Inspector_L', 'Custody_Inspector_R'],
  heavy: ['WestPiston', 'WestCarriage', 'WestScanner', 'EastPiston', 'EastCarriage', 'EastScanner'],
  frigate: ['LaunchCatwalk', 'SurveyLaunch', 'ReturnCatwalk', 'ReturnLaunch', 'PortForwardArray',
    'PortAftArray', 'StarboardForwardArray', 'StarboardAftArray', 'RegistryAerial'],
  freighter: ['ExchangeFork1', 'MiddleSlider1', 'ExchangeFork2', 'MiddleSlider2', 'CoarseRefiner', 'FineRefiner'],
};
const driveCount = { light: 2, ace: 2, cutter: 4, heavy: 4, frigate: 4, freighter: 6 };
let unblock;
const pending = new Promise(resolve => { unblock = resolve; });
configureShipAssetFileReader(async path => {
  if (path.endsWith('/ace/lod2.glb')) await pending;
  return readFile(new URL('../public' + path, import.meta.url));
});

async function waitForTiers(ship, n) {
  const deadline = Date.now() + 15000;
  while (ship.userData.lod.levels.length < n && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(ship.userData.lod.levels.length, n);
}

// #518: the left plane grazes the deployed Cutter at x = 2.5.
function edgeCamera(x) {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(x, 0, 10);
  camera.rotation.y = -Math.atan(Math.tan(Math.PI / 6) * camera.aspect);
  camera.updateMatrixWorld();
  return camera;
}
const frustum = camera => new THREE.Frustum().setFromProjectionMatrix(
  new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
const edge = edgeCamera(2.5);
const offscreen = frustum(edgeCamera(100));
const renderBound = mesh => mesh.boundingSphere ?? mesh.geometry.boundingSphere;

// Mirror rigShader's packed joint lookup, including vertices on hidden tiers.
function checkBounds(ship, view = null) {
  const { lod, mechanical } = ship.userData;
  const point = new THREE.Vector3();
  ship.updateMatrixWorld(true);
  if (view) assert.equal(lod.getCurrentLevel(), 0);
  for (const [tier, { object }] of lod.levels.entries()) {
    object.traverse(mesh => {
      if (!mesh.isMesh) return;
      const { position, _rig } = mesh.geometry.attributes;
      const sphere = renderBound(mesh);
      let inside = 0, farthest = 0;
      for (let i = 0; i < position.count; i++) {
        const joint = Math.round(_rig.getX(i) * 255);
        point.fromBufferAttribute(position, i).applyMatrix4(mechanical.rig.matrices[joint]);
        farthest = Math.max(farthest, sphere.center.distanceToSquared(point));
        if (view && tier === 0 && view.containsPoint(point.applyMatrix4(mesh.matrixWorld))) inside++;
      }
      const label = ship.userData.assetInstanceKey + ' LOD' + tier + ' ' + mesh.name;
      if (view && tier === 0) {
        assert.ok(inside > 0, label + ' must intersect the edge camera');
        assert.ok(view.intersectsObject(mesh), label + ' culled with ' + inside + ' vertices in view');
      }
      assert.ok(Math.sqrt(farthest) <= sphere.radius + 1e-6, label + ' outside render bound');
      assert.ok(mesh.frustumCulled && !offscreen.intersectsObject(mesh), label + ' offscreen');
    });
  }
}

const pose = ship => ship.userData.veridian.rig.matrices.map(m => m.toArray());
function instance(mesh, i) {
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(i, matrix);
  return matrix.premultiply(mesh.matrixWorld);
}
const point = matrix => new THREE.Vector3().setFromMatrixPosition(matrix);
const axis = matrix => new THREE.Vector3(0, 0, 1).transformDirection(matrix);
function checkDrives(ship, key) {
  const { glow, thruster, veridian } = ship.userData;
  const { bead, core, halo, drives } = thruster;
  assert.equal(glow.getObjectByName('RIMWARD_ENGINE_GLOW'), bead);
  for (const mesh of [bead, core, halo]) {
    assert.ok(mesh.isInstancedMesh && mesh.visible);
    assert.equal(mesh.count, driveCount[key]);
  }
  for (let i = 0; i < bead.count; i++) {
    const { joint, bind } = drives.sockets[i];
    assert.equal(joint, key === 'ace' ? 11 + i : 0);
    const expected = veridian.rig.matrices[joint].clone().multiply(bind);
    const socket = point(expected).multiplyScalar(drives.meshScale);
    assert.ok(socket.z > 0 && point(instance(bead, i)).distanceTo(socket) < 1e-4);
    for (const effect of [core, halo]) {
      const actual = instance(effect, i);
      assert.ok(axis(actual).distanceTo(axis(expected)) < 1e-5);
      assert.ok(point(actual).sub(socket).normalize().distanceTo(axis(expected)) < 1e-4);
    }
  }
}

function checkBurner(player, key) {
  const root = new THREE.Group();
  scene.add(root);
  root.position.set(172, -31, 711);
  root.rotation.set(0.1, 0.4, -0.2);
  root.scale.setScalar(0.75);
  root.add(player);
  const rig = { kind: 'built', plated: player, hull: root };
  const options = { rig, root, faction: 'veridian', speed: 30, dt: 1 / 60, burnerActive: true };
  const { bead } = player.userData.thruster;
  for (const elapsed of [3, 4.5]) {
    const random = Math.random;
    Math.random = () => { throw new Error('ship motion consumed world randomness'); };
    try {
      animateShipMesh(player, elapsed, false, null, 30);
      burner.update({ ...options, elapsed });
    } finally {
      Math.random = random;
    }
    burner.root.updateMatrixWorld(true);
    for (const name of ['mech-mach-core', 'mech-fbm-plume', 'mech-vacuum-bell']) {
      const jet = burner.root.getObjectByName(name);
      assert.equal(jet.count, driveCount[key]);
      for (let i = 0; i < bead.count; i++) {
        const socket = instance(bead, i);
        const burn = instance(jet, i);
        assert.ok(point(socket).distanceTo(point(burn)) < 1e-4);
        assert.ok(axis(socket).distanceTo(axis(burn)) < 1e-5);
      }
    }
  }
  burner.update({ ...options, elapsed: 5, camMode: 'first' });
  assert.equal(burner.getState().mechJetVisible, false);
  burner.reset();
  scene.remove(root);
}

for (const key of NPC_CLASSES) {
  assert.equal(buildPlayerPlatedMesh(key, 'veridian'), null);
  await primeShipAsset('veridian', key);
  assert.ok(isShipAssetReady('veridian', key));
  const pirate = await MODEL_CATALOG.find(row => row.id === 'ship:veridian:' + key + ':pirate').load();
  const preview = createPreviewHullEntry({ faction: 'veridian', classKey: key, hullKind: 'built' });
  assert.equal(preview.fallback, false);
  const player = buildPlayerPlatedMesh(key, 'veridian');
  const ship = buildShipMesh(key, 'veridian', 'trader');
  const stale = buildShipMesh(key, 'veridian', 'trader');
  const peers = [player, pirate.object, preview.object];
  scene.add(ship, stale, ...peers);
  releaseShipAsset(stale);
  const { lod, radius, proxy, privateMaterials, veridian, thruster, glow } = ship.userData;
  const { materials, rig } = veridian;
  const tiers = key === 'freighter' ? 4 : 3;
  if (key === 'ace') {
    await waitForTiers(ship, 2);
    camera.position.z = 52;
    camera.updateMatrixWorld();
    animateShipMesh(ship, 0, false, camera);
    const middle = lod.levels[1].object;
    unblock();
    await waitForTiers(ship, 3);
    assert.equal(lod.levels[1].object, middle);
  }
  await Promise.all([ship, ...peers].map(root => waitForTiers(root, tiers)));
  assert.equal(stale.userData.loadedLods.size, 1);
  assert.ok(pirate.object.userData.previewDirection[2] < 0);
  for (const slot of ['hullVC', 'emissiveVC']) {
    assert.notEqual(materials[slot].color.getHex(), pirate.object.userData.veridian.materials[slot].color.getHex());
  }
  assert.equal(privateMaterials.size, 3);
  for (const m of privateMaterials) {
    const source = { ...THREE.ShaderLib.physical, uniforms: {} };
    m.onBeforeCompile(source);
    assert.equal(source.uniforms.uShipJoints.value, rig.matrices);
    assert.match(source.vertexShader, /uShipNormals\[joint\]/);
    if (m === materials.glassVC) assert.match(source.fragmentShader, /texture2D\(map, vMapUv\)/);
  }

  const rest = pose(ship);
  const spec = lod.levels[0].object.getObjectByName('RIMWARD_SHIP_ROOT').userData.rig;
  assert.deepEqual(new Set(spec.map(j => j.name)), new Set(joints[key]));
  const costs = [];
  for (const [tier, { object }] of lod.levels.entries()) {
    const root = object.getObjectByName('RIMWARD_SHIP_ROOT');
    assert.deepEqual(root.userData.rig, spec);
    const [min, max] = scaleFor(key).span;
    const size = new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3());
    assert.ok(size.z >= min && size.z <= max, key + ' length ' + size.z);
    if (!tier) {
      assert.ok(Math.abs(proxy.rx / size.x - 0.62) < 0.002);
      assert.ok(Math.abs(proxy.ry / size.y - 0.62) < 0.002);
    }
    const used = new Set(), slots = new Set();
    let triangles = 0;
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      slots.add(mesh.material);
      const { attributes: a, index } = mesh.geometry;
      assert.ok(a._rig.normalized && a._rig.itemSize === 4);
      for (const attr of [a._rig, a.color, a.uv]) assert.equal(attr.count, a.position.count);
      for (let i = 0; i < a._rig.count; i++) used.add(Math.round(a._rig.getX(i) * 255));
      triangles += (index ?? a.position).count / 3;
    });
    assert.deepEqual(slots, privateMaterials);
    assert.deepEqual(used, new Set(Array.from({ length: spec.length + 1 }, (_, i) => i)));
    assert.ok(triangles > 0 && triangles <= [60000, 24000, 8000, 4000][tier]);
    if (tier) assert.ok(triangles < costs.at(-1));
    costs.push(triangles);
    camera.position.z = radius * window.innerHeight / (Math.tan(Math.PI / 6) * [520, 145, 50, 14][tier]);
    camera.updateMatrixWorld();
    const before = pose(ship);
    animateShipMesh(ship, 1.7, false, camera, 30);
    assert.equal(lod.getCurrentLevel(), tier);
    if (tier) assert.deepEqual(pose(ship), before);
  }

  const peerGlass = player.userData.lod.levels[0].object.getObjectByName('RIMWARD_GLASS');
  const restingGlass = renderBound(peerGlass).clone();
  const moving = new Set();
  for (const t of [2, 4, 6.5, 7, 11]) {
    glow.scale.setScalar(t === 2 ? 0.3 : 1.7);
    const atEdge = key === 'cutter' && t === 6.5;
    animateShipMesh(ship, t, false, atEdge ? edge : null, 30);
    checkBounds(ship, atEdge ? frustum(edge) : null);
    assert.ok(renderBound(peerGlass).equals(restingGlass), 'NPC pose changed player bounds');
    checkDrives(ship, key);
    pose(ship).forEach((m, i) => {
      assert.ok(m.every(Number.isFinite));
      if (m.some((v, j) => Math.abs(v - rest[i][j]) > 1e-5)) moving.add(i);
    });
  }
  assert.equal(moving.size, spec.length, key + ' joint motion');
  const frozen = pose(ship);
  animateShipMesh(ship, 15, true);
  animateShipMesh(ship, 95, true);
  assert.deepEqual(pose(ship), frozen);
  assert.deepEqual(pose(player), rest);
  checkBounds(ship);
  checkBounds(player);
  animateShipMesh(ship, 96);
  animateShipMesh(player, 12);
  preview.update(12, false);
  pirate.update(12, false);
  for (const peer of peers) {
    assert.deepEqual(pose(peer), pose(ship), 'no catch-up after reduced motion');
    checkBounds(peer);
  }
  checkBurner(player, key);

  let disposed = 0;
  const owned = [...privateMaterials, ...thruster.effects, thruster.core.material, thruster.halo.material];
  for (const item of owned) item.addEventListener('dispose', () => disposed++);
  releaseShipAsset(ship);
  releaseShipAsset(ship);
  assert.equal(disposed, owned.length);
  assert.equal(privateMaterials.size, 0);
  assert.equal(player.userData.privateMaterials.size, 3);
  releaseShipAsset(player);
  disposePreviewHullEntry(preview);
  releaseShipAsset(pirate.object);
  scene.remove(ship, stale, ...peers);
  console.log(key, spec.length, 'joints,', driveCount[key], 'drives, triangles', costs.join(' / '));
}

// Freehold uses the same shader, with a non-uniformly stretching cable.
await primeShipAsset('freehold', 'cutter');
const cutter = buildShipMesh('cutter', 'freehold');
scene.add(cutter);
animateShipMesh(cutter, 0.9);
await waitForTiers(cutter, 3);
checkBounds(cutter);
animateShipMesh(cutter, 3.4);
checkBounds(cutter);
releaseShipAsset(cutter);
scene.remove(cutter);
configureShipAssetFileReader(null);
console.log('Veridian ships, survey cycles, detail levels, drive sockets and disposal passed.');
