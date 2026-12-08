/**
 * Interactive 3D/2D Drydock Placement Bay (Phase 2 — #442).
 *
 * Wraps `yard-preview.js`'s single shared WebGLRenderer & mesh loader so zero
 * duplicate WebGL contexts are created and closing the dock guarantees full cleanup.
 *
 * Features:
 * - Interactive pointer-drag orbit camera (yaw/pitch) + gentle wheel zoom +
 *   quick camera snaps (`Fore`, `Top`, `Side`, `Aft`). Respects `reducedMotion`
 *   (no continuous auto-spin, instant camera snaps).
 * - Curated socket pins snapped onto the real hull skin via `resolveHullSocketAnchors`
 *   (built on `turret-rig.js` `sampleCuratedSurfacePoint`) and projected onto
 *   Tab-focusable, clickable overlay pins color/shape-coded by state.
 * - Live 3D firing-arc visualization: translucent forward/aft aim cone for
 *   fixed/flex/ordnance/utility sockets and translucent 180° hemisphere dome
 *   (`HEMISPHERE_DOT = -0.08`) around the outward normal for turrets.
 * - Live mounted 3D hardware pods (`hardpoint-rig.js` + `turret-rig.js`) reflecting
 *   the player's active `draftFit` immediately.
 * - `[2D Blueprint]` toggle: clean text-safe SVG top-down + side-profile schematic
 *   with clickable/keyboard-focusable socket nodes and firing-arc wedges. Auto-falls
 *   back to 2D when WebGL is unavailable.
 */

import * as THREE from 'three';
import { getHullLayout } from '../game/hull-sockets.js';
import { getModule } from '../game/modules.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import {
  HEMISPHERE_DOT,
  setMountQuaternion,
  syncTurretRig,
  removeTurretRig,
} from './turret-rig.js';
import {
  resolveHullSocketAnchors,
  extractCuratedTurretSlots,
  syncHardpointRig,
  removeHardpointRig,
} from './hardpoint-rig.js';
import {
  ensureSharedPreviewRenderer,
  createPreviewHullEntry,
  disposePreviewHullEntry,
  registerPreviewView,
  unregisterPreviewView,
  setupPreviewSceneLighting,
} from './yard-preview.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BG = 0x070c14;
const MAX_DPR = 2;
const ZOOM_MIN = 0.65;
const ZOOM_MAX = 1.95;
const PITCH_LIMIT = 1.38;
const CAM_LERP_RATE = 10.0;
const HEMISPHERE_THETA = Math.acos(HEMISPHERE_DOT); // ~94.6° exact hemisphere dome

export const CAMERA_SNAPS = Object.freeze({
  fore: Object.freeze({ label: 'Fore', yaw: 0.42, pitch: 0.28, zoom: 1.0 }),
  top: Object.freeze({ label: 'Top', yaw: 0.0, pitch: 1.34, zoom: 1.08 }),
  side: Object.freeze({ label: 'Side', yaw: Math.PI / 2, pitch: 0.14, zoom: 1.02 }),
  aft: Object.freeze({ label: 'Aft', yaw: Math.PI - 0.34, pitch: 0.26, zoom: 1.0 }),
});

// Shared arc & bead geometries/materials (built once, never per mount)
let _arcAssets = null;

function getArcAssets() {
  if (_arcAssets) return _arcAssets;
  return withoutGlobalRandom(() => {
    const beadGeo = new THREE.SphereGeometry(0.18, 12, 10);
    // Forward aim cone: apex at origin, opening along -Z (length 1, radius 0.26 at -1)
    const coneGeo = new THREE.ConeGeometry(0.28, 1.0, 20, 1, true);
    coneGeo.rotateX(Math.PI / 2); // apex points +Z -> tip at +0.5, base at -0.5
    coneGeo.translate(0, 0, -0.5); // tip at origin (0,0,0), opening along -Z

    const coneLineGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.0, 6);
    coneLineGeo.rotateX(-Math.PI / 2);
    coneLineGeo.translate(0, 0, -0.5);

    // 180° (+4.6° overlap) turret coverage hemisphere dome centered at origin, pole at +Y
    const domeGeo = new THREE.SphereGeometry(1.0, 26, 14, 0, Math.PI * 2, 0, HEMISPHERE_THETA);
    const rimRadius = Math.sqrt(Math.max(0.01, 1 - HEMISPHERE_DOT * HEMISPHERE_DOT));
    const rimGeo = new THREE.TorusGeometry(rimRadius, 0.018, 8, 36);
    rimGeo.rotateX(Math.PI / 2);
    rimGeo.translate(0, HEMISPHERE_DOT, 0);

    const padRingGeo = new THREE.RingGeometry(0.96, 1.0, 48);
    padRingGeo.rotateX(-Math.PI / 2);

    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x6fd2e0,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const coneLineMat = new THREE.MeshBasicMaterial({
      color: 0x9ef0ff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0xffb454,
      transparent: true,
      opacity: 0.20,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const domeGhostMat = new THREE.MeshBasicMaterial({
      color: 0x6fd2e0,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rimMat = new THREE.MeshBasicMaterial({
      color: 0xffcf70,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const padRingMat = new THREE.MeshBasicMaterial({
      color: 0x263a52,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const beadEmptyMat = new THREE.MeshBasicMaterial({ color: 0x7b8ea3 });
    const beadFittedMat = new THREE.MeshBasicMaterial({ color: 0x7dd8a8 });
    const beadSelectedMat = new THREE.MeshBasicMaterial({ color: 0x6fd2e0 });
    const beadOverMat = new THREE.MeshBasicMaterial({ color: 0xe06a5a });

    const geos = [beadGeo, coneGeo, coneLineGeo, domeGeo, rimGeo, padRingGeo];
    const mats = [
      coneMat, coneLineMat, domeMat, domeGhostMat, rimMat, padRingMat,
      beadEmptyMat, beadFittedMat, beadSelectedMat, beadOverMat,
    ];
    for (let i = 0; i < geos.length; i++) geos[i].userData.shared = true;
    for (let i = 0; i < mats.length; i++) mats[i].userData.shared = true;

    _arcAssets = {
      beadGeo, coneGeo, coneLineGeo, domeGeo, rimGeo, padRingGeo,
      coneMat, coneLineMat, domeMat, domeGhostMat, rimMat, padRingMat,
      beadEmptyMat, beadFittedMat, beadSelectedMat, beadOverMat,
    };
    return _arcAssets;
  });
}

const _box = new THREE.Box3();
const _center = new THREE.Vector3();
const _size = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _aftQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

// Track active drag state so station.js 1-second refresh pauses while user drags.
let activeDragCount = 0;
export function isDrydockBayInteracting() {
  return activeDragCount > 0;
}

/** Create default camera state for a Drydock Bay session. */
export function defaultCameraState() {
  return {
    yaw: CAMERA_SNAPS.fore.yaw,
    pitch: CAMERA_SNAPS.fore.pitch,
    zoom: CAMERA_SNAPS.fore.zoom,
    targetYaw: CAMERA_SNAPS.fore.yaw,
    targetPitch: CAMERA_SNAPS.fore.pitch,
    targetZoom: CAMERA_SNAPS.fore.zoom,
    snap: 'fore',
  };
}

/** Compute target orbit angles that cleanly frame a curated socket on the hull. */
export function cameraTargetForSlot(slot) {
  if (!slot || slot.layer !== 'hardpoint') {
    return { yaw: CAMERA_SNAPS.fore.yaw, pitch: CAMERA_SNAPS.fore.pitch, zoom: 1.0, snap: 'fore' };
  }
  const facing = slot.facing || 'fore';
  const xFrac = Number.isFinite(slot.anchorHint?.xFrac) ? slot.anchorHint.xFrac : 0;
  const ny = Array.isArray(slot.anchorHint?.normal) ? slot.anchorHint.normal[1] : 0;
  if (facing === 'dorsal') return { yaw: 0.45, pitch: 0.96, zoom: 1.02, snap: 'top' };
  if (facing === 'ventral') return { yaw: 0.45, pitch: -0.82, zoom: 1.02, snap: 'side' };
  if (facing === 'aft') return { yaw: Math.PI - 0.30, pitch: 0.24, zoom: 1.0, snap: 'aft' };
  if (facing === 'port') return { yaw: -Math.PI / 2 + 0.24, pitch: 0.24, zoom: 1.0, snap: 'side' };
  if (facing === 'starboard') return { yaw: Math.PI / 2 - 0.24, pitch: 0.24, zoom: 1.0, snap: 'side' };
  const yaw = xFrac < -0.1 ? -0.56 : xFrac > 0.1 ? 0.56 : 0.32;
  const pitch = ny < -0.5 ? -0.44 : 0.28;
  return { yaw, pitch, zoom: 0.96, snap: 'fore' };
}

function shortestDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function pinStateFor(slot, fit, selectedSlotId, powerOk) {
  const isSelected = slot.id === selectedSlotId;
  const entry = fit && Object.prototype.hasOwnProperty.call(fit, slot.id) ? fit[slot.id] : null;
  const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
  if (!powerOk && mod && (mod.powerMW ?? 0) > 0) {
    return isSelected ? 'selected-over' : 'over-budget';
  }
  if (isSelected) return 'selected';
  return mod ? 'fitted' : 'empty';
}

function pinAriaLabel(slot, fit, powerOk) {
  const entry = fit && Object.prototype.hasOwnProperty.call(fit, slot.id) ? fit[slot.id] : null;
  const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
  const modName = mod ? mod.name : 'Empty';
  const warn = !powerOk && mod && (mod.powerMW ?? 0) > 0 ? ' (over power budget)' : '';
  return `${slot.label} (${slot.size} ${slot.mountType}, ${slot.facing}): ${modName}${warn}`;
}

function pinGlyph(state) {
  if (state === 'selected' || state === 'selected-over') return '◆';
  if (state === 'over-budget') return '!';
  if (state === 'fitted') return '●';
  return '○';
}

function fitSignature(fit) {
  if (!fit || typeof fit !== 'object') return '';
  return Object.keys(fit)
    .sort()
    .map((k) => {
      const e = fit[k];
      return `${k}:${e?.mod || ''}:${Number.isInteger(e?.group) ? e.group : ''}`;
    })
    .join('|');
}

function svgEl(tag, attrs, parent, text) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
  }
  if (text !== undefined) el.textContent = String(text);
  if (parent) parent.appendChild(el);
  return el;
}

const SILHOUETTE_PATHS = Object.freeze({
  light: {
    top: 'M 150 28 L 196 108 L 216 184 L 184 228 L 150 214 L 116 228 L 84 184 L 104 108 Z',
    side: 'M 48 156 L 116 116 L 204 114 L 256 138 L 252 170 L 188 186 L 94 176 Z',
  },
  cutter: {
    top: 'M 150 20 L 184 96 L 208 188 L 178 238 L 150 222 L 122 238 L 92 188 L 116 96 Z',
    side: 'M 38 154 L 122 122 L 222 118 L 264 136 L 260 166 L 194 178 L 86 170 Z',
  },
  heavy: {
    top: 'M 150 24 L 202 88 L 228 164 L 214 232 L 150 220 L 86 232 L 72 164 L 98 88 Z',
    side: 'M 42 152 L 102 106 L 214 104 L 262 128 L 258 182 L 198 194 L 92 184 Z',
  },
  ace: {
    top: 'M 150 18 L 180 86 L 244 178 L 226 218 L 174 202 L 150 232 L 126 202 L 74 218 L 56 178 L 120 86 Z',
    side: 'M 36 154 L 114 120 L 206 116 L 264 134 L 256 164 L 186 178 L 84 168 Z',
  },
  freighter: {
    top: 'M 150 24 L 208 62 L 224 126 L 224 218 L 196 244 L 104 244 L 76 218 L 76 126 L 92 62 Z',
    side: 'M 38 144 L 84 102 L 236 102 L 268 124 L 268 188 L 224 198 L 78 194 L 40 174 Z',
  },
  frigate: {
    top: 'M 150 16 L 196 64 L 228 136 L 236 214 L 204 252 L 150 240 L 96 252 L 64 214 L 72 136 L 104 64 Z',
    side: 'M 30 148 L 96 98 L 222 96 L 274 120 L 272 188 L 214 202 L 88 192 Z',
  },
});

/**
 * Render the accessible, zero-WebGL 2D SVG Blueprint (Top + Side views) with
 * clickable/keyboard-focusable curated sockets and firing-arc wedges.
 */
export function renderBlueprint2D(host, {
  classKey,
  fit,
  selectedSlotId,
  powerOk = true,
  onSelectSlot,
}) {
  const layout = getHullLayout(classKey) ?? getHullLayout('light');
  const wrap = document.createElement('div');
  wrap.className = 'drydock-blueprint-wrap';
  wrap.setAttribute('data-drydock-view', '2d');

  const svg = svgEl('svg', {
    class: 'drydock-blueprint-svg',
    viewBox: '0 0 620 278',
    role: 'img',
    'aria-label': `${layout.classKey} hull 2D hardpoint blueprint (top and side views)`,
  }, wrap);

  const sil = SILHOUETTE_PATHS[layout.classKey] || SILHOUETTE_PATHS.light;

  // Background grid panels
  svgEl('rect', { x: 8, y: 8, width: 294, height: 262, rx: 2, class: 'bp-frame' }, svg);
  svgEl('rect', { x: 318, y: 8, width: 294, height: 262, rx: 2, class: 'bp-frame' }, svg);
  svgEl('text', { x: 20, y: 26, class: 'bp-title' }, svg, 'TOP VIEW · PLANFORM');
  svgEl('text', { x: 330, y: 26, class: 'bp-title' }, svg, 'SIDE VIEW · PROFILE');
  svgEl('text', { x: 155, y: 42, 'text-anchor': 'middle', class: 'bp-axis' }, svg, 'FORE (-Z)');
  svgEl('text', { x: 155, y: 264, 'text-anchor': 'middle', class: 'bp-axis' }, svg, 'AFT (+Z)');
  svgEl('text', { x: 344, y: 152, class: 'bp-axis' }, svg, 'FORE');
  svgEl('text', { x: 582, y: 152, 'text-anchor': 'end', class: 'bp-axis' }, svg, 'AFT');
  svgEl('text', { x: 465, y: 42, 'text-anchor': 'middle', class: 'bp-axis' }, svg, 'DORSAL (+Y)');
  svgEl('text', { x: 465, y: 264, 'text-anchor': 'middle', class: 'bp-axis' }, svg, 'VENTRAL (-Y)');

  // Centerlines
  svgEl('line', { x1: 155, y1: 46, x2: 155, y2: 252, class: 'bp-centerline' }, svg);
  svgEl('line', { x1: 30, y1: 146, x2: 280, y2: 146, class: 'bp-centerline' }, svg);
  svgEl('line', { x1: 332, y1: 150, x2: 598, y2: 150, class: 'bp-centerline' }, svg);

  // Hull silhouettes
  const topG = svgEl('g', { transform: 'translate(5, 10)' }, svg);
  svgEl('path', { d: sil.top, class: 'bp-hull' }, topG);
  const sideG = svgEl('g', { transform: 'translate(310, 0)' }, svg);
  svgEl('path', { d: sil.side, class: 'bp-hull' }, sideG);

  // Arc layer (drawn behind pins)
  const topArcLayer = svgEl('g', { class: 'bp-arc-layer' }, svg);
  const sideArcLayer = svgEl('g', { class: 'bp-arc-layer' }, svg);
  const pinLayer = svgEl('g', { class: 'bp-pin-layer' }, svg);

  const topCx = 155;
  const topCy = 148;
  const topHalfW = 74;
  const topHalfL = 96;
  const sideCx = 465;
  const sideCy = 150;
  const sideHalfL = 96;
  const sideHalfH = 44;

  for (let i = 0; i < layout.hardpoints.length; i++) {
    const slot = layout.hardpoints[i];
    const xFrac = Number.isFinite(slot.anchorHint?.xFrac) ? slot.anchorHint.xFrac : 0;
    const zFrac = Number.isFinite(slot.anchorHint?.zFrac) ? slot.anchorHint.zFrac : 0;
    const ny = Array.isArray(slot.anchorHint?.normal) ? slot.anchorHint.normal[1] : 0;
    const state = pinStateFor(slot, fit, selectedSlotId, powerOk);
    const isSelected = slot.id === selectedSlotId;
    const entry = fit && Object.prototype.hasOwnProperty.call(fit, slot.id) ? fit[slot.id] : null;
    const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
    const isTurret = slot.mountType === 'turret' || mod?.category === 'turret';

    const tx = topCx + xFrac * topHalfW * 1.45;
    const ty = topCy + zFrac * topHalfL * 1.65;
    const sx = sideCx + zFrac * sideHalfL * 1.65;
    const sy = sideCy - ny * sideHalfH * 0.92;

    // Draw firing arcs for selected socket (and faint ghost arcs for fitted turrets)
    if (isSelected || (isTurret && mod)) {
      const arcCls = isSelected
        ? (isTurret ? 'bp-arc-turret is-active' : 'bp-arc-cone is-active')
        : 'bp-arc-turret is-ghost';
      if (isTurret) {
        const r = isSelected ? 48 : 34;
        if (slot.facing === 'port') {
          svgEl('path', { d: `M ${tx} ${ty - r} A ${r} ${r} 0 0 0 ${tx} ${ty + r} Z`, class: arcCls }, topArcLayer);
          svgEl('circle', { cx: sx, cy: sy, r: r * 0.8, class: arcCls }, sideArcLayer);
        } else if (slot.facing === 'starboard') {
          svgEl('path', { d: `M ${tx} ${ty - r} A ${r} ${r} 0 0 1 ${tx} ${ty + r} Z`, class: arcCls }, topArcLayer);
          svgEl('circle', { cx: sx, cy: sy, r: r * 0.8, class: arcCls }, sideArcLayer);
        } else {
          // Dorsal / Ventral turret: full 360° circle in top view, 180° upper/lower semicircle in side view
          svgEl('circle', { cx: tx, cy: ty, r, class: arcCls }, topArcLayer);
          const sweep = slot.facing === 'ventral' ? 0 : 1;
          svgEl('path', { d: `M ${sx - r} ${sy} A ${r} ${r} 0 0 ${sweep} ${sx + r} ${sy} Z`, class: arcCls }, sideArcLayer);
        }
      } else if (isSelected) {
        const dirY = slot.facing === 'aft' ? 1 : -1;
        const dirX = slot.facing === 'aft' ? 1 : -1;
        svgEl('polygon', {
          points: `${tx},${ty} ${tx - 24},${ty + dirY * 62} ${tx + 24},${ty + dirY * 62}`,
          class: arcCls,
        }, topArcLayer);
        svgEl('polygon', {
          points: `${sx},${sy} ${sx + dirX * 62},${sy - 20} ${sx + dirX * 62},${sy + 20}`,
          class: arcCls,
        }, sideArcLayer);
      }
    }

    // Interactive socket nodes (both top and side)
    const labelText = pinAriaLabel(slot, fit, powerOk);
    const radius = slot.size === 'L' ? 9 : slot.size === 'M' ? 8 : 7;
    const bindNode = (cx, cy, viewTag) => {
      const g = svgEl('g', {
        class: `drydock-svg-pin is-${state}`,
        'data-slot-id': slot.id,
        'data-pin-state': state,
        'data-view-panel': viewTag,
        role: 'button',
        tabindex: viewTag === 'top' ? '0' : '-1',
        'aria-label': labelText,
        'aria-pressed': isSelected ? 'true' : 'false',
      }, pinLayer);
      if (isSelected) {
        svgEl('circle', { cx, cy, r: radius + 4, class: 'bp-pin-halo' }, g);
      }
      svgEl('circle', { cx, cy, r: radius, class: 'bp-pin-dot' }, g);
      svgEl('text', { x: cx, y: cy + 3.5, 'text-anchor': 'middle', class: 'bp-pin-sz' }, g, slot.size);
      const activate = (ev) => {
        ev?.stopPropagation?.();
        if (typeof onSelectSlot === 'function') onSelectSlot(slot.id);
      };
      g.addEventListener('click', activate);
      g.addEventListener('keydown', (ev) => {
        if (ev.code === 'Enter' || ev.code === 'Space' || ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          activate(ev);
        }
      });
    };

    bindNode(tx, ty, 'top');
    bindNode(sx, sy, 'side');
  }

  host.appendChild(wrap);
  return {
    mode: '2d',
    dispose() {},
  };
}

/**
 * Mount the interactive 3D/2D Drydock Bay into `host`.
 * Returns a controller handle (`{ mode, snapTo, setSelected, dispose }`).
 */
export function mountDrydockBay(host, {
  ctx,
  row,
  draftFit,
  selectedSlotId,
  powerOk = true,
  bayState,
  onSelectSlot,
  onToggleMode,
}) {
  if (!host || !row) return null;

  const classKey = row.classKey || 'light';
  const faction = row.faction || 'independent';
  const hullKind = row.hullKind === 'living' ? 'living' : 'built';
  const layout = getHullLayout(classKey) ?? getHullLayout('light');
  const reducedMotion = ctx?.settings?.reducedMotion === true;

  const webglReady = ensureSharedPreviewRenderer();
  if (!bayState.camera) bayState.camera = defaultCameraState();
  if (!bayState.viewMode) bayState.viewMode = webglReady ? '3d' : '2d';
  const activeMode = (bayState.viewMode === '3d' && webglReady) ? '3d' : '2d';

  // Toolbar: camera snaps (in 3D) + [2D Blueprint] / [3D Bay] toggle
  const toolbar = document.createElement('div');
  toolbar.className = 'drydock-bay-toolbar';
  host.appendChild(toolbar);

  const snapGroup = document.createElement('div');
  snapGroup.className = 'drydock-snap-group';
  toolbar.appendChild(snapGroup);

  const snapButtons = {};
  for (const [key, preset] of Object.entries(CAMERA_SNAPS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = bayState.camera.snap === key && activeMode === '3d'
      ? 'drydock-mini-btn is-active'
      : 'drydock-mini-btn';
    b.textContent = preset.label;
    b.setAttribute('data-drydock-snap', key);
    b.disabled = activeMode !== '3d';
    snapGroup.appendChild(b);
    snapButtons[key] = b;
  }

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'drydock-mini-btn drydock-mode-btn';
  toggleBtn.textContent = activeMode === '3d' ? '2D Blueprint' : '3D Bay';
  toggleBtn.setAttribute('data-drydock-toggle', 'view-mode');
  toggleBtn.setAttribute('aria-pressed', activeMode === '2d' ? 'true' : 'false');
  if (!webglReady && activeMode === '2d') {
    toggleBtn.disabled = true;
    toggleBtn.title = '3D WebGL preview unavailable in this environment';
  }
  toggleBtn.addEventListener('click', () => {
    bayState.viewMode = activeMode === '3d' ? '2d' : '3d';
    if (typeof onToggleMode === 'function') onToggleMode(bayState.viewMode);
  });
  toolbar.appendChild(toggleBtn);

  // Stage container
  const stage = document.createElement('div');
  stage.className = 'drydock-bay-stage';
  host.appendChild(stage);

  // Legend footer
  const legend = document.createElement('div');
  legend.className = 'drydock-bay-legend';
  legend.textContent = activeMode === '3d'
    ? 'Drag to orbit · Scroll to zoom · Click a socket pin to inspect & frame firing arc'
    : '2D Blueprint · Click or Tab/Enter a curated socket node to inspect firing arc';
  host.appendChild(legend);

  let curFit = draftFit;
  let curSelectedSlotId = selectedSlotId;
  let curPowerOk = powerOk;

  if (activeMode === '2d') {
    let bp = renderBlueprint2D(stage, {
      classKey,
      fit: curFit,
      selectedSlotId: curSelectedSlotId,
      powerOk: curPowerOk,
      onSelectSlot,
    });
    return {
      mode: '2d',
      snapTo() {},
      update({ draftFit: nextFit, selectedSlotId: nextSlotId, powerOk: nextPowerOk } = {}) {
        if (nextFit !== undefined) curFit = nextFit;
        if (nextSlotId !== undefined) curSelectedSlotId = nextSlotId;
        if (nextPowerOk !== undefined) curPowerOk = nextPowerOk;
        bp?.dispose?.();
        stage.textContent = '';
        bp = renderBlueprint2D(stage, {
          classKey,
          fit: curFit,
          selectedSlotId: curSelectedSlotId,
          powerOk: curPowerOk,
          onSelectSlot,
        });
      },
      dispose() { bp?.dispose?.(); },
    };
  }

  // ---- Interactive 3D Bay ----
  stage.setAttribute('data-drydock-view', '3d');
  const canvas = document.createElement('canvas');
  canvas.className = 'drydock-bay-canvas';
  canvas.setAttribute('aria-label', `${classKey} interactive 3D drydock hull view`);
  stage.appendChild(canvas);

  const pinLayer = document.createElement('div');
  pinLayer.className = 'drydock-pin-layer';
  stage.appendChild(pinLayer);

  const ctx2d = canvas.getContext('2d');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  setupPreviewSceneLighting(scene);

  const camera = new THREE.PerspectiveCamera(44, 16 / 10, 0.05, 400);
  const hullPivot = new THREE.Group();
  const hullFit = new THREE.Group();
  hullPivot.add(hullFit);
  scene.add(hullPivot);

  const arcs = getArcAssets();
  const padRing = new THREE.Mesh(arcs.padRingGeo, arcs.padRingMat);
  padRing.userData.drydockArc = true;
  padRing.userData.shared = true;
  scene.add(padRing);

  const arcGroup = new THREE.Group();
  arcGroup.name = 'drydock-arcs';
  arcGroup.userData.drydockArc = true;
  hullFit.add(arcGroup);

  let disposed = false;
  let hullEntry = null;
  let hullSpan = 8;
  let anchors = [];
  let cachedCssW = 0;
  let cachedCssH = 0;
  let pinsDirty = true;
  let lastHardwareKey = '';
  let view = null;
  const pinButtons = new Map();
  const pinCache = new Map();

  // Create Tab-focusable overlay pin buttons for each external hardpoint
  for (let i = 0; i < layout.hardpoints.length; i++) {
    const slot = layout.hardpoints[i];
    const state = pinStateFor(slot, curFit, curSelectedSlotId, curPowerOk);
    const btnEl = document.createElement('button');
    btnEl.type = 'button';
    btnEl.className = `drydock-pin is-${state}`;
    btnEl.setAttribute('data-slot-id', slot.id);
    btnEl.setAttribute('data-pin-state', state);
    btnEl.setAttribute('aria-label', pinAriaLabel(slot, curFit, curPowerOk));
    btnEl.setAttribute('aria-pressed', slot.id === curSelectedSlotId ? 'true' : 'false');
    btnEl.textContent = `${pinGlyph(state)} ${slot.size}`;
    btnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const tgt = cameraTargetForSlot(slot);
      bayState.camera.targetYaw = tgt.yaw;
      bayState.camera.targetPitch = tgt.pitch;
      bayState.camera.targetZoom = tgt.zoom;
      bayState.camera.snap = tgt.snap;
      if (reducedMotion) {
        bayState.camera.yaw = tgt.yaw;
        bayState.camera.pitch = tgt.pitch;
        bayState.camera.zoom = tgt.zoom;
      }
      if (typeof onSelectSlot === 'function') onSelectSlot(slot.id);
    });
    pinLayer.appendChild(btnEl);
    pinButtons.set(slot.id, btnEl);
  }

  function hardwareStateKey() {
    return `${fitSignature(curFit)}|${curSelectedSlotId || ''}|${curPowerOk ? 1 : 0}`;
  }

  function rebuildHardwareAndArcs() {
    if (!hullEntry?.object) return;
    lastHardwareKey = hardwareStateKey();
    // Frame & center the hull mesh
    hullFit.position.set(0, 0, 0);
    hullEntry.object.updateMatrixWorld(true);
    _box.setFromObject(hullEntry.object);
    if (!_box.isEmpty()) {
      _box.getCenter(_center);
      _box.getSize(_size);
      hullFit.position.copy(_center).multiplyScalar(-1);
      hullSpan = Math.max(_size.x, _size.y, _size.z, 2.0);
      padRing.scale.setScalar(hullSpan * 0.78);
      padRing.position.set(0, -_size.y * 0.56, 0);
    } else {
      hullSpan = 8;
      padRing.scale.setScalar(6);
      padRing.position.set(0, -2, 0);
    }

    // Mount live preview hardpoints + turrets directly onto hullFit
    const turretSlots = extractCuratedTurretSlots(curFit, classKey);
    syncTurretRig(hullPivot, turretSlots.length, {
      mountParent: hullFit,
      measureRoot: hullEntry.object,
      classKey,
      turretSlots: turretSlots.length > 0 ? turretSlots : null,
      force: true,
    });
    syncHardpointRig(hullPivot, curFit, classKey, {
      mountParent: hullFit,
      measureRoot: hullEntry.object,
      force: true,
    });

    // Resolve curated socket anchors on the exact same hull geometry
    anchors = resolveHullSocketAnchors(hullFit, hullEntry.object, classKey);

    // Rebuild 3D socket beads & live firing-arc visualization
    while (arcGroup.children.length > 0) arcGroup.remove(arcGroup.children[0]);

    const coneLen = hullSpan * 0.72;
    const domeRadius = hullSpan * 0.44;
    const beadScale = Math.max(0.28, hullSpan * 0.042);

    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const slot = a.slot;
      const state = pinStateFor(slot, curFit, curSelectedSlotId, curPowerOk);
      const isSelected = slot.id === curSelectedSlotId;
      const entry = curFit && Object.prototype.hasOwnProperty.call(curFit, slot.id) ? curFit[slot.id] : null;
      const mod = entry && typeof entry.mod === 'string' ? getModule(entry.mod) : null;
      const isTurret = slot.mountType === 'turret' || mod?.category === 'turret';

      // Socket anchor bead on hull skin
      const mat = state === 'selected' ? arcs.beadSelectedMat
        : (state === 'over-budget' || state === 'selected-over') ? arcs.beadOverMat
          : state === 'fitted' ? arcs.beadFittedMat
            : arcs.beadEmptyMat;
      const bead = new THREE.Mesh(arcs.beadGeo, mat);
      bead.position.copy(a.localPos).addScaledVector(a.normal, beadScale * 0.35);
      bead.scale.setScalar(isSelected ? beadScale * 1.45 : beadScale);
      bead.userData.drydockArc = true;
      bead.userData.shared = true;
      arcGroup.add(bead);

      // Live 3D firing arc
      if (isTurret && (isSelected || mod)) {
        const domeHold = new THREE.Group();
        domeHold.position.copy(a.localPos);
        setMountQuaternion(a.normal, domeHold.quaternion);
        domeHold.userData.drydockArc = true;
        domeHold.userData.shared = true;
        const r = isSelected ? domeRadius : domeRadius * 0.72;
        const dome = new THREE.Mesh(arcs.domeGeo, isSelected ? arcs.domeMat : arcs.domeGhostMat);
        dome.scale.setScalar(r);
        dome.userData.drydockArc = true;
        dome.userData.shared = true;
        domeHold.add(dome);
        if (isSelected) {
          const rim = new THREE.Mesh(arcs.rimGeo, arcs.rimMat);
          rim.scale.setScalar(r);
          rim.userData.drydockArc = true;
          rim.userData.shared = true;
          domeHold.add(rim);
        }
        arcGroup.add(domeHold);
      } else if (isSelected) {
        const coneHold = new THREE.Group();
        coneHold.position.copy(a.localPos);
        if (slot.facing === 'aft') {
          coneHold.quaternion.copy(_aftQuat);
        } else {
          setMountQuaternion(a.normal, coneHold.quaternion);
        }
        coneHold.userData.drydockArc = true;
        coneHold.userData.shared = true;

        const cone = new THREE.Mesh(arcs.coneGeo, arcs.coneMat);
        cone.scale.set(coneLen * 0.55, coneLen * 0.55, coneLen);
        cone.userData.drydockArc = true;
        cone.userData.shared = true;
        coneHold.add(cone);

        const axisLine = new THREE.Mesh(arcs.coneLineGeo, arcs.coneLineMat);
        axisLine.scale.set(hullSpan * 0.08, hullSpan * 0.08, coneLen * 1.05);
        axisLine.userData.drydockArc = true;
        axisLine.userData.shared = true;
        coneHold.add(axisLine);

        arcGroup.add(coneHold);
      }
    }
    pinsDirty = true;
  }

  function attachHullEntry(entry) {
    if (hullEntry?.object?.parent === hullFit) hullFit.remove(hullEntry.object);
    if (hullEntry) disposePreviewHullEntry(hullEntry);
    hullEntry = entry;
    if (hullEntry?.object) hullFit.add(hullEntry.object);
    if (view) view.continuousAnim = typeof hullEntry?.update === 'function';
    rebuildHardwareAndArcs();
  }

  // Load hull mesh (reusing ship-assets GLB cache; swaps seamlessly once primed)
  const initialEntry = createPreviewHullEntry({ hullKind, faction, classKey }, (upgraded) => {
    if (disposed || !canvas.isConnected) return false;
    attachHullEntry(upgraded);
    if (view) view.needsPaint = true;
    return true;
  });
  attachHullEntry(initialEntry);

  function updateCameraTransform(dt, isReduced) {
    const c = bayState.camera;
    const dy = shortestDelta(c.yaw, c.targetYaw);
    const dp = c.targetPitch - c.pitch;
    const dz = c.targetZoom - c.zoom;
    const moving = Math.abs(dy) > 1e-3 || Math.abs(dp) > 1e-3 || Math.abs(dz) > 1e-3;

    if (isReduced || !moving) {
      c.yaw = c.targetYaw;
      c.pitch = c.targetPitch;
      c.zoom = c.targetZoom;
    } else {
      const step = 1 - Math.exp(-CAM_LERP_RATE * Math.max(dt, 0.016));
      c.yaw += dy * step;
      c.pitch += dp * step;
      c.zoom += dz * step;
    }

    const dist = hullSpan * 1.72 * c.zoom;
    const cp = Math.cos(c.pitch);
    const sp = Math.sin(c.pitch);
    camera.position.set(
      dist * cp * Math.sin(c.yaw),
      dist * sp,
      -dist * cp * Math.cos(c.yaw),
    );
    camera.near = Math.max(0.05, hullSpan * 0.03);
    camera.far = Math.max(60, hullSpan * 28);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    return moving;
  }

  function projectPinsToOverlay(cssW, cssH) {
    hullFit.updateMatrixWorld(true);
    const usePx = Number.isFinite(cssW) && cssW > 0 && Number.isFinite(cssH) && cssH > 0;
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const btnEl = pinButtons.get(a.slot.id);
      if (!btnEl) continue;
      _worldPos.copy(a.localPos).applyMatrix4(hullFit.matrixWorld);
      _proj.copy(_worldPos).project(camera);
      const behind = _proj.z > 1 || _proj.z < -1;
      let leftVal;
      let topVal;
      if (usePx) {
        const px = Math.max(Math.round(cssW * 0.06), Math.min(Math.round(cssW * 0.94), Math.round((_proj.x * 0.5 + 0.5) * cssW)));
        const py = Math.max(Math.round(cssH * 0.08), Math.min(Math.round(cssH * 0.92), Math.round((-_proj.y * 0.5 + 0.5) * cssH)));
        leftVal = `${px}px`;
        topVal = `${py}px`;
      } else {
        const leftPct = Math.max(6, Math.min(94, (_proj.x * 0.5 + 0.5) * 100));
        const topPct = Math.max(8, Math.min(92, (-_proj.y * 0.5 + 0.5) * 100));
        leftVal = `${leftPct.toFixed(1)}%`;
        topVal = `${topPct.toFixed(1)}%`;
      }
      const opacityVal = behind ? '0.45' : '1';
      const prev = pinCache.get(a.slot.id);
      if (!prev || prev.left !== leftVal) btnEl.style.left = leftVal;
      if (!prev || prev.top !== topVal) btnEl.style.top = topVal;
      if (!prev || prev.opacity !== opacityVal) btnEl.style.opacity = opacityVal;
      pinCache.set(a.slot.id, { left: leftVal, top: topVal, opacity: opacityVal });
    }
  }

  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => {
      const cr = entries?.[0]?.contentRect;
      const nextW = Math.max(260, Math.round(cr?.width || stage.clientWidth || 420));
      const nextH = Math.max(220, Math.round(cr?.height || stage.clientHeight || 290));
      if (nextW !== cachedCssW || nextH !== cachedCssH) {
        cachedCssW = nextW;
        cachedCssH = nextH;
        pinsDirty = true;
        if (view) view.needsPaint = true;
      }
    })
    : null;
  ro?.observe(stage);

  view = {
    canvas,
    ctx2d,
    needsPaint: true,
    animating: false,
    continuousAnim: typeof hullEntry?.update === 'function',
    onPaint(renderer, glCanvas, elapsed, dt, isReduced) {
      if (disposed || !canvas.isConnected) return;
      if (cachedCssW <= 0 || cachedCssH <= 0) {
        const rect = stage.getBoundingClientRect?.();
        cachedCssW = Math.max(260, Math.round(rect?.width || 420));
        cachedCssH = Math.max(220, Math.round(rect?.height || 290));
      }
      const cssW = cachedCssW;
      const cssH = cachedCssH;
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const bufW = Math.max(1, Math.round(cssW * dpr));
      const bufH = Math.max(1, Math.round(cssH * dpr));
      const sizeChanged = canvas.width !== bufW || canvas.height !== bufH;
      if (sizeChanged) {
        canvas.width = bufW;
        canvas.height = bufH;
      }
      const aspect = bufW / bufH;
      if (Math.abs(camera.aspect - aspect) > 1e-4) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      const moving = updateCameraTransform(dt, isReduced);
      view.animating = moving;
      if (hullEntry?.update) hullEntry.update(elapsed, isReduced, camera);
      renderer.setSize(bufW, bufH, false);
      renderer.render(scene, camera);
      ctx2d?.drawImage(glCanvas, 0, 0, bufW, bufH);
      if (moving || sizeChanged || pinsDirty) {
        projectPinsToOverlay(cssW, cssH);
        pinsDirty = false;
      }
      view.needsPaint = false;
    },
    onDispose() {
      if (disposed) return;
      disposed = true;
      ro?.disconnect();
      if (dragging) {
        dragging = false;
        activeDragCount = Math.max(0, activeDragCount - 1);
      }
      removeTurretRig(hullPivot);
      removeHardpointRig(hullPivot);
      if (hullEntry) {
        disposePreviewHullEntry(hullEntry);
        hullEntry = null;
      }
    },
  };

  // Interactive pointer-drag orbit & wheel zoom
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    dragging = true;
    activeDragCount++;
    lastX = ev.clientX;
    lastY = ev.clientY;
    canvas.setPointerCapture?.(ev.pointerId);
    canvas.classList.add('is-dragging');
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    const dx = ev.clientX - lastX;
    const dy = ev.clientY - lastY;
    lastX = ev.clientX;
    lastY = ev.clientY;
    bayState.camera.targetYaw -= dx * 0.011;
    bayState.camera.targetPitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, bayState.camera.targetPitch + dy * 0.009));
    bayState.camera.yaw = bayState.camera.targetYaw;
    bayState.camera.pitch = bayState.camera.targetPitch;
    bayState.camera.snap = 'custom';
    for (const btnEl of Object.values(snapButtons)) btnEl.classList.remove('is-active');
    view.needsPaint = true;
  });

  const endDrag = (ev) => {
    if (!dragging) return;
    dragging = false;
    activeDragCount = Math.max(0, activeDragCount - 1);
    canvas.releasePointerCapture?.(ev.pointerId);
    canvas.classList.remove('is-dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const delta = ev.deltaY > 0 ? 0.1 : -0.1;
    bayState.camera.targetZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, bayState.camera.targetZoom + delta));
    if (reducedMotion) bayState.camera.zoom = bayState.camera.targetZoom;
    view.needsPaint = true;
  }, { passive: false });

  // Wire camera snap buttons
  function snapTo(key) {
    const preset = CAMERA_SNAPS[key];
    if (!preset) return;
    bayState.camera.targetYaw = preset.yaw;
    bayState.camera.targetPitch = preset.pitch;
    bayState.camera.targetZoom = preset.zoom;
    bayState.camera.snap = key;
    if (reducedMotion) {
      bayState.camera.yaw = preset.yaw;
      bayState.camera.pitch = preset.pitch;
      bayState.camera.zoom = preset.zoom;
    }
    for (const [k, btnEl] of Object.entries(snapButtons)) {
      btnEl.classList.toggle('is-active', k === key);
    }
    view.needsPaint = true;
  }

  for (const [key, btnEl] of Object.entries(snapButtons)) {
    btnEl.addEventListener('click', () => snapTo(key));
  }

  registerPreviewView(view, ctx);

  return {
    mode: '3d',
    snapTo,
    update({ draftFit: nextFit, selectedSlotId: nextSlotId, powerOk: nextPowerOk } = {}) {
      if (disposed) return;
      if (nextFit !== undefined) curFit = nextFit;
      if (nextSlotId !== undefined) curSelectedSlotId = nextSlotId;
      if (nextPowerOk !== undefined) curPowerOk = nextPowerOk;

      for (let i = 0; i < layout.hardpoints.length; i++) {
        const slot = layout.hardpoints[i];
        const btnEl = pinButtons.get(slot.id);
        if (!btnEl) continue;
        const state = pinStateFor(slot, curFit, curSelectedSlotId, curPowerOk);
        btnEl.className = `drydock-pin is-${state}`;
        btnEl.setAttribute('data-pin-state', state);
        btnEl.setAttribute('aria-label', pinAriaLabel(slot, curFit, curPowerOk));
        btnEl.setAttribute('aria-pressed', slot.id === curSelectedSlotId ? 'true' : 'false');
        btnEl.textContent = `${pinGlyph(state)} ${slot.size}`;
      }

      for (const [k, bEl] of Object.entries(snapButtons)) {
        bEl.classList.toggle('is-active', k === bayState.camera.snap);
      }

      if (hardwareStateKey() !== lastHardwareKey) {
        rebuildHardwareAndArcs();
      }
      pinsDirty = true;
      view.needsPaint = true;
    },
    dispose() {
      ro?.disconnect();
      unregisterPreviewView(view);
    },
  };
}
