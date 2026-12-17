// The survey bus survived a thousand generations of copying. Even the
// foundry and gate use its ten-sided instruments and replaceable gores.
import * as T from 'three';
import { group, moving, mesh, box, ball, cyl, beam, mark, basic } from './freehold-kit.js';
import { bakePlace } from './rigged-places.js';
import { ASSEMBLY } from './assembly-paint.js';

const { ivory, chalk, sand, orange, rust, carbon, ink, steel, silver } = ASSEMBLY;
const teal = basic(ASSEMBLY.teal), ice = basic(ASSEMBLY.ice), lens = basic(ASSEMBLY.lens);
const amber = basic(0xffa344);
const { sin, cos, PI } = Math, tau = 2 * PI, right = PI / 2, sides = [-1, 1];

export function bakeAssemblySculpt(kind, far) {
  const root = group();
  root.far = far;
  ({ station, gate, wreck, beacon, monument, anomaly })[kind](root);
  return bakePlace(root);
}

function radial(p, n, draw, offset = 0) {
  for (let i = 0; i < n; i++) draw(group(p, null, [0, offset + tau*i/n, 0]), i);
}

// Turn a closed section around Y. A short arc makes a removable armoured
// panel, capped on both sides so the inner wall shows through a rupture.
function turn(p, finish, profile, n = 40, arc = tau) {
  const steps = p.far ? Math.max(1, Math.ceil(n/2)) : n;
  const xyz = [], uv = [], indices = [];
  function vertex([r, y], i, v) {
    const a = arc*(i/steps - .5);
    xyz.push(r*sin(a), y, r*cos(a));
    uv.push(i/steps, v);
  }
  for (const [j, point] of profile.entries()) {
    const next = (j+1)%profile.length;
    for (let i = 0; i <= steps; i++) {
      vertex(point, i, j/profile.length);
      vertex(profile[next], i, (j+1)/profile.length);
      const k = xyz.length/3-4;
      if (i) indices.push(k,k+2,k+3, k+3,k+1,k);
    }
  }
  if (arc < tau) {
    for (const end of [0, steps]) {
      const k = xyz.length/3;
      for (const [j, point] of profile.entries()) {
        vertex(point, end, j/profile.length);
        if (j >= 2) indices.push(k, k+j-(end ? 0 : 1), k+j-(end ? 1 : 0));
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return mesh(p, g, finish);
}

function band(p, m, r, y, w, h, n, arc) {
  const a = y - h/2, b = y + h/2;
  return turn(p, m, [[r-w,a], [r,a], [r,b], [r-w,b]], n, arc);
}

// A recessed pupil, a hot inner reticle and a crescent of reflected sky.
// The same assembly looks out of the oldest shell and the newest courier.
function eye(p, pos, r, rot) {
  const q = group(p, pos, rot);
  q.scale.setScalar(r);
  cyl(q, carbon, [0,0,0], 1, .48, 'z', 12, .88);
  cyl(q, ink, [0,0,.24], .71, .17, 'z');
  const bezel = group(q, null, [right,0,0]);
  band(bezel, silver, .87, .24, .17, .14, 32);
  ball(q, lens, [0,0,.3], [.61,.61,.17]);
  band(bezel, teal, .48, .442, .108, .054, 32);
  cyl(q, ink, [0,0,.48], .347, .048, 'z');
  cyl(q, teal, [0,0,.515], .177, .036, 'z');
  ball(q, ice, [-.086,.073,.533], .097);
  if (p.far || r < .5) return;
  band(bezel, carbon, .665, .32, .06, .06, 32);
  band(bezel, ice, .57, .416, .038, .03, 10, 1.4).rotation.y = -.76;
  radial(bezel, 12, (g,i) => box(g, i%3 ? steel : orange, [0,.31,.83], [.062,.067,.24]));
}

function needles(p, pos, h) {
  const q = group(p, pos);
  q.scale.setScalar(h);
  cyl(q, carbon, [0,.09,0], .12, .24, 'y', 8, .062);
  for (const [x,t] of [[0,1],[-.12,.72],[.115,.58]]) {
    box(q, silver, [x,t/2,0], [.022,t,.022]);
    box(q, teal, [x,t,0], [.032,.05,.032]);
    if (p.far) continue;
    box(q, steel, [x,t*.235,0], [.048,t*.55,.048]);
    box(q, orange, [x,t*.51,0], [.054,.065,.054]);
    beam(q, carbon, [0,.07,0], [x,t*.42,0], .014);
  }
}

// Printer cell in units of one module radius, stacking pitch 1.12.
function cell(p, pos, size, serial, cap = true) {
  const q = group(p, pos, [0, serial*.63, 0]);
  q.scale.setScalar(size);
  cyl(q, steel, [0,0,0], .73, 1.1, 'y', 10);
  cyl(q, carbon, [0,.07,0], 1, .61, 'y', 10);
  cyl(q, serial%5 ? ivory : sand, [0,.32,0], 1.055, .31, 'y', 10, .91);
  cyl(q, serial%4 ? sand : orange, [0,-.21,0], .88, .19, 'y', 10, 1.02);
  if (cap) cyl(q, ink, [0,.48,0], .77, .07, 'y', 10);
  radial(q, 5, (g,i) => {
    box(g, i===0 ? orange : ivory, [0,.056,.944], [.52,.43,.19]);
    box(g, ink, [0,.063,1.04], [.41,.212,.038]);
    box(g, i===0 ? amber : teal, [0,.07,1.06], [.27,.087,.02]);
    if (p.far) return;
    if (cap) box(g, steel, [0,.276,.991], [.37,.072,.12]);
    if (cap) box(g, silver, [0,-.336,.764], [.33,.27,.12]);
    box(g, carbon, [0,.071,1.08], [.038,.12,.024]);
    const link = group(g, null, [0,.61,0]);
    box(link, silver, [0,.015,.967], [.21,.32,.049]);
    box(link, ink, [0,.004,.994], [.14,.18,.02]);
  });
  if (p.far || !cap) return;
  band(q, serial%2 ? silver : orange, .69, .52, .053, .045, 20);
  cyl(q, steel, [0,.52,0], .49, .073, 'y', 10);
  cyl(q, carbon, [0,.561,0], .31, .024, 'y', 10);
  cyl(q, teal, [0,.576,0], .118, .018, 'y', 8);
}

// A first-generation inspection daughter with a singular eye and four
// radial thrusters. The little alignment marks all face the same direction.
function daughter(p, pos, r, rot) {
  const q = group(p, pos, rot);
  q.scale.setScalar(r);
  cyl(q, ivory, [0,0,0], .73, 1.2, 'z');
  cyl(q, carbon, [0,0,.59], .64, .29, 'z');
  ball(q, teal, [0,0,.75], [.42,.42,.19]);
  if (p.far || r < .25) return;
  cyl(q, orange, [0,0,-.41], .76, .19, 'z');
  cyl(q, steel, [0,0,-.75], .54, .34, 'z', 8, .41);
  cyl(q, ice, [0,0,-.936], .29, .05, 'z');
  radial(group(q,null,[right,0,0]), 4, (g,i) => {
    box(g, carbon, [0,0,.84], [.33,.34,.64]);
    cyl(g, i ? sand : orange, [0,0,1.2], .21,.82);
    cyl(g, ice, [0,.417,1.2], .12,.047);
  }, .77);
}


// A cracked survey sphere. Split its skin along a wandering meridian so
// the viewer can follow the teal conduits between plates of different ages.
function shell(p) {
  const radius = 3.66;
  const shellBase = new T.SphereGeometry(radius-.17, p.far ? 18 : 40, p.far ? 12 : 24);
  mesh(p, shellBase, carbon);
  const rows = p.far ? 6 : 10, gores = 18;
  for (let j = 0; j < rows; j++) {
    const a = PI*((j+.045)/rows-.5), b = PI*((j+.955)/rows-.5);
    const split = j > rows*.55 ? 16 : 15;
    radial(p, gores, (g,i) => {
      const repair = i === split;
      const r = radius + .038*sin(7*i+4*j);
      const point = (v,d) => [d*cos(v),d*sin(v)];
      const finish = repair ? steel : (j*13+i*7)%29===1 ? orange : [ivory,chalk,ivory,sand][(i+3*j)%4];
      if (repair) {
        for (const offset of [-.1,.1]) {
          const track = group(g, null, [0,offset,0]);
          beam(track, offset>0 ? teal : orange, [0,...point(a,r).reverse()], [0,...point(b,r).reverse()], .034);
        }
        if (!p.far) {
          for (let k=0;k<3;k++) {
            const v = a + (b-a)*(.2+.3*k);
            box(g, steel, [0,...point(v,r+.05).reverse()], [.53*cos(v),.1,.14], 0, [-v,0,0]);
          }
        }
      }
      const arc = (repair ? .4 : .97)*tau/gores;
      turn(g, finish, [point(a,r-.21),point(a,r),point(b,r),point(b,r-.21)], 4, arc);
      if (p.far || repair || (i+j)%3) return;
      const v = .5*(a+b);
      const patch = group(g,[0,...point(v,r).reverse()],[-v,0,0]);
      box(patch, steel, [0,0,0], [.62*cos(v),.22,.11]);
      box(patch, silver, [0,0,.06], [.51*cos(v),.14,.04]);
    }, .04);
  }
  for (const a of [0,1.7,PI,4.5]) {
    const face = group(p,null,[0,a,0]);
    eye(face,[0,0,3.54], a === 0 ? 1.43 : .96);
    if (!p.far) mark(face,'08',[0,1.69,3.31],.64,.38,[-.49,0,0],carbon);
  }
  cyl(p, carbon, [0,3.58,0], 1.03, .3);
  needles(p, [0,3.67,0], 2.81);
  radial(p,5,(g,i) => needles(g, [0,3.19,1.47], i%2 ? 1.53 : .94));
}

function station(p) {
  shell(group(p,[0,2.98,0]));
  cyl(p, carbon, [0,-2,0], 3.84, 4.74);
  band(p, orange, 3.99,-2,.4,.46,28);
  cell(p,[0,-4.92,0],2.12,1);
  // The cradle carries the sphere above the printer bus. Orange feed
  // lines and alternating shutter banks are visible between the wharves.
  band(p, steel, 4.08,.31,.64,.34,48);
  band(p, sand, 3.91,.54,.53,.16,48);
  radial(p,24,(q,i) => {
    box(q, i%4 ? sand : orange, [0,-.58,3.84],[.76,1.12,.34]);
    box(q, carbon, [0,-.48,4.009],[.57,.79,.067]);
    box(q, teal, [0,-.25,4.05],[.44,.083,.038]);
    beam(q,steel,[0,.33,3.8],[0,1.54,3.26],.139);
    if (p.far) return;
    beam(q,i%3 ? silver : orange,[0,.33,3.98],[0,1.54,3.44],.055);
    for (let j=0;j<4;j++) box(q,silver,[0,-.43-.11*j,4.04],[.43,.052,.069]);
  });
  // Not a radial stack. Manufacturing climbs in tiers on one side while
  // long dispatch berths jut out of the broad, lower bank.
  const racks = [
    [-4.4, 0, 4, 2.35], [-6.65, 0, 5, 3.76], [-8.9, 0, 6, 5.18],
    [4.4, 0, 4, 1.47], [6.65, 0, 4, 1.31], [8.9, 0, 3, 1.19],
    [-3.31, 2.14, 4, .42], [-5.56, 2.14, 3, .9], [-7.81, 2.14, 3, .2],
    [3.31, 2.14, 4, .32], [5.56, 2.14, 4, -.8], [7.81, 2.14, 3, -.88],
    [-3.31,-2.14, 4, .91], [-5.56,-2.14, 3, 1.33], [-7.81,-2.14, 2, 2.54],
    [3.31,-2.14, 4, .67], [5.56,-2.14, 3, 1.38], [7.81,-2.14, 4, 1.8],
  ];
  for (const [i,[x,z,count,top]] of racks.entries()) {
    const base = top-1.26*(count-1);
    beam(p,carbon,[x,base,z],[x,top,z],.49);
    beam(p,steel,[x,base+.22,z],[0,-2,0],.56);
    for (let j = 0; j < count; j++) cell(p,[x,top-1.26*j,z],1.13,5*i+j,j===0);
    if (i%4===2 || i===4) needles(p,[x,top+.61,z], i===2 ? 3.58 : 2.33);
  }
  for (const s of sides) {
    const berth = group(p,null,[0,s>0 ? 0 : PI,0]);
    for (let i=-2;i<=2;i++) {
      const x = 2.28*i, end = i===0 ? 8.7 : 7-Math.abs(i);
      const q = group(berth,[x,-2.23,0]);
      box(q,carbon,[0,0,end/2],[1.62,1.1,end]);
      box(q,sand,[0,0,end-.2],[1.79,1.21,.66]);
      box(q,ink,[0,.05,end+.16],[1.44,.69,.19]);
      for (const k of sides) {
        box(q,ivory,[k*.71,.49,end*.5],[.26,.61,end]);
        box(q,teal,[k*.59,.06,end+.28],[.12,.47,.09]);
        if (!p.far) for (let j=0;j<8;j++) {
          box(q,ice,[k*.7,.82,end-.4-j*.59],[.059,.069,.23]);
        }
      }
      for (const j of [0,1]) cell(q,[0,.85-j*1.28,4.31],1.1,i+j+4);
      if (i===0) {
        cell(q,[0,.79,6.65],.94,1);
        mark(q,'08',[0,.04,end+.26],.77,.44,null,orange);
      }
    }
  }
  // The next generation rides the rim of a printing carousel. Its bearing
  // seats on the hub below the lowest fixed rack; the arms rise only once
  // they clear the outermost cells, even at the limits of their sweep.
  cyl(p,steel,[0,-5.91,0],1.31,1.13);
  const carousel = moving(group(p),'Daughters');
  cyl(carousel,carbon,[0,-6.25,0],2.24,.53);
  band(carousel,orange,2.27,-6.26,.13,.19,32);
  band(carousel,steel,11.07,-6.23,.38,.26,104);
  band(carousel,ivory,11.1,-6.11,.13,.094,104);
  radial(carousel,13,(g,i) => {
    const y = -3.34 + 1.92*sin(i*4);
    beam(g,steel,[0,-6.23,1.81],[0,-6.23,10.92],.127);
    box(g,i%3 ? sand : orange,[0,-6.17,10.89],[.63,.48,.58]);
    beam(g,silver,[0,-6.08,10.89],[0,y,11.14],.066);
    box(g,carbon,[0,y-.17,11.14],[.32,.33,.33]);
    daughter(g,[0,y,11.14],i%3 ? .26 : .39,[0,1.32,.24*i]);
    if (!p.far && i%3===0) {
      beam(g,orange,[0,y-.74,11.08],[-1.09,y-.67,11.08],.063);
      daughter(g,[-1.09,y-.67,11.08],.23,[.35,1.47,0]);
    }
  });
}


// A luminous scan with individually resolved traces and a falloff painted
// into vertex colours. Only additive light extends into the transit corridor.
function signal(p, radius, portal) {
  const n = p.far ? 72 : 192, rows = p.far ? 8 : 24;
  const xyz = [], colors = [], indices = [];
  for (let j=0; j<=rows; j++) {
    const t = j/rows, r = radius*(portal ? 1-.38*t : .008+.992*t);
    for (let i=0;i<n;i++) {
      const a = tau*i/n;
      const trace = (.5+.5*cos(6*a+12*t))**6;
      const power = (1-t)**3*(.61+trace) + (1-t)**11;
      xyz.push(r*sin(a),r*cos(a),portal ? 0 : .23*sin(6*a+12*t)*t);
      colors.push(.23*power,power,.94*power);
      const u = j*n+i, v = j*n+(i+1)%n;
      if (j) indices.push(u-n,u,v, v,v-n,u-n);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  mesh(p,g,basic(0xffffff,.87));
}

function gate(p) {
  // Keep the innermost chord above 3.2 even with the coarse registration drum.
  const rotor = group(moving(group(p),'Register'),null,[right,0,0]);
  band(rotor, steel, 3.62,0,.38,2.33,128);
  band(rotor, ice, 3.26,0,.037,.32,128);
  const wheel = group(p,null,[right,0,0]);
  band(wheel, carbon, 5.51,0,1.93,2.22,96);
  band(wheel, orange, 5.57,0,.14,.31,96);
  for (const side of sides) {
    const face = group(wheel,null,[0,0,side<0 ? PI : 0]);
    const scroll = group(rotor,null,[0,0,side<0 ? PI : 0]);
    band(scroll, teal, 3.37,.74,.14,.097,128);
    band(scroll, silver, 3.58,1.16,.31,.088,128);
    radial(scroll,48,(g,i) => {
      box(g,i%4 ? ink : orange,[0,1.246,3.43],[.38,.109,.31]);
      box(g,i%4 ? teal : ice,[0,1.312,3.41],[.16,.033,.067]);
      if (!p.far) box(g, lens, [0,.46,3.246],[.083,.34,.028]);
    });
    turn(face,steel,[[3.59,1],[5.52,1],[5.12,1.55],[4.14,1.77],[3.68,1.41]],96);
    band(face, silver, 3.86,1.47,.12,.12,96);
    band(face, ink, 4.18,1.75,.25,.22,96);
    radial(face,24,(q,i) => {
      turn(q,i%9 ? i%4 ? ivory : sand : orange,
        [[4.15,1.44],[5.43,1.07],[5.17,1.72],[4.31,2.04],[4.15,1.98]],4,.248);
      if (i%3===0) {
        eye(q,[0,1.94,4.69],.43,[-right,0,0]);
      } else {
        box(q, i%3===1 ? carbon : silver,[0,1.917,4.67],[.68,.091,.48],0,[-.34,0,0]);
        if (!p.far) for (let j=-2;j<=2;j++) {
          box(q, steel,[.12*j,1.982,4.67],[.043,.051,.38],0,[-.34,0,0]);
        }
      }
      if (p.far) return;
      for (const side of sides) {
        box(q,steel,[.47*side,1.866,4.73],[.091,.12,1.06],0,[-.34,0,0]);
        box(q,amber,[.47*side,2.054,4.33],[.08,.046,.1]);
      }
    });
    radial(face,72,(g,i) => {
      box(g, i%4 ? ink : silver,[0,1.86,4.03],[.282,.104,.2]);
      box(g, i%4 ? teal : ice,[0,1.93,4.03],[.124,.049,.083]);
    });
  }
  // Growth stops where the two feet sink into the factory plaza.
  radial(wheel,36,(g,i) => {
    if (Math.min(i,36-i)<8) return;
    const length = i%5===0 ? .79 : 1.38+.32*cos(i*3);
    box(g,steel,[0,0,5.79],[.36,.57,1.04]);
    box(g,i%7 ? ivory : orange,[0,0,5.73+length/2],[.59,.94,length],.19);
    if (!p.far) for (const side of sides) {
      box(g,carbon,[0,.478*side,5.73+length/2],[.17,.037,.73*length]);
      box(g,silver,[0,.506*side,5.73+length/2],[.047,.023,.68*length]);
      box(g,amber,[0,.505*side,5.73+.83*length],[.114,.07,.079]);
    }
    box(g,carbon,[0,0,5.87+length],[.43,.6,.33]);
    box(g,teal,[0,0,6.04+length],[.27,.21,.041]);
    if (!p.far) {
      box(g,sand,[0,0,5.97],[.641,.96,.14]);
      for (const s of sides) box(g,steel,[s*.18,0,5.59],[.12,2.22,.16]);
    }
  });
  // Elliptical deck stays clear of arrival on both sides.
  const plaza = group(p,[0,-5.74,0]);
  const deck = group(plaza);
  deck.scale.z = .47;
  cyl(deck,carbon,[0,0,0],8.15,.62,'y',20,8.33);
  band(deck,sand,8.36,.24,.65,.28,64);
  band(deck,steel,7.81,.34,1.63,.14,64);
  for (const r of [6.22,7.73,8.19]) band(deck, r===8.19 ? orange : ivory,r,.42,.064,.04,64);
  radial(deck,40,(g,i) => {
    box(g,i%5 ? steel : orange,[0,-.13,8.23],[1.13,.44,.39]);
    box(g,teal,[0,-.08,8.434],[.57,.067,.037]);
    if (p.far) return;
    box(g,sand,[0,.43,6.92],[.88,.056,1.1]);
    for (const x of [-.29,0,.29]) box(g,ink,[x,.465,6.86],[.093,.024,.86]);
  });
  for (const s of sides) {
    beam(plaza,steel,[s*2,.31,0],[s*4.41,2.74,0],.46);
    for (const k of sides) {
      for (let i=0;i<4;i++) {
        const x = s*(1.06+i*1.38), z = k*(3.08-.42*i);
        cell(plaza,[x,.71,z],.56,i);
        if (i%2) needles(plaza,[x,1,z],i===1 ? .92 : 1.36);
      }
    }
    for (let j=0;j<5;j++) cell(plaza,[s*7.04,.72+.68*j,0],.603,j,j===4);
    needles(plaza,[s*7.04,3.76,0],1.35);
  }
  for (let i=0;i<17;i++) {
    const a = -1.95+i*.237, r = 8.03+.52*sin(5*i);
    daughter(p,[r*sin(a),r*cos(a),1.63*cos(i)],i%3 ? .214 : .317,[.19*i,.33,.6*i]);
  }
  signal(moving(group(p),'Scan'),3.254,true);
}


// One orange replacement in an instrument dish, even when the courier
// that carried it has lost several panels and most of the rim.
function reflector(p, r, damaged = false) {
  const q = group(p);
  q.scale.setScalar(r);
  radial(q,16,(g,i) => {
    if (damaged && (i===2 || i===3 || i===7 || i>12)) return;
    const tint = i===5 ? orange : i%4 ? ivory : sand;
    turn(g,tint,[[.17,-.065],[.55,.03],[1,.259],[1,.307],[.55,.108],[.17,0]],4,.38);
    beam(g,steel,[0,-.086,.19],[0,.043,.54],.019);
    beam(g,carbon,[0,.043,.54],[0,.24,1],.018);
    if (p.far) return;
    band(g,steel,1.012,.289,.032,.074,4,.38);
    if (i%4===0) beam(g,silver,[0,.273,.95],[0,.68,.065],.014);
    if (!damaged) box(g,teal,[0,.321,.994],[.092,.02,.02]);
  });
  cyl(q,carbon,[0,-.048,0],.21,.22);
  cyl(q,silver,[0,.31,0],.055,.69,'y',8,.032);
  cyl(q,orange,[0,.63,0],.112,.16);
  ball(q,ice,[0,.75,0],.082);
}

function archive(p, pos, rotation, r) {
  const spool = group(p,pos,rotation);
  spool.scale.setScalar(r);
  cyl(spool,ink,[0,0,0],.69,1.7);
  for (const side of sides) {
    cyl(spool,ivory,[0,.83*side,0],1,.24);
    cyl(spool,steel,[0,.97*side,0],.59,.18);
    cyl(spool,orange,[0,1.07*side,0],.32,.053);
  }
  if (!p.far) {
    for (let i=0;i<8;i++) cyl(spool, i%3 ? sand : orange,[0,-.61+.17*i,0],.76,.091);
  }
}

function wreck(p) {
  // Both severed ends still point along the courier's original centreline.
  // Empty spindles and a slowly tumbling reel show where the cargo went.
  for (const s of sides) {
    const half = group(p,[s*1.22,s*.47,0],[.1,s*.09,-right*s+.19*s]);
    const r = s===1 ? 1.94 : 1.71;
    cyl(half,carbon,[0,2.48,0],r*.91,4.92,'y',10);
    for (const j of [0,1]) {
      const t = 1.26+2.48*j;
      radial(half,12,(g,i) => {
        if (!j && i%7<2) {
          archive(g,[0,t,r*.91],[0,0,.21],.44);
          return;
        }
        turn(g,i===2 || i===8 ? orange : (i+j)%4 ? ivory : sand,
          [[r-.26,t-1.14],[r,t-1.14],[r+.08,t-1],[r+.08,t+.93],[r,t+1.12],[r-.26,t+1.12]],3,.49);
        if (p.far) return;
        box(g,carbon,[0,t+.6,r+.081],[.67,.34,.057]);
        for (let k=-2;k<=2;k++) box(g,k===0 ? teal : silver,[k*.122,t+.6,r+.116],[.061,.23,.023]);
        box(g,sand,[0,t-.99,r+.052],[.62,.08,.068]);
      });
      band(half,steel,r+.111,t-1.22,.27,.14,24);
    }
    cyl(half,ink,[0,.01,0],1.46,.29);
    band(half,silver,1.48,-.1,.2,.24,24);
    cyl(half,rust,[0,-.18,0],.74,.18);
    radial(half,15,(g,i) => {
      const z = r-.24, h = .38+.55*cos(7*i)**2;
      beam(g, i%4 ? steel : rust,[0,.19,z],[.13*sin(i),-h,z+.42*cos(i)],.073);
      if (p.far) return;
      beam(g, i%3 ? silver : carbon, [0,.15,z*.57],[.21,-h*.85,.99],.039);
    });
    if (s<0) {
      reflector(group(half,[0,4.99,0]),3.61,true);
      const wing = group(half,[0,3.12,-.48],[.43,.02,-.23]);
      box(wing,steel,[3.15,0,0],[4.6,.43,.36]);
      for (let i=0;i<8;i++) {
        const l = i<5 ? 2.85 : 2.85-(i-4)*.58;
        box(wing,carbon,[2.19+i*.41,0,0],[.36,l,.21]);
        box(wing,orange,[2.19+i*.41,l/2,0],[.36,.088,.24]);
      }
    } else {
      eye(half,[0,3.28,1.89],1.1);
      cyl(half,steel,[0,5,0],1.73,.44);
      band(half,orange,1.5,5.23,.09,.11,28);
      band(half,carbon,1.17,5.22,.47,.18,28);
      radial(half,16,(g,i) => box(g,i%5 ? silver : teal,[0,5.34,.99],[.143,.095,.38]));
      needles(half,[0,5.07,0],2.52);
      box(half,steel,[-2.17,2.56,0],[1.67,.57,.52]);
      archive(half,[-3.18,2.48,0],[0,.24,-.17],.8);
    }
  }
  archive(moving(group(p,[-.66,2.46,2.93]),'Spool'),null,[.33,.32,-.71],.72);
  for (let i=0;i<(p.far ? 11 : 37);i++) {
    const r = 2.18+1.77*cos(3*i)**2;
    box(p,[steel,sand,orange,carbon][i%4],[1.24*sin(i*7),r*sin(i*5),r*cos(i*5)],
      [.12+.24*sin(i)**2,.074,.56],[.7*i,.49*i,i]);
  }
}

function beacon(p) {
  // The service frame remains fixed while the entire dish tracks a return.
  const dish = moving(group(p,[0,2.1,0]),'Dish');
  cyl(p,steel,[0,-2.27,0],.51,8.8,'y',10);
  for (const [y,r] of [[-4.52,1.28],[-3.22,1.05],[.11,1.12],[1.1,.81]]) {
    cell(p,[0,y,0],r,Math.round(6+y));
  }
  for (let i=0;i<9;i++) cyl(p,i%4 ? silver : orange,[0,-2.53+.29*i,0],.597,.092);
  needles(group(p,[0,-5.19,0],[PI,0,0]),[0,0,0],2.23);
  radial(p,3,(g,i) => {
    beam(g,silver,[0,-3.27,.44],[0,-1.84,2.47],.098);
    beam(g,carbon,[0,.11,.65],[0,-1.84,2.47],.107);
    archive(g,[0,-1.75,2.61],[0,0,0],.65);
    needles(g,[0,-1.24,2.61],2.04+i*.37);
  }, PI);
  cyl(dish,carbon,[0,.47,0],.73,1.27);
  const antenna = group(dish,[0,1.09,0],[.95,0,0]);
  reflector(antenna,3.66);
  eye(antenna,[0,-.43,0],.93,[right,0,0]);
  band(antenna,carbon,1.24,.26,.39,.26,48);
  band(antenna,orange,1.27,.36,.086,.056,48);
  band(antenna,teal,.97,.42,.061,.051,48);
  radial(antenna,32,(g,i) => box(g,i%4 ? silver : ice,[0,.427,1.13],[.069,.053,.14]));
  signal(group(antenna,[0,2.76,0],[right,0,0]),1.51,false);
}

function monument(p) {
  // A physical lineage chart. The first probe turns in its museum cradle.
  // Smaller and smaller descendants retain the eye but drift out of register.
  cell(p,[0,-3.56,0],1.56,1);
  cyl(p,steel,[0,-2.52,0],.61,.52,'y',10,.45);
  // The root of the family tree is another observer. Five armoured gores
  // surround its recessed optic and leave the copying seams exposed.
  turn(p,carbon,[[.65,-5.57],[.91,-5.57],[1.31,-4.25],[1.04,-4.01],[.65,-4.01]],10);
  radial(p,5,(q,i) => {
    turn(q,i ? ivory : sand,[[.91,-5.36],[1.08,-5.26],[1.47,-4.24],[1.27,-4.2]],6,1.05);
    beam(q,orange,[0,-4.14,1.49],[0,-5.37,1.02],.072);
    if (!p.far) {
      for (const side of sides) {
        beam(q,steel,[side*.34,-4.34,1.39],[side*.26,-5.04,1.11],.041);
      }
    }
  });
  eye(p,[0,-5.62,0],.98,[right,0,0]);
  const founder = moving(group(p,[0,-2.34,0]),'Ancestor');
  cyl(founder,steel,[0,.54,0],.41,1.21);
  const core = group(founder,[0,1.92,0]);
  cyl(core,ivory,[0,0,0],1.06,2.62,'z',10);
  cyl(core,orange,[0,0,.64],1.11,.24,'z',10);
  eye(core,[0,0,1.36],1.08);
  reflector(group(core,[0,0,-1.32],[-right,0,0]),1.57);
  for (const s of sides) {
    const arm = group(p,[0,-3.54,0],[0,s*.13,0]);
    beam(arm,carbon,[0,0,0],[s*3.54,2.1,0],.32);
    beam(arm,orange,[0,-.43,0],[s*3.54,1.69,0],.086);
    beam(arm,steel,[s*3.54,1.9,0],[s*3.54,5.36,0],.24);
    for (const side of sides) {
      const z = side*.36;
      beam(arm,silver,[0,0,z],[s*3.54,2.1,z],.052);
      beam(arm,teal,[s*3.54,2.1,z],[s*3.54,4.9,z],.042);
      for (let i=0; i<6; i++) {
        const x = (i+1)*.51, y = x*.592;
        beam(arm, i===4 ? orange : steel, [s*x,y-.27,z],[s*(x-.26),y+.17,z],.094);
      }
    }
    for (let i=0;i<5;i++) cyl(arm,i%2 ? carbon : orange,[s*3.54,3.01+i*.22,0],.48,.123);
    cell(arm,[s*3.54,2.23,0],.94,1);
    cell(arm,[s*3.54,4.81,0],1.02,5);
    eye(arm,[s*3.54,4.85,.97],.69);
    for (const k of sides) {
      const x = s*3.54+k*1.27, y = 6.77+.31*k;
      beam(arm,steel,[s*3.54,4.95,0],[x,y,0],.147);
      cell(arm,[x,y,0],.77,4);
      for (const m of sides) {
        beam(arm,silver,[x,y,0],[x+.54*m,y+1.36,0],.073);
        daughter(arm,[x+.54*m,y+1.36,0],.45,[m*.21,k*.4,m*.62]);
      }
    }
  }
}

function anomaly(p) {
  // A pair of impossible camera tunnels. Each repeating aperture has the
  // same displaced corner and index marks, even across the light gap.
  const echo = moving(group(p),'Echo');
  const copies = moving(group(p),'Copies');
  for (let i=0;i<6;i++) {
    const r = 4.69*.76**i;
    const frame = group(i%2 ? copies : echo, [0,0,1.99-.76*i], [right,0,0]);
    frame.scale.setScalar(r);
    radial(frame,8,(g,j) => {
      turn(g,j===0 ? orange : j%3 ? ivory : steel,
        [[.87,-.04],[1.02,-.092],[1.12,.048],[1.06,.122],[.89,.127]],1,.676);
      box(g,carbon,[0,.11,1.031],[.46,.105,.16]);
      box(g,i%2 ? teal : ice,[0,.171,1.041],[.34,.032,.054]);
      if (p.far) return;
      for (const sign of sides) {
        box(g,ink,[sign*.272,.112,1.004],[.052,.054,.148]);
        box(g,silver,[sign*.272,.142,1.032],[.033,.012,.051]);
      }
      for (let k=-3;k<=3;k++) {
        box(g,k===0 ? amber : silver,[k*.052,.194,1.084],[.015,.025,.089]);
      }
    },i*.38);
  }
  ball(p,ice,[0,0,0],.43);
  signal(echo,4.58,false);
  signal(group(copies,[0,0,-1.07],[0,.18,.71]),4.58,false);
  for (let i=0;i<(p.far ? 24 : 112);i++) {
    const r = 1.27+i%17*.255;
    const a = i*2.42;
    box(copies,i%7 ? teal : amber,[r*cos(a),r*sin(a),2.32*sin(i*6.01)],
      [.049,.049,.18+sin(i)**2*.34],[0,0,a]);
  }
}
