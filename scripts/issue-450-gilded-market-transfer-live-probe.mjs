/**
 * Issue #450 Live Browser Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM:
 * 1. Docking at `gc_auction` (The Grand Auction) with `restrictedComponents`:
 *    - `1 — Market` renders `.market-open-trade` / `Open trade` (never red
 *      `.market-illegal` or `RESTRICTED`), Gilded Chain auction-floor copy
 *      (never `Combine` / `patent`), `observe().market.rows` `localLegal: true`,
 *      and open-floor sell succeeds at `fear = 0`.
 *    - `3 — Bar` renders Gilded Chain bartender hint (never `Combine` / `patent`).
 *    - `7 — People` with an empty hold surfaces the quiet passive transfer-desk
 *      note with zero Offer/Confirm buttons.
 * 2. Docking at `gc_auction` with a Phase 3 Reinforced Brig (`int_brig_s1`,
 *    +4 cells, `cargoCapacity = 10`) carrying 13 `playerKill` captives
 *    (exceeding base `cargoCapacity`, within `cargoCapacity + brigCapacity`):
 *    - Dock Home puts `Transfer desk · 13 aboard` `data-badge` pill on
 *      `7 — People`, points cleanly to `People (7)` (never `"Gilded fence"`),
 *      and shows zero Offer/Confirm buttons on Dock Home.
 *    - `1 — Market` shows `.market-gilded-transfer-note` pointing to
 *      `People (7)` without ever containing `'survivor'` / `'Survivor'`.
 *    - `7 — People` completes two-step `Offer to the Chain` -> `Confirm transfer`
 *      for all 13 brig captives (+3,120 UU, +26 Gilded rep).
 * 3. `redmarch` (Red Ledger) & `blackstation` (band-3 Independent) show
 *    faction-accurate open-trade Market/Bar copy and `localLegal: true`, while
 *    `freehold` preserves `.market-illegal`, `RESTRICTED`, `localLegal: false`,
 *    `#317` closed-locker refusal, and updated non-`"Gilded fence"` rescue copy.
 * 4. Zero console errors, zero page errors, zero network failures.
 *
 * Run: npm run test:gilded-market-transfer-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-450-gilded-market-transfer-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const FORBIDDEN_UI_RE = /\b(slave|slaves|meat|stock|bargain|special|debug)\b|:\)/i;

await runLive('issue-450-gilded-market-transfer', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies gc_auction Market/Bar open-trade legality & copy, empty-hold passive transfer-desk note, Phase 3 Reinforced Brig 13-captive overflow transfer at gc_auction (Dock Home badge, Market pointer, two-step People confirm), Red Ledger & band-3 Independent open-trade copy, and Freehold restricted-locker & rescue-copy parity.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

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
    await wait((s) => s.flags.docked && s.world.currentSystem === system, 15, 'dock ' + system);
    await sleep(200);
  };

  // ---- 1. The Grand Auction (gc_auction): restrictedComponents Market & Bar + empty People ----
  await berth('gc_auction');
  await c.eval(`(()=>{const x=window.__ctx;
    x.world.fear=0;x.world.reputation.freehold=0;x.world.credits=2000;x.cargoCapacity=68;
    x.cargo.splice(0,x.cargo.length,{commodity:'restrictedComponents',units:4});})()`);

  await act('openService', { id: 'market' });
  await sleep(250);
  const gcMarket = await c.eval(`(()=>{
    const cells=[...document.querySelectorAll('.market-cell[data-commodity="restrictedComponents"]')];
    const statusCell=cells.find(el=>el.classList.contains('market-open-trade')||el.classList.contains('market-illegal'));
    const illegalCount=document.querySelectorAll('.market-illegal').length;
    const openNote=document.querySelector('.market-open-trade-note')?.textContent||'';
    const panelText=document.querySelector('.station-panel')?.textContent||'';
    return {
      hasOpenClass: !!statusCell?.classList.contains('market-open-trade'),
      hasIllegalClass: !!statusCell?.classList.contains('market-illegal'),
      illegalCount,
      statusText: statusCell?.textContent||'',
      openNote,
      panelHasCombine: /Combine/i.test(openNote),
      panelHasPatent: /patent/i.test(openNote),
      panelText,
    };
  })()`);
  assert.equal(gcMarket.hasOpenClass, true, 'gc_auction restrictedComponents styled .market-open-trade');
  assert.equal(gcMarket.hasIllegalClass, false, 'gc_auction restrictedComponents not .market-illegal');
  assert.equal(gcMarket.illegalCount, 0, 'zero .market-illegal cells at gc_auction');
  assert.match(gcMarket.statusText, /Open trade/, 'gc_auction status reads Open trade');
  assert.equal(/RESTRICTED/.test(gcMarket.statusText), false, 'gc_auction status never reads RESTRICTED');
  assert.match(gcMarket.openNote, /auction floor/i, 'gc_auction market note uses Gilded Chain copy');
  assert.equal(gcMarket.panelHasCombine, false, 'gc_auction market note never mentions Combine');
  assert.equal(gcMarket.panelHasPatent, false, 'gc_auction market note never mentions patent');
  assert.equal(FORBIDDEN_UI_RE.test(gcMarket.openNote), false, 'gc_auction market note obeys §2');

  const gcObs = await observe();
  const gcRcRow = gcObs.market?.rows?.find((r) => r.commodity === 'restrictedComponents');
  assert.equal(gcRcRow?.legal, false, 'observe().market.rows.legal remains false');
  assert.equal(gcRcRow?.localLegal, true, 'observe().market.rows.localLegal is true at gc_auction');
  assert.equal(gcRcRow?.tradeAllowed, true, 'observe().market.rows.tradeAllowed is true at gc_auction');
  await checkpoint('450-live-gc-auction-market');

  const gcSell = await act('trade', { commodity: 'restrictedComponents', qty: 4, side: 'sell' });
  assert.equal(gcSell.ok, true, 'open-floor restrictedComponents sale succeeds at gc_auction');

  await act('openService', { id: 'bar' });
  await sleep(250);
  const gcBarHint = await c.eval(`document.querySelector('.bar-hint')?.textContent||''`);
  assert.match(gcBarHint, /the Chain/i, 'gc_auction bar hint uses Gilded Chain copy');
  assert.equal(/Combine|patent/i.test(gcBarHint), false, 'gc_auction bar hint never mentions Combine/patent');
  assert.equal(FORBIDDEN_UI_RE.test(gcBarHint), false, 'gc_auction bar hint obeys §2');
  await checkpoint('450-live-gc-auction-bar');

  await act('openService', { id: 'people' });
  await sleep(250);
  const gcEmptyPeople = await c.eval(`(()=>{
    const notes=[...document.querySelectorAll('.people-note')].map(el=>el.textContent||'');
    const btns=[...document.querySelectorAll('.station-panel button')].map(el=>el.textContent||'');
    return { notes, btns };
  })()`);
  assert.ok(
    gcEmptyPeople.notes.some((t) => /The Chain keeps a transfer desk here/.test(t) && /None aboard/.test(t)),
    `empty hold at gc_auction shows passive transfer-desk note: ${JSON.stringify(gcEmptyPeople.notes)}`
  );
  assert.equal(gcEmptyPeople.btns.includes('Offer to the Chain'), false, 'no Offer button on empty hold');
  assert.equal(gcEmptyPeople.btns.includes('Confirm transfer'), false, 'no Confirm button on empty hold');
  await checkpoint('450-live-gc-auction-people-empty');

  // ---- 2. Reinforced Brig 13-captive overflow transfer at gc_auction ----
  await c.eval(`(()=>{const x=window.__ctx;
    const row=x.world.hangar.hulls.find(h=>h.id===x.world.hangar.mountedId);
    if(row&&row.fit) row.fit.int_s2={mod:'int_brig_s1'};
    x.cargoCapacity=10;
    x.world.credits=1000;
    x.world.reputation.gilded=0;
    x.cargo.splice(0,x.cargo.length,{commodity:'survivor',units:13,faction:'veridian',source:'playerKill'});
  })()`);
  await berth('gc_auction');
  await c.eval(`window.__ctx.cargoCapacity=10;`);
  // Trigger redraw of Dock Home after ensuring cargoCapacity=10
  await act('openService', { id: 'bar' });
  await sleep(150);
  await c.eval(`[...document.querySelectorAll('.station-panel button')].find(b=>/Back/.test(b.textContent||''))?.click()`);
  await sleep(250);

  const gcHomeBrig = await c.eval(`(()=>{
    const btns=[...document.querySelectorAll('.station-panel button')];
    const peopleBtn=btns.find(b=>b.textContent==='7 — People');
    const notes=[...document.querySelectorAll('.people-note')].map(el=>el.textContent||'');
    return {
      peopleText: peopleBtn?.textContent||'',
      peopleBadge: peopleBtn?.getAttribute('data-badge')||'',
      peopleTone: peopleBtn?.getAttribute('data-badge-tone')||'',
      hasOffer: btns.some(b=>b.textContent==='Offer to the Chain'),
      hasConfirm: btns.some(b=>b.textContent==='Confirm transfer'),
      notes,
    };
  })()`);
  assert.equal(gcHomeBrig.peopleText, '7 — People', '7 — People textContent preserved');
  assert.equal(gcHomeBrig.peopleBadge, 'Transfer desk · 13 aboard', 'Dock Home badge reflects 13 brig captives');
  assert.equal(gcHomeBrig.peopleTone, 'warn', 'Dock Home badge tone warn');
  assert.equal(gcHomeBrig.hasOffer, false, 'no Offer button on Dock Home');
  assert.equal(gcHomeBrig.hasConfirm, false, 'no Confirm button on Dock Home');
  assert.ok(
    gcHomeBrig.notes.some((t) => t.includes("the Chain's transfer desk is under People (7).")),
    `Dock Home directs to People (7): ${JSON.stringify(gcHomeBrig.notes)}`
  );
  assert.equal(gcHomeBrig.notes.some((t) => /Gilded fence/i.test(t)), false, 'Dock Home never says Gilded fence');
  await checkpoint('450-live-gc-auction-home-badge');

  await act('openService', { id: 'market' });
  await sleep(250);
  const gcMarketPointer = await c.eval(`(()=>{
    const pointer=document.querySelector('.market-gilded-transfer-note')?.textContent||'';
    const allTexts=[...document.querySelectorAll('.station-panel *')].map(el=>el.textContent||'');
    return {
      pointer,
      hasSurvivorWord: allTexts.some(t=>t.includes('survivor')||t.includes('Survivor')),
    };
  })()`);
  assert.match(gcMarketPointer.pointer, /People aboard \(13\).*People \(7\).*transfer desk/);
  assert.equal(gcMarketPointer.hasSurvivorWord, false, 'Wave 66 marketNoSurvivor preserved in live DOM');
  await checkpoint('450-live-gc-auction-market-pointer');

  await act('openService', { id: 'people' });
  await sleep(250);
  await c.eval(`[...document.querySelectorAll('.station-panel button')].find(b=>b.textContent==='Offer to the Chain')?.click()`);
  await sleep(200);
  const armedCheck = await c.eval(`({
    credits: window.__ctx.world.credits,
    hasConfirm: [...document.querySelectorAll('.station-panel button')].some(b=>b.textContent==='Confirm transfer'),
  })`);
  assert.equal(armedCheck.credits, 1000, 'Offer arms Confirm without premature credit');
  assert.equal(armedCheck.hasConfirm, true, 'Confirm transfer button rendered');

  await c.eval(`[...document.querySelectorAll('.station-panel button')].find(b=>b.textContent==='Confirm transfer')?.click()`);
  await sleep(250);
  const afterTransfer = await c.eval(`({
    credits: window.__ctx.world.credits,
    gildedRep: window.__ctx.world.reputation.gilded,
    survivorsLeft: window.__ctx.cargo.filter(c=>c.commodity==='survivor').length,
    notice: document.querySelector('.station-notice')?.textContent||'',
  })`);
  assert.equal(afterTransfer.credits, 1000 + 13 * 240, '13 brig captives paid 3120 UU');
  assert.equal(afterTransfer.gildedRep, 26, '+26 Gilded standing');
  assert.equal(afterTransfer.survivorsLeft, 0, 'all 13 brig captives transferred');
  assert.match(afterTransfer.notice, /The Chain takes them\. 13 transferred\. 3120 UU\./);
  await checkpoint('450-live-gc-auction-people-transferred');

  // ---- 3. Red Ledger (redmarch), Independent (blackstation), and Freehold ----
  for (const [sysId, marketRe, barRe] of [
    ['redmarch', /Ledger/i, /Ledger/i],
    ['blackstation', /rim dock/i, /independent rim berth/i],
  ]) {
    await berth(sysId);
    await act('openService', { id: 'market' });
    await sleep(200);
    const m = await c.eval(`({
      illegal: document.querySelectorAll('.market-illegal').length,
      openNote: document.querySelector('.market-open-trade-note')?.textContent||'',
    })`);
    assert.equal(m.illegal, 0, `${sysId}: zero .market-illegal`);
    assert.match(m.openNote, marketRe, `${sysId}: faction market note`);
    assert.equal(/Combine|patent/i.test(m.openNote), false, `${sysId}: no Combine copy in Market`);
    const obs = await observe();
    const row = obs.market?.rows?.find((r) => r.commodity === 'restrictedComponents');
    assert.equal(row?.localLegal, true, `${sysId}: localLegal true`);

    await act('openService', { id: 'bar' });
    await sleep(200);
    const barHint = await c.eval(`document.querySelector('.bar-hint')?.textContent||''`);
    assert.match(barHint, barRe, `${sysId}: faction bar hint`);
    assert.equal(/Combine|patent/i.test(barHint), false, `${sysId}: no Combine copy in Bar`);
  }

  await berth('freehold');
  await c.eval(`(()=>{const x=window.__ctx;
    x.world.fear=0;x.world.reputation.freehold=0;
    x.cargo.splice(0,x.cargo.length,
      {commodity:'restrictedComponents',units:4},
      {commodity:'survivor',units:1,faction:'redledger',source:'other'});})()`);
  await act('openService', { id: 'market' });
  await sleep(200);
  const fhMarket = await c.eval(`({
    illegal: document.querySelectorAll('.market-illegal').length,
    refusal: document.querySelectorAll('.market-refusal').length,
  })`);
  assert.equal(fhMarket.illegal, 1, 'freehold preserves .market-illegal');
  assert.equal(fhMarket.refusal, 1, 'freehold preserves #317 trade refused');
  const fhObs = await observe();
  const fhRc = fhObs.market?.rows?.find((r) => r.commodity === 'restrictedComponents');
  assert.equal(fhRc?.localLegal, false, 'freehold localLegal false');
  assert.equal(fhRc?.tradeAllowed, false, 'freehold tradeAllowed false at fear 0');

  await act('openService', { id: 'people' });
  await sleep(200);
  const fhNotes = await c.eval(`[...document.querySelectorAll('.people-note')].map(el=>el.textContent||'')`);
  assert.ok(
    fhNotes.some((t) => t.includes("a Gilded Chain dock's People (7) transfer desk will take them.")),
    `freehold rescue note points accurately to Gilded Chain People (7) transfer desk: ${JSON.stringify(fhNotes)}`
  );
  assert.equal(fhNotes.some((t) => /Gilded fence/i.test(t)), false, 'freehold never says Gilded fence');
  await checkpoint('450-live-freehold-parity');

  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
  result.passed = true;
});
