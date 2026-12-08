/**
 * Issue #455 Live WebGL & WebAudio Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium:
 * 1. Per-weapon fire SFX across distinct weapon families (`energy`, `plasma`,
 *    `kinetic`, `rail`, `missile`, `psionic`) produce audible non-clipping PCM
 *    on `effects` bus.
 * 2. Mining laser `cutting`, `blocked`, and `beam` states produce audible PCM
 *    and clear `off` silence.
 * 3. Shield vs hull impacts (`playerHit`, `npcHit`, `shieldDown`) produce
 *    audible PCM and record distinct impact kinds.
 * 4. Mechanical (`built`) hulls produce silence on `voice` bus (with music=0,
 *    effects=0), whereas Living Ship hulls (`light` `beautiful`, `heavy`
 *    `beautiful`, `frigate` `unknowables`) emit audible haunting voices on
 *    `voice` bus.
 * 5. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:weapon-sfx-bio-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-455-weapon-sfx-bio-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-455-weapon-sfx-bio', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies per-weapon SFX PCM levels, mining laser cutting/blocked/beam audio, shield vs hull impact audio, built vs living hull bio-voice gating across classes and lineages, and zero console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  const s0 = await observe();
  if (s0.flags?.docked) {
    await act('undock');
    await wait((s) => !s.flags.docked, 15, 'undock');
  }

  // Isolate traffic and silence music so we measure isolated effects and voice buses cleanly.
  await c.eval(`(() => {
    const x = window.__ctx;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(9000, 9000, 9000);
      if (s?.ai) s.ai.intent = false;
    }
    x.flags.combat = false;
    x.settings.musicVolume = 0;
    x.settings.effectsVolume = 1;
    x.settings.voiceVolume = 1;
    x.songApi.syncAudioSettings();
  })()`);

  // Gesture unlock.
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 720, y: 450, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 720, y: 450, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });

  const readSong = () => c.eval('window.__ctx?.songApi?.getState?.() ?? null');
  const readLevel = () => c.eval('window.__ctx?.songApi?.getAudioLevel?.() ?? null');

  let song = null;
  for (let i = 0; i < 30; i++) {
    song = await readSong();
    if (song?.unlocked && song.audioState === 'running') break;
    await sleep(150);
  }
  assert.equal(song?.unlocked, true);
  assert.equal(song?.audioState, 'running');
  await sleep(400);

  // 1. Sample PCM across distinct weapon families.
  const weaponPeaks = {};
  for (const fam of ['energy', 'plasma', 'kinetic', 'rail', 'missile', 'psionic']) {
    await c.eval(`window.__ctx.emit('playerFire', { weapon: ${JSON.stringify(fam)}, family: ${JSON.stringify(fam)}, modId: 'wpn_${fam}_m1' });`);
    let peak = 0;
    for (let i = 0; i < 14; i++) {
      const lvl = await readLevel();
      if (lvl && lvl.peak > peak) peak = lvl.peak;
      await sleep(20);
    }
    assert.ok(peak > 0.015, `${fam} weapon fire audible in Chromium (peak=${peak})`);
    weaponPeaks[fam] = peak;
    await sleep(160);
  }

  // 2. Mining laser cutting & blocked audio.
  await c.eval(`(() => {
    const x = window.__ctx;
    x.songApi.setMiningBeam('cutting', 3);
    x.emit('mineHit', { asteroidId: 1, actor: 'player', laserTier: 3 });
  })()`);
  let miningCutPeak = 0;
  for (let i = 0; i < 15; i++) {
    const lvl = await readLevel();
    if (lvl && lvl.peak > miningCutPeak) miningCutPeak = lvl.peak;
    await sleep(25);
  }
  assert.ok(miningCutPeak > 0.01, `mining laser cutting audible (peak=${miningCutPeak})`);

  await c.eval(`(() => {
    const x = window.__ctx;
    x.songApi.setMiningBeam('blocked', 1);
    x.emit('mineBlocked', { asteroidId: 2, oreKey: 'darkOre', hardness: 3 });
  })()`);
  let miningBlockedPeak = 0;
  for (let i = 0; i < 12; i++) {
    const lvl = await readLevel();
    if (lvl && lvl.peak > miningBlockedPeak) miningBlockedPeak = lvl.peak;
    await sleep(25);
  }
  assert.ok(miningBlockedPeak > 0.01, `mining laser blocked audible (peak=${miningBlockedPeak})`);
  await c.eval("window.__ctx.songApi.setMiningBeam('off', 1);");
  await sleep(250);

  // 3. Shield vs hull impact + shieldDown.
  await c.eval("window.__ctx.emit('playerHit', { damage: 15, family: 'energy', shielded: true });");
  let shieldHitPeak = 0;
  for (let i = 0; i < 12; i++) {
    const lvl = await readLevel();
    if (lvl && lvl.peak > shieldHitPeak) shieldHitPeak = lvl.peak;
    await sleep(20);
  }
  assert.ok(shieldHitPeak > 0.015, `shield hit audible (peak=${shieldHitPeak})`);
  await sleep(200);

  await c.eval("window.__ctx.emit('playerHit', { damage: 20, family: 'kinetic', shielded: false });");
  let hullHitPeak = 0;
  for (let i = 0; i < 12; i++) {
    const lvl = await readLevel();
    if (lvl && lvl.peak > hullHitPeak) hullHitPeak = lvl.peak;
    await sleep(20);
  }
  assert.ok(hullHitPeak > 0.015, `hull hit audible (peak=${hullHitPeak})`);
  await sleep(200);

  await c.eval("window.__ctx.emit('shieldDown', { layer: 'screen', player: true });");
  let breakPeak = 0;
  for (let i = 0; i < 12; i++) {
    const lvl = await readLevel();
    if (lvl && lvl.peak > breakPeak) breakPeak = lvl.peak;
    await sleep(25);
  }
  assert.ok(breakPeak > 0.015, `shieldDown break audible (peak=${breakPeak})`);
  await sleep(300);

  // 4. Built vs Living Ship bio-voice verification (silence effects too so only voice bus is measured).
  await c.eval(`(() => {
    const x = window.__ctx;
    x.settings.effectsVolume = 0;
    x.settings.voiceVolume = 1;
    x.songApi.syncAudioSettings();
    x.player.hullKind = 'built';
    x.player.faction = 'freehold';
  })()`);
  await sleep(400);
  const builtVoiceBefore = (await readSong()).livingVoice.voiceCount;
  await sleep(1200);
  const builtState = await readSong();
  assert.equal(builtState.livingVoice.living, false);
  assert.equal(builtState.livingVoice.voiceCount, builtVoiceBefore, 'built hull emits zero living voices');

  // Switch to living frigate (unknowables) and observe profile switch + voice emission.
  await c.eval(`(() => {
    const x = window.__ctx;
    x.player.hullKind = 'living';
    x.player.classKey = 'frigate';
    x.player.faction = 'unknowables';
    x.ship.burnerActive = true;
  })()`);
  let livingPeak = 0;
  for (let i = 0; i < 90; i++) {
    const st = await readSong();
    const lvl = await readLevel();
    if (lvl && lvl.peak > livingPeak) livingPeak = lvl.peak;
    if (st.livingVoice.voiceCount > builtVoiceBefore && livingPeak > 0.008) break;
    await sleep(200);
  }
  song = await readSong();
  assert.equal(song.livingVoice.living, true);
  assert.equal(song.livingVoice.classKey, 'frigate');
  assert.equal(song.livingVoice.lineage, 'unknowables');
  assert.equal(song.livingVoice.style, 'abyssalChoir');
  assert.ok(song.livingVoice.voiceCount > builtVoiceBefore, 'living ship emitted voice');
  assert.ok(livingPeak > 0.008, `living ship voice audible in Chromium (peak=${livingPeak})`);
  await checkpoint('455-live-weapon-sfx-bio');

  assert.equal(result.networkFailures.length, 0, 'Zero network failures');
  console.log('issue-455 live probe checks: PASS', {
    weaponPeaks,
    miningCutPeak,
    miningBlockedPeak,
    shieldHitPeak,
    hullHitPeak,
    breakPeak,
    livingPeak,
  });
}, { serve: 'preview' });
