/**
 * Ship Hold / Manifest — in-flight overlay (`KeyI`, rebindable) & shared panel
 * body renderer reused by station.js for Dock Home access (#449).
 *
 * Text-safe DOM only (`textContent`, never `innerHTML`). Respects the
 * overlay-policy.js play-card mutex (`hold`), `Esc` cancel-then-close,
 * Settings/Title/Typing gates, and zero `Math.random()` draws.
 */

import '../ui/screens.css';
import {
  buildHoldManifest,
  jettisonManifestItem,
  manifestSignature,
} from '../game/cargo-manifest.js';
import {
  canOpenPlayCard,
  isTypingFocus,
  playSurfaceBlocked,
  settingsOwnsScreen,
} from './overlay-policy.js';
import { codeOf, shortLabel } from './bindings.js';
import { decodeKeyCode } from './key-code.js';

function liveHoldCode(ctx) {
  try {
    const code = codeOf(ctx, 'hold');
    if (typeof code === 'string' && code) return code;
  } catch {
    /* fallback to default */
  }
  return 'KeyI';
}

export function holdKeyShortLabel(ctx) {
  try {
    const lab = shortLabel(liveHoldCode(ctx));
    if (typeof lab === 'string' && lab && lab !== '?') return lab;
  } catch {
    /* fallback */
  }
  return 'I';
}

function settingsMutexOwns(ctx) {
  try {
    if (settingsOwnsScreen()) return true;
    if (ctx?.settingsApi && typeof ctx.settingsApi.isOpen === 'function' && ctx.settingsApi.isOpen() === true) {
      return true;
    }
  } catch {
    /* fail open to local guards */
  }
  return false;
}

function findPendingMatch(manifest, pending) {
  if (!pending || typeof pending !== 'object') return null;
  if (pending.kind === 'commodity') {
    return manifest.commodities.find((c) => c.commodity === pending.commodity) || null;
  }
  if (pending.kind === 'survivor') {
    return manifest.survivors.find((s) => s.faction === pending.faction && s.source === pending.source) || null;
  }
  if (pending.kind === 'data') {
    return manifest.dataLots.find(
      (d) => d.commodity === pending.commodity && d.source === pending.source && d.originFaction === pending.originFaction
    ) || null;
  }
  return null;
}

function pendingPromptText(item, pending, docked) {
  const qty = pending.kind === 'commodity'
    ? Math.max(1, Math.min(item.owned, pending.all ? item.owned : (pending.qty || 1)))
    : Math.max(1, Math.min(item.units, pending.all ? item.units : (pending.qty || item.units)));
  if (pending.kind === 'survivor') {
    return docked
      ? `Release ${qty} ${item.factionName} (${item.statusLabel}) from the hold at berth? No pay or standing is recorded.`
      : `Release ${qty} ${item.factionName} (${item.statusLabel}) in an intact escape pod?`;
  }
  if (pending.kind === 'data') {
    return docked
      ? `Discard ${qty} ${item.name} (${item.statusLabel} · ${item.originName}) at berth? This clears the filing permanently.`
      : `Jettison ${qty} ${item.name} (${item.statusLabel} · ${item.originName})?`;
  }
  return docked
    ? `Discard ${qty} ${item.name} at berth? This clears the cargo without pay.`
    : `Jettison ${qty} ${item.name}?`;
}

function setAttrSafe(node, key, val) {
  if (!node || node.capture || typeof node.setAttribute !== 'function') return;
  node.setAttribute(key, String(val));
}

/**
 * Shared Hold / Manifest body builder used by BOTH the in-flight overlay and
 * the docked Dock Home Hold / Manifest view.
 *
 * Uses `h` and `btn` exclusively so station.js's capture harness (`peekView` /
 * `perform`) works identically to live DOM rendering.
 */
export function renderHoldManifestBody(h, btn, panel, ctx, opts = {}) {
  const docked = opts.docked === true || ctx?.flags?.docked === true;
  const manifest = buildHoldManifest(ctx, {
    docked,
    systemId: opts.systemId,
    lockerAllowed: opts.lockerAllowed,
    fenceUnlocked: opts.fenceUnlocked,
  });
  const getPending = typeof opts.getPending === 'function' ? opts.getPending : () => null;
  const setPending = typeof opts.setPending === 'function' ? opts.setPending : () => {};
  const setNotice = typeof opts.setNotice === 'function' ? opts.setNotice : () => {};
  const redraw = typeof opts.onRedraw === 'function' ? opts.onRedraw : () => {};

  const capBar = h('div', 'hold-capacity-bar', panel);
  const capParts = [`General hold: ${manifest.generalUsed}/${manifest.cargoCapacity} u`];
  if (manifest.brigCapacity > 0) {
    let brigText = `Reinforced Brig: ${manifest.prisonersInBrig}/${manifest.brigCapacity} cells`;
    if (manifest.prisonersInGeneral > 0) {
      brigText += ` (+${manifest.prisonersInGeneral} in general hold)`;
    }
    capParts.push(brigText);
  }
  if (manifest.consignedTotal > 0) {
    capParts.push(`${manifest.consignedTotal} consigned (ferry)`);
  }
  h('div', 'hold-capacity-text', capBar, capParts.join(' · '));

  if (manifest.empty) {
    setPending(null);
    h('div', 'screen-note hold-empty', panel, 'Hold is empty.');
    return manifest;
  }

  const pending = getPending();
  if (pending) {
    const matched = findPendingMatch(manifest, pending);
    if (!matched || (pending.kind === 'commodity' && matched.owned < 1)) {
      setPending(null);
      setNotice(pending.kind === 'survivor'
        ? 'They are no longer in the hold.'
        : pending.kind === 'data'
          ? 'The filing is no longer in the hold.'
          : 'That cargo is no longer in the hold.');
    } else {
      const box = h('div', 'hold-confirm-box', panel);
      setAttrSafe(box, 'data-hold-confirm', pending.kind);
      h('div', 'hold-confirm-text', box, pendingPromptText(matched, pending, docked));
      const row = h('div', 'hold-actions', box);
      const confirmLabel = pending.kind === 'survivor'
        ? 'Confirm release'
        : docked ? 'Confirm discard' : 'Confirm jettison';
      btn(row, confirmLabel, () => {
        const armed = getPending();
        setPending(null);
        if (!armed) {
          redraw();
          return;
        }
        const res = jettisonManifestItem(ctx, armed);
        setNotice(res.notice || '');
        redraw();
      }, 'screen-btn screen-btn-warm hold-action-btn');
      btn(row, 'Esc — Cancel', () => {
        setPending(null);
        setNotice('');
        redraw();
      }, 'screen-btn hold-action-btn');
    }
  }

  const runAction = (spec, requiresConfirm) => {
    if (requiresConfirm) {
      setPending(spec);
      setNotice('');
      redraw();
      return;
    }
    setPending(null);
    const res = jettisonManifestItem(ctx, spec);
    setNotice(res.notice || '');
    redraw();
  };

  // ---- 1. Trade & mined commodities ----
  if (manifest.commodities.length > 0) {
    h('div', 'screen-sub hold-section-sub', panel, 'TRADE & MINED CARGO');
    for (let i = 0; i < manifest.commodities.length; i++) {
      const item = manifest.commodities[i];
      const card = h('div', 'hold-card', panel);
      card.commodity = item.commodity;
      card.hold = item.units;
      card.holdOwned = item.owned;
      setAttrSafe(card, 'data-hold-kind', 'commodity');
      setAttrSafe(card, 'data-commodity', item.commodity);

      const head = h('div', 'hold-card-head', card);
      const title = h('div', 'hold-card-title', head, `${item.name} ×${item.units}`);
      title.commodity = item.commodity;
      title.hold = item.units;
      title.holdOwned = item.owned;
      h('span', `hold-badge hold-badge-${item.legalityTone}`, head, item.legalityLabel);

      if (item.consigned > 0) {
        h('div', 'hold-meta', card, `Ownership: ${item.splitText}`);
      }
      h('div', 'hold-desc', card, item.description);
      h('div', 'hold-guide', card, `Where to unload: ${item.unload}`);

      const actions = h('div', 'hold-actions', card);
      if (item.owned < 1) {
        h('div', 'hold-consigned-note', actions, 'Consigned ferry cargo cannot be jettisoned.');
      } else {
        const verb = docked ? 'Discard' : 'Jettison';
        const oneLabel = item.owned === 1 ? `${verb} 1` : `${verb} 1`;
        const b1 = btn(actions, oneLabel, () => {
          runAction({ kind: 'commodity', commodity: item.commodity, qty: 1, all: false }, item.requiresConfirm);
        }, 'screen-btn hold-action-btn');
        b1.commodity = item.commodity;
        if (item.owned > 1) {
          const allLabel = item.consigned > 0
            ? `${verb} owned (${item.owned})`
            : `${verb} all (${item.owned})`;
          const bAll = btn(actions, allLabel, () => {
            runAction({ kind: 'commodity', commodity: item.commodity, qty: item.owned, all: true }, item.requiresConfirm);
          }, 'screen-btn hold-action-btn');
          bAll.commodity = item.commodity;
        }
      }
    }
  }

  // ---- 2. People aboard (survivors & hunt prisoners) ----
  if (manifest.survivors.length > 0) {
    h('div', 'screen-sub hold-section-sub', panel, 'PEOPLE ABOARD');
    for (let i = 0; i < manifest.survivors.length; i++) {
      const lot = manifest.survivors[i];
      const card = h('div', 'hold-card hold-card-survivor', panel);
      setAttrSafe(card, 'data-hold-kind', 'survivor');
      setAttrSafe(card, 'data-faction', lot.faction);
      setAttrSafe(card, 'data-source', lot.source);

      const head = h('div', 'hold-card-head', card);
      h('div', 'hold-card-title', head, `${lot.factionName} ×${lot.units}`);
      h(
        'span',
        `hold-badge ${lot.source === 'playerKill' ? 'hold-badge-prisoner' : 'hold-badge-rescued'}`,
        head,
        lot.statusLabel
      );

      if (lot.names.length > 0) {
        h('div', 'hold-meta', card, `Recorded crew: ${lot.names.join(', ')}`);
      }
      if (lot.brigCapacity > 0 && lot.source === 'playerKill') {
        const housing = lot.inBrig > 0 && lot.inGeneral > 0
          ? `${lot.inBrig} in Reinforced Brig · ${lot.inGeneral} in general hold`
          : lot.inBrig > 0
            ? `${lot.inBrig} in Reinforced Brig`
            : 'General hold (Reinforced Brig full)';
        h('div', 'hold-meta', card, `Housing: ${housing}`);
      }
      h('div', 'hold-desc', card, lot.description);
      h('div', 'hold-guide', card, `Where to unload: ${lot.guidance}`);

      const actions = h('div', 'hold-actions', card);
      if (lot.units === 1) {
        btn(actions, docked ? 'Release at berth' : 'Release escape pod', () => {
          runAction({ kind: 'survivor', faction: lot.faction, source: lot.source, qty: 1, all: true }, true);
        }, 'screen-btn hold-action-btn');
      } else {
        btn(actions, docked ? 'Release 1 at berth' : 'Release 1 pod', () => {
          runAction({ kind: 'survivor', faction: lot.faction, source: lot.source, qty: 1, all: false }, true);
        }, 'screen-btn hold-action-btn');
        btn(actions, docked ? `Release all (${lot.units})` : `Release all pods (${lot.units})`, () => {
          runAction({ kind: 'survivor', faction: lot.faction, source: lot.source, qty: lot.units, all: true }, true);
        }, 'screen-btn hold-action-btn');
      }
    }
  }

  // ---- 3. Archive data lots (dataCube / dataCrystal) ----
  if (manifest.dataLots.length > 0) {
    h('div', 'screen-sub hold-section-sub', panel, 'ARCHIVE DATA LOTS');
    for (let i = 0; i < manifest.dataLots.length; i++) {
      const lot = manifest.dataLots[i];
      const card = h('div', 'hold-card hold-card-data', panel);
      setAttrSafe(card, 'data-hold-kind', 'data');
      setAttrSafe(card, 'data-commodity', lot.commodity);
      setAttrSafe(card, 'data-source', lot.source);

      const head = h('div', 'hold-card-head', card);
      h('div', 'hold-card-title', head, `${lot.name} ×${lot.units} · ${lot.originName}`);
      h(
        'span',
        `hold-badge ${lot.legal ? 'hold-badge-legal' : 'hold-badge-restricted'}`,
        head,
        lot.statusLabel
      );

      h('div', 'hold-desc', card, lot.description);
      h('div', 'hold-guide', card, `Where to file: ${lot.guidance}`);

      const actions = h('div', 'hold-actions', card);
      const verb = docked ? 'Discard' : 'Jettison';
      btn(actions, lot.units === 1 ? `${verb} 1` : `${verb} 1`, () => {
        runAction({
          kind: 'data',
          commodity: lot.commodity,
          source: lot.source,
          originFaction: lot.originFaction,
          qty: 1,
          all: lot.units === 1,
        }, true);
      }, 'screen-btn hold-action-btn');
      if (lot.units > 1) {
        btn(actions, `${verb} all (${lot.units})`, () => {
          runAction({
            kind: 'data',
            commodity: lot.commodity,
            source: lot.source,
            originFaction: lot.originFaction,
            qty: lot.units,
            all: true,
          }, true);
        }, 'screen-btn hold-action-btn');
      }
    }
  }

  return manifest;
}

/**
 * In-flight Hold / Manifest overlay subsystem (`KeyI`, rebindable via Settings).
 * Wires into `overlay-policy.js` (`hold`) and `ctx.flags.holdOpen`.
 */
export function initHoldManifest(ctx) {
  let open = false;
  let pending = null;
  let notice = '';
  let lastSig = '';
  let renderedPanel = null;

  const root = document.createElement('div');
  root.className = 'screen-overlay hold-manifest-overlay is-hidden';
  root.id = 'rw-hold-manifest';
  root.style.display = 'none';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Ship Hold & Manifest');
  root.setAttribute('aria-hidden', 'true');
  document.body.appendChild(root);

  const hDom = (tag, cls, parent, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = String(text);
    if (parent) parent.appendChild(el);
    return el;
  };

  const btnDom = (parent, label, onClick, cls = 'screen-btn') => {
    const b = hDom('button', cls, parent, label);
    b.type = 'button';
    b.addEventListener('click', (ev) => {
      try { ev.stopPropagation?.(); } catch { /* ignore */ }
      onClick();
    });
    return b;
  };

  root.addEventListener('click', (ev) => {
    if (ev.target === root && open) setOpen(false);
  });

  function render() {
    if (!open) return;
    const prevScroll = renderedPanel ? renderedPanel.scrollTop : 0;
    root.textContent = '';
    const panel = hDom('div', 'screen-panel hold-manifest-panel', root);
    renderedPanel = panel;

    const head = hDom('div', 'hold-head', panel);
    const titleWrap = hDom('div', 'hold-head-left', head);
    hDom('div', 'hold-title', titleWrap, 'SHIP HOLD & MANIFEST');
    const shipLabel = ctx.world?.shipName ? `“${ctx.world.shipName}” · IN FLIGHT` : 'IN FLIGHT';
    hDom('div', 'hold-subtitle', titleWrap, shipLabel);
    const closeBtn = btnDom(head, `Close (${holdKeyShortLabel(ctx)} / Esc)`, () => setOpen(false), 'screen-btn hold-close-btn');
    setAttrSafe(closeBtn, 'data-hold-close', '1');

    renderHoldManifestBody(hDom, btnDom, panel, ctx, {
      docked: false,
      getPending: () => pending,
      setPending: (next) => { pending = next; },
      setNotice: (text) => { notice = typeof text === 'string' ? text : ''; },
      onRedraw: () => render(),
    });

    if (notice) {
      const note = hDom('div', 'station-notice hold-notice', panel, notice);
      setAttrSafe(note, 'aria-live', 'polite');
    }

    hDom(
      'div',
      'screen-legend',
      panel,
      `${holdKeyShortLabel(ctx)} / Esc close · Jettisoned pods drift clear for 12s before auto-scoop resumes`
    );

    lastSig = manifestSignature(ctx);
    panel.scrollTop = prevScroll;
  }

  function setOpen(next) {
    const want = next === true;
    if (want) {
      if (ctx.flags?.docked === true || ctx.flags?.paused === true || ctx.player?.destroyed === true) return false;
      try {
        if (canOpenPlayCard(ctx, 'hold') === false) return false;
      } catch {
        return false;
      }
    }
    open = want;
    if (ctx.flags) ctx.flags.holdOpen = want;
    pending = null;
    if (!want) notice = '';
    root.classList.toggle('is-hidden', !want);
    root.style.display = want ? 'flex' : 'none';
    root.setAttribute('aria-hidden', String(!want));
    if (want) {
      render();
    } else {
      root.textContent = '';
      renderedPanel = null;
      try {
        const ae = typeof document !== 'undefined' ? document.activeElement : null;
        if (ae && typeof root.contains === 'function' && root.contains(ae) && typeof ae.blur === 'function') {
          ae.blur();
        }
      } catch { /* ignore */ }
    }
    return open === want;
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const code = decodeKeyCode(e);
    if (code === liveHoldCode(ctx)) {
      if (settingsMutexOwns(ctx)) return;
      if (open) {
        let typing = false;
        try { typing = isTypingFocus() === true; } catch { typing = false; }
        if (!typing) setOpen(false);
        return;
      }
      if (!ctx.flags?.docked && !ctx.flags?.paused && !ctx.player?.destroyed) {
        let blocked = false;
        try { blocked = playSurfaceBlocked(ctx) === true; } catch { blocked = false; }
        if (!blocked) setOpen(true);
      }
      return;
    }
    if (code === 'Escape' && open) {
      if (settingsMutexOwns(ctx)) return;
      if (pending) {
        pending = null;
        notice = '';
        render();
        return;
      }
      setOpen(false);
    }
  });

  ctx.holdManifest = {
    isOpen: () => open === true,
    setOpen,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open),
    refresh: () => { if (open) render(); },
  };

  return {
    update() {
      if (open && (ctx.flags?.docked === true || ctx.player?.destroyed === true)) {
        setOpen(false);
        return;
      }
      if (open) {
        const sig = manifestSignature(ctx);
        if (sig !== lastSig) render();
      }
    },
  };
}
