import { Group } from 'three';
import { group, beam, cyl, box } from '../../sculpt-primitives.js';
import { m, keep, detail, tau, around, axle, block, shell, band, optic, mast, can } from './hardware.js';
import { transmitter } from './transmitter.js';

const sides = [-1, 1];

// Ribbed black radiators with a heat pipe through the root and ceramic
// leading edges. Width, count and angle vary with the reactor class.
function radiator(root, angle, z, r, span, depth, patch = false) {
  const f = around(root, angle, z);
  const x = r * .87 + span * .5;
  keep(block(f, m.carbon, x, 0, 0, span, .123, depth));
  block(f, m.silver, r, 0, 0, .36, .24, depth * .68);
  for (const side of sides) {
    block(f, m.alloy, x, 0, side * depth * .47, span, .16, depth * .072);
  }
  block(f, patch ? m.orange : m.ivory, x + span * .468, 0, 0, span * .082, .158, depth);
  for (let i = 0; i < 12; i++) {
    const z = depth * (i - 5.5) * .072;
    block(detail(f), i % 3 ? m.steel : m.silver, x, 0, z, span * .88, .142, depth * .018);
  }
  block(f, m.gold, x - span * .18, 0, 0, .044, .157, depth);
}

// Small replicas retain the instrument head, mismatched booms, stern
// reflector and blue nozzle. Only the parent has a running drive.
function daughter(root, x, z, r, scale) {
  const y = -r - .62 * scale;
  const rack = group(root, [x, y, z]);
  rack.scale.setScalar(scale);
  keep(block(rack, m.steel, 0, .57, -.09, .36, .82, .72));
  block(rack, m.orange, 0, .44, -.09, .43, .21, .49);
  keep(axle(rack, m.carbon, 0, .227, 1.42));
  axle(rack, m.ivory, -.429, .379, .529, 10);
  axle(rack, m.chalk, .1, .325, .403, 10);
  axle(rack, m.glow, -.698, .186, .059);
  for (const s of sides) {
    const len = s > 0 ? .43 : .62;
    block(rack, m.alloy, s * .256, 0, -.65 - len * .5, .041, .044, len);
    block(rack, m.orange, s * .333, 0, -.446, .094, .158, .25);
  }
  keep(shell(rack, m.sand, [[.29, .208], [.595, .628], [.663, .628], [.39, .202]], 12));
  axle(rack, m.glow, .729, .139, .064);
}

function ancientCore(root, z, radius) {
  const core = group(root, [.08, -.53 * radius, z]);
  core.scale.setScalar(radius);
  keep(axle(core, m.ink, 0, .62, 1.26, 9));
  const lens = group(core, [0, -.59, 0], [-Math.PI / 2, 0, 0]);
  optic(lens, .42);
  for (const s of sides) {
    block(core, m.steel, 0, -.558, .478 * s, 1.481, .155, .128);
    for (const x of sides) {
      block(core, m.silver, x * .662, -.092, .478 * s, .119, 1.124, .125);
      beam(core, m.alloy, [x * .675, .415, s * .478], [0, .715, s * .4], .082);
    }
    block(core, m.gold, .653 * s, -.552, 0, .057, .064, 1.03);
  }
}

// Two opposing sample collectors. The dark, open jaw and gold hinge
// remain visible in profile against the white instrument drums.
function collector(root, s) {
  const p = around(root, s > 0 ? 0 : Math.PI);
  const pivots = [[.91, 0, -.94], [2, 0, -1.67], [1.84, 0, -3.81]];
  for (let i = 0; i < 3; i++) {
    const [x, , z] = pivots[i];
    cyl(p, m.steel, pivots[i], .213, .384, 'y', 12);
    cyl(p, m.gold, pivots[i], .129, .415, 'y', 10);
    if (i > 0) {
      const [px, , pz] = pivots[i - 1];
      keep(beam(p, i === 2 ? m.ivory : m.orange, pivots[i - 1], pivots[i], .145));
      for (const side of sides) beam(p, m.carbon, [px, .153 * side, pz], [x, .153 * side, z], .046);
    }
  }
  for (const side of sides) {
    const tip = [1.84 + .18 * side, 0, -4.24];
    beam(p, m.alloy, pivots[2], tip, .083);
    beam(p, m.orange, tip, [1.84 + .069 * side, 0, -4.51], .069);
  }
}

function hopper(root, z, r) {
  for (const side of sides) {
    const p = around(root, side > 0 ? 0 : Math.PI, z);
    keep(box(p, m.steel, [r, 0, 0], [.86, 1.12, .47], .116));
    for (let i = 0; i < 3; i++) {
      block(p, i === 0 ? m.orange : m.ivory, r + .174, (i - 1) * .317, 0, .582, .278, .389);
      block(p, m.carbon, r + .457, (i - 1) * .317, 0, .071, .184, .29);
    }
  }
}

// Survey bearing, can pitch and reflector throat share one longitudinal
// datum. Units run from the longest antenna at -5 to the drive faces at +5.
function lineage({ radius: r, front, headDepth, booms, count, dish, engines, skip, armour }) {
  const root = new Group();
  keep(axle(root, m.ink, (front + 3.3) / 2, r * .54, 3.3 - front, 12));
  const head = group(root, [0, 0, front + headDepth / 2]);
  head.userData.joint = { name: 'Survey' };
  can(head, 0, r * 1.06, headDepth, 0, { head: true });
  const face = group(head, [0, 0, -.5 * headDepth]);
  optic(face, r * .733, true);
  for (let j = 0; j < booms; j++) {
    const a = .32 + tau * j / booms;
    mast(face, a, r * .891, (5 + front) * (1 - .55 * j / booms));
  }
  for (let i = 0; i < 10; i++) {
    const f = around(face, i * tau / 10);
    block(f, i === 4 ? m.orange : m.ivory, r * .869, 0, 0, r * .197, r * .38, .114);
    block(f, m.carbon, r * .866, 0, -.061, r * .122, r * .229, .061);
    block(detail(f), i % 3 === 1 ? m.glow : m.gold, r * .866, 0, -.089, r * .067, r * .107, .035);
  }
  const start = front + headDepth, pitch = (3.078 - start) / count;
  const at = i => start + pitch * (i - .5);
  for (let i = 1; i <= count; i++) {
    if (skip === i) {
      ancientCore(root, at(i), pitch * .83);
      continue;
    }
    const drift = i % 4;
    const width = r * [1, .955, 1.034, 1][drift];
    can(root, at(i), width, pitch * .914, i, { n: [10, 10, 11, 9][drift], armour });
    band(root, m.alloy, at(i) - pitch * .453, r * .82, pitch * .198, r * .36, 16);
  }
  transmitter(root, dish, engines);
  return { root, at };
}

export function daughterProbe() {
  const { root, at } = lineage({ radius: 1.37, front: -2.39, headDepth: 2.352, booms: 2, count: 1, dish: 2.58, engines: 1 });
  for (let i = 0; i < 4; i++) radiator(root, .18 + tau * i / 4, at(1), 1.29, 1.09, 1.18, i === 0);
  cyl(root, m.steel, [0, -1.302, at(1)], .501, .42, 'y', 12);
  cyl(root, m.gold, [0, -1.496, at(1)], .319, .15, 'y', 12);
  return root;
}

export function divergent() {
  const { root, at } = lineage({ radius: 1.03, front: -2.172, headDepth: 1.709, booms: 3, count: 2, dish: 1.998, engines: 2 });
  for (const s of sides) {
    const side = around(root, s > 0 ? 0 : Math.PI);
    const pod = group(side, [1.009, 0, at(2)]);
    axle(pod, m.steel, 0, .372, 1.788);
    axle(pod, m.ivory, 0, .43, 1.12);
    axle(pod, m.orange, .457, .457, .153);
    radiator(root, s * 1.316, at(1), .93, s === 1 ? 1.698 : .987, .94, s === 1);
  }
  return root;
}

export function contact() {
  const { root, at } = lineage({ radius: 1.056, front: -3.041, headDepth: 1.637, booms: 2, count: 3, dish: 2.574, engines: 2 });
  for (const s of sides) {
    collector(root, s);
    const port = group(root, [s * 1.006, 0, at(3)], [0, -s * Math.PI / 2, 0]);
    optic(port, .542);
    band(port, m.orange, -.119, .561, .154, .12);
  }
  daughter(root, 0, at(2), 1.02, .936);
  return root;
}

export function defender() {
  const { root, at } = lineage({ radius: 1.429, front: -3.13, headDepth: 1.51, booms: 3, count: 4, dish: 2.679, engines: 4, armour: true });
  for (let i = 0; i < 4; i++) radiator(root, i * tau / 4, at(4), 1.384, 1.418, .926, i % 2);
  for (const s of sides) {
    const f = around(root, s * Math.PI / 2);
    cyl(f, m.ink, [1.466, 0, at(1)], .529, .512, 'x', 10);
    box(f, m.sand, [1.806, 0, at(1)], [.5, .859, .973], .083);
    for (const j of sides) {
      const rail = group(f, [1.828, j * .207, at(1) - .576]);
      axle(rail, m.steel, 0, .163, 1.89);
      axle(rail, m.carbon, -.841, .195, .284);
      axle(rail, m.orange, -.688, .187, .112);
    }
  }
  hopper(root, at(2), 1.429);
  hopper(root, at(3), 1.429);
  return root;
}

export function archive() {
  const { root, at } = lineage({ radius: .901, front: -3.423, headDepth: 1.18, booms: 5, count: 7, dish: 2.536, engines: 4, skip: 4 });
  for (const side of sides) {
    radiator(root, side === 1 ? 0 : Math.PI, at(6), .892, 1.608, 1.656, side > 0);
    for (let i = 1; i <= 3; i++) radiator(root, side * .848 + Math.PI / 2, at(i), .879, .661, .344);
  }
  daughter(root, 0, at(1), .885, .59);
  daughter(root, 0, at(3), .885, .59);
  return root;
}

export function foundry() {
  const { root, at } = lineage({ radius: .768, front: -3.731, headDepth: .898, booms: 6, count: 11, dish: 2.409, engines: 6, skip: 7 });
  for (let i = 0; i < 4; i++) {
    radiator(root, i * tau / 4, at(10), .736, 1.727, 1.403, i % 2);
    const cradle = around(root, i % 2 ? -.527 : .527);
    daughter(cradle, 0, at(i + 1.36), .748, .50);
  }
  for (const i of [5, 6]) hopper(root, at(i), .753);
  for (const i of [2, 4, 8]) {
    for (const s of sides) {
      const iris = group(root, [s * .757, 0, at(i)], [0, -s * Math.PI / 2, 0]);
      optic(iris, .313);
      band(iris, m.orange, -.056, .329, .129);
    }
  }
  return root;
}
