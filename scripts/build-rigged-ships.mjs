// Bake rigged sculpts into three shared surfaces. Every LOD is sampled
// from the same bind pose, so changing distance never moves a joint's pivot.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as T from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';

const limits = [59000, 23500, 7800, 3900];
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const clamp = (v) => Math.min(1, Math.max(0, v));
const byte = (v) => Math.round(clamp(v) * 255);

function prepare(id, { ships, poseJoint, slots, splitEngines, centerline, minDriveZ }) {
  const [build, targetLength] = ships[id];
  const root = build(id);
  const counts = {},
    joints = [];
  root.traverse((o) => {
    const joint = o.userData.joint;
    if (!joint) return;
    if (!joint.name) {
      counts[joint.role] = (counts[joint.role] ?? 0) + 1;
      joint.name = joint.role + counts[joint.role];
    }
    joint.slot = joints.push(o);
    poseJoint(joint, o, 0);
  });
  if (joints.length >= slots) throw Error('Too many joints on ' + id);
  const bounds = new T.Box3().setFromObject(root, true);
  const size = bounds.getSize(new T.Vector3());
  const length = targetLength ?? size.z;
  const centre = bounds.getCenter(new T.Vector3());
  // Keep the spine on axis unless an extended launch would put the centre
  // outside the permitted 15% of the bind-pose beam. Leave 1% for quantization.
  if (centerline) centre.x -= T.MathUtils.clamp(centre.x, -0.14 * size.x, 0.14 * size.x);
  // The Freehold Ace has broad canting vanes. Tuck the outriggers in to keep the
  // full at-rest craft inside the class's 1.15 length-to-beam envelope.
  const normalize = new T.Matrix4()
    .makeScale(2 / Math.max(size.z, size.x * 1.16), 2 / size.z, 2 / size.z)
    .multiply(new T.Matrix4().makeTranslation(...centre.negate().toArray()));
  function slot(o) {
    while (o && !o.userData.joint) o = o.parent;
    return o?.userData.joint.slot ?? 0;
  }
  const rig = joints.map((obj) => {
    const { name, phase } = obj.userData.joint;
    return {
      name,
      phase,
      ...(obj.userData.joint.motion && { motion: obj.userData.joint.motion }),
      position: obj.position.toArray(),
      parent: slot(obj.parent),
      base: normalize.clone().multiply(obj.parent.matrixWorld).toArray(),
    };
  });
  const pieces = [],
    nozzles = new T.Box3(),
    sockets = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry,
      m = o.material,
      joint = slot(o);
    const transform = normalize.clone().multiply(o.matrixWorld);
    g.computeBoundingBox();
    const dims = g.boundingBox
      .getSize(new T.Vector3())
      .multiply(new T.Vector3().setFromMatrixScale(transform))
      .toArray()
      .sort((a, b) => b - a);
    const surface = m.transparent || m.name === 'optic' ? 2 : m.emissive.getHex() ? 1 : 0;
    if (m.name === 'engine') {
      const disk = g.boundingBox.clone().applyMatrix4(transform);
      if (disk.min.z > (minDriveZ ?? (splitEngines ? 0.8 : 0.72))) {
        nozzles.union(disk);
        if (splitEngines) {
          const position = disk
            .getCenter(new T.Vector3())
            .multiplyScalar(length / 2)
            .toArray();
          const radius = (disk.getSize(new T.Vector3()).y * length) / 4;
          const direction = new T.Vector3(0, 0, 1).transformDirection(transform).toArray();
          sockets.push({ position, scale: [radius, radius, radius], joint, direction });
          o.userData.structural = true;
        }
      }
    }
    const weight = dims[0] * (dims[1] + 0.1 * dims[0]);
    // Inherit a group's cutoff so an entire fitting goes away with its backing.
    // Reserve mounts only at tiers where scoring alone would discard them.
    let structuralFrom = Infinity,
      maxLod = Infinity;
    for (let up = o; up; up = up.parent) {
      const data = up.userData;
      structuralFrom = Math.min(structuralFrom, data.structural ? 0 : data.structuralFrom ?? Infinity);
      maxLod = Math.min(maxLod, data.closeOnly ? 0 : data.maxLod ?? Infinity);
    }
    const structural = structuralFrom === 0; // Also consumed by custom part selectors.
    pieces.push({ g, m, joint, transform, dims, surface, weight, structural, structuralFrom, maxLod });
  });
  if (nozzles.isEmpty()) throw Error('Missing aft drive faces on ' + id);
  const socket = nozzles
    .getCenter(new T.Vector3())
    .multiplyScalar(length / 2)
    .toArray();
  return { id, length, pieces, rig, socket, sockets };
}

// Retessellate the original solid instead of collapsing across plate seams.
// Small curved pieces have lower radial resolution even in the close model.
function geometry({ g, dims }, lod) {
  const level = Math.min(3, lod + (dims[0] < 0.028 ? 1 : 0));
  if (g.userData.retessellate) return g.userData.retessellate(lod, dims);
  const p = g.parameters;
  switch (g.type) {
    case 'BoxGeometry': {
      if (g.index || (!lod && (g.userData.keepBevel || (dims[1] > 0.08 && dims[2] > 0.015)))) return g;
      return new T.BoxGeometry(...g.boundingBox.getSize(new T.Vector3()).toArray());
    }
    case 'CylinderGeometry': {
      const n = Math.min(p.radialSegments, [12, 8, 6, 4][level]);
      const body = new T.CylinderGeometry(
        p.radiusTop,
        p.radiusBottom,
        p.height,
        n,
        1,
        p.openEnded,
        p.thetaStart,
        p.thetaLength,
      );
      if (g.axis === 'z') body.rotateX(Math.PI / 2);
      if (g.axis === 'x') body.rotateZ(-Math.PI / 2);
      return body;
    }
    case 'TorusGeometry': {
      const n = Math.max(5, Math.ceil(([24, 16, 10, 8][level] * p.arc) / (2 * Math.PI)));
      const ring = new T.TorusGeometry(p.radius, p.tube, level ? 3 : 5, n, p.arc);
      if (g.axis === 'x') ring.rotateY(Math.PI / 2);
      if (g.axis === 'y') ring.rotateX(-Math.PI / 2);
      return ring;
    }
    case 'TubeGeometry':
      return new T.TubeGeometry(
        p.path,
        Math.max(3, Math.floor(p.tubularSegments / (level + 2))),
        p.radius,
        level ? 3 : 5,
      );
    case 'SphereGeometry':
      return level > 1
        ? new T.IcosahedronGeometry(1)
        : new T.SphereGeometry(1, level ? 7 : 10, level ? 4 : 6);
    case 'IcosahedronGeometry':
      return new T.OctahedronGeometry(g.parameters.radius);
    default:
      return g;
  }
}

function select({ id, pieces }, lod) {
  const options = pieces
    .filter((p) => lod <= p.maxLod)
    .map((part) => {
      // The freighter has thousands of separate solids. Spend its triangle
      // budget on the town and cargo bays before rounding small fittings.
      const dense = id === 'freighter' && part.g.type !== 'BufferGeometry';
      const quality = dense && part.dims[0] < 0.17 ? Math.max(2, lod) : lod;
      const geo = geometry(part, quality);
      const cost = (geo.index || geo.attributes.position).count / 3;
      let score = part.weight / Math.sqrt(cost);
      if (part.joint) score *= 2;
      if (part.surface === 1) score *= 8;
      if (part.surface === 2) score *= part.m.transparent ? 100 : 6;
      if (part.m.name === 'Hallmark') score *= 20;
      if (part.g.type === 'ShapeGeometry') score *= lod ? 0 : 1000;
      return { ...part, geo, cost, score, structural: lod >= part.structuralFrom };
    });
  options.sort((a, b) => b.score - a.score);
  let left = limits[lod];
  const slots = new Set();
  const keep = new Set();
  // Preserve each functional mechanism even at the coarsest level.
  for (const option of options) {
    if (!option.structural && (!option.joint || slots.has(option.joint))) continue;
    slots.add(option.joint);
    keep.add(option);
    left -= option.cost;
  }
  for (const option of options) {
    if (keep.has(option) || !option.score || option.cost > left) continue;
    keep.add(option);
    left -= option.cost;
  }
  if (left < 0) throw Error('Joint budget exceeded');
  return [...keep];
}

function collect(parts) {
  const out = { indices: [], pos: [], normal: [], uv: [], color: [], rig: [] };
  const v = new T.Vector3(),
    n = new T.Vector3();
  for (const { geo, m, transform, joint, surface } of parts) {
    const dir = new T.Matrix3().getNormalMatrix(transform);
    const { position, normal, uv, color } = geo.attributes;
    const shade = m.color.toArray().map(byte);
    const values = [
      joint,
      byte(m.metalness),
      byte(m.roughness),
      surface === 1 || m.name === 'optic' ? byte(m.emissiveIntensity / 5) : 0,
    ];
    const unique = new Map();
    const remap = [];
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(transform);
      n.fromBufferAttribute(normal, i).applyNormalMatrix(dir);
      if (n.lengthSq() < 0.1) n.set(0, 1, 0);
      // A squared-off bevel can cross the original bound by a fraction of a millimetre.
      // Clamp before packing to avoid a signed overflow across the length of the hull.
      const pos = v.toArray().map((x) => Math.round(T.MathUtils.clamp(x, -1, 1) * 32767));
      const norm = n.toArray().map((x) => Math.round(x * 127));
      const st = [clamp(uv?.getX(i) || 0), clamp(uv?.getY(i) || 0)].map((x) => Math.round(x * 65535));
      // Imported Blender paint varies per corner, including at panel seams.
      const pigment = m.vertexColors && color
        ? [byte(color.getX(i)), byte(color.getY(i)), byte(color.getZ(i))]
        : shade;
      const key = [...pos, ...norm, ...st, ...pigment].join(',');
      if (!unique.has(key)) {
        unique.set(key, out.pos.length / 3);
        out.pos.push(...pos);
        out.normal.push(...norm);
        out.uv.push(...st);
        out.color.push(...pigment);
        out.rig.push(...values);
      }
      remap.push(unique.get(key));
    }
    for (let i = 0; i < (geo.index || position).count; i++) out.indices.push(remap[geo.index?.getX(i) ?? i]);
  }
  return out;
}

function buildDocument(model, parts, source, title) {
  const doc = new Document(),
    buffer = doc.createBuffer(),
    scale = model.length / 2;
  const scene = doc.createScene(title);
  doc.getRoot().setDefaultScene(scene);
  const root = doc.createNode('RIMWARD_SHIP_ROOT').setExtras({ rig: model.rig });
  scene.addChild(root);
  if (!source) {
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    doc.createExtension(EXTMeshoptCompression).setRequired(true);
  }
  function attr(type, array, normalized = false) {
    if (!array.length || !array.every(Number.isFinite)) throw Error('Invalid ' + type);
    return doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized);
  }
  for (const [index, name] of ['RIMWARD_HULL', 'RIMWARD_EMISSIVE', 'RIMWARD_GLASS'].entries()) {
    const data = collect(parts.filter((p) => p.surface === index));
    const mat = doc
      .createMaterial(name)
      .setRoughnessFactor(0.48)
      .setMetallicFactor(0.29)
      .setDoubleSided(true);
    if (index === 2) mat.setAlphaMode('BLEND').setBaseColorFactor([1, 1, 1, 0.35]);
    const indices = data.pos.length / 3 >= 65536 ? Uint32Array : Uint16Array;
    const prim = doc
      .createPrimitive()
      .setMaterial(mat)
      .setIndices(attr('SCALAR', new indices(data.indices)))
      .setAttribute('COLOR_0', attr('VEC3', new Uint8Array(data.color), true));
    if (source) {
      prim
        .setAttribute(
          'POSITION',
          attr(
            'VEC3',
            Float32Array.from(data.pos, (v) => v / 32767),
          ),
        )
        .setAttribute(
          'NORMAL',
          attr(
            'VEC3',
            Float32Array.from(data.normal, (v) => v / 127),
          ),
        )
        .setAttribute(
          'TEXCOORD_0',
          attr(
            'VEC2',
            Float32Array.from(data.uv, (v) => v / 65535),
          ),
        );
    } else {
      prim
        .setAttribute('POSITION', attr('VEC3', new Int16Array(data.pos), true))
        .setAttribute('NORMAL', attr('VEC3', new Int8Array(data.normal), true))
        .setAttribute('TEXCOORD_0', attr('VEC2', new Uint16Array(data.uv), true))
        .setAttribute('_RIG', attr('VEC4', new Uint8Array(data.rig), true));
    }
    root.addChild(
      doc.createNode(name).setScale([scale, scale, scale]).setMesh(doc.createMesh(name).addPrimitive(prim)),
    );
  }
  const radius = model.length * 0.011;
  const [primary, ...sockets] = model.sockets;
  const engine = doc.createNode('RIMWARD_ENGINE_GLOW');
  if (primary) {
    engine
      .setScale(primary.scale)
      .setTranslation(primary.position)
      .setExtras({ joint: primary.joint, direction: primary.direction, sockets });
  } else {
    engine.setScale([radius, radius, radius]).setTranslation(model.socket);
  }
  root.addChild(engine);
  return doc;
}

export async function buildRiggedShips(config) {
  const { faction, title, ships } = config;
  const output = fileURLToPath(new URL(`../public/assets/ships/${faction}/`, import.meta.url));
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
    const model = prepare(key, config);
    if (!values.check) await mkdir(join(output, key), { recursive: true });
    for (let lod = 0; lod < (key === 'freighter' ? 4 : 3); lod++) {
      const parts = (config.selectParts ?? select)(model, lod, limits[lod]);
      if (!lod && sourceDir)
        await io.write(join(sourceDir, key + '.glb'), buildDocument(model, parts, true, title));
      const bytes = await io.writeBinary(buildDocument(model, parts, false, title));
      const path = join(output, key, 'lod' + lod + '.glb');
      if (values.check) {
        if (!(await readFile(path)).equals(bytes)) throw Error('Rebuild required for ' + path);
      } else {
        await writeFile(path, bytes);
      }
      console.log(
        key,
        'lod' + lod,
        parts.length,
        '/',
        model.pieces.length,
        'parts,',
        parts.reduce((n, p) => n + p.cost, 0),
        'triangles,',
        bytes.length,
        'bytes',
      );
    }
  }
}
