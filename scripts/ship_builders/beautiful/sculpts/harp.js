// A living lyre. The paired arms wind back on themselves above a web of sensory chords.
export function buildHarp(T) {
  const ship = new T.Group();
  ship.name = 'Nautilus Harp';
  const { sin, cos, PI, abs, min, max, pow, exp, sqrt } = Math,
    TAU = 2 * PI;
  const V = (...p) => new T.Vector3(...p),
    mix = (a, b, t) => a.clone().lerp(b, t);
  const clamp = (t) => max(0, min(1, t)),
    smooth = (a, b, t) => {
      let f = clamp((t - a) / (b - a));
      return f * f * (3 - 2 * f);
    };
  const gauss = (t) => exp(-t * t),
    rise = (t) => pow(max(0, sin(t * PI)), 0.65);
  const C = (c) => (c.isColor ? c.clone() : new T.Color(c)),
    dye = (a, b, k) => C(a).lerp(C(b), clamp(k));
  const mat = (name, r, m, e = 0, i = 0) =>
    new T.MeshStandardMaterial({
      name,
      vertexColors: true,
      roughness: r,
      metalness: m,
      side: T.DoubleSide,
      emissive: e,
      emissiveIntensity: i,
    });
  const pearl = mat('Moonstone', 0.327, 0.23),
    velvet = mat('Indigo velvet', 0.435, 0.105),
    fan = mat('Tidal silk', 0.39, 0.13, 0x097695, 0.12),
    lumen = mat('Sea glass', 0.26, 0.1, 0x16f5c0, 0.41),
    star = mat('Photophores', 0.25, 0.09, 0x5dffea, 1.09),
    wire = mat('Chorus', 0.33, 0.19, 0x39ebec, 0.4);
  const nacre = (t, a) =>
    dye(
      0x926480,
      0xffead6,
      0.64 + 0.23 * sin(4 * a + 7 * t) + 0.105 * cos(7 * a + 12 * t) + 0.032 * cos(14 * a + t * 12),
    ).lerp(C(0xa2eced), 0.29 * pow(0.5 + 0.5 * sin(3 * a - 14 * t), 2));
  function mesh(name, m, n, h, fn, flip = false) {
    const p = [],
      c = [],
      idx = [],
      g = new T.BufferGeometry();
    for (let i = 0; i <= n; i++)
      for (let j = 0; j < h; j++) {
        let [v, r] = fn(i / n, (j / h) * TAU);
        p.push(v.x, v.y, v.z);
        c.push(r.r, r.g, r.b);
        let a = i * h + j,
          b = i * h + ((j + 1) % h);
        if (i < n) flip ? idx.push(a, b, a + h, b, b + h, a + h) : idx.push(a, a + h, b, b, a + h, b + h);
      }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    let o = new T.Mesh(g, m);
    o.name = name;
    ship.add(o);
  }
  const spline = (p, s = 1) => {
    let f = new T.CatmullRomCurve3(
      p.map((q) => (q.isVector3 ? q : V(q[0], q[1], q[2] * s))),
      false,
      'catmullrom',
      0.45,
    );
    return (t) => f.getPoint(clamp(t));
  };
  function thread(name, m, path, r, col, n = 25, h = 6, flute = 0) {
    const f = Array.isArray(path) ? spline(path) : path;
    let U = V(0, 1, 0),
      W,
      p;
    mesh(
      name,
      m,
      n,
      h,
      (t, a) => {
        if (a === 0) {
          p = f(t);
          let D = f(clamp(t + 0.0002))
            .sub(f(clamp(t - 0.0002)))
            .normalize();
          if (abs(D.dot(U)) > 0.992) U = V(1, 0, 0);
          W = D.clone().cross(U).normalize();
          U = W.clone().cross(D).normalize();
        }
        let w = (typeof r === 'function' ? r(t) : r) * (1 + flute * cos(5 * a + 6 * t));
        return [
          p
            .clone()
            .addScaledVector(U, w * cos(a))
            .addScaledVector(W, w * sin(a)),
          typeof col === 'function' ? col(t, a) : C(col),
        ];
      },
      true,
    );
  }
  function light(p, r, m = star, c = 0xcdfdf1, n = 4) {
    mesh(
      'Pearl',
      m,
      n,
      n * 2,
      (u, a) => [p.clone().add(V(cos(PI * u) * r, sin(PI * u) * sin(a) * r, sin(PI * u) * cos(a) * r)), C(c)],
      true,
    );
  }
  // A small tapered breastbone houses the crown. The two upper lips become the rails.
  function breast(u, a) {
    const x = -3.325 - 1.535 * cos(PI * u),
      l = sin(PI * u),
      w = l * (0.77 + 0.23 * u),
      k = 0.5 + 0.5 * cos(12 * a + u * 4.2),
      d = 1 + 0.067 * k + 0.05 * sin(a * 3 - 2 * u);
    let p = V(x, -0.23 - 0.16 * l + 0.19 * cos(PI * u) + 0.759 * w * d * sin(a), w * d * cos(a));
    let c = dye(0x1d143b, 0x815995, 0.07 + 0.32 * k + 0.34 * u + 0.12 * sin(24 * a + u * 12));
    c.lerp(nacre(u, a), max(smooth(0.24, 0.77, sin(a)), smooth(0.41, 0.02, u) * 0.83));
    c.lerp(C(0x42b3cc), smooth(0.6, 0.99, u) * (0.3 + 0.22 * k));
    return [p, c];
  }
  mesh('Breast', velvet, 68, 72, breast);
  // Mint heart, muscular radial folds and a calyx of curling petals.
  function heart(u, a) {
    const x = 0.2 - 1.471 * cos(PI * u),
      h = sin(PI * u) * (1.275 - 0.62 * u),
      f = 10 * a - 4.5 * u + 0.4 * sin(u * 9);
    const ridges = pow(0.5 + 0.5 * cos(f), 2),
      l = h * (1 + 0.084 * ridges + 0.045 * cos(5 * a + 2 * u));
    let p = V(x, 0.16 + 0.22 * sin(PI * u) + 0.69 * l * sin(a), 0.706 * l * cos(a));
    let k = gauss((u - 0.421) * 4.1);
    let c = dye(
      0x143458,
      0x14e8c6,
      0.06 + k * 0.69 + 0.21 * ridges + 0.06 * cos(20 * a + 2 * sin(10 * u + 4 * a)),
    );
    c.lerp(C(0xd7ffe0), k * (0.24 + 0.47 * ridges)).multiplyScalar(0.7 + 1.24 * k);
    return [p, c];
  }
  mesh('Suspended resonator', lumen, 58, 76, heart);
  for (let j = 0; j < 10; j++) {
    const d = (TAU * j) / 10;
    const cap = (u, v, h) => {
      let s = j % 2,
        a = d + v * (0.565 - 0.24 * u) + 0.55 * u;
      let x = -1.66 + u * (1.79 + 0.62 * s) - 0.18 * v * v * rise(u),
        r = 0.034 + 0.918 * pow(sin(u * PI * 0.735), 0.82);
      let k = pow(max(0, 1 - v * v), 0.5),
        w = 0.089 * h * k + 0.035 * cos(7 * v) + 0.045 * k;
      r += (0.14 * u * u + w) * rise(u) + 0.14 * u ** 6;
      return V(x, 0.137 + 0.22 * sin(PI * u * 0.62) + r * sin(a), r * cos(a));
    };
    mesh('Heart petal', pearl, 40, 26, (u, t) => {
      let v = cos(t) * (1 - 0.982 * u ** 3),
        h = sin(t) > 0 ? 1 : -1;
      let c = dye(0x1c143c, 0x7862a9, 0.48 + 0.21 * sin(v * 10 + u * 4) + 0.19 * cos(16 * v + u));
      c.lerp(nacre(u, v * 2), max(smooth(0.61, 0.99, u), smooth(0.39, 0.8, abs(v))));
      c.lerp(C(0x35cca0), 0.45 * gauss((u - 0.62) * 6) * gauss(v * 4));
      return [cap(u, v, h), c];
    });
    let stem = (u) => cap(u, 0, 1);
    thread('Petal vein', wire, stem, (u) => 0.014 * rise(u), 0x87ffda, 24, 5);
    light(stem(1), 0.031);
    let vein = (u) => heart(0.376 + u * 0.59, d + 0.46 * u + 0.07 * cos(17 * u + 3 * j))[0];
    thread('Prism', star, vein, (u) => 0.009 * rise(u), 0xa3ffe4, 19, 5);
  }
  thread(
    'Keel',
    pearl,
    [
      [-2.55, -0.34, 0],
      [-1.95, -0.43, 0],
      [-1.54, 0.08, 0],
      [-1.19, 0.16, 0],
    ],
    (u) => 0.298 * rise(u),
    nacre,
    32,
    14,
    0.12,
  );
  const arc = [
    [-4.51, -0.11, 0.11],
    [-4.03, -0.14, 0.564],
    [-3.42, -0.2, 1.061],
    [-2.67, -0.248, 1.79],
    [-1.74, -0.287, 2.43],
    [-0.482, -0.344, 2.699],
    [0.83, -0.252, 2.656],
    [1.965, 0.13, 2.31],
    [2.852, 0.673, 1.681],
    [3.29, 1.304, 1.209],
    [3.22, 1.928, 1.046],
    [2.704, 2.25, 1.12],
    [2.141, 2.102, 1.217],
    [1.977, 1.681, 1.179],
    [2.19, 1.412, 1.084],
    [2.472, 1.507, 1.06],
    [2.532, 1.719, 1.124],
  ];
  for (let side of [-1, 1]) {
    const curve = (p) => spline(p, side),
      arm = curve(arc);
    // Fixed lateral vectors keep the inside of the bend smooth throughout the spiral.
    const rail = (u, a, delta = 0) => {
      let d = arm(u + 0.0001)
          .sub(arm(u - 0.0001))
          .normalize(),
        v = V(0, 0, side).cross(d).normalize().multiplyScalar(side),
        w = d.clone().cross(v).multiplyScalar(side);
      let f = 5 * a + 6.2 * u + sin(12 * u),
        g = pow(0.5 + 0.5 * cos(f), 2);
      let r =
        (0.112 + 0.377 * gauss((u - 0.232) * 4.64) + 0.177 * gauss((u - 0.525) * 3.2)) *
          (1 + 0.115 * g + 0.038 * cos(12 * a + 7 * u)) *
          smooth(-0.01, 0.12, u) *
          (1 - 0.998 * u ** 11) +
        delta;
      let p = arm(u)
        .addScaledVector(v, r * cos(a) * 1.29)
        .addScaledVector(w, r * sin(a));
      let stripe = 0.5 + 0.5 * cos(9 * a + 13 * u + sin(u * 41));
      let c = dye(0x191339, 0x765c9b, 0.19 + 0.33 * g + 0.256 * stripe + 0.125 * sin(20 * a + 12 * u));
      c.lerp(
        nacre(u, a),
        max(smooth(-0.17, 0.237, cos(a) + 0.093 * sin(38 * u) + 0.075 * sin(7 * a)), smooth(0.525, 0.801, u)),
      );
      c.lerp(C(0x88efe9), 0.48 * pow(g, 3) * smooth(0.37, 0.94, u) + 0.25 * gauss((a - 4.361) * 4));
      c.multiplyScalar(0.94 + 0.051 * cos(171 * u + 4 * sin(a * 7 + u * 20)) + 0.038 * sin(a * 29 + u * 8));
      return [p, c];
    };
    mesh('Involute', pearl, 156, 54, (u, t) => rail(u, t), side > 0);
    light(arm(1), 0.062);
    for (let k = 0; k < 5; k++) {
      const line = (t) =>
        rail(0.066 + t * (0.646 - k * 0.017), 1.37 + k * 0.65 + 0.17 * sin(8 * t + 0.6 * k), 0.006)[0];
      thread(
        'Mantle rib',
        k === 0 ? pearl : velvet,
        line,
        (t) => (0.067 - 0.007 * k) * rise(t),
        k === 0 ? nacre : (u, t) => dye(0x341c50, 0x9872a6, 0.38 + 0.208 * cos(4 * t) + 0.14 * cos(8 * u)),
        69,
        8,
      );
      for (let i = 0; i < 8; i++) {
        let u = 0.168 + i * 0.083 + 0.022 * cos(i * 2 + k);
        light(
          rail(u, 1.71 + k * 0.6 + 0.14 * sin(7 * u + 0.65 * k), 0.014)[0],
          0.013 + 0.012 * sin(46 * u + k) ** 2,
          star,
          0x8af8f2,
          3,
        );
      }
    }
    const outer = (t) => rail(0.062 + 0.891 * t, 0.925 + 0.22 * sin(8 * t), 0.003)[0];
    thread('Pearly ridge', pearl, outer, (u) => 0.069 * rise(u) * (1 - u * 0.69), nacre, 103, 10, 0.075);
    light(rail(0.863, 1.47)[0], 0.038);
    // Silken lappets taper to tendrils that roll towards the body.
    for (let k = 0; k < 2; k++) {
      const rim = k
        ? curve([
            [-2.14, -0.46, 1.839],
            [-1.54, -0.846, 2.029],
            [-0.611, -1.36, 2.184],
            [0.491, -1.588, 2.295],
            [1.54, -1.289, 2.017],
            [2.59, -0.997, 1.468],
            [3.488, -1.052, 1.072],
            [4.071, -1.356, 1.169],
            [4.169, -1.602, 1.428],
            [3.896, -1.708, 1.543],
          ])
        : curve([
            [-3.381, -0.06, 1.18],
            [-2.583, -0.19, 2.268],
            [-1.735, -0.31, 3.216],
            [-0.488, -0.641, 3.972],
            [0.831, -0.82, 4.078],
            [2.177, -0.612, 3.552],
            [3.601, -0.02, 2.762],
            [4.677, 0.538, 2.609],
            [5.097, 0.467, 2.961],
            [5.021, 0.188, 3.308],
            [4.72, 0.086, 3.318],
          ]);
      const back = k
        ? curve([
            [-2.14, -0.46, 1.839],
            [-1.059, -0.526, 1.948],
            [0.065, -0.796, 1.82],
            [1.32, -0.993, 1.612],
            [2.282, -0.866, 1.268],
            [3.087, -0.864, 0.967],
            [3.766, -1.044, 0.948],
            [4.097, -1.354, 1.135],
            [4.17, -1.606, 1.428],
            [3.896, -1.708, 1.543],
          ])
        : curve([
            [-3.218, -0.126, 1.143],
            [-2.022, 0.019, 2.176],
            [-0.482, 0.021, 2.577],
            [0.843, -0.263, 2.719],
            [2.44, -0.516, 2.587],
            [3.316, -0.24, 2.287],
            [4.043, 0.172, 2.209],
            [4.761, 0.543, 2.434],
            [5.14, 0.478, 2.935],
            [5.027, 0.18, 3.302],
            [4.72, 0.086, 3.318],
          ]);
      const web = (u, v, h) => {
        const p = mix(rim(u), back(u), v),
          w = rise(u) * smooth(0.921, 0.665, u);
        let ph = 10 * PI * v + 3.6 * sin(5 * u + v),
          wave = cos(ph);
        p.y +=
          w *
          (0.227 * sin(PI * v) +
            0.065 * wave +
            0.025 * cos(ph * 2.3) +
            0.147 * h * sqrt(max(0, sin(PI * v))) +
            0.115 * sin(8 * u + 5 * v)) *
          (k ? 0.55 : 1);
        p.z += w * side * (0.075 * sin(ph * 0.7 + u * 7) * v + 0.048 * h * sin(PI * v));
        return p;
      };
      mesh(
        'Silk',
        fan,
        k ? 64 : 88,
        k ? 42 : 62,
        (u, a) => {
          const v = 0.5 - 0.5 * cos(a),
            h = a > PI ? -1 : 1,
            f = 10 * PI * v + 3.6 * sin(5 * u + v);
          let c = dye(
            0x220f48,
            0x7765ba,
            0.296 +
              0.254 * cos(f) +
              0.128 * cos(f * 2.25) +
              0.104 * cos(11 * v + 27 * u) +
              0.14 * sin(PI * u),
          );
          c.lerp(C(k ? 0x47c1bc : 0x3cbed6), smooth(0.41, 0.848, u) * 0.817 + 0.17 * gauss((v - 0.18) * 7));
          c.lerp(
            C(0xb6fff0),
            max(smooth(0.128, 0.005, v) * 0.75, smooth(0.9, 1, v) * 0.407, smooth(0.721, 0.991, u) * 0.745),
          );
          return [web(u, v, h), c];
        },
        side < 0,
      );
      thread(
        'Silk piping',
        pearl,
        (u) => web(u, 0, 1),
        (u) => (k ? 0.045 : 0.086) * pow(1.001 - u, 0.839),
        nacre,
        73,
        9,
      );
      for (let j = 0; j < 5; j++) {
        const pt = (t) => web(0.023 + 0.735 * t, 0.111 + 0.192 * j - 0.073 * sin(4 * t + j * 0.323), 1);
        thread(
          'Nerve',
          fan,
          pt,
          (t) => 0.015 * rise(t),
          (t) => dye(0x9775b7, 0x69e5ed, t),
          31,
          5,
        );
        for (let i = 0; i < 7; i++) {
          let u = 0.222 + 0.066 * i + 0.037 * sin(2.58 * i + j),
            v = 0.112 + 0.178 * j + 0.048 * sin(11 * i + j);
          light(web(u, v, 1), 0.009 + 0.011 * cos(15 * i + j) ** 2, star, 0xb7fff5, 3);
        }
      }
    }
    // The suspended resonator tensions the chords from the prow up into the scrolls.
    for (let k = 0; k < 14; k++) {
      let t = k / 13,
        u = 0.207 + 0.438 * t,
        ang = side === 1 ? 0 : PI;
      let A = rail(u, 4.901 + 0.38 * t, -0.065)[0];
      let B = heart(0.066 + 0.771 * t, ang + side * (-0.429 + 0.906 * t))[0];
      let f = (v) =>
        mix(A, B, v).add(
          V(0.06 * sin(PI * v), (0.15 + 0.11 * sin(5 * t)) * sin(PI * v), side * 0.028 * sin(PI * v)),
        );
      thread(
        'Chorus',
        wire,
        f,
        (v) => 0.009 + 0.01 * abs(cos(PI * v)) ** 5 + 0.004 * (k % 3 === 0),
        (v) => dye(0x60e9e8, 0xf0ffe0, v),
        19,
        6,
      );
      thread(
        'Sound peg',
        pearl,
        (v) => f(v * 0.217),
        (v) => 0.069 * pow(1 - v, 0.96) + 0.009,
        nacre,
        10,
        8,
      );
      light(f(0.18), 0.024);
      light(f(0.311 + 0.2 * sin(6.72 * t + 1)), 0.014, star, 0xa3fbe7, 3);
    }
    // A lower string of open resonant loops under each soundboard.
    for (let j = 0; j < 4; j++) {
      const r = j * 0.071;
      const f = spline([
        rail(0.218 + r, 4.061)[0],
        V(-1.675 + j * 0.718, -0.946 - r, side * 1.584),
        V(-0.94 + j * 0.676, -1.156 - 0.112 * cos(j), side * 1.029),
        heart(0.28 + j * 0.127, PI * 1.5 + side * 0.281)[0],
      ]);
      thread(
        'Soundbow',
        velvet,
        f,
        (v) => 0.033 + 0.028 * cos(PI * v) ** 4,
        (u, t) => dye(0x462c67, 0x99b2ce, 0.52 + 0.24 * cos(t * 3 + u * 6)),
        22,
        7,
      );
      light(f(0.515), 0.041, wire);
    }
    for (let j = 0; j < 4; j++) {
      const l = (t) => breast(0.036 + 0.92 * t, PI * 1.5 + side * (0.139 + 0.339 * j + 0.15 * sin(7 * t)))[0];
      thread(
        'Throat',
        velvet,
        l,
        (t) => 0.061 * rise(t),
        (t, a) => dye(0x221841, 0x986c99, 0.49 + 0.21 * cos(4 * a + 3 * t)),
        43,
        8,
      );
    }
    for (let j = 0; j < 3; j++) {
      let base = V(-4.37 + j * 0.218, 0.199, side * (0.108 + 0.118 * j));
      const b = curve([
        base,
        [-4.339 + 0.27 * j, 0.6, 0.133 + 0.25 * j],
        [-4.313 + 0.266 * j, 0.961 - 0.091 * j, 0.24 + 0.386 * j],
        [-4.065 + 0.23 * j, 1.407 - 0.212 * j, 0.251 + 0.5 * j],
        [-3.7 + 0.289 * j, 1.739 - 0.217 * j, 0.261 + 0.534 * j],
      ]);
      thread(
        'Coral',
        pearl,
        b,
        (t) => (0.164 - 0.026 * j) * pow(1.01 - t, 1.2) + 0.013,
        nacre,
        33,
        11,
        0.101,
      );
      light(b(1), 0.045 - 0.006 * j);
      for (let i = 0; i < 5; i++) {
        let f = 0.306 + i * 0.114;
        let p = b(f);
        let dx = i % 2 === 1 ? -0.472 : 0.354;
        let dot = b(f + 0.168).add(V(dx, 0.085 + 0.099 * cos(3 * j + i), side * 0.13));
        let sep = spline([p, mix(p, dot, 0.619).add(V(-0.057, -0.087, side * 0.021)), dot]);
        thread('Coral', pearl, sep, (t) => 0.062 * (1 - t) + 0.009, nacre, 12, 6);
        light(dot, 0.024 + 0.008 * cos(j + i * 5));
        let bud = sep(0.531).add(V(-0.016, 0.184, side * 0.06));
        thread('Coral', pearl, [sep(0.421), bud], (t) => 0.026 * (1.04 - t), nacre, 5, 5);
        light(bud, 0.021);
      }
    }
    for (let j = 0; j < 3; j++) {
      let f = curve([
        [-4.355, -0.127, 0.302],
        [-4.741, -0.204 + j * 0.09, 0.433 + j * 0.123],
        [-5.062, -0.142 + j * 0.151, 0.743 + j * 0.242],
        [-5.092, 0.118 + j * 0.236, 0.968 + j * 0.296],
        [-4.929 + 0.128 * j, 0.254 + j * 0.283, 1.144 + j * 0.312],
      ]);
      thread('Sensing lobe', pearl, f, (t) => 0.096 * (1 - t) ** 1.76 + 0.009, nacre, 25, 8);
      light(f(1), 0.036);
    }
    for (let j = 0; j < 3; j++) {
      let d = 0.154 * j;
      let f = curve([
        [0.533, 0.26, 0.285],
        [1.602, 0.312 - d, 0.305 + d],
        [2.512, 0.08 - d, 0.334 + d],
        [3.66, -0.272 - 0.6 * d, 0.409 + d],
        [4.649, -0.279 + d, 0.744 + d],
        [5.328 - 0.191 * j, 0.063 + d, 0.784 + d],
      ]);
      thread(
        'Streamers',
        fan,
        f,
        (t) => 0.103 * (1 - t) ** 2 + 0.009,
        (t) => dye(0x3b3979, 0x8aeee3, t),
        47,
        8,
      );
      light(f(1), 0.031);
    }
  }
  return ship;
}
