import { CLASS_RENDER_SCALE } from '../src/game/ship-scale.js';
import { buildRiggedShips } from './build-rigged-ships.mjs';
import { poseJoint, ASSEMBLY_JOINT_SLOTS } from '../src/game/assembly-motion.js';
import { daughterProbe, divergent, contact, defender, archive, foundry } from './ship_builders/assembly/sculpts/fleet.js';

await buildRiggedShips({
  faction: 'assembly',
  title: 'The Assembly',
  slots: ASSEMBLY_JOINT_SLOTS,
  poseJoint,
  splitEngines: true,
  ships: {
    light: [daughterProbe, 7.3],
    ace: [divergent, 7.5],
    cutter: [contact, 10.8],
    heavy: [defender, 16.6],
    frigate: [archive, 31.5],
    freighter: [foundry, 49.56 / CLASS_RENDER_SCALE.freighter],
  },
});
