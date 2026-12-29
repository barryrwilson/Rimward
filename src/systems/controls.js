import { SYSTEMS, U } from '../game/state.js';
import { pickReticleLock } from '../game/reticle-aim.js';
import { tryEngageAutomine, disengageAutomine, amLine } from '../game/automine.js';
import { dropPartIfNotShip, toggleEnginePart } from '../game/subsys-aim.js';
import { acceptedMiningOreKeys, fieldHasMatchingOre, rockMatchesOreKeys } from '../game/mining-ore-keys.js';
import {
  canOpenPlayCard,
  guideOwnsScreen,
  hailDigitsAllowed,
  overlayCause,
  playSurfaceBlocked,
  settingsOwnsScreen,
} from './overlay-policy.js';
import { decodeKeyCode } from './key-code.js';
import { COMMANDS, codeOf, conflictFor } from './bindings.js';
import {
  clampMouseCurve,
  clampMouseDeadzone,
  clampMouseSensitivity,
  computeWheelThrottleStep,
  sanitizeSteeringMode,
  shapeRelativeSteer,
  shapeVirtualStick,
} from './flight-input.js';
import { pickGamepad, sampleGamepad } from './gamepad.js';
import {
  syncPairedPxnHid,
  strongestEnemyHitRumble,
  triggerRumbleOrReconnect,
  stopRumble,
} from './haptics.js';
import { registerBerthInput } from '../game/launch-clearance.js';
import { defenseApplied } from '../game/agent-defense.js';
import { combatWeapon, combatSample, pursuitDigest, createCombat, combatTick, combatView } from '../game/agent-combat.js';
import { isKillContractQuarry } from '../game/prize.js';
import { effectiveTargetRange, activeGroupHasMining } from '../game/ship-fit.js';

/**
 * Controls system — mouse/keyboard → ctx.input (design doc §5.1/§5.5).
 *
 * STEERING IS RETICLE-BASED (no pointer lock): the mouse cursor is a reticle;
 * its offset from screen center (clamped to a radius of ~35% of the smaller
 * viewport dimension) becomes steerX/steerY in [-1, 1]. The clamped pixel
 * offset FROM SCREEN CENTER (0,0 = centered) is published to
 * ctx.targets.reticleScreen for the HUD reticle element (orchestrator ruling:
 * the HUD re-centers it, e.g. in first-person mode).
 *
 * Bindings (mirrored into ctx.config.controls for the HUD):
 *   Mouse        → steer toward reticle
 *   W / S        → vertical strafe (W = up)
 *   A / D        → lateral strafe (D = right)
 *   Q / E        → roll left / right (player sets up)
 *   R / F (hold) → throttle setpoint ramp 0.5/s; double-tap F = full stop
 *   Space (tap)  → afterburner (edge)
 *   Shift (hold) → vector-hold drift
 *   LMB (hold)   → fire current weapon group
 *   1 / 2 / 3 / 4 / 5 → weapon group (cannon / disruptor / mining / missiles / psionic)
 *   T (tap)      → cycle target (hostiles first in combat; asteroids too in group 3)
 *   V (tap)      → lock under the visible reticle
 *   K (tap)      → engine-select on a live ship lock (Wave 100)
 *   N (tap)      → engage / cancel automine on a locked asteroid
 *   H (tap)      → hail   ·   J (tap) → dock   ·   C (tap) → camera toggle
 *   X (tap)      → match-speed edge (ship.js toggles flags.matchSpeed)
 *
 * Edge inputs (afterburnerPressed/targetPressed/hailPressed/dockPressed/
 * cameraPressed/matchSpeedPressed/reticleLockPressed) pulse for exactly one frame: captured in event handlers,
 * published (and cleared) at the top of update() so later systems in the
 * same frame still see them. Window blur zeroes axes/fire/drift so the ship
 * never runs away while unfocused; the throttle setpoint persists (§5.1).
 *
 * AGENT OWNERSHIP (issue #163): while an agent lease (raw or combat) is live,
 * or a helm path the agent bridge engaged (autopilot, dock approach, automine,
 * flee) is still engaged, the human takes the ship back with Escape ONLY.
 * Pointer motion, any mousedown, tracked flight keys and the fire button
 * neither drop the lease nor write steer, throttle or fire; the cursor is
 * still tracked so the reticle is right at handoff. Physical edges during
 * ownership are discarded, not buffered: a key held through Escape does
 * nothing until released and pressed again. Camera (C) stays live — it is a
 * view control, not a ship control. Escape under an overlay keeps its overlay
 * meaning and does not take the ship.
 */

// Keys this system owns; everything else is left to the browser.
// Default weapon digits are 1–5. Digit 0 stays with the dock's shipyard service.
const TRACKED = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyF',
  'KeyQ', 'KeyE',
  'KeyT', 'KeyH', 'KeyC', 'KeyX', 'KeyV', 'KeyN', 'KeyK', 'KeyJ', 'KeyZ',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Backquote', 'Slash',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5',
  'ShiftLeft', 'ShiftRight',
  'Space',
]);

// Only Space scrolls the page — swallow it, nothing else.
const PREVENT_DEFAULT = new Set(['Space']);

const CONTROLS_OWNED = Object.freeze([
  'pitchUp', 'pitchDown', 'yawLeft', 'yawRight', 'centerReticle',
  'strafeUp', 'strafeDown', 'strafeLeft', 'strafeRight',
  'rollLeft', 'rollRight', 'throttleUp', 'throttleDown',
  'afterburner', 'travelDrive', 'drift', 'fire', 'fireAlt',
  'wpn1', 'wpn2', 'wpn3', 'wpn4', 'wpn5',
  'targetCycle', 'reticleLock', 'automine', 'enginePart',
  'hail', 'dock', 'camera', 'matchSpeed',
]);

const YARD_CHROME_CODE = 'Key' + 'Y';

const snap = {
  pitchUp: 'ArrowUp',
  pitchDown: 'ArrowDown',
  yawLeft: 'ArrowLeft',
  yawRight: 'ArrowRight',
  centerReticle: 'Backquote',
  strafeUp: 'KeyW',
  strafeDown: 'KeyS',
  strafeLeft: 'KeyA',
  strafeRight: 'KeyD',
  rollLeft: 'KeyQ',
  rollRight: 'KeyE',
  throttleUp: 'KeyR',
  throttleDown: 'KeyF',
  afterburner: 'Space',
  travelDrive: 'KeyZ',
  drift: 'ShiftLeft',
  fire: 'Mouse0',
  fireAlt: 'Slash',
};
const codeToOwned = new Map();
let fireMouseButton = 0;
let fireKeyCode = '';
let fireAltKeyCode = 'Slash';

function seedIdentityTracked() {
  TRACKED.clear();
  PREVENT_DEFAULT.clear();
  PREVENT_DEFAULT.add('Space');
  fireMouseButton = 0;
  fireKeyCode = '';
  fireAltKeyCode = 'Slash';
  codeToOwned.clear();
  // bindings supplies the identity defaults; retain this owner's subset.
  for (const { id, defaultCode } of COMMANDS) {
    if (!CONTROLS_OWNED.includes(id)) continue;
    if (Object.hasOwn(snap, id)) snap[id] = defaultCode;
    if (id === 'fire') continue;
    TRACKED.add(defaultCode);
    codeToOwned.set(defaultCode, id);
  }
  TRACKED.add('ShiftRight');
  codeToOwned.set('ShiftRight', 'drift');
}

function isMouseFireCode(code) {
  return code === 'Mouse0' || code === 'Mouse1' || code === 'Mouse2';
}

/** Rebuild TRACKED / PREVENT_DEFAULT from the live bind map. Fail closed to identity. */
export function rebuildTrackedFromBindings(ctx) {
  try {
    TRACKED.clear();
    PREVENT_DEFAULT.clear();
    codeToOwned.clear();
    fireMouseButton = -1;
    fireKeyCode = '';
    fireAltKeyCode = '';
    for (let i = 0; i < CONTROLS_OWNED.length; i++) {
      const id = CONTROLS_OWNED[i];
      const code = codeOf(ctx, id);
      if (Object.hasOwn(snap, id)) snap[id] = code;
      if (!code || conflictFor(ctx && ctx.settings && ctx.settings.bindings, id, code) === 'reserved') {
        continue;
      }
      if (id === 'fire' && isMouseFireCode(code)) {
        fireMouseButton = code === 'Mouse1' ? 1 : code === 'Mouse2' ? 2 : 0;
        continue;
      }
      if (id === 'fireAlt' && fireKeyCode && code === fireKeyCode) {
        continue;
      }
      TRACKED.add(code);
      codeToOwned.set(code, id);
      if (id === 'fire') fireKeyCode = code;
      if (id === 'fireAlt') fireAltKeyCode = code;
      if (id === 'drift' && code === 'ShiftLeft') {
        TRACKED.add('ShiftRight');
        codeToOwned.set('ShiftRight', 'drift');
      }
    }
    for (let i = 0; i < COMMANDS.length; i++) {
      if (codeOf(ctx, COMMANDS[i].id) === 'Space') {
        PREVENT_DEFAULT.add('Space');
        break;
      }
    }
  } catch {
    seedIdentityTracked();
  }
}

function stationOrHailOwns(ctx) {
  try {
    const f = ctx && ctx.flags;
    if (f && f.docked === true) return true;
    if (f && f.hailOpen === true) return true;
    return false;
  } catch {
    return false;
  }
}

// Physical fire belongs to flight, not a menu click or a held key carried
// through one. Agent combat authority has its own gates below (including
// its explicit permission to continue through incoming hail and focus loss).
function physicalFireBlocked(ctx) {
  const f = ctx.flags;
  return f.paused === true || f.docked === true || f.berthHold === true
    || f.chartOpen === true || f.berthOpen === true || f.holdOpen === true
    || (ctx.gate && ctx.gate.selecting === true)
    || playSurfaceBlocked(ctx) || settingsOwnsScreen();
}

const physicalFireReleases = new WeakMap();
const reticleNeutralizers = new WeakMap();

/** Pause freezes update(); its owner must also discard the private fire latch. */
export function clearPhysicalFire(ctx) {
  physicalFireReleases.get(ctx)?.();
}

/** Interactive HUD widgets (CONTROLS toggle, chip buttons) center the reticle on click. */
export function neutralizeReticle(ctx) {
  reticleNeutralizers.get(ctx)?.();
}

const HUD_INTERACTIVE_SELECTOR =
  'button, select, input, textarea, a, [role="button"], .rw-controls, .rw-chip-stack, .rw-target, .rw-onboard-hint, .rw-guide-overlay, .rw-contract-tracker';

function isInteractiveHudTarget(target) {
  try {
    let node = target;
    if (node && node.nodeType === 3) node = node.parentElement;
    if (!node || typeof node !== 'object') return false;
    if (typeof node.closest === 'function' && node.closest(HUD_INTERACTIVE_SELECTOR)) return true;
    const tag = typeof node.tagName === 'string' ? node.tagName.toUpperCase() : '';
    if (tag === 'BUTTON' || tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'A') {
      return true;
    }
    const cls = typeof node.className === 'string' ? node.className : '';
    if (/\brw-(?:controls|chip-stack|target|automine|autopilot|onboard-hint|guide-|contract-tracker)\b/.test(cls)) return true;
  } catch {
    /* fail open to non-HUD */
  }
  return false;
}

function nodeOwnsKeys(node) {
  return !!node && (
    /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(node.tagName || '')
    || node.isContentEditable === true
    || !!node.closest?.('input, textarea, select, button, [contenteditable="true"]')
  );
}

function isMenuDigitCode(code) {
  if (typeof code !== 'string' || code.length !== 6 || !code.startsWith('Digit')) return false;
  const d = code.charCodeAt(5);
  return d >= 48 && d <= 57;
}

function skipStationHailCode(code) {
  if (code === 'KeyB' || code === YARD_CHROME_CODE) return true;
  return isMenuDigitCode(code);
}

const THROTTLE_RAMP_RATE = 0.5; // setpoint/s while R or F held (§5.1)
const DOUBLE_TAP_MS = 350; // F double-tap window → full stop (§5.1)
const RETICLE_RADIUS_FRACTION = 0.35; // of min(vw, vh)

const PULSE_EDGES = new Set(['dock', 'hail', 'target', 'reticleLock', 'afterburner']);

// ---------------------------------------------------------------------------
// Agent manual-control lease (agent API v2, mission 43b34db25ae32972).
// controls.js stays the sole ctx.input writer. A lease is a bounded, expiring
// bundle of normalized player inputs — steering/strafe/roll axes, a throttle
// setpoint target (ramped at the player rate), fire and drift holds — applied
// by update() at game rate while the outer planner refreshes at low rate.
// It is not a helm: AP/AM/flee ownership is refused, not stolen. Only Escape
// hands the ship back to the human (issue #163). Every unsafe lifecycle transition
// (expiry, blur, pause, berth hold, overlays, dock, jump, death, opt-out,
// explicit clear) zeroes the lease before the next combat tick, so fire can
// never stick. Session-only module state; nothing persists.
const LEASE_TTL_MIN = 0.05;
const LEASE_TTL_MAX = 5;
const LEASE_TTL_DEFAULT = 1;
const LEASE_KEYS = new Set([
  'seq', 'ttl',
  'steerX', 'steerY', 'strafeX', 'strafeY', 'roll',
  'throttle', 'fireHeld', 'driftHeld',
]);

const PURSUIT_RESUME_REASONS = new Set(['hail', 'paused']);
const PURSUIT_RESUME_WINDOW = 15; // sim seconds (issue #500)

let lease = null; // { seq, expiresAt, steerX, steerY, strafeX, strafeY, roll, throttle, fire, drift }
let leaseSeq = 0; // last accepted sequence; stale arrivals refused
let leaseNote = { state: 'idle', seq: 0, reason: '', t: 0, input: '' }; // last terminal transition
let combatNote = null;
// Issue #500: bounded session-only continuity across a non-terminal
// interruption ('hail' or 'paused') of an active attack lease on the
// still-locked hull so immediate re-engage does not refuse no-sample past the
// targeting ceiling. Never persisted; cleared on lock loss/switch, explicit
// clearControl, stand-down hail resolution, manual lease, or window expiry.
let interruptedPursuit = null;
// Issue #163: agent helm ownership, keyed by ctx. The bridge marks a helm path
// it engaged; the mark is inert once no helm is engaged or Agent Play is off,
// and the owning update() tidies it away. A pure read from another reader
// (hud.js, a harness with a second ctx) never clears it.
// helmRelease is registered by agent-api.js so controls.js does not import
// the helm modules (autopilot.js and agent-flee.js already import this one).
const helmMarks = new WeakMap();
let helmRelease = () => {};
let autopilotCancel = () => {};
let escapeHandoff = false; // true only inside the Escape takeover drop
let discardPhysical = () => {};
// Issue #118: human-readable context for the last argument or target refusal
// returned by agentControlSet / agentCombatSet. The token stays the stable
// enum; this string only says which field or which precondition failed.
let refusalDetail = '';
// Issue #316: human-readable context for the last selectTarget refusal. The
// token stays the enum; this says which known target sits beyond the targeting
// ceiling and by how much, so a runner flies closer instead of retrying.
let selectTargetDetail = '';
let combatRelease = () => {};
let physicalHeld = () => false;

// Combat release is a normal full stop. Raw lease throttle semantics persist.
function combatNeutral(ctx) {
  const input = ctx.input;
  input.steerX = input.steerY = input.strafeX = input.strafeY = input.roll = input.throttle = 0;
  input.fireHeld = input.driftHeld = input.afterburnerPressed = input.agentAfterburnerPressed = input.agentBurnerHeld = false;
  input.fullStop = true;
}

function simNow(ctx) {
  return ctx && ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
}

const wallNow = () => performance.now() / 1000;

/**
 * Issue #121: a hidden pane stops the render loop. The simulation clock and
 * `flags.paused` then read exactly as they did on the last frame, so a
 * runner cannot tell a stall from a crash. A frame gap longer than this many
 * wall milliseconds is reported as a suspended simulation.
 */
export const SUSPEND_AFTER_MS = 1000;

/**
 * Wall milliseconds since the latest render-loop frame (main.js stamps
 * ctx.frameWallMs). 0 until the first frame or without a host loop.
 */
function frameAgeMs(ctx) {
  const at = ctx && Number.isFinite(ctx.frameWallMs) ? ctx.frameWallMs : 0;
  return at > 0 ? Math.max(0, performance.now() - at) : 0;
}

/** True while no frame has run for SUSPEND_AFTER_MS, or on the frame that ended such a gap. */
function frameStalled(ctx) {
  if (frameAgeMs(ctx) > SUSPEND_AFTER_MS) return true;
  const gap = ctx && Number.isFinite(ctx.frameGapMs) ? ctx.frameGapMs : 0;
  return gap > SUSPEND_AFTER_MS;
}

/** JSON-plain frame clock for observe(). Never throws. */
export function agentFrameClock(ctx) {
  try {
    const age = frameAgeMs(ctx);
    return { frameAgeMs: Math.round(age), suspended: age > SUSPEND_AFTER_MS };
  } catch {
    return { frameAgeMs: 0, suspended: false };
  }
}

function expireCombat(ctx) {
  if (!lease?.combat) return;
  if (simNow(ctx) >= lease.expiresAt) {
    dropLease(ctx, 'expired');
  } else if (wallNow() >= lease.wallExpiresAt) {
    // The wall bound still ends the grant (focus does not renew it), but a
    // deadline crossed while no frame ran is named so the runner can tell
    // a suspended pane from a lease that simply ran out (issue #121).
    dropLease(ctx, frameStalled(ctx) ? 'suspended' : 'expired');
  }
}

function noteLease(ctx, state, seq, reason, input = '') {
  leaseNote = { state, seq, reason, t: simNow(ctx), input };
}

function helmEngaged(ctx) {
  try {
    if (ctx.autopilot && ctx.autopilot.engaged === true) return true;
    if (ctx.world && ctx.world.nav && ctx.world.nav.autopilot === true) return true;
    if (ctx.automine && ctx.automine.engaged === true) return true;
    if (ctx.flee && ctx.flee.engaged === true) return true;
    return false;
  } catch {
    return false;
  }
}

/** True while a helm path the agent bridge engaged is still flying the ship. Pure read. */
function agentOwnsHelm(ctx) {
  if (!ctx || helmMarks.get(ctx) !== true) return false;
  return !!ctx.agent && ctx.agent.optIn === true && helmEngaged(ctx);
}

/**
 * Issue #163: true while the agent owns the ship — a live raw or combat lease,
 * or an agent-engaged helm path. hud.js reads it for the takeover notice.
 */
export function agentOwnsShip(ctx) {
  try {
    if (lease) return true;
    return agentOwnsHelm(ctx);
  } catch {
    return false;
  }
}

/**
 * agent-api.js calls this after engageAutopilot / approachDock /
 * engageAutomine succeed. Physical holds present at the
 * moment of handover are discarded so nothing steers on the first tick.
 */
export function markAgentHelm(ctx) {
  try {
    if (!ctx || !ctx.agent || ctx.agent.optIn !== true || !helmEngaged(ctx)) return;
    helmMarks.set(ctx, true);
    discardPhysical();
  } catch {
    /* never throw */
  }
}

/** Registered once by agent-api.js: (ctx, reason) disengages every helm path. */
export function registerAgentHelmRelease(fn) {
  helmRelease = typeof fn === 'function' ? fn : () => {};
}

/** Registered once by autopilot.js: (ctx, reason) cancels human-owned autopilot on open-flight Escape. */
export function registerAutopilotCancel(fn) {
  autopilotCancel = typeof fn === 'function' ? fn : () => {};
}

/** Clear interrupted-pursuit continuity if the lock, system, or time window broke. */
function clearInterruptedPursuitIfInvalid(ctx) {
  if (!interruptedPursuit) return;
  const p = interruptedPursuit;
  const cur = ctx?.targets?.current;
  const sys = ctx?.world?.currentSystem;
  const now = simNow(ctx);
  if (
    !cur
    || cur !== p.target
    || cur.record !== p.record
    || cur.id !== p.targetId
    || sys !== p.system
    || ctx?.flags?.docked === true
    || ctx?.player?.destroyed === true
    || ctx?.agent?.optIn !== true
    || !Array.isArray(ctx?.ships)
    || !ctx.ships.includes(p.target)
    || p.target.state?.destroyed === true
    || !(now >= p.at && now - p.at <= PURSUIT_RESUME_WINDOW)
  ) {
    interruptedPursuit = null;
  }
}

/** True when a freshly re-issued attack lease resumes an immediately prior interrupted pursuit. */
function canResumeInterruptedPursuit(ctx, target, spec, stance) {
  clearInterruptedPursuitIfInvalid(ctx);
  const p = interruptedPursuit;
  if (!p) return false;
  if (spec.intent !== 'engage' && spec.intent !== 'disable') return false;
  return (
    p.target === target
    && p.record === target.record
    && p.targetId === spec.targetId
    && p.system === ctx.world.currentSystem
    && p.intent === spec.intent
    && p.weaponGroup === ctx.input.weaponGroup
    && p.stance === stance
  );
}

/** Explicit clear of interrupted-pursuit continuity (e.g. stand-down hail on the locked target). */
export function agentClearInterruptedPursuit() {
  interruptedPursuit = null;
}

/** Idempotent. Returns true when a live lease was dropped. */
function dropLease(ctx, reason, preservePursuit = true) {
  if (!lease) return false;
  const seq = lease.seq;
  if (lease.combat) {
    if (
      preservePursuit !== false
      && PURSUIT_RESUME_REASONS.has(reason)
      && (lease.combat.intent === 'engage' || lease.combat.intent === 'disable')
      && !lease.combat.defense?.withdrawal
    ) {
      interruptedPursuit = {
        target: lease.combat.target,
        record: lease.combat.record,
        targetId: lease.combat.targetId,
        system: lease.combat.system,
        intent: lease.combat.intent,
        weaponGroup: lease.combat.weaponGroup,
        stance: lease.combat.defense.stance,
        reason,
        at: simNow(ctx),
      };
    } else {
      interruptedPursuit = null;
    }
    lease.combat.completedAt = simNow(ctx);
    lease.combat.defense.phase = 'completed';
    lease.combat.defense.maneuver = 'stopped';
    lease.combat.defense.completedAt = simNow(ctx);
    lease.combat.fireBlocked = reason;
    // Issue #120: the release neutralizes the burner hold with everything else.
    if (lease.combat.burn) lease.combat.burn.held = false;
    combatNote = combatView(lease.combat);
    combatNeutral(ctx);
    combatRelease();
  } else {
    interruptedPursuit = null;
  }
  lease = null;
  noteLease(ctx, reason === 'expired' || reason === 'suspended' ? 'expired' : 'cleared', seq, reason || 'cleared',
    escapeHandoff ? 'escape' : '');
  return true;
}

/** Live gates, re-checked every applied tick. '' means the lease may run. */
function leaseGateToken(ctx, combat = false) {
  try {
    const f = ctx && ctx.flags;
    if (!f || typeof f !== 'object') return 'no-service';
    if (f.docked === true) return 'docked';
    if (f.berthHold === true) return 'held';
    if (f.paused === true) return 'paused';
    if (ctx.gate && ctx.gate.jumping === true) return 'jumping';
    // Incoming hail cards leave flight live. Only the combat owner may keep
    // its explicit authorization through them; raw leases retain their gate.
    // Issue #267: every 'overlay' refusal also records WHICH surface owns the
    // screen (hail/chart/berth card, title, models browser, typing focus or
    // the settings panel) so a runner can read the cause without guessing.
    if (f.chartOpen === true) return refuse('overlay', 'galaxy chart open');
    if (f.berthOpen === true) return refuse('overlay', 'berth panel open');
    if (f.holdOpen === true) return refuse('overlay', 'hold manifest open');
    if (f.hailOpen === true && !combat) return refuse('overlay', 'hail card open');
    let cause = '';
    try { if (typeof overlayCause === 'function') cause = overlayCause(ctx) || ''; } catch { cause = ''; }
    if (!cause) {
      try { if (typeof playSurfaceBlocked === 'function' && playSurfaceBlocked(ctx) === true) cause = 'play-surface'; } catch { /* helper miss */ }
    }
    if (!cause) {
      try { if (typeof settingsOwnsScreen === 'function' && settingsOwnsScreen() === true) cause = 'settings'; } catch { /* helper miss */ }
    }
    if (cause) return refuse('overlay', cause + ' owns the screen');
    const death = ctx.deathApi;
    if (death && typeof death.isOpen === 'function' && death.isOpen() === true) return 'dead';
    if (ctx.autopilot && ctx.autopilot.engaged === true) return 'helm';
    if (ctx.world && ctx.world.nav && ctx.world.nav.autopilot === true) return 'helm';
    if (ctx.automine && ctx.automine.engaged === true) return 'helm';
    if (ctx.flee && ctx.flee.engaged === true) return 'helm';
    return '';
  } catch {
    return 'no-service';
  }
}

/** Refuse with a stable token and record the human-readable reason. */
function refuse(token, detail = '') {
  refusalDetail = typeof detail === 'string' ? detail : '';
  return token;
}

/** Detail recorded by the most recent agentControlSet / agentCombatSet refusal. */
export function agentRefusalDetail() { return refusalDetail; }

/** Detail recorded by the most recent selectTarget range refusal (issue #316). */
export function agentSelectTargetDetail() { return selectTargetDetail; }

/**
 * Issue #118: why combatSample() has no fresh HUD digest for a live ship lock.
 * Mirrors the combatSample predicate order so the first failing clause names
 * the cause. hud.js writes the digest once per rendered frame, so a new lock
 * or weapon group needs one rendered frame; a suspended tab renders none.
 */
function sampleGap(ctx, target) {
  const a = ctx.targets?.aim;
  const frame = '; one rendered HUD frame is needed after selectTarget';
  if (!a) return 'no HUD aim digest yet' + frame;
  if (a.targetId !== target.id) {
    return 'HUD aim digest is for ' + (a.targetId == null ? 'no ship' : String(a.targetId)) + ', not ' + String(target.id) + frame;
  }
  if (a.system !== ctx.world.currentSystem) return 'HUD aim digest is from another system' + frame;
  if (a.weaponGroup !== ctx.input.weaponGroup) {
    return 'HUD aim digest is for weapon group ' + String(a.weaponGroup) + ', not ' + String(ctx.input.weaponGroup)
      + '; one rendered HUD frame is needed after setWeaponGroup';
  }
  const age = ctx.world.time - a.t;
  if (!(age >= 0 && age <= 0.25)) {
    return 'HUD aim digest age ' + (Number.isFinite(age) ? age.toFixed(2) + ' s' : 'unknown')
      + ' exceeds 0.25 s; no frame rendered since, the simulation may be suspended';
  }
  const lim = effectiveTargetRange(ctx);
  if (!(a.dist > 0 && a.dist <= lim)) {
    return 'target range ' + (Number.isFinite(a.dist) ? String(Math.round(a.dist)) : '?') + ' u exceeds targeting range ' + lim + ' u';
  }
  return 'HUD aim digest is incomplete';
}

function leaseAxis(spec, key) {
  if (!Object.hasOwn(spec, key) || spec[key] === undefined) return 0;
  const v = spec[key];
  if (typeof v !== 'number' || !Number.isFinite(v) || v < -1 || v > 1) return null;
  return v;
}

/**
 * Accept a bounded manual-control lease. Returns '' on accept or a stable
 * refusal token. Strict: unknown keys, non-finite/out-of-range axes, stale or
 * non-integer sequence, out-of-bounds TTL, and every gated lifecycle state
 * leave the current input untouched.
 */
export function agentControlSet(ctx, spec) {
  try {
    expireCombat(ctx);
    refusalDetail = '';
    if (!ctx || !ctx.input || typeof ctx.input !== 'object') return 'no-service';
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return refuse('bad-args', 'args must be a plain object');
    for (const k of Object.keys(spec)) {
      if (!LEASE_KEYS.has(k)) return refuse('bad-args', 'unknown argument ' + k);
    }
    const seq = spec.seq;
    if (!Number.isSafeInteger(seq) || seq < 1) return refuse('bad-seq', 'seq must be a safe integer >= 1');
    if (seq <= leaseSeq) return refuse('stale', 'seq must exceed ' + leaseSeq);
    let ttl = LEASE_TTL_DEFAULT;
    if (spec.ttl !== undefined) {
      ttl = spec.ttl;
      if (typeof ttl !== 'number' || !Number.isFinite(ttl) || ttl < LEASE_TTL_MIN || ttl > LEASE_TTL_MAX) {
        return refuse('bad-ttl', 'ttl must be a number in ' + LEASE_TTL_MIN + '..' + LEASE_TTL_MAX + ' seconds');
      }
    }
    const steerX = leaseAxis(spec, 'steerX');
    const steerY = leaseAxis(spec, 'steerY');
    const strafeX = leaseAxis(spec, 'strafeX');
    const strafeY = leaseAxis(spec, 'strafeY');
    const roll = leaseAxis(spec, 'roll');
    if (steerX === null || steerY === null || strafeX === null || strafeY === null || roll === null) {
      const bad = ['steerX', 'steerY', 'strafeX', 'strafeY', 'roll'].find(k => leaseAxis(spec, k) === null);
      return refuse('bad-axis', bad + ' must be a number in -1..1');
    }
    let throttle = null;
    if (spec.throttle !== undefined && spec.throttle !== null) {
      const t = spec.throttle;
      if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > 1) return refuse('bad-throttle', 'throttle must be a number in 0..1');
      throttle = t;
    }
    const gate = leaseGateToken(ctx);
    // Issue #267: overlay refusals carry the surface name as detail.
    if (gate) return gate === 'overlay' ? refuse('overlay', agentRefusalDetail() || 'overlay owns the screen') : gate;
    if (lease?.combat) return 'helm';
    leaseSeq = seq;
    combatNote = null;
    interruptedPursuit = null;
    lease = {
      seq,
      expiresAt: simNow(ctx) + ttl,
      steerX, steerY, strafeX, strafeY, roll,
      throttle,
      fire: spec.fireHeld === true,
      drift: spec.driftHeld === true,
    };
    noteLease(ctx, 'active', seq, '');
    // Issue #163: holds present at handover are discarded, never buffered.
    discardPhysical();
    return '';
  } catch {
    return 'no-service';
  }
}

/** One shared owner/sequence, with a longer *explicit* tactical authorization. */
export function agentCombatSet(ctx, spec) {
  try {
    expireCombat(ctx);
    refusalDetail = '';
    if (!ctx?.input || !ctx.ship?.object) return 'no-service';
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return refuse('bad-args', 'args must be a plain object');
    const unknown = Object.keys(spec).find(k => !['seq', 'ttl', 'targetId', 'intent', 'defense', 'burner'].includes(k));
    if (unknown !== undefined) return refuse('bad-args', 'unknown argument ' + unknown);
    const missing = ['seq', 'ttl', 'targetId', 'intent'].find(k => !Object.hasOwn(spec, k));
    if (missing !== undefined) return refuse('bad-args', 'missing required argument ' + missing);
    if (!Number.isSafeInteger(spec.seq) || spec.seq < 1) return refuse('bad-seq', 'seq must be a safe integer >= 1');
    if (spec.seq <= leaseSeq) return refuse('stale', 'seq must exceed ' + leaseSeq);
    if (!Number.isFinite(spec.ttl) || spec.ttl < 1 || spec.ttl > 60) return refuse('bad-ttl', 'ttl must be a number in 1..60 seconds');
    if (!['engage', 'disable', 'break-off', 'retreat'].includes(spec.intent)) {
      return refuse('bad-args', "intent must be 'engage'|'disable'|'break-off'|'retreat'");
    }
    if (typeof spec.targetId !== 'string' || !spec.targetId) return refuse('bad-args', 'targetId must be a non-empty string');
    const stance = Object.hasOwn(spec, 'defense') ? spec.defense : 'evade';
    if (!['evade', 'break-off', 'off'].includes(stance)) return refuse('bad-args', "defense must be 'evade'|'break-off'|'off'");
    // Issue #120: an explicit, optional withdrawal burner permission. Attack
    // intents never burn; the default stays off so old callers are unchanged.
    const burner = Object.hasOwn(spec, 'burner') ? spec.burner : false;
    if (typeof burner !== 'boolean') return refuse('bad-args', 'burner must be a boolean');
    if (burner && (spec.intent === 'engage' || spec.intent === 'disable')) {
      return refuse('bad-args', "burner is accepted only with intent 'break-off'|'retreat'");
    }
    const prior = lease?.combat;
    const same = prior && prior.intent === spec.intent && prior.targetId === spec.targetId
      && prior.weaponGroup === ctx.input.weaponGroup && prior.defense.stance === stance;
    const gate = leaseGateToken(ctx, true);
    // Issue #267: overlay refusals carry the surface name as detail.
    if (gate) return gate === 'overlay' ? refuse('overlay', agentRefusalDetail() || 'overlay owns the screen') : gate;
    if (ctx.agent?.optIn !== true) return 'opt-in';
    if (ctx.player?.destroyed) return 'dead';
    if (physicalHeld()) return 'player-override';
    if (ctx.flags.matchSpeed) return 'match-speed';
    if ((ctx.ship.burnerActive && !(same && (prior.defense.burnerRequested || prior.burn?.requested) && ctx.input.agentBurnerHeld))
        || (ctx.ship.driftActive && !(same && prior.defense.driftRequested && ctx.input.driftHeld))) return 'helm';
    if (lease && !lease.combat) return 'helm';
    // Issue #118: one token per precondition, so a runner can tell "select
    // the hull first" from "wait one HUD frame" from "the hull is gone".
    const target = ctx.targets?.current;
    if (target && (target.lockKind || (!target.object && !target.state))) {
      return refuse('lock-kind', 'current lock is a ' + String(target.lockKind || 'rock') + ', not a ship; selectTarget the hull first');
    }
    if (!target) return refuse('stale-lock', 'no current lock; selectTarget ' + spec.targetId + ' first');
    if (target.id !== spec.targetId) {
      return refuse('stale-lock', 'current lock is ' + String(target.id) + ', not ' + spec.targetId + '; selectTarget it first');
    }
    if (!target.object || !target.state || !ctx.ships.includes(target)) {
      return refuse('target-lost', 'hull ' + spec.targetId + ' is no longer in the live roster');
    }
    // Renew only the same live maneuver. An expired grant is a fresh start.
    const keep = prior && lease.expiresAt > simNow(ctx) && prior.target === target
      && prior.record === target.record && prior.system === ctx.world.currentSystem
      && same;
    // Issue #299: a LIVE pursuit of the same hull may be renewed beyond the
    // targeting ceiling — the lease is already authorized on this target and
    // the HUD digest keeps publishing it. Issue #500: an active attack lease
    // interrupted by a non-terminal hail resolution (keepFiring / refuseFight /
    // bystander hail) or pause while the same hull stays continuously locked
    // may resume pursuit on the same fresh public HUD digest. A cold
    // acquisition, explicit clearControl, lock change, stand-down hail, or
    // stale digest still refuses no-sample with the same detail, and pursuit
    // beyond weapon reach never authorizes fire.
    const renewingPursuit = keep && prior.phase === 'pursuit';
    const resumingPursuit = !keep && canResumeInterruptedPursuit(ctx, target, spec, stance);
    const digest = renewingPursuit ? null : (resumingPursuit ? pursuitDigest(ctx, target) : combatSample(ctx, target));
    if (!renewingPursuit && !digest) return refuse('no-sample', sampleGap(ctx, target));
    if (target.state.destroyed) return 'target-destroyed';
    // Issue #325: an engage on the bound quarry of an ACCEPTED war contract is
    // accepted even when the hull is already disabled or surrendered — the
    // lease keeps firing until the witnessed kill. Issue #357: an accepted
    // hunt or bounty row binds the same way (the pay reads the witnessed kill
    // of the named record), so its quarry takes the same acceptance. A disable
    // intent on that already-broken bound quarry still refuses target-disabled,
    // and every other hull keeps its endings.
    const finishKill = spec.intent === 'engage' && isKillContractQuarry(ctx, target.record);
    if (spec.intent === 'engage' || spec.intent === 'disable') {
      if (target.state.surrendered && !finishKill) return 'target-surrendered';
      if (target.state.disabled && !finishKill) return 'target-disabled';
      if (!combatWeapon(ctx)) return 'weapon';
    }
    const combat = keep ? prior : createCombat(ctx, target, spec.intent, stance, burner);
    if (!keep && resumingPursuit && digest && digest.dist > effectiveTargetRange(ctx)) {
      combat.phase = 'pursuit';
    }
    interruptedPursuit = null;
    // The permission is not maneuver identity: a renewal may grant or revoke
    // it without losing separation memory. Revoking releases an owned burn
    // on the next applied tick through the ordinary cutoff and cooldown.
    if (keep) combat.burnerAllowed = burner;
    leaseSeq = spec.seq;
    combatNote = null;
    lease = { seq: spec.seq, expiresAt: simNow(ctx) + spec.ttl, wallExpiresAt: wallNow() + spec.ttl, combat,
      steerX: 0, steerY: 0, strafeX: 0, strafeY: 0, roll: 0,
      throttle: null, fire: false, drift: false };
    // A replacement cannot leave an old firing command live until next frame.
    ctx.input.fireHeld = false;
    // Issue #114: a combat intent is a thrust command. Clear the double-tap F
    // latch on acceptance, exactly like engageAutopilot / engageAutomine, so
    // a hull stopped by the #103 handshake does not hold station under a
    // lease whose view reports an intercept. The first applied tick would
    // clear it anyway; clearing here keeps flags.fullStop honest before it.
    ctx.input.fullStop = false;
    if (!keep) ctx.input.driftHeld = ctx.input.agentBurnerHeld = ctx.input.afterburnerPressed = ctx.input.agentAfterburnerPressed = false;
    noteLease(ctx, 'active', leaseSeq, '');
    discardPhysical();
    return '';
  } catch { return 'no-service'; }
}

export function agentCombatActive(ctx) { expireCombat(ctx); return !!lease?.combat; }

/** Explicit clear. Idempotent; safe to call for any session state. */
export function agentControlClear(ctx, reason = 'explicit', opts = null) {
  try {
    expireCombat(ctx);
    const preservePursuit = !(opts && typeof opts === 'object' && opts.preservePursuit === false);
    if (!dropLease(ctx, reason, preservePursuit) && !combatNote) noteLease(ctx, 'cleared', leaseSeq, reason);
    if (!PURSUIT_RESUME_REASONS.has(reason) || !preservePursuit) {
      interruptedPursuit = null;
    }
    if (reason !== 'explicit') {
      pendingAgentAfterburner = false;
      if (ctx?.input?.agentAfterburnerPressed) ctx.input.afterburnerPressed = false;
      if (ctx?.input) ctx.input.agentAfterburnerPressed = false;
    }
    return '';
  } catch {
    return 'no-service';
  }
}

/**
 * Issue #114: while a live combat lease is held at rest by the full-stop
 * latch, say so. Physical movement blocks (obstruction, engine) keep priority.
 */
function combatStatusView(ctx, c) {
  const view = combatView(c);
  if (!view.movementBlocked && ctx?.input?.fullStop === true) view.movementBlocked = 'full-stop';
  return view;
}

/** JSON-plain lease status for observe(). Never throws. */
export function agentControlStatus(ctx) {
  try {
    expireCombat(ctx);
    if (lease) {
      return {
        owner: lease.combat ? 'combat' : 'manual',
        state: 'active',
        seq: lease.seq,
        expiresIn: Math.max(0, Math.min(lease.expiresAt - simNow(ctx), lease.combat ? lease.wallExpiresAt - wallNow() : Infinity)),
        fire: lease.fire === true,
        reason: '',
        // Issue #300: echo the commanded axes exactly as accepted, so a raw
        // helm caller can close its steering loop against observe() alone.
        // steerY is the raw API value (positive pitches nose down); the
        // combat lease publishes its own view and is not echoed here.
        ...(lease.combat ? { combat: combatStatusView(ctx, lease.combat) } : {
          steerX: lease.steerX, steerY: lease.steerY,
          strafeX: lease.strafeX, strafeY: lease.strafeY,
          roll: lease.roll, throttle: lease.throttle,
        }),
      };
    }
    return {
      owner: 'none',
      state: leaseNote.state,
      seq: leaseNote.seq,
      expiresIn: 0,
      fire: false,
      reason: leaseNote.reason,
      // Issue #163: which human input class ended the lease ('escape').
      ...(leaseNote.input ? { input: leaseNote.input } : {}),
      ...(combatNote ? { combat: { ...combatNote, defense: { ...combatNote.defense,
        latestCue: combatNote.defense.latestCue ? { ...combatNote.defense.latestCue } : null } } } : {}),
    };
  } catch {
    return { owner: 'none', state: 'idle', seq: 0, expiresIn: 0, fire: false, reason: '' };
  }
}

// Shared with KeyT/H/J/V/Space. agentPulse sets these; next update publishes one frame.
let pendingTarget = false;
let pendingHail = false;
let pendingDock = false;
let pendingReticleLock = false;
let pendingAfterburner = false; // physical Space
let pendingTravelDrive = false; // physical KeyZ or Shift+1 (X4 Travel Drive)
// Issue #171: keep pulse provenance until the same-frame dock helm reads it.
// A simultaneous physical edge wins so an agent cannot mask human cancellation.
let pendingAgentAfterburner = false;

/** True only when the title overlay is attached. Create-on-miss getElementById is not open. */
function titleOverlayAttached() {
  if (typeof document === 'undefined') return false;
  const el = document.getElementById('rw-title');
  if (!el) return false;
  if (el.isConnected === true) return true;
  if (el.parentNode) return true;
  if (el.parent) return true;
  return false;
}

/** Title overlay, models filter, or typing focus: do not pulse pendingDock. Never throw. */
function shouldSkipDockPulse(ctx) {
  try {
    const focus = typeof document !== 'undefined' ? document.activeElement : null;
    const typing = !!focus && (
      focus.tagName === 'INPUT' || focus.tagName === 'TEXTAREA' ||
      focus.tagName === 'SELECT' || focus.isContentEditable
    );
    if (typing) return true;
    if (ctx?.models?.isOpen?.()) return true;
    if (titleOverlayAttached()) return true;
    return false;
  } catch {
    return true;
  }
}

/** Digit1–5 stay flight WPN; do not write while a dock menu or play surface owns those digits. Never throw. */
function shouldSkipWeaponGroupDigits(ctx) {
  try {
    const f = ctx && ctx.flags;
    if (f && f.docked === true) return true;
    if (f && f.hailOpen === true) return true;
    try {
      if (typeof hailDigitsAllowed === 'function' && hailDigitsAllowed(ctx) === false) return true;
    } catch { /* helper miss */ }
    try {
      if (typeof playSurfaceBlocked === 'function' && playSurfaceBlocked(ctx) === true) return true;
    } catch { /* */ }
    try {
      if (typeof settingsOwnsScreen === 'function' && settingsOwnsScreen() === true) return true;
    } catch { /* */ }
    if (f && (f.paused === true || f.chartOpen === true || f.berthOpen === true || f.holdOpen === true)) return true;
    if (ctx && ctx.gate && ctx.gate.selecting === true) return true;
    if (shouldSkipDockPulse(ctx)) return true;
    return false;
  } catch {
    return !!(ctx && ctx.flags && ctx.flags.docked === true);
  }
}

/** In-range cycle candidates: ships, plus rocks when active group includes a mining/tractor head. Sort later. */
function collectCycleCands(ctx) {
  const lim = effectiveTargetRange(ctx);
  return cycleCandidates(ctx, lim * lim);
}

/**
 * Cycle candidates: ships, plus rocks when the active group carries mining/tractor. `maxD2`
 * bounds the squared distance (default: the effective sensor targeting ceiling). Pass Infinity
 * to read every candidate for an honest range refusal (issue #316).
 */
function cycleCandidates(ctx, maxD2 = effectiveTargetRange(ctx) * effectiveTargetRange(ctx)) {
  const cands = [];
  const shipObj = ctx && ctx.ship && ctx.ship.object;
  if (!shipObj || !shipObj.position) return cands;
  const p = shipObj.position;
  const ships = ctx.ships;
  if (ships) {
    for (const s of ships) {
      if (!s?.object || !s.object.position || s.state?.destroyed) continue;
      const d2 = s.object.position.distanceToSquared(p);
      if (!Number.isFinite(d2) || d2 > maxD2) continue;
      cands.push({ ref: s, d2 });
    }
  }
  // Any fire group with a fitted mining/tractor tool may target asteroids (§6.2 + Phase 3).
  if (activeGroupHasMining(ctx) && ctx.asteroids?.list) {
    const list = ctx.asteroids.list;
    let oreKeys = null;
    let matchOn = false;
    try {
      oreKeys = acceptedMiningOreKeys(ctx);
      matchOn = !!(oreKeys && oreKeys.size > 0 && fieldHasMatchingOre(list, oreKeys));
    } catch {
      matchOn = false;
      oreKeys = null;
    }
    for (const a of list) {
      if (!a || !a.position || !(a.radius > 0)) continue; // #149: removed slots never cycle
      if (matchOn) {
        let ok = false;
        try { ok = rockMatchesOreKeys(a, oreKeys); } catch { ok = false; }
        if (!ok) continue;
      }
      const d2 = a.position.distanceToSquared(p);
      if (!Number.isFinite(d2) || d2 > maxD2) continue;
      cands.push({ ref: a, d2 });
    }
  }
  return cands;
}

/** Live ship with hostile intent. Rocks and kind locks are never hostile. Missing ai is false. Never throw. */
function isCycleHostile(ref) {
  try {
    if (!ref || !ref.object || ref.lockKind) return false;
    if (!ref.state || ref.state.destroyed) return false;
    if (ref.ai && ref.ai.intent === true) return true;
    return false;
  } catch {
    return false;
  }
}

/** Cycle ctx.targets.current through in-range candidates. Hostiles first when any is in envelope. */
function cycleTarget(ctx) {
  try {
    const cands = collectCycleCands(ctx);
    if (!cands.length) {
      if (ctx && ctx.targets) ctx.targets.current = null;
      interruptedPursuit = null;
      return;
    }
    let gated = false;
    for (let i = 0; i < cands.length; i++) {
      if (isCycleHostile(cands[i] && cands[i].ref)) {
        gated = true;
        break;
      }
    }
    if (gated) {
      cands.sort((a, b) => {
        const ha = isCycleHostile(a && a.ref) ? 0 : 1;
        const hb = isCycleHostile(b && b.ref) ? 0 : 1;
        if (ha !== hb) return ha - hb;
        return a.d2 - b.d2;
      });
    } else {
      cands.sort((a, b) => a.d2 - b.d2);
    }
    const cur = ctx && ctx.targets ? ctx.targets.current : null;
    const idx = cands.findIndex((c) => c.ref === cur);
    const nextRef = cands[(idx + 1) % cands.length].ref;
    if (nextRef !== cur) {
      ctx.targets.part = null;
      if (interruptedPursuit && interruptedPursuit.target !== nextRef) interruptedPursuit = null;
    }
    ctx.targets.current = nextRef;
  } catch {
    /* never throw */
  }
}

function hailPulseBlocked(ctx) {
  try {
    if (typeof playSurfaceBlocked === 'function' && playSurfaceBlocked(ctx) === true) return true;
    if (typeof canOpenPlayCard === 'function' && canOpenPlayCard(ctx, 'hail') === false) return true;
    return false;
  } catch {
    return true;
  }
}

function idsEqual(want, got) {
  if (got === undefined || got === null) return false;
  if (want === got) return true;
  if (typeof want === 'number' && typeof got === 'number') return want === got;
  if (typeof want === 'string' && typeof got === 'string') return want === got;
  if (typeof want === 'number' && Number.isInteger(want) && typeof got === 'string' && got === String(want)) {
    return true;
  }
  if (typeof got === 'number' && Number.isInteger(got) && typeof want === 'string' && want === String(got)) {
    return true;
  }
  return false;
}

function matchCycleCand(ctx, cands, id) {
  const list = ctx && ctx.asteroids && ctx.asteroids.list;
  for (let i = 0; i < cands.length; i++) {
    const ref = cands[i] && cands[i].ref;
    if (!ref) continue;
    if (ref.object && ref.state && !ref.lockKind) {
      const sid = Object.hasOwn(ref, 'id') ? ref.id : undefined;
      if (idsEqual(id, sid)) return ref;
      continue;
    }
    if (list) {
      const idx = list.indexOf(ref);
      if (idx >= 0 && idsEqual(id, idx)) return ref;
    }
  }
  return null;
}

/** Squared distance from the player ship to one cycle candidate, or null. */
function cycleCandD2(ctx, ref) {
  const p = ctx && ctx.ship && ctx.ship.object && ctx.ship.object.position;
  const q = ref && ((ref.object && ref.object.position) || ref.position);
  if (!p || !q) return null;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const dz = q.z - p.z;
  const d2 = dx * dx + dy * dy + dz * dz;
  return Number.isFinite(d2) ? d2 : null;
}

/** Player-facing name for a cycle candidate, for refusal detail only. */
function cycleCandLabel(ctx, ref) {
  if (ref && ref.object && ref.state && !ref.lockKind) {
    const rec = ref.record;
    const st = ref.state;
    const name = (rec && typeof rec.name === 'string' && rec.name)
      || (st && typeof st.name === 'string' && st.name)
      || '';
    const id = Object.hasOwn(ref, 'id') ? ref.id : null;
    if (name && id !== null) return name + ' (' + String(id) + ')';
    if (name) return name;
    if (id !== null) return String(id);
    return 'target';
  }
  const list = ctx && ctx.asteroids && ctx.asteroids.list;
  const idx = list ? list.indexOf(ref) : -1;
  return idx >= 0 ? 'rock ' + String(idx) : 'target';
}

/**
 * Issue #316: the one range-refusal sentence for a known target beyond the
 * targeting ceiling. The act receipt and observe().availability quote it, so a
 * runner reads the same reason on both channels.
 */
function targetRangeDetail(ctx, ref, d2) {
  const ceiling = effectiveTargetRange(ctx);
  const label = cycleCandLabel(ctx, ref);
  const range = Number.isFinite(d2) ? Math.sqrt(d2) : null;
  if (range === null) {
    return 'target ' + label + ' is beyond the ' + String(ceiling) + ' u targeting ceiling; fly closer to lock it.';
  }
  // Round to whole units for readability, but never round a just-outside
  // distance down onto the ceiling (600.4 u would read "600 u away; the
  // targeting ceiling is 600 u" and contradict the refusal): keep one decimal
  // in that one case.
  const rounded = Math.round(range);
  const shown = range > ceiling && rounded === ceiling ? range.toFixed(1) : String(rounded);
  return 'target ' + label + ' is ' + shown + ' u away; the targeting ceiling is '
    + String(ceiling) + ' u, so fly closer to lock it.';
}

/**
 * Issue #316: the honest targeting-range read for discovery. `inRange` is true
 * when any cycle candidate sits inside the ceiling; otherwise `detail` is the
 * same refusal text an id-specific selectTarget would carry for the nearest
 * known candidate (empty when the system holds none). Cheap flag-level gating
 * only — the authoritative validation still happens inside act().
 */
export function agentTargetRangeRead(ctx) {
  try {
    if (collectCycleCands(ctx).length) return { inRange: true, detail: '' };
    const cands = cycleCandidates(ctx, Infinity);
    const lim = effectiveTargetRange(ctx);
    const limit2 = lim * lim;
    let nearest = null;
    for (let i = 0; i < cands.length; i++) {
      const d2 = cands[i] && cands[i].d2;
      if (!Number.isFinite(d2)) continue;
      if (d2 <= limit2) return { inRange: true, detail: '' };
      if (!nearest || d2 < nearest.d2) nearest = cands[i];
    }
    return { inRange: false, detail: nearest ? targetRangeDetail(ctx, nearest.ref, nearest.d2) : '' };
  } catch {
    return { inRange: false, detail: '' };
  }
}

/** Agent AP/AM engage: clear the double-tap F latch. Does not write throttle. */
/** Shared human double-tap F command; controls remains the input owner. */
export function commandFullStop(ctx) {
  if (!ctx?.input) return;
  ctx.input.throttle = 0;
  ctx.input.fullStop = true;
}

export function agentClearFullStop(ctx) {
  try {
    if (!ctx || !ctx.input || typeof ctx.input !== 'object') return;
    ctx.input.fullStop = false;
  } catch {
    /* ignore */
  }
}

/**
 * Authored pulse: dock | hail | target | reticleLock | afterburner.
 * Same pending* flags as KeyJ/H/T/V/Space. Next update publishes *Pressed one frame, then clears.
 */
export function agentPulse(ctx, edge) {
  try {
    if (typeof edge !== 'string' || !PULSE_EDGES.has(edge)) return 'unknown';
    if (edge === 'dock') {
      if (shouldSkipDockPulse(ctx)) return 'no-service';
      pendingDock = true;
      return '';
    }
    if (edge === 'hail') {
      if (hailPulseBlocked(ctx)) return 'no-service';
      if (lease?.combat) dropLease(ctx, 'hail');
      pendingHail = true;
      return '';
    }
    if (edge === 'target') {
      pendingTarget = true;
      return '';
    }
    if (edge === 'reticleLock') {
      pendingReticleLock = true;
      return '';
    }
    if (edge === 'afterburner') {
      pendingAgentAfterburner = true;
      return '';
    }
    return 'unknown';
  } catch {
    return edge === 'dock' || edge === 'hail' ? 'no-service' : 'unknown';
  }
}

/** Digit1–5 law. Writes ctx.input.weaponGroup only. Token on skip or bad n. */
export function agentSetWeaponGroup(ctx, n) {
  try {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 5) return 'bad-qty';
    if (shouldSkipWeaponGroupDigits(ctx)) return 'no-service';
    if (!ctx || !ctx.input || typeof ctx.input !== 'object') return 'no-service';
    ctx.input.weaponGroup = n;
    return '';
  } catch {
    return 'no-service';
  }
}

/**
 * Cycle (no id) pulses KeyT. id selects an in-range cycle candidate. Does not
 * warp. Issue #316: an id that names a known hull/rock beyond the targeting
 * ceiling refuses token 'range' with a detail sentence (the lock is unchanged);
 * an id that names nothing stays 'no-service'. Inside range, behaviour is
 * unchanged.
 */
export function agentSelectTarget(ctx, id) {
  selectTargetDetail = '';
  try {
    if (ctx && ctx.flags && ctx.flags.docked === true) return 'docked';
    if (!ctx || !ctx.targets || typeof ctx.targets !== 'object') return 'no-service';
    if (id === undefined) {
      if (!collectCycleCands(ctx).length) return 'no-service';
      pendingTarget = true;
      return '';
    }
    if (typeof id !== 'string' && typeof id !== 'number') return 'no-service';
    if (typeof id === 'string' && reservedToken(id)) return 'no-service';
    if (typeof id === 'number' && !Number.isFinite(id)) return 'no-service';
    const hit = matchCycleCand(ctx, collectCycleCands(ctx), id);
    if (hit) {
      if (ctx.targets.current !== hit) {
        ctx.targets.part = null;
        if (interruptedPursuit && interruptedPursuit.target !== hit) interruptedPursuit = null;
      }
      ctx.targets.current = hit;
      return '';
    }
    // A known candidate outside the ceiling is a range refusal, not a
    // service/overlay miss: the caller can fly closer instead of retrying.
    const far = matchCycleCand(ctx, cycleCandidates(ctx, Infinity), id);
    if (far) {
      const d2 = cycleCandD2(ctx, far);
      const lim = effectiveTargetRange(ctx);
      if (Number.isFinite(d2) && d2 > lim * lim) {
        selectTargetDetail = targetRangeDetail(ctx, far, d2);
        return 'range';
      }
    }
    return 'no-service';
  } catch {
    selectTargetDetail = '';
    return 'no-service';
  }
}

function reservedToken(value) {
  return value === '__proto__' || value === 'constructor' || value === 'prototype';
}

function allowedLockKind(t) {
  const k = t && t.lockKind;
  if (k === 'station' || k === 'gate' || k === 'pod' || k === 'landmark') return k;
  return null;
}

/** Rock lock: asteroid list row. Untagged `{position}` is not a rock. */
function isRockLock(t) {
  if (!t || !t.position) return false;
  if (t.lockKind === 'rock') return true;
  if (t.lockKind) return false;
  return !t.object && !t.state;
}

/** Null a rock lock the field no longer holds. Does not touch ship locks. */
function dropStaleRockLock(ctx) {
  const t = ctx.targets.current;
  if (!isRockLock(t)) return;
  const list = ctx.asteroids && ctx.asteroids.list;
  if (!list || list.indexOf(t) < 0) ctx.targets.current = null;
  // Issue #149: a mined-out slot leaves the field; the lock goes with it.
  else if (!(t.radius > 0)) ctx.targets.current = null;
}

function currentSystemDef(ctx) {
  const sysId = ctx.world && ctx.world.currentSystem;
  if (typeof sysId !== 'string' || reservedToken(sysId)) return null;
  if (ctx.systems && Object.hasOwn(ctx.systems, sysId)) return ctx.systems[sysId];
  if (Object.hasOwn(SYSTEMS, sysId)) return SYSTEMS[sysId];
  return null;
}

function dropStaleKindLock(ctx) {
  const t = ctx.targets.current;
  if (!t) return;
  if (t.lockKind == null) return;
  const kind = allowedLockKind(t);
  if (!kind) {
    ctx.targets.current = null;
    return;
  }
  if (kind === 'station') {
    if (!ctx.station || !ctx.station.position) ctx.targets.current = null;
    return;
  }
  if (kind === 'pod') {
    if (!ctx.pods || ctx.pods.indexOf(t.pod) < 0) ctx.targets.current = null;
    return;
  }
  const def = currentSystemDef(ctx);
  if (!def) {
    ctx.targets.current = null;
    return;
  }
  if (kind === 'gate') {
    const to = t.to;
    if (typeof to !== 'string' || reservedToken(to) || !Object.hasOwn(SYSTEMS, to)) {
      ctx.targets.current = null;
      return;
    }
    if (t.hub) {
      const routes = def.hub && def.hub.routes;
      if (!routes || routes.indexOf(to) < 0) ctx.targets.current = null;
      return;
    }
    const gates = def.gates;
    if (!gates) {
      ctx.targets.current = null;
      return;
    }
    for (let i = 0; i < gates.length; i++) {
      if (gates[i] && gates[i].to === to) return;
    }
    ctx.targets.current = null;
    return;
  }
  if (kind === 'landmark') {
    const id = t.id;
    if (typeof id !== 'string' || reservedToken(id)) {
      ctx.targets.current = null;
      return;
    }
    const lms = def.landmarks;
    if (!lms) {
      ctx.targets.current = null;
      return;
    }
    for (let i = 0; i < lms.length; i++) {
      if (lms[i] && lms[i].id === id) return;
    }
    ctx.targets.current = null;
  }
}

const RETICLE_LOCK_MISS = 'Nothing under the reticle.';

function reticleLockBlocked(ctx) {
  if (!ctx.ship?.object) return true;
  if (ctx.flags?.docked) return true;
  if (ctx.gate?.jumping) return true;
  if (ctx.flags?.paused) return true;
  if (ctx.models?.isOpen?.()) return true;
  if (typeof document !== 'undefined' && document.getElementById?.('rw-title')) return true;
  return false;
}

function missReticleLock(ctx) {
  ctx.emit('commLine', { text: RETICLE_LOCK_MISS });
  ctx.emit('reticleLock', { hit: false });
}

/** Direct-hit lock under the visible reticle. Miss does not steal the current lock. */
function tryReticleLock(ctx) {
  if (reticleLockBlocked(ctx)) {
    missReticleLock(ctx);
    return;
  }
  const hit = pickReticleLock(ctx);
  if (!hit) {
    missReticleLock(ctx);
    return;
  }
  if (hit.lockKind != null && !allowedLockKind(hit)) {
    missReticleLock(ctx);
    return;
  }
  if (ctx.targets.current !== hit) {
    ctx.targets.part = null;
    if (interruptedPursuit && interruptedPursuit.target !== hit) interruptedPursuit = null;
  }
  ctx.targets.current = hit;
  ctx.emit('reticleLock', { hit: true });
}

export function initControls(ctx) {
  const { input, config } = ctx;
  const pressed = new Set();
  rebuildTrackedFromBindings(ctx);
  // Session reset: a fresh boot starts with no lease and no sequence history.
  lease = null;
  leaseSeq = 0;
  combatNote = null;
  interruptedPursuit = null;
  pendingAgentAfterburner = false;
  input.agentAfterburnerPressed = false;
  helmMarks.delete(ctx);
  escapeHandoff = false;
  noteLease(ctx, 'idle', 0, '');

  // Mouse / trackpad / keyboard steering state (null = centered).
  let mouseX = null;
  let mouseY = null;
  let lastMouseMoveX = null;
  let lastMouseMoveY = null;
  let helmSource = 'mouse'; // 'mouse' | 'stick' | 'keyboard'
  let fireDown = false;
  let holdSteerDown = false;
  let holdSteerAnchorX = null;
  let holdSteerAnchorY = null;
  let relSteerX = 0;
  let relSteerY = 0;
  let relLastX = null;
  let relLastY = null;
  let kbSteerX = 0;
  let kbSteerY = 0;
  let pendingScrollThrottle = false;
  const RELATIVE_STEER_GAIN = 2.8;
  const RELATIVE_DECAY_RATE = 8.5;
  const KB_STEER_INIT = 0.35;
  const KB_STEER_RAMP = 6.5;
  const holdSteerButton = () => (fireMouseButton === 2 ? 1 : 2);
  const centerReticle = () => {
    mouseX = null;
    mouseY = null;
    holdSteerDown = false;
    holdSteerAnchorX = null;
    holdSteerAnchorY = null;
    relSteerX = 0;
    relSteerY = 0;
    relLastX = null;
    relLastY = null;
    if (ctx.targets && ctx.targets.reticleScreen) {
      ctx.targets.reticleScreen.x = 0;
      ctx.targets.reticleScreen.y = 0;
    }
  };
  reticleNeutralizers.set(ctx, centerReticle);
  // Joystick state (Web Gamepad API — PXN-2113 Pro & generic flight sticks).
  const joyPrevButtons = Object.create(null);
  let joyFireDown = false;
  let joyDriftDown = false;
  let joyThrottleAnchor = null;
  let joyThrottleMovingUntil = 0;
  let joyThrottleKey = '';
  let joyConnectedId = '';
  const JOY_MOUSE_HANDOFF_PX = 4;
  const JOY_THROTTLE_LATCH_EPS = 0.018;
  const JOY_THROTTLE_ACTIVE_EPS = 0.004;
  const JOY_THROTTLE_ACTIVE_SEC = 0.25;
  const JOY_THROTTLE_STOP_ZONE = 0.03;
  const resetJoystickHolds = (clearConnected = false) => {
    joyFireDown = false;
    joyDriftDown = false;
    if (clearConnected) {
      for (const k of Object.keys(joyPrevButtons)) delete joyPrevButtons[k];
      joyThrottleAnchor = null;
      joyThrottleMovingUntil = 0;
      joyThrottleKey = '';
      if (helmSource === 'stick') {
        helmSource = 'mouse';
        mouseX = null;
        mouseY = null;
      }
      joyConnectedId = '';
    }
  };
  const releaseFire = () => {
    fireDown = false;
    joyFireDown = false;
    if (fireKeyCode) pressed.delete(fireKeyCode);
    if (fireAltKeyCode) pressed.delete(fireAltKeyCode);
    input.fireHeld = false;
    if (ctx.flags?.paused === true || ctx.flags?.docked === true) {
      stopRumble(pickGamepad(), { gameplayOnly: true });
    }
  };
  // Silently reconnect any already-paired PXN WebHID device (zero browser popup).
  syncPairedPxnHid().catch(() => {});
  physicalFireReleases.set(ctx, releaseFire);
  let hailWasOpen = ctx.flags.hailOpen === true;
  let chartWasOpen = ctx.flags.chartOpen === true;
  const syncFireOwnership = () => {
    const hailOpen = ctx.flags.hailOpen === true;
    // Hail is a flight-live card: discard the incoming hold, but a fresh
    // flight press must still let the player shoot to break a demand. The
    // card itself already stops mousedown propagation in hail.js.
    if (physicalFireBlocked(ctx) || (hailOpen && !hailWasOpen)) releaseFire();
    hailWasOpen = hailOpen;
  };
  physicalHeld = () => pressed.size > 0 || fireDown || joyFireDown || joyDriftDown;
  // An Escape handoff keeps the live cursor so the first steer sample is the
  // reticle the player sees; every other combat release re-centres it.
  combatRelease = () => {
    if (!escapeHandoff) centerReticle();
    kbSteerX = 0;
    kbSteerY = 0;
    pendingAfterburner = pendingAgentAfterburner = false;
  };
  discardPhysical = () => {
    pressed.clear();
    fireDown = false;
    holdSteerDown = false;
    holdSteerAnchorX = null;
    holdSteerAnchorY = null;
    relSteerX = 0;
    relSteerY = 0;
    kbSteerX = 0;
    kbSteerY = 0;
    pendingScrollThrottle = false;
    joyFireDown = false;
    joyDriftDown = false;
  };

  /**
   * Issue #163: true when an overlay owns Escape (or the ship is not in open
   * flight), so Escape keeps its overlay meaning and does not take the ship.
   */
  const overlayOwnsEscape = () => {
    try {
      const f = ctx.flags || {};
      if (f.paused === true || f.docked === true || f.berthHold === true) return true;
      if (f.hailOpen === true || f.chartOpen === true || f.berthOpen === true || f.holdOpen === true) return true;
      if (ctx.gate && ctx.gate.jumping === true) return true;
      if (playSurfaceBlocked(ctx) === true) return true;
      if (settingsOwnsScreen() === true) return true;
      if (ctx.models?.isOpen?.()) return true;
      if (titleOverlayAttached()) return true;
      const death = ctx.deathApi;
      if (death && typeof death.isOpen === 'function' && death.isOpen() === true) return true;
      return false;
    } catch {
      return true;
    }
  };

  /** Escape in open flight: the only human takeover. Returns true when it took the ship. */
  const humanTakeover = () => {
    let took = false;
    if (lease) {
      escapeHandoff = true;
      try { dropLease(ctx, 'player-override'); } finally { escapeHandoff = false; }
      took = true;
    }
    if (agentOwnsHelm(ctx)) {
      try { helmRelease(ctx, 'input'); } catch { /* helm modules never throw; keep the handoff */ }
      took = true;
    }
    helmMarks.delete(ctx);
    // Keys or a button held through Escape do nothing until released and
    // pressed again (the pause resume rule).
    discardPhysical();
    return took;
  };

  // One-frame edge pulses, captured in handlers and published in update().
  // pendingTarget/Hail/Dock/ReticleLock/Afterburner live at module scope (agentPulse).
  let pendingCamera = false;
  let pendingMatchSpeed = false;
  let pendingAutomine = false;
  let pendingEnginePart = false;

  let lastFTapAt = -Infinity; // performance.now() ms of previous F tap

  const zeroAxesFireDrift = () => {
    pressed.clear();
    fireDown = false;
    holdSteerDown = false;
    holdSteerAnchorX = null;
    holdSteerAnchorY = null;
    relSteerX = 0;
    relSteerY = 0;
    relLastX = null;
    relLastY = null;
    kbSteerX = 0;
    kbSteerY = 0;
    pendingScrollThrottle = false;
    resetJoystickHolds(false);
    stopRumble(pickGamepad());
    // Explicit bounded combat authority survives focus loss (owner decision,
    // issue #61). Release physical holds without discarding the active pilot.
    if (lease?.combat) { mouseX = mouseY = null; expireCombat(ctx); return; }
    dropLease(ctx, 'blur');
    pendingAfterburner = pendingAgentAfterburner = pendingTravelDrive = pendingTarget = pendingHail = pendingDock = pendingCamera = pendingMatchSpeed = pendingReticleLock = pendingAutomine = pendingEnginePart = false;
    input.agentAfterburnerPressed = false;
    input.travelDrivePressed = false;
    input.matchSpeedPressed = false;
    input.reticleLockPressed = false;
    input.throttleHeld = false;
    input.steerX = 0;
    input.steerY = 0;
    input.strafeX = 0;
    input.strafeY = 0;
    input.roll = 0;
    input.fireHeld = false;
    input.driftHeld = false;
    // Throttle setpoint deliberately persists (§5.1 persistent setpoint).
  };

  /**
   * Berth transition neutral (issue #65). Clearing ctx.input is not enough:
   * the held-key Set, the reticle pixel position, the fire button, the F
   * double-tap clock, and the pending edge pulses are all private to this
   * closure and would be republished on the very next update() — an off-centre
   * Launch click would re-steer the nose one frame after release, and a key
   * held through the berth would still deliver thrust. Only controls.js can
   * drop them, so dock() and undock() ask for it through the berth hook.
   *
   * The reticle goes to "not moved yet" (null = screen centre), not to the last
   * cursor pixel, so the first frame out of the berth steers nowhere. A real
   * mousemove restores helm control immediately.
   *
   * The throttle setpoint is zeroed at BOTH transitions. §5.1's "persistent
   * setpoint" covers blur, not the berth: a berth that took the ship must not
   * hold a queued thrust command, and on launch a stale setpoint would fly
   * straight past the 5 s lane that was actually verified.
   *
   * input.fullStop is left alone — it is an explicit "hold station" the player
   * commanded, and a launch under full stop simply holds at the cleared
   * release point, which is exactly as collision-safe as creeping out of it.
   */
  const neutralizeForBerth = (mode) => {
    pressed.clear();
    fireDown = false;
    holdSteerDown = false;
    holdSteerAnchorX = null;
    holdSteerAnchorY = null;
    relSteerX = 0;
    relSteerY = 0;
    relLastX = null;
    relLastY = null;
    kbSteerX = 0;
    kbSteerY = 0;
    pendingScrollThrottle = false;
    resetJoystickHolds(false);
    stopRumble(pickGamepad());
    joyThrottleAnchor = null;
    joyThrottleMovingUntil = 0;
    mouseX = null;
    mouseY = null;
    lastMouseMoveX = null;
    lastMouseMoveY = null;
    lastFTapAt = -Infinity;
    dropLease(ctx, 'berth');
    pendingAfterburner = pendingAgentAfterburner = pendingTravelDrive = pendingTarget = pendingHail = pendingDock = pendingCamera = pendingMatchSpeed = pendingReticleLock = pendingAutomine = pendingEnginePart = false;
    input.steerX = 0;
    input.steerY = 0;
    input.strafeX = 0;
    input.strafeY = 0;
    input.roll = 0;
    input.throttle = 0;
    input.throttleHeld = false;
    input.fireHeld = false;
    input.driftHeld = false;
    input.afterburnerPressed = input.agentAfterburnerPressed = false;
    input.travelDrivePressed = false;
    input.targetPressed = false;
    input.hailPressed = false;
    input.dockPressed = false;
    input.cameraPressed = false;
    input.matchSpeedPressed = false;
    input.reticleLockPressed = false;
    if (ctx.targets && ctx.targets.reticleScreen) {
      ctx.targets.reticleScreen.x = 0;
      ctx.targets.reticleScreen.y = 0;
    }
  };
  registerBerthInput(ctx, (_ctx, mode) => neutralizeForBerth(mode));

  window.addEventListener('keydown', (e) => {
    // Docked native controls own their keys before flight default prevention.
    // In particular, Space must activate a focused button and arrows must
    // remain available to a select/input. Keyup below still clears old holds.
    if (ctx.flags?.docked === true) {
      if (nodeOwnsKeys(e.target) || nodeOwnsKeys(document.activeElement)) return;
    }
    const code = decodeKeyCode(e);
    const ownedId = codeToOwned.get(code);
    const isKbSteer = ownedId === 'pitchUp' || ownedId === 'pitchDown'
      || ownedId === 'yawLeft' || ownedId === 'yawRight';
    const isCenterReticle = ownedId === 'centerReticle';
    const isFireKey = (!!fireKeyCode && code === fireKeyCode) || (!!fireAltKeyCode && code === fireAltKeyCode);
    const focusOwns = nodeOwnsKeys(e.target) || nodeOwnsKeys(document.activeElement);
    // Space (or any rebound owner) is swallowed iff it is a stored command code.
    // Arrow steering only prevents page scroll in open flight when no UI control holds focus.
    if (PREVENT_DEFAULT.has(code)) {
      e.preventDefault();
    } else if (isKbSteer && !focusOwns && !physicalFireBlocked(ctx) && ctx.flags?.hailOpen !== true) {
      e.preventDefault();
    }
    if (isFireKey) {
      syncFireOwnership();
      if (physicalFireBlocked(ctx)) return;
    }
    try {
      // Intentional Settings / Pilot's Guide mutex: skip all TRACKED while open.
      if (typeof settingsOwnsScreen === 'function' && settingsOwnsScreen() === true) return;
      if (typeof guideOwnsScreen === 'function' && guideOwnsScreen(ctx) === true) return;
    } catch { /* helper miss: keep flight keys */ }
    // Issue #163: Escape is the only human takeover while the agent owns the
    // ship. Under an overlay it keeps its overlay meaning (never rebindable).
    if (code === 'Escape') {
      if (!e.repeat && !overlayOwnsEscape()) {
        const took = humanTakeover();
        if (!took) {
          try { autopilotCancel(ctx, 'cancel'); } catch { /* never throw */ }
          if (ctx.automine && ctx.automine.engaged) {
            disengageAutomine(ctx, 'cancel');
          }
        }
      }
      return;
    }
    // Hail responses already own digits 1–9. Deliberate negotiation takes
    // over before their existing menu routing skips the flight handler.
    if (!e.repeat && lease?.combat && ctx.flags.hailOpen && isMenuDigitCode(code)
        && hailDigitsAllowed(ctx) !== false) {
      const n = code.charCodeAt(5) - 48;
      const card = ctx.hailApi?.peek?.();
      if (card?.open && n >= 1 && n <= card.intents?.length) dropLease(ctx, 'player-override');
    }
    if (e.repeat || !TRACKED.has(code)) return;
    // Paused: the system loop is frozen (main.js), so a keydown now must not
    // buffer a gameplay edge or write throttle/weapon state for resume. Pause,
    // settings, and menu listeners are separate window listeners — this handler
    // never stops propagation — and keyup below stays unconditional so a
    // pre-pause hold released during pause is not stuck on resume.
    if (ctx.flags && ctx.flags.paused === true) return;
    if (stationOrHailOwns(ctx) && skipStationHailCode(code)) return;
    const id = ownedId;
    // Keyboard pitch/yaw and reticle recenter yield to overlays, docked menus,
    // and focused form/button controls (Market arrows, slipstream picker, selects).
    if ((isKbSteer || isCenterReticle) && (physicalFireBlocked(ctx) || focusOwns)) return;
    // Issue #163: while the agent owns the ship a flight key is discarded,
    // not buffered and not a takeover. Camera stays a view control.
    if (id !== 'camera' && agentOwnsShip(ctx)) return;
    pressed.add(code);

    if (isKbSteer) {
      helmSource = 'keyboard';
      centerReticle();
    } else if (isCenterReticle) {
      centerReticle();
    } else if (id === 'afterburner') pendingAfterburner = true;
    else if (id === 'travelDrive') pendingTravelDrive = true;
    else if (id === 'targetCycle') pendingTarget = true;
    else if (id === 'hail') pendingHail = true;
    else if (id === 'dock') {
      if (!shouldSkipDockPulse(ctx)) pendingDock = true;
    } else if (id === 'camera') pendingCamera = true;
    else if (id === 'matchSpeed') pendingMatchSpeed = true;
    else if (id === 'reticleLock') pendingReticleLock = true;
    else if (id === 'automine') {
      if (!reticleLockBlocked(ctx)) pendingAutomine = true;
    } else if (id === 'enginePart') pendingEnginePart = true;
    else if (id === 'throttleDown') {
      const now = performance.now();
      if (now - lastFTapAt <= DOUBLE_TAP_MS) {
        commandFullStop(ctx); // doc §5.1: double-tap commands FULL stop (not creep)
      }
      lastFTapAt = now;
    } else if (id === 'wpn1' || id === 'wpn2' || id === 'wpn3' || id === 'wpn4' || id === 'wpn5') {
      if (id === 'wpn1' && e.shiftKey && !stationOrHailOwns(ctx)) {
        // X4 muscle memory: Shift+1 toggles Travel Drive.
        pendingTravelDrive = true;
      } else if (!(isMenuDigitCode(code) && shouldSkipWeaponGroupDigits(ctx))) {
        input.weaponGroup = id.charCodeAt(3) - 48;
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    const code = decodeKeyCode(e);
    if (!code) return;
    pressed.delete(code);
  });

  // Issue #163: pointer motion and clicks never take the ship from the agent.
  // The cursor is still recorded so the reticle is correct at handoff.
  window.addEventListener('mousemove', (e) => {
    const cx = e.clientX;
    const cy = e.clientY;
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    // While the Galaxy/System Map is open, pointer movement belongs strictly
    // to map interaction and must never steer the ship.
    if (ctx.flags?.chartOpen === true && !agentOwnsShip(ctx)) {
      relLastX = cx;
      relLastY = cy;
      lastMouseMoveX = cx;
      lastMouseMoveY = cy;
      return;
    }
    const overHud = isInteractiveHudTarget(e.target);
    const mode = sanitizeSteeringMode(ctx.settings && ctx.settings.steeringMode);
    if (overHud && !holdSteerDown && !agentOwnsShip(ctx)) {
      relLastX = cx;
      relLastY = cy;
      return;
    }

    const movedEnough = lastMouseMoveX === null
      || Math.hypot(cx - lastMouseMoveX, cy - lastMouseMoveY) >= JOY_MOUSE_HANDOFF_PX;

    if (helmSource !== 'mouse') {
      if (movedEnough) {
        helmSource = 'mouse';
        lastMouseMoveX = cx;
        lastMouseMoveY = cy;
        mouseX = cx;
        mouseY = cy;
        relLastX = cx;
        relLastY = cy;
      }
      return;
    }

    // After explicit reticle recenter (mouseX === null), require intentional
    // pointer motion (>= JOY_MOUSE_HANDOFF_PX) before waking mouse steering.
    if (mouseX === null && !movedEnough) return;

    if (mode === 'relative' && !physicalFireBlocked(ctx) && !agentOwnsShip(ctx)) {
      if (relLastX !== null && relLastY !== null) {
        const dx = cx - relLastX;
        const dy = cy - relLastY;
        const vwNow = window.innerWidth || 1280;
        const vhNow = window.innerHeight || 720;
        const radiusNow = RETICLE_RADIUS_FRACTION * Math.min(vwNow, vhNow);
        const gainNow = clampMouseSensitivity(ctx.settings && ctx.settings.mouseSensitivity);
        if (radiusNow > 0 && (dx !== 0 || dy !== 0)) {
          const scale = (RELATIVE_STEER_GAIN * gainNow) / radiusNow;
          relSteerX = Math.max(-1, Math.min(1, relSteerX + dx * scale));
          relSteerY = Math.max(-1, Math.min(1, relSteerY - dy * scale));
        }
      }
      relLastX = cx;
      relLastY = cy;
    } else {
      relLastX = cx;
      relLastY = cy;
    }

    lastMouseMoveX = cx;
    lastMouseMoveY = cy;
    mouseX = cx;
    mouseY = cy;
  });

  window.addEventListener('mousedown', (e) => {
    // Interactive HUD widgets never fire weapons or yank the ship's nose.
    if (isInteractiveHudTarget(e.target)) {
      if (!agentOwnsShip(ctx)) centerReticle();
      return;
    }
    // While the agent owns the ship a click still records the cursor, so a
    // later Escape steers from the point the player is actually at.
    if (agentOwnsShip(ctx) && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
      mouseX = e.clientX; mouseY = e.clientY;
    }
    const mode = sanitizeSteeringMode(ctx.settings && ctx.settings.steeringMode);
    const steerBtn = holdSteerButton();
    if (mode === 'holdToSteer' && e.button === steerBtn) {
      if (!physicalFireBlocked(ctx) && !agentOwnsShip(ctx)) {
        holdSteerDown = true;
        holdSteerAnchorX = Number.isFinite(e.clientX) ? e.clientX : (window.innerWidth || 1280) / 2;
        holdSteerAnchorY = Number.isFinite(e.clientY) ? e.clientY : (window.innerHeight || 720) / 2;
        mouseX = holdSteerAnchorX;
        mouseY = holdSteerAnchorY;
        lastMouseMoveX = holdSteerAnchorX;
        lastMouseMoveY = holdSteerAnchorY;
        helmSource = 'mouse';
        e.preventDefault?.();
      }
    }
    if (fireMouseButton >= 0 && e.button === fireMouseButton) {
      syncFireOwnership();
      // A fire edge while the agent owns the ship is discarded, not buffered.
      if (!physicalFireBlocked(ctx) && !agentOwnsShip(ctx)) {
        fireDown = true;
        if (helmSource !== 'keyboard') helmSource = 'mouse';
      }
    }
    if (fireMouseButton === 1 && e.button === 1) e.preventDefault();
    if (fireMouseButton === 2 && e.button === 2) e.preventDefault();
  });

  window.addEventListener('mouseup', (e) => {
    if (fireMouseButton >= 0 && e.button === fireMouseButton) fireDown = false;
    if (e.button === holdSteerButton()) {
      holdSteerDown = false;
      holdSteerAnchorX = null;
      holdSteerAnchorY = null;
    }
  });

  window.addEventListener('auxclick', (e) => {
    if (fireMouseButton === 1 && e.button === 1) e.preventDefault();
  });

  window.addEventListener('contextmenu', (e) => {
    const mode = sanitizeSteeringMode(ctx.settings && ctx.settings.steeringMode);
    const rmbSteer = mode === 'holdToSteer' && holdSteerButton() === 2
      && !physicalFireBlocked(ctx) && !isInteractiveHudTarget(e.target);
    if (fireMouseButton === 2 || rmbSteer) e.preventDefault();
  });

  window.addEventListener('wheel', (e) => {
    if (ctx.settings && ctx.settings.scrollThrottle === false) return;
    if (e.ctrlKey === true) return; // preserve browser pinch-to-zoom
    if (physicalFireBlocked(ctx) || agentOwnsShip(ctx)) return;
    if (ctx.flags && ctx.flags.hailOpen === true) return;
    if (isInteractiveHudTarget(e.target)) return;
    const step = computeWheelThrottleStep(e.deltaY, e.deltaMode);
    if (step === 0) return;
    if (step > 0) {
      input.fullStop = false;
      input.throttle = Math.min(1, Math.max(0, input.throttle + step));
    } else {
      const next = Math.max(0, input.throttle + step);
      input.throttle = next;
      if (next <= 0.001) {
        input.throttle = 0;
        input.fullStop = true;
      }
    }
    pendingScrollThrottle = true;
    const gpNow = pickGamepad();
    if (gpNow) {
      const sampleNow = sampleGamepad(gpNow, ctx.settings && ctx.settings.joystick);
      if (sampleNow && sampleNow.throttle !== null) {
        joyThrottleAnchor = sampleNow.throttle;
        joyThrottleMovingUntil = 0;
      }
    }
    e.preventDefault?.();
  }, { passive: false });

  window.addEventListener('blur', zeroAxesFireDrift);
  window.addEventListener('gamepadconnected', () => {
    syncPairedPxnHid().catch(() => {});
  });
  window.addEventListener('gamepaddisconnected', () => {
    resetJoystickHolds(true);
    stopRumble();
    const kbOrMouseFire = (fireMouseButton >= 0 ? fireDown : (!!fireKeyCode && pressed.has(fireKeyCode)))
      || (!!fireAltKeyCode && pressed.has(fireAltKeyCode));
    if (!kbOrMouseFire) input.fireHeld = false;
  });
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopRumble(pickGamepad());
      else syncPairedPxnHid().catch(() => {});
    });
  }

  // Human-readable lines for the HUD (filled once here, per contract).
  config.controls.push(
    'Mouse — steer toward reticle · Arrows — pitch / yaw · ` — center reticle',
    'Scroll / two-finger — throttle',
    'W/S — vertical strafe (W = up)',
    'A/D — lateral strafe (D = right)',
    'Q/E — roll left / right (set your up)',
    'R/F (hold) — throttle up / down · double-tap F — full stop',
    'Space — afterburner',
    'Shift (hold) — vector-hold drift',
    'LMB or / (hold) — fire',
    '1/2/3/4/5 — weapon group: cannon / disruptor / mining / missiles / psionic',
    'T — cycle target (hostiles first in combat)',
    'V — lock under reticle',
    'N — automine locked asteroid',
    'H — hail · J — dock · C — camera (chase / third / first-person)',
    'X — match lock speed',
    'K — engine on lock (after shields)',
    'G — cycle hub route at a Lamplighter junction',
    'M — galaxy chart',
    'L — berth records (save/load)',
    'P — pause',
  );

  return {
    update(dt) {
      const has = (code) => pressed.has(code);

      // Discard ownership-crossing holds before sampling joystick edges so an
      // incoming hail clears any prior hold while a fresh trigger press fires.
      syncFireOwnership();

      // --- Web Gamepad / Flight Stick poll (PXN-2113 Pro & generic sticks).
      const gp = pickGamepad();
      const joyCfg = ctx.settings && ctx.settings.joystick;
      const gpSample = gp ? sampleGamepad(gp, joyCfg) : null;
      const joyBlocked = physicalFireBlocked(ctx);
      const joyAgentOwn = agentOwnsShip(ctx);
      const joyStationHail = stationOrHailOwns(ctx);

      if (!gpSample) {
        if (joyConnectedId) resetJoystickHolds(true);
      } else {
        const tKey = `${joyCfg?.axes?.throttle ?? ''}:${joyCfg?.invertThrottle !== false ? 1 : 0}`;
        if (gpSample.id !== joyConnectedId || tKey !== joyThrottleKey) {
          const isNewPad = gpSample.id !== joyConnectedId;
          joyConnectedId = gpSample.id;
          joyThrottleKey = tKey;
          joyThrottleAnchor = null;
          joyThrottleMovingUntil = 0;
          if (isNewPad) syncPairedPxnHid().catch(() => {});
        }
        const btns = gpSample.buttons;
        for (const id of Object.keys(btns)) {
          const nowDown = btns[id] === true;
          const wasDown = joyPrevButtons[id] === true;
          const rising = nowDown && !wasDown;
          joyPrevButtons[id] = nowDown;

          if (id === 'fire') {
            if (!nowDown) joyFireDown = false;
            else if (rising && !joyBlocked && !joyAgentOwn) {
              joyFireDown = true;
              helmSource = 'stick';
            }
            continue;
          }
          if (id === 'drift') {
            if (!nowDown) joyDriftDown = false;
            else if (rising && !joyBlocked && !joyAgentOwn) {
              joyDriftDown = true;
              helmSource = 'stick';
            }
            continue;
          }
          if (id === 'camera') {
            // Camera stays live while agent owns ship (view control, issue #163).
            if (rising && !joyBlocked) pendingCamera = true;
            continue;
          }
          if (!rising || joyBlocked || joyAgentOwn) continue;
          helmSource = 'stick';
          if (id === 'afterburner') pendingAfterburner = true;
          else if (id === 'targetCycle') pendingTarget = true;
          else if (id === 'reticleLock') pendingReticleLock = true;
          else if (id === 'matchSpeed') pendingMatchSpeed = true;
          else if (id === 'dock') {
            if (!joyStationHail && !shouldSkipDockPulse(ctx)) pendingDock = true;
          } else if (id === 'hail') {
            if (!joyStationHail) pendingHail = true;
          } else if (id === 'automine') {
            if (!reticleLockBlocked(ctx)) pendingAutomine = true;
          } else if (id === 'enginePart') pendingEnginePart = true;
          else if (id === 'fullStop') commandFullStop(ctx);
          else if (id === 'weaponNext') {
            if (!joyStationHail) {
              const cur = (input.weaponGroup >= 1 && input.weaponGroup <= 5) ? input.weaponGroup : 1;
              input.weaponGroup = (cur % 5) + 1;
            }
          } else if (id === 'weaponPrev') {
            if (!joyStationHail) {
              const cur = (input.weaponGroup >= 1 && input.weaponGroup <= 5) ? input.weaponGroup : 1;
              input.weaponGroup = ((cur + 3) % 5) + 1;
            }
          }
        }
        if (joyBlocked || joyAgentOwn) {
          joyFireDown = false;
          joyDriftDown = false;
          if (gpSample.throttle !== null) {
            joyThrottleAnchor = gpSample.throttle;
            joyThrottleMovingUntil = 0;
          }
        } else if (gpSample.stickActive) {
          helmSource = 'stick';
        }
      }

      // --- Publish one-frame edge pulses (later systems see them this frame).
      // Agent act({ name:'dock' }) sets pendingDock; this publish is the next update.
      input.afterburnerPressed = pendingAfterburner || pendingAgentAfterburner;
      input.agentAfterburnerPressed = pendingAgentAfterburner && !pendingAfterburner;
      input.travelDrivePressed = pendingTravelDrive;
      input.targetPressed = pendingTarget;
      input.hailPressed = pendingHail;
      input.dockPressed = pendingDock;
      input.cameraPressed = pendingCamera;
      input.matchSpeedPressed = pendingMatchSpeed;
      input.reticleLockPressed = pendingReticleLock;
      const automineTap = pendingAutomine;
      const enginePartTap = pendingEnginePart;
      input.throttleHeld = has(snap.throttleUp) || has(snap.throttleDown) || pendingScrollThrottle;
      pendingScrollThrottle = false;
      pendingAfterburner = pendingAgentAfterburner = pendingTravelDrive = pendingTarget = pendingHail = pendingDock = pendingCamera = pendingMatchSpeed = pendingReticleLock = pendingAutomine = pendingEnginePart = false;

      if (input.cameraPressed) {
        const order = ['chase', 'third', 'first'];
        const cur = ctx.flags.camera || (ctx.flags.firstPerson ? 'first' : 'chase');
        const i = order.indexOf(cur);
        const next = order[(i < 0 ? 0 : i + 1) % 3];
        ctx.flags.camera = next;
        ctx.flags.firstPerson = next === 'first';
      }

      // Stale rock / kind lock: jump, scoop, despawn, and systemLoaded drop.
      let recoveredThisFrame = false;
      const evs = ctx.lastEvents;
      if (ctx.flags?.paused === true || ctx.flags?.docked === true || joyCfg?.enabled === false || joyCfg?.vibration === false) {
        // Silence active gameplay rumble when vibration is disabled or flight is inactive,
        // without killing Settings preview test pulses or spamming idle USB stop reports.
        stopRumble(gp, { gameplayOnly: true });
      } else if (Array.isArray(evs) && evs.length > 0) {
        const rumblePulse = strongestEnemyHitRumble(evs, ctx.player, joyCfg);
        if (rumblePulse) triggerRumbleOrReconnect(rumblePulse, gp);
      }
      for (let i = 0; i < evs.length; i++) {
        const typ = evs[i].type;
        if (typ === 'systemLoaded') {
          if (ctx.targets.current && ctx.targets.current.lockKind) ctx.targets.current = null;
          dropStaleRockLock(ctx);
        }
        if (typ === 'podCollected') dropStaleKindLock(ctx);
        // Issue #125: a recovered hull comes back at rest. The setpoint the
        // player held at the moment of loss must not fly her straight out of
        // the berth (or the autosave point) before she has seen where she is.
        if (typ === 'recovered') {
          recoveredThisFrame = true;
          input.throttle = 0;
          input.throttleHeld = false;
          joyThrottleAnchor = null;
          joyThrottleMovingUntil = 0;
        }
      }
      dropStaleRockLock(ctx);
      dropStaleKindLock(ctx);

      if (input.targetPressed) cycleTarget(ctx);
      dropPartIfNotShip(ctx);
      if (enginePartTap) toggleEnginePart(ctx);

      // --- Reticle / Trackpad / Keyboard / Stick steering ---
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const cx = vw / 2;
      const cy = vh / 2;
      const radius = RETICLE_RADIUS_FRACTION * Math.min(vw, vh);
      const gain = clampMouseSensitivity(ctx.settings && ctx.settings.mouseSensitivity);
      const deadzone = clampMouseDeadzone(ctx.settings && ctx.settings.mouseDeadzone);
      const curve = clampMouseCurve(ctx.settings && ctx.settings.mouseCurve);
      const steerMode = sanitizeSteeringMode(ctx.settings && ctx.settings.steeringMode);
      const invX = !!(ctx.settings && ctx.settings.invertX === true);
      const invY = !!(ctx.settings && ctx.settings.invertY === true);

      const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0.016;
      const kbSteerBlocked = joyBlocked || joyAgentOwn;
      const kbYawCmd = kbSteerBlocked ? 0 : ((has(snap.yawRight) ? 1 : 0) - (has(snap.yawLeft) ? 1 : 0));
      const kbPitchCmd = kbSteerBlocked ? 0 : ((has(snap.pitchUp) ? 1 : 0) - (has(snap.pitchDown) ? 1 : 0));
      const kbSteerActive = kbYawCmd !== 0 || kbPitchCmd !== 0;

      if (kbYawCmd !== 0) {
        if (Math.sign(kbSteerX) !== kbYawCmd) kbSteerX = kbYawCmd * KB_STEER_INIT;
        else kbSteerX = Math.max(-1, Math.min(1, kbSteerX + kbYawCmd * KB_STEER_RAMP * safeDt));
      } else {
        kbSteerX = 0;
      }
      if (kbPitchCmd !== 0) {
        if (Math.sign(kbSteerY) !== kbPitchCmd) kbSteerY = kbPitchCmd * KB_STEER_INIT;
        else kbSteerY = Math.max(-1, Math.min(1, kbSteerY + kbPitchCmd * KB_STEER_RAMP * safeDt));
      } else {
        kbSteerY = 0;
      }
      if (kbSteerActive) {
        helmSource = 'keyboard';
        mouseX = null;
        mouseY = null;
        relSteerX = 0;
        relSteerY = 0;
        holdSteerDown = false;
      }

      if (steerMode === 'relative' && !joyBlocked) {
        const decay = Math.exp(-RELATIVE_DECAY_RATE * safeDt);
        relSteerX *= decay;
        relSteerY *= decay;
        if (Math.abs(relSteerX) < 0.004) relSteerX = 0;
        if (Math.abs(relSteerY) < 0.004) relSteerY = 0;
      } else {
        relSteerX = 0;
        relSteerY = 0;
      }

      const chartOpenNow = ctx.flags?.chartOpen === true;
      if (chartOpenNow !== chartWasOpen) {
        chartWasOpen = chartOpenNow;
        if (!agentOwnsShip(ctx)) centerReticle();
      }
      if (joyBlocked && holdSteerDown) {
        holdSteerDown = false;
        holdSteerAnchorX = null;
        holdSteerAnchorY = null;
      }

      let ox = 0;
      let oy = 0;
      let sx = 0;
      let sy = 0;

      if (helmSource === 'stick' && gpSample) {
        sx = joyBlocked ? 0 : gpSample.steerX;
        sy = joyBlocked ? 0 : gpSample.steerY;
        ox = 0;
        oy = 0;
      } else if (helmSource === 'keyboard') {
        sx = invX ? -kbSteerX : kbSteerX;
        sy = invY ? -kbSteerY : kbSteerY;
        ox = 0;
        oy = 0;
      } else if (steerMode === 'relative') {
        const shaped = shapeRelativeSteer(relSteerX, relSteerY, deadzone, curve, invX, invY);
        sx = joyBlocked ? 0 : shaped.sx;
        sy = joyBlocked ? 0 : shaped.sy;
        ox = joyBlocked ? 0 : relSteerX * radius * 0.45;
        oy = joyBlocked ? 0 : -relSteerY * radius * 0.45;
      } else if (steerMode === 'holdToSteer') {
        if (holdSteerDown && !joyBlocked && holdSteerAnchorX !== null && holdSteerAnchorY !== null) {
          const rawOx = (mouseX ?? holdSteerAnchorX) - holdSteerAnchorX;
          const rawOy = (mouseY ?? holdSteerAnchorY) - holdSteerAnchorY;
          const shaped = shapeVirtualStick(rawOx, rawOy, radius, deadzone, curve, gain, invX, invY);
          sx = shaped.sx;
          sy = shaped.sy;
          ox = shaped.rx;
          oy = shaped.ry;
        }
      } else if (!chartOpenNow) {
        const rawOx = (mouseX ?? cx) - cx;
        const rawOy = (mouseY ?? cy) - cy;
        const shaped = shapeVirtualStick(rawOx, rawOy, radius, deadzone, curve, gain, invX, invY);
        sx = shaped.sx;
        sy = shaped.sy;
        ox = shaped.rx;
        oy = shaped.ry;
      }
      // Issue #163: an agent-engaged helm flies the hull; the reticle still
      // follows the cursor, but the human steer sample is not published.
      const agentHelm = agentOwnsHelm(ctx);
      if (agentHelm) discardPhysical();
      else if (helmMarks.get(ctx) === true) helmMarks.delete(ctx); // helm ended or Agent Play off
      input.steerX = agentHelm ? 0 : sx;
      input.steerY = agentHelm ? 0 : sy;
      // Pixel offset from screen center (0,0 = centered) — HUD re-centers it.
      // Helm invert/gain must not move the pip; KeyV still locks under the cursor.
      ctx.targets.reticleScreen.x = ox;
      ctx.targets.reticleScreen.y = oy;

      if (input.reticleLockPressed) tryReticleLock(ctx);

      if (automineTap && !reticleLockBlocked(ctx)) {
        if (ctx.automine && ctx.automine.engaged) {
          disengageAutomine(ctx, 'cancel');
        } else {
          const token = tryEngageAutomine(ctx);
          if (!token) {
            input.weaponGroup = 3;
          } else {
            const line = amLine(token);
            if (line) ctx.emit('commLine', { text: line });
          }
        }
      }

      const joyLive = gpSample && !joyBlocked && !agentHelm && !joyAgentOwn;
      const kbStrafeX = (has(snap.strafeRight) ? 1 : 0) - (has(snap.strafeLeft) ? 1 : 0);
      const kbStrafeY = (has(snap.strafeUp) ? 1 : 0) - (has(snap.strafeDown) ? 1 : 0);
      const kbRoll = (has(snap.rollRight) ? 1 : 0) - (has(snap.rollLeft) ? 1 : 0);
      input.strafeX = Math.max(-1, Math.min(1, kbStrafeX + (joyLive ? gpSample.strafeX : 0)));
      input.strafeY = Math.max(-1, Math.min(1, kbStrafeY + (joyLive ? gpSample.strafeY : 0)));
      input.roll = Math.max(-1, Math.min(1, kbRoll + (joyLive ? gpSample.roll : 0)));

      // --- Held buttons.
      input.driftHeld = has(snap.drift) || (snap.drift === 'ShiftLeft' && has('ShiftRight')) || joyDriftDown;
      // Discard ownership-crossing holds, rather than merely masking their
      // output: closing the surface requires a fresh press to fire again.
      syncFireOwnership();
      const fireHeldNow = (fireMouseButton >= 0 ? fireDown : (!!fireKeyCode && has(fireKeyCode)))
        || (!!fireAltKeyCode && has(fireAltKeyCode))
        || joyFireDown;
      input.fireHeld = fireHeldNow && ctx.flags.chartOpen !== true && ctx.flags.holdOpen !== true;

      // --- Persistent throttle setpoint: hold-to-ramp (§5.1) + joystick slider.
      const throttleDir = (has(snap.throttleUp) ? 1 : 0) - (has(snap.throttleDown) ? 1 : 0);
      if (throttleDir > 0) input.fullStop = false; // thrust command cancels full stop
      if (throttleDir !== 0) {
        input.throttle = Math.min(
          1,
          Math.max(0, input.throttle + throttleDir * THROTTLE_RAMP_RATE * dt),
        );
        if (gpSample && gpSample.throttle !== null) {
          joyThrottleAnchor = gpSample.throttle;
          joyThrottleMovingUntil = 0;
        }
      } else if (joyLive && gpSample.throttle !== null) {
        const tVal = gpSample.throttle;
        if (recoveredThisFrame) {
          joyThrottleAnchor = tVal;
          joyThrottleMovingUntil = 0;
        } else if (gpSample.throttleMode === 'direct') {
          if (joyThrottleAnchor === null) {
            joyThrottleAnchor = tVal;
          } else if (Math.abs(tVal - joyThrottleAnchor) >= JOY_THROTTLE_LATCH_EPS) {
            joyThrottleAnchor = tVal;
            input.throttleHeld = true;
          }
          if (tVal <= JOY_THROTTLE_STOP_ZONE) {
            input.throttle = 0;
            input.fullStop = true;
          } else {
            input.fullStop = false;
            input.throttle = tVal;
          }
        } else {
          // Default 'latch' mode: ignore untouched slider / pot jitter so R/F,
          // matchSpeed, recovery, and berth launch stay rock-steady.
          if (joyThrottleAnchor === null) {
            joyThrottleAnchor = tVal;
          } else {
            const nowSec = wallNow();
            const eps = nowSec < joyThrottleMovingUntil ? JOY_THROTTLE_ACTIVE_EPS : JOY_THROTTLE_LATCH_EPS;
            if (Math.abs(tVal - joyThrottleAnchor) >= eps) {
              joyThrottleAnchor = tVal;
              joyThrottleMovingUntil = nowSec + JOY_THROTTLE_ACTIVE_SEC;
              input.throttleHeld = true;
              if (tVal <= JOY_THROTTLE_STOP_ZONE) {
                input.throttle = 0;
                input.fullStop = true;
              } else {
                input.fullStop = false;
                input.throttle = tVal;
              }
            }
          }
        }
      }

      // --- Agent control lease (v2). Re-gated every tick; any unsafe
      // transition drops it before the value write, so fire can never stick.
      clearInterruptedPursuitIfInvalid(ctx);
      if (lease) {
        expireCombat(ctx);
      }
      if (lease) {
        if (lease.combat && ctx.agent?.optIn !== true) dropLease(ctx, 'opt-in');
        if (lease?.combat && ctx.player?.destroyed) dropLease(ctx, 'dead');
      }
      if (lease) {
        const now = ctx.world && Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
        if (now >= lease.expiresAt) {
          dropLease(ctx, 'expired');
        } else {
          const gate = leaseGateToken(ctx, !!lease.combat);
          if (gate) dropLease(ctx, gate);
        }
        if (lease) {
          const evs = ctx.lastEvents;
          if (Array.isArray(evs)) {
            for (let i = 0; i < evs.length; i++) {
              const typ = evs[i] && evs[i].type;
              if (typ === 'playerDestroyed') { dropLease(ctx, 'dead'); break; }
              if (typ === 'systemLoaded') { dropLease(ctx, 'jump'); break; }
              if (typ === 'docked') { dropLease(ctx, 'docked'); break; }
            }
          }
        }
        // Issue #163: physical flight input no longer drops the lease; the
        // listeners discard it while the agent owns the ship. Escape is the
        // only takeover (see humanTakeover above).
      }
      if (lease?.combat) {
        let reason;
        try { reason = combatTick(ctx, lease); } catch { reason = 'no-service'; }
        if (reason) dropLease(ctx, reason);
      }
      if (lease) {
        input.steerX = lease.steerX;
        // Raw API pitch is mouse-style screen Y (positive means nose down).
        // Combat computes flight-space pitch; keep its and the human reticle's
        // positive-up convention unchanged at the shared ship input boundary.
        input.steerY = lease.combat ? lease.steerY : (-lease.steerY || 0);
        input.strafeX = lease.strafeX;
        input.strafeY = lease.strafeY;
        input.roll = lease.roll;
        input.fireHeld = lease.fire && ctx.flags.chartOpen !== true && ctx.flags.holdOpen !== true;
        input.driftHeld = lease.drift;
        if (lease.combat) {
          input.agentBurnerHeld = lease.burner === true;
          input.afterburnerPressed = lease.burnerEdge === true;
          input.agentAfterburnerPressed = false;
        }
        if (lease.throttle !== null) {
          if (lease.throttle <= 0) {
            // Player-equivalent full stop (double-tap F).
            input.throttle = 0;
            input.fullStop = true;
          } else {
            input.fullStop = false;
            const diff = lease.throttle - input.throttle;
            const step = THROTTLE_RAMP_RATE * dt;
            input.throttle = Math.abs(diff) <= step
              ? lease.throttle
              : input.throttle + Math.sign(diff) * step;
          }
        }
        if (lease.combat) defenseApplied(ctx, lease.combat);
      }
    },
  };
}
