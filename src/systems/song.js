import { BANDS } from '../game/state.js';

/**
 * RIMWARD web — bio whalesong (doc §19.2) + minimal combat/UI cues (§19.1).
 * Pure WebAudio synthesis, no external assets. The AudioContext is created
 * and resumed on the first user gesture (autoplay policy); every audio path
 * is failure-safe and never throws if audio is blocked.
 *
 * Whalesong: mood-voiced phrases — detuned sine/triangle voices through a
 * lowpass and a generated-impulse convolver reverb, phrase scheduling via a
 * lookahead timer in update() (no per-sample work, no per-frame allocs).
 * The ship's voice is the warmest sound in the game: keep it gentle.
 *
 * Three-stage song evolution (§29: she sings differently): the convergence
 * songShift adds a quiet answering voice a fifth above the phrase root —
 * the dark hums back. The deepening songShift adds a low third voice a
 * fifth below the root, quieter still — the dark now leads the duet.
 * Wave 11: after the last aspirant name falls ('aftermath'), a barely-there
 * octave voice joins — the rim's final word is sung, never said. The chain
 * ends there; what it means is never said aloud.
 */

const MASTER_GAIN = 0.15;
const REVERB_SECONDS = 2.5;
const REVERB_GAIN = 0.6;
const PAD_GAIN = 0.012; // continuous pad, barely-there
const PHRASE_LOOKAHEAD = 0.2; // s of schedule-ahead horizon

// Per-mood voice (§19.2: pitch, interval, rhythm, intensity communicate mood).
const MOOD_SONG = {
  // low, slow, sparse, warm
  serene: { base: 110, ratios: [1, 3 / 2, 2, 4 / 3], gap: [14, 20], dur: [2.5, 4.0], gain: 0.2, vibRate: 0, vibDepth: 0, fall: 1 },
  // brighter, quicker phrases
  keen: { base: 165, ratios: [1, 5 / 4, 3 / 2, 15 / 8], gap: [8, 14], dur: [1.2, 2.2], gain: 0.22, vibRate: 0, vibDepth: 0, fall: 1 },
  // higher, warbling vibrato
  anxious: { base: 196, ratios: [1, 16 / 15, 15 / 16, 9 / 8], gap: [7, 12], dur: [1.0, 2.0], gain: 0.18, vibRate: 5.5, vibDepth: 35, fall: 1 },
  // low, strained, slow fall
  pained: { base: 82, ratios: [1, 8 / 9, 4 / 5], gap: [12, 18], dur: [3.0, 5.0], gain: 0.16, vibRate: 0, vibDepth: 0, fall: 0.82 },
  // dissonant minor seconds, louder
  feral: { base: 130, ratios: [1, 16 / 15, 15 / 16, 9 / 8], gap: [6, 10], dur: [0.8, 1.6], gain: 0.3, vibRate: 7, vibDepth: 25, fall: 1 },
};

// Cue table: [type, f0, f1, duration, gain, lowpassHz(0=none), delay]
// Combat cues stay short and louder than UI ticks; whalesong stays the warmest long sound.
const CUES = {
  podCollected: [['sine', 880, 1320, 0.3, 0.12, 0, 0]], // soft chime
  shieldDown: [ // hollow break (screen/shell collapse)
    ['triangle', 320, 70, 0.2, 0.28, 900, 0],
    ['sine', 95, 42, 0.26, 0.2, 280, 0.03],
  ],
  playerHit: [ // punchy hull thud (stronger than the old 110→55 sine)
    ['square', 90, 36, 0.07, 0.34, 240, 0],
    ['triangle', 140, 48, 0.2, 0.36, 360, 0],
  ],
  npcHit: [['triangle', 980, 640, 0.045, 0.08, 2600, 0]], // light metallic tick
  npcDestroyed: [ // short crump / breakup (not a long explosion)
    ['sawtooth', 150, 38, 0.16, 0.22, 480, 0],
    ['triangle', 72, 32, 0.2, 0.16, 260, 0.03],
  ],
  bodyHit: [ // PHY scrape (playerHit still carries the hull punch)
    ['square', 340, 90, 0.07, 0.1, 900, 0],
    ['sawtooth', 58, 30, 0.1, 0.12, 150, 0],
  ],
  playerFire: [ // punchy gun bark
    ['square', 300, 88, 0.06, 0.3, 1600, 0],
    ['sawtooth', 170, 70, 0.09, 0.16, 900, 0],
  ],
  npcFire: [['square', 380, 200, 0.045, 0.06, 2200, 0]], // thinner than playerFire
  npcFireMissile: [['sawtooth', 720, 240, 0.07, 0.07, 2600, 0]], // dart sting; still from npcFire
  npcDisabled: [['sine', 440, 110, 0.6, 0.12, 0, 0]], // falling tone
  milestone: [ // two-note sting
    ['sine', 660, 660, 0.15, 0.1, 0, 0],
    ['sine', 990, 990, 0.25, 0.1, 0, 0.16],
  ],
  docked: [ // warm confirm (major third swell)
    ['sine', 330, 330, 0.5, 0.1, 0, 0],
    ['sine', 415, 415, 0.5, 0.08, 0, 0],
  ],
  hailOpened: [['square', 1200, 1200, 0.06, 0.05, 2000, 0]], // comms blip
  // — wave 6: audio replaces HUD clutter; every cue short and quiet, whalesong stays loudest.
  jumpRequested: [ // layered gate aperture charge -> fold swell (matches 2.5s transit)
    ['sine', 62, 148, 1.35, 0.065, 360, 0, 1],
    ['sine', 96, 360, 1.45, 0.055, 720, 0.05, 1],
    ['triangle', 144, 540, 1.15, 0.035, 1200, 0.32, 1],
  ],
  systemLoaded: [ // emergence bloom: sub release + warm harmonic fifth + high shimmer tail
    ['sine', 165, 110, 0.9, 0.06, 420, 0, 1],
    ['sine', 330, 495, 0.95, 0.07, 0, 0.06, 1],
    ['sine', 990, 990, 0.7, 0.04, 0, 0.24, 1],
  ],
  undocked: [['triangle', 140, 70, 0.3, 0.12, 300, 0]], // departure thunk
  hailClosed: [['square', 900, 600, 0.08, 0.04, 2000, 0]], // comms-off blip
  npcSurrendered: [['sine', 440, 220, 0.5, 0.09, 0, 0]], // stand-down tone
  worldEvent: [['sine', 70, 45, 1.6, 0.06, 200, 0]], // low rumble (phase start AND end)
  marketShift: [['square', 1500, 1500, 0.03, 0.02, 3000, 0]], // tick
  saveBlocked: [['sine', 220, 180, 0.15, 0.05, 0, 0]], // soft denial
  clueFound: [['sine', 523, 784, 0.9, 0.06, 0, 0]], // mystery chime (minor-coloured)
  landmarkFound: [ // bell with a fifth
    ['sine', 660, 660, 1.2, 0.06, 0, 0],
    ['sine', 990, 990, 1.0, 0.04, 0, 0.35],
  ],
  epicStage: [ // brass-ish standing sting
    ['triangle', 330, 330, 0.4, 0.09, 0, 0],
    ['triangle', 415, 415, 0.4, 0.07, 0, 0],
    ['triangle', 660, 660, 0.5, 0.06, 0, 0.2],
  ],
  convergence: [ // the motif: three-note answer-call, generous reverb tail (spec[7]=wet)
    ['sine', 392, 392, 0.6, 0.08, 0, 0, 1],
    ['sine', 494, 494, 0.6, 0.08, 0, 0.35, 1],
    ['sine', 587, 587, 0.9, 0.08, 0, 0.7, 1],
  ],
  originChosen: [['sine', 262, 392, 0.6, 0.07, 0, 0]], // confirm swell
  fearChanged: [['sine', 90, 70, 0.4, 0.04, 250, 0]], // low pulse
  engineOut: [ // warning sputter — not ambience
    ['sawtooth', 200, 50, 0.16, 0.2, 900, 0],
    ['square', 95, 38, 0.24, 0.14, 420, 0.07],
  ],
  sunHeat: [['sawtooth', 70, 240, 0.45, 0.016, 650, 0]], // quiet rising hiss; combat throttles emit
  // HUD-02 family ticks. New keys only. Gain ≤ 0.08, duration ≤ 0.35 s.
  hudMechRange: [['square', 1600, 1600, 0.04, 0.05, 3200, 0]],
  hudMechMatch: [['square', 980, 1240, 0.07, 0.055, 2800, 0]],
  hudMechContact: [['triangle', 740, 420, 0.1, 0.06, 2000, 0]],
  hostileEnter: [['sine', 330, 262, 0.2, 0.045, 800, 0]],
  hullBand: [['sine', 185, 130, 0.3, 0.055, 420, 0]],
  reticleLock: [['square', 1480, 1480, 0.06, 0.05, 3200, 0]],
};

// Fail-closed extra gate. hud.js emit site is the real family gate.
const FAMILY_CUES = {
  hudMechRange: 'mech',
  hudMechMatch: 'mech',
  hudMechContact: 'mech',
  hostileEnter: 'bio',
  hullBand: 'bio',
};

// Optional HUD-alert subset (KeyO hudAlerts). Combat / world / whalesong stay mute-only.
export const HUD_ALERT_TYPES = new Set([
  'hudMechRange',
  'hudMechMatch',
  'hudMechContact',
  'hostileEnter',
  'hullBand',
  'reticleLock',
]);

// Cap pirate volleys: ~8 overlapping npcFire / npcHit tones (last-play + stagger).
const VOLLEY_GAP = 0.015;
const VOLLEY_MAX = 8;

// Sparse station-ambience clank spec (module-scope: no per-frame alloc).
const CLANK = ['square', 300, 300, 0.05, 0.03, 800, 0];
const COMBAT_BED_GAIN = 0.05; // low drone target while in combat
const DOCKED_HUM_GAIN = 0.02; // pad-level station hum
const VOL_TC = 0.05; // master-volume retarget time constant (s)
const BUS_NAMES = ['music', 'effects', 'voice', 'ui'];
const BUS_FIELDS = [
  ['music', 'musicVolume'],
  ['effects', 'effectsVolume'],
  ['voice', 'voiceVolume'],
  ['ui', 'uiVolume'],
];

// Cue → bus. Unknown CUES keys fail closed to effects (still muted by master).
const CUE_BUS = {
  playerHit: 'effects',
  npcHit: 'effects',
  npcDestroyed: 'effects',
  bodyHit: 'effects',
  playerFire: 'effects',
  npcFire: 'effects',
  npcFireMissile: 'effects',
  shieldDown: 'effects',
  engineOut: 'effects',
  sunHeat: 'effects',
  podCollected: 'effects',
  npcDisabled: 'effects',
  npcSurrendered: 'effects',
  hailOpened: 'ui',
  hailClosed: 'ui',
  docked: 'ui',
  undocked: 'ui',
  jumpRequested: 'ui',
  systemLoaded: 'ui',
  milestone: 'ui',
  marketShift: 'ui',
  saveBlocked: 'ui',
  clueFound: 'ui',
  landmarkFound: 'ui',
  epicStage: 'ui',
  convergence: 'ui',
  originChosen: 'ui',
  fearChanged: 'ui',
  worldEvent: 'ui',
  hudMechRange: 'ui',
  hudMechMatch: 'ui',
  hudMechContact: 'ui',
  hostileEnter: 'ui',
  hullBand: 'ui',
  reticleLock: 'ui',
};

function cueBus(key) {
  if (HUD_ALERT_TYPES.has(key)) return 'ui';
  const b = CUE_BUS[key];
  return b === 'music' || b === 'effects' || b === 'voice' || b === 'ui' ? b : 'effects';
}

function channelVol(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 1;
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

export function initSong(ctx) {
  let ac = null;
  let master = null;
  let convolver = null;
  let buses = null; // { music, effects, voice, ui } GainNodes → master
  let busWet = null; // parallel sends → convolver; same gain as buses so tails follow the channel without wetting dry sources on that bus
  let padOscA = null;
  let padOscB = null;
  let unlocked = false;
  let failed = false;
  let mood = 'serene';
  let nextPhraseAt = 0;
  let answering = false; // songShift consumed: the dark hums back (§29)
  let deepened = false; // songShift{reason:'deepening'} consumed: the dark leads (§29)
  let answered = false; // songShift{reason:'aftermath'} consumed: the rim's last word (wave 11)
  let bedGain = null; // combat drone level (0 when at peace)
  let humGain = null; // station ambience level (0 when undocked)
  let combatOn = false;
  let dockedOn = false;
  let nextClankAt = 0;
  let lastNpcFireAt = -99;
  let lastNpcHitAt = -99;

  function unlock() {
    if (unlocked || failed) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        failed = true;
        return;
      }
      ac = new AC();

      master = ac.createGain();
      master.gain.value = MASTER_GAIN;
      master.connect(ac.destination);

      // Generated reverb: decaying stereo noise impulse (§19.2 generous tail).
      const len = Math.floor(ac.sampleRate * REVERB_SECONDS);
      const ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
        }
      }
      convolver = ac.createConvolver();
      convolver.buffer = ir;
      const wet = ac.createGain();
      wet.gain.value = REVERB_GAIN;
      convolver.connect(wet);
      wet.connect(master);

      buses = {
        music: ac.createGain(),
        effects: ac.createGain(),
        voice: ac.createGain(),
        ui: ac.createGain(),
      };
      busWet = {
        music: ac.createGain(),
        effects: ac.createGain(),
        voice: ac.createGain(),
        ui: ac.createGain(),
      };
      for (let i = 0; i < BUS_NAMES.length; i++) {
        const name = BUS_NAMES[i];
        const field = BUS_FIELDS[i][1];
        const ch = channelVol(ctx.settings?.[field]);
        buses[name].gain.value = ch;
        buses[name].connect(master);
        busWet[name].gain.value = ch;
        busWet[name].connect(convolver);
      }

      // Continuous pad at very low gain; pitch follows mood base.
      const padFilter = ac.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 500;
      const padGain = ac.createGain();
      padGain.gain.value = PAD_GAIN;
      padGain.connect(padFilter);
      route(padFilter, 'music', true);
      const half = MOOD_SONG[mood].base / 2;
      padOscA = ac.createOscillator();
      padOscA.type = 'sine';
      padOscA.frequency.value = half;
      padOscB = ac.createOscillator();
      padOscB.type = 'triangle';
      padOscB.frequency.value = half;
      padOscB.detune.value = 7;
      padOscA.connect(padGain);
      padOscB.connect(padGain);
      padOscA.start();
      padOscB.start();

      // Adaptive combat bed: 55 Hz drone with slow tremolo, gain rides
      // ctx.flags.combat (faded in update(); built once — no per-frame alloc).
      const bedTrem = ac.createGain();
      bedTrem.gain.value = 0.75;
      const bedLfo = ac.createOscillator();
      bedLfo.type = 'sine';
      bedLfo.frequency.value = 0.5;
      const bedLfoGain = ac.createGain();
      bedLfoGain.gain.value = 0.25;
      bedLfo.connect(bedLfoGain);
      bedLfoGain.connect(bedTrem.gain);
      bedGain = ac.createGain();
      bedGain.gain.value = 0;
      const bedOsc = ac.createOscillator();
      bedOsc.type = 'sine';
      bedOsc.frequency.value = 55;
      bedOsc.connect(bedTrem);
      bedTrem.connect(bedGain);
      route(bedGain, 'music', true);
      bedOsc.start();
      bedLfo.start();

      // Station ambience: soft filtered hum, level rides ctx.flags.docked.
      const humFilter = ac.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 400;
      humGain = ac.createGain();
      humGain.gain.value = 0;
      const humOsc = ac.createOscillator();
      humOsc.type = 'triangle';
      humOsc.frequency.value = 110;
      humOsc.connect(humFilter);
      humFilter.connect(humGain);
      route(humGain, 'music', false);
      humOsc.start();

      if (ac.state === 'suspended') ac.resume().catch(() => {});
      unlocked = true;
    } catch (err) {
      failed = true; // audio unavailable: game must run silent, never crash
      ac = null;
    }
  }
  window.addEventListener('keydown', unlock);
  window.addEventListener('pointerdown', unlock);

  /** One whalesong note: 3 detuned voices through lowpass into master+reverb. */
  function voice(freq, t, dur, p) {
    try {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(p.gain, t + dur * 0.4); // slow swell
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      lp.Q.value = 0.5;
      g.connect(lp);
      route(lp, 'voice', true);

      const o1 = ac.createOscillator(); // warm fundamental
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);
      const o2 = ac.createOscillator(); // slightly detuned body
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq, t);
      o2.detune.value = -6;
      const o3 = ac.createOscillator(); // soft octave sheen
      o3.type = 'sine';
      o3.frequency.setValueAtTime(freq * 2, t);
      o3.detune.value = 5;
      const g2 = ac.createGain();
      g2.gain.value = 0.4;
      const g3 = ac.createGain();
      g3.gain.value = 0.25;

      if (p.fall < 1) {
        // pained: strained slow fall within the note
        o1.frequency.exponentialRampToValueAtTime(freq * p.fall, t + dur);
        o2.frequency.exponentialRampToValueAtTime(freq * p.fall, t + dur);
        o3.frequency.exponentialRampToValueAtTime(freq * 2 * p.fall, t + dur);
      }
      if (p.vibRate > 0) {
        const vib = ac.createOscillator();
        vib.frequency.value = p.vibRate;
        const vg = ac.createGain();
        vg.gain.value = p.vibDepth; // cents
        vib.connect(vg);
        vg.connect(o1.detune);
        vg.connect(o2.detune);
        vib.start(t);
        vib.stop(t + dur + 0.1);
      }

      o1.connect(g);
      o2.connect(g2);
      g2.connect(g);
      o3.connect(g3);
      g3.connect(g);
      const end = t + dur + 0.1;
      o1.start(t);
      o2.start(t);
      o3.start(t);
      o1.stop(end);
      o2.stop(end);
      o3.stop(end);
    } catch (err) {
      /* audio must never crash a frame */
    }
  }

  // Reused params for the answer/deep voices (mutated at schedule time — no alloc).
  const ANSWER_P = { gain: 0, vibRate: 0, vibDepth: 0, fall: 1 };
  const DEEP_P = { gain: 0, vibRate: 0, vibDepth: 0, fall: 1 };
  const AFTER_P = { gain: 0, vibRate: 0, vibDepth: 0, fall: 1 };

  /** A phrase: 1–3 notes on the mood's interval pattern. */
  function schedulePhrase(t) {
    const p = MOOD_SONG[mood];
    const notes = 1 + ((Math.random() * 3) | 0);
    let at = t;
    for (let n = 0; n < notes; n++) {
      const dur = p.dur[0] + Math.random() * (p.dur[1] - p.dur[0]);
      const ratio = p.ratios[(Math.random() * p.ratios.length) | 0];
      voice(p.base * ratio, at, dur, p);
      at += dur * (0.7 + Math.random() * 0.6);
    }
    // §29 payoff after songShift: the dark hums back — one quiet answering
    // voice a fifth above, riding the phrase (same band-stretched gaps).
    if (answering) {
      ANSWER_P.gain = p.gain * 0.35;
      const dur = p.dur[0] + Math.random() * (p.dur[1] - p.dur[0]);
      voice(p.base * 1.5, t + 2.5 + Math.random() * 1.5, dur, ANSWER_P);
    }
    // §29 after deepening: a low third voice a fifth below the root — the
    // dark now leads the duet, quieter than the answer, same phrase timing.
    if (deepened) {
      DEEP_P.gain = p.gain * 0.3;
      const dur = p.dur[0] + Math.random() * (p.dur[1] - p.dur[0]);
      voice((p.base * 2) / 3, t + 1.0 + Math.random() * 1.5, dur, DEEP_P);
    }
    // Wave 11 aftermath: the last aspirant name has fallen — a barely-there
    // octave voice, quietest of the three. The rim's final word is sung,
    // never said; the chain ends here.
    if (answered) {
      AFTER_P.gain = p.gain * 0.2;
      const dur = p.dur[0] + Math.random() * (p.dur[1] - p.dur[0]);
      voice(p.base * 2, t + 4 + Math.random() * 2, dur, AFTER_P);
    }
  }

  /** source → busGain → master; wet sources also → busWet → convolver. */
  function route(node, name, wet) {
    const b = (buses && buses[name]) || buses?.effects;
    if (!b) return;
    node.connect(b);
    if (wet) {
      const w = (busWet && busWet[name]) || busWet?.effects;
      if (w) node.connect(w);
    }
  }

  /** Short synth cue. Allocates only on (rare) events. spec[7]=1 taps wet after the bus. */
  function tone(spec, t, bus) {
    const [type, f0, f1, dur, gain, lpf, delay] = spec;
    try {
      const t0 = t + delay;
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t0);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      let out = g;
      if (lpf > 0) {
        const f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = lpf;
        g.connect(f);
        out = f;
      }
      const resolved = bus === 'music' || bus === 'voice' || bus === 'ui' || bus === 'effects' ? bus : 'effects';
      route(out, resolved, !!spec[7]);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    } catch (err) {
      /* never crash */
    }
  }

  return {
    update() {
      if (!unlocked || !ac) return; // silent until first user gesture
      if (ac.state === 'suspended') {
        ac.resume().catch(() => {});
        return;
      }

      // Mood follows bio (bio.js inits before song.js → same-frame value).
      const m = ctx.bio.mood;
      if (m !== mood) {
        mood = m;
        const half = MOOD_SONG[m].base / 2;
        const t = ac.currentTime;
        padOscA.frequency.setTargetAtTime(half, t, 1.5);
        padOscB.frequency.setTargetAtTime(half, t, 1.5);
      }

      // Cues from last frame's events (indexed loop: no per-frame allocs).
      const evs = ctx.lastEvents;
      const t = ac.currentTime;
      for (let i = 0; i < evs.length; i++) {
        const ev = evs[i];
        const typ = ev.type;
        const cueKey = (typ === 'npcFire' && ev.weapon === 'missile') ? 'npcFireMissile' : typ;
        const cue = CUES[cueKey];
        if (cue) {
          const needFam = FAMILY_CUES[typ];
          const famOk = !needFam || document.getElementById('hud')?.dataset.family === needFam;
          const alertOk = !HUD_ALERT_TYPES.has(typ) || ctx.settings?.hudAlerts === true;
          if (famOk && alertOk) {
            const bus = cueBus(cueKey);
            let at = t;
            if (typ === 'npcFire' || typ === 'npcHit') {
              const last = typ === 'npcFire' ? lastNpcFireAt : lastNpcHitAt;
              at = last + VOLLEY_GAP;
              if (at < t) at = t;
              // Drop overflow so a pirate volley cannot stack more than ~8 tones.
              if (at <= t + VOLLEY_GAP * (VOLLEY_MAX - 1)) {
                if (typ === 'npcFire') lastNpcFireAt = at;
                else lastNpcHitAt = at;
                for (let j = 0; j < cue.length; j++) tone(cue[j], at, bus);
              }
            } else {
              for (let j = 0; j < cue.length; j++) tone(cue[j], at, bus);
            }
          }
        }
        if (typ === 'songShift') {
          answering = true; // she sings differently now
          if (evs[i].reason === 'deepening') deepened = true; // the dark leads the duet
          if (evs[i].reason === 'aftermath') answered = true; // wave 11: the rim's final word
        }
      }

      // Live master volume/mute (settings.js owns ctx.settings; read every frame).
      try {
        const vol = MASTER_GAIN * (ctx.settings?.muted ? 0 : (ctx.settings?.masterVolume ?? 1));
        master.gain.setTargetAtTime(vol, t, VOL_TC);
        if (buses && busWet) {
          for (let i = 0; i < BUS_FIELDS.length; i++) {
            const name = BUS_FIELDS[i][0];
            const ch = channelVol(ctx.settings?.[BUS_FIELDS[i][1]]);
            buses[name].gain.setTargetAtTime(ch, t, VOL_TC);
            busWet[name].gain.setTargetAtTime(ch, t, VOL_TC);
          }
        }
      } catch {
        /* never throw from audio bus math */
      }

      // Adaptive combat bed: fade in over ~2s, out over ~4s (change-only retarget).
      const inCombat = !!ctx.flags.combat;
      if (inCombat !== combatOn) {
        combatOn = inCombat;
        bedGain.gain.setTargetAtTime(inCombat ? COMBAT_BED_GAIN : 0, t, inCombat ? 0.6 : 1.3);
      }

      // Station ambience: filtered hum while docked + sparse distant clank.
      const isDocked = !!ctx.flags.docked;
      if (isDocked !== dockedOn) {
        dockedOn = isDocked;
        humGain.gain.setTargetAtTime(isDocked ? DOCKED_HUM_GAIN : 0, t, 0.8);
        if (isDocked) nextClankAt = t + 7 + Math.random() * 8;
      }
      if (dockedOn && t >= nextClankAt) {
        tone(CLANK, t, 'music');
        nextClankAt = t + 7 + Math.random() * 8;
      }

      // Whalesong phrases via lookahead timer, every 6–20 s (mood-dependent).
      // Gap scaled by the current system's band (designed silence — the ship
      // sings less often in the deep rim; the pad stays untouched).
      if (nextPhraseAt === 0) nextPhraseAt = t + 2; // first call shortly after unlock
      if (t >= nextPhraseAt - PHRASE_LOOKAHEAD) {
        schedulePhrase(Math.max(t + 0.05, nextPhraseAt));
        const p = MOOD_SONG[mood];
        const mult = BANDS[ctx.systems[ctx.world.currentSystem].band ?? 0].songGapMult;
        nextPhraseAt = t + (p.gap[0] + Math.random() * (p.gap[1] - p.gap[0])) * mult;
      }
    },
  };
}
