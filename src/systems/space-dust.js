/**
 * Space dust & Travel Drive velocity streaks — 1 draw call, zero per-frame allocations.
 *
 * Wraps 340 sparse dust particles seamlessly inside a 260 u cube around the live
 * camera in world space. At slow local speeds (20-120 u/s) motes drift gently past
 * the hull so massive stations and trusses read with crisp tactile parallax; in
 * Travel Drive or Orbital Highway corridors (400-3,600 u/s) each mote stretches
 * along -velocity into sleek cyan-white slip-streaks.
 */

import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

const COUNT = 340;
const BOX_SIZE = 260;
const HALF_BOX = BOX_SIZE * 0.5;
const MIN_SPEED = 4;

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapCoord(v, center) {
  let d = v - center;
  d = ((d + HALF_BOX) % BOX_SIZE + BOX_SIZE) % BOX_SIZE - HALF_BOX;
  return center + d;
}

export function initSpaceDust(ctx) {
  let lines = null;
  let posAttr = null;
  let colAttr = null;
  let mat = null;
  const seeds = new Float32Array(COUNT * 3);
  const bright = new Float32Array(COUNT);

  withoutGlobalRandom(() => {
    const rng = makeRng(0x5a17d057);
    const positions = new Float32Array(COUNT * 2 * 3);
    const colors = new Float32Array(COUNT * 2 * 3);

    for (let i = 0; i < COUNT; i++) {
      seeds[i * 3 + 0] = (rng() - 0.5) * BOX_SIZE;
      seeds[i * 3 + 1] = (rng() - 0.5) * BOX_SIZE;
      seeds[i * 3 + 2] = (rng() - 0.5) * BOX_SIZE;
      bright[i] = 0.45 + rng() * 0.55;
    }

    const geo = new THREE.BufferGeometry();
    posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr = new THREE.BufferAttribute(colors, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);

    mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    lines = new THREE.LineSegments(geo, mat);
    lines.name = 'space-dust-streaks';
    lines.frustumCulled = false;
    ctx.scene.add(lines);
  });

  function update() {
    if (!lines || !posAttr || !colAttr) return;
    const hide = ctx.flags?.docked === true
      || ctx.gate?.jumping === true
      || ctx.settings?.reducedMotion === true;
    lines.visible = !hide;
    if (hide) return;

    const camPos = ctx.camera?.position;
    const vel = ctx.ship?.velocity;
    if (!camPos || !vel) return;

    const vx = vel.x;
    const vy = vel.y;
    const vz = vel.z;
    const speed = Math.hypot(vx, vy, vz);
    const travel = ctx.ship?.travelState === 'engaged';
    const highway = ctx.ship?.highwayActive === true;

    if (speed < MIN_SPEED) {
      lines.visible = false;
      return;
    }

    const invS = 1 / speed;
    const dx = vx * invS;
    const dy = vy * invS;
    const dz = vz * invS;

    // Tactile tiny mote trails at local cruise, sleek long streaks in Travel Drive / Highway.
    let streakLen = 0.55 + Math.min(speed / 120, 1.5) * 1.1;
    if (highway) {
      streakLen = Math.min(34, 8 + speed * 0.0085);
    } else if (travel || speed > 260) {
      streakLen = Math.min(24, 2.2 + (speed - 140) * 0.012);
    }

    const cx = camPos.x;
    const cy = camPos.y;
    const cz = camPos.z;
    const pArr = posAttr.array;
    const cArr = colAttr.array;

    // Color shifts from subtle cool-white local dust to crisp cyan-gold in Travel / Highway.
    const headR = highway ? 0.92 : (travel ? 0.72 : 0.72);
    const headG = highway ? 0.96 : (travel ? 0.96 : 0.84);
    const headB = highway ? 0.65 : (travel ? 1.0 : 0.94);
    const tailScale = highway ? 0.14 : (travel ? 0.10 : 0.25);

    const speedAlpha = Math.min(1, (speed - MIN_SPEED) / 36);
    mat.opacity = (highway ? 0.76 : (travel ? 0.68 : 0.34)) * speedAlpha;

    for (let i = 0; i < COUNT; i++) {
      const i3 = i * 3;
      const wx = wrapCoord(seeds[i3 + 0], cx);
      const wy = wrapCoord(seeds[i3 + 1], cy);
      const wz = wrapCoord(seeds[i3 + 2], cz);

      // Soft edge fade near the wrap boundary so streaks never pop in/out.
      const ex = Math.abs(wx - cx) / HALF_BOX;
      const ey = Math.abs(wy - cy) / HALF_BOX;
      const ez = Math.abs(wz - cz) / HALF_BOX;
      const edge = Math.max(ex, ey, ez);
      const fade = edge > 0.75 ? Math.max(0, 1 - (edge - 0.75) * 4) : 1;
      // Keep the immediate 12 u bubble around the camera clear so dust never clips the lens.
      const dCam = Math.hypot(wx - cx, wy - cy, wz - cz);
      const nearFade = dCam < 14 ? Math.max(0, (dCam - 6) / 8) : 1;
      const w = bright[i] * fade * nearFade;

      const o = i * 6;
      pArr[o + 0] = wx;
      pArr[o + 1] = wy;
      pArr[o + 2] = wz;
      pArr[o + 3] = wx - dx * streakLen;
      pArr[o + 4] = wy - dy * streakLen;
      pArr[o + 5] = wz - dz * streakLen;

      cArr[o + 0] = headR * w;
      cArr[o + 1] = headG * w;
      cArr[o + 2] = headB * w;
      cArr[o + 3] = headR * w * tailScale;
      cArr[o + 4] = headG * w * tailScale;
      cArr[o + 5] = headB * w * tailScale;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  return { update };
}
