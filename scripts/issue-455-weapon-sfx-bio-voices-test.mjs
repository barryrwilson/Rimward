/**
 * Issue #455 automated test:
 * - Verifies all 18 weapon families resolve cleanly and synthesize distinct
 *   procedural SFX routed through `effects` bus with throttling, polyphony cap,
 *   and transient node cleanup.
 * - Verifies mining laser `beam`, `cutting` (`mineHit` + `setMiningBeam`), and
 *   `blocked` (`mineBlocked` + `setMiningBeam`) audio paths.
 * - Verifies distinct shield-hit vs hull-hit SFX on both `playerHit` and `npcHit`,
 *   plus `shieldDown` (`screen` vs `shell`) and `npcDestroyed`.
 * - Verifies mechanical (`built`) hulls emit zero Living Ship whalesong while
 *   preserving §29 `songShift` (`answering`/`deepened`/`answered`), and all 6
 *   Living Ship hull classes × 2 lineages (`beautiful`/`unknowables`) emit
 *   distinct voice profiles on `voice` bus.
 * - Verifies `combat.js` emits `{ shielded, family }` on `npcHit` and
 *   `agent-schema.js` `sanitizeEvent` handles it cleanly.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHIP_CLASSES, SYSTEMS } from '../src/game/state.js';
import {
  MIN_GAP_BY_FAMILY,
  WEAPON_SFX_FAMILIES,
  resolveImpactKind,
  resolveShieldBreakKind,
  resolveWeaponSfxFamily,
  sizeScaleForMod,
} from '../src/game/weapon-sfx.js';
import {
  LINEAGE_COLORING,
  LIVING_VOICE_PROFILES,
  resolveLivingVoiceProfile,
} from '../src/game/living-voice.js';
import { sanitizeEvent } from '../src/game/agent-schema.js';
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
  return { getElementById() { return null; } };
}

function makeCtx(overrides = {}) {
  return {
    systems: SYSTEMS,
    world: { currentSystem: 'freehold', time: 0 },
    bio: { mood: 'serene' },
    flags: { combat: false, docked: false, paused: false },
    gate: { jumping: false },
    player: {
      classKey: 'light',
      faction: 'beautiful',
      hullKind: 'living',
      hull: 100,
      hullMax: 100,
      screen: 50,
      screenMax: 50,
      shell: 50,
      shellMax: 50,
      destroyed: false,
    },
    ship: { burnerActive: false, object: { position: { x: 0, y: 0, z: 0 } } },
    ships: [],
    lastEvents: [],
    events: [],
    settings: {
      masterVolume: 1,
      musicVolume: 0,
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
    }
    setValueAtTime(v) { this.value = v; }
    exponentialRampToValueAtTime(v) {
      assert.ok(Number.isFinite(v) && v > 0, `exponentialRamp must be > 0, got ${v}`);
      this.value = v;
    }
    linearRampToValueAtTime(v) { this.value = v; }
    setTargetAtTime(v) {
      assert.ok(Number.isFinite(v), `setTargetAtTime must be finite, got ${v}`);
      this.value = v;
    }
  }

  class MockNode {
    constructor(kind) {
      this.kind = kind;
      this.connections = new Set();
      this.everConnected = new Set();
      this.disconnected = false;
    }
    connect(target) {
      this.connections.add(target);
      this.everConnected.add(target);
      return target;
    }
    disconnect() {
      this.connections.clear();
      this.disconnected = true;
    }
  }

  class MockGain extends MockNode {
    constructor(ac) { super('gain'); this.ac = ac; this.gain = new MockParam(1); }
  }
  class MockFilter extends MockNode {
    constructor(ac) { super('filter'); this.ac = ac; this.type = 'lowpass'; this.frequency = new MockParam(350); this.Q = new MockParam(1); }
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
    start(t = 0) { this.startedAt = t; }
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
    start(t = 0, offset = 0) { this.startedAt = t; this.offset = offset; }
    stop(t = 0) {
      this.stoppedAt = t;
      this.ac.scheduledStops.push(this);
    }
  }
  class MockConvolver extends MockNode {
    constructor(ac) { super('convolver'); this.ac = ac; this.buffer = null; }
  }
  class MockDelay extends MockNode {
    constructor(ac) { super('delay'); this.ac = ac; this.delayTime = new MockParam(0); }
  }
  class MockStereoPanner extends MockNode {
    constructor(ac) { super('stereoPanner'); this.ac = ac; this.pan = new MockParam(0); }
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
    createGain() { const g = new MockGain(this); this.gains.push(g); return g; }
    createBiquadFilter() { const f = new MockFilter(this); this.filters.push(f); return f; }
    createOscillator() { return new MockOscillator(this); }
    createBufferSource() { return new MockBufferSource(this); }
    createConvolver() { const c = new MockConvolver(this); this.convolvers.push(c); return c; }
    createDelay() { return new MockDelay(this); }
    createStereoPanner() { return new MockStereoPanner(this); }
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { numberOfChannels: channels, length, sampleRate, getChannelData(c) { return data[c]; } };
    }
    resume() { this.state = 'running'; return Promise.resolve(); }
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

// 1. Pure weapon-sfx & living-voice resolution checks.
assert.equal(WEAPON_SFX_FAMILIES.length, 18);
assert.equal(resolveWeaponSfxFamily({ weapon: 'cannon' }), 'energy');
assert.equal(resolveWeaponSfxFamily({ weapon: 'turret' }), 'turret');
assert.equal(resolveWeaponSfxFamily({ family: 'rail', weapon: 'rail' }), 'rail');
assert.equal(resolveWeaponSfxFamily({ family: 'turret_pd', weapon: 'turret' }), 'turret_pd');
assert.equal(resolveWeaponSfxFamily({ family: 'mining' }), 'mining');
assert.equal(resolveWeaponSfxFamily({}), 'energy');
assert.ok(sizeScaleForMod('wpn_plasma_l1') < sizeScaleForMod('wpn_plasma_m1'));
assert.ok(sizeScaleForMod('wpn_plasma_m1') < sizeScaleForMod('wpn_plasma_s1'));
assert.equal(resolveImpactKind({ shielded: true }, true), 'player_shield');
assert.equal(resolveImpactKind({ shielded: false }, true), 'player_hull');
assert.equal(resolveImpactKind({ shielded: true }, false), 'npc_shield');
assert.equal(resolveImpactKind({ shielded: false }, false), 'npc_hull');
assert.deepEqual(resolveShieldBreakKind({ layer: 'shell', player: true }), { layer: 'shell', isPlayer: true });
assert.deepEqual(resolveShieldBreakKind({ layer: 'screen', actor: 'npc' }), { layer: 'screen', isPlayer: false });

const livingClasses = ['light', 'cutter', 'heavy', 'ace', 'freighter', 'frigate'];
const seenVoiceStyles = new Set();
const seenVoiceBases = new Set();
for (const ck of livingClasses) {
  const prof = LIVING_VOICE_PROFILES[ck];
  assert.ok(prof, `profile exists for ${ck}`);
  assert.ok(!seenVoiceStyles.has(prof.style), `${ck} has unique style`);
  assert.ok(!seenVoiceBases.has(prof.baseHz), `${ck} has unique baseHz`);
  seenVoiceStyles.add(prof.style);
  seenVoiceBases.add(prof.baseHz);
}
assert.notEqual(LINEAGE_COLORING.beautiful.pitchMult, LINEAGE_COLORING.unknowables.pitchMult);
assert.notEqual(LINEAGE_COLORING.beautiful.fmRatioMult, LINEAGE_COLORING.unknowables.fmRatioMult);

// 2. Verify combat.js npcHit emits additive { shielded, family } & agent-schema tolerates it.
const here = dirname(fileURLToPath(import.meta.url));
const combatSrc = readFileSync(join(here, '..', 'src', 'systems', 'combat.js'), 'utf8');
const npcHitEmitCount = (combatSrc.match(/ctx\.emit\('npcHit',\s*\{[^}]*shielded:/g) || []).length;
assert.equal(npcHitEmitCount, 3, 'all 3 npcHit emit sites in combat.js include shielded and family');
const sanitizedNpcHit = sanitizeEvent({
  type: 'npcHit',
  t: 1.5,
  targetId: 'npc-1',
  targetName: 'Raider',
  damage: 14,
  shielded: true,
  family: 'plasma',
  attackerId: 'player',
  attackerName: 'Vesper',
});
assert.ok(sanitizedNpcHit && sanitizedNpcHit.type === 'npcHit' && sanitizedNpcHit.damage === 14);

// 3. Mock WebAudio end-to-end checks.
const origWindow = globalThis.window;
const origDocument = globalThis.document;
try {
  const { MockAudioContext, instances } = createMockAudioContextClass();
  const win = makeStubWindow();
  win.AudioContext = MockAudioContext;
  globalThis.window = win;
  globalThis.document = makeStubDocument();

  const ctx = makeCtx();
  const song = initSong(ctx);
  win.dispatch('pointerdown');
  assert.equal(instances.length, 1);
  const ac = instances[0];

  const effectsGainNode = ac.gains[4]; // buses.effects
  const voiceGainNode = ac.gains[5]; // buses.voice

  function hasConnectionTo(node, target, visited = new Set()) {
    if (!node || visited.has(node)) return false;
    visited.add(node);
    if (node === target) return true;
    const links = node.everConnected || node.connections;
    if (!links) return false;
    for (const next of links) {
      if (hasConnectionTo(next, target, visited)) return true;
    }
    return false;
  }

  // Test all 18 weapon families produce distinct signatures & route to effectsGainNode.
  const weaponFingerprints = new Map();
  for (const fam of WEAPON_SFX_FAMILIES) {
    const oscStart = ac.oscillators.length;
    const bufStart = ac.bufferSources.length;
    ctx.lastEvents = [{ type: 'playerFire', weapon: fam, family: fam, modId: `wpn_${fam}_s1`, salvoCount: 4 }];
    ac.advance(Math.max(0.25, (MIN_GAP_BY_FAMILY[fam] || 0.08) + 0.05));
    song.update(0.05);
    ctx.lastEvents = [];

    const newOscs = ac.oscillators.slice(oscStart);
    const newBufs = ac.bufferSources.slice(bufStart);
    assert.ok(newOscs.length > 0 || newBufs.length > 0, `${fam} created audio nodes`);
    const routedToEffects = [...newOscs, ...newBufs].some((n) => hasConnectionTo(n, effectsGainNode));
    assert.equal(routedToEffects, true, `${fam} routes to effects bus`);

    const fp = newOscs.map((o) => `${o.type}:${Math.round(o.frequency.value)}`).join('|') + `#n${newBufs.length}`;
    weaponFingerprints.set(fam, fp);
  }
  const uniqueFps = new Set(weaponFingerprints.values());
  assert.ok(uniqueFps.size >= 15, `expected highly distinct weapon signatures, got ${uniqueFps.size}/${WEAPON_SFX_FAMILIES.length}`);

  // Test NPC fire across weapon families (thinner amplitude).
  const nearShip = { object: { position: { x: 0, y: 30, z: 40 } } };
  const npcOscBefore = ac.oscillators.length;
  ctx.lastEvents = [{ type: 'npcFire', weapon: 'turret', target: 'player', ship: nearShip }];
  ac.advance(0.15);
  song.update(0.05);
  ctx.lastEvents = [];
  assert.ok(ac.oscillators.length > npcOscBefore, 'npcFire turret schedules SFX');

  // Test shield vs hull impacts on both playerHit and npcHit + shieldDown + npcDestroyed.
  for (const [typ, ev, expectedKind] of [
    ['playerHit', { type: 'playerHit', damage: 15, family: 'energy', shielded: true }, 'player_shield'],
    ['playerHit', { type: 'playerHit', damage: 15, family: 'kinetic', shielded: false }, 'player_hull'],
    ['npcHit', { type: 'npcHit', damage: 12, family: 'plasma', shielded: true, attackerId: 'player' }, 'npc_shield'],
    ['npcHit', { type: 'npcHit', damage: 12, family: 'rail', shielded: false, attackerId: 'player' }, 'npc_hull'],
  ]) {
    const o0 = ac.oscillators.length;
    ctx.lastEvents = [ev];
    ac.advance(0.2);
    song.update(0.05);
    ctx.lastEvents = [];
    const created = ac.oscillators.slice(o0);
    assert.ok(created.length > 0, `${typ} (${expectedKind}) created oscillators`);
    assert.equal(ctx.songApi.getState().sfx.lastImpactKind, expectedKind);
  }

  for (const layer of ['screen', 'shell']) {
    const o0 = ac.oscillators.length;
    ctx.lastEvents = [{ type: 'shieldDown', layer, player: true }];
    ac.advance(0.2);
    song.update(0.05);
    ctx.lastEvents = [];
    assert.ok(ac.oscillators.slice(o0).length >= 2, `shieldDown (${layer}) synthesized layered break`);
  }

  const exp0 = ac.oscillators.length;
  ctx.lastEvents = [{ type: 'npcDestroyed', ship: nearShip }];
  ac.advance(0.2);
  song.update(0.05);
  ctx.lastEvents = [];
  assert.ok(ac.oscillators.slice(exp0).length >= 2, 'npcDestroyed synthesized explosion');

  // Test mining laser continuous bed + cutting + blocked pulses.
  ctx.songApi.setMiningBeam('beam', 2);
  assert.equal(ctx.songApi.getState().sfx.miningMode, 'beam');
  ctx.songApi.setMiningBeam('cutting', 3);
  const mineCutOsc0 = ac.oscillators.length;
  for (let i = 0; i < 6; i++) {
    ac.advance(0.05);
    song.update(0.05);
  }
  assert.ok(ac.oscillators.slice(mineCutOsc0).length > 0, 'continuous cutting schedules mineral sizzle pulses');

  const mineHitOsc0 = ac.oscillators.length;
  ctx.lastEvents = [{ type: 'mineHit', asteroidId: 1, actor: 'player', laserTier: 2 }];
  ac.advance(0.2);
  song.update(0.05);
  ctx.lastEvents = [];
  assert.ok(ac.oscillators.slice(mineHitOsc0).length > 0, 'mineHit triggers cutting pulse');

  ctx.songApi.setMiningBeam('blocked', 1);
  const mineBlkOsc0 = ac.oscillators.length;
  ctx.lastEvents = [{ type: 'mineBlocked', asteroidId: 2, oreKey: 'darkOre', hardness: 3 }];
  ac.advance(0.25);
  song.update(0.05);
  ctx.lastEvents = [];
  assert.ok(ac.oscillators.slice(mineBlkOsc0).length > 0, 'mineBlocked triggers deflection buzz');
  ctx.songApi.setMiningBeam('off', 1);

  // Test built hull gating: zero living voices emitted on built hulls, §29 echoes still work.
  ctx.player.hullKind = 'built';
  ctx.player.faction = 'freehold';
  song.update(0.05);
  assert.equal(resolveLivingVoiceProfile(ctx).living, false);
  const builtCountBefore = ctx.songApi.getState().livingVoice.voiceCount;
  const builtOscBefore = ac.oscillators.length;
  for (let i = 0; i < 120; i++) {
    ac.advance(0.2);
    song.update(0.2);
  }
  assert.equal(ctx.songApi.getState().livingVoice.voiceCount, builtCountBefore, 'built hull emits zero living ship voices');
  assert.equal(ac.oscillators.slice(builtOscBefore).some((o) => hasConnectionTo(o, voiceGainNode)), false, 'built hull produces no voice-bus ship vocals without songShift');

  // §29 songShift mystery echo still works on built hull.
  ctx.lastEvents = [{ type: 'songShift', reason: 'convergence' }];
  ac.advance(0.05);
  song.update(0.05);
  ctx.lastEvents = [];
  const shiftOscBefore = ac.oscillators.length;
  for (let i = 0; i < 160; i++) {
    ac.advance(0.2);
    song.update(0.2);
  }
  assert.equal(ctx.songApi.getState().whalesong.answering, true);
  assert.equal(ctx.songApi.getState().livingVoice.voiceCount, builtCountBefore, 'built voiceCount stays 0 on §29 echo');
  assert.equal(ac.oscillators.slice(shiftOscBefore).some((o) => hasConnectionTo(o, voiceGainNode)), true, '§29 mystery echo still reaches voice bus');

  // Test all 6 Living Ship classes × 2 lineages + burner/mood.
  ctx.player.hullKind = 'living';
  let prevVoiceCount = ctx.songApi.getState().livingVoice.voiceCount;
  for (const lineage of ['beautiful', 'unknowables']) {
    ctx.player.faction = lineage;
    for (const ck of livingClasses) {
      ctx.player.classKey = ck;
      ctx.ship.burnerActive = ck === 'ace';
      ctx.bio.mood = ck === 'heavy' ? 'pained' : 'serene';
      const o0 = ac.oscillators.length;
      for (let i = 0; i < 160; i++) {
        ac.advance(0.2);
        song.update(0.2);
        if (ctx.songApi.getState().livingVoice.voiceCount > prevVoiceCount) break;
      }
      const lv = ctx.songApi.getState().livingVoice;
      assert.equal(lv.living, true);
      assert.equal(lv.classKey, ck);
      assert.equal(lv.lineage, lineage);
      assert.equal(lv.style, LIVING_VOICE_PROFILES[ck].style);
      assert.ok(lv.voiceCount > prevVoiceCount, `${lineage} ${ck} emitted living voice`);
      assert.equal(ac.oscillators.slice(o0).some((o) => hasConnectionTo(o, voiceGainNode)), true, `${lineage} ${ck} routed to voice bus`);
      prevVoiceCount = lv.voiceCount;
    }
  }

  // Transient node cleanup verification.
  ac.advance(10);
  const disconnected = ac.oscillators.slice(17).filter((o) => o.disconnected).length;
  assert.ok(disconnected > 50, `transient SFX and voice oscillators disconnected (${disconnected})`);

  // The drive reuses one continuous noise source. Locate its gain by the
  // signal path so the test does not depend on the order of gain creation.
  const stream = ac.bufferSources.find((n) => n.loop);
  assert.ok(stream && hasConnectionTo(stream, effectsGainNode));
  ctx.ship.speed = SHIP_CLASSES.light.cruise;
  ctx.ship.burnerActive = false;
  ctx.player.classKey = 'light';
  song.update(0.05);
  const drive = ac.gains.find((g) => hasConnectionTo(stream, g)
    && g.connections.has(effectsGainNode) && g.gain.value > 0);
  assert.ok(drive, 'cruise produces engine pressure on effects');
  const cruise = drive.gain.value;
  ctx.ship.burnerActive = true;
  song.update(0.05);
  assert.ok(drive.gain.value > cruise, 'afterburner intensifies the drive');
  for (const [obj, flag] of [[ctx.flags, 'docked'], [ctx.flags, 'paused'], [ctx.gate, 'jumping'],
    [ctx.player, 'destroyed'], [ctx.player, 'engineOut'], [ctx.ship, 'driftActive']]) {
    obj[flag] = true;
    song.update(0.05);
    assert.equal(drive.gain.value, 0, `no sustained drive during ${flag}`);
    obj[flag] = false;
    song.update(0.05);
    assert.ok(drive.gain.value > 0);
  }
  ctx.settings.effectsVolume = 0;
  ctx.songApi.syncAudioSettings();
  assert.equal(effectsGainNode.gain.value, 0);
  ctx.settings.effectsVolume = 1;
  ctx.ship.speed = SHIP_CLASSES.light.creep;
  ctx.ship.burnerActive = false;
  song.update(0.05);
  assert.equal(drive.gain.value, 0, 'passive creep stays silent');
  assert.equal(ac.bufferSources.filter((n) => n.loop).length, 1);

  function play(events, dt) {
    ac.advance(dt);
    ctx.lastEvents = events;
    song.update(dt);
    ctx.lastEvents = [];
    return ctx.songApi.getState().sfx.activeVoices;
  }
  const shot = { type: 'playerFire', family: 'energy' };
  const burstStart = ac.bufferSources.length;
  assert.equal(play([{ ...shot, type: 'npcFire', ship: nearShip }, shot, shot], 1), 2,
    'coincident NPC fire leaves one player shot audible, duplicates throttled');
  assert.equal(play([shot], 1), 1);
  assert.equal(play([shot], 1), 1);
  const grains = ac.bufferSources.slice(burstStart).filter((n) => hasConnectionTo(n, effectsGainNode));
  assert.ok(new Set(grains.map((n) => n.offset)).size >= 4, 'repeated shots vary the noise slice');
  for (const g of grains) {
    assert.ok(g.offset >= 0 && g.offset + g.stoppedAt - g.startedAt <= g.buffer.length / g.buffer.sampleRate);
  }
  assert.equal(play(Array(25).fill({ type: 'npcDestroyed', ship: nearShip }), 1), 1, 'simultaneous blasts coalesce');
  assert.equal(play([], 1.2), 1, 'the delayed debris still holds the voice slot');
  assert.equal(play([], 1), 0);
  const shell = { type: 'shieldDown', layer: 'shell', ship: nearShip };
  assert.equal(play(Array(24).fill(shell), 1), 1, 'simultaneous shell ruptures coalesce');
  for (let n = 0; n < 8; n++) play([shell, { ...shell, layer: 'screen' }], 0.08);
  assert.equal(ctx.songApi.getState().sfx.activeVoices, 14, 'NPCs leave capacity for pilot cues');
  const volley = WEAPON_SFX_FAMILIES.map((family) => ({ type: 'playerFire', family }));
  assert.equal(play(volley, 0.01), 18, 'bounded total voices');
  assert.equal(play([], 3), 0, 'every voice slot released');
  assert.ok(grains.every((n) => n.disconnected), 'transient grain sources disconnected');

  // #531. Inspect the actual sends at the effects bus, independent of
  // event counters, music scheduling and the random per-layer pitch.
  const listener = ctx.ship.object.position;
  const farShip = { object: { position: { x: 5000, y: 0, z: 0 } } };
  const remote = { type: 'npcFire', weapon: 'cannon', ship: farShip, target: nearShip };
  const fire = { ...remote, ship: nearShip, target: farShip };
  function effectSends(events) {
    const start = ac.gains.length;
    play(events, 2);
    return ac.gains.slice(start).filter((g) => g.connections.has(effectsGainNode));
  }
  for (const event of [
    fire, { ...fire, weapon: 'missile' }, { ...fire, weapon: 'turret' },
    { type: 'npcHit', ship: nearShip, attackerId: 'raider' }, shell,
    ...['engineOut', 'npcDisabled', 'npcSurrendered', 'npcDestroyed'].map((type) => ({ type, ship: nearShip })),
  ]) {
    for (const d of [50, 300, 600, 800, 5000]) {
      listener.x = d;
      const sends = effectSends([event]);
      const label = event.type + ' at x=' + d;
      if (d >= 800) assert.equal(sends.length, 0, label);
      else {
        assert.ok(sends.length > 0, label);
        const x = Math.min(1, (800 - Math.hypot(d, 30, 40)) / 700);
        assert.ok(sends.every((g) => Math.abs(g.gain.value - x * x * (3 - 2 * x)) < 1e-6), label);
      }
    }
  }

  listener.x = 0;
  assert.equal(effectSends([remote, { ...remote, ship: null }]).length, 0);
  assert.equal(play([...Array(20).fill(remote), fire], 2), 1, 'far shots cannot starve a nearby volley');
  const blast = effectSends([{ type: 'npcDestroyed', ship: nearShip }]);
  assert.equal(blast.length, 2, 'both dry and reverberant explosion layers');
  assert.ok(blast.some((g) => g.connections.has(ac.gains[8])), 'wet effects send shares attenuation');
  listener.x = 450;
  play([], 0.05);
  assert.ok(blast.every((g) => g.gain.value > 0 && g.gain.value < 0.5));
  listener.x = 0;
  play([], 0.05);
  assert.ok(blast.every((g) => g.gain.value === 1), 'approach restores level');
  listener.x = 800;
  play([], 0.05);
  assert.ok(blast.every((g) => g.gain.value === 0), 'leaving range fades delayed layers');
  listener.x = 0;
  const tail = effectSends([shell]);
  assert.ok(blast.every((g) => g.disconnected), 'last layer releases the distance gains');
  play([{ type: 'systemLoaded', to: ctx.world.currentSystem }], 0.05);
  assert.ok(tail.length && tail.every((g) => g.gain.value === 0), 'new system silences prior tails');

  for (const ship of [nearShip, farShip]) {
    const point = ship.object.position;
    const pod = { mesh: { position: point } };
    assert.equal(effectSends([{ type: 'mineHit', actor: 'npc', point },
      { type: 'podSpawned', pod }, { type: 'npcPodCollected', ship, pod }]).length, 0);
    assert.equal(ctx.songApi.getState().sfx.miningMode, 'off');
    for (const event of [shot, { type: 'playerHit' }, { type: 'shieldDown', player: true },
      { type: 'engineOut', player: true }, { type: 'npcHit', ship, attackerId: 'player' },
      { type: 'npcSurrendered', ship, causer: 'player' },
      { type: 'mineHit', actor: 'player', point }, { type: 'podCollected', pod }]) {
      assert.ok(effectSends([event]).length, 'pilot feedback for ' + event.type);
    }
  }
  assert.equal(play([{ type: 'npcHit', ship: nearShip },
    { type: 'npcHit', ship: farShip, attackerId: 'player' }], 2), 2, 'independent hit feedback');

  console.log('issue-455 weapon SFX & living voices test: PASS', {
    weaponFamilies: uniqueFps.size,
    livingVoices: prevVoiceCount,
    disconnected,
  });
} finally {
  globalThis.window = origWindow;
  globalThis.document = origDocument;
}
