// A Blender GLB contains two bind poses, batched just like the other
// industrial places. Give each visit its own joints, clock and lamp power.
import * as T from 'three';
import { independentPaintMap } from './independent-paint.js';
import { createPlaceBuilder } from './rigged-places.js';

const builders = new WeakMap();
export function buildIndependentPlace(kind, template) {
  let build = builders.get(template);
  if (!build) {
    build = createPlaceBuilder({
      faction: 'independent',
      bake: (_, far) => readTier(template.scene.getObjectByName(far ? 'far' : 'near')),
      paintMap: independentPaintMap,
      emissive: 0x393532,
      radii: { station: 34, gate: 60, wreck: 32, beacon: 26, monument: 28, anomaly: 24 },
      poseFor,
    }, 0x59415244);
    builders.set(template, build);
  }
  return build(kind);
}

function readTier(layer) {
  const joints = Object.entries(layer.userData.joints).map(([name, position]) => ({
    name, parent: -1, position: new T.Vector3().fromArray(position), offset: new T.Matrix4(),
  }));
  const still = [], rigged = [];
  for (const mesh of layer.children) {
    const geometry = mesh.geometry.clone();
    // GLTFLoader marks the original template shared. Only station and gate
    // instances share these derived buffers (handled by rigged-places).
    geometry.userData = {};
    const { position, _rig } = geometry.attributes;
    // Expand signed-normalized positions to model units before skinning.
    // Every channel has the same quantization range in both tiers.
    const vertices = new T.BufferAttribute(new Float32Array(position.count * 3), 3);
    const scale = mesh.scale.x;
    for (let i = 0; i < position.count; i++) {
      vertices.setXYZ(i, position.getX(i)*scale, position.getY(i)*scale, position.getZ(i)*scale);
    }
    geometry.setAttribute('position', vertices);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    if (_rig) {
      const weights = new Uint8Array(position.count * 4);
      for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
      geometry.setAttribute('skinIndex', _rig);
      geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
      geometry.deleteAttribute('_rig');
    }
    (_rig ? rigged : still).push([mesh.userData.channel, geometry]);
  }
  return { still, rigged, joints };
}

function poseFor(kind, p) {
  switch (kind) {
    case 'station':
      return phase => { p.Centrifuge.rotation.y = phase * .34; };
    case 'gate':
      return phase => { p.Carriage.rotation.z = -phase * .42; };
    case 'wreck':
      return phase => {
        p.Debris.position.y = .42 * Math.sin(phase);
        p.Debris.rotation.z = .085 * Math.sin(phase * .65);
      };
    case 'beacon':
      return phase => {
        p.PortDish.rotation.x = .18 * Math.sin(phase);
        p.StarboardDish.rotation.x = .14 * Math.sin(phase * .7);
      };
    case 'monument':
      return () => {}; // The memorial and watch lamp stay still.
    case 'anomaly':
      return phase => {
        p.Crystal.rotation.y = -.64 * phase;
        p.FieldLines.rotation.y = .85 * phase;
      };
  }
}
