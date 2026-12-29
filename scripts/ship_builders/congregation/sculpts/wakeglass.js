import * as T from 'three';
import { c, sides, rad, polar, frame, box, beam, surface, turn, rim, drum } from './metal.js';

// Each row is half a pane out of phase with its neighbours. Fit the glazing
// and the diagonals to exactly the same points, like a leaded lantern.
export function nave(root, z, length, radius, panes = 12, blunt = false) {
  const g = frame(root, 0, 0, z);
  const profile = blunt
    ? [[0,.135], [.085,.54], [.28,.812], [.55,.96], [1,1]]
    : [[0,.082], [.18,.458], [.433,.78], [.71,.95], [1,1]];
  const rings = profile.map(([t, r], j) =>
    Array.from({ length: panes }, (_, i) =>
      polar(radius * r, (i + (j % 2) * .5) * 360 / panes, length * t)));
  for (let j = 1; j < rings.length; j++) {
    const a = rings[j - 1], b = rings[j];
    const row = frame(g);
    row.userData.closeOnly = true;
    for (let i = 0; i < panes; i++) {
      const next = (i + 1) % panes;
      const u = j % 2 ? next : i;
      const v = j % 2 ? i : next;
      surface(g, (i + j) % 3 ? c.glass : c.crystal, (_, vertex, quad) => {
        const p = [vertex(a[i], 0, 0), vertex(a[next], 1, 0), vertex(b[next], 1, 1), vertex(b[i], 0, 1)];
        if (j % 2) p.push(p.shift());
        quad(...p);
      }, true);
      beam(row, c.steel, a[i], a[next], radius * .022);
      beam(row, c.trim, a[u], b[v], radius * .017);
      beam(row, c.silver, a[i], b[i], radius * .018);
      if (i % (panes / 4) === 0) {
        const [t0, r0] = profile[j - 1], [t1, r1] = profile[j];
        const angle = i * 360 / panes;
        beam(g, i % (panes / 2) ? c.silver : c.steel,
          polar(r0 * radius, angle, t0 * length), polar(r1 * radius, angle, t1 * length),
          radius * (i % (panes / 2) ? .046 : .092), true);
      }
    }
  }
  // The observer's lamp, a stepped aisle and lit internal galleries remain
  // visible through the panes. Keep a gap between the two nested surfaces.
  turn(g, c.veil, profile.map(([t, r]) => [length * (.1 + t * .91), radius * r * .78]), true, 16);
  for (const [t, r] of profile.slice(1, -1)) {
    rim(g, c.amber, length * (.1 + .91 * t), r * radius * .818, .025 * length, .165 * radius, false, 16);
  }
  for (let i = 0; i < 8; i++) {
    const f = frame(g);
    f.rotation.z = i * Math.PI / 4;
    for (let j = 1; j < profile.length; j++) {
      const pt = ([t, r]) => polar(radius * r * .804, 0, length * (.1 + .91 * t));
      beam(f, i % 2 ? c.amethyst : c.amber, pt(profile[j - 1]), pt(profile[j]), radius * .064);
    }
  }
  drum(g, c.trim, -.035 * length, .2 * length, .14 * radius, true, 12);
  drum(g, c.candle, -.069 * length, -.023 * length, .084 * radius, true, 12);
  rim(g, c.silver, length, radius * 1.048, length * .09, .18 * radius, true);
  rim(g, c.trim, length * .932, radius * 1.004, length * .043, .096 * radius);
}

// The hinge points out on the radius, the fan opens across it. The facets
// bow aft under tension. Taper the trailing edge like a folded hand fan.
export function sail(root, angle, z, hub, span, width, sweep, rake = .18) {
  const f = frame(root, 0, 0, z);
  f.rotation.z = angle * rad;
  const at = (u, t) => {
    const signed = Math.sign(rake) * u;
    const height = span * (1 - .25 * Math.abs(signed - .18) + .095 * signed);
    const x = width * (.5 * u * (.19 + .81 * t) + rake * t);
    const fold = Math.cos(4 * Math.PI * u) * width * .021;
    return new T.Vector3(x, hub + t * height,
      sweep * (t * .78 + t * t * .22) + fold + Math.sign(rake) * x * .19 + width * (1 - u*u) * t * .09);
  };
  const mast = at(0, 0);
  beam(f, c.steel, polar(hub * .65, 90, 0), mast, width * .159, true);
  box(f, c.ink, 0, hub, 0, width * .29, span * .12, width * .18);
  box(f, c.trim, 0, hub + .038 * span, 0, width * .306, span * .033, width * .19);
  const folds = 8;
  for (let i = 0; i < folds; i++) {
    const u = (i / folds) * 2 - 1;
    const material = [c.foil, c.veil, c.satin, c.foil][i % 4];
    // Two skins share the ridge line, with normals split at each fold.
    surface(f, material, (lod, vertex, quad) => {
      const rows = [6, 4, 2, 1][lod];
      for (const face of sides) {
        let prev;
        for (let j = 0; j <= rows; j++) {
          const v = j / rows;
          const points = [u, u + 2 / folds].map((s, k) => {
            const p = at(s, v);
            p.z += face * .006;
            return vertex(p, (i + k) * .06, v * .79);
          });
          if (j > 0) {
            if (face > 0) quad(prev[0], prev[1], points[1], points[0]);
            else quad(prev[1], prev[0], points[0], points[1]);
          }
          prev = points;
        }
      }
    }, true);
    const rigging = frame(f);
    rigging.userData.closeOnly = true;
    for (const t of [.31, .64, .88]) beam(rigging, c.silver, at(u,t), at(u + .25,t), width * .012);
    for (let j = 0; j < 6; j++) {
      const a = at(u, j / 6), b = at(u + .25, (j + 1) / 6);
      beam(rigging, c.veil, a, b, width * .011);
    }
    beam(f, c.trim, at(u, 1), at(u + .25, 1), width * .025);
    if (i % 2 === 0) {
      for (let j = 0; j < 3; j++) {
        beam(f, i === 0 ? c.trim : c.silver, at(u, j/3), at(u, (j+1)/3), width * .023);
      }
    }
  }
  for (const u of [-1, 1]) {
    beam(f, c.steel, mast, at(u, .32), width * .051);
    beam(f, c.silver, at(u, .32), at(u, 1), width * .036);
    beam(f, c.candle, at(u, .95), at(u, 1), width * .039);
  }
}
