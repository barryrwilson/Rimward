export function buildChalice(T) {
  const ship = new T.Group();
  ship.name = 'Chalice-Kin';
  const V = (...a) => new T.Vector3(...a),
    C = (x) => new T.Color(x),
    { sin, cos, PI, abs, sqrt, pow } = Math,
    tau = 2 * PI;
  const vlerp = (a, b, t) => a.clone().lerp(b, t),
    sat = (t) => Math.max(0, Math.min(1, t));
  const sm = (a, b, x) => {
    let t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const cc = (a, b, t) => C(a).lerp(C(b), sat(t));
  const mat = (name, r, m = 0, e = 0, k = 0) =>
    new T.MeshStandardMaterial({
      name,
      vertexColors: true,
      roughness: r,
      metalness: m,
      emissive: e,
      emissiveIntensity: k,
      side: T.DoubleSide,
    });
  const ivory = mat('Opaline carapace', 0.335, 0.19),
    skin = mat('Ultraviolet mantle', 0.43, 0.09),
    silk = mat('Iridescent folds', 0.38, 0.14),
    glint = mat('Silver blue photophores', 0.24, 0.1, 0x56ecff, 0.91),
    lilac = mat('Violet photophores', 0.28, 0.08, 0xff7856, 1.15),
    heart = mat('Heart light', 0.19, 0.03, 0xff6d16, 0.37),
    nerves = mat('Heart filaments', 0.32, 0.18, 0xff835b, 0.54);
  function grid(name, M, a, b, f, closed = false) {
    const p = [],
      c = [],
      idx = [],
      g = new T.BufferGeometry(),
      w = closed ? b : b + 1;
    for (let i = 0; i <= a; i++)
      for (let j = 0; j < w; j++) {
        let [q, col] = f(i / a, j / b);
        p.push(q.x, q.y, q.z);
        c.push(col.r, col.g, col.b);
        if (i < a && j < b) {
          let k = i * w + j,
            n = i * w + ((j + 1) % w);
          idx.push(k, k + w, n, n, k + w, n + w);
        }
      }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    let o = new T.Mesh(g, M);
    o.name = name;
    ship.add(o);
    return o;
  }
  function spline(ps) {
    const c = new T.CatmullRomCurve3(
      ps.map((p) => (p.isVector3 ? p : V(...p))),
      false,
      'catmullrom',
      0.5,
    );
    return (t) => c.getPoint(sat(t));
  }
  function filament(name, M, line, r, color, n = 30, h = 7, flute = 0) {
    const pt = Array.isArray(line) ? spline(line) : line;
    let points = Array.from({ length: n + 1 }, (_, i) => pt(i / n)),
      dirs = points.map((q, i) =>
        points[Math.min(i + 1, n)]
          .clone()
          .sub(points[Math.max(0, i - 1)])
          .normalize(),
      );
    let a = V(0, 1, 0);
    if (abs(a.dot(dirs[0])) > 0.92) a = V(1, 0, 0);
    const basis = dirs.map((d) => {
      const b = d.clone().cross(a).normalize();
      a = b.clone().cross(d).normalize();
      return [a, b];
    });
    grid(
      name,
      M,
      n,
      h,
      (t, v) => {
        let i = Math.round(t * n),
          [a, b] = basis[i],
          rr = (typeof r === 'function' ? r(t) : r) * (1 + flute * cos(tau * v * 5 + t * 3));
        const q = points[i]
          .clone()
          .addScaledVector(a, rr * cos(tau * v))
          .addScaledVector(b, rr * sin(tau * v));
        return [q, typeof color === 'function' ? color(t, v) : C(color)];
      },
      true,
    );
  }
  function dot(name, M, p, r, c = 0xe0ffff, n = 8) {
    let [x, y, z] = Array.isArray(r) ? r : [r, r, r];
    grid(
      name,
      M,
      n,
      2 * n,
      (u, v) => [
        p.clone().add(V(x * sin(u * PI) * cos(v * tau), y * cos(u * PI), z * sin(u * PI) * sin(v * tau))),
        C(c),
      ],
      true,
    );
  }
  const bone = (t, v) => cc(0x9c7080, 0xffebc9, 0.54 + 0.29 * cos(6.28 * v * 4 - t * 5) + 0.15 * sin(PI * t));
  const dome = (t) => pow(Math.max(0, sin(PI * t)), 0.62);
  const pearl = mat('Pearl of dawn', 0.21, 0.23, 0xffec95, 0.38);
  const pol = (x, r, th) => V(x, r * cos(th), r * sin(th));
  const ear = (u, v) => 0.5 + 0.5 * cos(10 * v + 3 * sin(6 * v + u * 7) + 5 * u);
  const line = (name, material, path, w, c, steps = 24, sides = 6, k = 0) =>
    filament(name, material, path, (t) => 0.0015 + dome(t) * w, c, steps, sides, k);
  const orchid = (u, v) =>
    cc(
      0xb77577,
      0xffedcb,
      0.48 + 0.21 * sin(8 * u) + 0.25 * sin(25 * v + 5 * u) + 0.08 * sin(53 * v + 10 * u),
    );
  // Six radial folds grow continuously out of the receptacle of the shelter.
  grid(
    'Fluted calyx',
    skin,
    74,
    114,
    (u, v) => {
      const x = 0.07 - 1.47 * cos(PI * u),
        a = v * tau + 0.46 * u,
        k = cos(6 * a + u * 2);
      const radius = 1.25 * dome(u) * (1 - 0.42 * u) * (0.97 + 0.105 * k + 0.019 * cos(18 * a));
      return [pol(x, radius, v * tau), cc(0x201139, 0xb35772, 0.37 + 0.27 * k + 0.24 * cos(18 * a))];
    },
    true,
  );
  function sun(u, a, b = 0) {
    const r = 0.92 * sin(PI * u) * (1 + 0.019 * cos(6 * a + u * 4) + 0.01 * cos(13 * a - u * 5));
    return pol(-1.81 - 1.22 * cos(PI * u), r + b, a);
  }
  grid(
    'Sanctuary pearl',
    heart,
    74,
    110,
    (u, v) => {
      const a = tau * v,
        light = sm(0.73, 0.11, u) * (0.8 + 0.12 * cos(6 * a + 5 * u) * dome(u) + 0.06 * cos(12 * a + 12 * u));
      let color = cc(0xa23730, 0xffb934, light * 1.15);
      color.lerp(C(0xffffbc), sm(0.34, 0.08, u) * 0.9);
      const fold = cos(14 * a - u * 11 + 2 * sin(5 * u + 3 * a));
      color.multiplyScalar(
        0.94 + 0.06 * cos(u * 36 + sin(6 * a) * 2) + dome(u) * (0.13 * fold + 0.08 * cos(7 * a + 2 * u)),
      );
      color.lerp(C(0xff7516), 0.25 * dome(u) * (0.47 + 0.44 * sin(12 * a - u * 9)));
      return [sun(u, a), color];
    },
    true,
  );
  for (let j = 0; j < 12; j++) {
    let a = (tau * j) / 12;
    const vine = (t) => sun(0.095 + 0.63 * t, a + 0.11 * cos(8 * t + a * 2) + 0.57 * t, 0.004);
    for (let i = 0; i < 3; i++) {
      const u = 0.14 + 0.117 * i + 0.015 * sin(3 * j + i * 2);
      const sprig = (t) =>
        sun(
          u + 0.085 * t,
          a + 0.11 * cos(8 * ((u - 0.095) / 0.63) + a * 2) + (0.57 * (u - 0.095)) / 0.63 + 0.26 * t,
          0.008,
        );
      line('Pearl trace', pearl, sprig, 0.006, 0xffedaf, 13, 5);
      dot('Amber mote', pearl, sprig(0.95), 0.018, 0xffda7b, 4);
    }
    line('Starlight', pearl, vine, 0.012, 0xffed87, 29, 5);
    for (let i = 0; i < 4; i++) {
      let b = 0.08 + i * 0.17 + 0.025 * sin(j * 7);
      dot('Nucleus light', pearl, vine(b), 0.017 + 0.012 * sin(b * PI), 0xfffadd, 3);
    }
  }
  for (let j = 0; j < 6; j++) {
    const start = (j * PI) / 3;
    for (let s of [-1, 1]) {
      line(
        'Halo',
        pearl,
        (t) => sun(0.013 + 0.125 * t, start + s * 0.38 * sin(t * PI) + t * 0.21, 0.007),
        0.009,
        0xffffd6,
        32,
        5,
      );
    }
    const major = j % 2 === 0,
      a = (j * PI) / 3 + 0.102,
      L = major ? 4.03 : 3.45,
      H = major ? 2.38 : 2.06;
    const pt = (x, r, da) => pol(x, r, a + da);
    // The sepal grows round the pearl and curls its tip back out.
    const frame = (u, z, h = 0) => {
      const w = dome(u),
        q = u * 0.93 + 0.07 * sin(u * PI),
        r = 0.47 + (H - 0.47) * sin(PI * Math.pow(q, 0.83) * 0.827);
      let width = (major ? 0.525 : 0.462) * pow(Math.max(0, sin(PI * u)), 0.69) * (1 + 0.22 * (u - 0.5));
      const scallop = 0.5 + 0.5 * cos(12 * PI * u - 1.5 * z);
      width *= 1 + 0.045 * scallop;
      const theta = 0.37 * (u - 0.47) + 0.11 * sin(PI * u) + width * z;
      let rad = r + (0.165 - 0.42 * z * z + 0.055 * cos(PI * 4 * z + 1.8 * u) + 0.026 * cos(PI * 8 * z)) * w;
      rad += h * (0.087 + 0.04 * (1 - z * z)) * w * sqrt(Math.max(0, 1 - z * z));
      rad += (major ? 0.47 : 0.22) * sm(0.83, 1, u);
      let x =
        0.48 - L * u + 0.21 * z * z * w - 0.31 * sin(u * PI) * sin(PI * u) - 0.065 * scallop * z * z * w;
      return pt(x, rad, theta);
    };
    grid(
      'Guard frond ' + (j + 1),
      silk,
      80,
      68,
      (u, v) => {
        const z = cos(tau * v),
          h = v > 0.5 ? -1 : 1;
        let c = cc(
          0x210e42,
          major ? 0xb0497b : 0x813e8a,
          0.49 + 0.2 * sin(8 * z + u * 4) + 0.105 * cos(24 * z - 4 * u) + 0.2 * u,
        );
        if (h < 0) c.lerp(C(0xff8242), 0.65 * sm(0.91, 0.37, u) * sm(1, 0.64, abs(z)));
        c.lerp(C(0xffccb2), 0.89 * sm(0.76, 1, abs(z)) + 0.1 * sm(0.55, 0.99, u));
        c.lerp(C(0xfd8c70), 0.57 * sm(0.65, 1, u));
        c.multiplyScalar(0.92 + 0.06 * cos(36 * z + 7 * u) + 0.04 * cos(68 * z + 2 * sin(u * 26)));
        return [frame(u, z, h), c];
      },
      true,
    );
    for (let sign of [-1, 1]) {
      const lip = (t) => frame(t, sign, 0);
      filament(
        'Iridescent lip',
        ivory,
        lip,
        (t) => 0.006 + 0.113 * dome(t) * (0.91 - 0.39 * t),
        orchid,
        62,
        10,
        0.12,
      );
      const nerve = (t) => frame(0.085 + 0.889 * t, sign * (0.42 + 0.2 * t + 0.097 * sin(4.8 * t)), 1);
      line('Silk fold', ivory, nerve, 0.042, orchid, 40, 7, 0.09);
      for (let i = 0; i < 5; i++) {
        let f = 0.27 + i * 0.119;
        const vein = (t) => frame(f + 0.149 * t, sign * (0.05 + 0.76 * t), 1);
        line('Calyx capillary', nerves, vein, 0.009, 0xf8beb9, 15, 5);
        dot('Rim pearl', glint, nerve(f), 0.019 + 0.011 * sin(6 * f), 0xd5fffc, 3);
        dot('Inner blush', lilac, frame(f - 0.011, sign * 0.71, -1), 0.022, 0xffeec5, 3);
        dot('Inner light', pearl, frame(f - 0.03, sign * 0.76, -1), 0.01, 0xffc891, 3);
      }
      const outer = (t) => frame(t * 0.82, sign * (0.1 + 0.23 * sin(PI * t)), 1);
      line('Crown ridge', ivory, outer, 0.058, orchid, 42, 8, 0.1);
    }
    let keel = (t) => frame(0.85 * t, 0, 1);
    filament(
      'Spine of the guard',
      ivory,
      keel,
      (t) => 0.003 + 0.142 * pow(1 - t, 0.9) * sm(0.009, 0.135, t),
      orchid,
      43,
      10,
      0.15,
    );
    // Stamen cradles nest between the six petals, leaving the view of the pearl clear.
    let stem = spline([
      pt(-0.41, 0.36, 0.43),
      pt(-1.32, 1.03, 0.47),
      pt(-2.15, 1.21, 0.61),
      pt(-2.71, 1.15, 0.82),
      pt(-3.08, 0.86, 0.92),
    ]);
    filament('Light catcher', ivory, stem, (t) => 0.098 * (1 - t) ** 1.2 + 0.015, orchid, 39, 9, 0.1);
    dot('Resonator', lilac, stem(1), [0.126, 0.073, 0.073], 0xffb042, 8);
    for (let i = 0; i < 3; i++) {
      const f = 0.36 + i * 0.129;
      let t = stem(f);
      const fork = spline([
        t,
        stem(f + 0.06).add(pt(0, 0.057, 0.18)),
        stem(f + 0.11).add(pt(-0.04, 0.15, -0.008)),
      ]);
      filament('Branch', ivory, fork, (t) => 0.004 + 0.028 * (1 - t), 0xe8b399, 10, 5);
      dot('Filament tip', pearl, fork(1), 0.029, 0xffe190, 4);
    }
    // Flaring eaves on the trailing calyx funnel into the braided stem.
    const fan = (u, z, h) => {
      const t = dome(u);
      return pt(
        1.66 - u * 2.76,
        0.32 + 0.97 * t + 0.12 * u + 0.11 * t * cos(PI * z) + 0.071 * h * t * (1 - z * z),
        -0.86 + 0.64 * u + 0.49 * t * z,
      );
    };
    grid(
      'Sepal',
      ivory,
      42,
      34,
      (u, v) => {
        let z = cos(tau * v);
        return [
          fan(u, z, v > 0.5 ? -1 : 1),
          cc(0x603450, 0xffdfa9, 0.54 + 0.27 * cos(7 * z + 4 * u) + 0.12 * sin(28 * z + 7 * u)),
        ];
      },
      true,
    );
    line('Golden seam', ivory, (t) => fan(t, 0, 1), 0.074, orchid, 38, 9, 0.065);
  }
  // Triangular braid follows a shallow wave, each of its arms carries a veil.
  function stem(t, r, a) {
    return pol(0.46 + t * 4.55, r, a).add(
      V(0, -0.31 * sin(1.42 * t * PI) + 0.1 * sin(2 * t * PI), 0.26 * sin(t * PI * 1.64)),
    );
  }
  for (let j = 0; j < 3; j++) {
    const a = (tau * j) / 3 + 0.34;
    const arm = (t) => stem(t, 0.387 * (1 - t) ** 1.19 + 0.014, a - 6.7 * t);
    filament(
      'Braid',
      ivory,
      arm,
      (t) => 0.385 * (1 - t) ** 1.4 + 0.004,
      (u, v) => cc(0x61355f, 0xffdfbe, 0.53 + 0.22 * cos(29 * v + 6 * u) + 0.14 * sin(17 * v + 6 * u)),
      88,
      20,
      0.111,
    );
    const outer = spline([
      stem(0.065, 0.29, a - 0.18),
      stem(0.22, 0.89, a - 0.045),
      stem(0.48, 1.31, a + 0.27),
      stem(0.7, 1.04, a + 0.39),
      stem(0.89, 0.81, a + 0.76),
      stem(1.04, 0.99, a + 1.13),
    ]);
    const seam = spline([
      stem(0.065, 0.29, a - 0.18),
      stem(0.26, 0.155, a - 0.13),
      stem(0.51, 0.117, a + 0.14),
      stem(0.71, 0.29, a + 0.38),
      stem(0.91, 0.59, a + 0.76),
      stem(1.04, 0.99, a + 1.13),
    ]);
    const wing = (u, v, h) => {
      const q = vlerp(outer(u), seam(u), v);
      return q.add(
        pol(
          0,
          ((0.28 + 0.054 * sin(3 * tau * u + v * 4)) * sin(v * PI) +
            0.061 * h * sqrt(Math.max(0, sin(PI * v)))) *
            dome(u),
          a + PI / 2 + 0.62 * u,
        ),
      );
    };
    grid(
      'Afterveil',
      silk,
      72,
      46,
      (u, p) => {
        const v = 0.5 - 0.5 * cos(tau * p),
          h = p > 0.5 ? -1 : 1;
        let c = cc(0x261740, 0x7959af, 0.56 + 0.23 * cos(7 * PI * v + 5 * u) + 0.19 * cos(23 * v + 9 * u));
        c.lerp(C(0x50d2e8), 0.73 * sm(0.42, 1, u));
        c.lerp(C(0xffb4a5), 0.8 * sm(0.2, 0.01, v));
        return [wing(u, v, h), c];
      },
      true,
    );
    filament('Tail edge', ivory, outer, (t) => 0.085 * (1 - t) ** 1.1 + 0.003, orchid, 60, 11, 0.11);
    for (let i = 1; i < 5; i++) {
      let curve = (t) => wing(t, 0.16 * i + 0.018 * sin(t * 9 + i), 1);
      line('Streaming fibers', silk, curve, 0.015, (t) => cc(0xf7aab1, 0x87faff, t), 40, 5);
      for (let q = 0; q < 5; q++)
        dot('Droplet', glint, curve(0.39 + 0.08 * q + 0.033 * i), 0.013, 0xaffeff, 3);
    }
    for (let i = -1; i <= 1; i++) {
      const whisker = (t) =>
        stem(0.54 + 0.62 * t, 0.085 + 0.2 * sin(t * PI) + 0.153 * (i + 1) * t, a + 1.42 * t + 0.34 * i);
      filament(
        'Caudal streamer',
        silk,
        whisker,
        (t) => 0.036 * (1 - t) + 0.003,
        (t) => cc(0xf991a2, 0x93f7ee, t),
        33,
        6,
      );
      dot('Farewell light', glint, whisker(1), 0.024, 0xa6fff1, 4);
    }
  }
  return ship;
}
