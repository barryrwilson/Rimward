/**
 * PXN-2113 Pro / Web Gamepad integration test.
 *
 * Covers:
 *  - src/systems/gamepad.js pure math, POV HAT decoding, PXN-2113 detection,
 *    flight/space axis schemes, and JSON-safe settings sanitization.
 *  - src/systems/controls.js joystick steering, boresight reticle handoff,
 *    delta-latched vs direct throttle, recovery/berth re-anchoring, button edges,
 *    fire/drift ownership gates (pause/dock/settings/hail/blur/disconnect), and
 *    Agent Play ownership boundaries.
 *  - src/systems/settings.js JOYSTICK persistence, live monitor, axis/button
 *    capture with auto-swap, Escape cancel, Backspace clear, and reset buttons.
 *
 * Run: npm run test:joystick
 */

let fails = 0;
let checks = 0;
function pin(name, ok, detail = '') {
  checks++;
  if (ok) {
    console.log(`ok — ${name}`);
  } else {
    fails++;
    console.error(`FAIL — ${name}${detail ? ' (' + detail + ')' : ''}`);
  }
}
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;

// --- Minimal browser stubs for controls.js & settings.js ---------------------
const winListeners = Object.create(null);
let mockGamepads = [];
const storage = Object.create(null);

globalThis.localStorage = {
  getItem(k) { return Object.hasOwn(storage, k) ? storage[k] : null; },
  setItem(k, v) { storage[k] = String(v); },
  removeItem(k) { delete storage[k]; },
};

Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    getGamepads() { return mockGamepads; },
  },
});

globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener(type, fn, capture) {
    const key = (capture ? 'cap:' : '') + type;
    (winListeners[key] ??= []).push(fn);
  },
  removeEventListener(type, fn, capture) {
    const key = (capture ? 'cap:' : '') + type;
    const arr = winListeners[key];
    if (!arr) return;
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  },
};

function makeNode(tag) {
  const attrs = Object.create(null);
  const listeners = Object.create(null);
  const node = {
    tagName: String(tag || 'DIV').toUpperCase(),
    nodeType: 1,
    children: [],
    parentElement: null,
    style: { setProperty() {} },
    className: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    tabIndex: 0,
    isConnected: true,
    classList: {
      set: new Set(),
      toggle(c, on) { if (on) this.set.add(c); else this.set.delete(c); },
      contains(c) { return this.set.has(c); },
    },
    get firstChild() { return this.children[0] || null; },
    appendChild(child) {
      if (child && typeof child === 'object') child.parentElement = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      const i = this.children.indexOf(child);
      if (i >= 0) this.children.splice(i, 1);
      return child;
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.hasOwn(attrs, k) ? attrs[k] : null; },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    dispatch(type, ev = {}) {
      const e = { preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}, target: this, ...ev };
      for (const fn of listeners[type] || []) fn(e);
    },
    click() { this.dispatch('click'); },
    focus() { globalThis.document.activeElement = this; },
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        if (!n || !n.children) return;
        for (const c of n.children) {
          if (c.nodeType === 1) {
            if (sel.includes(c.tagName.toLowerCase()) || (sel.startsWith('[') && c.getAttribute(sel.slice(1, -1)) != null)) {
              out.push(c);
            }
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    },
  };
  return node;
}

const bodyNode = makeNode('BODY');
globalThis.document = {
  body: bodyNode,
  activeElement: null,
  createElement(tag) { return makeNode(tag); },
  createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
  getElementById() { return null; },
  querySelectorAll() { return []; },
};

function dispatchWin(type, ev = {}) {
  let stopped = false;
  const e = {
    preventDefault() {},
    stopPropagation() { stopped = true; },
    stopImmediatePropagation() { stopped = true; },
    ...ev,
  };
  for (const fn of winListeners['cap:' + type] || []) {
    if (stopped) return e;
    fn(e);
  }
  for (const fn of winListeners[type] || []) {
    if (stopped) return e;
    fn(e);
  }
  return e;
}

function makePxnGamepad(overrides = {}) {
  const axes = overrides.axes
    ? overrides.axes.slice()
    : [0, 0, 1, 0, 0, 0, 0, 0, 0, 3.285714]; // A2 throttle at +1 (idle), A5 twist 0, A9 POV neutral 3.2857
  const buttons = Array.from({ length: 12 }, (_, i) => ({
    pressed: Array.isArray(overrides.pressed) ? overrides.pressed.includes(i) : false,
    value: Array.isArray(overrides.pressed) && overrides.pressed.includes(i) ? 1 : 0,
  }));
  return {
    id: overrides.id ?? 'PXN-2113 Pro (Vendor: 11ff Product: 0837)',
    index: overrides.index ?? 0,
    connected: overrides.connected ?? true,
    mapping: overrides.mapping ?? '',
    axes,
    buttons,
  };
}

// =============================================================================
// 1. Pure gamepad.js tests
// =============================================================================
const gpMod = await import('../src/systems/gamepad.js');

const pxn = makePxnGamepad();
pin('isPxn2113 matches exact Chromium ID', gpMod.isPxn2113(pxn) === true);
pin('presetKeyForGamepad picks pxn10 (A2 throttle, A5 twist) for PXN-2113 Pro',
  gpMod.presetKeyForGamepad(pxn) === 'pxn10'
  && gpMod.JOYSTICK_AXIS_PRESETS.pxn10.throttle === 2
  && gpMod.JOYSTICK_AXIS_PRESETS.pxn10.twist === 5);
pin(
  'presetKeyForGamepad picks slider10 for generic 10-axis stick with Slider at rail',
  gpMod.presetKeyForGamepad({
    id: 'Logitech Extreme 3D Pro',
    connected: true,
    mapping: '',
    axes: [0, 0, 0, 0, 0, 0, 1, 0, 0, 3.285714],
    buttons: [],
  }) === 'slider10',
);

mockGamepads = [
  { id: 'Generic Xbox Pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: [] },
  pxn,
];
pin('pickGamepad prefers PXN-2113 over generic pad', gpMod.pickGamepad()?.id === pxn.id);

// Deadzone & curve math
pin('shapeAxis zeroes inside deadzone', gpMod.shapeAxis(0.11, 0.12, 1.6, 1) === 0);
pin('shapeAxis smooth past deadzone (no step jump)', gpMod.shapeAxis(0.13, 0.12, 1.6, 1) > 0 && gpMod.shapeAxis(0.13, 0.12, 1.6, 1) < 0.05);
pin('shapeAxis reaches full 1.0 at deflection 1.0', near(gpMod.shapeAxis(1.0, 0.12, 1.6, 1), 1.0));
pin('shapeAxis expo softens mid-deflection vs linear', gpMod.shapeAxis(0.56, 0.12, 1.6, 1) < gpMod.shapeAxis(0.56, 0.12, 1.0, 1));
pin('shapeAxis invert flips sign', near(gpMod.shapeAxis(1.0, 0.12, 1.6, 1, true), -1.0));

// POV HAT decoding (Chromium 2/7 encoding + out-of-range neutral)
pin('decodeHatAxis neutral 3.2857 → CENTER', gpMod.decodeHatAxis(3.285714).label === 'CENTER');
pin('decodeHatAxis neutral 1.2857 → CENTER', gpMod.decodeHatAxis(1.285714).label === 'CENTER');
pin('decodeHatAxis -1.0 → UP (0, +1)', gpMod.decodeHatAxis(-1.0).y === 1 && gpMod.decodeHatAxis(-1.0).x === 0);
pin('decodeHatAxis -5/7 → UP-RIGHT (+1, +1)', gpMod.decodeHatAxis(-5 / 7).x === 1 && gpMod.decodeHatAxis(-5 / 7).y === 1);
pin('decodeHatAxis -3/7 → RIGHT (+1, 0)', gpMod.decodeHatAxis(-3 / 7).x === 1 && gpMod.decodeHatAxis(-3 / 7).y === 0);
pin('decodeHatAxis +1/7 → DOWN (0, -1)', gpMod.decodeHatAxis(1 / 7).x === 0 && gpMod.decodeHatAxis(1 / 7).y === -1);
pin('decodeHatAxis +5/7 → LEFT (-1, 0)', gpMod.decodeHatAxis(5 / 7).x === -1 && gpMod.decodeHatAxis(5 / 7).y === 0);
pin('decodeHatAxis +1.0 → UP-LEFT (-1, +1)', gpMod.decodeHatAxis(1.0).x === -1 && gpMod.decodeHatAxis(1.0).y === 1);

// Flight vs Space scheme axis sampling
const flightSample = gpMod.sampleGamepad(
  makePxnGamepad({ axes: [1.0, 1.0, -1.0, 0, 0, 1.0, 0, 0, 0, -3 / 7], pressed: [0, 2] }),
  gpMod.copyDefaultJoystick('pxn10'),
);
pin('flight scheme: pull back (+Y) pitches up (+steerY)', near(flightSample.steerY, 1));
pin('flight scheme: stick right (+X) rolls right (-roll in ship.js)', near(flightSample.roll, -1));
pin('flight scheme: twist right (+Rz / A5) yaws right (+steerX)', near(flightSample.steerX, 1));
pin('flight scheme: throttle slider (A2) -1 with invertThrottle → 1.0 full', near(flightSample.throttle, 1));
pin('flight scheme: HAT right → strafeX +1', flightSample.strafeX === 1 && flightSample.strafeY === 0);
pin('flight scheme: button 0 → fire, button 2 → drift', flightSample.buttons.fire === true && flightSample.buttons.drift === true);

const spaceCfg = gpMod.sanitizeJoystick({ scheme: 'space', invertPitch: true, invertRoll: true });
const spaceSample = gpMod.sampleGamepad(
  makePxnGamepad({ axes: [1.0, 1.0, 1.0, 0, 0, 1.0, 0, 0, 0, 3.285714] }),
  spaceCfg,
);
pin('space scheme: stick right (+X) yaws right (+steerX)', near(spaceSample.steerX, 1));
pin('space scheme: twist right (+Rz / A5) + invertRoll rolls +1', near(spaceSample.roll, 1));
pin('space scheme: invertPitch flips +Y to -steerY', near(spaceSample.steerY, -1));
pin('space scheme: throttle slider (A2) +1 with invertThrottle → 0.0 idle', near(spaceSample.throttle, 0));

// Sanitizer safety
const dirty = gpMod.sanitizeJoystick({
  enabled: 'yes',
  scheme: 'arcade',
  deadzone: 99,
  sensitivity: -5,
  curve: 0.1,
  axes: { pitch: 99, throttle: 6, __proto__: { polluted: true } },
  buttons: { fire: 3, dock: -99 },
});
pin('sanitizeJoystick rejects invalid scheme/bool and clamps ranges',
  dirty.enabled === true && dirty.scheme === 'flight' && dirty.deadzone === 0.4
  && dirty.sensitivity === 0.25 && dirty.curve === 1);
pin('sanitizeJoystick preserves valid overrides and drops invalid indices',
  dirty.axes.throttle === 6 && dirty.axes.pitch === 1 && dirty.buttons.fire === 3 && dirty.buttons.dock === 8);
pin('sanitizeJoystick does not pollute prototype', ({}).polluted === undefined);

// =============================================================================
// 2. controls.js joystick integration tests
// =============================================================================
const { initControls, markAgentHelm, clearPhysicalFire } = await import('../src/systems/controls.js');

let settingsOpen = false;
function makeCtx() {
  return {
    input: { throttle: 0.4, fullStop: false, weaponGroup: 1 },
    config: { controls: [] },
    flags: {
      paused: false,
      camera: 'chase',
      firstPerson: false,
      docked: false,
      hailOpen: false,
      chartOpen: false,
      berthOpen: false,
      berthHold: false,
      holdOpen: false,
    },
    settings: {
      bindings: {},
      mouseSensitivity: 1,
      invertX: false,
      invertY: false,
      joystick: gpMod.copyDefaultJoystick('pxn10'),
    },
    targets: { current: null, part: null, reticleScreen: { x: 0, y: 0 } },
    lastEvents: [],
    ship: null,
    agent: { optIn: false },
    autopilot: { engaged: false },
    automine: { engaged: false },
    flee: { engaged: false },
    settingsApi: { isOpen: () => settingsOpen },
    emit() {},
  };
}

const ctx = makeCtx();
window.__ctx = ctx;
mockGamepads = [];
const controls = initControls(ctx);

// Mouse baseline first
dispatchWin('mousemove', { clientX: 900, clientY: 360 });
controls.update(0.016);
pin('mouse steering active when no stick connected', ctx.input.steerX > 0.4 && ctx.targets.reticleScreen.x > 0);

// Connect PXN-2113 Pro and deflect stick — must switch to stick and center reticle
let livePad = makePxnGamepad({ axes: [0.8, 0.6, 0.0, 0, 0, 0.9, 0, 0, 0, -1.0] });
mockGamepads = [livePad];
controls.update(0.016);
pin('stick deflection claims helm and centers reticle to boresight (0, 0)',
  ctx.targets.reticleScreen.x === 0 && ctx.targets.reticleScreen.y === 0
  && ctx.input.steerX > 0 && ctx.input.steerY > 0 && ctx.input.roll < 0);
pin('HAT up drives strafeY = +1', ctx.input.strafeY === 1 && ctx.input.strafeX === 0);
pin('delta-latched throttle does not clobber existing 0.4 setpoint on first sight',
  near(ctx.input.throttle, 0.4) && ctx.input.throttleHeld === false);

// Move throttle slider (A2) up -> updates throttle & sets throttleHeld
livePad.axes[2] = -0.6; // normalized 0.8
controls.update(0.016);
pin('moving throttle slider (A2) updates input.throttle and sets throttleHeld',
  near(ctx.input.throttle, 0.8) && ctx.input.throttleHeld === true && ctx.input.fullStop === false);

// Move throttle slider (A2) to bottom stop (+1.0 -> normalized 0.0) -> fullStop
livePad.axes[2] = 1.0;
controls.update(0.016);
pin('pulling throttle slider (A2) to bottom engages fullStop',
  ctx.input.throttle === 0 && ctx.input.fullStop === true);

// Recovery resets throttle and re-anchors slider even in direct mode
ctx.settings.joystick.throttleMode = 'direct';
livePad.axes[2] = -0.5; // normalized 0.75
ctx.lastEvents = [{ type: 'recovered' }];
controls.update(0.016);
ctx.lastEvents = [];
pin('recovered event holds throttle at 0 on recovery frame', ctx.input.throttle === 0);
ctx.settings.joystick.throttleMode = 'latch';
controls.update(0.016);
pin('latch mode stays at 0 after recovery until physical lever moves', ctx.input.throttle === 0);

// Moving mouse hands helm back to mouse
livePad.axes[0] = 0; livePad.axes[1] = 0; livePad.axes[5] = 0; livePad.axes[9] = 3.285714;
dispatchWin('mousemove', { clientX: 800, clientY: 360 });
controls.update(0.016);
pin('mouse movement restores mouse reticle steering', ctx.targets.reticleScreen.x > 0 && ctx.input.steerX > 0);

// Button edges: trigger fire, afterburner, weapon group cycle, camera
livePad.buttons[0].pressed = true; // fire
livePad.buttons[1].pressed = true; // afterburner
livePad.buttons[6].pressed = true; // weaponNext
livePad.buttons[10].pressed = true; // camera
controls.update(0.016);
pin('stick buttons fire rising edges & held fire on same frame',
  ctx.input.fireHeld === true
  && ctx.input.afterburnerPressed === true
  && ctx.input.weaponGroup === 2
  && ctx.flags.camera === 'third');

// Next tick with same buttons still held -> edges clear, fire stays held
controls.update(0.016);
pin('held stick buttons do not re-trigger one-frame edges while fire stays held',
  ctx.input.fireHeld === true
  && ctx.input.afterburnerPressed === false
  && ctx.input.weaponGroup === 2
  && ctx.flags.camera === 'third');

// Ownership-crossing fire gate: opening Settings drops stick fire, closing without release cannot rearm!
settingsOpen = true;
controls.update(0.016);
pin('opening Settings drops stick fireHeld', ctx.input.fireHeld === false);
settingsOpen = false;
controls.update(0.016);
pin('closing Settings while trigger still held cannot rearm fire', ctx.input.fireHeld === false);
livePad.buttons[0].pressed = false;
controls.update(0.016);
livePad.buttons[0].pressed = true;
controls.update(0.016);
pin('releasing and freshly pulling trigger rearms fire', ctx.input.fireHeld === true);

// Hail open clears prior stick fire hold; fresh pull breaks demand!
ctx.flags.hailOpen = true;
controls.update(0.016);
pin('incoming hail clears prior stick fire hold', ctx.input.fireHeld === false);
livePad.buttons[0].pressed = false;
controls.update(0.016);
livePad.buttons[0].pressed = true;
controls.update(0.016);
pin('fresh stick trigger pull during hail fires to break demand', ctx.input.fireHeld === true);
ctx.flags.hailOpen = false;
livePad.buttons[0].pressed = false;
livePad.buttons[1].pressed = false;
livePad.buttons[6].pressed = false;
livePad.buttons[10].pressed = false;
controls.update(0.016);

// Pause blocks stick edges so pressing during pause cannot queue for resume
ctx.flags.paused = true;
livePad.buttons[1].pressed = true; // afterburner while paused
controls.update(0.016);
pin('paused suppresses stick afterburner edge', ctx.input.afterburnerPressed === false);
ctx.flags.paused = false;
controls.update(0.016);
pin('resuming with button still held does not fire queued edge', ctx.input.afterburnerPressed === false);
livePad.buttons[1].pressed = false;
controls.update(0.016);

// Agent ownership (Issue #163): stick flight/fire ignored while agent owns helm; camera stays live!
ctx.agent.optIn = true;
ctx.autopilot.engaged = true;
markAgentHelm(ctx);
livePad.axes[0] = 1.0;
livePad.axes[1] = 1.0;
livePad.buttons[0].pressed = true;
livePad.buttons[10].pressed = true; // camera
controls.update(0.016);
pin('agent helm suppresses stick steer/roll/fire while keeping camera live',
  ctx.input.steerX === 0 && ctx.input.steerY === 0 && ctx.input.roll === 0
  && ctx.input.fireHeld === false && ctx.flags.camera === 'first');
ctx.autopilot.engaged = false;
ctx.agent.optIn = false;
livePad.buttons[0].pressed = false;
livePad.buttons[10].pressed = false;
controls.update(0.016);

// Gamepad disconnect clears holds safely
livePad.buttons[0].pressed = true;
controls.update(0.016);
pin('pre-disconnect fire active', ctx.input.fireHeld === true);
mockGamepads = [];
dispatchWin('gamepaddisconnected', { gamepad: livePad });
pin('gamepaddisconnected clears fireHeld synchronously', ctx.input.fireHeld === false);
controls.update(0.016);
pin('post-disconnect axes are neutral', ctx.input.steerX === 0 && ctx.input.steerY === 0 && ctx.input.fireHeld === false);

// =============================================================================
// 3. settings.js JOYSTICK section persistence + live monitor + bind capture
// =============================================================================
const { initSettings } = await import('../src/systems/settings.js');

const sCtx = makeCtx();
const padForSettings = makePxnGamepad();
mockGamepads = [padForSettings];
initSettings(sCtx);
sCtx.settingsApi.setOpen(true);

const findByAttr = (rootNode, attr, val) => {
  const stack = [rootNode];
  while (stack.length) {
    const n = stack.pop();
    if (n && n.getAttribute && n.getAttribute(attr) === val) return n;
    if (n && n.children) {
      for (const c of n.children) stack.push(c);
    }
  }
  return null;
};

const devRow = findByAttr(bodyNode, 'data-rw-joy-device', '1');
pin('settings live device row shows PXN-2113 Pro',
  !!devRow && devRow.textContent.includes('PXN-2113 Pro') && devRow.textContent.includes('10 axes'));

// Axis move-to-bind: click Throttle (Axis 2), move Axis 6 -> binds 6, leaves Twist at 5
const throttleRow = findByAttr(bodyNode, 'data-rw-joy-row', 'axis:throttle');
const throttleBtn = throttleRow?.children?.[1];
throttleBtn?.click();
pin('settingsApi.isListening() true during joystick axis capture', sCtx.settingsApi.isListening() === true);
padForSettings.axes[6] = -0.9;
sCtx.settingsApi.pollJoystickNow();
pin('moving Axis 6 assigns Throttle to Axis 6 and ends listening',
  sCtx.settings.joystick.axes.throttle === 6 && sCtx.settingsApi.isListening() === false);

// Button press-to-bind with auto-swap: click Afterburner (Btn 2 / idx 1), press Btn 1 (idx 0) -> swaps with Fire!
const abRow = findByAttr(bodyNode, 'data-rw-joy-row', 'button:afterburner');
const abBtn = abRow?.children?.[1];
abBtn?.click();
padForSettings.buttons[0].pressed = true;
sCtx.settingsApi.pollJoystickNow();
pin('pressing Btn 1 on Afterburner swaps cleanly with Fire',
  sCtx.settings.joystick.buttons.afterburner === 0 && sCtx.settings.joystick.buttons.fire === 1);

// Backspace clears a joystick binding to -1 (None)
const dockRow = findByAttr(bodyNode, 'data-rw-joy-row', 'button:dock');
dockRow?.children?.[1]?.click();
dispatchWin('keydown', { code: 'Backspace', repeat: false });
pin('Backspace while listening clears joystick binding to -1',
  sCtx.settings.joystick.buttons.dock === -1 && sCtx.settingsApi.isListening() === false);

// Escape cancels joystick capture without closing Settings
dockRow?.children?.[1]?.click();
dispatchWin('keydown', { code: 'Escape', repeat: false });
pin('Escape cancels joystick capture while keeping Settings open',
  sCtx.settingsApi.isListening() === false && sCtx.settingsApi.isOpen() === true);

// Reload persistence check: a fresh initSettings reads our persisted joystick config!
sCtx.settingsApi.setOpen(false);
const sCtx2 = makeCtx();
initSettings(sCtx2);
pin('joystick settings persist cleanly across reload in rimward-settings-v1',
  sCtx2.settings.joystick.axes.throttle === 6
  && sCtx2.settings.joystick.buttons.afterburner === 0
  && sCtx2.settings.joystick.buttons.fire === 1
  && sCtx2.settings.joystick.buttons.dock === -1);

// =============================================================================
// 4. Haptics (3-tier enemy-fire vibration: PXN WebHID 7-byte + Gamepad API)
// =============================================================================
const hapMod = await import('../src/systems/haptics.js');
hapMod._resetHapticsForTest();

// Exact 7-byte PXN-2113 Pro (EZFRD64.dll) report encoding
const playHalf = hapMod.buildPxnRumbleReport(0.5);
const stopRep = hapMod.buildPxnStopReport();
pin('PXN WebHID play report is exact 7-byte [0x05, 0x01, byte, byte, 0, 0, 0]',
  playHalf.length === 7 && playHalf[0] === 0x05 && playHalf[1] === 0x01
  && playHalf[2] === 128 && playHalf[3] === 128 && playHalf[4] === 0 && playHalf[5] === 0 && playHalf[6] === 0);
pin('PXN WebHID stop report is exact 7-byte [0x05, 0x01, 0, 0, 0, 0, 0]',
  stopRep.length === 7 && stopRep[0] === 0x05 && stopRep[1] === 0x01
  && stopRep[2] === 0 && stopRep[3] === 0 && stopRep[4] === 0 && stopRep[5] === 0 && stopRep[6] === 0);

// 3-tier enemy-fire classification
const defaultJoyCfg = gpMod.copyDefaultJoystick('pxn10');
const shieldHit = hapMod.classifyEnemyHitRumble(
  { type: 'playerHit', damage: 10, family: 'energy', shielded: true },
  { hull: 100, hullMax: 100 },
  defaultJoyCfg,
);
const hullHit = hapMod.classifyEnemyHitRumble(
  { type: 'playerHit', damage: 15, family: 'kinetic', shielded: false },
  { hull: 75, hullMax: 100 },
  defaultJoyCfg,
);
const critHit = hapMod.classifyEnemyHitRumble(
  { type: 'playerHit', damage: 15, family: 'kinetic', shielded: false },
  { hull: 45, hullMax: 100 },
  defaultJoyCfg,
);
const bumpHit = hapMod.classifyEnemyHitRumble(
  { type: 'playerHit', damage: 15, family: 'impact', shielded: false },
  { hull: 30, hullMax: 100 },
  defaultJoyCfg,
);
pin('enemy-fire haptics escalate: shield (light) < hull (heavier) < <50% hull (very heavy)',
  shieldHit?.tier === 'shield' && hullHit?.tier === 'hull' && critHit?.tier === 'critical'
  && shieldHit.strength < hullHit.strength && hullHit.strength < critHit.strength
  && shieldHit.durationMs < hullHit.durationMs && hullHit.durationMs < critHit.durationMs);
pin('non-weapon impact collisions are ignored for enemy-fire vibration', bumpHit === null);
pin('vibration:false disables enemy-fire rumble',
  hapMod.classifyEnemyHitRumble(
    { type: 'playerHit', damage: 20, family: 'energy', shielded: false },
    { hull: 20, hullMax: 100 },
    { ...defaultJoyCfg, vibration: false },
  ) === null);
pin('strongestEnemyHitRumble picks heaviest hit in a multi-hit frame',
  hapMod.strongestEnemyHitRumble([
    { type: 'playerHit', damage: 8, family: 'energy', shielded: true },
    { type: 'playerHit', damage: 14, family: 'kinetic', shielded: false },
  ], { hull: 40, hullMax: 100 }, defaultJoyCfg)?.tier === 'critical');

// Live controls.js + mock WebHID PXN-2113 Pro integration
const sentReports = [];
const mockHidDev = {
  vendorId: 0x11ff,
  productId: 0x0837,
  productName: 'PXN-2113 Pro',
  opened: false,
  async open() { this.opened = true; },
  async sendReport(reportId, data) { sentReports.push({ reportId, bytes: Array.from(data) }); },
};
const mockNavWithHid = {
  getGamepads() { return mockGamepads; },
  hid: {
    async getDevices() { return [mockHidDev]; },
    async requestDevice() { return [mockHidDev]; },
    addEventListener() {},
  },
};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: mockNavWithHid });

await hapMod.syncPairedPxnHid();
pin('syncPairedPxnHid opens already-paired PXN-2113 Pro without popup', mockHidDev.opened === true);
pin('getHapticsStatus reports USB haptics ready for PXN-2113 Pro',
  hapMod.getHapticsStatus(null).ready === true && hapMod.getHapticsStatus(null).transport === 'webhid');

const hCtx = makeCtx();
hCtx.player = { hull: 100, hullMax: 100, destroyed: false };
const hControls = initControls(hCtx);
mockGamepads = [makePxnGamepad()];

const flush = () => new Promise((r) => setTimeout(r, 0));

// Shield hit -> firm light buzz (byte ~122)
hCtx.lastEvents = [{ type: 'playerHit', damage: 10, family: 'energy', shielded: true }];
hControls.update(0.016);
hCtx.lastEvents = [];
await flush();
const rShield = sentReports[sentReports.length - 1];
pin('controls.js triggers light PXN WebHID buzz on shield hit',
  rShield && rShield.reportId === 0 && rShield.bytes[0] === 0x05 && rShield.bytes[1] === 0x01
  && rShield.bytes[2] >= 105 && rShield.bytes[2] <= 145);

// Hull hit (>=50%) overrides weaker active shield pulse -> heavier punch (byte ~166)
hCtx.player.hull = 70;
hCtx.lastEvents = [{ type: 'playerHit', damage: 20, family: 'kinetic', shielded: false }];
hControls.update(0.016);
hCtx.lastEvents = [];
await flush();
const rHull = sentReports[sentReports.length - 1];
pin('controls.js triggers heavier PXN WebHID punch on bare hull hit (>=50%)',
  rHull && rHull.bytes[2] > rShield.bytes[2] && rHull.bytes[2] < 220);

// Critical hull hit (<50%) -> max shudder (byte 255)
hCtx.player.hull = 40;
hCtx.lastEvents = [{ type: 'playerHit', damage: 20, family: 'kinetic', shielded: false }];
hControls.update(0.016);
hCtx.lastEvents = [];
await flush();
const rCrit = sentReports[sentReports.length - 1];
pin('controls.js triggers full-power PXN WebHID rumble below 50% hull',
  rCrit && rCrit.bytes[2] === 255 && rCrit.bytes[3] === 255);

// Weaker shield hit arriving immediately while critical pulse active must NOT downgrade it
const countBeforeWeak = sentReports.length;
hCtx.lastEvents = [{ type: 'playerHit', damage: 5, family: 'energy', shielded: true }];
hControls.update(0.016);
hCtx.lastEvents = [];
await flush();
pin('weaker shield hit does not downgrade an active heavier hull pulse', sentReports.length === countBeforeWeak);

// Window blur immediately sends stop report [0x05, 0x01, 0, 0, 0, 0, 0]
dispatchWin('blur');
await flush();
const rStop = sentReports[sentReports.length - 1];
pin('window blur immediately stops PXN WebHID vibration motor',
  rStop && rStop.bytes[0] === 0x05 && rStop.bytes[1] === 0x01 && rStop.bytes[2] === 0 && rStop.bytes[3] === 0);

// Regression: paused/docked frames must NOT kill Settings preview pulses or spam idle USB stops
const countBeforeIdlePause = sentReports.length;
hCtx.flags.paused = true;
clearPhysicalFire(hCtx);
clearPhysicalFire(hCtx);
hCtx.flags.paused = false;
hCtx.flags.docked = true;
hControls.update(0.016);
hControls.update(0.016);
await flush();
pin('idle paused/docked frames do not spam USB stop reports', sentReports.length === countBeforeIdlePause);

// Preview pulse triggered while paused/docked must survive subsequent animation frames
hapMod.triggerRumble(hapMod.buildPreviewRumble('critical', defaultJoyCfg), mockGamepads[0]);
await flush();
const countAfterPreviewStart = sentReports.length;
hCtx.flags.paused = true;
clearPhysicalFire(hCtx);
hCtx.flags.paused = false;
hCtx.flags.docked = true;
hControls.update(0.016);
await flush();
pin('Settings preview rumble survives paused clearPhysicalFire and docked frames',
  sentReports.length === countAfterPreviewStart && sentReports[sentReports.length - 1].bytes[2] === 255);
hapMod.stopRumble(mockGamepads[0]);
await flush();
hCtx.flags.docked = false;

// Active gameplay rumble IS immediately stopped once upon docking/pausing
hCtx.player.hull = 35;
hCtx.lastEvents = [{ type: 'playerHit', damage: 20, family: 'kinetic', shielded: false }];
hControls.update(0.016);
hCtx.lastEvents = [];
await flush();
const countAfterCombatHit = sentReports.length;
hCtx.flags.docked = true;
hControls.update(0.016);
hControls.update(0.016);
await flush();
pin('docking immediately stops active gameplay rumble once without spamming',
  sentReports.length === countAfterCombatHit + 1
  && sentReports[sentReports.length - 1].bytes[2] === 0
  && sentReports[sentReports.length - 1].bytes[3] === 0);
hCtx.flags.docked = false;

// Multi-interface PXN-2113 Pro selects MI_00 joystick over MI_01 mouse/keyboard
pin('isPxnHidDevice skips MI_01 keyboard/mouse collections and accepts MI_00 joystick',
  hapMod.isPxnHidDevice({
    vendorId: 0x11ff,
    productId: 0x0837,
    collections: [{ usagePage: 0x0001, usage: 0x0006, outputReports: [{ reportId: 0 }] }],
  }) === false
  && hapMod.isPxnHidDevice({
    vendorId: 0x11ff,
    productId: 0x0837,
    collections: [{ usagePage: 0x0001, usage: 0x0004, outputReports: [{ reportId: 0 }] }],
  }) === true);

// Auto-connect: syncPairedPxnHid prefers output-report interface and falls through if one fails open()
hapMod._resetHapticsForTest();
let failFirstOpened = 0;
const badOutDev = {
  vendorId: 0x11ff,
  productId: 0x0837,
  productName: 'PXN-2113 Pro (busy)',
  opened: false,
  collections: [{ usagePage: 0x0001, usage: 0x0004, outputReports: [{ reportId: 0 }] }],
  async open() { failFirstOpened++; throw new Error('busy'); },
};
const goodOutDev = {
  vendorId: 0x11ff,
  productId: 0x0837,
  productName: 'PXN-2113 Pro (live)',
  opened: false,
  collections: [{ usagePage: 0x0001, usage: 0x0004, outputReports: [{ reportId: 0 }] }],
  async open() { this.opened = true; },
  async sendReport(reportId, data) { sentReports.push({ reportId, bytes: Array.from(data) }); },
};
const noOutDev = {
  vendorId: 0x11ff,
  productId: 0x0837,
  productName: 'PXN-2113 Pro (no-out)',
  opened: false,
  collections: [{ usagePage: 0x0001, usage: 0x0004, outputReports: [] }],
  async open() { this.opened = true; },
};
let reqDeviceCalls = 0;
const multiHidNav = {
  getGamepads() { return mockGamepads; },
  hid: {
    async getDevices() { return [noOutDev, badOutDev, goodOutDev]; },
    async requestDevice() { reqDeviceCalls++; return []; },
    addEventListener() {},
  },
};
const chosenDev = await hapMod.syncPairedPxnHid(multiHidNav);
pin('syncPairedPxnHid prioritizes output-report interface and falls through on open error',
  chosenDev === goodOutDev && goodOutDev.opened === true && noOutDev.opened === false
  && failFirstOpened === 1 && reqDeviceCalls === 0);

// Auto-connect: gamepadconnected event opens already-paired PXN WebHID device with zero popup
hapMod._resetHapticsForTest();
let gpConnReqCalls = 0;
const autoDev = {
  vendorId: 0x11ff,
  productId: 0x0837,
  productName: 'PXN-2113 Pro',
  opened: false,
  collections: [{ usagePage: 0x0001, usage: 0x0004, outputReports: [{ reportId: 0 }] }],
  async open() { this.opened = true; },
  async sendReport(reportId, data) { sentReports.push({ reportId, bytes: Array.from(data) }); },
};
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    getGamepads() { return mockGamepads; },
    hid: {
      async getDevices() { return [autoDev]; },
      async requestDevice() { gpConnReqCalls++; return [autoDev]; },
      addEventListener() {},
    },
  },
});
dispatchWin('gamepadconnected');
await flush();
pin('gamepadconnected auto-connects paired PXN WebHID device without requestDevice popup',
  autoDev.opened === true && gpConnReqCalls === 0 && hapMod.getHapticsStatus(null).ready === true);

// Auto-connect: triggerRumbleOrReconnect lazily opens paired PXN device on hit and sends pulse
hapMod._resetHapticsForTest();
autoDev.opened = false;
const beforeLazyCount = sentReports.length;
hapMod.triggerRumbleOrReconnect(hapMod.buildPreviewRumble('hull', defaultJoyCfg), mockGamepads[0]);
await flush();
pin('triggerRumbleOrReconnect lazily opens paired PXN HID and dispatches rumble report',
  autoDev.opened === true && sentReports.length === beforeLazyCount + 1
  && sentReports[sentReports.length - 1].bytes[0] === 0x05
  && sentReports[sentReports.length - 1].bytes[2] > 100);
hapMod.stopRumble(mockGamepads[0]);
await flush();
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: mockNavWithHid });

// Standard W3C vibrationActuator fallback works when WebHID is not attached
hapMod._resetHapticsForTest();
const actuatorCalls = [];
const xPad = {
  id: 'Xbox Controller',
  connected: true,
  mapping: 'standard',
  axes: [0, 0, 0, 0],
  buttons: [],
  vibrationActuator: {
    playEffect(type, opts) { actuatorCalls.push({ type, opts }); return Promise.resolve('complete'); },
    reset() { actuatorCalls.push({ reset: true }); return Promise.resolve('complete'); },
  },
};
const okAct = hapMod.triggerRumble(hapMod.buildPreviewRumble('hull', defaultJoyCfg), xPad);
pin('standard W3C vibrationActuator receives dual-rumble pulse',
  okAct === true && actuatorCalls.length === 1 && actuatorCalls[0].type === 'dual-rumble' && actuatorCalls[0].opts.strongMagnitude > 0.5);
hapMod.stopRumble(xPad);

// Vibration settings sanitizer & Settings UI row check
const sanVib = gpMod.sanitizeJoystick({ vibration: false, vibrationIntensity: 0.65 });
pin('sanitizeJoystick preserves vibration toggle and clamps intensity',
  sanVib.vibration === false && sanVib.vibrationIntensity === 0.65);
const hapticsUiRow = findByAttr(bodyNode, 'data-rw-joy-haptics', '1');
pin('Settings UI renders JOYSTICK vibration status bar', !!hapticsUiRow);

console.log(`JOYSTICK: ${checks - fails}/${checks} passed`);
if (fails) process.exitCode = 1;
