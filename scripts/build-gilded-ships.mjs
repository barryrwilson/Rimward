import { CLASS_RENDER_SCALE } from '../src/game/ship-scale.js';
import { buildRiggedShips } from './build-rigged-ships.mjs';
import { courier, duelist, acquisitor } from './ship_builders/gilded/sculpts/small.js';
import { hunter, escort, ark } from './ship_builders/gilded/sculpts/large.js';

// Preserve the original flight lengths. All glass, enamel and glow surfaces
// stay on the fixed frame, with a separate socket for each visible nozzle.
await buildRiggedShips({
  faction: 'gilded',
  title: 'Gilded Chain',
  slots: 1,
  splitEngines: true,
  ships: {
    light: [courier, 7.357],
    ace: [duelist, 7.516],
    cutter: [acquisitor, 10.483],
    heavy: [hunter, 16.192],
    frigate: [escort, 30.315],
    freighter: [ark, 46.713 / CLASS_RENDER_SCALE.freighter],
  },
});
