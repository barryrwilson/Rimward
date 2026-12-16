import { createPlaceBuilder } from './rigged-places.js';
import { bakeRedledgerSculpt } from './redledger-sculpts.js';
import { redledgerPaintMap } from './redledger-paint.js';

export const buildRedledgerPlace = createPlaceBuilder({
  faction: 'redledger',
  bake: bakeRedledgerSculpt,
  paintMap: redledgerPaintMap,
  // The outer vault swings beyond the standard six-unit monument radius.
  radii: { monument: 6.75 },
  emissive: 0x36231b,
  poseFor,
}, 0x7265646c);

const { sin, cos } = Math;
function poseFor(kind, p, joints) {
  switch (kind) {
    case 'station':
      return (f) => {
        // Override the station's default vertical spin. The upper and lower
        // jaws wait open for the incoming load, then close together.
        p.Refinery.rotation.set(f, 0, 0);
        const lift = 0.5 - 0.5 * cos(2 * f);
        const bite = 0.04 + 0.49 * lift ** 2;
        p.UpperJaw.rotation.z = bite;
        p.LowerJaw.rotation.z = -bite;
        p.FreightLift.position.y = -3.88 + 2.28 * lift;
      };
    case 'gate':
      return (f) => {
        p.Inspection.rotation.z = f;
        p.Counterseal.rotation.z = -f * 2;
        p.Sunspots.rotation.z = 0.5 * f;
      };
    case 'wreck':
      return (f) => {
        for (let i = 0; i < joints.length; i++) {
          const { name, phase, position } = joints[i];
          const shard = p[name];
          shard.position.set(
            position.x + 0.32 * sin(f + phase),
            position.y + 0.39 * cos(2 * f + phase),
            position.z + 0.29 * sin(2 * f - phase),
          );
          shard.rotation.set(f * (i % 3 - 1) + phase, f * (i % 2 ? -1 : 1), phase + 0.34 * cos(f + i));
        }
      };
    case 'beacon':
      return (f) => {
        p.Searchlight.rotation.y = 3 * f + 0.65;
        p.Receiver.rotation.y = -2 * f;
        p.Reflector.rotation.x = -0.4 + 0.38 * cos(3 * f);
      };
    case 'monument':
      return (f) => {
        // Suspend both ransom vaults from the beam. Equal counter-rotation
        // at each hanging pin keeps their decks level.
        const angle = 0.23 * sin(2 * f + 0.1);
        p.Balance.rotation.z = angle;
        p.Debt.rotation.z = p.Payment.rotation.z = -angle;
      };
    case 'anomaly':
      return (f) => {
        p.Rift.rotation.z = 2 * f;
        p.Fault.rotation.set(0.35 * cos(f), 0.45 * sin(2 * f), -f);
        p.Slag.rotation.set(-0.31 * sin(f), 0.35 * cos(2 * f), 2 * f);
        p.Heart.scale.setScalar(1 + 0.18 * sin(6 * f));
      };
  }
}
