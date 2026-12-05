/**
 * TGT-03 / Phase 4 (#444) subsystem aim. Live only: no persist, no DOM.
 * Cycles null (Hull) -> 'engine' -> 'weapons' -> 'shields' -> 'sensors' -> null
 * while a live ship is locked; clears to null if target changes or is not a ship.
 */

export const SUBSYS_PART_ENGINE = 'engine';
export const SUBSYS_PARTS = Object.freeze(['engine', 'weapons', 'shields', 'sensors']);
const SUBSYS_PART_SET = new Set(SUBSYS_PARTS);

// Session-only last locked target per ctx so changing locked ships clears part.
const lastTargetByCtx = new WeakMap();

export function healSubsysPart(part) {
  return typeof part === 'string' && SUBSYS_PART_SET.has(part) ? part : null;
}

export function lockIsShip(t) {
  return !!(t && t.object && t.state && !t.lockKind);
}

export function dropPartIfNotShip(ctx) {
  if (!ctx || !ctx.targets) return;
  const cur = ctx.targets.current;
  if (!lockIsShip(cur)) {
    ctx.targets.part = null;
    lastTargetByCtx.delete(ctx);
    return;
  }
  const prev = lastTargetByCtx.get(ctx);
  if (prev !== undefined && prev !== cur) {
    ctx.targets.part = null;
  }
  lastTargetByCtx.set(ctx, cur);
}

export function cycleSubsysPart(ctx) {
  if (!ctx || !ctx.targets) return null;
  if (ctx.flags && ctx.flags.docked) return healSubsysPart(ctx.targets.part);
  if (ctx.flags && (ctx.flags.chartOpen || ctx.flags.holdOpen)) return healSubsysPart(ctx.targets.part);
  if (ctx.gate && ctx.gate.jumping) return healSubsysPart(ctx.targets.part);
  const cur = ctx.targets.current;
  if (!lockIsShip(cur)) {
    ctx.targets.part = null;
    lastTargetByCtx.delete(ctx);
    return null;
  }
  const prev = lastTargetByCtx.get(ctx);
  const active = (prev !== undefined && prev !== cur) ? null : healSubsysPart(ctx.targets.part);
  const idx = active === null ? -1 : SUBSYS_PARTS.indexOf(active);
  const next = idx + 1 < SUBSYS_PARTS.length ? SUBSYS_PARTS[idx + 1] : null;
  ctx.targets.part = next;
  lastTargetByCtx.set(ctx, cur);
  return next;
}

/** Explicitly set or clear targeted subsystem ('engine'|'weapons'|'shields'|'sensors'|null). */
export function setSubsysPart(ctx, part) {
  if (!ctx || !ctx.targets) return null;
  const cur = ctx.targets.current;
  if (!lockIsShip(cur)) {
    ctx.targets.part = null;
    lastTargetByCtx.delete(ctx);
    return null;
  }
  const next = healSubsysPart(part);
  ctx.targets.part = next;
  lastTargetByCtx.set(ctx, cur);
  return next;
}

/** Backward-compatible Wave 100 entry point — now cycles all 4 subsystem channels. */
export function toggleEnginePart(ctx) {
  return cycleSubsysPart(ctx);
}

/** Active targeted subsystem channel for `ship`, or null if Hull / different target. */
export function preferredSubsystem(ctx, ship) {
  if (!ctx || !ctx.targets) return null;
  const part = healSubsysPart(ctx.targets.part);
  if (!part) return null;
  const cur = ctx.targets.current;
  return (ship && cur === ship && lockIsShip(cur)) ? part : null;
}

/** Backward-compatible Wave 100 check for engine-specific aim. */
export function prefersEngine(ctx, ship) {
  return preferredSubsystem(ctx, ship) === SUBSYS_PART_ENGINE;
}
