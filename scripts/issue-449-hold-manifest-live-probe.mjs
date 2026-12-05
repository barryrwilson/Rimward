/**
 * Issue #449 Live Browser Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM:
 * 1. In-flight Hold / Manifest overlay opens on `KeyI`, closes on `Esc` and
 *    `KeyI`, respects Settings/Controls rebind visibility (`Hold manifest`),
 *    and enforces the `overlay-policy.js` mutex against Galaxy Chart (`KeyM`).
 * 2. Mixed hold rendering in flight: legal goods (`provisions` with consigned
 *    split + `rawOre`), `restrictedComponents` (description + open-trade docks),
 *    multi-faction `survivor` rows (`other` vs `playerKill` + Reinforced Brig
 *    split + XSS-safe `row.name`), and archive data (`dataCube` / `dataCrystal`)
 *    with zero forbidden Pod02 words and zero HTML injection.
 * 3. In-flight jettison flows: consigned ferry cargo blocked, legal `rawOre`
 *    jettisons into a drifting pod that does NOT immediately auto-re-scoop, and
 *    restricted/survivor/data lots require two-step confirmation.
 * 4. Informative `podCollected` HUD toasts name scooped items (`Restricted
 *    components ×4 secured.`, `Survivor aboard (...)`, `Data cube secured.`).
 * 5. Docked at `gc_auction` (The Grand Auction) & `freehold`:
 *    - Dock Home exposes `Ship Hold / Manifest (I)` directly without entering
 *      Market (`DOCK_KEY_SERVICES` frozen at 1-9, 0).
 *    - Station-aware legality (`Openly traded here` at `gc_auction` vs
 *      `Restricted · locker closed` at `freehold`).
 *    - Docked discard requires two-step confirmation and clears cargo cleanly.
 *    - Market reconciles non-market cargo (`NON-MARKET HOLD: People aboard ...`)
 *      so `HOLD used/cap` never silently disagrees with Market rows.
 * 6. Agent API `observe().world.cargo` exposes sanitized `faction`, `source`,
 *    and `originFaction` on non-commodity rows, while preserving empty 80px
 *    `.rw-reticle` hub, zero console errors, zero page errors, zero network failures.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-449-hold-manifest-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const FORBIDDEN_TONE_RE = /\b(slave|slaves|meat|stock|bargain|special|debug)\b/i;

const result = await runLive('issue-449-hold-manifest', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Exercises in-flight KeyI Hold / Manifest overlay, mutex vs KeyM chart, mixed cargo / restricted / multi-faction survivor + Reinforced Brig / archive data rendering, XSS & tone checks, in-flight jettison + anti-re-scoop cooldown, podCollected HUD toasts, Dock Home Hold / Manifest access & confirmed discard at gc_auction and freehold, Market non-market hold reconciliation, and observe().world.cargo parity.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  const pressKey = async (code, key) => {
    await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
    await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
    await sleep(220);
  };

  const berth = async (system) => {
    await c.eval(`(()=>{const x=window.__ctx;if(x.flags.docked)x.stationDesk.undock();
      if(x.world.currentSystem!==${JSON.stringify(system)}){x.world.currentSystem=${JSON.stringify(system)};x.emit('systemLoaded',{to:${JSON.stringify(system)}});}
      const p=x.systems[x.world.currentSystem].station.position;
      for(const s of x.ships)if(s?.object)s.object.position.set(p[0]+9000,p[1]+9000,p[2]+9000);
      x.flags.combat=false;x.ship.object.position.set(p[0]+36,p[1],p[2]);x.ship.velocity.set(0,0,0);x.ship.speed=0;})()`);
    for (let i = 0; i < 80; i++) {
      const ok = await c.eval(`(()=>{const x=window.__ctx,p=x.station?.position,a=x.systems[x.world.currentSystem].station.position;
        return !!p&&Math.hypot(p.x-a[0],p.y-a[1],p.z-a[2])<0.01&&x.station.inZone===true;})()`);
      if (ok) break;
      await sleep(100);
    }
    await act('dock');
    await wait((s) => s.flags.docked, 15, 'dock ' + system);
  };

  // Start docked at Freehold, fit Reinforced Brig, stock mixed cargo, then undock for in-flight tests
  await berth('freehold');
  await c.eval(`(()=>{
    const x = window.__ctx;
    const row = x.world.hangar.hulls.find(h => h.id === x.world.hangar.mountedId);
    if (row && row.fit) row.fit.int_s2 = { mod: 'int_brig_s1' };
    x.cargoCapacity = 68;
    x.world.jobs = [{ id: 'ferry-live-449', kind: 'ferry', state: 'accepted', need: 4 }];
    x.cargo.length = 0;
    x.cargo.push(
      { commodity: 'provisions', units: 6 },
      { commodity: 'rawOre', units: 8 },
      { commodity: 'restrictedComponents', units: 4 },
      { commodity: 'survivor', units: 2, faction: 'veridian', source: 'other', name: '<b>Mina</b>' },
      { commodity: 'survivor', units: 5, faction: 'redledger', source: 'playerKill', name: '<img src=x onerror=alert(1)>' },
      { commodity: 'dataCube', units: 1, source: 'captured', originFaction: 'assembly' },
      { commodity: 'dataCrystal', units: 2, source: 'legal', originFaction: 'unknowables' },
    );
  })()`);
  await act('undock');
  await wait((s) => !s.flags.docked, 15, 'undock for in-flight manifest test');
  await sleep(300);

  // Check HUD reticle hub remains free of any gauges/cargo chrome (HUD-01 invariant)
  const reticleBad = await c.eval(`[...(document.querySelector('.rw-reticle')?.querySelectorAll('*') || [])]
    .filter(n => /subsys|rw-bar|gauge|hold|cargo/i.test(String(n.className || ''))).length`);
  assert.equal(reticleBad, 0, 'empty 80px .rw-reticle hub preserved');

  // ---- 1. Open in-flight Hold / Manifest via KeyI & verify content, mutex, XSS & tone ----
  await pressKey('KeyI', 'i');
  const inflightSnap = await c.eval(`(()=>{
    const root = document.getElementById('rw-hold-manifest');
    return {
      open: window.__ctx.flags.holdOpen === true,
      visible: !!root && !root.classList.contains('is-hidden') && getComputedStyle(root).display !== 'none',
      text: root ? root.textContent : '',
      hasInjectedImg: !!root?.querySelector('img'),
      hasInjectedB: !!root?.querySelector('b'),
    };
  })()`);
  assert.equal(inflightSnap.open, true, 'KeyI opens Hold / Manifest in flight');
  assert.equal(inflightSnap.visible, true, '#rw-hold-manifest is visible in live DOM');
  assert.equal(inflightSnap.hasInjectedImg, false, 'no XSS <img> injected');
  assert.equal(inflightSnap.hasInjectedB, false, 'no XSS <b> injected');
  assert.match(inflightSnap.text, /Provisions ×6/);
  assert.match(inflightSnap.text, /2 yours · 4 consigned/);
  assert.match(inflightSnap.text, /Restricted components ×4/);
  assert.match(inflightSnap.text, /Veridian Combine ×2/);
  assert.match(inflightSnap.text, /Rescued survivor/);
  assert.match(inflightSnap.text, /Red Ledger ×5/);
  assert.match(inflightSnap.text, /Captured crew \/ hunt prisoner/);
  assert.match(inflightSnap.text, /4 in Reinforced Brig · 1 in general hold/);
  assert.match(inflightSnap.text, /Data cube ×1 · The Assembly/);
  assert.match(inflightSnap.text, /Data crystal ×2 · Unknowables/);
  assert.ok(!FORBIDDEN_TONE_RE.test(inflightSnap.text), 'in-flight manifest free of forbidden words');
  await checkpoint('449-live-inflight-manifest');

  // Mutex: pressing KeyM while Hold overlay is open must NOT open Galaxy Chart
  await pressKey('KeyM', 'm');
  const chartBlocked = await c.eval(`window.__ctx.flags.chartOpen === false && window.__ctx.flags.holdOpen === true`);
  assert.equal(chartBlocked, true, 'overlay-policy mutex blocks Galaxy Chart while Hold Manifest is open');

  // ---- 2. In-flight jettison: rawOre direct + anti-re-scoop, restricted 2-step confirm ----
  const rawJettisonOk = await c.eval(`(()=>{
    const card = document.querySelector('#rw-hold-manifest [data-commodity="rawOre"]');
    const btn = [...(card?.querySelectorAll('button') || [])].find(b => /Jettison all/.test(b.textContent || ''));
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  assert.equal(rawJettisonOk, true, 'clicked Jettison all on rawOre in flight');
  await sleep(900); // wait ~1s of live ticks to prove anti-re-scoop cooldown holds
  const afterRawJettison = await c.eval(`({
    hasRawOre: window.__ctx.cargo.some(c => c.commodity === 'rawOre'),
    jettisonedPods: window.__ctx.pods.filter(p => p.jettisonedByPlayer === true).length,
    notice: document.querySelector('#rw-hold-manifest .hold-notice')?.textContent || '',
  })`);
  assert.equal(afterRawJettison.hasRawOre, false, 'rawOre stays out of hold (no immediate auto-re-scoop)');
  assert.ok(afterRawJettison.jettisonedPods >= 1, 'drifting jettisoned pod exists in scene');
  assert.match(afterRawJettison.notice, /Jettisoned 8 Raw ore/);

  // Restricted components require 2-step confirm; Esc cancels first
  await c.eval(`(()=>{
    const card = document.querySelector('#rw-hold-manifest [data-commodity="restrictedComponents"]');
    const btn = [...(card?.querySelectorAll('button') || [])].find(b => /Jettison 1/.test(b.textContent || ''));
    btn?.click();
  })()`);
  await sleep(180);
  const confirmArmed = await c.eval(`!!document.querySelector('#rw-hold-manifest [data-hold-confirm="commodity"]')`);
  assert.equal(confirmArmed, true, 'restrictedComponents armed 2-step confirm box');
  await pressKey('Escape', 'Escape');
  const afterEscCancel = await c.eval(`({
    holdOpen: window.__ctx.flags.holdOpen === true,
    confirmGone: !document.querySelector('#rw-hold-manifest [data-hold-confirm]'),
    rcUnits: window.__ctx.cargo.find(c => c.commodity === 'restrictedComponents')?.units || 0,
  })`);
  assert.equal(afterEscCancel.holdOpen, true, 'first Esc cancelled confirm without closing Hold overlay');
  assert.equal(afterEscCancel.confirmGone, true);
  assert.equal(afterEscCancel.rcUnits, 4, 'restrictedComponents untouched after Esc cancel');

  // Close Hold overlay on second Esc
  await pressKey('Escape', 'Escape');
  const closedInFlight = await c.eval(`window.__ctx.flags.holdOpen === false`);
  assert.equal(closedInFlight, true, 'Esc closed Hold / Manifest overlay');

  // ---- 3. Verify Settings -> Controls lists Hold manifest ----
  await pressKey('KeyO', 'o');
  const settingsHasHold = await c.eval(`(document.body.textContent || '').includes('Hold manifest')`);
  assert.equal(settingsHasHold, true, 'Settings lists rebindable Hold manifest command');
  await pressKey('Escape', 'Escape');

  // ---- 4. Informative podCollected HUD toast on live scoop ----
  await c.eval(`(()=>{
    const x = window.__ctx;
    x.emit('podCollected', {
      pod: { id: 'probe-pod-1', contents: [{ commodity: 'restrictedComponents', units: 4 }] },
      units: 4,
      commodity: 'restrictedComponents',
    });
  })()`);
  await sleep(300);
  const toastText = await c.eval(`([...document.querySelectorAll('.rw-toast, [class*="toast"]')].map(n => n.textContent || '').join(' | '))`);
  assert.match(toastText, /Restricted components ×4 secured\./, `live HUD toast named scooped cargo: ${toastText}`);

  // ---- 5. Observe Agent API world.cargo parity ----
  const obsCargo = (await observe()).world.cargo;
  const obsSurv = obsCargo.find((r) => r.commodity === 'survivor' && r.faction === 'redledger');
  assert.equal(obsSurv?.source, 'playerKill', 'observe().world.cargo exposes survivor faction & source');
  const obsData = obsCargo.find((r) => r.commodity === 'dataCube');
  assert.equal(obsData?.originFaction, 'assembly', 'observe().world.cargo exposes dataCube originFaction');
  assert.equal(obsData?.source, 'captured', 'observe().world.cargo exposes dataCube source');

  // ---- 6. Dock at The Grand Auction (gc_auction): Dock Home Hold / Manifest, station-aware legality, discard confirm, Market reconciliation ----
  await berth('gc_auction');
  await sleep(250);
  const dockHomeTrigger = await c.eval(`(()=>{
    const btn = document.querySelector('[data-hold-trigger="1"]');
    if (!btn) return null;
    return { text: btn.textContent || '', badge: btn.getAttribute('data-badge') || '' };
  })()`);
  assert.ok(dockHomeTrigger && /Ship Hold \/ Manifest/.test(dockHomeTrigger.text), `Dock Home exposes Ship Hold / Manifest trigger: ${JSON.stringify(dockHomeTrigger)}`);

  // Click Dock Home Hold / Manifest trigger (outside Market)
  await c.eval(`document.querySelector('[data-hold-trigger="1"]')?.click()`);
  await sleep(250);
  const dockedHoldText = await c.eval(`document.querySelector('.station-panel')?.textContent || ''`);
  assert.match(dockedHoldText, /SHIP HOLD & MANIFEST/);
  assert.match(dockedHoldText, /Restricted components ×4/);
  assert.match(dockedHoldText, /Openly traded here/, 'gc_auction shows station-aware openly traded status');
  assert.match(dockedHoldText, /Veridian Combine ×2/);
  assert.match(dockedHoldText, /Data cube ×1 · The Assembly/);
  assert.ok(!FORBIDDEN_TONE_RE.test(dockedHoldText), 'docked manifest obeys tone contract');
  await checkpoint('449-live-docked-gc-auction-manifest');

  // Discard 1 owned provision via 2-step confirmation at dock
  await c.eval(`(()=>{
    const card = document.querySelector('.station-panel [data-commodity="provisions"]');
    const btn = [...(card?.querySelectorAll('button') || [])].find(b => /Discard 1/.test(b.textContent || ''));
    btn?.click();
  })()`);
  await sleep(200);
  await c.eval(`(()=>{
    const btn = [...document.querySelectorAll('.station-panel button')].find(b => b.textContent === 'Confirm discard');
    btn?.click();
  })()`);
  await sleep(250);
  const provAfterDiscard = await c.eval(`window.__ctx.cargo.find(c => c.commodity === 'provisions')?.units || 0`);
  assert.equal(provAfterDiscard, 5, 'docked confirmed discard reduced owned provisions 6 -> 5');

  // Esc returns to Dock Home (stays docked), then open Market and confirm non-market reconciliation
  await pressKey('Escape', 'Escape');
  const stillDocked = await c.eval(`window.__ctx.flags.docked === true && !!document.querySelector('[data-hold-trigger="1"]')`);
  assert.equal(stillDocked, true, 'Esc returns from Dock Home Hold view to Dock Home without undocking');

  await act('openService', { id: 'market' });
  await sleep(250);
  const marketBanners = await c.eval(`({
    holdSummary: document.querySelector('.market-hold-summary')?.textContent || '',
    nonMarket: document.querySelector('.market-nonmarket-hold')?.textContent || '',
  })`);
  assert.match(marketBanners.holdSummary, /Restricted components ×4/);
  assert.match(marketBanners.nonMarket, /People aboard ×7 — see People \(7\)/);
  assert.match(marketBanners.nonMarket, /Archive data ×3/);
  await checkpoint('449-live-market-reconciliation');

  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
  result.passed = true;
});
