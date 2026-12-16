// Freehold workshop primitives. Parts are authoring data only. The player
// sees indexed, vertex-coloured batches with one pivot per moving assembly.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const cream = 0xe3cda8,
  white = 0xfff1d5,
  red = 0xa94131,
  red2 = 0x812c25,
  blue = 0x517897,
  teal = 0x2f7476,
  steel = 0x8a9394,
  dark = 0x36414c,
  black = 0x141f29,
  rubber = 0x171c21,
  gold = 0xe5982d,
  brass = 0xc48948,
  green = 0x498741,
  lime = 0xa9c954;
export function basic(color, opacity = 1) {
  return { color, opacity, channel: opacity < 1 ? 'field' : 'light' };
}
export const amber = basic(0xffac48),
  light = basic(0xffedc9),
  cyan = basic(0x56e4ff),
  signal = basic(0xff3217),
  engine = basic(0xff7f24);

export function group(parent, pos, rot) {
  const o = new T.Group();
  if (pos) o.position.fromArray(pos);
  if (rot) o.rotation.set(...rot);
  if (parent) {
    o.far = parent.far;
    parent.add(o);
  }
  return o;
}
export function moving(g, name) {
  g.name = name;
  return g;
}
export function mesh(p, geometry, finish, pos, rot) {
  const part = group(p, pos, rot);
  part.geometry = geometry;
  part.finish = finish;
  return part;
}
export function box(p, m, pos, dims, b = 0, rot) {
  const r = p.far || b < 0.18 ? 0 : Math.min(Math.min(...dims) * 0.49, b);
  return mesh(p, r ? new RoundedBoxGeometry(...dims, 1, r) : new T.BoxGeometry(...dims), m, pos, rot);
}
export function cyl(p, m, pos, r, h, axis = 'y', n = 24, top = r) {
  const count = Math.min(n, p.far ? (r > 3 ? 10 : 6) : r > 3 ? 20 : r > 1 ? 12 : 8);
  const g = new T.CylinderGeometry(top, r, h, count);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  return mesh(p, g, m, pos);
}
export function ball(p, m, pos, r) {
  const o = mesh(p, new T.SphereGeometry(1, p.far ? 6 : 10, p.far ? 4 : 6), m, pos);
  if (typeof r === 'number') o.scale.setScalar(r);
  else o.scale.fromArray(r);
  return o;
}
export function ring(p, m, pos, r, t, axis = 'z', arc = Math.PI * 2) {
  const n = r > 20 ? 72 : r > 7 ? 36 : r > 2 ? 20 : 10;
  const g = new T.TorusGeometry(
    r,
    t,
    p.far ? 3 : 4,
    Math.max(5, Math.ceil(((n * arc) / (2 * Math.PI)) * (p.far ? 0.6 : 1))),
    arc,
  );
  if (axis === 'x') g.rotateY(Math.PI / 2);
  if (axis === 'y') g.rotateX(-Math.PI / 2);
  return mesh(p, g, m, pos);
}
export function beam(p, m, a, b, r) {
  const v = new T.Vector3(...a),
    w = new T.Vector3(...b),
    d = w.clone().sub(v);
  const item = box(p, m, v.lerp(w, 0.5).toArray(), [2 * r, d.length(), 2 * r]);
  item.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return item;
}
export function pipe(p, m, points, r) {
  if (p.far) return;
  const c = new T.CatmullRomCurve3(
    points.map((pt) => new T.Vector3(...pt)),
    false,
    'centripetal',
  );
  return mesh(p, new T.TubeGeometry(c, points.length * 2, r, 5, false), m);
}

// Numeric berth and survey markings share the paint batch and need no canvas.
const segments = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
export function mark(p, txt, pos, w, h, rot, color = white) {
  if (p.far) return;
  const g = group(p, pos, rot);
  g.scale.set(w / txt.length, h, 1);
  [...txt].forEach((char, i) => {
    const x = i - (txt.length - 1) * 0.5;
    const glyph = char === 'S' ? segments[5] : segments[Number(char)];
    for (const part of glyph) {
      const [dx, dy, horizontal] = {
        a: [0, 0.4, true],
        b: [0.31, 0.2],
        c: [0.31, -0.2],
        d: [0, -0.4, true],
        e: [-0.31, -0.2],
        f: [-0.31, 0.2],
        g: [0, 0, true],
      }[part];
      box(g, color, [x + dx, dy, 0], horizontal ? [0.69, 0.14, 0.014] : [0.153, 0.41, 0.014]);
    }
  });
}

// Each channel is written once, with a single index buffer. Avoid expanding
// indexed spheres, toruses or glazing into repeated vertices during merging.
export function batch(parts) {
  let count = 0,
    indexCount = 0;
  for (const { geometry: g } of parts) {
    count += g.attributes.position.count;
    indexCount += g.index?.count ?? g.attributes.position.count;
  }
  const positions = new Float32Array(count * 3),
    normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2),
    colors = new Float32Array(count * 3);
  const indices = count > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  const c = new T.Color();
  let base = 0,
    next = 0;
  for (const { geometry: g, finish: f } of parts) {
    const { position, normal, uv, color } = g.attributes;
    positions.set(position.array, 3 * base);
    normals.set(normal.array, 3 * base);
    if (uv) uvs.set(uv.array, 2 * base);
    c.set(f.color ?? f).multiplyScalar(f.opacity ?? 1);
    for (let j = 0; j < position.count; j++) {
      const k = 3 * (base + j);
      colors[k] = c.r * (color?.getX(j) ?? 1);
      colors[k + 1] = c.g * (color?.getY(j) ?? 1);
      colors[k + 2] = c.b * (color?.getZ(j) ?? 1);
    }
    if (g.index) {
      for (const index of g.index.array) indices[next++] = index + base;
    } else {
      for (let j = 0; j < position.count; j++) indices[next++] = j + base;
    }
    base += position.count;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(positions, 3));
  g.setAttribute('normal', new T.BufferAttribute(normals, 3));
  g.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  g.setIndex(new T.BufferAttribute(indices, 1));
  g.computeBoundingSphere();
  return g;
}

export function bake(root) {
  root.updateMatrixWorld(true);
  function frame(node) {
    const children = [],
      channels = new Map();
    const inv = new T.Matrix4().copy(node.matrixWorld).invert();
    const local = new T.Matrix4();
    function visit(item) {
      if (item !== node && item.name) {
        const child = frame(item);
        child.matrix = new T.Matrix4().multiplyMatrices(inv, item.matrixWorld);
        children.push(child);
        return;
      }
      if (item.geometry) {
        item.geometry.applyMatrix4(local.multiplyMatrices(inv, item.matrixWorld));
        const channel = item.finish.channel ?? 'paint';
        if (!channels.has(channel)) channels.set(channel, []);
        channels.get(channel).push(item);
      }
      item.children.forEach(visit);
    }
    visit(node);
    const batches = Array.from(channels, ([channel, parts]) => [channel, batch(parts)]);
    return { name: node.name, batches, children };
  }
  return frame(root);
}
