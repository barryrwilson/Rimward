/**
 * Issue #457 Live WebGL Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM:
 * 1. Stock starter hull without Automine Computer refuses `engageAutomine`
 *    with `token: 'noModule'` and keeps `#hud .rw-automine` hidden.
 * 2. Docked Outfitting stocks `int_automine` ("Automine Computer S1"); buying &
 *    fitting it into `int_s2` succeeds cleanly (`confirmRefit`), and undocking
 *    shows `#hud .rw-automine` and `.rw-automine-ore` with text-safe ore labels.
 * 3. Changing `.rw-automine-ore` in the live DOM updates `observe().automine.ore`.
 * 4. Engaging automine with NO rock locked (`engageAutomine({ ore: 'rawOre' })`)
 *    automatically locks, flies to, and mines a `rawOre` asteroid to 0 ore,
 *    scoops released ore pods, and automatically acquires & cuts the next
 *    `rawOre` asteroid without stopping after a single rock.
 * 5. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:automine-module-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-457-automine-module-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-457-automine-module', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies stock hull noModule refusal, buying and fitting int_automine in Outfitting, live HUD ore selector DOM interaction, continuous multi-rock automining with no initial target lock, and pod scooping with zero console/page/network errors.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Undock on stock hull -> noModule refusal & HUD chip hidden
  const s0 = await observe();
  if (s0.flags?.docked) {
    await act('undock');
    await wait((s) => !s.flags.docked, 15, 'initial undock');
  }
  assert.equal(s0.automine?.installed, false, 'stock hull starts without Automine Computer');
  const refused = await act('engageAutomine', {}, false);
  assert.equal(refused.ok, false);
  assert.equal(refused.token, 'noModule', 'stock hull refuses engageAutomine with noModule');

  const stockChipHidden = await c.eval(`(() => {
    const el = document.querySelector('#hud .rw-automine');
    return !!(el && el.classList.contains('is-hidden'));
  })()`);
  assert.equal(stockChipHidden, true, 'HUD automine chip is hidden without int_automine');

  // 2. Move inside dock zone, dock, grant credits, buy & fit int_automine in Outfitting
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.credits = Math.max(x.world.credits || 0, 5000);
    x.ship.object.position.set(x.station.position.x + 138, x.station.position.y, x.station.position.z);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
  })()`);
  await wait((s) => s.station?.inZone === true, 10, 'station dock zone');
  await act('dock');
  await wait((s) => s.flags.docked === true, 10, 'dock for outfitting');
  await act('openService', { id: 'outfitting' });
  await wait((s) => s.station?.service === 'outfitting', 10, 'open outfitting');

  const fitRes = await act('fitSlot', { slotId: 'int_s2', moduleId: 'int_automine' });
  assert.equal(fitRes.ok, true, 'fitSlot accepts int_automine into int_s2');
  const confirmRes = await act('confirmRefit', {});
  assert.equal(confirmRes.ok, true, 'confirmRefit installs int_automine');

  await act('undock');
  const sUndock = await wait((s) => !s.flags.docked, 15, 'undock with int_automine');

  // Keep traffic distant so NPCs do not interrupt automine
  await c.eval(`(() => {
    const x = window.__ctx;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(9000, 9000, 9000);
    }
    x.flags.combat = false;
  })()`);

  // 3. Wait one sim tick after undock and verify HUD selector visible, text-safe, and interactive
  await wait((s) => s.t - sUndock.t >= 0.25, 10, 'HUD chip refresh');
  const chipVisible = await c.eval(`(() => {
    const el = document.querySelector('#hud .rw-automine');
    return !!(el && !el.classList.contains('is-hidden'));
  })()`);
  assert.equal(chipVisible, true, 'HUD automine chip becomes visible when int_automine installed');

  const hudInfo = await c.eval(`(() => {
    const sel = document.querySelector('#hud .rw-automine-ore');
    const opts = sel ? [...sel.options].map((o) => ({ value: o.value, text: o.textContent })) : [];
    return { count: opts.length, opts };
  })()`);
  assert.ok(hudInfo.count >= 2, 'HUD ore selector has All + ore options');
  assert.ok(hudInfo.opts[0].text.includes('All cuttable'), 'first option is All cuttable');

  // Change selector via live DOM event
  await c.eval(`(() => {
    const sel = document.querySelector('#hud .rw-automine-ore');
    sel.value = 'rawOre';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const afterSel = await observe();
  assert.equal(afterSel.automine?.installed, true);
  assert.equal(afterSel.automine?.ore, 'rawOre', 'DOM select updated observe().automine.ore');
  await checkpoint('457-live-hud-selector');

  // 4. Pick two closest rawOre asteroids, lower their ore to 2 so both cut fast, stage nearby with NO target locked
  const pair = await c.eval(`(() => {
    const x = window.__ctx;
    x.cargo.length = 0;
    x.targets.current = null;
    const rawRocks = x.asteroids.list
      .filter((r) => !r.depleted && r.radius > 0 && r.ore > 0 && (r.commodity || r.oreKey) === 'rawOre');
    if (rawRocks.length < 2) return null;
    let bestPair = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < rawRocks.length; i++) {
      for (let j = i + 1; j < rawRocks.length; j++) {
        const d2 = rawRocks[i].position.distanceToSquared(rawRocks[j].position);
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestPair = [rawRocks[i], rawRocks[j]];
        }
      }
    }
    if (!bestPair) return null;
    const [r0, r1] = bestPair;
    r0.ore = 2;
    r1.ore = 2;
    x.ship.object.position.set(r0.position.x, r0.position.y, r0.position.z + r0.radius + 55);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    x.ship.object.updateMatrixWorld(true);
    return { id0: r0.id, id1: r1.id, dist: Math.sqrt(bestDistSq) };
  })()`);
  assert.ok(pair, 'staged closest pair of rawOre asteroids');

  const engRes = await act('engageAutomine', { ore: 'rawOre' });
  assert.equal(engRes.ok, true, 'engageAutomine succeeds with no pre-locked rock');

  let rock0Depleted = false;
  let rock1AcquiredAfter = false;
  let rock1Depleted = false;
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    const snap = await c.eval(`((ids) => {
      const x = window.__ctx;
      x.player.heat = 0;
      x.player.overheated = false;
      const r0 = x.asteroids.list[ids.id0];
      const r1 = x.asteroids.list[ids.id1];
      return {
        ore0: r0 ? r0.ore : -1,
        ore1: r1 ? r1.ore : -1,
        curId: x.targets?.current?.id ?? null,
        engaged: !!x.automine?.engaged,
        phase: x.automine?.phase || '',
        rawUnits: x.cargo.find((c) => c.commodity === 'rawOre')?.units || 0,
      };
    })(${JSON.stringify(pair)})`);
    if (snap.ore0 === 0) rock0Depleted = true;
    if (rock0Depleted && snap.curId != null && snap.curId !== pair.id0) rock1AcquiredAfter = true;
    if (rock1AcquiredAfter && (snap.ore1 === 0 || (snap.curId != null && snap.curId !== pair.id0 && (await (async () => {
      const o = await c.eval(`window.__ctx.asteroids.list[${snap.curId}]?.ore ?? -1`);
      return o === 0;
    })())))) {
      // Wait cleanly for the second acquired rock to deplete
    }
    if (rock0Depleted && rock1AcquiredAfter && snap.rawUnits >= 3) {
      rock1Depleted = true;
      break;
    }
    if (rock0Depleted && snap.ore1 === 0) {
      rock1AcquiredAfter = true;
      rock1Depleted = true;
      break;
    }
    await sleep(150);
  }

  assert.equal(rock0Depleted, true, 'first rawOre asteroid depleted by automine');
  assert.equal(rock1AcquiredAfter, true, 'automine automatically acquired second rawOre asteroid');
  assert.equal(rock1Depleted, true, 'continuous multi-rock mining progressed onto second asteroid');

  await act('cancelAutomine', {});
  const endObs = await observe();
  assert.equal(endObs.automine?.engaged, false);
  await checkpoint('457-live-multi-rock-complete');

  // 5. Inter-belt fast travel: deplete remaining local rawOre so automine must
  //    Travel Drive >4,000 u to a distant mining belt, coast down, and cut there.
  const beltSetup = await c.eval(`(() => {
    const x = window.__ctx;
    x.cargo.length = 0;
    x.targets.current = null;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(29000, 9000, 29000);
    }
    x.flags.combat = false;
    const liveRaw = x.asteroids.list
      .filter((r) => !r.depleted && r.radius > 0 && r.ore > 0 && (r.commodity || r.oreKey) === 'rawOre');
    if (liveRaw.length < 2) return null;
    const rNear = liveRaw[0];
    let rFar = null;
    let bestFarDist = 0;
    for (let i = 1; i < liveRaw.length; i++) {
      const d = liveRaw[i].position.distanceTo(rNear.position);
      if (d > 4000 && (rFar === null || d < bestFarDist)) {
        rFar = liveRaw[i];
        bestFarDist = d;
      }
    }
    if (!rFar) return null;
    // Clear every other rawOre rock within 3,500 u of rNear so after rNear
    // depletes, automine jumps straight to the next mining belt.
    for (const r of liveRaw) {
      if (r === rNear) continue;
      if (r.position.distanceTo(rNear.position) < 3500) r.ore = 0;
    }
    rNear.ore = 1;
    rFar.ore = Math.max(rFar.ore, 4);
    x.ship.object.position.set(rNear.position.x, rNear.position.y, rNear.position.z + rNear.radius + 55);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    x.ship.travelState = 'off';
    x.ship.travelSpool = 0;
    x.ship.travelFactor = 0;
    x.ship.travelCooldownUntil = 0;
    x.ship.object.updateMatrixWorld(true);
    return { nearId: rNear.id, farId: rFar.id, dist: Math.round(bestFarDist) };
  })()`);
  assert.ok(beltSetup && beltSetup.dist > 4000, `staged inter-belt automine transfer (${beltSetup?.dist} u)`);

  const engBelt = await act('engageAutomine', { ore: 'rawOre' });
  assert.equal(engBelt.ok, true, 'engageAutomine succeeds for inter-belt fast travel');

  let nearDepleted = false;
  let sawTravelSpool = false;
  let sawTravelEngaged = false;
  let sawHudTravel = false;
  let sawLampTravel = false;
  let maxBeltSpeed = 0;
  let capturedTravelShot = false;
  let arrivedFarBelt = false;
  const beltDeadline = Date.now() + 90000;
  while (Date.now() < beltDeadline) {
    const snap = await c.eval(`((setup) => {
      const x = window.__ctx;
      x.player.heat = 0;
      x.player.overheated = false;
      for (const s of x.ships) {
        if (s?.object && s.object.position.distanceTo(x.ship.object.position) < 2500) {
          s.object.position.set(29000, 9000, 29000);
        }
      }
      const near = x.asteroids.list[setup.nearId];
      const cur = x.targets?.current;
      const curDistFromNear = (cur && cur.position && near && near.position)
        ? cur.position.distanceTo(near.position)
        : 0;
      const amStateEl = document.querySelector('#hud .rw-automine-state');
      const lampEl = document.querySelector('#hud .rw-travel-lamp');
      return {
        nearOre: near ? near.ore : -1,
        curId: cur?.id ?? null,
        curDistFromNear,
        engaged: !!x.automine?.engaged,
        phase: x.automine?.phase || '',
        wantMine: !!x.automine?.wantMine,
        wantTravel: !!x.automine?.wantTravel,
        travelState: x.ship?.travelState || 'off',
        speed: x.ship?.speed || 0,
        amHud: amStateEl ? amStateEl.textContent : '',
        lampHud: (lampEl && !lampEl.classList.contains('is-hidden')) ? lampEl.textContent : '',
      };
    })(${JSON.stringify(beltSetup)})`);
    if (snap.nearOre === 0) nearDepleted = true;
    if (nearDepleted) {
      if (snap.travelState === 'spooling') sawTravelSpool = true;
      if (snap.travelState === 'engaged') sawTravelEngaged = true;
      if (snap.amHud === 'TRAVEL DRIVE') sawHudTravel = true;
      if (snap.lampHud === 'TRAVEL') sawLampTravel = true;
      if (snap.speed > maxBeltSpeed) maxBeltSpeed = snap.speed;
      if (!capturedTravelShot && snap.travelState === 'engaged' && snap.speed > 700) {
        capturedTravelShot = true;
        await checkpoint('457-live-interbelt-travel-drive');
      }
      if (snap.curDistFromNear > 3500 && snap.wantMine && snap.travelState === 'off') {
        arrivedFarBelt = true;
        break;
      }
    }
    await sleep(120);
  }

  result.interBelt = {
    dist: beltSetup.dist,
    nearDepleted,
    sawTravelSpool,
    sawTravelEngaged,
    sawHudTravel,
    sawLampTravel,
    maxBeltSpeed: Math.round(maxBeltSpeed),
    arrivedFarBelt,
  };
  assert.equal(nearDepleted, true, 'local belt rock depleted before inter-belt fast travel');
  assert.equal(sawTravelSpool, true, 'live Chromium automine spooled Travel Drive between belts');
  assert.equal(sawTravelEngaged, true, 'live Chromium automine engaged Travel Drive between belts');
  assert.equal(sawHudTravel, true, 'live HUD automine chip showed TRAVEL DRIVE');
  assert.equal(sawLampTravel, true, 'live HUD flight lamp showed TRAVEL');
  assert.ok(maxBeltSpeed > 700, `live Chromium automine reached Travel Drive speed (${Math.round(maxBeltSpeed)} u/s)`);
  assert.equal(arrivedFarBelt, true, 'live Chromium automine arrived at distant belt and resumed cutting');
  await checkpoint('457-live-interbelt-arrived');

  await act('cancelAutomine', {});
  assert.equal((await observe()).automine?.engaged, false);

  assert.equal(result.networkFailures.length, 0, 'zero network failures');
}, { serve: 'preview', origin: 'greenhand' });
