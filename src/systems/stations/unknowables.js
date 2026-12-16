// The Quiet. A central lens held between two poles, fed by six orbital
// nurseries. Keep the outer currents inside the existing docking cylinder.
import * as THREE from 'three';
import { makePlaceField } from '../unknowable-places.js';

export const UNKNOWABLES_STATION_PATH = true;
const { sin, cos, PI } = Math;
const orbit = (a, r, y) => [r * cos(a), y, r * sin(a)];

function quiet({ level, tau, cell, flux, filament, drift, pointStar, glow, cargo,
  ice, azure, lilac, sun, hot, white, lerp, pulse }) {
  cell([0, .17, 0], 1.06, ice, 2);
  // Latitude currents shear into braided loops around the large dark eye.
  for (let i = 0; i < 3; i++) {
    const path = (t) => {
      const a = tau * t;
      return orbit(a, 1.31 + .25 * i + .08 * cos(6 * a),
        .17 + (.68 - .13 * i) * sin(2 * a + i * tau / 3));
    };
    flux(path, i === 1 ? sun : ice, .088, .62, { fade: false, steps: 170, speed: .34 + i * .11 });
  }
  for (const sign of [-1, 1]) {
    const height = sign > 0 ? 4.92 : -3.92;
    const pole = (t) => [0, .17 + (height - .17) * t, 0];
    const tint = sign > 0 ? sun : ice;
    const cusp = pole(.58);
    cell(cusp, .4, tint, 1);
    for (const t of [.38, .75, .85]) cell(pole(t), t === .38 ? .21 : .113, tint, 0);
    flux(pole, tint, .086, .85, { speed: sign * .46, grains: 180 });
    // Counterwound spires rise through the pinched throat to each pole.
    for (let i = 0; i < 5; i++) {
      const stem = (t) => orbit(i * tau / 5 + sign * 3.7 * t,
        .95 * (1 - t) ** 1.48 + .29 * sin(2 * PI * t) ** 2, pole(t)[1]);
      flux(stem, i % 2 ? tint : azure, .079, .57, { threads: 3, grains: 56, speed: sign * .38 });
    }
    pointStar(pole(1), tint, .84);
    glow(cusp, tint, 2.3, .45);
  }

  // The inner exchange. Two ribbons cross over and under each other,
  // carrying small cells between the six outer chambers.
  for (const side of [-1, 1]) {
    const path = (t) => {
      const a = tau * t;
      return orbit(a, 3.43 + .44 * cos(3 * a + side * .56), .22 + side * .63 * sin(3 * a + .52));
    };
    const tint = side === 1 ? ice : sun;
    flux(path, (t) => lerp(azure, tint, .7 + .3 * cos(t * tau * 6)), .115, .88,
      { grains: 560, steps: 296, threads: 7, fade: false, speed: .69 * side });
    if (level === 0) {
      for (let j = 0; j < 24; j++) {
        const t = (j + side * .25) / 24;
        cargo.push({ p: path(t), route: [t, side, 0, 0], r: j % 4 ? .045 : .096, c: tint });
      }
    }
  }

  const rim = (a) => orbit(a, 4.73 - .24 * cos(6 * a), .22 + .35 * sin(6 * a));
  for (let i = 0; i < 6; i++) {
    const a = tau * i / 6;
    const tint = i % 2 ? ice : sun;
    // Twin families of field lines flare out from a spine and turn back
    // towards each other at one of the six dark cells on the perimeter.
    for (const side of [-1, 1]) {
      const y = side > 0 ? 2.93 : -2.23;
      const meridian = (t, offset = 0) => {
        const bend = pulse(t);
        return orbit(a + (1 - t) * .94 + offset * bend,
          4.49 * (1 - cos(t * PI / 2)) + bend * .25,
          .22 + (y - .22) * (1 - t) ** 1.86 + side * bend * (.23 + offset * 2.1));
      };
      const shade = (t) => lerp(side > 0 ? lilac : azure, tint, t * t);
      flux(meridian, shade, (t) => .09 + .075 * pulse(t), .76, { steps: 115, speed: .43 * side });
      for (const offset of [-.18, .23]) {
        filament((t) => meridian(t, offset), shade, .021, (t) => .7 * pulse(t), 120, -.26 * side);
      }
      if (!level) {
        for (let q = 1; q < 4; q++) {
          const p = meridian(.48 + q * .083);
          cell(p, .047 + q * .008, tint, 0);
        }
      }
    }
    cell(rim(a), .32, tint, 1, a);
    const sector = (t, dy = 0) => {
      const b = a + tau * t / 6;
      const p = rim(b);
      p[1] += dy * pulse(t);
      return p;
    };
    flux(sector, (t) => lerp(tint, i % 2 ? sun : ice, t), .085, .91,
      { steps: 108, speed: .37, grains: 145, fade: false });
    for (const s of [-1, 1]) {
      const path = (t) => sector(t, s * .37);
      filament(path, s > 0 ? white : azure, .04, .58, 86, -.43);
      drift(path, tint, 88, .13);
    }
    pointStar(sector(.5), i % 2 ? hot : ice, .53, .77);
  }
}

export function assembleUnknowablesStation(def, scheme) {
  const group = new THREE.Group();
  group.name = 'unknowables-station';
  if (def?.station?.position) group.position.fromArray(def.station.position);
  const field = makePlaceField('quiet-orbits', quiet, 6.15, .94);
  group.add(field.group);
  // The navigation beacon remains stationary while the nurseries turn.
  const lightMat = new THREE.MeshBasicMaterial({ color: scheme.light });
  const throat = new THREE.Mesh(new THREE.SphereGeometry(.58, 10, 8), lightMat);
  throat.position.y = 28.1;
  group.add(throat);
  const beaconMat = new THREE.MeshBasicMaterial({ color: scheme.beacon });
  return { group, ringGroup: field.group, lightMat, beaconMat, field };
}
