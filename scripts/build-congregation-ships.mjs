import { CLASS_RENDER_SCALE } from '../src/game/ship-scale.js';
import { buildRiggedShips } from './build-rigged-ships.mjs';
import { courier, pathfinder, launch, wardship, escort, basilica } from './ship_builders/congregation/sculpts/fleet.js';

// Keep the previous six flight lengths. Each drive has its own socket,
// including the outer six bells around the basilica's central drive.
await buildRiggedShips({
  faction: 'congregation',
  title: 'Congregation of the Further Shore',
  slots: 1,
  splitEngines: true,
  ships: {
    light: [courier, 7.878],
    ace: [pathfinder, 8.106],
    cutter: [launch, 11.178],
    heavy: [wardship, 18.452],
    frigate: [escort, 31.285],
    freighter: [basilica, 50.260 / CLASS_RENDER_SCALE.freighter],
  },
});
