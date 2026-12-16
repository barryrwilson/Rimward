import * as T from 'three';
import { M, joint, group, mesh, box, cyl, ball, ring, beam, pipe, mark } from './kit.js';

const { PI, sin, cos } = Math;
const sides = [-1, 1],
  V = (p) => new T.Vector3(...p);
const sideRot = (s) => [0, (s * PI) / 2, 0];
const topRot = [-PI / 2, 0, PI];
const point = (a, b, u) => V(a).lerp(V(b), u).toArray();
const fastener = new T.IcosahedronGeometry(0.033);
function face(g, m, p) {
  let vertices = [],
    uv = [];
  const knot = (i) =>
    p.length === 4
      ? [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ][i]
      : [0.5 + 0.5 * cos((2 * PI * i) / p.length), 0.5 + 0.5 * sin((2 * PI * i) / p.length)];
  for (let i = 2; i < p.length; i++) {
    vertices.push(...p[0], ...p[i - 1], ...p[i]);
    uv.push(...knot(0), ...knot(i - 1), ...knot(i));
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geom.computeVertexNormals();
  return mesh(g, geom, m, [0, 0, 0]);
}
// An eight-chine body, skinned in separate folded sheets. Side seams, flanges and
// fasteners follow the loft rather than a bounding box.
function section([z, w, b, t, c]) {
  return [
    [c - w, t],
    [-w, t - c],
    [-w, b + c],
    [c - w, b],
    [w - c, b],
    [w, b + c],
    [w, t - c],
    [w - c, t],
  ].map(([x, y]) => [x, y, z]);
}
function skin(g, p, m, depth, rivets) {
  const [a, b, c, d] = p.map(V);
  const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
  const mean = new T.Vector3().add(a).add(b).add(c).add(d).multiplyScalar(0.25);
  const trim = (amt, h) => [a, b, c, d].map((v) => v.clone().lerp(mean, amt).addScaledVector(n, h).toArray());
  let foot = trim(0.024, -0.003),
    lid = trim(0.069, depth);
  face(g, m, lid);
  const wall = [];
  for (let i = 0; i < 4; i++) {
    let j = (i + 1) % 4;
    wall.push(...foot[i], ...foot[j], ...lid[j], ...foot[i], ...lid[j], ...lid[i]);
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(wall, 3));
  geom.setAttribute(
    'uv',
    new T.Float32BufferAttribute(Array(4).fill([0, 0, 1, 0, 1, 0.12, 0, 0, 1, 0.12, 0, 0.12]).flat(), 2),
  );
  geom.computeVertexNormals();
  mesh(g, geom, m, [0, 0, 0]);
  if (rivets) for (let pt of trim(0.22, depth)) mesh(g, fastener, M.steel, pt);
}
function hull(g, sections, courses) {
  const stations = sections.map(section);
  const [end] = stations.slice(-1);
  face(g, M.dark, stations[0].slice().reverse());
  face(g, M.dark, end);
  for (let k = 1; k < stations.length; k++) {
    const a = stations[k - 1],
      b = stations[k],
      strip = courses[k - 1];
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8,
        p = [a[i], a[j], b[j], b[i]];
      face(g, M.dark, p);
      let m = Array.isArray(strip) ? (strip[i] ?? strip[0]) : strip;
      if (!m) continue;
      const count = i === 7 && sections[k][1] > 1.25 ? 3 : 1;
      for (let s = 0; s < count; s++) {
        let q = [
          point(a[i], a[j], s / count),
          point(a[i], a[j], (s + 1) / count),
          point(b[i], b[j], (s + 1) / count),
          point(b[i], b[j], s / count),
        ];
        skin(g, q, m, 0.043, i === 1 || i === 5 || i === 7);
      }
    }
  }
}
function collar(g, sec, m = M.steel, rad = 0.048) {
  const a = section(sec);
  for (let i = 0; i < 8; i++) beam(g, m, a[i], a[(i + 1) % 8], rad);
}
function glassCab(g, x, y, z, w, h, d, paint, plants) {
  const c = group(g, [x, y, z]);
  const base = ([x, z]) => [x * w, 0, z * d];
  const path = [
    [-0.32, -0.5],
    [-0.5, -0.29],
    [-0.5, 0.45],
    [0.5, 0.45],
    [0.5, -0.29],
    [0.32, -0.5],
  ];
  const lower = path.map(base);
  const upper = path.map(([x, z]) => [x * w * 0.8, h, (z < 0 ? z * 0.58 : z) * d]);
  const lb = lower.slice(),
    ub = upper.slice();
  face(
    c,
    M.rubber,
    lb.map(([x, y, z]) => [x, 0.045, z]),
  );
  face(c, paint, ub);
  for (let i = 0; i < 6; i++) {
    let j = (i + 1) % 6,
      a = lower[i],
      b = lower[j],
      d = upper[i],
      e = upper[j];
    face(c, i === 2 ? paint : M.glass, [a, b, e, d]);
    beam(c, M.dark, a, b, 0.083);
    beam(c, paint, d, e, 0.098);
    ball(c, M.dark, a, 0.082);
    ball(c, paint, d, 0.097);
    beam(c, M.rubber, point(a, d, 0.95), point(b, e, 0.95), 0.064);
    beam(c, M.amber, point(a, d, 0.9), point(b, e, 0.9), 0.021);
    beam(c, M.steel, a, d, 0.061);
    beam(c, M.brass, point(a, d, 0.33), point(b, e, 0.33), 0.027);
    let n = i === 5 ? 3 : i % 2 ? 2 : 1;
    for (let u = 1; u < n; u++) beam(c, M.steel, point(a, b, u / n), point(d, e, u / n), 0.04);
  }
  box(c, paint, [0, h + 0.035, d * 0.088], [w * 0.73, 0.13, d * 0.67], 0.058);
  box(c, M.dark, [0, 0.44 * h, 0.388 * d], [w * 0.41, 0.854 * h, 0.139 * d]);
  box(c, M.brass, [0, 0.412 * h, 0.341 * d], [w * 0.088, 0.706 * h, 0.042]);
  box(c, M.amber, [0, 0.74 * h, 0.317 * d], [w * 0.288, 0.058, 0.125]);
  box(c, M.rubber, [0, h + 0.109, d * 0.09], [w * 0.45, 0.05, d * 0.36]);
  for (let i = -2; i <= 2; i++)
    box(c, M.steel, [0, h + 0.15, d * (0.09 + i * 0.062)], [w * 0.39, 0.048, d * 0.033]);
  for (let s of sides) {
    box(c, M.amber, [s * w * 0.28, h - 0.083, 0.09 * d], [0.06, 0.064, d * 0.47]);
    pipe(
      c,
      M.steel,
      [
        [s * 0.319 * w, h + 0.05, -0.136 * d],
        [s * 0.319 * w, h + 0.209, -0.103 * d],
        [s * 0.319 * w, h + 0.209, 0.25 * d],
        [s * 0.319 * w, h + 0.05, 0.29 * d],
      ],
      0.035,
    );
    box(c, M.brass, [s * 0.165 * w, h + 0.092, -0.196 * d], [w * 0.15, 0.047, 0.092]);
    box(c, M.dark, [s * w * 0.17, h * 0.126, 0.094 * d], [w * 0.17, h * 0.28, 0.252]);
    box(c, M.red2, [s * w * 0.17, h * 0.203, 0.042 * d], [w * 0.22, h * 0.144, 0.22 * d], 0.04);
    beam(c, M.steel, [s * w * 0.17, 0, -0.23 * d], [s * w * 0.17, h * 0.299, -0.23 * d], 0.079);
    box(c, M.red2, [s * w * 0.17, h * 0.417, 0.13 * d], [w * 0.201, h * 0.65, 0.23], 0.08, [0.1, 0, 0]);
    box(c, M.gold, [s * w * 0.17, h * 0.737, 0.125 * d], [w * 0.146, h * 0.15, 0.196], 0.05);
    box(
      c,
      M.dark,
      [s * w * 0.17, h * 0.315, -0.238 * d],
      [w * 0.26, h * 0.21, d * 0.18],
      0.045,
      [0.26, 0, 0],
    );
    box(c, M.steel, [s * w * 0.17, h * 0.31, -0.334 * d], [w * 0.21, h * 0.098, 0.074]);
    for (let i = -1; i <= 1; i++)
      box(
        c,
        i === 0 ? M.cyan : M.amber,
        [w * (s * 0.17 + i * 0.063), h * 0.465, -0.23 * d],
        [w * 0.045, 0.068, d * 0.085],
        0.018,
        [0.4, 0, 0],
      );
    if (plants) {
      let bx = s * 0.383 * w;
      box(c, M.brass, [bx, 0.09, 0.012 * d], [0.26, 0.2, 0.41 * d]);
      for (let j = -3; j <= 3; j++) {
        const plant = ball(
          c,
          j % 2 ? M.green : M.lime,
          [bx, 0.338 + sin(j * 7) * 0.089, d * 0.054 * j],
          [0.094, 0.232, 0.12],
        );
        plant.rotation.z = sin(j * 3.78) * 0.63;
        ball(c, M.gold, [bx + s * 0.069, 0.4 + sin(j * 7) * 0.089, d * 0.054 * j], [0.062, 0.065, 0.064]);
      }
    }
  }
}
function truss(g, a, b, x, y, w, h) {
  const z0 = a[2],
    z1 = b[2];
  const pt = (s, v, t) => point([a[0] + s * x, a[1] + v * y, z0], [b[0] + s * w, b[1] + v * h, z1], t);
  for (let s of sides) {
    for (let v of sides) {
      beam(g, M.steel, pt(s, v, 0), pt(s, v, 1), 0.097);
      for (let t of [0.08, 0.92]) ball(g, M.brass, pt(s, v, t), [0.132, 0.132, 0.132]);
    }
    for (let i = 0; i < 4; i++) {
      let r = i % 2 ? 1 : -1;
      beam(g, M.gold, pt(s, r, i / 4), pt(s, -r, (i + 1) / 4), 0.058);
      beam(g, M.steel, pt(r, s, i / 4), pt(-r, s, (i + 1) / 4), 0.052);
    }
    beam(g, M.brass, pt(s * 0.62, -0.79, 0), pt(s * 0.62, -0.79, 1), 0.069);
  }
}
function drive(g, x, y, z, r, c) {
  const pod = group(g, [x, y, z]);
  pod.scale.setScalar(r);
  cyl(pod, M.dark, [0, 0, 0.06], 0.91, 1.9, 'z');
  cyl(pod, c, [0, 0, -0.28], 1, 1.16, 'z');
  for (let zz of [-0.84, -0.67, 0.18, 0.26]) ring(pod, M.steel, [0, 0, zz], 0.986, 0.049);
  for (let i = 0; i < 14; i++) {
    const a = (i * PI) / 7;
    box(pod, M.steel, [0.91 * sin(a), 0.91 * cos(a), 0.63], [0.16, 0.125, 0.59], 0.025, [0, 0, -a]);
  }
  cyl(pod, M.rubber, [0, 0, 1.08], 0.76, 0.49, 'z', 32, 0.91);
  ring(pod, M.brass, [0, 0, 1.31], 0.891, 0.065);
  cyl(pod, M.black, [0, 0, 1.34], 0.812, 0.03, 'z');
  ring(pod, M.engine, [0, 0, 1.38], 0.67, 0.064);
  cyl(pod, M.engine, [0, 0, 1.39], 0.51, 0.047, 'z');
  cyl(pod, M.light, [0, 0, 1.424], 0.345, 0.04, 'z');
  return pod;
}
function bottle(g, x, y, z, r, l, paint) {
  cyl(g, paint, [x, y, z], r, l, 'z');
  for (let s of sides) {
    ball(g, paint, [x, y, z + s * l * 0.5], [r, r, r * 0.71]);
    ring(g, M.dark, [x, y, z + s * l * 0.362], r, 0.057);
    ring(g, M.brass, [x, y, z + s * l * 0.362], r + 0.045, 0.027);
    cyl(g, M.steel, [x, y, z + s * (l * 0.5 + r * 0.71)], r * 0.26, 0.135, 'z');
  }
}
function locker(g, s, x, y, z, w, h, d, paint) {
  box(g, M.dark, [s * x, y, z], [w, h, d], 0.09);
  box(g, paint, [s * (x + 0.07), y, z], [w, h * 0.92, d * 0.946], 0.085);
  const xx = x + 0.07 + w / 2;
  for (let v of sides) {
    box(g, M.steel, [s * (xx + 0.023), y, z + v * d * 0.375], [0.07, h * 0.92, 0.097]);
    box(g, M.rubber, [s * (xx + 0.05), y + 0.16 * h, z + v * d * 0.375], [0.085, h * 0.29, 0.158]);
  }
  box(g, M.brass, [s * (xx + 0.046), y + h * 0.29, z], [0.084, 0.06, d * 0.223]);
}
function lamp(g, x, y, z, r, col = M.light) {
  cyl(g, M.dark, [x, y, z], r, 0.19, 'z', 16).userData.structural = true;
  ring(g, M.brass, [x, y, z - 0.102], r * 0.868, r * 0.12);
  cyl(g, col, [x, y, z - 0.116], r * 0.77, 0.028, 'z', 16);
}
function winch(g, x, y, z, r, l) {
  cyl(g, M.steel, [x, y, z], r * 0.7, l, 'x');
  for (let s of sides) {
    cyl(g, M.gold, [x + s * l * 0.48, y, z], r, 0.102, 'x');
    cyl(g, M.dark, [x + s * l * 0.523, y, z], r * 0.64, 0.09, 'x');
  }
  for (let i = -6; i <= 6; i++) ring(g, M.brass, [x + (i * l) / 15, y, z], r * 0.693, l / 30, 'x');
}
function aerial(g, x, y, z, h) {
  cyl(g, M.dark, [x, y, z], 0.128, 0.24);
  cyl(g, M.steel, [x, y + h / 2, z], 0.043, h, 'y', 10, 0.016);
  ball(g, M.signal, [x, y + h, z], [0.049, 0.055, 0.049]);
}
function intake(g, s, x, y, z, w, h, count) {
  box(g, M.steel, [s * x, y, z], [0.12, h, w], 0.038);
  box(g, M.black, [s * (x + 0.048), y, z], [0.071, h * 0.86, w * 0.93], 0.015);
  for (let j = 1; j <= count; j++)
    box(
      g,
      M.steel,
      [s * (x + 0.091), y + h * 0.816 * (j / (count + 1) - 0.5), z],
      [0.082, 0.032, w * 0.868],
      0.011,
      [0, 0, -s * 0.426],
    );
}
function hearth(g) {
  const { cream: C, red: R, blue: B, white: W, dark: D, red2: A } = M;
  const cab = [
    [-4.74, 1.28, -0.68, -0.01, 0.18],
    [-4.19, 1.94, -1.16, 0.39, 0.34],
    [-3.23, 2.14, -1.37, 0.51, 0.42],
    [-1.44, 2.14, -1.37, 0.51, 0.42],
    [-1.37, 2.04, -1.28, 1.5, 0.36],
    [-0.68, 1.95, -1.22, 1.59, 0.33],
    [0.76, 1.76, -1.15, 1.35, 0.35],
    [1.19, 1.42, -1, 0.98, 0.28],
  ];
  hull(g, cab, [
    [C, R, A, D, A, R, C, C],
    [R, C, C, A, C, R, R, C],
    [C, C, C, D, B, B, C, R],
    D,
    [R, R, A, D, A, R, R, R],
    [C, B, R, A, C, C, B, C],
    [A, R, A, D, A, B, A, B],
  ]);
  for (let i of [1, 3, 5, 7]) collar(g, cab[i], i === 3 ? C : M.steel, 0.06);
  glassCab(g, 0, 0.53, -2.81, 3.76, 1.15, 3.05, C, true);
  box(g, D, [0, -0.325, -4.75], [1.77, 0.53, 0.24]);
  mark(g, 'HEARTH', [0, -0.31, -4.88], 1.35, 0.295, [0, PI, 0]);
  truss(g, [0, 0, 1.16], [0, 0.03, 2.77], 1.16, 0.689, 1.34, 0.71);
  const block = [
    [2.71, 1.62, -0.94, 1, 0.31],
    [3.08, 2.17, -1.25, 1.28, 0.4],
    [4.32, 2.11, -1.22, 1.19, 0.4],
  ];
  hull(g, block, [
    [A, R, R, D, R, R, A, R],
    [C, C, B, A, B, C, C, B],
  ]);
  collar(g, block[1], M.steel, 0.065);
  winch(g, 0, -1.285, -3.2, 0.33, 1.38);
  for (let s of sides) {
    drive(g, s * 1.009, 0, 4.46, 0.87, s === 1 ? R : C);
    lamp(g, s * 1.001, -0.303, -4.785, 0.174);
    box(g, M.steel, [s * 1.533, -0.11, -4.583], [0.365, 0.086, 0.087], 0.036, [0, Math.sign(-s) * 0.644, 0]);
    for (let j = 0; j < 3; j++)
      box(g, M.dark, [s * (1.982 + 0.05 * j), -0.362, -4.093 + 0.236 * j], [0.076, 0.513, 0.12], 0.024, [
        -0.3,
        -s * 0.202,
        0,
      ]);
    pipe(
      g,
      M.gold,
      [
        [0, -0.883, -4.77],
        [s * 1.33, -0.887, -4.77],
        [s * 2.04, -0.87, -4.08],
        [s * 2.21, -0.82, -3.27],
        [s * 2.11, -0.87, -1.6],
      ],
      0.077,
    );
    pipe(
      g,
      M.brass,
      [
        [s * 1.55, -1.07, -3.94],
        [s * 1.535, -1.57, -3.19],
        [s * 1.52, -1.6, -0.66],
        [s * 1.3, -1.1, 0.5],
      ],
      0.086,
    );
    box(g, D, [s * 1.49, -1.64, -2], [0.38, 0.15, 2.65]);
    for (let j = 0; j < 3; j++) {
      box(g, D, [s * 2.14, -0.026, -3.19 + 0.567 * j], [0.12, 0.457, 0.45], 0.05);
      box(g, M.amber, [s * 2.202, -0.026, -3.19 + 0.567 * j], [0.026, 0.3, 0.354], 0.012);
      box(g, D, [s * 2.217, -0.026, -3.19 + 0.567 * j], [0.023, 0.32, 0.028]);
    }
    box(g, A, [s * 2.196, -0.489, -2.619], [0.081, 0.293, 1.471], 0.024);
    mark(g, 'FH   03', [s * 2.244, -0.489, -2.617], 0.883, 0.181, sideRot(s));
    for (let zz of [-3.248, -1.994]) box(g, M.gold, [s * 2.25, -0.494, zz], [0.044, 0.196, 0.082]);
    for (let yy of [-0.474, 0.39]) box(g, M.steel, [s * 2.161, yy, 3.667], [0.203, 0.087, 1.074]);
    for (let i = 0; i < 4; i++)
      box(g, M.steel, [s * 1.107, 1.272, 3.26 + i * 0.224], [1.08, 0.07, 0.104], 0.026);
    box(g, M.dark, [s * 2.17, -0.067, 3.7], [0.11, 0.67, 1.035]);
    for (let j = -2; j <= 2; j++)
      box(g, M.steel, [s * 2.248, j * 0.131, 3.7], [0.12, 0.049, 0.929], 0.018, [0, 0, -s * 0.38]);
  }
  locker(g, 1, 2.041, 0.104, -0.219, 0.724, 1.42, 1.88, R);
  mark(g, 'FH  03', [2.484, 0.06, -0.219], 0.97, 0.356, sideRot(1));
  for (let i = 0; i < 2; i++) bottle(g, -2.125, 0.63 - i * 0.978, -0.215, 0.456, 1.58, i === 0 ? B : C);
  for (let zz of [-0.934, 0.48]) box(g, D, [-1.88, 0.123, zz], [0.63, 1.88, 0.19]);
  for (let yy of [0.63, -0.348]) {
    pipe(
      g,
      M.brass,
      [
        [-2.125, yy, -1.277],
        [-2.125, yy, -1.461],
        [-2.509, yy, -1.461],
        [-2.655, yy, -1.223],
        [-2.655, yy, 0.56],
        [-2.21, yy, 0.85],
      ],
      0.039,
    );
    for (let zz of [-0.826, 0.375]) box(g, M.steel, [-2.634, yy, zz], [0.132, 0.142, 0.091]);
    for (let zz of [-0.519, -0.366]) ring(g, yy > 0 ? C : B, [-2.125, yy, zz], 0.456, 0.029);
  }
  aerial(g, 0.975, 1.477, 0.239, 1.19);
  cyl(g, M.dark, [-0.78, 1.63, -0.121], 0.286, 0.7);
  ball(g, M.steel, [-0.78, 2.024, -0.121], 0.245);
  const rotor = joint(group(g, [-0.78, 2.21, -0.121]), 'Aerial', 0.65);
  const dish = group(rotor, [0, 0, 0], [0.58, 0, 0]);
  cyl(dish, M.steel, [0, 0, 0], 0.64, 0.29, 'z', 32, 0.113);
  cyl(dish, C, [0, 0, -0.148], 0.621, 0.026, 'z');
  ring(dish, D, [0, 0, -0.17], 0.613, 0.042);
  for (let a of [0, (2 * PI) / 3, (4 * PI) / 3])
    beam(dish, M.brass, [0.518 * cos(a), 0.518 * sin(a), -0.159], [0, 0, -0.6], 0.026);
  ball(dish, M.amber, [0, 0, -0.59], [0.062, 0.062, 0.093]);
}

function jackrabbit(g) {
  const { red: R, red2: A, white: W, cream: C, blue: B, dark: D } = M;
  const nose = [
    [-6.54, 0.43, -0.31, -0.055, 0.088],
    [-5.08, 0.89, -0.548, 0.124, 0.155],
    [-4.15, 1.17, -0.692, 0.219, 0.258],
    [-2.011, 1.254, -0.891, 0.251, 0.304],
    [-1.805, 1.17, -0.812, 1.015, 0.289],
    [-0.358, 0.981, -0.66, 0.856, 0.285],
    [1.385, 0.684, -0.47, 0.498, 0.195],
  ];
  hull(g, nose, [
    [R, A, C, D, C, A, R, R],
    [R, R, C, D, C, R, R, C],
    [A, R, W, D, W, R, A, R],
    D,
    [R, C, A, D, A, C, R, R],
    [A, B, A, D, A, B, A, C],
  ]);
  collar(g, nose[2], C, 0.055);
  collar(g, nose[4]);
  glassCab(g, 0, 0.254, -3.068, 2.133, 0.875, 2.24, R, false);
  for (let i = 0; i < 2; i++) {
    const x = 0.113 * (i ? 1 : -1);
    beam(g, W, [x, 0.005, -6.54], [x, 0.17, -5.07], 0.058);
    beam(g, R, [x, 0.17, -5.07], [x, 0.271, -4.16], 0.054);
  }
  box(g, D, [0, -0.18, -6.548], [0.68, 0.185, 0.071]);
  for (let s of sides) lamp(g, s * 0.224, -0.18, -6.55, 0.081, M.cyan);
  truss(g, [0, 0, 1.31], [0, 0.037, 4.39], 0.464, 0.284, 0.59, 0.394);
  const tail = [
    [4.337, 0.736, -0.42, 0.56, 0.181],
    [4.86, 1.04, -0.635, 0.77, 0.28],
    [5.821, 0.79, -0.48, 0.63, 0.18],
  ];
  hull(g, tail, [C, [R, A, A, D, A, A, R, R]]);
  for (let i = 0; i < 4; i++)
    box(g, M.steel, [0, -0.216 + i * 0.163, 5.866], [0.803, 0.048, 0.144], 0.019, [0.279, 0, 0]);
  for (let s of sides) {
    box(g, M.rubber, [s * 0.588, 0.072, 5.88], [0.24, 0.57, 0.12]);
    box(g, M.signal, [s * 0.588, 0.072, 5.958], [0.113, 0.431, 0.068]);
  }

  for (let s of sides) {
    const pod = group(g, [s * 2.616, -0.27, 0]);
    const skin = [
      [0.71, 0.491, -0.43, 0.382, 0.16],
      [1.89, 0.914, -0.849, 0.896, 0.308],
      [2.153, 0.995, -0.913, 0.939, 0.38],
      [3.41, 1.041, -0.968, 0.995, 0.36],
      [4.9, 0.938, -0.949, 0.937, 0.367],
    ];
    hull(pod, skin, [[R, R, A, D, A, R, R, R], C, [R, R, R, D, R, R, R, R], [A, B, C, D, C, B, A, C]]);
    collar(pod, skin[1], M.steel, 0.058);
    collar(pod, skin[3], M.steel, 0.058);
    cyl(pod, D, [0, 0, 0.686], 0.45, 0.24, 'z');
    ring(pod, M.steel, [0, 0, 0.562], 0.428, 0.052);
    ring(pod, M.amber, [0, 0, 0.556], 0.325, 0.018);
    for (let i = -2; i <= 2; i++)
      box(pod, M.steel, [0, i * 0.124, 0.539], [0.68 - Math.abs(i) * 0.065, 0.041, 0.11], 0.01, [0.45, 0, 0]);
    mark(pod, '07', [0, 1.016, 2.809], 1, 0.837, [-PI / 2 - 0.045, 0, PI], '#432826');
    intake(pod, s, 1.015, -0.019, 2.79, 0.913, 0.52, 4);
    for (let j = 0; j < 4; j++)
      box(pod, M.steel, [0, 1.01 - 0.009 * j, 3.852 + 0.228 * j], [0.903, 0.11, 0.089], 0.022, [-0.31, 0, 0]);
    const gim = joint(group(pod, [0, 0, 4.939]), 'DrivePivot');
    ball(gim, M.steel, [0, 0, 0], [0.809, 0.816, 0.843]);
    drive(gim, 0, 0, 0.775, 0.871, R);
    for (let j = 0; j < 4; j++) {
      const a = (PI * (j + 0.5)) / 2;
      cyl(gim, D, [0.82 * cos(a), 0.82 * sin(a), 0.813], 0.128, 0.907, 'z');
      ring(gim, M.brass, [0.82 * cos(a), 0.82 * sin(a), 1.233], 0.129, 0.021);
    }
    const tip = joint(group(pod, [s * 1.011, 0.008, 3.46]), 'Flap');
    const fin = group(tip, [s * 1.35, 0, 0.83], [0, -s * 0.55, 0]);
    box(fin, M.dark, [0, 0, 0], [3.327, 0.165, 1.16]);
    box(fin, B, [0, 0.063, 0], [3.207, 0.096, 1.04]);
    box(fin, R, [s * 1.393, 0.002, 0], [0.527, 0.183, 1.176]);
    box(fin, C, [s * 1.025, 0.006, 0], [0.157, 0.167, 1.169]);
    box(fin, M.steel, [0, 0, -0.577], [3.332, 0.187, 0.089], 0.039);
    box(fin, M.brass, [0, 0, 0.577], [3.332, 0.121, 0.08], 0.029);
    for (let yy of [-0.072, 0.072]) box(fin, M.dark, [-s * 1.186, yy, 0], [0.78, 0.114, 0.926]);
    box(fin, s > 0 ? M.signal : M.cyan, [s * 1.667, 0.012, 0.28], [0.071, 0.072, 0.32]);
    cyl(pod, M.steel, [s * 0.988, 0, 3.47], 0.156, 1.61, 'z');

    truss(g, [s * 0.781, -0.09, -0.938], [s * 2.277, -0.26, 2.451], 0.298, 0.263, 0.649, 0.378);
    truss(g, [s * 1.948, -0.17, 3.474], [s * 0.689, 0.04, 5.194], 0.272, 0.321, 0.27, 0.27);
    pipe(
      g,
      M.brass,
      [
        [s * 0.736, -0.34, -1.09],
        [s * 1.53, -0.47, 0.094],
        [s * 2.12, -0.51, 1.79],
      ],
      0.072,
    );
    bottle(g, s * 1.023, -0.707, 2.63, 0.233, 2.017, s > 0 ? R : C);
    beam(g, D, [s * 0.433, -0.207, 1.52], [s * 1.024, -0.685, 1.684], 0.125);
    beam(g, D, [s * 0.54, -0.207, 3.858], [s * 1.024, -0.685, 3.536], 0.125);
    for (let i = 0; i < 4; i++)
      box(g, M.steel, [s * 1.256, -0.147, -2.95 + 0.201 * i], [0.089, 0.319, 0.106], 0.022, [0.322, 0, 0]);
    mark(g, '07', [s * 1.239, -0.214, -3.655], 0.496, 0.358, [0, s * (PI / 2 + 0.039), 0]);
    beam(g, M.steel, [s * 0.854, -0.387, -5.14], [s * 1.141, -0.459, -4.171], 0.069);
    pipe(
      g,
      M.brass,
      [
        [s * 1.162, -0.541, -4.124],
        [s * 1.302, -0.612, -3.288],
        [s * 1.376, -0.612, -2.363],
        [s * 1.072, -0.564, -1.196],
      ],
      0.047,
    );
  }
  for (let i = 0; i < 4; i++)
    box(g, M.steel, [0, 1.041 - 0.036 * i, -1.398 + 0.234 * i], [1.19, 0.12, 0.133], 0.025, [0.18, 0, 0]);
  box(g, D, [0, 0.745, 4.914], [0.61, 0.24, 0.842]);
  aerial(g, 0, 0.85, 4.952, 0.774);
}

// A foam-fendered rescue launch. Retrievers can approach the warm lock
// between the noses while a side hoist works on the opposite rail.
function goodNeighbor(g) {
  const { red: R, red2: A, white: W, cream: C, blue: B, dark: D, gold: Y, steel: F } = M;
  const body = [
    [-5.22, 1.96, -1.09, 1.06, 0.344],
    [-4.51, 2.14, -1.17, 1.316, 0.334],
    [-2.414, 2.17, -1.194, 1.414, 0.393],
    [-2.262, 2.053, -1.16, 2.18, 0.42],
    [-0.823, 2.114, -1.274, 2.214, 0.477],
    [0.91, 1.899, -1.091, 1.316, 0.34],
    [1.782, 1.53, -0.901, 0.827, 0.374],
  ];
  hull(g, body, [
    R,
    [C, W, C, A, C, W, C, C],
    D,
    [W, R, A, D, A, R, W, R],
    [C, C, R, A, B, B, C, C],
    [B, D, A, A, A, D, B, B],
  ]);
  for (let i of [0, 3, 6]) collar(g, body[i], F, 0.094);
  glassCab(g, 0, 1.401, -3.569, 3.98, 1.014, 2.57, C, false);
  box(g, D, [0, -0.045, -5.364], [3.364, 1.903, 0.379], 0.184);
  box(g, Y, [0, -0.045, -5.561], [3.091, 1.751, 0.196], 0.094);
  box(g, M.rubber, [0, -0.045, -5.68], [2.756, 1.562, 0.14]);
  box(g, D, [0, -1.107, -5.998], [3.202, 0.166, 1.354], 0.061);
  for (let i = 0; i < 4; i++) box(g, F, [0, -1.023, -5.927 - i * 0.194], [2.763, 0.053, 0.088]);
  for (let v of sides) {
    box(g, Y, [v * 1.531, -1.029, -6.052], [0.128, 0.176, 1.255]);
    pipe(
      g,
      F,
      [
        [v * 1.693, -0.198, -5.412],
        [v * 1.74, -0.51, -6.286],
        [v * 1.561, -0.959, -6.533],
      ],
      0.052,
    );
  }
  for (let s of sides) {
    box(g, C, [s * 0.639, -0.04, -5.75], [1.228, 1.354, 0.057]);
    box(g, M.dark, [s * 0.57, 0.179, -5.79], [0.683, 0.513, 0.073], 0.025);
    box(g, M.amber, [s * 0.57, 0.179, -5.834], [0.528, 0.397, 0.045]);
    box(g, D, [s * 0.169, -0.317, -5.808], [0.063, 0.406, 0.108]);
    for (let j = -1; j <= 1; j++) box(g, F, [s * 1.579, j * 0.632, -5.57], [0.236, 0.197, 0.137]);
    box(g, R, [s * 0.758, -0.337, -5.791], [0.856, 0.144, 0.026]);
    box(g, R, [s * 0.758, -0.337, -5.798], [0.134, 0.442, 0.026]);
  }
  truss(g, [0, 0, 1.735], [0, 0, 4.975], 1.141, 0.612, 1.951, 0.674);
  const aft = [
    [4.869, 2.45, -1.08, 1.14, 0.378],
    [5.604, 2.628, -1.22, 1.394, 0.43],
    [6.801, 2.39, -1.041, 1.113, 0.36],
  ];
  hull(g, aft, [
    [C, R, R, D, R, R, C, C],
    [R, A, C, A, C, A, R, R],
  ]);
  collar(g, aft[1], F, 0.077);
  winch(g, 0, 1.55, 5.969, 0.566, 2.044);

  for (let s of sides) {
    drive(g, s * 1.142, 0.014, 6.921, 0.975, s > 0 ? B : R);
    const skid = group(g, [s * 3.036, -0.67, 0]);
    const shell = [
      [-7.245, 0.591, -0.467, 0.53, 0.219],
      [-6.127, 0.951, -0.922, 1.13, 0.277],
      [-4.812, 1.046, -0.993, 1.186, 0.319],
      [-4.468, 0.971, -0.931, 1.113, 0.305],
      [-2.192, 0.88, -0.829, 1.366, 0.28],
      [-0.541, 0.798, -0.769, 1.318, 0.262],
      [1.28, 0.699, -0.746, 0.841, 0.227],
    ];
    hull(skid, shell, [
      [R, A, A, D, A, A, R, R],
      [C, R, R, A, R, R, C, W],
      Y,
      [C, W, R, D, R, W, C, R],
      [R, R, A, D, A, R, R, C],
      [B, C, R, A, R, C, B, C],
    ]);
    for (let j of [0, 2, 6]) collar(skid, shell[j], j === 0 ? M.rubber : F, j === 0 ? 0.161 : 0.079);
    for (let j of [-6.1, -5.68]) box(skid, M.steel, [0, 1.188, j], [1.27, 0.119, 0.134]);
    for (let v of sides) lamp(skid, 0.282 * v, 0.085, -7.273, 0.218);
    for (let j = 0; j < 3; j++)
      box(skid, C, [s * 1.047, -0.06, -5.167 - 0.279 * j], [0.145, 0.872, 0.131], 0.023, [0.39, 0, 0]);
    for (let v of sides)
      beam(g, F, [s * 1.819, -0.32, v * 1.802 - 2.124], [s * 3.036, -0.32, v * 1.802 - 2.124], 0.296);
    pipe(
      g,
      Y,
      [
        [s * 3.235, -1.351, -6.79],
        [s * 3.76, -1.654, -5.778],
        [s * 3.609, -1.656, -2.131],
        [s * 3.222, -1.343, 0.427],
      ],
      0.105,
    );
    box(g, D, [s * 2.848, -0.753, 4.683], [1.431, 1.103, 0.263], 0.114);
    beam(g, F, [s * 3.457, -1.112, 4.714], [s * 3.483, -0.361, 5.323], 0.1);
    truss(g, [s * 3.026, -0.588, 1.239], [s * 2.851, -0.521, 4.641], 0.491, 0.493, 0.655, 0.614);
    bottle(g, s * 2.854, -0.266, 5.658, 0.767, 1.867, C);
    drive(g, s * 2.821, -0.285, 6.861, 0.637, R);
    locker(g, s, 3.837, -0.478, -3.249, 0.489, 1.583, 2.093, s === 1 ? C : R);
    mark(g, 'RESCUE', [s * 4.166, -0.536, -3.244], 1.236, 0.365, sideRot(s), s > 0 ? '#952d21' : '#ffe7be');
    intake(g, s, 3.893, -0.355, -1.359, 1.194, 0.717, 5);
    for (let j = 0; j < 3; j++) box(g, Y, [s * 3.946, -1.031, -1.828 + 0.316 * j], [0.075, 0.144, 0.197]);
    pipe(
      g,
      F,
      [
        [s * 3.644, 0.426, -5.997],
        [s * 3.644, 0.731, -5.877],
        [s * 3.644, 0.8, -5.234],
        [s * 3.644, 0.426, -5.019],
      ],
      0.052,
    );
    for (let j = 0; j < 3; j++) {
      box(g, D, [s * 2.101, 1.155, -1.944 + 0.431 * j], [0.171, 0.642, 0.337]);
      box(g, M.amber, [s * 2.194, 1.155, -1.944 + 0.431 * j], [0.054, 0.476, 0.24]);
    }
    cyl(g, F, [s * 3.036, 0.721, -4.016], 0.3, 0.436);
    const light = joint(group(g, [s * 3.038, 1.028, -4.016]), 'Lamp');
    box(light, D, [0, 0, 0], [1.131, 0.691, 0.549], 0.11);
    for (let v of sides) lamp(light, 0.27 * v, 0.003, -0.297, 0.228);

    box(g, D, [s * 1.294, 2.456, -3.179], [0.403, 0.159, 0.697]);
    cyl(g, s > 0 ? M.signal : M.cyan, [s * 1.294, 2.636, -3.178], 0.175, 0.275);
  }
  box(g, D, [0, 2.315, -1.496], [2.343, 0.254, 1.262]);
  mark(g, 'SAR  12', [0, 2.457, -1.493], 1.944, 0.678, topRot);
  aerial(g, -1.659, 2.123, -1.986, 1.54);
  aerial(g, -1.57, 2.173, -1.536, 0.87);
  box(g, D, [2.85, 0.613, -0.159], [1.182, 0.438, 1.185], 0.09);
  cyl(g, F, [2.85, 1.034, -0.159], 0.473, 0.605);
  const crane = joint(group(g, [2.85, 1.349, -0.159]), 'Crane');
  cyl(crane, Y, [0, 0, 0], 0.504, 0.223);
  box(crane, M.dark, [0, 0.399, 0], [0.658, 0.741, 0.716]);
  winch(crane, 0, 0.705, 0, 0.409, 0.918);
  for (let s of sides) {
    beam(crane, Y, [s * 0.259, 0.149, 0], [s * 0.196, 1.267, 2.889], 0.144);
    beam(crane, F, [s * 0.316, 0.047, 0], [s * 0.246, 0.455, 1.797], 0.079);
    beam(crane, Y, [s * 0.246, 0.455, 1.797], [s * 0.154, 1.238, 2.85], 0.078);
  }
  box(crane, Y, [0, 1.141, 2.58], [0.547, 0.268, 0.967], 0.05, [-0.378, 0, 0]);
  beam(crane, D, [0, 0.993, 0], [0, 1.568, 2.924], 0.042);
  cyl(crane, D, [0, 1.378, 2.924], 0.236, 0.485, 'x');
  const tether = joint(group(crane, [0, 1.377, 3.111]), 'Cable');
  cyl(tether, D, [0, -0.5, 0], 0.032, 1);
  const tip = joint(group(crane, [0, 0, 3.111]), 'Hook');
  box(tip, Y, [0, 0, 0], [0.348, 0.393, 0.32], 0.079);
  ring(tip, F, [0, -0.289, 0], 0.165, 0.055, 'x');
}

export function small(id) {
  const root = new T.Group();
  root.name = { light: 'Hearth', ace: 'Jackrabbit', cutter: 'Good Neighbor' }[id];
  ({ light: hearth, ace: jackrabbit, cutter: goodNeighbor })[id](root);
  return root;
}
