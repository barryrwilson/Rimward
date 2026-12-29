import { c, rad, sides, frame, box, beam, polar, turn, rim, drum, drive, bay } from './metal.js';
import { nave, sail } from './wakeglass.js';

// All stations measured aft from the prow, on a 12-unit drawing. The
// packer applies the actual dimensions once, across the entire LOD chain.
function sails(g, angle, z, hub, span, width, sweep, rake = .18) {
  for (const s of sides) sail(g, s * angle, z, hub, span, width, sweep, -s * rake);
}

function cowl(g, z, length, radius, mat = c.steel) {
  turn(g, mat, [[z, 0], [z, .74 * radius], [z + .18 * length, .9 * radius],
    [z + .74 * length, radius], [z + .91 * length, radius], [z + length, .89 * radius],
    [z + length, 0]], true, 20);
  rim(g, c.silver, z + length * .78, radius * 1.018, length * .069, radius * .16, false, 20);
  if (length < 1.25) return;
  const detail = frame(g);
  detail.userData.closeOnly = true;
  rim(detail, c.ink, z + length * .632, radius, length * .047, radius * .16, false, 20);
  rim(detail, c.steel, z + length * .331, radius * .972, length * .066, radius * .16, false, 20);
  for (let i = 0; i < 10; i++) {
    const rib = frame(detail);
    rib.rotation.z = i * 36 * rad;
    beam(rib, i % 2 ? c.steel : c.silver,
      polar(.889 * radius, 0, z + length * .134), polar(1.005 * radius, 0, z + length * .81), radius * .052);
    box(rib, c.ink, radius * .945, 0, z + length * .492, radius * .093, radius * .171, length * .213);
    for (const t of [.436, .49, .544]) {
      box(rib, i % 3 ? c.steel : c.honey, radius * .987, 0, z + length * t,
        radius * .044, radius * .127, length * .022);
    }
  }
}

// Terrace the bridge about a vertical axis, following the profile of the
// sanctuary roofs on the station. Each step has its own clerestory.
function lantern(g, x, y, z, r, height) {
  const f = frame(g, x, y, z);
  f.rotation.x = -Math.PI / 2;
  f.scale.set(r, r, height);
  turn(f, c.blue, [[-.15,0],[-.15,1],[.19,.98],[.31,.83],[.32,.61],[.55,.56],
    [.59,.46],[.66,.31],[.69,.072],[1,.043],[1,0]], true, 16);
  rim(f, c.trim, .23, .962, .061, .21, false, 16);
  rim(f, c.silver, .574, .596, .061, .21, false, 16);
  drum(f, c.amethyst, .967, 1.023, .069, false, 8);
  for (let i = 0; i < 12; i++) {
    const e = frame(f);
    e.rotation.z = i * Math.PI / 6;
    box(e, c.amber, .95, 0, .111, .09, .195, .084);
    box(e, c.candle, .556, 0, .443, .128, .113, .116);
    beam(e, c.steel, polar(.81, 10, .32), polar(.425, 10, .64), .069);
  }
}

// Main doors slide behind the flared lintel. The lit floor and three
// concentric bulkheads are recessed in the arch, not a decal on the hull.
function lock(root, x, y, z, r, side = 0) {
  const g = frame(root, x, y, z);
  g.rotation.y = side ? side * Math.PI / 2 : Math.PI;
  g.scale.set(r, r * .81, r);
  drum(g, c.ink, -.88, .26, 1, true, 20);
  turn(g, c.blue, [[-.72,.78], [-.42,1.09],[.1,1.06],[.58,.952],[.58,.746],[.24,.704]],
    true, 24);
  rim(g, c.silver, .486, 1.005, .119, .12);
  rim(g, c.trim, .571, .862, .071, .121);
  rim(g, c.amber, .34, .742, .126, .088, false, 20);
  rim(g, c.steel, .262, .57, .056, .076, false, 20);
  box(g, c.steel, 0, -.507, .716, 1.26, .11, 1.16, true);
  const pad = frame(g);
  pad.userData.closeOnly = true;
  for (let i = 0; i < 5; i++) {
    box(pad, c.ink, 0, -.456, .614 + .129 * i, 1.15, .041, .074);
    for (const s of sides) box(pad, c.candle, s * .574, -.362, .619 + .13*i, .071, .057, .043);
  }
  if (side < 0) {
    // A shuttle on the port cradle, with its own flight deck and blister.
    const shuttle = frame(pad, -.052, -.27, .864);
    shuttle.scale.set(.206, .178, .348);
    turn(shuttle, c.silver, [[-.89,0],[-.89,.83],[-.38,1],[.46,.784],[1.57,.116],[1.57,0]], false, 12);
    box(shuttle, c.hull, 0, -.46, -.114, 3.51, .481, 1.118);
    box(shuttle, c.amethyst, 0, .727, .446, .858, .454, .863);
    for (const s of sides) {
      box(shuttle, c.steel, 1.238 * s, -.41, -.153, .58, .815, 1.962);
      box(shuttle, c.ink, .536 * s, -.88, .144, .308, .53, .96);
    }
  }
  for (const s of sides) {
    box(g, c.ink, .579*s, -.46, .748, .139, .132, 1.2);
    box(g, c.amber, .579*s, -.388, .748, .063, .044, 1.12);
    for (let i = 1; i < 4; i++) {
      box(g, i === 1 ? c.candle : c.amber, .128*s*i, 0, .276, .038, .862 - i * .066, .09);
    }
  }
}

// Pilgrim courier. Two broad rescue fans flank the ribbed observation
// blister. The silver casing slung underneath houses the archive.
export function courier() {
  const g = frame();
  nave(g, 0, 3.24, 1.58, 12, true);
  bay(g, 3.14, 5.52, 1.68, 12);
  bay(g, 5.48, 7.03, 1.53, 12, c.blue, false);
  cowl(g, 6.98, 3.11, 1.42, c.hull);
  sails(g, 69, 6.42, 1.587, 2.56, 1.63, 2.35, .09);
  drive(g, 0, 0, 12, 1.032);
  const archive = frame(g, 0, -1.39, 5.42);
  archive.scale.set(1.3, .83, 1);
  cowl(archive, -1.58, 3.55, .71, c.silver);
  drum(archive, c.ink, 1.89, 2.14, .58, true, 16);
  lantern(g, 0, 1.256, 5.95, .698, .987);
  return g;
}

// Pathfinder. The long sighting keel overshoots the glass. Separate
// slender drive pods and folded dorsal vanes leave a clear centreline.
export function pathfinder() {
  const g = frame();
  nave(g, 1.73, 3.31, .99, 12);
  bay(g, 4.98, 6.49, 1.052, 12);
  cowl(g, 6.45, 3.88, 1.026, c.hull);
  const keel = frame(g, 0, -.826, .042);
  turn(keel, c.steel, [[0,0],[0,.061],[2.4,.19],[5.7,.322],[7.18,.271],[7.18,0]], true, 12);
  drum(keel, c.candle, -.042, .42, .094, true, 12);
  for (const s of sides) {
    beam(g, c.silver, polar(.79, -90, .48), polar(1.052, -90 + 36*s, 5.31), .094);
    const pod = frame(g, s * .876, -.186, 6.14);
    cowl(pod, 0, 4.74, .748, c.hull);
    drive(pod, 0, 0, 5.86, .651);
    rim(pod, c.amethyst, 3.317, .765, .152, .168, false, 20);
  }
  sails(g, 16, 5.66, 1.188, 3.46, 1.28, 4.68, .079);
  return g;
}

// Refuge launch. A broad bow lock sits below the beacon nave. Medical
// stores run down either side, underneath a pair of canopy sails.
export function launch() {
  const g = frame();
  const upper = frame(g, 0, .661, 0);
  upper.scale.set(1.22, .86, 1);
  nave(upper, .28, 2.66, 1.452, 12, true);
  bay(upper, 2.89, 5.16, 1.552, 12);
  bay(upper, 5.11, 8.93, 1.49, 12, c.blue);
  cowl(upper, 8.89, 1.67, 1.363, c.blue);
  const keel = frame(g, 0, -.974, 1.34);
  drum(keel, c.hull, .35, 7.32, 1.154, true);
  lock(g, 0, -.872, 1.38, 1.214);
  for (const s of sides) {
    const pod = frame(g, s * 1.396, -.398, 2.84);
    cowl(pod, 0, 1.386, .967);
    bay(pod, 1.362, 4.841, .965, 8, c.silver);
    cowl(pod, 4.79, 2.76, .975, c.blue);
    drive(pod, 0, 0, 9.16, .866);
    rim(keel, c.steel, 4.01 + s * 1.74, 1.192, .33, .2);
  }
  lantern(g, 0, 1.79, 4.1, .95, 1.384);
  sails(g, 65, 6.98, 1.81, 2.74, 2.26, 1.948, .219);
  return g;
}

// Wardship. The lighted chapel lies in a protective crescent between
// two great armoured housings, each with a pair of independent drives.
export function wardship() {
  const g = frame();
  nave(g, .29, 2.82, 1.296, 16);
  bay(g, 3.06, 5.72, 1.485, 14);
  bay(g, 5.67, 8.198, 1.643, 14, c.steel, false);
  cowl(g, 8.1, 2.36, 1.51, c.hull);
  for (const s of sides) {
    const pod = frame(g, s * 1.952, -.202, 0);
    turn(pod, c.blue, [[0,0], [0,.216], [1.06,.686], [2.44,1.139], [3.29,1.286],
      [5.27,1.197], [5.27,0]], true, 24);
    rim(pod, c.silver, 2.69, 1.239, .176, .169);
    rim(pod, c.amber, 1.19, .766, .116, .245);
    const shield = frame(pod);
    shield.userData.closeOnly = true;
    for (let i = 0; i < 9; i++) {
      const a = i * 40;
      beam(shield, c.steel, polar(.241, a, .105), polar(1.144, a, 2.453), .08);
      beam(shield, c.silver, polar(1.134, a, 2.337), polar(1.334, a, 4.239), .073);
      beam(shield, c.ink, polar(1.184, a+16, 2.697), polar(1.297, a+16, 4.239), .183);
    }
    rim(shield, c.steel, .512, .479, .089, .106);
    bay(pod, 4.24, 7.55, 1.343, 12, c.steel);
    cowl(pod, 7.49, 2.945, 1.289, c.hull);
    for (const j of sides) {
      drive(pod, 0, j * .666, 12, .654);
      const vault = frame(pod, j * .465, -.854, 2.78);
      cowl(vault, 0, 4.626, .471, c.ink);
    }
  }
  lantern(g, 0, 1.294, 6.679, 1.093, 1.548);
  sails(g, 38, 6.66, 1.562, 2.292, 1.52, 2.556);
  return g;
}

// Pilgrimage escort. Lit rescue hangars face outboard below the raised
// bridge. Twin pairs of raked sails frame the notched drive deck.
export function escort() {
  const g = frame();
  nave(g, 0, 2.465, 1.126, 16);
  bay(g, 2.405, 3.908, 1.163, 16);
  bay(g, 3.862, 5.05, .995, 12, c.steel, false);
  bay(g, 4.992, 7.084, 1.315, 16, c.blue);
  bay(g, 7.018, 8.532, 1.242, 14);
  cowl(g, 8.476, 2.331, 1.354, c.hull);
  for (const s of sides) {
    lock(g, s * 1.351, -.259, 5.962, .787, s);
    const pod = frame(g, s * .944, -.174, 0);
    cowl(pod, 6.65, 4.38, .966, c.blue);
    for (const j of sides) drive(pod, 0, j * .481, 12, .468);
    beam(g, c.steel, polar(1.043, 90 + s * 45, 2.1), polar(1.256, 90 + s * 45, 4.98), .143);
  }
  lantern(g, 0, 1.025, 5.331, .747, 1.136);
  lantern(g, 0, 1.074, 6.655, .845, 1.713);
  sails(g, 46, 7.644, 1.349, 2.897, 1.326, 2.633, .294);
  sails(g, 137, 8.634, 1.388, 1.974, 1.253, 2.064, .175);
  return g;
}

// Wandering basilica. Repeating vaulted districts, many stories of lights
// and an outer processional gallery give the ship its immense scale.
export function basilica() {
  const g = frame();
  nave(g, 0, 2.187, 1.193, 16);
  const sections = [
    [2.135, 1.221], [3.47, 1.256], [4.746, 1.096], [5.755, 1.339],
    [7.119, 1.292], [8.358, 1.122], [9.405, 1.206], [10.52, 1.062],
  ];
  for (let i = 1; i < sections.length; i++) {
    const [z, r] = sections[i - 1], end = sections[i][0];
    bay(g, z, end + .026, r, 16, i % 3 ? c.hull : c.steel);
    rim(g, c.trim, z + .137, r * 1.02, .043, .153);
    if (i === 3 || i === 6) rim(g, c.amber, z + .87, r, .057, .128);
  }
  cowl(g, 10.437, .992, 1.122, c.blue);
  drive(g, 0, 0, 12, .438);
  for (let i = 0; i < 6; i++) {
    const point = polar(.806, i * 60, 11.926);
    drive(g, point.x, point.y, point.z, .375);
  }
  for (const s of sides) {
    const deck = frame(g, s * .914, -.842, 0);
    cowl(deck, 3.354, 5.417, .441, c.steel);
    for (const z of [4.271, 5.145, 6.019, 6.893, 7.767]) {
      drum(deck, c.blue, z, z + .693, .458);
      rim(deck, c.silver, z, .51, .081, .187, false, 16);
      for (let i = 0; i < 5; i++) {
        box(deck, i % 3 ? c.amber : c.candle, .391 * s, 0, z + .14 + .104 * i, .169, .088, .046);
      }
    }
    lock(g, s * 1.184, .081, 4.06, .497, s);
    beam(g, c.steel, polar(1.137, -90 + s * 11, 2.684), polar(1.89, -90, 3.348), .166);
  }
  // Signal receiver and two inspection booms break the symmetry of the
  // roofline. Clamp them into the upper two shoulders between the sails.
  const aerial = frame(g, -.55, .78, 7.95);
  aerial.userData.closeOnly = true;
  aerial.rotation.x = -Math.PI / 2;
  drum(aerial, c.steel, 0, .541, .172, false, 12);
  drum(aerial, c.trim, .425, .994, .044, false, 12);
  turn(aerial, c.silver, [[.833,0],[.88,.214],[.924,.374],[.963,.375],[.91,.083]], false, 16);
  drum(aerial, c.amber, .967, 1.13, .017, false, 8);
  for (let i = 0; i < 2; i++) {
    const arm = frame(aerial, .996 + .174 * i, 0, 0);
    drum(arm, c.steel, .104, .72 + .124 * i, .082, false, 8);
    drum(arm, c.silver, .659 + .124 * i, 1.027 + .193 * i, .025, false, 8);
  }
  lantern(g, 0, 1.047, 3.565, .523, .858);
  lantern(g, 0, 1.161, 6.432, .848, 1.284);
  lantern(g, 0, 1.026, 9.272, .491, .913);
  sails(g, 23, 5.239, 1.184, 2.738, 1.312, .639, .143);
  sails(g, 58, 5.246, 1.172, 2.229, 1.191, .521, .198);
  sails(g, 136, 8.87, 1.242, 1.847, 1.081, 1.07, .168);
  return g;
}
