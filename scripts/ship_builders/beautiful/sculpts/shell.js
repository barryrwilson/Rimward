export function buildShell(T) {
  const ship = new T.Group();
  ship.name = 'Ossuary Shell';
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
    glint = mat('Silver blue photophores', 0.24, 0.1, 0x4eefff, 1.05),
    lilac = mat('Violet photophores', 0.28, 0.08, 0xbd67ff, 1.32),
    heart = mat('Heart light', 0.19, 0.03, 0xff83ff, 1.66),
    nerves = mat('Heart filaments', 0.32, 0.18, 0xa253f5, 0.52);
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
  const gold = mat('Peach nacre', 0.28, 0.37),
    violet = mat('Living amethyst', 0.28, 0.23, 0x7125bf, 0.29);
  const pulse = mat('Cold flame', 0.26, 0.11, 0xc488ff, 1.17);
  const fl = (a, p = 1) => pow(0.5 + 0.5 * cos(a), p);
  // Broad shoulders taper to a flexible caudal stalk. Dimensions are cross-section radii.
  const stations = [
    [-3.34, 0.04, 0.1, -0.1],
    [-3.08, 0.66, 0.62, -0.12],
    [-2.8, 1.21, 0.99, -0.16],
    [-2.21, 1.61, 1.29, -0.13],
    [-1.36, 1.92, 1.52, -0.06],
    [-0.46, 1.96, 1.55, -0.03],
    [0.54, 1.79, 1.39, -0.07],
    [1.5, 1.45, 1.12, -0.14],
    [2.36, 1.03, 0.81, -0.19],
    [3.19, 0.64, 0.5, -0.18],
    [3.86, 0.37, 0.27, -0.05],
    [4.46, 0.09, 0.1, 0.17],
    [4.71, 0.001, 0.001, 0.28],
  ];
  function section(x) {
    let j = 1;
    while (j < stations.length - 1 && x > stations[j][0]) j++;
    const a = stations[Math.max(0, j - 2)],
      b = stations[j - 1],
      c = stations[j],
      d = stations[Math.min(stations.length - 1, j + 1)];
    const f = c[0] - b[0],
      t = sat((x - b[0]) / f),
      h = t * t * (3 - 2 * t);
    const F = (i) =>
      b[i] +
      (c[i] - b[i]) * h +
      f * t * (1 - t) * (((1 - t) * (c[i] - a[i])) / (c[0] - a[0]) - (t * (d[i] - b[i])) / (d[0] - b[0]));
    return [F(1), F(2), F(3)];
  }
  const surface = (x, a, d = 0, s = 1) => {
    const [w, h, y] = section(x);
    return V(x, y + (h + d) * cos(a), s * (w + d) * sin(a));
  };
  grid(
    'Midnight mantle',
    skin,
    116,
    112,
    (u, v) => {
      const a = tau * v,
        x = -3.34 + 8.05 * u;
      const pleat = fl(22 * a + 1.16 * sin(x * 1.27 + cos(a) * 3), 2);
      const p = surface(x, a, (0.021 * pleat + 0.012 * cos(a * 10)) * dome(u));
      let c = cc(0x110e2e, 0x473369, 0.29 + 0.5 * pleat + 0.17 * cos(9 * a - x * 2));
      c.lerp(C(0x4173a8), 0.29 * fl(18 * a - 0.62 * x + cos(4 * a), 4));
      return [p, c];
    },
    true,
  );
  // The luminous midline is recessed between the two banks of shell.
  const ridge = (t) => surface(-3.2 + 7.3 * t, 0, 0.075);
  filament(
    'Dorsal hinge',
    silk,
    ridge,
    (t) => 0.202 * dome(t) + 0.007,
    (t, v) => cc(0x34204a, 0xa46a9b, 0.35 + 0.28 * cos(v * 31 + t * 13)),
    90,
    16,
    0.045,
  );
  filament(
    'Suture light',
    lilac,
    (t) => ridge(t).add(V(0, 0.19 * dome(t), 0)),
    (t) => 0.043 * dome(t) + 0.002,
    0xefccff,
    90,
    9,
  );
  for (let s of [-1, 1]) {
    const line = (pts) => spline(pts.map(([x, y, z]) => [x, y, s * z]));
    // Five scalloped, closed shell plates. Each curves back under its neighbour.
    for (let k = 0; k < 5; k++) {
      const st = [-2.87, -1.74, -0.55, 0.61, 1.71][k],
        w = [1.18, 1.13, 1.04, 0.99, 0.85][k],
        rise = [0.56, 0.575, 0.5, 0.405, 0.31][k],
        end = [2.29, 2.25, 2.16, 2.05, 1.9][k];
      function panel(u, v, b = 1, offset = 0) {
        const E = sin(PI * u),
          f = sin(PI * v),
          R = pow(Math.max(E, 0), 0.6),
          A = pow(Math.max(0, f), 0.6);
        const edge = 0.038 + 0.048 * fl(PI * u * 2 + 0.5);
        const theta = edge + u * (end - edge) + 0.046 * sin(v * PI) * u;
        const lead = st + w * (0.32 - 0.405 * sin(PI * u * 1.26) + 1.34 * u ** 4);
        const sweep = w * (1.04 - 0.27 * u + 0.101 * sin(PI * u * 1.4)) * (1 - pow(u, 5));
        const x = lead + sweep * v + 0.13 * w * sin(2 * PI * u) * v;
        const ruffle = fl(28 * v + 3 * sin(5 * u) - 1.04 * u, 2);
        let d = 0.045 + rise * (0.5 + 0.5 * R) * (1 - 0.62 * u) * (0.9 - 0.5 * v + 0.26 * sin(PI * v));
        d += rise * 0.45 * fl(PI * u, 4.8) * (0.58 + 0.4 * v + 0.79 * f);
        d += (0.114 * b * A + 0.026 * ruffle * A + 0.043 * fl(7.7 * v - 1.4 * u, 2)) * (1 - u ** 4);
        d += (0.043 * R + 0.125) * fl(10 * v + 0.7, 5) * (1 - v) ** 4 * (1 - u ** 4);
        d += 0.062 * R * fl(14 * u - 2.6 * v, 2) * v * (1 - u ** 3);
        const p = surface(x, theta, d + offset, s);
        p.x += 0.095 * fl(PI * u, 6) * v * w;
        return p;
      }
      grid(
        'Vault ' + (k + 1),
        ivory,
        62,
        64,
        (u, t) => {
          const v = 0.5 - 0.5 * cos(t * tau),
            h = t < 0.5 ? 1 : -1;
          let col = cc(
            0x251535,
            0x5c4383,
            0.18 + 0.32 * cos(PI * u) + 0.34 * fl(14 * v + sin(u * 6) * 1.5, 3),
          );
          col.lerp(C(0x495ab0), 0.5 * sm(0.4, 0.97, v) * fl(u * 9 - v * 3, 2));
          col.lerp(
            C(0xebbcaf),
            sm(0.72, 0.045, v) * (0.78 + 0.12 * cos(18 * v + 4 * sin(4 * u))) + 0.12 * sm(0.42, 0, u),
          );
          col.lerp(C(0xffefdf), 0.87 * sm(0.4, 0.04, v) + 0.18 * fl(19 * u + 12 * v, 3) * sm(0.5, 0.1, v));
          col.lerp(C(0x65d1e7), 0.48 * sm(0.74, 0.994, v) * sm(0.18, 0.83, u));
          col.multiplyScalar(
            (h < 0 ? 0.64 : 1) *
              (0.96 +
                0.045 * cos(172 * v + 13 * sin(3 * u)) +
                0.038 * sin(36 * v + 5 * sin(9 * u)) +
                0.035 * sin(188 * u + 7 * v)),
          );
          return [panel(u, v, h), col];
        },
        true,
      );
      const edge = (t) => panel(t, 0, 1, 0.003);
      filament(
        'Vault lip',
        ivory,
        edge,
        (t) => 0.004 + (0.091 + 0.029 * fl(PI * t, 2)) * w * (1 - t * t) ** 0.72 * sm(-0.014, 0.14, t),
        (t, v) => cc(0xa26a7f, 0xffefd5, 0.7 + 0.2 * cos(6 * tau * v + 2 * t) + 0.12 * sin(t * 9)),
        56,
        12,
        0.056,
      );
      filament(
        'Inlaid nacre',
        gold,
        (t) => panel(t, 0.255 + 0.08 * sin(PI * t), 1, 0.008),
        (t) => 0.019 * (1 - t * t) * sm(0, 0.045, t) + 0.002,
        (t) => cc(0xf6c094, 0xffebca, 0.55 + 0.41 * sin(t * 8)),
        44,
        7,
      );
      filament(
        'Suture bevel',
        ivory,
        (t) => panel(0, t, 1, 0.006),
        (t) => 0.004 + 0.067 * dome(t),
        bone,
        32,
        10,
        0.055,
      );
      // Amethyst lamellae and bioluminescent pores follow the shell growth lines.
      for (let j = 0; j < 3; j++) {
        const path = (t) => panel(0.055 + t * 0.84, 0.493 + j * 0.175 + 0.058 * sin(PI * t), 1, 0.014);
        filament(
          'Lacuna',
          j === 2 ? violet : silk,
          path,
          (t) => 0.003 + 0.022 * dome(t),
          (t) => cc(0x77438c, 0xe0a5d8, 0.6 + 0.37 * cos(7 * t)),
          35,
          6,
        );
        for (let n = 0; n < 7; n++) {
          let t = 0.203 + n * 0.092 + 0.012 * cos(n * 2.1 + j);
          dot(
            'Phosphor',
            j === 2 ? glint : lilac,
            path(t),
            (0.026 + 0.015 * sin(t * PI)) * (0.81 + 0.19 * sin(n * 3 + j)),
            j === 2 ? 0x82fffb : 0xffc5ef,
            4,
          );
        }
      }
      // A polished teardrop sits in the recess beside the dorsal seam.
      const bud = (t) => panel(0.038 + 0.097 * sin(t * PI), 0.2 + 0.76 * t, 1, 0.02);
      filament('Opal setting', gold, bud, (t) => 0.007 + 0.047 * dome(t), bone, 28, 8);
      filament(
        'Opal',
        violet,
        (t) => panel(0.044 + 0.065 * sin(t * PI), 0.23 + 0.66 * t, 1, 0.042),
        (t) => 0.002 + 0.062 * dome(t),
        (t) => cc(0x54489c, 0xffe4fa, 0.82 * fl(t * 4.4 - 0.43, 2)),
        26,
        10,
      );
    }
    // Flush chevrons cradle the heart and pass into the jawline.
    const crown = line([
      [-3.74, -0.2, 0.32],
      [-3.65, 0.16, 0.5],
      [-3.46, 0.5, 0.61],
      [-3.26, 0.91, 0.57],
      [-2.95, 1.27, 0.42],
      [-2.54, 1.5, 0.18],
      [-2.03, 1.7, 0.12],
    ]);
    const mandible = line([
      [-3.74, -0.2, 0.32],
      [-3.47, 0.09, 0.91],
      [-3.03, 0.32, 1.33],
      [-2.67, 0.61, 1.51],
      [-2.59, 1.09, 0.97],
      [-2.3, 1.38, 0.52],
      [-2.03, 1.7, 0.12],
    ]);
    const forehead = (u, v, sg = 1) => {
      const p = vlerp(crown(u), mandible(u), v),
        r = dome(u) * dome(v);
      p.x -= (0.185 + 0.06 * sg) * r;
      p.z += s * (0.21 + 0.06 * sg) * r;
      p.y += (0.08 + 0.095 * sg) * r;
      return p;
    };
    grid(
      'Pearl collar',
      ivory,
      46,
      44,
      (u, t) => {
        const v = 0.5 - 0.5 * cos(tau * t),
          sg = t > 0.5 ? -1 : 1;
        return [
          forehead(u, v, sg),
          cc(0x352157, 0xffebce, 0.88 - 0.87 * v + 0.095 * cos(6 * PI * v - 3 * u)),
        ];
      },
      true,
    );
    filament('Diadem', ivory, crown, (t) => 0.003 + 0.099 * dome(t), bone, 44, 14, 0.055);
    filament('Cheek line', gold, mandible, (t) => 0.006 + 0.037 * dome(t), bone, 44, 8);
    for (let j = 0; j < 4; j++) {
      const path = (t) => forehead(0.026 + 0.89 * t, 0.207 + 0.162 * j + 0.082 * sin(5 * t + 0.4 * j));
      filament(
        'Tear line',
        j === 2 ? violet : gold,
        path,
        (t) => 0.002 + 0.017 * dome(t),
        (t) => cc(0xb88cad, 0xffecc9, 0.35 + 0.4 * sin(t * 5)),
        38,
        7,
      );
      for (let i = 0; i < 7; i++)
        dot(
          'Brow fleck',
          j === 2 ? glint : lilac,
          path(0.26 + 0.046 * i + 0.03 * j),
          0.022 - 0.0017 * i,
          0xffefff,
          4,
        );
    }
    const high = line([
      [-3.81, 0.22, 0.043],
      [-3.72, 0.51, 0.18],
      [-3.47, 0.76, 0.31],
      [-3.28, 1.01, 0.34],
      [-2.96, 1.29, 0.26],
      [-2.52, 1.5, 0.12],
    ]);
    filament('Brow taper', ivory, high, (t) => 0.011 + 0.068 * dome(t), bone, 40, 10, 0.063);
    for (let i = 0; i < 6; i++) {
      const a = i / 6;
      const q = high(0.08 + 0.132 * i),
        r = crown(0.24 + 0.102 * i);
      const q2 = vlerp(q, r, 0.51).add(V(-0.1, 0.056, 0.047 * s));
      filament('Circlet', gold, [q, q2, r], (t) => 0.007 + 0.014 * dome(t), 0xe8bbad, 14, 6);
      dot('Circlet gem', lilac, q2, 0.035, 0xffacf6, 5);
    }
    const chin = line([
      [-3.62, -0.74, 0.08],
      [-3.32, -0.88, 0.63],
      [-2.57, -0.97, 1.02],
      [-1.8, -1.02, 1.51],
      [-1.02, -0.83, 1.83],
      [0.33, -0.42, 1.94],
      [1.46, -0.33, 1.62],
      [2.64, -0.37, 1.03],
      [3.93, -0.03, 0.29],
    ]);
    filament(
      'Jaw',
      ivory,
      chin,
      (t) => 0.006 + 0.145 * dome(t),
      (t, v) => cc(0x5a3864, 0xffdfc2, 0.61 + 0.21 * cos(24 * v + 4 * t) + 0.18 * sin(11 * t)),
      78,
      14,
      0.073,
    );
    for (let j = 0; j < 6; j++) {
      let h = j / 5;
      const fold = (t) =>
        surface(
          -3.07 + (7.08 - 0.32 * h) * t,
          1.75 + 0.238 * j + 0.09 * (1 - t) ** 3 - 0.165 * sin(t * PI),
          (0.025 + 0.062 * (1 - h)) * dome(t),
          s,
        );
      filament(
        'Mantle fold',
        silk,
        fold,
        (t) => 0.003 + (0.16 - 0.038 * h) * dome(t),
        (t, v) => cc(0x171434, 0x675483, 0.29 + 0.25 * cos(v * 20 + 0.47 * j) + 0.28 * cos(v * 6 + 2 * t)),
        76,
        14,
        0.083,
      );
      const lit = (t) =>
        surface(
          -2.94 + 6.76 * t,
          1.75 + 0.238 * j + 0.09 * (1 - t) ** 3 - 0.165 * sin(t * PI),
          (0.175 + 0.061 * (1 - h)) * dome(t),
          s,
        );
      filament(
        'Mantle lining',
        j === 1 ? violet : silk,
        lit,
        (t) => 0.001 + 0.023 * dome(t),
        (t) => cc(0x522780, 0x69c0e4, 0.5 + 0.48 * cos(t * 7.5 - 0.34 * j)),
        56,
        7,
      );
      for (let k = 0; k < 14; k++)
        dot(
          'Nerve light',
          j === 1 ? lilac : glint,
          lit(0.08 + 0.061 * k + 0.01 * sin(j + k)),
          0.012 + 0.009 * fl(k * 1.7 + 3 * j),
          0xaeefef,
          3,
        );
    }
    // A flexible, tightly held tail. The hard plates end well ahead of the tips.
    for (let j = 0; j < 4; j++) {
      const a = j * 0.81 + 0.34;
      const plume = (t) => {
        const x = 1.84 + t * (3.8 - 0.145 * j),
          lift = sm(3.6, 5.6, x);
        const p = surface(x, a + 0.38 * sin(t * 3.6), 0.055 + 0.085 * sin(t * PI), s);
        p.y += lift * (0.24 + 0.14 * j + 0.23 * cos(4.7 * t + 1.7 * j)) + 0.07 * sin(5 * t);
        p.z += s * lift * (0.21 + j * 0.102);
        return p;
      };
      filament(
        'Sculling cord',
        j === 0 ? ivory : silk,
        plume,
        (t) => 0.004 + 0.171 * sm(0, 0.29, t) * pow(1 - t, 0.79),
        (t, v) =>
          cc(
            j === 0 ? 0x995c7a : 0x342059,
            j === 0 ? 0xffdec0 : 0x96a8e6,
            0.47 + 0.23 * cos(6 * PI * v - t * 2) + 0.19 * cos(5 * t),
          ),
        62,
        12,
        0.087,
      );
      for (let k = 0; k < 2; k++) {
        const thin = (t) =>
          plume(0.26 + 0.74 * t).add(
            V(
              0.31 * t * t + 0.09 * k * t * t,
              0.13 * dome(t) * (k ? 1 : -1) - 0.21 * t * t,
              0.093 * s * sin(t * PI),
            ),
          );
        filament(
          'Thread',
          silk,
          thin,
          (t) => 0.002 + 0.023 * (1 - t),
          (t) => cc(0xc6a8e6, 0x70e2ff, t),
          42,
          6,
        );
        dot('Tail light', glint, thin(0.992), 0.019, 0x84f2ef, 4);
      }
    }
  }
  // A fan of small branching arches enfolds the luminous violet heart.
  function mask(a, b) {
    const q = V(-3.81 + 0.67 * a * a + 0.52 * b * b, 0.94 * b + 0.038, 1.28 * a * (0.84 + 0.18 * b));
    q.x -= 0.038 * cos(20 * a + 5 * b) * sin(PI * b) * a * a;
    return q;
  }
  grid('Heart chamber', skin, 54, 70, (u, v) => {
    let b = 2 * u - 1,
      a = (2 * v - 1) * pow(sin(u * PI), 0.48),
      d = Math.hypot(a, b);
    return [mask(a, b), cc(0x33134e, 0xdd82ff, pow(1 - sat(d), 2))];
  });
  const gem = mat('Heart of nacre', 0.24, 0.13, 0xad36fc, 0.24);
  function core(u, v, h = 0) {
    const A = u * PI,
      B = tau * v,
      k = sin(A),
      w = fl(B * 9 - 2.44 * A, 3);
    const d = k * (1 + 0.021 * w);
    return V(-3.768 - (0.318 + h) * cos(A), 0.082 + (0.557 + h) * cos(B) * d, (0.349 + h) * sin(B) * d);
  }
  grid(
    'Amethyst core',
    gem,
    52,
    88,
    (u, v) => {
      const a = u * PI,
        k = sin(a),
        ph = v * tau * 9 - 2.44 * a;
      const c = cc(0x321344, 0xa549fe, 0.42 + 0.56 * fl(ph, 3));
      c.lerp(C(0xff9bff), sm(0.98, 0.53, k) * (0.95 - 0.17 * fl(ph * 2, 4)));
      c.lerp(C(0xfff1ff).multiplyScalar(2.9), sm(0.68, 0.07, k));
      c.multiplyScalar(0.86 + 0.4 * fl(41 * a + sin(ph) * 2, 3) + 0.22 * fl(ph, 3));
      return [core(u, v), c];
    },
    true,
  );
  for (let j = 0; j < 11; j++) {
    const l = (t) => core(0.065 + 0.481 * t, j / 11 + 0.058 * t + 0.013 * sin(4 * t), 0.008);
    filament(
      'Heart stria',
      nerves,
      l,
      (t) => 0.002 + 0.008 * dome(t),
      (t) => cc(0xfff4ff, 0xeea3ff, t),
      32,
      6,
    );
    dot('Heart bead', heart, l(0.46), 0.013, 0xffdbfe, 4);
  }
  const crownTip = spline([
    [-3.75, 0.52, 0],
    [-3.6, 0.85, 0],
    [-3.22, 1.25, 0],
    [-2.68, 1.55, 0],
    [-2.02, 1.64, 0],
    [-1.43, 1.6, 0],
  ]);
  filament('Keystone', ivory, crownTip, (t) => 0.006 + 0.136 * dome(t), bone, 42, 14, 0.06);
  filament(
    'Starstone',
    violet,
    (t) => crownTip(t).add(V(-0.072 * dome(t), 0.096 * dome(t), 0)),
    (t) => 0.003 + 0.083 * dome(t),
    0xba98f9,
    36,
    10,
  );
  for (let s of [-1, 1]) {
    let n = (a, b, m = 0.045) => mask(a * s, b).add(V(-m, 0, 0));
    const contour = (a, b, m = 0.045) => n(a, b, m).add(V(-0.115 * (1 - b * b), 0, 0));
    const main = spline([
      contour(0.01, -1.19, 0.27),
      contour(0.14, -0.71, 0.19),
      contour(0.46, -0.14, 0.128),
      contour(0.58, 0.29, 0.12),
      contour(0.69, 0.68, 0.03),
      contour(0.92, 0.89, -0.08),
    ]);
    filament('Heart guard', ivory, main, (t) => 0.068 * dome(t) + 0.004, bone, 45, 12, 0.104);
    for (let j = 0; j < 7; j++) {
      let t = 0.12 + j * 0.099,
        b = -0.91 + j * 0.211;
      let p = main(t);
      let mid = p.clone().add(V(0.085, 0.072, s * 0.21));
      let end = V(-2.21 + 0.085 * j, Math.min(0.58, b + 0.36), s * (0.79 + j * 0.068));
      const branch = spline([p, mid, vlerp(mid, end, 0.62).add(V(-0.13, 0.13, 0.1 * s)), end]);
      filament('Coronary arches', ivory, branch, (t) => 0.029 * dome(t) + 0.013, 0xd6a5b4, 24, 7);
      for (let k = 0; k < 3; k++) {
        let a = 0.12 + k * 0.174,
          pt = branch(a),
          q = branch(a + 0.19).add(V(0.07, 0.16, 0.035 * s));
        filament(
          'Lace',
          ivory,
          [pt, vlerp(pt, q, 0.55).add(V(-0.044, 0.04, -0.035 * s)), q],
          (t) => 0.016 * (1 - t) + 0.002,
          0xf9c6bb,
          9,
          5,
        );
        dot('Lace light', lilac, pt, 0.016, 0xffdbff, 4);
      }
      if (j < 6) {
        let p = contour(0.01, -0.9 + j * 0.14, 0.134);
        filament(
          'Heart fan',
          ivory,
          [
            p,
            p.clone().add(V(-0.04, 0.145, 0.1 * s)),
            vlerp(p, main(0.36 + 0.084 * j), 0.6).add(V(-0.046, 0.07, 0.02 * s)),
            main(0.36 + 0.084 * j),
          ],
          (t) => 0.018 * dome(t) + 0.004,
          0xf7d5c5,
          22,
          7,
        );
      }
    }
  }
  return ship;
}
