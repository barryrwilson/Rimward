import * as T from 'three';
export * from '../../sculpt-primitives.js';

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

export function joint(o, role, phase = 0) {
  o.userData.joint = { role, phase };
  return o;
}
