/**
 * Client settings + accessibility (doc §18.4/§20: "important states are
 * legible without relying on color"). settings.js is the ONLY writer of
 * ctx.settings; every other system reads it live (song.js volume/mute/hudAlerts,
 * onboarding.js hints, ship/gate/hud reducedMotion).
 *
 * Persisted under its own localStorage key 'rimward-settings-v1' — client
 * state, NOT world state, so it never rides save.js WORLD_FIELDS. Corrupt or
 * absent storage silently falls back to the ctx.js defaults.
 *
 * Live `settings` bind (default KeyO) toggles the panel (Escape closes).
 * KEYS listen uses keyup/pointerup arming. The panel is plain DOM with inline
 * layout styles in the hail.js self-contained pattern; it is the topmost
 * interactive surface at z-index 80, above the title screen (70), the pause
 * overlay (50) and every 60-level panel, and below only #fatal (99). It is
 * display:none when closed so it never swallows gameplay input. Every control
 * applies + persists immediately. ctx.settingsApi is session-only on ctx.
 *
 * Apply side effects: body classes rw-colorblind / rw-contrast /
 * rw-reduced-motion (CSS in hud.css/screens.css reacts), and --rw-text-scale
 * on #hud (font sizes multiply by it). hudAlerts has no body class; song.js
 * reads the bool live, same as mute.
 */

import { createFpsCounter } from '../core/fps.js';
import { COMMANDS, sanitizeBindings, codeOf, shortLabel, commandLabel, conflictFor } from './bindings.js';
import {
  STEERING_MODES,
  STEERING_MODE_META,
  CONTROL_PRESETS,
  DEFAULT_MOUSE_SENSITIVITY,
  DEFAULT_MOUSE_DEADZONE,
  DEFAULT_MOUSE_CURVE,
  DEFAULT_STEERING_MODE,
  DEFAULT_SCROLL_THROTTLE,
  clampMouseSensitivity,
  clampMouseDeadzone,
  clampMouseCurve,
  sanitizeSteeringMode,
  matchingControlPreset,
} from './flight-input.js';
import {
  JOYSTICK_AXIS_SLOTS,
  JOYSTICK_BUTTON_ACTIONS,
  JOYSTICK_AXIS_PRESETS,
  copyDefaultJoystick,
  sanitizeJoystick,
  pickGamepad,
  presetKeyForGamepad,
  readHatStrafe,
  isButtonPressed,
  axisLabel,
  buttonLabel,
} from './gamepad.js';
import {
  syncPairedPxnHid,
  requestPxnHidDevice,
  getHapticsStatus,
  buildPreviewRumble,
  triggerRumble,
  stopRumble,
} from './haptics.js';
import { rebuildTrackedFromBindings } from './controls.js';

const STORAGE_KEY = 'rimward-settings-v1';
const TEXT_SCALES = [0.85, 1, 1.2, 1.5];
const TEXT_SCALE_LABELS = ['S', 'M', 'L', 'XL'];

// Known keys + validators — anything else in storage is ignored.
const FIELDS = {
  colorblind: (v) => typeof v === 'boolean',
  highContrast: (v) => typeof v === 'boolean',
  reducedMotion: (v) => typeof v === 'boolean',
  muted: (v) => typeof v === 'boolean',
  hudAlerts: (v) => typeof v === 'boolean',
  hints: (v) => typeof v === 'boolean',
  showFps: (v) => typeof v === 'boolean',
  textScale: (v) => TEXT_SCALES.includes(v),
  masterVolume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  mouseSensitivity: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0.25 && v <= 3,
  mouseDeadzone: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 0.2,
  mouseCurve: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 2.5,
  steeringMode: (v) => typeof v === 'string' && STEERING_MODES.includes(v),
  scrollThrottle: (v) => typeof v === 'boolean',
  invertX: (v) => typeof v === 'boolean',
  invertY: (v) => typeof v === 'boolean',
  musicVolume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  effectsVolume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  voiceVolume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  uiVolume: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  bindings: (v) => !!v && typeof v === 'object' && !Array.isArray(v),
  joystick: (v) => !!v && typeof v === 'object' && !Array.isArray(v),
};

const FIELD_DEFAULTS = {
  colorblind: false,
  highContrast: false,
  reducedMotion: false,
  muted: false,
  hudAlerts: false,
  hints: true,
  showFps: false,
  textScale: 1,
  masterVolume: 1,
  mouseSensitivity: DEFAULT_MOUSE_SENSITIVITY,
  mouseDeadzone: DEFAULT_MOUSE_DEADZONE,
  mouseCurve: DEFAULT_MOUSE_CURVE,
  steeringMode: DEFAULT_STEERING_MODE,
  scrollThrottle: DEFAULT_SCROLL_THROTTLE,
  invertX: false,
  invertY: false,
  musicVolume: 1,
  effectsVolume: 1,
  voiceVolume: 1,
  uiVolume: 1,
};

const RESET_BTN_CSS =
  'min-height:44px;min-width:44px;margin:8px 0 4px;padding:8px 14px;cursor:pointer;' +
  "font-family:'Consolas','Cascadia Mono','Courier New',monospace;font-size:12px;" +
  'letter-spacing:0.08em;color:#dce8f4;background:#131e2e;border:1px solid #31445c;';

const BIND_BTN_CSS =
  'min-height:44px;min-width:88px;padding:8px 12px;cursor:pointer;flex:0 0 auto;' +
  "font-family:'Consolas','Cascadia Mono','Courier New',monospace;font-size:12px;" +
  'letter-spacing:0.06em;color:#dce8f4;background:#131e2e;border:1px solid #31445c;';

function persistBindingsMap(raw) {
  const src = sanitizeBindings(raw);
  const clean = {};
  for (let i = 0; i < COMMANDS.length; i++) {
    const id = COMMANDS[i].id;
    if (Object.hasOwn(src, id) && typeof src[id] === 'string') clean[id] = src[id];
  }
  return clean;
}

function tellControlsRebuild(ctx) {
  try {
    if (typeof rebuildTrackedFromBindings === 'function') rebuildTrackedFromBindings(ctx);
  } catch {
    /* fail closed: never throw from Settings */
  }
}

const CHECKBOXES = [
  ['colorblind', 'Colorblind-safe palette'],
  ['highContrast', 'High contrast HUD'],
  ['reducedMotion', 'Reduced motion'],
  ['hudAlerts', 'HUD audio alerts'],
  ['muted', 'Mute all audio'],
  ['hints', 'Onboarding hints'],
  ['showFps', 'Show FPS'],
];

export function initSettings(ctx) {
  const s = ctx.settings; // defaults live in ctx.js; we merge storage into it
  let pendingRepairNote = '';

  // Ensure joystick and new flight comfort fields always exist in sanitized shape even on minimal test ctx.
  s.joystick = sanitizeJoystick(s.joystick);
  if (!FIELDS.mouseSensitivity(s.mouseSensitivity)) s.mouseSensitivity = FIELD_DEFAULTS.mouseSensitivity;
  if (!FIELDS.mouseDeadzone(s.mouseDeadzone)) s.mouseDeadzone = FIELD_DEFAULTS.mouseDeadzone;
  if (!FIELDS.mouseCurve(s.mouseCurve)) s.mouseCurve = FIELD_DEFAULTS.mouseCurve;
  if (!FIELDS.steeringMode(s.steeringMode)) s.steeringMode = FIELD_DEFAULTS.steeringMode;
  if (!FIELDS.scrollThrottle(s.scrollThrottle)) s.scrollThrottle = FIELD_DEFAULTS.scrollThrottle;

  // ---------- load (guard parse errors: corrupt/absent = defaults) ----------
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        for (const key of Object.keys(FIELDS)) {
          if (key === 'bindings' || key === 'joystick') continue;
          if (Object.hasOwn(data, key) && FIELDS[key](data[key])) s[key] = data[key];
        }
        if (Object.hasOwn(data, 'joystick')) {
          s.joystick = sanitizeJoystick(data.joystick);
        }
        if (Object.hasOwn(data, 'bindings')) {
          const rawB = data.bindings;
          const san = sanitizeBindings(rawB);
          let repaired = false;
          try {
            if (rawB && typeof rawB === 'object' && !Array.isArray(rawB)) {
              for (let i = 0; i < COMMANDS.length; i++) {
                const id = COMMANDS[i].id;
                if (!Object.hasOwn(rawB, id)) continue;
                if (rawB[id] !== san[id]) repaired = true;
              }
            }
          } catch {
            /* keep sanitized map */
          }
          s.bindings = san;
          if (repaired) {
            pendingRepairNote =
              'Some keys were reset because the saved map conflicted. Use Reset keys if a bind looks wrong.';
          }
        }
      }
    }
  } catch {
    /* corrupt JSON or storage denied → keep defaults */
  }
  tellControlsRebuild(ctx);

  const hudEl = document.getElementById('hud');
  const fpsEl = document.createElement('span');
  fpsEl.id = 'rw-fps';
  const fps = createFpsCounter(fpsEl);
  document.body.appendChild(fpsEl);

  function apply() {
    if (!s.showFps) fps.reset();
    document.body.classList.toggle('rw-colorblind', s.colorblind);
    document.body.classList.toggle('rw-contrast', s.highContrast);
    document.body.classList.toggle('rw-reduced-motion', s.reducedMotion);
    if (hudEl) hudEl.style.setProperty('--rw-text-scale', String(s.textScale));
    try { ctx.songApi?.syncAudioSettings?.(); } catch { /* audio settings sync is optional */ }
  }

  function persist() {
    try {
      const out = {};
      for (const key of Object.keys(FIELDS)) {
        if (key === 'bindings') {
          const clean = persistBindingsMap(s.bindings);
          s.bindings = clean;
          out.bindings = clean;
          continue;
        }
        if (key === 'joystick') {
          const cleanJoy = sanitizeJoystick(s.joystick);
          s.joystick = cleanJoy;
          out.joystick = cleanJoy;
          continue;
        }
        if (Object.hasOwn(s, key)) out[key] = s[key];
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch {
      /* storage denied → session-only settings */
    }
    tellControlsRebuild(ctx);
  }

  function change() {
    apply();
    persist();
  }

  // ---------- overlay DOM (inline layout styles, hail.js pattern) ----------
  const root = document.createElement('div');
  root.style.cssText =
    'position:fixed;inset:0;display:none;align-items:center;justify-content:center;' +
    'background:rgba(2,5,11,0.72);z-index:80;pointer-events:none;' +
    "font-family:'Consolas','Cascadia Mono','Courier New',monospace;color:#dce8f4;";
  root.addEventListener('mousedown', (e) => {
    try { e.stopPropagation(); } catch { /* ignore */ }
  });
  root.addEventListener('click', (e) => {
    try { e.stopPropagation(); } catch { /* ignore */ }
  });

  const panel = document.createElement('div');
  panel.className = 'rw-settings-panel';
  panel.style.cssText =
    'pointer-events:auto;min-width:340px;max-width:92vw;max-height:82vh;overflow-y:auto;' +
    'padding:18px 22px 16px;background:linear-gradient(180deg,#101826 0%,#0a101b 100%);' +
    'border:1px solid #2c3d52;border-radius:2px;font-size:13px;line-height:1.5;' +
    'box-shadow:0 0 0 1px rgba(111,210,224,0.06),0 12px 48px rgba(0,0,0,0.65);';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Settings');
  panel.setAttribute('aria-modal', 'false');
  panel.tabIndex = -1;
  // Clicks on the panel must not reach the canvas (fire input).
  panel.addEventListener('mousedown', (e) => e.stopPropagation());
  panel.addEventListener('click', (e) => e.stopPropagation());
  root.appendChild(panel);

  const title = document.createElement('div');
  title.textContent = 'SETTINGS';
  title.style.cssText =
    'font-size:15px;letter-spacing:0.3em;color:#6fd2e0;margin-bottom:4px;' +
    'border-bottom:1px solid #22303f;padding-bottom:8px;';
  panel.appendChild(title);

  const hint = document.createElement('div');
  hint.textContent = 'O or ESC to close — changes apply immediately';
  hint.style.cssText = 'color:#5f7185;font-size:11px;letter-spacing:0.1em;margin:6px 0 8px;';
  panel.appendChild(hint);

  const SECTION_HEAD_CSS =
    'font-size:12px;letter-spacing:0.28em;color:#6fd2e0;margin:14px 0 8px;' +
    'border-bottom:1px solid #22303f;padding-bottom:6px;';
  const SLIDER_CAPTION_CSS = 'color:#7d93ab;font-size:11px;letter-spacing:0.2em;margin:8px 0 6px;';

  function addSectionHead(text) {
    const el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = SECTION_HEAD_CSS;
    panel.appendChild(el);
  }

  function addResetButton(parent, label, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = RESET_BTN_CSS;
    b.setAttribute('aria-label', label);
    b.addEventListener('focus', () => {
      b.style.outline = '2px solid #6fd2e0';
      b.style.outlineOffset = '2px';
    });
    b.addEventListener('blur', () => { b.style.outline = 'none'; });
    b.addEventListener('click', () => {
      try { onClick(); } catch { /* never throw from Settings */ }
    });
    parent.appendChild(b);
    return b;
  }

  const checkboxInputs = {};
  function addCheckbox(key, label, rowExtra) {
    const row = document.createElement('label');
    row.style.cssText =
      'display:flex;align-items:center;gap:10px;padding:5px 2px;cursor:pointer;' +
      'letter-spacing:0.06em;' + (rowExtra || '');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'rw-settings-check';
    input.checked = !!s[key];
    input.style.cssText = 'accent-color:#6fd2e0;width:16px;height:16px;cursor:pointer;flex-shrink:0;';
    input.setAttribute('aria-label', label);
    input.addEventListener('change', () => {
      s[key] = input.checked;
      change();
    });
    checkboxInputs[key] = input;
    row.appendChild(input);
    row.appendChild(document.createTextNode(label));
    panel.appendChild(row);
  }

  addSectionHead('ACCESSIBILITY');
  const A11Y_KEYS = ['colorblind', 'highContrast', 'reducedMotion', 'hints', 'showFps'];
  for (const [key, label] of CHECKBOXES) {
    if (A11Y_KEYS.includes(key)) addCheckbox(key, label);
  }

  const guideRow = document.createElement('div');
  guideRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;';
  panel.appendChild(guideRow);

  const openGuideBtn = document.createElement('button');
  openGuideBtn.type = 'button';
  openGuideBtn.textContent = "Open Pilot's Guide";
  openGuideBtn.setAttribute('data-rw-open-guide', '1');
  openGuideBtn.style.cssText =
    'flex:1 1 160px;min-height:36px;padding:6px 10px;background:#102433;color:#6fd2e0;' +
    'border:1px solid #6fd2e0;border-radius:2px;font:inherit;font-size:12px;' +
    'letter-spacing:0.06em;cursor:pointer;';
  openGuideBtn.addEventListener('focus', () => {
    openGuideBtn.style.outline = '2px solid #6fd2e0';
    openGuideBtn.style.outlineOffset = '2px';
  });
  openGuideBtn.addEventListener('blur', () => { openGuideBtn.style.outline = 'none'; });
  openGuideBtn.addEventListener('click', () => {
    try { ctx.guideApi?.open?.({ opener: openGuideBtn }); } catch { /* ignore */ }
  });
  guideRow.appendChild(openGuideBtn);

  const replayTutBtn = document.createElement('button');
  replayTutBtn.type = 'button';
  replayTutBtn.textContent = 'Replay flight tutorial';
  replayTutBtn.setAttribute('data-rw-replay-tutorial', '1');
  replayTutBtn.style.cssText =
    'flex:1 1 160px;min-height:36px;padding:6px 10px;background:#131e2e;color:#dfe9f4;' +
    'border:1px solid #31445c;border-radius:2px;font:inherit;font-size:12px;' +
    'letter-spacing:0.06em;cursor:pointer;';
  replayTutBtn.addEventListener('focus', () => {
    replayTutBtn.style.outline = '2px solid #6fd2e0';
    replayTutBtn.style.outlineOffset = '2px';
  });
  replayTutBtn.addEventListener('blur', () => { replayTutBtn.style.outline = 'none'; });
  guideRow.appendChild(replayTutBtn);

  const guideStatus = document.createElement('div');
  guideStatus.setAttribute('role', 'status');
  guideStatus.setAttribute('aria-live', 'polite');
  guideStatus.setAttribute('data-rw-tutorial-status', '1');
  guideStatus.style.cssText = 'font-size:11px;color:#8fa6bd;min-height:14px;margin-top:4px;letter-spacing:0.04em;';
  panel.appendChild(guideStatus);

  replayTutBtn.addEventListener('click', () => {
    try {
      const api = ctx.onboardingApi;
      if (!api || typeof api.replay !== 'function' || (typeof api.canReplay === 'function' && !api.canReplay())) {
        guideStatus.textContent = 'Start or continue a run to replay the first-flight tutorial.';
        return;
      }
      s.hints = true;
      change();
      refreshWidgets();
      const restarted = api.replay();
      guideStatus.textContent = restarted
        ? 'Flight tutorial restarted — close Settings to begin Step 1.'
        : 'Start or continue a run to replay the first-flight tutorial.';
    } catch {
      /* never throw from Settings */
    }
  });

  // --- text scale segmented row ---
  const scaleLabel = document.createElement('div');
  scaleLabel.textContent = 'TEXT SIZE';
  scaleLabel.style.cssText = SLIDER_CAPTION_CSS;
  panel.appendChild(scaleLabel);

  const scaleRow = document.createElement('div');
  scaleRow.style.cssText = 'display:flex;gap:6px;';
  panel.appendChild(scaleRow);

  const scaleBtns = [];
  function refreshScaleButtons() {
    for (let i = 0; i < scaleBtns.length; i++) {
      const active = s.textScale === TEXT_SCALES[i];
      const b = scaleBtns[i];
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      b.style.borderColor = active ? '#6fd2e0' : '#31445c';
      b.style.color = active ? '#6fd2e0' : '#9fb2c6';
      b.style.background = active ? '#162437' : '#131e2e';
    }
  }
  for (let i = 0; i < TEXT_SCALES.length; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'screen-btn'; // shared overlay button treatment (screens.css)
    b.textContent = TEXT_SCALE_LABELS[i];
    b.style.cssText = 'width:auto;flex:1;padding:5px 0;text-align:center;';
    const scale = TEXT_SCALES[i];
    b.addEventListener('click', () => {
      s.textScale = scale;
      refreshScaleButtons();
      change();
    });
    scaleBtns.push(b);
    scaleRow.appendChild(b);
  }
  refreshScaleButtons();

  // --- flight comfort (RW-002 PR1 + Issue #467 laptop/trackpad flight) ---
  addSectionHead('FLIGHT');

  const presetHead = document.createElement('div');
  presetHead.textContent = 'CONTROL PRESET';
  presetHead.style.cssText = SLIDER_CAPTION_CSS;
  panel.appendChild(presetHead);

  const flightPresetRow = document.createElement('div');
  flightPresetRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
  panel.appendChild(flightPresetRow);

  const flightPresetNote = document.createElement('div');
  flightPresetNote.setAttribute('data-rw-flight-preset-note', '1');
  flightPresetNote.style.cssText = 'color:#7d93ab;font-size:11px;letter-spacing:0.04em;margin:5px 0 8px;line-height:1.4;';
  panel.appendChild(flightPresetNote);

  const flightPresetBtns = [];
  for (const key of ['standard', 'laptop']) {
    const preset = CONTROL_PRESETS[key];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'screen-btn';
    b.setAttribute('data-rw-flight-preset', key);
    b.textContent = preset.label;
    b.style.cssText = 'width:auto;flex:1;min-width:140px;padding:7px 8px;text-align:center;font-size:11px;min-height:44px;';
    b.setAttribute('aria-label', 'Control preset ' + preset.label);
    b.addEventListener('click', () => {
      const vals = preset.values;
      s.steeringMode = vals.steeringMode;
      s.mouseDeadzone = vals.mouseDeadzone;
      s.mouseCurve = vals.mouseCurve;
      s.mouseSensitivity = vals.mouseSensitivity;
      s.scrollThrottle = vals.scrollThrottle;
      refreshFlightControls();
      change();
    });
    flightPresetBtns.push({ key, b });
    flightPresetRow.appendChild(b);
  }

  const steerModeHead = document.createElement('div');
  steerModeHead.textContent = 'MOUSE / TRACKPAD STEERING MODE';
  steerModeHead.style.cssText = SLIDER_CAPTION_CSS;
  panel.appendChild(steerModeHead);

  const steerModeRow = document.createElement('div');
  steerModeRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
  panel.appendChild(steerModeRow);

  const steerModeHelp = document.createElement('div');
  steerModeHelp.setAttribute('data-rw-steer-mode-help', '1');
  steerModeHelp.style.cssText = 'color:#5f7185;font-size:11px;letter-spacing:0.04em;margin:4px 0 8px;line-height:1.4;';
  panel.appendChild(steerModeHelp);

  const steerModeBtns = [];
  for (const modeId of STEERING_MODES) {
    const meta = STEERING_MODE_META[modeId];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'screen-btn';
    b.setAttribute('data-rw-steer-mode', modeId);
    b.textContent = meta.label;
    b.style.cssText = 'width:auto;flex:1;min-width:104px;padding:6px 6px;text-align:center;font-size:11px;min-height:44px;';
    b.setAttribute('aria-label', 'Steering mode ' + meta.label);
    b.addEventListener('click', () => {
      s.steeringMode = modeId;
      refreshFlightControls();
      change();
    });
    steerModeBtns.push({ modeId, b });
    steerModeRow.appendChild(b);
  }

  const flightChecks = {};
  const FLIGHT_CHECKS = [
    ['invertX', 'Invert yaw (X)'],
    ['invertY', 'Invert pitch (Y)'],
    ['scrollThrottle', 'Scroll-wheel / two-finger throttle'],
  ];
  for (const [key, label] of FLIGHT_CHECKS) {
    const row = document.createElement('label');
    row.style.cssText =
      'display:flex;align-items:center;gap:10px;padding:5px 2px;min-height:44px;cursor:pointer;' +
      'letter-spacing:0.06em;';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'rw-settings-check';
    input.checked = !!s[key];
    input.style.cssText = 'accent-color:#6fd2e0;width:16px;height:16px;cursor:pointer;flex-shrink:0;';
    input.setAttribute('aria-label', label);
    input.addEventListener('change', () => {
      s[key] = input.checked;
      refreshFlightPresets();
      change();
    });
    flightChecks[key] = input;
    row.appendChild(input);
    row.appendChild(document.createTextNode(label));
    panel.appendChild(row);
  }

  const sensLabel = document.createElement('div');
  sensLabel.style.cssText = SLIDER_CAPTION_CSS;
  panel.appendChild(sensLabel);

  const sensRow = document.createElement('div');
  sensRow.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;';
  panel.appendChild(sensRow);

  const sens = document.createElement('input');
  sens.type = 'range';
  sens.min = '0.25';
  sens.max = '3';
  sens.step = '0.05';
  sens.style.cssText = 'flex:1;accent-color:#6fd2e0;cursor:pointer;min-height:44px;';
  sens.setAttribute('aria-label', 'Mouse sensitivity');
  const sensValue = document.createElement('span');
  sensValue.style.cssText = 'min-width:44px;text-align:right;color:#dce8f4;';
  function clampSensitivity(v) {
    return clampMouseSensitivity(v);
  }
  function refreshSensitivity() {
    const g = clampSensitivity(s.mouseSensitivity);
    s.mouseSensitivity = g;
    sens.value = String(g);
    sensLabel.textContent = 'MOUSE SENSITIVITY';
    sensValue.textContent = g.toFixed(2);
  }
  sens.addEventListener('input', () => {
    s.mouseSensitivity = clampSensitivity(Number(sens.value));
    refreshSensitivity();
    refreshFlightPresets();
    change();
  });
  sensRow.appendChild(sens);
  sensRow.appendChild(sensValue);

  const dzLabel = document.createElement('div');
  dzLabel.textContent = 'CENTER DEADZONE';
  dzLabel.style.cssText = SLIDER_CAPTION_CSS;
  panel.appendChild(dzLabel);

  const dzRow = document.createElement('div');
  dzRow.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;';
  panel.appendChild(dzRow);

  const dzSlider = document.createElement('input');
  dzSlider.type = 'range';
  dzSlider.min = '0';
  dzSlider.max = '0.2';
  dzSlider.step = '0.01';
  dzSlider.style.cssText = 'flex:1;accent-color:#6fd2e0;cursor:pointer;min-height:44px;';
  dzSlider.setAttribute('aria-label', 'Mouse center deadzone');
  const dzValue = document.createElement('span');
  dzValue.style.cssText = 'min-width:44px;text-align:right;color:#dce8f4;';
  function refreshDeadzone() {
    const v = clampMouseDeadzone(s.mouseDeadzone);
    s.mouseDeadzone = v;
    dzSlider.value = String(v);
    dzValue.textContent = Math.round(v * 100) + '%';
  }
  dzSlider.addEventListener('input', () => {
    s.mouseDeadzone = clampMouseDeadzone(Number(dzSlider.value));
    refreshDeadzone();
    refreshFlightPresets();
    change();
  });
  dzRow.appendChild(dzSlider);
  dzRow.appendChild(dzValue);

  const curveLabel = document.createElement('div');
  curveLabel.textContent = 'RESPONSE CURVE';
  curveLabel.style.cssText = SLIDER_CAPTION_CSS;
  panel.appendChild(curveLabel);

  const curveRow = document.createElement('div');
  curveRow.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;';
  panel.appendChild(curveRow);

  const curveSlider = document.createElement('input');
  curveSlider.type = 'range';
  curveSlider.min = '1';
  curveSlider.max = '2.5';
  curveSlider.step = '0.1';
  curveSlider.style.cssText = 'flex:1;accent-color:#6fd2e0;cursor:pointer;min-height:44px;';
  curveSlider.setAttribute('aria-label', 'Mouse response curve');
  const curveValue = document.createElement('span');
  curveValue.style.cssText = 'min-width:44px;text-align:right;color:#dce8f4;';
  function refreshCurve() {
    const v = clampMouseCurve(s.mouseCurve);
    s.mouseCurve = v;
    curveSlider.value = String(v);
    curveValue.textContent = v.toFixed(1) + '×';
  }
  curveSlider.addEventListener('input', () => {
    s.mouseCurve = clampMouseCurve(Number(curveSlider.value));
    refreshCurve();
    refreshFlightPresets();
    change();
  });
  curveRow.appendChild(curveSlider);
  curveRow.appendChild(curveValue);

  function refreshFlightPresets() {
    const matched = matchingControlPreset(s);
    for (let i = 0; i < flightPresetBtns.length; i++) {
      const { key, b } = flightPresetBtns[i];
      const active = matched === key;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      b.style.borderColor = active ? '#6fd2e0' : '#31445c';
      b.style.color = active ? '#6fd2e0' : '#9fb2c6';
      b.style.background = active ? '#162437' : '#131e2e';
    }
    flightPresetNote.textContent = matched
      ? CONTROL_PRESETS[matched].note
      : 'Custom flight profile. Arrows steer pitch/yaw · / fires · ` centers reticle.';
  }

  function refreshSteerMode() {
    const cur = sanitizeSteeringMode(s.steeringMode);
    s.steeringMode = cur;
    for (let i = 0; i < steerModeBtns.length; i++) {
      const { modeId, b } = steerModeBtns[i];
      const active = modeId === cur;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      b.style.borderColor = active ? '#6fd2e0' : '#31445c';
      b.style.color = active ? '#6fd2e0' : '#9fb2c6';
      b.style.background = active ? '#162437' : '#131e2e';
    }
    steerModeHelp.textContent = STEERING_MODE_META[cur].help;
  }

  function refreshFlightControls() {
    for (const key of Object.keys(flightChecks)) flightChecks[key].checked = !!s[key];
    refreshSensitivity();
    refreshDeadzone();
    refreshCurve();
    refreshSteerMode();
    refreshFlightPresets();
  }
  refreshFlightControls();

  addResetButton(panel, 'Reset flight', () => {
    s.mouseSensitivity = FIELD_DEFAULTS.mouseSensitivity;
    s.mouseDeadzone = FIELD_DEFAULTS.mouseDeadzone;
    s.mouseCurve = FIELD_DEFAULTS.mouseCurve;
    s.steeringMode = FIELD_DEFAULTS.steeringMode;
    s.scrollThrottle = FIELD_DEFAULTS.scrollThrottle;
    s.invertX = FIELD_DEFAULTS.invertX;
    s.invertY = FIELD_DEFAULTS.invertY;
    refreshFlightControls();
    change();
  });

  // ---------- JOYSTICK / FLIGHT STICK (Web Gamepad API, PXN-2113 Pro + generic) ----------
  let joyListen = null; // null | { kind: 'axis' | 'button', id: string, label: string, isHat?: boolean, baselineAxes: number[] | null, baselineBtns: boolean[] | null }
  let joyRaf = 0;
  let refreshJoystickWidgets = () => {};
  let endJoyListen = () => { joyListen = null; };
  let startJoyMonitor = () => {};
  let stopJoyMonitor = () => {};
  let pollJoyNow = () => {};
  let clearJoyListenBinding = () => {};
  let setJoyStatusOuter = () => {};

  try {
    // Issue #467: collapse JOYSTICK by default when no flight stick is detected;
    // auto-expand whenever a gamepad connects so laptop players aren't greeted by
    // joystick telemetry while stick owners see full controls immediately.
    let joyWasConnected = !!pickGamepad();
    let joyExpanded = joyWasConnected;

    const joyToggleBtn = document.createElement('button');
    joyToggleBtn.type = 'button';
    joyToggleBtn.setAttribute('data-rw-joy-toggle', '1');
    joyToggleBtn.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;width:100%;min-height:44px;' +
      'margin:14px 0 6px;padding:8px 10px;cursor:pointer;text-align:left;' +
      "font-family:'Consolas','Cascadia Mono','Courier New',monospace;font-size:11px;" +
      'letter-spacing:0.16em;color:#8fa6bd;background:#0d1624;border:1px solid #22303f;';
    joyToggleBtn.addEventListener('focus', () => {
      joyToggleBtn.style.outline = '2px solid #6fd2e0';
      joyToggleBtn.style.outlineOffset = '2px';
    });
    joyToggleBtn.addEventListener('blur', () => { joyToggleBtn.style.outline = 'none'; });
    panel.appendChild(joyToggleBtn);

    const joyBody = document.createElement('div');
    joyBody.setAttribute('data-rw-joy-body', '1');
    panel.appendChild(joyBody);

    function syncJoyDisclosure(gp) {
      const connected = !!gp;
      if (connected && !joyWasConnected) joyExpanded = true;
      joyWasConnected = connected;
      joyBody.style.display = joyExpanded ? '' : 'none';
      joyToggleBtn.setAttribute('aria-expanded', joyExpanded ? 'true' : 'false');
      const arrow = joyExpanded ? '▾' : '▸';
      if (connected) {
        const rawName = String(gp.id || 'Connected').split('(')[0].trim();
        const shortName = rawName.length > 26 ? rawName.slice(0, 25) + '…' : (rawName || 'Connected');
        joyToggleBtn.textContent = 'JOYSTICK — ' + shortName + ' ' + arrow;
        joyToggleBtn.style.color = '#6fd2e0';
        joyToggleBtn.style.borderColor = '#31576b';
      } else {
        joyToggleBtn.textContent = 'JOYSTICK — none detected ' + arrow;
        joyToggleBtn.style.color = '#8fa6bd';
        joyToggleBtn.style.borderColor = '#22303f';
      }
    }
    joyToggleBtn.addEventListener('click', () => {
      joyExpanded = !joyExpanded;
      syncJoyDisclosure(pickGamepad());
    });
    syncJoyDisclosure(pickGamepad());

    const joyDeviceRow = document.createElement('div');
    joyDeviceRow.setAttribute('data-rw-joy-device', '1');
    joyDeviceRow.style.cssText =
      'padding:7px 10px;margin:0 0 8px;background:#0d1624;border:1px solid #22303f;' +
      'font-size:12px;letter-spacing:0.04em;color:#7d93ab;';
    joyDeviceRow.textContent = 'No joystick detected — plug in and press a button on your stick';
    joyBody.appendChild(joyDeviceRow);

    // Compact live raw monitor (axes bars + HAT + pressed buttons).
    const joyMonitor = document.createElement('div');
    joyMonitor.setAttribute('data-rw-joy-monitor', '1');
    joyMonitor.style.cssText =
      'padding:8px 10px;margin:0 0 10px;background:#09101a;border:1px solid #1d2b3c;' +
      'font-size:11px;letter-spacing:0.04em;color:#8fa6bd;';
    joyBody.appendChild(joyMonitor);

    const joyAxesGrid = document.createElement('div');
    joyAxesGrid.style.cssText =
      'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px;margin-bottom:6px;';
    joyMonitor.appendChild(joyAxesGrid);

    const joyMonitorFoot = document.createElement('div');
    joyMonitorFoot.style.cssText =
      'display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;color:#7d93ab;' +
      'border-top:1px solid #1a2736;padding-top:6px;';
    const joyHatRead = document.createElement('span');
    joyHatRead.textContent = 'HAT: CENTER';
    const joyBtnsRead = document.createElement('span');
    joyBtnsRead.textContent = 'BUTTONS: none';
    joyMonitorFoot.appendChild(joyHatRead);
    joyMonitorFoot.appendChild(joyBtnsRead);
    joyMonitor.appendChild(joyMonitorFoot);

    let monitorAxisNodes = [];
    function ensureMonitorAxes(count) {
      if (monitorAxisNodes.length === count) return;
      while (joyAxesGrid.firstChild) joyAxesGrid.removeChild(joyAxesGrid.firstChild);
      monitorAxisNodes = [];
      if (count <= 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'grid-column:1/-1;color:#5f7185;';
        empty.textContent = 'Press a joystick button to view live axis & button telemetry.';
        joyAxesGrid.appendChild(empty);
        return;
      }
      for (let i = 0; i < count; i++) {
        const cell = document.createElement('div');
        cell.style.cssText = 'display:flex;align-items:center;gap:6px;';
        const tag = document.createElement('span');
        tag.textContent = 'A' + i;
        tag.style.cssText = 'min-width:20px;color:#7d93ab;';
        const track = document.createElement('div');
        track.style.cssText =
          'position:relative;flex:1;height:6px;background:#132030;border:1px solid #22303f;overflow:hidden;';
        const mid = document.createElement('div');
        mid.style.cssText =
          'position:absolute;left:50%;top:0;bottom:0;width:1px;background:#2f455e;';
        const fill = document.createElement('div');
        fill.style.cssText =
          'position:absolute;top:0;bottom:0;left:50%;width:0;background:#6fd2e0;';
        track.appendChild(mid);
        track.appendChild(fill);
        const val = document.createElement('span');
        val.textContent = '+0.00';
        val.style.cssText = 'min-width:42px;text-align:right;color:#8fa6bd;font-variant-numeric:tabular-nums;';
        cell.appendChild(tag);
        cell.appendChild(track);
        cell.appendChild(val);
        joyAxesGrid.appendChild(cell);
        monitorAxisNodes.push({ tag, fill, val });
      }
    }
    ensureMonitorAxes(0);

    // Enable checkbox
    const joyEnabledRow = document.createElement('label');
    joyEnabledRow.style.cssText =
      'display:flex;align-items:center;gap:10px;padding:5px 2px;min-height:44px;cursor:pointer;letter-spacing:0.06em;';
    const joyEnabledInput = document.createElement('input');
    joyEnabledInput.type = 'checkbox';
    joyEnabledInput.className = 'rw-settings-check';
    joyEnabledInput.style.cssText = 'accent-color:#6fd2e0;width:16px;height:16px;cursor:pointer;flex-shrink:0;';
    joyEnabledInput.setAttribute('aria-label', 'Enable joystick');
    joyEnabledInput.addEventListener('change', () => {
      s.joystick.enabled = joyEnabledInput.checked;
      change();
    });
    joyEnabledRow.appendChild(joyEnabledInput);
    joyEnabledRow.appendChild(document.createTextNode('Enable joystick'));
    joyBody.appendChild(joyEnabledRow);

    // Axis layout segmented toggle (Flight vs Space)
    const schemeLabel = document.createElement('div');
    schemeLabel.textContent = 'AXIS LAYOUT';
    schemeLabel.style.cssText = SLIDER_CAPTION_CSS;
    joyBody.appendChild(schemeLabel);

    const schemeRow = document.createElement('div');
    schemeRow.style.cssText = 'display:flex;gap:6px;';
    joyBody.appendChild(schemeRow);

    const SCHEME_OPTS = [
      ['flight', 'Flight (X=Roll · Twist=Yaw)'],
      ['space', 'Space (X=Yaw · Twist=Roll)'],
    ];
    const schemeBtns = [];
    for (const [val, cap] of SCHEME_OPTS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'screen-btn';
      b.textContent = cap;
      b.style.cssText = 'width:auto;flex:1;padding:6px 6px;text-align:center;font-size:11px;';
      b.setAttribute('aria-label', 'Axis layout ' + cap);
      b.addEventListener('click', () => {
        s.joystick.scheme = val;
        refreshJoystickWidgets();
        change();
      });
      schemeBtns.push({ val, b });
      schemeRow.appendChild(b);
    }

    // Throttle mode segmented toggle
    const thrModeLabel = document.createElement('div');
    thrModeLabel.textContent = 'THROTTLE SLIDER MODE';
    thrModeLabel.style.cssText = SLIDER_CAPTION_CSS;
    joyBody.appendChild(thrModeLabel);

    const thrModeRow = document.createElement('div');
    thrModeRow.style.cssText = 'display:flex;gap:6px;';
    joyBody.appendChild(thrModeRow);

    const THR_OPTS = [
      ['latch', 'Delta-latched'],
      ['direct', 'Direct slider'],
    ];
    const thrModeBtns = [];
    for (const [val, cap] of THR_OPTS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'screen-btn';
      b.textContent = cap;
      b.style.cssText = 'width:auto;flex:1;padding:6px 6px;text-align:center;font-size:11px;';
      b.setAttribute('aria-label', 'Throttle mode ' + cap);
      b.addEventListener('click', () => {
        s.joystick.throttleMode = val;
        refreshJoystickWidgets();
        change();
      });
      thrModeBtns.push({ val, b });
      thrModeRow.appendChild(b);
    }

    const thrNote = document.createElement('div');
    thrNote.textContent =
      'Delta-latched updates speed when the lever moves so R/F, match speed, and respawn stay clean.';
    thrNote.style.cssText = 'color:#5f7185;font-size:11px;letter-spacing:0.04em;margin:4px 0 6px;';
    joyBody.appendChild(thrNote);

    // Per-axis invert checkboxes (2-column compact grid)
    const invGrid = document.createElement('div');
    invGrid.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 10px;margin:4px 0;';
    joyBody.appendChild(invGrid);

    const joyInvChecks = {};
    const JOY_INV_DEFS = [
      ['invertPitch', 'Invert pitch'],
      ['invertYaw', 'Invert yaw'],
      ['invertRoll', 'Invert roll'],
      ['invertThrottle', 'Invert throttle'],
    ];
    for (const [key, label] of JOY_INV_DEFS) {
      const row = document.createElement('label');
      row.style.cssText =
        'display:flex;align-items:center;gap:8px;padding:4px 2px;min-height:44px;cursor:pointer;letter-spacing:0.04em;';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'rw-settings-check';
      input.style.cssText = 'accent-color:#6fd2e0;width:16px;height:16px;cursor:pointer;flex-shrink:0;';
      input.setAttribute('aria-label', 'Joystick ' + label.toLowerCase());
      input.addEventListener('change', () => {
        s.joystick[key] = input.checked;
        change();
      });
      joyInvChecks[key] = input;
      row.appendChild(input);
      row.appendChild(document.createTextNode(label));
      invGrid.appendChild(row);
    }

    // Sliders: Deadzone, Sensitivity, Response curve
    const joySliderRefreshers = [];
    function addJoySlider(key, heading, aria, min, max, step, fmt, parse) {
      const lbl = document.createElement('div');
      lbl.textContent = heading;
      lbl.style.cssText = SLIDER_CAPTION_CSS;
      joyBody.appendChild(lbl);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;';
      joyBody.appendChild(row);
      const sl = document.createElement('input');
      sl.type = 'range';
      sl.min = String(min);
      sl.max = String(max);
      sl.step = String(step);
      sl.style.cssText = 'flex:1;accent-color:#6fd2e0;cursor:pointer;min-height:44px;';
      sl.setAttribute('aria-label', aria);
      const valEl = document.createElement('span');
      valEl.style.cssText = 'min-width:44px;text-align:right;color:#dce8f4;';
      const sync = () => {
        const cur = s.joystick[key];
        sl.value = String(cur);
        valEl.textContent = fmt(cur);
      };
      sl.addEventListener('input', () => {
        s.joystick[key] = parse(Number(sl.value));
        sync();
        change();
      });
      row.appendChild(sl);
      row.appendChild(valEl);
      joySliderRefreshers.push(sync);
    }

    addJoySlider(
      'deadzone', 'DEADZONE', 'Joystick deadzone', 0, 0.4, 0.01,
      (v) => Math.round(v * 100) + '%',
      (v) => Math.round(Math.max(0, Math.min(0.4, v)) * 100) / 100,
    );
    addJoySlider(
      'sensitivity', 'JOYSTICK SENSITIVITY', 'Joystick sensitivity', 0.25, 3, 0.05,
      (v) => Number(v).toFixed(2),
      (v) => Math.round(Math.max(0.25, Math.min(3, v)) * 100) / 100,
    );
    addJoySlider(
      'curve', 'RESPONSE CURVE (EXPO)', 'Joystick response curve', 1, 3, 0.1,
      (v) => Number(v).toFixed(1) + 'x',
      (v) => Math.round(Math.max(1, Math.min(3, v)) * 10) / 10,
    );

    // --- Vibration / Haptics (enemy-fire 3-tier rumble: PXN WebHID + Gamepad API) ---
    const vibHead = document.createElement('div');
    vibHead.textContent = 'VIBRATION (ENEMY FIRE)';
    vibHead.style.cssText = SLIDER_CAPTION_CSS;
    joyBody.appendChild(vibHead);

    const joyHapticsRow = document.createElement('div');
    joyHapticsRow.setAttribute('data-rw-joy-haptics', '1');
    joyHapticsRow.style.cssText =
      'padding:6px 10px;margin:0 0 6px;background:#0d1624;border:1px solid #22303f;' +
      'font-size:11px;letter-spacing:0.04em;color:#7d93ab;';
    joyHapticsRow.textContent = '○ Checking joystick vibration…';
    joyBody.appendChild(joyHapticsRow);

    const joyVibRow = document.createElement('label');
    joyVibRow.style.cssText =
      'display:flex;align-items:center;gap:10px;padding:4px 2px;min-height:44px;cursor:pointer;letter-spacing:0.06em;';
    const joyVibInput = document.createElement('input');
    joyVibInput.type = 'checkbox';
    joyVibInput.className = 'rw-settings-check';
    joyVibInput.style.cssText = 'accent-color:#6fd2e0;width:16px;height:16px;cursor:pointer;flex-shrink:0;';
    joyVibInput.setAttribute('aria-label', 'Enable enemy-fire vibration');
    joyVibInput.addEventListener('change', () => {
      s.joystick.vibration = joyVibInput.checked;
      if (!s.joystick.vibration) stopRumble(pickGamepad());
      change();
    });
    joyVibRow.appendChild(joyVibInput);
    joyVibRow.appendChild(document.createTextNode('Enable enemy-fire vibration (shield / hull / <50% hull)'));
    joyBody.appendChild(joyVibRow);

    addJoySlider(
      'vibrationIntensity', 'VIBRATION INTENSITY', 'Joystick vibration intensity', 0.25, 1, 0.05,
      (v) => Math.round(v * 100) + '%',
      (v) => Math.round(Math.max(0.25, Math.min(1, v)) * 100) / 100,
    );

    let connectUsbBtn = null;
    let lastHapticsKey = '';
    const refreshHapticsStatus = () => {
      try {
        const st = getHapticsStatus(pickGamepad());
        const key = (st.ready ? '1' : '0') + '|' + st.transport + '|' + st.label;
        if (key === lastHapticsKey) return;
        lastHapticsKey = key;
        joyHapticsRow.textContent = (st.ready ? '● ' : '○ ') + st.label;
        joyHapticsRow.style.color = st.ready ? '#6fd2e0' : '#7d93ab';
        joyHapticsRow.style.borderColor = st.ready ? '#31576b' : '#22303f';
        if (connectUsbBtn) {
          if (st.transport === 'webhid') {
            connectUsbBtn.textContent = 'PXN Vibration Connected (Reconnect USB)';
            connectUsbBtn.style.borderColor = '#31576b';
          } else {
            connectUsbBtn.textContent = 'Connect PXN Vibration (USB — one-time setup)';
            connectUsbBtn.style.borderColor = '#31445c';
          }
        }
      } catch {
        /* ignore */
      }
    };

    const vibActionsRow = document.createElement('div');
    vibActionsRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 8px;';
    joyBody.appendChild(vibActionsRow);

    connectUsbBtn = document.createElement('button');
    connectUsbBtn.type = 'button';
    connectUsbBtn.className = 'screen-btn';
    connectUsbBtn.textContent = 'Connect PXN Vibration (USB — one-time setup)';
    connectUsbBtn.style.cssText = 'width:auto;flex:1 1 100%;padding:7px 8px;text-align:center;font-size:11px;';
    connectUsbBtn.setAttribute('aria-label', 'Connect PXN Vibration USB');
    connectUsbBtn.addEventListener('click', () => {
      requestPxnHidDevice().then((dev) => {
        refreshHapticsStatus();
        if (dev) {
          setJoyStatusOuter('PXN USB vibration connected — future loads reconnect automatically.', true);
          triggerRumble(buildPreviewRumble('hull', s.joystick), pickGamepad());
        } else {
          const st = getHapticsStatus(pickGamepad());
          setJoyStatusOuter(st.lastError
            ? 'PXN USB connect failed: ' + st.lastError
            : 'No PXN USB vibration device selected.');
        }
      }).catch(() => {});
    });
    vibActionsRow.appendChild(connectUsbBtn);

    const VIB_TESTS = [
      ['shield', 'Test Shield', 'Shield'],
      ['hull', 'Test Hull', 'Hull'],
      ['critical', 'Test <50% Hull', '<50% Hull'],
    ];
    for (const [tier, cap, name] of VIB_TESTS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'screen-btn';
      b.textContent = cap;
      b.style.cssText = 'width:auto;flex:1;min-width:96px;padding:6px 6px;text-align:center;font-size:11px;';
      b.setAttribute('aria-label', 'Vibration ' + cap);
      b.addEventListener('click', () => {
        const gpNow = pickGamepad();
        const stNow = getHapticsStatus(gpNow);
        if (stNow.ready) {
          const ok = triggerRumble(buildPreviewRumble(tier, s.joystick), gpNow);
          setJoyStatusOuter(
            ok ? ('Testing ' + name + ' vibration.') : 'Vibration unavailable — check bottom switch.',
            ok,
          );
          return;
        }
        // Not connected yet: use this click gesture to pair PXN WebHID directly if supported.
        if (stNow.webHidSupported) {
          requestPxnHidDevice().then((dev) => {
            refreshHapticsStatus();
            if (dev) {
              triggerRumble(buildPreviewRumble(tier, s.joystick), pickGamepad());
              setJoyStatusOuter('Connected & testing ' + name + ' vibration (auto-connects next load).', true);
            } else {
              const stAfter = getHapticsStatus(pickGamepad());
              setJoyStatusOuter(stAfter.lastError
                ? 'PXN USB connect failed: ' + stAfter.lastError
                : 'Select your PXN-2113 Pro in the browser USB prompt to enable vibration.');
            }
          }).catch(() => {});
          return;
        }
        syncPairedPxnHid().then(() => {
          refreshHapticsStatus();
          const ok = triggerRumble(buildPreviewRumble(tier, s.joystick), pickGamepad());
          setJoyStatusOuter(
            ok ? ('Testing ' + name + ' vibration.') : 'Browser WebHID / gamepad rumble unavailable.',
            ok,
          );
        }).catch(() => {});
      });
      vibActionsRow.appendChild(b);
    }

    // Axis presets row
    const presetLabel = document.createElement('div');
    presetLabel.textContent = 'AXIS PRESETS';
    presetLabel.style.cssText = SLIDER_CAPTION_CSS;
    joyBody.appendChild(presetLabel);

    const presetRow = document.createElement('div');
    presetRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;';
    joyBody.appendChild(presetRow);

    const joyStatusEl = document.createElement('div');
    joyStatusEl.setAttribute('role', 'status');
    joyStatusEl.setAttribute('aria-live', 'polite');
    joyStatusEl.style.cssText =
      'min-height:20px;color:#e8b4a0;font-size:12px;letter-spacing:0.04em;margin:4px 0 6px;';
    const setJoyStatus = (text, okTone = false) => {
      try {
        joyStatusEl.textContent = typeof text === 'string' ? text : '';
        joyStatusEl.style.color = !joyStatusEl.textContent
          ? '#5f7185'
          : (okTone ? '#6fd2e0' : '#e8b4a0');
      } catch { /* ignore */ }
    };
    setJoyStatusOuter = setJoyStatus;

    const PRESET_DEFS = [
      ['pxn10', 'PXN-2113 Pro (A2)'],
      ['slider10', '10-Axis (A6 Slider)'],
      ['stick4', '4-Axis Stick'],
    ];
    for (const [key, cap] of PRESET_DEFS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'screen-btn';
      b.textContent = cap;
      b.style.cssText = 'width:auto;flex:1;min-width:110px;padding:6px 6px;text-align:center;font-size:11px;';
      b.setAttribute('aria-label', 'Apply preset ' + cap);
      b.addEventListener('click', () => {
        endJoyListen();
        s.joystick.axes = Object.assign({}, JOYSTICK_AXIS_PRESETS[key]);
        refreshJoystickWidgets();
        change();
        setJoyStatus('Applied ' + cap + ' axis preset.', true);
      });
      presetRow.appendChild(b);
    }

    joyBody.appendChild(joyStatusEl);

    // Axis & Button capture rows
    const joyAxisBtns = {};
    const joyActionBtns = {};

    const axisHead = document.createElement('div');
    axisHead.textContent = 'AXIS ASSIGNMENTS (click, then move axis · Backspace clears)';
    axisHead.style.cssText = SLIDER_CAPTION_CSS;
    joyBody.appendChild(axisHead);

    function joySlotCaption(kind, id) {
      if (joyListen && joyListen.kind === kind && joyListen.id === id) {
        return kind === 'axis' ? 'Move axis…' : 'Press button…';
      }
      if (kind === 'axis') return axisLabel(s.joystick.axes[id]);
      return buttonLabel(s.joystick.buttons[id]);
    }

    function refreshJoyBindButtons() {
      for (let i = 0; i < JOYSTICK_AXIS_SLOTS.length; i++) {
        const slot = JOYSTICK_AXIS_SLOTS[i];
        const b = joyAxisBtns[slot.id];
        if (!b) continue;
        const cap = joySlotCaption('axis', slot.id);
        const active = !!(joyListen && joyListen.kind === 'axis' && joyListen.id === slot.id);
        b.textContent = cap;
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
        b.setAttribute('aria-label', slot.label + ' ' + cap);
        b.style.borderColor = active ? '#6fd2e0' : '#31445c';
        b.style.color = active ? '#6fd2e0' : '#dce8f4';
      }
      for (let i = 0; i < JOYSTICK_BUTTON_ACTIONS.length; i++) {
        const act = JOYSTICK_BUTTON_ACTIONS[i];
        const b = joyActionBtns[act.id];
        if (!b) continue;
        const cap = joySlotCaption('button', act.id);
        const active = !!(joyListen && joyListen.kind === 'button' && joyListen.id === act.id);
        b.textContent = cap;
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
        b.setAttribute('aria-label', 'Joystick ' + act.label + ' ' + cap);
        b.style.borderColor = active ? '#6fd2e0' : '#31445c';
        b.style.color = active ? '#6fd2e0' : '#dce8f4';
      }
    }

    endJoyListen = () => {
      joyListen = null;
      refreshJoyBindButtons();
    };

    function startJoyListen(kind, id, label, isHat = false) {
      try {
        endListen();
        const gp = pickGamepad();
        const baselineAxes = gp && gp.axes ? Array.from(gp.axes, Number) : null;
        const baselineBtns = gp && gp.buttons
          ? Array.from({ length: gp.buttons.length }, (_, i) => isButtonPressed(gp, i))
          : null;
        joyListen = { kind, id, label, isHat, baselineAxes, baselineBtns };
        refreshJoyBindButtons();
        if (!gp) {
          setJoyStatus('Press a button on your joystick to wake it, then ' + (kind === 'axis' ? 'move the axis' : 'press the button') + ' (Esc cancels, Backspace clears).');
        } else {
          setJoyStatus((kind === 'axis' ? 'Move the axis for ' : 'Press a stick button for ') + label + ' (Esc cancels, Backspace clears).', true);
        }
      } catch {
        joyListen = null;
      }
    }

    function applyJoyBind(kind, id, label, newIdx) {
      const table = kind === 'axis' ? s.joystick.axes : s.joystick.buttons;
      const list = kind === 'axis' ? JOYSTICK_AXIS_SLOTS : JOYSTICK_BUTTON_ACTIONS;
      const fmt = kind === 'axis' ? axisLabel : buttonLabel;
      const prevIdx = table[id];
      let swappedWith = '';
      if (newIdx >= 0) {
        for (let i = 0; i < list.length; i++) {
          const other = list[i];
          if (other.id !== id && table[other.id] === newIdx) {
            table[other.id] = prevIdx;
            swappedWith = other.label;
            break;
          }
        }
      }
      table[id] = newIdx;
      endJoyListen();
      persist();
      refreshJoystickWidgets();
      if (newIdx < 0) {
        setJoyStatus('Cleared ' + label + '.', true);
      } else if (swappedWith) {
        setJoyStatus(label + ' → ' + fmt(newIdx) + ' (swapped with ' + swappedWith + ').', true);
      } else {
        setJoyStatus(label + ' → ' + fmt(newIdx) + '.', true);
      }
    }

    clearJoyListenBinding = () => {
      if (!joyListen) return;
      applyJoyBind(joyListen.kind, joyListen.id, joyListen.label, -1);
    };

    for (let i = 0; i < JOYSTICK_AXIS_SLOTS.length; i++) {
      const slot = JOYSTICK_AXIS_SLOTS[i];
      const row = document.createElement('div');
      row.setAttribute('data-rw-joy-row', 'axis:' + slot.id);
      row.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px;';
      const name = document.createElement('span');
      name.textContent = slot.label;
      name.style.cssText = 'letter-spacing:0.04em;flex:1;';
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = BIND_BTN_CSS;
      joyAxisBtns[slot.id] = b;
      b.addEventListener('focus', () => {
        b.style.outline = '2px solid #6fd2e0';
        b.style.outlineOffset = '2px';
      });
      b.addEventListener('blur', () => { b.style.outline = 'none'; });
      b.addEventListener('click', () => {
        startJoyListen('axis', slot.id, slot.label, slot.isHat);
      });
      row.appendChild(name);
      row.appendChild(b);
      joyBody.appendChild(row);
    }

    const btnHead = document.createElement('div');
    btnHead.textContent = 'BUTTON ASSIGNMENTS (click, then press stick button · Backspace clears)';
    btnHead.style.cssText = SLIDER_CAPTION_CSS;
    joyBody.appendChild(btnHead);

    for (let i = 0; i < JOYSTICK_BUTTON_ACTIONS.length; i++) {
      const act = JOYSTICK_BUTTON_ACTIONS[i];
      const row = document.createElement('div');
      row.setAttribute('data-rw-joy-row', 'button:' + act.id);
      row.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px;';
      const name = document.createElement('span');
      name.textContent = act.label;
      name.style.cssText = 'letter-spacing:0.04em;flex:1;';
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = BIND_BTN_CSS;
      joyActionBtns[act.id] = b;
      b.addEventListener('focus', () => {
        b.style.outline = '2px solid #6fd2e0';
        b.style.outlineOffset = '2px';
      });
      b.addEventListener('blur', () => { b.style.outline = 'none'; });
      b.addEventListener('click', () => {
        startJoyListen('button', act.id, act.label, false);
      });
      row.appendChild(name);
      row.appendChild(b);
      joyBody.appendChild(row);
    }

    addResetButton(joyBody, 'Reset joystick', () => {
      endJoyListen();
      const preset = presetKeyForGamepad(pickGamepad());
      s.joystick = copyDefaultJoystick(preset);
      refreshJoystickWidgets();
      change();
      setJoyStatus('Joystick reset to defaults.', true);
    });

    function pollJoyMonitor() {
      try {
        refreshHapticsStatus();
        const gp = pickGamepad();
        syncJoyDisclosure(gp);
        if (!gp) {
          joyDeviceRow.textContent = '○ No joystick detected — plug in and press a button on your stick';
          joyDeviceRow.style.color = '#7d93ab';
          joyDeviceRow.style.borderColor = '#22303f';
          ensureMonitorAxes(0);
          joyHatRead.textContent = 'HAT: CENTER';
          joyBtnsRead.textContent = 'BUTTONS: none';
          return;
        }
        const axLen = gp.axes ? gp.axes.length : 0;
        const btnLen = gp.buttons ? gp.buttons.length : 0;
        joyDeviceRow.textContent = '● ' + (gp.id || 'Gamepad') + ' — ' + axLen + ' axes · ' + btnLen + ' btns';
        joyDeviceRow.style.color = '#6fd2e0';
        joyDeviceRow.style.borderColor = '#31576b';

        ensureMonitorAxes(axLen);
        for (let i = 0; i < axLen; i++) {
          const v = Number(gp.axes[i]);
          const node = monitorAxisNodes[i];
          if (!node) continue;
          const outOfRange = !Number.isFinite(v) || Math.abs(v) > 1.08;
          if (outOfRange) {
            node.val.textContent = 'POV';
            node.val.style.color = '#5f7185';
            node.fill.style.left = '50%';
            node.fill.style.width = '0%';
            node.tag.style.color = '#7d93ab';
          } else {
            const c = Math.max(-1, Math.min(1, v));
            node.val.textContent = (c >= 0 ? '+' : '') + c.toFixed(2);
            const active = Math.abs(c) >= 0.08;
            node.val.style.color = active ? '#6fd2e0' : '#8fa6bd';
            node.tag.style.color = active ? '#6fd2e0' : '#7d93ab';
            const pct = Math.abs(c) * 50;
            node.fill.style.left = (c >= 0 ? 50 : 50 - pct) + '%';
            node.fill.style.width = pct.toFixed(1) + '%';
          }
        }

        const hat = readHatStrafe(gp, s.joystick.axes.hat);
        joyHatRead.textContent = 'HAT: ' + hat.label;
        joyHatRead.style.color = hat.label === 'CENTER' ? '#7d93ab' : '#6fd2e0';

        const held = [];
        for (let i = 0; i < btnLen; i++) {
          if (isButtonPressed(gp, i)) held.push('Btn ' + (i + 1));
        }
        joyBtnsRead.textContent = 'BUTTONS: ' + (held.length ? held.join(', ') : 'none');
        joyBtnsRead.style.color = held.length ? '#6fd2e0' : '#7d93ab';

        // Handle active joystick bind capture.
        if (joyListen) {
          if (joyListen.kind === 'axis') {
            if (!joyListen.baselineAxes || joyListen.baselineAxes.length !== axLen) {
              joyListen.baselineAxes = Array.from(gp.axes, Number);
            } else {
              let bestIdx = -1;
              let bestDelta = 0.35;
              for (let i = 0; i < axLen; i++) {
                const v = Number(gp.axes[i]);
                const base = joyListen.baselineAxes[i];
                if (!Number.isFinite(v) || !Number.isFinite(base)) continue;
                if (joyListen.isHat) {
                  // POV hat entering [-1, 1] from out-of-range neutral (e.g. 3.2857 -> -1).
                  if (Math.abs(base) > 1.08 && Math.abs(v) <= 1.08) {
                    bestIdx = i;
                    break;
                  }
                  const d = Math.abs(v - base);
                  if (d >= bestDelta) { bestDelta = d; bestIdx = i; }
                } else {
                  if (Math.abs(v) > 1.08 || Math.abs(base) > 1.08) continue;
                  const d = Math.abs(v - base);
                  if (d >= bestDelta) { bestDelta = d; bestIdx = i; }
                }
              }
              if (bestIdx >= 0) {
                applyJoyBind('axis', joyListen.id, joyListen.label, bestIdx);
              }
            }
          } else if (joyListen.kind === 'button') {
            if (!joyListen.baselineBtns || joyListen.baselineBtns.length !== btnLen) {
              joyListen.baselineBtns = Array.from({ length: btnLen }, (_, i) => isButtonPressed(gp, i));
            } else {
              for (let i = 0; i < btnLen; i++) {
                const down = isButtonPressed(gp, i);
                if (!down) {
                  joyListen.baselineBtns[i] = false;
                } else if (!joyListen.baselineBtns[i]) {
                  applyJoyBind('button', joyListen.id, joyListen.label, i);
                  break;
                }
              }
            }
          }
        }
      } catch {
        /* never throw from joystick monitor */
      }
    }

    pollJoyNow = pollJoyMonitor;

    stopJoyMonitor = () => {
      if (joyRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(joyRaf);
      }
      joyRaf = 0;
    };

    startJoyMonitor = () => {
      stopJoyMonitor();
      syncPairedPxnHid().then(refreshHapticsStatus).catch(() => {});
      refreshHapticsStatus();
      pollJoyMonitor();
      if (typeof requestAnimationFrame !== 'function') return;
      const step = () => {
        if (!open) { joyRaf = 0; return; }
        pollJoyMonitor();
        joyRaf = requestAnimationFrame(step);
      };
      joyRaf = requestAnimationFrame(step);
    };

    refreshJoystickWidgets = () => {
      try {
        s.joystick = sanitizeJoystick(s.joystick);
        joyEnabledInput.checked = !!s.joystick.enabled;
        joyVibInput.checked = s.joystick.vibration !== false;
        refreshHapticsStatus();
        for (let i = 0; i < schemeBtns.length; i++) {
          const active = s.joystick.scheme === schemeBtns[i].val;
          const b = schemeBtns[i].b;
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
          b.style.borderColor = active ? '#6fd2e0' : '#31445c';
          b.style.color = active ? '#6fd2e0' : '#9fb2c6';
          b.style.background = active ? '#162437' : '#131e2e';
        }
        for (let i = 0; i < thrModeBtns.length; i++) {
          const active = s.joystick.throttleMode === thrModeBtns[i].val;
          const b = thrModeBtns[i].b;
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
          b.style.borderColor = active ? '#6fd2e0' : '#31445c';
          b.style.color = active ? '#6fd2e0' : '#9fb2c6';
          b.style.background = active ? '#162437' : '#131e2e';
        }
        for (const key of Object.keys(joyInvChecks)) {
          joyInvChecks[key].checked = !!s.joystick[key];
        }
        for (let i = 0; i < joySliderRefreshers.length; i++) joySliderRefreshers[i]();
        refreshJoyBindButtons();
      } catch {
        /* never throw from Settings paint */
      }
    };

    refreshJoystickWidgets();
  } catch {
    /* never throw from Settings paint */
  }

  // --- audio (RW-002 PR2). Mute + master + buses. No preview blips. ---
  const busRefreshers = [];
  let vol = null;
  let refreshVolume = () => {};
  try {
    addSectionHead('AUDIO');
    const audioNote = document.createElement('div');
    audioNote.textContent =
      'Master multiplies every bus; mute silences output and does not change slider values.';
    audioNote.style.cssText = 'color:#5f7185;font-size:11px;letter-spacing:0.04em;margin:0 0 8px;';
    panel.appendChild(audioNote);

    const AUDIO_CHECK_KEYS = ['muted', 'hudAlerts'];
    for (let i = 0; i < AUDIO_CHECK_KEYS.length; i++) {
      const want = AUDIO_CHECK_KEYS[i];
      let pair = null;
      for (let j = 0; j < CHECKBOXES.length; j++) {
        if (CHECKBOXES[j][0] === want) pair = CHECKBOXES[j];
      }
      if (pair) addCheckbox(pair[0], pair[1], 'min-height:44px;');
    }

    const volLabel = document.createElement('div');
    volLabel.style.cssText = SLIDER_CAPTION_CSS;
    panel.appendChild(volLabel);
    const volRow = document.createElement('div');
    volRow.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;';
    panel.appendChild(volRow);
    vol = document.createElement('input');
    vol.type = 'range';
    vol.min = '0';
    vol.max = '100';
    vol.step = '1';
    vol.value = String(Math.round(s.masterVolume * 100));
    vol.style.cssText = 'flex:1;accent-color:#6fd2e0;cursor:pointer;min-height:44px;';
    vol.setAttribute('aria-label', 'Master volume');
    const volValue = document.createElement('span');
    volValue.style.cssText = 'min-width:38px;text-align:right;color:#dce8f4;';
    refreshVolume = () => {
      volLabel.textContent = 'MASTER VOLUME';
      volValue.textContent = vol.value + '%';
    };
    vol.addEventListener('input', () => {
      s.masterVolume = Math.max(0, Math.min(1, Number(vol.value) / 100));
      refreshVolume();
      change();
    });
    refreshVolume();
    volRow.appendChild(vol);
    volRow.appendChild(volValue);

    const BUS_SLIDERS = [
      ['musicVolume', 'MUSIC VOLUME', 'Music volume'],
      ['effectsVolume', 'EFFECTS VOLUME', 'Effects volume'],
      ['voiceVolume', 'VOICE VOLUME', 'Voice volume'],
      ['uiVolume', 'UI VOLUME', 'UI volume'],
    ];
    function clampBusVolume(v) {
      if (typeof v !== 'number' || !Number.isFinite(v)) return 1;
      return Math.max(0, Math.min(1, v));
    }
    for (const [key, heading, aria] of BUS_SLIDERS) {
      const busLabel = document.createElement('div');
      busLabel.style.cssText = SLIDER_CAPTION_CSS;
      panel.appendChild(busLabel);
      const busRow = document.createElement('div');
      busRow.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;';
      panel.appendChild(busRow);
      const busSl = document.createElement('input');
      busSl.type = 'range';
      busSl.min = '0';
      busSl.max = '100';
      busSl.step = '1';
      busSl.style.cssText = 'flex:1;accent-color:#6fd2e0;cursor:pointer;min-height:44px;';
      busSl.setAttribute('aria-label', aria);
      const busVal = document.createElement('span');
      busVal.style.cssText = 'min-width:38px;text-align:right;color:#dce8f4;';
      const refreshBus = () => {
        try {
          const g = clampBusVolume(s[key]);
          s[key] = g;
          busSl.value = String(Math.round(g * 100));
          busLabel.textContent = heading;
          busVal.textContent = busSl.value + '%';
        } catch {
          /* never throw from Settings paint */
        }
      };
      busSl.addEventListener('input', () => {
        try {
          s[key] = clampBusVolume(Number(busSl.value) / 100);
          refreshBus();
          change();
        } catch {
          /* never throw from Settings paint */
        }
      });
      refreshBus();
      busRow.appendChild(busSl);
      busRow.appendChild(busVal);
      busRefreshers.push(refreshBus);
    }

    addResetButton(panel, 'Reset audio', () => {
      s.musicVolume = FIELD_DEFAULTS.musicVolume;
      s.effectsVolume = FIELD_DEFAULTS.effectsVolume;
      s.voiceVolume = FIELD_DEFAULTS.voiceVolume;
      s.uiVolume = FIELD_DEFAULTS.uiVolume;
      for (let i = 0; i < busRefreshers.length; i++) busRefreshers[i]();
      change();
    });
  } catch {
    /* never throw from Settings paint */
  }

  // ---------- KEYS (RW-002 PR4) ----------
  let listeningId = null;
  let pendingArm = null;
  let lastFocus = null;
  let swallowMenu = false;
  const bindBtns = {};

  const statusEl = document.createElement('div');
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.style.cssText =
    'min-height:20px;color:#e8b4a0;font-size:12px;letter-spacing:0.04em;margin:4px 0 8px;';

  function setStatus(text) {
    try {
      statusEl.textContent = typeof text === 'string' ? text : '';
      statusEl.style.color = statusEl.textContent ? '#e8b4a0' : '#5f7185';
    } catch {
      /* never throw from Settings paint */
    }
  }

  function liveSettingsCode() {
    try {
      const c = codeOf(ctx, 'settings');
      if (typeof c === 'string' && c) return c;
    } catch {
      /* default */
    }
    return 'KeyO';
  }

  function refreshHint() {
    try {
      const lab = shortLabel(liveSettingsCode());
      hint.textContent = lab + ' or ESC to close — changes apply immediately';
    } catch {
      hint.textContent = 'O or ESC to close — changes apply immediately';
    }
  }

  function bindCaption(id) {
    try {
      if (listeningId === id) return 'Press a key…';
      return shortLabel(codeOf(ctx, id));
    } catch {
      return '?';
    }
  }

  function refreshBindButtons() {
    try {
      for (let i = 0; i < COMMANDS.length; i++) {
        const id = COMMANDS[i].id;
        const b = bindBtns[id];
        if (!b) continue;
        b.textContent = bindCaption(id);
        b.setAttribute('aria-pressed', listeningId === id ? 'true' : 'false');
        const lab = COMMANDS[i].label;
        b.setAttribute('aria-label', lab + ' bind ' + bindCaption(id));
      }
    } catch {
      /* never throw from Settings paint */
    }
  }

  function endListen() {
    listeningId = null;
    pendingArm = null;
    refreshBindButtons();
  }

  function startListen(id) {
    try {
      if (typeof id !== 'string' || !id) return;
      endJoyListen();
      listeningId = id;
      pendingArm = null;
      setStatus('');
      refreshBindButtons();
    } catch {
      listeningId = null;
    }
  }

  function statusToken(code) {
    try {
      const lab = shortLabel(code);
      if (lab && lab !== '?') return lab;
    } catch {
      /* use code */
    }
    return typeof code === 'string' && code ? code : '?';
  }

  function applyCandidate(id, code) {
    try {
      const occ = conflictFor(s.bindings, id, code);
      if (occ === 'reserved') {
        setStatus(statusToken(code) + ' is reserved');
        endListen();
        return;
      }
      if (occ) {
        const other = commandLabel(occ) || occ;
        setStatus(statusToken(code) + ' is used by ' + other);
        endListen();
        return;
      }
      const next = persistBindingsMap(s.bindings);
      next[id] = code;
      s.bindings = persistBindingsMap(next);
      persist();
      refreshHint();
      setStatus('');
      endListen();
    } catch {
      endListen();
    }
  }

  function isIgnoredMouseTarget(target) {
    let el = target;
    try {
      if (el && el.nodeType === 3) el = el.parentElement;
      while (el && el !== root) {
        const tag = el.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'LABEL' || tag === 'SELECT' || tag === 'TEXTAREA') {
          return true;
        }
        if (el.getAttribute && el.getAttribute('data-rw-keys-row') === '1') return true;
        el = el.parentElement;
      }
    } catch {
      return true;
    }
    return false;
  }

  function mouseCode(button) {
    if (button === 0) return 'Mouse0';
    if (button === 1) return 'Mouse1';
    if (button === 2) return 'Mouse2';
    return '';
  }

  try {
    addSectionHead('KEYS');
    panel.appendChild(statusEl);

    for (let i = 0; i < COMMANDS.length; i++) {
      const cmd = COMMANDS[i];
      const row = document.createElement('div');
      row.setAttribute('data-rw-keys-row', '1');
      row.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px;';
      const name = document.createElement('span');
      name.textContent = cmd.label;
      name.style.cssText = 'letter-spacing:0.04em;flex:1;';
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = BIND_BTN_CSS;
      bindBtns[cmd.id] = b;
      b.addEventListener('keydown', (e) => {
        try {
          if (e.repeat) return;
          if (e.code === 'Enter' || e.code === 'Space') {
            e.preventDefault();
            pendingArm = { id: cmd.id, code: e.code };
          }
        } catch {
          /* never throw from capture */
        }
      });
      b.addEventListener('keyup', (e) => {
        try {
          if (!pendingArm || pendingArm.id !== cmd.id) return;
          if (e.code !== pendingArm.code) return;
          e.preventDefault();
          startListen(cmd.id);
        } catch {
          pendingArm = null;
        }
      });
      b.addEventListener('focus', () => {
        b.style.outline = '2px solid #6fd2e0';
        b.style.outlineOffset = '2px';
      });
      b.addEventListener('blur', () => { b.style.outline = 'none'; });
      b.addEventListener('pointerup', () => {
        try { startListen(cmd.id); } catch { /* never throw */ }
      });
      row.appendChild(name);
      row.appendChild(b);
      panel.appendChild(row);
    }
    refreshBindButtons();

    addResetButton(panel, 'Reset keys', () => {
      endListen();
      s.bindings = sanitizeBindings(null);
      persist();
      refreshHint();
      refreshBindButtons();
      setStatus('');
    });
    addResetButton(panel, 'Reset all', () => {
      endListen();
      endJoyListen();
      for (const key of Object.keys(FIELDS)) {
        if (key === 'bindings') {
          s.bindings = sanitizeBindings(null);
          continue;
        }
        if (key === 'joystick') {
          s.joystick = copyDefaultJoystick(presetKeyForGamepad(pickGamepad()));
          continue;
        }
        if (Object.hasOwn(FIELD_DEFAULTS, key)) s[key] = FIELD_DEFAULTS[key];
      }
      change();
      refreshWidgets();
      refreshHint();
      refreshBindButtons();
      setStatus('');
      setJoyStatusOuter('');
    });
  } catch {
    /* never throw from Settings paint */
  }

  function refreshWidgets() {
    try {
      for (const key of Object.keys(checkboxInputs)) checkboxInputs[key].checked = !!s[key];
      refreshFlightControls();
      refreshScaleButtons();
      if (vol) {
        vol.value = String(Math.round(s.masterVolume * 100));
        refreshVolume();
      }
      refreshJoystickWidgets();
      for (let i = 0; i < busRefreshers.length; i++) busRefreshers[i]();
      refreshBindButtons();
      refreshHint();
    } catch {
      /* never throw from Settings paint */
    }
  }

  function restoreFocus() {
    try {
      const el = lastFocus;
      lastFocus = null;
      if (el && el.isConnected && typeof el.focus === 'function') {
        el.focus();
      }
    } catch {
      /* leave focus on body */
    }
  }

  function syncPauseActionTab() {
    try {
      const nodes = document.querySelectorAll('[data-pause-action]');
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].tabIndex = open ? -1 : 0;
      }
    } catch {
      /* pause cover is best-effort */
    }
  }

  function panelFocusables() {
    const list = [];
    try {
      const nodes = panel.querySelectorAll('button, input, select, textarea');
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.disabled) continue;
        let hidden = false;
        let cur = n;
        while (cur && cur !== panel) {
          if (cur.style && cur.style.display === 'none') { hidden = true; break; }
          cur = cur.parentElement;
        }
        if (hidden) continue;
        list.push(n);
      }
    } catch {
      /* empty */
    }
    return list;
  }

  panel.addEventListener('keydown', (e) => {
    try {
      if (!open || listeningId || joyListen) return;
      if (e.key !== 'Tab') return;
      const list = panelFocusables();
      if (!list.length) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    } catch {
      /* never throw */
    }
  });

  document.body.appendChild(root);

  // ---------- open/close ----------
  let open = false;
  function setOpen(next) {
    try {
      const want = next === true;
      if (want === open) {
        if (want) refreshWidgets();
        return;
      }
      if (!want) {
        endListen();
        endJoyListen();
        stopJoyMonitor();
        swallowMenu = false;
        open = false;
        root.style.display = 'none';
        root.style.pointerEvents = 'none';
        panel.setAttribute('aria-modal', 'false');
        syncPauseActionTab();
        restoreFocus();
        return;
      }
      try { lastFocus = document.activeElement; } catch { lastFocus = null; }
      open = true;
      root.style.display = 'flex';
      root.style.pointerEvents = 'auto';
      panel.tabIndex = -1;
      panel.setAttribute('aria-modal', 'true');
      guideStatus.textContent = '';
      refreshWidgets();
      startJoyMonitor();
      if (pendingRepairNote) {
        setStatus(pendingRepairNote);
        pendingRepairNote = '';
      }
      try { panel.focus(); } catch { /* ignore */ }
      syncPauseActionTab();
    } catch {
      /* never throw from Settings */
    }
  }

  function onCaptureKeyDown(e) {
    try {
      if (!open || ctx.guideApi?.isOpen?.() === true) return;
      if (joyListen) {
        if (e.repeat) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        const code = e && e.code;
        if (code === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          endJoyListen();
          setJoyStatusOuter('');
          return;
        }
        if (code === 'Backspace' || code === 'Delete') {
          e.preventDefault();
          e.stopImmediatePropagation();
          clearJoyListenBinding();
          return;
        }
        return;
      }
      if (!listeningId) return;
      if (e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const code = e && e.code;
      if (code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        endListen();
        setStatus('');
        return;
      }
      if (typeof code !== 'string' || !code) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      applyCandidate(listeningId, code);
    } catch {
      /* never throw from capture */
    }
  }

  function onCaptureMouseDown(e) {
    try {
      if (!open || !listeningId || ctx.guideApi?.isOpen?.() === true) return;
      const mcode = mouseCode(e && e.button);
      if ((e && e.button === 1) || (e && e.button === 2)) {
        try { e.preventDefault(); } catch { /* ignore */ }
        swallowMenu = true;
      }
      if (!mcode) return;
      if (isIgnoredMouseTarget(e && e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      applyCandidate(listeningId, mcode);
    } catch {
      /* never throw from capture */
    }
  }

  function onCaptureContextMenu(e) {
    try {
      if (!open) return;
      if (!listeningId && !swallowMenu) return;
      e.preventDefault();
      swallowMenu = false;
    } catch {
      /* never throw from capture */
    }
  }

  function onCaptureAuxClick(e) {
    try {
      if (!open) return;
      if (!listeningId && !swallowMenu) return;
      if (e && (e.button === 1 || e.button === 2)) e.preventDefault();
    } catch {
      /* never throw from capture */
    }
  }

  window.addEventListener('keydown', onCaptureKeyDown, true);
  window.addEventListener('mousedown', onCaptureMouseDown, true);
  window.addEventListener('contextmenu', onCaptureContextMenu, true);
  window.addEventListener('auxclick', onCaptureAuxClick, true);

  window.addEventListener('keydown', (e) => {
    try {
      if (e.repeat) return;
      if (ctx.guideApi?.isOpen?.() === true) return;
      if (joyListen) {
        if (e.code === 'Escape') {
          endJoyListen();
          setJoyStatusOuter('');
        }
        return;
      }
      if (listeningId) {
        if (e.code === 'Escape') {
          endListen();
          setStatus('');
        }
        return;
      }
      const settingsCode = liveSettingsCode();
      if (e.code === settingsCode) {
        setOpen(!open);
      } else if (e.code === 'Escape' && open) {
        setOpen(false);
      }
    } catch {
      /* never throw from Settings */
    }
  });

  window.addEventListener('gamepadconnected', () => {
    try { if (open) pollJoyNow(); } catch { /* ignore */ }
  });
  window.addEventListener('gamepaddisconnected', () => {
    try { if (open) pollJoyNow(); } catch { /* ignore */ }
  });

  ctx.settingsApi = {
    resetFps: fps.reset,
    recordFrame: fps.recordFrame,
    isOpen() {
      try { return open === true; } catch { return false; }
    },
    setOpen(next) {
      try { setOpen(next === true); } catch { /* never throw */ }
    },
    toggle() {
      try { setOpen(!open); } catch { /* never throw */ }
    },
    isListening() {
      try { return listeningId != null || joyListen != null; } catch { return false; }
    },
    pollJoystickNow() {
      try { if (open) pollJoyNow(); } catch { /* ignore */ }
    },
    setHints(next) {
      try {
        s.hints = next === true;
        change();
        refreshWidgets();
      } catch { /* never throw */ }
    },
  };

  refreshHint();
  apply(); // initial classes + text scale from loaded settings

  // Everything is event/DOM driven — nothing to do per frame.
  return { update() {} };
}
