/**
 * Issue #504 regression test — lockout-aware war contract postings (`warDestId` /
 * `warJobDest` / `warLockedDests`) and brokered remote restitution
 * (`REMOTE_RESTITUTION_UU = 1500`) for `#494` gate-locked factions (`< -25`).
 *
 * Covers:
 *  A. Pure war-border resolution (`warCandidateDests`, `warDestId`, `warJobDest`,
 *     `warLockedDests`): multi-neighbor fallback (`veridian -> redmarch` when
 *     `freehold < -25`), single-neighbor `null` when locked, `-25` exact boundary,
 *     tamper-resistant `warJobDest`, prototype safety, 0 RNG draws.
 *  B. Pure brokered restitution (`REMOTE_RESTITUTION_UU`, `isBrokerDock`,
 *     `isGateLockedFaction`, `remoteRestitutionFactions`, `applyRemoteRestitution`):
 *     exact pricing, `JUMP_REFUSE_SKIP` & own-dock exclusions, `veil` (`unknowables`)
 *     exclusion, Beautiful graft `-10` cap preservation while still clearing `< -25`
 *     lockout, shortfall/standing/dock/proto fail-closed reasons, 0 RNG draws.
 *  C. Employer Jobs board & war lifecycle (`#332` live defect):
 *     - `veridian` with `freehold: -29` prunes unreachable `freehold` offers,
 *       switches to `redmarch`, renders `WAR —` lockout note, survives save/restore
 *       and mid-contract `freehold` unlock, settles exact `veridian +2` / `redledger -2`.
 *     - `freehold` with `veridian: -29` withholds unreachable war cards (`war: 0`),
 *       renders `WAR —` withheld note pointing to Standing (9), refuses stale locked
 *       accept with `token: 'jumpRefused'`, while keeping already-accepted contracts
 *       intact and completable.
 *     - `veridian` with BOTH `freehold: -29` and `redledger: -28` posts `0` war cards
 *       and names both locked factions on the Jobs board.
 *  D. Standing (Digit 9) brokered restitution UI & Agent API `stationAction`:
 *     - Arm/cancel via Escape, shortfall message, arm/confirm deducting exact `1500 UU`,
 *       clearing `< -25` lockout to `0`, healing `#494` standing-blocked `world.nav`,
 *       restoring `freehold` war offers, and coexisting cleanly with local `1200 UU`
 *       restitution.
 *  E. Architecture invariants: `0` new `WORLD_FIELDS`, Agent API `VERSION === 2`,
 *     JSON-plain save state, Wave 83/111 source contracts (`no 'restitution'`,
 *     `no innerHTML`), and `standingLiveNotes` copy parity.
 *
 * Run: npm run test:war-lockout-restitution
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS, FACTIONS } from '../src/game/state.js';
import { WORLD_FIELDS, restore } from '../src/game/save.js';
import { destJumpRefused, JUMP_REFUSE_STANDING, JUMP_REFUSE_SKIP } from '../src/game/jump.js';
import {
  RESTITUTION_UU,
  REMOTE_RESTITUTION_UU,
  isBrokerDock,
  isGateLockedFaction,
  remoteRestitutionFactions,
  remoteRestitutionOffered,
  remoteRestitutionShort,
  applyRemoteRestitution,
} from '../src/game/restitution.js';
import {
  warCandidateDests,
  warDestId,
  warJobDest,
  warLockedDests,
  resolveWarRecord,
  standingLiveNotes,
} from '../src/systems/station.js';
import { VERSION as AGENT_API_VERSION } from '../src/game/agent-schema.js';

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];
const nav = systems.find(([n]) => n === 'nav')[1];
const save = systems.find(([n]) => n === 'save')[1];

let checks = 0;
const check = async (label, fn) => { await fn(); checks++; console.log('PASS', label); };

const nodes = () => [...dom.walkDom(document.body)];
const byClass = (cls) => nodes().filter((n) => String(n.className).split(' ').includes(cls));
const overlayText = () => nodes().map((n) => String(n.textContent ?? '')).join('\n');
const openBoard = () => ctx.stationDesk.selectService('jobs');
const openStanding = () => ctx.stationDesk.selectService('epics');
const observe = () => window.rimward.observe();
const act = (name, args = {}) => window.rimward.act({ v: 2, name, args });
const warOffers = () => observe().jobs.offers.filter((o) => o.kind === 'war');

function step(seconds = 1) {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    ctx.world.time += 1 / 60;
    ctx.elapsed += 1 / 60;
    station.update(1 / 60);
    world.update(1 / 60);
    nav.update(1 / 60);
    save.update(1 / 60);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function loadSystem(id) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  ctx.flags.docked = false;
  ctx.world.currentSystem = id;
  ctx.lastEvents = [{ type: 'systemLoaded', to: id }];
  world.update(0);
  nav.update(0);
  ctx.lastEvents = [];
}

function dock(id) {
  loadSystem(id);
  const p = ctx.systems[id].station.position;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  station.update(1 / 60); ctx.lastEvents = ctx.events; ctx.events = [];
  ctx.input.dockPressed = false;
  ctx.lastEvents = [];
  assert.equal(ctx.flags.docked, true, `docked at ${id}`);
}

for (const el of nodes()) if (el.dataset?.titleAction === 'new') { el.click(); break; }
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
ctx.agent.optIn = true;
ctx.world.credits = 20000;

// ---------------------------------------------------------------------------
// A. Pure war-border & lockout helpers
// ---------------------------------------------------------------------------
await check('A1 warCandidateDests & warDestId handle multi-neighbor fallback, -25 boundary, and 0 RNG', () => {
  const realRandom = Math.random;
  let draws = 0;
  Math.random = () => { draws++; return realRandom(); };
  try {
    assert.deepEqual(warCandidateDests('veridian'), ['freehold', 'redmarch'], 'veridian has freehold & redmarch war candidates');
    assert.deepEqual(warCandidateDests('freehold'), ['veridian'], 'freehold has single veridian war candidate');
    assert.deepEqual(warCandidateDests('lastbeacon'), ['cg_vigil'], 'lastbeacon skips 0-patrol neighbors to cg_vigil');

    assert.equal(warDestId('veridian'), 'freehold', '1-arg warDestId preserves structural primary');
    assert.equal(warDestId('veridian', null), 'freehold', 'null reputation preserves structural primary');
    assert.equal(warDestId('veridian', { freehold: 0 }), 'freehold', 'neutral freehold stays primary');
    assert.equal(warDestId('veridian', { freehold: JUMP_REFUSE_STANDING }), 'freehold', 'exact -25 Suspect does NOT lock');
    assert.equal(warDestId('veridian', { freehold: JUMP_REFUSE_STANDING - 1 }), 'redmarch', '-26 Marked pivots veridian to redmarch');
    assert.equal(warDestId('veridian', { freehold: -29, redledger: -25 }), 'redmarch', 'redledger -25 stays open when freehold locked');
    assert.equal(warDestId('veridian', { freehold: -29, redledger: -26 }), null, 'both locked returns null');
    assert.deepEqual(warLockedDests('veridian', { freehold: -29 }), ['freehold'], 'warLockedDests reports freehold');
    assert.deepEqual(warLockedDests('veridian', { freehold: -29, redledger: -28 }), ['freehold', 'redmarch'], 'warLockedDests reports both');
    assert.deepEqual(warLockedDests('veridian', { freehold: -25 }), [], 'warLockedDests empty at -25');

    assert.equal(draws, 0, 'warDestId / warCandidateDests / warLockedDests draw 0 RNG');
  } finally {
    Math.random = realRandom;
  }
});

await check('A2 single-neighbor hubs return null when locked and fail closed on malformed/proto inputs', () => {
  const singleHubs = [
    ['freehold', 'veridian', 'veridian'],
    ['redmarch', 'veridian', 'veridian'],
    ['hollowreach', 'redmarch', 'redledger'],
    ['fx_bastion', 'freehold', 'freehold'],
    ['gc_auction', 'veridian', 'veridian'],
    ['bt_cradle', 'gc_auction', 'gilded'],
    ['blackstation', 'redmarch', 'redledger'],
    ['lastbeacon', 'cg_vigil', 'congregation'],
  ];
  for (const [origin, dest, targetFac] of singleHubs) {
    assert.equal(warDestId(origin, { [targetFac]: -25 }), dest, `${origin} open at -25`);
    assert.equal(warDestId(origin, { [targetFac]: -26 }), null, `${origin} locked -> null at -26`);
    assert.deepEqual(warLockedDests(origin, { [targetFac]: -26 }), [dest], `${origin} warLockedDests -> [${dest}]`);
  }
  for (const bad of ['__proto__', 'constructor', 'toString', 'notasystem', '', null, undefined, 42, {}]) {
    assert.deepEqual(warCandidateDests(bad), [], `warCandidateDests(${String(bad)}) fails closed`);
    assert.equal(warDestId(bad, { freehold: -30 }), null, `warDestId(${String(bad)}) fails closed`);
    assert.deepEqual(warLockedDests(bad, { freehold: -30 }), [], `warLockedDests(${String(bad)}) fails closed`);
  }
});

await check('A3 warJobDest preserves valid multi-neighbor destSystem while blocking stuffed retargeting', () => {
  const vdFh = { id: 'war-veridian-0', originSystem: 'veridian', destSystem: 'freehold' };
  const vdRm = { id: 'war-veridian-1', originSystem: 'veridian', destSystem: 'redmarch' };
  const vdStuff = { id: 'war-veridian-2', originSystem: 'veridian', destSystem: 'blackstation' };
  const fhStuff = { id: 'war-freehold-0', originSystem: 'freehold', destSystem: 'redmarch' };
  const gcStuff = { id: 'war-gc_auction-0', originSystem: 'gc_auction', destSystem: 'redmarch' };
  const protoJob = { id: 'war-__proto__-0', originSystem: '__proto__', destSystem: 'freehold' };
  const mismatch = { id: 'war-freehold-0', originSystem: 'veridian', destSystem: 'redmarch' };

  assert.equal(warJobDest(vdFh), 'freehold', 'veridian freehold job keeps freehold');
  assert.equal(warJobDest(vdRm), 'redmarch', 'veridian redmarch job keeps redmarch');
  assert.equal(warJobDest(vdStuff), 'freehold', 'veridian stuffed dest falls back to primary candidate');
  assert.equal(warJobDest(fhStuff), 'veridian', 'freehold stuffed redmarch ignored -> veridian');
  assert.equal(warJobDest(gcStuff), 'veridian', 'gc_auction stuffed redmarch ignored -> veridian');
  assert.equal(warJobDest(protoJob), null, 'proto origin fails closed');
  assert.equal(warJobDest(mismatch), null, 'mismatched id/origin fails closed');
});

// ---------------------------------------------------------------------------
// B. Pure brokered restitution invariants
// ---------------------------------------------------------------------------
await check('B1 brokered restitution constants, dock allowlist, and gate-lock predicates', () => {
  assert.equal(RESTITUTION_UU, 1200, 'local RESTITUTION_UU remains 1200');
  assert.equal(REMOTE_RESTITUTION_UU, 1500, 'REMOTE_RESTITUTION_UU is 1500');
  assert.ok(REMOTE_RESTITUTION_UU > RESTITUTION_UU, 'brokered restitution carries a premium over local dock');

  for (const okDock of ['freehold', 'veridian', 'redmarch', 'fx_bastion', 'gc_auction', 'hollowreach', 'blackstation', 'lastbeacon', 'bt_cradle']) {
    assert.equal(isBrokerDock(okDock), true, `${okDock} is a broker dock`);
  }
  assert.equal(isBrokerDock('veil'), false, 'unknowables veil is not a broker dock');
  for (const bad of ['__proto__', 'constructor', 'notasystem', '', null, undefined]) {
    assert.equal(isBrokerDock(bad), false, `isBrokerDock(${String(bad)}) fails closed`);
  }

  for (const skipFac of JUMP_REFUSE_SKIP) {
    assert.equal(isGateLockedFaction(skipFac, { [skipFac]: -100 }), false, `skip faction ${skipFac} never gate-locks`);
  }
  assert.equal(isGateLockedFaction('freehold', { freehold: -25 }), false, '-25 is not gate-locked');
  assert.equal(isGateLockedFaction('freehold', { freehold: -26 }), true, '-26 is gate-locked');
  assert.equal(isGateLockedFaction('__proto__', { __proto__: -100 }), false, 'proto faction fails closed');
});

await check('B2 applyRemoteRestitution fail-closed guards, graft cap preservation, and 0 RNG', () => {
  const realRandom = Math.random;
  let draws = 0;
  Math.random = () => { draws++; return realRandom(); };
  try {
    const emitted = [];
    const mk = (overrides = {}) => ({
      flags: { docked: true, ...(overrides.flags ?? {}) },
      world: {
        currentSystem: 'veridian',
        credits: 5000,
        reputation: { freehold: -29, veridian: -30, beautiful: -30, hollow: -40 },
        hangar: { hulls: [{ id: 'h0', grafted: false }] },
        ...(overrides.world ?? {}),
      },
      emit(type, payload) { emitted.push({ type, payload }); },
    });

    // Listing at veridian: excludes own dock flag (veridian) and non-locking (hollow), includes freehold & beautiful.
    const c1 = mk();
    assert.deepEqual(remoteRestitutionFactions(c1, 'veridian'), ['freehold', 'beautiful'],
      'lists other gate-locked factions only');
    assert.equal(remoteRestitutionOffered(c1, 'veridian', 'freehold'), true, 'offered when funded');
    assert.equal(remoteRestitutionShort(c1, 'veridian', 'freehold'), false, 'not short when funded');
    assert.equal(remoteRestitutionOffered(c1, 'veridian', 'veridian'), false, 'own dock uses local restitution');
    assert.equal(remoteRestitutionOffered(c1, 'veil', 'freehold'), false, 'veil refuses remote restitution');

    // Undocked / wrong system / veil / bad faction / local / skip / non-locked / short
    assert.equal(applyRemoteRestitution(mk({ flags: { docked: false } }), 'veridian', 'freehold').reason, 'dock');
    assert.equal(applyRemoteRestitution(mk(), 'freehold', 'beautiful').reason, 'dock');
    assert.equal(applyRemoteRestitution(mk({ world: { currentSystem: 'veil' } }), 'veil', 'freehold').reason, 'dock');
    assert.equal(applyRemoteRestitution(mk(), 'veridian', '__proto__').reason, 'faction');
    assert.equal(applyRemoteRestitution(mk(), 'veridian', 'veridian').reason, 'local');
    assert.equal(applyRemoteRestitution(mk(), 'veridian', 'hollow').reason, 'standing');
    assert.equal(applyRemoteRestitution(mk({ world: { reputation: { freehold: -25 } } }), 'veridian', 'freehold').reason, 'standing');
    assert.equal(applyRemoteRestitution(mk({ world: { credits: REMOTE_RESTITUTION_UU - 1 } }), 'veridian', 'freehold').reason, 'short');
    assert.equal(emitted.length, 0, 'failed attempts emit nothing');

    // Success for freehold: -29 -> 0, exact -1500 UU, commLine emitted
    const okRes = applyRemoteRestitution(c1, 'veridian', 'freehold');
    assert.equal(okRes.ok, true, 'freehold remote restitution succeeds');
    assert.equal(okRes.cost, REMOTE_RESTITUTION_UU, 'exact cost reported');
    assert.equal(okRes.standing, 0, 'standing returned to 0');
    assert.equal(c1.world.credits, 5000 - REMOTE_RESTITUTION_UU, 'exact 1500 UU deducted');
    assert.equal(c1.world.reputation.freehold, 0, 'reputation.freehold === 0');
    assert.equal(destJumpRefused('freehold', c1.world.reputation), false, 'freehold gate lockout lifted');
    assert.ok(emitted.some((e) => e.type === 'commLine' && /Freehold Compact/.test(e.payload.text) && /1500 UU/.test(e.payload.text)),
      'commLine receipt emitted');

    // Beautiful with grafted hull: -30 -> -10 (graft cap preserved, gate lockout < -25 still cleared!)
    const cGraft = mk({
      world: {
        currentSystem: 'veridian',
        credits: 2000,
        reputation: { beautiful: -30 },
        hangar: { hulls: [{ id: 'h0', grafted: true }] },
      },
    });
    const gRes = applyRemoteRestitution(cGraft, 'veridian', 'beautiful');
    assert.equal(gRes.ok, true, 'grafted beautiful remote restitution succeeds');
    assert.equal(cGraft.world.reputation.beautiful, -10, 'Beautiful graft -10 cap preserved');
    assert.equal(gRes.standing, -10, 'returned standing reflects graft cap');
    assert.equal(destJumpRefused('bt_cradle', cGraft.world.reputation), false, 'bt_cradle lockout lifted at -10');
    assert.equal(cGraft.world.credits, 500, 'exact 1500 UU deducted');
    assert.ok(/graft cap/i.test(gRes.line), 'receipt honestly names graft cap');

    assert.equal(draws, 0, 'remote restitution consumes 0 Math.random draws');
  } finally {
    Math.random = realRandom;
  }
});

// ---------------------------------------------------------------------------
// C. Employer Jobs board & war contract lockout behavior (#332 reproduction)
// ---------------------------------------------------------------------------
// Preload banks for veridian, freehold, and redmarch (realistic career play).
loadSystem('freehold');
loadSystem('veridian');
loadSystem('redmarch');

await check('C1 veridian with freehold:-29 pivots offered war cards to redmarch, survives save/restore & unlock, pays exact standings', () => {
  ctx.world.reputation = { freehold: 0, veridian: 0, redledger: 0 };
  dock('veridian');
  openBoard();
  step(0.1);
  const initialOffers = warOffers();
  assert.ok(initialOffers.length >= 1, 'veridian starts with offered freehold war cards');
  assert.ok(initialOffers.every((o) => o.destSystem === 'freehold'), 'initial veridian offers target freehold');

  // Drop freehold standing to -29 (exact #332 Marked lockout) while redledger stays 0.
  ctx.world.reputation.freehold = -29;
  // Even BEFORE opening Jobs, observe().jobs.offers hides gate-locked war offers (boardJobs guard).
  assert.equal(warOffers().filter((o) => o.destSystem === 'freehold').length, 0,
    'observe().jobs.offers immediately hides locked freehold offers');

  // Opening Jobs syncs the board: prunes locked freehold offers, switches to redmarch, renders WAR lockout note.
  openBoard();
  step(0.1);
  const pivoted = warOffers();
  assert.ok(pivoted.length >= 1, 'veridian posts redmarch war card when freehold is locked');
  assert.ok(pivoted.every((o) => o.destSystem === 'redmarch'),
    `all veridian war offers now target redmarch: ${JSON.stringify(pivoted)}`);
  const text = overlayText();
  assert.ok(text.includes('WAR —') && text.includes('Freehold Compact') && text.includes('Standing (9)'),
    'Jobs board explains freehold lockout and points to Standing (9)');
  assert.ok(text.includes('Ledger Anchorage (The Redmarch)') && text.includes('Red Ledger'),
    'pivoted war card renders Ledger Anchorage (The Redmarch) / Red Ledger copy (not Freehold)');

  // Accept the redmarch war contract, save & restore, THEN unlock freehold back to 0 mid-contract.
  const rmOffer = pivoted[0];
  const accRes = act('acceptJob', { id: rmOffer.id });
  assert.equal(accRes.ok, true, `accept pivoted redmarch war job: ${JSON.stringify(accRes)}`);
  const liveJob = ctx.world.jobs.find((j) => j.id === rmOffer.id && j.state === 'accepted');
  assert.ok(liveJob && liveJob.destSystem === 'redmarch', 'accepted job preserves destSystem redmarch');

  // Round-trip through save.restore
  const snap = JSON.parse(JSON.stringify({ v: 1, world: ctx.world }));
  restore(ctx, snap);
  const restoredJob = ctx.world.jobs.find((j) => j.id === rmOffer.id && j.state === 'accepted');
  assert.ok(restoredJob && restoredJob.destSystem === 'redmarch', 'redmarch war job survives save/restore');

  // Unlock freehold back to 0 while the redmarch war job is still accepted!
  ctx.world.reputation.freehold = 0;
  const boundRec = resolveWarRecord(ctx, restoredJob);
  assert.ok(boundRec && boundRec.faction === 'redledger', 'accepted redmarch war job still resolves its redledger patrol after freehold unlocks');

  // Complete the witnessed kill: must credit veridian +2 and redledger -2, NOT freehold -2!
  const credBefore = ctx.world.credits;
  const vdBefore = ctx.world.reputation.veridian ?? 0;
  const rlBefore = ctx.world.reputation.redledger ?? 0;
  const fhBefore = ctx.world.reputation.freehold ?? 0;
  boundRec.state = 'dead';
  ctx.world.incidents.push({ kind: 'destroyed', name: boundRec.name, causer: 'player' });
  step(1.0);

  assert.equal(ctx.world.credits, credBefore + restoredJob.payQuoted, 'exact war payQuoted credited');
  assert.equal(ctx.world.reputation.veridian, vdBefore + 2, 'employer veridian +2');
  assert.equal(ctx.world.reputation.redledger, rlBefore - 2, 'target redledger -2');
  assert.equal(ctx.world.reputation.freehold, fhBefore, 'freehold standing untouched');
  const replacement = ctx.world.jobs.find((j) => j.kind === 'war' && j.originSystem === 'veridian'
    && j.slot === restoredJob.slot && j.state === 'offered');
  assert.ok(replacement && replacement.destSystem === 'freehold',
    'replacement slot returns cleanly to freehold once freehold is unlocked');
});

await check('C2 freehold with veridian:-29 withholds war cards, refuses stale locked accept, and preserves already-accepted war job', () => {
  ctx.world.reputation = { freehold: 0, veridian: 0, redledger: 0 };
  dock('freehold');
  openBoard();
  step(0.1);
  const fhOffers = warOffers();
  assert.ok(fhOffers.length >= 1, 'freehold starts with veridian war cards');

  // Accept slot 0 BEFORE veridian locks; keep slot 1 offered.
  const keepId = fhOffers[0].id;
  assert.equal(act('acceptJob', { id: keepId }).ok, true, 'accept slot 0 war job before lockout');

  // Now lock veridian (-29) BEFORE re-rendering to test the stale DOM Accept closure!
  const staleOffered = ctx.world.jobs.find((j) => j.kind === 'war' && j.originSystem === 'freehold' && j.state === 'offered');
  const staleCard = byClass('job-card').find((card) => {
    const txt = [...dom.walkDom(card)].map((n) => String(n.textContent ?? '')).join(' ');
    return txt.includes('Strike ') && txt.includes('Veridian Spire');
  });
  const staleAcceptBtn = staleCard
    ? [...dom.walkDom(staleCard)].find((n) => String(n.tagName) === 'BUTTON' && /^Accept \(/.test(String(n.textContent)))
    : null;
  ctx.world.reputation.veridian = -29;

  if (staleOffered && staleAcceptBtn) {
    staleAcceptBtn.click();
    assert.equal(staleOffered.state, 'offered', 'stale locked DOM Accept button refuses without accepting');
    const staleNotice = overlayText();
    assert.ok(staleNotice.includes('Gate passage to') && staleNotice.includes('is refused') && staleNotice.includes('Standing (9)'),
      'stale locked Accept button emits gate-refused notice pointing to Standing (9)');
  }
  if (staleOffered) {
    const deskRes = ctx.stationDesk.acceptJob(staleOffered);
    assert.equal(deskRes.ok, false, 'stale locked offered war row cannot be accepted via desk API');
  }

  // Open Jobs board: offered veridian cards pruned (0 war offers), accepted contract kept + gate-locked note shown!
  openBoard();
  step(0.1);
  assert.equal(warOffers().length, 0, 'freehold posts 0 unreachable war offers while veridian < -25');
  const acceptedRow = ctx.world.jobs.find((j) => j.id === keepId && j.state === 'accepted');
  assert.ok(acceptedRow, 'already-accepted war job is preserved across target lockout');
  const text = overlayText();
  assert.ok(text.includes('WAR —') && text.includes('Veridian Combine') && text.includes('Standing (9)'),
    'withheld WAR lockout note names Veridian Combine and Standing (9)');
  assert.ok(text.includes('Gate locked') && text.includes('Standing (9)'),
    'accepted war card surfaces gate-locked recovery hint');

  // Tick delivery loop across 2s: accepted contract is NOT silently dropped; offered stays 0.
  step(2.0);
  assert.ok(ctx.world.jobs.some((j) => j.id === keepId && j.state === 'accepted'),
    'accepted war contract survives delivery ticks while target is locked');
  assert.equal(ctx.world.jobs.filter((j) => j.kind === 'war' && j.originSystem === 'freehold' && j.state === 'offered').length, 0,
    'delivery tick posts 0 unreachable offered war cards');

  // Clean up accepted job for next section
  ctx.world.jobs.splice(ctx.world.jobs.indexOf(acceptedRow), 1);
});

await check('C3 veridian with BOTH freehold:-29 and redledger:-28 posts 0 war offers and names both factions', () => {
  ctx.world.reputation = { freehold: -29, veridian: 0, redledger: -28 };
  dock('veridian');
  openBoard();
  step(0.1);
  assert.equal(warOffers().length, 0, '0 war offers when all war neighbors are locked');
  const text = overlayText();
  assert.ok(text.includes('WAR —') && text.includes('Freehold Compact') && text.includes('Red Ledger') && text.includes('Standing (9)'),
    'WAR note names both locked factions and Standing (9)');
});

// ---------------------------------------------------------------------------
// D. Standing (Digit 9) brokered restitution UX, Agent API, route healing, local coexistence
// ---------------------------------------------------------------------------
await check('D1 Standing (9) brokered restitution: Esc cancel, shortfall, confirm, route heal, and board recovery', () => {
  ctx.world.reputation = { freehold: -29, veridian: 0, redledger: 0 };
  ctx.world.credits = 5000;
  dock('veridian');

  // First prove #494 blocks veridian -> freehold route
  const blockedPlot = act('plotRoute', { dest: 'freehold' });
  assert.equal(blockedPlot.ok, false, 'plotRoute refuses locked freehold');
  assert.equal(blockedPlot.token, 'jumpRefused', 'plotRoute token is jumpRefused');
  assert.equal(ctx.world.nav?.status, 'blocked', 'world.nav marked blocked');

  // Open Standing (epics) and check view actions via Agent API
  assert.equal(act('openService', { id: 'epics' }).ok, true, 'open epics via Agent API');
  step(0.1);
  let view = observe().station.view;
  assert.ok(view && view.service === 'epics', 'station.view is epics');
  const wireBtn = view.actions.find((a) => a.label === `Wire restitution — Freehold Compact (${REMOTE_RESTITUTION_UU} UU)`);
  assert.ok(wireBtn, `Wire restitution button present in station.view.actions: ${JSON.stringify(view.actions)}`);

  // Arm via stationAction -> pending true -> Escape cancels cleanly
  const armRes = act('stationAction', { n: wireBtn.n, expect: wireBtn.label });
  assert.equal(armRes.ok, true, 'arm brokered restitution via stationAction');
  view = observe().station.view;
  assert.equal(view.pending, true, 'view.pending true while armed');
  assert.ok(view.actions.some((a) => a.label === 'Confirm brokered restitution — Freehold Compact'), 'Confirm button rendered');
  dom.dispatchKey('Escape');
  step(0.05);
  view = observe().station.view;
  assert.equal(view.pending, false, 'Escape cancels brokered restitution confirmation');
  assert.equal(ctx.world.credits, 5000, 'credits untouched after cancel');
  assert.equal(ctx.world.reputation.freehold, -29, 'standing untouched after cancel');

  // Shortfall check (1499 UU): button disappears and shortfall copy renders
  ctx.world.credits = REMOTE_RESTITUTION_UU - 1;
  openStanding();
  step(0.05);
  view = observe().station.view;
  assert.equal(view.actions.some((a) => a.label.includes('Wire restitution — Freehold Compact')), false,
    'Wire button omitted when short on UU');
  assert.ok(overlayText().includes(`brokered restitution ${REMOTE_RESTITUTION_UU} UU. Not enough UU.`),
    'shortfall message rendered');

  // Fund and execute full two-step arm + confirm via Agent API stationAction
  ctx.world.credits = 5000;
  openStanding();
  step(0.05);
  view = observe().station.view;
  const wireBtn2 = view.actions.find((a) => a.label === `Wire restitution — Freehold Compact (${REMOTE_RESTITUTION_UU} UU)`);
  assert.ok(wireBtn2, 'Wire button returns once funded');
  assert.equal(act('stationAction', { n: wireBtn2.n, expect: wireBtn2.label }).ok, true, 'arm brokered restitution');
  view = observe().station.view;
  const confirmBtn = view.actions.find((a) => a.label === 'Confirm brokered restitution — Freehold Compact');
  assert.ok(confirmBtn, 'Confirm brokered restitution action present');
  const confirmRes = act('stationAction', { n: confirmBtn.n, expect: confirmBtn.label });
  assert.equal(confirmRes.ok, true, `confirm brokered restitution succeeds: ${JSON.stringify(confirmRes)}`);

  assert.equal(ctx.world.credits, 5000 - REMOTE_RESTITUTION_UU, 'exact 1500 UU deducted');
  assert.equal(ctx.world.reputation.freehold, 0, 'freehold standing reset to 0');
  assert.equal(destJumpRefused('freehold', ctx.world.reputation), false, 'freehold gate lockout lifted');
  assert.equal(ctx.world.nav?.status, 'plotted', 'previously blocked nav route healed to plotted');
  assert.deepEqual(ctx.world.nav?.path, ['veridian', 'freehold'], 'healed route path is veridian -> freehold');

  // Jobs board at veridian immediately offers freehold war cards again
  openBoard();
  step(0.1);
  const restoredOffers = warOffers();
  assert.ok(restoredOffers.length >= 1 && restoredOffers.every((o) => o.destSystem === 'freehold'),
    `freehold war offers restored on veridian board: ${JSON.stringify(restoredOffers)}`);
});

await check('D2 local dock restitution (1200 UU) and remote brokered restitution (1500 UU) coexist cleanly', () => {
  ctx.world.reputation = { veridian: -6, freehold: -29, redledger: 0 };
  ctx.world.credits = 5000;
  dock('veridian');
  openStanding();
  step(0.05);

  const view = observe().station.view;
  const localBtn = view.actions.find((a) => a.label === 'Pay restitution');
  const remoteBtn = view.actions.find((a) => a.label === `Wire restitution — Freehold Compact (${REMOTE_RESTITUTION_UU} UU)`);
  assert.ok(localBtn, 'local Pay restitution (1200 UU) button present');
  assert.ok(remoteBtn, 'remote Wire restitution (1500 UU) button present');

  // Pay local restitution: costs 1200 UU, resets veridian to 0, leaves freehold at -29.
  assert.equal(act('stationAction', { n: localBtn.n, expect: localBtn.label }).ok, true, 'arm local restitution');
  const v2 = observe().station.view;
  const confirmLocal = v2.actions.find((a) => a.label === 'Confirm restitution');
  assert.ok(confirmLocal, 'Confirm restitution present');
  assert.equal(act('stationAction', { n: confirmLocal.n, expect: confirmLocal.label }).ok, true, 'confirm local restitution');
  assert.equal(ctx.world.credits, 5000 - RESTITUTION_UU, 'local restitution deducted exact 1200 UU');
  assert.equal(ctx.world.reputation.veridian, 0, 'local veridian standing reset to 0');
  assert.equal(ctx.world.reputation.freehold, -29, 'foreign freehold standing untouched by local restitution');

  const liveNotes = standingLiveNotes();
  assert.ok(liveNotes.some((l) => l.includes(`Brokered restitution ${REMOTE_RESTITUTION_UU} UU`) && l.includes(`${JUMP_REFUSE_STANDING}`)),
    'standingLiveNotes surfaces brokered restitution 1500 UU policy');
});

// ---------------------------------------------------------------------------
// E. Architecture & source invariants
// ---------------------------------------------------------------------------
await check('E1 architecture invariants: 0 new WORLD_FIELDS, API v2, JSON-plain, Wave 83/111 source locks', () => {
  assert.equal(AGENT_API_VERSION, 2, 'Agent API VERSION stays 2');
  assert.ok(!WORLD_FIELDS.includes('wanted') && !WORLD_FIELDS.includes('restitution') && !WORLD_FIELDS.includes('lockedFactions'),
    'no new WORLD_FIELDS added');
  const here = dirname(fileURLToPath(import.meta.url));
  const stationSrc = readFileSync(join(here, '..', 'src/systems/station.js'), 'utf8');
  const restSrc = readFileSync(join(here, '..', 'src/game/restitution.js'), 'utf8');
  assert.ok(!stationSrc.includes("'restitution'"), "station.js preserves Wave 83 !includes(\"'restitution'\") pin");
  assert.ok(!/wanted/.test(stationSrc), 'station.js preserves Wave 83 no-wanted pin');
  assert.ok(!/innerHTML/.test(stationSrc) && !/innerHTML/.test(restSrc), 'no innerHTML in station.js or restitution.js');
  JSON.parse(JSON.stringify(ctx.world.jobs));
  JSON.parse(JSON.stringify(ctx.world.reputation));
});

console.log(`ALL ${checks} CHECKS PASSED (issue-504-war-lockout-restitution)`);
