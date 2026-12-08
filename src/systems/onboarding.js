import { ORIGINS, U } from '../game/state.js';
import { codeOf, shortLabel } from './bindings.js';
import { sanitizeSteeringMode } from './flight-input.js';
import { clearPhysicalFire, neutralizeReticle } from './controls.js';
import {
  guideOwnsScreen,
  settingsOwnsScreen,
  titleOwnsScreen,
} from './overlay-policy.js';

/**
 * Onboarding — action-verified 6-step first-flight checklist + contextual hints (#465).
 *
 * Replaces dismiss-on-any-key toast flashes with a calm, non-blocking,
 * action-verified first-flight checklist after authored world.origin:
 *   1. look     — Steer & Center (turn nose, then level/center helm)
 *   2. throttle — Throttle & Full Stop (adjust throttle + double-tap F full stop)
 *   3. dock     — Dock at Home Station (approach station & press J)
 *   4. station  — Station Desk Orientation (non-modal docked strip; job/trade/launch)
 *   5. chart    — Chart & Travel (open Galaxy Chart M, plot route or jump)
 *   6. sensors  — Sensors, Hailing & Hold (target T, hail H, or Hold Manifest I)
 *
 * Contextual hints (gate, combat, mine, feed, repair, saved) continue to fire
 * after the first-flight checklist completes or is dismissed.
 *
 * Persistence: reuses existing JSON-safe ctx.world.onboarding.seen (no new
 * WORLD_FIELDS). Each tutorial step ID is pushed into seen only when completed,
 * skipped, or dismissed. Legacy saves that already contain all 6 pre-#465 lesson
 * IDs ['look','throttle','target','hail','dock','chart'] are treated as having
 * completed the tutorial so they advance straight to contextual hints.
 *
 * Invariants:
 * - Never writes ctx.flags.paused or auto-opens chart/hail/berth/hold.
 * - Never uses innerHTML (textContent only).
 * - Outside the 80 px HUD-01 reticle hub; respects ctx.settings.hints,
 *   --rw-text-scale, rw-colorblind, rw-contrast, and rw-reduced-motion.
 * - Action buttons neutralize reticle & stop mousedown propagation so clicking
 *   Skip/Guide/Dismiss never fires weapons or hijacks steering.
 * - Zero allocation on steady-state update(dt).
 */

const CONTEXT_HINT_DURATION = 8; // s for one-line contextual hints
const COMPLETE_BANNER_DURATION = 4.5; // s for brief completion note
const STEER_ACTIVE_THRESH = 0.14;
const STEER_SETTLE_THRESH = 0.10;
const STEER_SETTLE_SEC = 0.15;
const THROTTLE_DELTA_THRESH = 0.06;

export const TUTORIAL_STEP_IDS = Object.freeze([
  'look',
  'throttle',
  'dock',
  'station',
  'chart',
  'sensors',
]);

const LEGACY_LESSON_IDS = Object.freeze([
  'look',
  'throttle',
  'target',
  'hail',
  'dock',
  'chart',
]);

const TUTORIAL_STEP_TITLES = Object.freeze({
  look: 'Steer & Center',
  throttle: 'Throttle & Full Stop',
  dock: 'Dock at Home Station',
  station: 'Station Desk Orientation',
  chart: 'Chart & Travel',
  sensors: 'Sensors, Hailing & Hold',
});

// Module-scope deferred contextual flags (reset at init).
let repairPending = false;
let repairReady = false;
let savedReady = false;

const CONTEXT_HINTS = [
  {
    id: 'gate',
    when: (ctx) => ctx.gate && ctx.gate.inZone === true,
    text: 'Fly through the gate to jump',
  },
  {
    id: 'combat',
    when: (ctx) => ctx.flags && ctx.flags.combat === true,
    text: 'T — target · H — hail · a surrendered rival pays better than a dead one',
  },
  {
    id: 'mine',
    when: (ctx) => ctx.input && ctx.input.weaponGroup === 3,
    text: 'hold LMB near an asteroid to mine',
  },
  {
    id: 'feed',
    when: (ctx) => (ctx.player?.faction === 'unknowables' || ctx.player?.hullKind !== 'built')
      && ctx.bio && ctx.bio.hunger > 0.5,
    text: 'she is hungry — dock and feed her',
  },
  {
    id: 'repair',
    when: () => repairReady,
    text: 'the yard itemizes repairs — hull, screen, shell, engine',
  },
  {
    id: 'saved',
    when: () => savedReady,
    text: 'progress saves on dock and on jump',
  },
];

const CONTEXT_ID_SET = new Set(CONTEXT_HINTS.map((h) => h.id));
const TUTORIAL_ID_SET = new Set(TUTORIAL_STEP_IDS);

function originIsAuthored(ctx) {
  try {
    const id = ctx && ctx.world && ctx.world.origin;
    return typeof id === 'string' && id.length > 0 && Object.hasOwn(ORIGINS, id);
  } catch {
    return false;
  }
}

function legacyLessonDone(seen) {
  if (!Array.isArray(seen)) return false;
  for (let i = 0; i < LEGACY_LESSON_IDS.length; i++) {
    if (!seen.includes(LEGACY_LESSON_IDS[i])) return false;
  }
  return true;
}

function nextTutorialStepId(seen) {
  if (!Array.isArray(seen)) return TUTORIAL_STEP_IDS[0];
  if (legacyLessonDone(seen)) return null;
  for (let i = 0; i < TUTORIAL_STEP_IDS.length; i++) {
    if (!seen.includes(TUTORIAL_STEP_IDS[i])) return TUTORIAL_STEP_IDS[i];
  }
  return null;
}

function countAcceptedJobs(ctx) {
  const list = ctx && ctx.world && ctx.world.jobs;
  if (!Array.isArray(list)) return 0;
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].state === 'accepted') n++;
  }
  return n;
}

function countPassengers(ctx) {
  const list = ctx && ctx.world && ctx.world.passengers;
  return Array.isArray(list) ? list.length : 0;
}

function countCargoUnits(ctx) {
  const list = ctx && ctx.world && ctx.world.cargo;
  if (!Array.isArray(list)) return 0;
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (row && typeof row.qty === 'number' && Number.isFinite(row.qty)) total += row.qty;
    else if (row && typeof row.units === 'number' && Number.isFinite(row.units)) total += row.units;
  }
  return total;
}

function stationDistanceBucket(ctx) {
  try {
    const shipPos = ctx && ctx.ship && ctx.ship.object && ctx.ship.object.position;
    const stPos = (ctx && ctx.station && ctx.station.position)
      || (ctx && ctx.config && ctx.config.world && ctx.config.world.stationPosition);
    if (!shipPos || !stPos) return -1;
    const dx = shipPos.x - stPos.x;
    const dy = shipPos.y - stPos.y;
    const dz = shipPos.z - stPos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!Number.isFinite(dist)) return -1;
    return Math.max(0, Math.round(dist / 10) * 10);
  } catch {
    return -1;
  }
}

export function initOnboarding(ctx) {
  try {
    ctx.world.onboarding ??= { seen: [] };
  } catch {
    /* fail closed — seenNow() retries */
  }

  repairPending = false;
  repairReady = false;
  savedReady = false;

  // Build one persistent DOM shell on document.body (z-index 25: above docked
  // .screen-overlay 20, below Chart 30 / Hold 35 / Hail 40 / Pause 50).
  const el = document.createElement('div');
  el.className = 'rw-onboard-hint';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-atomic', 'false');
  el.style.display = 'none';

  const headRow = document.createElement('div');
  headRow.className = 'rw-onboard-head';
  const stepTag = document.createElement('span');
  stepTag.className = 'rw-onboard-tag';
  const stepTitle = document.createElement('span');
  stepTitle.className = 'rw-onboard-title';
  headRow.appendChild(stepTag);
  headRow.appendChild(stepTitle);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'rw-onboard-body';

  const progressEl = document.createElement('div');
  progressEl.className = 'rw-onboard-progress';

  const actionsRow = document.createElement('div');
  actionsRow.className = 'rw-onboard-actions';

  function makeActionBtn(label, attrName) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rw-onboard-btn';
    b.textContent = label;
    b.setAttribute(attrName, '1');
    b.addEventListener('mousedown', (e) => {
      try { if (typeof e.stopPropagation === 'function') e.stopPropagation(); } catch { /* ignore */ }
      try { clearPhysicalFire(ctx); } catch { /* ignore */ }
      try { neutralizeReticle(ctx); } catch { /* ignore */ }
    });
    return b;
  }

  const skipBtn = makeActionBtn('Skip step', 'data-onboard-skip');
  const guideBtn = makeActionBtn('Guide', 'data-onboard-guide');
  const dismissBtn = makeActionBtn('Dismiss', 'data-onboard-dismiss');
  actionsRow.appendChild(skipBtn);
  actionsRow.appendChild(guideBtn);
  actionsRow.appendChild(dismissBtn);

  el.appendChild(headRow);
  el.appendChild(bodyEl);
  el.appendChild(progressEl);
  el.appendChild(actionsRow);

  try {
    const ts = ctx.settings && ctx.settings.textScale;
    if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
      el.style.setProperty('--rw-text-scale', String(ts));
    }
  } catch {
    /* ignore */
  }
  try {
    document.body.appendChild(el);
  } catch {
    /* headless without body */
  }

  // Per-step verification state (plain primitives, zero allocation per frame)
  let trackedStep = null;
  let lookSteered = false;
  let lookSettleSec = 0;

  let throttleBase = 0;
  let throttleChanged = false;
  let throttleStopped = false;

  let stationDockedSeen = false;
  let stationBaseJobs = 0;
  let stationBasePassengers = 0;
  let stationBaseCredits = 0;
  let stationBaseCargo = 0;

  let chartBaseDest = '';
  let sensorsBaseTarget = null;

  // Contextual hint & completion banner state
  let showingContext = null;
  let contextShownAt = 0;
  let completeBannerUntil = 0;

  // Cached DOM paint state (write-on-change only)
  let lastVisible = false;
  let lastMode = ''; // 'checklist' | 'docked-strip' | 'context' | 'complete' | ''
  let lastTag = '';
  let lastTitle = '';
  let lastBody = '';
  let lastProgress = '';
  let lastScale = null;

  function seenNow() {
    try {
      if (!ctx.world || typeof ctx.world !== 'object') return [];
      let rec = ctx.world.onboarding;
      if (!rec || typeof rec !== 'object') {
        rec = { seen: [] };
        ctx.world.onboarding = rec;
      }
      if (!Array.isArray(rec.seen)) rec.seen = [];
      return rec.seen;
    } catch {
      return [];
    }
  }

  function recordSeen(id) {
    const seen = seenNow();
    if (Array.isArray(seen) && typeof id === 'string' && !seen.includes(id)) {
      seen.push(id);
    }
  }

  function bindLab(id, fallback) {
    try {
      const code = codeOf(ctx, id);
      const lab = shortLabel(code);
      if (typeof lab === 'string' && lab && lab !== '?') return lab;
      if (typeof code === 'string' && code) return code;
    } catch {
      /* fallback */
    }
    return fallback;
  }

  function resetStepTrackers(stepId) {
    trackedStep = stepId;
    lookSteered = false;
    lookSettleSec = 0;
    throttleBase = (ctx.input && typeof ctx.input.throttle === 'number') ? ctx.input.throttle : 0;
    throttleChanged = false;
    throttleStopped = !!(ctx.input && ctx.input.fullStop === true);
    stationDockedSeen = false;
    stationBaseJobs = countAcceptedJobs(ctx);
    stationBasePassengers = countPassengers(ctx);
    stationBaseCredits = (ctx.world && typeof ctx.world.credits === 'number') ? ctx.world.credits : 0;
    stationBaseCargo = countCargoUnits(ctx);
    chartBaseDest = (ctx.world && ctx.world.nav && typeof ctx.world.nav.dest === 'string')
      ? ctx.world.nav.dest
      : '';
    sensorsBaseTarget = (ctx.targets && ctx.targets.current) || null;
  }

  function syncTextScale() {
    try {
      const ts = ctx.settings && ctx.settings.textScale;
      const val = (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) ? ts : 1;
      if (val !== lastScale) {
        lastScale = val;
        el.style.setProperty('--rw-text-scale', String(val));
      }
    } catch {
      /* ignore */
    }
  }

  function hideVisual() {
    if (!lastVisible) return;
    lastVisible = false;
    lastMode = '';
    el.style.display = 'none';
    el.classList.remove('is-docked-strip', 'is-context-hint', 'is-complete-banner');
  }

  function paint(mode, tag, title, body, progress) {
    syncTextScale();
    if (mode !== lastMode) {
      lastMode = mode;
      const isChecklist = mode === 'checklist' || mode === 'docked-strip';
      el.classList.toggle('is-docked-strip', mode === 'docked-strip');
      el.classList.toggle('is-context-hint', mode === 'context');
      el.classList.toggle('is-complete-banner', mode === 'complete');
      headRow.style.display = isChecklist || mode === 'complete' ? '' : 'none';
      progressEl.style.display = isChecklist ? '' : 'none';
      actionsRow.style.display = isChecklist ? '' : 'none';
    }
    if (tag !== lastTag) { lastTag = tag; stepTag.textContent = tag; }
    if (title !== lastTitle) { lastTitle = title; stepTitle.textContent = title; }
    if (body !== lastBody) { lastBody = body; bodyEl.textContent = body; }
    if (progress !== lastProgress) {
      lastProgress = progress;
      progressEl.textContent = progress;
    }
    if (!lastVisible) {
      lastVisible = true;
      el.style.display = 'block';
    }
  }

  function stepCopy(stepId) {
    const kCenter = bindLab('centerReticle', '`');
    const kUp = bindLab('throttleUp', 'R');
    const kDown = bindLab('throttleDown', 'F');
    const kW = bindLab('strafeUp', 'W');
    const kS = bindLab('strafeDown', 'S');
    const kA = bindLab('strafeLeft', 'A');
    const kD = bindLab('strafeRight', 'D');
    const kDock = bindLab('dock', 'J');
    const kChart = bindLab('chart', 'M');
    const kTarget = bindLab('targetCycle', 'T');
    const kHail = bindLab('hail', 'H');
    const kHold = bindLab('hold', 'I');

    if (stepId === 'look') {
      const mode = sanitizeSteeringMode(ctx.settings && ctx.settings.steeringMode);
      let body;
      if (mode === 'relative') {
        body = `Glide trackpad/mouse (or arrow keys) to turn your nose, then pause or press ${kCenter} to fly straight.`;
      } else if (mode === 'holdToSteer') {
        body = `Hold RMB + move cursor (or arrow keys) to turn your nose, then release to fly straight.`;
      } else {
        body = `Move cursor (or arrow keys) to turn your nose, then return cursor to center (or press ${kCenter}) to fly straight.`;
      }
      const progress = lookSteered
        ? `Turned — now center helm (or press ${kCenter}) to hold straight`
        : 'Try: move cursor or press an arrow key to turn';
      return { body, progress };
    }

    if (stepId === 'throttle') {
      const body = `Hold ${kUp}/${kDown} (or scroll) for forward throttle, then double-tap ${kDown} for full stop. (${kW}/${kS}/${kA}/${kD} are strafe thrusters.)`;
      let progress;
      if (throttleChanged && !throttleStopped) {
        progress = `Throttle adjusted — now double-tap ${kDown} for full stop`;
      } else if (!throttleChanged && throttleStopped) {
        progress = `Full stop OK — now hold ${kUp} to ramp throttle`;
      } else {
        progress = `Try: hold ${kUp}/${kDown} · double-tap ${kDown} for full stop`;
      }
      return { body, progress };
    }

    if (stepId === 'dock') {
      const dist = stationDistanceBucket(ctx);
      const dockRange = (U && typeof U.DOCK_RANGE === 'number') ? U.DOCK_RANGE : 152;
      const body = `Check the HOME distance readout on the right HUD, fly toward your home station, and press ${kDock} to dock.`;
      let progress;
      if (dist >= 0 && dist <= dockRange) {
        progress = `Home station ~${dist} u (in range) — press ${kDock} to dock`;
      } else if (dist >= 0) {
        progress = `Home station ~${dist} u — approach & press ${kDock}`;
      } else {
        progress = `Approach your home station and press ${kDock} to dock`;
      }
      return { body, progress };
    }

    if (stepId === 'station') {
      if (ctx.flags && ctx.flags.docked) {
        return {
          body: 'Jobs = paid contracts & passenger fares · Market = buy/sell cargo · Outfitting/Yard = repairs & upgrades · Launch when ready.',
          progress: 'Accept a job, make a trade, or click Launch to continue',
        };
      }
      return {
        body: `Dock at a station (${kDock}) to check Jobs, Market, Outfitting, and Launch — or skip to travel.`,
        progress: `Press ${kDock} near a station to open the Station Desk`,
      };
    }

    if (stepId === 'chart') {
      return {
        body: `Press ${kChart} for the Galaxy Chart. Click a destination system to plot a route (or engage Autopilot), then fly through the jump gate.`,
        progress: `Press ${kChart} and plot a route to another system`,
      };
    }

    return {
      body: `Press ${kTarget} to cycle targets, ${kHail} to hail a locked ship, or ${kHold} to inspect your Ship Hold & active jobs.`,
      progress: `Try ${kTarget} (target), ${kHail} (hail), or ${kHold} (hold) to finish`,
    };
  }

  function formatContextText(hint) {
    try {
      const id = hint && hint.id;
      if (id === 'gate') return bindLab('dock', 'J') + ' — jump the gate';
      if (id === 'combat') {
        return bindLab('targetCycle', 'T') + ' — target · '
          + bindLab('hail', 'H') + ' — hail · a surrendered rival pays better than a dead one';
      }
      if (id === 'mine') return 'hold ' + bindLab('fire', 'LMB') + ' near an asteroid to mine';
      return typeof hint.text === 'string' ? hint.text : '';
    } catch {
      return typeof hint.text === 'string' ? hint.text : '';
    }
  }

  function completeCurrentStep(stepId, isFinal) {
    recordSeen(stepId);
    trackedStep = null;
    if (isFinal) {
      completeBannerUntil = (typeof ctx.elapsed === 'number' ? ctx.elapsed : 0) + COMPLETE_BANNER_DURATION;
    }
  }

  function skipCurrentStep() {
    try {
      const seen = seenNow();
      const stepId = nextTutorialStepId(seen);
      if (!stepId) return false;
      const isFinal = stepId === TUTORIAL_STEP_IDS[TUTORIAL_STEP_IDS.length - 1];
      completeCurrentStep(stepId, isFinal);
      if (isFinal) hideVisual();
      return true;
    } catch {
      return false;
    }
  }

  function dismissTutorial() {
    try {
      for (let i = 0; i < TUTORIAL_STEP_IDS.length; i++) {
        recordSeen(TUTORIAL_STEP_IDS[i]);
      }
      trackedStep = null;
      completeBannerUntil = 0;
      showingContext = null;
      savedReady = false;
      repairReady = false;
      hideVisual();
      return true;
    } catch {
      return false;
    }
  }

  function replayTutorial() {
    try {
      if (!originIsAuthored(ctx)) return false;
      const seen = seenNow();
      for (let i = seen.length - 1; i >= 0; i--) {
        const id = seen[i];
        if (TUTORIAL_ID_SET.has(id) || LEGACY_LESSON_IDS.includes(id)) {
          seen.splice(i, 1);
        }
      }
      trackedStep = null;
      showingContext = null;
      completeBannerUntil = 0;
      hideVisual();
      return true;
    } catch {
      return false;
    }
  }

  skipBtn.addEventListener('click', () => {
    try { skipBtn.blur?.(); } catch { /* ignore */ }
    skipCurrentStep();
  });

  guideBtn.addEventListener('click', () => {
    try { guideBtn.blur?.(); } catch { /* ignore */ }
    try { ctx.guideApi?.open?.({ opener: guideBtn }); } catch { /* ignore */ }
  });

  dismissBtn.addEventListener('click', () => {
    try { dismissBtn.blur?.(); } catch { /* ignore */ }
    dismissTutorial();
  });

  function modalCoversChecklist() {
    try {
      if (ctx.flags && ctx.flags.paused === true) return true;
      if (ctx.gate && ctx.gate.jumping === true) return true;
      if (ctx.flags && (ctx.flags.chartOpen === true || ctx.flags.holdOpen === true || ctx.flags.berthOpen === true)) {
        return true;
      }
      if (guideOwnsScreen(ctx)) return true;
      if (titleOwnsScreen()) return true;
      if (settingsOwnsScreen()) return true;
      if (ctx.models && typeof ctx.models.isOpen === 'function' && ctx.models.isOpen() === true) return true;
      if (ctx.deathApi && typeof ctx.deathApi.isOpen === 'function' && ctx.deathApi.isOpen() === true) return true;
      return false;
    } catch {
      return false;
    }
  }

  function scanEvents(seen, evList) {
    let sawDocked = false;
    let sawUndocked = false;
    let sawNavPlot = false;
    let sawAutopilot = false;
    let sawSystemLoaded = false;
    let sawHailOpened = false;
    if (!Array.isArray(evList)) {
      return { sawDocked, sawUndocked, sawNavPlot, sawAutopilot, sawSystemLoaded, sawHailOpened };
    }
    for (let i = 0; i < evList.length; i++) {
      const ev = evList[i];
      const type = ev && ev.type;
      if (type === 'undocked') {
        sawUndocked = true;
        if (repairPending) {
          repairPending = false;
          if (!seen.includes('repair')) repairReady = true;
        }
      } else if (type === 'docked') {
        sawDocked = true;
        if (!seen.includes('saved')) savedReady = true;
      } else if (type === 'navRoute') {
        if (ev.dest && ev.status !== 'cleared') sawNavPlot = true;
      } else if (type === 'autopilotEngaged') {
        sawAutopilot = true;
      } else if (type === 'systemLoaded') {
        sawSystemLoaded = true;
      } else if (type === 'hailOpened') {
        sawHailOpened = true;
      }
    }
    return { sawDocked, sawUndocked, sawNavPlot, sawAutopilot, sawSystemLoaded, sawHailOpened };
  }

  function verifyStep(stepId, dt, flags) {
    const dtSafe = (typeof dt === 'number' && Number.isFinite(dt) && dt > 0) ? Math.min(dt, 0.25) : 0.016;
    if (stepId === 'look') {
      const sx = (ctx.input && typeof ctx.input.steerX === 'number') ? ctx.input.steerX : 0;
      const sy = (ctx.input && typeof ctx.input.steerY === 'number') ? ctx.input.steerY : 0;
      const mag = Math.hypot(sx, sy);
      if (mag >= STEER_ACTIVE_THRESH) {
        lookSteered = true;
        lookSettleSec = 0;
      } else if (lookSteered && mag <= STEER_SETTLE_THRESH) {
        lookSettleSec += dtSafe;
        if (lookSettleSec >= STEER_SETTLE_SEC) return true;
      }
      return false;
    }

    if (stepId === 'throttle') {
      const thr = (ctx.input && typeof ctx.input.throttle === 'number') ? ctx.input.throttle : 0;
      if (Math.abs(thr - throttleBase) >= THROTTLE_DELTA_THRESH
          || (ctx.input && ctx.input.throttleHeld === true)) {
        throttleChanged = true;
      }
      if (ctx.input && ctx.input.fullStop === true) {
        throttleStopped = true;
      }
      return throttleChanged && throttleStopped;
    }

    if (stepId === 'dock') {
      return flags.sawDocked || !!(ctx.flags && ctx.flags.docked === true);
    }

    if (stepId === 'station') {
      if (ctx.flags && ctx.flags.docked === true) {
        if (!stationDockedSeen) {
          stationDockedSeen = true;
          stationBaseJobs = countAcceptedJobs(ctx);
          stationBasePassengers = countPassengers(ctx);
          stationBaseCredits = (ctx.world && typeof ctx.world.credits === 'number') ? ctx.world.credits : 0;
          stationBaseCargo = countCargoUnits(ctx);
        }
        const jobsNow = countAcceptedJobs(ctx);
        const paxNow = countPassengers(ctx);
        const credNow = (ctx.world && typeof ctx.world.credits === 'number') ? ctx.world.credits : stationBaseCredits;
        const cargoNow = countCargoUnits(ctx);
        if (jobsNow > stationBaseJobs || paxNow > stationBasePassengers) return true;
        if (credNow !== stationBaseCredits || cargoNow !== stationBaseCargo) return true;
      }
      if (flags.sawUndocked || (stationDockedSeen && !(ctx.flags && ctx.flags.docked === true))) {
        return true;
      }
      return false;
    }

    if (stepId === 'chart') {
      if (flags.sawNavPlot || flags.sawAutopilot || flags.sawSystemLoaded) return true;
      const destNow = (ctx.world && ctx.world.nav && typeof ctx.world.nav.dest === 'string')
        ? ctx.world.nav.dest
        : '';
      if (destNow && destNow !== chartBaseDest) return true;
      return false;
    }

    if (stepId === 'sensors') {
      if (ctx.input && (ctx.input.targetPressed === true || ctx.input.reticleLockPressed === true || ctx.input.hailPressed === true)) {
        return true;
      }
      if (flags.sawHailOpened) return true;
      if (ctx.flags && (ctx.flags.hailOpen === true || ctx.flags.holdOpen === true)) return true;
      const curTgt = (ctx.targets && ctx.targets.current) || null;
      if (curTgt && curTgt !== sensorsBaseTarget) return true;
      return false;
    }

    return false;
  }

  function update(dt) {
    try {
      const seen = seenNow();
      // Live settings read: toggled off mid-display hides immediately without mutating seen.
      if (ctx.settings && ctx.settings.hints === false) {
        showingContext = null;
        completeBannerUntil = 0;
        hideVisual();
        return;
      }

      // Scan both lastEvents and current-frame events (systems running earlier in
      // this frame already wrote ctx.events; previous-frame events live in lastEvents).
      const fPrev = scanEvents(seen, ctx.lastEvents);
      const fCurr = scanEvents(seen, ctx.events);
      const evFlags = {
        sawDocked: fPrev.sawDocked || fCurr.sawDocked,
        sawUndocked: fPrev.sawUndocked || fCurr.sawUndocked,
        sawNavPlot: fPrev.sawNavPlot || fCurr.sawNavPlot,
        sawAutopilot: fPrev.sawAutopilot || fCurr.sawAutopilot,
        sawSystemLoaded: fPrev.sawSystemLoaded || fCurr.sawSystemLoaded,
        sawHailOpened: fPrev.sawHailOpened || fCurr.sawHailOpened,
      };

      if (ctx.flags && ctx.flags.docked) {
        try {
          if (ctx.player && ctx.player.hull < ctx.player.hullMax * 0.8) repairPending = true;
        } catch {
          /* skip hull read */
        }
      }

      if (ctx.gate && ctx.gate.jumping) {
        hideVisual();
        return;
      }

      const authored = originIsAuthored(ctx);
      let stepId = authored ? nextTutorialStepId(seen) : null;

      // Action verification runs even while Chart / Hold / Station is open so
      // plotting a route inside Chart or opening Hold immediately advances the step.
      if (stepId) {
        if (trackedStep !== stepId) resetStepTrackers(stepId);
        if (verifyStep(stepId, dt, evFlags)) {
          const isFinal = stepId === TUTORIAL_STEP_IDS[TUTORIAL_STEP_IDS.length - 1];
          completeCurrentStep(stepId, isFinal);
          stepId = nextTutorialStepId(seen);
          if (stepId) resetStepTrackers(stepId);
        }
      } else {
        trackedStep = null;
      }

      // Suppress visual overlay whenever a modal surface covers the viewport.
      if (modalCoversChecklist()) {
        hideVisual();
        return;
      }

      // Active checklist presentation
      if (stepId) {
        const docked = !!(ctx.flags && ctx.flags.docked);
        // While docked, show only Step 4 (Station Desk Orientation) as a clean top strip;
        // once Step 4 advances (e.g. player accepted a job), wait until launch to show Step 5.
        if (docked && stepId !== 'station') {
          hideVisual();
          return;
        }
        const idx = TUTORIAL_STEP_IDS.indexOf(stepId) + 1;
        const tag = `FLIGHT CHECKLIST · ${idx}/${TUTORIAL_STEP_IDS.length}`;
        const title = TUTORIAL_STEP_TITLES[stepId] || '';
        const copy = stepCopy(stepId);
        paint(docked ? 'docked-strip' : 'checklist', tag, title, copy.body, copy.progress);
        return;
      }

      // Brief completion note right after Step 6 completes
      if (completeBannerUntil > 0) {
        const now = typeof ctx.elapsed === 'number' ? ctx.elapsed : 0;
        if (now < completeBannerUntil && !(ctx.flags && ctx.flags.docked)) {
          paint(
            'complete',
            'FLIGHT CHECKLIST · COMPLETE',
            'Clear Skies, Pilot',
            "Open GUIDE (top-left) or Pause → Pilot's Guide anytime to review controls, routes, or replay this checklist.",
            '',
          );
          return;
        }
        completeBannerUntil = 0;
        hideVisual();
      }

      // Contextual hints only display in space
      if (ctx.flags && ctx.flags.docked) {
        showingContext = null;
        hideVisual();
        return;
      }

      if (showingContext) {
        if ((ctx.elapsed - contextShownAt) >= CONTEXT_HINT_DURATION) {
          showingContext = null;
          hideVisual();
        } else {
          return;
        }
      }

      for (let i = 0; i < CONTEXT_HINTS.length; i++) {
        const hint = CONTEXT_HINTS[i];
        if (!hint || !CONTEXT_ID_SET.has(hint.id)) continue;
        if (seen.includes(hint.id)) continue;
        let holds = false;
        try { holds = !!hint.when(ctx); } catch { holds = false; }
        if (!holds) continue;
        if (hint.id === 'repair') repairReady = false;
        else if (hint.id === 'saved') savedReady = false;
        showingContext = hint;
        contextShownAt = ctx.elapsed;
        recordSeen(hint.id);
        paint('context', '', '', formatContextText(hint), '');
        return;
      }
    } catch {
      /* never throw from onboarding */
    }
  }

  ctx.onboardingApi = {
    canReplay: () => originIsAuthored(ctx),
    replay: replayTutorial,
    skipStep: skipCurrentStep,
    dismiss: dismissTutorial,
    getState: () => {
      const seen = seenNow();
      const activeStep = originIsAuthored(ctx) ? nextTutorialStepId(seen) : null;
      return {
        activeStep,
        stepIndex: activeStep ? (TUTORIAL_STEP_IDS.indexOf(activeStep) + 1) : 0,
        totalSteps: TUTORIAL_STEP_IDS.length,
        completed: originIsAuthored(ctx) && activeStep === null,
        visible: lastVisible,
        mode: lastMode,
        showingId: activeStep || (showingContext ? showingContext.id : null),
      };
    },
    element: el,
  };

  return { update };
}
