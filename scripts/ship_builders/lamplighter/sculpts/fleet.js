import * as T from 'three';
import { group, box, cyl, beam, pipe, ring, mark } from '../../sculpt-primitives.js';
import { m, sides, moduleAt, fine, pin, plate, cab, lamp, caution, rail, drive, jaws, drum, truss } from './hardware.js';

// The datum runs from the rubber faces of the clamps (-5) to the exhausts
// (+5). These are construction units. Only the exporter assigns flight scale.
function battery(parent, pos, scale, color = m.yellow) {
  const p = moduleAt(parent, pos, scale);
  pin(box(p, m.carbon, [0, 0, 0], [.953, .922, 1], .093));
  box(p, color, [0, .078, 0], [1.013, .907, .822], .082);
  box(p, m.blue, [0, .533, 0], [.745, .049, .485]);
  plate(p, m.screen, [0, .56, -.14], [.49, .03, .057]);
  for (const s of sides) {
    box(p, m.ink, [s * .511, .05, 0], [.04, .658, .605]);
    for (let i = 0; i < 5; i++) {
      plate(fine(p), m.nickel, [s * .535, .032, -.226 + i * .113], [.038, .465, .045], [.26, 0, 0]);
    }
  }
}

function mast(parent, pos, scale) {
  const p = moduleAt(parent, pos, scale);
  pin(cyl(p, m.steel, [0, 1.115, 0], .239, 2.251, 'y', 8, .124));
  pin(box(p, m.yellow, [0, 1.63, 0], [1.171, .261, .307]));
  for (const s of sides) {
    cyl(p, m.carbon, [.493 * s, 2.085, 0], .052, 1.131);
    cyl(p, m.amber, [.493 * s, 2.65, 0], .085, .146);
    beam(p, m.carbon, [0, .585, 0], [.519 * s, 1.62, 0], .052);
  }
  lamp(p, [0, 2.173, 0], .396);
}

// Short pressurised launch with wraparound steps, roof beacon and a
// ventral carousel. Exposed tools hang from the back of the wheelhouse.
export function skiff() {
  const root = new T.Group();
  jaws(root, 1.408, -.421, -.734, 4.266, .774, .988);
  cab(root, [0, .408, -.685], [1.084, 1.152, 1.193], '03');
  lamp(root, [0, 1.76, -.65], .423);
  pin(box(root, m.ink, [0, -.521, 1.401], [2.22, 1.23, 2.181]));
  drum(root, [0, -.807, 1.196], 1.167, 3.312);
  for (const s of sides) {
    truss(root, s * .713, .438, .383, 2.407, .798, .171, 3);
    drive(root, s * .939, -.021, .952, 2.74);
    battery(root, [s * .593, .927, 1.72], [.947, .88, 1.384], s > 0 ? m.ivory : m.yellow);
    pipe(fine(root), m.cable, [[s * 1.088, .867, .419], [s * 1.265, 1.096, 1.053],
      [s * 1.019, .93, 2.211], [s * 1.395, .689, 3]], .079);
  }
  return root;
}

// Low-slung emergency launch. Three long motors bracket the bare pressure
// spine, a blue tool magazine and an unbroken high-visibility light bar.
export function runner() {
  const root = new T.Group();
  jaws(root, .767, -.33, -2.366, 2.634, .469, .933);
  pin(box(root, m.ink, [0, -.088, -.636], [1.745, 1.146, 4.197], .235));
  cab(root, [0, .199, -1.519], [.754, .692, 1.111], '11');
  drive(root, 0, -.213, .844, 4.466);
  for (const s of sides) {
    pin(box(root, m.steel, [s * 1.46, -.246, .621], [1.818, .522, 1.662], .121, [0, -.53 * s, 0]));
    drive(root, s * 2.101, -.126, .947, 5.621);
    battery(root, [s * 1.411, -.059, -1.097], [.866, .999, 1.601], m.blue);
    caution(root, [s * 2.101, .834, .734], .631, 1.356, s);
    pin(box(root, m.yellow, [s * 2.084, .636, 2.281], [.292, 1.219, 1.675], .132, [-.49, 0, 0]));
    plate(root, m.ink, [s * 2.241, 1.033, 2.521], [.031, .319, .697], [-.49, 0, 0]);
  }
  drum(root, [0, .464, .368], .631, 2.321);
  plate(root, m.carbon, [0, 1.116, -1.367], [2.78, .335, .338]);
  for (let i = -4; i <= 4; i++) plate(root, i % 2 ? m.amber : m.white, [i * .298, 1.11, -1.551], [.272, .195, .062]);
  for (const s of sides) {
    plate(root, m.amber, [s * 1.051, 1.106, -1.192], [.384, .133, .055]);
    pipe(fine(root), m.honey, [[s * .531, .637, -.363], [s * 1.197, .674, -.655],
      [s * 1.653, .466, -.66], [s * 1.994, .316, -.509]], .07);
  }
  mast(root, [0, .498, 1.943], .548);
  return root;
}

function collar(parent) {
  const p = group(parent, [0, -.227, -3.822]);
  pin(cyl(p, m.ink, [0, 0, 1.225], 1.211, 2.451, 'z'));
  pin(ring(p, m.steel, [0, 0, 0], 1.071, .243));
  ring(p, m.screen, [0, 0, -.069], .752, .049);
  cyl(p, m.blue, [0, 0, -.011], .664, .057, 'z');
  for (let i = 0; i < 12; i++) {
    const pad = group(p, [0, 0, 0], [0, 0, i * Math.PI / 6]);
    plate(pad, i % 3 ? m.yellow : m.ivory, [0, 1.081, -.207], [.463, .424, .234]);
    plate(fine(pad), m.ink, [0, 1.08, -.331], [.28, .167, .046]);
  }
}

// Beacon racks flank the winch. The angled diagnostic boom runs back over
// the drums, with the docking collar and both jaws clear to work ahead.
export function tender() {
  const root = new T.Group();
  jaws(root, 1.839, -.464, -1.771, 3.229, .753, .818);
  collar(root);
  pin(box(root, m.carbon, [0, -.146, .417], [2.84, 1.25, 5.506]));
  cab(root, [0, 1.092, -1.093], [.929, .912, 1], '27');
  drum(root, [0, -.279, 1.132], 1.61, 4.985);
  for (const s of sides) {
    drive(root, s * 1.101, -.197, 1.073, 2.832);
    pin(box(root, m.blue, [s * 1.669, .44, -.816], [.952, .821, 1.794]));
    for (let i = 0; i < 2; i++) lamp(root, [s * 1.674, .784, -1.318 + .863 * i], .392);
    rail(root, 2.137 * s, .708, -1.669, 1.701, .466);
  }
  const pivot = [0, .515, 3.288];
  const boom = moduleAt(root, pivot, [.97, .853, 1], [.193, 0, 0]);
  pin(box(boom, m.steel, [0, 1.049, 0], [.739, 2.178, .588]));
  for (const s of sides) {
    plate(boom, m.yellow, [.379 * s, 1.017, 0], [.057, 1.718, .429]);
    plate(boom, m.ink, [.415 * s, 1.015, 0], [.055, 1.383, .15]);
    beam(boom, m.nickel, [.241 * s, .773, -.109], [.241 * s, 1.981, -1.217], .059);
    cyl(boom, m.honey, [.39 * s, 2.217, -.081], .359, .065, 'x', 8);
  }
  pipe(fine(boom), m.cable, [[-.401, .081, .243], [-.429, 1.011, .417],
    [-.446, 2.291, .23], [-.182, 2.269, -.771], [-.247, 2.329, -2.269]], .052);
  truss(boom, 0, 2.235, -2.34, 2.531, .509, .153, 5);
  lamp(boom, [0, 2.481, -2.29], .333);
  box(boom, m.blue, [0, 2.234, -2.353], [.811, .609, .382]);
  plate(boom, m.screen, [0, 2.19, -2.561], [.57, .231, .042]);
  return root;
}

// A broad, low pusher. Double yokes reach past a recessed, armoured
// workshop. Each shoulder floats on an independent pair of tug engines.
export function tug() {
  const root = new T.Group();
  jaws(root, 2.289, 0, -.564, 4.436, 1.195, .647, true);
  pin(box(root, m.carbon, [0, 0, 1.162], [5.614, 2.699, 3.628], .511));
  cab(root, [0, 1.181, -.184], [1.199, .679, 1.14], '46', true);
  drum(root, [0, 1.179, 2.116], 1.221, 2.593);
  for (const s of sides) {
    for (const h of sides) drive(root, s * 2.111, h * .991, 1.022, 4.426);
    battery(root, [s * 2.218, 1.707, .656], [1.468, .962, 1.841]);
    lamp(root, [s * 2.111, 2.179, .563], .357);
    pipe(fine(root), m.cable, [[s * .872, 1.667, -.111], [s * 1.329, 2.033, .286],
      [s * 1.76, 2.228, .866], [s * 2.601, 1.972, .915]], .053);
    plate(root, m.ink, [s * 1.38, 1.186, -1.902], [.521, .296, .113]);
    plate(root, m.white, [s * 1.38, 1.186, -1.965], [.342, .162, .058]);
    battery(root, [s * .68, -.077, -.949], [1.308, 1.252, 1.677], m.blue);
    pin(box(root, m.steel, [s * 3.059, 0, 1.636], [.581, 2.398, 3.261], .169));
    box(root, m.yellow, [s * 3.31, 0, 1.592], [.415, 1.813, 2.641]);
    for (let i = -1; i <= 1; i++) {
      plate(root, m.ink, [s * 3.527, 0, 1.568 + .728 * i], [.05, 1.748, .367], [.343, 0, 0]);
    }
  }
  return root;
}

// The depot and yard have observation decks rather than single cabins.
// Deep continuous galleries and individual lit window bays give a scale
// reference alongside the much larger loads and their retaining hardware.
function bridge(parent, pos, scale, number) {
  const p = moduleAt(parent, pos, scale);
  const d = fine(p);
  pin(box(p, m.steel, [0, -.143, 0], [1.526, 1.113, 1.229], .155));
  pin(box(p, m.yellow, [0, .439, -.099], [2.342, .193, 1.585], .069));
  pin(box(p, m.carbon, [0, .231, -.069], [2.207, .269, 1.441]));
  pin(box(p, m.yellow, [0, -.021, -.066], [2.279, .259, 1.518]));
  pin(plate(p, m.steel, [0, -.146, -.057], [2.443, .086, 1.731]));
  pin(box(p, m.carbon, [0, -.443, -.055], [1.699, .396, 1.389]));
  pin(box(p, m.glass, [0, .222, -.069], [2.229, .205, 1.454]));
  for (const s of sides) {
    box(p, m.blue, [s * .616, .561, .174], [.542, .184, .757]);
    plate(p, m.ink, [s * .616, .652, .174], [.372, .039, .583]);
    for (let i = 0; i < 6; i++) {
      plate(d, m.steel, [s * .616, .68, -.047 + i * .089], [.329, .023, .042]);
    }
    box(p, m.honey, [s * .935, -.402, -.061], [.176, .402, 1.268]);
    rail(p, s * 1.186, -.108, -.85, 1.524, .149);
    for (let i = 0; i < 9; i++) {
      plate(p, i % 4 ? m.lens : m.screen, [s * 1.108, .213, -.689 + .149 * i], [.029, .124, .108]);
      plate(d, m.ink, [s * 1.12, .217, -.759 + .149 * i], [.041, .219, .027]);
    }
    for (let i = 0; i < 6; i++) {
      plate(p, i % 3 ? m.lens : m.amber, [s * .852, -.424, -.606 + .208 * i], [.041, .079, .116]);
    }
    mark(d, number, [s * 1.146, -.011, -.319], .307, .141, [0, s * Math.PI / 2, 0], '#161d24');
    plate(p, m.carbon, [s * .972, -.01, -.834], [.221, .155, .04]);
    plate(p, m.white, [s * .972, -.01, -.858], [.121, .084, .025]);
  }
  for (let i = -7; i <= 7; i++) {
    plate(p, i % 3 ? m.lens : m.screen, [i * .14, .221, -.799], [.107, .126, .023]);
    plate(d, m.ink, [i * .14 + .07, .223, -.806], [.023, .218, .024]);
  }
  for (let i = -5; i <= 5; i++) plate(p, i % 4 ? m.lens : m.amber, [i * .139, -.422, -.751], [.085, .075, .033]);
  for (let i = -3; i <= 3; i++) plate(p, i % 3 ? m.steel : m.amber, [i * .201, .199, .653], [.128, .078, .035]);
  plate(p, m.ink, [0, .55, -.451], [1.876, .051, .328]);
  for (let i = -4; i <= 4; i++) plate(d, m.nickel, [i * .207, .583, -.451], [.111, .024, .213]);
}

// Small two-engine tugs remain seated in their berths at cruising speed.
function launch(parent, pos, scale) {
  const p = moduleAt(parent, pos, scale);
  pin(box(p, m.ink, [0, 0, 0], [1.05, .608, 1.901], .201));
  box(p, m.yellow, [0, .127, -.202], [1.207, .773, 1.242], .211);
  box(p, m.screen, [0, .258, -.761], [.878, .275, .192]);
  for (const s of sides) {
    box(p, m.honey, [s * .554, -.071, -.904], [.27, .342, 1.401]);
    cyl(p, m.steel, [s * .357, -.071, .609], .332, 1.115, 'z', 8);
    cyl(p, m.amber, [s * .357, -.071, 1.165], .222, .042, 'z', 8);
  }
}

function bays(parent, x, y, z, count, size) {
  const p = moduleAt(parent, [x, y, z], size);
  pin(box(p, m.steel, [0, -.582, count / 2], [1.245, .178, count]));
  for (let i = 0; i < count; i++) {
    const bay = group(p, [0, 0, i + .5]);
    pin(box(bay, m.blue, [0, -.021, 0], [.916, .942, .93]));
    box(bay, i % 3 ? m.yellow : m.ivory, [0, .508, 0], [1.204, .268, .927]);
    plate(bay, m.carbon, [0, .021, -.446], [1.204, .949, .084]);
    for (const s of sides) {
      plate(bay, m.ink, [s * .471, -.05, 0], [.076, .639, .623]);
      plate(bay, m.screen, [s * .517, .186, 0], [.025, .117, .527]);
      for (let j = 1; j <= 3; j++) plate(fine(bay), m.steel, [s * .516, .103 - j * .121, 0], [.031, .057, .494]);
    }
  }
}

// One side docks tugs while the other carries replacement modules. A high
// aft control tower looks out over twin rails and a travelling crosshead.
export function depot() {
  const root = new T.Group();
  jaws(root, 1.108, -.184, -2.524, 2.476, .579, .727);
  pin(box(root, m.ink, [0, -.359, .137], [1.88, 1.358, 7.292], .254));
  drum(root, [0, .341, -2.636], .951, 2.91);
  bays(root, 1.351, -.262, -1.681, 4, .973);
  bays(root, -1.114, -.429, -1.742, 3, 1.08);
  for (const s of sides) {
    for (const h of sides) drive(root, s * .843, h * .711 - .091, .761, 2.883);
    pin(box(root, m.steel, [s * 1.563, .078, 2.389], [.751, 1.139, 1.737]));
    battery(root, [s * 1.46, .859, 2.544], [.878, .903, 1.785]);
    mast(root, [s * 1.481, 1.344, 2.738], s < 0 ? .646 : .388);
    truss(root, s * .867, 1.23, -1.713, 4.123, .495, .133, 7);
    for (const z of [-1.602, 1.589]) pin(box(root, m.honey, [s * .867, .674, z], [.211, 1.486, .327]));
    rail(root, s * 1.001, 1.467, -1.673, 3.498, .236);
  }
  pin(box(root, m.carbon, [0, 1.263, 2.118], [1.513, 2.363, 1.279], .271));
  bridge(root, [0, 2.238, 1.924], [1.056, .926, 1.011], '61');
  pin(cyl(root, m.steel, [0, 2.817, 1.933], .278, .249));
  lamp(root, [0, 2.893, 1.933], .269);
  pin(box(root, m.yellow, [0, 1.547, -.712], [3.883, .253, .527]));
  caution(group(root, [0, 1.684, -.712], [0, Math.PI / 2, 0]), [0, 0, 0], .493, 2.668);
  box(root, m.steel, [-1.832, 1.461, -.716], [.537, .566, .791]);
  pin(plate(root, m.carbon, [-1.969, -.407, -.105], [1.114, .221, 3.642]));
  for (let i = 0; i < 2; i++) launch(root, [-2.061, .011, -.812 + i * 1.71], .551);
  for (let i = 0; i < 3; i++) battery(root, [0, .476, -1.101 + i * .976], [1.068, .925, .814]);
  return root;
}

// A shipment of curved gate track. Each rib spans both lower shoes and
// stands clear of the load bed. Light and shadow pass through the frames.
function spareTrack(parent, z, r, index) {
  const p = group(parent, [0, -.866, z]);
  const angle = Math.PI / 15;
  // The forward rack holds two short replacement curves.
  for (let i = 0; i < 15; i++) {
    if (index === 0 && i >= 4 && i < 11) continue;
    const section = group(p, [0, 0, 0], [0, 0, (i - 7) * angle]);
    const length = 2 * r * Math.tan(angle / 2);
    pin(plate(section, m.steel, [0, r, 0], [length * 1.023, .54, .555]));
    const paint = (i + index) % 5 === 0 ? m.ivory : m.yellow;
    plate(section, paint, [0, r + .241, 0], [length * .897, .312, .681]);
    plate(section, m.blue, [0, r - .261, 0], [length * .683, .116, .632]);
    const d = fine(section);
    plate(d, m.ink, [0, r + .401, 0], [length * .59, .037, .374]);
    for (const s of sides) {
      plate(d, m.steel, [0, r + .438, s * .108], [length * .534, .052, .046]);
      plate(d, m.nickel, [s * length * .36, r + .422, 0], [.048, .064, .61]);
      plate(d, m.carbon, [0, r + .044, s * .322], [length * .77, .194, .092]);
    }
    if (!(i % 3)) {
      for (const s of sides) plate(section, m.amber, [0, r, s * .299], [length * .451, .061, .058]);
    }
  }
}

export function yard() {
  const root = new T.Group();
  jaws(root, 1.614, -.774, -3.197, 1.803, .539, .941);
  pin(box(root, m.carbon, [0, -.746, -3.199], [4.011, 1.39, 1.428]));
  pin(box(root, m.carbon, [0, -.642, 3.246], [5.829, 1.747, 1.632]));
  bridge(root, [0, .524, -3.446], [.869, .886, .777], '88');
  pin(box(root, m.yellow, [0, 1.112, -3.115], [.492, .627, .589]));
  mast(root, [.013, 1.363, -3.116], .496);
  drum(root, [0, .807, 3.11], 1.021, 2.949);
  // The lower command deck doubles as an enclosed transfer gallery.
  for (const s of sides) {
    pin(box(root, m.steel, [s * 1.318, -.659, -3.954], [1.328, 1.036, .159]));
    box(root, m.blue, [s * 1.318, -.493, -4.017], [1.113, .532, .101]);
    for (let j = 0; j < 7; j++) {
      plate(root, j % 3 ? m.lens : m.amber, [s * (.876 + j * .141), -.439, -4.073], [.084, .061, .023]);
    }
    rail(root, s * 1.969, -.062, -3.764, 1.024, .167);
    plate(root, m.yellow, [s * 2.899, -.601, 3.495], [.195, 1.377, .992]);
    for (let j = 0; j < 5; j++) {
      plate(root, m.carbon, [s * 3.001, -.114 - .233 * j, 3.489], [.051, .143, .807]);
    }
  }
  box(root, m.yellow, [0, -.642, -3.925], [1.28, 1.189, .237]);
  box(root, m.carbon, [0, -.642, -4.059], [.813, .812, .107]);
  ring(root, m.steel, [0, -.642, -4.116], .303, .061);
  for (const s of sides) {
    truss(root, s * .949, -.527, -3.314, 6.665, 1.376, .181, 10);
    truss(root, s * 3.344, -.843, -2.44, 4.881, .73, .208, 8);
    for (const z of [-2.323, 0, 2.323]) {
      pin(box(root, m.carbon, [s * 2.121, -.986, z], [2.859, .549, .481]));
    }
    battery(root, [s * 1.525, .377, -3.029], [1.032, .811, 1.224]);
    lamp(root, [s * 1.507, .789, -3.087], .217);
    for (const h of sides) {
      for (const x of [.871, 2.257]) drive(root, s * x, -.347 + h * .689, .661, 2.188);
    }
    mast(root, [s * 2.044, .552, 3.215], s < 0 ? .637 : .418);
    bays(root, s * 2.584, -.898, -1.644, 4, .822);
    for (let i = 0; i < 2; i++) {
      const x = s * (.68 + i * 1.461);
      cyl(root, m.ivory, [x, -1.58, .046], .425, 4.854, 'z', 10);
      for (const z of [-2.219, 0, 2.219]) cyl(root, m.honey, [x, -1.58, z], .468, .251, 'z', 10);
    }
    launch(root, [s * 2.127, 1.062, 2.568], .453);
  }
  // Inspection catwalks, load stops, and a service launch on the near rack.
  for (const s of sides) {
    pin(plate(root, m.steel, [s * 3.644, -.992, 0], [.48, .119, 4.917]));
    rail(root, s * 3.855, -.937, -2.439, 4.878, .143);
    for (let i = 0; i < 9; i++) {
      const z = -2.247 + i * .561;
      plate(root, m.ink, [s * 3.848, -.976, z], [.149, .164, .309]);
      plate(root, m.amber, [s * 3.93, -.969, z], [.039, .047, .124]);
    }
    rail(root, s * .898, .165, -2.423, 4.85, .158);
    plate(root, m.steel, [s * 1.153, .128, 0], [.591, .09, 5.213]);
    launch(root, [s * 1.169, .319, -1.795], .441);
  }
  pin(box(root, m.steel, [0, .056, -1.714], [1.835, .171, .821]));
  battery(root, [0, .454, -1.734], [.869, .688, .892], m.ivory);
  for (let i = 0; i < 4; i++) spareTrack(root, -1.935 + 1.29 * i, 3.327, i);
  for (let i = 0; i < 5; i++) battery(root, [0, -.791, -1.916 + .956 * i], [1.214, 1.335, .788]);
  return root;
}
