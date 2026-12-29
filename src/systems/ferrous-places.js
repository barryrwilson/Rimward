import { createPlaceBuilder } from './rigged-places.js';
import { bakeFerrousSculpt } from './ferrous-sculpts.js';
import { ferrousPaintMap } from './ferrous-paint.js';

export const buildFerrousPlace = createPlaceBuilder({
  faction: 'ferrous',
  bake: bakeFerrousSculpt,
  paintMap: ferrousPaintMap,
  emissive: 0x202634,
  poseFor,
}, 0x66657272);

function poseFor(kind, p) {
  switch (kind) {
    case 'station':
      return (phase) => { p.Watch.rotation.y = 2 * phase; };
    case 'gate':
      return (phase) => {
        // Each detent slows the twelve sectors as they line up with a bastion.
        p.Governor.rotation.z = phase - Math.sin(phase * 12) / 12;
        p.Wake.rotation.z = -phase;
      };
    case 'beacon':
      return (phase) => { p.Sweep.rotation.y = phase * 3; };
    case 'anomaly':
      return (phase) => { p.Arc.rotation.y = -phase; };
    default:
      return () => {};
  }
}
