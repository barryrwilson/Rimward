import * as THREE from 'three';
import { recordPosition } from '../game/world.js';
import { styleFor } from '../game/faction-style.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { MID_RANGE, FAR_CAP } from '../game/traffic-tiers.js';
import { makeDriveLightTexture } from './mid-traffic.js';

/**
 * Far-traffic distant drive lights — system scale/population far band.
 *
 * Abstract world records (game/world.js) beyond MID_RANGE (> 2500 u) are drawn
 * as ONE THREE.Points layer of soft Gaussian drive-light glints at 1 Hz (zero
 * polygon meshes, 0 triangles). Presentation-only: no AI, no collision, no
 * combat, no per-frame simulation, and no persistent fields on records or
 * world state.
 *
 * Contract:
 *   initFarTraffic(ctx) -> { update(dt) }
 *   - one Points layer named 'far-traffic-impostors', capacity FAR_CAP (256),
 *     0 triangles (soft radial glow sprite, AdditiveBlending, depthWrite false).
 *   - refreshes from ctx.world.records at 1 Hz via recordPosition.
 *   - hidden while live, inside <= MID_RANGE, docked, or terminal
 *     (dead/captured/inTransit), so no record is ever drawn by two layers.
 *   - rebuilds/refreshes on 'systemLoaded' and on a record-bank swap,
 *     disposing geometry, material, and sprite texture cleanly.
 *   - reducedMotion parity: nothing animates per frame; only the 1 Hz
 *     abstract-position refresh advances.
 */

const CAPACITY = FAR_CAP; // issue #338: 150–300 far lights, one draw call
const REFRESH_SECONDS = 1; // issue #338: 1 Hz from abstract records
const LAYER_NAME = 'far-traffic-impostors';
const POINT_SIZE = 13; // world units (sizeAttenuation); ~1.5 px core at 3000 u
const BRIGHTNESS_MIN = 0.34;
const BRIGHTNESS_SPAN = 0.14;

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
  return hashString('far-traffic:' + (systemId ?? ''));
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
 * Pure handoff predicate, exported so a test can pin the exact boundaries:
 *   900 u    -> false (near bubble: real GLB hulls only)
 *   2499 u   -> false (mid-traffic owns (900, 2500])
 *   2500 u   -> false (mid-traffic owns the last mid-band frame)
 *   2500.01  -> true (far band starts beyond MID_RANGE)
 * Live, docked, and terminal (dead/captured/inTransit) records never draw.
 */
export function shouldShowImpostor(rec, distance) {
  if (!rec || rec.live === true) return false;
  // Docked ships sit inside stations; terminal records must not leave ghosts.
  if (rec.state === 'docked' || rec.state === 'dead' || rec.state === 'captured' || rec.state === 'inTransit') return false;
  if (!Number.isFinite(distance)) return false;
  return distance > MID_RANGE;
}

/**
 * Far-traffic distant drive-light layer. Presentation-only: reads
 * ctx.world.records, ctx.world.currentSystem and the player position; writes
 * only its own scene Points object and userData.
 */
export function initFarTraffic(ctx) {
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
    colors[o] = 0;
    colors[o + 1] = 0;
    colors[o + 2] = 0;
  }

  /**
   * 1 Hz refresh. Slots mirror the record bank indexes: hidden slots stay
   * black (0, 0, 0); visible slots beyond MID_RANGE show a soft distant
   * drive-light glint. No record is mutated.
   */
  function refresh() {
    if (!points) return;
    const records = Array.isArray(ctx.world?.records) ? ctx.world.records : [];
    const playerPos = playerPosition();
    const userData = points.userData;
    const seed = userData.seed;
    const ids = new Array(CAPACITY).fill(null);
    const visibleIds = [];
    let visible = 0;
    const count = Math.min(records.length, CAPACITY);

    for (let slot = 0; slot < CAPACITY; slot++) {
      const rec = slot < count ? records[slot] : null;
      let show = false;
      let distance = Infinity;
      if (rec && typeof rec === 'object') {
        recordPosition(rec, _pos);
        distance = playerPos ? _pos.distanceTo(playerPos) : Infinity;
        show = shouldShowImpostor(rec, distance);
      }
      if (!show) {
        hideSlot(slot);
        continue;
      }
      const key = typeof rec.id === 'string' ? rec.id : String(slot);
      const o = slot * 3;
      positions[o] = _pos.x;
      positions[o + 1] = _pos.y;
      positions[o + 2] = _pos.z;
      const style = styleFor(rec.faction);
      _color.setHex(style.glow ?? style.accent);
      _color.lerp(_white, 0.25);
      _color.multiplyScalar(BRIGHTNESS_MIN + unit(seed, 'bright:' + key) * BRIGHTNESS_SPAN);
      colors[o] = _color.r;
      colors[o + 1] = _color.g;
      colors[o + 2] = _color.b;
      const id = typeof rec.id === 'string' ? rec.id : null;
      ids[slot] = id;
      if (id) visibleIds.push(id);
      visible++;
    }

    points.geometry.attributes.position.needsUpdate = true;
    points.geometry.attributes.color.needsUpdate = true;
    points.visible = visible > 0;
    userData.instanceRecordIds = ids;
    userData.visibleRecordIds = visibleIds;
    userData.visibleCount = visible;
    userData.lastRefreshAt = ctx.world?.time ?? 0;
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
    // harness's seeded content stream byte-identical (issue #338).
    withoutGlobalRandom(() => {
      disposeCurrent();
      const seed = seedForSystem(systemId);
      positions = new Float32Array(CAPACITY * 3);
      colors = new Float32Array(CAPACITY * 3);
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
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      points = new THREE.Points(geometry, material);
      points.name = LAYER_NAME;
      points.frustumCulled = false;
      points.userData = {
        capacity: CAPACITY,
        proxyTriangles: 0,
        refreshSeconds: REFRESH_SECONDS,
        system: systemId ?? null,
        seed,
        visibleCount: 0,
        instanceRecordIds: new Array(CAPACITY).fill(null),
        visibleRecordIds: [],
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
