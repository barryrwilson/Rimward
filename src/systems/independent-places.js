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
    geometry.userData = { fittings: mesh.userData.fittings };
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

// Visiting a different yard changes the containers under the hoist, from
// low equipment bins to full-height crates. Scale each complete load off
// its bottom rail, including latches and repairs. Leave the traffic deck,
// machinery and all other instances of the cached GLB untouched.
export function dressIndependentYard(group, seed) {
  const heights = {
    port: .52 + .48 * ((seed >>> 8) & 255) / 255,
    starboard: .52 + .48 * ((seed >>> 16) & 255) / 255,
  };
  const trolley = 7.5 * ((seed >>> 24) / 255 - .5);
  const bottom = 7.32 + 1.65; // Blender rack seat plus station origin correction.
  const n = new T.Vector3();
  for (const tier of group.children) {
    const paint = tier.children.find(m => m.name === 'station-paint');
    const geometry = paint.geometry.clone();
    const { position, normal } = geometry.attributes;
    for (const [name, ranges] of Object.entries(geometry.userData.fittings)) {
      for (const [start,end] of ranges) {
        for (let i = start; i < end; i++) {
          if (name === 'trolley') {
            position.setX(i, position.getX(i) - 2.71 + trolley);
          } else {
            position.setY(i, bottom + (position.getY(i) - bottom) * heights[name]);
            n.fromBufferAttribute(normal, i);
            n.y /= heights[name];
            n.normalize();
            normal.setXYZ(i, n.x, n.y, n.z);
          }
        }
      }
    }
    geometry.userData = { fittings: geometry.userData.fittings };
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    paint.geometry = geometry;
  }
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
