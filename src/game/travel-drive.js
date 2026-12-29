/**
 * X4-style Travel Drive — two-gear orbital flight helper + procedural Web Audio spool.
 *
 * Keeps normal local flight weighty and deliberate (so 4 km stations and 240 u gates
 * loom massively), while letting the pilot spool up Travel Drive (KeyZ or Shift+1) to
 * cross 80-150 km X4-sized sectors in 15-35 seconds.
 *
 * States on ctx.ship:
 *   travelState: 'off' | 'spooling' | 'engaged'
 *   travelSpool: 0..1 spool charge progress
 *   travelFactor: 0..1 smooth speed blend
 *   travelCooldownUntil: world.time cooldown after combat damage interrupt
 *   highwayActive: true when riding a glowing orbital transit corridor
 */

import { SHIP_CLASSES, TRAVEL_DRIVE } from './state.js';

export function travelSpeedFor(ctx) {
  const cfg = ctx?.config?.ship;
  if (cfg && Number.isFinite(cfg.travelSpeed) && cfg.travelSpeed > 0) {
    return cfg.travelSpeed;
  }
  const key = ctx?.player?.classKey || 'light';
  const cls = Object.hasOwn(SHIP_CLASSES, key) ? SHIP_CLASSES[key] : SHIP_CLASSES.light;
  return (cls && Number.isFinite(cls.travel) && cls.travel > 0) ? cls.travel : 1550;
}

export function isTravelActive(ctx) {
  const st = ctx?.ship?.travelState;
  return st === 'spooling' || st === 'engaged';
}

export function clearTravelDrive(ctx, reason = '') {
  const ship = ctx?.ship;
  if (!ship) return;
  const wasOn = ship.travelState && ship.travelState !== 'off';
  ship.travelState = 'off';
  ship.travelSpool = 0;
  if (reason === 'hit') {
    const now = Number.isFinite(ctx?.world?.time) ? ctx.world.time : 0;
    ship.travelCooldownUntil = now + TRAVEL_DRIVE.interruptCooldown;
  }
  if (wasOn && reason) {
    const msg = reason === 'hit'
      ? 'Travel Drive disrupted — hull hit!'
      : reason === 'proximity'
        ? 'Travel Drive disengaged — station proximity brake.'
        : reason === 'weapons'
          ? 'Travel Drive disengaged — weapons hot.'
          : reason === 'engine'
            ? 'Travel Drive offline — engine damaged.'
            : '';
    if (msg && ctx?.emit) ctx.emit('commLine', { text: msg });
  }
}

/**
 * Check whether the ship is closing on the station at high speed inside the
 * proximity safety shell so Travel Drive drops smoothly before impact.
 */
export function stationProximityBrake(ctx, pos, vel) {
  const sp = ctx?.station?.position;
  if (!sp || !pos || !vel) return false;
  const dx = sp.x - pos.x;
  const dy = sp.y - pos.y;
  const dz = sp.z - pos.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!(dist > 1) || dist > TRAVEL_DRIVE.proximityRange) return false;
  const closing = (vel.x * dx + vel.y * dy + vel.z * dz) / dist;
  return closing > 220;
}

/**
 * Lightweight procedural Web Audio synthesizer for Travel Drive spool + cruise hum.
 * Lazily opens an AudioContext on first active frame (after user gesture), creates
 * zero external asset requests, and stays silent under muted/paused/headless runs.
 */
export function createTravelAudio() {
  let audioCtx = null;
  let oscMain = null;
  let oscHarm = null;
  let masterGain = null;
  let filter = null;
  let failed = false;

  function ensureGraph() {
    if (failed) return false;
    if (audioCtx) return true;
    try {
      const AC = typeof window !== 'undefined'
        ? (window.AudioContext || window.webkitAudioContext)
        : null;
      if (!AC) { failed = true; return false; }
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.0001;

      filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      filter.Q.value = 2.4;

      oscMain = audioCtx.createOscillator();
      oscMain.type = 'sawtooth';
      oscMain.frequency.value = 58;

      oscHarm = audioCtx.createOscillator();
      oscHarm.type = 'triangle';
      oscHarm.frequency.value = 116;

      const harmGain = audioCtx.createGain();
      harmGain.gain.value = 0.45;

      oscMain.connect(filter);
      oscHarm.connect(harmGain);
      harmGain.connect(filter);
      filter.connect(masterGain);
      masterGain.connect(audioCtx.destination);

      oscMain.start();
      oscHarm.start();
      return true;
    } catch {
      failed = true;
      return false;
    }
  }

  function update(ctx, dt) {
    const ship = ctx?.ship;
    const state = ship?.travelState || 'off';
    const highway = ship?.highwayActive === true;
    const active = (state !== 'off' || highway)
      && !ctx?.flags?.paused
      && !ctx?.flags?.docked
      && !ctx?.gate?.jumping
      && ctx?.settings?.muted !== true;

    if (!active && !audioCtx) return;
    if (!ensureGraph()) return;

    try {
      if (active && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const s = ctx?.settings;
      const masterVol = Number.isFinite(s?.volume) ? s.volume : 0.7;
      const fxVol = Number.isFinite(s?.effectsVolume) ? s.effectsVolume : 1.0;
      const vol = Math.max(0, Math.min(1, masterVol * fxVol));
      const now = audioCtx.currentTime;

      if (!active || vol <= 0.001) {
        masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
        return;
      }

      const spool = Math.max(0, Math.min(1, ship?.travelSpool || 0));
      const speedNorm = Math.max(0, Math.min(2.2, (ship?.speed || 0) / 1400));
      let targetGain = 0.0001;
      let baseFreq = 58;
      let cutoff = 260;

      if (highway) {
        targetGain = 0.068 * vol;
        baseFreq = 108 + speedNorm * 46;
        cutoff = 620 + speedNorm * 280;
      } else if (state === 'spooling') {
        targetGain = (0.02 + 0.045 * spool) * vol;
        baseFreq = 52 + spool * 88;
        cutoff = 200 + spool * 580;
      } else if (state === 'engaged') {
        targetGain = (0.038 + 0.025 * Math.min(1, speedNorm)) * vol;
        baseFreq = 84 + speedNorm * 42;
        cutoff = 420 + speedNorm * 320;
      }

      oscMain.frequency.setTargetAtTime(baseFreq, now, 0.09);
      oscHarm.frequency.setTargetAtTime(baseFreq * 1.995, now, 0.09);
      filter.frequency.setTargetAtTime(cutoff, now, 0.09);
      masterGain.gain.setTargetAtTime(targetGain, now, 0.08);
    } catch {
      /* ignore audio device errors */
    }
    void dt;
  }

  return { update };
}
