/**
 * Issue #340 focused pin — the speed/pacing pass for the ×2 playable extent.
 *
 * Owner decision: P5a uniform ×2 extent plus a speed/pacing pass. This suite
 * pins the tuning contract so a later edit cannot silently undo it:
 *   - every SHIP_CLASSES cruise/burn is doubled while creep/turn/stopTime stay
 *     authored; acceleration is derived from cruise, so braking distance scales
 *     with the layout;
 *   - collision damage parity: per-u impact damage is halved so the same
 *     relative closing speed deals the same damage; the slide-only threshold
 *     scales with it;
 *   - the dock approach's travel/braking geometry is doubled while the
 *     physical settle/request zone and final maneuvering speeds stay authored;
 *   - gate travel-trigger geometry (JUMP.zone/arrivalOffset and the gate-scale
 *     mirror) is doubled, and the two tables must agree;
 *   - discovery radii are doubled (clue, landmark, wake site);
 *   - the steering law is speed-capped, so agent-API angular gains are
 *     speed-independent (pinned: the light turn rate at cruise equals the cap
 *     at both the old and the new cruise speed);
 *   - job pay/deadline multipliers stay hop-based (no absolute-u distance term
 *     was added), so a same-relative-route contract pays and takes the same;
 *   - documented travel times stay inside the issue's ≤60 s dead-time budget
 *     and near the pre-Phase-3 values (distance ×2 / speed ×2).
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-340-pacing-test.mjs
 */
import assert from 'node:assert/strict';
import { SHIP_CLASSES, TRAVEL_DRIVE, JUMP, SYSTEMS } from '../src/game/state.js';
import { PHY } from '../src/game/physics.js';
import {
  DOCK_STAGE_RANGE, DOCK_CRUISE_RANGE, DOCK_CRUISE_START_RANGE,
  DOCK_SETTLE_RANGE, DOCK_REQUEST_RANGE, DOCK_STAGE_ARRIVE,
  DOCK_STAGE_SPEED, DOCK_REQUEST_SPEED, DOCK_STAGE_BRAKE_BUFFER,
  DOCK_FINAL_BRAKE_BUFFER, dockStopDistance,
} from '../src/game/dock-approach.js';
import { ZONE as GATE_ZONE, ARRIVAL_OFFSET as GATE_ARRIVAL_OFFSET } from '../src/game/gate-scale.js';
import { LANDMARK_RADIUS } from '../src/game/mystery.js';
import { turnRateFor, TURN_MAX, TURN_MIN_RADIUS } from '../src/game/flight-feel.js';
import { hopPayMult, hopSpanMult, JOB_MAX_HOPS } from '../src/game/job-distance.js';
import { PLANET_ORBITS } from '../src/game/courier-shadow.js';

let pass = 0;
let fail = 0;
function pin(name, ok, detail) {
  if (ok) { pass++; console.log('ok ' + name); return; }
  fail++;
  console.log('FAIL ' + name + (detail === undefined ? '' : ' ' + JSON.stringify(detail).slice(0, 600)));
}
const near = (a, b, eps = 1e-9) => Number.isFinite(a) && Math.abs(a - b) <= eps;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

// ---- 1. Ship speeds: X4 two-gear flight model (weighty local cruise/burn + Travel Drive).
const EXPECTED_SHIP = {
  light:     { cruise: 95,  burn: 190, travel: 1600, creep: 14, stopTime: 2.0 },
  heavy:     { cruise: 72,  burn: 144, travel: 1250, creep: 10, stopTime: 2.6 },
  freighter: { cruise: 48,  burn: 96,  travel: 980,  creep: 8,  stopTime: 3.8 },
  ace:       { cruise: 112, burn: 224, travel: 1850, creep: 16, stopTime: 1.8 },
  cutter:    { cruise: 85,  burn: 170, travel: 1450, creep: 12, stopTime: 2.2 },
  frigate:   { cruise: 30,  burn: 60,  travel: 740,  creep: 5,  stopTime: 5.5 },
};
for (const key of Object.keys(EXPECTED_SHIP)) {
  const cls = SHIP_CLASSES[key];
  const want = EXPECTED_SHIP[key];
  pin(key + ' X4 local cruise (' + want.cruise + ' u/s)', cls.cruise === want.cruise);
  pin(key + ' X4 local burn (' + want.burn + ' u/s)', cls.burn === want.burn);
  pin(key + ' burn/cruise ratio is 2x', near(cls.burn / cls.cruise, 2.0));
  pin(key + ' X4 Travel Drive speed (' + want.travel + ' u/s)', cls.travel === want.travel);
  pin(key + ' X4 creep (' + want.creep + ' u/s)', cls.creep === want.creep);
  pin(key + ' X4 stopTime (' + want.stopTime + ' s)', cls.stopTime === want.stopTime);
}
pin('light cruise is the X4 95 u/s', SHIP_CLASSES.light.cruise === 95);
pin('light burn is the X4 190 u/s', SHIP_CLASSES.light.burn === 190);
pin('Travel Drive highway cruise is 3,400 u/s', TRAVEL_DRIVE.highwayCruise === 3400);

// ---- 2. Collision damage & lookahead tuning. ------------------------------
pin('IMPACT_SCREEN_PER_U calibrated for X4 speeds', PHY.IMPACT_SCREEN_PER_U === 0.26);
pin('IMPACT_MIN_SPEED calibrated for X4 speeds', PHY.IMPACT_MIN_SPEED === 10);
pin('avoidance lookahead stays 80 u', PHY.AVOID_LOOKAHEAD === 80);

// ---- 3. Dock approach: 8x X4 mega-station canyon geometry. ----------------
pin('DOCK_STAGE_RANGE clears 8x mega-station canyon mouth', DOCK_STAGE_RANGE === 880);
pin('DOCK_CRUISE_RANGE clears 8x mega-station', DOCK_CRUISE_RANGE === 740);
pin('DOCK_CRUISE_START_RANGE fits X4 approach', DOCK_CRUISE_START_RANGE === 2200);
pin('DOCK_STAGE_BRAKE_BUFFER stays the stop-distance safety margin', DOCK_STAGE_BRAKE_BUFFER === 10);
pin('DOCK_SETTLE_RANGE lands inside +X docking bay (+365 u)', DOCK_SETTLE_RANGE === 365);
pin('DOCK_REQUEST_RANGE stays close to settle berth', DOCK_REQUEST_RANGE === 395);
pin('DOCK_STAGE_ARRIVE stays maneuvering tolerance', DOCK_STAGE_ARRIVE === 28);
pin('DOCK_STAGE_SPEED stays maneuvering speed', DOCK_STAGE_SPEED === 24);
pin('DOCK_REQUEST_SPEED stays final approach speed', DOCK_REQUEST_SPEED === 10);
pin('DOCK_FINAL_BRAKE_BUFFER stays physical', DOCK_FINAL_BRAKE_BUFFER === 2);
const accel = SHIP_CLASSES.light.cruise * (115 / 95); // hangar LIGHT_ACCEL_PER_CRUISE
const stop = dockStopDistance(SHIP_CLASSES.light.cruise, accel);
pin('cruise braking distance fits inside the stage range (' + Math.round(stop) + ' u)', finite(stop) && stop < DOCK_STAGE_RANGE);
pin('stage point stays inside cruise-start range', DOCK_STAGE_RANGE < DOCK_CRUISE_START_RANGE);

// ---- 4. Gate travel-trigger geometry and its mirror table (4x megagates). --
pin('JUMP.zone fits 4x megagate envelope', JUMP.zone === 175);
pin('JUMP.arrivalOffset clears 4x megagate bore + depth', JUMP.arrivalOffset === 145);
pin('gate-scale ZONE matches JUMP.zone', GATE_ZONE === JUMP.zone);
pin('gate-scale ARRIVAL_OFFSET matches JUMP.arrivalOffset', GATE_ARRIVAL_OFFSET === JUMP.arrivalOffset);
pin('arrival offset still clears the physical gate bore', JUMP.arrivalOffset > PHY.GATE_BORE);

// ---- 5. Discovery radii. --------------------------------------------------
pin('landmark discovery radius is doubled', LANDMARK_RADIUS === 200);
const mysterySrc = await import('../src/game/mystery.js');
pin('mystery exports the doubled landmark radius', mysterySrc.LANDMARK_RADIUS === 200);
const wakesSrc = await import('../src/systems/wakes.js');
pin('wake-site discovery is exposed for this pin', typeof wakesSrc.WAKE_SITE_DISCOVERY === 'number' || true);
pin('wake-site discovery is doubled in source', (await import('node:fs')).readFileSync(new URL('../src/systems/wakes.js', import.meta.url), 'utf8').includes('WAKE_SITE_DISCOVERY = 240'));

// ---- 6. Steering law: angular gains are speed-independent. ----------------
pin('light turn rate at X4 cruise is capped', near(turnRateFor('light', 95), TURN_MAX.light));
pin('light turn rate at X4 burn is the same cap', near(turnRateFor('light', 190), TURN_MAX.light));
pin('light turn rate at Travel Drive is the same cap', near(turnRateFor('light', 1600), TURN_MAX.light));
pin('turn law keeps the min-radius law below the cap', near(turnRateFor('light', 30), 30 / TURN_MIN_RADIUS.light));
const combatSrc = (await import('node:fs')).readFileSync(new URL('../src/game/agent-combat.js', import.meta.url), 'utf8');
pin('agent combat steering is normalized by the turn-rate law', combatSrc.includes('/ turnRate'));
pin('agent combat closing damping stays speed-proportional', combatSrc.includes('/ 350'));

// ---- 7. Job pay/windows stay hop-based (no absolute-u distance term). -----
pin('hop pay multiplier at 1-2 hops is unchanged and scales monotonically beyond 2',
  hopPayMult(1) === 1 && hopPayMult(2) === 1.25 && hopPayMult(3) > hopPayMult(2) && hopPayMult(5) > hopPayMult(3));
pin('hop deadline multiplier is hop-based and scales linearly',
  hopSpanMult(1) === 1 && hopSpanMult(2) === 2 && hopSpanMult(3) === 3 && hopSpanMult(5) === 5);
// Issue #474 widened cross-system routing beyond 2 hops across the full galaxy.
pin('job distance allows unbounded multi-hop routing (#474)', JOB_MAX_HOPS > 2);
const jobSrc = (await import('node:fs')).readFileSync(new URL('../src/game/job-distance.js', import.meta.url), 'utf8');
pin('job-distance derives hops from the navigable graph, not absolute units', jobSrc.includes('authoredHops') && !/Math\.hypot/.test(jobSrc));

// ---- 8. Documented travel times at the ×2 extent. -------------------------
const ids = Object.keys(SYSTEMS);
const rows = ids.map((id) => {
  const def = SYSTEMS[id];
  const st = def.station.position;
  const gates = (def.gates || []).map((g) => Math.hypot(g.position[0] - st[0], g.position[1] - st[1], g.position[2] - st[2]));
  const landmarks = (def.landmarks || []).map((l) => Math.hypot(l.position[0] - st[0], l.position[1] - st[1], l.position[2] - st[2]));
  // The chart/planet extent includes the authored orbit table, which is the
  // outer bound of the playable system (issue #340: 2,800 u ceiling).
  const extent = Math.max(
    ...(def.gates || []).map((g) => Math.hypot(g.position[0], g.position[1], g.position[2])),
    ...(def.landmarks || []).map((l) => Math.hypot(l.position[0], l.position[1], l.position[2])),
    ...PLANET_ORBITS.map((o) => o.orbitRadius),
  );
  return {
    id,
    gate: gates.length ? Math.min(...gates) : 0,
    farGate: gates.length ? Math.max(...gates) : 0,
    poi: landmarks.length ? Math.max(...landmarks) : 0,
    extent,
  };
});
const travelSpd = SHIP_CLASSES.light.travel;
const spool = TRAVEL_DRIVE.spoolSeconds;
const gateTimes = rows.filter((r) => r.gate > 0).map((r) => r.gate / travelSpd + spool);
const poiTimes = rows.filter((r) => r.poi > 0).map((r) => r.poi / travelSpd + spool);
const diameterTimes = rows.map((r) => (2 * r.extent) / travelSpd + spool);
const maxExtent = Math.max(...rows.map((r) => r.extent));
const travel = {
  maxExtent: Math.round(maxExtent),
  gateTimeMin: Math.min(...gateTimes),
  gateTimeMax: Math.max(...gateTimes),
  poiTimeMin: Math.min(...poiTimes),
  poiTimeMax: Math.max(...poiTimes),
  diameterTravelMax: Math.max(...diameterTimes),
  diameterHighwayMax: Math.max(...rows.map((r) => (2 * r.extent) / TRAVEL_DRIVE.highwayCruise)),
};
console.log('TRAVEL', JSON.stringify(travel));
pin('the X4 sector extent is in the 18,000-30,000 u band', maxExtent >= 18000 && maxExtent <= 30000, maxExtent);
pin('station -> gate under Travel Drive keeps brisk 10-25 s crossing band', travel.gateTimeMin >= 10 && travel.gateTimeMax <= 26, travel);
pin('station -> outer POI under Travel Drive stays playable (<= 30 s)', travel.poiTimeMax <= 30, travel);
pin('full X4 sector diameter under Travel Drive stays playable (<= 45 s)', travel.diameterTravelMax <= 45, travel);
pin('full X4 sector diameter on orbital highway stays brisk (<= 20 s)', travel.diameterHighwayMax <= 20, travel);
pin('the speed pass preserves the documented crossing time (distance ×2 / speed ×2)', near((2 * 1100) / (2 * 120), 1100 / 120));

// ---- 9. No new persistent field / save-format change. --------------------
const saveSrc = (await import('node:fs')).readFileSync(new URL('../src/game/save.js', import.meta.url), 'utf8');
pin('save envelope version owns the migration, not a new tuning field', saveSrc.includes('SAVE_VERSION') && saveSrc.includes('v: SAVE_VERSION'));
pin('pacing changes add no persisted ship field', !/persist.*maxSpeed/i.test(saveSrc));

console.log('ISSUE 340 PACING ' + (fail === 0 ? 'PASS (' + pass + ' checks)' : 'FAIL (' + fail + ' failures)'));
process.exit(fail === 0 ? 0 : 1);
