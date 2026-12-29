// Captured refinery equipment, ransom exchange and four salvage sites.
// Materials are shared with the fleet. Each named group is a rigid joint.
import * as T from 'three';
import { group, mesh, box, cyl, ring, beam, pipe, mark, basic, moving } from './freehold-kit.js';
import { bakePlace } from './rigged-places.js';
import { LEDGER } from './redledger-paint.js';

const { iron, dark, steel, red, oxide, copper, brass, bone } = LEDGER;
const black = 0x181921;
const lamp = basic(LEDGER.amber), hot = basic(LEDGER.hot), signal = basic(0xff381a);
const P = Math.PI, H = P / 2, tau = 2 * P, sides = [-1, 1];
const { cos, sin } = Math;

export function bakeRedledgerSculpt(kind, far) {
  const root = group();
  root.far = far;
  ({ station, gate, wreck, beacon, monument, anomaly })[kind](root);
  return bakePlace(root);
}

function pivot(p, name, x = 0, y = 0, z = 0) {
  return moving(group(p, [x, y, z]), name);
}

function wheel(p, count, draw, angle = 0) {
  for (let i = 0; i < count; i++) draw(group(p, null, [0, 0, angle + tau * i / count]), i);
}

function slab(p, m, x, y, z, w, h, d, rot) {
  return box(p, m, [x, y, z], [w, h, d], 0, rot);
}

// Cut the corners of armour plates. Welded facets have separate normals
// while the large front and back faces share their perimeter vertices.
function plate(p, m, x, y, z, w, h, d, cut = 0.14, rot) {
  if (p.far && Math.min(w, h) < 0.55) return slab(p, m, x, y, z, w, h, d, rot);
  const a = w / 2, b = h / 2, c = Math.min(w, h) * cut, t = d / 2;
  const edge = [[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c],[-a,-b+c]];
  const v = [], uv = [], ix = [];
  for (const s of sides) {
    const j = v.length / 3;
    for (const [u, k] of edge) {
      v.push(u, k, t * s);
      uv.push(u / w + 0.5, k / h + 0.5);
    }
    for (let k = 1; k < 7; k++) ix.push(j, j + k + (s < 0 ? 1 : 0), j + k + (s < 0 ? 0 : 1));
  }
  for (let i = 0; i < 8; i++) {
    const j = v.length / 3, l = edge[i], r = edge[(i + 1) % 8];
    v.push(...l,-t, ...r,-t, ...r,t, ...l,t);
    uv.push(0,0, 1,0, 1,1, 0,1);
    ix.push(j, j+1, j+2, j, j+2, j+3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  return mesh(p, geo, m, [x, y, z], rot);
}

function tally(p, x, y, z, size, paint = bone) {
  for (let i = 0; i < 4; i++)
    slab(p, paint, x + (i - 1.5) * size * 0.21, y, z, size * 0.09, size, size * 0.035);
  slab(p, paint, x, y, z + size * 0.02, 1.17 * size, 0.098 * size, 0.038 * size, [0, 0, 0.5]);
}

function lights(p, x, y, z, width, count, height, m = lamp) {
  const n = p.far ? Math.max(1, Math.round(count / 3)) : count;
  const pitch = width / n;
  for (let i = 0; i < n; i++) {
    if (n > 6 && (i + count) % 7 === 2) continue;
    slab(p, i % 5 === 2 && m === lamp ? hot : m,
      x + (i + 0.5 - n / 2) * pitch, y, z, pitch * (i % 4 === 1 ? 0.37 : 0.67), height, 0.029);
  }
}

function aerial(p, x, y, z, h) {
  const b = group(p, [x, y, z]);
  cyl(b, dark, [0, h * 0.18, 0], 0.088 * h, h * 0.45, 'y', 6, 0.037 * h);
  cyl(b, steel, [0, h * 0.65, 0], h * 0.015, h * 0.69, 'y', 5);
  cyl(b, signal, [0, h, 0], h * 0.024, h * 0.047, 'y', 6);
  if (p.far) return;
  for (const a of [0.22, 0.57, 0.74]) {
    cyl(b, copper, [0, a * h, 0], (1 - a) * 0.122 * h, 0.041 * h);
  }
  slab(b, dark, 0, 0.5 * h, 0, 0.25 * h, 0.023 * h, 0.04 * h);
  slab(b, lamp, 0, 0.5 * h, 0.024 * h, 0.18 * h, 0.018 * h, 0.01 * h);
}

function container(p, x, y, z, w, h, d, color = red) {
  const b = group(p, [x, y, z]);
  plate(b, black, 0, 0, 0, w, h, d, 0.09);
  plate(b, color, 0, 0, 0, 0.93 * w, 0.94 * h, 1.03 * d, 0.09);
  slab(b, copper, 0, -0.32 * h, d * 0.519, 0.93 * w, h * 0.058, 0.029);
  slab(b, lamp, 0, -0.37 * h, d * 0.53, 0.37 * w, h * 0.042, 0.02);
  if (p.far) return;
  for (const s of sides) {
    slab(b, steel, s * w * 0.37, 0, 0, 0.063 * w, 1.03 * h, d * 1.048);
    slab(b, dark, 0, 0, s * d * 0.36, w * 1.042, h * 1.023, d * 0.069);
  }
  tally(b, 0, 0.05 * h, 0.52 * d, w * 0.45);
}

function deck(p, x, y, z, width, depth, serial) {
  const b = group(p, [x, y, z]);
  plate(b, dark, 0, -0.2, 0, width, 0.4, depth, 0.27);
  slab(b, iron, 0, 0, 0, width * 0.89, 0.08, depth);
  // Reinforce wide decks under the landing lights.
  for (let i = 1; i < Math.ceil(width / 1.42); i++)
    slab(b, black, width * (i / Math.ceil(width / 1.42) - 0.5), -0.37, 0, 0.137, 0.226, depth);
  lights(b, 0, -0.2, depth / 2, width * 0.88, 15, 0.07);
  for (const s of sides) {
    const rail = group(b, [s * width * 0.43, 0.038, 0]);
    slab(rail, oxide, 0, 0, 0, width * 0.105, 0.13, depth);
    slab(rail, steel, 0, 0.065, 0, width * 0.072, 0.029, depth);
    const stripe = group(rail, [0, 0.085, 0], [-H, 0, H]);
    lights(stripe, 0, 0, 0, depth * 0.96, 15, 0.043, hot);
  }
  if (p.far) return;
  for (let i = 0; i < 9; i++) {
    slab(b, dark, 0, 0.04, (i - 4) * depth / 9, width * 0.7, 0.012, 0.026);
  }
  mark(b, serial, [0, 0.052, depth * 0.26], width * 0.48, width * 0.32, [-H, 0, 0], bone);
}

// Windowed exchange blocks are different heights but use the same
// floor spacing, from the toll keep all the way down to the dock office.
function exchange(p, x, y, z, w, h, d, cap = iron) {
  const b = group(p, [x, y, z]);
  plate(b, dark, 0, 0, 0, w, h, d, 0.09);
  slab(b, cap, 0, 0.49 * h, 0, w * 0.93, h * 0.085, d * 1.04);
  for (let i = 0; i < 4; i++) {
    const a = group(b, null, [0, H * i, 0]);
    const span = (i % 2 ? d : w) * 0.85, face = (i % 2 ? w : d) / 2;
    const rows = Math.max(2, Math.round(h / (p.far ? 0.64 : 0.29)));
    for (let k = 0; k < rows; k++) {
      const y = ((k + 0.5) / rows - 0.5) * h * 0.82;
      if (!p.far) {
        slab(a, black, 0, y, face, span, 0.128, 0.028);
        slab(a, k % 3 === 1 ? steel : iron, 0, y - 0.102, face + 0.032, span * 1.04, 0.067, 0.116);
      }
      lights(a, 0, y, face + 0.021, span * 0.94, Math.max(3, Math.floor(span / 0.235)), p.far ? 0.083 : 0.066);
    }
    if (h > 3) slab(a, cap, 0, 0, face, span, 0.113, 0.164);
    const bays = Math.ceil(span / 1.36);
    for (let j = 1; j < bays; j++)
      slab(a, dark, span * (j / bays - 0.5), 0, face, 0.073, h * 0.913, 0.157);
    for (const s of sides) slab(a, cap, s * span * 0.51, 0, face, 0.093, h * 0.9, 0.12);
  }
}

// A quilt of welded salvage. A few long scarlet verticals tie together
// modules captured from different yards.
function armour(p, x, y, z, w, h, color, count = 3) {
  const b = group(p, [x, y, z]);
  plate(b, black, 0, 0, 0, w, h, 0.19, 0.105);
  plate(b, color, 0, 0, 0.081, w * 0.95, h * 0.97, 0.157, 0.104);
  slab(b, color === red ? bone : copper, -0.32 * w, 0, 0.165, w * 0.047, h * 0.85, 0.031);
  if (p.far) return;
  for (const s of sides) {
    slab(b, dark, s * w * 0.398, 0, 0.156, 0.083, h * 0.88, 0.044);
    for (let i = 0; i < 6; i++) {
      slab(b, steel, s * w * 0.399, h * (i - 2.5) * 0.158, 0.18, 0.038, 0.038, 0.017);
    }
  }
  for (let i = 0; i < count; i++) {
    const y = (i + 0.5 - count / 2) * h * 0.834 / count;
    plate(b, i % 3 === 1 ? (color === red ? oxide : iron) : color,
      0.023 * w, y, 0.174, 0.583 * w, 0.8 * h / count, 0.043, 0.061);
    if (i % 2) lights(b, 0.02 * w, y - 0.25 * h / count, 0.201, w * 0.4, 5, 0.028);
  }
}

function rubble(p, x, y, z, w, h, d, seed) {
  const geo = new T.DodecahedronGeometry(1, p.far ? 0 : 1);
  const v = geo.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const k = 0.9 + 0.125 * sin(v.getX(i) * 8 + v.getY(i) * 5 + v.getZ(i) * 11 + seed);
    v.setXYZ(i, v.getX(i) * k * w, v.getY(i) * k * h, v.getZ(i) * k * d);
  }
  geo.computeVertexNormals();
  mesh(p, geo, dark, [x, y, z]);
}

// The outer red drum turns between fixed bearings. Keep the bearings
// anchored to the armoured cheeks on either side of the refinery.
function refinery(p) {
  const rotor = pivot(p, 'Refinery', -0.54, 1.18, 3.03);
  const barrel = group(rotor, null, [0, H, 0]);
  cyl(barrel, dark, [0, 0, 0], 1.36, 4.55, 'z', 16);
  for (const s of sides) {
    cyl(barrel, iron, [0, 0, 1.88 * s], 1.5, 0.49, 'z', 16);
    cyl(barrel, copper, [0, 0, 1.68 * s], 1.55, 0.084, 'z', 16);
    cyl(barrel, dark, [0, 0, 2.08 * s], 1.545, 0.14, 'z', 16);
    const bearing = group(p, [-0.54 + s * 2.67, 1.18, 3.03], [0, H * s, 0]);
    cyl(bearing, black, [0, 0, 0], 1.42, 0.97, 'z', 16);
    cyl(bearing, steel, [0, 0, 0.48], 1.229, 0.16, 'z', 16);
    cyl(bearing, iron, [0, 0, 0.61], 1.139, 0.23, 'z', 16);
    cyl(bearing, black, [0, 0, 0.74], 0.974, 0.102, 'z', 16);
    cyl(bearing, hot, [0, 0, 0.812], 0.47, 0.069, 'z', 12);
    cyl(bearing, dark, [0, 0, 0.87], 0.4, 0.065, 'z', 12);
    wheel(bearing, 12, (q, i) => {
      slab(q, copper, 0, 0.74, 0.81, 0.1, 0.45, 0.103);
      slab(q, i % 2 ? lamp : hot, 0.106, 0.75, 0.81, 0.063, 0.28, 0.069);
    });
  }
  wheel(barrel, 16, (q, i) => {
    slab(q, i % 5 === 2 ? oxide : red, 0, 1.378, 0, 0.553, 0.286, 3.19);
    slab(q, steel, 0, 1.401, 0.82, 0.59, 0.3, 0.098);
    slab(q, i % 4 ? lamp : signal, 0, 1.499, -1.16, 0.295, 0.069, 0.057);
    if (p.far) return;
    for (let j = 0; j < 5; j++) {
      slab(q, (i + j) % 6 ? red : oxide, 0, 1.528, -0.79 + 0.47 * j, 0.514, 0.024, 0.432);
      slab(q, (i + j) % 3 ? dark : hot, 0.14, 1.546, -0.65 + 0.47 * j, 0.13, 0.02, 0.032);
    }
    for (const s of sides) {
      slab(q, black, 0, 1.49, 1.87 * s, 0.14, 0.173, 0.52);
      slab(q, hot, 0.14, 1.5, 1.87 * s, 0.062, 0.127, 0.128);
    }
  });
}

// Armoured fingers and the pin through their roots. The tips stop shy
// of each other even at the minimum opening.
function grapple(p, s) {
  const b = pivot(p, s > 0 ? 'UpperJaw' : 'LowerJaw', 8.86, 1.18 + 0.62 * s, 0.14);
  plate(b, dark, 1.08, 0, 0, 2.65, 0.634, 0.762, 0.27);
  plate(b, red, 1.76, 0, 0, 1.063, 0.675, 0.791);
  plate(b, steel, 2.35, -0.137 * s, 0, 0.46, 0.87, 0.72, 0.19, [0, 0, 0.37 * s]);
  for (const side of sides) {
    const q = group(b, [0, 0, side * 0.465]);
    slab(q, iron, 0.894, 0, 0, 1.46, 0.471, 0.17);
    cyl(q, copper, [0, 0, 0], 0.286, 0.257, 'z', 10);
    cyl(q, dark, [0, 0, 0.123 * side], 0.213, 0.044, 'z', 8);
    lights(q, 0.85, 0, side * 0.09, 0.924, 6, 0.066, hot);
    slab(q, signal, 2.28, 0, -side * 0.08, 0.133, 0.14, 0.086);
    if (p.far) continue;
    for (let k = 0; k < 6; k++)
      slab(q, brass, 0.36 + k * 0.197, s * 0.157, side * 0.087, 0.065, 0.14, 0.043, [0, 0, -0.49 * s]);
  }
}

function station(p) {
  // The captured foundry is still bedded in its old asteroid.
  rubble(p, -2.22, -2.88, -0.38, 5.6, 3.38, 3.65, 0.23);
  rubble(p, -5.67, 0.09, -1.42, 2.73, 3.14, 2.98, 0.55);
  rubble(p, 1.8, -3.18, -0.08, 3.46, 2.69, 2.64, 1.08);
  plate(p, dark, -0.45, 0, -0.25, 11.45, 7.92, 4.62);
  plate(p, iron, -0.42, 1.76, -0.42, 8.64, 5.88, 4.22);
  exchange(p, -0.3, -1.29, 2.41, 6.08, 1.74, 1.65);
  exchange(p, -0.2, 3.59, 1.14, 6.22, 1.6, 2.21, oxide);
  for (const s of sides) {
    plate(p, dark, -0.54 + s * 2.7, 0.96, 2.42, 1.23, 3.92, 1.35);
    armour(p, -0.54 + s * 2.7, 0.98, 3.16, 1.15, 3.79, red);
    exchange(p, 4.81 * s, 0.08, 0.08, 2.19, 5.85, 4.43);
    for (let i = 0; i < 2; i++) {
      armour(p, 4.81 * s + (i - 0.5) * 1.08, 0.02, 2.39, 1.026, 5.59, i ? iron : oxide, 5);
    }
    tally(p, 4.81 * s - 0.56, 1.31, 2.634, 0.56);
    const buttress = group(p, [4.04 * s, -2.7, 2.85], [-0.58, 0, 0]);
    plate(buttress, dark, 0, 0, 0, 1.39, 4.57, 1.4);
    armour(buttress, 0, 0, 0.7, 1.28, 4.37, steel);
    for (let i = 0; i < 3; i++)
      container(p, 3.14 * s, -3.27, -2.3 + 1.07 * i, 1.41, 1.56, 1, i === 1 ? iron : red);
  }
  refinery(p);

  // Crown, lookout and the tall blank plates of the counting house.
  exchange(p, -0.1, 4.89, -0.29, 4.04, 1.33, 2.63);
  exchange(p, 0, 6.18, -0.12, 1.6, 1.48, 1.57);
  aerial(p, 0, 6.9, 0, 1.8);
  for (const x of [-4.67, -3.33, -0.65, 1.24, 3.26, 4.68]) {
    const y = Math.abs(x) > 4 ? 3 : Math.abs(x) > 2 ? 4.7 : 5.7;
    plate(p, iron, x, y + 0.24, -0.4, 0.61, 0.87, 1.26);
    aerial(p, x, y + 0.6, -0.4, 1.18 + 0.36 * cos(x * 6));
    if (!p.far) aerial(p, x + 0.22, y + 0.6, -0.12, 0.98);
  }
  for (let i = 0; i < 5; i++)
    armour(p, -1.8 + 0.81 * i, 4.02, 1.99, 0.76, 2.52, i === 2 ? red : iron);
  exchange(p, -1.69, 5.22, 1.8, 2.26, 0.66, 1.6);

  // A row of cracking columns on the reverse. Their long return lines
  // feed the drum through the wall of the exchange.
  const back = group(p, [0, 0, -2.59], [0, P, 0]);
  exchange(back, 0, -2.2, 0.06, 8.94, 1.98, 1.16);
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 1.395, height = 4.93 + sin(2.61 * i);
    const b = group(back, [x, -1.11, 0.36]);
    cyl(b, i % 3 ? iron : oxide, [0, height / 2, 0], 0.654, height, 'y', 12);
    cyl(b, dark, [0, height, 0], 0.694, 0.62, 'y', 12, 0.418);
    for (let j = 0; j < 5; j++) {
      cyl(b, j % 2 ? copper : dark, [0, 0.11 + height * j / 5, 0], 0.682, 0.133, 'y', 12);
    }
    slab(b, black, 0, height * 0.57, 0.67, 0.23, height * 0.53, 0.08);
    slab(b, lamp, 0, height * 0.57, 0.72, 0.093, height * 0.48, 0.063);
    pipe(b, copper, [[0,height,0],[0,height+0.48,0],[0,height+0.56,-0.6],[0,height-0.21,-1.04]], 0.103);
    pipe(b, steel, [[0,0.4,0],[0.26,0.4,0.67],[0.26,-1.75,0.67],[0.26,-1.9,0]], 0.075);
  }
  deck(back, 0, -3.26, 1.6, 4.6, 4.08, '09');

  // Cargo elevators between the two outer quays.
  deck(p, -1.06, -4.68, 3.78, 3.82, 4.96, '03');
  for (let i = 0; i < 3; i++) {
    const x = -2.89 + 1.175 * i;
    container(p, x, -3.55, 2.85, 1.03, 2.12, 1.87, i === 1 ? red : iron);
  }
  for (const s of sides) {
    slab(p, iron, 1.96 + s * 1.08, -2.34, 3.32, 0.28, 4.57, 1.27);
    slab(p, copper, 1.96 + s * 1.08, -2.34, 3.97, 0.125, 4.38, 0.108);
  }
  const lift = pivot(p, 'FreightLift', 1.96, -3.88, 3.74);
  deck(lift, 0, 0, 0, 2.08, 1.89, '04');
  container(lift, 0, 0.649, 0.02, 1.45, 1.109, 1.08);

  deck(p, 7.04, -2.23, 0.59, 4.06, 6.14, '11');
  deck(p, -8.18, -1.86, 0, 5.77, 4.06, '07');
  for (let i = 0; i < 3; i++) {
    container(p, -8.09 - i * 0.746, -1.366, 0.92, 0.704, 0.817, 0.927, i ? iron : red);
    container(p, 7.367 + (i % 2) * 0.67, -1.778 + (i === 2 ? 0.764 : 0), 1.283,
      0.622, 0.738, 0.951, i === 0 ? dark : red);
  }
  container(p, -8.09, -0.547, 0.928, 0.686, 0.797, 0.949, brass);
  exchange(p, -6.4, -1.08, 0.05, 2.04, 1.54, 2.82, oxide);
  exchange(p, 6.03, -1.11, -0.25, 1.33, 2.42, 3.5, oxide);
  for (const s of sides) {
    beam(p, dark, [s * 4.58,-3.1,0.3],[s * 8.59,-2.27,0.3],0.32);
    grapple(p, s);
  }
  plate(p, iron, 7.07, 1.18, 0.14, 3.98, 1.064, 1.08);
  plate(p, dark, 8.78, 1.18, 0.14, 0.692, 1.678, 0.84);
  for (let i = 0; i < 6; i++) {
    const x = 6.18 + 0.41 * i;
    plate(p, i === 3 ? red : dark, x, 1.18, 0.14, 0.147, 1.268, 1.28);
    slab(p, hot, x, 1.18, 0.79, 0.072, 0.287, 0.032);
  }
}


// The inner circumference is defined by the straight, bore-facing edge
// of each voussoir. Taper outwards so adjoining segments share the same
// radial seam. A round pipe with sparse segments would cut into the bore.
function arch(p, m, inner, outer, z, depth, halfAngle) {
  const g = new T.BoxGeometry(2, 1, depth);
  const v = g.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const r = v.getY(i) > 0 ? outer : inner;
    v.setXY(i, v.getX(i) * r * Math.tan(halfAngle), r);
  }
  g.computeVertexNormals();
  mesh(p, g, m, [0, 0, z]);
}

// Premultiplied additive bands. Ripples in the radius keep the haze wispy
// and leave a dark centre through which the destination remains visible.
function haze(p, bands, gain = 1, ripple = 0, z = 0) {
  const n = p.far ? 36 : 108, v = [], colors = [], indices = [];
  bands.forEach(([r, hex, intensity], j) => {
    const c = new T.Color(hex).multiplyScalar(intensity * gain);
    for (let i = 0; i < n; i++) {
      const a = i * tau / n;
      const noise = sin(3 * a - r) * 0.56 + sin(7 * a + r * 2) * 0.25 + sin(19 * a) * 0.19;
      const d = r * (1 + ripple * noise);
      v.push(d * cos(a), d * sin(a), z);
      colors.push(c.r, c.g, c.b);
      const l = j * n + i, k = j * n + (i + 1) % n;
      if (j) indices.push(l - n, l, k, k, k - n, l - n);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  mesh(p, g, basic(0xffffff, 0.99));
}

// A slow solar tide at the edges of the passage. Sample ridges in polar
// coordinates so the wisps join across the seam without a texture or time uniform.
function solarVeil(p) {
  const rows = p.far ? 13 : 32, n = p.far ? 72 : 180;
  const v = [], color = [], triangles = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const r = 1.17 + t * 2.044;
    for (let i = 0; i < n; i++) {
      const a = tau * i / n;
      const warped = r + 0.39 * sin(a * 3 + r) + 0.19 * sin(a * 7 - r * 2) + 0.044 * sin(13 * a + 3 * r);
      const veins = sin(17 * warped + 1.2 * sin(31 * a - r * 7)) + 0.62 * cos(8 * warped - 5 * a);
      const aurora = 0.5 + 0.5 * sin(5 * a - 2 * r + 1.2 * cos(3 * a));
      const glow = (0.022 + 0.095 * aurora ** 2) * t ** 2 * (0.17 + 0.309 * Math.max(0, veins) ** 3);
      v.push(r * cos(a), r * sin(a), 0);
      color.push(glow, glow * (0.29 + 0.3 * t), glow * t * 0.105);
      const l = j * n + i, k = j * n + (i + 1) % n;
      if (j) triangles.push(l - n, l, k, k, k - n, l - n);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  mesh(p, geo, basic(0xffffff, 0.99));
  for (let i = 0; i < (p.far ? 42 : 119); i++) {
    const a = 2.39996 * i, r = 1.831 + 1.264 * (0.5 + 0.5 * sin(1.618 * i));
    slab(p, basic(LEDGER.hot, 0.19), r * cos(a), r * sin(a), 0.33 * sin(i),
      0.019, i % 5 ? 0.023 : 0.069, 0.018, [0, 0, a]);
  }
}

function gate(p) {
  const n = 28;
  wheel(p, n, (b, i) => {
    const accent = [1, 2, 5, 9, 11, 12, 16, 20, 21, 25, 26].includes(i);
    const finish = accent ? red : i % 3 === 0 ? steel : iron;
    const crown = i % 4 === 0 ? 4.85 : 4.72;
    arch(b, dark, 3.21, 4.62, 0, 1.72, P / n);
    arch(b, black, 3.34, crown, 0, 1.94, P / n * 0.96);
    arch(b, finish, 3.68, crown + 0.031, 0, 2.02, P / n * 0.883);
    if (!p.far) {
      for (const s of sides) {
        slab(b, dark, 0.39 * s, crown + 0.032, 0, 0.059, 0.058, 1.92);
        slab(b, copper, 0, crown + 0.04, 0.75 * s, 0.88, 0.052, 0.083);
      }
      slab(b, i % 2 ? iron : oxide, 0, crown + 0.025, 0, 0.69, 0.078, 1.1);
    }
    for (const s of sides) {
      const f = group(b, null, [0, s === 1 ? 0 : P, 0]);
      slab(f, copper, 0, 3.39, 0.989, 0.74, 0.053, 0.11);
      slab(f, steel, 0, 3.55, 1.037, 0.764, 0.095, 0.17);
      lights(f, 0, 3.47, 1.046, 0.668, 6, 0.052, i % 4 ? lamp : hot);
      plate(f, finish, 0, 4.158, 1.018, 0.774, 0.989, 0.094, 0.096);
      if (accent && i % 2) tally(f, 0, 4.15, 1.071, 0.418);
      else slab(f, accent ? bone : dark, -0.183, 4.164, 1.073, 0.064, 0.86, 0.027);
      if (p.far) continue;
      for (const side of sides) {
        slab(f, dark, 0.394 * side, 4.161, 1.057, 0.041, 0.955, 0.175, [0, 0, -0.099 * side]);
        slab(f, steel, 0.328 * side, 4.515, 1.087, 0.065, 0.124, 0.103);
        for (let k = 0; k < 4; k++)
          slab(f, copper, (0.367 + k * 0.018) * side, 3.834 + k * 0.194, 1.152, 0.043, 0.058, 0.028);
        slab(f, black, 0.317 * side, 3.592, 1.129, 0.078, 0.202, 0.088);
      }
      if (!accent) {
        slab(f, black, 0.113, 4.123, 1.079, 0.301, 0.441, 0.068);
        for (let k = 0; k < 5; k++)
          lights(f, 0.113, 3.99 + 0.066 * k, 1.116, 0.236, 3, 0.029);
      }
    }
  });

  // Paired moving guides hug the face of the ring. Even with a guide
  // directly under the boarding arm, no solid crosses the transit hole.
  for (const s of sides) {
    const chain = pivot(p, s > 0 ? 'Inspection' : 'Counterseal', 0, 0, 1.132 * s);
    wheel(chain, 12, (b, i) => {
      plate(b, i % 3 ? iron : red, 0, 3.342, 0, 0.546, 0.236, 0.171, 0.31);
      lights(b, 0, 3.334, 0.09 * s, 0.403, 4, 0.059, i % 3 ? hot : signal);
    });
  }
  // The collection office sits on a reinforced platform, with four
  // numbered lockers projecting over the inbound queue.
  plate(p, dark, 5.52, -0.46, 0.3, 3.23, 1.69, 2.86);
  plate(p, iron, 5.45, -0.96, 0.48, 3.51, 0.39, 3.07);
  deck(p, 5.58, -0.44, 2.46, 3.06, 2.18, '14');
  exchange(p, 5.39, 0.866, 0.19, 1.56, 2.359, 1.88, oxide);
  exchange(p, 5.34, 2.11, 0.19, 0.89, 0.527, 1.16);
  aerial(p, 5.35, 2.36, 0.29, 0.926);
  for (let i = 0; i < 4; i++) {
    const x = 4.57 + 0.646 * i;
    container(p, x, 0.043, 1.99, 0.57, 0.867, 1.34, i === 1 ? oxide : red);
    armour(p, x, -0.67, -1.05, 0.628, 1.39, iron);
    cyl(p, dark, [x, -1.14, 0.64], 0.243, 1.06 + 0.18 * (i % 2), 'y', 8, 0.347);
  }
  for (const x of [4.894, 5.876]) {
    armour(p, x, 1.296, 1.213, 0.491, 1.89, iron);
    slab(p, lamp, x, 1.207, 1.419, 0.037, 1.43, 0.015);
  }
  plate(p, iron, 6.65, 0.48, -0.19, 0.567, 1.99, 0.82);
  slab(p, black, 6.65, 0.79, 0.237, 0.391, 1.16, 0.094);
  for (let i = 0; i < (p.far ? 5 : 15); i++)
    lights(p, 6.65, 0.26 + i * (p.far ? 0.219 : 0.074), 0.288, 0.341, 6, 0.041, i < 4 ? signal : lamp);
  aerial(p, 6.65, 1.45, -0.17, 0.686);

  // Long low boarding quay opposite the keep.
  plate(p, dark, -5.98, 0.016, -0.14, 3.81, 0.686, 1.76);
  plate(p, iron, -6.19, 0.08, -0.14, 3.75, 0.36, 1.92);
  exchange(p, -4.88, 0.447, 0, 1.03, 1.49, 1.77);
  armour(p, -4.97, 0.47, 0.978, 0.837, 1.61, red);
  aerial(p, -7.12, 0.335, -0.12, 1.147);
  for (const s of sides) {
    const dock = group(p, [-6.62, 0, s * 0.9], [0, s === 1 ? 0 : P, 0]);
    lights(dock, 0, 0.107, -0.065, 2.69, 23, 0.058);
    beam(dock, copper, [1.765 * s,1.165,0],[0.275 * s,0.254,0],0.038);
    beam(dock, dark, [1.87 * s,-1.08,-0.213],[-0.42 * s,-0.24,-0.213],0.092);
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 1.08;
      const h = 1.05 + i * 0.285;
      slab(dock, steel, x, -h / 2, -0.2, 0.049, h, 0.102);
      slab(dock, signal, x, -h, -0.2, 0.145, 0.077, 0.145);
      if (!p.far) slab(dock, lamp, x, -h / 2, -0.14, 0.016, h - 0.084, 0.018);
    }
  }
  deck(p, 0, -3.652, 2.187, 1.459, 2.867, '02');
  for (const s of sides)
    beam(p, steel, [s * 0.47,-3.943,3.285],[s * 0.47,-4.412,0.82],0.069);

  haze(p, [[1.71,LEDGER.amber,0],[2.66,LEDGER.amber,0.003],[3.061,LEDGER.amber,0.028],
    [3.184,LEDGER.hot,0.143],[3.24,LEDGER.hot,0]]);
  solarVeil(pivot(p, 'Sunspots'));
}

// The articulated keel of a broken tribute barge. A few bent frames still
// bridge the separated holds. Damaged return lines arc out of the break.
function wreck(p) {
  const ship = group(p, [0, -0.48, 0], [0.13, -0.19, 0.15]);
  for (const s of sides) {
    const hull = group(ship, [s * 0.78, s * 0.21, 0], [0.2 * s, 0.1, -0.11 * s]);
    plate(hull, dark, s * 3.06, -0.72, 0, 6.23, 0.846, 3.03);
    plate(hull, iron, s * 3.01, -0.29, 0, 6.11, 0.365, 2.73);
    plate(hull, oxide, s * 3.09, 0.58, -1.39, 5.78, 2.15, 0.27);
    for (let i = 0; i < 6; i++) {
      const x = s * (0.265 + i * 1.029);
      const rib = group(hull, [x, 0, 0], [0, 0.028 * i, -0.147 * s * cos(i * 1.96)]);
      const roll = 0.45 + 0.574 * sin(i * 5.25 - s);
      const height = i === 1 ? 0.49 : 1.033 + 0.431 * cos(i * 0.84);
      slab(rib, steel, 0, 0.599, -1.45, 0.192, 2.44, 0.45);
      slab(rib, black, 0, -0.166, 0, 0.225, 0.195, 3.034);
      slab(rib, copper, 0, -0.7, 0, 0.132, 1.243, 3.175);
      slab(rib, dark, 0, 1.54, -1.067, 0.243, 0.35, 1.569, [-0.315, 0, 0]);
      slab(rib, i % 3 ? lamp : signal, 0, 1.303, -0.364, 0.173, 0.197, 0.054);
      const splinter = group(rib, [0, -0.39, 1.372], [roll, 0, 0]);
      plate(splinter, i % 2 ? iron : red, 0, height / 2, 0, 0.923, height, 0.215);
      slab(splinter, dark, -0.336, height * 0.52, 0.083, 0.145, height * 1.15, 0.176);
      if (i === 3 && s < 0) container(rib, 0, 0.55, -0.21, 0.851, 1.181, 1.393);
      if (p.far) continue;
      for (let k = 0; k < 3; k++) {
        const z = 1.09 * (k - 1);
        slab(rib, k === 1 ? steel : black, 0, -1.112, z, 0.72, 0.135, 0.856);
        beam(rib, iron, [0,-0.29,z],[0.19,0.236 + 0.19 * sin(i+k),z+0.25],0.079);
      }
      slab(rib, lamp, 0.235, -0.188, 1.514, 0.143, 0.072, 0.072);
      if (height > 0.72) tally(splinter, 0.053, height * 0.52, 0.122, 0.483);
    }
    for (let i = 0; i < 5; i++) {
      const x = s * (0.186 + i * 0.303);
      beam(hull, i % 2 ? copper : steel, [x,-0.43,-1+i*0.53],
        [x-0.865*s,-0.616+i*0.13,-1+i*0.54],0.095);
      pipe(hull, i % 2 ? dark : copper, [
        [x,-0.56,1.42], [x+0.2*s,-1.18,1.81], [x-0.69*s,-2.52,1.76],
        [x-1.149*s,-2.811+i*0.32,1.557],[x-1.767*s,-2.79+i*0.32,1.831],
      ],0.043 + 0.012 * i);
    }
    if (s < 0) {
      exchange(hull, -5.21, 1.076, -0.06, 2.081, 2.884, 2.881, oxide);
      armour(hull, -5.256, 0.74, 1.471, 1.46, 2.121, red);
      aerial(hull, -5.151, 2.428, -0.518, 1.33);
      for (const side of sides) {
        cyl(hull, dark, [-6.59, 0, side * 0.867], 0.788, 1.255, 'x', 10);
        cyl(hull, copper, [-7.132, 0, side * 0.867], 0.817, 0.183, 'x', 10);
        cyl(hull, black, [-7.256, 0, side * 0.867], 0.669, 0.147, 'x', 10);
      }
    } else {
      plate(hull, black, 5.81, 0.1, -0.077, 1.149, 2.45, 3.34);
      for (const side of sides) {
        plate(hull, iron, 6.51, side * 0.628, 0, 1.993, 0.483, 0.689, 0.19, [0,0,side * 0.274]);
        plate(hull, red, 7.49, side * 0.662, 0, 0.373, 0.716, 0.612, 0.29, [0,0,side * 0.46]);
      }
    }
  }

  for (let i = 0; i < 31; i++) {
    const angle = 2.39996 * i, r = 2.37 + (i % 4) * 0.738;
    const shard = pivot(p, 'Scrap' + i, 4.089 * sin(i * 1.726), r * sin(angle), r * cos(angle));
    shard.userData.phase = angle;
    if (i % 8 === 1) container(shard, 0, 0, 0, 0.764, 0.677, 1.14, i % 3 ? red : iron);
    else if (i % 3 === 1) rubble(shard, 0, 0, 0, 0.279, 0.484, 0.349, i);
    else {
      const w = 0.26 + (i % 5) * 0.195;
      slab(shard, [steel, oxide, copper, dark][i % 4], 0, 0, 0, w, w * 0.345, 0.088);
      if (!p.far) slab(shard, black, 0, 0, 0.069, 0.096, w * 0.45, 0.072);
    }
  }
}

function dish(p, scale) {
  const b = group(p);
  b.scale.setScalar(scale);
  const shell = new T.LatheGeometry([0.06, 0.28, 0.59, 0.81, 1.02].map((x) =>
    new T.Vector2(x, 0.38 * x * x)), p.far ? 12 : 24);
  shell.rotateX(H);
  mesh(b, shell, copper);
  ring(b, steel, [0, 0, 0.396], 1.02, 0.067);
  wheel(b, p.far ? 4 : 8, (q, i) => {
    beam(q, dark, [0,0,-0.124],[0,1.02,0.378],0.055);
    if (!(i % 2)) beam(q, steel, [0,1.023,0.388],[0,0,1.053],0.029);
  });
  cyl(b, iron, [0,0,0.412], 0.078, 1.23, 'z');
  cyl(b, lamp, [0,0,1.034], 0.096, 0.142, 'z');
}

// Three crossed fans give the rotating lamp a soft volume from either
// side. Premultiply the intensity along *and* across each fan, including
// the far edge, so the beam disappears without an opaque end cap.
function searchbeam(p) {
  const rows = p.far ? 6 : 12, widths = p.far ? 6 : 10;
  const v = [], colors = [], index = [];
  for (let i = 0; i < 3; i++) {
    const a = P * i / 3;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, radius = 0.43 + 0.716 * t;
      for (let k = 0; k <= widths; k++) {
        const u = 2 * k / widths - 1;
        const intensity = (1 - t) ** 3.6 * (1 - u * u) ** 4;
        const n = v.length / 3;
        v.push(radius * u * cos(a), radius * u * sin(a), 0.986 + 4.839 * t);
        colors.push(0.114 * intensity, 0.061 * intensity, 0.009 * intensity);
        if (k && j) index.push(n - widths - 2, n - 1, n, n, n - widths - 1, n - widths - 2);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  mesh(p, geo, basic(0xffffff, 0.99));
}

function beacon(p) {
  // A canted spine holds three arrestor booms and the signal cage. The
  // dish pair turns against the double-ended searchlight on the crown.
  const mast = group(p, [0, -0.68, 0], [0, 0, -0.14]);
  plate(mast, dark, 0, 0, 0, 1.396, 8.64, 1.121);
  for (let i = 0; i < 5; i++) {
    const y = (i - 2) * 1.566;
    armour(mast, 0, y, 0.571, 1.284, 1.519, i % 2 ? iron : red, 2);
    plate(mast, i % 2 ? steel : iron, 0, y, -0.632, 1.234, 1.457, 0.397);
  }
  for (const s of sides) {
    cyl(mast, copper, [s * 0.782, 0, 0], 0.08, 8.096, 'y', 8);
    for (let i = 0; i < 12; i++) {
      const y = (i - 5.5) * 0.663;
      beam(mast, steel, [s*0.76,y-0.34,0.435],[s*0.76,y+0.34,-0.435],0.057);
      slab(mast, iron, s * 0.78, y + 0.32, 0, 0.256, 0.103, 1.024);
    }
  }
  exchange(mast, -0.43, -1.639, 0, 2.874, 0.941, 2.341);
  // The arrestors sweep back around a ventral transmitter. Their live
  // ends follow different arcs, well clear of the spinning reflectors.
  for (let i = 0; i < 3; i++) {
    const arm = group(mast, [0,-2.23,0], [0,tau * i / 3,0]);
    const reach = 2.58 - 0.42 * i, drop = 0.61 + i * 0.48;
    const knuckle = [reach,-drop,0];
    beam(arm, iron, [0.37,0,0], knuckle, 0.205);
    beam(arm, copper, [0.47,-1.56,0], knuckle, 0.073);
    const hook = group(arm, knuckle, [0,0,-0.79]);
    plate(hook, red, 0, 0, 0, 0.52, 1.372, 0.55, 0.25);
    cyl(hook, black, [0,0,0], 0.197, 0.625, 'z', 8);
    cyl(hook, brass, [0,0,0], 0.122, 0.67, 'z', 8);
    slab(hook, signal, 0, 0.672, 0, 0.245, 0.099, 0.339);
    if (!p.far) lights(hook, 0, -0.42, 0.281, 0.376, 3, 0.056);
  }
  const tail = group(mast, [0,-4.08,0], [P,0,0]);
  cyl(tail, oxide, [0,0.23,0], 0.82, 0.549, 'y', 8, 0.48);
  cyl(tail, brass, [0,0.517,0], 0.471, 0.092, 'y', 8);
  aerial(tail, 0, 0.517, 0, 1.42);
  const receiver = pivot(mast, 'Receiver', 0, 1.326, 0);
  cyl(receiver, black, [0,0,0], 1.224, 0.76, 'y', 12);
  cyl(receiver, red, [0,0,0], 1.26, 0.32, 'y', 12);
  plate(receiver, iron, 0, 0, 0, 5.69, 0.392, 0.652);
  const sweep = pivot(receiver, 'Reflector');
  for (const s of sides) {
    const q = group(sweep, [s * 2.49, 0, 0], [0, s > 0 ? 0 : P, 0]);
    cyl(q, oxide, [0,0,0], 0.346, 0.56, 'z');
    dish(group(q, [0,0,0.289]), s < 0 ? 1.063 : 1.478);
  }
  const tower = group(p, [0.59, 3.373, 0]);
  for (const s of sides) {
    cyl(tower, iron, [0,s*1.096,0], 1.454, 0.436, 'y', 12);
    cyl(tower, red, [0,s*1.171,0], 1.494, 0.198, 'y', 12);
    ring(tower, copper, [0, s*0.878, 0], 1.106, 0.083, 'y');
  }
  for (let i = 0; i < 8; i++)
    slab(group(tower, null, [0, i * P / 4, 0]), steel, 0, 0, 1.14, 0.106, 1.844, 0.112);
  const beamHead = pivot(tower, 'Searchlight');
  cyl(beamHead, signal, [0,0,0], 0.624, 1.855, 'y', 12);
  for (const s of sides) {
    const q = group(beamHead, null, [0, s === 1 ? 0 : P, 0]);
    cyl(q, black, [0,0,0.584], 0.553, 0.728, 'z', 12);
    cyl(q, hot, [0,0,0.946], 0.449, 0.092, 'z', 12);
    searchbeam(q);
    haze(q, [[0,LEDGER.hot,0.85],[0.574,LEDGER.amber,0.135],[1.686,LEDGER.red,0]], 1, 0, 1.051);
  }
  cyl(tower, dark, [0,1.5,0], 0.891, 0.578, 'y', 10, 0.445);
  aerial(tower, 0, 1.71, 0, 1.38);
}

// A debt never balanced. The beam tips about its axle and carries two
// independently suspended vaults on copper chains.
function monument(p) {
  // A pierced seal hangs in a pair of scarlet chevrons beneath the ledger.
  const seal = group(p, [0,-4.223,0]);
  ring(seal, iron, [0,0,0], 0.817, 0.202);
  for (const s of sides) {
    ring(seal, brass, [0,0,s * 0.176], 0.792, 0.076);
    ring(seal, lamp, [0,0,s * 0.107], 0.661, 0.036);
    const clasp = group(seal, null, [0,s === 1 ? 0 : P,0]);
    beam(clasp, iron, [0.41,1.37,0], [1.72,0.16,0], 0.26);
    beam(clasp, red, [1.72,0.16,0], [0,-1.58,0], 0.194);
    beam(clasp, copper, [1.63,0.116,0], [0.804,0.116,0], 0.09);
    cyl(clasp, oxide, [1.68,0.16,0], 0.357, 0.666, 'z', 8);
    cyl(clasp, brass, [1.68,0.16,0], 0.206, 0.718, 'z', 8);
    if (!p.far) {
      const edge = group(clasp, [0.91,-0.671,0], [0,0,P / 4]);
      for (const face of sides) {
        slab(edge, dark, 0, 0, face * 0.197, 1.677, 0.214, 0.053);
        lights(edge, 0, 0, face * 0.229, 1.488, 9, 0.091, hot);
      }
    }
  }
  plate(seal, brass, 0, -1.566, 0, 0.635, 0.635, 0.542, 0.08, [0,0,P / 4]);
  plate(p, dark, 0, -0.36, 0, 1.454, 6.287, 1.352);
  for (const s of sides) {
    const b = group(p, null, [0, s === 1 ? 0 : P, 0]);
    armour(b, 0, -0.39, 0.746, 1.396, 5.841, red, 6);
    for (let j = 0; j < 5; j++) tally(b, 0.05, -2.374 + 0.827 * j, 0.954, 0.481, brass);
    for (let j = 0; j < 7; j++) {
      const plaque = group(b, [0.794, j * 0.623 - 2.913, 0.227], [0, 0, -0.084 * j]);
      const w = 0.917 - j * 0.054;
      plate(plaque, j % 2 ? copper : brass, w * 0.32, 0, 0, w, 0.487, 0.629);
      tally(plaque, w * 0.34, 0, 0.324, 0.291, dark);
      if (j % 2) slab(plaque, lamp, w * 0.32, -0.254, 0.251, w * 0.762, 0.048, 0.083);
    }
    slab(b, steel, -0.643, -0.78, 0.698, 0.09, 5.841, 0.238);
  }
  const arm = pivot(p, 'Balance', 0, 2.659, 0.956);
  plate(arm, iron, 0, 0, 0, 9.138, 0.81, 0.64);
  plate(arm, red, 0, 0, 0, 8.687, 0.454, 0.79);
  for (const s of sides) {
    beam(arm, copper, [s*4.09,0.245,0], [0,1.41,0], 0.099);
    for (let j = 0; j < 5; j++) {
      const x = s * (0.88 + 0.55 * j);
      slab(arm, steel, x, 0.551 - 0.061 * j, 0, 0.105, 1.26 - 0.164 * j, 0.279);
    }
    const vault = pivot(arm, s > 0 ? 'Debt' : 'Payment', s * 3.844, 0, 0);
    cyl(vault, black, [0,0,0], 0.33, 0.926, 'z', 12);
    cyl(vault, hot, [0,0,0], 0.182, 0.97, 'z', 12);
    for (let i = 0; i < 4; i++) {
      const tie = group(vault, null, [0,i*H+P/4,0]);
      beam(tie, dark, [0,0,0],[0,-3.12,1.077],0.061);
      if (p.far) continue;
      for (let j = 0; j < 9; j++)
        ring(tie, copper, [0,-0.3-j*0.321,0.105+j*0.111], 0.114, 0.026, j % 2 ? 'x' : 'z');
    }
    cyl(vault, iron, [0,-3.274,0], 1.102, 0.347, 'y', 12, 1.316);
    cyl(vault, copper, [0,-3.126,0], 1.36, 0.121, 'y', 12);
    cyl(vault, lamp, [0,-3.466,0], 0.972, 0.106, 'y', 12);
    cyl(vault, dark, [0,-3.593,0], 0.638, 0.243, 'y', 12, 1.04);
    container(vault, 0, -2.44, 0, 1.016, 1.353, 1.109, s > 0 ? oxide : brass);
  }
  cyl(arm, black, [0,0,0], 0.945, 1.04, 'z', 12);
  cyl(arm, copper, [0,0,0], 0.823, 1.13, 'z', 12);
  cyl(arm, oxide, [0,0,0], 0.66, 1.184, 'z', 12);
  tally(arm, 0, 0, 0.612, 0.806);
  ring(arm, lamp, [0,0,0.575], 0.739, 0.029);
  plate(arm, red, 0, 1.41, 0, 0.654, 1.92, 0.592, 0.38);
  plate(arm, brass, 0, 2.249, 0, 0.543, 0.543, 0.794, 0.08, [0,0,P/4]);
}

function anomaly(p) {
  // A torn field hangs between two banks of stripped gate segments.
  // Nested ribbons of hot debris rotate inside a colder ring of slag.
  for (const s of sides) {
    const broken = group(p, [0,0,-0.7], [0.28, -0.14, (s < 0 ? 0 : P) + 0.41]);
    for (let i = 0; i < 6; i++) {
      const q = group(broken, [0,0,0.356*sin(i)], [0,0,(i-2.5)*0.296]);
      const shift = i === 5 ? 0.209 : 0;
      arch(q, dark, 4.193 + shift, 5.276, 0, 1.112, 0.148);
      arch(q, i % 2 ? red : iron, 4.395, 5.477 - shift, 0, 1.243, 0.127);
      plate(q, steel, 0, 4.489, 0.64, 0.813, 0.431, 0.14);
      lights(q, 0, 4.486, 0.721, 0.671, 4, 0.078, i % 2 ? lamp : signal);
      if (i % 2) tally(q, 0, 5.035, 0.639, 0.459);
      if (p.far) continue;
      for (const side of sides) {
        slab(q, copper, side * 0.492, 4.813, 0.634, 0.073, 1.076, 0.084);
        beam(q, black, [side*0.317,4.271,0.45],[side*0.566,3.614+shift,0.71],0.09);
      }
    }
  }
  const outer = pivot(p, 'Fault'), inner = pivot(p, 'Slag'), core = pivot(p, 'Heart');
  wheel(outer, 26, (q, i) => {
    const r = 3.521 + sin(i * 7.441) * 0.35;
    const b = group(q, [0,r,0.7*cos(i)], [i*0.71,i*0.45,0.34]);
    plate(b, [iron,red,dark,copper][i%4], 0,0,0, 0.667, 0.564+0.21*sin(i), 0.321, 0.31);
    slab(b, signal, 0, -0.138, 0, 0.327, 0.128, 0.351);
    if (!p.far) slab(b, black, 0.19, 0, 0, 0.057, 0.774, 0.402);
  });
  wheel(inner, 29, (q, i) => {
    const k = 0.327 + 0.196 * sin(i);
    rubble(q, 0, 2.38 + 0.4 * sin(i), 0.72 * cos(i), k, k * 1.126, 0.28, i);
    slab(q, lamp, 0, 2.28 + 0.4 * sin(i), 0.72 * cos(i), 0.083, 0.483, 0.223);
  });
  mesh(core, new T.IcosahedronGeometry(0.71, 1), hot);
  wheel(core, 16, (q, i) => {
    cyl(q, i%2 ? signal : lamp, [0,0.761,0], 0.218, 1.15 + sin(i)*0.681, 'y', 4, 0);
  });
  const rift = pivot(p, 'Rift');
  for (let i = 0; i < 4; i++) {
    const b = group(rift, null, [0.19 * sin(i * 2.5), 0.3 * cos(i * 3.4), H * i]);
    haze(b, [[0,LEDGER.hot,0.7],[0.89,LEDGER.amber,0.36],[1.58,LEDGER.red,0.762],
      [2.398,LEDGER.red,0.126],[2.93,LEDGER.amber,0.247],[3.79,LEDGER.red,0]], 0.063, 0.21);
    const path = [];
    for (let k = 0; k <= 18; k++) {
      const r = 0.528 + 0.155*k, a = 0.193 * k;
      path.push([cos(a)*r, sin(a)*r, 0.31 + 0.123 * sin(k)]);
    }
    pipe(b, basic(LEDGER.hot, 0.145), path, 0.031);
  }
}
