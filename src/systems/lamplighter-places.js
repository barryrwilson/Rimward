import { createPlaceBuilder } from './rigged-places.js';
import { lamplighterPaintMap } from './lamplighter-paint.js';
import { bakeLamplighterSculpt } from './lamplighter-sculpts.js';

export const buildLamplighterPlace = createPlaceBuilder({
  faction: 'lamplighter',
  bake: bakeLamplighterSculpt,
  paintMap: lamplighterPaintMap,
  emissive: 0x3a3730,
  radii: { station: 34, gate: 64, wreck: 33, beacon: 32, monument: 29, anomaly: 31 },
  poseFor,
}, 0x5749434b);

function poseFor(kind, p) {
  switch (kind) {
    case 'station':
      return phase => {
        p.Drum.rotation.y = phase * .42;
        p.Hoist.position.y = -2 + 1.8 * Math.sin(phase);
      };
    case 'gate':
      return phase => {
        p.Shutters.rotation.z = phase * .34;
        p.Trolley.rotation.z = -phase * .68;
      };
    case 'wreck':
      return phase => {
        p.Spindle.rotation.x = phase * .31;
        p.Shards.rotation.z = phase * .21;
      };
    case 'beacon':
      return phase => { p.Lens.rotation.y = phase; };
    case 'monument':
      return phase => { p.Roll.rotation.y = phase * .18; };
    case 'anomaly':
      return phase => {
        p.Interval.rotation.z = phase * .5;
        p.Echo.rotation.z = -phase * .35;
      };
  }
}
