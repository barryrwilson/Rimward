/**
 * Pilot's Guide — replayable, live-keybind-aware in-game flight manual (#465).
 *
 * Accessible on demand from Title, Pause (P), Settings (O), and HUD.
 * Layered at z-index 82 (above Settings 80, Models 80, Title 70, Pause 50;
 * below WebGL-lost 95 and Fatal 99). Never writes ctx.flags.paused or
 * mutates world/save data. Text-safe DOM only (textContent, zero innerHTML).
 * Zero Math.random() draws.
 */

import '../ui/screens.css';
import { ORIGINS } from '../game/state.js';
import { codeOf, shortLabel } from './bindings.js';
import { decodeKeyCode } from './key-code.js';
import { clearPhysicalFire, neutralizeReticle } from './controls.js';
import { sanitizeSteeringMode } from './flight-input.js';

export const GUIDE_TABS = Object.freeze([
  Object.freeze({ id: 'start', label: 'Getting Started' }),
  Object.freeze({ id: 'flight', label: 'Flight & Controls' }),
  Object.freeze({ id: 'nav', label: 'Contracts & Nav' }),
  Object.freeze({ id: 'combat', label: 'Combat & Cargo' }),
]);

const STEERING_MODE_LABELS = Object.freeze({
  virtualStick: 'Virtual Stick (cursor offset steers; center to fly straight)',
  relative: 'Trackpad Glide (gentle mouse/trackpad push; auto-centers on pause)',
  holdToSteer: 'Hold RMB to Steer (free cursor; hold right-click to turn)',
});

function originIsAuthored(ctx) {
  try {
    const id = ctx && ctx.world && ctx.world.origin;
    return typeof id === 'string' && id.length > 0 && Object.hasOwn(ORIGINS, id);
  } catch {
    return false;
  }
}

function keyLab(ctx, id, fallback) {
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

function el(tag, className, parent, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (parent) parent.appendChild(node);
  return node;
}

function addSection(parent, heading, lead) {
  const sec = el('section', 'rw-guide-sec', parent);
  el('h3', 'rw-guide-sec-title', sec, heading);
  if (lead) el('p', 'rw-guide-lead', sec, lead);
  return sec;
}

function addSteps(parent, items) {
  const list = el('ol', 'rw-guide-steps', parent);
  for (let i = 0; i < items.length; i++) {
    const row = el('li', 'rw-guide-step', list);
    el('span', 'rw-guide-step-num', row, String(i + 1));
    const body = el('div', 'rw-guide-step-body', row);
    el('div', 'rw-guide-step-head', body, items[i].title);
    el('div', 'rw-guide-step-copy', body, items[i].detail);
  }
}

function addKeyList(parent, items) {
  const list = el('ul', 'rw-guide-list', parent);
  for (let i = 0; i < items.length; i++) {
    const li = el('li', 'rw-guide-row', list);
    el('span', 'rw-guide-key', li, items[i].key);
    el('span', 'rw-guide-desc', li, items[i].desc);
  }
}

function addCallout(parent, label, copy) {
  const box = el('div', 'rw-guide-callout', parent);
  el('div', 'rw-guide-callout-label', box, label);
  el('p', 'rw-guide-callout-copy', box, copy);
}

function renderTabBody(ctx, body, tabId) {
  body.textContent = '';

  const kDock = keyLab(ctx, 'dock', 'J');
  const kChart = keyLab(ctx, 'chart', 'M');
  const kHold = keyLab(ctx, 'hold', 'I');
  const kBerth = keyLab(ctx, 'berth', 'L');
  const kPause = keyLab(ctx, 'pause', 'P');
  const kSettings = keyLab(ctx, 'settings', 'O');
  const kHub = keyLab(ctx, 'hubCycle', 'G');

  const kUp = keyLab(ctx, 'throttleUp', 'R');
  const kDown = keyLab(ctx, 'throttleDown', 'F');
  const kStrafeU = keyLab(ctx, 'strafeUp', 'W');
  const kStrafeD = keyLab(ctx, 'strafeDown', 'S');
  const kStrafeL = keyLab(ctx, 'strafeLeft', 'A');
  const kStrafeR = keyLab(ctx, 'strafeRight', 'D');
  const kRollL = keyLab(ctx, 'rollLeft', 'Q');
  const kRollR = keyLab(ctx, 'rollRight', 'E');
  const kBurn = keyLab(ctx, 'afterburner', 'Space');
  const kDrift = keyLab(ctx, 'drift', 'Shift');
  const kMatch = keyLab(ctx, 'matchSpeed', 'X');
  const kCam = keyLab(ctx, 'camera', 'C');
  const kCenter = keyLab(ctx, 'centerReticle', '`');
  const kPitchU = keyLab(ctx, 'pitchUp', 'Up');
  const kPitchD = keyLab(ctx, 'pitchDown', 'Down');
  const kYawL = keyLab(ctx, 'yawLeft', 'Left');
  const kYawR = keyLab(ctx, 'yawRight', 'Right');

  const kFire = keyLab(ctx, 'fire', 'LMB');
  const kFireAlt = keyLab(ctx, 'fireAlt', '/');
  const kTarget = keyLab(ctx, 'targetCycle', 'T');
  const kLock = keyLab(ctx, 'reticleLock', 'V');
  const kEngine = keyLab(ctx, 'enginePart', 'K');
  const kHail = keyLab(ctx, 'hail', 'H');
  const kMine = keyLab(ctx, 'automine', 'N');
  const kW1 = keyLab(ctx, 'wpn1', '1');
  const kW2 = keyLab(ctx, 'wpn2', '2');
  const kW3 = keyLab(ctx, 'wpn3', '3');
  const kW4 = keyLab(ctx, 'wpn4', '4');
  const kW5 = keyLab(ctx, 'wpn5', '5');

  if (tabId === 'start') {
    const s1 = addSection(
      body,
      'First 5 Minutes — The Core Loop',
      'After choosing an origin, you launch in calm space right beside your home station. Follow these five steps to earn your first credits and travel the rim.',
    );
    addSteps(s1, [
      {
        title: `Dock at your home station (${kDock})`,
        detail: `Check the HOME distance readout on the right HUD panel and turn toward the nearby station. Approach within docking range and press ${kDock} to berth.`,
      },
      {
        title: 'Take a job or buy trade cargo',
        detail: 'At the station desk, open Jobs to take a courier, cargo, or passenger contract, or open Market to buy cheap local goods to sell in another system.',
      },
      {
        title: `Plot a route on the Galaxy Chart (${kChart})`,
        detail: `Press ${kChart} to open the chart, click your destination system, and plot a route. You can also engage Autopilot directly from the chart.`,
      },
      {
        title: 'Fly the highlighted gate (or let Autopilot fly)',
        detail: 'Follow the GATE readout on the right HUD panel and fly straight through the glowing jump ring to transit. Autopilot flies gate-to-gate and cancels any time you steer or press Esc.',
      },
      {
        title: `Dock at the destination to get paid (${kDock})`,
        detail: `Dock at the destination station to collect contract payouts, sell cargo, repair or refit your ship, and save your run. Press ${kHold} anytime in space to check your hold and active contracts.`,
      },
    ]);
    addCallout(
      body,
      'Good to know',
      `Progress saves automatically every time you dock or jump a gate (${kBerth} opens Berth Records). Open Settings (${kSettings}) to tune steering mode, trackpad sensitivity, or keybinds, and press ${kPause} to pause.`,
    );
    return;
  }

  if (tabId === 'flight') {
    const mode = sanitizeSteeringMode(ctx && ctx.settings && ctx.settings.steeringMode);
    const modeDesc = STEERING_MODE_LABELS[mode] || STEERING_MODE_LABELS.virtualStick;
    const scrollOn = !(ctx && ctx.settings && ctx.settings.scrollThrottle === false);

    addCallout(
      body,
      'Active Steering Mode (changeable in Settings ' + kSettings + ')',
      modeDesc + (scrollOn ? ' · Scroll wheel / two-finger scroll adjusts throttle.' : ' · Scroll throttle is off.'),
    );

    const s1 = addSection(
      body,
      'Key Flight Rules (Common Surprises)',
      'Rimward flies like a spacecraft rather than a ground vehicle — three controls behave differently from typical shooters:',
    );
    addKeyList(s1, [
      {
        key: `${kUp} / ${kDown}`,
        desc: `Forward throttle (hold to ramp up/down). Your ship keeps a slow forward creep at zero throttle until you double-tap ${kDown} for a FULL STOP.`,
      },
      {
        key: `${kStrafeU} ${kStrafeD} ${kStrafeL} ${kStrafeR}`,
        desc: 'Directional thrusters (up, down, left, right strafe) — NOT forward or reverse throttle. Great for docking alignment and dodging.',
      },
      {
        key: `Mouse / ${kCenter}`,
        desc: `In Virtual Stick mode, moving the cursor off screen center keeps turning the ship. Bring the cursor back to center or press ${kCenter} to level your helm immediately.`,
      },
    ]);

    const s2 = addSection(body, 'Steering, Maneuvers & Camera');
    addKeyList(s2, [
      {
        key: `${kPitchU}/${kPitchD}/${kYawL}/${kYawR}`,
        desc: 'Keyboard steering (works anytime, ideal on laptops; also supports Trackpad Glide, Hold RMB, and Gamepad/Joystick in Settings).',
      },
      {
        key: `${kRollL} / ${kRollR}`,
        desc: 'Roll left / right to align your ship with stations, gates, and belts.',
      },
      {
        key: kBurn,
        desc: 'Afterburner burst — doubles speed briefly, then cools down.',
      },
      {
        key: kDrift,
        desc: 'Hold for vector-hold drift: keep sliding on your current heading while rotating your nose to aim.',
      },
      {
        key: kMatch,
        desc: 'Match speed with your locked target (cancels automatically if you adjust throttle).',
      },
      {
        key: kCam,
        desc: 'Cycle camera view: Chase, Third-Person, and First-Person cockpit.',
      },
      {
        key: `${kFire} / ${kFireAlt}`,
        desc: 'Hold to fire your selected weapon group (keyboard alt fire avoids awkward trackpad clicks).',
      },
    ]);
    return;
  }

  if (tabId === 'nav') {
    const s1 = addSection(
      body,
      'Contracts, Fares & Trading',
      'Every docked station offers a mix of paid work and commodity markets that shift across factions.',
    );
    addKeyList(s1, [
      {
        key: 'Jobs Desk',
        desc: 'Accept courier deliveries, freight hauls, consignments (free fronted cargo), recoveries, and bounties. Watch TIMED deadlines and verify free cargo space.',
      },
      {
        key: 'Passengers',
        desc: 'Fares ride in passenger berths and pay when you dock at their destination system.',
      },
      {
        key: 'Market',
        desc: 'Buy cheap commodities where a system produces them and sell high where they are scarce. Check hold capacity in the Manifest panel.',
      },
      {
        key: 'Station Keys',
        desc: 'While docked, click any service button or use digits 1–9 and 0 (Yard, Outfitting, Market, Jobs, Hold, Launch).',
      },
    ]);

    const s2 = addSection(body, 'Galaxy Chart, Gates & Autopilot');
    addKeyList(s2, [
      {
        key: kChart,
        desc: 'Open the Galaxy Chart to inspect star systems, factions, and hop counts, plot multi-jump routes, or engage Autopilot.',
      },
      {
        key: 'Autopilot',
        desc: 'Flies your plotted route gate-to-gate and can approach stations. Cancel anytime with the HUD Cancel button or Esc.',
      },
      {
        key: kHub,
        desc: `At Lamplighter hub gates with multiple destinations, press ${kHub} to cycle the active jump exit before flying through.`,
      },
      {
        key: kDock,
        desc: 'Approach a station docking cylinder (check the HOME distance readout) and press to berth.',
      },
    ]);
    return;
  }

  const s1 = addSection(
    body,
    'Sensors, Weapons & Hailing',
    'Not every encounter has to end in a wreck — locking targets and opening comms gives you more options and better payouts.',
  );
  addKeyList(s1, [
    {
      key: `${kTarget} / ${kLock}`,
      desc: `${kTarget} cycles nearby contacts (hostiles first in combat; asteroids too in group 3). ${kLock} locks whatever sits under your reticle.`,
    },
    {
      key: `${kW1}–${kW5}`,
      desc: `Select weapon group: ${kW1} Cannon · ${kW2} Disruptor · ${kW3} Mining Laser · ${kW4} Missiles · ${kW5} Psionic (if fitted). Hold ${kFire} or ${kFireAlt} to fire.`,
    },
    {
      key: kEngine,
      desc: 'Target a locked ship’s engines once its shields drop to disable rather than destroy it.',
    },
    {
      key: kHail,
      desc: 'Hail your locked ship to negotiate, trade, demand cargo, or accept surrender. A surrendered rival often pays better than a dead one.',
    },
  ]);

  const s2 = addSection(body, 'Mining, Cargo Hold & Saves');
  addKeyList(s2, [
    {
      key: `${kW3} / ${kMine}`,
      desc: `Switch to Mining (${kW3}) and hold ${kFire} near an asteroid to cut ore, or press ${kMine} on a locked rock to run Automine.`,
    },
    {
      key: kHold,
      desc: 'Open the Ship Hold / Manifest in flight to inspect cargo, passengers, active contracts, or jettison freight.',
    },
    {
      key: kBerth,
      desc: 'Open Berth Records to review saves. Rimward auto-saves whenever you dock at a station or jump through a gate.',
    },
  ]);
}

export function initPilotsGuide(ctx) {
  let open = false;
  let activeTab = GUIDE_TABS[0].id;
  let returnFocus = null;
  let onChange = null;
  let lastScale = null;

  const overlay = el('div', 'rw-guide-overlay is-hidden');
  overlay.id = 'rw-pilots-guide';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'rw-guide-title');
  overlay.style.display = 'none';

  const panel = el('div', 'rw-guide-panel', overlay);
  panel.tabIndex = -1;

  const head = el('div', 'rw-guide-head', panel);
  const titleWrap = el('div', 'rw-guide-title-wrap', head);
  const titleEl = el('h2', 'rw-guide-title', titleWrap, "PILOT'S GUIDE");
  titleEl.id = 'rw-guide-title';
  el('div', 'rw-guide-sub', titleWrap, 'Live controls & frontier flight manual');

  const closeTopBtn = el('button', 'rw-guide-x', head, 'CLOSE');
  closeTopBtn.type = 'button';
  closeTopBtn.setAttribute('aria-label', "Close Pilot's Guide");
  closeTopBtn.setAttribute('data-rw-guide-close-top', '1');

  const tabBar = el('div', 'rw-guide-tabs', panel);
  tabBar.setAttribute('role', 'tablist');
  tabBar.setAttribute('aria-label', "Pilot's Guide sections");

  const tabBtns = [];
  for (let i = 0; i < GUIDE_TABS.length; i++) {
    const def = GUIDE_TABS[i];
    const btn = el('button', 'rw-guide-tab', tabBar, def.label);
    btn.type = 'button';
    btn.id = 'rw-guide-tab-' + def.id;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('data-rw-guide-tab', def.id);
    btn.setAttribute('aria-controls', 'rw-guide-body');
    btn.setAttribute('aria-selected', def.id === activeTab ? 'true' : 'false');
    btn.addEventListener('click', () => {
      selectTab(def.id, { focusTab: false });
    });
    tabBtns.push(btn);
  }

  const bodyEl = el('div', 'rw-guide-body', panel);
  bodyEl.id = 'rw-guide-body';
  bodyEl.setAttribute('role', 'tabpanel');
  bodyEl.setAttribute('aria-labelledby', 'rw-guide-tab-' + activeTab);

  const foot = el('div', 'rw-guide-foot', panel);
  const footLeft = el('div', 'rw-guide-foot-left', foot);
  const replayBtn = el('button', 'rw-guide-btn rw-guide-btn-accent', footLeft, 'Replay Flight Tutorial');
  replayBtn.type = 'button';
  replayBtn.setAttribute('data-rw-guide-replay', '1');
  const replayNote = el('span', 'rw-guide-foot-note', footLeft, '');

  const closeBtn = el('button', 'rw-guide-btn', foot, 'Close (Esc)');
  closeBtn.type = 'button';
  closeBtn.setAttribute('data-rw-guide-close', '1');

  try {
    document.body.appendChild(overlay);
  } catch {
    /* headless without body */
  }

  function syncTextScale() {
    try {
      const ts = ctx && ctx.settings && ctx.settings.textScale;
      const val = (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) ? ts : 1;
      if (val !== lastScale) {
        lastScale = val;
        overlay.style.setProperty('--rw-text-scale', String(val));
      }
    } catch {
      /* ignore */
    }
  }

  function syncReplayControl() {
    const canReplay = originIsAuthored(ctx) && !!(ctx && ctx.onboardingApi && typeof ctx.onboardingApi.replay === 'function');
    replayBtn.disabled = !canReplay;
    replayBtn.style.display = canReplay ? '' : 'none';
    replayNote.textContent = canReplay
      ? 'Restarts the 6-step first-flight checklist in space.'
      : 'Start a game or continue a run to replay the flight checklist.';
  }

  function render() {
    syncTextScale();
    for (let i = 0; i < GUIDE_TABS.length; i++) {
      const isActive = GUIDE_TABS[i].id === activeTab;
      tabBtns[i].classList.toggle('is-active', isActive);
      tabBtns[i].setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
    bodyEl.setAttribute('aria-labelledby', 'rw-guide-tab-' + activeTab);
    renderTabBody(ctx, bodyEl, activeTab);
    syncReplayControl();
  }

  function selectTab(tabId, opts = {}) {
    let valid = false;
    for (let i = 0; i < GUIDE_TABS.length; i++) {
      if (GUIDE_TABS[i].id === tabId) { valid = true; break; }
    }
    if (!valid) return false;
    activeTab = tabId;
    render();
    try { bodyEl.scrollTop = 0; } catch { /* ignore */ }
    if (opts.focusTab) {
      const idx = GUIDE_TABS.findIndex((t) => t.id === activeTab);
      if (idx >= 0) try { tabBtns[idx].focus(); } catch { /* ignore */ }
    }
    return true;
  }

  function focusableControls() {
    const list = [closeTopBtn, ...tabBtns];
    if (!replayBtn.disabled && replayBtn.style.display !== 'none') list.push(replayBtn);
    list.push(closeBtn);
    return list;
  }

  function notifyChange() {
    try {
      if (typeof onChange === 'function') onChange(open);
    } catch {
      /* never throw */
    }
  }

  function openGuide(opts = {}) {
    try {
      if (!open) {
        returnFocus = (opts && opts.opener) || (typeof document !== 'undefined' ? document.activeElement : null);
      }
      if (opts && typeof opts.tab === 'string') {
        const has = GUIDE_TABS.some((t) => t.id === opts.tab);
        if (has) activeTab = opts.tab;
      }
      clearPhysicalFire(ctx);
      neutralizeReticle(ctx);
      if (ctx && ctx.input) ctx.input.fireHeld = false;
      open = true;
      overlay.classList.remove('is-hidden');
      overlay.style.display = 'flex';
      render();
      try { bodyEl.scrollTop = 0; } catch { /* ignore */ }
      const idx = GUIDE_TABS.findIndex((t) => t.id === activeTab);
      try { (tabBtns[idx] || closeBtn).focus(); } catch { /* ignore */ }
      notifyChange();
      return true;
    } catch {
      return false;
    }
  }

  function closeGuide(opts = {}) {
    try {
      if (!open) return false;
      open = false;
      overlay.classList.add('is-hidden');
      overlay.style.display = 'none';
      clearPhysicalFire(ctx);
      neutralizeReticle(ctx);
      if (ctx && ctx.input) ctx.input.fireHeld = false;
      const shouldRestore = opts.restoreFocus !== false;
      const target = returnFocus;
      returnFocus = null;
      notifyChange();
      if (shouldRestore && target && typeof target.focus === 'function') {
        try {
          if (target.isConnected !== false) target.focus();
        } catch {
          /* focus best-effort */
        }
      }
      return true;
    } catch {
      open = false;
      return false;
    }
  }

  function toggleGuide(opts = {}) {
    return open ? closeGuide(opts) : openGuide(opts);
  }

  function triggerReplayFromGuide() {
    try {
      if (!originIsAuthored(ctx)) return false;
      if (ctx.settings) ctx.settings.hints = true;
      try { ctx.settingsApi?.setHints?.(true); } catch { /* ignore */ }
      const ok = !!(ctx.onboardingApi && typeof ctx.onboardingApi.replay === 'function' && ctx.onboardingApi.replay());
      closeGuide({ restoreFocus: false });
      return ok;
    } catch {
      return false;
    }
  }

  overlay.addEventListener('mousedown', (e) => {
    try { if (typeof e.stopPropagation === 'function') e.stopPropagation(); } catch { /* ignore */ }
    neutralizeReticle(ctx);
    if (e && e.target === overlay) closeGuide({ restoreFocus: true });
  });

  panel.addEventListener('mousedown', (e) => {
    try { if (typeof e.stopPropagation === 'function') e.stopPropagation(); } catch { /* ignore */ }
    neutralizeReticle(ctx);
  });

  closeTopBtn.addEventListener('click', () => closeGuide({ restoreFocus: true }));
  closeBtn.addEventListener('click', () => closeGuide({ restoreFocus: true }));
  replayBtn.addEventListener('click', () => triggerReplayFromGuide());

  function onCaptureKeyDown(e) {
    try {
      if (!open) return;
      const code = decodeKeyCode(e);
      if (code === 'Escape') {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        closeGuide({ restoreFocus: true });
        return;
      }
      if (code === 'Tab') {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        const stops = focusableControls();
        if (!stops.length) return;
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        let idx = stops.indexOf(active);
        if (e && e.shiftKey) idx = idx <= 0 ? stops.length - 1 : idx - 1;
        else idx = (idx < 0 || idx >= stops.length - 1) ? 0 : idx + 1;
        try { stops[idx].focus(); } catch { /* ignore */ }
        return;
      }
      if (code === 'ArrowRight' || code === 'ArrowLeft') {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        const cur = GUIDE_TABS.findIndex((t) => t.id === activeTab);
        const dir = code === 'ArrowRight' ? 1 : -1;
        const next = (cur + dir + GUIDE_TABS.length) % GUIDE_TABS.length;
        selectTab(GUIDE_TABS[next].id, { focusTab: true });
      }
    } catch {
      /* never throw */
    }
  }

  try {
    window.addEventListener('keydown', onCaptureKeyDown, true);
  } catch {
    /* headless without window */
  }

  ctx.guideApi = {
    isOpen: () => open,
    open: openGuide,
    close: closeGuide,
    toggle: toggleGuide,
    selectTab,
    getActiveTab: () => activeTab,
    setOnChange: (fn) => { onChange = typeof fn === 'function' ? fn : null; },
    refresh: () => { if (open) render(); },
    element: overlay,
  };

  function update() {
    if (open) syncTextScale();
  }

  return { update };
}
