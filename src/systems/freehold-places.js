// Shared geometry, local clocks. A gate and its neighbour can share their
// steelwork without sharing a charge, and a preview never dims a live marker.
import * as T from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { bakeFreeholdSculpt } from './freehold-sculpts.js';
import { freeholdPaintMap } from './freehold-paint.js';

const templates = new Map();
let seed = 0xfce54a21;
export function buildFreeholdPlace(kind) {
  return withoutGlobalRandom(() => instantiate(kind), ++seed);
}

function makeMaterial(channel) {
  switch (channel) {
    case 'paint':
      return new T.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.3,
        roughness: 0.51,
        map: freeholdPaintMap(),
        emissive: 0x242932,
        emissiveIntensity: 0.13,
      });
    case 'glass':
      return new T.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.28,
        roughness: 0.17,
        emissive: 0x2d584c,
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        side: T.DoubleSide,
      });
    case 'field':
      return new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        toneMapped: false,
      });
    case 'light':
      return new T.MeshBasicMaterial({ vertexColors: true });
  }
}

function instantiate(kind) {
  const group = new T.Group();
  group.name = 'freehold-' + kind;
  const materials = new Map(),
    moving = [];
  function mount(parent, frame, shared) {
    let holder = parent;
    if (frame.matrix) {
      holder = new T.Group();
      holder.name = frame.name;
      frame.matrix.decompose(holder.position, holder.quaternion, holder.scale);
      parent.add(holder);
      moving.push(holder);
    }
    for (const [channel, geometry] of frame.batches) {
      if (shared) geometry.userData.shared = true;
      if (!materials.has(channel)) materials.set(channel, makeMaterial(channel));
      const part = new T.Mesh(geometry, materials.get(channel));
      part.name = kind + '-' + channel;
      holder.add(part);
    }
    for (const child of frame.children) mount(holder, child, shared);
  }
  function tier(far) {
    const layer = new T.Group();
    layer.visible = !far;
    layer.name = group.name + (far ? '-far' : '-near');
    // Only the two ubiquitous structures persist. A landmark session
    // owns and releases every one of its geometry and material buffers.
    const shared = kind === 'gate' || kind === 'station';
    let data = templates.get(layer.name);
    if (!data) {
      data = bakeFreeholdSculpt(kind, far);
      if (shared) templates.set(layer.name, data);
    }
    mount(layer, data, shared);
    group.add(layer);
    return layer;
  }
  const near = tier(false);
  const far = tier(true);
  const light = materials.get('light'),
    field = materials.get('field');
  const eye = new T.Vector3(),
    center = new T.Vector3();
  const radius = { station: 26, gate: 43, wreck: 24, beacon: 19, monument: 16, anomaly: 17 }[kind];
  function updateLod(camera) {
    if (!camera?.isPerspectiveCamera) return;
    camera.getWorldPosition(eye);
    group.getWorldPosition(center);
    const apparent = (eye.distanceTo(center) * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom;
    near.visible = apparent < radius * group.matrixWorld.getMaxScaleOnAxis() * (near.visible ? 5.3 : 4.5);
    far.visible = !near.visible;
  }

  let t = 0,
    last = 0,
    brightness = 1;
  function illuminate() {
    const flicker =
      kind === 'wreck' ? 0.17 + 0.85 * (0.5 + 0.5 * Math.sin(1.9 * t + 0.51 * Math.sin(13 * t))) ** 3 : 1;
    light.color.setScalar(brightness * flicker);
    if (field) field.opacity = brightness;
  }
  const power = {
    get value() {
      return brightness;
    },
    set value(level) {
      brightness = level;
      illuminate();
    },
  };
  function animate(elapsed, reducedMotion) {
    if (!Number.isFinite(elapsed)) return;
    if (!reducedMotion) t += Math.max(0, elapsed - last);
    last = elapsed;
    if (reducedMotion) return;
    // Drive both tiers from a single pose. No phase reset on a distance change.
    for (const part of moving) {
      switch (part.name) {
        case 'farm-ring':
          part.rotation.y = t * 0.093;
          break;
        case 'outer-wheel':
          part.rotation.z = t * 0.24;
          break;
        case 'inner-wheel':
          part.rotation.z = -t * 0.32;
          break;
        case 'debris':
          part.rotation.y = t * 0.052;
          part.position.y = 0.6 * Math.sin(t * 0.29);
          break;
        case 'fresnel':
          part.rotation.y = 0.42 + t * 0.87;
          break;
        case 'lantern':
          part.rotation.z = 0.094 * Math.sin(t * 0.638);
          break;
        case 'survey':
          part.rotation.y = 0.09 * t;
          break;
        case 'filaments':
          part.rotation.y = -t * 0.152;
          part.rotation.z = 0.35 * Math.sin(0.27 * t);
          break;
        case 'orbit':
          part.rotation.y = 0.28 * t;
          part.rotation.x = 0.41 * Math.sin(0.36 * t);
          break;
      }
    }
    if (kind === 'wreck') illuminate();
  }
  animate(0, false);
  return { group, animate, updateLod, power, materials };
}
