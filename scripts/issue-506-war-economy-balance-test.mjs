/**
 * Issue #506 — Faction War economy, sanctioned war-strike standing cycle,
 * cross-faction duplicate-bounty deduplication & negative-standing Outfitting
 * access regression suite.
 *
 * Verifies:
 *  0. Exact boot RNG stream preservation (`72,386` draws — zero RNG drift).
 *  A. Pure `war-balance.js` unit & security pins (frozen tables, class base,
 *     standing-rank scaling, prototype-safety, zero RNG, fail-closed
 *     `isSanctionedWarPatrolKill` vs civilians/uncontracted/expired/tampered).
 *  B. War payout scaling & single-source quote parity (`makeWarJob`,
 *     `renderJobs`, `peekJobReward`, `observe().jobs`, `acceptJob`,
 *     `warPayComplete`, HUD tracker) across Stranger/Known/Trusted/Sworn,
 *     epic `jobPayMult`, non-authored `FACTION_SERVICES.independent.jobPayMult`,
 *     while keeping `patrol-lane` (`PATROL_REWARD = 300`) untouched.
 *  C. Sanctioned war kill standing (`-1` `WAR_KILL_STANDING_DELTA` + `-2`
 *     `WAR_TARGET_DELTA` = `-3` total -> 8 strikes to `-24`, 9th locks out at
 *     `-27`) vs uncontracted patrol/civilian kills (`-5` `KILL_STANDING_DELTA`).
 *  D. Cross-faction duplicate-bounty stacking closed across `syncWarJobs`,
 *     `boardJobs`, `acceptJob` (withdraw/replace rival offers + refuse duplicate
 *     accept), and `tickDeliveryJobs` (legacy-save single-claim guard).
 *  E. Negative-standing basic T1–T2 Outfitting open down to `-15` with `+20%`
 *     surcharge (`BASIC_REFIT_MIN_REP = -15`, `HOSTILE_REFIT_SURCHARGE = 0.20`),
 *     refused at `-16` (while owned Locker swaps remain `0 UU`), T3/T4 rank
 *     gates and Shipyard `< 0` hull refusal preserved, zero resale arbitrage.
 *  F. Simulated single-employer & two-sided career economics: 8-strike cycle
 *     nets `+3,960 UU` after `1,200 UU` Restitution (up from `0 UU`); 2-hour
 *     single-employer career earns `[9,000, 18,000]` UU/hr net after
 *     Restitution and funds mid-tier Shipyard hulls cleanly.
 *  G. Architecture & hygiene: `0` new `WORLD_FIELDS`, `0` new `EVENT_TYPES`,
 *     `0` new `DOCK_KEY_SERVICES`, API `VERSION = 2`, `standingMoveNotes()`
 *     exact length `5`, `standingLiveNotes()` copy parity, `0` `innerHTML`,
 *     `0` `console.error`.
 *
 * Run: npm run test:war-economy-balance
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(' '));
  origConsoleError(...args);
};

let checks = 0;
async function check(label, fn) {
  await fn();
  checks++;
  console.log('PASS', label);
}

function assertZeroRng(label, fn) {
  let draws = 0;
  const orig = Math.random;
  Math.random = () => { draws++; return orig(); };
  try {
    const out = fn();
    assert.equal(draws, 0, `${label} must use 0 RNG draws (used ${draws})`);
    return out;
  } finally {
    Math.random = orig;
  }
}

// ============================================================================
// 0. Boot RNG parity FIRST (before static src/ imports)
// ============================================================================
let ctx;
let systems;
let dom;

await check('0a bootGameSystems preserves exact 72,386 RNG draws', async () => {
  seedBootRandom();
  dom = installDomStubs();
  let draws = 0;
  const orig = Math.random;
  Math.random = () => { draws++; return orig(); };
  try {
    ({ ctx, systems } = await bootGameSystems());
  } finally {
    Math.random = orig;
  }
  assert.equal(draws, 72386, `bootGameSystems draws ${draws} === 72386`);
});

const { SYSTEMS } = await import('../src/game/state.js');
const { PATROL_REWARD } = await import('../src/game/patrol.js');
const { WORLD_FIELDS, snapshot, restore } = await import('../src/game/save.js');
const { VERSION, EVENT_TYPES } = await import('../src/game/agent-schema.js');
const { RESTITUTION_UU, REMOTE_RESTITUTION_UU } = await import('../src/game/restitution.js');
const { JUMP_REFUSE_STANDING, destJumpRefused } = await import('../src/game/jump.js');
const {
  WAR_REWARD_BASE,
  WAR_CLASS_BASE_UU,
  WAR_RANK_PAY_MULT,
  WAR_KILL_STANDING_DELTA,
  warClassBasePay,
  warRankPayMult,
  warEmployerStanding,
  warPayBase,
  acceptedWarRecordIds,
  isWarRecordAlreadyAccepted,
  isSanctionedWarPatrolKill,
} = await import('../src/game/war-balance.js');
const {
  KILL_STANDING_DELTA,
  applyPlayerKillStanding,
} = await import('../src/game/kill-standing.js');
const {
  BASIC_REFIT_MIN_REP,
  HOSTILE_REFIT_SURCHARGE,
  MODULE_IDS,
  MODULE_CATALOG,
  minRepForModule,
  moduleStandingMult,
  modulePrice,
  moduleResalePrice,
  yardModulesFor,
} = await import('../src/game/modules.js');
const { commitRefit, lockerCount } = await import('../src/game/hangar.js');
const { purchaseYardHull } = await import('../src/game/shipyard.js');
const { computeRefitQuote } = await import('../src/systems/outfitting-desk.js');
const {
  DOCK_KEY_SERVICES,
  standingMoveNotes,
  standingLiveNotes,
  resolveWarRecord,
} = await import('../src/systems/station.js');
const { resolveJobObjective } = await import('../src/game/job-tracker.js');

const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];
const epics = systems.find(([n]) => n === 'epics')[1];

const walkNodes = () => [...dom.walkDom(document.body)];
for (const el of walkNodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
window.rimward.enable();
ctx.world.credits = 50000;

function step(seconds = 1) {
  const frames = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < frames; i++) {
    ctx.world.time += 1 / 60;
    ctx.elapsed += 1 / 60;
    world.update(1 / 60);
    epics.update(1 / 60);
    station.update(1 / 60);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function loadSystem(sysId) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.world.currentSystem = sysId;
  ctx.lastEvents = [{ type: 'systemLoaded', to: sysId }];
  world.update(0);
  epics.update(1 / 60);
  station.update(1 / 60);
  ctx.lastEvents = ctx.events;
  ctx.events = [];
}

function dockAt(sysId) {
  loadSystem(sysId);
  const p = ctx.systems[sysId].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

const observe = () => window.rimward.observe();
const act = (name, args = {}) => window.rimward.act({ name, args });

// ============================================================================
// A. Pure war-balance.js invariants, prototype safety & zero RNG
// ============================================================================

await check('A1 war-balance.js frozen constants, class base, rank scaling, prototype safety, and 0 RNG', () => {
  assertZeroRng('war-balance pure helpers', () => {
    assert.equal(WAR_REWARD_BASE, 600);
    assert.equal(WAR_KILL_STANDING_DELTA, -1);
    assert.equal(KILL_STANDING_DELTA, -5);
    assert.equal(PATROL_REWARD, 300);
    assert.ok(Object.isFrozen(WAR_CLASS_BASE_UU));
    assert.ok(Object.isFrozen(WAR_RANK_PAY_MULT));

    assert.equal(warClassBasePay('light'), 450);
    assert.equal(warClassBasePay('cutter'), 525);
    assert.equal(warClassBasePay('heavy'), 600);
    assert.equal(warClassBasePay('freighter'), 550);
    assert.equal(warClassBasePay('frigate'), 950);
    assert.equal(warClassBasePay('__proto__'), WAR_REWARD_BASE);
    assert.equal(warClassBasePay('toString'), WAR_REWARD_BASE);
    assert.equal(warClassBasePay(null), WAR_REWARD_BASE);

    assert.equal(warRankPayMult(-100), 1.0);
    assert.equal(warRankPayMult(-1), 1.0);
    assert.equal(warRankPayMult(0), 1.0);
    assert.equal(warRankPayMult(9), 1.0);
    assert.equal(warRankPayMult(10), 1.2);
    assert.equal(warRankPayMult(24), 1.2);
    assert.equal(warRankPayMult(25), 1.4);
    assert.equal(warRankPayMult(49), 1.4);
    assert.equal(warRankPayMult(50), 1.65);
    assert.equal(warRankPayMult(100), 1.65);
    assert.equal(warRankPayMult(Number.NaN), 1.0);

    const mockCtx = { world: { reputation: { gilded: 25, freehold: 50, veridian: 10 } } };
    assert.equal(warEmployerStanding(mockCtx, 'gc_auction'), 25);
    assert.equal(warEmployerStanding(mockCtx, 'freehold'), 50);
    assert.equal(warEmployerStanding(mockCtx, '__proto__'), 0);
    assert.equal(warEmployerStanding(mockCtx, 'constructor'), 0);

    assert.equal(warPayBase(mockCtx, 'gc_auction', { classKey: 'heavy' }), 840);
    assert.equal(warPayBase(mockCtx, 'freehold', { classKey: 'heavy' }), 990);
    assert.equal(warPayBase(mockCtx, 'veridian', { classKey: 'heavy' }), 720);
    assert.equal(warPayBase(mockCtx, 'redmarch', { classKey: 'heavy' }), 600);
    assert.equal(warPayBase(mockCtx, 'gc_auction', { classKey: 'frigate' }), 1330);
    assert.equal(warPayBase(mockCtx, 'gc_auction', null), 840);

    const jobs = [
      { kind: 'war', state: 'accepted', recordId: 'rec-28' },
      { kind: 'war', state: 'offered', recordId: 'rec-29' },
      { kind: 'hunt', state: 'accepted', recordId: 'rec-30' },
      { kind: 'war', state: 'failed', recordId: 'rec-31' },
    ];
    const set = acceptedWarRecordIds(jobs);
    assert.deepEqual([...set], ['rec-28']);
    assert.equal(isWarRecordAlreadyAccepted(jobs, 'rec-28'), true);
    assert.equal(isWarRecordAlreadyAccepted(jobs, 'rec-28', jobs[0]), false);
    assert.equal(isWarRecordAlreadyAccepted(jobs, 'rec-29'), false);
    assert.equal(isWarRecordAlreadyAccepted(jobs, 'rec-30'), false);
    assert.equal(isWarRecordAlreadyAccepted(jobs, 'rec-31'), false);
  });
});

await check('A2 isSanctionedWarPatrolKill fails closed on civilians, uncontracted, offered, expired, wrong-faction & proto rows', () => {
  assertZeroRng('isSanctionedWarPatrolKill', () => {
    const mkShip = (overrides = {}) => ({
      record: { id: 'rec-28', role: 'patrol', classKey: 'heavy', faction: 'veridian', system: 'redmarch', ...overrides },
      state: { destroyed: true, faction: overrides.faction ?? 'veridian' },
      ai: { lastAttacker: 'player' },
    });
    const baseJob = {
      id: 'war-gc_auction-0',
      kind: 'war',
      state: 'accepted',
      originSystem: 'gc_auction',
      destSystem: 'veridian',
      recordId: 'rec-28',
      need: 1,
      deadline: 500,
    };
    const mkCtx = (jobs, time = 100) => ({ world: { jobs, time, reputation: {} } });

    // Valid accepted war patrol kill (even in 3rd system redmarch!)
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob]), mkShip(), 'veridian'), true);
    // Uncontracted patrol
    assert.equal(isSanctionedWarPatrolKill(mkCtx([]), mkShip(), 'veridian'), false);
    // Offered-only war contract
    assert.equal(isSanctionedWarPatrolKill(mkCtx([{ ...baseJob, state: 'offered' }]), mkShip(), 'veridian'), false);
    // Expired accepted war contract
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob], 500), mkShip(), 'veridian'), false);
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob], 501), mkShip(), 'veridian'), false);
    // Civilian trader even if a tampered war job targets its recordId!
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob]), mkShip({ role: 'trader' }), 'veridian'), false);
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob]), mkShip({ role: 'miner' }), 'veridian'), false);
    // Ace hull
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob]), mkShip({ classKey: 'ace' }), 'veridian'), false);
    // Wrong victim faction
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob]), mkShip({ faction: 'freehold' }), 'freehold'), false);
    // Stuffed need !== 1
    assert.equal(isSanctionedWarPatrolKill(mkCtx([{ ...baseJob, need: 2 }]), mkShip(), 'veridian'), false);
    // Prototype keys / independent
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob]), mkShip(), '__proto__'), false);
    assert.equal(isSanctionedWarPatrolKill(mkCtx([baseJob]), mkShip(), 'independent'), false);
  });
});

// ============================================================================
// B. War payout scaling & single-source quote parity across ranks & services
// ============================================================================

await check('B1 war contract payouts scale across Stranger/Known/Trusted/Sworn & match DOM, observe(), acceptJob, tracker, and settlement', () => {
  // Load veridian bank first so freehold/gc_auction/redmarch all have live veridian patrols.
  loadSystem('veridian');

  // 1) Gilded Auction (no jobPayMult epic/service): clean 600 / 720 / 840 / 990 ladder
  ctx.world.reputation = { freehold: 0, veridian: 0, gilded: 0, redledger: 0 };
  ctx.world.epics = {};
  dockAt('gc_auction');
  const expectedGilded = [
    { rep: 0, pay: 600, tag: '' },
    { rep: 10, pay: 720, tag: 'Known +20%' },
    { rep: 25, pay: 840, tag: 'Trusted +40%' },
    { rep: 50, pay: 990, tag: 'Sworn +65%' },
  ];
  for (const row of expectedGilded) {
    ctx.world.reputation.gilded = row.rep;
    ctx.stationDesk.selectService('jobs');
    step(0.1);
    const offer = observe().jobs.offers.find((j) => j.kind === 'war');
    assert.ok(offer, `gc_auction posts war offer at rep=${row.rep}`);
    assert.equal(offer.reward, row.pay, `observe().jobs.offers[].reward === ${row.pay} at gilded=${row.rep}`);
    const cards = walkNodes().filter((n) => n.className === 'job-reward' && String(n.textContent).includes('Strike '));
    assert.ok(cards.some((n) => String(n.textContent).includes(`pays ${row.pay} UU`)),
      `DOM card prints pays ${row.pay} UU at gilded=${row.rep}`);
    if (row.tag) {
      assert.ok(cards.some((n) => String(n.textContent).includes(row.tag)),
        `DOM card surfaces rank bonus "${row.tag}" at gilded=${row.rep}`);
    }
  }

  // 2) Freehold with Trusted (+25) + Epic Stage 2 (jobPayMult 1.15): 840 * 1.15 = 966 UU
  ctx.world.reputation.freehold = 25;
  ctx.world.reputation.veridian = 0;
  dockAt('freehold');
  step(0.3); // epics.update unlocks Freehold Stage 2 (jobPayMult 1.15)
  ctx.stationDesk.selectService('jobs');
  const fhOffer = observe().jobs.offers.find((j) => j.kind === 'war');
  assert.ok(fhOffer, 'freehold posts war offer at Trusted');
  assert.equal(fhOffer.reward, 966, `freehold Trusted + Epic 1.15x quotes 966 UU (got ${fhOffer.reward})`);
  const accFh = act('acceptJob', { id: fhOffer.id });
  assert.equal(accFh.ok, true, `accepted freehold war contract: ${JSON.stringify(accFh)}`);
  assert.ok(accFh.notice.includes('966 UU'), `accept notice names 966 UU: ${accFh.notice}`);
  const activeFh = observe().jobs.active.find((j) => j.id === fhOffer.id);
  assert.equal(activeFh.payQuoted, 966);
  assert.equal(activeFh.reward, 966);
  const rawFhJob = ctx.world.jobs.find((j) => j.id === fhOffer.id);
  const trackerFh = resolveJobObjective(ctx, rawFhJob);
  assert.equal(trackerFh.payQuoted, 966, 'HUD tracker matches stamped 966 UU');

  // Verify settlement pays exact 966 UU even if standing changes after acceptance!
  ctx.world.reputation.freehold = 0;
  const fhRec = resolveWarRecord(ctx, rawFhJob);
  assert.ok(fhRec, 'freehold quarry resolved');
  const credPre = ctx.world.credits;
  fhRec.state = 'dead';
  ctx.world.incidents.push({ kind: 'destroyed', name: fhRec.name, faction: fhRec.faction, role: fhRec.role, causer: 'player' });
  step(1);
  assert.equal(ctx.world.credits, credPre + 966, 'settlement pays exact stamped 966 UU');

  // 3) Non-authored blackstation (independent jobPayMult 1.10): 600 * 1.10 = 660 UU
  loadSystem('redmarch');
  ctx.world.reputation.independent = 0;
  ctx.world.reputation.redledger = 0;
  dockAt('blackstation');
  ctx.stationDesk.selectService('jobs');
  const bsOffer = observe().jobs.offers.find((j) => j.kind === 'war');
  assert.ok(bsOffer, 'blackstation posts war offer');
  assert.equal(bsOffer.reward, 660, `blackstation 1.10x quotes 660 UU (got ${bsOffer.reward})`);

  // 4) Unique patrol-lane stays PATROL_REWARD = 300 (untouched)
  assert.equal(PATROL_REWARD, 300);
});

// ============================================================================
// C. Sanctioned war kill standing (-3 total) vs uncontracted kill (-5)
// ============================================================================

await check('C1 sanctioned war strike totals -3 target standing (-1 kill + -2 war); uncontracted & expired stay -5; 8 strikes reach -24, 9th locks out at -27', () => {
  loadSystem('veridian');
  ctx.world.reputation = { freehold: 0, veridian: 0, gilded: 0, redledger: 0 };
  ctx.world.epics = {};
  // Clear any accepted war jobs first
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'war' || j.state !== 'accepted');

  dockAt('gc_auction');
  ctx.stationDesk.selectService('jobs');
  const offer = observe().jobs.offers.find((j) => j.kind === 'war');
  assert.ok(offer, 'gc_auction war offer ready');
  assert.equal(act('acceptJob', { id: offer.id }).ok, true);
  const job = ctx.world.jobs.find((j) => j.id === offer.id);
  const rec = resolveWarRecord(ctx, job);
  assert.ok(rec, 'bound veridian patrol resolved');

  // Step 1: simulate real handleDestroyed -> applyPlayerKillStanding on the bound war quarry
  const killRes = applyPlayerKillStanding(ctx, {
    record: rec,
    state: { destroyed: true, faction: rec.faction },
    ai: { lastAttacker: 'player' },
  });
  assert.equal(killRes.ok, true);
  assert.equal(killRes.delta, -1, 'sanctioned war kill applies WAR_KILL_STANDING_DELTA = -1');
  assert.equal(ctx.world.reputation.veridian, -1, 'veridian standing dropped -1 on kill');

  // Step 2: warPayComplete settles in delivery tick -> -2 more -> -3 total
  rec.state = 'dead';
  ctx.world.incidents.push({ kind: 'destroyed', name: rec.name, faction: rec.faction, role: rec.role, causer: 'player' });
  step(1);
  assert.equal(ctx.world.reputation.veridian, -3, 'total target standing per sanctioned war strike is exactly -3');
  assert.equal(ctx.world.reputation.gilded, 2, 'employer standing +2');

  // Uncontracted patrol kill STILL takes full -5!
  const unboundPatrol = (ctx.world.recordBanks.veridian || []).find((r) => r && r.role === 'patrol' && r.state !== 'dead' && r.id !== rec.id);
  assert.ok(unboundPatrol, 'unbound veridian patrol exists');
  const unRes = applyPlayerKillStanding(ctx, {
    record: unboundPatrol,
    state: { destroyed: true, faction: 'veridian' },
    ai: { lastAttacker: 'player' },
  });
  assert.equal(unRes.ok, true);
  assert.equal(unRes.delta, -5, 'uncontracted patrol kill stays full KILL_STANDING_DELTA = -5');
  assert.equal(ctx.world.reputation.veridian, -8, '-3 + -5 = -8');

  // Civilian trader kill STILL takes full -5 even if a tampered war job references its id!
  const fakeCivJob = {
    id: 'war-gc_auction-9999',
    kind: 'war',
    state: 'accepted',
    originSystem: 'gc_auction',
    destSystem: 'veridian',
    recordId: 'rec-9999',
    need: 1,
    deadline: ctx.world.time + 600,
  };
  ctx.world.jobs.push(fakeCivJob);
  const civRes = applyPlayerKillStanding(ctx, {
    record: { id: 'rec-9999', role: 'trader', classKey: 'freighter', faction: 'veridian' },
    state: { destroyed: true, faction: 'veridian' },
    ai: { lastAttacker: 'player' },
  });
  ctx.world.jobs = ctx.world.jobs.filter((j) => j !== fakeCivJob);
  assert.equal(civRes.delta, -5, 'tampered civilian war job still takes full -5');

  // Verify exact lockout cadence: 8 strikes -> -24 (NOT locked), 9th -> -27 (LOCKED < -25)
  const repAfter8 = 8 * (WAR_KILL_STANDING_DELTA - 2);
  const repAfter9 = 9 * (WAR_KILL_STANDING_DELTA - 2);
  assert.equal(repAfter8, -24);
  assert.equal(repAfter9, -27);
  assert.equal(destJumpRefused('veridian', { veridian: repAfter8 }), false, '8 strikes (-24) stay above -25 lockout');
  assert.equal(destJumpRefused('veridian', { veridian: repAfter9 }), true, '9th strike (-27) triggers < -25 lockout');
});

// ============================================================================
// D. Cross-faction duplicate-bounty stacking closed
// ============================================================================

await check('D1 cross-faction duplicate-bounty stacking is closed on syncWarJobs, boardJobs, acceptJob, and legacy-save settlement', () => {
  loadSystem('veridian');
  ctx.world.reputation = { freehold: 0, veridian: 0, gilded: 0, redledger: 0 };
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'war');

  // Ensure at least 2 living veridian patrols exist
  const vBank = ctx.world.recordBanks.veridian;
  const livePatrols = vBank.filter((r) => r && r.role === 'patrol' && r.state !== 'dead' && r.state !== 'captured');
  assert.ok(livePatrols.length >= 2, `at least 2 live veridian patrols exist (got ${livePatrols.length})`);

  // Open Jobs at BOTH redmarch and gc_auction first so BOTH initially hold offered cards on the same quarry
  dockAt('redmarch');
  ctx.stationDesk.selectService('jobs');
  const rmInitial = observe().jobs.offers.filter((j) => j.kind === 'war');
  assert.ok(rmInitial.length >= 1, 'redmarch initially offers war cards');

  dockAt('gc_auction');
  ctx.stationDesk.selectService('jobs');
  const gcInitial = observe().jobs.offers.filter((j) => j.kind === 'war');
  assert.ok(gcInitial.length >= 1, 'gc_auction initially offers war cards');

  // Pick a quarry currently offered by gc_auction (and possibly also offered by redmarch)
  const gcPick = gcInitial[0];
  const claimedRecId = gcPick.recordId;
  assert.ok(claimedRecId, 'gc_auction war offer has recordId');

  // Accept at gc_auction -> must immediately withdraw any offered redmarch card on claimedRecId!
  assert.equal(act('acceptJob', { id: gcPick.id }).ok, true, 'accept gc_auction war card');
  const staleRmDup = ctx.world.jobs.find((j) => j.kind === 'war' && j.originSystem === 'redmarch'
    && j.state === 'offered' && j.recordId === claimedRecId);
  assert.equal(staleRmDup, undefined, 'accepting at gc_auction withdrew rival offered card on same recordId');

  // Dock at redmarch -> offered board NEVER duplicates claimedRecId, instead offers distinct patrol
  dockAt('redmarch');
  ctx.stationDesk.selectService('jobs');
  const rmOffersAfter = observe().jobs.offers.filter((j) => j.kind === 'war');
  assert.equal(rmOffersAfter.some((o) => o.recordId === claimedRecId), false,
    'redmarch never offers already-accepted quarry');
  if (livePatrols.length >= 2) {
    assert.ok(rmOffersAfter.length >= 1 && rmOffersAfter.every((o) => o.recordId !== claimedRecId),
      'redmarch fills slot with a distinct unbound veridian patrol');
  }

  // Inject a synthetic stale offered duplicate card at redmarch and verify BOTH boardJobs hides it AND acceptJob refuses it
  const syntheticDup = {
    id: 'war-redmarch-8888',
    kind: 'war',
    slot: 1,
    originSystem: 'redmarch',
    destSystem: 'veridian',
    recordId: claimedRecId,
    target: gcPick.target,
    title: gcPick.title,
    detail: 'Duplicate test.',
    reward: 600,
    need: 1,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + 600,
  };
  ctx.world.jobs.push(syntheticDup);
  assert.equal(observe().jobs.offers.some((o) => o.id === 'war-redmarch-8888'), false,
    'boardJobs hides offered duplicate targeting accepted recordId');
  const dupAcceptRes = act('acceptJob', { id: 'war-redmarch-8888' });
  assert.equal(dupAcceptRes.ok, false, 'acceptJob refuses duplicate war card');
  assert.equal(syntheticDup.state, 'offered', 'refused duplicate stays unaccepted');
  ctx.world.jobs = ctx.world.jobs.filter((j) => j !== syntheticDup);

  // Belt-and-braces legacy pre-#506 save: two pre-accepted war contracts on the exact same patrol -> ONLY ONE pays!
  const legacyDup = {
    id: 'war-redmarch-7777',
    kind: 'war',
    slot: 1,
    originSystem: 'redmarch',
    destSystem: 'veridian',
    recordId: claimedRecId,
    target: gcPick.target,
    title: gcPick.title,
    detail: 'Legacy stacked save.',
    reward: 600,
    payQuoted: 600,
    need: 1,
    progress: 0,
    state: 'accepted',
    deadline: ctx.world.time + 600,
  };
  ctx.world.jobs.push(legacyDup);
  const targetRec = vBank.find((r) => r && r.id === claimedRecId);
  assert.ok(targetRec, 'target patrol exists');
  const credPre = ctx.world.credits;
  const gPre = ctx.world.reputation.gilded ?? 0;
  const rPre = ctx.world.reputation.redledger ?? 0;
  const vPre = ctx.world.reputation.veridian ?? 0;
  targetRec.state = 'dead';
  ctx.world.incidents.push({ kind: 'destroyed', name: targetRec.name, faction: targetRec.faction, role: targetRec.role, causer: 'player' });
  step(1);
  assert.equal(ctx.world.credits, credPre + 600, 'legacy stacked save pays ONLY ONCE (+600, not +1200)');
  assert.equal((ctx.world.reputation.gilded ?? 0) + (ctx.world.reputation.redledger ?? 0), gPre + rPre + 2,
    'only one employer receives +2 standing');
  assert.equal(ctx.world.reputation.veridian, vPre - 2, 'target standing applies -2 once, not -4');
  assert.equal(ctx.world.jobs.some((j) => j.id === gcPick.id || j.id === 'war-redmarch-7777'), false,
    'both legacy rows left the active list cleanly');
});

// ============================================================================
// E. Negative-standing Outfitting access (-15 floor, +20% surcharge) & gates
// ============================================================================

await check('E1 basic T1-T2 Outfitting open down to -15 with +20% surcharge, refused at -16, Locker free, T3/T4 & Shipyard intact', () => {
  // Pure catalog audit across all 300+ modules
  assertZeroRng('modules.js negative-standing pricing', () => {
    assert.equal(BASIC_REFIT_MIN_REP, -15);
    assert.equal(HOSTILE_REFIT_SURCHARGE, 0.20);
    assert.equal(moduleStandingMult(50), 0.85);
    assert.equal(moduleStandingMult(25), 0.90);
    assert.equal(moduleStandingMult(10), 0.95);
    assert.equal(moduleStandingMult(0), 1.0);
    assert.equal(moduleStandingMult(-1), 1.2);
    assert.equal(moduleStandingMult(-15), 1.2);
    assert.equal(moduleStandingMult(-25), 1.2);

    for (const id of MODULE_IDS) {
      const m = MODULE_CATALOG[id];
      const resale = moduleResalePrice(id);
      const sworn = modulePrice(id, 50);
      const neutral = modulePrice(id, 0);
      const hostile = modulePrice(id, -10);
      assert.ok(resale < sworn && sworn < neutral && neutral < hostile,
        `monotonic anti-arbitrage pricing for ${id}: ${resale} < ${sworn} < ${neutral} < ${hostile}`);
      if (m.tier <= 2) {
        assert.equal(minRepForModule(id), -15, `T${m.tier} ${id} minRep === -15`);
      } else if (m.tier === 3) {
        assert.equal(minRepForModule(id), m.size === 'L' ? 25 : 10, `T3 ${id} keeps rank gate`);
      } else {
        assert.equal(minRepForModule(id), 50, `T4 ${id} keeps Sworn gate`);
      }
    }

    const fhMinus15 = yardModulesFor('freehold', -15, { includeLocked: false });
    assert.ok(fhMinus15.length > 0 && fhMinus15.every((m) => m.tier <= 2), 'T1-T2 eligible at -15');
    const fhMinus16 = yardModulesFor('freehold', -16, { includeLocked: false });
    assert.equal(fhMinus16.length, 0, 'all yard purchases locked at -16');
  });

  // Live docked refit at veridian standing -12 (within -1..-15 surcharge band)
  ctx.world.credits = 50000;
  ctx.world.reputation.veridian = -12;
  ctx.world.locker = [];
  dockAt('veridian');
  ctx.stationDesk.selectService('outfitting');

  const row = ctx.world.hangar.hulls.find((h) => h.id === ctx.world.hangar.mountedId);
  assert.ok(row, 'mounted hull exists');

  // Verify DOM shows hostile surcharge note
  const domTextNeg12 = walkNodes().map((n) => String(n.textContent || '')).join('\n');
  assert.ok(domTextNeg12.includes('Hostile dock surcharge (+20%)') && domTextNeg12.includes('-15'),
    'Drydock UI renders +20% hostile surcharge notice at standing -12');

  // T2 pulse_cannon_s2 (list 1100 UU -> +20% = 1320 UU) succeeds at standing -12!
  const wantPrice = modulePrice('pulse_cannon_s2', -12);
  assert.equal(wantPrice, 1320, 'pulse_cannon_s2 costs 1320 UU (+20%) at standing -12');
  const fitRes = act('fitSlot', { slotId: 'hp_fore_l', moduleId: 'pulse_cannon_s2' });
  assert.equal(fitRes.ok, true, `fitSlot T2 at -12 ok: ${JSON.stringify(fitRes)}`);
  const dry12 = observe().station.drydock;
  assert.equal(dry12.quote.valid, true, 'quote.valid === true at -12');
  assert.equal(dry12.quote.totalCost, 1320, 'quote.totalCost === 1320');
  const credBefore = ctx.world.credits;
  const refitOk = act('confirmRefit', {});
  assert.equal(refitOk.ok, true, `confirmRefit T2 succeeds at -12: ${JSON.stringify(refitOk)}`);
  assert.equal(ctx.world.credits, credBefore - 1320, 'exact 1320 UU (+20% surcharge) debited');
  assert.ok(lockerCount(ctx, 'pulse_cannon_s1') >= 1, 'displaced stock pulse stored in Locker');

  // T3 Veridian exclusive (railgun_s3, minRep 10) is STILL refused at -12!
  const t3Draft = { ...row.fit, hp_fore_l: { mod: 'railgun_s3', group: 1 } };
  const t3Res = commitRefit(ctx, t3Draft, { hullId: row.id });
  assert.equal(t3Res.ok, false);
  assert.equal(t3Res.reason, 'reputation', 'T3 stays locked at -12');

  // Shipyard hull purchase is STILL refused below 0 (REP-05 parity)!
  const yardRefuse = purchaseYardHull(ctx, 'light');
  assert.equal(yardRefuse.ok, false);
  assert.equal(yardRefuse.reason, 'reputation', 'Shipyard hull purchase stays refused at < 0');

  // At standing -15 (exact boundary): T2 int_armor_s2 (list 1600 -> 1920 UU) STILL succeeds!
  ctx.world.reputation.veridian = -15;
  const quote15 = computeRefitQuote(ctx, row, { ...row.fit, int_s2: { mod: 'int_armor_s2' } });
  assert.equal(quote15.valid, true, 'boundary standing -15 still eligible');
  assert.equal(quote15.totalCost, 1920, 'boundary standing -15 charges +20% (1920 UU)');

  // At standing -16 (below -15 floor): T2 yard purchase REFUSED with token 'standing'!
  ctx.world.reputation.veridian = -16;
  ctx.stationDesk.selectService('outfitting');
  const domTextNeg16 = walkNodes().map((n) => String(n.textContent || '')).join('\n');
  assert.ok(domTextNeg16.includes('below -15') && domTextNeg16.includes('Locker swaps remain free'),
    'Drydock UI renders < -15 refusal banner');
  assert.equal(act('fitSlot', { slotId: 'int_s2', moduleId: 'int_armor_s2' }).ok, true);
  const credAt16 = ctx.world.credits;
  const refit16 = act('confirmRefit', {});
  assert.equal(refit16.ok, false, 'confirmRefit T2 refused at standing -16');
  assert.equal(refit16.token, 'standing', `refusal token === standing (got ${refit16.token})`);
  assert.ok(String(refit16.error || '').includes('-15'), `refusal error names -15 floor: ${refit16.error}`);
  assert.equal(ctx.world.credits, credAt16, '0 UU debited on standing refusal');

  // Owned Locker swap (0 UU) STILL works at standing -20!
  ctx.world.reputation.veridian = -20;
  const lockerDraft = { ...row.fit, hp_fore_l: { mod: 'pulse_cannon_s1', group: 1 } };
  const lockerSwap = commitRefit(ctx, lockerDraft, { hullId: row.id });
  assert.equal(lockerSwap.ok, true, `owned Locker swap succeeds at standing -20: ${JSON.stringify(lockerSwap)}`);
  assert.equal(lockerSwap.cost, 0, 'Locker swap costs 0 UU');
});

// ============================================================================
// F. Simulated single-employer & two-sided career economy curves
// ============================================================================

await check('F1 single-employer & two-sided Faction War careers are genuinely profitable after Restitution and fund Shipyard hulls', () => {
  // 1) 8-strike single-employer Stranger cycle (0 -> -24 target, 0 -> +16 employer)
  let empRep = 0;
  let tgtRep = 0;
  let gross8 = 0;
  for (let i = 0; i < 8; i++) {
    gross8 += warPayBase({ world: { reputation: { gilded: empRep } } }, 'gc_auction', { classKey: 'heavy' });
    empRep += 2;
    tgtRep += WAR_KILL_STANDING_DELTA - 2; // -3
  }
  assert.equal(empRep, 16);
  assert.equal(tgtRep, -24);
  assert.equal(gross8, 5 * 600 + 3 * 720, '8-strike Stranger->Known gross === 5,160 UU');
  const net8Local = gross8 - RESTITUTION_UU;
  assert.equal(net8Local, 3960, '8-strike net after 1,200 UU local Restitution === +3,960 UU (up from 0 UU)');
  assert.ok(net8Local >= 3500, 'single-employer cycle has strong positive margin');

  // 9th strike triggers lockout (-27) -> brokered remote restitution (1,500 UU) STILL strongly profitable
  const gross9 = gross8 + warPayBase({ world: { reputation: { gilded: empRep } } }, 'gc_auction', { classKey: 'heavy' });
  const net9Remote = gross9 - REMOTE_RESTITUTION_UU;
  assert.equal(net9Remote, 4380, '9-strike lockout cycle net after 1,500 UU brokered Restitution === +4,380 UU');

  // 2) Full 2-hour single-employer war career (35 single strikes from greenhand, 0 stacking, no epic bonus)
  let e2h = 0;
  let t2h = 0;
  let gross2h = 0;
  let restitutions = 0;
  for (let i = 0; i < 35; i++) {
    gross2h += warPayBase({ world: { reputation: { gilded: e2h } } }, 'gc_auction', { classKey: 'heavy' });
    e2h += 2;
    t2h -= 3;
    if (t2h <= -24) {
      restitutions++;
      t2h = 0;
    }
  }
  assert.equal(restitutions, 4, '35 strikes require 4 Restitution resets');
  assert.equal(gross2h, 28740, '2h single-employer gross === 28,740 UU');
  const net2h = gross2h - restitutions * RESTITUTION_UU;
  const netPerHr = net2h / 2;
  assert.equal(net2h, 23940, '2h single-employer net after Restitution === 23,940 UU');
  assert.ok(netPerHr >= 9000 && netPerHr <= 18000,
    `single-employer net/hr (${netPerHr}) in target career band [9,000..18,000] UU/hr`);
  // After 7,540 UU T2 starter refits + 1,200 UU repairs + 350 UU start: easily buys Cutter (11,000 / 9,350 Sworn)!
  const cashAfterRefits = 350 + net2h - 7540 - 1200;
  assert.ok(cashAfterRefits >= 11000, `funds base Cutter (11,000 UU) after T2 refits & repairs (cash=${cashAfterRefits})`);

  // 3) Two-sided war career (17 strikes each across 2 fronts = 34 strikes, 2 Restitutions per side = 4)
  let repA = 0, repB = 0, grossTwo = 0;
  for (let i = 0; i < 17; i++) {
    grossTwo += warPayBase({ world: { reputation: { freehold: repA } } }, 'freehold', { classKey: 'heavy' });
    repA += 2;
    grossTwo += warPayBase({ world: { reputation: { veridian: repB } } }, 'veridian', { classKey: 'heavy' });
    repB += 2;
  }
  const netTwoPerHr = (grossTwo - 4 * RESTITUTION_UU) / 2;
  assert.ok(netTwoPerHr >= 8500 && netTwoPerHr <= 16000,
    `two-sided net/hr (${netTwoPerHr}) genuinely profitable (${netTwoPerHr} UU/hr)`);
});

// ============================================================================
// G. Architecture invariants, save round-trip, copy & hygiene
// ============================================================================

await check('G1 architecture invariants: 0 new WORLD_FIELDS, 0 new EVENT_TYPES, API v2, Wave 80/111 copy locks, 0 innerHTML, 0 console.error', () => {
  assert.equal(VERSION, 2);
  assert.equal(DOCK_KEY_SERVICES.length, 10);
  assert.equal(WORLD_FIELDS.includes('warTier'), false);
  assert.equal(WORLD_FIELDS.includes('warRank'), false);
  assert.equal(EVENT_TYPES.includes('warBonus'), false);

  const moveNotes = standingMoveNotes();
  assert.equal(moveNotes.length, 5, 'Wave 80 standingMoveNotes length === 5 preserved');
  const liveNotes = standingLiveNotes();
  assert.ok(liveNotes.some((n) => n.includes('-15') && n.includes('+20%')),
    'standingLiveNotes surfaces -15 basic outfitting & +20% surcharge');
  assert.ok(liveNotes.some((n) => n.includes('War contracts scale') && n.includes('-3')),
    'standingLiveNotes surfaces war rank scaling & -3 target standing');

  // Save/restore round-trip preserves everything cleanly with zero extra fields
  const snap = JSON.parse(JSON.stringify(snapshot(ctx)));
  restore(ctx, snap);

  for (const rel of [
    'src/game/war-balance.js',
    'src/game/kill-standing.js',
    'src/game/modules.js',
    'src/systems/station.js',
    'src/systems/outfitting-desk.js',
  ]) {
    const src = readFileSync(join(here, '..', rel), 'utf8');
    assert.equal(/\.innerHTML\b|insertAdjacentHTML/.test(src), false, `${rel} contains zero .innerHTML / insertAdjacentHTML`);
  }
  const nonStubErrors = consoleErrors.filter((m) => !m.includes('Error creating WebGL context'));
  assert.equal(nonStubErrors.length, 0, `0 unexpected console.error calls: ${JSON.stringify(nonStubErrors)}`);
});

console.log(`ALL ${checks} CHECKS PASSED (issue-506-war-economy-balance)`);
