import { CLASS_RENDER_SCALE } from '../src/game/ship-scale.js';
import { buildRiggedShips } from './build-rigged-ships.mjs';
import { poseJoint, GUILD_JOINT_SLOTS } from '../src/game/lamplighter-motion.js';
import { skiff, runner, tender, tug, depot, yard } from './ship_builders/lamplighter/sculpts/fleet.js';

await buildRiggedShips({
  faction: 'lamplighter',
  title: 'Lamplighter Guild',
  slots: GUILD_JOINT_SLOTS,
  poseJoint,
  splitEngines: true,
  // Preserve the six original in-flight lengths, including freighter scaling.
  ships: {
    light: [skiff, 8.112],
    ace: [runner, 7.662],
    cutter: [tender, 11.348],
    heavy: [tug, 17.084],
    frigate: [depot, 33.035],
    freighter: [yard, 49.132 / CLASS_RENDER_SCALE.freighter],
  },
});
