import {
  m, hull, group, joint, block, plated, bridge, hub, mast, iris, lock, thrustBlock,
  box, beam, cyl, pipe, ring, mark, turn, suffix, sides, keep, near,
} from './kit.js';
import { claw } from './claw.js';

// Bolted cargo strongboxes are a standard size on each ship. The enamel
// peeking out between the external ribs is the colour of the previous owner.
function strongbox(p, pos, size, colour, side) {
  const g = group(p, pos);
  g.scale.fromArray(size);
  keep(box(g, m.dark, [0, 0, 0], [0.94, 0.95, 0.935], 0.092));
  box(g, colour, [0, 0, 0], [0.997, 0.827, 0.885], 0.036);
  for (let i = 0; i < 6; i++) {
    const z = (i - 2.5) * 0.115;
    box(g, m.iron, [side * 0.503, 0, z], [0.056, 0.717, 0.041], 0);
    box(g, m.plate, [0, 0.469, z], [0.806, 0.058, 0.047], 0);
  }
  for (const s of sides) {
    box(g, m.steel, [0, 0, s * 0.382], [1.029, 1, 0.076], 0);
    box(g, m.dark, [0, 0, s * 0.469], [0.867, 0.842, 0.064], 0);
    box(g, colour, [0, 0, s * 0.5], [0.715, 0.556, 0.034], 0);
    for (const y of sides) {
      box(g, m.oxide, [side * 0.512, 0.368 * y, 0], [0.074, 0.124, 0.961], 0);
      for (const x of sides) {
        near(box(g, m.brass, [x * 0.45, y * 0.413, s * 0.443], [0.158, 0.17, 0.141], 0.028));
      }
    }
    cyl(g, m.copper, [s * 0.33, 0, -0.506], 0.031, 0.806, 'y', 8);
  }
}

// Tribute raider. A blunt, armoured hammer occupies the throat between
// four independently hinged retrieval arms. Two tiers of vaults sit aft.
export function raider() {
  const p = hull();
  plated(p, [
    [-2.874, 0.991, 0.866, -0.67], [-2.362, 1.39, 1.14, -0.939],
    [-1.704, 1.586, 1.19, -1.1], [-1.12, 1.672, 1.26, -1.163],
    [0.281, 1.792, 1.338, -1.132], [1.763, 1.477, 1.262, -1.021],
    [2.237, 1.236, 1.051, -0.985], [2.801, 1.143, 0.818, -0.779],
  ], { bands: [2, 5], course: 0.512, pitch: 0.092 });
  const ram = joint(p, 'Ram');
  keep(block(ram, m.dark, [[-3.794, 0.744, 0.52, -0.454], [-2.048, 0.763, 0.511, -0.482]]));
  for (const s of sides) {
    cyl(ram, m.copper, [s * 0.675, 0, -2.997], 0.216, 1.76, 'z', 12);
    for (let i = 0; i < 7; i++) {
      box(ram, i % 2 ? m.steel : m.iron, [s * 0.577, 0.495, -3.609 + i * 0.169],
        [0.287, 0.127, 0.092], 0.018);
    }
  }
  plated(ram, [
    [-4.707, 0.782, 0.25, -0.319], [-4.217, 1.034, 0.563, -0.556],
    [-3.888, 1.089, 0.681, -0.606], [-3.571, 0.963, 0.647, -0.599],
  ], { bands: [1], course: 0.53, pitch: 0.116 });
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.201;
    block(ram, i % 2 ? m.steel : m.iron, [
      [-4.814, 0.076, 0.164, -0.242, x], [-4.66, 0.089, 0.248, -0.314, x],
      [-4.32, 0.081, 0.478, -0.492, x],
    ]);
  }
  bridge(p, [-0.315, 1.201, -0.51], 0.821, 7);
  block(p, m.green, [[0.312, 0.43, 1.49, 1.123, 0.423], [1.108, 0.52, 1.589, 1.148, 0.423],
    [1.64, 0.342, 1.349, 1.125, 0.423]]);
  hub(p, [0.42, 1.525, 1.046], 0.378, 'y');
  mast(p, [0.41, 1.703, 1.046], 0.695);
  mast(p, [-0.68, 1.3, 0.897], 0.498);
  for (const s of sides) {
    const x = s * 1.511;
    const housing = group(p, [x, 0, 0]);
    plated(housing, [
      [-3.214, 0.218, 0.67, -0.572], [-2.785, 0.436, 1.089, -1.013],
      [-2.302, 0.52, 1.17, -1.102], [-1.218, 0.484, 1.103, -0.912],
      [-0.72, 0.373, 0.651, -0.476],
    ], { bands: [1], course: 0.63, pitch: 0.11, retainFittings: true });
    hub(housing, [s * 0.496, 0.085, -1.76], 0.392).rotation.y *= s;
    for (const row of sides) {
      const y = row * 0.782;
      cyl(housing, m.dark, [0, y, -2.865], 0.374, 0.522, 'x', 12);
      const arm = joint(housing, (row > 0 ? 'Upper' : 'Lower') + suffix(s), [0, y, -2.881]);
      claw(group(arm, null, [0, 0, row * s * 0.216]), s, 2.43, 0.773);
      hub(housing, [s * 0.393, y, -2.837], 0.276).rotation.y *= s;
      const vault = group(p, [s * 1.704, row * 0.477, 0.617]);
      strongbox(vault, [0, 0, -0.425], [0.89, 0.861, 1.082], row > 0 ? m.blue : m.iron, s);
      strongbox(vault, [0, 0, 0.744], [0.955, 0.87, 1.072], row > 0 ? m.oxide : m.plate, s);
    }
    box(p, m.dark, [s * 1.932, 0.069, 0.691], [0.51, 0.22, 2.95], 0.055);
    for (let i = 0; i < 15; i++) {
      box(p, i % 5 ? m.amber : m.plate, [s * 2.183, 0.071, -0.52 + i * 0.173],
        [0.052, 0.059, 0.093], 0);
    }
    pipe(p, m.copper, [[x, 0.746, -1.732], [x, 1.04, -0.38], [x, 1.024, 1.462],
      [s * 0.879, 0.541, 2.749]], 0.073);
  }
  thrustBlock(p, 1.59, 0.691, 0.544);
  return p;
}

// A compact prize boat, including a vestige of its former owner's bright
// ceramic top skin. Its idle drives are dark to distinguish docked craft.
function prizeBoat(p) {
  keep(block(p, m.iron, [
    [-0.749, 0.065, -0.019, -0.097], [-0.472, 0.153, 0.097, -0.124],
    [0.166, 0.226, 0.142, -0.117], [0.649, 0.173, 0.095, -0.094],
  ]));
  block(p, m.bone, [[-0.636, 0.077, 0.041, -0.062], [0.236, 0.141, 0.173, 0.012],
    [0.477, 0.119, 0.093, -0.022]]);
  box(p, m.green, [0, 0.109, -0.21], [0.18, 0.081, 0.254], 0.025, [-0.24, 0, 0]);
  box(p, m.amber, [0, 0.114, -0.321], [0.169, 0.025, 0.031], 0);
  for (const s of sides) {
    const x = s * 0.175;
    block(p, m.red, [[-0.042, 0.048, 0.047, -0.056, x],
      [0.34, 0.112, 0.104, -0.089, x * 1.38], [0.54, 0.077, 0.056, -0.058, x * 1.26]]);
    cyl(p, m.steel, [x, 0, 0.512], 0.097, 0.359, 'z', 8);
    cyl(p, m.dark, [x, 0, 0.693], 0.081, 0.069, 'z', 8);
  }
}

function flightDeck(p) {
  // The port gantry moves before the tender leaves the cradle. The rails
  // remain at the fixed end of the bay when its carriage slides out.
  const hangar = group(p, [-0.901, 0.063, 0.681]);
  keep(box(hangar, m.dark, [-0.192, 0, 0], [0.489, 0.79, 2.179], 0.043));
  for (const y of sides) {
    box(hangar, m.iron, [-0.475, y * 0.43, 0], [0.894, 0.137, 2.451], 0.04);
    box(hangar, m.red, [-0.89, y * 0.43, 0], [0.143, 0.151, 2.313], 0);
    for (let i = 0; i < 9; i++) {
      box(hangar, i % 4 ? m.steel : m.hot, [-0.963, y * 0.43, -0.86 + i * 0.22],
        [0.039, 0.084, 0.101], 0);
    }
  }
  for (const s of sides) {
    box(hangar, m.plate, [-0.48, 0, s * 1.064], [0.781, 0.837, 0.222], 0.047);
    cyl(hangar, m.copper, [-0.65, 0, s * 1.059], 0.12, 0.802, 'x', 8);
  }
  const cradle = joint(hangar, 'Dock');
  keep(box(cradle, m.steel, [-0.693, -0.232, 0], [1.186, 0.129, 1.362], 0));
  for (const z of sides) {
    cyl(cradle, m.copper, [-0.591, -0.214, z * 0.53], 0.089, 1.519, 'x', 8);
    box(cradle, m.iron, [-1.141, -0.153, z * 0.39], [0.428, 0.099, 0.132], 0);
  }
  const boat = joint(cradle, 'Tender', [0, 0.008, 0]);
  prizeBoat(group(boat, [-1.046, 0, 0]));
}

// The long clan command ship has a stepped citadel, broad empty waist,
// off-axis air wing and a spinning split search head on the highest deck.
export function flagship() {
  const p = hull();
  plated(p, [
    [-4.237, 0.289, 0.121, -0.258], [-3.69, 0.542, 0.499, -0.363],
    [-2.681, 0.819, 0.686, -0.515], [-2.274, 0.863, 0.723, -0.564],
    [-1.727, 0.927, 0.798, -0.704], [-0.64, 0.934, 0.72, -0.68],
    [-0.289, 1.065, 0.851, -0.71], [0.819, 1.067, 0.866, -0.779],
    [1.738, 1.016, 0.821, -0.73], [2.125, 0.841, 0.705, -0.612],
    [2.727, 0.721, 0.564, -0.466],
  ], { bands: [2, 5, 8], course: 0.39, lift: 0.029, pitch: 0.074 });
  block(p, m.dark, [[-0.878, 0.425, 0.907, 0.571], [-0.385, 0.738, 1.136, 0.654],
    [1.573, 0.604, 1.154, 0.59], [1.888, 0.346, 0.914, 0.621]]);
  bridge(p, [0, 1.035, -0.146], 0.634, 9);
  bridge(p, [0.068, 1.141, 0.741], 0.485, 8);
  bridge(p, [0, 0.732, -2.021], 0.347, 6);
  for (const s of sides) {
    const arm = joint(p, 'Fork' + suffix(s), [s * 0.455, -0.331, -3.331]);
    claw(group(arm, null, [-0.097, 0, 0]), s, 2.005, 0.611);
    lock(p, s, [s * 0.955, 0.055, -1.402], 0.601, s < 0 ? '49' : '46');
    hub(p, [s * 0.925, 0.018, -0.544], 0.331).rotation.y *= s;
    box(p, m.plate, [s * 0.612, 0.995, 0.696], [0.206, 0.308, 1.913], 0.055);
    for (let i = 0; i < 23; i++) {
      box(p, i % 6 ? m.amber : m.iron, [s * 0.715, 1.016, -0.167 + i * 0.079],
        [0.021, 0.031, 0.048], 0);
    }
    for (let i = 0; i < 3; i++) {
      mast(p, [s * 0.505, 1.122, 0.417 + 0.502 * i], i === 2 ? 0.61 : 0.33);
    }
    beam(p, m.brass, [s * 0.383, 0.685, 2.957], [s * 0.526, 0.85, 1.408], 0.049);
    cyl(p, m.iron, [s * 0.351, -0.637, 0.567], 0.281, 2.501, 'z', 10);
  }
  cyl(p, m.iron, [0, 1.282, 1.232], 0.219, 0.494, 'y', 10);
  cyl(p, m.copper, [0, 1.51, 1.232], 0.247, 0.124, 'y', 10);
  const director = joint(p, 'Director', [0, 1.614, 1.232]);
  keep(box(director, m.dark, [0, 0, 0], [0.984, 0.112, 0.141], 0));
  for (const s of sides) {
    box(director, m.red, [s * 0.327, 0.048, s * 0.055], [0.511, 0.232, 0.062], 0);
    for (let j = 0; j < 6; j++) {
      box(director, j === 5 ? m.ruby : m.steel, [s * (0.146 + 0.077 * j), 0.055, s * 0.092],
        [0.03, 0.175, 0.029], 0);
    }
  }
  flightDeck(p);
  strongbox(p, [1.11, 0.084, 0.206], [0.717, 0.877, 0.858], m.oxide, 1);
  strongbox(p, [1.11, 0.084, 1.184], [0.765, 0.94, 0.916], m.green, 1);
  thrustBlock(p, 1.103, 0.538, 0.391);
  // The prize yard kept the original command ship's two long coolant
  // headers but had to route the replacement pumps outside the stern.
  for (const s of sides) {
    const pipeX = s * 0.802;
    cyl(p, m.dark, [pipeX, 0.736, 2.638], 0.172, 1.876, 'z', 10);
    cyl(p, s < 0 ? m.green : m.plate, [pipeX, 0.736, 2.556], 0.191, 1.062, 'z', 10);
    for (let i = 0; i < 5; i++) {
      ring(p, i % 2 ? m.iron : m.brass, [pipeX, 0.736, 2.119 + 0.207 * i], 0.193, 0.026);
    }
    const pump = group(p, [s * 0.548, 0.985, 3.531]);
    block(pump, m.iron, [[-0.802, 0.127, 0.094, -0.31], [-0.413, 0.298, 0.297, -0.292],
      [0.497, 0.218, 0.213, -0.236]]);
    hub(pump, [0, 0.225, -0.08], 0.221, 'y');
    pipe(pump, m.copper, [[s * 0.16, -0.093, -0.262], [s * 0.427, 0.012, -0.091],
      [s * 0.41, 0.066, 0.295], [s * 0.101, 0.031, 0.351]], 0.043);
    for (let i = 0; i < 9; i++) {
      box(pump, i % 3 ? m.steel : m.amber, [s * 0.239, 0.073, -0.393 + i * 0.088],
        [0.088, 0.134, 0.054], 0, [-0.223, 0, 0]);
    }
    // Bare truss at the ventral transfer gallery.
    const gallery = group(p, [s * 0.598, -0.684, 0.281]);
    box(gallery, m.dark, [0, 0, 0], [0.365, 0.212, 2.74], 0.035);
    for (const y of sides) {
      cyl(gallery, m.plate, [s * 0.177, y * 0.077, 0], 0.025, 2.81, 'z', 6);
    }
    for (let i = 0; i < 16; i++) {
      const z = -1.35 + 0.17 * i;
      box(gallery, i % 4 ? m.amber : m.iron, [s * 0.183, 0, z + 0.084], [0.026, 0.042, 0.1], 0);
      beam(gallery, m.steel, [s * 0.199, -0.079, z], [s * 0.199, 0.079, z + 0.169], 0.017);
    }
  }
  return p;
}


// A travelling gantry spanning two rows of seized cargo. A suspended box
// runs between the two stacks. The lift is nested in the carriage frame.
function gantry(p) {
  const g = group(p, [0, 0, -0.857]);
  for (const s of sides) {
    const x = s * 0.692;
    for (const z of [-0.486, 0.818, 2.073]) {
      keep(box(g, m.iron, [x, 1.055, z], [0.142, 1.045, 0.162], 0));
      box(g, m.oxide, [x, 1.379, z], [0.188, 0.466, 0.222], 0);
      box(g, m.hot, [x, 1.598, z], [0.092, 0.071, 0.082], 0);
    }
    keep(box(g, m.dark, [x, 1.496, 0.792], [0.141, 0.161, 2.639], 0));
    cyl(g, m.copper, [x, 1.572, 0.792], 0.056, 2.712, 'z', 8);
    for (let i = 0; i < 6; i++) {
      const y = i % 2 ? 1.472 : 1.11;
      beam(g, m.steel, [x, y, -0.491 + 0.427 * i], [x, 2.582 - y, -0.064 + 0.427 * i], 0.04);
    }
  }
  const carriage = joint(g, 'Crane');
  keep(box(carriage, m.red, [0, 1.649, 0], [1.676, 0.182, 0.374], 0.033));
  box(carriage, m.dark, [0, 1.727, 0], [1.435, 0.079, 0.261], 0);
  for (const s of sides) {
    box(carriage, m.plate, [s * 0.682, 1.646, 0], [0.241, 0.218, 0.528], 0.026);
    hub(carriage, [s * 0.804, 1.644, 0], 0.119).rotation.y *= s;
    cyl(carriage, m.dark, [s * 0.249, 1.408, 0], 0.084, 0.468, 'y', 8);
    cyl(carriage, m.copper, [s * 0.249, 1.23, 0], 0.097, 0.148, 'y', 8);
  }
  const hoist = joint(carriage, 'Hoist');
  for (const s of sides) {
    keep(cyl(hoist, m.edge, [s * 0.249, 1.246, 0], 0.049, 0.726, 'y', 8));
    box(hoist, m.dark, [s * 0.26, 0.979, 0], [0.148, 0.142, 0.411], 0);
  }
  strongbox(hoist, [0, 0.833, 0], [0.833, 0.313, 0.66], m.blue, -1);
}

function countingRoom(p, side) {
  const room = joint(p, 'Count' + suffix(side));
  const cabin = group(room, [side * 1.305, 0.46, -2.274]);
  keep(block(cabin, m.dark, [
    [-0.534, 0.372, 0.223, -0.32], [-0.402, 0.59, 0.367, -0.382],
    [0.367, 0.635, 0.362, -0.38], [0.583, 0.528, 0.253, -0.344],
  ]));
  for (const s of sides) {
    cyl(cabin, m.copper, [-side * 0.561, -0.162, s * 0.243], 0.126, 1.455, 'x', 8);
    const y = s * 0.168;
    box(cabin, m.red, [side * 0.563, y, 0], [0.17, 0.097, 0.826], 0.02);
    for (let i = 0; i < 10; i++) {
      box(cabin, i % 4 ? m.amber : m.plate, [side * 0.627, y + 0.074, -0.333 + 0.073 * i],
        [0.055, 0.031, 0.053], 0);
    }
  }
  bridge(cabin, [0, 0.321, -0.081], 0.43, 8);
  mast(cabin, [side * 0.34, 0.325, 0.217], side > 0 ? 0.385 : 0.265);
}

// Tribute barge. The lower cargo tier hangs under a deep keel; the inboard
// trench above it leaves visible air for the loaded hoist along its travel.
export function barge() {
  const p = hull();
  plated(p, [
    [-4.391, 0.748, 0.592, -0.539], [-3.985, 1.116, 0.82, -0.795],
    [-3.593, 1.223, 0.929, -0.847], [-2.975, 1.288, 0.982, -0.914],
    [-2.295, 1.198, 0.841, -0.789], [-1.573, 0.921, 0.631, -0.67],
  ], { bands: [1], pitch: 0.059, course: 0.431 });
  keep(block(p, m.dark, [[-2.024, 0.969, 0.166, -0.669], [1.623, 1.045, 0.129, -0.713],
    [2.925, 1.175, 0.768, -0.864]]));
  bridge(p, [0, 0.994, -3.028], 0.497, 9);
  mast(p, [-0.379, 1.001, -3.04], 0.362);
  const vault = joint(p, 'Vault', [0, 0, -4.43]);
  iris(vault, [0, 0, 0], 0.612);
  for (const s of sides) {
    box(vault, m.brass, [0.159 * s, 0, -0.224], [0.044, 0.428, 0.081], 0);
    const jaw = group(p, [s * 0.799, -0.466, -3.267], [-0.114, -s * 0.058, 0]);
    claw(jaw, s, 1.818, 0.527);
    countingRoom(p, s);
    lock(p, s, [s * 1.197, -0.009, -3.343], 0.462, s > 0 ? '88' : '89');
    keep(box(p, m.iron, [s * 1.039, 0.133, 0.044], [0.843, 1.127, 3.529], 0.086));
    keep(box(p, m.steel, [s * 1.489, -0.223, 0.089], [1.362, 0.148, 3.728], 0));
    for (let i = 0; i < 4; i++) {
      const z = -1.242 + i * 0.88;
      const upper = [m.oxide, m.green, m.iron, m.blue][s > 0 ? i : 3 - i];
      const lower = [m.plate, m.oxide, m.iron, m.plate][s > 0 ? 3 - i : i];
      strongbox(p, [s * 1.699, 0.353, z], [0.968, 0.948, 0.771], upper, s);
      strongbox(p, [s * 1.356, -0.714, z], [1.289, 0.844, 0.77], lower, s);
      keep(box(p, m.dark, [s * 1.531, -0.155, z + 0.429], [1.185, 2.127, 0.081], 0));
      box(p, m.steel, [s * 2.159, -0.059, z + 0.427], [0.124, 1.737, 0.137], 0);
      box(p, m.red, [s * 2.187, 0.337, z + 0.429], [0.092, 0.787, 0.146], 0);
      for (const y of sides) {
        box(p, m.amber, [s * 2.236, y * 0.663, z + 0.435], [0.033, 0.082, 0.071], 0);
      }
    }
    for (let j = 0; j < 2; j++) {
      cyl(p, j === 0 ? m.copper : m.plate, [s * (0.262 + j * 0.31), -0.731, 0], 0.19, 3.911, 'z', 10);
    }

    // A continuous lower service corridor passes through the cargo frames.
    // Each bay carries a painted manifest and its own pair of lift fittings.
    for (let i = 0; i < 4; i++) {
      const z = -1.242 + i * 0.88;
      const berth = group(p, [s * 2.189, -0.169, z], [0, s * turn, 0]);
      box(berth, m.dark, [0, 0, -0.014], [0.876, 0.148, 0.198], 0);
      for (let j = 0; j < 12; j++) {
        box(berth, j % 4 ? m.amber : m.plate, [(j - 5.5) * 0.065, 0, 0.087],
          [0.041, 0.043, 0.019], 0);
      }
      box(berth, m.oxide, [0, 0.539, 0.018], [0.433, 0.263, 0.144], 0.012);
      mark(berth, String((s < 0 ? 31 : 21) + i), [0, 0.539, 0.0916], 0.28, 0.147);
      for (const x of sides) {
        cyl(berth, m.copper, [x * 0.321, 0.577, 0.043], 0.026, 0.781, 'y', 8);
        for (const y of [0.31, 0.771]) {
          box(berth, m.steel, [x * 0.321, y, 0.061], [0.072, 0.067, 0.114], 0);
        }
      }
    }
    // Stolen light craft sit in opposing cradles above the outboard boxes.
    const cradle = group(p, [s * 1.484, 0.946, s * 0.603]);
    keep(box(cradle, m.dark, [0, -0.047, 0], [0.639, 0.24, 1.783], 0.04));
    for (const z of [-0.33, 0.35]) {
      box(cradle, m.brass, [0, 0.111, z], [0.517, 0.123, 0.088], 0);
    }
    prizeBoat(group(cradle, [0, 0.224, 0]));
  }
  for (let j = 0; j < 5; j++) {
    box(p, m.oxide, [0, -0.841, -1.584 + j * 0.812], [1.546, 0.124, 0.115], 0.019);
  }
  gantry(p);
  plated(p, [
    [1.493, 0.92, 0.79, -0.706], [1.997, 1.317, 1.088, -0.969],
    [2.374, 1.361, 1.022, -0.969], [2.747, 1.219, 0.923, -0.893],
  ], { bands: [1], course: 0.504, pitch: 0.061 });
  bridge(p, [0.226, 1.032, 2.212], 0.637, 11);
  mast(p, [0.684, 1.124, 2.082], 0.563);
  mast(p, [-0.426, 1.031, 2.132], 0.357);
  thrustBlock(p, 1.086, 0.582, 0.422, 3);
  // Pair of armoured fuel saddles framing the roof of the drive block.
  for (const s of sides) {
    const g = group(p, [s * 0.871, 1.102, 3.506]);
    plated(g, [[-0.611, 0.204, 0.138, -0.376], [-0.307, 0.42, 0.313, -0.328],
      [0.177, 0.442, 0.332, -0.307], [0.642, 0.308, 0.217, -0.349]],
      { bands: [0], pitch: 0.063, lift: 0.023, course: 0.287 });
    for (let j = 0; j < 3; j++) {
      const x = s * (0.469 + j * 0.061);
      pipe(g, m.copper, [[s * 0.25, 0.148, -0.162], [x, 0.161, -0.011],
        [x, 0.105, 0.285], [s * 0.22, 0.019, 0.411]], 0.025);
    }
  }
  return p;
}
