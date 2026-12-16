// The Quiet's gate is a hollow braid. Six lobes bend forward and back
// around the transit axis, with two long crests at the poles of the iris.
import { BORE_RADIUS } from '../../game/gate-scale.js';
import { makePlaceField, withPlaceRandom } from '../unknowable-places.js';

const { sin, cos, PI } = Math;
const radial = (a, r, z) => [r * cos(a), r * sin(a), z];

function iris({ level, cell, flux, filament, drift, pointStar, glow, pulse, lerp,
  tau, ice, lilac, azure, white, sun, hot }) {
  // Three units correspond to the signed-off bore radius. Even the small
  // satellite cells are wholly outside the rim of the transit channel.
  const spectrum = (a) => lerp(azure, ice, .55 + .45 * sin(3 * a));
  for (let i = 0; i < 3; i++) {
    const ring = (t) => {
      const a = tau * t;
      const phase = 6 * a + i * tau / 3;
      return radial(a, 3.39 + .16 * cos(phase), .36 * sin(phase));
    };
    flux(ring, i === 0 ? sun : (t) => spectrum(t * tau), .105, .94,
      { fade: false, steps: 330, speed: i ? .51 : -.62, grains: 430, threads: 8 });
  }
  for (let i = 0; i < 6; i++) {
    const a = PI / 2 + i * tau / 6;
    const crown = i % 3 === 0;
    const depth = i % 2 ? 1 : -1;
    const span = crown ? 1.68 : 1.04;
    const heart = radial(a, 3.67, .25 * depth);
    const tint = i % 2 ? sun : ice;
    cell(heart, crown ? .42 : .305, tint, crown ? 2 : 1, a);
    glow(heart, tint, 1.9, .42);

    // A cusp on a plane swept out of the ring. Each loop forks around
    // the cell, narrowing to a single gold-white point at the tip.
    const hood = (t, side) => {
      const b = pulse(t);
      const spread = side * .35 * b;
      return radial(a + (t - .5) * tau / 6 + .18 * sin(tau * t),
        3.45 + (span + spread) * b ** 2,
        depth * (.22 + .68 * sin(tau * t) + side * .74 * b * b));
    };
    for (const side of [-1, 1]) {
      const path = (t) => hood(t, side);
      const hue = (t) => lerp(side > 0 ? azure : lilac, tint, pulse(t) ** 3);
      flux(path, hue, (t) => .065 + .103 * pulse(t), .87,
        { steps: 148, threads: 7, grains: 182, speed: side * .52 });
      for (let j = 1; j <= (level ? 1 : 4); j++) {
        const offset = side * (1 - .16 * j);
        filament((t) => hood(t, offset), j % 2 ? hue : ice, .018,
          (t) => .53 * pulse(t), 133, .28 * j);
      }
      for (let j = 0; j < (level ? 1 : 3); j++) {
        const p = path((side === 1 ? .21 : .79) + .042 * side * j);
        cell(p, .105 - j * .024, j % 2 ? sun : ice, 0);
      }
    }
    const tip = hood(.5, 1);
    pointStar(tip, crown ? hot : white, crown ? .94 : .54);
    const seam = (t) => radial(a + (t - .5) * tau / 6,
      3.68 + .29 * cos(tau * t), depth * (.19 + .83 * pulse(t)));
    flux(seam, (t) => lerp(lilac, sun, t), .07, .83, { speed: -.45, threads: 3 });
    drift(seam, tint, 97, .13);
  }
}

export const unknowablesGate = {
  id: 'unknowables',
  mount(group) {
    return withPlaceRandom(() => {
      const field = makePlaceField('veil-iris', iris, BORE_RADIUS / 3);
      group.add(field.group);
      const disposeMats = [], disposeGeos = [];
      field.group.traverse((part) => {
        if (part.geometry) disposeGeos.push(part.geometry);
        if (part.material) disposeMats.push(part.material);
      });
      return { hull: field.group, field, updateLod: field.updateLod, disposeMats, disposeGeos };
    });
  },
};
