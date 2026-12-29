// Exercise the six faction entries through the same catalog used by Models.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs } from './lib/boot-harness.mjs';
import { BORE_RADIUS, OUTLINE_BREAKER_MIN } from '../src/game/gate-scale.js';
import { FIELD_RADIUS } from '../src/systems/unknowable-field-shaders.js';

installDomStubs();
const { MODEL_BY_ID } = await import('../src/game/model-catalog.js');
const { buildRimFactionLandmark } = await import('../src/systems/landmarks/kinds-rim.js');
const { createSession, helpersFor, applyDim, disposeSession } = await import('../src/systems/landmarks/kit.js');
const faction = 'unknowables';
const camera = new THREE.PerspectiveCamera(60, 1, .1, 1e5);
const fieldNames = {
  station: 'quiet-orbits', gate: 'veil-iris', wreck: 'unknowables-wreck',
  beacon: 'unknowables-beacon', monument: 'unknowables-monument', anomaly: 'unknowables-anomaly',
};

// Measure the rest geometry including each individual cell and its radius.
// The position attribute of the instanced layer alone is a unit sphere.
function checkTier(kind, tier, scale) {
  let nearest = Infinity, reach = 0, bottom = Infinity, top = -Infinity, triangles = 0;
  for (const part of tier.children) {
    const g = part.geometry;
    const cells = g.attributes.cell;
    const position = cells ?? g.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const unit = cells ? scale : scale * FIELD_RADIUS;
      const x = position.getX(i) * unit;
      const y = position.getY(i) * unit;
      const z = position.getZ(i) * unit;
      const r = cells ? cells.getW(i) * unit : 0;
      assert.ok(Number.isFinite(x + y + z + r));
      const radial = kind === 'station' ? Math.hypot(x, z) : Math.hypot(x, y);
      nearest = Math.min(nearest, radial - r);
      reach = Math.max(reach, radial + r);
      top = Math.max(top, y + r);
      bottom = Math.min(bottom, y - r);
    }
    if (part.isMesh) triangles += g.index.count / 3 * (g.instanceCount ?? 1);
  }
  if (kind === 'station') {
    assert.ok(reach > 28 && reach <= 32 && bottom >= -26 && top <= 33, JSON.stringify({ reach, bottom, top }));
  } else if (kind === 'gate') {
    assert.ok(nearest >= BORE_RADIUS, 'gate obstructed at ' + nearest);
    assert.ok(reach >= BORE_RADIUS + OUTLINE_BREAKER_MIN, 'gate crest ' + reach);
  }
  return triangles;
}

for (const [kind, name] of Object.entries(fieldNames)) {
  const isLandmark = !['station', 'gate'].includes(kind);
  const id = (isLandmark ? 'landmark:' : '') + kind + ':' + faction;
  const entry = MODEL_BY_ID.get(id);
  if (kind === 'station') {
    assert.ok(entry?.load && !entry.build, id + ' should use X4 mega-station GLB');
    continue;
  }
  assert.ok(entry?.build && !entry.load, id + ' should bypass retired GLBs');
  const model = entry.build();
  const field = model.object.getObjectByName(name);
  const [near, far] = field.children;
  const nearCost = checkTier(kind, near, field.scale.x);
  const farCost = checkTier(kind, far, field.scale.x);
  assert.ok(nearCost > 0 && nearCost <= 115000 && farCost > 0 && farCost < 6000);
  const time = near.getObjectByName('Flux filaments').material.uniforms.uTime;
  const owned = new Set();
  field.traverse((part) => {
    if (isLandmark) assert.equal(part.userData.poiId, 'model-' + kind + '-' + faction);
    if (!part.geometry) return;
    assert.equal(part.material.uniforms.uTime, time);
    assert.ok(part.material.isShaderMaterial);
    owned.add(part.geometry);
    owned.add(part.material);
  });
  if (kind === 'station') assert.equal(near.getObjectByName('Cell streams').geometry.instanceCount, 48);
  camera.position.z = 10;
  model.update(1, false, camera);
  assert.ok(near.visible && !far.visible && time.value > 0);
  const before = time.value;
  camera.position.z = 10000;
  model.update(4, true, camera);
  assert.ok(far.visible && !near.visible);
  assert.equal(time.value, before);
  camera.position.z = 10;
  model.update(4.25, false, camera);
  assert.ok(near.visible && !far.visible && time.value > before);
  if (isLandmark) {
    for (const resource of owned) {
      resource.addEventListener('dispose', () => assert.ok(owned.delete(resource)));
    }
    model.dispose();
    assert.equal(owned.size, 0);
    const session = createSession();
    const other = buildRimFactionLandmark(faction, kind, { id }, helpersFor(session));
    assert.notEqual(other.uuid, field.uuid);
    const power = other.getObjectByName('Flux filaments').material.uniforms.uFieldPower;
    const [dim] = session.dimmables;
    assert.equal(dim.list, 'visited');
    applyDim(dim, true);
    assert.ok(power.value > 0 && power.value < 1);
    applyDim(dim, false);
    assert.equal(power.value, 1);
    disposeSession(session);
  }
  console.log(kind, nearCost, farCost);
}
console.log('Unknowables places PASS');
