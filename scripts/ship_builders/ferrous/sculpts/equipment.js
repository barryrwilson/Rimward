import { armour, block, box, c, drum, group, sides } from './iron.js';

// The same twin steps and central pike form the brass service badge on
// each forward bulkhead. Number of rungs denotes the class of vessel.
export function shield(g, y, z, span, rank = 2) {
  const p = group(g, 0, y, z, span);
  block(p, c.gunmetal, 0, 0, 0.06, 1.08, 1.48, 0.28);
  block(p, c.red, 0, 0, -0.05, 0.89, 1.41, 0.17);
  box(p, c.brass, 0, 0.085, -0.145, 0.06, 0.88, 0.035);
  box(p, c.brass, 0, 0.48, -0.155, 0.18, 0.18, 0.042).rotation.z = Math.PI * 0.25;
  for (const s of sides) {
    box(p, c.brass, 0.174 * s, 0.17, -0.145, 0.31, 0.07, 0.035).rotation.z = 0.36 * s;
    box(p, c.brass, 0.36 * s, 0, -0.15, 0.032, 1.28, 0.031);
  }
  for (let i = 0; i < rank; i++) {
    const y = -0.13 * i;
    for (const s of sides) box(p, c.brass, 0.14 * s, y, -0.15, 0.265, 0.055, 0.038).rotation.z = 0.36 * s;
  }
}

// A stepped cowl, black annular throat and luminous disk. Only the disk
// carries the engine tag so the packer extracts exactly one socket per bell.
export function nozzle(g, x, y, z, r) {
  const p = group(g, x, y, z, r);
  drum(p, c.coal, 0, 0, -0.81, 1.28, 1.28);
  drum(p, c.iron, 0, 0, -0.72, 1.32, 0.28);
  drum(p, c.slate, 0, 0, -0.36, 1.29, 0.2);
  drum(p, c.gunmetal, 0, 0, -0.23, 1.2, 0.41);
  drum(p, c.steel, 0, 0, -0.095, 1.15, 0.14);
  drum(p, c.black, 0, 0, -0.11, 1.075, 0.2);
  drum(p, c.engine, 0, 0, 0, 0.86, 0.09);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    box(
      p,
      i % 3 ? c.gunmetal : c.brass,
      1.04 * Math.cos(a),
      1.04 * Math.sin(a),
      -0.078,
      0.18,
      0.13,
      0.21,
    ).rotation.z = a;
  }
}

// Recessed glazed visor, shielded by a forward brow and flanked by
// paired warm identification lamps. All three layers follow the rake.
export function bridge(g, x, y, z, width, height, length, panes = 5) {
  const p = group(g, x, y, z);
  const row = (a, b, t) => [a * length, b * width, t * height, t * height];
  armour(p, [row(-0.5, 0.38, 0.22), row(-0.23, 0.5, 0.41), row(0.26, 0.49, 0.5), row(0.5, 0.34, 0.36)], {
    gauge: height * 0.045,
    quiet: true,
  });
  const h = 0.58 * height,
    front = -0.39 * length;
  block(p, c.black, 0, h, front + 0.135 * length, width * 0.86, height * 0.32, length * 0.4);
  box(p, c.glass, 0, h, front - 0.065 * length, width * 0.78, height * 0.235, length * 0.037);
  for (let k = 0; k < panes; k++) {
    const x = ((k - (panes - 1) * 0.5) * 0.74 * width) / panes;
    box(p, c.ice, x, h, front - 0.055 * length, (0.51 * width) / panes, 0.095 * height, 0.04 * length);
  }
  block(p, c.slate, 0, height * 0.801, front + 0.14 * length, width * 0.92, height * 0.16, length * 0.49);
  // Bolt the armoured shutters and narrow recognition stripe to the brow.
  const cap = group(p, 0, height * 0.881, -0.282 * length);
  cap.userData.closeOnly = true;
  box(cap, c.red, 0, 0, 0, width * 0.119, 0.047 * height, 0.338 * length);
  for (const a of sides) {
    block(cap, c.iron, a * width * 0.237, 0, 0, width * 0.326, height * 0.083, length * 0.328);
    box(
      cap,
      c.gunmetal,
      a * width * 0.291,
      height * 0.039,
      -0.024 * length,
      width * 0.147,
      height * 0.027,
      length * 0.164,
    );
    for (let i = 0; i < 4; i++)
      box(
        cap,
        c.ash,
        a * width * 0.291,
        height * 0.051,
        (i * 0.034 - 0.072) * length,
        width * 0.129,
        height * 0.018,
        length * 0.016,
      );
    box(
      cap,
      c.brass,
      a * width * 0.108,
      height * 0.042,
      -0.056 * length,
      width * 0.026,
      height * 0.024,
      0.132 * length,
    );
    box(
      p,
      c.slate,
      a * width * 0.209,
      height * 0.992,
      0.128 * length,
      width * 0.325,
      height * 0.089,
      0.175 * length,
    );
  }
  for (const side of sides) {
    box(
      p,
      c.cabin,
      side * width * 0.43,
      h,
      front - 0.05 * length,
      width * 0.06,
      0.12 * height,
      length * 0.09,
    );
    box(p, c.coal, side * width * 0.48, h, 0.035 * length, width * 0.092, height * 0.18, length * 0.54);
    for (let i = 0; i < panes; i++) {
      const a = -0.21 + ((i + 0.5) / panes) * 0.48;
      box(
        p,
        c.cabin,
        side * width * 0.523,
        h,
        a * length,
        width * 0.023,
        height * 0.075,
        (0.28 * length) / panes,
      );
    }
  }
}

export function arrays(g, y, z, s) {
  const p = group(g, 0, y, z, s);
  block(p, c.slate, 0, 0.065, 0, 0.41, 0.24, 0.35).userData.structural = true;
  drum(p, c.coal, 0, 0.4, 0, 0.064, 0.73, 'y').userData.structural = true;
  drum(p, c.steel, 0, 0.86, 0, 0.025, 0.7, 'y').userData.structural = true;
  box(p, c.ruby, 0, 1.2, 0, 0.062, 0.057, 0.062);
  for (let i = 0; i < 3; i++) {
    const w = 0.84 - 0.19 * i,
      y = 0.27 + 0.17 * i;
    block(p, c.gunmetal, 0, y, 0, w, 0.092, 0.133);
    for (const s of sides) {
      box(p, c.brass, w * s * 0.43, y, 0, 0.029, 0.08, 0.161);
      drum(p, c.iron, w * s * 0.33, y + 0.09, 0, 0.017, 0.19, 'y', 6);
    }
  }
}

export function locker(g, side, x, y, z, scale) {
  const p = group(g, x * side, y, z, scale);
  block(p, c.gunmetal, 0, 0, 0, 0.65, 0.65, 1.18);
  block(p, c.ash, 0.26 * side, 0, 0, 0.32, 0.59, 1.06);
  box(p, c.coal, 0.42 * side, 0, 0, 0.03, 0.48, 0.5);
  box(p, c.brass, 0.436 * side, 0, 0, 0.027, 0.361, 0.106);
  box(p, c.brass, 0.438 * side, 0, 0, 0.027, 0.11, 0.359);
  for (const s of sides) {
    box(p, c.slate, 0.42 * side, 0, s * 0.38, 0.05, 0.5, 0.067);
    box(p, c.brass, 0.435 * side, s * 0.16, s * 0.38, 0.04, 0.073, 0.092);
  }
}

// Cased heat exchanger with recesses instead of broad decorative wings.
export function cooler(g, x, y, z, w, h, d, fins = 7) {
  const p = group(g, x, y, z);
  block(p, c.gunmetal, 0, 0, 0, w, h, d);
  box(p, c.black, 0, 0.46 * h, 0, w * 0.73, 0.18 * h, d * 0.87);
  for (let i = 0; i < fins; i++) {
    const z = ((0.8 * (i + 0.5)) / fins - 0.4) * d;
    box(p, c.slate, 0, h * 0.57, z, 0.72 * w, h * 0.17, (d * 0.36) / fins).rotation.x = -0.26;
  }
  for (const s of sides) {
    box(p, c.ash, s * w * 0.405, 0.39 * h, 0, w * 0.074, h * 0.31, d * 0.875);
    box(p, c.red, s * w * 0.405, 0.49 * h, -d * 0.24, w * 0.093, h * 0.18, d * 0.17);
  }
}

// Closed twin housings on a fixed octagonal plinth.
export function watch(g, x, y, z, scale) {
  const p = group(g, x, y, z, scale);
  drum(p, c.gunmetal, 0, 0.04, 0, 0.51, 0.21, 'y');
  drum(p, c.steel, 0, 0.14, 0, 0.44, 0.06, 'y');
  block(p, c.slate, 0, 0.28, 0.006, 0.81, 0.3, 0.78);
  block(p, c.iron, 0, 0.405, 0.032, 0.64, 0.158, 0.6);
  box(p, c.red, 0, 0.484, 0.04, 0.105, 0.022, 0.46);
  for (const s of sides) {
    const u = s * 0.186;
    block(p, c.black, u, 0.276, -0.324, 0.274, 0.203, 0.26);
    drum(p, c.gunmetal, u, 0.27, -0.64, 0.072, 0.71);
    drum(p, c.slate, u, 0.27, -0.516, 0.098, 0.33);
    drum(p, c.iron, u, 0.27, -0.935, 0.086, 0.182);
    drum(p, c.black, u, 0.27, -1.02, 0.065, 0.032);
    box(p, c.cabin, s * 0.398, 0.28, 0.151, 0.034, 0.062, 0.17);
  }
}

// Sweep the ventral courses into the surrounding armour at both ends.
// The trailing grille is recessed between a pair of reinforced cheeks.
export function keel(g, y, z, width, depth, length) {
  const p = group(g, 0, y, z);
  p.rotation.z = Math.PI;
  const section = (t, w, h) => [length * t, width * w, depth * h];
  armour(
    p,
    [
      section(-0.5, 0.115, 0.125),
      section(-0.31, 0.355, 0.343),
      section(-0.145, 0.49, 0.453),
      section(0.046, 0.472, 0.421),
      section(0.226, 0.361, 0.388),
      section(0.31, 0.307, 0.331),
      section(0.5, 0.118, 0.122),
    ],
    { gauge: depth * 0.038, quiet: true, ribs: [1], belt: [4], cut: 0.65 },
  );
  const inlet = group(p, 0, depth * 0.421, length * 0.134);
  inlet.rotation.x = (0.033 * depth) / (0.18 * length);
  box(inlet, c.black, 0, 0, 0, width * 0.325, depth * 0.083, length * 0.152);
  for (const side of sides)
    box(inlet, c.iron, side * width * 0.187, 0, 0, width * 0.047, depth * 0.117, length * 0.161);
  for (let i = 0; i < 5; i++)
    box(
      inlet,
      c.slate,
      0,
      depth * 0.041,
      (i - 2) * length * 0.026,
      width * 0.282,
      depth * 0.06,
      length * 0.009,
    );
}
