// Exercise the real Cutter and probe in memory. No GLBs are rewritten.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BoxGeometry, Group, Mesh, Uint8BufferAttribute } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { probeShipIslands } from './probe-ship-islands.mjs';

const inspector = 'Custody_Inspector_L';

async function probeCutter(scenario) {
  const buffer = await readFile(new URL('../public/assets/ships/veridian/cutter/lod0.glb', import.meta.url));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const data = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const { scene } = await loader.parseAsync(data, '');
  const root = scene.getObjectByName('RIMWARD_SHIP_ROOT');
  const slot = root.userData.rig.findIndex(joint => joint.name === inspector) + 1;
  assert.ok(slot > 0);

  if (scenario === 'gap') {
    // Raise the entire launch in normalized mesh space, leaving it intact.
    root.traverse(obj => {
      if (!obj.isMesh) return;
      const { position, _rig } = obj.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        if (Math.round(_rig.getX(i) * 255) === slot) position.setY(i, position.getY(i) + 0.6);
      }
    });
  } else if (scenario === 'hull' || scenario === 'craft') {
    // Both fittings touch the other body when stowed. Only a separate check
    // of the body that owns the fitting can catch it.
    const box = new BoxGeometry(0.12, 0.12, 0.12);
    const fitting = new Mesh(box);
    if (scenario === 'hull') {
      fitting.position.set(-1.98, -0.48, -1.02); // port edge of the stowed Inspector
    } else {
      const rig = new Uint8BufferAttribute(new Uint8Array(box.attributes.position.count * 4), 4, true);
      for (let i = 0; i < rig.count; i++) rig.setX(i, slot / 255);
      box.setAttribute('_rig', rig);
    }
    root.add(fitting);
  }
  return probeShipIslands(scene, 'veridian', 'cutter');
}

function checkCutter(scenario, failed, bounds) {
  const args = [fileURLToPath(import.meta.url), '--fixture', scenario];
  const { status, stdout, stderr, error } = spawnSync(process.execPath, args, { encoding: 'utf8' });
  if (error) throw error;
  assert.equal(status, failed ? 1 : 0, scenario + '\n' + stdout + stderr);
  const sections = stdout.split(/^== /m);
  for (const body of ['main hull', inspector, 'stowed assembly']) {
    const section = sections.find(part => part.startsWith('veridian/cutter/lod0  ' + body + '  '));
    assert.ok(section, stdout + stderr);
    assert.match(section, /voxel=0\.06\b/);
    if (body !== failed) {
      assert.match(section, /ONE CONNECTED BODY/);
      assert.doesNotMatch(section, /FLOAT/);
      continue;
    }
    assert.match(section, /1 FLOATING PART GROUP/);
    const line = section.match(/^FLOAT cells=.+?x\[.+?\].+?y\[.+?\].+?z\[.+?\]/m);
    assert.ok(line, section);
    if (bounds) assert.deepEqual(line[0].match(/-?\d+(?:\.\d+)?/g).map(Number), [26, ...bounds]);
  }
  console.log(scenario + ' (exit ' + status + ')\n' + stdout.trimEnd());
}

// Each box occupies one cell. Only a 26-neighbor fill joins the diagonal.
// Opposite ends of a three-cell row must stay separate across the row boundary.
function probePair(x, y, z) {
  const scene = new Group();
  const first = new Mesh(new BoxGeometry(0.02, 0.02, 0.02));
  const second = first.clone();
  second.position.set(x, y, z);
  scene.add(first, second);
  return probeShipIslands(scene, 'fixture', 'pair');
}

if (process.argv[2] === '--fixture') {
  process.exitCode = await probeCutter(process.argv[3]);
} else {
  assert.equal(probePair(0.06, 0.06, 0.06), 0);
  assert.equal(probePair(0.12, 0, 0), 1);
  checkCutter('control');
  checkCutter('hull', 'main hull', [-2.04, -1.92, -0.54, -0.42, -1.08, -0.96]);
  checkCutter('craft', inspector, [-0.06, 0.06, -0.06, 0.06, -0.06, 0.06]);
  checkCutter('gap', 'stowed assembly');
  console.log('Ship connectivity regression PASS');
}
