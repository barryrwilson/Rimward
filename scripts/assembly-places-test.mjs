// Registration drum clearance must hold at every level, including on the far rig.
import assert from 'node:assert/strict';
import * as T from 'three';
import { createCtx } from '../src/core/ctx.js';
import { BORE_RADIUS, GATE_VISUAL_SCALE, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';
import { buildAssemblyPlace } from '../src/systems/assembly-places.js';
import { buildRimFactionLandmark } from '../src/systems/landmarks/kinds-rim.js';
import { applyDim, createSession, DIM, disposeSession, helpersFor, tickSession } from '../src/systems/landmarks/kit.js';
import { installDomStubs } from './lib/boot-harness.mjs';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const { initStation } = await import('../src/systems/station.js');
const { initGate } = await import('../src/systems/gate.js');
const { initLandmarks } = await import('../src/systems/landmarks.js');
const { SYSTEMS } = await import('../src/game/state.js');
const camera = new T.PerspectiveCamera(55,1,.1,1e5);
const joints = {
  station: ['Daughters'], gate: ['Register','Scan'], beacon: ['Dish'],
  wreck: ['Spool'], monument: ['Ancestor'], anomaly: ['Echo','Copies'],
};

// A projected edge may cross the bore even with both ends outside it.
// Check the complete circle against the posed, world-space triangles.
function checkBore(positions, indices) {
  const origin = new T.Vector3(), edge = new T.Line3(), point = new T.Vector3();
  const cross = (a,b) => a.x*b.y - a.y*b.x;
  let radius = Infinity;
  for (let i=0; i<indices.length; i+=3) {
    const a = positions[indices[i]], b = positions[indices[i+1]], c = positions[indices[i+2]];
    const x = cross(a,b), y = cross(b,c), z = cross(c,a);
    assert.ok(Math.min(x,y,z)<=0 && Math.max(x,y,z)>=0, 'gate face blocks approach');
    for (const [v,w] of [[a,b],[b,c],[c,a]]) {
      const nearest = v.equals(w) ? v : edge.set(v,w).closestPointToPoint(origin,true,point);
      radius = Math.min(radius,nearest.length());
    }
  }
  return radius;
}

function inspect(layer, kind) {
  const active = new Set();
  let draws = 0, triangles = 0, reach = 0, bore = Infinity, height = 0;
  layer.updateWorldMatrix(true,false);
  layer.updateMatrixWorld(true);
  layer.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { index, attributes } = mesh.geometry, n = attributes.position.count;
    assert.ok(index.count>0 && index.count%3===0 && index.array.every(i=>i<n));
    for (const attribute of Object.values(attributes)) {
      assert.equal(attribute.count,n);
      assert.ok(attribute.array.every(Number.isFinite));
    }
    draws++;
    triangles += index.count/3;
    const vertices = [], v = new T.Vector3();
    for (let i=0; i<n; i++) {
      mesh.getVertexPosition(i,v);
      if (mesh.isSkinnedMesh) {
        assert.equal(attributes.skinWeight.getX(i),1);
        assert.ok(mesh.boundingSphere.containsPoint(v),layer.name+' joint bounds');
        active.add(mesh.skeleton.bones[attributes.skinIndex.getX(i)].name);
      }
      v.applyMatrix4(mesh.matrixWorld);
      height = Math.max(height,Math.abs(v.y));
      if (kind==='gate') {
        assert.ok(Math.abs(v.z)<=16.5*GATE_VISUAL_SCALE,'gate depth');
        vertices.push(new T.Vector3(v.x,v.y,0));
      }
      reach = Math.max(reach,Math.hypot(v.x,kind==='gate' ? v.y : v.z));
      if (kind==='station') {
        assert.ok(v.y>=-26 && v.y<=33,'docking envelope');
        if (v.y < -18) assert.ok(Math.hypot(v.x,v.z)<4,'foundry underside clear');
      }
    }
    if (kind!=='gate') return;
    if (mesh.name==='gate-field') {
      assert.ok(mesh.material.transparent && !mesh.material.depthWrite);
      assert.equal(mesh.material.blending,T.AdditiveBlending);
    } else bore = Math.min(bore,checkBore(vertices,index.array));
  });
  assert.deepEqual(active,new Set(joints[kind]));
  assert.ok(draws<=5 && triangles>0 && triangles<=100000,layer.name+' draw budget');
  if (kind==='gate') {
    assert.ok(bore>=BORE_RADIUS && bore<BORE_RADIUS+2,'bore '+bore);
    assert.ok(height>2*BORE_RADIUS,'probe crown');
    assert.ok(reach>BORE_RADIUS+OUTLINE_BREAKER_MIN);
  } else {
    assert.ok(reach<=32 && Math.max(reach,height)>=18,layer.name+' size '+reach+'/'+height);
  }
  return triangles;
}

function watchResources(group) {
  const releases = new Map();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    for (const res of [mesh.geometry,mesh.material,mesh.material.map,mesh.skeleton?.boneTexture]) {
      if (!res || releases.has(res)) continue;
      releases.set(res,0);
      res.addEventListener('dispose',()=>releases.set(res,releases.get(res)+1));
    }
  });
  return () => {
    for (const [res,n] of releases) assert.equal(n,res.userData?.shared ? 0 : 1,group.name+' dispose');
  };
}

const original = Math.random;
try {
  Math.random = () => { throw Error('global RNG consumed'); };
  for (const kind of Object.keys(joints)) buildAssemblyPlace(kind);
  const a = buildAssemblyPlace('gate'), b = buildAssemblyPlace('gate');
  a.animate(5,false);
  a.power.value = 1.6;
  assert.equal(b.group.getObjectByName('Scan').rotation.z,0);
  assert.equal(a.materials.get('field').opacity,1.6);
  assert.equal(b.materials.get('field').opacity,1);
  assert.equal(a.group.getObjectByName('gate-paint').geometry,b.group.getObjectByName('gate-paint').geometry);
} finally {
  Math.random = original;
}

for (const [kind,names] of Object.entries(joints)) {
  const landmark = !['station','gate'].includes(kind);
  const id = (landmark ? 'landmark:' : '')+kind+':assembly';
  const entry = MODEL_BY_ID.get(id);
  if (kind==='station') {
    assert.ok(entry?.load && !entry.build,id);
    continue;
  }
  assert.ok(entry.build && !entry.load,id);
  const model = entry.build();
  const [near,far] = ['near','far'].map(t=>model.object.getObjectByName('assembly-'+kind+'-'+t));
  const pose = layer => names.map(name=>layer.getObjectByName(name).quaternion.toArray());
  const high = inspect(near,kind);
  camera.position.z = 12;
  model.update(1.5,false,camera);
  assert.ok(near.visible && !far.visible);
  const live = pose(near);
  for (const rotation of live) assert.ok(rotation[3]<1);
  camera.position.z = 10000;
  model.update(8.5,true,camera);
  assert.ok(!near.visible && far.visible);
  assert.deepEqual(pose(near),live);
  assert.deepEqual(pose(far),live);
  const low = inspect(far,kind);
  assert.ok(low<high/2,id+' reduction');
  camera.position.z = 12;
  model.update(10,false,camera);
  assert.deepEqual(pose(near),pose(far));
  if (names.length) assert.notDeepEqual(pose(near),live);
  // Three seconds of motion: the seven frozen seconds must never be
  // applied on resume. The two rings of the census wheel turn in opposite directions.
  const phase = Math.PI/4;
  const turn = (name,axis,angle) => {
    const actual = near.getObjectByName(name).rotation[axis];
    assert.ok(Math.abs(actual-angle)<1e-6,name+' resumed at '+actual);
  };
  if (kind==='station') {
    turn('Daughters','y',phase/2);
    assert.ok(model.object.userData.previewDirection[2]>0,'view faces the central survey eye');
  }
  if (kind==='gate') {
    turn('Register','z',-phase/2);
    turn('Scan','z',phase);
    inspect(near,kind);
  }
  if (kind==='beacon') turn('Dish','y',.9*Math.sin(phase));
  if (kind==='wreck') turn('Spool','x',phase);
  if (kind==='monument') turn('Ancestor','y',phase/3);
  if (kind==='anomaly') {
    turn('Echo','z',phase);
    turn('Copies','z',-phase/2);
  }
  if (landmark) {
    model.object.traverse(o=>assert.equal(o.userData.poiId,'model-'+kind+'-assembly'));
    const verify = watchResources(model.object);
    model.dispose();
    verify();
    const session = createSession();
    const obj = buildRimFactionLandmark('assembly',kind,{id},helpersFor(session));
    const [dim] = session.dimmables;
    const light = obj.getObjectByName(kind+'-light').material;
    const initial = light.color.clone();
    const aura = obj.getObjectByName(kind+'-field')?.material;
    assert.equal(!!aura,['beacon','anomaly'].includes(kind));
    assert.equal(dim.list,'visited');
    applyDim(dim,true);
    tickSession(session,4,true,camera);
    assert.ok(light.color.equals(initial.clone().multiplyScalar(DIM)));
    if (aura) assert.equal(aura.opacity,DIM);
    applyDim(dim,false);
    assert.ok(light.color.equals(initial));
    if (aura) assert.equal(aura.opacity,1);
    disposeSession(session);
  }
  console.log(id,high,low);
}

const scene = new T.Scene();
const ctx = createCtx({ scene, camera, renderer: { domElement: document.createElement('canvas') } });
ctx.systems = SYSTEMS;
ctx.world.currentSystem = 'as_census';
const station = initStation(ctx), gates = initGate(ctx);
const landmarks = initLandmarks(ctx);
function courier() {
  const definition = SYSTEMS[ctx.world.currentSystem].landmarks[0];
  const hull = scene.getObjectByName('assembly-wreck');
  assert.equal(hull.userData.poiId,definition.id);
  assert.deepEqual(hull.position.toArray(),definition.position);
  return hull;
}
const first = courier();
const firstVerify = watchResources(first);
const owners = ['probe-foundry','census-wheel'].map(name => {
  const root = scene.getObjectByName(name);
  return { root, verify: watchResources(root) };
});
ctx.world.currentSystem = 'as_archive';
ctx.lastEvents.push({ type:'systemLoaded', to:ctx.world.currentSystem });
station.update(1/60);
gates.update(1/60);
landmarks.update(1/60);
assert.notEqual(first,courier());
firstVerify();
for (const {root,verify} of owners) {
  const next = scene.getObjectByName(root.name);
  assert.ok(next && next!==root);
  verify();
}
console.log('Assembly places PASS');
