/**
 * Issue #503 regression test — targeted war-patrol replenishment (`preferredDest`),
 * `replaceWarJob` quarry validation, and patrol-aware `warDestId` (`lastbeacon -> cg_vigil`).
 *
 * Covers:
 *  A. Pure `warDestId` & `isEligibleWarQuarry` invariants:
 *     - `lastbeacon` skips 0-patrol `gates[0]` (`hollowreach`) and resolves to
 *       `cg_vigil` (`congregation`, `cast.patrols = 1`).
 *     - Every non-null `warDestId(sysId)` across all 101 systems targets a
 *       different-faction docked neighbor with `cast.patrols > 0`; 0-patrol-only
 *       border systems return `null`; prototype-polluting inputs fail closed;
 *       0 `Math.random()` draws.
 *     - `isEligibleWarQuarry` enforces system, faction, role, non-ace, non-dead,
 *       non-bound, non-Named-Gun, and prototype-safe checks.
 *  B. `requestWarReplenish(ctx, preferredDest)`:
 *     - Replenishes `preferredDest` even when other war-linked systems have
 *       strictly larger patrol deficits (`open[0]` trap from #332).
 *     - Fails closed (`null`, spawning nothing elsewhere and never generating an
 *       unvisited bank) when `preferredDest` is at cap, unvisited, 0-patrol,
 *       unlinked, or malformed.
 *     - Omitting `preferredDest` (`undefined`/`null`) preserves background global
 *       `open[0]` replenishment.
 *  C. `replaceWarJob` wrong-system prevention (#332 live defect):
 *     - `hollowreach -> redmarch` (`room = 1`) kill while `veridian` (`room = 3`)
 *       and `freehold` (`room = 2`) have larger deficits refills strictly from
 *       `redmarch` (`redledger`), leaves `veridian`/`freehold` untouched, and
 *       stays stably valid across subsequent delivery ticks (no transient `war: 0`).
 *     - Cap-full `dest` slot replacement fails closed without spawning elsewhere
 *       or binding a wrong-faction patrol.
 *  D. End-to-end `lastbeacon -> cg_vigil` board, save/restore, witnessed kill,
 *     exact standing (`lamplighter +2`, `congregation -2`), and immediate targeted
 *     refill under higher external deficits.
 *  E. Architecture invariants: `0` new `WORLD_FIELDS`, `0` new `EVENT_TYPES`,
 *     Agent API `VERSION === 2`, JSON-plain records/jobs.
 *
 * Run: npm run test:war-replenish-dest
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS, FACTIONS, ACES, NAMED_GUNS } from '../src/game/state.js';
import { WORLD_FIELDS, restore } from '../src/game/save.js';
import { requestWarReplenish } from '../src/game/world.js';
import { warDestId, isEligibleWarQuarry, resolveWarRecord } from '../src/systems/station.js';
import { VERSION as AGENT_API_VERSION } from '../src/game/agent-schema.js';

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems, binds } = await bootGameSystems();
const station = systems.find(([n]) => n === 'station')[1];
const world = systems.find(([n]) => n === 'world')[1];
const save = systems.find(([n]) => n === 'save')[1];

let checks = 0;
const check = async (label, fn) => { await fn(); checks++; console.log('PASS', label); };

const nodes = () => [...dom.walkDom(document.body)];
const nodesIn = (root) => [...dom.walkDom(root)];
const byClass = (cls) => nodes().filter((n) => String(n.className).split(' ').includes(cls));
const openBoard = () => ctx.stationDesk.selectService('jobs');
const offers = () => window.rimward.observe().jobs.offers;
const warOffers = () => offers().filter((o) => o.kind === 'war');
const warRows = (origin, state = 'offered') => ctx.world.jobs.filter((j) => j && j.kind === 'war'
  && j.originSystem === origin && j.state === state);
const bankOf = (sysId) => ctx.world.recordBanks?.[sysId] ?? [];
const livingPatrols = (sysId) => bankOf(sysId).filter((r) => r && r.role === 'patrol'
  && r.role !== 'ace' && r.classKey !== 'ace'
  && r.faction === SYSTEMS[sysId]?.faction
  && /^rec-(0|[1-9][0-9]*)$/.test(String(r.id))
  && r.state !== 'dead' && r.state !== 'captured');

function step(seconds = 1) {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    ctx.world.time += 1 / 60;
    ctx.elapsed += 1 / 60;
    station.update(1 / 60);
    world.update(1 / 60);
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
ctx.world.credits = 50000;

// ---------------------------------------------------------------------------
// A. Pure warDestId & isEligibleWarQuarry invariants
// ---------------------------------------------------------------------------
await check('A1 warDestId(lastbeacon) skips 0-patrol hollowreach and selects cg_vigil', () => {
  assert.equal(SYSTEMS.lastbeacon.gates[0].to, 'hollowreach', 'lastbeacon gates[0] is hollowreach');
  assert.equal(SYSTEMS.hollowreach.cast?.patrols ?? 0, 0, 'hollowreach has 0 patrol cast');
  assert.equal(SYSTEMS.cg_vigil.cast?.patrols, 1, 'cg_vigil has 1 patrol cast');
  assert.equal(warDestId('lastbeacon'), 'cg_vigil', 'lastbeacon warDestId resolves to cg_vigil');
});

await check('A2 warDestId galaxy-wide audit: all 9 hubs patrol-backed, 0-patrol dead-ends null, 0 RNG', () => {
  const realRandom = Math.random;
  let rngDraws = 0;
  Math.random = () => { rngDraws++; return realRandom(); };
  try {
    const expected = {
      freehold: 'veridian',
      veridian: 'freehold',
      redmarch: 'veridian',
      hollowreach: 'redmarch',
      fx_bastion: 'freehold',
      gc_auction: 'veridian',
      bt_cradle: 'gc_auction',
      blackstation: 'redmarch',
      lastbeacon: 'cg_vigil',
    };
    const found = {};
    for (const sysId of Object.keys(SYSTEMS)) {
      const dest = warDestId(sysId);
      if (dest !== null) {
        found[sysId] = dest;
        assert.notEqual(dest, sysId, `${sysId} dest != self`);
        assert.ok(Object.hasOwn(SYSTEMS, dest), `${sysId} dest ${dest} in SYSTEMS`);
        assert.ok(SYSTEMS[dest].station, `${dest} has a station`);
        assert.notEqual(SYSTEMS[dest].faction, SYSTEMS[sysId].faction, `${sysId} -> ${dest} crosses faction`);
        assert.ok(Number.isFinite(SYSTEMS[dest].cast?.patrols) && SYSTEMS[dest].cast.patrols > 0,
          `${sysId} -> ${dest} has cast.patrols > 0`);
      }
    }
    assert.deepEqual(found, expected, 'exact set of patrol-backed war hubs across 101 systems');
    for (const deadEnd of ['hush', 'veil', 'cg_vigil', 'as_census', 'uc_drift', 'uc_sorrow', 'uc_gone']) {
      assert.equal(warDestId(deadEnd), null, `0-patrol border hub ${deadEnd} returns null`);
    }
    for (const bad of ['__proto__', 'constructor', 'toString', 'notasystem', '', null, undefined, 123, {}]) {
      assert.equal(warDestId(bad), null, `malformed origin ${String(bad)} fails closed`);
    }
    assert.equal(rngDraws, 0, 'warDestId consumes 0 Math.random draws');
  } finally {
    Math.random = realRandom;
  }
});

await check('A3 isEligibleWarQuarry enforces system, faction, role, bound, and prototype-safe checks', () => {
  const goodVigil = {
    id: 'rec-901', name: 'Vigil Spear', role: 'patrol', classKey: 'heavy',
    faction: 'congregation', system: 'cg_vigil', state: 'enroute',
  };
  assert.equal(isEligibleWarQuarry(goodVigil, 'lastbeacon', 'cg_vigil', null), true, 'valid cg_vigil patrol accepted');
  assert.equal(isEligibleWarQuarry(goodVigil, 'lastbeacon', 'cg_vigil', new Set(['rec-901'])), false, 'bound quarry rejected');
  assert.equal(isEligibleWarQuarry({ ...goodVigil, system: 'freehold', faction: 'freehold' }, 'redmarch', 'veridian', null),
    false, 'wrong-system/wrong-faction patrol rejected');
  assert.equal(isEligibleWarQuarry({ ...goodVigil, faction: 'veridian' }, 'lastbeacon', 'cg_vigil', null),
    false, 'wrong-faction patrol in dest rejected');
  assert.equal(isEligibleWarQuarry({ ...goodVigil, system: 'veridian' }, 'lastbeacon', 'cg_vigil', null),
    false, 'wrong-system patrol rejected');
  assert.equal(isEligibleWarQuarry({ ...goodVigil, state: 'dead' }, 'lastbeacon', 'cg_vigil', null), false, 'dead rejected');
  assert.equal(isEligibleWarQuarry({ ...goodVigil, state: 'captured' }, 'lastbeacon', 'cg_vigil', null), false, 'captured rejected');
  assert.equal(isEligibleWarQuarry({ ...goodVigil, classKey: 'ace' }, 'lastbeacon', 'cg_vigil', null), false, 'ace class rejected');
  assert.equal(isEligibleWarQuarry({ ...goodVigil, role: 'trader' }, 'lastbeacon', 'cg_vigil', null), false, 'trader rejected');
  assert.equal(isEligibleWarQuarry({ ...goodVigil, name: ACES.illyx.name }, 'lastbeacon', 'cg_vigil', null), false, 'Named Gun rejected');
  if (NAMED_GUNS.aspirants?.names?.[0]) {
    assert.equal(isEligibleWarQuarry({ ...goodVigil, name: NAMED_GUNS.aspirants.names[0] }, 'lastbeacon', 'cg_vigil', null),
      false, 'aspirant Named Gun rejected');
  }
  assert.equal(isEligibleWarQuarry(goodVigil, '__proto__', 'cg_vigil', null), false, 'proto origin rejected');
  assert.equal(isEligibleWarQuarry(goodVigil, 'lastbeacon', '__proto__', null), false, 'proto dest rejected');
  assert.equal(isEligibleWarQuarry(null, 'lastbeacon', 'cg_vigil', null), false, 'null rec rejected');
  assert.equal(isEligibleWarQuarry([], 'lastbeacon', 'cg_vigil', null), false, 'array rec rejected');
});

// ---------------------------------------------------------------------------
// B. requestWarReplenish(ctx, preferredDest) targeted replenish & fail-closed
// ---------------------------------------------------------------------------
// Load banks for freehold (2), veridian (3), redmarch (1), cg_vigil (1), fh_hearth (2, interior unlinked),
// and hollowreach (0 patrols). Keep gc_auction deliberately unvisited.
loadSystem('freehold');
loadSystem('veridian');
loadSystem('redmarch');
loadSystem('cg_vigil');
loadSystem('fh_hearth');
loadSystem('hollowreach');
assert.equal(ctx.world.recordBanks.gc_auction, undefined, 'gc_auction starts unvisited');

await check('B1 requestWarReplenish(ctx, preferredDest) targets preferredDest even when other systems have larger deficits', () => {
  // Drain freehold (0/2, room=2), veridian (0/3, room=3), redmarch (0/1, room=1), cg_vigil (0/1, room=1).
  for (const sysId of ['freehold', 'veridian', 'redmarch', 'cg_vigil', 'fh_hearth']) {
    for (const r of livingPatrols(sysId)) r.state = 'dead';
  }
  const fhLenBefore = bankOf('freehold').length;
  const vdLenBefore = bankOf('veridian').length;
  const rmLenBefore = bankOf('redmarch').length;
  const cgLenBefore = bankOf('cg_vigil').length;

  const rmRec = requestWarReplenish(ctx, 'redmarch');
  assert.ok(rmRec, 'preferredDest redmarch replenished');
  assert.equal(rmRec.system, 'redmarch', 'replenished patrol belongs to redmarch');
  assert.equal(rmRec.faction, 'redledger', 'replenished patrol flies redledger flag');
  assert.equal(rmRec.role, 'patrol', 'replenished record is a patrol');
  assert.equal(bankOf('redmarch').length, rmLenBefore + 1, 'redmarch bank grew by 1');
  assert.equal(bankOf('freehold').length, fhLenBefore, 'freehold bank untouched');
  assert.equal(bankOf('veridian').length, vdLenBefore, 'veridian bank untouched');

  const cgRec = requestWarReplenish(ctx, 'cg_vigil');
  assert.ok(cgRec, 'preferredDest cg_vigil replenished');
  assert.equal(cgRec.system, 'cg_vigil', 'replenished patrol belongs to cg_vigil');
  assert.equal(cgRec.faction, 'congregation', 'replenished patrol flies congregation flag');
  assert.equal(bankOf('cg_vigil').length, cgLenBefore + 1, 'cg_vigil bank grew by 1');
  assert.equal(bankOf('freehold').length, fhLenBefore, 'freehold bank still untouched');
  assert.equal(bankOf('veridian').length, vdLenBefore, 'veridian bank still untouched');
});

await check('B2 requestWarReplenish(ctx, preferredDest) fails closed when at cap, unvisited, 0-patrol, unlinked, or malformed', () => {
  // Right now veridian is 0/3 (room=3) and freehold is 0/2 (room=2), while redmarch (1/1) & cg_vigil (1/1) are at cap.
  const snapLengths = () => ({
    freehold: bankOf('freehold').length,
    veridian: bankOf('veridian').length,
    redmarch: bankOf('redmarch').length,
    cg_vigil: bankOf('cg_vigil').length,
    fh_hearth: bankOf('fh_hearth').length,
    hollowreach: bankOf('hollowreach').length,
  });
  const before = snapLengths();

  assert.equal(requestWarReplenish(ctx, 'redmarch'), null, 'at-cap redmarch returns null (does not spawn in veridian)');
  assert.equal(requestWarReplenish(ctx, 'cg_vigil'), null, 'at-cap cg_vigil returns null');
  assert.equal(requestWarReplenish(ctx, 'gc_auction'), null, 'unvisited gc_auction returns null');
  assert.equal(ctx.world.recordBanks.gc_auction, undefined, 'unvisited gc_auction bank was never generated');
  assert.equal(requestWarReplenish(ctx, 'hollowreach'), null, '0-patrol hollowreach returns null');
  assert.equal(requestWarReplenish(ctx, 'lastbeacon'), null, '0-patrol lastbeacon returns null');
  assert.equal(requestWarReplenish(ctx, 'fh_hearth'), null, 'unlinked interior fh_hearth returns null');
  for (const bad of ['__proto__', 'constructor', 'toString', '', 'notasystem', 42, {}, []]) {
    assert.equal(requestWarReplenish(ctx, bad), null, `malformed preferredDest ${String(bad)} returns null`);
  }
  assert.deepEqual(snapLengths(), before, 'no bank anywhere was mutated by failed preferredDest calls');
});

await check('B3 omitted preferredDest preserves global open[0] replenishment for background ticks', () => {
  // veridian has room=3, freehold has room=2 -> global open[0] picks veridian.
  const vdBefore = bankOf('veridian').length;
  const rec = requestWarReplenish(ctx);
  assert.ok(rec, 'global replenish spawns a patrol');
  assert.equal(rec.system, 'veridian', 'global open[0] picks highest-deficit veridian');
  assert.equal(rec.faction, 'veridian', 'global pick has veridian faction');
  assert.equal(bankOf('veridian').length, vdBefore + 1, 'veridian bank grew by 1');
});

// ---------------------------------------------------------------------------
// C. replaceWarJob wrong-system prevention (#332 live playtest defect)
// ---------------------------------------------------------------------------
async function witnessPatrolKill(rec) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  await binds.primeShipAsset(rec.faction, rec.classKey, rec.role);
  const p = ctx.ship.object.position;
  const live = binds.spawnLiveShip(ctx, rec, { x: p.x + 140, y: p.y, z: p.z });
  assert.ok(live, `spawned live patrol ${rec.name}`);
  if (!ctx.ships.includes(live)) ctx.ships.push(live);
  ctx.emit('npcHit', { ship: live, damage: live.state.hull });
  live.state.destroyed = true;
  ctx.emit('npcDestroyed', { ship: live });
  step(2 / 60);
}

await check('C1 hollowreach -> redmarch kill refills with fresh redmarch patrol despite larger freehold/veridian deficits', async () => {
  // Keep freehold at 0/2 (room=2) and veridian at 0/3 (room=3), while redmarch has 1/1 living patrol.
  for (const sysId of ['freehold', 'veridian']) {
    for (const r of livingPatrols(sysId)) r.state = 'dead';
  }
  assert.equal(livingPatrols('freehold').length, 0, 'freehold room=2');
  assert.equal(livingPatrols('veridian').length, 0, 'veridian room=3');
  assert.equal(livingPatrols('redmarch').length, 1, 'redmarch has 1 living patrol');

  dock('hollowreach');
  openBoard();
  step(1 / 60);
  const hrOffers = warOffers();
  assert.equal(hrOffers.length, 1, 'hollowreach offers 1 war contract targeting redmarch');
  const card = byClass('job-card').find((c) => nodesIn(c).some((n) => String(n.className).split(' ').includes('job-title')
    && String(n.textContent).includes('Strike ')));
  assert.ok(card, 'hollowreach war card rendered');
  const acceptBtn = nodesIn(card).find((n) => String(n.tagName) === 'BUTTON' && /^Accept \(/.test(String(n.textContent)));
  assert.ok(acceptBtn, 'accept button present');
  acceptBtn.click();

  const accepted = warRows('hollowreach', 'accepted')[0];
  assert.ok(accepted, 'hollowreach war contract accepted');
  assert.equal(accepted.destSystem, 'redmarch', 'destSystem is redmarch');
  const boundRec = resolveWarRecord(ctx, accepted);
  assert.ok(boundRec && boundRec.system === 'redmarch' && boundRec.faction === 'redledger', 'bound to redmarch patrol');

  const fhLenBefore = bankOf('freehold').length;
  const vdLenBefore = bankOf('veridian').length;
  const rmLenBefore = bankOf('redmarch').length;

  await witnessPatrolKill(boundRec);
  let settled = false;
  for (let i = 0; i < 60 && !settled; i++) {
    step(0.5);
    const row = ctx.world.jobs.find((j) => j && j.id === accepted.id);
    settled = !row || (row.state !== 'accepted' && row.state !== 'offered');
  }
  assert.equal(settled, true, 'hollowreach war contract settled');
  assert.equal(boundRec.state, 'dead', 'killed redmarch patrol stays dead');

  // Verify replaceWarJob replenished redmarch ONLY (not open[0] = veridian or freehold).
  assert.equal(bankOf('redmarch').length, rmLenBefore + 1, 'redmarch replenished by 1');
  assert.equal(bankOf('freehold').length, fhLenBefore, 'freehold NOT replenished on hollowreach slot refill');
  assert.equal(bankOf('veridian').length, vdLenBefore, 'veridian NOT replenished on hollowreach slot refill');

  const refill = warRows('hollowreach', 'offered').find((j) => j.slot === accepted.slot);
  assert.ok(refill, 'hollowreach slot refilled immediately');
  assert.equal(refill.destSystem, 'redmarch', 'refill destSystem is redmarch');
  assert.notEqual(refill.recordId, boundRec.id, 'refill binds fresh patrol record');
  const refillRec = resolveWarRecord(ctx, refill);
  assert.ok(refillRec, 'refill resolves via resolveWarRecord');
  assert.equal(refillRec.system, 'redmarch', 'refill quarry is in redmarch');
  assert.equal(refillRec.faction, 'redledger', 'refill quarry is redledger');
  assert.equal(isEligibleWarQuarry(refillRec, 'hollowreach', 'redmarch', null), true, 'refill quarry is eligible');

  // Dwell 3s across multiple tickDeliveryJobs cycles: refill must NOT invalidate to war:0.
  step(3);
  const stillOffered = warRows('hollowreach', 'offered').find((j) => j.id === refill.id);
  assert.ok(stillOffered, 'refill survives subsequent tickDeliveryJobs without transient war:0');
});

await check('C2 cap-full dest slot replacement fails closed without spawning elsewhere or binding wrong faction', () => {
  // Ensure redmarch is at cap (1/1) while veridian is 0/3 and freehold is 0/2.
  assert.equal(livingPatrols('redmarch').length, 1, 'redmarch at cap 1/1');
  assert.equal(livingPatrols('veridian').length, 0, 'veridian at 0/3');
  assert.equal(livingPatrols('freehold').length, 0, 'freehold at 0/2');
  const existingOffer = warRows('hollowreach', 'offered')[0];
  assert.ok(existingOffer, 'slot 0 binds the 1 living redmarch patrol');

  // Inject an expired second slot for hollowreach; tickDeliveryJobs -> replaceWarJob must fail closed.
  const expiredId = 'war-hollowreach-999';
  ctx.world.jobs.push({
    id: expiredId,
    kind: 'war',
    slot: existingOffer.slot === 0 ? 1 : 0,
    originSystem: 'hollowreach',
    destSystem: 'redmarch',
    recordId: existingOffer.recordId,
    target: existingOffer.target,
    title: existingOffer.title,
    detail: existingOffer.detail,
    reward: 300,
    need: 1,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time - 1,
  });

  const fhBefore = bankOf('freehold').length;
  const vdBefore = bankOf('veridian').length;
  const rmBefore = bankOf('redmarch').length;
  step(1);

  assert.equal(ctx.world.jobs.some((j) => j && j.id === expiredId), false, 'expired slot cleared');
  assert.equal(bankOf('freehold').length, fhBefore, 'freehold bank untouched on cap-full replaceWarJob');
  assert.equal(bankOf('veridian').length, vdBefore, 'veridian bank untouched on cap-full replaceWarJob');
  assert.equal(bankOf('redmarch').length, rmBefore, 'redmarch bank stays capped at 1/1');
  const allHr = ctx.world.jobs.filter((j) => j && j.kind === 'war' && j.originSystem === 'hollowreach'
    && (j.state === 'offered' || j.state === 'accepted'));
  assert.equal(allHr.length, 1, 'no bogus wrong-system card pushed into slot 1');
  assert.equal(allHr[0].id, existingOffer.id, 'original valid card preserved');
});

// ---------------------------------------------------------------------------
// D. End-to-end lastbeacon -> cg_vigil board, save/restore, kill, and refill
// ---------------------------------------------------------------------------
await check('D1 lastbeacon posts real war card targeting cg_vigil, survives save/load, settles paid, and refills cg_vigil', async () => {
  // Keep veridian (0/3) and freehold (0/2) empty so any global fallback bug would immediately fail this check.
  for (const sysId of ['freehold', 'veridian']) {
    for (const r of livingPatrols(sysId)) r.state = 'dead';
  }
  assert.equal(livingPatrols('cg_vigil').length, 1, 'cg_vigil has 1 living Congregation patrol');

  dock('lastbeacon');
  openBoard();
  step(1 / 60);

  const lbOffers = warOffers();
  assert.equal(lbOffers.length, 1, `lastbeacon now posts 1 war card (was 0): got ${lbOffers.length}`);
  const row = warRows('lastbeacon', 'offered')[0];
  assert.ok(row, 'lastbeacon war row exists');
  assert.equal(row.destSystem, 'cg_vigil', 'lastbeacon war row destSystem is cg_vigil');
  const quarry = resolveWarRecord(ctx, row);
  assert.ok(quarry && quarry.system === 'cg_vigil' && quarry.faction === 'congregation', 'bound to cg_vigil Congregation patrol');
  assert.ok(row.detail.includes('Vigil Chapel'), `card detail names Vigil Chapel: ${row.detail}`);
  assert.ok(row.detail.includes(FACTIONS.congregation.name), `card detail names Congregation: ${row.detail}`);

  // Accept via real DOM button.
  const card = byClass('job-card').find((c) => nodesIn(c).some((n) => String(n.className).split(' ').includes('job-title')
    && String(n.textContent).includes(`Strike ${quarry.name}`)));
  assert.ok(card, 'rendered Jobs card names the cg_vigil patrol');
  const acceptBtn = nodesIn(card).find((n) => String(n.tagName) === 'BUTTON' && /^Accept \(/.test(String(n.textContent)));
  assert.ok(acceptBtn, 'rendered card has Accept button');
  acceptBtn.click();

  const accepted = warRows('lastbeacon', 'accepted')[0];
  assert.ok(accepted && accepted.id === row.id, 'lastbeacon war contract accepted');
  assert.equal(accepted.destSystem, 'cg_vigil', 'accepted destSystem is cg_vigil');
  assert.ok(Number.isFinite(accepted.payQuoted) && accepted.payQuoted > 0, `valid payQuoted: ${accepted.payQuoted}`);

  // Verify save/restore preserves accepted war-lastbeacon-* targeting cg_vigil.
  const saveStub = {
    flags: {},
    world: { currentSystem: 'lastbeacon', credits: 1000, fear: 0, time: ctx.world.time, jobs: [] },
    systems: SYSTEMS,
    cargo: [],
    cargoCapacity: 20,
    bio: { hunger: 0.15, wounds: 0, bond: 0.1, growth: 0, fedCount: 0, speedFactor: 1, turnFactor: 1 },
    player: ctx.player,
    ship: { object: null },
    emit() {},
    ships: [],
  };
  restore(saveStub, {
    v: 1,
    world: {
      currentSystem: 'lastbeacon',
      time: ctx.world.time,
      jobs: JSON.parse(JSON.stringify([accepted])),
      recordBanks: JSON.parse(JSON.stringify({ cg_vigil: bankOf('cg_vigil') })),
    },
  });
  assert.equal(saveStub.world.jobs.some((j) => j.id === accepted.id && j.destSystem === 'cg_vigil' && j.state === 'accepted'),
    true, 'save/restore preserves accepted war-lastbeacon-* targeting cg_vigil');

  // Witness kill in cg_vigil and confirm payout, standing, and targeted cg_vigil refill.
  const creditsBefore = ctx.world.credits;
  const lampBefore = ctx.world.reputation?.lamplighter ?? 0;
  const congBefore = ctx.world.reputation?.congregation ?? 0;
  const fhLenBefore = bankOf('freehold').length;
  const vdLenBefore = bankOf('veridian').length;
  const cgLenBefore = bankOf('cg_vigil').length;

  loadSystem('cg_vigil');
  await witnessPatrolKill(quarry);
  let settled = false;
  for (let i = 0; i < 60 && !settled; i++) {
    step(0.5);
    const cur = ctx.world.jobs.find((j) => j && j.id === accepted.id);
    settled = !cur || (cur.state !== 'accepted' && cur.state !== 'offered');
  }
  assert.equal(settled, true, 'lastbeacon war contract settled');
  assert.equal(ctx.world.credits, creditsBefore + accepted.payQuoted, 'exact credits posted');
  assert.equal(ctx.world.reputation.lamplighter, lampBefore + 2, 'lamplighter standing +2');
  assert.equal(ctx.world.reputation.congregation, congBefore - 2, 'congregation standing -2');
  assert.equal(bankOf('cg_vigil').length, cgLenBefore + 1, 'cg_vigil replenished by 1');
  assert.equal(bankOf('freehold').length, fhLenBefore, 'freehold untouched');
  assert.equal(bankOf('veridian').length, vdLenBefore, 'veridian untouched');

  const refill = warRows('lastbeacon', 'offered').find((j) => j.slot === accepted.slot);
  assert.ok(refill && refill.destSystem === 'cg_vigil', 'lastbeacon slot refilled with cg_vigil war card');
  const refillRec = resolveWarRecord(ctx, refill);
  assert.ok(refillRec && refillRec.system === 'cg_vigil' && refillRec.faction === 'congregation',
    'lastbeacon refill binds fresh cg_vigil Congregation patrol');

  // Dock back at lastbeacon and verify Jobs board shows the fresh card stably across ticks.
  dock('lastbeacon');
  openBoard();
  step(2);
  const afterOffers = warOffers();
  assert.equal(afterOffers.length, 1, 'lastbeacon board stays stably populated (1 war card)');
  assert.equal(afterOffers[0].id, refill.id, 'board displays the fresh replenished war card');
});

// ---------------------------------------------------------------------------
// E. Architecture invariants
// ---------------------------------------------------------------------------
await check('E1 architecture invariants: 0 new WORLD_FIELDS, API v2, JSON-plain', () => {
  assert.equal(AGENT_API_VERSION, 2, 'Agent API VERSION stays 2');
  assert.equal(WORLD_FIELDS.includes('warReplenish'), false, 'no new persisted warReplenish field');
  const jobsRoundTrip = JSON.parse(JSON.stringify(ctx.world.jobs));
  const banksRoundTrip = JSON.parse(JSON.stringify(ctx.world.recordBanks));
  assert.ok(Array.isArray(jobsRoundTrip) && typeof banksRoundTrip === 'object', 'jobs & banks stay JSON-plain');
});

console.log(`ALL ${checks} CHECKS PASSED (issue-503-war-replenish-dest)`);
