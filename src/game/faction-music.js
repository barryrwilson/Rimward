import { BANDS, SYSTEMS, U } from './state.js';

/**
 * Pure faction music themes, composed chord progressions, curated melodic motifs,
 * and adaptive combat tension state tracker.
 * DOM-free, zero-network, and zero-per-frame allocations.
 */

const PAD_BAND_SCALES = Object.freeze([1.0, 0.92, 0.82, 0.72, 0.62]);
const ENCOUNTER_BUBBLE_SQ = U.ENCOUNTER_BUBBLE * U.ENCOUNTER_BUBBLE;

function freezeMotifs(list) {
  return Object.freeze(list.map((m) => Object.freeze(m.map((n) => Object.freeze(n)))));
}

function freezeChords(list) {
  return Object.freeze(list.map((c) => Object.freeze(c)));
}

function makeTheme(id, label, rootHz, style, scale, opts) {
  const { bpm, chordBeats = 8, chords, motifs, pad, phrase, combat } = opts;
  return Object.freeze({
    id,
    label,
    rootHz,
    style,
    bpm,
    chordBeats,
    scale: Object.freeze(scale),
    chords: freezeChords(chords),
    motifs: freezeMotifs(motifs),
    pad: Object.freeze(pad),
    phrase: Object.freeze({ style, ...phrase }),
    combat: Object.freeze({
      rootHz,
      bpm: combat.bpm,
      intervals: Object.freeze(combat.intervals),
      pattern: Object.freeze(combat.pattern),
      chords: Object.freeze(combat.chords),
      timbre: combat.timbre,
    }),
  });
}

export const FACTION_THEMES = Object.freeze({
  // Freehold Compact (D Lydian / Maj9, 74 BPM) — warm frontier horns & acoustic plucks
  freehold: makeTheme(
    'freehold',
    'Frontier Brass & Open Fifths',
    73.42,
    'brassFifth',
    [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2],
    {
      bpm: 74,
      chordBeats: 8,
      // Dadd9 -> Aadd9/C# -> Bm7 -> Gmaj9
      chords: [
        [1, 2, 3, 9 / 2],
        [15 / 8, 3 / 2, 9 / 4, 27 / 8],
        [5 / 3, 2, 5 / 2, 3],
        [4 / 3, 5 / 3, 2, 9 / 4],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 1.8, vel: 0.85, voice: 'horn' },
          { r: 3 / 2, beat: 2, dur: 2.2, vel: 0.92, voice: 'horn' },
          { r: 5 / 4, beat: 4.5, dur: 1.4, vel: 0.78, voice: 'pluck' },
          { r: 9 / 8, beat: 6, dur: 2.0, vel: 0.88, voice: 'horn' },
        ],
        [
          { r: 3 / 2, beat: 0, dur: 0.9, vel: 0.72, voice: 'pluck' },
          { r: 5 / 3, beat: 1, dur: 0.9, vel: 0.78, voice: 'pluck' },
          { r: 2, beat: 2, dur: 2.0, vel: 0.9, voice: 'horn' },
          { r: 3 / 2, beat: 4.5, dur: 1.2, vel: 0.74, voice: 'pluck' },
          { r: 5 / 4, beat: 5.75, dur: 2.25, vel: 0.84, voice: 'pluck' },
        ],
        [
          { r: 9 / 8, beat: 0, dur: 1.5, vel: 0.76, voice: 'pluck' },
          { r: 5 / 4, beat: 1.5, dur: 1.5, vel: 0.82, voice: 'pluck' },
          { r: 3 / 2, beat: 3, dur: 2.5, vel: 0.95, voice: 'horn' },
          { r: 1, beat: 6, dur: 2.0, vel: 0.8, voice: 'horn' },
        ],
      ],
      pad: {
        oscAType: 'sawtooth',
        oscBType: 'triangle',
        oscCType: 'sine',
        ratioB: 2,
        ratioC: 3,
        detuneB: 5,
        detuneC: -5,
        lpfHz: 620,
        lpfQ: 0.8,
        lfoRate: 0.11,
        lfoDepth: 120,
        gain: 0.36,
        wet: true,
      },
      phrase: {
        gapMin: 2.2,
        gapMax: 3.8,
        notesMin: 3,
        notesMax: 5,
        durMin: 0.9,
        durMax: 2.0,
        stepGap: 0.7,
        gain: 0.48,
        lpfHz: 1600,
        wave: 'sawtooth',
        detune: 5,
        wet: true,
        octaveMult: 3,
        fmRatio: 2.0,
      },
      combat: {
        bpm: 118,
        intervals: [1, 6 / 5, 4 / 3, 3 / 2, 9 / 5],
        pattern: [0, 0, 2, 0, 3, 2, 1, 0],
        chords: [1, 6 / 5, 4 / 3, 3 / 2],
        timbre: 'brass',
      },
    },
  ),

  // Red Ledger (E Phrygian, 86 BPM) — outlaw baritone plucks & brooding brass
  redledger: makeTheme(
    'redledger',
    'Lawless Phrygian Low Pulse',
    82.41,
    'tenseLowPulse',
    [1, 16 / 15, 6 / 5, 4 / 3, 3 / 2, 8 / 5],
    {
      bpm: 86,
      chordBeats: 8,
      // Em -> Fmaj7/E -> Dm9 -> B7sus4
      chords: [
        [1, 3 / 2, 2, 12 / 5],
        [1, 8 / 5, 2, 16 / 5],
        [8 / 9, 4 / 3, 2, 8 / 3],
        [3 / 4, 3 / 2, 2, 11 / 4],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 1.0, vel: 0.85, voice: 'pluck' },
          { r: 6 / 5, beat: 1, dur: 0.8, vel: 0.78, voice: 'pluck' },
          { r: 16 / 15, beat: 2, dur: 1.8, vel: 0.92, voice: 'pluck' },
          { r: 1, beat: 4, dur: 2.6, vel: 0.88, voice: 'horn' },
        ],
        [
          { r: 3 / 2, beat: 0, dur: 1.2, vel: 0.8, voice: 'pluck' },
          { r: 8 / 5, beat: 1.5, dur: 0.8, vel: 0.86, voice: 'pluck' },
          { r: 3 / 2, beat: 2.5, dur: 1.0, vel: 0.76, voice: 'pluck' },
          { r: 6 / 5, beat: 3.75, dur: 1.2, vel: 0.74, voice: 'pluck' },
          { r: 16 / 15, beat: 5, dur: 2.4, vel: 0.9, voice: 'horn' },
        ],
        [
          { r: 4 / 3, beat: 0, dur: 1.4, vel: 0.78, voice: 'pluck' },
          { r: 6 / 5, beat: 1.5, dur: 1.0, vel: 0.75, voice: 'pluck' },
          { r: 16 / 15, beat: 2.75, dur: 1.2, vel: 0.82, voice: 'pluck' },
          { r: 3 / 2, beat: 4.5, dur: 2.5, vel: 0.92, voice: 'horn' },
        ],
      ],
      pad: {
        oscAType: 'sawtooth',
        oscBType: 'triangle',
        oscCType: 'sine',
        ratioB: 1.5,
        ratioC: 2,
        detuneB: -6,
        detuneC: 6,
        lpfHz: 520,
        lpfQ: 1.1,
        lfoRate: 0.14,
        lfoDepth: 110,
        gain: 0.34,
        wet: true,
      },
      phrase: {
        gapMin: 2.3,
        gapMax: 4.0,
        notesMin: 3,
        notesMax: 5,
        durMin: 0.45,
        durMax: 1.4,
        stepGap: 0.45,
        gain: 0.46,
        lpfHz: 1450,
        wave: 'sawtooth',
        detune: 6,
        wet: true,
        octaveMult: 3,
        fmRatio: 2.0,
      },
      combat: {
        bpm: 132,
        intervals: [1, 16 / 15, 6 / 5, 3 / 2, 8 / 5],
        pattern: [0, 1, 0, 3, 0, 1, 4, 2],
        chords: [1, 16 / 15, 8 / 5, 3 / 2],
        timbre: 'saw',
      },
    },
  ),

  // Veridian Combine (A Dorian, 92 BPM) — sleek stereo synth arpeggios & FM shimmer
  veridian: makeTheme(
    'veridian',
    'Corporate Precision Synth Arpeggios',
    110.0,
    'sleekArp',
    [1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 5 / 3, 9 / 5],
    {
      bpm: 92,
      chordBeats: 8,
      // Am9 -> Fmaj7#11 -> Dm9 -> Em11
      chords: [
        [1, 3 / 2, 12 / 5, 9 / 4],
        [4 / 5, 8 / 5, 2, 11 / 4],
        [4 / 3, 2, 8 / 3, 3],
        [3 / 2, 9 / 4, 3, 4],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 0.65, vel: 0.8, voice: 'pulse' },
          { r: 3 / 2, beat: 0.5, dur: 0.65, vel: 0.72, voice: 'pulse' },
          { r: 9 / 5, beat: 1, dur: 0.65, vel: 0.85, voice: 'pulse' },
          { r: 2, beat: 1.5, dur: 0.65, vel: 0.9, voice: 'pulse' },
          { r: 9 / 4, beat: 2, dur: 1.5, vel: 0.82, voice: 'bell' },
          { r: 3 / 2, beat: 3.5, dur: 1.8, vel: 0.76, voice: 'pulse' },
        ],
        [
          { r: 2, beat: 0, dur: 0.55, vel: 0.82, voice: 'pulse' },
          { r: 5 / 3, beat: 0.5, dur: 0.55, vel: 0.76, voice: 'pulse' },
          { r: 3 / 2, beat: 1, dur: 0.55, vel: 0.84, voice: 'pulse' },
          { r: 4 / 3, beat: 1.5, dur: 0.55, vel: 0.74, voice: 'pulse' },
          { r: 6 / 5, beat: 2, dur: 1.6, vel: 0.88, voice: 'bell' },
          { r: 9 / 8, beat: 4, dur: 1.6, vel: 0.72, voice: 'pulse' },
        ],
        [
          { r: 1, beat: 0, dur: 0.8, vel: 0.75, voice: 'pulse' },
          { r: 6 / 5, beat: 0.75, dur: 0.8, vel: 0.8, voice: 'pulse' },
          { r: 3 / 2, beat: 1.5, dur: 0.8, vel: 0.88, voice: 'pulse' },
          { r: 9 / 4, beat: 2.25, dur: 2.0, vel: 0.9, voice: 'bell' },
          { r: 2, beat: 4.5, dur: 1.4, vel: 0.78, voice: 'bell' },
        ],
      ],
      pad: {
        oscAType: 'triangle',
        oscBType: 'sine',
        oscCType: 'triangle',
        ratioB: 2,
        ratioC: 3,
        detuneB: 4,
        detuneC: -4,
        lpfHz: 760,
        lpfQ: 0.9,
        lfoRate: 0.15,
        lfoDepth: 140,
        gain: 0.32,
        wet: true,
      },
      phrase: {
        gapMin: 2.2,
        gapMax: 3.7,
        notesMin: 4,
        notesMax: 6,
        durMin: 0.25,
        durMax: 0.75,
        stepGap: 0.24,
        gain: 0.44,
        lpfHz: 2200,
        wave: 'triangle',
        detune: 4,
        wet: true,
        octaveMult: 2,
        fmRatio: 2.0,
      },
      combat: {
        bpm: 126,
        intervals: [1, 6 / 5, 4 / 3, 3 / 2, 9 / 5],
        pattern: [0, 2, 3, 2, 0, 4, 3, 1],
        chords: [1, 4 / 5, 4 / 3, 3 / 2],
        timbre: 'pulse',
      },
    },
  ),

  // Hollow Reach (C# Aeolian open 5th/9th, 58 BPM) — cavernous dark space & lonely glass bells
  hollow: makeTheme(
    'hollow',
    'Deep-Rim Dusk Hollow',
    69.3,
    'sparseHollow',
    [1, 9 / 8, 6 / 5, 3 / 2, 8 / 5, 2],
    {
      bpm: 58,
      chordBeats: 8,
      // C#m9 -> Aadd9 -> G#m7 -> F#m9
      chords: [
        [1, 3 / 2, 9 / 4, 12 / 5],
        [4 / 5, 8 / 5, 2, 9 / 4],
        [3 / 4, 3 / 2, 9 / 4, 11 / 4],
        [4 / 3, 2, 8 / 3, 3],
      ],
      motifs: [
        [
          { r: 3 / 2, beat: 0, dur: 2.6, vel: 0.85, voice: 'bell' },
          { r: 9 / 8, beat: 3, dur: 3.0, vel: 0.72, voice: 'bell' },
          { r: 1, beat: 6.2, dur: 2.4, vel: 0.65, voice: 'horn' },
        ],
        [
          { r: 2, beat: 0, dur: 2.2, vel: 0.82, voice: 'bell' },
          { r: 8 / 5, beat: 2.5, dur: 2.5, vel: 0.76, voice: 'bell' },
          { r: 3 / 2, beat: 5.5, dur: 2.8, vel: 0.68, voice: 'horn' },
        ],
        [
          { r: 1, beat: 0, dur: 2.4, vel: 0.7, voice: 'horn' },
          { r: 6 / 5, beat: 2.8, dur: 2.4, vel: 0.84, voice: 'bell' },
          { r: 3 / 2, beat: 5.5, dur: 3.2, vel: 0.78, voice: 'bell' },
        ],
      ],
      pad: {
        oscAType: 'sine',
        oscBType: 'triangle',
        oscCType: 'sine',
        ratioB: 1.5,
        ratioC: 3,
        detuneB: -5,
        detuneC: 5,
        lpfHz: 480,
        lpfQ: 0.7,
        lfoRate: 0.08,
        lfoDepth: 85,
        gain: 0.32,
        wet: true,
      },
      phrase: {
        gapMin: 2.8,
        gapMax: 4.8,
        notesMin: 2,
        notesMax: 3,
        durMin: 1.4,
        durMax: 2.6,
        stepGap: 1.1,
        gain: 0.42,
        lpfHz: 1400,
        wave: 'sine',
        detune: 5,
        wet: true,
        octaveMult: 4,
        fmRatio: 3.0,
      },
      combat: {
        bpm: 108,
        intervals: [1, 16 / 15, 6 / 5, 3 / 2, 8 / 5],
        pattern: [0, 0, 1, 0, 2, 0, 3, 1],
        chords: [1, 4 / 5, 3 / 4, 4 / 3],
        timbre: 'spectral',
      },
    },
  ),

  // Independent (G Mixolydian, 82 BPM) — weathered frontier acoustic plucks
  independent: makeTheme(
    'independent',
    'Frontier Drifter Plucks',
    98.0,
    'dustyDrift',
    [1, 9 / 8, 5 / 4, 4 / 3, 3 / 2, 16 / 9],
    {
      bpm: 82,
      chordBeats: 8,
      // Gadd9 -> Fadd9 -> Cadd9 -> Dsus4
      chords: [
        [1, 3 / 2, 9 / 4, 5 / 2],
        [8 / 9, 4 / 3, 2, 8 / 3],
        [4 / 3, 2, 8 / 3, 3],
        [3 / 2, 2, 3, 9 / 2],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 1.1, vel: 0.85, voice: 'pluck' },
          { r: 5 / 4, beat: 1, dur: 1.0, vel: 0.8, voice: 'pluck' },
          { r: 3 / 2, beat: 2, dur: 1.4, vel: 0.9, voice: 'pluck' },
          { r: 16 / 9, beat: 3.5, dur: 1.6, vel: 0.86, voice: 'pluck' },
          { r: 3 / 2, beat: 5.25, dur: 2.0, vel: 0.78, voice: 'pluck' },
        ],
        [
          { r: 3 / 2, beat: 0, dur: 0.9, vel: 0.82, voice: 'pluck' },
          { r: 4 / 3, beat: 1, dur: 0.9, vel: 0.76, voice: 'pluck' },
          { r: 5 / 4, beat: 2, dur: 1.2, vel: 0.84, voice: 'pluck' },
          { r: 9 / 8, beat: 3.25, dur: 1.2, vel: 0.75, voice: 'pluck' },
          { r: 1, beat: 4.75, dur: 2.4, vel: 0.88, voice: 'horn' },
        ],
        [
          { r: 9 / 8, beat: 0, dur: 1.0, vel: 0.74, voice: 'pluck' },
          { r: 3 / 2, beat: 1.25, dur: 1.2, vel: 0.86, voice: 'pluck' },
          { r: 16 / 9, beat: 2.5, dur: 1.5, vel: 0.9, voice: 'pluck' },
          { r: 2, beat: 4.25, dur: 2.2, vel: 0.82, voice: 'bell' },
        ],
      ],
      pad: {
        oscAType: 'triangle',
        oscBType: 'sine',
        oscCType: 'triangle',
        ratioB: 1.5,
        ratioC: 2,
        detuneB: 6,
        detuneC: -5,
        lpfHz: 600,
        lpfQ: 0.8,
        lfoRate: 0.11,
        lfoDepth: 110,
        gain: 0.34,
        wet: true,
      },
      phrase: {
        gapMin: 2.3,
        gapMax: 4.1,
        notesMin: 3,
        notesMax: 5,
        durMin: 0.55,
        durMax: 1.4,
        stepGap: 0.48,
        gain: 0.46,
        lpfHz: 1800,
        wave: 'triangle',
        detune: 6,
        wet: true,
        octaveMult: 3,
        fmRatio: 2.0,
      },
      combat: {
        bpm: 122,
        intervals: [1, 6 / 5, 4 / 3, 3 / 2, 16 / 9],
        pattern: [0, 2, 0, 3, 4, 2, 1, 0],
        chords: [1, 8 / 9, 4 / 3, 3 / 2],
        timbre: 'brass',
      },
    },
  ),

  // Ferrous Hegemony (F minor, 78 BPM) — monumental low brass & solemn fifths
  ferrous: makeTheme(
    'ferrous',
    'Monumental Industrial March',
    87.31,
    'industrialPulse',
    [1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 16 / 9],
    {
      bpm: 78,
      chordBeats: 8,
      // Fm -> DbMaj7 -> Ebsus4 -> Cm7
      chords: [
        [1, 3 / 2, 2, 12 / 5],
        [4 / 5, 8 / 5, 2, 16 / 5],
        [8 / 9, 4 / 3, 2, 8 / 3],
        [3 / 4, 3 / 2, 9 / 4, 14 / 5],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 1.8, vel: 0.92, voice: 'horn' },
          { r: 3 / 2, beat: 2, dur: 2.0, vel: 0.95, voice: 'horn' },
          { r: 8 / 5, beat: 4.25, dur: 1.5, vel: 0.85, voice: 'horn' },
          { r: 3 / 2, beat: 6, dur: 2.0, vel: 0.88, voice: 'horn' },
        ],
        [
          { r: 1, beat: 0, dur: 0.85, vel: 0.82, voice: 'pulse' },
          { r: 1, beat: 1, dur: 0.85, vel: 0.74, voice: 'pulse' },
          { r: 6 / 5, beat: 2, dur: 1.6, vel: 0.88, voice: 'horn' },
          { r: 4 / 3, beat: 3.75, dur: 1.4, vel: 0.8, voice: 'horn' },
          { r: 3 / 2, beat: 5.5, dur: 2.4, vel: 0.92, voice: 'horn' },
        ],
        [
          { r: 3 / 2, beat: 0, dur: 1.4, vel: 0.85, voice: 'horn' },
          { r: 4 / 3, beat: 1.5, dur: 1.4, vel: 0.78, voice: 'horn' },
          { r: 6 / 5, beat: 3, dur: 1.8, vel: 0.84, voice: 'horn' },
          { r: 1, beat: 5, dur: 2.6, vel: 0.95, voice: 'horn' },
        ],
      ],
      pad: {
        oscAType: 'sawtooth',
        oscBType: 'triangle',
        oscCType: 'sine',
        ratioB: 1.5,
        ratioC: 2,
        detuneB: -3,
        detuneC: 3,
        lpfHz: 560,
        lpfQ: 1.1,
        lfoRate: 0.12,
        lfoDepth: 115,
        gain: 0.36,
        wet: true,
      },
      phrase: {
        gapMin: 2.3,
        gapMax: 3.9,
        notesMin: 3,
        notesMax: 5,
        durMin: 0.75,
        durMax: 2.0,
        stepGap: 0.55,
        gain: 0.5,
        lpfHz: 1500,
        wave: 'sawtooth',
        detune: 4,
        wet: true,
        octaveMult: 2,
        fmRatio: 2.0,
      },
      combat: {
        bpm: 136,
        intervals: [1, 16 / 15, 6 / 5, 4 / 3, 3 / 2],
        pattern: [0, 0, 4, 0, 2, 3, 4, 1],
        chords: [1, 4 / 5, 8 / 9, 3 / 4],
        timbre: 'metallic',
      },
    },
  ),

  // Gilded Chain (B harmonic minor, 80 BPM) — icy aristocratic FM celesta & glass harp
  gilded: makeTheme(
    'gilded',
    'Ceremonial Glass & Harmonic Minor',
    123.47,
    'ceremonialGlass',
    [1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 8 / 5, 15 / 8],
    {
      bpm: 80,
      chordBeats: 8,
      // Bm(maj7) -> Gmaj7#11 -> Em9 -> F#7b9
      chords: [
        [1, 3 / 2, 12 / 5, 15 / 4],
        [4 / 5, 8 / 5, 2, 11 / 4],
        [4 / 3, 2, 8 / 3, 3],
        [3 / 2, 15 / 8, 9 / 4, 16 / 5],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 1.4, vel: 0.82, voice: 'bell' },
          { r: 6 / 5, beat: 1, dur: 1.4, vel: 0.78, voice: 'bell' },
          { r: 15 / 8, beat: 2, dur: 1.8, vel: 0.9, voice: 'bell' },
          { r: 2, beat: 3.5, dur: 2.4, vel: 0.88, voice: 'bell' },
          { r: 8 / 5, beat: 5.75, dur: 2.0, vel: 0.75, voice: 'bell' },
        ],
        [
          { r: 3 / 2, beat: 0, dur: 1.1, vel: 0.8, voice: 'bell' },
          { r: 8 / 5, beat: 1, dur: 1.1, vel: 0.85, voice: 'bell' },
          { r: 15 / 8, beat: 2, dur: 1.5, vel: 0.92, voice: 'bell' },
          { r: 3 / 2, beat: 3.5, dur: 1.4, vel: 0.76, voice: 'bell' },
          { r: 6 / 5, beat: 5, dur: 2.2, vel: 0.82, voice: 'pluck' },
        ],
        [
          { r: 2, beat: 0, dur: 1.3, vel: 0.85, voice: 'bell' },
          { r: 15 / 8, beat: 1.25, dur: 1.2, vel: 0.78, voice: 'bell' },
          { r: 3 / 2, beat: 2.5, dur: 1.5, vel: 0.84, voice: 'bell' },
          { r: 8 / 5, beat: 4, dur: 1.4, vel: 0.76, voice: 'bell' },
          { r: 3 / 2, beat: 5.5, dur: 2.4, vel: 0.88, voice: 'bell' },
        ],
      ],
      pad: {
        oscAType: 'sine',
        oscBType: 'triangle',
        oscCType: 'sine',
        ratioB: 2,
        ratioC: 3,
        detuneB: 3,
        detuneC: -3,
        lpfHz: 740,
        lpfQ: 1.0,
        lfoRate: 0.13,
        lfoDepth: 120,
        gain: 0.3,
        wet: true,
      },
      phrase: {
        gapMin: 2.3,
        gapMax: 4.0,
        notesMin: 4,
        notesMax: 5,
        durMin: 0.55,
        durMax: 1.6,
        stepGap: 0.45,
        gain: 0.44,
        lpfHz: 2500,
        wave: 'sine',
        detune: 3,
        wet: true,
        octaveMult: 3,
        fmRatio: 3.0,
      },
      combat: {
        bpm: 124,
        intervals: [1, 16 / 15, 6 / 5, 3 / 2, 8 / 5],
        pattern: [0, 3, 4, 1, 0, 2, 4, 3],
        chords: [1, 4 / 5, 4 / 3, 3 / 2],
        timbre: 'pulse',
      },
    },
  ),

  // Beautiful Ones (F# Lydian, 66 BPM) — lush breathing oceanic harp & bell blooms
  beautiful: makeTheme(
    'beautiful',
    'Luminous Organic Harmonics',
    92.5,
    'organicBloom',
    [1, 9 / 8, 5 / 4, 45 / 32, 3 / 2, 5 / 3, 15 / 8],
    {
      bpm: 66,
      chordBeats: 8,
      // F#maj9 -> D#m11 -> Bmaj7#11 -> C#6/9
      chords: [
        [1, 2, 5 / 2, 15 / 4],
        [5 / 6, 5 / 3, 2, 11 / 4],
        [4 / 3, 2, 5 / 2, 15 / 4],
        [3 / 2, 9 / 4, 3, 15 / 4],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 1.8, vel: 0.78, voice: 'pluck' },
          { r: 5 / 4, beat: 1.25, dur: 1.8, vel: 0.82, voice: 'pluck' },
          { r: 3 / 2, beat: 2.5, dur: 2.2, vel: 0.9, voice: 'bell' },
          { r: 15 / 8, beat: 4, dur: 2.8, vel: 0.86, voice: 'bell' },
          { r: 3 / 2, beat: 6.25, dur: 2.2, vel: 0.74, voice: 'bell' },
        ],
        [
          { r: 15 / 8, beat: 0, dur: 2.0, vel: 0.84, voice: 'bell' },
          { r: 5 / 3, beat: 1.75, dur: 1.8, vel: 0.78, voice: 'pluck' },
          { r: 3 / 2, beat: 3.5, dur: 2.4, vel: 0.88, voice: 'bell' },
          { r: 45 / 32, beat: 5.5, dur: 2.6, vel: 0.8, voice: 'bell' },
        ],
        [
          { r: 9 / 8, beat: 0, dur: 1.8, vel: 0.74, voice: 'pluck' },
          { r: 45 / 32, beat: 1.5, dur: 2.0, vel: 0.84, voice: 'bell' },
          { r: 3 / 2, beat: 3.25, dur: 2.2, vel: 0.9, voice: 'bell' },
          { r: 2, beat: 5, dur: 3.0, vel: 0.85, voice: 'bell' },
        ],
      ],
      pad: {
        oscAType: 'sine',
        oscBType: 'sine',
        oscCType: 'triangle',
        ratioB: 2,
        ratioC: 3,
        detuneB: 6,
        detuneC: -6,
        lpfHz: 680,
        lpfQ: 0.75,
        lfoRate: 0.09,
        lfoDepth: 110,
        gain: 0.35,
        wet: true,
      },
      phrase: {
        gapMin: 2.4,
        gapMax: 4.2,
        notesMin: 3,
        notesMax: 5,
        durMin: 1.0,
        durMax: 2.4,
        stepGap: 0.85,
        gain: 0.48,
        lpfHz: 2000,
        wave: 'sine',
        detune: 6,
        wet: true,
        octaveMult: 3,
        fmRatio: 2.0,
      },
      combat: {
        bpm: 112,
        intervals: [1, 9 / 8, 6 / 5, 3 / 2, 8 / 5],
        pattern: [0, 2, 3, 2, 4, 3, 1, 0],
        chords: [1, 5 / 6, 4 / 3, 3 / 2],
        timbre: 'spectral',
      },
    },
  ),

  // Congregation of the Further Shore (C Dorian/Aeolian, 62 BPM) — space cathedral choir & sanctuary bells
  congregation: makeTheme(
    'congregation',
    'Further Shore Choral Organ',
    65.41,
    'choralOrgan',
    [1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 5 / 3, 2],
    {
      bpm: 62,
      chordBeats: 8,
      // Cm9 -> Bbadd9 -> Ebmaj7 -> Gsus4
      chords: [
        [1, 3 / 2, 12 / 5, 9 / 4],
        [8 / 9, 4 / 3, 2, 8 / 3],
        [6 / 5, 9 / 5, 12 / 5, 3],
        [3 / 4, 3 / 2, 2, 3],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 2.8, vel: 0.86, voice: 'choir' },
          { r: 3 / 2, beat: 2.5, dur: 3.0, vel: 0.92, voice: 'choir' },
          { r: 4 / 3, beat: 5.5, dur: 2.6, vel: 0.8, voice: 'choir' },
          { r: 2, beat: 6.5, dur: 2.5, vel: 0.74, voice: 'bell' },
        ],
        [
          { r: 6 / 5, beat: 0, dur: 2.4, vel: 0.82, voice: 'choir' },
          { r: 4 / 3, beat: 2.25, dur: 2.2, vel: 0.86, voice: 'choir' },
          { r: 3 / 2, beat: 4.5, dur: 3.2, vel: 0.94, voice: 'choir' },
          { r: 5 / 3, beat: 6, dur: 2.4, vel: 0.78, voice: 'bell' },
        ],
        [
          { r: 3 / 2, beat: 0, dur: 2.6, vel: 0.88, voice: 'choir' },
          { r: 9 / 8, beat: 2.5, dur: 2.4, vel: 0.78, voice: 'choir' },
          { r: 1, beat: 5, dur: 3.0, vel: 0.9, voice: 'choir' },
        ],
      ],
      pad: {
        oscAType: 'triangle',
        oscBType: 'sawtooth',
        oscCType: 'sine',
        ratioB: 2,
        ratioC: 3,
        detuneB: 2,
        detuneC: -2,
        lpfHz: 620,
        lpfQ: 0.85,
        lfoRate: 0.08,
        lfoDepth: 95,
        gain: 0.36,
        wet: true,
      },
      phrase: {
        gapMin: 2.6,
        gapMax: 4.5,
        notesMin: 3,
        notesMax: 4,
        durMin: 1.4,
        durMax: 2.6,
        stepGap: 1.0,
        gain: 0.52,
        lpfHz: 1650,
        wave: 'triangle',
        detune: 3,
        wet: true,
        octaveMult: 3,
        fmRatio: 2.0,
      },
      combat: {
        bpm: 114,
        intervals: [1, 6 / 5, 4 / 3, 3 / 2, 8 / 5],
        pattern: [0, 0, 3, 2, 0, 4, 3, 1],
        chords: [1, 8 / 9, 6 / 5, 3 / 4],
        timbre: 'brass',
      },
    },
  ),

  // The Assembly (Eb Dorian, 96 BPM) — hypnotic minimalist delayed pulses & copy-drift chimes
  assembly: makeTheme(
    'assembly',
    'Recursive Probe Telemetry',
    77.78,
    'probeTelemetry',
    [1, 9 / 8, 5 / 4, 4 / 3, 3 / 2, 9 / 5],
    {
      bpm: 96,
      chordBeats: 8,
      // Ebm9 -> CbMaj7 -> Abm9 -> Bbm7
      chords: [
        [1, 3 / 2, 12 / 5, 9 / 4],
        [4 / 5, 8 / 5, 2, 15 / 4],
        [4 / 3, 2, 8 / 3, 3],
        [3 / 2, 9 / 4, 3, 18 / 5],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 0.65, vel: 0.8, voice: 'pulse' },
          { r: 3 / 2, beat: 0.75, dur: 0.65, vel: 0.76, voice: 'pulse' },
          { r: 9 / 5, beat: 1.5, dur: 0.65, vel: 0.84, voice: 'pulse' },
          { r: 2, beat: 2.25, dur: 1.2, vel: 0.88, voice: 'bell' },
          { r: 3 / 2, beat: 3.5, dur: 0.9, vel: 0.72, voice: 'pulse' },
          { r: 9 / 4, beat: 4.5, dur: 1.6, vel: 0.86, voice: 'bell' },
        ],
        [
          { r: 2, beat: 0, dur: 0.7, vel: 0.82, voice: 'pulse' },
          { r: 3 / 2, beat: 0.75, dur: 0.7, vel: 0.76, voice: 'pulse' },
          { r: 4 / 3, beat: 1.5, dur: 0.7, vel: 0.78, voice: 'pulse' },
          { r: 3 / 2, beat: 2.25, dur: 0.7, vel: 0.82, voice: 'pulse' },
          { r: 5 / 4, beat: 3, dur: 1.6, vel: 0.86, voice: 'bell' },
        ],
        [
          { r: 1, beat: 0, dur: 0.8, vel: 0.78, voice: 'pulse' },
          { r: 5 / 4, beat: 1, dur: 0.8, vel: 0.82, voice: 'pulse' },
          { r: 3 / 2, beat: 2, dur: 0.8, vel: 0.88, voice: 'pulse' },
          { r: 2, beat: 3, dur: 1.8, vel: 0.9, voice: 'bell' },
        ],
      ],
      pad: {
        oscAType: 'triangle',
        oscBType: 'sine',
        oscCType: 'sine',
        ratioB: 2,
        ratioC: 3,
        detuneB: 9,
        detuneC: -6,
        lpfHz: 660,
        lpfQ: 1.0,
        lfoRate: 0.14,
        lfoDepth: 120,
        gain: 0.3,
        wet: true,
      },
      phrase: {
        gapMin: 2.3,
        gapMax: 4.0,
        notesMin: 4,
        notesMax: 6,
        durMin: 0.35,
        durMax: 1.1,
        stepGap: 0.3,
        gain: 0.44,
        lpfHz: 2100,
        wave: 'triangle',
        detune: 9,
        wet: true,
        octaveMult: 3,
        fmRatio: 2.5,
      },
      combat: {
        bpm: 128,
        intervals: [1, 9 / 8, 6 / 5, 4 / 3, 3 / 2],
        pattern: [0, 2, 0, 3, 1, 4, 2, 3],
        chords: [1, 4 / 5, 4 / 3, 3 / 2],
        timbre: 'metallic',
      },
    },
  ),

  // Lamplighter Guild (Bb Maj9, 76 BPM) — warm beacon bells & hopeful horn fifths
  lamplighter: makeTheme(
    'lamplighter',
    'Beacon-Keeper Warm Resolve',
    116.54,
    'lanternBeacon',
    [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 15 / 8],
    {
      bpm: 76,
      chordBeats: 8,
      // Bbmaj9 -> Gm9 -> Ebmaj7 -> Fadd9
      chords: [
        [1, 3 / 2, 9 / 4, 5 / 2],
        [5 / 6, 5 / 3, 2, 3],
        [4 / 3, 2, 5 / 2, 3],
        [3 / 4, 3 / 2, 9 / 4, 27 / 8],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 1.4, vel: 0.84, voice: 'bell' },
          { r: 3 / 2, beat: 1.5, dur: 1.6, vel: 0.9, voice: 'bell' },
          { r: 5 / 3, beat: 3.25, dur: 1.4, vel: 0.82, voice: 'bell' },
          { r: 3 / 2, beat: 4.75, dur: 2.6, vel: 0.88, voice: 'horn' },
        ],
        [
          { r: 5 / 4, beat: 0, dur: 1.2, vel: 0.8, voice: 'pluck' },
          { r: 3 / 2, beat: 1.25, dur: 1.2, vel: 0.84, voice: 'pluck' },
          { r: 15 / 8, beat: 2.5, dur: 2.0, vel: 0.92, voice: 'bell' },
          { r: 2, beat: 4.5, dur: 2.5, vel: 0.86, voice: 'bell' },
        ],
        [
          { r: 9 / 8, beat: 0, dur: 1.3, vel: 0.78, voice: 'bell' },
          { r: 5 / 4, beat: 1.5, dur: 1.4, vel: 0.82, voice: 'bell' },
          { r: 3 / 2, beat: 3, dur: 2.4, vel: 0.92, voice: 'horn' },
          { r: 1, beat: 5.5, dur: 2.2, vel: 0.8, voice: 'pluck' },
        ],
      ],
      pad: {
        oscAType: 'triangle',
        oscBType: 'sine',
        oscCType: 'sine',
        ratioB: 1.5,
        ratioC: 2,
        detuneB: 4,
        detuneC: -4,
        lpfHz: 700,
        lpfQ: 0.8,
        lfoRate: 0.12,
        lfoDepth: 115,
        gain: 0.34,
        wet: true,
      },
      phrase: {
        gapMin: 2.3,
        gapMax: 3.9,
        notesMin: 3,
        notesMax: 5,
        durMin: 0.75,
        durMax: 1.8,
        stepGap: 0.65,
        gain: 0.48,
        lpfHz: 2100,
        wave: 'triangle',
        detune: 4,
        wet: true,
        octaveMult: 2,
        fmRatio: 2.0,
      },
      combat: {
        bpm: 120,
        intervals: [1, 6 / 5, 4 / 3, 3 / 2, 16 / 9],
        pattern: [0, 3, 2, 0, 4, 3, 2, 1],
        chords: [1, 5 / 6, 4 / 3, 3 / 4],
        timbre: 'pulse',
      },
    },
  ),

  // Unknowables (Xenharmonic / Spectral 75.5 Hz, 64 BPM) — harmonic-series washes & inharmonic crystal bells
  unknowables: makeTheme(
    'unknowables',
    'Xenharmonic Crystalline Wash',
    75.5,
    'microtonalWash',
    [1, 11 / 10, 7 / 6, 11 / 8, 13 / 8, 17 / 10, 2.03],
    {
      bpm: 64,
      chordBeats: 8,
      chords: [
        [1, 11 / 8, 2.03, 13 / 4],
        [11 / 10, 7 / 4, 13 / 5, 17 / 5],
        [7 / 6, 11 / 6, 17 / 6, 3.04],
        [1, 13 / 8, 11 / 4, 17 / 5],
      ],
      motifs: [
        [
          { r: 1, beat: 0, dur: 2.4, vel: 0.84, voice: 'bell' },
          { r: 11 / 8, beat: 2, dur: 2.6, vel: 0.88, voice: 'bell' },
          { r: 17 / 10, beat: 4.25, dur: 2.4, vel: 0.78, voice: 'bell' },
          { r: 11 / 8, beat: 6.25, dur: 2.4, vel: 0.72, voice: 'bell' },
        ],
        [
          { r: 7 / 6, beat: 0, dur: 2.2, vel: 0.8, voice: 'bell' },
          { r: 13 / 8, beat: 2.25, dur: 2.4, vel: 0.86, voice: 'bell' },
          { r: 2.03, beat: 4.5, dur: 2.8, vel: 0.9, voice: 'bell' },
          { r: 11 / 10, beat: 6.75, dur: 2.2, vel: 0.72, voice: 'bell' },
        ],
        [
          { r: 13 / 8, beat: 0, dur: 2.4, vel: 0.82, voice: 'bell' },
          { r: 11 / 8, beat: 2.5, dur: 2.4, vel: 0.84, voice: 'bell' },
          { r: 1, beat: 5, dur: 3.0, vel: 0.78, voice: 'choir' },
        ],
      ],
      pad: {
        oscAType: 'sine',
        oscBType: 'sine',
        oscCType: 'sine',
        ratioB: 11 / 4,
        ratioC: 17 / 10,
        detuneB: 14,
        detuneC: -12,
        lpfHz: 780,
        lpfQ: 1.2,
        lfoRate: 0.16,
        lfoDepth: 155,
        gain: 0.32,
        wet: true,
      },
      phrase: {
        gapMin: 2.5,
        gapMax: 4.4,
        notesMin: 3,
        notesMax: 4,
        durMin: 1.2,
        durMax: 2.4,
        stepGap: 0.9,
        gain: 0.45,
        lpfHz: 2600,
        wave: 'sine',
        detune: 14,
        wet: true,
        octaveMult: 3,
        fmRatio: 2.76,
      },
      combat: {
        bpm: 116,
        intervals: [1, 11 / 10, 7 / 6, 11 / 8, 13 / 8],
        pattern: [0, 1, 3, 2, 4, 1, 3, 0],
        chords: [1, 11 / 10, 7 / 6, 11 / 8],
        timbre: 'spectral',
      },
    },
  ),
});

export function resolveFactionKey(rawFaction) {
  if (typeof rawFaction === 'string' && Object.hasOwn(FACTION_THEMES, rawFaction)) {
    return rawFaction;
  }
  return 'independent';
}

export function resolveBand(rawBand) {
  if (typeof rawBand !== 'number' || !Number.isFinite(rawBand)) return 0;
  const b = Math.round(rawBand);
  if (b <= 0) return 0;
  if (b >= 4) return 4;
  return b;
}

export function bandSongGapMult(band) {
  const b = resolveBand(band);
  return BANDS[b]?.songGapMult ?? 1.0;
}

export function bandPadScale(band) {
  return PAD_BAND_SCALES[resolveBand(band)] ?? 1.0;
}

export function factionThemeFor(ctx, overrideSystemId) {
  const sysId = (typeof overrideSystemId === 'string' && overrideSystemId)
    || (typeof ctx?.world?.currentSystem === 'string' && ctx.world.currentSystem)
    || 'freehold';
  const sys = (ctx?.systems && Object.hasOwn(ctx.systems, sysId) && ctx.systems[sysId])
    || (Object.hasOwn(SYSTEMS, sysId) && SYSTEMS[sysId])
    || SYSTEMS.freehold;
  const faction = resolveFactionKey(sys?.faction);
  const band = resolveBand(sys?.band);
  return {
    systemId: sysId,
    faction,
    theme: FACTION_THEMES[faction],
    band,
    songGapMult: bandSongGapMult(band),
  };
}

export function computeFactionPhraseGap(theme, band, docked, reducedMotion, randFn = Math.random) {
  const p = theme?.phrase ?? FACTION_THEMES.independent.phrase;
  const rRaw = typeof randFn === 'function' ? randFn() : 0.5;
  const r = typeof rRaw === 'number' && Number.isFinite(rRaw) ? Math.min(1, Math.max(0, rRaw)) : 0.5;
  const base = p.gapMin + r * (p.gapMax - p.gapMin);
  const mult = bandSongGapMult(band);
  const dockScale = docked ? 1.6 : 1.0;
  const rmScale = reducedMotion ? 1.25 : 1.0;
  return base * mult * dockScale * rmScale;
}

export function initialFactionPhraseDelay(band) {
  return 0.45 + resolveBand(band) * 0.35;
}

export function combatStageFor(intensity) {
  if (typeof intensity !== 'number' || !Number.isFinite(intensity) || intensity < 0.05) return 'calm';
  if (intensity < 0.38) return 'alert';
  if (intensity < 0.72) return 'engaged';
  return 'critical';
}

export function createCombatTracker() {
  return {
    intensity: 0,
    target: 0,
    stage: 'calm',
    threatCount: 0,
    holdUntil: -1,
    impulse: 0,
    clock: 0,
  };
}

export function stepCombatTracker(tracker, ctx, dt, eventPulse) {
  const stepDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
  tracker.clock += stepDt;
  tracker.impulse = Math.max(0, tracker.impulse - stepDt * 0.18);

  if (eventPulse) {
    if (eventPulse.hit) {
      tracker.impulse = Math.min(1, tracker.impulse + 0.35);
      tracker.holdUntil = Math.max(tracker.holdUntil, tracker.clock + 8);
    }
    if (eventPulse.shieldDown) {
      tracker.impulse = Math.min(1, tracker.impulse + 0.45);
      tracker.holdUntil = Math.max(tracker.holdUntil, tracker.clock + 9);
    }
    if (eventPulse.hostileShot) {
      tracker.impulse = Math.min(1, tracker.impulse + 0.22);
      tracker.holdUntil = Math.max(tracker.holdUntil, tracker.clock + 6);
    }
    if (eventPulse.playerEngaged) {
      tracker.impulse = Math.min(1, tracker.impulse + 0.18);
      tracker.holdUntil = Math.max(tracker.holdUntil, tracker.clock + 5);
    }
  }

  const docked = ctx?.flags?.docked === true;
  const dead = ctx?.player?.destroyed === true;
  const jumping = ctx?.gate?.jumping === true;

  if (docked || dead) {
    tracker.target = 0;
    tracker.threatCount = 0;
    tracker.impulse = 0;
    tracker.holdUntil = -1;
    tracker.intensity = Math.max(0, tracker.intensity - stepDt * 0.75);
    if (tracker.intensity < 0.004) tracker.intensity = 0;
    tracker.stage = combatStageFor(tracker.intensity);
    return tracker;
  }

  if (jumping) {
    tracker.target = 0;
    tracker.threatCount = 0;
    tracker.intensity = Math.max(0, tracker.intensity - stepDt * 0.45);
    if (tracker.intensity < 0.004) tracker.intensity = 0;
    tracker.stage = combatStageFor(tracker.intensity);
    return tracker;
  }

  let threats = 0;
  let closestSq = ENCOUNTER_BUBBLE_SQ;
  const ships = ctx?.ships;
  const pPos = ctx?.ship?.object?.position;
  if (Array.isArray(ships)) {
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (!s || s.ai?.intent !== true) continue;
      if (s.state?.destroyed || s.state?.disabled || s.state?.surrendered) continue;
      if (pPos && s.object?.position) {
        const dx = s.object.position.x - pPos.x;
        const dy = s.object.position.y - pPos.y;
        const dz = s.object.position.z - pPos.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > ENCOUNTER_BUBBLE_SQ) continue;
        threats++;
        if (dSq < closestSq) closestSq = dSq;
      } else {
        threats++;
      }
    }
  }
  tracker.threatCount = threats;

  const active = !!(ctx?.flags?.combat || threats > 0 || tracker.clock < tracker.holdUntil);
  if (active) {
    let target = ctx?.flags?.combat || threats > 0 ? 0.34 : 0.18;
    target += Math.min(0.25, Math.max(0, threats - 1) * 0.12);
    if (threats > 0 && pPos) {
      const closestDist = Math.sqrt(closestSq);
      if (closestDist < 450) {
        target += Math.min(0.16, (1 - closestDist / 450) * 0.16);
      }
    }
    const p = ctx?.player;
    if (p) {
      const sMax = (typeof p.screenMax === 'number' ? p.screenMax : 0)
        + (typeof p.shellMax === 'number' ? p.shellMax : 0);
      if (sMax > 0) {
        const sCur = Math.max(0, (typeof p.screen === 'number' ? p.screen : 0)
          + (typeof p.shell === 'number' ? p.shell : 0));
        target += Math.min(0.18, (1 - sCur / sMax) * 0.18);
      }
      if (typeof p.hullMax === 'number' && p.hullMax > 0 && typeof p.hull === 'number') {
        const hullFrac = Math.max(0, Math.min(1, p.hull / p.hullMax));
        if (hullFrac < 0.75) {
          target += Math.min(0.24, ((0.75 - hullFrac) / 0.75) * 0.24);
        }
      }
    }
    target += tracker.impulse;
    tracker.target = Math.max(0, Math.min(1, target));
  } else {
    tracker.target = 0;
  }

  if (tracker.intensity < tracker.target) {
    tracker.intensity = Math.min(tracker.target, tracker.intensity + stepDt * 0.65);
  } else if (tracker.intensity > tracker.target) {
    tracker.intensity = Math.max(tracker.target, tracker.intensity - stepDt * 0.22);
  }
  if (tracker.target === 0 && tracker.intensity < 0.004) {
    tracker.intensity = 0;
  }
  tracker.stage = combatStageFor(tracker.intensity);
  return tracker;
}
