/**
 * Shared flight feel — turn rate by class and speed.
 *
 * Pure data + math. No THREE, no DOM, no ctx writes.
 * NPC (npc.js) calls turnRateFor so dogfights share one yaw/pitch law.
 * Player station-keep / mining hover uses hoverTurnRateFor (RCS floor).
 */

/** Minimum turn radius (world units) by classKey — calibrated for X4 local speeds. */
export const TURN_MIN_RADIUS = {
  light: 36,
  ace: 28,
  cutter: 36,
  heavy: 60,
  freighter: 95,
  frigate: 210,
};

/** Hard cap on yaw/pitch rate (rad/s) by classKey. */
export const TURN_MAX = {
  light: 1.38,
  ace: 1.62,
  cutter: 1.38,
  heavy: 0.92,
  freighter: 0.60,
  frigate: 0.28,
};

function clampTurnMult(turnMult) {
  if (typeof turnMult !== 'number' || !Number.isFinite(turnMult) || turnMult <= 0) return 1;
  if (turnMult < 0.5) return 0.5;
  if (turnMult > 1.6) return 1.6;
  return turnMult;
}

/**
 * Instantaneous turn rate (rad/s).
 * omega = min(TURN_MAX[class], max(speed, 8) / TURN_MIN_RADIUS[class]) * turnMult
 * Unknown classKey falls back to light. Optional turnMult defaults to 1.
 */
export function turnRateFor(classKey, speed, turnMult = 1) {
  const key = Object.hasOwn(TURN_MIN_RADIUS, classKey) ? classKey : 'light';
  const radius = TURN_MIN_RADIUS[key] || TURN_MIN_RADIUS.light;
  const cap = TURN_MAX[key] ?? TURN_MAX.light;
  const s = Number.isFinite(speed) ? Math.abs(speed) : 0;
  const omega = Math.max(s, 8) / radius;
  const base = omega < cap ? omega : cap;
  return base * clampTurnMult(turnMult);
}

/**
 * Station-keep / mining RCS floor (rad/s). Must stay below cruise omega
 * so max(turnRateFor, floor) does not raise high-speed turns.
 */
export const HOVER_RCS = {
  light: 0.88,
  ace: 1.05,
  cutter: 0.88,
  heavy: 0.56,
  freighter: 0.40,
  frigate: 0.14,
};

/**
 * Player hover / creep / full-stop rate. Same dogfight law as turnRateFor
 * once speed already exceeds the RCS floor (light ≈ 36 u/s).
 * Unknown classKey falls back to light; non-finite speed is 0 (via turnRateFor).
 * Optional turnMult defaults to 1.
 */
export function hoverTurnRateFor(classKey, speed, turnMult = 1) {
  const key = Object.hasOwn(TURN_MIN_RADIUS, classKey) ? classKey : 'light';
  const mult = clampTurnMult(turnMult);
  const dogfight = turnRateFor(key, speed, mult);
  const rcs = (Object.hasOwn(HOVER_RCS, key) ? HOVER_RCS[key] : HOVER_RCS.light) * mult;
  return dogfight < rcs ? rcs : dogfight;
}
