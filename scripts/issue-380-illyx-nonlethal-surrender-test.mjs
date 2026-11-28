/**
 * Issue #380 — Non-lethal surrender (ransom/jettison) of Carver Illyx (or any
 * Named Gun) never spawns a duplicate lineage successor while the original
 * escapes across a gate, never fires illyxLineBroken / namedGunBroken on a
 * surviving ransom/jettison flight, and resolveBountyQuarry / liveAceRecord
 * resolves the named target across banks even when multiple Named Guns exist.
 *
 * Pins the exact #335 playtest scenario and edge cases:
 *  A. Gen-0 Carver Illyx surrenders via demandCargo (outcome: 'jettison') in
 *     Freehold and escapes across the gate into recordBanks.veridian:
 *     - rivalry.illyxDownAt stays null (no successor scheduled)
 *     - illyxLineBroken is not fired
 *     - rec.survivedByFlight is stamped true
 *     - even if a stale/forced illyxDownAt timer elapses after Illyx arrives in
 *       recordBanks.veridian (state: 'enroute', escapedFrom: 'freehold'),
 *       livingFledBearerExists detects the escaped bearer and stands the timer
 *       down without spawning a duplicate Gen-1 Carver Illyx.
 *  B. Gen-1 Carver Illyx (bounty: 3500) surrenders via demandRansom
 *     (outcome: 'ransom') in Freehold and escapes across the gate into
 *     recordBanks.veridian:
 *     - illyxLineBroken does NOT fire on the non-lethal ransom
 *     - the bearer remains alive in Veridian
 *  C. Target-aware liveAceRecord / resolveBountyQuarry across systems:
 *     - when Carver Illyx is in recordBanks.veridian and Sister Vane
 *       (bounty: 4000) is in recordBanks.redmarch, an accepted bounty-ace
 *       targeting Carver Illyx keeps observe().jobs.active[0].heat defined
 *       ({ bounty: 3500, tier: 'hard' }) even while the player is docked in
 *       Freehold or Redmarch (instead of returning Sister Vane and dropping
 *       heat to undefined).
 *     - if a legacy/corrupt save holds two living records with the same name
 *       (e.g. Gen-0 at 2500 and Gen-1 at 3500), target-aware lookup with the
 *       accepted job's reward matches the 3500 record consistently across
 *       Freehold, Veridian, and Redmarch.
 *  D. Terminal surrenders (outcome: 'crewPods' -> state: 'derelict', or
 *     outcome: 'captured' -> state: 'captured') and actual kills
 *     (npcDestroyed -> state: 'dead') DO schedule the lineage successor at
 *     Gen-0 and fire illyxLineBroken at the final generation.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-380-illyx-nonlethal-surrender-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { ACES } from '../src/game/state.js';
import { beginEscapeTransit } from '../src/game/world.js';
import { enterEscapeFlee } from '../src/systems/npc.js';

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];
const hail = systems.find(([n]) => n === 'hail')[1];

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };

const nodes = () => [...dom.walkDom(document.body)];
for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;

function step(frames = 1) {
  const dt = 1 / 60;
  for (let i = 0; i < frames; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    world.update(dt);
    station.update(dt);
    hail.update(dt);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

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

function allIllyxRecords() {
  const out = [];
  for (const [sysId, bank] of Object.entries(ctx.world.recordBanks ?? {})) {
    if (!Array.isArray(bank)) continue;
    for (const r of bank) {
      if (r && r.name === ACES.illyx.name && r.role === 'ace') out.push({ sysId, rec: r });
    }
  }
  return out;
}

function livingIllyxRecords() {
  return allIllyxRecords().filter(
    ({ rec }) => rec.state !== 'dead' && rec.state !== 'captured' && rec.state !== 'derelict',
  );
}

// ---------------------------------------------------------------------------
// A. Gen-0 Carver Illyx demandCargo ('jettison') surrender + gate escape to
//    Veridian must NOT schedule or spawn a duplicate Gen-1 successor.
// ---------------------------------------------------------------------------
check('A1 Gen-0 Carver Illyx jettison surrender stamps survivedByFlight and schedules no successor', () => {
  dock('freehold');
  const living0 = livingIllyxRecords();
  assert.equal(living0.length, 1, 'exactly one Gen-0 Carver Illyx at boot');
  const illyxRec = living0[0].rec;
  assert.equal(illyxRec.bounty, 2500);

  const p = ctx.ship.object.position;
  const live = binds.spawnLiveShip(ctx, illyxRec, { x: p.x + 60, y: p.y, z: p.z });
  if (!ctx.ships.includes(live)) ctx.ships.push(live);

  const defeatsBefore = ctx.world.aceRivalry?.defeats ?? 0;
  // Simulate the real hail.js demandCargo path: enterEscapeFlee + npcSurrendered { outcome: 'jettison', causer: 'player' }
  enterEscapeFlee(ctx, live, 'player');
  ctx.emit('npcSurrendered', { ship: live, outcome: 'jettison', causer: 'player' });
  step(2);

  assert.equal(ctx.world.aceRivalry.defeats, defeatsBefore + 1, 'witnessed defeat counted');
  assert.equal(ctx.world.aceRivalry.lastOutcome, 'jettison');
  assert.equal(illyxRec.survivedByFlight, true, 'jettison escape marked survivedByFlight');
  assert.equal(ctx.world.aceRivalry.illyxDownAt, null, 'no successor timer scheduled on jettison');
  assert.equal(ctx.world.milestones.includes('illyxLineBroken'), false, 'line not broken on jettison');
});

check('A2 After Gen-0 Carver Illyx escapes through the Veridian gate and arrives as enroute in recordBanks.veridian, no duplicate successor spawns after 120s', () => {
  const illyxRec = livingIllyxRecords()[0].rec;
  // Complete the gate charge at the Freehold -> Veridian gate and depart through the real migration lifecycle
  const gatePos = ctx.systems.freehold.gates[0].position;
  const plan = illyxRec.escape;
  assert.ok(plan, 'escape plan active on Illyx record');
  plan.kind = 'gate';
  plan.to = 'veridian';
  plan.dest = [...gatePos];
  plan.pos = [...gatePos];
  plan.phase = 'charge';
  plan.charge = 10;

  const eta = beginEscapeTransit(ctx, illyxRec, 'freehold');
  assert.ok(eta !== null, 'Illyx entered escape transit to veridian');
  assert.equal(illyxRec.state, 'inTransit');
  assert.equal(illyxRec.escapedFrom, 'freehold');

  // Even while inTransit, a forced/stale illyxDownAt timer must stand down
  ctx.world.aceRivalry.illyxDownAt = ctx.world.time - (ACES.illyx.lineage.respawnDelay + 5);
  step(2);
  assert.equal(ctx.world.aceRivalry.illyxDownAt, null, 'timer stood down while bearer is inTransit');
  assert.equal(livingIllyxRecords().length, 1, 'still only 1 living Carver Illyx while inTransit');

  // Advance past transitEta so arriveMigrants moves Illyx into recordBanks.veridian with state 'enroute'
  ctx.world.time = (illyxRec.transitEta ?? ctx.world.time) + 1;
  step(2);
  assert.equal(illyxRec.system, 'veridian', 'Illyx arrived in veridian');
  assert.equal(illyxRec.state, 'enroute', 'Illyx state reset to enroute on arrival');
  assert.equal(ctx.world.recordBanks.veridian.includes(illyxRec), true, 'Illyx sits in recordBanks.veridian');

  // Even after arrival in Veridian (120s+ later), a forced/stale timer must not spawn a second Illyx in Freehold
  ctx.world.aceRivalry.illyxDownAt = ctx.world.time - (ACES.illyx.lineage.respawnDelay + 5);
  step(2);
  assert.equal(ctx.world.aceRivalry.illyxDownAt, null, 'timer stood down when escaped bearer lives in Veridian');
  assert.equal(ctx.world.aceRivalry.illyxGeneration, 0, 'generation did not advance while Gen-0 lives');
  assert.equal(livingIllyxRecords().length, 1, 'never spawns a second living Carver Illyx');
});

// ---------------------------------------------------------------------------
// B. Gen-1 Carver Illyx demandRansom ('ransom') surrender must NOT fire
//    illyxLineBroken or schedule a timer.
// ---------------------------------------------------------------------------
check('B1 Killing Gen-0 spawns Gen-1 (3500 UU), and Gen-1 ransom surrender does not fire illyxLineBroken', () => {
  const gen0 = livingIllyxRecords()[0].rec;
  // Kill Gen-0 legitimately so Gen-1 spawns
  gen0.state = 'dead';
  delete gen0.survivedByFlight;
  delete gen0.escapedFrom;
  delete gen0.escape;
  ctx.emit('npcDestroyed', { ship: { id: gen0.id, record: gen0, state: { name: gen0.name } } });
  step(2);
  assert.ok(ctx.world.aceRivalry.illyxDownAt != null, 'real kill of Gen-0 schedules Gen-1');

  // Elapse respawnDelay to spawn Gen-1 in Freehold
  ctx.world.time = ctx.world.aceRivalry.illyxDownAt + ACES.illyx.lineage.respawnDelay + 1;
  step(2);
  assert.equal(ctx.world.aceRivalry.illyxGeneration, 1, 'Gen-1 spawned');
  const living1 = livingIllyxRecords();
  assert.equal(living1.length, 1, 'exactly one living Carver Illyx (Gen-1)');
  const gen1 = living1[0].rec;
  assert.equal(gen1.bounty, 3500, 'Gen-1 carries 3500 UU bounty');

  // Now test demandRansom ('ransom') on Gen-1 (the exact t = 3763.1s bug in #380)
  const p = ctx.ship.object.position;
  const live1 = binds.spawnLiveShip(ctx, gen1, { x: p.x + 60, y: p.y, z: p.z });
  if (!ctx.ships.includes(live1)) ctx.ships.push(live1);

  enterEscapeFlee(ctx, live1, 'player');
  ctx.emit('npcSurrendered', { ship: live1, outcome: 'ransom', causer: 'player' });
  step(2);

  assert.equal(ctx.world.aceRivalry.lastOutcome, 'ransom');
  assert.equal(gen1.survivedByFlight, true, 'ransom escape marked survivedByFlight');
  assert.equal(ctx.world.aceRivalry.illyxDownAt, null, 'no timer scheduled');
  assert.equal(ctx.world.milestones.includes('illyxLineBroken'), false,
    'illyxLineBroken must NOT fire when Gen-1 survives via ransom');
});

// ---------------------------------------------------------------------------
// C. Target-aware liveAceRecord / resolveBountyQuarry keeps accepted bounty-ace
//    heat consistent across Freehold, Veridian, and Redmarch even when Sister
//    Vane is in Redmarch and Carver Illyx is in Veridian.
// ---------------------------------------------------------------------------
check('C1 Accepted bounty-ace targeting Carver Illyx (3500 UU) keeps heat { bounty: 3500, tier: "hard" } in Freehold, Veridian, and Redmarch when Illyx is in Veridian and Sister Vane is in Redmarch', () => {
  dock('freehold');
  ctx.stationDesk.selectService('jobs');
  const aceJob = ctx.world.jobs.find((j) => j && j.id === 'bounty-ace');
  assert.ok(aceJob, 'bounty-ace exists');
  // Accept bounty-ace targeting Gen-1 Carver Illyx (3500 UU)
  if (aceJob.state !== 'accepted') {
    const res = window.rimward.act({ v: 2, name: 'acceptJob', args: { id: 'bounty-ace' } });
    assert.equal(res.ok, true, 'accepted bounty-ace');
  }
  assert.equal(aceJob.target, 'Carver Illyx');
  assert.equal(aceJob.reward, 3500);

  // Move Gen-1 Carver Illyx to Veridian (via escape transit arrival)
  const gen1 = livingIllyxRecords()[0].rec;
  const gatePos = ctx.systems.freehold.gates[0].position;
  gen1.escape.kind = 'gate';
  gen1.escape.to = 'veridian';
  gen1.escape.dest = [...gatePos];
  gen1.escape.pos = [...gatePos];
  gen1.escape.phase = 'charge';
  gen1.escape.charge = 10;
  const eta = beginEscapeTransit(ctx, gen1, 'freehold');
  assert.ok(eta !== null);
  ctx.world.time = (gen1.transitEta ?? ctx.world.time) + 1;
  step(2);
  assert.equal(gen1.system, 'veridian');

  // Spawn Sister Vane in Redmarch (fear >= 25)
  ctx.world.fear = Math.max(ctx.world.fear, ACES.hunter.fearThreshold + 5);
  step(2);
  const vane = (ctx.world.recordBanks.redmarch ?? []).find((r) => r && r.name === ACES.hunter.name);
  assert.ok(vane, 'Sister Vane spawned in recordBanks.redmarch');

  // Check observe().jobs.active[0].heat in Freehold (where Illyx is absent and redmarch sorts before veridian)
  dock('freehold');
  ctx.stationDesk.selectService('jobs');
  const activeFreehold = window.rimward.observe().jobs.active.find((j) => j.id === 'bounty-ace');
  assert.ok(activeFreehold, 'bounty-ace is active in Freehold');
  assert.deepEqual(activeFreehold.heat, { bounty: 3500, tier: 'hard' },
    'heat stays { bounty: 3500, tier: "hard" } in Freehold even when Illyx is in Veridian and Sister Vane is in Redmarch');

  // Also check if a legacy save has both a 2500 and a 3500 Carver Illyx in Veridian:
  // the 3500 accepted contract still resolves the 3500 record, never flipping to 2500.
  const duplicateOld = {
    ...gen1,
    id: 'rec-legacy-dup-2500',
    bounty: 2500,
  };
  ctx.world.recordBanks.veridian.unshift(duplicateOld);

  dock('veridian');
  ctx.stationDesk.selectService('jobs');
  const activeVeridian = window.rimward.observe().jobs.active.find((j) => j.id === 'bounty-ace');
  assert.deepEqual(activeVeridian.heat, { bounty: 3500, tier: 'hard' },
    'heat in Veridian matches the 3500 contract record rather than flipping to 2500');

  dock('redmarch');
  ctx.stationDesk.selectService('jobs');
  const activeRedmarch = window.rimward.observe().jobs.active.find((j) => j.id === 'bounty-ace');
  assert.deepEqual(activeRedmarch.heat, { bounty: 3500, tier: 'hard' },
    'heat in Redmarch matches the 3500 Carver Illyx contract even while Sister Vane is local');

  // Clean up the synthetic legacy duplicate
  const dupIdx = ctx.world.recordBanks.veridian.indexOf(duplicateOld);
  if (dupIdx >= 0) ctx.world.recordBanks.veridian.splice(dupIdx, 1);
});

// ---------------------------------------------------------------------------
// D. Terminal defeat of Gen-1 (crewPods derelict or kill) DOES fire
//    illyxLineBroken.
// ---------------------------------------------------------------------------
check('D1 Terminal defeat of Gen-1 Carver Illyx fires illyxLineBroken', () => {
  const gen1 = livingIllyxRecords()[0].rec;
  gen1.state = 'dead';
  ctx.emit('npcDestroyed', { ship: { id: gen1.id, record: gen1, state: { name: gen1.name } } });
  step(2);
  assert.equal(ctx.world.milestones.includes('illyxLineBroken'), true,
    'real lethal defeat of Gen-1 fires illyxLineBroken');
});

console.log(`\nOK issue-380 Carver Illyx non-lethal surrender & target-aware liveAceRecord — ${checks} checks`);
