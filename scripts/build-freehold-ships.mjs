import { buildRiggedShips } from './build-rigged-ships.mjs';
import { poseJoint, FREEHOLD_JOINT_SLOTS } from '../src/game/freehold-motion.js';
import { small } from './ship_builders/freehold/sculpts/small.js';
import { large } from './ship_builders/freehold/sculpts/large.js';

const ships = {
  light: [small, 7.2],
  ace: [small, 7.6],
  cutter: [small, 10.1],
  heavy: [large, 16.9],
  frigate: [large, 30.6],
  freighter: [large, 78.5],
};

await buildRiggedShips({
  faction: 'freehold',
  title: 'Freehold Compact',
  poseJoint,
  slots: FREEHOLD_JOINT_SLOTS,
  ships,
});
