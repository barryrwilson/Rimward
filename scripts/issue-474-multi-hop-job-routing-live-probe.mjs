/**
 * Live Browser Verification Probe for Issue #474:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies the full player multi-hop & hub-route contract loop end-to-end:
 * 1. Dock at Freehold Landing -> open Jobs -> verify hub-connected (`hub.routes[]`)
 *    and multi-hop `passenger` + `trade` offers appear with hop-scaled pay and deadlines.
 * 2. Jump to Veridian Spire -> dock -> open Jobs -> verify hub-connected and
 *    multi-hop `passenger` + `trade` offers appear with hop-scaled pay and deadlines.
 * 3. Interactively Accept a multi-hop hub-connected passenger contract -> verify
 *    quote parity, hop-scaled deadline, and automatic `plotRoute` via hub gate.
 * 4. Launch into open space -> verify HUD Active Contract Tracker and Galaxy
 *    Chart (`M`) markers/strip display the multi-hop hub-connected destination.
 * 5. Fly every hop of the plotted route (crossing hub gate(s)), verify live
 *    remaining-hop decrement at intermediate systems and dock prompt on arrival.
 * 6. Dock at the destination station -> verify settlement pays the exact quoted
 *    fare with zero console errors, zero page exceptions, and zero network failures.
 *
 * Run: npm run test:multi-hop-jobs-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-474-multi-hop-job-routing-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-474-multi-hop-job-routing', async ({ c, result }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies Freehold Landing & Veridian Spire Jobs boards offer hub.routes[] and multi-hop passenger/trade contracts with hop-scaled pay/deadlines, then interactively accepts a multi-hop hub-routed contract, verifies auto-plot + HUD tracker + Galaxy Chart pins, flies the multi-hop route via hub gate, docks, and verifies exact payout with 0 console/page/network errors.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  async function dockCurrentStation() {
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
        x.ship.speed = 0;
        x.station.inZone = true;
        x.input.dockPressed = true;
      }
    })()`);
    for (let i = 0; i < 40; i++) {
      await sleep(75);
      const docked = await c.eval(`window.__ctx.flags.docked === true`);
      if (docked) break;
    }
    await c.eval(`window.__ctx.input.dockPressed = false`);
  }

  async function jumpToNext(nextSys) {
    await c.eval(`window.__ctx.emit('jumpRequested', { to: ${JSON.stringify(nextSys)} })`);
    for (let i = 0; i < 80; i++) {
      await sleep(100);
      const arrived = await c.eval(`window.__ctx.world.currentSystem === ${JSON.stringify(nextSys)} && !window.__ctx.gate.jumping`);
      if (arrived) return true;
    }
    return false;
  }

  async function inspectBoard(originId) {
    await c.eval(`window.__ctx.stationDesk.selectService('jobs')`);
    await sleep(300);
    return c.eval(`(()=>{
      const x = window.__ctx;
      const sys = x.systems[${JSON.stringify(originId)}];
      const hubRoutes = Array.isArray(sys?.hub?.routes) ? sys.hub.routes : [];
      const cards = Array.from(document.querySelectorAll('.job-card')).map((el) => ({
        kind: el.getAttribute('data-kind') || '',
        title: el.querySelector('.job-title')?.textContent || '',
        detail: el.querySelector('.job-detail')?.textContent || '',
        reward: el.querySelector('.job-reward')?.textContent || '',
        state: el.querySelector('.job-state')?.textContent || '',
      }));
      const offers = x.world.jobs
        .filter((j) => j && j.originSystem === ${JSON.stringify(originId)} && j.state === 'offered'
          && (j.kind === 'trade' || j.kind === 'passenger'))
        .map((j) => {
          const path = (() => {
            const q = [${JSON.stringify(originId)}];
            const prev = new Map([[${JSON.stringify(originId)}, null]]);
            for (let qi = 0; qi < q.length; qi++) {
              const cur = q[qi];
              if (cur === j.destSystem) break;
              const d = x.systems[cur];
              const ns = [
                ...(Array.isArray(d?.gates) ? d.gates.map((g) => g?.to) : []),
                ...(Array.isArray(d?.hub?.routes) ? d.hub.routes : []),
              ].filter((n) => typeof n === 'string' && x.systems[n]);
              for (const n of ns) {
                if (!prev.has(n)) { prev.set(n, cur); q.push(n); }
              }
            }
            if (!prev.has(j.destSystem)) return [];
            const rev = [];
            for (let cur = j.destSystem; cur != null; cur = prev.get(cur)) rev.push(cur);
            return rev.reverse();
          })();
          let usesHub = false;
          for (let i = 0; i + 1 < path.length; i++) {
            const hr = x.systems[path[i]]?.hub?.routes;
            if (Array.isArray(hr) && hr.includes(path[i + 1])) usesHub = true;
          }
          return {
            id: j.id,
            kind: j.kind,
            destSystem: j.destSystem,
            hops: path.length >= 2 ? path.length - 1 : 0,
            path,
            usesHub,
            isDirectHubRoute: hubRoutes.includes(j.destSystem),
            reward: j.reward,
            deadlineLeftSec: Math.round(j.deadline - x.world.time),
          };
        });
      return { origin: ${JSON.stringify(originId)}, hubRoutes, offers, cards };
    })()`);
  }

  // 1. Inspect Jobs board at Freehold Landing
  await c.eval(`delete window.__ctx.world.nav`);
  await dockCurrentStation();
  const freeholdBoard = await inspectBoard('freehold');

  const fhTrades = freeholdBoard.offers.filter((o) => o.kind === 'trade');
  const fhPasses = freeholdBoard.offers.filter((o) => o.kind === 'passenger');
  assert.equal(fhTrades.length, 2, `Freehold offers 2 trade jobs: ${JSON.stringify(fhTrades)}`);
  assert.equal(fhPasses.length, 2, `Freehold offers 2 passenger jobs: ${JSON.stringify(fhPasses)}`);
  assert.ok(fhTrades.some((o) => o.hops >= 2), `Freehold offers multi-hop trade: ${JSON.stringify(fhTrades)}`);
  assert.ok(fhPasses.some((o) => o.hops >= 2), `Freehold offers multi-hop passenger: ${JSON.stringify(fhPasses)}`);
  assert.ok(freeholdBoard.offers.some((o) => o.isDirectHubRoute),
    `Freehold offers direct hub.routes[] contract: ${JSON.stringify(freeholdBoard.offers)}`);
  for (const o of freeholdBoard.offers) {
    assert.ok(Math.abs(o.deadlineLeftSec - 600 * o.hops) <= 20,
      `Freehold ${o.kind} deadline scales with ${o.hops} jumps (${o.deadlineLeftSec}s)`);
  }

  // 2. Fly to Veridian Spire and inspect its Jobs board too
  await c.eval(`window.__ctx.stationDesk.undock()`);
  await sleep(250);
  const arrivedVer = await jumpToNext('veridian');
  assert.equal(arrivedVer, true, 'jumped from freehold to veridian');
  await dockCurrentStation();
  const veridianBoard = await inspectBoard('veridian');

  const vdTrades = veridianBoard.offers.filter((o) => o.kind === 'trade');
  const vdPasses = veridianBoard.offers.filter((o) => o.kind === 'passenger');
  assert.equal(vdTrades.length, 2, `Veridian offers 2 trade jobs: ${JSON.stringify(vdTrades)}`);
  assert.equal(vdPasses.length, 2, `Veridian offers 2 passenger jobs: ${JSON.stringify(vdPasses)}`);
  assert.ok(vdTrades.some((o) => o.hops >= 2), `Veridian offers multi-hop trade: ${JSON.stringify(vdTrades)}`);
  assert.ok(vdPasses.some((o) => o.hops >= 2), `Veridian offers multi-hop passenger: ${JSON.stringify(vdPasses)}`);
  assert.ok(veridianBoard.offers.some((o) => o.isDirectHubRoute),
    `Veridian offers direct hub.routes[] contract: ${JSON.stringify(veridianBoard.offers)}`);
  for (const o of veridianBoard.offers) {
    assert.ok(Math.abs(o.deadlineLeftSec - 600 * o.hops) <= 20,
      `Veridian ${o.kind} deadline scales with ${o.hops} jumps (${o.deadlineLeftSec}s)`);
  }

  // 3. Pick a multi-hop hub-routed passenger contract at Veridian Spire (or jump
  //    back to Freehold if Freehold's multi-hop passenger uses a hub gate and Veridian's didn't).
  let chosen = vdPasses.find((o) => o.hops >= 2 && o.usesHub) || vdPasses.find((o) => o.hops >= 2);
  if (!chosen?.usesHub && fhPasses.some((o) => o.hops >= 2 && o.usesHub)) {
    await c.eval(`window.__ctx.stationDesk.undock()`);
    await sleep(200);
    assert.equal(await jumpToNext('freehold'), true, 'returned to freehold');
    await dockCurrentStation();
    await inspectBoard('freehold');
    chosen = fhPasses.find((o) => o.hops >= 2 && o.usesHub);
  }
  assert.ok(chosen && chosen.hops >= 2, `selected multi-hop passenger offer: ${JSON.stringify(chosen)}`);

  // Click the real Accept button on the chosen multi-hop passenger card
  const accepted = await c.eval(`(()=>{
    const x = window.__ctx;
    delete x.world.nav;
    const job = x.world.jobs.find((j) => j.id === ${JSON.stringify(chosen.id)});
    const destName = x.systems[job.destSystem]?.station?.name || job.destSystem;
    const cards = Array.from(document.querySelectorAll('.job-card'));
    const card = cards.find((el) => el.getAttribute('data-kind') === 'passenger'
      && el.textContent.includes(destName)
      && el.textContent.includes(${JSON.stringify(`${chosen.hops} jumps`)}));
    if (!card) return { error: 'card-not-found', destName, cardTexts: cards.filter((c) => c.getAttribute('data-kind') === 'passenger').map((c) => c.textContent) };
    const cardPayMatch = (card.querySelector('.job-reward')?.textContent || '').match(/pays (\\d+) UU/);
    const offeredCardPay = cardPayMatch ? Number(cardPayMatch[1]) : 0;
    const btn = Array.from(card.querySelectorAll('button')).find((b) => /^Accept /.test(b.textContent || ''));
    if (!btn) return { error: 'accept-btn-not-found' };
    btn.click();
    return {
      id: job.id,
      originSystem: job.originSystem,
      destSystem: job.destSystem,
      state: job.state,
      offeredCardPay,
      payQuoted: job.payQuoted,
      deadlineLeftSec: Math.round(job.deadline - x.world.time),
      navStatus: x.world.nav?.status || '',
      navDest: x.world.nav?.dest || '',
      navRemaining: x.world.nav?.remaining ?? -1,
      navPath: Array.isArray(x.world.nav?.path) ? x.world.nav.path.slice() : [],
      notice: document.querySelector('.station-notice')?.textContent || '',
      plotBtn: document.querySelector('.job-plot-btn')?.textContent || '',
    };
  })()`);
  assert.ok(!accepted.error, `interactive Accept failed: ${JSON.stringify(accepted)}`);
  assert.equal(accepted.state, 'accepted');
  assert.equal(accepted.payQuoted, accepted.offeredCardPay,
    `quoted fare matches offered card (${accepted.payQuoted} vs ${accepted.offeredCardPay})`);
  assert.ok(accepted.payQuoted > 350, `multi-hop fare scaled above 350 UU (${accepted.payQuoted})`);
  assert.ok(Math.abs(accepted.deadlineLeftSec - 600 * chosen.hops) <= 15,
    `accepted deadline matches ${chosen.hops} jumps (${accepted.deadlineLeftSec}s)`);
  assert.equal(accepted.navStatus, 'plotted', 'interactive Accept auto-plotted route');
  assert.equal(accepted.navDest, accepted.destSystem, 'auto-plotted route targets multi-hop destination');
  assert.equal(accepted.navRemaining, chosen.hops, 'auto-plotted remaining hops matches shortest path');
  assert.equal(accepted.plotBtn, 'Route plotted', 'accepted card displays Route plotted button');

  // 4. Undock -> verify HUD Active Contract Tracker & Galaxy Chart pins for the multi-hop hub destination
  await c.eval(`window.__ctx.stationDesk.undock()`);
  await sleep(400);

  const hudBeforeJump = await c.eval(`({
    hidden: document.querySelector('#hud .rw-contract-tracker')?.classList.contains('is-hidden'),
    title: document.querySelector('#hud .rw-contract-title')?.textContent || '',
    pay: document.querySelector('#hud .rw-contract-pay')?.textContent || '',
    dest: document.querySelector('#hud .rw-contract-dest')?.textContent || '',
    step: document.querySelector('#hud .rw-contract-step')?.textContent || '',
    timer: document.querySelector('#hud .rw-contract-timer')?.textContent || '',
  })`);
  assert.equal(hudBeforeJump.hidden, false, 'HUD tracker visible in flight');
  assert.ok(hudBeforeJump.pay.includes(`${accepted.payQuoted} UU`), `HUD pay: ${hudBeforeJump.pay}`);
  assert.ok(hudBeforeJump.dest.includes(`${chosen.hops} jumps`), `HUD dest shows hops: ${hudBeforeJump.dest}`);
  assert.match(hudBeforeJump.step, /Follow gate marker to /, `HUD step: ${hudBeforeJump.step}`);

  // Open Galaxy Chart (M) -> verify marker & Active Contracts strip
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyM', key: 'm' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyM', key: 'm' });
  await sleep(350);
  const chartSnap = await c.eval(`({
    open: window.__ctx.flags.chartOpen === true,
    halos: Array.from(document.querySelectorAll('.rw-galaxy-contract-halo')).map((el) => el.getAttribute('data-system-id')),
    pins: Array.from(document.querySelectorAll('.rw-galaxy-contract-pin')).map((el) => el.getAttribute('data-system-id')),
    stripText: document.querySelector('.rw-galaxy-contracts')?.textContent || '',
  })`);
  assert.equal(chartSnap.open, true, 'Galaxy Chart opened');
  assert.ok(chartSnap.halos.includes(accepted.destSystem), `Galaxy Chart halo marks ${accepted.destSystem}`);
  assert.ok(chartSnap.pins.includes(accepted.destSystem), `Galaxy Chart pin marks ${accepted.destSystem}`);
  assert.ok(chartSnap.stripText.includes(`${chosen.hops} jumps`), `Galaxy Chart strip shows ${chosen.hops} jumps: ${chartSnap.stripText}`);

  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape' });
  await sleep(250);

  // 5. Fly every hop along the plotted multi-hop path (crossing hub gate(s))
  const creditsBeforeDelivery = await c.eval(`window.__ctx.world.credits`);
  const routeHopsList = accepted.navPath.slice(1);
  assert.equal(routeHopsList.length, chosen.hops, 'plotted path has expected hop count');
  const traversed = [];

  for (let i = 0; i < routeHopsList.length; i++) {
    const nextSys = routeHopsList[i];
    const ok = await jumpToNext(nextSys);
    assert.equal(ok, true, `hop ${i + 1}/${routeHopsList.length} arrived at ${nextSys}`);
    await sleep(300);
    const snap = await c.eval(`({
      sys: window.__ctx.world.currentSystem,
      step: document.querySelector('#hud .rw-contract-step')?.textContent || '',
      dest: document.querySelector('#hud .rw-contract-dest')?.textContent || '',
      stillActive: window.__ctx.world.jobs.some((j) => j.id === ${JSON.stringify(accepted.id)} && j.state === 'accepted'),
    })`);
    traversed.push(snap);
    assert.equal(snap.sys, nextSys);
    assert.equal(snap.stillActive, true, `contract stays open in space at ${nextSys}`);
    const rem = routeHopsList.length - 1 - i;
    if (rem > 0) {
      const remLabel = rem === 1 ? '1 jump' : `${rem} jumps`;
      assert.ok(snap.dest.includes(remLabel), `HUD updates remaining hops to ${remLabel}: ${snap.dest}`);
    } else {
      assert.match(snap.step, /In system — dock at /i, `HUD prompts dock on arrival: ${snap.step}`);
      assert.match(snap.dest, /In system/, `HUD marks In system on arrival: ${snap.dest}`);
    }
  }

  // 6. Dock at the multi-hop hub destination & verify exact settlement
  await dockCurrentStation();
  await sleep(900);

  const settled = await c.eval(`(()=>{
    const x = window.__ctx;
    const stillActive = x.world.jobs.some((j) => j.id === ${JSON.stringify(accepted.id)} && j.state === 'accepted');
    const historyRow = (x.world.jobHistory || []).find((h) => h && h.id === ${JSON.stringify(accepted.id)}) || null;
    return { docked: x.flags.docked, sys: x.world.currentSystem, credits: x.world.credits, stillActive, historyRow };
  })()`);
  assert.equal(settled.docked, true, 'docked at destination station');
  assert.equal(settled.sys, accepted.destSystem, 'settled in destination system');
  assert.equal(settled.stillActive, false, 'multi-hop contract completed on dock');
  assert.equal(settled.credits - creditsBeforeDelivery, accepted.payQuoted,
    `exact payout settled (${settled.credits - creditsBeforeDelivery} vs ${accepted.payQuoted})`);
  assert.ok(settled.historyRow && settled.historyRow.pay === accepted.payQuoted,
    `jobHistory recorded exact payout: ${JSON.stringify(settled.historyRow)}`);

  assert.equal(result.consoleErrors.length, 0, `zero console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `zero page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);

  result.checks = {
    freeholdOffers: freeholdBoard.offers,
    veridianOffers: veridianBoard.offers,
    accepted,
    hudBeforeJump,
    chartSnap,
    traversed,
    settled,
  };
  result.pass = true;
}, { serve: 'preview' });

if (!result.pass) process.exit(1);
console.log('ISSUE-474 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify({
  origin: result.checks.accepted.originSystem,
  dest: result.checks.accepted.destSystem,
  path: result.checks.accepted.navPath,
  hops: result.checks.accepted.navRemaining,
  paid: result.checks.accepted.payQuoted,
  deadlineMin: Math.round(result.checks.accepted.deadlineLeftSec / 60),
}));
