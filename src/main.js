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
import { initHail } from './systems/hail.js';
import { initHud } from './systems/hud.js';
import { initPerf } from './systems/perf.js';
import { initSong } from './systems/song.js';
import { initModelsBrowser } from './systems/modelsbrowser.js';
import { configureShipAssets } from './systems/ship-assets.js';
import { configureStationAssets } from './systems/station-assets.js';
import { configureGateAssets } from './systems/gate-assets.js';
import { configureLandmarkAssets } from './systems/landmark-assets.js';
import { applyShipLighting, applyShipToneMapping } from './systems/ship-lighting.js';
import { createPostFx } from './systems/postfx.js';
import { createGateTransitTunnel } from './systems/gate-transit-tunnel.js';
import { createGateTransitPass } from './systems/gate-transit-pass.js';
import { attachGateTransitPostFx } from './systems/gate-transit.js';
import { attachCelestialLayer, syncCelestialCamera } from './systems/celestial-layer.js';

// Input + simulation systems
import { initControls, agentControlClear, clearPhysicalFire } from './systems/controls.js';
import { decodeKeyCode } from './systems/key-code.js';
import { overlayIsOpen, settingsOwnsScreen, titleOwnsScreen } from './systems/overlay-policy.js';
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
import { initGalaxyChart } from './systems/galaxychart.js';
import { initHoldManifest } from './systems/hold-manifest.js';
import { initAgentApi } from './systems/agent-api.js';
import { initWakes } from './systems/wakes.js';
import { SYSTEMS } from './game/state.js';

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (err) {
  // MSAA context allocation can fail under GPU memory pressure (or a
  // half-crashed GPU process) even when a plain context would succeed —
  // retry once without antialiasing before declaring WebGL unavailable.
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false });
    console.warn('WebSim: antialiased WebGL context failed; running without MSAA.', err);
  } catch (err2) {
    window.__websimFatal?.(
      'WebGL is unavailable in this browser, so the sim cannot render.\n\n' +
        String(err2) +
        '\n\nCheck chrome://gpu — "WebGL" should say Hardware accelerated. If hardware acceleration is disabled (Settings → System), enable it and relaunch.',
    );
    throw err2;
  }
}
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
applyShipToneMapping(renderer);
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
  0.5,
  20000,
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
const postfx = createPostFx(renderer, scene, camera, {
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
  ['galaxyChart', initGalaxyChart],
  ['holdManifest', initHoldManifest],
  ['modelsBrowser', initModelsBrowser],
  ['agentApi', initAgentApi],
  ['hud', initHud],
  ['perf', initPerf],
];
const systems = systemDefs.map(([name, init]) => ({ name, update: init(ctx)?.update }));

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  celestialCamera.aspect = camera.aspect;
  celestialCamera.updateProjectionMatrix();
  transitTunnel.syncLens(camera);
  renderer.setSize(window.innerWidth, window.innerHeight);
  postfx.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  ctx.elapsed += dt;
  // Issue #121: stamp the frame so observe() can tell a suspended loop (a
  // hidden pane renders nothing) from a paused or crashed simulation.
  const frameWallMs = performance.now();
  ctx.frameGapMs = ctx.frameWallMs > 0 ? frameWallMs - ctx.frameWallMs : 0;
  ctx.frameWallMs = frameWallMs;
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
  syncCelestialCamera(ctx);
  if (transitTunnel.active) transitTunnel.syncLens(camera);
  if (ctx.perf) {
    ctx.perf.beginRender();
    postfx.render();
    ctx.perf.endRender();
  } else {
    postfx.render();
  }
});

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

const PAUSE_ACTIONS = Object.freeze(['resume', 'settings', 'berth', 'title']);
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
addPauseButton('settings', 'SETTINGS');
addPauseButton('berth', 'BERTH RECORDS');
addPauseButton('title', 'TITLE');
document.body.appendChild(pauseEl);

function pauseCovered() {
  try {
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

// Fatal trap (index.html): errors after this flag are mid-session, not startup.
window.__rimwardBooted = true;