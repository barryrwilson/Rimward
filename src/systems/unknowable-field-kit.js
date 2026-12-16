// Unknowables field sculpts. All variants share one surface vocabulary.
// In the drawing frame +X points to the bow. All geometry is spatial.
// Strands are sampled as curves and shaded continuously along their arc.
// Physical cell surfaces and caustics occlude the optically thin plasma.
import * as THREE from 'three';
import {
  FIELD_RADIUS,
  animateVertex,
  cellVert,
  cellFrag,
  filamentVert,
  filamentFrag,
  sheetVert,
  sheetFrag,
  glowVert,
  glowFrag,
  dustVert,
  dustFrag,
} from './unknowable-field-shaders.js';
const { PI: P, cos: C, sin: S, pow, max, min } = Math,
  tau = P * 2;
const mix = (a, b, f) => a + (b - a) * f,
  clamp = (x) => min(1, max(0, x)),
  smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const polar = (x, r, a) => [x, r * C(a), r * S(a)];
const pulse = (t) => max(0, S(P * t));
const white = [1, 0.94, 0.8],
  hot = [1, 0.66, 0.24],
  sun = [1, 0.83, 0.46],
  ice = [0.37, 0.87, 1],
  azure = [0.072, 0.34, 1],
  lilac = [0.51, 0.235, 1],
  blue = [0.2, 0.255, 1],
  milk = [0.63, 0.68, 1];
const calc = (k, t) => (typeof k === 'function' ? k(t) : k);
const att = (g, n, data, count = 3) => g.setAttribute(n, new THREE.Float32BufferAttribute(data, count));

// At full size retain the flowing surfaces. Remove subpixel
// strands and thin the sheets before dropping to just the main loops.
const detail = [
  { samples: 0.64, threads: 10, rings: 24, cells: 10, dust: 1, breadth: 1, halo: 1 },
  { samples: 0.27, threads: 1, rings: 9, cells: 5, dust: 0.16, breadth: 1.18, halo: 1.26 },
  { samples: 0.17, threads: 0, rings: 6, cells: 0, dust: 0, breadth: 1.8, halo: 1.65 },
  { samples: 0.07, threads: 0, rings: 4, cells: 0, dust: 0, breadth: 2.4, halo: 2.05 },
];

export function buildFieldLayers(key, level, draw) {
  const quality = detail[level];
  const layers = [];
  let seed = 1277334 + key.length * 92;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rnd = () => random() - 0.5;
  const glows = { p: [], c: [], uv: [], power: [], i: [] };
  const silk = { p: [], c: [], along: [], wave: [], i: [] };
  const sheets = { p: [], c: [], param: [], i: [] };
  const dust = { p: [], c: [], along: [], grain: [] };
  const anchors = [],
    cargo = [];
  function glow(p, c, r = 1, k = 1, f = 0) {
    const j = glows.p.length / 3,
      ph = random() * tau;
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      glows.p.push(...p);
      glows.uv.push(a, b);
      glows.c.push(...mul(c, k));
      glows.power.push(r, ph, f);
    }
    glows.i.push(j, j + 1, j + 2, j + 2, j + 3, j);
  }
  function grain(p, d, c, k = 1, size = 2, rate = 0.5) {
    dust.p.push(...p);
    dust.along.push(...d);
    dust.c.push(...mul(c, k));
    dust.grain.push(random(), rate * (0.72 + random() * 0.55), size);
  }
  function filament(fn, c, width = 0.04, intensity = 0.55, n = 88, speed = 0.8) {
    const ph = random() * tau;
    n = max(4, Math.round(n * quality.samples));
    let prev = fn(0),
      point = prev;
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        next = j < n ? fn((j + 1) / n) : point;
      const d = sub(next, prev);
      const col = mul(calc(c, t), calc(intensity, t));
      const w = max(0.00008, calc(width, t) * quality.breadth);
      const i = silk.p.length / 3;
      for (const s of [-1, 1]) {
        silk.p.push(...point);
        silk.along.push(...d);
        silk.wave.push(t, ph, speed, w * s);
        silk.c.push(...col);
      }
      if (j < n) silk.i.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
      prev = point;
      point = next;
    }
  }
  function sheet(fn, c, power = 0.35, n = 106, m = 7, speed = 1) {
    if (level >= 2) return;
    n = Math.round(n * quality.samples);
    m = level ? 2 : Math.ceil(m / 2);
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        col = mul(calc(c, t), calc(power, t));
      for (let w = 0; w <= m; w++) {
        const b = (2 * w) / m - 1,
          p = fn(t, b),
          i = sheets.p.length / 3;
        sheets.p.push(...p);
        sheets.c.push(...col);
        sheets.param.push(t, b, speed);
        if (w < m && j < n) sheets.i.push(i, i + 1, i + m + 1, i + m + 1, i + 1, i + m + 2);
      }
    }
  }
  function drift(fn, c, count, spread = 0.08, power = 0.87, speed = 0.53) {
    count = Math.round(count * quality.dust);
    for (let j = 0; j < count; j++) {
      const t = random(),
        dustWidth = spread * (0.18 + random() ** 2 * 1.6);
      const p = fn(t),
        delta = sub(fn(min(t + 0.012, 1)), fn(max(t - 0.012, 0)));
      const color = calc(c, t);
      grain(
        add(p, mul([rnd(), rnd(), rnd()], dustWidth)),
        mul(delta, 0.45 + random() * 0.62),
        color,
        power * (0.17 + random() ** 2 * 1.27),
        0.67 + random() ** 3 * 2.2,
        speed,
      );
    }
  }
  // An open magnetic flux bundle with a central sheet, fainter companion
  // sheets, discrete current filaments and entrained grains.
  function flux(fn, c, w, k, opt = {}) {
    const { steps = 100, speed = 0.73, threads = 6, fade = true, grains = 92, phase = random() * tau } = opt;
    const focal = (t) => (fade ? pow(pulse(t), 0.57) : 1);
    const tone = (t) => calc(k, t) * focal(t);
    const shape = (t, b) => {
      const q = phase + t * 8.5;
      const u = b * calc(w, t);
      return add(fn(t), [u * 0.44 * S(q + 0.61 * b), u * C(q * 0.66 + 0.42 * b), u * S(q * 0.66 + 0.42 * b)]);
    };
    sheet(shape, c, (t) => tone(t) * 0.48, steps, 6, speed);
    filament(
      fn,
      c,
      (t) => calc(w, t) * 0.93,
      (t) => tone(t) * [0.26, 0.41, 0.74, 1.03][level],
      steps,
      speed,
    );
    for (let i = 0; i < min(threads, quality.threads); i++) {
      const a = random() * tau,
        b = rnd() * 1.65,
        z = 0.05 + random() * 0.35;
      const f = (t) => shape(t, b + z * S(t * 14 + a) + 0.09 * S(37 * t + a) + 0.03 * S(105 * t - a));
      const x = random() * 0.46 + 0.19;
      filament(
        f,
        c,
        (t) => max(0.008, calc(w, t) * (0.035 + 0.11 * x)),
        (t) => tone(t) * x * (0.65 + 0.37 * S(14 * t + a)),
        steps,
        speed * (0.55 + 0.66 * random()),
      );
    }
    if (grains) drift(fn, c, grains, calc(w, 0.5) * 2.45, 0.8, speed * 0.57);
  }
  const axial = (t) =>
    lerp(
      lerp(azure, lilac, 0.56 * S(6 * t) ** 2),
      lerp(ice, white, smooth(3.2 * t - 1.8)),
      smooth(1.45 * t - 0.12),
    );
  const cool = (t) => lerp(blue, ice, 0.52 + 0.44 * S(12 * t));
  const arcHue = (t) => lerp(lerp(lilac, azure, 0.5 + 0.45 * C(t * 13)), sun, smooth(2.1 * t - 0.95));
  function pointStar(p, c, r, bright = 1) {
    if (level < 2) glow(p, c, r * 2.8, 0.34 * bright);
    glow(p, c, r * quality.halo, 0.85 * bright, 1.2);
    if (level < 2) glow(p, white, r * 0.29, 0.8 * bright, 1.3);
  }
  // Dark matter cells with equatorial caustics, offset aurora and an
  // intersecting fan of smaller dipole arcs. The surfaces stay opaque.
  function cell(p, r, c = ice, grade = 1, phase = 0) {
    anchors.push({ p, r, c });
    if (grade === 0 || level === 3) return;
    glow(p, c, r * 4.25, 0.67);
    if (level === 2) return;
    const ring = (t, i = 0) => {
      const a = t * tau,
        d = r * (1.085 + i * 0.086 + 0.039 * C(4 * a + phase)),
        b = 0.36 * S(a * 2 + phase);
      return add(p, polar(r * (0.43 * S(a + phase) + b * 0.6), d, a + phase));
    };
    filament((t) => ring(t), c, r * 0.13, 0.73, 72, 0.65);
    filament((t) => ring(t, 1), sun, r * 0.047, 0.58, 76, -0.4);
    drift((t) => ring(t, 1), c, grade * 82, r * 0.47, 1);
    if (grade < 2 || level > 0) return;
    for (let i = 0; i < 13; i++) {
      let a = (i * tau) / 13 + phase;
      let fn = (t) =>
        add(
          p,
          polar(
            r * 1.43 * C(P * t),
            r * (1.04 + 0.41 * S(phase + 3 * a) ** 2) * S(P * t),
            a + 0.9 * C(P * t),
          ),
        );
      filament(
        fn,
        i % 3 ? c : white,
        r * (0.034 + 0.047 * random()),
        (t) => 0.9 * pulse(t),
        56,
        0.32 + 0.65 * random(),
      );
    }
    pointStar(ring(0.44), c, r * 1.24, 0.88);
    pointStar(ring(0.88), sun, r * 0.78, 0.79);
  }
  draw({
    level, quality, random, rnd, cargo, glow, grain, filament, sheet, drift, flux,
    axial, cool, arcHue, pointStar, cell, ice, white, lilac, blue, hot, azure, milk, sun,
    add, sub, mul, lerp, polar, pulse, tau, smooth, mix, clamp, calc,
  });

  function plasma(name, buf, vert, frag, props, points = false) {
    if (!buf.p.length) return;
    const geometry = new THREE.BufferGeometry();
    const xyz = Int16Array.from(buf.p, (x) => Math.round((32767 * x) / FIELD_RADIUS));
    geometry.setAttribute('position', new THREE.BufferAttribute(xyz, 3, true));
    att(geometry, 'light', buf.c);
    for (const [n, k] of Object.entries(props)) att(geometry, n, buf[n], k);
    if (buf.i) geometry.setIndex(buf.i);
    geometry.computeBoundingBox();
    layers.push({
      geometry,
      name,
      vertexShader: animateVertex(key, vert),
      fragmentShader: frag,
      additive: true,
      points,
    });
  }
  plasma('Bowed current sheets', sheets, sheetVert, sheetFrag, { param: 3 });
  plasma('Flux filaments', silk, filamentVert, filamentFrag, { along: 3, wave: 4 });
  plasma('Suspended charge', dust, dustVert, dustFrag, { along: 3, grain: 3 }, true);
  plasma('Poloidal light', glows, glowVert, glowFrag, { uv: 2, power: 3 });
  function spheres(items, segments, moving) {
    if (!items.length) return;
    const sphere = new THREE.SphereGeometry(1, segments, max(3, Math.floor(segments * 0.7)));
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(sphere.index);
    geometry.setAttribute('normal', sphere.attributes.normal);
    geometry.setAttribute('position', sphere.attributes.position);
    geometry.instanceCount = items.length;
    function instances(name, count, read) {
      const values = Float32Array.from(items.flatMap(read));
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(values, count));
    }
    instances('cell', 4, (item) => [...item.p, item.r]);
    instances('shade', 3, (item) => item.c);
    if (moving) instances('route', 4, (item) => item.route);
    // InstancedBufferGeometry would otherwise measure only the unit sphere.
    const bounds = new THREE.Box3();
    for (const { p, r } of items) {
      const center = new THREE.Vector3(...p);
      bounds.expandByPoint(center.clone().addScalar(-r));
      bounds.expandByPoint(center.addScalar(r));
    }
    bounds.min.divideScalar(FIELD_RADIUS);
    bounds.max.divideScalar(FIELD_RADIUS);
    geometry.boundingBox = bounds;
    layers.push({
      geometry,
      name: moving ? 'Cell streams' : 'Anchor masses',
      vertexShader: animateVertex(key, cellVert(key, moving)),
      fragmentShader: cellFrag,
    });
  }
  spheres(anchors, quality.rings, false);
  spheres(cargo, key === 'freighter' && !level ? 5 : quality.cells, true);
  for (const { geometry } of layers) {
    // Plasma drifts past the rest bounds. Cull at ship scale so the
    // camera-facing glow is not cut off when a field crosses the screen.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.25);
  }
  return layers;
}

export function instantiateField(layers, name, time, power, pirate = false, yaw = 0) {
  const root = new THREE.Group();
  root.name = name;
  for (const { name, geometry, vertexShader, fragmentShader, points, additive } of layers) {
    const material = new THREE.ShaderMaterial({
      name,
      vertexShader,
      fragmentShader,
      uniforms: additive ? { uTime: time, uFieldPower: power, uPirate: { value: pirate } } : { uTime: time },
      transparent: !!additive,
      depthWrite: !additive,
      side: additive ? THREE.DoubleSide : THREE.FrontSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    material.forceSinglePass = true;
    const part = points ? new THREE.Points(geometry, material) : new THREE.Mesh(geometry, material);
    part.name = name;
    part.scale.setScalar(FIELD_RADIUS);
    part.rotation.y = yaw;
    root.add(part);
  }
  return root;
}
