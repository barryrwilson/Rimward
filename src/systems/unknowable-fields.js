// Ship sculpts use +X for the bow. The final quarter turn points it down -Z.
import * as THREE from 'three';
import { FIELD_RADIUS } from './unknowable-field-shaders.js';
import { buildFieldLayers, instantiateField } from './unknowable-field-kit.js';

const { PI: P, cos: C, sin: S, pow, max, min } = Math;
function drawShip(key, {
  level, quality, random, cargo, glow, filament, sheet, drift, flux, axial,
  cool, arcHue, pointStar, cell, ice, white, lilac, blue, hot, azure, milk,
  sun, add, sub, mul, lerp, polar, pulse, tau, smooth, mix, calc,
}) {
  function ladder(a, b, count, r, detail = 1) {
    const xs = Array.from({ length: count }, (_, i) => i / (count - 1));
    for (const [i, t] of xs.entries()) {
      const center = lerp(a, b, t);
      const size = calc(r, t);
      const hue = lerp(ice, sun, smooth(1.63 * t - 0.29));
      cell(center, size, hue, detail, i * 1.37);
      if (!i || level >= 2) continue;
      const left = lerp(a, b, xs[i - 1]),
        d = sub(center, left);
      const contact = lerp(left, center, 0.48);
      pointStar(contact, hue, size * 1.48, 0.74);
      for (let j = 0; j < 12; j += level ? 3 : 1) {
        const angle = (tau * j) / 12 + i;
        const f = (t) =>
          add(
            add(left, mul(d, t)),
            polar(0, size * (1.12 + 0.9 * S(3 * angle) ** 2) * S(t * P), angle + 0.67 * t),
          );
        filament(f, j % 4 ? hue : hot, 0.015, 0.46, 26, 0.4 + j * 0.09);
      }
    }
  }
  function needle(a, b, r, n = 9, k = 0.81) {
    const f = (t) => lerp(a, b, t);
    for (let j = 0; j < n; j++) {
      let angle = (j * tau) / n;
      const fn = (t) =>
        add(f(t), polar(0, r * pow(1 - t, 0.83) * (0.79 + 0.21 * S(t * 9 + angle * 3)), angle + t * 2.9));
      flux(
        fn,
        (t) => lerp(j % 2 ? ice : sun, blue, t * t),
        (t) => 0.012 + r * 0.32 * (1 - t),
        k,
        { steps: 48, threads: 3, grains: 42 },
      );
    }
    filament(
      f,
      white,
      (t) => 0.18 * (1 - t) + 0.01,
      (t) => k * pulse(t),
      62,
      1.05,
    );
    glow(a, sun, 1.24, 0.45);
    pointStar(b, ice, 0.23, 0.56);
  }
  function bridge(a, b, peak, phi, k = 0.65, w = 0.14, twist = 0.4, hue = axial) {
    const f = (t) =>
      add(lerp(a, b, t), polar(0, peak * pulse(t) * (0.92 + 0.12 * S(8 * t)), phi + twist * (t - 0.5)));
    flux(f, hue, (t) => w * (0.09 + 0.91 * pulse(t)), k, { phase: phi });
    return f;
  }
  function mote() {
    ladder([-2, 0, 0], [2.18, 0, 0], 5, (t) => 0.17 + 0.48 * pulse(t) ** 2, 2);
    needle([2.16, 0, 0], [5, 0, 0], 0.61);
    // Three bowed, nested loops, each closing at its own two poles.
    for (let i = 0; i < 3; i++) {
      let h = 2.72 - 0.41 * i,
        phi = [-0.36, 0.83, 1.97][i];
      const orbit = (t, d = 0) => {
        let a = t * tau,
          x = C(a),
          r = S(a) * h * (0.94 - 0.26 * x + 0.13 * C(3 * a) + d);
        return polar((4.43 - i * 0.54) * x - 0.54 + i * 0.19, r, phi + 0.54 * x + 0.19 * S(a * 2));
      };
      const c = (t) =>
        lerp(
          lerp(blue, lilac, 0.4 + 0.42 * S(19 * t + i)),
          lerp(ice, sun, smooth(1.25 * C(t * tau))),
          0.49 + 0.48 * C(2 * tau * t + i),
        );
      flux(orbit, c, (t) => 0.13 + 0.22 * S(t * tau + 0.37 * i) ** 2, 0.88, {
        steps: 198,
        threads: 9,
        fade: false,
        grains: 460,
        speed: 0.73 - 0.12 * i,
      });
      for (const j of [1, -1]) {
        filament(
          (t) => orbit(t, 0.083 * j),
          (t) => lerp(ice, sun, t),
          0.023,
          (t) => 0.32 + 0.21 * C(t * 23 + i),
          182,
          0.35 * j,
        );
        const u = j > 0 ? 0.31 : 0.69,
          p = orbit(u);
        pointStar(p, i === 0 ? ice : lilac, 0.88);
        bridge(p, [0.06, 0, 0], 0.45, phi + 1.15, 0.65, 0.14);
        bridge([-2.06, 0, 0], p, 0.51, phi - 0.58, 0.76, 0.153);
      }
    }
    for (let j = 0; j < 10; j++) {
      const a = (j * tau) / 10;
      const f = (t) =>
        polar(mix(-4.94, 3.08, t), 1.08 * pulse(t) ** 0.8 * (0.86 + 0.28 * S(10 * t)), a - 3.12 * t);
      flux(f, axial, (t) => 0.025 + 0.16 * pulse(t), 0.69, { threads: 4 });
    }
    pointStar([-4.9, 0, 0], azure, 0.72);
  }

  // Expanding polar aurora. The nearly parallel folds make a thin, lit
  // rim along the silhouette and leave the interior transparent.
  function corona(fn, c, intensity, n = 8, steps = 100, rate = 0.65) {
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n;
      const ribbon = (t, v) => fn(t, a + (v * P) / n);
      sheet(ribbon, c, (t) => calc(intensity, t) * pulse(t), steps, 8, rate + 0.12 * S(a));
      filament(
        (t) => ribbon(t, 0),
        c,
        0.029,
        (t) => calc(intensity, t) * 1.41 * pulse(t),
        steps,
        rate + 0.33 * S(a),
      );
    }
  }
  function fastKnot() {
    // Torus knot, rotated onto the axis of travel. Two interwoven
    // families share the same three extrema but advance at different rates.
    const knot = (t, w = 1) => {
      const a = t * tau,
        theta = 2 * a + 0.27;
      const r = 1.19 + 0.72 * C(3 * a);
      return polar(1.59 + 1.47 * S(3 * a) + 0.28 * C(2 * a), w * r, theta);
    };
    const hue = (t) =>
      lerp(lerp(lilac, blue, 0.5 + 0.48 * C(2 * tau * t)), ice, 0.48 + 0.44 * S(3 * tau * t));
    flux(knot, hue, 0.265, 1.24, { fade: false, steps: 274, threads: 10, grains: 730, speed: 1.6 });
    flux(
      (t) => knot(t, 1.17),
      (t) => lerp(azure, white, 0.53 + 0.46 * C(3 * tau * t)),
      0.087,
      0.96,
      { fade: false, steps: 272, threads: 5, speed: -1.6 },
    );
    for (let j = 0; j < 3; j++) {
      const a = knot(j / 3),
        b = knot((j + 0.32) / 3),
        phi = (tau * j) / 3 + 0.27;
      cell(a, 0.225, ice, 1, j);
      pointStar(b, white, 0.85);
      bridge([1.38, 0, 0], a, 0.58, phi + 0.73, 0.68, 0.18, 1.2, cool);
      const sweep = (t) =>
        polar(
          mix(-5, 1.68, t),
          1.91 * pow(t, 1.83) * (0.79 + 0.21 * C(9 * t - 9)),
          phi + 3.74 * (1 - t) ** 2,
        );
      flux(
        sweep,
        (t) => lerp(azure, lilac, t),
        (t) => 0.013 + 0.27 * t,
        0.94,
        { speed: 1.73, threads: 8, grains: 270 },
      );
      const apex = (t) => polar(mix(1.62, 5, t), 2.01 * pow(1 - t, 0.76), phi - 0.04 + 0.58 * t);
      flux(
        apex,
        (t) => lerp(ice, sun, t),
        (t) => 0.022 + 0.13 * (1 - t),
        1.14,
        { speed: 1.26 },
      );
    }
    ladder([0.22, 0, 0], [3.54, 0, 0], 5, (t) => 0.136 + 0.34 * pulse(t) ** 3, 1);
    needle([2.77, 0, 0], [5, 0, 0], 0.55, 8, 0.9);
    const trail = (t, a) =>
      polar(
        -5 + 6.39 * t,
        t ** 0.79 * (0.8 + 0.24 * C(12 * t + 3 * a) + 0.12 * S(31 * t + 2 * a)),
        a + t * 4.3,
      );
    corona(trail, (t) => lerp(blue, ice, t * t), 0.4, 7, 126, 1.78);
    for (let i = 0; i < 26; i += 1 + level * 2) {
      let f = (t) =>
        polar(-4.93 + 5.3 * t, pulse(t) ** 0.8 * (0.16 + (0.43 * i) / 26), (tau * i) / 26 + t * 4.9);
      filament(
        f,
        i % 3 ? azure : ice,
        (t) => 0.014 + 0.074 * t,
        (t) => 0.85 * pulse(t),
        105,
        2.34,
      );
      drift(f, i % 4 ? blue : ice, 50, 0.27, 0.85, 1.67);
    }
    glow([0.18, 0, 0], azure, 3.2, 0.47);
    pointStar([-0.17, 0, 0], ice, 0.82);
  }
  function exchangeLattice() {
    // A fork with a real gap between its two poles. Cells travel on a
    // closed return circuit in front of and behind the transfer pocket.
    const poles = [];
    const spine = (t, s) => [
      mix(-4.74, 4.36, t),
      s * (0.09 + 1.96 * S(P * 0.81 * t) ** 1.8),
      s * 0.81 * S(t * 5.23 - 0.41),
    ];
    for (const s of [1, -1]) {
      const end = spine(1, s);
      poles.push(end);
      let tint = (t) => lerp(s === 1 ? lilac : azure, s === 1 ? ice : sun, smooth(1.32 * t - 0.16));
      for (let j = 0; j < 6; j++) {
        const a = (j * tau) / 6;
        const strand = (t) =>
          add(spine(t, s), polar(0, (0.52 + 0.13 * C(t * 19)) * pulse(t) ** 0.66, a + s * t * 3.53));
        flux(strand, tint, (t) => 0.09 + 0.096 * pulse(t), 0.76, {
          threads: 4,
          grains: 134,
          phase: a,
          speed: s * 0.69,
        });
      }
      const outside = (t) =>
        add(spine(t, s), [
          0.16 * S(t * tau),
          s * pulse(t) * (0.84 + 0.36 * S(t * 9)),
          s * pulse(t) * (0.37 + S(t * 9)),
        ]);
      flux(outside, (t) => lerp(blue, milk, t), 0.13, 0.82, { threads: 5, grains: 201 });
      for (let i = 0; i < 7; i++) {
        const t = 0.34 + 0.094 * i,
          p = spine(t, s);
        cell(p, i === 3 ? 0.44 : 0.135 + 0.145 * S((P * i) / 6), tint(t), i === 3 ? 2 : 1, t * 3);
        if (i % 3 === 0) pointStar(outside(t), tint(t), 0.62);
      }
      pointStar(end, white, 1.13);
      pointStar(spine(0.44, s), ice, 0.58);
      bridge([-3.46, 0, 0], spine(0.69, s), 1.24, (s * P) / 2, 0.88, 0.18, 0.8, cool);
    }
    const loop = (t) => {
      const a = t * tau;
      return [2.1 + 2.88 * S(a), 1.46 * C(a), 1.29 * S(2 * a - 0.45) + 0.22 * C(a)];
    };
    flux(loop, (t) => lerp(ice, sun, 0.5 + 0.5 * S(t * tau)), 0.089, 0.89, {
      fade: false,
      steps: 166,
      threads: 6,
      grains: 255,
    });
    for (const s of [1, -1]) {
      const fn = (t) => add(loop(t), [0, s * 0.12 * C(t * tau), s * 0.29 * S(t * tau)]);
      filament(fn, s > 0 ? sun : ice, 0.044, 0.76, 145, s * 0.73);
      if (quality.cells)
        for (let j = 0; j < 11; j++)
          cargo.push({
            p: fn(j / 11),
            route: [j / 11, s, 0, 0],
            r: j % 3 ? 0.062 : 0.119,
            c: s === 1 ? sun : ice,
          });
    }
    for (let i = 0; i < 5; i++) {
      const link = (t) => add(lerp(...poles, t), [0.51 * pulse(t), 0, (i - 2) * 0.25 * pulse(t)]);
      filament(link, sun, 0.026, 0.64, 56, -0.92);
      drift(link, sun, 59, 0.31);
    }
    ladder([-4.25, 0, 0], [-1.77, 0, 0], 4, (t) => 0.18 + 0.23 * pulse(t), 1);
    pointStar([-4.8, 0, 0], lilac, 0.88);
  }
  function compressionManifold() {
    // A massive, tilted toroid. Helical strands alternately surf over and
    // dive under the anchor ring. The centre is intentionally clear.
    const basis = (x, y, z) => [0.608 * x + 0.794 * z, y, 0.794 * x - 0.608 * z];
    const coil = (a, r = 0, w = 0) => {
      const radius = 3.26 + r * C(w) + 0.14 * C(6 * a);
      return basis(0.45 * S(3 * a) + r * S(w), radius * C(a), radius * S(a));
    };
    const spectrum = (a) => lerp(lerp(blue, lilac, 0.5 + 0.46 * S(6 * a)), ice, 0.43 + 0.41 * C(3 * a - 0.2));
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12,
        p = coil(a);
      const c = i % 3 ? spectrum(a) : sun;
      cell(p, i % 3 ? 0.445 : 0.67, i % 3 ? ice : sun, i % 3 ? 1 : 2, a);
      const cusp = coil(a + P / 12, 0.63, 0);
      pointStar(cusp, c, 1.27);
      const f = (t) => coil(a + ((t - 0.5) * tau) / 12, 0.74 + 0.59 * pulse(t), t * tau + i * P);
      flux(f, (t) => lerp(c, ice, t), 0.16, 0.9, { steps: 76, threads: 5, grains: 168 });
    }
    for (let i = 0; i < 10; i++) {
      const a = (tau * i) / 10;
      const f = (t) => coil(t * tau, 1.02 + 0.19 * C(6 * tau * t + a), a + 3 * tau * t);
      flux(
        f,
        (t) => spectrum(t * tau + a * 0.4),
        (t) => 0.12 + 0.13 * S(6 * tau * t + a) ** 2,
        0.91,
        { steps: 297, threads: 5, fade: false, grains: 415, phase: a, speed: 0.4 + 0.26 * S(a) },
      );
    }
    for (const s of [1, -1]) {
      // Wide rippling curtains between the polar and equatorial shells.
      sheet(
        (t, b) => coil(t * tau, 1.31 + 0.33 * b + 0.18 * S(6 * t * tau), s * 0.55 + 0.37 * b),
        (t) => lerp(blue, ice, 0.47 + 0.47 * S(6 * t * tau)),
        0.65,
        248,
        14,
        s * 0.64,
      );
      const ring = (t) => coil(t * tau, 1.22, s * P);
      flux(ring, (t) => lerp(sun, ice, 0.53 + 0.47 * C(t * tau * 4)), 0.13, 0.83, {
        fade: false,
        steps: 187,
        speed: s * 0.54,
      });
      const path = (t) => coil(t * tau, 1.58 + 0.21 * S(6 * tau * t), s * 0.65);
      filament(path, s > 0 ? ice : sun, 0.032, 0.66, 224, 0.2);
      drift(path, ice, 640, 0.46, 0.88);
    }
  }

  function chorusField() {
    // A three-part travelling wave. Each outer wave meets its own dark
    // satellite and returns to the same spine, like a standing resonance.
    ladder(
      [-3.11, 0, 0],
      [3.46, 0, 0],
      13,
      (t) => 0.092 + 0.16 * pulse(t) + 0.096 * pow(0.5 + 0.5 * C(6 * P * t + 3.32), 2) * pulse(t),
      1,
    );
    const centers = [-1.98, 0.02, 1.82];
    for (let i = 0; i < 3; i++) {
      const x = centers[i],
        h = [1.62, 1.1, 0.79][i];
      const base = [-0.48, 0.62, -0.28][i];
      const start = [-4.89, -2.64, -0.62][i],
        end = [0.51, 2.32, 4.92][i];
      const hue = (t) => lerp([azure, lilac, milk][i], [ice, milk, sun][i], 0.5 - 0.49 * C(t * tau));
      const arch = (t, a) => {
        const f = pulse(t) ** 0.79;
        let r = h * f * (0.74 + 0.24 * C(a * 2 + 0.19) + 0.11 * S(t * 11 - 0.42) + 0.055 * S(t * 24 + 3 * a));
        return polar(mix(start, end, t), r, a + base + 0.72 * (t - 0.5) + 0.26 * S(6.28 * t + 2 * a));
      };
      corona(arch, hue, 0.44, 8, 102, 0.54);
      for (let j = 0; j < 6; j++) {
        const a = (tau * j) / 6,
          p = arch(0.5, a);
        const tint = j % 2 === 0 ? ice : i === 1 ? lilac : sun;
        const spl = (t) => arch(t, a);
        flux(spl, hue, (t) => 0.09 + 0.167 * pulse(t), 0.68, {
          threads: 5,
          steps: 104,
          grains: 141,
          speed: 0.57 + 0.19 * i,
        });
        if (j % 3 === 0) {
          cell(p, i === 0 ? 0.216 : 0.142, tint, 1, a);
          bridge([x, 0, 0], p, 0.34, base + a + 1.86, 0.82, 0.087, 1.14, hue);
          pointStar(add(p, polar(0.07, 0.19, a + base)), tint, 1.19);
        } else pointStar(p, tint, 0.53, 0.82);
      }
      // Shimmering cross section through the volume of each knot.
      for (let j = 0; j < 4; j++) {
        if (level >= 2) break;
        const shell = (t) => arch(0.52 + 0.13 * C(t * tau * 3 + j * P * 0.5), t * tau);
        filament(shell, hue, 0.024, 0.53, 132, 0.54);
        drift(shell, i ? milk : ice, 77, 0.29, 0.71);
      }
      glow([x, 0, 0], hue(0.44), h * 2.2, 0.42);
    }
    // The external magnetic arches extend beyond the bright inner field.
    for (let j = 0; j < 6; j++) {
      const a = (j * tau) / 6 + 0.23;
      const plas = (t) => {
        const r =
          (2.13 + 0.62 * C(2 * a)) *
          pow(pulse(t), 0.77) *
          (0.84 + 0.24 * S(t * 6.6) + 0.16 * C(12 * t + 1.79) + 0.052 * S(17 * t));
        return polar(mix(-4.63, 4.99, t), r, a + 0.49 * S(t * tau - 0.15) + 0.34 * t);
      };
      const shade = (t) => lerp(lerp(blue, ice, 0.58 + 0.35 * C(24 * t + a)), sun, smooth(1.67 * t - 0.66));
      const width = (t) => 0.096 + 0.17 * S(t * 5) ** 2;
      flux(plas, shade, width, 0.64, { threads: 8, steps: 174, grains: 341, speed: 0.37 + j * 0.055 });
      filament(
        (t) => add(plas(t), polar(0, 0.12 * pulse(t), a)),
        (t) => lerp(ice, hot, t),
        0.018,
        0.41,
        176,
        0.31,
      );
      for (const t of [0.27, 0.79]) {
        const p = plas(t);
        pointStar(p, t > 0.6 ? sun : ice, t > 0.6 ? 0.47 : 0.68, 0.71);
        bridge(
          p,
          polar(t > 0.6 ? 1.94 : -2.18, t > 0.6 ? 0.67 : 1.62, a - 0.23),
          0.27,
          a + 0.8,
          0.58,
          0.097,
          1.25,
          shade,
        );
      }
    }
    needle([2.41, 0, 0], [5, 0, 0], 0.61, 10, 0.83);
    for (let i = 0; i < 8; i++) {
      const f = (t) =>
        polar(
          mix(-5, -1.79, t),
          (0.15 + 0.09 * i) * t * (1 + 0.3 * S(9 * t + 1.47 * i)),
          (i * tau) / 8 + 0.82 * S(t * 3.2),
        );
      flux(f, (t) => lerp(azure, ice, t * t), 0.13, 0.71, { threads: 4, grains: 125 });
    }
    // Three distinct wavefronts move along the upper and lower arcs.
    for (let i = 0; i < 3; i++)
      for (const s of [1, -1]) {
        const a = centers[i],
          phase = [-0.48, 0.62, -0.28][i],
          h = [1.62, 1.1, 0.79][i];
        if (quality.cells)
          for (let j = 0; j < 6; j++) {
            const b = i * 1.74 + (tau * j) / 6;
            cargo.push({
              p: polar(a + 0.55 * C(b), s * h * (0.77 + 0.22 * S(b)), phase + 0.22 * C(b)),
              route: [b, s * h, phase, a],
              r: 0.052,
              c: i === 2 ? sun : ice,
            });
          }
      }
  }
  function energyProcession() {
    // Procession of seven cell-bearing field envelopes with an unbroken
    // procession of small, individually lit spherical masses on 16 paths.
    const count = 7;
    const line = (t) => [-4.91 + 9.82 * t, 0.29 * S(t * tau * 1.25 - 0.91), 0.36 * S(t * tau * 1.46 + 0.13)];
    const flow = (t, a) => {
      const f = pulse(t) ** 0.45,
        w = tau * count * t;
      const width = f * (0.62 + 0.24 * S(a * 3 + w + 0.2) + 0.12 * C(w)) * (1.18 - 0.45 * t);
      return add(line(t), polar(0, width, a + 12.31 * t + 0.14 * C(w)));
    };
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count,
        p = line(u);
      const scale = 0.71 + 0.36 * pulse(u);
      const c = lerp(ice, sun, smooth(1.57 * u - 0.41));
      cell(p, 0.39 * scale, c, 2, 1.47 * i);
      const shape = (t, a) => {
        const rad = scale * (0.92 + 0.19 * S(a * 3 + i)) * (0.47 + 0.59 * pulse(t) ** 0.81);
        return add(line((i + t) / count), polar(0, rad, a + 0.66 * t + 0.53 * i));
      };
      for (let j = 0; j < 3; j++) {
        const a = (tau * j) / 3;
        const tip = shape(0.5, a);
        pointStar(tip, c, 0.55, 0.91);
        cell(tip, 0.112, c, 0);
        filament((t) => shape(t, a), c, 0.06, 0.93, 52, 0.39);
      }
      for (let j = 0; j < 2; j++) {
        const loop = (t) => shape(0.5 + 0.29 * C(3 * tau * t + 0.7 * i + j * P), t * tau);
        flux(loop, (t) => lerp(blue, c, 0.37 + 0.53 * S(3 * tau * t + i)), 0.088, 0.61, {
          fade: false,
          steps: 92,
          threads: 3,
          grains: 95,
        });
      }
      glow(p, i < 4 ? blue : sun, 1.96, 0.52);
    }
    for (let j = 0; j < 16; j += level ? 4 : 1) {
      const a = (j * tau) / 16;
      const c = j % 3 ? ice : sun;
      const fn = (t) => flow(t, a);
      filament(fn, c, 0.023, 0.48, 247, 0.44);
      drift(fn, c, 146, 0.13, 0.81);
      if (!quality.cells) continue;
      for (let i = 0; i < 144; i += level ? 6 : 1) {
        const t = (i + random() * 0.14) / 144;
        cargo.push({ p: fn(t), route: [t, a, 0, 0], r: 0.023 + 0.004 * C(i * 0.82), c });
      }
    }
    for (let j = 0; j < 8; j++) {
      const a = (tau * j) / 8;
      const f = (t) =>
        add(
          line(t),
          polar(
            0,
            (1.53 + 0.31 * C(t * 3 * tau + a * 2) + 0.17 * S(4 * t * tau)) * pulse(t) ** 0.51,
            a + 2.49 * t,
          ),
        );
      flux(f, arcHue, (t) => 0.055 + 0.103 * pulse(t), 0.73, {
        steps: 202,
        threads: 6,
        grains: 340,
        speed: 0.43,
      });
      const t = 0.22 + j * 0.081;
      pointStar(f(t), j % 2 ? ice : sun, 0.69, 0.84);
    }
    for (const t of [0, 1]) pointStar(line(t), t ? white : azure, 0.94);
  }

  const sculpt = {
    light: mote,
    ace: fastKnot,
    cutter: exchangeLattice,
    heavy: compressionManifold,
    frigate: chorusField,
    freighter: energyProcession,
  }[key];
  sculpt();
}

// Measure each banked hull once. Rotating a box around the unbanked
// branches adds empty space. Exclude drifting charge and include the
// individual cell spheres at rest, even when their centres are off axis.
export function fieldBounds(field) {
  const bounds = new THREE.Box3();
  const centre = new THREE.Vector3();
  const offset = new THREE.Vector3();
  field.updateMatrixWorld(true);
  for (const part of field.children) {
    if (!part.isMesh) continue;
    const cells = part.geometry.attributes.cell;
    if (!cells) {
      bounds.expandByObject(part, true);
      continue;
    }
    // Row lengths give each world-axis radius under non-uniform scale.
    const m = part.matrixWorld.elements;
    const radii = new THREE.Vector3(
      Math.hypot(m[0], m[4], m[8]),
      Math.hypot(m[1], m[5], m[9]),
      Math.hypot(m[2], m[6], m[10]),
    ).divideScalar(FIELD_RADIUS);
    for (let i = 0; i < cells.count; i++) {
      centre.fromBufferAttribute(cells, i).divideScalar(FIELD_RADIUS).applyMatrix4(part.matrixWorld);
      offset.copy(radii).multiplyScalar(cells.getW(i));
      bounds.expandByPoint(centre.sub(offset));
      bounds.expandByPoint(centre.addScaledVector(offset, 2));
    }
  }
  return bounds;
}

// Stable, immutable templates per class and tier. Only materials and their
// clock/power bindings are private. The owner disposes those on ship release.
const cache = new Map();

export function prepareUnknowableField(classKey, level = 0) {
  const id = classKey + ':' + level;
  if (!cache.has(id)) {
    cache.set(id, buildFieldLayers(classKey, level, (kit) => drawShip(classKey, kit)));
  }
  return cache.get(id);
}

export function createUnknowableField(classKey, level, time, power = { value: 1 }, pirate = false) {
  const layers = prepareUnknowableField(classKey, level);
  return instantiateField(layers, 'unknowables-' + classKey + '-lod' + level, time, power, pirate, P / 2);
}
