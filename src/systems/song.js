import { BANDS, SHIP_CLASSES, U, subsystemStatus } from '../game/state.js';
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
const NOISE_BUFFER_SECONDS = 2.7; // long enough for overlapping tails and varied start offsets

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

// A layered cue has its own synth below. Remaining earcons use
// [type, f0, f1, duration, gain, lowpassHz(0=none), delay].
const LAYERED = Symbol('layered');
const CUES = {
  podCollected: LAYERED,
  shieldDown: LAYERED,
  playerHit: LAYERED,
  npcHit: LAYERED,
  npcDestroyed: LAYERED,
  bodyHit: LAYERED,
  playerFire: LAYERED,
  npcFire: LAYERED,
  npcFireMissile: LAYERED,
  npcDisabled: [['sine', 440, 110, 0.6, 0.12, 0, 0]], // falling tone
  milestone: [ // two-note sting
    ['sine', 660, 660, 0.15, 0.1, 0, 0],
    ['sine', 990, 990, 0.25, 0.1, 0, 0.16],
  ],
  docked: LAYERED,
  hailOpened: [['square', 1200, 1200, 0.06, 0.05, 2000, 0]], // comms blip
  // — wave 6: audio replaces HUD clutter; every cue short and quiet, whalesong stays loudest.
  jumpRequested: LAYERED,
  systemLoaded: LAYERED,
  undocked: LAYERED,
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
  engineOut: LAYERED,
  sunHeat: LAYERED,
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
const SFX_NEAR = 100; // Full level nearby, smooth fade to the edge of an encounter.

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
  let driveBed = null;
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

  // #531. Each transient belongs to the point of the action. Ship positions
  // move, so snapshot them until the tail ends.
  const localSounds = new Set();

  function distanceGain(point) {
    const listener = ctx.ship?.object?.position;
    if (!listener || !point) return 0;
    const d = Math.hypot(listener.x - point.x, listener.y - point.y, listener.z - point.z);
    if (!Number.isFinite(d) || d >= U.ENCOUNTER_BUBBLE) return 0;
    if (d <= SFX_NEAR) return 1;
    const x = (U.ENCOUNTER_BUBBLE - d) / (U.ENCOUNTER_BUBBLE - SFX_NEAR);
    return x * x * (3 - 2 * x);
  }

  function soundAt(point) {
    const level = distanceGain(point);
    return level > 0 ? { x: point.x, y: point.y, z: point.z, level } : null;
  }

  // undefined keeps normal pilot/UI routing. null skips a remote or unknown
  // NPC source before it can take a volley slot or start a cooldown.
  function cueOrigin(ev) {
    switch (ev.type) {
      case 'npcHit':
        if (ev.attackerId === 'player') return;
        break;
      case 'npcSurrendered':
        if (ev.causer === 'player') return;
        break;
      case 'shieldDown':
      case 'engineOut':
        if (ev.player || ev.actor === 'player' || (!ev.ship && ev.actor !== 'npc')) return;
        break;
      case 'npcFire':
      case 'npcDestroyed':
      case 'npcDisabled':
        break;
      default: return;
    }
    return soundAt(ev.ship?.object?.position);
  }

  function updateLocalSounds(t, reset) {
    for (const origin of localSounds) {
      const level = reset ? 0 : distanceGain(origin);
      if (level === origin.level) continue;
      origin.level = level;
      origin.dry?.gain.setTargetAtTime(level, t, 0.012);
      origin.wet?.gain.setTargetAtTime(level, t, 0.012);
      if (!level) localSounds.delete(origin);
    }
  }

  function releaseOrigin(origin) {
    if (!origin) return;
    localSounds.delete(origin);
    safeDisconnect(origin.dry);
    safeDisconnect(origin.wet);
  }

  /** source → busGain → master; wet sources also → busWet → convolver. */
  function route(node, name, wet, origin) {
    // Share one distance gain across the layers with the same sends.
    if (origin) {
      const key = wet ? 'wet' : 'dry';
      if (origin[key]) {
        node.connect(origin[key]);
        return;
      }
      const gain = ac.createGain();
      gain.gain.setValueAtTime(origin.level, ac.currentTime);
      node.connect(gain);
      origin[key] = gain;
      localSounds.add(origin);
      node = gain;
    }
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

      // Shared white noise for percussion, one-shots and drive turbulence.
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

      // Turbulence in the hull. The low resonance follows flight, while a
      // second, wider band opens under load. Both share one looping source.
      const stream = ac.createBufferSource();
      stream.buffer = noiseBuffer;
      stream.loop = true;
      const rumble = ac.createBiquadFilter();
      rumble.type = 'lowpass';
      rumble.frequency.value = 48;
      rumble.Q.value = 12;
      const exhaust = ac.createBiquadFilter();
      exhaust.type = 'bandpass';
      exhaust.frequency.value = 130;
      exhaust.Q.value = 1.9;
      const power = ac.createGain();
      power.gain.value = 0;
      stream.connect(rumble);
      stream.connect(exhaust);
      rumble.connect(power);
      exhaust.connect(power);
      route(power, 'effects', false);
      stream.start();
      driveBed = { rumble, exhaust, power, load: 0 };

      // Persistent continuous mining laser resonator (built once — zero per-frame alloc).
      const mFilter = ac.createBiquadFilter();
      mFilter.type = 'bandpass';
      mFilter.frequency.value = 680;
      mFilter.Q.value = 1.8;
      const mLfo = ac.createOscillator();
      mLfo.type = 'sine';
      mLfo.frequency.value = 8;
      const mLfoGain = ac.createGain();
      mLfoGain.gain.value = reducedMotionOn ? 0 : 90;
      mLfo.connect(mLfoGain);
      mLfoGain.connect(mFilter.frequency);
      const mGain = ac.createGain();
      mGain.gain.value = 0;
      const mOscA = ac.createOscillator();
      mOscA.type = 'triangle';
      mOscA.frequency.value = 165;
      const mOscB = ac.createOscillator();
      mOscB.type = 'sine';
      mOscB.frequency.value = 330;
      const mGainB = ac.createGain();
      mGainB.gain.value = 0.38;
      stream.connect(mFilter);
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

  // A separate sequence gives each discharge a new colour and noise slice
  // without consuming the simulation's random stream on each shot.
  let soundSeed = 0x13c7a421;
  function scatter() {
    soundSeed = (Math.imul(soundSeed, 1664525) + 1013904223) >>> 0;
    return soundSeed / 4294967296;
  }

  function updateDrive(t) {
    const ship = ctx.ship;
    const flying = ship && !pausedOn && !dockedOn && !ship.driftActive && !ship.postJumpHold
      && !ctx.gate?.jumping && !ctx.player?.destroyed && subsystemStatus(ctx.player, 'engine') !== 'out';
    let load = 0;
    if (flying) {
      const key = ctx.player?.classKey;
      const hull = Object.hasOwn(SHIP_CLASSES, key) ? SHIP_CLASSES[key] : SHIP_CLASSES.light;
      const speed = Number.isFinite(ship.speed) ? ship.speed : 0;
      load = ship.burnerActive ? 1.6 : Math.min(1, Math.max(0, (speed - hull.creep) / (hull.cruise - hull.creep)));
    }
    if (load === driveBed.load || (load > 0 && Math.abs(load - driveBed.load) < 0.01)) return;
    const boost = load > 1;
    driveBed.load = load;
    driveBed.power.gain.setTargetAtTime(load * 0.43, t, !flying ? 0.035 : boost ? 0.06 : 0.18);
    driveBed.rumble.frequency.setTargetAtTime(48 + load * 15, t, 0.18);
    driveBed.exhaust.frequency.setTargetAtTime(130 + 112 * load * load, t, boost ? 0.09 : 0.25);
  }

  // One voice per event. Keep its slot until the last delayed layer ends.
  // Reserve four slots for pilot feedback when the NPC mix is saturated.
  let attackAt = -99;
  let attackLoad = 0;
  function beginSfx(t, level, { bus = 'effects', background = false, pitch = 1, origin } = {}) {
    if (activeSfxVoices >= MAX_SFX_VOICES - (background ? 4 : 0)) return null;
    // Several simultaneous low-frequency strikes can add in phase before
    // the master compressor catches them. Ease in the additional layers
    // only for the attack window, leaving spaced shots and other buses alone.
    if (bus === 'effects') {
      if (ac.currentTime - attackAt > 0.045) {
        attackAt = ac.currentTime;
        attackLoad = 0;
      }
      const trim = 1 / (1 + attackLoad * 0.65);
      attackLoad += (level * (origin?.level ?? 1)) ** 2;
      level *= trim;
    }
    const tuning = pitch * (0.97 + 0.06 * scatter());
    const stretch = 0.94 + 0.12 * scatter();
    let layers = 0;

    // Both oscillators and filtered grains have a clear attack, a sustained
    // body, then a fast taper to silence. Keep the sub dry for definition.
    function layer(isNoise, from, to, length, gain, {
      delay = 0, attack = isNoise ? 0.002 : 0.005, wet = false,
      filter = 'bandpass', q = 1, fm = 0, depth = 0, endDepth = 0.1, punch = false, pan = 0,
    } = {}) {
      const start = t + delay * stretch;
      const dur = length * stretch;
      const end = start + dur;
      const rise = Math.min(attack, dur * 0.65);
      const peak = gain * level;
      let source, shape, mod, amount, env, panner;
      function disconnect() {
        safeDisconnect(source);
        safeDisconnect(shape);
        safeDisconnect(mod);
        safeDisconnect(amount);
        safeDisconnect(env);
        safeDisconnect(panner);
      }
      try {
        let freq;
        if (isNoise) {
          source = ac.createBufferSource();
          source.buffer = noiseBuffer;
          shape = ac.createBiquadFilter();
          shape.type = filter;
          shape.Q.value = q;
          freq = shape.frequency;
          source.connect(shape);
        } else {
          source = ac.createOscillator();
          source.type = punch ? 'triangle' : 'sine';
          freq = source.frequency;
          if (fm > 0) {
            mod = ac.createOscillator();
            mod.frequency.setValueAtTime(safeFreq(from * tuning * fm), start);
            amount = ac.createGain();
            amount.gain.setValueAtTime(depth * tuning, start);
            amount.gain.exponentialRampToValueAtTime(endDepth, end);
            mod.connect(amount);
            amount.connect(freq);
          }
        }
        const f = safeFreq(from * tuning);
        freq.setValueAtTime(punch ? f * 2.25 : f, start);
        if (punch) freq.exponentialRampToValueAtTime(f, start + Math.min(0.036, dur * 0.28));
        freq.exponentialRampToValueAtTime(safeFreq(to * tuning), end);

        env = ac.createGain();
        env.gain.setValueAtTime(0, start);
        env.gain.linearRampToValueAtTime(peak, start + rise);
        env.gain.exponentialRampToValueAtTime(peak * 0.22, start + rise + (dur - rise) * 0.48);
        env.gain.exponentialRampToValueAtTime(0.0001, end);
        (shape || source).connect(env);
        if (pan) panner = makePanner(pan);
        if (panner) env.connect(panner);
        route(panner || env, bus, wet, origin);
        source.onended = () => {
          disconnect();
          if (--layers === 0) {
            activeSfxVoices--;
            releaseOrigin(origin);
          }
        };
        if (mod) {
          mod.start(start);
          mod.stop(end + 0.01);
        }
        if (isNoise) source.start(start, scatter() * (NOISE_BUFFER_SECONDS - dur - 0.02));
        else source.start(start);
        source.stop(end + 0.01);
        if (layers++ === 0) activeSfxVoices++;
      } catch {
        if (source) source.onended = null;
        disconnect();
        if (!layers) releaseOrigin(origin);
      }
    }
    return {
      ring: (from, to, dur, gain, opts) => layer(false, from, to, dur, gain, opts),
      air: (from, to, dur, gain, opts) => layer(true, from, to, dur, gain, opts),
      thump: (hz, dur, gain, delay = 0) => layer(false, hz, hz * 0.78, dur, gain, { punch: true, delay }),
    };
  }

  function playWeaponSfx(family, isPlayer, ev, t, origin) {
    // An enemy bolt must not take the player's lockout in the same frame.
    const key = isPlayer ? family : 'npc_' + family;
    const minGap = MIN_GAP_BY_FAMILY[family] ?? 0.055;
    if (t < (lastFireByFamily[key] ?? -99) + minGap) return;
    const fx = beginSfx(t, isPlayer ? 1 : 0.38, { pitch: sizeScaleForMod(ev?.modId), background: !isPlayer, origin });
    if (!fx) return;
    lastFireByFamily[key] = t;

    if (family === 'energy') {
      // An arc strikes one coil, then its inharmonic reflection blooms
      // across the cockpit. Leave modulation in the tail as the field fades.
      const side = scatter() < 0.5 ? -1 : 1;
      const arc = 2900 + scatter() * 2500;
      fx.air(arc, 1150, 0.092, 0.55, { q: 0.64, attack: 0.001 });
      fx.air(arc * 0.67, 490, 0.36, 0.47, { delay: 0.008, attack: 0.022, pan: side * 0.46 });
      fx.ring(79, 58, 0.29, 0.245, { fm: 0.53, depth: 82, attack: 0.012 });
      fx.ring(177, 138, 0.39, 0.18, { fm: 1.61 + scatter() * 0.32, depth: 1580, endDepth: 128 });
      if (isPlayer) {
        fx.ring(217, 184, 0.62, 0.125, { fm: 0.37 + scatter() * 0.22, depth: 530, endDepth: 58,
          delay: 0.042 + scatter() * 0.038, attack: 0.048, wet: true, pan: -side * 0.71 });
      }
    } else if (family === 'beam') {
      fx.air(1800, 2900, 0.21, 0.27, { q: 1.8 });
      fx.ring(143, 137, 0.34, 0.21, { fm: 3.83, depth: 810 });
      fx.ring(421, 440, 0.32, 0.085, { wet: true, attack: 0.045 });
    } else if (family === 'plasma') {
      fx.thump(63, 0.47, 0.44);
      fx.ring(156, 117, 0.47, 0.2, { fm: 1.55, depth: 570, wet: true });
      fx.air(1700, 160, 0.58, 0.72, { filter: 'lowpass', delay: 0.012 });
    } else if (family === 'kinetic') {
      fx.air(5200, 1250, 0.065, 0.59, { q: 0.65 });
      fx.thump(95, 0.18, 0.43);
      fx.ring(236, 214, 0.18, 0.14, { fm: 4.2, depth: 1450 });
      fx.air(1120, 420, 0.13, 0.48, { delay: 0.047 });
    } else if (family === 'rail') {
      fx.ring(724, 780, 0.049, 0.12, { fm: 1.61, depth: 1700 });
      fx.air(4900, 1100, 0.18, 0.61, { delay: 0.027, q: 0.55 });
      fx.thump(58, 0.54, 0.5, 0.031);
      fx.ring(282, 258, 0.72, 0.18, { delay: 0.042, wet: true, fm: 2.77, depth: 970 });
      fx.air(940, 180, 0.67, 0.78, { delay: 0.065, filter: 'lowpass' });
    } else if (family === 'flak') {
      fx.thump(76, 0.27, 0.4);
      fx.air(2000, 500, 0.2, 0.68, { filter: 'lowpass' });
      fx.air(2800, 900, 0.12, 0.41, { delay: 0.076, wet: true });
      fx.air(4900, 1800, 0.09, 0.29, { delay: 0.12 + scatter() * 0.04 });
    } else if (family === 'disruptor') {
      fx.ring(205, 195, 0.33, 0.26, { fm: 0.147, depth: 410 });
      fx.air(3600, 1400, 0.17, 0.37);
      fx.ring(609, 557, 0.38, 0.11, { delay: 0.04, wet: true, fm: 1.35, depth: 810 });
    } else if (family === 'emp') {
      fx.thump(48, 0.68, 0.43);
      fx.air(4100, 350, 0.48, 0.44);
      fx.ring(189, 151, 0.67, 0.19, { wet: true, fm: 3.47, depth: 1420 });
      fx.ring(195, 177, 0.71, 0.09, { wet: true, attack: 0.13 });
    } else if (family === 'missile') {
      fx.thump(105, 0.18, 0.32);
      fx.air(1500, 420, 0.15, 0.39);
      fx.air(440, 2550, 0.62, 0.74, { delay: 0.036, q: 0.68, attack: 0.056, wet: true });
    } else if (family === 'torpedo') {
      fx.thump(52, 0.46, 0.46);
      fx.ring(109, 102, 0.71, 0.16, { fm: 1.25, depth: 98, delay: 0.06 });
      fx.air(320, 1230, 0.8, 0.92, { filter: 'lowpass', delay: 0.066, attack: 0.096, wet: true });
    } else if (family === 'swarm') {
      const salvo = Math.min(4, Math.max(2, ev?.salvoCount || 4));
      for (let s = 0; s < salvo; s++) {
        const delay = s * 0.046;
        fx.thump(134 + scatter() * 39, 0.104, 0.18, delay);
        fx.air(740, 3200, 0.19, 0.46, { delay, attack: 0.016 });
      }
    } else if (family === 'mine') {
      fx.thump(69, 0.29, 0.33);
      fx.air(2500, 1120, 0.08, 0.28);
      fx.ring(365, 356, 0.31, 0.12, { fm: 3.16, depth: 1800, delay: 0.13, wet: true });
    } else if (family === 'tractor') {
      fx.ring(74, 73, 0.48, 0.22, { fm: 0.16, depth: 30, attack: 0.052 });
      fx.ring(153, 149, 0.51, 0.14, { wet: true, attack: 0.092 });
    } else if (family === 'turret') {
      fx.thump(126, 0.14, 0.28);
      fx.air(2400, 880, 0.094, 0.46);
      fx.ring(428, 390, 0.12, 0.098, { fm: 3.32, depth: 1100 });
    } else if (family === 'turret_pd') {
      fx.ring(283, 247, 0.09, 0.17, { fm: 5.22, depth: 2700 });
      fx.air(4500, 1700, 0.076, 0.4, { q: 0.76 });
    } else if (family === 'turret_kinetic') {
      fx.thump(104, 0.16, 0.32);
      fx.air(3900, 1030, 0.085, 0.43, { q: 0.55 });
      fx.air(1130, 750, 0.072, 0.32, { delay: 0.044 });
    } else if (family === 'psionic') {
      fx.ring(181, 192, 0.74, 0.16, { fm: 2.76, depth: 540, wet: true });
      fx.ring(185, 175, 0.8, 0.13, { wet: true, attack: 0.08 });
      fx.ring(525, 509, 0.59, 0.069, { wet: true, delay: 0.065, attack: 0.12 });
    } else if (family === 'mining') {
      fx.ring(123 + miningTier * 15, 122, 0.26, 0.16, { fm: 3.87, depth: 460 });
      fx.air(2440, 1780, 0.22, 0.29, { q: 1.9 });
    }
  }

  const lastImpactAt = Object.create(null);
  function playImpactSfx(kind, ev, t, origin) {
    const local = kind === 'player_hull' || kind === 'player_shield';
    const key = ev.attackerId === 'player' ? 'pilot_' + kind : kind;
    if (t < (lastImpactAt[key] ?? -99) + (local ? 0.045 : 0.07)) return;
    const damage = Number.isFinite(ev.damage) ? Math.max(0, ev.damage) : 15;
    const weight = 0.68 + Math.min(0.42, Math.sqrt(damage) * 0.07);
    const fx = beginSfx(t, weight * (local ? 1 : 0.41), { background: !!origin, origin });
    if (!fx) return;
    lastImpactAt[key] = t;
    if (kind === 'player_shield' || kind === 'npc_shield') {
      fx.air(4900, 890, 0.15, 0.41);
      fx.thump(74, 0.31, 0.36);
      fx.ring(218, 204, 0.43, 0.17, { fm: 2.79, depth: 1350, wet: true });
      if (local) fx.ring(449, 433, 0.56, 0.078, { wet: true, delay: 0.018, attack: 0.046 });
    } else {
      fx.thump(56, 0.52, 0.51);
      fx.air(3200, 160, 0.32, 0.8, { filter: 'lowpass', q: 3 });
      fx.ring(142, 116, 0.36, 0.21, { fm: 2.7, depth: 740, delay: 0.009 });
      if (local) fx.air(1220, 420, 0.24, 0.69, { delay: 0.06 + scatter() * 0.04, wet: true });
    }
  }

  function playShieldBreakSfx(ev, t, origin) {
    const { layer, isPlayer } = resolveShieldBreakKind(ev);
    const key = (isPlayer ? 'player_' : 'npc_') + layer;
    if (t < (lastImpactAt[key] ?? -99) + 0.075) return;
    const fx = beginSfx(t, isPlayer ? 1 : 0.55, { background: !isPlayer, origin });
    if (!fx) return;
    lastImpactAt[key] = t;
    if (layer === 'screen') {
      // Tension releases into a spray of crystalline fragments.
      fx.thump(62, 0.46, 0.42);
      fx.air(5600, 1360, 0.53, 0.49, { wet: true });
      fx.ring(269, 229, 0.62, 0.18, { fm: 3.72, depth: 2450, wet: true });
      fx.ring(838, 803, 0.72, 0.08, { delay: 0.045, fm: 1.41, depth: 1420, wet: true });
      fx.air(3700, 2300, 0.49, 0.3, { delay: 0.112, q: 2.4 });
    } else {
      fx.thump(48, 0.82, 0.53);
      fx.air(1860, 170, 0.62, 0.86, { filter: 'lowpass', q: 4 });
      fx.ring(126, 93, 0.74, 0.22, { fm: 1.46, depth: 520, wet: true });
      fx.thump(66, 0.49, 0.3, 0.122);
      fx.air(710, 210, 0.72, 0.66, { delay: 0.13, wet: true });
    }
  }

  let lastBlastAt = -99;
  function playExplosionSfx(t, origin) {
    // A chain reaction within one attack reads as a single rupture.
    if (t < lastBlastAt + 0.09) return;
    const fx = beginSfx(t, 1, { background: true, origin });
    if (!fx) return;
    lastBlastAt = t;
    // Initial rupture, pressure wave, then a staggered collapse in the distance.
    fx.air(4400, 780, 0.19, 0.53, { q: 0.65 });
    fx.thump(51, 1.13, 0.52, 0.014);
    fx.ring(128, 92, 0.68, 0.23, { fm: 1.3, depth: 630, delay: 0.027 });
    fx.air(1400, 100, 1.46, 1.05, { delay: 0.022, attack: 0.038, filter: 'lowpass', q: 5, wet: true });
    fx.thump(63, 0.77, 0.27, 0.14 + scatter() * 0.065);
    fx.air(2200, 390, 0.43, 0.52, { delay: 0.22 + scatter() * 0.1, wet: true });
    fx.air(920, 280, 0.68, 0.45, { delay: 0.37 + scatter() * 0.18 });
  }

  function playShipCue(typ, t, bus, origin) {
    const fx = beginSfx(t, 1, { bus, origin, background: !!origin });
    if (!fx) return;
    if (typ === 'docked' || typ === 'undocked' || typ === 'podCollected') {
      const release = typ === 'undocked';
      const small = typ === 'podCollected';
      fx.air(2800, 920, release ? 0.66 : 0.19, small ? 0.13 : 0.34, { attack: release ? 0.065 : 0.003 });
      fx.thump(small ? 128 : 79, small ? 0.14 : 0.47, small ? 0.13 : 0.38, release ? 0.01 : 0.048);
      fx.ring(small ? 523 : 214, small ? 514 : 203, 0.37, small ? 0.051 : 0.14,
        { delay: release ? 0 : 0.096, fm: 3.81, depth: 940, wet: true });
    } else if (typ === 'jumpRequested') {
      // Build through the transit and let the imbalance beat faster at the fold.
      fx.air(260, 2450, 2.38, 0.75, { attack: 1.54, wet: true });
      fx.ring(56, 78, 2.38, 0.34, { attack: 1.45 });
      fx.ring(119, 185, 2.28, 0.19, { attack: 1.42, fm: 2.4, depth: 310, wet: true });
      fx.ring(122, 208, 2.21, 0.15, { attack: 1.42, wet: true });
    } else if (typ === 'systemLoaded') {
      fx.thump(49, 1.36, 0.45);
      fx.air(2200, 280, 1.43, 0.61, { filter: 'lowpass', q: 4, wet: true });
      fx.ring(226, 213, 1.5, 0.15, { wet: true, attack: 0.14, fm: 2.93, depth: 380 });
      fx.ring(439, 427, 1.76, 0.079, { wet: true, attack: 0.27 });
    } else if (typ === 'engineOut') {
      fx.thump(79, 0.39, 0.32);
      fx.air(1250, 170, 0.48, 0.53);
      fx.ring(384, 377, 0.22, 0.12, { fm: 1.51, depth: 670 });
      fx.ring(384, 377, 0.34, 0.12, { delay: 0.19 });
    } else if (typ === 'sunHeat') {
      fx.air(760, 3400, 0.56, 0.11, { attack: 0.22 });
    } else if (typ === 'bodyHit') {
      fx.air(1380, 260, 0.37, 0.56);
      fx.ring(133, 117, 0.39, 0.14, { fm: 2.37, depth: 880 });
    }
  }

  function triggerMiningCutPulse(tier, t) {
    if (t < lastMineEventAt + 0.095) return;
    const fx = beginSfx(t, 1);
    if (!fx) return;
    lastMineEventAt = t;
    const f = 155 + 35 * tier + 120 * scatter();
    fx.ring(f, f * 0.93, 0.084, 0.085, { fm: 3.71, depth: 1700 });
    fx.air(2600 + scatter() * 1100, 950, 0.16, 0.27);
  }

  function triggerMiningBlockedPulse(t) {
    if (t < lastMineEventAt + 0.16) return;
    const fx = beginSfx(t, 1);
    if (!fx) return;
    lastMineEventAt = t;
    fx.thump(118, 0.21, 0.21);
    fx.ring(465, 449, 0.2, 0.11, { fm: 1.42, depth: 1040, wet: true });
    fx.air(1820, 1160, 0.123, 0.23);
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
      let fA = 132;
      let fB = 270;
      let bp = 260;
      let q = 1.8;
      if (active) {
        if (nextMode === 'cutting') {
          fA = 132 + nextTier * 13;
          fB = fA * 2.06;
          bp = fB + 95;
          q = 1.35;
          targetGain = 0.21;
        } else if (nextMode === 'blocked') {
          fA = 108;
          fB = 246;
          bp = 230;
          q = 1.6;
          targetGain = 0.19;
        } else {
          targetGain = 0.13;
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
      miningBed.lfoGain.gain.setTargetAtTime(reducedMotionOn ? 0 : (nextMode === 'blocked' ? 64 : 26), t, 0.05);
    } catch {
      /* ignore */
    }
  }

  /** Short synth cue. Allocates only on (rare) events. spec[7]=1 taps wet after the bus. */
  function tone(spec, t, bus, origin) {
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
      route(out, resolved, !!spec[7], origin);
      o.onended = () => {
        safeDisconnect(o);
        safeDisconnect(g);
        if (f) safeDisconnect(f);
        releaseOrigin(origin);
      };
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    } catch {
      releaseOrigin(origin);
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
      if (localSounds.size) updateLocalSounds(t, ctx.world?.currentSystem !== activeSystemId);

      for (let i = 0; i < evs.length; i++) {
        const ev = evs[i];
        if (!ev) continue;
        const typ = ev.type;
        if (typ === 'systemLoaded') {
          updateLocalSounds(t, true);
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
            const origin = cueOrigin(ev);
            if (origin === null) continue;
            const bus = cueBus(cueKey);
            let at = t;
            if (typ === 'playerFire') {
              playWeaponSfx(resolveWeaponSfxFamily(ev), true, ev, at);
            } else if (typ === 'npcFire') {
              at = lastNpcFireAt + VOLLEY_GAP;
              if (at < t) at = t;
              if (at <= t + VOLLEY_GAP * (VOLLEY_MAX - 1)) {
                lastNpcFireAt = at;
                playWeaponSfx(resolveWeaponSfxFamily(ev), false, ev, at, origin);
              }
            } else if (typ === 'playerHit') {
              playImpactSfx(resolveImpactKind(ev, true), ev, at);
            } else if (typ === 'npcHit' && !origin) {
              playImpactSfx(resolveImpactKind(ev, false), ev, at);
            } else if (typ === 'npcHit') {
              at = lastNpcHitAt + VOLLEY_GAP;
              if (at < t) at = t;
              if (at <= t + VOLLEY_GAP * (VOLLEY_MAX - 1)) {
                lastNpcHitAt = at;
                playImpactSfx(resolveImpactKind(ev, false), ev, at, origin);
              }
            } else if (typ === 'shieldDown') {
              playShieldBreakSfx(ev, at, origin);
            } else if (typ === 'npcDestroyed') {
              playExplosionSfx(at, origin);
            } else if (cue === LAYERED) {
              playShipCue(typ, at, bus, origin);
            } else {
              for (let j = 0; j < cue.length; j++) tone(cue[j], at, bus, origin);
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
      updateDrive(t);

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
            nextMiningPulseAt = t + 0.103 + scatter() * 0.045;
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
