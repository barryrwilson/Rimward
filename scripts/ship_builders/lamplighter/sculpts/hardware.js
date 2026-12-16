import * as T from 'three';
import { group, mesh, box, cyl, beam, pipe, ring, mark } from '../../sculpt-primitives.js';
import { LAMPLIGHTER } from '../../../../src/systems/lamplighter-paint.js';

const metal = (color, metalness = .32, roughness = .43) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const light = (color, emissiveIntensity, name = 'lamp') =>
  new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, name });
export const m = {
  ...Object.fromEntries(Object.entries(LAMPLIGHTER).map(([k, v]) => [k, metal(v)])),
  ink: metal(0x101621), nickel: metal(0xc4c5bf, .66, .32),
  cable: metal(0xb05827), rubber: metal(0x383e45, .06, .78),
  glass: new T.MeshStandardMaterial({ color: LAMPLIGHTER.glass, transparent: true, roughness: .12 }),
  lens: light(0x194583, .68), screen: light(0x4c9bff, .82),
  amber: light(LAMPLIGHTER.lamp, 1.13), white: light(0xffe5ac, 2.32),
  drive: light(0xffbe62, 2.8, 'engine'),
};
export const sides = [-1, 1];
export const pin = obj => {
  obj.userData.structural = true;
  return obj;
};
export function fine(parent) {
  const o = group(parent);
  o.userData.closeOnly = true;
  return o;
}
export function moduleAt(parent, pos, scale, rot) {
  const o = group(parent, pos, rot);
  if (typeof scale === 'number') o.scale.setScalar(scale);
  else o.scale.fromArray(scale);
  return o;
}
export const plate = (p, mat, pos, dims, rot) => box(p, mat, pos, dims, 0, rot);

// Bevelled, tapered pressure shell from a series of [z, width, height, lift]
// transverse sections. Keep the silhouette facets at every detail level.
function pod(parent, mat, sections) {
  const positions = [], uv = [];
  const loops = sections.map(([z, w, h, y]) => [
    [-.34, -.5], [.34, -.5], [.5, -.28], [.5, .28],
    [.34, .5], [-.34, .5], [-.5, .28], [-.5, -.28],
  ].map(([x, v]) => [x * w, y + v * h, z]));
  for (let j = 1; j < loops.length; j++) {
    const a = loops[j - 1], b = loops[j];
    for (let i = 0; i < 8; i++) {
      const k = (i + 1) % 8;
      positions.push(...a[i], ...a[k], ...b[i], ...a[k], ...b[k], ...b[i]);
      uv.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1);
    }
  }
  for (const cap of [loops[0].slice().reverse(), loops.at(-1)]) {
    for (let i = 1; i < 7; i++) {
      positions.push(...cap[0], ...cap[i], ...cap[i + 1]);
      uv.push(0, 0, 1, 0, 0, 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return mesh(parent, g, mat);
}

// A black-and-yellow insert laid into the top of tool housings.
export function caution(parent, pos, width, depth, dir = 1) {
  const p = moduleAt(parent, pos, [width, .02, depth]);
  plate(p, m.yellow, [0, 0, 0], [1, 1, 1]);
  for (let i = -1; i <= 1; i++) {
    plate(p, m.ink, [0, .5, i * .265], [.98, .23, .13], [0, -.22 * dir, 0]);
  }
}

export function rail(parent, x, y, z, len, h) {
  const p = fine(parent);
  beam(p, m.yellow, [x, y + h, z], [x, y + h, z + len], h * .065);
  for (let i = 0; i <= 4; i++) {
    const at = z + i * len / 4;
    beam(p, m.nickel, [x, y, at], [x, y + h, at], h * .053);
  }
}

// Pressurised wheelhouse. Deep blue glazing sits behind a heavy roll cage,
// with split windscreens, access steps, and number plates facing each dock.
export function cab(parent, pos, scale, code, split = false) {
  const p = moduleAt(parent, pos, scale);
  pin(pod(p, m.carbon, [[-1.52, 1.84, 1.38, -.17], [-.94, 2.41, 1.92, 0],
    [.77, 2.41, 1.92, 0], [1.4, 1.89, 1.52, -.08]]));
  pin(pod(p, m.yellow, [[-1.63, 1.83, .52, -.53], [-.8, 2.61, .94, -.62], [.58, 2.61, .94, -.62]]));
  pin(pod(p, m.lens, [[-1.62, 1.82, .64, .12], [-.95, 2.46, .98, .31], [-.18, 2.46, .98, .31]]));
  pin(pod(p, m.glass, [[-1.65, 1.84, .66, .12], [-.95, 2.5, 1, .31], [-.19, 2.5, 1, .31]]));
  pin(pod(p, m.yellow, [[-1.56, 2, .16, .59], [-.87, 2.64, .32, .94], [.53, 2.64, .32, .94]]));
  const d = fine(p);
  if (split) {
    for (const i of [-2, -1, 1, 2]) {
      plate(p, m.carbon, [i * .298, .106, -1.661], [.053, .756, .061]);
    }
  }
  plate(p, m.carbon, [0, .13, -1.66], [.085, .77, .074]);
  box(p, m.steel, [0, -.51, -1.64], [1.39, .27, .16]);
  for (const s of sides) {
    plate(p, m.ink, [s * .898, .12, -1.64], [.105, .81, .11]);
    plate(p, m.ivory, [s * .91, .133, -1.697], [.06, .57, .03]);
    plate(p, m.steel, [s * 1.088, .216, -1.265], [.096, .937, .148], [0, -s * .433, 0]);
    plate(p, m.carbon, [s * 1.252, .302, -.523], [.066, 1.016, .094]);
    // Corner guards and a ladder of anchor bolts along the roof coaming.
    for (const z of [-.684, -.349, -.013, .328]) cyl(d, m.steel, [s * 1.126, 1.104, z], .055, .047, 'y', 6);
    plate(p, m.screen, [s * .44, .381, -1.657], [.71, .026, .013]);
    plate(p, m.white, [s * .53, -.492, -1.73], [.21, .12, .024]);
    box(p, m.honey, [s * 1.122, .05, .429], [.32, 1.357, 1.066], .083);
    box(p, m.yellow, [s * 1.26, .05, .41], [.141, 1.15, .94]);
    mark(d, code, [s * 1.34, .205, .41], .661, .369, [0, s * Math.PI / 2, 0], '#161d24');
    for (let i = 0; i < 4; i++) {
      plate(d, m.ink, [s * 1.341, -.1 - .093 * i, .415], [.035, .047, .716]);
    }
    box(p, m.steel, [1.33 * s, -.78, -.088], [.295, .11, 2.03]);
    rail(p, 1.443 * s, -.78, -1.088, 1.92, .421);
    pipe(d, m.nickel, [[s * .99, .65, -1.51], [s * 1.26, .98, -.91], [s * 1.27, 1.052, .44]], .055);
    plate(p, m.ivory, [s * .863, 1.102, -.175], [.124, .025, 1.19]);
  }
  box(p, m.carbon, [0, -.126, 1.398], [1.312, 1.206, .147]);
  box(p, m.ivory, [0, -.097, 1.454], [.941, .997, .121]);
  plate(p, m.blue, [0, .064, 1.519], [.558, .427, .035]);
  for (const s of sides) {
    plate(p, m.amber, [s * .526, .623, 1.426], [.266, .109, .068]);
  }
  for (let j = 0; j < 3; j++) plate(d, m.ink, [0, -.159 - .107 * j, 1.525], [.682, .046, .067]);
  box(p, m.ink, [0, 1.12, .027], [1.13, .085, .94]);
  for (let i = 0; i < 6; i++) plate(d, m.steel, [0, 1.175, .38 - i * .14], [.92, .048, .059]);
}

// Cylindrical Fresnel lantern with a bright inner wick and six cage posts.
export function lamp(parent, pos, r) {
  const p = moduleAt(parent, pos, r);
  pin(cyl(p, m.carbon, [0, .34, 0], 1, .76, 'y', 10, .8));
  pin(cyl(p, m.white, [0, 1.34, 0], .626, 1.36, 'y', 12));
  pin(cyl(p, m.yellow, [0, 2.055, 0], .936, .428, 'y', 10, .624));
  const d = fine(p);
  cyl(d, m.ink, [0, 2.35, 0], .395, .205);
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 3 * i;
    cyl(p, m.steel, [.739 * Math.cos(a), 1.32, .739 * Math.sin(a)], .066, 1.51, 'y', 6);
  }
  for (const y of [.85, 1.18, 1.51, 1.83]) ring(d, m.amber, [0, y, 0], .622, .057, 'y');
}

// Drive bells point aft (+Z). The warm disks are the actual thruster sockets.
export function drive(parent, x, y, radius, reach) {
  const p = moduleAt(parent, [x, y, 5], [radius, radius, reach]);
  pin(cyl(p, m.carbon, [0, 0, -.49], .929, .879, 'z', 10));
  pin(cyl(p, m.yellow, [0, 0, -.741], 1, .43, 'z', 10, 1));
  pin(cyl(p, m.steel, [0, 0, -.947], .941, .106, 'z', 10, .661));
  pin(cyl(p, m.steel, [0, 0, -.138], .755, .245, 'z', 12, .912));
  pin(cyl(p, m.ink, [0, 0, -.037], .754, .074, 'z', 12));
  cyl(p, m.drive, [0, 0, -.002], .546, .014, 'z', 12);
  // The detachable forward cap doubles as a maintenance hatch.
  cyl(p, m.carbon, [0, 0, -.994], .578, .036, 'z', 12);
  cyl(p, m.blue, [0, 0, -1.011], .423, .023, 'z', 10);
  for (let k = -1; k <= 1; k++) plate(fine(p), m.steel, [0, .182 * k, -1.024], [.615, .079, .017]);
  ring(fine(p), m.amber, [0, 0, -.017], .651, .021);
  cyl(p, m.nickel, [0, 0, -.537], 1.011, .053, 'z', 10);
  for (let i = 0; i < 10; i++) {
    const rib = group(p, [0, 0, 0], [0, 0, Math.PI * (i + .5) / 5]);
    if (i % 2) {
      plate(rib, m.steel, [0, .913, -.376], [.419, .107, .162]);
      plate(fine(rib), m.ink, [0, .976, -.371], [.251, .047, .109]);
      plate(fine(rib), m.amber, [0, .995, -.344], [.129, .032, .021]);
    }
    plate(rib, m.steel, [0, .908, -.381], [.145, .121, .245]);
    plate(fine(rib), m.ink, [0, .961, -.748], [.23, .037, .208]);
    plate(fine(rib), m.nickel, [0, .986, -.748], [.101, .037, .161]);
    if (i % 2) plate(rib, m.honey, [0, .865, -.107], [.182, .132, .143]);
  }
}

// Hydraulic swing arms use a fixed pin through the shoulder and a toothed
// pressure pad at the tip. The wide tug carries two pads on each yoke.
export function jaws(parent, x, y, z, depth, width, spread, twin = false) {
  pin(box(parent, m.steel, [0, y, z], [x * 2, width * .761, width * .88]));
  for (const s of sides) {
    const arm = group(parent, [s * x, y, z]);
    arm.userData.joint = { name: s < 0 ? 'Port' : 'Starboard' };
    const p = moduleAt(arm, [0, 0, 0], [width, width, depth]);
    const d = fine(p);
    const at = f => s * spread * f;
    pin(cyl(arm, m.carbon, [0, 0, 0], width * .831, width * 1.4));
    cyl(arm, m.honey, [0, width * .731, 0], width * .642, width * .107);
    cyl(arm, m.nickel, [0, width * .792, 0], width * .295, width * .136);
    const theta = -Math.atan2(at(1), .53);
    const elbow = group(p, [at(.5), 0, -.265], [0, theta, 0]);
    // The angled beam joins the round bearing to the elbow guard.
    const span = Math.hypot(spread, .53);
    pin(box(elbow, m.yellow, [0, 0, 0], [.92 * .53 / span, .966, span + .128]));
    box(elbow, m.carbon, [0, .481, 0], [.53 * .53 / span, .087, span * .7]);
    box(elbow, m.ivory, [0, .526, 0], [.23 * .53 / span, .037, span * .61]);
    const outside = at(.5) + s * .564;
    // Exposed hydraulic actuator and a return hose on the outside face.
    pipe(d, m.ink, [[s * .571, .187, -.019], [outside, .16, -.251],
      [at(1) + s * .597, .197, -.461], [at(1) + s * .364, .18, -.568]], .059);
    const piston = group(arm);
    const a = [s * .574 * width, -.105 * width, -.032 * depth];
    const b = [(at(1) + s * .446) * width, -.107 * width, -.501 * depth];
    const mid = a.map((v, i) => v * .42 + b[i] * .58);
    beam(piston, m.steel, a, mid, .149 * width);
    beam(piston, m.nickel, mid, b, .089 * width);
    for (const end of [a, b]) cyl(piston, m.honey, end, .196 * width, .39 * width, 'y', 8);
    for (const i of [-1, 1]) {
      cyl(d, m.ink, [at(1) + i * .421, .643, -.523], .066, .073, 'y', 6);
      plate(d, m.steel, [at(1) + i * .456, .019, -.754], [.087, 1.158, .068]);
    }
    pin(box(p, m.carbon, [at(1), 0, -.681], [.812, .764, .464]));
    pin(box(p, m.yellow, [at(1), 0, -.622], [1.131, 1.191, .299], .083));
    caution(p, [at(1), .602, -.619], .987, .264, s);
    box(p, m.nickel, [at(1), 0, -.808], [.571, .701, .159]);
    pipe(d, m.cable, [[at(0), -.412, -.059], [at(.19) - s * .26, -.719, -.222],
      [at(.81) - s * .42, -.626, -.395], [at(1), -.476, -.539]], .071);
    const tip = at(1) - s * .375;
    if (twin) pin(box(p, m.steel, [at(1), 0, -.861], [.856, 2.84, .111]));
    for (const h of twin ? [-1.15, 1.15] : [0]) {
      pin(box(p, m.yellow, [tip, h, -.913], [1.684, 1.088, .129], .048));
      pin(plate(p, m.rubber, [tip, h, -.981], [1.591, .929, .038]));
      for (const i of [-1, 0, 1]) plate(d, m.ink, [tip + i * .431, h, -.999], [.181, .94, .002]);
      box(p, m.ink, [tip - s * .517, h + .56, -.906], [.493, .205, .098]);
      plate(p, m.steel, [tip + s * .287, h + .559, -.905], [.661, .069, .071]);
      plate(d, m.blue, [tip + s * .287, h + .597, -.905], [.465, .043, .047]);
      plate(p, m.white, [tip - s * .517, h + .575, -.958], [.324, .107, .018]);
    }
    for (let j = 0; j < 3; j++) {
      plate(d, m.ink, [at(1) + s * .57, 0, -.577 - j * .061], [.04, .803, .032], [.261, 0, 0]);
    }
  }
}

// Open-faced spool. The axle is stationary, with the spokes, indexing
// stripes and wire coils all turning together around it.
export function drum(parent, pos, r, length) {
  const axle = moduleAt(parent, pos, [length, r, r]);
  pin(cyl(axle, m.steel, [0, 0, 0], .233, 1.126, 'x'));
  const p = group(axle);
  p.userData.joint = { name: 'Drum' };
  pin(cyl(p, m.cable, [0, 0, 0], .747, .927, 'x'));
  for (const s of sides) {
    pin(cyl(p, m.carbon, [s * .469, 0, 0], 1, .057, 'x'));
    pin(cyl(p, m.steel, [s * .502, 0, 0], .739, .052, 'x'));
    cyl(p, m.ink, [s * .525, 0, 0], .577, .027, 'x');
    for (let i = 0; i < 6; i++) {
      const radial = group(p, [s * .531, 0, 0], [Math.PI * i / 3, 0, 0]);
      const spoke = plate(radial, i ? m.yellow : m.ivory, [0, .593, 0], [.057, .739, .181]);
      if (!(i % 2)) pin(spoke);
    }
    cyl(p, m.ink, [s * .565, 0, 0], .234, .031, 'x', 10);
    cyl(p, m.blue, [s * .579, 0, 0], .151, .035, 'x', 8);
    for (let i = 0; i < 6; i++) {
      const spoke = group(fine(p), [s * .55, 0, 0], [Math.PI * i / 3, 0, 0]);
      cyl(spoke, m.steel, [0, .816, 0], .058, .04, 'x', 6);
      plate(spoke, m.honey, [0, .544, 0], [.042, .216, .079]);
    }
    ring(p, m.yellow, [s * .49, 0, 0], .921, .071, 'x');
    ring(fine(p), m.nickel, [s * .534, 0, 0], .322, .054, 'x');
  }
  for (let i = 0; i < 14; i++) ring(fine(p), m.rubber, [-.409 + i * .063, 0, 0], .748, .019, 'x');
}

export function truss(parent, x, y, z, length, height, bar, count) {
  for (const s of sides) {
    pin(plate(parent, m.steel, [x, y + s * height / 2, z + length / 2], [bar, bar, length]));
  }
  const step = length / count;
  for (let i = 0; i < count; i++) {
    const a = i % 2 ? 1 : -1;
    pin(plate(parent, m.yellow, [x, y, z + (i + .5) * step], [bar * .711, bar * .792, Math.hypot(step, height)],
      [a * Math.atan2(height, step), 0, 0]));
    plate(parent, m.carbon, [x, y, z + i * step], [bar * .78, height, bar * .58]);
  }
}
