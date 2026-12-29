// -Z is the prow. Each branch of the shell has its own curved spine.
// A station gives z, half beam, half height, vertical and lateral offsets.
import * as T from 'three';
import { GILDED as g } from '../../../../src/systems/gilded-paint.js';

const glaze = (color, metalness = .25, roughness = .3) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const light = (color, emissiveIntensity, name = 'lamp') =>
  new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, name });
export const c = {
  black: glaze(g.black, .2, .5), ceramic: glaze(g.ceramic), slate: glaze(g.slate),
  ink: glaze(0x222934), ivory: glaze(g.ivory), pearl: glaze(g.pearl),
  gold: glaze(g.gold, .58, .26), bronze: glaze(g.bronze, .5, .36),
  teal: glaze(g.teal), glass: new T.MeshPhysicalMaterial({
    color: 0x63ded7, metalness: .24, roughness: .09, transparent: true, opacity: .35,
  }),
  lamp: light(g.turquoise, 1.65), ice: light(g.ice, 2.2),
  dim: light(0x2aa5ae, .88), warm: light(0xffd28b, 1.45), engine: light(g.ice, 4, 'engine'),
};
export const sides = [-1, 1];
export const group = () => new T.Group();
const mix = T.MathUtils.lerp;
const rad = Math.PI / 180;

export function add(root, material, geometry, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  root.add(m);
  return m;
}

// A complete surface and its turned-in edges use a single draw selection.
// At distance, resample the same surface instead of simplifying across seams.
function surface(root, m, sample, cols, rows, skirt, keep, uvScale) {
  function grid(lod) {
    const factor = [1, .65, .35, .2][lod];
    const w = Math.max(1, Math.round(cols * factor));
    const h = Math.max(1, Math.round(rows * factor));
    const positions = [], uv = [], index = [];
    function point(i, j, inner) {
      const u = i / w, v = j / h;
      positions.push(...sample(u, v, inner));
      uv.push(.5 + (u - .5) * uvScale, .5 + (v - .5) * uvScale);
    }
    function quad(a, b, c, d) {
      index.push(a, b, c, a, c, d);
    }
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        point(i, j, false);
        const k = j * (w + 1) + i;
        if (i < w && j < h) quad(k, k + w + 1, k + w + 2, k + 1);
      }
    }
    // Duplicating the rim keeps the edge crisp and the leaf itself smooth.
    if (skirt) {
      const loop = [];
      for (let i = 0; i < w; i++) loop.push([i, 0]);
      for (let j = 0; j < h; j++) loop.push([w, j]);
      for (let i = w; i > 0; i--) loop.push([i, h]);
      for (let j = h; j > 0; j--) loop.push([0, j]);
      for (let k = 0; k < loop.length; k++) {
        const p = positions.length / 3;
        const a = loop[k], b = loop[(k + 1) % loop.length];
        point(...a, false);
        point(...b, false);
        point(...b, true);
        point(...a, true);
        quad(p, p + 1, p + 2, p + 3);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  }
  const geo = grid(0);
  geo.userData.retessellate = lod => lod ? grid(lod) : geo;
  const mesh = add(root, m, geo);
  mesh.userData.structural = keep;
  return mesh;
}

export function shell(root, rows, { material = c.black, power = .8, detail = 24, keep = true } = {}) {
  const first = rows[0][0], last = rows.at(-1)[0];
  const curve = new T.CatmullRomCurve3(rows.map(([z, w, h, y = 0]) => new T.Vector3(w, h, y)), false, 'catmullrom', .36);
  const path = new T.CatmullRomCurve3(rows.map((row) => new T.Vector3(row[4] ?? 0, 0, 0)), false, 'catmullrom', .36);
  const bend = a => Math.sign(a) * Math.abs(a) ** power;
  function point(z, angle, lift = 0, axis = false) {
    let i = 1;
    while (i < rows.length - 1 && rows[i][0] < z) i++;
    const u = (i - 1 + (z - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0])) / (rows.length - 1);
    const { x: w, y: h, z: y } = curve.getPoint(u);
    const x = path.getPoint(u).x;
    if (axis) return [x, y, z];
    return [
      x + Math.max(.001, w + lift) * bend(Math.sin(angle * rad)),
      y + Math.max(.001, h + lift) * bend(Math.cos(angle * rad)),
      z,
    ];
  }
  surface(root, material, (u, v, axis) => point(mix(first, last, v), u * 360, 0, axis),
    detail, rows.length * 3, true, keep, 1);

  // A draped plate can sweep back at the shoulder. The adjoining trim uses
  // exactly the same projection, including around the underside of a lobe.
  function leaf(mat, start, end, a, b, lift, {
    sweep = 0, keep = false, cols = Math.max(2, Math.ceil(Math.abs(b - a) / 9)),
    rows = Math.max(2, Math.ceil((end - start) * 3)), crown = 0, uv = .65,
  } = {}) {
    return surface(root, mat, (u, v, inner) => {
      const arc = mix(a, b, u);
      const z = mix(start, end, v) + sweep * Math.sin(Math.PI * u);
      const depth = inner ? -.035 : lift + crown * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      return point(z, arc, depth);
    }, cols, rows, true, keep, uv);
  }
  return { root, first, last, point, leaf };
}

// A gold lip exposes the sweep of each scale. Two small catches span
// the trailing seam, riding the curve instead of a flat tangent plane.
export function mantle(body, cuts, { top = 6, shoulder = 72, lift = .105, sweep = .32, trim = c.gold } = {}) {
  for (let i = 1; i < cuts.length; i++) {
    const start = cuts[i - 1], end = cuts[i];
    for (const s of sides) {
      const a = s * top, b = s * shoulder;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const style = { sweep, cols: 9 };
      body.leaf(i % 2 ? c.ceramic : c.ink, start, end - .045, lo, hi, lift,
        { ...style, keep: true, crown: .036 });
      body.leaf(trim, end - .075, end - .03, lo, hi, lift + .018, { ...style, rows: 1, uv: .08 });
      for (const t of [.56, .67]) {
        const arc = mix(top, shoulder, t);
        const z = end + sweep * Math.sin(Math.PI * t);
        const lug = (m, d, w, h) => {
          const a = s * arc;
          const plate = body.leaf(m, z - d, z + d * .34, a - w, a + w, lift + h,
            { cols: 2, rows: 1, uv: .04 });
          plate.userData.closeOnly = true;
        };
        lug(c.slate, .124, 2.6, .031);
        lug(c.gold, .093, 1.47, .046);
      }
      body.leaf(c.bronze, start + .042, end - .04, s * shoulder - 1, s * shoulder + 1, lift + .012, { uv: .08 });
    }
  }
}

// A single ivory swoop, flared at the nose and folded around the chine.
// Width here is measured in degrees from the crown of the shell.
export function crest(body, start, end, width, lift = .18, lower = false) {
  const centre = lower ? 180 : 0;
  function strip(mat, a, b, height, cols, keep) {
    surface(body.root, mat, (u, v, inner) => {
      const z = mix(start, end, v);
      const angle = centre + width(v) * mix(a, b, u);
      return body.point(z, angle, inner ? -.025 : height);
    }, cols, Math.ceil((end - start) * 5), true, keep, cols > 2 ? .9 : .06);
  }
  // Clear the adjacent crowns even where the wide forehead draws in
  // sharply under the canopy. The belly inlay sits flush with its fairing.
  const height = lower ? lift : lift + .052;
  strip(c.ivory, -1, 1, height, lower ? 12 : 18, true);
  for (const s of sides) strip(c.gold, s - .06, s + .06, height + .022, 2, true);

  // Inlaid seal at the bow. The linked lozenges also mark the keel at
  // close range, where the ventral approach would otherwise go unmarked.
  function lozenge(mat, from, to, span, relief) {
    const part = surface(body.root, mat, (u, v, inner) => {
      const a = centre + span * (2 * u - 1) * (.045 + 1 - Math.abs(2 * v - 1));
      return body.point(start + mix(from, to, v), a, inner ? -.012 : height + relief);
    }, 4, 8, true, false, .07);
    part.userData.closeOnly = true;
  }
  lozenge(c.bronze, .11, .88, 7.8, .014);
  lozenge(c.gold, .16, .82, 6.3, .026);
  lozenge(c.ink, .24, .74, 4.9, .038);
  lozenge(c.teal, .32, .63, 3.2, .048);

  if (lower) {
    // Recessed service hatches break up the broad, pale strip visible on
    // approach from below. Their catches follow the narrowing aft spine.
    for (const z of [-.67, .34, 1.35]) {
      const half = .59 * width((z + .38 - start) / (end - start));
      function inset(mat, offset, size, angle, relief) {
        const part = body.leaf(mat, z + offset, z + offset + size,
          180 - angle, 180 + angle, height + relief, { rows: 4, cols: 5, sweep: .072, uv: .2 });
        part.userData.closeOnly = true;
      }
      inset(c.gold, 0, .78, half, .021);
      inset(c.black, .046, .68, .88 * half, .037);
      inset(c.slate, .084, .49, .72 * half, .052);
      inset(c.gold, .594, .06, .32 * half, .056);
    }
  }
}
