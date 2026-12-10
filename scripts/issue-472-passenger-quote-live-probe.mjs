/**
 * Live Browser Verification Probe for Issue #472:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Exercises a live passenger contract at Freehold Landing with Freehold Epic
 * Stage 2 (`jobPayMult: 1.15`) active:
 *  1. Dock at `freehold`, enable Freehold Epic Stage 2, open Jobs board.
 *  2. Verify 1-hop `freehold -> veridian` passenger card copy (`pays 402 UU`),
 *     `observe().jobs.offers[].reward === 402`, and `peekJobReward === 402`.
 *  3. Accept via the live DOM Accept button on the card; verify `.station-notice`
 *     prints `pays 402 UU`, `observe().jobs.active[]` reports `reward === 402`
 *     and `payQuoted === 402`, and accepted card copy prints `pays 402 UU`.
 *  4. Undock, verify HUD Active Contract Tracker shows `402 UU`, jump to
 *     `veridian` via live autopilot (`engageAutopilot`), and dock at Veridian
 *     Spire (`approachDock`).
 *  5. Confirm exact `+402 UU` credit delta, `jobState` event-ring receipt
 *     (`outcome: 'delivered'`, `pay: 402`), `jobHistory` (`pay: 402`), and
 *     0 console/page/network errors.
 *
 * Run: npm run test:passenger-quote-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-472-passenger-quote-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-472-passenger-quote', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Enables Freehold Epic Stage 2 (jobPayMult: 1.15), verifies Jobs card / observe().jobs.offers[].reward / interactive DOM accept notice / observe().jobs.active[].reward & payQuoted / HUD tracker all report 402 UU, flies live to Veridian Spire via autopilot, and verifies exact +402 UU settlement and jobState.pay === 402 with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Dock at freehold, park nearby hostiles out of the lane, enable Freehold Epic Stage 2, open Jobs board.
  await act('approachDock');
  await wait((s) => s.flags.docked, 120, 'initial dock at freehold');
  await act('openService', { id: 'jobs' });
  await sleep(300);

  const stageInfo = await c.eval(`(()=>{
    const x = window.__ctx;
    x.world.epics.freehold = 2;
    const sp = x.systems[x.world.currentSystem].station.position;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
    x.stationDesk.selectService('jobs');
    // Pick the 1-hop passenger slot (leaving any multi-hop slot intact so syncLongRunPostings keeps it).
    const offers = x.world.jobs.filter((j) => j && j.kind === 'passenger' && j.originSystem === 'freehold' && j.state === 'offered');
    const target = offers.find((j) => j.destSystem === 'veridian')
      || offers.find((j) => j.reward === 350)
      || offers[offers.length - 1];
    if (!target) throw new Error('No passenger offer at freehold');
    if (target.destSystem !== 'veridian') {
      target.destSystem = 'veridian';
      target.reward = 350;
      x.stationDesk.selectService('jobs');
    }
    return {
      id: target.id,
      destSystem: target.destSystem,
      rawReward: target.reward,
      peek: x.stationDesk.peekJobReward(target),
    };
  })()`);
  await sleep(250);

  let snap = await checkpoint('01-freehold-epic2-offered');
  const offerRow = snap.jobs.offers.find((j) => j.id === stageInfo.id);
  assert.ok(offerRow, `offer ${stageInfo.id} visible in observe().jobs.offers`);
  assert.equal(stageInfo.rawReward, 350, 'persisted raw reward remains 350');
  assert.equal(stageInfo.peek, 402, `peekJobReward === 402 (got ${stageInfo.peek})`);
  assert.equal(offerRow.reward, 402, `observe().jobs.offers[].reward === 402 (got ${offerRow.reward})`);

  const offeredCard = await c.eval(`(()=>{
    const cards = Array.from(document.querySelectorAll('.job-card[data-kind="passenger"]'));
    const match = cards.find((el) => /Veridian Spire/.test(el.textContent || '') && !/ACCEPTED/.test(el.textContent || ''));
    if (!match) return { error: 'no offered Veridian passenger card', cards: cards.map((el) => el.textContent) };
    const rewardText = match.querySelector('.job-reward')?.textContent || '';
    const m = rewardText.match(/pays (\\d+) UU/);
    return { rewardText, cardPay: m ? Number(m[1]) : null };
  })()`);
  assert.ok(!offeredCard.error, JSON.stringify(offeredCard));
  assert.equal(offeredCard.cardPay, 402, `offered card prints 402 UU: ${offeredCard.rewardText}`);
  result.offered = { id: stageInfo.id, rawReward: stageInfo.rawReward, peek: stageInfo.peek, apiOfferReward: offerRow.reward, cardPay: offeredCard.cardPay };

  // 2. Click Accept on the offered Veridian passenger card in the live DOM.
  const acceptedDom = await c.eval(`(()=>{
    const cards = Array.from(document.querySelectorAll('.job-card[data-kind="passenger"]'));
    const match = cards.find((el) => /Veridian Spire/.test(el.textContent || '') && !/ACCEPTED/.test(el.textContent || ''));
    const btn = match && Array.from(match.querySelectorAll('button')).find((b) => /^Accept /.test(b.textContent || ''));
    if (!btn) return { error: 'no Accept button on Veridian passenger card' };
    btn.click();
    const notice = document.querySelector('.station-notice')?.textContent || '';
    const acceptedCard = Array.from(document.querySelectorAll('.job-card[data-kind="passenger"]'))
      .find((el) => /Veridian Spire/.test(el.textContent || '') && /ACCEPTED/.test(el.textContent || ''));
    const acceptedRewardText = acceptedCard?.querySelector('.job-reward')?.textContent || '';
    return { notice, acceptedRewardText };
  })()`);
  assert.ok(!acceptedDom.error, JSON.stringify(acceptedDom));
  assert.match(acceptedDom.notice, /pays 402 UU/, `acceptance notice prints 402 UU: ${acceptedDom.notice}`);
  assert.match(acceptedDom.acceptedRewardText, /pays 402 UU/, `accepted card prints 402 UU: ${acceptedDom.acceptedRewardText}`);

  await sleep(250);
  snap = await checkpoint('02-freehold-epic2-accepted');
  const activeRow = snap.jobs.active.find((j) => j.id === stageInfo.id);
  assert.ok(activeRow, `accepted contract ${stageInfo.id} in observe().jobs.active`);
  assert.equal(activeRow.reward, 402, `observe().jobs.active[].reward === 402 (got ${activeRow.reward})`);
  assert.equal(activeRow.payQuoted, 402, `observe().jobs.active[].payQuoted === 402 (got ${activeRow.payQuoted})`);
  result.accepted = {
    notice: acceptedDom.notice,
    acceptedCard: acceptedDom.acceptedRewardText,
    apiActiveReward: activeRow.reward,
    apiActivePayQuoted: activeRow.payQuoted,
  };

  // 3. Undock, confirm HUD Active Contract Tracker shows 402 UU, then fly live to Veridian Spire.
  const creditsBeforeDelivery = snap.world.credits;
  const undockRes = await act('undock');
  assert.equal(undockRes.ok, true, `undock ok: ${JSON.stringify(undockRes)}`);
  await wait((s) => !s.flags.docked, 40, 'undock from freehold');
  await sleep(300);

  const hud = await c.eval(`({
    hidden: document.querySelector('#hud .rw-contract-tracker')?.classList.contains('is-hidden'),
    pay: document.querySelector('#hud .rw-contract-pay')?.textContent || '',
    dest: document.querySelector('#hud .rw-contract-dest')?.textContent || '',
  })`);
  assert.equal(hud.hidden, false, 'HUD Active Contract Tracker visible in flight');
  assert.ok(hud.pay.includes('402 UU'), `HUD tracker pay shows 402 UU: ${hud.pay}`);
  result.hud = hud;

  // Ensure route to veridian is plotted and engage live autopilot through the gate.
  await act('plotRoute', { dest: 'veridian' });
  const apRes = await act('engageAutopilot');
  assert.equal(apRes.ok, true, `engageAutopilot ok: ${JSON.stringify(apRes)}`);
  await wait((s) => s.world.currentSystem === 'veridian' && s.gate?.jumping === false, 240, 'jump complete at veridian');
  await sleep(400);

  // Park any hostiles at veridian so approachDock completes cleanly, then dock at Veridian Spire.
  await c.eval(`(()=>{
    const x = window.__ctx;
    const sp = x.systems[x.world.currentSystem].station.position;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9000, sp[1] + 9000, sp[2] + 9000);
    }
  })()`);
  const dockRes = await act('approachDock');
  assert.equal(dockRes.ok, true, `approachDock at veridian ok: ${JSON.stringify(dockRes)}`);
  snap = await wait(
    (s) => s.flags.docked && !s.jobs.active.some((j) => j.id === stageInfo.id),
    180,
    'dock & settle at veridian',
  );
  await sleep(350);
  snap = await checkpoint('03-veridian-settled');

  // 4. Verify exact +402 UU credit delta, jobState receipt, and jobHistory row.
  const credited = snap.world.credits - creditsBeforeDelivery;
  assert.equal(credited, 402, `credited delta (${credited}) === 402 UU`);
  const receipts = snap.events.filter((e) => e && e.type === 'jobState' && e.id === stageInfo.id);
  assert.equal(receipts.length, 1, `exactly 1 jobState receipt for ${stageInfo.id}: ${JSON.stringify(receipts)}`);
  assert.equal(receipts[0].kind, 'passenger');
  assert.equal(receipts[0].outcome, 'delivered');
  assert.equal(receipts[0].pay, 402, `jobState.pay (${receipts[0].pay}) === 402`);

  const histRow = await c.eval(`(window.__ctx.world.jobHistory || []).find((h) => h && h.id === ${JSON.stringify(stageInfo.id)}) || null`);
  assert.ok(histRow && histRow.pay === 402 && histRow.outcome === 'delivered',
    `jobHistory records 402 UU delivered: ${JSON.stringify(histRow)}`);

  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.settlement = { credited, receipt: receipts[0], historyPay: histRow.pay };
  result.pass = true;
  await save();
  console.log('LIVE PROBE PASSED:', JSON.stringify(result.settlement));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-472 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify(result.settlement));
