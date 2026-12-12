import { SYSTEMS, FACTIONS } from '../game/state.js';
import { styleFor } from '../game/faction-style.js';
import { destJumpRefused } from '../game/jump.js';
import { berthHeld, settingsOwnsScreen } from './overlay-policy.js';
import { decodeKeyCode } from './key-code.js';

/**
 * Gate Transit Visual Controller — drives the WebGL2 HDR ShaderPass (bound by
 * main.js via attachGateTransitPostFx from gate-transit-pass.js), renders the
 * diegetic telemetry reticle overlay, and provides a 2D Canvas fallback when
 * HDR PostFX is unavailable (WebGL1 / software / headless).
 *
 * Zero Three.js or postprocessing imports: importing this module from gate.js
 * never constructs Three.js objects or touches global Math.random.
 */

// Shared postfx binding set by main.js when WebGL2 EffectComposer is active.
// Stored on globalThis via Symbol.for so duplicate module instances (e.g. Vite
// dev server resolving `/src/...` and `/@fs/...` under mixed Windows path
// casing, or HMR) still share the live ShaderPass + PostFX handle without
// adding fields to ctx.
const GATE_TRANSIT_POSTFX_KEY = Symbol.for('rimward.gateTransitPostFx');

function getPostFxSlot() {
  let slot = globalThis[GATE_TRANSIT_POSTFX_KEY];
  if (!slot) {
    slot = { pass: null, postfx: null, tunnel: null, byCtx: new WeakMap() };
    globalThis[GATE_TRANSIT_POSTFX_KEY] = slot;
  }
  return slot;
}

/**
 * Bind the live main.js transit ShaderPass, PostFX handle, and 3D warp tunnel
 * so gate.js can drive HDR uniforms, 3D wormhole flight & dynamic bloom
 * without adding fields to ctx.
 */
export function attachGateTransitPostFx(transitPass, postfx, ctx = null, tunnel = null) {
  const slot = getPostFxSlot();
  const entry = { pass: transitPass || null, postfx: postfx || null, tunnel: tunnel || null };
  slot.pass = entry.pass;
  slot.postfx = entry.postfx;
  slot.tunnel = entry.tunnel;
  if (ctx && typeof ctx === 'object') {
    if (entry.pass || entry.postfx || entry.tunnel) slot.byCtx.set(ctx, entry);
    else slot.byCtx.delete(ctx);
  }
}

function resolveBoundPostFx(ctx) {
  const slot = getPostFxSlot();
  if (ctx && typeof ctx === 'object') {
    const byCtx = slot.byCtx.get(ctx);
    if (byCtx) return byCtx;
  }
  return slot;
}

function hexToCss(hex, alpha = 1) {
  const n = typeof hex === 'number' && Number.isFinite(hex) ? hex : 0xffb454;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

function lerpHexCss(hexA, hexB, t, alpha = 1) {
  const k = Math.max(0, Math.min(1, t));
  const a = typeof hexA === 'number' && Number.isFinite(hexA) ? hexA : 0xffb454;
  const b = typeof hexB === 'number' && Number.isFinite(hexB) ? hexB : 0x58c49a;
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * k);
  return alpha >= 1 ? `rgb(${r},${g},${bl})` : `rgba(${r},${g},${bl},${alpha})`;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Velocity profile across p in [0, 1]: surges into the fold, crests across the
 * system swap, then decelerates smoothly into emergence.
 */
function transitSpeedAt(p) {
  const accel = smoothstep(0.0, 0.42, p);
  const decel = 1 - smoothstep(0.58, 1.0, p);
  return 0.45 + 2.25 * accel * decel;
}

function ensureTransitStyles() {
  if (typeof document === 'undefined') return;
  if (typeof document.getElementById === 'function' && document.getElementById('rw-transit-style')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'rw-transit-style';
  style.textContent = `
/* Suppress the legacy center jump progress box so it never overlaps the cinematic transit telemetry. */
#hud .rw-jump {
  opacity: 0 !important;
}
.rw-transit-overlay {
  position: fixed;
  inset: 0;
  display: none;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: clamp(28px, 6.5vh, 72px);
  z-index: 40;
  pointer-events: none;
  overflow: hidden;
  font-family: 'Cascadia Mono', Consolas, 'Courier New', monospace;
  user-select: none;
}
.rw-transit-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: none;
  pointer-events: none;
}
.rw-transit-reticle {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  will-change: transform, opacity;
}
.rw-transit-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 14px 42px 16px;
  text-align: center;
  max-width: min(620px, 90vw);
  background: linear-gradient(90deg, rgba(2, 7, 15, 0) 0%, rgba(2, 7, 15, 0.72) 18%, rgba(2, 7, 15, 0.78) 50%, rgba(2, 7, 15, 0.72) 82%, rgba(2, 7, 15, 0) 100%);
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 12%, #000 88%, transparent 100%);
  mask-image: linear-gradient(90deg, transparent 0%, #000 12%, #000 88%, transparent 100%);
  will-change: transform, opacity;
}
.rw-transit-eyebrow {
  font-size: 10px;
  letter-spacing: 0.30em;
  text-transform: uppercase;
  color: rgba(214, 232, 246, 0.80);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.95);
}
.rw-transit-title {
  font-size: clamp(18px, 2.6vw, 28px);
  font-weight: 500;
  letter-spacing: 0.34em;
  text-indent: 0.34em;
  text-transform: uppercase;
  color: #f8fcff;
  text-shadow: 0 0 20px var(--rw-transit-glow, rgba(255, 184, 77, 0.85)), 0 2px 12px rgba(0, 0, 0, 0.95);
  line-height: 1.15;
}
.rw-transit-sub {
  font-size: 10px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--rw-transit-beacon, #ffe0b0);
  opacity: 0.92;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.95);
}
.rw-transit-rail-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
  width: min(360px, 76vw);
  margin-top: 4px;
}
.rw-transit-phase {
  flex: 0 0 auto;
  font-size: 10px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: rgba(226, 240, 250, 0.86);
  min-width: 116px;
  text-align: right;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.95);
}
.rw-transit-track {
  position: relative;
  flex: 1 1 auto;
  height: 2px;
  background: rgba(220, 236, 248, 0.26);
  overflow: hidden;
  box-shadow: 0 0 8px rgba(0, 0, 0, 0.8);
}
.rw-transit-fill {
  height: 100%;
  width: 0%;
  background: var(--rw-transit-glow, #ffb454);
  box-shadow: 0 0 12px var(--rw-transit-glow, #ffb454);
}
.rw-transit-pct {
  flex: 0 0 auto;
  font-size: 10px;
  letter-spacing: 0.16em;
  color: rgba(226, 240, 250, 0.88);
  min-width: 36px;
  text-align: left;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.95);
}
.rw-transit-overlay.is-selecting {
  align-items: center;
  padding-bottom: 0;
  pointer-events: auto;
}
.rw-transit-select {
  position: relative;
  display: none;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  width: min(460px, 90vw);
  padding: 22px 24px 18px;
  background: rgba(4, 10, 20, 0.82);
  border: 1px solid var(--rw-transit-glow, rgba(255, 184, 77, 0.55));
  box-shadow: 0 0 36px rgba(0, 0, 0, 0.72), inset 0 0 24px rgba(255, 190, 96, 0.06);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #eef6ff;
  pointer-events: auto;
}
.rw-transit-select-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-align: center;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(210, 232, 248, 0.14);
}
.rw-transit-select-eyebrow {
  font-size: 10px;
  letter-spacing: 0.28em;
  text-transform: uppercase;
  color: var(--rw-transit-beacon, #ffe0b0);
  opacity: 0.9;
}
.rw-transit-select-title {
  font-size: clamp(16px, 2.2vw, 22px);
  font-weight: 500;
  letter-spacing: 0.26em;
  text-indent: 0.26em;
  text-transform: uppercase;
  color: #f8fcff;
  text-shadow: 0 0 18px var(--rw-transit-glow, rgba(255, 184, 77, 0.7));
}
.rw-transit-select-hint {
  font-size: 10px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: rgba(196, 218, 236, 0.68);
}
.rw-transit-routes {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rw-transit-route {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 11px 14px;
  background: rgba(10, 20, 34, 0.72);
  border: 1px solid rgba(200, 224, 244, 0.18);
  color: #f4f9ff;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease, transform 140ms ease, box-shadow 140ms ease;
}
.rw-transit-route:hover,
.rw-transit-route:focus-visible,
.rw-transit-route.is-focused {
  outline: none;
  background: rgba(18, 34, 54, 0.88);
  border-color: var(--rw-route-glow, #ffb454);
  box-shadow: 0 0 18px rgba(0, 0, 0, 0.45), inset 0 0 14px rgba(255, 255, 255, 0.05);
  transform: translateX(3px);
}
.rw-transit-route.is-refused {
  opacity: 0.56;
  border-color: rgba(232, 98, 92, 0.35);
}
.rw-transit-route-key {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  font-size: 11px;
  font-weight: 600;
  color: #f8fcff;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(214, 232, 248, 0.28);
}
.rw-transit-route-pip {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rw-route-glow, #ffb454);
  box-shadow: 0 0 10px var(--rw-route-glow, #ffb454);
}
.rw-transit-route-body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rw-transit-route-name {
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #f8fcff;
}
.rw-transit-route-meta {
  font-size: 10px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(196, 220, 238, 0.74);
}
.rw-transit-route-tag {
  flex: 0 0 auto;
  padding: 2px 7px;
  font-size: 9px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  border: 1px solid rgba(114, 214, 178, 0.55);
  color: #9bf0d0;
  background: rgba(20, 68, 56, 0.45);
}
.rw-transit-route-tag.is-refused {
  border-color: rgba(235, 108, 102, 0.58);
  color: #ffaaa5;
  background: rgba(88, 22, 22, 0.52);
}
.rw-transit-select-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(210, 232, 248, 0.12);
}
.rw-transit-select-msg {
  font-size: 10px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #ffaaa5;
  min-height: 14px;
}
.rw-transit-abort {
  flex: 0 0 auto;
  padding: 6px 12px;
  font-family: inherit;
  font-size: 10px;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: rgba(214, 232, 246, 0.82);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(214, 232, 246, 0.24);
  cursor: pointer;
}
.rw-transit-abort:hover,
.rw-transit-abort:focus-visible {
  outline: none;
  color: #ffffff;
  border-color: rgba(214, 232, 246, 0.62);
  background: rgba(255, 255, 255, 0.10);
}
`;
  const mount = document.head || document.body;
  if (mount && typeof mount.appendChild === 'function') {
    mount.appendChild(style);
  }
}

/**
 * Resolve system visual identity safely for any authored or generated system id.
 */
function resolveSystemPalette(sysId) {
  const def = (typeof sysId === 'string' && Object.hasOwn(SYSTEMS, sysId)) ? SYSTEMS[sysId] : null;
  const facKey = def?.faction || 'independent';
  const fac = Object.hasOwn(FACTIONS, facKey) ? FACTIONS[facKey] : null;
  const st = styleFor(facKey);
  return {
    id: sysId || '',
    name: def?.name || String(sysId || 'Unknown'),
    factionKey: facKey,
    factionName: fac?.name || 'Independent',
    band: typeof def?.band === 'number' && Number.isFinite(def.band) ? def.band : 0,
    glow: st.glow,
    accent: st.accent,
    beacon: st.beacon,
    sunColor: typeof def?.sunColor === 'number' && Number.isFinite(def.sunColor) ? def.sunColor : st.beacon,
  };
}

/**
 * Pure deterministic streak table for the WebGL1 2D fallback canvas (no Math.random).
 */
function buildFallbackStreaks(count) {
  const list = [];
  let s = 0x2f6e2b1;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    list.push({
      angle: next() * Math.PI * 2,
      phase: next(),
      speed: 0.75 + next() * 1.15,
      width: 0.8 + next() * 1.4,
      mix: next(),
    });
  }
  return list;
}

const FALLBACK_STREAKS = buildFallbackStreaks(140);

/**
 * Controller mounted inside initGate(ctx). Drives both the WebGL2 HDR ShaderPass
 * (when available), the crisp diegetic telemetry overlay (+ 2D fallback), and
 * the multi-destination slipstream destination picker.
 */
export function createGateTransitController(ctx, callbacks = {}) {
  ensureTransitStyles();
  const onSelectDestination = typeof callbacks.onSelectDestination === 'function'
    ? callbacks.onSelectDestination
    : null;
  const onAbortSelection = typeof callbacks.onAbortSelection === 'function'
    ? callbacks.onAbortSelection
    : null;

  // --- Diegetic Transit Telemetry DOM (text-safe: textContent only) ---
  const overlay = document.createElement('div');
  overlay.className = 'rw-transit-overlay';
  overlay.style.cssText =
    'position:fixed;inset:0;display:none;align-items:flex-end;justify-content:center;' +
    'opacity:0;z-index:40;pointer-events:none;';
  overlay.setAttribute('aria-hidden', 'true');

  // WebGL1 fallback canvas (kept display:none whenever live 3D tunnel is active).
  const fbCanvas = document.createElement('canvas');
  fbCanvas.className = 'rw-transit-canvas';
  overlay.appendChild(fbCanvas);
  const fbCtx = typeof fbCanvas.getContext === 'function' ? fbCanvas.getContext('2d') : null;

  // Peripheral viewport corner brackets (leaves central 3D wormhole 100% open).
  const svgNS = 'http://www.w3.org/2000/svg';
  const reticle = document.createElementNS(svgNS, 'svg');
  reticle.setAttribute('class', 'rw-transit-reticle');
  reticle.setAttribute('viewBox', '0 0 1000 560');
  reticle.setAttribute('preserveAspectRatio', 'none');
  reticle.setAttribute('aria-hidden', 'true');

  const bracketPath = document.createElementNS(svgNS, 'path');
  bracketPath.setAttribute(
    'd',
    'M 46 86 L 46 38 L 106 38 ' +
    'M 894 38 L 954 38 L 954 86 ' +
    'M 46 474 L 46 522 L 106 522 ' +
    'M 894 522 L 954 522 L 954 474',
  );
  bracketPath.setAttribute('fill', 'none');
  bracketPath.setAttribute('stroke', 'currentColor');
  bracketPath.setAttribute('stroke-width', '1.4');
  bracketPath.setAttribute('stroke-opacity', '0.42');
  reticle.appendChild(bracketPath);
  overlay.appendChild(reticle);

  const card = document.createElement('div');
  card.className = 'rw-transit-card';

  const eyebrow = document.createElement('div');
  eyebrow.className = 'rw-transit-eyebrow';
  card.appendChild(eyebrow);

  const title = document.createElement('div');
  title.className = 'rw-transit-title';
  card.appendChild(title);

  const sub = document.createElement('div');
  sub.className = 'rw-transit-sub';
  card.appendChild(sub);

  const railWrap = document.createElement('div');
  railWrap.className = 'rw-transit-rail-wrap';

  const phaseEl = document.createElement('div');
  phaseEl.className = 'rw-transit-phase';
  railWrap.appendChild(phaseEl);

  const track = document.createElement('div');
  track.className = 'rw-transit-track';
  const fill = document.createElement('div');
  fill.className = 'rw-transit-fill';
  track.appendChild(fill);
  railWrap.appendChild(track);

  const pctEl = document.createElement('div');
  pctEl.className = 'rw-transit-pct';
  railWrap.appendChild(pctEl);

  card.appendChild(railWrap);
  overlay.appendChild(card);

  // --- Multi-destination slipstream destination picker (text-safe DOM) ---
  const selectPanel = document.createElement('div');
  selectPanel.className = 'rw-transit-select';
  selectPanel.setAttribute('role', 'dialog');
  selectPanel.setAttribute('aria-modal', 'true');
  selectPanel.setAttribute('aria-label', 'Select gate destination');

  const selectHead = document.createElement('div');
  selectHead.className = 'rw-transit-select-head';
  const selectEyebrow = document.createElement('div');
  selectEyebrow.className = 'rw-transit-select-eyebrow';
  const selectTitle = document.createElement('div');
  selectTitle.className = 'rw-transit-select-title';
  selectTitle.textContent = 'SELECT DESTINATION';
  const selectHint = document.createElement('div');
  selectHint.className = 'rw-transit-select-hint';
  selectHead.appendChild(selectEyebrow);
  selectHead.appendChild(selectTitle);
  selectHead.appendChild(selectHint);
  selectPanel.appendChild(selectHead);

  const routesList = document.createElement('div');
  routesList.className = 'rw-transit-routes';
  selectPanel.appendChild(routesList);

  const selectFoot = document.createElement('div');
  selectFoot.className = 'rw-transit-select-foot';
  const selectMsg = document.createElement('div');
  selectMsg.className = 'rw-transit-select-msg';
  const abortBtn = document.createElement('button');
  abortBtn.type = 'button';
  abortBtn.className = 'rw-transit-abort';
  abortBtn.textContent = 'EXIT GATE [ESC]';
  if (typeof abortBtn.addEventListener === 'function') {
    abortBtn.addEventListener('click', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      if (ctx.flags?.paused || settingsMutexOwns()) return;
      if (onAbortSelection) onAbortSelection();
    });
  }
  selectFoot.appendChild(selectMsg);
  selectFoot.appendChild(abortBtn);
  selectPanel.appendChild(selectFoot);
  overlay.appendChild(selectPanel);

  if (document.body && typeof document.body.appendChild === 'function') {
    document.body.appendChild(overlay);
  }

  // Runtime state (zero per-frame heap allocations).
  let active = false;
  let selectingUi = false;
  let renderedSelectKey = '';
  let selectRoutes = [];
  let routeButtons = [];
  let focusedIndex = 0;
  let previewDestId = null;
  let travel = 0;
  let originPal = resolveSystemPalette('freehold');
  let destPal = resolveSystemPalette('veridian');
  let configuredFor = null;
  let lastFadeStep = -1;
  let lastPct = -1;
  let lastPhase = '';
  let lastHudOpacity = '';
  let fbVisible = false;
  let fbW = 0;
  let fbH = 0;

  function settingsMutexOwns() {
    try {
      if (settingsOwnsScreen()) return true;
      if (ctx.settingsApi && typeof ctx.settingsApi.isOpen === 'function' && ctx.settingsApi.isOpen() === true) {
        return true;
      }
    } catch {
      /* fail open */
    }
    return false;
  }

  function updateFocusedRow(nextIdx) {
    if (!selectRoutes.length) return;
    const len = selectRoutes.length;
    focusedIndex = ((nextIdx % len) + len) % len;
    for (let i = 0; i < routeButtons.length; i++) {
      routeButtons[i].classList?.toggle('is-focused', i === focusedIndex);
    }
    const id = selectRoutes[focusedIndex];
    if (id && id !== previewDestId) {
      previewDestId = id;
      applyPalette(ctx.world?.currentSystem, id);
    }
  }

  function triggerPick(destId) {
    if (!onSelectDestination || !destId) return;
    if (ctx.flags?.paused || berthHeld(ctx) || settingsMutexOwns()) return;
    const res = onSelectDestination(destId);
    if (res && res.refused) {
      const pal = resolveSystemPalette(destId);
      selectMsg.textContent = pal.name + ' — NO PASSAGE';
    }
  }

  function renderSelectRoutes(originId, routes) {
    const originInfo = resolveSystemPalette(originId);
    selectEyebrow.textContent = 'JUNCTION SLIPSTREAM · ' + originInfo.name;
    selectHint.textContent = routes.length <= 9
      ? 'CLICK OR PRESS 1–' + routes.length + ' · ESC TO EXIT'
      : 'CLICK A DESTINATION · ESC TO EXIT';
    selectMsg.textContent = '';

    while (routesList.firstChild) routesList.removeChild(routesList.firstChild);
    selectRoutes = routes.slice();
    routeButtons = [];

    const nav = ctx.world && ctx.world.nav;
    const plottedHop = nav && Array.isArray(nav.path) && nav.path.length >= 2 ? nav.path[1] : null;
    let initialIdx = 0;

    for (let i = 0; i < routes.length; i++) {
      const destId = routes[i];
      const pal = resolveSystemPalette(destId);
      const refused = destJumpRefused(destId, ctx.world?.reputation);
      const isNextHop = plottedHop === destId;
      if (isNextHop) initialIdx = i;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rw-transit-route' + (refused ? ' is-refused' : '');
      btn.dataset.dest = destId;
      btn.dataset.routeIndex = String(i);
      if (typeof btn.style?.setProperty === 'function') {
        btn.style.setProperty('--rw-route-glow', hexToCss(pal.glow, 0.92));
      }

      const keyBadge = document.createElement('span');
      keyBadge.className = 'rw-transit-route-key';
      keyBadge.textContent = i < 9 ? String(i + 1) : '·';
      btn.appendChild(keyBadge);

      const pip = document.createElement('span');
      pip.className = 'rw-transit-route-pip';
      btn.appendChild(pip);

      const body = document.createElement('span');
      body.className = 'rw-transit-route-body';
      const nameEl = document.createElement('span');
      nameEl.className = 'rw-transit-route-name';
      nameEl.textContent = pal.name;
      const metaEl = document.createElement('span');
      metaEl.className = 'rw-transit-route-meta';
      const bandLabel = pal.band > 0 ? ('BAND ' + pal.band) : 'CORE LANE';
      metaEl.textContent = pal.factionName + ' · ' + bandLabel;
      body.appendChild(nameEl);
      body.appendChild(metaEl);
      btn.appendChild(body);

      if (refused) {
        const tag = document.createElement('span');
        tag.className = 'rw-transit-route-tag is-refused';
        tag.textContent = 'NO PASSAGE';
        btn.appendChild(tag);
      } else if (isNextHop) {
        const tag = document.createElement('span');
        tag.className = 'rw-transit-route-tag';
        tag.textContent = 'ROUTE';
        btn.appendChild(tag);
      }

      const rowIndex = i;
      if (typeof btn.addEventListener === 'function') {
        btn.addEventListener('mouseenter', () => updateFocusedRow(rowIndex));
        btn.addEventListener('focus', () => updateFocusedRow(rowIndex));
        btn.addEventListener('click', (e) => {
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          triggerPick(destId);
        });
      }

      routesList.appendChild(btn);
      routeButtons.push(btn);
    }

    previewDestId = null;
    updateFocusedRow(initialIdx);
  }

  function hideSelectPanel() {
    if (!selectingUi) return;
    selectingUi = false;
    renderedSelectKey = '';
    selectRoutes = [];
    routeButtons = [];
    previewDestId = null;
    selectPanel.style.display = 'none';
    card.style.display = '';
    overlay.classList?.remove('is-selecting');
    overlay.style.alignItems = 'flex-end';
    overlay.style.pointerEvents = 'none';
    overlay.setAttribute('aria-hidden', 'true');
  }

  function onSelectKeyDown(e) {
    try {
      if (!ctx.gate || ctx.gate.selecting !== true) return;
      if (e.repeat) return;
      if (ctx.flags?.paused || berthHeld(ctx) || settingsMutexOwns()) return;
      const code = decodeKeyCode(e);
      if (!code) return;
      if (code === 'Escape') {
        e.preventDefault?.();
        e.stopPropagation?.();
        if (onAbortSelection) onAbortSelection();
        return;
      }
      if (code === 'ArrowDown' || code === 'KeyS') {
        e.preventDefault?.();
        e.stopPropagation?.();
        updateFocusedRow(focusedIndex + 1);
        return;
      }
      if (code === 'ArrowUp' || code === 'KeyW') {
        e.preventDefault?.();
        e.stopPropagation?.();
        updateFocusedRow(focusedIndex - 1);
        return;
      }
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault?.();
        e.stopPropagation?.();
        const destId = selectRoutes[focusedIndex];
        if (destId) triggerPick(destId);
        return;
      }
      let digit = -1;
      if (code.length === 6 && code.startsWith('Digit')) {
        digit = code.charCodeAt(5) - 48;
      } else if (code.length === 7 && code.startsWith('Numpad')) {
        digit = code.charCodeAt(6) - 48;
      }
      if (digit >= 1 && digit <= 9) {
        const idx = digit - 1;
        if (idx < selectRoutes.length) {
          e.preventDefault?.();
          e.stopPropagation?.();
          triggerPick(selectRoutes[idx]);
        }
      }
    } catch {
      /* never throw from destination selector keys */
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', onSelectKeyDown, true);
  }

  function hasLiveTunnel() {
    const bound = resolveBoundPostFx(ctx);
    return !!(bound.tunnel && bound.postfx);
  }

  function hasLiveWebGLPass() {
    const bound = resolveBoundPostFx(ctx);
    return !!(bound.pass && bound.postfx && bound.postfx.enabled === true);
  }

  function setHudOpacity(val) {
    if (val === lastHudOpacity) return;
    lastHudOpacity = val;
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const hudEl = document.getElementById('hud');
    if (hudEl && hudEl.style) {
      hudEl.style.opacity = val;
    }
  }

  function applyPalette(originId, destId) {
    originPal = resolveSystemPalette(originId);
    destPal = resolveSystemPalette(destId);

    const glowCss = hexToCss(destPal.glow, 0.9);
    const beaconCss = hexToCss(destPal.beacon, 0.96);
    if (typeof overlay.style?.setProperty === 'function') {
      overlay.style.setProperty('--rw-transit-glow', glowCss);
      overlay.style.setProperty('--rw-transit-beacon', beaconCss);
    }
    reticle.style.color = hexToCss(destPal.glow, 1);

    eyebrow.textContent = 'GATE TRANSIT · ' + originPal.name + ' →';
    title.textContent = destPal.name;
    const bandText = destPal.band > 0 ? (' · BAND ' + destPal.band) : ' · CORE LANE';
    sub.textContent = destPal.factionName + ' Space' + bandText;

    const bound = resolveBoundPostFx(ctx);
    if (bound.tunnel && typeof bound.tunnel.setPalette === 'function') {
      bound.tunnel.setPalette(originPal, destPal);
    }
    if (bound.pass && bound.pass.uniforms) {
      const u = bound.pass.uniforms;
      u.uOriginGlow.value.setHex(originPal.glow);
      u.uDestGlow.value.setHex(destPal.glow);
      u.uDestSun.value.setHex(destPal.sunColor);
    }
  }

  function drawFallback2d(p, speed, reducedMotion) {
    if (!fbCtx) return;
    const w = Math.max(1, Math.round(window.innerWidth || 1280));
    const h = Math.max(1, Math.round(window.innerHeight || 720));
    if (w !== fbW || h !== fbH) {
      fbW = w;
      fbH = h;
      fbCanvas.width = w;
      fbCanvas.height = h;
    }

    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.hypot(cx, cy) + 24;
    const handoff = smoothstep(0.28, 0.70, p);

    fbCtx.clearRect(0, 0, w, h);

    if (reducedMotion) {
      const alpha = p < 0.36
        ? smoothstep(0.0, 0.36, p)
        : (p > 0.64 ? 1 - smoothstep(0.64, 1.0, p) : 1);
      const grad = fbCtx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
      grad.addColorStop(0, lerpHexCss(originPal.glow, destPal.glow, handoff, alpha * 0.28));
      grad.addColorStop(0.55, lerpHexCss(originPal.accent, destPal.accent, handoff, alpha * 0.16));
      grad.addColorStop(1, `rgba(2,5,12,${(alpha * 0.98).toFixed(3)})`);
      fbCtx.fillStyle = `rgba(2,5,12,${alpha.toFixed(3)})`;
      fbCtx.fillRect(0, 0, w, h);
      fbCtx.fillStyle = grad;
      fbCtx.fillRect(0, 0, w, h);
      return;
    }

    const alpha = p < 0.42
      ? smoothstep(0.0, 0.42, p)
      : (p > 0.58 ? 1 - smoothstep(0.58, 0.96, p) : 1);

    fbCtx.fillStyle = `rgba(2,5,12,${(alpha * 0.96).toFixed(3)})`;
    fbCtx.fillRect(0, 0, w, h);

    // Volumetric radial tunnel wash (dark throat -> glowing plasma wall -> deep edge).
    const rad = fbCtx.createRadialGradient(cx, cy, maxR * 0.06, cx, cy, maxR * 0.85);
    rad.addColorStop(0, `rgba(2,4,10,${(alpha * 0.95).toFixed(3)})`);
    rad.addColorStop(0.16, lerpHexCss(originPal.glow, destPal.glow, handoff, alpha * 0.52));
    rad.addColorStop(0.45, lerpHexCss(originPal.accent, destPal.accent, handoff, alpha * 0.30));
    rad.addColorStop(1, 'rgba(2,5,12,0)');
    fbCtx.fillStyle = rad;
    fbCtx.fillRect(0, 0, w, h);

    fbCtx.save();
    fbCtx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 11; i++) {
      const phase = ((i / 11) + travel * 0.52) % 1;
      const rr = (0.09 + Math.pow(phase, 2.3) * 0.91) * maxR;
      const ringA = Math.sin(phase * Math.PI) * alpha * 0.65;
      if (ringA <= 0.01) continue;
      // Soft halo + crisp glowing core for each receding tunnel ring.
      fbCtx.lineWidth = 4 + phase * 12;
      fbCtx.strokeStyle = lerpHexCss(originPal.glow, destPal.glow, handoff, ringA * 0.28);
      fbCtx.beginPath();
      fbCtx.arc(cx, cy, rr, 0, Math.PI * 2);
      fbCtx.stroke();

      fbCtx.lineWidth = 1.2 + phase * 2.8;
      fbCtx.strokeStyle = lerpHexCss(originPal.sunColor, destPal.sunColor, handoff, ringA * 0.72);
      fbCtx.beginPath();
      fbCtx.arc(cx, cy, rr, 0, Math.PI * 2);
      fbCtx.stroke();
    }

    // Event horizon rim hugging the central throat.
    const throatR = Math.min(w, h) * 0.16;
    fbCtx.lineWidth = 3;
    fbCtx.strokeStyle = lerpHexCss(originPal.glow, destPal.glow, handoff, alpha * 0.75);
    fbCtx.beginPath();
    fbCtx.arc(cx, cy, throatR, 0, Math.PI * 2);
    fbCtx.stroke();

    for (let i = 0; i < FALLBACK_STREAKS.length; i++) {
      const st = FALLBACK_STREAKS[i];
      const t = (st.phase + travel * 0.58 * st.speed) % 1;
      const r0 = (0.11 + Math.pow(t, 2.15) * 0.89) * maxR;
      const len = (24 + t * 170) * Math.min(2, speed);
      const r1 = Math.max(throatR * 0.92, r0 - len);
      const sa = Math.sin(t * Math.PI) * alpha * 0.85;
      if (sa <= 0.01 || r0 <= r1) continue;
      fbCtx.strokeStyle = st.mix > 0.62
        ? lerpHexCss(originPal.sunColor, destPal.sunColor, handoff, sa)
        : lerpHexCss(originPal.glow, destPal.glow, handoff, sa);
      fbCtx.lineWidth = st.width * (0.7 + t * 1.1);
      fbCtx.beginPath();
      fbCtx.moveTo(cx + Math.cos(st.angle) * r1, cy + Math.sin(st.angle) * r1);
      fbCtx.lineTo(cx + Math.cos(st.angle) * r0, cy + Math.sin(st.angle) * r0);
      fbCtx.stroke();
    }
    fbCtx.restore();
  }

  function deactivate() {
    hideSelectPanel();
    if (!active) return;
    active = false;
    travel = 0;
    configuredFor = null;
    lastFadeStep = -1;
    lastPct = -1;
    lastPhase = '';
    overlay.style.display = 'none';
    overlay.style.opacity = (0).toFixed(3);
    if (fbVisible) {
      fbCanvas.style.display = 'none';
      fbVisible = false;
    }
    setHudOpacity('');
    const bound = resolveBoundPostFx(ctx);
    if (bound.tunnel && typeof bound.tunnel.setActive === 'function') {
      bound.tunnel.setActive(false);
    }
    if (bound.pass) {
      bound.pass.enabled = false;
    }
    if (bound.postfx && bound.postfx.bloomPass && typeof bound.postfx.baseBloomStrength === 'number') {
      bound.postfx.bloomPass.strength = bound.postfx.baseBloomStrength;
    }
  }

  function update(dt) {
    const jumping = !!(ctx.gate && ctx.gate.jumping);
    if (!jumping) {
      deactivate();
      return;
    }

    const selecting = ctx.gate.selecting === true && !ctx.gate.destination;
    const p = Math.max(0, Math.min(1, Number.isFinite(ctx.gate.progress) ? ctx.gate.progress : 0));
    const destId = ctx.gate.destination || '';
    const reducedMotion = ctx.settings?.reducedMotion === true;

    if (!active) {
      active = true;
      travel = 0;
      configuredFor = null;
      lastFadeStep = -1;
      overlay.style.display = 'flex';
    }

    if (selecting) {
      const routes = Array.isArray(ctx.gate.selectRoutes) ? ctx.gate.selectRoutes : [];
      const curSys = ctx.world?.currentSystem || '';
      const nav = ctx.world && ctx.world.nav;
      const plottedHop = nav && Array.isArray(nav.path) && nav.path.length >= 2 ? nav.path[1] : '';
      const key = curSys + '|' + plottedHop + '|' + routes.join(',');
      if (!selectingUi || key !== renderedSelectKey) {
        selectingUi = true;
        renderedSelectKey = key;
        card.style.display = 'none';
        selectPanel.style.display = 'flex';
        overlay.classList?.add('is-selecting');
        overlay.style.alignItems = 'center';
        overlay.style.pointerEvents = 'auto';
        overlay.setAttribute('aria-hidden', 'false');
        renderSelectRoutes(curSys, routes);
        configuredFor = null;
      }
    } else {
      if (selectingUi) hideSelectPanel();
      // Capture origin BEFORE midpointSwap changes ctx.world.currentSystem.
      if (destId && configuredFor !== destId) {
        configuredFor = destId;
        applyPalette(ctx.world?.currentSystem, destId);
      }
    }

    const speed = reducedMotion ? 0 : (selecting ? Math.max(1.15, transitSpeedAt(p)) : transitSpeedAt(p));
    travel += (Number.isFinite(dt) ? Math.max(0, dt) : 0) * speed;

    // 1. Drive true 3D curving wormhole tunnel + optical speed-warp ShaderPass
    //    (or 2D canvas fallback only when headless / no WebGL tunnel attached).
    const bound = resolveBoundPostFx(ctx);
    const liveTunnel = hasLiveTunnel();
    const livePass = hasLiveWebGLPass();

    if (liveTunnel) {
      if (fbVisible) {
        fbCanvas.style.display = 'none';
        fbVisible = false;
      }
      bound.tunnel.setActive(true);
      bound.tunnel.update({
        progress: p,
        travel,
        speed,
        time: ctx.elapsed || 0,
        reducedMotion,
        camera: ctx.camera,
      });
    }

    if (livePass) {
      if (fbVisible) {
        fbCanvas.style.display = 'none';
        fbVisible = false;
      }
      bound.pass.enabled = true;
      const u = bound.pass.uniforms;
      u.uProgress.value = p;
      u.uTravel.value = travel;
      u.uSpeed.value = speed;
      u.uTime.value = ctx.elapsed || 0;
      const w = window.innerWidth || 1280;
      const h = Math.max(1, window.innerHeight || 720);
      u.uAspect.value = w / h;
      u.uReducedMotion.value = reducedMotion ? 1 : 0;

      if (bound.postfx.bloomPass && typeof bound.postfx.baseBloomStrength === 'number') {
        const base = bound.postfx.baseBloomStrength;
        const swell = reducedMotion
          ? 0
          : Math.exp(-Math.pow((p - 0.50) * 4.5, 2)) * 0.10;
        bound.postfx.bloomPass.strength = base + swell;
      }
    }

    if (!liveTunnel && !livePass) {
      if (!fbVisible) {
        fbCanvas.style.display = 'block';
        fbVisible = true;
      }
      drawFallback2d(p, speed, reducedMotion);
    }

    // 2. Gracefully tuck main HUD chrome during the slipstream so transit is pure
    //    cinema, bringing it smoothly back during emergence.
    const hudFadeOut = smoothstep(0.03, 0.22, p);
    const hudFadeIn = smoothstep(0.74, 0.96, p);
    const hudAlpha = Math.max(0, Math.min(1, 1 - hudFadeOut + hudFadeIn));
    setHudOpacity(hudAlpha >= 0.995 ? '' : hudAlpha.toFixed(3));

    // 3. Quantised overlay opacity (32 steps, hits 1.000 at peak and 0.000 at ends —
    //    satisfies wave-39 zero-alloc style-write discipline & smooth telemetry fade).
    const overlayAlpha = selecting
      ? Math.max(0.85, Math.min(1, p / 0.14))
      : (p < 0.20 ? p / 0.20 : p > 0.78 ? (1 - p) / 0.22 : 1);
    const fadeStep = Math.max(0, Math.min(32, Math.round(overlayAlpha * 32)));
    if (fadeStep !== lastFadeStep) {
      lastFadeStep = fadeStep;
      overlay.style.opacity = (fadeStep / 32).toFixed(3);
    }

    if (!reducedMotion) {
      const lockScale = p < 0.34
        ? 1.05 - 0.05 * smoothstep(0.0, 0.34, p)
        : 1.0 + 0.04 * smoothstep(0.68, 0.96, p);
      reticle.style.transform = `scale(${lockScale.toFixed(4)})`;
      const cardLift = p < 0.20
        ? (1 - smoothstep(0.0, 0.20, p)) * 12
        : (p > 0.78 ? smoothstep(0.78, 0.98, p) * 10 : 0);
      card.style.transform = `translate3d(0,${cardLift.toFixed(1)}px,0)`;
    } else {
      reticle.style.transform = 'scale(1)';
      card.style.transform = 'none';
    }

    const phaseText = p < 0.28
      ? 'APERTURE LOCK'
      : (p < 0.68 ? 'SLIPSTREAM TRANSIT' : 'EMERGENCE');
    if (phaseText !== lastPhase) {
      lastPhase = phaseText;
      phaseEl.textContent = phaseText;
    }

    const pct = Math.round(p * 100);
    if (pct !== lastPct) {
      lastPct = pct;
      fill.style.width = pct + '%';
      pctEl.textContent = (pct < 10 ? '0' : '') + pct + '%';
    }
  }

  return { update, reset: deactivate };
}
