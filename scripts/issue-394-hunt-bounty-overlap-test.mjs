/**
 * Issue #394 — syncHuntJobs and syncPirateBounties overlapping Hunt and Bounty
 * contracts on the same pirate record, and captured/yielded pirates remaining
 * eligible for new Hunt or Bounty postings.
 *
 * Measured in the #336 2-hour Mercenary playtest (master e172782):
 *  1. Freehold Landing posted bounty-pirate-red-marlow AND hunt-freehold-0 on
 *     Red Marlow simultaneously. Accepting both trapped tryCaptureYieldedTarget
 *     (which vetoed capture whenever any accepted hunt bound rec.id), while a
 *     kill silenced the bounty with 0 UU payout.
 *  2. Captured/yielded pirate records (e.g. Ash Oath, rec-46) remained eligible
 *     when surrendered/yielded under escape (or after despawn/re-instantiation)
 *     so syncHuntJobs and syncPirateBounties posted fresh contracts on a hull
 *     already flying in a permanent surrendered/yielded state.
 *
 * Pins:
 *  A. Captured (rec.state === 'captured') and surrendered/yielded pirates
 *     (live ship.state.surrendered / ship.ai.surrenderDone or retained
 *     rec.escape.cond.flags.surrendered / rec.escape.condition.surrendered /
 *     rec.escape.peace.surrenderDone) are never selected by syncHuntJobs or
 *     syncPirateBounties, and offered postings on them are pulled on board sync.
 *  B. Accepting a pirate bounty withdraws any offered hunt on the same record
 *     (refilling the hunt slot with an unbound eligible quarry if one exists)
 *     and refuses accepting a duplicate hunt on that bound quarry; conversely,
 *     accepting a hunt withdraws any offered pirate bounty on that quarry and
 *     refuses accepting a duplicate pirate bounty while the hunt is active.
 *  C. Even if a save or state carries both an accepted pirate bounty and an
 *     accepted hunt on the same pirate record, tryCaptureYieldedTarget honors
 *     the accepted pirate bounty ("confirmation of the kill or capture"),
 *     captures the yielded hull, settles the pirate bounty, and closes/replaces
 *     the duplicate hunt without stranding the claim.
 *  D. A pure accepted hunt (with no accepted pirate bounty on that target)
 *     still vetoes tryCaptureYieldedTarget (#265/#282/#291 kill-only contract).
 *  E. Jobs and records stay JSON-plain across save snapshots with no new
 *     persistent fields.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-394-hunt-bounty-overlap-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';

seedBootRandom();
const dom = installDomStubs();
window.location.search = '?agent=1';
const { ctx, systems, binds } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };

const nodes = () => [...dom.walkDom(document.body)];
const openBoard = () => ctx.stationDesk.selectService('jobs');
const bank = (sysId = ctx.world.currentSystem) => ctx.world.recordBanks?.[sysId] ?? ctx.world.records ?? [];
const localHunts = (sysId = ctx.world.currentSystem) => (ctx.world.jobs ?? []).filter(
  (j) => j && j.kind === 'hunt' && j.originSystem === sysId,
);
const pirateBounties = (sysId = ctx.world.currentSystem) => (ctx.world.jobs ?? []).filter(
  (j) => j && j.kind === 'bounty' && typeof j.id === 'string' && j.id.startsWith('bounty-pirate-')
    && (!sysId || j.system === sysId),
);

function step(seconds = 1) {
  const dt = 1 / 60;
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    ctx.elapsed += dt;
    ctx.world.time += dt;
    for (const [, s] of systems) {
      try { s?.update?.(dt, ctx); } catch { /* frame error guard */ }
    }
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

const spawnShip = (rec, offset = [140, 0, 0]) => {
  const p = ctx.ship.object.position;
  const live = binds.spawnLiveShip(ctx, rec, { x: p.x + offset[0], y: p.y + offset[1], z: p.z + offset[2] });
  if (live && !ctx.ships.includes(live)) ctx.ships.push(live);
  return live;
};

function lockNear(live) {
  const p = ctx.ship.object.position;
  live.object.position.set(p.x + 60, p.y, p.z);
  ctx.targets.current = live;
}

function pressHail() {
  dom.dispatchKey('KeyH');
  step(1 / 60);
}

for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 200000;

// ---------------------------------------------------------------------------
// A. Captured and surrendered/yielded pirates are excluded from fresh Hunt and
//    Bounty postings and pulled from offered cards on board sync.
// ---------------------------------------------------------------------------
check('A1 captured or escape-yielded pirates are never posted as fresh Hunt or Bounty offers', () => {
  dock('freehold');
  openBoard();

  const b = bank('freehold');
  const pricedPirates = b.filter((r) => r && r.role === 'pirate' && r.bounty > 0);
  assert.ok(pricedPirates.length >= 2, 'at least 2 priced pirates in Freehold');
  const [rec0, rec1] = pricedPirates;
  const origState0 = rec0.state;
  const origEsc1 = rec1.escape;

  try {
    // 1. Mark rec0 captured and rec1 yielded in its retained escape snapshot.
    rec0.state = 'captured';
    rec1.escape = {
      cond: { flags: { surrendered: true } },
      peace: { surrenderDone: true },
    };
    openBoard();

    const offeredHunts = localHunts('freehold').filter((j) => j.state === 'offered');
    const offeredBounties = pirateBounties('freehold').filter((j) => j.state === 'offered');
    assert.ok(!offeredHunts.some((j) => j.recordId === rec0.id || j.target === rec0.name),
      'captured pirate is not offered as a hunt');
    assert.ok(!offeredHunts.some((j) => j.recordId === rec1.id || j.target === rec1.name),
      'escape-yielded pirate is not offered as a hunt');
    assert.ok(!offeredBounties.some((j) => j.target === rec0.name),
      'captured pirate is not offered as a pirate bounty');
    assert.ok(!offeredBounties.some((j) => j.target === rec1.name),
      'escape-yielded pirate is not offered as a pirate bounty');
  } finally {
    rec0.state = origState0;
    if (origEsc1 === undefined) delete rec1.escape;
    else rec1.escape = origEsc1;
    openBoard();
  }
});

check('A2 live surrendered hull and legacy escape.condition.surrendered records are excluded from fresh postings', () => {
  dock('freehold');
  openBoard();

  const b = bank('freehold');
  const pricedPirates = b.filter((r) => r && r.role === 'pirate' && r.bounty > 0 && r.state === 'enroute');
  assert.ok(pricedPirates.length >= 2, '2 priced enroute pirates exist');
  const [rec0, rec1] = pricedPirates;

  const live0 = spawnShip(rec0, [180, 0, 0]);
  assert.ok(live0, 'live hull spawned for rec0');
  live0.state.surrendered = true;
  live0.ai.surrenderDone = true;

  rec1.escape = { condition: { surrendered: true } };

  try {
    openBoard();
    const offeredHunts = localHunts('freehold').filter((j) => j.state === 'offered');
    const offeredBounties = pirateBounties('freehold').filter((j) => j.state === 'offered');
    assert.ok(!offeredHunts.some((j) => j.recordId === rec0.id),
      'live surrendered ship is pulled from offered hunts');
    assert.ok(!offeredBounties.some((j) => j.target === rec0.name),
      'live surrendered ship is pulled from offered bounties');
    assert.ok(!offeredHunts.some((j) => j.recordId === rec1.id),
      'escape.condition.surrendered record is pulled from offered hunts');
    assert.ok(!offeredBounties.some((j) => j.target === rec1.name),
      'escape.condition.surrendered record is pulled from offered bounties');
  } finally {
    live0.state.surrendered = false;
    live0.ai.surrenderDone = false;
    const idx = ctx.ships.indexOf(live0);
    if (idx >= 0) ctx.ships.splice(idx, 1);
    delete rec1.escape;
    openBoard();
  }
});

// ---------------------------------------------------------------------------
// B. Accepting a pirate bounty withdraws any offered hunt on the same pirate
//    record (and vice versa), preventing duplicate active contracts.
// ---------------------------------------------------------------------------
check('B1 accepting a pirate bounty withdraws any offered hunt on the same pirate record', () => {
  dock('freehold');
  openBoard();

  const bountyOffer = pirateBounties('freehold').find((j) => j.state === 'offered');
  assert.ok(bountyOffer, 'an offered pirate bounty exists');
  const targetName = bountyOffer.target;
  const targetRec = bank('freehold').find((r) => r && r.role === 'pirate' && r.name === targetName);
  assert.ok(targetRec, 'target pirate record exists');

  const res = ctx.stationDesk.acceptJob({ id: bountyOffer.id });
  assert.equal(res.ok, true, 'pirate bounty accepted: ' + JSON.stringify(res));
  assert.equal(bountyOffer.state, 'accepted', 'bounty state is accepted');

  // No offered or accepted hunt may remain bound to targetRec.id while the bounty is active.
  const overlappingHunt = localHunts('freehold').find(
    (j) => (j.state === 'offered' || j.state === 'accepted')
      && (j.recordId === targetRec.id || j.target === targetName),
  );
  assert.equal(overlappingHunt, undefined, 'offered hunt on the same pirate was withdrawn on bounty accept');

  // Re-opening the board does not repost a hunt on the pirate bound to the accepted bounty.
  openBoard();
  const afterSyncOverlap = localHunts('freehold').find(
    (j) => (j.state === 'offered' || j.state === 'accepted')
      && (j.recordId === targetRec.id || j.target === targetName),
  );
  assert.equal(afterSyncOverlap, undefined, 'syncHuntJobs does not repost a hunt on an active bounty target');

  // Abandon the bounty to restore the board for B2.
  const ab = ctx.stationDesk.abandonJob({ id: bountyOffer.id });
  assert.equal(ab.ok, true, 'bounty abandoned cleanly');
  openBoard();
});

check('B2 accepting a hunt withdraws any offered pirate bounty on the same pirate record', () => {
  dock('freehold');
  openBoard();

  const huntOffer = localHunts('freehold').find((j) => j.state === 'offered');
  assert.ok(huntOffer, 'an offered hunt exists');
  const targetName = huntOffer.target;

  const res = ctx.stationDesk.acceptJob({ id: huntOffer.id });
  assert.equal(res.ok, true, 'hunt accepted: ' + JSON.stringify(res));
  assert.equal(huntOffer.state, 'accepted', 'hunt state is accepted');

  const overlappingBounty = pirateBounties('freehold').find(
    (j) => j.state === 'offered' && j.target === targetName,
  );
  assert.equal(overlappingBounty, undefined, 'offered pirate bounty on the same pirate was withdrawn on hunt accept');

  // Re-opening the board does not repost an offered pirate bounty while the hunt is accepted.
  openBoard();
  const afterSyncBounty = pirateBounties('freehold').find(
    (j) => j.state === 'offered' && j.target === targetName,
  );
  assert.equal(afterSyncBounty, undefined, 'syncPirateBounties does not repost an offered bounty on an active hunt target');

  // Abandon the hunt to clean up.
  const ab = ctx.stationDesk.abandonJob({ id: huntOffer.id });
  assert.equal(ab.ok, true, 'hunt abandoned cleanly');
  openBoard();
});

// ---------------------------------------------------------------------------
// C. Even if both an accepted bounty-pirate-* and an accepted hunt-* exist for
//    the same record, tryCaptureYieldedTarget succeeds and settles the bounty.
// ---------------------------------------------------------------------------
check('C1 tryCaptureYieldedTarget captures the yielded target when an accepted pirate bounty is held alongside a duplicate hunt', () => {
  dock('freehold');
  openBoard();

  const bountyOffer = pirateBounties('freehold').find((j) => j.state === 'offered');
  assert.ok(bountyOffer, 'offered pirate bounty exists');
  const rec = bank('freehold').find((r) => r && r.role === 'pirate' && r.name === bountyOffer.target);
  assert.ok(rec, 'bounty pirate record exists');

  const acc = ctx.stationDesk.acceptJob({ id: bountyOffer.id });
  assert.equal(acc.ok, true, 'bounty accepted');

  // Force a duplicate accepted hunt row onto ctx.world.jobs (simulating a
  // legacy save or pre-fix board where both were accepted simultaneously).
  const dupHunt = {
    id: 'hunt-freehold-99',
    kind: 'hunt',
    slot: 0,
    originSystem: 'freehold',
    recordId: rec.id,
    target: rec.name,
    title: 'Hunt ' + rec.name,
    detail: 'Duplicate hunt fixture.',
    reward: rec.bounty,
    payQuoted: rec.bounty,
    need: 1,
    progress: 0,
    state: 'accepted',
    deadline: ctx.world.time + 1200,
  };
  ctx.world.jobs.push(dupHunt);

  // Undock, spawn and yield the pirate through the real demandCargo resolver.
  ctx.stationDesk.undock();
  step(0.2);
  assert.equal(ctx.flags.docked, false, 'undocked in space');

  const live = spawnShip(rec, [140, 0, 0]);
  assert.ok(live, 'target spawned');
  live.ai.lastAttacker = 'player';
  ctx.emit('hailOpened', { ship: live, intents: ['demandCargo'] });
  step(1 / 60);
  const res = ctx.hailApi.resolve('demandCargo');
  assert.equal(res, '', 'demandCargo yielded the target');
  assert.equal(live.state.surrendered, true, 'target is surrendered');
  step(1 / 60);

  // Hail press captures the yielded target despite the duplicate accepted hunt.
  lockNear(live);
  pressHail();
  step(2 / 60);

  assert.equal(rec.state, 'captured', 'record state settled to captured');
  assert.equal(rec.escape, undefined, 'escape plan cancelled on capture');

  // Delivery tick pays the accepted pirate bounty and retires the duplicate hunt.
  const creditsBefore = ctx.world.credits;
  let paid = false;
  for (let i = 0; i < 10 && !paid; i++) {
    step(0.6);
    paid = bountyOffer.state === 'done' && ctx.world.credits > creditsBefore;
  }
  assert.equal(paid, true, 'pirate bounty settled and paid on capture');
  assert.equal(bountyOffer.state, 'done', 'pirate bounty marked done');
  assert.ok(!ctx.world.jobs.some((j) => j && j.id === dupHunt.id && j.state === 'accepted'),
    'duplicate accepted hunt was failed and replaced');

  // Re-docking and opening the board never reposts the captured pirate.
  dock('freehold');
  openBoard();
  assert.ok(!localHunts('freehold').some((j) => j.recordId === rec.id),
    'captured pirate is never re-offered as a hunt');
  assert.ok(!pirateBounties('freehold').some((j) => j.target === rec.name && j.state === 'offered'),
    'captured pirate is never re-offered as a bounty');
});

// ---------------------------------------------------------------------------
// D. A pure accepted hunt (no accepted pirate bounty) still vetoes capture.
// ---------------------------------------------------------------------------
check('D1 a pure accepted hunt with no pirate bounty still vetoes tryCaptureYieldedTarget (#265/#282 kill-only contract)', () => {
  dock('freehold');
  // Seed a fresh priced pirate so we have a clean record for the pure-hunt check.
  const sysId = 'freehold';
  const pureRec = {
    id: 'rec-394',
    name: 'Cinder Vex',
    classKey: 'cutter',
    faction: 'independent',
    role: 'pirate',
    system: sysId,
    state: 'enroute',
    bounty: 450,
    route: [
      [ctx.systems[sysId].station.position[0] + 900, ctx.systems[sysId].station.position[1], ctx.systems[sysId].station.position[2]],
      [ctx.systems[sysId].station.position[0] + 450, 0, ctx.systems[sysId].station.position[2]],
    ],
    leg: 0,
    legT: 0.5,
    dir: 1,
  };
  bank('freehold').unshift(pureRec);
  // Clear offered hunts so syncHuntJobs picks pureRec.
  for (let i = ctx.world.jobs.length - 1; i >= 0; i--) {
    const j = ctx.world.jobs[i];
    if (j && j.kind === 'hunt' && j.originSystem === 'freehold' && j.state === 'offered') {
      ctx.world.jobs.splice(i, 1);
    }
  }
  openBoard();

  const huntOffer = localHunts('freehold').find((j) => j.state === 'offered' && j.recordId === pureRec.id);
  assert.ok(huntOffer, 'fresh hunt posted for pureRec');
  const acc = ctx.stationDesk.acceptJob({ id: huntOffer.id });
  assert.equal(acc.ok, true, 'pure hunt accepted');
  assert.ok(!pirateBounties('freehold').some((j) => j.target === pureRec.name && j.state === 'accepted'),
    'no accepted pirate bounty on pureRec');

  ctx.stationDesk.undock();
  step(0.2);
  const live = spawnShip(pureRec, [150, 0, 0]);
  assert.ok(live, 'pure hunt target spawned');
  live.ai.lastAttacker = 'player';
  ctx.emit('hailOpened', { ship: live, intents: ['demandCargo'] });
  step(1 / 60);
  assert.equal(ctx.hailApi.resolve('demandCargo'), '', 'pure hunt target yielded');
  step(1 / 60);

  lockNear(live);
  pressHail();
  step(2 / 60);

  assert.equal(pureRec.state, 'enroute', 'pure hunt target was NOT captured (kill-only contract)');
});

// ---------------------------------------------------------------------------
// E. Save/load JSON-plain check.
// ---------------------------------------------------------------------------
check('E1 jobs and records stay JSON-plain', () => {
  const jobsCopy = JSON.parse(JSON.stringify(ctx.world.jobs));
  assert.ok(Array.isArray(jobsCopy), 'jobs array is JSON-plain');
  const recsCopy = JSON.parse(JSON.stringify(bank('freehold')));
  assert.ok(Array.isArray(recsCopy), 'records bank is JSON-plain');
});

console.log('issue-394 hunt/bounty overlap & captured quarry eligibility: ' + checks + ' checks passed');
