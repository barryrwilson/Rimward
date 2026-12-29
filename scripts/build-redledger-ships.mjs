import { CLASS_RENDER_SCALE } from '../src/game/ship-scale.js';
import { buildRiggedShips } from './build-rigged-ships.mjs';
import { poseJoint, LEDGER_JOINT_SLOTS } from '../src/game/redledger-motion.js';
import { runner, collector, talon } from './ship_builders/redledger/sculpts/small.js';
import { raider, flagship, barge } from './ship_builders/redledger/sculpts/large.js';

// Keep the original fleet lengths. The sculpts use a ten-unit drawing grid
// with their prows at -Z and independently measured engine sockets at +Z.
await buildRiggedShips({
  faction: 'redledger',
  title: 'Red Ledger',
  poseJoint,
  slots: LEDGER_JOINT_SLOTS,
  centerline: true,
  splitEngines: true,
  ships: {
    light: [runner, 7.4],
    ace: [collector, 7.7],
    cutter: [talon, 12.6],
    heavy: [raider, 17.5],
    frigate: [flagship, 35.2],
    freighter: [barge, 50.5 / CLASS_RENDER_SCALE.freighter],
  },
});
