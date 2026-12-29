import * as THREE from 'three';
import { createRig as createFreeholdRig } from '../game/freehold-motion.js';
import { createRig as createVeridianRig } from '../game/veridian-motion.js';
import { createRig as createRedLedgerRig } from '../game/redledger-motion.js';
import { createRig as createAssemblyRig } from '../game/assembly-motion.js';
import { createRig as createGuildRig } from '../game/lamplighter-motion.js';
import { createRig as createIndependentRig } from '../game/independent-motion.js';
import { createRig as createHollowRig } from '../game/hollow-motion.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { freeholdPaintMap } from './freehold-paint.js';
import { veridianPaintMap, veridianOpticMap } from './veridian-paint.js';
import { redledgerPaintMap } from './redledger-paint.js';
import { ferrousPaintMap } from './ferrous-paint.js';
import { gildedPaintMap } from './gilded-paint.js';
import { congregationPaintMap } from './congregation-paint.js';
import { assemblyPaintMap } from './assembly-paint.js';
import { lamplighterPaintMap } from './lamplighter-paint.js';
import { independentPaintMap } from './independent-paint.js';

// Rigid fleets share packed finishes and drive sockets. Everything
// including the nozzles is bolted to slot zero, the identity transform.
function fixedFrame() {
  return { matrices: [new THREE.Matrix4()] };
}

const builders = {
  freehold: [createFreeholdRig, freeholdPaintMap],
  veridian: [createVeridianRig, veridianPaintMap],
  redledger: [createRedLedgerRig, redledgerPaintMap],
  ferrous: [fixedFrame, ferrousPaintMap],
  gilded: [fixedFrame, gildedPaintMap],
  congregation: [fixedFrame, congregationPaintMap],
  assembly: [createAssemblyRig, assemblyPaintMap],
  lamplighter: [createGuildRig, lamplighterPaintMap],
  independent: [createIndependentRig, independentPaintMap],
  hollow: [createHollowRig, () => null], // Ceramic finish baked into the vertex colors.
};
export function hasMechanicalRig(faction) {
  return Object.hasOwn(builders, faction);
}

// The importer keeps three batches per detail level. Each vertex carries a
// mechanical joint index, metalness, roughness and lamp intensity. An index
// of zero selects the fixed frame, including the painted names and numbers.
function rigShader(matrices, normalMatrices, optics) {
  return (shader) => {
    shader.uniforms.uShipJoints = { value: matrices };
    shader.uniforms.uShipNormals = { value: normalMatrices };
    shader.vertexShader = /* glsl */ `
attribute vec4 _rig;
uniform mat4 uShipJoints[${matrices.length}];
uniform mat3 uShipNormals[${matrices.length}];
varying vec3 vShipFinish;
` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
int joint = int(_rig.x * 255.0 + 0.5);
objectNormal = uShipNormals[joint] * objectNormal;
vShipFinish = _rig.yzw;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
transformed = (uShipJoints[joint] * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = 'varying vec3 vShipFinish;\n' + shader.fragmentShader
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vShipFinish.x;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vShipFinish.y;')
      .replace('#include <emissivemap_fragment>', optics
        ? 'totalEmissiveRadiance *= coating * (5.0 * vShipFinish.z);'
        : 'totalEmissiveRadiance = diffuseColor.rgb * (5.0 * vShipFinish.z);');
    // Veridian's opaque survey lenses share the glass batch with clear
    // canopies. Only the lenses have nonzero emission in this batch.
    if (optics) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
vec3 coating = vec3(1.0);
if (vShipFinish.z > 0.0) {
  #ifdef USE_MAP
    coating = texture2D(map, vMapUv).rgb;
  #endif
  diffuseColor = vec4(diffuseColor.rgb * coating, 1.0);
}`);
  };
}

// Each vertex follows exactly one joint. Cache its joint's rest box once per
// shared batch, then transform only the boxes when the shader pose changes.
const restBoxes = new WeakMap();
function jointBoxes(geometry) {
  if (restBoxes.has(geometry)) return restBoxes.get(geometry);
  const { position, _rig } = geometry.attributes;
  const boxes = [];
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const joint = Math.round(_rig.getX(i) * 255);
    const box = boxes[joint] ??= new THREE.Box3();
    box.expandByPoint(point.fromBufferAttribute(position, i));
  }
  restBoxes.set(geometry, boxes);
  return boxes;
}

const posed = new THREE.Box3();
const part = new THREE.Box3();
function updateBounds({ boxes, sphere }, matrices) {
  posed.makeEmpty();
  if (boxes[0]) posed.copy(boxes[0]);
  for (let i = 1; i < boxes.length; i++) {
    if (boxes[i]) posed.union(part.copy(boxes[i]).applyMatrix4(matrices[i]));
  }
  posed.getBoundingSphere(sphere);
}

// Only the surface maps are shared with the scenery. The livery and joint
// transforms belong to the individual ship and are reused by all its LODs.
let seed = 0x46524545;
export function createMechanicalShip(spec, faction, role) {
  const veridian = faction === 'veridian';
  const tinted = faction === 'independent' || faction === 'hollow';
  const [createRig, paintMap] = builders[faction];
  const rig = createRig(spec);
  const pirate = role === 'pirate';
  // The winch stretches its cable non-uniformly. Transform normals once
  // per animated joint on the CPU, rather than inverting per vertex.
  const normals = rig.matrices.map(matrix => new THREE.Matrix3().getNormalMatrix(matrix));
  const materials = {};
  function finish(slot, params, optics = false) {
    const m = new THREE.MeshPhysicalMaterial({
      name: `${slot}:${faction}:${role}`, vertexColors: true, ...params,
    });
    m.onBeforeCompile = rigShader(rig.matrices, normals, optics);
    m.customProgramCacheKey = () => `rimward-ship-rig-v2:${rig.matrices.length}:${optics}`;
    return m;
  }
  withoutGlobalRandom(() => {
    materials.hullVC = finish('RIMWARD_HULL', {
      map: paintMap(),
      color: pirate ? 0xbe8375 : 0xffffff,
    });
    materials.emissiveVC = finish('RIMWARD_EMISSIVE', {
      color: pirate ? 0xff835b : 0xffffff,
    });
    materials.glassVC = finish('RIMWARD_GLASS', {
      // The civilian canopies are dark, reflective pressure shields.
      // Showing the deck plates through them makes the cabins look empty.
      transparent: !tinted, opacity: tinted ? 1 : veridian ? 0.31 : 0.35,
      depthWrite: tinted, side: THREE.DoubleSide, forceSinglePass: true,
      clearcoat: veridian ? 1 : 0.95, clearcoatRoughness: veridian ? 0.075 : 0.08,
      ...(veridian && { map: veridianOpticMap(), emissive: 0x08674c }),
    }, veridian);
  }, ++seed);
  const batches = [];
  let last;
  let time = 0;
  return {
    rig, materials,
    bindBounds(mesh) {
      if (!rig.update) return;
      const boxes = jointBoxes(mesh.geometry);
      if (boxes.length <= 1) return;
      // Three prefers a mesh's own sphere for frustum culling. Keep the
      // shared geometry and the rest boxes used for gameplay untouched.
      mesh.boundingSphere = new THREE.Sphere();
      const batch = { boxes, sphere: mesh.boundingSphere };
      batches.push(batch);
      updateBounds(batch, rig.matrices); // A tier can stream in mid-animation.
    },
    update(elapsed, reducedMotion) {
      if (!rig.update || !Number.isFinite(elapsed)) return;
      if (!reducedMotion && elapsed > (last ?? 0)) {
        time += elapsed - (last ?? 0);
        rig.update(time);
        for (let i = 1; i <= spec.length; i++) normals[i].getNormalMatrix(rig.matrices[i]);
        for (const batch of batches) updateBounds(batch, rig.matrices);
      }
      last = elapsed;
    },
  };
}
