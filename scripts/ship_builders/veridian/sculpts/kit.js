import * as T from 'three';
import { mesh } from '../../sculpt-primitives.js';
export * from '../../sculpt-primitives.js';

// Brushed plate and dichroic glass maps are applied by the in-game material.
const finish = (color, metalness = 0.52, roughness = 0.37) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const emit = (color, s = 1) =>
  new T.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: s,
    roughness: 0.19,
    metalness: 0.27,
  });
export const M = {
  hull: finish(0x485254, 0.54, 0.43),
  dark: finish(0x293438, 0.55, 0.43),
  black: finish(0x101a1f, 0.54, 0.46),
  rubber: finish(0x10161b, 0.08, 0.69),
  steel: finish(0x889697, 0.68, 0.35),
  alloy: finish(0xbdbeb6, 0.44, 0.43),
  white: finish(0xefece0, 0.37, 0.35),
  green: finish(0x205547, 0.49, 0.32),
  teal: finish(0x317965, 0.51, 0.34),
  brass: finish(0xb3925c, 0.74, 0.33),
  gold: finish(0xf2bb62, 0.67, 0.29),
  glass: new T.MeshPhysicalMaterial({
    color: 0x3b9573,
    transparent: true,
    opacity: 0.31,
    metalness: 0.21,
    roughness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    depthWrite: false,
    side: T.DoubleSide,
  }),
  optic: new T.MeshPhysicalMaterial({
    color: 0x397d72,
    metalness: 0.38,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.075,
    emissive: 0x08674c,
    emissiveIntensity: 0.75,
  }),
  mint: emit(0x72ffc2, 2.6),
  light: emit(0xeafff0, 3.3),
  emerald: emit(0x13f28a, 2.3),
  cyan: emit(0x57dafe, 2.1),
  amber: emit(0xffb352, 2.1),
  signal: emit(0xff4423, 2.8),
  engine: emit(0x52ffcc, 4.6),
};
for (const [key, m] of Object.entries(M)) m.name = key;

// Closed sections lofted along the spine. True chamfer profiles, hard creases and flush caps.
function loftGeometry(sections) {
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
  return g;
}
export function loft(p, m, sections) {
  return mesh(p, loftGeometry(sections), m);
}
export function block(
  p,
  m,
  pos,
  [w, h, d],
  cut = 0.18 * Math.min(w, h),
  bevel = 0.025 * Math.min(w, h, d),
  rot,
) {
  const b = Math.min(0.4 * Math.min(w, h, d), Math.max(0, bevel));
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
  const g = loftGeometry(core);
  // On small fittings remove the end bevels first, then the clipped corners.
  g.userData.retessellate = (lod, dims) => {
    if (dims[0] < [0.045, 0.12, 0.3, 1][lod]) return new T.BoxGeometry(w, h, d);
    if (b && dims[0] < [0.11, 0.28, 0.8, 2][lod])
      return loftGeometry([
        [-e, w, h, 0, f],
        [e, w, h, 0, f],
      ]);
    return g;
  };
  return mesh(p, g, m, pos, rot);
}
// Industrial hallmark, a cut chevron inside a survey hexagon.
const crest = new T.BufferGeometry();
{
  const verts = [],
    flat = (a, b, d) => {
      if ((b[0] - a[0]) * (d[1] - a[1]) < (b[1] - a[1]) * (d[0] - a[0])) [b, d] = [d, b];
      verts.push(...a, 0, ...b, 0, ...d, 0);
    };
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
}
const silk = finish(0xefeeda, 0.2, 0.46);
silk.side = T.DoubleSide;
silk.name = 'Hallmark';
silk.polygonOffset = true;
silk.polygonOffsetFactor = -1;
silk.polygonOffsetUnits = -1;
export function badge(p, pos, width, rot) {
  const obj = mesh(p, crest, silk, pos, rot);
  obj.scale.setScalar(width);
  return obj;
}
