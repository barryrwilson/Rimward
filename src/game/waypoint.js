/**
 * Session-only In-System Map Waypoint model & POI click-snapping.
 *
 * Pure JS (no THREE, no DOM, not persisted in WORLD_FIELDS). Lets players click
 * ANY named place (Asteroid Belt, Station, Gate, Lamplighter Hub, Sub-Region,
 * Landmark, Recovery Pod) OR any arbitrary open-space coordinate on the System
 * Chart to set a live 3D HUD flight marker and optionally engage Waypoint Autopilot.
 */

import { SYSTEMS } from './state.js';

function fin(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function cleanLabel(text) {
  const s = typeof text === 'string' ? text : '';
  let out = '';
  for (let i = 0; i < s.length && out.length < 40; i++) {
    const c = s.charCodeAt(i);
    if (c < 32 || c === 127) continue;
    out += s.charAt(i);
  }
  return out.trim() || 'Sector Point';
}

export function formatCoordLabel(x, z) {
  const fmt = (n) => {
    const abs = Math.abs(n);
    if (abs >= 1000) return `${n < 0 ? '-' : ''}${(abs / 1000).toFixed(1)}k`;
    return String(Math.round(n));
  };
  return `Sector Point (${fmt(x)}, ${fmt(z)})`;
}

/** Return the active in-system waypoint if valid for the current system, else null. */
export function getActiveWaypoint(ctx) {
  const wp = ctx && ctx.waypoint;
  const sysId = ctx && ctx.world && ctx.world.currentSystem;
  if (!wp || typeof wp !== 'object' || !sysId) return null;
  if (wp.system !== sysId) return null;
  if (!fin(wp.x) || !fin(wp.y) || !fin(wp.z)) return null;
  return wp;
}

/** Clear the session waypoint cleanly. */
export function clearWaypoint(ctx, silent = false) {
  if (!ctx) return false;
  const had = !!ctx.waypoint;
  ctx.waypoint = null;
  if (had && !silent && ctx.emit) {
    ctx.emit('commLine', { text: 'Waypoint cleared.' });
  }
  return had;
}

/** Set a live in-system waypoint on ctx (session-only). */
export function setWaypoint(ctx, spec, opts = {}) {
  if (!ctx || !ctx.world || typeof ctx.world.currentSystem !== 'string') return null;
  if (!spec || !fin(spec.x) || !fin(spec.z)) return null;
  const y = fin(spec.y) ? spec.y : 0;
  const kind = typeof spec.kind === 'string' && spec.kind ? spec.kind : 'point';
  const label = cleanLabel(spec.label || formatCoordLabel(spec.x, spec.z));
  const defaultRadius = kind === 'station' ? 620
    : kind === 'field' ? 700
      : kind === 'region' ? 600
        : kind === 'gate' || kind === 'hub' ? 280
          : 320;
  const arrivalRadius = fin(spec.arrivalRadius) && spec.arrivalRadius > 40
    ? spec.arrivalRadius
    : defaultRadius;

  const wp = {
    system: ctx.world.currentSystem,
    x: Math.round(spec.x),
    y: Math.round(y),
    z: Math.round(spec.z),
    label,
    kind,
    arrivalRadius,
    targetId: typeof spec.targetId === 'string' ? spec.targetId : '',
  };
  ctx.waypoint = wp;

  if (!opts.silent && ctx.emit) {
    const pos = ctx.ship?.object?.position;
    let distStr = '';
    if (pos && fin(pos.x) && fin(pos.y) && fin(pos.z)) {
      const d = Math.hypot(wp.x - pos.x, wp.y - pos.y, wp.z - pos.z);
      distStr = d >= 1000 ? ` (${(d / 1000).toFixed(1)}k u)` : ` (${Math.round(d)} u)`;
    }
    ctx.emit('commLine', { text: `Waypoint set — ${wp.label}${distStr}.` });
  }
  return wp;
}

/**
 * Resolve a System Chart click at world (x, z) to either the nearest clickable
 * POI (Asteroid Belt, Station, Gate, Lamplighter Hub, Sub-Region, Landmark,
 * Recovery Pod) or a custom open-space Sector Point at (x, 0, z).
 */
export function resolveChartWaypointClick(ctx, model, x, z) {
  if (!ctx || !model || !fin(x) || !fin(z)) return null;
  const def = Object.hasOwn(SYSTEMS, model.systemId) ? SYSTEMS[model.systemId] : null;
  const extent = fin(model.extent) && model.extent > 0 ? model.extent : 2000;
  // Generous clickable snap tolerance scaled to the chart viewBox (~4.5% of radius).
  const snapR = Math.max(240, extent * 0.048);

  let best = null;
  let bestDist = Infinity;
  const consider = (cand, maxR) => {
    const d = Math.hypot(cand.x - x, cand.z - z);
    if (d <= maxR && d < bestDist) {
      bestDist = d;
      best = cand;
    }
  };

  // 1. Station
  if (model.station && fin(model.station.x) && fin(model.station.z)) {
    const sy = Array.isArray(def?.station?.position) && fin(def.station.position[1]) ? def.station.position[1] : 0;
    consider({
      x: model.station.x,
      y: sy,
      z: model.station.z,
      label: model.station.name || 'Station',
      kind: 'station',
      arrivalRadius: 620,
      targetId: 'station',
    }, snapR * 1.15);
  }

  // 2. Minable Asteroid Clusters (clicking anywhere inside or near any of the
  //    system's 3–8 dense minable clusters snaps cleanly to its 3D center!)
  for (let i = 0; i < (model.fields?.length || 0); i++) {
    const f = model.fields[i];
    if (!f || f.far) continue;
    const fy = fin(f.y)
      ? f.y
      : (Array.isArray(def?.field?.center) && fin(def.field.center[1]) ? def.field.center[1] : 0);
    const hitR = Math.max(snapR * 1.25, (fin(f.radius) ? f.radius : 0) * 1.15);
    const beltName = (typeof f.name === 'string' && f.name) ? f.name : 'Asteroid Belt';
    consider({
      x: f.x,
      y: fy,
      z: f.z,
      label: `${beltName} (Minable)`,
      kind: 'field',
      // Drop the pilot right on the edge of the dense cluster so rocks fill the screen immediately.
      arrivalRadius: Math.max(150, Math.min(240, (fin(f.radius) ? f.radius : 240) * 0.72)),
      targetId: f.id || 'field',
    }, hitR);
  }

  // 3. Jump Gates
  for (let i = 0; i < (model.gates?.length || 0); i++) {
    const g = model.gates[i];
    if (!g) continue;
    const auth = Array.isArray(def?.gates) ? def.gates.find((ag) => ag && ag.to === g.to) : null;
    const gy = Array.isArray(auth?.position) && fin(auth.position[1]) ? auth.position[1] : 0;
    consider({
      x: g.x,
      y: gy,
      z: g.z,
      label: `Gate → ${g.name || g.to}`,
      kind: 'gate',
      arrivalRadius: 280,
      targetId: g.to || '',
    }, snapR * 1.1);
  }

  // 4. Lamplighter Hub Junction
  if (model.hub && fin(model.hub.x) && fin(model.hub.z)) {
    const hy = Array.isArray(def?.hub?.position) && fin(def.hub.position[1]) ? def.hub.position[1] : 0;
    consider({
      x: model.hub.x,
      y: hy,
      z: model.hub.z,
      label: 'Lamplighter Hub',
      kind: 'hub',
      arrivalRadius: 280,
      targetId: 'hub',
    }, snapR * 1.15);
  }

  // 5. Sub-Regions (The Long Acre, Hollows Claim, The Salt Lick, etc.)
  for (let i = 0; i < (model.regions?.length || 0); i++) {
    const r = model.regions[i];
    if (!r) continue;
    const auth = Array.isArray(def?.regions) ? def.regions.find((ar) => ar && ar.id === r.id) : null;
    const ry = Array.isArray(auth?.center) && fin(auth.center[1]) ? auth.center[1] : 0;
    const hitR = Math.max(snapR, (fin(r.radius) ? r.radius : 0) * 1.05);
    consider({
      x: r.x,
      y: ry,
      z: r.z,
      label: r.name || 'Sub-Region',
      kind: 'region',
      arrivalRadius: Math.max(450, Math.min(850, (fin(r.radius) ? r.radius : 400) * 0.45)),
      targetId: r.id || '',
    }, hitR);
  }

  // 6. Landmarks
  for (let i = 0; i < (model.landmarks?.length || 0); i++) {
    const lm = model.landmarks[i];
    if (!lm) continue;
    const auth = Array.isArray(def?.landmarks) ? def.landmarks.find((a) => a && a.id === lm.id) : null;
    const ly = Array.isArray(auth?.position) && fin(auth.position[1]) ? auth.position[1] : 0;
    consider({
      x: lm.x,
      y: ly,
      z: lm.z,
      label: lm.name || 'Landmark',
      kind: 'landmark',
      arrivalRadius: 320,
      targetId: lm.id || '',
    }, snapR);
  }

  // 7. Active Recovery Pods
  for (let i = 0; i < (model.recoveries?.length || 0); i++) {
    const rec = model.recoveries[i];
    if (!rec) continue;
    consider({
      x: rec.x,
      y: 0,
      z: rec.z,
      label: 'Recovery Pod',
      kind: 'recovery',
      arrivalRadius: 220,
      targetId: rec.id || '',
    }, snapR);
  }

  if (best) return best;

  // 8. Arbitrary free-space sector point!
  return {
    x: Math.round(x),
    y: 0,
    z: Math.round(z),
    label: formatCoordLabel(x, z),
    kind: 'point',
    arrivalRadius: 320,
    targetId: '',
  };
}
