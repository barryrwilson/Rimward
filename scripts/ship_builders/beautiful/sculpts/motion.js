// Offline pose functions. In sculpt coordinates +X runs from bow to tail.
import * as T from 'three';
const { sin, cos, PI, abs, max, min, sqrt } = Math;
const TAU = 2 * PI;

function S(a, b, x) {
  const f = max(0, min(1, (x - a) / (b - a)));
  return f * f * (3 - 2 * f);
}
const beat = (p) => 0.91 * sin(p) + 0.185 * sin(2 * p - 0.38);
// Work in each sculpt's coordinates: -X is the leading edge; +Y dorsal.
// Adjacent tissue, nerves and pearls follow the same spatial fields.
function pose(id, x, y, z, t, tag, out) {
  const w = abs(z),
    side = z < 0 ? -1 : 1;
  let X = x,
    Y = y,
    Z = z,
    d = 0,
    a = 0,
    b = 0,
    q = 0,
    k = 0,
    u = 0,
    phase = 0;
  switch (id) {
    case 'harp':
      phase = t - 0.68 * x;
      // Flexible outer fringe and its smaller return fold, braced at the lyre.
      a = S(1.77, 3.75, w);
      b = S(1.9, 4.9, x);
      d = 0.54 * a * beat(phase - 0.72 * w) + 0.105 * sin(phase - 1) * S(0.66, 2.36, w);
      q = max(0, w - 1.91);
      k = y + 0.32;
      Y +=
        q * sin(d) +
        k * (cos(d) - 1) +
        0.33 * b * beat(phase - 2.55) +
        0.21 * S(0.75, 1.55, -y) * S(-2.4, 1, x) * sin(phase - 2.2);
      Z += side * (q * (cos(d) - 1) - k * sin(d)) + 0.45 * b * sin(phase - 2);
      Z += 0.12 * S(0.55, 1.6, y) * sin(phase - 1.7);
      X += 0.12 * S(0.65, 1.83, y) * cos(phase - 0.44);
      Y += 0.102 * sin(phase - 0.52) * S(-4, 1.8, x);
      break;
    case 'thorn': {
      const y0 = 0.21 * sin(0.68 * x + 1.23) - 0.038 * x;
      k = y - y0;
      q = sqrt(k * k + z * z);
      phase = t - 0.84 * x;
      a = S(0.42, 2.45, q);
      d = a * (0.155 * beat(phase - 0.54 * q) + 0.185 * side * S(0.45, 1.53, w) * sin(phase - 0.5 * q - 0.6));
      let fold = 1 + 0.083 * a * beat(phase - 1.46);
      Y = y0 + (k * cos(d) - z * sin(d)) * fold;
      Z = (z * cos(d) + k * sin(d)) * fold;
      // The tail lashes later than the three keels.
      b = S(-0.9, 4.88, x);
      Z +=
        0.47 * b * beat(phase - 1.3) + 0.25 * S(2.3, 4.9, x) * (1 - S(0.23, 1.13, q)) * sin(2 * phase - 0.8);
      Y += 0.19 * b * sin(phase + 0.25);
      X += 0.13 * a * sin(phase - 0.1);
      break;
    }
    case 'chalice': {
      q = sqrt(y * y + z * z);
      phase = t - 0.85 * x;
      // The pearl stays round. A pulse closes six jointed fronds from root to lip.
      a = S(1.02, 1.68, q) * S(0.35, -2.86, x);
      d = a * (0.227 * beat(t + 0.67 * x - 0.77) + 0.028 * cos(3 * Math.atan2(z, y)) * sin(t + 0.55 * x));
      let L = 0.12 - x,
        W = q - 0.64;
      X += L * (1 - cos(d)) + W * sin(d);
      const r = (W * (cos(d) - 1) + L * sin(d)) / max(0.05, q);
      Y += y * r;
      Z += z * r;
      u = S(0.2, 5.62, x);
      d = 0.39 * u * sin(phase - 1.74);
      Y += y * (cos(d) - 1) - z * sin(d) + 0.51 * u * beat(phase - 0.7);
      Z += z * (cos(d) - 1) + y * sin(d) + 0.72 * u * sin(phase - 1.98);
      a = S(0.88, 2.58, x) * S(0.18, 0.94, q);
      Y += 0.26 * a * y * sin(phase - 0.91 * q);
      Z += 0.26 * a * z * sin(phase - 0.91 * q);
      X -= 0.15 * u * (1 + cos(2 * phase - 1.4));
      break;
    }
    case 'spire':
      // Keep the nave rigid and let the three banks of fins play a canon.
      phase = t - 0.66 * x;
      q = w - 0.89;
      k = y + 0.91;
      d = 0.5 * S(0.93, 2.58, w) * beat(phase - 0.8 * w);
      Y += q * sin(d) + k * (cos(d) - 1);
      Z += side * (q * (cos(d) - 1) - k * sin(d));
      Z += 0.29 * S(1.23, 3.05, y) * beat(phase - 0.79 * y);
      X += 0.16 * S(1.55, 3.15, y) * sin(phase - 0.77 * y - 0.6);
      a = S(1.83, 5, x);
      Z += 0.38 * a * sin(phase - 1.14);
      Y += 0.47 * a * beat(phase - 0.62) + 0.064 * S(1.36, 3, y) * sin(phase - 0.41 * y);
      break;
    case 'shell': {
      // The plated back is stiff. A compression wave rolls through the exposed mantle.
      phase = t - 0.84 * x;
      const ventral = S(0.3, -1.1, y) * S(-3.1, -1.2, x);
      const aft = S(1.1, 5.57, x),
        soft = S(-2.8, -1.25, x);
      d = beat(phase - 1.28);
      Y += (0.057 * soft + 0.132 * ventral) * d + 0.53 * aft * beat(phase - 1.07);
      Z += z * (0.027 * soft + 0.068 * ventral) * beat(phase - 0.84) + 0.76 * aft * sin(phase - 1.88);
      X -= 0.14 * ventral * sin(phase - 0.35) + 0.069 * soft * d + 0.18 * aft * cos(phase * 2 - 0.6);
      break;
    }
    case 'ark':
      phase = t - 0.63 * x;
      if (tag > 0) {
        // A line of action travels from the shoulder of each veil to the curling tip.
        const aft = tag === 2;
        a = aft ? S(1.25, 3.1, x) : S(-3.1, -0.42, x);
        d = (aft ? 0.54 : 0.57) * a * beat(phase - 0.53 * w - 1.18);
        k = y + (aft ? 0.58 : 0.38);
        q = w - (aft ? 0.85 : 1.12);
        Y += q * sin(d) + k * (cos(d) - 1) + 0.21 * a * sin(phase - 1.7);
        Z += side * (q * (cos(d) - 1) - k * sin(d));
      }
      y = Y;
      a = S(1.32, 5, x);
      b = S(0.76, 2.27, y);
      Y += 0.125 * b * beat(phase - 1.7) + 0.63 * a * sin(phase - 0.91) + 0.018 * y * sin(phase);
      X += 0.12 * b * cos(phase - 1.02);
      Z += 0.33 * a * beat(phase - 2.7) + 0.083 * b * sin(phase - 1.3);
      break;
  }
  out[0] = X;
  out[1] = Y;
  out[2] = Z;
}

// Five equally spaced poses recover the mean and the sine/cosine coefficients of
// two harmonics. Recompute normals before sampling so highlights move with the
// membrane. All detail levels sample the same full-resolution surface.
export function bake(id, g, zone) {
  const base = g.attributes.position.array;
  const geo = new T.BufferGeometry();
  geo.setIndex(g.index);
  const target = new Float32Array(base.length);
  geo.setAttribute('position', new T.BufferAttribute(target, 3));
  const orders = Array.from({ length: 10 }, () => new Float32Array(base.length));
  const pt = new Float64Array(3);
  for (let i = 0; i < 5; i++) {
    const f = (i * TAU) / 5;
    for (let j = 0; j < base.length; j += 3) {
      pose(id, base[j], base[j + 1], base[j + 2], f, zone, pt);
      target[j] = pt[0];
      target[j + 1] = pt[1];
      target[j + 2] = pt[2];
    }
    geo.computeVertexNormals();
    const ns = geo.attributes.normal.array;
    for (const [n, c] of [cos(f) * 0.4, sin(f) * 0.4, cos(2 * f) * 0.4, sin(2 * f) * 0.4, 0.2].entries()) {
      const p = orders[n],
        a = orders[n + 5];
      for (let j = 0; j < base.length; j++) {
        p[j] += target[j] * c;
        a[j] += ns[j] * c;
      }
    }
  }

  return { positions: orders.slice(0, 4), normals: orders.slice(5, 9), base: orders[4], normal: orders[9] };
}
