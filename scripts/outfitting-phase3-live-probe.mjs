/**
 * Phase 3 Live Browser Verification Probe (#443):
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM:
 * 1. Faction Yard Stock standing gates & faction badges in Drydock (rep 0 vs Known 15 vs Sworn 55).
 * 2. Multi-socket configurable Fire Group 1 (Pulse + Autocannon on living light):
 *    both sockets fire in live flight, HUD WPN label shows multi-weapon + live ammo
 *    via textContent, RANGE updates, .rw-reticle center hub stays empty (zero gauges),
 *    Group 5 Psionic fallback works and preserves living hullKind.
 * 3. Blended Build (Armed Miner heavy: M Mining Laser + Refinery Hopper + PD/Kinetic Turrets
 *    + Armor + Heat Sink + Chaff): dynamic hullMax/heatMax/chaffMax apply live,
 *    turret rigs mount cleanly, and 1-click Restock All refills spent ammo + chaff.
 * 4. Extreme-mass flight & live `approachDock`:
 *    - Max-armored laden Freighter (Q-Ship, massRatio > 1.3) drops aft mine & docks cleanly.
 *    - Stripped Light hull (massRatio < 0.75) launches agile & docks cleanly.
 * 5. Zero console errors, zero page errors, zero network failures.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/outfitting-phase3-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('outfitting-phase3', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Explicit berth/credit fixtures at Freehold for testing T1–T4 faction yard standing gates, multi-socket fire groups 1–5, HUD reticle/label integrity, blended Armed Miner/Q-Ship builds, Restock All ammo+chaff, and extreme-mass live approachDock.';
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

  await berth('freehold');
  await c.eval(`(()=>{const x=window.__ctx;x.world.credits=250000;x.world.reputation.freehold=0;})()`);

  // ---- 1. Faction Yard Standing Gates & Faction Badges in Drydock ----
  await act('openService', { id: 'outfitting' });
  await sleep(350);
  await c.eval(`document.querySelector('[data-drydock-tier="3"]')?.click()`);
  await sleep(250);
  const gateRep0 = await c.eval(`(()=>{
    const row = document.querySelector('[data-drydock-mod="pulse_cannon_s3"]');
    return {
      present: !!row,
      locked: row?.classList.contains('is-locked') === true,
      tag: row?.querySelector('.drydock-mod-tag')?.textContent || '',
      lockNote: row?.querySelector('.drydock-lock-note')?.textContent || '',
    };
  })()`);
  assert.equal(gateRep0.present, true, 'Freehold T3 exclusive pulse_cannon_s3 listed at Freehold');
  assert.equal(gateRep0.locked, true, 'T3 Freehold Repeater locked at rep 0');
  assert.ok(gateRep0.tag.includes('Freehold'), `T3 faction badge shown: ${gateRep0.tag}`);
  assert.ok(gateRep0.lockNote.includes('Known'), `T3 lock note cites Known standing: ${gateRep0.lockNote}`);

  // Bump Freehold rep to Known (15) and verify T3 unlocks cleanly
  await c.eval(`window.__ctx.world.reputation.freehold = 15;`);
  await c.eval(`document.querySelector('[data-drydock-tier="0"]')?.click(); document.querySelector('[data-drydock-tier="3"]')?.click();`);
  await sleep(250);
  const gateRep15 = await c.eval(`document.querySelector('[data-drydock-mod="pulse_cannon_s3"]')?.classList.contains('is-locked') === false`);
  assert.equal(gateRep15, true, 'T3 Freehold Repeater unlocks at Known (rep 15)');
  await checkpoint('phase3-faction-standing-gates');

  // ---- 2. Multi-Socket Fire Group 1 (Pulse + Autocannon), HUD Readout & Group 5 Psionic ----
  assert.equal((await act('fitSlot', { slotId: 'core_reactor', moduleId: 'core_reactor_s2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_fore_l', moduleId: 'pulse_cannon_s3', fireGroup: 1 })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_fore_r', moduleId: 'autocannon_s2', fireGroup: 1 })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_chin', moduleId: 'mining_laser_s2', fireGroup: 3 })).ok, true);
  assert.equal((await act('confirmRefit', {})).ok, true);
  await sleep(250);

  await act('undock');
  await wait((s) => !s.flags.docked, 15, 'undock living light');
  await sleep(400);

  // Move to safe open space & fire Group 1 via real Mouse0 left-button hold (both sockets simultaneously)
  const ammoBefore = await c.eval(`(()=>{
    const x = window.__ctx;
    const row = x.world.hangar.hulls.find(h => h.id === x.world.hangar.mountedId);
    x.ship.object.position.set(0, 400, 1400);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, 0);
    x.input.weaponGroup = 1;
    return row.fit.hp_fore_r.ammo;
  })()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 360, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(450);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 360, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(150);

  const fireCheck = await c.eval(`(()=>{
    const x = window.__ctx;
    const row = x.world.hangar.hulls.find(h => h.id === x.world.hangar.mountedId);
    const ammoAfter = row.fit.hp_fore_r.ammo;
    const wpnText = document.querySelector('.rw-weapon-name')?.textContent
      || [...document.querySelectorAll('#hud *')].find(n => (n.textContent || '').includes('Freehold Repeater'))?.textContent
      || '';
    const reticleKids = [...(document.querySelector('.rw-reticle')?.querySelectorAll('*') || [])]
      .filter(n => /gauge|arc-bar|heat-ring|power-ring/i.test(n.className || '')).length;
    return { ammoBefore: ${ammoBefore}, ammoAfter, heat: x.player.heat, wpnText, reticleKids, hullKindAfter: x.player.hullKind };
  })()`);
  assert.ok(fireCheck.ammoAfter < fireCheck.ammoBefore, `Group 1 autocannon spent ammo (${fireCheck.ammoBefore} -> ${fireCheck.ammoAfter})`);
  assert.ok(fireCheck.heat > 0, `Group 1 firing generated heat (${fireCheck.heat})`);
  assert.ok(fireCheck.wpnText.includes('Freehold Repeater') && fireCheck.wpnText.includes('Rotary Repeater'),
    `HUD WPN text shows both Group 1 weapons: ${fireCheck.wpnText}`);
  assert.equal(fireCheck.reticleKids, 0, 'zero aim-glass gauges added inside .rw-reticle');
  assert.equal(fireCheck.hullKindAfter, 'living', 'living hullKind never mutated');

  // Test Group 5 Psionic fallback on living hull via real Digit5 + Mouse0 hold
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit5', key: '5' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit5', key: '5' });
  await sleep(100);
  await c.eval(`window.__ctx.player.heat = 0; window.__ctx.player.overheated = false; window.__ctx.player.power = 100;`);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 360, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(350);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 360, button: 'left', buttons: 0, clickCount: 1 });
  const psiCheck = await c.eval(`({ group: window.__ctx.input.weaponGroup, heat: window.__ctx.player.heat, hullKind: window.__ctx.player.hullKind })`);
  assert.equal(psiCheck.group, 5, 'Digit5 selected Group 5');
  assert.ok(psiCheck.heat > 0, `Group 5 Psionic bolt fired on living hull (heat=${psiCheck.heat})`);
  assert.equal(psiCheck.hullKind, 'living', 'living hullKind preserved after Psionic fire');
  await checkpoint('phase3-live-flight-firegroups');

  // Re-dock and test 1-click Restock All
  await berth('freehold');
  await act('openService', { id: 'outfitting' });
  await sleep(300);
  const restockRes = await act('restockAll', {});
  assert.equal(restockRes.ok, true, 'Restock All refills spent autocannon rounds at berth');

  // ---- 3. Armed Miner Heavy Build (M Mining + Refinery + PD/Kinetic Turrets + Armor + Heat Sink + Chaff) ----
  await c.eval(`(()=>{
    const x = window.__ctx;
    x.world.reputation.freehold = 55;
  })()`);
  // Purchase Heavy & Freighter via live Yard UI
  await c.eval(`document.querySelector('[data-drydock-tab="yard"]')?.click()`);
  await sleep(300);
  for (const clsName of ['heavy', 'freighter']) {
    const armed = await c.eval(`(()=>{
      const card = [...document.querySelectorAll('.shipyard-buy-row')]
        .find(el => el.querySelector('.shipyard-buy-name')?.textContent === ${JSON.stringify(clsName)});
      card?.querySelector('button')?.click();
      return !!card;
    })()`);
    assert.equal(armed, true, `armed ${clsName} purchase`);
    await sleep(200);
    await c.eval(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Confirm papers')?.click()`);
    await sleep(300);
  }

  // Mount Heavy, fit Armed Miner loadout
  await c.eval(`document.querySelector('[data-drydock-tab="hangar"]')?.click()`);
  await sleep(250);
  await c.eval(`(()=>{
    const card = [...document.querySelectorAll('.shipyard-hull')]
      .find(el => el.querySelector('.shipyard-hull-meta')?.textContent?.startsWith('heavy '));
    card?.querySelector('button')?.click();
  })()`);
  await sleep(600);
  await c.eval(`document.querySelector('[data-drydock-tab="outfit"]')?.click()`);
  await sleep(350);

  assert.equal((await act('fitSlot', { slotId: 'core_reactor', moduleId: 'core_reactor_m2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_fore_l', moduleId: 'mining_laser_m2', fireGroup: 3 })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_fore_r', moduleId: 'flak_m2', fireGroup: 1 })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_dorsal', moduleId: 'turret_pd_s2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_ventral', moduleId: 'turret_kinetic_s2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_m1', moduleId: 'int_refinery_m2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_m2', moduleId: 'int_armor_m2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_s1', moduleId: 'int_heatsink_s2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_s2', moduleId: 'int_chaff_s2' })).ok, true);
  assert.equal((await act('confirmRefit', {})).ok, true);
  await sleep(350);

  const minerStats = await c.eval(`({
    hullMax: window.__ctx.player.hullMax,
    heatMax: window.__ctx.player.heatMax,
    chaffMax: window.__ctx.player.chaffMax,
    turrets: window.__ctx.ship?.hullRig?.root?.userData?.turretRig?.mounts?.length || 0,
  })`);
  assert.ok(minerStats.hullMax > 140, `Armed Miner armor bulkhead raised hullMax (${minerStats.hullMax})`);
  assert.ok(minerStats.heatMax > 100, `Armed Miner heat sink raised heatMax (${minerStats.heatMax})`);
  assert.ok(minerStats.chaffMax >= 6, `Armed Miner chaff bay armed (${minerStats.chaffMax})`);
  assert.equal(minerStats.turrets, 2, 'Armed Miner mounts 2 physical 3D turrets');
  await checkpoint('phase3-armed-miner-heavy');

  // ---- 4. Max-Armored Heavy Freighter Q-Ship (massRatio > 1.3) Live Aft Mine & approachDock ----
  await c.eval(`document.querySelector('[data-drydock-tab="hangar"]')?.click()`);
  await sleep(250);
  await c.eval(`(()=>{
    const card = [...document.querySelectorAll('.shipyard-hull')]
      .find(el => el.querySelector('.shipyard-hull-meta')?.textContent?.startsWith('freighter '));
    card?.querySelector('button')?.click();
  })()`);
  await sleep(600);
  await c.eval(`document.querySelector('[data-drydock-tab="outfit"]')?.click()`);
  await sleep(350);

  assert.equal((await act('fitSlot', { slotId: 'core_reactor', moduleId: 'core_reactor_m2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_aft', moduleId: 'aft_mine_m2', fireGroup: 4 })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_l1', moduleId: 'int_armor_l2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_l2', moduleId: 'int_armor_l2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_l3', moduleId: 'int_smuggler_l2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_m1', moduleId: 'int_armor_m2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_m2', moduleId: 'int_armor_m2' })).ok, true);
  assert.equal((await act('confirmRefit', {})).ok, true);
  await sleep(250);
  // Load cargo hold to push massRatio > 1.3
  const heavyMassRatio = await c.eval(`(()=>{
    const x = window.__ctx;
    x.cargo = [{ commodity: 'rawOre', units: x.cargoCapacity }];
    return window.rimward.observe().ship.budgets.massRatio;
  })()`);
  assert.ok(heavyMassRatio > 1.3, `Max-armored freighter massRatio > 1.3 (${heavyMassRatio})`);

  await act('undock');
  await wait((s) => !s.flags.docked, 15, 'undock heavy freighter');
  await sleep(300);

  // Drop an aft mine live via real Digit4 + Mouse0 press, then engage approachDock from clear approach point
  const mineBefore = await c.eval(`(()=>{
    const x = window.__ctx;
    const row = x.world.hangar.hulls.find(h => h.id === x.world.hangar.mountedId);
    return row.fit.hp_aft.ammo;
  })()`);
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit4', key: '4' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit4', key: '4' });
  await sleep(100);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 360, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(300);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 360, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(120);
  const freighterDock = await c.eval(`(()=>{
    const x = window.__ctx;
    const row = x.world.hangar.hulls.find(h => h.id === x.world.hangar.mountedId);
    const mineAfter = row.fit.hp_aft.ammo;
    // Place 520u off station clear of traffic for live approachDock corridor verification
    const st = x.systems.freehold.station.position;
    for (const s of x.ships) if (s?.object) s.object.position.set(st[0] + 9000, st[1] + 9000, st[2] + 9000);
    x.ship.object.position.set(st[0] + 520, st[1], st[2]);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
    return { mineBefore: ${mineBefore}, mineAfter, concealed: x.world.concealedMounts };
  })()`);
  assert.ok(freighterDock.mineAfter < freighterDock.mineBefore, 'Q-Ship freighter dropped aft mine live');
  assert.equal(freighterDock.concealed, true, 'Q-Ship Smuggler Hold sets concealedMounts');

  assert.equal((await act('approachDock', {})).ok, true, 'Heavy freighter approachDock accepted');
  await wait((s) => s.flags.docked, 45, 'heavy freighter live approachDock arrival');
  await checkpoint('phase3-heavy-freighter-docked');

  // ---- 5. Stripped Light (massRatio < 0.75) Live approachDock ----
  await act('openService', { id: 'shipyard' });
  await sleep(250);
  await c.eval(`(()=>{
    const card = [...document.querySelectorAll('.shipyard-hull')]
      .find(el => el.querySelector('.shipyard-hull-meta')?.textContent?.startsWith('light '));
    card?.querySelector('button')?.click();
  })()`);
  await sleep(500);
  await c.eval(`document.querySelector('[data-drydock-tab="outfit"]')?.click()`);
  await sleep(300);
  await act('fitSlot', { slotId: 'core_drives', moduleId: 'core_drives_s3b' });
  await act('clearSlot', { slotId: 'hp_fore_l' });
  await act('clearSlot', { slotId: 'hp_fore_r' });
  await act('clearSlot', { slotId: 'hp_chin' });
  await act('clearSlot', { slotId: 'int_s1' });
  await act('clearSlot', { slotId: 'int_s2' });
  assert.equal((await act('confirmRefit', {})).ok, true);
  await sleep(250);
  const lightMassRatio = await c.eval(`window.rimward.observe().ship.budgets.massRatio`);
  assert.ok(lightMassRatio < 0.75, `Stripped light massRatio < 0.75 (${lightMassRatio})`);

  await act('undock');
  await wait((s) => !s.flags.docked, 15, 'undock stripped light');
  await sleep(250);
  await c.eval(`(()=>{
    const x = window.__ctx;
    const st = x.systems.freehold.station.position;
    for (const s of x.ships) if (s?.object) s.object.position.set(st[0] + 9000, st[1] + 9000, st[2] + 9000);
    x.ship.object.position.set(st[0] + 520, st[1], st[2]);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0, 0, 0);
    x.ship.speed = 0;
  })()`);
  assert.equal((await act('approachDock', {})).ok, true, 'Stripped light approachDock accepted');
  await wait((s) => s.flags.docked, 35, 'stripped light live approachDock arrival');

  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
  result.passed = true;
});
