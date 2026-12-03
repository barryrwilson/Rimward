/**
 * Fly-through gate travel, multi-destination slipstream selector, and autopilot
 * verification.
 *
 * Exercises the real boot system loop end-to-end:
 *  1. KeyJ in JUMP.zone no longer initiates a jump.
 *  2. Flying into a single-destination gate bore automatically jumps without KeyJ.
 *  3. Arrival clears the bore and never re-triggers a bounce-back jump.
 *  4. Flying into a multi-destination hub gate starts the travel animation, holds
 *     inside the slipstream tunnel before midpoint, and shows the destination
 *     selector UI (Esc aborts safely; Digit keys / click pick destination without
 *     mutating weaponGroup; refused standing keeps selector open).
 *  5. Autopilot flies cleanly into both single-destination and multi-destination
 *     hub gates (including oblique approaches) and skips the manual selector.
 *
 * Usage: node --import ./scripts/with-css-stub.mjs scripts/gate-flythrough-test.mjs
 */
import assert from 'node:assert/strict';
import { installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SELECT_HOLD_PROGRESS } from '../src/game/jump.js';

let seed = 19;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const { SYSTEMS } = binds;

const DT = 1 / 60;
let gateHits = [];
function tick(n = 1) {
  for (let i = 0; i < n; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, sys] of systems) sys.update?.(DT);
    for (const e of ctx.events) {
      if (e.type === 'bodyHit' && e.kind === 'gate') gateHits.push(e);
    }
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function approachPos(pos, dist = 110) {
  const len = Math.hypot(pos[0], pos[1], pos[2]) || 1;
  return [
    pos[0] - (pos[0] / len) * dist,
    pos[1] - (pos[1] / len) * dist,
    pos[2] - (pos[2] / len) * dist,
  ];
}

function findByClass(root, cls) {
  const out = [];
  for (const n of dom.walkDom(root)) {
    if (typeof n.className === 'string' && n.className.split(/\s+/).includes(cls)) out.push(n);
  }
  return out;
}

// Start fresh session.
for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') { node.click(); break; }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
tick(30);
ctx.agent.optIn = true;
const act = (name, args = {}) => globalThis.window.rimward.act({ v: 2, name, args });

// 1. KeyJ in JUMP.zone (outside bore) no longer initiates a jump.
{
  const gate = SYSTEMS.freehold.gates[0];
  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.set(...approachPos(gate.position, 110));
  ctx.ship.velocity.set(0, 0, 0);
  tick(4);
  assert.equal(ctx.gate.inZone, true, 'in approach zone');
  assert.equal(ctx.gate.inBore, false, 'outside bore at 110u');
  assert.equal(ctx.gate.jumping, false, 'not jumping in approach zone');
  dom.dispatchKey('KeyJ');
  tick(3);
  assert.equal(ctx.gate.jumping, false, 'KeyJ does not initiate gate jump');
  console.log('PASS 1: KeyJ does not initiate gate jump');
}

// 2. Flying into single-destination gate bore jumps automatically (no KeyJ).
{
  const gate = SYSTEMS.freehold.gates[0];
  const dest = gate.to;
  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.set(gate.position[0], gate.position[1], gate.position[2]);
  ctx.ship.velocity.set(0, 0, 0);
  tick(2);
  assert.equal(ctx.gate.jumping, true, 'single gate fly-in starts jump');
  assert.equal(ctx.gate.selecting, false, 'single gate does not open selector');
  assert.equal(ctx.gate.destination, dest, 'destination matches single gate');
  for (let i = 0; i < 60 * 5 && ctx.gate.jumping; i++) tick(1);
  assert.equal(ctx.world.currentSystem, dest, 'arrived in destination system');
  assert.equal(ctx.gate.jumping, false, 'jump completed');
  assert.equal(ctx.gate.inBore, false, 'arrival clears the bore');
  assert.equal(ctx.ship.postJumpHold, true, 'postJumpHold active on arrival');
  // Stay idle for 2s — must never bounce back into the arrival gate.
  tick(120);
  assert.equal(ctx.world.currentSystem, dest, 'no bounce-back jump on arrival');
  assert.equal(ctx.gate.jumping, false, 'remains idle after arrival');
  console.log('PASS 2: Single-destination fly-through & arrival hold');
}

// Return to Freehold via Veridian's return gate bore.
{
  const backGate = SYSTEMS.veridian.gates.find((g) => g.to === 'freehold');
  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.set(backGate.position[0], backGate.position[1], backGate.position[2]);
  tick(2);
  for (let i = 0; i < 60 * 5 && ctx.gate.jumping; i++) tick(1);
  assert.equal(ctx.world.currentSystem, 'freehold', 'returned to freehold');
}

// 3. Multi-destination hub gate: starts travel animation + destination selector UI.
{
  const hub = SYSTEMS.freehold.hub;
  const routes = hub.routes;
  assert.ok(routes.length > 1, 'freehold hub has multiple destinations');
  ctx.input.weaponGroup = 2;
  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.set(hub.position[0], hub.position[1], hub.position[2]);
  ctx.ship.velocity.set(0, 0, 0);
  tick(2);
  assert.equal(ctx.gate.jumping, true, 'hub fly-in starts travel animation');
  assert.equal(ctx.gate.selecting, true, 'hub fly-in opens destination selector');
  assert.equal(ctx.gate.destination, null, 'destination waits for pilot choice');
  assert.deepEqual(ctx.gate.selectRoutes, routes, 'all hub routes offered');

  const panel = findByClass(document.body, 'rw-transit-select')[0];
  assert.ok(panel && panel.style.display === 'flex', 'selector dialog is visible');
  const btns = findByClass(panel, 'rw-transit-route');
  assert.equal(btns.length, routes.length, 'one button per connected destination');

  // Tick 2.5 seconds — must hold smoothly inside the slipstream tunnel without swapping.
  tick(150);
  assert.equal(ctx.world.currentSystem, 'freehold', 'still in freehold while selecting');
  assert.equal(ctx.gate.selecting, true, 'selector stays open while choosing');
  assert.ok(Math.abs(ctx.gate.progress - SELECT_HOLD_PROGRESS) < 0.02,
    `progress holds at SELECT_HOLD_PROGRESS (${ctx.gate.progress.toFixed(3)})`);

  // Escape aborts cleanly and places ship clear of the bore.
  dom.dispatchKey('Escape');
  tick(3);
  assert.equal(ctx.gate.selecting, false, 'Escape closes selector');
  assert.equal(ctx.gate.jumping, false, 'Escape ends transit');
  assert.equal(ctx.world.currentSystem, 'freehold', 'abort stays in freehold');
  assert.equal(ctx.gate.inBore, false, 'abort places ship clear of bore');
  assert.equal(panel.style.display, 'none', 'selector hidden after abort');

  // Re-enter hub bore, test refused destination keeps selector open, then click route 1.
  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.set(hub.position[0], hub.position[1], hub.position[2]);
  tick(40);
  assert.equal(ctx.gate.selecting, true, 're-entry opens selector again');
  const progressBeforePick = ctx.gate.progress;
  assert.ok(progressBeforePick > 0.1, 'animation already running before pick');

  // Force reputation refusal on route 3 (fx_bastion -> ferrous) to verify refusal guard.
  const prevRep = ctx.world.reputation.ferrous;
  ctx.world.reputation.ferrous = -40;
  dom.dispatchKey('Digit4');
  tick(2);
  assert.equal(ctx.gate.selecting, true, 'refused route keeps selector open');
  assert.equal(ctx.gate.destination, null, 'refused route does not commit jump');
  ctx.world.reputation.ferrous = prevRep;

  // Click route 2 button (routes[1] === fh_haven).
  const liveBtns = findByClass(panel, 'rw-transit-route');
  liveBtns[1].click();
  tick(1);
  assert.equal(ctx.gate.selecting, false, 'clicking route closes selector');
  assert.equal(ctx.gate.destination, routes[1], 'destination set to clicked route');
  assert.ok(ctx.gate.progress >= progressBeforePick,
    'progress continues smoothly without resetting to 0');
  assert.equal(ctx.input.weaponGroup, 2, 'selector keys did not mutate weaponGroup');

  for (let i = 0; i < 60 * 5 && ctx.gate.jumping; i++) tick(1);
  assert.equal(ctx.world.currentSystem, routes[1], 'arrived at selected hub destination');
  console.log('PASS 3: Multi-destination slipstream selector (hold, abort, refusal, click)');
}

// 4. Autopilot end-to-end through multi-destination hub gate (no manual selector!) + oblique approach.
{
  // Fly back to Freehold first via fh_haven's back gate.
  const backGate = SYSTEMS[ctx.world.currentSystem].gates.find((g) => g.to === 'freehold');
  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.set(backGate.position[0], backGate.position[1], backGate.position[2]);
  tick(2);
  for (let i = 0; i < 60 * 5 && ctx.gate.jumping; i++) tick(1);
  assert.equal(ctx.world.currentSystem, 'freehold', 'back in freehold for AP hub test');

  // Position ship obliquely (edge-on) 210u from Freehold's hub ring!
  const hub = SYSTEMS.freehold.hub;
  const targetDest = hub.routes[2]; // fh_meridian (non-first route!)
  const p = hub.position;
  const n = Math.hypot(p[0], p[1], p[2]) || 1;
  const ux = -p[0] / n, uy = -p[1] / n, uz = -p[2] / n;
  // Perpendicular vector in the ring plane.
  let px = -uz, py = 0, pz = ux;
  const pn = Math.hypot(px, py, pz) || 1;
  px /= pn; py /= pn; pz /= pn;
  ctx.ship.postJumpHold = false;
  ctx.ship.object.position.set(p[0] + px * 210, p[1] + py * 210, p[2] + pz * 210);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  gateHits = [];

  assert.equal(act('plotRoute', { dest: targetDest }).ok, true, 'plotted route to hub destination');
  assert.equal(act('engageAutopilot').ok, true, 'engaged autopilot');

  let sawManualSelector = false;
  for (let i = 0; i < 60 * 60; i++) {
    tick(1);
    if (ctx.gate.selecting) sawManualSelector = true;
    if (ctx.world.currentSystem === targetDest && !ctx.gate.jumping) break;
  }
  assert.equal(sawManualSelector, false, 'autopilot skips manual destination selector');
  assert.equal(ctx.world.currentSystem, targetDest, 'autopilot arrived at non-first hub route');
  assert.deepEqual(gateHits, [], 'oblique autopilot approach cleared the hub ring tube');
  console.log('PASS 4: Autopilot oblique hub entry + auto-routing without manual selector');
}

console.log('ALL GATE FLY-THROUGH TESTS PASS');
process.exit(0);
