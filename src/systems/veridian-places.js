// Veridian Combine installations. The two ubiquitous structures share mesh
// buffers across systems, while each preview or arrival owns its materials,
// skeletons, animation time and charge. Landmarks live for just one visit.
import * as T from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { bakeVeridianSculpt } from './veridian-sculpts.js';
import { veridianPaintMap } from './veridian-paint.js';

const templates = new Map();
let seed = 0x76657269;
export function buildVeridianPlace(kind) {
  return withoutGlobalRandom(() => instantiate(kind), ++seed);
}

function makeMaterial(channel) {
  switch (channel) {
    case 'paint':
      return new T.MeshStandardMaterial({
        vertexColors: true,
        map: veridianPaintMap(),
        metalness: 0.42,
        roughness: 0.43,
        emissive: 0x263131,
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

function instantiate(kind) {
  const group = new T.Group();
  group.name = 'veridian-' + kind;
  const materials = new Map();
  const shared = kind === 'station' || kind === 'gate';
  const radius = { station: 13, gate: 11, wreck: 10, beacon: 8, monument: 6, anomaly: 7 }[kind];

  // Keep every pivot in its original local frame, including the nested
  // elevations and the back face of the gate. Bind before posing at t=0.
  function tier(far) {
    const layer = new T.Group();
    layer.name = group.name + (far ? '-far' : '-near');
    layer.visible = !far;
    let data = templates.get(layer.name);
    if (!data) {
      data = bakeVeridianSculpt(kind, far);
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
        if (!materials.has(channel)) materials.set(channel, makeMaterial(channel));
        const material = materials.get(channel);
        const mesh = rigged ? new T.SkinnedMesh(geometry, material) : new T.Mesh(geometry, material);
        if (rigged) {
          mesh.bind(skeleton, new T.Matrix4());
          // Animated bounds cover the full sweep, including the launch
          // outside its berth and the shards at the limits of their drift.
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
    return { layer, pose: poseFor(kind, pivots, data.joints) };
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

const { sin, cos } = Math;
function poseFor(kind, p, joints) {
  switch (kind) {
    case 'station':
      return (f) => {
        p.SurveyHead0.rotation.y = -0.595 + 2 * f;
        p.SurveyHead1.rotation.y = -0.595 - f;
        p.OreIndexer.rotation.y = -f;
        const s = (0.5 - 0.5 * cos(f * 2 + 0.84)) ** 1.65;
        p.PilotLaunch.position.z = -7.56 - 3.382 * s;
        p.PilotLaunch.position.y = -0.566 - 0.428 * s;
        p.PilotLaunch.rotation.x = 0.105 * s;
      };
    case 'gate': {
      const waves = joints.map(({ name }) => p[name]);
      return (f) => {
        for (let j = 0; j < waves.length; j++) {
          const a = waves[j],
            i = j % 4;
          const k = 0.5 + 0.5 * sin(f * 4 - i * 1.16);
          a.position.z = 0.085 + 0.357 * i + 0.199 * k;
          a.scale.setScalar(0.194 + 0.223 * i + 0.197 * k);
        }
      };
    }
    case 'wreck':
      return (f) => {
        for (let i = 0; i < joints.length; i++) {
          const { name, position, phase } = joints[i],
            a = p[name];
          a.position.set(
            position.x + 0.227 * sin(f + phase),
            position.y + 0.366 * cos(f + phase),
            position.z + 0.462 * sin(f + phase),
          );
          a.rotation.set(
            phase + f * ((i % 3) - 1),
            phase * 0.576 + f * (i % 2 ? 1 : -1),
            phase + 0.35 * cos(f + phase),
          );
        }
      };
    case 'beacon':
      return (f) => {
        p.DishAzimuth.rotation.y = 2.28 + f;
        p.OpticalSweep.rotation.y = 3.842 - f * 4;
        p.ElevationB.rotation.x = -0.123 + 0.376 * sin(3 * f);
        p.ElevationA.rotation.x = -0.124 + 0.392 * cos(3 * f);
      };
    case 'monument':
      return (f) => {
        p.Meridian.rotation.y = 0.417 + f;
        p.Calibration.rotation.y = -0.614 - f * 2;
      };
    case 'anomaly':
      return (f) => {
        p.InnerBridle.rotation.set(0.21 * cos(f), f * 2, 0.12 * sin(f));
        p.Inclusion.rotation.set(0.214 * sin(f * 2), -f * 3, 0.317 * cos(f));
        p.OreDrift.rotation.set(-f, f * 2, 0.17);
        p.Diffraction.rotation.set(-0.411, f * 2, f);
      };
  }
}
