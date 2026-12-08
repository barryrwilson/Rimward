/**
 * Play-card mutex for hail / galaxy chart / berth records.
 * Authored ids only. One session defer slot. Boolean reads — no per-frame DOM.
 * Never writes ctx.flags.paused. Never throws.
 */

export const OVERLAY_IDS = Object.freeze(['hail', 'chart', 'berth', 'hold']);

/** @type {null | { ship: object, intents?: string[], line?: string, demand?: unknown, salvage?: boolean }} */
let deferredHail = null;

function flagsOf(ctx) {
  return ctx && ctx.flags;
}

/**
 * Issue #100 — the berth owns the screen. A docked pilot is standing at a
 * station desk, not sitting on a channel: no hail card opens over the panel,
 * none stays open, no digit resolves one, and nothing the berth swallowed is
 * held back to reappear at launch. Session flag only; never throws.
 */
export function dockedAtBerth(ctx) {
  try {
    return !!(ctx && ctx.flags && ctx.flags.docked === true);
  } catch {
    return false;
  }
}

export function overlayIsOpen(ctx, id) {
  try {
    const f = flagsOf(ctx);
    if (!f) return false;
    if (id === 'hail') return f.hailOpen === true;
    if (id === 'chart') return f.chartOpen === true;
    if (id === 'berth') return f.berthOpen === true;
    if (id === 'hold') return f.holdOpen === true;
    return false;
  } catch {
    return false;
  }
}

function bodyKids() {
  const body = typeof document !== 'undefined' ? document.body : null;
  return body && body.children ? body.children : null;
}

/** Title capture still owns keys while `#rw-title` is a body child. */
export function titleOwnsScreen() {
  try {
    const kids = bodyKids();
    if (!kids) return false;
    for (let i = 0; i < kids.length; i++) {
      if (kids[i] && kids[i].id === 'rw-title') return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Settings z-80 panel: body child, inner dialog labelled Settings. */
export function settingsOwnsScreen() {
  try {
    let api = null;
    try {
      const w = typeof window !== 'undefined' ? window : null;
      if (w && w.__ctx && w.__ctx.settingsApi) api = w.__ctx.settingsApi;
    } catch {
      api = null;
    }
    if (api && typeof api.isOpen === 'function' && api.isOpen() === true) return true;
  } catch {
    /* fail closed to DOM sniff */
  }
  try {
    const kids = bodyKids();
    if (!kids) return false;
    for (let i = 0; i < kids.length; i++) {
      const root = kids[i];
      if (!root || !root.children) continue;
      const d = root.style && root.style.display;
      if (!d || d === 'none') continue;
      const inner = root.children;
      for (let j = 0; j < inner.length; j++) {
        const p = inner[j];
        if (p && typeof p.getAttribute === 'function' && p.getAttribute('aria-label') === 'Settings') {
          return true;
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

/** Pilot's Guide z-82 modal: sits above Settings (80), Title (70), and Pause (50). */
export function guideOwnsScreen(ctx) {
  try {
    if (ctx && ctx.guideApi && typeof ctx.guideApi.isOpen === 'function' && ctx.guideApi.isOpen() === true) {
      return true;
    }
    const w = typeof window !== 'undefined' ? window : null;
    const api = w && w.__ctx && w.__ctx.guideApi;
    if (api && typeof api.isOpen === 'function' && api.isOpen() === true) return true;
    return false;
  } catch {
    return false;
  }
}

export function isTypingFocus() {
  try {
    const focus = typeof document !== 'undefined' ? document.activeElement : null;
    if (!focus) return false;
    const tag = focus.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!focus.isContentEditable;
  } catch {
    return false;
  }
}

/**
 * Issue #267: name which play surface actually owns the screen, so an agent
 * runner can tell why a lease was refused or dropped with the 'overlay' token
 * while observe() shows no hail/chart/berth card. First match wins; '' means
 * nothing owns the screen. Authored words only, never DOM markup.
 */
export function overlayCause(ctx) {
  try {
    if (guideOwnsScreen(ctx) === true) return 'guide';
  } catch { /* helper miss */ }
  try {
    if (typeof titleOwnsScreen === 'function' && titleOwnsScreen() === true) return 'title';
  } catch { /* helper miss */ }
  try {
    if (ctx && ctx.models && typeof ctx.models.isOpen === 'function' && ctx.models.isOpen() === true) return 'models';
  } catch { /* helper miss */ }
  try {
    if (typeof isTypingFocus === 'function' && isTypingFocus() === true) return 'typing';
  } catch { /* helper miss */ }
  try {
    if (typeof settingsOwnsScreen === 'function' && settingsOwnsScreen() === true) return 'settings';
  } catch { /* helper miss */ }
  return '';
}

export function playSurfaceBlocked(ctx) {
  try {
    if (guideOwnsScreen(ctx)) return true;
    if (titleOwnsScreen()) return true;
    if (ctx && ctx.models && typeof ctx.models.isOpen === 'function' && ctx.models.isOpen()) return true;
    if (isTypingFocus()) return true;
    return false;
  } catch {
    return false;
  }
}

export function hailCalmOk(ctx, ship) {
  try {
    if (!ship || !ship.state || ship.state.destroyed) return false;
    const now = (ctx && ctx.world && typeof ctx.world.time === 'number') ? ctx.world.time : 0;
    const calm = (ship.ai && typeof ship.ai.calmUntil === 'number') ? ship.ai.calmUntil : 0;
    return now >= calm;
  } catch {
    return false;
  }
}

/**
 * @returns {true | false | 'defer'}
 */
export function canShowHail(ctx, ship) {
  try {
    // Issue #100: refuse outright, never 'defer'. A hull that called while the
    // player was at a desk does not get to hold the one slot and speak later.
    if (dockedAtBerth(ctx)) return false;
    if (!hailCalmOk(ctx, ship)) return false;
    if (overlayIsOpen(ctx, 'chart') || overlayIsOpen(ctx, 'berth') || overlayIsOpen(ctx, 'hold')) return 'defer';
    return true;
  } catch {
    return false;
  }
}

export function canOpenPlayCard(ctx, id) {
  try {
    if (id !== 'hail' && id !== 'chart' && id !== 'berth' && id !== 'hold') return false;
    if (id !== 'hail' && overlayIsOpen(ctx, 'hail')) return false;
    if (id !== 'chart' && overlayIsOpen(ctx, 'chart')) return false;
    if (id !== 'berth' && overlayIsOpen(ctx, 'berth')) return false;
    if (id !== 'hold' && overlayIsOpen(ctx, 'hold')) return false;
    return true;
  } catch {
    return false;
  }
}

export function deferIncomingHail(ev) {
  try {
    if (!ev || !ev.ship) {
      deferredHail = null;
      return;
    }
    deferredHail = {
      ship: ev.ship,
      intents: ev.intents,
      line: ev.line,
      demand: ev.demand,
      salvage: ev.salvage,
    };
  } catch {
    deferredHail = null;
  }
}

export function dropDeferredHail(ship) {
  try {
    if (!deferredHail) return;
    if (!ship || deferredHail.ship === ship) deferredHail = null;
  } catch {
    deferredHail = null;
  }
}

/** Returns the slot only when chart/berth are closed and the hull is still hailable. */
export function takeDeferredHail(ctx) {
  try {
    const slot = deferredHail;
    if (!slot) return null;
    // Issue #100: a docked pilot is never handed the slot. hail.js empties it
    // on the docking frame, so this is the second lock on the same door.
    if (dockedAtBerth(ctx)) return null;
    if (overlayIsOpen(ctx, 'chart') || overlayIsOpen(ctx, 'berth') || overlayIsOpen(ctx, 'hold')) return null;
    deferredHail = null;
    const ship = slot.ship;
    if (!ship || !ship.state || ship.state.destroyed) return null;
    if (ctx && ctx.ships && !ctx.ships.includes(ship)) return null;
    if (!hailCalmOk(ctx, ship)) return null;
    return slot;
  } catch {
    deferredHail = null;
    return null;
  }
}

export function hailDigitsAllowed(ctx) {
  try {
    if (ctx && ctx.flags && ctx.flags.paused) return false;
    if (dockedAtBerth(ctx)) return false; // issue #100: the desk owns the digits
    if (playSurfaceBlocked(ctx)) return false;
    if (settingsOwnsScreen()) return false;
    if (overlayIsOpen(ctx, 'chart') || overlayIsOpen(ctx, 'berth') || overlayIsOpen(ctx, 'hold')) return false;
    return true;
  } catch {
    return false;
  }
}

/** Session berth hold. Missing flag / throw → false. Never reads as pause. */
export function berthHeld(ctx) {
  try {
    return !!(ctx && ctx.flags && ctx.flags.berthHold === true);
  } catch {
    return false;
  }
}

/** Session berth hold writer. Never writes flags.paused. Never throws. */
export function setBerthHold(ctx, next) {
  try {
    if (!ctx || !ctx.flags) return;
    ctx.flags.berthHold = next === true;
  } catch {
    /* skip hold write; never fall back to paused */
  }
}
