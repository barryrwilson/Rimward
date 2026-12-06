/**
 * Web Gamepad / Flight Stick adapter (PXN-2113 Pro + configurable generic sticks).
 *
 * Pure, DOM-free, JSON-safe helpers for:
 *  - client settings sanitization & defaults (persisted in rimward-settings-v1)
 *  - PXN-2113 Pro (Vendor 11ff / Product 0837, Chromium 10-axis DirectInput) presets
 *  - deadzone + exponential response curve shaping
 *  - Chromium DirectInput POV HAT axis decoding + standard D-pad fallback
 *  - safe polling when navigator.getGamepads is unavailable (Node tests, headless)
 *
 * Does not write ctx. Does not import ctx.js.
 */

function isProtoToken(v) {
  return v === '__proto__' || v === 'constructor' || v === 'prototype';
}

export const JOYSTICK_SCHEMES = Object.freeze(['flight', 'space']);
export const THROTTLE_MODES = Object.freeze(['latch', 'direct']);

export const JOYSTICK_AXIS_SLOTS = Object.freeze([
  Object.freeze({ id: 'pitch', label: 'Pitch axis (stick F/B)', isHat: false }),
  Object.freeze({ id: 'stickX', label: 'Stick X axis (roll or yaw)', isHat: false }),
  Object.freeze({ id: 'twist', label: 'Twist rudder (yaw or roll)', isHat: false }),
  Object.freeze({ id: 'throttle', label: 'Throttle slider', isHat: false }),
  Object.freeze({ id: 'hat', label: '8-way POV HAT (strafe)', isHat: true }),
]);

export const JOYSTICK_BUTTON_ACTIONS = Object.freeze([
  Object.freeze({ id: 'fire', label: 'Fire (hold)', held: true }),
  Object.freeze({ id: 'afterburner', label: 'Afterburner', held: false }),
  Object.freeze({ id: 'drift', label: 'Vector-hold drift (hold)', held: true }),
  Object.freeze({ id: 'targetCycle', label: 'Cycle target', held: false }),
  Object.freeze({ id: 'reticleLock', label: 'Lock under reticle', held: false }),
  Object.freeze({ id: 'matchSpeed', label: 'Match speed', held: false }),
  Object.freeze({ id: 'weaponNext', label: 'Next weapon group', held: false }),
  Object.freeze({ id: 'weaponPrev', label: 'Previous weapon group', held: false }),
  Object.freeze({ id: 'dock', label: 'Dock', held: false }),
  Object.freeze({ id: 'hail', label: 'Hail', held: false }),
  Object.freeze({ id: 'camera', label: 'Camera', held: false }),
  Object.freeze({ id: 'automine', label: 'Automine', held: false }),
  Object.freeze({ id: 'enginePart', label: 'Engine on lock', held: false }),
  Object.freeze({ id: 'fullStop', label: 'Full stop', held: false }),
]);

/**
 * Axis presets for common browser HID layouts.
 * - pxn10: PXN-2113 Pro (Vendor 11ff / Product 0837) Chromium Win DirectInput (X=0, Y=1, Z=2 Throttle, Rz=5 Twist, POV=9)
 * - slider10: Generic 10-axis DirectInput stick with Slider throttle (X=0, Y=1, Rz=5 Twist, Slider=6 Throttle, POV=9)
 * - stick4: Standard 4-axis flight stick (X=0, Y=1, Twist=2, Throttle=3, no axis HAT)
 */
export const JOYSTICK_AXIS_PRESETS = Object.freeze({
  pxn10: Object.freeze({ stickX: 0, pitch: 1, twist: 5, throttle: 2, hat: 9 }),
  slider10: Object.freeze({ stickX: 0, pitch: 1, twist: 5, throttle: 6, hat: 9 }),
  stick4: Object.freeze({ stickX: 0, pitch: 1, twist: 2, throttle: 3, hat: -1 }),
});

export const DEFAULT_JOYSTICK_AXES = JOYSTICK_AXIS_PRESETS.pxn10;

export const DEFAULT_JOYSTICK_BUTTONS = Object.freeze({
  fire: 0,
  afterburner: 1,
  drift: 2,
  targetCycle: 3,
  reticleLock: 4,
  matchSpeed: 5,
  weaponNext: 6,
  weaponPrev: 7,
  dock: 8,
  hail: 9,
  camera: 10,
  automine: 11,
  enginePart: -1,
  fullStop: -1,
});

export const DEFAULT_JOYSTICK = Object.freeze({
  enabled: true,
  scheme: 'flight', // 'flight' (Stick X=Roll, Twist=Yaw) | 'space' (Stick X=Yaw, Twist=Roll)
  deadzone: 0.12, // 0..0.4
  sensitivity: 1, // 0.25..3
  curve: 1.6, // 1..3 (1 = linear, higher = gentler center)
  invertPitch: false,
  invertYaw: false,
  invertRoll: false,
  invertThrottle: true, // DirectInput sliders report +1 at bottom/idle, -1 at full
  throttleMode: 'latch', // 'latch' (delta-latched) | 'direct'
  vibration: true, // enemy-fire haptic rumble (WebHID PXN-2113 Pro + Gamepad API)
  vibrationIntensity: 1, // 0.25..1 master haptic intensity multiplier
  axes: DEFAULT_JOYSTICK_AXES,
  buttons: DEFAULT_JOYSTICK_BUTTONS,
});

const MAX_AXIS_INDEX = 15;
const MAX_BUTTON_INDEX = 31;

function clamp(v, lo, hi, fallback) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : (v > hi ? hi : v);
}

function validIndex(v, max) {
  return typeof v === 'number' && Number.isInteger(v) && v >= -1 && v <= max;
}

export function copyDefaultJoystick(presetKey = 'pxn10') {
  const axSrc = Object.hasOwn(JOYSTICK_AXIS_PRESETS, presetKey)
    ? JOYSTICK_AXIS_PRESETS[presetKey]
    : DEFAULT_JOYSTICK_AXES;
  return {
    enabled: DEFAULT_JOYSTICK.enabled,
    scheme: DEFAULT_JOYSTICK.scheme,
    deadzone: DEFAULT_JOYSTICK.deadzone,
    sensitivity: DEFAULT_JOYSTICK.sensitivity,
    curve: DEFAULT_JOYSTICK.curve,
    invertPitch: DEFAULT_JOYSTICK.invertPitch,
    invertYaw: DEFAULT_JOYSTICK.invertYaw,
    invertRoll: DEFAULT_JOYSTICK.invertRoll,
    invertThrottle: DEFAULT_JOYSTICK.invertThrottle,
    throttleMode: DEFAULT_JOYSTICK.throttleMode,
    vibration: DEFAULT_JOYSTICK.vibration,
    vibrationIntensity: DEFAULT_JOYSTICK.vibrationIntensity,
    axes: Object.assign({}, axSrc),
    buttons: Object.assign({}, DEFAULT_JOYSTICK_BUTTONS),
  };
}

/**
 * Sanitize client joystick settings from storage or live state.
 * Always returns a fresh, JSON-safe, prototype-safe plain object.
 */
export function sanitizeJoystick(raw) {
  const out = copyDefaultJoystick('pxn10');
  try {
    if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return out;
    if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
    if (typeof raw.scheme === 'string' && JOYSTICK_SCHEMES.includes(raw.scheme)) {
      out.scheme = raw.scheme;
    }
    if (typeof raw.throttleMode === 'string' && THROTTLE_MODES.includes(raw.throttleMode)) {
      out.throttleMode = raw.throttleMode;
    }
    out.deadzone = Math.round(clamp(raw.deadzone, 0, 0.4, out.deadzone) * 100) / 100;
    out.sensitivity = Math.round(clamp(raw.sensitivity, 0.25, 3, out.sensitivity) * 100) / 100;
    out.curve = Math.round(clamp(raw.curve, 1, 3, out.curve) * 10) / 10;
    if (typeof raw.invertPitch === 'boolean') out.invertPitch = raw.invertPitch;
    if (typeof raw.invertYaw === 'boolean') out.invertYaw = raw.invertYaw;
    if (typeof raw.invertRoll === 'boolean') out.invertRoll = raw.invertRoll;
    if (typeof raw.invertThrottle === 'boolean') out.invertThrottle = raw.invertThrottle;
    if (typeof raw.vibration === 'boolean') out.vibration = raw.vibration;
    out.vibrationIntensity = Math.round(clamp(raw.vibrationIntensity, 0.25, 1, out.vibrationIntensity) * 100) / 100;

    if (raw.axes && typeof raw.axes === 'object' && !Array.isArray(raw.axes)) {
      for (let i = 0; i < JOYSTICK_AXIS_SLOTS.length; i++) {
        const id = JOYSTICK_AXIS_SLOTS[i].id;
        if (isProtoToken(id) || !Object.hasOwn(raw.axes, id)) continue;
        const idx = raw.axes[id];
        if (validIndex(idx, MAX_AXIS_INDEX)) out.axes[id] = idx;
      }
    }

    if (raw.buttons && typeof raw.buttons === 'object' && !Array.isArray(raw.buttons)) {
      for (let i = 0; i < JOYSTICK_BUTTON_ACTIONS.length; i++) {
        const id = JOYSTICK_BUTTON_ACTIONS[i].id;
        if (isProtoToken(id) || !Object.hasOwn(raw.buttons, id)) continue;
        const idx = raw.buttons[id];
        if (validIndex(idx, MAX_BUTTON_INDEX)) out.buttons[id] = idx;
      }
    }
  } catch {
    return copyDefaultJoystick('pxn10');
  }
  return out;
}

export function isPxn2113(gp) {
  if (!gp || typeof gp.id !== 'string') return false;
  const id = gp.id.toLowerCase();
  if (id.includes('11ff') && id.includes('0837')) return true;
  if (id.includes('pxn') && id.includes('2113')) return true;
  return false;
}

export function isFlightStickId(id) {
  if (typeof id !== 'string' || !id) return false;
  return /pxn|2113|flight|stick|hotas|t\.flight|3d pro|saitek|x52|x56|vkb|virpil|warthog|gladiator/i.test(id);
}

/**
 * Pick the most suitable preset key for a live Gamepad object.
 */
export function presetKeyForGamepad(gp) {
  if (!gp) return 'pxn10';
  if (isPxn2113(gp)) return 'pxn10';
  const len = Array.isArray(gp.axes) || ArrayBuffer.isView(gp.axes) ? gp.axes.length : 0;
  if (gp.mapping !== 'standard' && len >= 10) {
    // If Slider (axis 6) sits at a rail while Z (axis 2) is exact 0, suggest Slider throttle.
    const a2 = Number(gp.axes[2]);
    const a6 = Number(gp.axes[6]);
    if (Math.abs(a2) < 0.01 && Math.abs(a6) > 0.5) return 'slider10';
    return 'pxn10';
  }
  return 'stick4';
}

/**
 * Safely query navigator.getGamepads() and pick the active flight stick
 * (preferring PXN-2113 / flight sticks over generic devices).
 */
export function pickGamepad(navOverride) {
  try {
    const nav = navOverride !== undefined
      ? navOverride
      : (typeof navigator !== 'undefined' ? navigator : null);
    if (!nav || typeof nav.getGamepads !== 'function') return null;
    const pads = nav.getGamepads();
    if (!pads || !pads.length) return null;
    let first = null;
    let firstNonStd = null;
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || gp.connected === false) continue;
      if (isPxn2113(gp) || isFlightStickId(gp.id)) return gp;
      if (!firstNonStd && gp.mapping !== 'standard' && gp.axes && gp.axes.length >= 4) {
        firstNonStd = gp;
      }
      if (!first) first = gp;
    }
    return firstNonStd || first;
  } catch {
    return null;
  }
}

/**
 * Deadzone + exponential response curve + sensitivity gain.
 * Returns a value in [-1, 1], with -0 normalized to 0.
 */
export function shapeAxis(raw, deadzone = 0.12, curve = 1.6, sensitivity = 1, invert = false) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  let v = raw < -1 ? -1 : (raw > 1 ? 1 : raw);
  const dz = clamp(deadzone, 0, 0.4, 0.12);
  const mag = Math.abs(v);
  if (mag <= dz) return 0;
  const norm = (mag - dz) / (1 - dz);
  const exp = clamp(curve, 1, 3, 1.6);
  const gain = clamp(sensitivity, 0.25, 3, 1);
  let out = Math.sign(v) * Math.min(1, Math.pow(norm, exp) * gain);
  if (invert) out = -out;
  return out === 0 ? 0 : out;
}

/**
 * Map a raw throttle axis [-1, 1] to [0, 1].
 * With invert=true (DirectInput default), +1 = 0 (idle/back), -1 = 1 (full/forward).
 */
export function normalizeThrottle(raw, invert = true) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  // Reject Chromium POV neutral values (> 1.05) if misassigned.
  if (raw < -1.08 || raw > 1.08) return null;
  const clamped = raw < -1 ? -1 : (raw > 1 ? 1 : raw);
  const t = invert ? (1 - clamped) * 0.5 : (clamped + 1) * 0.5;
  return t < 0 ? 0 : (t > 1 ? 1 : t);
}

const HAT_DIRS = Object.freeze([
  Object.freeze({ x: 0, y: 1, label: 'UP' }), // 0: -1.000 (N)
  Object.freeze({ x: 1, y: 1, label: 'UP-RIGHT' }), // 1: -5/7 (NE)
  Object.freeze({ x: 1, y: 0, label: 'RIGHT' }), // 2: -3/7 (E)
  Object.freeze({ x: 1, y: -1, label: 'DOWN-RIGHT' }), // 3: -1/7 (SE)
  Object.freeze({ x: 0, y: -1, label: 'DOWN' }), // 4: +1/7 (S)
  Object.freeze({ x: -1, y: -1, label: 'DOWN-LEFT' }), // 5: +3/7 (SW)
  Object.freeze({ x: -1, y: 0, label: 'LEFT' }), // 6: +5/7 (W)
  Object.freeze({ x: -1, y: 1, label: 'UP-LEFT' }), // 7: +1.000 (NW)
]);
const HAT_CENTER = Object.freeze({ x: 0, y: 0, label: 'CENTER' });

/**
 * Decode Chromium Windows DirectInput 8-way POV HAT axis (typically axis 9).
 * Neutral reports out-of-range (> 1.08, e.g. 3.2857 or 1.2857).
 * Active directions sit at step * (2/7) - 1 for step 0..7 clockwise from UP.
 */
export function decodeHatAxis(raw) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return HAT_CENTER;
  if (raw < -1.08 || raw > 1.08) return HAT_CENTER;
  const clamped = raw < -1 ? -1 : (raw > 1 ? 1 : raw);
  const step = Math.round(((clamped + 1) * 0.5) * 7);
  return HAT_DIRS[step < 0 ? 0 : (step > 7 ? 7 : step)];
}

export function isButtonPressed(gp, index) {
  if (!gp || !gp.buttons || typeof index !== 'number' || index < 0) return false;
  if (index >= gp.buttons.length) return false;
  const b = gp.buttons[index];
  if (!b) return false;
  if (typeof b === 'object') return b.pressed === true || (typeof b.value === 'number' && b.value > 0.5);
  return b > 0.5;
}

/**
 * Decode strafe X/Y from configured HAT axis, with standard D-pad fallback (buttons 12..15)
 * when mapping === 'standard' and no axis HAT is configured.
 */
export function readHatStrafe(gp, hatAxisIndex) {
  if (!gp) return HAT_CENTER;
  if (typeof hatAxisIndex === 'number' && hatAxisIndex >= 0 && gp.axes && hatAxisIndex < gp.axes.length) {
    return decodeHatAxis(gp.axes[hatAxisIndex]);
  }
  if (gp.mapping === 'standard' && gp.buttons && gp.buttons.length >= 16) {
    const up = isButtonPressed(gp, 12) ? 1 : 0;
    const down = isButtonPressed(gp, 13) ? 1 : 0;
    const left = isButtonPressed(gp, 14) ? 1 : 0;
    const right = isButtonPressed(gp, 15) ? 1 : 0;
    const x = right - left;
    const y = up - down;
    if (x === 0 && y === 0) return HAT_CENTER;
    const ns = y > 0 ? 'UP' : (y < 0 ? 'DOWN' : '');
    const ew = x > 0 ? 'RIGHT' : (x < 0 ? 'LEFT' : '');
    const label = ns && ew ? ns + '-' + ew : (ns || ew);
    return { x, y, label };
  }
  return HAT_CENTER;
}

/**
 * Read a full flight snapshot from a live Gamepad using sanitized settings.
 * Returns null if disabled or no gamepad connected.
 */
export function sampleGamepad(gp, rawCfg) {
  if (!gp) return null;
  const cfg = rawCfg && typeof rawCfg === 'object' ? rawCfg : DEFAULT_JOYSTICK;
  if (cfg.enabled === false) return null;

  const axes = gp.axes || [];
  const axMap = cfg.axes || DEFAULT_JOYSTICK_AXES;
  const btnMap = cfg.buttons || DEFAULT_JOYSTICK_BUTTONS;
  const readAxis = (idx) => (
    typeof idx === 'number' && idx >= 0 && idx < axes.length ? Number(axes[idx]) : 0
  );

  const dz = typeof cfg.deadzone === 'number' ? cfg.deadzone : DEFAULT_JOYSTICK.deadzone;
  const curve = typeof cfg.curve === 'number' ? cfg.curve : DEFAULT_JOYSTICK.curve;
  const sens = typeof cfg.sensitivity === 'number' ? cfg.sensitivity : DEFAULT_JOYSTICK.sensitivity;

  // Pitch: pull back (+Y on PXN-2113) → positive steerY (nose up in ship.js).
  const pitchRaw = readAxis(axMap.pitch);
  const steerY = Math.abs(pitchRaw) <= 1.08
    ? shapeAxis(pitchRaw, dz, curve, sens, cfg.invertPitch === true)
    : 0;

  const stickXRaw = readAxis(axMap.stickX);
  const twistRaw = readAxis(axMap.twist);
  const stickXValid = Math.abs(stickXRaw) <= 1.08 ? stickXRaw : 0;
  const twistValid = Math.abs(twistRaw) <= 1.08 ? twistRaw : 0;

  let yawRaw;
  let rollRaw;
  if (cfg.scheme === 'space') {
    yawRaw = stickXValid;
    rollRaw = twistValid;
  } else {
    // 'flight' default: Stick X rolls, Twist yaws.
    rollRaw = stickXValid;
    yawRaw = twistValid;
  }

  // Yaw: right (+1) → positive steerX (ship.js rotates Y by -steerX * rs → nose right).
  const steerX = shapeAxis(yawRaw, dz, curve, sens, cfg.invertYaw === true);
  // Roll: ship.js uses rotateZ(input.roll * rs). Negative Z rotation banks clockwise (right wing down).
  // So positive right-stick roll produces negative input.roll unless invertRoll is checked.
  const roll = shapeAxis(rollRaw, dz, curve, sens, cfg.invertRoll !== true);

  const throttleIdx = axMap.throttle;
  const throttle = (typeof throttleIdx === 'number' && throttleIdx >= 0 && throttleIdx < axes.length)
    ? normalizeThrottle(Number(axes[throttleIdx]), cfg.invertThrottle !== false)
    : null;

  const hat = readHatStrafe(gp, axMap.hat);

  const buttons = {};
  for (let i = 0; i < JOYSTICK_BUTTON_ACTIONS.length; i++) {
    const id = JOYSTICK_BUTTON_ACTIONS[i].id;
    buttons[id] = isButtonPressed(gp, btnMap[id]);
  }

  const stickActive = steerX !== 0 || steerY !== 0 || roll !== 0 || hat.x !== 0 || hat.y !== 0;

  return {
    id: typeof gp.id === 'string' ? gp.id : 'Gamepad',
    index: typeof gp.index === 'number' ? gp.index : 0,
    steerX,
    steerY,
    roll,
    strafeX: hat.x,
    strafeY: hat.y,
    hatLabel: hat.label,
    throttle,
    throttleMode: cfg.throttleMode === 'direct' ? 'direct' : 'latch',
    buttons,
    stickActive,
  };
}

export function axisLabel(idx) {
  if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0) return 'None';
  return 'Axis ' + idx;
}

export function buttonLabel(idx) {
  if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0) return 'None';
  // Display 1-based button numbers to match physical labels printed on the PXN-2113 Pro (1..12).
  return 'Btn ' + (idx + 1);
}
