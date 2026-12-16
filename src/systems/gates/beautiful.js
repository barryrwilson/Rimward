// A pair of coiled mantles shelters a ring of luminous eggs. Both faces
// have nacre shells. Every surface is outside the flight cylinder.
import { BORE_RADIUS } from '../../game/gate-scale.js';
import { grow, growPlace, mix } from '../beautiful-places.js';

const { sin, cos, PI } = Math;
const tau = PI * 2;
const radial = (a, r, z) => [r * cos(a), r * sin(a), z];
const arch = (t) => Math.max(0, sin(PI * t));
const pearl = 0xffecd7,
  shell = 0xc4aadf,
  shade = 0x453064;
const mint = 0x4ffae5,
  honey = 0xffbb67,
  sea = 0x3c89ba;

function mantle(b) {
  // Work in units of one bore radius. A thin interior lip stays luminous
  // when seen from either system, even with the outer plates edge-on.
  for (const side of [-1, 1]) {
    const lip = (t) => radial(t * tau, 1.094 + 0.018 * sin(t * tau * 8), side * 0.087);
    b.tube(lip, 0.052, (t, v) => mix(shade, shell, 0.52 + 0.48 * cos(tau * v)), 128, 10);
    b.glow.tube((t) => radial(t * tau, 1.027, side * 0.087), 0.009, mint, 112, 5);
    b.glow.tube((t) => radial(t * tau, 1.071, side * 0.14), 0.006, honey, 112, 4);
  }
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) * tau) / 12;
    const side = i % 2 ? -1 : 1;
    const socket = radial(a, 1.226, side * 0.035);
    b.pearl(
      socket,
      [0.133, 0.133, 0.146],
      (t, v) => mix(shade, sea, 0.47 + 0.36 * sin(tau * v) + 0.16 * cos(PI * t)),
      14,
    );
    for (const face of [-1, 1]) {
      const point = radial(a, 1.224, face * 0.137);
      b.glow.pearl(point, [0.078, 0.078, 0.059], i % 3 === 1 ? honey : mint, 10);
      // Scalloped lips, tapering into long chevrons above each egg.
      const valve = (t, v) => {
        const h = arch(t),
          u = v * 2 - 1;
        return radial(
          a + 0.59 * (t - 0.5) + 0.09 * h * u,
          1.09 + h * (0.31 + 0.108 * u),
          face * (0.035 + h * (0.13 - 0.1 * u + 0.065 * cos(PI * u))) + 0.04 * side * sin(t * tau),
        );
      };
      b.sheet(valve, (t, v) => mix(mix(shade, shell, arch(t)), pearl, 0.72 * arch(v) + 0.24 * v), 18, 10);
      b.tube(
        (t) => valve(t, 1),
        (t) => 0.005 + 0.018 * arch(t),
        pearl,
        19,
        5,
      );
      b.glow.tube((t) => valve(t, 0.15), 0.007, i % 3 === 1 ? honey : mint, 18, 4);
    }
  }
  // Each long frond spirals back into a shorter return fold. Keep visible
  // windows between them to frame the surrounding stars.
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8,
      axial = i % 2 === 0;
    const reach = i % 4 === 0 ? 0.99 : axial ? 0.75 : 0.48;
    const d = i % 2 === 0 ? 1 : -1;
    const hood = (t, v) => {
      const u = 2 * v - 1,
        h = arch(t) ** 0.77;
      const edge = h * (0.18 + 0.04 * cos(PI * t)) * u;
      const theta = a - 0.38 + 0.86 * t + 0.16 * sin(t * tau) + edge;
      const r = 1.19 + reach * h + 0.09 * u * h + 0.05 * sin(tau * t);
      const z = d * (0.12 + 0.31 * sin(t * tau)) + 0.17 * h * (u * u - 0.58) + 0.027 * cos(4 * PI * u) * h;
      return radial(theta, r, z);
    };
    b.sheet(
      hood,
      (t, v) =>
        mix(
          mix(0x564186, 0x9daae5, v),
          pearl,
          0.07 + 0.76 * arch(t) ** 0.48 * arch(v) ** 0.8 + 0.13 * cos(8 * PI * v),
        ),
      32,
      16,
    );
    for (const v of [0, 0.5, 1]) {
      b.tube(
        (t) => hood(t, v),
        (t) => 0.004 + arch(t) * 0.022,
        v === 0.5 ? 0xffd1af : pearl,
        30,
        6,
      );
    }
    for (const v of [0.12, 0.91]) b.glow.tube((t) => hood(t, v), 0.006, v < 0.5 ? mint : 0xffb677, 32, 4);
    // A line of photophores bridges the gap between root and crest.
    for (let j = 0; j < 6; j++) {
      const t = 0.2 + j * 0.045;
      const p = hood(t, 0.035),
        r = 0.013 + 0.014 * arch(j / 6);
      b.glow.pearl(p, [r, r, r], j === 0 ? honey : mint, 7);
    }
    if (!axial) continue;
    for (const s of [-1, 1]) {
      const whisker = (t) =>
        radial(
          a - 0.25 + 0.82 * t + 0.07 * s * arch(t),
          1.23 + 0.58 * arch(t) + 0.11 * s * sin(t * tau),
          -0.24 * cos(t * tau) + s * 0.098,
        );
      b.glow.tube(whisker, (t) => 0.004 + 0.009 * arch(t), s === 1 ? sea : honey, 26, 4);
    }
  }
}

export const beautifulGate = {
  id: 'beautiful',
  mount(group) {
    return grow(() => {
      const field = growPlace('beautiful-mantle', mantle, 1.8, 0.025);
      field.group.scale.setScalar(BORE_RADIUS);
      group.add(field.group);
      const disposeMats = new Set(),
        disposeGeos = [];
      field.group.traverse((part) => {
        if (part.geometry) disposeGeos.push(part.geometry);
        if (part.material) disposeMats.add(part.material);
      });
      return {
        hull: field.group,
        field,
        updateLod: field.updateLod,
        disposeMats: [...disposeMats],
        disposeGeos,
      };
    });
  },
};
