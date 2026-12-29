import {
  m, hull, group, joint, block, plated, bridge, drive, hub, radiator, beam, pipe, box, ring, cyl,
  mark, turn, suffix, sides, keep, mast, lock, iris, thrustBlock,
} from './kit.js';
import { claw } from './claw.js';

// Account runner. The intercept dish sweeps from inside its two cheeks.
// An escrow drawer extends from a captured blue locker under the port rail.
export function runner() {
  const p = hull();
  plated(p, [
    [-4.14, 0.31, -0.02, -0.32], [-3.41, 0.56, 0.39, -0.43],
    [-2.06, 0.805, 0.61, -0.59], [-1.48, 0.848, 0.65, -0.62],
    [-0.11, 0.93, 0.71, -0.65], [1.5, 0.83, 0.65, -0.55],
    [2.16, 0.74, 0.57, -0.54],
  ], { bands: [2], pitch: 0.2, retainFittings: true });
  bridge(p, [0, 0.599, -0.91], 0.72);
  // Sight port and serrated hood on the front edge of the prow.
  box(p, m.black, [0, -0.169, -4.134], [0.47, 0.188, 0.058], 0);
  for (let i = -2; i <= 2; i++) {
    box(p, i === 0 ? m.hot : m.steel, [i * 0.078, -0.164, -4.163], [0.048, 0.124, 0.049], 0);
  }
  hub(p, [0, 0.502, -2.856], 0.309, 'y').rotation.x -= 0.14;
  for (const s of sides) {
    claw(group(p, [s * 0.37, -0.395, -3.07], [-0.08, s * 0.01, 0]), s, 1.97, 0.54);
    box(p, m.dark, [s * 0.76, 0.095, 1.32], [0.4, 0.64, 1.72], 0.065);
    radiator(p, [s * 1.17, 0.042, 2.06], 0.94, 1.83, s * 0.32);
    const pod = group(p, [s * 0.647, 0, 0]);
    block(pod, m.dark, [[1.88, 0.31, 0.35, -0.26], [2.7, 0.49, 0.46, -0.42], [3.8, 0.57, 0.56, -0.53]]);
    cyl(pod, m.copper, [0, 0, 2.51], 0.509, 0.41, 'z', 10);
    plated(pod, [[2.7, 0.455, 0.43, -0.41], [3.1, 0.635, 0.69, -0.63],
      [3.72, 0.61, 0.64, -0.61], [4.15, 0.54, 0.54, -0.52]], { bands: [1], retainFittings: true });
    drive(pod, [0, 0, 4.98], 0.481, s < 0 ? m.blue : m.plate);
    pipe(pod, m.brass, [[0, 0.32, 1.43], [0, 0.61, 2.08], [0, 0.63, 2.71], [0, 0.42, 3.16]], 0.049);
    box(p, m.dark, [s * 0.96, 0.13, -0.76], [0.19, 0.23, 1.12], 0.029);
    for (let i = 0; i < 6; i++) {
      box(p, m.steel, [s * 1.05, 0.14, -1.18 + 0.165 * i], [0.083, 0.186, 0.101], 0.012);
    }
  }
  cyl(p, m.iron, [0, 0.74, 0.9], 0.38, 0.37);
  cyl(p, m.copper, [0, 1, 0.9], 0.18, 0.36);
  const dish = joint(p, 'Receiver', [0, 1.38, 0.9]);
  keep(cyl(dish, m.dark, [0, 0, 0], 0.32, 0.68, 'x', 12));
  keep(cyl(dish, m.plate, [0, 0, -0.23], 0.81, 0.35, 'z', 12, 0.24)).scale.y = 0.69;
  cyl(dish, m.black, [0, 0, -0.411], 0.74, 0.029, 'z', 12).scale.y = 0.69;
  ring(dish, m.copper, [0, 0, -0.443], 0.568, 0.045).scale.y = 0.69;
  cyl(dish, m.iron, [0, 0, -0.544], 0.14, 0.31, 'z', 8);
  cyl(dish, m.hot, [0, 0, -0.71], 0.095, 0.066, 'z', 8);
  for (const s of sides) {
    beam(dish, m.steel, [s * 0.705, 0, -0.418], [0, 0, -0.635], 0.036);
    cyl(dish, m.red, [s * 0.36, 0, 0], 0.22, 0.098, 'x', 8);
    hub(dish, [s * 0.408, 0, 0], 0.174).rotation.y *= s;
    // Cable bundles follow the rear surface of the rotating dish.
    pipe(dish, m.copper, [[s * 0.17, 0.198, 0], [s * 0.31, 0.211, -0.091],
      [s * 0.6, 0.132, -0.278], [s * 0.751, 0.013, -0.367]], 0.037);
  }
  box(p, m.black, [-0.98, -0.04, 0.458], [0.435, 0.64, 0.85], 0.047);
  const drawer = joint(p, 'Lockbox');
  keep(box(drawer, m.blue, [-1.05, -0.04, 0.458], [0.665, 0.55, 0.749], 0.045));
  box(drawer, m.steel, [-1.36, -0.04, 0.458], [0.124, 0.626, 0.81], 0);
  box(drawer, m.oxide, [-1.43, -0.04, 0.458], [0.046, 0.47, 0.67], 0);
  keep(mark(drawer, '01', [-1.455, -0.04, 0.458], 0.332, 0.218, [0, -turn, 0]));
  for (const s of sides) {
    const z = 0.458 + s * 0.271;
    cyl(drawer, m.copper, [-1.455, -0.036, z], 0.039, 0.529, 'y', 8);
    for (const y of [0.13, -0.21]) {
      box(drawer, m.steel, [-1.462, y, z], [0.114, 0.082, 0.166], 0);
    }
    for (let i = 0; i < 4; i++) {
      box(drawer, m.iron, [-1.026 + i * 0.119, -0.038, 0.458 + s * 0.379], [0.076, 0.429, 0.046], 0);
    }
  }
  box(drawer, m.amber, [-1.453, 0.133, 0.434], [0.037, 0.035, 0.241], 0);
  hub(p, [0.988, 0, 0.391], 0.38);
  return p;
}

// Collector. A centreline telescoping spur sits between two low, unequal
// nacelles. Their spherical bearings let the captured drives vector aft.
export function collector() {
  const p = hull();
  plated(p, [
    [-3.72, 0.185, 0.02, -0.28], [-2.6, 0.5, 0.28, -0.31],
    [-1.6, 0.7, 0.391, -0.375], [-1.03, 0.82, 0.44, -0.406],
    [0.53, 1.256, 0.483, -0.455], [1.6, 1.151, 0.452, -0.44],
    [2.57, 0.686, 0.32, -0.352], [3.53, 0.362, 0.21, -0.226],
  ], { bands: [2, 5], pitch: 0.21, retainFittings: true });
  bridge(p, [0, 0.39, -0.34], 0.67);
  cyl(p, m.dark, [0, -0.233, -2.986], 0.206, 1.93, 'z', 8);
  cyl(p, m.red, [0, -0.233, -3.77], 0.241, 0.346, 'z', 8);
  const spur = joint(p, 'Spur', [0, -0.233, 0]);
  keep(cyl(spur, m.copper, [0, 0, -3.874], 0.136, 1.998, 'z', 8));
  block(spur, m.steel, [[-5.376, 0.034, 0.019, -0.016], [-4.791, 0.178, 0.135, -0.205],
    [-4.566, 0.15, 0.145, -0.102]]);
  cyl(spur, m.hot, [0, 0, -4.51], 0.15, 0.077, 'z', 8);
  for (const s of sides) {
    const wing = group(p, [s * 0.698, -0.011, 0]);
    block(wing, m.iron, [
      [-1.34, 0.1, 0.13, -0.23], [0.871, 0.62, 0.256, -0.293, s * 0.78],
      [2.15, 0.857, 0.15, -0.22, s * 0.93], [2.8, 0.421, 0.1, -0.18, s * 0.64],
    ]);
    const x = s < 0 ? -1.411 : 1.531;
    const y = s < 0 ? -0.09 : 0.071;
    const z = s < 0 ? 3.67 : 3.48;
    const r = s < 0 ? 0.58 : 0.465;
    const pod = group(p, [x, y, 0]);
    plated(pod, [
      [-0.65, 0.16, 0.19, -0.21, -s * 0.46],
      [0.94, 0.486, 0.427, -0.43, -s * 0.11],
      [1.392, 0.491, 0.489, -0.51],
      [2.18, r, r, -r], [z - 0.31, r * 0.88, r * 0.89, -r * 0.9],
    ], { bands: [1], lift: 0.037, retainFittings: true });
    const pivot = joint(pod, 'Drive' + suffix(s), [0, 0, z]);
    drive(pivot, [0, 0, r * 1.985], r, s < 0 ? m.green : m.bone);
    cyl(pod, m.dark, [0, 0, z - 0.35], r * 1.13, 0.52, 'z', 12);
    radiator(pod, [s * 0.603, -0.058, 2.21], 0.901, 1.33, s * 0.22);
    hub(pod, [s * r, 0, 1.887], 0.276).rotation.y *= s;
    for (let k = 0; k < 5; k++) {
      box(pod, k === 3 ? m.hot : m.dark, [s * (r - 0.039), 0.22, 2.349 + k * 0.112],
        [0.183, 0.157, 0.068], 0, [0.29, 0, 0]);
    }
    beam(p, m.copper, [s * 0.44, 0.311, 1.22], [x, 0.42 + y, 2.6], 0.081);
  }
  block(p, m.dark, [[0.42, 0.31, 0.498, 0.38], [1.29, 0.402, 0.573, 0.21], [2.7, 0.281, 0.339, 0.18]]);
  for (let i = 0; i < 8; i++) {
    box(p, m.steel, [0, 0.559 - i * 0.019, 1.32 + i * 0.123], [0.59, 0.052, 0.084], 0, [-0.17, 0, 0]);
  }
  return p;
}


// Boarding talon. Two articulated arms close around the rotating airlock.
// Between them the telescoping tube slides out of a permanently fixed sleeve.
export function talon() {
  const p = hull();
  plated(p, [
    [-2.23, 0.61, 0.473, -0.455], [-1.767, 0.962, 0.727, -0.74],
    [-0.89, 1.19, 0.884, -0.767], [-0.34, 1.222, 0.957, -0.849],
    [0.67, 1.222, 0.989, -0.871], [1.687, 1.135, 0.979, -0.84],
    [2.025, 1.047, 0.76, -0.751], [2.796, 0.903, 0.631, -0.569],
  ], { bands: [2], course: 0.467, pitch: 0.116, retainFittings: true });
  bridge(p, [0, 0.934, 0.288], 0.827);
  mast(p, [0.57, 0.963, 1.21], 0.67);
  mast(p, [0.28, 1.01, 1.24], 0.478);
  box(p, m.dark, [0, -0.58, 0.52], [1.4, 0.66, 2.1], 0.09);
  cyl(p, m.dark, [0, -0.04, -2.178], 0.545, 1.27, 'z', 12);
  for (let i = 0; i < 5; i++) {
    cyl(p, i === 4 ? m.copper : m.plate, [0, -0.04, -2.24 - i * 0.137], 0.581, 0.092, 'z', 12);
  }
  const seal = joint(p, 'Lock', [0, -0.04, 0]);
  keep(cyl(seal, m.iron, [0, 0, -2.64], 0.421, 1.73, 'z', 12));
  for (let i = 0; i < 12; i++) {
    const runner = group(seal, null, [0, 0, i * Math.PI / 6]);
    box(runner, i % 3 ? m.steel : m.red, [0, 0.42, -2.81], [0.085, 0.076, 1.23], 0);
  }
  iris(seal, [0, 0, -3.481], 0.532);
  for (const s of sides) {
    const x = s * 1.247;
    const housing = group(p, [x, 0, 0]);
    plated(housing, [
      [-2.221, 0.284, 0.321, -0.382], [-1.84, 0.448, 0.593, -0.52],
      [-1.47, 0.391, 0.61, -0.471], [-0.49, 0.322, 0.535, -0.32, -s * 0.148],
    ], { bands: [1], course: 0.42 });
    cyl(housing, m.dark, [0, -0.069, -2.127], 0.436, 0.381, 'y', 12);
    hub(housing, [0, 0.273, -2.03], 0.359, 'y');
    const arm = joint(housing, 'Jaw' + suffix(s), [0, -0.019, -2.15]);
    claw(arm, s, 3.321, 1.034);
    hub(housing, [s * 0.371, 0.09, -1.089], 0.264).rotation.y *= s;
    lock(p, s, [x, 0.114, 0.267], 0.717, s < 0 ? '31' : 'B3');
    beam(p, m.brass, [x, -0.374, 0.39], [x * 0.87, -0.49, 1.646], 0.076);
    box(p, m.dark, [s * 1.236, 0.097, 1.356], [0.499, 0.757, 0.764], 0.079);
    for (let k = 0; k < 6; k++) {
      box(p, k % 3 ? m.plate : m.amber, [s * 1.48, 0.097, 1.091 + k * 0.112],
        [0.134, 0.572, 0.066], 0, [-0.19, 0, 0]);
    }
  }
  thrustBlock(p, 1.215, 0.563, 0.426);
  return p;
}
