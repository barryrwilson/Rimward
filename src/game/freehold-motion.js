import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

// One slot for the static mesh, then up to six independently moving frames.
// The names describe the physical joint. Port and starboard use opposite signs.
export const FREEHOLD_JOINT_SLOTS = 7;

export function poseJoint({ name, phase }, { position, rotation, scale }, t) {
  const s = name.endsWith('1') ? -1 : 1;
  switch (name) {
    case 'Aerial1':
      rotation.y = t * phase;
      break;
    case 'WatchDome1':
    case 'WatchDome2':
    case 'WatchDome3':
      rotation.y = 0.95 * Math.sin(0.64 * t + phase);
      break;
    case 'LaunchSled1':
    case 'LaunchSled2':
      position.z = 7.51 + s * 2.44 * Math.sin(0.39 * t);
      break;
    case 'HabitatWheel1':
      rotation.z = 0.102 * t + 0.08;
      break;
    case 'DrivePivot1':
    case 'DrivePivot2':
      rotation.x = 0.13 * Math.sin(1.48 * t + 0.49 * s);
      rotation.y = 0.11 * Math.cos(1.48 * t + 0.45);
      break;
    case 'Flap1':
    case 'Flap2':
      rotation.z = s * (0.57 + 0.255 * Math.sin(1.48 * t));
      break;
    case 'Lamp1':
    case 'Lamp2':
      rotation.y = 0.63 * Math.sin(1.25 * t + s * 0.312) - s * 0.207;
      break;
    case 'Crane1':
      rotation.y = 1.19 + 0.409 * Math.sin(0.65 * t);
      break;
    case 'Cable1':
    case 'Hook1': {
      const payout = 1.243 + 0.625 * Math.sin(1.3 * t + 0.414);
      if (name === 'Cable1') scale.y = payout;
      else position.y = 1.377 - payout;
      break;
    }
    default:
      throw new Error('Unknown Freehold joint ' + name);
  }
}

// All LODs share one bind frame. Each displacement acts on vertices already in
// that frame. Parent motion is applied once, including to the crane's children.
export function createRig(spec) {
  if (!Array.isArray(spec) || spec.length >= FREEHOLD_JOINT_SLOTS) throw new Error('Invalid Freehold rig');
  const matrices = Array.from({ length: FREEHOLD_JOINT_SLOTS }, () => new Matrix4());
  const joints = spec.map((joint, i) => {
    const base = new Matrix4().fromArray(joint.base);
    const frame = {
      position: new Vector3().fromArray(joint.position),
      rotation: new Euler(),
      scale: new Vector3(1, 1, 1),
    };
    const q = new Quaternion();
    function local(t) {
      poseJoint(joint, frame, t);
      return matrices[i + 1].compose(frame.position, q.setFromEuler(frame.rotation), frame.scale);
    }
    const bindInverse = local(0).clone().premultiply(base).invert();
    return (t) => local(t).premultiply(base).multiply(bindInverse).premultiply(matrices[joint.parent]);
  });
  function update(t) {
    for (let i = 0; i < joints.length; i++) joints[i](t);
  }
  update(0);
  return { matrices, update };
}
