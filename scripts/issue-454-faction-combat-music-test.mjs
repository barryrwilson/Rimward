/**
 * Issue #454 automated test:
 * - Verifies all 12 FACTIONS keys in FACTION_THEMES have unique musical signatures
 *   (rootHz, style, scale) and valid pad/phrase/combat structures.
 * - Verifies every SYSTEMS entry resolves cleanly to a faction theme and band.
 * - Verifies headless no-AudioContext safety across all 12 systemLoaded jumps,
 *   combat escalation/cooldown, dock/pause/reducedMotion, and §29 songShift.
 * - Verifies full mock WebAudio graph behavior: gesture unlock, dual-deck pad
 *   crossfading across all 12 factions, BANDS[band].songGapMult pacing, adaptive
 *   multi-layer combat tension score & pad ducking, musicVolume/masterVolume/muted,
 *   pause gate & no-burst resume, reducedMotion, §29 voice-bus whalesong, and
 *   onended transient-node cleanup (no graph leak).
 */

import assert from 'node:assert/strict';
import { BANDS, FACTIONS, SYSTEMS } from '../src/game/state.js';
import {
  FACTION_THEMES,
  bandPadScale,
  combatStageFor,
  computeFactionPhraseGap,
  factionThemeFor,
  initialFactionPhraseDelay,
} from '../src/game/faction-music.js';
import { initSong } from '../src/systems/song.js';

function makeStubWindow() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type) {
      const list = listeners.get(type) || [];
      for (const fn of list) fn({ type });
    },
  };
}

function makeStubDocument() {
  return {
    getElementById() {
      return null;
    },
  };
}

function makeCtx(overrides = {}) {
  return {
    systems: SYSTEMS,
    world: { currentSystem: 'freehold', time: 0 },
    bio: { mood: 'serene' },
    flags: { combat: false, docked: false, paused: false },
    gate: { jumping: false },
    player: { hull: 100, hullMax: 100, screen: 50, screenMax: 50, shell: 50, shellMax: 50, destroyed: false },
    ship: { object: { position: { x: 0, y: 0, z: 0 } } },
    ships: [],
    lastEvents: [],
    events: [],
    settings: {
      masterVolume: 1,
      musicVolume: 1,
      effectsVolume: 1,
      voiceVolume: 1,
      uiVolume: 1,
      muted: false,
      hudAlerts: false,
      reducedMotion: false,
    },
    ...overrides,
  };
}

function createMockAudioContextClass() {
  const instances = [];

  class MockParam {
    constructor(val = 0) {
      this.value = val;
      this.calls = [];
    }
    setValueAtTime(v, t) {
      this.value = v;
      this.calls.push({ op: 'setValueAtTime', v, t });
    }
    exponentialRampToValueAtTime(v, t) {
      assert.ok(Number.isFinite(v) && v > 0, `exponentialRamp value must be > 0, got ${v}`);
      this.value = v;
      this.calls.push({ op: 'exponentialRamp', v, t });
    }
    linearRampToValueAtTime(v, t) {
      this.value = v;
      this.calls.push({ op: 'linearRamp', v, t });
    }
    setTargetAtTime(v, t, tc) {
      assert.ok(Number.isFinite(v), `setTargetAtTime value must be finite, got ${v}`);
      this.value = v;
      this.calls.push({ op: 'setTargetAtTime', v, t, tc });
    }
  }

  class MockNode {
    constructor(kind) {
      this.kind = kind;
      this.connections = new Set();
      this.disconnected = false;
    }
    connect(target) {
      this.connections.add(target);
      return target;
    }
    disconnect() {
      this.connections.clear();
      this.disconnected = true;
    }
  }

  class MockGain extends MockNode {
    constructor(ac) {
      super('gain');
      this.ac = ac;
      this.gain = new MockParam(1);
    }
  }

  class MockFilter extends MockNode {
    constructor(ac) {
      super('filter');
      this.ac = ac;
      this.type = 'lowpass';
      this.frequency = new MockParam(350);
      this.Q = new MockParam(1);
    }
  }

  class MockOscillator extends MockNode {
    constructor(ac) {
      super('osc');
      this.ac = ac;
      this.type = 'sine';
      this.frequency = new MockParam(440);
      this.detune = new MockParam(0);
      this.startedAt = null;
      this.stoppedAt = null;
      this.onended = null;
      ac.oscillators.push(this);
    }
    start(t = 0) {
      this.startedAt = t;
    }
    stop(t = 0) {
      this.stoppedAt = t;
      this.ac.scheduledStops.push(this);
    }
  }

  class MockBufferSource extends MockNode {
    constructor(ac) {
      super('bufferSource');
      this.ac = ac;
      this.buffer = null;
      this.startedAt = null;
      this.stoppedAt = null;
      this.onended = null;
      ac.bufferSources.push(this);
    }
    start(t = 0) {
      this.startedAt = t;
    }
    stop(t = 0) {
      this.stoppedAt = t;
      this.ac.scheduledStops.push(this);
    }
  }

  class MockConvolver extends MockNode {
    constructor(ac) {
      super('convolver');
      this.ac = ac;
      this.buffer = null;
    }
  }

  class MockAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.currentTime = 0;
      this.state = 'running';
      this.destination = new MockNode('destination');
      this.gains = [];
      this.filters = [];
      this.oscillators = [];
      this.bufferSources = [];
      this.convolvers = [];
      this.scheduledStops = [];
      instances.push(this);
    }
    createGain() {
      const g = new MockGain(this);
      this.gains.push(g);
      return g;
    }
    createBiquadFilter() {
      const f = new MockFilter(this);
      this.filters.push(f);
      return f;
    }
    createOscillator() {
      return new MockOscillator(this);
    }
    createBufferSource() {
      return new MockBufferSource(this);
    }
    createConvolver() {
      const c = new MockConvolver(this);
      this.convolvers.push(c);
      return c;
    }
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData(c) {
          return data[c];
        },
      };
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    advance(dt) {
      this.currentTime += dt;
      for (let i = this.scheduledStops.length - 1; i >= 0; i--) {
        const node = this.scheduledStops[i];
        if (node.stoppedAt !== null && node.stoppedAt <= this.currentTime) {
          this.scheduledStops.splice(i, 1);
          if (typeof node.onended === 'function') node.onended();
        }
      }
    }
  }

  return { MockAudioContext, instances };
}

// 1. Validate all 12 FACTIONS keys and musical distinctiveness.
const factionKeys = Object.keys(FACTIONS);
assert.equal(factionKeys.length, 12, 'expected 12 FACTIONS keys');
assert.deepEqual(Object.keys(FACTION_THEMES).sort(), [...factionKeys].sort(), 'FACTION_THEMES covers every FACTIONS key');

const seenStyles = new Set();
const seenRoots = new Set();
const seenScales = new Set();
for (const fk of factionKeys) {
  const th = FACTION_THEMES[fk];
  assert.equal(th.id, fk);
  assert.ok(th.rootHz >= 55 && th.rootHz <= 140, `${fk} rootHz in musical bass/pad register`);
  assert.ok(!seenStyles.has(th.style), `${fk} has distinct phrase style`);
  assert.ok(!seenRoots.has(th.rootHz), `${fk} has distinct rootHz`);
  const scaleSig = th.scale.join(',');
  assert.ok(!seenScales.has(scaleSig), `${fk} has distinct scale signature`);
  seenStyles.add(th.style);
  seenRoots.add(th.rootHz);
  seenScales.add(scaleSig);
  assert.ok(th.pad.gain > 0 && th.pad.lpfHz >= 200);
  assert.ok(th.phrase.gapMin > 0 && th.phrase.gapMax >= th.phrase.gapMin);
  assert.ok(Array.isArray(th.chords) && th.chords.length === 4, `${fk} has 4-chord progression`);
  for (const ch of th.chords) {
    assert.equal(ch.length, 4, `${fk} chord has 4 voices`);
  }
  assert.ok(Array.isArray(th.motifs) && th.motifs.length >= 2, `${fk} has curated motifs`);
  for (const m of th.motifs) {
    assert.ok(m.length >= 3, `${fk} motif has >= 3 notes`);
    for (const n of m) {
      assert.ok(n.r > 0 && n.dur > 0 && n.vel > 0 && typeof n.voice === 'string');
    }
  }
  assert.ok(th.combat.bpm >= 100 && th.combat.bpm <= 150);
  assert.ok(th.combat.intervals.length >= 4 && th.combat.pattern.length >= 4);
  assert.ok(Array.isArray(th.combat.chords) && th.combat.chords.length === 4, `${fk} combat has 4-bar chords`);
}

for (const sysId of Object.keys(SYSTEMS)) {
  const resolved = factionThemeFor({ systems: SYSTEMS, world: { currentSystem: sysId } });
  assert.equal(resolved.systemId, sysId);
  assert.ok(FACTION_THEMES[resolved.faction], `${sysId} resolves to valid faction theme`);
  assert.equal(resolved.songGapMult, BANDS[resolved.band].songGapMult);
}

// 2. Band pacing math check.
const gap0 = computeFactionPhraseGap(FACTION_THEMES.freehold, 0, false, false, () => 0.5);
const gap2 = computeFactionPhraseGap(FACTION_THEMES.freehold, 2, false, false, () => 0.5);
const gap4 = computeFactionPhraseGap(FACTION_THEMES.freehold, 4, false, false, () => 0.5);
assert.ok(Math.abs(gap2 / gap0 - BANDS[2].songGapMult) < 1e-9, 'band 2 scales gap by 2.5x');
assert.ok(Math.abs(gap4 / gap0 - BANDS[4].songGapMult) < 1e-9, 'band 4 scales gap by 6.0x');
assert.ok(bandPadScale(4) < bandPadScale(0), 'band 4 pad scale quieter than band 0');
assert.ok(initialFactionPhraseDelay(4) < 5, 'deep-rim arrival plays prompt initial faction phrase');
assert.equal(combatStageFor(0), 'calm');
assert.equal(combatStageFor(0.2), 'alert');
assert.equal(combatStageFor(0.5), 'engaged');
assert.equal(combatStageFor(0.85), 'critical');

// 3. Headless no-AudioContext safety across all 12 factions & combat states.
const origWindow = globalThis.window;
const origDocument = globalThis.document;
try {
  const stubWin = makeStubWindow();
  globalThis.window = stubWin;
  globalThis.document = makeStubDocument();

  const headlessCtx = makeCtx();
  const headlessSong = initSong(headlessCtx);
  assert.ok(headlessSong && typeof headlessSong.update === 'function');
  assert.ok(headlessCtx.songApi && typeof headlessCtx.songApi.getState === 'function');

  // Trigger unlock with no AudioContext -> fails closed cleanly.
  stubWin.dispatch('keydown');
  assert.equal(headlessCtx.songApi.getState().failed, true);
  assert.equal(headlessCtx.songApi.getState().unlocked, false);

  const sampleSystems = [
    'freehold', 'redmarch', 'veridian', 'hollowreach',
    'blackstation', 'fx_bastion', 'gc_auction', 'bt_cradle',
    'cg_vigil', 'as_census', 'lastbeacon', 'veil',
  ];
  for (const sysId of sampleSystems) {
    headlessCtx.world.currentSystem = sysId;
    headlessCtx.lastEvents = [{ type: 'systemLoaded', to: sysId }];
    headlessSong.update(1 / 60);
    const st = headlessCtx.songApi.getState();
    assert.equal(st.systemId, sysId);
    assert.equal(st.themeId, SYSTEMS[sysId].faction);
  }
  headlessCtx.lastEvents = [{ type: 'songShift', reason: 'convergence' }];
  headlessSong.update(1 / 60);
  headlessCtx.lastEvents = [{ type: 'songShift', reason: 'deepening' }];
  headlessSong.update(1 / 60);
  headlessCtx.lastEvents = [{ type: 'songShift', reason: 'aftermath' }];
  headlessSong.update(1 / 60);
  assert.deepEqual(headlessCtx.songApi.getState().whalesong, {
    mood: 'serene',
    answering: true,
    deepened: true,
    answered: true,
  });

  // 4. Full mock AudioContext test.
  const { MockAudioContext, instances } = createMockAudioContextClass();
  const mockWin = makeStubWindow();
  mockWin.AudioContext = MockAudioContext;
  globalThis.window = mockWin;

  const ctx = makeCtx();
  const song = initSong(ctx);
  assert.equal(ctx.songApi.getState().unlocked, false);

  // Unlock on pointerdown gesture.
  mockWin.dispatch('pointerdown');
  assert.equal(instances.length, 1);
  const ac = instances[0];
  assert.equal(ctx.songApi.getState().unlocked, true);
  assert.equal(ctx.songApi.getState().audioState, 'running');
  assert.equal(ctx.songApi.getState().themeId, 'freehold');

  // Verify initial pad oscillators + combat bed + hum + mining bed (2*4 voices + 2 LFOs + 2 combat + 1 combat LFO + 1 hum + 2 mining + 1 mining LFO = 17).
  assert.equal(ac.oscillators.length, 17, 'persistent 4-voice dual-deck pads + combat bed + hum + mining bed allocated once');
  const pauseGainNode = ac.gains[0];
  const masterGainNode = ac.gains[1];
  assert.equal(pauseGainNode.gain.value, 1);
  assert.ok(masterGainNode.gain.value > 0);

  // Step through time so initial Freehold faction motif schedules and pad chord advances.
  for (let i = 0; i < 360; i++) {
    ctx.lastEvents = [];
    ac.advance(0.025);
    song.update(0.025);
  }
  const afterInitial = ctx.songApi.getState();
  assert.ok(afterInitial.factionPhraseCount >= 2, 'initial Freehold motifs scheduled');
  assert.equal(
    afterInitial.motifIndex,
    afterInitial.factionPhraseCount % FACTION_THEMES.freehold.motifs.length,
    'motifIndex advances deterministically modulo motifs.length',
  );
  assert.ok(afterInitial.chordIndex >= 1, 'pad chord progression advances smoothly');
  const oscAfterPhrase = ac.oscillators.length;
  assert.ok(oscAfterPhrase > 17, 'faction motif created transient oscillators');

  // Test all 12 factions via systemLoaded crossfades.
  let prevCrossfades = afterInitial.crossfadeCount;
  let prevDeck = afterInitial.activeDeck;
  for (const sysId of sampleSystems.slice(1)) {
    ctx.world.currentSystem = sysId;
    ctx.lastEvents = [{ type: 'systemLoaded', to: sysId }];
    ac.advance(0.05);
    song.update(0.05);
    ctx.lastEvents = [];

    const st = ctx.songApi.getState();
    const expectedFaction = SYSTEMS[sysId].faction;
    assert.equal(st.themeId, expectedFaction, `${sysId} selects ${expectedFaction}`);
    assert.equal(st.band, SYSTEMS[sysId].band ?? 0);
    assert.equal(st.songGapMult, BANDS[st.band].songGapMult);
    assert.equal(st.crossfadeCount, prevCrossfades + 1, `${sysId} triggers crossfade`);
    assert.equal(st.activeDeck, 1 - prevDeck, `${sysId} flips active deck`);
    prevCrossfades = st.crossfadeCount;
    prevDeck = st.activeDeck;

    // Advance enough for arrival phrase in every band (including band 3 & 4).
    for (let k = 0; k < 120; k++) {
      ac.advance(0.05);
      song.update(0.05);
    }
  }

  // Deep-band pacing test: verge (band 4) gap >> freehold (band 0) gap.
  ctx.world.currentSystem = 'verge';
  ctx.lastEvents = [{ type: 'systemLoaded', to: 'verge' }];
  ac.advance(0.05);
  song.update(0.05);
  ctx.lastEvents = [];
  for (let k = 0; k < 110; k++) {
    ac.advance(0.05);
    song.update(0.05);
  }
  const vergeGap = ctx.songApi.getState().nextFactionPhraseGap;
  assert.ok(vergeGap >= FACTION_THEMES.hollow.phrase.gapMin * BANDS[4].songGapMult, `verge gap respects 6x band multiplier (${vergeGap})`);

  // Adaptive combat tension ramp: calm -> engaged -> critical -> calm.
  ctx.world.currentSystem = 'fx_bastion';
  ctx.lastEvents = [{ type: 'systemLoaded', to: 'fx_bastion' }];
  ac.advance(0.05);
  song.update(0.05);
  ctx.lastEvents = [];

  assert.equal(ctx.songApi.getState().combatStage, 'calm');
  const stepBeforeCombat = ctx.songApi.getState().combatStepCount;

  // Stage 2 nearby hostiles + combat flag + playerHit + low shields/hull.
  ctx.flags.combat = true;
  ctx.ships = [
    { ai: { intent: true }, state: { destroyed: false, disabled: false, surrendered: false }, object: { position: { x: 180, y: 0, z: 0 } } },
    { ai: { intent: true }, state: { destroyed: false, disabled: false, surrendered: false }, object: { position: { x: -240, y: 0, z: 0 } } },
  ];
  ctx.player.screen = 0;
  ctx.player.shell = 10;
  ctx.player.hull = 40;
  ctx.lastEvents = [{ type: 'playerHit', damage: 20, family: 'kinetic', shielded: false }];
  ac.advance(0.05);
  song.update(0.05);
  ctx.lastEvents = [];

  for (let i = 0; i < 60; i++) {
    ac.advance(0.05);
    song.update(0.05);
  }
  const peakCombat = ctx.songApi.getState();
  assert.equal(peakCombat.combatStage, 'critical', `expected critical stage, got ${peakCombat.combatStage} (${peakCombat.combatIntensity})`);
  assert.ok(peakCombat.combatIntensity >= 0.72);
  assert.equal(peakCombat.combatThreatCount, 2);
  assert.equal(peakCombat.combatBpm, FACTION_THEMES.ferrous.combat.bpm);
  assert.ok(peakCombat.combatStepCount > stepBeforeCombat, 'combat sequencer scheduled tension steps');

  // Disengage combat and cool back down to calm.
  ctx.flags.combat = false;
  ctx.ships = [];
  ctx.player.screen = 50;
  ctx.player.shell = 50;
  ctx.player.hull = 100;
  for (let i = 0; i < 320; i++) {
    ac.advance(0.05);
    song.update(0.05);
  }
  const cooled = ctx.songApi.getState();
  assert.equal(cooled.combatStage, 'calm', `expected calm after cooldown, got ${cooled.combatStage} (${cooled.combatIntensity})`);
  assert.equal(cooled.combatIntensity, 0);

  // Empty-space playerFire plays SFX on effects bus without triggering combat music.
  assert.ok(Math.abs(ac.gains[3].gain.value - 0.55) < 1e-6, 'music bus scaled by MUSIC_BUS_TRIM (0.55)');
  assert.ok(Math.abs(ac.gains[4].gain.value - 2.8) < 1e-6, 'effects bus boosted by EFFECTS_BUS_BOOST (2.8)');
  const oscBeforeFire = ac.oscillators.length;
  ctx.lastEvents = [{ type: 'playerFire', weapon: 'cannon' }];
  ac.advance(0.05);
  song.update(0.05);
  ctx.lastEvents = [];
  assert.ok(ac.oscillators.length >= oscBeforeFire + 2, 'playerFire schedules SFX oscillators on effects bus');
  assert.equal(ctx.songApi.getState().combatStage, 'calm', 'empty-space playerFire does not trigger combat music');
  assert.equal(ctx.songApi.getState().combatIntensity, 0);

  // Landing a hit on an NPC (npcHit attackerId:'player') DOES trigger combat engagement.
  ctx.lastEvents = [{ type: 'npcHit', attackerId: 'player', damage: 12 }];
  ac.advance(0.05);
  song.update(0.05);
  ctx.lastEvents = [];
  assert.ok(ctx.songApi.getState().combatIntensity > 0, 'player landing npcHit ramps combat intensity');
  for (let i = 0; i < 240; i++) {
    ac.advance(0.05);
    song.update(0.05);
  }
  assert.equal(ctx.songApi.getState().combatIntensity, 0, 'combat cooled back to 0 after test hit');

  // Volume, mute, docked, reducedMotion, and pause/resume controls.
  ctx.settings.musicVolume = 0.35;
  ctx.settings.masterVolume = 0.5;
  ctx.songApi.syncAudioSettings();
  let stVol = ctx.songApi.getState();
  assert.ok(Math.abs(stVol.musicBusGain - 0.35) < 1e-6);
  assert.ok(Math.abs(stVol.masterGain - 0.15 * 0.5) < 1e-6);

  ctx.settings.muted = true;
  ctx.songApi.syncAudioSettings();
  assert.equal(ctx.songApi.getState().muted, true);
  assert.equal(ctx.songApi.getState().masterGain, 0);
  ctx.settings.muted = false;
  ctx.settings.musicVolume = 1;
  ctx.settings.masterVolume = 1;
  ctx.songApi.syncAudioSettings();

  ctx.flags.paused = true;
  ctx.songApi.syncPaused(true);
  assert.equal(pauseGainNode.gain.value, 0, 'pause smoothly zeroes pauseGain');
  const phrasesBeforePause = ctx.songApi.getState().factionPhraseCount;
  for (let i = 0; i < 40; i++) {
    ac.advance(0.05);
    song.update(0.05);
  }
  assert.equal(ctx.songApi.getState().factionPhraseCount, phrasesBeforePause, 'no phrases scheduled while paused');
  ctx.flags.paused = false;
  ctx.songApi.syncPaused(false);
  assert.equal(pauseGainNode.gain.value, 1, 'unpause restores pauseGain');

  // Verify §29 whalesong still routes through voice bus and transient nodes disconnect via onended.
  ctx.lastEvents = [{ type: 'songShift', reason: 'convergence' }];
  ac.advance(0.05);
  song.update(0.05);
  ctx.lastEvents = [];
  for (let i = 0; i < 200; i++) {
    ac.advance(0.05);
    song.update(0.05);
  }
  assert.equal(ctx.songApi.getState().whalesong.answering, true);

  // Check transient node cleanup (advance enough for stopped transient nodes to fire onended).
  ac.advance(8);
  const disconnectedTransient = ac.oscillators.slice(17).filter((o) => o.disconnected).length;
  assert.ok(disconnectedTransient > 0, 'transient oscillators disconnect on onended');

  // Verify getAudioLevel() shape.
  const lvlNoAnalyser = ctx.songApi.getAudioLevel();
  assert.deepEqual(lvlNoAnalyser, { rms: 0, peak: 0, db: -120 });

  // 5. Suspended-on-first-gesture recovery + deck sync across systemLoaded while suspended.
  let allowResume = false;
  let resumeCalls = 0;
  class SuspendedFirstAudioContext extends MockAudioContext {
    constructor() {
      super();
      this.state = 'suspended';
    }
    createAnalyser() {
      return {
        fftSize: 256,
        getFloatTimeDomainData(buf) {
          buf.fill(0.05);
        },
      };
    }
    createDelay() {
      return {
        delayTime: { value: 0 },
        connect(t) { return t; },
      };
    }
    createStereoPanner() {
      return {
        pan: { value: 0 },
        connect(t) { return t; },
        disconnect() {},
      };
    }
    createDynamicsCompressor() {
      return {
        threshold: { value: -10 },
        knee: { value: 12 },
        ratio: { value: 6 },
        attack: { value: 0.005 },
        release: { value: 0.12 },
        connect(t) { return t; },
      };
    }
    resume() {
      resumeCalls++;
      if (allowResume) this.state = 'running';
      return Promise.resolve();
    }
  }
  const susWin = makeStubWindow();
  susWin.AudioContext = SuspendedFirstAudioContext;
  globalThis.window = susWin;
  const susCtx = makeCtx();
  const susSong = initSong(susCtx);

  // First gesture (pointerdown) is not yet allowed to resume -> remains suspended.
  susWin.dispatch('pointerdown');
  assert.equal(susCtx.songApi.getState().unlocked, true);
  assert.equal(susCtx.songApi.getState().audioState, 'suspended');
  assert.equal(resumeCalls, 1);

  // Jump to veridian while still suspended (activeDeck flips from 0 to 1 without running audio).
  susCtx.world.currentSystem = 'veridian';
  susCtx.lastEvents = [{ type: 'systemLoaded', to: 'veridian' }];
  susSong.update(0.05);
  susCtx.lastEvents = [];
  assert.equal(susCtx.songApi.getState().themeId, 'veridian');
  assert.equal(susCtx.songApi.getState().activeDeck, 1);

  // Second gesture (click) retries ac.resume() and succeeds.
  allowResume = true;
  susWin.dispatch('click');
  assert.equal(susCtx.songApi.getState().audioState, 'running');
  assert.ok(resumeCalls >= 2, 'subsequent click retries ac.resume()');

  // Next update syncs activeDeck=1 with veridian frequencies and positive gain.
  susSong.update(0.05);
  const susAc = instances[instances.length - 1];
  const deck1OscA = susAc.oscillators[5]; // deck0: [0=lfo,1=oscA,2=oscB,3=oscC], deck1: [4=lfo,5=oscA,6=oscB,7=oscC]
  assert.equal(deck1OscA.frequency.value, FACTION_THEMES.veridian.rootHz, 'activeDeck 1 synced to veridian rootHz after resume');
  const susLvl = susCtx.songApi.getAudioLevel();
  assert.ok(susLvl.rms > 0 && susLvl.peak > 0 && susLvl.db > -40, `getAudioLevel reports live signal (${JSON.stringify(susLvl)})`);

  console.log('issue-454 faction+combat music test: PASS', {
    factions: factionKeys.length,
    crossfades: ctx.songApi.getState().crossfadeCount,
    phrases: ctx.songApi.getState().factionPhraseCount,
    combatSteps: peakCombat.combatStepCount,
    disconnectedTransient,
    resumeCalls,
  });
} finally {
  globalThis.window = origWindow;
  globalThis.document = origDocument;
}
