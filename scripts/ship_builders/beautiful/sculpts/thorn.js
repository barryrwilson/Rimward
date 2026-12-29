// Thorn-Cilia. Three swept living keels, each with a fully open lancet through it.
export function buildThorn(T) {
  const thorn = new T.Group();
  thorn.name = 'Thorn-Cilia';
  const { cos, sin, PI, abs, sqrt, exp, max, min } = Math,
    TAU = 2 * PI;
  const V = (...p) => new T.Vector3(...p),
    C = (h) => new T.Color(h);
  const clamp = (x) => min(1, max(0, x)),
    bump = (t) => max(0, sin(t * PI)),
    fade = (a, b, t) => {
      let q = clamp((t - a) / (b - a));
      return q * q * (3 - 2 * q);
    };
  const g = (x) => exp(-x * x),
    mix = (a, b, x) => C(a).lerp(C(b), clamp(x));
  const mat = (name, roughness, metalness, emissive = 0, emissiveIntensity = 0) =>
    new T.MeshStandardMaterial({
      name,
      roughness,
      metalness,
      emissive,
      emissiveIntensity,
      vertexColors: true,
      side: T.DoubleSide,
    });
  const sk = mat('Petrol velvet', 0.36, 0.16),
    pearl = mat('Fluted nacre', 0.325, 0.2),
    wing = mat('Blue opal sail', 0.32, 0.165),
    nerve = mat('Nerve thread', 0.25, 0.11, 0x18cee8, 0.48),
    light = mat('Cyan photophore', 0.22, 0.04, 0x4df7ff, 1.4),
    pulse = mat('Slipstream pulse', 0.25, 0.13, 0x10cad9, 0.36);
  function geo(name, m, n, h, make) {
    const pts = [],
      colors = [],
      indices = [];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j < h; j++) {
        const [p, c] = make(i / n, (j * TAU) / h, i, j);
        pts.push(p.x, p.y, p.z);
        colors.push(c.r, c.g, c.b);
        if (i < n) {
          let k = i * h + j,
            l = i * h + ((j + 1) % h);
          indices.push(k, l, k + h, l, l + h, k + h);
        }
      }
    const b = new T.BufferGeometry();
    for (const [k, a] of [
      ['position', pts],
      ['color', colors],
    ])
      b.setAttribute(k, new T.Float32BufferAttribute(a, 3));
    b.setIndex(indices);
    b.computeVertexNormals();
    const o = new T.Mesh(b, m);
    o.name = name;
    thorn.add(o);
  }
  function curve(points) {
    const c = new T.CatmullRomCurve3(
      points.map((p) => (p.isVector3 ? p : V(...p))),
      false,
      'catmullrom',
      0.5,
    );
    return (t) => c.getPoint(clamp(t));
  }
  const ivory = (t, a) =>
    mix(0x826898, 0xffebca, 0.62 + 0.26 * cos(5 * a + t * 8) + 0.08 * cos(a * 13 - t * 7));
  function reed(name, m, fn, rad, col, n = 40, h = 8, flute = 0) {
    const pt = Array.from({ length: n + 1 }, (_, i) => fn(i / n));
    let v = V(0, 1, 0);
    const frame = pt.map((p, i) => {
      let d = pt[min(n, i + 1)]
        .clone()
        .sub(pt[max(0, i - 1)])
        .normalize();
      if (abs(v.dot(d)) > 0.97) v = abs(d.x) > 0.93 ? V(0, 0, 1) : V(1, 0, 0);
      let b = d.clone().cross(v).normalize();
      v = b.clone().cross(d).normalize();
      return [v, b];
    });
    geo(name, m, n, h, (t, a, i) => {
      let [v, b] = frame[i],
        r = rad(t) * (1 + flute * cos(5 * a + 7 * t));
      if (i === 0 || i === n) r = 0;
      return [
        pt[i]
          .clone()
          .addScaledVector(v, r * cos(a))
          .addScaledVector(b, r * sin(a)),
        typeof col === 'function' ? col(t, a) : C(col),
      ];
    });
  }
  function spot(p, r, m = light, c = 0xbaffff) {
    geo('Photophore', m, 4, 7, (u, t) => [
      p.clone().add(V(r * cos(u * PI), r * sin(u * PI) * cos(t), r * sin(u * PI) * sin(t))),
      C(c),
    ]);
  }
  const back = (x) => 0.21 * sin(0.68 * x + 1.23) - 0.038 * x;
  const tilt = (x) => 0.075 * sin(1.24 * x) - 0.03 * x;
  function space(x, r, a, l = 0) {
    const t = a + tilt(x) * 0.48;
    return V(x, back(x) + r * cos(t) - l * sin(t), r * sin(t) + l * cos(t));
  }
  function core(t, a) {
    const x = -5 + 8.48 * t,
      hull = bump(t) ** 0.79 * (0.39 + 0.125 * cos(5 * t + 2.9)) * (0.52 + 0.48 * fade(0, 0.39, t));
    const r =
      hull * (1 + 0.148 * cos(3 * a) + 0.049 * cos(9 * a + 1.1 * sin(7 * t)) + 0.028 * cos(15 * a + 4 * t));
    return space(x, r, a);
  }
  geo('Undulating spinal mantle', sk, 142, 90, (t, a) => {
    const l = 0.5 + 0.5 * cos(3 * a + 1.17 * sin(t * 5)),
      h = 0.5 + 0.5 * cos(12 * a + 1.7 * sin(t * 5));
    let c = mix(0x0d1634, 0x215076, 0.16 + 0.3 * l + 0.27 * h + 0.12 * sin(7 * t + 5 * a));
    c.lerp(C(0x70448c), 0.61 * (1 - h) * l);
    c.lerp(C(0x55dddc), 0.47 * g(12 * (l - 0.43)) * h);
    c.lerp(ivory(t, a), fade(0.36, 0, t) * 0.82 + 0.16 * h * h * h);
    return [core(t, a), c];
  });
  // A cyan ovoid held under a fluted, open wishbone on the prow.
  const seed = (u, a) => {
    let x = -3.82 + 1.72 * u,
      s = bump(u) ** 0.6 * (1 + 0.045 * cos(a * 6 + 6 * u));
    return space(x, 0.254 + 0.135 * u + 0.224 * s * cos(a), 0, 0.28 * s * sin(a));
  };
  geo('Resonance pearl', pulse, 49, 36, (u, a) => [
    seed(u, a),
    mix(0x035376, 0x90ffff, 0.12 + 0.85 * g((u - 0.48) * 3.7) * (0.64 + 0.36 * cos(a * 8 + 4 * u))),
  ]);
  for (const sign of [-1, 1]) {
    const p = curve([
      [-4.62, 0.083, 0.01],
      [-3.89, 0.22, 0.15],
      [-3.12, 0.33, 0.339],
      [-2.43, 0.47, 0.33],
      [-1.96, 0.54, 0.11],
      [-1.68, 0.55, 0.02],
    ]);
    const line = (t) => {
      let q = p(t);
      return space(q.x, q.y, 0, q.z * sign);
    };
    reed('Brow ridges', pearl, line, (t) => 0.1 * bump(t) ** 0.85, ivory, 48, 14, 0.125);
    for (let j = 0; j < 7; j++) {
      let t = 0.21 + 0.086 * j;
      reed(
        'Brow reticulum',
        nerve,
        curve([
          line(0.26 + 0.069 * j),
          seed(t, sign * 1.17),
          seed(t + 0.06, 0.87 * sign),
          seed(t + 0.15, 0.28 * sign),
        ]),
        (t) => 0.012 * bump(t) ** 0.4,
        0x85fafa,
        16,
        6,
      );
    }
  }
  // A swept outer sickle and a branching lower keel form an uninterrupted opening.
  for (let i = 0; i < 3; i++) {
    const top = i === 0,
      a = top ? 0 : (i === 1 ? 1 : -1) * 1.93,
      mirror = i === 2 ? -1 : 1;
    const size = top ? 0.757 : 1.035,
      reach = top ? 0.845 : 1;
    const world = (q, lift = 0) => {
      const [x, r, d] = [q.x * reach - (top ? 0.12 : 0), q.y * size, q.z];
      const twist = ((top ? 0.18 * sin(1.2 * x + 0.92) : 0.215 * sin(0.89 * x + 0.04) - 0.09) * r) / 2.98;
      return space(x, r, a, (twist + d + lift) * mirror);
    };
    const edge = curve([
      [-3.34, 0.103, 0],
      [-2.18, 0.86, 0.038],
      [-0.83, 1.79, 0.102],
      [0.78, 2.54, 0.19],
      [2.22, 2.88, 0.14],
      [3.46, 2.74, 0.07],
      [4.06, 2.29, -0.021],
      [4.361, 1.665, -0.09],
    ]);
    const trailing = curve([
      [-3.34, 0.103, 0],
      [-1.7, 0.366, 0],
      [-0.13, 1.04, 0.036],
      [1.14, 1.496, 0.078],
      [2.1, 1.916, 0.087],
      [3.16, 2.04, 0.026],
      [3.937, 2.034, -0.039],
      [4.361, 1.665, -0.09],
    ]);
    const lowerPath = curve([
      [-2.28, 0.155, 0],
      [-0.83, 0.37, 0.006],
      [0.61, 0.59, 0.038],
      [1.57, 0.782, 0.079],
      [2.281, 1.17, 0.105],
      [2.65, 1.66, 0.121],
      [2.54, 2.27, 0.11],
    ]);
    const bridgeA = (t) => {
      const p = lowerPath(t);
      const x = p.x * reach - (top ? 0.12 : 0),
        u = (x + 5) / 8.48;
      const r = core(u, a).distanceTo(V(x, back(x), 0));
      const target = r / size - 0.12 * fade(0.18, 0, t) + 0.028 * fade(0.05, 0.21, t);
      p.y += (target - p.y) * fade(0.512, 0.245, t);
      p.z *= fade(0.05, 0.34, t);
      return p;
    };
    const bridgeB = curve([
      [-2.28, 0.155, 0],
      [-0.1, 0.132, -0.02],
      [1.12, 0.19, -0.03],
      [2.04, 0.31, -0.038],
      [3.0, 0.576, -0.038],
      [3.52, 1.317, -0.047],
      [3.58, 2.265, 0.034],
    ]);
    function foil(u, v, s, B) {
      let q = (B ? bridgeA : edge)(u).lerp((B ? bridgeB : trailing)(u), v);
      const w = bump(u) ** 0.51 * fade(1, 0.92, u),
        chord = bump(v) ** 0.64,
        texture = cos((11 * u - 2.3 * v + 1.6 * v * v) * TAU);
      const h =
        (0.125 + 0.055 * cos(v * 5 + u * 1.2) + 0.098 * g((v - 0.13) * 8)) * s +
        0.048 * cos(v * 4.2 + 3.1 * u) +
        0.014 * texture;
      q.x += 0.048 * texture * v ** 3 * w;
      q.y += 0.057 * sin(42 * u + 6 * v) * v ** 2 * w;
      if (B) q.y -= 0.36 * fade(0.42, 0.68, u) * fade(0.87, 0.69, u) * v * v;
      return world(q, w * chord * h * (B ? 0.72 * fade(0.04, 0.39, u) : 1));
    }
    for (const B of [false, true]) {
      geo(B ? 'Cupped inner vein' : 'Swept sickle', wing, B ? 72 : 130, B ? 36 : 64, (u, t) => {
        const v = 0.5 - 0.5 * cos(t),
          s = t < PI ? 1 : -1,
          wave = 11 * u - 2.3 * v + 1.6 * v * v;
        let gleam = (0.5 + 0.5 * sin(TAU * wave)) ** 4;
        const col = mix(
          0x281547,
          0x12789b,
          0.49 + 0.18 * sin(11 * u - 6 * v) + 0.21 * gleam + 0.076 * cos(114 * u - 7 * v),
        );
        col.lerp(C(0x8846be), 0.31 * (0.5 + 0.5 * cos(21 * v + 10 * u)) * (1 - 0.62 * u));
        col.lerp(C(0x60f4ed), 0.73 * fade(0.72, 1, v) + 0.12 * gleam);
        const iridescence = 0.74 + 0.15 * cos(39 * v + 4 * u) + 0.086 * sin(66 * v + 13 * u);
        col.lerp(C(0xffebd0), fade(B ? 0.335 : 0.495, 0, v) * iridescence + 0.21 * fade(0.73, 1, u));
        if (B) col.lerp(C(0x262042), 0.965 * fade(0.49, 0.126, u));
        else col.lerp(C(0x2a2544), 0.64 * fade(0.19, 0.045, u));
        return [foil(u, v, s, B), col];
      });
      reed(
        B ? 'Pierced edge' : 'Nacre keel',
        pearl,
        (t) => world((B ? bridgeA : edge)(t)),
        (t) => (B ? 0.074 * fade(0.062, 0.31, t) : 0.143) * bump(t) ** 0.59 * (1.48 - t) * fade(1, 0.936, t),
        (t, v) =>
          ivory(t, v).lerp(C(0x30244f), B ? 0.986 * fade(0.455, 0.128, t) : 0.53 * fade(0.17, 0.065, t)),
        90,
        16,
        0.11,
      );
      for (const s of [-1, 1]) {
        const v = (t) => (B ? 0.6 : 0.41) + 0.12 * cos(4 * t) - 0.068 * sin(8 * t);
        reed(
          'Pulse canal',
          nerve,
          (t) => foil(t, v(t), s, B),
          (t) => 0.018 * bump(t) ** 0.8 * fade(1, 0.94, t),
          0x2bc4e7,
          78,
          6,
        );
        const l = (t) => foil(t, 0.77 + 0.104 * cos(t * 5 + 1), s, B);
        reed(
          'Folded rim',
          sk,
          l,
          (t) => 0.023 * bump(t) ** 0.73 * fade(1, 0.941, t),
          (t, k) => mix(0x173550, 0x96e4df, 0.43 + 0.28 * cos(k * 2)),
          70,
          6,
        );
        for (let j = 0; j < (B ? 5 : 9); j++) {
          let u = 0.094 + 0.089 * j + (B ? 0.169 : 0),
            du = 0.126 + 0.03 * sin(j * 2.4);
          const branch = (t) => foil(u + du * t, v(u) + (0.988 - v(u)) * t * t, s, B);
          reed('Venation', nerve, branch, (t) => 0.0097 * (1 - 0.77 * t), 0x4088c8, 16, 5);
          spot(branch(0.62), 0.013 + 0.005 * cos(2.23 * j));
          if (!B) {
            spot(branch(0.75), 0.009);
            spot(foil(u, 0.316, s, B), 0.012);
            spot(foil(u + 0.021, 0.306, s, B), 0.007);
          }
        }
      }
    }
    // A forked strake ties the sickle into a continuous band along the centre body.
    for (const s of [-1, 1]) {
      const brow = (u) =>
        core(0.006 + 0.936 * u, a + s * (0.14 + 0.431 * bump(u) ** 0.74 + 0.142 * cos(3 * PI * u)));
      reed(
        'Hull strake',
        pearl,
        brow,
        (u) => 0.088 * bump(u) ** 0.72 * (1.44 - u),
        (u, t) => ivory(u, t).lerp(C(0x1a356a), fade(0.33, 0.86, u) * 0.96),
        70,
        12,
        0.107,
      );
      reed(
        'Signal vein',
        nerve,
        (t) => core(0.23 + t * 0.632, a + s * (0.316 + 0.393 * bump(t))),
        (t) => 0.014 * bump(t) ** 0.53,
        0x3eede4,
        62,
        6,
      );
    }
    // Streaming paired feelers continue the lower edge back into free space.
    const fin = curve([
      [1.55, 0.176, 0.01],
      [2.64, 0.475, -0.021],
      [3.166, 0.698, 0.01],
      [3.72, 0.755, 0.014],
      [4.325, 0.56, 0.123],
      [4.645, 0.457, 0.176],
    ]);
    reed(
      'Afterknot',
      pearl,
      (t) => world(fin(t)),
      (u) => 0.064 * bump(u) ** 0.54 * (1.37 - u),
      (t) => mix(0x20315a, 0x4acdda, t),
      49,
      10,
      0.06,
    );
    for (let k = 0; k < 5; k++) {
      const f = (t) => {
        let x = 1.82 + (3.12 - 0.139 * k) * t;
        return space(
          x,
          0.071 + fade(0, 0.27, t) * (0.045 + 0.065 * k + 0.127 * sin(6.24 * t + 0.48 * k) + 0.106 * t),
          a + 0.21 * sin(6 * t + k),
          0.092 * (k - 2) * t,
        );
      };
      reed(
        'Cilia',
        sk,
        f,
        (t) => (0.037 * (1 - t) ** 1.19 + 0.003) * (1 - 0.066 * k),
        (t) => mix(0x341862, 0x5dd0e5, t ** 0.7),
        43,
        7,
      );
      for (let j = 0; j < 3; j++) spot(f(0.94 - 0.044 * j), 0.014 - 0.002 * j);
    }
  }
  return thorn;
}
