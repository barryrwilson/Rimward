import { isLivingPlayerHull } from './bio.js';
import { LIVING_GAIT } from './living-gait.js';

/**
 * Pure Living Ship bio-vocalization profiles aligned with LIVING_GAIT and
 * lineage coloring ('beautiful' vs 'unknowables'). DOM-free.
 */

export const LIVING_VOICE_PROFILES = Object.freeze({
  light: Object.freeze({
    classKey: 'light',
    gait: LIVING_GAIT.light,
    style: 'dolphinWhistle',
    baseHz: 520,
    clickRate: 28,
    clickHz: 3400,
    glideRatios: Object.freeze([1, 1.32, 1.18, 1.56]),
    gap: Object.freeze([8, 14]),
    dur: Object.freeze([1.1, 2.0]),
    gain: 0.34,
  }),
  cutter: Object.freeze({
    classKey: 'cutter',
    gait: LIVING_GAIT.cutter,
    style: 'orcaSweep',
    baseHz: 360,
    clickRate: 18,
    clickHz: 2500,
    glideRatios: Object.freeze([1, 1.45, 0.88, 1.25]),
    gap: Object.freeze([9, 15]),
    dur: Object.freeze([1.5, 2.6]),
    gain: 0.36,
  }),
  ace: Object.freeze({
    classKey: 'ace',
    gait: LIVING_GAIT.ace,
    style: 'squidTrill',
    baseHz: 430,
    trillRate: 11,
    fmRatio: 2.5,
    glideRatios: Object.freeze([1, 1.5, 1.75, 1.125]),
    gap: Object.freeze([7, 13]),
    dur: Object.freeze([1.2, 2.3]),
    gain: 0.34,
  }),
  heavy: Object.freeze({
    classKey: 'heavy',
    gait: LIVING_GAIT.heavy,
    style: 'humpbackMoan',
    baseHz: 118,
    formantHz: 380,
    glideRatios: Object.freeze([1, 1.25, 0.85, 1.5]),
    gap: Object.freeze([12, 19]),
    dur: Object.freeze([2.8, 4.6]),
    gain: 0.42,
  }),
  freighter: Object.freeze({
    classKey: 'freighter',
    gait: LIVING_GAIT.freighter,
    style: 'blueWhaleAbyss',
    baseHz: 68,
    formantHz: 240,
    glideRatios: Object.freeze([1, 1.18, 0.82, 1.33]),
    gap: Object.freeze([15, 23]),
    dur: Object.freeze([3.8, 6.0]),
    gain: 0.46,
  }),
  frigate: Object.freeze({
    classKey: 'frigate',
    gait: LIVING_GAIT.frigate,
    style: 'abyssalChoir',
    baseHz: 164,
    formantHz: 520,
    chordRatios: Object.freeze([1, 1.25, 1.5, 1.875]),
    gap: Object.freeze([11, 18]),
    dur: Object.freeze([3.0, 5.2]),
    gain: 0.4,
  }),
});

export const LINEAGE_COLORING = Object.freeze({
  beautiful: Object.freeze({
    id: 'beautiful',
    pitchMult: 1.0,
    detuneCents: 6,
    fmRatioMult: 1.0,
    shimmerWet: 0.55,
    harmonicRatios: Object.freeze([1, 1.5, 2]),
  }),
  unknowables: Object.freeze({
    id: 'unknowables',
    pitchMult: 1.09,
    detuneCents: 18,
    fmRatioMult: 1.38,
    shimmerWet: 0.78,
    harmonicRatios: Object.freeze([1, 11 / 8, 17 / 10]),
  }),
});

export function resolveLivingVoiceProfile(ctx) {
  const rawClass = ctx?.player?.classKey;
  const classKey = typeof rawClass === 'string' && Object.hasOwn(LIVING_VOICE_PROFILES, rawClass)
    ? rawClass
    : 'light';
  const mood = typeof ctx?.bio?.mood === 'string' && ctx.bio.mood ? ctx.bio.mood : 'serene';
  const burner = !!(ctx?.ship?.burnerActive);

  if (!isLivingPlayerHull(ctx)) {
    return {
      living: false,
      classKey,
      lineage: 'built',
      gait: null,
      profile: null,
      coloring: null,
      burner,
      mood,
    };
  }

  const lineage = ctx?.player?.faction === 'unknowables' ? 'unknowables' : 'beautiful';
  return {
    living: true,
    classKey,
    lineage,
    gait: LIVING_GAIT[classKey],
    profile: LIVING_VOICE_PROFILES[classKey],
    coloring: LINEAGE_COLORING[lineage],
    burner,
    mood,
  };
}
