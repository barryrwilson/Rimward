import { BANDS } from '../game/state.js';
import {
  FACTION_THEMES,
  bandPadScale,
  combatStageFor,
  computeFactionPhraseGap,
  createCombatTracker,
  factionThemeFor,
  initialFactionPhraseDelay,
  stepCombatTracker,
} from '../game/faction-music.js';
import {
  MIN_GAP_BY_FAMILY,
  resolveImpactKind,
  resolveShieldBreakKind,
  resolveWeaponSfxFamily,
  sizeScaleForMod,
} from '../game/weapon-sfx.js';
import { resolveLivingVoiceProfile } from '../game/living-voice.js';

/**
 * RIMWARD web — per-faction system music, adaptive combat tension score,
 * bio whalesong (doc §19.2), and combat/UI cues (§19.1).
 * Pure WebAudio synthesis, no external assets. The AudioContext is created
 * and resumed on the first user gesture (autoplay policy); every audio path
 * is failure-safe and never throws if audio is blocked.
 *
 * Music: dual-deck 4-voice crossfading analog pads gliding through composed
 * chord progressions, curated motifs performed by 5 procedural instruments
 * (horn, pluck, FM bell, choir, pulse) through a warm lowpassed space reverb
 * and stereo ping-pong delay, plus a multi-layered adaptive combat score keyed
 * to the active faction's root and chord progression.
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
const REVERB_SECONDS = 3.0;
const REVERB_GAIN = 0.62;
const PHRASE_LOOKAHEAD = 0.2; // s of schedule-ahead horizon
const NOISE_BUFFER_SECONDS = 0.35;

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
const MAX_SFX_VOICES = 18;

// Sparse station-ambience clank spec (module-scope: no per-frame alloc).
const CLANK = ['square', 300, 300, 0.05, 0.03, 800, 0];
const DOCKED_HUM_GAIN = 0.02; // pad-level station hum
const VOL_TC = 0.05; // master-volume retarget time constant (s)
const MUSIC_BUS_TRIM = 0.55; // -5.2 dB headroom so music leaves space for weapon/combat SFX
const EFFECTS_BUS_BOOST = 2.8; // +8.9 dB so legacy SFX cues punch cleanly over the score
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

function scaledBusGain(name, ch) {
  if (name === 'music') return ch * MUSIC_BUS_TRIM;
  if (name === 'effects') return ch * EFFECTS_BUS_BOOST;
  return ch;
}

function safeFreq(hz) {
  return typeof hz === 'number' && Number.isFinite(hz) && hz >= 10 ? hz : 10;
}

function safeDisconnect(node) {
  try { node?.disconnect?.(); } catch { /* ignore */ }
}

export function initSong(ctx) {
  let ac = null;
  let master = null;
  let limiter = null;
  let analyser = null;
  let analyserBuf = null;
  let pauseGain = null;
  let convolver = null;
  let noiseBuffer = null;
  let buses = null; // { music, effects, voice, ui } GainNodes → master
  let busWet = null; // parallel sends → convolver; same gain as buses so tails follow the channel without wetting dry sources on that bus
  let musicDelaySend = null; // GainNode feeding stereo ping-pong space delay → buses.music + busWet.music
  let voiceDelaySend = null; // GainNode feeding stereo shimmer echo → buses.voice + busWet.voice
  let padDecks = null; // [deck0, deck1] dual-deck 4-voice crossfading analog pads
  let combatBed = null; // persistent adaptive combat tension bed
  let miningBed = null; // persistent continuous mining laser resonator
  let humGain = null; // station ambience level (0 when undocked)
  let unlocked = false;
  let failed = false;
  let mood = 'serene';
  let nextPhraseAt = 0;
  let answering = false; // songShift consumed: the dark hums back (§29)
  let deepened = false; // songShift{reason:'deepening'} consumed: the dark leads (§29)
  let answered = false; // songShift{reason:'aftermath'} consumed: the rim's last word (wave 11)
  let dockedOn = false;
  let pausedOn = !!(ctx?.flags?.paused);
  let reducedMotionOn = !!(ctx?.settings?.reducedMotion);
  let nextClankAt = 0;
  let lastNpcFireAt = -99;
  let lastNpcHitAt = -99;

  // Per-weapon SFX, mining laser, and Living Ship voice telemetry.
  let activeSfxVoices = 0;
  const lastFireByFamily = Object.create(null);
  const fireCounts = Object.create(null);
  const impactCounts = Object.create(null);
  let lastFireFamily = '';
  let lastImpactKind = '';
  let miningMode = 'off';
  let miningTier = 1;
  let nextMiningPulseAt = 0;
  let lastMineEventAt = -99;
  let lastMiningGain = -1;
  let livingVoiceCount = 0;
  let currentVoiceInfo = resolveLivingVoiceProfile(ctx);

  // Faction music state (tracked headlessly & synced to WebAudio when unlocked).
  const initialInfo = factionThemeFor(ctx);
  let activeSystemId = initialInfo.systemId;
  let activeFaction = initialInfo.faction;
  let activeTheme = initialInfo.theme;
  let activeBand = initialInfo.band;
  let activeSongGapMult = initialInfo.songGapMult;
  let activeDeck = 0;
  let chordIndex = 0;
  let nextChordAt = 0;
  let motifIndex = 0;
  let crossfadeCount = 0;
  let factionPhraseCount = 0;
  let nextFactionPhraseAt = 0;
  let nextFactionPhraseGap = initialFactionPhraseDelay(activeBand);
  let lastPadTargetGain = -1;
  let lastCombatRoot = -1;
  let lastCombatGain = -1;
  let lastCombatFilterHz = -1;
  let syncedAudioReady = false;

  // Adaptive combat score state.
  const combatTracker = createCombatTracker();
  let nextCombatStepAt = 0;
  let combatStepIndex = 0;
  let combatBarCount = 0;
  let combatStepCount = 0;

  // Cached mixer state for diagnostics.
  let curMasterGain = MASTER_GAIN * channelVol(ctx?.settings ? (ctx.settings?.muted ? 0 : (ctx.settings?.masterVolume ?? 1)) : 1);
  let curMusicBusGain = channelVol(ctx?.settings?.musicVolume);
  let curMuted = !!(ctx?.settings?.muted);

  function computePadTargetGain() {
    const base = activeTheme.pad.gain * bandPadScale(activeBand);
    const dockScale = dockedOn ? 0.52 : 1.0;
    const combatDuck = Math.max(0.24, 1 - combatTracker.intensity * 0.72);
    const rmScale = reducedMotionOn ? 0.85 : 1.0;
    return base * dockScale * combatDuck * rmScale;
  }

  function chordDurationSec() {
    const beatSec = 60 / (activeTheme.bpm || 75);
    return (activeTheme.chordBeats || 8) * beatSec * (1 + activeBand * 0.25);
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

  /** Route a music instrument/pad node through music bus, optional reverb wet, and optional stereo space delay. */
  function routeMusic(node, wet, delayAmount) {
    route(node, 'music', wet);
    if (delayAmount && musicDelaySend) {
      if (delayAmount >= 0.99) {
        node.connect(musicDelaySend);
      } else {
        const send = ac.createGain();
        send.gain.value = delayAmount;
        node.connect(send);
        send.connect(musicDelaySend);
        return send;
      }
    }
    return null;
  }

  function makePanner(panValue) {
    if (typeof ac?.createStereoPanner !== 'function') return null;
    const panner = ac.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, panValue || 0));
    return panner;
  }

  function buildPingPongDelay() {
    if (typeof ac?.createDelay !== 'function') return null;
    const sendBus = ac.createGain();
    sendBus.gain.value = 0.28;

    const delayL = ac.createDelay(2.0);
    const delayR = ac.createDelay(2.0);
    delayL.delayTime.value = 0.375;
    delayR.delayTime.value = 0.52;

    const filterL = ac.createBiquadFilter();
    filterL.type = 'lowpass';
    filterL.frequency.value = 1550;
    const filterR = ac.createBiquadFilter();
    filterR.type = 'lowpass';
    filterR.frequency.value = 1350;

    const fbLtoR = ac.createGain();
    fbLtoR.gain.value = 0.34;
    const fbRtoL = ac.createGain();
    fbRtoL.gain.value = 0.32;

    sendBus.connect(delayL);
    delayL.connect(filterL);
    filterL.connect(fbLtoR);
    fbLtoR.connect(delayR);
    delayR.connect(filterR);
    filterR.connect(fbRtoL);
    fbRtoL.connect(delayL);

    const panL = makePanner(-0.65);
    const panR = makePanner(0.65);
    if (panL && panR) {
      filterL.connect(panL);
      filterR.connect(panR);
      route(panL, 'music', true);
      route(panR, 'music', true);
    } else {
      route(filterL, 'music', true);
      route(filterR, 'music', true);
    }
    return sendBus;
  }

  function buildVoiceShimmerDelay() {
    if (typeof ac?.createDelay !== 'function') return null;
    const sendBus = ac.createGain();
    sendBus.gain.value = 0.34;

    const dL = ac.createDelay(2.0);
    const dR = ac.createDelay(2.0);
    dL.delayTime.value = 0.42;
    dR.delayTime.value = 0.61;

    const lpL = ac.createBiquadFilter();
    lpL.type = 'lowpass';
    lpL.frequency.value = 2100;
    const lpR = ac.createBiquadFilter();
    lpR.type = 'lowpass';
    lpR.frequency.value = 1850;

    const fbLR = ac.createGain();
    fbLR.gain.value = 0.38;
    const fbRL = ac.createGain();
    fbRL.gain.value = 0.36;

    sendBus.connect(dL);
    dL.connect(lpL);
    lpL.connect(fbLR);
    fbLR.connect(dR);
    dR.connect(lpR);
    lpR.connect(fbRL);
    fbRL.connect(dL);

    const pL = makePanner(-0.55);
    const pR = makePanner(0.55);
    if (pL && pR) {
      lpL.connect(pL);
      lpR.connect(pR);
      route(pL, 'voice', true);
      route(pR, 'voice', true);
    } else {
      route(lpL, 'voice', true);
      route(lpR, 'voice', true);
    }
    return sendBus;
  }

  function routeVoice(node, wet, delayAmt) {
    route(node, 'voice', wet);
    if (delayAmt && voiceDelaySend) {
      const send = ac.createGain();
      send.gain.value = delayAmt;
      node.connect(send);
      send.connect(voiceDelaySend);
      return send;
    }
    return null;
  }

  function makePadDeck() {
    const gain = ac.createGain();
    gain.gain.value = 0;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = activeTheme.pad.lpfHz;
    filter.Q.value = activeTheme.pad.lpfQ;

    const oscSub = ac.createOscillator();
    const oscL = ac.createOscillator();
    const oscR = ac.createOscillator();
    const oscColor = ac.createOscillator();
    const lfo = ac.createOscillator();

    lfo.type = 'sine';
    lfo.frequency.value = activeTheme.pad.lfoRate;
    const lfoGain = ac.createGain();
    lfoGain.gain.value = reducedMotionOn ? 0 : activeTheme.pad.lfoDepth;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const gainSub = ac.createGain();
    gainSub.gain.value = 0.45;
    const gainL = ac.createGain();
    gainL.gain.value = 0.48;
    const gainR = ac.createGain();
    gainR.gain.value = 0.48;
    const gainColor = ac.createGain();
    gainColor.gain.value = 0.28;

    oscSub.connect(gainSub);
    gainSub.connect(filter);

    const panL = makePanner(-0.35);
    const panR = makePanner(0.35);
    if (panL && panR) {
      oscL.connect(gainL);
      gainL.connect(panL);
      panL.connect(filter);
      oscR.connect(gainR);
      gainR.connect(panR);
      panR.connect(filter);
    } else {
      oscL.connect(gainL);
      gainL.connect(filter);
      oscR.connect(gainR);
      gainR.connect(filter);
    }

    oscColor.connect(gainColor);
    gainColor.connect(filter);

    filter.connect(gain);
    routeMusic(gain, true, 0);

    oscSub.start();
    oscL.start();
    oscR.start();
    oscColor.start();
    lfo.start();

    return { oscSub, oscL, oscR, oscColor, lfo, lfoGain, filter, gain };
  }

  function retuneDeckChord(deck, theme, cIdx, t, glideTc) {
    if (!deck || !ac) return;
    const chord = theme.chords[cIdx % theme.chords.length] || [1, 2, 3, 4];
    const f0 = safeFreq(theme.rootHz * chord[0]);
    const f1 = safeFreq(theme.rootHz * chord[1]);
    const f2 = safeFreq(theme.rootHz * chord[2]);
    const f3 = safeFreq(theme.rootHz * chord[3]);
    try {
      if (glideTc > 0) {
        deck.oscSub.frequency.setTargetAtTime(f0, t, glideTc);
        deck.oscL.frequency.setTargetAtTime(f1, t, glideTc);
        deck.oscR.frequency.setTargetAtTime(f2, t, glideTc);
        deck.oscColor.frequency.setTargetAtTime(f3, t, glideTc);
      } else {
        deck.oscSub.frequency.setValueAtTime(f0, t);
        deck.oscL.frequency.setValueAtTime(f1, t);
        deck.oscR.frequency.setValueAtTime(f2, t);
        deck.oscColor.frequency.setValueAtTime(f3, t);
      }
    } catch {
      /* audio must never throw */
    }
  }

  function applyThemeToDeck(deck, theme, t, cIdx = 0) {
    if (!deck || !ac) return;
    const p = theme.pad;
    try {
      deck.oscSub.type = 'sine';
      deck.oscL.type = p.oscAType;
      deck.oscR.type = p.oscBType;
      deck.oscColor.type = p.oscCType;
      deck.oscL.detune.setValueAtTime(-6 + (p.detuneC || 0) * 0.3, t);
      deck.oscR.detune.setValueAtTime(6 + (p.detuneB || 0) * 0.3, t);
      deck.oscColor.detune.setValueAtTime(p.detuneC || 0, t);
      retuneDeckChord(deck, theme, cIdx, t, 0);
      deck.filter.frequency.setValueAtTime(safeFreq(p.lpfHz), t);
      deck.filter.Q.setValueAtTime(p.lpfQ, t);
      deck.lfo.frequency.setValueAtTime(Math.max(0.02, p.lfoRate), t);
      deck.lfoGain.gain.setValueAtTime(reducedMotionOn ? 0 : p.lfoDepth, t);
    } catch {
      /* audio must never throw */
    }
  }

  function crossfadeDeckAudio(theme, t, deckIdx) {
    if (!padDecks || !ac) return;
    try {
      const incoming = padDecks[deckIdx];
      const outgoing = padDecks[1 - deckIdx];
      applyThemeToDeck(incoming, theme, t, chordIndex);
      outgoing.gain.gain.setTargetAtTime(0, t, 0.85);
      const target = computePadTargetGain();
      incoming.gain.gain.setTargetAtTime(target, t, 0.85);
      lastPadTargetGain = target;
    } catch {
      /* audio must never throw */
    }
  }

  function syncAudioStateToWebAudio(t) {
    if (!unlocked || !ac) return;
    try {
      const vol = MASTER_GAIN * channelVol(ctx?.settings ? (ctx.settings?.muted ? 0 : (ctx.settings?.masterVolume ?? 1)) : 1);
      curMasterGain = vol;
      curMuted = !!(ctx?.settings?.muted);
      master.gain.setTargetAtTime(vol, t, VOL_TC);

      if (buses && busWet) {
        for (let i = 0; i < BUS_FIELDS.length; i++) {
          const name = BUS_FIELDS[i][0];
          const ch = channelVol(ctx?.settings?.[BUS_FIELDS[i][1]]);
          if (name === 'music') curMusicBusGain = ch;
          const busVal = scaledBusGain(name, ch);
          buses[name].gain.setTargetAtTime(busVal, t, VOL_TC);
          busWet[name].gain.setTargetAtTime(busVal, t, VOL_TC);
        }
      }
      if (pauseGain) {
        pauseGain.gain.setTargetAtTime(pausedOn ? 0 : 1, t, 0.04);
      }
      if (padDecks && padDecks[activeDeck]) {
        const target = computePadTargetGain();
        if (Math.abs(target - lastPadTargetGain) > 0.0005) {
          padDecks[activeDeck].gain.gain.setTargetAtTime(target, t, 0.45);
          lastPadTargetGain = target;
        }
        padDecks[activeDeck].lfoGain.gain.setTargetAtTime(
          reducedMotionOn ? 0 : activeTheme.pad.lfoDepth,
          t,
          0.3,
        );
      }
    } catch {
      /* never throw from audio bus math */
    }
  }

  function unlock() {
    if (failed) return;
    if (unlocked && ac) {
      if (ac.state === 'suspended') {
        ac.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        failed = true;
        return;
      }
      ac = new AC();

      pauseGain = ac.createGain();
      pauseGain.gain.value = pausedOn ? 0 : 1;
      pauseGain.connect(ac.destination);

      if (typeof ac.createAnalyser === 'function') {
        analyser = ac.createAnalyser();
        analyser.fftSize = 256;
        analyserBuf = new Float32Array(analyser.fftSize);
        pauseGain.connect(analyser);
      }

      master = ac.createGain();
      curMasterGain = MASTER_GAIN * channelVol(ctx?.settings ? (ctx.settings?.muted ? 0 : (ctx.settings?.masterVolume ?? 1)) : 1);
      master.gain.value = curMasterGain;

      if (typeof ac.createDynamicsCompressor === 'function') {
        limiter = ac.createDynamicsCompressor();
        limiter.threshold.value = -8;
        limiter.knee.value = 12;
        limiter.ratio.value = 6;
        limiter.attack.value = 0.005;
        limiter.release.value = 0.12;
        master.connect(limiter);
        limiter.connect(pauseGain);
      } else {
        master.connect(pauseGain);
      }

      // Warm lowpassed stereo space reverb impulse response (no metallic hiss).
      const len = Math.floor(ac.sampleRate * REVERB_SECONDS);
      const preDelay = Math.max(1, Math.floor(ac.sampleRate * 0.025));
      const ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const frac = i / len;
          const alpha = 0.35 - 0.31 * frac;
          const white = Math.random() * 2 - 1;
          lp += alpha * (white - lp);
          const pre = i < preDelay ? i / preDelay : 1;
          d[i] = lp * pre * Math.pow(1 - frac, 2.2);
        }
      }
      convolver = ac.createConvolver();
      convolver.buffer = ir;
      const wet = ac.createGain();
      wet.gain.value = REVERB_GAIN;
      convolver.connect(wet);
      wet.connect(master);

      // Shared white noise buffer for combat percussion (zero per-step alloc).
      const nLen = Math.max(64, Math.floor(ac.sampleRate * NOISE_BUFFER_SECONDS));
      noiseBuffer = ac.createBuffer(1, nLen, ac.sampleRate);
      const nData = noiseBuffer.getChannelData(0);
      for (let i = 0; i < nLen; i++) {
        nData[i] = Math.random() * 2 - 1;
      }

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
        const ch = channelVol(ctx?.settings?.[field]);
        if (name === 'music') curMusicBusGain = ch;
        const busVal = scaledBusGain(name, ch);
        buses[name].gain.value = busVal;
        buses[name].connect(master);
        busWet[name].gain.value = busVal;
        busWet[name].connect(convolver);
      }

      musicDelaySend = buildPingPongDelay();
      voiceDelaySend = buildVoiceShimmerDelay();

      // Dual-deck 4-voice crossfading faction ambient pads (built once — zero per-frame alloc).
      padDecks = [makePadDeck(), makePadDeck()];
      const t0 = ac.currentTime;
      applyThemeToDeck(padDecks[activeDeck], activeTheme, t0, chordIndex);
      const initPadGain = computePadTargetGain();
      padDecks[activeDeck].gain.gain.value = initPadGain;
      padDecks[1 - activeDeck].gain.gain.value = 0;
      lastPadTargetGain = initPadGain;
      nextChordAt = t0 + chordDurationSec();

      // Persistent adaptive combat bed (built once — zero per-frame alloc).
      const cbFilter = ac.createBiquadFilter();
      cbFilter.type = 'lowpass';
      cbFilter.frequency.value = 210;
      cbFilter.Q.value = 1.2;
      const cbLfo = ac.createOscillator();
      cbLfo.type = 'sine';
      cbLfo.frequency.value = 1.8;
      const cbLfoGain = ac.createGain();
      cbLfoGain.gain.value = reducedMotionOn ? 0 : 75;
      cbLfo.connect(cbLfoGain);
      cbLfoGain.connect(cbFilter.frequency);

      const cbGain = ac.createGain();
      cbGain.gain.value = 0;
      const cbOscA = ac.createOscillator();
      cbOscA.type = 'sawtooth';
      cbOscA.frequency.value = safeFreq(activeTheme.combat.rootHz);
      const cbOscB = ac.createOscillator();
      cbOscB.type = 'sine';
      cbOscB.frequency.value = safeFreq(activeTheme.combat.rootHz * 0.5);
      const cbGainB = ac.createGain();
      cbGainB.gain.value = 0.75;
      cbOscA.connect(cbFilter);
      cbOscB.connect(cbGainB);
      cbGainB.connect(cbFilter);
      cbFilter.connect(cbGain);
      routeMusic(cbGain, true, 0);
      cbOscA.start();
      cbOscB.start();
      cbLfo.start();
      combatBed = { oscA: cbOscA, oscB: cbOscB, filter: cbFilter, lfo: cbLfo, lfoGain: cbLfoGain, gain: cbGain };
      lastCombatRoot = activeTheme.combat.rootHz;
      lastCombatGain = 0;
      lastCombatFilterHz = 210;

      // Station ambience: soft filtered hum, level rides ctx.flags.docked.
      const humFilter = ac.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 400;
      humGain = ac.createGain();
      humGain.gain.value = dockedOn ? DOCKED_HUM_GAIN : 0;
      const humOsc = ac.createOscillator();
      humOsc.type = 'triangle';
      humOsc.frequency.value = 110;
      humOsc.connect(humFilter);
      humFilter.connect(humGain);
      route(humGain, 'music', false);
      humOsc.start();

      // Persistent continuous mining laser resonator (built once — zero per-frame alloc).
      const mFilter = ac.createBiquadFilter();
      mFilter.type = 'bandpass';
      mFilter.frequency.value = 680;
      mFilter.Q.value = 1.8;
      const mLfo = ac.createOscillator();
      mLfo.type = 'sine';
      mLfo.frequency.value = 14;
      const mLfoGain = ac.createGain();
      mLfoGain.gain.value = reducedMotionOn ? 0 : 90;
      mLfo.connect(mLfoGain);
      mLfoGain.connect(mFilter.frequency);
      const mGain = ac.createGain();
      mGain.gain.value = 0;
      const mOscA = ac.createOscillator();
      mOscA.type = 'sawtooth';
      mOscA.frequency.value = 165;
      const mOscB = ac.createOscillator();
      mOscB.type = 'triangle';
      mOscB.frequency.value = 330;
      const mGainB = ac.createGain();
      mGainB.gain.value = 0.55;
      mOscA.connect(mFilter);
      mOscB.connect(mGainB);
      mGainB.connect(mFilter);
      mFilter.connect(mGain);
      route(mGain, 'effects', false);
      mOscA.start();
      mOscB.start();
      mLfo.start();
      miningBed = { oscA: mOscA, oscB: mOscB, filter: mFilter, lfo: mLfo, lfoGain: mLfoGain, gain: mGain };

      if (ac.state === 'suspended') ac.resume().catch(() => {});
      unlocked = true;
      syncedAudioReady = ac.state === 'running';
    } catch {
      failed = true; // audio unavailable: game must run silent, never crash
      ac = null;
    }
  }
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('pointerup', unlock, true);
  window.addEventListener('click', unlock, true);

  /** One whalesong note: 3 detuned voices through lowpass into voice bus+reverb. */
  function voice(freq, t, dur, p) {
    try {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, p.gain), t + dur * 0.4); // slow swell
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      lp.Q.value = 0.5;
      g.connect(lp);
      route(lp, 'voice', true);

      const o1 = ac.createOscillator(); // warm fundamental
      o1.type = 'sine';
      o1.frequency.setValueAtTime(safeFreq(freq), t);
      const o2 = ac.createOscillator(); // slightly detuned body
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(safeFreq(freq), t);
      o2.detune.value = -6;
      const o3 = ac.createOscillator(); // soft octave sheen
      o3.type = 'sine';
      o3.frequency.setValueAtTime(safeFreq(freq * 2), t);
      o3.detune.value = 5;
      const g2 = ac.createGain();
      g2.gain.value = 0.4;
      const g3 = ac.createGain();
      g3.gain.value = 0.25;

      if (p.fall < 1) {
        // pained: strained slow fall within the note
        o1.frequency.exponentialRampToValueAtTime(safeFreq(freq * p.fall), t + dur);
        o2.frequency.exponentialRampToValueAtTime(safeFreq(freq * p.fall), t + dur);
        o3.frequency.exponentialRampToValueAtTime(safeFreq(freq * 2 * p.fall), t + dur);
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
      o1.onended = () => {
        safeDisconnect(o1);
        safeDisconnect(o2);
        safeDisconnect(o3);
        safeDisconnect(g2);
        safeDisconnect(g3);
        safeDisconnect(g);
        safeDisconnect(lp);
      };
      o1.start(t);
      o2.start(t);
      o3.start(t);
      o1.stop(end);
      o2.stop(end);
      o3.stop(end);
    } catch {
      /* audio must never crash a frame */
    }
  }

  // Reused params for the answer/deep voices (mutated at schedule time — no alloc).
  const ANSWER_P = { gain: 0, vibRate: 0, vibDepth: 0, fall: 1 };
  const DEEP_P = { gain: 0, vibRate: 0, vibDepth: 0, fall: 1 };
  const AFTER_P = { gain: 0, vibRate: 0, vibDepth: 0, fall: 1 };

  /** Haunting Living Ship voices gated by isLivingPlayerHull(ctx), plus §29 mystery echoes. */
  const MOOD_PITCH_MULT = { serene: 1.0, keen: 1.06, anxious: 1.14, pained: 0.86, feral: 0.96 };

  function playCetaceanGlide(freq0, freq1, t, dur, gain, detuneCents, formantHz, fmRatio, wetAmt, delayAmt, pan) {
    try {
      const f0 = safeFreq(freq0);
      const f1 = safeFreq(freq1);
      const safeDur = Math.max(0.35, dur);
      const peak = Math.max(0.0005, gain);

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + safeDur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      const filt = ac.createBiquadFilter();
      filt.type = formantHz > 0 ? 'bandpass' : 'lowpass';
      filt.frequency.setValueAtTime(formantHz > 0 ? safeFreq(formantHz) : 1800, t);
      filt.Q.value = formantHz > 0 ? 1.8 : 0.7;
      if (formantHz > 0) {
        filt.frequency.exponentialRampToValueAtTime(safeFreq(formantHz * 1.35), t + safeDur * 0.6);
      }

      const o1 = ac.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(f0, t);
      o1.frequency.exponentialRampToValueAtTime(f1, t + safeDur);

      const o2 = ac.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(f0, t);
      o2.frequency.exponentialRampToValueAtTime(f1, t + safeDur);
      o2.detune.setValueAtTime(detuneCents || 6, t);

      const g2 = ac.createGain();
      g2.gain.value = 0.36;

      let mod = null;
      let modGain = null;
      if (fmRatio > 0) {
        mod = ac.createOscillator();
        mod.type = 'sine';
        mod.frequency.setValueAtTime(safeFreq(f0 * fmRatio), t);
        modGain = ac.createGain();
        modGain.gain.setValueAtTime(f0 * 0.45, t);
        modGain.gain.exponentialRampToValueAtTime(0.01, t + safeDur * 0.85);
        mod.connect(modGain);
        modGain.connect(o1.frequency);
      }

      o1.connect(filt);
      o2.connect(g2);
      g2.connect(filt);
      filt.connect(g);

      const panner = makePanner(pan);
      let out = g;
      if (panner) {
        g.connect(panner);
        out = panner;
      }
      const send = routeVoice(out, wetAmt > 0.2, delayAmt);
      const end = t + safeDur + 0.08;
      o1.onended = () => {
        safeDisconnect(o1);
        safeDisconnect(o2);
        safeDisconnect(g2);
        if (mod) safeDisconnect(mod);
        if (modGain) safeDisconnect(modGain);
        safeDisconnect(filt);
        safeDisconnect(g);
        if (panner) safeDisconnect(panner);
        if (send) safeDisconnect(send);
      };
      o1.start(t);
      o2.start(t);
      if (mod) {
        mod.start(t);
        mod.stop(end);
      }
      o1.stop(end);
      o2.stop(end);
    } catch {
      /* never crash */
    }
  }

  function playEcholocationClicks(t, count, rateHz, clickHz, gain) {
    const gap = 1 / Math.max(6, rateHz || 20);
    for (let i = 0; i < count; i++) {
      const ct = t + i * gap;
      try {
        const o = ac.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(safeFreq(clickHz * (0.94 + Math.random() * 0.14)), ct);
        o.frequency.exponentialRampToValueAtTime(safeFreq(clickHz * 0.45), ct + 0.022);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(safeFreq(clickHz), ct);
        bp.Q.value = 3.2;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, ct);
        g.gain.linearRampToValueAtTime(Math.max(0.0005, gain), ct + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, ct + 0.024);
        o.connect(bp);
        bp.connect(g);
        const send = routeVoice(g, true, 0.35);
        o.onended = () => {
          safeDisconnect(o);
          safeDisconnect(bp);
          safeDisconnect(g);
          if (send) safeDisconnect(send);
        };
        o.start(ct);
        o.stop(ct + 0.035);
      } catch {
        /* ignore */
      }
    }
  }

  /** Living-ship phrase scheduler: distinct by 6 hull classes × 2 lineages, gated on living hulls. */
  function schedulePhrase(t, info) {
    const vInfo = info || currentVoiceInfo;
    const p = MOOD_SONG[mood] || MOOD_SONG.serene;

    if (vInfo.living && vInfo.profile && vInfo.coloring) {
      const prof = vInfo.profile;
      const col = vInfo.coloring;
      const pitchMult = col.pitchMult
        * (vInfo.burner ? 1.12 : 1.0)
        * (MOOD_PITCH_MULT[vInfo.mood] ?? 1.0);
      const base = prof.baseHz * pitchMult;
      const dur = prof.dur[0] + Math.random() * (prof.dur[1] - prof.dur[0]);
      const rmDetune = reducedMotionOn ? 0 : col.detuneCents;
      const g = prof.gain * (vInfo.burner ? 1.15 : 1.0) * (dockedOn ? 0.65 : 1.0);
      const ratios = prof.glideRatios || prof.chordRatios || [1, 1.5];

      if (prof.style === 'dolphinWhistle') {
        playEcholocationClicks(t, 6 + ((Math.random() * 5) | 0), prof.clickRate, prof.clickHz * col.pitchMult, g * 0.42);
        const r0 = ratios[(Math.random() * ratios.length) | 0];
        const r1 = ratios[(Math.random() * ratios.length) | 0];
        playCetaceanGlide(base * r0, base * r1 * 1.15, t + 0.14, dur * 0.72, g, rmDetune, 0, 1.5 * col.fmRatioMult, col.shimmerWet, 0.48, -0.22);
        playCetaceanGlide(base * r1, base * 1.25, t + dur * 0.55, dur * 0.65, g * 0.72, -rmDetune, 0, 2.0 * col.fmRatioMult, col.shimmerWet, 0.55, 0.24);
      } else if (prof.style === 'orcaSweep') {
        playEcholocationClicks(t, 4 + ((Math.random() * 3) | 0), prof.clickRate, prof.clickHz * col.pitchMult, g * 0.36);
        const r0 = ratios[(Math.random() * ratios.length) | 0];
        playCetaceanGlide(base * r0, base * r0 * 0.78, t + 0.08, dur * 0.85, g, rmDetune, 0, 1.25 * col.fmRatioMult, col.shimmerWet, 0.5, -0.2);
        playCetaceanGlide(base * 1.5 * col.harmonicRatios[1] * 0.67, base * 1.12, t + dur * 0.45, dur * 0.7, g * 0.65, -rmDetune, 0, 0, col.shimmerWet, 0.42, 0.2);
      } else if (prof.style === 'squidTrill') {
        const r0 = ratios[(Math.random() * ratios.length) | 0];
        playCetaceanGlide(base * r0, base * r0 * 1.38, t, dur * 0.85, g * 0.9, rmDetune, 0, prof.fmRatio * col.fmRatioMult, col.shimmerWet, 0.58, -0.28);
        playCetaceanGlide(base * r0 * col.harmonicRatios[1], base * r0 * 0.9, t + 0.22, dur * 0.75, g * 0.65, -rmDetune, 0, prof.fmRatio * 1.2, col.shimmerWet, 0.62, 0.28);
      } else if (prof.style === 'humpbackMoan') {
        const r0 = ratios[(Math.random() * ratios.length) | 0];
        playCetaceanGlide(base * r0, base * r0 * 0.84, t, dur, g, rmDetune, prof.formantHz, 0, col.shimmerWet, 0.52, -0.15);
        playCetaceanGlide(base * col.harmonicRatios[1], base * col.harmonicRatios[1] * 0.92, t + dur * 0.35, dur * 0.8, g * 0.55, -rmDetune, prof.formantHz * 1.4, 0, col.shimmerWet, 0.48, 0.18);
      } else if (prof.style === 'blueWhaleAbyss') {
        const r0 = ratios[(Math.random() * ratios.length) | 0];
        playCetaceanGlide(base * r0, base * r0 * 0.8, t, dur, g, rmDetune, prof.formantHz, 0, col.shimmerWet, 0.6, 0);
        playCetaceanGlide(base * 2, base * 1.5, t + dur * 0.28, dur * 0.78, g * 0.45, rmDetune * 1.2, prof.formantHz * 1.6, 0, col.shimmerWet, 0.55, 0.14);
      } else {
        // frigate ('abyssalChoir')
        const cRatios = prof.chordRatios || [1, 1.25, 1.5, 1.875];
        for (let k = 0; k < 3; k++) {
          const cr = cRatios[k % cRatios.length] * (k === 1 ? col.harmonicRatios[1] * 0.67 : 1);
          playCetaceanGlide(base * cr, base * cr * (k === 2 ? 1.12 : 0.92), t + k * 0.25, dur * 0.92, g * (k === 0 ? 0.82 : 0.48), (k - 1) * rmDetune, prof.formantHz, k === 2 ? 1.5 * col.fmRatioMult : 0, col.shimmerWet, 0.58, (k - 1) * 0.26);
        }
      }
      livingVoiceCount++;
    }

    // §29 mystery echoes (preserved even on built hulls as external deep-rim answer voices).
    const mysteryBase = (vInfo.living && vInfo.profile) ? vInfo.profile.baseHz : p.base;
    if (answering) {
      ANSWER_P.gain = p.gain * 0.35;
      const dur = p.dur[0] + Math.random() * (p.dur[1] - p.dur[0]);
      voice(mysteryBase * 1.5, t + 2.5 + Math.random() * 1.5, dur, ANSWER_P);
    }
    if (deepened) {
      DEEP_P.gain = p.gain * 0.3;
      const dur = p.dur[0] + Math.random() * (p.dur[1] - p.dur[0]);
      voice((mysteryBase * 2) / 3, t + 1.0 + Math.random() * 1.5, dur, DEEP_P);
    }
    if (answered) {
      AFTER_P.gain = p.gain * 0.2;
      const dur = p.dur[0] + Math.random() * (p.dur[1] - p.dur[0]);
      voice(mysteryBase * 2, t + 4 + Math.random() * 2, dur, AFTER_P);
    }
  }

  // ---- 5 Cinematic Procedural Instrument Synthesizers ----

  /** Warm acoustic pluck / harp / Rhodes tone with dynamic VCF pluck sweep. */
  function playPluck(freq, t, dur, gain, pan) {
    try {
      const f0 = safeFreq(freq);
      const safeDur = Math.max(0.18, dur);
      const peak = Math.max(0.0005, gain);

      const o1 = ac.createOscillator();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(f0, t);
      const o2 = ac.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(safeFreq(f0 * 2), t);
      const g2 = ac.createGain();
      g2.gain.value = 0.22;

      const vcf = ac.createBiquadFilter();
      vcf.type = 'lowpass';
      vcf.Q.value = 1.1;
      vcf.frequency.setValueAtTime(Math.min(4800, f0 * 6.5), t);
      vcf.frequency.exponentialRampToValueAtTime(Math.max(180, f0 * 1.4), t + Math.min(0.24, safeDur * 0.45));

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      o1.connect(vcf);
      o2.connect(g2);
      g2.connect(vcf);
      vcf.connect(g);

      const panner = makePanner(pan);
      let out = g;
      if (panner) {
        g.connect(panner);
        out = panner;
      }
      const send = routeMusic(out, true, 0.45);
      const end = t + safeDur + 0.05;
      o1.onended = () => {
        safeDisconnect(o1);
        safeDisconnect(o2);
        safeDisconnect(g2);
        safeDisconnect(vcf);
        safeDisconnect(g);
        if (panner) safeDisconnect(panner);
        if (send) safeDisconnect(send);
      };
      o1.start(t);
      o2.start(t);
      o1.stop(end);
      o2.stop(end);
    } catch {
      /* never crash */
    }
  }

  /** Vangelis / Zimmer warm French horn / cinematic brass swell with VCF bloom. */
  function playHorn(freq, t, dur, gain, pan) {
    try {
      const f0 = safeFreq(freq);
      const safeDur = Math.max(0.35, dur);
      const peak = Math.max(0.0005, gain);
      const attack = Math.min(0.35, safeDur * 0.35);
      const releaseAt = Math.max(attack + 0.02, safeDur * 0.72);

      const o1 = ac.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.setValueAtTime(f0, t);
      o1.detune.setValueAtTime(-5, t);
      const o2 = ac.createOscillator();
      o2.type = 'sawtooth';
      o2.frequency.setValueAtTime(f0, t);
      o2.detune.setValueAtTime(5, t);
      const o3 = ac.createOscillator();
      o3.type = 'triangle';
      o3.frequency.setValueAtTime(f0, t);
      const g3 = ac.createGain();
      g3.gain.value = 0.5;

      let vib = null;
      let vg = null;
      if (!reducedMotionOn && safeDur > 0.7) {
        vib = ac.createOscillator();
        vib.type = 'sine';
        vib.frequency.value = 4.5;
        vg = ac.createGain();
        vg.gain.setValueAtTime(0, t);
        vg.gain.linearRampToValueAtTime(7, t + attack + 0.25);
        vib.connect(vg);
        vg.connect(o1.detune);
        vg.connect(o2.detune);
      }

      const vcf = ac.createBiquadFilter();
      vcf.type = 'lowpass';
      vcf.Q.value = 0.9;
      vcf.frequency.setValueAtTime(240, t);
      vcf.frequency.exponentialRampToValueAtTime(Math.min(1800, f0 * 4.2), t + attack);
      vcf.frequency.exponentialRampToValueAtTime(320, t + safeDur);

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * 0.78, t + attack);
      g.gain.setValueAtTime(peak * 0.7, t + releaseAt);
      g.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      o1.connect(vcf);
      o2.connect(vcf);
      o3.connect(g3);
      g3.connect(vcf);
      vcf.connect(g);

      const panner = makePanner(pan);
      let out = g;
      if (panner) {
        g.connect(panner);
        out = panner;
      }
      const send = routeMusic(out, true, 0.25);
      const end = t + safeDur + 0.06;
      o1.onended = () => {
        safeDisconnect(o1);
        safeDisconnect(o2);
        safeDisconnect(o3);
        safeDisconnect(g3);
        if (vib) safeDisconnect(vib);
        if (vg) safeDisconnect(vg);
        safeDisconnect(vcf);
        safeDisconnect(g);
        if (panner) safeDisconnect(panner);
        if (send) safeDisconnect(send);
      };
      o1.start(t);
      o2.start(t);
      o3.start(t);
      if (vib) {
        vib.start(t);
        vib.stop(end);
      }
      o1.stop(end);
      o2.stop(end);
      o3.stop(end);
    } catch {
      /* never crash */
    }
  }

  /** 2-operator FM celesta / glass harp / xenharmonic crystal bell. */
  function playBell(freq, t, dur, gain, pan, fmRatio) {
    try {
      const f0 = safeFreq(freq);
      const safeDur = Math.max(0.35, dur);
      const peak = Math.max(0.0005, gain);
      const ratio = fmRatio || 2.0;

      const carrier = ac.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(f0, t);

      const mod = ac.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(safeFreq(f0 * ratio), t);

      const modGain = ac.createGain();
      modGain.gain.setValueAtTime(f0 * 1.35, t);
      modGain.gain.exponentialRampToValueAtTime(0.001, t + Math.min(0.32, safeDur * 0.45));
      mod.connect(modGain);
      modGain.connect(carrier.frequency);

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);
      carrier.connect(g);

      const panner = makePanner(pan);
      let out = g;
      if (panner) {
        g.connect(panner);
        out = panner;
      }
      const send = routeMusic(out, true, 0.55);
      const end = t + safeDur + 0.06;
      carrier.onended = () => {
        safeDisconnect(mod);
        safeDisconnect(modGain);
        safeDisconnect(carrier);
        safeDisconnect(g);
        if (panner) safeDisconnect(panner);
        if (send) safeDisconnect(send);
      };
      mod.start(t);
      carrier.start(t);
      mod.stop(end);
      carrier.stop(end);
    } catch {
      /* never crash */
    }
  }

  /** Formant-filtered space-cathedral choir / sacred organ swell. */
  function playChoir(freq, t, dur, gain, pan) {
    try {
      const f0 = safeFreq(freq);
      const safeDur = Math.max(0.8, dur);
      const peak = Math.max(0.0005, gain);
      const attack = Math.min(0.55, safeDur * 0.36);
      const releaseAt = Math.max(attack + 0.05, safeDur * 0.65);

      const o1 = ac.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.setValueAtTime(f0, t);
      o1.detune.setValueAtTime(-4, t);
      const o2 = ac.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(f0, t);
      o2.detune.setValueAtTime(4, t);

      const bp1 = ac.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.setValueAtTime(420, t);
      bp1.Q.value = 3.2;

      const bp2 = ac.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.setValueAtTime(920, t);
      bp2.Q.value = 3.8;

      const warmLp = ac.createBiquadFilter();
      warmLp.type = 'lowpass';
      warmLp.frequency.setValueAtTime(340, t);

      const mix = ac.createGain();
      mix.gain.value = 0.72;
      o1.connect(bp1);
      o2.connect(bp1);
      o1.connect(bp2);
      o2.connect(bp2);
      o2.connect(warmLp);
      bp1.connect(mix);
      bp2.connect(mix);
      warmLp.connect(mix);

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.setValueAtTime(peak * 0.85, t + releaseAt);
      g.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);
      mix.connect(g);

      const panner = makePanner(pan);
      let out = g;
      if (panner) {
        g.connect(panner);
        out = panner;
      }
      const send = routeMusic(out, true, 0.3);
      const end = t + safeDur + 0.06;
      o1.onended = () => {
        safeDisconnect(o1);
        safeDisconnect(o2);
        safeDisconnect(bp1);
        safeDisconnect(bp2);
        safeDisconnect(warmLp);
        safeDisconnect(mix);
        safeDisconnect(g);
        if (panner) safeDisconnect(panner);
        if (send) safeDisconnect(send);
      };
      o1.start(t);
      o2.start(t);
      o1.stop(end);
      o2.stop(end);
    } catch {
      /* never crash */
    }
  }

  /** Analog synth arpeggio / driving combat ostinato pulse with crisp VCF sweep. */
  function playPulse(freq, t, dur, gain, pan, cutoffTop) {
    try {
      const f0 = safeFreq(freq);
      const safeDur = Math.max(0.08, dur);
      const peak = Math.max(0.0005, gain);

      const o1 = ac.createOscillator();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(f0, t);
      const o2 = ac.createOscillator();
      o2.type = 'sawtooth';
      o2.frequency.setValueAtTime(f0, t);
      const g2 = ac.createGain();
      g2.gain.value = 0.35;

      const vcf = ac.createBiquadFilter();
      vcf.type = 'lowpass';
      vcf.Q.value = 1.4;
      vcf.frequency.setValueAtTime(cutoffTop || Math.min(2600, f0 * 4.5), t);
      vcf.frequency.exponentialRampToValueAtTime(Math.max(120, f0 * 1.15), t + Math.min(0.14, safeDur * 0.75));

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

      o1.connect(vcf);
      o2.connect(g2);
      g2.connect(vcf);
      vcf.connect(g);

      const panner = makePanner(pan);
      let out = g;
      if (panner) {
        g.connect(panner);
        out = panner;
      }
      const send = routeMusic(out, true, 0.42);
      const end = t + safeDur + 0.05;
      o1.onended = () => {
        safeDisconnect(o1);
        safeDisconnect(o2);
        safeDisconnect(g2);
        safeDisconnect(vcf);
        safeDisconnect(g);
        if (panner) safeDisconnect(panner);
        if (send) safeDisconnect(send);
      };
      o1.start(t);
      o2.start(t);
      o1.stop(end);
      o2.stop(end);
    } catch {
      /* never crash */
    }
  }

  /** Cinematic taiko / war drum (pitch-dropped body + lowpassed skin transient). */
  function playWarDrum(t, gain, big) {
    try {
      const peak = Math.max(0.0005, gain);
      const dur = big ? 0.28 : 0.16;
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(big ? 135 : 165, t);
      o.frequency.exponentialRampToValueAtTime(big ? 42 : 58, t + dur * 0.75);

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      routeMusic(g, true, 0);
      o.onended = () => {
        safeDisconnect(o);
        safeDisconnect(g);
      };
      o.start(t);
      o.stop(t + dur + 0.04);

      if (noiseBuffer) {
        const src = ac.createBufferSource();
        src.buffer = noiseBuffer;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(big ? 320 : 680, t);
        const ng = ac.createGain();
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.linearRampToValueAtTime(peak * 0.45, t + 0.004);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
        src.connect(lp);
        lp.connect(ng);
        routeMusic(ng, true, 0);
        src.onended = () => {
          safeDisconnect(src);
          safeDisconnect(lp);
          safeDisconnect(ng);
        };
        src.start(t);
        src.stop(t + 0.1);
      }
    } catch {
      /* never crash */
    }
  }

  /** Filtered white-noise hit reusing the shared prebuilt buffer. */
  function playCombatNoise(startAt, dur, gain, hpHz, bpHz) {
    if (!noiseBuffer) return;
    try {
      const safeDur = Math.max(0.03, Math.min(dur, NOISE_BUFFER_SECONDS));
      const src = ac.createBufferSource();
      src.buffer = noiseBuffer;
      const f = ac.createBiquadFilter();
      f.type = bpHz ? 'bandpass' : 'highpass';
      f.frequency.setValueAtTime(safeFreq(bpHz || hpHz || 1400), startAt);
      f.Q.value = bpHz ? 2.2 : 0.8;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, startAt);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), startAt + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + safeDur);
      src.connect(f);
      f.connect(g);
      routeMusic(g, true, 0);
      src.onended = () => {
        safeDisconnect(src);
        safeDisconnect(f);
        safeDisconnect(g);
      };
      src.start(startAt);
      src.stop(startAt + safeDur + 0.02);
    } catch {
      /* never crash */
    }
  }

  /** Schedule one composed melodic motif in the active faction's musical voice. */
  function scheduleFactionPhrase(t, theme) {
    const p = theme.phrase;
    const motifs = theme.motifs;
    const motif = motifs[motifIndex % motifs.length];
    motifIndex = (motifIndex + 1) % motifs.length;

    const beatSec = 60 / (theme.bpm || 76);
    const dockScale = dockedOn ? 0.55 : 1.0;
    const rmScale = reducedMotionOn ? 0.85 : 1.0;
    const baseGain = p.gain * dockScale * rmScale;

    for (let i = 0; i < motif.length; i++) {
      const note = motif[i];
      const at = t + note.beat * beatSec;
      const dur = Math.max(0.25, note.dur * beatSec);
      const freq = theme.rootHz * (p.octaveMult || 3) * note.r;
      const g = baseGain * (note.vel || 0.85);
      const pan = (i % 2 === 0 ? -0.26 : 0.26);

      if (note.voice === 'horn') {
        playHorn(freq, at, dur, g * 0.9, pan * 0.6);
      } else if (note.voice === 'bell') {
        playBell(freq, at, dur, g * 0.85, pan, p.fmRatio || 2.0);
      } else if (note.voice === 'choir') {
        playChoir(freq, at, dur, g * 1.1, pan * 0.5);
      } else if (note.voice === 'pulse') {
        playPulse(freq, at, dur, g * 0.8, pan * 1.4, p.lpfHz);
      } else {
        playPluck(freq, at, dur, g, pan);
      }
    }
  }

  const BASS_ACCENTS = [1.0, 0.45, 0.78, 0.42];

  /** Schedule one 8th-note step of the cinematic adaptive combat score. */
  function scheduleCombatStep(t, stepIdx, barCount, intensity, theme) {
    const c = theme.combat;
    const chordList = c.chords || [1];
    const chordRoot = c.rootHz * (chordList[(barCount >> 1) % chordList.length] || 1);
    const stepDur = (reducedMotionOn ? 60 : 30) / c.bpm;
    const rmScale = reducedMotionOn ? 0.75 : 1.0;

    // Update combatBed harmonic root smoothly at bar downbeat.
    if (stepIdx === 0 && combatBed && lastCombatRoot !== chordRoot) {
      lastCombatRoot = chordRoot;
      try {
        combatBed.oscA.frequency.setTargetAtTime(safeFreq(chordRoot), t, 0.25);
        combatBed.oscB.frequency.setTargetAtTime(safeFreq(chordRoot * 0.5), t, 0.25);
      } catch {
        /* ignore */
      }
    }

    // Stage 1 (alert+): analog pulsing sub-bass + cinematic taiko/war-drum.
    const velAccent = BASS_ACCENTS[stepIdx & 3];
    if (!reducedMotionOn || (stepIdx & 1) === 0) {
      const bassGain = (0.18 + intensity * 0.26) * velAccent * rmScale;
      playPulse(chordRoot, t, stepDur * 0.88, bassGain, 0, 320 + intensity * 380);
    }

    const isBigDrum = stepIdx === 0 || stepIdx === 8
      || (intensity >= 0.45 && (stepIdx === 6 || stepIdx === 14));
    if (isBigDrum) {
      playWarDrum(t, (0.58 + intensity * 0.34) * rmScale, stepIdx === 0 || stepIdx === 8);
    }

    // Stage 2 (engaged+): stereo-delayed dark synth arpeggio + tactical percussion groove.
    if (intensity >= 0.35) {
      const patIdx = c.pattern[stepIdx % c.pattern.length];
      const interval = c.intervals[patIdx % c.intervals.length] || 1;
      const arpFreq = chordRoot * 2 * interval;
      const arpGain = (0.16 + intensity * 0.16) * rmScale;
      const arpPan = (stepIdx & 1) === 0 ? -0.35 : 0.35;
      playPulse(arpFreq, t, stepDur * 0.72, arpGain, arpPan, 900 + intensity * 1200);

      if (stepIdx === 4 || stepIdx === 12) {
        playWarDrum(t, (0.36 + intensity * 0.26) * rmScale, false);
        playCombatNoise(t, 0.09, (0.16 + intensity * 0.18) * rmScale, 0, 1400);
      } else if (!reducedMotionOn && intensity >= 0.5 && (stepIdx & 1) === 1) {
        playCombatNoise(t, 0.04, (0.06 + intensity * 0.09) * rmScale, 0, 3600);
      }
    }

    // Stage 3 (critical): dramatic low-brass horn swells + turnaround war-drum fills.
    if (intensity >= 0.7) {
      if (stepIdx === 0) {
        const hornDur = stepDur * 6;
        playHorn(chordRoot * 2, t, hornDur, (0.28 + (intensity - 0.7) * 0.45) * rmScale, -0.2);
        playHorn(chordRoot * 3, t + 0.05, hornDur * 0.9, (0.18 + (intensity - 0.7) * 0.3) * rmScale, 0.25);
      } else if (!reducedMotionOn && (stepIdx === 13 || stepIdx === 15)) {
        playWarDrum(t, 0.42 * rmScale, false);
      }
    }
  }

  // ---- Per-Weapon, Impact, Mining, & Explosion SFX Engine ('effects' bus) ----

  function claimSfxVoice() {
    if (activeSfxVoices >= MAX_SFX_VOICES) return false;
    activeSfxVoices++;
    return true;
  }

  function releaseSfxVoice() {
    if (activeSfxVoices > 0) activeSfxVoices--;
  }

  function sfxOsc(type, f0, f1, dur, gain, startAt, lpfHz, hpHz, wet, fmRatio, fmDepth, isPrimary) {
    try {
      const safeDur = Math.max(0.025, dur);
      const peak = Math.max(0.0005, gain);
      const o = ac.createOscillator();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(safeFreq(f0), startAt);
      if (f1 && f1 !== f0) {
        o.frequency.exponentialRampToValueAtTime(safeFreq(f1), startAt + safeDur);
      }

      let mod = null;
      let mg = null;
      if (fmRatio > 0 && fmDepth > 0) {
        mod = ac.createOscillator();
        mod.type = 'sine';
        mod.frequency.setValueAtTime(safeFreq(f0 * fmRatio), startAt);
        mg = ac.createGain();
        mg.gain.setValueAtTime(fmDepth, startAt);
        mg.gain.exponentialRampToValueAtTime(0.01, startAt + safeDur);
        mod.connect(mg);
        mg.connect(o.frequency);
      }

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, startAt);
      g.gain.linearRampToValueAtTime(peak, startAt + Math.min(0.012, safeDur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + safeDur);
      o.connect(g);

      let out = g;
      let f = null;
      if (lpfHz > 0 || hpHz > 0) {
        f = ac.createBiquadFilter();
        f.type = hpHz > 0 ? 'highpass' : 'lowpass';
        f.frequency.setValueAtTime(safeFreq(hpHz > 0 ? hpHz : lpfHz), startAt);
        g.connect(f);
        out = f;
      }
      route(out, 'effects', !!wet);
      o.onended = () => {
        if (isPrimary) releaseSfxVoice();
        safeDisconnect(o);
        if (mod) safeDisconnect(mod);
        if (mg) safeDisconnect(mg);
        safeDisconnect(g);
        if (f) safeDisconnect(f);
      };
      o.start(startAt);
      if (mod) {
        mod.start(startAt);
        mod.stop(startAt + safeDur + 0.03);
      }
      o.stop(startAt + safeDur + 0.03);
    } catch {
      if (isPrimary) releaseSfxVoice();
    }
  }

  function sfxNoise(dur, gain, startAt, filterType, f0, f1, q, wet, isPrimary) {
    if (!noiseBuffer) {
      if (isPrimary) releaseSfxVoice();
      return;
    }
    try {
      const safeDur = Math.max(0.025, Math.min(dur, NOISE_BUFFER_SECONDS));
      const src = ac.createBufferSource();
      src.buffer = noiseBuffer;
      const f = ac.createBiquadFilter();
      f.type = filterType || 'bandpass';
      f.frequency.setValueAtTime(safeFreq(f0 || 1200), startAt);
      if (f1 && f1 !== f0) {
        f.frequency.exponentialRampToValueAtTime(safeFreq(f1), startAt + safeDur);
      }
      f.Q.value = q || 1.2;

      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, startAt);
      g.gain.linearRampToValueAtTime(Math.max(0.0005, gain), startAt + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + safeDur);
      src.connect(f);
      f.connect(g);
      route(g, 'effects', !!wet);
      src.onended = () => {
        if (isPrimary) releaseSfxVoice();
        safeDisconnect(src);
        safeDisconnect(f);
        safeDisconnect(g);
      };
      src.start(startAt);
      src.stop(startAt + safeDur + 0.02);
    } catch {
      if (isPrimary) releaseSfxVoice();
    }
  }

  /** Distinct procedural SFX for all 18 weapon families on 'effects' bus. */
  function playWeaponSfx(family, isPlayer, ev, t) {
    const minGap = MIN_GAP_BY_FAMILY[family] ?? 0.055;
    const prevAt = lastFireByFamily[family] ?? -99;
    if (t < prevAt + minGap) return;
    if (!claimSfxVoice()) return;
    lastFireByFamily[family] = t;

    const jit = 0.96 + Math.random() * 0.08;
    const scale = sizeScaleForMod(ev?.modId) * jit;
    const amp = isPlayer ? 1.0 : 0.42;

    if (family === 'energy') {
      sfxOsc('sawtooth', 1280 * scale, 240 * scale, 0.09, 0.24 * amp, t, 2800, 0, false, 0, 0, true);
      sfxOsc('sine', 1920 * scale, 480 * scale, 0.045, 0.16 * amp, t, 0, 0, false, 0, 0, false);
      sfxNoise(0.035, 0.12 * amp, t, 'bandpass', 2400, 1100, 1.5, false, false);
    } else if (family === 'beam') {
      sfxOsc('sawtooth', 310 * scale, 295 * scale, 0.22, 0.16 * amp, t, 1800, 0, false, 1.5, 95, true);
      sfxOsc('triangle', 620 * scale, 640 * scale, 0.22, 0.12 * amp, t, 0, 0, false, 0, 0, false);
      sfxNoise(0.18, 0.12 * amp, t, 'bandpass', 2600, 3100, 2.2, false, false);
    } else if (family === 'plasma') {
      sfxOsc('sine', 165 * scale, 42 * scale, 0.16, 0.34 * amp, t, 0, 0, false, 0, 0, true);
      sfxOsc('sawtooth', 420 * scale, 92 * scale, 0.19, 0.24 * amp, t, 1600, 0, false, 0, 0, false);
      sfxNoise(0.15, 0.2 * amp, t, 'bandpass', 1350, 420, 1.4, false, false);
    } else if (family === 'kinetic') {
      sfxOsc('triangle', 215 * scale, 56 * scale, 0.085, 0.34 * amp, t, 720, 0, false, 0, 0, true);
      sfxOsc('square', 1450 * scale, 420 * scale, 0.032, 0.14 * amp, t, 2200, 0, false, 0, 0, false);
      sfxNoise(0.05, 0.28 * amp, t, 'highpass', 1600, 750, 0.9, false, false);
    } else if (family === 'rail') {
      sfxOsc('sine', 480 * scale, 1950 * scale, 0.025, 0.16 * amp, t, 0, 0, false, 0, 0, false);
      sfxOsc('sawtooth', 2800 * scale, 175 * scale, 0.14, 0.28 * amp, t + 0.02, 3400, 0, false, 0, 0, true);
      sfxOsc('sine', 130 * scale, 38 * scale, 0.13, 0.3 * amp, t + 0.02, 0, 0, false, 0, 0, false);
      sfxOsc('sine', 920 * scale, 890 * scale, 0.16, 0.14 * amp, t + 0.025, 0, 0, true, 0, 0, false);
      sfxNoise(0.06, 0.32 * amp, t + 0.02, 'bandpass', 3200, 1400, 1.2, false, false);
    } else if (family === 'flak') {
      sfxOsc('triangle', 150 * scale, 42 * scale, 0.12, 0.34 * amp, t, 640, 0, false, 0, 0, true);
      sfxNoise(0.09, 0.24 * amp, t, 'lowpass', 1200, 320, 1.0, false, false);
      sfxNoise(0.07, 0.22 * amp, t + 0.085, 'bandpass', 2400, 1600, 1.8, true, false);
      sfxNoise(0.06, 0.18 * amp, t + 0.125, 'bandpass', 3600, 2100, 2.0, true, false);
    } else if (family === 'disruptor') {
      sfxOsc('sawtooth', 640 * scale, 280 * scale, 0.15, 0.24 * amp, t, 2200, 0, false, 0.08, 160, true);
      sfxNoise(0.07, 0.14 * amp, t, 'bandpass', 3400, 1800, 2.5, false, false);
    } else if (family === 'emp') {
      sfxOsc('sine', 320 * scale, 36 * scale, 0.26, 0.32 * amp, t, 0, 0, true, 0, 0, true);
      sfxOsc('triangle', 880 * scale, 210 * scale, 0.22, 0.2 * amp, t, 2600, 0, true, 2.41, 420, false);
      sfxNoise(0.16, 0.18 * amp, t, 'bandpass', 2100, 620, 1.8, true, false);
    } else if (family === 'missile') {
      sfxOsc('sawtooth', 115 * scale, 64 * scale, 0.24, 0.22 * amp, t, 520, 0, false, 0, 0, true);
      sfxNoise(0.26, 0.26 * amp, t, 'bandpass', 700, 2200, 1.4, false, false);
    } else if (family === 'torpedo') {
      sfxOsc('sine', 95 * scale, 34 * scale, 0.18, 0.38 * amp, t, 0, 0, false, 0, 0, true);
      sfxOsc('sawtooth', 76 * scale, 46 * scale, 0.32, 0.24 * amp, t + 0.04, 420, 0, false, 0, 0, false);
      sfxNoise(0.32, 0.28 * amp, t + 0.04, 'bandpass', 400, 1200, 1.2, false, false);
    } else if (family === 'swarm') {
      const salvo = Math.min(4, Math.max(2, ev?.salvoCount || 4));
      for (let s = 0; s < salvo; s++) {
        const dtS = s * 0.036;
        const pS = scale * (1 + s * 0.08);
        sfxOsc('triangle', 1120 * pS, 420 * pS, 0.075, 0.18 * amp, t + dtS, 2800, 0, false, 0, 0, s === 0);
        sfxNoise(0.05, 0.14 * amp, t + dtS, 'bandpass', 2800, 1400, 1.6, false, false);
      }
    } else if (family === 'mine') {
      sfxOsc('triangle', 135 * scale, 52 * scale, 0.09, 0.28 * amp, t, 580, 0, false, 0, 0, true);
      sfxOsc('sine', 880 * scale, 880 * scale, 0.07, 0.14 * amp, t + 0.09, 0, 0, false, 0, 0, false);
      sfxOsc('sine', 1320 * scale, 1320 * scale, 0.09, 0.14 * amp, t + 0.16, 0, 0, false, 0, 0, false);
    } else if (family === 'tractor') {
      sfxOsc('triangle', 78 * scale, 76 * scale, 0.3, 0.22 * amp, t, 420, 0, false, 0.05, 14, true);
      sfxOsc('sine', 117 * scale, 114 * scale, 0.3, 0.16 * amp, t, 0, 0, false, 0, 0, false);
    } else if (family === 'turret') {
      sfxOsc('square', 560 * scale, 185 * scale, 0.055, 0.18 * amp, t, 1900, 0, false, 0, 0, true);
      sfxNoise(0.025, 0.1 * amp, t, 'highpass', 2000, 1200, 1.0, false, false);
    } else if (family === 'turret_pd') {
      sfxOsc('triangle', 1020 * scale, 360 * scale, 0.036, 0.16 * amp, t, 2800, 0, false, 0, 0, true);
      sfxNoise(0.025, 0.14 * amp, t, 'highpass', 3000, 1800, 1.2, false, false);
    } else if (family === 'turret_kinetic') {
      sfxOsc('sawtooth', 300 * scale, 85 * scale, 0.055, 0.22 * amp, t, 1400, 0, false, 0, 0, true);
      sfxNoise(0.03, 0.18 * amp, t, 'highpass', 2200, 1000, 1.0, false, false);
    } else if (family === 'psionic') {
      sfxOsc('sine', 392 * scale, 415 * scale, 0.36, 0.2 * amp, t, 0, 0, true, 2.76, 180, true);
      sfxOsc('sine', 587 * scale, 554 * scale, 0.32, 0.14 * amp, t + 0.02, 0, 0, true, 0, 0, false);
      sfxOsc('triangle', 880 * scale, 840 * scale, 0.28, 0.1 * amp, t + 0.04, 0, 0, true, 0, 0, false);
    } else if (family === 'mining') {
      sfxOsc('sawtooth', (240 + miningTier * 30) * scale, (220 + miningTier * 26) * scale, 0.16, 0.18 * amp, t, 1800, 0, false, 0, 0, true);
      sfxNoise(0.14, 0.16 * amp, t, 'bandpass', 2400, 1800, 2.2, false, false);
    } else {
      sfxOsc('square', 360 * scale, 110 * scale, 0.08, 0.22 * amp, t, 1600, 0, false, 0, 0, true);
    }
  }

  /** Distinct shield-hit vs hull-hit SFX for both player and NPCs. */
  function playImpactSfx(kind, ev, t) {
    if (!claimSfxVoice()) return;
    if (kind === 'player_shield') {
      sfxOsc('sine', 620, 980, 0.11, 0.28, t, 0, 0, true, 1.5, 220, true);
      sfxOsc('triangle', 980, 440, 0.18, 0.2, t + 0.04, 2400, 0, true, 0, 0, false);
      sfxOsc('sine', 140, 65, 0.14, 0.24, t, 0, 0, false, 0, 0, false);
    } else if (kind === 'player_hull') {
      sfxOsc('sine', 105, 32, 0.22, 0.42, t, 0, 0, false, 0, 0, true);
      sfxOsc('sawtooth', 180, 48, 0.18, 0.3, t, 520, 0, false, 0, 0, false);
      sfxNoise(0.16, 0.34, t, 'bandpass', 950, 280, 1.1, false, false);
    } else if (kind === 'npc_shield') {
      sfxOsc('sine', 1120, 1580, 0.07, 0.14, t, 0, 0, false, 2.0, 180, true);
      sfxOsc('triangle', 1580, 840, 0.1, 0.1, t + 0.03, 0, 0, false, 0, 0, false);
    } else {
      sfxOsc('square', 240, 68, 0.085, 0.2, t, 980, 0, false, 0, 0, true);
      sfxNoise(0.065, 0.18, t, 'bandpass', 1400, 520, 1.4, false, false);
    }
  }

  /** Distinct screen (crystalline shatter) vs shell (heavy collapse) shield break SFX. */
  function playShieldBreakSfx(ev, t) {
    if (!claimSfxVoice()) return;
    const { layer, isPlayer } = resolveShieldBreakKind(ev);
    const mult = isPlayer ? 1.25 : 0.85;
    if (layer === 'screen') {
      sfxOsc('triangle', 1450, 260, 0.28, 0.26 * mult, t, 3200, 0, true, 2.76, 520, true);
      sfxOsc('sine', 680, 140, 0.26, 0.22 * mult, t + 0.02, 0, 0, true, 0, 0, false);
      sfxNoise(0.18, 0.22 * mult, t, 'highpass', 2800, 900, 1.4, true, false);
    } else {
      sfxOsc('sawtooth', 440, 44, 0.34, 0.3 * mult, t, 980, 0, true, 0, 0, true);
      sfxOsc('sine', 130, 34, 0.38, 0.32 * mult, t + 0.02, 0, 0, true, 0, 0, false);
      sfxNoise(0.22, 0.24 * mult, t, 'bandpass', 820, 220, 1.2, true, false);
    }
  }

  /** Punchy layered ship explosion / breakup SFX. */
  function playExplosionSfx(t) {
    if (!claimSfxVoice()) return;
    sfxOsc('sine', 125, 28, 0.42, 0.38, t, 0, 0, true, 0, 0, true);
    sfxOsc('sawtooth', 640, 190, 0.22, 0.16, t + 0.03, 1400, 0, true, 0, 0, false);
    sfxNoise(0.35, 0.34, t, 'lowpass', 1800, 220, 0.9, true, false);
  }

  /** Modulated mineral cutting sizzle pulse or hardness-blocked deflection buzz. */
  function triggerMiningCutPulse(tier, t) {
    if (t < lastMineEventAt + 0.095) return;
    if (!claimSfxVoice()) return;
    lastMineEventAt = t;
    const f = 380 + (tier || 1) * 55;
    sfxOsc('sawtooth', f, f * 1.12, 0.095, 0.14, t, 2200, 0, false, 1.5, 90, true);
    sfxNoise(0.09, 0.18, t, 'bandpass', 2100 + (tier || 1) * 240, 1500, 2.4, false, false);
  }

  function triggerMiningBlockedPulse(t) {
    if (t < lastMineEventAt + 0.16) return;
    if (!claimSfxVoice()) return;
    lastMineEventAt = t;
    sfxOsc('square', 260, 210, 0.12, 0.2, t, 1400, 0, false, 2.33, 240, true);
    sfxOsc('sine', 1680, 1180, 0.11, 0.14, t + 0.01, 0, 0, false, 0, 0, false);
  }

  function setMiningBeam(mode, tier = 1) {
    const nextMode = mode === 'beam' || mode === 'cutting' || mode === 'blocked' ? mode : 'off';
    const nextTier = typeof tier === 'number' && Number.isFinite(tier) ? Math.max(1, Math.min(4, Math.round(tier))) : 1;
    miningMode = nextMode;
    miningTier = nextTier;
    if (!unlocked || !ac || ac.state !== 'running' || !miningBed) return;
    const t = ac.currentTime;
    try {
      const active = nextMode !== 'off' && !pausedOn && !dockedOn;
      let targetGain = 0;
      let fA = 165;
      let fB = 330;
      let bp = 680;
      let q = 1.8;
      if (active) {
        if (nextMode === 'cutting') {
          fA = 185 + nextTier * 24;
          fB = fA * 1.5;
          bp = 1150 + nextTier * 180;
          q = 2.4;
          targetGain = 0.24;
        } else if (nextMode === 'blocked') {
          fA = 240;
          fB = 312;
          bp = 1500;
          q = 3.5;
          targetGain = 0.22;
        } else {
          targetGain = 0.18;
        }
      }
      if (Math.abs(targetGain - lastMiningGain) > 0.002) {
        lastMiningGain = targetGain;
        miningBed.gain.gain.setTargetAtTime(targetGain, t, 0.045);
      }
      miningBed.oscA.frequency.setTargetAtTime(safeFreq(fA), t, 0.05);
      miningBed.oscB.frequency.setTargetAtTime(safeFreq(fB), t, 0.05);
      miningBed.filter.frequency.setTargetAtTime(safeFreq(bp), t, 0.05);
      miningBed.filter.Q.setTargetAtTime(q, t, 0.05);
      miningBed.lfoGain.gain.setTargetAtTime(reducedMotionOn ? 0 : (nextMode === 'blocked' ? 160 : 90), t, 0.05);
    } catch {
      /* ignore */
    }
  }

  /** Short synth cue. Allocates only on (rare) events. spec[7]=1 taps wet after the bus. */
  function tone(spec, t, bus) {
    const [type, f0, f1, dur, gain, lpf, delay] = spec;
    try {
      const t0 = t + delay;
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(safeFreq(f0), t0);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(safeFreq(f1), t0 + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      let out = g;
      let f = null;
      if (lpf > 0) {
        f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = lpf;
        g.connect(f);
        out = f;
      }
      const resolved = bus === 'music' || bus === 'voice' || bus === 'ui' || bus === 'effects' ? bus : 'effects';
      route(out, resolved, !!spec[7]);
      o.onended = () => {
        safeDisconnect(o);
        safeDisconnect(g);
        if (f) safeDisconnect(f);
      };
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    } catch {
      /* never crash */
    }
  }

  function applyFactionChange(nextInfo, isSystemEvent) {
    const changedFaction = nextInfo.faction !== activeFaction;
    const changedSystem = nextInfo.systemId !== activeSystemId;
    activeSystemId = nextInfo.systemId;
    activeFaction = nextInfo.faction;
    activeTheme = nextInfo.theme;
    activeBand = nextInfo.band;
    activeSongGapMult = nextInfo.songGapMult;

    if (changedFaction || (isSystemEvent && changedSystem)) {
      activeDeck = 1 - activeDeck;
      chordIndex = 0;
      motifIndex = 0;
      crossfadeCount++;
      const delay = initialFactionPhraseDelay(activeBand);
      nextFactionPhraseGap = delay;
      if (unlocked && ac && ac.state === 'running') {
        const now = ac.currentTime;
        crossfadeDeckAudio(activeTheme, now, activeDeck);
        nextChordAt = now + chordDurationSec();
        nextFactionPhraseAt = now + delay;
      } else {
        nextChordAt = 0;
        nextFactionPhraseAt = 0;
      }
    }
  }

  function syncPaused(paused) {
    const next = paused === true;
    if (next === pausedOn) return;
    pausedOn = next;
    if (!unlocked || !ac) return;
    try {
      const t = ac.currentTime;
      if (pauseGain) pauseGain.gain.setTargetAtTime(pausedOn ? 0 : 1, t, 0.04);
      if (!pausedOn) {
        nextFactionPhraseAt = Math.max(nextFactionPhraseAt, t + 0.45);
        nextCombatStepAt = Math.max(nextCombatStepAt, t + 0.06);
        nextChordAt = Math.max(nextChordAt, t + chordDurationSec() * 0.5);
        nextPhraseAt = Math.max(nextPhraseAt, t + 1.0);
      }
    } catch {
      /* ignore */
    }
  }

  function syncAudioSettings() {
    reducedMotionOn = !!(ctx?.settings?.reducedMotion);
    curMusicBusGain = channelVol(ctx?.settings?.musicVolume);
    curMuted = !!(ctx?.settings?.muted);
    curMasterGain = MASTER_GAIN * (curMuted ? 0 : channelVol(ctx?.settings?.masterVolume));
    if (unlocked && ac) {
      syncAudioStateToWebAudio(ac.currentTime);
    }
  }

  function getState() {
    return {
      systemId: activeSystemId,
      faction: activeFaction,
      themeId: activeTheme.id,
      themeLabel: activeTheme.label,
      rootHz: activeTheme.rootHz,
      style: activeTheme.style,
      band: activeBand,
      songGapMult: activeSongGapMult,
      activeDeck,
      chordIndex,
      motifIndex,
      crossfadeCount,
      factionPhraseCount,
      nextFactionPhraseGap,
      combatIntensity: Number(combatTracker.intensity.toFixed(4)),
      combatTarget: Number(combatTracker.target.toFixed(4)),
      combatStage: combatTracker.stage,
      combatThreatCount: combatTracker.threatCount,
      combatBpm: activeTheme.combat.bpm,
      combatStepCount,
      unlocked,
      failed,
      audioState: ac ? ac.state : 'unavailable',
      paused: pausedOn,
      docked: dockedOn,
      reducedMotion: reducedMotionOn,
      musicBusGain: curMusicBusGain,
      masterGain: curMasterGain,
      muted: curMuted,
      whalesong: {
        mood,
        answering,
        deepened,
        answered,
      },
      sfx: {
        lastFireFamily,
        fireCounts: { ...fireCounts },
        lastImpactKind,
        impactCounts: { ...impactCounts },
        miningMode,
        miningTier,
        activeVoices: activeSfxVoices,
      },
      livingVoice: {
        living: currentVoiceInfo.living,
        classKey: currentVoiceInfo.classKey,
        lineage: currentVoiceInfo.lineage,
        gait: currentVoiceInfo.gait,
        style: currentVoiceInfo.profile ? currentVoiceInfo.profile.style : null,
        voiceCount: livingVoiceCount,
      },
    };
  }

  function getAudioLevel() {
    if (!unlocked || !ac || ac.state !== 'running' || !analyser || !analyserBuf) {
      return { rms: 0, peak: 0, db: -120 };
    }
    try {
      analyser.getFloatTimeDomainData(analyserBuf);
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < analyserBuf.length; i++) {
        const v = analyserBuf[i];
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / analyserBuf.length);
      const db = peak > 1e-6 ? Number((20 * Math.log10(peak)).toFixed(2)) : -120;
      return {
        rms: Number(rms.toFixed(6)),
        peak: Number(peak.toFixed(6)),
        db,
      };
    } catch {
      return { rms: 0, peak: 0, db: -120 };
    }
  }

  ctx.songApi = Object.freeze({
    getState,
    getAudioLevel,
    setMiningBeam,
    syncPaused,
    syncAudioSettings,
  });

  // Reusable pulse scratch object (zero per-frame alloc).
  const eventPulse = { hit: false, shieldDown: false, hostileShot: false, playerEngaged: false };

  return {
    update(dt) {
      const stepDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 1 / 60;

      // Sync flags/settings first so headless tests & audio transitions stay consistent.
      syncPaused(!!(ctx?.flags?.paused));
      reducedMotionOn = !!(ctx?.settings?.reducedMotion);
      const isDocked = !!(ctx?.flags?.docked);
      const dockedChanged = isDocked !== dockedOn;
      dockedOn = isDocked;

      // Mood follows bio (bio.js inits before song.js → same-frame value).
      const m = ctx?.bio?.mood;
      if (m && MOOD_SONG[m] && m !== mood) {
        mood = m;
      }
      currentVoiceInfo = resolveLivingVoiceProfile(ctx);

      // Inspect lastEvents for audio cues, systemLoaded faction transitions, songShift, and combat pulses.
      eventPulse.hit = false;
      eventPulse.shieldDown = false;
      eventPulse.hostileShot = false;
      eventPulse.playerEngaged = false;

      let loadedTo = null;
      const evs = Array.isArray(ctx?.lastEvents) ? ctx.lastEvents : [];
      const audioActive = unlocked && ac && ac.state === 'running';
      const t = audioActive ? ac.currentTime : 0;

      for (let i = 0; i < evs.length; i++) {
        const ev = evs[i];
        if (!ev) continue;
        const typ = ev.type;
        if (typ === 'systemLoaded') {
          loadedTo = typeof ev.to === 'string' && ev.to ? ev.to : (ctx?.world?.currentSystem || activeSystemId);
        } else if (typ === 'playerHit') {
          eventPulse.hit = true;
        } else if (typ === 'shieldDown') {
          eventPulse.shieldDown = true;
        } else if (typ === 'npcFire') {
          if (ev.target === 'player' || ev.target == null) eventPulse.hostileShot = true;
        } else if (typ === 'npcHit' && ev.attackerId === 'player') {
          eventPulse.playerEngaged = true;
        } else if (typ === 'playerFire' && (ctx?.flags?.combat || combatTracker.threatCount > 0)) {
          eventPulse.playerEngaged = true;
        }

        if (typ === 'playerFire' || typ === 'npcFire') {
          const wFam = resolveWeaponSfxFamily(ev);
          lastFireFamily = wFam;
          fireCounts[wFam] = (fireCounts[wFam] || 0) + 1;
        } else if (typ === 'playerHit' || typ === 'npcHit') {
          const iKind = resolveImpactKind(ev, typ === 'playerHit');
          lastImpactKind = iKind;
          impactCounts[iKind] = (impactCounts[iKind] || 0) + 1;
        }

        const cueKey = (typ === 'npcFire' && ev.weapon === 'missile') ? 'npcFireMissile' : typ;
        const cue = CUES[cueKey];
        if (cue && audioActive) {
          const needFam = FAMILY_CUES[typ];
          const famOk = !needFam || document.getElementById('hud')?.dataset.family === needFam;
          const alertOk = !HUD_ALERT_TYPES.has(typ) || ctx.settings?.hudAlerts === true;
          if (famOk && alertOk) {
            const bus = cueBus(cueKey);
            let at = t;
            if (typ === 'playerFire') {
              playWeaponSfx(resolveWeaponSfxFamily(ev), true, ev, at);
            } else if (typ === 'npcFire') {
              at = lastNpcFireAt + VOLLEY_GAP;
              if (at < t) at = t;
              if (at <= t + VOLLEY_GAP * (VOLLEY_MAX - 1)) {
                lastNpcFireAt = at;
                playWeaponSfx(resolveWeaponSfxFamily(ev), false, ev, at);
              }
            } else if (typ === 'playerHit') {
              playImpactSfx(resolveImpactKind(ev, true), ev, at);
            } else if (typ === 'npcHit') {
              at = lastNpcHitAt + VOLLEY_GAP;
              if (at < t) at = t;
              if (at <= t + VOLLEY_GAP * (VOLLEY_MAX - 1)) {
                lastNpcHitAt = at;
                playImpactSfx(resolveImpactKind(ev, false), ev, at);
              }
            } else if (typ === 'shieldDown') {
              playShieldBreakSfx(ev, at);
            } else if (typ === 'npcDestroyed') {
              playExplosionSfx(at);
            } else {
              for (let j = 0; j < cue.length; j++) tone(cue[j], at, bus);
            }
          }
        } else if (audioActive && !pausedOn && !dockedOn) {
          if (typ === 'mineHit' && ev.actor === 'player') {
            triggerMiningCutPulse(ev.laserTier || miningTier, t);
          } else if (typ === 'mineBlocked') {
            triggerMiningBlockedPulse(t);
          }
        }
        if (typ === 'songShift') {
          answering = true; // she sings differently now
          if (evs[i].reason === 'deepening') deepened = true; // the dark leads the duet
          if (evs[i].reason === 'aftermath') answered = true; // wave 11: the rim's final word
        }
      }

      // Track current system / faction theme (both on systemLoaded and direct world.currentSystem swaps).
      const targetSys = loadedTo || ctx?.world?.currentSystem || activeSystemId;
      if (loadedTo || targetSys !== activeSystemId) {
        applyFactionChange(factionThemeFor(ctx, targetSys), !!loadedTo);
      }

      // Step adaptive combat intensity tracker every frame (unless paused).
      if (!pausedOn) {
        stepCombatTracker(combatTracker, ctx, stepDt, eventPulse);
      } else {
        combatTracker.stage = combatStageFor(combatTracker.intensity);
      }

      // Update cached mixer telemetry even when headless/suspended.
      curMusicBusGain = channelVol(ctx?.settings?.musicVolume);
      curMuted = !!(ctx?.settings?.muted);
      curMasterGain = MASTER_GAIN * (curMuted ? 0 : channelVol(ctx?.settings?.masterVolume));

      if (!unlocked || !ac) return; // silent until first user gesture
      if (ac.state === 'suspended') {
        ac.resume().catch(() => {});
        return;
      }

      // Ensure deck/combat state is synced right after resume from suspended.
      if (!syncedAudioReady) {
        syncedAudioReady = true;
        if (padDecks) {
          applyThemeToDeck(padDecks[activeDeck], activeTheme, t, chordIndex);
          const target = computePadTargetGain();
          padDecks[activeDeck].gain.gain.setTargetAtTime(target, t, 0.25);
          padDecks[1 - activeDeck].gain.gain.setTargetAtTime(0, t, 0.25);
          lastPadTargetGain = target;
        }
        nextChordAt = t + chordDurationSec();
        if (combatBed) {
          combatBed.oscA.frequency.setValueAtTime(safeFreq(activeTheme.combat.rootHz), t);
          combatBed.oscB.frequency.setValueAtTime(safeFreq(activeTheme.combat.rootHz * 0.5), t);
        }
      }

      syncAudioStateToWebAudio(t);

      // Smooth chord progression clock on active 4-voice pad deck.
      if (!pausedOn && padDecks && padDecks[activeDeck]) {
        const chordSpan = chordDurationSec();
        if (nextChordAt === 0 || nextChordAt < t - chordSpan) {
          nextChordAt = t + chordSpan;
        } else if (t >= nextChordAt) {
          chordIndex = (chordIndex + 1) & 3;
          retuneDeckChord(padDecks[activeDeck], activeTheme, chordIndex, t, 0.9);
          nextChordAt = t + chordSpan;
        }
      }

      // Adaptive combat bed: tune to active faction root and scale gain/filter with intensity.
      if (combatBed) {
        try {
          const cbTargetGain = pausedOn || dockedOn || combatTracker.intensity < 0.05
            ? 0
            : (0.09 + combatTracker.intensity * 0.24) * (reducedMotionOn ? 0.75 : 1.0);
          if (Math.abs(cbTargetGain - lastCombatGain) > 0.001) {
            lastCombatGain = cbTargetGain;
            combatBed.gain.gain.setTargetAtTime(cbTargetGain, t, cbTargetGain > 0 ? 0.45 : 0.95);
          }
          const cbFilterHz = 180 + combatTracker.intensity * 520;
          if (Math.abs(cbFilterHz - lastCombatFilterHz) > 4) {
            lastCombatFilterHz = cbFilterHz;
            combatBed.filter.frequency.setTargetAtTime(safeFreq(cbFilterHz), t, 0.3);
          }
          combatBed.lfoGain.gain.setTargetAtTime(reducedMotionOn ? 0 : 75, t, 0.3);
        } catch {
          /* ignore */
        }
      }

      // Station ambience: filtered hum while docked + sparse distant clank.
      if (dockedChanged && humGain) {
        try {
          humGain.gain.setTargetAtTime(dockedOn ? DOCKED_HUM_GAIN : 0, t, 0.8);
        } catch {
          /* ignore */
        }
        if (dockedOn) nextClankAt = t + 7 + Math.random() * 8;
      }
      if (!pausedOn && dockedOn && t >= nextClankAt) {
        tone(CLANK, t, 'music');
        nextClankAt = t + 7 + Math.random() * 8;
      }

      if (pausedOn) {
        if (miningBed && lastMiningGain > 0) {
          lastMiningGain = 0;
          try { miningBed.gain.gain.setTargetAtTime(0, t, 0.04); } catch { /* ignore */ }
        }
        return;
      }

      // Continuous mining laser cutting/blocked modulation pulses.
      if (!dockedOn && (miningMode === 'cutting' || miningMode === 'blocked')) {
        if (nextMiningPulseAt === 0 || nextMiningPulseAt < t - 0.5) nextMiningPulseAt = t + 0.04;
        if (t >= nextMiningPulseAt) {
          if (miningMode === 'cutting') {
            triggerMiningCutPulse(miningTier, t);
            nextMiningPulseAt = t + 0.11;
          } else {
            triggerMiningBlockedPulse(t);
            nextMiningPulseAt = t + 0.18;
          }
        }
      } else {
        nextMiningPulseAt = 0;
      }

      // Adaptive combat tension sequencer (lookahead grid).
      if (!dockedOn && combatTracker.intensity >= 0.08) {
        const stepSec = (reducedMotionOn ? 60 : 30) / activeTheme.combat.bpm;
        if (nextCombatStepAt === 0 || nextCombatStepAt < t - 0.5) {
          nextCombatStepAt = t + 0.04;
        }
        let guard = 0;
        while (nextCombatStepAt <= t + PHRASE_LOOKAHEAD && guard < 8) {
          scheduleCombatStep(nextCombatStepAt, combatStepIndex, combatBarCount, combatTracker.intensity, activeTheme);
          combatStepIndex = (combatStepIndex + 1) & 15;
          if (combatStepIndex === 0) combatBarCount++;
          combatStepCount++;
          nextCombatStepAt += stepSec;
          guard++;
        }
      } else if (nextCombatStepAt !== 0 && combatTracker.intensity < 0.04) {
        nextCombatStepAt = 0;
        combatStepIndex = 0;
        combatBarCount = 0;
      }

      // Composed faction motifs via lookahead timer, band-stretched by BANDS[band].songGapMult.
      if (nextFactionPhraseAt === 0 || nextFactionPhraseAt < t - 2) {
        nextFactionPhraseAt = t + nextFactionPhraseGap;
      }
      if (combatTracker.intensity < 0.28 && t >= nextFactionPhraseAt - PHRASE_LOOKAHEAD) {
        scheduleFactionPhrase(Math.max(t + 0.05, nextFactionPhraseAt), activeTheme);
        factionPhraseCount++;
        const gap = computeFactionPhraseGap(activeTheme, activeBand, dockedOn, reducedMotionOn);
        nextFactionPhraseGap = gap;
        nextFactionPhraseAt = t + gap;
      }

      // Living-ship cetacean voices via lookahead timer, band-stretched by BANDS[band].songGapMult.
      // Mechanical ('built') hulls skip ship vocalization while preserving §29 mystery echoes.
      if (nextPhraseAt === 0) nextPhraseAt = t + 2; // first call shortly after unlock
      if (t >= nextPhraseAt - PHRASE_LOOKAHEAD) {
        schedulePhrase(Math.max(t + 0.05, nextPhraseAt), currentVoiceInfo);
        const vp = currentVoiceInfo.profile || MOOD_SONG[mood] || MOOD_SONG.serene;
        const mult = BANDS[ctx.systems[ctx.world.currentSystem]?.band ?? 0].songGapMult;
        const burnerScale = currentVoiceInfo.burner ? 0.78 : 1.0;
        nextPhraseAt = t + (vp.gap[0] + Math.random() * (vp.gap[1] - vp.gap[0])) * mult * burnerScale;
      }
    },
  };
}
export { FACTION_THEMES };
