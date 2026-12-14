/**
 * Issue #495 — Gilded Chain self-trafficking refusal and Fear >= 50 patrol
 * exemption (preventing Marked pirates from locking out the sole hostage desk).
 *
 * Verifies:
 *  1. `trafficking.js` (`isTrafficEligible`, `trafficLots`, `applySurvivorSale`):
 *     - Refuses `faction === 'gilded'` for BOTH `source: 'playerKill'` and
 *       `source: 'other'` (matching `unknowables`), returning `null` with 0 UU,
 *       0 rep penalty, 0 fear bump, 0 cargo mutation, and 0 `survivorSold` events.
 *     - Keeps all 10 non-Gilded, non-Unknowables factions eligible (`160` / `240 UU`,
 *       `+2` Gilded standing, `0` / `-8` victim standing).
 *     - Prototype-safe and draws 0 `Math.random()`.
 *  2. `npc.js` (`isLawfulPatrolFaction`, `mayHuntPlayer`):
 *     - `'gilded'` is exempt from `ECON.fear.lawfulClosesAt` (`50`) patrol
 *       hostility (alongside `redledger`, `hollow`, `independent`, `unknowables`).
 *     - In `gc_auction` and `gc_lot7` at `fear = 50` and `fear = 100` with
 *       standing `> -10`, unscratched Gilded patrols stay non-hostile and never
 *       attack the player across live AI ticks.
 *     - Gilded patrols STILL hunt when `gilded` standing `<= -10` or when
 *       scratched by the player (`isScratched && lastAttacker === 'player'`).
 *     - All 7 lawful police factions (`freehold`, `veridian`, `assembly`,
 *       `ferrous`, `lamplighter`, `congregation`, `beautiful`) still hunt at
 *       `fear >= 50` (`#382` parity).
 *  3. End-to-end `gc_auction` People desk & Hold Manifest parity at `Fear = 100`:
 *     - Mixed hold (`2 gilded playerKill` + `2 veridian playerKill`): Dock Home
 *       badge reads `Return · Transfer (2)`, Hold Manifest guides Gilded crew to
 *       Return and explicitly notes the transfer desk does not accept Chain
 *       citizens (obeying §2 forbidden-word tone), People desk offers ONLY the
 *       Veridian lot to the Chain, transferring Veridian credits `+480 UU` &
 *       `+4` Gilded rep, remaining Gilded lot shows `"The desk will not take them."`,
 *       and `Return survivors` returns the 2 Gilded crew for `+2` Gilded rep
 *       (net `+6` Gilded standing, never self-locked below `-25`).
 *     - Non-Gilded dock (`freehold`) holding ONLY `gilded` survivors points
 *       solely to their home dock (not the transfer desk).
 *  4. Zero new `WORLD_FIELDS`, zero new `EVENT_TYPES`.
 *
 * Run: npm run test:gilded-self-lock
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { ECON, FACTIONS, SYSTEMS } from '../src/game/state.js';
import {
  isTrafficEligible,
  trafficLots,
  applySurvivorSale,
  TRAFFIC_LIST_UU,
} from '../src/game/trafficking.js';
import { isLawfulPatrolFaction, mayHuntPlayer } from '../src/systems/npc.js';
import { destJumpRefused } from '../src/game/jump.js';
import { buildHoldManifest } from '../src/game/cargo-manifest.js';
import { WORLD_FIELDS } from '../src/game/save.js';
import { EVENT_TYPES } from '../src/game/agent-schema.js';
import { applyEventPressure, tickPrices } from '../src/game/market.js';

const FORBIDDEN_UI_RE = /\b(slave|slaves|meat|stock|bargain|special|debug)\b|:\)/i;

let rngDraws = 0;
let seed = 49507;
Math.random = () => {
  rngDraws++;
  return ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
};

// ---- 1. Pure trafficking & patrol faction classification invariants ----
{
  const drawsBefore = rngDraws;

  // Gilded Chain self-trafficking refused for both playerKill and other.
  assert.equal(
    isTrafficEligible({ commodity: 'survivor', units: 3, faction: 'gilded', source: 'playerKill' }, 20),
    false,
    'gilded playerKill survivors are not traffic-eligible',
  );
  assert.equal(
    isTrafficEligible({ commodity: 'survivor', units: 3, faction: 'gilded', source: 'other' }, 20),
    false,
    'gilded other survivors are not traffic-eligible',
  );
  assert.equal(
    isTrafficEligible({ commodity: 'survivor', units: 2, faction: 'unknowables', source: 'other' }, 20),
    false,
    'unknowables remain ineligible',
  );

  for (const fac of Object.keys(FACTIONS)) {
    const expected = fac !== 'unknowables' && fac !== 'gilded';
    assert.equal(
      isTrafficEligible({ commodity: 'survivor', units: 1, faction: fac, source: 'playerKill' }, 20),
      expected,
      `isTrafficEligible(${fac}, playerKill) === ${expected}`,
    );
    assert.equal(
      isTrafficEligible({ commodity: 'survivor', units: 1, faction: fac, source: 'other' }, 20),
      expected,
      `isTrafficEligible(${fac}, other) === ${expected}`,
    );
  }

  // Prototype-polluted / reserved keys fail closed.
  assert.equal(isTrafficEligible({ commodity: 'survivor', units: 1, faction: '__proto__', source: 'playerKill' }, 20), false);
  assert.equal(isTrafficEligible({ commodity: 'survivor', units: 1, faction: 'constructor', source: 'other' }, 20), false);

  // Direct applySurvivorSale refuses gilded lots with zero state mutation.
  const emitted = [];
  const saleCtx = {
    cargoCapacity: 20,
    cargo: [
      { commodity: 'survivor', units: 2, faction: 'gilded', source: 'playerKill' },
      { commodity: 'survivor', units: 1, faction: 'gilded', source: 'other' },
      { commodity: 'survivor', units: 1, faction: 'veridian', source: 'playerKill' },
    ],
    world: {
      credits: 1000,
      fear: 60,
      reputation: { gilded: 0, veridian: 0 },
      milestones: [],
    },
    emit(type, data) { emitted.push({ type, ...data }); },
  };
  assert.equal(trafficLots(saleCtx).length, 1, 'trafficLots lists only non-gilded veridian lot');
  assert.equal(trafficLots(saleCtx)[0].faction, 'veridian');

  assert.equal(applySurvivorSale(saleCtx, 'gilded', 'playerKill', 'gilded'), null, 'applySurvivorSale refuses gilded playerKill');
  assert.equal(applySurvivorSale(saleCtx, 'gilded', 'other', 'gilded'), null, 'applySurvivorSale refuses gilded other');
  assert.equal(saleCtx.world.credits, 1000, 'refused self-sale pays 0 UU');
  assert.equal(saleCtx.world.reputation.gilded, 0, 'refused self-sale applies 0 gilded rep delta (no -6 trap)');
  assert.equal(saleCtx.world.fear, 60, 'refused self-sale leaves fear unchanged');
  assert.equal(saleCtx.cargo.length, 3, 'refused self-sale leaves cargo intact');
  assert.equal(emitted.length, 0, 'refused self-sale emits 0 events');

  // Non-gilded lot still sells cleanly.
  const sold = applySurvivorSale(saleCtx, 'veridian', 'playerKill', 'gilded');
  assert.ok(sold, 'veridian playerKill transfers cleanly at gilded dock');
  assert.equal(sold.credits, TRAFFIC_LIST_UU.playerKill, 'veridian playerKill pays 240 UU');
  assert.equal(saleCtx.world.credits, 1000 + TRAFFIC_LIST_UU.playerKill);
  assert.equal(saleCtx.world.reputation.gilded, 2, 'buyer bonus +2 gilded rep');
  assert.equal(saleCtx.world.reputation.veridian, -8, 'victim penalty -8 veridian rep');
  assert.equal(saleCtx.cargo.length, 2, 'only veridian lot removed; gilded survivors remain for Return');

  // Patrol faction classification: gilded exempt alongside redledger/hollow/independent/unknowables.
  const exempt = ['gilded', 'redledger', 'hollow', 'independent', 'unknowables'];
  const lawful = ['freehold', 'veridian', 'assembly', 'ferrous', 'lamplighter', 'congregation', 'beautiful'];
  for (const fac of exempt) {
    assert.equal(isLawfulPatrolFaction(fac), false, `${fac} is exempt from lawfulClosesAt police hunt`);
  }
  for (const fac of lawful) {
    assert.equal(isLawfulPatrolFaction(fac), true, `${fac} remains a lawful patrol faction`);
  }
  assert.equal(isLawfulPatrolFaction('__proto__'), false, 'reserved key fails closed');
  assert.equal(isLawfulPatrolFaction(''), false, 'empty faction fails closed');

  assert.equal(rngDraws, drawsBefore, 'pure trafficking & patrol classification draw 0 Math.random()');
}

// ---- Boot full game systems ----
seedBootRandom(495);
const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const ENCOUNTER = systems.filter(([n]) => ['npc', 'hail', 'world', 'station'].includes(n));

for (const el of [...dom.walkDom(document.body)]) {
  if (el.dataset?.titleAction === 'new') { el.click(); break; }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.docked = false;

const DT = 1 / 60;
function step(frames = 1) {
  const out = [];
  for (let i = 0; i < frames; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, sys] of ENCOUNTER) sys.update?.(DT, ctx);
    out.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  return out;
}

function clearShips() {
  for (const live of [...ctx.ships]) binds.removeLiveShip(ctx, live);
  ctx.ships.length = 0;
}

let seq = 0;
async function spawnPatrol(faction, dist = 260) {
  seq++;
  await binds.primeShipAsset(faction, 'heavy', 'patrol');
  const rec = {
    id: `rec-495-${seq}`,
    name: `${faction}-patrol-${seq}`,
    faction,
    role: 'patrol',
    classKey: 'heavy',
    resolve: 75,
    personality: 0,
    system: ctx.world.currentSystem,
    state: 'enroute',
    cargo: [],
  };
  const pos = new THREE.Vector3(6000, 6000 + dist, 6000);
  const live = binds.spawnLiveShip(ctx, rec, pos);
  live.ai.demandSent = true;
  if (!ctx.ships.includes(live)) ctx.ships.push(live);
  return live;
}

function dockAt(sysId) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.combat = false;
  ctx.flags.paused = false;
  const from = ctx.world.currentSystem;
  ctx.world.currentSystem = sysId;
  applyEventPressure(ctx, 'clear', sysId);
  if (from !== sysId) {
    ctx.lastEvents = [{ type: 'systemLoaded', from, to: sysId }];
    tickPrices(ctx, 0);
    station.update(DT);
    ctx.lastEvents = [];
  }
  const p = SYSTEMS[sysId].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  for (let i = 0; i < 3; i++) {
    station.update(DT);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

const nodes = () => [...dom.walkDom(document.body)];
const buttons = () => nodes().filter((n) => n.tagName === 'BUTTON');
const byClass = (cls) => nodes().filter((n) => String(n.className || '').split(' ').includes(cls));

// ---- 2. High-Fear Gilded patrols stay peaceful in gc_auction & gc_lot7 ----
{
  ctx.ship.object.position.set(6000, 6000, 6000);
  ctx.ship.object.quaternion.identity();

  for (const sysId of ['gc_auction', 'gc_lot7']) {
    clearShips();
    ctx.world.currentSystem = sysId;
    ctx.world.reputation = { gilded: 0, freehold: 0, veridian: 0 };
    const patrol = await spawnPatrol('gilded', 260);

    ctx.world.fear = ECON.fear.lawfulClosesAt; // 50
    assert.equal(mayHuntPlayer(ctx, patrol), false, `${sysId}: Gilded patrol does not hunt at fear 50`);

    ctx.world.fear = 100;
    assert.equal(mayHuntPlayer(ctx, patrol), false, `${sysId}: Gilded patrol does not hunt at fear 100 with standing 0`);

    ctx.world.reputation.gilded = -9;
    assert.equal(mayHuntPlayer(ctx, patrol), false, `${sysId}: Gilded patrol does not hunt at fear 100 with standing -9`);

    // Live AI ticks at Fear 100 must NOT turn the Gilded patrol hostile or fire at player.
    ctx.world.reputation.gilded = 0;
    const evs = step(120); // 2 full seconds
    assert.notEqual(patrol.ai.target, 'player', `${sysId}: Gilded patrol never targets player at fear 100`);
    assert.equal(
      evs.some((e) => e.type === 'npcFire' && e.target === 'player'),
      false,
      `${sysId}: Gilded patrol never fires at player at fear 100`,
    );
    assert.equal(ctx.world.reputation.gilded, 0, `${sysId}: Gilded standing untouched`);
    assert.equal(destJumpRefused('gc_auction', ctx.world.reputation), false, 'gc_auction gate stays open');

    // Standing <= -10 (HOSTILE_STANDING) DOES make Gilded patrol hunt.
    ctx.world.reputation.gilded = -10;
    assert.equal(mayHuntPlayer(ctx, patrol), true, `${sysId}: Gilded patrol hunts when standing <= -10`);

    // Direct player attack (scratched + lastAttacker === 'player') DOES provoke Gilded patrol.
    ctx.world.reputation.gilded = 0;
    patrol.state.hull = patrol.state.hullMax - 10;
    patrol.ai.lastAttacker = 'player';
    assert.equal(mayHuntPlayer(ctx, patrol), true, `${sysId}: scratched Gilded patrol defends itself against player`);
  }

  // Contrast: lawful patrol in Freehold STILL hunts at fear >= 50 (#382 parity).
  clearShips();
  ctx.world.currentSystem = 'freehold';
  ctx.world.fear = ECON.fear.lawfulClosesAt;
  ctx.world.reputation = { freehold: 10, gilded: 0 };
  const fhPatrol = await spawnPatrol('freehold', 260);
  assert.equal(mayHuntPlayer(ctx, fhPatrol), true, 'Freehold lawful patrol still hunts at fear 50');
  clearShips();
}

// ---- 3. End-to-end gc_auction People desk & Hold Manifest at Fear 100 ----
{
  dockAt('gc_auction');
  ctx.world.credits = 1000;
  ctx.world.fear = 100;
  ctx.world.reputation.gilded = 0;
  ctx.world.reputation.veridian = 0;
  ctx.cargoCapacity = 40;
  ctx.cargo.splice(
    0,
    ctx.cargo.length,
    { commodity: 'survivor', units: 2, faction: 'gilded', source: 'playerKill' },
    { commodity: 'survivor', units: 2, faction: 'veridian', source: 'playerKill' },
  );
  // Redraw Dock Home with populated cargo
  ctx.stationDesk.undock();
  dockAt('gc_auction');

  const peopleBtn = buttons().find((b) => b.textContent === '7 — People');
  assert.ok(peopleBtn, '7 — People present');
  assert.equal(peopleBtn.getAttribute('data-badge'), 'Return · Transfer (2)', 'badge counts only the 2 Veridian hostages for transfer');

  // Hold Manifest guidance for Gilded playerKill survivors is truthful and §2-compliant.
  const manifest = buildHoldManifest(ctx);
  const gildedRow = manifest.survivors.find((r) => r.faction === 'gilded');
  assert.ok(gildedRow, 'Hold Manifest lists Gilded survivor row');
  assert.match(gildedRow.guidance, /Return at this dock under People \(7\)/i, 'guides Gilded crew to Return');
  assert.match(gildedRow.guidance, /transfer desk does not accept Chain citizens/i, 'explicitly notes transfer desk refusal');
  assert.equal(FORBIDDEN_UI_RE.test(gildedRow.description), false, 'manifest description obeys §2');
  assert.equal(FORBIDDEN_UI_RE.test(gildedRow.guidance), false, 'manifest guidance obeys §2');

  // Open 7 — People: Return survivors present, only 1 Offer to the Chain (Veridian).
  ctx.stationDesk.selectService('people');
  const offerBtns = buttons().filter((b) => b.textContent === 'Offer to the Chain');
  assert.equal(offerBtns.length, 1, 'exactly 1 Offer button (Veridian only; Gilded excluded)');
  assert.ok(buttons().some((b) => b.textContent === 'Return survivors'), 'Return survivors button rendered for Gilded crew');

  // Transfer Veridian lot -> +480 UU, +4 Gilded standing, -16 Veridian standing.
  offerBtns[0].click();
  const confirmBtn = buttons().find((b) => b.textContent === 'Confirm transfer');
  assert.ok(confirmBtn, 'Confirm transfer button rendered');
  confirmBtn.click();
  assert.equal(ctx.world.credits, 1000 + 2 * TRAFFIC_LIST_UU.playerKill, 'paid 480 UU for 2 Veridian hostages');
  assert.equal(ctx.world.reputation.gilded, 4, '+4 Gilded standing from Veridian transfer');
  assert.equal(ctx.world.reputation.veridian, -16, '-16 Veridian standing');

  // Only Gilded playerKill survivors remain: zero Offer buttons, refusal note rendered, Return still available.
  assert.equal(buttons().filter((b) => b.textContent === 'Offer to the Chain').length, 0, 'no Offer button for remaining Gilded crew');
  assert.ok(byClass('people-note').some((n) => n.textContent === 'The desk will not take them.'), 'ineligible refusal note shown');
  const retBtn = buttons().find((b) => b.textContent === 'Return survivors');
  assert.ok(retBtn, 'Return survivors still available for remaining Gilded crew');
  retBtn.click();
  assert.equal(ctx.cargo.length, 0, 'Gilded survivors returned home');
  assert.equal(ctx.world.reputation.gilded, 6, 'Gilded standing climbed +2 to +6 (never -6 self-lock)');
  assert.equal(destJumpRefused('gc_auction', ctx.world.reputation), false, 'Gilded enclave stays open');

  // Non-Gilded dock holding ONLY gilded survivors does not falsely advertise the transfer desk.
  dockAt('freehold');
  ctx.cargo.splice(0, ctx.cargo.length, { commodity: 'survivor', units: 2, faction: 'gilded', source: 'playerKill' });
  ctx.stationDesk.undock();
  dockAt('freehold');
  const fhNotes = byClass('people-note').map((n) => n.textContent);
  assert.ok(
    fhNotes.some((t) => t.includes('Gilded Chain') && t.includes('Their own docks will take them home.')),
    `Freehold routes gilded survivors to home dock only: ${JSON.stringify(fhNotes)}`,
  );
  assert.equal(
    fhNotes.some((t) => /transfer desk/i.test(t)),
    false,
    'Freehold does not advertise transfer desk for gilded-only survivors',
  );
}

// ---- 4. Architecture invariants ----
assert.equal(WORLD_FIELDS.includes('peopleTrafficked'), false, 'no new WORLD_FIELDS');
assert.ok(EVENT_TYPES.includes('survivorSold'), 'EVENT_TYPES unchanged');

console.log('PASS issue-495 Gilded Chain self-trafficking refusal & Fear >= 50 patrol exemption');
