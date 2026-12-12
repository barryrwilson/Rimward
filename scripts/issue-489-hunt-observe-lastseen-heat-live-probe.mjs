/**
 * Live Browser Verification Probe for Issue #489:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + Jobs DOM + Agent API v2 parity:
 *  1. Dock at Freehold and open Jobs desk; verify naturally offered `standard`
 *     `hunt-*` rows in `observe().jobs.offers` carry `lastSeen` and
 *     `heat: { bounty, tier: 'standard' }` matching `stationDesk` and the
 *     rendered Jobs card `Last seen: <phrase>.` verbatim.
 *  2. Accept a `standard` hunt via Agent API `acceptJob`, undock into live
 *     WebGL flight, and confirm `observe().jobs.active` keeps identical
 *     `lastSeen` and `heat: { bounty, tier: 'standard' }`.
 *  3. Re-dock, seed a disclosed living veteran `hard` pirate (`Marrow Tooth`,
 *     `750 UU`, `reaverTier: 'veteran'`), confirm `observe().jobs.offers`
 *     publishes `lastSeen` and `heat: { bounty: 750, tier: 'hard' }` matching
 *     the rendered `HARDENED QUARRY` DOM card, accept it, and confirm
 *     `observe().jobs.active` preserves both in flight.
 *  4. Flip that record `state = 'dead'` (disclosed stale check) and verify
 *     `observe().jobs.active` fails closed by omitting `lastSeen` and `heat`,
 *     with zero persisted fields and 0 console/page/network errors.
 *
 * Run: npm run test:hunt-observe-parity-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-489-hunt-observe-parity-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-489-hunt-observe-parity', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live offered & accepted standard and veteran hard hunt-* rows publish lastSeen and heat:{bounty,tier} matching rendered Jobs cards and desk evaluators, and fail closed on dead records with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  const dockFreehold = async () => {
    const s = await observe();
    if (s.flags.docked && s.world.currentSystem === 'freehold') return;
    await c.eval(`(()=>{const x=window.__ctx;
      const p=x.systems.freehold.station.position;
      for(const sh of x.ships)if(sh?.object)sh.object.position.set(p[0]+9000,p[1]+9000,p[2]+9000);
      x.flags.combat=false;x.ship.object.position.set(p[0]+36,p[1],p[2]);x.ship.velocity.set(0,0,0);x.ship.speed=0;
      return true;})()`);
    await sleep(250);
    await act('dock');
    await wait((st) => st.flags.docked && st.world.currentSystem === 'freehold', 15, 'dock at freehold');
  };

  const panelText = () => c.eval(`(()=>{const p=document.querySelector('.station-panel');return p?p.innerText:null;})()`);

  // 1. Naturally offered Freehold standard hunt rows match Jobs DOM & desk evaluators.
  await dockFreehold();
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs desk');
  await sleep(350);

  const offeredObs = await observe();
  assert.equal(offeredObs.v, 2, 'API VERSION stays 2');
  const huntOffers = offeredObs.jobs.offers.filter((j) => j.kind === 'hunt');
  assert.ok(huntOffers.length >= 1, `expected >= 1 natural Freehold hunt offer, got ${huntOffers.length}`);

  const panel1 = await panelText();
  assert.ok(panel1, 'Jobs panel rendered');
  const standardOffer = huntOffers[0];
  assert.ok(typeof standardOffer.lastSeen === 'string' && standardOffer.lastSeen.length > 0,
    `standard hunt offer carries lastSeen: ${JSON.stringify(standardOffer)}`);
  assert.ok(standardOffer.heat && typeof standardOffer.heat === 'object',
    `standard hunt offer carries heat: ${JSON.stringify(standardOffer)}`);
  assert.deepEqual(Object.keys(standardOffer.heat).sort(), ['bounty', 'tier'], 'heat shape is {bounty, tier}');
  assert.equal(standardOffer.heat.tier, 'standard', `natural starter hunt tier is standard: ${JSON.stringify(standardOffer.heat)}`);
  assert.ok(panel1.includes(`Last seen: ${standardOffer.lastSeen}.`),
    `Jobs DOM quotes "${standardOffer.lastSeen}" verbatim`);

  const deskStd = await c.eval(`(()=>{const x=window.__ctx;
    const j=(x.world.jobs??[]).find(r=>r&&r.id===${JSON.stringify(standardOffer.id)});
    return j?{lastSeen:x.stationDesk.huntLastSeenPhrase(j),heat:x.stationDesk.peekHuntHeat(j)}:null;})()`);
  assert.deepEqual({ lastSeen: standardOffer.lastSeen, heat: standardOffer.heat }, deskStd,
    'observe() matches stationDesk evaluators verbatim');
  await checkpoint('offered-standard-hunt-parity');

  // 2. Accept standard hunt, undock, confirm active row persists lastSeen & heat in flight.
  const accStd = await act('acceptJob', { id: standardOffer.id });
  assert.equal(accStd.ok, true, `acceptJob ${standardOffer.id}: ${JSON.stringify(accStd)}`);
  assert.equal((await act('undock')).ok, true, 'undock');
  await wait((st) => !st.flags.docked, 15, 'undocked');

  const flightStdObs = await observe();
  const flightStd = flightStdObs.jobs.active.find((j) => j.id === standardOffer.id);
  assert.ok(flightStd, 'accepted standard hunt present in observe().jobs.active in flight');
  assert.equal(flightStd.lastSeen, standardOffer.lastSeen, 'in-flight standard lastSeen preserved');
  assert.deepEqual(flightStd.heat, standardOffer.heat, 'in-flight standard heat preserved');
  await checkpoint('in-flight-standard-hunt-active');

  // 3. Re-dock, seed a disclosed veteran hard pirate (750 UU, Marrow Tooth), verify hard offer + accept.
  await dockFreehold();
  const hardId = await c.eval(`(()=>{const x=window.__ctx;
    const bank=x.world.recordBanks?.freehold??x.world.records;
    const fc=x.systems.freehold.field.center;
    for(let i=x.world.jobs.length-1;i>=0;i--){
      const j=x.world.jobs[i];
      if(j&&j.kind==='hunt'&&j.originSystem==='freehold'&&j.state==='offered') x.world.jobs.splice(i,1);
    }
    bank.unshift({
      id:'rec-4899',name:'Marrow Tooth',classKey:'cutter',faction:'independent',
      role:'pirate',system:'freehold',state:'enroute',bounty:750,reaverTier:'veteran',resolve:70,
      route:[[fc[0],fc[1],fc[2]],[fc[0]+120,fc[1],fc[2]+80]],leg:0,legT:0.2,dir:1
    });
    x.stationDesk.selectService('jobs');
    const posted=(x.world.jobs??[]).find(j=>j&&j.kind==='hunt'&&j.recordId==='rec-4899'&&j.state==='offered');
    return posted?posted.id:null;})()`);
  assert.ok(hardId, 'board posted veteran hard hunt for Marrow Tooth');
  await sleep(300);

  const hardOfferObs = await observe();
  const hardOffer = hardOfferObs.jobs.offers.find((j) => j.id === hardId);
  assert.ok(hardOffer, 'hard hunt appears in observe().jobs.offers');
  assert.deepEqual(hardOffer.heat, { bounty: 750, tier: 'hard' },
    `hard hunt publishes {bounty:750,tier:"hard"}: ${JSON.stringify(hardOffer.heat)}`);
  assert.match(String(hardOffer.lastSeen), /^holding near the /,
    `hard hunt publishes ore-field haunt: ${hardOffer.lastSeen}`);
  const panel2 = await panelText();
  assert.ok(panel2 && panel2.includes('HARDENED QUARRY') && panel2.includes(`Last seen: ${hardOffer.lastSeen}.`),
    'hard Jobs card shows HARDENED QUARRY and matching Last seen phrase');
  await checkpoint('offered-hard-hunt-parity');

  const accHard = await act('acceptJob', { id: hardId });
  assert.equal(accHard.ok, true, `acceptJob ${hardId}: ${JSON.stringify(accHard)}`);
  assert.equal((await act('undock')).ok, true, 'undock with hard hunt');
  await wait((st) => !st.flags.docked, 15, 'undocked with hard hunt');

  const flightHard = (await observe()).jobs.active.find((j) => j.id === hardId);
  assert.ok(flightHard, 'accepted hard hunt in observe().jobs.active');
  assert.equal(flightHard.lastSeen, hardOffer.lastSeen);
  assert.deepEqual(flightHard.heat, { bounty: 750, tier: 'hard' });

  // 4. Stale / dead quarry fails closed immediately (omits lastSeen & heat) and persists nothing.
  const staleCheck = await c.eval(`(()=>{const x=window.__ctx;
    const bank=x.world.recordBanks?.freehold??x.world.records;
    const rec=bank.find(r=>r&&r.id==='rec-4899');
    if(!rec) return null;
    rec.state='dead';
    const row=window.rimward.observe().jobs.active.find(j=>j.id===${JSON.stringify(hardId)});
    const raw=(x.world.jobs??[]).find(j=>j&&j.id===${JSON.stringify(hardId)});
    return {
      hasLastSeen: row ? Object.hasOwn(row, 'lastSeen') : null,
      hasHeat: row ? Object.hasOwn(row, 'heat') : null,
      persistedLastSeen: raw ? Object.hasOwn(raw, 'lastSeen') : null,
      persistedHeat: raw ? Object.hasOwn(raw, 'heat') : null,
    };})()`);
  assert.deepEqual(staleCheck, {
    hasLastSeen: false,
    hasHeat: false,
    persistedLastSeen: false,
    persistedHeat: false,
  }, `dead quarry must fail closed and persist nothing: ${JSON.stringify(staleCheck)}`);
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  await checkpoint('stale-fail-closed-verified');

  result.evidence = {
    standardOffer: { id: standardOffer.id, target: standardOffer.target, lastSeen: standardOffer.lastSeen, heat: standardOffer.heat },
    hardOffer: { id: hardOffer.id, target: hardOffer.target, lastSeen: hardOffer.lastSeen, heat: hardOffer.heat },
    staleCheck,
    networkFailures: result.networkFailures.length,
  };
  console.log('issue-489 live: PASS', JSON.stringify(result.evidence));
}, { serve: 'preview' });
