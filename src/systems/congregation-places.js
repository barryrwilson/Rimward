import { createPlaceBuilder } from './rigged-places.js';
import { bakeCongregationSculpt } from './congregation-sculpts.js';
import { congregationPaintMap } from './congregation-paint.js';

export const buildCongregationPlace = createPlaceBuilder({
  faction: 'congregation',
  bake: bakeCongregationSculpt,
  paintMap: congregationPaintMap,
  emissive: 0x27253e,
  poseFor,
}, 0x73686f72);

function poseFor(kind, p) {
  switch (kind) {
    case 'station':
      return (phase) => { p.Procession.rotation.y = phase / 4; };
    case 'gate':
      return (phase) => {
        p.Prisms.rotation.z = -.5 * phase;
        p.Wake.rotation.z = phase;
      };
    case 'beacon':
      return (phase) => { p.Mirror.rotation.y = 2 * phase; };
    case 'anomaly':
      return (phase) => { p.Answer.rotation.z = -.5 * phase; };
    default:
      return () => {};
  }
}
