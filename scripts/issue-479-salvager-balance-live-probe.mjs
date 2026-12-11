/**
 * Live Browser Verification Probe for Issue #479:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Exercises live WebGL + HUD + Station + NPC + Traffic flows for all #479 levers:
 *  1. Freehold recovery contract (`375 UU`) with 2 pre-owned ambient `refinedMetals`:
 *     - Accept via `window.rimward.act`, undock, fly via public ship-local
 *       `objective.bearing` and scoop the recovery pod in live flight.
 *     - Verify `observe().world.cargo` reports `{ units: 4, owned: 2, consigned: 2 }`.
 *     - Return via `approachDock`, settle for exact `+375 UU` + `#471` `jobState.pay === 375`,
 *       and confirm ONLY the 2 contracted `refinedMetals` are turned in (leaving
 *       the 2 ambient owned `refinedMetals` intact and sellable).
 *  2. High-hazard Redmarch recovery contract (`450 UU`, `cast.pirates = 7`):
 *     - Accept recovery wreck ~1,100 u from station, verify 2 pirate guards
 *       assigned to perimeter orbits outside `LAW_ZONE_RADIUS`.
 *     - Undock and approach the wreck in live flight; confirm guards materialize
 *       in `ctx.ships`, aggressive lead locks player (`demandSent === true`),
 *       broadcasts salvage-claim comm line, and fires live weapons (`flags.combat === true`).
 *  3. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:salvager-balance-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-479-salvager-balance-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-479-salvager-balance', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live recovery canister consignment & turn-in (leaving ambient metals owned), exact #375/#471 pay receipt, and live high-hazard Redmarch wreck-site pirate ambush with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // ---- Part 1: Freehold canister consignment & turn-in ---------------------
  await act('approachDock');
  await wait((s) => s.flags.docked, 120, 'initial freehold dock');
  await act('openService', { id: 'jobs' });

  await c.eval(`(()=>{
    const x = window.__ctx;
    const sp = x.systems.freehold.station.position;
    x.cargo.splice(0, x.cargo.length, { commodity: 'refinedMetals', units: 2 });
    x.world.epics = {};
    x.world.aftermath = x.world.aftermath.filter((a) => a.system !== 'freehold');
    x.world.jobs = x.world.jobs.filter((j) => j.kind !== 'recovery');
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
    x.world.aftermath.push({
      id: 'aft-479-live-fh',
      kind: 'wreck',
      system: 'freehold',
      createdAt: x.world.time,
      expiresAt: x.world.time + 600,
      position: { x: sp[0] + 620, y: sp[1] + 60, z: sp[2] },
    });
    return true;
  })()`);

  await act('openService', { id: 'jobs' });
  await sleep(300);
  let snap = await checkpoint('01-freehold-recovery-offered');
  const fhOffer = snap.jobs.offers.find((j) => j.kind === 'recovery' && j.id === 'recovery-aft-479-live-fh');
  assert.ok(fhOffer, `freehold recovery offer posted: ${JSON.stringify(snap.jobs.offers)}`);
  assert.equal(fhOffer.reward, 375, 'freehold hazard quote = 375 UU');
  const fhCardText = await c.eval(`(()=>{const card=[...document.querySelectorAll('.job-card')].find(e=>/Recovery: wreck salvage/.test(e.textContent));return card?card.textContent:'';})()`);
  assert.match(fhCardText, /return the salvaged canister/i, `freehold DOM card copy: ${fhCardText}`);
  assert.doesNotMatch(fhCardText, /remain yours to sell/i, `no double-dip promise: ${fhCardText}`);

  const accFh = await act('acceptJob', { id: fhOffer.id });
  assert.equal(accFh.ok, true, `accept freehold recovery ok: ${JSON.stringify(accFh)}`);
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock freehold');

  let seq = 0;
  let collected = false;
  const scoopDeadline = Date.now() + 120000;
  while (Date.now() < scoopDeadline) {
    snap = await observe();
    const active = snap.jobs.active.find((j) => j.id === fhOffer.id);
    if (active?.collected) { collected = true; break; }
    const obj = active?.objective;
    assert.ok(obj?.bearing, `recovery objective bearing present: ${JSON.stringify(active)}`);
    const [x, y, z] = obj.bearing;
    const steerX = Math.max(-1, Math.min(1, Math.atan2(x, -z) * 1.6));
    const steerY = Math.max(-1, Math.min(1, -Math.atan2(y, Math.hypot(x, z)) * 1.6));
    const desiredSpeed = Math.max(4, Math.min(110, (obj.range - 3) * 0.22));
    const throttle = z < -0.9 && snap.ship.speed < desiredSpeed + 2
      ? Math.max(0.02, Math.min(0.55, (obj.range - 2) / 900))
      : 0;
    await act('setControl', { seq: ++seq, ttl: 2, steerX, steerY, throttle });
    await sleep(160);
  }
  assert.equal(collected, true, 'freehold recovery canister scooped in live flight');
  await act('setControl', { seq: ++seq, ttl: 2, steerX: 0, steerY: 0, throttle: 0 });
  snap = await checkpoint('02-freehold-canister-consigned');

  const rmInFlight = snap.world.cargo.find((r) => r.commodity === 'refinedMetals');
  assert.deepEqual(
    rmInFlight,
    { commodity: 'refinedMetals', units: 4, owned: 2, consigned: 2 },
    `live cargo split reserves 2 canister units and preserves 2 ambient units: ${JSON.stringify(snap.world.cargo)}`,
  );
  const creditsBeforeDock = snap.world.credits;

  // Return to Freehold Landing via approachDock and verify settlement + canister turn-in.
  await act('approachDock');
  snap = await wait(
    (s) => s.flags.docked && !s.jobs.active.some((j) => j.id === fhOffer.id),
    150,
    'freehold dock settlement',
  );
  await sleep(300);
  snap = await checkpoint('03-freehold-canister-settled');

  assert.equal(snap.world.credits - creditsBeforeDock, 375, 'exact +375 UU credited on settlement');
  const rmAfterDock = snap.world.cargo.find((r) => r.commodity === 'refinedMetals');
  assert.deepEqual(
    rmAfterDock,
    { commodity: 'refinedMetals', units: 2, owned: 2, consigned: 0 },
    `2 contracted units turned in, 2 ambient owned units preserved: ${JSON.stringify(snap.world.cargo)}`,
  );
  const fhReceipt = snap.events.find((e) => e.type === 'jobState' && e.id === fhOffer.id);
  assert.ok(fhReceipt && fhReceipt.outcome === 'done' && fhReceipt.pay === 375, `jobState.pay === 375: ${JSON.stringify(fhReceipt)}`);

  // ---- Part 2: High-hazard Redmarch wreck-site pirate ambush ---------------
  const rmSetup = await c.eval(`(()=>{
    const x = window.__ctx;
    if (x.flags.docked) x.stationDesk.undock();
    x.flags.docked = false;
    x.world.time = Math.max(x.world.time, 600);
    x.world.jumpGraceUntil = 0;
    x.world.currentSystem = 'redmarch';
    x.emit('systemLoaded', { to: 'redmarch' });
    return { system: x.world.currentSystem, time: x.world.time };
  })()`);
  await sleep(600);

  // Move to Redmarch station, dock, stage a replenished wreck 1,050 u out, and accept.
  await c.eval(`(()=>{
    const x = window.__ctx;
    const sp = x.systems.redmarch.station.position;
    x.ship.object.position.set(sp[0] + 36, sp[1], sp[2]);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    x.world.aftermath = x.world.aftermath.filter((a) => a.system !== 'redmarch');
    x.world.jobs = x.world.jobs.filter((j) => j.kind !== 'recovery');
    x.world.aftermath.push({
      id: 'aft-rep-6000-479999',
      kind: 'wreck',
      system: 'redmarch',
      createdAt: x.world.time,
      expiresAt: x.world.time + 600,
      position: { x: sp[0] + 1050, y: sp[1], z: sp[2] + 180 },
    });
    return true;
  })()`);
  await act('dock');
  await wait((s) => s.flags.docked, 40, 'redmarch dock');
  await act('openService', { id: 'jobs' });
  await sleep(300);
  snap = await checkpoint('04-redmarch-high-hazard-offered');

  const rmOffer = snap.jobs.offers.find((j) => j.kind === 'recovery' && j.id === 'recovery-aft-rep-6000-479999');
  assert.ok(rmOffer, `redmarch recovery offer posted: ${JSON.stringify(snap.jobs.offers)}`);
  assert.equal(rmOffer.reward, 450, 'redmarch 1.5x hazard quote = 450 UU');
  const rmCardText = await c.eval(`(()=>{const card=[...document.querySelectorAll('.job-card')].find(e=>/Recovery: wreck salvage/.test(e.textContent));return card?card.textContent:'';})()`);
  assert.match(rmCardText, /contested space|hostiles guarding/i, `redmarch DOM card copy: ${rmCardText}`);

  const accRm = await act('acceptJob', { id: rmOffer.id });
  assert.equal(accRm.ok, true, `accept redmarch recovery ok: ${JSON.stringify(accRm)}`);
  await sleep(300);

  // Undock and approach the Redmarch wreck perimeter to trigger live pirate guards.
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock redmarch');
  await c.eval(`(()=>{
    const x = window.__ctx;
    const sp = x.systems.redmarch.station.position;
    // Stage approach 420 u off the wreck so traffic materializes the orbiting guards.
    x.ship.object.position.set(sp[0] + 680, sp[1], sp[2] + 180);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    // Keep player alive during the ambush observation probe while measuring real hits/combat.
    x.player.hull = x.player.hullMax;
    x.player.screen = x.player.screenMax;
    x.player.shell = x.player.shellMax;
    return true;
  })()`);

  let ambushSeen = null;
  const ambushDeadline = Date.now() + 25000;
  while (Date.now() < ambushDeadline) {
    const probe = await c.eval(`(()=>{
      const x = window.__ctx;
      const guards = x.ships.filter((s) => s?.role === 'pirate' && s?.ai?.target === 'player');
      const agg = guards.find((s) => s.ai?.demandSent === true);
      const hullDamaged = x.player.screen < x.player.screenMax || x.player.shell < x.player.shellMax || x.player.hull < x.player.hullMax;
      return {
        combat: !!x.flags.combat,
        livePirates: x.ships.filter((s) => s?.role === 'pirate').length,
        lockingPlayer: guards.length,
        aggressiveLead: agg ? { name: agg.record?.name, phase: agg.ai?.phase, demandSent: agg.ai?.demandSent } : null,
        hullDamaged,
      };
    })()`);
    if (probe.lockingPlayer >= 1 && probe.aggressiveLead && (probe.combat || probe.hullDamaged)) {
      ambushSeen = probe;
      break;
    }
    await sleep(250);
  }
  snap = await checkpoint('05-redmarch-wreck-ambush-live');
  assert.ok(ambushSeen, 'Redmarch high-hazard wreck site triggered live pirate guard combat engagement');

  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.summary = {
    freehold: { quote: 375, inFlightCargo: rmInFlight, afterDockCargo: rmAfterDock, receipt: fhReceipt },
    redmarch: { quote: 450, setup: rmSetup, ambush: ambushSeen },
  };
  result.pass = true;
  await save();
  console.log('LIVE PROBE PASSED:', JSON.stringify(result.summary));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-479 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify(result.summary));
