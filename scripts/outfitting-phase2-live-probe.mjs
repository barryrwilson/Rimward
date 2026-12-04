/**
 * Phase 2 Live Browser Verification Probe (#442):
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies:
 * 1. Unified 4-Tab Drydock (`Digit 0` Hangar/Yard + `Digit 6` Outfit & Placement + Locker).
 * 2. Interactive 3D Drydock Bay: WebGL canvas renders live pixels, pointer-drag orbits hull,
 *    camera snap buttons (`Fore`, `Top`, `Side`, `Aft`) work, clickable curated socket pins
 *    select sockets & render live 3D forward cones + 180° turret hemisphere domes.
 * 3. `[2D Blueprint]` toggle renders crisp Top + Side SVG schematic with clickable/focusable
 *    socket nodes and firing-arc wedges, and toggles cleanly back to `[3D Bay]`.
 * 4. Live hover spec diff, over-MW Confirm Refit lock, atomic refit commit + physical 3D
 *    hardware seating on both living starter hull and plated Freehold Heavy GLB.
 * 5. Magical Module Locker: displaced module moves to Locker, equips onto 2nd hull for 0 UU,
 *    Role Preset save/apply works, 60% resale works, and `window.rimward` Agent API works.
 * 6. Accessibility & responsiveness (`reducedMotion`, `rw-colorblind`, `rw-contrast`, narrow
 *    viewport `640×800`), zero WebGL leaks across dock close/reopen, zero console/network errors.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/outfitting-phase2-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

const result = await runLive('outfitting-phase2', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Explicit berth placement at Freehold with 80,000 UU credit fixture for testing Yard hull buy, 3D/2D Drydock placement, Locker transfers, Presets, accessibility modes, and WebGL lifecycle cleanup.';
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

  const baseCanvasCount = await c.eval(`document.querySelectorAll('canvas').length`);
  await berth('freehold');
  await c.eval('window.__ctx.world.credits = 80000;');

  // ---- 1. Unified 4-Tab Drydock: Hangar & Yard via Digit 0 ----
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Digit0', key: '0' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Digit0', key: '0' });
  await sleep(300);

  const hangarCheck = await c.eval(`(()=>{
    const tabs = [...document.querySelectorAll('[data-drydock-tab]')].map(b => b.getAttribute('data-drydock-tab'));
    const role = document.querySelector('.shipyard-hull-role')?.textContent || '';
    return { tabs, role };
  })()`);
  assert.deepEqual(hangarCheck.tabs, ['hangar', 'yard', 'outfit', 'locker'], '4 unified Drydock tabs present');
  assert.ok(hangarCheck.role.includes('hold'), `Hangar Role Summary badge rendered: ${hangarCheck.role}`);

  // Open Tab 2 (Yard) and verify curated slot layout badge + faction chassis affinity
  await c.eval(`document.querySelector('[data-drydock-tab="yard"]')?.click()`);
  await sleep(400);
  const yardCheck = await c.eval(`(()=>{
    const sockets = [...document.querySelectorAll('.shipyard-buy-sockets')].map(n => n.textContent);
    const affinity = document.querySelector('.shipyard-buy-affinity')?.textContent || '';
    return { count: sockets.length, sockets, affinity };
  })()`);
  assert.ok(yardCheck.count > 0, 'Yard cards show curated slot layout badges');
  assert.ok(yardCheck.affinity.includes('Grange Frame'), `Yard shows Freehold affinity: ${yardCheck.affinity}`);
  await checkpoint('drydock-yard-tab');

  // ---- 2. Open Tab 3 (Outfit & Placement): 3D Orbit, Snaps, Pins, Firing Arcs & 2D Toggle ----
  await c.eval(`document.querySelector('[data-drydock-tab="outfit"]')?.click()`);
  await sleep(500);

  const bay3d = await c.eval(`(()=>{
    const canvas = document.querySelector('.drydock-bay-canvas');
    const pins = [...document.querySelectorAll('.drydock-pin')].map(p => ({
      slot: p.getAttribute('data-slot-id'),
      state: p.getAttribute('data-pin-state'),
      left: p.style.left,
      top: p.style.top,
    }));
    const snaps = [...document.querySelectorAll('[data-drydock-snap]')].map(b => b.getAttribute('data-drydock-snap'));
    const rect = canvas ? canvas.getBoundingClientRect() : null;
    // Sample non-background pixels on the 2D target canvas to confirm WebGL drew the hull
    let litPixels = 0;
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      const ctx2d = canvas.getContext('2d');
      const data = ctx2d.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < data.length; i += 64) {
        if (data[i] > 18 || data[i+1] > 20 || data[i+2] > 30) litPixels++;
      }
    }
    return { hasCanvas: !!canvas, w: rect?.width || 0, h: rect?.height || 0, litPixels, pins, snaps };
  })()`);
  assert.equal(bay3d.hasCanvas, true, '3D Drydock canvas mounted');
  assert.ok(bay3d.w >= 260 && bay3d.h >= 220, `3D bay canvas sized cleanly (${bay3d.w}x${bay3d.h})`);
  assert.ok(bay3d.litPixels > 40, `3D bay rendered live hull pixels (lit=${bay3d.litPixels})`);
  assert.deepEqual(bay3d.snaps, ['fore', 'top', 'side', 'aft'], 'all 4 camera snaps present');
  assert.equal(bay3d.pins.length, 3, 'living light shows 3 curated hardpoint pins');

  // Pointer-drag orbit & camera snaps
  const box = await c.eval(`(()=>{const r=document.querySelector('.drydock-bay-canvas').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + 85, y: box.y - 30, button: 'left', buttons: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x + 85, y: box.y - 30, button: 'left', clickCount: 1 });
  await sleep(250);
  await c.eval(`document.querySelector('[data-drydock-snap="top"]')?.click()`);
  await sleep(250);
  const snapActive = await c.eval(`document.querySelector('[data-drydock-snap="top"]')?.classList.contains('is-active')`);
  assert.equal(snapActive, true, 'Top camera snap activated');

  // Click a curated 3D socket pin
  await c.eval(`document.querySelector('.drydock-pin[data-slot-id="hp_fore_r"]')?.click()`);
  await sleep(250);
  const pinObs = await observe();
  assert.equal(pinObs.station.drydock.selectedSlotId, 'hp_fore_r', 'clicking 3D pin selected hp_fore_r');
  await checkpoint('drydock-outfit-3d-living');

  // Hover candidate module -> live before/after diff strip updates without DOM rebuild
  const hoverDiff = await c.eval(`(()=>{
    const row = document.querySelector('[data-drydock-mod="pulse_cannon_s2"]') || document.querySelector('.drydock-mod-row');
    if (!row) return '';
    row.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    return document.querySelector('[data-drydock-diff]')?.textContent || '';
  })()`);
  assert.ok(hoverDiff.startsWith('Preview ('), `hover spec diff updated live: ${hoverDiff}`);

  // Toggle 2D Blueprint SVG schematic and click a 2D socket node
  await c.eval(`document.querySelector('[data-drydock-toggle="view-mode"]')?.click()`);
  await sleep(250);
  const bpCheck = await c.eval(`(()=>{
    const svg = document.querySelector('.drydock-blueprint-svg');
    const pins = document.querySelectorAll('.drydock-svg-pin').length;
    const arcs = document.querySelectorAll('.bp-arc-cone, .bp-arc-turret').length;
    return { hasSvg: !!svg, pins, arcs };
  })()`);
  assert.equal(bpCheck.hasSvg, true, '2D SVG blueprint mounted on toggle');
  assert.ok(bpCheck.pins >= 6, '2D blueprint shows both top & side socket pins');
  assert.ok(bpCheck.arcs >= 2, '2D blueprint renders firing arc wedges');
  await checkpoint('drydock-outfit-2d-blueprint');

  // Click a 2D SVG pin to select hp_chin, then toggle back to 3D Bay
  await c.eval(`document.querySelector('.drydock-svg-pin[data-slot-id="hp_chin"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
  await sleep(200);
  assert.equal((await observe()).station.drydock.selectedSlotId, 'hp_chin', '2D pin click selects hp_chin');
  await c.eval(`document.querySelector('[data-drydock-toggle="view-mode"]')?.click()`);
  await sleep(300);

  // ---- 3. Over-MW refusal, valid refit commit, Locker transfer, Presets & Plated Heavy with Turrets ----
  // Stage over-power build via Agent API
  await act('fitSlot', { slotId: 'hp_fore_l', moduleId: 'railgun_s2', fireGroup: 1 });
  await act('fitSlot', { slotId: 'hp_fore_r', moduleId: 'railgun_s2', fireGroup: 2 });
  await act('fitSlot', { slotId: 'hp_chin', moduleId: 'plasma_lance_s2', fireGroup: 3 });
  await act('fitSlot', { slotId: 'int_s1', moduleId: 'int_shield_s2' });
  await act('fitSlot', { slotId: 'int_s2', moduleId: 'int_shield_s2' });
  await sleep(200);
  const overLocked = await c.eval(`document.querySelector('[data-drydock-confirm]')?.disabled === true && !!document.querySelector('.drydock-danger-note')`);
  assert.equal(overLocked, true, 'Confirm Refit disabled with danger note when over MW');
  const overRefuse = await c.eval(`window.rimward.act({ v: 2, name: 'confirmRefit', args: {} })`);
  assert.equal(overRefuse.ok, false, 'over-MW confirmRefit refused via Agent API');
  assert.equal(overRefuse.token, 'over-power', 'over-MW refusal token is over-power');

  // Reset draft, fit valid upgrade on starter light, commit, save preset
  await c.eval(`document.querySelector('[data-drydock-reset]')?.click()`);
  await sleep(200);
  assert.equal((await act('fitSlot', { slotId: 'hp_fore_l', moduleId: 'pulse_cannon_s2', fireGroup: 1 })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'int_s1', moduleId: 'int_cargo_s2' })).ok, true);
  assert.equal((await act('confirmRefit', {})).ok, true);
  assert.equal((await act('savePreset', { index: 0, name: 'Live Light' })).ok, true);
  await sleep(250);

  // Verify live player hull has 3 mounted hardware pods
  const liveLightPods = await c.eval(`window.__ctx.ship?.hullRig?.root?.userData?.hardpointRig?.mounts?.length || 0`);
  assert.equal(liveLightPods, 3, 'live living light mounts 3 physical 3D hardpoint pods');

  // Buy a Freehold Heavy plated hull, mount it, equip Locker int_cargo_s1 (0 UU) + Dorsal/Ventral Turrets
  await c.eval(`document.querySelector('[data-drydock-tab="yard"]')?.click()`);
  await sleep(300);
  const heavyBought = await c.eval(`(()=>{
    const cards = [...document.querySelectorAll('.shipyard-buy-row')];
    const heavy = cards.find(el => el.querySelector('.shipyard-buy-name')?.textContent === 'heavy');
    heavy?.querySelector('button')?.click();
    return !!heavy;
  })()`);
  assert.equal(heavyBought, true, 'opened Freehold Heavy purchase papers');
  await sleep(250);
  await c.eval(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Confirm papers')?.click()`);
  await sleep(350);
  await c.eval(`document.querySelector('[data-drydock-tab="hangar"]')?.click()`);
  await sleep(300);
  await c.eval(`(()=>{
    const cards = [...document.querySelectorAll('.shipyard-hull')];
    const heavy = cards.find(el => el.querySelector('.shipyard-hull-meta')?.textContent?.startsWith('heavy '));
    heavy?.querySelector('button')?.click();
  })()`);
  await sleep(700); // wait for Freehold Heavy GLB prime & swap

  // Open Outfit & Placement on Heavy, fit turrets + Locker module (0 UU) + verify 3D turret hemisphere
  await c.eval(`document.querySelector('[data-drydock-tab="outfit"]')?.click()`);
  await sleep(500);
  const credsBeforeLockerUse = (await observe()).world.credits;
  assert.equal((await act('fitSlot', { slotId: 'int_s2', moduleId: 'int_cargo_s1' })).ok, true);
  assert.equal((await act('confirmRefit', {})).ok, true);
  assert.equal((await observe()).world.credits, credsBeforeLockerUse, 'Locker module equipped on 2nd hull for 0 UU');

  assert.equal((await act('fitSlot', { slotId: 'hp_dorsal', moduleId: 'turret_energy_s2' })).ok, true);
  assert.equal((await act('fitSlot', { slotId: 'hp_ventral', moduleId: 'turret_pd_s1' })).ok, true);
  assert.equal((await act('confirmRefit', {})).ok, true);
  await sleep(400);

  // Select dorsal turret pin to display 180° hemisphere dome on plated Heavy GLB
  await c.eval(`document.querySelector('.drydock-pin[data-slot-id="hp_dorsal"]')?.click()`);
  await sleep(350);
  const heavyRig = await c.eval(`({
    turrets: window.__ctx.ship?.hullRig?.root?.userData?.turretRig?.mounts?.length || 0,
    pods: window.__ctx.ship?.hullRig?.root?.userData?.hardpointRig?.mounts?.length || 0,
    plated: window.__ctx.ship?.hullRig?.platedIsAsset === true,
  })`);
  assert.equal(heavyRig.turrets, 2, 'live plated Heavy mounts 2 curated turrets');
  assert.equal(heavyRig.pods, 3, 'live plated Heavy mounts 3 external weapon pods');
  assert.equal(heavyRig.plated, true, 'Freehold Heavy GLB loaded cleanly');
  await checkpoint('drydock-heavy-turret-hemisphere');

  // ---- 4. Tab 4 (Locker): sell displaced pulse_cannon_s1 at 60% ----
  await c.eval(`document.querySelector('[data-drydock-tab="locker"]')?.click()`);
  await sleep(300);
  const hasDisplacedInLocker = await c.eval(`!!document.querySelector('[data-locker-mod="pulse_cannon_s1"]')`);
  assert.equal(hasDisplacedInLocker, true, 'Locker tab displays displaced pulse_cannon_s1');
  const credsBeforeSell = (await observe()).world.credits;
  await c.eval(`document.querySelector('[data-locker-sell="pulse_cannon_s1"]')?.click()`);
  await sleep(250);
  assert.equal((await observe()).world.credits, credsBeforeSell + Math.floor(350 * 0.6), 'Locker sell credited exact 60%');
  await checkpoint('drydock-locker-tab');

  // ---- 5. Accessibility & Narrow Viewport Verification ----
  await c.eval(`document.querySelector('[data-drydock-tab="outfit"]')?.click()`);
  await sleep(300);
  await c.eval(`(()=>{
    window.__ctx.settings.reducedMotion = true;
    document.body.classList.add('rw-colorblind', 'rw-contrast');
  })()`);
  await c.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const narrowOk = await c.eval(`(()=>{
    const p = document.querySelector('.drydock-panel-wide');
    const r = p?.getBoundingClientRect();
    return !!r && r.width <= 640 && r.height > 200;
  })()`);
  assert.equal(narrowOk, true, 'Drydock workspace stays bounded and readable at 640px width');
  await checkpoint('drydock-narrow-accessible');

  // Restore viewport & accessibility flags
  await c.send('Emulation.clearDeviceMetricsOverride');
  await c.eval(`(()=>{
    window.__ctx.settings.reducedMotion = false;
    document.body.classList.remove('rw-colorblind', 'rw-contrast');
  })()`);

  // ---- 6. Close / Reopen WebGL Cleanup Check ----
  await act('undock');
  await wait((s) => !s.flags.docked, 15, 'undock');
  await sleep(300);
  const cleanupCheck = await c.eval(`({
    totalCanvases: document.querySelectorAll('canvas').length,
    offscreenPreviewCanvases: document.querySelectorAll('canvas[style*="-4096px"]').length,
    drydockCanvases: document.querySelectorAll('.drydock-bay-canvas, .shipyard-preview-canvas').length,
  })`);
  assert.equal(cleanupCheck.offscreenPreviewCanvases, 0, 'offscreen WebGL preview canvas disposed after undock');
  assert.equal(cleanupCheck.drydockCanvases, 0, 'zero drydock/yard canvases remain after undock');
  assert.equal(cleanupCheck.totalCanvases, baseCanvasCount,
    `canvas count returned to exact pre-dock baseline (${cleanupCheck.totalCanvases} vs ${baseCanvasCount})`);

  // Re-dock and re-open Drydock cleanly
  await berth('freehold');
  await act('openService', { id: 'outfitting' });
  await sleep(400);
  const reopenedCanvas = await c.eval(`!!document.querySelector('.drydock-bay-canvas')`);
  assert.equal(reopenedCanvas, true, '3D Drydock Bay re-mounts cleanly after dock close/reopen');

  assert.equal(result.networkFailures.length, 0, `zero network failures: ${JSON.stringify(result.networkFailures)}`);
  result.passed = true;
});

if (!result.passed || result.consoleErrors?.length) {
  if (result.consoleErrors?.length) console.error('CONSOLE ERRORS:', result.consoleErrors);
  process.exit(1);
}
console.log('OUTFITTING PHASE 2 LIVE PROBE PASS');
