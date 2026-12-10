/**
 * Live Browser Verification Probe for Jobs Board Scrolling:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies:
 * 1. Jobs Board at Toll Countinghouse renders a tall scrollable list (10+ cards, large maxScroll).
 * 2. Continuous smooth scroll gesture (`Input.synthesizeScrollGesture`) crosses multiple 1-second
 *    docked refresh ticks and reaches the bottom of all jobs monotonically with zero stalls,
 *    zero backward jumps, and zero outer `.station-panel` DOM teardowns.
 * 3. Active `<120s` countdown ticks and expanded `<details.jobs-policy>` state survive live
 *    refresh ticks without detaching `.station-panel` or jumping `scrollTop`.
 * 4. Real mouse click on `Accept` for a lower-board job at the bottom of the list updates the
 *    card in place without resetting `scrollTop` back to the top or middle.
 * 5. Navigating Back (`Esc`) and re-entering Jobs Board (`2`) resets `scrollTop` cleanly to 0.
 * 6. Zero console errors, zero uncaught page errors, zero network failures.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/jobs-board-scroll-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('jobs-board-scroll', async ({ c, result, act, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Berth at Toll Countinghouse and verify smooth end-to-end Jobs Board scrolling, live countdown stability, lower-board Accept preservation, and clean reset on re-entry.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Berth at Toll Countinghouse (or fallback to freehold).
  await c.eval(`(()=>{
    const x = window.__ctx;
    const sysId = Object.keys(x.systems).find(k => (x.systems[k]?.station?.name || '').includes('Toll')) || 'freehold';
    if (x.flags.docked) x.stationDesk.undock();
    if (x.world.currentSystem !== sysId) { x.world.currentSystem = sysId; x.emit('systemLoaded', { to: sysId }); }
    const p = x.systems[sysId].station.position;
    for (const s of x.ships) if (s?.object) s.object.position.set(p[0]+9000, p[1]+9000, p[2]+9000);
    x.flags.combat = false;
    x.ship.object.position.set(p[0]+36, p[1], p[2]);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
  })()`);
  for (let i = 0; i < 80; i++) {
    const ok = await c.eval(`window.__ctx.station?.inZone === true`);
    if (ok) break;
    await sleep(100);
  }
  await act('dock');
  await wait((s) => s.flags.docked, 15, 'dock station');

  // Open Jobs Board via Digit2.
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit2', key: '2' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit2', key: '2' });
  await sleep(400);

  // 1. Inspect initial Jobs Board dimensions and start 50ms sampler.
  const init = await c.eval(`(()=>{
    const panel = document.querySelector('.station-panel');
    const cards = [...document.querySelectorAll('.job-card')];
    const r = panel ? panel.getBoundingClientRect() : null;
    window.__jobsPanelRef = panel;
    window.__jobsSamples = [];
    window.__jobsT0 = performance.now();
    window.__jobsSampler = setInterval(() => {
      const cur = document.querySelector('.station-panel');
      window.__jobsSamples.push({
        t: Math.round(performance.now() - window.__jobsT0),
        same: cur === window.__jobsPanelRef,
        scrollTop: Math.round(cur?.scrollTop || 0),
        scrollHeight: cur?.scrollHeight || 0,
      });
    }, 50);
    return {
      station: document.querySelector('.station-title')?.textContent || '',
      cards: cards.length,
      clientHeight: panel?.clientHeight || 0,
      scrollHeight: panel?.scrollHeight || 0,
      maxScroll: panel ? panel.scrollHeight - panel.clientHeight : 0,
      rect: r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null,
    };
  })()`);
  assert.ok(init.cards >= 10, `expected >= 10 job cards, got ${init.cards}`);
  assert.ok(init.maxScroll >= 1000, `expected deep scroll range (>= 1000px), got ${init.maxScroll}`);

  // 2. Smoothly scroll past the middle all the way to the bottom across multiple 1s ticks.
  const cx = Math.round(init.rect.left + init.rect.width / 2);
  const cy = Math.round(init.rect.top + init.rect.height / 2);
  await c.send('Input.synthesizeScrollGesture', {
    x: cx,
    y: cy,
    yDistance: -(init.maxScroll + 400),
    speed: 950,
    gestureSourceType: 'mouse',
    repeatCount: 1,
    repeatDelayMs: 250,
  });
  await sleep(1600); // cross 1s idle refresh while resting at bottom

  const scrollReport = await c.eval(`(()=>{
    clearInterval(window.__jobsSampler);
    const panel = document.querySelector('.station-panel');
    const cards = [...document.querySelectorAll('.job-card')];
    const lastCard = cards[cards.length - 1];
    const pr = panel?.getBoundingClientRect();
    const lr = lastCard?.getBoundingClientRect();
    const samples = window.__jobsSamples || [];
    let backwardJumps = 0;
    let allSamePanel = true;
    for (let i = 0; i < samples.length; i++) {
      if (!samples[i].same) allSamePanel = false;
      if (i > 0 && samples[i].scrollTop + 2 < samples[i - 1].scrollTop) backwardJumps++;
    }
    return {
      samePanel: panel === window.__jobsPanelRef,
      allSamePanel,
      backwardJumps,
      finalScrollTop: Math.round(panel?.scrollTop || 0),
      maxScroll: panel ? Math.round(panel.scrollHeight - panel.clientHeight) : 0,
      lastCardVisible: !!(lr && pr && lr.top >= pr.top - 2 && lr.bottom <= pr.bottom + 2),
      lastCardTitle: lastCard?.querySelector('.job-title')?.textContent || '',
    };
  })()`);
  assert.equal(scrollReport.samePanel, true, 'outer station-panel stayed mounted across scroll + idle');
  assert.equal(scrollReport.allSamePanel, true, 'zero panel teardowns during entire smooth scroll');
  assert.equal(scrollReport.backwardJumps, 0, `zero backward scroll jumps (got ${scrollReport.backwardJumps})`);
  assert.ok(scrollReport.finalScrollTop >= scrollReport.maxScroll - 8,
    `reached bottom of Jobs Board (${scrollReport.finalScrollTop} vs max ${scrollReport.maxScroll})`);
  assert.equal(scrollReport.lastCardVisible, true, `last job card fully visible (${scrollReport.lastCardTitle})`);
  await checkpoint('jobs-board-scrolled-bottom');

  // 3. Force a live <120s countdown tick + expand <details.jobs-policy> and cross 1.5s refresh.
  await c.eval(`(()=>{
    const x = window.__ctx;
    const j = x.world.jobs.find(row => row && row.state === 'offered' && Number.isFinite(row.deadline) && row.originSystem === x.world.currentSystem);
    if (j) j.deadline = x.world.time + 45;
    const pol = document.querySelector('details.jobs-policy');
    if (pol) pol.open = true;
  })()`);
  const beforeTickScroll = await c.eval(`Math.round(document.querySelector('.station-panel')?.scrollTop || 0)`);
  await sleep(1600);
  const afterTick = await c.eval(`(()=>{
    const p = document.querySelector('.station-panel');
    const pol = document.querySelector('details.jobs-policy');
    return {
      samePanel: p === window.__jobsPanelRef,
      scrollTop: Math.round(p?.scrollTop || 0),
      policyOpen: !!pol?.open,
    };
  })()`);
  assert.equal(afterTick.samePanel, true, 'panel stayed mounted across live <120s countdown refresh');
  assert.equal(afterTick.policyOpen, true, '<details.jobs-policy> stayed open across live refresh');
  assert.ok(Math.abs(afterTick.scrollTop - beforeTickScroll) <= 4,
    `scrollTop preserved across live countdown refresh (${afterTick.scrollTop} vs ${beforeTickScroll})`);

  // 4. Click Accept on a bottom-board visible offered job (skipping shadow courier fixture edge case)
  // and verify the panel stays mounted and scroll stays at the bottom.
  const targetBtnInfo = await c.eval(`(()=>{
    const panel = document.querySelector('.station-panel');
    const pr = panel.getBoundingClientRect();
    const cards = [...document.querySelectorAll('.job-card')];
    for (let i = cards.length - 1; i >= 0; i--) {
      const title = cards[i].querySelector('.job-title')?.textContent || '';
      if (/Shadow courier/i.test(title)) continue;
      const btn = [...cards[i].querySelectorAll('button')].find(b => /^Accept \\(\\d+\\)$/.test(b.textContent || ''));
      if (!btn) continue;
      const br = btn.getBoundingClientRect();
      if (br.top >= pr.top && br.bottom <= pr.bottom) {
        return {
          title,
          x: Math.round(br.left + br.width / 2),
          y: Math.round(br.top + br.height / 2),
          scrollTop: Math.round(panel.scrollTop),
        };
      }
    }
    return null;
  })()`);
  assert.ok(targetBtnInfo, 'found visible bottom-board Accept button');
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: targetBtnInfo.x, y: targetBtnInfo.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: targetBtnInfo.x, y: targetBtnInfo.y, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: targetBtnInfo.x, y: targetBtnInfo.y, button: 'left', clickCount: 1 });
  await sleep(400);

  const afterAccept = await c.eval(`(()=>{
    const p = document.querySelector('.station-panel');
    const accepted = [...document.querySelectorAll('.job-accepted')].length;
    const notice = document.querySelector('.station-notice')?.textContent || '';
    return {
      samePanel: p === window.__jobsPanelRef,
      scrollTop: Math.round(p?.scrollTop || 0),
      accepted,
      notice,
    };
  })()`);
  assert.equal(afterAccept.samePanel, true, 'panel stayed mounted when accepting bottom job');
  assert.ok(afterAccept.accepted >= 1, `bottom job accepted: ${JSON.stringify({ targetBtnInfo, afterAccept })}`);
  assert.ok(Math.abs(afterAccept.scrollTop - targetBtnInfo.scrollTop) <= 80,
    `scrollTop stayed at bottom after Accept (${afterAccept.scrollTop} vs ${targetBtnInfo.scrollTop})`);

  // 5. Esc back to Dock Home and re-open Jobs Board: scrollTop resets to 0.
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape' });
  await sleep(250);
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit2', key: '2' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit2', key: '2' });
  await sleep(300);
  const resetScroll = await c.eval(`Math.round(document.querySelector('.station-panel')?.scrollTop || 0)`);
  assert.equal(resetScroll, 0, 're-entering Jobs Board resets scrollTop to 0');

  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
}, { serve: 'preview' });

if (result.verdict !== 'PASS') process.exit(1);
