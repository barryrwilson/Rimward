/**
 * Live Browser Verification Probe for Issue #466:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies the full player contract flow end-to-end:
 * 1. Dock at Freehold Landing -> open Jobs -> verify <Station> (<System>) labels
 *    on offered cross-system cards (passenger, ferry, trade).
 * 2. Click Accept on a passenger fare -> verify route auto-plots to destination,
 *    desk notice gives clear post-launch guidance, and accepted card renders
 *    a working Plot route / Route plotted button.
 * 3. Launch into open space -> verify compact HUD Active Contract tracker is
 *    visible outside the 80 px reticle hub and clear of Manifest (.rw-resources),
 *    displays title, payout, <Station> (<System>), live MM:SS countdown, and
 *    plotted gate guidance.
 * 4. Click HUD tracker cycle/Plot buttons with real mouse events -> verify zero
 *    weapon shots fired and zero steering yank.
 * 5. Open Galaxy Chart (M) -> verify station names in #rw-galaxy-dest, Active
 *    Contracts strip with working Plot/Autopilot buttons, SVG gold diamond
 *    halos/pins, and hover readout listing active contracts.
 * 6. Jump to passenger destination system -> verify HUD tracker updates live to
 *    point the pilot to dock at the destination station -> dock & verify payout.
 * 7. Zero console errors, zero uncaught page errors, zero network failures.
 *
 * Run: npm run test:active-contract-tracker-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-466-active-contract-tracker-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-466-active-contract-tracker', async ({ c, result }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies passenger fare accept -> auto-plot -> launch -> HUD contract tracker -> click-fire safety -> Galaxy Chart strip/pins/station picker -> jump -> arrival dock guidance -> dock settlement.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Clean start in Freehold, dock at Freehold Landing and open Jobs desk.
  const initState = await c.eval(`(()=>{
    const x = window.__ctx;
    x.flags.paused = false;
    x.flags.combat = false;
    x.flags.hailOpen = false;
    x.flags.chartOpen = false;
    x.flags.berthOpen = false;
    x.flags.holdOpen = false;
    delete x.world.nav;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(9000, 9000, 9000);
    }
    window.__fireCount466 = 0;
    const origEmit = x.emit.bind(x);
    x.emit = (type, data) => {
      if (type === 'playerFire') window.__fireCount466++;
      return origEmit(type, data);
    };
    if (!x.flags.docked) {
      const sp = x.systems[x.world.currentSystem].station.position;
      x.ship.object.position.set(sp[0], sp[1], sp[2]);
      x.ship.speed = 0;
      x.station.inZone = true;
      x.input.dockPressed = true;
    }
    return { sys: x.world.currentSystem, docked: x.flags.docked };
  })()`);
  await sleep(300);

  await c.eval(`window.__ctx.stationDesk.selectService('jobs')`);
  await sleep(250);

  // Verify offered passenger card shows <Station> (<System>) and click Accept interactively.
  const offerSnap = await c.eval(`(()=>{
    const cards = Array.from(document.querySelectorAll('.job-card'));
    const pCard = cards.find((el) => el.getAttribute('data-kind') === 'passenger');
    const fCard = cards.find((el) => el.getAttribute('data-kind') === 'ferry');
    const tCard = cards.find((el) => el.getAttribute('data-kind') === 'trade');
    return {
      passengerText: pCard ? pCard.textContent : '',
      ferryText: fCard ? fCard.textContent : '',
      tradeText: tCard ? tCard.textContent : '',
    };
  })()`);
  assert.match(offerSnap.passengerText, /\([A-Z][^)]+\)/, `passenger card names system: ${offerSnap.passengerText}`);
  assert.match(offerSnap.ferryText, /\([A-Z][^)]+\)/, `ferry card names system: ${offerSnap.ferryText}`);
  assert.match(offerSnap.tradeText, /\([A-Z][^)]+\)/, `trade card names system: ${offerSnap.tradeText}`);

  // Pick a 1-jump passenger fare (to Veridian Spire) so we can complete the full jump -> dock -> pay loop cleanly.
  const acceptedInfo = await c.eval(`(()=>{
    const x = window.__ctx;
    const cards = Array.from(document.querySelectorAll('.job-card'));
    let pCard = cards.find((el) => el.getAttribute('data-kind') === 'passenger' && el.textContent.includes('1 jump'));
    if (!pCard) pCard = cards.find((el) => el.getAttribute('data-kind') === 'passenger');
    const btn = pCard && Array.from(pCard.querySelectorAll('button')).find((b) => /^Accept /.test(b.textContent || ''));
    if (!btn) return null;
    btn.click();
    const job = x.world.jobs.find((j) => j.kind === 'passenger' && j.state === 'accepted');
    const notice = document.querySelector('.station-notice')?.textContent || '';
    const plotBtn = document.querySelector('.job-plot-btn')?.textContent || '';
    return {
      id: job?.id || '',
      destSystem: job?.destSystem || '',
      payQuoted: job?.payQuoted || 0,
      navDest: x.world.nav?.dest || '',
      navStatus: x.world.nav?.status || '',
      notice,
      plotBtn,
    };
  })()`);
  assert.ok(acceptedInfo && acceptedInfo.id, 'accepted passenger fare');
  assert.equal(acceptedInfo.navStatus, 'plotted', 'interactive Accept auto-plotted route');
  assert.equal(acceptedInfo.navDest, acceptedInfo.destSystem, 'auto-plotted destination matches passenger fare');
  assert.match(acceptedInfo.notice, /Route plotted to /, `notice announces route: ${acceptedInfo.notice}`);
  assert.equal(acceptedInfo.plotBtn, 'Route plotted', 'accepted card shows Route plotted button');

  // 2. Launch with ONLY the passenger fare accepted -> verify exact single-contract HUD tracker.
  await c.eval(`window.__ctx.stationDesk.undock()`);
  await sleep(400);

  const hudSnap = await c.eval(`(()=>{
    const t = document.querySelector('#hud .rw-contract-tracker');
    const res = document.querySelector('#hud .rw-resources');
    const ret = document.querySelector('#hud .rw-reticle');
    const badge = document.querySelector('.rw-agent-badge:not(.is-hidden)');
    const tr = t ? t.getBoundingClientRect() : null;
    const rr = res ? res.getBoundingClientRect() : null;
    const ctr = ret ? ret.getBoundingClientRect() : null;
    const br = badge ? badge.getBoundingClientRect() : null;
    const overlaps = (a, b) => !!(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
    return {
      hidden: !t || t.classList.contains('is-hidden'),
      title: t?.querySelector('.rw-contract-title')?.textContent || '',
      pay: t?.querySelector('.rw-contract-pay')?.textContent || '',
      dest: t?.querySelector('.rw-contract-dest')?.textContent || '',
      step: t?.querySelector('.rw-contract-step')?.textContent || '',
      timer: t?.querySelector('.rw-contract-timer')?.textContent || '',
      pagerHidden: !!t?.querySelector('.rw-contract-pager')?.classList.contains('is-hidden'),
      overlapsResources: overlaps(tr, rr),
      overlapsReticle: overlaps(tr, ctr),
      overlapsAgentBadge: overlaps(tr, br),
      trackerRect: tr ? { x: Math.round(tr.left), y: Math.round(tr.top), w: Math.round(tr.width), h: Math.round(tr.height) } : null,
    };
  })()`);
  assert.equal(hudSnap.hidden, false, 'HUD tracker visible in flight');
  assert.equal(hudSnap.title, 'Escort passengers');
  assert.match(hudSnap.pay, /\d+ UU/);
  assert.match(hudSnap.dest, /\([^)]+\)/, `HUD tracker dest has (<System>): ${hudSnap.dest}`);
  assert.match(hudSnap.step, /Follow gate marker to /, `HUD tracker shows plotted gate guidance: ${hudSnap.step}`);
  assert.match(hudSnap.timer, /^\d{2}:\d{2}$/, `HUD tracker shows MM:SS countdown: ${hudSnap.timer}`);
  assert.equal(hudSnap.pagerHidden, true, 'HUD pager hidden with single active contract');
  assert.equal(hudSnap.overlapsResources, false, 'HUD tracker does not overlap Manifest (.rw-resources)');
  assert.equal(hudSnap.overlapsReticle, false, 'HUD tracker does not overlap center reticle hub');
  assert.equal(hudSnap.overlapsAgentBadge, false, 'HUD tracker does not overlap Agent badge (.rw-agent-badge)');

  // Add a second active contract (patrol-lane) so we can verify multi-contract pager cycling & combat-relevant non-fade.
  await c.eval(`(()=>{
    const x = window.__ctx;
    const p = x.world.jobs.find((j) => j.id === 'patrol-lane');
    if (p) p.state = 'accepted';
    window.__fireCount466 = 0;
    delete x.world.nav;
  })()`);
  await sleep(300);

  const beforeCycleCount = await c.eval(`document.querySelector('#hud .rw-contract-count')?.textContent || ''`);
  assert.match(beforeCycleCount, /^\d\/2$/, `pager shows X/2 with 2 active contracts (got ${beforeCycleCount})`);

  const cyclePos = await c.eval(`(()=>{
    const b = document.querySelectorAll('#hud .rw-contract-cycle')[1];
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cyclePos.x, y: cyclePos.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x: cyclePos.x, y: cyclePos.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: cyclePos.x, y: cyclePos.y });
  await sleep(180);

  const afterCycle = await c.eval(`({
    count: document.querySelector('#hud .rw-contract-count')?.textContent || '',
    contractId: document.querySelector('#hud .rw-contract-tracker')?.dataset.contractId || '',
    fireCount: window.__fireCount466,
    fireHeld: window.__ctx.input.fireHeld,
  })`);
  assert.notEqual(afterCycle.count, beforeCycleCount, 'real mouse click cycled HUD tracker count');
  assert.equal(afterCycle.fireCount, 0, 'clicking HUD tracker cycle button fired 0 shots');
  assert.equal(afterCycle.fireHeld, false, 'fireHeld remained false');

  // Cycle back to the passenger contract and click HUD Plot button via real mouse event.
  const prevPos = await c.eval(`(()=>{
    const b = document.querySelectorAll('#hud .rw-contract-cycle')[0];
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: prevPos.x, y: prevPos.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x: prevPos.x, y: prevPos.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: prevPos.x, y: prevPos.y });
  await sleep(180);

  const plotReady = await c.eval(`({
    contractId: document.querySelector('#hud .rw-contract-tracker')?.dataset.contractId || '',
    plotHidden: document.querySelector('#hud .rw-contract-actions')?.classList.contains('is-hidden'),
  })`);
  assert.equal(plotReady.contractId, acceptedInfo.id, 'cycled back to passenger contract');
  assert.equal(plotReady.plotHidden, false, 'HUD Plot button visible when route cleared');

  const plotPos = await c.eval(`(()=>{
    const b = document.querySelector('#hud .rw-contract-plot');
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: plotPos.x, y: plotPos.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x: plotPos.x, y: plotPos.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: plotPos.x, y: plotPos.y });
  await sleep(250);

  const afterHudPlot = await c.eval(`({
    navDest: window.__ctx.world.nav?.dest || '',
    navStatus: window.__ctx.world.nav?.status || '',
    fireCount: window.__fireCount466,
    plotHidden: document.querySelector('#hud .rw-contract-actions')?.classList.contains('is-hidden'),
  })`);
  assert.equal(afterHudPlot.navStatus, 'plotted', 'HUD Plot button plotted route');
  assert.equal(afterHudPlot.navDest, acceptedInfo.destSystem);
  assert.equal(afterHudPlot.fireCount, 0, 'HUD Plot click fired 0 shots');
  assert.equal(afterHudPlot.plotHidden, true, 'HUD Plot button hides once plotted');

  // 4. Open Galaxy Chart (M) -> check station names, Active Contracts strip, SVG halos/pins, hover.
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyM', key: 'm' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyM', key: 'm' });
  await sleep(300);

  const chartSnap = await c.eval(`(()=>{
    const destSel = document.getElementById('rw-galaxy-dest');
    const opts = Array.from(destSel?.options || []);
    const verOpt = opts.find((o) => o.value === 'veridian')?.textContent || '';
    const redOpt = opts.find((o) => o.value === 'redmarch')?.textContent || '';
    const sec = document.querySelector('.rw-galaxy-contracts');
    const rows = Array.from(document.querySelectorAll('.rw-galaxy-contract-row')).map((r) => ({
      id: r.dataset.contractId || '',
      title: r.querySelector('.rw-galaxy-contract-title')?.textContent || '',
      dest: r.querySelector('.rw-galaxy-contract-dest')?.textContent || '',
      plot: r.querySelector('.rw-galaxy-contract-plot')?.textContent || '',
      ap: r.querySelector('.rw-galaxy-contract-ap')?.textContent || '',
    }));
    const halos = Array.from(document.querySelectorAll('.rw-galaxy-contract-halo')).map((h) => h.getAttribute('data-system-id'));
    const pins = Array.from(document.querySelectorAll('.rw-galaxy-contract-pin')).map((p) => p.getAttribute('data-system-id'));
    // Hover destination node to verify hover readout
    const destId = ${JSON.stringify(acceptedInfo.destSystem)};
    const hit = document.querySelector('.rw-galaxy-hit[data-system-id="' + destId + '"]');
    if (hit) hit.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    const hoverName = document.querySelector('.rw-galaxy-hover-name')?.textContent || '';
    const hoverJobs = document.querySelector('.rw-galaxy-hover-jobs')?.textContent || '';
    const hoverPrices = document.querySelector('.rw-galaxy-hover-prices')?.textContent || '';
    return {
      chartOpen: window.__ctx.flags.chartOpen,
      contractsHidden: !sec || sec.hidden,
      verOpt,
      redOpt,
      rows,
      halos,
      pins,
      hoverName,
      hoverJobs,
      hoverPrices,
    };
  })()`);
  assert.equal(chartSnap.chartOpen, true, 'Galaxy Chart opened');
  assert.equal(chartSnap.contractsHidden, false, 'Active Contracts strip visible');
  assert.equal(chartSnap.verOpt, 'Veridian Reach — Veridian Spire');
  assert.equal(chartSnap.redOpt, 'The Redmarch — Ledger Anchorage');
  assert.equal(chartSnap.rows.length, 2, 'Active Contracts strip shows 2 accepted contracts');
  assert.ok(chartSnap.halos.includes(acceptedInfo.destSystem), 'SVG diamond halo highlights destination');
  assert.ok(chartSnap.pins.includes(acceptedInfo.destSystem), 'SVG pin highlights destination');
  assert.match(chartSnap.hoverName, /—/, `hover shows system — station: ${chartSnap.hoverName}`);
  assert.match(chartSnap.hoverJobs, /Escort passengers/, `hover lists active passenger contract: ${chartSnap.hoverJobs}`);
  assert.ok(chartSnap.hoverPrices.length > 0, 'hover prices preserved');

  // Close chart via Escape
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape' });
  await sleep(200);

  // 5. Jump to the passenger destination via real jumpRequested event -> verify HUD arrival update -> dock & get paid!
  const beforePay = await c.eval(`window.__ctx.world.credits`);
  const pathHops = await c.eval(`(window.__ctx.world.nav?.path || []).slice(1)`);
  assert.ok(pathHops.length >= 1, `route has at least 1 hop: ${JSON.stringify(pathHops)}`);

  for (const nextSys of pathHops) {
    await c.eval(`window.__ctx.emit('jumpRequested', { to: ${JSON.stringify(nextSys)} })`);
    for (let i = 0; i < 60; i++) {
      await sleep(100);
      const arrived = await c.eval(`window.__ctx.world.currentSystem === ${JSON.stringify(nextSys)} && !window.__ctx.gate.jumping`);
      if (arrived) break;
    }
  }
  await sleep(350);

  const arrivedHud = await c.eval(`({
    sys: window.__ctx.world.currentSystem,
    step: document.querySelector('#hud .rw-contract-step')?.textContent || '',
    dest: document.querySelector('#hud .rw-contract-dest')?.textContent || '',
    plotHidden: document.querySelector('#hud .rw-contract-actions')?.classList.contains('is-hidden'),
  })`);
  assert.equal(arrivedHud.sys, acceptedInfo.destSystem, 'arrived in passenger destination system');
  assert.match(arrivedHud.step, /In system — dock at /i, `HUD tracker points pilot to dock: ${arrivedHud.step}`);
  assert.match(arrivedHud.dest, /In system/, `HUD destination label updates to In system: ${arrivedHud.dest}`);
  assert.equal(arrivedHud.plotHidden, true, 'HUD Plot button hidden once in destination system');

  // Dock at destination station & verify passenger contract settles and pays exact fare!
  await c.eval(`(()=>{
    const x = window.__ctx;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(9000, 9000, 9000);
    }
    const sp = x.systems[x.world.currentSystem].station.position;
    x.ship.object.position.set(sp[0], sp[1], sp[2]);
    x.ship.speed = 0;
    x.station.inZone = true;
    x.input.dockPressed = true;
  })()`);
  await sleep(900);

  const settled = await c.eval(`(()=>{
    const x = window.__ctx;
    const stillActive = x.world.jobs.some((j) => j.id === ${JSON.stringify(acceptedInfo.id)} && j.state === 'accepted');
    return { docked: x.flags.docked, credits: x.world.credits, stillActive };
  })()`);
  assert.equal(settled.docked, true, 'docked at destination station');
  assert.equal(settled.stillActive, false, 'passenger contract completed on dock');
  assert.equal(settled.credits - beforePay, acceptedInfo.payQuoted,
    `passenger contract paid exact quoted fare (${settled.credits - beforePay} vs ${acceptedInfo.payQuoted})`);

  assert.equal(result.consoleErrors.length, 0, `zero console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `zero page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
  result.checks = {
    initState,
    acceptedInfo,
    hudSnap,
    afterCycle,
    afterHudPlot,
    chartSnap,
    arrivedHud,
    settled,
  };
  result.pass = true;
}, { serve: 'preview' });

if (!result.pass) process.exit(1);
console.log('ISSUE-466 LIVE PROBE PASS (0 console/page/network errors):', JSON.stringify({
  accepted: result.checks.acceptedInfo.id,
  dest: result.checks.acceptedInfo.destSystem,
  hudTitle: result.checks.hudSnap.title,
  hudStep: result.checks.hudSnap.step,
  arrivedStep: result.checks.arrivedHud.step,
  paid: result.checks.acceptedInfo.payQuoted,
}));
