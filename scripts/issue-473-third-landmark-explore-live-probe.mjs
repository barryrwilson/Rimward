/**
 * Live Browser Verification Probe for Issue #473:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Exercises the exact #473 acceptance scenario end-to-end:
 *  1. Dock at `hush` (`Threshold`) with `th_lanes_end` and `th_first_garden`
 *     already visited in `mystery.visited`.
 *  2. Open Jobs board, confirm `Survey The Veil` (`slot: 2`, `630 UU`) appears
 *     on the board card and in `observe().jobs.offers[]` (hiding `th_veil`).
 *  3. Accept via the live DOM Accept button; confirm `observe().jobs.active[].objective`
 *     points to `{ id: 'th_veil', name: 'The Veil', system: 'hush' }` and the HUD
 *     Active Contract Tracker + 3D survey marker target `The Veil`.
 *  4. Undock and fly in live space to `The Veil` using public `objective.bearing`
 *     + `setControl` until `mystery.js` witnesses `th_veil` (`objective.discovered === true`).
 *  5. Return and dock at `Threshold` (`hush`) via `approachDock`, confirm exact
 *     `+630 UU` credit delta, `jobState.pay === 630`, `jobHistory`, and Jobs board
 *     retirement notice (`every survey site for this dock is already witnessed`)
 *     with 0 console/page/network errors.
 *
 * Run: npm run test:third-landmark-explore-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-473-third-landmark-explore-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-473-third-landmark-explore', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Docks at hush (Threshold) with th_lanes_end and th_first_garden visited, verifies Survey The Veil appears on Jobs board & Agent API, accepts interactively, flies live to The Veil via objective.bearing until real mystery.js witnesses th_veil, docks at Threshold to file (+630 UU), and verifies #327 retirement with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Place ship in `hush` with `th_lanes_end` & `th_first_garden` already visited, park hostiles, and dock at Threshold.
  await c.eval(`(()=>{
    const x = window.__ctx;
    if (x.flags.docked) x.stationDesk.undock();
    x.world.mystery ??= { found: [], visited: [], charted: [] };
    x.world.mystery.visited = ['th_lanes_end', 'th_first_garden'];
    x.world.jobs = (x.world.jobs || []).filter((j) => !(j && j.kind === 'explore' && j.originSystem === 'hush'));
    x.world.currentSystem = 'hush';
    x.emit('systemLoaded', { to: 'hush' });
  })()`);
  await sleep(600);

  await c.eval(`(()=>{
    const x = window.__ctx;
    const sp = x.systems.hush.station.position;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
    x.ship.object.position.set(sp[0] + 190, sp[1], sp[2]);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
  })()`);
  await act('approachDock');
  await wait((s) => s.flags.docked && s.world.currentSystem === 'hush', 120, 'dock at hush Threshold');

  // 2. Open Jobs board and confirm Survey The Veil appears.
  await act('openService', { id: 'jobs' });
  await sleep(350);
  let snap = await checkpoint('01-hush-the-veil-offered');
  const exploreOffers = snap.jobs.offers.filter((j) => j.kind === 'explore');
  assert.equal(exploreOffers.length, 1, `exactly 1 explore offer at hush: ${JSON.stringify(exploreOffers)}`);
  const offer = exploreOffers[0];
  assert.equal(offer.title, 'Survey The Veil');
  assert.equal(offer.reward, 630);
  assert.ok(!JSON.stringify(offer).includes('th_veil'), 'offer row hides landmark id th_veil');

  const cardInfo = await c.eval(`(()=>{
    const cards = Array.from(document.querySelectorAll('.job-card[data-kind="explore"]'));
    const card = cards.find((el) => /Survey The Veil/.test(el.textContent || ''));
    if (!card) return { error: 'Survey The Veil card missing', cards: cards.map((el) => el.textContent) };
    const rewardText = card.querySelector('.job-reward')?.textContent || '';
    const m = rewardText.match(/pays (\\d+) UU/);
    return { count: cards.length, rewardText, pay: m ? Number(m[1]) : null };
  })()`);
  assert.ok(!cardInfo.error, JSON.stringify(cardInfo));
  assert.equal(cardInfo.count, 1);
  assert.equal(cardInfo.pay, 630, `card quotes 630 UU: ${cardInfo.rewardText}`);
  result.offered = { id: offer.id, title: offer.title, reward: offer.reward, cardPay: cardInfo.pay };

  // 3. Accept interactively via the card Accept button, verify objective & HUD marker.
  const acceptClick = await c.eval(`(()=>{
    const card = Array.from(document.querySelectorAll('.job-card[data-kind="explore"]'))
      .find((el) => /Survey The Veil/.test(el.textContent || ''));
    const btn = card && Array.from(card.querySelectorAll('button')).find((b) => /^Accept /.test(b.textContent || ''));
    if (!btn) return { error: 'Accept button missing on Survey The Veil card' };
    btn.click();
    return { ok: true };
  })()`);
  assert.ok(acceptClick.ok, JSON.stringify(acceptClick));
  await sleep(300);

  snap = await checkpoint('02-hush-the-veil-accepted');
  const active = snap.jobs.active.find((j) => j.id === offer.id);
  assert.ok(active?.objective, `active survey objective present: ${JSON.stringify(active)}`);
  assert.equal(active.objective.id, 'th_veil');
  assert.equal(active.objective.name, 'The Veil');
  assert.equal(active.objective.system, 'hush');
  assert.equal(active.payQuoted, 630);
  const creditsBeforeFile = snap.world.credits;

  // 4. Undock, confirm HUD tracker & 3D survey marker show The Veil, then fly to The Veil and witness it naturally.
  await act('undock');
  await wait((s) => !s.flags.docked, 40, 'undock from hush');
  await sleep(350);

  const flightHud = await c.eval(`({
    trackerHidden: document.querySelector('#hud .rw-contract-tracker')?.classList.contains('is-hidden'),
    trackerTitle: document.querySelector('#hud .rw-contract-title')?.textContent || '',
    trackerStep: document.querySelector('#hud .rw-contract-step')?.textContent || '',
    trackerPay: document.querySelector('#hud .rw-contract-pay')?.textContent || '',
    markers: Array.from(document.querySelectorAll('.rw-chartmark:not(.is-hidden)')).map((el) => el.textContent || ''),
  })`);
  assert.equal(flightHud.trackerHidden, false, 'HUD Active Contract Tracker visible');
  assert.ok(flightHud.trackerTitle.includes('The Veil'), `HUD title: ${flightHud.trackerTitle}`);
  assert.ok(flightHud.trackerPay.includes('630 UU'), `HUD pay: ${flightHud.trackerPay}`);
  assert.ok(flightHud.markers.some((t) => /The Veil/.test(t)), `3D survey marker displays The Veil: ${JSON.stringify(flightHud.markers)}`);
  result.flightHud = flightHud;

  let seq = 0;
  let witnessed = false;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    snap = await observe();
    const row = snap.jobs.active.find((j) => j.id === offer.id);
    if (row?.objective?.discovered === true) { witnessed = true; break; }
    const obj = row?.objective;
    assert.ok(obj?.bearing, `objective bearing present in flight: ${JSON.stringify(row)}`);
    const [x, y, z] = obj.bearing;
    const steerX = Math.max(-1, Math.min(1, Math.atan2(x, -z) * 1.6));
    const steerY = Math.max(-1, Math.min(1, -Math.atan2(y, Math.hypot(x, z)) * 1.6));
    const throttle = z < -0.85 ? (obj.range > 260 ? 0.85 : 0.3) : 0;
    await act('setControl', { seq: ++seq, ttl: 2, steerX, steerY, throttle });
    await sleep(160);
  }
  assert.equal(witnessed, true, 'th_veil witnessed naturally in live flight');
  await act('setControl', { seq: ++seq, ttl: 2, steerX: 0, steerY: 0, throttle: 0 });
  await act('clearControl');
  await sleep(300);
  snap = await checkpoint('03-hush-the-veil-witnessed');
  const witnessedRow = snap.jobs.active.find((j) => j.id === offer.id);
  assert.equal(witnessedRow?.objective?.id, 'th_veil');
  assert.equal(witnessedRow?.objective?.status, 'discovered');
  assert.equal(witnessedRow?.progress, 1);

  // 5. Return and dock at Threshold (`hush`) via public approachDock; confirm exact +630 UU payout & #327 retirement.
  await c.eval(`(()=>{
    const x = window.__ctx;
    const sp = x.systems.hush.station.position;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
  })()`);
  await act('approachDock');
  snap = await wait(
    (s) => s.flags.docked && !s.jobs.active.some((j) => j.id === offer.id),
    180,
    'dock & file th_veil at hush',
  );
  await sleep(350);

  const credited = snap.world.credits - creditsBeforeFile;
  assert.equal(credited, 630, `credited delta (${credited}) === 630 UU`);
  const receipt = snap.events.find((e) => e && e.type === 'jobState' && e.id === offer.id && e.outcome === 'delivered');
  assert.ok(receipt && receipt.pay === 630, `jobState receipt confirms 630 UU: ${JSON.stringify(receipt)}`);

  await act('openService', { id: 'jobs' });
  await sleep(300);
  snap = await checkpoint('04-hush-retired');
  const postOffers = snap.jobs.offers.filter((j) => j.kind === 'explore');
  assert.equal(postOffers.length, 0, `0 explore offers remain after witnessing all 3 landmarks: ${JSON.stringify(postOffers)}`);
  const retiredCheck = await c.eval(`({
    exploreCards: document.querySelectorAll('.job-card[data-kind="explore"]').length,
    exhaustedNote: Array.from(document.querySelectorAll('.screen-note')).some((el) => /every survey site for this dock is already witnessed/.test(el.textContent || '')),
    historyRow: (window.__ctx.world.jobHistory || []).find((h) => h && h.id === ${JSON.stringify(offer.id)}) || null,
  })`);
  assert.equal(retiredCheck.exploreCards, 0, '0 explore cards rendered after retirement');
  assert.equal(retiredCheck.exhaustedNote, true, 'board renders #327 exhaustion notice');
  assert.ok(retiredCheck.historyRow && retiredCheck.historyRow.pay === 630 && retiredCheck.historyRow.title === 'Survey The Veil',
    `jobHistory records Survey The Veil 630 UU: ${JSON.stringify(retiredCheck.historyRow)}`);

  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.settlement = { credited, receipt, historyPay: retiredCheck.historyRow.pay, exhaustedNote: retiredCheck.exhaustedNote };
  result.pass = true;
  await save();
  console.log('LIVE PROBE PASSED:', JSON.stringify(result.settlement));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-473 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify(result.settlement));
