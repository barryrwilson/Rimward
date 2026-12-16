import { createShipRig } from './ship-rig.js';

export const ASSEMBLY_JOINT_SLOTS = 3;

// The scan head sweeps a sector, then reverses. The stern transmitter
// rotates on a separate bearing around the fixed engine cluster.
export function poseJoint({ name }, { rotation }, t) {
  switch (name) {
    case 'Survey':
      rotation.z = 1.15 * Math.sin(t * .58);
      break;
    case 'Report':
      rotation.z = -.32 * t;
      break;
    default: throw new Error('Unknown Assembly joint ' + name);
  }
}

export function createRig(spec) {
  return createShipRig(spec, ASSEMBLY_JOINT_SLOTS, poseJoint);
}
