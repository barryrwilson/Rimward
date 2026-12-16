import { createShipRig } from './ship-rig.js';

export const GUILD_JOINT_SLOTS = 4;

// The jaws move together on their shoulder bearings. They never close on
// the service collar. A cable drum turns more slowly on the transverse axle.
export function poseJoint({ name }, { rotation }, t) {
  switch (name) {
    case 'Port':
    case 'Starboard':
      rotation.y = (name === 'Port' ? 1 : -1) * .092 * (1 - Math.cos(t * .78));
      break;
    case 'Drum':
      rotation.x = -.57 * t;
      break;
    default: throw new Error('Unknown Guild mechanism ' + name);
  }
}

export function createRig(spec) {
  return createShipRig(spec, GUILD_JOINT_SLOTS, poseJoint);
}
