import { c, crest, group, mantle, shell, sides } from './enamel.js';
import { canopy, drive, gallery, iris, vanes } from './fittings.js';

// A closed seed with a single blue sensory slit under the bill. A flush
// elliptical payload hatch sits between the two rows of belly scales.
export function courier() {
  const root = group();
  const body = shell(root, [
    [-5, .06, .07], [-4.4, .86, .27], [-3, 1.65, .56], [-1, 2.18, .87],
    [1, 2.22, .98], [2.62, 1.78, .84], [3.75, 1.21, .6], [4.52, .87, .4],
  ], { detail: 32 });
  mantle(body, [-3.64, -1.67, .24, 1.87, 3.05, 3.99], { sweep: .42, shoulder: 81 });
  crest(body, -4.99, 4.19, v => 10 + 69 * Math.exp(-16 * v * v), .17);
  body.leaf(c.dim, -4.984, -4.86, -102, 102, .12);
  body.leaf(c.ivory, -4.95, -3.42, 104, 256, .113, { rows: 10, sweep: -.04 });
  body.leaf(c.gold, -4.92, 4.28, 174, 186, .079, { rows: 36 });
  for (const s of sides) {
    body.leaf(c.dim, -4.965, -3.22, 91 * s - 4, 91 * s + 4, .119, { rows: 14 });
    body.leaf(c.bronze, -4.94, 4.33, 85 * s - 2, 85 * s + 2, .112, { rows: 38 });
    body.leaf(c.gold, -4.82, 3.98, 98 * s - 1, 98 * s + 1, .073, { rows: 38 });
    for (let i = 0; i < 4; i++) {
      const z = -3.39 + 1.79 * i;
      body.leaf(i % 2 ? c.ink : c.ceramic, z, z + 1.74, s * 133 - 30, s * 133 + 30, .095,
        { sweep: .31, crown: .055 });
    }
    gallery(body, s, .5, 2.56, 7, 89, 6, .114);
    drive(root, s * .55, 0, 4.91, .47);
  }
  iris(root, 'down', 0, -1.1, -.03, .74, false);
  canopy(root, .87, -.83, .49, 2.65);
  vanes(root, .87, .51, 2.05, .14, .88, 1.96);
  return root;
}

// Each wing curls back around a pocket of empty space. Gold on the outer
// edge carries the leading eye line all the way to the raised control tips.
export function duelist() {
  const root = group();
  const body = shell(root, [
    [-5, .04, .042], [-3.33, .87, .34], [-1.67, 1.15, .58],
    [.1, 1.03, .71], [1.86, .7, .46], [3.9, .77, .34], [4.39, .62, .29],
  ]);
  mantle(body, [-3.45, -2, -.63, .61, 1.71, 2.79, 3.96], { sweep: .39 });
  crest(body, -5, 4.23, v => 8 + 67 * Math.exp(-18 * v * v), .126);
  crest(body, -4.88, 3.95, v => 8 + 23 * Math.sin(Math.PI * v), .085, true);
  for (const s of sides) {
    const wing = shell(root, [
      [-3.96, .13, .058, 0, s * .51], [-2.82, .96, .21, 0, s * 1.14],
      [-1.52, 1.34, .3, .09, s * 1.89], [-.1, 1.17, .34, .02, s * 2.58],
      [1.38, .73, .32, -.11, s * 3.12], [3.27, .4, .2, .02, s * 3.64],
      [4.96, .038, .044, .55, s * 4.16],
    ], { material: c.ink, detail: 22 });
    mantle(wing, [-3.12, -1.71, -.44, .74, 1.9, 3.03, 4.15],
      { top: 3, shoulder: 55, lift: .065, sweep: .4, trim: c.bronze });
    wing.leaf(c.ivory, -3.92, 4.61, 79 * s - 25, 79 * s + 25, .088, { rows: 40, keep: true });
    wing.leaf(c.gold, -3.91, 4.93, 84 * s - 5, 84 * s + 5, .12, { rows: 40 });
    wing.leaf(c.gold, -3.73, 4.91, -5, 5, .088, { rows: 39 });
    wing.leaf(c.dim, -.6, 1.8, -84 * s - 5, -84 * s + 5, .04, { rows: 14 });
    wing.leaf(c.bronze, -3.12, 4.4, 174, 186, .039, { rows: 32 });
    for (let i = 0; i < 5; i++) {
      const z = -2.98 + 1.27 * i;
      wing.leaf(c.ceramic, z, z + 1.19, 113, 245, .047, { sweep: .51 });
    }
    gallery(body, s, .38, 2.91, 9);
    drive(root, s * .39, 0, 4.62, .36);
  }
  canopy(root, .65, -1.08, .39, 2.2);
  vanes(root, .41, .31, 1.86, .115, .62, 2.36);
  return root;
}

// Inspection optics flank a forward collar. The side chambers connect only
// at their shoulders, leaving clear approaches to all three instruments.
export function acquisitor() {
  const root = group();
  const body = shell(root, [
    [-5, .22, .16], [-4.1, .95, .42], [-2.18, 1.26, .68], [.2, 1.04, .89],
    [1.68, .97, .77], [3.05, .74, .54], [3.92, .1, .12],
  ]);
  mantle(body, [-4.37, -2.68, -.91, .6, 1.97, 3.1]);
  crest(body, -4.96, 3.66, v => 11 + 55 * Math.exp(-12 * v * v), .155);
  crest(body, -4.94, 3.69, v => 31 - 20 * v, .082, true);
  for (const s of sides) {
    const shoulder = shell(root, [
      [-1.57, .21, .11, 0, s * .76], [-.72, 1.02, .34, .13, s * 1.22],
      [.82, 1.23, .42, .14, s * 1.42], [2.04, .87, .25, 0, s * 1.57],
      [2.79, .16, .06, -.04, s * 2.02],
    ], { material: c.slate, detail: 16 });
    shoulder.leaf(c.gold, -.97, 1.6, -7, 7, .042);
    const salon = shell(root, [
      [-3.21, .36, .36, -.18, s * 2.5], [-2.18, .68, .6, -.14, s * 2.5],
      [-.2, .85, .73, .04, s * 2.45], [1.6, .75, .69, .04, s * 2.37],
      [3.4, .59, .51, 0, s * 2.21], [4.48, .41, .38, 0, s * 2.15],
    ]);
    mantle(salon, [-2.91, -1.69, -.51, .71, 1.88, 3.03, 4.12], { sweep: .28, shoulder: 69 });
    crest(salon, -3.19, 4.28, v => 9 + 44 * Math.exp(-19 * v * v), .142);
    salon.leaf(c.ivory, -2.73, 3.86, 151, 209, .083, { keep: true });
    for (let i = 0; i < 4; i++) {
      const z = -2.45 + 1.43 * i;
      salon.leaf(c.ceramic, z, z + 1.3, 124 * s - 26, 124 * s + 26, .09, { sweep: .16 });
    }
    gallery(salon, s, -2.27, 3.65, 20, 91, 12, .12);
    gallery(salon, -s, -2.69, -.91, 6, 87, 9);
    iris(root, 'fore', s * 2.5, -.18, -3.26, .46);
    iris(root, s, s * 3.38, .06, .17, .49, false);
    drive(root, s * 2.15, 0, 4.94, .45);
  }
  iris(root, 'down', 0, -.99, -2.1, .92);
  iris(root, 'fore', 0, 0, -4.95, .235);
  canopy(root, .88, -.46, .46, 2.42);
  vanes(root, 2.29, .42, 1.5, .134, .91, 2.57);
  return root;
}
