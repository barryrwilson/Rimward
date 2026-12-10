/**
 * Live Browser Verification Probe for Issue #471:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Exercises a live recovery contract end-to-end via `window.rimward`:
 *  1. Dock at `freehold`, inject a live NPC destruction aftermath wreck ~850 u
 *     from station, open Jobs desk, confirm recovery offer appears.
 *  2. Accept the recovery contract via `window.rimward.act`, undock, fly to
 *     the recovery pod using public ship-local `objective.bearing`, and scoop
 *     it in live flight (`job.collected === true`).
 *  3. Return and dock at `freehold` via `approachDock`, confirm `credits`
 *     increases by the exact quoted payout, and confirm `observe().events`
 *     contains `{ type: 'jobState', id, kind: 'recovery', outcome: 'done', pay: <credited> }`
 *     (JSON-plain, single terminal receipt) with 0 console/page/network errors.
 *
 * Run: npm run test:completejob-pay-receipt-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-471-completejob-pay-receipt-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-471-completejob-pay-receipt', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Exercises live recovery offer -> accept -> public-bearing flight & pod scoop -> dock settlement via window.rimward and verifies observe().events jobState.pay matches exact credited payout with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Park traffic, clear threats, dock at freehold, and stage a live wreck.
  await act('approachDock');
  await wait((s) => s.flags.docked, 120, 'initial dock');
  await act('openService', { id: 'jobs' });

  const fixture = await c.eval(`(()=>{
    const x = window.__ctx;
    const sp = x.systems[x.world.currentSystem].station.position;
    x.cargo.length = 0;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
    const victim = x.ships.find((s) => s?.object && s.record && s.record.role !== 'ace');
    if (!victim) throw new Error('No live NPC available for wreck fixture');
    victim.object.position.set(sp[0] + 550, sp[1] + 80, sp[2]);
    victim.state.destroyed = true;
    const beforeWrecks = x.world.aftermath.length;
    x.emit('npcDestroyed', { ship: victim });
    return { beforeWrecks, victim: victim.record.name, system: x.world.currentSystem };
  })()`);
  result.fixtureSetup = fixture;

  let staged = false;
  for (let i = 0; i < 60; i++) {
    const count = await c.eval('window.__ctx.world.aftermath.length');
    if (count > fixture.beforeWrecks) { staged = true; break; }
    await sleep(150);
  }
  assert.equal(staged, true, 'aftermath wreck staged from live npcDestroyed event');

  await act('openService', { id: 'jobs' });
  await sleep(300);
  let snap = await checkpoint('01-recovery-offered');
  const offer = snap.jobs.offers.find((j) => j.kind === 'recovery' && j.state === 'offered' && j.originSystem === snap.world.currentSystem);
  assert.ok(offer, `recovery offer posted: ${JSON.stringify(snap.jobs.offers)}`);
  assert.ok(Number.isFinite(offer.reward) && offer.reward > 0, `positive quoted reward: ${JSON.stringify(offer)}`);
  const quotedPay = offer.reward;
  result.offer = { id: offer.id, originSystem: offer.originSystem, quotedPay };

  // 2. Accept contract, undock, fly to recovery pod via public bearing, and scoop it.
  const acc = await act('acceptJob', { id: offer.id });
  assert.equal(acc.ok, true, `acceptJob ok: ${JSON.stringify(acc)}`);
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock');

  let seq = 0;
  let collected = false;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    snap = await observe();
    const active = snap.jobs.active.find((j) => j.id === offer.id);
    if (active?.collected) { collected = true; break; }
    const obj = active?.objective;
    assert.ok(obj?.bearing, `active recovery objective bearing present: ${JSON.stringify(active)}`);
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
  assert.equal(collected, true, 'recovery pod collected in live flight');
  await act('setControl', { seq: ++seq, ttl: 2, steerX: 0, steerY: 0, throttle: 0 });
  snap = await checkpoint('02-recovery-collected');
  const creditsBeforeDock = snap.world.credits;

  // 3. Dock via public approachDock and verify exact credit + jobState.pay receipt.
  await act('approachDock');
  snap = await wait(
    (s) => s.flags.docked && !s.jobs.active.some((j) => j.id === offer.id),
    150,
    'dock settlement',
  );
  await sleep(300);
  snap = await checkpoint('03-recovery-settled');

  const credited = snap.world.credits - creditsBeforeDock;
  assert.equal(credited, quotedPay, `credits delta ${credited} === quoted ${quotedPay}`);

  const receipts = snap.events.filter((e) => e && e.type === 'jobState' && e.id === offer.id);
  assert.equal(receipts.length, 1, `exactly 1 jobState receipt for ${offer.id}: ${JSON.stringify(receipts)}`);
  const row = receipts[0];
  assert.equal(row.kind, 'recovery');
  assert.equal(row.outcome, 'done');
  assert.equal(row.pay, credited, `jobState.pay (${row.pay}) === credited (${credited}): ${JSON.stringify(row)}`);
  assert.deepEqual(JSON.parse(JSON.stringify(row)), row, 'jobState receipt is JSON-plain');

  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.settlement = { credited, quotedPay, receipt: row };
  result.pass = true;
  await save();
  console.log('LIVE PROBE PASSED:', JSON.stringify(result.settlement));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-471 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify(result.settlement));
