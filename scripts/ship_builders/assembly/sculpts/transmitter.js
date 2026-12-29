import { group, beam } from '../../sculpt-primitives.js';
import { m, keep, detail, tau, around, axle, block, shell, band } from './hardware.js';

// The stepped ceramic liner terminates in an actual engine face. The
// exporter reads each disk separately, with its transform and local axis.
function nozzle(root, x, y, r) {
  const p = group(root, [x, y, 5]);
  keep(shell(p, m.steel, [
    [-1.3, 0], [-1.3, .81*r], [-.65, r], [-.47, r], [-.33, .82*r],
    [-.07, .95*r], [-.07, .72*r], [-.28, .5*r],
  ], 16));
  keep(axle(p, m.ink, -.28, .82*r, .53));
  band(p, m.alloy, -.083, .98*r, .078, .2*r);
  band(p, m.glow, -.041, .765*r, .04, .11*r);
  keep(axle(p, m.drive, -.013, .586*r, .026));
  for (let j = 0; j < 10; j++) {
    const f = around(p, j * tau / 10);
    block(f, m.silver, .942*r, 0, -.57, .22*r, .28*r, .42);
    block(detail(f), m.gold, .93*r, 0, -.22, .23*r, .25*r, .15);
  }
}

// The report dish has a fixed profile across all generations. The orange
// sector is biased toward the dorsal side in its zero pose. The segmented
// shell and its two truss systems move together around the drive tube.
export function transmitter(parent, radius, engines) {
  const ring = [0, 0, .388, 0, .49, 0, .606][engines];
  const bell = engines === 1 ? .56 : engines === 2 ? .36 : engines === 4 ? .328 : .284;
  const throat = ring + bell + .07;
  keep(axle(parent, m.carbon, 3.485, throat, 1.31, 24));
  band(parent, m.alloy, 3.52, throat * 1.06, .16, .21);
  band(parent, m.sand, 3.82, throat * 1.07, .28, .21);
  band(parent, m.ink, 4.08, throat * 1.05, .15, .21);
  for (let i = 0; i < engines; i++) {
    const a = (i + (engines === 4 ? .5 : 0)) * tau / engines;
    nozzle(parent, ring * Math.cos(a), ring * Math.sin(a), bell);
  }
  const dish = group(parent);
  dish.userData.joint = { name: 'Report' };
  const n = engines > 2 ? 16 : 12;
  const mid = (throat + radius) / 2;
  const profile = [
    [3.23, .91*throat], [3.52, mid], [4.36, radius],
    [4.49, radius], [3.69, mid], [3.39, .91*throat], [3.23, .91*throat],
  ];
  for (let i = 0; i < n; i++) {
    const a = tau * i / n;
    const patch = i === n / 2 - 2;
    const metal = patch ? m.orange : i % 3 ? m.chalk : m.ivory;
    keep(shell(dish, metal, profile, n * 6, a, tau / n));
    const rib = around(dish, a);
    // On the concave face a narrow dark seam. On the back, deep ribs and
    // braced outriggers separate the dish from the last instrument drum.
    const hinge = [throat * .94, 0, 3.34];
    const knuckle = [mid, 0, 3.59];
    const edge = [radius * .993, 0, 4.417];
    beam(rib, m.steel, hinge, knuckle, .092);
    beam(rib, m.steel, knuckle, edge, .082);
    const close = detail(rib);
    beam(close, m.silver, [throat, 0, 3.39], [mid, 0, 3.7], .022);
    beam(close, m.silver, [mid, 0, 3.7], [radius * .99, 0, 4.477], .024);
    if (i % 2 === 0) {
      beam(rib, m.carbon, [throat * .9, 0, 2.87], edge, .044);
      beam(close, m.gold, [throat * .92, 0, 2.9], knuckle, .035);
      block(rib, m.carbon, radius, 0, 4.43, .139, .21, .245);
      block(close, m.glow, radius + .054, 0, 4.46, .056, .133, .124);
    }
    if (patch) {
      for (let k = 0; k < 3; k++) {
        const f = around(rib, .12 + k * .053);
        block(f, m.chalk, radius * .92, 0, 4.29, .19, .044, .1).rotation.y = -.76;
      }
    }
  }
  band(dish, m.carbon, 4.38, radius * 1.006, .137, .083, n * 6);
  band(dish, m.silver, 4.466, radius * 1.013, .059, .08, n * 6);
  band(dish, m.gold, 3.37, throat * 1.14, .12, .16);
}
