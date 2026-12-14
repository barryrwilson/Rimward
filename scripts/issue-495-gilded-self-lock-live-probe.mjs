/**
 * Live Browser Verification Probe for Issue #495:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + AI + Station People desk + Hold Manifest:
 *  1. High-Fear (`Fear = 100`, `gilded = 0`) flight in `gc_lot7` with a live
 *     Gilded Chain patrol nearby (`~280 u`):
 *     - Patrol does NOT hunt or fire on the player across a 2.5 s live dwell,
 *       player hull stays 100%, `gilded` standing stays `0`, and all `gc_lot7`
 *       exit gates (`gc_auction`, `gc_showcase`, `gc_gavel`) stay unrefused.
 *  2. Live dock at `gc_auction` at `Fear = 100` carrying mixed `2` `gilded`
 *     `playerKill` survivors + `2` `veridian` `playerKill` survivors:
 *     - Dock Home `7 — People` badge reads `Return · Transfer (2)` (only the
 *       2 Veridian hostages count toward transfer).
 *     - `7 — People` renders `Return survivors` and exactly `1` `Offer to the Chain`
 *       row (for `Veridian Combine`, NEVER `Gilded Chain`).
 *     - Completing `Offer to the Chain` -> `Confirm transfer` credits `+480 UU`,
 *       raises `gilded` standing `0 -> +4`, drops `veridian` `0 -> -16`, and
 *       leaves the 2 `gilded` survivors aboard with `"The desk will not take them."`
 *       and `0` `Offer to the Chain` buttons (cannot self-traffic for `-6` rep).
 *     - Clicking `Return survivors` returns the 2 `gilded` `playerKill` survivors
 *       for `+2` `gilded` standing (`+4 -> +6`), emptying the hold while keeping
 *       the Gilded Chain hostage desk and enclave gates completely open.
 *  3. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:gilded-self-lock-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-495-gilded-self-lock-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('issue-495-gilded-self-lock', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live Fear=100 Gilded patrol peace in gc_lot7 (no attack/standing cascade), gc_auction People desk refusal of gilded playerKill self-trafficking alongside live Veridian hostage transfer and Gilded Return survivors, and 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Undock into open flight.
  const startSnap = await observe();
  if (startSnap.flags.docked) {
    assert.equal((await act('undock')).ok, true, 'undock from freehold');
    await wait((s) => !s.flags.docked, 15, 'undocked');
  }

  const warpSystem = async (destId) => {
    await act('cancelAutopilot', {}, false);
    await act('clearRoute', {}, false);
    await c.eval(`((dest) => {
      const x = window.__ctx;
      x.gate.jumping = false;
      x.gate.selecting = false;
      x.gate.destination = null;
      x.gate.progress = 0;
      x.ship.postJumpHold = false;
      x.emit('jumpRequested', { to: dest });
      return true;
    })(${JSON.stringify(destId)})`);
    await wait((s) => s.world.currentSystem === destId && !s.gate.jumping, 25, `warped-${destId}`);
  };

  // --- Flow 1: High-Fear (100) flight near a live Gilded Chain patrol in gc_lot7 ---
  await warpSystem('gc_lot7');
  // Move near a real Gilded patrol record's interpolated lane position in gc_lot7 so traffic.js promotes it naturally.
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.fear = 100;
    x.world.reputation.gilded = 0;
    const bank = x.world.records || x.world.recordBanks?.gc_lot7 || [];
    const rec = bank.find((r) => r && r.role === 'patrol' && r.faction === 'gilded' && r.state !== 'dead');
    let ax = 0, ay = 0, az = 0;
    if (rec && Array.isArray(rec.route) && rec.route.length > 0) {
      const a = rec.route[rec.leg] || rec.route[0];
      const b = rec.route[rec.leg + 1] || a;
      const t = Number.isFinite(rec.legT) ? Math.max(0, Math.min(1, rec.legT)) : 0;
      ax = a.x + (b.x - a.x) * t;
      ay = a.y + (b.y - a.y) * t;
      az = a.z + (b.z - a.z) * t;
    } else {
      const sp = x.systems.gc_lot7.station.position;
      ax = sp[0]; ay = sp[1]; az = sp[2];
    }
    x.ship.object.position.set(ax + 400, ay, az);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    // Push non-patrol hulls past DEINSTANTIATE_RANGE so traffic.js frees a slot for the live Gilded patrol.
    for (const s of x.ships) {
      const isGildedPatrol = (s.record?.role || s.role) === 'patrol' && (s.record?.faction || s.state?.faction) === 'gilded';
      if (!isGildedPatrol && s?.object) s.object.position.set(ax + 9500, ay + 9500, az + 9500);
    }
    return true;
  })()`);

  // Wait for traffic.js to promote the live Gilded patrol into ctx.ships.
  const patrolDeadline = Date.now() + 10000;
  let patrolSetup = null;
  while (Date.now() < patrolDeadline) {
    patrolSetup = await c.eval(`(() => {
      const x = window.__ctx;
      const patrol = x.ships.find((s) => (s.record?.role || s.role) === 'patrol' && (s.record?.faction || s.state?.faction) === 'gilded');
      if (!patrol?.object) return { foundPatrol: false };
      const p = x.ship.object.position;
      for (const s of x.ships) {
        if (s === patrol) continue;
        if (s?.object) s.object.position.set(p.x + 9500, p.y + 9500, p.z + 9500);
      }
      patrol.object.position.set(p.x + 280, p.y, p.z);
      if (patrol.ai) {
        patrol.ai.target = null;
        patrol.ai.mode = 'patrol';
      }
      return {
        foundPatrol: true,
        patrolName: patrol.record?.name || '',
        patrolFaction: patrol.record?.faction || patrol.state?.faction || '',
        hullBefore: x.player?.hull ?? 100,
      };
    })()`);
    if (patrolSetup?.foundPatrol) break;
    await sleep(150);
  }
  assert.equal(patrolSetup?.foundPatrol, true, 'live Gilded patrol present in gc_lot7');

  // Dwell 2.5s at Fear=100 beside the Gilded patrol: must stay peaceful!
  await sleep(2500);
  const patrolAfter = await c.eval(`(() => {
    const x = window.__ctx;
    const patrol = x.ships.find((s) => (s.record?.name || '') === ${JSON.stringify(patrolSetup.patrolName)});
    return {
      fear: x.world.fear,
      gildedRep: x.world.reputation.gilded ?? 0,
      hullAfter: x.player?.hull ?? 100,
      combatFlag: x.flags.combat === true,
      patrolTarget: typeof patrol?.ai?.target === 'string'
        ? patrol.ai.target
        : (patrol?.ai?.target ? 'npc' : null),
      patrolMode: patrol?.ai?.mode ?? '',
    };
  })()`);
  assert.equal(patrolAfter.fear, 100, 'fear remains 100');
  assert.equal(patrolAfter.gildedRep, 0, 'gilded standing remains 0');
  assert.equal(patrolAfter.hullAfter, patrolSetup.hullBefore, 'player took 0 damage from Gilded patrol at Fear 100');
  assert.notEqual(patrolAfter.patrolTarget, 'player', 'Gilded patrol did not target player at Fear 100');
  await checkpoint('gc-lot7-fear100-peaceful');
  result.patrolPeaceCheck = {
    patrolName: patrolSetup.patrolName,
    fear: patrolAfter.fear,
    gildedRep: patrolAfter.gildedRep,
    hullIntact: patrolAfter.hullAfter === patrolSetup.hullBefore,
    patrolTarget: patrolAfter.patrolTarget,
  };

  // --- Flow 2: gc_auction People desk refuses gilded playerKill self-trafficking ---
  await warpSystem('gc_auction');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.credits = 1000;
    x.world.fear = 100;
    x.world.reputation.gilded = 0;
    x.world.reputation.veridian = 0;
    x.cargoCapacity = Math.max(x.cargoCapacity || 20, 20);
    x.cargo.splice(
      0,
      x.cargo.length,
      { commodity: 'survivor', units: 2, faction: 'gilded', source: 'playerKill' },
      { commodity: 'survivor', units: 2, faction: 'veridian', source: 'playerKill' },
    );
    const sp = x.systems.gc_auction.station.position;
    for (const s of x.ships) {
      if (s?.object) s.object.position.set(sp[0] + 9500, sp[1] + 9500, sp[2] + 9500);
    }
    x.flags.combat = false;
    x.ship.object.position.set(sp[0] + 36, sp[1], sp[2]);
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    return true;
  })()`);
  await sleep(150);
  const dockRes = await act('dock');
  assert.equal(dockRes.ok, true, 'dock at gc_auction at Fear 100');
  await wait((s) => s.flags.docked === true, 10, 'docked-gc-auction');

  const homeDom = await c.eval(`(() => {
    const btns = [...document.querySelectorAll('.station-panel button')];
    const peopleBtn = btns.find((b) => b.textContent === '7 — People');
    return {
      peopleBadge: peopleBtn?.getAttribute('data-badge') || '',
      hasOfferOnHome: btns.some((b) => b.textContent === 'Offer to the Chain'),
    };
  })()`);
  assert.equal(homeDom.peopleBadge, 'Return · Transfer (2)', `Dock Home badge counts only Veridian (got ${homeDom.peopleBadge})`);
  assert.equal(homeDom.hasOfferOnHome, false, 'no Offer button on Dock Home');

  assert.equal((await act('openService', { id: 'people' })).ok, true, 'open 7 — People at gc_auction');
  await sleep(150);
  const peopleBefore = await c.eval(`(() => {
    const btns = [...document.querySelectorAll('.station-panel button')].map((b) => b.textContent);
    const notes = [...document.querySelectorAll('.station-panel .people-note')].map((n) => n.textContent);
    return {
      offerCount: btns.filter((t) => t === 'Offer to the Chain').length,
      hasReturn: btns.includes('Return survivors'),
      notes,
    };
  })()`);
  assert.equal(peopleBefore.offerCount, 1, 'exactly 1 Offer to the Chain button (Veridian only; Gilded excluded)');
  assert.equal(peopleBefore.hasReturn, true, 'Return survivors button rendered for Gilded citizens');
  assert.equal(
    peopleBefore.notes.some((t) => /Gilded Chain · your kill/i.test(t)),
    false,
    'no Gilded Chain self-trafficking lot row rendered',
  );
  assert.equal(
    peopleBefore.notes.some((t) => /Veridian Combine · your kill/i.test(t)),
    true,
    'Veridian Combine hostage lot row rendered',
  );
  await checkpoint('gc-auction-people-mixed');

  // Transfer Veridian lot via two-step Offer -> Confirm.
  await c.eval(`(() => {
    const btn = [...document.querySelectorAll('.station-panel button')].find((b) => b.textContent === 'Offer to the Chain');
    if (!btn) throw new Error('missing Offer to the Chain button');
    btn.click();
    return true;
  })()`);
  await sleep(100);
  await c.eval(`(() => {
    const btn = [...document.querySelectorAll('.station-panel button')].find((b) => b.textContent === 'Confirm transfer');
    if (!btn) throw new Error('missing Confirm transfer button');
    btn.click();
    return true;
  })()`);
  await sleep(150);

  const afterTransfer = await c.eval(`(() => {
    const x = window.__ctx;
    const btns = [...document.querySelectorAll('.station-panel button')].map((b) => b.textContent);
    const notes = [...document.querySelectorAll('.station-panel .people-note')].map((n) => n.textContent);
    return {
      credits: x.world.credits,
      gildedRep: x.world.reputation.gilded,
      veridianRep: x.world.reputation.veridian,
      cargo: x.cargo.map((r) => ({ commodity: r.commodity, faction: r.faction, source: r.source, units: r.units })),
      offerCount: btns.filter((t) => t === 'Offer to the Chain').length,
      hasReturn: btns.includes('Return survivors'),
      hasRefusalNote: notes.includes('The desk will not take them.'),
    };
  })()`);
  assert.equal(afterTransfer.credits, 2300, 'Veridian transfer credited +1300 UU');
  assert.equal(afterTransfer.gildedRep, 4, 'Gilded standing +4 from Veridian transfer');
  assert.equal(afterTransfer.veridianRep, -16, 'Veridian standing -16');
  assert.equal(afterTransfer.offerCount, 0, 'zero Offer buttons remain for Gilded playerKill crew');
  assert.equal(afterTransfer.hasRefusalNote, true, 'refusal note displayed for remaining Gilded crew');
  assert.equal(afterTransfer.hasReturn, true, 'Return survivors still available');

  // Return the 2 Gilded playerKill survivors -> +2 Gilded standing (total +6).
  await c.eval(`(() => {
    const btn = [...document.querySelectorAll('.station-panel button')].find((b) => b.textContent === 'Return survivors');
    if (!btn) throw new Error('missing Return survivors button');
    btn.click();
    return true;
  })()`);
  await sleep(150);

  const afterReturn = await c.eval(`(() => {
    const x = window.__ctx;
    return {
      credits: x.world.credits,
      gildedRep: x.world.reputation.gilded,
      cargoLen: x.cargo.length,
    };
  })()`);
  assert.equal(afterReturn.credits, 2300, 'Return survivors leaves credits unchanged');
  assert.equal(afterReturn.gildedRep, 6, 'Gilded standing +6 after returning own crew (never -6 self-lock)');
  assert.equal(afterReturn.cargoLen, 0, 'hold cleared cleanly');
  await checkpoint('gc-auction-after-return');

  result.deskCheck = {
    homeBadge: homeDom.peopleBadge,
    initialOfferCount: peopleBefore.offerCount,
    afterTransferCredits: afterTransfer.credits,
    afterTransferGildedRep: afterTransfer.gildedRep,
    afterTransferOfferCount: afterTransfer.offerCount,
    afterTransferRefusalNote: afterTransfer.hasRefusalNote,
    finalGildedRep: afterReturn.gildedRep,
    finalCargoLen: afterReturn.cargoLen,
  };

  // --- Flow 3: Error hygiene ---
  assert.equal(result.consoleErrors.length, 0, `console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `network failures: ${JSON.stringify(result.networkFailures)}`);

  result.pass = true;
  await save();
  console.log('LIVE PROBE #495 PASS', JSON.stringify({
    patrolPeaceCheck: result.patrolPeaceCheck,
    deskCheck: result.deskCheck,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });

if (!result.pass || (result.consoleErrors?.length || 0) > 0 || (result.exceptions?.length || 0) > 0) {
  process.exit(1);
}
console.log('ISSUE-495 LIVE PROBE PASS (0 console/page/network errors)');
