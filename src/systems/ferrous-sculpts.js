// Iron Bastion and its outposts. Dimensions are authored in plate units.
// The same cap profile, shoulder facets and rank badges recur across sites.
import * as T from 'three';
import { group, mesh, box, cyl, beam, basic, moving } from './freehold-kit.js';
import { bakePlace } from './rigged-places.js';
import { FERROUS } from './ferrous-paint.js';

const { iron, steel, dark, red, brass } = FERROUS;
const black = 0x101722, graphite = 0x47515f, pewter = 0x9099a4;
const warm = basic(0xffdb9a), signal = basic(0xff3236), ice = basic(0xade2ff);
const { PI, sin, cos } = Math;
const tau = 2 * PI, right = PI / 2, sides = [-1, 1];

export function bakeFerrousSculpt(kind, far) {
  const root = group();
  root.far = far;
  ({ station, gate, wreck, beacon, monument, anomaly })[kind](root);
  return bakePlace(root);
}

function block(p, m, x, y, z, w, h, d, rot) {
  return box(p, m, [x, y, z], [w, h, d], 0, rot);
}

function wheel(p, count, draw, offset = 0) {
  for (let i = 0; i < count; i++) draw(group(p, null, [0, offset + i * tau / count, 0]), i);
}

// Closed cross sections. Each side is its own plate with flat normals and
// UVs. Keeping the caps indexed avoids repeating the long edges at seams.
function course(p, m, profiles, pos, rot) {
  const v = [], uv = [], ix = [];
  const n = profiles[0].length;
  for (let k = 0; k < profiles.length; k++) {
    const path = profiles[k];
    const j = v.length / 3;
    if (k === 0 || k === profiles.length - 1) {
      for (let i = 0; i < n; i++) {
        v.push(...path[i]);
        uv.push(.5 + .5 * cos(i * tau / n), .5 + .5 * sin(i * tau / n));
      }
      for (let i = 1; i < n - 1; i++) ix.push(j, j + i + (k ? 1 : 0), j + i + (k ? 0 : 1));
    }
    if (k === 0) continue;
    const prev = profiles[k - 1];
    for (let i = 0; i < n; i++) {
      const a = v.length / 3, b = (i + 1) % n;
      v.push(...prev[i], ...path[i], ...path[b], ...prev[b]);
      uv.push(0,0, 0,1, 1,1, 1,0);
      ix.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  return mesh(p, geo, m, pos, rot);
}

// A forge cut removes all four corners in plan. The sloped upper edge
// throws a narrow reflection along the otherwise dark horizontal joints.
function armour(p, m, x, y, z, w, h, d, taper = 1, rot) {
  if (p.far && Math.max(w, h, d) < 1.5) return block(p, m, x, y, z, w, h, d, rot);
  function section(y, scale) {
    const a = w * scale / 2, b = d * scale / 2, c = .37 * Math.min(a, b);
    return [[-a+c,y,-b], [a-c,y,-b], [a,y,-b+c], [a,y,b-c],
      [a-c,y,b], [-a+c,y,b], [-a,y,b-c], [-a,y,-b+c]];
  }
  const edge = Math.min(h * .22, .06 * w, .06 * d);
  const profiles = [section(-h / 2, 1)];
  if (!p.far) profiles.push(section(h / 2 - edge, taper));
  profiles.push(section(h / 2, taper * (1 - edge / Math.max(w, d))));
  return course(p, m, profiles, [x,y,z], rot);
}

// One segment, with its front face toward +Z. The angular span always
// refers to the outer corners. Chords leave the apothem clear.
function sector(p, m, r1, r2, z, depth, span) {
  const s = sin(span / 2), c = cos(span / 2);
  const section = (t) => [[-s*r1,c*r1,t], [-s*r2,c*r2,t], [s*r2,c*r2,t], [s*r1,c*r1,t]];
  return course(p, m, [section(z - depth / 2), section(z + depth / 2)]);
}

function courseRing(p, m, inner, outer, z, depth, count, gap = 0) {
  for (let i = 0; i < count; i++) {
    sector(group(p, null, [0, 0, i * tau / count]), m, inner, outer, z, depth, tau / count - gap);
  }
}

function windows(p, x, y, z, width, count, h, lamp = warm) {
  const n = p.far ? Math.ceil(count / 3) : count;
  for (let i = 0; i < n; i++) {
    const dx = (i - (n - 1) / 2) * width / n;
    block(p, lamp, x + dx, y, z, width / n * (i % 3 ? .55 : .36), h, h * .66);
  }
}

// A pressed brass chevron beneath a single vertical bar.
function badge(p, y, z, size) {
  block(p, brass, 0, y + size * .19, z, size * .16, size * .64, size * .07);
  for (const s of sides) {
    block(p, brass, s * size * .205, y - size * .3, z, size * .55, size * .15, size * .07, [0,0,s * .62]);
  }
}

function aerial(p, x, y, z, h) {
  cyl(p, graphite, [x, y + .15*h, z], .11*h, .31*h, 'y', 8, .06*h);
  cyl(p, steel, [x, y + .6*h, z], .035*h, .75*h);
  cyl(p, brass, [x, y + .86*h, z], .055*h, .1*h);
  block(p, signal, x, y + h, z, .075*h, .1*h, .075*h);
}

// Iron Bastion. Four flag quarters alternate with the four open slips.
// The octagonal ward behind them encloses the scored parade ground.
function station(p) {
  const deck = group(p, null, [-right,0,0]);
  cyl(p, graphite, [0,-.64,0], 7.75, 1.9, 'y', 16, 7.92);
  cyl(p, dark, [0,-1.8,0], 5.65, 1.12, 'y', 16, 7.42);
  courseRing(deck, dark, 6.08, 8.75, .22, 3.55, 32);
  courseRing(deck, iron, 6.05, 8.73, 2, .43, 32, .01);
  courseRing(deck, graphite, 6.48, 8.57, 2.28, .18, 32, .014);
  courseRing(deck, pewter, 6.15, 6.42, 2.29, .17, 32, .009);
  courseRing(deck, dark, 6.96, 7.82, 2.41, .14, 32);
  courseRing(deck, iron, 6.99, 7.79, 2.5, .13, 32, .007);
  courseRing(deck, iron, 6.4, 8.53, -1.5, .39, 32, .01);
  courseRing(deck, dark, 2.18, 6.29, .28, .12, 32);
  courseRing(deck, iron, 2.26, 6.14, .34, .06, 32, .007);
  if (!p.far) {
    for (const r of [3.35, 5.55]) courseRing(deck, brass, r, r + .05, .38, .035, 32);
    courseRing(deck, graphite, 4.12, 5.42, .38, .04, 64, .006);
    courseRing(deck, dark, 7.18, 7.61, 2.58, .05, 64, .018);
  }
  wheel(p, 32, (part, i) => {
    const span = tau / 32, leg = group(part, null, [-right,0,0]);
    // Window trenches and interlocked skirts on both sides of the ward.
    sector(leg, i % 4 === 2 ? red : graphite, 8.57, 8.91, 1.21, .72, span - .01);
    sector(leg, iron, 8.61, 8.86, -.88, 1.02, span - .009);
    block(part, black, 0,.29,8.69, 1.59,1.08,.18);
    windows(part, 0,.54,8.79, 1.48,8,.075);
    windows(part, 0,.18,8.79, 1.48,8,.075);
    const inside = group(part, [0,0,6.08], [0,PI,0]);
    block(inside, black, 0,1.17,0, 1.18,1.12,.16);
    windows(inside, 0,1.38,.083, 1.08,6,.065);
    if (p.far) return;
    windows(inside, 0,1.04,.083, 1.08,6,.065);
    block(inside, iron, .56,1.17,.08, .09,1.68,.2);
    block(part, steel, 0,.38,8.8, 1.67,.055,.06);
    block(part, graphite, 0,2.47,8.22, 1.42,.23,.38);
    for (const s of sides) {
      block(part, iron, s*.81,.15,8.77, .11,2.88,.24);
      block(part, steel, s*.63,-.99,8.86, .056,.46,.04);
      block(part, brass, s*.47,2.59,8.22, .04,.03,.3);
    }
    for (let j = 0; j < 5; j++) {
      block(part, black, (j-2)*.18, 1.21,8.89, .098,.29,.065);
      block(part, steel, (j-2)*.17, 2.595,8.21, .082,.06,.32);
    }
    if (i % 4) {
      for (const r of [3.64,4.33,4.8,5.26]) {
        for (const s of sides) block(part, pewter, s*r*.042,.409,r, .17,.026,.29);
      }
    }
  });
  wheel(p, 8, (arm, i) => {
    block(arm, dark, 0,.42,4.13, .74,.04,3.76);
    block(arm, red, 0,.45,4.13, .42,.038,3.76);
    for (const s of sides) block(arm, brass, s*.27,.45,4.13, .046,.038,3.76);
    armour(arm, graphite, 0,-2.05,5.68, 1.5,.77,6.4);
    armour(arm, dark, 0,-.07,8.99, 3.72,3.86,3.07);
    armour(arm, graphite, 0,1.99,8.36, 3.31,.82,4.31,.92);
    armour(arm, iron, 0,2.3,8.36, 3.02,.55,4.19,.88);
    if (i % 2) slip(arm);
    else quarter(arm);
    // Eight ventral service locks between the radial beams. The canted
    // cheeks carry coolant slats and a line of approach lamps.
    const bay = group(arm,[0,-1.89,i%2?10.44:9.82],[PI,0,0]);
    armour(bay, graphite,0,.26,0,3.27,.69,2.87,.82);
    armour(bay, iron,0,.67,0,2.55,.29,2.11,.84);
    cyl(bay, dark,[0,.86,0],.88,.31,'y',8,.76);
    cyl(bay, brass,[0,1.05,0],.61,.115,'y',8,.53);
    cyl(bay, black,[0,1.13,0],.44,.15,'y',8,.39);
    for (const s of sides) {
      beam(bay, graphite,[s*.64,.24,1],[s*.29,.39,3.53],.14);
      block(bay, red,s*1.41,.52,0,.37,.17,1.94,[0,0,-s*.45]);
      if (p.far) continue;
      const cheek = group(bay,[s*1.03,.75,0],[0,0,-s*.31]);
      block(cheek, dark,0,0,0,.4,.22,1.51);
      for (let j=0; j<6; j++) {
        block(cheek, pewter,0,.142,(j-2.5)*.23,.33,.1,.109);
        block(bay, warm,s*.52,.82,(j-2.5)*.31,.093,.084,.086);
      }
      block(bay, steel,s*.17,1.221,0,.22,.047,.53);
    }
  });

  command(p);
  // A deep octagonal keel keeps the underflight view identifiable.
  for (const [y, r, h, paint] of [[-2.78,4.93,1.09,graphite],[-3.51,4.52,.6,dark],
    [-4.38,4.07,1.31,iron],[-5.09,3.58,.39,brass],[-5.59,3.24,.84,dark],
    [-6.36,2.89,.87,graphite],[-7.06,1.73,.66,iron],[-7.51,1.05,.43,black]]) {
    cyl(p, paint, [0,y,0], r*.91, h, 'y', 8, r).rotation.y = PI/8;
  }
  cyl(p, graphite,[0,-8.18,0],.48,1.07,'y',8,1.07);
  cyl(p, brass,[0,-8.77,0],.32,.19,'y',8,.47);
  aerial(group(p,[0,-8.79,0],[PI,0,0]),0,0,0,1.22);
  wheel(p, 8, (q) => {
    armour(q, graphite, 0,-3.8,3.89, 1.65,2.18,.92);
    block(q, red, 0,-3.8,4.36, .63,1.86,.08);
    block(q, dark, 0,-5.29,2.99, 1.94,.63,.28);
    windows(q, 0,-5.28,3.14, 1.76,7,.083);
    if (!q.far) {
      badge(q,-3.91,4.41,.48);
      for (const s of sides) {
        block(q, steel, s*.55,-3.8,4.33, .085,2.07,.1);
        beam(q, graphite, [s*1.23,-2.27,6.95],[s*.9,-4.73,3.14],.15);
        beam(q, pewter, [s*.53,-6.15,2.64],[s*.29,-7.26,1.44],.135);
        block(q, signal, s*.31,-7.25,1.58, .14,.13,.14);
      }
    }
  });
}

// Slip walls extend past a shadowed inner door. Lights lead up the apron.
function slip(p) {
  armour(p, dark, 0,-1.57,10.24, 4.07,.68,3.88);
  armour(p, iron, 0,-1.23,10.24, 3.85,.11,3.66);
  block(p, black, 0,.12,10.54, 3.48,2.69,.09);
  armour(p, graphite, 0,1.57,10.14, 4.1,.65,2.86);
  armour(p, steel, 0,1.88,10, 3.78,.23,2.78);
  armour(p, graphite, 0,2.66,8.64, 2.1,.27,4.07,.86);
  block(p, red, 0,2.81,8.64, .85,.07,3.7);
  for (const s of sides) {
    armour(p, iron, s*1.72,.19,10.36, .67,3.19,2.53);
    block(p, red, s*1.72,.21,11.63, .36,2.75,.072);
    block(p, signal, s*1.72,1.32,11.68, .22,.09,.055);
    // Recessed side access bay on the outer face of the slip.
    const side = group(p,[s*2.062,.14,10.31],[0,s*right,0]);
    block(side, graphite,0,0,0,1.98,2.45,.09);
    block(side, dark,0,-.14,.06,1.65,1.71,.13);
    block(side, red,0,.95,.05,1.98,.24,.07);
    if (!p.far) {
      for (const f of sides) {
        block(side, pewter,f*.85,-.14,.151,.078,1.83,.072);
        block(side, steel,f*.54,.95,.102,.072,.16,.081);
      }
      for (let j=0; j<6; j++) block(side, iron,0,.52-j*.26,.14,1.42,.14,.13,[-.3,0,0]);
      windows(side,0,-1.11,.075,1.64,7,.083);
    }
    block(p, brass, s*.82,-1.17,11.31, .06,.028,1.48);
    block(p, iron, s*.67,-.02,10.6, 1.27,2.18,.11);
    windows(p, s*.67,.65,10.67, 1.14,5,.081);
    if (p.far) continue;
    block(p, graphite, s*.67,-.15,10.68, .91,1.26,.09);
    for (let j = 0; j < 5; j++) {
      block(p, warm, s*1.07,-1.145,10.76+j*.29, .087,.065,.12);
      block(p, dark, s*.67,.24-j*.19,10.73, .7,.048,.09);
      block(p, iron, s*1.69,1.01-j*.48,11.69, .52,.065,.103);
    }
    aerial(p, s*1.43,1.95,10.73,1.22);
  }
  if (!p.far) {
    block(p, dark, 0,1.56,11.55, 2.88,.33,.15);
    windows(p, 0,1.58,11.63, 2.61,12,.087);
    for (let i=0; i<8; i++) block(p, graphite, 0,-1.16,10.74+i*.18, 1.49,.027,.075);
  }
}

// Paired long-range sensors sit in fixed armoured yokes on the four
// shoulders. Their apertures all face outward from the parade court.
function quarter(p) {
  armour(p, graphite, 0,-.18,10.26, 4.15,3.54,2.44);
  armour(p, iron, 0,1.36,10, 4.33,.59,3.67);
  armour(p, graphite, 0,1.93,9.96, 3.97,.7,3.53,.9);
  armour(p, iron, 0,2.34,9.83, 3.48,.42,3.26,.89);
  block(p, black, 0,-.31,11.47, 3.08,2.68,.15);
  block(p, iron, 0,-.31,11.58, 1.38,3.04,.24);
  block(p, red, 0,-.31,11.72, 1.15,2.93,.12);
  badge(p,-.18,11.78,.89);
  cyl(p, dark, [0,2.69,9.63], 1.51,.37,'y',16,1.39);
  cyl(p, brass, [0,2.91,9.63], 1.29,.095);
  armour(p, graphite, 0,3.32,9.63, 2.16,.79,2.06,.78);
  armour(p, pewter, 0,3.72,9.65, 1.67,.22,1.65);
  block(p, red, 0,3.84,9.65, .33,.04,1.55);
  for (const s of sides) {
    block(p, graphite, s*1.65,-.2,11.47, .34,2.98,.31);
    block(p, iron, s*1.24,3.19,9.75, .42,.75,1.26);
    block(p, graphite, s*.54,3.39,10.85, .6,.52,1.62);
    block(p, dark, s*.54,3.4,11.56, .49,.44,.38);
    block(p, warm, s*.54,3.4,11.76, .28,.15,.059);
    block(p, steel, s*.54,3.67,10.98, .34,.073,1.37);
    for (let i=0; i<(p.far ? 2 : 6); i++) windows(p,s*1.08,.74-i*.37,11.56,.64,3,.083);
    if (p.far) continue;
    const flank = group(p, [s*2.065,0,10.18], [0,s*right,0]);
    block(flank, dark, 0,-.22,0, 1.44,2.35,.1);
    for (let j=0; j<5; j++) {
      windows(flank, 0,.62-j*.38,.065,1.32,6,.091);
      block(flank, iron, 0,.46-j*.38,.095, 1.41,.082,.15);
    }
    for (let j=0; j<4; j++) block(p, steel, s*.54,3.41,10.59+j*.25,.603,.56,.063);
    aerial(p, s*1.12,2.57,7.45,1.58);
  }
}

function command(p) {
  // Repeated recessed galleries and red vertical escutcheons make the
  // tower read at both capital scale and from a landing approach.
  const levels = [[.37,2.17,5.22],[2.54,2.33,4.08],[4.87,1.96,3.13],[6.83,1.84,2.23]];
  for (const [index, [base, h, width]] of levels.entries()) {
    const z = width / 2, y = base + h / 2;
    armour(p, dark, 0,y,0, width,h+.08,width);
    armour(p, graphite, 0,y-.24,0, width+.12,h-.49,width+.12,.94);
    armour(p, iron, 0,base+h-.11,0, width+.11,.24,width+.11,.94);
    wheel(p, 4, (face) => {
      const front = z + .16;
      block(face, iron, 0,y,front, width*.34,h+.08,.42);
      block(face, red, 0,y,front+.22, width*.23,h-.1,.09);
      if (index < 3) badge(face, y, front+.27, width*.19);
      for (const s of sides) {
        block(face, steel, s*width*.15,y,front+.21, .079,h,.11);
        block(face, dark, s*.224*width,y-.15,z-.01, .19*width,h-.61,.23);
        windows(face,s*.235*width,base+h-.36,z+.015,.2*width,5,.072);
        windows(face,s*.22*width,y+.26,z+.12,.153*width,4,.071);
        if (face.far) continue;
        for (let j=0; j<3; j++) {
          windows(face,s*.22*width,y-.04-j*.29,z+.12,.153*width,4,.065);
          block(face, graphite,s*.22*width,y+.085-j*.29,z+.14,.17*width,.082,.08);
        }
        block(face, pewter, s*.31*width,y-.19,z+.081, .104,h-.48,.23);
      }
      const corner = group(face, null, [0,PI/4,0]);
      armour(corner, graphite, 0,y-.08,width*.56, width*.24,h+.11,.51,.9);
      block(corner, brass, 0,base+h-.35,width*.56+.24, width*.175,.12,.086);
      if (index === 1 || index === 3) aerial(corner,0,base+h-.08,width*.56,1.21);
      if (!p.far) {
        for (let i=0; i<3; i++) block(corner, iron, (i-1)*width*.059,y-.24,width*.56+.23, width*.038,h-.61,.19);
      }
    });
  }
  // The sensor wheel has a fixed axle. Its long louvres and small lamp
  // pairs stay in one rigid frame and rotate clear of the tower pinnacles.
  cyl(p, dark, [0,9.12,0], .74,1,'y',12,.57);
  cyl(p, steel, [0,10.08,0], .12,2.01);
  const a = moving(group(p,[0,9.93,0]), 'Watch');
  cyl(a, brass,[0,0,0],.47,.8);
  cyl(a, dark,[0,.32,0],.54,.12);
  for (const s of sides) {
    const wing = group(a, null, [0,s < 0 ? PI : 0,0]);
    armour(wing, iron, 1.18,0,0, 2.05,.83,.59);
    block(wing, dark, 1.26,0,.29, 1.58,.67,.085);
    block(wing, red, 2.17,0,0, .24,.81,.56);
    block(wing, steel, 1.29,.445,0, 1.93,.071,.52);
    block(wing, signal, 2.31,.13,0, .09,.19,.22);
    windows(wing,1.2,.19,.34,1.42,8,.065);
    if (!p.far) {
      for (let i=0; i<10; i++) block(wing, brass,.57+i*.147,-.09,.34,.046,.39,.12);
    }
  }
}

// A translucent energy surface. Neither field writes depth, and all motion
// is tied to its pose so a paused field never advances in the shader.
function energy(p, v, rgb, ix) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  mesh(p, g, basic(0xffffff, .99));
}

function wake(p) {
  const rows = p.far ? 13 : 44, n = p.far ? 64 : 156;
  const v = [], color = [], ix = [];
  // Thin layers of blue ice catch light near the rim, leaving a clear
  // sightline down the centre. Bake a spiral into the emission gradient.
  for (let j=0; j<=rows; j++) {
    const r = .74 + 2.49 * j / rows, t = j / rows;
    for (let i=0; i<n; i++) {
      const a = tau * i / n;
      const twist = a - r * 1.77 + .12 * sin(5*a + 7*r) + .05 * cos(17*a - 3*r);
      const eddy = .5 + .26*sin(5*twist) + .17*sin(11*twist) + .07*cos(23*twist);
      const line = Math.max(0, cos(6*twist + 1.6*cos(7*a - 4*r)));
      const value = t*t * (.026 + .105*eddy + .19*eddy*line**5) + .46 * t**13;
      v.push(r*cos(a), r*sin(a), .4*(t-1));
      color.push((.16+.38*t)*value, (.52+.26*t)*value, value);
      const l = j*n+i, k = j*n+(i+1)%n;
      if (j) ix.push(l-n, l, k, k, k-n, l-n);
    }
  }
  energy(p,v,color,ix);
  for (let i=0; i<(p.far ? 18 : 76); i++) {
    const a = i*2.39996, r = 2.54 + .58*cos(i*1.575);
    block(p, basic(0xc4ebff,.37), r*cos(a),r*sin(a),.28*cos(i),
      .012, i % 5 ? .042 : .12,.019,[0,0,a-.18]);
  }
}

function gate(p) {
  const rotor = moving(group(p), 'Governor');
  wake(moving(group(p), 'Wake'));
  // At 48 facets the inner chord lies 3.203 units from the centre.
  // All the way around, the race and its detents clear the bore.
  courseRing(rotor, black, 3.21,3.58,0,1.98,48);
  courseRing(p, dark, 3.54,5.12,0,2.24,32);
  for (let i=0; i<48; i++) {
    const c = group(rotor,null,[0,0,i*tau/48]);
    sector(c, i % 4 ? graphite : brass,3.215,3.56,0,2.21,tau/48-.006);
    for (const s of sides) {
      const face = group(c,null,[0,s < 0 ? PI : 0,0]);
      block(face, ice, 0,3.263,1.117,.398,.058,.047);
      block(face, i%4 ? steel : red, 0,3.424,1.13,.378,.182,.08);
      if (i%4 === 0) block(face, ice, 0,3.42,1.18,.24,.088,.051);
      if (p.far) continue;
      block(face, dark, 0,3.43,1.18,.061,.136,.041);
      block(face, ice, 0,3.224,.65,.19,.032,.31);
    }
  }
  for (let i=0; i<32; i++) {
    const q = group(p,null,[0,0,i*tau/32]);
    sector(q, graphite, 3.58,5.32,0,2.35, tau/32-.006);
    sector(q, i % 4 ? iron : graphite, 4.82,5.35,0,2.48,tau/32-.014);
    if (!p.far) {
      block(q, dark,0,5.34,0,.85,.067,1.85);
      for (let j=0; j<7; j++) block(q, iron,0,5.38,(j-3)*.24,.78,.07,.093);
    }
    for (const s of sides) {
      const f = group(q,null,[0,s<0? PI : 0,0]);
      sector(f, pewter,3.59,3.71,1.23,.18,tau/32-.005);
      sector(f, black,3.74,4.15,1.175,.11,tau/32-.004);
      windows(f,0,3.934,1.24,.65,5,.069);
      sector(f, brass,4.09,4.15,1.24,.1,tau/32-.012);
      sector(f, i%4 ? iron : steel,4.18,4.94,1.32,.32,tau/32-.013);
      block(f, dark,0,4.55,1.477,.51,.32,.06);
      block(f, i % 4 ? graphite : red,0,4.56,1.505,.46,.25,.05);
      if (p.far) continue;
      for (const side of sides) {
        block(f, steel, side*.34,4.54,1.49,.043,.55,.061,[0,0,-side*.093]);
        block(f, brass, side*.3,4.82,1.499,.045,.053,.07);
      }
      for (let j=0; j<4; j++) block(f, dark,(j-1.5)*.09,4.56,1.536,.045,.152,.04);
      windows(f,0,5.093,1.25,.65,5,.056);
    }
  }
  for (const s of sides) {
    const q = group(p,null,[0,s < 0 ? PI : 0,0]);
    armour(q, graphite,6.25,0,0, 4.28,1.42,2.66,.95);
    armour(q, iron,6.25,.47,0, 4.17,.73,2.49,.88);
    armour(q, dark,7.73,0,0, 1.45,1.98,2.79);
    armour(q, iron,7.73,.57,0, 1.53,.93,2.84,.9);
    armour(q, graphite,7.73,1.17,0, 1.1,.39,1.68,.7);
    armour(q, pewter,7.73,1.92,0, .66,1.29,.86,.55);
    aerial(q,7.73,2.56,0,1.1);
    for (const side of sides) {
      const f = group(q,null,[0,side < 0 ? PI : 0,0]);
      const x = side;
      block(f, dark,x*5.77,0,1.34,2.74,1.04,.31);
      block(f, iron,x*5.77,0,1.54,2.45,.93,.29);
      block(f, red,x*5.77,0,1.7,2.36,.22,.067);
      windows(f,x*5.77,.27,1.697,2.18,11,.081);
      block(f, graphite,x*7.73,-.06,1.39,1.09,1.59,.31);
      block(f, red,x*7.73,0,1.56,.66,1.21,.08);
      badge(group(f,[x*7.73,0,0]),.09,1.61,.5);
      if (p.far) continue;
      for (let j=0; j<5; j++) {
        block(f, dark,x*(4.71+.51*j),0,1.74,.064,1.13,.13);
        block(f, steel,x*(4.71+.51*j),-.28,1.83,.067,.31,.11);
      }
      block(f, red,x*7.73,1.83,.39,.13,1.04,.055,[.13,0,0]);
      windows(f,x*7.73,.67,1.57,.85,6,.069);
      for (const a of sides) aerial(f,x*(7.73+a*.5),.98,.72,.85);
    }
    // Upper and lower keystones have long red recognition panels.
    const k = group(p,null,[0,0,s<0?PI:0]);
    armour(k, graphite,0,4.99,0,1.65,2.36,3.47,.61);
    armour(k, iron,0,6.19,0,1.12,.47,2.32,.77);
    for (const side of sides) {
      const f = group(k,null,[0,side<0?PI:0,0]);
      block(f, iron,0,4.93,1.61,.91,2.37,.44,[.27,0,0]);
      block(f, red,0,4.93,1.86,.57,2.16,.092,[.27,0,0]);
      badge(group(f,[0,4.68,1.842],[.27,0,0]),0,0,.43);
      for (const a of sides) {
        block(f, brass,a*.36,4.93,1.84,.05,2.25,.1,[.27,0,0]);
        if (!p.far) {
          block(f, iron,a*.56,4.53,1.65,.13,1.57,.37);
          for (let j=0; j<5; j++) block(f,warm,a*.56,4.11+j*.22,1.84,.074,.056,.04);
        }
      }
    }
  }
  aerial(p,0,6.31,0,1.06);
  for (const s of sides) {
    aerial(p,s*.46,6.23,.13,.72);
    dockingFork(group(p,null,[0,s<0?PI:0,0]));
  }
  const south = group(p,[0,-6.29,0],[PI,0,0]);
  armour(south, graphite, 0,.42,0,.93,1.09,1.65,.45);
  aerial(south,0,.92,0,.77);
}

// Docking forks project fore and aft. A clear slot divides their tapered
// arms, with guide lights along the inner faces.
function dockingFork(p) {
  for (const s of sides) {
    const arm = group(p,[s*.77,-5.19,.82],[.38,s*.43,0]);
    armour(arm,graphite,0,0,.57,1.03,1.06,1.53,.87);
    armour(arm,iron,0,0,1.74,.81,.73,2.37);
    armour(arm,dark,0,0,2.86,.66,.59,.69,.84);
    block(arm,red,0,.38,1.83,.39,.067,1.78);
    block(arm,brass,0,-.374,1.86,.16,.076,1.64);
    block(arm,signal,0,0,3.22,.24,.21,.093);
    beam(p, graphite,[s*2.18,-4.17,.45],[s*1.56,-5.87,2.56],.135);
    if (p.far) continue;
    for (let j=0; j<6; j++) {
      block(arm,pewter,0,-.35,1.14+.29*j,.64,.12,.093);
      block(arm,warm,-s*.41,0,1.14+.29*j,.055,.11,.11);
    }
  }
}

// The broken fore and aft sections of a line escort. The missing bay
// exposes deck ends and trusses. Tilt and torn plates convey the loss
// without giving this derelict power or running an idle animation.
function wreck(p) {
  const bow = group(p, [1,-.37,1.54], [.1,.76,-.36]);
  const stern = group(p, [-1.35,.52,-1.18], [-.17,1.03,.49]);
  for (const [side, ship] of [[1,bow],[-1,stern]]) {
    const body = group(ship,[0,0,side*3.02]);
    armour(body, black,0,0,0,4.32,2.85,6.11,.87);
    for (let i=0; i<4; i++) {
      const section = group(body,[0,0,side*(i-1.5)*1.48]);
      armour(section, i===0 ? graphite : iron,0,.15,0,4.54,2.69,1.38,.84);
      // Fractured keel and rescue-lock shutters under the plating.
      const belly = group(section,[0,-1.34,0],[PI,0,0]);
      armour(belly, graphite,0,.27,0,3.86,.74,1.32,.58);
      armour(belly, dark,0,.65,0,1.67,.38,1.36,.81);
      block(belly,i===1 ? red : iron,0,.84,0,.93,.099,1.17);
      if (!p.far) {
        for (const s of sides) {
          const slant = group(belly,[s*1.38,.45,0],[0,0,-s*.73]);
          block(slant,dark,0,0,0,.73,.15,.83);
          for (let j=0; j<4; j++) block(slant,pewter,0,.1,(j-1.5)*.186,.55,.078,.083);
          block(belly,graphite,s*.224,.91,0,.29,.071,.83);
        }
      }
      armour(section, pewter,0,1.57,0,3.63,.28,1.29,.88);
      block(section,red,0,1.72,0,.69,.067,1.26);
      for (const s of sides) {
        const cheek = group(section, [s*2.1,0,0], [0,s*right,0]);
        block(cheek, dark,0,0,0,1.43,.76,.33);
        block(cheek, graphite,0,.04,.17,1.22,.54,.16);
        if (p.far) continue;
        block(cheek, i===1 ? red : steel,0,.04,.25,1.09,.21,.06);
        if (i===2) windows(cheek,0,.27,.263,.79,4,.079);
        for (let j=0; j<5; j++) {
          block(section,dark,s*1.07,1.718,(j-2)*.22,.64,.049,.097);
          block(cheek,dark,(j-2)*.22,.66,-.055,.086,.29,.086);
        }
      }
    }
    const breakFace = group(ship,[0,0,0],[0,side>0?PI:0,0]);
    for (let i=0; i<6; i++) {
      const z = .25 + .28*sin(i+side);
      block(breakFace,i%2?dark:graphite,0,-1.31+i*.48,z,3.59,.11,.92,[0,.21*cos(i),.06*sin(2*i)]);
    }
    for (let i=0; i<13; i++) {
      const a = i*tau/13, r = 1.42 + .17*cos(13+i);
      const end = [1.38*r*cos(a),r*sin(a),.34+.65*(1+sin(3*i+side))];
      beam(breakFace,i%3 ? graphite : steel,[1.89*cos(a),1.35*sin(a),-.58],end,.079);
      if (p.far) continue;
      beam(breakFace,dark,[1.79*cos(a+.49),1.26*sin(a+.49),-.29],end,.058);
      block(breakFace, i%4 ? iron : red, 1.9*cos(a),1.42*sin(a),.26,
        .51,.105,.74+.43*sin(i),[.3,cos(i+side)*.48,a+right]);
      if (i%3 === 0) block(breakFace,signal, ...end, .11,.12,.11);
    }
  }
  armour(bow, graphite,0,.06,6.02,4,2.61,1.09,.84);
  armour(bow, iron,0,.03,6.53,3.34,2.17,.78,.88);
  block(bow, red,0,.01,6.93,1.03,2.03,.092);
  badge(bow,.15,6.99,.88);
  for (const s of sides) {
    block(bow,black,s*1.01,.09,6.92,.75,.26,.081);
    block(bow,signal,s*1.01,.09,6.98,.36,.074,.05);
    block(bow,pewter,s*1.01,.47,6.92,.69,.44,.13);
    block(bow,graphite,s*1.01,-.48,6.92,.69,.54,.13);
    for (const h of sides) {
      cyl(stern,graphite,[s*.98,h*.67,-6.18],.68,.75,'z');
      cyl(stern,steel,[s*.98,h*.67,-6.56],.59,.13,'z');
      cyl(stern,black,[s*.98,h*.67,-6.68],.48,.17,'z');
    }
  }
  armour(stern,graphite,0,2,-2.91,2.75,.89,2.41,.78);
  armour(stern,iron,0,2.69,-2.93,1.99,.62,1.54,.8);
  block(stern,black,0,2.71,-2.17,1.46,.18,.23);
  if (!p.far) {
    beam(stern,dark,[0,2.91,-3.18],[.77,4.01,-3.39],.095);
    beam(stern,steel,[.75,3.99,-3.39],[1.54,4.29,-3.59],.035);
  }
  for (let i=0; i<(p.far?12:53); i++) {
    const r = 2.4+3.3*(.5+.5*sin(i*1.272)), a = 2.4*i;
    block(p,i%8 ? i%3 ? graphite : iron : red, r*cos(a),r*sin(a),-r*cos(a)+.63*sin(i),
      .17+.14*cos(i),.14+.09*sin(i),.29+.27*sin(i*.91),[i,a,r]);
  }
}

// Fleet rendezvous beacon. A trussed spindle holds two back-to-back
// lanterns. Only their horizontal fan sweeps the approach plane.
function beacon(p) {
  cyl(p,dark,[0,-1.08,0],.74,9.22,'y',8,.59);
  for (const y of [-4.73,-1.71,1.61,3.61]) {
    cyl(p,graphite,[0,y,0],1.53,.78,'y',8,1.33);
    cyl(p,brass,[0,y+.39,0],1.28,.12,'y',8);
  }
  cyl(p,iron,[0,-5.48,0],.5,.85,'y',8,1.33);
  cyl(p,steel,[0,-6.08,0],.19,.53,'y',8,.59);
  cyl(p,signal,[0,-6.41,0],.13,.21);
  wheel(p,4,(q) => {
    armour(q,graphite,0,-1.64,1.04,.91,6.37,.75,.79);
    block(q,iron,0,-1.31,1.35,.72,5.35,.24);
    block(q,red,0,-1.36,1.48,.34,5.18,.09);
    badge(q,.12,1.54,.29);
    beam(q,iron,[0,-3.6,1.15],[0,1.2,2.45],.21);
    armour(q,dark,0,1.03,2.33,.78,1.36,.87);
    armour(q,steel,0,1.65,2.29,.81,.48,.94,.88);
    block(q,red,0,1.07,2.775,.43,.63,.093);
    block(q,signal,0,1.95,2.31,.41,.17,.38);
    if (q.far) return;
    for (let i=0; i<8; i++) {
      const a = group(q,[0,-3.21+i*.53,1.46+i*.145],[.265,0,0]);
      block(a,graphite,0,0,0,.57,.21,.48);
      block(a,brass,0,0,.25,.33,.095,.04);
    }
    for (const s of sides) {
      beam(q,graphite,[s*.33,-1.82,1.46],[s*.33,1.15,2.43],.046);
      beam(q,steel,[s*.4,-4.48,1.14],[s*.4,1.48,1.14],.062);
      block(q,warm,s*.28,-1.12,1.48,.078,2.23,.058);
    }
    windows(q,0,1.58,2.74,.63,4,.081);
  });
  const a = moving(group(p,[0,2.57,0]), 'Sweep');
  cyl(a,dark,[0,0,0],1.13,1.08);
  for (const s of sides) {
    const lamp = group(a,null,[0,s<0?PI:0,0]);
    armour(lamp,iron,0,0,1.13,1.56,1.06,1.36);
    block(lamp,black,0,0,1.79,1.19,.84,.17);
    block(lamp,warm,0,0,1.92,.89,.54,.14);
    if (!p.far) {
      for (let i=-2; i<=2; i++) block(lamp,brass,i*.21,0,2,.046,.69,.059);
    }
    const fan = new T.CylinderGeometry(.17,1.31,5.22,16,1,true);
    fan.rotateX(-right);
    fan.scale(1,.25,1);
    const uv = fan.attributes.uv;
    const c = [];
    for (let i=0; i<uv.count; i++) c.push(uv.getY(i), .51*uv.getY(i), .132*uv.getY(i));
    fan.setAttribute('color',new T.Float32BufferAttribute(c,3));
    mesh(lamp,fan,basic(0xffffff,.31),[0,0,4.55]);
  }
  cyl(p,iron,[0,4.31,0],1.36,.89,'y',8,.72);
  aerial(p,0,4.65,0,2.23);
  if (!p.far) wheel(p,4,(q)=>aerial(q,0,4.31,.78,1.04));
}

// The guard of honour. The ship's service medal appears on both sides of
// a freestanding compass rose. Names run along four pairs of swept vanes.
function monument(p) {
  cyl(p, dark, [0,0,0], 1.84, 1.52, 'z', 12);
  for (const s of sides) {
    const face = group(p, null, [0,s<0?PI:0,0]);
    cyl(face, graphite, [0,0,.81], 1.92,.34,'z',12);
    cyl(face, brass, [0,0,1.04], 1.71,.22,'z',12);
    cyl(face, dark, [0,0,1.19], 1.47,.13,'z',12);
    cyl(face, red, [0,0,1.27], 1.33,.14,'z',12);
    badge(face,0,1.36,2.02);
    for (let i=0; i<12; i++) {
      const a = tau*i/12;
      block(face,warm,1.57*cos(a),1.57*sin(a),1.156,.088,.088,.068,[0,0,a]);
    }

    // Opposed, tapered axial spines. Open braces form a deep V when
    // passing above or below the memorial.
    const spine = group(p, null, [0,0,s<0?PI:0]);
    armour(spine, graphite, 0,2.11,0, 1.25,1.36,1.58,.73);
    armour(spine, iron, 0,3.86,0, .94,2.36,1.23,.34);
    armour(spine, brass, 0,5.12,0, .36,.46,.43,.38);
    block(spine, warm, 0,5.39,0,.092,.129,.13);
    for (const z of sides) {
      block(spine, red, 0,2.25,z*.68,.53,.91,.13,[-z*.16,0,0]);
      beam(spine, brass, [0,2.66,z*.627],[0,4.98,z*.22],.048);
      beam(spine, steel, [0,1.53,z*.91],[0,2.81,z*1.25],.088);
      beam(spine, iron, [0,2.81,z*1.25],[0,4.46,z*.28],.091);
      if (!p.far) {
        for (let j=0; j<3; j++) block(spine, brass, 0,2.09+j*.17,z*(.77-j*.026),.36,.053,.076);
      }
    }

    for (const sign of sides) {
      // A red central blade on each wing, edged by polished steel.
      const wing = group(p,[s*1.08,sign*.85,0],[0,0,-s*(right-sign*.47)]);
      armour(wing, graphite, 0,1.93,0, 1.03,4.11,1.49,.31);
      armour(wing, brass, 0,4.08,0, .35,.56,.52,.34);
      block(wing, warm, 0,4.41,0,.11,.14,.13);
      for (const z of sides) {
        const panel = group(wing,[0,1.96,z*.497],[-z*.126,0,0]);
        block(panel, red,0,0,0,.32,3.67,.071);
        if (!p.far) {
          for (let i=0; i<12; i++) block(panel, brass,0,i*.245-1.38,z*.04,.23-.017*(i%4),.044,.038);
          beam(wing, steel,[-.39,.39,z*.707],[-.16,3.46,z*.305],.032);
          beam(wing, steel,[.39,.39,z*.707],[.16,3.46,z*.305],.032);
        }
      }
      const finger = group(p, [s*1.49,sign*.37,0], [0,0,-s*(right-sign*.27)]);
      armour(finger, iron,0,1.27,0,.51,2.86,.78,.37);
      if (!p.far) {
        armour(finger,brass,0,2.61,0,.22,.26,.4,.66);
        beam(p,graphite,[s*2.96,sign*.79,0],[s*3.66,sign*2.08,0],.072);
      }
      // Partial arcs leave a gap between the upper and lower honours.
      for (let i=0; i<4; i++) {
        const arc = group(p,null,[0,0,-s*(sign>0?0:PI)+s*sign*(.15+i*.259)]);
        sector(arc, graphite,2.54,2.91,0,.56,.267);
        if (!p.far) {
          sector(arc,brass,2.63,2.77,0,.61,.231);
          sector(arc,steel,2.8,2.93,0,.59,.199);
        }
      }
    }
  }
}

// Six inward-facing magnets suspend the fault. Two opposed polar spindles
// carry the four equatorial pylons on diagonal trusses, leaving the glow
// clearly visible through the open faces of the octahedron.
function anomaly(p) {
  for (const s of sides) {
    const pole = group(p,null,[0,0,s<0 ? PI : 0]);
    cyl(pole, signal, [0,3.04,0], .63,.17);
    cyl(pole, dark, [0,3.31,0], .86,.42,'y',8,1.07);
    cyl(pole, iron, [0,3.89,0], 1.08,.84,'y',8,.89);
    cyl(pole, brass, [0,4.36,0], .82,.19,'y',8,.76);
    cyl(pole, graphite, [0,4.83,0], .77,.85,'y',8,.25);
    aerial(pole,0,5.12,0,.84);
    if (!p.far) wheel(pole, 8, (part) => {
      block(part,red,0,3.87,.91,.32,.75,.1,[-.23,0,0]);
      block(part,warm,0,3.87,.98,.083,.41,.067,[-.23,0,0]);
    },PI/8);
  }
  wheel(p,4,(q) => {
    armour(q, graphite, 0,0,4.07, 1.84,2.01,1.7);
    block(q, red,0,0,4.94,1.21,1.72,.13);
    badge(q,0,5,1.02);
    cyl(q,dark,[0,0,3.26],.75,.47,'z',8,.92);
    cyl(q,signal,[0,0,2.97],.54,.17,'z');
    for (const s of sides) {
      const strut = group(q,null,[0,0,s<0?PI:0]);
      armour(strut, iron,0,1.14,4.01,1.56,.72,1.51,.64);
      armour(strut, graphite,0,1.64,3.88,.94,.48,.92,.77);
      // Triangle braces alternate between plate and truss on the long edge.
      for (const x of sides) {
        beam(strut, graphite,[x*.46,1.23,4.12],[x*.42,3.95,.35],.143);
        beam(strut, steel,[x*.42,1.21,3.56],[x*.32,3.51,.29],.069);
        block(strut,warm,x*.47,1.14,4.63,.13,.16,.12);
        if (!p.far) {
          for (let i=0; i<6; i++) {
            const t = i/6;
            beam(strut, i%3 ? iron : brass,[x*.49,1.39+2.49*t,4.03-3.36*t],
              [x*.42,1.36+2.33*t,3.34-3.07*t],.062);
          }
        }
      }
      if (!p.far) {
        const mount = group(strut,[0,2.72,2.15],[-.94,0,0]);
        block(mount,dark,0,0,0,1.16,.98,.39);
        block(mount,red,0,0,.19,.67,.83,.081);
        for (let j=0; j<4; j++) block(mount,signal,0,(j-1.5)*.18,.23,.39,.083,.055);
        // Only one cheek on each half, opposite after the 180° turn.
        block(strut, iron,.89,0,4.04,.11,1.42,.74);
        for (let i=0; i<5; i++) block(strut,black,.94,.51-i*.26,4.04,.117,.136,.59);
      }

    }
  },PI/4);

  const arc = moving(group(p,[0,.29,0]),'Arc');
  const v = [], rgb = [], ix = [], steps = p.far ? 32 : 92, layers = p.far ? 10 : 27;
  for (let j=0; j<=layers; j++) {
    const t = j/layers, y = 5*t - 2.5;
    for (let i=0; i<steps; i++) {
      const a = tau*i/steps;
      const curl = a - 2.14*t - .16*sin(7*a+12*t);
      const heat = .5 + .5*cos(5*curl-7*t);
      const r = sin(t*PI) * (1.55 + .42*sin(3*curl) + .14*sin(8*a+12*t));
      const light = .052 + .29*heat**5 + .41*Math.max(0,cos(13*curl+4*t))**8;
      v.push(r*cos(a),y,r*sin(a));
      rgb.push(light,light*heat**2*.47,light*(1-heat)*.26);
      const l = j*steps+i, k = j*steps+(i+1)%steps;
      if (j) ix.push(l-steps,l,k,k,k-steps,l-steps);
    }
  }
  energy(arc,v,rgb,ix);
  for (let i=0; i<3; i++) {
    const loop = new T.TorusGeometry(2.47,.03,4,p.far ? 24 : 72,1.45*PI);
    mesh(arc,loop,basic(0xff8864,.57),null,[i*1.05,.4*i,.83*i]);
  }
}
