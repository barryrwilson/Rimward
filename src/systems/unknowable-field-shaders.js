// Values were authored as display-referred light. The game's linear HDR
// target accumulates many strands before ACES and bloom. Limit each sample
// (including extrapolated MSAA edge values) so no single glint floods a frame.
// Three specializes linearToOutputTexel for the target when compiling.
const fieldOutput = `
  vec4 fieldColor(vec3 light){
    vec3 c=clamp(light,0.,1.);
    if(linearToOutputTexel(vec4(.18)).r < .2) c=1.14*pow(c,vec3(1.49));
    return vec4(c,1.);
  }
`;

const common =
  fieldOutput +
  `
uniform float uTime;
float hash21(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
  vec2 a=floor(p), b=fract(p); b=b*b*(3.-2.*b);
  return mix(mix(hash21(a),hash21(a+vec2(1,0)),b.x),mix(hash21(a+vec2(0,1)),hash21(a+1.),b.x),b.y);
}
float fbm(vec2 p){
  mat2 m=mat2(1.65,1.23,-1.23,1.65);
  return noise(p)*.56+noise(m*p)*.26+noise(m*m*p)*.13+noise(m*m*m*p)*.05;
}
`;
// Couple the light, dust and solid anchors to the same moving coordinates.
// The flow at a cell's centre translates it without stretching the sphere.
const motion = {
  // Places stay anchored. The light, suspended charge and surface
  // caustics move while the station boundary and gate aperture stay fixed.
  place: '',
  light: `
    float a=.24*sin(o.x*.64+time*.72)+.045*time;
    v=rot(a)*v*(1.+.039*sin(1.47*time-o.x));`,
  ace: `
    float a=.36*time+.34*sin(time*1.61-o.x*.79);
    v=rot(a)*v*(1.+.047*sin(2.31*time-o.x*1.61));`,
  cutter: `
    float a=.091*sin(time*1.35-o.x*.44);
    v=rot(a)*v;
    v.x*=1.+.14*sin(time*.95)*smoothstep(-3.,3.,o.x);`,
  heavy: `
    float a=time*.47;
    vec3 pole=normalize(vec3(.608,0.,.794));
    vec3 center=pole*dot(o,pole);
    vec3 ring=o-center;
    vec3 spin=ring*cos(a)+cross(pole,ring)*sin(a);
    return center+spin*(1.+.038*sin(time*1.74));`,
  frigate: `
    float q=1.58*time-o.x*1.64;
    float a=.136*sin(q*.5)+.17*sin(time*.64+.51*o.x);
    v=rot(a)*v*(1.+.078*sin(q));
    v.x+=.037*sin(q*.5);`,
  freighter: `
    v=rot(.15*sin(o.x*.55-time*.79))*v;
    v+=vec2(.14*sin(o.x*1.04-time*.66),.1*cos(o.x*.85-time*.66));`,
};
// The generator uses ten units from tip to tip. Position is packed to
// normalized int16 in a twelve-unit box with a margin for charged grains.
export const FIELD_RADIUS = 6;
const attenuation = {
  place: '0.0',
  light: 0.47,
  ace: 0.35,
  cutter: 0.25,
  heavy: 0.12,
  frigate: 0.79,
  freighter: 0.66,
};

export function animateVertex(key, src) {
  return (
    `
    uniform float uTime;
    const float fieldRadius=${FIELD_RADIUS.toFixed(1)};
    float unitScale(){return length(modelViewMatrix[0].xyz)/fieldRadius;}
    mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
    vec3 advect(vec3 o){
      float time=uTime;
      vec2 v=o.yz;
      ${motion[key]}
      return vec3(o.x,v);
    }
    vec4 viewPosition(vec3 p){
      return modelViewMatrix*vec4(advect(p*fieldRadius)/fieldRadius,1.);
    }
    float transmission(vec3 p){
      p*=fieldRadius;
      float endOn=abs(normalize(modelViewMatrix[0].xyz).z);
      float exposure=1.-${attenuation[key]}*smoothstep(.76,1.,endOn);
      exposure=mix(exposure,1.,smoothstep(1.05,2.56,length(p.yz))*.78);
      return exposure*(.943+.084*sin(uTime*1.58-p.x*1.64));
    }
    ` + src
  );
}
// Power is driven by the ship's existing glow controls. Pirate markings
// turn only the warm caustics copper, preserving the blue field identity.
const radiance = `
  uniform float uFieldPower;
  uniform bool uPirate;
  vec3 livery(vec3 c) {
    if(uPirate) c*=mix(vec3(1.),vec3(1.21,.65,.41),smoothstep(.0,.45,c.r-c.b));
    return c*uFieldPower;
  }
`;
// Continuous streamlines. Face only the narrow optical scattering profile
// towards the lens. Its centreline and direction live in object space.
export const filamentVert =
  radiance +
  `
  attribute vec3 along;
  attribute vec4 wave;
  attribute vec3 light;
  varying vec3 energy;
  varying vec4 v;
  void main(){
    vec4 p=viewPosition(position);
    vec3 dir=mat3(modelViewMatrix)*(advect(position*fieldRadius+along*.5)-advect(position*fieldRadius-along*.5));
    vec2 normal=normalize(vec2(-dir.y,dir.x)+vec2(1e-9));
    float z=wave.x*11.+wave.y;
    float q=uTime*wave.z;
    float w=sin(z*1.37-q*2.)*.4+sin(z*2.3+q)*.17+sin(z*5.-q*4.)*.06;
    float r=abs(wave.w)*unitScale();
    float actual=max(r,-p.z*.00069);
    p.xy+=normal*(sign(wave.w)*actual+r*w*.25);
    v=vec4(sign(wave.w),z,wave.x,wave.z);
    energy=livery(light)*transmission(position)*pow(r/actual,.62);
    gl_Position=projectionMatrix*p;
  }`;
export const filamentFrag =
  fieldOutput +
  `
  varying vec3 energy;
  varying vec4 v;
  uniform float uTime;
  void main(){
    float d=abs(v.x);
    float q=uTime*v.w;
    float w=sin(v.y*2.5-q*4.)*.18+sin(v.y*7.+q*3.)*.09;
    float r=max(.24,fwidth(v.x)*.47);
    float k=exp(-d*d*3./(r*r))*.75 + .36*exp(-d*d*6.);
    float flow=pow(.5+.5*cos(v.y*1.36-q*4.+w),10.);
    float rip=.7+.24*sin(v.y*5.6-q*4.)+.12*sin(v.y*18.+q);
    gl_FragColor=fieldColor(energy*k*(rip+flow*1.23));
  }`;
// Flowing, pleated magnetic surfaces. Spectral folds, thin bright caustics,
// and turbulent microstructure are evaluated on the sheet, at every angle.
export const sheetVert =
  radiance +
  `
  attribute vec3 light;
  attribute vec3 param;
  varying vec3 energy;
  varying vec3 v;
  void main(){
    v=param;
    energy=livery(light)*transmission(position);
    gl_Position=projectionMatrix*viewPosition(position);
  }`;
export const sheetFrag =
  common +
  `
  varying vec3 energy;
  varying vec3 v;
  void main(){
    float t=v.x, y=v.y;
    float flow=v.z*uTime;
    vec2 p=vec2(t*7.-flow*.65,y*2.+7.*v.z);
    float n=fbm(p+vec2(0.,.4*sin(7.*t+flow)));
    float b=fbm(vec2(p.x*2.4, y*6.+n*2.));
    float h=y+.31*(n-.5)+.063*(b-.5);
    float k1=.5+.5*sin(47.*h+1.3*b);
    float k2=.5+.5*sin(157.*h+6.*n);
    float k3=.5+.5*sin(24.*h+8.*n+v.z);
    float density=pow(max(.0,n*.62+b*.72),2.4);
    float rim=pow(abs(y),12.);
    float bands=.19+pow(k1,5.)*.49+pow(k2,8.)*.47+pow(k3,12.)*.73;
    float e=(.35+.65*(1.-abs(y)))*density*bands;
    e+=rim*(.18+1.65*b*b);
    vec3 rgb=mix(energy,energy.brg,.10+.09*sin(h*21.))*e;
    gl_FragColor=fieldColor(rgb);
  }`;
// Physical anchoring cells. Nested stars and a bent caustic are evaluated
// in reflection space so they turn inside the spheres as the camera orbits.
// Motion is computed from the ship's time uniform. The 2,304 freighter
// cells never need a per-frame matrix buffer upload. Attributes track
// phase and path, retaining the same rest pose used for geometry bounds.
const tracks = {
  // Station traffic follows the same two offset orbits as the light paths.
  place: `
    float a = TAU * fract(route.x + route.y * uTime * .017);
    float r = 3.43 + .44*cos(3.*a + route.y*.56);
    return vec3(r*cos(a), .22 + route.y*.63*sin(3.*a + .52), r*sin(a));`,
  cutter: `
    float a=TAU*fract(route.x+uTime*.058*route.y);
    return vec3(2.1+2.88*sin(a),(1.46+.12*route.y)*cos(a),
                1.29*sin(2.*a-.45)+.22*cos(a)+route.y*.29*sin(a));`,
  frigate: `
    float b=uTime*1.15+route.x;
    return polar(route.w+.55*cos(b),route.y*(.77+.22*sin(b)),route.z+.22*cos(b));`,
  freighter: `
    float t=fract(route.x+uTime*.0129);
    float a=route.y;
    float w=TAU*7.*t;
    float width=pow(max(0.,sin(TAU*t*.5)),.45)*(.62+.24*sin(a*3.+w+.2)+.12*cos(w))*(1.18-.45*t);
    vec3 spine=vec3(-4.91+9.82*t,.29*sin(t*TAU*1.25-.91),.36*sin(t*TAU*1.46+.13));
    return spine+polar(0.,width,a+12.31*t+.14*cos(w));`,
};

export function cellVert(key, moving) {
  return `
  const float TAU=6.28318530718;
  attribute vec4 cell;
  ${moving ? 'attribute vec4 route;' : ''}
  vec3 polar(float x, float r, float a){return vec3(x, r*cos(a), r*sin(a));}
  vec3 center(){
    ${moving ? tracks[key] : 'return cell.xyz;'}
  }
  varying vec3 vN,vEye;
  varying vec3 light;
  attribute vec3 shade;
  void main(){
    vec3 q=(advect(center())+cell.w*position)/fieldRadius;
    vec4 p=modelViewMatrix*vec4(q,1.);
    vN=normalize(normalMatrix*normal);
    vEye=-p.xyz;
    light=shade;
    gl_Position=projectionMatrix*p;
  }`;
}
export const cellFrag =
  common +
  `
  varying vec3 vN,vEye;
  varying vec3 light;
  void main(){
    vec3 N=normalize(vN),V=normalize(vEye);
    float mu=max(0.,dot(N,V));
    vec3 R=reflect(-V,N);
    vec3 sky=(vec4(R,0.)*viewMatrix).xyz;
    vec2 coords=vec2(sky.x+.43*sky.y+.26*sky.z,sky.z*.56+sky.y);
    float caustic=abs(coords.y+.22*sin(3.*coords.x+uTime*.22)+.24);
    float cloud=fbm(coords*4.+.28);
    float vignette=pow(1.-mu,2.);
    float star=hash21(floor(coords*51.));
    star=smoothstep(.985,1.,star)*(1.-smoothstep(.08,.42,length(fract(coords*51.)-.5)));
    float sheen=.6*pow(max(0.,dot(R,normalize(vec3(-.52,.76,.34)))),12.);
    vec3 rgb=vec3(.012,.019,.06)+vec3(.056,.119,.27)*cloud*cloud;
    rgb+=mix(light,vec3(.21,.37,1.),.55)*(.1+cloud)*(.34*exp(-caustic*9.)+.34*exp(-caustic*78.));
    rgb+=star*vec3(.74,.8,1.);
    rgb+=vec3(.47,.68,1.)*sheen;
    rgb+=vec3(.84,.9,1.)*3.*pow(max(0.,dot(R,normalize(vec3(-.52,.76,.34)))),96.);
    rgb+=vec3(1.,.75,.34)*pow(max(0.,dot(R,normalize(vec3(.97,-.25,.1)))),55.);
    rgb+=light*(1.06*pow(1.-mu,4.)+.47*vignette);
    rgb+=mix(vec3(.26,.34,.9),light,.36)*exp(-abs(mu-.31)*25.)*(.38+.3*cloud);
    gl_FragColor=fieldColor(rgb);
  }`;
// Lens-scattered light around the hot nodes. These are anchored to the field.
export const glowVert =
  radiance +
  `
  attribute vec3 light;
  attribute vec3 power;
  varying vec3 energy;
  varying vec3 v;
  void main(){
    vec4 p=viewPosition(position);
    p.xy+=uv*power.x*unitScale();
    energy=livery(light)*transmission(position)*(.82+.18*sin(uTime*2.3+power.y));
    v=vec3(uv,power.z);
    gl_Position=projectionMatrix*p;
  }`;
export const glowFrag =
  fieldOutput +
  `
  varying vec3 energy;
  varying vec3 v;
  void main(){
    float r=length(v.xy);
    float d=max(1.-r,0.);
    float g=(exp(-r*6.4)+.21*exp(-r*2.4))*d*d;
    float f=0.;
    if(v.z>.0){
      float a=abs(v.x),b=abs(v.y);
      float glint=exp(-a*4.-b*190.)+.56*exp(-b*6.-a*210.);
      f=(glint*.62+exp(-r*46.)*2.4)*v.z*d;
    }
    gl_FragColor=fieldColor(energy*(g+f)+pow(f,1.6)*vec3(.61,.75,.95));
  }`;
// Charged grains follow the local tangent in both directions.
export const dustVert =
  radiance +
  `
  attribute vec3 light;
  attribute vec3 along;
  attribute vec3 grain;
  varying vec3 energy;
  void main(){
    float t=fract(grain.x+uTime*grain.y);
    vec4 p=viewPosition(position+(t-.5)*along/fieldRadius);
    float sz=grain.z*17.*unitScale()/-p.z;
    gl_PointSize=clamp(sz,1.,12.);
    energy=livery(light)*transmission(position)*min(1.,sz)*(.08+.92*sin(t*3.14159));
    gl_Position=projectionMatrix*p;
  }`;
export const dustFrag =
  fieldOutput +
  `
  varying vec3 energy;
  void main(){
    vec2 p=gl_PointCoord-.5;
    gl_FragColor=fieldColor(energy*exp(-dot(p,p)*11.));
  }`;
