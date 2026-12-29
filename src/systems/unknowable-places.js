// Fixed spatial fields use the fleet's optical model, with independent clocks
// and geometry owned by the surrounding station, gate or landmark session.
import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { buildFieldLayers, instantiateField } from './unknowable-field-kit.js';

// Three assigns UUIDs during construction. Isolate those draws from game
// randomness while giving separate instances different IDs.
let placeSeed = 0x504c4143;
export function withPlaceRandom(build) {
  return withoutGlobalRandom(build, ++placeSeed);
}

export function makePlaceField(name, sculpt, scale, intensity = 1) {
  const time = { value: 0 };
  const power = { value: intensity };
  const group = new THREE.Group();
  group.name = name;
  group.scale.setScalar(scale);
  function tier(level) {
    const layers = buildFieldLayers('place', level, sculpt);
    const mesh = instantiateField(layers, name + '-lod' + level, time, power);
    mesh.userData.fieldTier = level;
    group.add(mesh);
    return mesh;
  }
  const near = tier(0);
  const far = tier(2);
  far.visible = false;
  const center = new THREE.Vector3();
  const eye = new THREE.Vector3();
  function updateLod(camera) {
    if (!camera?.isPerspectiveCamera) return;
    group.getWorldPosition(center);
    camera.getWorldPosition(eye);
    // Switch by apparent size. A live station is 4x its gallery dimensions.
    const radius = 5 * group.matrixWorld.getMaxScaleOnAxis();
    const distance = eye.distanceTo(center) * Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
    near.visible = distance < radius * (near.visible ? 6 : 5);
    far.visible = !near.visible;
  }
  let last = 0;
  function animate(elapsed, reducedMotion) {
    if (!Number.isFinite(elapsed)) return;
    if (!reducedMotion) time.value += Math.max(0, elapsed - last);
    last = elapsed;
  }
  return { group, time, power, animate, updateLod, uniforms: { uTime: time } };
}
