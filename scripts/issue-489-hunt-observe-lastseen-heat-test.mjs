/**
 * Issue #489 — Agent API `observe().jobs.offers[]` and `observe().jobs.active[]`
 * publish derived `lastSeen` (#271 static haunt phrase) and `heat: { bounty, tier }`
 * (#272/#315 danger tier + posted quarry bounty) on live `hunt-*` rows through
 * one shared read-only desk evaluator (`huntLastSeenPhrase` / `huntHeatOf`),
 * matching `bounty-pirate-*` shape and the Jobs card text while failing closed
 * on stale or missing records.
 *
 * Zero new WORLD_FIELDS, zero Math.random() draws, zero live coordinates/handles,
 * API VERSION stays 2.
 *
 * Run: npm run test:hunt-observe-parity
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS } from '../src/game/state.js';
import { huntLastSeenPhrase, huntHeatOf } from '../src/systems/station.js';
import { WORLD_FIELDS } from '../src/game/save.js';

seedBootRandom();
const dom = installDomStubs();
const boot = await bootGameSystems();
const { ctx, systems } = boot;
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS', label); };

const nodes = () => [...dom.walkDom(document.body)];
const byClass = (cls) => nodes().filter((n) => String(n.className).split(' ').includes(cls));
const texts = (cls) => byClass(cls).map((n) => String(n.textContent));

const openBoard = () => ctx.stationDesk.selectService('jobs');
const observe = () => window.rimward.observe();
const jobRows = () => {
  const obs = observe();
  return [...(obs.jobs?.offers ?? []), ...(obs.jobs?.active ?? [])];
};
const rawHunts = (sysId = ctx.world.currentSystem, state = null) => ctx.world.jobs.filter((j) =>
  j && j.kind === 'hunt' && j.originSystem === sysId && (state ? j.state === state : true));
const bankOf = (sysId = ctx.world.currentSystem) => ctx.world.recordBanks?.[sysId] ?? ctx.world.records ?? [];
const recordById = (id, sysId = ctx.world.currentSystem) => bankOf(sysId).find((r) => r && r.id === id) ?? null;

function assertZeroRng(label, fn) {
  const realRandom = Math.random;
  let calls = 0;
  Math.random = () => { calls++; return realRandom(); };
  try {
    return fn();
  } finally {
    Math.random = realRandom;
    assert.equal(calls, 0, `${label}: must make 0 Math.random() calls (made ${calls})`);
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

for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 200000;

// ---------------------------------------------------------------------------
// A. Pure desk evaluators: fail-closed, prototype-safe, zero-RNG, all haunt shapes.
// ---------------------------------------------------------------------------
check('A1 pure evaluators fail closed on malformed, non-hunt, non-live, and prototype-inherited inputs', () => {
  const def = SYSTEMS.freehold;
  const sp = def.station.position;
  const validRec = {
    id: 'rec-9900',
    name: 'Test Reaver',
    classKey: 'cutter',
    role: 'pirate',
    system: 'freehold',
    state: 'enroute',
    bounty: 525,
    route: [
      [sp[0] + 600, sp[1], sp[2]],
      [sp[0] + 350, sp[1], sp[2] + 150],
    ],
  };
  const validJob = {
    id: 'hunt-freehold-99',
    kind: 'hunt',
    state: 'offered',
    originSystem: 'freehold',
    recordId: validRec.id,
    target: validRec.name,
    reward: 525,
  };
  const mockCtx = { world: { currentSystem: 'freehold', recordBanks: { freehold: [validRec] } } };

  assertZeroRng('pure evaluator edge matrix', () => {
    assert.equal(huntLastSeenPhrase(null, validJob), null);
    assert.equal(huntHeatOf(null, validJob), null);
    assert.equal(huntLastSeenPhrase({}, validJob), null);
    assert.equal(huntHeatOf({}, validJob), null);
    assert.equal(huntLastSeenPhrase(mockCtx, null), null);
    assert.equal(huntHeatOf(mockCtx, null), null);

    // Non-hunt job kind and non-live states fail closed.
    assert.equal(huntLastSeenPhrase(mockCtx, { ...validJob, kind: 'bounty' }), null);
    assert.equal(huntHeatOf(mockCtx, { ...validJob, kind: 'bounty' }), null);
    for (const badState of ['done', 'failed', 'lapsed', '']) {
      assert.equal(huntLastSeenPhrase(mockCtx, { ...validJob, state: badState }), null);
      assert.equal(huntHeatOf(mockCtx, { ...validJob, state: badState }), null);
    }

    // Prototype-inherited job fields fail closed.
    const inheritedJob = Object.create(validJob);
    assert.equal(huntLastSeenPhrase(mockCtx, inheritedJob), null);
    assert.equal(huntHeatOf(mockCtx, inheritedJob), null);

    // Reserved / invalid / mismatched originSystem or recordId fail closed.
    for (const badSys of ['__proto__', 'constructor', 'prototype', 'not_a_system', 'veridian']) {
      assert.equal(huntLastSeenPhrase(mockCtx, { ...validJob, originSystem: badSys }), null);
      assert.equal(huntHeatOf(mockCtx, { ...validJob, originSystem: badSys }), null);
    }
    assert.equal(huntLastSeenPhrase(mockCtx, { ...validJob, recordId: 'bad-id' }), null);
    assert.equal(huntLastSeenPhrase(mockCtx, { ...validJob, recordId: 'rec-freehold-990' }), null);
    assert.equal(huntHeatOf(mockCtx, { ...validJob, recordId: 'rec-999999' }), null);

    // Dead, captured, derelict, escaped, ace, and wrong-role records fail closed.
    for (const badPatch of [
      { state: 'dead' },
      { state: 'captured' },
      { state: 'derelict' },
      { escapedFrom: 'freehold' },
      { role: 'trader' },
      { role: 'ace' },
      { classKey: 'ace' },
      { system: 'veridian' },
    ]) {
      const c = { world: { currentSystem: 'freehold', recordBanks: { freehold: [{ ...validRec, ...badPatch }] } } };
      assert.equal(huntLastSeenPhrase(c, validJob), null, 'lastSeen null for ' + JSON.stringify(badPatch));
      assert.equal(huntHeatOf(c, validJob), null, 'heat null for ' + JSON.stringify(badPatch));
    }

    // Invalid bounty fails closed on heat; malformed route fails closed on lastSeen independently.
    for (const badBounty of [0, -50, NaN, Infinity, '525', undefined]) {
      const c = { world: { currentSystem: 'freehold', recordBanks: { freehold: [{ ...validRec, bounty: badBounty }] } } };
      assert.equal(huntHeatOf(c, validJob), null, 'heat null for bounty=' + String(badBounty));
    }
    const inheritedBountyRec = Object.assign(Object.create({ bounty: 900, reaverTier: 'veteran' }), {
      id: validRec.id, name: validRec.name, classKey: 'cutter', role: 'pirate',
      system: 'freehold', state: 'enroute', route: validRec.route,
    });
    assert.equal(huntHeatOf({ world: { currentSystem: 'freehold', recordBanks: { freehold: [inheritedBountyRec] } } }, validJob), null);

    const noRouteCtx = { world: { currentSystem: 'freehold', recordBanks: { freehold: [{ ...validRec, route: [] }] } } };
    assert.equal(huntLastSeenPhrase(noRouteCtx, validJob), null, 'empty route omits lastSeen');
    assert.deepEqual(huntHeatOf(noRouteCtx, validJob), { bounty: 525, tier: 'standard' }, 'empty route still reports valid heat');

    // Surrendered living quarry on an accepted kill-contract still resolves (#357/#488).
    const surrenderedRec = { ...validRec, escape: { cond: { flags: { surrendered: true } } } };
    const surrCtx = { world: { currentSystem: 'freehold', recordBanks: { freehold: [surrenderedRec] } } };
    const acceptedJob = { ...validJob, state: 'accepted' };
    assert.match(String(huntLastSeenPhrase(surrCtx, acceptedJob)), /^working the .+lane$/);
    assert.deepEqual(huntHeatOf(surrCtx, acceptedJob), { bounty: 525, tier: 'standard' });

    // Tier classification: standard (<700), hard via bounty (>=700), hard via veteran stamp (<700).
    assert.deepEqual(huntHeatOf(mockCtx, validJob), { bounty: 525, tier: 'standard' });
    const highCtx = { world: { currentSystem: 'freehold', recordBanks: { freehold: [{ ...validRec, bounty: 749.6 }] } } };
    assert.deepEqual(huntHeatOf(highCtx, validJob), { bounty: 750, tier: 'hard' });
    const vetCtx = { world: { currentSystem: 'freehold', recordBanks: { freehold: [{ ...validRec, bounty: 550, reaverTier: 'veteran' }] } } };
    assert.deepEqual(huntHeatOf(vetCtx, validJob), { bounty: 550, tier: 'hard' });
  });
});

check('A2 huntLastSeenPhrase derives all four #271 static haunt shapes', () => {
  const def = SYSTEMS.freehold;
  const sp = def.station.position;
  const fieldCenter = def.field.center;
  const gatePos = def.gates[0].position;
  const job = {
    id: 'hunt-freehold-88', kind: 'hunt', state: 'offered',
    originSystem: 'freehold', recordId: 'rec-8800', target: 'Shape Reaver', reward: 500,
  };
  const evalRoute = (route) => huntLastSeenPhrase({
    world: {
      currentSystem: 'freehold',
      recordBanks: {
        freehold: [{
          id: job.recordId, name: job.target, classKey: 'cutter', role: 'pirate',
          system: 'freehold', state: 'enroute', bounty: 500, route,
        }],
      },
    },
  }, job);

  assert.match(String(evalRoute([[fieldCenter[0], fieldCenter[1], fieldCenter[2]]])), /^holding near the /);
  assert.match(String(evalRoute([[gatePos[0], gatePos[1], gatePos[2]]])), /^seen near the (gate to |system gate)/);
  assert.match(String(evalRoute([[sp[0] + 600, sp[1], sp[2]]])), /^working the .+–gate lane$/);
  assert.match(String(evalRoute([[sp[0] + 50, sp[1], sp[2]]])), /^loitering just off /);
});

// ---------------------------------------------------------------------------
// B. Live booted board: offered & accepted STANDARD hunt rows + DOM & bounty parity.
// ---------------------------------------------------------------------------
check('B1 offered standard hunt rows publish lastSeen and heat matching Jobs card and desk', () => {
  dock('freehold');
  openBoard();
  const offeredRaw = rawHunts('freehold', 'offered');
  assert.ok(offeredRaw.length >= 1, 'Freehold posts at least one hunt');

  const obs = assertZeroRng('observe() with offered hunts', () => observe());
  assert.equal(obs.v, 2, 'API VERSION stays 2');
  const cardDetails = texts('job-detail');

  for (const raw of offeredRaw) {
    const rec = recordById(raw.recordId, 'freehold');
    assert.ok(rec, 'bound pirate record exists for ' + raw.id);
    const apiRow = obs.jobs.offers.find((j) => j.id === raw.id);
    assert.ok(apiRow, 'offered hunt appears in observe().jobs.offers: ' + raw.id);

    const deskPhrase = ctx.stationDesk.huntLastSeenPhrase(raw);
    const deskHeat = ctx.stationDesk.peekHuntHeat(raw);
    assert.ok(typeof deskPhrase === 'string' && deskPhrase.length > 0, 'desk derives lastSeen');
    assert.ok(deskHeat && typeof deskHeat === 'object', 'desk derives heat');

    assert.equal(apiRow.lastSeen, deskPhrase, 'observe lastSeen matches desk verbatim');
    assert.deepEqual(apiRow.heat, deskHeat, 'observe heat matches desk verbatim');
    assert.deepEqual(Object.keys(apiRow.heat).sort(), ['bounty', 'tier'], 'heat has exact {bounty, tier} shape');
    assert.equal(apiRow.heat.bounty, Math.round(rec.bounty), 'heat.bounty equals rounded record bounty');
    assert.equal(apiRow.heat.tier, (rec.reaverTier === 'veteran' || rec.bounty >= 700) ? 'hard' : 'standard');

    // Jobs board card prints the exact same Last seen phrase.
    const card = cardDetails.find((d) => d.includes(String(raw.target)) && d.includes('witnessed kill'));
    assert.ok(card, 'Jobs card rendered for ' + raw.target);
    assert.ok(card.includes(`Last seen: ${apiRow.lastSeen}.`),
      `Jobs card quotes observe().lastSeen verbatim — expected "${apiRow.lastSeen}" in "${card}"`);

    // Honesty boundary: JSON-plain, no recordId, no bare coordinates, no persisted fields.
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(apiRow))), JSON.stringify(apiRow), 'row is JSON-plain');
    assert.ok(!/rec-/.test(apiRow.lastSeen), 'no record id in lastSeen');
    assert.ok(!/\b\d{3,}\b/.test(apiRow.lastSeen), 'no coordinates in lastSeen');
    assert.ok(!Object.hasOwn(raw, 'lastSeen'), 'lastSeen not persisted on job row');
    assert.ok(!Object.hasOwn(raw, 'heat'), 'heat not persisted on job row');

    // Parity with bounty-pirate-* row targeting the same quarry (when no wakeSite).
    const peerBounty = obs.jobs.offers.find((j) =>
      j.kind === 'bounty' && j.id.startsWith('bounty-pirate-') && j.target === apiRow.target);
    if (peerBounty && !rec.wakeSite) {
      assert.equal(apiRow.lastSeen, peerBounty.lastSeen, 'hunt lastSeen matches bounty-pirate-* lastSeen');
      assert.deepEqual(apiRow.heat, peerBounty.heat, 'hunt heat matches bounty-pirate-* heat');
    }
  }
});

check('B2 accepting a standard hunt keeps lastSeen and heat while docked and in flight', () => {
  const raw = rawHunts('freehold', 'offered')[0];
  assert.ok(raw, 'an offered standard hunt is available');
  const expectedPhrase = ctx.stationDesk.huntLastSeenPhrase(raw);
  const expectedHeat = ctx.stationDesk.peekHuntHeat(raw);
  assert.equal(expectedHeat.tier, 'standard', 'starter Freehold cast hunt is standard tier');

  const res = ctx.stationDesk.acceptJob({ id: raw.id });
  assert.equal(res.ok, true, 'acceptJob succeeded for ' + raw.id);

  // Docked active row check + DOM parity.
  openBoard();
  const dockedActive = observe().jobs.active.find((j) => j.id === raw.id);
  assert.ok(dockedActive, 'accepted hunt appears in observe().jobs.active while docked');
  assert.equal(dockedActive.lastSeen, expectedPhrase, 'docked active lastSeen preserved');
  assert.deepEqual(dockedActive.heat, expectedHeat, 'docked active heat preserved');
  const card = texts('job-detail').find((d) => d.includes(String(raw.target)) && d.includes('witnessed kill'));
  assert.ok(card && card.includes(`Last seen: ${dockedActive.lastSeen}.`), 'accepted Jobs card matches active lastSeen');

  // Undock: active row stays observable with lastSeen + heat in flight; offers empty.
  ctx.stationDesk.undock();
  assert.equal(ctx.flags.docked, false, 'undocked into flight');
  const flightObs = assertZeroRng('in-flight observe()', () => observe());
  assert.equal(flightObs.jobs.offers.length, 0, 'offers empty in flight');
  const flightActive = flightObs.jobs.active.find((j) => j.id === raw.id);
  assert.ok(flightActive, 'accepted hunt stays in observe().jobs.active in flight');
  assert.equal(flightActive.lastSeen, expectedPhrase, 'in-flight active lastSeen preserved');
  assert.deepEqual(flightActive.heat, expectedHeat, 'in-flight active heat preserved');
});

// ---------------------------------------------------------------------------
// C. Offered & accepted HARD hunt rows (high-bounty >= 700 + veteran stamp) & cross-system.
// ---------------------------------------------------------------------------
check('C1 offered and accepted hard hunt rows publish hard heat and matching lastSeen', () => {
  dock('freehold');
  // Clear currently offered local hunts so our seeded veteran quarry claims a fresh board slot.
  for (let i = ctx.world.jobs.length - 1; i >= 0; i--) {
    const j = ctx.world.jobs[i];
    if (j && j.kind === 'hunt' && j.originSystem === 'freehold' && j.state === 'offered') {
      ctx.world.jobs.splice(i, 1);
    }
  }
  const bank = bankOf('freehold');
  const def = SYSTEMS.freehold;
  const fc = def.field.center;
  const hardRec = {
    id: 'rec-4890',
    name: 'Marrow Tooth',
    classKey: 'cutter',
    faction: 'independent',
    role: 'pirate',
    system: 'freehold',
    state: 'enroute',
    bounty: 750,
    reaverTier: 'veteran',
    resolve: 70,
    route: [
      [fc[0], fc[1], fc[2]],
      [fc[0] + 120, fc[1], fc[2] + 80],
    ],
    leg: 0,
    legT: 0.25,
    dir: 1,
  };
  // Put at front so syncHuntJobs selects it cleanly into the open slot.
  bank.unshift(hardRec);
  openBoard();

  const hardRaw = rawHunts('freehold', 'offered').find((j) => j.recordId === hardRec.id);
  assert.ok(hardRaw, 'board posted hunt for veteran Marrow Tooth');

  const obs = observe();
  const apiOffer = obs.jobs.offers.find((j) => j.id === hardRaw.id);
  assert.ok(apiOffer, 'hard hunt appears in observe().jobs.offers');
  assert.deepEqual(apiOffer.heat, { bounty: 750, tier: 'hard' }, 'offered hard hunt publishes {bounty:750, tier:"hard"}');
  assert.match(String(apiOffer.lastSeen), /^holding near the /, 'ore-field route publishes field haunt phrase');

  const cardDetail = texts('job-detail').find((d) => d.includes('Marrow Tooth') && d.includes('witnessed kill'));
  assert.ok(cardDetail && cardDetail.includes(`Last seen: ${apiOffer.lastSeen}.`), 'hard Jobs card matches lastSeen');
  const warnNote = texts('job-state').find((t) => t.includes('HARDENED QUARRY'));
  assert.ok(warnNote, 'hard Jobs card prints HARDENED QUARRY warning');

  // Verify veteran stamp also forces hard tier when bounty < 700.
  hardRec.bounty = 550;
  const lowVetOffer = observe().jobs.offers.find((j) => j.id === hardRaw.id);
  assert.deepEqual(lowVetOffer.heat, { bounty: 550, tier: 'hard' }, 'veteran stamp keeps hard tier below 700');
  hardRec.bounty = 750;

  // Accept the hard hunt and verify active row docked, in flight, and from another system.
  const acc = ctx.stationDesk.acceptJob({ id: hardRaw.id });
  assert.equal(acc.ok, true, 'acceptJob succeeded for hard hunt');
  const activeDocked = observe().jobs.active.find((j) => j.id === hardRaw.id);
  assert.ok(activeDocked, 'accepted hard hunt in observe().jobs.active');
  assert.equal(activeDocked.lastSeen, apiOffer.lastSeen);
  assert.deepEqual(activeDocked.heat, { bounty: 750, tier: 'hard' });

  // Cross-system observation: jumping to veridian still resolves Freehold's bank record.
  ctx.stationDesk.undock();
  const prevSys = ctx.world.currentSystem;
  ctx.world.currentSystem = 'veridian';
  const crossObs = observe();
  const crossActive = crossObs.jobs.active.find((j) => j.id === hardRaw.id);
  assert.ok(crossActive, 'accepted Freehold hunt stays in active list from veridian');
  assert.equal(crossActive.lastSeen, apiOffer.lastSeen, 'cross-system lastSeen resolves from origin bank');
  assert.deepEqual(crossActive.heat, { bounty: 750, tier: 'hard' }, 'cross-system heat resolves from origin bank');
  ctx.world.currentSystem = prevSys;
});

// ---------------------------------------------------------------------------
// D. Fail-closed on stale/missing records & malformed desk outputs.
// ---------------------------------------------------------------------------
check('D1 stale, dead, captured, derelict, escaped, and missing hunt records omit lastSeen and heat', () => {
  const hardRaw = ctx.world.jobs.find((j) => j && j.kind === 'hunt' && j.recordId === 'rec-4890' && j.state === 'accepted');
  assert.ok(hardRaw, 'accepted hard hunt exists for stale tests');
  const hardRec = recordById('rec-4890', 'freehold');
  assert.ok(hardRec, 'hard record exists in bank');

  for (const staleState of ['dead', 'captured', 'derelict']) {
    hardRec.state = staleState;
    const row = observe().jobs.active.find((j) => j.id === hardRaw.id);
    assert.ok(row, 'row still observed before cleanup tick');
    assert.ok(!Object.hasOwn(row, 'lastSeen'), `state=${staleState} omits lastSeen`);
    assert.ok(!Object.hasOwn(row, 'heat'), `state=${staleState} omits heat`);
  }
  hardRec.state = 'enroute';

  hardRec.escapedFrom = 'freehold';
  let row = observe().jobs.active.find((j) => j.id === hardRaw.id);
  assert.ok(!Object.hasOwn(row, 'lastSeen'), 'escaped quarry omits lastSeen');
  assert.ok(!Object.hasOwn(row, 'heat'), 'escaped quarry omits heat');
  delete hardRec.escapedFrom;

  // Missing record in bank fails closed.
  const ghostJob = {
    id: 'hunt-freehold-999', kind: 'hunt', state: 'accepted',
    originSystem: 'freehold', recordId: 'rec-999999',
    target: 'Ghost Reaver', title: 'Hunt Ghost Reaver', reward: 600, need: 1, progress: 0,
  };
  ctx.world.jobs.push(ghostJob);
  row = observe().jobs.active.find((j) => j.id === ghostJob.id);
  assert.ok(row, 'missing-record hunt still observed cleanly');
  assert.ok(!Object.hasOwn(row, 'lastSeen'), 'missing record omits lastSeen');
  assert.ok(!Object.hasOwn(row, 'heat'), 'missing record omits heat');
  ctx.world.jobs.pop();

  // Confirm live record restores both fields once healthy again.
  row = observe().jobs.active.find((j) => j.id === hardRaw.id);
  assert.ok(typeof row.lastSeen === 'string' && row.lastSeen.length > 0, 'restored live record publishes lastSeen');
  assert.deepEqual(row.heat, { bounty: 750, tier: 'hard' }, 'restored live record publishes heat');
});

check('D2 agent-observe filters malformed or missing hunt desk responses and keeps non-hunt rows plain', () => {
  const hardRaw = ctx.world.jobs.find((j) => j && j.kind === 'hunt' && j.recordId === 'rec-4890' && j.state === 'accepted');
  assert.ok(hardRaw, 'accepted hunt exists');
  const origPhrase = ctx.stationDesk.huntLastSeenPhrase;
  const origHeat = ctx.stationDesk.peekHuntHeat;

  try {
    for (const badHeat of [
      null,
      { bounty: 'lots', tier: 'hard' },
      { bounty: 0, tier: 'standard' },
      { bounty: -200, tier: 'standard' },
      { bounty: NaN, tier: 'hard' },
      { bounty: 750, tier: '' },
      { bounty: 750, tier: 'mythic' },
      Object.create({ bounty: 750, tier: 'hard' }),
    ]) {
      ctx.stationDesk.peekHuntHeat = () => badHeat;
      const r = observe().jobs.active.find((j) => j.id === hardRaw.id);
      assert.ok(!Object.hasOwn(r, 'heat'), 'malformed desk heat filtered: ' + JSON.stringify(badHeat));
    }

    for (const badPhrase of ['', null, 42, {}]) {
      ctx.stationDesk.huntLastSeenPhrase = () => badPhrase;
      const r = observe().jobs.active.find((j) => j.id === hardRaw.id);
      assert.ok(!Object.hasOwn(r, 'lastSeen'), 'malformed desk lastSeen filtered: ' + String(badPhrase));
    }

    delete ctx.stationDesk.huntLastSeenPhrase;
    delete ctx.stationDesk.peekHuntHeat;
    const absent = observe().jobs.active.find((j) => j.id === hardRaw.id);
    assert.ok(absent && !Object.hasOwn(absent, 'lastSeen') && !Object.hasOwn(absent, 'heat'),
      'missing desk methods fail closed without throwing');
  } finally {
    ctx.stationDesk.huntLastSeenPhrase = origPhrase;
    ctx.stationDesk.peekHuntHeat = origHeat;
  }

  // Non-hunt, non-bounty jobs never carry lastSeen or heat.
  dock('freehold');
  openBoard();
  for (const r of jobRows()) {
    if (r.kind === 'hunt' || r.kind === 'bounty') continue;
    assert.ok(!Object.hasOwn(r, 'lastSeen'), 'non-hunt/bounty carries no lastSeen: ' + r.id);
    assert.ok(!Object.hasOwn(r, 'heat'), 'non-hunt/bounty carries no heat: ' + r.id);
  }
});

check('D3 zero new WORLD_FIELDS and zero mutations to ctx.world.jobs during observe()', () => {
  assert.ok(!WORLD_FIELDS.includes('lastSeen') && !WORLD_FIELDS.includes('heat'), 'no new WORLD_FIELDS');
  const beforeJobs = JSON.stringify(ctx.world.jobs);
  const beforeBanks = JSON.stringify(ctx.world.recordBanks);
  assertZeroRng('read-only observe()', () => observe());
  assert.equal(JSON.stringify(ctx.world.jobs), beforeJobs, 'observe() never mutates ctx.world.jobs');
  assert.equal(JSON.stringify(ctx.world.recordBanks), beforeBanks, 'observe() never mutates ctx.world.recordBanks');
  for (const j of ctx.world.jobs) {
    assert.ok(!Object.hasOwn(j, 'lastSeen'), 'no lastSeen persisted on job: ' + j.id);
    assert.ok(!Object.hasOwn(j, 'heat'), 'no heat persisted on job: ' + j.id);
  }
});

console.log(`issue-489 hunt observe lastSeen/heat parity: ${checks} checks passed`);
