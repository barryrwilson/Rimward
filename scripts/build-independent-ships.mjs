// Bake the six Old Yard Blender scenes exported by export-independent.py.
// The preview is in working units. Scale the whole assembly, including
// pivots, to the previous flight length through the shared packer.
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { CLASS_RENDER_SCALE } from '../src/game/ship-scale.js';
import { poseJoint, INDEPENDENT_JOINT_SLOTS } from '../src/game/independent-motion.js';
import { buildRiggedShips } from './build-rigged-ships.mjs';
import { selectParts } from './ship_builders/independent/detail.js';

function mount(root, nodes, name, pivot, pattern) {
  const joint = new T.Group();
  joint.userData.joint = { name };
  joint.position.copy(pivot);
  root.add(joint);
  for (const mesh of nodes) {
    if (!pattern(mesh)) continue;
    joint.add(mesh);
    mesh.position.sub(pivot);
  }
  if (!joint.children.length) throw Error('Missing hardware for ' + name);
}

// Fit the articulation to the actual pins in the source. The rig always
// starts with zero rotation, including on the first reduced-motion frame.
function rig(key, root, nodes, pivots) {
  const center = (name) => nodes.find(m => m.name === name).geometry.boundingBox.getCenter(new T.Vector3());
  const sides = ['Port', 'Starboard'];
  switch (key) {
    case 'light':
      mount(root, nodes, 'Survey dish', center('Elevation pivot.001'),
        m => /^(Reflector|Capture ring|Dish stiffener|Seam strip|RF feed|Tripod|Receiver bolt)/.test(m.name));
      break;
    case 'ace':
      for (const [i, side] of sides.entries()) {
        mount(root, nodes, side + ' impeller', center(i ? 'Thrust bearing.001' : 'Thrust bearing'),
          m => m.groupName.includes(side) && /^(Inducer vane|Hub collar|Hub seal|Bullet fairing)/.test(m.name));
      }
      break;
    case 'cutter':
      for (const [parent, xyz] of Object.entries(pivots)) {
        const side = xyz[0] < 0 ? 'Port' : 'Starboard';
        mount(root, nodes, side + ' jaw', new T.Vector3(...xyz), m => m.blenderParent === parent);
      }
      mount(root, nodes, 'Tow drum', center('Spindle'), m => /^(Spindle|Spool rim|Wound tow cable)/.test(m.name));
      break;
    case 'heavy':
      for (const [i, side] of sides.entries()) {
        const hinge = center(i ? 'Radiator hinge.002' : 'Radiator hinge');
        hinge.x += (i ? 1 : -1) * .14;
        hinge.y = center('Cooler / steel').y;
        mount(root, nodes, side + ' shutter', hinge, m =>
          m.name.startsWith('Cooler /') && (i ? m.geometry.boundingBox.min.x > 4 : m.geometry.boundingBox.max.x < -4));
      }
      break;
    case 'frigate':
      mount(root, nodes, 'Scanner', center('Radar bearing'), m => /^Radar (blade|grille)/.test(m.name));
      break;
    case 'freighter':
      mount(root, nodes, 'Crane', center('Slew hub'), m =>
        /^(Slew hub|Portal strut|Lightening recess|Raising ram|Hydraulic piston|Crane chord|Laced jib|Tip brace|Head drum|Shaft cup|Jib tie|Ballast|Trolley chassis|Hoist|Lifting line|Hook|Swivel|Work flood|Moving hazard)/.test(m.name));
      break;
  }
}

function build(key) {
  const file = new URL('../out/independent/' + key + '.json', import.meta.url);
  const { parts, materials, pivots } = JSON.parse(readFileSync(file, 'utf8'));
  const root = new T.Group();
  const nodes = parts.map(part => {
    const g = new T.BufferGeometry();
    for (const attr of ['position', 'normal', 'color', 'uv']) {
      g.setAttribute(attr, new T.Float32BufferAttribute(part[attr], attr === 'uv' ? 2 : 3));
    }
    g.setIndex(part.index);
    g.computeBoundingBox();
    g.name = part.name;
    const { name, color, metalness, roughness, emissive } = materials[part.material];
    // The still renders have a standby ring surrounding a dark central
    // cap. Put the powered core and in-flight flare on that exposed cap.
    const powered = /^Drive\s+·\s+rubber\.00[135]$|^Thermal core/.test(part.name);
    const engine = powered || part.name.startsWith('Drive • amber');
    const glass = name.endsWith('Glass');
    if (powered) {
      const face = g.attributes.color;
      for (let i = 0; i < face.count; i++) face.setXYZ(i, .19, .36, .42);
    }
    const finish = new T.MeshStandardMaterial({
      name: engine ? 'engine' : name,
      metalness, roughness, vertexColors: true, transparent: glass,
      emissive: powered ? new T.Color(.19, .36, .42) : new T.Color(...emissive),
      emissiveIntensity: powered ? .8 : Math.max(...emissive) / Math.max(.001, ...color),
    });
    const mesh = new T.Mesh(g, finish);
    mesh.name = part.name;
    mesh.groupName = part.group;
    mesh.blenderParent = part.parent;
    root.add(mesh);
    return mesh;
  });
  rig(key, root, nodes, pivots);
  return root;
}

await MeshoptSimplifier.ready;
await buildRiggedShips({
  faction: 'independent',
  title: 'Independent',
  slots: INDEPENDENT_JOINT_SLOTS,
  poseJoint,
  splitEngines: true,
  minDriveZ: .75, // the Heavy tractor's outboard bells sit forward of its central drive
  selectParts,
  ships: {
    light: [build, 6.93645],
    ace: [build, 7.42595],
    cutter: [build, 11.04935],
    heavy: [build, 17.17329],
    frigate: [build, 32.36090],
    freighter: [build, 47.52548 / CLASS_RENDER_SCALE.freighter],
  },
});
