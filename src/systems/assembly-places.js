import { createPlaceBuilder } from './rigged-places.js';
import { bakeAssemblySculpt } from './assembly-sculpts.js';
import { assemblyPaintMap } from './assembly-paint.js';

export const buildAssemblyPlace = createPlaceBuilder({
  faction: 'assembly',
  bake: bakeAssemblySculpt,
  paintMap: assemblyPaintMap,
  emissive: 0x283434,
  poseFor,
}, 0x66696c65);

function poseFor(kind, p) {
  switch (kind) {
    case 'station':
      return phase => { p.Daughters.rotation.y = phase * .5; };
    case 'gate':
      return phase => {
        p.Register.rotation.z = -phase * .5;
        p.Scan.rotation.z = phase;
      };
    case 'wreck':
      return phase => { p.Spool.rotation.x = phase; };
    case 'beacon':
      return phase => { p.Dish.rotation.y = .9 * Math.sin(phase); };
    case 'monument':
      return phase => { p.Ancestor.rotation.y = phase / 3; };
    case 'anomaly':
      return phase => {
        p.Echo.rotation.z = phase;
        p.Copies.rotation.z = -.5 * phase;
      };
  }
}
