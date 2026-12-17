// Station and gate buffers persist across visits. Each instance owns its
// materials, skeletons, animation clock and charge. Landmark buffers last
// for one visit and are released through the same path as their materials.
import * as T from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { batch } from './freehold-kit.js';

export function readPlaceTier(layer) {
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

const templates = new Map();
const defaultRadii = { station: 13, gate: 11, wreck: 10, beacon: 8, monument: 6, anomaly: 7 };

export function createPlaceBuilder(style, seed) {
  return (kind) => withoutGlobalRandom(() => instantiate(kind, style), ++seed);
}

function makeMaterial(channel, style) {
  switch (channel) {
    case 'paint':
      return new T.MeshStandardMaterial({
        vertexColors: true,
        map: style.paintMap(),
        metalness: 0.42,
        roughness: 0.43,
        emissive: style.emissive,
        emissiveIntensity: 0.12,
      });
    case 'glass':
      return new T.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.21,
        roughness: 0.1,
        transparent: true,
        opacity: 0.31,
        side: T.DoubleSide,
        depthWrite: false,
      });
    case 'field': {
      const mat = new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        toneMapped: false,
      });
      mat.forceSinglePass = true;
      return mat;
    }
    case 'light':
      return new T.MeshBasicMaterial({ vertexColors: true });
  }
}

function instantiate(kind, style) {
  const group = new T.Group();
  group.name = style.faction + '-' + kind;
  const materials = new Map();
  const shared = kind === 'station' || kind === 'gate';
  const radius = style.radii?.[kind] ?? defaultRadii[kind];

  // Keep every pivot in its original local frame, including nested pivots
  // such as the paired receivers and the arms of the balance. Bind before posing at t=0.
  function tier(far) {
    const layer = new T.Group();
    layer.name = group.name + (far ? '-far' : '-near');
    layer.visible = !far;
    let data = templates.get(layer.name);
    if (!data) {
      data = style.bake(kind, far);
      if (shared) templates.set(layer.name, data);
    }
    const bones = [],
      pivots = {};
    for (const joint of data.joints) {
      const base = new T.Group();
      base.matrixAutoUpdate = false;
      base.matrix.copy(joint.offset);
      (bones[joint.parent] ?? layer).add(base);
      const part = new T.Bone();
      part.name = joint.name;
      part.position.copy(joint.position);
      base.add(part);
      bones.push(part);
      pivots[part.name] = part;
    }
    layer.updateMatrixWorld(true);
    const skeleton = new T.Skeleton(bones);
    // Three otherwise creates a texture UUID at first render, outside our
    // private random scope. Warm both tiers here, including the hidden one.
    skeleton.computeBoneTexture();
    function mount(parent, batches, rigged) {
      for (const [channel, geometry] of batches) {
        if (shared) geometry.userData.shared = true;
        if (!materials.has(channel)) materials.set(channel, makeMaterial(channel, style));
        const material = materials.get(channel);
        const mesh = rigged ? new T.SkinnedMesh(geometry, material) : new T.Mesh(geometry, material);
        if (rigged) {
          mesh.bind(skeleton, new T.Matrix4());
          // Animated bounds cover the full sweep, including deployed
          // booms and shards at the limits of their drift.
          mesh.boundingSphere = new T.Sphere(new T.Vector3(), radius);
        }
        mesh.name = kind + '-' + channel;
        parent.add(mesh);
      }
    }
    mount(layer, data.still, false);
    const moving = new T.Group();
    moving.name = 'mechanisms';
    layer.add(moving);
    mount(moving, data.rigged, true);
    // Materials already follow the owning gate/station/landmark release
    // paths. Release the per-instance GPU bone texture on the same path.
    materials.get('paint').addEventListener('dispose', () => skeleton.dispose());
    group.add(layer);
    return { layer, pose: style.poseFor(kind, pivots, data.joints) };
  }
  const near = tier(false),
    far = tier(true);
  const eye = new T.Vector3(),
    center = new T.Vector3();
  function updateLod(camera) {
    if (!camera?.isPerspectiveCamera) return;
    camera.getWorldPosition(eye);
    group.getWorldPosition(center);
    const apparent = (eye.distanceTo(center) * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom;
    near.layer.visible =
      apparent < radius * group.matrixWorld.getMaxScaleOnAxis() * (near.layer.visible ? 5.3 : 4.5);
    far.layer.visible = !near.layer.visible;
  }
  let t = 0,
    last = 0,
    brightness = 1;
  const power = {
    get value() {
      return brightness;
    },
    set value(level) {
      brightness = level;
      materials.get('light').color.setScalar(level);
      const field = materials.get('field');
      if (field) field.opacity = level;
    },
  };
  function animate(elapsed, reducedMotion) {
    if (!Number.isFinite(elapsed)) return;
    if (!reducedMotion) t += Math.max(0, elapsed - last);
    last = elapsed;
    if (reducedMotion) return;
    const phase = (t * 2 * Math.PI) / 24;
    near.pose(phase);
    far.pose(phase);
  }
  animate(0, false);
  return { group, animate, updateLod, power, materials };
}

// A single rigid bone per independent mechanism. Keep the immutable bind
// pose in model space so paint and lights use the same joints. Even the
// forty-one tumbling pieces of wreckage draw in one batch.
export function bakePlace(root) {
  root.updateMatrixWorld(true);
  const joints = [],
    fixed = new Map(),
    moving = new Map();
  function visit(node, parent = -1) {
    if (node.name) {
      const joint = {
        name: node.name,
        parent,
        position: node.position.clone(),
        phase: node.userData.phase,
        offset: node.parent.matrixWorld.clone(),
      };
      if (parent >= 0) joint.offset.premultiply(joints[parent].world.clone().invert());
      joint.world = node.matrixWorld.clone();
      parent = joints.push(joint) - 1;
    }
    if (node.geometry) {
      const channel = node.finish.channel ?? 'paint';
      const dest = parent < 0 ? fixed : moving;
      if (!dest.has(channel)) dest.set(channel, []);
      node.geometry.applyMatrix4(node.matrixWorld);
      dest.get(channel).push({ geometry: node.geometry, finish: node.finish, parent });
    }
    node.children.forEach((child) => visit(child, parent));
  }
  visit(root);
  const still = Array.from(fixed, ([channel, parts]) => [channel, batch(parts)]);
  const rigged = Array.from(moving, ([channel, parts]) => {
    const geometry = batch(parts);
    const length = geometry.attributes.position.count * 4;
    const bones = new Uint8Array(length);
    const weights = new Uint8Array(length);
    let start = 0;
    for (const part of parts) {
      const end = start + 4 * part.geometry.attributes.position.count;
      for (let i = start; i < end; i += 4) {
        bones[i] = part.parent;
        weights[i] = 1;
      }
      start = end;
    }
    geometry.setAttribute('skinIndex', new T.BufferAttribute(bones, 4));
    geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
    return [channel, geometry];
  });
  return { still, rigged, joints };
}
