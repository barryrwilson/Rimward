import * as T from 'three';
import { LEDGER } from '../../../../src/systems/redledger-paint.js';
import { beam, box, cyl, group, mark, mesh, pipe, ring } from '../../sculpt-primitives.js';

export { beam, box, cyl, group, mark, mesh, pipe, ring };
export const sides = [-1, 1];
export const suffix = s => s < 0 ? '_L' : '_R';
export const turn = Math.PI / 2;
export const hull = () => new T.Group();

const alloy = (color, metalness = 0.59, roughness = 0.51) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const lamp = (color, emissiveIntensity) => new T.MeshStandardMaterial({
  color, emissive: color, emissiveIntensity, metalness: 0.1, roughness: 0.28,
});
export const m = {
  iron: alloy(0x39383b),
  dark: alloy(LEDGER.dark, 0.38),
  plate: alloy(0x49484d),
  steel: alloy(0x666269, 0.58, 0.33),
  edge: alloy(0xaaa6a0, 0.63, 0.3),
  black: alloy(0x181822, 0.32, 0.6),
  red: alloy(0x932520, 0.39),
  oxide: alloy(LEDGER.oxide, 0.3),
  copper: alloy(LEDGER.copper, 0.66, 0.4),
  brass: alloy(LEDGER.brass, 0.54, 0.38),
  bone: alloy(LEDGER.bone, 0.3),
  green: alloy(0x5d857d, 0.41),
  blue: alloy(0x546786, 0.36),
  amber: lamp(LEDGER.amber, 1.82),
  hot: lamp(LEDGER.hot, 2.24),
  ruby: lamp(0xff3821, 2.1),
  engine: lamp(0xffb260, 2.75),
  glass: new T.MeshStandardMaterial({ color: 0xd9a75b, transparent: true, opacity: 0.38 }),
};
m.engine.name = 'engine';

export function joint(p, name, pos) {
  const g = group(p, pos);
  g.userData.joint = { name };
  return g;
}
export function keep(o) {
  o.userData.structural = true;
  return o;
}
export function near(o) {
  o.userData.closeOnly = true;
  return o;
}

// Longitudinal stations, from the nose aft. The shoulders stop well above
// the keel, leaving a bevel for the work lights below the armoured belt.
function section([z, w, top, base, x = 0]) {
  const h = top - base;
  return [
    [-0.61, top], [0.61, top], [1, top - h * 0.24], [1, base + h * 0.34],
    [0.56, base], [-0.56, base], [-1, base + h * 0.34], [-1, top - h * 0.24],
  ].map(([dx, y]) => new T.Vector3(x + w * dx, y, z));
}

// Facets get independent normals and the whole worn-edge UV tile. Faces
// are listed in winding order, with caps triangulated as a fan.
function solid(p, material, faces) {
  const geometry = new T.BufferGeometry();
  const xyz = [], uv = [], indices = [];
  for (const face of faces) {
    const start = xyz.length / 3;
    for (let i = 0; i < face.length; i++) {
      xyz.push(...face[i].toArray());
      if (face.length === 4) uv.push(+(i === 1 || i === 2), +(i >= 2));
      else uv.push(0.5 + 0.5 * Math.cos(i * Math.PI / 4), 0.5 + 0.5 * Math.sin(i * Math.PI / 4));
      if (i > 1) indices.push(start, start + i - 1, start + i);
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return mesh(p, geometry, material);
}
function walls(a, b) {
  return a.map((v, i) => {
    const next = (i + 1) % a.length;
    return [v, b[i], b[next], a[next]];
  });
}
export function block(p, material, stations) {
  const frames = stations.map(section);
  const faces = [frames[0], frames.at(-1).slice().reverse()];
  for (let i = 1; i < frames.length; i++) faces.push(...walls(frames[i - 1], frames[i]));
  return solid(p, material, faces);
}

// Fit a raised slab to a subrectangle of a sloping hull face. Embed its
// back edge in the pressure hull so lost plates reveal a second dark skin.
function panel(p, material, [a, b, c, d], u, v, u2, v2, lift) {
  const at = (x, y) => a.clone().lerp(b, x).lerp(d.clone().lerp(c, x), y);
  const front = [at(u, v), at(u2, v), at(u2, v2), at(u, v2)];
  const normal = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
  const back = front.map(pt => pt.clone().addScaledVector(normal, -0.013));
  for (const pt of front) pt.addScaledVector(normal, lift);
  return solid(p, material, [front, ...walls(front, back), back.reverse()]);
}

// Recesses, reinforcing splints and work lamps on selected armour plates.
// Place each relative to the actual facet rather than an axis-aligned guess.
function fittings(p, face, u, v, u2, v2, h, key, red, closeOnly) {
  const add = (material, a, b, c, d, offset) => {
    panel(p, material, face, u + (u2 - u) * a, v + (v2 - v) * b,
      u + (u2 - u) * c, v + (v2 - v) * d, h + offset).userData.closeOnly = closeOnly;
  };
  if (red) {
    for (const x of [0.086, 0.792]) {
      add(m.dark, x, 0.76, x + 0.126, 0.88, 0.009);
      add(m.steel, x + 0.02, 0.777, x + 0.098, 0.85, 0.018);
    }
  } else if (key % 7 < 2) {
    add(m.black, 0.087, 0.2, 0.83, 0.58, 0.006);
    add(m.steel, 0.078, 0.16, 0.839, 0.221, 0.026);
    for (let i = 0; i < 6; i++) {
      const x = 0.133 + i * 0.115;
      add(key % 3 === 1 && i % 3 !== 0 ? m.amber : m.plate, x, 0.25, x + 0.062, 0.55, 0.019);
    }
  } else if (key % 7 === 2) {
    add(m.dark, 0.44, 0.02, 0.985, 0.92, 0.003);
    add(key % 3 ? m.iron : m.oxide, 0.468, 0.03, 0.965, 0.89, 0.016);
    add(m.copper, 0.6, 0.22, 0.674, 0.63, 0.02);
    add(m.copper, 0.74, 0.22, 0.814, 0.63, 0.02);
  } else if (key % 7 === 4) {
    add(m.dark, 0.17, 0.06, 0.286, 0.94, 0.003);
    for (const y of [0.11, 0.37, 0.65]) add(m.steel, 0.099, y, 0.38, y + 0.155, 0.02);
  }
}

const patchwork = [m.plate, m.iron, m.steel, m.plate, m.iron, m.plate, m.iron, m.plate, m.steel];
export function plated(p, stations, { bands = [], course = 0.67, lift = 0.044, pitch = 0.16, retainFittings = false } = {}) {
  keep(block(p, m.dark, stations));
  const frames = stations.map(section);
  for (let i = 0; i < frames.length - 1; i++) {
    const length = stations[i + 1][0] - stations[i][0];
    const red = bands.includes(i);
    const faces = walls(frames[i], frames[i + 1]);
    faces.forEach((face, j) => {
      const [a, b, , d] = face;
      const width = a.distanceTo(d);
      const side = j === 2 || j === 6;
      const belly = j === 3 || j === 5;
      const cols = red ? 1 : Math.max(1, Math.round(length / course + (j % 2) * 0.38));
      const rows = Math.max(1, Math.round(width / course + (side ? 0.5 : 0)));
      for (let row = 0; row < rows; row++) {
        const gap = Math.min(0.05, 0.006 / width);
        const v = row / rows + gap, v2 = (row + 1) / rows - gap;
        for (let col = 0; col < cols; col++) {
          const u = col / cols + 0.008 / length, u2 = (col + 1) / cols - 0.008 / length;
          const key = i * 7 + j * 11 + row * 5 + col;
          const material = red ? (row % 2 ? m.oxide : m.red) : patchwork[key % patchwork.length];
          const h = lift * (1 + 0.12 * (key % 3));
          panel(p, material, face, u, v, u2, v2, h);
          if (!belly && j !== 4 && width / rows > 0.198 && length / cols > 0.237) {
            fittings(p, face, u, v, u2, v2, h, key, red, !retainFittings);
          }
          if (red && j !== 4) {
            for (const x of [0.34, 0.49, 0.64]) {
              panel(p, m.brass, face, x, v, x + 0.065, v2, h + 0.008);
            }
          }
        }
      }
      // Interrupted ribbons of sodium windows inside a recessed service strip.
      if (belly && !red && length > pitch * 3) {
        const v = j === 3 ? 0.32 : 0.68;
        panel(p, m.black, face, 0.06, v - 0.13, 0.94, v + 0.13, lift * 1.35);
        const count = Math.floor(length * 0.85 / pitch);
        const dy = Math.min(0.068, pitch * 0.168 / width);
        for (let n = 0; n < count; n++) {
          if ((n + i) % 5 === 3) continue;
          const u = 0.09 + 0.82 * n / count;
          panel(p, n % 5 === 1 ? m.hot : m.amber, face, u, v - dy, u + 0.61 / count, v + dy, lift * 1.48);
        }
      }
    });
  }
}

// Stepped front glazing, roll cage and projected visor. The panes sit over
// an opaque interior, preventing a see-through cockpit from behind.
export function bridge(parent, pos, scale, count = 5) {
  const p = group(parent, pos);
  p.scale.setScalar(scale);
  block(p, m.iron, [[-0.76, 0.46, 0.08, -0.27], [-0.22, 0.79, 0.23, -0.3], [0.67, 0.64, 0.26, -0.32]]);
  block(p, m.black, [[-0.57, 0.55, 0.2, 0.02], [-0.18, 0.66, 0.5, 0.03], [0.54, 0.52, 0.51, 0.09]]);
  const glass = group(p, [0, 0.305, -0.447], [-0.85, 0, 0]);
  box(glass, m.black, [0, 0, 0], [1.08, 0.41, 0.085], 0);
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count - 0.5) * 1.01;
    box(glass, i % 3 ? m.amber : m.hot, [x, -0.04, -0.05], [0.8 / count, 0.095, 0.022], 0);
    box(glass, m.glass, [x, 0, -0.063], [0.95 / count, 0.31, 0.025], 0);
  }
  block(p, m.plate, [[-0.41, 0.57, 0.5, 0.46], [-0.15, 0.67, 0.62, 0.46], [0.58, 0.55, 0.58, 0.4]]);
  for (const s of sides) {
    box(p, m.red, [s * 0.54, 0.39, 0.14], [0.16, 0.26, 0.64], 0.03);
    box(p, m.amber, [s * 0.632, 0.33, -0.16], [0.08, 0.063, 0.25], 0);
    cyl(p, m.copper, [s * 0.56, 0.26, 0.35], 0.086, 0.55, 'y', 8);
  }
  return p;
}

// A nozzle faces +Z. Only its luminous disk is tagged as the drive socket.
export function drive(parent, pos, r, casing = m.plate) {
  const p = group(parent, pos);
  p.scale.setScalar(r);
  keep(cyl(p, m.dark, [0, 0, -1.31], 0.9, 2.4, 'z', 12, 1.13));
  cyl(p, casing, [0, 0, -1.72], 1.16, 1.22, 'z', 12, 1.24);
  cyl(p, m.copper, [0, 0, -0.92], 1.07, 0.22, 'z', 12);
  cyl(p, m.steel, [0, 0, -0.45], 1.14, 0.47, 'z', 12);
  cyl(p, m.black, [0, 0, -0.17], 0.94, 0.18, 'z', 12);
  ring(p, m.brass, [0, 0, -0.115], 0.83, 0.08);
  cyl(p, m.engine, [0, 0, -0.043], 0.69, 0.086, 'z', 12);
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * Math.PI / 6;
    near(box(p, i % 3 ? m.iron : m.steel, [1.105 * Math.cos(a), 1.105 * Math.sin(a), -0.59],
      [0.17, 0.28, 0.91], 0, [0, 0, a]));
  }
  return p;
}

export function hub(p, pos, r, face = 'x') {
  const g = group(p, pos, face === 'y' ? [-turn, 0, 0] : face === 'x' ? [0, turn, 0] : [0, Math.PI, 0]);
  g.scale.setScalar(r);
  cyl(g, m.black, [0, 0, 0], 1, 0.56, 'z', 12);
  cyl(g, m.steel, [0, 0, 0.3], 0.89, 0.1, 'z', 12);
  cyl(g, m.dark, [0, 0, 0.36], 0.71, 0.24, 'z', 12);
  ring(g, m.copper, [0, 0, 0.44], 0.61, 0.068);
  cyl(g, m.iron, [0, 0, 0.48], 0.38, 0.14, 'z', 8);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    near(box(g, i % 2 ? m.brass : m.plate, [0.826 * Math.cos(a), 0.826 * Math.sin(a), 0.36],
      [0.22, 0.14, 0.09], 0, [0, 0, a]));
  }
  return g;
}

// Recovered fins, split by an unlit seam along the coolant manifold.
export function radiator(p, pos, w, length, angle) {
  const g = group(p, pos, [0, 0, angle]);
  box(g, m.steel, [0, 0, 0], [w, 0.076, length], 0);
  for (const side of sides) {
    box(g, m.black, [0, side * 0.043, 0], [w * 0.89, 0.021, length * 0.92], 0);
    for (let i = 0; i < 10; i++) {
      box(g, m.iron, [0, side * 0.054, length * (i - 4.5) * 0.09], [w * 0.9, 0.018, length * 0.044], 0);
    }
  }
  cyl(g, m.copper, [0, 0, 0], 0.078, length * 1.04, 'z', 8);
  return g;
}

export function mast(p, pos, r) {
  const g = group(p, pos);
  g.scale.setScalar(r);
  cyl(g, m.iron, [0, 0, 0], 0.172, 0.29, 'y', 8, 0.118);
  cyl(g, m.copper, [0, 0.19, 0], 0.107, 0.13, 'y', 8);
  cyl(g, m.plate, [0, 0.38, 0], 0.087, 0.33, 'y', 8, 0.056);
  cyl(g, m.edge, [0, 0.68, 0], 0.027, 0.44, 'y', 6);
  cyl(g, m.ruby, [0, 0.911, 0], 0.045, 0.064, 'y', 8);
}

// Stepped black throat, seal and alternating guide rollers. Used on the
// transfer lock and the scaled-up vault bearing on the tribute barge.
export function iris(p, pos, r) {
  const g = group(p, pos);
  g.scale.setScalar(r);
  keep(cyl(g, m.steel, [0, 0, 0], 1, 0.42, 'z', 12));
  keep(cyl(g, m.black, [0, 0, -0.21], 0.88, 0.16, 'z', 12));
  ring(g, m.copper, [0, 0, -0.288], 0.872, 0.071);
  ring(g, m.amber, [0, 0, -0.299], 0.679, 0.027);
  for (let i = 0; i < 12; i++) {
    const spoke = group(g, null, [0, 0, i * Math.PI / 6]);
    box(spoke, i % 3 ? m.iron : m.red, [0, 0.898, -0.244], [0.173, 0.192, 0.34], 0);
    box(spoke, i % 3 ? m.steel : m.hot, [0, 0.898, -0.42], [0.093, 0.115, 0.032], 0);
    box(spoke, i % 2 ? m.dark : m.iron, [0, 0.393, -0.288], [0.205, 0.423, 0.067], 0, [0, 0, 0.31]);
  }
  cyl(g, m.dark, [0, 0, -0.31], 0.259, 0.126, 'z', 8);
  return g;
}

// A plated flank lock with recessed bolts. The thin ribs cover exposed
// hinge pins rather than floating on the angled shoulder above the lock.
export function lock(p, side, pos, scale, legend) {
  const g = group(p, pos, [0, side * turn, 0]);
  g.scale.setScalar(scale);
  box(g, m.dark, [0, 0, -0.167], [1.68, 0.88, 0.583], 0.098);
  box(g, m.iron, [0, 0, 0.129], [1.636, 0.807, 0.155], 0.069);
  box(g, m.oxide, [0, 0, 0.204], [1.467, 0.689, 0.088], 0);
  box(g, m.red, [-0.117, 0, 0.247], [0.896, 0.677, 0.034], 0);
  keep(mark(g, legend, [-0.102, -0.018, 0.27], 0.656, 0.28));
  for (const s of sides) {
    box(g, m.plate, [s * 0.821, 0, 0.062], [0.155, 0.806, 0.339], 0.041);
    cyl(g, m.copper, [s * 0.733, 0, 0.182], 0.091, 0.657, 'y', 8);
    for (const y of [-0.241, 0, 0.241]) {
      box(g, m.steel, [s * 0.765, y, 0.233], [0.266, 0.09, 0.098], 0);
    }
    box(g, m.black, [0, s * 0.437, 0.033], [1.431, 0.173, 0.291], 0);
    for (let i = 0; i < 10; i++) {
      box(g, i % 4 ? m.plate : m.amber, [(i - 4.5) * 0.139, s * 0.437, 0.18],
        [0.058, 0.133, 0.048], 0, [0, 0, -0.29]);
    }
  }
}

// The three larger hulls carry a visibly separate thrust block, tied to
// the aft spine with paired feed pipes, socket frames and a radiator bank.
export function thrustBlock(p, xPitch, yPitch, r, pairs = 2) {
  const width = xPitch * (pairs - 1) * 0.5 + r * 1.34;
  const height = yPitch + r * 1.3;
  plated(p, [
    [2.46, width * 0.74, height * 0.74, -height * 0.63],
    [3.04, width, height, -height], [3.37, width, height, -height],
    [4.15, width * 0.96, height * 0.93, -height * 0.96],
  ], { bands: [1], course: 0.54, pitch: 0.147 });
  for (let j = 0; j < pairs; j++) {
    const x = xPitch * (j - (pairs - 1) / 2);
    for (const s of sides) {
      const y = s * yPitch;
      drive(p, [x, y, 4.91 - (j === 1 ? 0 : 0.15)], r, s < 0 ? m.iron : m.plate);
      cyl(p, m.dark, [x, y, 4.16], r * 1.25, 0.336, 'z', 12);
      cyl(p, m.copper, [x, y, 2.41], r * 0.79, 0.73, 'z', 12);
    }
  }
  for (const s of sides) {
    const x = width * s;
    const fins = group(p, [x, 0, 0]);
    box(fins, m.iron, [0, 0, 3.54], [0.29, 0.33, 0.96], 0.045);
    radiator(fins, [s * 0.264, 0.13, 3.61], 0.82, 1.172, 0.35 * s);
    radiator(fins, [s * 0.234, -0.142, 3.49], 0.775, 1.294, -0.38 * s);
    for (const side of sides) {
      pipe(p, m.copper, [[x * 0.57, side * height * 0.43, 1.449], [x * 0.766, side * height * 0.77, 2.1],
        [x * 0.815, side * height * 0.78, 2.806], [x * 0.832, side * height * 0.51, 3.111]], 0.067);
    }
  }
}
