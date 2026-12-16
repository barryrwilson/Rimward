import * as T from 'three';
import { CONGREGATION as p } from '../../../../src/systems/congregation-paint.js';

const metal = (color, metalness = .43, roughness = .36) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const lamp = (color, emissiveIntensity, name = 'window') =>
  new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, name });
export const c = {
  ink: metal(p.midnight), hull: metal(p.indigo, .32), blue: metal(0x333e63),
  steel: metal(p.steel), silver: metal(p.silver, .56, .29), trim: metal(p.trim, .48),
  veil: metal(p.iris), foil: metal(0x696daa, .32, .27), satin: metal(0x9695cd, .4, .25),
  glass: new T.MeshStandardMaterial({ color: p.violet, transparent: true, roughness: .14 }),
  crystal: new T.MeshStandardMaterial({ color: p.pearl, transparent: true, roughness: .09 }),
  amethyst: lamp(p.violet, .47), amber: lamp(0xe89446, .86), candle: lamp(p.candle, 1.28),
  honey: lamp(0xc06b32, .58),
  engine: lamp(p.pearl, 3, 'engine'),
};

export const sides = [-1, 1];
export const rad = Math.PI / 180;
export const polar = (r, angle, z) => new T.Vector3(r * Math.cos(angle * rad), r * Math.sin(angle * rad), z);
export function frame(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
}
export function add(parent, mat, geo, keep = false) {
  const mesh = new T.Mesh(geo, mat);
  mesh.userData.structural = keep;
  parent.add(mesh);
  return mesh;
}
export function box(parent, mat, x, y, z, w, h, d, keep = false) {
  const m = add(parent, mat, new T.BoxGeometry(w, h, d), keep);
  m.position.set(x, y, z);
  return m;
}
export function beam(parent, mat, a, b, width, keep = false) {
  const v = b.clone().sub(a);
  const m = box(parent, mat, 0, 0, 0, width, width, v.length() + width * .5, keep);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), v.normalize());
  m.position.lerpVectors(a, b, .5);
  return m;
}
export function surface(parent, mat, build, keep = false) {
  function mesh(lod) {
    const pos = [], uv = [], idx = [];
    function vertex(v, u, t) {
      pos.push(...v.toArray());
      uv.push(u, t);
      return pos.length / 3 - 1;
    }
    function quad(a, b, c, d) {
      if (a !== b) idx.push(a, b, c);
      if (c !== d) idx.push(a, c, d);
    }
    build(lod, vertex, quad);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.setIndex(idx);
    geometry.computeVertexNormals();
    return geometry;
  }
  const geo = mesh(0);
  geo.userData.retessellate = mesh;
  return add(parent, mat, geo, keep);
}

// Turn a profile of [distance aft, radius] about the axis. Double back
// through the inside of each rim so the open ends have visible thickness.
export function turn(root, mat, profile, keep = false, detail = 32, start = 0, arc = 360) {
  return surface(root, mat, (lod, vertex, quad) => {
    const n = Math.max(2, Math.ceil(Math.max(8, detail >> lod) * arc / 360));
    const [z0] = profile[0], length = Math.max(.01, ...profile.map(([z]) => z - z0));
    const rows = profile.map(([z, radius]) => {
      if (!radius) return Array(n + 1).fill(vertex(polar(0, 0, z), .5, .5));
      const row = [];
      for (let i = 0; i <= n; i++) {
        row.push(vertex(polar(radius, start + arc * i / n, z), i / n, (z - z0) / length));
      }
      return row;
    });
    for (let j = 1; j < rows.length; j++) {
      const a = rows[j - 1], b = rows[j];
      for (let i = 0; i < n; i++) quad(a[i], a[i + 1], b[i + 1], b[i]);
    }
    if (arc < 360) {
      for (let i = 1; i < rows.length - 2; i++) {
        quad(rows[0][0], rows[i][0], rows[i + 1][0], rows[i + 1][0]);
        quad(rows[0][n], rows[i + 1][n], rows[i][n], rows[i][n]);
      }
    }
  }, keep);
}
export function rim(root, mat, z, r, depth, thickness = .08, keep = false, detail = 32) {
  const a = z - depth / 2, b = z + depth / 2;
  turn(root, mat, [[a, r - thickness], [a, r], [b, r], [b, r - thickness]], keep, detail);
}
export function drum(root, mat, z0, z1, r, keep = false, detail = 32) {
  turn(root, mat, [[z0, 0], [z0, r], [z1, r], [z1, 0]], keep, detail);
}

// A belt of chamfered shutters and studded ribs, leaving channels between
// the plates. Lamps are inset into the drum, independent of detail level.
export function bay(root, z0, z1, r, n, mat = c.hull, lit = true) {
  const d = z1 - z0;
  drum(root, c.ink, z0, z1, r * .96, true);
  rim(root, c.silver, z0 + d * .065, r * 1.018, d * .085, r * .14);
  rim(root, c.steel, z1 - d * .08, r, d * .14, r * .1);
  for (let i = 0; i < n; i++) {
    const a = 360 * i / n, f = frame(root);
    f.rotation.z = a * rad;
    const start = z0 + d * .13, end = z1 - d * .16;
    turn(f, i % 3 ? mat : c.blue, [
      [start, r * .86], [start, r * .965], [start + d * .065, r],
      [end - d * .085, r], [end, r * .965], [end, r * .86],
    ], false, n * 4, -160 / n, 320 / n);
    const w = r * 4 / n;
    const close = frame(f);
    close.userData.closeOnly = true;
    if (lit && (i % 2 === 0 || i % 5 === 0)) {
      // Recess the feet of the little windows far enough to meet even
      // the eight-sided distant silhouette. Give large hulls two stories.
      box(f, c.ink, r * .933, 0, z0 + d * .44, .187 * r, w, .483 * d);
      const count = n >= 14 ? 5 : 3;
      const pitch = .407 * d / count;
      for (let j = 0; j < count; j++) {
        const z = z0 + d * .44 + pitch * (j - (count - 1) / 2);
        const mat = [c.honey, c.amber, c.candle, c.amber][(i + j) % 4];
        if (count === 5) {
          box(f, mat, r * .931, .147 * w, z, r * .224, w * .323, pitch * .55);
          box(close, j % 3 ? c.honey : c.amber, r, -.221 * w, z, r * .086, w * .156, pitch * .52);
        } else {
          box(f, mat, r * .931, 0, z, r * .224, w * (j === 1 ? .68 : .44), pitch * .53);
        }
      }
      for (const s of sides) {
        box(close, c.steel, r * 1.006, s * w * .456, z0 + d * .446, r * .069, w * .139, d * .552);
        box(close, c.trim, r * 1.027, s * w * .36, z0 + d * .44, r * .024, w * .044, d * .47);
      }
    } else {
      box(f, c.steel, r * .944, 0, z0 + d * .54, .146 * r, w * .531, d * .58);
      for (let j = 0; j < 4; j++) {
        box(close, c.ink, r * 1.014, 0, z0 + d * (.58 + j * .061), r * .028, w * .416, .026 * d);
      }
    }
    const b = frame(root);
    b.rotation.z = (a + 180 / n) * rad;
    box(b, c.silver, r * .952, 0, z0 + d * .5, r * .143, w * .078, d * .96);
    box(b, c.trim, r * .951, 0, z0 + d * .8, r * .183, w * .19, d * .09);
  }
}

// A flared bell, dark recess and a disk named 'engine' for the packer.
// The disk's local +Z is the plume axis. Keep it unscaled.
export function drive(root, x, y, z, r) {
  const g = frame(root, x, y, z);
  turn(g, c.steel, [[-2.5*r, 0], [-2.5*r, .91*r], [-r, r], [-.68*r, r],
    [-.34*r, .84*r], [-.12*r, .86*r], [-.12*r, .5*r]], true, 16);
  drum(g, c.ink, -.34*r, 0, .8*r, true, 12);
  const disk = new T.CylinderGeometry(.57*r, .57*r, .05*r, 16);
  disk.rotateX(Math.PI / 2);
  disk.axis = 'z';
  add(g, c.engine, disk);
  rim(g, c.silver, -.18*r, .89*r, .16*r, .14*r, false, 16);
  rim(g, c.amethyst, -.045*r, .72*r, .07*r, .09*r, false, 16);
  for (let i = 0; i < 10; i++) {
    const fin = frame(g);
    fin.rotation.z = i * 36 * rad;
    box(fin, c.blue, r * .93, 0, -1.28*r, .23*r, .3*r, 1.21*r);
  }
}
