/**
 * Flight-stick / Gamepad Haptics Engine (PXN-2113 Pro WebHID + W3C Gamepad API).
 *
 * Dual transport:
 *  1. Native WebHID for PXN LiteStar flight sticks (VID 0x11ff / PID 0x0837,
 *     0x083a, 0x083d, 0x0847) using the exact 7-byte output report format from
 *     PXN V3.0 EZFRD64.dll:
 *       play: [0x05, 0x01, strength, strength, 0x00, 0x00, 0x00] (reportId 0)
 *       stop: [0x05, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00]         (reportId 0)
 *  2. Standard W3C Gamepad API `vibrationActuator.playEffect('dual-rumble', ...)`
 *     for Xbox / PlayStation / XInput controllers.
 *
 * Pure classification helpers stay DOM-free and safe in Node tests.
 */

export const PXN_HID_VENDOR_ID = 0x11ff;
export const PXN_HID_PRODUCT_IDS = Object.freeze([0x0837, 0x083a, 0x083d, 0x0847]);
export const PXN_HID_USAGE_PAGE = 0x0001; // Generic Desktop
export const PXN_HID_USAGE = 0x0004; // Joystick (MI_00 — excludes MI_01 kbd/mouse)

export const PXN_HID_FILTERS = Object.freeze(
  PXN_HID_PRODUCT_IDS.map((productId) => Object.freeze({
    vendorId: PXN_HID_VENDOR_ID,
    productId,
    usagePage: PXN_HID_USAGE_PAGE,
    usage: PXN_HID_USAGE,
  })),
);

const TIER_PRESETS = Object.freeze({
  shield: Object.freeze({ tier: 'shield', strength: 0.48, weak: 0.48, strong: 0.34, durationMs: 135 }),
  shieldHeavy: Object.freeze({ tier: 'shield', strength: 0.55, weak: 0.56, strong: 0.44, durationMs: 155 }),
  hull: Object.freeze({ tier: 'hull', strength: 0.68, weak: 0.58, strong: 0.72, durationMs: 190 }),
  critical: Object.freeze({ tier: 'critical', strength: 1.0, weak: 0.9, strong: 1.0, durationMs: 340 }),
});

// Minimum motor duty when non-zero so eccentric weights overcome static friction.
const MIN_MOTOR_SPIN = 0.18;

function clamp(v, lo, hi, fallback) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * Build the 7-byte PXN-2113 Pro (11ff:0837) HID output report payload for reportId 0.
 */
export function buildPxnRumbleReport(strength01) {
  const s = clamp(strength01, 0, 1, 0);
  const byte = s <= 0 ? 0 : Math.max(1, Math.min(255, Math.round(s * 255)));
  return new Uint8Array([0x05, 0x01, byte, byte, 0x00, 0x00, 0x00]);
}

export function buildPxnStopReport() {
  return new Uint8Array([0x05, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00]);
}

export function isPxnHidDevice(dev) {
  if (!dev || typeof dev !== 'object') return false;
  if (dev.vendorId !== PXN_HID_VENDOR_ID || !PXN_HID_PRODUCT_IDS.includes(dev.productId)) return false;
  // PXN-2113 Pro exposes MI_00 (Joystick, 0x0001/0x0004, 7-byte output report)
  // alongside MI_01 (Mouse/Keyboard). When real WebHID collection metadata is
  // present, require the joystick interface (or any non-kbd/mouse output report).
  if (Array.isArray(dev.collections) && dev.collections.length > 0) {
    const hasJoystick = dev.collections.some(
      (c) => c && c.usagePage === PXN_HID_USAGE_PAGE && c.usage === PXN_HID_USAGE,
    );
    if (hasJoystick) return true;
    const isProtected = dev.collections.every(
      (c) => c && c.usagePage === PXN_HID_USAGE_PAGE && (c.usage === 0x0002 || c.usage === 0x0006),
    );
    if (isProtected) return false;
    return dev.collections.some((c) => c && Array.isArray(c.outputReports) && c.outputReports.length > 0);
  }
  return true;
}

function scalePulse(base, intensityScale, durationOverride) {
  const scale = clamp(intensityScale, 0.25, 1, 1);
  const apply = (v) => (v <= 0 ? 0 : Math.max(MIN_MOTOR_SPIN, Math.min(1, v * scale)));
  return {
    tier: base.tier,
    strength: apply(base.strength),
    weak: apply(base.weak),
    strong: apply(base.strong),
    durationMs: durationOverride || base.durationMs,
  };
}

/**
 * Classify a single `playerHit` event into a 3-tier enemy-fire haptic pulse:
 *  - Shield hit (light): shielded === true
 *  - Hull hit (heavier): bare hull >= 50%
 *  - Critical hull hit (very heavy): bare hull < 50%
 * Ignores non-weapon collisions (`family === 'impact'`) and returns null when disabled.
 */
export function classifyEnemyHitRumble(ev, player, cfg) {
  if (!ev || ev.type !== 'playerHit') return null;
  if (ev.family === 'impact') return null;
  if (cfg && (cfg.enabled === false || cfg.vibration === false)) return null;

  const scale = cfg && typeof cfg.vibrationIntensity === 'number' ? cfg.vibrationIntensity : 1;
  if (ev.shielded === true) {
    const base = ev.family === 'missile' ? TIER_PRESETS.shieldHeavy : TIER_PRESETS.shield;
    return scalePulse(base, scale);
  }

  const hullMax = player && Number(player.hullMax) > 0 ? Number(player.hullMax) : 100;
  const hull = player && Number.isFinite(player.hull) ? Number(player.hull) : hullMax;
  const hullFrac = hull / hullMax;
  if (hullFrac < 0.5) {
    const dur = player && player.destroyed ? 420 : TIER_PRESETS.critical.durationMs;
    return scalePulse(TIER_PRESETS.critical, scale, dur);
  }
  return scalePulse(TIER_PRESETS.hull, scale);
}

/**
 * Pick the strongest enemy-fire pulse from a frame's event list.
 */
export function strongestEnemyHitRumble(events, player, cfg) {
  if (!Array.isArray(events) || events.length === 0) return null;
  let best = null;
  for (let i = 0; i < events.length; i++) {
    const pulse = classifyEnemyHitRumble(events[i], player, cfg);
    if (!pulse) continue;
    if (!best || pulse.strength > best.strength || (pulse.strength === best.strength && pulse.durationMs > best.durationMs)) {
      best = pulse;
    }
  }
  return best;
}

/**
 * Build a preview pulse for Settings test buttons ('shield' | 'hull' | 'critical').
 */
export function buildPreviewRumble(tier, cfg) {
  const base = tier === 'critical'
    ? TIER_PRESETS.critical
    : (tier === 'hull' ? TIER_PRESETS.hull : TIER_PRESETS.shield);
  const scale = cfg && typeof cfg.vibrationIntensity === 'number' ? cfg.vibrationIntensity : 1;
  return { ...scalePulse(base, scale), preview: true };
}

// --- Live WebHID + Gamepad API session controller ----------------------------
let hidDevice = null;
let hidOpening = null;
let hidListenersBound = false;
let hidWriteChain = Promise.resolve();
let stopTimer = null;
let activeStrength = 0;
let activeEndsAt = 0;
let activeMotorOn = false;
let activeIsPreview = false;
let lastGamepad = null;
let lastHidError = '';
let lastAutoSyncAt = -Infinity;
const AUTO_SYNC_RETRY_MS = 2000;

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function getHidApi(navOverride) {
  try {
    const nav = navOverride !== undefined
      ? navOverride
      : (typeof navigator !== 'undefined' ? navigator : null);
    if (nav && nav.hid && typeof nav.hid.getDevices === 'function') return nav.hid;
  } catch {
    /* unavailable */
  }
  return null;
}

function bindHidEvents(hid) {
  if (hidListenersBound || !hid || typeof hid.addEventListener !== 'function') return;
  hidListenersBound = true;
  try {
    hid.addEventListener('connect', (e) => {
      const dev = e && e.device;
      if (isPxnHidDevice(dev)) {
        attachHidDevice(dev).catch(() => {});
      }
    });
    hid.addEventListener('disconnect', (e) => {
      const dev = e && e.device;
      if (dev && dev === hidDevice) {
        clearStopTimer();
        hidDevice = null;
        activeStrength = 0;
        activeEndsAt = 0;
        activeMotorOn = false;
        activeIsPreview = false;
      }
    });
  } catch {
    /* ignore */
  }
}

async function attachHidDevice(dev) {
  if (!dev) return null;
  if (dev.opened) {
    hidDevice = dev;
    lastHidError = '';
    return dev;
  }
  if (hidOpening) return hidOpening;
  hidOpening = (async () => {
    try {
      await dev.open();
      hidDevice = dev;
      lastHidError = '';
      return dev;
    } catch (err) {
      lastHidError = err && err.message ? String(err.message) : 'Failed to open USB HID device';
      try { console.warn('[haptics] WebHID open failed:', err); } catch { /* ignore */ }
      return null;
    } finally {
      hidOpening = null;
    }
  })();
  return hidOpening;
}

function clearStopTimer() {
  if (stopTimer !== null) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
}

function queueHidPayload(payload) {
  const dev = hidDevice;
  if (!dev || !dev.opened || typeof dev.sendReport !== 'function') return false;
  hidWriteChain = hidWriteChain
    .then(() => {
      if (!dev.opened) return;
      return dev.sendReport(0, payload);
    })
    .then(() => {
      lastHidError = '';
    })
    .catch((err) => {
      lastHidError = err && err.message ? String(err.message) : 'USB HID sendReport failed';
      try { console.warn('[haptics] WebHID sendReport failed:', err); } catch { /* ignore */ }
      if (dev && !dev.opened && hidDevice === dev) hidDevice = null;
    });
  return true;
}

async function openFirstMatchingPxn(devs, fallbackAll = false) {
  if (!Array.isArray(devs) || !devs.length) return null;
  let matches = devs.filter(isPxnHidDevice);
  if (!matches.length) {
    if (!fallbackAll) return null;
    matches = devs.slice();
  }
  // Prefer interfaces advertising an output report (the 7-byte rumble channel).
  matches.sort((a, b) => {
    const aOut = Array.isArray(a.collections) && a.collections.some((c) => c?.outputReports?.length > 0) ? 1 : 0;
    const bOut = Array.isArray(b.collections) && b.collections.some((c) => c?.outputReports?.length > 0) ? 1 : 0;
    return bOut - aOut;
  });
  for (let i = 0; i < matches.length; i++) {
    const opened = await attachHidDevice(matches[i]);
    if (opened) return opened;
  }
  return null;
}

/**
 * Re-attach any already-paired PXN WebHID device (zero browser popup).
 * Tries every matching PXN interface in case Windows exposes multiple collections.
 */
export async function syncPairedPxnHid(navOverride) {
  const hid = getHidApi(navOverride);
  if (!hid) return null;
  bindHidEvents(hid);
  if (hidDevice && hidDevice.opened) return hidDevice;
  try {
    const devs = await hid.getDevices();
    return await openFirstMatchingPxn(devs, false);
  } catch {
    return null;
  }
}

/**
 * Prompt user to grant WebHID access for their PXN-2113 Pro (must run from a click).
 */
export async function requestPxnHidDevice(navOverride) {
  const hid = getHidApi(navOverride);
  if (!hid || typeof hid.requestDevice !== 'function') return null;
  bindHidEvents(hid);
  try {
    const devs = await hid.requestDevice({ filters: PXN_HID_FILTERS });
    return await openFirstMatchingPxn(devs, true);
  } catch (err) {
    lastHidError = err && err.message ? String(err.message) : 'WebHID requestDevice failed';
    try { console.warn('[haptics] WebHID requestDevice failed:', err); } catch { /* ignore */ }
    return null;
  }
}

export function getHapticsStatus(gp, navOverride) {
  if (hidDevice && hidDevice.opened) {
    return {
      ready: true,
      transport: 'webhid',
      label: lastHidError
        ? 'USB haptics error: ' + lastHidError
        : 'USB haptics ready (' + (hidDevice.productName || 'PXN-2113 Pro') + ')',
      webHidSupported: true,
      lastError: lastHidError,
    };
  }
  if (gp && gp.vibrationActuator && typeof gp.vibrationActuator.playEffect === 'function') {
    return {
      ready: true,
      transport: 'gamepad',
      label: 'Gamepad rumble ready (' + (gp.id || 'Controller') + ')',
      webHidSupported: !!getHidApi(navOverride),
      lastError: lastHidError,
    };
  }
  const webHidSupported = !!getHidApi(navOverride);
  return {
    ready: false,
    transport: 'none',
    label: webHidSupported
      ? (lastHidError
          ? 'PXN USB haptics error: ' + lastHidError
          : 'PXN USB haptics not connected — click Connect PXN Vibration (USB)')
      : 'Browser WebHID / gamepad rumble unavailable',
    webHidSupported,
    lastError: lastHidError,
  };
}

/**
 * Trigger a haptic pulse via WebHID (PXN-2113 Pro) and/or W3C vibrationActuator.
 * Stronger active pulses are preserved over weaker concurrent hits (preview
 * pulses from Settings always play immediately).
 */
export function triggerRumble(pulse, gp) {
  if (!pulse || !(pulse.strength > 0) || !(pulse.durationMs > 0)) return false;
  const now = nowMs();
  const isPreview = pulse.preview === true;
  if (!isPreview && now < activeEndsAt && pulse.strength < activeStrength) return false;

  let dispatched = false;
  if (hidDevice && hidDevice.opened) {
    if (queueHidPayload(buildPxnRumbleReport(pulse.strength))) dispatched = true;
  }
  if (gp && gp.vibrationActuator && typeof gp.vibrationActuator.playEffect === 'function') {
    lastGamepad = gp;
    try {
      const p = gp.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: Math.round(pulse.durationMs),
        weakMagnitude: clamp(pulse.weak, 0, 1, pulse.strength),
        strongMagnitude: clamp(pulse.strong, 0, 1, pulse.strength),
      });
      if (p && typeof p.catch === 'function') p.catch(() => {});
      dispatched = true;
    } catch {
      /* ignore actuator refusal */
    }
  }

  if (!dispatched) return false;

  activeStrength = pulse.strength;
  activeEndsAt = now + pulse.durationMs;
  activeMotorOn = true;
  activeIsPreview = isPreview;
  clearStopTimer();
  stopTimer = setTimeout(() => {
    stopTimer = null;
    activeStrength = 0;
    activeEndsAt = 0;
    activeMotorOn = false;
    activeIsPreview = false;
    if (hidDevice && hidDevice.opened) queueHidPayload(buildPxnStopReport());
  }, Math.max(20, Math.round(pulse.durationMs)));
  return true;
}

/**
 * Trigger rumble immediately if ready; otherwise silently retry opening any
 * already-paired PXN WebHID device (throttled) and fire the pulse once open.
 */
export function triggerRumbleOrReconnect(pulse, gp) {
  if (!pulse || !(pulse.strength > 0) || !(pulse.durationMs > 0)) return false;
  if (triggerRumble(pulse, gp)) return true;
  if (hidDevice && hidDevice.opened) return false;
  const now = nowMs();
  if (now - lastAutoSyncAt < AUTO_SYNC_RETRY_MS) return false;
  lastAutoSyncAt = now;
  syncPairedPxnHid().then((dev) => {
    if (dev && dev.opened) triggerRumble(pulse, gp);
  }).catch(() => {});
  return false;
}

/**
 * Immediately silence any active rumble motor (pause, dock, blur, disconnect, disable).
 * No-ops when the motor is already idle so per-frame pause/dock guards never spam USB.
 * Pass `{ gameplayOnly: true }` from pause/dock loops so Settings preview buttons
 * still vibrate while paused or docked.
 */
export function stopRumble(gp, opts) {
  const gameplayOnly = !!(opts && opts.gameplayOnly);
  if (gameplayOnly && activeIsPreview) return;
  const wasActive = activeMotorOn || stopTimer !== null;
  clearStopTimer();
  activeStrength = 0;
  activeEndsAt = 0;
  activeMotorOn = false;
  activeIsPreview = false;
  if (!wasActive && !(opts && opts.force)) return;
  if (hidDevice && hidDevice.opened) {
    queueHidPayload(buildPxnStopReport());
  }
  const pad = gp || lastGamepad;
  if (pad && pad.vibrationActuator && typeof pad.vibrationActuator.reset === 'function') {
    try {
      const p = pad.vibrationActuator.reset();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* ignore */
    }
  }
}

/**
 * Reset internal test state cleanly (for automated tests).
 */
export function _resetHapticsForTest() {
  clearStopTimer();
  hidDevice = null;
  hidOpening = null;
  hidListenersBound = false;
  hidWriteChain = Promise.resolve();
  activeStrength = 0;
  activeEndsAt = 0;
  activeMotorOn = false;
  activeIsPreview = false;
  lastGamepad = null;
  lastHidError = '';
  lastAutoSyncAt = -Infinity;
}
