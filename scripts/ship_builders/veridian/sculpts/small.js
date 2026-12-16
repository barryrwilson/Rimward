// Survey craft in the Combine's compact register. -Z is the nose, +Y the roof.
// Shoulder pivots, sample interfaces and optics all use the same ferrule pattern.
import * as T from 'three';
import { M, mesh, group, box, block, loft, cyl, ball, ring, beam, mark, badge } from './kit.js';

const pi = Math.PI,
  tau = 2 * pi,
  lr = [-1, 1],
  dorsal = [-pi / 2, 0, 0],
  bow = [0, pi, 0];
const side = (s) => [0, (s * pi) / 2, 0];
// A short serial stroke with a single readout and shoulder key.
function data(p, loc, rot, span, lit = true) {
  const q = group(p, loc, rot);
  box(q, M.rubber, [0, 0, 0], [span, 0.074, 0.023], 0.006);
  box(q, M.brass, [-span * 0.367, 0.003, 0.013], [span * 0.145, 0.036, 0.014], 0.002);
  for (let j = 0; j < 7; j++)
    box(
      q,
      j === 6 && lit ? M.mint : M.steel,
      [span * (-0.159 + j * 0.089), 0, 0.013],
      [span * (j % 3 === 0 ? 0.062 : 0.031), 0.041, 0.018],
      0,
    );
}
function pivot(p, name, where) {
  const g = group(p, where);
  g.userData.joint = { name };
  return g;
}
function indexed(p, n, fn, offset = 0) {
  for (let i = 0; i < n; i++) fn(group(p, null, [0, 0, ((i + offset) * tau) / n]), i);
}
// Annular seats, with a proper inner wall and visible backs.
function sleeve(p, m, z, inner, outer, depth, n = 32) {
  const profile = [
    [inner, -1],
    [outer, -1],
    [outer, 1],
    [inner, 1],
    [inner, -1],
  ].map(([r, y]) => new T.Vector2(r, y * depth * 0.5));
  function sleeveGeometry(steps) {
    const g = new T.LatheGeometry(profile, steps).rotateX(pi / 2);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    g.dispose();
    return flat;
  }
  const flat = sleeveGeometry(n);
  flat.userData.retessellate = (lod) => (lod ? sleeveGeometry(Math.min(n, lod === 1 ? 16 : 10)) : flat);
  return mesh(p, flat, m, [0, 0, z]);
}
function studs(p, z, r, n, d = 0.016) {
  indexed(
    p,
    n,
    (q) => {
      cyl(q, M.black, [0, r, z], d * 1.5, d, 'z', 8);
      cyl(q, M.brass, [0, r, z - Math.sign(z || 1) * 0.1 * d], d, 1.3 * d, 'z', 6);
    },
    0.5,
  );
}
function vent(p, loc, w, d, n, rot = dorsal) {
  const g = group(p, loc, rot);
  block(g, M.steel, [0, 0, -0.011], [w, d, 0.033], 0.025, 0.003);
  block(g, M.black, [0, 0, 0.005], [w - 0.025, d - 0.025, 0.019], 0.016, 0.003);
  for (let i = 0; i < n; i++)
    box(
      g,
      i === 0 ? M.brass : M.dark,
      [0, (d - 0.061) * ((i + 0.5) / n - 0.5), 0.019],
      [w - 0.06, ((d - 0.05) * 0.63) / n, 0.019],
      0,
      [-0.26, 0, 0],
    );
}
function service(p, loc, w, h, rot = dorsal, m = M.alloy, code = null) {
  const g = group(p, loc, rot);
  const c = Math.min(w, h) * 0.12;
  block(g, M.black, [0, 0, -0.015], [w, h, 0.052], c, 0.005);
  block(g, m, [0, 0, 0.011], [w - 0.028, h - 0.028, 0.022], c * 0.85, 0.005);
  for (const i of lr)
    for (const j of lr) {
      const x = i * (w / 2 - 0.05),
        y = j * (h / 2 - 0.04);
      cyl(g, M.dark, [x, y, 0.022], 0.012, 0.008, 'z', 8);
      cyl(g, M.steel, [x, y, 0.027], 0.007, 0.006, 'z', 6);
    }
  if (code)
    mark(
      g,
      code,
      [0, 0, 0.024],
      Math.min(w * 0.57, h * 0.83),
      Math.min(h * 0.3, 0.078),
      [0, 0, 0],
      m === M.alloy ? '#1a2828' : '#d7ded0',
    );
}
function socket(p, loc, rad) {
  const g = group(p, loc, dorsal);
  cyl(g, M.rubber, [0, 0, 0.003], rad, 0.066, 'z', 16);
  cyl(g, M.brass, [0, 0, 0.034], rad * 0.91, 0.032, 'z', 16);
  cyl(g, M.dark, [0, 0, 0.055], rad * 0.84, 0.045, 'z', 12);
  cyl(g, M.steel, [0, 0, 0.082], rad * 0.6, 0.028, 'z', 6);
  cyl(g, M.black, [0, 0, 0.095], rad * 0.23, 0.02, 'z', 6);
}
function opto(p, loc, r) {
  const g = group(p, loc);
  g.scale.setScalar(r);
  cyl(g, M.steel, [0, 0, 0], 1, 0.48, 'z', 12);
  cyl(g, M.black, [0, 0, -0.27], 0.94, 0.25, 'z', 24);
  sleeve(g, M.brass, -0.45, 0.8, 0.93, 0.2, 24);
  sleeve(g, M.dark, -0.53, 0.72, 0.81, 0.23, 24);
  cyl(g, M.optic, [0, 0, -0.392], 0.73, 0.08, 'z', 32);
  ball(g, M.emerald, [0, 0, -0.446], [0.59, 0.59, 0.15]);
  ring(g, M.mint, [0, 0, -0.545], 0.43, 0.037);
  ball(g, M.light, [0, 0, -0.59], [0.17, 0.17, 0.032]);
  ball(g, M.glass, [0, 0, -0.49], [0.71, 0.71, 0.22]);
}
function thrust(p, loc, r) {
  const g = group(p, loc);
  g.scale.setScalar(r);
  cyl(g, M.hull, [0, 0, -0.115], 0.97, 0.49, 'z', 12, 1.01);
  cyl(g, M.black, [0, 0, 0.175], 1.02, 0.28, 'z', 32, 0.84);
  sleeve(g, M.brass, 0.16, 0.91, 0.982, 0.054, 24);
  sleeve(g, M.steel, 0.38, 0.71, 0.903, 0.2, 24);
  sleeve(g, M.dark, 0.477, 0.668, 0.79, 0.34, 24);
  sleeve(g, M.black, 0.536, 0.603, 0.738, 0.288, 24);
  indexed(g, 12, (q, i) => {
    box(q, M.steel, [0, 0.847, 0.367], [0.104, 0.11, 0.356], 0, [0.17, 0, 0]);
    box(q, i % 3 ? M.hull : M.brass, [0, 0.73, 0.577], [0.293, 0.1, 0.32], 0, [0.094, 0, 0]);
  });
  cyl(g, M.engine, [0, 0, 0.325], 0.704, 0.06, 'z', 32);
  ring(g, M.light, [0, 0, 0.38], 0.406, 0.06);
  cyl(g, M.cyan, [0, 0, 0.38], 0.295, 0.11, 'z', 16);
}
// Pilot module. Glass set under a projecting visor with narrow metal mullions.
const dashboard = new T.MeshStandardMaterial({
  color: 0x16403b,
  emissive: 0x2a8c70,
  emissiveIntensity: 0.65,
  roughness: 0.14,
  metalness: 0.17,
});
dashboard.name = 'InstrumentLight';
function cockpit(p, loc, scale = 1, role = 'light') {
  const g = group(p, loc);
  g.scale.setScalar(scale);
  loft(g, M.hull, [
    [-0.96, 0.86, 0.16, 0.025],
    [-0.47, 1.26, 0.36, 0.12],
    [0.5, 1.26, 0.36, 0.12],
    [0.77, 1.09, 0.22, 0.06],
  ]);
  loft(g, M.black, [
    [-0.716, 0.83, 0.1, 0.139],
    [-0.198, 1.138, 0.454, 0.302],
    [0.47, 1.16, 0.49, 0.31],
    [0.62, 1.02, 0.29, 0.26],
  ]);
  loft(g, M.optic, [
    [-0.765, 0.851, 0.14, 0.184, 0.16],
    [-0.292, 1.19, 0.459, 0.314, 0.167],
    [0.27, 1.19, 0.426, 0.313, 0.19],
    [0.43, 1.13, 0.39, 0.315, 0.19],
  ]);
  loft(g, M.dark, [
    [-0.402, 0.84, 0.042, 0.487],
    [-0.16, 1.11, 0.11, 0.56],
    [0.44, 1.11, 0.11, 0.56],
    [0.69, 1.04, 0.17, 0.43],
    [0.89, 0.9, 0.23, 0.166],
  ]);
  service(g, [0, 0.614, 0.154], 0.61, 0.45, dorsal, M.hull);
  for (const s of lr) {
    // The aperture follows the actual edge of the chamfered glass.
    beam(g, M.black, [s * 0.411, 0.254, -0.769], [s * 0.531, 0.551, -0.294], 0.036);
    beam(g, M.steel, [s * 0.406, 0.266, -0.778], [s * 0.526, 0.562, -0.296], 0.016);
    beam(g, M.dark, [s * 0.589, 0.466, -0.303], [s * 0.59, 0.446, 0.301], 0.032);
    beam(g, M.brass, [s * 0.604, 0.479, -0.294], [s * 0.606, 0.458, 0.126], 0.008);
    beam(g, M.dark, [s * 0.427, 0.239, -0.769], [s * 0.583, 0.303, -0.3], 0.023);
    beam(g, M.steel, [s * 0.438, 0.239, -0.77], [s * 0.61, 0.298, -0.292], 0.011);
    // Side sill and canopy catch.
    block(g, M.black, [s * 0.594, 0.285, -0.058], [0.038, 0.045, 0.383], 0.012, 0.004);
    box(g, M.brass, [s * 0.614, 0.286, 0.057], [0.015, 0.016, 0.074], 0.002);
    box(g, dashboard, [s * 0.615, 0.294, -0.087], [0.008, 0.011, 0.151], 0);
    box(g, M.steel, [s * 0.607, 0.379, -0.236], [0.024, 0.166, 0.026], 0.005, [-0.19, 0, 0]);
    for (let j = 0; j < 3; j++)
      box(g, dashboard, [s * 0.599, 0.36, -0.141 + j * 0.073], [0.014, 0.021, 0.045], 0);
    box(g, M.black, [s * 0.575, 0.306, 0.19], [0.067, 0.348, 0.071], 0.011, [-0.18, 0, 0]);
    box(g, M.steel, [s * 0.59, 0.306, 0.19], [0.05, 0.302, 0.033], 0.009, [-0.18, 0, 0]);
    box(g, M.mint, [s * 0.638, 0.202, -0.107], [0.028, 0.015, 0.224], 0.003);
    block(g, M.green, [s * 0.605, 0.145, 0.015], [0.087, 0.124, 0.97], 0.031, 0.008);
    block(g, M.steel, [s * 0.584, 0.324, 0.431], [0.094, 0.387, 0.298], 0.042, 0.015);
    box(g, M.brass, [s * 0.625, 0.299, 0.409], [0.026, 0.188, 0.054], 0.006);
    box(g, M.amber, [s * 0.532, 0.124, -0.509], [0.052, 0.029, 0.077], 0.008);
  }
  beam(g, M.black, [-0.412, 0.25, -0.765], [0.412, 0.25, -0.765], 0.026);
  beam(g, M.dark, [0, 0.254, -0.777], [0, 0.518, -0.361], 0.019);
  beam(g, M.black, [-0.504, 0.489, -0.404], [0.504, 0.489, -0.404], 0.021);
  const panel = group(g, [0, 0.317, -0.666], [-pi / 2 + 0.549, 0, 0]);
  for (const s of lr) {
    block(panel, M.black, [s * 0.221, -0.043, 0.001], [0.37, 0.035, 0.023], 0.009, 0.002);
    block(panel, M.brass, [s * 0.309, -0.04, 0.012], [0.112, 0.011, 0.009], 0.003, 0.002);
    for (let i = 0; i < 6; i++) {
      const lead = s * (0.089 + 0.049 * i);
      box(panel, i === 1 ? M.mint : dashboard, [lead, 0.007, 0.003], [0.032, 0.014, 0.009], 0);
      box(panel, dashboard, [lead, 0.036, 0.002], [0.013, ((i % 3) + 1) * 0.006, 0.008], 0);
    }
    if (role === 'cutter') {
      beam(g, M.black, [s * 0.28, 0.269, -0.759], [s * 0.358, 0.493, -0.397], 0.017);
      box(g, M.hull, [s * 0.556, 0.167, -0.242], [0.223, 0.113, 0.483], 0.022);
      box(g, M.black, [s * 0.66, 0.169, -0.24], [0.033, 0.074, 0.321], 0.003);
      for (let j = 0; j < 4; j++)
        box(
          g,
          j === 2 ? M.mint : M.steel,
          [s * 0.681, 0.171, -0.344 + 0.069 * j],
          [0.013, 0.038, 0.047],
          0.002,
        );
      socket(g, [s * 0.441, 0.611, 0.146], 0.077);
    } else if (role === 'ace') {
      beam(g, M.alloy, [s * 0.425, 0.277, -0.75], [s * 0.517, 0.486, -0.411], 0.013);
      box(g, M.teal, [s * 0.445, 0.61, 0.158], [0.07, 0.022, 0.461], 0.004);
    }
  }
  data(g, [0, 0.64, 0.028], dorsal, 0.338, false);
  for (const s of lr) {
    box(g, M.hull, [s * 0.341, 0.56, 0.463], [0.078, 0.073, 0.217], 0.01, [0.315, 0, 0]);
    box(g, M.brass, [s * 0.341, 0.595, 0.413], [0.035, 0.027, 0.092], 0.006, [0.315, 0, 0]);
    mark(g, '03', [s * 0.632, 0.369, 0.485], 0.15, 0.096, side(s));
  }
}
// Twin detachable cylinders. The restraints cross the shell at two pitches.
function sample(p, s) {
  const q = group(p, [s * 0.82, -0.316, 0.541]);
  block(q, M.dark, [-s * 0.17, 0.14, 0], [0.4, 0.36, 1.49], 0.071, 0.023);
  cyl(q, M.black, [0, 0, 0], 0.284, 1.761, 'z', 12);
  cyl(q, M.alloy, [0, 0, 0.05], 0.307, 1.221, 'z', 12);
  cyl(q, M.green, [0, 0, -0.668], 0.303, 0.203, 'z', 12);
  cyl(q, M.steel, [0, 0, 0.775], 0.293, 0.14, 'z', 12);
  for (const j of lr) {
    cyl(q, M.black, [0, 0, 0.515 * j], 0.321, 0.112, 'z', 12);
    cyl(q, M.brass, [0, 0, 0.515 * j], 0.329, 0.051, 'z', 12);
    block(q, M.dark, [s * 0.253, 0.028, 0.515 * j], [0.218, 0.223, 0.156], 0.053, 0.01);
    cyl(q, M.steel, [s * 0.357, 0.026, 0.515 * j], 0.061, 0.034, 'x', 8);
    cyl(q, M.black, [s * 0.373, 0.026, 0.515 * j], 0.031, 0.021, 'x', 6);
    cyl(q, M.hull, [0, 0, j * 0.878], 0.254, 0.06, 'z', 12);
    cyl(q, M.rubber, [0, 0, j * 0.922], 0.159, 0.058, 'z', 8);
  }
  service(q, [s * 0.303, 0.01, 0.03], 0.636, 0.204, side(s), M.green);
  mark(q, s === -1 ? 'S071' : 'S072', [s * 0.328, 0.008, 0.03], 0.326, 0.091, side(s));
  opto(q, [0, 0, -0.956], 0.103);
}
function light(root) {
  // Long, narrow pressure spine with an underslung optics bearing.
  loft(root, M.black, [
    [-2.46, 0.72, 0.54, -0.15],
    [-1.64, 0.94, 0.91, -0.06],
    [1.97, 1.21, 0.92, -0.04],
    [2.63, 0.95, 0.59, 0.005],
  ]);
  loft(root, M.hull, [
    [-1.815, 0.812, 0.47, -0.034],
    [-1.32, 1.362, 1.022, 0.017, 0.3],
    [0.24, 1.362, 1.022, 0.017, 0.3],
    [0.658, 1.22, 0.79, 0],
  ]);
  cockpit(root, [0, 0.403, -0.726], 0.885);
  block(root, M.green, [0, -0.414, 0.029], [0.796, 0.389, 2.95], 0.13, 0.03);
  vent(root, [0, -0.609, 0.219], 0.502, 0.78, 11, [pi / 2, 0, 0]);
  block(root, M.dark, [0, 0.151, 0.936], [1.258, 0.767, 1.058], 0.128, 0.031);
  service(root, [0, 0.534, 0.939], 0.92, 0.864, dorsal, M.alloy, 'VC–14');
  const scanner = pivot(root, 'Parallax_Scan', [0, -0.08, -2.184]);
  cyl(root, M.steel, [0, -0.14, -2.184], 0.378, 0.626, 'y', 16);
  cyl(root, M.brass, [0, 0.163, -2.184], 0.393, 0.075, 'y', 16);
  loft(scanner, M.green, [
    [-0.962, 1.54, 0.75, 0.035],
    [-0.59, 1.872, 1.011, 0.035],
    [-0.053, 1.874, 1.014, 0.035],
    [0.098, 1.395, 0.88, 0.023],
  ]);
  block(scanner, M.black, [0, 0.066, -0.959], [1.482, 0.566, 0.126], 0.14, 0.017);
  block(scanner, M.optic, [0, 0.066, -1.019], [1.38, 0.438, 0.034], 0.084, 0.007);
  loft(scanner, M.hull, [
    [-1.164, 1.415, 0.105, 0.384],
    [-0.714, 1.962, 0.34, 0.45, 0.38],
    [-0.059, 1.962, 0.34, 0.45, 0.38],
    [0.096, 1.493, 0.267, 0.451],
  ]);
  loft(scanner, M.dark, [
    [-1.125, 1.348, 0.109, -0.31],
    [-0.681, 1.987, 0.391, -0.34, 0.38],
    [-0.055, 1.981, 0.391, -0.34, 0.38],
    [0.065, 1.41, 0.226, -0.38],
  ]);
  opto(scanner, [0, 0.066, -1.054], 0.253);
  badge(scanner, [0, 0.622, -0.419], 0.363, dorsal);
  for (const s of lr) {
    opto(scanner, [s * 0.454, 0.089, -1.048], 0.145);
    box(scanner, M.emerald, [s * 0.443, -0.091, -1.046], [0.307, 0.023, 0.031], 0.006);
    block(scanner, M.alloy, [s * 0.885, 0.035, -0.387], [0.32, 0.62, 0.621], 0.096, 0.022);
    service(scanner, [s * 1.045, 0.036, -0.375], 0.504, 0.313, side(s), M.green);
    mark(scanner, '14', [s * 1.069, 0.053, -0.373], 0.212, 0.144, side(s));
    data(scanner, [s * 0.576, -0.534, -0.381], [pi / 2, 0, 0], 0.392, false);
    cyl(scanner, M.dark, [s * 0.976, -0.343, -0.296], 0.105, 0.081, 'x', 8);
    cyl(scanner, M.brass, [s * 1.022, -0.343, -0.296], 0.074, 0.02, 'x', 12);
    cyl(scanner, M.black, [s * 1.036, -0.343, -0.296], 0.048, 0.017, 'x', 6);
    block(scanner, M.steel, [s * 0.817, 0.481, -0.383], [0.326, 0.124, 0.457], 0.035, 0.014);
    data(scanner, [s * 0.985, 0.483, -0.396], side(s), 0.341, false);
    data(scanner, [s * 0.373, 0.615, -0.106], dorsal, 0.23);
    box(scanner, M.brass, [s * 0.721, 0.035, -0.952], [0.091, 0.274, 0.164], 0.019);
    box(scanner, M.light, [s * 0.651, -0.328, -1.066], [0.102, 0.042, 0.054], 0.005);
    box(scanner, M.dark, [s * 0.635, 0.617, -0.411], [0.161, 0.029, 0.417], 0.009);
    box(scanner, M.brass, [s * 0.634, 0.634, -0.458], [0.04, 0.019, 0.198], 0.003);
  }
  for (const s of lr) {
    sample(root, s);
    block(root, M.hull, [s * 0.636, 0.205, 0.92], [0.145, 0.425, 1.133], 0.06, 0.013);
    service(root, [s * 0.709, 0.209, 0.961], 0.904, 0.356, side(s), M.dark);
    data(root, [s * 0.732, 0.246, 0.998], side(s), 0.402);
    box(root, M.brass, [s * 0.727, 0.135, 0.918], [0.021, 0.023, 0.606], 0.004);
    for (const j of lr) {
      block(root, M.steel, [s * 0.69, 0.208, 0.925 + j * 0.461], [0.113, 0.368, 0.091], 0.012, 0.01);
      cyl(root, M.rubber, [s * 0.743, 0.288, 0.925 + j * 0.461], 0.03, 0.02, 'x', 8);
      cyl(root, M.brass, [s * 0.745, 0.092, 0.925 + j * 0.461], 0.025, 0.026, 'x', 6);
    }
    block(root, M.steel, [s * 0.667, 0.069, -0.184], [0.08, 0.243, 0.234], 0.017, 0.008);
    data(root, [s * 0.706, 0.114, -0.183], side(s), 0.171, false);
    box(root, M.black, [s * 0.679, 0.046, -0.812], [0.021, 0.034, 0.389], 0.005);
    cyl(root, M.steel, [s * 0.658, -0.053, -1.343], 0.121, 0.086, 'x', 8);
    cyl(root, M.dark, [s * 0.702, -0.053, -1.343], 0.089, 0.012, 'x', 12);
    cyl(root, M.brass, [s * 0.712, -0.053, -1.343], 0.049, 0.017, 'x', 6);
    // The vanes sweep about real pins on the two shoulder brackets.
    block(root, M.steel, [s * 0.706, 0.104, -0.819], [0.68, 0.39, 0.716], 0.091, 0.018);
    cyl(root, M.black, [s * 0.93, 0.213, -0.819], 0.227, 0.453, 'y', 16);
    socket(root, [s * 0.93, 0.434, -0.819], 0.219);
    data(root, [s * 1.05, 0.047, -0.819], side(s), 0.455);
    box(root, M.dark, [s * 0.84, 0.059, -1.177], [0.278, 0.146, 0.034], 0.014);
    for (let j = 0; j < 3; j++)
      box(
        root,
        j === 1 ? M.amber : M.steel,
        [s * (0.761 + 0.077 * j), 0.051, -1.192],
        [0.046, 0.078, 0.019],
        0.003,
      );
    const g = pivot(root, 'Parallax_Vane_' + (s < 0 ? 'L' : 'R'), [s * 0.93, 0.257, -0.819]);
    block(g, M.hull, [s * 0.813, 0.01, 0], [1.68, 0.205, 0.421], 0.086, 0.021);
    block(g, M.green, [s * 0.908, -0.029, -0.197], [1.188, 0.191, 0.129], 0.046, 0.009);
    block(g, M.alloy, [s * 0.876, 0.112, 0.012], [1.185, 0.075, 0.338], 0.029, 0.009);
    box(g, M.black, [s * 0.898, 0.15, 0.004], [0.862, 0.012, 0.123], 0.002);
    for (let i = 0; i < 8; i++) {
      box(g, M.steel, [s * (0.541 + i * 0.1), 0.16, 0.002], [0.079, 0.012, 0.102], 0);
      box(g, M.brass, [s * (0.541 + i * 0.1), 0.15, -0.115], [0.02, 0.01, i % 3 === 0 ? 0.06 : 0.028], 0);
    }
    block(g, M.steel, [s * 1.621, 0.021, -0.066], [0.252, 0.307, 0.764], 0.095, 0.016);
    block(g, M.dark, [s * 1.621, 0.021, -0.221], [0.294, 0.351, 0.328], 0.107, 0.014);
    opto(g, [s * 1.621, 0.021, -0.45], 0.112);
    cyl(g, M.black, [s * 1.621, 0.021, 0.375], 0.084, 0.239, 'z', 10);
    cyl(g, M.brass, [s * 1.621, 0.021, 0.536], 0.023, 0.261, 'z', 8);
    box(g, s === 1 ? M.emerald : M.signal, [s * 1.759, 0.058, -0.208], [0.041, 0.082, 0.081], 0.006);
  }
  block(root, M.black, [0, -0.01, 1.644], [1.446, 1.035, 0.264], 0.207, 0.029);
  block(root, M.steel, [0, -0.01, 1.635], [1.469, 1.052, 0.072], 0.232, 0.011);
  loft(root, M.hull, [
    [1.736, 1.64, 0.926, 0.024],
    [2.062, 1.974, 1.156, 0.011, 0.271],
    [2.785, 1.974, 1.156, 0.011, 0.271],
    [2.972, 1.674, 0.965, 0.01],
  ]);
  for (const s of lr) {
    block(root, M.alloy, [s * 0.965, 0.036, 2.37], [0.117, 0.561, 0.719], 0.055, 0.012);
    vent(root, [s * 1.024, 0.043, 2.39], 0.457, 0.319, 6, side(s));
    thrust(root, [s * 0.425, 0.005, 2.993], 0.414);
    vent(root, [s * 0.331, 0.591, 2.423], 0.397, 0.64, 8);
    box(root, M.green, [s * 0.644, 0.579, 2.433], [0.078, 0.031, 0.634], 0.008);
    block(root, M.black, [s * 0.89, 0.286, 1.991], [0.124, 0.158, 0.23], 0.03, 0.016);
    cyl(root, M.brass, [s * 0.948, 0.286, 1.991], 0.049, 0.035, 'x', 8);
    box(root, M.steel, [s * 0.845, -0.393, 2.432], [0.155, 0.028, 0.625], 0.007, [0, 0, (s * pi) / 4]);
    data(root, [s * 0.849, 0.418, 2.391], [0, s * pi * 0.5, s * pi * 0.25, 'ZXY'], 0.571);
    cyl(root, M.black, [s * 0.706, 0.272, 2.954], 0.062, 0.04, 'z', 8);
    cyl(root, M.steel, [s * 0.706, 0.272, 2.989], 0.037, 0.047, 'z', 8);
    box(root, M.amber, [s * 0.717, -0.223, 2.952], [0.128, 0.044, 0.069], 0.011);
  }
  block(root, M.dark, [0, 0.58, 2.425], [0.202, 0.124, 0.77], 0.039, 0.015);
  for (let i = 0; i < 3; i++) box(root, M.steel, [0, 0.642, 2.217 + i * 0.195], [0.121, 0.011, 0.122], 0.004);
  cyl(root, M.black, [0.389, 0.599, 1.958], 0.082, 0.24, 'y', 12);
  cyl(root, M.steel, [0.389, 0.862, 1.958], 0.018, 0.406, 'y', 8);
  cyl(root, M.amber, [0.389, 1.073, 1.958], 0.019, 0.039, 'y', 8);
}
export function small(id) {
  const root = new T.Group();
  ({ light, ace, cutter })[id](root);
  // The two compact scouts can retain their close-up instrument and panel bevels.
  // Keep the repeating nozzle vanes flat at every distance.
  if (id !== 'cutter')
    root.traverse((o) => {
      if (o.geometry?.type === 'BoxGeometry') o.geometry.userData.keepBevel = true;
    });
  return root;
}

// Patent Zero. The moving leaves run on radial guides in two offset planes.
// Their outer ends travel into the black annulus behind the front casting.
function diaphragm(p) {
  const body = group(p, [0, 0, -3.25]);
  cyl(body, M.hull, [0, 0, 0.187], 0.855, 0.57, 'z', 12, 1.006);
  cyl(body, M.black, [0, 0, -0.104], 0.866, 0.132, 'z', 36);
  sleeve(body, M.steel, -0.137, 0.716, 0.911, 0.232, 12);
  sleeve(body, M.black, -0.207, 0.697, 0.83, 0.139, 32);
  cyl(body, M.green, [0, 0, -0.172], 0.701, 0.051, 'z', 32);
  cyl(body, M.optic, [0, 0, -0.21], 0.556, 0.034, 'z', 32);
  ring(body, M.emerald, [0, 0, -0.218], 0.507, 0.029);
  ring(body, M.mint, [0, 0, -0.221], 0.437, 0.012);
  ball(body, M.emerald, [0, 0, -0.223], [0.347, 0.347, 0.04]);
  ball(body, M.light, [0, 0, -0.264], [0.153, 0.153, 0.022]);
  ball(body, M.glass, [0, 0, -0.216], [0.576, 0.576, 0.085]);
  indexed(body, 10, (q, i) => {
    const g = pivot(q, 'Patent_Leaf_' + i, [0, 0.54, -0.312 - (i % 2) * 0.031]);
    const face = new T.Shape();
    face.moveTo(-0.147, 0);
    face.lineTo(0.025, -0.033);
    face.lineTo(0.18, 0.026);
    face.lineTo(0.201, 0.257);
    face.lineTo(0.157, 0.316);
    face.lineTo(-0.113, 0.316);
    face.lineTo(-0.19, 0.275);
    face.closePath();
    mesh(g, new T.ExtrudeGeometry(face, { depth: 0.018, bevelEnabled: false }), i % 2 ? M.steel : M.hull);
    box(g, M.brass, [-0.079, -0.003, -0.004], [0.119, 0.015, 0.011], 0, [0, 0, -0.185]);
    box(g, M.black, [0.065, 0.176, -0.004], [0.032, 0.157, 0.013], 0, [0, 0, -0.37]);
  });
  sleeve(body, M.dark, -0.375, 0.552, 0.933, 0.048, 32);
  sleeve(body, M.steel, -0.395, 0.57, 0.82, 0.034, 32);
  sleeve(body, M.black, -0.406, 0.596, 0.75, 0.031, 32);
  sleeve(body, M.brass, -0.427, 0.609, 0.627, 0.016, 32);
  studs(body, -0.414, 0.783, 12, 0.018);
  indexed(body, 12, (q, i) => {
    block(q, i % 3 === 0 ? M.white : M.alloy, [0, 0.866, -0.286], [0.432, 0.121, 0.356], 0.035, 0.012);
    block(q, M.hull, [0, 0.865, -0.459], [0.093, 0.094, 0.061], 0.024, 0.006);
    cyl(q, M.black, [0, 0.865, -0.496], 0.032, 0.033, 'z', 8);
    cyl(q, i % 3 === 0 ? M.mint : M.brass, [0, 0.865, -0.512], 0.021, 0.009, 'z', 8);
    for (let j = -2; j <= 2; j++)
      box(
        q,
        j === 0 ? M.mint : M.steel,
        [j * 0.046, 0.67, -0.427],
        [0.014, j === 0 ? 0.052 : 0.027, 0.017],
        0,
      );
  });
}
function ace(root) {
  diaphragm(root);
  loft(root, M.green, [
    [-3.02, 1.78, 1.775, 0, 0.302],
    [-2.65, 1.898, 1.864, 0, 0.305],
    [-1.78, 1.948, 1.615, 0.022, 0.304],
    [-1.541, 1.77, 1.49, 0.047, 0.306],
  ]);
  loft(root, M.black, [
    [-1.72, 1.783, 1.502, 0.022, 0.289],
    [-1.31, 2.03, 1.473, 0.023, 0.261],
    [0.615, 1.56, 1.142, 0.145, 0.267],
    [1.09, 1.097, 0.64, 0.15, 0.24],
    [1.73, 0.776, 0.43, 0.093, 0.19],
  ]);
  loft(root, M.hull, [
    [-1.54, 1.864, 1.447, 0.018, 0.252],
    [-1.351, 1.988, 1.521, 0.039, 0.275],
    [0.239, 1.683, 1.342, 0.084, 0.22],
    [0.859, 1.139, 0.896, 0.153],
    [1.507, 0.885, 0.72, 0.113],
    [2.02, 0.489, 0.473, 0.113],
  ]);
  // Raised spine, cockpit glass and tapered stern interlock.
  loft(root, M.hull, [
    [-3.24, 0.624, 0.119, 0.912],
    [-2.62, 0.841, 0.194, 0.891],
    [-1.769, 1.009, 0.163, 0.811],
    [-1.181, 1.12, 0.286, 0.74],
    [-0.141, 0.91, 0.239, 0.719],
  ]);
  cockpit(root, [0, 0.747, -0.608], 0.986, 'ace');
  loft(root, M.green, [
    [0.061, 0.93, 0.224, 1.01],
    [0.338, 1.032, 0.421, 0.97],
    [1.553, 0.716, 0.515, 0.407],
    [2.064, 0.34, 0.235, 0.216],
  ]);
  badge(root, [0, 0.975, -2.415], 0.351, [-pi / 2 + 0.116, 0, 0]);
  vent(root, [0, -0.719, -1.062], 0.49, 0.768, 9, [pi / 2 + 0.091, 0, 0]);
  block(root, M.black, [0, 0.129, 2.013], [0.444, 0.393, 0.099], 0.135, 0.011);
  block(root, M.steel, [0, 0.129, 2.062], [0.388, 0.286, 0.031], 0.083, 0.005);
  block(root, M.optic, [0, 0.129, 2.087], [0.319, 0.169, 0.027], 0.037, 0.007);
  box(root, M.amber, [0, 0.129, 2.103], [0.151, 0.041, 0.026], 0.007);
  // A narrow service chase follows the spine at the rake of the bonnet.
  const stern = group(root, [0, 0.878, 1.041], [0.409, 0, 0]);
  vent(stern, [0, 0.004, 0], 0.406, 0.735, 9);
  data(stern, [0, 0.007, 0.496], dorsal, 0.291);
  for (const s of lr) {
    box(stern, M.dark, [s * 0.253, 0.01, 0.029], [0.036, 0.035, 1.069], 0.004);
    box(stern, M.brass, [s * 0.253, 0.033, -0.362], [0.026, 0.012, 0.173], 0.002);
  }
  for (const s of lr) {
    // A single satin shell on each side of the lens. A gap between
    // shell and keel exposes the dark honey-green optical barrel.
    const cut = 0.312;
    loft(root, M.alloy, [
      [-3.13, 0.232, 0.68, 0.013, 0.289, s * 0.876],
      [-2.63, 0.37, 0.946, 0.047, cut, s * 0.989],
      [-1.826, 0.49, 1.013, 0.077, cut, s * 1.075],
      [-1.676, 0.487, 1.003, 0.079, cut, s * 1.078],
      [-1.226, 0.366, 0.86, 0.088, cut, s * 1.107],
      [-0.694, 0.285, 0.448, 0.115, 0.276, s * 1.123],
    ]);
    loft(root, M.alloy, [
      [-2.996, 0.262, 0.188, 0.576, 0.25, s * 0.658],
      [-2.662, 0.409, 0.219, 0.677, 0.25, s * 0.716],
      [-1.627, 0.332, 0.201, 0.647, 0.285, s * 0.809],
      [-0.83, 0.171, 0.141, 0.57, 0.206, s * 0.863],
    ]);
    loft(root, M.dark, [
      [-2.905, 0.335, 0.229, -0.461, 0.23, s * 0.739],
      [-1.668, 0.728, 0.335, -0.47, 0.28, s * 0.934],
      [-0.583, 0.57, 0.261, -0.366, 0.23, s * 1.034],
    ]);
    box(root, M.hull, [s * 1.209, 0.062, -2.219], [0.084, 0.224, 0.713], 0.022, [0, 0.145 * s, 0]);
    box(root, M.optic, [s * 1.241, 0.062, -2.223], [0.075, 0.145, 0.676], 0.011, [0, 0.145 * s, 0]);
    for (let j = 0; j < 3; j++)
      box(
        root,
        j === 0 ? M.mint : M.emerald,
        [s * (1.247 + j * 0.026), 0.081, -2.43 + j * 0.174],
        [0.055, 0.053, 0.133],
        0.01,
        [0, 0.145 * s, 0],
      );
    // Drive yokes sweep through 15 degrees, cleaving the aft silhouette.
    block(root, M.steel, [s * 1.032, 0.041, -0.531], [0.796, 0.733, 0.662], 0.202, 0.024);
    cyl(root, M.dark, [s * 1.17, 0.067, -0.411], 0.348, 0.967, 'y', 16);
    socket(root, [s * 1.17, 0.547, -0.411], 0.336);
    for (const y of [-0.297, 0.287]) {
      cyl(root, M.black, [s * 1.17, y, -0.411], 0.358, 0.075, 'y', 24);
      cyl(root, M.brass, [s * 1.17, y, -0.411], 0.363, 0.021, 'y', 24);
    }
    const pivotFace = group(root, [s * 1.519, 0.047, -0.411], side(s));
    cyl(pivotFace, M.black, [0, 0, 0], 0.19, 0.076, 'z', 12);
    cyl(pivotFace, M.green, [0, 0, 0.027], 0.167, 0.064, 'z', 12);
    badge(pivotFace, [0, 0, 0.061], 0.197);
    const satin = group(root, [s * 1.23, 0.054, -2.224], [0, 0.159 * s, 0]);
    for (const j of lr)
      for (const k of lr) {
        cyl(satin, M.dark, [s * 0.016, 0.251 * j, 0.361 * k], 0.028, 0.037, 'x', 8);
        cyl(satin, M.steel, [s * 0.035, 0.251 * j, 0.361 * k], 0.012, 0.016, 'x', 6);
      }
    box(satin, M.dark, [s * 0.028, 0.18, -0.01], [0.03, 0.016, 0.693], 0);
    box(satin, M.teal, [s * 0.03, -0.156, 0.061], [0.021, 0.078, 0.589], 0.006);
    for (let j = 0; j < 4; j++)
      box(satin, M.brass, [s * 0.047, -0.156, 0.098 + j * 0.061], [0.018, 0.058, 0.025], 0);
    data(root, [s * 1.284, 0.111, -0.851], side(s), 0.256, false);
    socket(group(root, [s * 1.17, -0.406, -0.411], [pi, 0, 0]), [0, 0, 0], 0.263);
    const g = pivot(root, 'Patent_Drive_' + (s < 0 ? 'L' : 'R'), [s * 1.17, 0.063, -0.411]);
    loft(g, M.dark, [
      [-0.174, 0.592, 0.51, 0],
      [0.21, 0.736, 0.678, 0.007],
      [1.07, 0.911, 0.869, 0.025, 0.275, s * 0.143],
      [2.258, 0.978, 0.933, 0.134, 0.282, s * 0.258],
      [3.112, 1.077, 1.01, 0.262, 0.257, s * 0.338],
      [3.708, 1.105, 1.09, 0.267, 0.296, s * 0.396],
    ]);
    loft(g, M.alloy, [
      [0.406, 0.367, 0.27, 0.292, 0.233],
      [0.892, 0.68, 0.324, 0.438, 0.211, s * 0.101],
      [2.474, 0.84, 0.37, 0.726, 0.246, s * 0.289],
      [3.118, 0.871, 0.281, 0.797, 0.233, s * 0.333],
      [3.327, 0.827, 0.166, 0.771, 0.261, s * 0.363],
    ]);
    loft(g, M.green, [
      [0.609, 0.272, 0.155, -0.374, 0.28, s * 0.077],
      [1.23, 0.708, 0.299, -0.379, 0.213, s * 0.211],
      [2.71, 0.882, 0.321, -0.336, 0.242, s * 0.343],
      [3.291, 0.765, 0.254, -0.266, 0.201, s * 0.391],
    ]);
    // The ceramic tip slips aft along the outside of each drive.
    loft(g, M.hull, [
      [0.432, 0.247, 0.386, -0.047, 0.289, s * 0.37],
      [1.007, 0.321, 0.735, 0.05, 0.304, s * 0.554],
      [2.654, 0.425, 0.953, 0.216, 0.306, s * 0.794],
      [3.22, 0.32, 0.873, 0.248, 0.302, s * 0.838],
      [3.768, 0.223, 0.406, 0.352, 0.32, s * 0.918],
    ]);
    loft(g, M.teal, [
      [1.09, 0.047, 0.167, 0.023, 0.246, s * 0.703],
      [2.599, 0.081, 0.325, 0.178, 0.229, s * 0.965],
      [3.624, 0.062, 0.161, 0.293, 0.206, s * 1.002],
    ]);
    const serial = group(g, [s * 0.216, 0.763, 1.906], [-0.195, 0.096 * s, 0]);
    mark(serial, 'PT  0', [0, 0.046, 0.02], 0.479, 0.207, [-pi / 2, 0, pi], '#1a3533');
    const top = group(g, [s * 0.345, 0.959, 2.953], [-0.044, 0, 0]);
    vent(top, [0, -0.022, 0], 0.46, 0.464, 6);
    // Indented exchange panel and recessed heat sinks on the inner tail.
    const broadside = group(g, [s * 0.926, 0.194, 2.235], [0, s * 0.174, 0]);
    block(broadside, M.dark, [s * 0.009, 0.025, 0], [0.111, 0.395, 1.364], 0.03, 0.009, [0, 0, 0.0]);
    block(broadside, M.teal, [s * 0.04, 0.029, 0], [0.128, 0.304, 1.258], 0.029, 0.01);
    mark(broadside, 'VC  /  00', [s * 0.106, 0.032, -0.15], 0.611, 0.138, side(s));
    for (let j = 0; j < 3; j++)
      box(
        broadside,
        M.alloy,
        [s * 0.105, 0.025, 0.301 + j * 0.089],
        [0.014, 0.204, j === 0 ? 0.052 : 0.025],
        0,
        [0.328, 0, 0],
      );
    for (const j of lr) {
      box(broadside, M.black, [s * 0.103, 0.001, j * 0.569], [0.019, 0.081, 0.037], 0.003);
      box(broadside, M.brass, [s * 0.117, 0.001, j * 0.569], [0.013, 0.036, 0.021], 0.003);
    }
    const channel = group(g, [-s * 0.222, 0.168, 2.486], [0, s * 0.074, 0]);
    block(channel, M.rubber, [0, 0, 0], [0.085, 0.349, 1.628], 0.026, 0.008);
    for (let j = 0; j < 12; j++) {
      box(
        channel,
        j % 6 === 0 ? M.brass : M.steel,
        [-s * 0.044, 0, -0.691 + j * 0.124],
        [0.071, 0.292, 0.062],
        0.005,
        [-0.174, 0, 0],
      );
    }
    data(g, [s * 0.383, 0.915, 2.508], [-1.611, 0, 0], 0.341, false);
    box(g, M.black, [s * 0.963, 0.294, 3.421], [0.143, 0.198, 0.302], 0.024);
    box(g, s < 0 ? M.signal : M.emerald, [s * 1.036, 0.293, 3.444], [0.027, 0.096, 0.176], 0.008);
    cyl(g, M.black, [s * 0.411, 0.272, 3.697], 0.567, 0.228, 'z', 12);
    thrust(g, [s * 0.411, 0.272, 3.787], 0.541);
  }
}

// Chain of Custody. Rails, hard seals and custody numbers use the pilot's
// scale. Both inspection craft fly independent sortie cycles.
function lock(p) {
  const q = group(p, [0, -0.214, -4.443]);
  cyl(q, M.dark, [0, 0, 0.196], 1.036, 0.624, 'z', 12, 1.127);
  sleeve(q, M.black, -0.226, 0.776, 1.055, 0.444, 12);
  sleeve(q, M.steel, -0.175, 0.909, 1.09, 0.088, 12);
  sleeve(q, M.brass, -0.415, 0.913, 1.066, 0.072, 12);
  sleeve(q, M.dark, -0.523, 0.723, 1.041, 0.135, 12);
  sleeve(q, M.black, -0.683, 0.674, 0.917, 0.241, 24);
  sleeve(q, M.steel, -0.802, 0.653, 0.865, 0.081, 24);
  sleeve(q, M.brass, -0.848, 0.682, 0.734, 0.024, 32);
  sleeve(q, M.black, -0.344, 0.669, 0.762, 0.691, 24);
  cyl(q, M.green, [0, 0, -0.152], 0.664, 0.129, 'z', 16);
  cyl(q, M.dark, [0, 0, -0.215], 0.576, 0.083, 'z', 16);
  cyl(q, M.steel, [0, 0, -0.25], 0.511, 0.069, 'z', 16);
  box(q, M.black, [0, 0, -0.283], [0.021, 0.996, 0.021], 0);
  for (const s of lr) {
    block(q, M.hull, [s * 0.209, 0, -0.286], [0.356, 0.499, 0.025], 0.05, 0.005);
    box(q, M.mint, [s * 0.209, 0.114, -0.308], [0.19, 0.053, 0.024], 0.005);
    box(q, M.brass, [s * 0.125, -0.095, -0.309], [0.043, 0.164, 0.032], 0.005);
  }
  studs(q, -0.852, 0.784, 24, 0.022);
  indexed(q, 6, (r, i) => {
    // Each clamp translates along a fixed shoe, outside the pressure seal.
    block(r, M.hull, [0, 0.951, -0.436], [0.435, 0.453, 0.574], 0.09, 0.026);
    block(r, M.alloy, [0, 1.117, -0.435], [0.341, 0.193, 0.614], 0.044, 0.013);
    for (const s of lr) {
      block(r, M.green, [0.206 * s, 1.041, -0.436], [0.086, 0.184, 0.454], 0.024, 0.009);
      cyl(r, M.steel, [0.191 * s, 0.956, -0.779], 0.046, 0.359, 'z', 12);
      cyl(r, M.brass, [0.191 * s, 0.956, -0.947], 0.056, 0.051, 'z', 12);
    }
    const shoe = pivot(r, 'Custody_Shoe_' + i, [0, 1.01, -0.852]);
    // A telescoping piston remains in the fixed bushing at full extension.
    for (const s of lr) cyl(shoe, M.steel, [s * 0.191, -0.054, 0.239], 0.031, 0.398, 'z', 12);
    block(shoe, M.dark, [0, 0, 0], [0.443, 0.246, 0.248], 0.061, 0.009);
    block(shoe, M.alloy, [0, -0.022, -0.188], [0.48, 0.281, 0.221], 0.07, 0.014);
    block(shoe, M.black, [0, -0.022, -0.304], [0.325, 0.132, 0.027], 0.039, 0.005);
    box(shoe, M.mint, [0, -0.024, -0.321], [0.213, 0.049, 0.022], 0.002);
    cyl(shoe, M.black, [0, 0.119, -0.196], 0.072, 0.037, 'y', 8);
    cyl(shoe, M.brass, [0, 0.137, -0.196], 0.043, 0.026, 'y', 6);
    const flank = group(r, [0, 0, 0], [0, 0, pi / 6]);
    block(flank, M.green, [0, 0.963, -0.426], [0.382, 0.192, 0.481], 0.044, 0.01);
    data(flank, [0, 0.962, -0.669], bow, 0.264, i % 2 === 1);
    for (let j = 0; j < 3; j++)
      box(flank, j === 1 ? M.mint : M.steel, [0, 0.667, -0.64 + 0.128 * j], [0.245, 0.027, 0.061], 0.008);
  });
}
function probe(q, s) {
  // Independent binocular head, two matrix readers, four small propulsion units.
  const d = pivot(q, 'Custody_Inspector_' + (s < 0 ? 'L' : 'R'), [s * 1.551, -0.062, -1.076]);
  loft(d, M.dark, [
    [-1.08, 0.46, 0.33, 0.017],
    [-0.759, 0.891, 0.66, 0, 0.273],
    [0.599, 0.891, 0.66, 0, 0.273],
    [0.911, 0.647, 0.504, 0],
  ]);
  loft(d, M.alloy, [
    [-1.142, 0.524, 0.098, 0.196],
    [-0.598, 0.78, 0.184, 0.286],
    [0.448, 0.78, 0.184, 0.286],
    [0.719, 0.627, 0.123, 0.262],
  ]);
  block(d, M.green, [0, -0.278, -0.045], [0.642, 0.217, 1.254], 0.068, 0.016);
  block(d, M.black, [0, 0, -1.009], [0.727, 0.349, 0.259], 0.113, 0.015);
  for (const j of lr) {
    opto(d, [0.179 * j, 0, -1.147], 0.153);
    block(d, M.steel, [j * 0.455, 0.011, -0.171], [0.168, 0.318, 0.719], 0.057, 0.009);
    block(d, M.green, [j * 0.501, 0.016, -0.131], [0.111, 0.242, 0.527], 0.048, 0.009);
    mark(d, s === -1 ? '08' : '09', [j * 0.559, 0.019, -0.156], 0.237, 0.139, side(j));
    for (const k of lr) {
      const thruster = group(d, [j * 0.409, 0.0, k * 0.601]);
      block(thruster, M.hull, [0, 0, 0], [0.287, 0.541, 0.342], 0.076, 0.012);
      cyl(thruster, M.black, [0, 0.245, 0], 0.113, 0.133, 'y', 12);
      cyl(thruster, M.brass, [0, 0.308, 0], 0.063, 0.043, 'y', 8);
      cyl(thruster, M.steel, [0, -0.255, 0], 0.118, 0.122, 'y', 12);
      cyl(thruster, M.cyan, [0, -0.322, 0], 0.088, 0.036, 'y', 12);
    }
    cyl(d, M.black, [j * 0.169, 0, 0.892], 0.152, 0.174, 'z', 12);
    cyl(d, M.engine, [j * 0.169, 0, 0.988], 0.102, 0.061, 'z', 12);
    box(d, M.teal, [j * 0.295, 0.379, -0.046], [0.066, 0.013, 0.832], 0);
    cyl(d, M.brass, [j * 0.333, 0.379, -0.518], 0.023, 0.016, 'y', 8);
  }
  service(d, [0, 0.381, 0.171], 0.434, 0.389, dorsal, M.green);
  badge(d, [0, 0.405, 0.171], 0.236, dorsal);
  data(d, [0, 0.377, -0.332], dorsal, 0.344);
}
function locker(p, s, k) {
  const q = group(p, [s * 1.062, 0.01, 0.957 + 0.84 * k]);
  block(q, M.black, [-s * 0.09, 0, 0], [0.581, 1.491, 0.782], 0.132, 0.023);
  block(q, M.steel, [s * 0.063, 0.02, 0], [0.576, 1.407, 0.713], 0.148, 0.021);
  block(q, M.alloy, [s * 0.112, 0.019, 0], [0.543, 1.361, 0.668], 0.121, 0.017);
  const f = group(q, [s * 0.383, 0, 0], side(s));
  for (const j of lr) {
    service(f, [0, j * 0.272 + 0.016, 0], 0.586, 0.484, [0, 0, 0], j === 1 ? M.alloy : M.green);
    const z = 0.027;
    box(f, M.black, [0.011, j * 0.272 - 0.091, z], [0.312, 0.046, 0.021], 0.004);
    box(f, M.brass, [0.011, j * 0.272 - 0.091, z + 0.015], [0.243, 0.032, 0.015], 0);
    box(f, M.black, [-0.207, j * 0.272 + 0.018, z], [0.053, 0.144, 0.019], 0.006);
    box(f, M.amber, [-0.207, j * 0.272 + 0.04, z + 0.016], [0.026, 0.041, 0.019], 0.004);
    mark(
      f,
      '0' + (k * 2 + (j === 1 ? 1 : 2)),
      [0.032, j * 0.272 + 0.069, 0.026],
      0.18,
      0.127,
      [0, 0, 0],
      j === 1 ? '#234141' : '#e9d9bc',
    );
  }
  box(q, M.teal, [s * 0.131, 0.703, 0], [0.132, 0.036, 0.521], 0.005);
  for (const j of lr) box(q, M.brass, [s * 0.144, 0.71, j * 0.178], [0.174, 0.042, 0.062], 0.004);
}
function cutter(root) {
  lock(root);
  loft(root, M.black, [
    [-4.317, 1.79, 1.69, -0.161],
    [-3.751, 2.086, 1.877, -0.095],
    [-2.368, 2.086, 1.877, -0.095],
    [-2.153, 1.661, 1.362, -0.062],
    [0.302, 1.661, 1.362, -0.062],
    [0.68, 2.041, 1.656, -0.032],
    [3.761, 2.041, 1.656, -0.032],
    [4.799, 1.859, 1.522, 0],
  ]);
  // Raised bridge and impound control consoles, above the collar.
  loft(root, M.green, [
    [-4.041, 1.672, 1.627, -0.109],
    [-3.602, 2.382, 2.076, 0.01, 0.255],
    [-2.537, 2.382, 2.076, 0.01, 0.255],
    [-2.291, 2.016, 1.723, -0.099],
  ]);
  for (const s of lr) {
    block(root, M.hull, [s * 1.145, 0.034, -3.05], [0.439, 1.053, 1.209], 0.15, 0.025);
    block(root, M.steel, [s * 1.135, 0.043, -3.194], [0.488, 0.742, 0.986], 0.142, 0.022);
    block(root, M.alloy, [s * 1.257, 0.026, -3.135], [0.377, 0.653, 0.811], 0.087, 0.019);
    service(root, [s * 1.447, 0.068, -3.121], 0.661, 0.359, side(s), M.green);
    mark(root, s === -1 ? 'C 08' : 'C 09', [s * 1.471, 0.069, -3.124], 0.427, 0.169, side(s));
    opto(root, [s * 1.115, 0.014, -3.742], 0.17);
    for (let j = 0; j < 4; j++)
      box(
        root,
        j === 0 ? M.amber : M.steel,
        [s * 1.353, 0.409, -3.422 + 0.124 * j],
        [0.043, 0.059, 0.072],
        0.005,
      );
    block(root, M.dark, [s * 0.808, -0.859, -3.067], [0.457, 0.448, 1.139], 0.117, 0.022);
    box(root, M.brass, [s * 0.923, -1.084, -3.171], [0.092, 0.028, 0.416], 0.005);
    vent(root, [s * 0.805, 0.907, -3.044], 0.314, 0.763, 8, [-pi / 2, 0, -s * 0.785, 'ZXY']);
    block(root, M.dark, [s * 0.671, 0.763, -3.68], [0.253, 0.313, 0.266], 0.059, 0.013);
    cyl(root, M.steel, [s * 0.671, 0.811, -3.812], 0.097, 0.066, 'z', 12);
    cyl(root, M.black, [s * 0.671, 0.811, -3.842], 0.081, 0.047, 'z', 12);
    cyl(root, M.amber, [s * 0.671, 0.811, -3.872], 0.051, 0.026, 'z', 12);
  }
  cockpit(root, [0, 0.945, -2.944], 1.246, 'cutter');
  block(root, M.hull, [0, 0.513, -1.074], [1.727, 0.812, 2.79], 0.167, 0.025);
  block(root, M.green, [0, 0.817, -0.966], [1.284, 0.462, 2.271], 0.109, 0.03);
  service(root, [0, 1.05, -1.501], 0.966, 0.866, dorsal, M.dark);
  badge(root, [0, 1.076, -1.534], 0.567, dorsal);
  vent(root, [0, 1.051, -0.58], 0.771, 0.669, 9);
  block(root, M.steel, [0, -0.736, -1.023], [1.253, 0.419, 2.622], 0.123, 0.02);
  vent(root, [0, -0.948, -1.283], 0.941, 0.955, 11, [pi / 2, 0, 0]);
  for (const s of lr) {
    // Lower saddles, capture pins, and independent wing-shaped upper doors.
    for (const y of [-0.614, 0.515]) {
      block(root, M.hull, [s * 1.194, y, -1.029], [1.073, 0.216, 2.472], 0.076, 0.026);
      block(root, M.steel, [s * 1.477, y, -1.029], [0.671, 0.227, 2.348], 0.061, 0.019);
      block(root, M.green, [s * 1.724, y, -1.029], [0.242, 0.256, 2.266], 0.041, 0.021);
      box(root, M.brass, [s * 1.846, y - 0.017, -1.097], [0.022, 0.03, 1.24], 0.003);
      for (const k of lr) {
        box(root, M.rubber, [s * 1.847, y, -1.041 + 0.863 * k], [0.028, 0.119, 0.367], 0.008);
        for (let j = -1; j <= 1; j++)
          box(
            root,
            j === 0 ? M.emerald : M.steel,
            [s * 1.86, y, -1.041 + 0.863 * k + 0.092 * j],
            [0.023, 0.057, 0.043],
            0,
          );
      }
    }
    for (const k of lr) {
      service(root, [s * 1.333, 0.632, -1.028 + 0.575 * k], 0.638, 0.977, dorsal, M.alloy);
      box(root, M.black, [s * 1.373, 0.666, -0.979 + 0.599 * k], [0.21, 0.027, 0.399], 0.008);
      for (let j = 0; j < 4; j++)
        box(
          root,
          j === 0 ? M.brass : M.steel,
          [s * 1.376, 0.681, -1.115 + 0.599 * k + 0.094 * j],
          [0.139, 0.016, 0.038],
          0,
        );
      block(root, M.brass, [s * 0.845, -0.074, -0.991 + k * 0.701], [0.237, 0.291, 0.171], 0.063, 0.012);
    }
    block(root, M.black, [s * 0.868, -0.055, -0.987], [0.172, 0.627, 2.156], 0.049, 0.011);
    block(root, M.dark, [s * 0.935, -0.049, -0.992], [0.076, 0.441, 1.553], 0.021, 0.01);
    vent(root, [s * 0.97, -0.062, -0.974], 0.896, 0.301, 5, side(s));
    probe(root, s);
  }
  // Fore and aft custody frames on each end of the locker bank.
  for (const z of [0.38, 3.185]) {
    block(root, M.dark, [0, 0, z], [2.855, 1.969, 0.317], 0.342, 0.027);
    block(root, M.steel, [0, 0, z], [2.885, 1.981, 0.094], 0.336, 0.009);
    block(root, M.black, [0, 0.787, z], [2.027, 0.471, 0.361], 0.114, 0.021);
    for (const s of lr) {
      block(root, M.hull, [s * 1.411, 0.011, z], [0.161, 1.235, 0.25], 0.045, 0.008);
      for (const k of lr) {
        cyl(root, M.brass, [s * 1.491, 0.497 * k, z], 0.048, 0.039, 'x', 12);
        cyl(root, M.black, [s * 1.513, 0.497 * k, z], 0.027, 0.031, 'x', 6);
      }
    }
  }
  block(root, M.green, [0, 0.828, 1.766], [1.673, 0.556, 2.497], 0.182, 0.022);
  service(root, [0, 1.107, 1.382], 1.128, 1.424, dorsal, M.hull);
  mark(root, 'C / 76', [0, 1.132, 1.342], 0.716, 0.297, [-pi / 2, 0, pi]);
  data(root, [0, 1.133, 1.873], dorsal, 0.642, false);
  block(root, M.hull, [0, -0.767, 1.791], [1.716, 0.502, 2.57], 0.14, 0.013);
  for (const s of lr) {
    for (let i = 0; i < 3; i++) locker(root, s, i);
    service(root, [s * 0.332, -1.018, 1.792], 0.567, 2.174, [pi / 2, 0, 0], M.dark);
    box(root, M.black, [s * 0.769, 0.971, 1.769], [0.166, 0.102, 2.275], 0.013);
    box(root, M.steel, [s * 0.763, 1.031, 1.769], [0.068, 0.043, 2.077], 0.009);
    for (let k = 0; k < 3; k++)
      box(root, M.brass, [s * 0.763, 1.034, 0.965 + k * 0.812], [0.148, 0.066, 0.093], 0.01);
  }
  // Off-axis telemetry post with two unequal blades.
  block(root, M.dark, [0, 1.097, 2.578], [1.127, 0.226, 0.547], 0.075, 0.012);
  socket(root, [-0.306, 1.221, 2.588], 0.226);
  cyl(root, M.dark, [-0.306, 1.394, 2.588], 0.119, 0.231, 'y', 12);
  cyl(root, M.steel, [-0.306, 1.726, 2.588], 0.054, 0.551, 'y', 12);
  cyl(root, M.brass, [-0.306, 2.072, 2.588], 0.027, 0.487, 'y', 8);
  cyl(root, M.amber, [-0.306, 2.268, 2.588], 0.042, 0.086, 'y', 8);
  for (const j of lr) {
    block(root, M.hull, [j * 0.087 - 0.306, 1.552, 2.585], [0.093, 0.406, 0.282], 0.023, 0.013);
    box(root, M.steel, [j * 0.134 - 0.306, 1.651, 2.585], [0.016, 0.102, 0.227], 0.005);
  }
  vent(root, [0.258, 1.211, 2.581], 0.443, 0.391, 6);
  // Rear drive trapezium. Larger outboard drives, two auxiliary keel drives.
  loft(root, M.hull, [
    [3.27, 2.47, 1.622, 0.006, 0.281],
    [3.756, 3.258, 2.01, -0.042, 0.237],
    [4.689, 3.258, 2.01, -0.042, 0.237],
    [4.987, 2.967, 1.815, -0.015, 0.253],
  ]);
  block(root, M.black, [0, -0.013, 4.948], [2.873, 1.739, 0.162], 0.251, 0.031);
  for (const s of lr) {
    block(root, M.green, [s * 1.584, -0.021, 4.212], [0.307, 1.073, 1.023], 0.119, 0.026);
    block(root, M.alloy, [s * 1.701, -0.023, 4.195], [0.134, 0.875, 0.899], 0.059, 0.009);
    vent(root, [s * 1.769, -0.01, 4.213], 0.703, 0.592, 8, side(s));
    vent(root, [s * 0.651, 0.963, 4.16], 0.613, 0.753, 9);
    data(root, [s * 0.649, 0.964, 4.597], dorsal, 0.431, false);
    thrust(root, [s * 0.898, 0.06, 5.043], 0.544);
    thrust(root, [s * 0.312, -0.515, 5.095], 0.266);
    box(root, M.amber, [s * 1.149, -0.659, 5.044], [0.204, 0.061, 0.048], 0.008);
  }
  service(root, [0, 0.124, 5.035], 0.451, 0.739, [0, 0, 0], M.green);
  badge(root, [0, 0.171, 5.062], 0.258, [0, 0, 0]);
}
