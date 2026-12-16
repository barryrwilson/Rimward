import * as THREE from 'three';
import { createRig, FREEHOLD_JOINT_SLOTS } from '../game/freehold-motion.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { freeholdPaintMap } from './freehold-paint.js';

// The importer keeps three batches per detail level. Each vertex carries a
// mechanical joint index, metalness, roughness and lamp intensity. An index
// of zero selects the fixed frame, including the painted names and numbers.
function rigShader(matrices, normalMatrices) {
  return (shader) => {
    shader.uniforms.uFreeholdJoints = { value: matrices };
    shader.uniforms.uFreeholdNormals = { value: normalMatrices };
    shader.vertexShader = /* glsl */ `
attribute vec4 _rig;
uniform mat4 uFreeholdJoints[${FREEHOLD_JOINT_SLOTS}];
uniform mat3 uFreeholdNormals[${FREEHOLD_JOINT_SLOTS}];
varying vec3 vFreeholdFinish;
` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
int joint = int(_rig.x * 255.0 + 0.5);
objectNormal = uFreeholdNormals[joint] * objectNormal;
vFreeholdFinish = _rig.yzw;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
transformed = (uFreeholdJoints[joint] * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = 'varying vec3 vFreeholdFinish;\n' + shader.fragmentShader
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFreeholdFinish.x;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFreeholdFinish.y;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `
totalEmissiveRadiance = diffuseColor.rgb * (5.0 * vFreeholdFinish.z);`);
  };
}

// Only the weathered enamel is shared with the scenery. The livery and joint
// transforms belong to the individual ship and are reused by all its LODs.
let seed = 0x46524545;
export function createFreeholdShip(spec, role) {
  const rig = createRig(spec);
  const pirate = role === 'pirate';
  // The winch stretches its cable non-uniformly. Transform normals once
  // per animated joint on the CPU, rather than inverting per vertex.
  const normals = rig.matrices.map(matrix => new THREE.Matrix3().getNormalMatrix(matrix));
  const compile = rigShader(rig.matrices, normals);
  const materials = {};
  function finish(slot, params) {
    const m = new THREE.MeshPhysicalMaterial({
      name: `${slot}:freehold:${role}`, vertexColors: true, ...params,
    });
    m.onBeforeCompile = compile;
    m.customProgramCacheKey = () => 'rimward-freehold-rig-v1';
    return m;
  }
  withoutGlobalRandom(() => {
    materials.hullVC = finish('RIMWARD_HULL', {
      map: freeholdPaintMap(),
      color: pirate ? 0xbe8375 : 0xffffff,
    });
    materials.emissiveVC = finish('RIMWARD_EMISSIVE', {
      color: pirate ? 0xff835b : 0xffffff,
    });
    materials.glassVC = finish('RIMWARD_GLASS', {
      transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      clearcoat: 0.95, clearcoatRoughness: 0.08,
    });
  }, ++seed);
  let last;
  let time = 0;
  return {
    rig, materials,
    update(elapsed, reducedMotion) {
      if (!Number.isFinite(elapsed)) return;
      if (!reducedMotion && elapsed > (last ?? 0)) {
        time += elapsed - (last ?? 0);
        rig.update(time);
        for (let i = 1; i <= spec.length; i++) normals[i].getNormalMatrix(rig.matrices[i]);
      }
      last = elapsed;
    },
  };
}
