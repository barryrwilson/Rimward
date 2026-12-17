// Use the same two-tier rigid GLB convention as Independent. The authored
// Blender pivots also specify travel, so no name-based moving-part guesses.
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

const specs = {
  station: { path: 'stations/hollow/array', joint: 'ListeningRing' },
  gate: { path: 'gates/hollow/track', joint: 'Baffles' },
  wreck: {},
  beacon: { joint: 'Receiver' },
  monument: {},
  anomaly: { joint: 'Stones' },
};

// The review side is Blender +Y (exported as -Z), so turn the complete
// assembly, its pivot and axis toward approaching ships. A 3.2% increase
// puts the inner edge of the baffles just outside the 30-unit bore.
const face = (xyz, scale = 1) => xyz.map((v, i) => v * (i === 1 ? scale : -scale));

function distant(part, channel, kind) {
  const source = new Uint32Array(part.index);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < part.position.length; ++i) {
    min[i%3] = Math.min(min[i%3], part.position[i]);
    max[i%3] = Math.max(max[i%3], part.position[i]);
  }
  const [span, width] = max.map((v,i) => v - min[i]).sort((a,b) => b-a);
  const keep = channel !== 'paint' || /^(Aerial|Collector |Mainstay|Mast |Spire |Forged anchor|Raker |Feed |Polar |Truss |Chord |Slit |Root )/.test(part.name);
  if (!keep && (span < 1.55 || (span < 3 && width < .82))) return null;
  if (source.length <= 36) return source;
  // Do not collapse faces across the aperture or move the leading edge
  // of a baffle inside the protected swept volume.
  const lip = kind === 'gate' && !!part.parent;
  const [reduced] = MeshoptSimplifier.simplifyWithAttributes(source, new Float32Array(part.position), 3,
    new Float32Array(part.normal), 3, [.02,.02,.02], null,
    Math.max(36, Math.round(source.length * .16 / 3) * 3), lip ? .001 : .055, ['Permissive']);
  return reduced;
}

function batchesFor({ parts, materials }, kind, scale, far) {
  const batches = new Map();
  for (const part of parts) {
    const mat = materials[part.material];
    const channel = mat.name.endsWith('Event') ? 'field' : Math.max(...mat.emissive) >= .1 ? 'light' : 'paint';
    const indices = far ? distant(part, channel, kind) : part.index;
    if (!indices?.length) continue;
    const key = (part.parent ? 'rigged-' : 'still-') + channel;
    if (!batches.has(key)) batches.set(key, { channel, index: [], position: [], normal: [], color: [], rig: [] });
    const b = batches.get(key);
    const start = b.position.length / 3;
    const remap = new Map();
    for (const i of indices) {
      if (!remap.has(i)) {
        remap.set(i, b.position.length / 3);
        for (let j = 0; j < 3; j++) {
          const k = i*3+j, sign = j === 1 ? 1 : -1;
          const value = sign * scale * part.position[k];
          if (Math.abs(value) >= 64) throw Error(kind + ' outside quantization range');
          b.position.push(Math.round(value * 32767 / 64));
          b.normal.push(Math.round(sign * part.normal[k] * 127));
          b.color.push(Math.round(Math.min(1, part.color[k]) * 255));
        }
        if (part.parent) b.rig.push(0,0,0,0);
      }
      b.index.push(remap.get(i));
    }
    if (kind === 'station' && part.name.startsWith('Aerial')) {
      b.fittings ??= {};
      (b.fittings.aerials ??= []).push([start, b.position.length / 3]);
    }
  }
  return batches;
}

function documentFor(kind, data) {
  const doc = new Document(), buffer = doc.createBuffer();
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const scene = doc.createScene(kind);
  doc.getRoot().setDefaultScene(scene);
  const attr = (type, data, normalized = true) => doc.createAccessor()
    .setType(type).setArray(data).setNormalized(normalized).setBuffer(buffer);
  const { joint } = specs[kind];
  const scale = kind === 'gate' ? 1.032 : 1;
  const [pivot, ...extra] = Object.keys(data.motion);
  if (extra.length || !!joint !== !!pivot || data.parts.some(p => p.parent && p.parent !== pivot)) {
    throw Error('Unexpected rig in ' + kind);
  }
  const drive = data.motion[pivot];
  const joints = joint ? { [joint]: face(data.pivots[pivot], scale) } : {};
  const movement = drive && { axis: face(drive.axis), frames: drive.cycle_frames,
    degrees: drive.range_deg, speed: drive.velocity_rad_per_s };
  for (const tier of ['near', 'far']) {
    let triangles = 0;
    const root = doc.createNode(tier).setExtras({ joints, movement });
    scene.addChild(root);
    for (const [name, b] of batchesFor(data, kind, scale, tier === 'far')) {
      const Idx = b.position.length / 3 >= 65536 ? Uint32Array : Uint16Array;
      const p = doc.createPrimitive()
        .setIndices(attr('SCALAR', new Idx(b.index), false))
        .setAttribute('POSITION', attr('VEC3', new Int16Array(b.position)))
        .setAttribute('NORMAL', attr('VEC3', new Int8Array(b.normal)))
        .setAttribute('COLOR_0', attr('VEC3', new Uint8Array(b.color)));
      if (b.rig.length) p.setAttribute('_RIG', attr('VEC4', new Uint8Array(b.rig), false));
      root.addChild(doc.createNode(tier + '-' + name)
        .setScale([64,64,64])
        .setExtras({ channel: b.channel, fittings: b.fittings })
        .setMesh(doc.createMesh(name).addPrimitive(p)));
      triangles += b.index.length / 3;
      if (kind === 'station') console.log(tier, name, b.position.length / 3, b.index.length);
    }
    console.log(kind, tier, triangles, 'triangles');
  }
  return doc;
}

for (const [kind, spec] of Object.entries(specs)) {
  const source = new URL('../out/hollow/' + kind + '.json', import.meta.url);
  const path = spec.path ?? 'landmarks/hollow/' + kind;
  const output = new URL('../public/assets/' + path + '.glb', import.meta.url);
  const bytes = await io.writeBinary(documentFor(kind, JSON.parse(await readFile(source, 'utf8'))));
  if (values.check) {
    if (!(await readFile(output)).equals(bytes)) throw Error('Rebuild needed for ' + output);
  } else {
    await mkdir(new URL('.', output), { recursive: true });
    await writeFile(output, bytes);
  }
}
