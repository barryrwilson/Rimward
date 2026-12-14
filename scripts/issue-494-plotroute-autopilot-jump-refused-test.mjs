/**
 * Issue #494 — Standing-aware `plotRoute` and route autopilot `destJumpRefused`
 * disengagement (direct refused destination & refused intermediate hop).
 *
 * Verifies:
 *  1. Pure routing & boundary invariants (`findRoutePath`, `pathJumpRefused`,
 *     `routeStandingBlockKind`, `isNavStandingBlocked`):
 *     - 2-arg `findRoutePath` stays pure topological BFS.
 *     - Boundary standing `-25` (`Suspect`) is NOT refused; `-26` (`Marked`) IS.
 *     - `JUMP_REFUSE_SKIP` factions (`hollow`, `independent`, `unknowables`) at
 *       `-100` are never refused or avoided.
 *     - Refused intermediate hop with an alternate legal path detours cleanly
 *       (`hollowreach -> blackstation` with `redledger: -30` detours via
 *       `hollowreach -> lastbeacon -> uc_gone -> blackstation`).
 *     - Direct refused destination (`veridian -> gc_auction` at `gilded: -42`)
 *       returns `null` with `routeStandingBlockKind === 'destRefused'`.
 *     - Refused intermediate hop with no legal alternate (`gc_lot7 -> redmarch`
 *       at `gilded: -27`, exact #335 playtest case) returns `null` with
 *       `routeStandingBlockKind === 'hopRefused'` while current system `from`
 *       itself is never checked.
 *     - Prototype-polluted and non-finite reputation inputs fail safe; zero
 *       `Math.random()` draws.
 *  2. `plotRoute`, Agent API `act('plotRoute')`, and `act('engageAutopilot')`:
 *     - Detour route plots `{ ok: true, nav.status: 'plotted' }` and engages.
 *     - Direct refused destination and all-exits-refused intermediate hops write
 *       `world.nav = { dest, path: [], remaining: 0, status: 'blocked', autopilot: false }`,
 *       emit `navRoute { status: 'blocked' }` + `No passage` `commLine`, return
 *       `{ ok: false, token: 'jumpRefused' }` on Agent API `plotRoute`, and
 *       refuse `engageAutopilot` with `token: 'routeRefused'`.
 *     - Stale route whose standing drops after `plotRoute` refuses `engageAutopilot`
 *       with `token: 'routeRefused'`.
 *  3. `beginJump` standing refusal while route autopilot is active:
 *     - Direct `jump.update` on `jumpRequested` while route autopilot is active
 *       (without running `autopilot.update` first) refuses the jump, emits
 *       `JUMP_REFUSE_LINE` (`No passage.`), disengages autopilot cleanly
 *       (`engaged: false`, `nav.autopilot: false`, `reason: 'jumpRefused'`),
 *       emits `autopilotDisengaged { reason: 'jumpRefused' }` + `AP_LINES.jumpRefused`,
 *       and publishes `observe().autopilot.reason === 'jumpRefused'` and ring event.
 *     - Repeat refusal in the same visit (after `refusedDestThisVisit` already
 *       recorded the destination) STILL disengages route autopilot cleanly.
 *  4. Active flight standing drop (both direct destination `veridian -> gc_auction`
 *     and refused intermediate hop `gc_lot7 -> gc_auction -> redmarch`):
 *     - Disengages immediately with `reason: 'jumpRefused'` and never orbits the
 *       refused gate zone.
 *  5. Multi-hop `recalcOnLoad` transition into standing-blocked route:
 *     - Jumping `freehold -> veridian` toward `gc_auction` when `gilded` drops
 *       to `-42` marks `nav.status === 'blocked'` and disengages route autopilot
 *       cleanly on the next tick with `reason: 'jumpRefused'`.
 *  6. `sanitizeNav` / `snapshot` / `restore` healing + zero new `WORLD_FIELDS`
 *     or `EVENT_TYPES` + HUD `NO PASSAGE` / Galaxy Chart status parity.
 *
 * Run: npm run test:plotroute-jump-refused
 */
import assert from 'node:assert/strict';
import { installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import {
  findRoutePath,
  pathJumpRefused,
  routeStandingBlockKind,
  isNavStandingBlocked,
  navStandingBlockedLine,
  plotRoute,
  clearRoute,
  sanitizeNav,
} from '../src/game/nav.js';
import {
  JUMP_REFUSE_LINE,
  JUMP_REFUSE_STANDING,
  JUMP_REFUSE_SKIP,
  destJumpRefused,
  resetJumpRefuseVisit,
} from '../src/game/jump.js';
import {
  tryEngage,
  disengage,
  apRefuseToken,
  apLine,
  AP_LINES,
} from '../src/game/autopilot.js';
import { WORLD_FIELDS, snapshot, restore } from '../src/game/save.js';
import { EVENT_TYPES } from '../src/game/agent-schema.js';

let rngDraws = 0;
let seed = 49407;
Math.random = () => {
  rngDraws++;
  return ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
};

// ---- 1. Pure routing & boundary invariants ----
{
  const drawsBefore = rngDraws;

  // 2-arg topological BFS unchanged.
  assert.deepEqual(
    findRoutePath('hollowreach', 'blackstation'),
    ['hollowreach', 'redmarch', 'blackstation'],
    '2-arg findRoutePath stays shortest topological path',
  );

  // Boundary: -25 (Suspect) does NOT refuse; -26 (Marked) DOES refuse.
  assert.equal(JUMP_REFUSE_STANDING, -25, 'JUMP_REFUSE_STANDING remains -25');
  assert.deepEqual(
    findRoutePath('hollowreach', 'blackstation', { redledger: -25 }),
    ['hollowreach', 'redmarch', 'blackstation'],
    'standing -25 does not avoid redmarch',
  );
  assert.deepEqual(
    findRoutePath('hollowreach', 'blackstation', { redledger: -26 }),
    ['hollowreach', 'lastbeacon', 'uc_gone', 'blackstation'],
    'standing -26 avoids redmarch and finds unrefused detour',
  );
  assert.equal(
    pathJumpRefused(['hollowreach', 'redmarch', 'blackstation'], { redledger: -26 }),
    true,
    'pathJumpRefused detects refused intermediate hop',
  );
  assert.equal(
    pathJumpRefused(['hollowreach', 'lastbeacon', 'uc_gone', 'blackstation'], { redledger: -26 }),
    false,
    'pathJumpRefused accepts unrefused detour',
  );

  // Skip factions never lock even at -100.
  for (const skipFac of ['hollow', 'independent', 'unknowables']) {
    assert.equal(JUMP_REFUSE_SKIP.has(skipFac), true, `skip set contains ${skipFac}`);
  }
  assert.deepEqual(
    findRoutePath('hollowreach', 'blackstation', { hollow: -100, independent: -100, unknowables: -100 }),
    ['hollowreach', 'redmarch', 'blackstation'],
    'skip factions at -100 are never avoided',
  );

  // Direct refused destination (seg3 repro: veridian -> gc_auction at gilded -42).
  assert.equal(findRoutePath('veridian', 'gc_auction', { gilded: -42 }), null, 'direct refused dest returns null');
  assert.equal(
    routeStandingBlockKind('veridian', 'gc_auction', { gilded: -42 }),
    'destRefused',
    'direct refused dest classified as destRefused',
  );

  // Refused intermediate hop with no alternate (#335 repro: gc_lot7 -> redmarch at gilded -27).
  for (const far of ['redmarch', 'hollowreach', 'veridian']) {
    assert.equal(
      findRoutePath('gc_lot7', far, { gilded: -27 }),
      null,
      `gc_lot7 -> ${far} at gilded -27 has no legal path`,
    );
    assert.equal(
      routeStandingBlockKind('gc_lot7', far, { gilded: -27 }),
      'hopRefused',
      `gc_lot7 -> ${far} classified as hopRefused`,
    );
  }
  // Current system itself (path[0]) is never refused by pathJumpRefused.
  assert.equal(
    pathJumpRefused(['gc_auction', 'veridian'], { gilded: -42 }),
    false,
    'outbound departure from currently occupied refused faction system is allowed',
  );
  assert.deepEqual(
    findRoutePath('gc_auction', 'veridian', { gilded: -42 }),
    ['gc_auction', 'veridian'],
    'outbound jump from gc_auction to unrefused veridian stays legal',
  );

  // Prototype-polluted and malformed reputation objects fail safe.
  const protoRep = Object.create({ gilded: -50, redledger: -50 });
  assert.deepEqual(
    findRoutePath('veridian', 'gc_auction', protoRep),
    ['veridian', 'gc_auction'],
    'inherited reputation ignored by findRoutePath',
  );
  assert.equal(pathJumpRefused(['veridian', 'gc_auction'], protoRep), false, 'inherited rep ignored by pathJumpRefused');
  assert.equal(routeStandingBlockKind('veridian', 'gc_auction', protoRep), '', 'inherited rep not standing-blocked');
  assert.deepEqual(
    findRoutePath('veridian', 'gc_auction', { gilded: Number.NaN }),
    ['veridian', 'gc_auction'],
    'NaN standing treated as 0',
  );
  assert.equal(rngDraws, drawsBefore, 'pure routing helpers draw 0 Math.random()');
}

// ---- Boot live headless harness ----
const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const { SYSTEMS, removeLiveShip } = binds;

function isolateTraffic() {
  if (!ctx.ships?.length) return;
  for (const live of ctx.ships.slice()) removeLiveShip(ctx, live);
  ctx.ships.length = 0;
}

const DT = 1 / 60;
function tick(n = 1) {
  const emitted = [];
  for (let i = 0; i < n; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, sys] of systems) sys.update?.(DT);
    isolateTraffic();
    emitted.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  return emitted;
}

function getSystem(name) {
  const found = systems.find(([k]) => k === name);
  assert.ok(found, `system ${name} registered`);
  return found[1];
}

// Start fresh Greenhand and undock into open flight.
for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') {
    node.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
tick(30);
ctx.agent.optIn = true;

const rw = globalThis.window?.rimward;
assert.ok(rw, 'Agent API v2 mounted');
const act = (name, args = {}) => rw.act({ v: 2, name, args });
const observe = () => rw.observe();

if (ctx.flags.docked) {
  assert.equal(act('undock').ok, true, 'undock from freehold');
  tick(4);
}
assert.equal(ctx.flags.docked, false, 'player in open flight');

function warpTo(systemId) {
  disengage(ctx, 'cancel');
  clearRoute(ctx);
  ctx.world.currentSystem = systemId;
  ctx.gate.jumping = false;
  ctx.gate.destination = null;
  ctx.gate.progress = 0;
  ctx.ship.postJumpHold = false;
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.ship.object.position.set(0, 0, 0);
  resetJumpRefuseVisit();
  ctx.emit('systemLoaded', { to: systemId });
  tick(3);
  assert.equal(ctx.world.currentSystem, systemId, `warped to ${systemId}`);
}

function stageAtGate(destId, offset = 0) {
  const def = SYSTEMS[ctx.world.currentSystem];
  const gate = (def.gates || []).find((g) => g.to === destId);
  const gp = gate
    ? gate.position
    : (def.hub && Array.isArray(def.hub.routes) && def.hub.routes.includes(destId) ? def.hub.position : null);
  assert.ok(gp, `gate or hub route ${ctx.world.currentSystem} -> ${destId} exists`);
  const len = Math.hypot(gp[0], gp[1], gp[2]) || 1;
  const ux = -gp[0] / len, uy = -gp[1] / len, uz = -gp[2] / len;
  ctx.ship.object.position.set(gp[0] + ux * offset, gp[1] + uy * offset, gp[2] + uz * offset);
  ctx.ship.object.lookAt(gp[0] + ux * (offset + 200), gp[1] + uy * (offset + 200), gp[2] + uz * (offset + 200));
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.ship.postJumpHold = false;
}

// ---- 2. plotRoute detour + standing-refused blocking + Agent API parity ----
{
  // 2a. Alternate unrefused path: hollowreach -> blackstation with redledger = -30.
  warpTo('hollowreach');
  ctx.world.reputation.redledger = -30;
  const plotDetour = act('plotRoute', { dest: 'blackstation' });
  assert.equal(plotDetour.ok, true, 'plotRoute detour returns ok: true');
  assert.equal(ctx.world.nav.status, 'plotted', 'detour status is plotted');
  assert.deepEqual(
    ctx.world.nav.path,
    ['hollowreach', 'lastbeacon', 'uc_gone', 'blackstation'],
    'detour avoids refused redmarch',
  );
  assert.equal(ctx.world.nav.remaining, 3, 'detour remaining hops is 3');
  assert.equal(act('engageAutopilot').ok, true, 'engageAutopilot accepts unrefused detour');
  assert.equal(ctx.autopilot.engaged, true, 'autopilot engaged on detour');
  act('cancelAutopilot');
  tick(2);
  ctx.world.reputation.redledger = 0;

  // 2b. Direct refused destination: veridian -> gc_auction at gilded = -42.
  warpTo('veridian');
  ctx.world.reputation.gilded = -42;
  const plotDirect = act('plotRoute', { dest: 'gc_auction' });
  const evsDirect = tick(2);
  assert.equal(plotDirect.ok, false, 'Agent API plotRoute fails closed on direct refused dest');
  assert.equal(plotDirect.token, 'jumpRefused', 'plotRoute refusal token is jumpRefused');
  assert.match(plotDirect.error, /No passage/i, 'plotRoute refusal error cites No passage');
  assert.equal(ctx.world.nav.status, 'blocked', 'world.nav.status is blocked');
  assert.equal(ctx.world.nav.dest, 'gc_auction', 'world.nav.dest preserved');
  assert.deepEqual(ctx.world.nav.path, [], 'blocked route path is empty');
  assert.equal(ctx.world.nav.remaining, 0, 'blocked route remaining is 0');
  assert.equal(ctx.world.nav.autopilot, false, 'blocked route autopilot is false');
  assert.equal(isNavStandingBlocked(ctx), true, 'isNavStandingBlocked true on direct refused');
  assert.match(navStandingBlockedLine(ctx), /refuses inbound jumps/i, 'direct refused line truthful');

  const obsDirect = observe();
  assert.equal(obsDirect.nav.status, 'blocked', 'observe().nav.status is blocked');
  assert.deepEqual(obsDirect.nav.path, [], 'observe().nav.path is empty');
  assert.ok(
    obsDirect.events.some((e) => e.type === 'navRoute' && e.dest === 'gc_auction' && e.status === 'blocked'),
    'observe().events carries navRoute blocked',
  );

  // HUD & Galaxy Chart UI parity on standing-blocked route.
  const navStatusEl = dom.walkDom(document.body).find(
    (n) => typeof n.className === 'string' && n.className.split(/\s+/).includes('rw-nav-readout-status'),
  );
  assert.ok(navStatusEl, 'HUD nav status element present');
  assert.equal(navStatusEl.textContent, 'NO PASSAGE', 'HUD nav status reads NO PASSAGE');

  const chartStatusEl = dom.walkDom(document.body).find(
    (n) => typeof n.className === 'string' && n.className.split(/\s+/).includes('rw-galaxy-plot-status'),
  );
  assert.ok(chartStatusEl, 'Galaxy Chart status element present');
  assert.equal(
    chartStatusEl.textContent,
    'No passage (standing refused).',
    'Galaxy Chart status reads No passage (standing refused).',
  );

  // engageAutopilot refuses standing-blocked route cleanly.
  const engBlocked = act('engageAutopilot');
  assert.equal(engBlocked.ok, false, 'engageAutopilot refuses standing-blocked route');
  assert.equal(engBlocked.token, 'routeRefused', 'engageAutopilot refusal token is routeRefused');
  assert.equal(engBlocked.error, AP_LINES.routeRefused, 'engageAutopilot refusal copy matches AP_LINES.routeRefused');
  assert.equal(ctx.autopilot.engaged, false, 'autopilot remains disengaged');
  void evsDirect;

  // 2c. Refused intermediate hop with no legal alternate: gc_lot7 -> redmarch / hollowreach / veridian at gilded = -27.
  warpTo('gc_lot7');
  ctx.world.reputation.gilded = -27;
  for (const farDest of ['redmarch', 'hollowreach', 'veridian']) {
    const res = act('plotRoute', { dest: farDest });
    tick(1);
    assert.equal(res.ok, false, `gc_lot7 -> ${farDest} fails closed`);
    assert.equal(res.token, 'jumpRefused', `gc_lot7 -> ${farDest} token is jumpRefused`);
    assert.equal(ctx.world.nav.status, 'blocked', `gc_lot7 -> ${farDest} nav.status is blocked`);
    assert.deepEqual(ctx.world.nav.path, [], `gc_lot7 -> ${farDest} nav.path is empty`);
    assert.equal(ctx.world.nav.autopilot, false, `gc_lot7 -> ${farDest} nav.autopilot is false`);
    const eng = act('engageAutopilot');
    assert.equal(eng.ok, false, `gc_lot7 -> ${farDest} engageAutopilot refused`);
    assert.equal(eng.token, 'routeRefused', `gc_lot7 -> ${farDest} engageAutopilot token routeRefused`);
  }

  // 2d. Standing drops AFTER a valid plotRoute: engageAutopilot refuses stale route.
  warpTo('veridian');
  ctx.world.reputation.gilded = 0;
  assert.equal(act('plotRoute', { dest: 'gc_auction' }).ok, true, 'plotRoute veridian -> gc_auction ok at standing 0');
  ctx.world.reputation.gilded = -42;
  assert.equal(apRefuseToken(ctx), 'routeRefused', 'apRefuseToken catches stale standing-refused plotted route');
  const engStale = act('engageAutopilot');
  assert.equal(engStale.ok, false, 'engageAutopilot refuses stale standing-refused route');
  assert.equal(engStale.token, 'routeRefused', 'stale route engage token is routeRefused');
  assert.equal(ctx.autopilot.engaged, false, 'autopilot not engaged on stale refused route');
}

// ---- 3. beginJump standing refusal directly disengages active route autopilot ----
{
  warpTo('veridian');
  ctx.world.reputation.gilded = 0;
  assert.equal(act('plotRoute', { dest: 'gc_auction' }).ok, true, 'plot veridian -> gc_auction at gilded 0');
  assert.equal(act('engageAutopilot').ok, true, 'engage autopilot before standing drops');
  tick(2);
  assert.equal(ctx.autopilot.engaged, true, 'autopilot active');
  assert.equal(ctx.world.nav.autopilot, true, 'nav.autopilot active');

  // Drop standing and invoke jump.update directly (without autopilot.update running first)
  // to verify initJump.beginJump itself cleanly disengages route autopilot.
  ctx.world.reputation.gilded = -42;
  ctx.events = [];
  ctx.emit('jumpRequested', { to: 'gc_auction' });
  const jumpSys = getSystem('jump');
  jumpSys.update(DT);

  assert.equal(ctx.gate.jumping, false, 'beginJump refused jump to gc_auction');
  assert.equal(ctx.autopilot.engaged, false, 'beginJump disengaged ctx.autopilot.engaged');
  assert.equal(ctx.world.nav.autopilot, false, 'beginJump cleared world.nav.autopilot');
  assert.equal(ctx.autopilot.reason, 'jumpRefused', 'beginJump set autopilot.reason to jumpRefused');
  assert.ok(
    ctx.events.some((e) => e.type === 'commLine' && e.text === JUMP_REFUSE_LINE),
    'beginJump emitted No passage. commLine',
  );
  assert.ok(
    ctx.events.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'jumpRefused'),
    'beginJump emitted autopilotDisengaged jumpRefused',
  );
  assert.ok(
    ctx.events.some((e) => e.type === 'commLine' && e.text === AP_LINES.jumpRefused),
    'beginJump emitted AP_LINES.jumpRefused commLine',
  );

  // Flush events through agentApi & hud so observe() sees them.
  getSystem('agentapi').update(DT);
  getSystem('hud').update(DT);
  const obsAfterBeginJump = observe();
  assert.equal(obsAfterBeginJump.autopilot.engaged, false, 'observe().autopilot.engaged false after beginJump refusal');
  assert.equal(obsAfterBeginJump.autopilot.reason, 'jumpRefused', 'observe().autopilot.reason === jumpRefused');
  assert.ok(
    obsAfterBeginJump.events.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'jumpRefused'),
    'observe().events retains autopilotDisengaged jumpRefused',
  );
  ctx.lastEvents = ctx.events;
  ctx.events = [];

  // Second refusal in the SAME visit (gc_auction already in refusedDestThisVisit)
  // must STILL disengage route autopilot cleanly.
  ctx.world.nav.autopilot = true;
  ctx.autopilot.engaged = true;
  ctx.autopilot.mode = 'route';
  ctx.autopilot.reason = '';
  ctx.emit('jumpRequested', { to: 'gc_auction' });
  jumpSys.update(DT);
  assert.equal(ctx.autopilot.engaged, false, 'repeat beginJump refusal in same visit still disengages autopilot');
  assert.equal(ctx.world.nav.autopilot, false, 'repeat beginJump refusal clears nav.autopilot');
  assert.equal(ctx.autopilot.reason, 'jumpRefused', 'repeat beginJump refusal sets reason jumpRefused');
  ctx.events = [];
}

// ---- 4. Active flight standing drop: direct destination & refused intermediate hop never orbit ----
{
  // 4a. Direct destination: veridian -> gc_auction staged inside gate zone, standing drops mid-approach.
  warpTo('veridian');
  ctx.world.reputation.gilded = 0;
  assert.equal(act('plotRoute', { dest: 'gc_auction' }).ok, true, 'plot veridian -> gc_auction');
  assert.equal(act('engageAutopilot').ok, true, 'engage autopilot veridian -> gc_auction');
  stageAtGate('gc_auction', 120);
  tick(2);
  assert.equal(ctx.gate.jumping, false, 'not jumping yet at offset 120');
  assert.equal(ctx.autopilot.engaged, true, 'autopilot flying toward gc_auction gate');

  ctx.world.reputation.gilded = -42;
  const evs4a = tick(120); // 2 full seconds
  assert.equal(ctx.autopilot.engaged, false, 'direct flight disengages instead of orbiting gate zone');
  assert.equal(ctx.world.nav.autopilot, false, 'direct flight clears nav.autopilot');
  assert.equal(ctx.gate.jumping, false, 'direct flight did not enter refused jump');
  assert.equal(observe().autopilot.reason, 'jumpRefused', 'direct flight publishes reason jumpRefused');
  assert.ok(
    evs4a.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'jumpRefused'),
    'direct flight emitted autopilotDisengaged jumpRefused',
  );

  // 4b. Refused intermediate hop: gc_lot7 -> gc_auction -> redmarch, standing drops mid-flight.
  warpTo('gc_lot7');
  ctx.world.reputation.gilded = 0;
  assert.equal(act('plotRoute', { dest: 'redmarch' }).ok, true, 'plot gc_lot7 -> redmarch at gilded 0');
  assert.equal(ctx.world.nav.path[1], 'gc_auction', 'intermediate hop is gc_auction');
  assert.equal(act('engageAutopilot').ok, true, 'engage autopilot gc_lot7 -> redmarch');
  stageAtGate('gc_auction', 120);
  tick(2);
  assert.equal(ctx.gate.jumping, false, 'not jumping yet in gc_lot7 at offset 120');
  assert.equal(ctx.autopilot.engaged, true, 'autopilot flying toward intermediate hop gc_auction');

  ctx.world.reputation.gilded = -27;
  const evs4b = tick(180); // 3 full seconds
  assert.equal(ctx.autopilot.engaged, false, 'intermediate-hop flight disengages instead of orbiting gc_auction');
  assert.equal(ctx.world.nav.autopilot, false, 'intermediate-hop flight clears nav.autopilot');
  assert.equal(ctx.gate.jumping, false, 'intermediate-hop flight did not enter refused jump');
  assert.equal(ctx.world.currentSystem, 'gc_lot7', 'ship stayed in gc_lot7');
  assert.equal(observe().autopilot.reason, 'jumpRefused', 'intermediate-hop publishes reason jumpRefused');
  assert.ok(
    evs4b.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'jumpRefused'),
    'intermediate-hop emitted autopilotDisengaged jumpRefused',
  );
  assert.ok(
    evs4b.some((e) => e.type === 'commLine' && e.text === AP_LINES.jumpRefused),
    'intermediate-hop emitted AP_LINES.jumpRefused commLine',
  );
}

// ---- 5. Multi-hop real jump + recalcOnLoad into standing-blocked route ----
{
  warpTo('freehold');
  ctx.world.reputation.gilded = 0;
  assert.equal(act('plotRoute', { dest: 'gc_auction' }).ok, true, 'plot freehold -> veridian -> gc_auction');
  assert.deepEqual(ctx.world.nav.path, ['freehold', 'veridian', 'gc_auction'], '2-hop path via veridian');
  assert.equal(act('engageAutopilot').ok, true, 'engage autopilot on 2-hop path');
  tick(2);
  assert.equal(ctx.autopilot.engaged, true, 'autopilot engaged on leg 1');

  // Initiate real jump freehold -> veridian; drop gilded standing to -42 during warp
  // so jump.js midpointSwap + same-frame nav.recalcOnLoad encounters the standing lock.
  ctx.emit('jumpRequested', { to: 'veridian' });
  tick(1);
  assert.equal(ctx.gate.jumping, true, 'real jump to veridian started');
  ctx.world.reputation.gilded = -42;

  const evs5 = [];
  for (let i = 0; i < 300; i++) {
    evs5.push(...tick(1));
    if (ctx.world.currentSystem === 'veridian' && !ctx.gate.jumping && !ctx.autopilot.engaged) break;
  }
  assert.equal(ctx.world.currentSystem, 'veridian', 'arrived in intermediate system veridian');
  assert.equal(ctx.world.nav.status, 'blocked', 'recalcOnLoad blocks route upon arrival in veridian');
  assert.deepEqual(ctx.world.nav.path, [], 'recalcOnLoad clears blocked path');
  assert.equal(ctx.world.nav.autopilot, false, 'recalcOnLoad drops nav.autopilot');
  assert.equal(ctx.autopilot.engaged, false, 'autopilot disengaged after blocked recalcOnLoad');
  assert.equal(observe().autopilot.reason, 'jumpRefused', 'observe().autopilot.reason === jumpRefused after recalcOnLoad');
  assert.ok(
    evs5.some((e) => e.type === 'autopilotDisengaged' && e.reason === 'jumpRefused'),
    'emitted autopilotDisengaged jumpRefused after blocked recalcOnLoad',
  );
}

// ---- 6. sanitizeNav / snapshot / restore healing & zero schema bloat ----
{
  // 6a. Stale save with refused intermediate hop heals to alternate detour.
  const healDetourCtx = {
    world: {
      currentSystem: 'hollowreach',
      reputation: { redledger: -30 },
      nav: {
        dest: 'blackstation',
        path: ['hollowreach', 'redmarch', 'blackstation'],
        remaining: 2,
        status: 'plotted',
        autopilot: true,
      },
    },
  };
  sanitizeNav(healDetourCtx);
  assert.equal(healDetourCtx.world.nav.status, 'plotted', 'sanitizeNav heals to legal detour');
  assert.deepEqual(
    healDetourCtx.world.nav.path,
    ['hollowreach', 'lastbeacon', 'uc_gone', 'blackstation'],
    'sanitizeNav detours around refused redmarch',
  );
  assert.equal(healDetourCtx.world.nav.autopilot, false, 'sanitizeNav keeps autopilot false');

  // 6b. Stale save with no legal alternate heals to blocked.
  const healBlockCtx = {
    world: {
      currentSystem: 'gc_lot7',
      reputation: { gilded: -27 },
      nav: {
        dest: 'redmarch',
        path: ['gc_lot7', 'gc_auction', 'redmarch'],
        remaining: 2,
        status: 'plotted',
        autopilot: true,
      },
    },
  };
  sanitizeNav(healBlockCtx);
  assert.equal(healBlockCtx.world.nav.status, 'blocked', 'sanitizeNav blocks stale refused route with no detour');
  assert.deepEqual(healBlockCtx.world.nav.path, [], 'sanitizeNav clears path on blocked route');
  assert.equal(healBlockCtx.world.nav.remaining, 0, 'sanitizeNav zeros remaining on blocked route');
  assert.equal(healBlockCtx.world.nav.autopilot, false, 'sanitizeNav keeps autopilot false on blocked route');

  // 6c. Full snapshot/restore round-trip preserves exact 5-key nav schema.
  warpTo('gc_lot7');
  ctx.world.reputation.gilded = -27;
  plotRoute(ctx, 'redmarch');
  const snap = snapshot(ctx);
  assert.deepEqual(
    Object.keys(snap.world.nav).sort(),
    ['autopilot', 'dest', 'path', 'remaining', 'status'],
    'world.nav keeps exact 5 persisted keys (0 new fields)',
  );
  restore(ctx, snap);
  assert.equal(ctx.world.nav.status, 'blocked', 'restore preserves standing-blocked nav status');
  assert.equal(ctx.world.nav.autopilot, false, 'restore keeps nav.autopilot false');
  assert.equal(isNavStandingBlocked(ctx), true, 'derived standing-blocked status survives restore');

  // Confirm AP_LINES helpers & zero unexpected WORLD_FIELDS / EVENT_TYPES additions.
  assert.equal(apLine('jumpRefused'), AP_LINES.jumpRefused, 'apLine(jumpRefused) resolves');
  assert.equal(apLine('routeRefused'), AP_LINES.routeRefused, 'apLine(routeRefused) resolves');
  assert.equal(destJumpRefused('gc_auction', { gilded: -26 }), true, 'destJumpRefused sanity');
  assert.ok(WORLD_FIELDS.includes('nav'), 'WORLD_FIELDS retains nav');
  assert.ok(!WORLD_FIELDS.includes('jumpRefused'), 'no jumpRefused key added to WORLD_FIELDS');
  assert.ok(EVENT_TYPES.includes('autopilotDisengaged'), 'EVENT_TYPES retains autopilotDisengaged');
  assert.ok(!EVENT_TYPES.includes('jumpRefused'), 'no jumpRefused event added to EVENT_TYPES');
}

console.log('PASS issue-494 standing-aware plotRoute & destJumpRefused autopilot disengage');
