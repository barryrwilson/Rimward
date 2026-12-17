import { access, readdir, readFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const root = fileURLToPath(new URL('../', import.meta.url));
const landmarkRoot = join(root, 'public', 'assets', 'landmarks');
const sourceRoot = join(root, 'assets-source', 'landmarks');

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const MAX_MATERIAL_SLOTS = 4;
const MAX_DRAW_CALLS = 8;
const MAX_TRIANGLES = { lod0: 120000, lod1: 55000, lod2: 22000 };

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

async function discoverHeroes() {
  const argIds = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  if (argIds.length > 0) return { ids: argIds, explicit: true };
  if (!(await exists(landmarkRoot))) return { ids: [], explicit: false };
  const entries = await readdir(landmarkRoot, { withFileTypes: true });
  return {
    ids: entries.filter((e) => e.isDirectory()).map((e) => e.name).sort(),
    explicit: false,
  };
}

async function validateLandmarkLod(heroId, lod) {
  const path = join(landmarkRoot, heroId, `${lod}.glb`);
  const rel = relative(root, path);
  expect(await exists(path), `Missing landmark LOD ${rel}`);
  if (!(await exists(path))) return;

  const raw = await readFile(path);
  expect(hasMeshoptMarker(raw), `Missing EXT_meshopt_compression in ${rel}`);

  const doc = await io.read(path);
  const docRoot = doc.getRoot();
  const nodes = docRoot.listNodes();
  const materials = docRoot.listMaterials();
  const matNames = new Set(materials.map((m) => m.getName()));
  const nodeNames = new Set(nodes.map((n) => n.getName()));

  const rootNode = nodes.find((n) => n.getName() === 'RIMWARD_LANDMARK_ROOT');
  expect(Boolean(rootNode), `Missing RIMWARD_LANDMARK_ROOT in ${rel}`);
  if (rootNode) {
    expect(rootNode.getScale().every((v) => Math.abs(v - 1) < 1e-4), `Non-unit root scale in ${rel}`);
  }

  const hasHull = nodeNames.has('RIMWARD_HULL') || matNames.has('RIMWARD_HULL');
  const hasField = nodeNames.has('RIMWARD_FIELD') || matNames.has('RIMWARD_FIELD');
  expect(hasHull || hasField, `Missing RIMWARD_HULL (or RIMWARD_FIELD for pure-energy anomaly) in ${rel}`);
  expect(materials.length <= MAX_MATERIAL_SLOTS, `Too many materials (${materials.length} > ${MAX_MATERIAL_SLOTS}) in ${rel}`);

  let drawCalls = 0;
  let totalTris = 0;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let anyNonUniformColor = false;
  let checkedPrimaryColor = false;

  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const mat4 = node.getWorldMatrix();
    const nodeName = node.getName();
    const isPrimary = nodeName === 'RIMWARD_HULL' || (!hasHull && nodeName === 'RIMWARD_FIELD');
    for (const prim of mesh.listPrimitives()) {
      drawCalls++;
      totalTris += primitiveTriangles(prim);
      const pos = prim.getAttribute('POSITION');
      expect(Boolean(pos), `Missing POSITION in ${nodeName} (${rel})`);
      const col = prim.getAttribute('COLOR_0');
      expect(Boolean(col), `Missing COLOR_0 in ${nodeName} (${rel})`);
      if (col && !isColorUniform(prim)) anyNonUniformColor = true;
      if (isPrimary && col) {
        checkedPrimaryColor = true;
        expect(!isColorUniform(prim), `Uniform COLOR_0 on ${nodeName} in ${rel}`);
      }
      const badUv = firstBadUv(prim);
      expect(!badUv, `Out-of-range UV (${badUv}) on ${nodeName} in ${rel}`);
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
        }
      }
    }
  }

  if (!checkedPrimaryColor) {
    expect(anyNonUniformColor, `All COLOR_0 attributes are uniform in ${rel}`);
  }
  expect(drawCalls <= MAX_DRAW_CALLS, `Too many draw calls (${drawCalls} > ${MAX_DRAW_CALLS}) in ${rel}`);
  expect(
    totalTris > 0 && totalTris <= MAX_TRIANGLES[lod],
    `Triangle count ${Math.round(totalTris)} out of (0, ${MAX_TRIANGLES[lod]}] in ${rel}`,
  );

  const fxAnchors = nodes.filter((n) => n.getName().startsWith('RIMWARD_FX_ANCHOR_')).length;
  const hasSpin = nodes.some((n) => n.getName() === 'RIMWARD_SPIN_GROUP' || n.getName().startsWith('RIMWARD_SPIN_GROUP_'));
  console.log(
    `  ${heroId}/${lod}: tris=${Math.round(totalTris)} calls=${drawCalls} size=${(raw.byteLength / 1024).toFixed(1)}KB `
    + `bounds=x[${minX.toFixed(1)},${maxX.toFixed(1)}] y[${minY.toFixed(1)},${maxY.toFixed(1)}] z[${minZ.toFixed(1)},${maxZ.toFixed(1)}]`
    + `${hasSpin ? ' spin=yes' : ''}${fxAnchors ? ` anchors=${fxAnchors}` : ''}`,
  );
  checked++;
}

// Packed landmarks share a faction directory. Each has its own source and a
// packed scene with two tiers. The runtime assigns materials by channel.
const independentJoints = {
  wreck: ['Debris'], beacon: ['PortDish', 'StarboardDish'],
  monument: [], anomaly: ['Crystal', 'FieldLines'],
};

const hollowJoints = {
  wreck: [], beacon: ['Receiver'], monument: [], anomaly: ['Stones'],
};

function validatePackedTier(tier, kind, names, rel, hollow) {
  const label = `${rel}/${tier.getName()}`;
  const joints = tier.getExtras().joints;
  expect(joints && Object.keys(joints).length === names.length && names.every((name, i) =>
    Object.keys(joints)[i] === name && joints[name]?.length === 3 && joints[name].every(Number.isFinite)), `Invalid joints in ${label}`);
  expect(tier.getScale().every(v => Math.abs(v - 1) < 1e-4), `Non-unit tier scale in ${label}`);
  const channels = ['still-paint', 'still-light'];
  if (names.length) channels.push('rigged-paint');
  if (kind === 'anomaly' || (hollow && kind === 'beacon')) channels.push('rigged-light');
  if (hollow && kind === 'anomaly') channels.push('still-field');
  if (hollow && names.length) {
    const motion = tier.getExtras().movement;
    expect(motion?.axis?.length === 3 && motion.axis.every(Number.isFinite) &&
      (kind === 'anomaly' ? motion.speed === .055 && motion.frames === 2742
        : motion.degrees === 4 && motion.frames === 480), `Invalid movement in ${label}`);
  }
  const nodes = tier.listChildren();
  expect(nodes.length === channels.length, `Unexpected draw count in ${label}`);
  let triangles = 0;
  const used = new Set();
  for (const channel of channels) {
    const node = nodes.find(n => n.getName() === `${tier.getName()}-${channel}`);
    const primitives = node?.getMesh()?.listPrimitives();
    const id = `${label}/${channel}`;
    expect(primitives?.length === 1 && channel.endsWith('-' + node.getExtras().channel), `Invalid mesh/channel ${id}`);
    if (!primitives?.length) continue;
    const [prim] = primitives;
    const count = prim.getAttribute('POSITION')?.getCount();
    const indices = prim.getIndices()?.getArray();
    const tris = primitiveTriangles(prim);
    expect(count && indices && tris > 0 && Number.isInteger(tris) && indices.every(i => i < count), `Invalid geometry in ${id}`);
    triangles += tris;
    for (const attr of hollow ? ['NORMAL', 'COLOR_0'] : ['NORMAL', 'COLOR_0', 'TEXCOORD_0']) {
      expect(prim.getAttribute(attr)?.getCount() === count, `Missing or invalid ${attr} in ${id}`);
    }
    if (channel.endsWith('-paint')) expect(!isColorUniform(prim), `Uniform COLOR_0 in ${id}`);
    expect(!firstBadUv(prim), `Out-of-range UV in ${id}`);
    const rig = prim.getAttribute('_RIG');
    expect(Boolean(rig) === channel.startsWith('rigged-'), `Wrong rig channel in ${id}`);
    if (rig) {
      expect(rig.getCount() === count && rig.getType() === 'VEC4', `Invalid _RIG in ${id}`);
      const data = rig.getArray();
      for (let i = 0; i < data.length; i += 4) used.add(data[i]);
    }
  }
  expect(used.size === names.length && names.every((_, i) => used.has(i)), `Invalid joint indices in ${label}`);
  const budget = tier.getName() === 'near' ? MAX_TRIANGLES.lod0 : MAX_TRIANGLES.lod2;
  expect(triangles > 0 && triangles <= budget, `Triangle count ${triangles} out of (0, ${budget}] in ${label}`);
  return triangles;
}

async function validatePackedLandmark(faction, kind, names) {
  const hollow = faction === 'hollow';
  const sources = { wreck: 'hr_first_wreck', beacon: 'hr_quiet_beacon', monument: 'hr_monument', anomaly: 'hr_anomaly' };
  const blend = join(sourceRoot, hollow ? sources[kind] + '.blend' : `independent_${kind}.blend`);
  expect(await exists(blend), `Missing source blend ${relative(root, blend)}`);
  const path = join(landmarkRoot, faction, `${kind}.glb`);
  const rel = relative(root, path);
  if (!(await exists(path))) {
    failures.push(`Missing landmark ${rel}`);
    return;
  }
  const doc = (await io.readBinary(await readFile(path))).getRoot();
  const extensions = doc.listExtensionsRequired().map(e => e.extensionName);
  for (const name of ['EXT_meshopt_compression', 'KHR_mesh_quantization']) {
    expect(extensions.includes(name), `Missing ${name} in ${rel}`);
  }
  expect(doc.listMaterials().length <= MAX_MATERIAL_SLOTS, `Too many materials in ${rel}`);
  const scene = doc.getDefaultScene();
  expect(scene?.getName() === kind && scene.listChildren().length === 2, `Invalid scene in ${rel}`);
  const [near, far] = ['near', 'far'].map(name => {
    const tier = scene?.listChildren().find(n => n.getName() === name);
    expect(tier, `Missing ${name} in ${rel}`);
    return tier && validatePackedTier(tier, kind, names, rel, hollow);
  });
  if (near && far) expect(far < near / 2, `Insufficient distant detail reduction in ${rel}`);
  console.log(`  ${faction}/${kind}: near=${near} far=${far} triangles`);
  checked++;
}

const { ids, explicit } = await discoverHeroes();
const packed = new Map([['independent', independentJoints], ['hollow', hollowJoints]]);
const heroes = ids.filter(id => !packed.has(id));
for (const [faction, joints] of packed) {
  if (explicit && !ids.includes(faction)) continue;
  for (const [kind, names] of Object.entries(joints)) await validatePackedLandmark(faction, kind, names);
}
const packedCount = checked;

for (const heroId of heroes) {
  const blendPath = join(sourceRoot, `${heroId}.blend`);
  expect(await exists(blendPath), `Missing source blend ${relative(root, blendPath)}`);
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    await validateLandmarkLod(heroId, lod);
  }
}

if (failures.length > 0) {
  console.error(`LANDMARK VALIDATION FAILED (${failures.length} issue(s)):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`LANDMARK VALIDATION PASS (${heroes.length} hero(es), ${packedCount} packed landmarks, ${checked} GLBs checked).`);
