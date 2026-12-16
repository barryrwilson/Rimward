// Freehold salvage yards, large craft. +Y up, -Z forward, dimensions in metres.
import * as T from 'three';
import { M, joint, group, mesh, box, cyl, ball, ring, beam, pipe, mark } from './kit.js';

const pi = Math.PI,
  tau = pi * 2,
  H = pi / 2,
  S = [-1, 1];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

const offset = (p, v, h) => p.map((x, i) => x + v[i] * h);
const face = (p, s, x, y, z) => group(p, [s * x, y, z], [0, s * H, 0]);
const doubleCap = (p, m, v, r, h, axis = 'z') => {
  cyl(p, m, v, r, h, axis, 16);
  for (const s of S) {
    const q = v.slice();
    q['xyz'.indexOf(axis)] += (s * h) / 2;
    ball(p, m, q, [r, r, r]);
  }
};

// Profile stations define the eight corners of a soft-chined pressure hull.
function contour([z, x, h, y = 0, k = 0.31]) {
  const a = x * (1 - k),
    b = h * (1 - k * 1.2);
  return [
    [-a, h],
    [a, h],
    [x, b],
    [x, -b],
    [a, -h],
    [-a, -h],
    [-x, -b],
    [-x, b],
  ].map(([u, v]) => [u, y + v, z]);
}
function quad(p, m, q) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(q.flat(), 3));
  g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return mesh(p, g, m, [0, 0, 0]);
}
function sub(q, u, v) {
  return mix(mix(q[0], q[3], u), mix(q[1], q[2], u), v);
}
function crop(q, u0, u1, v0, v1) {
  return [sub(q, u0, v0), sub(q, u0, v1), sub(q, u1, v1), sub(q, u1, v0)];
}
// Each plate has its own inboard flange and chamfer, including across tapered joints.
function plate(p, m, q, raise, gap = 0.016) {
  const v = new T.Vector3().fromArray(q[1]).sub(new T.Vector3().fromArray(q[0]));
  const u = new T.Vector3().fromArray(q[3]).sub(new T.Vector3().fromArray(q[0]));
  const n = v.clone().cross(u).normalize().toArray();
  const du = Math.min(0.08, gap / u.length()),
    dv = Math.min(0.08, gap / v.length());
  const a = Math.min(0.13, du + (raise * 0.45) / u.length()),
    b = Math.min(0.13, dv + (raise * 0.45) / v.length());
  const base = crop(q, du, 1 - du, dv, 1 - dv),
    top = crop(q, a, 1 - a, b, 1 - b);
  const pts = [
    ...base.map((x) => offset(x, n, -0.012)),
    ...base.map((x) => offset(x, n, raise * 0.57)),
    ...top.map((x) => offset(x, n, raise)),
  ];
  const ix = [8, 9, 10, 8, 10, 11];
  for (let i = 0; i < 8; i++) {
    const j = i % 4 === 3 ? i - 3 : i + 1;
    ix.push(i, j, j + 4, i, j + 4, i + 4);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(Array(3).fill([0, 0, 0, 1, 1, 1, 1, 0]).flat(), 2));
  g.setIndex(ix);
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  mesh(p, flat, m, [0, 0, 0]);
  return pts.slice(-4);
}
function end(p, m, q, front) {
  const points = front ? q : [...q].reverse();
  const g = new T.BufferGeometry(),
    ix = [];
  for (let i = 1; i < 7; i++) ix.push(0, i, i + 1);
  g.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      points.flatMap(([x, y]) => [x * 0.1, y * 0.1]),
      2,
    ),
  );
  g.setIndex(ix);
  g.computeVertexNormals();
  mesh(p, g, m, [0, 0, 0]);
}
const paint = () => ({
  r: M.red,
  c: M.cream,
  w: M.white,
  d: M.dark,
  s: M.steel,
  b: M.blue,
  t: M.teal,
  o: M.gold,
  a: M.red2,
  g: M.black,
});
function hull(p, sections, colors, depth = 0.16, fasten = false) {
  const C = paint(),
    loops = sections.map(contour);
  end(p, M.dark, loops[0], true);
  end(p, M.dark, loops.at(-1), false);
  for (let i = 0; i < loops.length - 1; i++) {
    const x = loops[i],
      y = loops[i + 1],
      swatch = colors[i % colors.length];
    for (let j = 0; j < 8; j++) {
      const k = (j + 1) % 8,
        q = [x[j], y[j], y[k], x[k]];
      quad(p, M.dark, q);
      const hue = swatch[j] || swatch[8 - j] || swatch[0];
      if (hue === '-') continue;
      const skin = plate(p, C[hue], q, depth, depth * 0.22);
      if (fasten && j !== 4) access(p, skin, depth, (j * 3 + i + (j > 4 ? 1 : 0)) % 5);
      if (fasten && (j === 1 || j === 7 || j === 2 || j === 6)) {
        for (const u of [0.095, 0.905])
          for (const v of [0.09, 0.91]) {
            const r = depth * 0.39;
            mesh(p, new T.IcosahedronGeometry(r), M.steel, sub(skin, u, v));
          }
      }
    }
  }
}
// Local +Z is the viewing side of flat-mounted fittings.
function sign(p, name, w, h, base = M.red) {
  box(p, base, [0, 0, 0], [w, h, 0.14], 0.045);
  mark(p, name, [0, 0, 0.081], w * 0.89, h * 0.66, [0, 0, 0], '#fff0c6');
}
function vent(p, w, h, n = 7) {
  box(p, M.steel, [0, 0, 0], [w, h, 0.22], 0.07);
  box(p, M.black, [0, 0, 0.1], [w * 0.94, h * 0.89, 0.13], 0.022);
  for (let i = 0; i < n; i++)
    box(
      p,
      M.dark,
      [0, ((i + 0.5 - n / 2) * h * 0.82) / n, 0.23],
      [w * 0.9, (h * 0.32) / n, 0.22],
      0.012,
      [-0.35, 0, 0],
    );
}
function windows(p, w, h, n, top = M.steel) {
  box(p, top, [0, 0, -0.03], [w + 0.35, h + 0.4, 0.35], 0.08);
  box(p, M.black, [0, 0, 0.12], [w, h, 0.25], 0.07);
  for (let i = 0; i < n; i++)
    box(
      p,
      i % 9 === 5 ? M.teal : M.amber,
      [((i + 0.5 - n / 2) * w) / n, 0, 0.248],
      [(w / n) * 0.74, h * 0.62, 0.08],
      0.015,
    );
}
function hatch(p, r) {
  const g = group(p);
  g.scale.setScalar(r);
  cyl(g, M.black, [0, 0, 0], 1, 0.38, 'z', 16);
  cyl(g, M.steel, [0, 0, 0.22], 0.87, 0.31, 'z', 20);
  ring(g, M.dark, [0, 0, 0.405], 0.64, 0.125);
  cyl(g, M.blue, [0, 0, 0.41], 0.53, 0.075, 'z', 20);
  box(g, M.gold, [0, 0, 0.49], [0.91, 0.09, 0.06], 0);
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8;
    box(
      g,
      i % 2 ? M.cream : M.red,
      [0.818 * Math.cos(a), 0.818 * Math.sin(a), 0.37],
      [0.22, 0.28, 0.16],
      0.025,
      [0, 0, a],
    );
  }
}
function lights(p, r, n) {
  p.userData.closeOnly = true;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5 - n / 2) * r * 2.4;
    cyl(p, M.dark, [x, 0, 0], r * 1.22, r * 1.8, 'z', 12);
    cyl(p, M.light, [x, 0, r * 0.94], r * 0.8, r * 0.1, 'z', 12);
  }
}
function bridge(p, w, h, d, n, cap = M.red) {
  // Panoramic wheelhouse, flared window rail and individual transoms.
  box(p, M.dark, [0, 0.11 * h, 0], [w * 0.95, h * 0.35, d * 0.96], 0.09 * h);
  box(p, M.cream, [0, 0.22 * h, 0], [w * 0.99, h * 0.18, d], 0.06 * h);
  const make = (y, k) =>
    [
      [-0.38, -0.5],
      [-0.5, -0.27],
      [-0.5, 0.35],
      [-0.37, 0.5],
      [0.37, 0.5],
      [0.5, 0.35],
      [0.5, -0.27],
      [0.38, -0.5],
    ].map(([x, z]) => [x * w * k, y, z * d * k]);
  const low = make(0.29 * h, 0.94),
    high = make(0.84 * h, 1.015);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8,
      q = [low[j], high[j], high[i], low[i]];
    const count = i === 7 || i === 3 ? n : i % 2 ? Math.max(3, Math.round(((n * d) / w) * 0.73)) : 2;
    quad(p, M.black, q);
    for (let k = 0; k < count; k++) {
      const s = crop(q, (k + 0.07) / count, (k + 0.93) / count, 0.15, 0.88);
      plate(p, k === 1 && i === 3 ? M.teal : M.amber, s, 0.055);
    }
    beam(p, M.steel, low[i], high[i], 0.038 * h);
  }
  box(p, cap, [0, 0.89 * h, 0], [1.06 * w, 0.18 * h, 1.08 * d], 0.077 * h);
  box(p, M.cream, [0, h, 0], [0.8 * w, 0.11 * h, 0.85 * d], 0.036 * h);
  roofGear(p, w, h, d);
}
function mast(p, height) {
  p.userData.structural = true;
  const g = group(p);
  g.scale.setScalar(height);
  cyl(g, M.dark, [0, 0.12, 0], 0.076, 0.28, 'y', 12, 0.063);
  cyl(g, M.steel, [0, 0.553, 0], 0.033, 0.64, 'y', 12, 0.016);
  for (const s of S) {
    beam(g, M.steel, [s * 0.18, 0, 0], [0, 0.51, 0], 0.016);
    beam(g, M.brass, [s * 0.11, 0.56, 0], [s * 0.11, s === 1 ? 0.88 : 0.72, 0], 0.009);
  }
  box(g, M.red, [0, 0.56, 0], [0.27, 0.04, 0.045], 0.01);
  cyl(g, M.dark, [0, 0.92, 0], 0.01, 0.2, 'y', 8);
  ball(g, M.signal, [0, 1.025, 0], [0.022, 0.024, 0.022]);
  const rot = joint(group(g, [0, 0.36, -0.035]), 'Aerial', 0.5);
  box(rot, M.dark, [0, 0.01, 0], [0.58, 0.06, 0.066], 0.015);
  box(rot, M.cream, [0, 0.055, 0], [0.6, 0.055, 0.04], 0.01);
  for (const s of S) box(rot, M.gold, [s * 0.262, 0.055, 0], [0.042, 0.061, 0.046], 0.007);
}
function drive(p, x, y, z, r) {
  const g = group(p, [x, y, z]);
  g.scale.setScalar(r);
  cyl(g, M.dark, [0, 0, 0.14], 1.07, 1.37, 'z', 16, 0.87).userData.structural = true;
  for (const [a, b, c, d] of [
    [-0.45, 1.12, 0.28, M.cream],
    [-0.13, 1.06, 0.22, M.red2],
    [0.14, 1, 0.16, M.steel],
    [0.52, 0.87, 0.49, M.black],
    [0.78, 0.92, 0.1, M.steel],
    [0.865, 0.77, 0.09, M.red2],
    [0.925, 0.69, 0.07, M.engine],
    [0.966, 0.42, 0.025, M.light],
  ])
    cyl(g, d, [0, 0, a], b, c, 'z', 24).userData.structural = a >= 0.865;
  for (let i = 0; i < 12; i++) {
    const a = (i * pi) / 6;
    box(
      g,
      i % 4 ? M.dark : M.brass,
      [0.892 * Math.cos(a), 0.892 * Math.sin(a), 0.49],
      [0.11, 0.17, 0.48],
      0,
      [0, 0, a],
    );
  }
}
function spine(p, z0, z1, w, h, n, r) {
  const dz = (z1 - z0) / n;
  for (const s of S) {
    for (const t of S) {
      box(
        p,
        M.steel,
        [s * w, t * h, (z0 + z1) * 0.5],
        [r * 2, r * 2, z1 - z0],
        r * 0.17,
      ).userData.structural = true;
      cyl(
        p,
        t === 1 ? M.gold : M.red2,
        [s * (w + r), t * (h + r), (z0 + z1) * 0.5],
        r * 0.63,
        z1 - z0,
        'z',
        10,
      );
    }
    for (let i = 0; i <= n; i++) {
      const z = z0 + dz * i;
      beam(p, M.dark, [s * w, -h, z], [s * w, h, z], r * 0.84);
      beam(p, M.dark, [-w, s * h, z], [w, s * h, z], r * 0.84);
      if (i === n) continue;
      const k = i % 2 ? 1 : -1;
      beam(p, M.cream, [s * w, -k * h, z], [s * w, k * h, z + dz], r * 0.69);
      beam(p, M.steel, [k * w, s * h, z], [-k * w, s * h, z + dz], r * 0.66);
    }
  }
  cyl(p, M.dark, [0, 0, (z0 + z1) / 2], Math.min(w, h) * 0.27, z1 - z0, 'z', 12);
}
function orchard(p, r, d, n = 5) {
  // A glazed barrel vault around two banks of fruit trees and a lit service aisle.
  box(p, M.dark, [0, -r * 0.08, 0], [r * 2.18, r * 0.27, d * 1.05], r * 0.07);
  for (const s of S) {
    box(p, M.gold, [s * r * 0.85, 0.05, 0], [r * 0.06, 0.17, d], 0.025);
    box(p, M.amber, [s * r * 0.95, 0.095, 0], [r * 0.045, 0.19, d], 0.02);
    box(p, M.steel, [s * r * 0.45, 0.086 * r, 0], [r * 0.59, r * 0.18, d * 0.94], 0.035 * r);
    for (let i = 0; i < n; i++) {
      const z = ((i + 0.5 - n * 0.5) * d) / n;
      ball(p, M.green, [s * r * 0.46, 0.37 * r, z], [r * 0.31, r * (0.25 + 0.07 * (i % 2)), (d * 0.47) / n]);
      ball(p, M.lime, [s * r * 0.37, r * (0.55 + 0.067 * (i % 2)), z], [r * 0.226, r * 0.18, (d * 0.28) / n]);
    }
  }
  const g = new T.CylinderGeometry(r, r, d, 16, 1, false, -H, pi);
  mesh(p, g, M.glass, [0, 0, 0], [-H, 0, 0]);
  for (let j = 0; j <= n; j++)
    ring(p, j === 0 || j === n ? M.red : M.cream, [0, 0, d * (j / n - 0.5)], r, r * 0.038, 'z', pi);
  for (let j = 0; j <= 6; j++) {
    const a = (pi * j) / 6;
    cyl(p, j % 3 ? M.steel : M.cream, [r * Math.cos(a), r * Math.sin(a), 0], r * 0.028, d, 'z', 8);
  }
  for (const s of S) beam(p, M.steel, [0, 0, (s * d) / 2], [0, r, (s * d) / 2], r * 0.037);
}
function tank(p, r, length, m = M.cream) {
  const d = length - 2 * r;
  doubleCap(p, m, [0, 0, 0], r, d);
  for (const s of S) {
    cyl(p, M.steel, [0, 0, s * d * 0.433], 1.04 * r, r * 0.19, 'z', 16);
    cyl(p, M.red2, [0, 0, s * d * 0.342], 1.016 * r, r * 0.152, 'z', 16);
    cyl(p, M.dark, [0, 0, s * (length * 0.5 - 0.04 * r)], r * 0.31, 0.16 * r, 'z', 12);
  }
}

function watch(p, phase) {
  p.userData.structural = true;
  cyl(p, M.black, [0, 0.25, 0], 2.08, 0.64, 'y', 20);
  cyl(p, M.gold, [0, 0.64, 0], 1.85, 0.28, 'y', 20);
  const g = joint(group(p, [0, 0.75, 0]), 'WatchDome', phase);
  cyl(g, M.dark, [0, 0.32, 0], 1.72, 0.72, 'y', 16, 1.49);
  ball(g, M.cream, [0, 0.66, 0], [1.46, 0.98, 1.46]);
  box(g, M.red, [0, 0.81, -0.66], [2.64, 1.58, 1.79], 0.43);
  box(g, M.dark, [0, 0.79, -1.46], [2.26, 0.97, 0.65], 0.21);
  for (const s of S) {
    cyl(g, M.black, [s * 0.5, 0.81, -1.81], 0.46, 0.51, 'z', 16);
    cyl(g, s === 1 ? M.cyan : M.light, [s * 0.5, 0.81, -2.08], 0.31, 0.08, 'z', 16);
    box(g, M.steel, [s * 1.38, 0.8, 0], [0.37, 0.96, 1.45], 0.11);
  }
  box(g, M.gold, [0, 1.59, -0.22], [0.45, 0.1, 1.44], 0.032);
}
function bumper(p, w, h, d) {
  p.userData.closeOnly = true;
  const steelBar = (a, b) => beam(p, M.steel, a, b, 0.21);
  for (const s of S) {
    steelBar([w * s, 0, -d], [w * s, 0, 0]);
    steelBar([w * s, 0, 0], [w * 0.82 * s, h, 0]);
    cyl(p, M.brass, [w * s, 0, 0], 0.36, 0.54, 'x', 12);
    for (let i = 0; i < 3; i++) cyl(p, M.gold, [w * (0.65 - i * 0.12) * s, 0, 0], 0.247, w * 0.065, 'x', 12);
  }
  steelBar([-w, 0, 0], [w, 0, 0]);
  steelBar([-w * 0.82, h, 0], [w * 0.82, h, 0]);
}
function heavy(p) {
  hull(
    p,
    [
      [-27, 4.25, 2.85, -1.23],
      [-23.5, 7.2, 3.7, -0.8],
      [-18, 8, 4.7, -0.53],
      [-11, 8.3, 5.8],
      [-4, 8.3, 5.8],
      [3.6, 7.2, 5],
    ],
    ['crras', 'cccbs', 'rbbcs', 'rrcbs', 'bcras'],
    0.23,
    true,
  );
  const prow = group(p, [0, -1.12, -27.05], [0, pi, 0]);
  bumper(group(prow, [0, -2.18, 0.84]), 3.65, 1.8, 1.44);
  box(prow, M.red, [0, 0.06, 0.15], [5.86, 2.84, 0.72], 0.31);
  box(prow, M.brass, [0, 0.26, 0.58], [3.2, 0.88, 0.22], 0.068);
  lights(group(prow, [0, 0.31, 0.81]), 0.31, 3);
  bridge(group(p, [0, 3.15, -19.2]), 11.4, 4.07, 7.5, 8, M.red);
  box(p, M.cream, [0, 4.24, -14.31], [12.04, 3.86, 5.68], 0.8);
  windows(group(p, [0, 5.23, -16.93], [0, pi, 0]), 9.8, 1.2, 7);
  orchard(group(p, [0, 5.96, -7.23]), 3.47, 8.24, 6);
  box(p, M.blue, [0, 5.33, -0.61], [9, 1.77, 4.8], 0.46);
  mast(group(p, [0, 6.12, -0.53]), 7.38);
  for (const s of S) {
    const pod = group(p, [s * 11.25, -0.53, 0]);
    // Armoured shoulder modules curve outboard around the old pressure hull.
    hull(
      pod,
      [
        [-23.35, 2.51, 2.81],
        [-19, 4.27, 4.63],
        [-14, 4.93, 5.25],
        [-7.12, 4.93, 5.25],
        [0.53, 4.93, 5.25],
        [4.35, 4.04, 4.4],
      ],
      ['rrrac', 'ccras', s === -1 ? 'rrrca' : 'rrbca', 'rrrac', 'bbcas'],
      0.29,
      true,
    );
    const nose = group(pod, [0, 0.1, -23.35], [0, pi, 0]);
    vent(group(nose, [0, -0.34, 0.02]), 3.7, 2.53, 6);
    lights(group(nose, [0, 1.44, 0.01]), 0.43, 2);
    const outer = face(pod, s, 5.22, 0.06, -9.36);
    sign(group(outer, [-s * 5.68, 0.12, 0]), '17', 4.2, 3.42, s === 1 ? M.red2 : M.blue);
    sign(group(outer, [s * 1.3, 0.15, 0]), 'IRON APRON', 5.6, 1.42, M.red2);
    for (const k of S) {
      box(outer, M.steel, [0.61, k * 2.21, 0.04], [16.43, 0.31, 0.32], 0.08);
      box(outer, M.gold, [s * 6.14, k * 1.56, 0.04], [1.9, 0.36, 0.19], 0.026);
    }
    for (let i = 0; i < 3; i++)
      box(outer, M.cream, [s * (5.15 + i), 0, 0.02], [0.52, 2.28, 0.17], 0.03, [0, 0, -s * 0.37]);
    // Overlapping, canted top armour plates with visible sandwich seams.
    for (let i = 0; i < 3; i++) {
      const q = group(pod, [s * 4.29, 3.33, -16.24 + i * 5.31], [0, 0, -s * 0.851]);
      for (const k of S) for (const t of S) cyl(q, M.dark, [k * 1.31, 1.15, t * 1.95], 0.143, 0.14, 'y', 6);
      for (let t = -1; t <= 1; t++)
        box(q, M.dark, [0.28 * t, 1.134, 1.55], [0.147, 0.094, 0.61], 0, [0, 0.37, 0]);
      box(q, M.dark, [0, 0.28, 0], [4.12, 0.84, 4.93], 0.21);
      box(q, i === 1 ? M.cream : M.red, [0, 0.79, 0], [3.89, 0.68, 4.76], 0.2);
      for (const k of S) box(q, M.steel, [k * 1.55, 1.101, 0], [0.13, 0.21, 3.67], 0.036);
    }
    watch(group(pod, [0, 5.54, -10.18]), s * 0.42);
    vent(group(pod, [0, 5.58, -3], [-H, 0, 0]), 4.12, 5, 9);
    hatch(group(pod, [0, -5.46, -9.6], [H, 0, 0]), 1.89);
    tank(group(p, [s * 5.17, -5.81, -10.41]), 1.44, 15.25, s === 1 ? M.blue : M.cream);
    pipe(
      p,
      M.brass,
      [
        [s * 5.17, -6.27, -18.15],
        [s * 5.17, -7.44, -17.23],
        [s * 5.17, -7.44, -4.18],
        [s * 5.17, -5.2, -1.34],
      ],
      0.141,
    );
    spine(group(p, [s * 10.66, -0.56, 0]), 4.12, 10.38, 2.41, 2.58, 2, 0.27);
  }
  spine(p, 3, 10.32, 4.43, 3.46, 2, 0.28);
  hull(
    p,
    [
      [9.39, 11.4, 4.33],
      [12.1, 13.1, 6],
      [19.31, 13.1, 6],
      [23.19, 12.51, 5.39],
    ],
    ['bbcas', 'crras', 'rrbcs'],
    0.19,
    true,
  );
  for (const s of S) {
    for (const t of S) drive(p, s * 6.87, t * 2.83, 24.4, 2.51);
    hatch(face(p, s, 13.26, 0, 14.44), 1.98);
    vent(face(p, s, 13.31, 0, 18.04), 2.5, 4.96);
    const holds = group(p, [s * 5.72, 5.98, 15.82]);
    tank(holds, 1.62, 10.8, M.cream);
    for (const t of S) box(holds, M.dark, [0, 1.01, t * 2.83], [3.24, 1.02, 0.48], 0.17);
    pipe(
      p,
      M.gold,
      [
        [s * 12.1, -3.74, 12.27],
        [s * 13.28, -3.92, 13.04],
        [s * 13.28, -3.92, 20.41],
        [s * 12.1, -3.33, 22.39],
      ],
      0.16,
    );
    box(p, M.blue, [s * 7.1, -6.08, 16.25], [5.4, 0.62, 8.43], 0.25);
    box(p, M.dark, [s * 13.8, 0, 15.97], [1.3, 3.33, 5.85], 0.42);
    for (let i = 0; i < 3; i++)
      box(p, M.red, [s * 15.11, 1.89 - i * 1.84, 16.31], [2.85, 0.25, 7.74], 0.11, [0, 0, s * 0.164]);
  }
  vent(group(p, [0, 6.2, 15.62], [-H, 0, 0]), 5.29, 6.31, 10);
  windows(group(p, [0, 0, 23.23]), 5.8, 1.02, 5);
  vent(group(p, [0, -2.91, 23.21]), 5.77, 2.68, 5);
  conduit(group(p, [0, 2.68, 23.21]), 6.15, 0.177);
  for (const s of S) {
    conduit(group(p, [s * 10.67, 0, 23.21], [0, 0, H]), 6.48, 0.17);
    box(p, M.steel, [s * 10.59, 0, 22.65], [1.82, 6.77, 1.1], 0.19);
    const ledge = group(p, [s * 8.02, 4.96, -7.55], [0, H, 0]);
    box(ledge, M.dark, [0, -0.35, 0], [14.53, 1.27, 1.32], 0.12);
    rail(group(ledge, [0, 0.23, 0]), 13.98, 0.97, 9);
    conduit(face(p, s, 16.47, -2.29, -7.08), 12.24, 0.093);
    hoist(face(p, s, 16.48, -0.22, -1.33), 5.52, 0.87);
    vent(group(p, [s * 11.23, 4.7, -16.45], [-H - 0.124, 0, 0]), 3.85, 2.68);
    conduit(group(p, [s * 11.25, 4.887, -14.91], [-H - 0.124, 0, 0]), 4.57, 0.081);
  }
  vent(group(p, [0, -5.98, -7.82], [H, 0, 0]), 5.26, 6.08);
}

function tender(p, paint = M.red) {
  // Keep the two docked craft for close views. The frigate's workboats
  // travel with the launch sleds at every distance.
  if (!p.parent.userData.joint) p.userData.closeOnly = true;
  else p.userData.structural = true;
  // Eight-seat salvage launch. Longitudinal saddlebags, nose lamps and side tug tyres.
  hull(
    p,
    [
      [-8, 1.6, 1.06],
      [-5, 3.09, 1.64],
      [-0.3, 3.51, 1.94],
      [5.37, 2.99, 1.48],
    ],
    ['ccras', 'crrcs', 'bbsds'],
    0.115,
  );
  box(p, M.dark, [0, 1.73, -3.34], [4.65, 1.88, 4.32], 0.54);
  box(p, M.amber, [0, 2.01, -3.52], [4.56, 0.89, 4.29], 0.41);
  box(p, paint, [0, 2.61, -3.25], [4.79, 0.6, 4.67], 0.23);
  for (const s of S) {
    cyl(p, paint, [s * 2.77, 0.06, 2.58], 1.17, 7.01, 'z', 10);
    cyl(p, M.dark, [s * 2.77, 0.06, 6.13], 0.96, 0.79, 'z', 12);
    cyl(p, M.engine, [s * 2.77, 0.06, 6.54], 0.59, 0.13, 'z', 12);
    cyl(p, M.light, [s * 0.96, -0.07, -8.02], 0.27, 0.18, 'z', 8);
    box(p, M.steel, [s * 2.3, -1.54, 0.28], [0.6, 0.8, 6.54], 0.1);
  }
}
function hangar(p, s) {
  const q = face(p, s, 11, -0.34, 0.67);
  box(q, M.black, [0, 0, 0.13], [24.38, 9.05, 1.29], 0.24);
  box(q, M.steel, [0, -4.85, 5.45], [26.2, 1.45, 15], 0.41);
  box(q, M.dark, [0, -4.04, 5.93], [23.5, 0.29, 13.78], 0.1);
  for (const t of S)
    box(q, M.steel, [t * 2.57, -3.65, 6.8], [0.43, 0.66, 11.44], 0.07).userData.structural = true;
  box(q, M.red2, [0, 4.87, 3], [26.3, 1.5, 9.64], 0.41);
  box(q, M.red, [0, 5.8, 3.91], [24.3, 0.48, 7.78], 0.2);
  for (const t of S) {
    rail(group(q, [t * 12.09, -4.06, 10.48], [0, H, 0]), 4.69, 1.21, 3);
    conduit(group(q, [t * 13.56, 0, 2.83], [0, t * H, H]), 7.84, 0.138);
  }
  hatch(group(q, [0, 6.03, 4.35], [-H, 0, 0]), 2.14);
  conduit(group(q, [0, 6.04, 6.97], [-H, 0, 0]), 10.41, 0.106);
  rail(group(q, [0, 6.004, 1.18]), 23.42, 1.13, 10);
  const crew = group(q, [0, 5.96, 4.13], [-H, 0, 0]);
  for (const k of S) {
    for (let i = 0; i < 4; i++) {
      const x = k * (11.1 - i * 1.43);
      box(crew, M.cream, [x, 0, 0.03], [0.75, 6.21, 0.18], 0, [0, 0, k * 0.124]);
    }
    box(q, M.steel, [k * 12.66, 0, 3], [1.88, 10.5, 9.63], 0.43);
    box(q, M.blue, [k * 12.91, 0, 6.83], [1.91, 8.2, 2.8], 0.43);
    box(q, M.dark, [k * 12.29, 0.11, 8.26], [1.29, 7.81, 0.32], 0.12);
    for (let i = 0; i < 5; i++)
      box(q, M.gold, [k * 12.29, i * 1.47 - 2.82, 8.45], [1.08, 0.68, 0.15], 0.02, [0, 0, -k * 0.42]);
    beam(q, M.steel, [k * 12.66, -4.73, 12.05], [k * 12.66, 2.09, 6.32], 0.229);
    box(q, M.cream, [k * 11, -3.85, 7.16], [0.31, 0.095, 10.81], 0);
    for (let i = 0; i < 6; i++) box(q, M.cyan, [k * 10.3, -3.76, 2 + i * 1.88], [0.5, 0.19, 0.68], 0.04);
    for (let i = 0; i < 5; i++) box(q, M.dark, [k * 11.38, 0, 1.07 + i * 1.49], [0.38, 8.19, 0.42], 0.054);
    box(q, M.amber, [k * 9.01, 2.78, 1.08], [3.11, 0.37, 0.31], 0.08);
    beam(q, M.blue, [k * 10.91, -4.92, 11.5], [k * 5.8, -8.37, 0], 0.55);
  }
  box(q, M.light, [0, 3.93, 4.46], [12.09, 0.29, 1.07], 0.09);
  sign(group(q, [0, 4.91, 7.84]), s === -1 ? 'RESCUE  01' : 'RESCUE  02', 10.53, 1.22, M.red2);
  const sled = joint(group(q, [0, -2.89, 7.51]), 'LaunchSled');
  sled.userData.structural = true;
  box(sled, M.steel, [0, 0, 0], [7.17, 1.11, 8.6], 0.26);
  box(sled, M.blue, [0, 0.56, 0], [5.46, 0.51, 7.82], 0.11);
  const boat = group(sled, [0, 2.34, 0], [0, pi, 0]);
  boat.scale.setScalar(0.778);
  tender(boat, s === -1 ? M.red : M.blue);
}
function frigate(p) {
  // The cutter bow, connecting truss, launch deck, bridge and split engine block
  // are separate pressure sections. The underslung blue tanks feed the rescue deck.
  hull(
    p,
    [
      [-57.2, 3.43, 3.19, -1],
      [-52.06, 6.52, 4.35, -0.4],
      [-45, 9.56, 6.1],
      [-38, 10.81, 6.72],
      [-29.62, 10.81, 6.72],
    ],
    ['crcbs', 'crras', 'brccs', 'bcabs'],
    0.26,
    true,
  );
  const prow = group(p, [0, -0.82, -57.24], [0, pi, 0]);
  hatch(prow, 1.91);
  bumper(group(prow, [0, -2.22, 1.16]), 3.04, 2.78, 2.75);
  bridge(group(p, [0, 5.19, -44.01]), 12.86, 3.73, 7.9, 9, M.blue);
  watch(group(p, [0, 6.97, -33.46]), 0.55);
  for (const s of S) {
    windows(face(p, s, 11.05, 0.98, -35.85), 9.41, 1.34, 7);
    windows(face(p, s, 11.05, -1.48, -35.85), 9.41, 1.34, 7);
    const q = group(p, [s * 8.38, 0.18, -45.94], [0, s * 0.389, 0]);
    box(q, M.red, [s * 1.02, 0, 0], [1.75, 6.27, 10.84], 0.47);
    box(q, M.cream, [s * 1.82, 0, -0.71], [0.49, 6.41, 1.17], 0.12);
    box(q, M.cream, [s * 1.82, 0, 1.07], [0.49, 6.41, 0.43], 0.13);
    conduit(face(q, s, 2.07, -1.84, 0), 9.67, 0.127);
    vent(face(q, s, 2.02, 0.77, 3.32), 2.16, 2.55, 5);
    hoist(face(p, s, 11.08, 0, -30.65), 7.45, 0.85);
    rail(group(p, [s * 6.36, 6.943, -34], [0, H, 0]), 8, 0.99, 6);
    lights(group(p, [s * 4.13, 0.49, -54.04], [0, pi - s * 0.457, 0]), 0.43, 2);
    tank(group(p, [s * 5.74, -6.41, -37.49]), 1.79, 16.5, M.blue);
  }
  vent(group(p, [0, -6.98, -35.43], [H, 0, 0]), 5.4, 7.44);
  spine(p, -30, -14.53, 7.24, 4.52, 3, 0.46);
  hull(
    p,
    [
      [-15.01, 10.57, 6.67],
      [-10.81, 11.41, 7.3],
      [-1.52, 11.41, 7.3],
      [9.4, 11.41, 7.3],
      [16.36, 11.41, 7.3],
      [24.85, 9.18, 6.15],
    ],
    ['rrcas', 'ccrbs', 'bcras', 'ccbcs', 'rbcas'],
    0.23,
    true,
  );
  for (const s of S) {
    hangar(p, s);
    tank(group(p, [s * 4.11, -8.47, 2.53]), 2.66, 29.23, M.blue);
    pipe(
      p,
      M.brass,
      [
        [s * 4.11, -9.18, -12.38],
        [s * 4.11, -11.34, -9],
        [s * 4.11, -11.34, 14],
        [s * 4.11, -7.12, 18],
      ],
      0.24,
    );
  }
  orchard(group(p, [0, 7.5, -6.71]), 5.59, 13.14, 6);
  // Raked deckhouse with staggered galleries and a working navigation aerial.
  hull(
    p,
    [
      [0.83, 7.21, 1.27, 8.39],
      [5.49, 7.61, 4.13, 10.57],
      [13.87, 7.61, 4.13, 10.57],
      [18.08, 6.41, 2.55, 9.18],
    ],
    ['rrcbs', 'ccbbs', 'bbcas'],
    0.19,
    true,
  );
  bridge(group(p, [0, 14.61, 9.1]), 19.36, 4.61, 9.21, 14);
  mast(group(p, [-2.55, 19.21, 10.34]), 9.23);
  ball(p, M.blue, [4.53, 19.58, 8.72], [1.95, 1.77, 1.95]);
  for (const s of S) {
    windows(face(p, s, 7.78, 11.57, 9.69), 8.47, 1.38, 7);
    sign(face(p, s, 7.83, 9.53, 9.69), 'LONG VIGIL', 8.24, 1.63, M.blue);
    const block = group(p, [s * 14.04, 0.58, 18.75]);
    box(block, M.steel, [0, -0.69, 0.01], [8.52, 10.81, 9.46], 1.17);
    box(block, M.cream, [s * 2.47, -0.43, 0], [4.52, 11.21, 8.47], 0.83);
    hatch(face(block, s, 4.68, 0.26, 0), 2.78);
    watch(group(block, [0.02, 4.95, 0]), s * 1.55);
  }
  spine(p, 24.11, 31.38, 6.22, 4.81, 2, 0.48);
  hull(
    p,
    [
      [30.31, 11.16, 6.45],
      [35.11, 12.12, 8.57],
      [45.38, 12.12, 8.57],
      [50.41, 10.21, 7.22],
    ],
    ['rbras', 'crras', 'bbcas'],
    0.29,
    true,
  );
  for (const s of S) {
    hull(
      group(p, [s * 15.42, -0.94, 0]),
      [
        [29.18, 2.03, 3.82],
        [33.57, 4.93, 5.42],
        [45.57, 4.93, 5.42],
        [50.96, 4.13, 4.75],
      ],
      ['crras', 'rrcas', 'ccbds'],
      0.28,
      true,
    );
    sign(face(p, s, 20.66, -0.64, 39.49), 'FC  42', 8.76, 3.54, M.red);
    conduit(face(p, s, 20.66, -3.25, 39.49), 9.27, 0.121);
    hoist(face(p, s, 20.66, -0.86, 44.57), 6.03, 0.74);
    serviceDeck(p, s * 10.37, 7.53, -6.45, 6.22, 13.36);
    for (const z of [-11.64, -5.83, -1.4]) beam(p, M.steel, [s * 11.61, 5.55, z], [s * 13.05, 7.49, z], 0.12);
    hoist(face(p, s, 13.61, 5.83, -9.5), 3.37, 1.04);
    for (const k of S) {
      drive(p, s * 5.17, k * 3.93, 51.82, 3.4);
      box(p, M.steel, [s * 14.24, k * 6.06 - 0.93, 40.76], [3.35, 2.03, 12.86], 0.32).userData.structural =
        true;
      box(p, M.blue, [s * 17.86, k * 7.76 - 0.78, 40.76], [8.6, 0.32, 12.04], 0.12, [0, 0, s * k * 0.319]);
    }
    drive(p, s * 15.42, -0.94, 52.55, 3.79);
    vent(group(p, [s * 5.17, 8.85, 40.06], [-H, 0, 0]), 6.19, 8.64, 8);
    vent(group(p, [s * 5.17, -8.85, 40.06], [H, 0, 0]), 6.19, 8.64, 8);
    hatch(group(p, [s * 15.66, -6.59, 38.62], [H, 0, 0]), 2.39);
  }
  windows(group(p, [0, 0, 50.48]), 9.1, 1.15, 8);
  windows(group(p, [0, 9.58, 18.16]), 7.7, 1.22, 7);
  conduit(group(p, [0, 11.01, 18.16]), 8.36, 0.125);
  for (const s of S) vent(group(p, [0, s * 3.99, 50.46]), 2.11, 4.87, 10);
}

export function large(id) {
  const p = new T.Group();
  p.name = id === 'heavy' ? 'Iron Apron' : id === 'frigate' ? 'Long Vigil' : 'Seven Acres';
  if (id === 'heavy') heavy(p);
  else if (id === 'frigate') frigate(p);
  else if (id === 'freighter') freighter(p);
  else throw new RangeError('Unknown large ship class ' + id);

  return p;
}

function wheel(p) {
  const g = joint(group(p, [0, 0, 19.3]), 'HabitatWheel');
  const radius = 48.1;
  cyl(g, M.steel, [0, 0, 0], 15.1, 17.21, 'z', 24);
  for (const s of S) {
    ring(g, M.red2, [0, 0, s * 6.89], 15.22, 1.06);
    ring(g, M.dark, [0, 0, s * 6.44], 41.7, 1.49);
    ring(g, M.gold, [0, 0, s * 7.92], 42.3, 0.41);
  }
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12,
      arm = group(g, [0, 0, 0], [0, 0, a]);
    const hab = group(arm, [0, radius, 0]);
    if (i % 2 === 0) {
      for (const s of S) {
        box(arm, M.cream, [0, 27.87, 5.7 * s], [3.38, 29.63, 2.61], 0.54);
        beam(arm, M.red, [-1.3, 16, 5.7 * s], [-10.45, 41.02, s * 5.7], 0.84);
        beam(arm, M.red, [1.3, 16, 5.7 * s], [10.45, 41.02, s * 5.7], 0.84);
        box(arm, M.blue, [0, 31.42, 5.7 * s], [3.72, 4.21, 2.89], 0.25);
      }
      beam(arm, M.steel, [0, 15, -5.71], [0, 27, 5.71], 0.65);
      beam(arm, M.steel, [0, 27, 5.71], [0, 41, -5.71], 0.65);
    }
    box(hab, M.dark, [0, -0.39, 0], [25.72, 8.92, 16.93], 1.37);
    const m = [M.cream, M.blue, M.red, M.cream, M.blue, M.red2][i % 6];
    box(hab, m, [0, 0.13, 0], [22.91, 10.26, 18.48], 1.34);
    if (i % 3 === 0) {
      const greenhouse = group(hab, [0, 5.15, 0], [0, H, 0]);
      orchard(greenhouse, 6.89, 19.37, 5);
    } else {
      box(hab, i % 2 ? M.red : M.cream, [0, 5.96, 0], [20.74, 3.6, 15.57], 1.15);
      vent(group(hab, [3.38, 7.84, 0], [-H, 0, 0]), 8.28, 10.17, 5);
      tank(group(hab, [-5.34, 7.86, 0]), 2.02, 13.53, M.cream);
    }
    for (const s of S) {
      const wall = group(hab, [0, 0, s * 9.27], [0, s === 1 ? 0 : pi, 0]);
      windows(group(wall, [0, 1.09, 0]), 18.97, 1.77, 11);
      windows(group(wall, [0, -1.57, 0]), 18.97, 1.77, 11);
      box(wall, M.gold, [0, 3.01, 0.07], [12.67, 0.28, 0.28], 0.071);
      box(hab, M.steel, [s * 11.6, 0.46, 0], [1.26, 9.37, 19.04], 0.58);
      box(hab, M.signal, [s * 11.61, 5.16, 0], [0.78, 0.42, 1.06], 0.095);
    }
  }
}
function cargo(p, s) {
  // Heavy cassettes interchange on an exposed chassis. The replacement doors are unpainted.
  const q = face(p, s, 14.28, -1.84, -46.23);
  const colors = [M.red, M.blue, M.cream, M.red2, M.cream, M.red, M.blue, M.red2, M.blue, M.cream];
  for (const y of [-13, 0, 13]) box(q, M.dark, [0, y, 8.9], [80.94, 1.08, 19.1], 0.24);
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 15.74;
    box(q, M.steel, [x, 0, 9.19], [1.21, 27.03, 19.67], 0.29);
    for (const t of S) beam(q, M.steel, [x, t * 15.4, -1.61], [x, t * 12.85, 17.86], 0.57);
    if (!i) continue;
    for (const k of S) {
      const y = k * 6.44,
        u = x - 7.87;
      const m = colors[(2 * i + (k === 1 ? 1 : 0) + (s === 1 ? 4 : 0)) % 10];
      box(q, m, [u, y, 9.06], [14.09, 11.44, 17.06], 0.77);
      box(q, M.dark, [u, y, 17.74], [12.77, 9.98, 0.61], 0.27);
      box(q, m, [u, y, 18.11], [12.26, 9.47, 0.67], 0.24);
      for (const t of S) {
        box(q, M.steel, [u + t * 4.48, y, 18.54], [0.58, 9.41, 0.28], 0.057);
        box(q, M.gold, [u + t * 4.48, y - 3.23, 18.7], [1.05, 1.11, 0.36], 0.095);
      }
      if ((k === 1 && i % 2 === 1) || (k === -1 && i === 4))
        sign(group(q, [u, y + 0.46, 18.48]), '0' + (k === 1 ? i : i + 5), 5.04, 3.37, M.dark);
      else for (let t = -2; t <= 2; t++) box(q, m, [u + t * 1.5, y, 18.6], [0.72, 7.49, 0.43], 0.14);
    }
  }
}
function freighter(p) {
  hull(
    p,
    [
      [-145.5, 7.18, 5.92, -3.51],
      [-135.41, 15.93, 9.64, -1.77],
      [-123.05, 19.87, 13.31],
      [-111.37, 19.87, 13.31],
      [-103.84, 16.1, 11.6],
    ],
    ['brccs', 'rrras', 'bccra', 'crcbs'],
    0.42,
    true,
  );
  const bow = group(p, [0, -3.09, -145.64], [0, pi, 0]);
  hatch(bow, 3.47);
  for (const s of S) {
    lights(group(bow, [s * 4.67, 0.44, 0.11]), 0.82, 2);
    const q = face(p, s, 20.21, 0, -117.41);
    for (let i = -1; i < 2; i++) windows(group(q, [0, i * 3.86, 0]), 11.87, 1.93, 7);
    const fl = group(p, [s * 16.92, 0, -129.41], [0, s * 0.312, 0]);
    box(fl, M.cream, [s * 1.21, 0.17, 0], [1.28, 11.1, 10.34], 0.61);
    sign(face(fl, s, 1.9, 0.72, 0), '07', 7.47, 5.06, M.red);
  }
  bridge(group(p, [0, 7.66, -134.17]), 24.38, 4.76, 10.14, 13, M.red);
  bridge(group(p, [0, 13.56, -118.34]), 30.12, 5.67, 14.45, 16, M.blue);
  sign(group(p, [0, 14.32, -125.69], [0, pi, 0]), 'SEVEN ACRES', 17.09, 1.96, M.blue);
  mast(group(p, [5.34, 19.41, -115.92]), 13.2);
  ball(p, M.cream, [-6.68, 19.7, -116.63], [3.08, 3.31, 3.08]);
  spine(p, -104.44, -84.11, 10.08, 7.75, 3, 0.87);
  hull(
    p,
    [
      [-86.36, 14.66, 14.09],
      [-69.87, 15.8, 14.09],
      [-45.02, 15.8, 14.09],
      [-20.42, 15.8, 14.09],
      [-5.59, 13.16, 12.74],
    ],
    ['rcbcs', 'bbcbs', 'ccbcs', 'rrbcs'],
    0.34,
  );
  for (const s of S) {
    cargo(p, s);
    for (let i = 0; i < 2; i++) {
      orchard(group(p, [s * 8.89, 14.55, -66.28 + i * 39.2]), 8.06, 34.92, 7);
      tank(group(p, [s * 10.84, -16.81, -65.31 + i * 39.14]), 5.96, 37.54, s === 1 ? M.cream : M.blue);
    }
    rail(group(p, [s * 31.78, 11.67, -46.28], [0, H, 0]), 78.18, 1.48, 24);
    conduit(face(p, s, 32.873, -1.85, -46.28), 74.7, 0.244);
    for (let i = 0; i < 4; i++)
      tank(
        group(p, [s * 24.53, 12.57, -75.46 + i * 19.48]),
        3.79,
        17.23,
        [M.cream, M.blue, M.red, M.cream][i],
      );
    box(p, M.brass, [s * 1.15, -14.07, -46.32], [1.34, 1.26, 78.34], 0.39);
  }
  spine(p, -6.11, 62.9, 8.27, 7.03, 7, 0.87);
  wheel(p);
  hull(
    p,
    [
      [61.73, 16.71, 12.29],
      [71.22, 22.87, 15.55],
      [93, 22.87, 15.55],
      [107.34, 19.09, 14.57],
    ],
    ['crras', 'bccbs', 'ccras'],
    0.46,
    true,
  );
  // Two local workboats berth on the maintenance apron above the tank farm.
  for (const s of S) {
    const apron = group(p, [s * 10.68, 15.88, 80.63]);
    box(apron, M.steel, [0, 0.21, 0], [15.13, 1.86, 25.78], 0.68);
    box(apron, M.dark, [0, 1.13, 0], [13.76, 0.32, 24.13], 0.12);
    for (const t of S) {
      box(apron, M.gold, [t * 5.89, 1.34, 0], [0.45, 0.23, 22], 0.06);
      for (let j = 0; j < 5; j++) box(apron, M.cyan, [t * 6.63, 1.41, j * 5 - 10], [0.53, 0.37, 0.77], 0.12);
    }
    tender(group(apron, [0, 3.34, 0]), s === 1 ? M.blue : M.red);
    hoist(face(p, s, 23.36, 0.42, 72.49), 17.61, 1.51);
    conduit(face(p, s, 23.36, -6.68, 83.75), 17.04, 0.267);
    serviceDeck(p, s * 22.36, 1.12, 83.15, 5.47, 20.04);
    rail(group(p, [s * 16.87, 17.142, 80.63], [0, H, 0]), 23.14, 1.4, 10);
    serviceDeck(p, s * 17.89, 6.17, -117.03, 6.77, 11.11);
    const wall = face(p, s, 23.19, 0, 82.31);
    windows(group(wall, [0, 6.01, 0]), 20.36, 1.96, 12);
    windows(group(wall, [0, 3.26, 0]), 20.36, 1.96, 12);
    sign(group(wall, [0, -2.11, 0.182]), 'SEVEN ACRES', 19.96, 5.26, M.red);
    tank(group(p, [s * 12, -15.9, 83.67]), 5.67, 39.19, M.red2);
  }
  spine(p, 106.7, 118.34, 12.8, 10.61, 2, 1.08);
  hull(
    p,
    [
      [117.19, 21, 12.56],
      [122.13, 30.19, 14.8],
      [135.05, 30.19, 14.8],
      [139.28, 27.9, 14.01],
    ],
    ['rrbcs', 'ccras', 'rbbds'],
    0.46,
    true,
  );
  for (const s of S) {
    for (const k of S) {
      drive(p, s * 7.1, k * 6.79, 141.83, 6.04);
      drive(p, s * 20.61, k * 6.79, 141.83, 5.62);
      vent(group(p, [s * 10.14, k * 15.28, 128.75], [-k * H, 0, 0]), 14.02, 10.98, 8);
    }
    const fins = face(p, s, 30.34, 0, 128.41);
    box(fins, M.dark, [0, 0, 0], [10.4, 14.02, 3.63], 1.1);
    for (let j = -2; j <= 2; j++)
      box(fins, M.blue, [0, j * 3.53, 5.66], [15.01, 0.64, 10.38], 0.27, [-j * 0.081, 0, 0]);
  }
}

// Engraving follows the plating, even across the shaped shoulder break.
function access(p, q, r, kind) {
  const area = (m, u, v, w, h, z) => plate(p, m, crop(q, u, u + w, v, v + h), r * z, 0);
  if (kind === 0) {
    area(M.dark, 0.17, 0.17, 0.44, 0.24, 0.15);
    for (let i = 0; i < 4; i++) area(M.steel, 0.19, 0.184 + 0.053 * i, 0.39, 0.019, 0.24);
    area(M.gold, 0.678, 0.18, 0.119, 0.047, 0.175);
    area(M.steel, 0.678, 0.247, 0.119, 0.072, 0.158);
  } else if (kind === 1) {
    area(M.dark, 0.12, 0.11, 0.76, 0.047, 0.122);
    area(M.dark, 0.12, 0.84, 0.76, 0.047, 0.122);
    for (const u of [0.149, 0.753]) {
      area(M.steel, u, 0.078, 0.083, 0.11, 0.209);
      area(M.steel, u, 0.816, 0.083, 0.11, 0.209);
    }
  } else if (kind === 2) {
    area(M.dark, 0.1, 0.11, 0.219, 0.486, 0.174);
    area(M.steel, 0.117, 0.129, 0.184, 0.444, 0.236);
    area(M.black, 0.141, 0.155, 0.135, 0.109, 0.275);
    area(M.gold, 0.19, 0.473, 0.042, 0.05, 0.29);
  }
}
function hoist(p, h, w = 0.74) {
  for (const s of S) {
    box(p, M.steel, [(s * w) / 2, 0, 0.15], [w * 0.11, h, 0.18], 0);
    for (const k of S) box(p, M.dark, [(s * w) / 2, k * h * 0.41, 0.03], [0.31, 0.27, 0.3], 0);
  }
  const n = Math.min(12, Math.round(h / 0.46));
  for (let i = 0; i < n; i++)
    box(p, i % 3 === 0 ? M.gold : M.steel, [0, ((i + 0.5 - n * 0.5) * h) / n, 0.19], [w, 0.082, 0.11], 0);
}
function rail(p, w, h, posts) {
  p.userData.closeOnly = true;
  for (let i = 0; i <= posts; i++) cyl(p, M.steel, [(i / posts - 0.5) * w, h * 0.5, 0], 0.054 * h, h, 'y', 6);
  for (const k of [0.4, 1]) cyl(p, k === 1 ? M.gold : M.steel, [0, k * h, 0], 0.053 * h, w, 'x', 6);
}
function conduit(p, w, r) {
  for (const s of S) {
    const y = r * s * 1.56;
    const path = [
      [-0.5 * w, y, -r],
      [-0.48 * w, y, r * 2],
      [-0.44 * w, y, r * 2.6],
      [0.44 * w, y, r * 2.6],
      [0.48 * w, y, r * 2],
      [0.5 * w, y, -r],
    ];
    pipe(p, s === 1 ? M.steel : M.brass, path, r);
  }
  for (let i = 0; i < 5; i++)
    box(p, M.dark, [w * (i - 2) * 0.173, 0, r * 1.6], [r * 1.26, r * 6.1, r * 4.42], 0.23 * r);
}
function seams(p, w, d) {
  for (const s of S) {
    box(p, M.dark, [s * w * 0.28, 0, 0], [0.12, 0.074, d * 0.9], 0);
    box(p, M.steel, [s * w * 0.28, 0, d * 0.31], [0.39, 0.115, d * 0.061], 0);
    box(p, M.steel, [s * w * 0.28, 0, -d * 0.31], [0.39, 0.115, d * 0.061], 0);
  }
}
function serviceDeck(p, x, y, z, w, d) {
  const q = group(p, [x, y, z]);
  box(q, M.dark, [0, 0, 0], [w, 0.33, d], 0.067);
  box(q, M.steel, [0, 0.17, 0], [w * 0.94, 0.136, d * 0.93], 0.043);
  rail(group(q, [0, 0.23, -0.46 * d]), 0.94 * w, 1.16, 7);
  for (const s of S) rail(group(q, [0.464 * s * w, 0.23, 0], [0, H, 0]), 0.9 * d, 1.16, 4);
}
function roofGear(p, w, h, d) {
  const y = h * 1.057;
  seams(group(p, [0, y, 0]), w, d * 0.85);
  vent(group(p, [-0.123 * w, y + 0.017, -0.082 * d], [-H, 0, 0]), 0.171 * w, 0.38 * d, 5);
  const g = group(p, [0.11 * w, y, -0.092 * d]);
  cyl(g, M.dark, [0, 0.08, 0], 0.086 * w, 0.29, 'y', 12);
  cyl(g, M.steel, [0, 0.295, 0], 0.071 * w, 0.17, 'y', 12);
  box(g, M.gold, [0, 0.388, 0], [w * 0.098, 0.05, 0.17], 0);
  for (const s of S) {
    rail(group(p, [0.452 * w * s, 0.941 * h, 0], [0, H, 0]), d * 0.76, 0.71, 5);
    box(p, M.steel, [s * 0.44 * w, 0.981 * h, -0.41 * d], [0.49, 0.31, 0.57], 0.06);
    box(p, s === 1 ? M.cyan : M.signal, [s * 0.44 * w, 0.981 * h, -0.41 * d], [0.31, 0.19, 0.62], 0.05);
  }
  const front = group(p, [0, 0, -d * 0.495], [0, pi, 0]);
  box(front, M.steel, [0, h * 0.526, 0.018], [w * 0.754, 0.094, 0.119], 0);
  for (const s of S) {
    box(p, M.steel, [s * w * 0.494, h * 0.526, 0.019 * d], [0.111, 0.094, 0.616 * d], 0);
    box(front, M.steel, [s * w * 0.369, h * 0.526, -0.064], [0.143, h * 0.66, 0.245], 0);
    for (const k of S)
      box(p, M.steel, [s * w * 0.493, h * 0.526, k * 0.295 * d + 0.019 * d], [0.248, h * 0.64, 0.153], 0);
  }
}
