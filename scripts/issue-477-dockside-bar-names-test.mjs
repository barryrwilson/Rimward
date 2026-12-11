/**
 * Issue #477 — Distinct lore-fitting dockside bar names across all 12 FACTIONS
 * and all authored hubs instead of reusing "THE SODIUM LAMP" everywhere outside
 * Veridian Reach.
 *
 * Verifies:
 *  - `veridian` keeps `THE GLASS CONCOURSE` and `freehold` keeps `THE SODIUM LAMP`.
 *  - Every authored system, named hub, and all 12 FACTIONS resolve distinct,
 *    non-empty, deterministic, prototype-safe bar names with 0 `Math.random()`.
 *  - Live `renderBar` DOM `.screen-sub` and `observe().station` headings match
 *    across authored hubs and faction docks while keeping existing bar copy intact.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-477-dockside-bar-names-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems, makeTick } from './lib/boot-harness.mjs';
import { SYSTEMS, FACTIONS } from '../src/game/state.js';
import { AUTHORED_SYSTEMS } from '../src/game/authored-systems.js';
import {
  BAR_NAMES_BY_SYSTEM,
  BAR_NAMES_BY_FACTION,
  docksideBarName,
} from '../src/systems/station.js';

const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => { consoleErrors.push(args.map(String).join(' ')); origConsoleError(...args); };

seedBootRandom();
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];

const dt = 1 / 60;
let frame = 0;
let updateErrors = 0;
const tick = makeTick(ctx, systems, {
  get frame() { return frame; },
  set frame(v) { frame = v; },
}, dt, (e, frameNo, label) => {
  updateErrors++;
  console.log(`UPDATE ERR frame ${frameNo} (${label}): ${e.message}`);
});

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };
const nodes = () => [...dom.walkDom(document.body)];
const observe = () => window.rimward.observe();

function dock(id) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.world.currentSystem = id;
  ctx.lastEvents = [{ type: 'systemLoaded', to: id }];
  world.update(0);
  const p = ctx.systems[id].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, 'docked at ' + id);
}

// Fresh boot: title -> new -> Freehold Greenhand.
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;

// 1. Frozen lookup tables, preserved freehold/veridian pins, 100% distinctness, prototype safety, zero RNG.
check('1 docksideBarName preserves freehold/veridian, covers all 12 factions & authored hubs distinctly, prototype-safe, 0 RNG', () => {
  assert.equal(Object.isFrozen(BAR_NAMES_BY_SYSTEM), true);
  assert.equal(Object.isFrozen(BAR_NAMES_BY_FACTION), true);

  const prevRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls++; return prevRandom(); };
  try {
    // Required preserved names.
    assert.equal(docksideBarName('freehold', 'freehold'), 'THE SODIUM LAMP');
    assert.equal(docksideBarName('veridian', 'veridian'), 'THE GLASS CONCOURSE');

    // Every authored system and named hub has an explicit distinct bar name.
    const requiredSystems = [
      ...Object.keys(AUTHORED_SYSTEMS),
      'lastbeacon', 'as_census', 'as_archive', 'fx_bastion', 'gc_auction', 'blackstation', 'stolenwomb',
    ];
    for (const sysId of requiredSystems) {
      assert.ok(Object.hasOwn(BAR_NAMES_BY_SYSTEM, sysId), `BAR_NAMES_BY_SYSTEM covers ${sysId}`);
      const name = docksideBarName(sysId, SYSTEMS[sysId]?.faction);
      assert.equal(typeof name, 'string');
      assert.ok(name.trim().length >= 5 && name === name.toUpperCase(), `clean uppercase bar name for ${sysId}: ${name}`);
      if (sysId !== 'freehold') assert.notEqual(name, 'THE SODIUM LAMP', `${sysId} does not reuse THE SODIUM LAMP`);
      if (sysId !== 'veridian') assert.notEqual(name, 'THE GLASS CONCOURSE', `${sysId} does not reuse THE GLASS CONCOURSE`);
    }

    // All 12 FACTIONS have explicit, mutually distinct bar names.
    const factionKeys = Object.keys(FACTIONS);
    assert.equal(factionKeys.length, 12);
    const factionNames = new Set();
    for (const fac of factionKeys) {
      assert.ok(Object.hasOwn(BAR_NAMES_BY_FACTION, fac), `BAR_NAMES_BY_FACTION covers ${fac}`);
      const name = docksideBarName(null, fac);
      assert.equal(typeof name, 'string');
      assert.ok(name.trim().length >= 5 && name === name.toUpperCase(), `clean uppercase bar name for faction ${fac}: ${name}`);
      assert.equal(factionNames.has(name), false, `duplicate faction bar name: ${name}`);
      factionNames.add(name);
    }

    // Combined uniqueness across every system override, faction default, and fallback.
    const fallback = docksideBarName(null, null);
    assert.ok(typeof fallback === 'string' && fallback.length >= 5);
    const allNames = [
      ...Object.values(BAR_NAMES_BY_SYSTEM),
      ...Object.values(BAR_NAMES_BY_FACTION),
      fallback,
    ];
    assert.equal(new Set(allNames).size, allNames.length,
      `all bar names are mutually distinct (${new Set(allNames).size}/${allNames.length})`);

    // Every stationed system in the 101-system galaxy resolves cleanly; only freehold gets THE SODIUM LAMP.
    for (const [sysId, def] of Object.entries(SYSTEMS)) {
      if (!def?.station) continue;
      const name = docksideBarName(sysId, def.faction);
      assert.ok(typeof name === 'string' && name.trim().length >= 5, `${sysId} resolves non-empty bar name`);
      assert.equal(docksideBarName(sysId), name, `${sysId} resolves identically when faction arg is omitted`);
      if (sysId !== 'freehold') {
        assert.notEqual(name, 'THE SODIUM LAMP', `${sysId} does not reuse THE SODIUM LAMP`);
      }
    }

    // Prototype safety & determinism on hostile keys.
    for (const bad of ['__proto__', 'constructor', 'toString', 'valueOf', '', null, undefined, 42, {}]) {
      assert.equal(docksideBarName(bad, bad), fallback, `hostile input ${String(bad)} returns safe fallback`);
    }
  } finally {
    Math.random = prevRandom;
  }
  assert.equal(rngCalls, 0, 'docksideBarName uses 0 Math.random draws');
});

// 2. Live renderBar DOM & Agent API view across authored hubs and non-authored faction docks.
check('2 live renderBar DOM and observe().station display distinct bar headings across authored hubs and factions', () => {
  const sampleSystems = [
    'freehold',
    'veridian',
    'redmarch',
    'hollowreach',
    'hush',
    'verge',
    'veil',
    'lastbeacon',
    'as_census',
    'as_archive',
  ];
  // Add one non-authored generated dock per faction (where one exists) to verify faction fallback live.
  for (const fac of Object.keys(FACTIONS)) {
    const gen = Object.keys(SYSTEMS).find((id) => !Object.hasOwn(BAR_NAMES_BY_SYSTEM, id)
      && SYSTEMS[id]?.faction === fac && SYSTEMS[id]?.station);
    if (gen) sampleSystems.push(gen);
  }

  const seenHeadings = new Map();
  for (const sysId of sampleSystems) {
    dock(sysId);
    ctx.stationDesk.selectService('bar');
    tick(2, `bar at ${sysId}`);
    const wantName = docksideBarName(sysId, SYSTEMS[sysId].faction);
    const wantHeading = `${wantName} — dockside bar`;

    const sub = nodes().find((n) => n.className === 'screen-sub');
    assert.ok(sub, `screen-sub rendered at ${sysId}`);
    assert.equal(String(sub.textContent), wantHeading, `DOM heading matches at ${sysId}`);

    const hint = nodes().find((n) => n.className === 'bar-hint');
    assert.ok(hint && String(hint.textContent).trim().length > 10, `bar-hint preserved at ${sysId}`);
    const buyBtn = nodes().find((n) => n.tagName === 'BUTTON' && /Buy a round/.test(String(n.textContent)));
    assert.ok(buyBtn, `Buy a round button preserved at ${sysId}`);

    const view = observe().station?.view;
    assert.equal(view?.service, 'bar');
    assert.ok(view.rows.some((r) => String(r.text).includes(wantHeading)),
      `observe().station.view includes heading at ${sysId}: ${JSON.stringify(view.rows)}`);

    seenHeadings.set(sysId, wantName);
  }

  // Confirm the 7 playtest systems from #477 all have 7 mutually distinct names.
  const playtestSeven = ['veridian', 'freehold', 'redmarch', 'hollowreach', 'hush', 'verge', 'lastbeacon'];
  const sevenNames = playtestSeven.map((id) => seenHeadings.get(id));
  assert.equal(new Set(sevenNames).size, 7, `all 7 playtest systems have distinct bar names: ${JSON.stringify(sevenNames)}`);
  assert.equal(seenHeadings.get('veridian'), 'THE GLASS CONCOURSE');
  assert.equal(seenHeadings.get('freehold'), 'THE SODIUM LAMP');
});

console.error = origConsoleError;
assert.equal(updateErrors, 0, `0 update errors (got ${updateErrors})`);
assert.equal(consoleErrors.length, 0, `0 console errors: ${JSON.stringify(consoleErrors)}`);
console.log(`ISSUE #477 PASS (${checks} checks, 0 update/console errors)`);
