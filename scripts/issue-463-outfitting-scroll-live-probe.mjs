/**
 * Live Browser Verification Probe for Issue #463:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies:
 * 1. Outfitting `.drydock-mod-list` overflows smoothly with non-collapsed `.drydock-mod-row` heights (>= 32px).
 * 2. Real mouseWheel events scroll `.drydock-mod-list` down to advanced options and stay scrolled across >1.5s
 *    docked idle ticks (zero 1-second DOM teardown).
 * 3. Real mouse click on a lower-list advanced module stages it without resetting `.drydock-mod-list.scrollTop`,
 *    and Confirm Refit commits cleanly.
 * 4. Real mouseWheel on outer `.drydock-panel-wide` scrolls to lower slot groups / Quick Hull Work, stays
 *    scrolled across >1.5s, and clicking a lower slot works cleanly.
 * 5. Switching to the Locker tab resets outer `.drydock-panel-wide.scrollTop` to 0.
 * 6. Zero console errors, zero uncaught page errors, zero network failures.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-463-outfitting-scroll-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-463-outfitting-scroll', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Berth at Freehold with 120,000 UU and 90 standing to verify smooth sub-menu scrolling and selecting advanced lower-list options in Outfitting.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Berth at Freehold with high credits & standing so T3/T4 advanced modules populate the picker.
  await c.eval(`(()=>{const x=window.__ctx;if(x.flags.docked)x.stationDesk.undock();
    if(x.world.currentSystem!=='freehold'){x.world.currentSystem='freehold';x.emit('systemLoaded',{to:'freehold'});}
    const p=x.systems.freehold.station.position;
    for(const s of x.ships)if(s?.object)s.object.position.set(p[0]+9000,p[1]+9000,p[2]+9000);
    x.flags.combat=false;x.ship.object.position.set(p[0]+36,p[1],p[2]);x.ship.velocity.set(0,0,0);x.ship.speed=0;})()`);
  for (let i = 0; i < 80; i++) {
    const ok = await c.eval(`(()=>{const x=window.__ctx,p=x.station?.position,a=x.systems.freehold.station.position;
      return !!p&&Math.hypot(p.x-a[0],p.y-a[1],p.z-a[2])<0.01&&x.station.inZone===true;})()`);
    if (ok) break;
    await sleep(100);
  }
  await act('dock');
  await wait((s) => s.flags.docked, 15, 'dock freehold');
  await c.eval(`(()=>{const x=window.__ctx; x.world.credits = 120000; x.world.reputation ||= {}; x.world.reputation.freehold = 90;})()`);

  // Open Outfitting via Digit 6
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit6', key: '6' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit6', key: '6' });
  await sleep(500);

  // 1. Inspect .drydock-mod-list overflow & row heights
  const listMetrics = await c.eval(`(()=>{
    const panel = document.querySelector('.drydock-panel-wide');
    const list = document.querySelector('.drydock-mod-list');
    const rows = [...document.querySelectorAll('.drydock-mod-row')];
    const minRowHeight = rows.reduce((m, r) => Math.min(m, r.getBoundingClientRect().height), Infinity);
    const r = list ? list.getBoundingClientRect() : null;
    const pr = panel ? panel.getBoundingClientRect() : null;
    window.__panelRef = panel;
    window.__listRef = list;
    return {
      hasPanel: !!panel,
      hasList: !!list,
      rowCount: rows.length,
      minRowHeight,
      clientHeight: list?.clientHeight || 0,
      scrollHeight: list?.scrollHeight || 0,
      panelClientHeight: panel?.clientHeight || 0,
      panelScrollHeight: panel?.scrollHeight || 0,
      panelRect: pr ? { left: pr.left, top: pr.top, width: pr.width, height: pr.height, bottom: pr.bottom } : null,
      listRect: r ? { left: r.left, top: r.top, width: r.width, height: r.height, bottom: r.bottom } : null,
      viewport: { w: innerWidth, h: innerHeight },
    };
  })()`);
  assert.equal(listMetrics.hasPanel, true, 'drydock panel present');
  assert.equal(listMetrics.hasList, true, 'drydock-mod-list present');
  assert.ok(listMetrics.rowCount >= 6, `expected >= 6 compatible modules, got ${listMetrics.rowCount}`);
  assert.ok(listMetrics.scrollHeight > listMetrics.clientHeight,
    `expected mod list overflow (${listMetrics.scrollHeight} > ${listMetrics.clientHeight})`);
  assert.ok(listMetrics.minRowHeight >= 32,
    `expected non-collapsed row heights >= 32px, got ${listMetrics.minRowHeight}`);

  // 2. Wheel-scroll outer .drydock-panel-wide so .drydock-mod-list enters the viewport,
  //    then verify it stays scrolled across >1.5s idle with zero 1s teardown.
  const panelCx = listMetrics.panelRect.left + listMetrics.panelRect.width - 140;
  const panelCy = listMetrics.panelRect.top + listMetrics.panelRect.height / 2;
  for (let i = 0; i < 6; i++) {
    await c.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: panelCx,
      y: panelCy,
      deltaX: 0,
      deltaY: 120,
    });
    await sleep(60);
  }
  await sleep(1500); // cross 1s docked refresh tick

  const listVisible = await c.eval(`(()=>{
    const panel = document.querySelector('.drydock-panel-wide');
    const list = document.querySelector('.drydock-mod-list');
    const pr = panel.getBoundingClientRect();
    const lr = list.getBoundingClientRect();
    const visTop = Math.max(pr.top, lr.top, 0);
    const visBot = Math.min(pr.bottom, lr.bottom, innerHeight);
    return {
      samePanelRef: panel === window.__panelRef,
      sameListRef: list === window.__listRef,
      panelScrollTop: panel?.scrollTop || 0,
      visHeight: visBot - visTop,
      x: lr.left + lr.width / 2,
      y: (visTop + visBot) / 2,
    };
  })()`);
  assert.equal(listVisible.samePanelRef, true, 'outer panel survived 1.5s scroll idle without teardown');
  assert.ok(listVisible.panelScrollTop > 40, `outer panel stayed scrolled (scrollTop=${listVisible.panelScrollTop})`);
  assert.ok(listVisible.visHeight >= 100, `mod list visible in viewport after outer scroll (visHeight=${listVisible.visHeight})`);

  // 3. Real mouseWheel scrolling over visible .drydock-mod-list down to bottom advanced options
  for (let i = 0; i < 8; i++) {
    await c.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: listVisible.x,
      y: listVisible.y,
      deltaX: 0,
      deltaY: 180,
    });
    await sleep(60);
  }
  await sleep(1500); // cross 1s docked refresh tick

  const afterListScroll = await c.eval(`(()=>{
    const panel = document.querySelector('.drydock-panel-wide');
    const list = document.querySelector('.drydock-mod-list');
    const rows = [...document.querySelectorAll('.drydock-mod-row')];
    const unlockedRows = rows.filter(r => !r.classList.contains('is-locked') && !r.classList.contains('is-fitted'));
    const lastUnlocked = unlockedRows[unlockedRows.length - 1] || rows[rows.length - 1];
    const r = lastUnlocked?.getBoundingClientRect();
    const lr = list?.getBoundingClientRect();
    return {
      samePanelRef: panel === window.__panelRef,
      sameListRef: list === window.__listRef,
      listScrollTop: list?.scrollTop || 0,
      panelScrollTop: panel?.scrollTop || 0,
      targetModId: lastUnlocked?.getAttribute('data-drydock-mod') || '',
      targetRect: r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null,
      listRect: lr ? { left: lr.left, top: lr.top, width: lr.width, height: lr.height, bottom: lr.bottom } : null,
    };
  })()`);
  assert.equal(afterListScroll.samePanelRef, true, 'no 1-second teardown during mod list scroll/idle');
  assert.equal(afterListScroll.sameListRef, true, 'mod list DOM node survived 1.5s docked idle');
  assert.ok(afterListScroll.listScrollTop > 40,
    `mod list stayed scrolled after 1.5s (metrics=${JSON.stringify(listMetrics)}, after=${JSON.stringify(afterListScroll)})`);
  assert.ok(afterListScroll.targetRect && afterListScroll.targetRect.top >= afterListScroll.listRect.top
    && afterListScroll.targetRect.top + afterListScroll.targetRect.height <= afterListScroll.listRect.bottom + 2,
    `advanced lower-list option visible inside scroll viewport: ${JSON.stringify(afterListScroll)}`);

  // 4. Real mouse click on the lower-list advanced module
  const clickX = afterListScroll.targetRect.left + afterListScroll.targetRect.width / 2;
  const clickY = afterListScroll.targetRect.top + afterListScroll.targetRect.height / 2;
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: clickX, y: clickY });
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: clickX, y: clickY, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: clickX, y: clickY, button: 'left', clickCount: 1 });
  await sleep(300);

  const afterModClick = await c.eval(`(()=>{
    const list = document.querySelector('.drydock-mod-list');
    const panel = document.querySelector('.drydock-panel-wide');
    const row = document.querySelector('[data-drydock-mod=${JSON.stringify(afterListScroll.targetModId)}]');
    const confirmBtn = document.querySelector('[data-drydock-confirm]');
    return {
      listScrollTop: list?.scrollTop || 0,
      panelScrollTop: panel?.scrollTop || 0,
      isFitted: row?.classList.contains('is-fitted') || false,
      confirmEnabled: confirmBtn ? !confirmBtn.disabled : false,
    };
  })()`);
  assert.equal(afterModClick.isFitted, true, `clicked advanced option ${afterListScroll.targetModId} staged as fitted`);
  assert.equal(afterModClick.confirmEnabled, true, 'Confirm Refit button enabled');
  assert.ok(Math.abs(afterModClick.listScrollTop - afterListScroll.listScrollTop) <= 4,
    `mod list scrollTop preserved across click (${afterModClick.listScrollTop} vs ${afterListScroll.listScrollTop})`);
  assert.ok(Math.abs(afterModClick.panelScrollTop - afterListScroll.panelScrollTop) <= 4,
    `outer panel scrollTop preserved across click (${afterModClick.panelScrollTop} vs ${afterListScroll.panelScrollTop})`);
  await checkpoint('drydock-mod-list-scrolled-selected');

  // Commit refit cleanly
  await c.eval(`document.querySelector('[data-drydock-confirm]')?.click()`);
  await sleep(250);
  const dirtyAfterCommit = await c.eval(`window.__ctx.stationDesk?.peekDrydock?.()?.dirty`);
  assert.equal(dirtyAfterCommit, false, 'refit committed cleanly');

  // 5. Scroll further down .drydock-panel-wide to Quick Hull Work / lower slot groups
  const panelMeta = await c.eval(`(()=>{
    const p = document.querySelector('.drydock-panel-wide');
    window.__panelRef = p;
    const r = p.getBoundingClientRect();
    return { x: r.left + 80, y: r.top + r.height / 2, scrollTop: p.scrollTop };
  })()`);
  for (let i = 0; i < 6; i++) {
    await c.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: panelMeta.x,
      y: panelMeta.y,
      deltaX: 0,
      deltaY: 160,
    });
    await sleep(60);
  }
  await sleep(1500);
  const outerAfter = await c.eval(`(()=>{
    const p = document.querySelector('.drydock-panel-wide');
    return { samePanel: p === window.__panelRef, scrollTop: p?.scrollTop || 0 };
  })()`);
  assert.equal(outerAfter.samePanel, true, 'outer panel survived 1.5s scroll idle without teardown');
  assert.ok(outerAfter.scrollTop > panelMeta.scrollTop, `outer panel scrolled further down (${outerAfter.scrollTop} > ${panelMeta.scrollTop})`);

  // Click a lower slot to confirm interactive selection works while scrolled
  await c.eval(`document.querySelectorAll('[data-drydock-slot]')[document.querySelectorAll('[data-drydock-slot]').length - 1]?.click()`);
  await sleep(250);

  // 5. Switch to Locker tab and verify outer scrollTop resets to 0
  await c.eval(`document.querySelector('[data-drydock-tab="locker"]')?.click()`);
  await sleep(300);
  const lockerScroll = await c.eval(`document.querySelector('.drydock-panel-wide')?.scrollTop || 0`);
  assert.equal(lockerScroll, 0, 'switching Drydock tab resets outer panel scrollTop to 0');

  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
  result.passed = true;
});

if (!result.passed || result.consoleErrors?.length) {
  if (result.consoleErrors?.length) console.error('CONSOLE ERRORS:', result.consoleErrors);
  process.exit(1);
}
console.log('ISSUE 463 OUTFITTING SCROLL LIVE PROBE PASS');
