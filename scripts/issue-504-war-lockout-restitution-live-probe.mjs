/**
 * Live Browser Verification Probe for Issue #504:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies BOTH #504 fixes end-to-end in live WebGL:
 *  1. Multi-neighbor pivot (`#332` reproduction): docked at `veridian` with
 *     `freehold: -29` (`Marked`, `#494` gate-locked) and `redmarch` visited
 *     (`redledger: 0`), opening Jobs posts ZERO unreachable `freehold` war
 *     contracts, pivots to `redmarch` (`Ledger Anchorage (The Redmarch)` /
 *     `Red Ledger`), and renders the `WAR —` lockout note pointing to
 *     `Standing (9)` — while `plotRoute({ dest: 'freehold' })` still fails
 *     closed with `token: 'jumpRefused'`.
 *  2. Single-neighbor withholding: docked at `freehold` with `veridian: -29`,
 *     opening Jobs posts `0` unreachable war cards and displays the `WAR —`
 *     withheld note naming `Veridian Combine` and `Standing (9)`.
 *  3. Brokered remote restitution on Standing (9) (`epics`) from outside:
 *     docked at `veridian` with `freehold: -29` and a `#494`-blocked route
 *     to `freehold`, opens Standing (`epics`), verifies `GATE-LOCKED RESTITUTION`
 *     and `Wire restitution — Freehold Compact (1500 UU)`, tests arm + cancel
 *     (0 UU spent, still `-29`), then arm + confirm (`-1500 UU`, `freehold: 0`,
 *     `world.nav` healed to `plotted` `['veridian', 'freehold']`), verifies
 *     `veridian` Jobs board immediately restores `freehold` war offers,
 *     verifies persistence across real browser `localStorage` autosave +
 *     `Page.reload` + Continue, and verifies live gate jump `veridian -> freehold`
 *     succeeds without `No passage.`, with `0` console/page/network errors.
 *
 * Run: npm run test:war-lockout-restitution-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-504-war-lockout-restitution-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-504-war-lockout-restitution', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies veridian pivots war contracts from gate-locked freehold (-29) to redmarch with WAR lockout note, freehold withholds war contracts when veridian (-29) is locked, Standing (9) brokered restitution (1500 UU) cancels cleanly and confirms to reset freehold -29 -> 0 while healing blocked nav routes, restoring freehold war cards, surviving browser reload, and unblocking live gate jump into freehold with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  async function warpTo(sysId) {
    await c.eval(`((to) => {
      const x = window.__ctx;
      if (x.flags.docked) x.stationDesk.undock();
      x.world.currentSystem = to;
      x.emit('systemLoaded', { to });
    })(${JSON.stringify(sysId)})`);
    await wait((s) => s.world.currentSystem === sysId && !s.flags.docked, 15, `systemLoaded ${sysId}`);
    await sleep(450);
  }

  async function dockAt(sysId) {
    await warpTo(sysId);
    await c.eval(`((id) => {
      const x = window.__ctx, p = x.systems[id].station.position;
      for (const s of x.ships) if (s?.object) s.object.position.set(p[0] + 9000, p[1] + 9000, p[2] + 9000);
      x.flags.combat = false;
      x.ship.object.position.set(p[0] + 36, p[1], p[2]);
      x.ship.velocity.set(0, 0, 0);
      x.ship.speed = 0;
    })(${JSON.stringify(sysId)})`);
    await sleep(250);
    assert.equal((await act('dock')).ok, true, `dock at ${sysId}`);
    await wait((s) => s.flags.docked && s.world.currentSystem === sysId, 15, `docked at ${sysId}`);
    await sleep(250);
  }

  async function undockClean() {
    for (let i = 0; i < 15; i++) {
      const u = await act('undock', {}, false);
      if (u.ok) break;
      await sleep(400);
    }
    await wait((s) => !s.flags.docked, 15, 'undocked');
  }

  // Load banks for veridian and redmarch (freehold is already loaded at boot).
  await warpTo('veridian');
  await warpTo('redmarch');

  // -------------------------------------------------------------------------
  // 1. Multi-neighbor pivot at veridian when freehold is gate-locked (-29)
  // -------------------------------------------------------------------------
  await dockAt('veridian');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.credits = 5000;
    x.world.reputation = { ...(x.world.reputation || {}), freehold: -29, veridian: 0, redledger: 0 };
  })()`);
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs at veridian');
  await sleep(450);

  const vdObs = await observe();
  const vdWarOffers = vdObs.jobs.offers.filter((j) => j.kind === 'war');
  assert.ok(vdWarOffers.length >= 1, `veridian posts pivoted redmarch war offers: ${JSON.stringify(vdWarOffers)}`);
  assert.ok(vdWarOffers.every((j) => j.destSystem === 'redmarch'),
    `zero unreachable freehold war offers on veridian board: ${JSON.stringify(vdWarOffers)}`);

  const vdBoardText = await c.eval(`(() => document.body.innerText || '')()`);
  assert.ok(vdBoardText.includes('WAR —') && vdBoardText.includes('Freehold Compact') && vdBoardText.includes('Standing (9)'),
    'veridian Jobs DOM displays WAR lockout note pointing to Standing (9)');
  assert.ok(vdBoardText.includes('Ledger Anchorage (The Redmarch)') && vdBoardText.includes('Red Ledger'),
    'veridian Jobs DOM displays pivoted Ledger Anchorage (The Redmarch) / Red Ledger war card');

  const blockedRouteRes = await act('plotRoute', { dest: 'freehold' }, false);
  assert.equal(blockedRouteRes.ok, false, 'plotRoute refuses locked freehold');
  assert.equal(blockedRouteRes.token, 'jumpRefused', `plotRoute token is jumpRefused: ${JSON.stringify(blockedRouteRes)}`);
  result.veridianPivot = { warOffers: vdWarOffers.map((j) => ({ id: j.id, dest: j.destSystem, target: j.target })), blockedToken: blockedRouteRes.token };
  await checkpoint('01-veridian-pivoted-to-redmarch');

  // -------------------------------------------------------------------------
  // 2. Single-neighbor withheld board at freehold when veridian is locked (-29)
  // -------------------------------------------------------------------------
  await dockAt('freehold');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.reputation = { ...(x.world.reputation || {}), freehold: 0, veridian: -29, redledger: 0 };
  })()`);
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs at freehold');
  await sleep(450);

  const fhWarOffers = (await observe()).jobs.offers.filter((j) => j.kind === 'war');
  assert.equal(fhWarOffers.length, 0, `freehold posts 0 unreachable war offers while veridian locked: ${JSON.stringify(fhWarOffers)}`);
  const fhBoardText = await c.eval(`(() => document.body.innerText || '')()`);
  assert.ok(fhBoardText.includes('WAR —') && fhBoardText.includes('Veridian Combine') && fhBoardText.includes('Standing (9)'),
    'freehold Jobs DOM displays WAR withheld note naming Veridian Combine and Standing (9)');
  result.freeholdWithheld = { warOffersCount: fhWarOffers.length };
  await checkpoint('02-freehold-withheld-war-board');

  // -------------------------------------------------------------------------
  // 3. Standing (9) brokered restitution from veridian clears freehold:-29
  // -------------------------------------------------------------------------
  await dockAt('veridian');
  await c.eval(`(() => {
    const x = window.__ctx;
    x.world.credits = 5000;
    x.world.reputation = { ...(x.world.reputation || {}), freehold: -29, veridian: 0, redledger: 0 };
  })()`);
  const blockedBefore = await act('plotRoute', { dest: 'freehold' }, false);
  assert.equal(blockedBefore.token, 'jumpRefused', 'route to freehold is blocked before brokered restitution');

  assert.equal((await act('openService', { id: 'epics' })).ok, true, 'open Standing (epics) at veridian');
  await sleep(350);
  const standText = await c.eval(`(() => document.body.innerText || '')()`);
  assert.ok(standText.includes('GATE-LOCKED RESTITUTION') && standText.includes('Wire restitution — Freehold Compact (1500 UU)'),
    'Standing DOM displays GATE-LOCKED RESTITUTION and Wire restitution — Freehold Compact (1500 UU)');

  let view = (await observe()).station.view;
  const wireAction = view.actions.find((a) => a.label === 'Wire restitution — Freehold Compact (1500 UU)');
  assert.ok(wireAction, `Wire restitution action present: ${JSON.stringify(view.actions)}`);

  // Arm -> Cancel check
  assert.equal((await act('stationAction', { n: wireAction.n, expect: wireAction.label })).ok, true, 'arm brokered restitution');
  await sleep(250);
  view = (await observe()).station.view;
  assert.equal(view.pending, true, 'view.pending true when armed');
  const cancelAction = view.actions.find((a) => a.label === 'Esc — Cancel');
  assert.ok(cancelAction, 'Esc — Cancel button rendered');
  assert.equal((await act('stationAction', { n: cancelAction.n, expect: cancelAction.label })).ok, true, 'cancel brokered restitution');
  await sleep(250);
  const afterCancel = await c.eval(`(() => ({ credits: window.__ctx.world.credits, fhRep: window.__ctx.world.reputation.freehold }))()`);
  assert.equal(afterCancel.credits, 5000, 'cancel spent 0 UU');
  assert.equal(afterCancel.fhRep, -29, 'cancel left freehold at -29');

  // Arm -> Confirm brokered restitution
  view = (await observe()).station.view;
  const wireAction2 = view.actions.find((a) => a.label === 'Wire restitution — Freehold Compact (1500 UU)');
  assert.ok(wireAction2, 'Wire restitution action still present after cancel');
  assert.equal((await act('stationAction', { n: wireAction2.n, expect: wireAction2.label })).ok, true, 're-arm brokered restitution');
  await sleep(250);
  await checkpoint('03-standing-brokered-confirm');
  view = (await observe()).station.view;
  const confirmAction = view.actions.find((a) => a.label === 'Confirm brokered restitution — Freehold Compact');
  assert.ok(confirmAction, 'Confirm brokered restitution action present');
  const confirmRes = await act('stationAction', { n: confirmAction.n, expect: confirmAction.label });
  assert.equal(confirmRes.ok, true, `confirm brokered restitution ok: ${JSON.stringify(confirmRes)}`);
  await sleep(500);

  const afterConfirm = await c.eval(`(() => ({
    credits: window.__ctx.world.credits,
    fhRep: window.__ctx.world.reputation.freehold,
    navStatus: window.__ctx.world.nav?.status ?? null,
    navPath: window.__ctx.world.nav?.path ?? null,
  }))()`);
  assert.equal(afterConfirm.credits, 3500, `exact 1500 UU deducted (got ${afterConfirm.credits})`);
  assert.equal(afterConfirm.fhRep, 0, `freehold standing returned to 0 (got ${afterConfirm.fhRep})`);
  assert.equal(afterConfirm.navStatus, 'plotted', `blocked nav route healed to plotted: ${JSON.stringify(afterConfirm)}`);
  assert.deepEqual(afterConfirm.navPath, ['veridian', 'freehold'], `healed nav path: ${JSON.stringify(afterConfirm)}`);
  result.brokeredRestitution = afterConfirm;

  // Verify Jobs board at veridian immediately restores freehold war cards
  assert.equal((await act('openService', { id: 'jobs' })).ok, true, 'open jobs after brokered restitution');
  await sleep(450);
  const restoredWarOffers = (await observe()).jobs.offers.filter((j) => j.kind === 'war');
  assert.ok(restoredWarOffers.length >= 1 && restoredWarOffers.every((j) => j.destSystem === 'freehold'),
    `freehold war offers restored on veridian board: ${JSON.stringify(restoredWarOffers)}`);
  const postRestoreText = await c.eval(`(() => document.body.innerText || '')()`);
  assert.equal(postRestoreText.includes('WAR — postings against Freehold Compact'), false,
    'WAR lockout note cleared after brokered restitution');
  result.restoredVeridianOffers = restoredWarOffers.map((j) => ({ id: j.id, dest: j.destSystem, target: j.target }));
  await checkpoint('04-veridian-freehold-restored');

  // -------------------------------------------------------------------------
  // 4. Real browser localStorage reload persistence + live jump into freehold
  // -------------------------------------------------------------------------
  await sleep(700);
  await c.send('Page.reload', { ignoreCache: false });
  for (let i = 0; i < 160; i++) {
    try {
      if (await c.eval('!!window.rimward')) break;
    } catch { /* navigation reload */ }
    await sleep(300);
  }
  await sleep(400);
  const postReloadObs = await observe();
  if (postReloadObs.session?.phase === 'title') {
    assert.equal((await act('startGame')).ok, true, 'resume autosaved game via Continue after reload');
    await wait((s) => s.session?.phase === 'playing', 15, 'playing after reload');
  }
  await sleep(800);
  const reloadedState = await c.eval(`(() => ({
    sys: window.__ctx.world.currentSystem,
    credits: window.__ctx.world.credits,
    fhRep: window.__ctx.world.reputation?.freehold ?? 0,
  }))()`);
  assert.equal(reloadedState.sys, 'veridian', 'reloaded in veridian');
  assert.equal(reloadedState.credits, 3500, 'reloaded credits === 3500');
  assert.equal(reloadedState.fhRep, 0, 'reloaded freehold standing === 0');
  result.reloadedState = reloadedState;

  // Undock and verify live jumpRequested veridian -> freehold completes cleanly (no No passage.)
  if ((await observe()).flags.docked) await undockClean();
  const rePlot = await act('plotRoute', { dest: 'freehold' });
  assert.equal(rePlot.ok, true, `plotRoute to freehold succeeds after brokered restitution: ${JSON.stringify(rePlot)}`);
  await c.eval(`(() => { window.__ctx.emit('jumpRequested', { to: 'freehold' }); })()`);
  await wait((s) => s.world.currentSystem === 'freehold' && !s.gate?.jumping, 20, 'live jump arrived in freehold');
  await sleep(450);
  result.liveJumpToFreehold = { currentSystem: (await observe()).world.currentSystem };
  await checkpoint('05-live-jump-into-freehold');

  assert.equal(result.networkFailures.length, 0, `no network failures: ${JSON.stringify(result.networkFailures)}`);
  result.passed = true;
  await save();
  console.log('ISSUE #504 LIVE PROBE SUMMARY', JSON.stringify({
    veridianPivot: result.veridianPivot,
    freeholdWithheld: result.freeholdWithheld,
    brokeredRestitution: result.brokeredRestitution,
    restoredVeridianOffers: result.restoredVeridianOffers,
    reloadedState: result.reloadedState,
    liveJumpToFreehold: result.liveJumpToFreehold,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });
