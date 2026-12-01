import * as THREE from 'three';
import { recordPosition } from '../game/world.js';
import { styleFor } from '../game/faction-style.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { NEAR_RANGE, MID_RANGE, MID_CAP } from '../game/traffic-tiers.js';

/**
 * Mid-traffic distant drive lights — system scale/population mid band.
 *
 * Abstract world records in the mid band (NEAR_RANGE < d <= MID_RANGE) are
 * rendered as ONE THREE.Points layer of soft Gaussian drive-light glints at
 * 8 Hz (zero polygon meshes, 0 triangles). Inside NEAR_RANGE (<= 900 u), only
 * real GLB hulls from traffic.js render. Docked and terminal records
 * (dead/captured/inTransit) never draw, and records beyond MID_RANGE are owned
 * by far-traffic, so no record is ever drawn twice.
 *
 * Presentation-only: no AI, no collision, no combat, no FX, no per-frame
 * simulation and no persistent fields on records or world state.
 *
 * Contract:
 *   initMidTraffic(ctx) -> { update(dt) }
 *   - one Points layer named 'mid-traffic-proxies', capacity MID_CAP (40),
 *     0 triangles (soft radial glow sprite, AdditiveBlending, depthWrite false).
 *   - refreshes from ctx.world.records at 8 Hz via recordPosition, nearest
 *     records first when more than MID_CAP qualify.
 *   - shouldShowMidProxy draws when distance is finite, > NEAR_RANGE and
 *     <= MID_RANGE, and the record is neither live, docked, nor terminal.
 *   - per-point colour derives from the faction's drive-glow palette and dims
 *     across (NEAR_RANGE, MID_RANGE] toward far-traffic for a smooth handoff.
 *   - rebuilds/refreshes on 'systemLoaded' and on a record-bank swap,
 *     disposing geometry, material, and sprite texture cleanly.
 *   - reducedMotion parity: nothing animates per frame; only the 8 Hz
 *     abstract-position refresh advances.
 */

const REFRESH_SECONDS = 1 / 8; // issue #339: mid band 5-10 Hz
const LAYER_NAME = 'mid-traffic-proxies';
const POINT_SIZE = 9; // world units (sizeAttenuation); ~2 px core at 1000 u
const BRIGHTNESS_MIN = 0.55;
const BRIGHTNESS_SPAN = 0.15;
const FAR_DIM_FACTOR = 0.55;

const _pos = new THREE.Vector3();
const _color = new THREE.Color();
const _white = new THREE.Color(0xffffff);

/** FNV-1a — stable string hash (no Math.random: rebuilds stay deterministic). */
function hashString(text) {
  const s = typeof text === 'string' ? text : String(text ?? '');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Per-system seed: the same system id always yields the same glint variation. */
function seedForSystem(systemId) {
  return hashString('mid-traffic:' + (systemId ?? ''));
}

/** Deterministic 0..1 draw from a seed + salt (xorshift-style avalanche). */
function unit(seed, salt) {
  let x = (seed ^ hashString(salt)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 2246822507) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489909) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/**
 * Soft Gaussian radial drive-light sprite (shared helper for mid- and
 * far-traffic). Reaches alpha 0 before the quad edge so Points never show a
 * square border or hard disc.
 */
export function makeDriveLightTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) {
    const half = size / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.20)');
    grad.addColorStop(0.70, 'rgba(255,255,255,0.03)');
    grad.addColorStop(0.92, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Pure handoff predicate, exported so tests can pin the exact boundaries.
 *   0..900 u  -> false (near bubble: only real GLB hulls from traffic.js render)
 *   900.01 u  -> true  (mid-band distant drive light)
 *   2500 u    -> true  (last mid-band frame)
 *   2500.01 u -> false (far-traffic owns beyond MID_RANGE)
 * Live, docked, and terminal (dead/captured/inTransit) records never draw.
 */
export function shouldShowMidProxy(rec, distance) {
  if (!rec || rec.live === true) return false;
  if (rec.state === 'docked' || rec.state === 'dead' || rec.state === 'captured' || rec.state === 'inTransit') return false;
  if (!Number.isFinite(distance)) return false;
  return distance > NEAR_RANGE && distance <= MID_RANGE;
}

/**
 * Mid-traffic distant drive-light layer. Presentation-only: reads
 * ctx.world.records, ctx.world.currentSystem and the player position; writes
 * only its own scene Points object and userData (session-only bookkeeping).
 */
export function initMidTraffic(ctx) {
  let points = null;
  let positions = null;
  let colors = null;
  let builtSystem = null;
  let knownRecords = null;
  let refreshAccum = 0;

  function playerPosition() {
    const obj = ctx.ship?.object;
    if (obj?.position) return obj.position;
    return ctx.camera?.position ?? null;
  }

  function hideSlot(slot) {
    const o = slot * 3;
    positions[o] = 0;
    positions[o + 1] = 0;
    positions[o + 2] = 0;
    // Additive blending: black (0, 0, 0) renders invisibly.
    colors[o] = 0;
    colors[o + 1] = 0;
    colors[o + 2] = 0;
  }

  /**
   * 8 Hz refresh. Candidate records are collected, sorted nearest-first and
   * capped at MID_CAP; hidden slots stay black (0, 0, 0). No record is mutated.
   */
  function refresh() {
    if (!points) return;
    const records = Array.isArray(ctx.world?.records) ? ctx.world.records : [];
    const playerPos = playerPosition();
    const userData = points.userData;
    const seed = userData.seed;
    const candidates = [];
    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec || typeof rec !== 'object') continue;
      recordPosition(rec, _pos);
      const distance = playerPos ? _pos.distanceTo(playerPos) : Infinity;
      if (!shouldShowMidProxy(rec, distance)) continue;
      candidates.push({ rec, x: _pos.x, y: _pos.y, z: _pos.z, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    if (candidates.length > MID_CAP) candidates.length = MID_CAP;

    const ids = new Array(MID_CAP).fill(null);
    const slotRecords = new Array(MID_CAP).fill(null);
    const distances = new Array(MID_CAP).fill(Infinity);
    const visibleIds = [];
    for (let slot = 0; slot < MID_CAP; slot++) {
      const c = candidates[slot];
      if (!c) {
        hideSlot(slot);
        continue;
      }
      const rec = c.rec;
      const key = typeof rec.id === 'string' ? rec.id : String(slot);
      const o = slot * 3;
      positions[o] = c.x;
      positions[o + 1] = c.y;
      positions[o + 2] = c.z;
      const style = styleFor(rec.faction);
      _color.setHex(style.glow ?? style.accent);
      // Slight warm-white core lift so distant drive lights read like real
      // engines rather than saturated neon dots, then dim across (900, 2500].
      _color.lerp(_white, 0.25);
      _color.multiplyScalar(BRIGHTNESS_MIN + unit(seed, 'bright:' + key) * BRIGHTNESS_SPAN);
      const bandT = THREE.MathUtils.clamp(
        (c.distance - NEAR_RANGE) / (MID_RANGE - NEAR_RANGE), 0, 1,
      );
      _color.multiplyScalar(1 - bandT * (1 - FAR_DIM_FACTOR));
      colors[o] = _color.r;
      colors[o + 1] = _color.g;
      colors[o + 2] = _color.b;
      const id = typeof rec.id === 'string' ? rec.id : null;
      ids[slot] = id;
      slotRecords[slot] = rec;
      distances[slot] = c.distance;
      if (id) visibleIds.push(id);
    }

    points.geometry.attributes.position.needsUpdate = true;
    points.geometry.attributes.color.needsUpdate = true;
    points.visible = visibleIds.length > 0;
    userData.instanceRecordIds = ids;
    userData.instanceRecords = slotRecords;
    userData.instanceDistances = distances;
    userData.visibleRecordIds = visibleIds;
    userData.visibleCount = visibleIds.length;
    userData.nearProxyCount = 0;
    userData.nearProxyIds = [];
    userData.lastRefreshAt = ctx.world?.time ?? 0;
  }

  /**
   * Handoff guard: a record can promote to a real hull (or dock/terminate)
   * between the 8 Hz refreshes. Hide any visible slot on the very next frame so
   * a duplicate drive light never overlaps a live hull.
   */
  function hidePromoted() {
    if (!points) return;
    const userData = points.userData;
    const records = userData.instanceRecords;
    if (!Array.isArray(records)) return;
    let changed = false;
    for (let slot = 0; slot < records.length; slot++) {
      const rec = records[slot];
      if (!rec) continue;
      if (rec.live !== true && rec.state !== 'docked' && rec.state !== 'dead' && rec.state !== 'captured' && rec.state !== 'inTransit') continue;
      hideSlot(slot);
      records[slot] = null;
      if (userData.instanceRecordIds[slot] !== null) {
        userData.instanceRecordIds[slot] = null;
        changed = true;
      }
    }
    if (changed) {
      points.geometry.attributes.position.needsUpdate = true;
      points.geometry.attributes.color.needsUpdate = true;
      userData.visibleRecordIds = userData.instanceRecordIds.filter((id) => id !== null);
      userData.visibleCount = userData.visibleRecordIds.length;
      points.visible = userData.visibleCount > 0;
      userData.nearProxyCount = 0;
      userData.nearProxyIds = [];
    }
  }

  function disposeCurrent() {
    if (!points) return;
    if (points.parent) points.parent.remove(points);
    else ctx.scene?.remove?.(points);
    points.geometry?.dispose?.();
    points.material?.map?.dispose?.();
    points.material?.dispose?.();
    points = null;
    positions = null;
    colors = null;
  }

  function build(systemId) {
    // Scene construction consumes global Math.random via THREE UUIDs; keep the
    // harness's seeded content stream byte-identical.
    withoutGlobalRandom(() => {
      disposeCurrent();
      const seed = seedForSystem(systemId);
      positions = new Float32Array(MID_CAP * 3);
      colors = new Float32Array(MID_CAP * 3);
      const geometry = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      const colAttr = new THREE.BufferAttribute(colors, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', posAttr);
      geometry.setAttribute('color', colAttr);
      const material = new THREE.PointsMaterial({
        size: POINT_SIZE,
        sizeAttenuation: true,
        map: makeDriveLightTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      points = new THREE.Points(geometry, material);
      points.name = LAYER_NAME;
      points.frustumCulled = false;
      points.userData = {
        capacity: MID_CAP,
        proxyTriangles: 0,
        refreshSeconds: REFRESH_SECONDS,
        system: systemId ?? null,
        seed,
        visibleCount: 0,
        instanceRecordIds: new Array(MID_CAP).fill(null),
        instanceRecords: new Array(MID_CAP).fill(null),
        instanceDistances: new Array(MID_CAP).fill(Infinity),
        visibleRecordIds: [],
        nearProxyCount: 0,
        nearProxyIds: [],
        lastRefreshAt: 0,
      };
      ctx.scene?.add?.(points);
      builtSystem = systemId ?? null;
      refresh();
    });
  }

  build(ctx.world?.currentSystem ?? null);
  knownRecords = ctx.world?.records ?? null;

  return {
    update(dt) {
      hidePromoted();
      const events = Array.isArray(ctx.lastEvents) ? ctx.lastEvents : [];
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev || ev.type !== 'systemLoaded') continue;
        const to = ev.to ?? ctx.world?.currentSystem ?? builtSystem;
        if (to !== builtSystem) build(to);
        else refresh();
        knownRecords = ctx.world?.records ?? null;
        refreshAccum = 0;
        break;
      }

      if (ctx.world?.records !== knownRecords) {
        knownRecords = ctx.world?.records ?? null;
        const current = ctx.world?.currentSystem ?? null;
        if (current !== builtSystem) build(current);
        else refresh();
        refreshAccum = 0;
      }

      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      refreshAccum += step;
      if (refreshAccum >= REFRESH_SECONDS) {
        refreshAccum %= REFRESH_SECONDS;
        refresh();
      }
    },
  };
}
