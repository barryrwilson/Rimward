import { CLASS_RENDER_SCALE } from '../src/game/ship-scale.js';
import { buildRiggedShips } from './build-rigged-ships.mjs';
import { picket, interceptor, launch } from './ship_builders/ferrous/sculpts/small.js';
import { bastion, escort, carrier } from './ship_builders/ferrous/sculpts/large.js';

// Retain the original in-flight lengths. The sculpts share a ten-unit
// drawing grid, with all the ironwork and drive sockets on the fixed frame.
await buildRiggedShips({
  faction: 'ferrous',
  title: 'Ferrous Hegemony',
  slots: 1,
  splitEngines: true,
  ships: {
    light: [picket, 6.8],
    ace: [interceptor, 7.8],
    cutter: [launch, 10.6],
    heavy: [bastion, 17.5],
    frigate: [escort, 32.6],
    freighter: [carrier, 46 / CLASS_RENDER_SCALE.freighter],
  },
});
