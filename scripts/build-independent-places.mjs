// Pack the approved Blender meshes from scripts/export-independent.py into
// the same rigid, single-weight channels consumed by rigged-places.js.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRMeshQuantization, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const { values } = parseArgs({ options: { check: { type: 'boolean' } } });
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

// Turn the review camera side (+Y in Blender, -Z after export) toward
// approaching ships (+Z). All sensors and gears share the mesh bind frame.
// The yard rises 1.65 u to clear the -18 u keel limit. A 1% enlargement
// keeps even the inside edges of the gate shutter shoes outside the bore.
const specs = {
  station: { path: 'stations/independent/yard', joints: { Centrifuge: [0,0,0] } },
  gate: { path: 'gates/independent/track', joints: { Carriage: [0,0,0] } },
  wreck: { joints: { Debris: [0,0,0] } },
  beacon: { joints: { PortDish: [3.36,9,0], StarboardDish: [-3.36,9,0] } },
  monument: { joints: {} },
  anomaly: { joints: { Crystal: [0,0,0], FieldLines: [0,0,0] } },
};

function mechanism(kind, { name, group, position }, inner) {
  switch (kind) {
    case 'station':
      // Fixed spokes meet the bearing at its inner wall. Move the later
      // repair plates, roof hatches and the Quay's outer ribs with the ring.
      if ((/centrifuge/i.test(group) && inner > 13)
        || (group.startsWith('07') && name.startsWith('Service deck') && inner > 16 && position[1] < -3)) {
        return 'Centrifuge';
      }
      break;
    case 'gate':
      if (group.startsWith('01') && /^(Shutter face|Race splice)/.test(name)) return 'Carriage';
      break;
    case 'wreck':
      if (group.includes('drifting deckplate')) return 'Debris';
      break;
    case 'beacon':
      if (/^(Receiver |Feed arm|Mount|Reflector rim|Dish fastener)/.test(name)) {
        return position[0] < 0 ? 'PortDish' : 'StarboardDish';
      }
      break;
    case 'anomaly':
      if (group.includes('crystalline field')) return name.startsWith('Field line') ? 'FieldLines' : 'Crystal';
      break;
  }
}

function describe(kind, part, material) {
  const low = [Infinity,Infinity,Infinity], high = [-Infinity,-Infinity,-Infinity];
  let inner = Infinity;
  for (let i = 0; i < part.position.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      low[j] = Math.min(low[j], part.position[i+j]);
      high[j] = Math.max(high[j], part.position[i+j]);
    }
    inner = Math.min(inner, Math.hypot(part.position[i],part.position[i+2]));
  }
  const sizes = high.map((v,i) => v - low[i]).sort((a,b) => b-a);
  const joint = mechanism(kind, part, inner);
  const channel = Math.max(...material.emissive) >= .1 ? 'light' : 'paint';
  return { part, joint, channel, sizes };
}

function indicesFor({ part, joint, channel, sizes }, far) {
  const [span, width] = sizes;
  // Whole-piece culling avoids collapsing a fastener to one floating face.
  // Keep every shutter and line at both distances, especially the thin
  // aperture races whose projected edges determine passage clearance.
  const aperture = part.group.includes('Reclaimed Guild track');
  const field = joint === 'Crystal' || joint === 'FieldLines';
  const support = /^(Collar |Mount|Feed arm|Receiver horn|Lamp guard|Gasket|VHF|Finial)/.test(part.name);
  if (channel === 'paint' && !aperture && !field && !support && joint !== 'Debris') {
    if (span < (far ? 2.2 : .28)) return null;
    if (far && span < 4 && width < 1.2 && !joint) return null;
  }
  const source = new Uint32Array(part.index);
  if (source.length <= 36 || ((aperture || field) && !far) || joint === 'FieldLines') return source;
  const ratio = far ? .18 : span <= 1 ? .35 : span <= 3 ? .58 : span < 6 ? .85 : 1;
  if (ratio === 1) return source;
  const count = 3 * Math.max(12, Math.ceil(source.length * ratio / 3));
  // Weighted normals keep the two sides of a crease distinct in the far
  // mesh, instead of spreading a highlight across an entire sheet.
  const [reduced] = MeshoptSimplifier.simplifyWithAttributes(source, new Float32Array(part.position), 3,
    new Float32Array(part.normal), 3, [.03,.03,.03], null,
    count, aperture ? .001 : far ? .04 : .014, ['Permissive']);
  return reduced;
}

function collect(kind, pieces, far) {
  const batches = new Map();
  const joints = Object.keys(specs[kind].joints);
  const scale = kind === 'gate' ? 1.01 : 1;
  const range = kind === 'gate' || kind === 'station' ? 64 : 32;
  for (const piece of pieces) {
    const indices = indicesFor(piece, far);
    if (!indices?.length) continue;
    const { part, channel, joint } = piece;
    const key = (joint ? 'rigged-' : 'still-') + channel;
    if (!batches.has(key)) batches.set(key, {
      channel, range, index: [], position: [], normal: [], color: [], uv: [], rig: [],
    });
    const b = batches.get(key);
    const remap = new Map();
    for (const i of indices) {
      if (!remap.has(i)) {
        remap.set(i, b.position.length / 3);
        for (let j = 0; j < 3; j++) {
          const k = i*3+j, sign = j === 1 ? 1 : -1;
          const value = sign * scale * part.position[k] + (kind === 'station' && j === 1 ? 1.65 : 0);
          if (Math.abs(value) >= range) throw Error(kind + ' outside quantization range');
          b.position.push(Math.round(value * 32767 / range));
          b.normal.push(Math.round(sign * part.normal[k] * 127));
          b.color.push(Math.round(Math.min(1, part.color[k]) * 255));
        }
        b.uv.push(Math.round(part.uv[i*2] * 65535), Math.round(part.uv[i*2+1] * 65535));
        if (joint) b.rig.push(joints.indexOf(joint), 0, 0, 0);
      }
      b.index.push(remap.get(i));
    }
  }
  return batches;
}

function documentFor(kind, { parts, materials }) {
  const doc = new Document(), buffer = doc.createBuffer();
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const scene = doc.createScene(kind);
  doc.getRoot().setDefaultScene(scene);
  const attr = (type, data, normalized = true) => doc.createAccessor()
    .setType(type).setArray(data).setNormalized(normalized).setBuffer(buffer);
  const pieces = parts.map(p => describe(kind, p, materials[p.material]));
  for (const tier of ['near', 'far']) {
    let triangles = 0;
    const root = doc.createNode(tier).setExtras({ joints: specs[kind].joints });
    scene.addChild(root);
    for (const [name, b] of collect(kind, pieces, tier === 'far')) {
      const Idx = b.position.length / 3 >= 65536 ? Uint32Array : Uint16Array;
      const p = doc.createPrimitive()
        .setIndices(attr('SCALAR', new Idx(b.index), false))
        .setAttribute('POSITION', attr('VEC3', new Int16Array(b.position)))
        .setAttribute('NORMAL', attr('VEC3', new Int8Array(b.normal)))
        .setAttribute('COLOR_0', attr('VEC3', new Uint8Array(b.color)))
        .setAttribute('TEXCOORD_0', attr('VEC2', new Uint16Array(b.uv)));
      if (b.rig.length) p.setAttribute('_RIG', attr('VEC4', new Uint8Array(b.rig), false));
      root.addChild(doc.createNode(tier + '-' + name)
        .setScale([b.range, b.range, b.range])
        .setExtras({ channel: b.channel })
        .setMesh(doc.createMesh(name).addPrimitive(p)));
      triangles += b.index.length / 3;
    }
    console.log(kind, tier, triangles, 'triangles');
  }
  return doc;
}

for (const [kind, spec] of Object.entries(specs)) {
  const source = new URL('../out/independent/' + kind + '.json', import.meta.url);
  const path = spec.path ?? 'landmarks/independent/' + kind;
  const output = new URL('../public/assets/' + path + '.glb', import.meta.url);
  const bytes = await io.writeBinary(documentFor(kind, JSON.parse(await readFile(source, 'utf8'))));
  if (values.check) {
    if (!(await readFile(output)).equals(bytes)) throw Error('Rebuild needed for ' + output);
  } else {
    await mkdir(new URL('.', output), { recursive: true });
    await writeFile(output, bytes);
  }
  console.log(path, bytes.byteLength, 'bytes');
}
