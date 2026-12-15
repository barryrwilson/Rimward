/**
 * Live Browser Verification Probe for Issue #502:
 * Disposable headless Chromium against loopback `vite preview` of `dist/`.
 *
 * Verifies end-to-end live WebGL + Agent API v2 reactive defense flows:
 *  1. Capability discovery publishes the updated #502 defense tuning (v2).
 *  2. Death #2 repro (initial shield break at 89% hull, 0 shields, 74% engine):
 *     under real incoming NPC cannon fire on `engage` + default `defense: 'evade'`,
 *     never latches `'break-off'`, performs bounded evasion, and lands real shots.
 *  3. Deaths #1 & #3 repro (`engineOut: true`, 35/100 hull, 24/100 engine):
 *     under real incoming NPC cannon fire on `engage` + default `defense: 'evade'`,
 *     obeys `ship.js` 30% limp thrust, reports `movementBlocked: 'engine'`, never
 *     stalls in non-firing `'break-off'`, swings around, and lands real shots.
 *  4. Mid-withdrawal `engineOut` release: healthy-engine critical hull (`35/100`)
 *     latches real `'break-off'` (`reason: 'hull'`, `fire: false`) on a live hit;
 *     knocking `engineOut = true` while close immediately releases `'break-off'`
 *     back into active combat and live weapon fire.
 *  5. Zero console errors, page errors, or failed network requests.
 *
 * Run: npm run test:defense-breakoff-latch-live
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-502-defense-breakoff-latch-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-502-defense-breakoff-latch', async ({ c, result, act, observe, wait, checkpoint, save }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies #502 live WebGL combat under real hostile NPC fire: high-hull shield break (89% hull), engineOut engage+evade (35% hull, 24% engine), and mid-withdrawal engineOut immediate release back to live fire, with 0 console/page/network errors.';
  result.networkFailures = [];

  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // 1. Verify capability discovery.
  const initObs = await observe();
  const tuning = initObs.capabilities?.commands?.setCombatIntent?.defense?.tuning || '';
  assert.equal(initObs.capabilities?.version, 2, 'Agent API v2');
  assert.match(tuning, /hull <=60%/, `tuning mentions wounded-hull defense gate: ${tuning}`);
  assert.match(tuning, /engineOut/, `tuning mentions engineOut fight-back: ${tuning}`);

  // Undock if docked so we are in live open flight.
  if (initObs.flags?.docked) {
    for (let i = 0; i < 15; i++) {
      const u = await act('undock', {}, false);
      if (u.ok) break;
      await sleep(400);
    }
    await wait((s) => !s.flags.docked, 15, 'undocked');
  }
  assert.equal((await act('setWeaponGroup', { n: 1 })).ok, true, 'select cannon weapon group 1');

  // Stage an open-space live combat arena using a real Freehold pirate record (instantiated natively by traffic.js).
  const arenaSetup = await c.eval(`(() => {
    const x = window.__ctx;
    x.world.jumpGraceUntil = 0;
    x.world.starterGraceUntil = 0;
    if (x.world.time < 300) x.world.time = 300;
    x.asteroids.list = [];
    const stPos = x.station?.position || { x: 0, y: 0, z: 0 };
    const anchor = { x: stPos.x, y: stPos.y + 2600, z: stPos.z };
    const rec = (x.world.records || []).find((r) => r && r.role === 'pirate' && r.state === 'enroute')
      || (x.world.records || []).find((r) => r && r.role === 'patrol' && r.state === 'enroute');
    if (!rec) return null;
    for (let i = x.ships.length - 1; i >= 0; i--) {
      const s = x.ships[i];
      if (!s || s.record === rec) continue;
      if (s.object && s.object.parent) s.object.parent.remove(s.object);
      if (s.record) s.record.live = false;
      x.ships.splice(i, 1);
    }
    rec.route = [
      { x: anchor.x, y: anchor.y, z: anchor.z - 230 },
      { x: anchor.x + 200, y: anchor.y, z: anchor.z - 230 },
    ];
    rec.leg = 0; rec.legT = 0; rec.dir = 1;
    x.ship.postJumpHold = false;
    x.input.fullStop = false;
    x.ship.object.position.set(anchor.x, anchor.y, anchor.z);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, -60);
    x.ship.speed = 60;
    return { recId: rec.id, name: rec.name, role: rec.role, classKey: rec.classKey, anchor };
  })()`);
  assert.ok(arenaSetup, 'found real Freehold hostile record in ctx.world.records');

  // Wait for traffic.js to natively instantiate the hostile record.
  let liveId = null;
  const instDeadline = Date.now() + 20000;
  while (Date.now() < instDeadline && !liveId) {
    await sleep(200);
    liveId = await c.eval(`((a) => {
      const x = window.__ctx;
      const host = x.ships.find((s) => s && s.record && s.record.id === a.recId);
      if (!host) return null;
      for (let i = x.ships.length - 1; i >= 0; i--) {
        const s = x.ships[i];
        if (!s || s === host) continue;
        if (s.object && s.object.parent) s.object.parent.remove(s.object);
        if (s.record) s.record.live = false;
        x.ships.splice(i, 1);
      }
      host.state.hullMax = 900; host.state.hull = 900;
      host.state.screenMax = 300; host.state.screen = 300;
      host.state.shellMax = 300; host.state.shell = 300;
      host.state.resolve = 999; host.state.surrendered = false; host.state.disabled = false;
      host.ai.mode = 'hunt'; host.ai.phase = 'attack';
      host.ai.intent = true; host.ai.target = 'player';
      host.ai.playerRolled = true; host.ai.playerInterested = true;
      host.ai.demandSent = true; host.ai.demandOutcome = 'refused'; host.ai.hailed = false;
      host.ai.dartSpent = true;
      host.ai.fireAt = x.world.time + 0.1;
      return host.id;
    })(${JSON.stringify(arenaSetup)})`);
  }
  assert.ok(liveId, 'hostile record instantiated natively by traffic.js');
  const arena = { ...arenaSetup, id: liveId };
  result.target = arena;
  await sleep(250);

  let seq = ((await observe()).control?.seq || 0) + 1;

  // 2. Scenario A (Death #2 repro): 89% hull, 0 shields, 74% engine — live fire must NOT latch break-off.
  await c.eval(`((a) => {
    const x = window.__ctx;
    const host = x.ships.find((s) => s && s.id === a.id);
    x.player.hullMax = 130; x.player.hull = 116;
    x.player.screenMax = 50; x.player.screen = 0;
    x.player.shellMax = 75; x.player.shell = 0;
    x.player.engine = 74; x.player.engineOut = false;
    x.player.heat = 0; x.player.overheated = false;
    x.ship.object.position.set(a.anchor.x, a.anchor.y, a.anchor.z);
    x.ship.object.lookAt(a.anchor.x, a.anchor.y, a.anchor.z - 250);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(0, 0, -60); x.ship.speed = 60;
    host.object.position.set(a.anchor.x, a.anchor.y, a.anchor.z - 250);
    host.object.lookAt(a.anchor.x, a.anchor.y, a.anchor.z);
    host.object.rotateY(Math.PI);
    host.ai.mode = 'hunt'; host.ai.phase = 'attack'; host.ai.intent = true; host.ai.target = 'player';
    host.ai.fireAt = x.world.time + 0.05;
    x.targets.current = host;
  })(${JSON.stringify(arena)})`);
  await sleep(250);

  const engA = await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: arena.id, intent: 'engage', defense: 'evade' });
  assert.equal(engA.ok, true, `Scenario A engage ok: ${JSON.stringify(engA)}`);

  const hostEhpBeforeA = await c.eval(`((id) => {
    const s = window.__ctx.ships.find((x) => x && x.id === id)?.state;
    return s ? s.hull + s.screen + s.shell : 0;
  })(${JSON.stringify(arena.id)})`);

  let breakOffA = 0;
  let fireSamplesA = 0;
  let sawPlayerFireA = false;
  let sawIncomingFireA = false;
  const startTA = (await observe()).t;
  const endWallA = Date.now() + 35000;
  while (Date.now() < endWallA) {
    const o = await observe();
    const cm = o.control?.combat;
    if (cm?.phase === 'break-off') breakOffA++;
    if (o.control?.fire === true) fireSamplesA++;
    if ((o.events || []).some((e) => e && (e.type === 'playerFire' || e.type === 'npcHit') && e.t >= startTA)) {
      sawPlayerFireA = true;
    }
    if (['hit', 'incoming-fire', 'incoming-dart'].includes(cm?.defense?.trigger)
      || ['hit', 'incoming-fire', 'incoming-dart'].includes(cm?.defense?.latestCue?.trigger)) {
      sawIncomingFireA = true;
    }
    const ehpNow = await c.eval(`((id) => {
      const x = window.__ctx, p = x.player;
      if (p.hull < 105) p.hull = 116;
      p.screen = 0; p.shell = 0;
      const s = x.ships.find((sh) => sh && sh.id === id)?.state;
      return s ? s.hull + s.screen + s.shell : 0;
    })(${JSON.stringify(arena.id)})`);
    if (sawIncomingFireA && ehpNow < hostEhpBeforeA && (fireSamplesA >= 1 || sawPlayerFireA)) break;
    if (o.t - startTA >= 24) break;
    await sleep(220);
  }
  const hostEhpAfterA = await c.eval(`((id) => {
    const s = window.__ctx.ships.find((x) => x && x.id === id)?.state;
    return s ? s.hull + s.screen + s.shell : 0;
  })(${JSON.stringify(arena.id)})`);
  await checkpoint('scenario-a-high-hull-shield-break');
  assert.equal(breakOffA, 0, `Scenario A: zero break-off samples at 89% hull / 0 shields (got ${breakOffA})`);
  assert.equal(sawIncomingFireA, true, 'Scenario A: observed real live NPC fire/hit cue');
  assert.ok((fireSamplesA > 0 || sawPlayerFireA) && hostEhpAfterA < hostEhpBeforeA,
    `Scenario A: fired live weapons and damaged hostile (fireSamples=${fireSamplesA}, sawPlayerFire=${sawPlayerFireA}, ehp ${hostEhpBeforeA} -> ${hostEhpAfterA})`);
  result.scenarioA = { breakOffA, fireSamplesA, sawPlayerFireA, sawIncomingFireA, damageDealt: Math.round(hostEhpBeforeA - hostEhpAfterA) };

  assert.equal((await act('clearControl')).ok, true);
  await sleep(150);

  // 3. Scenario B (Deaths #1 & #3 repro): engineOut=true at 35/100 hull, facing stern-to-attacker!
  await c.eval(`((a) => {
    const x = window.__ctx;
    const host = x.ships.find((s) => s && s.id === a.id);
    x.player.hullMax = 100; x.player.hull = 35;
    x.player.screenMax = 40; x.player.screen = 0;
    x.player.shellMax = 60; x.player.shell = 0;
    x.player.engine = 24; x.player.engineOut = true;
    x.player.heat = 0; x.player.overheated = false;
    x.ship.object.position.set(a.anchor.x, a.anchor.y, a.anchor.z);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, -85); x.ship.speed = 85;
    host.object.position.set(a.anchor.x, a.anchor.y, a.anchor.z + 240);
    host.object.lookAt(a.anchor.x, a.anchor.y, a.anchor.z);
    host.object.rotateY(Math.PI);
    host.state.hull = 900; host.state.screen = 300; host.state.shell = 300;
    host.ai.mode = 'hunt'; host.ai.phase = 'attack'; host.ai.intent = true; host.ai.target = 'player';
    host.ai.fireAt = x.world.time + 0.05;
    x.targets.current = host;
  })(${JSON.stringify(arena)})`);
  await sleep(250);

  const engB = await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: arena.id, intent: 'engage', defense: 'evade' });
  assert.equal(engB.ok, true, `Scenario B engage ok: ${JSON.stringify(engB)}`);

  const hostEhpBeforeB = await c.eval(`((id) => {
    const s = window.__ctx.ships.find((x) => x && x.id === id)?.state;
    return s ? s.hull + s.screen + s.shell : 0;
  })(${JSON.stringify(arena.id)})`);

  let breakOffB = 0;
  let fireSamplesB = 0;
  let sawPlayerFireB = false;
  let sawEngineBlockB = false;
  let maxSpeedB = 0;
  const startTB = (await observe()).t;
  const endWallB = Date.now() + 35000;
  while (Date.now() < endWallB) {
    const o = await observe();
    const cm = o.control?.combat;
    if (cm?.phase === 'break-off') breakOffB++;
    if (o.control?.fire === true) fireSamplesB++;
    if ((o.events || []).some((e) => e && (e.type === 'playerFire' || e.type === 'npcHit') && e.t >= startTB)) {
      sawPlayerFireB = true;
    }
    if (cm?.movementBlocked === 'engine' && cm?.defense?.modeBlocked === 'engine') sawEngineBlockB = true;
    if (Number.isFinite(o.ship?.speed)) maxSpeedB = Math.max(maxSpeedB, o.ship.speed);
    const ehpNow = await c.eval(`((id) => {
      const x = window.__ctx, p = x.player;
      p.hull = 35; p.engine = 24; p.engineOut = true; p.screen = 0; p.shell = 0;
      const s = x.ships.find((sh) => sh && sh.id === id)?.state;
      return s ? s.hull + s.screen + s.shell : 0;
    })(${JSON.stringify(arena.id)})`);
    if (sawEngineBlockB && ehpNow < hostEhpBeforeB && (fireSamplesB >= 1 || sawPlayerFireB)) break;
    if (o.t - startTB >= 24) break;
    await sleep(220);
  }
  const hostEhpAfterB = await c.eval(`((id) => {
    const s = window.__ctx.ships.find((x) => x && x.id === id)?.state;
    return s ? s.hull + s.screen + s.shell : 0;
  })(${JSON.stringify(arena.id)})`);
  await checkpoint('scenario-b-engine-out-fight-back');
  assert.equal(breakOffB, 0, `Scenario B: zero break-off samples while engineOut (got ${breakOffB})`);
  assert.equal(sawEngineBlockB, true, 'Scenario B: observed truthful engine movement/mode block');
  assert.ok(maxSpeedB < 130, `Scenario B: real ship.js limp thrust cap active (maxSpeed=${maxSpeedB.toFixed(1)})`);
  assert.ok((fireSamplesB > 0 || sawPlayerFireB) && hostEhpAfterB < hostEhpBeforeB,
    `Scenario B: engineOut ship swung around and landed real hits (fireSamples=${fireSamplesB}, sawPlayerFire=${sawPlayerFireB}, ehp ${hostEhpBeforeB} -> ${hostEhpAfterB})`);
  result.scenarioB = {
    breakOffB, fireSamplesB, sawPlayerFireB, sawEngineBlockB,
    maxSpeedB: Number(maxSpeedB.toFixed(1)),
    damageDealt: Math.round(hostEhpBeforeB - hostEhpAfterB),
  };

  assert.equal((await act('clearControl')).ok, true);
  await sleep(150);

  // 4. Scenario C: healthy engines at critical hull (35/100) latch break-off on live hit,
  //    then engineOut mid-break-off releases immediately back to active combat and live fire!
  await c.eval(`((a) => {
    const x = window.__ctx;
    const host = x.ships.find((s) => s && s.id === a.id);
    x.player.hullMax = 100; x.player.hull = 35;
    x.player.screenMax = 40; x.player.screen = 0;
    x.player.shellMax = 60; x.player.shell = 0;
    x.player.engine = 80; x.player.engineOut = false;
    x.player.heat = 0; x.player.overheated = false;
    x.ship.object.position.set(a.anchor.x, a.anchor.y, a.anchor.z);
    x.ship.object.lookAt(a.anchor.x, a.anchor.y, a.anchor.z - 220);
    x.ship.object.rotateY(Math.PI);
    x.ship.velocity.set(0, 0, -60); x.ship.speed = 60;
    host.object.position.set(a.anchor.x, a.anchor.y, a.anchor.z - 220);
    host.object.lookAt(a.anchor.x, a.anchor.y, a.anchor.z);
    host.object.rotateY(Math.PI);
    host.state.hull = 900; host.state.screen = 300; host.state.shell = 300;
    host.ai.mode = 'hunt'; host.ai.phase = 'attack'; host.ai.intent = true; host.ai.target = 'player';
    host.ai.fireAt = x.world.time + 0.05;
    x.targets.current = host;
  })(${JSON.stringify(arena)})`);
  await sleep(250);

  const engC = await act('setCombatIntent', { seq: seq++, ttl: 45, targetId: arena.id, intent: 'engage', defense: 'evade' });
  assert.equal(engC.ok, true, `Scenario C engage ok: ${JSON.stringify(engC)}`);

  const latched = await wait((s) => {
    const cm = s.control?.combat;
    return s.control?.owner === 'combat' && cm?.phase === 'break-off' && cm?.defense?.reason === 'hull';
  }, 8, 'healthy-engine critical hull latches break-off');
  assert.equal(latched.control.fire, false, 'Scenario C: fire is false during active break-off');
  await checkpoint('scenario-c-latched-break-off');

  // Now simulate aft fire knocking engines out mid-break-off while still close to the attacker.
  await c.eval(`((a) => {
    const x = window.__ctx;
    const host = x.ships.find((s) => s && s.id === a.id);
    x.player.hull = 35; x.player.engine = 24; x.player.engineOut = true;
    const p = x.ship.object.position;
    host.object.position.set(p.x, p.y, p.z + 210);
    host.ai.fireAt = x.world.time + 0.05;
  })(${JSON.stringify(arena)})`);

  const released = await wait((s) => {
    const cm = s.control?.combat;
    return s.control?.owner === 'combat' && cm?.phase !== 'break-off';
  }, 4, 'mid-withdrawal engineOut releases break-off promptly');
  assert.notEqual(released.control.combat.phase, 'break-off');
  assert.equal(released.control.combat.movementBlocked, 'engine');

  let fireAfterReleaseC = 0;
  let sawPlayerFireC = false;
  const hostEhpBeforeC = await c.eval(`((id) => {
    const s = window.__ctx.ships.find((x) => x && x.id === id)?.state;
    return s ? s.hull + s.screen + s.shell : 0;
  })(${JSON.stringify(arena.id)})`);
  const startTC = (await observe()).t;
  const endWallC = Date.now() + 35000;
  while (Date.now() < endWallC) {
    const o = await observe();
    assert.notEqual(o.control?.combat?.phase, 'break-off', 'Scenario C: stays out of break-off after engineOut release');
    if (o.control?.fire === true) fireAfterReleaseC++;
    if ((o.events || []).some((e) => e && (e.type === 'playerFire' || e.type === 'npcHit') && e.t >= startTC)) {
      sawPlayerFireC = true;
    }
    const ehpNow = await c.eval(`((id) => {
      const x = window.__ctx, p = x.player;
      p.hull = 35; p.engine = 24; p.engineOut = true; p.screen = 0; p.shell = 0;
      const s = x.ships.find((sh) => sh && sh.id === id)?.state;
      return s ? s.hull + s.screen + s.shell : 0;
    })(${JSON.stringify(arena.id)})`);
    if (ehpNow < hostEhpBeforeC && (fireAfterReleaseC >= 1 || sawPlayerFireC)) break;
    if (o.t - startTC >= 24) break;
    await sleep(220);
  }
  const hostEhpAfterC = await c.eval(`((id) => {
    const s = window.__ctx.ships.find((x) => x && x.id === id)?.state;
    return s ? s.hull + s.screen + s.shell : 0;
  })(${JSON.stringify(arena.id)})`);
  await checkpoint('scenario-c-released-back-to-fire');
  assert.ok((fireAfterReleaseC >= 1 || sawPlayerFireC) && hostEhpAfterC < hostEhpBeforeC,
    `Scenario C: returned to live firing and damaged hostile after engineOut release (fireSamples=${fireAfterReleaseC}, sawPlayerFire=${sawPlayerFireC}, ehp ${hostEhpBeforeC} -> ${hostEhpAfterC})`);
  result.scenarioC = {
    latchedReason: latched.control.combat.defense.reason,
    releasedPhase: released.control.combat.phase,
    releasedDefensePhase: released.control.combat.defense.phase,
    fireAfterReleaseC,
    sawPlayerFireC,
    damageDealt: Math.round(hostEhpBeforeC - hostEhpAfterC),
  };

  assert.equal((await act('clearControl')).ok, true);

  assert.equal(result.consoleErrors.length, 0, `0 console errors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions.length, 0, `0 page exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `0 network failures: ${JSON.stringify(result.networkFailures)}`);
  result.passed = true;
  await save();
  console.log('ISSUE #502 LIVE PROBE SUMMARY', JSON.stringify({
    target: arena.name,
    scenarioA: result.scenarioA,
    scenarioB: result.scenarioB,
    scenarioC: result.scenarioC,
    consoleErrors: result.consoleErrors.length,
    exceptions: result.exceptions.length,
    networkFailures: result.networkFailures.length,
  }));
}, { serve: 'preview' });
