import { c, crest, group, mantle, shell, sides } from './enamel.js';
import { bar, canopy, drive, gallery, iris, pavilion, vanes } from './fittings.js';

// The keel is brought up behind the galleries. Viewed from below, the
// overlapping fairings leave an ivory spine leading back to the drives.
function keel(body, cuts) {
  for (let i = 1; i < cuts.length; i++) {
    for (const s of sides) {
      const start = cuts[i - 1], end = cuts[i];
      body.leaf(i % 2 ? c.ink : c.ceramic, start, end - .031, 146 * s - 26, 146 * s + 26,
        .069, { sweep: .19, crown: .04 });
      body.leaf(c.bronze, end - .09, end - .046, 146 * s - 26, 146 * s + 26, .086,
        { sweep: .19, rows: 1, uv: .08 });
    }
  }
  crest(body, cuts[0], cuts.at(-1), v => 9 + 12 * Math.sin(v * Math.PI), .113, true);
}

// The heavy has two deep, hooded galleries. Each hood flares into the
// outer drive, leaving a slit between it and the lower jaw of the wedge.
export function hunter() {
  const root = group();
  const body = shell(root, [
    [-5, .31, .135], [-4.08, .79, .36], [-3, 1.19, .54], [-.85, 1.69, .91],
    [1.03, 1.92, 1.06], [2.34, 2, 1.04], [3.64, 1.72, .81], [4.57, 1.03, .49],
  ], { power: .68, detail: 32 });
  mantle(body, [-4.43, -3.21, -1.84, -.46, .72, 1.87, 2.98, 4.06],
    { shoulder: 72, sweep: .46, lift: .14 });
  crest(body, -5, 4.33, v => 10 + 64 * Math.exp(-19 * v * v), .188);
  keel(body, [-4.91, -3.63, -2.24, -.91, .34, 1.74, 3.06, 4.06]);
  body.leaf(c.lamp, -4.985, -4.84, 79, 281, .061);
  for (const s of sides) {
    gallery(body, s, -3.38, 3.52, 28, 103, 15, .092);
    const hood = shell(root, [
      [-3.67, .12, .1, .06, s * .81], [-2.53, .58, .23, .23, s * 1.22],
      [-.47, .85, .4, .4, s * 1.78], [1.46, .97, .52, .47, s * 2.22],
      [2.74, .94, .64, .19, s * 2.33], [3.77, .69, .55, 0, s * 2.19],
      [4.48, .46, .43, 0, s * 2.05],
    ], { material: c.ink, power: .7 });
    mantle(hood, [-3.24, -1.75, -.31, .96, 2.24, 3.28, 4.06],
      { shoulder: 77, sweep: .4, lift: .084 });
    hood.leaf(c.ivory, -3.66, 4.32, s * 84 - 13, s * 84 + 13, .092,
      { rows: 32, keep: true });
    hood.leaf(c.gold, -3.58, 4.31, s * 73 - 1.8, s * 73 + 1.8, .115, { rows: 32 });
    hood.leaf(c.bronze, -3.44, 4.29, -6, 6, .11, { rows: 32 });
    const jaw = shell(root, [
      [-3.84, .055, .07, -.19, s * .79], [-2.53, .46, .2, -.38, s * 1.26],
      [-.22, .78, .26, -.58, s * 1.75], [1.36, .77, .22, -.64, s * 2.01],
      [2.68, .57, .25, -.54, s * 2.23], [3.91, .28, .21, -.23, s * 2.14],
    ], { material: c.ceramic, detail: 18 });
    jaw.leaf(c.ivory, -3.77, 3.57, s * 108 - 24, s * 108 + 24, .061, { rows: 28 });
    jaw.leaf(c.bronze, -3.71, 3.65, s * 81 - 4, s * 81 + 4, .087, { rows: 28 });
    for (let i = 0; i < 5; i++) {
      const z = -1.96 + i * .91;
      const x = (1.45 + .21 * (z + 1.96)) * s;
      bar(root, c.bronze, x, -.18, z, .115, .97, .116).rotation.x = -.31;
      bar(root, c.lamp, x, -.56, z + .12, .141, .086, .154);
    }
    iris(root, 'down', s * 1.13, -.89, -.66, .37);
    drive(root, s * .63, 0, 4.97, .56);
    drive(root, s * 2.05, 0, 4.78, .46);
  }
  canopy(root, .99, -.75, .42, 2.04);
  vanes(root, 2.21, .5, 1.29, .2, 1.05, 2.55);
  return root;
}

// Recessed berth. The starboard side carries a service launch. On the
// opposite side the cradle is occupied by a sealed transfer container.
function berth(root, s, x, y, z, length) {
  const cheek = x * s;
  bar(root, c.black, cheek, y, z, .56, .61, length).userData.structural = true;
  for (const t of sides) {
    bar(root, c.bronze, cheek, y + t * .31, z, .85, .065, length + .04);
    bar(root, c.ivory, cheek + .39 * s, y + t * .32, z, .13, .09, length + .02);
    bar(root, c.gold, cheek, y, z + t * (length / 2), .72, .68, .056);
  }
  for (let j = 0; j < 8; j++) {
    bar(root, c.lamp, cheek + .285 * s, y + .22, z + (.44 - .125 * j) * length, .03, .042, length * .058);
  }
  if (s < 0) {
    bar(root, c.slate, cheek - .24, y - .069, z, .29, .4, length * .66);
    for (let i = -1; i <= 1; i++) {
      bar(root, c.bronze, cheek - .31, y - .07, z + i * .26 * length, .22, .41, .051);
    }
    return;
  }
  shell(root, [
    [z - .42 * length, .032, .045, y - .14, x + .39],
    [z - .19 * length, .18, .106, y - .08, x + .39],
    [z + .27 * length, .195, .15, y - .06, x + .39],
    [z + .38 * length, .12, .084, y - .06, x + .39],
  ], { material: c.ivory, detail: 12, keep: false });
  bar(root, c.black, x + .41, y - .185, z, .19, .13, .64 * length);
  bar(root, c.teal, x + .49, y, z - .1 * length, .15, .1, .19 * length);
  bar(root, c.ice, x + .49, y - .08, z + .34 * length, .1, .1, .04);
}

// Pavilion escort. A long, nearly straight run of windows hangs beneath
// a high continuous mantle, interrupted by the bay and signal rotundas.
export function escort() {
  const root = group();
  const body = shell(root, [
    [-5, .05, .037, -.14], [-3.91, .97, .38], [-2.44, 1.24, .61, .07],
    [-1.38, 1.28, .83], [.38, 1.25, .84], [2.67, 1.21, .81],
    [3.63, 1.05, .72], [4.65, .74, .43],
  ], { detail: 32, power: .68 });
  mantle(body, [-4.14, -2.87, -1.53, -.48, .48, 1.42, 2.35, 3.21, 4.16],
    { top: 4, shoulder: 81, sweep: .32 });
  crest(body, -5, 4.5, v => 7 + 67 * Math.exp(-18 * v * v), .148);
  keel(body, [-4.91, -3.54, -2.46, -1.43, -.47, .48, 1.46, 2.46, 3.38, 4.31]);
  for (const s of sides) {
    body.leaf(c.gold, -4.97, 4.31, s * 84 - 2.3, s * 84 + 2.3, .11, { rows: 40 });
    gallery(body, s, -4.25, -1.32, 19, 104, 11, .084);
    gallery(body, s, .7, 3.51, 24, 109, 12, .071);
    const rail = shell(root, [
      [-3.27, .13, .06, .06, s * 1.07], [-2.21, .33, .18, .21, s * 1.23],
      [-.56, .41, .24, .32, s * 1.35], [1.45, .38, .21, .31, s * 1.31],
      [3.02, .38, .32, .06, s * 1.16], [4.21, .21, .18, 0, s * .98],
    ], { material: c.ink, power: .68, detail: 18 });
    for (let j = 0; j < 10; j++) {
      const z = -2.96 + .67 * j;
      rail.leaf(j % 3 ? c.ceramic : c.slate, z, z + .63, 74 * s - 72, 74 * s + 72, .047,
        { sweep: .14, cols: 10, rows: 3 });
      rail.leaf(c.bronze, z + .6, z + .654, 74 * s - 72, 74 * s + 72, .055,
        { sweep: .14, cols: 10, rows: 1 });
      if (j > 5) iris(root, 'down', s * .73, -.91, z + .25, .15, j === 8);
    }
    rail.leaf(c.gold, -3.2, 3.81, 91 * s - 6, 91 * s + 6, .07, { rows: 36 });
    berth(root, s, 1.28, -.258, -.3, 1.91);
    for (let i = 0; i < 6; i++) {
      const z = .96 + i * .38;
      bar(root, c.bronze, s * 1.21, -.29, z, .11, .82, .046).rotation.x = -.13;
      bar(root, c.gold, s * 1.21, -.68, z + .052, .126, .084, .06);
    }
    drive(root, s * .37, .17, 4.98, .31);
    drive(root, s * .81, -.24, 4.8, .254);
  }
  canopy(root, .659, -3.43, .252, 1.01);
  pavilion(root, 0, .96, -1.96, .43);
  pavilion(root, .22, 1.02, 1.59, .238);
  vanes(root, .48, .49, 2.21, .088, .9, 1.93);
  return root;
}

// Four pairs of suspended vaults extend well below the main carapace.
// Each has a shielded transfer bridge, inspection ring and lower tug port.
function vault(root, s, z, index) {
  const x = s * (index === 0 ? 1.39 : 1.51);
  const pod = shell(root, [
    [z - .69, .36, .37, -.47, x], [z - .52, .66, .81, -.54, x],
    [z, .74, .91, -.55, x], [z + .52, .66, .81, -.54, x],
    [z + .68, .36, .46, -.47, x],
  ], { material: c.ceramic, detail: 16, power: .67 });
  pod.leaf(c.ink, z - .43, z + .43, 89 * s - 76, 89 * s + 76, .05, { cols: 10 });
  for (const t of sides) {
    const seam = z + t * .49;
    pod.leaf(c.gold, seam - .032, seam + .032, s * 105 - 86, s * 105 + 86, .036,
      { rows: 1, cols: 14, uv: .08 });
  }
  gallery(pod, s, z - .41, z + .41, 10, 116, 6, .075);
  iris(root, s, x + s * .88, -.53, z, .265, false);
  iris(root, 'down', x, -1.49, z, .22, index === 1);
}

// Catalog ark. A deep central hull and two ranks of sealed vaults sit under
// the continuous dorsal shell. The three paired drives carry its full beam.
export function ark() {
  const root = group();
  const body = shell(root, [
    [-5, .11, .09], [-4.31, 1.17, .49, .08], [-3.26, 1.8, .75, .13],
    [-2.13, 2.15, .89, .18], [-.4, 2.19, .99, .23], [1.62, 2.21, .97, .23],
    [2.91, 2.15, .94, .13], [3.81, 1.96, .73, .05], [4.6, 1.44, .51],
  ], { power: .68, detail: 32 });
  mantle(body, [-4.54, -3.49, -2.59, -1.78, -.97, -.16, .65, 1.46, 2.27, 3.08, 3.76, 4.32],
    { top: 5, shoulder: 83, sweep: .26, lift: .12 });
  crest(body, -5, 4.43, v => 8 + 68 * Math.exp(-16 * v * v), .175);
  const trunk = shell(root, [
    [-4.72, .14, .08, -.09], [-3.7, .84, .51, -.21], [-2.46, 1, .77, -.43],
    [-1.16, 1, .76, -.52], [2.25, 1.1, .81, -.46], [3.55, 1.03, .65, -.35],
    [4.58, .62, .37, -.23],
  ], { power: .65, detail: 16 });
  keel(trunk, [-4.55, -3.44, -2.38, -1.31, -.23, .87, 1.96, 3.04, 4.18]);
  for (const s of sides) {
    body.leaf(c.ivory, -4.95, 4.38, s * 85 - 5, s * 85 + 5, .124,
      { rows: 36, keep: true });
    body.leaf(c.gold, -4.72, 4.39, s * 80 - 1.6, s * 80 + 1.6, .147, { rows: 36 });
    gallery(body, s, -4.34, -2.88, 14, 101, 8, .08);
    for (let i = 0; i < 4; i++) vault(root, s, -1.94 + i * 1.394, i);
    berth(root, s, 1.01, -.42, -3.39, 1.22);
    pavilion(root, s * 1.23, 1.105, 1.82, .235);
    vanesAft(root, s);
    drive(root, s * .352, -.24, 4.99, .32);
    drive(root, s * 1.04, .185, 4.92, .352);
    drive(root, s * 1.69, -.046, 4.74, .304);
  }
  canopy(root, 1.067, -3.18, .286, 1.32);
  pavilion(root, 0, 1.384, -.9, .43);
  vanes(root, .48, .71, 2.28, .114, .92, 1.77);
  return root;
}

function vanesAft(root, s) {
  for (let i = 0; i < 5; i++) {
    const z = 3.06 + .15 * i;
    bar(root, c.slate, s * 1.35, -.61, z, 1.14 - .08 * i, .52 - .045 * i, .089).rotation.z = s * .18;
    bar(root, c.gold, s * 1.35, -.86 + .023 * i, z, 1.14 - .08 * i, .04, .091).rotation.z = s * .18;
  }
}
