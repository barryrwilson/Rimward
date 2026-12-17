// Bake the compact-receiver studies from export-hollow.py into the common
// three-surface mechanical fleet format. Blender +Y is the flight nose (-Z).
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { CLASS_RENDER_SCALE } from '../src/game/ship-scale.js';
import { poseJoint, HOLLOW_JOINT_SLOTS } from '../src/game/hollow-motion.js';
import { buildRiggedShips } from './build-rigged-ships.mjs';
import { selectParts } from './ship_builders/independent/detail.js';

function build(key) {
  const file = new URL('../out/hollow/' + key + '.json', import.meta.url);
  const { parts, materials, pivots, motion } = JSON.parse(readFileSync(file, 'utf8'));
  const root = new T.Group();
  const joints = new Map();
  for (const [parent, move] of Object.entries(motion)) {
    const axis = move.axis.findIndex(v => Math.abs(v) > .999);
    if (axis < 0 || !move.range_deg || !move.cycle_frames) throw Error('Invalid bearing ' + parent);
    const group = new T.Group();
    group.position.fromArray(pivots[parent]);
    group.userData.joint = {
      name: move.mechanism.replace(/\s+/g, ' '),
      motion: {
        axis: 'xyz'[axis],
        radians: Math.sign(move.axis[axis]) * T.MathUtils.degToRad(move.range_deg),
        period: move.cycle_frames / 24,
      },
    };
    joints.set(parent, group);
    root.add(group);
  }
  for (const part of parts) {
    const g = new T.BufferGeometry();
    for (const attr of ['position', 'normal', 'color']) {
      g.setAttribute(attr, new T.Float32BufferAttribute(part[attr], 3));
    }
    g.setIndex(part.index);
    g.computeBoundingBox();
    g.name = part.name;
    const { name, color, metalness, roughness, emissive } = materials[part.material];
    // The innermost closed disk of each baffled drive becomes the live core.
    // Keep the surrounding cold shroud and dim standby ring unmodified.
    const engine = /^Baffled exhaust\.0(03|07|11|15)$|^Control core/.test(part.name);
    if (engine) {
      const core = g.attributes.color;
      for (let i = 0; i < core.count; i++) core.setXYZ(i, .11, .24, .27);
    }
    const finish = new T.MeshStandardMaterial({
      name: engine ? 'engine' : name,
      metalness, roughness, vertexColors: true, transparent: name.endsWith('Glass'),
      emissive: engine ? new T.Color(.11, .24, .27) : new T.Color(...emissive),
      emissiveIntensity: engine ? .75 : Math.max(...emissive) / Math.max(.001, ...color),
    });
    // Keep every dish backbone and at least one aft lip at distance.
    // Lower tiers shed small studs before the dark viewport or folded fins.
    if (/^(Cold throat\.001$|Refractory lip$|Clear mask point$|Blinder column$|Berthing shroud\.002$|Nose shutter$)/.test(part.name))
      g.userData.priority = 60;
    if (/^(Listening ear$|Blade saddle|Ear \/ pressed parabolic petal)/.test(part.name))
      g.userData.priority = 10;
    if (/^(Night shelter|Lantern \/ shutter canopy)/.test(part.name) && finish.transparent)
      g.userData.priority = 50;
    if (/^(Polar spar|Silver trunk|Azimuth bearing|Cold throat|Graphitic low-glare nozzle|Refractory lip)/.test(part.name))
      g.userData.priority ??= 6;
    if (/^(Outrigger|Tension strut|Pole \/ retaining|Ear \/ swivel|Root \/ recessed|Thermal|Listening pivot|Triangulating stay|Dorsal saddle|Wake ear|Acoustic edge)/.test(part.name))
      g.userData.priority ??= 3;
    // Reserve close-range triangles for receivers and vents by simplifying
    // the repeated plating courses and thin seams on the denser hulls.
    if (['cutter', 'frigate', 'freighter'].includes(key))
      g.userData.fineDetail = /seam|seal|ceramic|jacket|clamp|cinch|shell|channel|shutter|chime|blade|flared hem/i.test(part.name);
    const mesh = new T.Mesh(g, finish);
    const parent = part.parent ? joints.get(part.parent) : root;
    if (!parent) throw Error('Unknown mounting point ' + part.parent);
    mesh.position.sub(parent.position);
    parent.add(mesh);
  }
  return root;
}

await MeshoptSimplifier.ready;
await buildRiggedShips({
  faction: 'hollow',
  title: 'Hollow Reach',
  slots: HOLLOW_JOINT_SLOTS,
  poseJoint,
  splitEngines: true,
  // Thin decorative vault bands lose their middle segments at long
  // distance. Drop each entire fitting before decimation at those tiers.
  selectParts(model, lod, limit) {
    const pieces = model.pieces.filter(p => lod < 2 || !/^(Mill chime|Bladder \/ seam)/.test(p.g.name));
    return selectParts({ ...model, pieces }, lod, limit);
  },
  // Keep the previous class lengths. The Freighter scene is already at
  // flight scale, whereas its GLBs are scaled down once by the runtime.
  ships: {
    light: [build, 7.04230],
    ace: [build, 7.54595],
    cutter: [build, 11.06382],
    heavy: [build, 17.54303],
    frigate: [build, 32.61461],
    freighter: [build, 47.44911 / CLASS_RENDER_SCALE.freighter],
  },
});
