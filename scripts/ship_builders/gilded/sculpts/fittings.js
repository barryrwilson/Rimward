import * as T from 'three';
import { add, c, group, shell, sides } from './enamel.js';

function axis(root, x, y, z, face = 'aft') {
  const frame = group();
  frame.position.set(x, y, z);
  if (face === 'down') frame.rotation.x = Math.PI / 2;
  if (face === 'up') frame.rotation.x = -Math.PI / 2;
  if (face === 'fore') frame.rotation.y = Math.PI;
  if (typeof face === 'number') frame.rotation.y = face * Math.PI / 2;
  root.add(frame);
  return frame;
}
export function bar(root, m, x, y, z, w, h, d) {
  return add(root, m, new T.BoxGeometry(w, h, d), x, y, z);
}
function drum(frame, m, r, back, front, keep = false) {
  const geo = new T.CylinderGeometry(r, r, front - back, 24);
  geo.axis = 'z';
  geo.rotateX(Math.PI / 2);
  const mesh = add(frame, m, geo, 0, 0, (back + front) / 2);
  mesh.userData.structural = keep;
  return mesh;
}
function band(frame, m, r, width, z) {
  return add(frame, m, new T.TorusGeometry(r, width, 6, 32), 0, 0, z);
}
function flutes(frame, m, n, r, width, height, back, front) {
  for (let i = 0; i < n; i++) {
    const angle = i * 2 * Math.PI / n;
    bar(frame, m, Math.cos(angle) * r, Math.sin(angle) * r, (back + front) / 2,
      width, height, front - back).rotation.z = angle;
  }
}

export function drive(root, x, y, z, r) {
  const base = axis(root, x, y, z);
  // The light disk stays in world scale with a local +Z normal, so the ship
  // packer can locate each individual plume without a second socket table.
  drum(base, c.ceramic, r, -2.75 * r, -.12 * r, true);
  drum(base, c.black, .85 * r, -.42 * r, .01 * r, true);
  drum(base, c.engine, .6 * r, -.065 * r, .035 * r);
  band(base, c.gold, .9 * r, .084 * r, -.14 * r);
  band(base, c.dim, .7 * r, .033 * r, .007 * r);
  band(base, c.bronze, r, .06 * r, -.98 * r);
  flutes(base, c.slate, 12, .98 * r, .12 * r, .15 * r, -.97 * r, -.18 * r);
}

// Iris ports are shut on the transfer chambers and open on the scanners.
export function iris(root, face, x, y, z, r, lit = true) {
  const port = axis(root, x, y, z, face);
  // Shed small ports as complete assemblies, so distant lights always
  // have a housing even on the final detail level of the freighter.
  port.userData.closeOnly = r < .3;
  drum(port, c.ink, r, -r, 0, r > .48);
  drum(port, c.bronze, .91 * r, -.22 * r, .08 * r);
  drum(port, c.black, .79 * r, -.1 * r, .115 * r);
  drum(port, lit ? c.lamp : c.ceramic, .48 * r, -.18 * r, .14 * r);
  band(port, c.gold, .88 * r, .09 * r, .085 * r);
  band(port, c.dim, .63 * r, .037 * r, .112 * r);
  flutes(port, c.gold, 8, .93 * r, .21 * r, .14 * r, -.25 * r, .15 * r);
  if (!lit) {
    bar(port, c.bronze, 0, 0, .14 * r, .1 * r, 1.16 * r, .045 * r);
    drum(port, c.gold, .16 * r, 0, .2 * r);
  }
}

export function gallery(body, s, start, end, n, angle = 97, span = 12, lift = .06) {
  const { leaf } = body;
  const a = angle * s;
  leaf(c.teal, start, end, a - span, a + span, lift, { cols: 4 });
  for (const edge of [a - span, a + span]) {
    leaf(c.gold, start, end, edge - 1.1, edge + 1.1, lift + .026, { cols: 1, uv: .07 });
  }
  const d = (end - start) / n;
  for (let i = 0; i < n; i++) {
    const z = start + d * i;
    const rib = i % 4 === 0;
    leaf(rib ? c.lamp : c.dim, z + .16 * d, z + .84 * d,
      a - span * .64, a + span * .64, lift + .017, { cols: 2, rows: 1 });
    if (rib) leaf(c.bronze, z, z + .12 * d, a - span * 1.5, a + span * 1.5,
      lift + .05, { cols: 4, rows: 1 });
  }
}

export function canopy(root, y, z, r, length) {
  const panes = [
    [z - length * .5, r * .18, r * .17, y - r * .08],
    [z - length * .2, r * .83, r * .75, y],
    [z + length * .1, r, r, y],
    [z + length * .39, r * .8, r * .66, y],
    [z + length * .5, r * .42, r * .29, y - r * .06],
  ];
  const cab = shell(root, panes, { material: c.ink, detail: 16 });
  cab.leaf(c.teal, z - .43 * length, z + .32 * length, -80, 80, .018);
  cab.leaf(c.dim, z - .36 * length, z - .25 * length, -78, 78, .034, { cols: 12 });
  cab.leaf(c.glass, z - .45 * length, z + .34 * length,
    -84, 84, .048, { rows: 10, cols: 16, keep: true });
  for (const s of sides) cab.leaf(c.gold, z - .45 * length, z + .34 * length,
    83 * s - 4, 83 * s + 4, .064, { rows: 9, cols: 1, uv: .06 });
  cab.leaf(c.gold, z + .31 * length, z + .37 * length, -97, 97, .065);
  cab.leaf(c.bronze, z - .45 * length, z + .32 * length, -3, 3, .056, { rows: 10, uv: .08 });
}

export function pavilion(root, x, y, z, r) {
  const drumhouse = axis(root, x, y, z, 'up');
  drum(drumhouse, c.ink, r, -1.35 * r, .1 * r, true);
  drum(drumhouse, c.gold, .91 * r, -.2 * r, .2 * r);
  drum(drumhouse, c.dim, .73 * r, 0, .67 * r);
  drum(drumhouse, c.ceramic, .83 * r, .56 * r, .82 * r);
  drum(drumhouse, c.ivory, .66 * r, .7 * r, .94 * r);
  flutes(drumhouse, c.bronze, 12, .77 * r, .18 * r, .14 * r, 0, .85 * r);
  band(drumhouse, c.gold, .76 * r, .062 * r, .82 * r);
  drum(drumhouse, c.black, .44 * r, .8 * r, .98 * r);
  band(drumhouse, c.gold, .31 * r, .042 * r, .99 * r);
  for (let i = -1; i <= 1; i++) {
    const top = (i === 0 ? 1.63 : 1.26) * r;
    const mast = axis(drumhouse, i * .23 * r, .1 * r, 0);
    mast.userData.closeOnly = true;
    drum(mast, c.gold, .034 * r, .85 * r, top);
    drum(mast, c.warm, .049 * r, top - .04 * r, top + .04 * r);
  }
}

// Swept heat exchangers straddle the drives in pairs. Their cuffs continue
// down into the engine beds so the thermal path is visible from below.
export function vanes(root, x, y, z, w, h, length) {
  for (const s of sides) {
    const radiator = shell(root, [
      [z, .13 * w, .22 * h, y, s * x],
      [z + .4 * length, w, .48 * h, y + .19 * h, s * (x + w)],
      [z + .82 * length, .61 * w, .43 * h, y + .61 * h, s * (x + 2 * w)],
      [z + length, .16 * w, .07 * h, y + h, s * (x + 2.6 * w)],
    ], { material: c.ink, power: .66, detail: 14 });
    radiator.leaf(c.gold, z, z + length, -22, 22, .028, { rows: 12, uv: .08 });
    for (let i = 0; i < 6; i++) {
      const a = z + length * (.27 + .084 * i);
      radiator.leaf(c.slate, a, a + length * .036, 86 * s - 37, 86 * s + 37, .017);
    }
  }
}
