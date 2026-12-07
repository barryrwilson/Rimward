/**
 * Recovery flight marker visibility regression test.
 *
 * Verifies:
 *  1. Accepting a recovery contract spawns a recovery pod with
 *     `RECOVERY_POD_TINT` and a child `recovery-beacon` 3D group (`innerRing`,
 *     `outerRing`) that animates smoothly, respects `reducedMotion`, and is
 *     removed cleanly from `ctx.scene` upon scoop/expiry.
 *  2. Behind-camera recovery pods (including dead-astern) clamp to the
 *     viewport edge with `.is-recovery` + `.is-offscreen` and show a rotated
 *     `.rw-chartmark-arrow`, never drifting to screen center.
 *  3. On-screen recovery pods directly under the center reticle show
 *     `.is-recovery` without `.is-offscreen`, hide `.rw-chartmark-arrow`,
 *     never yield their `.rw-chartmark-label`, and show distance + countdown
 *     (`SCOOP <10u` when within 120 u).
 *  4. Locking the recovery pod displays `'RECOVERY POD'` in the target bracket.
 *  5. `#hud .rw-mission-status` displays live recovery guidance, warns when
 *     `< 2` free hold units remain, switches to return-to-dock guidance once
 *     collected, and yields to courier-shadow status when active.
 *  6. `buildSystemChartModel` and `renderSystemChart` surface active recovery
 *     pods on the System Chart without importing `three`.
 *
 * Run: npm run test:recovery-marker
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { recoveryPod, RECOVERY_POD_TINT, tickRecovery } from '../src/game/recovery.js';
import { buildSystemChartModel, renderSystemChart, systemChartIdentity } from '../src/systems/systemchart.js';

let seed = 74042;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

const dom = installDomStubs();
const { ctx, systems } = await bootGameSystems();
const sysMap = Object.fromEntries(systems);
const podsSys = sysMap.pods;
const stationSys = sysMap.station;
const hudSys = sysMap.hud;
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

// Start fresh Greenhand in Freehold and dock at Freehold Landing.
for (const node of dom.walkDom(document.body)) {
  if (node.dataset?.titleAction === 'new') {
    node.click();
    break;
  }
}
dom.dispatchKey('Digit1');
ctx.flags.paused = false;
ctx.flags.combat = false;
tick(10);

function dockAtFreehold() {
  if (!ctx.flags.docked) {
    const p = ctx.systems.freehold.station.position;
    ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
    ctx.ship.velocity.set(0, 0, 0);
    ctx.ship.speed = 0;
    ctx.input.dockPressed = true;
    tick(3);
    ctx.input.dockPressed = false;
  }
  assert.equal(ctx.flags.docked, true, 'docked at Freehold Landing');
  ctx.stationDesk.selectService('jobs');
}

// Clean out unrelated recovery wrecks/jobs and seed a deterministic wreck.
dockAtFreehold();
ctx.world.aftermath = [];
ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery');
ctx.world.aftermath.push({
  id: 'rec-vis-1',
  kind: 'wreck',
  system: 'freehold',
  createdAt: ctx.world.time,
  expiresAt: ctx.world.time + 600,
  position: { x: 0, y: 0, z: -900 },
});
ctx.stationDesk.selectService('jobs');
const offer = ctx.world.jobs.find((j) => j.wreckId === 'rec-vis-1');
assert.ok(offer, 'recovery offer posted for wreck');
assert.equal(ctx.stationDesk.acceptJob(offer.id).ok, true, 'accepted recovery offer');
tick(2);

const pod = recoveryPod(ctx, offer);
assert.ok(pod && pod.mesh, 'recovery pod spawned');

// ---- 1. 3D Distress Beacon & reducedMotion + cleanup ----
{
  assert.equal(pod.mesh.material.color.getHex(), RECOVERY_POD_TINT, 'recovery pod uses RECOVERY_POD_TINT');
  const beacon = pod.mesh.children.find((c) => c.name === 'recovery-beacon');
  assert.ok(beacon && pod.recoveryBeacon, 'pod carries child recovery-beacon group');
  assert.equal(beacon.children.length >= 2, true, 'beacon has innerRing and outerRing');

  const rotBefore = beacon.rotation.y;
  ctx.settings.reducedMotion = false;
  podsSys.update(0.25);
  assert.notEqual(beacon.rotation.y, rotBefore, 'beacon rotates when reducedMotion is false');

  ctx.settings.reducedMotion = true;
  podsSys.update(0.25);
  assert.equal(pod.recoveryBeacon.innerRing.scale.x, 1);
  assert.equal(pod.recoveryBeacon.outerRing.scale.x, 1);
  ctx.settings.reducedMotion = false;
}

// Undock into open flight (station is at +X; ship spawns near station, orient camera -Z).
ctx.stationDesk.undock();
tick(5);
assert.equal(ctx.flags.docked, false, 'undocked into open flight');

const hudRoot = document.getElementById('hud');
const findRecoveryMark = () => [...dom.walkDom(hudRoot)]
  .find((n) => n.classList?.contains('rw-chartmark') && n.classList?.contains('is-recovery') && !n.classList?.contains('is-hidden')) || null;
const findChild = (node, cls) => (node?.children || []).find((c) => c.classList?.contains(cls) || c.className?.split(' ').includes(cls)) || null;
const missionStatusEl = [...dom.walkDom(hudRoot)].find((n) => n.classList?.contains('rw-mission-status'));
assert.ok(missionStatusEl, 'rw-mission-status element exists');

// Pin ship at origin looking down -Z (camera synced via ship/camera pose).
function poseAtOrigin(podPos) {
  ctx.ship.object.position.set(0, 0, 0);
  ctx.ship.object.quaternion.identity();
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.camera.position.set(0, 0, 0);
  ctx.camera.quaternion.identity();
  ctx.camera.aspect = 1280 / 720;
  ctx.camera.updateProjectionMatrix();
  ctx.camera.updateMatrixWorld(true);
  pod.mesh.position.set(podPos[0], podPos[1], podPos[2]);
  ctx.world.time += 0.25;
  ctx.elapsed += 0.25;
  hudSys.update(0.25);
}

// ---- 2. Behind-camera (dead-astern & angled) clamps to viewport edge ----
{
  // Dead-astern along +Z while camera faces -Z.
  poseAtOrigin([0, 0, 800]);
  const markAstern = findRecoveryMark();
  assert.ok(markAstern, 'dead-astern recovery pod renders visible .is-recovery chartmark');
  assert.equal(markAstern.classList.contains('is-offscreen'), true, 'dead-astern sets .is-offscreen');
  const arrowAstern = findChild(markAstern, 'rw-chartmark-arrow');
  assert.ok(arrowAstern && !arrowAstern.classList.contains('is-hidden'), 'dead-astern shows directional arrow');
  const mAstern = /translate3d\(([-\d.]+)px,([-\d.]+)px,0\)/.exec(markAstern.style.transform);
  assert.ok(mAstern, 'dead-astern chartmark has translate3d');
  const ax = Number(mAstern[1]);
  const ay = Number(mAstern[2]);
  const vw = globalThis.window.innerWidth;
  const vh = globalThis.window.innerHeight;
  assert.ok(
    Math.abs(ax - vw / 2) > 40 || Math.abs(ay - vh / 2) > 40,
    `dead-astern marker clamped away from center: (${ax}, ${ay}) vs (${vw / 2}, ${vh / 2})`,
  );

  // Off-axis behind-camera (right + aft).
  poseAtOrigin([500, 100, 500]);
  const markOff = findRecoveryMark();
  assert.ok(markOff && markOff.classList.contains('is-offscreen'));
  const mOff = /translate3d\(([-\d.]+)px,([-\d.]+)px,0\)/.exec(markOff.style.transform);
  assert.ok(Number(mOff[1]) >= vw - 90, `behind-right clamps near right edge: x=${mOff[1]} vw=${vw}`);
  assert.equal(markOff.classList.contains('is-edge-right'), true, 'right-edge marker flips label inward via .is-edge-right');
}

// ---- 3. On-screen dead-ahead (under reticle) never yields label & shows SCOOP <10u ----
{
  poseAtOrigin([0, 0, -90]);
  const markNear = findRecoveryMark();
  assert.ok(markNear, 'on-screen recovery pod visible');
  assert.equal(markNear.classList.contains('is-offscreen'), false, 'on-screen clears .is-offscreen');
  const arrowNear = findChild(markNear, 'rw-chartmark-arrow');
  assert.equal(arrowNear.classList.contains('is-hidden'), true, 'on-screen hides directional arrow');
  const labelNear = findChild(markNear, 'rw-chartmark-label');
  assert.equal(labelNear.classList.contains('rw-yield'), false, 'recovery label never yields under center reticle');
  assert.match(labelNear.textContent, /Recovery pod/i);
  assert.match(labelNear.textContent, /90u/);
  assert.match(labelNear.textContent, /SCOOP <10u/);

  // Far on-screen shows countdown instead of SCOOP <10u.
  poseAtOrigin([0, 0, -500]);
  const labelFar = findChild(findRecoveryMark(), 'rw-chartmark-label');
  assert.match(labelFar.textContent, /Recovery pod · 500u · \d+:\d{2}/);
}

// ---- 4. Target lock bracket displays 'RECOVERY POD' ----
{
  ctx.targets.current = { lockKind: 'pod', pod, position: pod.mesh.position };
  poseAtOrigin([0, 0, -250]);
  const tName = [...dom.walkDom(hudRoot)].find((n) => n.classList?.contains('rw-target-name'));
  assert.equal(tName?.textContent, 'RECOVERY POD', 'locking recovery pod names RECOVERY POD');
  ctx.targets.current = null;
}

// ---- 5. Persistent mission banner & low-hold warning & courier-shadow priority ----
{
  poseAtOrigin([0, 0, -400]);
  assert.equal(missionStatusEl.classList.contains('is-hidden'), false);
  assert.equal(missionStatusEl.classList.contains('is-recovery'), true);
  assert.match(missionStatusEl.textContent, /^RECOVERY · Follow gold beacon to Recovery pod \(400u · \d+:\d{2} left\) · Scoop within 10u$/);

  // Fill hold so < 2 free units remain.
  ctx.cargo.push({ commodity: 'provisions', units: Math.max(0, (ctx.cargoCapacity || 20) - 1) });
  poseAtOrigin([0, 0, -400]);
  assert.equal(missionStatusEl.classList.contains('is-warned'), true);
  assert.match(missionStatusEl.textContent, /Free 2 hold units to scoop/);
  ctx.cargo.length = 0;

  // Courier shadow retains priority when active.
  const origPeek = ctx.stationDesk.peekShadowStatus;
  ctx.stationDesk.peekShadowStatus = () => 'Shadow target ahead';
  poseAtOrigin([0, 0, -400]);
  assert.equal(missionStatusEl.textContent, 'Shadow target ahead');
  assert.equal(missionStatusEl.classList.contains('is-recovery'), false);
  ctx.stationDesk.peekShadowStatus = origPeek;

  // Scoop the pod: beacon removes from scene, chartmark hides, missionStatus switches to return guidance.
  ctx.ship.object.position.copy(pod.mesh.position);
  ctx.events = [];
  podsSys.update(DT);
  ctx.lastEvents = ctx.events;
  ctx.events = [];
  stationSys.update(DT);
  assert.equal(offer.collected, true, 'recovery pod collected');
  assert.equal(ctx.scene.children.includes(pod.mesh), false, 'pod + beacon removed from scene on scoop');

  poseAtOrigin([0, 0, -400]);
  assert.equal(findRecoveryMark(), null, 'HUD chartmark hides after scoop');
  assert.equal(missionStatusEl.classList.contains('is-recovery'), true);
  assert.match(missionStatusEl.textContent, /Pod aboard — return to .* for payment/);
}

// ---- 6. System Chart renders active recovery pods without importing THREE ----
{
  const sysChartSrc = readFileSync(new URL('../src/systems/systemchart.js', import.meta.url), 'utf8');
  assert.equal(sysChartSrc.includes("from 'three'"), false, 'systemchart imports no THREE');

  dockAtFreehold();
  ctx.world.aftermath = [];
  ctx.world.jobs = ctx.world.jobs.filter((j) => j.kind !== 'recovery');
  ctx.world.aftermath.push({
    id: 'rec-vis-2',
    kind: 'wreck',
    system: 'freehold',
    createdAt: ctx.world.time,
    expiresAt: ctx.world.time + 600,
    position: { x: 420, y: 0, z: -610 },
  });
  ctx.stationDesk.selectService('jobs');
  const offer2 = ctx.world.jobs.find((j) => j.wreckId === 'rec-vis-2');
  const idBefore = systemChartIdentity(ctx);
  offer2.state = 'accepted';
  offer2.deadline = ctx.world.time + 300;
  tickRecovery(ctx);
  const idAfter = systemChartIdentity(ctx);
  assert.notEqual(idAfter, idBefore, 'systemChartIdentity reflects accepted recovery');

  const model = buildSystemChartModel(ctx);
  assert.equal(model.recoveries.length, 1);
  assert.equal(model.recoveries[0].x, 420);
  assert.equal(model.recoveries[0].z, -610);

  const host = dom.makeEl('div');
  const rendered = renderSystemChart(host, ctx);
  assert.ok(rendered);
  const nodes = [...dom.walkDom(host)];
  assert.ok(nodes.some((n) => n.getAttribute?.('class') === 'rw-system-recovery-ring'));
  assert.ok(nodes.some((n) => n.getAttribute?.('class') === 'rw-system-recovery-core'));
  assert.ok(nodes.some((n) => n.textContent === 'RECOVERY POD'));
}

console.log('PASS recovery-marker-visibility: 3D beacon, behind-camera clamping, reticle visibility, target lock, mission banner, and system chart');
