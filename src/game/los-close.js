/**
 * Signed LOS close rate. Pure: no DOM, no WEAPONS index, no persist.
 * along = relVel · los / |los| when |los| > ε, else 0.
 * Negative = approach (d(dist)/dt). Do not use speed magnitude.
 */

const LOS_EPS_SQ = 1e-4;

function num3(v) {
  return !!v && typeof v === 'object'
    && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

/**
 * @param {{x:number,y:number,z:number}} fromPos
 * @param {{x:number,y:number,z:number}} targetPos
 * @param {{x:number,y:number,z:number}} relVel targetVel − ship.velocity
 * @returns {number}
 */
export function losCloseRate(fromPos, targetPos, relVel) {
  if (!num3(fromPos) || !num3(targetPos) || !num3(relVel)) return 0;
  const lx = targetPos.x - fromPos.x;
  const ly = targetPos.y - fromPos.y;
  const lz = targetPos.z - fromPos.z;
  const losSq = lx * lx + ly * ly + lz * lz;
  if (!(losSq > LOS_EPS_SQ)) return 0;
  return (relVel.x * lx + relVel.y * ly + relVel.z * lz) / Math.sqrt(losSq);
}

/**
 * Issue #487: world-frame ballistic intercept time for a projectile launched
 * from `fromPos` at world speed `projSpeed` (spawnProjectile sets world velocity
 * `dir * speed` without inheriting shooter velocity) against a target at
 * `targetPos` moving with world velocity `targetVel`.
 *
 * Solves |(targetPos - fromPos) + targetVel * t|^2 = (projSpeed * t)^2 for the
 * smallest positive root t, clamped safely to [0, (dist / projSpeed) * 2.5].
 * Pure, zero-allocation, zero-RNG; returns 0 on degenerate inputs.
 *
 * @param {{x:number,y:number,z:number}} fromPos
 * @param {{x:number,y:number,z:number}} targetPos
 * @param {{x:number,y:number,z:number}|null|undefined} targetVel
 * @param {number} projSpeed
 * @returns {number}
 */
export function worldInterceptTime(fromPos, targetPos, targetVel, projSpeed) {
  if (!num3(fromPos) || !num3(targetPos) || !Number.isFinite(projSpeed) || projSpeed <= 0) return 0;
  const rx = targetPos.x - fromPos.x;
  const ry = targetPos.y - fromPos.y;
  const rz = targetPos.z - fromPos.z;
  const c = rx * rx + ry * ry + rz * rz;
  if (!(c > LOS_EPS_SQ)) return 0;
  const dist = Math.sqrt(c);
  const linear = dist / projSpeed;
  if (!num3(targetVel)) return linear;
  const vx = targetVel.x;
  const vy = targetVel.y;
  const vz = targetVel.z;
  const vSq = vx * vx + vy * vy + vz * vz;
  if (!(vSq > 1e-8)) return linear;
  const a = vSq - projSpeed * projSpeed;
  const b = 2 * (rx * vx + ry * vy + rz * vz);
  const maxT = linear * 2.5;
  let t = linear;
  if (Math.abs(a) < 1e-6) {
    if (b < -1e-6) t = -c / b;
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t1 = (-b - sq) / (2 * a);
      const t2 = (-b + sq) / (2 * a);
      let best = Infinity;
      if (t1 > 0 && t1 < best) best = t1;
      if (t2 > 0 && t2 < best) best = t2;
      if (Number.isFinite(best)) t = best;
    }
  }
  if (!Number.isFinite(t) || t < 0) return linear;
  return t > maxT ? maxT : t;
}
