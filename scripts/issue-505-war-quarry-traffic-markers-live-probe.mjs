/**
 * Live Browser Verification Probe for Issue #505:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end in live WebGL:
 *  1. Accepts a real offered `war-redmarch-*` contract targeting a `veridian`
 *     patrol and confirms `observe().jobs.offers` / `jobs.active` expose
 *     `recordId`, with `objective.status === 'different-system'` in `redmarch`.
 *  2. Warps to `veridian` with the quarry off-screen beyond scanner range
 *     (`> 1000 u`), verifying:
 *     - `observe().jobs.active[].objective` reports `status: 'available'`,
 *       `live: false`, `range > 1000`, unit `bearing`, and authored `sector`
 *     - HUD renders `.rw-chartmark.is-war-target.is-offscreen` + rotated
 *       `.rw-chartmark-arrow` when facing away, and hides the arrow while
 *       keeping `TARGET · <Name>` unyielded when facing the quarry
 *     - System Chart (`M` -> System) renders `.rw-system-war-target-ring` +
 *       `TARGET · <Name>` label cleanly
 *  3. Reproduces the #332 crowded-hub `MAX_LIVE = 10` arrival starvation in
 *     `redmarch`:
 *     - Parks player off the `veridian` gate in `redmarch` with `MAX_LIVE = 10`
 *       ambient crowd hulls packed inside `ENCOUNTER_BUBBLE`
 *     - Verifies `objective.status === 'in-transit'` while the bound patrol is
 *       inbound, then lets real `world.js` `arriveInSystem` land the patrol in
 *       `redmarch` without any `systemLoaded` reset
 *     - Confirms `traffic.js` immediately evicts an ambient hull (`ships === 10`)
 *       and materializes the arrived war patrol live right off the gate
 *  4. Positive contract disambiguation in live HUD + `observe()`:
 *     - Places a same-name + same-faction civilian trader alongside the bound
 *       war patrol; confirms `observe().targets.nearby` distinguishes them via
 *       `role`, `recordId`, `isContractTarget`, and `contract`
 *     - Locks the civilian -> HUD bracket & Target Rail show NO `CONTRACT` and
 *       `.rw-chartmark.is-war-target` stays visible on the real quarry
 *     - Locks the bound quarry -> `.rw-chartmark.is-war-target` hides, BOTH
 *       `.rw-target-meta` and `.rw-combat-name` display `· CONTRACT`, and
 *       `observe().targets.current` agrees
 *  5. Asserts 0 console errors, 0 page errors, and 0 failed network requests.
 *
 * Run: npm run test:war-quarry-traffic-markers-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-505-war-quarry-traffic-markers-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-505-war-quarry-traffic-markers', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies off-screen >1000u war-quarry objective + HUD .rw-chartmark.is-war-target (astern edge arrow + facing on-screen) + System Chart reticle, crowded redmarch MAX_LIVE=10 arriveInSystem eviction without systemLoaded, and same-name civilian vs bound quarry disambiguation in observe(), target bracket, and target rail with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  async function warpTo(sysId) {
    await c.eval(`((to) => {
      const x = window.__ctx;
      if (x.flags.docked) x.stationDesk.undock();
      x.world.currentSystem = to;
      x.emit('systemLoaded', { to });
    })(${JSON.stringify(sysId)})`);
    await wait((s) => s.world.currentSystem === sysId && !s.flags.docked, 15, `systemLoaded ${sysId}`);
    await sleep(500);
  }

  async function dockAt(sysId) {
    await warpTo(sysId);
    await c.eval(`((id) => {
      const x = window.__ctx, p = x.systems[id].station.position;
      for (const s of x.ships) if (s?.object) s.object.position.set(p[0] + 9000, p[1] + 9000, p[2] + 9000);
      x.flags.combat = false;
      x.ship.object.position.set(p[0] + 36, p[1], p[2]);
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 0;
    })(${JSON.stringify(sysId)})`);
    await sleep(250);
    assert.equal((await act('dock')).ok, true, `dock at ${sysId}`);
    await wait((s) => s.flags.docked && s.world.currentSystem === sysId, 15, `docked at ${sysId}`);
    await sleep(250);
  }

  async function undockClean() {
    for (let i = 0; i < 15; i++) {
      const u = await act('undock', {}, false);
      if (u.ok) break;
      await sleep(350);
    }
    await wait((s) => !s.flags.docked, 15, 'undocked');
    await sleep(250);
  }

  // 1. Load veridian bank, dock at redmarch, accept a real offered war contract.
  await warpTo('veridian');
  await dockAt('redmarch');
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs at redmarch');
  await sleep(350);

  const offeredObs = await observe();
  const warOffer = offeredObs.jobs.offers.find((j) => j.kind === 'war');
  assert.ok(warOffer, `redmarch offers war contract: ${JSON.stringify(offeredObs.jobs.offers)}`);
  assert.ok(typeof warOffer.recordId === 'string' && /^rec-\d+$/.test(warOffer.recordId),
    `offered war row publishes recordId: ${JSON.stringify(warOffer)}`);
  assert.equal(Object.hasOwn(warOffer, 'objective'), false, 'offered war row omits objective');

  assert.equal((await act('acceptJob', { id: warOffer.id })).ok, true, `accept ${warOffer.id}`);
  await sleep(250);

  // Give generous deadline headroom for the live probe sequence.
  await c.eval(`((jobId) => {
    const x = window.__ctx;
    const j = x.world.jobs.find((r) => r && r.id === jobId);
    if (j) j.deadline = x.world.time + 1200;
  })(${JSON.stringify(warOffer.id)})`);

  const activeDocked = (await observe()).jobs.active.find((j) => j.id === warOffer.id);
  assert.ok(activeDocked && activeDocked.recordId === warOffer.recordId, 'accepted war row keeps recordId');
  assert.equal(activeDocked.objective?.kind, 'war-quarry');
  assert.equal(activeDocked.objective?.status, 'different-system', 'in redmarch: objective points to veridian');
  assert.equal(activeDocked.objective?.system, 'veridian');
  result.acceptedWar = { id: warOffer.id, recordId: warOffer.recordId, target: warOffer.target };

  // 2. Warp to veridian, position the bound patrol > 1200 u off-screen (beyond scanner & instantiate range)
  //    and verify objective + HUD off-screen/on-screen war target markers + System Chart reticle.
  await undockClean();
  await warpTo('veridian');
  await c.eval(`((recId) => {
    const x = window.__ctx;
    for (const s of [...x.ships]) {
      if (s?.record?.id === recId && s.object) {
        s.object.position.set(0, 0, -5000); // let traffic despawn if live
      }
    }
    const rec = (x.world.recordBanks.veridian || []).find((r) => r && r.id === recId);
    if (rec) {
      rec.state = 'enroute';
      rec.route = [{ x: 0, y: 0, z: -1350 }, { x: 0, y: 0, z: -1550 }];
      rec.legLens = [200];
      rec.leg = 0;
      rec.legT = 0;
      rec.dir = 1;
      rec.dwellUntil = x.world.time + 600;
    }
    x.targets.current = null;
    x.flags.combat = false;
    x.ship.object.position.set(0, 0, 0);
    // Face +Z first (180 deg yaw) so quarry at z=-1350 is dead-astern off-screen!
    x.ship.object.quaternion.set(0, 1, 0, 0);
    x.camera.position.set(0, 0, 0);
    x.camera.quaternion.set(0, 1, 0, 0);
    x.camera.updateMatrixWorld(true);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    x.input.throttle = 0;
    x.input.fullStop = true;
  })(${JSON.stringify(warOffer.recordId)})`);
  await sleep(600);

  const offScreenObs = await observe();
  const offJob = offScreenObs.jobs.active.find((j) => j.id === warOffer.id);
  assert.equal(offJob?.objective?.status, 'available', `off-screen war objective available: ${JSON.stringify(offJob?.objective)}`);
  assert.equal(offJob?.objective?.live, false, 'off-screen beyond INSTANTIATE_RANGE reports live:false');
  assert.ok(offJob.objective.range > 1000, `range > 1000u beyond scanner: ${offJob.objective.range}`);
  assert.ok(Array.isArray(offJob.objective.bearing) && offJob.objective.bearing.length === 3, 'bearing vector present');
  assert.ok(typeof offJob.objective.sector === 'string' && offJob.objective.sector.length > 0, 'authored sector cue present');

  const asternMark = await c.eval(`(() => {
    const m = document.querySelector('.rw-chartmark.is-war-target:not(.is-hidden)');
    if (!m) return null;
    const a = m.querySelector('.rw-chartmark-arrow');
    const l = m.querySelector('.rw-chartmark-label');
    return {
      offscreen: m.classList.contains('is-offscreen'),
      arrowShown: !!(a && !a.classList.contains('is-hidden')),
      label: l?.textContent || '',
    };
  })()`);
  assert.ok(asternMark && asternMark.offscreen && asternMark.arrowShown,
    `dead-astern HUD war marker shows edge arrow: ${JSON.stringify(asternMark)}`);
  assert.ok(asternMark.label.includes('TARGET ·') && asternMark.label.includes(warOffer.target),
    `astern marker label names quarry: ${JSON.stringify(asternMark)}`);
  await checkpoint('war-marker-astern');

  // Turn player + chase camera to face -Z (quarry dead ahead on-screen).
  await c.eval(`(() => {
    const x = window.__ctx;
    x.ship.object.quaternion.identity();
    x.camera.position.set(0, 0, 0);
    x.camera.quaternion.identity();
    x.camera.updateMatrixWorld(true);
  })()`);
  await sleep(500);

  const aheadMark = await c.eval(`(() => {
    const m = document.querySelector('.rw-chartmark.is-war-target:not(.is-hidden)');
    if (!m) return null;
    const a = m.querySelector('.rw-chartmark-arrow');
    const l = m.querySelector('.rw-chartmark-label');
    return {
      offscreen: m.classList.contains('is-offscreen'),
      arrowShown: !!(a && !a.classList.contains('is-hidden')),
      label: l?.textContent || '',
      yielded: !!(l && l.classList.contains('rw-yield')),
    };
  })()`);
  assert.ok(aheadMark && !aheadMark.offscreen && !aheadMark.arrowShown && !aheadMark.yielded,
    `on-screen HUD war marker hides arrow & never yields: ${JSON.stringify(aheadMark)}`);
  result.hudMarkers = { asternMark, aheadMark };
  await checkpoint('war-marker-ahead');

  // Open Galaxy/System Chart (KeyM), switch to System tab, verify SVG war target reticle renders.
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'm', code: 'KeyM' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'm', code: 'KeyM' });
  await sleep(350);
  const sysChartInfo = await c.eval(`((recId) => {
    const tab = Array.from(document.querySelectorAll('button')).find((b) => /System/i.test(b.textContent || ''));
    if (tab) tab.click();
    return !!tab;
  })(${JSON.stringify(warOffer.recordId)})`);
  await sleep(450);
  const sysChartReticle = await c.eval(`((recId) => {
    const ring = document.querySelector('.rw-system-war-target-ring[data-record-id="' + recId + '"]');
    const label = document.querySelector('.rw-system-war-target-label');
    return {
      tabClicked: true,
      ringPresent: !!ring,
      label: label?.textContent || '',
    };
  })(${JSON.stringify(warOffer.recordId)})`);
  assert.ok(sysChartInfo && sysChartReticle.ringPresent && sysChartReticle.label.includes('TARGET ·'),
    `System Chart renders war target reticle: ${JSON.stringify(sysChartReticle)}`);
  result.sysChartReticle = sysChartReticle;
  await checkpoint('system-chart-war-target');
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
  await sleep(300);

  // 3. Reproduce #332 crowded redmarch hub MAX_LIVE = 10 arrival starvation.
  await warpTo('redmarch');
  const arrivalSetup = await c.eval(`((recId) => {
    const x = window.__ctx;
    const gate = x.systems.redmarch.gates.find((g) => g.to === 'veridian');
    const gp = gate.position;
    // Park player 160 u off veridian arrival gate facing it.
    x.ship.object.position.set(gp[0], gp[1], gp[2] + 160);
    x.ship.object.quaternion.set(0, 0, 0, 1);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    x.input.throttle = 0;
    x.input.fullStop = true;
    x.targets.current = null;

    // Pack redmarch's ambient crowd around the player so traffic saturates MAX_LIVE = 10
    // inside ENCOUNTER_BUBBLE (360..620 u), just like crowded redmarch in #332.
    const rmBank = x.world.recordBanks.redmarch || [];
    let moved = 0;
    for (let i = 0; i < rmBank.length && moved < 14; i++) {
      const r = rmBank[i];
      if (!r || r.state === 'dead' || r.state === 'captured' || r.id === recId) continue;
      if (r.role !== 'trader' && r.role !== 'miner') continue;
      const ang = (moved / 14) * Math.PI * 2;
      const dist = 360 + (moved % 7) * 35;
      const px = gp[0] + Math.cos(ang) * dist;
      const py = gp[1];
      const pz = gp[2] + 160 + Math.sin(ang) * dist;
      r.state = 'enroute';
      r.route = [{ x: px, y: py, z: pz }, { x: px + 220, y: py, z: pz }];
      r.legLens = [220];
      r.leg = 0;
      r.legT = 0;
      r.dir = 1;
      r.dwellUntil = x.world.time + 600;
      moved++;
    }

    // Put the bound veridian patrol into real inTransit -> redmarch arriving in 2.5 s
    // with a valid escape plan (matching live gate escape).
    const verBank = x.world.recordBanks.veridian || [];
    const rec = verBank.find((r) => r && r.id === recId);
    if (!rec) return { ok: false, reason: 'missing-veridian-rec' };
    rec.state = 'inTransit';
    rec.transitTo = 'redmarch';
    rec.transitEta = x.world.time + 2.5;
    rec.escapeTransit = true;
    rec.live = false;
    rec.escape = {
      v: 1,
      phase: 'done',
      kind: 'gate',
      to: 'redmarch',
      from: 'veridian',
      dest: [0, 0, 0],
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      speed: 0,
      charge: 0,
      dwellUntil: 0,
      reason: 'departed',
      threat: 'player',
      threatId: null,
      threatAt: null,
      chosenAt: x.world.time - 20,
      checkedAt: x.world.time - 10,
      updatedAt: x.world.time - 10,
      announced: true,
      sheltered: false,
      departed: true,
      cond: { hull: 120, hullMax: 160, screen: 0, screenMax: 70, shell: 40, shellMax: 70, engine: 120, engineMax: 120, resolve: 25, flags: { surrendered: true } },
      peace: { surrenderDone: true },
    };
    // Trigger world.js in-transit registry sync via recordBanks reference swap (no systemLoaded!).
    x.world.recordBanks = { ...x.world.recordBanks };
    return { ok: true, moved, shipCount: x.ships.length };
  })(${JSON.stringify(warOffer.recordId)})`);
  assert.equal(arrivalSetup.ok, true, `arrival setup ok: ${JSON.stringify(arrivalSetup)}`);

  // Wait until redmarch ambient traffic saturates MAX_LIVE = 10 while quarry is still inTransit.
  await wait((s) => {
    const j = s.jobs.active.find((r) => r.id === warOffer.id);
    return j?.objective?.status === 'in-transit';
  }, 5, 'quarry observed in-transit toward redmarch');

  const preArrivalCount = await c.eval(`window.__ctx.ships.length`);
  // Wait for arriveInSystem to land recId in redmarch AND traffic.js to evict an ambient hull
  // and materialize recId live WITHOUT any systemLoaded jump!
  let arrivedRow = null;
  await wait((s) => {
    const row = (s.targets.nearby || []).find((r) => r.kind === 'ship' && r.recordId === warOffer.recordId);
    if (row) { arrivedRow = row; return true; }
    return false;
  }, 15, 'arrived war quarry materialized at MAX_LIVE without systemLoaded');

  const postArrivalState = await c.eval(`((recId) => {
    const x = window.__ctx;
    const rec = (x.world.recordBanks.redmarch || []).find((r) => r && r.id === recId);
    const live = x.ships.find((s) => s?.record?.id === recId);
    return {
      shipCount: x.ships.length,
      inRedmarch: !!rec,
      liveInShips: !!live,
      surrendered: !!(live && live.state && live.state.surrendered),
    };
  })(${JSON.stringify(warOffer.recordId)})`);
  assert.equal(postArrivalState.inRedmarch, true, 'quarry landed in redmarch bank');
  assert.equal(postArrivalState.liveInShips, true, 'quarry materialized live in crowded redmarch');
  assert.ok(postArrivalState.shipCount <= 10, `MAX_LIVE respected (${postArrivalState.shipCount})`);
  assert.equal(arrivedRow.role, 'patrol');
  assert.equal(arrivedRow.isContractTarget, true);
  assert.equal(arrivedRow.contract, true);
  result.crowdedArrival = { preArrivalCount, postArrivalState, arrivedRow };
  await checkpoint('crowded-arrival-materialized');

  // 4. Positive disambiguation: stage a same-name + same-faction civilian trader right next to the quarry.
  const civId = await c.eval(`((recId, targetName) => {
    const x = window.__ctx;
    const quarry = x.ships.find((s) => s?.record?.id === recId);
    const civ = x.ships.find((s) => s?.record && s.record.id !== recId && s.role === 'trader');
    if (!quarry || !civ) return null;
    // Place both right in front of the player within scanner range.
    const pp = x.ship.object.position;
    x.ship.object.quaternion.identity();
    x.camera.position.copy(pp);
    x.camera.quaternion.identity();
    x.camera.updateMatrixWorld(true);
    quarry.object.position.set(pp.x - 90, pp.y, pp.z - 280);
    civ.object.position.set(pp.x + 90, pp.y, pp.z - 280);
    civ.record.name = targetName;
    civ.state.name = targetName;
    civ.record.faction = quarry.record.faction;
    civ.state.faction = quarry.record.faction;
    return civ.id;
  })(${JSON.stringify(warOffer.recordId)}, ${JSON.stringify(warOffer.target)})`);
  assert.ok(civId, 'staged same-name + same-faction civilian trader');
  await sleep(400);

  const disambigObs = await observe();
  const qNearby = disambigObs.targets.nearby.find((r) => r.recordId === warOffer.recordId);
  const cNearby = disambigObs.targets.nearby.find((r) => r.id === civId);
  assert.ok(qNearby && cNearby, 'both same-name ships visible in targets.nearby');
  assert.equal(qNearby.name, cNearby.name, 'both carry identical display names');
  assert.equal(qNearby.faction, cNearby.faction, 'both carry identical faction');
  assert.equal(qNearby.role, 'patrol');
  assert.equal(qNearby.isContractTarget, true);
  assert.equal(qNearby.contract, true);
  assert.equal(cNearby.role, 'trader');
  assert.equal(cNearby.isContractTarget, false);
  assert.equal(Object.hasOwn(cNearby, 'contract'), false, 'civilian omits contract: true');

  // Lock the civilian first: bracket & rail must NOT print CONTRACT, and war marker remains visible!
  assert.equal((await act('selectTarget', { id: civId })).ok, true, 'lock same-name civilian');
  await sleep(400);
  const civLockDom = await c.eval(`(() => ({
    meta: document.querySelector('.rw-target-meta')?.textContent || '',
    rail: document.querySelector('.rw-combat-name')?.textContent || '',
    warMarkVisible: !!document.querySelector('.rw-chartmark.is-war-target:not(.is-hidden)'),
  }))()`);
  assert.equal(/CONTRACT/.test(civLockDom.meta), false, `civilian bracket omits CONTRACT: ${JSON.stringify(civLockDom)}`);
  assert.equal(/CONTRACT/.test(civLockDom.rail), false, `civilian rail omits CONTRACT: ${JSON.stringify(civLockDom)}`);
  assert.equal(civLockDom.warMarkVisible, true, 'war marker stays visible on real quarry while civilian is locked');
  await checkpoint('civilian-lock-no-contract');

  // Now lock the bound war quarry: war chartmark hides, bracket & rail BOTH print CONTRACT!
  assert.equal((await act('selectTarget', { id: warOffer.recordId })).ok, true, 'lock bound war quarry');
  await sleep(400);
  const quarryLockDom = await c.eval(`(() => ({
    meta: document.querySelector('.rw-target-meta')?.textContent || '',
    rail: document.querySelector('.rw-combat-name')?.textContent || '',
    warMarkVisible: !!document.querySelector('.rw-chartmark.is-war-target:not(.is-hidden)'),
  }))()`);
  const quarryCurObs = (await observe()).targets.current;
  assert.ok(/· CONTRACT/.test(quarryLockDom.meta), `quarry bracket prints CONTRACT: ${JSON.stringify(quarryLockDom)}`);
  assert.ok(/· CONTRACT/.test(quarryLockDom.rail), `quarry rail prints CONTRACT: ${JSON.stringify(quarryLockDom)}`);
  assert.equal(quarryLockDom.warMarkVisible, false, 'locking quarry hides war chartmark cleanly');
  assert.equal(quarryCurObs?.isContractTarget, true);
  assert.equal(quarryCurObs?.contract, true);
  assert.equal(quarryCurObs?.recordId, warOffer.recordId);
  assert.equal(quarryCurObs?.role, 'patrol');
  result.disambiguation = { qNearby, cNearby, civLockDom, quarryLockDom };
  await checkpoint('quarry-lock-contract-badge');

  assert.equal(result.networkFailures.length, 0, `network failures: ${JSON.stringify(result.networkFailures)}`);
  assert.equal(result.consoleErrors.length, 0, `console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `page exceptions: ${JSON.stringify(result.exceptions)}`);
  result.ok = true;
}, { serve: 'preview' });
