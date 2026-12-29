// Coral Spire • three moonlit sanctuaries beneath a crown of fan coral.
export function buildSpire(T) {
  const spire = new T.Group();
  spire.name = 'Coral Spire';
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
    moon = mat('Luminous moon', 0.23, 0.09, 0x0ddbff, 0.243),
    copper = mat('Fine tracery', 0.31, 0.3, 0xe98e45, 0.187),
    film = mat('Aurora sails', 0.28, 0.143, 0x300f80, 0.12),
    beacon = mat('Coral buds', 0.29, 0.1, 0x58faff, 1.25);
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
    spire.add(mesh);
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

  const side = [-1, 1],
    bud = (p, r) => bead(p, r, '#fbe69d', copper);
  const phase = (u, t) => 4 * t + 5 * u + 1.6 * sin(t * 2 + u * 6.4);
  const opal = (u, t) =>
    tint(
      mix(
        '#b58ba5',
        '#ffebcd',
        0.483 + 0.19 * sin(t * 4 - 4.5 * u) + 0.18 * cos(5 * t + u * 5.4) + 0.122 * cos(11 * t + 6.9 * u),
      ),
      0.947 + 0.117 * cos(phase(u, t)),
    );
  const brass = (u, t) => mix('#9d5352', '#ffe7a9', 0.54 + 0.29 * cos(3 * t - 4 * u) + 0.17 * sin(9 * u));
  const gold = (name, ps, r, n = 22, s = 6) =>
    reed(name, ps, n, s, (u) => r * pow(sin(PI * u), 0.454), brass, copper);
  const lit = (name, ps, r, n = 25) =>
    reed(
      name,
      ps,
      n,
      6,
      (u) => r * pow(sin(PI * u), 0.452),
      (u) => C('#68ebfa'),
      beacon,
    );
  const spar = (name, ps, r, n = 34, m = 12, shade = opal, ell = 1) =>
    reed(
      name,
      ps,
      n,
      m,
      (u, t) => r * (1 + 0.13 * cos(phase(u, t)) + 0.06 * sin(7 * t + 2 * u)) * pow(sin(PI * u), 0.402),
      shade,
      shell,
      ell,
    );
  // A carved, crescent-shaped pelagic keel forms the floor of the gallery.
  const profile = [
    [-4.98, 0.321, 0.001, 0.001],
    [-4.618, 0.144, 0.122, 0.204],
    [-4.267, 0.107, 0.302, 0.354],
    [-3.887, 0.074, 0.431, 0.511],
    [-3.479, -0.037, 0.569, 0.66],
    [-3.028, -0.371, 0.608, 0.74],
    [-2.565, -0.766, 0.44, 0.754],
    [-2.097, -0.983, 0.357, 0.724],
    [-1.578, -0.94, 0.369, 0.842],
    [-1.118, -0.818, 0.438, 0.914],
    [-0.692, -0.903, 0.338, 0.83],
    [-0.012, -1.011, 0.253, 0.712],
    [0.548, -0.888, 0.283, 0.713],
    [1.021, -0.686, 0.357, 0.765],
    [1.441, -0.712, 0.264, 0.609],
    [1.882, -0.747, 0.183, 0.478],
    [2.336, -0.572, 0.248, 0.514],
    [2.855, -0.282, 0.326, 0.517],
    [3.437, -0.163, 0.244, 0.414],
    [3.976, -0.295, 0.141, 0.31],
    [4.608, -0.278, 0.058, 0.164],
    [5, 0.069, 0.001, 0.001],
  ];
  function keel(u, t) {
    const [x, y, d, w] = spline(profile, u),
      v = sin(t),
      a = cos(t),
      f = t * 15 - 5 * y + 1.18 * sin(t * 3 + 5 * u);
    const folds = pow(0.5 + 0.5 * cos(f), 1.67),
      th = 1 + 0.071 * folds + 0.035 * sin(7 * t + u * 14);
    const col = mix('#1b1241', '#585299', 0.168 + 0.44 * folds + 0.235 * (0.5 + 0.5 * cos(3 * t - 7 * u)));
    const crown =
      fade(0.167, 0.36, v + 0.155 * sin(x * 3) - 0.115 * sin(6 * t)) + 0.38 * fade(0.189, 0.037, u);
    const bed = mix(col, opal(u, t), crown);
    const shimmer = pow(sat(0.51 * cos(53 * t + 73 * u) + 0.49 * sin(8 * t - 168 * u)), 5);
    let c = mix(bed, '#56dedd', 0.34 * shimmer * (1 - sat(crown)));
    c = mix(c, '#72cde4', 0.149 * fade(-0.349, -0.927, v));
    return [x, y + d * v * th, w * a * th, c];
  }
  wrap('Tidal keel', 153, 84, keel, mantle);
  for (const s of side) {
    const track = (a, amp = 0) =>
      Array.from({ length: 52 }, (_, i) =>
        keel(
          0.028 + (0.934 * i) / 51,
          1.5 * PI + s * (a + 0.134 * sin(i * 0.4) + amp * sin(i * 0.255)),
        ).slice(0, 3),
      );
    spar('Satin gunwale', track(1.92, 0.131), 0.079, 94, 10);
    gold('Golden growth line', track(1.693, 0.104), 0.027, 96, 6);
    for (let k = 0; k < 3; k++) {
      const ps = track(0.152 + 0.355 * k, 0.115);
      reed(
        'Ventral pleat',
        ps,
        83,
        8,
        (u, t) => 0.057 * sin(PI * u) * (0.72 + 0.27 * sin(23 * u)),
        (u, t) => mix('#665595', '#73d5de', 0.31 + 0.26 * cos(t * 3 + u * 7)),
        film,
      );
      for (let j = 0; j < 13; j++) {
        const q = ps[5 + 3 * j].slice();
        q[1] -= 0.04;
        bead(q, 0.012 + 0.007 * rand());
      }
    }
  }
  // The longitudinal shoulder links the apex of every paired flying rib.
  const roof = [
    [-4.49, 0.13, 0],
    [-3.914, 0.471, 0],
    [-3.275, 0.798, 0],
    [-2.148, 1.194, 0],
    [-1.126, 1.278, 0],
    [-0.067, 1.408, 0],
    [0.948, 1.099, 0],
    [1.796, 0.973, 0],
    [2.555, 0.637, 0],
    [3.385, 0.017, 0],
    [4.105, -0.249, 0],
  ];
  spar('Dorsal flute', roof, 0.177, 106, 18, opal, 1.39);
  const rooms = [
    [-2.106, 0.139, 0.521, 1.186, -0.982],
    [-0.021, 0.18, 0.625, 1.407, -1.012],
    [1.791, 0.078, 0.417, 0.973, -0.741],
  ];
  const piers = [
    [-3.261, -0.207, 0.534, 0.791],
    [-1.136, -0.785, 0.782, 1.262],
    [0.999, -0.643, 0.635, 1.092],
    [2.681, -0.301, 0.385, 0.542],
  ];
  for (const s of side) {
    // Branching in pairs lets six ribs rise into three continuous lancets.
    rooms.forEach(([x, y, r, h, b], j) => {
      for (const k of [0, 1]) {
        const [a, lo, z, H] = piers[j + k],
          v = x - a;
        const foot = [a, lo - 0.019, z * s * 0.465],
          p = (f, q, d) => [a + v * f, lo + (h - lo) * q, d * s * z];
        const rib = [
          foot,
          p(0.011, 0.094, 0.836),
          p(0.015, 0.195, 0.972),
          p(0.048, 0.36, 0.973),
          p(0.123, 0.623, 0.859),
          p(0.297, 0.78, 0.661),
          p(0.546, 0.871, 0.472),
          p(0.808, 0.959, 0.255),
          [x, h, 0],
        ];
        const r0 = j === 2 ? 0.102 : 0.129;
        reed(
          'Pointed vault',
          rib,
          43,
          16,
          (u, t) =>
            r0 *
            (0.835 +
              0.212 * cos(PI * 2 * u) +
              0.16 * g((u - 0.204) * 14) +
              0.121 * cos(4 * t + 5 * u) +
              0.051 * sin(7 * t - 3 * u)) *
            fade(0, 0.105, u) *
            fade(1, 0.803, u),
          (u, t) => mix(opal(u, t), '#88618a', g((u - 0.347) * 7) * 0.45),
          shell,
          1.148,
        );
        // Broad fluted rootlets run a short distance along the keel, fading into its nacre.
        const fall = j + k === 0 || j + k === 3 ? 0.232 : 0.099;
        const buds = [
          p(0.044, 0.377, 0.965),
          p(0.027, 0.278, 1.035),
          p(0.086, 0.197, 1.042),
          p(0.19, 0.138 - fall * 0.28, 0.927),
          p(0.308, 0.043 - fall, 0.675),
        ];
        spar('Flared root', buds, r0 * 0.634, 21, 9, opal, 1.23);
        const inner = [
          p(0.038, 0.097, 0.99),
          p(0.118, 0.244, 1.057),
          p(0.132, 0.481, 1.021),
          p(0.239, 0.665, 0.893),
          p(0.492, 0.795, 0.69),
          p(0.717, 0.897, 0.397),
          p(0.955, 0.991, 0.068),
        ];
        gold('Nave filigree', inner, 0.026, 29, 7);
        // The upper trefoil spans an open triangular pocket.
        spar(
          'Branchlet',
          [p(0.109, 0.564, 0.875), p(0.096, 0.737, 0.638), p(0.021, 0.879, 0.319), [a, H, 0]],
          r0 * 0.665,
          21,
          10,
        );
        for (let i = 0; i < 4; i++) {
          const pos = p(0.127 + 0.053 * i, 0.612 + 0.054 * i, 0.87 - 0.054 * i);
          pos[2] += s * 0.088;
          bud(pos, 0.022 - 0.003 * i);
        }
      }
    });
  }
  // The aquamarine globes have an iridescent, flowing vortex at each pole.
  rooms.forEach(([x, y, r, h, b], j) => {
    const sphere = (u, t, off = 0) => {
      const p = u * PI,
        a = t + u * 2.54,
        jitter = sin(5 * a + 2 * sin(u * 7));
      let spark = 0.5 + 0.5 * cos(13 * a - 5 * u + 1.1 * sin(4 * a - u * 14));
      const radius = r * (1 + 0.013 * jitter * pow(sin(p), 3)) + off;
      let c = mix('#182c95', '#05c4e5', 0.263 + 0.439 * sin(p) + 0.13 * jitter + 0.18 * spark);
      const cloud = 0.5 + 0.5 * sin(u * 16 + 3 * sin(a * 4) + 2 * sin(12 * a + u * 5));
      c = mix(c, '#e0fff4', 0.81 * g((u - 0.36) * 4.72) * (0.69 + 0.23 * cloud + 0.142 * spark));
      c = tint(c, 0.79 + 0.8 * g((u - 0.325) * 4.7) + 0.12 * cloud);
      return [x + radius * sin(p) * cos(t), y - radius * cos(p), radius * sin(p) * sin(t), c];
    };
    wrap('Sanctuary moon ' + (j + 1), 34, 65, sphere, moon);
    for (let k = 0; k < 14; k++) {
      const arc = (f) =>
        sphere(
          f,
          (tw * k) / 14 + 1.62 * f + 0.085 * sin(12 * f + k * 4) + 0.056 * sin(19 * f + k * 2),
          0.003,
        ).slice(0, 3);
      const pts = Array.from({ length: 15 }, (_, i) => arc(0.028 + (0.933 * i) / 14));
      reed(
        'Glass contour',
        pts,
        23,
        5,
        (u) => r * 0.0137 * pow(sin(PI * u), 0.35),
        (u) => mix('#b2f9f9', '#ffdc95', 0.65 + 0.3 * sin(u * 7)),
        copper,
      );
      bead(arc(0.76 + 0.11 * sin(k * 2)), 0.015);
      bead(arc(0.28 + 0.12 * cos(k * 2)), 0.01);
    }
    // The metal-free twists holding each sanctuary flex together like a seed pod husk.
    for (const s of side) {
      const a = s > 0 ? h : b;
      lit(
        'Polar nerve',
        [
          [x, a, 0],
          [x, y + s * r * 0.693, 0],
        ],
        0.026,
        11,
      );
      for (let i = 0; i < 6; i++) {
        let t = (tw * i) / 6 + 0.41;
        const pt = (e, d, v) => [x + cos(t + v) * r * e, d, r * e * sin(t + v)];
        const path = [
          pt(0.01, a, 0),
          pt(0.104, a * 0.55 + (y + s * r) * 0.45, 0.08),
          pt(0.278, y + s * r * 0.983, 0.19),
          pt(0.48, y + s * r * 0.881, 0.36),
          pt(0.675, y + s * r * 0.735, 0.59),
          pt(0.829, y + s * r * 0.554, 0.66),
        ];
        reed(
          'Coronet',
          path,
          20,
          8,
          (u, t) => r * 0.067 * (1 + 0.2 * cos(3 * t + u * 5)) * (1 - u * u),
          brass,
          copper,
        );
        bud(path[5], 0.0115);
      }
    }
  });
  // A living coaxial nerve binds the three sanctuaries through their equators.
  const axial = [
    [-3.927, 0.037, 0],
    [-3.238, 0.073, 0],
    [-2.106, 0.139, 0],
    [-0.021, 0.18, 0],
    [1.791, 0.078, 0],
    [2.858, -0.035, 0],
    [3.526, -0.186, 0],
  ];
  lit('Life thread', axial, 0.029, 63);
  for (const s of side) {
    const steps = Array.from({ length: 42 }, (_, i) => {
      let u = i / 41,
        p = spline(axial, u);
      p[1] += 0.089 * s * sin(u * 8 * PI);
      p[2] = 0.089 * s * cos(u * 8 * PI);
      return p;
    });
    gold('Spinal braid', steps, 0.019, 73);
  }

  // Stained glass tissue. Every channel of the dorsal crown and paired
  // pectoral sails tapers into the same leading edge, without rigid spars.
  const glass = (u, a, lip, mid) => {
    const n = a * 5.43 - 2.8 * u + sin(9 * u + 3 * a) * 0.28;
    const cell = 0.5 + 0.5 * cos(tw * n),
      shade = 0.5 + 0.5 * sin(n * 2.9 + mid * 4 + u * 5);
    let c = mix('#28174f', '#6540ac', 0.21 + 0.687 * cell + 0.098 * sin(u * 32 + n * 8));
    c = mix(c, '#2691ac', 0.756 * shade * fade(0.04, 0.444, u));
    c = mix(c, '#7fffe2', pow(cell, 4) * fade(0.43, 0.886, u) * 0.89);
    c = mix(c, '#e997ba', 0.391 * pow(0.5 + 0.5 * sin(n * 4 - 0.87), 2) * fade(0.24, 0.63, u));
    c = mix(c, '#6bdacb', 0.54 * fade(0.778, 0.955, abs(a)));
    return mix(c, '#f1bb9e', 0.814 * fade(0.933, 0.996, lip));
  };
  function etch(fn, n, stem, vein, cap = 1) {
    for (const a of [-1, 1]) {
      const ps = Array.from({ length: 32 }, (_, j) => fn(j / 31, a > 0 ? 0 : PI).slice(0, 3));
      spar('Outer fluting', ps, a === -1 ? stem : stem * 0.6, 56, 11, opal);
      for (let k = 1; k <= n; k++) {
        const f = k / (n + 1),
          fin = (u) =>
            a * Math.acos(2 * f - 1 + 0.136 * sin(PI * u) * (1 - 2 * f) + 0.078 * sin(u * 8 + f * 5));
        const path = Array.from({ length: 19 }, (_, i) => {
          const u = 0.038 + (0.92 * i) / 18;
          return fn(u, fin(u)).slice(0, 3);
        });
        gold('Sail rib', path, vein, 32, 5);
        for (let i = 0; i < 3; i++) {
          let u = 0.291 + rand() * 0.521;
          bead(fn(u, fin(u)), cap * (0.013 + 0.005 * rand()));
        }
        if (k === 1 || k === n) continue;
        const leaves = Array.from({ length: 9 }, (_, i) => {
          let u = 0.41 + 0.042 * i,
            t = fin(u) + a * (i * 0.032);
          return fn(u, t).slice(0, 3);
        });
        gold('Bifurcation', leaves, vein * 0.62, 13, 4);
      }
    }
  }
  // The dorsal crest grows in a concave sweep from the shoulders.
  // Branches around the living cusp are smaller replicas of its profile.
  const crest = [
    [-0.65, 1.309, 1.611, 0.018],
    [-0.59, 1.401, 1.287, 0.154],
    [-0.683, 1.511, 0.932, 0.165],
    [-0.706, 1.708, 0.574, 0.141],
    [-0.647, 1.994, 0.336, 0.095],
    [-0.49, 2.293, 0.206, 0.066],
    [-0.284, 2.526, 0.113, 0.049],
    [-0.032, 2.767, 0.059, 0.031],
    [0.19, 3.112, 0.001, 0.001],
  ];
  function banner(u, t) {
    const [x, y, r, w] = spline(crest, u),
      a = cos(t),
      b = sin(t);
    const flutes = 0.032 * sin(a * 14 - u * 7) + 0.021 * cos(4 * a + u * 13);
    const seat = fade(0.21, 0, u) * (-0.14 * a * a + 0.047 * cos(3.2 * (x + r * a)));
    return [
      x + r * a,
      y + a * r * (0.043 + 0.099 * sin(6 * u)) + 0.034 * cos(a * 7) * sin(PI * u) + seat,
      w * b * (1.18 + flutes * 3.9),
      glass(u, a, abs(a), 0.44),
    ];
  }
  wrap('Crown fan', 58, 82, banner, film);
  etch(banner, 5, 0.111, 0.016);
  // A connected tree of progressively finer ceramic forks.
  function twig(ps, r, d, phase) {
    const stem = new T.CatmullRomCurve3(ps.map(vec));
    reed(
      'Fan coral',
      ps,
      d ? 21 : 9,
      d ? 9 : 6,
      (u, t) => r * (1 + 0.103 * cos(t * 4 + u * 5.4)) * pow(1 - u, 0.72) * fade(0, 0.116, u),
      opal,
      shell,
    );
    const top = ps[ps.length - 1];
    bead(top, r * 0.16 + 0.01);
    if (!d) return;
    const branches = d === 2 ? 3 : 2;
    for (let i = 0; i < branches; i++) {
      const f = 0.29 + i * 0.197 + rand() * 0.049;
      const root = stem.getPoint(f),
        delta = vec(top).sub(root);
      const def = (i % 2 ? 1 : -1) * phase;
      const q = root.clone().addScaledVector(delta, 0.316);
      q.z += def * r * 1.83;
      q.x -= r * 1.67;
      const a = root.clone().addScaledVector(delta, 0.809);
      a.x += def * r * 1.43;
      a.y += r * 0.34;
      a.z += def * r * 3.87;
      const end = a.clone().addScaledVector(delta, 0.201);
      end.z += def * r * 0.31;
      end.x += r * 0.92;
      twig([root.toArray(), q.toArray(), a.toArray(), end.toArray()], r * 0.46, d - 1, -phase);
    }
  }
  for (const s of side) {
    twig(
      [
        [-1.782, 1.212, s * 0.032],
        [-1.294, 1.513, s * 0.254],
        [-1.201, 1.926, s * 0.335],
        [-1.026, 2.352, s * 0.373],
        [-0.693, 2.862, s * 0.426],
      ],
      0.113,
      2,
      s,
    );
    twig(
      [
        [-0.579, 1.32, s * 0.064],
        [-0.252, 1.554, s * 0.292],
        [0.037, 2.053, s * 0.269],
        [0.519, 2.471, s * 0.194],
      ],
      0.074,
      2,
      s,
    );
    twig(
      [
        [0.493, 1.265, s * 0.048],
        [0.981, 1.364, s * 0.194],
        [1.346, 1.681, s * 0.313],
        [1.815, 1.839, s * 0.372],
      ],
      0.089,
      1,
      s,
    );
    twig(
      [
        [1.471, 0.99, s * 0.03],
        [1.886, 1.036, s * 0.081],
        [2.179, 1.354, s * 0.202],
        [2.525, 1.445, s * 0.258],
      ],
      0.061,
      1,
      s,
    );
    // Sweep the forward shoulders backward over the first arch.
    spar(
      'Cheek crest',
      [
        [-4.815, 0.243, s * 0.064],
        [-4.317, 0.334, s * 0.264],
        [-3.666, 0.421, s * 0.493],
        [-3.374, 0.619, s * 0.596],
        [-3.019, 1.083, s * 0.552],
        [-2.419, 1.483, s * 0.417],
      ],
      0.143,
      36,
      15,
      opal,
      1.14,
    );
    gold(
      'Cheek piping',
      [
        [-4.834, 0.243, s * 0.091],
        [-4.337, 0.262, s * 0.333],
        [-3.673, 0.34, s * 0.63],
        [-3.152, 0.514, s * 0.64],
        [-2.707, 0.938, s * 0.315],
      ],
      0.038,
      27,
    );
    twig(
      [
        [-4.203, 0.016, s * 0.236],
        [-3.942, -0.331, s * 0.472],
        [-3.602, -0.798, s * 0.627],
        [-3.348, -1.241, s * 0.678],
      ],
      0.088,
      1,
      s,
    );
    for (let i = 0; i < 3; i++) {
      let pts = [
        [-4.886, 0.279, s * 0.068],
        [-4.384, 0.131 - 0.032 * i, s * (0.308 + 0.027 * i)],
        [-4.049, -0.122 - i * 0.083, s * (0.495 + i * 0.057)],
        [-3.805, -0.357 - i * 0.19, s * (0.582 + i * 0.084)],
        [-3.439 + i * 0.104, -0.572 - i * 0.224, s * (0.736 + i * 0.119)],
        [-3.108 + i * 0.154, -0.636 - i * 0.248, s * (0.818 + i * 0.126)],
      ];
      reed(
        'Sensory lappet',
        pts,
        28,
        8,
        (u, t) => 0.045 * (1 - u) * sin(PI * u) ** 0.27,
        (u, t) => mix(opal(u, t), '#4594b1', fade(0.4, 0.9, u)),
        shell,
      );
      bead(pts[5], 0.019);
    }
  }
  // The outer rails swing down and outward before curling toward the stern.
  const fin = [
    [-2.988, -0.369, 0.505, 0.246, 0.091],
    [-2.011, -0.959, 0.719, 0.692, 0.144],
    [-1.546, -1.258, 1.044, 0.829, 0.148],
    [-1.488, -1.442, 1.592, 0.799, 0.124],
    [-1.337, -1.613, 2.161, 0.653, 0.113],
    [-0.981, -1.763, 2.614, 0.432, 0.074],
    [-0.606, -1.891, 2.942, 0.247, 0.051],
    [0.016, -1.965, 3.215, 0.119, 0.043],
    [0.644, -1.719, 3.342, 0.054, 0.022],
    [1.166, -1.611, 3.394, 0.001, 0.001],
  ];
  for (const s of side) {
    for (const i of [0, 1]) {
      const size = i ? 0.618 : 1;
      function sail(u, t) {
        const [x, y, z, r, w] = spline(fin, u),
          a = cos(t),
          b = sin(t);
        const wave = 0.197 * sin(u * 5 + 1.37 * a) + 0.077 * cos(14 * a - 12 * u);
        const edge = r * a + 0.07 * sin(5 * a) * sin(PI * u);
        let h = w * b * (0.77 + 0.12 * sin(14 * a + 4 * u)) + 0.106 * a * r + wave * r * 0.86;
        const Z = z - 0.259 * edge;
        return [
          size * (x + edge) + (i ? 2.502 : 0),
          size * (y + h) - (i ? 0.264 + 0.228 * fade(0.184, 0.011, u) : 0),
          s * size * Z,
          glass(u, a, abs(a), 0.72),
        ];
      }
      wrap('Lateral lancet', i ? 39 : 55, i ? 52 : 76, sail, film, s < 0);
      etch(sail, 4, 0.073 * size, 0.017 * size, size);
      const p0 = sail(0.167, 0),
        p1 = sail(0.35, 0.21),
        p2 = sail(0.529, 0.12);
      spar(
        'Lateral tine',
        [
          p0,
          p1,
          p2,
          [p2[0] + 0.51 * size, p2[1] - 0.036 * size, p2[2] + s * 0.34 * size],
          [p2[0] + 1.028 * size, p2[1] + 0.179 * size, p2[2] + s * 0.428 * size],
        ],
        0.064 * size,
        30,
        9,
      );
    }
    const tail = [
      [2.23, -0.602, 0.233, 0.006],
      [2.441, -0.646, 0.533, 0.187],
      [2.802, -0.741, 0.818, 0.284],
      [3.326, -0.81, 1.062, 0.304],
      [3.91, -0.748, 1.244, 0.21],
      [4.281, -0.564, 1.208, 0.13],
      [4.591, -0.363, 1.126, 0.067],
      [4.912, -0.302, 1.133, 0.0001],
    ];
    function streamer(u, t) {
      const [x, y, z, r] = spline(tail, u),
        a = cos(t);
      return [
        x,
        y + r * (0.174 * sin(t) + 0.599 * a + 0.074 * sin(a * 6 + u * 7)),
        s * (z + r * a),
        glass(u, a, abs(a), 0.162),
      ];
    }
    wrap('Caudal banner', 36, 36, streamer, film, s < 0);
    etch(streamer, 2, 0.044, 0.012, 0.72);
    spar(
      'Stern crest',
      [
        [2.388, 0.697, 0],
        [2.94, 0.528, s * 0.19],
        [3.473, 0.43, s * 0.341],
        [3.887, 0.486, s * 0.401],
        [4.318, 0.824, s * 0.386],
      ],
      0.108,
      31,
      11,
    );
    gold(
      'Stern loop',
      [
        [2.539, 0.612, s * 0.01],
        [3.421, 0.392, s * 0.362],
        [3.873, 0.27, s * 0.353],
        [4.253, 0.424, s * 0.375],
      ],
      0.036,
    );
    for (let k = 0; k < 3; k++) {
      let pts = [
        [3.108, -0.192, s * 0.173],
        [3.876, -0.307 + k * 0.091, s * (0.31 + 0.099 * k)],
        [4.317, -0.148 + k * 0.148, s * (0.311 + 0.168 * k)],
        [4.796, 0.016 + k * 0.153, s * (0.233 + 0.269 * k)],
      ];
      reed('Trailing filament', pts, 29, 7, (u) => 0.043 * (1 - u), opal, shell);
      bead(pts[3], 0.018);
    }
  }
  return spire;
}
