import { m, group, block, box, cyl, beam, hub, near, keep } from './kit.js';

// The hooked outer spar rides above a bare truss with an exposed return rod.
// The terminal shoe faces inwards, towards the mate on the opposite side.
export function claw(parent, s, length, w) {
  const p = group(parent);
  p.scale.set(w, w, length / 3);
  const x = -s * 0.31;
  keep(block(p, m.iron, [
    [-2.83, 0.105, -0.12, -0.33, x], [-2.47, 0.18, 0.07, -0.22, x],
    [-1.55, 0.21, 0.21, -0.11], [-0.3, 0.24, 0.29, -0.04], [0.22, 0.17, 0.14, -0.15],
  ]));
  block(p, m.red, [[-2.46, 0.175, 0.09, -0.185, x], [-1.63, 0.228, 0.245, -0.085]]);
  block(p, m.steel, [[-1.56, 0.235, 0.236, -0.075], [-0.42, 0.256, 0.315, 0]]);
  box(p, m.oxide, [s * 0.237, 0.15, -0.98], [0.066, 0.115, 0.87], 0, [-0.06, 0, 0]);
  for (const z of [-1.29, -1.18, -1.07]) box(p, m.bone, [s * 0.262, 0.138, z], [0.04, 0.121, 0.044], 0);
  keep(beam(p, m.plate, [0, -0.1, 0], [0, -0.46, -1.17], 0.097));
  keep(beam(p, m.plate, [0, -0.46, -1.17], [x, -0.57, -2.66], 0.081));
  keep(beam(p, m.dark, [x, -0.56, -2.65], [x, -0.12, -2.64], 0.113));
  beam(p, m.copper, [0, -0.1, -1.72], [0, -0.46, -1.15], 0.057);
  beam(p, m.brass, [0, -0.32, -0.72], [0, -0.085, -1.38], 0.041);
  keep(block(p, m.steel, [
    [-3, 0.044, -0.36, -0.49, x * 1.82], [-2.71, 0.161, -0.44, -0.66, x * 1.32],
    [-2.44, 0.108, -0.42, -0.61, x],
  ]));
  hub(p, [s * 0.17, 0, 0], 0.34).rotation.y *= s;
  hub(p, [s * 0.16, 0.065, -1.575], 0.159).rotation.y *= s;
  cyl(p, m.brass, [x, -0.485, -2.67], 0.11, 0.33, 'x', 8);
  near(box(p, m.amber, [x, -0.206, -2.838], [0.158, 0.058, 0.034], 0));
}
