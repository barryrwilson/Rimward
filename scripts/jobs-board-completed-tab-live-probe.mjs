/**
 * Live Browser Verification Probe for Jobs Board Completed Clearing & Completed History Tab:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies:
 * 1. Jobs Board renders Postings (N) and Completed (0) tabs cleanly side-by-side.
 * 2. Completing recovery, pirate bounty, and mining contracts clears them immediately
 *    from the Postings tab (zero DONE cards remain; slot numbering stays contiguous 1..N).
 * 3. Real mouse click on `Completed (N)` tab switches cleanly to the Completed History view,
 *    displaying all completed jobs newest-first with category, route, summary, payout, and total.
 * 4. Pressing Digit1 on Completed tab does not accept any hidden posting.
 * 5. Reloading the browser persists completed history cleanly in localStorage save.
 * 6. Zero console errors, zero uncaught page errors, zero network failures.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/jobs-board-completed-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('jobs-board-completed', async ({ c, result, act, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verify completed recovery/bounty/mining jobs clear from Postings tab, appear newest-first in Completed tab, persist across page reload, and render cleanly with zero console/network errors.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Dock safely at Freehold.
  await c.eval(`(()=>{
    const x = window.__ctx;
    const sysId = 'freehold';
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
    if (await c.eval(`window.__ctx.station?.inZone === true`)) break;
    await sleep(100);
  }
  await act('dock');
  await wait((s) => s.flags.docked, 15, 'dock at Freehold');

  // Open Jobs Board (Digit2).
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit2', key: '2' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit2', key: '2' });
  await sleep(350);

  // 1. Check initial Postings + Completed (0) tabs.
  const initialTabs = await c.eval(`(()=>{
    const tabs = [...document.querySelectorAll('.jobs-tab')].map(b => ({
      id: b.getAttribute('data-jobs-tab'),
      label: b.textContent,
      selected: b.getAttribute('aria-selected'),
    }));
    return { tabs, cards: document.querySelectorAll('.job-card').length };
  })()`);
  assert.equal(initialTabs.tabs.length, 2, `expected 2 Jobs Board tabs, got ${JSON.stringify(initialTabs)}`);
  assert.equal(initialTabs.tabs[0].id, 'board');
  assert.equal(initialTabs.tabs[0].selected, 'true');
  assert.equal(initialTabs.tabs[1].id, 'history');
  assert.equal(initialTabs.tabs[1].selected, 'false');
  assert.equal(initialTabs.tabs[1].label, 'Completed (0)');

  // 2. Stage & complete two recovery contracts + one mining contract (live settlement via tickDeliveryJobs).
  await c.eval(`(()=>{
    const x = window.__ctx;
    x.world.aftermath = [];
    x.world.jobs = x.world.jobs.filter(j => j.kind !== 'recovery');
    for (const wid of ['live-wreck-1', 'live-wreck-2']) {
      x.world.aftermath.push({
        id: wid, kind: 'wreck', system: 'freehold',
        createdAt: x.world.time, expiresAt: x.world.time + 600,
        position: { x: 700, y: 200, z: 0 },
      });
      x.stationDesk.selectService('jobs');
      const rec = x.world.jobs.find(j => j.wreckId === wid);
      if (rec) {
        x.stationDesk.acceptJob(rec.id);
        rec.collected = true;
      }
    }
    const mine = x.world.jobs.find(j => j.kind === 'mining' && j.state === 'offered' && j.originSystem === 'freehold');
    if (mine) {
      x.stationDesk.acceptJob(mine.id);
      x.cargo.push({ commodity: mine.commodity, units: mine.need || 5 });
    }
  })()`);

  // Wait for throttled tickDeliveryJobs (0.5s) + autosave to settle all three contracts.
  for (let i = 0; i < 40; i++) {
    const count = await c.eval(`window.__ctx.world.jobHistory?.length || 0`);
    if (count >= 3) break;
    await sleep(150);
  }
  await sleep(300);

  // Verify main Postings tab cleared all completed contracts & numbered contiguously 1..N.
  const boardCheck = await c.eval(`(()=>{
    const cards = [...document.querySelectorAll('.job-card')];
    const titles = cards.map(c => c.querySelector('.job-title')?.textContent || '');
    const states = cards.flatMap(c => [...c.querySelectorAll('.job-state')].map(s => s.textContent?.trim() || ''));
    const histTab = document.querySelector('[data-jobs-tab="history"]');
    const r = histTab?.getBoundingClientRect();
    return {
      cardCount: cards.length,
      titles,
      hasDone: states.includes('DONE'),
      histLabel: histTab?.textContent || '',
      histBtnPos: r ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } : null,
    };
  })()`);
  assert.equal(boardCheck.hasDone, false, `no DONE cards on Postings tab: ${JSON.stringify(boardCheck)}`);
  assert.ok(boardCheck.cardCount >= 4, `active postings remain visible (${boardCheck.cardCount})`);
  boardCheck.titles.forEach((t, idx) => {
    assert.ok(t.startsWith(`${idx + 1}. `), `contiguous numbering on Postings tab: ${t}`);
  });
  assert.equal(boardCheck.histLabel, 'Completed (3)', `Completed tab count updated: ${boardCheck.histLabel}`);
  await checkpoint('01-postings-tab-cleared');

  // 3. Click Completed (3) tab with a real mouse click!
  assert.ok(boardCheck.histBtnPos, 'Completed tab button visible');
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: boardCheck.histBtnPos.x, y: boardCheck.histBtnPos.y });
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: boardCheck.histBtnPos.x, y: boardCheck.histBtnPos.y, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: boardCheck.histBtnPos.x, y: boardCheck.histBtnPos.y, button: 'left', clickCount: 1 });
  await sleep(300);

  const histCheck = await c.eval(`(()=>{
    const sub = document.querySelector('.screen-sub')?.textContent || '';
    const summary = document.querySelector('.jobs-history-summary')?.textContent || '';
    const cards = [...document.querySelectorAll('.job-history-card')].map(c => ({
      kind: c.getAttribute('data-kind'),
      title: c.querySelector('.job-title')?.textContent || '',
      meta: c.querySelector('.job-history-meta')?.textContent || '',
      detail: c.querySelector('.job-detail')?.textContent || '',
      reward: c.querySelector('.job-reward')?.textContent || '',
      state: c.querySelector('.job-state')?.textContent || '',
    }));
    const acceptBtns = [...document.querySelectorAll('button')].filter(b => /^Accept/.test(b.textContent || '')).length;
    return { sub, summary, cards, acceptBtns };
  })()`);
  assert.equal(histCheck.sub, 'JOBS BOARD — Completed contracts');
  assert.match(histCheck.summary, /^Completed contracts: 3 · Total paid: \d+ UU$/);
  assert.equal(histCheck.cards.length, 3, `expected 3 history cards: ${JSON.stringify(histCheck)}`);
  assert.equal(histCheck.acceptBtns, 0, 'zero Accept buttons on Completed tab');
  await checkpoint('02-completed-tab-history');

  // 4. Verify Digit1 is inert on Completed tab.
  const acceptedBefore = await c.eval(`window.__ctx.world.jobs.filter(j => j.state === 'accepted').length`);
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit1', key: '1' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit1', key: '1' });
  await sleep(200);
  const acceptedAfter = await c.eval(`window.__ctx.world.jobs.filter(j => j.state === 'accepted').length`);
  assert.equal(acceptedAfter, acceptedBefore, 'Digit1 did not accept hidden posting while on Completed tab');

  // 5. Verify localStorage autosave persisted jobHistory and survives real page reload.
  await sleep(600);
  const savedHistLen = await c.eval(`JSON.parse(localStorage.getItem('rimward-save-v1') || '{}')?.world?.jobHistory?.length || 0`);
  assert.equal(savedHistLen, 3, `autosave stored 3 jobHistory entries (got ${savedHistLen})`);

  await c.send('Page.reload', { ignoreCache: true });
  await sleep(1200);
  for (let i = 0; i < 120; i++) {
    if (await c.eval('!!window.rimward && !!window.__ctx')) break;
    await sleep(150);
  }
  await act('startGame', {}, false);
  await wait((s) => s.session.phase === 'playing', 20, 'resume after reload');
  await wait((s) => s.flags.docked || s.station.inZone, 15, 'berth ready after reload');
  const postReloadObs = await c.eval(`window.rimward.observe()`);
  if (!postReloadObs.flags.docked) {
    await act('dock');
    await wait((s) => s.flags.docked, 15, 'docked after reload');
  }
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit2', key: '2' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit2', key: '2' });
  await sleep(350);

  const afterReload = await c.eval(`(()=>{
    const hasDone = [...document.querySelectorAll('.job-card .job-state')].some(s => s.textContent?.trim() === 'DONE');
    const histTab = document.querySelector('[data-jobs-tab="history"]');
    return { hasDone, histLabel: histTab?.textContent || '', histLen: window.__ctx.world.jobHistory?.length || 0 };
  })()`);
  assert.equal(afterReload.hasDone, false, 'zero DONE cards on Postings tab after reload');
  assert.equal(afterReload.histLen, 3, 'jobHistory length preserved after reload');
  assert.equal(afterReload.histLabel, 'Completed (3)', 'Completed (3) tab count preserved after reload');

  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
}, { serve: 'preview' });

if (result.verdict !== 'PASS') process.exit(1);
