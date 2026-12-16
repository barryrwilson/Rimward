import { createShipRig } from './ship-rig.js';

// Static hull plus the ten leaves and two drive booms of Patent Zero.
export const VERIDIAN_JOINT_SLOTS = 13;

function smooth(u) {
  const x = Math.max(0, Math.min(1, u));
  return x * x * (3 - 2 * x);
}

// The sculpts and flight renderer share these 12 s and 24 s survey cycles.
// Positions below are local to the parent mechanism, before hull normalization.
export function poseJoint({ name }, { position, rotation }, t) {
  const a = ((t % 12) * Math.PI) / 6;
  const b = ((t % 24) * Math.PI) / 12;
  const side = name.endsWith('_L') ? -1 : 1;
  switch (name) {
    case 'Parallax_Scan':
      rotation.y = 0.218 * Math.sin(3 * a + 0.46);
      break;
    case 'Parallax_Vane_L':
    case 'Parallax_Vane_R':
      rotation.y = -side * (0.563 - 0.527 * Math.cos(2 * a - 0.8));
      break;
    case 'Patent_Drive_L':
    case 'Patent_Drive_R':
      rotation.y = side * (0.162 + 0.111 * Math.cos(2 * a + 0.45));
      break;
    case 'Custody_Inspector_L':
    case 'Custody_Inspector_R': {
      const air = 0.5 + 0.5 * Math.cos(a + (side < 0 ? 0.78 : 2.847));
      const slide = smooth((air - 0.041) / 0.539);
      const patrol = smooth((air - 0.525) / 0.475);
      position.set(
        side * (1.567 + 1.442 * slide + 0.551 * patrol),
        -0.062 + 0.762 * patrol,
        -1.076 - 1.778 * patrol,
      );
      rotation.set(0.124 * patrol, side * 0.258 * patrol, side * 0.121 * patrol);
      break;
    }
    case 'WestPiston':
    case 'WestCarriage':
    case 'WestScanner':
    case 'EastPiston':
    case 'EastCarriage':
    case 'EastScanner': {
      const s = name.startsWith('West') ? -1 : 1;
      const u = smooth(0.46 + 0.736 * Math.cos(3 * b - 0.973 * s + 0.61));
      if (name.endsWith('Piston')) position.y = 3.273 + 0.455 * u;
      else if (name.endsWith('Carriage')) position.y = 3.551 + 0.728 * u;
      else rotation.y = -s * (0.625 + 0.456 * Math.sin(4 * b - 0.805 * s)) * u;
      break;
    }
    case 'LaunchCatwalk':
    case 'SurveyLaunch':
    case 'ReturnCatwalk':
    case 'ReturnLaunch': {
      const s = name.startsWith('Return') ? 1 : -1;
      const u = 0.5 + 0.5 * Math.cos(b + (s > 0 ? Math.PI : 0) - 0.689);
      const slide = smooth((u - 0.05) / 0.57);
      position.x = s * (3.708 + 2.321 * slide);
      if (name.endsWith('Launch')) {
        const lift = smooth((u - 0.525) / 0.25);
        const fly = smooth((u - 0.664) / 0.336);
        position.x += s * (0.411 * lift + 1.294 * fly);
        position.y = -0.322 + 0.443 * lift + 0.636 * fly;
        position.z = -1.91 - 2.046 * fly;
        rotation.y = -s * 0.17 * lift;
      }
      break;
    }
    case 'PortForwardArray':
    case 'PortAftArray':
    case 'StarboardForwardArray':
    case 'StarboardAftArray': {
      const s = name.startsWith('Port') ? -1 : 1;
      rotation.x =
        0.42 + 0.75 * Math.sin(3 * b + 0.15 * s + (name.endsWith('AftArray') ? Math.PI * 0.75 : 0));
      break;
    }
    case 'RegistryAerial':
      rotation.y = 2 * b + 0.21;
      break;
    case 'CoarseRefiner':
      rotation.z = b * 2;
      break;
    case 'FineRefiner':
      rotation.z = -b * 3 + 0.176;
      break;
    case 'ExchangeFork1':
    case 'ExchangeFork2':
    case 'MiddleSlider1':
    case 'MiddleSlider2': {
      const s = name.endsWith('1') ? -1 : 1;
      const u = smooth(0.5 + 0.66 * Math.cos(2 * b + (s > 0 ? Math.PI : 0) - 0.906));
      position.x = s * (name.startsWith('Exchange') ? 8.092 + 5.616 * u : 2.873 * u);
      break;
    }
    default:
      if (name.startsWith('Patent_Leaf_')) position.y = 0.232 + 0.314 * (0.5 + 0.5 * Math.cos(3 * a));
      else if (name.startsWith('Custody_Shoe_')) position.z = -0.851 - 0.159 * (1 + Math.sin(2 * a));
      else throw new Error('Unknown Veridian joint ' + name);
  }
}

export function createRig(spec) {
  return createShipRig(spec, VERIDIAN_JOINT_SLOTS, poseJoint);
}
