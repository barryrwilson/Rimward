/**
 * Pure mouse/trackpad flight input shaping & control presets (Issue #467).
 *
 * DOM-free, JSON-safe, prototype-safe. Does not write ctx. Does not import ctx.js.
 */

export const STEERING_MODES = Object.freeze(['virtualStick', 'relative', 'holdToSteer']);

export const DEFAULT_MOUSE_SENSITIVITY = 1;
export const DEFAULT_MOUSE_DEADZONE = 0.07; // 0..0.20 (7% of reticle radius)
export const DEFAULT_MOUSE_CURVE = 1.5; // 1.0..2.5 (1 = linear, higher = finer center)
export const DEFAULT_STEERING_MODE = 'virtualStick';
export const DEFAULT_SCROLL_THROTTLE = true;

export const STEERING_MODE_META = Object.freeze({
  virtualStick: Object.freeze({
    id: 'virtualStick',
    label: 'Virtual Stick',
    help: 'Cursor offset from screen center turns the ship (with deadzone & response curve).',
  }),
  relative: Object.freeze({
    id: 'relative',
    label: 'Trackpad Glide',
    help: 'Turns only while your finger or mouse moves; lifting off flies straight.',
  }),
  holdToSteer: Object.freeze({
    id: 'holdToSteer',
    label: 'Hold RMB',
    help: 'Hold right-click and drag to steer; release to level out immediately.',
  }),
});

export const CONTROL_PRESETS = Object.freeze({
  standard: Object.freeze({
    id: 'standard',
    label: 'Standard (Mouse + Strafe)',
    note: 'Virtual-stick reticle with gentle center deadzone and smooth response curve.',
    values: Object.freeze({
      steeringMode: 'virtualStick',
      mouseDeadzone: 0.07,
      mouseCurve: 1.5,
      mouseSensitivity: 1,
      scrollThrottle: true,
    }),
  }),
  laptop: Object.freeze({
    id: 'laptop',
    label: 'Laptop / Trackpad',
    note: 'Glide-to-steer stops turning when your finger lifts. Arrows steer, / fires, ` centers, scroll sets throttle.',
    values: Object.freeze({
      steeringMode: 'relative',
      mouseDeadzone: 0.1,
      mouseCurve: 1.8,
      mouseSensitivity: 1,
      scrollThrottle: true,
    }),
  }),
});

function clampNum(v, lo, hi, fallback) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : (v > hi ? hi : v);
}

export function clampMouseSensitivity(v) {
  return Math.round(clampNum(v, 0.25, 3, DEFAULT_MOUSE_SENSITIVITY) * 100) / 100;
}

export function clampMouseDeadzone(v) {
  return Math.round(clampNum(v, 0, 0.2, DEFAULT_MOUSE_DEADZONE) * 100) / 100;
}

export function clampMouseCurve(v) {
  return Math.round(clampNum(v, 1, 2.5, DEFAULT_MOUSE_CURVE) * 10) / 10;
}

export function sanitizeSteeringMode(v) {
  return typeof v === 'string' && STEERING_MODES.includes(v) ? v : DEFAULT_STEERING_MODE;
}

export function matchingControlPreset(settings) {
  if (!settings || typeof settings !== 'object') return '';
  const mode = sanitizeSteeringMode(settings.steeringMode);
  const dz = clampMouseDeadzone(settings.mouseDeadzone);
  const curve = clampMouseCurve(settings.mouseCurve);
  const sens = clampMouseSensitivity(settings.mouseSensitivity);
  const scroll = settings.scrollThrottle !== false;
  for (const key of ['standard', 'laptop']) {
    const p = CONTROL_PRESETS[key].values;
    if (
      mode === p.steeringMode
      && Math.abs(dz - p.mouseDeadzone) < 1e-4
      && Math.abs(curve - p.mouseCurve) < 1e-4
      && Math.abs(sens - p.mouseSensitivity) < 1e-4
      && scroll === p.scrollThrottle
    ) {
      return key;
    }
  }
  return '';
}

/**
 * Shape virtual-stick (or RMB-drag) pixel offset from origin into normalized
 * steerX/steerY in [-1, 1] plus clamped reticle offset (rx, ry).
 *
 * Applies a smooth radial center deadzone and exponential response curve so
 * holding near center flies straight with zero step jump at the deadzone edge,
 * while preserving full turn rate at outer deflection.
 */
export function shapeVirtualStick(
  ox,
  oy,
  radius,
  deadzone = DEFAULT_MOUSE_DEADZONE,
  curve = DEFAULT_MOUSE_CURVE,
  gain = DEFAULT_MOUSE_SENSITIVITY,
  invertX = false,
  invertY = false,
) {
  const safeOx = Number.isFinite(ox) ? ox : 0;
  const safeOy = Number.isFinite(oy) ? oy : 0;
  const safeR = Number.isFinite(radius) && radius > 0 ? radius : 1;

  let rx = safeOx;
  let ry = safeOy;
  const len = Math.hypot(safeOx, safeOy);
  if (len > safeR) {
    const scale = safeR / len;
    rx = safeOx * scale;
    ry = safeOy * scale;
  }

  const r = Math.min(1, len / safeR);
  const dz = clampMouseDeadzone(deadzone);
  const exp = clampMouseCurve(curve);
  const g = clampMouseSensitivity(gain);

  if (len === 0 || r <= dz) {
    return { sx: 0, sy: 0, rx: rx || 0, ry: ry || 0 };
  }

  const norm = (r - dz) / (1 - dz);
  const mag = Math.min(1, Math.pow(norm, exp) * g);
  let sx = (safeOx / len) * mag;
  let sy = (-safeOy / len) * mag; // screen Y is down-positive; +steerY pitches up
  if (invertX === true) sx = -sx;
  if (invertY === true) sy = -sy;

  return {
    sx: Math.max(-1, Math.min(1, sx)) || 0,
    sy: Math.max(-1, Math.min(1, sy)) || 0,
    rx: rx || 0,
    ry: ry || 0,
  };
}

/**
 * Shape accumulated relative/trackpad glide velocity (vx, vy) into normalized
 * steerX/steerY in [-1, 1]. Uses a softer radial deadzone & curve so light
 * trackpad glides stay responsive while stopping cleanly when fingers lift.
 */
export function shapeRelativeSteer(
  vx,
  vy,
  deadzone = DEFAULT_MOUSE_DEADZONE,
  curve = DEFAULT_MOUSE_CURVE,
  invertX = false,
  invertY = false,
) {
  const safeVx = Number.isFinite(vx) ? vx : 0;
  const safeVy = Number.isFinite(vy) ? vy : 0;
  const len = Math.hypot(safeVx, safeVy);
  const dz = clampMouseDeadzone(deadzone) * 0.2; // tiny micro-tremor floor (<= 0.04)
  if (len <= dz || len === 0) return { sx: 0, sy: 0 };

  const r = Math.min(1, len);
  const norm = (r - dz) / (1 - dz);
  const exp = 1 + (clampMouseCurve(curve) - 1) * 0.5;
  const mag = Math.min(1, Math.pow(norm, exp));
  let sx = (safeVx / len) * mag;
  let sy = (safeVy / len) * mag;
  if (invertX === true) sx = -sx;
  if (invertY === true) sy = -sy;

  return {
    sx: Math.max(-1, Math.min(1, sx)) || 0,
    sy: Math.max(-1, Math.min(1, sy)) || 0,
  };
}

/**
 * Convert a DOM WheelEvent delta into a bounded throttle setpoint delta.
 * Negative deltaY (scroll up / forward) increases throttle; positive decreases.
 */
export function computeWheelThrottleStep(deltaY, deltaMode = 0) {
  if (typeof deltaY !== 'number' || !Number.isFinite(deltaY) || deltaY === 0) return 0;
  const px = deltaMode === 1 ? deltaY * 16 : (deltaMode === 2 ? deltaY * 120 : deltaY);
  return Math.max(-0.15, Math.min(0.15, (-px / 100) * 0.08));
}
