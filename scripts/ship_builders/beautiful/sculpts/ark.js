// Spore-Ark • full-round living sculpture. Units measured along the trunk.
export function buildArk(T) {
  const ark = new T.Group();
  ark.name = 'Spore-Ark';
  const { sin, cos, abs, pow, sqrt, exp, PI, max, min } = Math,
    tw = 2 * PI,
    V = T.Vector3;
  let seed = 73041;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sat = (x) => max(0, min(1, x)),
    fade = (a, b, x) => {
      let k = sat((x - a) / (b - a));
      return k * k * (3 - 2 * k);
    };
  const g = (x) => exp(-x * x),
    vec = (p) => new V(...p);
  const pal = new Map();
  function C(h) {
    if (typeof h !== 'string') return h.clone();
    if (!pal.has(h)) pal.set(h, new T.Color(h));
    return pal.get(h).clone();
  }
  const mix = (a, b, k) => C(a).lerp(C(b), sat(k)),
    tint = (a, v) => C(a).multiplyScalar(max(0.05, v));
  function spline(points, t) {
    const q = sat(t) * (points.length - 1),
      i = Math.floor(q),
      f = q - i;
    const a = points[max(0, i - 1)],
      b = points[i],
      c = points[min(i + 1, points.length - 1)],
      d = points[min(i + 2, points.length - 1)];
    return b.map(
      (v, k) =>
        v +
        0.5 *
          f *
          (c[k] - a[k] + f * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + f * (3 * (v - c[k]) + d[k] - a[k]))),
    );
  }
  function mat(name, rough, metal = 0, em = 0, power = 1) {
    return new T.MeshStandardMaterial({
      name,
      color: 0xffffff,
      roughness: rough,
      metalness: metal,
      side: T.DoubleSide,
      vertexColors: true,
      emissive: em,
      emissiveIntensity: power,
    });
  }
  const mantle = mat('Living mantle', 0.49, 0.065),
    shell = mat('Pearl nacre', 0.35, 0.18),
    podMat = mat('Seed glass', 0.25, 0.1, 0xff840e, 0.24),
    veinMat = mat('Seed nerves', 0.47, 0.08, 0xffae32, 0.41),
    film = mat('Silk veil', 0.34, 0.19, 0x027174, 0.18),
    beacon = mat('Symbionts', 0.29, 0.1, 0x58faff, 1.25);
  // Smooth wrapped sections with folded seam and no UV splits.
  function wrap(name, N, M, fn, matl, flip = false) {
    const pos = [],
      ix = [],
      colors = [];
    for (let i = 0; i <= N; i++)
      for (let j = 0; j < M; j++) {
        let [x, y, z, c] = fn(i / N, (j * tw) / M);
        pos.push(x, y, z);
        colors.push(c.r, c.g, c.b);
        if (i === N) continue;
        let a = i * M + j,
          b = i * M + ((j + 1) % M);
        flip ? ix.push(a, b, a + M, b, b + M, a + M) : ix.push(a, a + M, b, b, a + M, b + M);
      }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(ix);
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, matl);
    mesh.name = name;
    ark.add(mesh);
  }
  function bead(p, r, c = '#a6ffff', matl = beacon) {
    wrap(
      'Lumen',
      4,
      7,
      (u, t) => [
        p[0] + r * sin(PI * u) * cos(t),
        p[1] - r * cos(PI * u),
        p[2] + r * sin(PI * u) * sin(t),
        C(c),
      ],
      matl,
    );
  }
  function reed(name, pts, N, M, r, color, matl = shell, squish = 1) {
    const curve = new T.CatmullRomCurve3(pts.map(vec));
    const sections = [];
    let xaxis = new V(0, 0, 1);
    for (let j = 0; j <= N; j++) {
      const u = j / N,
        loc = curve.getPoint(u),
        dir = curve.getTangent(u);
      if (abs(dir.dot(xaxis)) > 0.99) xaxis = new V(0, 1, 0);
      let side = new V().crossVectors(xaxis, dir).normalize();
      xaxis = new V().crossVectors(dir, side).normalize();
      sections.push([loc, side, xaxis]);
    }
    wrap(
      name,
      N,
      M,
      (u, t) => {
        const [p, a, b] = sections[Math.round(u * N)],
          rad = r(u, t);
        const l = p
          .clone()
          .addScaledVector(a, cos(t) * rad)
          .addScaledVector(b, sin(t) * rad * squish);
        return [l.x, l.y, l.z, color(u, t)];
      },
      matl,
      true,
    );
  }
  const eggs = [
    [-1.69, -0.075, 1.22, 1],
    [0.22, -0.226, 1.034, 0.825],
    [1.84, -0.312, 0.816, 0.656],
  ];
  // Longitudinal profile: x, midline, half-depth, half-beam.
  const hull = [
    [-5, 0.465, 0.001, 0.001],
    [-4.86, 0.436, 0.205, 0.32],
    [-4.54, 0.33, 0.459, 0.644],
    [-4.13, 0.22, 0.648, 0.875],
    [-3.56, 0.126, 0.798, 1.059],
    [-2.92, 0.032, 0.895, 1.221],
    [-2.25, -0.024, 0.928, 1.313],
    [-1.55, -0.07, 0.906, 1.29],
    [-0.62, -0.121, 0.861, 1.212],
    [0.31, -0.176, 0.777, 1.1],
    [1.17, -0.205, 0.691, 0.965],
    [1.99, -0.235, 0.587, 0.827],
    [2.66, -0.256, 0.469, 0.634],
    [3.28, -0.238, 0.319, 0.432],
    [3.95, -0.215, 0.156, 0.235],
    [4.56, -0.22, 0.058, 0.092],
    [5, -0.298, 0.001, 0.001],
  ];
  const ivory = (f, s, k = 1) =>
    tint(
      mix('#ae8190', '#ffe4ba', 0.56 + 0.24 * sin(f) + 0.13 * sin(2.93 * f + s) + 0.07 * sin(7 * f + 2 * s)),
      k,
    );
  function body(u, t) {
    let [x, y, h, w] = spline(hull, u);
    const a = sin(t),
      b = cos(t),
      l = sin(PI * u);
    const f = t * 19 - 0.86 * x + 1.92 * sin(2 * t + x * 0.91),
      rib = 0.5 + 0.5 * cos(f),
      wave = 0.5 + 0.5 * sin(f * 0.48 - x * 0.63);
    const boss = 0.5 + 0.5 * cos(3.35 * (x + 1.64)),
      rosette = 0.085 * boss * fade(-4, -2.1, x) * fade(3.1, 2, x);
    let bay = 0,
      lip = 0,
      warmth = 0;
    for (const [xx, yy, z, sc] of eggs) {
      const d = Math.hypot((x - xx) / (0.89 * sc), (y + a * h - yy) / (0.761 * sc));
      bay += g(d * 1.18);
      lip += g((d - 1) * 9);
      warmth += g((d - 0.81) * 4.5);
    }
    const flare = 1 + 0.042 * wave + 0.025 * rib - 0.18 * bay + 0.025 * lip;
    let c = mix('#100d23', '#6b4169', 0.34 + 0.175 * rib + 0.15 * wave + 0.19 * lip - 0.34 * bay);
    c = mix(c, '#24606c', fade(-0.44, -0.95, a) * (0.25 + 0.34 * rib));
    c = mix(c, '#bd644d', 0.25 * warmth);
    let cap = fade(0.46, 0.58, a + rosette) + fade(-3.29, -4.82, x) * 0.8 + fade(2.92, 4.99, x) * 0.66;
    c = mix(c, ivory(f * 0.48, x, 0.71 + 0.3 * wave), cap);
    const glint = pow(sat(0.55 * sin(72 * t + 11 * x) + 0.45 * sin(x * 31 - 16 * t)), 7);
    c = mix(c, '#86efe3', 0.16 * glint * l * (1 - sat(cap)));
    return [x, y + h * a * flare, w * b * flare, tint(c, 0.93 + 0.07 * cos(1.8 * f))];
  }
  wrap('Fluted hull', 170, 108, body, mantle);
  // Arched mantle edges cast a continuous eave over the seed alcoves.
  for (const s of [-1, 1]) {
    wrap(
      'Pallial fold',
      135,
      24,
      (u, t) => {
        const [x, y, h, w] = spline(hull, u),
          edge = fade(0, 0.14, u) * fade(1, 0.85, u);
        const q = (x + 1.7) * 3.32 + 0.186 * (x + 1.7) ** 2,
          env = fade(-3.86, -2.6, x) * fade(3.38, 2.17, x);
        const k = cos(q) * env,
          r = 1 + 0.14 * cos(t * 4 + sin(x)) + 0.04 * cos(9 * t - 0.9 * x);
        let c = ivory(t * 3 - 1.2 * x, x, 0.7 + 0.32 * sin(t) + 0.08 * cos(t * 5));
        return [
          x,
          y + h * (0.526 + 0.13 * k + 0.154 * edge * sin(t) * r),
          s * w * (0.835 - 0.048 * k + 0.229 * edge * cos(t) * r),
          c,
        ];
      },
      shell,
      s < 0,
    );
  }
  // Flared mushroom bells. The stem sweeps forward and doubles back over the gills.
  const bell = [
    [0, -0.39, 1.23, 0.98],
    [-0.23, -0.032, 0.88, 0.8],
    [-0.36, 0.113, 0.66, 0.648],
    [-0.334, 0.257, 0.707, 0.689],
    [-0.206, 0.434, 0.933, 0.822],
    [-0.06, 0.593, 1.2, 0.963],
    [0.118, 0.715, 1.398, 1.074],
    [0.277, 0.754, 1.521, 1.146],
    [0.33, 0.76, 1.545, 1.165],
    [0.315, 0.806, 1.516, 1.149],
    [0.24, 0.885, 1.393, 1.045],
    [0.123, 0.944, 1.283, 0.935],
    [-0.046, 1.08, 1.046, 0.773],
    [-0.064, 1.27, 0.758, 0.559],
    [0.014, 1.378, 0.376, 0.3],
    [0.02, 1.411, 0.001, 0.001],
  ];
  const terraces = [
    [-2.399, 0.813, 1.047],
    [-0.275, 0.598, 0.819],
    [1.185, 0.373, 0.598],
    [2.411, 0.208, 0.44],
    [3.385, 0.026, 0.318],
  ];
  terraces.forEach(([base, level, size], i) => {
    const count = [136, 120, 100, 88, 72][i],
      folds = count / 4;
    function canopy(u, t) {
      let [d, up, rx, rz] = spline(bell, u);
      let phase = t + 0.08 * i,
        back = cos(t),
        side = sin(t);
      let gillPhase = t * folds + 0.62 * sin(7 * phase) + 0.95 * sin(u * 4.84 + phase);
      const ribs = pow(0.5 + 0.5 * cos(gillPhase), 2),
        crinkle = 0.54 * sin(7 * phase + 0.7) + 0.31 * sin(11 * phase + 1.9) + 0.15 * cos(19 * phase);
      const fringe = fade(0.08, 0.5, u) * fade(0.9, 0.54, u),
        ridge = fade(0.06, 0.25, u) * fade(0.62, 0.51, u);
      const fold =
        (0.062 * crinkle + 0.024 * sin(4 * phase)) * fringe +
        0.018 * ridge * ribs +
        0.033 * sin(9 * phase + 2.2 * u) * fade(1, 0.8, u);
      const warp = (0.188 * back + 0.083 * cos(2 * t) + 0.094 * crinkle) * fringe;
      const x = base + size * (d + rx * back * (1 + fold)),
        y =
          level +
          size * (up + warp - 0.026 * ridge * ribs + 0.036 * crinkle * fade(0.5, 0.76, u) * fade(1, 0.91, u));
      const z = rz * size * side * (1 + fold) * (1 + 0.08 * i);
      let c = mix('#462b54', '#c77993', 0.21 + 0.47 * ribs + 0.09 * crinkle + 0.204 * back);
      c = mix(c, '#3ab0b2', 0.7 * ridge * (1 - ribs) * g((u - 0.24) * 9));
      const patina = ivory(
        8 * phase + 6 * u,
        phase * 2,
        0.893 + 0.136 * sin(18 * phase + u * 7) + 0.066 * cos(47 * phase) + 0.081 * sin(62 * u + 2 * phase),
      );
      c = mix(c, patina, max(fade(0.474, 0.547, u), fade(0.228, 0.019, u)));
      c = mix(c, '#ffe3b0', 0.57 * g((u - 0.529) * 48));
      return [x, y, z, c];
    }
    wrap('Aurora canopy ' + (i + 1), 44, count, canopy, shell);
    for (const sign of [-1, 1])
      for (let k = 0; k < 13 - i * 2; k++) {
        const u = 0.215 + rand() * 0.177,
          t = sign * (0.5 + rand() * 1.45),
          p = canopy(u, t);
        p[2] += sign * 0.007;
        bead(p, size * (0.006 + 0.006 * rand()));
      }
  });

  // A bank of three seed chambers on either side, each held by
  // paired twisting sepals. The vein paths follow each ovule surface.
  for (const s of [-1, 1])
    eggs.forEach(([x, y, z, r], j) => {
      const egg = (u, t, offset = 0) => {
        const f = (1 - cos(PI * u)) / 2;
        const k = sin(PI * u) * (1.185 - 0.44 * f) * (0.98 + 0.014 * sin(t * 7 + 5 * u));
        const w = k * 0.489 + offset;
        const heat = 0.95 * g((f - 0.25) * 3.2) * (1 - 0.34 * abs(cos(t)));
        let c = mix(
          '#4f2744',
          '#feb727',
          0.19 + heat + 0.105 * sin(15 * t + 4 * sin(7 * u + t)) + 0.092 * sin(t * 21 - 9 * u),
        );
        c = mix(c, '#ffe8a1', g((f - 0.297) * 9) * 0.83);
        c = mix(c, '#66babb', 0.31 * g((f - 0.81) * 7) * (0.78 + 0.21 * cos(23 * t)));
        c = tint(c, 1 + 0.42 * heat + 1.12 * g((f - 0.26) * 8.3));
        return [x + w * r * cos(t), y + 0.614 * r * (f * 2 - 1), s * (z + 0.045 * r + r * w * sin(t)), c];
      };
      wrap('Seed pearl ' + (j + 1), 28, 44, egg, podMat, s > 0);
      for (let i = 0; i < 12; i++) {
        const phase = 0.031 + (PI * (i + 0.5)) / 12,
          push = rand() * 0.6;
        const line = (f, branch) => {
          let t =
            phase +
            0.088 * sin(22 * f + phase * 62) +
            0.179 * cos(f * 8 - push * 8) +
            0.034 * sin(f * 52 + i * 6) +
            branch;
          return egg(f, t, 0.008).slice(0, 3);
        };
        const start = 0.1 + rand() * 0.168,
          end = 0.68 + rand() * 0.246;
        const path = Array.from({ length: 12 }, (_, k) => line(start + ((end - start) * k) / 11, 0));
        reed(
          'Vascular trace',
          path,
          16,
          4,
          (t) => 0.0067 * r * pow(sin(PI * t), 0.64),
          (u) => mix('#fff6bd', '#4fcacd', fade(0.1, 0.55, u)),
          veinMat,
        );
        if (i % 3 !== 2) {
          const br = [path[6]];
          for (let k = 1; k <= 4; k++) br.push(line(start + ((end - start) * (6 + k)) / 11, k * 0.077));
          reed(
            'Feeder',
            br,
            5,
            4,
            (t) => r * 0.0048 * (1 - t),
            (u) => C('#6dd9cd'),
            veinMat,
          );
          bead(path[10], 0.012 * r);
          const fork = [path[3]];
          for (let k = 1; k <= 4; k++)
            fork.push(line(start + ((end - start) * (3 + k)) / 11, -k * (0.06 + rand() * 0.032)));
          reed(
            'Radicle',
            fork,
            6,
            4,
            (t) => r * 0.006 * (1 - t),
            (u) => C('#ffeda3'),
            veinMat,
          );
        }
      }
      for (let f = 0; f < 24; f++) {
        const h = 0.22 + rand() * 0.539,
          t = 0.13 + rand() * 2.85;
        bead(egg(h, t, 0.003), r * (0.006 + 0.016 * pow(rand(), 2)), '#ffdf74', veinMat);
      }
      for (const sign of [-1, 1]) {
        let turn = (j % 2 ? 1 : -1) * sign;
        const pts = [
          [0.29, -0.424, -0.882],
          [0.214, -0.585, -0.554],
          [0.006, -0.656, -0.15],
          [-0.13, -0.503, 0.254 + turn * 0.109],
          [0.015, -0.321, 0.503 + turn * 0.113],
          [0.413, -0.115 + turn * 0.067, 0.398 + turn * 0.067],
          [0.55, 0.135, 0.263],
          [0.447, 0.34 + turn * 0.04, 0.226],
          [0.322, 0.451 + turn * 0.037, 0.209],
          [0.332, 0.543 + turn * 0.021, 0.184],
        ];
        const clasp = (u, t) => {
          const f = spline(pts, u),
            p = spline(pts, u - 0.0007),
            q = spline(pts, u + 0.0007);
          const d = new V(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
          const n = new V(d.y, -d.x, 0).normalize(),
            b = new V().crossVectors(d, n);
          const a = t + u * 3.48,
            w =
              (0.081 + 0.123 * g((u - 0.133) * 8) + 0.046 * g((u - 0.56) * 9)) *
              (1 + 0.154 * sin(5 * t + 6 * u) + 0.064 * cos(8 * t + 3 * u)) *
              fade(-0.03, 0.1, u) *
              pow(1 - fade(0.52, 1, u), 1.22);
          const loc = vec(f)
            .addScaledVector(n, cos(a) * w * 1.29)
            .addScaledVector(b, sin(a) * w * 0.73);
          let c = mix(
            '#422354',
            ivory(4 * t + 5 * u, t, 0.799 + 0.292 * sin(5 * t + 6 * u)),
            fade(0.18, 0.623, u),
          );
          c = mix(c, '#69ebcb', g((u - 0.315) * 7) * pow(0.5 + 0.5 * cos(4 * t + 5 * u), 3) * 0.48);
          return [x + r * sign * loc.x, y + r * loc.y, s * (z + r * loc.z), c];
        };
        wrap('Seed clasp', 42, 20, clasp, shell, s * sign > 0);
        const minor = [
          [0.057, -0.6, -0.19],
          [0.203, -0.54, 0.022],
          [0.482, -0.393, 0.153],
          [0.669, -0.127, 0.125],
          [0.678, 0.084, 0.12],
          [0.636, 0.155, 0.103],
        ].map(([a, b, d]) => [x + r * sign * a, y + r * b, s * (z + r * d)]);
        reed(
          'Petiole',
          minor,
          24,
          9,
          (u) => r * (0.106 + 0.017 * cos(u * 11)) * pow(1.003 - u, 1.29),
          (u, t) => mix('#302749', ivory(3 * t + u * 11, u), fade(0, 0.844, u)),
          shell,
        );
        bead(minor[5], 0.014 * r);
        for (let k = 0; k < 5; k++) {
          const u = 0.42 + 0.061 * k;
          bead(clasp(u, 1.5 * PI - u * 3.48), r * (0.019 - 0.002 * k), '#fcdb97', veinMat);
        }
      }
    });
  // Ventral gliding sails, lenticular sections with rolling tips.
  const main = [
    [-3.814, -0.044, 0.742, 0.017, 0.94],
    [-3.307, -0.242, 1.083, 0.14, 0.875],
    [-2.888, -0.569, 1.377, 0.347, 0.56],
    [-2.235, -0.91, 1.712, 0.522, 0.283],
    [-1.62, -1.18, 1.987, 0.64, 0.035],
    [-0.913, -1.344, 2.241, 0.604, -0.259],
    [-0.114, -1.448, 2.297, 0.489, -0.442],
    [0.595, -1.456, 2.254, 0.338, -0.222],
    [1.11, -1.386, 2.156, 0.142, 0.173],
    [1.38, -1.343, 2.116, 0.059, 0.532],
    [1.642, -1.368, 2.063, 0.033, 0.617],
    [1.798, -1.478, 2.007, 0.022, 0.422],
    [1.742, -1.631, 1.961, 0.01, 0.255],
    [1.521, -1.65, 1.943, 0.0001, 0.32],
  ];
  const aft = [
    [0.78, -0.411, 0.509, 0.013, 1.055],
    [1.237, -0.588, 0.861, 0.096, 0.93],
    [1.757, -0.814, 1.092, 0.317, 0.467],
    [2.17, -0.925, 1.269, 0.437, 0.239],
    [2.738, -0.949, 1.37, 0.385, -0.053],
    [3.09, -0.944, 1.282, 0.308, -0.388],
    [3.453, -0.853, 1.199, 0.178, -0.08],
    [3.78, -0.789, 1.138, 0.057, 0.204],
    [4.081, -0.789, 1.132, 0.027, 0.816],
    [4.188, -0.889, 1.066, 0.017, 0.674],
    [4.136, -0.972, 1.017, 0.01, 0.279],
    [3.978, -0.973, 0.972, 0.0001, 0.142],
  ];
  for (const s of [-1, 1])
    for (const wing of [main, aft]) {
      function veil(u, t) {
        const [x, y, z, w, b] = spline(wing, u);
        const k = cos(t),
          m = sin(t),
          field = 12 * k + 5.45 * sin(u * 5 + k);
        const ribs = pow(0.5 + 0.5 * cos(field * 2.46), 3);
        const k1 = w * k,
          k2 = w * (m * (0.136 + 0.021 * ribs) + 0.036 * sin(field * 0.74) + 0.017 * cos(7 * field));
        const a = b + 0.23 * sin(8 * u + 2 * k);
        let c = mix(
          '#175074',
          '#63cacc',
          0.42 + 0.24 * sin(field) + 0.18 * ribs + 0.091 * cos(11 * k + u * 23),
        );
        c = mix(c, '#d3fbea', 0.63 * fade(0.86, 0.995, abs(k)) + 0.34 * fade(0.62, 0.91, u));
        c = mix('#30234a', c, fade(0.018, 0.309, u));
        return [x + 0.185 * k1, y + sin(a) * k1 + cos(a) * k2, z * s + s * (cos(a) * k1 - sin(a) * k2), c];
      }
      wrap('Glide silk', 83, 48, veil, film, s < 0);
      for (const a of [0, PI]) {
        let pts = Array.from({ length: 31 }, (_, k) => veil(k / 30, a).slice(0, 3));
        reed(
          'Glide selvage',
          pts,
          51,
          6,
          (u) => 0.017 * (1 - u * u),
          (u) => mix('#66cdbf', '#ffdb93', 0.33 + 0.28 * cos(u * 9)),
          film,
        );
      }
      for (let q = 0; q < 4; q++) {
        const pts = Array.from({ length: 18 }, (_, k) => {
          let u = 0.105 + k * 0.025,
            t = (q % 2 ? 0.963 : 2.081) + (q < 2 ? 0 : PI) + 0.44 * sin(7.72 * u + q * 0.771);
          return veil(u, t).slice(0, 3);
        });
        reed(
          'Veil strands',
          pts,
          25,
          4,
          (u) => 0.0075 * sin(PI * u),
          (u) => mix('#329da4', '#8cdfd9', sin(PI * u)),
          film,
        );
      }
      for (let i = 0; i < 26; i++) {
        let u = 0.15 + 0.484 * rand(),
          t = PI * rand();
        bead(veil(u, t), 0.004 + 0.007 * rand());
      }
    }
  // Branching prows relay one luminous signal at each outer tip.
  const nacre = (u, t) => ivory(t * 2 + 1.6 * u, u, 0.88 + 0.18 * u);
  function branch(from, to, r, start, depth) {
    const control = from.clone().lerp(to, 0.475);
    control.x -= 0.115 * depth * depth * 0.3;
    control.z += 0.128 * (rand() - 0.5);
    const points = [from.toArray(), control.toArray(), to.toArray()];
    reed(
      'Coral crown',
      points,
      depth ? 10 : 6,
      depth ? 8 : 5,
      (u) => r * pow(1 - 0.995 * u, 0.88) * (1 + 0.071 * sin(11 * u)),
      nacre,
    );
    bead(points[2], 0.011 + rand() * 0.009);
    if (!depth) return;
    const child = to.clone().sub(from).multiplyScalar(0.454);
    child.x += 0.315 * (rand() - 0.24);
    child.z += 0.284 * (rand() - 0.5);
    child.y += 0.111 * (rand() - 0.53);
    branch(control, control.clone().add(child), r * 0.437, start + 1, depth - 1);
    const other = from.clone().lerp(control, 0.74);
    child.x -= 0.249;
    child.z += 0.112 * (rand() - 0.49);
    child.y *= 0.875;
    if (depth > 1) branch(other, other.clone().add(child), r * 0.34, start + 1, depth - 1);
  }
  for (let j = -2; j <= 2; j++) {
    branch(
      new V(-4.689, 0.479, j * 0.105),
      new V(-4.725 + rand() * 0.434, 1.891 - 0.186 * abs(j) + rand() * 0.086, j * 0.445),
      0.092 - 0.013 * abs(j),
      0,
      2,
    );
  }
  for (const s of [-1, 1]) {
    branch(new V(-4.778, 0.451, 0.241 * s), new V(-5.01, 0.952, 0.664 * s), 0.049, 0, 1);
    // Raised ribbing along the keel.
    for (let j = 0; j < 4; j++) {
      const pts = Array.from({ length: 38 }, (_, k) =>
        body(0.042 + (0.904 * k) / 37, 1.5 * PI + s * (0.108 + j * 0.178 + 0.062 * sin(k * 0.54))).slice(
          0,
          3,
        ),
      );
      reed(
        'Throat pleat',
        pts,
        74,
        8,
        (u) => 0.043 * sin(PI * u) * (1.34 - 0.79 * u),
        (u) => mix('#715077', '#34a2a4', 0.41 + 0.247 * cos(17 * u + 2 * j)),
        mantle,
      );
    }
    for (let i = 0; i < 42; i++) {
      const u = 0.076 + 0.74 * rand(),
        t = 1.5 * PI + s * (0.64 + 0.43 * rand());
      bead(body(u, t), 0.005 + rand() * 0.012);
    }
  }
  return ark;
}
