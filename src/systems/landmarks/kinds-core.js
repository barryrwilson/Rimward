import { buildLamplighterPlace } from '../lamplighter-places.js';
import { buildGildedPlace } from '../gilded-places.js';
import { buildFerrousPlace } from '../ferrous-places.js';
import { buildRedledgerPlace } from '../redledger-places.js';
import { buildVeridianPlace } from '../veridian-places.js';
import { buildFreeholdPlace } from '../freehold-places.js';
import { animatedLandmark } from './kit.js';

// Each industrial landmark has a near and far rig. animatedLandmark owns
// survey tagging, session resources, visited dimming and reduced motion.

export const CORE_FACTIONS = Object.freeze([
  'freehold',
  'veridian',
  'ferrous',
  'redledger',
  'gilded',
  'lamplighter',
]);

// ===========================================================================
// Own-key Dispatch Table (6 Core & Industrial Factions x 4 Landmark Kinds)
// ===========================================================================

const BUILDERS = {
  freehold: {
    wreck: animatedLandmark('wreck', buildFreeholdPlace, 1, [-.45, .24, 1]),
    beacon: animatedLandmark('beacon', buildFreeholdPlace, 1.22, [-.45, .24, 1]),
    monument: animatedLandmark('monument', buildFreeholdPlace, 1.4, [-.45, .24, 1]),
    anomaly: animatedLandmark('anomaly', buildFreeholdPlace, 1.18, [-.45, .92, 1]),
  },
  veridian: {
    wreck: animatedLandmark('wreck', buildVeridianPlace, 2.9, [.55, .3, -1]),
    beacon: animatedLandmark('beacon', buildVeridianPlace, 3.8, [.47, .22, -1]),
    monument: animatedLandmark('monument', buildVeridianPlace, 4.2, [.48, .26, .87]),
    anomaly: animatedLandmark('anomaly', buildVeridianPlace, 3.25, [.45, .92, -1]),
  },
  ferrous: {
    wreck: animatedLandmark('wreck', buildFerrousPlace, 3.1, [-.81, .54, 1]),
    beacon: animatedLandmark('beacon', buildFerrousPlace, 3.8, [.55, .27, 1]),
    monument: animatedLandmark('monument', buildFerrousPlace, 4.2, [.36, .24, 1]),
    anomaly: animatedLandmark('anomaly', buildFerrousPlace, 3.8, [.42, .45, 1]),
  },
  redledger: {
    wreck: animatedLandmark('wreck', buildRedledgerPlace, 3.1, [.58, .45, 1]),
    beacon: animatedLandmark('beacon', buildRedledgerPlace, 3.8, [.45, .24, 1]),
    monument: animatedLandmark('monument', buildRedledgerPlace, 4.2, [.47, .27, 1]),
    anomaly: animatedLandmark('anomaly', buildRedledgerPlace, 3.8, [.46, .24, 1]),
  },
  gilded: {
    wreck: animatedLandmark('wreck', buildGildedPlace, 3.1, [-.93, .6, .94]),
    beacon: animatedLandmark('beacon', buildGildedPlace, 3.8, [-.54, .19, 1]),
    monument: animatedLandmark('monument', buildGildedPlace, 4.2, [.12, .16, 1]),
    anomaly: animatedLandmark('anomaly', buildGildedPlace, 3.8, [.39, .29, 1]),
  },
  lamplighter: {
    wreck: animatedLandmark('wreck', buildLamplighterPlace, 1, [.69, .37, 1]),
    beacon: animatedLandmark('beacon', buildLamplighterPlace, 1, [.48, .22, 1]),
    monument: animatedLandmark('monument', buildLamplighterPlace, 1, [.38, .24, 1]),
    anomaly: animatedLandmark('anomaly', buildLamplighterPlace, 1, [.33, .25, 1]),
  },
};

/**
 * Build a faction-tailored procedural landmark for one of the 6 Core &
 * Industrial factions. Returns null for unsupported faction or kind.
 */
export function buildCoreFactionLandmark(faction, kind, def, h) {
  if (!Object.hasOwn(BUILDERS, faction)) return null;
  const table = BUILDERS[faction];
  if (!Object.hasOwn(table, kind)) return null;
  return table[kind](def, h);
}
