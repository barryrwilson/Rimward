import * as T from 'three';
import {
  cream,
  white,
  red,
  red2,
  blue,
  teal,
  steel,
  dark,
  black,
  rubber,
  gold,
  brass,
  green,
  lime,
  amber,
  cyan,
  light,
  signal,
  engine,
  basic,
  group,
  mesh,
  box,
  cyl,
  ball,
  ring,
  beam,
  pipe,
  mark,
  moving,
  bake,
} from './freehold-kit.js';

const pi = Math.PI,
  tau = pi * 2,
  { sin, cos } = Math,
  both = [-1, 1];

const colors = [cream, red, red2, cream, blue, cream, blue, red, white, cream, red, teal];
const paint = (n) => colors[(n + colors.length * 10) % colors.length];

const around = (p, a, r = 0, y = 0) => group(p, [sin(a) * r, y, cos(a) * r], [0, a, 0]);
const radial = (p, a, r, z = 0) => group(p, [-sin(a) * r, cos(a) * r, z], [0, 0, a]);
const bx = (p, m, x, y, z, w, h, d, b, rot) => box(p, m, [x, y, z], [w, h, d], b, rot);
const cy = (p, m, y, r, h, n = 32, top = r) => cyl(p, m, [0, y, 0], r, h, 'y', n, top);
const cz = (p, m, z, r, h, n = 32, top = r) => cyl(p, m, [0, 0, z], r, h, 'z', n, top);
const ry = (p, m, y, r, t) => ring(p, m, [0, y, 0], r, t, 'y');
const rz = (p, m, z, r, t) => ring(p, m, [0, 0, z], r, t);

const pewter = 0x827869,
  rust = 0x70382a;
const honey = basic(0xffca54),
  tealLight = basic(0x8fffee),
  frost = basic(0xa6dbff),
  ember = basic(0xff7f3c);
const seed = (i) => {
  let v = sin(i * 93.17 + 12.78) * 21312.412;
  return v - Math.floor(v);
};
function skin(p, material, points, faces) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
  geo.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      points.flatMap(([x, y, z]) => [x * 0.19 + z * 0.11, y * 0.27 + z * 0.13]),
      2,
    ),
  );
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return mesh(p, geo, material, [0, 0, 0]);
}
// Curved bonded shell with returned edges. Each span can be removed independently.
function strip(p, m, u0, u1, profile, N = 6) {
  const points = [],
    faces = [];
  for (let i = 0; i < profile.length - 1; i++) {
    let k = points.length;
    for (let j = 0; j <= N; j++) {
      const a = u0 + ((u1 - u0) * j) / N;
      for (const [r, y] of [profile[i], profile[i + 1]]) points.push([r * sin(a), y, r * cos(a)]);
      if (j < N) {
        faces.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
        k += 2;
      }
    }
  }
  return skin(p, m, points, faces);
}
function rail(p, y, r, count, th = 0.038) {
  if (p.far) return;
  ry(p, gold, y + 0.43, r, th);
  ry(p, steel, y + 0.19, r, th * 0.7);
  for (let i = 0; i < count; i++)
    cyl(p, steel, [sin((i * tau) / count) * r, y + 0.216, cos((i * tau) / count) * r], th, 0.48, 'y', 6);
}
function radio(p, x, y, z, h) {
  const a = group(p, [x, y, z]);
  a.scale.setScalar(h / 3);
  if (p.far) {
    cy(a, steel, 1.47, 0.12, 3, 5);
    return;
  }
  cy(a, dark, 0.14, 0.31, 0.28, 8);
  cy(a, cream, 0.48, 0.19, 0.57, 8, 0.13);
  cy(a, steel, 1.81, 0.055, 2.33, 8, 0.03);
  cy(a, red, 1.19, 0.09, 0.53, 8);
  cy(a, brass, 2.36, 0.093, 0.1, 8);
  ball(a, signal, [0, 2.95, 0], [0.095, 0.12, 0.095]);
}
function tank(p, x, y, z, r, h, m = cream, band = red) {
  const g = group(p, [x, y, z]);
  if (!p.far) cy(g, m, 0, r, h, 20);
  if (p.far) {
    cy(g, m, 0, r, h + 0.86 * r, 7);
    return g;
  }
  for (const s of both) {
    ball(g, m, [0, (s * h) / 2, 0], [r, 0.47 * r, r]);
    ry(g, dark, s * (h / 2 - 0.05 * r), r, 0.054 * r);
    ry(g, pewter, s * 0.28 * h, r, 0.04 * r);
  }
  cy(g, band, 0, r * 1.008, h * 0.2, 20);
  cy(g, steel, h / 2 + 0.49 * r, 0.34 * r, 0.17 * r, 12);
  cy(g, dark, h / 2 + 0.6 * r, 0.17 * r, 0.15 * r, 8);
  return g;
}
function port(p, x, y, z, r, m = amber) {
  if (p.far) {
    bx(p, m, x, y, z, r * 1.5, r * 1.5, r * 0.4);
    return;
  }
  const g = group(p, [x, y, z]);
  cz(g, dark, 0, r, r * 0.25, 12);
  rz(g, brass, r * 0.15, r * 0.81, r * 0.12);
  cz(g, m, r * 0.16, r * 0.66, r * 0.04, 12);
  bx(g, steel, 0, 0, r * 0.22, r * 0.1, r * 1.5, 0.08 * r, 0);
}
function girder(p, a, b, w, step, m = steel) {
  if (p.far) {
    beam(p, m, a, b, 0.2 * w);
    return;
  }
  const v = new T.Vector3(...b).sub(new T.Vector3(...a)),
    l = v.length();
  const g = group(p, a);
  g.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), v.normalize());
  for (const s of both) bx(g, m, l / 2, s * w * 0.45, 0, l, w * 0.14, w * 0.31, 0);
  for (let i = 0; i < step; i++)
    beam(
      g,
      i % 3 ? pewter : gold,
      [(l * i) / step, ((i % 2) - 0.5) * w * 0.88, 0],
      [(l * (i + 1)) / step, (0.5 - (i % 2)) * w * 0.88, 0],
      w * 0.068,
    );
}
// Hydroponic tunnels on ribbed metal sills. Crops remain visible under the glazing.
const pane = { channel: 'glass', color: 0x8bcbd3 };
function orchard(p, pos, w, d, broken = false, rich = false) {
  const g = group(p, pos);
  g.scale.set(w / 4, w / 4, d / 6);
  bx(g, dark, 0, 0.03, 0, 4.36, 0.5, 6.35, 0.14);
  bx(g, broken ? rust : cream, 0, 0.26, 0, 4.28, 0.27, 6.26, 0.09);
  const rows = rich ? 5 : 3;
  if (p.far) {
    bx(g, broken ? rust : green, 0, 0.93, 0, 3.52, 1.05, 5.71);
    const hood = group(g, [0, 0.87, 0], [pi / 2, 0, 0]);
    strip(
      hood,
      broken ? steel : pane,
      pi / 2,
      pi * 1.5,
      [
        [2, -3],
        [2, broken ? -0.65 : 3],
      ],
      6,
    );
    return g;
  }
  for (let j = 0; j < 3; j++) {
    const x = (j - 1) * 1.2;
    bx(g, steel, x, 0.45, 0, 1.1, 0.22, 5.78, 0.05);
    bx(g, broken ? rust : gold, x, 0.6, 0, 1.03, 0.18, 5.65, 0.06);
    for (let k = 0; k < rows; k++) {
      const z = ((k - (rows - 1) * 0.5) * 5.3) / rows;
      const h = 0.49 + 0.27 * seed(k + j * 5);
      if (broken && k > rows - 3 && j !== 1) continue;
      const c = mesh(g, new T.IcosahedronGeometry(1, 0), broken ? rust : (k + j) % 2 ? green : lime, [
        x,
        0.64 + h * 0.49,
        z,
      ]);
      c.scale.set(0.52, h * 0.78, 2.8 / rows);
      if (rich)
        for (const s of both) {
          const leaf = mesh(g, new T.IcosahedronGeometry(1, 0), broken ? dark : (k + j) % 2 ? lime : green, [
            x + s * 0.26,
            0.84 + h * 0.57,
            z + 0.17,
          ]);
          leaf.scale.set(0.23, h, 0.38);
          leaf.rotation.z = -s * 0.63;
        }
    }
  }
  const roof = [
    [2, 0.38],
    [2, 1.48],
    [1.77, 2.22],
    [1.12, 2.82],
    [0.45, 3.06],
    [-0.45, 3.06],
    [-1.12, 2.82],
    [-1.77, 2.22],
    [-2, 1.48],
    [-2, 0.38],
  ];
  for (let i = 0; i < 5; i++) {
    const z = -3 + i * 1.5,
      q = group(g, [0, 0, z]);
    if (broken && i > 1) q.rotation.set(0.2 * seed(i), 0.32 * sin(i), 0.15 * i - 0.3);
    if (broken && i > 1) {
      const hinge = new T.Vector3(2, 0.38, 0).applyEuler(q.rotation).add(q.position);
      beam(g, pewter, hinge.toArray(), [2, 0.21, z * 0.92], 0.112);
      if (i === 4)
        pipe(g, rust, [[2, 1.48, 0.47], [2.18, 1.11, 1.54], [2.18, 0.71, 2.48], hinge.toArray()], 0.046);
    }
    const limit = broken && i > 1 ? 3 + (i % 3) : roof.length - 1;
    const points = [];
    for (let j = 0; j <= limit; j++) {
      const [x, y] = roof[j];
      points.push(new T.Vector3(x, y, 0));
      if (j === limit) break;
      const [u, v] = roof[j + 1];
      if (i < 4 && (!broken || i === 0 || (i === 1 && j < 2)))
        skin(
          q,
          pane,
          [
            [x, y, 0],
            [u, v, 0],
            [u, v, 1.5],
            [x, y, 1.5],
          ],
          [0, 1, 2, 0, 2, 3],
        );
    }
    const tube = new T.TubeGeometry(
      new T.CatmullRomCurve3(points, false, 'catmullrom', 0.32),
      limit,
      0.078,
      4,
      false,
    );
    mesh(q, tube, i === 0 || i === 4 ? cream : pewter, [0, 0, 0]);
    if ((i === 0 || i === 4) && (!broken || i === 0)) {
      const wall = new T.Shape(roof.map(([x, y]) => new T.Vector2(x, y)));
      mesh(q, new T.ShapeGeometry(wall), pane, [0, 0, 0]);
      bx(q, steel, 0, 1.47, 0, 4.04, 0.083, 0.109, 0);
      bx(q, pewter, 0, 1.65, 0, 0.09, 2.73, 0.08, 0);
    }
  }
  for (const s of both) {
    bx(g, steel, s * 2, 1.48, broken ? -1.2 : 0, 0.098, 0.092, broken ? 3.6 : 6.03, 0);
    bx(g, broken ? rust : amber, s * 1.89, 1.36, broken ? -1.2 : 0, 0.052, 0.042, broken ? 3.6 : 6, 0.005);
    bx(g, broken ? rust : brass, s * 0.46, 3.04, broken ? -1.05 : 0, 0.084, 0.13, broken ? 4 : 6, 0.02);
  }
  bx(g, broken ? rust : honey, 0, 2.86, broken ? -1.4 : 0, 0.13, 0.085, broken ? 3 : 5.85, 0.01);
  return g;
}
function lantern(p, x, y, z, scale) {
  const g = group(p, [x, y, z]);
  g.scale.setScalar(scale);
  if (p.far) {
    cy(g, honey, 0.88, 0.74, 1.7, 8);
    cy(g, red, 1.9, 1.1, 0.53, 8, 0.31);
    return g;
  }
  cy(g, dark, 0, 1, 0.25, 12);
  cy(g, brass, 0.16, 0.92, 0.15, 16);
  cy(g, honey, 0.88, 0.61, 1.34, 20);
  cy(g, light, 0.88, 0.52, 1.36, 20);
  for (let i = 0; i < 7; i++) ry(g, i % 2 ? amber : engine, 0.31 + i * 0.187, 0.627, 0.06);
  for (let i = 0; i < 6; i++) cy(around(g, (i * tau) / 6, 0.814), dark, 0.89, 0.059, 1.53, 8);
  cy(g, steel, 1.58, 0.995, 0.2, 12);
  cy(g, red, 1.9, 1.1, 0.53, 12, 0.31);
  cy(g, brass, 2.25, 0.26, 0.19, 10, 0.09);
  return g;
}

// Staggered drums, individually repaired shell plates and a radial village of piers.
function drum(p, y, r, h, n, m, seed = 0) {
  const a = group(p, [0, y, 0]);
  a.scale.set(r, h, r);
  cy(a, dark, -0.105, 0.978, 0.61, n * 4);
  cy(a, dark, 0.326, 0.97, 0.316, n * 4, 0.68);
  cy(a, steel, -0.42, 1.05, 0.11, n * 2, 1.02);
  const arc = tau / n;
  if (p.far) {
    cy(a, m ?? cream, -0.02, 1, 0.63, n);
    cy(a, m ?? cream, 0.36, 1, 0.29, n, 0.68);
  }
  for (let i = 0; i < n; i++) {
    const b = around(a, i * arc);
    const roof = m === null ? paint(i + seed) : i % 11 === 6 ? paint(seed) : m;
    if (p.far) {
      bx(b, amber, 0, -0.085, 0.997, sin(pi / n) * 1.23, 0.23, 0.06);
      continue;
    }
    strip(
      b,
      roof,
      -arc * 0.489,
      arc * 0.489,
      [
        [0.93, -0.36],
        [1, -0.32],
        [1, 0.17],
        [0.96, 0.32],
        [0.86, 0.45],
        [0.68, 0.5],
      ],
      4,
    );
    const width = 2 * sin(pi / n);
    bx(b, black, 0, -0.085, 1.003, width * 0.79, 0.31, 0.025, 0.012);
    for (let j = -1; j <= 1; j++)
      bx(
        b,
        (i + j + 10) % 5 === 0 ? brass : (i + j) % 3 ? amber : light,
        j * width * 0.229,
        -0.088,
        1.019,
        width * 0.161,
        0.185,
        0.016,
        0,
      );
    bx(b, pewter, 0, 0.097, 1.011, width * 0.85, 0.046, 0.065, 0.007);
    if (i % 3 === 0) bx(b, steel, 0, 0.407, 0.858, width * 0.34, 0.104, 0.15, 0.018, [-0.77, 0, 0]);
  }
  cy(a, steel, 0.466, 0.75, 0.052, n * 2);
  ry(a, seed === 0 ? brass : steel, 0.49, 0.69, 0.026);
}
function berth(p, i) {
  const a = around(p, (i * tau) / 7);
  const g = group(a, [0, 1.8, 6.5]);
  g.scale.setScalar([1, 0.89, 0.74, 0.9, 0.77, 1, 0.8][i]);
  const m = [red, blue, cream, red, blue, cream, cream][i];
  bx(g, dark, 0, -1.94, 4.71, 5.3, 1.85, 13.9, 0.48);
  bx(g, cream, 0, 0.36, 3.3, 6.42, 5.48, 9.6, 1.39);
  bx(g, m, 0, 0.39, 5.05, 6.57, 5.61, 3.75, 1.31);
  for (const s of both) {
    const b = group(g, [s * 3.14, 0.76, 4], [0, (s * pi) / 2, 0]);
    for (let j = 0; j < 4; j++) port(b, j * 1.29 - 1.9, 0, 0.12, 0.47, j === 2 ? brass : amber);
    pipe(
      g,
      pewter,
      [
        [s * 2, -2.36, -1],
        [s * 3.17, -1, 2],
        [s * 3.22, -1, 7.3],
        [s * 2.5, -1.53, 9.78],
      ],
      0.117,
    );
  }
  cz(g, black, 9.72, 3.48, 6.05, 16);
  if (p.far) cz(g, m, 9.72, 3.61, 6.05, 12);
  else
    for (let k = 0; k < 3; k++) {
      const j = group(g, [0, 0, 7.67 + k * 1.89], [pi / 2, 0, 0]);
      for (let u = 0; u < 8; u++) {
        const col = k === 1 && u % 5 === 0 ? cream : k === 0 ? paint(i + (u % 2)) : m;
        strip(
          j,
          col,
          (u * pi) / 4 + 0.009,
          ((u + 1) * pi) / 4 - 0.009,
          [
            [3.36, -0.927],
            [3.6, -0.789],
            [3.6, 0.8],
            [3.36, 0.931],
          ],
          4,
        );
      }
      rz(g, k === 0 ? brass : pewter, 6.79 + k * 1.89, 3.54, 0.084);
    }
  cz(g, cream, 12.72, 3.5, 0.65, 24, 3.19);
  cz(g, steel, 13.11, 3.12, 0.36);
  rz(g, dark, 13.29, 2.89, 0.21);
  rz(g, brass, 13.45, 2.65, 0.145);
  cz(g, black, 13.39, 2.54, 0.29);
  cz(g, rubber, 13.56, 2.08, 0.1, 10);
  if (!p.far) {
    // Recessed hangar shutters with a narrow lit pedestrian gate.
    for (let j = 0; j < 9; j++) {
      const y = 0.446 * (j - 4),
        w = Math.sqrt(2.02 ** 2 - y * y) * 1.83;
      bx(g, j === 2 ? pewter : dark, 0, y, 13.63, w, 0.391, 0.093, 0.035);
    }
    bx(g, black, 0, -0.52, 13.7, 1.19, 1.46, 0.07, 0.022);
    for (const s of both) bx(g, steel, s * 0.254, -0.56, 13.74, 0.45, 1.25, 0.057, 0.016);
    bx(g, gold, 0, 0.36, 13.69, 1.31, 0.131, 0.07, 0.015);
    bx(g, light, 0, 0.16, 13.75, 0.67, 0.077, 0.098, 0.013);
    for (let j = 0; j < 16; j++) {
      const q = radial(g, (tau * j) / 16, 2.91, 13.39);
      bx(q, j % 3 === 0 ? gold : steel, 0, 0, 0, 0.44, 0.58, 0.46, 0.08);
      if (j % 2 === 0) bx(q, j === 0 ? light : amber, 0, 0, 0.239, 0.31, 0.19, 0.042, 0);
    }
    for (const s of both) {
      for (let k = 0; k < 3; k++)
        port(
          group(g, [s * 3.52, 0.02, 7.78 + 1.9 * k], [0, (s * pi) / 2, 0]),
          0,
          0,
          0.087,
          0.465,
          k === 2 ? light : amber,
        );
      for (let j = 0; j < 4; j++) bx(g, amber, s * 1.8, 0.99 - j * 0.56, 13.69, 0.081, 0.32, 0.11, 0);
      girder(g, [s * 1.35, -2.56, 10], [s * 1.35, -1.94, 18.1], 0.68, 8);
      beam(g, dark, [s * 1.32, -1.84, 10.3], [s * 1.32, -1.58, 18.8], 0.16);
    }
  }
  bx(g, steel, 0, -1.49, 16.12, 3.8, 0.49, 6.21, 0.15);
  bx(g, dark, 0, -1.227, 16.12, 3.23, 0.06, 6.15, 0);
  if (!p.far)
    for (let j = 0; j < 6; j++)
      for (const s of both) {
        bx(g, j === 5 ? gold : cream, s * 1.78, -1.18, 13.94 + j * 0.94, 0.31, 0.22, 0.79, 0.044);
        bx(g, j === 5 ? cyan : amber, s * 1.45, -1.166, 13.94 + j * 0.94, 0.076, 0.088, 0.54, 0.01);
      }
  mark(g, '0' + (i + 1), [0, -1.18, 16.17], 1.59, 1.47, [-pi / 2, 0, 0]);
  bx(g, cream, 0, 3.38, 9.5, 2.24, 0.58, 3.63, 0.211);
  if (!p.far) for (let j = 0; j < 5; j++) bx(g, dark, 0, 3.692, 8.36 + j * 0.56, 1.61, 0.124, 0.26, 0.025);
  if (i === 1 || i === 4) radio(g, -0.79, 3.67, 8.2, 3.94);
}
function station(p) {
  cy(p, steel, 0.05, 5.53, 16, 24);
  drum(p, 2.4, 8.94, 7.9, 16, red);
  drum(p, 7.1, 7.38, 4.59, 15, cream, 3);
  drum(p, 10.44, 5.53, 4.28, 13, red, 2);
  drum(p, 13.14, 2.75, 2.34, 9, cream, 6);
  rail(p, 12.52, 3.74, 17);
  cy(p, dark, 14.46, 1.53, 0.55, 16, 1.17);
  // Continue the radio mast to the navigation beacon at canonical y = 31.
  cy(p, steel, 22.19, 0.109, 6.67, 8, 0.045);
  radio(p, 0, 14.56, 0, 4.6);
  radio(p, -0.71, 14.61, 0.43, 2.38);
  for (let i = 0; i < 7; i++) {
    berth(p, i);
    const a = around(p, (i * tau) / 7, 9.44, 5.08);
    bx(a, pewter, 0, -0.58, -0.15, 3.89, 1.88, 5.98, 0.38);
    for (const s of both) girder(a, [s * 1.98, -0.38, -2], [s * 1.98, -1.57, 3], 0.68, 5);
    if (i === 0 || i === 2 || i === 5) {
      bx(a, steel, 0, 0.18, 0.18, 5.49, 0.93, 6.94, 0.25);
      orchard(a, [0, 0.6, 0.28], 4.93, 6.2, false, true);
    } else {
      tank(a, -0.82, 1.52, 0, 1.64, 3.38, cream, i === 1 ? red : blue);
      tank(a, 1.52, 1.23, 0.32, 0.89, 2.79, paint(i + 4), cream);
      pipe(
        a,
        brass,
        [
          [-0.82, 4.03, 0],
          [-0.82, 4.57, 0],
          [1.52, 4.4, 0.37],
          [1.52, 3.1, 0.32],
        ],
        0.101,
      );
    }
    const c = around(p, ((i + 0.45) * tau) / 7, 10.26, 1.65);
    cy(c, steel, 0, 2.09, 4.49, 12);
    drum(c, 1.04, 2.48, 3.47, 8, paint(i), i + 1);
    if (i === 0 || i === 4) {
      cy(c, cream, 4.4, 1.08, 3.5, 12, 0.82);
      cy(c, red, 6.37, 0.87, 1.05, 12, 0.72);
      ry(c, steel, 6.99, 1.21, 0.11);
      cy(c, dark, 6.94, 1.26, 0.21, 12);
      rail(c, 7.06, 1.18, 8);
      lantern(c, 0, 7.09, 0, 0.8);
      radio(c, 0, 8.85, 0, 1.51);
    } else radio(c, 0, 2.77, 0, 2.81);
  }
  drum(p, -2.84, 6.41, 2.9, 14, blue, 7);
  const rotor = moving(group(p, [0, -6.15, 0]), 'farm-ring');
  cy(rotor, red, 0, 5.87, 3.35, 20);
  ry(rotor, steel, -0.64, 15.16, 0.31);
  ry(rotor, pewter, -1.29, 15.23, 0.31);
  ry(rotor, brass, -1.33, 16.18, 0.089);
  for (let i = 0; i < 10; i++) {
    const a = around(rotor, (i * tau) / 10);
    const f = group(a, [0, -0.43, 15.21], [0, pi / 2, 0]);
    if (i % 2 === 0) {
      girder(a, [0, -0.4, 4.9], [0, -0.7, 14.9], 1.81, 7);
      bx(a, red, 0, -1.41, 9.88, 0.63, 0.28, 9.77, 0.048);
      orchard(f, [0, 0, 0], 3.52, 6.11);
    } else {
      bx(f, steel, 0, 0.02, 0, 4.71, 0.64, 3.75, 0.24);
      for (const s of both) tank(f, s * 1.14, 0.11, 0, 0.85, 2.47, paint(i), cream).rotation.x = pi / 2;
      bx(f, amber, 0, -0.52, -1.84, 2.61, 0.13, 0.14, 0.02);
    }
  }
  cy(p, steel, -8.3, 4.16, 2.9, 20);
  drum(p, -9.91, 4.41, 3.48, 12, cream, 6);
  cy(p, red, -12.08, 2.19, 1.36, 16, 3.46);
  ry(p, dark, -12.58, 2.42, 0.167);
  for (let i = 0; i < 8; i++)
    tank(around(p, (i * pi) / 4), 0, -11.14, 3.31, 0.61, 3.58, i % 2 ? cream : blue, gold);
  const b = group(p, [0, -12.65, 0], [pi, 0, 0]);
  radio(b, 0, 0, 0, 4.21);
  radio(b, -1, 0, 0, 2.89);
}

// Templates are baked on first use. There are no THREE allocations at import.
export function bakeFreeholdSculpt(kind, far) {
  const root = group();
  root.far = far;
  const build = { station, gate, wreck, beacon, monument, anomaly };
  build[kind](root);
  const result = bake(root);
  if (kind === 'gate') {
    // The preview was drawn around a 25-unit bore. Open it to 30 before
    // applying the world scale, tapering the offset at the outer piers.
    // The two short axial aprons fit the 16.5-unit depth budget.
    for (const node of [result, ...result.children])
      for (const [, geo] of node.batches) {
        const v = geo.attributes.position;
        for (let i = 0; i < v.count; i++) {
          const x = v.getX(i),
            y = v.getY(i),
            z = v.getZ(i);
          const r = Math.hypot(x, y);
          const scale = (r + 5.15 * Math.min(1, Math.max(0, (60 - r) / 34))) / r;
          v.setXYZ(i, x * scale, y * scale, z);
        }
        geo.computeBoundingSphere();
      }
  }
  return result;
}

// Only light, never housing or an apron, extends inside the transit cylinder.
function halo(p, r, soft, color, alpha) {
  const geo = new T.RingGeometry(Math.max(0.001, r - soft), r + soft, p.far ? 32 : 60, p.far ? 6 : 12);
  const v = geo.attributes.position,
    c = new T.Color(color),
    data = [];
  for (let i = 0; i < v.count; i++) {
    const k = Math.pow(Math.max(0, 1 - Math.abs(Math.hypot(v.getX(i), v.getY(i)) - r) / soft), 4);
    data.push(c.r * k, c.g * k, c.b * k);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(data, 3));
  return mesh(p, geo, { channel: 'field', color: 0xffffff, opacity: alpha }, [0, 0, 0]);
}
function barn(p, x, y, z) {
  const g = group(p, [x, y, z]);
  bx(g, red2, 0, 2.59, 0, 11.4, 5.5, 10, 1.03);
  const hoop = group(g, [0, 4, 0], [pi * 0.5, 0, 0]);
  strip(
    hoop,
    blue,
    pi / 2,
    pi * 1.5,
    [
      [5.64, -5.3],
      [5.92, -5.14],
      [5.92, 5.14],
      [5.58, 5.29],
    ],
    16,
  );
  for (let i = 0; i < 5; i++) ring(g, steel, [0, 4, -5.1 + 2.55 * i], 5.94, 0.117, 'z', pi);
  for (const s of both) {
    const b = group(g, [0, 4, s * 5], [0, s > 0 ? 0 : pi, 0]);
    mesh(b, new T.CircleGeometry(5.61, 20, 0, pi), red, [0, 0, 0.04]);
    for (let i = -3; i <= 3; i++)
      bx(b, red2, 1.34 * i, 2, 0.1, 0.12, Math.sqrt(5.55 ** 2 - (1.34 * i) ** 2), 0.18, 0);
    bx(b, cream, 0, -0.92, 0.21, 6.51, 6.12, 0.41, 0.14);
    bx(b, black, 0, -1.13, 0.48, 5.94, 5.72, 0.21, 0.05);
    for (let i = 0; i < 5; i++) bx(b, dark, 0, 0.55 - 0.38 * i, 0.61, 5.77, 0.34, 0.18, 0);
    bx(b, amber, 0, 2.48, 0.34, 3.62, 0.22, 0.23, 0.02);
    for (const s of both) port(b, s * 4.38, -0.96, 0.11, 0.686);
  }
  return g;
}
function apron(p, s) {
  const a = group(p, [s * 45, -15, -1.8]);
  bx(a, dark, 0, -1.1, 0, 28.1, 2.2, 17.99, 0.77);
  bx(a, steel, 0, 0.02, 0, 28.41, 0.52, 18.48, 0.24);
  if (!p.far)
    for (let i = 0; i < 7; i++) {
      bx(a, paint(i + 3), -12 + i * 4, -1.02, 9, 3.92, 1.62, 0.51, 0.13);
      bx(a, i % 2 === 0 ? amber : light, -12 + i * 4, -1.03, 9.3, 1.54, 0.21, 0.19, 0.05);
    }
  for (const u of both) {
    girder(a, [s * 9, -1.48, 7 * u], [-s * 19, -9, 2 * u - 1], 2.1, 13);
    beam(a, steel, [s * 2, -1.29, 5.8 * u], [-s * 15, -8.42, 2 * u - 1], 0.315);
    bx(a, dark, -s * 17.16, -8.56, 2 * u - 1, 5.64, 2.86, 2.26, 0.38);
    beam(a, brass, [s * 11.2, -1.31, 6.8 * u], [-s * 18, -8.51, 2 * u - 1], 0.132);
    bx(a, dark, s * 5, -2, 8.5 * u, 17.9, 1.79, 1.06, 0.21);
    bx(a, cream, s * 8, -1, 7.4 * u, 7, 2.24, 2.67, 0.38);
    bx(a, red, s * 12.4, 0.55, 7.3 * u, 1.21, 1.06, 2.81, 0.21);
    bx(a, amber, s * 12.4, 1.11, 7.3 * u, 0.85, 0.28, 1.88, 0.06);
  }
  tank(a, -s * 2, -4, 4.1, 1.53, 6.74, blue, cream);
  tank(a, s * 1, -3, 3.71, 1.21, 4.96, cream, red);
  const base = group(a, [-s * 3, 0.26, -4.94]);
  drum(base, 3.4, 4.22, 6.43, 10, cream, 4);
  radio(base, 0, 6.38, 0, 6.88);
  if (s === 1) {
    barn(a, s * 4, 0.36, 1.24);
    radio(a, 11.83, 0.29, 3.82, 9.26);
  } else {
    orchard(a, [s * 5, 0.36, 3.54], 7.65, 12.94, false, true).rotation.y = pi / 2;
    tank(a, s * 6, 4.15, -4.38, 2.25, 7.76, blue, cream);
    tank(a, s * 10, 2.07, -3.94, 1.64, 3.57, red, cream);
    pipe(
      a,
      brass,
      [
        [s * 6, 9.6, -4.38],
        [s * 6, 11, -4.38],
        [s * 10, 11, -4.38],
        [s * 10, 4.8, -3.94],
      ],
      0.29,
    );
  }
  if (!p.far) {
    const porch = group(a, [-s * 5.34, 0.34, 4.21]);
    for (let i = 0; i < 3; i++) {
      const x = 1.37 * (i - 1);
      bx(porch, [blue, red, gold][i], x, 0.58, 0.2, 1.29, 1.27, 1.82, 0.073);
      for (const d of both) bx(porch, steel, x + d * 0.34, 0.6, 0.22, 0.096, 1.32, 1.89, 0.032);
      bx(porch, dark, x, 0.73, 1.125, 0.48, 0.31, 0.1, 0.018);
    }
    for (const v of both) {
      for (let k = 0; k < 6; k++)
        bx(a, gold, -s * 5.87 + v * 2.74, 0.313, 2.69 + k * 1.11, 0.21, 0.093, 0.91, 0.017);
      if (v === 1)
        for (let k = 0; k < 6; k++) bx(a, steel, s * 13.8, 0.78, 2.88 * k - 7.23, 0.17, 1.22, 0.17, 0.018);
      bx(a, v === 1 ? gold : steel, s * 13.81, 0.98 + 0.36 * v, 0, 0.17, 0.13, 14.67, 0.028);
    }
  }
  const deck = group(a, [-s * 5.81, -0.42, 9.1]);
  deck.rotation.y = -s * 0.18;
  deck.scale.z = 0.71;
  bx(deck, dark, 0, -0.7, 0, 10.3, 1.84, 11.72, 0.43);
  const pad = group(deck, [0, 0.27, 0]);
  cy(pad, pewter, 0, 5.67, 0.44, 12);
  cy(pad, dark, 0.22, 4.84, 0.19, 24);
  ry(pad, gold, 0.35, 3.71, 0.116);
  ry(pad, white, 0.35, 4, 0.065);
  mark(pad, s > 0 ? '02' : '01', [0, 0.37, 0], 2.92, 2.41, [-pi / 2, 0, 0]);
  for (let i = 0; i < 12; i++)
    bx(around(pad, (i * pi) / 6, 5, 0.31), i % 3 ? cream : amber, 0, 0, 0, 1.28, 0.16, 0.37, 0.04);
  for (const u of both) {
    bx(deck, cream, u * 3.96, -0.71, 6.94, 1.34, 1.61, 8.2, 0.36);
    bx(deck, gold, u * 3.96, -0.53, 10.95, 1.36, 1.18, 0.91, 0.16);
    bx(deck, light, u * 3.96, -0.34, 11.46, 0.72, 0.34, 0.15, 0.02);
    beam(deck, steel, [u * 4, -1.43, 9.7], [u * 2.2, -3.98, -5], 0.31);
    beam(deck, steel, [u * 2.2, -3.98, -5], [u * 2.2, -0.91, -5], 0.37);
    beam(deck, pewter, [u * 2.2, -3.98, -5], [u * 4, -0.91, 2.56], 0.27);
    for (let k = 0; k < 4; k++) {
      bx(deck, dark, u * 3.96, 0.14, 5.82 + k * 1.38, 1.02, 0.31, 1.07, 0.08);
      bx(deck, k % 2 ? cream : amber, u * 3.96, 0.32, 5.82 + k * 1.38, 0.69, 0.09, 0.22, 0.021);
    }
  }
}
function gate(p) {
  const h = group(p, [0, 0, 0], [pi / 2, 0, 0]);
  strip(
    h,
    dark,
    0,
    tau,
    [
      [27.26, 2.88],
      [27.26, -2.88],
      [31, -4],
      [36, -3.9],
      [38.47, 0],
      [36, 3.9],
      [31, 4],
      [27.26, 2.88],
    ],
    112,
  );
  for (const s of both) {
    rz(p, steel, s * 3.17, 27.71, 0.52);
    rz(p, pewter, s * 4.38, 30.4, 0.29);
    rz(p, brass, s * 4.35, 36, 0.18);
    rz(p, dark, s * 2.4, 38.5, 0.34);
    rz(p, brass, s * 2, 38.93, 0.128);
    rz(p, blue, s * 2.1, 26.99, 0.51);
    rz(p, frost, s * 2.1, 26.65, 0.31);
  }
  const ar = tau / 28;
  for (let i = 0; i < 28; i++) {
    const a = i * ar,
      b = radial(p, a + pi, 0);
    const mat = paint(i + 3);
    if (i !== 9 && i !== 20) {
      strip(
        h,
        mat,
        a - ar * 0.489,
        a + ar * 0.489,
        [
          [28.8, -3.3],
          [30.5, -4.47],
          [35.85, -4.47],
          [38.86, -2.32],
          [38.86, 2.32],
          [35.85, 4.47],
          [30.5, 4.47],
          [28.8, 3.3],
        ],
        5,
      );
      if (!p.far)
        for (const s of both) {
          if (i % 5 !== 2)
            strip(
              h,
              i % 3 === 0 ? mat : paint(i + 4),
              a - ar * 0.481,
              a + ar * 0.481,
              [
                [31.25, 4.41 * s],
                [31.41, 4.57 * s],
                [34.13, 4.57 * s],
                [34.21, 4.41 * s],
              ].sort((v, w) => s * (w[0] - v[0])),
              4,
            );
          for (const u of both) {
            bx(b, steel, u * 2.92, 32.95, 4.57 * s, 0.24, 4.14, 0.24, 0.03, [0, 0, -u * 0.087]);
            for (const k of [31.65, 34.87]) bx(b, brass, u * 2.46, k, 4.69 * s, 0.28, 0.28, 0.16, 0.03);
          }
          if (i % 4 === 0) {
            bx(b, dark, 0, 32.94, 4.61 * s, 4.38, 1.79, 0.36, 0.18);
            for (let j = -2; j <= 2; j++)
              bx(b, j === 1 ? brass : amber, j * 0.743, 32.94, 4.84 * s, 0.41, 0.79, 0.12, 0.03);
          } else if (i % 4 === 1) {
            for (let j = -2; j <= 2; j++) bx(b, dark, j * 0.61, 32.74, 4.67 * s, 0.38, 1.68, 0.19, 0.04);
          }
        }
    } else
      for (const s of both) {
        for (let j = 0; j < 5; j++)
          bx(b, j === 3 ? cyan : pewter, 0, 30.8 + j * 1.18, s * 4.09, 6.47, 0.43, 0.41, 0.07);
        girder(b, [-3.54, 30.32, 4.68 * s], [3.7, 35.54, 4.68 * s], 1.02, 8);
      }
    if (p.far) continue;
    const join = radial(p, a + pi + ar * 0.5, 0);
    bx(join, pewter, 0, 33.38, 0, 0.72, 6.51, 9.54, 0.24);
    bx(join, steel, 0, 37, 0, 0.79, 3.51, 6.91, 0.24);
    for (const s of both) {
      bx(join, dark, 0, 28.54, s * 3.18, 1.92, 3.15, 1.54, 0.28);
      bx(join, i % 7 ? gold : cream, 0, 29.65, s * 4.09, 1.47, 1.67, 0.71, 0.14);
      bx(join, light, 0, 28.06, s * 4.01, 0.78, 0.54, 0.34, 0.03);
      bx(b, steel, 0, 26.95, s * 1.81, 1.67, 1.38, 2.26, 0.19);
      bx(b, cyan, 0, 26.22, s * 1.72, 1.09, 0.25, 1.97, 0.062);
    }
    if (i % 4 === 3) bx(b, cream, 0, 39.55, 0, 4.8, 1.57, 4.26, 0.43);
  }
  for (const s of both) {
    apron(p, s);
    const a = group(p, [s * 39, -14, 1]);
    tank(a, 0, 8.42, 0, 2.95, 14.5, cream, s === 1 ? blue : red);
    radio(a, 0, 17.34, 0, s === 1 ? 4.11 : 8.48);
    for (let i = 0; i < 3; i++) girder(a, [-s * 8, 4 + 4.2 * i, 0], [0, 5 + 4.2 * i, 0], 1.71, 6);
    const b = group(p, [s * 26, 24, 0]);
    bx(b, steel, 0, 1.57, 0, 9.82, 1.38, 8.08, 0.35);
    drum(b, 3.51, 3.26, 3.57, 9, s === 1 ? red : blue, 2);
    radio(b, 0, 5.11, 0, s === 1 ? 6.36 : 7.98);
  }
  const glow = group(p);
  halo(glow, 26.68, 10.1, 0x4cb6ff, 1.05);
  halo(glow, 26.51, 2.6, 0xbadfff, 1.19);
  const wheel = moving(group(p), 'outer-wheel');
  const wheel2 = moving(group(p), 'inner-wheel');
  for (let j = 0; j < 14; j++) {
    const a = group(j % 2 === 0 ? wheel : wheel2, [0, 0, 0], [0, 0, (tau * j) / 14]);
    ring(a, j % 2 ? frost : cyan, [0, 0, j % 2 ? 1 : -1], j % 2 ? 25.32 : 25.88, 0.089, 'z', 0.56);
    if (!p.far)
      for (let i = 0; i < 7; i++)
        bx(
          radial(a, i * 0.046, 25.21 + 0.48 * (j % 2), 0.89),
          i < 3 ? light : cyan,
          0,
          0,
          0,
          0.61 - 0.07 * i,
          0.18 + 0.07 * i,
          0.19,
          0.015,
        );
  }
}

function wreck(p) {
  // Locally transformed hull halves let the broken trusses and feed lines sag into the fracture.
  const f = group(p, [11.7, 1.43, 0], [0.13, 0.06, 0.21]),
    b = group(p, [-11.53, -2.3, 1], [-0.24, -0.2, -0.046]);

  for (const [g, s] of [
    [f, 1],
    [b, -1],
  ]) {
    bx(g, black, 0, -0.35, 0, 16.11, 5.89, 8.69, 1.37);
    bx(g, dark, 0, -2, 0, 17.44, 3.26, 8, 0.95);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 4;
      const a = group(g, [x, 0, 0], [0, seed(i) * 0.05, 0.04 * seed(i + 4)]);
      bx(a, i === 1 ? red2 : paint(i + 3 + s), 0, -0.14, 0, 3.89, 6.59, 8.89, 1.12);
      bx(a, pewter, 1.95, -0.2, 0, 0.17, 6.52, 8.89, 0.077);
      for (const v of both) {
        const c = group(a, [0, -0.4, v * 4.36], [0, v < 0 ? pi : 0, 0]);
        bx(c, paint(i * 2 + v * 3 + s), 0, 0.44, 0, 3.75, 3.63, 0.49, 0.23, [
          seed(i + s) * 0.2,
          0,
          seed(i + v) * 0.06,
        ]);
        const lit = i === 1 || i === 3;
        if (lit) {
          port(c, 0.2, 1.17, 0.46, 0.78, ember);
        } else for (let j = 0; j < 3; j++) bx(c, black, -0.74 + j * 0.69, 0.02, 0.44, 0.34, 1.68, 0.27, 0.045);
        bx(c, rust, 0, -1.6, 0.21, 3.36, 0.23, 0.42, 0.07);
      }
    }
    girder(g, [-9, -3.36, -2], [8, -3.36, -2], 1.29, 10);
    girder(g, [-9, -3.36, 2], [8, -3.36, 2], 1.29, 10);
    const throat = group(g, [-s * 8.19, 0, 0], [0, (-s * pi) / 2, 0]);
    bx(throat, rust, 0, -0.2, 0, 7.84, 5.51, 0.81, 0.32);
    bx(throat, black, 0, -0.2, 0.48, 6.83, 4.8, 0.82, 0.31);
    if (!p.far)
      for (let j = 0; j < 13; j++) {
        const a = radial(throat, (j * tau) / 13, 2.36, 0.44);
        const d = 1.8 + seed(j + s) * 3;
        bx(a, j % 2 ? pewter : steel, 0, 0.01, d / 2, 1.04, 0.24, d, 0.08, [
          seed(j + 1) * 0.74 - 0.53,
          0,
          0.32 * seed(j),
        ]);
        if (j % 2 === 0) beam(a, gold, [0, 0, 0], [0.26, -1, d], 0.092);
      }
  }
  orchard(f, [0.04, 3.26, 0], 8.68, 15.62, true, true).rotation.y = -pi / 2;
  const cab = group(f, [8.38, 0, 0], [0, pi / 2, 0]);
  bx(cab, blue, 0, 0.11, 1.5, 8.69, 6.83, 4.54, 1.17);
  bx(cab, steel, 0, 1.6, 2.92, 8.15, 3.6, 2.71, 0.76, [0.36, 0, 0]);
  for (let i = -2; i <= 2; i++)
    bx(cab, i === 2 ? rust : black, i * 1.43, 1.88, 4.16, 1.312, 2.38, 0.31, 0.13, [0.36, 0, 0]);
  bx(cab, cream, 0, -0.17, 4, 7.64, 1.3, 1.61, 0.33);
  for (const v of both) {
    port(cab, v * 3, -0.08, 4.76, 0.483, black);
    pipe(
      cab,
      brass,
      [
        [v * 4, -1.91, 0.37],
        [v * 4, -2.36, 4.8],
        [v * 0.06, -2.36, 5.11],
      ],
      0.17,
    );
  }
  const aft = group(b, [-7.9, -0.42, 0], [0, -pi / 2, 0]);
  for (const s of both) {
    const a = group(aft, [s * 2, 0, 0], [0, s * 0.08, 0.04]);
    cz(a, pewter, 1, 2.2, 2.71, 12, 1.97);
    cz(a, red2, 2.94, 1.58, 1.83, 16, 1.95);
    if (!p.far) for (let i = 0; i < 5; i++) rz(a, dark, 2.39 + 0.35 * i, 1.58 + i * 0.101, 0.17);
    cz(a, black, 3.95, 1.73, 0.18);
    rz(a, brass, 4.06, 1.83, 0.12);
    rz(a, rust, 4.12, 1.23, 0.074);
  }
  tank(b, -2, 3.51, -1, 2.53, 7.01, red, cream).rotation.z = pi / 2;
  const silo = group(b, [4, 2.43, 4.12], [0.34, 0.1, -0.48]);
  cy(silo, cream, 0, 2.77, 8.62, 18);
  cy(silo, red, 2.37, 2.82, 1.13, 18);
  cy(silo, black, 4.33, 2.72, 0.17, 18);
  ry(silo, steel, 4.38, 2.77, 0.119);
  for (let i = 0; i < 14; i++) {
    const a = around(silo, (i * tau) / 14, 2.71, 4.36);
    const h = 0.94 + 1.47 * seed(i);
    bx(a, i % 3 ? cream : pewter, 0, 0.31 * h, 0.11, 1.17, h, 0.18, 0, [
      (seed(i + 3) - 0.4) * 1.33,
      0,
      0.18 * sin(i),
    ]);
  }
  for (const v of both) {
    beam(p, dark, [-6, -2, v * 2.83], [7, -1, v * 3.36], 0.34);
    girder(p, [-6, -4, v * 1.42], [6, -2.29, v * 1.93], 1.34, 8, rust);
    pipe(
      p,
      v === 1 ? brass : black,
      [
        [-6, -2, v * 3.4],
        [-3, -5, v * 4],
        [-0.67, -5.45, v * 4.62],
        [3, -3.54, v * 4.11],
        [7, -2, v * 3.52],
      ],
      0.12,
    );
  }
}

// One draw per debris cloud. The distant view keeps the first fourteen
// fragments, so each retained piece uses the very same matrix as up close.
export function rigWreck(near, far, material) {
  const fragments = Array.from({ length: 52 }, (_, i) => ({
    x: (seed(i) - 0.5) * 24,
    y: (seed(i + 71) - 0.5) * 19,
    z: (seed(i + 133) - 0.5) * 19,
    size: 0.17 + seed(i + 33) ** 2 * 1.46,
    speed: 0.058 + seed(i) * 0.27,
  }));
  function scatter(layer, count) {
    const geometry = new T.BoxGeometry();
    // The shared hull material multiplies vertex and instance colours.
    const white = new Float32Array(geometry.attributes.position.count * 3).fill(1);
    geometry.setAttribute('color', new T.BufferAttribute(white, 3));
    const debris = new T.InstancedMesh(geometry, material, count);
    debris.name = 'debris';
    debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const color = new T.Color();
    for (let i = 0; i < count; i++) debris.setColorAt(i, color.setHex(i % 3 ? paint(i) : rust));
    // Covers all rotations and vertical travel without a per-frame bounds pass.
    debris.boundingSphere = new T.Sphere(new T.Vector3(), 20);
    layer.add(debris);
    return debris;
  }
  const close = scatter(near, fragments.length),
    distant = scatter(far, 14);
  const pose = new T.Object3D();
  // The wreck's light batch contains the eight identical ports in build order.
  // Animate their vertex colours so visited-state dimming can still scale the material.
  const windows = [near, far].map((layer) =>
    layer.getObjectByName('wreck-light').geometry.attributes.color.setUsage(T.DynamicDrawUsage),
  );
  const hue = new T.Color(0xff6c1b);
  return (t) => {
    for (let i = 0; i < fragments.length; i++) {
      const { x, y, z, size, speed } = fragments[i];
      pose.position.set(x, y + 0.63 * sin(i + t * 0.29), z);
      pose.scale.set(size, 0.14 * size, 0.66 * size);
      pose.rotation.set(i, i * 0.37 + t * speed, i * 0.673);
      pose.updateMatrix();
      close.setMatrixAt(i, pose.matrix);
      if (i < distant.count) distant.setMatrixAt(i, pose.matrix);
    }
    close.instanceMatrix.needsUpdate = distant.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 8; i++) {
      const intensity = 0.04 + 1.04 * (0.5 + 0.5 * sin(1.9 * t + i * 3 + 0.5 * sin(13 * t + i))) ** 3;
      for (let j = 0; j < windows.length; j++) {
        const colors = windows[j],
          span = colors.count / 8;
        for (let k = i * span; k < (i + 1) * span; k++)
          colors.setXYZ(k, hue.r * intensity, hue.g * intensity, hue.b * intensity);
      }
    }
    windows[0].needsUpdate = windows[1].needsUpdate = true;
  };
}

function dish(p, pos, s) {
  const b = group(p, pos, [0, s * 1.14, 0]);
  cy(b, dark, 0, 0.74, 1.07, 10);
  cy(b, gold, 0.42, 0.81, 0.23, 10);
  beam(p, steel, [0, pos[1], 0], pos, 0.31);
  beam(p, brass, [s * 3.26, 2.31, 0], pos, 0.19);
  girder(b, [0, 0, 0], [0, 1, 5.41], 1.2, 6);
  beam(b, pewter, [0, -0.42, 0], [0, 0.84, 5.51], 0.12);
  const a = group(b, [0, 1, 5.41], [-0.46, 0, 0]);
  cz(a, brass, -0.51, 0.69, 1.7, 12);
  const sh = group(a, [0, 0, 0], [pi / 2, 0, 0]);
  const shape = [
    [0.34, 0],
    [1.73, 0.23],
    [2.77, 0.6],
    [3.39, 1.07],
  ];
  strip(sh, steel, 0, tau, shape, 40);
  strip(sh, cream, 0, tau, shape.slice().reverse(), 40);
  rz(a, dark, 1.09, 3.39, 0.16);
  for (let j = 0; j < 8; j++) {
    const g = radial(a, (j * pi) / 4, 0);
    beam(g, red, [0, 0.31, -0.095], [0, 3.41, 0.92], 0.12);
    if (j % 2 === 0) beam(g, brass, [0, 3.3, 1.07], [0, 0, 3.61], 0.084);
  }
  cz(a, dark, 3.46, 0.34, 0.98, 10);
  cz(a, amber, 4, 0.26, 0.26, 10);
}
function beacon(p) {
  cy(p, dark, -12.3, 6.1, 3.51, 12, 7.49);
  drum(p, -10, 7.37, 4.81, 12, null, 4);
  cy(p, steel, -7.62, 6.31, 0.38, 24);
  rail(p, -7.39, 5.99, 24, 0.069);
  // A slung keel light below the tank braces keeps the buoy legible
  // from the opposite approach, even with the fresnel stopped.
  const keel = group(p, [0, -14, 0], [pi, 0, 0]);
  cy(keel, red, 0.48, 4.63, 1.03, 12, 3.92);
  cy(keel, steel, 1.12, 3.93, 0.29, 12);
  lantern(keel, 0, 1.33, 0, 1.66);
  for (let i = 0; i < 4; i++) {
    const a = around(p, (tau * (i + 0.5)) / 4);
    const y = i % 2 ? -10.8 : -7.9;
    girder(a, [0, -12, 5], [0, y, 9.79], 1.34, 6);
    tank(group(a, [0, y, 9.89], [0.36, 0, 0]), 0, 0, 0, 1.18, 3.56, cream, blue);
    beam(a, steel, [0, y + 2.29, 10.75], [0, 0.36, 3.3], 0.15);
    beam(a, brass, [0, -13.75, 5.64], [0, -17.21, 1.43], 0.21);
    if (!p.far) beam(a, pewter, [0, -12.42, 6.31], [0, -16.63, 1.44], 0.11);
    beam(a, red, [0, -7.66, 4.1], [0, 10.52, 2.36], 0.31);
    beam(a, pewter, [0, -7.66, 3.43], [0, 10.52, 1.76], 0.19);
    for (let j = 0; j < 6; j++) {
      const r = 4.1 - 0.29 * j,
        y = -7.66 + 3.03 * j;
      beam(a, pewter, [0, y, r], [r, y, 0], 0.19);
      beam(a, j % 2 ? cream : brass, [0, y, r], [r - 0.29, y + 3.03, 0], 0.144);
      beam(a, dark, [r, y, 0], [0, y + 3.03, r - 0.29], 0.133);
      cyl(a, cream, [0, y, r], 0.47, 0.79, 'y', 10);
    }
    beam(a, brass, [0, -7.41, 6.29], [0, 9.71, 2.47], 0.061);
  }
  cy(p, blue, -5, 1.39, 6.41, 12, 0.71);
  cy(p, dark, 3.41, 0.63, 13.66, 12);
  drum(p, 0.83, 4.68, 3.21, 10, blue, 1);
  cy(p, steel, 2.26, 5.33, 0.43, 16);
  rail(p, 2.48, 5.17, 18, 0.058);
  dish(p, [2.1, 2.6, 0], 1);
  dish(p, [-2.1, 4.02, 0], -1);
  cy(p, cream, 9.29, 2.53, 2.07, 12, 4.28);
  cy(p, red, 10.61, 4.96, 0.79, 16);
  rail(p, 11, 4.78, 24, 0.075);
  const g = moving(group(p, [0, 11, 0]), 'fresnel');
  lantern(g, 0, 0, 0, 3.21);
  radio(g, 0, 7.04, 0, 3.3);
  for (const s of both) {
    const lens = group(g, [0, 2.81, s * 2.61], [0, s === 1 ? 0 : pi, 0]);
    cz(lens, brass, 0, 1.73, 0.61, 18);
    cz(lens, amber, 0.37, 1.48, 0.21, 18);
    rz(lens, red2, 0.46, 1.58, 0.13);
    ball(lens, light, [0, 0, 0.45], [1.28, 1.28, 0.43]);
    for (let j = 0; j < 6; j++) rz(lens, honey, 0.9 - 0.013 * j * j, 0.17 + 0.194 * j, 0.047);
  }
}

const stones = [0x604d46, 0x976956, 0x72584a, 0x908175, 0x64717a, 0x5a5251];
function stone(p, pos, size, i, m) {
  const geo = new T.DodecahedronGeometry(1, p.far ? 0 : 1),
    v = geo.attributes.position;
  for (let j = 0; j < v.count; j++) {
    const [x, y, z] = [v.getX(j), v.getY(j), v.getZ(j)];
    const n =
      0.99 + 0.084 * sin(x * 3.5 + y * 8.3 + z * 7.5 + i * 73) + 0.06 * sin(x * 7.5 - y * 5.6 + z * 6 + i * 12);
    v.setXYZ(j, x * n, Math.max(-0.63, Math.min(0.61, y * n)) + 0.075 * x * sin(i), z * n);
  }
  geo.computeVertexNormals();
  const o = mesh(p, geo, m || stones[i % 6], pos, [0.07 * cos(i), i * 1.75, 0.044 * sin(i)]);
  o.scale.set(...size);
  return o;
}
function monument(p) {
  // The arch continues underneath as an open salvage cradle. Each
  // curved rib carries a family plaque and a clutch of smaller stones.
  stone(p, [-0.44, -10.36, 0], [5.38, 2.77, 4.91], 7);
  stone(p, [0.59, -12.37, 0], [3.17, 1.74, 3.28], 9);
  ry(p, brass, -10.45, 5.06, 0.218);
  ry(p, steel, -12.27, 3.17, 0.205);
  const hub = group(p, [0, -14.48, 0], [pi, 0, 0]);
  cy(hub, red2, 0, 1.89, 1.24, 12, 1.32);
  lantern(hub, 0, 0.72, 0, 0.82);
  for (let i = 0; i < 12; i++) {
    const angle = ((i + 0.5) * pi) / 6;
    const rib = around(p, angle);
    const r = 7.33 + 2.12 * Math.abs(sin(angle)), y = -10.55 + 1.42 * cos(2 * angle + pi);
    girder(rib, [0, -7.58, 5.66], [0, y, r], 0.97, 4, steel);
    girder(rib, [0, y, r], [0, -14.38, 1.29], 0.86, 6, i % 3 ? brass : red2);
    const q = group(rib, [0, y, r], [0.43, 0, 0]);
    bx(q, brass, 0, 0, 0.12, 3.42, 1.14, 0.3, 0.073);
    bx(q, red2, 0, 0, 0.28, 3.24, 0.94, 0.12, 0.041);
    if (!p.far) {
      for (let j = 0; j < 4; j++)
        bx(q, cream, 0, 0.21 - 0.14 * j, 0.354, 2.4 - 0.32 * seed(i + j), 0.059, 0.052, 0);
      for (const s of both) cz(group(q, [s * 1.49, 0, 0.33]), gold, 0.036, 0.117, 0.082, 8);
      for (let j = 0; j < 3; j++)
        stone(q, [(j - 1) * 1.1, 0.33, -0.68 - 0.36 * seed(j + i)], [0.57 + 0.4 * seed(i), 0.667, 0.71], i + j);
    }
    if (i % 3 === 1) lantern(rib, 0, y + 0.45, r - 0.85, 0.66);
  }
  const strata = [
    [-7.63, 6.62, 3.51],
    [-4.01, 5.46, 3.21],
    [-0.92, 4.66, 2.51],
    [1.81, 3.52, 2.23],
    [3.95, 2.47, 1.59],
    [5.54, 1.71, 1.22],
  ];
  for (let j = 0; j < strata.length; j++) {
    const [y, r, h] = strata[j],
      n = 12 - j;
    const a = group(p, [0.26 * sin(6 * j + 1), y, 0.15 * cos(j * 4)]);
    stone(a, [0, 0, 0], [r, h, r], j + 2);
    if (j === 5) break;
    const collar = group(a, [0, 0, 0], [0.036 * cos(j + 2), 0.17 * j, 0.03 * sin(j + 7)]);
    cy(collar, dark, 0, r * 1.014, 0.7, n * 2);
    ry(collar, pewter, 0, r * 1.02, 0.146);
    for (let i = 0; i < n; i++) {
      const plate = around(collar, (i * tau) / n, r * 1.016, 0),
        w = r * sin(pi / n) * 1.95;
      bx(plate, brass, 0, 0, 0, w, 1.16, 0.39, 0.09);
      bx(plate, [teal, red2, dark, blue][(i + 2 * j) % 4], 0, 0, 0.19, w * 0.93, 0.96, 0.12, 0.05);
      if (p.far) continue;
      for (const s of both) bx(plate, gold, s * w * 0.381, 0, 0.28, 0.1, 0.72, 0.061, 0.016);
      for (let k = 0; k < 3; k++)
        bx(plate, k ? brass : cream, 0, 0.2 - 0.21 * k, 0.26, w * (0.65 - 0.118 * k), 0.094, 0.043, 0);
      if (i % 2 === 0) bx(plate, amber, 0, -0.536, 0.182, w * 0.52, 0.073, 0.047, 0.011);
    }
  }
  for (const s of both) {
    const g = group(p, [s * 9.17, -9.5, 0]);
    bx(g, dark, 0, 0, 0, 3.62, 2.11, 4.22, 0.38);
    bx(g, red2, 0, 1.4, 0, 2.57, 1.24, 3.41, 0.19);
    for (const v of both) {
      girder(g, [0, 1.59, 1.29 * v], [0, 16.04, 0.63 * v], 1.68, 10, dark);
      beam(g, brass, [-0.71 * s, 1, 0.83 * v], [-0.71 * s, 16.08, 0.63 * v], 0.127);
    }
    for (let i = 0; i < 4; i++) {
      bx(g, steel, 0, 1.69 + 4.71 * i, 0, 2.26, 0.71, 3.05 - 0.41 * i, 0.099);
      bx(g, i % 2 ? red : blue, 0, 2.23 + 4.71 * i, 0, 2.16, 0.48, 2.95 - 0.41 * i, 0.08);
    }
    for (const v of both) {
      pipe(
        g,
        brass,
        [
          [0, 11.17, 0.52 * v],
          [-s * 2.11, 7.76, 3.45 * v],
          [-s * 4.46, 6.07, 4.31 * v],
          [-s * 8.91, 6.11, 5.7 * v],
        ],
        0.069,
      );
    }
  }
  const crown = group(p, [0, 6.67, 0]);
  for (const s of both) ring(crown, steel, [0, 0, s * 0.56], 9.17, 0.28, 'z', pi);
  ring(crown, brass, [0, 0, 0], 8.54, 0.147, 'z', pi);
  ring(crown, amber, [0, 0, 0], 8.26, 0.063, 'z', pi);
  for (let i = 0; i < 19; i++) {
    const a = radial(crown, pi * (i / 18 - 0.5), 9.14);
    bx(a, i % 3 ? brass : pewter, 0, 0, 0, 0.58, 1.43, 1.79, 0.105);
    if (i % 3 === 0) {
      cz(a, dark, 0.91, 0.5, 0.21, 12);
      cz(a, honey, 1.066, 0.29, 0.17, 12);
    }
    if (i !== 18) beam(a, pewter, [0, 0, -0.51], [-1.58, -0.142, 0.51], 0.111);
  }
  cy(crown, brass, 9.68, 0.61, 1.24, 8, 0.07);
  const lamp = moving(group(crown, [0, 8.54, 0]), 'lantern');
  cy(lamp, pewter, -0.87, 0.138, 2.05, 10);
  lantern(lamp, 0, -4.88, 0, 1.55);
  cy(lamp, brass, -5.32, 0.061, 0.72, 8, 0.56);
}
function anomaly(p) {
  const axis = group(p, [0, 0, 0], [-0.22, 0.13, -0.19]);
  const cage = moving(group(axis), 'survey');
  for (const r of [15.36, 15.82]) ry(cage, pewter, -1.44, r, 0.088);
  for (let i = 0; i < 10; i++) {
    const g = around(cage, (tau * i) / 10, 15.61, -1.46);
    const m = paint(i - 1);
    cy(g, steel, 0.67, 0.36, 8.78, 8, 0.28);
    cy(g, brass, -4.19, 0.07, 1.22, 8, 0.41);
    cy(g, dark, 0, 0.94, 1.58, 10);
    ry(g, brass, 0.61, 0.92, 0.11);
    ry(g, steel, -0.7, 0.92, 0.102);
    cy(g, m, 1.61, 0.694, 2.24, 10, 0.56);
    cy(g, cream, 3.06, 0.61, 0.91, 10, 0.55);
    cy(g, dark, -1.82, 0.66, 1.83, 8, 0.88);
    cy(g, m, -3.11, 0.41, 1.11, 8, 0.66);
    for (const s of both) {
      beam(g, pewter, [0, 2.43, 0.15], [s * 2.46, 0.01, -0.16], 0.073);
      bx(g, brass, 1.18, 4.02 + s * 0.63, 0, 2.47, 0.107, 0.16, 0);
      bx(g, cyan, 0, 0, s * 0.92, 0.46, 0.76, 0.18, 0.02);
    }
    bx(g, m, 1.28, 4, 0, 2.1, 1.23, 0.143, 0.038);
    bx(g, m === cream || m === white ? red : cream, 1.99, 4, 0, 0.19, 1.13, 0.191, 0);
    const ink = m === cream || m === white ? dark : white;
    mark(g, 'S' + String(i + 1).padStart(2, '0'), [1.02, 4, 0.1], 1.28, 0.64, [0, 0, 0], ink);
    mark(g, 'S' + String(i + 1).padStart(2, '0'), [1.02, 4, -0.1], 1.28, 0.64, [0, pi, 0], ink);
    lantern(g, 0, 5.09, 0, i % 2 ? 0.46 : 0.69);
  }
  const web = moving(group(p, [0, 0, 0], [0.17, 0, 0.09]), 'filaments');
  const orbit = moving(group(p), 'orbit');
  const turquoise = basic(0x49dfde, 0.76),
    mist = basic(0x288de8, 0.24),
    flax = basic(0xffbb51, 0.7);
  ball(web, light, [0, 0, 0], 1.29);
  const point = (a, s, i) => {
    const v = a * 3 + 0.57 * i,
      r = 5.83 + 3.29 * cos(v) + s * 0.46;
    return new T.Vector3(r * cos(a * 2), 4.39 * sin(v) + s * 0.24, r * sin(2 * a));
  };
  for (let j = 0; j < 3; j++) {
    const g = group(web, [0, 0, 0], [j * 0.73, 0.57 * j, j * 0.49]);
    const pts = [];
    for (let k = 0; k < 144; k++) pts.push(point((k * tau) / 144, 0, j));
    const curve = new T.CatmullRomCurve3(pts, true, 'catmullrom', 0.51);
    for (const r of p.far ? [0.22, 0.52] : [0.065, 0.22, 0.52])
      mesh(
        g,
        new T.TubeGeometry(curve, p.far ? 48 : 120, r, p.far ? 3 : 5, true),
        r > 0.39 ? mist : r < 0.1 ? (j === 0 ? light : tealLight) : j === 0 ? flax : turquoise,
        [0, 0, 0],
      );
    if (!p.far)
      for (let k = 0; k < 80; k++) {
        const pos = point((k * tau) / 80, (seed(k + j) - 0.5) * 4, j).toArray();
        const spark = mesh(
          g,
          new T.IcosahedronGeometry(0.065 + 0.136 * seed(k + j * 5) ** 4, 0),
          k % 4 ? tealLight : light,
          pos,
        );
        spark.scale.y = 0.67 + 2 * seed(k - j);
      }
  }
  for (let i = 0; i < 63; i++) {
    const a = (tau * i) / 63,
      r = 7 + seed(i) ** 0.5 * 6.61;
    const point = [r * cos(a), sin(a * 4 + seed(i) * 6) * r * 0.76, r * sin(a)];
    const nugget = mesh(
      orbit,
      new T.OctahedronGeometry(0.09 + 0.24 * seed(i + 76), 0),
      i % 2 === 0 ? honey : ember,
      point,
      [a * 0.89, 0, 0.4 - i],
    );
    nugget.scale.y = 2.25;
  }
  for (let i = 0; i < (p.far ? 1 : 4); i++) {
    const q = group(web, [0, 0, 0], [i * 0.89, 0.76 * i, 0]);
    halo(q, 1.39, 7.3, 0xffa438, 0.46);
    halo(q, 6.73, 6.74, 0x56dfff, 0.24);
  }
}
