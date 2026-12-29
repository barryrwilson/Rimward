import { createPlaceBuilder } from './rigged-places.js';
import { bakeGildedSculpt } from './gilded-sculpts.js';
import { gildedPaintMap } from './gilded-paint.js';

export const buildGildedPlace = createPlaceBuilder({
  faction: 'gilded',
  bake: bakeGildedSculpt,
  paintMap: gildedPaintMap,
  emissive: 0x172230,
  poseFor,
}, 0x67696c64);

function poseFor(kind, p) {
  switch (kind) {
    case 'station':
      return (phase) => { p.Rotunda.rotation.y = phase / 3; };
    case 'gate':
      // The circular race indexes at each seal. Only the outer case is oval.
      return (phase) => {
        p.Prism.rotation.z = phase - Math.sin(8 * phase) / 8;
        p.Veil.rotation.z = -phase;
      };
    case 'beacon':
      return (phase) => { p.Lantern.rotation.y = 2 * phase; };
    case 'anomaly':
      return (phase) => { p.Transit.rotation.z = -phase; };
    default:
      return () => {};
  }
}
