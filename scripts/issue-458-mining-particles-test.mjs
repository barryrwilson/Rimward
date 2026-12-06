/**
 * Issue #458 — Mining particle pool (mineSparks / mineDust) & Aft Mine pool
 * regression test.
 *
 * Verifies:
 *  1. Manual mining emits `mine-sparks` and `mine-dust` with visible, non-zero
 *     colors, which drift and fade naturally after beam stop, setting
 *     `pts.visible === false` and zeroing all vertex colors within TTL (~1.5s).
 *  2. Depleted collapsing rocks (`ore <= 0`, `radius > 0` during `collapseSeconds`)
 *     do not attract the mining beam, emit `mineHit`, or paint `mine-glow` /
 *     `mine-cut-ring`.
 *  3. `ctx.asteroids.list` preserves `id === array index`, and collectible ore
 *     pods remain visible when cargo hold is full.
 *  4. Active aft proximity mines (`minePool`) tick cleanly alongside active
 *     `mineSparks` / `mineDust` without `NaN` corruption, arming, moving, and
 *     detonating on a pursuer as expected.
 *  5. `mine-sparks` and `mine-dust` clear immediately on `systemLoaded`,
 *     docking (`ctx.flags.docked`), and player death (`playerDestroyed`).
 *  6. `reducedMotion` hides live particles immediately while still expiring
 *     them over TTL so toggling `reducedMotion = false` later leaves them gone.
 *
 * Run: npm run test:mining-particles
 */

import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { createShipState } from '../src/game/state.js';
import { buildStockFit } from '../src/game/hull-sockets.js';
import { getModule } from '../src/game/modules.js';
import { resolveShipFit, effectiveAmmoMax } from '../src/game/ship-fit.js';
import { applyResolvedFitToPlayer, applyFlightEnvelope, switchTo } from '../src/game/hangar.js';
import { purchaseYardHull } from '../src/game/shipyard.js';
import { spawnPod } from '../src/game/pods.js';

let seed = 45801;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const dt = 1 / 60;

const sysMap = Object.fromEntries(systems);
const combatSys = sysMap.combat;
const asteroidsSys = sysMap.asteroids;
const podsSys = sysMap.pods;
const shipSys = sysMap.ship;

function tick(n, owners = systems) {
  const emitted = [];
  for (let i = 0; i < n; i++) {
    ctx.world.time += dt;
    ctx.elapsed += dt;
    for (const [, sys] of owners) sys.update?.(dt);
    emitted.push(...ctx.events);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
  return emitted;
}

// Dismiss title screen & start new game.
for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') {
    node.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
tick(10);

const mineSparks = ctx.scene.getObjectByName('mine-sparks');
const mineDust = ctx.scene.getObjectByName('mine-dust');
const mineGlow = ctx.scene.getObjectByName('mine-glow');
const mineCutRing = ctx.scene.getObjectByName('mine-cut-ring');
assert.ok(mineSparks?.isPoints, 'mine-sparks Points exists in scene');
assert.ok(mineDust?.isPoints, 'mine-dust Points exists in scene');
assert.ok(mineGlow, 'mine-glow exists in scene');
assert.ok(mineCutRing, 'mine-cut-ring exists in scene');

function maxColorValue(pts) {
  const arr = pts.geometry.attributes.color.array;
  let m = 0;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] > m) m = arr[i];
  }
  return m;
}

function snapshotPositions(pts) {
  return Float32Array.from(pts.geometry.attributes.position.array);
}

function positionDeltaSum(pts, prev) {
  const arr = pts.geometry.attributes.position.array;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum += Math.abs(arr[i] - prev[i]);
  }
  return sum;
}

function aimPlayerAtRock(rock, distOffset = 55) {
  ctx.flags.docked = false;
  ctx.flags.paused = false;
  ctx.gate.jumping = false;
  ctx.settings.reducedMotion = false;
  ctx.player.heat = 0;
  ctx.player.overheated = false;
  ctx.player.destroyed = false;
  ctx.player.disabled = false;
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  // Place player +Z from rock looking along -Z directly at rock.position
  const px = rock.position.x;
  const py = rock.position.y;
  const pz = rock.position.z + rock.radius + distOffset;
  ctx.ship.object.position.set(px, py, pz);
  ctx.ship.object.quaternion.identity();
  ctx.ship.object.updateMatrixWorld(true);
  ctx.camera.position.set(px, py + 2, pz + 18);
  ctx.camera.quaternion.identity();
  ctx.camera.updateMatrixWorld(true);
  ctx.targets.current = rock;
}

function mountedRow() {
  return ctx.world.hangar.hulls.find((h) => h.id === ctx.world.hangar.mountedId);
}

function setMountedFit(fitMap) {
  const row = mountedRow();
  row.fit = fitMap;
  const resolved = resolveShipFit(row);
  for (const [, entry] of Object.entries(row.fit)) {
    const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
    if (mod && Number.isInteger(mod.ammoMax) && mod.ammoMax > 0) {
      entry.ammo = effectiveAmmoMax(mod, resolved.ammoMult);
    }
  }
  applyResolvedFitToPlayer(ctx, row, resolved);
  applyFlightEnvelope(ctx, row.classKey, resolved);
  ctx.cargoCapacity = resolved.cargoCapacity;
  ctx.world.miningLaser = resolved.miningTier;
  ctx.ship.syncHardware?.();
  return { row, resolved };
}

function pickLowOreRock(minOre = 1) {
  const candidates = ctx.asteroids.list
    .filter((r) => !r.depleted && r.radius > 0 && r.ore >= minOre && (r.hardness ?? 1) <= 1)
    .sort((a, b) => a.ore - b.ore);
  assert.ok(candidates.length > 0, 'found reachable hardness<=1 asteroid');
  return candidates[0];
}

// ===========================================================================
// 1. Manual mining emission, collapse-window gate, drift, fade, & expiration
// ===========================================================================
{
  const rock = pickLowOreRock(1);
  aimPlayerAtRock(rock, 50);
  ctx.input.weaponGroup = 3; // starter light mining_laser_s1
  ctx.input.fireHeld = true;

  // Emit initial burst
  const startEvs = tick(8, [['combat', combatSys], ['asteroids', asteroidsSys], ['pods', podsSys], ['ship', shipSys]]);
  assert.ok(startEvs.some((e) => e.type === 'mineHit' && e.asteroidId === rock.id), 'manual beam hits target rock');
  assert.equal(mineSparks.visible, true, 'mine-sparks visible while mining');
  assert.equal(mineDust.visible, true, 'mine-dust visible while mining');
  assert.ok(maxColorValue(mineSparks) > 0, 'mine-sparks has non-zero initial color');
  assert.ok(maxColorValue(mineDust) > 0, 'mine-dust has non-zero initial color');

  // Keep firing until rock depletes to ore === 0
  let safety = 0;
  while (rock.ore > 0 && safety < 1800) {
    aimPlayerAtRock(rock, 50);
    ctx.player.heat = 0;
    tick(1, [['combat', combatSys], ['asteroids', asteroidsSys], ['pods', podsSys]]);
    safety++;
  }
  assert.equal(rock.ore, 0, 'rock depleted to 0 ore');
  assert.ok(rock.radius > 0, 'rock is initially in collapseSeconds animation with radius > 0');

  // Hold fire during collapseSeconds window: depleted rock must NOT catch beam
  const collapseEvs = tick(5, [['combat', combatSys], ['asteroids', asteroidsSys], ['pods', podsSys]]);
  assert.equal(
    collapseEvs.some((e) => e.type === 'mineHit' && e.asteroidId === rock.id),
    false,
    'collapsing depleted rock does not emit mineHit',
  );
  assert.equal(mineGlow.visible, false, 'mine-glow hidden on collapsing depleted rock');
  assert.equal(mineCutRing.visible, false, 'mine-cut-ring hidden on collapsing depleted rock');

  // Stop firing; verify particles drift over first few frames then fully expire & hide
  ctx.input.fireHeld = false;
  const sparksPos0 = snapshotPositions(mineSparks);
  const dustPos0 = snapshotPositions(mineDust);
  tick(6, [['combat', combatSys], ['asteroids', asteroidsSys], ['pods', podsSys]]);
  const sparksMoved = positionDeltaSum(mineSparks, sparksPos0);
  const dustMoved = positionDeltaSum(mineDust, dustPos0);
  assert.ok(sparksMoved > 0.01, `mine-sparks drifted after release (delta=${sparksMoved})`);
  assert.ok(dustMoved > 0.005, `mine-dust drifted after release (delta=${dustMoved})`);

  // Tick past MINE_DUST_TTL (1.2s) and MINE_SPARK_TTL (0.45s): 95 frames (~1.58s)
  tick(95, [['combat', combatSys], ['asteroids', asteroidsSys], ['pods', podsSys]]);
  assert.equal(mineSparks.visible, false, 'mine-sparks hidden after TTL');
  assert.equal(mineDust.visible, false, 'mine-dust hidden after TTL');
  assert.equal(maxColorValue(mineSparks), 0, 'mine-sparks colors zeroed after TTL');
  assert.equal(maxColorValue(mineDust), 0, 'mine-dust colors zeroed after TTL');

  // Preserve ctx.asteroids.list id === index invariant
  assert.equal(
    ctx.asteroids.list.every((r, idx) => r.id === idx),
    true,
    'ctx.asteroids.list keeps id === array index',
  );

  // Full cargo hold: unscooped collectible ore pods must remain visible
  ctx.cargo.length = 0;
  ctx.cargo.push({ commodity: 'rawOre', units: ctx.cargoCapacity });
  const pod = spawnPod(
    ctx,
    [{ commodity: 'rawOre', units: 2 }],
    rock.position.clone().add(new THREE.Vector3(12, 0, 0)),
    new THREE.Vector3(0, 0, 0),
  );
  tick(10, [['combat', combatSys], ['pods', podsSys]]);
  assert.ok(ctx.pods.includes(pod), 'unscooped ore pod remains in ctx.pods when hold is full');
  assert.equal(pod.mesh.visible, true, 'unscooped ore pod mesh remains visible');
  ctx.cargo.length = 0;
  ctx.pods.length = 0;
}

// ===========================================================================
// 2. Active aft proximity mine integrity while mining particles tick
// ===========================================================================
{
  ctx.flags.docked = true;
  ctx.world.credits = 500000;
  const freighterBuy = purchaseYardHull(ctx, 'freighter');
  assert.equal(freighterBuy.ok, true, 'purchased freighter for aft mine test');
  assert.equal(switchTo(ctx, freighterBuy.row.id).ok, true, 'switched to freighter');
  setMountedFit({
    ...buildStockFit('freighter'),
    core_reactor: { mod: 'core_reactor_m4a' },
    hp_fore_r: { mod: 'mining_laser_s1', group: 3 },
    hp_aft: { mod: 'aft_mine_m3', group: 4 },
  });

  const rock = pickLowOreRock(3);
  aimPlayerAtRock(rock, 50);

  // Drop aft mine
  ctx.input.weaponGroup = 4;
  ctx.input.fireHeld = true;
  const dropEvs = tick(4, [['combat', combatSys]]);
  ctx.input.fireHeld = false;
  assert.ok(dropEvs.some((e) => e.type === 'playerFire' && e.family === 'mine'), 'aft mine launched');

  const mineMeshes = [];
  ctx.scene.traverse((o) => {
    if (o.userData?.pool === 'playerMine' && o.visible) mineMeshes.push(o);
  });
  assert.equal(mineMeshes.length, 1, 'exactly one active aft mine mesh visible');
  const mineMesh = mineMeshes[0];
  const minePos0 = mineMesh.position.clone();

  // Now emit active mining particles simultaneously while aft mine drifts & arms
  ctx.input.weaponGroup = 3;
  ctx.input.fireHeld = true;
  tick(12, [['combat', combatSys], ['asteroids', asteroidsSys]]);
  assert.equal(mineSparks.visible, true, 'mine-sparks active while aft mine ticks');
  assert.equal(mineDust.visible, true, 'mine-dust active while aft mine ticks');
  assert.ok(
    Number.isFinite(mineMesh.position.x)
      && Number.isFinite(mineMesh.position.y)
      && Number.isFinite(mineMesh.position.z),
    'aft mine position remains finite alongside active mining particles',
  );
  assert.ok(
    mineMesh.position.distanceTo(minePos0) > 0.2,
    'aft mine drifted with finite velocity alongside active mining particles',
  );

  // Place a pursuer behind the player where the aft mine drifted & confirm detonation
  ctx.input.fireHeld = false;
  const pursuerPos = mineMesh.position.clone().add(new THREE.Vector3(0, 0, 4));
  const pursuerSt = createShipState('heavy', { name: 'aft-mine-target', faction: 'redledger' });
  const pursuerObj = new THREE.Group();
  pursuerObj.position.copy(pursuerPos);
  pursuerObj.updateMatrixWorld(true);
  ctx.scene.add(pursuerObj);
  const pursuer = {
    id: 'aft-mine-target',
    role: 'pirate',
    object: pursuerObj,
    state: pursuerSt,
    velocity: new THREE.Vector3(),
    ai: { role: 'pirate', mode: 'hunt', target: 'player', intent: true },
    record: { id: 'aft-mine-target', faction: 'redledger', role: 'pirate', classKey: 'heavy', state: 'alive', system: 'freehold' },
  };
  ctx.ships.push(pursuer);
  const scr0 = pursuer.state.screen;

  // Tick ~1.6s so mine arms & detonates AND mining particles expire
  tick(95, [['combat', combatSys], ['asteroids', asteroidsSys]]);
  assert.ok(pursuer.state.screen < scr0, 'aft mine armed and detonated cleanly on pursuer');
  assert.equal(mineMesh.visible, false, 'aft mine hid after detonation');
  assert.equal(mineSparks.visible, false, 'mine-sparks expired cleanly alongside aft mine');
  assert.equal(mineDust.visible, false, 'mine-dust expired cleanly alongside aft mine');

  ctx.scene.remove(pursuerObj);
  ctx.ships.length = 0;
}

// ===========================================================================
// 3. Immediate clearing on systemLoaded, docking, and playerDestroyed
// ===========================================================================
function triggerActiveMiningParticles() {
  const rock = pickLowOreRock(2);
  aimPlayerAtRock(rock, 50);
  ctx.input.weaponGroup = 3;
  ctx.input.fireHeld = true;
  tick(6, [['combat', combatSys], ['asteroids', asteroidsSys]]);
  ctx.input.fireHeld = false;
  assert.equal(mineSparks.visible, true, 'precondition: mine-sparks active');
  assert.equal(mineDust.visible, true, 'precondition: mine-dust active');
}

// 3a. systemLoaded
triggerActiveMiningParticles();
ctx.events.push({ type: 'systemLoaded', to: ctx.world.currentSystem });
tick(1, [['combat', combatSys]]);
assert.equal(mineSparks.visible, false, 'mine-sparks cleared immediately on systemLoaded');
assert.equal(mineDust.visible, false, 'mine-dust cleared immediately on systemLoaded');
assert.equal(maxColorValue(mineSparks), 0, 'mine-sparks colors zeroed on systemLoaded');
assert.equal(maxColorValue(mineDust), 0, 'mine-dust colors zeroed on systemLoaded');

// 3b. Docking
triggerActiveMiningParticles();
ctx.flags.docked = true;
tick(1, [['combat', combatSys]]);
assert.equal(mineSparks.visible, false, 'mine-sparks cleared immediately on dock');
assert.equal(mineDust.visible, false, 'mine-dust cleared immediately on dock');
assert.equal(maxColorValue(mineSparks), 0, 'mine-sparks colors zeroed on dock');
assert.equal(maxColorValue(mineDust), 0, 'mine-dust colors zeroed on dock');

// 3c. Player destruction
triggerActiveMiningParticles();
ctx.player.destroyed = true;
ctx.events.push({ type: 'playerDestroyed' });
tick(1, [['combat', combatSys]]);
assert.equal(mineSparks.visible, false, 'mine-sparks cleared immediately on playerDestroyed');
assert.equal(mineDust.visible, false, 'mine-dust cleared immediately on playerDestroyed');
assert.equal(maxColorValue(mineSparks), 0, 'mine-sparks colors zeroed on playerDestroyed');
assert.equal(maxColorValue(mineDust), 0, 'mine-dust colors zeroed on playerDestroyed');

// ===========================================================================
// 4. reducedMotion hides immediately and expires without stranding
// ===========================================================================
{
  triggerActiveMiningParticles();
  ctx.settings.reducedMotion = true;
  tick(1, [['combat', combatSys]]);
  assert.equal(mineSparks.visible, false, 'mine-sparks hidden immediately under reducedMotion');
  assert.equal(mineDust.visible, false, 'mine-dust hidden immediately under reducedMotion');

  // Tick past TTL (95 frames > 1.5s), then restore reducedMotion = false
  tick(95, [['combat', combatSys]]);
  ctx.settings.reducedMotion = false;
  tick(1, [['combat', combatSys]]);
  assert.equal(mineSparks.visible, false, 'mine-sparks stays hidden after reducedMotion toggle off');
  assert.equal(mineDust.visible, false, 'mine-dust stays hidden after reducedMotion toggle off');
  assert.equal(maxColorValue(mineSparks), 0, 'mine-sparks colors zeroed after reducedMotion TTL');
  assert.equal(maxColorValue(mineDust), 0, 'mine-dust colors zeroed after reducedMotion TTL');
}

console.log('issue-458-mining-particles-test: ALL PASSED');
