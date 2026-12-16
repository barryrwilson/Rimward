import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

// All LODs share one bind frame. Each displacement acts on vertices already in
// that frame. Parent motion is applied once, including to nested joints.
export function createShipRig(spec, slots, poseJoint) {
  if (!Array.isArray(spec) || spec.length >= slots) throw new Error('Invalid ship rig');
  const matrices = Array.from({ length: slots }, () => new Matrix4());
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
