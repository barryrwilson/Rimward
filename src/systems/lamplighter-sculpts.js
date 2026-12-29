// Lamplighter works. Sealed lamp cages, cable drums, marked pressure
// cabins and open service steel survive from the yard to the last buoy.
import * as T from 'three';
import { basic, group, moving, mesh, box, cyl, ball, ring, beam, pipe, mark } from './freehold-kit.js';
import { bakePlace } from './rigged-places.js';
import { LAMPLIGHTER } from './lamplighter-paint.js';

const { yellow, honey, carbon, steel, ivory, blue } = LAMPLIGHTER;
const ink = 0x10141c, alloy = 0xb8c0c4, copper = 0xb85d28;
const gold = basic(LAMPLIGHTER.lamp), white = basic(0xfff3c9), amber = basic(0xff7c19);
const glass = basic(LAMPLIGHTER.glass), ice = basic(0xaadaff);
const { PI, sin, cos } = Math, tau = 2*PI, right = PI/2, sides = [-1, 1];

export function bakeLamplighterSculpt(kind, far) {
  const p = group();
  p.far = far;
  ({ station, gate, wreck, beacon, monument, anomaly })[kind](p);
  const data = bakePlace(p);
  // Fade alpha with brightness too. Additive black still writes opaque
  // pixels on transparent canvases used for cutouts of the model gallery.
  for (const [channel, g] of [...data.still, ...data.rigged]) {
    if (channel !== 'field') continue;
    const c = g.attributes.color;
    const rgba = new T.BufferAttribute(new Float32Array(c.count*4),4);
    for (let i=0; i<c.count; i++) {
      const r = c.getX(i), green = c.getY(i), b = c.getZ(i);
      const a = Math.min(1, 1.65 * Math.sqrt(Math.max(r,green,b)));
      rgba.setXYZW(i,r,green,b,a);
    }
    g.setAttribute('color',rgba);
  }
  return data;
}

function radial(p, n, draw, offset = 0) {
  for (let i=0; i<n; i++) draw(group(p, null, [0, offset + tau*i/n, 0]), i);
}

// Annular stock around Y. An arc is one removable section, with end
// plates and hard edges. Keep the transit liner finely divided at both LODs.
function rim(p, finish, inner, outer, y, h, arc = tau, segments = 64) {
  const n = Math.max(2, Math.ceil(arc/tau * segments / (p.far ? 2 : 1)));
  const xyz = [], uv = [], indices = [];
  const lo = y - h/2, hi = y + h/2;
  const corners = [[inner,lo],[outer,lo],[outer,hi],[inner,hi]];
  function vertex([r,b], i, u, v) {
    const a = (i/n - .5) * arc;
    xyz.push(r*sin(a), b, r*cos(a));
    uv.push(u, v);
  }
  for (let j=0; j<4; j++) {
    for (let i=0; i<=n; i++) {
      vertex(corners[j],i,i/n,0);
      vertex(corners[(j+1)%4],i,i/n,1);
      const k = xyz.length/3 - 4;
      if (i) indices.push(k,k+2,k+3, k,k+3,k+1);
    }
  }
  if (arc < tau) for (const i of [0,n]) {
    const k = xyz.length/3;
    corners.forEach((point,j) => vertex(point,i,Number(j===1 || j===2), Number(j>=2)));
    if (i) indices.push(k,k+1,k+2,k,k+2,k+3);
    else indices.push(k,k+2,k+1,k,k+3,k+2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return mesh(p,g,finish);
}

// Diagonal inlays on impact guards. Local +Z is the working face.
function guard(p, pos, w, h, rot) {
  const q = group(p,pos,rot);
  box(q,yellow,[0,0,0],[w,h,.28]);
  const n = Math.max(1,Math.floor(w/h));
  for (let i=0; i<n; i++) {
    box(q,ink,[(i-(n-1)/2)*w/n,0,.155],[.4*h,.91*h,.05],0,[0,0,-.44]);
  }
}

// Traversable box girder with a Warren truss along each side.
function span(p, pos, length, h, depth, n, rot) {
  const q = group(p,pos,rot);
  for (const s of sides) {
    const z = s * depth/2;
    for (const t of sides) box(q,carbon,[0,t*h/2,z],[length,.23*h,.18*h]);
    for (let i=0; i<n; i++) {
      const x = -length/2 + i*length/n, y = (i%2 ? 1 : -1)*h/2;
      beam(q, i%2 ? steel : honey, [x,y,z], [x+length/n,-y,z],.072*h);
      if (!p.far) beam(q,steel,[x,y,z],[x,y,-z],.05*h);
    }
  }
  if (rot) return;
  box(q,steel,[0,-h/2,0],[length,.13*h,depth]);
}

// Caged Fresnel lens. The shaded bands give the glass its warm centre
// and orange edges without an extra texture or a point light.
function lamp(p, pos, r, rot) {
  const q = group(p,pos,rot);
  q.scale.setScalar(r);
  cyl(q,gold,[0,0,0],.83,1.8);
  cyl(q,white,[0,0,0],.91,.62);
  for (const s of sides) {
    cyl(q,carbon,[0,s,0],1.14,.26);
    cyl(q,yellow,[0,s*1.17,0],1,.18);
    cyl(q,amber,[0,s*.79,0],.89,.16);
    if (!p.far) {
      for (let i=0; i<2; i++) cyl(q,white,[0,s*(.44+i*.17),0],.87,.065);
      ring(q,alloy,[0,s*.87,0],1.08,.05,'y');
    }
  }
  radial(q,6,a=>box(a,carbon,[0,0,1.01],[.12,1.95,.13]),PI/6);
}

// Bolt-on workshops, with a recessed cobalt pressure strip and a bay
// number readable from the outward side.
function cabin(p, pos, dims, number, rot) {
  const q = group(p,pos,rot);
  q.scale.fromArray(dims);
  box(q,carbon,[0,0,0],[1,.95,.94],.19);
  box(q,yellow,[0,-.21,.02],[1.02,.52,.99]);
  box(q,honey,[0,.38,0],[1,.21,1]);
  for (const s of sides) {
    const face = group(q,null,[0,s>0 ? 0 : PI,0]);
    box(face,blue,[0,.16,.48],[.94,.27,.065]);
    for (let i=-2; i<=2; i++) box(face,i===2 ? ice : glass,[i*.182,.17,.516],[.146,.137,.019]);
    box(face,ink,[-.13,-.207,.518],[.57,.31,.027]);
    if (p.far) continue;
    mark(face,String(number),[.319,-.211,.53],.216,.31,null,carbon);
    for (let i=0; i<5; i++) box(face,steel,[-.13,-.32+i*.057,.537],[.53,.022,.016]);
    for (let i=-1; i<=1; i++) box(face,i ? white : gold,[.43*i,.37,.507],[.1,.038,.024]);
    box(q,alloy,[s*.41,0,0],[.047,1.01,1.041]);
    box(q,carbon,[s*.512,0,-.1],[.066,.67,.46]);
  }
  box(q,steel,[0,.49,0],[.71,.08,.72]);
  if (!p.far) for (let i=-2; i<=2; i++) box(q,carbon,[0,.54,.12*i],[.55,.06,.07]);
}

// A coil is built up on a drum between two pierced flanges. The hose
// alternates tarred and bright windings, with a copper inspection stripe.
function reel(p, r, height, turns) {
  cyl(p,ink,[0,0,0],.7*r,height);
  for (let i=0; i<turns; i++) {
    ring(p,i===1 ? copper : i%2 ? carbon : steel,
      [0,((i+.5)/turns-.5)*height,0],.721*r,.5*height/turns,'y');
  }
  for (const s of sides) {
    const f = group(p,[0,s*height/2,0],[s>0 ? 0 : PI,0,0]);
    cyl(f,steel,[0,0,0],.72*r,.068*r);
    cyl(f,carbon,[0,.056*r,0],.34*r,.133*r);
    rim(f,carbon,.86*r,r,0,.104*r);
    radial(f,12,(q,i)=>{
      box(q,i%3 ? honey : ivory,[0,.041*r,.61*r],[.085*r,.094*r,.63*r]);
      rim(q,i%3 ? yellow : ivory,.91*r,1.018*r,0,.121*r,.49);
      box(q,ink,[0,.092*r,.63*r],[.045*r,.02*r,.35*r]);
      box(q,i%3 ? gold : white,[0,.017*r,1.022*r],[.16*r,.033*r,.015*r]);
      if (p.far) return;
      // Four locking dogs on the removable spoke cover, with an exposed
      // steel nut and a darker seat just proud of the recessed face.
      for (const t of sides) for (const z of [.48,.76]) {
        cyl(q,carbon,[.027*t*r,.096*r,z*r],.013*r,.014*r);
        cyl(q,alloy,[.027*t*r,.109*r,z*r],.01*r,.019*r,'y',6);
      }
      cyl(q,alloy,[0,.119*r,.846*r],.027*r,.081*r);
      box(q,steel,[0,.087*r,.962*r],[.11*r,.052*r,.104*r]);
      box(q,carbon,[0,.012*r,1.021*r],[.21*r,.062*r,.011*r]);
    });
    rim(f,honey,.233*r,.32*r,.13*r,.053*r);
    if (!p.far) ring(f,alloy,[0,.073*r,0],.888*r,.013*r,'y');
  }
}

// Strings of recessed marker lights pick out the walkways at human scale.
// Each cap sits in its own gasket on the outside of the mounting rail.
function markerRail(p, pos, length, count, rot) {
  if (p.far) return;
  const q = group(p,pos,rot);
  box(q,carbon,[0,0,0],[length,.33,.29]);
  box(q,alloy,[0,.17,0],[length,.054,.31]);
  for (let i=0; i<count; i++) {
    const x = length*((i+.5)/count-.5);
    cyl(q,i%5 ? steel : yellow,[x,0,.15],.154,.1,'z');
    cyl(q,i%5 ? gold : white,[x,0,.22],.099,.08,'z');
    box(q,steel,[x,-.23,0],[.063,.39,.14]);
  }
}

function walkway(p, pos, length, count, rot) {
  const q = group(p,pos,rot);
  box(q,steel,[0,0,0],[length,.28,1.21]);
  box(q,honey,[0,.14,.5],[length,.18,.18]);
  if (p.far) return;
  markerRail(q,[0,1.05,.52],length,count);
  for (let i=0; i<=count; i++) {
    const x = length*(i/count-.5);
    box(q,carbon,[x,.54,.52],[.11,1.09,.11]);
    box(q,alloy,[x,.16,0],[.087,.06,.79]);
  }
  box(q,steel,[0,.57,.52],[length,.081,.083]);
}
// The Last Beacon. Keep the rotor clear of both side stays and everything
// below the apron clear of the approach volume. The service lift runs on
// fixed twin cables, so the reeving stays connected throughout its stroke.
function station(p) {
  reel(moving(group(p),'Drum'),17.4,11.6,8);
  cyl(p,carbon,[0,1,0],3.6,20);
  span(p,[0,-10,0],50,3.8,7,14);
  box(p,carbon,[0,-13.1,0],[27,3.8,13],.8);
  for (const s of sides) {
    const side = group(p,null,[0,s>0 ? 0 : PI,0]);
    span(side,[20.5,.3,0],21,3.7,6,6,[0,0,right]);
    for (const z of sides) {
      const berth = group(side,[0,0,6.8*z],[0,z>0 ? 0 : PI,0]);
      beam(berth,steel,[22*z,-9,-6],[13*z,-12,0],.64);
      box(berth,steel,[13*z,-11,.5],[13,1.4,4]);
      for (let i=0; i<4; i++) {
        box(berth,[ivory,honey,blue,steel][i],[(9+i*2.6)*z,-9,0],[2.25,2.6,3.8],.2);
      }
    }
    // Keep the two ±X aprons open to their approach lights.
    box(side,carbon,[25,-4,0],[9,2.3,12],.38);
    box(side,steel,[26,-2.72,0],[6,.35,10]);
    box(side,carbon,[26,-2.49,0],[4.8,.12,8.5]);
    for (let i=-1; i<=1; i++) {
      for (const t of sides) {
        box(side,ivory,[26.4+i*1.33,-2.4,t*.66],[.3,.08,1.53],0,[0,t*.55,0]);
      }
    }
    guard(side,[29.55,-4,0],10,1.52,[0,right,0]);
    for (const t of sides) {
      box(side,yellow,[25,-2.62,t*5.6],[8.9,.59,.61]);
      box(side,white,[25,-2.29,t*5.6],[6.3,.1,.23]);
      for (let i=0; i<5; i++) box(side,gold,[24+i,-2.4,t*3.76],[.59,.1,.23]);
      beam(side,honey,[28,-5,4*t],[21,-9.8,2.8*t],.49);
      cabin(side,[21,4.2,t*3.8],[6,5,3],t>0 ? 4 : 5,[0,t>0 ? 0 : PI,0]);
    }
    lamp(side,[21,11,0],1.42);
    cabin(side,[4,-11,7.2],[11,5.3,6.1],s>0 ? 12 : 14);
    guard(side,[-5.5,-11,6.7],7.8,1.69);
    walkway(side,[4,-13.1,10.56],11,17);
    walkway(side,[-5.8,-12.81,7.24],8.2,14);
    walkway(side,[20.8,2.32,5.64],6.4,11);
    walkway(side,[20.8,2.32,-5.64],6.4,11,[0,PI,0]);
    for (const t of sides) {
      markerRail(side,[25,-3.94,t*6.08],8.8,16,[0,t===1 ? 0 : PI,0]);
      markerRail(side,[25,-2.38,t*4.61],7.5,14,[-right,0,0]);
      markerRail(side,[11.7,-11.21,8.91*t],10.1,15,[0,t===1 ? 0 : PI,0]);
    }
    if (p.far) continue;
    for (let i=0; i<3; i++) {
      const z = (i-1)*.62;
      pipe(side,i===0 ? copper : steel,[[20,9,z],[23,7,z],[23.4,-6,z],[18,-11,z]],.22);
    }
    for (let i=-8; i<=8; i++) box(side,gold,[i*1.3,-14.1,6.54],[.36,.31,.2]);
  }

  // An offset derrick, with the counterweight above the port stay.
  span(p,[-20.5,15.9,0],12,3.6,4,4,[0,0,right]);
  span(p,[-17,22.2,0],22,2.8,3.3,8);
  cabin(p,[-24,19.4,0],[6,4,5],7);
  for (const s of sides) {
    beam(p,yellow,[-21,25,1.3*s],[-10,23,1.3*s],.32);
    beam(p,steel,[-21,25,1.3*s],[-26,23,1.3*s],.31);
    cyl(p,alloy,[-9+s,17,0],.14,9.8);
  }
  const lift = moving(group(p,[-9,-2,0]),'Hoist');
  box(lift,carbon,[0,17.9,0],[4,2.6,2.8],.26);
  guard(lift,[0,17.9,1.45],3.75,1.33);
  for (const s of sides) box(lift,white,[s*1.43,18.91,1.4],[.73,.33,.2]);
  for (const s of sides) {
    beam(lift,honey,[s,17,0],[s*1.88,15,0],.4);
    beam(lift,yellow,[s*1.88,15,0],[s,13.8,0],.41);
  }

  // Bridge and lantern room stand on the stationary axle.
  cyl(p,honey,[0,10,0],4.1,1.6);
  cabin(p,[0,13.1,0],[10,5,7],1);
  cyl(p,carbon,[0,17.8,0],2.45,4.7);
  lamp(p,[0,22.6,0],2.92);
  cyl(p,steel,[0,26.7,0],2.1,1.6,'y',12,.82);
  cyl(p,yellow,[0,27.9,0],.4,2);
  for (const s of sides) {
    const rot = [0,s===1 ? 0 : PI,0];
    walkway(p,[0,11.06,s*3.96],10,16,rot);
    walkway(p,[-16.92,20.84,s*2.21],22,34,rot);
    markerRail(p,[9.43,10.99,s*2.64],18.08,32,rot);
    span(p,[9,10,1.66*s],19,1.8,1.8,8);
    beam(p,honey,[18.5,9,2.6*s],[20.5,11.4,2.6*s],.55);
    cyl(p,steel,[17,15,1.66*s],.24,10);
    cyl(p,yellow,[17,18,1.66*s],.52,2.4);
    ball(p,white,[17,20,1.66*s],.42);
  }
}

// A bank of luminous concentric caustics. Unlike the rim, the field has
// no depth write. Its vertex colours fade into the clear central aperture.
function throat(p) {
  const n = p.far ? 80 : 160, rows = p.far ? 6 : 19;
  const xyz = [], colors = [], indices = [];
  for (let j=0; j<=rows; j++) {
    const v = j/rows, r = 30.5 - 9*v;
    for (let i=0; i<n; i++) {
      const a = tau*i/n;
      const power = (1-v)**3 * (.42 + (.5+.5*cos(38*v))**4 + .25*sin(18*a+4*v));
      xyz.push(r*sin(a),r*cos(a),0);
      colors.push(.17*power,.49*power,power);
      const x = j*n+i, y = j*n+(i+1)%n;
      if (j) indices.push(x-n,x,y, y,y-n,x-n);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  mesh(p,g,basic(0xffffff,.9));
}

// Standing maintenance torus. Leave a strip of sky between the outer
// clamps for the hub's hexagonal route frame at radii 35–40.5.
function gate(p) {
  const wheel = group(p,null,[right,0,0]);
  const drum = group(moving(group(p),'Shutters'),null,[right,0,0]);
  rim(drum,steel,30.26,32.1,0,7,tau,144);
  rim(drum,ice,30.17,30.4,0,1,tau,144);
  rim(wheel,carbon,32.1,35,0,6.3,tau,112);
  for (const s of sides) {
    const face = group(wheel,null,[0,0,s<0 ? PI : 0]);
    const liner = group(drum,null,[0,0,s<0 ? PI : 0]);
    rim(liner,glass,30.2,30.5,2.4,.52,tau,144);
    rim(liner,blue,30.22,31.6,3.5,.46,tau,144);
    rim(face,honey,33.7,34.9,3.21,1);
    radial(liner,48,(q,i)=>{
      box(q,i%3 ? steel : ivory,[0,3.86,31.24],[3.75,.61,1.08]);
      box(q,i%3 ? glass : ice,[0,4.18,30.98],[3.3,.13,.37]);
      if (!p.far) box(q,ink,[0,2.04,30.27],[.27,2.91,.14]);
    });
    radial(face,24,(q,i)=>{
      rim(q,i%3 ? honey : ivory,32.2,34.5,3.83,1.41,.248,120);
      box(q,ink,[0,4.46,33.2],[5.5,.44,1.31]);
      for (let j=-1; j<=1; j++) box(q,j ? gold : white,[1.63*j,4.76,33.2],[1.08,.26,.55]);
    });
  }
  radial(wheel,6,(q,i)=>{
    if (i%3 === 0) return;
    box(q,steel,[0,0,38.5],[5.1,7.9,9],.43);
    box(q,carbon,[0,0,43],[12.1,8.8,5.5],.56);
    for (const s of sides) {
      const panel = group(q,[0,s*4.6,40.4],[-s*right,0,0]);
      box(panel,yellow,[0,0,0],[6.6,10.3,2.05],.46);
      box(panel,ink,[0,0,1.07],[4.89,6.7,.37]);
      cyl(panel,steel,[0,0,1.48],2.12,.54,'z');
      cyl(panel,blue,[0,0,1.86],1.58,.46,'z');
      cyl(panel,glass,[0,0,2.2],.81,.28,'z');
      guard(panel,[0,4*s,1.15],5.83,1.29);
      for (const t of sides) {
        beam(q,honey,[t*9,3.1*s,33],[t*5,3.1*s,44.4],.76);
        box(q,alloy,[t*4.9,4.2*s,42],[2.48,1.74,5]);
      }
    }
    lamp(q,[0,0,47.2],1.95,[right,0,0]);
    if (p.far) return;
    for (const s of sides) {
      pipe(q,copper,[[s*11,0,32],[s*8,1,37],[s*5,1,40],[0,1,40]],.38);
      for (let j=0;j<5;j++) box(q,ink,[s*4.9,5.1,40.46+j*.76],[1.96,.14,.38]);
    }
  });

  // The inspection carriage circles above the plane of the fixed jacks.
  const rail = group(moving(group(p),'Trolley'),null,[right,0,0]);
  rim(wheel,steel,33.67,34.32,8,.59,tau,112);
  radial(wheel,12,q=>box(q,steel,[0,6.27,34],[.51,3.11,.51]));
  radial(rail,2,q=>{
    cabin(q,[0,10.9,34],[9,5.1,5.3],3,[-right,0,0]);
    for (const t of sides) {
      beam(q,yellow,[t*4,10.3,34],[t*7,9.2,36],.56);
      box(q,carbon,[t*7,9.24,36],[2,1.67,3.4]);
      box(q,white,[t*7,10.2,36],[1.7,.33,1.62]);
    }
  });
  // Offset crane and receiver at twelve o'clock. The short service yard
  // below it balances the crown and keeps its large lateral gaps open.
  span(p,[0,42,0],42,5,6,10);
  span(p,[-15,49,0],14,4.6,5,5,[0,0,right]);
  span(p,[-4,56,0],31,3.6,4,9);
  cabin(p,[-17.5,51.76,0],[7,6,6.6],2);
  for (const s of sides) {
    beam(p,steel,[-15,60,s*1.6],[8,57,s*1.6],.29);
    beam(p,honey,[s*9,33,s*2.4],[s*8,41,s*2.4],.8);
    beam(p,alloy,[9+s*1.2,55,0],[9+s*1.2,48,0],.19);
  }
  lamp(p,[9,47.6,0],2.6);
  lamp(p,[0,37.3,0],2.65);
  span(p,[0,-41,0],45,5,8,12);
  for (const s of sides) {
    beam(p,yellow,[s*11,-32,0],[s*9,-40,0],1.35);
    cabin(p,[s*14.6,-45.1,0],[13.2,6,9.6],s>0 ? 7 : 8);
    guard(p,[14.6*s,-49,0],12,1.88);
    box(p,carbon,[14.6*s,-48.9,-1],[12.2,2.2,2.2]);
  }
  reel(group(p,[0,-44,0],[right,0,0]),7,6,5);
  throat(p);
}

// Way Hull. Broken keel and cradle, a torn-off engine, and a surviving
// lantern room. The abandoned spindle coasts on its original bearings.
function wreck(p) {
  const bow = group(p,[-9,1.5,0],[.09,.29,-.2]);
  span(bow,[0,0,0],24,5.4,6,8);
  box(bow,carbon,[-6,0,0],[10,7.8,9.2],.68);
  cabin(bow,[-6,3.8,0],[10.5,5.4,10],9);
  lamp(bow,[-6,9.35,0],2.54);
  cyl(bow,steel,[-6,13,0],.27,2);
  for (const s of sides) {
    const face = group(bow,[0,0,s*4.5],[0,s===1 ? 0 : PI,0]);
    guard(face,[-6*s,-.48,.31],8.7,1.83);
    box(face,steel,[-6*s,-2.3,.58],[8,.67,.94]);
    box(face,gold,[-8*s,-2.29,1.07],[2,.32,.16]);
    beam(bow,honey,[-7,-2,3*s],[-15,-4,s*5.6],.72);
    beam(bow,yellow,[-15,-4,5.6*s],[-18,-1+2*s,5.4*s],.87);
    beam(bow,steel,[10,2,s*3],[15,2+s*2,s*4],.48);
    beam(bow,copper,[8,-2,3*s],[13,-4,s*3.3],.39);
    pipe(bow,ink,[[10,2,3*s],[14,0,7*s],[19,-2,7*s],[18,3,8*s],[16,4,8*s]],.39);
  }
  // The cable-spool shaft is part of the carriage rather than the debris.
  const shaft = moving(group(bow,[4.7,0,0]),'Spindle');
  reel(group(shaft,null,[0,0,-right]),5.92,6.1,5);
  const stern = group(p,[16,-5,-2],[.41,-.42,.2]);
  cabin(stern,[0,0,0],[6.7,6.8,9.8],6);
  for (const s of sides) {
    const motor = group(stern,[s>0 ? 2 : 0,0,3.3*s],[0,-.2*s,s>0 ? .72 : .03]);
    cyl(motor,ink,[4,0,0],3.1,6,'x');
    cyl(motor,yellow,[4.2,0,0],3.3,2,'x');
    cyl(motor,steel,[7,0,0],2.2,3,'x',12,2.67);
    ring(motor,carbon,[8.5,0,0],2.46,.42,'x');
    cyl(motor,ink,[8.55,0,0],2.08,.23,'x');
    cyl(motor,s>0 ? copper : amber,[8.71,0,0],1.72,.21,'x');
    beam(stern,honey,[0,1,3*s],[-7,2*s,4*s],.58);
    beam(stern,steel,[0,-1,3*s],[-5,-4,4*s],.43);
  }
  pipe(p,copper,[[-6,-.5,3],[1,-9,6],[6,-11,6],[9,-9,4],[13,-7,3]],.26);
  const fragments = moving(group(p,[4,-1,0]),'Shards');
  // Keep the loose plates outboard of the swept profile of the wreck.
  for (let i=0; i<(p.far ? 9 : 32); i++) {
    const r = 5 + i*1.31%12, a = i*2.4, size = i<9 ? 1.7 : .54;
    box(fragments,[yellow,steel,carbon,ivory][i%4],[r*cos(a),r*sin(a),(i%2 ? 1 : -1)*(9+i%6)],
      [size,size*.36,size*(1.13+cos(i))],0,[a,2*a,i]);
  }
}

// Linear fade down a rotating lamp beam. Both beams are one additive draw.
function beamLight(p, side) {
  const g = new T.CylinderGeometry(4.8,1.86,20,p.far ? 10 : 24,p.far ? 3 : 6,true);
  const colors = [];
  const a = g.attributes.position;
  for (let i=0; i<a.count; i++) {
    const v = (10-a.getY(i))/20;
    const k = v**2.2 * (.09+.22*(.5+.5*cos(a.getX(i)*2))**6);
    colors.push(k,.57*k,.18*k);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  mesh(p,g,basic(0xffffff,.93),[14*side,0,0],[0,0,-side*right]);
}

// A free-floating sea mark. The Fresnel barrel, not the whole tower,
// turns. The suspended counterweight keeps the lamp clear of the truss.
function beacon(p) {
  cyl(p,carbon,[0,-5,0],6.7,6,'y',10,9.08);
  cyl(p,yellow,[0,-1.38,0],9.52,1.89,'y',12);
  cyl(p,steel,[0,-14,0],2.63,16,'y',10,4.2);
  cyl(p,carbon,[0,-18,0],3.58,6);
  cyl(p,honey,[0,-22,0],3.35,3,'y',10,3.86);
  cyl(p,steel,[0,-24.4,0],1.83,2.31);
  ball(p,amber,[0,-25.8,0],.81);
  radial(p,4,q=>{
    beam(q,honey,[0,-14,3],[0,-2,8.53],.65);
    box(q,carbon,[0,-6,8],[3.1,9,3.47],.49);
    guard(q,[0,-4.7,9.77],3.12,1);
    box(q,ivory,[0,-8.69,8],[3.31,1.44,3.7]);
    box(q,blue,[0,-2,8],[4.15,2.4,4.11]);
    box(q,glass,[0,-2,10.1],[2.97,.84,.27]);
    beam(q,steel,[0,-1,6.8],[0,10.2,3.4],.5);
    beam(q,carbon,[0,-1,5.5],[0,10.2,3.1],.74);
    beam(q,yellow,[0,6,4],[-6,0,0],.35);
    beam(q,honey,[0,6,4],[0,0,6],.67);
    pipe(q,copper,[[0,10,3],[0,7,5],[0,1,7.5],[0,-4,8]],.24);
  },PI/4);
  ring(p,steel,[0,.1,0],8.4,.29,'y');
  cyl(p,carbon,[0,9.4,0],6.22,2.4);
  cyl(p,yellow,[0,10.6,0],6.84,.92);
  radial(p,16,(q,i)=>{
    box(q,i%2 ? gold : white,[0,9.44,6.18],[1.76,.45,.43]);
    if (!p.far) box(q,steel,[0,11.8,6.5],[.22,1.9,.22]);
  });
  if (!p.far) ring(p,alloy,[0,12.7,0],6.5,.13,'y');
  const lens = moving(group(p,[0,16.1,0]),'Lens');
  lamp(lens,[0,0,0],4.27);
  for (const s of sides) {
    const head = group(lens,null,[0,0,-right*s]);
    rim(head,carbon,1.93,2.61,3.9,1.7);
    rim(head,honey,2,2.64,4.85,.6);
    cyl(head,white,[0,5.21,0],2,.32);
    beamLight(lens,s);
  }
  cyl(p,carbon,[0,22.07,0],4.4,1.54,'y',12,1.53);
  cyl(p,steel,[0,24,0],.31,4.3);
  cyl(p,honey,[0,24.7,0],.75,1.37);
  ball(p,gold,[0,26.1,0],.64);
}

// The keepers' roll. Suspended rows of name plates turn inside the empty
// lamp cage, under the outward-pointing, polished double chevron.
function monument(p) {
  const roll = moving(group(p),'Roll');
  radial(roll,10,(q,i)=>{
    const h = 20 + 1.35*cos(i*1.257);
    box(q,carbon,[0,1,5.7],[3.44,h,.96],.28);
    box(q,steel,[0,1,6.13],[3.04,h-.95,.36]);
    guard(q,[0,h/2-.27,6.39],3.08,.97);
    box(q,gold,[0,1-h/2,6.14],[2.61,.41,.25]);
    if (p.far) return;
    for (let j=0; j<21; j++) {
      const w = 1.25 + .51*sin(57*i+61*j), y = (j-10)*.77 + .51;
      box(q,ivory,[w/2-.81,y,6.36],[w,.21,.13]);
      box(q,j%7 ? honey : white,[-1.15,y,6.37],[.24,.27,.14]);
    }
  });
  for (const s of sides) {
    cyl(p,carbon,[0,1+s*13,0],10,3);
    cyl(p,yellow,[0,1+s*14.2,0],10.45,1);
    cyl(p,steel,[0,1+s*15.6,0],7.53,2.6);
    cyl(p,honey,[0,1+s*11.6,0],7.03,.82);
    radial(p,16,(q,i)=>{
      box(q,i%2 ? copper : alloy,[0,1+s*12.8,9.76],[3.61,1.62,.85]);
      box(q,i%2 ? gold : white,[0,1+s*12.8,10.27],[1.8,.43,.27]);
    });
  }
  for (const s of sides) {
    box(p,carbon,[s*9.1,1,0],[2.8,29,4.2],.64);
    box(p,ivory,[s*9.17,1,0],[2.08,30,4.43]);
    box(p,yellow,[s*11.3,-4,0],[3.1,21,2.65],.41);
    box(p,steel,[s*14,-9,0],[2.04,12,1.3]);
    beam(p,yellow,[s*9,16,0],[0,24,0],1.53);
    beam(p,ivory,[s*5,15.8,0],[0,20.2,0],.74);
    for (const t of sides) {
      box(p,ink,[s*9.1,1,2.26*t],[.8,22.1,.17]);
      box(p,gold,[s*9.1,1,2.36*t],[.31,19,.14]);
    }
  }
  cyl(p,carbon,[0,-18.5,0],4.1,6,'y',10,6.45);
  cyl(p,ivory,[0,-21,0],4.8,1.29);
  cyl(p,steel,[0,-23,0],2.14,3.4);
  cyl(p,honey,[0,-25,0],1.18,1.94);
}

// A signal propagating both ways through an interrupted chain of lamps.
// Floating, opposing wavefronts are intentionally free of any central mast.
function anomaly(p) {
  const interval = moving(group(p),'Interval'), echo = moving(group(p),'Echo');
  ball(p,white,[0,0,0],2.5);
  for (const s of sides) {
    const facing = [.32*s,.23*s,s>0 ? 0 : PI];
    const wave = group(s>0 ? interval : echo,null,facing);
    const tint = s>0 ? gold : ice, halo = s>0 ? 0xff921a : 0x3e8cff;
    for (let i=0; i<4; i++) {
      const radius = 4+i*3.62;
      const q = group(wave,[0,0,s*(6-i*2)],[0,0,.71*i]);
      ring(q,tint,[0,0,0],radius,.22,'z',4.15);
      ring(q,basic(halo,.11),[0,0,0],radius,.8,'z',4.15);
      ball(q,white,[radius,0,0],.6+i*.22);
      if (!p.far) for (let j=0; j<26; j++) {
        const a = j*.157;
        ball(q,tint,[radius*cos(a),radius*sin(a),.84],.122+.08*sin(j*4));
      }
    }
    for (let i=0; i<5; i++) ball(wave,basic(halo,.11),[0,0,0],3.1+i*.73);
    // The two receivers share a drive, so only the signals pass
    // through one another when the echo comes back around.
    const cradle = group(group(interval,null,facing),null,[right,0,0]);
    rim(cradle,carbon,19.26,21.09,0,2.8,2.09);
    rim(cradle,steel,19.61,20.55,0,3.6,2.03);
    rim(cradle,tint,19.01,19.37,0,1.23,2);
    for (let i=-2; i<=2; i++) {
      const q = group(cradle,null,[0,i*.49,0]);
      box(q,i ? yellow : ivory,[0,0,20.18],[4.1,4.17,4.3],.46);
      box(q,ink,[0,0,18.19],[3.54,3.42,1.2],.27);
      cyl(q,tint,[0,0,17.5],1.23,.53,'z');
      if (i===0) lamp(q,[0,0,24.22],2.2,[right,0,0]);
      else for (const side of sides) guard(q,[0,2.13*side,20.1],3.7,1.27,[side>0 ? -right : right,0,0]);
    }
  }
}
