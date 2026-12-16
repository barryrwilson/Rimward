import { createShipRig } from './ship-rig.js';

export const LEDGER_JOINT_SLOTS = 8;

// Staged moves with a dwell at each end of travel. A full cycle always
// returns to the same bind pose, including the suspended freight carriage.
function stroke(t, offset = 0) {
  const u = Math.min(1, Math.max(0, 0.5 - 0.72 * Math.cos(t + offset)));
  return u * u * (3 - 2 * u);
}

export function poseJoint({ name }, { position, rotation }, elapsed) {
  const t = (elapsed % 12) * Math.PI / 6;
  const side = name.endsWith('_L') ? -1 : 1;
  switch (name) {
    case 'Receiver':
      rotation.y = 1.42 * Math.sin(2 * t + 0.28);
      rotation.x = 0.27 + 0.17 * Math.cos(4 * t);
      break;
    case 'Lockbox':
      position.x = -0.39 * stroke(t, 0.7);
      break;
    case 'Spur':
      position.z = -0.86 * stroke(2 * t, 0.9);
      break;
    case 'Drive_L':
    case 'Drive_R':
      rotation.x = 0.12 * Math.sin(2 * t + side * 0.48);
      rotation.y = side * (0.15 + 0.1 * Math.cos(2 * t));
      break;
    case 'Jaw_L':
    case 'Jaw_R':
      rotation.y = -side * (0.34 * stroke(2 * t, 1.2) - 0.08);
      break;
    case 'Lock':
      position.z = -1.04 * stroke(2 * t, 0.14);
      rotation.z = 0.52 * stroke(2 * t, -0.6);
      break;
    case 'Upper_L':
    case 'Upper_R':
    case 'Lower_L':
    case 'Lower_R': {
      const top = name.startsWith('Upper');
      const spread = stroke(2 * t, top ? 1.1 : 0.45);
      rotation.x = (top ? 1 : -1) * (spread * 0.33 - 0.085);
      rotation.y = -side * spread * 0.18;
      break;
    }
    case 'Ram':
      position.z = -0.73 * stroke(2 * t, -0.4);
      break;
    case 'Dock':
      position.x = -0.66 * stroke(t, 0.75);
      break;
    case 'Tender':
      position.x = -0.9 * stroke(t);
      position.z = -1.44 * stroke(t, -0.92);
      rotation.y = 0.19 * stroke(t, -0.92);
      break;
    case 'Director':
      rotation.y = 2 * t;
      break;
    case 'Fork_L':
    case 'Fork_R':
      rotation.y = -side * 0.2 * stroke(t, 0.4);
      break;
    case 'Crane':
      position.z = 1.58 * stroke(t);
      break;
    case 'Hoist':
      position.y = -0.4 * stroke(2 * t, -Math.PI);
      break;
    case 'Vault':
      rotation.z = Math.PI * 0.5 * stroke(t, 2.1);
      break;
    case 'Count_L':
    case 'Count_R':
      position.x = side * 0.37 * stroke(t, side * 1.38);
      break;
    default: throw new Error('Unknown Red Ledger joint ' + name);
  }
}

export function createRig(spec) {
  return createShipRig(spec, LEDGER_JOINT_SLOTS, poseJoint);
}
