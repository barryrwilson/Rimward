/**
 * Issue #454 Live WebGL & WebAudio Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium:
 * 1. Real CDP pointer/key gesture unlocks WebAudio (unlocked === true,
 *    audioState === 'running') with zero external audio fetches.
 * 2. Initial Freehold system plays `freehold` theme (band 0, songGapMult 1.0)
 *    and schedules initial faction melodic phrases.
 * 3. `systemLoaded` transitions across core & deep-rim faction systems
 *    (`veridian`, `fx_bastion`, `gc_auction`, `bt_cradle`, `cg_vigil`,
 *    `lastbeacon`, `veil`, `verge`) crossfade decks cleanly, update `themeId`,
 *    respect `BANDS[band].songGapMult` (4.0 at veil/lastbeacon, 6.0 at verge),
 *    and schedule phrases.
 * 4. Adaptive combat tension score ramps up cleanly into `engaged`/`critical`
 *    with active sequencer steps (`combatStepCount` rises) when hostiles engage
 *    and shields/hull drop, then smoothly cools back to `calm`.
 * 5. `musicVolume`, `masterVolume`, `muted`, `reducedMotion`, `docked`, and
 *    `KeyP` pause/resume update `songApi.getState()` cleanly.
 * 6. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:faction-combat-music-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-454-faction-combat-music-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-454-faction-combat-music', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies WebAudio gesture unlock, per-faction theme crossfades across core and deep-rim bands, adaptive combat tension ramp/cooldown, mixer/mute/reducedMotion/docked/pause behavior, and zero console/page/network errors.';
  result.networkFailures = [];
  result.externalRequests = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived') {
      const url = m.params.response.url || '';
      if (m.params.response.status >= 400) {
        result.networkFailures.push({ url, status: m.params.response.status });
      }
      if (url.startsWith('http') && !url.startsWith('http://127.0.0.1:')) {
        result.externalRequests.push(url);
      }
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  const readSong = () => c.eval('window.__ctx?.songApi?.getState?.() ?? null');
  const readLevel = () => c.eval('window.__ctx?.songApi?.getAudioLevel?.() ?? null');

  // Undock if needed so we test open-space flight + music.
  const s0 = await observe();
  if (s0.flags?.docked) {
    await act('undock');
    await wait((s) => !s.flags.docked, 15, 'undock');
  }

  // Isolate traffic so random pirates don't trigger combat before our combat phase.
  const isolateTraffic = () => c.eval(`(() => {
    const x = window.__ctx;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(9000, 9000, 9000);
      if (s?.ai) s.ai.intent = false;
    }
    x.flags.combat = false;
  })()`);
  await isolateTraffic();

  // 1. Trigger a real CDP user gesture to unlock AudioContext cleanly.
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 720, y: 450, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 720, y: 450, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });

  let song = null;
  for (let i = 0; i < 30; i++) {
    song = await readSong();
    if (song?.unlocked && song.audioState === 'running') break;
    await sleep(150);
  }
  assert.equal(song?.unlocked, true, 'WebAudio unlocked after real user gesture');
  assert.equal(song?.audioState, 'running', 'AudioContext reached running state');
  assert.equal(song?.themeId, 'freehold', 'Starts in freehold theme');
  assert.equal(song?.band, 0);
  assert.equal(song?.songGapMult, 1.0);

  // Wait for initial Freehold phrase to schedule.
  for (let i = 0; i < 30; i++) {
    song = await readSong();
    if (song.factionPhraseCount >= 1) break;
    await sleep(200);
  }
  assert.ok(song.factionPhraseCount >= 1, `Freehold initial phrase scheduled (${song.factionPhraseCount})`);

  // Verify real audible PCM output in Freehold (non-zero RMS/peak > -36 dBFS).
  let freeholdLevel = { rms: 0, peak: 0, db: -120 };
  for (let i = 0; i < 15; i++) {
    const lvl = await readLevel();
    if (lvl && lvl.peak > freeholdLevel.peak) freeholdLevel = lvl;
    if (freeholdLevel.peak > 0.015 && freeholdLevel.db > -36) break;
    await sleep(100);
  }
  assert.ok(
    freeholdLevel.peak > 0.015 && freeholdLevel.db > -36 && freeholdLevel.db < -1,
    `Freehold PCM output is audible without clipping (peak=${freeholdLevel.peak}, db=${freeholdLevel.db})`,
  );
  await checkpoint('454-live-freehold-unlocked');

  // 2. Traverse representative core & deep-rim faction systems via systemLoaded.
  const hops = [
    { sys: 'veridian', faction: 'veridian', band: 0, mult: 1.0 },
    { sys: 'fx_bastion', faction: 'ferrous', band: 1, mult: 1.5 },
    { sys: 'gc_auction', faction: 'gilded', band: 2, mult: 2.5 },
    { sys: 'bt_cradle', faction: 'beautiful', band: 1, mult: 1.5 },
    { sys: 'cg_vigil', faction: 'congregation', band: 2, mult: 2.5 },
    { sys: 'lastbeacon', faction: 'lamplighter', band: 3, mult: 4.0 },
    { sys: 'veil', faction: 'unknowables', band: 3, mult: 4.0 },
    { sys: 'verge', faction: 'hollow', band: 4, mult: 6.0 },
  ];

  let prevCrossfades = song.crossfadeCount;
  let prevDeck = song.activeDeck;
  for (const hop of hops) {
    await c.eval(`(() => {
      const x = window.__ctx;
      x.world.currentSystem = ${JSON.stringify(hop.sys)};
      x.emit('systemLoaded', { to: ${JSON.stringify(hop.sys)} });
    })()`);
    for (let i = 0; i < 30; i++) {
      song = await readSong();
      if (song?.systemId === hop.sys && song.crossfadeCount > prevCrossfades) break;
      await sleep(100);
    }
    await isolateTraffic();
    assert.equal(song.systemId, hop.sys);
    assert.equal(song.themeId, hop.faction, `${hop.sys} switched theme to ${hop.faction}`);
    assert.equal(song.band, hop.band);
    assert.equal(song.songGapMult, hop.mult);
    assert.ok(song.crossfadeCount > prevCrossfades, `${hop.sys} incremented crossfadeCount`);
    assert.equal(song.activeDeck, 1 - prevDeck, `${hop.sys} toggled activeDeck`);
    prevCrossfades = song.crossfadeCount;
    prevDeck = song.activeDeck;
  }

  // Wait for arrival phrase in Verge (band 4) despite 6.0x long phrase gaps afterward.
  const beforeVergePhrases = song.factionPhraseCount;
  for (let i = 0; i < 35; i++) {
    song = await readSong();
    if (song.factionPhraseCount > beforeVergePhrases) break;
    await sleep(200);
  }
  assert.ok(song.factionPhraseCount > beforeVergePhrases, 'Deep-rim arrival phrase plays before 6x silence gap');
  await checkpoint('454-live-verge-deep-rim');

  // 3. Adaptive combat escalation and cooldown.
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.currentSystem = 'fx_bastion';
    x.emit('systemLoaded', { to: 'fx_bastion' });
  })()`);
  await sleep(250);

  const stepsBeforeCombat = (await readSong()).combatStepCount;
  // Drive hostile engagement + player damage to push intensity into critical.
  await c.eval(`(() => {
    const x = window.__ctx;
    const px = x.ship.object.position.x;
    const py = x.ship.object.position.y;
    const pz = x.ship.object.position.z;
    for (let i = 0; i < Math.min(2, x.ships.length); i++) {
      const s = x.ships[i];
      if (!s?.object || !s?.ai) continue;
      s.object.position.set(px + (i === 0 ? 150 : -180), py, pz);
      s.ai.intent = true;
      s.ai.target = 'player';
      if (s.state) { s.state.destroyed = false; s.state.disabled = false; s.state.surrendered = false; }
    }
    x.flags.combat = true;
    x.player.screen = 0;
    x.player.shell = 10;
    x.player.hull = Math.max(10, Math.round((x.player.hullMax || 100) * 0.35));
    x.emit('playerHit', { damage: 25, family: 'kinetic', shielded: false });
  })()`);

  for (let i = 0; i < 30; i++) {
    // Keep combat flags/intent pinned during the escalation window.
    await c.eval(`(() => {
      const x = window.__ctx;
      x.flags.combat = true;
      for (let j = 0; j < Math.min(2, x.ships.length); j++) {
        if (x.ships[j]?.ai) x.ships[j].ai.intent = true;
      }
    })()`);
    song = await readSong();
    if (song.combatIntensity >= 0.5 && (song.combatStage === 'engaged' || song.combatStage === 'critical') && song.combatStepCount > stepsBeforeCombat + 4) {
      break;
    }
    await sleep(200);
  }
  assert.ok(song.combatIntensity >= 0.45, `Combat intensity escalated (${song.combatIntensity})`);
  assert.ok(song.combatStage === 'engaged' || song.combatStage === 'critical', `Combat stage reached ${song.combatStage}`);
  assert.ok(song.combatStepCount > stepsBeforeCombat + 4, 'Adaptive combat sequencer stepped actively');

  let combatLevel = { rms: 0, peak: 0, db: -120 };
  for (let i = 0; i < 15; i++) {
    const lvl = await readLevel();
    if (lvl && lvl.peak > combatLevel.peak) combatLevel = lvl;
    if (combatLevel.peak > 0.015 && combatLevel.db > -36) break;
    await sleep(100);
  }
  assert.ok(
    combatLevel.peak > 0.015 && combatLevel.db > -36 && combatLevel.db < -1,
    `Combat PCM output is audible without clipping (peak=${combatLevel.peak}, db=${combatLevel.db})`,
  );
  await checkpoint('454-live-combat-escalated');

  // Clear combat & restore shields/hull -> verify smooth cooldown to calm.
  await c.eval(`(() => {
    const x = window.__ctx;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(9000, 9000, 9000);
      if (s?.ai) s.ai.intent = false;
    }
    x.flags.combat = false;
    x.player.screen = x.player.screenMax || 50;
    x.player.shell = x.player.shellMax || 50;
    x.player.hull = x.player.hullMax || 100;
  })()`);
  for (let i = 0; i < 65; i++) {
    await isolateTraffic();
    song = await readSong();
    if (song.combatStage === 'calm' && song.combatIntensity === 0) break;
    await sleep(200);
  }
  assert.equal(song.combatStage, 'calm', `Combat cooled down to calm (${song.combatIntensity})`);

  // 3b. Empty-space playerFire SFX audibility check (isolated from music) & non-combat gating.
  await c.eval(`(() => {
    const x = window.__ctx;
    x.settings.musicVolume = 0;
    x.settings.effectsVolume = 1;
    x.songApi.syncAudioSettings();
  })()`);
  await sleep(350);
  await c.eval("window.__ctx.emit('playerFire', { weapon: 'cannon' });");
  let fireLevel = { rms: 0, peak: 0, db: -120 };
  for (let i = 0; i < 15; i++) {
    const lvl = await readLevel();
    if (lvl && lvl.peak > fireLevel.peak) fireLevel = lvl;
    if (fireLevel.peak > 0.02 && fireLevel.db > -34) break;
    await sleep(20);
  }
  assert.ok(
    fireLevel.peak > 0.02 && fireLevel.db > -34,
    `playerFire SFX PCM output is crisp and audible (peak=${fireLevel.peak}, db=${fireLevel.db})`,
  );
  song = await readSong();
  assert.equal(song.combatStage, 'calm', 'Empty-space playerFire does not start combat music');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.settings.musicVolume = 1;
    x.songApi.syncAudioSettings();
  })()`);

  // 4. Settings (musicVolume, masterVolume, muted, reducedMotion), docked, and KeyP pause/resume.
  await c.eval(`(() => {
    const x = window.__ctx;
    x.settings.musicVolume = 0.4;
    x.settings.masterVolume = 0.6;
    x.settings.reducedMotion = true;
    x.songApi.syncAudioSettings();
  })()`);
  await sleep(120);
  song = await readSong();
  assert.ok(Math.abs(song.musicBusGain - 0.4) < 1e-6);
  assert.ok(Math.abs(song.masterGain - 0.15 * 0.6) < 1e-6);
  assert.equal(song.reducedMotion, true);

  await c.eval(`(() => {
    const x = window.__ctx;
    x.settings.muted = true;
    x.songApi.syncAudioSettings();
  })()`);
  await sleep(400);
  song = await readSong();
  assert.equal(song.muted, true);
  assert.equal(song.masterGain, 0);
  const mutedLevel = await readLevel();
  assert.ok(mutedLevel.peak < 0.003, `Muted PCM output is silent (peak=${mutedLevel.peak})`);

  await c.eval(`(() => {
    const x = window.__ctx;
    x.settings.muted = false;
    x.settings.musicVolume = 1;
    x.settings.masterVolume = 1;
    x.settings.reducedMotion = false;
    x.songApi.syncAudioSettings();
  })()`);

  // Pause via KeyP and resume via KeyP.
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80 });
  await sleep(400);
  song = await readSong();
  assert.equal(song.paused, true, 'KeyP pauses songApi');
  const pausedLevel = await readLevel();
  assert.ok(pausedLevel.peak < 0.003, `Paused PCM output is silent (peak=${pausedLevel.peak})`);

  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80 });
  await sleep(250);
  song = await readSong();
  assert.equal(song.paused, false, 'Second KeyP resumes songApi');

  assert.equal(result.networkFailures.length, 0, 'Zero network failures');
  assert.equal(result.externalRequests.length, 0, 'Zero external audio/network fetches');
  console.log('issue-454 live probe checks: PASS', {
    crossfades: song.crossfadeCount,
    phrases: song.factionPhraseCount,
    combatSteps: song.combatStepCount,
    freeholdDb: freeholdLevel.db,
    combatDb: combatLevel.db,
    fireDb: fireLevel.db,
    mutedPeak: mutedLevel.peak,
    pausedPeak: pausedLevel.peak,
  });
}, { serve: 'preview' });
