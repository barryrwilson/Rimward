/**
 * Issue #478 — approachDock autopilot traffic clearance & stall elimination.
 *
 * Verifies:
 *   1. Pure TCA transit planning (`collectDockTransitPlanBodies`):
 *      - fail-closed on invalid inputs, zero Math.random() calls;
 *      - skips non-intersecting fast passing/separating ships (no 225-352 u balloons);
 *      - never projects a distant oncoming ship inside keep+clear of current pose;
 *      - retains crossing ships at compact intercept spheres and slow ahead ships near hull;
 *      - preserves static bodies (station, sun, dock-gate, asteroids, parked ships) verbatim.
 *   2. Pure 3D lateral detour & exit helpers (`pickStageTrafficDetour`, `dockTrafficExitAim`,
 *      `dockForwardClear`):
 *      - station-blocked XZ tangent falls back cleanly to opposite XZ or +/-Y 3D clearance;
 *      - handles both parked and slow-moving ships inside keep+annulus;
 *      - finite continuous tangents across d = R-1 .. R+1 (no 120-deg side-flip);
 *      - dockForwardClear blocks nose-in sun/station/traffic and permits clear forward cones;
 *      - preserves untouched `dockCruiseExitAim` stationary-only contract.
 *   3. Real-boot controlled holding-lane obstruction (parked & 7.5 u/s crawling freighter
 *      directly ahead in stage near station): detours cleanly and docks with 0 hits.
 *   4. Real-boot dense post-#459 gate-arrival approaches across veridian, redmarch,
 *      fx_bastion, and fh_haven: all dock in < 30 s with < 30% dead-stopped (< 3 u/s) ticks
 *      and 0 bodyHit / sunHeat / playerDestroyed events.
 *
 * Usage: npm run test:dock-traffic-clearance
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PHY } from '../src/game/physics.js';
import { AP_KEEP_PAD, TANGENT_CLEAR, keepRadius } from '../src/game/ap-path.js';
import {
  collectDockCruiseBodies,
  collectDockTransitPlanBodies,
  dockCruiseEvadeAim,
  dockCruiseEvadeSafe,
  dockCruiseExitAim,
  dockForwardClear,
  dockTrafficExitAim,
  pickStageTrafficDetour,
} from '../src/game/dock-cruise.js';
import { dockApproachPoints } from '../src/game/dock-approach.js';
import { installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';

let fails = 0;
function pin(name, ok, detail) {
  if (ok) console.log('ok', name);
  else {
    fails += 1;
    console.error('FAIL', name, detail === undefined ? '' : JSON.stringify(detail));
  }
}

function makeShipObstacle({ id = 's1', x = 0, y = 0, z = 0, r = 21, vx = 0, vy = 0, vz = 0 }) {
  return {
    kind: 'cruise-obstacle',
    bodyKind: 'ship',
    id,
    x, y, z, r,
    baseX: x, baseY: y, baseZ: z,
    bodyRadius: r,
    vx, vy, vz,
    motionVx: vx, motionVy: vy, motionVz: vz,
  };
}

// ---- 1. Pure unit tests (zero RNG, fail-closed, TCA & 3D detours) -----------
{
  const savedRandom = Math.random;
  let rngCalls = 0;
  Math.random = () => { rngCalls += 1; return 0.5; };
  try {
    const out = { count: 0, items: [] };
    const origin = { x: 0, y: 0, z: 0 };
    const goal = { x: 2000, y: 0, z: 0 };

    // Fail-closed guards
    pin('1a collectDockTransitPlanBodies fails closed on invalid inputs',
      collectDockTransitPlanBodies(null, goal, 0, 240, 180, { count: 0, items: [] }, out) === null
      && collectDockTransitPlanBodies(origin, { x: NaN, y: 0, z: 0 }, 0, 240, 180, { count: 0, items: [] }, out) === null
      && collectDockTransitPlanBodies(origin, goal, -1, 240, 180, { count: 0, items: [] }, out) === null
      && collectDockTransitPlanBodies(origin, goal, 0, 0, 180, { count: 0, items: [] }, out) === null
      && collectDockTransitPlanBodies(origin, goal, 0, 240, 0, { count: 0, items: [] }, out) === null);

    // Passing fast freighter 80 u off to side + separating pirate 190 u away must be skipped,
    // while static bodies, parked ships, crossing ships, and slow ahead ships are retained cleanly.
    const rawBag = {
      count: 6,
      items: [
        { kind: 'station', id: 0, x: 2400, y: 0, z: 0, r: 128, y0: -104, y1: 132 },
        { kind: 'sun', id: 0, x: 0, y: 0, z: -900, r: 132, y0: 0, y1: 0 },
        makeShipObstacle({ id: 'parallel-flee', x: 100, y: 0, z: 80, r: 21, vx: 240, vy: 0, vz: 10 }),
        makeShipObstacle({ id: 'passing-pirate', x: 50, y: 0, z: -193, r: 6, vx: -120, vy: 0, vz: -30 }),
        makeShipObstacle({ id: 'crossing-freighter', x: 480, y: 0, z: 240, r: 21, vx: 0, vy: 0, vz: -60 }),
        makeShipObstacle({ id: 'oncoming-distant', x: 265, y: 0, z: 0, r: 21, vx: -102, vy: 0, vz: 0 }),
      ],
    };
    const res = collectDockTransitPlanBodies(origin, goal, 120, 240, 180, rawBag, out);
    const ids = res.items.slice(0, res.count).map(b => b.id ?? b.kind);
    pin('1b TCA planner skips non-intersecting parallel/passing fast ships',
      !ids.includes('parallel-flee') && !ids.includes('passing-pirate'), ids);
    const crossing = res.items.slice(0, res.count).find(b => b.id === 'crossing-freighter');
    pin('1c crossing freighter retained at compact intercept sphere',
      !!crossing && crossing.r <= 21 + 12 && Math.abs(crossing.z) < 40 && Math.abs(crossing.x - 480) < 1,
      crossing);
    const oncoming = res.items.slice(0, res.count).find(b => b.id === 'oncoming-distant');
    const oncomingKeep = oncoming ? keepRadius(oncoming, PHY.PLAYER_RADIUS) : 0;
    const oncomingDist = oncoming ? Math.hypot(oncoming.x - origin.x, oncoming.y - origin.y, oncoming.z - origin.z) : 0;
    pin('1d distant oncoming ship never projects inside keep+clear of current pose',
      !!oncoming && oncomingDist >= oncomingKeep + TANGENT_CLEAR + 5.9,
      { oncomingDist, oncomingKeep });

    // Slow holding-lane freighter directly ahead at 35 u moving 7.5 u/s
    const slowRaw = { count: 1, items: [makeShipObstacle({ id: 'worn-harrow', x: 35, y: 0, z: 0, r: 21, vx: 7.5, vy: 0, vz: 0 })] };
    const slowRes = collectDockTransitPlanBodies(origin, { x: 200, y: 0, z: 0 }, 0, 30, 180, slowRaw, out);
    const slowShip = slowRes.items.slice(0, slowRes.count).find(b => b.id === 'worn-harrow');
    pin('1e slow ahead holding-lane freighter anchored near hull',
      !!slowShip && slowShip.x >= 35 && slowShip.x <= 40 && slowShip.r <= 23,
      slowShip);

    // dockTrafficExitAim handles slow-moving ship inside keep+annulus AND falls back around station
    const stationSide = { kind: 'station', id: 0, x: 0, y: 0, z: 210, r: 128, y0: -104, y1: 132 };
    const slowInside = makeShipObstacle({ id: 'slow-block', x: 34, y: 0, z: 0, r: 21, vx: 5, vy: 0, vz: 0 });
    const exitOut = { x: 0, y: 0, z: 0 };
    const exitStatus = dockTrafficExitAim(origin, { x: 200, y: 0, z: 40 }, { count: 2, items: [slowInside, stationSide] }, exitOut);
    pin('1f dockTrafficExitAim finds clear outward exit around slow ship & station',
      exitStatus === 'clear' && exitOut.x < 0 && (exitOut.z < 0 || Math.abs(exitOut.y) > 10),
      { exitStatus, exitOut });
    pin('1g existing dockCruiseExitAim retains stationary-only contract',
      dockCruiseExitAim(origin, { x: 200, y: 0, z: 0 }, { count: 1, items: [slowInside] }, { x: 0, y: 0, z: 0 }) === 'none');
    pin('1h dockTrafficExitAim fails closed on invalid input',
      dockTrafficExitAim(null, goal, { count: 0, items: [] }, exitOut) === 'blocked');

    // pickStageTrafficDetour: parked freighter ahead, station blocks +Z side; must pick -Z or +/-Y detour
    const parkedAhead = makeShipObstacle({ id: 'bright-oath', x: 60, y: 0, z: 0, r: 21, vx: 0, vy: 0, vz: 0 });
    const stationBlockingPosZ = { kind: 'station', id: 0, x: 60, y: 0, z: 205, r: 128, y0: -104, y1: 132 };
    const detourOut = { x: 0, y: 0, z: 0 };
    const detourRes = pickStageTrafficDetour(
      origin, { x: 220, y: 0, z: 0 }, { x: 1, y: 0, z: 0 },
      { count: 1, items: [parkedAhead] },
      { count: 1, items: [stationBlockingPosZ] },
      'light', 15, 1, detourOut,
    );
    pin('1i pickStageTrafficDetour detours cleanly around station-pinched freighter',
      detourRes.status === 'detour'
      && Math.hypot(detourOut.x, detourOut.y, detourOut.z) < 200
      && (detourOut.z < -20 || Math.abs(detourOut.y) > 20),
      { detourRes, detourOut });

    // Continuity across d = R - 1 -> d = R + 1 (no tangent blow-up to infinity)
    const keepR = keepRadius(parkedAhead, PHY.PLAYER_RADIUS);
    const R = keepR + TANGENT_CLEAR;
    const nearOutA = { x: 0, y: 0, z: 0 };
    const nearOutB = { x: 0, y: 0, z: 0 };
    const nearA = pickStageTrafficDetour(
      { x: 60 - (R - 0.5), y: 0, z: 0 }, { x: 220, y: 0, z: 0 }, { x: 1, y: 0, z: -0.2 },
      { count: 1, items: [parkedAhead] }, { count: 0, items: [] }, 'light', 0, -1, nearOutA,
    );
    const nearB = pickStageTrafficDetour(
      { x: 60 - (R + 0.5), y: 0, z: 0 }, { x: 220, y: 0, z: 0 }, { x: 1, y: 0, z: -0.2 },
      { count: 1, items: [parkedAhead] }, { count: 0, items: [] }, 'light', 0, -1, nearOutB,
    );
    pin('1j pickStageTrafficDetour waypoints stay finite and side-consistent across keep boundary',
      nearA.status === 'detour' && nearB.status === 'detour'
      && Math.hypot(nearOutA.x - (60 - R), nearOutA.y, nearOutA.z) < 120
      && Math.hypot(nearOutB.x - (60 - R), nearOutB.y, nearOutB.z) < 120
      && Math.sign(nearOutA.z) === Math.sign(nearOutB.z),
      { nearA, nearOutA, nearB, nearOutB });

    // dockForwardClear checks nose-in vs clear forward cones
    const sunAhead = { kind: 'sun', id: 0, x: 120, y: 0, z: 0, r: 80, y0: 0, y1: 0 };
    pin('1k dockForwardClear blocks sun-ahead and allows clear lateral heading',
      dockForwardClear(origin, { x: 1, y: 0, z: 0 }, 30, 30, 180, { count: 1, items: [sunAhead] }) === false
      && dockForwardClear(origin, { x: 0, y: 0, z: -1 }, 30, 30, 180, { count: 1, items: [sunAhead] }) === true
      && dockForwardClear(null, { x: 1, y: 0, z: 0 }, 30, 30, 180, { count: 0, items: [] }) === false);

    // Forward-heading TCA catches oncoming traffic along a diverged detour line when moving
    const detourTarget = { x: 250, y: 0, z: -1800 };
    const oncomingOnFwd = makeShipObstacle({ id: 'fwd-oncoming', x: -12, y: 0, z: -260, r: 21, vx: 0, vy: 0, vz: 100 });
    const outFwd = { count: 0, items: [] };
    collectDockTransitPlanBodies(
      origin, detourTarget, 240, 240, 180,
      { count: 1, items: [oncomingOnFwd] }, outFwd, false, { x: 0, y: 0, z: -1 },
    );
    pin('1l forward-heading TCA retains oncoming traffic along active detour tangent',
      outFwd.count === 1 && outFwd.items[0].id === 'fwd-oncoming',
      { count: outFwd.count, first: outFwd.items[0] });

    // dockCruiseEvadeAim / dockCruiseEvadeSafe: lateral evade on imminent pop-in, decline when idle clears
    const popIn = makeShipObstacle({ id: 'pop-in', x: -16, y: 15, z: -240, r: 21, vx: 0, vy: 0, vz: 240 });
    const evadeOut = { x: 0, y: 0, z: 0 };
    const evadeOk = dockCruiseEvadeAim(
      origin, { x: 0, y: 0, z: -240 }, 180, 0.5, 30, { count: 1, items: [popIn] }, evadeOut,
    );
    const safeFar = makeShipObstacle({ id: 'safe-far', x: 0, y: 0, z: -500, r: 21, vx: 0, vy: 0, vz: 0 });
    const evadeDeclined = dockCruiseEvadeAim(
      origin, { x: 0, y: 0, z: -120 }, 180, 0.5, 30, { count: 1, items: [safeFar] }, { x: 0, y: 0, z: 0 },
    );
    const evadeSafeOk = evadeOk && dockCruiseEvadeSafe(
      origin, { x: 0, y: 0, z: -240 },
      { x: evadeOut.x, y: evadeOut.y, z: evadeOut.z }, 30, 180, 0.5, { count: 1, items: [popIn] },
    );
    pin('1m dockCruiseEvadeAim evades imminent head-on pop-in laterally and yields to safe idle braking',
      evadeOk === true && evadeOut.x > 0 && evadeOut.y < 0 && evadeSafeOk === true
      && evadeDeclined === false
      && dockCruiseEvadeAim(null, { x: 0, y: 0, z: -100 }, 180, 0.5, 30, { count: 0, items: [] }, evadeOut) === false
      && dockCruiseEvadeSafe(null, { x: 0, y: 0, z: -100 }, { x: 1, y: 0, z: 0 }, 30, 180, 0.5, { count: 0, items: [] }) === false,
      { evadeOk, evadeOut, evadeSafeOk, evadeDeclined });

    pin('1n all new dock-cruise helpers perform zero Math.random() calls', rngCalls === 0, rngCalls);
  } finally {
    Math.random = savedRandom;
  }
}

// ---- 2 & 3. Real-boot controlled holding-lane & dense gate-arrival tests ----
{
  let seed = 7 >>> 0;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const dom = installDomStubs();
  const { ctx, systems, binds } = await bootGameSystems();
  const DT = 1 / 60;
  function tick(n = 1) {
    for (let i = 0; i < n; i++) {
      ctx.world.time += DT;
      ctx.elapsed += DT;
      for (const [, sys] of systems) sys.update?.(DT);
      ctx.lastEvents = ctx.events;
      ctx.events = [];
    }
  }
  for (const node of dom.walkDom(document.body)) {
    if (node.dataset?.titleAction === 'new') { node.click(); break; }
  }
  dom.dispatchKey('Digit1');
  ctx.flags.paused = false;
  tick(30);
  ctx.agent.optIn = true;
  const act = (name, args = {}) => window.rimward.act({ v: 2, name, args });

  // 2. Controlled stage obstruction: parked freighter 38 u directly ahead on stage chord near station
  for (const blockerSpeed of [0, 7.5]) {
    if (ctx.flags.docked) {
      for (let k = 0; k < 60 && ctx.flags.docked; k++) { act('undock'); tick(15); }
      tick(20);
    }
    const st = ctx.station.position;
    const pts = dockApproachPoints(st);
    // Start 220 u outside stage on +X/+Z so stage chord passes just outside station keep
    const startPos = new THREE.Vector3(pts.stage.x + 190, pts.stage.y, pts.stage.z + 60);
    const toStage = new THREE.Vector3(pts.stage.x, pts.stage.y, pts.stage.z).sub(startPos).normalize();
    ctx.ship.object.position.copy(startPos);
    ctx.ship.object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), toStage);
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.station.inZone = false;

    const blockerPos = startPos.clone().addScaledVector(toStage, 38);
    const blocker = binds.spawnLiveShip(ctx, {
      id: `i478-blocker-${blockerSpeed}`,
      name: blockerSpeed === 0 ? 'Parked Harrow' : 'Crawling Harrow',
      faction: 'freehold',
      role: 'trader',
      classKey: 'freighter',
      resolve: 70,
      personality: 0,
    }, blockerPos);
    blocker.ai.mode = 'route';
    blocker.ai.waypoints = [blockerPos.clone().addScaledVector(toStage, 300)];
    blocker.ai.wp = 0;
    ctx.ships.push(blocker);

    const hits = [];
    const began = ctx.world.time;
    const res = act('approachDock');
    assert.equal(res.ok, true, JSON.stringify(res));
    let totalTicks = 0;
    let deadTicks = 0;
    let stageDeadTicks = 0;
    for (let f = 0; f < 60 * 45 && !ctx.flags.docked && ctx.autopilot.engaged; f++) {
      // Hold blocker on controlled low-speed holding-lane crawl
      if (blockerSpeed === 0) {
        blocker.object.position.copy(blockerPos);
        blocker.ai.velocity.set(0, 0, 0);
      } else {
        blocker.object.position.copy(blockerPos).addScaledVector(toStage, blockerSpeed * (ctx.world.time - began));
        blocker.ai.velocity.copy(toStage).multiplyScalar(blockerSpeed);
      }
      tick(1);
      totalTicks += 1;
      if (ctx.ship.speed < 3) {
        deadTicks += 1;
        if (ctx.autopilot.phase === 'stage') stageDeadTicks += 1;
      }
      for (const e of ctx.lastEvents) {
        if (['bodyHit', 'sunHeat', 'playerDestroyed'].includes(e.type)) hits.push(e);
      }
    }
    const elapsed = +(ctx.world.time - began).toFixed(2);
    const deadPct = totalTicks ? +((deadTicks / totalTicks) * 100).toFixed(1) : 0;
    const stageDeadSec = +(stageDeadTicks / 60).toFixed(2);
    const idx = ctx.ships.indexOf(blocker);
    if (idx >= 0) ctx.ships.splice(idx, 1);
    binds.removeLiveShip(ctx, blocker);

    pin(`2 stage blocker (${blockerSpeed} u/s) detours and docks cleanly without contact`,
      ctx.flags.docked === true && hits.length === 0 && elapsed < 20 && stageDeadSec < 5,
      { blockerSpeed, docked: ctx.flags.docked, reason: ctx.autopilot.reason, elapsed, stageDeadSec, deadPct, hits });
  }

  // 3. Dense post-#459 gate-arrival approaches across veridian, redmarch, fx_bastion, fh_haven
  const systemsUnderTest = ['veridian', 'redmarch', 'fx_bastion', 'fh_haven'];
  const summary = [];
  for (const dest of systemsUnderTest) {
    if (ctx.flags.docked) {
      for (let k = 0; k < 120 && ctx.flags.docked; k++) { act('undock'); tick(15); }
      tick(30);
    }
    assert.equal(act('plotRoute', { dest }).ok, true, `plotRoute ${dest}`);
    assert.equal(act('engageAutopilot').ok, true, `engageAutopilot ${dest}`);
    for (let f = 0; f < 60 * 300; f++) {
      tick(1);
      if (ctx.world.currentSystem === dest && !ctx.gate.jumping) break;
      if (!ctx.autopilot.engaged && !ctx.gate.jumping && ctx.world.currentSystem !== dest) {
        act('plotRoute', { dest });
        act('engageAutopilot');
      }
    }
    assert.equal(ctx.world.currentSystem, dest, `arrived in ${dest}`);
    tick(60);

    const began = ctx.world.time;
    const eng = act('approachDock');
    assert.equal(eng.ok, true, `approachDock ${dest}: ${JSON.stringify(eng)}`);
    let totalTicks = 0;
    let deadTicks = 0;
    const hits = [];
    for (let f = 0; f < 60 * 90 && !ctx.flags.docked && ctx.autopilot.engaged; f++) {
      tick(1);
      totalTicks += 1;
      if (ctx.ship.speed < 3) deadTicks += 1;
      for (const e of ctx.lastEvents) {
        if (['bodyHit', 'sunHeat', 'playerDestroyed'].includes(e.type)) hits.push(e);
      }
    }
    const elapsed = +(ctx.world.time - began).toFixed(2);
    const deadPct = totalTicks ? +((deadTicks / totalTicks) * 100).toFixed(1) : 0;
    const row = { dest, docked: ctx.flags.docked, reason: ctx.autopilot.reason, elapsed, deadPct, hits: hits.length, traffic: ctx.ships.length };
    summary.push(row);
    pin(`3 gate arrival ${dest} docks crisply without traffic stall or contact`,
      row.docked === true && row.hits === 0 && row.elapsed < 30 && row.deadPct < 30,
      row);
  }
  const avgDeadPct = +(summary.reduce((s, r) => s + r.deadPct, 0) / summary.length).toFixed(1);
  pin('3e dense traffic average dead-stopped share stays well below 20%',
    avgDeadPct < 20, { avgDeadPct, summary });
  console.log('ISSUE478 SUMMARY', JSON.stringify({ avgDeadPct, summary }));
}

if (fails) {
  console.error(`ISSUE478 DOCK TRAFFIC CLEARANCE FAIL (${fails})`);
  process.exit(1);
}
console.log('ISSUE478 DOCK TRAFFIC CLEARANCE PASS');
process.exit(0);
