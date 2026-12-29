// The Hegemony presses cut-corner armour around a dark structural shell.
// Faces are sampled from the same stations for plating, borders and stamps.
// Prows face -Z. Measurements in a station are HALF widths and heights.
import * as T from 'three';
import { FERROUS } from '../../../../src/systems/ferrous-paint.js';

const metal = (color, metalness = 0.52, roughness = 0.46) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const lamp = (color, emissiveIntensity, name = 'lamp') =>
  new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, name });
export const c = {
  iron: metal(FERROUS.iron),
  steel: metal(FERROUS.steel),
  coal: metal(FERROUS.dark, 0.34),
  gunmetal: metal(0x48515d),
  ash: metal(0x858d99),
  slate: metal(0x586370),
  black: metal(0x131821, 0.22, 0.65),
  red: metal(FERROUS.red, 0.27, 0.42),
  brass: metal(FERROUS.brass, 0.56, 0.32),
  white: metal(0xefe8d9, 0.24),
  glass: new T.MeshStandardMaterial({
    color: 0x72cffa,
    roughness: 0.07,
    metalness: 0.22,
    transparent: true,
    opacity: 0.35,
  }),
  cabin: lamp(0xffca84, 2.5),
  ruby: lamp(0xff3420, 3.4),
  ice: lamp(0x75ccff, 2.2),
  engine: lamp(0x96daff, 4.4, 'engine'),
};
export const sides = [-1, 1];
export const ship = () => new T.Group();
export function group(root, x, y, z, scale = 1) {
  const g = ship();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  root.add(g);
  return g;
}
function add(g, mat, geo, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  g.add(m);
  return m;
}
export function box(g, mat, x, y, z, w, h, d) {
  return add(g, mat, new T.BoxGeometry(w, h, d), x, y, z);
}
export function drum(g, mat, x, y, z, r, depth, axis = 'z', n = 12) {
  const geo = new T.CylinderGeometry(r, r, depth, n);
  geo.axis = axis;
  if (axis === 'z') geo.rotateX(Math.PI / 2);
  if (axis === 'x') geo.rotateZ(-Math.PI / 2);
  return add(g, mat, geo, x, y, z);
}

// Split into flat faces, with separate UVs so panel wear follows tapers.
// Keep the normal constant across the diagonal of planar panels.
function sheet(faces) {
  const geo = new T.BufferGeometry(),
    pos = [],
    uv = [],
    index = [];
  for (const pts of faces) {
    const base = pos.length / 3;
    pts.forEach((p, i) => {
      pos.push(...p.toArray());
      if (pts.length === 4) uv.push(+(i === 1 || i === 2), +(i >= 2));
      else {
        const angle = ((i + 0.5) * 2 * Math.PI) / pts.length;
        uv.push(0.5 + 0.5 * Math.cos(angle), 0.5 + 0.5 * Math.sin(angle));
      }
      if (i >= 2) index.push(base, base + i - 1, base + i);
    });
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function ring([z, w, h, y = 0, x = 0], cut) {
  // Only cut the shorter dimension so a wide deck keeps its flat centre.
  const k = Math.min(w, h) * cut;
  return [
    [w - k, h],
    [k - w, h],
    [-w, h - k],
    [-w, k - h],
    [k - w, -h],
    [w - k, -h],
    [w, k - h],
    [w, h - k],
  ].map(([a, b]) => new T.Vector3(a + x, b + y, z));
}
function join(a, b) {
  return a.map((p, i) => [p, a[(i + 1) % a.length], b[(i + 1) % a.length], b[i]]);
}
function skin(g, mat, rings) {
  const faces = [[...rings[0]].reverse(), rings.at(-1)];
  for (let i = 1; i < rings.length; i++) faces.push(...join(rings[i - 1], rings[i]));
  return add(g, mat, sheet(faces));
}

// Single cladding block with clipped corners and raked ends.
export function block(g, mat, x, y, z, w, h, d, edge = 0.07) {
  const e = Math.min(0.18 * Math.min(w, h), d * 0.21, edge);
  const rows = [
    [-d / 2, e],
    [e - d / 2, 0],
    [d / 2 - e, 0],
    [d / 2, e],
  ];
  const rings = rows.map(([dz, r]) => ring([dz + z, w / 2 - r, h / 2 - r, y, x], 0.45));
  const piece = skin(g, mat, rings);
  const full = piece.geometry;
  full.userData.retessellate = (lod) => {
    if (lod === 0) return full;
    if (lod === 1) {
      // Drop bevels without shortening the body. Sockets and crests
      // mate to the end faces at the same depth at every distance.
      const a = ring([z - d / 2, w / 2, h / 2, y, x], 0.45);
      const b = ring([z + d / 2, w / 2, h / 2, y, x], 0.45);
      return sheet([[...a].reverse(), b, ...join(a, b)]);
    }
    return new T.BoxGeometry(w, h, d).translate(x, y, z);
  };
  return piece;
}

const mix = (a, b, t) => a.clone().lerp(b, t);
function patch([a, b, c, d], u0, u1, v0, v1) {
  const p = (u, v) => mix(mix(a, b, u), mix(d, c, u), v);
  return [p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)];
}
function normal([a, b, , d]) {
  return b.clone().sub(a).cross(d.clone().sub(a)).normalize();
}
function lift(pts, depth) {
  const axis = normal(pts);
  return pts.map((p) => p.clone().addScaledVector(axis, depth));
}

// Each stamp is a shallow solid that intersects the plate below. Drop the
// smaller stamps as a family before simplifying the edge of their host plate.
function press(g, pts, mat, depth, trim = false) {
  const w = pts[0].distanceTo(pts[1]),
    h = pts[0].distanceTo(pts[3]);
  const u = Math.min(0.12, (depth * 0.48) / w),
    v = Math.min(0.12, (depth * 0.48) / h);
  const top = lift(patch(pts, u, 1 - u, v, 1 - v), depth);
  const piece = add(g, mat, sheet([top, ...join(lift(pts, -depth * 0.25), top)]));
  if (trim) piece.userData.closeOnly = true;
  return top;
}

const shades = [c.ash, c.iron, c.slate, c.iron, c.steel, c.ash, c.iron];
function servicePlate(g, surface, relief, i) {
  const stamp = (u, v, w, h, mat, r = 1) =>
    press(g, patch(surface, u, u + w, v, v + h), mat, relief * r, true);
  if (i % 3 === 0) {
    stamp(0.16, 0.26, 0.68, 0.54, c.black);
    for (let k = 0; k < 5; k++) stamp(0.18, 0.29 + k * 0.102, 0.64, 0.04, c.slate, 2);
  } else {
    stamp(0.17, 0.15, 0.54, 0.69, c.gunmetal);
    stamp(0.2, 0.175, 0.48, 0.64, shades[(i + 3) % 7], 1.5);
    stamp(0.55, 0.23, 0.095, 0.26, c.coal, 2);
    stamp(0.77, 0.48, 0.05, 0.32, c.steel);
    stamp(0.855, 0.48, 0.027, 0.32, c.steel);
  }
}

// Each pair of stations forms a discrete course. Tall shoulders receive
// lapped cheek plates. Deck stripes follow both taper and rake changes.
export function armour(
  g,
  rows,
  { cut = 0.46, gauge = 0.044, stripe = 0, belt = [], ribs = [], quiet = false } = {},
) {
  const rings = rows.map((row) => ring(row, cut));
  const hull = skin(g, c.coal, rings);
  hull.userData.structural = true;
  for (let i = 0; i < rings.length - 1; i++) {
    const rib = ribs.includes(i),
      red = belt.includes(i);
    const depth = gauge * (rib ? 1.75 : 1);
    join(rings[i], rings[i + 1]).forEach((face, axis) => {
      const flank = axis === 2 || axis === 6;
      const top = axis === 0;
      const k = i + Math.min(axis, 8 - axis);
      const mat = red ? c.red : rib ? c.slate : shades[k % 7];
      const gap = Math.min(0.035, (gauge * 0.22) / face[0].distanceTo(face[3]));
      const plate = (a, b, finish, h = 1) => press(g, patch(face, a, b, gap, 1 - gap), finish, depth * h);
      if (top && stripe) {
        const a = 0.5 - stripe / 2;
        plate(0.005, a - 0.008, mat);
        const band = plate(a, 1 - a, c.red, 1.18);
        plate(1 - a + 0.008, 0.995, mat);
        for (const u of [0.04, 0.91])
          press(g, patch(band, u, u + 0.05, 0.01, 0.99), c.brass, gauge * 0.14, true);
      } else if (flank && !rib && !quiet) {
        const left = axis === 2;
        const cheek = plate(left ? 0.01 : 0.62, left ? 0.38 : 0.99, mat);
        if (i % 3 === 1) {
          // A recessed latch with its paired safety pins and a run of
          // tiny stencil bars on the adjoining service door.
          press(g, patch(cheek, 0.29, 0.71, 0.16, 0.45), c.coal, gauge * 0.17, true);
          for (const v of [0.205, 0.331])
            press(g, patch(cheek, 0.33, 0.67, v, v + 0.052), c.steel, gauge * 0.29, true);
          for (const v of [0.641, 0.736, 0.786])
            press(g, patch(cheek, 0.42, 0.59, v, v + 0.026), c.white, gauge * 0.12, true);
        }
        const skirt = plate(left ? 0.6 : 0.01, left ? 0.99 : 0.4, shades[(k + 1) % 7], 0.87);
        if (i % 2 === 0) {
          for (const t of [0.074, 0.849])
            press(g, patch(skirt, 0.114, 0.866, t, t + 0.056), c.gunmetal, gauge * 0.145, true);
        }
        const well = plate(left ? 0.405 : 0.42, left ? 0.58 : 0.595, c.black, 0.18);
        for (let n = 0; n < 3; n++) {
          const a = 0.12 + n * 0.18;
          press(g, patch(well, 0.29, 0.71, a, a + 0.13), k % 3 ? c.gunmetal : c.cabin, gauge * 0.25, true);
        }
      } else {
        const surface = plate(0.009, 0.991, mat);
        if (quiet) return;
        if (rib) {
          press(g, patch(surface, 0.02, 0.98, 0.18, 0.3), c.steel, gauge * 0.26, true);
          press(g, patch(surface, 0.02, 0.98, 0.65, 0.91), c.gunmetal, gauge * 0.34, true);
        } else if (axis === 1 || axis === 7) {
          if (i % 2 === 0) servicePlate(g, surface, gauge * 0.15, i);
          else {
            const u = axis === 1 ? 0.79 : 0.07;
            press(g, patch(surface, u, u + 0.14, 0.01, 0.99), c.red, gauge * 0.17, true);
          }
        } else if (top && k % 2) servicePlate(g, surface, gauge * 0.18, k);
      }
    });
  }
}
