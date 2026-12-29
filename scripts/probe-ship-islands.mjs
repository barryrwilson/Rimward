/**
 * Connectivity probe — find parts of a ship that touch nothing.
 *
 * The exported meshes merge authored primitives without welding neighbouring
 * vertices. Rasterise their triangles in world space and label 26-connected
 * components. Skip only the engine flare, which hangs behind the nozzles.
 *
 * Usage: node scripts/probe-ship-islands.mjs <faction> <class> [lod] [voxel]
 *   node scripts/probe-ship-islands.mjs freehold cutter
 *   node scripts/probe-ship-islands.mjs ferrous cutter lod0 0.05
 *
 * Exit code 0 when every required body is connected, 1 otherwise.
 */

import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createRig } from '../src/game/veridian-motion.js';

// In the exported pose only these craft are away from their carriers. Sample
// their fully retracted phase in veridian-motion.js. Stow the survey catwalk
// with its launch, keeping the opposite bay as exported (it launches in turn).
function checksFor(scene, faction, classKey) {
  const whole = { label: '', include: () => true };
  if (faction !== 'veridian' || !['cutter', 'frigate'].includes(classKey)) return [whole];

  const cutter = classKey === 'cutter';
  const craft = cutter ? 'Custody_Inspector_L' : 'SurveyLaunch';
  const spec = scene.getObjectByName('RIMWARD_SHIP_ROOT')?.userData.rig;
  const rig = createRig(spec);
  rig.update(cutter ? 4.5 : 14.5);
  // Slot zero is the fixed hull. Each named joint occupies index + 1.
  const slots = new Map(spec.map(({ name }, i) => [name, i + 1]));
  if (slots.size !== spec.length) throw new Error('Duplicate Veridian joint name');
  const poses = new Map();
  for (const name of cutter ? [craft] : [craft, 'LaunchCatwalk']) {
    const slot = slots.get(name);
    if (!slot) throw new Error(`Missing Veridian joint ${name}`);
    poses.set(slot, rig.matrices[slot]);
  }
  const craftSlot = slots.get(craft);
  return [
    { label: 'main hull', include: slot => slot !== craftSlot, spec },
    { label: craft, include: slot => slot === craftSlot, spec },
    { ...whole, label: 'stowed assembly', poses, spec },
  ];
}

function inGlowSubtree(obj) {
  for (let node = obj; node; node = node.parent) {
    if (node.name === 'RIMWARD_ENGINE_GLOW') return true;
  }
  return false;
}

function collectTriangles(scene, { spec, include, poses }) {
  const points = [];
  scene.traverse(obj => {
    if (!obj.isMesh || inGlowSubtree(obj)) return;
    const { attributes: { position, _rig }, index } = obj.geometry;
    if (!position) return;
    // Same normalized joint byte and local-before-world transform as rigShader.
    const slotAt = i => spec && _rig ? Math.round(_rig.getX(i) * 255) : 0;
    const vertices = [];
    function vertex(i, slot) {
      if (vertices[i]) return vertices[i];
      const v = new THREE.Vector3().fromBufferAttribute(position, i);
      const pose = poses?.get(slot);
      if (pose) v.applyMatrix4(pose);
      v.applyMatrix4(obj.matrixWorld);
      if (!Number.isFinite(v.lengthSq())) throw new Error(`Invalid vertex in ${obj.name}`);
      vertices[i] = v;
      return v;
    }

    const count = index ? index.count : position.count;
    for (let t = 0; t < count; t += 3) {
      const a = index ? index.getX(t) : t;
      const b = index ? index.getX(t + 1) : t + 1;
      const c = index ? index.getX(t + 2) : t + 2;
      const slot = slotAt(a);
      if (slot !== slotAt(b) || slot !== slotAt(c) || slot < 0 || (spec && slot > spec.length)) {
        throw new Error(`Invalid or mixed joint on ${obj.name} triangle ${t / 3}`);
      }
      if (include(slot)) points.push(vertex(a, slot), vertex(b, slot), vertex(c, slot));
    }
  });
  return points;
}

// Store only one bit per grid cell. The empty one-cell border lets us use
// linear offsets in all 26 directions without wrapping across rows or planes.
function islandsFor(points, voxel) {
  if (!points.length) return [];
  const { min, max } = new THREE.Box3().setFromPoints(points);
  const lo = min.toArray().map(n => Math.floor(n / voxel) - 1);
  const [width, height, depth] = max.toArray().map((n, d) => Math.ceil(n / voxel) - lo[d] + 2);
  const plane = width * height;
  const bits = new Uint32Array(Math.ceil(plane * depth / 32));

  // Preserve the original half-voxel barycentric sampling and rounding.
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), p = new THREE.Vector3();
  for (let t = 0; t < points.length; t += 3) {
    const a = points[t];
    ab.subVectors(points[t + 1], a);
    ac.subVectors(points[t + 2], a);
    const steps = Math.max(1, Math.ceil(Math.max(ab.length(), ac.length()) / (voxel * 0.5)));
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; i + j <= steps; j++) {
        p.copy(a).addScaledVector(ab, i / steps).addScaledVector(ac, j / steps);
        const x = Math.round(p.x / voxel) - lo[0];
        const y = Math.round(p.y / voxel) - lo[1];
        const z = Math.round(p.z / voxel) - lo[2];
        const cell = x + y * width + z * plane;
        bits[Math.floor(cell / 32)] |= 1 << (cell & 31);
      }
    }
  }

  return labelComponents(bits, width, height, lo);
}

function labelComponents(bits, width, height, lo) {
  const plane = width * height;
  const offsets = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx || dy || dz) offsets.push(dx + dy * width + dz * plane);
      }
    }
  }

  // Clear cells when queued. Keep only two successive flood-fill frontiers,
  // so large hulls need neither a second grid nor a stack of every voxel.
  const islands = [];
  for (let word = 0; word < bits.length; word++) {
    while (bits[word]) {
      const bit = 31 - Math.clz32(bits[word]);
      bits[word] &= ~(1 << bit);
      let frontier = [word * 32 + bit], next = [];
      let size = 0;
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      while (frontier.length) {
        size += frontier.length;
        for (const cell of frontier) {
          const x = cell % width + lo[0];
          const y = Math.floor(cell / width) % height + lo[1];
          const z = Math.floor(cell / plane) + lo[2];
          min[0] = Math.min(min[0], x); max[0] = Math.max(max[0], x);
          min[1] = Math.min(min[1], y); max[1] = Math.max(max[1], y);
          min[2] = Math.min(min[2], z); max[2] = Math.max(max[2], z);
          for (const offset of offsets) {
            const neighbour = cell + offset;
            const w = Math.floor(neighbour / 32), mask = 1 << (neighbour & 31);
            if (bits[w] & mask) {
              bits[w] &= ~mask;
              next.push(neighbour);
            }
          }
        }
        frontier.length = 0;
        [frontier, next] = [next, frontier];
      }
      islands.push({ size, lo: min, hi: max });
    }
  }
  return islands.sort((a, b) => b.size - a.size);
}

export function probeShipIslands(scene, faction, classKey, lod = 'lod0', voxel = 0.06) {
  if (!Number.isFinite(voxel) || voxel <= 0) throw new Error('Expected a positive voxel size');
  scene.updateMatrixWorld(true);
  const fmt = n => (n * voxel).toFixed(2).padStart(6);
  const checks = checksFor(scene, faction, classKey);
  const failed = [];
  for (const check of checks) {
    const points = collectTriangles(scene, check);
    const islands = islandsFor(points, voxel);
    const cells = islands.reduce((n, island) => n + island.size, 0);
    const label = check.label ? '  ' + check.label : '';
    console.log(`== ${faction}/${classKey}/${lod}${label}  voxel=${voxel}  triangles=${points.length / 3}  cells=${cells}`);
    for (const [rank, island] of islands.entries()) {
      console.log(
        `${rank === 0 ? 'main ' : 'FLOAT'} cells=${String(island.size).padStart(6)}`
        + `  x[${fmt(island.lo[0])},${fmt(island.hi[0])}]`
        + `  y[${fmt(island.lo[1])},${fmt(island.hi[1])}]`
        + `  z[${fmt(island.lo[2])},${fmt(island.hi[2])}]`,
      );
    }
    if (islands.length === 1) {
      console.log('probe-ship-islands: ONE CONNECTED BODY');
    } else {
      failed.push(check.label);
      console.log(islands.length
        ? `probe-ship-islands: ${islands.length - 1} FLOATING PART GROUP(S)`
        : 'probe-ship-islands: EMPTY BODY');
    }
  }
  if (failed.length && checks.length > 1) console.log(`probe-ship-islands: FAILED ${failed.join(', ')}`);
  return failed.length ? 1 : 0;
}

if (import.meta.main) {
  const [faction = 'freehold', classKey = 'cutter', lod = 'lod0', voxelArg] = process.argv.slice(2);
  const path = new URL(`../public/assets/ships/${faction}/${classKey}/${lod}.glb`, import.meta.url);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const buffer = await readFile(path);
  const gltf = await loader.parseAsync(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), '',
  );
  process.exitCode = probeShipIslands(gltf.scene, faction, classKey, lod, Number(voxelArg ?? 0.06));
}
