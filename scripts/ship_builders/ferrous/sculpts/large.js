import { armour, block, box, c, drum, group, ship, sides } from './iron.js';
import { arrays, bridge, cooler, keel, locker, nozzle, shield, watch } from './equipment.js';

// Stepped command keep. Each narrower deck is set back behind the
// brow of the one below. Window pitch remains constant up the tower.
function keep(g, y, z, s, floors) {
  const p = group(g, 0, y, z, s);
  for (let i = 0; i < floors; i++) {
    const w = 1.85 - 0.247 * i,
      d = 1.515 - 0.214 * i;
    const y = 0.261 * i,
      z = 0.073 * i;
    block(p, c.gunmetal, 0, y, z, w, 0.232, d);
    box(p, c.coal, 0, y + 0.125, z, w * 0.861, 0.153, d * 0.88);
    block(p, c.ash, 0, y + 0.213, z, w * 0.944, 0.069, d * 0.963);
    const front = -0.44 * d + z;
    box(p, c.glass, 0, y + 0.15, front, w * 0.8, 0.069, 0.051);
    const count = Math.floor(10 * w);
    for (let k = 0; k < count; k++) {
      if (k % 6 === 5) continue;
      box(p, k % 4 ? c.cabin : c.ice, (k - (count - 1) * 0.5) * 0.079, y + 0.144, front, 0.043, 0.023, 0.034);
    }
    for (const a of sides) {
      box(p, c.red, a * 0.337 * w, y - 0.014, z - d * 0.48, 0.081, 0.157, 0.102);
      for (let k = 0; k < d * 7; k++)
        box(p, c.cabin, a * 0.43 * w, y + 0.147, z - d * 0.347 + k * 0.093, 0.037, 0.024, 0.05);
      box(p, c.iron, a * 0.434 * w, y + 0.093, z + d * 0.36, 0.074, 0.262, 0.154);
    }
  }
  arrays(p, 0.261 * floors - 0.025, 0.073 * floors, 0.574);
}

// Continuous service trench. The armored cap and sill sit proud of
// the smaller warm cabins along its base.
function gallery(g, side, x, y, z, h, length, count) {
  const p = group(g, x * side, y, z, h);
  const d = length / h;
  block(p, c.gunmetal, 0, 0, 0, 1.61, 1, d);
  box(p, c.black, side * 0.785, 0, 0, 0.21, 0.587, d * 0.954);
  for (const t of sides) box(p, c.slate, side * 0.833, t * 0.351, 0, 0.253, 0.161, d * 0.973);
  for (let i = 0; i < count; i++) {
    const a = ((i - (count - 1) * 0.5) * d * 0.889) / count;
    if (i % 7 === 6) box(p, c.iron, side * 0.86, 0, a, 0.194, 0.715, 0.211);
    else box(p, c.cabin, side * 0.88, 0.089, a, 0.069, 0.139, (d * 0.49) / count);
  }
}

// Bastion. Short-waisted and heavy across the shoulders. The four
// fixed forward blocks step out of the paired walls of the citadel.
export function bastion() {
  const g = ship();
  armour(
    g,
    [
      [-4.9, 0.907, 0.977, -0.134],
      [-4.563, 1.29, 1.137, -0.1],
      [-3.609, 1.617, 1.307, -0.079],
      [-3.366, 1.717, 1.373, -0.054],
      [-2.231, 1.965, 1.431],
      [-1.872, 2.028, 1.449],
      [-0.852, 2.13, 1.48],
      [0.064, 2.179, 1.49],
      [0.389, 2.142, 1.49],
      [1.325, 1.936, 1.416],
      [2.119, 1.635, 1.27],
      [2.509, 1.615, 1.242],
      [3.583, 1.664, 1.191],
      [4.322, 1.542, 1.14],
    ],
    { stripe: 0.225, ribs: [2, 4, 7, 10], gauge: 0.058 },
  );
  shield(g, -0.137, -4.9, 1.161, 3);
  bridge(g, 0, 1.418, -0.26, 2.41, 1.14, 2.607, 8);
  arrays(g, 2.281, 0.647, 0.55);
  watch(g, 0, 1.342, -2.819, 1.055);
  keel(g, -1.418, -0.89, 2.418, 0.903, 5.844);
  cooler(g, 0, 1.295, 2.442, 1.384, 0.43, 2.199, 11);
  for (const a of sides) {
    const shoulder = group(g, a * 2.658, 0.18, 0);
    armour(
      shoulder,
      [
        [-2.784, 0.826, 0.988],
        [-2.327, 1.103, 1.247],
        [-1.461, 1.233, 1.295],
        [-1.146, 1.249, 1.31],
        [-0.815, 1.252, 1.31],
        [0.051, 1.22, 1.252],
        [0.403, 1.196, 1.221],
        [1.047, 0.974, 1.067],
        [1.476, 0.669, 0.822],
      ],
      { ribs: [2, 5], belt: [3], gauge: 0.053 },
    );
    gallery(shoulder, a, 1.143, 0, -0.861, 0.265, 2.473, 9);
    block(shoulder, c.gunmetal, 0, 1.198, -0.903, 1.414, 0.55, 2.516);
    watch(shoulder, 0, 1.497, -1.322, 1.075);
    cooler(shoulder, 0, 1.464, 0.054, 0.975, 0.12, 0.687);
    for (const b of sides) {
      const p = group(shoulder, 0, 0.428 * b, -2.891);
      block(p, c.gunmetal, 0, 0, 0, 1.415, 0.812, 0.862);
      block(p, c.slate, 0, 0, -0.255, 1.227, 0.689, 1.106);
      block(p, c.black, 0, 0, -0.804, 1.053, 0.509, 0.205);
      box(p, c.red, 0, 0.316, -0.485, 0.29, 0.081, 0.64);
      for (const t of sides) {
        const x = 0.264 * t;
        drum(p, c.iron, x, 0, -0.971, 0.199, 0.253).userData.structural = true;
        drum(p, c.coal, x, 0, -1.08, 0.155, 0.098).userData.structural = true;
        drum(p, c.ruby, x, 0, -1.113, 0.086, 0.055);
      }
    }
    const aft = group(g, a * 1.706, -0.047, 0);
    armour(
      aft,
      [
        [0.982, 0.48, 0.87],
        [1.774, 0.784, 1.103],
        [2.063, 0.897, 1.186],
        [2.364, 0.948, 1.221],
        [3.318, 0.963, 1.232],
        [3.574, 0.965, 1.216],
        [4.416, 0.743, 1.13],
      ],
      { ribs: [2, 4], gauge: 0.04 },
    );
    cooler(aft, 0.107 * a, 1.19, 2.976, 0.812, 0.306, 1.971, 9);
    locker(aft, a, 0.938, 0.05, 2.795, 0.815);
    for (const s of sides) {
      nozzle(g, a * 0.824, s * 0.658, 4.962, 0.53);
      box(g, c.ruby, a * 1.857, s * 0.798, 4.418, 0.255, 0.052, 0.075);
    }
    gallery(g, a, 1.194, -0.132, -4.27, 0.203, 0.761, 6);
  }
  return g;
}

// The escort carries a two-seat rescue launch in each open flank bay.
// Landing pads cross the deck lip, with the hull visibly clear above it.
function tender(g, side) {
  const p = group(g, 1.038 * side, -0.319, -0.842, 0.774);
  p.rotation.y = side * -0.327;
  armour(
    p,
    [
      [-0.821, 0.153, 0.103],
      [-0.404, 0.279, 0.167],
      [0.04, 0.357, 0.186],
      [0.434, 0.345, 0.181],
      [0.644, 0.26, 0.156],
    ],
    { quiet: true, gauge: 0.014, belt: [1] },
  );
  block(p, c.slate, 0, -0.257, 0, 0.361, 0.234, 0.77);
  block(p, c.steel, 0, 0.177, -0.168, 0.356, 0.25, 0.562);
  box(p, c.glass, 0, 0.236, -0.435, 0.263, 0.068, 0.072);
  for (const s of sides) {
    block(p, c.gunmetal, 0.339 * s, 0, 0.285, 0.265, 0.244, 0.638);
    drum(p, c.iron, 0.339 * s, 0, 0.604, 0.099, 0.115);
    drum(p, c.black, 0.339 * s, 0, 0.652, 0.081, 0.042);
    box(p, c.cabin, 0.411 * s, 0.109, 0.052, 0.048, 0.039, 0.068);
  }
}

export function escort() {
  const g = ship();
  armour(
    g,
    [
      [-4.939, 0.923, 0.894],
      [-4.614, 1.189, 1.059],
      [-4.345, 1.23, 1.071],
      [-3.657, 1.261, 1.08],
      [-3.531, 1.264, 1.08],
      [-3.032, 1.272, 1.083],
      [-2.326, 1.29, 1.091],
      [-2.112, 1.338, 1.128],
      [-1.821, 1.317, 1.11],
    ],
    { ribs: [1, 3, 6], gauge: 0.035, cut: 0.39 },
  );
  shield(g, 0, -4.935, 0.95, 4);
  watch(g, 0, 1.102, -4.041, 0.698);
  watch(g, 0, 1.104, -2.947, 0.874);
  block(g, c.coal, 0, -0.089, -0.889, 1.314, 1.442, 2.584);
  for (const t of sides) {
    const y = t * 0.828;
    armour(
      g,
      [
        [-2.02, 1.283, 0.241, y],
        [-1.672, 1.314, 0.285, y],
        [-1.141, 1.327, 0.311, y],
        [-0.338, 1.328, 0.307, y],
        [0.198, 1.298, 0.261, y],
        [0.398, 1.276, 0.242, y],
      ],
      { quiet: true, gauge: 0.028, cut: 0.59 },
    );
    block(g, c.gunmetal, 0, t * 0.559, -0.832, 2.56, 0.091, 2.291);
  }
  for (const a of sides) {
    tender(g, a);
    gallery(g, a, 1.304, 0.649, -0.843, 0.107, 1.987, 16);
    for (const z of [-1.824, 0.165]) {
      block(g, c.slate, 1.201 * a, -0.004, z, 0.39, 1.55, 0.321);
      for (let i = 0; i < 5; i++)
        box(g, c.brass, 1.397 * a, -0.391 + i * 0.185, z, 0.024, 0.079, 0.124).rotation.x = -0.36;
    }
    for (const t of sides) {
      for (let i = 0; i < 16; i++) {
        const z = -1.645 + i * 0.103;
        box(g, c.cabin, 0.671 * a, 0.243 * t, z, 0.046, 0.038, 0.055);
        box(g, c.white, 1.207 * a, 0.514 * t, z, 0.087, 0.023, 0.046);
      }
    }
    box(g, c.gunmetal, 1.086 * a, 0, -4.513, 0.252, 0.407, 0.689);
    box(g, c.red, 1.209 * a, 0.036, -4.513, 0.039, 0.105, 0.655);
    for (const y of [-0.489, 0.489]) {
      box(g, c.gunmetal, 0.726 * a, y, -4.936, 0.188, 0.26, 0.127);
      for (let i = 0; i < 3; i++)
        box(g, c.ruby, 0.726 * a, y + i * 0.062 - 0.062, -5.004, 0.084, 0.019, 0.032);
    }
    gallery(g, a, 1.232, 0.179, -3.096, 0.118, 1.295, 11);
    const rail = group(g, 1.258 * a, -0.158, -3.361);
    block(rail, c.coal, 0, 0, 0, 0.371, 0.342, 1.724);
    for (let i = 0; i < 3; i++) {
      block(rail, i === 1 ? c.red : c.slate, 0.127 * a, 0, -0.56 + i * 0.566, 0.356, 0.275, 0.492);
    }
    block(rail, c.iron, 0.045 * a, 0, -1.047, 0.234, 0.19, 0.684);
    box(rail, c.cabin, 0.045 * a, 0, -1.39, 0.086, 0.053, 0.021);
  }
  armour(
    g,
    [
      [0.012, 1.305, 1.111],
      [0.412, 1.322, 1.128],
      [0.613, 1.38, 1.171],
      [1.108, 1.37, 1.147],
      [1.786, 1.345, 1.13],
      [2.018, 1.345, 1.128],
      [2.698, 1.282, 1.073],
      [3.221, 1.276, 1.059],
      [3.462, 1.282, 1.051],
      [3.678, 1.282, 1.052],
      [4.318, 1.237, 1.048],
      [4.638, 1.139, 0.967],
    ],
    { ribs: [1, 4, 8], belt: [7], gauge: 0.037, cut: 0.39 },
  );
  block(g, c.slate, 0, 1.098, -0.486, 1.837, 0.303, 2.65);
  keep(g, 1.235, -0.648, 0.997, 4);
  watch(g, 0, 1.162, 1.127, 0.812);
  cooler(g, 0, 1.066, 3.263, 0.95, 0.251, 1.96, 14);
  for (const a of sides) {
    for (const y of [-0.472, 0.472]) nozzle(g, a * 0.541, y, 4.97, 0.395);
    for (const z of [0.97, 1.718, 2.464]) {
      const b = group(g, 1.325 * a, 0.063, z);
      b.rotation.z = (-a * Math.PI) / 2;
      block(b, c.gunmetal, 0, 0, 0, 0.688, 0.215, 0.713);
      watch(b, 0, 0.084, 0, 0.601);
    }
    gallery(g, a, 1.21, 0.349, 3.749, 0.136, 1.23, 13);
    locker(g, a, 1.207, -0.153, 3.881, 0.568);
    cooler(g, 0.664 * a, 1.017, 3.515, 0.388, 0.209, 1.663, 8);
  }
  return g;
}

// Each standardized pontoon drops into a three-sided saddle. End frames
// project above the roof. Break up the midship run with a fuel bunker.
function pontoon(g, a, z, i) {
  const p = group(g, a * 1.014, 0, z);
  const finish = [c.iron, c.slate, c.ash, c.iron, c.iron, c.slate][i];
  for (const s of sides) {
    const y = s * 0.437;
    block(p, c.coal, 0, y, 0, 1.098, 0.815, 0.795);
    block(p, finish, a * 0.067, y, 0, 1.046, 0.749, 0.719);
    box(p, c.gunmetal, a * 0.582, y, 0, 0.075, 0.561, 0.65);
    for (let j = 0; j < 6; j++) {
      const z = (j - 2.5) * 0.1;
      box(p, finish, a * 0.629, y, z, 0.057, 0.526, 0.063);
    }
    const plate = group(p, a * 0.659, y - 0.111, 0.115);
    box(plate, c.coal, 0, 0, 0, 0.037, 0.191, 0.343);
    for (let j = 0; j < 4; j++)
      box(
        plate,
        j === 0 ? c.brass : c.steel,
        a * 0.019,
        0,
        0.092 - j * 0.064,
        0.024,
        0.109,
        j === 0 ? 0.051 : 0.028,
      );
    for (const t of sides) {
      box(p, c.slate, 0.032 * a, y + 0.343 * t, 0, 1.164, 0.092, 0.792);
      box(p, c.red, a * 0.619, y + 0.343 * t, 0, 0.062, 0.098, 0.742);
      box(p, c.gunmetal, a * 0.512, y, t * 0.364, 0.186, 0.679, 0.087);
      box(p, c.iron, 0.285 * a, y + 0.424 * s, t * 0.248, 0.589, 0.042, 0.108);
    }
  }
}
function bunker(g, a, z) {
  const p = group(g, a * 0.997, 0, z);
  for (const t of sides) {
    const y = t * 0.454;
    drum(p, c.ash, 0, y, 0, 0.43, 1.502).userData.structural = true;
    for (const dz of [-0.689, -0.371, 0, 0.371, 0.689]) {
      drum(p, c.gunmetal, 0, y, dz, 0.468, 0.129);
      drum(p, dz === 0 ? c.red : c.iron, 0, y, dz, 0.473, 0.076);
    }
    block(p, c.coal, a * 0.427, y, 0, 0.108, 0.185, 1.519);
    box(p, c.brass, a * 0.486, y, 0, 0.034, 0.039, 1.49);
  }
  // The gallery needs an anchor even after the thin tank straps go.
  box(p, c.iron, 0.012 * a, 0, 0, 0.809, 0.154, 0.469).userData.structural = true;
  gallery(p, a, 0.386, 0, 0, 0.169, 1.484, 10);
}

export function carrier() {
  const g = ship();
  // Forward command tug wrapped around the protected keel.
  armour(
    g,
    [
      [-4.947, 0.628, 0.529, 0.09],
      [-4.695, 0.948, 0.661, 0.109],
      [-4.362, 1.033, 0.712, 0.117],
      [-4.212, 1.091, 0.758, 0.12],
      [-3.885, 1.081, 0.747, 0.129],
      [-3.54, 1.083, 0.739, 0.131],
      [-3.266, 0.911, 0.637, 0.106],
      [-3.141, 0.753, 0.517, 0.088],
    ],
    { gauge: 0.033, ribs: [2, 5], stripe: 0.205 },
  );
  shield(g, 0.107, -4.955, 0.628, 2);
  keep(g, 0.866, -3.965, 0.606, 3);
  keel(g, -0.548, -4.081, 1.263, 0.669, 1.561);
  armour(
    g,
    [
      [-3.383, 0.667, 0.44],
      [-3.022, 0.662, 0.601],
      [-2.147, 0.664, 0.607],
      [-1.268, 0.684, 0.614],
      [-0.373, 0.68, 0.614],
      [0.47, 0.68, 0.614],
      [1.347, 0.681, 0.61],
      [2.219, 0.681, 0.607],
      [3.392, 0.774, 0.618],
    ],
    { quiet: true, gauge: 0.023 },
  );
  for (const a of sides) {
    gallery(g, a, 0.968, 0.259, -4.035, 0.211, 1.112, 15);
    locker(g, a, 1.018, -0.163, -3.958, 0.487);
    bunker(g, a, -0.425);
    for (const [i, z] of [-2.651, -1.763, 0.91, 1.798, 2.686].entries()) pontoon(g, a, z, i);
  }
  for (const [i, z] of [-3.096, -2.207, -1.319, 0.466, 1.354, 2.242, 3.13].entries()) {
    // The rib, two end stops and their keyed caps form one gantry.
    const p = group(g, 0, 0, z);
    block(p, c.coal, 0, 0, 0, 3.219, 1.74, 0.139);
    if (i === 0) {
      for (const a of sides) {
        block(p, c.gunmetal, 1.165 * a, 0, -0.103, 0.719, 1.726, 0.201);
        for (let j = 0; j < 6; j++) {
          box(p, c.iron, 1.294 * a, (j - 2.5) * 0.221, -0.212, 0.362, 0.08, 0.064);
          box(p, c.brass, 1.449 * a, (j - 2.5) * 0.221, -0.232, 0.041, 0.063, 0.041);
        }
        box(p, c.red, 0.933 * a, 0, -0.193, 0.171, 1.615, 0.071);
      }
    }
    for (const t of sides) {
      block(p, c.gunmetal, 0, 0.921 * t, 0, 3.25, 0.161, 0.179);
      for (const a of sides) {
        block(p, i % 2 === 0 ? c.ash : c.slate, a * 1.598, t * 0.498, 0, 0.265, 0.958, 0.145);
        block(p, c.red, a * 1.669, t * 0.718, 0, 0.149, 0.152, 0.165);
        box(p, c.cabin, a * 1.741, t * 0.343, 0, 0.043, 0.048, 0.072);
      }
    }
  }
  for (const t of sides) {
    const p = group(g, 0, t * 0.798, 0);
    if (t < 0) p.rotation.z = Math.PI;
    block(p, c.gunmetal, 0, 0, 0, 0.967, 0.578, 6.76);
    for (let i = 0; i < 7; i++) {
      const z = -2.653 + i * 0.89;
      block(p, c.slate, 0, 0.286, z, 0.936, 0.157, 0.771);
      box(p, c.red, 0, 0.359, z, 0.151, 0.037, 0.727);
      for (const a of sides) {
        box(p, c.iron, 0.319 * a, 0.356, z, 0.194, 0.056, 0.641);
        box(p, c.steel, 0.319 * a, 0.386, z, 0.083, 0.025, 0.624);
      }
    }
  }
  armour(
    g,
    [
      [3.042, 1.142, 0.815],
      [3.353, 1.43, 0.959],
      [3.519, 1.46, 0.991],
      [3.801, 1.467, 0.994],
      [4.113, 1.46, 0.988],
      [4.302, 1.462, 0.989],
      [4.707, 1.331, 0.932],
    ],
    { gauge: 0.041, ribs: [1], belt: [4] },
  );
  for (const a of sides) {
    cooler(g, a * 0.587, 0.994, 3.91, 0.716, 0.233, 1.101, 10);
    gallery(g, a, 1.412, 0.036, 3.999, 0.195, 1.074, 11);
    for (const x of [-0.849, 0, 0.849]) nozzle(g, x, a * 0.431, 4.972, 0.314);
  }
  return g;
}
