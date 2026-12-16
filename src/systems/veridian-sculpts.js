// Assay-yard construction drawings. Geometry here is temporary. Only the
// fixed and moving colour batches survive into a system or Models preview.
import * as T from 'three';
import { basic, group, mesh, box, cyl, ball, beam, ring, mark as digits, batch } from './freehold-kit.js';

const M = {
  hull: 0x485254,
  dark: 0x293438,
  black: 0x101a1f,
  steel: 0x889697,
  alloy: 0xbdbeb6,
  white: 0xefece0,
  green: 0x205547,
  teal: 0x317965,
  brass: 0xb3925c,
  glass: { channel: 'glass', color: 0x3b9573 },
  optic: 0x397d72,
  mint: basic(0x72ffc2),
  light: basic(0xeafff0),
  emerald: basic(0x13f28a),
  amber: basic(0xffb352),
  engine: basic(0x52ffcc),
};
const opticalField = { channel: 'field', color: 0xffffff };
function mark(p, txt, pos, w, h, rot) {
  digits(p, txt, pos, w, h, rot, M.white);
}
// Closed sections lofted along the spine. True chamfer profiles, hard creases and flush caps.
function loft(p, m, sections) {
  const rows = sections.slice().sort((a, b) => a[0] - b[0]);
  const loops = rows.map(([z, w, h, y = 0, f = 0.22, x = 0]) => {
    const a = w / 2,
      b = h / 2,
      d = Math.min(w, h) * Math.min(0.495, Math.max(0.001, f));
    return [
      [-a + d, -b],
      [a - d, -b],
      [a, -b + d],
      [a, b - d],
      [a - d, b],
      [-a + d, b],
      [-a, b - d],
      [-a, -b + d],
    ].map(([u, v]) => [x + u, y + v, z]);
  });
  const verts = [],
    uvs = [];
  const tri = (a, b, c, i, j, k) => {
    verts.push(...a, ...b, ...c);
    uvs.push(...i, ...j, ...k);
  };
  const t = (j) => (rows[j][0] - rows[0][0]) / (rows.at(-1)[0] - rows[0][0] || 1);
  for (let j = 1; j < loops.length; j++) {
    const A = loops[j - 1],
      B = loops[j],
      u = t(j - 1),
      v = t(j);
    for (let i = 0; i < 8; i++) {
      const k = (i + 1) % 8;
      tri(A[i], A[k], B[k], [u, 0], [u, 1], [v, 1]);
      tri(A[i], B[k], B[i], [u, 0], [v, 1], [v, 0]);
    }
  }
  for (const q of [0, rows.length - 1]) {
    const a = loops[q],
      [z, w, h, y = 0, , x = 0] = rows[q];
    const uv = (i) => [(a[i][0] - x) / w + 0.5, (a[i][1] - y) / h + 0.5];
    for (let j = 1; j < 7; j++) {
      const i = q ? j : j + 1,
        k = q ? j + 1 : j;
      tri(a[0], a[i], a[k], uv(0), uv(i), uv(k));
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return mesh(p, g, m);
}
function block(p, m, pos, [w, h, d], cut = 0.18 * Math.min(w, h), bevel = 0.025 * Math.min(w, h, d), rot) {
  if (p.far) {
    if (!m.channel && m !== M.green && Math.max(w, h, d) < 0.42) return;
    if (Math.min(w, h, d) < 0.26) return box(p, m, pos, [w, h, d], 0, rot);
  }
  const b = p.far || Math.max(w, h, d) < 0.9 ? 0 : Math.min(0.4 * Math.min(w, h, d), Math.max(0, bevel));
  const f = Math.min(0.495, cut / Math.min(w, h)),
    e = d / 2;
  const core = [
    [-e + b, w, h, 0, f],
    [e - b, w, h, 0, f],
  ];
  if (b > 0) {
    const end = [w - 2 * b, h - 2 * b, 0, Math.max(0.005, (cut - 0.586 * b) / (Math.min(w, h) - 2 * b))];
    core.unshift([-e, ...end]);
    core.push([e, ...end]);
  }
  const item = loft(p, m, core);
  item.position.fromArray(pos);
  if (rot) item.rotation.set(...rot);
  return item;
}
// Industrial hallmark, a cut chevron inside a survey hexagon.
function badge(p, pos, width, rot) {
  if (p.far) return;
  const crest = new T.BufferGeometry();
  const verts = [],
    flat = (a, b, d) => verts.push(...a, 0, ...b, 0, ...d, 0);
  const points = [
    [0, -0.56],
    [0.5, -0.28],
    [0.5, 0.28],
    [0, 0.56],
    [-0.5, 0.28],
    [-0.5, -0.28],
  ];
  for (let i = 0; i < 6; i++) {
    const a = points[i],
      b = points[(i + 1) % 6],
      c = b.map((v) => v * 0.875),
      d = a.map((v) => v * 0.875);
    flat(a, b, c);
    flat(a, c, d);
  }
  flat([-0.34, 0.19], [-0.2, 0.19], [0, -0.16]);
  flat([-0.34, 0.19], [0, -0.16], [0, -0.37]);
  flat([0.34, 0.19], [0, -0.37], [0, -0.16]);
  flat([0.34, 0.19], [0, -0.16], [0.2, 0.19]);
  flat([-0.1, 0.18], [0, 0], [0.1, 0.18]);
  flat([-0.1, 0.18], [0.1, 0.18], [0, 0.31]);
  crest.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  crest.computeVertexNormals();

  const obj = mesh(p, crest, 0xefeeda, pos, rot);
  obj.scale.setScalar(width);
}
const P = Math.PI,
  tau = P * 2,
  H = P / 2,
  step = P / 3,
  ap = Math.cos(P / 6),
  signs = [-1, 1];
const { cos, sin } = Math;
const g = group;
function slim(p, m, x, y, z, w, h, d, rot) {
  if (Math.max(w, h, d) < (p.far ? 0.48 : 0.11)) return;
  return box(p, m, [x, y, z], [w, h, d], 0, rot);
}
const plate = (p, m, x, y, z, w, h, d, c = 0.16, rot) =>
  block(p, m, [x, y, z], [w, h, d], Math.min(w, h) * c, Math.min(w, h, d) * 0.043, rot);
const post = (p, m, y, r, h, n = 12, rt = r) => cyl(p, m, [0, y, 0], r, h, 'y', n, rt);
function hex(p, m, y, r, h, rt = r) {
  const a = post(p, m, y, r, h, 6, rt);
  a.rotation.y = P / 6;
  return a;
}
function radial(p, n, fn, a = 0) {
  for (let i = 0; i < n; i++) fn(g(p, null, [0, a + (tau * i) / n, 0]), i);
}
function wheel(p, n, fn, a = 0) {
  for (let i = 0; i < n; i++) fn(g(p, null, [0, 0, a + (tau * i) / n]), i);
}
function joint(p, name, pos, rot) {
  const o = g(p, pos, rot);
  o.name = name;
  return o;
}
const slate = 0x556562;
const pewter = 0x92958d;
const bronze = 0xc59b55;
const warning = 0xe0a433;
const offices = basic(0xc3d7b6);
const cool = basic(0x74bda4);
function rand(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
function strip(p, n, w, y, z, h, m = offices, offset = 0) {
  if (p.far) return slim(p, m, 0, y, z, w * 0.9, h * 0.71, h * 0.46);

  const pitch = w / n;
  for (let i = 0; i < n; i++)
    if ((i + offset) % 11 !== 2)
      slim(
        p,
        (i + offset) % 17 === 4
          ? M.light
          : (i + offset) % 13 === 7
            ? M.optic
            : (i + offset) % 14 === 9
              ? M.amber
              : m,
        (i + 0.5) * pitch - w / 2,
        y,
        z,
        pitch * ((i + offset) % 3 ? 0.79 : 0.59),
        h,
        h * 0.46,
      );
}
// Tapered stepped instrumentation. The small red index lamp terminates each mast.
function rod(p, x, y, z, h, s = 1) {
  if (p.far) return;
  const a = g(p, [x, y, z]);
  a.scale.set(s, h, s);
  if (s < 0.55) {
    post(a, M.steel, 0.5, 0.066, 1, 6, 0.015);
    return;
  }
  post(a, M.dark, 0.12, 0.09, 0.24, 8, 0.06);
  post(a, M.steel, 0.345, 0.052, 0.24, 8, 0.04);
  post(a, M.black, 0.58, 0.037, 0.265, 8, 0.022);
  post(a, M.alloy, 0.835, 0.016, 0.33, 8, 0.009);
  post(a, bronze, 0.52, 0.054, 0.042, 8);
  post(a, M.amber, 0.994, 0.016, 0.032, 8);
}
function mast(p, x, y, z, s = 1) {
  const a = g(p, [x, y, z]);
  a.scale.setScalar(s);
  if (p.far) {
    post(a, M.steel, 0.864, 0.332, 1.73, 6, 0.083);
    post(a, M.dark, 2.12, 0.063, 0.92, 6, 0.019);
    return;
  }
  for (const [m, y0, r, h, t] of [
    [M.dark, 0.09, 0.48, 0.18, 0.44],
    [M.steel, 0.235, 0.375, 0.11, 0.34],
    [M.black, 0.33, 0.295, 0.1, 0.28],
    [slate, 0.59, 0.24, 0.43, 0.167],
    [M.steel, 0.82, 0.21, 0.08, 0.21],
    [bronze, 0.91, 0.16, 0.14, 0.15],
    [M.dark, 1.17, 0.138, 0.45, 0.115],
    [M.black, 1.43, 0.27, 0.12, 0.24],
    [M.alloy, 1.51, 0.235, 0.065, 0.23],
    [M.dark, 1.65, 0.153, 0.23, 0.088],
  ])
    post(a, m, y0, r, h, 12, t);
  post(a, cool, 1.39, 0.275, 0.035);
  post(a, M.mint, 0.335, 0.285, 0.047, 12);
  rod(a, 0, 1.73, 0, 0.92, 0.86);
  radial(a, 3, (b) => {
    slim(b, M.alloy, 0, 1.17, 0.126, 0.065, 0.305, 0.028);
    rod(b, 0, 1.54, 0.185, 0.384, 0.34);
  });
}
function vents(p, x, y, z, w, d, n = 6) {
  if (p.far) return;
  slim(p, M.black, x, y, z, w, 0.018, d);
  for (let k = 0; k < n; k++)
    slim(p, M.hull, x, y + 0.014, z + d * ((k + 0.5) / n - 0.5), w * 0.94, 0.027, (d / n) * 0.51);
}
function vessel(p, x, y, z, scale = 1) {
  const a = g(p, [x, y, z]);
  a.scale.setScalar(scale);
  if (p.far || scale < 0.5) {
    post(a, M.steel, 1.078, 0.28, 2.2);
    return;
  }
  for (const [m, y, r, h, t] of [
    [M.black, 0.06, 0.345, 0.12, 0.345],
    [M.steel, 0.175, 0.315, 0.11, 0.27],
    [M.dark, 1.12, 0.26, 1.8, 0.26],
    [M.steel, 2.075, 0.261, 0.12, 0.176],
    [M.black, 2.16, 0.166, 0.061, 0.166],
    [bronze, 2.225, 0.091, 0.08, 0.091],
  ])
    post(a, m, y, r, h, 16, t);
  for (let i = 0; i < 5; i++) {
    const y = 0.249 + i * 0.354;
    post(a, i % 2 ? M.steel : pewter, y + 0.153, 0.279, 0.315, 16);
    post(a, M.black, y - 0.009, 0.284, 0.027, 16);
  }
  radial(a, 3, (b) => {
    slim(b, M.hull, 0, 1.13, 0.284, 0.035, 1.852, 0.032);
    slim(b, bronze, 0, 0.48, 0.307, 0.048, 0.36, 0.018);
  });
  post(a, warning, 1.82, 0.282, 0.064, 16);
}
// Cross sections of a municipal block. Solid lower works, glazed occupied band,
// ledge, stepped crown and six independently plated parapets.
function borough(p, x, y, z, r, levels = 2, livery = slate) {
  const a = g(p, [x, y, z]),
    b = r * ap,
    top = 0.14 * levels + 0.07;
  hex(a, M.dark, -0.935, r * 0.69, 0.39, r * 0.89);
  hex(a, M.steel, -0.714, r * 0.93, 0.12);
  hex(a, M.hull, -0.44, r * 0.962, 0.462);
  hex(a, M.black, -0.17, r, 0.116);
  hex(a, pewter, -0.085, r * 1.015, 0.082);
  hex(a, M.optic, top * 0.5, r * 0.967, top + 0.108);
  hex(a, M.black, top + 0.048, r * 1.025, 0.132);
  hex(a, livery, top + 0.157, r * 1.046, 0.111, r * 0.996);
  hex(a, M.dark, top + 0.224, r * 0.968, 0.035);
  hex(a, livery, top + 0.266, r * 0.949, 0.074, r * 0.923);
  hex(a, M.hull, top + 0.303, r * 0.61, 0.026);
  hex(a, M.steel, top + 0.331, r * 0.55, 0.06, r * 0.5);
  radial(a, 6, (face, j) => {
    for (let k = 0; k < levels; k++) {
      strip(
        face,
        Math.round(r * 4),
        r * 0.83,
        k * 0.14 + 0.093,
        b * 0.968,
        0.058,
        (k + j) % 3 ? offices : cool,
        k * 4 + j,
      );
      if (k) slim(face, M.hull, 0, k * 0.14 + 0.024, b * 0.969, r * 0.941, 0.033, 0.04);
    }
    for (const s of signs) {
      slim(face, M.steel, s * r * 0.451, top * 0.5, b * 0.97, r * 0.051, top + 0.071, 0.119);
      plate(face, livery, s * r * 0.209, -0.452, b * 0.959, r * 0.391, 0.397, 0.13);
      slim(face, M.black, s * r * 0.18, -0.555, b * 0.96 + 0.065, r * 0.21, 0.049, 0.021);
      slim(face, kColor(j), s * r * 0.219, -0.556, b * 0.96 + 0.079, r * 0.078, 0.023, 0.012);
      slim(face, pewter, s * r * 0.311, top + 0.282, b * 0.678, 0.026, 0.066, b * 0.451);
      if (r > 1.9 && !p.far) {
        // Flat access panels step down to the cargo belt beneath the windows.
        const bay = g(face, [s * r * 0.209, -0.42, b * 0.959 + 0.065]);
        slim(bay, M.hull, 0, 0.018, 0.006, r * 0.275, 0.159, 0.022);
        slim(bay, M.black, 0, 0.016, 0.022, r * 0.237, 0.125, 0.013);
        for (let t = 0; t < 4; t++) {
          slim(bay, slate, 0, t * 0.029 - 0.024, 0.032, r * 0.212, 0.019, 0.022);
        }
        slim(bay, bronze, s * r * 0.138, -0.018, 0.029, 0.037, 0.053, 0.018);
        slim(face, M.dark, s * r * 0.397, top + 0.275, b * 0.803, 0.116, 0.085, b * 0.212);
        slim(face, M.steel, s * r * 0.397, top + 0.32, b * 0.803, 0.078, 0.041, b * 0.164);
        slim(face, warning, s * r * 0.397, top + 0.345, b * 0.763, 0.063, 0.018, 0.038);
        for (let k = 0; k < 4; k++)
          slim(face, M.hull, s * r * 0.254, top + 0.305, b * (0.723 + k * 0.047), 0.09, 0.015, b * 0.028);
      }
    }
    slim(face, M.dark, 0, top + 0.085, b * 1.025, r * 0.841, 0.055, 0.042);
    strip(face, Math.max(4, Math.round(r * 3)), r * 0.776, top + 0.085, b * 1.025 + 0.022, 0.032, offices, j);
    const pad = g(face, [0, top + 0.31, b * 0.714]);
    slim(pad, j % 2 ? M.hull : slate, 0, 0.004, 0, r * 0.393, 0.023, r * 0.207);
    if (j % 2) vents(pad, 0, 0.016, 0, r * 0.247, r * 0.121, 5);
    else {
      slim(pad, M.dark, -r * 0.096, 0.052, 0, r * 0.142, 0.098, r * 0.158);
      slim(pad, pewter, -r * 0.096, 0.105, 0, r * 0.134, 0.025, r * 0.148);
      slim(pad, bronze, r * 0.066, 0.026, -0.026, r * 0.145, 0.016, 0.041);
      for (let i = 0; i < 4; i++) slim(pad, M.steel, r * 0.016 + i * 0.042, 0.031, 0.071, 0.023, 0.026, 0.094);
    }
    if (r > 1.9 && !p.far) {
      const h = top + 0.321;
      slim(face, M.dark, 0, h, b * 0.884, r * 0.557, 0.017, 0.044);
      slim(face, M.steel, 0, h + 0.013, b * 0.884, r * 0.408, 0.015, 0.026);
      slim(face, M.steel, 0, h - 0.015, b * 0.537, r * 0.448, 0.013, 0.035);
      for (let i = -3; i <= 3; i++)
        slim(face, M.black, i * r * 0.072, top + 0.142, b * 1.041, 0.072, 0.029, 0.041);
      if (j === 0 || j === 3) {
        const a = g(face, [0, h + 0.011, b * 0.812], [-H, 0, 0]);
        badge(a, [-r * 0.075, 0, 0], 0.095);
        mark(a, String(Math.round(r * 13)), [r * 0.03, 0, 0], r * 0.11, 0.095);
      }
    }
  });
  function kColor(j) {
    return j % 3 ? M.amber : M.mint;
  }
  return g(a, [0, top + 0.368, 0]);
}
function corridor(p, start, end, y, width) {
  const dx = end[0] - start[0],
    dz = end[1] - start[1],
    len = Math.hypot(dx, dz);
  const a = g(p, [(start[0] + end[0]) * 0.5, y, (start[1] + end[1]) * 0.5], [0, Math.atan2(dx, dz), 0]);
  plate(a, M.hull, 0, 0, 0, width, 0.625, len, 0.22);
  plate(a, M.dark, 0, -0.373, 0, width * 0.67, 0.309, len);
  plate(a, M.steel, 0, 0.336, 0, width * 0.74, 0.081, len);
  for (let j = 0; j < Math.ceil(len / 0.86); j++) {
    let z = ((j + 0.5) * len) / Math.ceil(len / 0.86) - len * 0.5;
    plate(a, j % 4 ? slate : M.hull, 0, 0, z, width + 0.081, 0.731, 0.13, 0.21);
    for (let s of signs) slim(a, cool, width * 0.501 * s, 0.045, z + 0.249, 0.043, 0.057, 0.273);
  }
}
// A single broad-winged service tender. Markings and running lamps repeat at the gate.
function tender(parent) {
  const a = g(parent);
  loft(a, M.hull, [
    [-1, 0.46, 0.27],
    [-0.71, 0.76, 0.47],
    [-0.32, 0.72, 0.48],
    [0.39, 0.56, 0.38],
    [0.73, 0.81, 0.456],
    [0.922, 0.747, 0.362],
  ]);
  plate(a, M.dark, 0, 0.049, -0.974, 0.419, 0.199, 0.087);
  plate(a, M.mint, 0, 0.071, -1.019, 0.326, 0.083, 0.018);
  plate(a, pewter, 0, 0.231, -0.318, 0.462, 0.124, 0.67);
  for (let s of signs) {
    plate(a, M.black, s * 0.335, 0.001, 0.17, 0.33, 0.318, 1.04);
    plate(a, M.alloy, s * 0.389, 0.009, 0.159, 0.26, 0.289, 0.913);
    plate(a, M.green, s * 0.394, 0.009, 0.357, 0.271, 0.308, 0.103);
    cyl(a, M.black, [s * 0.24, 0.022, 0.917], 0.137, 0.155, 'z', 12);
    cyl(a, M.engine, [s * 0.24, 0.022, 0.997], 0.092, 0.012, 'z', 12);
    slim(a, M.amber, s * 0.52, 0, -0.171, 0.019, 0.042, 0.078);
  }
  return a;
}
function station(far) {
  const root = group();
  root.far = far;
  // The landmark is read in tiers. The crown lies behind the windowed court.
  const core = borough(root, 0, 0.52, 0, 3.96, 3, M.hull);
  const crown = borough(root, -1.03, 1.68, 1.27, 2.24, 2, M.steel);
  hex(crown, M.hull, 0.315, 1.38, 0.64, 1.067);
  hex(crown, M.steel, 0.651, 1.15, 0.072);
  hex(crown, M.optic, 0.735, 1.092, 0.112);
  hex(crown, slate, 0.915, 1.17, 0.248, 0.799);
  hex(crown, M.dark, 1.113, 0.79, 0.157, 0.73);
  hex(crown, M.steel, 1.167, 0.768, 0.071);
  hex(crown, M.hull, 1.651, 0.646, 0.934, 0.427);
  hex(crown, M.steel, 2.141, 0.448, 0.077);
  hex(crown, M.dark, 2.42, 0.405, 0.532, 0.266);
  radial(crown, 6, (b, i) => {
    strip(b, 6, 0.802, 0.736, 0.946, 0.044, offices, i);
    for (let s of signs) {
      slim(b, M.dark, s * 0.264, 0.32, 1.064, 0.335, 0.536, 0.035, [-0.409, 0, 0]);
      for (let k = 0; k < 4; k++)
        slim(
          b,
          (k + i) % 3 ? cool : M.light,
          s * 0.264,
          0.184 + k * 0.097,
          1.136 - k * 0.041,
          0.224,
          0.061,
          0.027,
        );
    }
    for (let j = 0; j < 4; j++)
      slim(b, j % 3 ? offices : M.mint, 0, 1.404 + 0.142 * j, 0.52 - 0.03 * j, 0.125, 0.081, 0.033);
    if (!(i % 2)) rod(b, 0, 1.057, 0.688, 1.148, 0.51);
  });
  mast(crown, 0, 2.556, 0, 0.713);
  // Freight transfer bridges continue under the inner skyline.
  const hubs = [
    [4.62, -2.46, 2.84, 0.143],
    [5.68, 2.255, 2.13, -0.142],
    [-5.175, -2.24, 2.47, -0.02],
    [-4.887, 2.24, 2.39, 0.15],
    [9.78, -1.188, 1.54, -0.339],
    [-9.41, 0.59, 1.71, -0.444],
    [0.09, -4.791, 1.754, -0.509],
  ];
  for (const [x, z, r, y] of hubs) {
    corridor(root, [0, 0], [x, z], y - 0.228, r * 0.752);
    if (Math.abs(x) > 4) corridor(root, [0, 0], [x, z], y - 1.163, r * 0.45);
  }
  // The main connecting bridge doubles as a projecting customs concourse.
  const [pier, array, refinery, mail, left, right, dock] = hubs.map(([x, z, r, y], i) =>
    borough(root, x, y, z, r, i === 0 || i === 3 ? 3 : 2, i === 0 ? M.steel : i % 2 ? slate : M.hull),
  );
  mast(pier, 0, 0, 0, 1.308);
  mast(mail, 0, 0, 0, 1.072);
  mast(right, 0, 0, 0, 0.669);
  mast(left, 0.23, 0, 0.035, 0.48);
  for (const [x, z, r, y] of hubs) {
    const under = g(root, [x, y - 1.087, z], [P, 0, 0]);
    hex(under, M.dark, 0.172, r * 0.63, 0.378, r * 0.508);
    hex(under, M.steel, 0.433, r * 0.538, 0.196, r * 0.499);
    if (r > 2) mast(under, 0, 0.508, 0, r * 0.362);
    for (const j of [-1, 1])
      if (r > 2.1)
        mast(root, x + j * r * 0.681, y + (r === 2.84 || r === 2.39 ? 0.788 : 0.648), z, j > 0 ? 0.339 : 0.273);
  }
  plate(refinery, M.hull, 0, -0.011, 0, 3.468, 0.148, 1.429);
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 2; j++) vessel(refinery, (i - 2) * 0.678, 0.061, j * 0.676 - 0.33, j ? 0.991 : 1.087);
  for (let s of signs) {
    slim(refinery, M.steel, 0, 0.069, s * 0.767, 3.58, 0.054, 0.117);
    for (let j = 0; j < 6; j++) slim(refinery, M.amber, (j - 2.5) * 0.642, 0.102, s * 0.767, 0.111, 0.017, 0.044);
  }
  for (let i = 0; i < 4; i++) vessel(mail, (i - 1.5) * 0.59, 0.002, 0.89, 0.82);
  // The parallax survey head uses seven separately framed hex reflectors.
  let heads = 0;
  function receiver(p, x, z, s) {
    const base = g(p, [x, 0, z]);
    base.scale.setScalar(s);
    post(base, M.hull, 0.098, 0.652, 0.224, 12, 0.494);
    post(base, M.steel, 0.338, 0.357, 0.369, 12, 0.29);
    post(base, bronze, 0.61, 0.386, 0.182);
    const head = joint(base, 'SurveyHead' + heads++, [0, 0.734, 0]);
    post(head, M.dark, 0.107, 0.466, 0.227);
    post(head, cool, 0.232, 0.414, 0.054);
    slim(head, M.hull, 0, 0.924, 0, 0.39, 1.421, 0.386);
    const grid = g(head, [0, 1.601, -0.146], [0.268, 0, 0]);
    for (let i = 0; i < 7; i++) {
      const a = i * step,
        r = i === 6 ? 0 : 0.947,
        cx = r * sin(a),
        cy = r * cos(a);
      if (r) beam(grid, M.steel, [0, 0, 0.145], [cx, cy, 0.117], 0.087);
      const d = g(grid, [cx, cy, 0], [H, 0, 0]);
      hex(d, M.alloy, 0, 0.524, 0.139);
      hex(d, M.optic, -0.079, 0.468, 0.024);
      hex(d, slate, -0.094, 0.387, 0.011);
      hex(d, M.dark, 0.101, 0.44, 0.072, 0.213);
      if (!r) hex(d, M.mint, -0.11, 0.19, 0.028);
      else for (let j = 0; j < 4; j++) slim(d, M.steel, (j - 1.5) * 0.162, -0.103, 0, 0.017, 0.011, 0.632);
    }
  }
  receiver(array, 0, 0, 0.863);
  receiver(core, 0.756, -1.102, 0.637);
  // Underslung carousel with a moving six-arm indexing yoke.
  hex(root, M.black, -0.813, 2.369, 0.59);
  post(root, M.hull, -1.748, 1.57, 1.397);
  const index = joint(root, 'OreIndexer', [0, -2.592, 0]);
  post(index, M.black, 0, 2.106, 0.399, 24);
  post(index, M.steel, -0.213, 2.104, 0.094, 24);
  radial(index, 6, (b) => {
    plate(b, M.hull, 0, 0, 2.136, 0.862, 0.598, 1.046);
    plate(b, pewter, 0, 0, 2.62, 0.653, 0.456, 0.261);
    box(b, M.emerald, [0, -0.041, 2.753], [0.422, 0.109, 0.022]);
  });
  hex(root, M.hull, -3.052, 1.44, 0.44, 1.687);
  mast(g(root, [0, -3.256, 0], [P, 0, 0]), 0, 0, 0, 0.788);
  function berth(x, y, z, len, width) {
    const a = g(root, [x, y, z]);
    a.scale.set(width, width, 1);
    plate(a, M.hull, 0, 0, len / 2, 1, 0.725, len);
    plate(a, M.dark, 0, 0, 0.078, 1.137, 0.854, 0.464);
    plate(a, M.steel, 0, 0, -0.14, 0.923, 0.679, 0.144);
    plate(a, M.black, 0, 0, -0.22, 0.79, 0.545, 0.066);
    slim(a, M.amber, 0, 0.149, -0.262, 0.429, 0.066, 0.034);
    plate(a, slate, 0, -0.073, -0.262, 0.495, 0.231, 0.072);
    mark(a, x > 2 ? '08' : x > 0 ? '06' : x > -2 ? '05' : '03', [0, -0.078, -0.302], 0.23, 0.122, [0, P, 0]);
    for (let s of signs) {
      slim(a, M.dark, s * 0.393, 0.391, len * 0.508, 0.117, 0.059, len * 0.912);
      slim(a, bronze, s * 0.391, 0.429, len * 0.508, 0.031, 0.026, len * 0.88);
    }
    for (let j = 0; j < 4; j++) {
      const zz = ((j + 0.5) * len) / 4 + 0.22;
      plate(a, j !== 1 ? slate : pewter, 0, 0.02, zz, 1.053, 0.776, len / 4 - 0.05);
      slim(a, M.dark, 0, 0.42, zz, 0.552, 0.041, len * 0.177);
      slim(a, M.steel, 0, 0.453, zz, 0.421, 0.037, len * 0.173);
      if (j % 2) vents(a, 0, 0.474, zz, 0.343, len * 0.118);
      else for (let k = 0; k < 3; k++) slim(a, M.hull, 0, 0.479, zz + len * 0.034 * (k - 1), 0.198, 0.016, 0.025);
      for (let s of signs) {
        slim(a, M.dark, s * 0.525, 0.047, zz, 0.038, 0.25, len * 0.149);
        slim(a, j % 2 ? M.mint : M.light, s * 0.546, 0.097, zz, 0.022, 0.041, len * 0.107);
        slim(a, slate, s * 0.547, -0.017, zz, 0.025, 0.096, len * 0.127);
        slim(a, warning, s * 0.377, 0.449, zz, 0.096, 0.021, 0.063);
      }
    }
    for (let s of signs) post(g(a, [s * 0.343, 0.04, -0.289], [H, 0, 0]), M.hull, 0, 0.077, 0.305, 8);
  }
  for (let s of signs) {
    berth(4.62 + s * 0.732, -0.12, -7.245, 3.07, 1.12);
    berth(0.09 + s * 0.962, -0.591, -8.652, 3.138, 0.646);
    berth(-9.41 + s * 0.489, -0.544, -3.935, 3.694, 0.734);
  }
  // Front docking collar, glazed terminal and outbound route.
  mast(dock, 0, 0, 0, 0.439);
  plate(root, M.dark, 0.09, -0.565, -6.342, 1.384, 0.99, 0.443);
  plate(root, M.steel, 0.09, -0.565, -6.581, 1.14, 0.824, 0.066);
  plate(root, M.black, 0.09, -0.565, -6.634, 1.056, 0.74, 0.073);
  slim(root, M.mint, 0.09, -0.266, -6.683, 0.772, 0.038, 0.017);
  const boat = joint(root, 'PilotLaunch', [0.09, -0.566, -7.52]);
  tender(boat).scale.setScalar(0.81);
  plate(root, M.dark, 4.62, 0.016, -4.962, 0.822, 0.76, 0.174);
  for (let i = 0; i < 4; i++) {
    let x = (i - 1.5) * 0.65;
    vessel(left, x, 0, 0.597, 0.438);
  }
  badge(root, [4.62, 0.016, -5.056], 0.548, [0, P, 0]);
  return root;
}

// A mitred six-sided ring. r is the distance from the axis to a face.
function race(p, m, r, w, d, z = 0, b = 0.025) {
  function path(r) {
    return Array.from({ length: 6 }, (_, i) => new T.Vector2((r / ap) * cos(i * step), (r / ap) * sin(i * step)));
  }
  const shape = new T.Shape(path(r + w * 0.5));
  shape.holes.push(new T.Path(path(r - w * 0.5).reverse()));
  const bevel = p.far ? 0 : Math.min(b, d * 0.23, w * 0.24);
  const geo = new T.ExtrudeGeometry(shape, {
    depth: d - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    steps: 1,
  });
  geo.translate(0, 0, -d * 0.5 + bevel);
  return mesh(p, geo, m, [0, 0, z]);
}
// Premultiply the optical falloff into the radial bands for additive blending.
function field(p, n, layers, z = 0, gain = 1) {
  const v = [],
    c = [],
    ix = [];
  layers.forEach(([r, color, a], k) => {
    const tint = new T.Color(color);
    for (let i = 0; i < n; i++) {
      v.push(r * cos((tau * i) / n), r * sin((tau * i) / n), 0);
      const alpha = a * gain;
      c.push(tint.r * alpha, tint.g * alpha, tint.b * alpha);
      const j = i + k * n,
        h = ((i + 1) % n) + k * n;
      if (k) ix.push(j - n, j, h, h, h - n, j - n);
    }
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  geo.setIndex(ix);
  geo.computeVertexNormals();

  return mesh(p, geo, opticalField, [0, 0, z]);
}
function gate(far) {
  const root = group();
  root.far = far;
  const base = g(root, [0, -5.577, 0]);
  race(root, M.dark, 4.412, 1.88, 3.51);
  race(root, M.hull, 5.167, 0.523, 2.56);
  for (let s of signs) {
    // Recessed survey ribs. Each portal is usable from either direction.
    const f = g(root, null, [0, s === 1 ? 0 : P, 0]);
    race(f, M.steel, 4.831, 0.982, 0.428, 1.775);
    race(f, M.alloy, 4.949, 0.681, 0.168, 2.016);
    race(f, M.dark, 4.493, 0.171, 0.295, 2.084);
    race(f, pewter, 4.311, 0.104, 0.189, 2.229);
    race(f, M.green, 4.136, 0.24, 0.285, 1.815);
    race(f, M.dark, 3.924, 0.138, 0.305, 1.97);
    race(f, bronze, 3.675, 0.041, 0.14, 1.837, 0.009);
    for (let k = 0; k < 3; k++) {
      const z = 0.279 + k * 0.566;
      race(f, k === 2 ? M.steel : M.hull, 3.502, 0.297, 0.322, z);
      race(f, k % 2 ? bronze : slate, 3.318, 0.154, 0.101, z + 0.081, 0.015);
      race(f, k === 2 ? M.mint : cool, 3.372, 0.059, 0.062, z - 0.065, 0.009);
      wheel(f, 6, (a, j) => {
        for (let x of [-1.412, -0.446, 0.446, 1.412]) {
          slim(a, M.black, x, 3.287, z - 0.066, 0.777, 0.117, 0.256);
          slim(a, k % 2 ? cool : M.mint, x, 3.222, z - 0.068, 0.418, 0.023, 0.051);
        }
      });
    }
    wheel(f, 6, (a, j) => {
      for (let k = -2; k <= 2; k++) {
        const x = k * 1.055;
        plate(
          a,
          Math.abs(k) === 2 ? pewter : k === 0 ? M.white : M.alloy,
          x,
          4.939,
          2.126,
          1.033,
          0.581,
          0.114,
          0.09,
        );
        for (let e of signs) {
          slim(a, M.dark, x + e * 0.491, 4.928, 2.188, 0.013, 0.403, 0.017);
          slim(a, M.steel, x + e * 0.433, 5.094, 2.195, 0.044, 0.083, 0.018);
        }
        slim(a, M.black, x, 4.714, 2.189, 0.727, 0.026, 0.018);
        if (k % 2) slim(a, bronze, x + 0.149, 4.739, 2.199, 0.199, 0.038, 0.016);
        if (k) {
          slim(a, M.steel, x, 5.087, 2.188, 0.637, 0.021, 0.016);
          slim(a, slate, x - 0.211, 4.849, 2.195, 0.151, 0.092, 0.025);
          slim(a, M.black, x - 0.205, 4.851, 2.212, 0.083, 0.046, 0.014);
          for (let l = 0; l < 5; l++) slim(a, M.hull, x + 0.105 + l * 0.046, 4.88, 2.186, 0.021, 0.121, 0.014);
          if (!(k % 2)) mark(a, '06', [x - 0.052, 4.983, 2.207], 0.147, 0.088);
        }
        plate(a, M.black, k * 0.908, 4.018, 1.976, 0.869, 0.433, 0.33);
        plate(a, k === 0 ? slate : pewter, k * 0.908, 4.073, 2.144, 0.845, 0.276, 0.108, 0.11);
        slim(a, M.steel, k * 0.908, 4.046, 2.212, 0.608, 0.051, 0.032);
        for (let i = 0; i < 3; i++)
          slim(a, k % 2 ? M.light : M.mint, k * 0.908 + (i - 1) * 0.163, 3.906, 2.151, 0.125, 0.053, 0.028);
      }
      for (let e of signs) {
        plate(a, M.dark, e * 1.916, 3.733, 1.824, 0.356, 0.382, 0.534, 0.195);
        plate(a, M.steel, e * 1.911, 3.77, 2.035, 0.262, 0.226, 0.223);
        slim(a, M.emerald, e * 1.916, 3.674, 2.143, 0.121, 0.043, 0.055);
        for (let k = 0; k < 5; k++) slim(a, M.black, e * (0.191 + k * 0.379), 5.287, 1.855, 0.268, 0.067, 0.254);
      }
      if (j === 0 || j === 3) {
        plate(a, M.green, 0, 4.941, 2.199, 0.896, 0.563, 0.087);
        badge(a, [0, 4.943, 2.251], 0.4, [0, 0, j === 0 ? 0 : P]);
      }
      // Structural web between the two faces of the prism.
      for (let k = -2; k <= 2; k++) {
        plate(a, M.hull, k * 0.973, 5.369, 0.884, 0.946, 0.268, 1.703);
        slim(a, slate, k * 0.973, 5.508, 0.877, 0.792, 0.051, 1.081);
        vents(a, k * 0.973, 5.542, 0.856, 0.593, 1.01, 7);
      }
    });
    wheel(
      f,
      6,
      (b) => {
        plate(b, M.hull, 0, 5.779, 1.172, 0.872, 0.805, 1.278);
        plate(b, pewter, 0, 5.958, 1.72, 0.688, 0.442, 0.372);
        strip(b, 4, 0.461, 5.936, 1.912, 0.043, offices);
      },
      P / 6,
    );
    // Arrival plaza, stepped endcaps, guide paths and inspection kiosks.
    const court = g(base, null, [0, s === 1 ? 0 : P, 0]);
    for (let j = 0; j < 11; j++) {
      const x = (j - 5) * 1.627;
      const z = 3.549 - (j === 0 || j === 10 ? 0.55 : 0);
      plate(court, j % 3 ? slate : M.hull, x, -0.027, z / 2, 1.59, 0.326, z - 0.035);
      slim(court, M.dark, x, -0.035, z - 0.027, 1.27, 0.211, 0.122);
      strip(court, 8, 1.124, -0.046, z + 0.04, 0.041, offices, j);
      for (let e of signs) {
        slim(court, M.dark, x + e * 0.679, 0.143, z * 0.493, 0.041, 0.023, z * 0.97);
        slim(court, M.steel, x + e * 0.608, 0.153, z * 0.493, 0.055, 0.017, z * 0.968);
        for (let k = 0; k < 4; k++)
          slim(court, bronze, x + e * 0.69, 0.161, z * (k + 0.68) * 0.235, 0.144, 0.014, 0.048);
        slim(court, pewter, x + e * 0.562, -0.016, z + 0.052, 0.095, 0.274, 0.084);
      }
      if (Math.abs(x) > 3.7) {
        for (let i = 0; i < 2; i++)
          slim(court, j % 2 ? M.steel : M.hull, x, 0.149, 1.15 + i * 0.863, 1.158, 0.037, 0.794);
        vents(court, x, 0.173, 1.132, 0.923, 0.56, 5);
      } else {
        for (let k = 0; k < 6; k++) {
          slim(court, M.dark, x, 0.137, 0.279 + k * 0.568, 1.241, 0.017, 0.032);
          for (let e of signs) slim(court, M.steel, x + e * 0.424, 0.157, 0.202 + k * 0.568, 0.238, 0.019, 0.041);
        }
        slim(court, M.dark, x, 0.158, 1.742, 0.218, 0.051, 3.452);
        for (let k = 0; k < 8; k++)
          slim(court, k % 3 ? cool : M.mint, x, 0.191, 0.257 + k * 0.443, 0.055, 0.021, 0.297);
      }
    }
    for (let e of signs) {
      const r = g(court, [e * 6.26, 0, 0]);
      if (s === 1) {
        plate(r, M.hull, 0, 0.615, 0, 2.36, 1.125, 4.221);
        plate(r, M.steel, 0.043, 1.21, 0.152, 1.631, 0.21, 3.637);
        const kiosk = borough(r, e * 0.182, 1.43, 0.013, 1.016, 1);
        mast(kiosk, 0, 0, 0, 0.598);
      }
      // Additional outboard guide piers.
      plate(r, M.hull, e * 1.338, -0.155, 3.718, 1.044, 0.524, 1.553);
      slim(r, M.steel, e * 1.338, 0.124, 3.62, 0.767, 0.072, 1.592);
      mast(r, e * 1.338, 0.164, 3.735, 0.634);
      mast(r, -e * 2.319, 0.137, 2.919, 0.474);
      plate(r, M.hull, -e * 2.984, -0.157, 3.706, 1.201, 0.52, 1.655);
      slim(r, M.alloy, -e * 2.984, 0.127, 3.627, 0.884, 0.063, 1.744);
      slim(r, M.dark, -e * 2.984, 0.167, 3.59, 0.463, 0.043, 1.519);
      for (let j = 0; j < 5; j++) slim(r, M.mint, -e * 2.984, 0.196, 3.117 + j * 0.253, 0.092, 0.027, 0.16);
      for (let j = 0; j < 4; j++) {
        slim(r, M.hull, e * 1.563, -0.099, 1.104 + j * 0.355, 0.86, 0.238, 0.276);
      }
      plate(r, M.steel, 0, 0.678, 2.158, 2.147, 0.801, 0.155);
      plate(r, M.black, 0, 0.71, 2.239, 1.792, 0.518, 0.124);
      for (let j = 0; j < 3; j++) strip(r, 11, 1.576, 0.578 + 0.132 * j, 2.306, 0.071, j % 2 ? cool : offices, j);
      plate(r, M.hull, 0, 0.349, 2.209, 1.937, 0.161, 0.395);
      for (let j = 0; j < 5; j++) {
        slim(r, M.steel, (j - 2) * 0.323, 0.347, 2.422, 0.237, 0.087, 0.054);
        slim(r, M.black, (j - 2) * 0.323, 0.347, 2.455, 0.181, 0.052, 0.019);
      }
      for (let j of signs) {
        slim(r, M.hull, j * 0.736, 0.795, 2.313, 0.054, 0.568, 0.104);
        slim(r, M.amber, j * 0.979, 0.927, 2.237, 0.053, 0.061, 0.019);
        const apron = g(r, [j * 0.516, 0.137, 2.916]);
        slim(apron, slate, 0, 0.023, 0, 0.936, 0.062, 0.832);
        vents(apron, 0, 0.054, 0, 0.658, 0.52, 6);
      }
    }
  }
  // Heavy counterweights hanging at each side, clear of the central opening.
  for (let s of signs) {
    let yoke = g(root, [s * 6.128, 0, 0]);
    plate(yoke, M.dark, 0, -0.512, 0, 1.172, 4.307, 2.876, 0.353);
    for (let i = 0; i < 3; i++) {
      const y = (i - 1) * 1.425;
      plate(yoke, i % 2 ? M.steel : M.hull, s * 0.106, y, 0, 1.363, 1.365, 3.583, 0.286);
      for (let j = -2; j <= 2; j++) {
        const b = g(yoke, [s * 0.793, y, j * 0.629], [0, s * H, 0]);
        plate(b, slate, 0, 0, 0, 0.587, 0.761, 0.126);
        slim(b, M.black, 0, 0, 0.066, 0.463, 0.577, 0.037);
        for (let k = 0; k < 7; k++)
          slim(b, k === 1 && j % 2 ? bronze : M.steel, 0, (k - 3) * 0.073, 0.097, 0.39, 0.043, 0.055);
        if (i === 2) vents(yoke, s * 0.097, y + 0.688, j * 0.632, 0.422, 0.494, 4);
      }
      for (let e of signs) {
        const a = g(yoke, [s * 0.106, y, 0], [0, e > 0 ? 0 : P, 0]);
        plate(a, M.alloy, 0, 0, 1.855, 1.163, 1.216, 0.181, 0.187);
        plate(a, M.hull, 0, 0, 1.969, 0.912, 0.738, 0.117);
        slim(a, M.black, 0, 0, 2.039, 0.643, 0.417, 0.028);
        for (let j = 0; j < 3; j++) strip(a, 5, 0.562, j * 0.111 - 0.109, 2.054, 0.054, offices, i + j);
        slim(a, warning, 0.028, 0.493, 1.947, 0.531, 0.055, 0.019);
      }
    }
    mast(yoke, 0, 2.095, 0, 0.494);
    const a = g(root, [s * 3, 4.812, 0]);
    plate(a, M.hull, 0, 0.22, 0, 0.752, 0.826, 1.635);
    mast(a, 0, 0.624, 0.028, 0.617);
    rod(a, s * 0.253, 0.629, -0.548, 1.247, 0.642);
  }
  plate(base, M.hull, 0, -0.397, 0, 16.08, 0.566, 6.371);
  plate(base, M.dark, 0, -0.751, 0, 10.875, 0.412, 4.82);
  for (let i = -3; i <= 3; i++) {
    plate(base, pewter, i * 2.319, -0.449, 0, 0.392, 0.515, 6.727);
    slim(base, M.black, i * 2.319, -0.467, 0, 0.211, 0.312, 6.84);
  }
  // Both faces and the flight halo blend additively. Leave headroom for
  // the animated bands and jump charge, with traffic visible on approach.
  field(
    root,
    6,
    [
      [0.0001, 0xffffff, 1],
      [0.665, 0xffffff, 0.995],
      [1.46, 0xaaffc9, 0.97],
      [2.21, 0x43c189, 0.844],
      [3.04, 0x147959, 0.747],
      [4.06, 0x042722, 0.65],
    ],
    0,
    0.138,
  );
  for (let s of signs) {
    const a = g(root, null, [0, s > 0 ? 0 : P, 0]);
    for (let i = 0; i < 4; i++) {
      const wave = joint(a, 'Refraction' + (s > 0 ? 'A' : 'B') + i);
      race(wave, { ...opticalField, color: i % 2 ? M.mint.color : cool.color }, 2.73, 0.033, 0.022, 0, 0.003);
      wheel(wave, 6, (b) => {
        slim(b, { ...opticalField, color: offices.color }, 0, 2.696, 0.003, 0.578, 0.03, 0.032);
        for (let e of signs)
          slim(b, { ...opticalField, color: cool.color }, e * 1.285, 2.679, 0.003, 0.375, 0.079, 0.03);
      });
    }
    field(
      a,
      48,
      [
        [0.001, 0xffffff, 1],
        [0.453, 0xffffff, 0.96],
        [0.833, 0xf4ffd3, 0.714],
        [1.583, 0xc1ffd9, 0.291],
        [3.203, 0x83efb5, 0],
      ],
      0.87,
      0.039,
    );
  }
  return root;
}

// The same alloy and spandrels as the city, now split across one of the
// carrier's ore cells. All the sheared ends point back toward the break.
const scorched = 0x473730;
const rust = 0x935937;
function stone(p, m, pos, dims, seed = 1, detail = 1) {
  const geo = new T.IcosahedronGeometry(1, p.far ? 0 : detail);
  const at = geo.getAttribute('position');
  for (let j = 0; j < at.count; j++) {
    const x = at.getX(j),
      y = at.getY(j),
      z = at.getZ(j);
    const r = 1 + 0.105 * cos(x * 8 + y + seed) * sin(y * 8 + seed + z) + 0.153 * sin(z * 7 + x * 2 + seed * 4);
    at.setXYZ(j, x * r, y * r, z * r);
  }
  geo.computeVertexNormals();
  let obj = mesh(p, geo, m, pos);
  obj.scale.fromArray(dims);
  return obj;
}
function wreck(far) {
  const root = group();
  root.far = far;
  const random = rand(6554);
  const chips = rand(4322);
  function wear(p, width, height, density) {
    if (p.far) return;
    // Shallow streaks oriented away from the blast zone, clustered at the edges.
    for (let i = 0; i < density; i++) {
      const x = (chips() - 0.5) * width * 0.89,
        y = (i % 2 ? 1 : -1) * height * (0.449 - chips() ** 3 * 0.444);
      const length = width * (0.016 + 0.089 * chips() ** 3),
        stripe = height * (0.007 + chips() * 0.026);
      slim(p, i % 6 ? scorched : M.alloy, x, y, 0.002 + chips() * 0.004, length, stripe, 0.005, [
        0,
        0,
        0.233 * (chips() - 0.5),
      ]);
    }
  }
  for (let s of signs) {
    const p = g(root, [s * 1.438, -s * 0.54, s * 0.312], [0, 0, s < 0 ? -0.137 : 0.109]);
    const body = g(p, null, [0, H * s + 0.184 * s, -s * 0.137]);
    const bow = s === 1;
    loft(body, M.dark, [
      [0, 2.487, 2.362],
      [0.543, 2.726, 2.576],
      [2.97, 2.735, 2.574],
      [3.846, 2.442, 2.293],
    ]);
    // Shattered transverse bulkhead, three interrupted concentric couplings.
    for (let i = 0; i < 3; i++) {
      race(body, [M.steel, scorched, M.hull][i], 1.024 - i * 0.231, 0.12, 0.238, -0.084 - i * 0.049);
    }
    cyl(body, M.black, [0, 0, -0.063], 0.534, 0.181, 'z', 10);
    ring(body, M.brass, [0, 0, -0.164], 0.359, 0.047, 'z', 3.95);
    for (let j = 0; j < 6; j++) {
      const arc = g(body, null, [0, 0, (j * P) / 3 + 0.13]);
      for (let i = 0; i < (far ? 1 : 3); i++) {
        const x = i * 0.061 - 0.1,
          y = 0.856 - i * 0.089,
          len = 0.346 + chips() * 0.738;
        const a = [x, y, 0],
          b = [x + 0.21, y - 0.148, -len * 0.475],
          c = [x + 0.31 * chips(), y - 0.319, -len];
        beam(arc, scorched, a, b, 0.033);
        beam(arc, i ? M.black : rust, b, c, 0.03);
        if (!i) ball(arc, M.amber, c, 0.034);
      }
    }
    wheel(body, 12, (a, j) => {
      const len = 0.149 + random() * 0.722;
      plate(a, j % 2 ? M.dark : pewter, 0, 1.068, -len * 0.28, 0.139, 0.141, len, 0.087, [
        random() * 0.331,
        random() * 0.485,
        0,
      ]);
      slim(a, j % 2 ? scorched : slate, 0.131, 0.753, -len * 0.506, 0.12, 0.065, len * 1.097, [
        random() * 0.701,
        random() * 0.592,
        0,
      ]);
      if (!(j % 4)) beam(a, M.brass, [-0.24, 0.573, 0], [0.131, 0.671, -len * 0.803], 0.027);
      for (let i = 0; i < 2; i++) slim(a, i ? M.black : scorched, i * 0.126, 0.814, -0.253, 0.102, 0.086, 0.077);
    });
    // Torn plates lift clear of the hull's skin.
    wheel(body, 4, (a, j) => {
      for (let k = 0; k < 3; k++) {
        const shape = new T.Shape();
        shape.moveTo(-0.259, 0.99);
        shape.lineTo(-0.259, random() * 0.573 - 0.306);
        shape.lineTo(-0.131, -random() * 0.582);
        shape.lineTo(0.088, 0.113);
        shape.lineTo(0.145, -random() * 0.57);
        shape.lineTo(0.259, random() * 0.37);
        shape.lineTo(0.259, 0.99);
        shape.closePath();
        const panel = new T.ExtrudeGeometry(shape, { depth: 0.058, bevelEnabled: false });
        const tilt = 0.139 + random() * 0.466;
        mesh(
          a,
          panel,
          [M.hull, slate, pewter, scorched][(j + k) % 4],
          [(k - 1) * 0.527, 1.34 + sin(tilt), 0],
          [H + tilt, 0, 0],
        );
      }
    });
    // Longitudinal modules, some still attached to the ship's outer rails.
    for (let i = 0; i < 4; i++) {
      plate(body, i === 2 ? M.steel : M.hull, 0, 0, 0.91 + i * 0.915, 2.92, 2.723, 0.166, 0.215);
      if (i === 3) break;
      plate(body, [M.hull, slate, M.green][i], 0, 0, 1.373 + i * 0.915, 2.787, 2.611, 0.692, 0.21);
      for (let e of signs) {
        slim(body, M.black, 0.569 * e, 1.319, 1.369 + i * 0.915, 0.287, 0.053, 0.566);
        slim(body, i === 1 ? cool : pewter, 0.576 * e, 1.351, 1.369 + i * 0.915, 0.121, 0.026, 0.439);
      }
    }
    for (let e of signs) {
      const tank = g(body, [e * 1.634, -0.298, e === s ? 2.012 : 1.436], [0, 0.084 * e, 0.136]);
      plate(tank, M.hull, 0, 0.019, 0.043, 1.056, 1.168, 2.657);
      const shell = g(tank, [e * 0.257, 0.068, 0.059], [H, 0, 0]);
      post(shell, M.black, 0, 0.603, 2.883, 8);
      for (let i = 0; i < 4; i++) {
        post(shell, [pewter, slate, pewter, M.hull][i], i * 0.652 - 0.979, 0.663, 0.584, 8);
        post(shell, M.dark, i * 0.652 - 0.708, 0.689, 0.095, 8);
      }
      post(shell, M.steel, 1.356, 0.622, 0.251, 8, 0.443);
      post(shell, M.black, 1.495, 0.398, 0.053, 8);
      post(shell, scorched, 1.514, 0.315, 0.074, 8, 0.197);
      post(shell, M.dark, 1.545, 0.143, 0.045, 8);
      radial(
        shell,
        8,
        (b) => {
          slim(b, bronze, 0, 1.53, 0.324, 0.054, 0.051, 0.063);
          slim(b, M.black, 0, 1.018, 0.609, 0.056, 0.241, 0.034);
          for (let j = 0; j < 3; j++) {
            const z = g(b, [0, 0.652 * (j - 1) - 0.326, 0.614], [0, 0, H]);
            wear(z, 0.526, 0.422, 8);
          }
        },
        P / 8,
      );
      post(shell, M.dark, -1.434, 0.547, 0.094, 8);
      post(shell, bronze, -1.506, 0.349, 0.098, 8);
      post(shell, M.black, -1.56, 0.267, 0.058, 8);
      radial(
        shell,
        4,
        (a) => {
          slim(a, M.hull, 0, 0.014, 0.657, 0.084, 2.47, 0.082);
          slim(a, warning, 0, 0.963, 0.701, 0.085, 0.262, 0.022);
        },
        P / 8,
      );
      let panel = g(body, [e * 1.041, 0.786, 2.433], [0.012, 0.014, -e * 0.282]);
      plate(panel, M.black, 0, 0.088, 0, 0.842, 0.931, 1.964);
      plate(panel, M.hull, 0.158 * e, 0.114, 0, 0.657, 0.887, 1.753);
      strip(g(panel, [e * 0.486, 0.114, 0], [0, e * H, 0]), 8, 1.47, 0.104, 0.021, 0.049, bow ? cool : offices);
      slim(panel, M.steel, 0.371 * e, 0.624, 0, 0.082, 0.063, 1.687);
      const pod = g(panel, [0.487 * e, 0.091, 0], [0, e * H, 0]);
      slim(pod, M.black, 0, 0.251, 0.014, 1.442, 0.041, 0.036);
      slim(pod, M.steel, 0, -0.138, 0.015, 1.533, 0.026, 0.02);
      wear(pod, 1.581, 0.712, 37);
      for (let j = 0; j < 3; j++) {
        slim(pod, slate, 0.593 * (j - 1), -0.226, 0.023, 0.386, 0.096, 0.047);
        slim(pod, M.black, 0.594 * (j - 1), -0.226, 0.047, 0.282, 0.041, 0.024);
        slim(pod, bronze, 0.594 * (j - 1) + 0.092, -0.227, 0.061, 0.073, 0.036, 0.016);
      }
    }
    const fin = g(body, [-0.354, 1.206, 2], [0.224, -0.247, s * 0.393]);
    plate(fin, M.black, 0, 0.18, 0, 0.37, 0.541, 1.339);
    plate(fin, slate, 0, 0.716, 0, 0.232, 1.135, 1.019);
    for (let e of signs) {
      const edge = g(fin, [e * 0.116, 0.557, 0], [0, e * H, 0]);
      for (let i = 0; i < 3; i++) {
        slim(edge, M.dark, 0, -0.111 + i * 0.101, 0, 0.882, 0.083, 0.052);
        slim(edge, M.steel, 0, -0.111 + i * 0.101, 0.028, 0.616, 0.041, 0.027);
      }
      wear(edge, 0.972, 0.67, 22);
    }
    for (let j = 0; j < 3; j++) {
      slim(fin, M.steel, 0, 0.974, 0.34 * (j - 1), 0.295, 0.625, 0.052);
      slim(fin, scorched, 0, 1.341, 0.34 * (j - 1), 0.162, 0.29 + random() * 0.634, 0.045, [
        random() * 0.617,
        0,
        0.1,
      ]);
    }
    if (bow) {
      loft(body, M.hull, [
        [3.652, 2.81, 2.636],
        [4.512, 2.756, 2.368],
        [5.308, 2.448, 1.46, 0.306],
      ]);
      plate(body, pewter, 0, 0.321, 5.277, 2.46, 1.437, 0.215);
      plate(body, M.dark, 0, 0.433, 5.402, 2.124, 0.909, 0.213);
      plate(body, M.optic, 0, 0.435, 5.514, 1.894, 0.578, 0.084);
      for (let j = 0; j < 4; j++) {
        slim(body, j % 2 ? M.black : cool, (j - 1.5) * 0.432, 0.474, 5.559, 0.391, 0.244, 0.016);
        slim(body, M.steel, (j - 1.5) * 0.432, 0.211, 5.569, 0.388, 0.072, 0.058);
      }
      plate(body, M.green, 0, 1.223, 3.988, 1.557, 0.369, 1.142);
      vents(body, 0, 1.417, 3.979, 1.082, 0.821, 7);
      for (let j of signs) plate(body, M.steel, j * 1.239, 0.053, 4.387, 0.381, 1.24, 1.259);
      for (let j of signs) {
        const face = g(body, [1.4295 * j, 0.053, 4.387], [0, j * H, 0]);
        wear(face, 1.15, 1.09, 52);
        for (let e of signs) {
          slim(face, M.black, 0, e * 0.429, 0.014, 1.104, 0.027, 0.023);
          slim(face, slate, e * 0.481, -0.022, 0.014, 0.088, 0.665, 0.049);
          slim(face, bronze, e * 0.481, 0.285, 0.042, 0.085, 0.063, 0.029);
        }
        for (let i = -2; i <= 2; i++)
          slim(face, M.dark, i * 0.12, -0.231, 0.007, 0.073, 0.144, 0.027, [0, 0, -0.258]);
      }
      for (let j of signs) slim(body, slate, j * 0.851, 0.907, 5.391, 0.253, 0.097, 0.037);
      slim(body, bronze, 0, -0.218, 5.389, 1.469, 0.057, 0.029);
      wear(g(body, [0, 0.32, 5.385]), 2.243, 1.237, 73);
      mark(body, '27', [1.438, 0.169, 4.485], 0.544, 0.331, [0, H, 0]);
      mast(g(body, [0, -1.267, 2.713], [P, 0, 0]), 0, 0, 0, 0.38);
    } else {
      plate(body, M.hull, 0, 0, 3.913, 3.464, 2.921, 0.661, 0.25);
      for (let [x, y, r] of [
        [0.73, 0.346, 0.682],
        [-0.73, 0.346, 0.682],
        [0, -0.654, 0.495],
      ]) {
        const nozzle = g(body, [x, y, 4.198], [H, 0, 0]);
        nozzle.scale.setScalar(r);
        post(nozzle, M.dark, 0.563, 0.923, 1.271, 12, 1);
        post(nozzle, M.steel, 1.238, 1.011, 0.213);
        post(nozzle, bronze, 0.283, 0.996, 0.133, 12);
        post(nozzle, scorched, 0.856, 1.035, 0.043, 12);
        post(nozzle, M.black, 1.363, 0.861, 0.121);
        ring(nozzle, scorched, [0, 1.447, 0], 0.59, 0.089, 'y');
        radial(nozzle, 12, (a) => slim(a, pewter, 0, 0.699, 0.944, 0.11, 0.921, 0.146));
      }
      for (let e of signs) rod(body, e * 0.519, 1.402, 3.968, e < 0 ? 0.85 : 0.503, 0.733);
    }
  }
  // Each shard has an independent rigid motion. No material animation is needed.
  for (let i = 0; i < 41; i++) {
    const x = (random() - 0.5) * 1.667,
      y = (random() - 0.5) * 6.4,
      z = (random() - 0.5) * 6.32;
    const a = joint(root, 'LooseOre' + i, [x, y, z]);
    const r = 0.071 + 0.238 * random() ** 2;
    if (i % 3 === 0) box(a, i % 2 ? M.steel : slate, [0, 0, 0], [r * 1.51, r * 0.356, r * 2.699]);
    else stone(a, [scorched, rust, M.dark, pewter][i % 4], [0, 0, 0], [r, r * 0.91, r * 0.778], i, 0);
    a.userData.phase = random() * tau;
  }
  return root;
}

// Optical relay. Each dish has its own elevation bearing, with a separate
// azimuth bearing below the whole balance beam.
function beacon(far) {
  const root = group();
  root.far = far;
  const pedestal = borough(root, 0, -3.48, 0, 1.814, 2, slate);
  hex(root, M.black, -4.689, 1.317, 0.385, 1.415);
  hex(root, M.steel, -4.958, 1.113, 0.212, 1.258);
  hex(root, M.dark, -5.152, 0.836, 0.224, 1.062);
  hex(root, bronze, -5.296, 0.634, 0.084, 0.652);
  post(root, M.black, -5.405, 0.431, 0.167);
  for (let i = 0; i < 3; i++) {
    let a = g(root, [0, -1.857 + i * 1.247, 0]);
    hex(a, M.hull, -0.211, 0.874 - i * 0.079, 1.146, 0.818 - i * 0.079);
    hex(a, M.steel, 0.393, 0.884 - i * 0.083, 0.157, 0.818 - i * 0.069);
    hex(a, M.dark, 0.507, 0.819 - i * 0.068, 0.138);
    hex(a, i === 2 ? M.emerald : bronze, 0.537, 0.828 - i * 0.073, 0.043);
  }
  hex(root, M.black, -2.639, 0.981, 0.524);
  hex(root, M.steel, -2.428, 0.938, 0.24, 0.874);
  radial(root, 6, (a, i) => {
    const blade = g(a, [0, -0.997, 1.149], [0, H, 0]);
    loft(blade, i % 2 ? M.steel : M.alloy, [
      [-0.218, 0.369, 2.252],
      [0.162, 0.756, 3.091, 0, 0.21],
      [0.509, 0.316, 2.574, -0.197, 0.23],
    ]);
    plate(a, M.dark, 0, -1.106, 1.663, 0.251, 2.257, 0.055, 0.252);
    slim(a, i % 2 ? bronze : cool, 0, -1.16, 1.696, 0.084, 1.771, 0.016);
    plate(a, M.dark, 0, -2.319, 1.184, 0.463, 0.491, 0.872);
    for (let e of signs) {
      slim(a, M.hull, e * 0.379, -0.807, 1.26, 0.051, 2.103, 0.203);
      slim(a, M.steel, e * 0.318, -1.69, 1.144, 0.111, 0.436, 0.448);
    }
    plate(a, slate, 0, -2.817, 1.559, 0.159, 0.124, 0.651);
    rod(a, 0, -2.767, 1.745, 0.931, 0.629);
    for (let j = 0; j < 6; j++) {
      slim(a, M.black, 0, -1.971 + j * 0.322, 1.704, 0.267, 0.033, 0.053);
      slim(a, M.steel, 0, -1.959 + j * 0.322, 1.733, 0.238, 0.025, 0.016);
      for (let e of signs) slim(a, bronze, e * 0.094, -1.883 + j * 0.322, 1.706, 0.034, 0.076, 0.036);
    }
    slim(a, slate, 0, -2.315, 1.627, 0.343, 0.338, 0.026);
    slim(a, bronze, 0, -0.012, 1.654, 0.193, 0.125, 0.08);
    if (i % 2) badge(a, [0, -2.306, 1.645], 0.243);
  });
  post(root, M.black, 1.383, 0.631, 0.798);
  post(root, M.steel, 1.133, 0.83, 0.126);
  const bearing = joint(root, 'DishAzimuth', [0, 1.541, 0]);
  post(bearing, M.hull, 0, 0.784, 0.533);
  post(bearing, bronze, -0.19, 0.805, 0.061);
  slim(bearing, M.hull, 0, 0.044, 0, 5.731, 0.336, 0.453);
  for (let s of signs) {
    const b = g(bearing, [s * 2.522, 0.044, 0]);
    for (let e of signs) {
      slim(b, M.steel, -s * 0.797, e * 0.198, 0, 2.082, 0.179, 0.156);
      slim(b, M.dark, -s * 0.896, 0, e * 0.25, 1.383, 0.135, 0.144);
      slim(b, M.mint, -s * 0.757, 0, e * 0.33, 0.261, 0.044, 0.015);
    }
    for (let k = 0; k < 4; k++) slim(b, pewter, -s * (0.593 + k * 0.287), 0, 0, 0.067, 0.614, 0.699);
    plate(b, M.black, 0, 0, 0, 0.761, 0.842, 0.857, 0.25);
    const a = joint(b, 'Elevation' + (s > 0 ? 'A' : 'B'), [0, 0.031, 0]);

    cyl(a, bronze, [0, 0, 0], 0.325, 0.957, 'x', 16);
    for (let e of signs) {
      const h = g(a, [e * 0.482, 0, 0], [0, e * H, 0]);
      cyl(h, M.dark, [0, 0, 0.023], 0.284, 0.061, 'z', 16);
      cyl(h, M.steel, [0, 0, 0.061], 0.203, 0.027, 'z', 12);
      cyl(h, M.black, [0, 0, 0.084], 0.137, 0.054, 'z', 12);
      cyl(h, cool, [0, 0, 0.119], 0.072, 0.018, 'z', 12);
      wheel(h, 8, (c) => slim(c, pewter, 0, 0.237, 0.054, 0.044, 0.051, 0.034));
    }
    cyl(a, M.hull, [0, 0, 0.38], 0.344, 0.458, 'z', 12, 0.461);
    const dish = g(a, [0, 0, 0.533], [H, 0, 0]);
    // Rim ribs support a concave reflector and its three-point feed.
    const prof = [
      [0.019, 0],
      [0.29, 0.023],
      [0.682, 0.112],
      [0.926, 0.245],
      [1.189, 0.449],
      [1.195, 0.537],
      [1.103, 0.524],
      [0.911, 0.351],
      [0.674, 0.228],
      [0.306, 0.157],
      [0.019, 0.145],
    ];

    mesh(
      dish,
      new T.LatheGeometry(
        prof.map(([r, y]) => new T.Vector2(r, y)),
        far ? 10 : 24,
      ),
      M.alloy,
    );
    ring(dish, M.steel, [0, 0.519, 0], 1.181, 0.038, 'y');
    ring(dish, M.green, [0, 0.426, 0], 0.989, 0.042, 'y');
    ring(dish, M.black, [0, 0.049, 0], 0.489, 0.039, 'y');
    post(dish, M.dark, 0.166, 0.244, 0.154, 12, 0.151);
    post(dish, M.emerald, 0.253, 0.135, 0.043, 12);
    post(dish, M.dark, 0.986, 0.144, 0.258, 12, 0.114);
    post(dish, M.amber, 1.133, 0.085, 0.075, 12);
    radial(dish, far ? 6 : 12, (c, i) => {
      beam(c, M.steel, [0, 0.031, 0.291], [0, 0.092, 0.666], 0.028);
      beam(c, M.steel, [0, 0.092, 0.666], [0, 0.241, 0.953], 0.027);
      beam(c, M.steel, [0, 0.241, 0.953], [0, 0.44, 1.172], 0.022);
      if (!(i % (far ? 2 : 4))) beam(c, bronze, [0, 0.481, 1.049], [0, 0.968, 0.061], 0.028);
    });
  }
  // The crown sits above both dish envelopes.
  post(root, M.steel, 2.036, 0.796, 0.281, 12, 0.647);
  hex(root, M.hull, 2.339, 0.746, 0.37, 0.627);
  radial(root, 6, (a, i) => {
    slim(a, M.dark, 0, 2.333, 0.599, 0.497, 0.225, 0.08, [-0.257, 0, 0]);
    strip(a, 4, 0.373, 2.321, 0.652, 0.058, offices, i);
    slim(a, bronze, 0, 2.445, 0.607, 0.428, 0.043, 0.051);
    for (let s of signs) slim(a, M.steel, s * 0.258, 2.334, 0.664, 0.059, 0.291, 0.126, [-0.258, 0, 0]);
  });
  hex(root, pewter, 2.611, 0.613, 0.17, 0.876);
  hex(root, M.black, 2.727, 0.995, 0.146);
  post(root, M.green, 2.887, 1.146, 0.198, 24, 1.068);
  post(root, M.alloy, 3.038, 1.116, 0.094, 24, 1.089);
  const lamp = joint(root, 'OpticalSweep', [0, 3.616, 0]);
  post(lamp, M.emerald, 0, 0.473, 1.112, 12);
  radial(
    lamp,
    6,
    (a, i) => {
      plate(a, M.dark, 0, 0, 0.819, 0.094, 1.091, 0.117);
      plate(a, i % 2 ? M.glass : cool, 0, 0, 0.695, 0.642, 0.886, 0.053);
      for (let e of signs) slim(a, M.mint, e * 0.257, 0, 0.736, 0.041, 0.741, 0.036);
    },
    P / 6,
  );
  post(root, M.dark, 4.202, 1.036, 0.137);
  post(root, M.steel, 4.342, 1.077, 0.157, 12, 0.844);
  post(root, M.green, 4.501, 0.813, 0.216, 12, 0.556);
  mast(root, 0, 4.583, 0, 0.491);
  // A soft-edged, shallow fan rather than a cone with a hard end.
  const v = [],
    c = [],
    ix = [];
  for (let j = 0; j < 3; j++) {
    const z = [0.799, 1.276, 4.992][j];
    for (let k = 0; k < 12; k++) {
      const a = (k * tau) / 12;
      v.push(sin(a) * (0.103 + 0.13 * z), cos(a) * (0.109 + 0.057 * z), z);
      const alpha = [0.633, 0.269, 0][j];
      c.push(0.124 * alpha, alpha, 0.56 * alpha);
      const i = k + j * 12,
        h = ((k + 1) % 12) + j * 12;
      if (j) ix.push(i - 12, i, h, h, h - 12, i - 12);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  geo.setIndex(ix);
  geo.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  geo.computeVertexNormals();

  mesh(lamp, geo, opticalField, [0, 0, 0], [-0.119, 0, 0]);
  return root;
}

// A charter cut into a single black stone. Its polished faces and fine gold
// inscriptions stand in contrast to the untouched aggregate beneath the base.
function monument(far) {
  const root = group();
  root.far = far;
  const random = rand(7331);
  const basalt = 0x182526;
  const basaltRough = 0x373a37;
  const lettering = basic(0xe5c482);
  stone(root, basaltRough, [0, -3.549, 0], [2.321, 1.354, 2.436], 4, 2);
  radial(root, 21, (a, i) => {
    const r = 0.441 + random() * 0.402;
    const rock = stone(
      a,
      basaltRough,
      [0, -3.059 - r * 0.554, 1.817 + random() * 0.32],
      [r, r * (random() + 0.556), r * 0.841],
      i + 5,
    );
    rock.rotation.y = 2 * random();
    if (i % 3) stone(a, scorched, [0.142, -3.312, 2.258], [r * 0.617, r * 0.38, r * 0.618], i + 2, 0);
  });
  for (const [m, y, r, h, t] of [
    [M.dark, -3.016, 2.798, 0.328, 2.657],
    [pewter, -2.822, 2.719, 0.101, 2.687],
    [basalt, -2.595, 2.549, 0.371, 2.373],
    [bronze, -2.363, 2.371, 0.114, 2.381],
    [basalt, -2.232, 2.243, 0.176, 2.103],
    [M.steel, -2.133, 1.816, 0.072, 1.831],
    [M.dark, -1.941, 1.491, 0.359, 1.351],
  ])
    hex(root, m, y, r, h, t);
  radial(root, 6, (a, i) => {
    for (let s of signs) {
      const b = g(a, [s * 1.003, -2.574, 1.873]);
      plate(b, M.hull, 0, 0.035, 0, 0.387, 0.578, 0.593);
      slim(b, bronze, 0, 0.161, 0.309, 0.339, 0.041, 0.034);
      slim(b, cool, 0, -0.007, 0.306, 0.112, 0.113, 0.026);
    }
    const p = g(a, [0, -2.59, 2.175], [-0.366, 0, 0]);
    slim(p, M.black, 0, 0, 0, 1.473, 0.285, 0.034);
    slim(p, bronze, 0, 0.089, 0.023, 1.257, 0.012, 0.012);
    for (let j = 0; j < 15; j++)
      slim(p, lettering, (j - 7) * 0.081, -0.017, 0.027, 0.056, 0.034 + random() * 0.087, 0.011);
    const tooth = g(a, [0, -2.178, 1.124], [-0.093, 0, 0]);
    hex(tooth, M.steel, 1.125, 0.276, 2.479, 0.129);
    hex(tooth, bronze, 2.484, 0.133, 0.249, 0.021);
    slim(tooth, M.green, 0, 1.225, 0.149, 0.151, 1.857, 0.138);
    slim(tooth, M.emerald, 0, 1.31, 0.227, 0.04, 1.558, 0.029);
  });
  // A dark, tapered monolith with milled corner flutes.
  const pillar = g(root, [0, -1.826, 0], [-H, 0, 0]);
  loft(pillar, basalt, [
    [0, 1.814, 1.814, 0, 0.142],
    [0.313, 1.749, 1.749, 0, 0.151],
    [5.319, 1.192, 1.192, 0, 0.156],
    [6.595, 0.032, 0.032, 0, 0.168],
  ]);
  loft(pillar, bronze, [
    [5.348, 1.194, 1.194, 0, 0.16],
    [5.47, 1.083, 1.083, 0, 0.16],
    [6.631, 0.015, 0.015],
  ]);
  wheel(pillar, 4, (a, j) => {
    const face = g(a, [0, 0.735, 2.908], [0.0556, 0, 0]);
    for (let s of signs) {
      slim(face, M.steel, s * 0.516, 0.013, -0.391, 0.077, 0.062, 4.304, [0, -s * 0.031, 0]);
      slim(face, bronze, s * 0.353, 0.018, -0.456, 0.034, 0.052, 3.765);
    }
    slim(face, M.green, 0, 0.012, 1.982, 0.591, 0.027, 0.711);
    badge(face, [0, 0.035, 1.991], 0.447, [-H, 0, 0]);
    slim(face, M.steel, 0, 0.026, 1.408, 0.648, 0.024, 0.033);
    for (let k = 0; k < 4; k++) {
      const left = -0.248 - k * 0.013;
      for (let line = 0; line < 7; line++) {
        const d = 1.141 - k * 0.856 - line * 0.079;
        let x = left;
        while (x < 0.139) {
          let width = 0.035 + random() * 0.124;
          slim(face, lettering, x + width / 2, 0.014, d, width, 0.014, 0.017);
          x += width + 0.022;
        }
      }
      slim(face, k % 2 ? bronze : cool, 0, 0.016, 1.292 - k * 0.856, 0.185, 0.016, 0.029);
    }
  });
  const ringBase = joint(root, 'Meridian', [0, 0.813, 0]);
  const arc = g(ringBase, null, [0.633, 0, 0]);
  ring(arc, bronze, [0, 0, 0], 3.235, 0.078, 'y');
  ring(arc, lettering, [0, 0, 0], 3.473, 0.039, 'y');
  radial(arc, 96, (b, i) => {
    slim(b, i % 4 ? bronze : lettering, 0, 0.014, 3.363, i % 4 ? 0.015 : 0.049, 0.055, i % 4 ? 0.149 : 0.334);
  });
  radial(arc, 3, (b, i) => {
    plate(b, M.hull, 0, 0, 3.379, 0.392, 0.314, 0.741, 0.206);
    slim(b, M.alloy, 0, 0, 3.757, 0.322, 0.123, 0.044);
    const sight = g(b, [0, 0.009, 3.492]);
    post(sight, bronze, 0, 0.129, 1.207, 8);
    for (let s of signs) {
      let q = g(sight, [0, 0.598 * s, 0], [s === 1 ? 0 : P, 0, 0]);
      post(q, slate, 0, 0.217, 0.218, 8, 0.174);
      post(q, lettering, 0.158, 0.179, 0.146, 8, 0.073);
      post(q, M.dark, 0.237, 0.092, 0.055, 8);
      mesh(q, new T.OctahedronGeometry(0.129), M.mint, [0, 0.363, 0]);
    }
  });
  // A counter-rotating horizontal survey table with three retractable sights.
  const cal = joint(root, 'Calibration', [0, 0.684, 0]);
  post(cal, M.dark, 0, 1.201, 0.376, 12);
  post(cal, bronze, 0.184, 1.256, 0.098, 12);
  post(cal, M.steel, -0.201, 1.25, 0.085, 12);
  ring(cal, cool, [0, 0, 0], 1.209, 0.037, 'y');
  radial(cal, 3, (b) => {
    plate(b, M.hull, 0, 0, 1.634, 0.232, 0.161, 1.014);
    slim(b, lettering, 0, 0.087, 1.688, 0.151, 0.027, 1.06);
    const sensor = g(b, [0, 0.043, 2.213]);
    post(sensor, M.steel, 0.082, 0.124, 0.534, 8, 0.116);
    post(sensor, M.green, 0.275, 0.168, 0.284, 8, 0.116);
    post(sensor, M.mint, 0.484, 0.117, 0.146, 8, 0.042);
    post(sensor, bronze, -0.241, 0.092, 0.167, 8, 0.098);
  });
  return root;
}

// This core grew through its three-point suspension. Only the outer containment
// frame remains fixed while the inner bridle follows the rotating mineral.
function anomaly(far) {
  const root = group();
  root.far = far;
  const cage = g(root, null, [0.147, 0.072, -0.204]);
  const cell = joint(cage, 'InnerBridle', [0, 0, 0]);
  const brace = g(cell, null, [-H, 0, 0]);
  brace.scale.setScalar(0.891);
  race(cage, M.hull, 4.257, 0.221, 0.526);
  race(cage, pewter, 4.403, 0.071, 0.334);
  for (let s of signs) race(cage, M.steel, 4.195, 0.077, 0.034, 0.279 * s, 0.006);
  race(brace, bronze, 3.215, 0.124, 0.271);
  race(brace, M.hull, 3.393, 0.245, 0.185);
  for (let s of signs) race(brace, cool, 3.356, 0.054, 0.036, 0.104 * s, 0.005);
  wheel(brace, 6, (a, i) => {
    for (let k = -3; k <= 3; k++) {
      plate(a, (k + i) % 3 ? M.steel : M.dark, k * 0.508, 3.446, 0, 0.391, 0.226, 0.274);
      slim(a, k % 2 ? M.alloy : M.mint, k * 0.508, 3.573, 0, 0.222, 0.065, 0.128);
    }
    plate(a, M.black, 0, 3.294, 0, 0.761, 0.589, 0.621);
    plate(a, M.teal, 0, 3.278, 0, 0.633, 0.638, 0.513);
    plate(a, M.dark, 0, 2.959, 0, 0.539, 0.177, 0.62);
    plate(a, M.mint, 0, 2.843, 0, 0.279, 0.071, 0.38);
  });
  wheel(cage, 6, (a, i) => {
    for (let j = -3; j <= 3; j++) {
      plate(a, Math.abs(j) % 2 ? slate : M.steel, 0.619 * j, 4.331, 0, 0.489, 0.207, 0.624);
      slim(a, M.alloy, 0.619 * j, 4.437, 0, 0.382, 0.041, 0.357);
      slim(a, bronze, 0.619 * j, 4.46, 0, 0.121, 0.019, 0.314);
      for (let s of signs) slim(a, j % 3 ? M.dark : cool, j * 0.619, 4.312, 0.309 * s, 0.291, 0.066, 0.031);
    }
  });
  // Ribbed anchor terminals and their optical benches are fixed to alternating
  // corners. Small pairs of lamps serve as sightlines between them.
  wheel(
    cage,
    3,
    (a, i) => {
      const base = g(a, [0, 5.073, 0]);
      plate(base, M.dark, 0, 0, 0, 1.493, 1.34, 2.631, 0.229);
      plate(base, M.hull, 0, 0, 0, 1.382, 1.177, 3.136, 0.199);
      for (let k = -2; k <= 2; k++) {
        plate(base, k === 0 ? M.green : M.steel, 0, 0, k * 0.561, 1.492, 1.289, 0.319, 0.232);
        slim(base, pewter, 0, 0.671, k * 0.561, 0.589, 0.058, 0.277);
      }
      for (let e of signs) {
        const q = g(base, [0, 0, e * 1.524], [0, e > 0 ? 0 : P, 0]);
        plate(q, M.dark, 0, 0, 0, 1.311, 1.172, 0.382, 0.238);
        plate(q, M.alloy, 0, 0, 0.222, 1.133, 0.978, 0.122, 0.23);
        plate(q, M.black, 0, 0, 0.307, 0.894, 0.777, 0.102, 0.251);
        badge(q, [0, 0, 0.365], 0.529);
        for (let s of signs) {
          slim(q, M.black, s * 0.565, 0, -0.164, 0.131, 0.416, 1.314);
          slim(q, M.mint, s * 0.519, 0, 0.284, 0.044, 0.376, 0.039);
          const arm = g(q, [s * 0.914, -0.739, -0.318], [0, 0, s * 0.561]);
          plate(arm, M.dark, 0, 0, 0, 0.373, 1.921, 0.636);
          plate(arm, slate, 0, 0.054, 0.271, 0.316, 1.81, 0.172);
          strip(arm, 3, 0.247, -0.641, 0.362, 0.04, cool);
          slim(arm, bronze, 0, 0.011, 0.362, 0.119, 0.802, 0.041);
        }
        const pod = g(q, [0, -0.728, -0.326], [P, 0, 0]);
        post(pod, M.hull, 0, 0.319, 0.523, 12, 0.232);
        post(pod, M.steel, 0.259, 0.31, 0.151);
        post(pod, M.emerald, 0.376, 0.214, 0.126);
      }
      post(base, M.dark, 0.738, 0.424, 0.209);
      post(base, pewter, 0.904, 0.305, 0.142);
      post(base, bronze, 1.021, 0.176, 0.132);
      post(base, cool, 1.129, 0.097, 0.11);
      for (let x of signs) rod(base, 0.437 * x, 0.643, 0, 0.749, 0.689);
    },
    -P / 6,
  );
  // Luminous fractures are separate solid facets. No texture or camera-facing
  // geometry is needed for the crystal to work from the back.
  const gem = basic(0x167756);
  const rim = basic(0x80edcb);
  const heart = basic(0xd4ffe0);
  const gemDark = basic(0x0d5449);
  const crystal = joint(cage, 'Inclusion', [0, 0, 0]);
  const fragments = joint(cage, 'OreDrift', [0, 0, 0]);
  const random = rand(2778);
  function facet(p, xyz, w, h, rot, color) {
    const a = g(p, xyz, rot);
    a.scale.set(w, h, w);
    post(a, color, 0.138, 1, 0.437, 5, 0.742);
    post(a, rim, 0.378, 0.75, 0.042, 5, 0.725);
    post(a, color, 0.668, 0.724, 0.541, 5, 0.008);
    post(a, gemDark, -0.53, 0.002, 0.831, 5, 1.021);
    post(a, heart, -0.098, 1, 0.031, 5);
    radial(a, 5, (b, j) => {
      if (j % 2) beam(b, M.mint, [0, -0.096, 1], [0, 0.566, 0.492], 0.031);
    });
  }
  facet(crystal, [0, 0, 0], 0.81, 2.245, [0.285, 0.483, 0.223], gem);
  radial(crystal, 5, (a, i) => {
    facet(
      a,
      [0, 0.069 * sin(i), 0.741],
      0.371 + random() * 0.15,
      1.022 + random() * 0.473,
      [0.423 + i * 0.163, 0.17, 0],
      i % 2 ? gem : gemDark,
    );
  });
  radial(fragments, 38, (a, i) => {
    const y = (random() - 0.5) * 2.604,
      r = 1.581 + 0.616 * random(),
      w = 0.026 + 0.149 * random() ** 3;
    let item = mesh(
      a,
      new T.OctahedronGeometry(1),
      [M.mint, gem, gemDark, rim][i % 4],
      [0, y, r],
      [random(), random(), random()],
    );
    item.scale.set(w, w * (1.3 + random() * 1.6), w);
  });
  const cloud = joint(cage, 'Diffraction', [0, 0, 0]);
  for (let n = 0; n < 4; n++) {
    const a = g(cloud, null, [1.15 + n * 0.23, n * 0.621, n * 0.741]);
    ring(a, n % 2 ? cool : M.mint, [0, 0, 0], 2.126 + n * 0.087, 0.013, 'z', 3.845);
    field(a, 40, [
      [0.018, 0xc3fff0, 0.23],
      [0.814, 0x38e390, 0.162],
      [2.6, 0x28e699, 0],
    ]);
  }
  return root;
}

// A single rigid bone per independent mechanism. Keep the immutable bind
// pose in model space so paint and lights use the same joints. Even the
// forty-one tumbling pieces of wreckage draw in one batch.
export function bakeVeridianSculpt(kind, far) {
  const root = { station, gate, wreck, beacon, monument, anomaly }[kind](far);
  root.updateMatrixWorld(true);
  const joints = [],
    fixed = new Map(),
    moving = new Map();
  function visit(node, parent = -1) {
    if (node.name) {
      const joint = {
        name: node.name,
        parent,
        position: node.position.clone(),
        phase: node.userData.phase,
        offset: node.parent.matrixWorld.clone(),
      };
      if (parent >= 0) joint.offset.premultiply(joints[parent].world.clone().invert());
      joint.world = node.matrixWorld.clone();
      parent = joints.push(joint) - 1;
    }
    if (node.geometry) {
      const channel = node.finish.channel ?? 'paint';
      const dest = parent < 0 ? fixed : moving;
      if (!dest.has(channel)) dest.set(channel, []);
      node.geometry.applyMatrix4(node.matrixWorld);
      dest.get(channel).push({ geometry: node.geometry, finish: node.finish, parent });
    }
    node.children.forEach((child) => visit(child, parent));
  }
  visit(root);
  const still = Array.from(fixed, ([channel, parts]) => [channel, batch(parts)]);
  const rigged = Array.from(moving, ([channel, parts]) => {
    const geometry = batch(parts);
    const length = geometry.attributes.position.count * 4;
    const bones = new Uint8Array(length);
    const weights = new Uint8Array(length);
    let start = 0;
    for (const part of parts) {
      const end = start + 4 * part.geometry.attributes.position.count;
      for (let i = start; i < end; i += 4) {
        bones[i] = part.parent;
        weights[i] = 1;
      }
      start = end;
    }
    geometry.setAttribute('skinIndex', new T.BufferAttribute(bones, 4));
    geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
    return [channel, geometry];
  });
  return { still, rigged, joints };
}
