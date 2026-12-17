// Veridian Combine | complete survey, registry, and extraction hardware.
// Ship axes in game units, nose -Z. Frame all face-mounted details in local +Z.
import * as T from 'three';
import { M, group, box, block, loft, cyl, mark, badge } from './kit.js';
const {
  hull,
  dark,
  black,
  steel,
  alloy,
  white,
  green,
  teal,
  brass,
  optic,
  mint,
  emerald,
  light,
  amber,
  engine,
} = M;
const pi = Math.PI,
  tau = 2 * pi,
  half = pi / 2,
  sides = [-1, 1];
const front = [0, pi, 0],
  deck = [-half, 0, 0],
  under = [half, 0, 0],
  side = (s) => [0, s * half, 0];
const q = (p, m, x, y, z, w, h, d, r) => box(p, m, [x, y, z], [w, h, d], 0, r);
const b = (p, m, x, y, z, w, h, d, c = Math.min(w, h) * 0.2, t = 0.025, r) =>
  block(p, m, [x, y, z], [w, h, d], c, t, r);
const disk = (p, m, x, y, z, r, t, n = 12, end = r) => cyl(p, m, [x, y, z], r, t, 'z', n, end);
function mount(obj) {
  obj.userData.structuralFrom = 2;
}
function motion(p, n, pos = [0, 0, 0], rot) {
  const g = group(p, pos, rot);
  g.userData.joint = { name: n };
  return g;
}
function panel(p, m, at, w, h, rot, finish = 0) {
  const g = group(p, at, rot),
    c = Math.min(0.17, w * 0.14, h * 0.14);
  b(g, black, 0, 0, 0, w, h, 0.06, c, 0.012);
  b(g, m, 0, 0, 0.033, w - 0.033, h - 0.033, 0.065, c, 0.014);
  const col = [alloy, white, steel].includes(m) ? dark : steel;
  for (const j of sides) {
    const n = Math.max(2, Math.floor(w / 0.52));
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * (w - 2 * c - 0.158);
      q(g, black, x, h * 0.365 * j, 0.067, 0.047, 0.046, 0.018);
      q(g, i % 3 === 0 ? brass : steel, x, h * 0.365 * j, 0.077, 0.028, 0.029, 0.01);
    }
  }
  if (w > 1.8 && h > 1.03) {
    q(g, col, 0.23 * w, -0.193 * h, 0.072, 0.314, 0.041, 0.018);
    for (let i = 0; i < 5; i++)
      q(
        g,
        i === 0 ? brass : col,
        0.23 * w - 0.112 + i * 0.047,
        -0.193 * h - 0.071,
        0.079,
        0.031,
        0.048,
        0.022,
      );
    q(g, col, -0.056 * w, 0.328 * h, 0.067, 0.039, 0.162 * h, 0.015);
    q(g, col, -0.056 * w, -0.311 * h, 0.067, 0.039, 0.2 * h, 0.015);
  }
  for (const s of sides) {
    for (const j of sides)
      q(g, col, s * (w * 0.5 - c - 0.053), j * (h * 0.5 - 0.073), 0.067, 0.09, 0.026, 0.01);
    q(g, col, s * (w * 0.5 - 0.09), h * 0.055, 0.067, 0.022, h * 0.28, 0.01);
  }
  if (finish === 1) {
    q(g, dark, -w * 0.25, h * 0.035, 0.067, w * 0.3, 0.033, 0.01);
    q(g, black, -w * 0.35, h * 0.035, 0.069, 0.1, 0.08, 0.012);
    q(g, brass, -w * 0.35, h * 0.035, 0.079, 0.06, 0.036, 0.01);
  } else if (finish === 2) {
    for (let i = 0; i < 6; i++)
      q(g, black, -w * 0.31 + i * 0.086, h * 0.1, 0.07, 0.052, h * 0.35, 0.012, [0, 0, 0.16]);
  } else if (finish === 3) {
    q(g, green, w * 0.19, 0, 0.069, w * 0.22, h - 0.038, 0.009);
    q(g, brass, w * 0.19, h * 0.22, 0.076, w * 0.21, 0.037, 0.01);
    badge(g, [w * 0.19, 0, 0.079], Math.min(h * 0.4, w * 0.165), [0, 0, 0]);
  }
  return g;
}
// Sunken stripe of survey glass, one deep faceted lens behind each division.
function opticBench(p, at, w, h, n, rot, detail = true) {
  const g = group(p, at, rot),
    s = w / n;
  const base = b(g, black, 0, 0, 0, w + 0.1, h + 0.12, 0.16, h * 0.2, 0.02);
  b(g, optic, 0, 0, 0.082, w, h, 0.055, h * 0.18, 0.012);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * s,
      r = Math.min(h * 0.39, s * 0.39);
    if (detail) {
      disk(g, green, x, 0, 0.103, r, 0.046, 8);
      disk(g, emerald, x, 0, 0.13, r * 0.8, 0.023, 8);
      disk(g, optic, x, 0, 0.144, r * 0.67, 0.02, 8);
      disk(g, mint, x, 0, 0.166, r * 0.36, 0.031, 8);
      for (const sign of sides) {
        q(g, steel, x + s * sign * 0.39, 0, 0.123, 0.03, h * 0.72, 0.057);
        q(g, emerald, x + s * sign * 0.31, 0, 0.115, 0.032, h * 0.42, 0.026);
      }
    } else q(g, i % 3 ? mint : emerald, x, 0, 0.122, s * 0.69, h * 0.43, 0.034);
    if (i > 0) q(g, dark, x - s / 2, 0, 0.158, 0.058, h, 0.15);
  }
  for (const j of sides) {
    q(g, hull, 0, j * (h / 2 + 0.012), 0.105, w - 0.1, 0.11, 0.26);
    q(g, steel, 0, j * (h / 2 + 0.012), 0.239, w - 0.21, 0.025, 0.012);
  }
  return base;
}
function cabin(p, at, rot, n, ax = 0) {
  const g = group(p, at, rot);
  q(g, black, 0, 0, 0, 0.34 * n + 0.13, 0.265, 0.085);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.34;
    q(
      g,
      [mint, mint, optic, emerald, mint, optic, light, optic, mint][(i + ax) % 9],
      x,
      0,
      0.047,
      0.2,
      0.13,
      0.046,
    );
    if (i % 3 === 1) q(g, black, x, 0, 0.071, 0.018, 0.147, 0.021);
  }
  q(g, steel, 0, 0.116, 0.064, n * 0.34 + 0.13, 0.04, 0.08);
}
function radiator(p, at, w, l, rot) {
  const g = group(p, at, rot);
  b(g, dark, 0, 0, 0, w, l, 0.14, 0.24, 0.022);
  b(g, black, 0, 0, 0.058, w - 0.19, l - 0.22, 0.081, 0.14, 0.012);
  const n = Math.ceil(l / 0.13);
  for (let i = 1; i < n; i++) {
    const y = (i / n - 0.5) * (l - 0.29);
    q(g, i % 4 ? dark : steel, 0, y, 0.104, w - 0.4, 0.036, 0.026);
  }
  for (const s of sides) {
    q(g, brass, s * (w / 2 - 0.167), 0, 0.112, 0.033, l - 0.48, 0.041);
    q(g, hull, s * (w / 2 - 0.053), 0, 0.075, 0.079, l - 0.34, 0.09);
  }
}
// Two-part pressure lock and four retractable dogs on a standard bore.
function hatch(p, at, rot) {
  const g = group(p, at, rot);
  disk(g, black, 0, 0, 0, 0.77, 0.21, 12);
  disk(g, steel, 0, 0, 0.092, 0.69, 0.16);
  disk(g, black, 0, 0, 0.168, 0.62, 0.071);
  disk(g, brass, 0, 0, 0.207, 0.545, 0.044);
  disk(g, dark, 0, 0, 0.236, 0.496, 0.049);
  b(g, hull, 0, 0, 0.255, 0.41, 0.58, 0.04, 0.073, 0.01);
  q(g, black, 0, 0, 0.277, 0.027, 0.58, 0.015);
  q(g, mint, 0, 0.355, 0.266, 0.22, 0.051, 0.026);
  for (let i = 0; i < 8; i++) {
    const f = group(g, [0, 0, 0], [0, 0, (i * pi) / 4]);
    q(f, i % 2 ? dark : alloy, 0, 0.654, 0.18, i % 2 ? 0.09 : 0.19, 0.143, 0.14);
    if (!(i % 2)) q(f, brass, 0, 0.654, 0.258, 0.1, 0.052, 0.018);
  }
}
function spire(p, x, y, z, h) {
  const g = group(p, [x, y, z]);
  for (const [o, r, w, m] of [
    [0.04, 0.2, 0.18, dark],
    [0.17, 0.11, 0.16, steel],
    [0.42, 0.05, 0.46, hull],
    [0.75, 0.022, 0.5, steel],
    [1, 0.037, 0.045, mint],
  ]) {
    cyl(g, m, [0, o * h, 0], r, w * h, 'y', 8);
  }
  q(g, brass, 0, 0.53 * h, 0, 0.34, 0.045, 0.078);
}
// Plated throat, serrated dark inner wall and a recessed twenty-sided core.
function drive(p, x, y, z, r, keepBell = false) {
  const g = group(p, [x, y, z]);
  g.scale.setScalar(r);
  const bell = disk(g, dark, 0, 0, -0.2, 1.17, 1, 16, 1.01);
  const collar = disk(g, brass, 0, 0, 0.3, 1.02, 0.09, 16);
  const rim = disk(g, black, 0, 0, 0.395, 1.01, 0.15, 16, 0.89);
  if (keepBell) {
    mount(bell);
    mount(collar);
    mount(rim);
  }
  disk(g, engine, 0, 0, 0.47, 0.81, 0.04, 20);
  disk(g, mint, 0, 0, 0.496, 0.58, 0.027, 20);
  disk(g, light, 0, 0, 0.518, 0.34, 0.025, 20);
  for (let k = 0; k < 16; k++) {
    const f = group(g, [0, 0, 0], [0, 0, ((k + 0.5) * tau) / 16]);
    q(f, k % 4 ? steel : hull, 0, 0.962, 0.3, 0.347, 0.18, 0.62, [-0.1, 0, 0]);
    q(f, dark, 0, 0.83, 0.54, 0.327, 0.073, 0.32, [-0.2, 0, 0]);
    q(f, black, 0, 0.99, 0.6, 0.114, 0.041, 0.069);
    if (k % 4 === 0) q(f, brass, 0, 1, 0.234, 0.178, 0.2, 0.124);
  }
}
// Orbital launch / short-range ore tug. Same scale in the bay and at the mill.
function skiff(p, dock) {
  const body = loft(p, green, [
    [-1.82, 0.73, 0.46, 0.03],
    [-1.17, 1.34, 0.82],
    [0.97, 1.49, 0.78],
    [1.47, 1.15, 0.69],
  ]);
  const keel = b(p, alloy, 0, 0, 0.55, 1.44, 0.91, 1.15, 0.17, 0.047);
  b(p, steel, 0, -0.19, -1.26, 1.01, 0.31, 1.08, 0.08, 0.027);
  const glass = b(p, optic, 0, 0.209, -1.12, 1.04, 0.51, 0.82, 0.13, 0.028);
  const roof = b(p, hull, 0, 0.49, -0.98, 0.94, 0.109, 0.66, 0.04, 0.027);
  if (dock) {
    // Freighter tugs stay parked against the ceiling or deck until culled.
    p.userData.maxLod = 1;
    const supports = dock === 'ceiling' ? [body, glass, roof] : [body, keel];
    for (const part of supports) part.userData.structuralFrom = 1;
  }
  q(p, mint, 0, 0.24, -1.544, 0.81, 0.101, 0.048);
  b(p, brass, 0, 0, 1.135, 1.43, 0.88, 0.12, 0.18, 0.025);
  for (const s of sides) {
    b(p, hull, s * 0.81, 0, 0.41, 0.52, 0.52, 1.93, 0.12, 0.025);
    b(p, alloy, s * 0.81, 0, -0.185, 0.55, 0.55, 0.69, 0.13, 0.026);
    mount(disk(p, dark, s * 0.81, 0, 1.36, 0.268, 0.248));
    disk(p, engine, s * 0.81, 0, 1.49, 0.186, 0.03);
    q(p, amber, s * 0.79, 0.12, -0.531, 0.15, 0.067, 0.045);
    q(p, steel, s * 0.821, 0.25, 0.832, 0.27, 0.048, 0.956);
    for (let i = 0; i < 5; i++) q(p, black, s * 0.818, 0.281, 0.542 + i * 0.115, 0.218, 0.021, 0.051);
    q(p, alloy, s * 0.776, 0.035, -0.789, 0.154, 0.251, 0.607);
    q(p, steel, s * 0.286, 0.497, -1.084, 0.038, 0.039, 0.56);
    for (let i = 0; i < 3; i++) q(p, dark, s * 1.078, 0, 0.446 + i * 0.279, 0.052, 0.331, 0.16);
    q(p, mint, s * 1.099, 0, 0.718, 0.042, 0.086, 0.098);
    q(p, black, s * 0.46, 0.248, -1.508, 0.046, 0.34, 0.192);
    q(p, hull, s * 0.497, 0.481, 0.411, 0.036, 0.082, 0.742);
    q(p, brass, s * 0.67, 0.319, -0.782, 0.282, 0.064, 0.189);
  }
}
function registry(p, at, w, rot, id) {
  const g = group(p, at, rot);
  badge(g, [-0.344 * w, 0, 0], 0.244 * w, [0, 0, 0]);
  mark(g, id, [0.15 * w, 0, 0], 0.605 * w, 0.153 * w, [0, 0, 0], '#e5e5d7');
}

// INJUNCTION. A pair of deep armored cheek vaults bracket the registry lens.
// Protected lidar heads stand on concentric sliding pistons inside each one.
function heavy(p) {
  loft(p, dark, [
    [-8.19, 4.3, 3.92, 0.22],
    [-6.92, 6.3, 4.82, 0.11],
    [-3.35, 7.4, 5.41, 0.15],
    [-2.58, 7.15, 5.32, 0.12],
    [1.69, 6.87, 5.08, 0.07],
    [3.55, 6.23, 4.39, -0.09],
    [5.64, 6.46, 3.46, -0.24],
  ]);
  b(p, hull, 0, 0.26, -6.51, 5.32, 4.24, 3.6, 0.98, 0.14);
  for (const j of sides) {
    b(p, steel, j * 2.126, 2.584, -3.441, 0.361, 0.714, 3.614, 0.089, 0.055);
    b(p, hull, j * 2.126, 2.923, -3.358, 0.349, 0.218, 2.396, 0.054, 0.028);
    b(p, green, j * 2.135, 2.953, -4.835, 0.338, 0.239, 0.472, 0.074, 0.027);
    for (let k = 0; k < 6; k++) q(p, steel, j * 2.122, 3.032, -4.021 + k * 0.237, 0.282, 0.024, 0.084);
    for (let k = 0; k < 3; k++) q(p, mint, j * 2.122, 3.074, -4.939 + k * 0.116, 0.217, 0.031, 0.048);
    cabin(p, [1.964 * j, 3.176, -2.921], side(j), 5);
  }
  b(p, green, 0, 0.39, -8.22, 4.63, 2.61, 0.65, 0.53, 0.106);
  opticBench(p, [0, 0.52, -8.547], 4.11, 1.19, 5, front);
  b(p, hull, 0, 1.813, -7.48, 4.91, 0.62, 2.53, 0.24, 0.095);
  b(p, dark, 0, 1.953, -7.08, 4.54, 0.59, 2.96, 0.18, 0.068);
  for (const s of sides) {
    const brow = group(p, [s * 0.961, 2.443, -6.781], [-0.136, 0, 0]);
    b(brow, hull, 0, -0.068, 0, 1.888, 0.295, 2.497, 0.094, 0.057);
    panel(brow, s === 1 ? steel : hull, [0, 0.085, 0], 1.718, 2.321, deck, s === 1 ? 2 : 1);
    for (let i = 0; i < 4; i++)
      q(brow, i === 2 ? brass : dark, s * 0.689, 0.156, -0.824 + i * 0.116, 0.198, 0.014, 0.067);
    b(p, alloy, s * 1.377, -1.279, -7.734, 1.474, 1.144, 2.02, 0.25, 0.065);
    q(p, brass, s * 1.375, -0.74, -8.4, 1.2, 0.035, 0.65);
    q(p, black, s * 1.32, -1.28, -8.742, 0.71, 0.375, 0.063);
    q(p, amber, s * 1.33, -1.24, -8.784, 0.29, 0.07, 0.052);
  }
  b(p, dark, 0, -1.49, -6.879, 1.07, 1.72, 3.42, 0.23, 0.036);
  mount(b(p, steel, 0, -1.34, -8.55, 0.926, 1.063, 0.238, 0.211, 0.036));
  badge(p, [0, -1.37, -8.675], 0.54, front);
  // Single faceted command deck and astern archive hold.
  b(p, green, 0, 2.5, -2.53, 4.1, 1.08, 5.72, 0.29, 0.092);
  loft(p, steel, [
    [-5.54, 3.68, 0.358, 2.44],
    [-4.6, 4.17, 0.49, 2.95],
    [-1.6, 4.17, 0.49, 2.95],
  ]);
  b(p, black, 0, 3.166, -2.94, 3.91, 0.53, 2.235, 0.164, 0.11);
  cabin(p, [0, 3.19, -4.046], front, 9);
  b(p, hull, 0, 3.561, -2.99, 4.132, 0.467, 2.429, 0.17, 0.112);
  panel(p, steel, [0, 3.795, -3], 3.62, 2.008, deck, 3);
  spire(p, -1.21, 3.8, -2.6, 1.228);
  spire(p, 1.08, 3.8, -2.36, 0.669);
  b(p, hull, 0, 1.97, 0.75, 4.73, 2.13, 4.79, 0.53, 0.096);
  for (let j = 0; j < 3; j++) {
    const z = -0.98 + j * 1.449;
    b(p, j === 1 ? green : steel, 0, 2.45, z, 4.46, 1.422, 1.336, 0.355, 0.052);
    panel(p, j === 1 ? green : hull, [0, 3.164, z], 3.51, 1.166, deck, 1);
  }
  hatch(p, [0, 3.22, 1.912], deck);
  // Sealed ventral sample tray.
  b(p, hull, 0, -2.184, -1.199, 4.89, 1.63, 8.22, 0.43, 0.105);
  for (let i = 0; i < 4; i++) {
    b(p, i === 2 ? green : steel, 0, -2.609, -4.22 + i * 2.02, 4.34, 1.02, 1.891, 0.32, 0.065);
    panel(p, hull, [0, -3.12, -4.22 + i * 2.02], 3.09, 1.61, under, 3);
  }
  for (const s of sides) {
    const x = s * 3.85;
    const g = group(p, [x, 0, 0]);
    loft(g, black, [
      [-8.1, 2.03, 3.87, 0.177],
      [-6.72, 3.63, 4.935, 0.015],
      [-0.669, 3.726, 4.36, 0.103],
      [0.91, 3.297, 3.71, 0.006],
      [2.61, 1.779, 3.29, -0.22],
    ]);
    // vertical beveled buttresses flank recessed forward wells
    b(g, hull, 0, 0.034, -6.7, 3.87, 5.335, 3.218, 0.837, 0.151);
    b(g, black, 0, 0.003, -8.164, 2.62, 4.862, 0.64, 0.59, 0.129);
    b(g, green, 0, 0.046, -8.461, 2.348, 3.81, 0.238, 0.421, 0.044);
    for (const j of sides) {
      b(g, j > 0 ? alloy : steel, j * 1.344, 0.14, -6.32, 1.024, 4.213, 4.549, 0.36, 0.164);
      b(g, steel, j * 0.795, 0, -8.572, 0.202, 2.64, 0.136, 0.054, 0.029);
      q(g, black, j * 0.794, 0, -8.643, 0.081, 2.152, 0.013);
      for (const k of sides) q(g, brass, j * 0.794, k * 0.982, -8.667, 0.13, 0.219, 0.079);
    }
    b(g, alloy, 0, 1.955, -6.72, 2.41, 1.68, 3.763, 0.34, 0.164);
    b(g, alloy, 0, -1.93, -6.729, 2.473, 1.62, 3.76, 0.34, 0.159);
    for (const j of sides) {
      const y = 1.96 * j;
      panel(g, j > 0 ? alloy : hull, [0, y, -8.618], 1.93, 1.14, front, j > 0 ? 2 : 1);
      b(g, black, 0, j * 0.633, -8.581, 1.305, 0.412, 0.083, 0.102, 0.015);
      for (const k of sides) {
        disk(g, steel, 0.32 * k, j * 0.633, -8.634, 0.184, 0.113, 10);
        disk(g, black, 0.32 * k, j * 0.633, -8.691, 0.117, 0.041, 10);
      }
    }
    mount(opticBench(g, [0, 0, -8.62], 1.241, 0.259, 3, front, false));
    panel(g, steel, [0, 2.797, -6.76], 1.576, 3.161, deck, 2);
    // Three overlaid courses. Hold the brass service runs in shadow under
    // a stone-colored shoulder and leave daylight at the aft end.
    const wall = group(g, [s * 1.863, -0.06, -6.014], side(s));
    b(wall, dark, 0, 0, 0.096, 4.422, 3.618, 0.441, 0.504, 0.091);
    b(wall, black, 0, 0.041, 0.337, 4.101, 0.887, 0.239, 0.16, 0.039);
    b(wall, green, 0, -0.016, 0.432, 3.931, 0.651, 0.094, 0.126, 0.025);
    cabin(wall, [0, 0.028, 0.486], [0, 0, 0], 10, 1);
    for (const j of sides) {
      q(wall, steel, 0, 0.04 + j * 0.312, 0.481, 3.838, 0.054, 0.119);
      for (let i = 0; i < 9; i++)
        q(wall, i % 3 === 0 ? brass : hull, i * 0.421 - 1.673, 0.044 + j * 0.253, 0.497, 0.304, 0.111, 0.092);
      b(wall, hull, 0, 1.122 * j, 0.338, 4.512, 1.341, 0.864, 0.32, 0.098);
      b(wall, j === 1 ? alloy : steel, 0, 1.174 * j, 0.703, 4.191, 1.024, 0.332, 0.23, 0.065);
      for (const k of sides) {
        panel(
          wall,
          j > 0 ? alloy : hull,
          [k * 0.988, j * 1.193, 0.87],
          1.925,
          0.735,
          [0, 0, 0],
          k === j ? 2 : 1,
        );
        q(wall, dark, 1.917 * k, 1.171 * j, 0.93, 0.053, 0.266, 0.042);
      }
      for (let k = 0; k < 11; k++) q(wall, brass, k * 0.328 - 1.64, j * 0.604, 0.768, 0.099, 0.031, 0.03);
      b(wall, steel, 2.033 * j, 0.034, 0.296, 0.267, 1.985, 0.517, 0.093, 0.034);
      b(wall, dark, 2.031 * j, 0.042, 0.573, 0.169, 1.742, 0.156, 0.054, 0.023);
      for (const k of sides) q(wall, brass, 2.026 * j, 0.664 * k, 0.682, 0.161, 0.139, 0.128);
    }
    mount(b(wall, green, -s * 0.986, 1.19, 0.973, 1.984, 0.64, 0.126, 0.13, 0.022));
    registry(wall, [-s * 0.986, 1.194, 1.039], 1.398, [0, 0, 0], 'VC 27');
    // Shoulder fans slope towards the window band.
    const top = group(g, [s * 1.72, 2.291, -6.27], [0, 0, -s * 0.483]);
    b(top, steel, 0, 0, 0, 2.048, 0.779, 4.622, 0.115, 0.116);
    b(top, hull, 0, 0.177, 0, 2.124, 0.599, 4.221, 0.095, 0.062);
    for (const j of sides)
      panel(top, j === 1 ? hull : alloy, [0, 0.484, j * 1.009], 1.893, 1.969, deck, j === 1 ? 3 : 1);
    for (let i = 0; i < 13; i++)
      q(top, i % 4 ? black : brass, s * 0.997, 0.469, -1.64 + i * 0.273, 0.066, 0.077, 0.11);
    b(g, dark, 0.039, 2.501, -4.345, 2.622, 0.522, 1.311, 0.127, 0.054);
    radiator(g, [0, 2.766, -4.305], 2.243, 1.157, deck);
    b(g, hull, 0.078 * s, -2.447, -6.112, 3.062, 0.698, 4.487, 0.193, 0.064);
    for (const j of sides)
      panel(
        g,
        j === 1 ? green : steel,
        [s * 0.155, -2.803, -6.122 + j * 1.064],
        2.498,
        1.989,
        under,
        j === 1 ? 3 : 1,
      );
    const headcap = group(g, [1.361 * s, 0.11, -8.605], front);
    for (let i = 0; i < 8; i++)
      q(headcap, i % 4 === 0 ? brass : dark, 0, i * 0.347 - 1.237, 0.016, 0.469, 0.084, 0.067);
    for (let i = 0; i < 8; i++)
      q(g, i % 3 ? steel : amber, s * 0.731, 2.803, -7.845 + i * 0.305, 0.094, 0.04, 0.081);
    // Machined lift frame, protecting a small band of the mechanical underlay
    b(g, steel, 0, -0.375, -1.745, 4.097, 4.586, 4.11, 0.72, 0.104);
    b(g, green, 0, 1.106, -1.58, 3.93, 1.873, 3.732, 0.48, 0.055);
    b(g, hull, 0, 2.008, -1.54, 3.892, 0.75, 3.426, 0.215, 0.066);
    b(g, black, 0, 2.416, -1.54, 3.582, 0.43, 3.072, 0.14, 0.048);
    b(g, dark, 0, 2.658, -1.54, 3.353, 0.247, 2.837, 0.097, 0.026);
    // front and aft storm lips
    for (const j of sides) {
      const z = -1.54 + j * 1.367;
      b(g, steel, 0, 2.523, z, 3.56, 0.817, 0.325, 0.155, 0.046);
      b(g, hull, 0, 2.52, z - 0.214 * j, 3.21, 0.586, 0.189, 0.106, 0.019);
      panel(g, alloy, [s * 2.05, -0.44, -1.73 + j * 0.975], 1.807, 2.31, side(s), j === s ? 3 : 1);
      q(g, dark, 2.052 * s, 0.936, -1.744, 0.116, 0.179, 3.59);
      q(g, amber, 2.101 * s, 0.938, -1.744 + j * 1.31, 0.059, 0.073, 0.213);
    }
    const guide = group(g, [s * 1.923, 1.734, -1.685], side(s));
    b(guide, dark, 0, 0.071, 0.035, 3.913, 1.472, 0.477, 0.307, 0.078);
    b(guide, hull, 0, 0.026, 0.286, 3.63, 1.313, 0.357, 0.297, 0.06);
    radiator(guide, [0, 0.139, 0.451], 2.924, 0.873, [0, 0, 0]);
    b(guide, steel, 0, 0.898, 0.274, 3.517, 0.261, 0.592, 0.075, 0.045);
    q(guide, green, 0, 0.92, 0.598, 2.547, 0.175, 0.132);
    cabin(guide, [0, 0.905, 0.659], [0, 0, 0], 7);
    for (const j of sides) {
      q(guide, brass, j * 1.507, 0.914, 0.578, 0.174, 0.183, 0.027);
      q(guide, mint, j * 1.514, 0.919, 0.596, 0.073, 0.076, 0.045);
      b(guide, dark, j * 1.708, 0.096, 0.438, 0.338, 1.064, 0.243, 0.076, 0.03);
    }
    // armored bellows overlap the fixed nest even at full stroke
    b(g, green, 0, 2.971, -1.532, 3.212, 0.646, 2.779, 0.177, 0.089);
    const post = motion(g, s > 0 ? 'EastPiston' : 'WestPiston');
    const lift = motion(g, s > 0 ? 'EastCarriage' : 'WestCarriage');
    for (const k of sides) {
      const a = 0.82 * k;
      cyl(g, green, [a, 2.746, -1.54], 0.474, 0.303, 'y', 10);
      cyl(g, brass, [a, 2.922, -1.54], 0.429, 0.094, 'y', 10);
      cyl(post, steel, [a, -0.48, -1.54], 0.386, 1.134, 'y', 10);
      cyl(post, black, [a, 0, -1.54], 0.402, 0.134, 'y', 10);
      cyl(lift, steel, [a, -0.587, -1.54], 0.289, 1.24, 'y', 10);
      cyl(lift, brass, [a, -0.084, -1.54], 0.337, 0.108, 'y', 10);
    }
    cyl(lift, hull, [0, 0.074, -1.54], 1.035, 0.255, 'y', 16);
    cyl(lift, steel, [0, 0.228, -1.54], 0.856, 0.159, 'y', 16);
    b(post, dark, 0, -0.363, -1.533, 2.834, 1.079, 2.421, 0.29, 0.045);
    for (let n = 0; n < 5; n++)
      b(post, n === 4 ? steel : black, 0, -0.555 + n * 0.167, -1.545, 2.979, 0.106, 2.45, 0.038, 0.022);
    b(lift, green, 0, -0.322, -1.53, 2.503, 0.719, 2.005, 0.193, 0.057);
    b(lift, dark, 0, -0.092, -1.529, 2.556, 0.227, 2.108, 0.051, 0.044);
    for (const j of sides) {
      b(g, hull, 1.643 * j, 3.036, -1.53, 0.328, 0.631, 2.881, 0.106, 0.051);
      q(g, steel, 1.655 * j, 3.369, -1.541, 0.217, 0.082, 2.519);
      for (let i = 0; i < 4; i++) q(g, brass, 1.663 * j, 3.414, -2.492 + i * 0.614, 0.08, 0.033, 0.161);
    }
    const head = motion(lift, s > 0 ? 'EastScanner' : 'WestScanner', [0, 0.735, -1.54]);
    loft(head, hull, [
      [-1.269, 2.544, 0.526, 0.07],
      [-1.085, 3.154, 0.806, 0.069],
      [-0.617, 3.62, 0.848, 0.059],
      [0.323, 3.187, 0.692, 0.078],
      [1.277, 1.268, 0.454, 0.012],
    ]);
    b(head, dark, 0, 0.01, -0.578, 3.44, 0.853, 1.114, 0.218, 0.039);
    b(head, green, 0, 0.045, -0.975, 3.036, 0.71, 0.683, 0.192, 0.054);
    opticBench(head, [0, 0.085, -1.309], 2.394, 0.383, 5, front);
    b(head, alloy, 0, 0.434, -0.561, 2.782, 0.183, 1.532, 0.057, 0.038);
    panel(head, hull, [0, 0.529, -0.526], 2.476, 1.22, deck, 1);
    b(head, steel, 0, 0.31, 0.353, 1.903, 0.269, 1.181, 0.105, 0.041);
    radiator(head, [0, 0.453, 0.438], 1.813, 0.806, deck);
    for (const j of sides) {
      const k = group(head, [j * 1.639, 0.028, -0.27], side(j));
      b(k, hull, 0, 0, 0, 1.429, 0.612, 0.427, 0.156, 0.039);
      disk(k, steel, -j * 0.141, 0, 0.214, 0.26, 0.128);
      disk(k, black, -j * 0.141, 0, 0.287, 0.184, 0.064);
      disk(k, brass, -j * 0.141, 0, 0.329, 0.107, 0.057);
      q(k, amber, j * 0.376, 0, 0.239, 0.144, 0.074, 0.096);
      b(head, dark, j * 0.932, 0.095, 0.563, 0.32, 0.311, 1.518, 0.102, 0.053);
      b(head, alloy, j * 0.934, 0.107, 0.884, 0.341, 0.299, 0.504, 0.086, 0.041);
      q(head, emerald, j * 0.936, 0.101, 1.339, 0.153, 0.052, 0.061);
    }
    // Phase-change reservoirs cover the taper into split drives.
    b(g, hull, -0.42 * s, -0.14, 1.035, 4.165, 4.212, 1.792, 0.717, 0.089);
    b(g, steel, -0.42 * s, -0.14, 1.88, 3.33, 3.604, 0.524, 0.601, 0.056);
    hatch(g, [s * 1.669, -0.14, 1.101], side(s));
    panel(g, hull, [-0.354 * s, 1.973, 1.05], 2.428, 1.413, deck, 2);
    for (const v of sides) {
      q(g, brass, 1.666 * s, -0.13 + v * 1.153, 1.047, 0.137, 0.063, 1.181);
      for (let i = 0; i < 7; i++)
        q(g, steel, 1.657 * s, -0.13 + v * 0.96, 0.559 + i * 0.161, 0.086, 0.176, 0.056);
    }
    const pod = group(p, [s * 2.479, -0.128, 0]);
    b(pod, dark, 0, 0, 4.64, 3.737, 4.702, 5.326, 0.92, 0.209);
    for (const [a, z, d] of [
      [hull, 3.34, 1.987],
      [steel, 4.57, 0.318],
      [green, 5.159, 0.753],
      [hull, 6.282, 1.358],
    ]) {
      b(pod, a, 0, 0, z, 4.032, 4.956, d, 0.981, 0.071);
    }
    for (const j of sides) {
      drive(pod, 0, j * 1.156, 7.714, 0.967);
      b(pod, steel, j * 1.274, 0, 7.03, 0.411, 3.59, 0.969, 0.144, 0.072);
    }
    panel(pod, alloy, [0, 2.484, 3.339], 1.79, 1.58, deck, 2);
    panel(pod, hull, [0, 2.484, 6.279], 1.88, 1.153, deck, 1);
    for (let i = 0; i < 7; i++) q(pod, steel, i * 0.223 - 0.669, 2.488, 5.14, 0.105, 0.037, 0.528);
    cabin(pod, [0, 2.514, 4.559], deck, 5);
    radiator(pod, [s * 2.043, 0, 4.716], 4.317, 2.63, side(s));
    for (const j of sides) {
      const f = group(pod, [s * 1.54, j * 1.994, 4.863], [0, 0, s * j * pi * 0.254]);
      b(f, dark, 0, 0, 0, 1.494, 0.203, 3.965, 0.077, 0.059);
      radiator(f, [0, j * 0.103, 0], 1.363, 3.802, j > 0 ? deck : under);
    }
  }
  b(p, hull, 0, 0, 4.087, 2.441, 3.643, 3.983, 0.53, 0.103);
}

export function large(id) {
  const p = new T.Group();
  p.name = 'Veridian_' + id;
  switch (id) {
    case 'heavy':
      heavy(p);
      break;
    case 'frigate':
      frigate(p);
      break;
    case 'freighter':
      freighter(p);
      aftDeck(p);
      p.scale.setScalar(1.721);
      break;
    default:
      throw new Error('Unknown ship ' + id);
  }
  return p;
}
// Standard freight spine sockets. T-pin seals sit in the unlit seam between
// armored pressure canisters. Two inset slots straddle a small brass mandrel.
function coupler(p, x, y, z, w, h, d) {
  b(p, black, x, y, z, w, h, d, 0.21 * h, 0.043);
  for (const s of sides) {
    const v = group(p, [x + s * w * 0.5, y, z], side(s));
    q(v, dark, 0, 0, 0.025, d * 0.78, h * 0.51, 0.184);
    for (const j of sides) {
      q(v, steel, j * d * 0.318, 0, 0.097, d * 0.163, h * 0.43, 0.116);
      q(v, brass, 0, j * h * 0.176, 0.104, d * 0.49, h * 0.061, 0.169);
      for (const k of sides) q(v, black, j * d * 0.318, k * h * 0.13, 0.162, d * 0.095, 0.093, 0.066);
    }
    q(v, steel, 0, 0, 0.111, d * 0.125, h * 0.36, 0.058);
    const f = group(p, [x, y + s * h * 0.5, z], s > 0 ? deck : under);
    q(f, hull, 0, 0, 0.038, w * 0.51, d * 0.737, 0.151);
    for (const j of sides) {
      q(f, steel, j * w * 0.217, 0, 0.125, w * 0.036, d * 0.657, 0.042);
      q(f, brass, j * w * 0.114, 0, 0.104, w * 0.047, d * 0.731, 0.116);
    }
  }
}
function suite(p, x, y, z, w, h, d, col, idx = 0) {
  const g = group(p, [x, y, z]),
    cut = Math.min(w, h) * 0.226;
  b(g, dark, 0, 0, 0, w, h, d, cut, 0.061);
  b(g, col, 0, 0, -0.042, w + 0.218, h + 0.21, d - 0.331, cut + 0.029, 0.071);
  b(g, steel, 0, 0, d * 0.5 - 0.11, w + 0.061, h + 0.077, 0.079, cut, 0.013);
  const span = h - 2 * cut;
  for (const s of sides) {
    const f = group(g, [s * (w * 0.5 + 0.109), 0, -0.042], side(s));
    panel(f, col, [0, span * 0.091, 0], d - 0.584, span * 0.713, [0, 0, 0], idx % 3);
    q(f, dark, 0, -span * 0.366, 0.01, d - 0.659, 0.112, 0.058);
    for (const j of sides) {
      const x = j * (d * 0.5 - 0.383);
      q(f, steel, x, -span * 0.366, 0.039, 0.243, 0.19, 0.052);
      q(f, brass, x, -span * 0.366, 0.067, 0.093, 0.127, 0.014);
    }
    if (idx % 2 === 1) q(f, mint, 0, -span * 0.366, 0.044, 0.227, 0.051, 0.023);
    // angling the detail strips across the upper rebates keeps them flush
    const r = group(
      g,
      [s * (w * 0.5 + 0.109 - (cut + 0.029) / 2), h * 0.5 + 0.105 - (cut + 0.029) / 2, -0.042],
      [0, 0, (-s * pi) / 4],
    );
    q(r, idx === 1 ? green : col, 0, 0.018, 0, (cut + 0.029) * 1.247, 0.068, d - 0.54);
    for (const k of sides) {
      q(r, dark, k * cut * 0.47, 0.054, 0, 0.031, 0.016, d - 0.679);
      for (const j of sides) q(r, steel, k * cut * 0.3, 0.051, j * (d * 0.5 - 0.405), 0.106, 0.043, 0.204);
    }
    panel(
      g,
      idx % 2 ? hull : steel,
      [0, s * (h * 0.5 + 0.105), -0.041],
      w - 2 * cut - 0.116,
      d - 0.556,
      s > 0 ? deck : under,
      idx % 3,
    );
  }
}
// LAND OFFICE. A low inspection nose, two retractable launch decks beneath the
// filing vault, and a raised stepped chart house on a cantilevered bronze race.
function frigate(p) {
  loft(p, black, [
    [-15.613, 4.51, 2.106, 0.768],
    [-13.76, 6.681, 3.612, 0.459],
    [-8.33, 7.252, 4.596, 0.01],
    [-6.131, 6.306, 4.2, 0.105],
    [-4.991, 4.661, 4.289, 0.08],
    [1.145, 4.666, 4.593, 0.23],
    [2.053, 6.816, 4.754, 0.041],
    [8.249, 6.98, 4.848, 0.04],
    [10.37, 5.41, 5.126, -0.119],
    [13.475, 5.43, 4.54, -0.14],
  ]);
  // Stacked articulated bow lip, open beveled sightline
  loft(p, hull, [
    [-16.056, 4.62, 1.223, 0.917],
    [-15.78, 5.331, 1.877, 0.854],
    [-13.74, 7.16, 2.592, 0.756],
    [-9.1, 7.16, 2.864, 0.68],
    [-8.657, 6.731, 2.512, 0.638],
  ]);
  loft(p, green, [
    [-15.97, 4.76, 0.593, -0.111],
    [-13.8, 6.962, 0.901, -0.513],
    [-9.101, 7.208, 0.942, -0.577],
  ]);
  opticBench(p, [0, 0.726, -16.06], 4.077, 0.858, 6, front);
  b(p, hull, 0, 1.523, -15.404, 4.62, 0.391, 1.829, 0.135, 0.054);
  b(p, dark, 0, -0.024, -15.203, 4.97, 0.322, 2.223, 0.12, 0.047);
  cabin(p, [0, -0.011, -16.314], front, 8);
  // Keel, two convex pressure jaws, and a ventral survey lock
  loft(p, dark, [
    [-15.809, 3.342, 0.342, -0.39],
    [-13.38, 5.172, 1.533, -1.02],
    [-10.62, 5.61, 2.308, -1.52],
    [-7.495, 5.092, 2.364, -1.791],
  ]);
  b(p, dark, 0, -2.344, -9.736, 4.492, 2.005, 5.481, 0.529, 0.143);
  b(p, steel, 0, -2.699, -9.49, 4.139, 1.574, 5.068, 0.431, 0.094);
  b(p, hull, 0, -2.733, -9.611, 4.236, 1.682, 4.107, 0.467, 0.069);
  hatch(p, [0, -3.572, -10.522], under);
  panel(p, steel, [0, -3.57, -8.656], 2.57, 1.489, under, 3);
  for (const s of sides) {
    const v = group(p, [s * 3.568, 0.749, -11.495], side(s));
    b(v, steel, 0, 0, 0, 4.382, 1.573, 0.243, 0.263, 0.035);
    panel(v, alloy, [0, 0, 0.123], 4.214, 1.401, [0, 0, 0], 1);
    q(v, dark, 0, -0.963, 0.058, 4.269, 0.156, 0.331);
    for (let i = 0; i < 4; i++)
      q(v, i === 0 ? brass : steel, -1.368 + i * 0.209, -0.964, 0.228, 0.119, 0.073, 0.031);
    const seam = group(p, [s * 2.766, -1.514, -10.11], side(s));
    b(seam, dark, 0.0, 0, 0.061, 3.599, 1.171, 0.43, 0.198, 0.041);
    for (let i = 0; i < 7; i++)
      q(seam, steel, -1.32 + i * 0.44, 0.033, 0.295, 0.121, 0.732, 0.168, [0, 0, 0.132]);
    b(p, green, s * 1.573, -2.688, -9.72, 1.259, 1.541, 3.263, 0.26, 0.064);
    cabin(p, [s * 2.213, -2.825, -9.729], side(s), 7);
    b(p, steel, s * 0.897, 2.096, -11.423, 1.49, 0.289, 4.441, 0.097, 0.031);
    panel(p, s === 1 ? hull : steel, [s * 0.897, 2.252, -11.444], 1.31, 4.136, deck, s === 1 ? 3 : 1);
  }
  b(p, green, 0, 1.927, -14.176, 3.956, 0.278, 0.779, 0.093, 0.031);
  const nose = group(p, [0, 1.89, -14.517], [-0.134, 0, 0]);
  for (const s of sides) {
    b(nose, hull, s * 1.151, -0.127, 0, 2.234, 0.309, 2.417, 0.094, 0.046);
    panel(nose, s === 1 ? hull : steel, [s * 0.994, 0.035, -0.773], 1.807, 0.752, deck, s === 1 ? 1 : 2);
    const seam = group(p, [s * 3.301, 1.783, -11.432], [0, 0, (-s * pi) / 4]);
    b(seam, steel, 0, -0.083, 0, 0.787, 0.196, 4.387, 0.054, 0.037);
    b(seam, hull, 0, 0.037, 0, 0.71, 0.117, 4.256, 0.028, 0.024);
    q(seam, dark, 0, 0.102, 0, 0.19, 0.037, 3.923);
    for (let i = 0; i < 13; i++)
      q(seam, i === 2 ? brass : steel, 0, 0.113, i * 0.283 - 1.719, 0.162, 0.051, 0.096);
    for (const j of sides) q(seam, black, j * 0.262, 0.095, 0, 0.033, 0.027, 3.565);
    const intake = group(p, [s * 3.588, -0.605, -11.393], side(s));
    b(intake, dark, 0, 0.08, -0.088, 4.662, 0.597, 0.348, 0.143, 0.049);
    channel(intake, [0, 0.097, 0.089], [0, 0, 0], 4.449, 0.536, 2);
    for (const j of sides)
      b(intake, j === 1 ? alloy : steel, 2.226 * j, 0.471, 0.128, 0.293, 1.073, 0.237, 0.076, 0.026);
    cabin(p, [s * 2.267, -2.653, -9.691], side(s), 6);
    b(p, green, s * 2.252, -2.534, -9.682, 0.08, 0.585, 2.831, 0.019, 0.015);
    b(p, hull, s * 1.447, -2.436, -12.471, 1.446, 1.663, 0.826, 0.368, 0.072);
    mount(opticBench(p, [s * 1.449, -2.284, -12.882], 1.134, 0.639, 2, front));
    b(p, steel, s * 1.573, -2.819, -12.819, 0.914, 0.317, 0.358, 0.082, 0.038);
    const fa = group(p, [s * 2.713, 0.551, -14.648], [0, pi - s * 0.577, 0]);
    b(fa, hull, 0, 0.223, 0, 2.45, 0.984, 0.579, 0.19, 0.057);
    b(fa, green, 0, 0.223, 0.271, 2.353, 0.681, 0.217, 0.155, 0.046);
    q(fa, black, 0, 0.223, 0.397, 2.027, 0.321, 0.083);
    for (let i = 0; i < 7; i++)
      q(fa, i % 3 === 0 ? mint : steel, (i - 3) * 0.268, 0.221, 0.456, 0.131, 0.097, 0.046);
  }
  for (const s of sides) {
    const z = -14.157;
    cyl(p, dark, [s * 1.186, 2.124, z], 0.411, 0.168, 'y', 10);
    cyl(p, alloy, [s * 1.186, 2.211, z], 0.337, 0.085, 'y', 10);
    cyl(p, mint, [s * 1.186, 2.26, z], 0.154, 0.037, 'y', 10);
  }
  coupler(p, 0, 0.219, -8.677, 6.845, 3.959, 0.704);
  suite(p, 0, 0.149, -6.815, 7.18, 4.824, 3.196, hull, 1);
  // Filing vault sits over a pass-through handling gallery
  b(p, dark, 0, 1.977, -1.91, 7.431, 2.316, 6.302, 0.431, 0.097);
  for (let i = 0; i < 3; i++) {
    const z = -3.92 + i * 2.048;
    suite(p, 0, 2.078, z, 7.463, 2.327, 2.01, i === 1 ? hull : alloy, i);
  }
  // Hinged lift tracks unfold the survey launch from the central gallery.
  b(p, hull, 0, -1.879, -1.907, 7.89, 1.363, 6.37, 0.364, 0.109);
  b(p, dark, 0, -2.384, -1.902, 6.021, 0.931, 5.971, 0.278, 0.084);
  b(p, steel, 0, -2.733, -1.901, 3.29, 0.579, 5.613, 0.147, 0.066);
  panel(p, green, [0, -3.025, -1.91], 2.824, 4.731, under, 3);
  for (const s of sides) {
    const hang = group(p, [s * 2.396, -0.188, -1.93], side(s));
    q(hang, black, 0, 0, 0, 5.953, 2.177, 0.201);
    q(hang, green, 0, 0.029, 0.132, 4.967, 1.756, 0.163);
    for (let i = 0; i < 13; i++) {
      q(hang, steel, (i - 6) * 0.355, 0.132, 0.224, 0.104, 1.492, 0.079);
      q(hang, i % 4 === 1 ? amber : emerald, (i - 6) * 0.354, 0.503, 0.277, 0.071, 0.294, 0.066);
    }
    for (const j of sides) {
      b(hang, steel, j * 2.617, -0.103, 1.221, 0.425, 2.428, 2.648, 0.093, 0.041);
      b(hang, green, j * 2.609, -0.109, 2.493, 0.531, 2.564, 0.421, 0.143, 0.057);
      q(hang, black, j * 2.603, 0, 2.713, 0.311, 1.476, 0.039);
      for (let i = 0; i < 4; i++) q(hang, mint, j * 2.609, (i - 1.5) * 0.314, 2.746, 0.18, 0.089, 0.039);
      b(hang, hull, 0, j * 1.236 - 0.117, 1.656, 5.772, 0.448, 1.688, 0.122, 0.048);
      q(hang, brass, 0, j * 1.201 - 0.127, 2.526, 4.277, 0.075, 0.082);
      for (let k = 0; k < 7; k++)
        q(hang, light, (k - 3) * 0.639, j * 1.247 - 0.108, 2.522, 0.144, 0.043, 0.052);
    }
    // Recessed hoist gear, a safety grille and the bay's running lights
    b(hang, green, 0, -1.716, 1.363, 5.982, 0.778, 1.056, 0.18, 0.049);
    channel(hang, [0, -1.699, 1.918], [0, 0, 0], 5.316, 0.615, 1);
    for (const j of sides) {
      q(hang, alloy, j * 2.932, -0.038, 1.964, 0.117, 2.377, 1.205);
      for (let k = 0; k < 6; k++)
        q(hang, k % 3 ? steel : brass, j * 2.916, -1.019 + k * 0.356, 2.538, 0.186, 0.09, 0.228);
      const lip = group(hang, [j * 2.383, 1.126, 2.481]);
      b(lip, steel, 0, 0, 0, 0.851, 0.416, 0.529, 0.118, 0.047);
      q(lip, dark, 0, 0, 0.249, 0.609, 0.212, 0.092);
      q(lip, amber, 0, 0, 0.315, 0.311, 0.091, 0.056);
    }
    for (let i = 0; i < 14; i++)
      q(hang, i % 3 === 1 ? brass : steel, (i - 6.5) * 0.266, 1.326, 1.794, 0.091, 0.071, 0.983);
    const tray = motion(p, s === -1 ? 'LaunchCatwalk' : 'ReturnCatwalk', [0, -0.975, -1.91]);
    b(tray, steel, 0, 0, 0, 2.607, 0.184, 4.492, 0.086, 0.039);
    b(tray, hull, 0, 0.101, 0, 2.209, 0.179, 4.151, 0.073, 0.029);
    for (const j of sides) {
      q(tray, brass, j * 1.17, 0.087, 0, 0.064, 0.029, 3.998);
      b(tray, green, -s * 1.466, -0.066, j * 1.365, 3.744, 0.216, 0.402, 0.085, 0.025);
      q(tray, steel, -s * 1.755, 0.052, j * 1.365, 3.07, 0.079, 0.132);
      for (let i = 0; i < 5; i++) q(tray, mint, j * 1.172, 0.101, (i - 2) * 0.839, 0.079, 0.026, 0.123);
    }
    for (const j of sides) {
      q(tray, hull, 0, 0.062, j * 2.097, 2.268, 0.177, 0.143);
      for (let k = 0; k < 11; k++)
        q(
          tray,
          k % 3 === 0 ? brass : steel,
          (k - 5) * 0.189,
          0.161,
          j * 2.065,
          0.093,
          0.023,
          0.164,
          [0, 0.41, 0],
        );
    }
    const launch = motion(p, s === -1 ? 'SurveyLaunch' : 'ReturnLaunch');
    skiff(launch);
  }
  coupler(p, 0, 0.09, 1.272, 6.97, 4.977, 0.724);
  suite(p, 0, 0.168, 3.112, 7.149, 5.695, 3.258, hull, 1);
  coupler(p, 0, 0.11, 4.912, 6.808, 4.886, 0.583);
  suite(p, 0, 0.291, 6.852, 7.024, 5.413, 3.58, steel, 2);
  coupler(p, 0, 0.021, 8.765, 6.691, 4.945, 0.738);
  // Tall stepped archive and forward beacon balconies
  b(p, dark, 0, 3.109, 2.053, 5.933, 1.647, 7.697, 0.48, 0.124);
  b(p, green, 0, 3.998, 1.586, 5.192, 1.414, 5.937, 0.51, 0.113);
  b(p, steel, 0, 4.553, 1.242, 4.209, 0.683, 5.039, 0.241, 0.089);
  b(p, black, 0, 4.916, 1.027, 3.874, 0.537, 4.816, 0.187, 0.052);
  cabin(p, [0, 4.936, -1.384], front, 10);
  b(p, hull, 0, 5.331, 1.014, 4.309, 0.577, 5.187, 0.201, 0.115);
  panel(p, steel, [0, 5.627, 0.109], 3.33, 2.872, deck, 1);
  for (const s of sides) {
    b(p, dark, s * 2.613, 4.027, 1.614, 0.235, 0.709, 4.603, 0.091, 0.047);
    b(p, green, s * 2.732, 4.041, 1.781, 0.222, 0.598, 3.947, 0.076, 0.041);
    registry(p, [s * 2.851, 4.023, 1.679], 2.189, side(s), 'R 108');
    for (const j of sides) {
      q(p, black, s * 2.834, 4.038, 1.649 + j * 1.418, 0.108, 0.47, 0.254);
      q(p, brass, s * 2.911, 4.036, 1.644 + j * 1.421, 0.067, 0.274, 0.115);
    }
    const skirt = group(p, [s * 3.635, 1.045, 3.285], side(s));
    b(skirt, hull, 0, 0.187, 0.142, 2.781, 0.98, 0.389, 0.196, 0.057);
    channel(skirt, [0, 0.207, 0.337], [0, 0, 0], 2.593, 0.773, s === 1 ? 0 : 2);
    const fender = group(p, [s * 3.764, -0.657, 3.451], side(s));
    b(fender, dark, 0, 0, 0, 2.691, 0.682, 0.448, 0.164, 0.039);
    cabin(fender, [0, 0.074, 0.221], [0, 0, 0], 6);
    for (const j of sides) q(fender, brass, 1.081 * j, 0.041, 0.223, 0.073, 0.351, 0.163);
    q(p, black, s * 2.087, 5.472, 0.965, 0.112, 0.119, 4.338);
    for (let j = 0; j < 12; j++)
      q(p, j % 4 ? steel : brass, s * 2.148, 5.467, -0.837 + j * 0.323, 0.048, 0.097, 0.138);
    cabin(p, [s * 1.938, 4.936, 0.94], side(s), 11, 2);
    b(p, steel, s * 2.941, 3.365, 2.414, 0.353, 0.622, 5.812, 0.108, 0.038);
    cabin(p, [s * 3.116, 3.435, 2.432], side(s), 14, 1);
    // Ventral storage wing carrying a second sealed rank of vaults.
    b(p, dark, s * 2.247, -2.237, 5.855, 3.193, 2.745, 8.059, 0.656, 0.092);
    for (let i = 0; i < 3; i++) {
      const z = 3.409 + i * 2.62;
      b(p, i === 1 ? green : alloy, s * 2.375, -2.573, z, 3.376, 2.519, 2.409, 0.533, 0.084);
      panel(p, i === 1 ? teal : alloy, [s * 4.062, -2.568, z], 2.047, 1.249, side(s), i);
      panel(p, hull, [s * 2.374, -3.835, z], 1.913, 1.777, under, 2);
    }
    opticBench(p, [s * 2.376, -2.598, 2.187], 1.981, 0.924, 3, front);
    // Outboard baseline instruments rotate about their long axis.
    for (const [z, y, x, l] of [
      [-7.056, 0.306, 3.777, 3.847],
      [5.501, 0.359, 3.754, 4.116],
    ]) {
      b(p, dark, s * x, y, z, 1.236, 1.484, 1.657, 0.319, 0.086);
      // Both the fixed collar and rotating shaft bridge the gap to the hull.
      mount(cyl(p, brass, [s * (x + 0.629), y, z], 0.494, 0.234, 'x', 12));
      const frame = group(p, [s * (x + 0.589), y, z], side(s));
      disk(frame, steel, 0, 0, 0, 0.619, 0.11, 12);
      disk(frame, dark, 0, 0, 0.087, 0.579, 0.073, 12);
      for (let i = 0; i < 12; i++) {
        const a = (tau * i) / 12;
        disk(frame, i % 3 ? brass : mint, 0.519 * Math.cos(a), 0.519 * Math.sin(a), 0.14, 0.042, 0.069, 6);
      }
      b(frame, dark, 0, -0.652, -0.569, 1.824, 0.415, 1.176, 0.108, 0.048);
      q(frame, brass, 0, -0.735, 0.083, 1.217, 0.126, 0.093);
      const fin = motion(p, (s === 1 ? 'Starboard' : 'Port') + (z < 0 ? 'Forward' : 'Aft') + 'Array', [
        s * (x + 0.711),
        y,
        z,
      ]);
      mount(cyl(fin, dark, [s * 0.347, 0, 0], 0.367, 0.817, 'x', 12));
      b(fin, steel, s * l * 0.481, 0, 0, l * 0.875, 0.391, 1.272, 0.134, 0.052);
      b(fin, hull, s * l * 0.568, 0, -0.243, l * 0.769, 0.431, 0.537, 0.127, 0.041);
      b(fin, green, s * l * 0.625, 0, 0.572, l * 0.601, 0.383, 0.561, 0.119, 0.035);
      for (const j of sides) {
        q(fin, optic, s * l * 0.555, j * 0.211, 0.382, l * 0.676, 0.037, 0.628);
        for (let k = 0; k < 9; k++)
          q(fin, steel, s * (l * (0.232 + k * 0.077)), j * 0.237, 0.382, 0.026, 0.016, 0.606);
      }
      b(fin, alloy, s * l * 0.96, 0, -0.008, 0.649, 0.619, 1.741, 0.136, 0.066);
      b(fin, dark, s * l * 0.96, 0, -0.938, 0.537, 0.462, 0.409, 0.096, 0.024);
      q(fin, mint, s * l * 0.96, 0, -1.154, 0.324, 0.148, 0.039);
      cyl(fin, black, [s * 0.321, 0, 0], 0.421, 0.422, 'x', 12);
      cyl(fin, steel, [s * 0.409, 0, 0], 0.461, 0.128, 'x', 12);
      for (const j of sides) {
        q(fin, brass, s * l * 0.514, j * 0.226, -0.184, l * 0.647, 0.043, 0.071);
        q(fin, dark, s * l * 0.933, j * 0.28, 0.127, 0.367, 0.181, 1.197);
        for (let i = 0; i < 4; i++)
          q(fin, i % 3 ? steel : emerald, s * l * 0.936, j * 0.387, -0.339 + i * 0.289, 0.239, 0.079, 0.142);
      }
      for (let i = 0; i < 6; i++) q(fin, steel, s * l * (0.265 + i * 0.107), 0, -0.514, 0.193, 0.244, 0.093);
    }
  }
  cyl(p, steel, [0, 5.672, 1.573], 1.306, 0.36, 'y', 12);
  cyl(p, brass, [0, 5.908, 1.573], 1.207, 0.18, 'y', 12);
  const race = motion(p, 'RegistryAerial', [0, 6.02, 1.573]);
  cyl(race, green, [0, 0.081, 0], 1.055, 0.253, 'y', 12);
  b(race, hull, 0, 0.46, 0, 1.148, 0.792, 0.974, 0.186, 0.069);
  b(race, steel, 0, 0.927, 0, 5.321, 0.413, 0.729, 0.121, 0.051);
  for (const s of sides) {
    b(race, hull, 1.887 * s, 0.97, 0, 1.516, 0.61, 0.921, 0.166, 0.054);
    mount(opticBench(race, [1.884 * s, 0.984, -0.463], 1.273, 0.29, 4, front, false));
  }
  spire(p, 0.928, 5.609, 2.968, 0.807);
  // Offset uplink tower lives aft of the rotating radio baseline.
  b(p, dark, -0.66, 4.536, 4.875, 2.966, 2.353, 2.233, 0.438, 0.137);
  b(p, green, -0.66, 5.551, 4.865, 2.264, 1.262, 1.699, 0.336, 0.079);
  b(p, steel, -0.811, 6.263, 4.87, 1.827, 0.441, 1.587, 0.169, 0.067);
  cabin(p, [-0.722, 5.782, 5.718], [0, 0, 0], 5);
  spire(p, -1.194, 6.483, 4.648, 2.081);
  spire(p, -0.523, 6.483, 5.139, 1.419);
  const beaconHouse = group(p, [0, 4.272, -1.433], front);
  b(beaconHouse, steel, 0, 0, -0.044, 3.833, 0.747, 0.529, 0.172, 0.046);
  cabin(beaconHouse, [0, 0.034, 0.224], [0, 0, 0], 9);
  for (const s of sides) {
    q(beaconHouse, brass, s * 1.723, 0, 0.224, 0.084, 0.484, 0.075);
    b(race, hull, s * 1.892, 0.958, 0.471, 1.288, 0.459, 0.179, 0.113, 0.052);
    for (let k = 0; k < 6; k++)
      q(race, k === 4 ? brass : steel, s * (1.489 + k * 0.157), 0.989, 0.566, 0.077, 0.219, 0.053);
    q(race, brass, 0.739 * s, 0.938, -0.351, 0.871, 0.095, 0.08);
    q(race, steel, 0.759 * s, 1.178, 0, 0.823, 0.123, 0.258);
  }
  const transmitter = group(p, [0, 3.231, 5.895]);
  channel(transmitter, [0, 0.081, 0], [0, 0, 0], 5.008, 0.731, 4);
  // Stern drive bridge, exposed vein of equipment and four vertical drives
  b(p, dark, 0, 0.07, 11.98, 7.169, 4.738, 5.63, 1.207, 0.143);
  b(p, green, 0, 0.09, 9.987, 7.633, 5.174, 1.469, 1.251, 0.101);
  for (const s of sides) {
    const f = group(p, [s * 2.316, 0.194, 0]);
    b(f, hull, 0, 0, 12.362, 4.084, 5.682, 5.345, 1.05, 0.186);
    b(f, steel, 0, 0, 14.798, 3.951, 5.521, 1.112, 0.991, 0.131);
    b(f, dark, 0, 0, 15.202, 3.711, 5.378, 0.971, 0.886, 0.119);
    for (const j of sides) drive(f, 0, j * 1.284, 15.937, 1.083);
    radiator(f, [s * 2.049, 0, 12.251], 4.145, 3.216, side(s));
    for (const j of sides) {
      const shroud = group(f, [1.507 * s, j * 2.304, 12.487], [0, 0, (-s * j * pi) / 4]);
      b(shroud, steel, 0, 0, 0, 1.253, 0.137, 3.611, 0.037, 0.031);
      panel(shroud, hull, [0, 0.073 * j, 0], 1.134, 3.432, j === 1 ? deck : under, 3);
      q(shroud, brass, 0.543 * s, 0, 0, 0.057, 0.162, 3.215);
    }
    b(f, steel, 1.422 * s, 0, 15.657, 0.613, 3.936, 0.292, 0.153, 0.05);
    channel(f, [1.447 * s, 0, 15.802], [0, 0, half], 3.576, 0.578, 3);
    for (const j of sides) {
      b(f, hull, 0, 2.464 * j, 15.709, 1.649, 0.351, 0.429, 0.114, 0.034);
      for (let i = 0; i < 5; i++)
        q(f, i === 2 ? amber : steel, (i - 2) * 0.266, j * 2.462, 15.941, 0.148, 0.129, 0.061);
    }
    for (const j of sides) {
      const core = group(f, [0, j * 2.796, 12.068]);
      b(core, dark, 0, 0, 0, 1.716, 0.246, 3.684, 0.078, 0.063);
      radiator(core, [0, j * 0.124, 0], 1.689, 3.602, j === 1 ? deck : under);
    }
    b(f, alloy, s * 1.858, 0.006, 10.236, 0.723, 3.616, 1.29, 0.226, 0.054);
    for (const j of sides) q(f, brass, s * 2.218, j * 1.151, 10.276, 0.063, 0.163, 0.961);
    hatch(f, [s * 2.017, 0.063, 8.961], side(s));
    b(f, hull, s * 1.409, 0.069, 8.985, 1.219, 2.106, 1.829, 0.193, 0.078);
  }
}

// Heavy service channels, built in the outward-facing frame. Shaded slots
// for actuators, bright safety pins, reinforcing screw tabs and deck lighting.
function channel(p, at, rot, w, h, phase = 0) {
  const f = group(p, at, rot);
  b(f, black, 0, 0, 0.003, w, h, 0.155, 0.145 * h, 0.023);
  for (const s of sides) {
    q(f, steel, 0, s * h * 0.449, 0.142, w * 0.939, 0.071, 0.192);
    q(f, brass, 0, s * h * 0.315, 0.086, w * 0.917, 0.029, 0.041);
  }
  const n = Math.max(3, Math.floor(w / 0.625)),
    step = (w - 0.24) / n;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * step,
      j = (i + phase) % 7;
    if (j === 0 || j === 4) {
      q(f, steel, x, 0, 0.153, step * 0.738, h * 0.793, 0.218);
      q(f, dark, x, 0, 0.274, step * 0.516, h * 0.59, 0.071);
      q(f, j ? brass : alloy, x, 0, 0.311, step * 0.196, h * 0.41, 0.064);
    } else if (j === 1 || j === 2 || j === 5) {
      q(f, green, x, 0, 0.093, step * 0.827, h * 0.706, 0.073);
      for (const s of sides) q(f, s === 1 ? emerald : steel, x, s * 0.097, 0.154, step * 0.626, 0.071, 0.069);
    } else {
      for (let j = 0; j < 4; j++)
        q(f, hull, x + (j - 1.5) * step * 0.198, 0, 0.102, 0.047, h * 0.533, 0.104, [0, 0, -0.136]);
    }
  }
}
// A sealed claim capsule is interchangeable with two blocks of compacted ore.
// End diaphragms and dovetails are the same across the entire line.
function payload(p, idx, s, square = false) {
  const w = 2.209;
  function drum(y, r, h, m, n = 12, top = r) {
    const o = cyl(p, m, [0, y, 0], r, h, 'y', n, top);
    o.rotation.y = pi / n;
    return o;
  }
  if (!square) {
    drum(0, w, 8.38, dark);
    drum(0, 2.342, 1.884, green);
    for (const j of sides) {
      drum(2.649 * j, w + 0.045, 2.798, idx === 3 ? hull : alloy);
      drum(1.109 * j, w + 0.137, 0.103, brass);
      drum(1.257 * j, w + 0.166, 0.156, steel);
      drum(3.853 * j, w + 0.175, 0.43, hull);
      drum(4.469 * j, 2.041, 0.281, brass);
      const cap = drum(j * 4.079, j > 0 ? 2.33 : 1.886, 0.952, steel, 12, j > 0 ? 1.886 : 2.33);
      if (j > 0) mount(cap); // Upper lip gripped by the loader jaws.
      drum(j * 4.336, 1.892, 0.761, green);
      drum(j * 4.691, 1.677, 0.215, dark);
      drum(j * 4.793, 1.057, 0.204, hull);
      drum(j * 4.997, 0.735, 0.26, steel);
      drum(j * 5.122, 0.556, 0.07, black);
      // The end lights lose their small steel pedestals beyond the close tier.
      drum(j * 5.159, 0.396, 0.056, optic).userData.closeOnly = true;
      drum(j * 5.191, 0.153, 0.046, mint).userData.closeOnly = true;
    }
    for (let i = 0; i < 12; i++) {
      const f = group(p, [0, 0, 0], [0, (i * tau) / 12, 0]);
      for (const j of sides) {
        q(f, dark, 0.508, j * 2.48, 2.18, 0.027, 2.157, 0.018);
        q(f, steel, 0.459, j * 2.497, 2.18, 0.018, 2.117, 0.017);
        for (const k of sides) q(f, steel, k * 0.287, j * 3.497, 2.184, 0.088, 0.13, 0.049);
        if (i % 3 !== 0) {
          q(f, black, 0, j * 1.646, 2.179, 0.416, 0.081, 0.017);
          q(f, steel, 0, j * 1.657, 2.206, 0.311, 0.034, 0.049);
        } else {
          q(f, hull, 0, j * 2.534, 2.194, 0.478, 2.452, 0.122);
          q(f, brass, 0, j * 2.658, 2.261, 0.129, 2.146, 0.043);
          for (let n = 0; n < 3; n++) q(f, steel, 0, j * (1.633 + n * 0.77), 2.282, 0.426, 0.093, 0.128);
        }
        if (i % 2 === 0) q(f, dark, 0, j * 3.816, 2.343, 0.402, 0.355, 0.195);
      }
      if (i % 3 === 0) {
        q(f, black, 0, 0.056, 2.283, 0.19, 1.443, 0.13);
        q(f, emerald, 0, 0.166, 2.349, 0.086, 0.614, 0.058);
        q(f, amber, 0, -0.522, 2.349, 0.093, 0.102, 0.049);
      } else {
        for (const j of sides) q(f, brass, j * 0.389, 0, 2.259, 0.067, 1.789, 0.028);
        if ((i + 2) % 3 === 0) badge(f, [0, 0.01, 2.269], 0.601, [0, 0, 0]).userData.maxLod = 1;
      }
    }
  } else {
    b(p, black, 0, 0, 0, 4.398, 9.452, 4.511, 0.832, 0.133);
    for (const j of sides) {
      const y = j * 2.366;
      b(p, steel, 0, y, 0, 4.676, 4.561, 4.833, 0.699, 0.145);
      b(p, hull, 0, y, 0, 4.765, 4.686, 4.251, 0.709, 0.112);
      b(p, green, 0, y, 0, 4.893, 4.795, 1.009, 0.792, 0.051);
      for (const a of sides) {
        const g = group(p, [2.406 * a, y, 0], side(a));
        for (const k of sides) {
          b(g, alloy, 1.237 * k, 0, 0.083, 1.483, 2.904, 0.244, 0.27, 0.046);
          panel(g, j === 1 ? alloy : hull, [1.238 * k, 0, 0.205], 1.329, 2.59, [0, 0, 0], k === j ? 1 : 2);
          q(g, brass, 0, k * 1.306, 0.089, 0.586, 0.161, 0.147);
        }
        q(g, black, 0, 0, 0.067, 0.337, 2.196, 0.101);
        for (let k = 0; k < 5; k++)
          q(g, k === 3 ? amber : emerald, 0, (k - 2) * 0.333, 0.127, 0.119, 0.17, 0.046);
      }
      panel(p, hull, [0, y, 2.421], 3.937, 2.706, [0, 0, 0], 3);
      panel(p, alloy, [0, y, -2.421], 3.937, 2.706, front, 3);
    }
    for (const j of sides) {
      drum(j * 4.939, 1.434, 0.369, steel);
      drum(j * 5.114, 0.783, 0.31, hull);
      drum(j * 5.274, 0.569, 0.096, brass);
    }
  }
  for (const j of sides) {
    const f = group(p, [0, 0, 0], [0, (pi / 4) * j, 0]);
    for (const k of sides) {
      q(f, black, 0, 4.453 * k, 1.94, 0.518, 0.483, 0.199);
      q(f, brass, 0, 4.46 * k, 2.052, 0.344, 0.12, 0.06);
    }
  }
}
// Crosshead runs on two parallel nested tracks above the container. Move the
// whole capsule at constant attitude and never through its neighbours.
function loader(p, i, s, z, canMove) {
  const rail = group(p, [0, 4.637, z]);
  const cradle = canMove ? motion(rail, s < 0 ? 'ExchangeFork1' : 'ExchangeFork2') : group(rail);
  const carriage = canMove ? motion(rail, s < 0 ? 'MiddleSlider1' : 'MiddleSlider2') : group(rail);
  mount(b(rail, dark, s * 5.222, 0, 0, 4.686, 1.329, 3.04, 0.234, 0.092));
  b(rail, hull, s * 5.263, 0.237, 0, 4.569, 1.203, 2.917, 0.274, 0.077);
  panel(rail, i === 1 ? green : steel, [s * 5.208, 0.847, 0], 4.141, 2.534, deck, 3);
  for (const j of sides) {
    q(rail, black, s * 5.129, 0.189, j * 1.49, 4.487, 0.581, 0.187);
    q(rail, brass, s * 5.128, 0.22, j * 1.609, 4.302, 0.146, 0.083);
    for (let k = 0; k < 7; k++)
      q(rail, k % 3 ? steel : amber, s * (3.904 + k * 0.508), 0.204, j * 1.685, 0.158, 0.258, 0.101);
    const slider = b(carriage, steel, s * 5.992, 0.091, j * 0.961, 5.477, 0.83, 0.526, 0.193, 0.021);
    q(carriage, brass, s * 6.094, 0.523, j * 0.958, 4.872, 0.096, 0.176);
    const fork = b(cradle, dark, -s * 1.858, 0.031, j * 0.94, 4.715, 0.546, 0.595, 0.13, 0.033);
    if (canMove) {
      mount(slider);
      mount(fork);
    }
    for (let k = 0; k < 6; k++)
      q(cradle, alloy, -s * (k * 0.401 + 0.631), 0.311, j * 0.94, 0.205, 0.044, 0.449);
  }
  // Reach around a universal top fixture.
  cyl(cradle, hull, [0, -0.003, 0], 1.206, 0.86, 'y', 12);
  cyl(cradle, brass, [0, -0.449, 0], 1.084, 0.177, 'y', 12);
  cyl(cradle, dark, [0, -0.71, 0], 0.924, 0.574, 'y', 12);
  mount(b(cradle, green, 0, 0.449, 0, 2.741, 0.796, 2.631, 0.167, 0.066));
  b(cradle, steel, 0, 0.805, 0, 2.671, 0.488, 2.481, 0.161, 0.058);
  panel(cradle, dark, [0, 1.059, 0], 2.382, 2.057, deck, 1);
  const end = group(cradle, [s * 1.371, 0.313, 0], side(s));
  q(end, black, 0, 0, 0, 1.991, 0.327, 0.203);
  for (let k = 0; k < 7; k++)
    q(end, k === 5 ? amber : mint, (k - 3) * 0.257, 0.035, 0.111, 0.106, 0.096, 0.058);
  for (const j of sides) {
    mount(b(cradle, steel, 0, -0.34, 1.667 * j, 1.933, 1.327, 0.736, 0.248, 0.071));
    mount(b(cradle, dark, 0, -0.638, 2.047 * j, 1.779, 1.888, 0.411, 0.297, 0.034));
    b(cradle, brass, 0, -1.376, 2.061 * j, 1.186, 0.326, 0.489, 0.086, 0.021);
    disk(cradle, steel, 0, -0.691, 2.263 * j, 0.337, 0.15, 10);
    disk(cradle, hull, 0, -0.691, 2.333 * j, 0.208, 0.14, 10);
  }
  const load = group(cradle, [0, -5.879, 0]);
  payload(load, i, s, i === 0 || i === 4);
  cradle.position.x = s * 8.092;
}
// Rotary separation drum. Alternating dark filtration beds and bright indexing
// bands travel behind a fixed calibrated housing at each end.
function mill(p, z) {
  const bush = group(p, [0, 4.957, z]);
  const r = motion(bush, z < 0 ? 'CoarseRefiner' : 'FineRefiner');
  disk(r, black, 0, 0, 0, 2.266, 9.714, 16);
  for (const j of sides) {
    disk(bush, steel, 0, 0, 5.116 * j, 2.414, 0.671, 16);
    disk(bush, brass, 0, 0, 4.77 * j, 2.372, 0.169, 16);
    disk(bush, dark, 0, 0, 5.541 * j, 2.303, 0.456, 16);
    disk(r, hull, 0, 0, 3.862 * j, 2.418, 1.347, 16);
    disk(r, green, 0, 0, 1.114 * j, 2.368, 1.723, 16);
    disk(r, alloy, 0, 0, 2.563 * j, 2.321, 0.539, 16);
    b(bush, hull, 0, -1.629, 5.118 * j, 5.024, 4.441, 1.167, 0.817, 0.072);
    b(bush, green, 0, -1.513, 5.121 * j, 5.157, 4.221, 0.617, 0.798, 0.054);
  }
  for (let i = 0; i < 16; i++) {
    const f = group(r, [0, 0, 0], [0, 0, ((i + 0.5) * tau) / 16]);
    // The coarser drum facets no longer reach every bed around the circumference.
    f.userData.maxLod = 1;
    q(f, i % 5 === 0 ? alloy : hull, 0, 2.369, 0, 0.642, 0.244, 8.654);
    q(f, black, 0, 2.492, 0, 0.51, 0.037, 6.611);
    for (let j = 0; j < 12; j++)
      q(f, i % 4 ? steel : emerald, 0, 2.518, (j - 5.5) * 0.497, 0.349, 0.047, 0.114);
    for (const j of sides) {
      q(f, steel, 0, 2.593, 3.802 * j, 0.477, 0.229, 0.392);
      q(f, brass, 0, 2.731, 3.812 * j, 0.213, 0.083, 0.231);
      q(f, brass, 0, 2.562, 3.239 * j, 0.474, 0.079, 0.094);
    }
  }
}
// MOTHER LODE. High gantries and open slits between the ore cassettes give
// a line of sight right through the extraction train.
function freighter(p) {
  // keep the spine narrow between the cargo cranes
  b(p, dark, 0, 0.362, -0.374, 5.328, 3.513, 31.441, 0.761, 0.149);
  b(p, green, 0, 0.893, -0.365, 6.691, 2.416, 29.73, 0.613, 0.101);
  b(p, hull, 0, -1.647, -0.444, 4.059, 2.022, 33.67, 0.41, 0.101);
  for (let j = 0; j < 5; j++) {
    const z = (j - 2) * 5.067 - 0.941;
    for (const s of sides) {
      mount(b(p, hull, s * 3.469, 2.673, z, 1.194, 4.755, 2.964, 0.346, 0.111));
      b(p, steel, s * 3.544, 2.916, z, 1.306, 4.211, 0.872, 0.406, 0.056);
      const moving = (j === 1 && s < 0) || (j === 3 && s > 0);
      loader(p, j, s, z, moving);
    }
    b(p, steel, 0, -2.17, z, 4.047, 1.66, 3.387, 0.497, 0.065);
    panel(p, green, [0, -3.005, z], 2.749, 3.017, under, 3);
    for (const s of sides) {
      b(p, hull, s * 2.063, -1.292, z, 1.22, 2.708, 3.832, 0.399, 0.126);
      channel(p, [s * 2.682, -1.615, z], side(s), 3.199, 0.947, j);
    }
  }
  for (const z of [-6.912, 5.021]) mill(p, z);
  b(p, green, 0, 3.892, -0.954, 5.266, 4.919, 1.911, 1.151, 0.115);
  b(p, hull, 0, 4.786, -0.941, 4.986, 4.689, 1.286, 1.278, 0.09);
  panel(p, hull, [0, 7.133, -0.942], 2.174, 1.067, deck, 1);
  // Survey tractor, deliberately offset glazed cab on the high port shoulder.
  loft(p, black, [
    [-23.474, 4.513, 2.384, 1.361],
    [-22.666, 6.855, 3.621, 1.292],
    [-20.261, 8.061, 5.297, 0.903],
    [-16.573, 8.193, 6.774, 0.572],
    [-15.109, 5.934, 6.021, 0.572],
    [-13.004, 4.728, 4.139, 0.512],
  ]);
  loft(p, hull, [
    [-23.569, 4.633, 1.939, 1.724],
    [-22.83, 6.509, 3.469, 1.757],
    [-19.28, 8.423, 4.428, 1.612],
    [-16.807, 8.493, 4.44, 1.611],
  ]);
  mount(opticBench(p, [0, 1.781, -23.566], 3.896, 1.082, 5, front));
  b(p, green, 0, 2.762, -22.746, 5.066, 0.418, 2.127, 0.146, 0.068);
  b(p, hull, 0, 0.497, -22.681, 4.823, 0.711, 2.179, 0.214, 0.065);
  cabin(p, [0, 0.496, -23.77], front, 12);
  b(p, steel, 0, 3.068, -21.476, 4.982, 0.863, 2.242, 0.235, 0.071);
  panel(p, hull, [0, 3.505, -21.599], 4.189, 1.905, deck, 3);
  b(p, green, 0, 1.502, -17.608, 9.46, 5.793, 5.769, 1.428, 0.165);
  b(p, hull, 0, 0.792, -17.539, 9.734, 6.387, 4.786, 1.528, 0.157);
  b(p, dark, 0, -1.761, -18.359, 7.366, 4.779, 5.921, 1.146, 0.151);
  // Forward assay dock with twin side vents and one nested orbital tug.
  b(p, steel, 0, -3.65, -18.626, 6.939, 1.577, 6.531, 0.481, 0.085);
  b(p, hull, 0, -4.196, -18.567, 6.291, 0.977, 6.177, 0.277, 0.103);
  b(p, black, 0, -4.731, -18.714, 4.386, 0.357, 5.503, 0.081, 0.037);
  const tender = group(p, [0, -5.377, -18.891]);
  skiff(tender, 'ceiling');
  for (const s of sides) {
    b(p, steel, 1.47 * s, -4.996, -18.702, 0.714, 0.914, 4.594, 0.18, 0.063);
    q(p, green, 1.461 * s, -5.432, -18.713, 0.663, 0.211, 4.318);
    for (let i = 0; i < 5; i++) q(p, mint, 1.472 * s, -5.551, -20.434 + i * 0.884, 0.154, 0.063, 0.267);
    b(p, alloy, 2.914 * s, -1.89, -19.098, 2.661, 3.128, 5.591, 0.617, 0.092);
    panel(p, steel, [2.914 * s, -1.89, -21.895], 1.843, 2.496, front, 2);
    hatch(p, [s * 4.246, -1.913, -20.204], side(s));
    channel(p, [s * 4.246, -1.784, -17.991], side(s), 2.177, 0.996, 3);
    b(p, hull, 2.168 * s, -0.518, -21.946, 1.277, 1.906, 1.843, 0.39, 0.087);
    opticBench(p, [2.167 * s, -0.439, -22.872], 0.953, 0.694, 2, front);
    b(p, dark, 4.704 * s, 1.459, -18.182, 1.293, 3.011, 5.736, 0.541, 0.11);
    channel(p, [5.348 * s, 0.802, -18.357], side(s), 4.669, 0.893, 2);
    panel(p, alloy, [5.358 * s, 1.976, -18.379], 4.937, 1.232, side(s), 1);
    b(p, steel, s * 4.562, 1.398, -21.032, 1.294, 2.441, 1.093, 0.396, 0.089);
    for (let i = 0; i < 3; i++)
      q(p, i === 0 ? brass : green, s * 4.544, 0.847 + i * 0.553, -21.591, 0.708, 0.226, 0.126);
    b(p, hull, s * 3.818, 3.293, -17.513, 1.098, 1.346, 4.773, 0.277, 0.081);
    radiator(p, [s * 3.801, 3.966, -17.505], 1.079, 4.413, deck);
  }
  b(p, hull, -0.468, 4.506, -17.663, 6.331, 1.439, 5.326, 0.512, 0.121);
  b(p, steel, -1.442, 5.488, -17.861, 4.224, 1.016, 4.784, 0.331, 0.074);
  b(p, green, -1.652, 6.137, -18.313, 3.752, 0.943, 3.58, 0.301, 0.061);
  b(p, black, -1.696, 6.735, -18.516, 3.466, 0.673, 3.102, 0.157, 0.05);
  cabin(p, [-1.697, 6.807, -20.069], front, 9);
  cabin(p, [-3.432, 6.807, -18.534], side(-1), 8);
  b(p, hull, -1.712, 7.137, -18.489, 3.861, 0.518, 3.669, 0.174, 0.091);
  registry(p, [-3.531, 6.183, -18.369], 2.461, side(-1), 'EX 54');
  panel(p, alloy, [-1.695, 7.401, -18.464], 3.39, 3.073, deck, 3);
  spire(p, -2.721, 7.464, -17.586, 2.129);
  spire(p, -2.216, 7.467, -17.339, 1.726);
  spire(p, 1.817, 5.232, -17.016, 1.607);
  hatch(p, [1.442, 5.232, -18.644], deck);
  for (const j of sides) {
    const z = -14.032 + j * 0.372;
    b(p, j === 1 ? steel : green, 0, 0.366, z, 6.785, 7.707, 0.716, 1.261, 0.047);
  }
  b(p, dark, 0, 4.803, -13.21, 5.747, 5.596, 1.859, 1.541, 0.136);
  b(p, hull, 0, 4.778, -13.61, 5.546, 5.361, 1.683, 1.538, 0.114);
  panel(p, steel, [0, 5.628, -14.453], 3.982, 1.848, front, 3);
  cabin(p, [0, 6.982, -14.453], front, 10);
  // Refinery and drive gantries
  b(p, hull, 0, 0.063, 12.74, 9.382, 9.714, 3.288, 1.858, 0.168);
  b(p, dark, 0, 1.006, 12.855, 9.754, 6.687, 2.379, 1.534, 0.074);
  b(p, green, 0, 4.466, 11.85, 6.211, 5.621, 2.451, 1.079, 0.156);
  b(p, hull, 0, 5.294, 12.363, 6.002, 4.393, 2.688, 1.176, 0.127);
  panel(p, alloy, [0, 7.492, 12.364], 3.241, 2.341, deck, 1);
  suite(p, 0, -0.032, 15.865, 11.434, 9.317, 4.026, hull, 2);
  coupler(p, 0, 0, 18.096, 10.381, 8.328, 0.984);
  b(p, steel, 0, 0.017, 19.636, 8.938, 7.265, 3.311, 1.434, 0.143);
  b(p, dark, 0, 0.064, 21.044, 8.671, 7.048, 2.987, 1.409, 0.16);
  for (const s of sides) {
    const g = group(p, [5.203 * s, -0.269, 0]);
    b(g, dark, 0, 0, 18.699, 5.066, 8.288, 7.436, 1.211, 0.222);
    b(g, green, 0, 0, 18.277, 5.323, 8.541, 4.404, 1.244, 0.127);
    b(g, hull, 0, 0, 19.321, 5.406, 8.619, 3.841, 1.273, 0.111);
    b(g, steel, 0, 0, 21.378, 5.418, 8.532, 1.169, 1.278, 0.097);
    b(g, dark, 0, 0, 21.947, 4.816, 8.143, 1.124, 0.992, 0.116);
    radiator(g, [s * 2.703, 0, 19.162], 3.196, 5.412, side(s));
    channel(g, [s * 2.658, 0, 16.723], [0, s * half, half], 4.794, 0.831, 5);
    b(g, steel, -0.429 * s, -0.007, 15.373, 4.919, 7.753, 1.694, 1.084, 0.123);
    hatch(g, [s * 2.058, 0.117, 15.385], side(s));
    b(g, hull, -0.275 * s, 3.576, 14.781, 2.641, 2.788, 3.062, 0.584, 0.093);
    panel(g, alloy, [-0.267 * s, 3.83, 13.249], 1.861, 1.742, front, 2);
    channel(g, [s * 1.055, 3.764, 14.925], side(s), 2.43, 1.056, 1);
    spire(g, -0.613 * s, 4.979, 14.484, s === 1 ? 1.921 : 2.631);
    spire(g, -0.049 * s, 4.982, 14.489, 1.432);
    for (const j of sides) {
      radiator(g, [0, j * 4.312, 19.341], 2.444, 3.644, j === 1 ? deck : under);
      drive(g, 0, j * 1.939, 22.724, 1.621, true);
      if (s === 1) drive(p, 0, j * 1.545, 22.773, 1.274, true);
      const f = group(g, [s * 2.118, j * 3.79, 18.25], [0, 0, (-s * j * pi) / 4]);
      b(f, hull, 0, 0, 0, 4.737, 0.879, 5.961, 0.186, 0.118);
      radiator(f, [0, j * 0.445, 0], 4.352, 5.451, j === 1 ? deck : under);
      q(f, brass, 2.363 * s, 0, 0, 0.163, 0.511, 5.184);
      b(f, steel, s * 2.254, 0, -2.734, 0.782, 0.942, 1.264, 0.26, 0.057);
      q(f, mint, 2.221 * s, j * 0.117, -3.384, 0.466, 0.156, 0.101);
    }
  }
}

// A second tug dock above the drive bank. The cradle keys into the service
// rail rather than the power plant. Keep exhaust lanes clear below the apron.
function aftDeck(p) {
  const tug = group(p, [-0.729, 5.861, 16.117]);
  skiff(tug, 'deck');
  mount(b(p, dark, -0.73, 4.913, 16.192, 3.941, 0.576, 4.024, 0.206, 0.053));
  mount(b(p, steel, -0.73, 5.164, 16.164, 3.598, 0.323, 3.91, 0.118, 0.044));
  b(p, optic, -0.732, 5.333, 16.157, 2.597, 0.209, 3.669, 0.106, 0.027);
  for (const s of sides) {
    const x = -0.729 + s * 1.295;
    b(p, hull, x, 5.471, 16.188, 0.366, 0.513, 3.645, 0.139, 0.046);
    for (let i = 0; i < 8; i++)
      q(p, i % 3 === 1 ? amber : mint, x, 5.741, 14.751 + i * 0.41, 0.193, 0.037, 0.143);
    for (const j of sides) {
      b(p, brass, -0.729 + s * 0.712, 5.507, 16.19 + 0.633 * j, 0.626, 0.361, 0.341, 0.077, 0.027);
    }
    const t = group(p, [s * 2.317, 0, 22.536]);
    b(t, hull, 0, 0, -0.086, 1.252, 5.969, 0.596, 0.356, 0.058);
    b(t, steel, 0, 0, 0.138, 1.058, 5.603, 0.279, 0.324, 0.05);
    b(t, black, 0, 0, 0.297, 0.814, 5.068, 0.214, 0.216, 0.041);
    for (const j of sides) {
      q(t, brass, 0.321 * j, 0, 0.407, 0.047, 4.411, 0.056);
      panel(p, hull, [s * 1.084, 0.064 + j * 3.527, 20.639], 1.858, 3.034, j > 0 ? deck : under, 1);
      b(t, green, 0, j * 2.622, 0.114, 1.139, 0.693, 0.582, 0.186, 0.036);
      q(t, dark, 0, j * 2.645, 0.412, 0.723, 0.253, 0.053);
      q(t, amber, 0, j * 2.649, 0.453, 0.313, 0.059, 0.048);
      const frame = group(p, [s * 7.004, j * 1.91 - 0.269, 22.511]);
      b(frame, steel, 0, 0, -0.094, 0.493, 2.494, 0.459, 0.169, 0.047);
      for (let k = 0; k < 7; k++)
        q(frame, k === 3 ? brass : dark, 0, 0.278 * (k - 3), 0.169, 0.241, 0.119, 0.088);
    }
    for (let i = 0; i < 11; i++) {
      const y = (i - 5) * 0.376;
      q(t, i % 4 ? steel : brass, 0, y, 0.423, 0.493, 0.169, 0.148);
      q(t, i % 4 ? dark : mint, 0, y, 0.517, 0.263, 0.083, 0.063);
    }
    const aft = group(p, [s * 2.1, 5.97, 13.69]);
    b(aft, dark, 0, -0.36, 0, 1.331, 1.689, 0.289, 0.201, 0.053);
    for (let i = 0; i < 6; i++)
      q(aft, i % 3 ? steel : amber, 0, (i - 1.5) * 0.226 - 0.553, 0.161, 0.614, 0.101, 0.043);
    const tower = group(p, [s * 2.466, 4.714, 15.921]);
    b(tower, hull, 0, 0.267, 0, 0.839, 0.72, 3.502, 0.168, 0.039);
    for (let i = 0; i < 11; i++)
      q(tower, i === 3 ? brass : steel, 0, 0.657, (i - 5) * 0.266, 0.617, 0.093, 0.097);
  }
  channel(p, [0, 6.551, 13.694], [0, 0, 0], 3.103, 0.693, 0);
  cabin(p, [0, 5.849, 13.714], [0, 0, 0], 10);
  spire(p, 1.73, 4.861, 16.612, 2.317);
  spire(p, 1.579, 4.862, 15.879, 1.535);
  b(p, steel, 1.648, 4.828, 16.208, 0.621, 0.349, 1.666, 0.127, 0.056);
  b(p, dark, 0, 0.043, 22.598, 2.253, 0.653, 0.43, 0.126, 0.049);
  for (let i = 0; i < 3; i++) {
    disk(p, steel, (i - 1) * 0.558, 0.038, 22.814, 0.243, 0.217, 10);
    disk(p, i === 1 ? emerald : black, (i - 1) * 0.558, 0.038, 22.917, 0.163, 0.082, 10);
  }
}
