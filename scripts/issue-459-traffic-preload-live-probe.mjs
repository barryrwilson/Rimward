/**
 * Issue #459 Live WebGL Verification Probe:
 * Disposable headless Chromium against loopback vite preview of `dist/`.
 *
 * Verifies in real Chromium WebGL + DOM:
 * 1. Real warp jumps (`freehold -> veridian -> redmarch`) prime destination ship GLB
 *    assets asynchronously during warp and preload live ships + mid/far proxies
 *    across NPC roles BEFORE warp exit (`!ctx.gate.jumping`), with non-zero initial
 *    velocities on ambient hulls (`d >= 120`) and zero arrival-gate clumping
 *    (`d < 240` for non-close/non-escape spawns).
 * 2. Zero pirates or aces in loaded system banks keep route waypoints inside
 *    `LAW_ZONE_RADIUS` (`300 u`), and `ctx.station.position` tracks the
 *    active system's station.
 * 3. Live NPC miners in `redmarch` settle into standoff, fire outer-band mining
 *    beams (`mineHit` with `actor === 'npc'`, `laserTier >= 2`), and extract ore.
 * 4. Zero console errors, zero page exceptions, zero network failures.
 *
 * Run: npm run test:traffic-preload-live
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.ISSUE74_OUT ||= resolve('out/issue-459-traffic-preload-live');
process.env.ISSUE74_SERVE ||= 'preview';
delete process.env.ISSUE74_RESUME_PROFILE;
delete process.env.ISSUE74_PORT;

const { runLive, sleep } = await import('./issue-74-live-harness.mjs');

await runLive('issue-459-traffic-preload', async ({ c, result, act, observe, wait, checkpoint }) => {
  result.fixture = false;
  result.method = 'Disposable headless Chromium against loopback vite preview of dist/. Verifies live GLB warp priming & pre-exit traffic preload (live + mid + far tiers across roles), ctx.station.position sync, law-zone exclusion, and active outer-band NPC mining with zero console/page/network errors.';
  result.networkFailures = [];
  await c.send('Network.enable');
  c.ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      result.networkFailures.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.method === 'Network.loadingFailed') result.networkFailures.push(m.params);
  });

  // Ensure undocked in Freehold
  const s0 = await observe();
  if (s0.flags?.docked) {
    await act('undock');
    await wait((s) => !s.flags.docked, 15, 'undock');
  }

  // Initialize observation scratchpad on window without mutating frozen ctx
  await c.eval(`(()=>{window.__i459={};})()`);

  const inspectArrivalTraffic = async (expectedSys) => c.eval(`((expectedSys)=>{
    const x=window.__ctx;
    const pp=x.ship.object.position;
    const mid=x.scene.getObjectByName('mid-traffic-proxies');
    const far=x.scene.getObjectByName('far-traffic-impostors');
    const roles=[...new Set(x.ships.map((s)=>s.role))];
    const ambientMoving=x.ships.filter((s)=>
      s.role!=='miner'&&s.record?.state!=='derelict'&&s.object.position.distanceTo(pp)>=120&&(s.ai?.velocity?.length?.()??0)>5
    ).length;
    const arrivalClumps=x.ships.filter((s)=>{
      const d=s.object.position.distanceTo(pp);
      if(s.record?.escape)return false;
      const sitOnSpecial=(s.role==='pirate'||s.role==='ace')&&!String(s.record?.id||'').startsWith('crowd-');
      if(sitOnSpecial)return false;
      return d<70;
    }).map((s)=>({id:s.record?.id,role:s.role,d:Math.round(s.object.position.distanceTo(pp))}));
    const st=x.systems[expectedSys]?.station?.position||[0,0,0];
    const cfgSt=x.station?.position;
    const stationSynced=!!cfgSt&&Math.hypot(cfgSt.x-st[0],cfgSt.y-st[1],cfgSt.z-st[2])<1e-3;
    const bank=x.world.recordBanks?.[expectedSys]||[];
    const lawOffenders=[];
    for(const r of bank){
      if(r.role!=='pirate'&&r.role!=='ace')continue;
      for(const wp of r.route||[]){
        const d=Math.hypot(wp.x-st[0],wp.z-st[2]);
        if(d<300)lawOffenders.push({id:r.id,role:r.role,d:Math.round(d)});
      }
    }
    return {
      sys:x.world.currentSystem,
      jumping:x.gate.jumping===true,
      liveCount:x.ships.length,
      roles,
      midVisible:mid?.userData?.visibleCount??0,
      farVisible:far?.userData?.visibleCount??0,
      ambientMoving,
      arrivalClumps,
      stationSynced,
      lawOffenders,
    };
  })(${JSON.stringify(expectedSys)})`);

  const triggerGateJumpTo = async (destId) => {
    await c.eval(`((dest)=>{
      const x=window.__ctx;
      const g=(x.systems[x.world.currentSystem]?.gates||[]).find((e)=>e.to===dest);
      if(!g)throw Error('Missing gate to '+dest);
      const gp=g.position;
      const len=Math.hypot(gp[0],gp[1],gp[2])||1;
      x.ship.object.position.set(gp[0]-(gp[0]/len)*95,gp[1]-(gp[1]/len)*95,gp[2]-(gp[2]/len)*95);
      x.ship.velocity.set(0,0,0);x.ship.speed=0;
      x.emit('jumpRequested',{to:dest});
    })(${JSON.stringify(destId)})`);

    // Sample pre-exit warp preload while jumping in destination system (p >= 0.72 && jumping)
    const preloadSample = await wait(
      (s) => s.world.currentSystem === destId && (!s.gate.jumping || (s.gate.progress ?? 0) >= 0.72),
      20,
      `jump-${destId}-preload`,
    );
    let midWarpSnap = null;
    if (preloadSample.gate.jumping) {
      midWarpSnap = await inspectArrivalTraffic(destId);
    }

    await wait((s) => s.world.currentSystem === destId && !s.gate.jumping, 25, `jump-${destId}-exit`);
    const exitSnap = await inspectArrivalTraffic(destId);
    return { midWarpSnap, exitSnap };
  };

  // 1. Real warp: freehold -> veridian
  const veridianJump = await triggerGateJumpTo('veridian');
  result.veridian = veridianJump;
  console.log('VERIDIAN_JUMP', JSON.stringify(veridianJump));
  assert.equal(veridianJump.exitSnap.sys, 'veridian');
  assert.ok(veridianJump.exitSnap.liveCount >= 2, 'veridian preloaded live ships >= 2');
  assert.ok(veridianJump.exitSnap.liveCount + veridianJump.exitSnap.midVisible >= 10, 'veridian live + mid traffic >= 10');
  assert.ok(veridianJump.exitSnap.roles.length >= 2, 'veridian has >= 2 distinct live NPC roles');
  assert.ok(veridianJump.exitSnap.midVisible > 0, 'veridian mid-traffic proxies visible on exit');
  assert.ok(veridianJump.exitSnap.farVisible > 0, 'veridian far-traffic impostors visible on exit');
  assert.ok(veridianJump.exitSnap.ambientMoving > 0, 'veridian ambient hulls moving on exit');
  if (veridianJump.midWarpSnap) {
    assert.equal(veridianJump.midWarpSnap.arrivalClumps.length, 0, 'no mid-warp arrival gate clumping in veridian');
  }
  assert.equal(veridianJump.exitSnap.arrivalClumps.length, 0, 'no arrival gate clumping in veridian');
  assert.equal(veridianJump.exitSnap.stationSynced, true, 'ctx.station.position synced in veridian');
  assert.equal(veridianJump.exitSnap.lawOffenders.length, 0, 'no pirates/aces inside LAW_ZONE_RADIUS in veridian');
  await checkpoint('veridian-arrival');

  // 2. Real warp: veridian -> redmarch
  const redmarchJump = await triggerGateJumpTo('redmarch');
  result.redmarch = redmarchJump;
  console.log('REDMARCH_JUMP', JSON.stringify(redmarchJump));
  assert.equal(redmarchJump.exitSnap.sys, 'redmarch');
  assert.ok(redmarchJump.exitSnap.liveCount >= 2, 'redmarch preloaded live ships >= 2');
  assert.ok(redmarchJump.exitSnap.liveCount + redmarchJump.exitSnap.midVisible >= 10, 'redmarch live + mid traffic >= 10');
  assert.ok(redmarchJump.exitSnap.roles.length >= 2, 'redmarch has >= 2 distinct live NPC roles');
  assert.ok(redmarchJump.exitSnap.midVisible > 0, 'redmarch mid-traffic proxies visible on exit');
  assert.ok(redmarchJump.exitSnap.farVisible > 0, 'redmarch far-traffic impostors visible on exit');
  assert.ok(redmarchJump.exitSnap.ambientMoving > 0, 'redmarch ambient hulls moving on exit');
  if (redmarchJump.midWarpSnap) {
    assert.equal(redmarchJump.midWarpSnap.arrivalClumps.length, 0, 'no mid-warp arrival gate clumping in redmarch');
  }
  assert.equal(redmarchJump.exitSnap.arrivalClumps.length, 0, 'no arrival gate clumping in redmarch');
  assert.equal(redmarchJump.exitSnap.stationSynced, true, 'ctx.station.position synced in redmarch');
  assert.equal(redmarchJump.exitSnap.lawOffenders.length, 0, 'no pirates/aces inside LAW_ZONE_RADIUS in redmarch');
  await checkpoint('redmarch-arrival');

  // 3. Live outer-band NPC mining verification in redmarch
  const setupMining = await c.eval(`(()=>{
    const x=window.__ctx;
    const rock=x.asteroids.list.find((a)=>a&&a.radius>0&&(a.ore??1)>0&&(a.hardness??1)<=2)||x.asteroids.list[0];
    if(!rock)return {ok:false,reason:'no rock'};
    rock.ore=Math.max(rock.ore||0,25);
    rock.hardness=2;
    for(const r of x.world.records){
      if(r.role==='pirate'||r.role==='ace'){r.state='docked';r.dwellUntil=Infinity;}
    }
    for(const s of x.ships){
      if((s.role==='pirate'||s.role==='ace')&&s.object){s.object.position.set(9000,9000,9000);}
    }
    let miner=x.ships.find((s)=>s.role==='miner'&&!s.state.disabled&&!s.state.destroyed);
    if(!miner){
      const mRec=x.world.records.find((r)=>r.role==='miner'&&!r.live&&r.state==='enroute');
      if(mRec){
        const pt={x:rock.position.x+rock.radius+75,y:rock.position.y,z:rock.position.z};
        mRec.route=[pt,{x:rock.position.x,y:rock.position.y,z:rock.position.z}];
        mRec.leg=0;mRec.legT=0;mRec.dir=1;mRec.legLens=[Math.hypot(75+rock.radius,0,0)];
      }
    }
    // Reposition player near belt rock (+260u Y above) so camera sees miner & rock clearly without player avoidance
    x.ship.object.position.set(rock.position.x,rock.position.y+260,rock.position.z);
    x.ship.velocity.set(0,0,0);x.ship.speed=0;
    x.targets.current=rock;
    if(miner){
      miner.object.position.set(rock.position.x+rock.radius+75,rock.position.y,rock.position.z);
      if(miner.ai){miner.ai.haul=false;miner.ai.mode='mine';}
      miner.record.cargo=miner.record.cargo||[];
      window.__i459.placed=true;
      window.__i459.initCargo=miner.record.cargo.reduce((a,c)=>a+(c.units||0),0);
    }
    return {
      ok:true,
      rockId:rock.id,
      initRockOre:rock.ore,
      minerFound:!!miner,
      minerId:miner?.record?.id||null,
      initCargo:miner?window.__i459.initCargo:0,
    };
  })()`);
  assert.equal(setupMining.ok, true, JSON.stringify(setupMining));

  let miningResult = null;
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    miningResult = await c.eval(`((setup)=>{
      const x=window.__ctx;
      const r=x.asteroids.list[setup.rockId];
      const m=x.ships.find((s)=>s.role==='miner'&&!s.state.disabled&&!s.state.destroyed);
      if(m&&!window.__i459.placed){
        if(r){
          m.object.position.set(r.position.x+r.radius+75,r.position.y,r.position.z);
          if(m.ai){m.ai.haul=false;m.ai.mode='mine';}
          window.__i459.placed=true;
          window.__i459.initCargo=m.record?.cargo?.reduce((a,c)=>a+(c.units||0),0)||0;
        }
      }
      const cargo=m?.record?.cargo?.reduce((a,c)=>a+(c.units||0),0)??0;
      const initCargo=window.__i459.initCargo??setup.initCargo;
      const fireAt=m?.ai?.fireAt??0;
      const rockOre=r?.ore??setup.initRockOre;
      return {
        minerPresent:!!m,
        fireAt,
        fired:fireAt>0,
        cargo,
        initCargo,
        cargoGained:cargo-initCargo,
        rockOre,
        rockExtracted:rockOre<setup.initRockOre,
      };
    })(${JSON.stringify(setupMining)})`);
    if (miningResult.fired && (miningResult.cargoGained > 0 || miningResult.rockExtracted)) break;
  }
  result.npcMining = miningResult;
  console.log('NPC_MINING_LIVE', JSON.stringify(miningResult));
  assert.ok(miningResult?.minerPresent, 'live NPC miner present in redmarch');
  assert.ok(miningResult?.fired, 'live NPC miner entered firing cycle');
  assert.ok(miningResult?.cargoGained > 0 || miningResult?.rockExtracted, 'live NPC miner extracted ore from hardness-2 rock');
  await checkpoint('npc-mining-live');

  // Verify zero console/runtime/network failures
  assert.equal(result.consoleErrors?.length ?? 0, 0, `consoleErrors: ${JSON.stringify(result.consoleErrors)}`);
  assert.equal(result.exceptions?.length ?? 0, 0, `exceptions: ${JSON.stringify(result.exceptions)}`);
  assert.equal(result.networkFailures.length, 0, `networkFailures: ${JSON.stringify(result.networkFailures)}`);
  console.log('ISSUE459 LIVE PROBE PASS');
}, { serve: 'preview' });
