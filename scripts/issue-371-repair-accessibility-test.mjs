/**
 * Issue #371 — starter-hull repair floor + per-station pricing disparity locks
 * a broke career out of repairs.
 *
 * In the #333 salvager playtest:
 *   1. After a pirate ambush stripped shields on approach to Freehold Landing,
 *      docking froze tickShipState while screen was 37.604 and shell was 0
 *      (with hull 85.199, engine 70.397). Because unregenerated shields were
 *      bundled into repairCost(), Freehold Landing quoted 191 UU (40 hull +
 *      54 engine + 90 shell + 3 screen = 187 at Veridian vs 191 before screen
 *      finished recharging) and hard-refused repairAll at 159 UU aboard with
 *      token: 'uu' ("Not enough UU for the yard.").
 *   2. After flying to Veridian Spire, shell and screen regenerated in transit
 *      (and across two earlier 15 UU + 33 UU screen-only bills), so Veridian
 *      Spire repaired the remaining hull + engine damage for 94 UU (40 + 54).
 *
 * Contract verified here:
 *   - Berth umbilical restores regenerating shield layers (screen & shell) to
 *     their maxima on dock, so a ship berthing right after combat is not
 *     billed 90+ UU for unregenerated shields and identical hull/engine damage
 *     is quoted identically at Freehold Landing and Veridian Spire (94 UU for
 *     hull 85.199 / engine 70.397).
 *   - When a starter (light) hull has less than the full multi-channel yard
 *     quote in credits (e.g. 80 UU against a 94 UU hull+engine bill, or 159 UU
 *     against a 187 UU bundled bill), repairAll spends available credits on
 *     affordable structural repairs in priority order (hull -> engine ->
 *     shell -> screen) instead of locking the pilot out of repairs.
 *   - When credits cannot buy even 1 point of repair (e.g. 0 UU or 2 UU on a
 *     light hull where 1 point of hull costs 3 UU), repairAll still refuses
 *     with token: 'uu' ("Not enough UU for the yard.").
 *   - Larger capital hulls (e.g. freighter) preserve #208's all-or-nothing
 *     refit contract when 1 UU short of the quote.
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS, SHIP_CLASSES, DEFENSE } from '../src/game/state.js';
import { tickPrices, applyEventPressure } from '../src/game/market.js';
import { initAgentApi } from '../src/systems/agent-api.js';

seedBootRandom(371);
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([name]) => name === 'station')[1];

for (const n of dom.walkDom(document.body)) {
  if (n.dataset?.titleAction === 'new') {
    n.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.agent.optIn = true;
initAgentApi(ctx);
const api = window.rimward;
const observe = () => api.observe();
const act = (name, args = {}) => api.act({ v: 2, name, args });

let checks = 0;
const check = (label, fn) => {
  fn();
  checks++;
  console.log('PASS', label);
};

function resetPlayerLight() {
  const cls = SHIP_CLASSES.light;
  const screenMax = Math.round(cls.shield * DEFENSE.screenFraction);
  const p = ctx.player;
  p.classKey = 'light';
  p.hullMax = cls.hull;
  p.screenMax = screenMax;
  p.shellMax = cls.shield - screenMax;
  p.engineMax = cls.engine;
  p.hull = p.hullMax;
  p.screen = p.screenMax;
  p.shell = p.shellMax;
  p.engine = p.engineMax;
  p.engineOut = false;
  p.disabled = false;
  ctx.world.epics = {};
  ctx.station.keeperComp = false;
}

function dockAt(id) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.combat = false;
  const from = ctx.world.currentSystem;
  ctx.world.currentSystem = id;
  applyEventPressure(ctx, 'clear', id);
  if (from !== id) {
    ctx.lastEvents = [{ type: 'systemLoaded', from, to: id }];
    tickPrices(ctx, 0);
    station.update(1 / 60);
    ctx.lastEvents = [];
  }
  const p = SYSTEMS[id].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  for (let i = 0; i < 3; i++) {
    station.update(1 / 60);
    ctx.input.dockPressed = false;
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  assert.equal(ctx.flags.docked, true, 'docked at ' + id);
}

// 1. Reproduce the exact #333 ambush damage state on approach to Freehold Landing:
//    hull 85.19866666656728, engine 70.39733333313457, shell 0, screen 37.60433333327368,
//    credits 159 UU. Docking recharges screen & shell via the berth umbilical so
//    only structural hull & engine damage (40 + 54 = 94 UU) is billed.
resetPlayerLight();
ctx.player.hull = 85.19866666656728;
ctx.player.engine = 70.39733333313457;
ctx.player.shell = 0;
ctx.player.screen = 37.60433333327368;
ctx.world.credits = 159;
dockAt('freehold');

check('docking after combat restores regenerating screen and shell layers to max', () => {
  assert.equal(ctx.player.screen, ctx.player.screenMax);
  assert.equal(ctx.player.shell, ctx.player.shellMax);
  assert.equal(ctx.player.hull, 85.19866666656728);
  assert.equal(ctx.player.engine, 70.39733333313457);
});

const openFreehold = act('openService', { id: 'repair' });
check('openService repair at Freehold Landing succeeds and quotes 94 UU (40 hull + 54 engine)', () => {
  assert.equal(openFreehold.ok, true);
  const view = observe().station.view;
  const rows = view.rows.map((r) => r.text);
  assert.ok(rows.includes('hull — 15 integrity down · 40 UU'), 'hull quote 40 UU: ' + JSON.stringify(rows));
  assert.ok(rows.includes('engine — 30 integrity down · 54 UU'), 'engine quote 54 UU: ' + JSON.stringify(rows));
  assert.ok(!rows.some((t) => t.startsWith('screen —')), 'no screen charge on dock');
  assert.ok(!rows.some((t) => t.startsWith('shell —')), 'no shell charge on dock');
  assert.ok(rows.includes('Yard total: 94 UU.'), 'total 94 UU: ' + JSON.stringify(rows));
});

// 2. Compare Veridian Spire quote for the exact same damage: identical 94 UU quote.
resetPlayerLight();
ctx.player.hull = 85.19866666656728;
ctx.player.engine = 70.39733333313457;
ctx.player.shell = 12;
ctx.player.screen = 4;
ctx.world.credits = 159;
dockAt('veridian');
act('openService', { id: 'repair' });

check('Veridian Spire and Freehold Landing quote identical 94 UU for the same hull+engine damage', () => {
  const view = observe().station.view;
  const rows = view.rows.map((r) => r.text);
  assert.ok(rows.includes('hull — 15 integrity down · 40 UU'));
  assert.ok(rows.includes('engine — 30 integrity down · 54 UU'));
  assert.ok(rows.includes('Yard total: 94 UU.'));
});

// 3. At Freehold Landing with 159 UU aboard and the #333 hull 85.199 / engine 70.397
//    damage, repairAll now succeeds for 94 UU (leaving 65 UU) instead of refusing
//    with token: 'uu'.
dockAt('freehold');
ctx.player.hull = 85.19866666656728;
ctx.player.engine = 70.39733333313457;
ctx.world.credits = 159;
act('openService', { id: 'repair' });
const rep333 = act('repairAll', {});

check('#333 Freehold Landing repair at 159 UU aboard succeeds for 94 UU (159 -> 65 UU)', () => {
  assert.equal(rep333.ok, true);
  assert.equal(ctx.world.credits, 65);
  assert.equal(ctx.player.hull, 100);
  assert.equal(ctx.player.engine, 100);
});

// 4. Low-credit starter hull partial repair: when a starter (light) captain has
//    fewer credits than the full multi-channel quote (e.g. 60 UU against a 94 UU
//    hull+engine quote), repairAll spends available funds on hull first (40 UU
//    to restore all 15 hull points) and applies the remaining 20 UU to engine
//    (restoring 11 engine points for 20 UU) instead of hard-locking the captain out.
resetPlayerLight();
ctx.player.hull = 85.19866666656728;
ctx.player.engine = 70.39733333313457;
ctx.player.engineOut = true;
ctx.player.disabled = true;
ctx.world.credits = 60;
act('openService', { id: 'repair' });
const partialRes = act('repairAll', {});

check('starter hull with partial funds (60 UU vs 94 UU quote) patches hull to 100 and partial engine', () => {
  assert.equal(partialRes.ok, true);
  assert.equal(ctx.player.hull, 100, 'hull prioritized and fully restored');
  assert.ok(ctx.player.engine > 81 && ctx.player.engine < 82, 'engine partially restored by 11 pts: ' + ctx.player.engine);
  assert.equal(ctx.world.credits, 0, 'all 60 UU spent (40 hull + 20 engine)');
  assert.equal(ctx.player.disabled, false);
  assert.equal(ctx.player.engineOut, false);
  const view = observe().station.view;
  assert.match(view.notice, /Yard crews patch what your purse covers \(60 UU\)\./);
});

// 5. Partial hull-only patch when credits are below the hull line item itself:
//    hull at 58 (42 missing, full hull cost = ceil(42 * 2.7) = 114 UU), pilot has
//    only 30 UU. 11 hull points cost ceil(11 * 2.7) = 30 UU -> hull rises 58 -> 69.
resetPlayerLight();
ctx.player.hull = 58;
ctx.world.credits = 30;
act('openService', { id: 'repair' });
const partialHull = act('repairAll', {});

check('starter hull with 30 UU against a 114 UU hull bill patches 11 hull points (58 -> 69)', () => {
  assert.equal(partialHull.ok, true);
  assert.equal(ctx.player.hull, 69);
  assert.equal(ctx.world.credits, 0);
});

// 6. Broke refusal contract preserved: when credits cannot buy even 1 point of
//    repair (e.g. 2 UU when 1 point of light hull costs ceil(1 * 0.9 * 3) = 3 UU),
//    repairAll refuses with token: 'uu' and "Not enough UU for the yard."
resetPlayerLight();
ctx.player.hull = 85;
ctx.world.credits = 2;
act('openService', { id: 'repair' });
const brokeRefusal = act('repairAll', {});

check('starter hull with < 1 point of repair funds (2 UU) refuses with token uu', () => {
  assert.equal(brokeRefusal.ok, false);
  assert.equal(brokeRefusal.token, 'uu');
  assert.match(brokeRefusal.error, /Not enough UU for the yard\./);
  assert.equal(ctx.world.credits, 2);
  assert.equal(ctx.player.hull, 85);
});

// 7. Capital-hull all-or-nothing contract (#208) is preserved: a freighter 1 UU
//    short of its full quote is refused whole.
{
  const cls = SHIP_CLASSES.freighter;
  const screenMax = Math.round(cls.shield * DEFENSE.screenFraction);
  ctx.player.classKey = 'freighter';
  ctx.player.hullMax = cls.hull;
  ctx.player.screenMax = screenMax;
  ctx.player.shellMax = cls.shield - screenMax;
  ctx.player.engineMax = cls.engine;
  ctx.player.hull = cls.hull * 0.38;
  ctx.player.engine = cls.engine * 0.30;
  ctx.player.screen = screenMax;
  ctx.player.shell = cls.shield - screenMax;
  act('openService', { id: 'repair' });
  const view = observe().station.view;
  const totalRow = view.rows.map((r) => /^Yard total: (\d+) UU\.$/.exec(r.text)).find(Boolean);
  const quoteTotal = Number(totalRow[1]);
  ctx.world.credits = quoteTotal - 1;
  const capRefusal = act('repairAll', {});
  check('freighter 1 UU short of quote is refused whole per #208', () => {
    assert.equal(capRefusal.ok, false);
    assert.equal(capRefusal.token, 'uu');
    assert.equal(ctx.world.credits, quoteTotal - 1);
  });
}

resetPlayerLight();
console.log('ISSUE 371 REPAIR ACCESSIBILITY PASS (' + checks + ' checks)');
await import('./issue-208-repair-balance-test.mjs');
