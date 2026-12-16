// Rebuild the six Beautiful Ones from the reviewed parametric sculpts.
// node scripts/build-beautiful-ships.mjs [--check | --source-dir DIR] [class ...]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as THREE from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { buildHarp } from './ship_builders/beautiful/sculpts/harp.js';
import { buildThorn } from './ship_builders/beautiful/sculpts/thorn.js';
import { buildChalice } from './ship_builders/beautiful/sculpts/chalice.js';
import { buildShell } from './ship_builders/beautiful/sculpts/shell.js';
import { buildSpire } from './ship_builders/beautiful/sculpts/spire.js';
import { buildArk } from './ship_builders/beautiful/sculpts/ark.js';
import { bake } from './ship_builders/beautiful/sculpts/motion.js';

// Original class lengths before CLASS_RENDER_SCALE. Sculpt x maps to game z.
const ships = {
  light: ['harp', buildHarp, 7.8, 2.48, 0x53f3d4],
  ace: ['thorn', buildThorn, 7.2, 1.52, 0x50eaff],
  cutter: ['chalice', buildChalice, 11, 3.48, 0xff9456],
  heavy: ['shell', buildShell, 17, 4.45, 0xd28afa],
  frigate: ['spire', buildSpire, 32, 4.86, 0x72c7ff],
  freighter: ['ark', buildArk, 85, 6.16, 0x68dcec],
};
const root = fileURLToPath(new URL('../public/assets/ships/beautiful/', import.meta.url));
const budgets = [50000, 19000, 6900, 3100];
const clamp = (x) => Math.max(0, Math.min(x, 1));
const byte = (x) => Math.round(clamp(x) * 255);
const signed = (x) => Math.round(Math.max(-1, Math.min(x, 1)) * 127);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

// Each authored surface is an indexed grid, optionally wrapped across the seam.
// Keep exact boundaries, winding and the original tangent frame at each sample.
function collect(id, group) {
  const surfaces = [];
  let zone = 0,
    fin = 0;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry.applyMatrix4(mesh.matrixWorld);
    const idx = g.index.array,
      cols = Math.max(idx[1], idx[2]),
      rows = g.attributes.position.count / cols - 1;
    const closed = idx.length === rows * cols * 6;
    if (!Number.isInteger(rows) || (!closed && idx.length !== rows * (cols - 1) * 6))
      throw Error('Invalid surface ' + mesh.name);
    if (id === 'ark') {
      if (mesh.name === 'Glide silk') zone = (fin++ % 2) + 1;
      else if (!['Glide selvage', 'Veil strands', 'Lumen'].includes(mesh.name)) zone = 0;
    }
    const poses = bake(id, g, zone);
    const bounds = new THREE.Box3().setFromArray(poses.base);
    box.union(bounds);
    const extent = bounds.getSize(new THREE.Vector3()).length();
    const material = mesh.material,
      emission = material.emissive.clone().multiplyScalar(material.emissiveIntensity);
    const glow = Math.max(...emission.toArray()) > 0.2;
    surfaces.push({
      g,
      cols,
      rows,
      closed,
      flip: idx[1] === 1,
      extent,
      poses,
      emission: emission.toArray(),
      glow,
    });
  });
  return {
    surfaces,
    center: box.getCenter(new THREE.Vector3()),
    half: box.getSize(new THREE.Vector3()).x / 2,
  };
}
function resolution(p, lod, density) {
  const { rows, cols, closed, extent } = p;
  if (extent < [0, 0.148, 0.49, 0.85][lod]) return null;
  if (lod > 1 && cols < 10 && extent < lod * 1.25) return null;
  const segments = closed ? cols : cols - 1;
  const r = Math.min(rows, Math.max(2, Math.round(rows * density)));
  const c = Math.min(segments, Math.max(closed ? 3 : 2, Math.round(segments * density)));
  return [r, c];
}
function gridFor(surfaces, lod) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    let triangles = 0;
    for (const p of surfaces) {
      const grid = resolution(p, lod, mid);
      if (grid) triangles += 2 * grid[0] * grid[1];
    }
    if (triangles <= budgets[lod]) lo = mid;
    else hi = mid;
  }
  if (!lo) throw Error('Cannot fit LOD ' + lod);
  return surfaces.map((p) => resolution(p, lod, lo));
}
function part() {
  return {
    index: [],
    position: [],
    normal: [],
    color: [],
    uv: [],
    light: [],
    wave: Array.from({ length: 6 }, () => []),
  };
}
function append(out, p, grid, model) {
  const { g, poses, emission, cols, rows, closed, flip } = p;
  const [r, c] = grid,
    stride = closed ? c : c + 1,
    start = out.position.length / 3;
  const { center, half } = model;
  for (let y = 0; y <= r; y++)
    for (let x = 0; x < stride; x++) {
      const i = Math.round((y * rows) / r) * cols + Math.round((x * (closed ? cols : cols - 1)) / c);
      const j = 3 * i;
      const base = poses.base;
      out.position.push(
        (center.z - base[j + 2]) / half,
        (base[j + 1] - center.y) / half,
        (base[j] - center.x) / half,
      );
      const n = poses.normal;
      const unit = Math.hypot(n[j], n[j + 1], n[j + 2]);
      if (unit > 1e-6) out.normal.push(-n[j + 2] / unit, n[j + 1] / unit, n[j] / unit);
      else out.normal.push(0, 1, 0);
      const { color, position } = g.attributes;
      for (let k = 0; k < 3; k++) out.color.push(byte(color.array[j + k]));
      out.uv.push(x / c, y / r);
      const a = position.array,
        lag = 1.08 * a[j] + 0.6 * Math.hypot(a[j + 1], a[j + 2]);
      out.light.push(
        ...emission.map((e) => byte(e / 2)),
        byte(lag / (2 * Math.PI) - Math.floor(lag / (2 * Math.PI))),
      );
      // Three four-component attributes per vector, in game axes. The shader takes
      // a dot product against the four per-instance harmonic weights.
      for (let k = 0; k < 3; k++) {
        const axis = [2, 1, 0][k],
          sign = k === 0 ? -1 : 1;
        for (let h = 0; h < 4; h++) {
          out.wave[k].push(signed((sign * poses.positions[h][j + axis] * 4) / half));
          out.wave[k + 3].push(signed((sign * poses.normals[h][j + axis]) / 2));
        }
      }
      if (y < r && x < c) {
        const left = start + y * stride + x,
          right = start + y * stride + ((x + 1) % stride);
        if (flip) out.index.push(left, right, left + stride, right, right + stride, left + stride);
        else out.index.push(left, left + stride, right, right, left + stride, right + stride);
      }
    }
}

function makeDocument(groups, spec, lod, source) {
  const [id, , length, period, tint] = spec;
  const doc = new Document(),
    buffer = doc.createBuffer();
  const scene = doc.createScene('Beautiful Ones');
  const root = doc.createNode('RIMWARD_SHIP_ROOT').setExtras({ sculpt: id, period, tint });
  scene.addChild(root);
  doc.getRoot().setDefaultScene(scene);
  if (!source) {
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    doc.createExtension(EXTMeshoptCompression).setRequired(true);
  }
  function attr(type, array, normalized = false) {
    if (!array.length || array.some((x) => !Number.isFinite(x))) throw Error('Invalid ' + id + ' ' + type);
    return doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized);
  }
  const vec3 = (values) => attr('VEC3', new Float32Array(values));
  const packed = (values) => attr('VEC4', new Uint8Array(values), true);
  const hull = doc
    .createMaterial('RIMWARD_HULL')
    .setDoubleSided(true)
    .setRoughnessFactor(0.37)
    .setMetallicFactor(0.14);
  const bright = doc
    .createMaterial('RIMWARD_EMISSIVE')
    .setDoubleSided(true)
    .setRoughnessFactor(0.3)
    .setMetallicFactor(0.09);
  function add(data, mat, name, scale) {
    const prim = doc
      .createPrimitive()
      .setMaterial(mat)
      .setIndices(attr('SCALAR', new Uint16Array(data.index)))
      .setAttribute('COLOR_0', attr('VEC3', new Uint8Array(data.color), true));
    if (data.position.length / 3 > 65535) throw Error('Index overflow ' + name);
    if (source) {
      prim
        .setAttribute('POSITION', vec3(data.position.map((v) => v * scale)))
        .setAttribute('NORMAL', vec3(data.normal))
        .setAttribute('TEXCOORD_0', attr('VEC2', new Float32Array(data.uv)));
    } else {
      prim
        .setAttribute(
          'POSITION',
          attr(
            'VEC3',
            Int16Array.from(data.position, (x) => Math.round(x * 32767)),
            true,
          ),
        )
        .setAttribute('NORMAL', attr('VEC3', Int8Array.from(data.normal, signed), true))
        .setAttribute(
          'TEXCOORD_0',
          attr(
            'VEC2',
            Uint16Array.from(data.uv, (v) => Math.round(v * 65535)),
            true,
          ),
        );
      if (data.light.length) {
        prim.setAttribute('_LUMEN', packed(data.light));
        data.wave.forEach((values, i) =>
          prim.setAttribute('_WAVE' + i, attr('VEC4', new Int8Array(values), true)),
        );
      }
    }
    const mesh = doc.createMesh(name).addPrimitive(prim);
    const node = doc.createNode(name).setMesh(mesh);
    if (!source) node.setScale([scale, scale, scale]);
    root.addChild(node);
    return node;
  }
  add(groups[0], hull, hull.getName(), length / 2);
  add(groups[1], bright, bright.getName(), length / 2);
  // Keep the common stern attachment contract. Organic ships hide this mesh.
  const engine = new THREE.OctahedronGeometry(1);
  const vertices = Array.from(engine.attributes.position.array);
  add(
    {
      ...part(),
      index: Array.from({ length: engine.attributes.position.count }, (_, i) => i),
      position: vertices,
      normal: vertices,
      color: vertices.map(() => 255),
      uv: Array.from(engine.attributes.uv.array, clamp),
    },
    bright,
    'RIMWARD_ENGINE_GLOW',
    length * 0.016,
  ).setTranslation([0, 0, length * 0.47]);
  if (lod === 0) {
    // A real idle roll for DCC previews. In game, the renderer coordinates this
    // motion with the deforming surfaces of every detail level.
    const steps = 24,
      times = [],
      rotations = [];
    for (let i = 0; i <= steps; i++) {
      const p = (i * 2 * Math.PI) / steps;
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          -0.043 * Math.sin(p - 0.45),
          0.039 * Math.sin(p - 0.9),
          (id === 'thorn' ? 0.096 : id === 'harp' ? 0.08 : 0.046) * Math.sin(p - 0.6),
          'XYZ',
        ),
      );
      times.push((period * i) / steps);
      rotations.push(...q.toArray());
    }
    const sampler = doc
      .createAnimationSampler()
      .setInput(attr('SCALAR', new Float32Array(times)))
      .setOutput(attr('VEC4', new Float32Array(rotations)))
      .setInterpolation('LINEAR');
    doc
      .createAnimation('idle')
      .addSampler(sampler)
      .addChannel(
        doc.createAnimationChannel().setTargetNode(root).setTargetPath('rotation').setSampler(sampler),
      );
  }
  return doc;
}

const { values, positionals } = parseArgs({
  options: { 'source-dir': { type: 'string' }, check: { type: 'boolean' } },
  allowPositionals: true,
});
const keys = positionals.length ? positionals : Object.keys(ships);
for (const key of keys) if (!Object.hasOwn(ships, key)) throw Error('Unknown ship class: ' + key);
const sourceDir = values['source-dir'];
if (sourceDir && values.check) throw Error('Choose either --source-dir or --check');
if (sourceDir) await mkdir(sourceDir, { recursive: true });
await MeshoptEncoder.ready;
for (const key of keys) {
  const spec = ships[key],
    model = collect(spec[0], spec[1](THREE));
  const { surfaces } = model;
  if (!values.check) await mkdir(join(root, key), { recursive: true });
  for (let lod = 0; lod < (key === 'freighter' ? 4 : 3); lod++) {
    const grid = gridFor(surfaces, lod),
      groups = [part(), part()];
    surfaces.forEach((p, i) => {
      if (grid[i]) append(groups[Number(p.glow)], p, grid[i], model);
    });
    const triangles = groups.reduce((total, p) => total + p.index.length / 3, 8);
    if (!lod && sourceDir)
      await io.write(join(sourceDir, key + '.glb'), makeDocument(groups, spec, lod, true));
    const bytes = await io.writeBinary(makeDocument(groups, spec, lod, false));
    const path = join(root, key, 'lod' + lod + '.glb');
    if (values.check) {
      if (!(await readFile(path)).equals(bytes)) throw Error('Rebuild required for ' + path);
    } else {
      await writeFile(path, bytes);
    }
    console.log(key, 'lod' + lod, triangles, 'triangles', bytes.length, 'bytes');
  }
}
