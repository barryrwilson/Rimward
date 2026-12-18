// Exercise the real settings checkbox, persistence and readout without a GPU.
import assert from 'node:assert/strict';
import { installDomStubs } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import { initSettings } from '../src/systems/settings.js';

const key = 'rimward-settings-v1';
function load(saved) {
  const { walkDom } = installDomStubs();
  if (saved) localStorage.setItem(key, saved);
  const ctx = createCtx({});
  initSettings(ctx);
  const nodes = [...walkDom(document.body)];
  const control = label => nodes.find(node => node.getAttribute?.('aria-label') === label);
  const readout = nodes.find(node => node.id === 'rw-fps');
  const checkbox = control('Show FPS');
  assert.equal(checkbox.type, 'checkbox');
  assert.equal(readout.hidden, true);
  return { ctx, checkbox, readout, reset: control('Reset all') };
}

for (const saved of [null, '{}', '{"showFps":"true"}']) {
  const { ctx, checkbox } = load(saved);
  assert.equal(ctx.settings.showFps, false);
  assert.equal(checkbox.checked, false);
}

const first = load('{"highContrast":true}');
first.checkbox.click();
assert.equal(first.ctx.settings.showFps, true);
const persisted = localStorage.getItem(key);
assert.equal(JSON.parse(persisted).showFps, true);
assert.equal(JSON.parse(persisted).highContrast, true);

const { ctx, checkbox, readout, reset } = load(persisted);
assert.equal(ctx.settings.showFps, true);
assert.equal(checkbox.checked, true);
ctx.settingsApi.recordFrame(0);
ctx.settingsApi.recordFrame(500);
assert.equal(readout.hidden, false);

checkbox.click();
assert.equal(readout.hidden, true, 'hide synchronously without another render');
assert.equal(JSON.parse(localStorage.getItem(key)).showFps, false);
checkbox.click();
ctx.settingsApi.recordFrame(9000);
assert.equal(readout.hidden, true, 're-enabling starts a new sample');
ctx.settingsApi.recordFrame(9500);
assert.equal(readout.hidden, false);

reset.click();
assert.equal(readout.hidden, true);
assert.equal(checkbox.checked, false);
assert.equal(ctx.settings.showFps, false);
assert.equal(JSON.parse(localStorage.getItem(key)).showFps, false);
console.log('PASS #537 Show FPS defaults, validation, persistence, immediate hide and reset');
