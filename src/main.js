import * as THREE from 'three';
import { createCtx } from './core/ctx.js';

// Presentation systems
import { initTitle } from './systems/title.js';
import { initStarfield } from './systems/starfield.js';
import { initSolarSystem } from './systems/solarsystem.js';
import { initDeepField } from './systems/deepfield.js';
import { initRegions } from './systems/regions.js';
import { initAsteroids } from './systems/asteroids.js';
import { initStation } from './systems/station.js';
import { initLandmarks } from './systems/landmarks.js';
import { initShip } from './systems/ship.js';
import { initSpaceDust } from './systems/space-dust.js';
import { initHail } from './systems/hail.js';
import { initHud } from './systems/hud.js';
import { initPerf } from './systems/perf.js';
import { initSong } from './systems/song.js';
import { initModelsBrowser } from './systems/modelsbrowser.js';
import { configureShipAssets } from './systems/ship-assets.js';
import { configureStationAssets } from './systems/station-assets.js';
import { configureGateAssets } from './systems/gate-assets.js';
import { configureLandmarkAssets } from './systems/landmark-assets.js';
import { applyShipLighting, applyShipToneMapping, rebuildShipLighting } from './systems/ship-lighting.js';
import { withoutGlobalRandom } from './game/random-scope.js';
import { createPostFx } from './systems/postfx.js';
import { createGateTransitTunnel } from './systems/gate-transit-tunnel.js';
import { createGateTransitPass } from './systems/gate-transit-pass.js';
import { attachGateTransitPostFx } from './systems/gate-transit.js';
import { attachCelestialLayer, syncCelestialCamera } from './systems/celestial-layer.js';

// Input + simulation systems
import { initControls, agentControlClear, clearPhysicalFire } from './systems/controls.js';
import { decodeKeyCode } from './systems/key-code.js';
import { guideOwnsScreen, overlayIsOpen, settingsOwnsScreen, titleOwnsScreen } from './systems/overlay-policy.js';
import { codeOf, shortLabel } from './systems/bindings.js';
import { initBio } from './game/bio.js';
import { initWorld } from './game/world.js';
import { initContacts } from './game/contacts.js';
import { initMystery } from './game/mystery.js';
import { initEpics } from './game/epics.js';
import { initTraffic } from './game/traffic.js';
import { initFarTraffic } from './systems/far-traffic.js';
import { initMidTraffic } from './systems/mid-traffic.js';
import { initNpc } from './systems/npc.js';
import { initCombat } from './systems/combat.js';
import { initPods } from './game/pods.js';
import { initGate } from './systems/gate.js';
import { initJump } from './game/jump.js';
import { initNav } from './game/nav.js';
import { initAutopilot } from './game/autopilot.js';
import { initAutomine } from './game/automine.js';
import { initAgentFlee } from './game/agent-flee.js';
import { initSave } from './game/save.js';
import { initSettings } from './systems/settings.js';
import { initOrigins } from './game/origins.js';
import { initOnboarding } from './systems/onboarding.js';
import { initPilotsGuide } from './systems/pilots-guide.js';
import { initGalaxyChart } from './systems/galaxychart.js';
import { initHoldManifest } from './systems/hold-manifest.js';
import { initAgentApi } from './systems/agent-api.js';
import { initWakes } from './systems/wakes.js';
import { SYSTEMS } from './game/state.js';

function createWebGLRenderer({ fatalOnFail = true } = {}) {
  let next;
  try {
    next = new THREE.WebGLRenderer({ antialias: true });
  } catch (err) {
    // MSAA context allocation can fail under GPU memory pressure (or a
    // half-crashed GPU process) even when a plain context would succeed —
    // retry once without antialiasing before declaring WebGL unavailable.
    try {
      next = new THREE.WebGLRenderer({ antialias: false });
      console.warn('WebSim: antialiased WebGL context failed; running without MSAA.', err);
    } catch (err2) {
      if (fatalOnFail) {
        window.__websimFatal?.(
          'WebGL is unavailable in this browser, so the sim cannot render.\n\n' +
            String(err2) +
            '\n\nCheck chrome://gpu — "WebGL" should say Hardware accelerated. If hardware acceleration is disabled (Settings → System), enable it and relaunch.',
        );
        throw err2;
      }
      return null;
    }
  }
  const w = Math.max(1, Math.floor(window.innerWidth || 1280));
  const h = Math.max(1, Math.floor(window.innerHeight || 720));
  next.setSize(w, h);
  next.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  applyShipToneMapping(next);
  return next;
}

let renderer = createWebGLRenderer({ fatalOnFail: true });
document.getElementById('app').appendChild(renderer.domElement);
configureShipAssets(renderer);
configureStationAssets(renderer);
configureGateAssets(renderer);
configureLandmarkAssets(renderer);

const scene = new THREE.Scene();
applyShipLighting(renderer, scene);
const camera = new THREE.PerspectiveCamera(
  56,
  window.innerWidth / window.innerHeight,
  0.8,
  140000,
);

// Dual-camera Scaled Space backdrop: starfield, hero planet, moons, rings, and
// distant star render behind the 1:1 playable scene before depth clear.
const celestialScene = new THREE.Scene();
const celestialCamera = new THREE.PerspectiveCamera(
  56,
  window.innerWidth / window.innerHeight,
  1,
  60000,
);

const ctx = createCtx({ scene, camera, renderer });
attachCelestialLayer(ctx, {
  scene: celestialScene,
  camera: celestialCamera,
  parallax: 0.002,
});
const transitTunnel = createGateTransitTunnel();
const transitPass = createGateTransitPass();
let postfx = createPostFx(renderer, scene, camera, {
  bgScene: celestialScene,
  bgCamera: celestialCamera,
  tunnel: transitTunnel,
  transitPass,
});
attachGateTransitPostFx(transitPass, postfx, ctx, transitTunnel);
ctx.systems = SYSTEMS; // star system definitions (state.js), read-only
window.__ctx = ctx; // debug/test handle (read-only inspection + harness drives)

// Init order is load-bearing:
// backdrop → world furniture → input → bio state → player ship → persistent
// world → live traffic/AI → player weapons → pods → hail UI → audio → save
// (restores snapshots over live state) → HUD last so it sees every event.
// gate before world (zone checks read records' lane); jump after world
// (consumes jumpRequested same-frame, before traffic reacts); contacts
// right after world (roster seed before save.js restores over it); mystery
// right after contacts (lazy ctx.world.mystery default before save restore);
// epics after mystery (stage checks read mystery.found); settings right
// after controls (input registered; DOM-only, everyone reads ctx.settings
// live); autopilot after controls and before ship (command channel, no mesh);
// automine after autopilot and before ship (command channel, no mesh);
// nav after jump (same-frame systemLoaded for route recalc) and
// before or with the galaxy chart; origins after save (ctx.flags.saveRestored
// is final — a restore means no origin pick); onboarding after origins,
// before HUD; galaxy chart after onboarding, before HUD (DOM-only overlay,
// reads SYSTEMS + ctx.world.currentSystem live); models browser after galaxy chart, before
// HUD (DOM + own-renderer overlay, owns its own render loop and pause
// save/restore, reached lazily through ctx.models at click time); agent-api
// after hail/save/chart (and models), before HUD so it harvests this-frame
// ctx.events into ctx.agent.events; HUD remains last consumer of the live
// queue. wakes after npc + pods (reads ctx.ships flee modes, spawns discovery
// pods), before HUD (consumes its events); title runs FIRST so its capture-phase
// keydown listener registers before controls.js and origins.js, and it
// pauses the sim until the player chooses Continue or New Game. regions sits with the
// deepfield family (issue #355 sub-region scenery, rebuilt on the same
// systemLoaded consume); deepfield sits
// right after solarSystem (distant scenery, rebuilt on the same systemLoaded
// consume); midTraffic and farTraffic sit after npc so they read the frame's
// live-record flags (a record promoted to a real hull must hide its proxy, and
// mid/far split the >900 u band so no record is drawn twice). perf runs
// LAST after HUD as the dev-only ?perf=1 sampler (no event consumption; absent
// by default, so a normal session keeps the original unwrapped update path).
const systemDefs = [
  ['title', initTitle],
  ['starfield', initStarfield],
  ['solarSystem', initSolarSystem],
  ['deepfield', initDeepField],
  ['regions', initRegions],
  ['asteroids', initAsteroids],
  ['station', initStation],
  ['landmarks', initLandmarks],
  ['gate', initGate],
  ['controls', initControls],
  ['autopilot', initAutopilot],
  ['automine', initAutomine],
  ['agentFlee', initAgentFlee],
  ['settings', initSettings],
  ['bio', initBio],
  ['ship', initShip],
  ['spaceDust', initSpaceDust],
  ['world', initWorld],
  ['contacts', initContacts],
  ['mystery', initMystery],
  ['epics', initEpics],
  ['jump', initJump],
  ['nav', initNav],
  ['traffic', initTraffic],
  ['npc', initNpc],
  ['midTraffic', initMidTraffic],
  ['farTraffic', initFarTraffic],
  ['combat', initCombat],
  ['pods', initPods],
  ['wakes', initWakes],
  ['hail', initHail],
  ['song', initSong],
  ['save', initSave],
  ['origins', initOrigins],
  ['onboarding', initOnboarding],
  ['pilotsGuide', initPilotsGuide],
  ['galaxyChart', initGalaxyChart],
  ['holdManifest', initHoldManifest],
  ['modelsBrowser', initModelsBrowser],
  ['agentApi', initAgentApi],
  ['hud', initHud],
  ['perf', initPerf],
];
const systems = systemDefs.map(([name, init]) => ({ name, update: init(ctx)?.update }));

const IDLE_PAUSED_RENDER_MS = 1000;
const WARMUP_RENDER_MS = 3000;
const RECOVERY_RETRY_DELAYS_MS = [1500, 3000, 4500];

let contextLost = false;
let pausedByContextLoss = false;
let recoveryTimer = null;
let recoveryAttempts = 0;
let lastRenderWallMs = 0;
let warmupUntilWallMs = performance.now() + WARMUP_RENDER_MS;
let needsRender = true;
let lastPausedState = null;

function isRendererContextLost(r = renderer) {
  try {
    return !!r?.getContext?.()?.isContextLost?.();
  } catch {
    return false;
  }
}

function syncViewportSize() {
  const w = Math.floor(window.innerWidth || 0);
  const h = Math.floor(window.innerHeight || 0);
  // Display sleep or window minimization can emit 0x0 resize events; skip so
  // camera.aspect never becomes 0 / 0 = NaN and render targets stay >= 1px.
  if (w < 1 || h < 1) return false;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  celestialCamera.aspect = camera.aspect;
  celestialCamera.updateProjectionMatrix();
  transitTunnel.syncLens(camera);
  if (!isRendererContextLost()) {
    renderer.setSize(w, h);
    postfx.setSize(w, h);
  }
  needsRender = true;
  return true;
}

window.addEventListener('resize', () => {
  syncViewportSize();
});

const clock = new THREE.Clock();
// Render-frame floating origin scratch vectors (zero per-frame allocations).
// Simulation stays in JS Float64 world coordinates; right before WebGL render we
// rebase scene & camera to the live camera origin so 32-bit GPU matrices stay
// jitter-free across 100-200 km X4-sized sectors.
const _renderOrigin = new THREE.Vector3();
function frameLoop() {
  if (!contextLost && isRendererContextLost()) {
    onContextLost(null);
  }
  if (contextLost) return;

  const dt = Math.min(clock.getDelta(), 0.1);
  ctx.elapsed += dt;
  // Issue #121: stamp the frame so observe() can tell a suspended loop (a
  // hidden pane renders nothing) from a paused or crashed simulation.
  const frameWallMs = performance.now();
  ctx.frameGapMs = ctx.frameWallMs > 0 ? frameWallMs - ctx.frameWallMs : 0;
  ctx.frameWallMs = frameWallMs;

  if (lastPausedState !== ctx.flags.paused) {
    lastPausedState = ctx.flags.paused;
    if (lastPausedState) ctx.settingsApi.resetFps();
    needsRender = true;
  }

  // Title/models can also pause directly. Clear physical fire even when the
  // simulation (and therefore controls.update) is frozen by their ownership.
  if (ctx.flags.paused) clearPhysicalFire(ctx);
  // KeyP pause is the only full-loop skip. Berth hold (ctx.flags.berthHold)
  // is not pause — readers freeze flight/gate/jump/AP/player DPS; this loop still runs.
  if (!ctx.flags.paused) {
    ctx.world.time += dt;
    // The ?perf=1 path wraps each subsystem so CPU cost can be attributed; the
    // default path stays the original unwrapped loop (zero added per-frame work).
    if (ctx.perf) {
      for (const system of systems) ctx.perf.runSystem(system, dt, ctx);
    } else {
      for (const system of systems) system.update?.(dt, ctx);
    }
    // Only rotate the event queue on frames where systems actually ran; rotating
    // while paused drops boot-restore 'systemLoaded' events before title Continue.
    ctx.lastEvents = ctx.events; // previous frame's queue, for early-system consumers
    ctx.events = [];             // fresh queue for this frame
  }

  // Throttle GPU rendering while hidden (0 FPS) or resting paused after boot
  // warmup (1 FPS heartbeat) so sitting at the title screen overnight never
  // hammers the GPU with 60 FPS MSAA + HalfFloat bloom passes.
  if (document.hidden === true) return;
  if (ctx.flags.paused) {
    const due = needsRender ||
      frameWallMs < warmupUntilWallMs ||
      (frameWallMs - lastRenderWallMs >= IDLE_PAUSED_RENDER_MS);
    if (!due) return;
  }

  syncCelestialCamera(ctx);
  if (transitTunnel.active) transitTunnel.syncLens(camera);
  _renderOrigin.copy(camera.position);
  const shiftOrigin = _renderOrigin.lengthSq() > 1;
  if (shiftOrigin) {
    scene.position.set(-_renderOrigin.x, -_renderOrigin.y, -_renderOrigin.z);
    camera.position.set(0, 0, 0);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
  }
  try {
    if (ctx.perf) {
      ctx.perf.beginRender();
      postfx.render();
      ctx.perf.endRender();
    } else {
      postfx.render();
    }
  } finally {
    if (shiftOrigin) {
      scene.position.set(0, 0, 0);
      camera.position.copy(_renderOrigin);
      camera.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);
    }
  }
  needsRender = false;
  lastRenderWallMs = frameWallMs;
  if (!contextLost && isRendererContextLost()) {
    onContextLost(null);
  }
  // Time completed composites once, excluding paused warmup and idle heartbeats.
  if (ctx.settings.showFps && !ctx.flags.paused && !contextLost) {
    ctx.settingsApi.recordFrame(performance.now());
  }
}
renderer.setAnimationLoop(frameLoop);

// Pause is orchestrator-owned: a direct listener so it works while the
// system loop is frozen (controls.js doesn't run when paused).
const pauseEl = document.createElement('div');
pauseEl.setAttribute('role', 'dialog');
pauseEl.setAttribute('aria-label', 'Paused');
pauseEl.style.cssText =
  'position:fixed;inset:0;display:none;align-items:center;justify-content:center;' +
  'color:#6ff2e0;font:18px monospace;background:rgba(0,0,8,.45);z-index:50;' +
  'pointer-events:none;';

const pausePanel = document.createElement('div');
pausePanel.style.cssText =
  'pointer-events:none;display:flex;flex-direction:column;align-items:stretch;' +
  'gap:10px;min-width:280px;max-width:92vw;padding:22px 24px;' +
  'background:rgba(0,0,8,.55);border:1px solid rgba(111,242,224,.35);';
pauseEl.appendChild(pausePanel);

const pauseHeading = document.createElement('div');
pauseHeading.textContent = 'PAUSED';
pauseHeading.style.cssText =
  'text-align:center;letter-spacing:.3em;font-size:18px;margin-bottom:2px;';
pausePanel.appendChild(pauseHeading);

const pauseLegend = document.createElement('div');
pauseLegend.textContent = 'P to resume';
pauseLegend.style.cssText =
  'text-align:center;letter-spacing:.12em;font-size:13px;color:#9fd9d0;margin-bottom:8px;';
pausePanel.appendChild(pauseLegend);

const PAUSE_ACTIONS = Object.freeze(['resume', 'guide', 'settings', 'berth', 'title']);
function addPauseButton(id, label) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('data-pause-action', id);
  btn.textContent = label;
  btn.style.cssText =
    'min-height:44px;min-width:44px;width:100%;padding:12px 16px;cursor:pointer;' +
    'font:16px monospace;letter-spacing:.12em;color:#6ff2e0;background:#0a1418;' +
    'border:1px solid rgba(111,242,224,.55);text-transform:uppercase;';
  btn.addEventListener('focus', () => {
    btn.style.outline = '2px solid #6ff2e0';
    btn.style.outlineOffset = '2px';
  });
  btn.addEventListener('blur', () => {
    btn.style.outline = 'none';
  });
  btn.addEventListener('click', (e) => {
    try { e.stopPropagation?.(); } catch { /* ignore */ }
    runPauseAction(id);
  });
  pausePanel.appendChild(btn);
}
addPauseButton('resume', 'RESUME');
addPauseButton('guide', "PILOT'S GUIDE");
addPauseButton('settings', 'SETTINGS');
addPauseButton('berth', 'BERTH RECORDS');
addPauseButton('title', 'TITLE');
document.body.appendChild(pauseEl);

function pauseCovered() {
  try {
    if (guideOwnsScreen(ctx)) return true;
    if (titleOwnsScreen()) return true;
    if (overlayIsOpen(ctx, 'berth')) return true;
    if (settingsOwnsScreen()) return true;
    return false;
  } catch {
    return false;
  }
}

function refreshPauseLegend() {
  try {
    const lab = shortLabel(codeOf(ctx, 'pause'));
    pauseLegend.textContent = (lab || 'P') + ' to resume';
  } catch {
    pauseLegend.textContent = 'P to resume';
  }
}

function syncPauseCover() {
  try {
    const showing = ctx.flags.paused === true && pauseEl.style.display !== 'none';
    const hits = showing && !pauseCovered();
    pauseEl.style.pointerEvents = hits ? 'auto' : 'none';
    pausePanel.style.pointerEvents = hits ? 'auto' : 'none';
    const covered = showing && !hits;
    const nodes = pausePanel.querySelectorAll('[data-pause-action]');
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].tabIndex = covered ? -1 : 0;
    }
    refreshPauseLegend();
  } catch { /* never throw from pause paint */ }
}

function setPaused(next) {
  try {
    if (!ctx.flags) return;
    ctx.flags.paused = next === true;
    // Pause freezes the system loop; an agent control lease must not survive
    // into resume with live fire/axes. Synchronous clear on pause entry.
    if (ctx.flags.paused) {
      clearPhysicalFire(ctx);
      try { agentControlClear(ctx, 'paused'); } catch { /* lease clear is best-effort */ }
    }
    let titleOn = false;
    try { titleOn = !!document.getElementById('rw-title') || titleOwnsScreen(); } catch { titleOn = false; }
    if (ctx.flags.paused && !titleOn) pauseEl.style.display = 'flex';
    else pauseEl.style.display = 'none';
    syncPauseCover();
    try { ctx.berthApi?.syncPausedLoad?.(); } catch { /* berth LOAD text is optional */ }
    try { ctx.songApi?.syncPaused?.(ctx.flags.paused); } catch { /* audio pause sync is optional */ }
  } catch { /* never throw from pause paint */ }
}
ctx.setPaused = setPaused;
try { ctx.guideApi?.setOnChange?.(() => syncPauseCover()); } catch { /* ignore */ }

function runPauseAction(id) {
  try {
    if (typeof id !== 'string') return;
    if (id === '__proto__' || id === 'prototype' || id === 'constructor') return;
    let known = false;
    for (let i = 0; i < PAUSE_ACTIONS.length; i++) {
      if (PAUSE_ACTIONS[i] === id) known = true;
    }
    if (!known) return;
    if (pauseCovered()) return;
    if (id === 'resume') {
      setPaused(false);
      return;
    }
    if (id === 'guide') {
      try {
        const opener = pausePanel.querySelector('[data-pause-action="guide"]');
        ctx.guideApi?.open?.({ opener });
      } catch { /* skip guide open */ }
      syncPauseCover();
      return;
    }
    if (id === 'settings') {
      try {
        if (ctx.settingsApi && typeof ctx.settingsApi.setOpen === 'function') {
          ctx.settingsApi.setOpen(true);
        }
      } catch { /* skip settings open; do not synthesize KeyO */ }
      syncPauseCover();
      return;
    }
    if (id === 'berth') {
      try { ctx.berthApi?.openFromPause?.(); } catch { /* mutex skip */ }
      syncPauseCover();
      return;
    }
    if (id === 'title') {
      try { ctx.berthApi?.closeIfOpen?.(); } catch { /* close is best-effort */ }
      try { ctx.titleApi?.openFromPause?.(); } catch { /* remount skip */ }
      try {
        if (document.getElementById('rw-title') && ctx.flags.paused) {
          pauseEl.style.display = 'none';
        }
      } catch { /* hide chrome only when title owns */ }
      syncPauseCover();
    }
  } catch { /* unknown / throw → skip; do not unpause */ }
}

function overlayBindCode(id, fallback) {
  try {
    const live = codeOf(ctx, id);
    if (typeof live === 'string' && live) return live;
  } catch {
    /* last-ditch authored default */
  }
  return fallback;
}

function settingsMutexOwns() {
  try {
    if (guideOwnsScreen(ctx)) return true;
    if (settingsOwnsScreen()) return true;
    if (ctx.settingsApi && typeof ctx.settingsApi.isOpen === 'function' && ctx.settingsApi.isOpen() === true) {
      return true;
    }
  } catch {
    /* continue to existing guards */
  }
  return false;
}

window.addEventListener('keydown', (e) => {
  try {
    const code = decodeKeyCode(e);
    const pauseCode = overlayBindCode('pause', 'KeyP');
    if (code === pauseCode) {
      if (settingsMutexOwns()) return;
      // The models filter is an INPUT. Typing "Lamp" sends KeyP, which used to
      // unpause the title sim and spawn unprimed traffic (independent:cutter:pirate).
      const focus = document.activeElement;
      const typing = !!focus && (
        focus.tagName === 'INPUT' || focus.tagName === 'TEXTAREA' ||
        focus.tagName === 'SELECT' || focus.isContentEditable
      );
      if (typing || ctx.models?.isOpen?.() || document.getElementById('rw-title')) return;
      setPaused(!ctx.flags.paused);
      return;
    }
    const settingsCode = overlayBindCode('settings', 'KeyO');
    const berthCode = overlayBindCode('berth', 'KeyL');
    if (code === settingsCode || code === 'Escape' || code === berthCode) {
      syncPauseCover();
    }
  } catch { /* never throw from pause keys */ }
});

// ---- WebGL context-loss recovery (prevents white broken-canvas screen after sleep) ----
const recoveryOverlay = document.createElement('div');
recoveryOverlay.setAttribute('role', 'alertdialog');
recoveryOverlay.setAttribute('aria-modal', 'true');
recoveryOverlay.setAttribute('aria-label', 'Graphics context reset');
recoveryOverlay.style.cssText =
  'position:fixed;inset:0;display:none;align-items:center;justify-content:center;' +
  'padding:24px;background:rgba(2,6,13,0.92);color:#dce8f4;z-index:95;' +
  'font:14px/1.45 "Cascadia Mono",Consolas,"Courier New",monospace;pointer-events:auto;';

const recoveryPanel = document.createElement('div');
recoveryPanel.style.cssText =
  'display:flex;flex-direction:column;gap:12px;min-width:280px;max-width:480px;' +
  'padding:20px 24px;background:linear-gradient(180deg,#101826 0%,#0a101b 100%);' +
  'border:1px solid #2c3d52;border-radius:2px;box-shadow:0 12px 48px rgba(0,0,0,0.65);';
recoveryOverlay.appendChild(recoveryPanel);

const recoveryTitle = document.createElement('div');
recoveryTitle.textContent = 'GRAPHICS CONTEXT RESET';
recoveryTitle.style.cssText =
  'font-size:16px;letter-spacing:0.22em;color:#6ff2e0;text-transform:uppercase;';
recoveryPanel.appendChild(recoveryTitle);

const recoveryBody = document.createElement('div');
recoveryBody.textContent = 'Restoring the 3D view after display sleep or GPU reset…';
recoveryBody.style.cssText = 'color:#dce8f4;';
recoveryPanel.appendChild(recoveryBody);

const recoveryReloadBtn = document.createElement('button');
recoveryReloadBtn.type = 'button';
recoveryReloadBtn.textContent = 'RELOAD';
recoveryReloadBtn.style.cssText =
  'min-height:44px;min-width:44px;width:100%;padding:10px 14px;cursor:pointer;' +
  'font:14px "Cascadia Mono",Consolas,"Courier New",monospace;letter-spacing:0.12em;' +
  'color:#6ff2e0;background:#0a1418;border:1px solid rgba(111,242,224,0.55);text-transform:uppercase;';
recoveryReloadBtn.addEventListener('click', () => {
  try { window.location.reload(); } catch { /* ignore */ }
});
recoveryPanel.appendChild(recoveryReloadBtn);
document.body.appendChild(recoveryOverlay);

function setRecoveryOverlayVisible(visible, text = null) {
  if (typeof text === 'string') recoveryBody.textContent = text;
  recoveryOverlay.style.display = visible ? 'flex' : 'none';
}

function clearRecoveryTimer() {
  if (recoveryTimer !== null) {
    clearTimeout(recoveryTimer);
    recoveryTimer = null;
  }
}

function scheduleContextRecovery(delayMs) {
  clearRecoveryTimer();
  recoveryTimer = setTimeout(() => {
    recoveryTimer = null;
    recreateRenderer();
  }, delayMs);
}

function rebuildGpuResources() {
  withoutGlobalRandom(() => {
    applyShipToneMapping(renderer);
    configureShipAssets(renderer);
    configureStationAssets(renderer);
    configureGateAssets(renderer);
    configureLandmarkAssets(renderer);
    rebuildShipLighting(renderer, scene);
    try { postfx?.dispose?.(); } catch { /* ignore stale targets */ }
    postfx = createPostFx(renderer, scene, camera, {
      bgScene: celestialScene,
      bgCamera: celestialCamera,
      tunnel: transitTunnel,
      transitPass,
    });
    attachGateTransitPostFx(transitPass, postfx, ctx, transitTunnel);
    syncViewportSize();
  });
}

function finishContextRecovery() {
  clearRecoveryTimer();
  contextLost = false;
  recoveryAttempts = 0;
  warmupUntilWallMs = performance.now() + WARMUP_RENDER_MS;
  needsRender = true;
  clock.getDelta();
  if (renderer?.domElement?.style) renderer.domElement.style.visibility = '';
  setRecoveryOverlayVisible(false);
  if (pausedByContextLoss) {
    pausedByContextLoss = false;
    setPaused(false);
  }
  if (document.hidden !== true && !isRendererContextLost()) {
    syncCelestialCamera(ctx);
    if (transitTunnel.active) transitTunnel.syncLens(camera);
    postfx.render();
    needsRender = false;
    lastRenderWallMs = performance.now();
  }
}

function onContextLost(e) {
  try { e?.preventDefault?.(); } catch { /* ignore */ }
  if (contextLost) {
    if (document.hidden !== true && recoveryTimer === null) {
      scheduleContextRecovery(RECOVERY_RETRY_DELAYS_MS[0]);
    }
    return;
  }
  contextLost = true;
  ctx.settingsApi.resetFps();
  recoveryAttempts = 0;
  // Hide the dead canvas immediately so Chrome never paints its white broken-canvas
  // surface + corner icon over the dark #000 page background.
  if (renderer?.domElement?.style) renderer.domElement.style.visibility = 'hidden';
  clearPhysicalFire(ctx);
  if (!ctx.flags.paused) {
    pausedByContextLoss = true;
    setPaused(true);
  }
  setRecoveryOverlayVisible(true, 'Restoring the 3D view after display sleep or GPU reset…');
  if (document.hidden !== true) {
    scheduleContextRecovery(RECOVERY_RETRY_DELAYS_MS[0]);
  }
}

function onContextRestored() {
  clearRecoveryTimer();
  if (isRendererContextLost()) {
    if (document.hidden !== true) scheduleContextRecovery(RECOVERY_RETRY_DELAYS_MS[0]);
    return;
  }
  try {
    rebuildGpuResources();
    finishContextRecovery();
  } catch (err) {
    console.warn('WebSim: failed to rebuild GPU resources after context restore.', err);
    contextLost = true;
    if (renderer?.domElement?.style) renderer.domElement.style.visibility = 'hidden';
    setRecoveryOverlayVisible(true, 'Restoring the 3D view after display sleep or GPU reset…');
    if (document.hidden !== true) scheduleContextRecovery(RECOVERY_RETRY_DELAYS_MS[0]);
  }
}

function detachCanvasListeners(canvas) {
  if (!canvas || typeof canvas.removeEventListener !== 'function') return;
  canvas.removeEventListener('webglcontextlost', onContextLost, false);
  canvas.removeEventListener('webglcontextrestored', onContextRestored, false);
}

function attachCanvasListeners(canvas) {
  if (!canvas || typeof canvas.addEventListener !== 'function') return;
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);
}

function recreateRenderer() {
  if (!contextLost || document.hidden === true) return;
  if (!isRendererContextLost()) {
    onContextRestored();
    return;
  }
  recoveryAttempts += 1;
  let swapped = false;
  let oldRenderer = renderer;
  let nextRenderer = null;
  try {
    withoutGlobalRandom(() => {
      nextRenderer = createWebGLRenderer({ fatalOnFail: false });
      if (!nextRenderer || isRendererContextLost(nextRenderer)) {
        try { nextRenderer?.dispose?.(); } catch { /* ignore */ }
        throw new Error('Replacement WebGL context unavailable');
      }
      oldRenderer.setAnimationLoop?.(null);
      detachCanvasListeners(oldRenderer.domElement);
      try { postfx?.dispose?.(); } catch { /* ignore */ }
      try { oldRenderer.dispose?.(); } catch { /* ignore */ }
      try { oldRenderer.domElement?.remove?.(); } catch { /* ignore */ }

      renderer = nextRenderer;
      ctx.renderer = renderer;
      if (renderer.domElement?.style) renderer.domElement.style.visibility = 'hidden';
      const appEl = document.getElementById('app');
      appEl?.appendChild(renderer.domElement);
      attachCanvasListeners(renderer.domElement);
      swapped = true;

      rebuildGpuResources();
      renderer.setAnimationLoop(frameLoop);
    });
    finishContextRecovery();
  } catch (err) {
    console.warn('WebSim: automatic WebGL renderer replacement failed.', err);
    if (!swapped && nextRenderer && nextRenderer !== renderer) {
      try { nextRenderer.dispose?.(); } catch { /* ignore */ }
      try { nextRenderer.domElement?.remove?.(); } catch { /* ignore */ }
    }
    if (recoveryAttempts < RECOVERY_RETRY_DELAYS_MS.length) {
      scheduleContextRecovery(RECOVERY_RETRY_DELAYS_MS[recoveryAttempts]);
    } else {
      setRecoveryOverlayVisible(
        true,
        'The browser could not restore WebGL automatically after sleep. Click RELOAD to resume.',
      );
      try { recoveryReloadBtn.focus(); } catch { /* ignore */ }
    }
  }
}

function handleWakeOrFocus() {
  if (document.hidden === true) return;
  clock.getDelta();
  syncViewportSize();
  needsRender = true;
  if (isRendererContextLost()) {
    if (!contextLost) {
      onContextLost(null);
    } else if (recoveryTimer === null && recoveryAttempts < RECOVERY_RETRY_DELAYS_MS.length) {
      scheduleContextRecovery(RECOVERY_RETRY_DELAYS_MS[recoveryAttempts]);
    }
  } else if (contextLost) {
    onContextRestored();
  }
}

attachCanvasListeners(renderer.domElement);
document.addEventListener('visibilitychange', () => {
  // A hidden tab can suspend the animation loop without another callback.
  ctx.settingsApi.resetFps();
  handleWakeOrFocus();
});
window.addEventListener('focus', handleWakeOrFocus);

// Fatal trap (index.html): errors after this flag are mid-session, not startup.
window.__rimwardBooted = true;
