// Inspect the same batches, pivots, anchors and session resources used in flight.
import assert from 'node:assert/strict';
import * as T from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import { BORE_RADIUS, GATE_VISUAL_SCALE, HEX_RADIUS, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';
import { buildLamplighterPlace } from '../src/systems/lamplighter-places.js';
import { buildCoreFactionLandmark } from '../src/systems/landmarks/kinds-core.js';
import { applyDim, createSession, DIM, disposeSession, helpersFor, tickSession } from '../src/systems/landmarks/kit.js';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const { initStation } = await import('../src/systems/station.js');
const { initGate, buildGateModel } = await import('../src/systems/gate.js');
const { initLandmarks } = await import('../src/systems/landmarks.js');
const { SYSTEMS } = await import('../src/game/state.js');

const camera = new T.PerspectiveCamera(55,1,.1,1e5);
const joints = {
  station: ['Drum','Hoist'], gate: ['Shutters','Trolley'], wreck: ['Spindle','Shards'],
  beacon: ['Lens'], monument: ['Roll'], anomaly: ['Interval','Echo'],
};

// A triangle whose vertices all clear the aperture can still span it.
// Test every projected edge as well as triangles enclosing the origin.
function clearance(index, vertices) {
  const edge = new T.Line3(), point = new T.Vector3(), origin = new T.Vector3();
  const cross = (a,b) => a.x*b.y-a.y*b.x;
  let radius = Infinity;
  for (let i=0; i<index.length; i+=3) {
    const a=vertices[index[i]], b=vertices[index[i+1]], c=vertices[index[i+2]];
    const x=cross(a,b), y=cross(b,c), z=cross(c,a);
    assert.ok(Math.min(x,y,z)<=0 && Math.max(x,y,z)>=0,'triangle covers gate centre');
    for (const [v,w] of [[a,b],[b,c],[c,a]]) {
      const closest = v.equals(w) ? v : edge.set(v,w).closestPointToPoint(origin,true,point);
      radius = Math.min(radius,closest.length());
    }
  }
  return radius;
}

function inspect(layer, kind) {
  const active = new Set();
  let draws=0, triangles=0, bore=Infinity, reach=0;
  layer.updateWorldMatrix(true,false);
  layer.updateMatrixWorld(true);
  layer.traverse(m=>{
    if (!m.isMesh) return;
    const { attributes:a, index } = m.geometry;
    assert.ok(index.count%3===0 && index.array.every(i=>i<a.position.count));
    for (const attr of Object.values(a)) {
      assert.equal(attr.count,a.position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    draws++;
    triangles += index.count/3;
    const field = m.name===kind+'-field';
    if (field) {
      assert.ok(m.material.transparent && !m.material.depthWrite);
      assert.equal(m.material.blending,T.AdditiveBlending);
      assert.equal(a.color.itemSize,4);
    }
    const vertices=[], v=new T.Vector3();
    for (let i=0; i<a.position.count; i++) {
      m.getVertexPosition(i,v);
      if (m.isSkinnedMesh) {
        assert.equal(a.skinWeight.getX(i),1);
        assert.ok(m.boundingSphere.containsPoint(v),layer.name+' culling sphere');
        active.add(m.skeleton.bones[a.skinIndex.getX(i)].name);
      }
      v.applyMatrix4(m.matrixWorld);
      if (kind==='station') {
        assert.ok(v.y>=-18 && v.y<=33 && Math.hypot(v.x,v.z)<32,'landing envelope');
      } else if (kind==='gate') {
        assert.ok(Math.abs(v.z)<=16.5*GATE_VISUAL_SCALE,'arrival clearance');
        if (!field) vertices.push(new T.Vector3(v.x,v.y,0));
      }
      reach = Math.max(reach,v.length());
    }
    if (vertices.length) bore = Math.min(bore,clearance(index.array,vertices));
  });
  assert.deepEqual(active,new Set(joints[kind]));
  assert.ok(draws<=5 && triangles>0 && triangles<100000,layer.name+' draw budget');
  if (kind==='gate') {
    assert.ok(bore>=BORE_RADIUS && bore<BORE_RADIUS+2,'aperture '+bore);
    assert.ok(reach>BORE_RADIUS+OUTLINE_BREAKER_MIN);
  } else assert.ok(reach>=18 && reach<38,layer.name+' size '+reach);
  return triangles;
}

const random = Math.random;
try {
  Math.random = () => { throw Error('global random consumed'); };
  for (const k of Object.keys(joints)) buildLamplighterPlace(k);
  const a=buildLamplighterPlace('gate'), b=buildLamplighterPlace('gate');
  a.animate(6,false);
  a.power.value=1.4;
  assert.equal(b.group.getObjectByName('Shutters').rotation.z,0);
  assert.equal(a.materials.get('field').opacity,1.4);
  assert.equal(b.materials.get('field').opacity,1);
  assert.equal(a.group.getObjectByName('gate-paint').geometry,b.group.getObjectByName('gate-paint').geometry);
} finally {
  Math.random = random;
}

for (const [kind,names] of Object.entries(joints)) {
  const landmark = kind!=='station' && kind!=='gate';
  const id = (landmark ? 'landmark:' : '') + kind + ':lamplighter';
  const entry = MODEL_BY_ID.get(id);
  if (kind==='station') {
    assert.ok(entry?.load && !entry.build,id);
    continue;
  }
  assert.ok(entry.build && !entry.load,id);
  const model = entry.build();
  const [near,far] = ['near','far'].map(t=>model.object.getObjectByName('lamplighter-'+kind+'-'+t));
  const pose = layer => names.map(name=>{
    const o = layer.getObjectByName(name);
    return [...o.position.toArray(), ...o.quaternion.toArray()];
  });
  const rest = pose(near);
  camera.position.z=12;
  model.update(3,false,camera);
  assert.ok(near.visible && !far.visible);
  const high = inspect(near,kind), live = pose(near);
  names.forEach((name,i)=>assert.notDeepEqual(rest[i],live[i],name));
  camera.position.z=10000;
  model.update(12,true,camera);
  assert.ok(!near.visible && far.visible);
  assert.deepEqual(pose(near),live);
  assert.deepEqual(pose(far),live);
  const low = inspect(far,kind);
  assert.ok(low<high/2,id+' distant reduction');
  model.update(15,false,camera);
  assert.deepEqual(pose(near),pose(far));
  const control = buildLamplighterPlace(kind);
  control.animate(6,false);
  assert.deepEqual(pose(near),pose(control.group),'no catch-up after reduced motion');
  if (landmark) {
    model.object.traverse(o=>assert.equal(o.userData.poiId,'model-'+kind+'-lamplighter'));
    model.dispose();
    const session = createSession();
    const obj = buildCoreFactionLandmark('lamplighter',kind,{id},helpersFor(session));
    const [dim]=session.dimmables;
    const light = obj.getObjectByName(kind+'-light').material;
    const field = obj.getObjectByName(kind+'-field')?.material;
    assert.equal(!!field,kind==='anomaly'||kind==='beacon');
    applyDim(dim,true);
    tickSession(session,4,true,camera);
    assert.equal(light.color.r,DIM);
    if (field) assert.equal(field.opacity,DIM);
    applyDim(dim,false);
    assert.equal(light.color.r,1);
    if (field) assert.equal(field.opacity,1);
    disposeSession(session);
  }
  console.log(id,high,low);
}

// A hub keeps the host faction's gate. Every route sprite must remain at
// its original anchor inside a Guild guard, with no extra per-route draws.
for (const [faction,count] of [['lamplighter',3],['assembly',4]]) {
  const hub = buildGateModel(faction,{hub:true,routes:count});
  const lamps = hub.object.getObjectsByProperty('name','junction-arm-lamp');
  assert.equal(lamps.length,count);
  assert.equal(hub.object.userData.routeCount,count);
  assert.ok(hub.object.getObjectByName(faction+'-gate-near'));
  hub.update(1,false,camera);
  for (const [i,lamp] of lamps.entries()) {
    const angle = i*Math.PI*2/count;
    const anchor = new T.Vector3(Math.cos(angle),Math.sin(angle),0).multiplyScalar(HEX_RADIUS-1);
    assert.ok(lamp.position.distanceTo(anchor)<1e-6);
    const arm = lamp.parent.children[i*2];
    assert.ok(arm.geometry.userData.shared && arm.geometry.attributes.color && arm.material.vertexColors);
    if (i>0) assert.ok(lamps[0].scale.x>lamp.scale.x);
  }
  assert.equal(lamps[0].parent.children.length,2*count);
}

const scene = new T.Scene();
const ctx = createCtx({scene,camera,renderer:{domElement:document.createElement('canvas')}});
ctx.systems=SYSTEMS;
ctx.world.currentSystem='lastbeacon';
const station=initStation(ctx), gates=initGate(ctx), landmarks=initLandmarks(ctx);
const def=SYSTEMS.lastbeacon;
const wreck=scene.getObjectByName('lamplighter-wreck');
assert.equal(wreck.userData.poiId,def.landmarks[0].id);
assert.deepEqual(wreck.position.toArray(),def.landmarks[0].position);
assert.deepEqual(scene.getObjectByName('lamplighter-station').position.toArray(),def.station.position);
assert.deepEqual(scene.getObjectsByProperty('name','lamplighter-gate').map(g=>g.position.toArray()),
  def.gates.map(g=>g.position));
const disposed = new Map();
for (const root of [wreck,scene.getObjectByName('cable-reel'),scene.getObjectByName('service-gantry')]) {
  root.traverse(m=>{
    if (!m.isMesh) return;
    for (const res of [m.geometry,m.material,m.skeleton?.boneTexture]) {
      if (!res || disposed.has(res)) continue;
      disposed.set(res,0);
      res.addEventListener('dispose',()=>disposed.set(res,disposed.get(res)+1));
    }
  });
}
ctx.world.currentSystem='as_census';
ctx.lastEvents.push({type:'systemLoaded',to:ctx.world.currentSystem});
station.update(1/60);
gates.update(1/60);
landmarks.update(1/60);
assert.ok(!scene.getObjectByName('lamplighter-wreck'));
for (const [res,n] of disposed) assert.equal(n,res.userData?.shared ? 0 : 1,'dispose '+res.type);
console.log('Lamplighter places PASS');
