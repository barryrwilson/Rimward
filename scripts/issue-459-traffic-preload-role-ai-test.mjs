/**
 * Issue #459 regression test:
 * 1. Warp emergence priming & multi-tier preload (live + mid + far proxies across roles,
 *    no arrival-gate < 240 u clumping, non-zero route velocity on ambient spawns,
 *    <= 1 spawn/frame outside warp).
 * 2. Preserved authored routes for all roles + LAW_ZONE_RADIUS (300 u) exclusion
 *    for pirates/aces across generated system banks and outerPatrolWaypoints fallback.
 * 3. Active NPC miners across system bands (hardness > 1 in outer bands, approach standoff,
 *    mineHit receipts with actor='npc', ore extraction, and haul home to dock).
 * 4. Pirate raid acquisition/firing & patrol findPirateWork interception/firing.
 * 5. Unbound trader clean station <-> gate lane progression.
 *
 * Run:
 *   node --import ./scripts/with-css-stub.mjs scripts/issue-459-traffic-preload-role-ai-test.mjs
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import {
  seedBootRandom,
  installDomStubs,
  bootGameSystems,
  makeTick,
  makeNavHelpers,
} from './lib/boot-harness.mjs';
import { collectSystemAssetSpecs } from '../src/game/traffic.js';
import {
  outerPatrolWaypoints,
  minerLaserForSystem,
  findPirateWork,
  stationLoiterWaypoints,
} from '../src/systems/npc.js';
import {
  configureShipAssetFileReader,
  isShipAssetReady,
} from '../src/systems/ship-assets.js';

const DT = 1 / 60;
const LAW_ZONE_RADIUS = 300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

seedBootRandom();
const dom = installDomStubs();
const { ctx, systems, scene, binds } = await bootGameSystems();
const { SYSTEMS, spawnLiveShip } = binds;

let frame = 0;
const observedEvents = [];
const updateErrors = [];
const tickBase = makeTick(
  ctx,
  systems,
  { get frame() { return frame; }, set frame(v) { frame = v; } },
  DT,
  (e, frameNo, label) => {
    updateErrors.push({ frameNo, label, message: e?.message || String(e) });
  },
);
function tick(n = 1, label = 'step') {
  for (let i = 0; i < n; i++) {
    tickBase(1, label);
    if (ctx.lastEvents && ctx.lastEvents.length) {
      observedEvents.push(...ctx.lastEvents);
    }
  }
}

for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') {
    node.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
tick(10, 'post-origin');

const nav = makeNavHelpers({
  ctx,
  SYSTEMS,
  tick,
  dispatchKey: dom.dispatchKey,
  onRouteError: (msg) => {
    throw Error(msg);
  },
});

if (ctx.flags.docked) {
  nav.undockStation();
}

const ok = (name, cond, detail) => {
  assert.ok(cond, `${name}: ${JSON.stringify(detail)}`);
  console.log(`ok ${name}`, detail ? JSON.stringify(detail) : '');
};

// ===========================================================================
// Pin 1: Warp priming & emergence preload + <= 1 spawn/frame outside warp
// ===========================================================================
{
  const banksBefore = Object.keys(ctx.world.recordBanks || {}).slice().sort();
  const rngBefore = Math.random();
  // Reset seed cleanly after checking no bank mutation; re-verify RNG invariance of collectSystemAssetSpecs
  const probeBefore = JSON.stringify(ctx.world.recordBanks);
  const fhSpecs = collectSystemAssetSpecs(ctx, 'freehold');
  const vdSpecs = collectSystemAssetSpecs(ctx, 'veridian');
  const rmSpecs = collectSystemAssetSpecs(ctx, 'redmarch');
  const probeAfter = JSON.stringify(ctx.world.recordBanks);
  const banksAfter = Object.keys(ctx.world.recordBanks || {}).slice().sort();

  ok('1a collectSystemAssetSpecs is zero-mutation across banks',
    probeBefore === probeAfter && JSON.stringify(banksBefore) === JSON.stringify(banksAfter),
    { banksBefore, fhCount: fhSpecs.length, vdCount: vdSpecs.length, rmCount: rmSpecs.length });

  ok('1b collectSystemAssetSpecs includes all role shapes (freighter/cutter/heavy/light/ace)',
    fhSpecs.some((s) => s.classKey === 'freighter' && s.role === 'trader')
      && fhSpecs.some((s) => s.classKey === 'cutter' && s.role === 'pirate')
      && fhSpecs.some((s) => s.classKey === 'heavy' && s.role === 'trader')
      && fhSpecs.some((s) => s.classKey === 'light' && s.role === 'trader')
      && fhSpecs.some((s) => s.classKey === 'ace'),
    { freeholdRoles: fhSpecs.map((s) => `${s.faction}:${s.classKey}:${s.role}`) });

  assert.ok(Number.isFinite(rngBefore));

  // Clear cached ship GLBs and install an async delayed asset reader to test real
  // parallel priming before jump midpoint (p < 0.5) and preload before warp exit (p < 1.0).
  const baseReader = (assetPath) => readFile(new URL(`../public${assetPath}`, import.meta.url));
  let readerDelayMs = 2;
  configureShipAssetFileReader(async (assetPath) => {
    if (readerDelayMs > 0) await sleep(readerDelayMs);
    return baseReader(assetPath);
  });

  ok('1c unprimed veridian trader & pirate assets start unready after cache reset',
    !isShipAssetReady('veridian', 'freighter', 'trader')
      && !isShipAssetReady('redledger', 'cutter', 'pirate'),
    { readyTrader: isShipAssetReady('veridian', 'freighter', 'trader') });

  const hop1 = nav.jumpToward('veridian', 'pin1 jump to veridian');
  assert.equal(hop1, 'veridian');

  // Tick first leg of warp (p < 0.45): non-blocking priming should have kicked off
  let reachedEarlyWarp = false;
  for (let i = 0; i < 60 * 5; i++) {
    tick(1, 'pin1 early warp');
    if (ctx.gate.jumping && (ctx.gate.progress ?? 0) >= 0.15) {
      reachedEarlyWarp = true;
      break;
    }
  }
  assert.ok(reachedEarlyWarp && (ctx.gate.progress ?? 0) < 0.5, 'still before midpoint');

  // Let async ship GLB promises resolve in parallel while still in first half of warp
  for (let i = 0; i < 40; i++) {
    await sleep(10);
    if (vdSpecs.every((s) => isShipAssetReady(s.faction, s.classKey, s.role))) break;
  }
  const allVdPrimedEarly = vdSpecs.every((s) => isShipAssetReady(s.faction, s.classKey, s.role));
  ok('1d destination ship assets finish parallel priming before midpoint (p < 0.5)',
    allVdPrimedEarly && ctx.gate.progress < 0.5,
    { progress: ctx.gate.progress, specs: vdSpecs.length });

  readerDelayMs = 0;

  // Tick past midpoint (p >= 0.5) but keep inside warp emergence (p < 1.0)
  let preExitSnapshot = null;
  const seenPreload = new Set();
  const spawnClumps = [];
  let ensuredNearRecord = false;
  for (let i = 0; i < 60 * 5; i++) {
    tick(1, 'pin1 post-midpoint emergence');
    if (ctx.world.currentSystem === 'veridian' && ctx.gate.jumping && (ctx.gate.progress ?? 0) >= 0.5) {
      const arrivalPos = ctx.ship.object.position;
      // Under X4 25 km sectors, the outer Freehold gate sits ~22 km from the
      // station so random initial legT rolls may leave zero records inside
      // NEAR_RANGE (1600 u). If none rolled near the gate, place one enroute
      // patrol leg cleanly inside [420, 900] u so pre-exit live instantiation
      // is tested deterministically without weakening any assertion.
      const veridianRecs = (ctx.world.records ?? []).filter((r) => r && r.system === 'veridian');
      if (!ensuredNearRecord && veridianRecs.length > 0) {
        ensuredNearRecord = true;
        const pTmp = new THREE.Vector3();
        const hasNear = veridianRecs.some((r) =>
          r.state === 'enroute' && r.role !== 'miner'
          && binds.recordPosition(r, pTmp).distanceTo(arrivalPos) <= 1500);
        if (!hasNear) {
          const cand = veridianRecs.find((r) =>
            r.state === 'enroute' && r.role !== 'miner' && Array.isArray(r.route) && r.route.length >= 2);
          if (cand) {
            cand.route = [
              { x: arrivalPos.x + 520, y: arrivalPos.y, z: arrivalPos.z - 260 },
              { x: arrivalPos.x + 920, y: arrivalPos.y, z: arrivalPos.z - 900 },
            ];
            cand.legLens = [Math.hypot(400, 640)];
            cand.leg = 0;
            cand.legT = 0.05;
          }
        }
      }
      for (const s of ctx.ships) {
        if (seenPreload.has(s)) continue;
        seenPreload.add(s);
        const d = s.object.position.distanceTo(arrivalPos);
        const close = d <= 80;
        const esc = !!s.record?.escape;
        if (!close && !esc && d < 240) {
          spawnClumps.push({ id: s.record?.id, role: s.role, d });
        }
      }
      if ((ctx.gate.progress ?? 0) >= 0.72) {
        const midObj = scene.getObjectByName('mid-traffic-proxies');
        const farObj = scene.getObjectByName('far-traffic-impostors');
        const rolesPresent = new Set(ctx.ships.map((s) => s.role));
        const ambientMoving = ctx.ships.filter((s) =>
          s.role !== 'miner'
          && s.record?.state !== 'derelict'
          && s.object.position.distanceTo(arrivalPos) >= 120
          && (s.ai?.velocity?.length?.() ?? 0) > 5,
        );
        preExitSnapshot = {
          jumping: ctx.gate.jumping,
          progress: ctx.gate.progress,
          liveCount: ctx.ships.length,
          roles: [...rolesPresent],
          midVisible: midObj?.userData?.visibleCount ?? 0,
          farVisible: farObj?.userData?.visibleCount ?? 0,
          clumpedCount: spawnClumps.length,
          spawnClumps,
          movingCount: ambientMoving.length,
        };
        break;
      }
    }
  }
  // Under X4 25km sector scale, outer jump gates sit ~22km from the station,
  // so only the nearest patrol/lane traffic sits within NEAR_RANGE (1600 u)
  // while the bulk of the sector populates MID_RANGE (4500 u) and FAR_RANGE.
  const totalPreloaded = preExitSnapshot
    ? (preExitSnapshot.liveCount + preExitSnapshot.midVisible + preExitSnapshot.farVisible)
    : 0;
  ok('1e pre-exit warp emergence populates live + mid + far traffic with moving ships and no <240u gate clumping',
    !!preExitSnapshot
      && preExitSnapshot.jumping === true
      && preExitSnapshot.liveCount >= 1
      && totalPreloaded >= 10
      && preExitSnapshot.midVisible > 0
      && preExitSnapshot.farVisible > 0
      && preExitSnapshot.clumpedCount === 0
      && preExitSnapshot.movingCount > 0,
    preExitSnapshot);

  assert.ok(nav.tickUntilJumpDone('veridian', 'pin1 finish veridian'), 'veridian jump must complete');

  // Repeat warp into redmarch and wait for parallel asset priming before midpoint
  const hop2 = nav.jumpToward('redmarch', 'pin1 jump to redmarch');
  assert.equal(hop2, 'redmarch');
  for (let i = 0; i < 60 * 5; i++) {
    tick(1, 'pin1 early warp redmarch');
    if (ctx.gate.jumping && (ctx.gate.progress ?? 0) >= 0.15) break;
  }
  for (let i = 0; i < 40; i++) {
    await sleep(10);
    if (rmSpecs.every((s) => isShipAssetReady(s.faction, s.classKey, s.role))) break;
  }
  assert.ok(nav.tickUntilJumpDone('redmarch', 'pin1 finish redmarch'), 'redmarch jump must complete');
  const midRm = scene.getObjectByName('mid-traffic-proxies')?.userData?.visibleCount ?? 0;
  const farRm = scene.getObjectByName('far-traffic-impostors')?.userData?.visibleCount ?? 0;
  ok('1f redmarch arrival has preloaded live and proxy traffic immediately on exit',
    ctx.ships.length >= 1 && (ctx.ships.length + midRm + farRm) >= 10 && farRm > 0,
    { ships: ctx.ships.length, roles: [...new Set(ctx.ships.map((s) => s.role))], midRm, farRm });

  // Outside warp (`!ctx.gate.jumping`), traffic spawns strictly <= 1 ship per frame.
  // Anchor 500 u off an active enroute Redmarch record so it sits cleanly inside
  // NEAR_RANGE (1600 u) and outside the <240 u post-arrival clear shell.
  const enrouteRec = (ctx.world.records ?? []).find((r) => r.state === 'enroute');
  const parkPos = enrouteRec
    ? binds.recordPosition(enrouteRec, new THREE.Vector3()).add(new THREE.Vector3(500, 0, 0))
    : ctx.ship.object.position.clone();
  for (let i = ctx.ships.length - 1; i >= 0; i--) {
    const l = ctx.ships[i];
    if (l.record) l.record.live = false;
    binds.removeLiveShip(ctx, l);
  }
  ctx.ships.length = 0;
  ctx.ship.object.position.copy(parkPos);
  const spawnDeltas = [];
  let prevLen = ctx.ships.length;
  for (let f = 0; f < 6; f++) {
    tick(1, 'pin1 steady state spawn cap');
    const nowLen = ctx.ships.length;
    spawnDeltas.push(nowLen - prevLen);
    prevLen = nowLen;
  }
  ok('1g non-jump traffic instantiates strictly <= 1 ship per frame',
    spawnDeltas.every((delta) => delta <= 1) && spawnDeltas.some((delta) => delta === 1),
    { spawnDeltas });

  // Re-prime full asset catalog before Pins 2-5 synchronous spawnLiveShip checks
  await Promise.all(
    binds.NPC_FACTIONS.flatMap((fac) =>
      binds.NPC_CLASSES.flatMap((cls) => [
        binds.primeShipAsset(fac, cls, 'trader'),
        binds.primeShipAsset(fac, cls, 'pirate'),
      ]),
    ),
  );
}

// ===========================================================================
// Pin 2: Authored route preservation & LAW_ZONE_RADIUS exclusion
// ===========================================================================
{
  const station = new THREE.Vector3(...SYSTEMS.redmarch.station.position);
  const sampleRoute = [
    { x: station.x + 600, y: 20, z: station.z + 200 },
    { x: station.x + 900, y: 30, z: station.z - 300 },
    { x: station.x + 450, y: 15, z: station.z + 500 },
  ];
  for (const role of ['patrol', 'pirate', 'ace', 'trader', 'miner']) {
    const rec = {
      id: `pin2-${role}`,
      name: `Pin2 ${role}`,
      classKey: role === 'patrol' ? 'heavy' : role === 'pirate' ? 'cutter' : role === 'ace' ? 'ace' : role === 'miner' ? 'light' : 'freighter',
      faction: role === 'pirate' || role === 'ace' ? 'redledger' : 'redmarch',
      role,
      system: 'redmarch',
      state: 'enroute',
      live: true,
      route: sampleRoute.map((pt) => ({ ...pt })),
      leg: 1,
      legT: 0.4,
      dir: -1,
      cargo: [],
    };
    const live = spawnLiveShip(ctx, rec, new THREE.Vector3(station.x + 750, 25, station.z));
    assert.ok(live, `spawn ${role}`);
    const preserved = live.ai.waypoints.length === 3
      && live.ai.waypoints.every((wp, idx) =>
        Math.abs(wp.x - sampleRoute[idx].x) < 1e-4
        && Math.abs(wp.z - sampleRoute[idx].z) < 1e-4);
    ok(`2a makeAi preserves authored record.route for ${role}`,
      preserved && (role === 'trader' || live.ai.wp === 1),
      { role, wp: live.ai.wp, wps: live.ai.waypoints.length });
    binds.removeLiveShip(ctx, live);
  }

  // Fallback outerPatrolWaypoints strictly outside LAW_ZONE_RADIUS
  const rngBefore = Math.random;
  let rngCalled = false;
  Math.random = () => {
    rngCalled = true;
    return rngBefore();
  };
  const outer = outerPatrolWaypoints(station, station, 140);
  Math.random = rngBefore;
  const outerDists = outer.map((pt) => Math.hypot(pt.x - station.x, pt.z - station.z));
  ok('2b outerPatrolWaypoints keeps every fallback point outside LAW_ZONE_RADIUS without RNG',
    !rngCalled && outer.length >= 3 && outerDists.every((d) => d > LAW_ZONE_RADIUS + 40),
    { outerDists: outerDists.map((n) => Math.round(n)) });

  // Ensure hush bank is generated too, then inspect freehold/veridian/redmarch/hush banks
  assert.ok(nav.travelTo('hush', 'pin2 visit hush'));
  const offenders = [];
  for (const sysId of ['freehold', 'veridian', 'redmarch', 'hush']) {
    const bank = ctx.world.recordBanks?.[sysId] ?? [];
    const st = SYSTEMS[sysId].station.position;
    for (const rec of bank) {
      if (rec.role !== 'pirate' && rec.role !== 'ace') continue;
      for (const wp of rec.route ?? []) {
        const d = Math.hypot(wp.x - st[0], wp.z - st[2]);
        if (d < LAW_ZONE_RADIUS) {
          offenders.push({ sysId, id: rec.id, role: rec.role, d });
        }
      }
    }
  }
  ok('2c zero pirates or aces across freehold/veridian/redmarch/hush have waypoints inside LAW_ZONE_RADIUS (300u)',
    offenders.length === 0,
    { offenders });
}

// ===========================================================================
// Pin 3: Active NPC miners across bands (hardness > 1 in outer band, extract, haul home)
// ===========================================================================
{
  const testMinerInCurrentSystem = (label, minExpectedTier) => {
    const laser = minerLaserForSystem(ctx);
    assert.ok(laser.tier >= minExpectedTier, `${label} laser tier ${laser.tier} >= ${minExpectedTier}`);

    // Find a valid asteroid matching laser tier (prefer hardness > 1 in outer band)
    let rock = ctx.asteroids.list.find(
      (a) => a && a.radius > 0 && (a.ore ?? 1) > 0 && (a.hardness ?? 1) === minExpectedTier,
    );
    if (!rock) {
      rock = ctx.asteroids.list.find(
        (a) => a && a.radius > 0 && (a.ore ?? 1) > 0 && (a.hardness ?? 1) <= laser.tier,
      );
      if (rock && minExpectedTier > 1) {
        rock.hardness = minExpectedTier;
        rock.ore = Math.max(rock.ore || 0, 20);
      }
    }
    assert.ok(rock, `${label} must have a target asteroid`);
    rock.ore = Math.max(rock.ore || 0, 20);

    const station = SYSTEMS[ctx.world.currentSystem].station.position;
    const holdPt = stationLoiterWaypoints(new THREE.Vector3(...station), 140)[0];
    const rockDir = new THREE.Vector3(1, 0, 0);
    const startPos = rock.position.clone().addScaledVector(rockDir, rock.radius + 170);

    // Keep background pirates/aces offscreen during the isolated miner test so
    // they cannot chase the miner into flee mode before ore extraction.
    const suspendedHostiles = [];
    for (const r of ctx.world.records) {
      if ((r.role === 'pirate' || r.role === 'ace') && r.state === 'enroute') {
        suspendedHostiles.push([r, r.state, r.dwellUntil]);
        r.state = 'docked';
        r.dwellUntil = Infinity;
      }
    }
    for (let i = ctx.ships.length - 1; i >= 0; i--) {
      const s = ctx.ships[i];
      if (s.record) s.record.live = false;
      binds.removeLiveShip(ctx, s);
    }
    ctx.ships.length = 0;

    // Park player ~420u clear so traffic stays instantiated without triggering avoidance
    ctx.ship.object.position.set(rock.position.x, rock.position.y + 420, rock.position.z);
    ctx.ship.velocity.set(0, 0, 0);

    const rec = {
      id: `pin3-miner-${label}`,
      name: `Pin3 Miner ${label}`,
      classKey: 'light',
      faction: SYSTEMS[ctx.world.currentSystem].faction,
      role: 'miner',
      system: ctx.world.currentSystem,
      state: 'enroute',
      live: true,
      route: [
        { x: holdPt.x, y: holdPt.y, z: holdPt.z },
        { x: rock.position.x, y: rock.position.y, z: rock.position.z },
      ],
      leg: 1,
      legT: 0.9,
      dir: 1,
      cargo: minExpectedTier > 1 ? [{ commodity: rock.oreKey || 'rawOre', units: 7 }] : [],
    };
    const miner = spawnLiveShip(ctx, rec, startPos);
    assert.ok(miner, `spawn miner ${label}`);
    ctx.ships.push(miner);
    ctx.world.records.push(rec);

    observedEvents.length = 0;
    let mineHits = 0;
    let maxTierSeen = 0;
    let extracted = false;
    let reachedHaul = false;
    const initUnits = rec.cargo.reduce((s, c) => s + (c.units || 0), 0);

    for (let f = 0; f < 60 * 35; f++) {
      tick(1, `pin3 ${label}`);
      for (const ev of ctx.lastEvents ?? []) {
        if (ev.type === 'mineHit' && ev.actor === 'npc') {
          mineHits++;
          if (ev.laserTier > maxTierSeen) maxTierSeen = ev.laserTier;
        }
      }
      const curUnits = rec.cargo.reduce((s, c) => s + (c.units || 0), 0);
      if (curUnits > initUnits) extracted = true;
      if (miner.ai.haul) {
        reachedHaul = true;
        break;
      }
      if (minExpectedTier === 1 && mineHits >= 3 && extracted) break;
    }

    ok(`3-${label} NPC miner settles, fires band-matched beam, and extracts ore`,
      mineHits >= 1 && extracted && maxTierSeen >= minExpectedTier,
      { sys: ctx.world.currentSystem, laserTier: laser.tier, maxTierSeen, mineHits, cargo: rec.cargo });

    if (minExpectedTier > 1) {
      ok(`3-${label} full miner triggers haul home and returns toward station`,
        reachedHaul && miner.ai.haul === true,
        { reachedHaul, cargo: rec.cargo });

      // Position outside the 680 u mega-station exterior (clear of asteroid rocks, player nearby to keep live)
      // and verify haul home reaches minerHoldFromStation and docks at station.
      const stVec = new THREE.Vector3(...station);
      ctx.ship.object.position.set(stVec.x + 1050, stVec.y, stVec.z);
      miner.object.position.set(stVec.x + 920, stVec.y, stVec.z);
      miner.object.quaternion.identity();
      let dockedHome = false;
      for (let f = 0; f < 60 * 35; f++) {
        tick(1, `pin3 haul home ${label}`);
        if (rec.state === 'docked') {
          dockedHome = true;
          break;
        }
      }
      ok(`3-${label} hauling miner docks at station`,
        dockedHome && miner.ai.haul === false && rec.dwellUntil > ctx.world.time,
        {
          dockedHome,
          state: rec.state,
          haul: miner.ai.haul,
          liveInShips: ctx.ships.includes(miner),
          pos: miner.object.position.toArray().map(Math.round),
          dStation: Math.round(miner.object.position.distanceTo(stVec)),
          dwellUntil: rec.dwellUntil,
        });
    }

    const idxShip = ctx.ships.indexOf(miner);
    if (idxShip >= 0) ctx.ships.splice(idxShip, 1);
    const idxRec = ctx.world.records.indexOf(rec);
    if (idxRec >= 0) ctx.world.records.splice(idxRec, 1);
    binds.removeLiveShip(ctx, miner);
    for (const [r, prevState, prevDwell] of suspendedHostiles) {
      r.state = prevState;
      r.dwellUntil = prevDwell;
    }
  };

  // Outer band first (hush / redmarch)
  assert.ok(nav.travelTo('redmarch', 'pin3 to redmarch'));
  testMinerInCurrentSystem('outer-band', 2);

  // Band 0 (freehold)
  assert.ok(nav.travelTo('freehold', 'pin3 to freehold'));
  testMinerInCurrentSystem('freehold-band0', 1);
}

// ===========================================================================
// Pin 4: Pirate raid on trader & patrol findPirateWork interception/firing
// ===========================================================================
{
  const station = new THREE.Vector3(...SYSTEMS.freehold.station.position);
  // Arena far outside LAW_ZONE_RADIUS (1100 u from station, player ~550 u above so traffic stays live)
  const arena = new THREE.Vector3(station.x + 1100, station.y, station.z);
  ctx.ship.object.position.set(arena.x, arena.y + 550, arena.z);
  ctx.ship.velocity.set(0, 0, 0);

  // Clear interfering ambient live ships around arena
  for (let i = ctx.ships.length - 1; i >= 0; i--) {
    const s = ctx.ships[i];
    if (s.record) s.record.live = false;
    binds.removeLiveShip(ctx, s);
  }
  ctx.ships.length = 0;

  const traderRec = {
    id: 'pin4-trader',
    name: 'Pin4 Freighter',
    classKey: 'freighter',
    faction: 'freehold',
    role: 'trader',
    system: 'freehold',
    state: 'enroute',
    live: true,
    route: [
      { x: arena.x, y: arena.y, z: arena.z - 200 },
      { x: arena.x, y: arena.y, z: arena.z + 600 },
    ],
    leg: 0,
    legT: 0.25,
    dir: 1,
    cargo: [{ commodity: 'ore', units: 6 }],
  };
  const pirateRec = {
    id: 'pin4-pirate',
    name: 'Pin4 Reaver',
    classKey: 'cutter',
    faction: 'redledger',
    role: 'pirate',
    system: 'freehold',
    state: 'enroute',
    live: true,
    personality: 5,
    route: [
      { x: arena.x + 180, y: arena.y, z: arena.z },
      { x: arena.x + 350, y: arena.y, z: arena.z + 300 },
    ],
    leg: 0,
    legT: 0.1,
    dir: 1,
    cargo: [],
  };
  const patrolRec = {
    id: 'pin4-patrol',
    name: 'Pin4 Patrol',
    classKey: 'heavy',
    faction: 'freehold',
    role: 'patrol',
    system: 'freehold',
    state: 'enroute',
    live: true,
    route: [
      { x: arena.x - 180, y: arena.y, z: arena.z },
      { x: arena.x + 180, y: arena.y, z: arena.z + 200 },
    ],
    leg: 0,
    legT: 0.2,
    dir: 1,
    cargo: [],
  };

  const trader = spawnLiveShip(ctx, traderRec, new THREE.Vector3(arena.x, arena.y, arena.z));
  const pirate = spawnLiveShip(ctx, pirateRec, new THREE.Vector3(arena.x + 180, arena.y, arena.z));
  const patrol = spawnLiveShip(ctx, patrolRec, new THREE.Vector3(arena.x - 180, arena.y, arena.z));
  assert.ok(trader && pirate && patrol, 'pin4 fixtures spawn cleanly');
  const traderHp0 = trader.state.screen + trader.state.shell + trader.state.hull;
  const pirateHp0 = pirate.state.screen + pirate.state.shell + pirate.state.hull;
  ctx.ships.push(trader, pirate, patrol);
  ctx.world.records.push(traderRec, pirateRec, patrolRec);

  let detectedWork = findPirateWork(ctx, patrol);
  let pirateLockedTrader = false;
  let pirateFired = false;
  let patrolHuntedPirate = false;
  let patrolFired = false;

  for (let f = 0; f < 60 * 14; f++) {
    tick(1, 'pin4 raid & patrol intercept');
    if (!detectedWork) detectedWork = findPirateWork(ctx, patrol);
    if (pirate.ai.target === trader) pirateLockedTrader = true;
    if (patrol.ai.mode === 'hunt' && patrol.ai.target === pirate) patrolHuntedPirate = true;
    for (const ev of ctx.lastEvents ?? []) {
      if (ev.type === 'npcFire') {
        if (ev.attackerId === pirateRec.id || ev.ship === pirate) pirateFired = true;
        if (ev.attackerId === patrolRec.id || ev.ship === patrol) patrolFired = true;
      }
    }
    if (pirateLockedTrader && pirateFired && patrolHuntedPirate && patrolFired) break;
  }

  const traderHp1 = trader.state.screen + trader.state.shell + trader.state.hull;
  const pirateHp1 = pirate.state.screen + pirate.state.shell + pirate.state.hull;
  ok('4a pirate engages NPC trader outside LAW_ZONE_RADIUS and lands fire',
    pirateLockedTrader && (pirateFired || traderHp1 < traderHp0),
    { pirateLockedTrader, pirateFired, traderHp0, traderHp1 });
  ok('4b patrol finds pirate threat and engages/fires to defend lane',
    detectedWork === pirate && patrolHuntedPirate && (patrolFired || pirateHp1 < pirateHp0),
    { detectedWorkId: detectedWork?.record?.id, patrolHuntedPirate, patrolFired, pirateHp0, pirateHp1 });

  for (const s of [trader, pirate, patrol]) {
    const idxS = ctx.ships.indexOf(s);
    if (idxS >= 0) ctx.ships.splice(idxS, 1);
    const idxR = ctx.world.records.indexOf(s.record);
    if (idxR >= 0) ctx.world.records.splice(idxR, 1);
    binds.removeLiveShip(ctx, s);
  }
}

// ===========================================================================
// Pin 5: Trader lane progression (unbound trader smoothly flies station<->gate)
// ===========================================================================
{
  const station = new THREE.Vector3(...SYSTEMS.freehold.station.position);
  const gatePos = new THREE.Vector3(...SYSTEMS.freehold.gates[0].position);
  const laneStart = new THREE.Vector3().lerpVectors(station, gatePos, 0.35);
  ctx.ship.object.position.set(laneStart.x, laneStart.y + 450, laneStart.z);
  ctx.ship.velocity.set(0, 0, 0);
  const traderRec = {
    id: 'pin5-trader',
    name: 'Pin5 Liner',
    classKey: 'freighter',
    faction: 'freehold',
    role: 'trader',
    system: 'freehold',
    state: 'enroute',
    live: true,
    route: [
      { x: station.x + 150, y: station.y, z: station.z },
      { x: gatePos.x, y: gatePos.y, z: gatePos.z },
    ],
    leg: 0,
    legT: 0.35,
    dir: 1,
    cargo: [],
  };
  const liner = spawnLiveShip(ctx, traderRec, laneStart);
  assert.ok(liner, 'pin5 trader spawns');
  ctx.ships.push(liner);
  ctx.world.records.push(traderRec);

  const distStart = liner.object.position.distanceTo(gatePos);
  const speeds = [];
  for (let f = 0; f < 240; f++) {
    tick(1, 'pin5 trader lane');
    if (f >= 30 && f % 30 === 0) speeds.push(liner.ai.velocity.length());
  }
  const distEnd = liner.object.position.distanceTo(gatePos);
  ok('5 trader advances cleanly down station<->gate lane without stalling/circling',
    distStart - distEnd > 120 && speeds.every((spd) => spd > 20),
    { distStart: Math.round(distStart), distEnd: Math.round(distEnd), advanced: Math.round(distStart - distEnd), minSpeed: Math.round(Math.min(...speeds)) });

  const idxS = ctx.ships.indexOf(liner);
  if (idxS >= 0) ctx.ships.splice(idxS, 1);
  const idxR = ctx.world.records.indexOf(traderRec);
  if (idxR >= 0) ctx.world.records.splice(idxR, 1);
  binds.removeLiveShip(ctx, liner);
}

assert.equal(updateErrors.length, 0, `no update errors: ${JSON.stringify(updateErrors)}`);
console.log('ISSUE459 TRAFFIC PRELOAD & ROLE AI PASS');
