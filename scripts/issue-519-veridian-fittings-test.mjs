// Check the emitted geometry with the same 0.06-voxel probe used for authoring.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BufferAttribute, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createRig } from '../src/game/veridian-motion.js';
import { probeShipIslands } from './probe-ship-islands.mjs';

function checkArrays(scene) {
  const root = scene.getObjectByName('RIMWARD_SHIP_ROOT');
  const spec = root.userData.rig;
  const rig = createRig(spec);
  rig.update(2);
  const arrays = new Set(['PortForwardArray', 'PortAftArray', 'StarboardForwardArray', 'StarboardAftArray']);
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
  assert.equal(probeShipIslands(scene, 'veridian', 'frigate', 'lod2'), 0, 'turned arrays');

  // Negative control. Lift one complete array away from the hull in memory.
  console.log('Expecting a detached PortForwardArray on the next probe');
  for (const [position, i] of portForward) position.setY(i, position.getY(i) + 0.6);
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
