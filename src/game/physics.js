/**
 * Shared collision / heat constants. Combat hit radius and station
 * envelope live here so ship/combat/npc share one table.
 * Do not duplicate these keys on state.js.
 */
export const PHY = Object.freeze({
  PLAYER_RADIUS: 2.4, // must match combat.js PLAYER_HIT_RADIUS
  STATION_CYL_RADIUS: 252, // 8x mega-station core cylinder (504 u core inside 1,280 u orbital complex)
  STATION_EXTERIOR_RADIUS: 680, // outer clearance envelope of the 1,280 u mega-station arms & orbital rings
  STATION_CYL_Y0: -205,
  STATION_CYL_Y1: 260,
  // Mega-station docking bay sits inside the open illuminated +X gantry canyon
  // so pilots fly deep inside the superstructure before berthing.
  STATION_BAY_OFFSET_X: 365,
  STATION_BAY_RADIUS: 145,
  // Issue #340: closing speeds are doubled by the ×2 extent speed pass, so the
  // per-u impact damage is halved to keep collision damage parity at the same
  // relative impact; the slide-only threshold is scaled with it.
  IMPACT_SCREEN_PER_U: 0.26, // screen/hull damage per u/s of closing speed
  IMPACT_MIN_SPEED: 10, // below this, gentle bump only, no damage
  RESTITUTION: 0.42, // crisp physical bounce-off against mega-structures and hulls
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
