import { SYSTEMS, FACTIONS } from '../game/state.js';
import { styleFor } from '../game/faction-style.js';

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
let _boundPass = null;
let _boundPostFx = null;

/**
 * Bind the live main.js transit ShaderPass + PostFX handle so gate.js can drive
 * HDR uniforms & dynamic bloom without adding fields to ctx.
 */
export function attachGateTransitPostFx(transitPass, postfx) {
  _boundPass = transitPass || null;
  _boundPostFx = postfx || null;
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
  align-items: center;
  justify-content: center;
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
  width: min(560px, 86vw);
  height: min(320px, 52vh);
  pointer-events: none;
  will-change: transform, opacity;
}
.rw-transit-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 28px 48px;
  text-align: center;
  max-width: min(680px, 92vw);
  background: radial-gradient(ellipse 56% 52% at center, rgba(2, 6, 14, 0.58) 0%, rgba(2, 6, 14, 0.22) 52%, rgba(2, 6, 14, 0) 96%);
  will-change: transform, opacity;
}
.rw-transit-eyebrow {
  font-size: 11px;
  letter-spacing: 0.34em;
  text-transform: uppercase;
  color: rgba(226, 240, 250, 0.84);
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.95);
}
.rw-transit-title {
  font-size: clamp(22px, 3.6vw, 38px);
  font-weight: 500;
  letter-spacing: 0.38em;
  text-indent: 0.38em;
  text-transform: uppercase;
  color: #f8fcff;
  text-shadow: 0 0 24px var(--rw-transit-glow, rgba(255, 184, 77, 0.9)), 0 2px 14px rgba(0, 0, 0, 0.95);
  line-height: 1.15;
}
.rw-transit-sub {
  font-size: 11px;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--rw-transit-beacon, #ffe0b0);
  opacity: 0.94;
  text-shadow: 0 1px 12px rgba(0, 0, 0, 0.95);
}
.rw-transit-rail-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
  width: min(340px, 72vw);
  margin-top: 6px;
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
 * (when available) and the crisp diegetic telemetry overlay (+ 2D fallback).
 */
export function createGateTransitController(ctx) {
  ensureTransitStyles();

  // --- Diegetic Transit Telemetry DOM (text-safe: textContent only) ---
  const overlay = document.createElement('div');
  overlay.className = 'rw-transit-overlay';
  overlay.style.cssText =
    'position:fixed;inset:0;display:none;align-items:center;justify-content:center;' +
    'opacity:0;z-index:40;pointer-events:none;';
  overlay.setAttribute('aria-hidden', 'true');

  // WebGL1 fallback canvas (kept display:none whenever HDR ShaderPass is active).
  const fbCanvas = document.createElement('canvas');
  fbCanvas.className = 'rw-transit-canvas';
  overlay.appendChild(fbCanvas);
  const fbCtx = typeof fbCanvas.getContext === 'function' ? fbCanvas.getContext('2d') : null;

  // Minimal geometric aperture reticle brackets (SVG).
  const svgNS = 'http://www.w3.org/2000/svg';
  const reticle = document.createElementNS(svgNS, 'svg');
  reticle.setAttribute('class', 'rw-transit-reticle');
  reticle.setAttribute('viewBox', '0 0 560 320');
  reticle.setAttribute('aria-hidden', 'true');

  const bracketPath = document.createElementNS(svgNS, 'path');
  bracketPath.setAttribute(
    'd',
    'M 42 74 L 42 36 L 96 36 ' +
    'M 464 36 L 518 36 L 518 74 ' +
    'M 42 246 L 42 284 L 96 284 ' +
    'M 464 284 L 518 284 L 518 246 ' +
    'M 12 160 L 34 160 M 526 160 L 548 160',
  );
  bracketPath.setAttribute('fill', 'none');
  bracketPath.setAttribute('stroke', 'currentColor');
  bracketPath.setAttribute('stroke-width', '1.25');
  bracketPath.setAttribute('stroke-opacity', '0.58');
  reticle.appendChild(bracketPath);

  const ringEl = document.createElementNS(svgNS, 'circle');
  ringEl.setAttribute('cx', '280');
  ringEl.setAttribute('cy', '160');
  ringEl.setAttribute('r', '118');
  ringEl.setAttribute('fill', 'none');
  ringEl.setAttribute('stroke', 'currentColor');
  ringEl.setAttribute('stroke-width', '0.75');
  ringEl.setAttribute('stroke-dasharray', '6 10');
  ringEl.setAttribute('stroke-opacity', '0.32');
  reticle.appendChild(ringEl);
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

  if (document.body && typeof document.body.appendChild === 'function') {
    document.body.appendChild(overlay);
  }

  // Runtime state (zero per-frame heap allocations).
  let active = false;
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

  function hasLiveWebGLPass() {
    return !!(_boundPass && _boundPostFx && _boundPostFx.enabled === true);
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

    if (_boundPass && _boundPass.uniforms) {
      const u = _boundPass.uniforms;
      u.uOriginGlow.value.setHex(originPal.glow);
      u.uOriginAccent.value.setHex(originPal.accent);
      u.uOriginSun.value.setHex(originPal.sunColor);
      u.uDestGlow.value.setHex(destPal.glow);
      u.uDestAccent.value.setHex(destPal.accent);
      u.uDestSun.value.setHex(destPal.sunColor);
      u.uBand.value = destPal.band;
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

    fbCtx.fillStyle = `rgba(2,5,12,${alpha.toFixed(3)})`;
    fbCtx.fillRect(0, 0, w, h);

    const glowCol = lerpHexCss(originPal.glow, destPal.glow, handoff, alpha * 0.36);
    const rad = fbCtx.createRadialGradient(cx, cy, maxR * 0.08, cx, cy, maxR * 0.68);
    rad.addColorStop(0, 'rgba(2,4,10,0)');
    rad.addColorStop(0.22, glowCol);
    rad.addColorStop(1, 'rgba(2,5,12,0)');
    fbCtx.fillStyle = rad;
    fbCtx.fillRect(0, 0, w, h);

    fbCtx.save();
    fbCtx.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      const phase = ((i / 9) + travel * 0.42) % 1;
      const rr = Math.pow(phase, 2.2) * maxR;
      const ringA = Math.sin(phase * Math.PI) * alpha * 0.68;
      if (ringA <= 0.01) continue;
      fbCtx.strokeStyle = lerpHexCss(originPal.glow, destPal.glow, handoff, ringA);
      fbCtx.beginPath();
      fbCtx.arc(cx, cy, rr, 0, Math.PI * 2);
      fbCtx.stroke();
    }

    for (let i = 0; i < FALLBACK_STREAKS.length; i++) {
      const st = FALLBACK_STREAKS[i];
      const t = (st.phase + travel * 0.55 * st.speed) % 1;
      const r0 = Math.pow(t, 2.1) * maxR;
      const len = (16 + t * 130) * Math.min(2, speed);
      const r1 = Math.max(maxR * 0.09, r0 - len);
      const sa = Math.sin(t * Math.PI) * alpha * 0.8;
      if (sa <= 0.01 || r0 <= r1) continue;
      fbCtx.strokeStyle = st.mix > 0.65
        ? lerpHexCss(originPal.sunColor, destPal.sunColor, handoff, sa)
        : lerpHexCss(originPal.glow, destPal.glow, handoff, sa);
      fbCtx.lineWidth = st.width;
      fbCtx.beginPath();
      fbCtx.moveTo(cx + Math.cos(st.angle) * r1, cy + Math.sin(st.angle) * r1);
      fbCtx.lineTo(cx + Math.cos(st.angle) * r0, cy + Math.sin(st.angle) * r0);
      fbCtx.stroke();
    }
    fbCtx.restore();
  }

  function deactivate() {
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
    if (_boundPass) {
      _boundPass.enabled = false;
    }
    if (_boundPostFx && _boundPostFx.bloomPass && typeof _boundPostFx.baseBloomStrength === 'number') {
      _boundPostFx.bloomPass.strength = _boundPostFx.baseBloomStrength;
    }
  }

  function update(dt) {
    const jumping = !!(ctx.gate && ctx.gate.jumping);
    if (!jumping) {
      deactivate();
      return;
    }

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

    // Capture origin BEFORE midpointSwap changes ctx.world.currentSystem.
    if (configuredFor !== destId) {
      configuredFor = destId;
      applyPalette(ctx.world?.currentSystem, destId);
    }

    const speed = reducedMotion ? 0 : transitSpeedAt(p);
    travel += (Number.isFinite(dt) ? Math.max(0, dt) : 0) * speed;

    // 1. Drive WebGL2 HDR ShaderPass + subtle selective Bloom swell (or 2D fallback).
    if (hasLiveWebGLPass()) {
      if (fbVisible) {
        fbCanvas.style.display = 'none';
        fbVisible = false;
      }
      _boundPass.enabled = true;
      const u = _boundPass.uniforms;
      u.uProgress.value = p;
      u.uTravel.value = travel;
      u.uSpeed.value = speed;
      u.uTime.value = ctx.elapsed || 0;
      const w = window.innerWidth || 1280;
      const h = Math.max(1, window.innerHeight || 720);
      u.uAspect.value = w / h;
      u.uReducedMotion.value = reducedMotion ? 1 : 0;

      if (_boundPostFx.bloomPass && typeof _boundPostFx.baseBloomStrength === 'number') {
        const base = _boundPostFx.baseBloomStrength;
        const swell = reducedMotion
          ? 0
          : Math.exp(-Math.pow((p - 0.46) * 5.8, 2)) * 0.18;
        _boundPostFx.bloomPass.strength = base + swell;
      }
    } else {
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
    const overlayAlpha = p < 0.20 ? p / 0.20 : p > 0.78 ? (1 - p) / 0.22 : 1;
    const fadeStep = Math.max(0, Math.min(32, Math.round(overlayAlpha * 32)));
    if (fadeStep !== lastFadeStep) {
      lastFadeStep = fadeStep;
      overlay.style.opacity = (fadeStep / 32).toFixed(3);
    }

    if (!reducedMotion) {
      const lockScale = p < 0.42
        ? 1.18 - 0.18 * smoothstep(0.0, 0.42, p)
        : 1.0 + 0.24 * smoothstep(0.58, 0.96, p);
      reticle.style.transform = `scale(${lockScale.toFixed(4)})`;
      const cardLift = p < 0.20
        ? (1 - smoothstep(0.0, 0.20, p)) * 10
        : (p > 0.78 ? -smoothstep(0.78, 0.98, p) * 8 : 0);
      card.style.transform = `translate3d(0,${cardLift.toFixed(1)}px,0)`;
    } else {
      reticle.style.transform = 'scale(1)';
      card.style.transform = 'none';
    }

    const phaseText = p < 0.36
      ? 'APERTURE LOCK'
      : (p < 0.60 ? 'SLIPSTREAM FOLD' : 'EMERGENCE');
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
