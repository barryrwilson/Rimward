/**
 * Issue #467 — Laptop trackpad & keyboard flight integration test.
 *
 * Covers:
 *  - src/systems/flight-input.js: radial deadzone, exponential response curve,
 *    relative glide shaping, scroll-throttle normalization, control presets.
 *  - src/systems/bindings.js & key-code.js: Arrow pitch/yaw, Backquote center
 *    reticle, Slash alt fire (collision-free, KeyZ untouched), dynamic helpLines.
 *  - src/systems/controls.js: virtualStick deadzone/curve, relative trackpad
 *    glide + decay, holdToSteer RMB drag, reticle recenter, keyboard pitch/yaw
 *    with helmSource='keyboard' handoff & overlay/focus yielding, fireAlt
 *    ownership gates, wheel throttle gates, Agent #163 isolation, and
 *    interactive HUD mousedown click-fire / nose-yank suppression.
 *  - src/systems/settings.js: Standard vs Laptop/Trackpad presets, steering
 *    mode buttons, deadzone/curve sliders, scrollThrottle toggle, persistence
 *    in rimward-settings-v1, corrupt-storage rejection, and collapsible
 *    JOYSTICK section (collapsed when disconnected, auto-expanded on connect).
 *
 * Run: npm run test:laptop-flight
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

// --- Minimal browser stubs ---------------------------------------------------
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
    const key = (capture === true ? 'cap:' : '') + type;
    (winListeners[key] ??= []).push(fn);
  },
  removeEventListener(type, fn, capture) {
    const key = (capture === true ? 'cap:' : '') + type;
    const arr = winListeners[key];
    if (!arr) return;
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  },
};

function makeNode(tag, className = '') {
  const attrs = Object.create(null);
  const listeners = Object.create(null);
  const node = {
    tagName: String(tag || 'DIV').toUpperCase(),
    nodeType: 1,
    children: [],
    parentElement: null,
    style: { setProperty() {} },
    className,
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    tabIndex: 0,
    isConnected: true,
    classList: {
      set: new Set(className ? className.split(/\s+/).filter(Boolean) : []),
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
      let stopped = false;
      const e = {
        preventDefault() {},
        stopPropagation() { stopped = true; },
        stopImmediatePropagation() { stopped = true; },
        target: this,
        ...ev,
      };
      for (const fn of listeners[type] || []) fn(e);
      return { e, stopped };
    },
    click() { this.dispatch('click'); },
    focus() { globalThis.document.activeElement = this; },
    blur() { if (globalThis.document.activeElement === this) globalThis.document.activeElement = null; },
    closest(sel) {
      const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      let cur = this;
      while (cur) {
        for (const p of parts) {
          if (p.startsWith('.')) {
            const cls = p.slice(1);
            if (cur.classList?.contains(cls) || String(cur.className || '').split(/\s+/).includes(cls)) return cur;
          } else if (p.startsWith('[')) {
            const m = p.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
            if (m && cur.getAttribute && (m[2] == null ? cur.getAttribute(m[1]) != null : cur.getAttribute(m[1]) === m[2])) return cur;
          } else if (cur.tagName && cur.tagName.toLowerCase() === p.toLowerCase()) {
            return cur;
          }
        }
        cur = cur.parentElement;
      }
      return null;
    },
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
  let prevented = false;
  const e = {
    preventDefault() { prevented = true; },
    stopPropagation() { stopped = true; },
    stopImmediatePropagation() { stopped = true; },
    ...ev,
  };
  for (const fn of winListeners['cap:' + type] || []) {
    if (stopped) return { e, prevented, stopped };
    fn(e);
  }
  for (const fn of winListeners[type] || []) {
    if (stopped) return { e, prevented, stopped };
    fn(e);
  }
  return { e, prevented, stopped };
}

// =============================================================================
// 1. Pure flight-input.js tests
// =============================================================================
const fi = await import('../src/systems/flight-input.js');

const R = 252; // 0.35 * 720
const dz0 = fi.shapeVirtualStick(10, 5, R, 0.07, 1.5, 1);
pin('shapeVirtualStick zeroes inside 7% radial deadzone while keeping reticle offset',
  dz0.sx === 0 && dz0.sy === 0 && dz0.rx === 10 && dz0.ry === 5);

const edge = fi.shapeVirtualStick(20, 0, R, 0.07, 1.5, 1);
pin('shapeVirtualStick transitions smoothly past deadzone without step jump',
  edge.sx > 0 && edge.sx < 0.05 && edge.sy === 0);

const midCurved = fi.shapeVirtualStick(126, 0, R, 0.07, 1.5, 1);
const midLinear = fi.shapeVirtualStick(126, 0, R, 0.07, 1.0, 1);
pin('shapeVirtualStick curve 1.5 softens mid-deflection vs linear 1.0',
  midCurved.sx > 0 && midCurved.sx < midLinear.sx);

const rim = fi.shapeVirtualStick(400, 0, R, 0.07, 1.5, 1);
pin('shapeVirtualStick reaches full 1.0 turn authority at outer rim and clamps rx',
  near(rim.sx, 1.0) && near(rim.rx, R));

const inv = fi.shapeVirtualStick(252, -252, R, 0, 1, 1, true, true);
pin('shapeVirtualStick invertX/invertY flip steering signs cleanly',
  inv.sx < -0.5 && inv.sy < -0.5);

const legLin = fi.shapeVirtualStick(126, 0, R, 0, 1.0, 1);
pin('shapeVirtualStick deadzone=0 curve=1 matches linear 0.5', near(legLin.sx, 0.5));

const relTiny = fi.shapeRelativeSteer(0.005, 0, 0.07, 1.5);
const relBig = fi.shapeRelativeSteer(0.6, -0.3, 0.07, 1.5);
pin('shapeRelativeSteer suppresses tiny micro-tremor and shapes glide smoothly',
  relTiny.sx === 0 && relTiny.sy === 0 && relBig.sx > 0.3 && relBig.sy < -0.1);

pin('computeWheelThrottleStep scroll-up increases, scroll-down decreases, huge clamped',
  fi.computeWheelThrottleStep(-100, 0) > 0
  && fi.computeWheelThrottleStep(100, 0) < 0
  && near(fi.computeWheelThrottleStep(-5000, 0), 0.15)
  && near(fi.computeWheelThrottleStep(5000, 0), -0.15)
  && fi.computeWheelThrottleStep(0, 0) === 0);

pin('matchingControlPreset identifies standard, laptop, and custom profiles',
  fi.matchingControlPreset(fi.CONTROL_PRESETS.standard.values) === 'standard'
  && fi.matchingControlPreset(fi.CONTROL_PRESETS.laptop.values) === 'laptop'
  && fi.matchingControlPreset({ ...fi.CONTROL_PRESETS.standard.values, mouseCurve: 2.2 }) === '');

// =============================================================================
// 2. Bindings & key-code.js tests
// =============================================================================
const bm = await import('../src/systems/bindings.js');
const kc = await import('../src/systems/key-code.js');

const expectedNew = {
  pitchUp: 'ArrowUp',
  pitchDown: 'ArrowDown',
  yawLeft: 'ArrowLeft',
  yawRight: 'ArrowRight',
  centerReticle: 'Backquote',
  fireAlt: 'Slash',
};
const sanDef = bm.sanitizeBindings(bm.DEFAULT_BINDINGS);
pin('new flight bindings registered cleanly with zero collisions',
  Object.entries(expectedNew).every(([id, code]) => bm.DEFAULT_BINDINGS[id] === code && sanDef[id] === code));

pin('KeyZ is bound exclusively to travelDrive in DEFAULT_BINDINGS (zero collision with flight/combat keys)',
  bm.DEFAULT_BINDINGS.travelDrive === 'KeyZ'
  && Object.entries(bm.DEFAULT_BINDINGS).filter(([, code]) => code === 'KeyZ').length === 1);

pin('decodeKeyCode handles ArrowLeft, ArrowRight, Slash, Backquote fallbacks',
  kc.decodeKeyCode({ code: '', key: 'ArrowLeft' }) === 'ArrowLeft'
  && kc.decodeKeyCode({ code: '', key: 'ArrowRight' }) === 'ArrowRight'
  && kc.decodeKeyCode({ code: '', key: '/' }) === 'Slash'
  && kc.decodeKeyCode({ code: '', key: '`' }) === 'Backquote');

const linesStd = bm.helpLines({ settings: { bindings: bm.DEFAULT_BINDINGS, steeringMode: 'virtualStick', scrollThrottle: true } });
const linesRel = bm.helpLines({ settings: { bindings: bm.DEFAULT_BINDINGS, steeringMode: 'relative', scrollThrottle: false } });
const linesRmb = bm.helpLines({ settings: { bindings: bm.DEFAULT_BINDINGS, steeringMode: 'holdToSteer', scrollThrottle: true } });
pin('helpLines adapts to steeringMode, scrollThrottle, and lists new flight keys',
  linesStd[0] === 'Mouse — steer toward reticle'
  && linesStd.some((l) => l.includes('Scroll'))
  && linesStd.some((l) => l.includes('Up — pitch up'))
  && linesStd.some((l) => l.includes('/ (hold) — fire (keyboard alt)'))
  && linesStd.some((l) => l.includes('` — center reticle'))
  && linesRel[0].includes('glide to steer')
  && !linesRel.some((l) => l.includes('Scroll'))
  && linesRmb[0].includes('RMB'));

// =============================================================================
// 3. controls.js integration tests
// =============================================================================
const {
  initControls,
  rebuildTrackedFromBindings,
  markAgentHelm,
  neutralizeReticle,
} = await import('../src/systems/controls.js');

let settingsOpen = false;
function makeCtx(overrides = {}) {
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
      bindings: Object.assign({}, bm.DEFAULT_BINDINGS),
      mouseSensitivity: 1,
      mouseDeadzone: 0.07,
      mouseCurve: 1.5,
      steeringMode: 'virtualStick',
      scrollThrottle: true,
      invertX: false,
      invertY: false,
      ...overrides,
    },
    gate: { selecting: false },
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
const controls = initControls(ctx);

// 3a. Virtual stick deadzone + curve + Backquote recenter
dispatchWin('mousemove', { clientX: 650, clientY: 365 }); // ~11 px off center (within 7% of 252 = 17.6 px)
controls.update(0.016);
pin('virtualStick holds dead straight inside center deadzone',
  ctx.input.steerX === 0 && ctx.input.steerY === 0);

dispatchWin('mousemove', { clientX: 766, clientY: 360 }); // 126 px right = 50% radius
controls.update(0.016);
const curvedMid = ctx.input.steerX;
pin('virtualStick applies non-linear response curve past deadzone',
  curvedMid > 0.2 && curvedMid < 0.45 && near(ctx.targets.reticleScreen.x, 126));

// Backquote centers reticle immediately and ignores 2 px desk jitter
dispatchWin('keydown', { code: 'Backquote', repeat: false });
dispatchWin('keyup', { code: 'Backquote' });
controls.update(0.016);
pin('Backquote snaps reticle to center and zeroes steering',
  ctx.input.steerX === 0 && ctx.input.steerY === 0
  && ctx.targets.reticleScreen.x === 0 && ctx.targets.reticleScreen.y === 0);

dispatchWin('mousemove', { clientX: 768, clientY: 360 }); // 2 px jitter (< 4 px handoff)
controls.update(0.016);
pin('sub-4px pointer jitter after recenter does not re-engage off-center steering',
  ctx.input.steerX === 0 && ctx.targets.reticleScreen.x === 0);

dispatchWin('mousemove', { clientX: 800, clientY: 360 }); // intentional move
controls.update(0.016);
pin('intentional pointer motion resumes virtualStick steering after recenter',
  ctx.input.steerX > 0.3 && ctx.targets.reticleScreen.x > 100);

// 3b. Keyboard pitch/yaw + helmSource='keyboard' handoff
dispatchWin('keydown', { code: 'ArrowUp', repeat: false });
dispatchWin('keydown', { code: 'ArrowRight', repeat: false });
controls.update(0.016);
const firstTickPitch = ctx.input.steerY;
const firstTickYaw = ctx.input.steerX;
pin('ArrowUp + ArrowRight claim keyboard helm, center reticle, and steer immediately',
  firstTickPitch > 0.25 && firstTickYaw > 0.25
  && ctx.targets.reticleScreen.x === 0 && ctx.targets.reticleScreen.y === 0);

for (let i = 0; i < 12; i++) controls.update(0.016);
pin('holding Arrow keys smoothly ramps up to full 1.0 pitch/yaw authority',
  near(ctx.input.steerY, 1.0) && near(ctx.input.steerX, 1.0));

dispatchWin('keyup', { code: 'ArrowUp' });
dispatchWin('keyup', { code: 'ArrowRight' });
controls.update(0.016);
pin('releasing Arrow keys flies dead straight even though cursor was previously off-center',
  ctx.input.steerX === 0 && ctx.input.steerY === 0
  && ctx.targets.reticleScreen.x === 0 && ctx.targets.reticleScreen.y === 0);

// Small 2px trackpad brush must not break keyboard straight flight
dispatchWin('mousemove', { clientX: 802, clientY: 360 });
controls.update(0.016);
pin('2px trackpad noise does not hijack keyboard helm', ctx.input.steerX === 0);

// Arrow keys yield to docked, overlays, gate.selecting, and focused select/input
ctx.flags.docked = true;
const dockArrow = dispatchWin('keydown', { code: 'ArrowUp', repeat: false });
controls.update(0.016);
pin('ArrowUp yields when docked (no steer, no preventDefault)',
  ctx.input.steerY === 0 && dockArrow.prevented === false);
dispatchWin('keyup', { code: 'ArrowUp' });
ctx.flags.docked = false;

const selEl = makeNode('SELECT', 'rw-automine-ore');
document.activeElement = selEl;
const selArrow = dispatchWin('keydown', { code: 'ArrowDown', repeat: false, target: selEl });
controls.update(0.016);
pin('ArrowDown yields when a <select> is focused',
  ctx.input.steerY === 0 && selArrow.prevented === false);
dispatchWin('keyup', { code: 'ArrowDown' });
document.activeElement = null;

ctx.gate.selecting = true;
const gateArrow = dispatchWin('keydown', { code: 'ArrowUp', repeat: false });
controls.update(0.016);
pin('ArrowUp yields during slipstream gate selection',
  ctx.input.steerY === 0 && gateArrow.prevented === false);
dispatchWin('keyup', { code: 'ArrowUp' });
ctx.gate.selecting = false;

// 3c. Secondary keyboard fire (Slash) + ownership gates
dispatchWin('keydown', { code: 'Slash', repeat: false });
controls.update(0.016);
pin('Slash (fireAlt) fires cleanly in open flight without requiring mouse click',
  ctx.input.fireHeld === true);

ctx.flags.docked = true;
controls.update(0.016);
pin('docking clears Slash fireAlt hold', ctx.input.fireHeld === false);
ctx.flags.docked = false;
controls.update(0.016);
pin('undocking while Slash still held cannot rearm fireAlt', ctx.input.fireHeld === false);
dispatchWin('keyup', { code: 'Slash' });
dispatchWin('keydown', { code: 'Slash', repeat: false });
controls.update(0.016);
pin('fresh Slash press rearms fireAlt cleanly', ctx.input.fireHeld === true);
dispatchWin('blur');
pin('window blur clears Slash fireAlt synchronously', ctx.input.fireHeld === false);
dispatchWin('keyup', { code: 'Slash' });

// 3d. Trackpad Glide ('relative') steering mode
ctx.settings.steeringMode = 'relative';
dispatchWin('mousemove', { clientX: 500, clientY: 360 }); // seed position (zero jump)
controls.update(0.016);
pin('relative mode first cursor sample does not spike steering', ctx.input.steerX === 0 && ctx.input.steerY === 0);

dispatchWin('mousemove', { clientX: 580, clientY: 330 }); // swipe right + up
controls.update(0.016);
pin('relative mode turns in direction of finger swipe', ctx.input.steerX > 0.25 && ctx.input.steerY > 0.08);

for (let i = 0; i < 45; i++) controls.update(0.016); // ~0.72 s of lifted finger
pin('relative mode decays back to exact zero when finger stops moving',
  ctx.input.steerX === 0 && ctx.input.steerY === 0
  && ctx.targets.reticleScreen.x === 0 && ctx.targets.reticleScreen.y === 0);

// 3e. Hold-to-Steer (RMB drag) steering mode
ctx.settings.steeringMode = 'holdToSteer';
dispatchWin('mousemove', { clientX: 1100, clientY: 100 });
controls.update(0.016);
pin('holdToSteer ignores cursor movement while RMB is not held',
  ctx.input.steerX === 0 && ctx.input.steerY === 0
  && ctx.targets.reticleScreen.x === 0 && ctx.targets.reticleScreen.y === 0);

dispatchWin('mousedown', { button: 2, clientX: 600, clientY: 360 });
dispatchWin('mousemove', { clientX: 800, clientY: 260 });
controls.update(0.016);
pin('holdToSteer steers smoothly from RMB press anchor',
  ctx.input.steerX > 0.3 && ctx.input.steerY > 0.15);

const cm = dispatchWin('contextmenu', { target: makeNode('CANVAS') });
pin('holdToSteer suppresses contextmenu in open flight', cm.prevented === true);

dispatchWin('mouseup', { button: 2 });
controls.update(0.016);
pin('releasing RMB immediately zeroes steering and centers reticle',
  ctx.input.steerX === 0 && ctx.input.steerY === 0
  && ctx.targets.reticleScreen.x === 0 && ctx.targets.reticleScreen.y === 0);

// 3f. Scroll-wheel / two-finger throttle
ctx.settings.steeringMode = 'virtualStick';
ctx.settings.scrollThrottle = true;
ctx.input.throttle = 0.2;
ctx.input.fullStop = true;
const whUp = dispatchWin('wheel', { deltaY: -100, deltaMode: 0, ctrlKey: false, target: makeNode('CANVAS') });
controls.update(0.016);
pin('wheel scroll up increases throttle, clears fullStop, pulses throttleHeld',
  ctx.input.throttle > 0.25 && ctx.input.fullStop === false && ctx.input.throttleHeld === true && whUp.prevented === true);

ctx.input.throttle = 0.04;
dispatchWin('wheel', { deltaY: 100, deltaMode: 0, ctrlKey: false, target: makeNode('CANVAS') });
controls.update(0.016);
pin('wheel scroll down to 0 engages fullStop',
  ctx.input.throttle === 0 && ctx.input.fullStop === true);

// Scroll gates: disabled setting, ctrlKey pinch-zoom, docked, chartOpen, hailOpen
ctx.input.throttle = 0.5;
ctx.settings.scrollThrottle = false;
const whOff = dispatchWin('wheel', { deltaY: -100, deltaMode: 0, ctrlKey: false, target: makeNode('CANVAS') });
pin('scrollThrottle=false ignores wheel events', near(ctx.input.throttle, 0.5) && whOff.prevented === false);
ctx.settings.scrollThrottle = true;

const whZoom = dispatchWin('wheel', { deltaY: -100, deltaMode: 0, ctrlKey: true, target: makeNode('CANVAS') });
pin('pinch-zoom (ctrlKey=true) is never hijacked by scroll throttle',
  near(ctx.input.throttle, 0.5) && whZoom.prevented === false);

ctx.flags.docked = true;
const whDock = dispatchWin('wheel', { deltaY: -100, deltaMode: 0, ctrlKey: false, target: makeNode('CANVAS') });
pin('wheel throttle ignored while docked', near(ctx.input.throttle, 0.5) && whDock.prevented === false);
ctx.flags.docked = false;

ctx.flags.chartOpen = true;
dispatchWin('wheel', { deltaY: -100, deltaMode: 0, ctrlKey: false, target: makeNode('CANVAS') });
pin('wheel throttle ignored while Galaxy Chart is open', near(ctx.input.throttle, 0.5));
ctx.flags.chartOpen = false;

// 3g. Interactive HUD clicks NEVER fire weapons or yank steering!
const hudSection = makeNode('SECTION', 'rw-panel rw-controls');
const controlsBtn = makeNode('BUTTON', 'rw-controls-toggle');
hudSection.appendChild(controlsBtn);
const chipStack = makeNode('DIV', 'rw-chip-stack');
const apBtn = makeNode('BUTTON', 'rw-autopilot-cancel');
const amSel = makeNode('SELECT', 'rw-automine-ore');
chipStack.appendChild(apBtn);
chipStack.appendChild(amSel);

// First deflect cursor off-center, then move over HUD button & click it
dispatchWin('mousemove', { clientX: 900, clientY: 360, target: makeNode('CANVAS') });
controls.update(0.016);
pin('pre-HUD-click virtualStick steering active', ctx.input.steerX > 0.5);

dispatchWin('mousemove', { clientX: 28, clientY: 24, target: controlsBtn });
dispatchWin('mousedown', { button: 0, clientX: 28, clientY: 24, target: controlsBtn });
controls.update(0.016);
pin('clicking CONTROLS toggle does NOT fire weapons and neutralizes steering',
  ctx.input.fireHeld === false && ctx.input.steerX === 0 && ctx.input.steerY === 0
  && ctx.targets.reticleScreen.x === 0 && ctx.targets.reticleScreen.y === 0);
dispatchWin('mouseup', { button: 0, target: controlsBtn });

dispatchWin('mousedown', { button: 0, clientX: 640, clientY: 44, target: apBtn });
controls.update(0.016);
pin('clicking Autopilot Cancel does NOT fire weapons', ctx.input.fireHeld === false);
dispatchWin('mouseup', { button: 0, target: apBtn });

dispatchWin('mousedown', { button: 0, clientX: 640, clientY: 84, target: amSel });
controls.update(0.016);
pin('clicking Automine ore <select> does NOT fire weapons', ctx.input.fireHeld === false);
dispatchWin('mouseup', { button: 0, target: amSel });

// Also verify exported neutralizeReticle(ctx) helper directly
dispatchWin('mousemove', { clientX: 900, clientY: 360, target: makeNode('CANVAS') });
controls.update(0.016);
neutralizeReticle(ctx);
controls.update(0.016);
pin('neutralizeReticle(ctx) centers reticle and zeroes steering',
  ctx.input.steerX === 0 && ctx.input.steerY === 0 && ctx.targets.reticleScreen.x === 0);

// 3h. Agent ownership (#163) suppresses new keyboard steering, fireAlt, and wheel throttle
ctx.agent.optIn = true;
ctx.autopilot.engaged = true;
markAgentHelm(ctx);
ctx.input.throttle = 0.3;
dispatchWin('keydown', { code: 'ArrowUp', repeat: false });
dispatchWin('keydown', { code: 'Slash', repeat: false });
dispatchWin('wheel', { deltaY: -100, deltaMode: 0, ctrlKey: false, target: makeNode('CANVAS') });
controls.update(0.016);
pin('agent helm ownership suppresses Arrow steer, Slash fireAlt, and wheel throttle',
  ctx.input.steerY === 0 && ctx.input.fireHeld === false && near(ctx.input.throttle, 0.3));
dispatchWin('keyup', { code: 'ArrowUp' });
dispatchWin('keyup', { code: 'Slash' });
ctx.autopilot.engaged = false;
ctx.agent.optIn = false;
controls.update(0.016);

// =============================================================================
// 4. settings.js presets, persistence, validation & collapsible JOYSTICK
// =============================================================================
const { initSettings } = await import('../src/systems/settings.js');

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

// No joystick connected -> JOYSTICK must start collapsed!
mockGamepads = [];
delete storage['rimward-settings-v1'];
const sCtx = makeCtx();
initSettings(sCtx);
sCtx.settingsApi.setOpen(true);

const joyToggle = findByAttr(bodyNode, 'data-rw-joy-toggle', '1');
const joyBody = findByAttr(bodyNode, 'data-rw-joy-body', '1');
pin('JOYSTICK section starts collapsed when no gamepad is detected',
  !!joyToggle && !!joyBody
  && joyToggle.getAttribute('aria-expanded') === 'false'
  && joyToggle.textContent.includes('none detected')
  && joyBody.style.display === 'none');

// Clicking disclosure toggles open and closed
joyToggle.click();
pin('clicking JOYSTICK header expands the section',
  joyToggle.getAttribute('aria-expanded') === 'true' && joyBody.style.display === '');
joyToggle.click();
pin('clicking JOYSTICK header again collapses the section',
  joyToggle.getAttribute('aria-expanded') === 'false' && joyBody.style.display === 'none');

// Plugging in a gamepad auto-expands JOYSTICK
mockGamepads = [{
  id: 'PXN-2113 Pro (Vendor: 11ff Product: 0837)',
  index: 0,
  connected: true,
  mapping: '',
  axes: [0, 0, 1, 0, 0, 0, 0, 0, 0, 3.285714],
  buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })),
}];
sCtx.settingsApi.pollJoystickNow();
pin('connecting a flight stick auto-expands JOYSTICK and names device',
  joyToggle.getAttribute('aria-expanded') === 'true'
  && joyBody.style.display === ''
  && joyToggle.textContent.includes('PXN-2113 Pro'));
mockGamepads = [];

// Clicking Laptop / Trackpad preset updates settings, UI, and localStorage
const laptopBtn = findByAttr(bodyNode, 'data-rw-flight-preset', 'laptop');
const stdBtn = findByAttr(bodyNode, 'data-rw-flight-preset', 'standard');
const holdBtn = findByAttr(bodyNode, 'data-rw-steer-mode', 'holdToSteer');
laptopBtn?.click();
pin('Laptop / Trackpad preset applies relative mode, 10% deadzone, 1.8 curve, scroll throttle',
  sCtx.settings.steeringMode === 'relative'
  && near(sCtx.settings.mouseDeadzone, 0.1)
  && near(sCtx.settings.mouseCurve, 1.8)
  && sCtx.settings.scrollThrottle === true
  && laptopBtn.getAttribute('aria-pressed') === 'true'
  && stdBtn.getAttribute('aria-pressed') === 'false');

// Verify reload persistence in rimward-settings-v1
sCtx.settingsApi.setOpen(false);
const sCtxReload = makeCtx();
initSettings(sCtxReload);
pin('Laptop / Trackpad flight settings persist across reload in rimward-settings-v1',
  sCtxReload.settings.steeringMode === 'relative'
  && near(sCtxReload.settings.mouseDeadzone, 0.1)
  && near(sCtxReload.settings.mouseCurve, 1.8)
  && sCtxReload.settings.scrollThrottle === true);

// Hold RMB mode button works
holdBtn?.click();
pin('Hold RMB mode button switches steeringMode to holdToSteer',
  sCtx.settings.steeringMode === 'holdToSteer' && holdBtn.getAttribute('aria-pressed') === 'true');

// Standard preset restores standard defaults
stdBtn?.click();
pin('Standard preset restores virtualStick, 7% deadzone, 1.5 curve',
  sCtx.settings.steeringMode === 'virtualStick'
  && near(sCtx.settings.mouseDeadzone, 0.07)
  && near(sCtx.settings.mouseCurve, 1.5)
  && stdBtn.getAttribute('aria-pressed') === 'true');

// Corrupt localStorage values fail closed to defaults with zero prototype pollution
storage['rimward-settings-v1'] = JSON.stringify({
  mouseDeadzone: 99,
  mouseCurve: 0.1,
  steeringMode: 'invalidMode',
  scrollThrottle: 'yes',
  __proto__: { polluted467: true },
});
const sCtxCorrupt = makeCtx();
initSettings(sCtxCorrupt);
pin('corrupt flight settings in storage fail closed to safe defaults without prototype pollution',
  sCtxCorrupt.settings.steeringMode === 'virtualStick'
  && near(sCtxCorrupt.settings.mouseDeadzone, 0.07)
  && near(sCtxCorrupt.settings.mouseCurve, 1.5)
  && sCtxCorrupt.settings.scrollThrottle === true
  && ({}).polluted467 === undefined);

// Verify bindings still untouched when switching presets
pin('presets preserve existing default keybindings (W/A/S/D/Q/E/R/F/Space/Mouse0)',
  sCtx.settings.bindings.strafeUp === 'KeyW'
  && sCtx.settings.bindings.strafeLeft === 'KeyA'
  && sCtx.settings.bindings.strafeDown === 'KeyS'
  && sCtx.settings.bindings.strafeRight === 'KeyD'
  && sCtx.settings.bindings.fire === 'Mouse0'
  && sCtx.settings.bindings.afterburner === 'Space');

console.log(`LAPTOP FLIGHT (#467): ${checks - fails}/${checks} passed`);
if (fails) process.exitCode = 1;
