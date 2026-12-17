import { createShipRig } from './ship-rig.js';

// A fixed frame plus up to two independent listening heads or folding vanes.
export const HOLLOW_JOINT_SLOTS = 3;

export function poseJoint({ motion }, { rotation }, time) {
  const { axis, radians, period } = motion;
  rotation[axis] = radians * Math.sin(2 * Math.PI * time / period);
}

export function createRig(spec) {
  return createShipRig(spec, HOLLOW_JOINT_SLOTS, poseJoint);
}
