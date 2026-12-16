// All four landmarks are expressed in the fleet's magnetic field primitives.
// Y is vertical. Use the same paths at a distance so each silhouette survives.
const { sin, cos, PI } = Math;

function around(y, r, a) {
  return [r * cos(a), y, r * sin(a)];
}

// A ruptured string of cells. Two groups still carry a coherent field,
// but the magnetic arches have unspooled at the fracture.
export function wreck(kit) {
  const {
    cell,
    flux,
    drift,
    filament,
    pointStar,
    glow,
    add,
    polar,
    pulse,
    lerp,
    tau,
    ice,
    azure,
    lilac,
    sun,
    hot,
    white,
    level,
  } = kit;
  for (const side of [-1, 1]) {
    const blueSide = side < 0;
    const spine = (t) => [
      side * (0.81 + 4.06 * t),
      side * (1.47 * t * t - 1.01) + 0.22 * sin(5 * t),
      side * (0.61 + 0.84 * sin(4.4 * t)),
    ];
    const tint = (t) => lerp(blueSide ? ice : sun, blueSide ? azure : lilac, t);
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      const center = spine(t);
      const radius = 0.44 - 0.31 * t;
      cell(center, radius, tint(t), i === 0 ? 2 : 1, t * 7);
      if (i > 0) pointStar(spine(t - 0.085), tint(t), 0.33 + radius * 0.65, 0.84);
    }

    // Keep the torn ends broad, with contrails twisting into the breach.
    for (let i = 0; i < 6; i++) {
      const a = (tau * i) / 6;
      const line = (t) =>
        add(
          spine(t),
          polar(0, (0.71 + 0.64 * pulse(t)) * (1 - t), a + side * 2.45 * t + 0.28 * sin(a + 10 * t)),
        );
      flux(line, tint, (t) => 0.08 + 0.19 * (1 - t), 0.93, { steps: 92, threads: 4, speed: -0.6 });
      const tear = line(0);
      const tail = (t) =>
        add(tear, [
          -side * (1.27 + 0.54 * cos(a)) * t,
          side * (0.74 + 1.14 * cos(a)) * t + 0.18 * sin(7 * t),
          (2 * sin(a) - side) * t,
        ]);
      const fire = (t) => lerp(tint(0), blueSide ? lilac : hot, t);
      filament(
        tail,
        fire,
        (t) => 0.11 * (1 - t),
        (t) => 1.38 * (1 - t),
        60,
        1.16,
      );
      drift(tail, fire, 114, 0.44, 1.42, 0.96);
      if (i % 2 === 0) pointStar(tear, fire(0.4), 0.86);
    }
    // The surviving half of an outer loop is bent out of the old plane.
    for (const sign of [-1, 1]) {
      const arc = (t) =>
        add(
          spine(t),
          polar(
            -side * 0.67 * (1 - t),
            (1 - t) * (1.41 + 1.96 * pulse(t)),
            0.64 * side + 1.26 * t + (sign * PI) / 2,
          ),
        );
      flux(arc, tint, 0.15, 1.12, { steps: 142, grains: 225, speed: -1.2 });
      pointStar(arc(0.31), tint(0.31), 0.96);
    }
    glow(spine(0), tint(0), 2.26, 0.49);
  }

  // The eight orbiting fragments keep the same offsets when LOD changes.
  const offsets = [
    [-0.18, 0.08, 0.27],
    [0.29, -0.08, -0.12],
    [-0.26, 0.03, 0.36],
    [0.17, 0.07, 0.14],
  ];
  for (const sign of [-1, 1]) {
    const scatter = (t) => [
      sign * (1.68 * t - 0.14) + 0.71 * sin(t * 6),
      sign * (0.62 + 2.74 * t),
      0.68 * sin(4 * t) - sign * t,
    ];
    const hue = sign > 0 ? hot : ice;
    for (let j = 0; j < 4; j++) {
      const p = add(scatter((j + 0.55) / 4), offsets[sign > 0 ? j : 3 - j]);
      cell(p, 0.21 - 0.042 * j, hue, 0);
      glow(p, hue, 0.82, 0.72);
      if (!level) drift((t) => add(p, [sign * t * 0.39, sign * t * 0.52, t * 0.32]), white, 46, 0.23);
    }
    drift(scatter, hue, 284, 0.74, 1.12);
    for (let i = 0; i < 3; i++) {
      const line = (t) =>
        add(scatter(t), polar(0.21 * i * t, (0.16 + 0.16 * i) * pulse(t), i * 2.1 + 3.23 * t));
      filament(line, hue, 0.054, (t) => 0.7 * (1 - t) ** 2, 67, 1.18);
    }
  }
}

// A signal source suspended between the tips of four rising streams.
// As the column climbs, each outgoing wavefront opens a little wider.
export function beacon(kit) {
  const {
    cell,
    flux,
    filament,
    pointStar,
    drift,
    glow,
    lerp,
    pulse,
    tau,
    cool,
    blue,
    ice,
    milk,
    white,
    sun,
  } = kit;
  for (let i = 0; i < 5; i++) {
    const y = -4.08 + 0.66 * i;
    cell([0, y, 0], 0.16 + i * 0.07, lerp(blue, ice, i / 4), 1, y);
  }
  const source = [0, 1.42, 0];
  const solar = (t) => lerp(blue, ice, t);
  for (let i = 0; i < 4; i++) {
    const a = (tau * i) / 4 + 0.38;
    const petal = (t, offset = 0) =>
      around(
        -4.92 + 6.63 * t,
        0.79 * pulse(t) + 2.08 * t * t + offset * pulse(t),
        a + 1.45 * (1 - t) + 0.34 * sin(5 * t),
      );
    flux(petal, solar, (t) => 0.09 + 0.22 * pulse(t), 1.16, { steps: 142, threads: 6 });
    flux((t) => petal(t, 1.13), cool, 0.13, 0.81, { steps: 126, threads: 4 });
    const pole = petal(1);
    cell(pole, 0.25, ice, 1, a);
    pointStar(petal(0.96), ice, 0.96);
    const spark = (t) =>
      around(1.42 + 0.29 * (1 - t) - 0.75 * pulse(t), 2.08 * (1 - t), a + 0.34 * sin(5) + 0.74 * t);
    flux(spark, (t) => lerp(ice, white, t), 0.13, 0.98, { steps: 71, threads: 4 });
    const beam = (t) => around(-1.45 + 6.42 * t, (0.12 + 0.23 * pulse(t)) * (1 - t), a + 4.57 * t);
    flux(beam, (t) => lerp(ice, sun, t), 0.095, 1.07, { steps: 87, threads: 3, speed: 1.76 });
  }
  cell(source, 0.56, sun, 2);
  // Bright longitudinal pulses bridge the dark gap above the lower pearls.
  for (let i = 0; i < 6; i++) {
    const stem = (t) => around(-2.24 + 3.78 * t, 0.16 + 0.44 * pulse(t), (i * tau) / 6 + t * 3.7);
    flux(stem, (t) => lerp(blue, ice, t), 0.135, 0.85, { steps: 74, threads: 3, speed: 1.62 });
  }
  pointStar([0, 2.02, 0], white, 1.58);
  pointStar([0, 4.91, 0], sun, 0.62);
  glow(source, sun, 2.24, 0.75);

  for (let wave = 0; wave < 3; wave++) {
    const radius = 1.13 + 1.17 * wave;
    const hue = (t) => lerp(sun, milk, 0.51 + 0.46 * cos(tau * 4 * t));
    const ring = (t, spread = 0) =>
      around(
        2.43 + 0.77 * wave + radius * (-0.085 * sin(tau * t) + 0.023 * cos(4 * tau * t)) + spread,
        radius + spread * 2,
        tau * t + 0.09 * wave,
      );
    flux(ring, hue, 0.096, 0.91 - wave * 0.13, { fade: false, steps: 152, threads: 4, speed: 1.37 });
    filament((t) => ring(t, 0.089), ice, 0.026, 0.54, 168, 0.81);
    drift(ring, sun, 186, 0.32);
    for (let j = 0; j < 4; j++) pointStar(ring(0.083 + j / 4 + 0.057 * wave), wave === 1 ? ice : sun, 0.55);
  }
}

// A memory lattice held in two crossing arches. Inward folds split around
// the great central pearl and meet again under a single white-gold focus.
export function monument(kit) {
  const { cell, flux, sheet, filament, pointStar, glow, lerp, tau, pulse, ice, lilac, blue, sun, white } =
    kit;
  const dawn = (t) => lerp(lilac, sun, t);
  for (let i = 0; i < 4; i++) {
    const azimuth = (tau * i) / 4 + 0.32;
    const arch = (t, offset = 0) => {
      const drape = pulse(t) ** 0.74;
      const radius = drape * (2.71 + 0.38 * cos(5 * t) + offset);
      return around(-4.84 + 9.68 * t, radius, azimuth + 0.3 * sin(4 * t));
    };
    const tracery = (t) => lerp(blue, ice, pulse(t));
    flux(arch, dawn, 0.18, 0.98, { steps: 152, grains: 215, threads: 6, speed: 0.31 });
    flux((t) => arch(t, -0.64), tracery, 0.134, 0.81, { steps: 116, speed: -0.38, threads: 4 });
    sheet(
      (t, v) => arch(t, 0.31 * (v - 1)),
      dawn,
      (t) => 0.53 * pulse(t),
      89,
      6,
      0.26,
    );
    for (const t of [0.29, 0.71]) {
      cell(arch(t), 0.24, dawn(t), 1, azimuth);
      pointStar(arch(t, -0.3), dawn(t), 0.61);
    }
    // The lower cusps and upper cusps point at one another across the void.
    for (const side of [-1, 1]) {
      const tip = side > 0 ? 0.71 : 0.29;
      const [x, y, z] = arch(tip);
      const baseRadius = Math.hypot(x, z);
      const rib = (t) => {
        const r = (1 - t) ** 0.77;
        return around(
          y + side * (0.97 * pulse(t) + 1.12 * t),
          r * baseRadius,
          azimuth + 0.3 * sin(4 * tip) + side * 0.53 * t,
        );
      };
      flux(rib, side > 0 ? sun : lilac, 0.118, 0.72, { steps: 72, threads: 3, speed: 0.43 });
    }
  }
  for (const side of [-1, 1]) {
    const hue = side > 0 ? sun : ice;
    for (let i = 0; i < 3; i++) cell([0, side * (1.46 + 0.74 * i), 0], 0.37 - i * 0.085, hue, 1, i);
    pointStar([0, side * 3.29, 0], hue, 0.88);
    pointStar([0, side * 4.77, 0], hue, 1.08);
    const focus = (t) => around(side * (1.13 + 3.67 * t), 0.58 * pulse(t), 1.25 * PI * t);
    filament(focus, hue, 0.062, 0.95, 78, 0.46);
  }
  // Fine strands of memory converge through the vertical chain.
  for (let i = 0; i < 6; i++) {
    const veil = (t) =>
      around(-3.27 + 6.54 * t, (0.47 + 0.85 * pulse(t) ** 6) * pulse(t) ** 0.59, (i * tau) / 6 + 4 * t);
    flux(veil, dawn, 0.138, 0.74, { steps: 134, threads: 4, speed: 0.46 });
  }
  cell([0, 0, 0], 0.97, white, 2);
  glow([0, 0, 0], lilac, 3.54, 0.49);
  const halo = (t) => around(0.37 * sin(2 * tau * t), 1.88, tau * t);
  flux(halo, (t) => lerp(ice, sun, 0.5 + 0.49 * cos(2 * tau * t)), 0.105, 0.84, {
    fade: false,
    steps: 176,
    speed: 0.52,
  });
  for (let j = 0; j < 4; j++) pointStar(halo((j + 0.5) / 4), white, 0.61);
}

// A dark lens with two warped inflows. Their near and far arcs straddle
// the eclipse, so part of the luminous disc disappears behind it.
export function anomaly(kit) {
  const {
    cell,
    flux,
    filament,
    drift,
    pointStar,
    glow,
    sheet,
    tau,
    pulse,
    lerp,
    azure,
    blue,
    ice,
    lilac,
    white,
    sun,
    hot,
  } = kit;
  cell([0, 0, 0], 1.54, sun, 0);
  glow([0, 0, 0], lilac, 5.1, 0.77);
  const rim = (t, b = 0) => {
    const a = tau * t;
    const r = 1.62 + 0.09 * b + 0.045 * cos(4 * a);
    return [r * cos(a), r * sin(a), 0.35 * sin(2 * a) + 0.26 * b];
  };
  const flame = (t) => lerp(white, hot, 0.5 + 0.5 * sin(t * tau));
  flux(rim, flame, 0.23, 1.45, { fade: false, threads: 8, steps: 193, grains: 400, speed: 1.31 });
  for (const side of [-1, 1]) {
    const tint = (t) => lerp(side > 0 ? azure : lilac, side > 0 ? ice : sun, t);
    const spiral = (t, b = 0) => {
      const a = 10.75 * t + 0.12 * b;
      const radius = 1.75 + 3.16 * (1 - t) ** 2 + b * (0.13 + 0.24 * pulse(t));
      const x = side * radius * cos(a);
      const z = side * radius * sin(a);
      return [x, 0.22 * x + 0.37 * z + 0.53 * sin(3 * a) * pulse(t) + b * 0.15, z];
    };
    sheet(spiral, tint, (t) => 0.74 * pulse(t), 224, 9, 1.36);
    for (const band of [-1, 0, 1]) {
      const path = (t) => spiral(t, band);
      flux(path, tint, (t) => 0.16 + 0.12 * pulse(t), 0.93, {
        steps: 236,
        threads: 6,
        grains: 364,
        speed: 1.8,
      });
    }
    for (let j = 0; j < 4; j++) {
      const t = 0.031 + 0.144 * j;
      cell(spiral(t), 0.29 - j * 0.046, tint(t), 1, j);
      pointStar(spiral(t + 0.012, 1), tint(t), 0.82);
    }
    // High-inclination debris follows the distorted pole of the lens.
    const arc = (t) => {
      const a = tau * t;
      return [2.53 * cos(a) + side * 0.6 * sin(a), 2.39 * sin(a), side * 1.64 * sin(a + 0.72)];
    };
    flux(arc, side > 0 ? blue : lilac, 0.13, 0.82, { fade: false, steps: 186, speed: 1.03 });
    const caustic = (t) => {
      const a = tau * t;
      const r = 1.68 + 0.16 * cos(3 * a);
      return [side * 0.64 * sin(a), r * cos(a), r * sin(a)];
    };
    flux(caustic, (t) => lerp(ice, white, pulse(t)), 0.12, 0.87, { fade: false, steps: 178, threads: 5 });
    filament((t) => rim(t, side), side > 0 ? white : sun, 0.047, 0.88, 163, 1.68);
    drift(arc, ice, 350, 0.35, 1.13);
    pointStar(rim(side > 0 ? 0.08 : 0.58, 1), white, 1.07);
  }
}
