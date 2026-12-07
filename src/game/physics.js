/**
 * Shared collision / heat constants. Combat hit radius and station
 * envelope live here so ship/combat/npc share one table.
 * Do not duplicate these keys on state.js.
 */
export const PHY = Object.freeze({
  PLAYER_RADIUS: 2.4, // must match combat.js PLAYER_HIT_RADIUS
  STATION_CYL_RADIUS: 128, // 4x station envelope (256 u diameter — ~5.5x freighters)
  STATION_CYL_Y0: -104,
  STATION_CYL_Y1: 132,
  // Issue #340: closing speeds are doubled by the ×2 extent speed pass, so the
  // per-u impact damage is halved to keep collision damage parity at the same
  // relative impact; the slide-only threshold is scaled with it.
  IMPACT_SCREEN_PER_U: 0.175, // screen/hull damage per u/s of closing speed
  IMPACT_MIN_SPEED: 16, // below this, slide only, no damage
  RESTITUTION: 0.15,
  SLIDE_FRICTION: 0.85,
  SUN_HEAT_MULT: 2.4, // heat zone starts at sunRadius * this
  SUN_LETHAL_MULT: 1.12, // lethal at sunRadius * this
  SUN_HEAT_DPS: 6,
  SUN_HEAT_RAMP: 18, // extra dps at the lethal skin
  AVOID_LOOKAHEAD: 80, // Issue #340: ×2 so the steering lookahead keeps the same time horizon at doubled speeds
  AVOID_GAIN: 1.4,
  GATE_BORE: 120, // must match gate-scale.js BORE_RADIUS (4x megagate bore)
  GATE_TUBE: 8.8, // must match gate-scale.js RING_TUBE (4x megagate tube)
});
