/**
 * Live Browser Verification Probe for Issue #475:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies band-scaled Explore survey quotes, acceptance parity, HUD tracker,
 * real proximity witnessing (`mystery.js`), exact settlement payouts, and #327
 * permanent slot retirement across:
 * 1. Band 0 Core (`freehold`, 180 UU) — full offer -> accept -> witness -> file -> retire
 * 2. Band 3 Deep Rim (`lastbeacon`, 630 UU) — full offer -> accept -> witness -> file -> retire
 * 3. Band 3 Cross-System Fallback (`veil` -> `hush`, 788 UU, 480 s) & Band 3 Local (`hush`, 630 UU)
 * 4. Band 4 Beyond the Rim (`verge`, 900 UU) — full offer -> accept -> witness -> file -> retire
 *
 * Run: npm run test:explore-band-scaling-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-475-explore-band-scaling-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-475-explore-band-scaling', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies Band 0 (freehold 180 UU), Band 3 (lastbeacon 630 UU, hush 630 UU, veil->hush 788 UU), and Band 4 (verge 900 UU) explore survey quotes, acceptance payQuoted parity, HUD tracker pay display, real mystery.js landmark witnessing, exact filing payout, and #327 slot retirement with 0 console/page/network errors.';
  result.networkFailures = [];
  result.bands = {};

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  const exploreOffers = (o) => o.jobs.offers.filter((j) => j.kind === 'explore');
  const activeExplore = (o) => o.jobs.active.filter((j) => j.kind === 'explore');

  async function clearThreatAndDock() {
    await c.eval(`(()=>{
      const x = window.__ctx;
      x.flags.paused = false;
      x.flags.combat = false;
      x.flags.hailOpen = false;
      x.flags.chartOpen = false;
      x.flags.berthOpen = false;
      x.flags.holdOpen = false;
      for (const s of x.ships) {
        if (s?.object) s.object.position.set(9000, 9000, 9000);
      }
      if (!x.flags.docked) {
        const sp = x.systems[x.world.currentSystem].station.position;
        x.ship.object.position.set(sp[0], sp[1], sp[2]);
        x.ship.velocity.set(0, 0, 0);
        x.ship.speed = 0;
        x.station.inZone = true;
        x.input.dockPressed = true;
      }
    })()`);
    for (let i = 0; i < 40; i++) {
      await sleep(75);
      if (await c.eval(`window.__ctx.flags.docked === true`)) break;
    }
    await c.eval(`window.__ctx.input.dockPressed = false`);
    assert.equal(await c.eval(`window.__ctx.flags.docked === true`), true, 'ship docked');
  }

  async function jumpSystem(sysId) {
    if (await c.eval(`window.__ctx.flags.docked === true`)) {
      await c.eval(`window.__ctx.stationDesk.undock()`);
      for (let i = 0; i < 30; i++) {
        await sleep(60);
        if (await c.eval(`window.__ctx.flags.docked === false`)) break;
      }
    }
    await c.eval(`(()=>{
      const x = window.__ctx;
      x.flags.paused = false;
      x.flags.combat = false;
      x.flags.berthHold = false;
      x.emit('jumpRequested', { to: ${JSON.stringify(sysId)} });
    })()`);
    for (let i = 0; i < 80; i++) {
      await sleep(100);
      const arrived = await c.eval(`window.__ctx.world.currentSystem === ${JSON.stringify(sysId)} && !window.__ctx.gate.jumping`);
      if (arrived) return;
    }
    throw new Error(`Jump to ${sysId} timed out`);
  }

  async function readExploreCard(title) {
    return c.eval(`(()=>{
      const card = Array.from(document.querySelectorAll('.job-card'))
        .find((el) => el.querySelector('.job-title')?.textContent?.includes(${JSON.stringify(title)}));
      if (!card) return null;
      const reward = card.querySelector('.job-reward')?.textContent ?? '';
      const m = reward.match(/pays (\\d+) UU/);
      return { reward, pay: m ? Number(m[1]) : null };
    })()`);
  }

  async function readHudTracker() {
    return c.eval(`(()=>{
      const el = document.querySelector('.rw-contract-tracker');
      if (!el) return null;
      return {
        hidden: el.classList.contains('is-hidden'),
        title: el.querySelector('.rw-contract-title')?.textContent ?? '',
        pay: el.querySelector('.rw-contract-pay')?.textContent ?? '',
      };
    })()`);
  }

  async function runFullBandSurvey({ sysId, band, wantPay, expectRemainingAfter }) {
    if (await c.eval(`window.__ctx.world.currentSystem !== ${JSON.stringify(sysId)}`)) {
      await jumpSystem(sysId);
    }
    await clearThreatAndDock();
    await act('openService', { id: 'jobs' });
    await sleep(350);

    const oOffer = await observe();
    const offers = exploreOffers(oOffer);
    assert.ok(offers.length >= 1, `${sysId} posts explore offer: ${JSON.stringify(oOffer.jobs.offers)}`);
    const offer = offers[0];
    assert.equal(offer.originSystem, sysId);
    assert.equal(offer.reward, wantPay, `${sysId} Band ${band} API offer reward is ${wantPay} UU`);
    const offerCard = await readExploreCard(offer.title);
    assert.ok(offerCard && offerCard.pay === wantPay, `${sysId} offered card prints ${wantPay} UU: ${JSON.stringify(offerCard)}`);

    const acceptReceipt = await act('acceptJob', { id: offer.id });
    assert.equal(acceptReceipt.ok, true, `${sysId} acceptJob: ${JSON.stringify(acceptReceipt)}`);
    await sleep(300);

    const oActive = await observe();
    const active = activeExplore(oActive).find((j) => j.id === offer.id);
    assert.ok(active, `${sysId} accepted survey is active`);
    assert.equal(active.payQuoted, wantPay, `${sysId} payQuoted === ${wantPay}`);
    assert.equal(active.reward, wantPay, `${sysId} active reward === ${wantPay}`);
    const activeCard = await readExploreCard(offer.title);
    assert.ok(activeCard && activeCard.pay === wantPay, `${sysId} accepted card prints ${wantPay} UU`);

    // Undock and wait for the HUD tracker refresh tick to display the band-scaled pay.
    await c.eval(`window.__ctx.stationDesk.undock()`);
    await wait((x) => x.flags.docked === false, 30, `${sysId} undock`);
    await c.eval(`window.__ctx.flags.berthHold = false`);
    let hud = null;
    for (let i = 0; i < 30; i++) {
      hud = await readHudTracker();
      if (hud && !hud.hidden && hud.pay.includes(`${wantPay} UU`)) break;
      await sleep(150);
    }
    assert.ok(hud && !hud.hidden && hud.pay.includes(`${wantPay} UU`),
      `${sysId} HUD tracker displays ${wantPay} UU: ${JSON.stringify(hud)}`);

    // Fly into landmark proximity so real mystery.js witnesses the site.
    const lmId = active.objective.id;
    const creditsBefore = (await observe()).world.credits;
    await c.eval(`(()=>{
      const x = window.__ctx;
      x.flags.combat = false;
      for (const s of x.ships) {
        if (s?.object) s.object.position.set(9000, 9000, 9000);
      }
      const sys = x.systems[x.world.currentSystem];
      const lm = (sys.landmarks || []).find((l) => l.id === ${JSON.stringify(lmId)});
      if (!lm) throw new Error('landmark not found: ' + ${JSON.stringify(lmId)});
      x.ship.object.position.set(lm.position[0], lm.position[1], lm.position[2]);
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 0;
    })()`);
    await wait((x) => {
      const j = activeExplore(x).find((row) => row.id === offer.id);
      return !!j && j.objective?.discovered === true;
    }, 30, `${sysId} landmark witnessed`);

    // Return to issuing dock and verify exact payout + jobState ring + retirement.
    await clearThreatAndDock();
    const oPaid = await wait((x) => x.world.credits === creditsBefore + wantPay, 30, `${sysId} survey filing payout`);
    const delta = oPaid.world.credits - creditsBefore;
    assert.equal(delta, wantPay, `${sysId} settled credit delta === ${wantPay}`);
    const ringRow = oPaid.events.find((e) => e.type === 'jobState' && e.id === offer.id && e.outcome === 'delivered');
    assert.ok(ringRow && ringRow.pay === wantPay, `${sysId} jobState receipt pay === ${wantPay}: ${JSON.stringify(ringRow)}`);
    assert.equal(activeExplore(oPaid).some((j) => j.id === offer.id), false, `${sysId} survey removed from active`);

    await act('openService', { id: 'jobs' });
    await sleep(300);
    const oAfter = await observe();
    const remainingOffers = exploreOffers(oAfter);
    assert.equal(remainingOffers.length, expectRemainingAfter,
      `${sysId} remaining explore offers after retirement (${remainingOffers.length} vs ${expectRemainingAfter})`);

    result.bands[sysId] = {
      band,
      landmarkId: lmId,
      offerPay: offer.reward,
      cardPay: offerCard.pay,
      payQuoted: active.payQuoted,
      hudPay: hud.pay,
      paidDelta: delta,
      jobStatePay: ringRow.pay,
      remainingOffers: remainingOffers.length,
    };
  }

  // 1. Band 0 Core: Freehold Landing (180 UU) -> witness -> file -> retire
  await runFullBandSurvey({ sysId: 'freehold', band: 0, wantPay: 180, expectRemainingAfter: 0 });
  await checkpoint('01-band0-freehold-180');

  // 2. Band 3 Deep Rim: The Last Beacon (630 UU) -> witness -> file -> retire
  await runFullBandSurvey({ sysId: 'lastbeacon', band: 3, wantPay: 630, expectRemainingAfter: 0 });
  await checkpoint('02-band3-lastbeacon-630');

  // 3. Band 3 Cross-System Fallback (veil -> hush, 788 UU, ~480 s) & Local Band 3 (hush, 630 UU)
  await jumpSystem('veil');
  await clearThreatAndDock();
  await act('openService', { id: 'jobs' });
  await sleep(300);
  const oVeil = await observe();
  const veilOffers = exploreOffers(oVeil);
  assert.ok(veilOffers.length >= 1, 'veil posts cross-system fallback survey');
  assert.equal(veilOffers[0].reward, 788, 'veil Band 3 cross-system fallback quotes 788 UU');
  const veilCard = await readExploreCard(veilOffers[0].title);
  assert.ok(veilCard && veilCard.pay === 788, `veil card prints 788 UU: ${JSON.stringify(veilCard)}`);
  assert.ok(veilOffers[0].secondsLeft >= 450 && veilOffers[0].secondsLeft <= 485,
    `veil 1-hop fallback deadline ~480 s: ${veilOffers[0].secondsLeft}`);
  result.bands.veil = { band: 3, hops: 1, offerPay: veilOffers[0].reward, cardPay: veilCard.pay, secondsLeft: veilOffers[0].secondsLeft };

  await jumpSystem('hush');
  await clearThreatAndDock();
  await act('openService', { id: 'jobs' });
  await sleep(300);
  const oHush = await observe();
  const hushOffers = exploreOffers(oHush);
  assert.ok(hushOffers.length >= 1, 'hush posts local Band 3 surveys');
  assert.equal(hushOffers[0].reward, 630, 'hush local Band 3 quotes 630 UU');
  const hushCard = await readExploreCard(hushOffers[0].title);
  assert.ok(hushCard && hushCard.pay === 630, `hush card prints 630 UU: ${JSON.stringify(hushCard)}`);
  result.bands.hush = { band: 3, hops: 0, offerPay: hushOffers[0].reward, cardPay: hushCard.pay };
  await checkpoint('03-band3-veil-788-hush-630');

  // 4. Band 4 Beyond the Rim: The Verge (900 UU) -> witness slot 0 -> file -> slot 0 retired, slot 1 stays 900 UU
  await runFullBandSurvey({ sysId: 'verge', band: 4, wantPay: 900, expectRemainingAfter: 1 });
  const oVergeAfter = await observe();
  assert.equal(exploreOffers(oVergeAfter)[0].reward, 900, 'verge remaining unwitnessed landmark still quotes 900 UU');
  await checkpoint('04-band4-verge-900');

  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.pass = true;
  await save();
}, { serve: 'preview' });

if (!result.pass) process.exit(1);
console.log('ISSUE-475 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify(result.bands));
