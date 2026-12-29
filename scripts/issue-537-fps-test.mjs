import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createFpsCounter } from '../src/core/fps.js';

const label = {};
const fps = createFpsCounter(label);
for (let i = 0; i < 60; i++) fps.recordFrame(i * 500 / 60);
assert.equal(label.hidden, true, 'wait for a full sample');
fps.recordFrame(500);
assert.equal(label.textContent, '120 FPS', 'count intervals, including a zero start timestamp');
assert.equal(label.hidden, false);
for (const t of [520, 540, 670, 970]) fps.recordFrame(t);
assert.equal(label.textContent, '120 FPS', 'no per-frame refresh');
fps.recordFrame(1125);
assert.equal(label.textContent, '8 FPS', '5 completions in 625 ms, including slow frames');
fps.reset();
assert.equal(label.hidden, true);

// Exercise main's actual loop and visibility listener without a WebGL context.
// Extract the private functions to keep test hooks out of the browser bundle.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
function section(start, end) {
  const from = main.indexOf(start);
  const to = main.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `missing main.js section starting at ${start}`);
  return main.slice(from, to);
}

let now = 0;
let renders = 0;
let lost = false;
const postfx = { render() { renders++; now += 7; } };
const samples = [];
const ctx = {
  flags: { paused: false }, settings: { showFps: false },
  elapsed: 0, world: { time: 0 },
  settingsApi: {
    resetFps: fps.reset,
    recordFrame(ms) { samples.push(ms); fps.recordFrame(ms); },
  },
};
const document = new EventTarget();
const noop = () => {};
const frame = runInNewContext([
  section('function frameLoop()', 'renderer.setAnimationLoop(frameLoop)'),
  section('function onContextLost(', 'function onContextRestored('),
  section("document.addEventListener('visibilitychange'", "window.addEventListener('focus'"),
  'frameLoop',
].join('\n'), {
  ctx, document, systems: [], clock: { getDelta: () => 1 / 60 },
  performance: { now: () => now },
  postfx,
  lastPausedState: null, needsRender: true, lastRenderWallMs: 0,
  warmupUntilWallMs: 1000, IDLE_PAUSED_RENDER_MS: 1000,
  contextLost: false, isRendererContextLost: () => lost,
  renderer: {}, transitTunnel: {}, RECOVERY_RETRY_DELAYS_MS: [1500],
  _renderOrigin: { x: 0, y: 0, z: 0, copy() {}, lengthSq: () => 0 },
  camera: { position: { x: 0, y: 0, z: 0, set() {}, copy() {} }, updateMatrixWorld: noop },
  scene: { position: { set() {} }, updateMatrixWorld: noop },
  syncCelestialCamera: noop, handleWakeOrFocus: noop, clearPhysicalFire: noop,
  setPaused: paused => { ctx.flags.paused = paused; },
  setRecoveryOverlayVisible: noop, scheduleContextRecovery: noop,
});
function tick(ms) { now = ms; frame(); }
function setHidden(hidden) {
  document.hidden = hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}

tick(0);
ctx.settings.showFps = true;
tick(100);
tick(600);
assert.deepEqual(samples, [107, 607], 'disabled frame ignored, timestamp taken after rendering');
assert.equal(label.hidden, false);
ctx.flags.paused = true;
for (const t of [700, 800, 1100, 1800, 1900]) tick(t);
assert.equal(renders, 6, 'paused warmup and heartbeat render, two idle callbacks skip');
assert.equal(label.hidden, true);
ctx.flags.paused = false;
tick(3000);
assert.equal(label.hidden, true, 'no pause gap in resumed sample');
tick(3500);
assert.equal(label.textContent, '2 FPS');
assert.deepEqual(samples, [107, 607, 3007, 3507], 'paused renders excluded');

setHidden(true);
assert.equal(label.hidden, true, 'hide even if background callbacks stop entirely');
setHidden(false);
tick(10000);
assert.equal(label.hidden, true);
setHidden(true);
tick(11000);
setHidden(false);
tick(12000);
assert.equal(label.hidden, true, 'hidden interval discarded');
tick(12500);
assert.equal(label.hidden, false);
postfx.render = () => { throw new Error('failed render'); };
assert.throws(() => tick(13000), /failed render/);
postfx.render = () => { lost = true; };
tick(13500);
assert.equal(label.hidden, true, 'context loss clears the last reading');
assert.deepEqual(samples.slice(4), [10007, 12007, 12507], 'hidden, failed and lost frames excluded');

console.log('issue #537 PASS: render timestamps, cadence, pause, visibility and context loss');
