// Check the emitted geometry with the same 0.06-voxel probe used for authoring.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, BufferAttribute, Ray, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createRig } from '../src/game/veridian-motion.js';
import { probeShipIslands } from './probe-ship-islands.mjs';

// Without the collar, a 0.031-unit shaft-to-hull gap passed the 0.06-voxel check.
// Require a real edge/face intersection with the fixed hull for each array.
function detachedArrays(root, names) {
  const hull = [];
  const arrays = new Map([...names].map(name => [name, []]));
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { index, attributes: { position, _rig } } = mesh.geometry;
    for (let i = 0; i < index.count; i += 3) {
      const slot = Math.round(_rig.getX(index.getX(i)) * 255);
      const array = arrays.get(root.userData.rig[slot - 1]?.name);
      if (slot && !array) continue;
      const face = [i, i + 1, i + 2].map(j =>
        new Vector3().fromBufferAttribute(position, index.getX(j)).applyMatrix4(mesh.matrixWorld));
      if (array) array.push(face);
      else hull.push({ face, box: new Box3().setFromPoints(face) });
    }
  });

  const ray = new Ray(), hit = new Vector3(), bounds = new Box3();
  function crosses(edges, face) {
    for (let i = 0; i < 3; i++) {
      ray.origin.copy(edges[i]);
      ray.direction.subVectors(edges[(i + 1) % 3], ray.origin);
      const lengthSq = ray.direction.lengthSq();
      ray.direction.normalize();
      if (ray.intersectTriangle(...face, false, hit) && hit.distanceToSquared(ray.origin) <= lengthSq) return true;
    }
    return false;
  }
  function touchesHull(triangle) {
    bounds.setFromPoints(triangle);
    return hull.some(({ face, box }) =>
      bounds.intersectsBox(box) && (crosses(triangle, face) || crosses(face, triangle)));
  }
  return [...names].filter(name => !arrays.get(name).some(touchesHull));
}

function checkArrays(scene) {
  const root = scene.getObjectByName('RIMWARD_SHIP_ROOT');
  const spec = root.userData.rig;
  const rig = createRig(spec);
  rig.update(2);
  const arrays = new Set(['PortForwardArray', 'PortAftArray', 'StarboardForwardArray', 'StarboardAftArray']);
  const bind = detachedArrays(root, arrays);
  const moved = new Set();
  const portForward = [];
  const point = new Vector3();

  // Turn just the arrays, leaving the launch and catwalk poses to the probe.
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { position, _rig } = mesh.geometry.attributes;
    // Keep transformed positions in floats instead of quantizing them again.
    const posed = new BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < position.count; i++) {
      const slot = Math.round(_rig.getX(i) * 255);
      const name = spec[slot - 1]?.name;
      point.fromBufferAttribute(position, i);
      if (arrays.has(name)) {
        point.applyMatrix4(rig.matrices[slot]);
        if (Math.abs(point.y - position.getY(i)) > 1e-4) moved.add(name);
        if (name === 'PortForwardArray') portForward.push([posed, i]);
      }
      posed.setXYZ(i, point.x, point.y, point.z);
    }
    mesh.geometry.setAttribute('position', posed);
  });
  assert.deepEqual(moved, arrays);
  assert.deepEqual({ bind, turned: detachedArrays(root, arrays) }, { bind: [], turned: [] },
    'Frigate LOD2 arrays without a physical connection to the hull');
  assert.equal(probeShipIslands(scene, 'veridian', 'frigate', 'lod2'), 0, 'turned arrays');

  // Negative control. Lift one complete array away from the hull in memory.
  console.log('Expecting a detached PortForwardArray on the next probe');
  for (const [position, i] of portForward) position.setY(i, position.getY(i) + 0.6);
  assert.deepEqual(detachedArrays(root, arrays), ['PortForwardArray']);
  assert.equal(probeShipIslands(scene, 'veridian', 'frigate', 'lod2'), 1, 'detached array escaped detection');
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const failed = [];
for (const [key, tiers] of Object.entries({ frigate: 3, heavy: 3, freighter: 4 })) {
  for (let tier = 0; tier < tiers; tier++) {
    const id = `${key}/lod${tier}`;
    const buffer = await readFile(new URL(`../public/assets/ships/veridian/${id}.glb`, import.meta.url));
    const data = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
    const { scene } = await loader.parseAsync(data, '');
    if (probeShipIslands(scene, 'veridian', key, `lod${tier}`)) failed.push(id);
    else if (id === 'frigate/lod2') checkArrays(scene);
  }
}
assert.deepEqual(failed, [], 'detached Veridian fittings');
console.log('Veridian fittings, moving arrays and detached-array control passed.');
