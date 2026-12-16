import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import { readFileSync } from 'node:fs';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
const finish = (color, metalness = 0.36, roughness = 0.48) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const paint = (color) => finish(color, 0.29, 0.49);
const emit = (color, s = 1) =>
  new T.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: s,
    roughness: 0.27,
    metalness: 0.15,
  });
export const M = {
  red: paint(0xa94131),
  red2: paint(0x812c25),
  cream: paint(0xe3cda8),
  white: paint(0xfff1d5),
  blue: paint(0x517897),
  teal: paint(0x2f7476),
  gold: paint(0xe5982d),
  steel: finish(0x8a9394, 0.71, 0.36),
  dark: finish(0x36414c, 0.62, 0.4),
  black: finish(0x141f29, 0.5, 0.52),
  rubber: finish(0x171c21, 0.06, 0.78),
  brass: finish(0xc48948, 0.68, 0.38),
  green: finish(0x498741, 0.04, 0.8),
  lime: finish(0xa9c954, 0.04, 0.72),
  glass: new T.MeshPhysicalMaterial({
    color: 0x257585,
    transparent: true,
    opacity: 0.35,
    metalness: 0.15,
    roughness: 0.13,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
    depthWrite: false,
    side: T.DoubleSide,
  }),
  amber: emit(0xffac48, 1.6),
  light: emit(0xffedc9, 3.2),
  cyan: emit(0x56e4ff, 1.85),
  signal: emit(0xff3217, 2.7),
  engine: emit(0xff7f24, 4.5),
};
for (const [key, m] of Object.entries(M)) m.name = key;
function add(parent, o, pos, rot) {
  if (pos) o.position.fromArray(pos);
  if (rot) o.rotation.set(...rot);
  parent.add(o);
  return o;
}
export function group(p, pos, rot) {
  return add(p, new T.Group(), pos, rot);
}
export function mesh(p, g, m, pos, rot) {
  return add(p, new T.Mesh(g, m), pos, rot);
}
export function box(p, m, pos, dims, b, rot) {
  const size = Math.min(...dims);
  const r = Math.min(size * 0.49, b ?? size * 0.06);
  return mesh(p, r > 0 ? new RoundedBoxGeometry(...dims, 1, r) : new T.BoxGeometry(...dims), m, pos, rot);
}
export function cyl(p, m, pos, r, h, axis = 'y', n = 24, top = r) {
  const g = new T.CylinderGeometry(top, r, h, n);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.axis = axis;
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  return mesh(p, g, m, pos);
}
export function ball(p, m, pos, r) {
  const o = mesh(p, new T.SphereGeometry(1, 20, 12), m, pos);
  if (typeof r === 'number') o.scale.setScalar(r);
  else o.scale.fromArray(r);
  return o;
}
export function ring(p, m, pos, r, t, axis = 'z', arc = Math.PI * 2) {
  const g = new T.TorusGeometry(r, t, 8, Math.max(10, Math.ceil((54 * arc) / (2 * Math.PI))), arc);
  g.axis = axis;
  if (axis === 'x') g.rotateY(Math.PI / 2);
  if (axis === 'y') g.rotateX(-Math.PI / 2);
  return mesh(p, g, m, pos);
}
export function beam(p, m, a, b, r) {
  const v = new T.Vector3().fromArray(a),
    w = new T.Vector3().fromArray(b),
    d = w.clone().sub(v);
  const item = cyl(p, m, v.lerp(w, 0.5).toArray(), r, d.length(), 'y', 8);
  item.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return item;
}
export function pipe(p, m, points, r) {
  const c = new T.CatmullRomCurve3(
    points.map((pt) => new T.Vector3().fromArray(pt)),
    false,
    'centripetal',
  );
  return mesh(p, new T.TubeGeometry(c, points.length * 5, r, 8, false), m);
}

// Geometry stencils keep registration marks readable without a browser, font
// registration or an external texture. Helvetiker ships with Three.js.
const font = new FontLoader().parse(
  JSON.parse(
    readFileSync(new URL(import.meta.resolve('three/examples/fonts/helvetiker_bold.typeface.json')), 'utf8'),
  ),
);
export function mark(p, text, pos, w, h, rot, color = '#fff1cf') {
  const g = new T.ShapeGeometry(font.generateShapes(text, 1), 3);
  g.center();
  const size = g.boundingBox.getSize(new T.Vector3());
  g.scale(w / size.x, h / size.y, 1);
  return mesh(p, g, finish(color), pos, rot);
}

export function joint(o, role, phase = 0) {
  o.userData.joint = { role, phase };
  return o;
}
