import { buildRiggedShips } from './build-rigged-ships.mjs';
import { poseJoint, VERIDIAN_JOINT_SLOTS } from '../src/game/veridian-motion.js';
import { small } from './ship_builders/veridian/sculpts/small.js';
import { large } from './ship_builders/veridian/sculpts/large.js';

const ships = {
  light: [small],
  ace: [small],
  cutter: [small],
  heavy: [large],
  frigate: [large],
  freighter: [large],
};

await buildRiggedShips({
  faction: 'veridian',
  title: 'Veridian Combine',
  poseJoint,
  slots: VERIDIAN_JOINT_SLOTS,
  centerline: true,
  splitEngines: true,
  ships,
});
