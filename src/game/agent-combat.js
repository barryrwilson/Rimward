/**
 * Issue #61: short-lived tactical memory, owned and applied by controls.js.
 * Reads the selected hull's HUD sample and visible body geometry only. Never
 * writes input, transforms, velocity, weapons or another helm's channel.
 * #62 may replace a command inside this owner; it cannot renew authorization.
 */
import { createDefense, defenseView, defenseSense, defenseMove, defenseObstruction, isEngineDisabled } from './agent-defense.js';
import { WEAPONS, HEAT, POWER, U } from './state.js';
import { selectedWeaponKey } from './weapon-fit.js';
import { canFirePsionic } from './psionic.js';
import { localDir } from './agent-schema.js';
import { collectBodies } from './collision.js';
import { PHY } from './physics.js';
import { effectiveTurnRadius } from './ap-path.js';
import { hoverTurnRateFor } from './flight-feel.js';
import { isKillContractQuarry } from './prize.js';
import { getModule } from './modules.js';
import { resolveMountedFit, mountedRowForFit, effectiveTargetRange } from './ship-fit.js';

const bodies = { count: 0, items: [] };
/**
 * Issue #357: bounded escalation for a persistent fireBlocked 'alignment'.
 * ALIGN_CLOSE_DWELL starts spending thrust to close a mutual standoff;
 * ALIGN_FIRE_DWELL relaxes the strict cone to the documented contract
 * (AgentCombatIntentDesign.md: the target is not astern). Seconds of
 * continuous block, session-only.
 */
const ALIGN_CLOSE_DWELL = 2;
const ALIGN_FIRE_DWELL = 8;
const clamp = (n, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, n));
const attack = intent => intent === 'engage' || intent === 'disable';
const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function combatWeapon(ctx) {
  const row = mountedRowForFit(ctx);
  if (row && row.fit && typeof row.fit === 'object') {
    const g = ctx.input?.weaponGroup | 0;
    const fit = resolveMountedFit(ctx);
    const slots = (g >= 1 && g <= 5) ? fit?.fireGroups?.[g] : null;
    if (Array.isArray(slots) && slots.length > 0) {
      for (let i = 0; i < slots.length; i++) {
        const mod = getModule(slots[i].modId);
        if (!mod) continue;
        if (mod.family === 'mining' || mod.family === 'tractor' || mod.family === 'mine') continue;
        if (mod.ammoMax > 0) {
          const entry = row.fit[slots[i].slotId];
          if (!(Number.isInteger(entry?.ammo) && entry.ammo > 0)) continue;
        }
        return mod;
      }
      return null;
    }
    if (g === 5) return canFirePsionic(ctx) ? (WEAPONS.psionic || null) : null;
    return null;
  }
  const key = selectedWeaponKey(ctx);
  if (!key || key === 'mining' || (key === 'psionic' && !canFirePsionic(ctx))) return null;
  if (key === 'missile' && !(ctx.world.missileAmmo > 0)) return null;
  return WEAPONS[key] || null;
}

/** Only a fresh, identity-bound HUD digest can authorize a firing correction. */
export function combatSample(ctx, target) {
  const a = ctx.targets?.aim;
  const age = ctx.world.time - a?.t;
  const maxR = effectiveTargetRange(ctx);
  if (!a || a.targetId !== target.id || a.system !== ctx.world.currentSystem
      || a.weaponGroup !== ctx.input.weaponGroup
      || !(age >= 0 && age <= 0.25) || !vector(a.bearing)
      || !(a.dist > 0 && a.dist <= maxR)
      || !Number.isFinite(a.closing) || !Number.isFinite(a.speed)) return null;
  return a;
}

/**
 * Issue #299: the aim digest an active attack PURSUIT steers by after the
 * locked hull crosses the targeting ceiling. The HUD publishes the digest for
 * the current lock at any range (hud.js is the sole writer), so pursuit reads
 * the same public shape with only the range clause lifted. Steering only —
 * fire still requires a fresh in-range combatSample, and the digest's loss
 * (stale, re-locked, other weapon group) still ends the lease target-lost.
 */
export function pursuitDigest(ctx, target) {
  const a = ctx.targets?.aim;
  const age = ctx.world.time - a?.t;
  if (!a || a.targetId !== target.id || a.system !== ctx.world.currentSystem
      || a.weaponGroup !== ctx.input.weaponGroup
      || !(age >= 0 && age <= 0.25) || !vector(a.bearing)
      || !(a.dist > 0)
      || !Number.isFinite(a.closing) || !Number.isFinite(a.speed)) return null;
  return a;
}

export function createCombat(ctx, target, intent, stance = 'evade', burner = false) {
  return {
    defense: createDefense(ctx, stance), target, record: target.record, system: ctx.world.currentSystem,
    targetId: target.id, intent, weaponGroup: ctx.input.weaponGroup,
    weapon: combatWeapon(ctx), phase: attack(intent) ? 'intercept' : intent,
    phaseAt: ctx.world.time, repositionAfter: 0, clearSince: null, side: 1,
    sampleAt: null, yaw: 0, pitch: 0, yawRate: 0, pitchRate: 0, motion: null,
    // Issue #357: seconds the strict fire cone has been continuously
    // alignment-blocked this lease. Session-only combat-record state, the
    // same class as clearSince — never persisted.
    alignSince: null,
    fireBlocked: 'alignment', movementBlocked: '', completedAt: null,
    // Issue #120: an explicit withdrawal burner permission. `requested` is
    // sticky for the session so a renewal can tell an owned burn from a
    // human one; `held`/`blocked` describe the current frame.
    burnerAllowed: burner === true,
    burn: { requested: false, held: false, blocked: burner === true ? '' : 'not-allowed', at: null },
  };
}

export function combatView(c) {
  return {
    targetId: c.targetId, intent: c.intent, phase: c.phase, defense: defenseView(c.defense),
    weaponGroup: c.weaponGroup, fireBlocked: c.fireBlocked,
    movementBlocked: c.movementBlocked, completedAt: c.completedAt,
    burner: { allowed: c.burnerAllowed === true, held: c.burn?.held === true, blocked: c.burn?.blocked || '' },
  };
}

/** Public reasons an allowed withdrawal burn is not held this frame. */
export const WITHDRAWAL_BURN_BLOCKS = Object.freeze(['', 'not-allowed', 'engine', 'obstructed',
  'drift', 'power', 'cooldown', 'alignment', 'separating', 'authorization']);

/**
 * Issue #120: hold the ordinary afterburner during an explicitly permitted
 * `retreat` / `break-off`, the way a human pilot holds Space once the nose is
 * off the pursuer. Uses only the HUD sample, the public burner/power gauges
 * and the same visible-body lookahead as steering. Never starts a burn into
 * an obstruction, at rest, while drifting, on cooldown, low power, before the
 * turn away is complete, when the pursuer is already falling behind, or in
 * the last second of authorization. An owned burn already running keeps its
 * hold until ship.js ends it or a physical block appears; ship.js applies the
 * normal burn time, power drain and cooldown either way.
 */
function withdrawalBurn(ctx, lease, c, a, block) {
  const b = c.burn, now = ctx.world.time, ship = ctx.ship, cfg = ctx.config?.ship;
  b.held = false;
  if (!c.burnerAllowed) { b.blocked = 'not-allowed'; return; }
  const owned = ship.burnerActive && (b.requested || c.defense.burnerRequested);
  const remaining = Math.min(lease.expiresAt - now,
    Number.isFinite(lease.wallExpiresAt) ? lease.wallExpiresAt - performance.now() / 1000 : Infinity);
  const boost = Math.max(ctx.ship.speed, (cfg?.maxSpeed || 0) * (cfg?.afterburner?.multiplier || 2) * (ctx.bio?.speedFactor || 1));
  b.blocked = isEngineDisabled(ctx.player) ? 'engine'
    : block || c.movementBlocked ? 'obstructed'
    : ship.driftActive || lease.drift ? 'drift'
    : owned ? ''
    : ship.burnerActive || !(now >= ship.burnerReadyAt) ? 'cooldown'
    : !(ctx.player.power >= POWER.afterburnerMin) ? 'power'
    : !(a.bearing[2] > 0.7) ? 'alignment'
    : a.closing > 20 ? 'separating'
    : !(remaining > 1) ? 'authorization'
    : obstacle(ctx, boost) ? 'obstructed' : '';
  if (b.blocked) return;
  if (!ship.burnerActive) { lease.burnerEdge = true; b.at = now; }
  lease.burner = true; b.requested = true; b.held = true;
}

/** A bounded look ahead in current ship-local coordinates. No AI reads. */
function obstacle(ctx, speed) {
  collectBodies({ station: ctx.station, config: ctx.config, systems: ctx.systems,
    world: ctx.world, asteroids: ctx.asteroids }, bodies);
  const p = ctx.ship.object.position, q = ctx.ship.object.quaternion;
  const look = Math.max(60, speed * 2);
  let nearest = null;
  for (let i = 0; i < bodies.count; i++) {
    const b = bodies.items[i];
    // Hull avoidance below handles the explicitly selected opponent. Other
    // ships aren't sensed through an unbounded private traffic enumeration.
    if (b.kind === 'ship' || b.kind === 'player') continue;
    const dx = b.x - p.x, dy = b.y - p.y, dz = b.z - p.z;
    const dist = Math.hypot(dx, dy, dz);
    if (!(dist <= U.TARGET_RANGE)) continue;
    const r = (b.kind === 'station' ? Math.hypot(b.r, Math.max(Math.abs(b.y0), Math.abs(b.y1)))
      : b.kind === 'gate' ? b.r + b.y0 : b.r) + PHY.PLAYER_RADIUS + 12;
    const v = localDir(q, dx, dy, dz);
    if (!v) continue;
    const along = -v[2] * dist, lateral = Math.hypot(v[0], v[1]) * dist;
    if ((along > 0 && along < look + r && lateral < r)
        && (!nearest || dist - r < nearest.clearance)) {
      nearest = { x: v[0], y: v[1], clearance: dist - r };
    }
  }
  // The sun is a public scene body, but collectBodies intentionally omits it.
  const sun = ctx.config?.world?.sunPosition;
  const radius = ctx.systems?.[ctx.world.currentSystem]?.sunRadius || ctx.config?.world?.sunRadius;
  if (sun && radius > 0) {
    const dx = sun.x - p.x, dy = sun.y - p.y, dz = sun.z - p.z;
    const dist = Math.hypot(dx, dy, dz), r = radius * PHY.SUN_HEAT_MULT + 20;
    const v = localDir(q, dx, dy, dz);
    if (v && (-v[2] * dist > 0 && -v[2] * dist < look + r && Math.hypot(v[0], v[1]) * dist < r)
        && (!nearest || dist - r < nearest.clearance)) nearest = { x: v[0], y: v[1], clearance: dist - r };
  }
  return nearest;
}

/** Returns a terminal reason, or updates the ordinary normalized command. */
export function combatTick(ctx, lease) {
  const c = lease.combat, target = c.target, now = ctx.world.time;
  lease.fire = false;
  lease.drift = lease.burner = lease.burnerEdge = false;
  lease.roll = lease.strafeX = lease.strafeY = 0;
  c.fireBlocked = '';
  c.movementBlocked = '';
  if (c.system !== ctx.world.currentSystem) return 'jump';
  if (target.state?.destroyed) return 'target-destroyed';
  if (!ctx.ships.includes(target) || target.record !== c.record || target.id !== c.targetId) return 'target-lost';
  // Issue #325: the bound quarry of an accepted war contract must die (the
  // strike pays on a witnessed kill; a patrol's yield has no capture path), so
  // an ENGAGE lease keeps firing until target-destroyed. Issue #357: the same
  // bind is true of an accepted hunt (the pay reads the witnessed kill) and
  // bounty (the settlement binds the living bearer of the row's name), whose
  // quarry may never transition to disabled/surrendered at all. A disable
  // intent keeps its state endings, and every non-quarry hull is unchanged.
  const finishKill = c.intent === 'engage' && isKillContractQuarry(ctx, target.record);
  if (attack(c.intent) && target.state?.surrendered && !finishKill) return 'target-surrendered';
  if (attack(c.intent) && target.state?.disabled && !finishKill) return 'target-disabled';
  if (ctx.input.weaponGroup !== c.weaponGroup) return 'weapon-changed';
  if (ctx.flags.matchSpeed) return 'match-speed';
  if (!target.object?.position) return 'target-lost';
  const dist = ctx.ship.object.position.distanceTo(target.object.position);
  if (!Number.isFinite(dist)) return 'target-lost';
  // Issue #299: an attack lease does not die the moment its quarry crosses the
  // targeting ceiling. The HUD keeps publishing the locked hull's aim digest
  // at any range, so the lease PURSUES on that public read — full chase,
  // no fire — and re-arms the moment the hull is inside the envelope again.
  // Withdrawal intents keep the old ending (their target leaving sensor range
  // is the completion), and every acquisition/loss semantic is unchanged.
  const maxR = effectiveTargetRange(ctx);
  const pursuing = dist > maxR && attack(c.intent) && !c.defense.withdrawal;
  if (!(dist <= maxR)) {
    if (c.intent === 'retreat') return 'retreated';
    if ((c.intent === 'break-off' || c.defense.withdrawal) && c.clearSince !== null && now - c.clearSince >= 2) return 'disengaged';
    if (!pursuing) return 'target-lost';
  }
  if (ctx.targets.current !== target) return ctx.targets.current ? 'target-changed' : 'target-lost';
  // Freshness is still identity-bound and bounded: the sample for fire and the
  // digest for pursuit share every clause except the range gate. A stale,
  // re-locked or weapon-mismatched digest ends the lease exactly as before.
  const a = combatSample(ctx, target) ?? (pursuing || c.phase === 'pursuit' ? pursuitDigest(ctx, target) : null);
  if (!a) return 'target-lost';
  defenseSense(ctx, c, a);
  const attacking = attack(c.intent) && !c.defense.withdrawal;
  const w = c.weapon;
  const reach = w?.range || WEAPONS.cannon.range;
  const b = vector(a.leadBearing) ? a.leadBearing : a.bearing;
  const across = Math.hypot(b[0], b[1]);
  const angle = Math.atan2(across, -b[2]);
  // Shortest rotation from the nose, without the yaw discontinuity when a
  // crossing contact passes overhead. Ship.js still applies normal axes.
  let yaw = across > 0.02 ? b[0] / across * angle : (b[2] > 0 ? c.side * angle : 0);
  let pitch = across > 0.02 ? b[1] / across * angle : 0;
  // Stable side when a contact is directly aft; signed zero must not flip it.
  if (b[2] > 0 && Math.abs(b[0]) < 0.02) yaw = c.side * Math.abs(yaw);
  else if (Math.abs(yaw) > 0.2) c.side = Math.sign(yaw);
  if (c.sampleAt !== null && a.t > c.sampleAt) {
    const dt = a.t - c.sampleAt;
    const deltaYaw = Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw));
    c.yawRate += (deltaYaw / dt - c.yawRate) * Math.min(1, dt * 8);
    c.pitchRate += ((pitch - c.pitch) / dt - c.pitchRate) * Math.min(1, dt * 8);
  }
  c.sampleAt = a.t; c.yaw = yaw; c.pitch = pitch;
  const aimError = Math.hypot(yaw, pitch);
  const speed = ctx.ship.speed;
  const turnRadius = effectiveTurnRadius(ctx.player.classKey, speed);
  // The visible mesh proxy includes a disguised hull's cover geometry. Never
  // use a concealed record/class or the combat system's private proxy cache.
  const proxy = target.object.userData?.proxy;
  const scale = target.object.scale;
  const meshRadius = proxy ? Math.hypot(proxy.rx, proxy.ry, proxy.halfLen)
    * Math.max(scale?.x || 1, scale?.y || 1, scale?.z || 1) : 0;
  const hullRadius = Number.isFinite(meshRadius) && meshRadius > 0 ? meshRadius : target.state.radius || 4;
  const hullClearance = hullRadius + PHY.PLAYER_RADIUS + 20;
  const minimum = Math.max(45, hullClearance,
    Math.min(reach * 0.35, turnRadius * 0.8));
  // HUD closing is d(range)/dt: NEGATIVE while approaching.
  // A nearby pursuer behind the ship is not a frontal collision. Reversing
  // every turn toward that pursuer traps us in an endless no-fire orbit.
  const lateral = Math.hypot(a.bearing[0], a.bearing[1]) * a.dist;
  const ahead = a.bearing[2] < -0.5;
  const closing = Math.max(0, -a.closing);
  // The return-to-aim cooldown cannot defer an imminent frontal collision.
  // Budget an ordinary 45-degree turn (with lateral thrust), rather than a
  // fixed 0.3 s that cannot move a slow ship's nose before a second crossing.
  const turnRate = hoverTurnRateFor(ctx.player.classKey, speed) * (ctx.bio?.turnFactor || 1);
  const responseTime = clamp((Math.PI / 4) / turnRate, 0.3, 2.5);
  // Relative WORLD motion keeps our own yaw out of the collision estimate.
  // Only the selected visible hull is sampled, at fresh increasing HUD times.
  const p = target.object.position, own = ctx.ship.object.position;
  const relative = [p.x - own.x, p.y - own.y, p.z - own.z];
  if (!c.motion || a.t > c.motion.t) {
    const dt = a.t - c.motion?.t;
    const velocity = dt > 0 && dt <= 0.25
      ? relative.map((n, i) => (n - c.motion.relative[i]) / dt) : null;
    const speedBound = a.speed + speed;
    // A discontinuity inconsistent with observed speeds is not usable motion.
    const plausible = velocity?.every(Number.isFinite)
      && Math.hypot(...velocity) <= Math.max(speedBound, c.motion?.speedBound || 0) * 1.25 + 1;
    c.motion = { t: a.t, relative, speedBound, velocity: plausible ? velocity : null };
  }
  const velocity = c.motion.t === a.t && now - c.motion.t <= 0.25 ? c.motion.velocity : null;
  const crosses = (radius, horizon) => {
    const squaredSpeed = velocity?.reduce((sum, n) => sum + n * n, 0);
    // Initial, stale or invalid motion retains the conservative old corridor.
    if (!(squaredSpeed > 1e-8) || !Number.isFinite(squaredSpeed)) return lateral < radius && a.dist < radius + closing * horizon;
    const dot = relative.reduce((sum, n, i) => sum + n * velocity[i], 0);
    const t = clamp(-dot / squaredSpeed, 0, horizon);
    return Math.hypot(...relative.map((n, i) => n + velocity[i] * t)) < radius;
  };
  const hardPass = dist < hullClearance || (ahead && crosses(hullClearance, responseTime));
  const closePass = ahead && crosses(minimum, 1.2);
  const phase = name => { if (c.phase !== name) { c.phase = name; c.phaseAt = now; } };
  if (pursuing) {
    // Issue #299: outside the ceiling the lease is one maneuver — chase the
    // published bearing. No pass transitions, no reposition cooldown bookkeeping;
    // re-entry (below) restarts the ordinary intercept machinery.
    phase('pursuit');
  } else if (attacking) {
    if (c.phase === 'pursuit') { phase('intercept'); c.repositionAfter = 0; }
    if (c.phase !== 'reposition' && (hardPass || (now >= c.repositionAfter && closePass))) phase('reposition');
    else if (c.phase === 'reposition') {
      // Equal/faster pursuit may never permit the preferred separation.
      // Finish the egress, then allow a full ordinary turn back to the nose.
      if (!hardPass && (now - c.phaseAt >= 3 || (now - c.phaseAt >= 2 && a.dist > minimum * 1.6 && a.closing > -5))) {
        phase('intercept'); c.repositionAfter = now + 6;
      }
    } else if (a.dist < reach * 0.9 && aimError < 0.5) phase('pass');
    else phase('intercept');
  }
  // Convert desired angular correction into ordinary normalized steering.
  // Otherwise creep speed multiplies this response down again in ship.js,
  // leaving a crossing lead just outside the firing cone. The clamp retains
  // the hull's physical turn limit; no extra closing speed is required.
  lease.steerX = clamp((yaw * 2.7 + c.yawRate * 0.45) / turnRate);
  lease.steerY = clamp((pitch * 2.7 + c.pitchRate * 0.45) / turnRate);
  // Flight speed has a normal creep floor. Never ask for a stop just because
  // the outer planner hasn't refreshed, or because the target crossed aft.
  lease.throttle = clamp((a.dist - reach * 0.35) / reach - Math.max(0, -a.closing) / 350, 0.12, 0.9);
  // Normalized steering still cannot exceed the physical turn rate at creep.
  // Build ordinary turning speed while closing the lead error; imminent
  // collision, egress and obstruction handling retain their lower setpoints.
  if (attacking && !hardPass && aimError > 0.12) lease.throttle = Math.max(lease.throttle, 0.5);
  // Issue #487: actively pursue a receding target ahead (e.g. a fleeing hunt
  // quarry, HUD closing > 0) instead of dropping to the 0.12 creep floor until
  // 90% weapon reach.
  if (attacking && !hardPass && aimError < 0.55 && a.closing > 5 && a.dist > minimum * 1.5) {
    lease.throttle = Math.max(lease.throttle, clamp(0.35 + a.closing / 120, 0.35, 0.9));
  }
  // Close inside the firing envelope (and whenever pursuing past the targeting
  // ceiling, #299/#500) instead of matching a receding target at mid-throttle.
  // This remains the existing ordinary throttle cap.
  if (attacking && !hardPass && (a.dist > reach * 0.9 || c.phase === 'pursuit')) lease.throttle = 0.9;
  // Issue #357: an alignment-blocked standoff never closes on its own — the
  // ordinary law clamps to its creep floor near reach * 0.35, and a quarry
  // holding its own standoff parks exactly there while the speed-gated turn
  // rate cannot track its weave. After a bounded dwell of continuous
  // alignment blocking, spend the thrust that raises the turn rate and
  // closes inside the envelope instead of orbiting at the floor.
  if (attacking && !hardPass && c.alignSince !== null
      && now - c.alignSince >= ALIGN_CLOSE_DWELL && now - c.alignSince < ALIGN_FIRE_DWELL
      && a.dist > minimum * 1.5) {
    lease.throttle = 0.9;
  }
  if (attacking && aimError > 0.5) {
    // The ordinary turn law slows at creep speed. Keep enough thrust for a
    // turn back, with lateral clearance while the pursuer crosses the side.
    lease.throttle = Math.max(lease.throttle, 0.18);
    if (a.dist < minimum * 2.5) lease.strafeX = (a.bearing[0] > 0 ? -1 : 1) * 0.8;
  }
  if (c.defense.withdrawal) phase(c.intent === 'retreat' ? 'retreat' : 'break-off');
  if (c.phase === 'reposition' || (!attacking && c.phase !== 'pursuit')) {
    const away = a.bearing;
    const awayYaw = Math.atan2(-away[0], away[2]);
    lease.steerX = clamp((Math.abs(away[0]) < 0.02 && away[2] < 0 ? c.side * Math.PI : awayYaw) * 2);
    lease.steerY = clamp(Math.atan2(-away[1], Math.hypot(away[0], away[2])) * 2);
    lease.strafeX = (Math.abs(away[0]) > 0.1 ? -Math.sign(away[0]) : c.side) * 0.8;
    // Brake the forward approach while the nose is still on the opponent.
    // Lateral thrust keeps the normal turn law moving; accelerate away only
    // as the nose clears the target, without a burner or physics override.
    lease.throttle = 0.18 + 0.72 * clamp((away[2] + 0.3) / 0.6, 0, 1);
    c.fireBlocked = c.phase;
  }
  let block = obstacle(ctx, speed);
  const defensive = c.defense.stance !== 'off' && (c.defense.phase === 'evading' || c.defense.withdrawal);
  if (defensive && (hardPass || (c.phase === 'reposition' && a.bearing[2] < -0.3)) && !block) block = { x: a.bearing[0], y: a.bearing[1], clearance: dist-hullClearance };
  if (defenseObstruction(ctx, c)) block = { x: 0, y: 0, clearance: 0, stop: true };
  defenseMove(ctx, lease, a, block);
  if (block) {
    c.movementBlocked = 'obstructed'; c.fireBlocked = 'obstructed';
    lease.steerX = block.x >= 0 ? -1 : 1;
    lease.steerY = block.y >= 0 ? -0.5 : 0.5;
    lease.strafeX = lease.steerX;
    lease.throttle = block.clearance < speed * 0.7 + 8 ? 0 : 0.12;
    if (block.stop) lease.steerX = lease.steerY = lease.strafeX = lease.strafeY = 0;
  }
  // Attack intents carry no permission, so the view reads 'not-allowed'.
  withdrawalBurn(ctx, lease, c, a, block);
  if (!attacking) {
    // Remain inside the public envelope long enough to measure separation.
    // Completion means this maneuver finished, never a global safety claim.
    // Issue #502: movementBlocked 'engine' reports engine-out limp thrust; do
    // not let it veto actual observed separation when no obstacle blocks clear
    // egress (obstruction and full-stop still veto clear).
    const clear = !block && (!c.movementBlocked || c.movementBlocked === 'engine')
      && a.dist > Math.min(U.TARGET_RANGE * 0.65, Math.max(300, reach * 0.8)) && a.closing > 1;
    c.clearSince = clear ? (c.clearSince ?? now) : null;
    if (c.clearSince !== null && now - c.clearSince >= (c.intent === 'retreat' ? 5 : 2)) {
      return c.intent === 'retreat' ? 'retreated' : 'disengaged';
    }
  } else if (!c.fireBlocked) {
    const currentWeapon = combatWeapon(ctx);
    // Existing muzzle convergence is restricted to the direct forward cone;
    // require both a plausible lead correction and that ordinary cone.
    // Issue #357: the strict cone cannot be held against a weaving quarry
    // that keeps its own standoff, and nothing bounded it before — an engage
    // lease read fireBlocked 'alignment' for 92 straight minutes in the #331
    // playtest. After ALIGN_FIRE_DWELL of continuous blocking, fall back to
    // the documented contract (AgentCombatIntentDesign.md: the target is not
    // astern) — here the stricter HUD bearing local z <= -0.7 with the lead
    // forward of the nose — and drop only the 0.20 rad lead-precision term.
    // Any hit kills a hull-1 quarry; the convergence inside CONVERGE_DOT
    // still steers the bolt.
    const dwell = c.alignSince === null ? 0 : now - c.alignSince;
    const alignBlock = dwell >= ALIGN_FIRE_DWELL
      ? a.bearing[2] > -0.7 || b[2] >= 0
      : a.bearing[2] > -0.97 || b[2] >= 0 || Math.hypot(yaw, pitch) > 0.20;
    c.fireBlocked = !currentWeapon || currentWeapon !== w ? 'weapon'
      : a.dist > w.range * 0.95 ? 'range'
      : ctx.player.overheated || ctx.player.heat + w.heatPerShot > HEAT.max - 8 ? 'heat'
      : alignBlock ? 'alignment' : '';
    if (c.fireBlocked === 'alignment') c.alignSince ??= now;
    else if (c.fireBlocked === 'range' || c.fireBlocked === 'weapon') c.alignSince = null;
    lease.fire = c.fireBlocked === '';
  } else if (c.fireBlocked !== 'reposition' && c.fireBlocked !== 'defense'
      && !(c.fireBlocked === 'obstructed' && defensive)) {
    // Blocked by a non-defensive world obstruction or non-attack phase — the
    // alignment dwell restarts when fire is considered again. Transient
    // reposition/defense maneuvers (including defensive hull clearance during
    // an evade episode, issue #392) preserve accumulated dwell so periodic
    // passes cannot prevent ALIGN_FIRE_DWELL.
    c.alignSince = null;
  }
  return '';
}
