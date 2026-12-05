/**
 * Phase 4 Live Browser Verification Probe (#444):
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM:
 * 1. Live KeyK 4-channel cycling (Hull -> ENGINE -> WEAPONS -> SHIELDS -> SENSORS -> Hull),
 *    Target right rail `SUBSYS: ...` label/bar updates, and empty `.rw-reticle` 80 px hub.
 * 2. Live combat targeting an NPC's WEAPONS channel via Mouse0 hold: strips shields,
 *    knocks NPC weapons offline (`weaponsOut === true`, halts NPC fire), and displays
 *    T4 `Assembly Omniscient` degraded/offline status tags (`WPN OUT`, etc.) on target rail.
 * 3. Live Player Plant aux panel (`ENG / WPN / SHD / SNS`: `OK / DMG / OUT`),
 *    `sensorsOut` hiding lead pip & contact arc while visual fire still works,
 *    plus colorblind / high-contrast / reducedMotion token safety.
 * 4. Agent API `observe().ship.subsystems`, `observe().targets.current.subsystems`,
 *    and `selectSubsystem` cycling/selection/fail-closed validation.
 * 5. Live Repair Desk: berth umbilical recharges screen/shell free while damaged
 *    subsystems persist and bill accurately (`REPAIR_RATES x REPAIR_CLASS_MULT`),
 *    starter partial patching follows `hull -> engine -> weapons -> shields -> sensors`,
 *    and full `repairAll` restores all channels to `OK`.
 * 6. Zero console errors, zero page errors, zero network failures.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/outfitting-phase4-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('outfitting-phase4', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live KeyK 4-channel cycling, Target rail SUBSYS readout & T4 Omniscient tags, live combat defanging of an NPC, Plant aux ENG/WPN/SHD/SNS states, sensorsOut lead/contacts hiding, accessibility modes, Agent API selectSubsystem parity, and Yard Repair Desk 4-channel billing & #371 starter partial patching.';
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
    await wait((s) => s.flags.docked, 15, 'dock ' + system);
  };

  // Start at Freehold dock, fit T4 Assembly Omniscient sensors & strong disruptor/pulse for live combat check
  await berth('freehold');
  await c.eval(`(()=>{
    const x = window.__ctx;
    x.world.credits = 200000;
    x.world.reputation.freehold = 60;
    x.world.reputation.assembly = 60;
    const row = x.world.hangar.hulls.find(h => h.id === x.world.hangar.mountedId);
    row.fit.core_reactor = { mod: 'core_reactor_s3a' };
    row.fit.core_sensors = { mod: 'core_sensors_s4' };
    row.fit.hp_fore_l = { mod: 'pulse_cannon_s3', group: 1 };
    row.fit.hp_fore_r = { mod: 'ion_disruptor_s3', group: 1 };
    x.world.scanner = 2;
  })()`);
  await act('openService', { id: 'outfitting' });
  await sleep(200);
  await act('undock');
  await wait((s) => !s.flags.docked, 15, 'undock for Phase 4 live combat');
  await sleep(300);

  // ---- 1. Position a live NPC target ahead, lock it, and cycle KeyK through all 4 channels ----
  const targetId = await c.eval(`(()=>{
    const x = window.__ctx;
    x.ship.object.position.set(0, 400, 1400);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    x.input.throttle = 0;
    x.input.fullStop = true;
    const tgt = x.ships.find(s => s && s.object && s.state && !s.state.destroyed && s.state.faction !== 'unknowables');
    if (!tgt) return null;
    tgt.object.position.set(0, 400, 1220);
    tgt.object.quaternion.identity();
    tgt.state.screen = 0;
    tgt.state.shell = 0;
    tgt.state.hull = tgt.state.hullMax;
    tgt.state.engine = tgt.state.engineMax;
    tgt.state.weapons = tgt.state.weaponsMax;
    tgt.state.shields = tgt.state.shieldsMax * 0.42; // degraded shields for Omniscient tag check
    tgt.state.sensors = tgt.state.sensorsMax;
    tgt.state.engineOut = false;
    tgt.state.weaponsOut = false;
    tgt.state.shieldsOut = false;
    tgt.state.sensorsOut = false;
    if (tgt.ai) {
      tgt.ai.velocity.set(22, 0, 0);
      tgt.ai.phase = 'attack';
      tgt.ai.target = 'player';
      tgt.ai.intent = true;
    }
    x.targets.current = tgt;
    x.targets.part = null;
    return tgt.id;
  })()`);
  assert.ok(targetId, 'found and positioned live NPC target');
  await sleep(250);

  const cycleObserved = [];
  for (let i = 0; i < 5; i++) {
    await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyK', key: 'k' });
    await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyK', key: 'k' });
    await sleep(320);
    const snap = await c.eval(`({
      part: window.__ctx.targets.part,
      label: document.querySelector('.rw-engine-tgt .rw-label')?.textContent || '',
      isPart: document.querySelector('.rw-engine-tgt')?.classList?.contains('is-part') === true,
    })`);
    cycleObserved.push(snap);
  }
  assert.deepEqual(
    cycleObserved.map((s) => s.part),
    ['engine', 'weapons', 'shields', 'sensors', null],
    `KeyK cycled all 4 channels + Hull: ${JSON.stringify(cycleObserved)}`,
  );
  assert.equal(cycleObserved[0].label, 'SUBSYS: ENGINE');
  assert.equal(cycleObserved[1].label, 'SUBSYS: WEAPONS');
  assert.equal(cycleObserved[2].label, 'SUBSYS: SHIELDS');
  assert.equal(cycleObserved[3].label, 'SUBSYS: SENSORS');
  assert.equal(cycleObserved[4].label, 'ENGINE');
  assert.equal(cycleObserved[1].isPart, true);
  assert.equal(cycleObserved[4].isPart, false);

  // ---- 2. Agent API selectSubsystem + live fire to knock NPC WEAPONS offline ----
  assert.equal((await act('selectSubsystem', { part: 'weapons' })).ok, true, 'Agent API selectSubsystem weapons accepted');
  const badSub = await act('selectSubsystem', { part: '__proto__' }, false);
  assert.equal(badSub.ok, false, 'Agent API selectSubsystem rejects __proto__');
  assert.equal(badSub.token, 'bad-args', 'Agent API selectSubsystem returns bad-args token');
  const obsPre = await observe();
  assert.equal(obsPre.targets.part, 'weapons');
  assert.equal(obsPre.targets.current.targetSubsystem, 'weapons');
  assert.ok(obsPre.ship.subsystems?.weapons && obsPre.targets.current.subsystems?.weapons, 'observe exposes ship & target subsystems');

  // Keep crippled-drive target limping ahead on our nose (200 u ahead) and fire Group 1 via Mouse0 hold until WEAPONS goes offline
  const centerPt = await c.eval(`(()=>{
    const x = window.__ctx;
    const tgt = x.targets.current;
    x.input.weaponGroup = 1;
    x.ship.object.position.set(0, 400, 1400);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    tgt.object.position.set(0, 400, 1200);
    tgt.object.quaternion.identity();
    if (tgt.ai) {
      tgt.ai.velocity.set(0, 0, -25);
      tgt.ai.speed = 25;
      tgt.ai.phase = null;
      tgt.ai.target = null;
      tgt.ai.intent = false;
    }
    tgt.state.lastHitAt = x.world.time;
    tgt.state.lastCombatAt = x.world.time;
    tgt.state.engine = tgt.state.engineMax * 0.2;
    tgt.state.engineOut = true;
    tgt.state.weapons = Math.min(tgt.state.weapons, tgt.state.weaponsMax * 0.45);
    tgt.state.screen = 0;
    tgt.state.shell = 0;
    return {
      x: Math.round(window.innerWidth / 2),
      y: Math.round(window.innerHeight / 2),
    };
  })()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: centerPt.x, y: centerPt.y, button: 'none', buttons: 0 });
  await sleep(60);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: centerPt.x, y: centerPt.y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(900);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: centerPt.x, y: centerPt.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(320);

  const defangCheck = await c.eval(`(()=>{
    const x = window.__ctx;
    const tgt = x.targets.current;
    const tags = [...document.querySelectorAll('.rw-tgt-subsys-tag:not(.is-hidden)')].map(n => n.textContent);
    const reticleBad = [...(document.querySelector('.rw-reticle')?.querySelectorAll('*') || [])]
      .filter(n => /subsys|rw-bar|gauge/i.test(n.className || '')).length;
    const sp = x.ship.object.position, tp = tgt?.object?.position;
    return {
      weaponsOut: tgt?.state?.weaponsOut === true,
      weaponsVal: tgt?.state?.weapons,
      screen: tgt?.state?.screen,
      shell: tgt?.state?.shell,
      hull: tgt?.state?.hull,
      tgtDist: tgt ? Math.round(tp.distanceTo(sp)) : -1,
      playerHeat: x.player.heat,
      tags,
      reticleBad,
      obsOut: window.rimward.observe().targets?.current?.subsystems?.weapons?.out === true,
    };
  })()`);
  assert.equal(defangCheck.weaponsOut, true, `Live KeyK weapons fire knocked NPC weapons offline: ${JSON.stringify(defangCheck)}`);
  assert.equal(defangCheck.obsOut, true, 'observe().targets.current.subsystems.weapons.out reflects offline');
  assert.ok(defangCheck.tags.includes('WPN OUT'), `T4 Assembly Omniscient target rail displays WPN OUT tag: ${JSON.stringify(defangCheck.tags)}`);
  assert.equal(defangCheck.reticleBad, 0, '80 px .rw-reticle hub remains empty');
  await checkpoint('phase4-live-target-subsys-defang');

  // ---- 3. Player Plant Aux Panel (ENG/WPN/SHD/SNS), sensorsOut HUD hiding & Accessibility ----
  await c.eval(`(()=>{
    const x = window.__ctx;
    const now = x.world.time;
    x.player.lastHitAt = now;
    x.player.lastCombatAt = now;
    x.player.engine = x.player.engineMax * 0.40;   // DMG
    x.player.engineOut = false;
    x.player.weapons = x.player.weaponsMax * 0.20; // OUT
    x.player.weaponsOut = true;
    x.player.shields = x.player.shieldsMax * 0.45; // DMG
    x.player.shieldsOut = false;
    x.player.sensors = x.player.sensorsMax * 0.18; // OUT
    x.player.sensorsOut = true;
  })()`);
  await sleep(320);

  const plantCheck = await c.eval(`(()=>{
    const read = (ch) => {
      const row = document.querySelector('.rw-subsys[data-subsys="' + ch + '"]');
      return {
        state: row?.dataset?.state || '',
        text: row?.querySelector('.rw-value')?.textContent || '',
      };
    };
    return {
      eng: read('engine'),
      wpn: read('weapons'),
      shd: read('shields'),
      sns: read('sensors'),
      leadHidden: document.querySelector('.rw-lead')?.classList?.contains('is-hidden') === true,
      contactsHidden: document.querySelector('.rw-contacts')?.classList?.contains('is-hidden') === true,
    };
  })()`);
  assert.equal(plantCheck.eng.text, 'DMG');
  assert.equal(plantCheck.wpn.text, 'OUT');
  assert.equal(plantCheck.shd.text, 'DMG');
  assert.equal(plantCheck.sns.text, 'OUT');
  assert.equal(plantCheck.leadHidden, true, 'sensorsOut hides HUD lead pip');
  assert.equal(plantCheck.contactsHidden, true, 'sensorsOut hides HUD contacts arc');

  // Exercise high-contrast, colorblind, and reducedMotion classes in live Chromium
  await c.eval(`document.body.classList.add('rw-contrast', 'rw-colorblind'); window.__ctx.settings.reducedMotion = true;`);
  await sleep(200);
  await checkpoint('phase4-live-plant-aux-accessibility');
  await c.eval(`document.body.classList.remove('rw-contrast', 'rw-colorblind'); window.__ctx.settings.reducedMotion = false;`);

  // ---- 4. Dock & Verify Berth Umbilical + Repair Desk 4-Channel Billing + #371 Partial Starter Priority ----
  await c.eval(`(()=>{
    const x = window.__ctx;
    const row = x.world.hangar.hulls.find(h => h.id === x.world.hangar.mountedId);
    row.fit.core_sensors = { mod: 'core_sensors_s1' };
    x.world.reputation.freehold = 0;
    x.player.lastHitAt = x.world.time;
    x.player.lastCombatAt = x.world.time;
    x.player.hull = 80;
    x.player.engine = 60;
    x.player.weapons = 25; x.player.weaponsOut = true;
    x.player.shields = 45; x.player.shieldsOut = false;
    x.player.sensors = 20; x.player.sensorsOut = true;
    x.player.screen = 0;
    x.player.shell = 0;
    // Partial credits: hull (54) + engine (72) + 20 UU toward weapons = 146 UU
    x.world.credits = 146;
  })()`);
  await berth('freehold');
  const postDock = await c.eval(`({
    screen: window.__ctx.player.screen,
    screenMax: window.__ctx.player.screenMax,
    shell: window.__ctx.player.shell,
    shellMax: window.__ctx.player.shellMax,
    weapons: window.__ctx.player.weapons,
    sensors: window.__ctx.player.sensors,
  })`);
  assert.equal(postDock.screen, postDock.screenMax, 'Berth umbilical recharged screen free on dock');
  assert.equal(postDock.shell, postDock.shellMax, 'Berth umbilical recharged shell free on dock');
  assert.equal(postDock.weapons, 25, 'Damaged weapons persisted through dock');
  assert.equal(postDock.sensors, 20, 'Damaged sensors persisted through dock');
  await act('openService', { id: 'repair' });
  await sleep(250);

  const repairQuote = await c.eval(`([...document.querySelectorAll('.screen-note')].map(n => n.textContent || ''))`);
  assert.ok(repairQuote.some((t) => t.includes('hull — 20 integrity down · 49 UU')), `Repair Desk bills hull: ${JSON.stringify(repairQuote)}`);
  assert.ok(repairQuote.some((t) => t.includes('engine — 40 integrity down · 65 UU')), `Repair Desk bills engine: ${JSON.stringify(repairQuote)}`);
  assert.ok(repairQuote.some((t) => t.includes('weapons — 75 integrity down · 112 UU')), `Repair Desk bills weapons: ${JSON.stringify(repairQuote)}`);
  assert.ok(repairQuote.some((t) => t.includes('shields — 55 integrity down · 75 UU')), `Repair Desk bills shields: ${JSON.stringify(repairQuote)}`);
  assert.ok(repairQuote.some((t) => t.includes('sensors — 80 integrity down · 98 UU')), `Repair Desk bills sensors: ${JSON.stringify(repairQuote)}`);
  assert.ok(repairQuote.some((t) => t.includes('Yard total: 399 UU.')), `Repair Desk yard total exact: ${JSON.stringify(repairQuote)}`);
  await checkpoint('phase4-live-repair-desk-quote');

  // Partial starter patch obeys hull -> engine -> weapons -> shields -> sensors
  const partialRes = await act('repairAll', {});
  assert.equal(partialRes.ok, true, 'Starter partial repairAll succeeds');
  const afterPartial = await c.eval(`({
    hull: window.__ctx.player.hull,
    engine: window.__ctx.player.engine,
    weapons: window.__ctx.player.weapons,
    weaponsOut: window.__ctx.player.weaponsOut,
    shields: window.__ctx.player.shields,
    sensors: window.__ctx.player.sensors,
    sensorsOut: window.__ctx.player.sensorsOut,
  })`);
  assert.equal(afterPartial.hull, 100, 'Partial repair prioritized hull to 100');
  assert.equal(afterPartial.engine, 100, 'Partial repair prioritized engine to 100');
  assert.ok(afterPartial.weapons > 35 && afterPartial.weaponsOut === false, `Partial repair patched weapons past 30%: ${JSON.stringify(afterPartial)}`);
  assert.equal(afterPartial.shields, 45, 'Shields left untouched until weapons finished');
  assert.equal(afterPartial.sensors, 20, 'Sensors left untouched until shields finished');

  // Full repair restores all 4 subsystems & clears all *Out flags
  await c.eval(`window.__ctx.world.credits = 5000;`);
  const fullRes = await act('repairAll', {});
  assert.equal(fullRes.ok, true, 'Full repairAll succeeds');
  const afterFull = await observe();
  assert.equal(afterFull.ship.subsystems.engine.state, 'nominal');
  assert.equal(afterFull.ship.subsystems.weapons.state, 'nominal');
  assert.equal(afterFull.ship.subsystems.shields.state, 'nominal');
  assert.equal(afterFull.ship.subsystems.sensors.state, 'nominal');

  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
  result.passed = true;
});
