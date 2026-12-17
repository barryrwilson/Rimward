import { createShipRig } from './ship-rig.js';

// The busiest ship is the tug with two independent shoulders and a drum.
export const INDEPENDENT_JOINT_SLOTS = 4;

export function poseJoint({ name }, { rotation }, t) {
  switch (name) {
    case 'Survey dish':
      rotation.x = .23 * Math.sin(t * .51);
      break;
    case 'Port impeller':
    case 'Starboard impeller':
      rotation.z = (name === 'Port impeller' ? 1 : -1) * t * 1.2;
      break;
    case 'Port jaw':
    case 'Starboard jaw':
      // Open away from the fairlead. The travel stops inside the fenders.
      rotation.y = (name === 'Port jaw' ? 1 : -1) * .057 * (1 - Math.cos(t * .69));
      break;
    case 'Tow drum':
      rotation.x = -.47 * t;
      break;
    case 'Port shutter':
    case 'Starboard shutter':
      rotation.z = (name === 'Port shutter' ? -1 : 1) * .23 * (1 - Math.cos(t * .8));
      break;
    case 'Scanner':
      rotation.y = .58 * t;
      break;
    case 'Crane':
      rotation.y = .115 * Math.sin(.38 * t);
      break;
    default: throw new Error('Unknown Independent mechanism ' + name);
  }
}

export function createRig(spec) {
  return createShipRig(spec, INDEPENDENT_JOINT_SLOTS, poseJoint);
}
