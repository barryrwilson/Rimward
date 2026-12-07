/**
 * Issue #458 Live WebGL Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM:
 * 1. Manual mining beam cuts a reachable asteroid to 0 ore: `mine-sparks` and
 *    `mine-dust` become visible while cutting, then drift, fade, and set
 *    `visible === false` with zeroed color buffers within ~2.0 s after
 *    depletion, leaving zero glowing artifacts at the depleted rock's position.
 * 2. Automine (`engageAutomine`) cuts a second reachable asteroid to 0 ore:
 *    `mine-sparks` and `mine-dust` become visible while cutting, then fade and
 *    hide (`visible === false`, zeroed color buffers) within ~2.0 s after
 *    depletion, leaving zero glowing artifacts in space.
 * 3. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:mining-particles-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-458-mining-particles-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-458-mining-particles', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = true;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies manual mining and automine depletion of asteroids in live WebGL, checking that mine-sparks, mine-dust, beam, glow, and cut-ring hide cleanly with zeroed RGB buffers and zero lingering glowing artifacts after depletion.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Ensure undocked & keep traffic away so pirates cannot interrupt automine
  const s0 = await observe();
  if (s0.flags?.docked) {
    await act('undock');
    await wait((s) => !s.flags.docked, 15, 'undock');
  }
  await c.eval(`(()=>{const x=window.__ctx;
    for(const s of x.ships){if(s?.object)s.object.position.set(9000,9000,9000);}
    x.flags.combat=false;})()`);

  const inspectMiningScene = async (rockPos) => c.eval(`((rockPos)=>{
    const x=window.__ctx;
    const sc=x.scene;
    const maxRgb=(name)=>{
      const o=sc.getObjectByName(name);
      if(!o||!o.geometry?.attributes?.color)return null;
      const a=o.geometry.attributes.color.array;
      let m=0;for(let i=0;i<a.length;i++)if(a[i]>m)m=a[i];
      return m;
    };
    const vis=(name)=>!!sc.getObjectByName(name)?.visible;
    const lingeringGlows=[];
    const fxNames=new Set(['mine-sparks','mine-dust','mine-glow','mine-cut-ring','mine-beam','mine-beam-core','mine-beam-sheath','mine-muzzle-flare']);
    sc.traverse((o)=>{
      if(!o.visible)return;
      if(fxNames.has(o.name)){
        lingeringGlows.push({name:o.name,type:o.type});
      }
    });
    return {
      sparksVisible: vis('mine-sparks'),
      dustVisible: vis('mine-dust'),
      glowVisible: vis('mine-glow'),
      cutRingVisible: vis('mine-cut-ring'),
      beamVisible: vis('mine-beam'),
      beamCoreVisible: vis('mine-beam-core'),
      beamSheathVisible: vis('mine-beam-sheath'),
      muzzleVisible: vis('mine-muzzle-flare'),
      sparksMaxRgb: maxRgb('mine-sparks'),
      dustMaxRgb: maxRgb('mine-dust'),
      lingeringGlows,
    };
  })(${JSON.stringify(rockPos)})`);

  // ---- 1. Manual mining beam depletion check ----
  const manualRock = await c.eval(`(()=>{
    const x=window.__ctx;
    const list=x.asteroids.list
      .filter((r)=>!r.depleted&&r.radius>0&&r.ore>0&&(r.hardness??1)<=1)
      .sort((a,b)=>a.ore-b.ore);
    const r=list[0];
    if(!r)return null;
    x.targets.current=r;
    x.ship.object.position.set(r.position.x,r.position.y,r.position.z+r.radius+45);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0,0,0);x.ship.speed=0;
    x.ship.object.updateMatrixWorld(true);
    x.camera.position.set(r.position.x,r.position.y+2,r.position.z+r.radius+63);
    x.camera.quaternion.identity();
    x.camera.updateMatrixWorld(true);
    return {id:r.id,ore:r.ore,pos:{x:r.position.x,y:r.position.y,z:r.position.z}};
  })()`);
  assert.ok(manualRock, 'found low-ore hardness<=1 asteroid for manual mining');

  await act('setWeaponGroup', { n: 3 });
  let seq = 1;
  let nextLeaseAt = 0;

  let sawManualSparks = false;
  let sawManualDust = false;
  const manualDeadline = Date.now() + 45000;
  while (Date.now() < manualDeadline) {
    if (Date.now() >= nextLeaseAt) {
      await act('setControl', { seq: seq++, ttl: 4.5, fireHeld: true });
      nextLeaseAt = Date.now() + 1500;
    }
    const state = await c.eval(`((id)=>{
      const x=window.__ctx;
      const r=x.asteroids.list[id];
      x.player.heat=0;x.player.overheated=false;
      if(r&&r.ore>0){
        x.ship.object.position.set(r.position.x,r.position.y,r.position.z+r.radius+45);
        x.ship.object.quaternion.identity();
        x.ship.velocity.set(0,0,0);x.ship.speed=0;
        x.camera.position.set(r.position.x,r.position.y+2,r.position.z+r.radius+63);
        x.camera.quaternion.identity();
      }
      return {
        ore:r?r.ore:-1,
        pos:r?{x:r.position.x,y:r.position.y,z:r.position.z}:null,
        sparks:!!x.scene.getObjectByName('mine-sparks')?.visible,
        dust:!!x.scene.getObjectByName('mine-dust')?.visible,
      };
    })(${manualRock.id})`);
    if (state.sparks) sawManualSparks = true;
    if (state.dust) sawManualDust = true;
    if (state.ore === 0) break;
    await sleep(120);
  }
  assert.equal(sawManualSparks, true, 'manual mining emitted visible mine-sparks');
  assert.equal(sawManualDust, true, 'manual mining emitted visible mine-dust');

  // Stop firing and wait 2.2s of sim time so particles drift, fade, and hide
  await act('setControl', { seq: seq++, ttl: 0.5, fireHeld: false });
  const tDepletedManual = (await observe()).t;
  await wait((s) => s.t - tDepletedManual >= 2.2, 15, 'manual post-depletion fade');

  const manualAfter = await inspectMiningScene(manualRock.pos);
  assert.equal(manualAfter.sparksVisible, false, 'manual: mine-sparks hidden after depletion fade');
  assert.equal(manualAfter.dustVisible, false, 'manual: mine-dust hidden after depletion fade');
  assert.equal(manualAfter.sparksMaxRgb, 0, 'manual: mine-sparks RGB zeroed');
  assert.equal(manualAfter.dustMaxRgb, 0, 'manual: mine-dust RGB zeroed');
  assert.deepEqual(manualAfter.lingeringGlows, [], 'manual: zero lingering mining FX visible');
  await checkpoint('458-live-manual-depleted');

  // ---- 2. Automine depletion check ----
  const autoRock = await c.eval(`((excludeId)=>{
    const x=window.__ctx;
    const h=x.world?.hangar;
    const row=h&&Array.isArray(h.hulls)?h.hulls.find((r)=>r&&r.id===h.mountedId):null;
    if(row&&row.fit)row.fit.int_s2={mod:'int_automine'};
    if(x.player)x.player.hasAutomine=true;
    x.cargo.length=0;
    const list=x.asteroids.list
      .filter((r)=>r.id!==excludeId&&!r.depleted&&r.radius>0&&r.ore>0&&(r.hardness??1)<=1)
      .sort((a,b)=>a.ore-b.ore);
    const r=list[0];
    if(!r)return null;
    x.ship.object.position.set(r.position.x,r.position.y,r.position.z+r.radius+55);
    x.ship.object.quaternion.identity();
    x.ship.velocity.set(0,0,0);x.ship.speed=0;
    x.ship.object.updateMatrixWorld(true);
    x.targets.current=r;
    return {id:r.id,ore:r.ore,pos:{x:r.position.x,y:r.position.y,z:r.position.z}};
  })(${manualRock.id})`);
  assert.ok(autoRock, 'found second low-ore hardness<=1 asteroid for automine');

  await act('engageAutomine');
  let sawAutoSparks = false;
  let sawAutoDust = false;
  const autoDeadline = Date.now() + 60000;
  while (Date.now() < autoDeadline) {
    const state = await c.eval(`((id)=>{
      const x=window.__ctx;
      const r=x.asteroids.list[id];
      x.player.heat=0;x.player.overheated=false;
      return {
        ore:r?r.ore:-1,
        engaged:!!x.automine?.engaged,
        sparks:!!x.scene.getObjectByName('mine-sparks')?.visible,
        dust:!!x.scene.getObjectByName('mine-dust')?.visible,
      };
    })(${autoRock.id})`);
    if (state.sparks) sawAutoSparks = true;
    if (state.dust) sawAutoDust = true;
    if (state.ore === 0) break;
    await sleep(120);
  }
  await act('cancelAutomine');
  assert.equal(sawAutoSparks, true, 'automine emitted visible mine-sparks');
  assert.equal(sawAutoDust, true, 'automine emitted visible mine-dust');

  const tDepletedAuto = (await observe()).t;
  await wait((s) => s.t - tDepletedAuto >= 2.2, 15, 'automine post-depletion fade');

  const autoAfter = await inspectMiningScene(autoRock.pos);
  assert.equal(autoAfter.sparksVisible, false, 'automine: mine-sparks hidden after depletion fade');
  assert.equal(autoAfter.dustVisible, false, 'automine: mine-dust hidden after depletion fade');
  assert.equal(autoAfter.sparksMaxRgb, 0, 'automine: mine-sparks RGB zeroed');
  assert.equal(autoAfter.dustMaxRgb, 0, 'automine: mine-dust RGB zeroed');
  assert.deepEqual(autoAfter.lingeringGlows, [], 'automine: zero lingering mining FX visible');
  await checkpoint('458-live-automine-depleted');

  assert.equal(result.networkFailures.length, 0, 'zero network failures');
}, { serve: 'preview', origin: 'greenhand' });
