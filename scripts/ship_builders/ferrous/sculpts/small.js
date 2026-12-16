import { armour, block, box, c, drum, group, ship, sides } from './iron.js';
import { arrays, bridge, cooler, keel, locker, nozzle, shield } from './equipment.js';

function lens(g, x, y, z, r) {
  const p = group(g, x, y, z, r);
  drum(p, c.gunmetal, 0, 0, 0.25, 1.13, 0.88);
  drum(p, c.steel, 0, 0, -0.17, 0.998, 0.3);
  drum(p, c.black, 0, 0, -0.28, 0.847, 0.19);
  drum(p, c.ice, 0, 0, -0.365, 0.534, 0.086);
  drum(p, c.glass, 0, 0, -0.43, 0.746, 0.08);
}

// Picket. Keep the sensor cheeks low for a clear view over the prow.
// A pair of broad, tightly coupled outriggers carry the rescue lockers.
export function picket() {
  const g = ship();
  armour(
    g,
    [
      [-4.91, 0.63, 0.447, -0.16],
      [-4.52, 0.93, 0.57, -0.125],
      [-3.2, 1.26, 0.718, -0.055],
      [-2.3, 1.482, 0.82],
      [-1.98, 1.544, 0.88],
      [-0.58, 1.94, 0.934],
      [0.24, 2.04, 1.03],
      [0.58, 2.07, 1.054],
      [1.87, 1.91, 1.091],
      [2.64, 1.77, 1.005],
      [3.71, 1.39, 0.826],
      [4.1, 1.22, 0.681],
    ],
    { stripe: 0.26, ribs: [3, 6] },
  );
  shield(g, -0.16, -4.91, 0.526, 1);
  bridge(g, 0, 0.764, -0.78, 1.84, 0.865, 2.56, 4);
  cooler(g, 0, 1.02, 1.44, 1.21, 0.383, 1.64);
  keel(g, -0.941, 0.205, 1.315, 0.719, 4.29);
  for (const s of sides) {
    const cheek = group(g, s * 1.304, -0.13, -2.91);
    cheek.rotation.y = s * 0.251;
    armour(
      cheek,
      [
        [-1.063, 0.315, 0.28],
        [-0.73, 0.402, 0.372],
        [0.05, 0.502, 0.418],
        [0.36, 0.54, 0.424],
        [1.321, 0.373, 0.289],
      ],
      { belt: [2], quiet: true, gauge: 0.033 },
    );
    lens(cheek, 0, 0, -1.06, 0.214);
    drum(cheek, c.ruby, 0.38 * s, 0.032, -0.583, 0.055, 0.098, 'x');
    const side = group(g, s * 1.486, -0.093, 0);
    armour(
      side,
      [
        [-1.63, 0.422, 0.298],
        [-0.32, 1.056, 0.692],
        [0.43, 1.164, 0.8],
        [0.886, 1.166, 0.8],
        [2.215, 1.232, 0.94],
        [2.62, 1.17, 0.97],
        [3.8, 0.95, 0.896, 0, -0.21 * s],
        [4.47, 0.817, 0.761, 0, -0.309 * s],
      ],
      { ribs: [2], belt: [4], gauge: 0.046 },
    );
    locker(side, s, 1.126, -0.057, 1.56, 0.968);
    block(side, c.slate, 0.294 * s, 0.756, 2.5, 0.68, 0.366, 1.946);
    cooler(side, 0.294 * s, 0.94, 2.5, 0.583, 0.144, 1.536);
    nozzle(side, -0.309 * s, 0, 4.965, 0.619);
    box(side, c.ruby, 0.245 * s, 0.431, 4.47, 0.173, 0.058, 0.073);
    box(side, c.steel, 0.28 * s, -0.773, 1.915, 0.272, 0.16, 2.17);
  }
  return g;
}

// Honor interceptor. The two overhung engine pods leave an open fork
// astern. A single painted ribbon runs the length of the central blade.
export function interceptor() {
  const g = ship();
  armour(
    g,
    [
      [-4.95, 0.346, 0.27, -0.09],
      [-4.535, 0.526, 0.353, -0.07],
      [-3.33, 0.702, 0.452, -0.043],
      [-2.16, 0.868, 0.578],
      [-1.92, 0.942, 0.65],
      [-0.624, 1.089, 0.712],
      [0.252, 1.332, 0.732],
      [0.49, 1.406, 0.75],
      [1.726, 1.28, 0.697],
      [2.859, 0.867, 0.5],
      [3.29, 0.664, 0.449],
    ],
    { stripe: 0.333, ribs: [3, 6], gauge: 0.039 },
  );
  shield(g, -0.09, -4.95, 0.32, 2);
  bridge(g, 0, 0.63, -0.254, 1.43, 0.625, 2.538, 5);
  block(g, c.red, 0, 1.207, -0.154, 0.244, 0.108, 1.142);
  keel(g, -0.633, 0.206, 0.976, 0.59, 4.419);
  for (const s of sides) {
    const p = group(g, s * 1.922, 0.016, 0);
    // Swept, overlapping braces spread the drive loads along the spine.
    for (let i = 0; i < 3; i++) {
      const brace = group(g, 1.316 * s, -0.038, -0.498 + i * 0.87);
      brace.rotation.y = -0.542 * s;
      block(brace, i === 1 ? c.slate : c.iron, 0, 0, 0, 2.068, 0.68, 0.938);
      box(brace, c.steel, 0, 0.336, -0.26, 1.772, 0.06, 0.07);
    }
    armour(
      p,
      [
        [-1.1, 0.374, 0.299, -0.086, -0.205 * s],
        [-0.245, 0.657, 0.513, -0.057, -0.106 * s],
        [0.4, 0.712, 0.654],
        [1.3, 0.835, 0.768],
        [1.537, 0.873, 0.81],
        [2.665, 0.918, 0.876],
        [3.26, 0.945, 0.921],
        [3.58, 0.951, 0.935],
        [4.602, 0.818, 0.786],
      ],
      { ribs: [3, 6], gauge: 0.04 },
    );
    lens(p, -0.205 * s, -0.086, -1.09, 0.205);
    cooler(p, 0, 0.802, 2.518, 0.688, 0.236, 1.72);
    block(p, c.iron, 0.804 * s, 0.043, 1.985, 0.319, 0.522, 1.547);
    for (let i = 0; i < 3; i++)
      box(p, c.brass, 0.968 * s, 0.043, 1.555 + i * 0.186, 0.052, 0.364, 0.088).rotation.x = -0.4;
    locker(p, s, 0.671, -0.34, 3.804, 0.54);
    nozzle(p, 0, 0, 4.96, 0.685);
    box(p, c.ruby, 0.591 * s, 0.477, 4.59, 0.162, 0.059, 0.06);
    const strake = group(g, 0.864 * s, -0.035, -2.034);
    strake.rotation.y = s * 0.188;
    block(strake, c.slate, 0, 0, 0, 0.246, 0.29, 2.281);
    box(strake, c.brass, 0.116 * s, 0, 0, 0.025, 0.049, 1.72);
    box(strake, c.cabin, 0, 0, -1.13, 0.103, 0.042, 0.061);
  }
  return g;
}

function airlock(g, x, y, z, s) {
  const p = group(g, x, y, z, s);
  drum(p, c.gunmetal, 0, 0, 0.2, 1.28, 0.61);
  drum(p, c.slate, 0, 0, 0.018, 1.21, 0.467);
  drum(p, c.steel, 0, 0, -0.047, 1.04, 0.407);
  drum(p, c.black, 0, 0, -0.123, 0.942, 0.275);
  drum(p, c.iron, 0, 0, -0.194, 0.837, 0.161);
  for (const s of sides) {
    block(p, c.slate, 0.292 * s, 0, -0.272, 0.525, 1.09, 0.131);
    box(p, c.red, 0.292 * s, -0.025, -0.342, 0.456, 0.256, 0.043);
    box(p, c.glass, 0.272 * s, 0.292, -0.33, 0.214, 0.112, 0.04);
    box(p, c.cabin, 0.272 * s, 0.292, -0.334, 0.164, 0.054, 0.016);
  }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4;
    const lug = group(p, 1.07 * Math.sin(a), 1.07 * Math.cos(a), -0.174);
    lug.rotation.z = -a;
    block(lug, c.gunmetal, 0, 0, 0, 0.282, 0.391, 0.384);
    box(lug, c.brass, 0, 0, -0.19, 0.176, 0.217, 0.055);
    box(lug, c.cabin, 0, 0.144, -0.185, 0.139, 0.04, 0.043);
  }
}

export function launch() {
  const g = ship();
  armour(
    g,
    [
      [-4.59, 1.489, 1.16, -0.113],
      [-3.976, 1.891, 1.243, -0.089],
      [-3.71, 1.945, 1.253, -0.074],
      [-2.617, 2.011, 1.302],
      [-1.801, 1.996, 1.36],
      [-1.472, 1.994, 1.36],
      [-0.25, 1.812, 1.294],
      [0.86, 1.68, 1.173],
      [1.311, 1.677, 1.166],
      [2.28, 1.635, 1.099],
      [3.38, 1.518, 0.982],
      [4.09, 1.147, 0.775],
    ],
    { ribs: [1, 7], belt: [4] },
  );
  airlock(g, 0, -0.117, -4.59, 1);
  bridge(g, 0, 1.247, -1.754, 2.286, 0.966, 2.361, 6);
  arrays(g, 1.88, -0.958, 0.701);
  cooler(g, 0, 1.219, 0.933, 1.627, 0.391, 2.172);
  keel(g, -1.218, 0.123, 1.913, 0.77, 4.766);
  const hatch = group(g, 0, -1.603, -0.698);
  hatch.rotation.x = -Math.PI / 2;
  airlock(hatch, 0, 0, 0, 0.635);
  for (const s of sides) {
    const p = group(g, s * 2.086, -0.163, 0);
    armour(
      p,
      [
        [-4.136, 0.439, 0.616, 0, -0.302 * s],
        [-3.493, 0.586, 0.796, 0, -0.094 * s],
        [-2.669, 0.657, 0.823],
        [-2.237, 0.664, 0.842],
        [-1.391, 0.63, 0.811],
        [-0.282, 0.524, 0.744, 0, -0.148 * s],
      ],
      { belt: [2], quiet: true },
    );
    lens(p, -0.302 * s, 0.114, -4.14, 0.36);
    box(p, c.cabin, -0.304 * s, -0.391, -4.14, 0.352, 0.079, 0.063);
    cooler(p, 0, 0.796, -2.197, 0.586, 0.227, 1.554);
    block(p, c.gunmetal, 0.039 * s, -0.047, 0.624, 1.22, 1.03, 2.21);
    locker(p, s, 0.52, -0.049, 0.435, 1.246);
    const aft = group(g, 1.366 * s, -0.091, 0);
    armour(
      aft,
      [
        [0.8, 0.872, 0.665],
        [1.644, 1.313, 1.115],
        [1.966, 1.33, 1.127],
        [3.157, 1.33, 1.153],
        [3.588, 1.307, 1.136],
        [4.461, 1.155, 1.031],
      ],
      { ribs: [1], belt: [3] },
    );
    nozzle(aft, 0, 0, 4.96, 0.864);
    cooler(aft, 0, 1.103, 2.974, 1.07, 0.27, 2.107);
    for (const t of sides) {
      box(aft, c.gunmetal, 0.811 * s, 0.642 * t, 4.43, 0.337, 0.254, 0.183);
      box(aft, c.ruby, 0.811 * s, 0.642 * t, 4.528, 0.249, 0.086, 0.047);
    }
  }
  return g;
}
