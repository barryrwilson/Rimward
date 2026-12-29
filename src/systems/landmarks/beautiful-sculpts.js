// Living landmarks, in local world units. The fine luminous edges share
// the shell's surface functions so they stay attached under animation.
const { PI, sin, cos, abs, max, pow } = Math;
const TAU = 2 * PI;
const nacre = 0xffefd8,
  lilac = 0xb7a0d5,
  ink = 0x453366;
const ice = 0x9dfaff,
  mint = 0x45e6c9,
  amber = 0xffb44a,
  rose = 0xfa9c8a;
const arch = (t) => max(0, sin(PI * t));
const bead = (r) => [r, r, r];

// A long dorsal skeleton. Broken plates expose a dark inner lining and
// loose ends of the same luminous nerves that follow the unbroken ribs.
export function wreck(b) {
  const bone = 0xdac6b8,
    bruised = 0x715878;
  const spine = (t) => [34 * t - 21, 6.7 + 3.8 * sin(PI * t) - 6 * t * t, 6 - 13 * t + 1.2 * sin(TAU * t)];
  b.tube(spine, (t) => 0.4 + arch(t), bruised, 32, 10);
  for (const side of [-1, 1]) {
    b.tube(
      (t) => {
        const [x, y, z] = spine(t);
        return [x, y + 0.6, z + side * (0.4 + 0.8 * arch(t))];
      },
      (t) => 0.29 + 0.24 * arch(t),
      bone,
      32,
      6,
    );
  }

  for (let i = 0; i < 8; i++) {
    const s = (i + 0.5) / 8;
    const [x, y, z] = spine(s);
    const size = 5.2 + 4.6 * arch(s);
    b.pearl([x, y, z], [2.3, 1.5, 1.62], i === 4 ? bruised : bone, 10);
    b.glow.pearl([x, y + 1.32, z], [0.8, 0.27, 0.6], i < 4 ? mint : rose, 8);
    for (const side of [-1, 1]) {
      if (side === 1 && i === 4) continue;
      const reach = side === -1 ? 0.92 - (i % 3) * 0.12 : [0.83, 0.96, 0.91, 0.34, 0, 0.18, 0.73, 0.48][i];
      const plate = (t, v) => {
        const w = 2 * v - 1;
        const a = (reach * t + 0.043 * arch(t) * w) * PI;
        const r = size + (0.8 - w * w) * arch(t);
        const u = 1.95 * w * (arch(t) + 0.16);
        return [
          x + u + (5 + 0.4 * i) * t * t + 1.9 * side * sin(a),
          y - size + r * cos(a),
          z + side * 0.9 * r * sin(a) - 1.6 * t - u * 0.3,
        ];
      };
      const ivory = b.mix(bone, bruised, 0.06 * i);
      b.sheet(plate, (t, v) => b.mix(bruised, ivory, 0.23 + 0.77 * arch(v)), 18, 7);
      b.tube(
        (t) => plate(t, 0.1),
        (t) => 0.08 + 0.38 * arch(t),
        bone,
        18,
        6,
      );
      b.glow.tube(
        (t) => plate(t, 1),
        (t) => 0.045 + 0.06 * arch(t),
        i < 4 ? 0x61baba : 0xe78568,
        17,
        5,
      );
      if (reach < 0.6) {
        const [u, v, w] = plate(1, 0.5);
        for (let k = 0; k < 3; k++) {
          const nerve = (t) => [
            u + 2 * sin(5 * t + k) * t + k * t,
            v - (3.2 + k) * t,
            w + 1.7 * sin(4 * t) + t * k,
          ];
          b.tube(nerve, (t) => 0.18 - 0.14 * t, bruised, 12, 5);
          b.glow.pearl(nerve(1), bead(0.21), rose, 7);
        }
      }
    }
  }

  // A residual pulse beneath the intact forward plates.
  b.tube((t) => [-19 + 22 * t, -0.3 - 1.4 * sin(5 * t), 5 - 7 * t], 1.08, ink, 18, 8);
  b.glow.pearl([-7, 0, 3], [2.3, 1.6, 1.6], mint, 14);
  for (let i = 0; i < 8; i++) {
    const [x, y, z] = spine(0.98);
    const thread = (t) => [
      x + 5.2 * t + 1.8 * sin(5 * t + i) * t,
      y - (6 + i) * t + 1.1 * sin(6 * t + i) * t,
      z + (i - 3.5) * 0.9 * t + 1.6 * sin(8 * t),
    ];
    b.tube(
      thread,
      (t) => 0.38 * (1 - t) + 0.03,
      (t) => b.mix(bone, ink, t),
      20,
      6,
    );
    if (i % 2 === 0) b.glow.pearl(thread(1), bead(0.18), ice, 6);
  }
  for (let i = 0; i < 9; i++) {
    const p = [4 + 13 * sin(i * 2.4), -9 - 4 * cos(i * 1.8), 3 + 4 * cos(i * 2.4)];
    b.pearl(p, [0.35 + (i % 4) * 0.14, 0.33, 0.88], i % 3 ? bone : bruised, 8);
  }
}

// Three long mantles grow out of one twisting foot. They part around
// a warm lens, with only the two near tendrils crossing the equator.
export function beacon(b) {
  const bulb = [0, 10, 0];
  b.glow.pearl(bulb, [3.9, 4.5, 3.9], (t) => b.mix(rose, 0xffde87, arch(t)), 24);
  for (let i = 0; i < 3; i++) {
    const angle = (TAU * i) / 3 + 0.4;
    const petal = (t, v) => {
      const w = 2 * v - 1;
      const twist = 3.7 * (1 - t) ** 2 - 0.52 * arch(t);
      const a = angle + twist + w * (0.52 + 0.25 * sin(TAU * t)) * arch(t);
      const r =
        0.24 +
        (9.5 + i * 0.8) * pow(t, 1.8) +
        1.8 * sin(PI * t * 2) +
        (1.3 - 2.6 * w * w + 0.24 * cos(w * PI * 3)) * arch(t);
      return [r * cos(a), -18 + (31.5 + 2.6 * i) * t - 4.5 * w * arch(t), r * sin(a)];
    };
    b.sheet(
      petal,
      (t, v) => {
        const ridge = pow(arch(v), 1.65);
        const body = b.mix(ink, lilac, 0.26 + 0.67 * t);
        return b.mix(body, nacre, ridge * (0.65 + 0.34 * t));
      },
      36,
      15,
    );
    for (const v of [0, 1]) {
      b.tube(
        (t) => petal(t, v),
        (t) => 0.09 + (v ? 0.44 : 0.65) * arch(t),
        (t) => b.mix(lilac, nacre, t),
        33,
        7,
      );
    }
    for (const v of [0.14, 0.86]) {
      b.glow.tube(
        (t) => petal(t, v),
        (t) => 0.03 + 0.085 * arch(t),
        ice,
        32,
        5,
      );
    }
    b.tube(
      (t) => petal(t, 0.5),
      (t) => 0.04 + 0.32 * arch(t),
      nacre,
      30,
      6,
    );
    const stem = (t) => {
      const a = angle + 0.4 * cos(4 * t);
      const r = 4.7 * arch(t) + 2.5 * t;
      return [r * cos(a), -6 + 16 * t, r * sin(a)];
    };
    b.tube(
      stem,
      (t) => 0.9 - 0.66 * t,
      (t) => b.mix(ink, rose, t),
      20,
      8,
    );
    for (let j = 0; j < 6; j++) {
      const s = 0.53 + j * 0.058;
      b.glow.pearl(petal(s, 0.14), bead(0.13 + 0.043 * j), j % 2 ? ice : mint, 7);
    }
    const [x, y, z] = petal(1, 0.5);
    for (let j = 0; j < 3; j++) {
      const antenna = (t) => {
        const a = angle + (j - 1) * 0.48;
        const bend = 3.4 * arch(t) - 6.4 * t * t;
        return [x + bend * cos(a), y + (8.8 - 1.4 * j - 1.8 * i) * t, z + bend * sin(a)];
      };
      b.tube(antenna, (t) => 0.22 - 0.18 * t, nacre, 20, 5);
      b.glow.pearl(antenna(1), bead(j ? 0.22 : 0.4), j ? mint : amber, 8);
    }
    b.glow.tube(
      (t) => {
        const a = angle + t * PI;
        const r = 4.4 * sin(PI * (0.05 + 0.9 * t));
        return [r * cos(a), 10 - 4.9 * cos(PI * t), r * sin(a)];
      },
      0.1,
      amber,
      22,
      5,
    );
    for (let j = 0; j < 2; j++) {
      const tip = (t) => {
        const a = angle + t * (3 + j);
        return [2.4 * t * cos(a), -17 - (5.3 + 0.8 * j) * t, 2.4 * t * sin(a)];
      };
      b.tube(tip, (t) => 0.3 - 0.27 * t, lilac, 15, 5);
      b.glow.pearl(tip(1), bead(0.16), ice, 6);
    }
  }
}

// A choir of suspended pearls. Each lyre arm grows a high crown of
// branched antlers above the arc, with resonant strings below it.
export function monument(b) {
  const arm = (t, side, v) => {
    const w = 2 * v - 1;
    const spread = 2.2 + 2.2 * arch(t);
    const x = (14 - 2.6 * sin(TAU * t) + w * spread) * arch(t);
    return [
      side * x,
      -17 + 36 * t - 3.8 * w * sin(TAU * t),
      4.4 * cos(2.7 * PI * t) - 0.32 * side * x + (2.4 - 3 * w * w) * arch(t),
    ];
  };
  for (const side of [-1, 1]) {
    const leaf = (t, v) => arm(t, side, v);
    b.sheet(leaf, (t, v) => b.mix(ink, nacre, 0.27 + 0.68 * arch(v)), 36, 13);
    for (const v of [0, 0.5, 1]) {
      b.tube(
        (t) => leaf(t, v),
        (t) => 0.2 + (v === 0.5 ? 0.96 : 0.52) * arch(t),
        (t) => b.mix(lilac, nacre, t),
        34,
        8,
      );
    }
    b.glow.tube((t) => leaf(t, 0.22), 0.14, mint, 34, 6);
    b.glow.tube((t) => leaf(t, 0.8), 0.1, ice, 34, 5);
    for (let k = 0; k < 4; k++) {
      const [x, y, z] = leaf(0.4 + 0.1 * k, 1);
      const branch = (t) => [
        x + side * (2.2 * arch(t) + (6 - k * 4) * t),
        y + (9 + k) * t,
        z - 3.4 * t + 1.3 * sin(TAU * t),
      ];
      b.tube(
        branch,
        (t) => 1.04 * (1 - t) ** 2 + 0.08,
        (t) => b.mix(lilac, nacre, t),
        22,
        8,
      );
      b.glow.pearl(branch(1), bead(0.39), mint, 7);
      for (let j = 0; j < 3; j++) {
        const [u, v, w] = branch(0.34 + 0.18 * j);
        const twig = (t) => [
          u + side * (j === 1 ? -1.8 : 1.8) * sin(2.2 * t),
          v + 3 * t,
          w + side * (j === 1 ? -3 : 2) * t,
        ];
        b.tube(twig, (t) => 0.34 - 0.31 * t, nacre, 9, 5);
        b.glow.pearl(twig(1), bead(0.18), ice, 6);
      }
    }
    for (let j = 0; j < 3; j++) {
      const [x, y, z] = leaf(0.16 + j * 0.045, 1);
      const root = (t) => [
        x + side * (j * 2.3 - 6.4) * t + side * 2 * sin(t * PI),
        y - (y + 22 - j) * t,
        z + 5 * t * sin(PI * t + j),
      ];
      b.tube(root, (t) => 1.7 * (1 - t) ** 2 + 0.07, lilac, 18, 7);
      b.glow.pearl(root(1), bead(0.22), amber, 7);
    }
  }
  for (let k = -3; k <= 3; k++) {
    const [x, y, z] = arm(1 - abs(k) * 0.061, k < 0 ? -1 : 1, 0.5);
    const tip = [3.35 * k, k ? (k % 2 ? 2.5 : -3) : 0, -k + 1.7 * sin(k)];
    const string = (t) => [x + (tip[0] - x) * t, y + (tip[1] - y) * t, z + (tip[2] - z) * t];
    b.glow.tube(string, 0.082, 0xffdc9c, 8, 5);
    const r = k ? 1.28 - abs(k) * 0.16 : 2.1;
    b.glow.pearl(tip, [r, r * 1.23, r], (t) => b.mix(amber, 0xffe1ac, t), 14);
    b.pearl([tip[0], tip[1] + r, tip[2]], [0.75 * r, 0.56 * r, 0.75 * r], nacre, 10);
    b.glow.pearl([tip[0], tip[1] - 2 * r, tip[2]], bead(0.24 * r), amber, 7);
  }
  b.pearl([0, -16.8, 4.4], [3, 3.4, 3.2], lilac, 16);
  b.glow.pearl([0, -16.8, 6.8], [1.8, 1.8, 1.8], mint, 14);
}

// One expanding whorl. Its folded chambers carry a continuous luminous
// suture on the inside edge. The outer lip unravels into streaming cilia.
export function anomaly(b) {
  const shell = (t, v) => {
    const a = -PI * 0.37 + t * TAU * 1.37;
    const w = 2 * v - 1;
    const width = 0.15 + (1.6 + 5.8 * t) * arch(t) ** 0.55;
    const r = 7.4 + 13.1 * t + w * width;
    const z = 3.4 * sin(2 * a) + (4.6 * arch(v) - 0.76 * w) * arch(t);
    return [r * cos(a), r * sin(a), z - 0.25 * r * cos(a)];
  };
  b.sheet(shell, (t, v) => b.mix(ink, 0x8274c5, arch(v)), 96, 12);
  for (const v of [0, 1]) {
    b.glow.tube(
      (t) => shell(t, v),
      (t) => 0.07 + 0.15 * arch(t),
      v ? ice : mint,
      100,
      6,
    );
  }
  for (let i = 0; i < 16; i++) {
    const p = (i + 0.3) / 17;
    const flounce = (t, v) => {
      const q = p + (0.042 * v - 0.027 * arch(t)) * arch(p) + 0.026 * t;
      const [x, y, z] = shell(q, t);
      const swell = (2 * arch(v) + 0.52 * cos(v * 4 * PI)) * arch(t) * arch(p);
      return [x, y, z + 0.07 + swell];
    };
    b.sheet(
      flounce,
      (t, v) => {
        const inner = b.mix(lilac, 0xfebcb9, 0.5 + 0.5 * sin(7 * p));
        return b.mix(inner, nacre, 0.8 * v);
      },
      14,
      7,
    );
    b.tube(
      (t) => flounce(t, 0.8),
      (t) => 0.09 + 0.23 * arch(t),
      nacre,
      14,
      6,
    );
    b.glow.tube((t) => flounce(t, 0.15), 0.078, i % 3 ? ice : 0xf471bc, 14, 5);
    b.glow.pearl(flounce(0.94, 0.8), bead(0.18 + 0.45 * p), i % 3 ? mint : amber, 8);
  }
  for (let k = 0; k < 11; k++) {
    const p = 0.69 + k * 0.03;
    const filament = (t) => {
      const [x, y, z] = shell(p + 0.12 * t, 1);
      const r = 1 + 0.062 * t * (1.4 + sin(3 * k));
      return [x * r, y * r, z + 5.2 * sin(6 * t + k) * t];
    };
    b.tube(
      filament,
      (t) => 0.3 * (1 - t) + 0.03,
      (t) => b.mix(lilac, mint, t),
      24,
      5,
    );
    b.glow.pearl(filament(1), bead(0.24), ice, 7);
  }
  for (let k = 0; k < 3; k++) {
    const orbit = (t) => {
      const a = TAU * (k / 3 + 0.3 * t);
      const r = 6.5 + 0.82 * arch(t);
      return [r * cos(a), r * sin(a), 2.8 * sin(2 * a)];
    };
    b.glow.tube(orbit, (t) => 0.18 * arch(t) + 0.02, k ? mint : rose, 22, 5);
  }
}
