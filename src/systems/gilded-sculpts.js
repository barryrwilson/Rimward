// Auction houses of the Gilded Chain. All finishes, including the scales
// and their raised margins, are batched into the same two surface channels.
import * as T from 'three';
import { group, mesh, box, cyl, ball, beam, basic, moving } from './freehold-kit.js';
import { bakePlace } from './rigged-places.js';
import { GILDED } from './gilded-paint.js';

const { black, ceramic, slate, ivory, pearl, gold, bronze, teal } = GILDED;
const aqua = basic(GILDED.turquoise), white = basic(GILDED.ice);
const { PI, sin, cos } = Math;
const quarter = PI / 2, tau = 2 * PI, sides = [-1, 1];

export function bakeGildedSculpt(kind, far) {
  const root = group();
  root.far = far;
  ({ station, gate, wreck, beacon, monument, anomaly })[kind](root);
  // Each piece is one polished plate, including the overlapping scales.
  // Sample a single patch of enamel instead of wrapping the entire fleet
  // atlas around each narrow moulding and stretching its repeating edges.
  root.traverse((o) => {
    const uv = o.geometry?.attributes.uv;
    if (!uv || o.finish.channel) return;
    for (let i=0; i<uv.count; i++) {
      uv.setXY(i,.53+.061*uv.getX(i),.009+.021*uv.getY(i));
    }
  });
  return bakePlace(root);
}

function radial(p, n, draw, offset = 0) {
  for (let i = 0; i < n; i++) draw(group(p, null, [0, offset + tau * i / n, 0]), i);
}

// Profiles travel up the outside and back along the inside of a closed
// shell. Most pieces use the same axis, including the turned gold mouldings.
function turn(p, m, profile, n = 64, arc = tau) {
  const path = profile.map(([r,y]) => new T.Vector2(r,y));
  path.push(path[0]);
  return mesh(p, new T.LatheGeometry(path, p.far ? Math.max(6, n / 2) : n, 0, arc), m);
}

// Each segment gets its own normal so the turned metal keeps sharp ledges.
// The far tier only needs the silhouette.
function band(p, m, r, y, w, h, n = 48) {
  const a = y - h / 2, b = y + h / 2;
  const profile = [[r-w,a], [r,a], [r,b], [r-w,b]];
  if (p.far) return turn(p,m,profile,n);
  const v = [], uv = [], ix = [];
  for (let i=0; i<n; i++) {
    const s = tau*i/n, t = tau*(i+1)/n;
    for (let j=0; j<4; j++) {
      const [u,y0] = profile[j], [d,y1] = profile[(j+1)%4];
      const start = v.length/3;
      v.push(sin(s)*u,y0,cos(s)*u, sin(t)*u,y0,cos(t)*u,
        sin(t)*d,y1,cos(t)*d, sin(s)*d,y1,cos(s)*d);
      uv.push(0,0, 1,0, 1,1, 0,1);
      ix.push(start,start+1,start+2, start+2,start+3,start);
    }
  }
  surface(p,m,v,ix,uv);
}

// A loft of chamfered cross sections. Rings are [height, half-width,
// half-depth, centre offset]. They can sweep out as well as taper.
function blade(p, m, rings) {
  const v = [], ix = [], uv = [];
  const corners = [[0,1], [.8,.7], [1,0], [.8,-.7], [0,-1], [-.8,-.7], [-1,0], [-.8,.7]];
  for (const [j, [y, w, d, z = 0]] of rings.entries()) {
    for (const [k,[x,t]] of corners.entries()) {
      const a = j * 8 + k, b = j * 8 + (k + 1) % 8;
      v.push(w*x,y,z+d*t);
      uv.push(x*.5+.5,j/(rings.length-1));
      if (j) ix.push(a-8,b-8,b, b,a,a-8);
    }
  }
  const end = 8 * (rings.length - 1);
  for (let i = 1; i < 7; i++) ix.push(0,i+1,i, end,end+i,end+i+1);
  surface(p,m,v,ix,uv);
}

function surface(p, material, points, indices, uv, colors) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points,3));
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv,2));
  if (colors) g.setAttribute('color', new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return mesh(p,g,material);
}

// Lay overlapping ogives on a surface of revolution. Its meridian returns
// [radius, height] from the lower edge to the crown. Each tile has its own
// bevel, a narrow inlaid lip and a raised spine catching the key light.
function scales(p, m, rim, count, rows, profile, relief) {
  if (p.far) return;
  const positions = [], uv = [], ix = [], rgb = [];
  const enamel = new T.Color(m), metal = new T.Color(rim);
  const outline = [[0,0], [.33,.28], [.49,.57], [.48,1.22], [-.48,1.22], [-.49,.57], [-.33,.28]];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < count; i++) {
      const start = positions.length / 3;
      function put(u, v, height, color) {
        const a = tau * (i + (j % 2) / 2 + u) / count;
        const [r,y] = profile(Math.min(1,(j+v)/rows));
        positions.push((r+height)*sin(a), y, (r+height)*cos(a));
        uv.push(.5+u,v);
        rgb.push(color.r,color.g,color.b);
      }
      put(0,.61,relief*1.3,enamel);
      for (const [u,v] of outline) put(u*.92,v*.91+.065,relief*(1.04-.68*v),enamel);
      for (const [u,v] of outline) put(u,v,relief*(.68-.53*v),metal);
      for (let k = 0; k < 7; k++) {
        const a = start + 1 + k, b = start + 1 + (k+1)%7;
        ix.push(start,a,b, a,a+7,b+7, b+7,b,a);
      }
    }
  }
  surface(p,0xffffff,positions,ix,uv,rgb);
}

// Recessed rows separated by a gold rail. Shorter glazing at every
// pressure door sets the scale of each salon, even from the far side.
function gallery(p, r, y, h, n, rows) {
  band(p,black,r,y,.28,h);
  for (const s of sides) band(p,gold,r+.06,y+s*h*.49,.24,.07);
  const panes = p.far ? Math.floor(n/3) : n;
  const levels = p.far ? 1 : rows, pitch = tau*r/panes;
  radial(p,panes,(q,i) => {
    for (let j=0; j<levels; j++) {
      const dy = h * ((j+.5)/levels-.5)*.82;
      box(q,(i+j)%5 ? aqua : white,[0,y+dy,r+.006],
        [pitch*(i%4 ? .64 : .32), h*(p.far ? .32 : .49)/levels,.038]);
    }
    if (!p.far && i%4 === 0) {
      box(q,bronze,[pitch*.49,y,r+.025],[.052,h,.08]);
    }
  });
}

// Double ended relay finial. The tip light sits in a turned ferrule.
function finial(p, y, h) {
  const q = group(p,[0,y,0],h < 0 ? [PI,0,0] : null);
  q.scale.setScalar(Math.abs(h));
  turn(q,gold,[[.02,0],[.17,0],[.13,.12],[.07,.19],[.13,.28],[.07,.37],
    [.032,.46],[.012,1],[.002,1],[.002,0]],12);
  ball(q,white,[0,1,0],.025);
}

function station(p) {
  // The observation gallery travels between two fixed copper races.
  const rotunda = moving(group(p),'Rotunda');
  gallery(rotunda,6.35,1.82,1.2,168,3);
  band(rotunda,ivory,6.46,2.36,.32,.14);
  band(rotunda,ivory,6.45,1.28,.26,.12);
  radial(rotunda,12,(q,i) => {
    const r = group(q,[0,1.82,6.4]);
    blade(r,gold,[[-.61,.44,.15],[-.13,.25,.22],[.34,.26,.2],[.59,.31,.16]]);
    blade(r,ivory,[[-.56,.31,.17],[-.1,.19,.22],[.59,.2,.18]]);
    ball(r,black,[0,.03,.19],[.165,.255,.065]);
    ball(r,i%3 ? aqua : white,[0,.03,.238],[.062,.15,.046]);
  });

  // Onyx cupola divided by eight meridian ribs, each faced in ivory.
  turn(p,ceramic,[[.01,2.36],[6.2,2.36],[6.71,2.52],[6.62,2.68],
    [5.85,2.85],[5.63,3.26],[.01,3.26]],96);
  band(p,gold,6.73,2.52,.14,.075,96);
  band(p,ivory,6.58,2.66,.7,.14,96);
  gallery(p,5.49,3,.38,144,1);
  const dome = (t) => [5.18*cos(1.025*t),3.19+3.37*sin(1.025*t)];
  const arc = Array.from({length:13},(_,i)=>dome(i/12));
  turn(p,black,[[.01,3.18],...arc,[.01,6.09]],96);
  scales(p,ceramic,bronze,64,8,dome,.095);
  radial(p,8,(q) => {
    for (const [m,w,offset] of [[gold,.195,.13],[ivory,.103,.19]]) {
      blade(q,m,arc.map(([r,y],i)=>[y,w*(i===0 ? 2 : 1),.16,r+offset]));
    }
  });
  band(p,ivory,5.45,3.25,.35,.21,96);
  band(p,gold,5.46,3.38,.29,.065,96);
  turn(p,black,[[.01,5.9],[2.95,5.9],[3.24,6.08],[2.72,6.33],[1.52,6.65],[.01,6.65]]);
  band(p,gold,3.26,6.08,.15,.09);
  turn(p,ivory,[[2.88,6.26],[2.25,6.57],[1.42,6.68],[1.41,6.43],[2.45,6.15]]);
  gallery(p,1.46,6.8,.32,48,1);
  ball(p,black,[0,6.89,0],[1.27,.78,1.27]);
  band(p,gold,1.58,6.98,.49,.1,32);
  radial(p,8,(q) => {
    blade(q,gold,[[6.94,.065,.08,1.27],[7.33,.05,.13,1.07],[7.63,.05,.12,.49],[7.67,.07,.17,.15]]);
  });
  finial(p,7.54,2.15);

  // Ivory eaves over the pressure doors. The free ends of the bridges
  // alternate with the taller mooring towers, never crossing their paths.
  turn(p,black,[[.01,-1.52],[7.43,-1.52],[8.73,-.8],[8.68,-.52],
    [8.29,.24],[8.48,.42],[7.89,1.1],[6.93,1.2],[.01,1.2]],96);
  gallery(p,8.59,-.21,.54,224,2);
  band(p,gold,8.74,-.58,.62,.12,96);
  band(p,gold,8.78,.15,.54,.13,96);
  const eave = (t)=>[8.73-.71*t,.22+.87*t];
  turn(p,ivory,[eave(0),eave(1),[6.95,1.13],[6.88,.28]],96);
  scales(p,pearl,bronze,96,3,eave,.085);
  band(p,gold,8.13,1.1,.63,.1,96);
  radial(p,12,(q) => bridge(q));
  radial(p,8,(q) => tower(q),PI/8);

  // The lower vault tapers around three lit decks. Ribbed spurs start
  // under the gallery arms and converge around the downward relay.
  turn(p,ceramic,[[.01,-6.32],[1.31,-6.32],[1.96,-5.43],[3.9,-4.43],
    [5.88,-3.12],[7.48,-2.19],[8.56,-1.07],[8.74,-.74],[.01,-.74]],96);
  for (const [r,y,n] of [[7.84,-1.88,176],[6.06,-3.26,144],[3.63,-4.85,96]]) {
    gallery(p,r,y,.51,n,2);
    band(p,ivory,r+.03,y-.28,.47,.14);
  }
  radial(p,12,(q) => {
    blade(q,black,[[-6.12,.12,.23,1.57],[-4.59,.23,.4,3.77],[-3.27,.36,.43,5.9],
      [-2.1,.48,.54,7.7],[-.78,.57,.67,8.41]]);
    blade(q,gold,[[-6.12,.048,.08,1.79],[-4.59,.074,.08,4.14],[-3.27,.08,.1,6.3],
      [-2.1,.089,.08,8.19],[-.78,.12,.13,9]]);
  });
  band(p,gold,1.77,-5.98,.4,.21,32);
  gallery(p,1.14,-6.42,.46,40,1);
  ball(p,black,[0,-6.6,0],[1.06,.92,1.06]);
  finial(p,-7.37,-1.65);
}

function bridge(p) {
  const q = group(p,[0,-.61,8.17],[quarter,0,0]);
  const path = [[0,.81,.41],[.95,.66,.34],[3.35,.53,.3],[3.82,.36,.26]];
  blade(q,black,path);
  for (const s of sides) {
    const cap = group(q,null,[0,s<0 ? PI : 0,0]);
    blade(cap,gold,path.map(([y,w,d])=>[y,w,.115,d*.84]));
    blade(cap,ivory,path.map(([y,w,d])=>[y,w*.87,.093,d*.99]));
    for (let i=0; i<(p.far ? 3 : 12); i++) {
      const y = .72 + i*(p.far ? 1 : .25);
      box(q,i%4 ? aqua : white,[s*(.709-.055*y),y,0],[.046,p.far ? .61 : .172,.108]);
    }
  }
  box(q,gold,[0,3.81,0],[.63,.08,.46]);
  box(q,black,[0,3.85,0],[.51,.04,.34]);
  box(q,white,[0,3.88,0],[.31,.03,.08]);
}

function tower(p) {
  const q = group(p,[0,.61,7.71]);
  blade(q,gold,[[0,.66,.58],[1.32,.39,.44],[2,.5,.51],[2.67,.29,.32],[4.56,.21,.23],[5,.035,.05]]);
  for (const s of sides) {
    const face = group(q,null,[0,s<0 ? PI : 0,0]);
    blade(face,ivory,[[0,.55,.27,.34],[1.64,.31,.21,.28],[2.6,.24,.14,.23],
      [4.52,.17,.13,.14],[4.98,.02,.03,0]]);
    blade(face,black,[[.08,.12,.03,.61],[1.41,.14,.14,.42],[2,.38,.13,.48],
      [2.58,.12,.06,.37],[4.14,.02,.04,.29]]);
    ball(face,gold,[0,2,.56],[.18,.32,.1]);
    ball(face,aqua,[0,2,.64],[.1,.19,.06]);
  }
}

// The race is carried on bearings inside the oval. Its indexing and the
// caustics are independent of the two stationary inspection houses.
function gate(p) {
  const frame = group(p);
  frame.scale.y = 1.19;
  const prism = moving(group(frame),'Prism');
  const seat = group(prism,null,[quarter,0,0]);
  const casework = group(frame,null,[quarter,0,0]);
  // Keep even the shortest chord outside the canonical 3.2-unit bore.
  band(seat,teal,3.54,0,.32,2.29,128);
  band(seat,aqua,3.26,0,.042,1.53,128);
  band(casework,black,4.99,0,1.46,1.93,96);
  band(casework,gold,5.08,0,.15,1.68,96);
  band(casework,ivory,5.13,0,.11,1.39,96);
  for (const s of sides) {
    const f = group(casework,null,[s<0 ? PI : 0,0,0]);
    turn(f,black,[[3.51,.71],[5.06,.71],[4.86,1.19],[4.47,1.51],[3.69,1.66],[3.52,1.38]],96);
    const mantle = (t) => [3.74+1.25*cos(quarter*(.18+.79*t)),.82+.89*sin(quarter*(.18+.79*t))];
    scales(f,ceramic,bronze,64,5,mantle,.064);
    band(f,gold,5.07,.89,.14,.17,96);
    band(f,ivory,3.85,1.53,.33,.32,96);
    band(f,gold,3.9,1.7,.13,.075,96);
    band(f,gold,3.57,1.51,.06,.31,96);
    const lip = group(seat,null,[s<0 ? PI : 0,0,0]);
    band(lip,black,3.53,1.21,.295,.32,128);
    band(lip,white,3.29,1.34,.062,.14,128);
    band(lip,gold,3.55,1.31,.08,.23,128);
    radial(lip,64,(q,i) => {
      box(q,i%8 ? ivory : gold,[0,1.387,3.38],[.291,.071,.151]);
      box(q,i%8 ? aqua : white,[0,1.435,3.38],[.135,.044,.053]);
      if (!p.far) box(q,white,[0,.868,3.248],[.048,.18,.05]);
    });
    radial(f,8,(q,i) => {
      const seal = group(q,[0,1.62,4.16],[quarter,0,0]);
      blade(seal,gold,[[-.49,.15,.095],[-.21,.4,.23],[.22,.29,.27,.155],[.86,.11,.21,.68]]);
      blade(seal,i%2 ? ivory : black,[[-.42,.12,.087,-.08],[-.2,.31,.22,-.075],
        [.22,.21,.26,.09],[.86,.07,.22,.61]]);
      ball(q,gold,[0,1.91,4.02],[.196,.103,.237]);
      ball(q,aqua,[0,1.996,4.02],[.107,.071,.136]);
    });
  }
  for (const s of sides) {
    const wing = group(p,[s*4.68,0,0],[0,s<0 ? PI : 0,0]);
    salon(wing);
  }
  caustic(moving(group(frame),'Veil'),3.24,true);
}

// A scalloped translucent lip leaves the centre clear in flight. The same
// current closes around the dark core of the independent Shimmer.
function caustic(q, r, bore) {
  const n = q.far ? 64 : 160, rows = q.far ? 12 : 34;
  const v = [], rgb = [], ix = [];
  for (let j=0; j<=rows; j++) {
    const t = j/rows, radius = r*((bore ? .38 : .21)*(1-t)+t);
    for (let i=0; i<n; i++) {
      const a = tau*i/n;
      const x = a - (bore ? 1.3 : 2.8)*t + .051*cos(9*a+9*t);
      const line = (.5+.5*sin(12*x + 1.3*sin(5*a-15*t)))**5;
      const value = bore ? t**4*(.23+.52*line+.41*t**10)
        : 5*t*(1-t)*(.09+.28*line+.09*cos(4*x)) + .6*(1-t)**8;
      v.push(radius*cos(a),radius*sin(a),.4*sin(PI*t)*sin(4*x));
      rgb.push(.31*value,value,.92*value);
      const u = j*n+i, w = j*n+(i+1)%n;
      if (j) ix.push(u-n,u,w, w,w-n,u-n);
    }
  }
  surface(q,basic(0xffffff,.995),v,ix,null,rgb);
}

function salon(p) {
  // Dual-sided pressure lock. Compressed tiers of sealed transfer pods
  // are visible through the black recess, framed by a pair of gold arches.
  const core = group(p,[2.32,0,0]);
  blade(core,ceramic,[[-2.64,1.74,.77],[-1.89,2.12,1.21],[1.94,2.12,1.21],[2.8,1.49,.71]]);
  for (const [x,w,h] of [[.62,.59,3.02],[4.06,.36,2.28]]) {
    const bearing = group(p,[x,0,0]);
    blade(bearing,gold,[[-h,.15,.36],[-h+.46,w,1.4],[h-.42,w,1.4],[h,.19,.62]]);
    blade(bearing,black,[[-h+.07,.08,.58],[-h+.52,w*.82,1.54],[h-.48,w*.82,1.54],[h-.06,.14,.54]]);
    for (const s of sides) {
      const face = group(bearing,null,[0,s<0 ? PI : 0,0]);
      blade(face,ivory,[[-h+.56,w*.35,.18,1.37],[-.31,w*.6,.24,1.39],
        [h-.5,w*.46,.16,1.43],[h-.28,.05,.12,1.1]]);
      blade(face,bronze,[[-h+.42,.02,.07,1.4],[.51,.09,.09,1.56],[h-.51,.035,.065,1.56]]);
      ball(face,gold,[0,.53,1.67],[.235,.31,.13]);
      ball(face,teal,[0,.53,1.77],[.167,.235,.08]);
      ball(face,white,[0,.53,1.84],[.061,.112,.052]);
    }
    finial(bearing,h-.07,x<1 ? .97 : .59);
    finial(bearing,-h+.03,-.72);
  }
  for (const s of sides) {
    const q = group(core,[0,s*1.47,0],[0,0,-quarter]);
    blade(q,gold,[[-1.64,.82,1.49],[-.91,.75,1.41],[.84,.51,1.26],[1.74,.81,1.23]]);
    blade(q,ivory,[[-1.61,.74,1.52],[-.92,.67,1.49],[.84,.47,1.32],[1.68,.74,1.3]]);
  }
  for (const s of sides) {
    const side = group(core,null,[0,s<0 ? PI : 0,0]);
    for (const dir of sides) {
      const panel = group(side,[0,dir*2.04,1.07],[0,0,-quarter]);
      blade(panel,gold,[[-1.38,.074,.11],[0,.34,.24],[1.38,.074,.11]]);
      blade(panel,black,[[-1.27,.041,.14],[0,.24,.28],[1.27,.041,.14]]);
      for (const k of sides) {
        beam(panel,bronze,[0,k*.13,.28],[0,k*1.28,.097],.028);
        box(panel,aqua,[0,k*.49,.24],[.073,.33,.052]);
      }
      ball(panel,gold,[0,0,.27],[.146,.2,.055]);
      ball(panel,teal,[0,0,.318],[.089,.14,.035]);
    }
    box(side,black,[0,0,1.08],[2.91,2.96,.26]);
    for (const x of sides) {
      box(side,gold,[x*1.362,0,1.247],[.056,2.81,.085]);
      box(side,ivory,[x*1.435,0,1.18],[.105,2.84,.19]);
    }
    for (let i=-1; i<=1; i++) {
      const q = group(side,[0,i*.76,1.22]);
      box(q,bronze,[0,-.33,0],[2.74,.068,.72]);
      box(q,aqua,[0,-.264,.26],[2.21,.042,.08]);
      ball(q,black,[0,0,.13],[1.09,.258,.67]);
      ball(q,ivory,[0,.085,.13],[1.09,.145,.712]);
      ball(q,gold,[0,.031,.214],[1.135,.063,.634]);
      if (!p.far) for (let j=-7; j<=7; j++) {
        box(q,j%4 ? aqua : white,[j*.1,-.076,.771-.0037*j*j],[.076,.05,.053]);
      }
    }
  }
  // Short transfer ways stop well shy of the inbound spawn plane.
  for (const s of sides) {
    const walk = group(p,[1.55*s+2.32,-1.83,1.18],[quarter,0,0]);
    blade(walk,black,[[0,.76,.33],[1.2,.65,.24],[2.95,.45,.15],[3.23,.23,.11]]);
    for (const k of sides) {
      const q = group(walk,null,[0,k<0 ? PI : 0,0]);
      blade(q,gold,[[0,.74,.14,.21],[1.2,.65,.14,.14],[2.95,.51,.09,.084],[3.23,.23,.08,.068]]);
      blade(q,ivory,[[0,.65,.12,.266],[1.17,.57,.11,.21],[2.95,.4,.085,.123],[3.24,.21,.08,.085]]);
      for (let j=0; j<(p.far ? 4 : 20); j++) {
        const t = j*(p.far ? .68 : .14);
        box(q,j%4 ? aqua : white,[.666-.08*t,t+.21,.133-.024*t],[.055,.066,.085]);
      }
    }
  }
}

// The Galleon. The stern still carries the vault doors. Along the split,
// the ceramic shell has peeled back from the pressure ribs and conduits.
function wreck(p) {
  const spine = group(p,null,[quarter,0,0]);
  const bow = group(spine,[-.37,-1.04,0],[.04,.08,-.07]);
  const aft = group(spine,[.96,.61,-.51],[-.16,-.47,-.24]);
  bow.scale.z = .66;
  aft.scale.z = .66;
  turn(bow,black,[[.01,-8.55],[.52,-8.52],[1.41,-7.81],[2.48,-5.22],
    [2.68,-3.61],[2.56,-.47],[1.92,-.42],[1.84,-4.5],[.01,-7.96]],48);
  turn(aft,ceramic,[[2.48,.41],[2.7,2.94],[2.33,5.47],[1.9,6.85],
    [.02,6.85],[.02,5.92],[1.82,4.6],[1.91,.41]],48);
  band(bow,gold,1.51,-7.72,.21,.13,48);
  gallery(bow,1.85,-6.97,.47,36,1);
  gallery(aft,2.38,5.48,.45,56,2);
  band(aft,gold,2.15,6.29,.18,.103,48);
  for (const [part,dir] of [[bow,-1],[aft,1]]) {
    const shell = group(part,null,[dir<0 ? PI : 0,0,0]);
    for (let j=0; j<3; j++) {
      const y = 1.37 + 1.35*j;
      band(shell,ivory,2.79,y,.36,.24,48);
      if (!p.far) band(shell,gold,2.81,y-.12,.28,.057,48);
    }
    radial(shell,10,(q,i)=>{
      const offset = .34*cos(11*i+dir);
      const tile = group(q,[0,.57+offset,0],[i%4 ? -.04 : .17,0,0]);
      blade(tile,gold,[[-.56,.23,.09,2.63],[.23,.72,.16,2.71],[2.69,.76,.16,2.85],[4.15,.07,.08,2.57]]);
      blade(tile,i%3 ? ceramic : ivory,[[-.53,.18,.13,2.67],[.24,.66,.24,2.72],
        [2.67,.69,.24,2.86],[4.11,.03,.12,2.61]]);
      if (!p.far) {
        blade(tile,slate,[[.21,.06,.07,2.95],[1.41,.13,.05,3.11],[2.68,.04,.03,3.1]]);
        for (let j=0; j<5; j++) {
          const t = .44*j;
          box(tile,black,[0,.72+t,3.011+.061*t],[1.04,.04,.09]);
        }
      }
      // Conduits terminate at different depths on either side of the break.
      const reach = .38+.33*sin(i*7+dir);
      cyl(q,i%2 ? bronze : slate,[0,.42-reach,2.05],.14,reach*2+.35,'y',8);
      beam(q,gold,[0,.42,2.1],[.16,.03-reach*1.47,1.79],.04);
      if (!p.far) beam(q,black,[-.28,.76,2.23],[.22,-reach,2.5],.083);
      if (i%3===0) box(q,aqua,[0,.45-2*reach-.22,2.05],[.17,.14,.17]);
    });
    for (let j=0; j<3; j++) band(shell,slate,1.98,.49+.68*j,.24,.13,32);
    turn(shell,black,[[.05,1.81],[1.83,1.81],[1.87,2.83],[.05,2.83]],36);
    band(shell,bronze,1.36,1.76,.18,.28,32);
    band(shell,teal,.82,1.67,.14,.27,32);
  }
  for (const s of sides) {
    const wing = group(bow,[s*1.77,-5.38,0],[0,s*quarter,0]);
    blade(wing,ivory,[[0,.19,.15,0],[2.21,.43,.64,1.27],[4.8,.37,.75,2.32],[6.22,.06,.07,2.71]]);
    blade(wing,black,[[.6,.18,.13,.59],[2.43,.46,.53,1.48],[4.73,.38,.55,2.47],[6.17,.06,.05,2.71]]);
    blade(wing,gold,[[2.3,.09,.06,1.98],[4.78,.08,.05,3.03],[6.21,.01,.03,2.75]]);
    const nozzle = group(aft,[s*1.31,6.51,0]);
    for (const [r,m] of [[1.07,black],[.89,gold],[.73,ceramic],[.59,teal]]) band(nozzle,m,r,.46,.18,.93,24);
    band(nozzle,bronze,1.11,.81,.08,.085,24);
    radial(nozzle,12,(f)=>box(f,slate,[0,.47,1.064],[.12,.54,.088]));
  }
  for (let j=0; j<(p.far ? 11 : 41); j++) {
    const t = 2.4*j, r = 2.17 + 2.02*sin(3.27*j);
    const q = group(spine,[r*cos(t),.87*sin(4.23*j),r*sin(t)],[t,2*t,-.4*t]);
    const d = .16+.12*cos(.84*j);
    blade(q,[ivory,bronze,slate,black][j%4],[[-1.61*d,.2*d,.13*d],[0,d,.46*d],[d,.4*d,.16*d]]);
  }
}

// Sale-lane lantern. Three swept fins cradle a rotating shutter with
// narrow windows. The light source and the conical counterweight are fixed.
function beacon(p) {
  turn(p,ceramic,[[.01,-6.15],[.47,-5.51],[1.28,-4.01],[1.66,-2.62],
    [1.47,-1.38],[1.01,-.71],[.03,-.41]],48);
  finial(p,-5.59,-1.26);
  for (const [y,r] of [[-4.31,1.21],[-2.95,1.73],[-1.81,1.61]]) {
    band(p,gold,r,y,.24,.17,40);
    band(p,ivory,r+.035,y+.14,.29,.17,40);
  }
  gallery(p,1.48,-1.1,.46,40,2);
  scales(p,ceramic,bronze,20,4,t=>[.61+t*1.076,-5.26+2.3*t],.084);
  const light = group(p,[0,1.48,0]);
  ball(light,aqua,[0,0,0],[1.03,2.23,1.03]);
  radial(light,p.far ? 6 : 12,(q) => {
    blade(q,white,[[-1.89,.03,.1,.51],[-.91,.14,.11,.92],[.91,.14,.11,.92],[1.89,.03,.1,.51]]);
  });
  for (const s of sides) {
    const q = group(light,null,[s<0 ? PI : 0,0,0]);
    turn(q,black,[[.01,1.85],[1.65,1.86],[1.73,2.11],[1.44,2.55],[.77,2.93],[.01,3.11]],48);
    band(q,gold,1.76,2.01,.29,.13,48);
    band(q,ivory,1.55,2.41,.44,.14,48);
    if (!p.far) radial(q,8,(f)=>beam(f,gold,[0,2.37,1.59],[0,3.11,.29],.06));
  }
  const shutter = moving(group(light),'Lantern');
  radial(shutter,2,(q) => {
    turn(q,black,[[1.39,-1.91],[1.58,-1.91],[1.58,1.91],[1.39,1.91]],24,1.54);
    for (const a of [0,1.54]) {
      const f = group(q,null,[0,a,0]);
      box(f,gold,[0,0,1.48],[.16,3.76,.25]);
      box(f,white,[0,0,1.62],[.064,3.35,.042]);
    }
    for (let j=-2; j<=2; j+=p.far ? 2 : 1) {
      const f = group(q,[0,.35*j,0],[0,.17,0]);
      turn(f,j ? ivory : aqua,[[1.54,-.055],[1.61,-.055],[1.61,.055],[1.54,.055]],14,1.2);
    }
  });
  radial(p,3,(q)=>{
    const vane = group(q,[0,-4.78,0]);
    blade(vane,gold,[[0,.08,.22,.74],[2.34,.56,.89,2.01],[4.34,.62,.67,2.87],
      [6.48,.49,.43,3.09],[9.26,.045,.071,2.54]]);
    blade(vane,ivory,[[.31,.09,.24,.91],[2.38,.52,.92,2.12],[4.31,.57,.66,3.01],
      [6.52,.41,.42,3.18],[9.19,.03,.064,2.56]]);
    blade(vane,black,[[2.33,.13,.16,2.93],[4.32,.39,.25,3.47],[6.53,.17,.17,3.46],[8.23,.04,.04,2.97]]);
    blade(vane,ivory,[[.9,.061,.12,.75],[2.34,.46,.24,1.24],[4.34,.48,.21,2.27],
      [6.48,.34,.28,2.82],[8.81,.045,.13,2.51]]);
    blade(vane,bronze,[[1.56,.046,.08,.95],[2.34,.127,.071,1.04],[4.34,.16,.08,2.09],
      [6.48,.082,.06,2.56],[8.12,.035,.04,2.41]]);
    ball(vane,gold,[0,4.32,3.652],[.27,.57,.12]);
    ball(vane,aqua,[0,4.32,3.75],[.17,.38,.09]);
    beam(q,bronze,[0,-1.21,1.19],[0,-.63,2.7],.125);
  },.48);
  finial(p,4.38,1.62);
}

// An oath cast as two interlocking seals. The paired plaques face opposite
// directions so the inscription always has a finished reverse.
function monument(p) {
  for (const s of sides) {
    const link = group(p,[0,s*2.02,0],[0,s*.76,0]);
    link.scale.y = 1.32;
    const rim = group(link,null,[quarter,0,0]);
    turn(rim,black,[[1.71,-.24],[1.89,-.39],[2.21,-.33],[2.31,-.17],
      [2.31,.17],[2.21,.33],[1.89,.39],[1.71,.24]],64);
    band(rim,gold,2.34,0,.11,.33);
    for (const side of sides) {
      const q = group(rim,null,[side<0 ? PI : 0,0,0]);
      band(q,ivory,2.183,.325,.326,.157);
      band(q,bronze,2.24,.329,.081,.106);
      band(q,gold,1.843,.336,.061,.117);
      const pitch = tau/32;
      radial(q,32,(f,i)=>{
        box(f,i%4 ? gold : ceramic,[0,.408,2.011],[.036,.029,.29]);
        if (!p.far) box(f,bronze,[.078,.408,1.967],[.022,.024,.17]);
        if (i%4===0) {
          const gem = group(f,null,[0,pitch/2,0]);
          ball(gem,black,[0,.42,2],[.19,.093,.213]);
          ball(gem,aqua,[0,.48,2],[.098,.082,.122]);
        }
      });
    }
    const crown = group(p,[0,s*4.45,0],[s<0 ? PI : 0,0,0]);
    for (const dir of sides) {
      const q = group(crown,null,[0,dir<0 ? PI : 0,0]);
      blade(q,gold,[[-.92,.061,.11,.39],[-.17,.87,.18,.49],[.43,.59,.23,.41],[1.22,.05,.06,.04]]);
      blade(q,ivory,[[-.84,.051,.13,.42],[-.17,.78,.18,.52],[.42,.51,.22,.444],[1.16,.03,.052,.08]]);
      blade(q,black,[[-.62,.02,.05,.571],[-.17,.39,.11,.636],[.66,.03,.07,.55]]);
      ball(q,gold,[0,-.11,.721],[.218,.313,.073]);
      ball(q,white,[0,-.11,.779],[.088,.147,.041]);
      for (const k of sides) {
        const nib = group(q,[k*1.04,-.79,.41],[0,0,k*.72]);
        blade(nib,gold,[[-1.49,.034,.04],[-.48,.14,.19],[.64,.083,.1]]);
        blade(nib,ivory,[[-1.34,.027,.03,.024],[-.48,.086,.12,.091],[.64,.052,.09,.04]]);
      }
    }
    finial(crown,1.1,.91);
  }
}

// Saleroom Shimmer. Three instrument arcs leave open sight lines across
// the lens. Light bends around a dark centre as the pearls go into transit.
function anomaly(p) {
  const hoop = group(p,null,[quarter,0,0]);
  radial(hoop,3,(q) => {
    const span = 1.71;
    turn(q,black,[[3.86,-.31],[4.34,-.61],[4.68,-.36],[4.77,.09],
      [4.36,.59],[3.86,.34]],48,span);
    turn(q,gold,[[4.63,-.18],[4.83,-.13],[4.82,.14],[4.59,.28]],48,span);
    turn(q,aqua,[[3.76,-.19],[3.92,-.19],[3.92,.19],[3.76,.19]],48,span);
    for (const s of sides) {
      const side = group(q,null,[s<0 ? PI : 0,0,0]);
      const arc = group(side,null,[0,s<0 ? -span : 0,0]);
      for (let i=0; i<7; i++) {
        const plate = group(arc,null,[0,.241*i,0]);
        turn(plate,i ? ivory : bronze,[[4.01,.25],[4.47,.42],[4.41,.64],[4.07,.58]],8,.22);
        box(plate,i%3 ? bronze : white,[.42,.632,4.18],[.39,.073,.096]);
      }
    }
    for (const a of [0,span]) {
      const lock = group(q,null,[0,a,0]);
      ball(lock,gold,[0,0,4.23],[.23,.72,.61]);
      ball(lock,ceramic,[0,0,4.23],[.31,.54,.49]);
      ball(lock,white,[0,0,4.23],[.34,.17,.23]);
    }
    const fork = group(q,null,[0,.83,0]);
    for (const s of sides) {
      const arm = group(fork,null,[s<0 ? PI : 0,0,0]);
      const z = s*4.39;
      blade(arm,gold,[[0,.61,.6,z],[.92,.37,.41,z+s*.53],[1.79,.29,.44,z+s*.54],[2.66,.052,.14,z-s*.41]]);
      blade(arm,ivory,[[.14,.43,.49,z],[.89,.333,.42,z+s*.64],[1.74,.24,.41,z+s*.67],[2.63,.042,.12,z-s*.36]]);
      ball(arm,teal,[0,2.46,z-s*.27],[.19,.16,.23]);
      ball(arm,aqua,[0,2.47,z-s*.43],[.12,.11,.11]);
    }
  });
  const pearls = moving(group(p),'Transit');
  caustic(pearls,3.9,false);
  ball(p,black,[0,0,0],[.94,.94,.73]);
  band(hoop,aqua,1.02,0,.14,.24,48);
  for (let i=0; i<(p.far ? 12 : 66); i++) {
    const t = i*2.39996, r = 2.19+1.21*sin(.44*i), z = .87*cos(3*t);
    const d = i%6 ? .052 : .178;
    ball(pearls,i%6 ? white : aqua,[r*cos(t),r*sin(t),z],d);
  }
}
