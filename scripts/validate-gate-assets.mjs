import { access, readdir, readFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const root = fileURLToPath(new URL('../', import.meta.url));
const gateRoot = join(root, 'public', 'assets', 'gates');
const sourceRoot = join(root, 'assets-source', 'gates');

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const MAX_MATERIAL_SLOTS = 4;
const MAX_DRAW_CALLS = 8;
const MAX_TRIANGLES = { lod0: 140000, lod1: 65000, lod2: 28000 };
const MAX_XY = 58.2;
const MAX_Z = 16.7;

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
  if (!(await exists(gateRoot))) return [];
  const entries = await readdir(gateRoot, { withFileTypes: true });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
}

async function validateGateLod(faction, lod) {
  const path = join(gateRoot, faction, `${lod}.glb`);
  const rel = relative(root, path);
  expect(await exists(path), `Missing gate LOD ${rel}`);
  if (!(await exists(path))) return;

  const raw = await readFile(path);
  expect(hasMeshoptMarker(raw), `Missing EXT_meshopt_compression in ${rel}`);

  const doc = await io.read(path);
  const docRoot = doc.getRoot();
  const nodes = docRoot.listNodes();
  const materials = docRoot.listMaterials();
  const matNames = new Set(materials.map((m) => m.getName()));

  const rootNode = nodes.find((n) => n.getName() === 'RIMWARD_GATE_ROOT');
  const shutterNode = nodes.find((n) => n.getName() === 'RIMWARD_SHUTTER_GROUP');
  const beaconNode = nodes.find((n) => n.getName() === 'RIMWARD_BEACON');
  expect(Boolean(rootNode), `Missing RIMWARD_GATE_ROOT in ${rel}`);
  expect(Boolean(shutterNode), `Missing RIMWARD_SHUTTER_GROUP in ${rel}`);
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
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let minBoreR = Infinity;

  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const mat4 = node.getWorldMatrix();
    const isHull = node.getName() === 'RIMWARD_HULL';
    const isSolid = isHull || node.getName() === 'RIMWARD_SHUTTER_HULL';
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
          if (isSolid) {
            const r = Math.hypot(wx, wy);
            if (r < minBoreR) minBoreR = r;
          }
        }
      }
    }
  }

  expect(drawCalls <= MAX_DRAW_CALLS, `Too many draw calls (${drawCalls} > ${MAX_DRAW_CALLS}) in ${rel}`);
  expect(totalTris > 0 && totalTris <= MAX_TRIANGLES[lod],
    `Triangle count ${Math.round(totalTris)} out of (0, ${MAX_TRIANGLES[lod]}] in ${rel}`);
  const maxXY = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY));
  const maxZAbs = Math.max(Math.abs(minZ), Math.abs(maxZ));
  expect(maxXY <= MAX_XY && maxZAbs <= MAX_Z,
    `Envelope breach in ${rel}: xy<=${maxXY.toFixed(2)}, z<=${maxZAbs.toFixed(2)}`);

  const boreFloor = faction === 'gilded' ? 22.5 : 25.0;
  if (faction !== 'unknowables') {
    expect(minBoreR >= boreFloor,
      `Solid hull encroaches bore in ${rel}: minBoreR=${minBoreR.toFixed(2)} (< ${boreFloor})`);
  }

  console.log(
    `  ${faction}/${lod}: tris=${Math.round(totalTris)} calls=${drawCalls} size=${(raw.byteLength / 1024).toFixed(1)}KB ` +
    `bounds=x[${minX.toFixed(1)},${maxX.toFixed(1)}] y[${minY.toFixed(1)},${maxY.toFixed(1)}] z[${minZ.toFixed(1)},${maxZ.toFixed(1)}] boreMin=${minBoreR.toFixed(1)}`,
  );
  checked++;
}

const factions = await discoverFactions();
if (factions.length === 0) {
  console.error('No gate GLB directories found under public/assets/gates/');
  process.exit(1);
}

for (const faction of factions) {
  const blendPath = join(sourceRoot, `${faction}.blend`);
  expect(await exists(blendPath), `Missing source blend ${relative(root, blendPath)}`);
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    await validateGateLod(faction, lod);
  }
}

if (failures.length > 0) {
  console.error(`GATE VALIDATION FAILED (${failures.length} issue(s)):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`GATE VALIDATION PASS (${factions.length} faction(s), ${checked} LOD GLBs checked).`);
