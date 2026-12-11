/** Dock transit traffic geometry. Route AP and the near dock corridor keep
 * their own policies. Collected ship/asteroid spheres are normally skipped
 * by planApPath, so promote them only in this private planning bag. */
import { PHY } from './physics.js';
import { AP_KEEP_PAD, TANGENT_CLEAR, keepRadius, planApPath, sphereChordHit } from './ap-path.js';

const finite3 = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const velocities = new Map();
const asteroidMotion = new WeakMap();

export function collectDockCruiseBodies(bodies, ships, speed, acceleration, out, asteroids, time, predictAsteroids = false) {
  if (!bodies?.items || !out?.items || !Number.isFinite(speed) || speed < 0
    || !Number.isFinite(acceleration) || acceleration <= 0) return null;
  velocities.clear();
  for (const ship of ships || []) {
    const v = ship?.ai?.velocity;
    if (finite3(v)) velocities.set(ship.id, v);
  }
  const horizon = speed / acceleration + 0.25;
  const predicted = out.predicted || (out.predicted = []);
  let predictedCount = 0;
  let n = 0;
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    if (body.kind !== 'ship' && body.kind !== 'asteroid') {
      out.items[n++] = body;
      continue;
    }
    const velocity = body.kind === 'ship' ? velocities.get(body.id) : null;
    let vx = velocity?.x || 0, vy = velocity?.y || 0, vz = velocity?.z || 0;
    let motionVx = vx, motionVy = vy, motionVz = vz;
    const rock = body.kind === 'asteroid' && asteroids?.[body.id];
    if (rock && typeof rock === 'object' && Number.isFinite(time)) {
      // Public asteroid rows expose live positions, not private orbit data.
      // Warm motion samples during cruise so stage starts with velocity.
      // Weak keys discard old fields on system rebuild without ID aliasing.
      let sample = asteroidMotion.get(rock);
      if (!sample) {
        sample = { x: body.x, y: body.y, z: body.z, t: time, vx: 0, vy: 0, vz: 0 };
        asteroidMotion.set(rock, sample);
      } else if (time !== sample.t) {
        const elapsed = time - sample.t;
        const valid = elapsed > 0 && elapsed <= 0.25;
        sample.vx = valid ? (body.x - sample.x) / elapsed : 0;
        sample.vy = valid ? (body.y - sample.y) / elapsed : 0;
        sample.vz = valid ? (body.z - sample.z) / elapsed : 0;
        sample.x = body.x; sample.y = body.y; sample.z = body.z; sample.t = time;
      }
      if (predictAsteroids) { vx = sample.vx; vy = sample.vy; vz = sample.vz; }
      motionVx = sample.vx; motionVy = sample.vy; motionVz = sample.vz;
    }
    // This sphere encloses both the current body and its predicted path
    // until the player could stop; a crossing ship cannot appear only after
    // the old fixed 40 u lookahead has become too short to brake.
    const entry = predicted[predictedCount] || (predicted[predictedCount] = {});
    predictedCount++;
    entry.kind = 'cruise-obstacle'; entry.id = body.id; entry.bodyKind = body.kind;
    entry.motionVx = motionVx; entry.motionVy = motionVy; entry.motionVz = motionVz;
    entry.x = body.x + vx * horizon * 0.5;
    entry.y = body.y + vy * horizon * 0.5;
    entry.z = body.z + vz * horizon * 0.5;
    entry.r = body.r + Math.hypot(vx, vy, vz) * horizon * 0.5;
    entry.baseX = body.x; entry.baseY = body.y; entry.baseZ = body.z;
    entry.bodyRadius = body.r;
    entry.vx = vx; entry.vy = vy; entry.vz = vz;
    out.items[n++] = entry;
  }
  out.count = n;
  return out;
}

// The shared tangent planner's inside-sphere waypoint can point inward.
// Inside a parked ship's padded tangent boundary, keep its lateral direction but
// originate an outward course at the player instead of at the obstacle.
// No braking radius or motion policy changes; other keep spheres can veto it.
export function dockCruiseExitAim(position, target, bodies, out) {
  if (!finite3(position) || !finite3(target) || !bodies?.items || !out) return 'blocked';
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    if (body.kind !== 'cruise-obstacle' || body.bodyKind !== 'ship'
      || body.vx !== 0 || body.vy !== 0 || body.vz !== 0
      || body.motionVx !== 0 || body.motionVy !== 0 || body.motionVz !== 0) continue;
    const keep = keepRadius(body, PHY.PLAYER_RADIUS);
    let rx = position.x - body.x, ry = position.y - body.y, rz = position.z - body.z;
    const distance = Math.hypot(rx, ry, rz);
    // Match the shared inside-tangent interval, including its 1u clearance
    // annulus, so returning to that planner cannot turn inward at keep.
    if (!(distance > body.bodyRadius + PHY.PLAYER_RADIUS && distance <= keep + TANGENT_CLEAR)) continue;
    rx /= distance; ry /= distance; rz /= distance;
    let tx = target.x - position.x, ty = target.y - position.y, tz = target.z - position.z;
    const radial = tx * rx + ty * ry + tz * rz;
    if (!(radial < 0)) continue;
    tx -= radial * rx; ty -= radial * ry; tz -= radial * rz;
    const lateral = Math.hypot(tx, ty, tz);
    // Equal radial/lateral travel gives a 45-degree outward course. Its
    // radial component clears the keep plus one player radius, and the
    // lateral extent never exceeds this obstacle's own keep radius.
    const extent = Math.max(keep - distance + PHY.PLAYER_RADIUS, Math.min(keep, lateral));
    const scale = lateral > 0 ? extent / lateral : 0;
    const x = position.x + rx * extent + tx * scale;
    const y = position.y + ry * extent + ty * scale;
    const z = position.z + rz * extent + tz * scale;
    if (![x, y, z].every(Number.isFinite)) return 'blocked';
    for (let j = 0; j < bodies.count; j++) {
      const other = bodies.items[j];
      if (other === body) continue;
      const radius = keepRadius(other, PHY.PLAYER_RADIUS);
      if (radius > 0 && sphereChordHit(position.x, position.y, position.z,
        x, y, z, other.x, other.y, other.z, radius).hit) return 'blocked';
    }
    out.x = x; out.y = y; out.z = z;
    return 'clear';
  }
  return 'none';
}

// A static keep sphere that the shared planner treats as an inside obstacle
// (the sun's heat keep, or a station's own body) hands back the same inward
// inside-tangent waypoint the parked-ship correction above handles: from past
// R/sqrt(2) the 45-degree lateral point sits closer to the body than the hull,
// so cruise holds a stable ring just inside keep until the blocked watchdog
// cancels it. Keep the planner's lateral direction but originate the course
// outward. Gates are excluded: the arrival gate holds the hull at its centre
// and owns a separate bore policy.
export function dockCruiseKeepExitAim(position, target, bodies, out, staticRocksOnly = false) {
  if (!finite3(position) || !finite3(target) || !bodies?.items || !out) return 'blocked';
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    const staticRock = body.kind === 'cruise-obstacle' && body.bodyKind === 'asteroid'
      && body.vx === 0 && body.vy === 0 && body.vz === 0
      && body.motionVx === 0 && body.motionVy === 0 && body.motionVz === 0;
    if (staticRocksOnly) {
      if (!staticRock) continue;
    } else if (!staticRock && body.kind !== 'sun' && body.kind !== 'station' && body.kind !== 'planet'
      && body.kind !== 'dock-gate') continue;
    const keep = keepRadius(body, PHY.PLAYER_RADIUS);
    if (!(keep > 0)) continue;
    let rx = position.x - body.x, ry = position.y - body.y, rz = position.z - body.z;
    const distance = Math.hypot(rx, ry, rz);
    // Match the shared inside-tangent interval, including the one-unit
    // clearance annulus where the planner falls back to the lateral point.
    if (!(distance > 0) || distance > keep + TANGENT_CLEAR) continue;
    rx /= distance; ry /= distance; rz /= distance;
    let tx = target.x - position.x, ty = target.y - position.y, tz = target.z - position.z;
    const radial = tx * rx + ty * ry + tz * rz;
    if (!(radial < 0)) continue;
    tx -= radial * rx; ty -= radial * ry; tz -= radial * rz;
    const lateral = Math.hypot(tx, ty, tz);
    // Equal radial/lateral travel gives a 45-degree outward course: the
    // smallest turn off a ring tangent that still adds outward travel. Its
    // radial extent clears the keep plus one player radius, and the lateral
    // extent never exceeds this obstacle's own keep radius.
    const extent = Math.max(keep - distance + PHY.PLAYER_RADIUS, Math.min(keep, lateral));
    const scale = lateral > 0 ? extent / lateral : 0;
    const x = position.x + rx * extent + tx * scale;
    const y = position.y + ry * extent + ty * scale;
    const z = position.z + rz * extent + tz * scale;
    if (![x, y, z].every(Number.isFinite)) return 'blocked';
    for (let j = 0; j < bodies.count; j++) {
      const other = bodies.items[j];
      if (other === body) continue;
      const radius = keepRadius(other, PHY.PLAYER_RADIUS);
      if (radius > 0 && sphereChordHit(position.x, position.y, position.z,
        x, y, z, other.x, other.y, other.z, radius).hit) return 'blocked';
    }
    out.x = x; out.y = y; out.z = z;
    return 'clear';
  }
  return 'none';
}

export function dockCruiseShouldBrake(position, velocity, acceleration, bodies) {
  if (!finite3(position) || !finite3(velocity) || !(acceleration > 0)) return true;
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  if (speed < 1) return false;
  const stopTime = speed / acceleration;
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    if (body.kind !== 'cruise-obstacle') continue;
    const dx = body.baseX - position.x, dy = body.baseY - position.y, dz = body.baseZ - position.z;
    // An obstacle behind a separating hull should not arrest its escape.
    if (dx * (velocity.x - body.vx) + dy * (velocity.y - body.vy)
      + dz * (velocity.z - body.vz) <= 0) continue;
    // Check the decelerating player's sweep in the obstacle's moving frame.
    // Substeps retain crossing motion without treating a whole ship-sized
    // future capsule as occupied at every instant (which causes false stops).
    let x = position.x, y = position.y, z = position.z;
    for (let step = 1; step <= 4; step++) {
      const t = stopTime * step / 4;
      const travel = t - t * t / (2 * stopTime);
      const nx = position.x + velocity.x * travel - body.vx * t;
      const ny = position.y + velocity.y * travel - body.vy * t;
      const nz = position.z + velocity.z * travel - body.vz * t;
      const hit = sphereChordHit(x, y, z, nx, ny, nz,
        body.baseX, body.baseY, body.baseZ, body.bodyRadius + PHY.PLAYER_RADIUS + AP_KEEP_PAD);
      if (hit.hit) return true;
      x = nx; y = ny; z = nz;
    }
  }
  return false;
}

// A traffic yield is justified by the bodies blocking the chosen stage chord,
// not by unrelated motion nearby. Every blocker must be moving clear of that
// chord within the existing watchdog window; static or unclearing bodies keep
// the ordinary blocked watch. This is only evidence for waiting, never thrust.
export function dockTrafficClears(position, target, bodies, seconds) {
  if (!finite3(position) || !finite3(target) || !bodies?.items
    || !Number.isFinite(seconds) || seconds <= 0) return false;
  let blocked = false;
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    if (body.kind !== 'cruise-obstacle') continue;
    const radius = keepRadius(body, PHY.PLAYER_RADIUS);
    if (!(radius > 0) || !sphereChordHit(position.x, position.y, position.z,
      target.x, target.y, target.z, body.x, body.y, body.z, radius).hit) continue;
    const vx = body.motionVx, vy = body.motionVy, vz = body.motionVz;
    if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)
      || Math.hypot(vx, vy, vz) < 1e-3) return false;
    if (sphereChordHit(position.x, position.y, position.z,
      target.x, target.y, target.z, body.x + vx * seconds,
      body.y + vy * seconds, body.z + vz * seconds, radius).hit) return false;
    blocked = true;
  }
  return blocked;
}

// A moving body can enter a stationary hold while the hull turns. Evaluate
// normal idle versus normal creep with the same acceleration/drag equations
// as ship.js. Steering is held only during an accepted creep step, so the
// proposed forward sweep is the motion the ship owner actually receives.
const HOLD_STEPS = 45;
const HOLD_DT = 1 / 30;
const HOLD_TIME = HOLD_STEPS * HOLD_DT;
const holdPath = new Float64Array((HOLD_STEPS + 1) * 3);
const advancePath = new Float64Array((HOLD_STEPS + 1) * 3);

function writeHoldPath(out, position, velocity, forward, speed, acceleration, damping) {
  let x = position.x, y = position.y, z = position.z;
  let vx = velocity.x, vy = velocity.y, vz = velocity.z;
  const drag = Math.exp(-damping * HOLD_DT);
  out[0] = x; out[1] = y; out[2] = z;
  for (let step = 1; step <= HOLD_STEPS; step++) {
    let dx = forward.x * speed - vx;
    let dy = forward.y * speed - vy;
    let dz = forward.z * speed - vz;
    const length = Math.hypot(dx, dy, dz), maxStep = acceleration * HOLD_DT;
    if (length > maxStep) { const k = maxStep / length; dx *= k; dy *= k; dz *= k; }
    vx = (vx + dx) * drag; vy = (vy + dy) * drag; vz = (vz + dz) * drag;
    x += vx * HOLD_DT; y += vy * HOLD_DT; z += vz * HOLD_DT;
    const index = step * 3;
    out[index] = x; out[index + 1] = y; out[index + 2] = z;
  }
}

function holdPathHits(path, x, y, z, vx, vy, vz, radius) {
  for (let step = 1; step <= HOLD_STEPS; step++) {
    const index = step * 3, before = index - 3;
    const t0 = (step - 1) * HOLD_DT, t1 = step * HOLD_DT;
    if (sphereChordHit(path[before] - vx * t0, path[before + 1] - vy * t0, path[before + 2] - vz * t0,
      path[index] - vx * t1, path[index + 1] - vy * t1, path[index + 2] - vz * t1,
      x, y, z, radius).hit) return true;
  }
  return false;
}

export function dockHoldCanAdvance(position, velocity, forward, acceleration, creep, damping, bodies) {
  if (!finite3(position) || !finite3(velocity) || !finite3(forward) || !bodies?.items
    || ![acceleration, creep, damping].every(Number.isFinite)
    || acceleration <= 0 || creep <= 0 || damping < 0) return false;
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  // This is an escape from an idle/slow hold, never permission to keep
  // cruise-speed thrust while the ordinary braking check is active.
  if (speed > creep + 1) return false;
  writeHoldPath(holdPath, position, velocity, forward, 0, acceleration, damping);
  let threatened = false;
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    if (body.kind !== 'cruise-obstacle') continue;
    const vx = body.motionVx, vy = body.motionVy, vz = body.motionVz;
    const dx = body.baseX - position.x, dy = body.baseY - position.y, dz = body.baseZ - position.z;
    if (dx * vx + dy * vy + dz * vz >= 0) continue;
    // Require an actual contact threat with a small hull-sized margin;
    // entering the route planner's generous 12u pad alone is not a reason
    // to abandon a stationary hold and delay its ordinary turn.
    const radius = body.bodyRadius + PHY.PLAYER_RADIUS * 2;
    if (Math.hypot(dx, dy, dz) > radius + (Math.hypot(vx, vy, vz) + speed) * HOLD_TIME) continue;
    if (holdPathHits(holdPath, body.baseX, body.baseY, body.baseZ, vx, vy, vz, radius)) {
      threatened = true; break;
    }
  }
  if (!threatened) return false;
  writeHoldPath(advancePath, position, velocity, forward, creep, acceleration, damping);
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    if (body.kind === 'player') continue;
    const moving = body.kind === 'cruise-obstacle';
    const x = moving ? body.baseX : body.x, y = moving ? body.baseY : body.y, z = moving ? body.baseZ : body.z;
    const vx = moving ? body.motionVx : 0, vy = moving ? body.motionVy : 0, vz = moving ? body.motionVz : 0;
    const distance = Math.hypot(x - position.x, y - position.y, z - position.z);
    let radius;
    if (moving) {
      const physical = body.bodyRadius + PHY.PLAYER_RADIUS;
      // If another body already lies within the planning pad, still demand
      // positive swept hull clearance; do not trap a safe escape solely
      // because its starting pose is inside that conservative extra pad.
      radius = physical + Math.min(AP_KEEP_PAD, Math.max(0, distance - physical) * 0.5);
    } else {
      // Includes the station and sun's full keep-out envelopes. Gates have
      // no route-planner keep radius, but remain physical obstacles here.
      radius = keepRadius(body, PHY.PLAYER_RADIUS) || body.r + PHY.PLAYER_RADIUS + AP_KEEP_PAD;
    }
    if (!Number.isFinite(radius) || radius <= 0) return false;
    if (distance > radius + (Math.hypot(vx, vy, vz) + Math.max(speed, creep)) * HOLD_TIME) continue;
    if (holdPathHits(advancePath, x, y, z, vx, vy, vz, radius)) return false;
  }
  return true;
}

// ---------- Issue #478: TCA transit planning & 3D lateral clearance ----------

const TRANSIT_STATIC_SPEED = 2;
const TRANSIT_MAX_HORIZON = 6;
const TRANSIT_UNCERTAINTY_CAP = 12;
const TRANSIT_UNCERTAINTY_RATE = 0.1;
const TRANSIT_FILTER_PAD = 8;
const TRANSIT_CLOSE_ANCHOR_TIME = 0.35;
const TRANSIT_CLOSE_MARGIN = 15;

// Project moving traffic onto its time-of-closest-approach (TCA) intercept
// with a compact uncertainty-padded hull radius instead of an isotropic
// speed*horizon sphere (which inflated fast NPCs to 225-352 u balls that
// swallowed the player or triggered distant false detours). Static bodies
// (station, sun, dock-gate, asteroids, parked ships) pass through verbatim.
export function collectDockTransitPlanBodies(
  position, target, speed, plannedSpeed, acceleration, trafficBodies, out, stageTransit = false, forward = null,
) {
  if (!finite3(position) || !finite3(target) || !trafficBodies?.items || !out?.items
    || !Number.isFinite(speed) || speed < 0
    || !Number.isFinite(plannedSpeed) || plannedSpeed <= 0
    || !Number.isFinite(acceleration) || acceleration <= 0) return null;
  const dx0 = target.x - position.x;
  const dy0 = target.y - position.y;
  const dz0 = target.z - position.z;
  const chordLen = Math.hypot(dx0, dy0, dz0);
  const invLen = chordLen > 1e-4 ? 1 / chordLen : 0;
  const dx = dx0 * invLen, dy = dy0 * invLen, dz = dz0 * invLen;
  let hasFwd = false, fx = 0, fy = 0, fz = 0;
  if (speed >= 15 && finite3(forward)) {
    const fl = Math.hypot(forward.x, forward.y, forward.z);
    if (fl > 1e-4) {
      fx = forward.x / fl; fy = forward.y / fl; fz = forward.z / fl;
      // Only add a second heading axis when actually moving along a nose that
      // diverges from the goal chord (e.g., flying a solar/station detour).
      hasFwd = chordLen <= 1e-4 || (fx * dx + fy * dy + fz * dz) < 0.999;
    }
  }
  const vHigh = Math.max(speed, plannedSpeed, 1);
  // In cruise (plannedSpeed >= 120), evaluate closing trajectories near actual
  // transit speeds instead of a 20 u/s crawl, which projected distant oncoming
  // traffic straight onto a stationary hull's starting point.
  const vLow = Math.max(speed, Math.min(plannedSpeed, Math.max(30, plannedSpeed * 0.5)));
  const vMid = (vLow + vHigh) * 0.5;
  const maxHorizon = Math.min(TRANSIT_MAX_HORIZON, Math.max(vHigh / acceleration + 1.5, 4.5));
  const slots = out.planSlots || (out.planSlots = []);
  let slotCount = 0;
  let n = 0;
  for (let i = 0; i < trafficBodies.count; i++) {
    const body = trafficBodies.items[i];
    if (!body) continue;
    if (body.kind !== 'cruise-obstacle') {
      out.items[n++] = body;
      continue;
    }
    const bx = body.baseX, by = body.baseY, bz = body.baseZ, br = body.bodyRadius;
    const vx = body.motionVx, vy = body.motionVy, vz = body.motionVz;
    if (![bx, by, bz, br, vx, vy, vz].every(Number.isFinite) || br <= 0) {
      out.items[n++] = body;
      continue;
    }
    const vMag = Math.hypot(vx, vy, vz);
    if (vMag < TRANSIT_STATIC_SPEED) {
      const entry = slots[slotCount] || (slots[slotCount] = {});
      slotCount++;
      entry.kind = 'cruise-obstacle';
      entry.id = body.id;
      entry.bodyKind = body.bodyKind;
      entry.x = bx; entry.y = by; entry.z = bz;
      entry.r = br;
      entry.baseX = bx; entry.baseY = by; entry.baseZ = bz;
      entry.bodyRadius = br;
      entry.vx = body.vx; entry.vy = body.vy; entry.vz = body.vz;
      entry.motionVx = vx; entry.motionVy = vy; entry.motionVz = vz;
      out.items[n++] = entry;
      continue;
    }
    const rEff = br + Math.min(TRANSIT_UNCERTAINTY_CAP, vMag * TRANSIT_UNCERTAINTY_RATE);
    const keep = rEff + PHY.PLAYER_RADIUS + AP_KEEP_PAD;
    const rx = bx - position.x, ry = by - position.y, rz = bz - position.z;
    const d0 = Math.hypot(rx, ry, rz);
    const physicalNear = d0 <= br + PHY.PLAYER_RADIUS + 4;
    let bestD = d0;
    let bestT = 0;
    let anyClosing = false;
    if (chordLen > 1e-4) {
      for (let s = 0; s < 3; s++) {
        const vp = s === 0 ? vLow : (s === 1 ? vMid : vHigh);
        const tMax = Math.min(maxHorizon, chordLen / vp);
        const rvx = vx - dx * vp;
        const rvy = vy - dy * vp;
        const rvz = vz - dz * vp;
        const rv2 = rvx * rvx + rvy * rvy + rvz * rvz;
        const dot = rx * rvx + ry * rvy + rz * rvz;
        if (dot < 0) anyClosing = true;
        const t = rv2 > 1e-6 ? Math.max(0, Math.min(tMax, -dot / rv2)) : 0;
        const d = Math.hypot(rx + rvx * t, ry + rvy * t, rz + rvz * t);
        if (d < bestD) { bestD = d; bestT = t; }
      }
    }
    if (hasFwd) {
      const fwdSpan = chordLen > 1e-4 ? chordLen : speed * maxHorizon;
      const tMax = Math.min(maxHorizon, fwdSpan / speed);
      const rvx = vx - fx * speed;
      const rvy = vy - fy * speed;
      const rvz = vz - fz * speed;
      const rv2 = rvx * rvx + rvy * rvy + rvz * rvz;
      const dot = rx * rvx + ry * rvy + rz * rvz;
      if (dot < 0) anyClosing = true;
      const t = rv2 > 1e-6 ? Math.max(0, Math.min(tMax, -dot / rv2)) : 0;
      const d = Math.hypot(rx + rvx * t, ry + rvy * t, rz + rvz * t);
      if (d < bestD) { bestD = d; bestT = t; }
    }
    if (!anyClosing && !physicalNear) {
      // In short stage transit, retain a moving ship whose current keep sphere
      // physically straddles the stage chord so detour/yield policies still see it.
      if (stageTransit && chordLen > 1e-4 && sphereChordHit(
        position.x, position.y, position.z, target.x, target.y, target.z,
        bx, by, bz, br + PHY.PLAYER_RADIUS + AP_KEEP_PAD,
      ).hit) {
        const entry = slots[slotCount] || (slots[slotCount] = {});
        slotCount++;
        entry.kind = 'cruise-obstacle';
        entry.id = body.id;
        entry.bodyKind = body.bodyKind;
        entry.x = bx; entry.y = by; entry.z = bz;
        entry.r = br;
        entry.baseX = bx; entry.baseY = by; entry.baseZ = bz;
        entry.bodyRadius = br;
        entry.vx = body.vx; entry.vy = body.vy; entry.vz = body.vz;
        entry.motionVx = vx; entry.motionVy = vy; entry.motionVz = vz;
        out.items[n++] = entry;
      }
      continue;
    }
    if (bestD > keep + TRANSIT_FILTER_PAD && !physicalNear) {
      if (stageTransit && chordLen > 1e-4 && sphereChordHit(
        position.x, position.y, position.z, target.x, target.y, target.z,
        bx, by, bz, br + PHY.PLAYER_RADIUS + AP_KEEP_PAD,
      ).hit) {
        const entry = slots[slotCount] || (slots[slotCount] = {});
        slotCount++;
        entry.kind = 'cruise-obstacle';
        entry.id = body.id;
        entry.bodyKind = body.bodyKind;
        entry.x = bx; entry.y = by; entry.z = bz;
        entry.r = br;
        entry.baseX = bx; entry.baseY = by; entry.baseZ = bz;
        entry.bodyRadius = br;
        entry.vx = body.vx; entry.vy = body.vy; entry.vz = body.vz;
        entry.motionVx = vx; entry.motionVy = vy; entry.motionVz = vz;
        out.items[n++] = entry;
      }
      continue;
    }
    const ahead = (chordLen > 1e-4 && (rx * dx + ry * dy + rz * dz) > 0)
      || (hasFwd && (rx * fx + ry * fy + rz * fz) > 0);
    let tPlace = (d0 < keep + TRANSIT_CLOSE_MARGIN && ahead)
      ? Math.min(bestT, TRANSIT_CLOSE_ANCHOR_TIME)
      : bestT;
    let px = bx + vx * tPlace;
    let py = by + vy * tPlace;
    let pz = bz + vz * tPlace;
    // Never project a distant moving ship inside keep+clear of our current
    // pose: that creates a phantom inside-sphere trap for a ship hundreds of
    // units away. Pull tPlace back so the planner sees an outside tangent.
    const minOutside = keep + TANGENT_CLEAR + 6;
    if (d0 > minOutside && Math.hypot(px - position.x, py - position.y, pz - position.z) <= minOutside) {
      const a = vx * vx + vy * vy + vz * vz;
      const b = 2 * (rx * vx + ry * vy + rz * vz);
      const c = d0 * d0 - minOutside * minOutside;
      const disc = b * b - 4 * a * c;
      if (a > 1e-6 && disc >= 0) {
        const tEdge = Math.max(0, Math.min(tPlace, (-b - Math.sqrt(disc)) / (2 * a)));
        tPlace = tEdge;
      } else {
        tPlace = 0;
      }
      px = bx + vx * tPlace;
      py = by + vy * tPlace;
      pz = bz + vz * tPlace;
    }
    const entry = slots[slotCount] || (slots[slotCount] = {});
    slotCount++;
    entry.kind = 'cruise-obstacle';
    entry.id = body.id;
    entry.bodyKind = body.bodyKind;
    entry.x = px; entry.y = py; entry.z = pz;
    entry.r = rEff;
    entry.baseX = bx; entry.baseY = by; entry.baseZ = bz;
    entry.bodyRadius = br;
    entry.vx = body.vx; entry.vy = body.vy; entry.vz = body.vz;
    entry.motionVx = vx; entry.motionVy = vy; entry.motionVz = vz;
    out.items[n++] = entry;
  }
  out.count = n;
  return out;
}

function segmentClearsBag(px, py, pz, ax, ay, az, bag, skipBody = null, extraPad = 0) {
  if (!bag?.items) return true;
  for (let i = 0; i < bag.count; i++) {
    const body = bag.items[i];
    if (!body || body === skipBody) continue;
    const base = keepRadius(body, PHY.PLAYER_RADIUS);
    if (!(base > 0)) continue;
    const radius = base + extraPad;
    const hit = sphereChordHit(px, py, pz, ax, ay, az, body.x, body.y, body.z, radius);
    if (!hit.hit) continue;
    const outward = (px - body.x) * (ax - px)
      + (py - body.y) * (ay - py)
      + (pz - body.z) * (az - pz) >= 0;
    if (!hit.inside || !outward) return false;
  }
  return true;
}

// Generalized 3D outward exit from inside any ship obstacle's keep+annulus
// sphere (parked or slow/moving). Unlike dockCruiseExitAim (kept untouched for
// #168 stationary-only geometry pins), this tries preferred lateral, opposite
// lateral, +Y, and -Y outward exits so a station or neighbor on one side does
// not trap the hull behind idling holding-lane traffic.
export function dockTrafficExitAim(position, target, bodies, out) {
  if (!finite3(position) || !finite3(target) || !bodies?.items || !out) return 'blocked';
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    if (!body || body.kind !== 'cruise-obstacle' || body.bodyKind !== 'ship') continue;
    const keep = keepRadius(body, PHY.PLAYER_RADIUS);
    let rx = position.x - body.x, ry = position.y - body.y, rz = position.z - body.z;
    const distance = Math.hypot(rx, ry, rz);
    if (!(distance > body.bodyRadius + PHY.PLAYER_RADIUS && distance <= keep + TANGENT_CLEAR)) continue;
    rx /= distance; ry /= distance; rz /= distance;
    let tx = target.x - position.x, ty = target.y - position.y, tz = target.z - position.z;
    const radial = tx * rx + ty * ry + tz * rz;
    if (!(radial < 0)) continue;
    tx -= radial * rx; ty -= radial * ry; tz -= radial * rz;
    const lateral = Math.hypot(tx, ty, tz);
    const extent = Math.max(keep - distance + PHY.PLAYER_RADIUS, Math.min(keep, lateral || keep));
    // Build orthonormal lateral basis (u1 = preferred tangent, u2 = vertical/cross)
    let u1x, u1y, u1z;
    if (lateral > 1e-6) {
      u1x = tx / lateral; u1y = ty / lateral; u1z = tz / lateral;
    } else {
      let ax = -rz, ay = 0, az = rx;
      let al = Math.hypot(ax, ay, az);
      if (al < 1e-6) { ax = 0; ay = rz; az = -ry; al = Math.hypot(ax, ay, az) || 1; }
      u1x = ax / al; u1y = ay / al; u1z = az / al;
    }
    // World-up projected orthogonal to radial for clean +/-Y clearance.
    let uyx = -ry * rx, uyy = 1 - ry * ry, uyz = -ry * rz;
    let uyl = Math.hypot(uyx, uyy, uyz);
    if (uyl < 1e-6) {
      uyx = ry * u1z - rz * u1y; uyy = rz * u1x - rx * u1z; uyz = rx * u1y - ry * u1x;
      uyl = Math.hypot(uyx, uyy, uyz) || 1;
    }
    uyx /= uyl; uyy /= uyl; uyz /= uyl;
    const dirs = [
      [u1x, u1y, u1z],
      [-u1x, -u1y, -u1z],
      [uyx, uyy, uyz],
      [-uyx, -uyy, -uyz],
    ];
    for (let d = 0; d < dirs.length; d++) {
      const [lx, ly, lz] = dirs[d];
      const x = position.x + (rx + lx) * extent;
      const y = position.y + (ry + ly) * extent;
      const z = position.z + (rz + lz) * extent;
      if (![x, y, z].every(Number.isFinite)) continue;
      if (segmentClearsBag(position.x, position.y, position.z, x, y, z, bodies, body)) {
        out.x = x; out.y = y; out.z = z;
        return 'clear';
      }
    }
    return 'blocked';
  }
  return 'none';
}

function finiteTangentWaypoint(px, py, pz, body, keep, ux, uy, uz) {
  const rx = px - body.x, ry = py - body.y, rz = pz - body.z;
  const d = Math.hypot(rx, ry, rz);
  const R = keep + TANGENT_CLEAR;
  if (!(d > 1e-8)) return null;
  const radx = rx / d, rady = ry / d, radz = rz / d;
  if (d <= R) {
    // Smoothly ramp outward angle from ~10 deg near R to 45 deg near physical
    // hull so skimming the keep+TANGENT_CLEAR boundary never causes a 45-deg
    // stop-and-reverse snap while still strictly increasing obstacle clearance.
    const physical = (Number.isFinite(body.bodyRadius) ? body.bodyRadius : 0) + PHY.PLAYER_RADIUS;
    const span = Math.max(1, R - physical);
    const outFrac = Math.max(0.18, Math.min(1, (R - d) / span));
    let ox = radx * outFrac + ux;
    let oy = rady * outFrac + uy;
    let oz = radz * outFrac + uz;
    const ol = Math.hypot(ox, oy, oz) || 1;
    ox /= ol; oy /= ol; oz /= ol;
    const radialUnit = ox * radx + oy * rady + oz * radz;
    const needRadial = Math.max(0, R - d + PHY.PLAYER_RADIUS);
    const reach = Math.max(keep * 0.9, radialUnit > 1e-4 ? needRadial / radialUnit : keep);
    return { x: px + ox * reach, y: py + oy * reach, z: pz + oz * reach };
  }
  const sinA = R / d;
  const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
  const tx = -cosA * radx + sinA * ux;
  const ty = -cosA * rady + sinA * uy;
  const tz = -cosA * radz + sinA * uz;
  const reach = Math.max(d * cosA + keep * 0.65, keep * 0.9);
  return { x: px + tx * reach, y: py + ty * reach, z: pz + tz * reach };
}

function buildBlockerDetours(px, py, pz, body, keep) {
  const rx = px - body.x, ry = py - body.y, rz = pz - body.z;
  const d = Math.hypot(rx, ry, rz);
  if (!(d > 1e-8)) return [];
  const radx = rx / d, rady = ry / d, radz = rz / d;
  // Horizontal XZ perpendicular to radial (matches ap-path.js perpUnit).
  let hx = -radz, hy = 0, hz = radx;
  let hl = Math.hypot(hx, hy, hz);
  if (hl < 1e-6) { hx = 0; hy = radz; hz = -rady; hl = Math.hypot(hx, hy, hz) || 1; }
  hx /= hl; hy /= hl; hz /= hl;
  // World-up projected orthogonal to radial for clean +/-Y clearance.
  let vx = -rady * radx, vy = 1 - rady * rady, vz = -rady * radz;
  let vl = Math.hypot(vx, vy, vz);
  if (vl < 1e-6) { vx = 1 - radx * radx; vy = -radx * rady; vz = -radx * radz; vl = Math.hypot(vx, vy, vz) || 1; }
  vx /= vl; vy /= vl; vz /= vl;
  const out = [];
  const specs = [
    [hx, hy, hz, 1],
    [-hx, -hy, -hz, -1],
    [vx, vy, vz, 0],
    [-vx, -vy, -vz, 0],
  ];
  for (let i = 0; i < specs.length; i++) {
    const [ux, uy, uz, sign] = specs[i];
    const wp = finiteTangentWaypoint(px, py, pz, body, keep, ux, uy, uz);
    if (wp && [wp.x, wp.y, wp.z].every(Number.isFinite)) {
      out.push({ x: wp.x, y: wp.y, z: wp.z, sign, pref: false });
    }
  }
  return out;
}

function firstTrafficBlocker(px, py, pz, gx, gy, gz, trafficBodies) {
  let bestT = Infinity, best = null, bestKeep = 0;
  for (let i = 0; i < trafficBodies.count; i++) {
    const body = trafficBodies.items[i];
    if (!body) continue;
    const keep = keepRadius(body, PHY.PLAYER_RADIUS);
    if (!(keep > 0)) continue;
    if (Math.hypot(gx - body.x, gy - body.y, gz - body.z) < keep) continue;
    const hit = sphereChordHit(px, py, pz, gx, gy, gz, body.x, body.y, body.z, keep);
    if (!hit.hit) continue;
    const t = Number.isFinite(hit.t) ? hit.t : 0;
    if (t < bestT) { bestT = t; best = body; bestKeep = keep; }
  }
  return best ? { body: best, keep: bestKeep } : null;
}

// Multi-candidate 3D traffic detour for stage transit. Evaluates finite
// continuous tangents on +XZ, -XZ, +Y, and -Y (plus multi-obstacle planner
// detours) against both static keep-outs (station, sun, hub rings) and nearby
// traffic, scoring by path length + heading alignment so turning hulls commit
// smoothly without flipping sides.
export function pickStageTrafficDetour(position, target, forward, trafficBodies, staticBodies, classKey, speed, sideHint, out) {
  if (!finite3(position) || !finite3(target) || !finite3(forward)
    || !trafficBodies?.items || !staticBodies?.items || !out) {
    return { status: 'blocked', sign: 0 };
  }
  const baseArgs = {
    px: position.x, py: position.y, pz: position.z,
    gx: target.x, gy: target.y, gz: target.z,
    hx: forward.x, hy: forward.y, hz: forward.z,
    bodies: trafficBodies, shipR: PHY.PLAYER_RADIUS,
    classKey, speed, zone: 12, sideHint,
  };
  const transit = planApPath(baseArgs);
  if (!transit.ok) return { status: 'blocked', sign: 0 };
  if (transit.hold !== 'detour') return { status: 'none', sign: 0 };

  const candidates = [];
  const blocker = firstTrafficBlocker(
    position.x, position.y, position.z, target.x, target.y, target.z, trafficBodies,
  );
  if (blocker) {
    for (const c of buildBlockerDetours(position.x, position.y, position.z, blocker.body, blocker.keep)) {
      if (sideHint && c.sign === sideHint) c.pref = true;
      candidates.push(c);
    }
  }
  if ([transit.ax, transit.ay, transit.az].every(Number.isFinite)) {
    candidates.push({ x: transit.ax, y: transit.ay, z: transit.az, sign: transit.sign || 0, pref: !!sideHint && transit.sign === sideHint });
  }
  const altSign = -(transit.sign || 1);
  const alt = planApPath({ ...baseArgs, sideHint: altSign });
  if (alt.ok && alt.hold === 'detour' && [alt.ax, alt.ay, alt.az].every(Number.isFinite)) {
    candidates.push({ x: alt.ax, y: alt.ay, z: alt.az, sign: alt.sign || altSign, pref: false });
  }

  const fl = Math.hypot(forward.x, forward.y, forward.z) || 1;
  const fx = forward.x / fl, fy = forward.y / fl, fz = forward.z / fl;
  let chosen = null;
  let bestScore = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!segmentClearsBag(position.x, position.y, position.z, c.x, c.y, c.z, staticBodies)) continue;
    if (!segmentClearsBag(position.x, position.y, position.z, c.x, c.y, c.z, trafficBodies)) continue;
    const dx = c.x - position.x, dy = c.y - position.y, dz = c.z - position.z;
    const d1 = Math.hypot(dx, dy, dz);
    if (!(d1 > 1e-4)) continue;
    const d2 = Math.hypot(target.x - c.x, target.y - c.y, target.z - c.z);
    const align = Math.max(-1, Math.min(1, (dx * fx + dy * fy + dz * fz) / d1));
    // Path length plus turn cost: strongly favors candidates close to the
    // hull's current nose so it banks smoothly and stays committed on one side.
    let score = d1 + d2 + (1 - align) * 140;
    if (c.pref) score *= 0.95;
    if (score < bestScore) { bestScore = score; chosen = c; }
  }
  if (!chosen) return { status: 'blocked', sign: 0 };
  out.x = chosen.x; out.y = chosen.y; out.z = chosen.z;
  return { status: 'detour', sign: chosen.sign };
}

// Check whether continuing forward along the current nose vector while turning
// clears all protected keep-out spheres over the hull's stopping distance.
export function dockForwardClear(position, forward, speed, creep, acceleration, bodies) {
  if (!finite3(position) || !finite3(forward) || !bodies?.items
    || !Number.isFinite(speed) || speed < 0
    || !Number.isFinite(creep) || creep <= 0
    || !Number.isFinite(acceleration) || acceleration <= 0) return false;
  const fl = Math.hypot(forward.x, forward.y, forward.z);
  if (!(fl > 1e-6)) return false;
  const fx = forward.x / fl, fy = forward.y / fl, fz = forward.z / fl;
  const vEff = Math.max(speed, creep);
  const stopDist = (vEff * vEff) / (2 * Math.max(acceleration, 1));
  const reach = Math.max(45, stopDist + AP_KEEP_PAD + 16);
  const ex = position.x + fx * reach;
  const ey = position.y + fy * reach;
  const ez = position.z + fz * reach;
  // Add TANGENT_CLEAR + 1 so creeping while turning never dips into the
  // keep+TANGENT_CLEAR inside-tangent annulus and triggers an outward snap.
  return segmentClearsBag(position.x, position.y, position.z, ex, ey, ez, bodies, null, TANGENT_CLEAR + 1);
}

function minEvadeClearance(position, velocity, ux, uy, uz, creep, acceleration, damping, bodies, threat) {
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const stopTime = Math.max(0.4, Math.min(2.0, speed / Math.max(acceleration, 1)));
  const steps = 16;
  const dt = stopTime / steps;
  const drag = Math.exp(-Math.max(0, damping) * dt);
  let x = position.x, y = position.y, z = position.z;
  let vx = velocity.x, vy = velocity.y, vz = velocity.z;
  const tvx = ux * creep, tvy = uy * creep, tvz = uz * creep;
  let minThreatClear = Infinity;
  for (let step = 1; step <= steps; step++) {
    let dx = tvx - vx, dy = tvy - vy, dz = tvz - vz;
    const len = Math.hypot(dx, dy, dz), maxStep = acceleration * dt;
    if (len > maxStep) { const k = maxStep / len; dx *= k; dy *= k; dz *= k; }
    vx = (vx + dx) * drag; vy = (vy + dy) * drag; vz = (vz + dz) * drag;
    const nx = x + vx * dt, ny = y + vy * dt, nz = z + vz * dt;
    const t0 = (step - 1) * dt, t1 = step * dt;
    for (let i = 0; i < bodies.count; i++) {
      const b = bodies.items[i];
      if (!b || b.kind === 'player') continue;
      const moving = b.kind === 'cruise-obstacle';
      const bx = moving ? b.baseX : b.x;
      const by = moving ? b.baseY : b.y;
      const bz = moving ? b.baseZ : b.z;
      const bvx = moving ? b.motionVx : 0;
      const bvy = moving ? b.motionVy : 0;
      const bvz = moving ? b.motionVz : 0;
      const rad = moving
        ? b.bodyRadius + PHY.PLAYER_RADIUS + 2
        : (keepRadius(b, PHY.PLAYER_RADIUS) || b.r + PHY.PLAYER_RADIUS + AP_KEEP_PAD);
      if (!(rad > 0)) continue;
      const sx0 = x - bvx * t0 - bx;
      const sy0 = y - bvy * t0 - by;
      const sz0 = z - bvz * t0 - bz;
      const dxs = (nx - bvx * t1 - bx) - sx0;
      const dys = (ny - bvy * t1 - by) - sy0;
      const dzs = (nz - bvz * t1 - bz) - sz0;
      const seg2 = dxs * dxs + dys * dys + dzs * dzs;
      const u = seg2 > 1e-10 ? Math.max(0, Math.min(1, -(sx0 * dxs + sy0 * dys + sz0 * dzs) / seg2)) : 0;
      const dist = Math.hypot(sx0 + dxs * u, sy0 + dys * u, sz0 + dzs * u);
      if (b === threat || (threat === null && moving)) {
        const clr = dist - (b.bodyRadius + PHY.PLAYER_RADIUS);
        if (clr < minThreatClear) minThreatClear = clr;
      } else if (dist < rad) {
        return -Infinity;
      }
    }
    x = nx; y = ny; z = nz;
  }
  return minThreatClear;
}

// Compute a lateral braking-evasion aim point that strictly maximizes swept
// separation from the most imminent cruise-braking threat (e.g., a fast
// oncoming ship materializing on a solar-detour line) while steering behind
// crossing ships rather than across their bows.
export function dockCruiseEvadeAim(position, velocity, acceleration, damping, creep, bodies, out) {
  if (!finite3(position) || !finite3(velocity) || !bodies?.items || !out
    || !(acceleration > 0) || !(creep > 0) || !Number.isFinite(damping) || damping < 0) return false;
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  if (speed < 1) return false;
  const stopTime = speed / acceleration;
  let bestT = Infinity;
  let threat = null;
  for (let i = 0; i < bodies.count; i++) {
    const body = bodies.items[i];
    if (!body || body.kind !== 'cruise-obstacle') continue;
    const dx = body.baseX - position.x, dy = body.baseY - position.y, dz = body.baseZ - position.z;
    if (dx * (velocity.x - body.vx) + dy * (velocity.y - body.vy)
      + dz * (velocity.z - body.vz) <= 0) continue;
    let x = position.x, y = position.y, z = position.z;
    for (let step = 1; step <= 4; step++) {
      const t = stopTime * step / 4;
      const travel = t - t * t / (2 * stopTime);
      const nx = position.x + velocity.x * travel - body.vx * t;
      const ny = position.y + velocity.y * travel - body.vy * t;
      const nz = position.z + velocity.z * travel - body.vz * t;
      const hit = sphereChordHit(x, y, z, nx, ny, nz,
        body.baseX, body.baseY, body.baseZ, body.bodyRadius + PHY.PLAYER_RADIUS + AP_KEEP_PAD);
      if (hit.hit) {
        if (t < bestT) { bestT = t; threat = body; }
        break;
      }
      x = nx; y = ny; z = nz;
    }
  }
  if (!threat) return false;
  const rvx = velocity.x - threat.vx;
  const rvy = velocity.y - threat.vy;
  const rvz = velocity.z - threat.vz;
  const rvLen = Math.hypot(rvx, rvy, rvz);
  if (!(rvLen > 1e-4)) return false;
  const ax = rvx / rvLen, ay = rvy / rvLen, az = rvz / rvLen;
  const ox = position.x - threat.baseX;
  const oy = position.y - threat.baseY;
  const oz = position.z - threat.baseZ;
  const along = ox * ax + oy * ay + oz * az;
  let lx = ox - along * ax, ly = oy - along * ay, lz = oz - along * az;
  const ll = Math.hypot(lx, ly, lz);
  const dirs = [];
  if (ll > 1e-3) {
    lx /= ll; ly /= ll; lz /= ll;
    dirs.push([lx, ly, lz], [-lx, -ly, -lz]);
  }
  // Also consider steering behind the threat's velocity vector (stern pass).
  const tvLen = Math.hypot(threat.motionVx, threat.motionVy, threat.motionVz);
  if (tvLen > 1) {
    dirs.push([-threat.motionVx / tvLen, -threat.motionVy / tvLen, -threat.motionVz / tvLen]);
  }
  let hx = -az, hy = 0, hz = ax;
  let hl = Math.hypot(hx, hy, hz);
  if (hl < 1e-6) { hx = 0; hy = az; hz = -ay; hl = Math.hypot(hx, hy, hz) || 1; }
  hx /= hl; hy /= hl; hz /= hl;
  let uyx = -ay * ax, uyy = 1 - ay * ay, uyz = -ay * az;
  let uyl = Math.hypot(uyx, uyy, uyz);
  if (uyl < 1e-6) { uyx = 1 - ax * ax; uyy = -ax * ay; uyz = -ax * az; uyl = Math.hypot(uyx, uyy, uyz) || 1; }
  uyx /= uyl; uyy /= uyl; uyz /= uyl;
  dirs.push([hx, hy, hz], [-hx, -hy, -hz], [uyx, uyy, uyz], [-uyx, -uyy, -uyz]);

  const reach = Math.max(60, threat.bodyRadius + PHY.PLAYER_RADIUS + AP_KEEP_PAD + 30);
  const idleClr = minEvadeClearance(position, velocity, 0, 0, 0, 0, acceleration, damping, bodies, threat);
  // Only override ordinary idle braking when pure braking cannot preserve safe
  // hull clearance (e.g., high-speed oncoming traffic popping in inside stopping range).
  if (idleClr >= 4) return false;
  let bestClr = idleClr + 0.25;
  let bestDir = null;
  for (let i = 0; i < dirs.length; i++) {
    const [ux, uy, uz] = dirs[i];
    const ex = position.x + ux * reach;
    const ey = position.y + uy * reach;
    const ez = position.z + uz * reach;
    if (![ex, ey, ez].every(Number.isFinite)) continue;
    if (!segmentClearsBag(position.x, position.y, position.z, ex, ey, ez, bodies, threat)) continue;
    const clr = minEvadeClearance(position, velocity, ux, uy, uz, creep, acceleration, damping, bodies, threat);
    if (clr > bestClr) {
      bestClr = clr;
      bestDir = dirs[i];
    }
  }
  if (!bestDir) return false;
  out.x = position.x + bestDir[0] * reach;
  out.y = position.y + bestDir[1] * reach;
  out.z = position.z + bestDir[2] * reach;
  return true;
}

// Verify that creeping along the hull's current nose vector during a cruise
// brake strictly improves swept threat clearance over pure idle braking and
// remains free of collisions with every body in the planning bag.
export function dockCruiseEvadeSafe(position, velocity, forward, creep, acceleration, damping, bodies) {
  if (!finite3(position) || !finite3(velocity) || !finite3(forward) || !bodies?.items
    || !(creep > 0) || !(acceleration > 0) || !Number.isFinite(damping) || damping < 0) return false;
  const fl = Math.hypot(forward.x, forward.y, forward.z);
  if (!(fl > 1e-6)) return false;
  const fx = forward.x / fl, fy = forward.y / fl, fz = forward.z / fl;
  // Require strictly positive clearance against EVERY body including the threat,
  // and only thrust if it actually beats pure idle braking (or avoids an idle hit).
  const idleClr = minEvadeClearance(position, velocity, 0, 0, 0, 0, acceleration, damping, bodies, null);
  if (idleClr >= 4) return false;
  const evadeClr = minEvadeClearance(position, velocity, fx, fy, fz, creep, acceleration, damping, bodies, null);
  if (!Number.isFinite(evadeClr)) return false;
  return evadeClr > idleClr + 0.25;
}
