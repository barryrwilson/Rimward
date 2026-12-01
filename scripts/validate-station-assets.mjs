import { access, readdir, readFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const root = fileURLToPath(new URL('../', import.meta.url));
const stationRoot = join(root, 'public', 'assets', 'stations');
const sourceRoot = join(root, 'assets-source', 'stations');

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const MAX_MATERIAL_SLOTS = 4;
const MAX_DRAW_CALLS = 7;
const MAX_TRIANGLES = { lod0: 140000, lod1: 60000, lod2: 24000 };
const MAX_XZ = 32.0;
const MIN_Y = -26.0;
const MAX_Y = 33.0;

const failures = [];
let checked = 0;

function expect(cond, msg) {
  if (!cond) failures.push(msg);
}

async function exists(path) {
  try {
    await access(path, fsConstants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function isColorUniform(primitive) {
  const attr = primitive.getAttribute('COLOR_0');
  if (!attr) return false;
  const arr = attr.getArray();
  if (!arr || arr.length === 0) return false;
  const stride = attr.getElementSize();
  const comps = Math.min(stride, 3);
  for (let c = 0; c < comps; c++) {
    const first = arr[c];
    for (let v = 1; v * stride + c < arr.length; v++) {
      if (arr[v * stride + c] !== first) return false;
    }
  }
  return true;
}

function firstBadUv(primitive, tol = 0.01) {
  const attr = primitive.getAttribute('TEXCOORD_0');
  if (!attr) return null;
  const v = [];
  for (let i = 0; i < attr.getCount(); i++) {
    attr.getElement(i, v);
    if (v[0] < -tol || v[0] > 1 + tol || v[1] < -tol || v[1] > 1 + tol) {
      return `${v[0].toFixed(2)}, ${v[1].toFixed(2)}`;
    }
  }
  return null;
}

function primitiveTriangles(primitive) {
  if (primitive.getMode() !== 4) return 0;
  const indices = primitive.getIndices();
  return (indices ? indices.getCount() : primitive.getAttribute('POSITION')?.getCount() ?? 0) / 3;
}

function hasMeshoptMarker(bytes) {
  return Buffer.from(bytes).includes(Buffer.from('EXT_meshopt_compression'));
}

async function discoverFactions() {
  const argFactions = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  if (argFactions.length > 0) return argFactions;
  if (!(await exists(stationRoot))) return [];
  const entries = await readdir(stationRoot, { withFileTypes: true });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
}

async function validateStationLod(faction, lod) {
  const path = join(stationRoot, faction, `${lod}.glb`);
  const rel = relative(root, path);
  expect(await exists(path), `Missing station LOD ${rel}`);
  if (!(await exists(path))) return;

  const raw = await readFile(path);
  expect(hasMeshoptMarker(raw), `Missing EXT_meshopt_compression in ${rel}`);

  const doc = await io.read(path);
  const docRoot = doc.getRoot();
  const nodes = docRoot.listNodes();
  const materials = docRoot.listMaterials();
  const matNames = new Set(materials.map((m) => m.getName()));

  const rootNode = nodes.find((n) => n.getName() === 'RIMWARD_STATION_ROOT');
  const ringNode = nodes.find((n) => n.getName() === 'RIMWARD_RING_GROUP');
  const beaconNode = nodes.find((n) => n.getName() === 'RIMWARD_BEACON');
  expect(Boolean(rootNode), `Missing RIMWARD_STATION_ROOT in ${rel}`);
  expect(Boolean(ringNode), `Missing RIMWARD_RING_GROUP in ${rel}`);
  expect(Boolean(beaconNode), `Missing RIMWARD_BEACON in ${rel}`);
  if (rootNode) {
    expect(rootNode.getScale().every((v) => Math.abs(v - 1) < 1e-4), `Non-unit root scale in ${rel}`);
  }
  expect(matNames.has('RIMWARD_HULL'), `Missing RIMWARD_HULL material in ${rel}`);
  expect(matNames.has('RIMWARD_EMISSIVE') || matNames.has('RIMWARD_FIELD'), `Missing emissive/field material in ${rel}`);
  if (faction === 'unknowables') {
    expect(matNames.has('RIMWARD_FIELD'), `Missing RIMWARD_FIELD material for unknowables in ${rel}`);
  }
  expect(materials.length <= MAX_MATERIAL_SLOTS, `Too many materials (${materials.length} > ${MAX_MATERIAL_SLOTS}) in ${rel}`);

  let drawCalls = 0;
  let totalTris = 0;
  let hullVerts = 0;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  const cellSet = new Set();

  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const mat4 = node.getWorldMatrix();
    const isHull = node.getName() === 'RIMWARD_HULL';
    for (const prim of mesh.listPrimitives()) {
      drawCalls++;
      totalTris += primitiveTriangles(prim);
      const pos = prim.getAttribute('POSITION');
      expect(Boolean(pos), `Missing POSITION in ${node.getName()} (${rel})`);
      const col = prim.getAttribute('COLOR_0');
      expect(Boolean(col), `Missing COLOR_0 in ${node.getName()} (${rel})`);
      if (isHull && col) {
        expect(!isColorUniform(prim), `Uniform COLOR_0 on RIMWARD_HULL in ${rel}`);
      }
      const badUv = firstBadUv(prim);
      expect(!badUv, `Out-of-range UV (${badUv}) on ${node.getName()} in ${rel}`);
      if (pos) {
        const p = [0, 0, 0];
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, p);
          const wx = mat4[0] * p[0] + mat4[4] * p[1] + mat4[8] * p[2] + mat4[12];
          const wy = mat4[1] * p[0] + mat4[5] * p[1] + mat4[9] * p[2] + mat4[13];
          const wz = mat4[2] * p[0] + mat4[6] * p[1] + mat4[10] * p[2] + mat4[14];
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
          if (wz < minZ) minZ = wz;
          if (wz > maxZ) maxZ = wz;
          if (isHull && lod === 'lod0') {
            hullVerts++;
            cellSet.add(`${Math.floor(wx / 4)},${Math.floor(wy / 4)},${Math.floor(wz / 4)}`);
          }
        }
      }
    }
  }

  expect(drawCalls <= MAX_DRAW_CALLS, `Too many draw calls (${drawCalls} > ${MAX_DRAW_CALLS}) in ${rel}`);
  expect(totalTris > 0 && totalTris <= MAX_TRIANGLES[lod],
    `Triangle count ${Math.round(totalTris)} out of (0, ${MAX_TRIANGLES[lod]}] in ${rel}`);
  const maxXZ = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minZ), Math.abs(maxZ));
  expect(maxXZ <= MAX_XZ && minY >= MIN_Y && maxY <= MAX_Y,
    `Envelope breach in ${rel}: xz<=${maxXZ.toFixed(2)}, y=[${minY.toFixed(2)}, ${maxY.toFixed(2)}]`);

  // Connected mass check on lod0 hull (4u voxel cells, 6-connected >= 97%).
  // Unknowables intentionally suspends levitating obsidian anchors inside a
  // coherent energy field with zero continuous mechanical hull.
  if (lod === 'lod0' && cellSet.size > 0 && faction !== 'unknowables') {
    const visited = new Set();
    let largest = 0;
    for (const start of cellSet) {
      if (visited.has(start)) continue;
      let count = 0;
      const stack = [start];
      visited.add(start);
      while (stack.length > 0) {
        const cur = stack.pop();
        count++;
        const [ix, iy, iz] = cur.split(',').map(Number);
        for (const nb of [
          `${ix + 1},${iy},${iz}`, `${ix - 1},${iy},${iz}`,
          `${ix},${iy + 1},${iz}`, `${ix},${iy - 1},${iz}`,
          `${ix},${iy},${iz + 1}`, `${ix},${iy},${iz - 1}`,
        ]) {
          if (cellSet.has(nb) && !visited.has(nb)) {
            visited.add(nb);
            stack.push(nb);
          }
        }
      }
      if (count > largest) largest = count;
    }
    const ratio = largest / cellSet.size;
    expect(ratio >= 0.97,
      `Disconnected hull islands in ${rel}: largest=${largest}/${cellSet.size} (${(ratio * 100).toFixed(1)}%)`);
    console.log(`  ${faction}/${lod}: tris=${Math.round(totalTris)} calls=${drawCalls} size=${(raw.byteLength / 1024).toFixed(1)}KB bounds=x[${minX.toFixed(1)},${maxX.toFixed(1)}] y[${minY.toFixed(1)},${maxY.toFixed(1)}] z[${minZ.toFixed(1)},${maxZ.toFixed(1)}] mass=${(ratio * 100).toFixed(1)}%`);
  } else {
    console.log(`  ${faction}/${lod}: tris=${Math.round(totalTris)} calls=${drawCalls} size=${(raw.byteLength / 1024).toFixed(1)}KB`);
  }

  checked++;
}

const factions = await discoverFactions();
if (factions.length === 0) {
  console.error('No station GLB directories found under public/assets/stations/');
  process.exit(1);
}

for (const faction of factions) {
  const blendPath = join(sourceRoot, `${faction}.blend`);
  expect(await exists(blendPath), `Missing source blend ${relative(root, blendPath)}`);
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    await validateStationLod(faction, lod);
  }
}

if (failures.length > 0) {
  console.error(`STATION VALIDATION FAILED (${failures.length} issue(s)):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`STATION VALIDATION PASS (${factions.length} faction(s), ${checked} LOD GLBs checked).`);
