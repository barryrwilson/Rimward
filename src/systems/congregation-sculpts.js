// The Further Shore uses the same vaulted pressure galleries at three
// scales: a ship's observation deck, a pilgrim road and a shrine in the gate.
import * as T from 'three';
import { group, mesh, box, cyl, ball, beam, basic, moving } from './freehold-kit.js';
import { bakePlace } from './rigged-places.js';
import { CONGREGATION as paint } from './congregation-paint.js';

const { midnight, indigo: navy, silver, trim: rim, iris } = paint;
const slate = 0x56617e, shadow = 0x121620;
const amber = basic(paint.amber), candle = basic(paint.candle);
const violet = basic(paint.violet), ice = basic(paint.pearl);
const { PI, sin, cos } = Math, tau = PI * 2, right = PI / 2, sides = [-1, 1];

export function bakeCongregationSculpt(kind, far) {
  const root = group();
  root.far = far;
  ({ station, gate, wreck, beacon, monument, anomaly })[kind](root);
  return bakePlace(root);
}

function radial(p, n, draw, offset = 0) {
  for (let i = 0; i < n; i++) draw(group(p, null, [0, offset + tau*i/n, 0]), i);
}

function surface(p, material, xyz, indices, colors) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  if (colors) geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return mesh(p, geometry, material);
}

// Hard creases between the turned courses, continuous highlights around
// each course. Trace the outside upwards and return through the inside.
function turn(p, material, profile, n = 48) {
  const segments = p.far ? Math.max(6, n/2) : n;
  const xyz = [], indices = [], uv = [];
  for (let j = 0; j < profile.length; j++) {
    const from = profile[j], to = profile[(j+1)%profile.length];
    for (let i = 0; i <= segments; i++) {
      const a = tau*i/segments;
      for (const [k,[r,y]] of [from,to].entries()) {
        xyz.push(r*sin(a), y, r*cos(a));
        uv.push(i/segments, (j+k) / profile.length);
      }
      const k = xyz.length/3 - 4;
      if (i) indices.push(k,k+2,k+3, k+3,k+1,k);
    }
  }
  const o = surface(p, material, xyz, indices);
  o.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  return o;
}

function band(p, material, radius, y, width, height, n) {
  const a = y-height/2, b = y+height/2;
  turn(p,material,[[radius-width,a],[radius,a],[radius,b],[radius-width,b]],n);
}

// A double-ended lancet. Raise and taper the spine independently of
// the flanges, so a flying buttress can stand away from its nave.
function rib(p, material, path) {
  const xyz = [], indices = [];
  for (const [i,[y,z,w,d]] of path.entries()) {
    for (const [x,t] of [[0,1],[1,.34],[1,-.74],[0,-1],[-1,-.74],[-1,.34]]) {
      xyz.push(w*x,y,z+d*t);
    }
    if (!i) continue;
    for (let j=0; j<6; j++) {
      const a = i*6+j, b = i*6+(j+1)%6;
      indices.push(a-6,b-6,b, b,a,a-6);
    }
  }
  const end = xyz.length/3 - 6;
  for (let i=1; i<5; i++) indices.push(0,i+1,i,end,end+i,end+i+1);
  return surface(p,material,xyz,indices);
}

// Recessed lancet lights. Keep the bright centre behind the mullions and
// break the line of amber into separate windows even at the distant tier.
function lancet(p, width, height, lamp) {
  p.scale.set(width,height,width);
  if (p.far) {
    box(p,lamp,[0,.4,0],[.68,.8,.07]);
    return;
  }
  const outline = [[-.5,0],[.5,0],[.5,.53],[.43,.75],[.25,.9],
    [0,1],[-.25,.9],[-.43,.75],[-.5,.53]];
  const xyz = [], indices = [];
  for (const [i,[x,y]] of outline.entries()) {
    xyz.push(x*.81,y*.82+.07,.027, x,y,.016, 1.07*x,y*1.04,-.095);
    const a = 3*i, b = 3*((i+1)%outline.length);
    for (let j=a,k=b; j<a+2; j++,k++) indices.push(j,j+1,k+1, k+1,k,j);
  }
  surface(p,silver,xyz,indices);
  const glass = [0,.44,0], fan = [];
  for (const [i,[x,y]] of outline.entries()) {
    glass.push(x*.94,y*.92+.04,0);
    fan.push(0,i+1,1+(i+1)%outline.length);
  }
  surface(p,lamp,glass,fan);
  box(p,midnight,[0,.46,.032],[.068,.86,.04]);
  box(p,shadow,[0,.53,.035],[.88,.041,.052]);
}

function windows(p,r,y,n,h) {
  const count = p.far ? n/2 : n;
  radial(p,count,(q,i) => {
    box(q,i%3 ? amber : candle,[0,y,r],[tau*r/count*.52,h,.034]);
  });
}

// The high spires are open observatories: four curved pairs of braces
// cradle a faceted violet lens over a stepped, windowed foot.
function shrine(p, radius, h, n = 20) {
  p.scale.set(radius,h,radius);
  turn(p,navy,[[.04,0],[1,0],[.98,.17],[.74,.24],[.54,.25],[.04,.25]],n);
  band(p,silver,1.024,.066,.17,.032,n);
  band(p,midnight,.99,.137,.19,.088,n);
  windows(p,1,.14,16,.044);
  band(p,rim,.84,.216,.17,.021,n);
  rib(p,violet,[[.23,0,.29,.29],[.31,0,.48,.48],[.51,0,.26,.26],[.69,0,.067,.067]]);
  radial(p,4,(q) => {
    rib(q,slate,[[.133,.892,.216,.12],[.27,.588,.159,.108],[.415,.347,.109,.104],
      [.586,.174,.082,.08],[.821,.05,.022,.023]]);
    const fin = group(q,null,[0,PI/4,0]);
    rib(fin,midnight,[[.17,.77,.207,.124],[.3,.509,.113,.085],
      [.52,.328,.068,.06],[.794,.308,.022,.021]]);
    if (p.far) return;
    rib(q,silver,[[.136,1,.055,.047],[.27,.69,.05,.043],[.415,.44,.038,.036],[.582,.247,.022,.026]]);
    rib(fin,silver,[[.35,.526,.042,.034],[.531,.392,.026,.025],[.883,.298,.012,.011]]);
    rib(q,ice,[[.198,.84,.024,.023],[.289,.661,.045,.034],[.419,.465,.017,.017]]);
  });
  cyl(p,midnight,[0,.761,0],.167,.39,'y',10,.031);
  band(p,rim,.215,.615,.08,.034,12);
  cyl(p,ice,[0,.972,0],.053,.056,'y',8,.031);
}

function station(p) {
  // The only broad avenue looks rimward. Seven smaller arcades radiate
  // from the drum, with paired skywalks between the outer observatories.
  turn(p,midnight,[[.1,-3.48],[1.42,-3.35],[2.31,-2.88],[3.75,-1.24],
    [4.05,-.89],[4.05,.8],[3.71,1.1],[2.86,2.48],[.1,2.48]],64);
  for (const y of [-1.01,.8]) band(p,slate,4.11,y,.45,.27,64);
  band(p,silver,3.85,-1.29,.38,.09,64);
  band(p,navy,3.11,2.36,.44,.33,64);
  band(p,rim,3.13,2.51,.24,.063,64);
  turn(p,slate,[[.1,2.42],[3,2.51],[2.14,2.96],[1.24,3.15],[.1,3.15]],64);
  radial(p,32,(q,i) => {
    rib(q,i%2 ? slate : navy,[[-2.85,2.18,.125,.19],[-1.2,3.9,.24,.31],
      [-.64,4.06,.21,.24],[.83,4.06,.24,.24],[1.43,3.74,.17,.27],[2.36,2.88,.125,.16]]);
    if (!p.far) {
      beam(q,silver,[0,1.19,4.116],[0,2.32,3.044],.038);
      beam(q,midnight,[0,2.54,2.9],[0,3.12,1.29],.042);
    }
    const gallery = group(q,null,[0,PI/32,0]);
    lancet(group(gallery,[0,-.72,4.066]),.49,1.42,i%7 ? amber : candle);
    const bay = group(gallery,[0,1.09,3.755],[-.56,0,0]);
    lancet(bay,.334,1.41,i%4 ? candle : violet);
  });
  windows(p,4.13,-.97,96,.1);
  windows(p,3.125,2.37,64,.092);
  if (!p.far) {
    radial(p,64,(q,i) => {
      box(q,midnight,[0,.938,4.006],[.334,.109,.19]);
      box(q,i%4 ? amber : candle,[0,.964,4.109],[.16,.059,.023]);
      beam(q,slate,[0,-2.88,2.31],[0,-1.33,3.73],.069);
    });
  }
  shrine(group(p,[0,3.02,0]),1.46,6.78);
  radial(p,8,(q,i) => {
    const length = i===0 ? 10.91 : i%2 ? 8.59 : 10.4;
    const w = i===0 ? 1.35 : i%2 ? .58 : .76;
    arcade(q,length,w);
    const top = group(q,[0,w*.68,length-(i ? .04 : 1.41)]);
    shrine(top,i ? 1.24*w : .97,i===0 ? 4.88 : i%2 ? 5.15 : 6.36);
    if (i%2===1) {
      for (const s of sides) {
        if (i+s===0 || i+s===8) continue;
        skywalk(q,s);
      }
    }
  });
  // A slowly turning procession of small shrines below the nave.
  const keel = group(p,null,[PI,0,0]);
  turn(keel,slate,[[.04,2.98],[1.76,3.05],[1.3,3.62],[.78,4.08],[.78,5.83],[.05,5.83]],32);
  band(keel,silver,1.32,3.64,.21,.12,32);
  const hoop = moving(group(keel,[0,4.69,0]),'Procession');
  band(hoop,navy,3.23,0,.53,.43);
  band(hoop,silver,3.26,.175,.59,.071);
  band(hoop,midnight,3.3,-.18,.65,.11);
  windows(hoop,3.25,0,64,.16);
  radial(hoop,8,(q) => {
    box(q,midnight,[0,0,1.68],[.37,.33,2.29]);
    box(q,slate,[0,.17,1.71],[.19,.09,2.28]);
    shrine(group(q,[0,-.24,2.98]),.46,2.29);
  });
  shrine(group(keel,[0,5.52,0]),1.14,3.62);
}

function skywalk(p,s) {
  const end = [10.4*s*cos(PI/4),0,10.4*sin(PI/4)];
  const arm = group(p,[0,0,8.59],[0,Math.atan2(end[0],end[2]-8.59),0]);
  const l = Math.hypot(end[0],end[2]-8.59);
  box(arm,midnight,[0,0,l/2],[.48,.46,l]);
  box(arm,slate,[0,.25,l/2],[.54,.103,l]);
  if (p.far) return;
  for (let i=1; i<23; i++) {
    const z = l*i/23;
    box(arm,i%4 ? amber : candle,[0,0,z],[.5,.12,.136]);
    if (i%4===0) box(arm,navy,[0,0,z+.13],[.62,.67,.11]);
  }
}

function arcade(p,length,w) {
  const start = 3.54, l = length-start, z = (length+start)/2;
  const nave = group(p,[0,0,z]);
  nave.scale.set(w,w,1);
  box(nave,navy,[0,-.183,0],[2,1.55,l]);
  box(nave,shadow,[0,-.88,0],[2.28,.31,l]);
  box(nave,slate,[0,-1.08,0],[1.85,.16,l]);
  const vault = group(nave,null,[right,0,0]);
  turn(vault,slate,[[.1,-l/2],[1.02,-l/2],[1.02,l/2],[.1,l/2]],24);
  const n = w>1 ? 7 : 6, pitch = l/n;
  for (let i=0; i<=n; i++) {
    const at = i*pitch-l/2;
    band(vault,midnight,1.098,at,.17,.14,20);
    if (!p.far) band(vault,silver,1.115,at,.17,.048,20);
    if (!p.far && i<n) {
      const bay = group(vault,[0,at+pitch/2,0]);
      // Paneled roof with a line of small clerestory lights. The centre
      // strip is left clear for the service track.
      for (const s of sides) {
        for (let j=1; j<=3; j++) {
          const panel = group(bay,null,[0,s*j*PI/10,0]);
          box(panel,j===2 ? shadow : navy,[0,0,1.017],[.282,pitch-.145,.044]);
          if (j===2) box(panel,amber,[0,0,1.046],[.089,pitch*.34,.023]);
        }
        box(bay,silver,[.056*s,0,1.052],[.043,pitch,.079]);
      }
    }
    for (const s of sides) {
      box(nave,slate,[s,-.07,at],[.19,1.47,.116]);
      if (i===n) continue;
      const face = group(nave,[s*1.017,-.645,at+pitch/2],[0,s*right,0]);
      face.scale.x = 1/w;
      lancet(group(face),pitch*.58,1.158,i%3 ? amber : candle);
      if (p.far) continue;
      box(face,rim,[0,0,.02],[pitch*.72,.071,.11]);
      box(face,slate,[0,.525,.042],[pitch*.69,.043,.05]);
      beam(face,midnight,[pitch*.48,0,.18],[pitch*.48,1.145,.017],.049);
      box(face,candle,[0,-.262,.137],[pitch*.17,.082,.041]);
      box(face,midnight,[0,-.396,-.02],[pitch*.83,.121,.245]);
      box(face,slate,[0,-.468,.015],[pitch*.75,.068,.163]);
      box(face,silver,[pitch*.48,.14,.19],[.067,.246,.08]);
    }
  }
  if (w<1) return;
  // Triple-leaf terminal framed by an illuminated fanlight and two piers.
  const dock = group(nave,[0,0,l/2+.09]);
  lancet(group(dock,[0,-.97,0]),1.84,1.92,candle);
  for (const s of sides) {
    box(dock,midnight,[s*.36,-.262,.067],[.063,1.44,.065]);
    box(dock,navy,[s*.71,-1.105,.52],[.42,.32,1.88]);
    box(dock,silver,[s*.87,-.937,.52],[.048,.063,1.87]);
    for (let i=0; i<7; i++) box(dock,amber,[s*.677,-.946,.2+i*.185],[.084,.039,.071]);
  }
  box(dock,slate,[0,-1.14,.31],[1.42,.26,1.044]);
}

function gate(p) {
  // +Y in the shipyard faces the pilot (+Z) after mounting. The annular
  // city is traversable from either face. A 3.23-unit inner lip keeps even
  // the far tier's shortest chord outside the 3.2-unit flight corridor.
  const city = group(p,null,[right,0,0]);
  band(city,midnight,6.79,0,3.26,.87,96);
  band(city,shadow,6.85,0,.15,.53,96);
  windows(city,6.861,0,128,.127);
  const race = group(moving(group(p),'Prisms'),null,[right,0,0]);
  band(race,iris,3.56,0,.31,1.47,128);
  band(race,ice,3.271,0,.041,.16,128);
  for (const s of sides) {
    const face = group(city,null,[s<0 ? PI : 0,0,0]);
    const lip = group(race,null,[s<0 ? PI : 0,0,0]);
    turn(lip,slate,[[3.24,.67],[3.54,.67],[3.56,1.036],[3.37,1.036],[3.24,.91]],128);
    band(lip,ice,3.31,.921,.079,.075,128);
    band(lip,rim,3.57,1.047,.067,.096,128);
    band(lip,violet,3.265,.52,.032,.115,128);
    radial(lip,64,(q,i) => {
      box(q,i%4 ? navy : silver,[0,1.063,3.42],[.247,.098,.162]);
      box(q,i%4 ? violet : ice,[0,1.134,3.42],[.113,.06,.097]);
      if (!p.far) box(q,ice,[0,.265,3.245],[.032,.41,.028]);
    });
    turn(face,navy,[[3.542,.32],[6.76,.32],[6.63,.64],[5.13,.64],[4.14,.81],
      [3.96,1.08],[3.58,1.08]],96);
    band(face,slate,6.79,.536,.238,.14,96);
    band(face,rim,6.78,.633,.106,.056,96);
    band(face,silver,4.043,.973,.171,.144,96);
    band(face,shadow,3.994,1.098,.4,.112,96);
    band(face,slate,5.97,.639,.69,.098,96);
    // A raised avenue runs from every other shrine to a refuge berth.
    radial(face,12,(q,i) => {
      const grand = i%3===0;
      const site = group(q,[0,.61,grand ? 5.24 : 5.81]);
      shrine(site,grand ? .823 : .592,grand ? 3.39 : i%2 ? 2.67 : 1.91,12);
      if (i%2===0) {
        // Match the opposite face. Each pair shares one load-bearing keel.
        const dock = group(q,null,[0,s*PI/12,0]);
        if (s>0) box(dock,slate,[0,0,7.218],[.514,.271,1.01]);
        box(dock,midnight,[0,.495,5.782],[.633,.817,3.85]);
        box(dock,slate,[0,.921,5.772],[.524,.114,3.801]);
        for (const side of sides) {
          box(dock,silver,[.24*side,1.01,5.761],[.061,.083,3.82]);
          box(dock,navy,[.31*side,.424,7.291],[.206,.571,.966]);
          box(dock,ice,[.31*side,.414,7.786],[.099,.151,.043]);
          if (p.far) continue;
          for (let j=0; j<14; j++) {
            box(dock,j%3 ? amber : candle,[.14*side,.98,4.25+.247*j],[.037,.031,.094]);
          }
        }
      }
      if (p.far) return;
      for (const side of sides) {
        const lane = group(q,null,[0,PI*side/21,0]);
        beam(lane,slate,[0,1.013,3.96],[0,.622,5.57],.078);
        beam(lane,rim,[0,1.088,3.96],[0,.691,5.57],.021);
        box(lane,midnight,[0,.672,6.24],[.143,.117,1.035]);
        box(lane,amber,[0,.742,6.37],[.064,.061,.413]);
      }
    });
    radial(face,72,(q,i) => {
      box(q,i%3 ? midnight : slate,[0,1.153,3.795],[.29,.086,.323]);
      box(q,i%4 ? amber : candle,[0,1.207,3.806],[.108,.029,.053]);
      if (p.far) return;
      box(q,i%5 ? navy : slate,[0,.695,6.312],[.493,.101,.573]);
      box(q,shadow,[0,.753,6.452],[.281,.068,.149]);
      box(q,candle,[0,.796,6.454],[.154,.032,.083]);
      box(q,midnight,[0,.877,4.283],[.316,.187,.427],0,[.137,0,0]);
    });
  }
  ripple(moving(group(p),'Wake'),3.258,true);
}

// Curled wisps of Wakeglass. At the gate light clings to the edge of
// the bore. At the Vigil it travels out from the centre in two sheets.
function ripple(p, radius, bore) {
  const n = p.far ? 64 : 192, rows = p.far ? 9 : 29;
  const xyz = [], rgb = [], indices = [];
  for (let j=0; j<=rows; j++) {
    const t = j/rows, r = radius*(bore ? .51+.49*t : .045+.955*t);
    for (let i=0; i<n; i++) {
      const a = tau*i/n;
      const wave = 7*a - 14*t + .85*sin(12*a-23*t);
      const wisp = (.5+.5*cos(wave))**4;
      const glow = bore ? t**3*(.61+.65*wisp)+.9*t**12
        : (1-t)**2*(1.35+wisp)+t*(1-t)*(.55+1.71*wisp);
      xyz.push(r*cos(a),r*sin(a), (bore ? .27 : 1.29)*sin(PI*t)*sin(wave));
      rgb.push(glow*(.22+.15*cos(6*a)),glow*(.36+.11*wisp),glow);
      const u = j*n+i, v = j*n+(i+1)%n;
      if (j) indices.push(u-n,u,v, v,v-n,u-n);
    }
  }
  surface(p,basic(0xffffff,.97),xyz,indices,rgb);
}

// The Chapel Ship. Broken pressure drums still line up across a gap of
// ragged longerons, with folded foils and one last lamp behind the prow.
function wreck(p) {
  for (const s of sides) {
    const half = group(p,[s*3.97,s*.69,s*.25],[.17,s*right-.16,-s*.23]);
    const drum = group(half,null,[right,0,0]);
    turn(drum,midnight,[[1.28,-2.31],[1.54,-2.31],[1.61,-1.16],[1.6,1.72],
      [1.33,2.84],[1.15,2.84],[1.37,1.73],[1.41,-1.15]],36);
    for (let i=0; i<6; i++) {
      const r = i===0 || i===5 ? 1.592 : 1.682;
      band(drum,slate,r,i-2.45,.272,.189,32);
      if (!p.far) band(drum,silver,r+.018,i-2.45,.101,.049,32);
    }
    radial(drum,16,(q,i) => {
      const torn = -2.67-.71*(1+sin(i*3.6+s));
      beam(q,i%3 ? navy : silver,[0,torn,1.13+.48*cos(3*i)],[0,-1.72,1.59],.065);
      if (i%4) box(q,slate,[0,-2.21,1.56],[.469,.843+.78*cos(i),.081],0,[.14,.17,.11]);
      if (p.far) return;
      for (let j=0; j<4; j++) {
        box(q,i%3 ? navy : shadow,[0,j-1,1.596],[.528,.772,.053]);
        if ((i+j)%4===0) box(q,slate,[0,j-1.19,1.63],[.428,.089,.073]);
      }
    });
    // Torn frames expose the conduit trunk and ripped ends of two decks.
    const conduit = group(drum,[0,-2.49,0]);
    turn(conduit,shadow,[[.29,-.32],[.413,-.32],[.51,1.64],[.287,1.64]],24);
    band(conduit,silver,.437,-.277,.163,.098,24);
    band(conduit,slate,1.377,.547,.151,.086,24);
    for (const sign of sides) {
      box(conduit,midnight,[0,.439,.537*sign],[2.513,1.29,.178],0,[.07*sign,.061,.179*sign]);
      box(conduit,rim,[0,-.096,.566*sign],[1.958,.064,.124],0,[.073,.054,.171*sign]);
    }
    radial(conduit,9,(q,i) => {
      beam(q,i%2 ? slate : rim,[0,.478,.309],[0,.476,1.409],.054);
      if (!p.far) {
        const length = (2+cos(3*i))*.274;
        beam(q,slate,[0,-length,.563],[0,.483,.44],.042);
        beam(q,i%3 ? silver : rim,[0,-length,.563],[.127,-length-.137,.675],.036);
      }
    });
    radial(drum,4,(q) => {
      for (let j=0; j<3; j++) {
        const bay = group(q,[0,j-1,1.636]);
        box(bay,shadow,[0,0,0],[.45,.718,.135]);
        for (const sign of sides) {
          box(bay,slate,[sign*.276,0,-.032],[.066,.841,.14]);
          if (p.far) continue;
          box(bay,silver,[0,sign*.325,.076],[.473,.031,.041]);
        }
        for (let k=0; k<4; k++) {
          box(bay,s<0 && j===1 && k!==2 ? amber : iris,[0,k*.145-.217,.078],[.263,.069,.038]);
        }
      }
    },PI/4);
    if (s<0) {
      turn(drum,iris,[[.04,2.4],[1.37,2.48],[1.12,3.28],[.69,3.83],[.072,4.39],[.04,4.4]],20);
      radial(drum,12,(q,i) => {
        rib(q,slate,[[2.46,1.36,.057,.09],[3.28,1.13,.044,.054],[3.86,.7,.043,.048],[4.39,.07,.035,.043]]);
        if (i%2) return;
        lancet(group(q,[0,1.76,1.602],[-.25,0,0]),.51,.612,i===4 ? candle : iris);
      });
      ball(drum,candle,[0,4.401,0],.113);
      band(drum,rim,1.17,3.264,.158,.061);
    } else {
      radial(group(drum,[0,2.45,0]),5,(q) => {
        const bell = group(q,[0,0,.82]);
        turn(bell,slate,[[.287,0],[.4,0],[.51,1.07],[.391,1.07]],16);
        band(bell,midnight,.49,.72,.111,.158,16);
      });
    }
    for (const sign of sides) {
      const sail = group(half,[0,1.2,0],[.36,0,sign*(s<0 ? .51 : 1.9)]);
      const h = s===sign ? 4.2 : 2.24;
      const cloth = group(sail,null,[0,right,0]);
      rib(cloth,iris,[[0,0,.27,.093],[h*.47,.074,.57,.119],[h,.12,.77,.041]]);
      for (const k of sides) beam(cloth,silver,[k*.21,0,0],[k*.78,h+.18,.117],.047);
      if (!p.far) for (let j=1; j<6; j++) {
        beam(cloth,slate,[(j-3)*.081,0,.087],[(j-3)*.24,h,.18],.024);
      }
    }
  }
  for (let i=0; i<(p.far ? 8 : 32); i++) {
    box(p,i%4 ? slate : iris,[1.25*sin(5*i),2.37*sin(7*i),2.95*cos(8*i)],
      [.17,.121,.139+.077*(i%6)],0,[i*.67,i*.59,i*.38]);
  }
}

// A pair of turning lighthouse mirrors throw a soft sector of light
// through the open crown. The fixed feet support the lens from below.
function beacon(p) {
  const lower = group(p,[0,-.97,0],[PI,0,0]);
  shrine(lower,2.16,5.72);
  turn(p,navy,[[.08,-1.37],[2.42,-1.37],[2.74,-.76],[2.15,.02],
    [1.24,.25],[.84,1.59],[.08,1.59]]);
  windows(p,2.644,-.668,48,.183);
  band(p,silver,2.78,-.83,.31,.147);
  band(p,rim,2.25,.008,.27,.1);
  radial(p,4,(q) => {
    rib(q,slate,[[-2.96,1.24,.214,.17],[-1.14,2.86,.29,.26],[.37,3.13,.27,.28],
      [2.46,2.52,.182,.252],[4.62,1.49,.121,.15],[6.4,.92,.043,.043]]);
    if (!p.far) beam(q,silver,[0,.59,3.237],[0,3.29,2.329],.074);
    beam(q,slate,[0,4.13,1.618],[0,4.33,1.116],.103);
    ball(q,candle,[0,6.406,.92],.074);
    lancet(group(q,[0,-.99,3.273], [.16,0,0]),.34,1.09,violet);
  },PI/4);
  const mirror = moving(group(p,[0,2.51,0]),'Mirror');
  band(mirror,slate,1.46,-1.27,.71,.191);
  band(mirror,rim,1.275,1.41,.47,.147);
  rib(mirror,ice,[[-1.3,0,.213,.255],[-.14,0,.915,.948],[1.53,0,.27,.28]]);
  radial(mirror,2,(q) => {
    const frame = group(q,[0,0,.78],[right,0,0]);
    band(frame,navy,1.09,0,.225,.47);
    band(frame,silver,1.106,.24,.152,.093);
    band(frame,candle,.949,.284,.086,.059);
    ball(frame,iris,[0,.14,0],[.852,.446,.852]);
    // A Fresnel lens with incandescent steps and a central light well.
    for (let j=0; j<4; j++) {
      const r = .839-j*.158, y = .379+.127*Math.sqrt(j);
      band(frame,j===3 ? ice : violet,r,y,.11,.073,32);
      if (!p.far) band(frame,rim,r+.006,y+.037,.021,.019,32);
    }
    ball(frame,candle,[0,.585,0],[.218,.117,.218]);
    beam(q,slate,[0,-1.34,.78],[0,1.43,.78],.07);
    if (!p.far) radial(frame,20,(pin) => box(pin,amber,[0,.306,1.014],[.078,.056,.075]));
    const xyz = [], rgb = [], indices = [];
    const n = p.far ? 14 : 46;
    for (let i=0; i<=n; i++) {
      const a = tau*i/n;
      xyz.push(.76*cos(a),.76*sin(a),1.04,1.81*cos(a),1.81*sin(a),5.86);
      rgb.push(.39,.32,.85,0,0,0);
      const j = 2*i;
      if (i) indices.push(j-2,j-1,j, j,j-1,j+1);
    }
    surface(q,basic(0xffffff,.39),xyz,indices,rgb);
  });
  shrine(group(p,[0,4,0]),1.46,2.94);
}

// The Unshriven Vow-Stone. Lines of tiny inset dedications follow the
// shoulders of the dark tablet. Leave open sky between stone and arch.
function monument(p) {
  // Two continuous ribs sweep under the vow-stone to a pendant shrine.
  shrine(group(p,[0,-6.23,0],[PI,0,0]),.51,1.39);
  for (const s of sides) {
    const arch = group(p,null,[0,s*right,0]);
    rib(arch,navy,[[-6.29,.01,.36,.25],[-5.62,1.55,.53,.32],
      [-4.52,2.77,.76,.45],[-3.25,3.33,.66,.472],
      [.76,3.12,.49,.312],[2.68,2.54,.46,.27],[4.07,1.56,.386,.313],[5.46,.012,.34,.237]]);
    rib(arch,silver,[[-6.53,.08,.12,.09],[-5.64,1.91,.21,.09],
      [-4.52,3.24,.28,.104],[-3.19,3.8,.21,.111],
      [.74,3.43,.178,.078],[2.76,2.807,.128,.087],[4.23,1.76,.097,.092],[5.65,.06,.071,.074]]);
    shrine(group(arch,[0,-3.1,3.84]),.48,3.986);
    for (const side of sides) {
      const face = group(arch,[side*.106,0,0]);
      rib(face,rim,[[-6.02,.03,.081,.07],[-5.43,1.26,.086,.065],
        [-4.35,2.36,.091,.07],[-3.21,2.85,.091,.07],[.72,2.8,.062,.068],[2.58,2.27,.067,.074],
        [3.87,1.32,.051,.074],[5.1,.003,.065,.124]]);
      if (!p.far) for (let i=0; i<8; i++) {
        const t = (i+.5)/8;
        box(face,i%3 ? amber : candle,[side*(.42+.23*t),-5.62+1.1*t,1.55+1.22*t],
          [.074,.069,.116],0,[-.73,0,0]);
      }
    }
  }
  rib(p,midnight,[[-5.17,0,.04,.12],[-3.59,0,1.45,.71],[1.87,0,1.45,.69],[3.26,0,.03,.17]]);
  for (const s of sides) {
    const face = group(p,null,[0,s<0 ? PI : 0,0]);
    rib(face,iris,[[-4.76,.22,.03,.081],[-3.68,.59,.77,.23],[1.76,.56,.79,.191],[2.59,.46,.027,.096]]);
    for (const k of sides) {
      beam(face,silver,[k*.886,-3.81,.57],[k*.886,1.75,.51],.058);
      beam(face,rim,[k*.886,-3.81,.57],[0,-4.92,.203],.046);
      beam(face,rim,[k*.889,1.75,.51],[0,2.66,.507],.046);
    }
    // Cut a double column of dedicatory strokes into the sloping face.
    // Each column follows its own bevel all the way to the medallion.
    for (const side of sides) {
      const column = group(face,[0,-3.24,.863],[-.014,side*.192,0]);
      box(column,rim,[side*.608,1.795,0],[.027,3.854,.029]);
      const rows = p.far ? 5 : 15;
      for (let i=0; i<rows; i++) {
        const y = 3.56*i/rows;
        box(column,i%5 ? rim : amber,[side*.314,y,0],[.179+.069*((i+side+1)%5),.061,.042]);
        if (!p.far && i%3) box(column,silver,[side*.104,y+.043,0],[.049,.109,.052]);
      }
      if (!p.far) {
        for (let i=0; i<22; i++) {
          const row = group(face,[side*(1.141+.027*cos(i)),i*.24-3.62,.362-i*.001]);
          box(row,slate,[0,0,0],[.147,.162,.149]);
          box(row,rim,[0,0,.083],[.064,.084,.036]);
        }
      }
    }
    const disc = group(face,[0,1.26,.785],[right,0,0]);
    band(disc,silver,.581,0,.096,.19,32);
    ball(disc,violet,[0,.03,0],[.409,.182,.409]);
    radial(disc,8,(q) => box(q,rim,[0,.179,.295],[.041,.043,.449]));
  }
  shrine(group(p,[0,4.98,0]),.4,.977);
}

// The Vigil Answer: the raised petals rotate through a stationary rose
// of silver and amber, leaving the central slit always open.
function anomaly(p) {
  const rimFrame = group(p,null,[right,0,0]);
  band(rimFrame,navy,4.7,0,.294,.529,80);
  for (const s of sides) {
    band(rimFrame,silver,4.757,s*.235,.407,.108,80);
    band(rimFrame,amber,4.429,s*.197,.083,.074,80);
  }
  const answer = moving(group(p),'Answer');
  const echo = group(answer,null,[right,0,0]);
  radial(rimFrame,12,(q,i) => {
    rib(q,slate,[[0,4.146,.39,.103],[.026,4.653,.649,.479],
      [.082,5.19,.362,.46],[.15,i%3 ? 5.56 : 6.493,.037,.049]]);
    const vane = group(q,[0,0,4.57],[right,0,0]);
    rib(vane,violet,[[0,.34,.109,.131],[.522,.46,.14,.103],[i%3 ? .88 : 1.5,.239,.017,.029]]);
    for (const s of sides) {
      const arch = group(q,null,[0,0,s*right]);
      rib(arch,navy,[[0,1.01,.108,.081],[.431,2.4,.139,.121],[.817,3.56,.148,.163],
        [.496,4.066,.128,.092],[.003,4.47,.127,.11]]);
      if (!p.far) {
        rib(arch,silver,[[0,.886,.079,.061],[.319,2.4,.063,.071],[.696,3.39,.064,.091],
          [.523,3.86,.071,.064],[.014,4.299,.09,.071]]);
      }
    }
  });
  radial(echo,12,(q) => {
    const petal = group(q,null,[right,0,0]);
    rib(petal,iris,[[.73,-.078,.09,.07],[2.98,.73,.52,.283],[3.79,.54,.44,.239],[4.346,0,.02,.03]]);
    rib(petal,violet,[[.941,-.143,.047,.061],[2.87,.41,.343,.168],[3.78,.286,.23,.179],[4.24,0,.031,.043]]);
    rib(petal,ice,[[1.01,-.221,.021,.041],[2.92,.251,.064,.108],[3.99,.035,.03,.041]]);
  });
  band(rimFrame,rim,1.11,0,.126,.32,48);
  ball(p,shadow,[0,0,0],1);
  for (const s of sides) ball(p,candle,[0,0,s*.93],[.123,.81,.137]);
  ripple(answer,5.71,false);
}
