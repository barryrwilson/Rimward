import * as T from 'three';
import { group, box, cyl, mesh, ball } from '../../sculpt-primitives.js';
import { ASSEMBLY } from '../../../../src/systems/assembly-paint.js';

const metal = (color, metalness = .33, roughness = .45) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const lamp = (color, emissiveIntensity, name = 'signal') =>
  new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, name });
export const m = {
  ...Object.fromEntries(Object.entries(ASSEMBLY).map(([k, v]) => [k, metal(v)])),
  alloy: metal(0x8292a1, .65, .29),
  gold: metal(0xdba360, .54, .32),
  glass: new T.MeshStandardMaterial({ color: ASSEMBLY.teal, transparent: true, roughness: .12 }),
  depth: lamp(0x00454c, .53), pupil: lamp(ASSEMBLY.lens, .74),
  glow: lamp(ASSEMBLY.teal, .83), dot: lamp(ASSEMBLY.ice, 1.67),
  drive: lamp(ASSEMBLY.ice, 2.85, 'engine'),
};
export const tau = 2 * Math.PI;
export const keep = mesh => {
  mesh.userData.structural = true;
  return mesh;
};
export function detail(parent) {
  const o = group(parent);
  o.userData.closeOnly = true;
  return o;
}
export const block = (p, mat, x, y, z, w, h, d) => box(p, mat, [x, y, z], [w, h, d], 0);
export const axle = (p, mat, z, r, d, n = 12) => cyl(p, mat, [0, 0, z], r, d, 'z', n);
export const around = (p, angle, z = 0) => group(p, [0, 0, z], [0, 0, angle]);


// A cut profile revolved around +Z. Use a closed cross-section even on the
// segmented reflector, so front, back and rim have independent highlights.
export function shell(p, mat, profile, segments = 32, angle = 0, span = tau) {
  function make(lod) {
    const n = Math.max(2, Math.ceil(Math.max(8, segments >> lod) * span / tau));
    const points = profile.map(([z, r]) => new T.Vector2(r, z));
    const geo = new T.LatheGeometry(points, n, angle + Math.PI / 2, span);
    geo.rotateX(Math.PI / 2);
    return geo;
  }
  const geo = make(0);
  geo.userData.retessellate = make;
  return mesh(p, geo, mat);
}
export function band(p, mat, z, r, d, thickness = .08, n = 24) {
  const a = z - d * .5, b = z + d * .5;
  return shell(p, mat, [[a, r - thickness], [a, r], [b, r], [b, r - thickness]], n);
}

// The repeated instrument is a baffled telescope. Layer a smoked convex
// cover over a dark pupil, two illuminated apertures and a white glint.
export function optic(parent, radius, main = false) {
  const p = group(parent);
  p.scale.setScalar(radius);
  keep(axle(p, m.ink, .015, 1, .34, 24));
  // Run the recess all the way into the spine. At a distance the can
  // becomes a four-sided proxy and the outer enamel plates drop away.
  if (!main) keep(block(p, m.ink, 0, 0, 1.34, .86, .86, 2.77));
  const frame = main ? p : detail(p);
  band(frame, m.alloy, -.11, 1.035, .14, .16);
  band(frame, m.carbon, -.22, .96, .18, .19);
  band(frame, m.gold, -.25, .83, .06);
  axle(p, m.depth, -.19, .8, .13);
  axle(p, m.pupil, -.26, .68, .07);
  axle(p, m.glow, -.303, .48, .044);
  if (main) {
    band(p, m.glow, -.259, .754, .045, .046, 36);
    axle(p, m.depth, -.334, .32, .04);
    axle(p, m.ink, -.358, .23, .03);
    ball(p, m.dot, [.3, .31, -.34], [.134, .134, .09]);
    ball(p, m.dot, [.49, .12, -.304], [.05, .05, .065]);
    const cover = shell(p, m.glass, [[-.46, 0], [-.43, .38], [-.36, .65], [-.24, .81]], 48);
    keep(cover);
    for (let i = 0; i < 24; i++) {
      const mount = around(detail(p), i * tau / 24);
      block(mount, i % 6 ? m.alloy : m.chalk, .901, 0, -.301, .113, .044, .06);
    }
  }
}

// Copied enamel facets on a charcoal prism. The orange patch, registration
// marks and instrument recess advance one joint per generation.
export function can(parent, z, r, d, index, { n = 10, head = false, armour = false } = {}) {
  const p = group(parent, [0, 0, z]);
  const near = detail(p);
  const half = Math.PI / n, w = r * Math.sin(half) * 1.96;
  const skin = Math.cos(half) * r;
  keep(axle(p, m.carbon, 0, .99 * r, d, n)).rotation.z = half - Math.PI / 2;
  band(p, m.alloy, -.398 * d, 1.023 * r, .059 * d, r * .16, n);
  band(p, m.steel, .424 * d, 1.015 * r, .091 * d, r * .16, n);
  for (let i = 0; i < n; i++) {
    const angle = (i + index * .5) * tau / n;
    const f = around(p, angle);
    const close = around(near, angle);
    const repair = i === (index * 2 + 1) % n;
    const plate = repair ? m.orange : (i + index) % 4 === 0 ? m.ivory : m.chalk;
    const h = r * (armour ? .205 : .125);
    const top = skin + .5 * h;
    block(f, plate, skin, 0, 0, h, w, .76 * d);
    block(close, repair ? m.rust : m.sand, top - .007 * r, 0, .305 * d, .041 * r, w * .96, d * .074);
    for (const side of [-1, 1]) {
      block(close, m.silver, top - .014 * r, side * .38 * w, -.27 * d, .044 * r, .08 * w, .062 * d);
    }
    if (i % 3 === 0) {
      block(f, m.ink, top - .028 * r, 0, .18 * d, .09 * r, .74 * w, .127 * d);
      for (let j = 0; j < 8; j++) {
        block(close, m.ivory, top + .01 * r, (j - 3.5) * .082 * w, .18 * d,
          .022 * r, .038 * w, (j + index) % 3 ? .072 * d : .039 * d);
      }
    } else if (armour || i % 3 === 1) {
      block(close, repair ? m.rust : m.steel, top - .012 * r, 0, -.06 * d, .062 * r, w * .71, d * .28);
      for (let j = -1; j <= 1; j++) {
        block(close, plate, top + .014 * r, 0, (-.06 + j * .086) * d, .042 * r, w * .76, d * .05);
      }
    }
    if (i === 0 || (head && i === n / 2)) {
      optic(group(f, [top, 0, -.114 * d], [0, -Math.PI / 2, 0]), Math.min(w * .43, d * .245));
    }
  }
  return p;
}

// One mast is shorter than its predecessor. The long member continues
// through its tip ferrule so the forward extent survives coarse LODs.
export function mast(parent, angle, radius, length) {
  const p = around(parent, angle);
  const foot = group(p, [radius, 0, 0]);
  const w = .065 * radius;
  keep(axle(foot, m.silver, -.45 * length, w, 1.1 * length, 8));
  axle(foot, m.steel, -.1 * length, 2.1 * w, .31 * length, 10);
  axle(foot, m.orange, -.27 * length, 1.64 * w, .08 * length, 8);
  axle(foot, m.carbon, -.84 * length, 1.72 * w, .19 * length, 8);
  axle(foot, m.glow, -.955 * length, 1.57 * w, .09 * length, 8);
  for (const i of [4, 5, 6]) axle(detail(foot), m.ink, -i * .102 * length, 1.53 * w, .024 * length, 8);
}
