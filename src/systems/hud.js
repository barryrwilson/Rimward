import * as THREE from 'three';
import '../ui/hud.css';
import { WEAPONS, HEAT, POWER, U, FACTIONS, COMMODITIES, SYSTEMS, resolveBand, ORE_TYPES, ORE_KEYS, MINING_LASERS, miningLaserFor, SHIP_CLASSES, SUBSYSTEM_KEYS, subsystemStatus } from '../game/state.js';
import { PHY } from '../game/physics.js';
import { hailOffer } from '../game/hail-offer.js';
import { escapeStatus } from '../game/npc-escape.js';
import { consignedHoldUnits } from '../game/consignment.js'; // issue #177: fronted units are named in the CARGO meter
import { formatPodCollectedToast } from '../game/cargo-manifest.js'; // issue #449: informative pod scoop toasts
import { selectedWeaponKey, isLauncherId, LAUNCHER_IDS } from '../game/weapon-fit.js';
import { canFirePsionic, psionicCatalogOk } from '../game/psionic.js';
import { isBeautiful } from './organic.js';
import {
  initNavGuidance, readNavGuidance, formatNavDist,
} from './nav-guidance.js';
import { disengage, guardAutopilotSpace, apDestName, apNextName, AP_LINES, DOCK_APPROACH_LINES, waypointAutopilotActive } from '../game/autopilot.js';
import { getActiveWaypoint, clearWaypoint } from '../game/waypoint.js';
import { minableAsteroidGroups } from '../game/asteroid-fields.js';
import {
  tryEngageAutomine, disengageAutomine, amRefuseToken, amLine, guardAutomineSpace,
  setAutomineOre, automineOreStatus, AM_LINES,
} from '../game/automine.js';
import { npcFireToast, INCOMING_FIRE_TOAST } from '../game/npc-fire-toast.js';
import { contactsGate, contactsScanner } from '../game/contacts-gate.js';
import { healSubsysPart } from '../game/subsys-aim.js';
import { losCloseRate, worldInterceptTime } from '../game/los-close.js';
import {
  acceptedMiningOreKeys, authoredOreName, fieldHasMatchingOre, rockMatchesOreKeys,
} from '../game/mining-ore-keys.js';
import { codeOf, shortLabel, helpLines } from './bindings.js';
import { agentOwnsShip, neutralizeReticle } from './controls.js';
import { hasSurveyMarker } from '../game/survey-nav.js';
import { isActiveContractTargetRecord, isContractTargetRecord } from '../game/prize.js'; // issue #271/#505: bound quarries read CONTRACT on the bracket
import { recoveryPod } from '../game/recovery.js';
import { collectWarQuarryMarkers } from '../game/war-target.js'; // issue #505: directional war quarry flight markers
import { plotRoute, isNavStandingBlocked } from '../game/nav.js';
import { resolveActiveContracts } from '../game/job-tracker.js';
import { getModule } from '../game/modules.js';
import {
  resolveMountedFit,
  mountedRowForFit,
  primaryGroupModule,
  effectiveTargetRange,
  activeGroupHasMining,
  hasAutomineInstalled,
} from '../game/ship-fit.js';

/**
 * RIMWARD HUD (doc §13) — cold frontier instrumentation (§18.4).
 *
 * Combat-critical set (§13.2 / HUD-01): reticle + lead indicator, target
 * bracket with resolve band, mirrored Screen/Shell/hull/speed rails left and
 * right of center, current weapon on the self rail, target distance and
 * signed LOS close rate on the target rail, plus one focused context prompt.
 * Bottom aux (strain/engine/throttle/burner/drift) stays but dims in combat.
 * Non-critical panels (resources, controls, bio, pos) fade while ctx.flags.combat is set.
 * Same overlay in chase, third, and first-person. First-person only
 * recenters the reticle; it does not swap instruments.
 *
 * Performance contract: every DOM node is created once here. update() writes
 * transforms (reticle/bracket/lead/edge-arrow/home-mark) per frame; ALL text
 * and bar writes are throttled to ~5 Hz and only when the value actually
 * changed. No per-frame object allocations — scratch Vector3s live at init
 * scope.
 *
 * HUD-06: current-system station pip + off-screen home chevron + POS HOME.
 * Not a lock, not NAV-02, not a reticle child. Distance text is mandatory.
 *
 * Wave 15 / issue #69: charted landmarks and accepted survey objectives surface as POI markers while flying their
 * system — the keeper's chart mark (wave 14 mystery.charted) becomes a
 * heading. One pooled diamond + label per charted-but-unvisited landmark of
 * the current system, projected and edge-clamped like the target bracket;
 * hidden while docked, dimmed in combat (§13.2). mystery.charted/visited are
 * read fresh each frame (save.js swaps the record on restore). §25: labels
 * name the authored landmark + distance only, never a clue.
 *
 * Color is never the only signal (§18.4/§20): every state pairs palette with
 * text, shape (petals, corners, icons), or glyph prefixes.
 *
 * Wave 51 (ore ladder): the asteroid bracket meta names the ore, its
 * hardness (H1..H4), and the units left — and when the rock is harder than
 * the installed mining head it instead names the cheapest head that CAN cut
 * it ('NEEDS …') and tints the meta amber (.ore-blocked; text still carries
 * the state, color is redundant). Weapon group 3 labels itself with the
 * installed head's name (Mk I..IV), resolved fresh each frame. The
 * combat.js 'mineBlocked' event (throttled 1/s per rock) routes through the
 * existing toast channel as a warn line — no new overlay.
 *
 * Wave F (contacts): a thin bottom bearing arc, gated on ctx.world.scanner.
 * Tier 0 has no arc. Mk I shows ships inside U.ENCOUNTER_BUBBLE. Mk II
 * doubles the bubble and adds a closure glyph on the lock pip. Shape is
 * the friend/foe cue (tick / chevron / hollow diamond). Not a reticle ring.
 * Hide while docked or jumping. Do not clear scanner.
 */

const TEXT_UPDATE_INTERVAL = 0.2; // s between throttled text refreshes
const TOAST_LIFETIME = 4; // s a toast stays fully visible
const TOAST_SLOTS = 5;
const TOAST_DEDUP_WINDOW = 8; // identical-key linger; covers BLOCK_RETRY 5 after lifetime 4
const INCOMING_DART_TOAST = 'Incoming dart.';
const DART_TOAST_GAP = 2.5;
const HULL_PETALS = 10;
const EDGE_MARGIN = 84; // px inset for the off-screen target arrow
const HOME_EDGE_INSET = 108; // px; TGT/NAV-02 keep 84
const DOCK_SLOW_SPEED = 20;
const DOCK_SLOW_RANGE_MULT = 3; // local; do not write state.js
const DOCK_SLOW_VERB = 'Dock · SLOW — approach under 20 u/s';
const LEAD_MIN_SPEED = 6; // u/s — still used to skip a useless tiny offset draw
const EMPTY_LIST = []; // shared ?? fallback — never mutated, avoids per-frame []
const CONTACT_SLOTS = 24;
const CONTACT_MK1_CAP = 16;
const CONTACT_CANDIDATES = 48;
const CONTACT_PULSE = 0.45;
const CONTACT_CLOSE_FLOOR = 4; // u/s along LOS
const CONTACT_ARC = { cx: 200, cy: -42, r: 102, half: 1.08, elev: 7 };
const _arcPt = { x: 0, y: 0 };

/** @returns {'mech' | 'bio'} */
export function hudFamily(ctx) {
  const debug = sessionHudFamilyOverride();
  if (debug === 'mech' || debug === 'bio') return debug;
  const p = ctx.player;
  if (!p) return 'bio';
  if (p.hullKind === 'built') return 'mech';
  if (p.hullKind === 'living') return 'bio';
  if (isBeautiful(p.faction)) return 'bio';
  return 'bio';
}

function sessionHudFamilyOverride() {
  try {
    const v = sessionStorage.getItem('rw-hud-family');
    if (v === 'mech' || v === 'bio') return v;
  } catch (_) { /* private / blocked storage */ }
  return null;
}

/** Allowlisted mounted class token for bio and mech chrome. Empty omit. Never throw. */
function classKeyToken(ctx, family) {
  if (family !== 'bio' && family !== 'mech') return '';
  const raw = ctx.player && ctx.player.classKey;
  if (typeof raw === 'string' && Object.prototype.hasOwnProperty.call(SHIP_CLASSES, raw)) {
    return raw;
  }
  return '';
}

function applyClassKeyAttr(root, last, key) {
  if (key === last.classKey) return;
  last.classKey = key;
  if (key) root.dataset.classKey = key;
  else delete root.dataset.classKey;
}

/** Allowlisted visible lock class for the target rail. Empty omit. Never throw. */
function lockClassToken(target) {
  if (!target || !target.state) return '';
  const rec = target.record;
  const coverOn = !!(rec && rec.qship === true && rec.revealed !== true);
  const raw = coverOn
    ? (rec.coverClass ?? 'freighter')
    : (rec && rec.classKey) || (target.state && target.state.classKey);
  if (typeof raw === 'string' && Object.prototype.hasOwnProperty.call(SHIP_CLASSES, raw)) {
    return raw;
  }
  return '';
}

function applyTgtClassKeyAttr(rail, last, key) {
  if (key === last.tgtClassKey) return;
  last.tgtClassKey = key;
  if (key) rail.dataset.classKey = key;
  else delete rail.dataset.classKey;
}

const RAIL_GAP = 78;
const HAIR_INSET = 52;
const HAIR_CAREER = 18;
const HAIR_COMBAT = 10;
const _agezExp = { l: 0, t: 0, r: 0, b: 0 };
const _segT = { t0: 0, t1: 1 };

function bioPeriodSec(mood, reduced) {
  if (reduced) return 0;
  if (mood === 'serene') return 4;
  if (mood === 'pained') return 2.2;
  if (mood === 'keen' || mood === 'anxious' || mood === 'feral') return 1.2;
  return 4;
}

/**
 * Overlay-px hair box for one rail. `out` reuses a caller box (no alloc).
 * Anchors: top 57% vh, left 50% vw, ±78 px gap, 52 px outer inset, 10/18 grow.
 */
export function hairBoxForRail(side, vw, vh, width, height, combat, out) {
  const b = out || { l: 0, t: 0, r: 0, b: 0 };
  const grow = combat ? HAIR_COMBAT : HAIR_CAREER;
  const mid = 0.5 * vw;
  const top = 0.57 * vh;
  b.t = top - grow;
  b.b = top + height + grow;
  if (side === 'self') {
    b.l = mid - RAIL_GAP - width + HAIR_INSET;
    b.r = mid - RAIL_GAP;
  } else {
    b.l = mid + RAIL_GAP;
    b.r = mid + RAIL_GAP + width - HAIR_INSET;
  }
  return b;
}

function distPointBox(x, y, b) {
  const dx = x < b.l ? b.l - x : (x > b.r ? x - b.r : 0);
  const dy = y < b.t ? b.t - y : (y > b.b ? y - b.b : 0);
  return Math.sqrt(dx * dx + dy * dy);
}

function setAabb(out, l, t, r, b) {
  out.l = l;
  out.t = t;
  out.r = r;
  out.b = b;
  return out;
}

function boxesOverlap(a, b) {
  if (!a || !b) return false;
  if (!Number.isFinite(a.l) || !Number.isFinite(a.t) || !Number.isFinite(a.r) || !Number.isFinite(a.b)) return false;
  if (!Number.isFinite(b.l) || !Number.isFinite(b.t) || !Number.isFinite(b.r) || !Number.isFinite(b.b)) return false;
  return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
}

/** True when a lower-priority word/label box hits hub, bracket, or lead path. */
function hitsSightProtect(box, hub, brackOn, brack, pathOn, hx, hy, lx, ly) {
  if (boxesOverlap(box, hub)) return true;
  if (brackOn && boxesOverlap(box, brack)) return true;
  if (pathOn && Number.isFinite(hx) && Number.isFinite(hy) && Number.isFinite(lx) && Number.isFinite(ly)) {
    if (segmentHitsBox(hx, hy, lx, ly, box)) return true;
  }
  return false;
}

function clipSeg(p, q) {
  if (p === 0) return q >= 0;
  const r = q / p;
  if (p < 0) {
    if (r > _segT.t1) return false;
    if (r > _segT.t0) _segT.t0 = r;
  } else {
    if (r < _segT.t0) return false;
    if (r < _segT.t1) _segT.t1 = r;
  }
  return true;
}

function segmentHitsBox(ax, ay, bx, by, b) {
  _segT.t0 = 0;
  _segT.t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  return clipSeg(-dx, ax - b.l) && clipSeg(dx, b.r - ax)
    && clipSeg(-dy, ay - b.t) && clipSeg(dy, b.b - ay);
}

/** True → hide that rail's hair (AGEZ hit, or H missing). */
export function agezHairOff(hx, hy, leadOn, lx, ly, box) {
  if (!Number.isFinite(hx) || !Number.isFinite(hy)) return true;
  if (distPointBox(hx, hy, box) < 56) return true;
  if (leadOn) {
    if (distPointBox(lx, ly, box) < 20) return true;
    _agezExp.l = box.l - 24;
    _agezExp.t = box.t - 24;
    _agezExp.r = box.r + 24;
    _agezExp.b = box.b + 24;
    if (segmentHitsBox(hx, hy, lx, ly, _agezExp)) return true;
  }
  return false;
}

/** Aft-centered yaw → arc u in [-1, 1]. Forward sits at the ends. */
function contactYawToU(yaw) {
  if (yaw >= 0) return 1 - yaw / Math.PI;
  return -1 - yaw / Math.PI;
}

function contactArcPoint(u, elev, out) {
  const th = Math.PI * 0.5 - u * CONTACT_ARC.half;
  const rr = CONTACT_ARC.r + elev * CONTACT_ARC.elev;
  out.x = CONTACT_ARC.cx + rr * Math.cos(th);
  out.y = CONTACT_ARC.cy + rr * Math.sin(th);
}

function contactsArcPath() {
  let d = '';
  for (let i = 0; i <= 20; i++) {
    contactArcPoint((i / 20) * 2 - 1, 0, _arcPt);
    d += (i === 0 ? 'M' : 'L') + _arcPt.x.toFixed(1) + ' ' + _arcPt.y.toFixed(1);
  }
  return d;
}

/** Empty groups never fall through to cannon; same selection as combat. */
export const hudWeaponKey = selectedWeaponKey;

/** Short, clean weapon token for multi-weapon WPN labels (textContent only). */
function shortWeaponLabel(mod) {
  if (!mod || typeof mod.name !== 'string') return '—';
  return mod.name;
}

/** WPN rail copy. Names and ammo stay textContent; HUD never writes world keys. */
export function weaponHudLabel(ctx) {
  const g = ctx.input.weaponGroup | 0;
  const row = mountedRowForFit(ctx);
  if (row && row.fit && typeof row.fit === 'object') {
    const resolved = resolveMountedFit(ctx);
    const slots = (g >= 1 && g <= 5) ? resolved?.fireGroups?.[g] : null;
    if (!Array.isArray(slots) || slots.length === 0) {
      if (g === 5 && psionicCatalogOk() && canFirePsionic(ctx)) {
        return '5 · ' + (WEAPONS.psionic.name || '—');
      }
      return (g >= 1 && g <= 5 ? g : 1) + ' · —';
    }
    const names = [];
    const ammos = [];
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const mod = getModule(s.modId);
      if (!mod) continue;
      names.push(shortWeaponLabel(mod));
      if (mod.ammoMax > 0) {
        const entry = row.fit[s.slotId];
        const a = Number.isInteger(entry?.ammo) && entry.ammo >= 0 ? entry.ammo : 0;
        ammos.push(String(a));
      }
    }
    if (names.length === 0) return g + ' · —';
    return g + ' · ' + names.join(' + ') + (ammos.length > 0 ? ' · ' + ammos.join('/') : '');
  }
  const wKey = hudWeaponKey(ctx);
  if (g === 4) {
    if (!wKey) return '4 · —';
    const sku = LAUNCHER_IDS[ctx.world.launcher];
    const wName = (sku && sku.name) || WEAPONS[wKey]?.name || '—';
    const ammo = ctx.world.missileAmmo;
    const n = Number.isInteger(ammo) && ammo >= 0 ? ammo : 0;
    return '4 · ' + wName + ' · ' + n;
  }
  if (g === 5) {
    if (!wKey || !canFirePsionic(ctx)) return '5 · —';
    return '5 · ' + (WEAPONS.psionic.name || '—');
  }
  const wName = wKey === 'mining'
    ? miningLaserFor(ctx.world.miningLaser).name
    : (WEAPONS[wKey] ? WEAPONS[wKey].name : '—');
  return g + ' · ' + wName;
}

// The status word on the existing resolve line. Issue #67: the capitulate band
// reads WILLING TO YIELD, so the morale reading can never be mistaken for the
// completed surrender the same line prints as YIELDED. The dataset `data-band`
// vocabulary (defiant/shaken/bargaining/capitulate) is unchanged and stays the
// styling contract; only this displayed word differs.
const BAND_LABEL = {
  defiant: 'DEFIANT',
  shaken: 'SHAKEN',
  bargaining: 'BARGAINING',
  capitulate: 'WILLING TO YIELD',
};

function el(tag, className, parent, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const k in attrs) node.setAttribute(k, String(attrs[k]));
  }
  if (parent) parent.appendChild(node);
  return node;
}

function svgArcD(cx, cy, r, startDeg, endDeg) {
  const s = (startDeg * Math.PI) / 180;
  const e = (endDeg * Math.PI) / 180;
  const x1 = cx + Math.cos(s) * r;
  const y1 = cy + Math.sin(s) * r;
  const x2 = cx + Math.cos(e) * r;
  const y2 = cy + Math.sin(e) * r;
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg > startDeg ? 1 : 0;
  return 'M ' + x1.toFixed(1) + ' ' + y1.toFixed(1)
    + ' A ' + r + ' ' + r + ' 0 ' + large + ' ' + sweep + ' '
    + x2.toFixed(1) + ' ' + y2.toFixed(1);
}

/**
 * Synaptic Tendril (bio) rail SVG: branching neural filaments, curved vascular
 * Screen/Shell conduits, 10 dorsal hull scales, and organic facing silhouette.
 * Created once in initHud; updated on-change at 5 Hz (zero per-frame allocs).
 */
function buildBioRailSvg(side, parent) {
  const isSelf = side === 'self';
  const svg = svgEl('svg', {
    class: 'rw-bio-rail-svg ' + (isSelf ? 'is-self' : 'is-target'),
    viewBox: '0 0 260 220',
    'aria-hidden': 'true',
  }, parent);

  // Arc center lies outside the SVG edge so arcs curve naturally around the ship
  const cx = isSelf ? 378 : -118;
  const cy = 110;
  const a0 = isSelf ? 150 : -30;
  const a1 = isSelf ? 210 : 30;
  const scrR = 148;
  const shlR = 162;
  const sclR = 178;

  // Branching neural axon filaments & synapse bulbs cradling the cluster
  const axonD = isSelf
    ? 'M 232 18 C 176 42, 148 76, 148 112 C 148 154, 178 188, 228 204'
    : 'M 28 18 C 84 42, 112 76, 112 112 C 112 154, 82 188, 32 204';
  const brTop = isSelf
    ? 'M 184 42 C 134 28, 78 26, 26 38'
    : 'M 76 42 C 126 28, 182 26, 234 38';
  const brMid = isSelf
    ? 'M 150 128 C 102 144, 52 150, 8 142'
    : 'M 110 128 C 158 144, 208 150, 252 142';
  const brBot = isSelf
    ? 'M 190 186 C 140 202, 84 206, 40 196'
    : 'M 70 186 C 120 202, 176 206, 220 196';
  svgEl('path', { class: 'rw-bio-axon', d: axonD }, svg);
  svgEl('path', { class: 'rw-bio-axon is-sub', d: brTop }, svg);
  svgEl('path', { class: 'rw-bio-axon is-sub', d: brMid }, svg);
  svgEl('path', { class: 'rw-bio-axon is-sub', d: brBot }, svg);
  svgEl('circle', { class: 'rw-bio-node', cx: isSelf ? 232 : 28, cy: 18, r: 2.8 }, svg);
  svgEl('circle', { class: 'rw-bio-node is-sub', cx: isSelf ? 26 : 234, cy: 38, r: 2.2 }, svg);
  svgEl('circle', { class: 'rw-bio-node', cx: isSelf ? 228 : 32, cy: 204, r: 2.4 }, svg);

  // Curved SCREEN vascular conduit (bottom-up for self, top-down for target)
  const scrD = isSelf ? svgArcD(cx, cy, scrR, a1, a0) : svgArcD(cx, cy, scrR, a0, a1);
  svgEl('path', { class: 'rw-bio-arc-track is-scr', d: scrD }, svg);
  const scrFill = svgEl('path', {
    class: 'rw-bio-arc-fill is-scr',
    d: scrD,
    pathLength: '100',
    'stroke-dasharray': '100',
    'stroke-dashoffset': '0',
  }, svg);
  const scrFlow = svgEl('path', {
    class: 'rw-bio-arc-flow',
    d: scrD,
    pathLength: '100',
    'stroke-dasharray': '6 10',
  }, svg);

  // Curved SHELL thick vascular vessel
  const shlD = isSelf ? svgArcD(cx, cy, shlR, a1, a0) : svgArcD(cx, cy, shlR, a0, a1);
  svgEl('path', { class: 'rw-bio-arc-track is-shl', d: shlD }, svg);
  const shlFill = svgEl('path', {
    class: 'rw-bio-arc-fill is-shl',
    d: shlD,
    pathLength: '100',
    'stroke-dasharray': '100',
    'stroke-dashoffset': '0',
  }, svg);

  // 10 dorsal bioluminescent spine-scales along the arc
  const scales = [];
  for (let i = 0; i < HULL_PETALS; i++) {
    const t = i / (HULL_PETALS - 1);
    const deg = isSelf ? a1 - (a1 - a0) * t : a0 + (a1 - a0) * t;
    const rad = (deg * Math.PI) / 180;
    const px = cx + Math.cos(rad) * sclR;
    const py = cy + Math.sin(rad) * sclR;
    const rot = isSelf ? deg - 90 : deg + 90;
    scales.push(svgEl('ellipse', {
      class: 'rw-bio-scale is-on',
      cx: px.toFixed(1),
      cy: py.toFixed(1),
      rx: '6.4',
      ry: '2.8',
      transform: 'rotate(' + rot.toFixed(1) + ' ' + px.toFixed(1) + ' ' + py.toFixed(1) + ')',
    }, svg));
  }

  // Organic living manta (self) or vessel (target) silhouette + FORE/AFT glow arcs
  const silG = svgEl('g', {
    class: 'rw-bio-sil',
    transform: isSelf ? 'translate(54, 42)' : 'translate(174, 42)',
  }, svg);
  svgEl('path', {
    class: 'rw-bio-sil-body',
    d: isSelf
      ? 'M 18 0 C 24 4, 33 10, 36 16 C 28 17, 23 21, 18 29 C 13 21, 8 17, 0 16 C 3 10, 12 4, 18 0 Z'
      : 'M 14 2 L 24 11 L 21 26 L 7 26 L 4 11 Z',
  }, silG);
  const foreArc = svgEl('path', {
    class: 'rw-bio-sil-arc is-fore',
    d: isSelf ? 'M 6 7 C 12 1, 24 1, 30 7' : 'M 6 6 Q 14 -1 22 6',
  }, silG);
  const aftArc = svgEl('path', {
    class: 'rw-bio-sil-arc is-aft',
    d: isSelf ? 'M 11 23 C 15 27, 21 27, 25 23' : 'M 7 29 Q 14 33 21 29',
  }, silG);

  return {
    svg,
    setScreen(pct) {
      const p = Math.max(0, Math.min(100, pct));
      scrFill.setAttribute('stroke-dashoffset', String(100 - p));
      scrFlow.style.opacity = p > 4 ? '' : '0';
    },
    setShell(pct) {
      const p = Math.max(0, Math.min(100, pct));
      shlFill.setAttribute('stroke-dashoffset', String(100 - p));
    },
    setHull(on, band) {
      for (let i = 0; i < scales.length; i++) {
        scales[i].classList.toggle('is-on', i < on);
        scales[i].classList.toggle('h-warn', band === 'warn');
        scales[i].classList.toggle('h-crit', band === 'crit');
      }
    },
    setFacing(mode) {
      const litFore = mode === 'fore' || mode === 'flash-fore';
      const litAft = mode === 'aft' || mode === 'flash-aft';
      foreArc.classList.toggle('is-lit', litFore);
      aftArc.classList.toggle('is-lit', litAft);
      foreArc.classList.toggle('is-flash', mode === 'flash-fore');
      aftArc.classList.toggle('is-flash', mode === 'flash-aft');
    },
  };
}

/**
 * FreeSpace Vector Glass (mech) wireframe ship silhouette with curved FORE/AFT
 * shield-glow arcs. Created once in initHud; toggled cleanly via family CSS.
 */
function buildMechRailSil(side, parent) {
  const isSelf = side === 'self';
  const svg = svgEl('svg', {
    class: 'rw-mech-sil-svg ' + (isSelf ? 'is-self' : 'is-target'),
    viewBox: '0 0 38 40',
    'aria-hidden': 'true',
  }, parent);
  svgEl('polygon', {
    class: 'rw-mech-sil-wire',
    points: isSelf
      ? '19,3 31,13 35,27 25,31 13,31 3,27 7,13'
      : '19,3 30,13 28,31 10,31 8,13',
  }, svg);
  const foreArc = svgEl('path', {
    class: 'rw-mech-sil-arc is-fore',
    d: isSelf ? 'M 5 9 Q 19 -2 33 9' : 'M 6 9 Q 19 -1 32 9',
  }, svg);
  const aftArc = svgEl('path', {
    class: 'rw-mech-sil-arc is-aft',
    d: 'M 8 35 Q 19 40 30 35',
  }, svg);
  return {
    svg,
    setFacing(mode) {
      const litFore = mode === 'fore' || mode === 'flash-fore';
      const litAft = mode === 'aft' || mode === 'flash-aft';
      foreArc.classList.toggle('is-lit', litFore);
      aftArc.classList.toggle('is-lit', litAft);
      foreArc.classList.toggle('is-flash', mode === 'flash-fore');
      aftArc.classList.toggle('is-flash', mode === 'flash-aft');
    },
  };
}

/** FreeSpace Vector Glass (mech) gun-sight reticle overlay (cardinal ticks + inner quadrant arcs). */
function buildMechReticleSvg(parent) {
  const svg = svgEl('svg', {
    class: 'rw-mech-reticle-svg',
    viewBox: '-56 -56 112 112',
    'aria-hidden': 'true',
  }, parent);
  svgEl('path', { class: 'rw-mech-ret-arc', d: 'M 29.7 -18.5 A 35 35 0 0 1 29.7 18.5' }, svg);
  svgEl('path', { class: 'rw-mech-ret-arc', d: 'M -29.7 18.5 A 35 35 0 0 1 -29.7 -18.5' }, svg);
  svgEl('line', { class: 'rw-mech-ret-tick', x1: 0, y1: -50, x2: 0, y2: -37 }, svg);
  svgEl('line', { class: 'rw-mech-ret-tick', x1: 0, y1: 37, x2: 0, y2: 50 }, svg);
  svgEl('line', { class: 'rw-mech-ret-tick', x1: -50, y1: 0, x2: -37, y2: 0 }, svg);
  svgEl('line', { class: 'rw-mech-ret-tick', x1: 37, y1: 0, x2: 50, y2: 0 }, svg);
  svgEl('line', { class: 'rw-mech-ret-bore', x1: -5, y1: 0, x2: 5, y2: 0 }, svg);
  svgEl('line', { class: 'rw-mech-ret-bore', x1: 0, y1: -5, x2: 0, y2: 5 }, svg);
  return svg;
}

/** Pre-created decorative Synaptic Tendril SVG framing for corner clusters. */
function buildBioClusterSvg(kind, parent) {
  const svg = svgEl('svg', {
    class: 'rw-bio-cluster-svg is-' + kind,
    viewBox: kind === 'left' ? '0 0 320 120' : kind === 'right' ? '0 0 300 200' : '0 0 180 90',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  }, parent);
  if (kind === 'left') {
    svgEl('path', { class: 'rw-bio-axon', d: 'M 6 18 C 52 2, 162 2, 272 16 C 296 20, 310 30, 314 48' }, svg);
    svgEl('path', { class: 'rw-bio-axon is-sub', d: 'M 8 112 C 88 118, 212 116, 304 102' }, svg);
    svgEl('circle', { class: 'rw-bio-node', cx: 6, cy: 18, r: 2.5 }, svg);
    svgEl('circle', { class: 'rw-bio-node is-sub', cx: 314, cy: 48, r: 2.2 }, svg);
  } else if (kind === 'right') {
    svgEl('path', { class: 'rw-bio-axon is-mood', d: 'M 294 14 C 228 2, 134 6, 38 28 C 14 36, 6 48, 4 68' }, svg);
    svgEl('path', { class: 'rw-bio-axon is-sub', d: 'M 294 190 C 208 198, 102 194, 18 182' }, svg);
    svgEl('circle', { class: 'rw-bio-node', cx: 294, cy: 14, r: 2.5 }, svg);
  } else {
    svgEl('path', { class: 'rw-bio-axon', d: 'M 176 14 C 122 2, 56 4, 12 20' }, svg);
    svgEl('path', { class: 'rw-bio-axon is-sub', d: 'M 176 80 C 124 88, 66 84, 22 72' }, svg);
    svgEl('circle', { class: 'rw-bio-node', cx: 176, cy: 14, r: 2.2 }, svg);
  }
  return svg;
}

/** Live SVG Heartbeat EKG wave + beating mood orb for the Living Bio organ. */
function buildBioEkgSvg(parent) {
  const svg = svgEl('svg', {
    class: 'rw-bio-ekg-svg',
    viewBox: '0 0 144 30',
    'aria-hidden': 'true',
  }, parent);
  svgEl('circle', { class: 'rw-bio-ekg-orb', cx: 12, cy: 15, r: 5.5 }, svg);
  svgEl('path', {
    class: 'rw-bio-ekg-wave',
    d: 'M 22 15 L 46 15 L 54 6 L 62 24 L 70 3 L 78 21 L 86 15 L 138 15',
  }, svg);
  return svg;
}

/** Authored CLOS string. Recede always ASCII +; zero has no sign and no «/». */
function formatClosRate(along) {
  const n = Math.round(along);
  if (!Number.isFinite(n) || n === 0) return '0 u/s';
  if (n > 0) return '+' + n + ' u/s';
  return n + ' u/s';
}

/** Labeled horizontal bar; returns { row, fill, set(pct) } with change caching. */
function makeBar(parent, labelText, barClass) {
  const row = el('div', 'rw-meter ' + barClass, parent);
  const labelEl = el('div', 'rw-label', row, labelText);
  const track = el('div', 'rw-bar', row);
  const fill = el('div', 'rw-bar-fill', track);
  const pctEl = el('div', 'rw-pct', row, '0%');
  let lastPct = -1;
  const api = {
    row,
    labelEl,
    pctEl,
    onChange: null,
    set(pct) {
      const p = Math.max(0, Math.min(100, Math.round(pct)));
      if (p !== lastPct) {
        lastPct = p;
        fill.style.width = p + '%';
        pctEl.textContent = p + '%';
        if (api.onChange) api.onChange(p);
      }
    },
  };
  return api;
}

/** Hull petal row + LOW/CRIT flag (color is never the only cue). */
function makeHull(parent) {
  const hullRow = el('div', 'rw-meter rw-hull', parent);
  el('div', 'rw-label', hullRow, 'HULL');
  const petals = el('div', 'rw-petals', hullRow);
  const petalSpans = [];
  for (let i = 0; i < HULL_PETALS; i++) petalSpans.push(el('span', 'rw-petal on', petals));
  const pctEl = el('div', 'rw-pct', hullRow, '100%');
  const hullFlag = el('div', 'rw-hull-flag', hullRow, '');
  let lastOn = -1;
  let lastPct = -1;
  let lastBand = '';
  const api = {
    onChange: null,
    set(frac) {
      const hullFrac = Math.max(0, Math.min(1, frac));
      const on = Math.round(hullFrac * HULL_PETALS);
      const pct = Math.round(hullFrac * 100);
      const hullBand = hullFrac > 0.5 ? 'ok' : hullFrac > 0.25 ? 'warn' : 'crit';
      let changed = false;
      if (on !== lastOn) {
        lastOn = on;
        changed = true;
        for (let i = 0; i < HULL_PETALS; i++) petalSpans[i].classList.toggle('on', i < on);
      }
      if (pct !== lastPct) {
        lastPct = pct;
        pctEl.textContent = pct + '%';
      }
      if (hullBand !== lastBand) {
        lastBand = hullBand;
        changed = true;
        petals.className = 'rw-petals h-' + hullBand;
        hullFlag.textContent = hullBand === 'crit' ? 'CRIT' : hullBand === 'warn' ? 'LOW' : '';
        hullFlag.dataset.state = hullBand;
        hullFlag.style.display = hullBand === 'ok' ? 'none' : '';
      }
      if (changed && api.onChange) api.onChange(on, hullBand, hullFrac);
    },
  };
  return api;
}

/** SPD readout; write-on-change. Optional MATCH lamp (Wave D). */
function makeSpeed(parent) {
  const row = el('div', 'rw-meter rw-speed', parent);
  el('div', 'rw-label', row, 'SPD');
  const value = el('div', 'rw-value', row);
  const text = document.createTextNode('0');
  value.appendChild(text);
  el('span', 'rw-unit', value, 'u/s');
  const lamp = el('span', 'rw-match-lamp is-hidden', value, 'MATCH');
  let last = -1;
  let lastMatch = null;
  return {
    set(spd, matching) {
      const n = Math.round(spd);
      if (n !== last) {
        last = n;
        text.nodeValue = String(n);
      }
      const on = !!matching;
      if (on !== lastMatch) {
        lastMatch = on;
        lamp.classList.toggle('is-hidden', !on);
      }
    },
  };
}

function padApproachDist(shipPos, stPos) {
  if (!shipPos || !stPos) return NaN;
  const sx = shipPos.x, sy = shipPos.y, sz = shipPos.z;
  const px = stPos.x, py = stPos.y, pz = stPos.z;
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) return NaN;
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) return NaN;
  return Math.hypot(sx - px, sy - py, sz - pz);
}

function padSlowLampOn(ctx, dist, speed) {
  const flags = ctx.flags;
  if (!flags || flags.docked) return false;
  if (flags.berthHold) return false;
  if (ctx.ship && (ctx.ship.travelState === 'engaged' || ctx.ship.highwayActive === true)) return false;
  if (ctx.autopilot && ctx.autopilot.engaged === true && (ctx.autopilot.mode === 'waypoint' || ctx.autopilot.mode === 'route')) return false;
  const gate = ctx.gate;
  if (gate && gate.jumping) return false;
  const station = ctx.station;
  if (gate && gate.inZone && !(station && station.inZone)) return false;
  if (!Number.isFinite(dist) || !Number.isFinite(speed)) return false;
  if (speed <= DOCK_SLOW_SPEED) return false;
  const sp = station && station.position;
  const pp = ctx.ship && ctx.ship.object && ctx.ship.object.position;
  if (sp && pp) {
    const bayDist = Math.hypot(pp.x - (sp.x + PHY.STATION_BAY_OFFSET_X), pp.y - sp.y, pp.z - sp.z);
    return bayDist <= PHY.STATION_BAY_RADIUS * 1.85;
  }
  const band = U.DOCK_RANGE * DOCK_SLOW_RANGE_MULT;
  if (!Number.isFinite(band) || dist > band) return false;
  return true;
}

/** FORE / AFT glance. Words plus fill vs hollow — color is never the only cue. */
function makeFacing(parent) {
  const row = el('div', 'rw-facing', parent);
  const sil = el('div', 'rw-facing-sil', row);
  el('span', 'rw-facing-nose', sil);
  el('span', 'rw-facing-body', sil);
  const ends = el('div', 'rw-facing-ends', row);
  const fore = el('span', 'rw-facing-end rw-facing-fore', ends, 'FORE');
  const aft = el('span', 'rw-facing-end rw-facing-aft', ends, 'AFT');
  let last = '';
  const api = {
    row,
    onChange: null,
    set(mode) {
      if (mode === last) return;
      last = mode;
      const flashFore = mode === 'flash-fore';
      const flashAft = mode === 'flash-aft';
      const litFore = mode === 'fore' || flashFore;
      const litAft = mode === 'aft' || flashAft;
      const dim = mode === 'dim';
      fore.classList.toggle('is-lit', litFore && !dim);
      aft.classList.toggle('is-lit', litAft && !dim);
      fore.classList.toggle('is-dim', dim || !litFore);
      aft.classList.toggle('is-dim', dim || !litAft);
      fore.classList.toggle('is-flash', flashFore);
      aft.classList.toggle('is-flash', flashAft);
      if (api.onChange) api.onChange(dim ? 'dim' : mode);
    },
  };
  return api;
}

function contactKind(hostile, isLock) {
  if (isLock) return 'lock';
  if (hostile) return 'hostile';
  return 'civ';
}

function reservedToken(value) {
  return value === '__proto__' || value === 'constructor' || value === 'prototype';
}

function allowedLockKind(t) {
  const k = t && t.lockKind;
  if (k === 'station' || k === 'gate' || k === 'pod' || k === 'landmark') return k;
  return null;
}

function stripHudText(value) {
  if (typeof value !== 'string') return '';
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c < 32 || c === 127) continue;
    out += value.charAt(i);
  }
  return out;
}

function asteroidListHas(ctx, t) {
  const list = ctx.asteroids && ctx.asteroids.list;
  return !!(list && list.indexOf(t) >= 0);
}

/** Rock lock: asteroid list row. Untagged `{position}` is not a rock. */
function isRockLock(ctx, t) {
  if (!t || !t.position) return false;
  if (!asteroidListHas(ctx, t)) return false;
  if (t.lockKind === 'rock') return true;
  if (t.lockKind) return false;
  return !t.object && !t.state;
}

function isRockTarget(ctx, target) {
  return isRockLock(ctx, target);
}

function formatCountdown(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m + ':' + (rem < 10 ? '0' : '') + rem;
}

function generalFreeHold(ctx) {
  let prisonerUsed = 0;
  let otherUsed = 0;
  const cargo = Array.isArray(ctx?.cargo) ? ctx.cargo : EMPTY_LIST;
  for (let i = 0; i < cargo.length; i++) {
    const c = cargo[i];
    if (!c || !Number.isFinite(c.units)) continue;
    if (c.commodity === 'survivor' && c.source === 'playerKill') prisonerUsed += c.units;
    else otherUsed += c.units;
  }
  let brigCap = 0;
  try {
    const fit = resolveMountedFit(ctx);
    if (fit && Number.isFinite(fit.brigCapacity) && fit.brigCapacity > 0) {
      brigCap = Math.floor(fit.brigCapacity);
    }
  } catch {
    brigCap = 0;
  }
  const cap = Number.isFinite(ctx?.cargoCapacity) ? ctx.cargoCapacity : 0;
  const generalUsed = otherUsed + Math.max(0, prisonerUsed - brigCap);
  return Math.max(0, cap - generalUsed);
}

function activeRecoveryStatus(ctx) {
  const jobs = Array.isArray(ctx?.world?.jobs) ? ctx.world.jobs : null;
  if (!jobs || !jobs.length) return null;
  const curSys = ctx.world.currentSystem;
  let picked = null;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || j.kind !== 'recovery' || j.state !== 'accepted') continue;
    if (!j.collected && j.originSystem === curSys) { picked = j; break; }
    if (!picked) picked = j;
  }
  if (!picked) return null;
  if (picked.collected) {
    const originDef = Object.hasOwn(SYSTEMS, picked.originSystem) ? SYSTEMS[picked.originSystem] : null;
    const stName = originDef?.station?.name
      ? stripHudText(originDef.station.name)
      : (originDef?.name ? stripHudText(originDef.name) : 'issuing dock');
    const suffix = picked.originSystem && picked.originSystem !== curSys && originDef?.name
      ? ' (' + stripHudText(originDef.name) + ')'
      : '';
    return {
      text: 'RECOVERY · Pod aboard — return to ' + stName + suffix + ' for payment',
      warned: false,
    };
  }
  const now = Number.isFinite(ctx.world.time) ? ctx.world.time : 0;
  if (!Number.isFinite(picked.deadline) || now >= picked.deadline) return null;
  const timeStr = formatCountdown(picked.deadline - now);
  if (picked.originSystem !== curSys) {
    const originDef = Object.hasOwn(SYSTEMS, picked.originSystem) ? SYSTEMS[picked.originSystem] : null;
    const sysName = originDef?.name ? stripHudText(originDef.name) : (picked.originSystem || 'origin system');
    return {
      text: 'RECOVERY · Return to ' + sysName + ' (' + timeStr + ' left)',
      warned: false,
    };
  }
  const pod = recoveryPod(ctx, picked);
  const shipPos = ctx.ship?.object?.position;
  if (!pod || !pod.mesh?.position || !shipPos) return null;
  const dist = shipPos.distanceTo(pod.mesh.position);
  const distStr = dist >= 1000 ? (Math.round(dist / 100) / 10) + 'k' : Math.round(dist) + 'u';
  const freeHold = generalFreeHold(ctx);
  if (freeHold < 2) {
    return {
      text: 'RECOVERY · Recovery pod ' + distStr + ' (' + timeStr + ' left) · Free 2 hold units to scoop',
      warned: true,
    };
  }
  return {
    text: 'RECOVERY · Follow gold beacon to Recovery pod (' + distStr + ' · ' + timeStr + ' left) · Scoop within 10u',
    warned: false,
  };
}

function podLockName(pod) {
  if (pod && pod.recoveryJob) return 'RECOVERY POD';
  const contents = pod && pod.contents;
  if (!contents || !contents.length) return 'CARGO';
  let oreName = '';
  for (let i = 0; i < contents.length; i++) {
    const key = contents[i] && contents[i].commodity;
    if (key === 'survivor') return 'SURVIVOR';
    if (!oreName && typeof key === 'string' && Object.hasOwn(COMMODITIES, key)) {
      const n = COMMODITIES[key].name;
      if (typeof n === 'string' && n) oreName = n;
    }
  }
  return oreName ? stripHudText(oreName) : 'CARGO';
}

function landmarkLockName(ctx, id) {
  if (typeof id !== 'string' || !id || reservedToken(id)) return '';
  const sysId = ctx.world && ctx.world.currentSystem;
  if (typeof sysId !== 'string' || reservedToken(sysId)) return '';
  const def = (ctx.systems && Object.hasOwn(ctx.systems, sysId) && ctx.systems[sysId])
    || (Object.hasOwn(SYSTEMS, sysId) ? SYSTEMS[sysId] : null);
  const list = def && def.landmarks;
  if (!list) return '';
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === id) return stripHudText(list[i].name);
  }
  return '';
}

function gateLockName(target) {
  const to = target && target.to;
  if (typeof to !== 'string' || reservedToken(to) || !Object.hasOwn(SYSTEMS, to)) return '';
  const destName = stripHudText(SYSTEMS[to] && SYSTEMS[to].name);
  if (!destName) return '';
  return target.hub ? destName + ' HUB' : destName;
}

/**
 * Distance to nearest work-sector rock, else ore>0, else field.center.
 * When accepted mining ores still have a matching rock, only those rocks count.
 * @returns {{ n: number, oreName: string|null }}
 */
function beltMineDist(ctx, shipPos) {
  const list = ctx.asteroids && ctx.asteroids.list;
  let keys = null;
  let matchOn = false;
  try {
    keys = acceptedMiningOreKeys(ctx);
    matchOn = !!(keys && keys.size > 0 && fieldHasMatchingOre(list, keys));
  } catch {
    matchOn = false;
    keys = null;
  }
  try {
    let best = Infinity;
    let bestRock = null;
    if (list && list.length && shipPos) {
      for (let i = 0; i < list.length; i++) {
        const rock = list[i];
        if (!rock || !(rock.ore > 0) || !(rock.radius > 0)) continue;
        if (matchOn && !rockMatchesOreKeys(rock, keys)) continue;
        const p = rock.position;
        if (!p) continue;
        const dx = p.x - shipPos.x;
        const dy = p.y - shipPos.y;
        const dz = p.z - shipPos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best) {
          best = d2;
          bestRock = rock;
        }
      }
      if (best !== Infinity) {
        const d = Math.round(Math.sqrt(best));
        const n = Number.isFinite(d) ? d : 0;
        const oreName = matchOn ? authoredOreName(bestRock && bestRock.commodity) : null;
        return { n, oreName };
      }
    }
    if (matchOn) return { n: NaN, oreName: null };
    const def = SYSTEMS[ctx.world.currentSystem];
    const groups = def ? minableAsteroidGroups(def) : null;
    if (groups && groups.length && shipPos) {
      let bestG = Infinity;
      for (let i = 0; i < groups.length; i++) {
        const c = groups[i]?.center;
        if (!c) continue;
        const d = Math.hypot(c[0] - shipPos.x, (c[1] || 0) - shipPos.y, c[2] - shipPos.z);
        if (d < bestG) bestG = d;
      }
      if (Number.isFinite(bestG)) return { n: Math.round(bestG), oreName: null };
    }
    const c = def && def.field && def.field.center;
    if (c && shipPos) {
      const n = Math.round(Math.hypot(
        c[0] - shipPos.x,
        (c[1] || 0) - shipPos.y,
        c[2] - shipPos.z,
      ));
      if (Number.isFinite(n)) return { n, oreName: null };
    }
  } catch {
    /* never throw */
  }
  return { n: 0, oreName: null };
}

/** Clear a linger row only after WINDOW. Never because a chip was reused. */
function toastLingerHides(linger, key, now) {
  for (let i = 0; i < TOAST_SLOTS; i++) {
    const row = linger[i];
    if (now > row.lastShown + TOAST_DEDUP_WINDOW) {
      row.key = '';
      row.lastShown = -1e9;
      continue;
    }
    if (row.key === key && now < row.lastShown + TOAST_DEDUP_WINDOW) return true;
  }
  return false;
}

function toastLingerRecord(linger, key, now) {
  let same = -1;
  let oldest = 0;
  for (let i = 0; i < TOAST_SLOTS; i++) {
    const row = linger[i];
    if (row.key === key) same = i;
    if (row.lastShown < linger[oldest].lastShown) oldest = i;
  }
  const row = linger[same >= 0 ? same : oldest];
  row.key = key;
  row.lastShown = now;
}

/** Terse pilot-voice toast copy for a ctx event (§13.5). null = not toastable. */
function toastForEvent(e, ctx, mem) {
  switch (e.type) {
    case 'commLine':
      // Dedupe (wave 6): mystery.js emits clueFound/landmarkFound and then a
      // bare Echo 'commLine' with the same line in the SAME frame. The
      // clue/landmark cases below record their lines in mem.frameLines
      // (cleared each frame before the event loop); a commLine whose text
      // matches an already-toasted line this frame is skipped, so each
      // discovery line surfaces exactly once (with its ✧ glyph).
      if (e.text && mem.frameLines.includes(e.text)) return null;
      {
        const line = e.text ?? e.line ?? '';
        // Issue #234: the two dock-cancellation lines carry a cause plus a
        // recovery instruction, so they are far longer than any other comm
        // line and a nowrap toast ran off the left edge at 800x600. Only
        // those two exact shared strings take the dedicated class; every
        // other commLine keeps 'comm' and its existing presentation.
        const dockFailure = line === DOCK_APPROACH_LINES.blocked
          || line === DOCK_APPROACH_LINES.impact;
        const warnLine = line === AP_LINES.underFire
          || line === AP_LINES.jumpRefused
          || line === AP_LINES.routeRefused
          || line === DOCK_APPROACH_LINES.underFire
          || line === AM_LINES.underFire;
        return { text: line, cls: dockFailure ? 'comm rw-toast-dock-failure' : warnLine ? 'warn' : 'comm' };
      }
    case 'clueFound':
      mem.frameLines.push(e.line ?? '');
      return { text: '✧ ' + (e.line ?? 'An echo answers.'), cls: 'comm' };
    case 'landmarkFound':
      mem.frameLines.push(e.line ?? '');
      return { text: '✧ ' + (e.name ? e.name + ' — ' : '') + (e.line ?? ''), cls: 'comm' };
    case 'epicStage':
      return { text: '◆ ' + (e.line ?? 'Word travels.'), cls: 'sting' };
    case 'originChosen':
      return { text: '✦ ' + (e.line ?? 'This is who you are.'), cls: 'sting' };
    case 'convergence':
      return { text: '◎ ' + (e.line ?? 'The song converges.'), cls: 'sting' };
    case 'deepening':
      return { text: '◎ ' + (e.line ?? 'The song deepens.'), cls: 'sting' };
    case 'lineagePassed':
      return { text: '◆ ' + (e.line ?? 'The name flies again.'), cls: 'sting' };
    case 'gunRisen':
      return { text: '✦ ' + (e.line ?? 'A new name rides the lanes.'), cls: 'sting' };
    case 'creditorCall':
      return { text: '▲ ' + (e.line ?? 'The Ledger calls.'), cls: 'warn' };
    case 'originPayoff':
      return { text: '✦ ' + (e.line ?? 'The situation closes.'), cls: 'sting' };
    case 'originBeat':
      return { text: '✧ ' + (e.line ?? 'She is becoming.'), cls: 'sting' };
    // 'songShift' gets NO toast — it is heard, not read.
    case 'milestone':
      return { text: '★ ' + (e.line ?? e.id ?? 'A first.'), cls: 'sting' };
    case 'saveBlocked':
      if (e.source === 'autosave') {
        return { text: '▲ AUTOSAVE HELD — ' + (e.reason ?? 'hostiles near'), cls: 'warn' };
      }
      return { text: '▲ SAVE BLOCKED — ' + (e.reason ?? 'hostiles near'), cls: 'warn' };
    case 'podCollected':
      return formatPodCollectedToast(e);
    case 'mineBlocked':
      // wave 51: beam hit rock harder than the installed head. combat.js
      // already throttles to one emit per second per asteroid, so no
      // HUD-side dedupe; the ore's refusal line speaks for itself.
      return { text: '▲ ' + (e.line ?? 'The head cannot bite this rock.'), cls: 'warn' };
    case 'fearChanged': {
      const up = mem.lastFear !== null && (e.fear ?? 0) > mem.lastFear;
      mem.lastFear = e.fear ?? mem.lastFear;
      return up
        ? { text: '▲ They learn to fear you.', cls: 'warn' }
        : { text: '› The lanes forget.', cls: 'comm' };
    }
    case 'shieldDown': {
      if (e.ship && e.ship !== ctx.player) return null; // NPC layer loss shows on its bracket
      return e.layer === 'screen'
        ? { text: '✕ Screen down.', cls: 'danger' }
        : { text: '✕ Shell down.', cls: 'danger' };
    }
    case 'engineOut': {
      const isPlayer = !e.ship || e.player === ctx.player || e.ship === ctx.player;
      if (isPlayer) return { text: '✕ Engine out.', cls: 'danger' };
      if (e.ship === ctx.targets.current || e.ship === ctx.targets.current?.state)
        return { text: '▲ Their engine is out.', cls: 'warn' };
      return null;
    }
    case 'subsysOut': {
      const part = e.part;
      const isPlayer = !e.ship || e.player === true || e.player === ctx.player || e.ship === ctx.player;
      if (isPlayer) {
        if (part === 'weapons') return { text: '✕ Weapons offline.', cls: 'danger' };
        if (part === 'shields') return { text: '✕ Shield emitter offline.', cls: 'danger' };
        if (part === 'sensors') return { text: '✕ Sensors offline.', cls: 'danger' };
        if (part === 'engine') return { text: '✕ Engine out.', cls: 'danger' };
        return null;
      }
      if (e.ship === ctx.targets.current || e.ship === ctx.targets.current?.state) {
        if (part === 'weapons') return { text: '▲ Their weapons are offline.', cls: 'warn' };
        if (part === 'shields') return { text: '▲ Their shields are offline.', cls: 'warn' };
        if (part === 'sensors') return { text: '▲ Their sensors are offline.', cls: 'warn' };
        if (part === 'engine') return { text: '▲ Their engine is out.', cls: 'warn' };
      }
      return null;
    }
    case 'npcDisabled':
      return { text: '■ Dead in space. Hail (H) to salvage.', cls: 'good' };
    case 'npcDestroyed':
      return { text: '▲ Target destroyed.', cls: 'warn' };
    case 'npcSurrendered':
      return { text: '■ They yield.', cls: 'good' };
    case 'docked':
      return { text: '› Docked.', cls: 'comm' };
    case 'undocked':
      return { text: '› Undocked.', cls: 'comm' };
    case 'worldEvent': {
      // Issue #341: a convoy start carries a place-referencing line (the
      // session-only variant payload); the persisted activeEvent is unchanged.
      if (e.phase === 'start' && typeof e.line === 'string' && e.line) {
        return { text: e.line, cls: 'comm' };
      }
      if (e.phase === 'end' && e.kind === 'convoySurge') {
        return { text: '› The convoy clears.', cls: 'comm' };
      }
      const known = {
        strikeRush: '› Word spreads — a strike rush.',
        pirateBlockade: '▲ Blockade on the lane.',
        laborStrike: '› The docks are striking.',
        commodityGlut: '› Glut on the market.',
        convoySurge: '› A convoy works the lane.',
      };
      return { text: known[e.kind] ?? '› Word travels — ' + String(e.kind ?? 'something'), cls: 'comm' };
    }
    case 'marketShift':
      return { text: '› Prices are moving.', cls: 'comm' };
    case 'npcFire': {
      const t = npcFireToast(e, ctx, mem);
      if (!t) return null;
      if (t.text === INCOMING_DART_TOAST) return { text: INCOMING_DART_TOAST, cls: 'warn' };
      if (t.text === INCOMING_FIRE_TOAST) return { text: INCOMING_FIRE_TOAST, cls: 'warn' };
      return null;
    }
    case 'sunHeat':
      return { text: '▲ STAR HEAT — turn away.', cls: 'warn' };
    case 'sunKill':
      return { text: '✕ The star took the ship.', cls: 'danger' };
    case 'bodyHit':
      if (!(e.damage > 0)) return null;
      return { text: '▲ Hull strike.', cls: 'warn' };
    case 'survivorRescued': {
      // Same-frame commLine (station.js) carries the spoken line; record it
      // so the comm case below skips the duplicate toast.
      if (e.line) mem.frameLines.push(e.line);
      const n = e.count ?? 0;
      const text = n === 1 ? '■ A survivor is home.' : `■ ${n} survivors are home.`;
      return { text, cls: 'good' };
    }
    case 'survivorSold': {
      if (e.line) mem.frameLines.push(e.line);
      const n = Number.isFinite(e.count) ? e.count : 0;
      const text = n === 1 ? '■ The Chain took one.' : `■ The Chain took ${n}.`;
      return { text, cls: 'warn' };
    }
    case 'hailOpened': {
      const demandOpen = e.demandHail === true
        || (e.intents && e.intents.includes('payTribute'))
        || (typeof e.demand === 'number' && Number.isFinite(e.demand));
      if (!demandOpen) return null;
      try {
        const evs = ctx && ctx.events;
        if (evs) {
          for (let i = 0; i < evs.length; i++) {
            const o = evs[i];
            // Only a demand-tagged close of THIS hull skips announce.
            // Unscoped hailClosed must not eat a Wave 30 open toast.
            if (
              o
              && o.type === 'hailClosed'
              && o.demandHail === true
              && o.demandOutcome
              && o.ship
              && o.ship === e.ship
            ) {
              return null;
            }
          }
        }
      } catch {
        /* skip look-ahead */
      }
      const name = demandToastName(e);
      const n = Number.isFinite(e.demand) ? Math.round(e.demand) : 50;
      let t = 20;
      if (Number.isFinite(e.t)) t = Math.max(0, Math.floor(e.t));
      else if (Number.isFinite(e.demandExpiresAt) && ctx && ctx.world && Number.isFinite(ctx.world.time)) {
        t = Math.max(0, Math.ceil(e.demandExpiresAt - ctx.world.time));
      }
      const text = `${name} — heave to. Pay ${n} UU or fight. ${t}s.`;
      if (mem.frameLines.includes(text)) return null;
      mem.frameLines.push(text);
      return { text, cls: 'warn', key: `warn|demand|${name}` };
    }
    case 'hailClosed': {
      const outcome = e.demandOutcome;
      const name = demandToastName(e);
      let text = null;
      let cls = 'warn';
      if (outcome === 'paid') { text = `${name} — tribute taken. They run.`; cls = 'good'; }
      else if (outcome === 'bluffed') { text = `${name} — they break off.`; cls = 'good'; }
      else if (outcome === 'failed') text = `${name} — bluff failed. They fire.`;
      else if (outcome === 'refused') text = `${name} — demand refused. They fire.`;
      else if (outcome === 'expired') text = `${name} — demand expired. They fire.`;
      else if (outcome === 'docked') text = `${name} — demand broken. You docked.`;
      else if (outcome === 'jumped') text = `${name} — demand dropped. You jumped.`;
      else if (outcome === 'voided') text = `${name} — parley void. They fire.`;
      if (!text) return null;
      if (mem.frameLines.includes(text)) return null;
      mem.frameLines.push(text);
      return { text, cls, key: `warn|demand|${name}|${outcome}` };
    }
    case 'hailMiss':
      return hailMissToast(e, ctx, mem);
    default:
      return null;
  }
}

function hailMissKeyName(name) {
  const src = typeof name === 'string' ? name : '';
  let out = '';
  for (let i = 0; i < src.length && out.length < 48; i++) {
    const c = src.charCodeAt(i);
    if (c < 32 || c === 127) continue;
    if (src.charAt(i) === '|') continue;
    out += src.charAt(i);
  }
  return out;
}

function hailMissToast(e, ctx, mem) {
  try {
    if (!e) return null;
    const evs = ctx && ctx.events;
    if (evs) {
      for (let i = 0; i < evs.length; i++) {
        const o = evs[i];
        if (!o) continue;
        if (o.type === 'hailOpened' || o.type === 'docked' || o.type === 'jumpRequested') return null;
        if (o.type === 'commLine' && o.text === 'No passage.') return null;
      }
    }
    const reason = typeof e.reason === 'string' ? e.reason : '';
    const verb = typeof e.verb === 'string' ? e.verb : '';
    const name = typeof e.name === 'string' && e.name ? e.name : 'No lock';
    const n = Number.isFinite(e.dist) ? Math.round(e.dist) : null;
    const rangeBit = n === null ? '' : ` (${n} u)`;
    let text = null;
    if (reason === 'none') text = 'No lock — hail';
    else if (reason === 'range' && verb === 'salvage') text = `${name} — salvage out of range${rangeBit}`;
    else if (reason === 'range') text = `${name} — hail out of range${rangeBit}`;
    else if (reason === 'overlay-chart') text = `${name} — hail blocked (chart)`;
    else if (reason === 'overlay-berth') text = `${name} — hail blocked (berth)`;
    else if (reason === 'calm') text = `${name} — hail calm`;
    else if (reason === 'yielded') text = `${name} — already yielded, no further terms`;
    else if (reason === 'no-answer') text = `${name} — no terms offered`;
    else if (reason === 'no-hail') text = `${name} — no hail`;
    else if (reason === 'dock-range') text = `${name} — dock out of range${rangeBit}`;
    else if (reason === 'jump-zone') text = `${name} — fly through the gate to jump`;
    else return null;
    if (mem && Array.isArray(mem.frameLines)) {
      if (mem.frameLines.includes(text)) return null;
      mem.frameLines.push(text);
    }
    const keyName = hailMissKeyName(name);
    return { text, cls: 'warn', key: `warn|hailmiss|${verb}|${reason}|${keyName}` };
  } catch {
    return null;
  }
}

function demandToastName(e) {
  if (e && typeof e.speaker === 'string' && e.speaker) return e.speaker;
  if (e && typeof e.name === 'string' && e.name) return e.name;
  try {
    const live = e && e.ship;
    const n = (live && live.record && live.record.pilot) || (live && live.state && live.state.name);
    if (typeof n === 'string' && n) return n;
  } catch {
    /* missing hull */
  }
  return 'Pirate';
}

/**
 * Wave 2 (gate/jump) styles. These few classes are injected once here (a
 * wave-2 concession when hud.css was read-only); they reuse the #hud palette
 * variables and mirror the existing toast/prompt/panel treatments (§13,
 * §18.4). Font sizes scale with var(--rw-text-scale) like the rest of the HUD.
 */
const W2_STYLE_ID = 'rw-hud-w2-styles';
function ensureW2Styles() {
  if (document.getElementById(W2_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = W2_STYLE_ID;
  style.textContent = `
#hud .rw-banner {
  position: absolute;
  top: 96px;
  right: 14px;
  left: auto;
  transform: translateY(-8px);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  padding: 10px 26px;
  background: rgba(2, 6, 13, 0.78);
  border: 1px solid rgba(96, 150, 196, 0.25);
  border-left-width: 3px;
  border-left-color: var(--cyan);
  border-radius: 2px;
  opacity: 0;
  transition: opacity 0.45s ease, transform 0.45s ease;
  pointer-events: none;
  white-space: nowrap;
}
#hud .rw-banner.show { opacity: 1; transform: translateY(0); }
#hud .rw-banner-name {
  font-size: calc(22px * var(--rw-text-scale, 1));
  letter-spacing: 0.34em;
  text-transform: uppercase;
  color: var(--cyan);
  text-shadow: 0 0 12px rgba(111, 242, 224, 0.45);
}
#hud .rw-banner-sub {
  font-size: calc(11px * var(--rw-text-scale, 1));
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--dim);
}
/* Issue #236/#237: one persistent mission-status line. Same text the Jobs
   card and the public API publish; hidden entirely when no line is active.

   Placement: the LEFT rail under the controls chip. The right rail already
   carries the manifest, the power/bio/position stack and the agent-play panel,
   and a 44ch line pinned there was overlapped and unreadable at 1440x900
   (out/issue-236-237/live-attempt-2/courier-success/partial-observation.png).
   The left column above the plant/flight/heat row is free at every supported
   size, and the width is clamped so a narrow window wraps instead of running
   under the centre reticle. */
#hud .rw-mission-status {
  position: absolute;
  top: 72px;
  left: 14px;
  right: auto;
  max-width: min(42ch, calc(100vw - 420px));
  min-width: 0;
  padding: 6px 12px;
  background: rgba(2, 6, 13, 0.82);
  border-left: 3px solid var(--cyan);
  border-radius: 2px;
  font-size: calc(12px * var(--rw-text-scale, 1));
  line-height: 1.35;
  letter-spacing: 0.06em;
  color: var(--dim);
  text-align: left;
  overflow-wrap: anywhere;
  pointer-events: none;
}
@media (max-width: 900px) {
  #hud .rw-mission-status {
    top: 64px;
    max-width: calc(100vw - 28px);
  }
}
#hud .rw-mission-status.is-hidden { display: none; }
#hud .rw-mission-status.is-warned { color: var(--warn, #f0c070); }
#hud .rw-mission-status.is-recovery { color: #ffd27a; border-left: 3px solid #ffd27a; padding-left: 10px; }
#hud .rw-jump {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  min-width: 240px;
  padding: 10px 16px;
  background: rgba(2, 6, 13, 0.82);
  border: 1px solid rgba(111, 242, 224, 0.4);
  border-radius: 2px;
  pointer-events: none;
}
#hud .rw-jump-label {
  font-size: calc(12px * var(--rw-text-scale, 1));
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--cyan);
  text-align: center;
  white-space: nowrap;
}
#hud .rw-jump .rw-bar { flex: none; height: 3px; }
/* This injected sheet loads after hud.css, so at equal specificity .rw-jump's
   display:flex would beat .is-hidden — pin the hidden state explicitly. */
#hud .rw-jump.is-hidden { display: none; }
#hud .rw-sysname {
  font-size: calc(11px * var(--rw-text-scale, 1));
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--cyan);
  margin-bottom: 2px;
  white-space: nowrap;
}
/* Phase 4 (#444): compact 4-channel Plant aux subsystem status + Target rail tags.
   Reuses --green / --amber / --red (which map to --rw-good / --rw-warn / --rw-bad)
   and distinct shapes + text labels so colorblind, high-contrast & reducedMotion
   work without adding any node inside .rw-reticle. */
#hud .rw-subsys-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px 12px;
  margin-top: 4px;
}
#hud .rw-left-cluster .rw-subsys-grid {
  flex: 1 0 100%;
  order: 6;
  margin-top: 5px;
}
#hud .rw-left-cluster .rw-subsys-grid .rw-engine {
  order: 0;
  margin-top: 0;
  margin-left: 0;
}
#hud .rw-left-cluster .rw-subsys-grid .rw-engine .rw-label,
#hud .rw-subsys .rw-label {
  min-width: 28px;
}
#hud .rw-subsys {
  gap: 5px;
  min-width: 0;
}
#hud .rw-subsys .rw-value {
  white-space: nowrap;
  color: var(--green);
}
#hud .rw-subsys .rw-value::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 4px;
  border-radius: 1px;
  background: var(--green);
  vertical-align: middle;
}
#hud .rw-subsys[data-state='DMG'] .rw-value,
#hud .rw-subsys[data-state='DAMAGED'] .rw-value {
  color: var(--amber);
}
#hud .rw-subsys[data-state='DMG'] .rw-value::before,
#hud .rw-subsys[data-state='DAMAGED'] .rw-value::before {
  background: var(--amber);
  border-radius: 50%;
}
#hud .rw-subsys[data-state='OUT'] .rw-value {
  color: var(--red);
}
#hud .rw-subsys[data-state='OUT'] .rw-value::before {
  background: var(--red);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}
#hud .rw-tgt-subsys-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 3px;
  margin: 2px 0 3px;
}
#hud .rw-tgt-subsys-tags.is-hidden {
  display: none;
}
#hud .rw-tgt-subsys-tag {
  font-size: calc(8.5px * var(--rw-text-scale, 1));
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 1px 4px;
  border-radius: 2px;
  border: 1px solid currentColor;
  white-space: nowrap;
}
#hud .rw-tgt-subsys-tag.is-hidden {
  display: none;
}
#hud .rw-tgt-subsys-tag[data-state='DMG'] {
  color: var(--amber);
}
#hud .rw-tgt-subsys-tag[data-state='OUT'] {
  color: var(--red);
}
`;
  document.head.appendChild(style);
}

export function initHud(ctx) {
  const root = document.getElementById('hud');
  if (!root) {
    console.warn('hud.js: #hud root missing; HUD disabled');
    try {
      const hintNode = document.querySelector('.rw-onboard-hint');
      if (hintNode) {
        const ts = ctx.settings && ctx.settings.textScale;
        if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
          hintNode.style.setProperty('--rw-text-scale', String(ts));
        }
      }
    } catch {
      /* stay on body; never throw */
    }
    return { update() {} };
  }
  try {
    if (!root.parent && document.body) document.body.appendChild(root);
  } catch {
    /* live index.html already parents #hud */
  }
  ensureW2Styles();

  // ---------- subtle screen-edge hit vignette (shield vs hull vs break) ----------
  const hitVignette = el('div', 'rw-hit-vignette', root);
  hitVignette.setAttribute('aria-hidden', 'true');

  // ---------- center: alien-iris reticle (§14.9) + subtle crosshair ----------
  const reticle = el('div', 'rw-reticle', root);
  el('div', 'rw-reticle-pupil', reticle);
  for (let i = 0; i < 6; i++) el('span', 'rw-reticle-cilia', reticle);
  buildMechReticleSvg(reticle);
  const rangeWord = el('div', 'rw-reticle-range', reticle, 'RANGE');
  const crosshair = el('div', 'rw-crosshair', root);
  el('div', 'rw-crosshair-dot', crosshair);

  // ---------- target bracket + lead pip + off-screen arrow ----------
  const bracket = el('div', 'rw-target is-hidden', root);
  const bracketBox = el('div', 'rw-target-box', bracket);
  el('span', 'rw-corner rw-c-tl', bracketBox);
  el('span', 'rw-corner rw-c-tr', bracketBox);
  el('span', 'rw-corner rw-c-bl', bracketBox);
  el('span', 'rw-corner rw-c-br', bracketBox);
  const bracketInfo = el('div', 'rw-target-info', bracket);
  const tName = el('div', 'rw-target-name', bracketInfo);
  const tMeta = el('div', 'rw-target-meta', bracketInfo);
  const tResolve = el('div', 'rw-target-resolve', bracketInfo);
  const guardHudMouseDown = (e) => {
    try { e.stopPropagation(); } catch { /* ignore */ }
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
  };
  const amRockBtn = el('button', 'rw-automine-rock is-hidden', bracketInfo, 'Automine');
  amRockBtn.type = 'button';
  amRockBtn.setAttribute('aria-label', 'Automine');
  amRockBtn.addEventListener('mousedown', guardHudMouseDown);
  amRockBtn.addEventListener('keydown', guardAutomineSpace);
  amRockBtn.addEventListener('click', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    amRockBtn.blur?.();
    if (ctx.automine && ctx.automine.engaged) {
      disengageAutomine(ctx, 'cancel');
      return;
    }
    const token = tryEngageAutomine(ctx);
    if (!token) {
      ctx.input.weaponGroup = 3;
    } else {
      const line = amLine(token);
      if (line) ctx.emit('commLine', { text: line });
    }
  });
  const lead = el('div', 'rw-lead is-hidden', root);
  el('div', 'rw-lead-ring', lead);
  const leadLabel = el('div', 'rw-lead-label', lead, 'LEAD');
  const edgeArrow = el('div', 'rw-edge-arrow is-hidden', root);
  edgeArrow.setAttribute('aria-hidden', 'true');
  const gateCue = el('div', 'rw-nav-gate-cue is-hidden', root);
  gateCue.setAttribute('aria-hidden', 'true');
  el('span', 'rw-nav-gate-cue-tick rw-nav-gate-cue-tick-a', gateCue);
  el('span', 'rw-nav-gate-cue-tick rw-nav-gate-cue-tick-b', gateCue);
  el('span', 'rw-nav-gate-cue-notch', gateCue);
  const homePip = el('div', 'rw-home-mark rw-home-pip is-hidden', root);
  homePip.setAttribute('aria-hidden', 'true');
  el('span', 'rw-home-pip-glyph', homePip);
  const homePipLabel = el('span', 'rw-home-pip-label', homePip);
  const homeChev = el('div', 'rw-home-mark rw-home-chevron is-hidden', root);
  homeChev.setAttribute('aria-hidden', 'true');
  el('span', 'rw-home-chevron-glyph', homeChev);

  // ---------- wave 15: charted landmark markers (keeper chart marks) ----------
  // One slot per possible mark: pool sized to the largest authored landmark
  // table in SYSTEMS, every node created ONCE here (performance contract).
  // Decorative — the mark is announced via commLine when charted, so the
  // marker is pointer-inert and aria-hidden.
  let CHARTMARK_SLOTS = 0;
  for (const sysId in SYSTEMS) {
    const n = (SYSTEMS[sysId].landmarks ?? EMPTY_LIST).length;
    if (n > CHARTMARK_SLOTS) CHARTMARK_SLOTS = n;
  }
  CHARTMARK_SLOTS += 24; // maximum real aftermath entries; accepted recovery marks
  const chartSlots = [];
  for (let i = 0; i < CHARTMARK_SLOTS; i++) {
    const box = el('div', 'rw-chartmark is-hidden', root);
    box.setAttribute('aria-hidden', 'true');
    el('span', 'rw-chartmark-glyph', box);
    const arrow = el('span', 'rw-chartmark-arrow is-hidden', box);
    const label = el('span', 'rw-chartmark-label', box);
    chartSlots.push({
      box, arrow, label, lmId: '', lmName: '', dist: 0, shown: null, x: -1, y: -1,
      textId: '', textBucket: -1, yield: false,
      isRecovery: false, isWarTarget: false, isWaypoint: false, offScreen: false, edgeRight: false, arrowAng: NaN, deadline: NaN, timeSec: -1, nearRange: false,
    });
  }

  // ---------- top-center toasts (comm lines + milestone stings) ----------
  const toasts = el('div', 'rw-toasts', root);
  // screen readers announce toasts/banner as they appear (no focus moves)
  toasts.setAttribute('role', 'status');
  toasts.setAttribute('aria-live', 'polite');
  const toastSlots = [];
  const toastLinger = [];
  for (let i = 0; i < TOAST_SLOTS; i++) {
    const chip = el('div', 'rw-toast', toasts);
    chip.setAttribute('aria-hidden', 'true');
    toastSlots.push({ el: chip, until: 0, key: '' });
    toastLinger.push({ key: '', lastShown: -1e9 });
  }
  let toastCursor = 0;

  // ---------- wave 2: arrival banner (fires on 'systemLoaded', ~4s) ----------
  const banner = el('div', 'rw-banner', root);
  banner.setAttribute('aria-live', 'polite');
  const bannerName = el('div', 'rw-banner-name', banner);
  const bannerSub = el('div', 'rw-banner-sub', banner);
  let bannerUntil = 0; // ctx.elapsed when the banner fades

  // ---------- wave 2: jump charge indicator (center screen, thin bar) ----------
  const jumpBox = el('div', 'rw-jump is-hidden', root);
  const jumpLabel = el('div', 'rw-jump-label', jumpBox, 'JUMP');
  const jumpTrack = el('div', 'rw-bar', jumpBox);
  const jumpFill = el('div', 'rw-bar-fill', jumpTrack);

  // ---------- context prompt (§13.4, one verb, bottom-center) ----------
  // Issue #236/#237: persistent mission status (courier shadowing today).
  // Text-safe: textContent only, from the shared station evaluator.
  const missionStatus = el('div', 'rw-mission-status is-hidden', root);
  missionStatus.setAttribute('role', 'status');
  const prompt = el('div', 'rw-prompt is-hidden', root);
  const promptKey = el('span', 'rw-prompt-key', prompt);
  const promptVerb = el('span', 'rw-prompt-verb', prompt);

  // ---------- Wave F: bottom bearing arc (bio lateral-line / mech 360° radar) ----------
  const contacts = el('div', 'rw-contacts is-hidden', root);
  contacts.setAttribute('aria-hidden', 'true');
  const contactsSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  contactsSvg.setAttribute('class', 'rw-contacts-svg');
  contactsSvg.setAttribute('viewBox', '0 0 400 84');
  contactsSvg.setAttribute('aria-hidden', 'true');
  const contactsStroke = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  contactsStroke.setAttribute('class', 'rw-contacts-stroke');
  contactsStroke.setAttribute('d', contactsArcPath());
  contactsStroke.setAttribute('fill', 'none');
  contactsSvg.appendChild(contactsStroke);
  svgEl('path', {
    class: 'rw-contacts-bio-echo',
    d: 'M 118 44 Q 200 82 282 44',
    fill: 'none',
  }, contactsSvg);
  const radarG = svgEl('g', { class: 'rw-contacts-mech-radar' }, contactsSvg);
  svgEl('ellipse', { class: 'rw-radar-ring is-outer', cx: 200, cy: 42, rx: 104, ry: 36 }, radarG);
  svgEl('ellipse', { class: 'rw-radar-ring is-inner', cx: 200, cy: 42, rx: 54, ry: 19 }, radarG);
  svgEl('line', { class: 'rw-radar-axis', x1: 96, y1: 42, x2: 304, y2: 42 }, radarG);
  svgEl('line', { class: 'rw-radar-axis', x1: 200, y1: 6, x2: 200, y2: 78 }, radarG);
  svgEl('path', { class: 'rw-radar-fov', d: 'M 200 42 L 154 9 M 200 42 L 246 9' }, radarG);
  svgEl('circle', { class: 'rw-radar-self', cx: 200, cy: 42, r: 2.2 }, radarG);
  contacts.appendChild(contactsSvg);
  const contactSlots = [];
  for (let i = 0; i < CONTACT_SLOTS; i++) {
    const pip = el('div', 'rw-contact-pip is-hidden', contacts);
    const mark = el('span', 'rw-contact-mark', pip);
    const close = el('span', 'rw-contact-close is-hidden', pip);
    contactSlots.push({
      pip, mark, close,
      shipId: '',
      shown: false,
      kind: '',
      far: false,
      aft: false,
      closeState: '',
      pulseUntil: 0,
      lastX: 0, lastY: 0, lastZ: 0,
      haveLast: false,
    });
  }
  const contactCand = [];
  for (let i = 0; i < CONTACT_CANDIDATES; i++) {
    contactCand.push({ ship: null, dist: 0, hostile: false, isLock: false, isContract: false });
  }
  const seenHostiles = new Set();
  const stillHostiles = new Set();
  let lastHostileEnterAt = -99;
  let lastHullBandAt = -99;

  // ---------- HUD-01: mirrored combat rails (bio Synaptic Tendril / mech FreeSpace Vector) ----------
  // Sit just below midline and off the reticle with wide hull clearance.
  // Target rail starts hidden: no target / destroyed / asteroid.
  const selfRail = el('section', 'rw-combat-rail rw-combat-self rw-hair-off', root);
  const selfBioArc = buildBioRailSvg('self', selfRail);
  const selfFacing = makeFacing(selfRail);
  const selfMechSil = buildMechRailSil('self', selfFacing.row);
  const selfScreen = makeBar(selfRail, 'SCREEN', 'rw-screen');
  const selfShell = makeBar(selfRail, 'SHELL', 'rw-shell');
  const selfHull = makeHull(selfRail);
  const selfSpeed = makeSpeed(selfRail);
  const selfSpeedVal = selfRail.querySelector('.rw-speed .rw-value');
  const selfSlowLamp = selfSpeedVal
    ? el('span', 'rw-slow-lamp is-hidden', selfSpeedVal, 'SLOW')
    : null;
  const selfTravelLamp = selfSpeedVal
    ? el('span', 'rw-travel-lamp is-hidden', selfSpeedVal, 'TRAVEL')
    : null;
  const selfWpnRow = el('div', 'rw-meter rw-combat-wpn', selfRail);
  el('div', 'rw-label', selfWpnRow, 'WPN');
  const weaponName = el('div', 'rw-value', selfWpnRow, '—');

  selfScreen.onChange = (p) => selfBioArc.setScreen(p);
  selfShell.onChange = (p) => selfBioArc.setShell(p);
  selfHull.onChange = (on, band) => selfBioArc.setHull(on, band);
  selfFacing.onChange = (mode) => {
    selfBioArc.setFacing(mode);
    selfMechSil.setFacing(mode);
  };

  const tgtRail = el('section', 'rw-combat-rail rw-combat-target is-hidden rw-hair-off', root);
  const tgtBioArc = buildBioRailSvg('target', tgtRail);
  const tgtNameEl = el('div', 'rw-combat-name', tgtRail, '—');
  const tgtFacing = makeFacing(tgtRail);
  const tgtMechSil = buildMechRailSil('target', tgtFacing.row);
  const tgtScreen = makeBar(tgtRail, 'SCREEN', 'rw-screen');
  const tgtShell = makeBar(tgtRail, 'SHELL', 'rw-shell');
  const tgtEngine = makeBar(tgtRail, 'ENGINE', 'rw-engine-tgt');
  const tgtSubsysTags = el('div', 'rw-tgt-subsys-tags is-hidden', tgtRail);
  const tgtSubsysTagEls = SUBSYSTEM_KEYS.map((ch) => {
    const tag = el('span', 'rw-tgt-subsys-tag is-hidden', tgtSubsysTags, '');
    tag.dataset.subsys = ch;
    return tag;
  });
  const tgtHull = makeHull(tgtRail);
  const tgtSpeed = makeSpeed(tgtRail);
  const tgtDistRow = el('div', 'rw-meter', tgtRail);
  el('div', 'rw-label', tgtDistRow, 'DIST');
  const tgtDistVal = el('div', 'rw-value rw-combat-dist', tgtDistRow, '—');
  const tgtClosRow = el('div', 'rw-meter', tgtRail);
  el('div', 'rw-label', tgtClosRow, 'CLOS');
  const tgtClosVal = el('div', 'rw-value rw-combat-clos', tgtClosRow, '—');

  tgtScreen.onChange = (p) => tgtBioArc.setScreen(p);
  tgtShell.onChange = (p) => tgtBioArc.setShell(p);
  tgtHull.onChange = (on, band) => tgtBioArc.setHull(on, band);
  tgtFacing.onChange = (mode) => {
    tgtBioArc.setFacing(mode);
    tgtMechSil.setFacing(mode);
  };

  const selfSize = { width: 168, height: 120 };
  const tgtSize = { width: 168, height: 120 };
  const selfHairBox = { l: 0, t: 0, r: 0, b: 0 };
  const tgtHairBox = { l: 0, t: 0, r: 0, b: 0 };
  const hubBox = { l: 0, t: 0, r: 0, b: 0 };
  const brackBox = { l: 0, t: 0, r: 0, b: 0 };
  const yieldBox = { l: 0, t: 0, r: 0, b: 0 };
  function measureRails() {
    const sw = selfRail.offsetWidth | 0;
    const sh = selfRail.offsetHeight | 0;
    const tw = tgtRail.offsetWidth | 0;
    const th = tgtRail.offsetHeight | 0;
    if (sw > 0) selfSize.width = sw;
    if (sh > 0) selfSize.height = sh;
    if (tw > 0) tgtSize.width = tw;
    if (th > 0) tgtSize.height = th;
  }
  measureRails();
  window.addEventListener('resize', measureRails);

  // ---------- bottom strip: unified aux flight/plant + bio/reactor + pos ----------
  const bottom = el('div', 'rw-bottom', root);

  const leftCluster = el('div', 'rw-left-cluster', bottom);
  buildBioClusterSvg('left', leftCluster);
  const leftHead = el('div', 'rw-cluster-head', leftCluster);
  el('span', 'rw-cluster-title-bio', leftHead, 'GAIT & METABOLISM');
  el('span', 'rw-cluster-title-mech', leftHead, 'PROPULSION // PLANT');

  const flight = el('section', 'rw-panel rw-flight rw-aux', leftCluster);
  el('div', 'rw-panel-title', flight, 'Flight');
  const throttleBar = makeBar(flight, 'THR', 'rw-throttle');
  const burnerRow = el('div', 'rw-meter rw-burner', flight);
  el('div', 'rw-label', burnerRow, 'BURN');
  const burnerState = el('div', 'rw-value', burnerRow, 'READY');
  const burnerBarTrack = el('div', 'rw-bar rw-mini', burnerRow);
  const burnerBarFill = el('div', 'rw-bar-fill', burnerBarTrack);
  const driftRow = el('div', 'rw-meter rw-drift', flight);
  el('div', 'rw-label', driftRow, 'DRIFT');
  const driftState = el('div', 'rw-value', driftRow, 'READY');
  const driftBarTrack = el('div', 'rw-bar rw-mini', driftRow);
  const driftBarFill = el('div', 'rw-bar-fill', driftBarTrack);

  const defense = el('section', 'rw-panel rw-defense rw-aux', leftCluster);
  el('div', 'rw-panel-title', defense, 'Plant');
  const strainBar = makeBar(defense, 'STRAIN', 'rw-strain');
  const strainFlag = el('div', 'rw-strain-flag', strainBar.row, 'OVERHEAT');
  const SUBSYS_SHORT = Object.freeze({ engine: 'ENG', weapons: 'WPN', shields: 'SHD', sensors: 'SNS' });
  const SUBSYS_RAIL_LABEL = Object.freeze({
    engine: 'SUBSYS: ENGINE',
    weapons: 'SUBSYS: WEAPONS',
    shields: 'SUBSYS: SHIELDS',
    sensors: 'SUBSYS: SENSORS',
  });
  const subsysGrid = el('div', 'rw-subsys-grid', defense);
  subsysGrid.setAttribute('aria-label', 'Subsystems');
  const plantSubsys = {};
  for (let i = 0; i < SUBSYSTEM_KEYS.length; i++) {
    const ch = SUBSYSTEM_KEYS[i];
    const cls = ch === 'engine' ? 'rw-meter rw-subsys rw-engine' : 'rw-meter rw-subsys';
    const row = el('div', cls, subsysGrid);
    row.dataset.subsys = ch;
    row.dataset.state = 'OK';
    el('div', 'rw-label', row, SUBSYS_SHORT[ch]);
    const valEl = el('div', 'rw-value', row, 'OK');
    plantSubsys[ch] = { row, valEl };
  }

  const weapon = el('section', 'rw-panel rw-weapon rw-aux', leftCluster);
  el('div', 'rw-panel-title', weapon, 'Heat');
  const weaponStrainRow = el('div', 'rw-meter', weapon);
  el('div', 'rw-label', weaponStrainRow, 'STRAIN');
  const weaponStrain = el('div', 'rw-value', weaponStrainRow, '0%');

  const sideCol = el('div', 'rw-side-col', bottom);
  buildBioClusterSvg('right', sideCol);
  const rightHead = el('div', 'rw-cluster-head rw-right-head', sideCol);
  el('span', 'rw-cluster-title-mech', rightHead, 'REACTOR // NAV');

  const bio = el('section', 'rw-panel rw-bio rw-fade', sideCol);
  el('div', 'rw-panel-title rw-bio-title', bio, 'Symbiont Bond');
  const moodRow = el('div', 'rw-meter rw-mood', bio);
  const moodIcon = el('span', 'rw-bio-icon m-serene', moodRow);
  buildBioEkgSvg(moodRow);
  const moodLabel = el('div', 'rw-value', moodRow, 'SERENE');
  const hungerBar = makeBar(bio, 'HUNGER', 'rw-hunger');
  const woundsBar = makeBar(bio, 'WOUNDS', 'rw-wounds');
  const echoesRow = el('div', 'rw-meter rw-echoes', bio);
  el('div', 'rw-label', echoesRow, 'ECHOES');
  const echoesValue = el('div', 'rw-value', echoesRow, '0');

  const powerPanel = el('section', 'rw-panel rw-power-panel rw-aux', sideCol);
  const powerBar = makeBar(powerPanel, 'PWR', 'rw-power');

  const navReadout = el('section', 'rw-panel rw-nav-readout rw-aux is-hidden', sideCol);
  navReadout.setAttribute('aria-live', 'off');
  navReadout.setAttribute('aria-atomic', 'false');
  const navLive = el('div', 'rw-nav-readout-live', navReadout);
  navLive.setAttribute('role', 'status');
  navLive.setAttribute('aria-live', 'polite');
  const navNextRow = el('div', 'rw-meter', navLive);
  el('div', 'rw-label', navNextRow, 'NEXT');
  const navNextVal = el('div', 'rw-value', navNextRow, '—');
  const navDestRow = el('div', 'rw-meter', navLive);
  el('div', 'rw-label', navDestRow, 'DEST');
  const navDestVal = el('div', 'rw-value', navDestRow, '—');
  const navJumpsRow = el('div', 'rw-meter', navLive);
  el('div', 'rw-label', navJumpsRow, 'JUMPS');
  const navJumpsVal = el('div', 'rw-value', navJumpsRow, '—');
  const navStatusVal = el('div', 'rw-nav-readout-status', navLive, '');
  const navDistRow = el('div', 'rw-meter rw-nav-readout-dist', navReadout);
  el('div', 'rw-label', navDistRow, 'GATE');
  const navDistVal = el('div', 'rw-value', navDistRow, '—');

  const posPanel = el('section', 'rw-panel rw-pos rw-fade', sideCol);
  el('div', 'rw-label', posPanel, 'POS');
  const sysValue = el('div', 'rw-sysname', posPanel, '—'); // current system, above coords
  const posValue = el('div', 'rw-coords', posPanel, '—');
  const homeRow = el('div', 'rw-meter rw-pos-home is-hidden', posPanel);
  el('div', 'rw-label', homeRow, 'HOME');
  const homeVal = el('div', 'rw-value', homeRow, '—');

  // ---------- top-right resources (fades in combat §13.2) ----------
  const resources = el('section', 'rw-panel rw-resources rw-fade', root);
  buildBioClusterSvg('manifest', resources);
  el('div', 'rw-panel-title', resources, 'Manifest');
  const credRow = el('div', 'rw-meter', resources);
  el('div', 'rw-label', credRow, 'UU');
  const credValue = el('div', 'rw-value', credRow, '0');
  const fearRow = el('div', 'rw-meter', resources);
  el('div', 'rw-label', fearRow, 'FEAR');
  const fearValue = el('div', 'rw-value', fearRow, '0');
  const cargoRow = el('div', 'rw-meter', resources);
  el('div', 'rw-label', cargoRow, 'CARGO');
  const cargoValueEl = el('div', 'rw-value', cargoRow, '0/0');

  // ---------- top-right active contract tracker (Issue #466) ----------
  // Outside the 80 px reticle hub; fades politely in combat unless the
  // tracked contract is combat/shadow/recovery. Text-safe; session-only selection.
  const contractPanel = el('section', 'rw-panel rw-contract-tracker is-hidden', root);
  contractPanel.setAttribute('aria-label', 'Active contract');
  const contractHead = el('div', 'rw-contract-head', contractPanel);
  el('span', 'rw-contract-kicker', contractHead, 'CONTRACT');
  const contractPager = el('div', 'rw-contract-pager is-hidden', contractHead);
  const contractPrev = el('button', 'rw-contract-cycle', contractPager, '◀');
  contractPrev.type = 'button';
  contractPrev.setAttribute('aria-label', 'Previous active contract');
  const contractCount = el('span', 'rw-contract-count', contractPager, '1/1');
  const contractNext = el('button', 'rw-contract-cycle', contractPager, '▶');
  contractNext.type = 'button';
  contractNext.setAttribute('aria-label', 'Next active contract');
  const contractTimer = el('span', 'rw-contract-timer is-hidden', contractHead, '');

  const contractTitleRow = el('div', 'rw-contract-title-row', contractPanel);
  const contractTitle = el('div', 'rw-contract-title', contractTitleRow, '');
  const contractPay = el('div', 'rw-contract-pay', contractTitleRow, '');
  const contractDest = el('div', 'rw-contract-dest is-hidden', contractPanel, '');
  const contractStep = el('div', 'rw-contract-step', contractPanel, '');
  const contractActions = el('div', 'rw-contract-actions is-hidden', contractPanel);
  const contractPlotBtn = el('button', 'rw-contract-plot', contractActions, 'Plot');
  contractPlotBtn.type = 'button';
  contractPlotBtn.setAttribute('aria-label', 'Plot route to contract destination');

  let trackedContractId = '';
  let trackedPlotDest = '';
  const guardContractSpace = (e) => {
    if (e && e.code === 'Space') {
      try { e.stopPropagation(); } catch { /* ignore */ }
    }
  };
  function refreshContractTracker() {
    if (ctx.flags.docked === true) {
      if (last.contractKey !== 'hidden') {
        last.contractKey = 'hidden';
        contractPanel.classList.add('is-hidden');
        trackedPlotDest = '';
      }
      return;
    }
    let active;
    try {
      active = resolveActiveContracts(ctx, {
        dockKey: promptKeyFor('dock', 'J'),
        chartKey: promptKeyFor('chart', 'M'),
      });
    } catch {
      active = [];
    }
    if (!active.length) {
      trackedContractId = '';
      trackedPlotDest = '';
      if (last.contractKey !== 'hidden') {
        last.contractKey = 'hidden';
        contractPanel.classList.add('is-hidden');
      }
      return;
    }
    let idx = active.findIndex((o) => o.id === trackedContractId);
    if (idx < 0) {
      const plottedIdx = active.findIndex((o) => o.isPlotted);
      idx = plottedIdx >= 0 ? plottedIdx : 0;
      trackedContractId = active[idx].id;
    }
    const obj = active[idx];
    const payText = obj.payQuoted > 0 ? obj.payQuoted + ' UU' : '';
    const destLine = obj.destinationLabel
      ? (obj.hopLabel ? obj.destinationLabel + ' · ' + obj.hopLabel : obj.destinationLabel)
      : '';
    const showPlot = !!(obj.canPlot && !obj.isPlotted);
    trackedPlotDest = showPlot ? obj.targetSystemId : '';
    const key = obj.id + '|' + idx + '|' + active.length + '|' + obj.title + '|' + payText
      + '|' + destLine + '|' + obj.nextStep + '|' + obj.remainingLabel
      + '|' + (obj.urgent ? '1' : '0') + '|' + (showPlot ? '1' : '0')
      + '|' + (obj.combatRelevant ? '1' : '0');
    if (key === last.contractKey) return;
    last.contractKey = key;
    contractPanel.classList.remove('is-hidden');
    contractPanel.classList.toggle('rw-fade', !obj.combatRelevant);
    contractPanel.dataset.kind = obj.kind;
    contractPanel.dataset.contractId = obj.id;
    contractPager.classList.toggle('is-hidden', active.length <= 1);
    contractCount.textContent = (idx + 1) + '/' + active.length;
    contractTimer.textContent = obj.remainingLabel;
    contractTimer.classList.toggle('is-hidden', !obj.remainingLabel);
    contractTimer.classList.toggle('is-urgent', obj.urgent);
    contractTitle.textContent = stripHudText(obj.title);
    contractPay.textContent = payText;
    contractPay.classList.toggle('is-hidden', !payText);
    contractDest.textContent = stripHudText(destLine);
    contractDest.classList.toggle('is-hidden', !destLine);
    contractStep.textContent = stripHudText(obj.nextStep);
    contractActions.classList.toggle('is-hidden', !showPlot);
    if (showPlot) {
      contractPlotBtn.setAttribute('aria-label', 'Plot route to ' + stripHudText(obj.destinationLabel));
    }
  }
  function cycleTrackedContract(delta) {
    let active;
    try {
      active = resolveActiveContracts(ctx, {
        dockKey: promptKeyFor('dock', 'J'),
        chartKey: promptKeyFor('chart', 'M'),
      });
    } catch {
      active = [];
    }
    if (active.length <= 1) return;
    const cur = active.findIndex((o) => o.id === trackedContractId);
    const base = cur >= 0 ? cur : 0;
    const next = (base + delta + active.length) % active.length;
    trackedContractId = active[next].id;
    last.contractKey = '';
    refreshContractTracker();
  }
  contractPrev.addEventListener('mousedown', guardHudMouseDown);
  contractPrev.addEventListener('keydown', guardContractSpace);
  contractPrev.addEventListener('click', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    contractPrev.blur?.();
    cycleTrackedContract(-1);
  });
  contractNext.addEventListener('mousedown', guardHudMouseDown);
  contractNext.addEventListener('keydown', guardContractSpace);
  contractNext.addEventListener('click', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    contractNext.blur?.();
    cycleTrackedContract(1);
  });
  contractPlotBtn.addEventListener('mousedown', guardHudMouseDown);
  contractPlotBtn.addEventListener('keydown', guardContractSpace);
  contractPlotBtn.addEventListener('click', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    contractPlotBtn.blur?.();
    if (trackedPlotDest) {
      plotRoute(ctx, trackedPlotDest);
      last.contractKey = '';
      refreshContractTracker();
    }
  });

  // ---------- top-left controls help (collapsible, fades in combat) ----------
  // The header buttons are interactive HUD controls; mousedown stops propagation
  // and recenters the reticle so clicking them never fires weapons or pulls helm.
  const controls = el('section', 'rw-panel rw-controls rw-fade', root);
  const controlsHead = el('div', 'rw-controls-head', controls);
  const controlsToggle = el('button', 'rw-controls-toggle', controlsHead, 'CONTROLS ▸');
  controlsToggle.type = 'button';
  const guideBtn = el('button', 'rw-guide-btn-hud', controlsHead, 'GUIDE');
  guideBtn.type = 'button';
  guideBtn.setAttribute('data-hud-guide', '1');
  guideBtn.setAttribute('aria-label', "Open Pilot's Guide");
  const controlsBody = el('div', 'rw-controls-body', controls);
  const controlsList = el('ul', '', controlsBody);
  let controlsCollapsed = true;
  let lastHelpKey = '';

  function fillControlsHelp() {
    try {
      while (controlsList.firstChild) controlsList.removeChild(controlsList.firstChild);
      let lines;
      try {
        lines = helpLines(ctx);
      } catch {
        lines = ['Mouse — steer toward reticle'];
      }
      if (!Array.isArray(lines) || lines.length === 0) {
        el('li', '', controlsList, 'Mouse — steer toward reticle');
        return;
      }
      for (let i = 0; i < lines.length; i++) el('li', '', controlsList, String(lines[i]));
    } catch {
      try {
        if (!controlsList.firstChild) el('li', '', controlsList, 'Mouse — steer toward reticle');
      } catch { /* skip */ }
    }
  }

  function maybeFillControlsHelp(force) {
    if (controlsCollapsed && !force) return;
    let map = null;
    let mode = '';
    let scroll = true;
    try {
      map = ctx.settings && ctx.settings.bindings;
      mode = (ctx.settings && ctx.settings.steeringMode) || 'virtualStick';
      scroll = !(ctx.settings && ctx.settings.scrollThrottle === false);
    } catch {
      map = null;
    }
    const key = mode + '|' + (scroll ? '1' : '0') + '|' + (map ? JSON.stringify(map) : '');
    if (!force && key === lastHelpKey && controlsList.firstChild) return;
    lastHelpKey = key;
    fillControlsHelp();
  }

  function promptKeyFor(id, fallback) {
    try {
      const code = codeOf(ctx, id);
      const lab = shortLabel(code);
      if (typeof lab === 'string' && lab && lab !== '?') return lab;
      if (typeof code === 'string' && code) return code;
    } catch {
      /* last-ditch */
    }
    return fallback;
  }

  function applyControlsCollapse() {
    controls.classList.toggle('collapsed', controlsCollapsed);
    controlsToggle.textContent = controlsCollapsed ? 'CONTROLS ▸' : 'CONTROLS ▾';
    controlsToggle.setAttribute('aria-expanded', controlsCollapsed ? 'false' : 'true');
  }
  maybeFillControlsHelp(true);
  applyControlsCollapse();
  controlsToggle.addEventListener('mousedown', guardHudMouseDown);
  controlsToggle.addEventListener('click', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    controlsToggle.blur?.();
    controlsCollapsed = !controlsCollapsed;
    if (!controlsCollapsed) maybeFillControlsHelp(true);
    applyControlsCollapse();
  });
  guideBtn.addEventListener('mousedown', guardHudMouseDown);
  guideBtn.addEventListener('click', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    guideBtn.blur?.();
    try { ctx.guideApi?.open?.({ opener: guideBtn }); } catch { /* ignore */ }
  });

  // Onboarding keeps `.rw-onboard-hint` on document.body (z-index 25) so its
  // docked Station Desk orientation strip sits cleanly above `.screen-overlay`
  // (z-index 20) while still staying below Chart (30) / Hold (35) / Pause (50).
  try {
    const hintNode = document.querySelector('.rw-onboard-hint');
    if (hintNode && hintNode !== reticle && !reticle.contains(hintNode)) {
      const ts = ctx.settings && ctx.settings.textScale;
      if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
        hintNode.style.setProperty('--rw-text-scale', String(ts));
      }
    }
  } catch {
    /* stay on body; never throw */
  }

  const chipStack = el('div', 'rw-chip-stack', root);
  const apChip = el('div', 'rw-autopilot is-hidden', chipStack);
  const apChipDest = el('span', 'rw-autopilot-dest', apChip, '');
  const apChipNext = el('span', 'rw-autopilot-next', apChip, '');
  const apChipRem = el('span', 'rw-autopilot-rem', apChip, '');
  const apChipCancel = el('button', 'rw-autopilot-cancel', apChip, 'Cancel');
  apChipCancel.type = 'button';
  apChipCancel.setAttribute('aria-label', 'Cancel autopilot');
  apChipCancel.addEventListener('mousedown', guardHudMouseDown);
  apChipCancel.addEventListener('keydown', guardAutopilotSpace);
  apChipCancel.addEventListener('click', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    apChipCancel.blur?.();
    disengage(ctx, 'cancel');
  });

  const amChip = el('div', 'rw-automine is-hidden', chipStack);
  el('span', 'rw-automine-label', amChip, 'AUTOMINE');
  const amOreSelect = document.createElement('select');
  amOreSelect.className = 'rw-automine-ore';
  amOreSelect.setAttribute('aria-label', 'Automine target ore');
  const amOreAllOpt = document.createElement('option');
  amOreAllOpt.value = 'all';
  amOreAllOpt.textContent = 'All cuttable';
  amOreSelect.appendChild(amOreAllOpt);
  const amOreOpts = [];
  for (let i = 0; i < ORE_KEYS.length; i++) {
    const key = ORE_KEYS[i];
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = COMMODITIES[key]?.name || key;
    amOreSelect.appendChild(opt);
    amOreOpts.push(opt);
  }
  amOreSelect.addEventListener('mousedown', guardHudMouseDown);
  amOreSelect.addEventListener('keydown', guardAutomineSpace);
  amOreSelect.addEventListener('change', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    setAutomineOre(ctx, amOreSelect.value);
    amOreSelect.blur?.();
  });
  amChip.appendChild(amOreSelect);
  const amChipState = el('span', 'rw-automine-state', amChip, 'STANDBY');
  const amChipCancel = el('button', 'rw-automine-cancel', amChip, 'Engage');
  amChipCancel.type = 'button';
  amChipCancel.setAttribute('aria-label', 'Engage automine');
  amChipCancel.addEventListener('mousedown', guardHudMouseDown);
  amChipCancel.addEventListener('keydown', guardAutomineSpace);
  amChipCancel.addEventListener('click', () => {
    if (!agentOwnsShip(ctx)) neutralizeReticle(ctx);
    amChipCancel.blur?.();
    if (ctx.automine && ctx.automine.engaged) {
      disengageAutomine(ctx, 'cancel');
      return;
    }
    const token = tryEngageAutomine(ctx, { ore: amOreSelect.value });
    if (!token) {
      ctx.input.weaponGroup = 3;
    } else {
      const line = amLine(token);
      if (line) ctx.emit('commLine', { text: line });
    }
  });

  // Issue #163: while the agent owns the ship (lease or agent-engaged helm)
  // only Escape takes it back. One line, textContent, no gauge.
  const agentHelmChip = el('div', 'rw-agent-helm is-hidden', chipStack, 'AGENT HAS THE HELM · Esc to take over');
  agentHelmChip.setAttribute('role', 'status');
  const dockFailureChip = el('div', 'rw-agent-helm is-hidden', chipStack);
  dockFailureChip.setAttribute('role', 'status');
  dockFailureChip.dataset.dockFailure = 'true';

  // ---------- scratch (no per-frame allocation) ----------
  const proj = new THREE.Vector3(); // projected target NDC
  const leadProj = new THREE.Vector3(); // projected lead point
  const leadWorld = new THREE.Vector3(); // targetPos + vel*tof
  const velInst = new THREE.Vector3(); // instantaneous velocity sample
  const targetVel = new THREE.Vector3(); // smoothed target velocity
  const lastTargetPos = new THREE.Vector3();
  const relVel = new THREE.Vector3();
  const aimInv = new THREE.Quaternion(); // ship-local frame for the aim digest
  const aimVec = new THREE.Vector3(); // world dir scratch for bearings
  const playerFwd = new THREE.Vector3();
  const lockFwd = new THREE.Vector3();
  const toLock = new THREE.Vector3();
  const contactRel = new THREE.Vector3();
  const contactRight = new THREE.Vector3();
  const contactVel = new THREE.Vector3();
  const chartProj = new THREE.Vector3(); // charted landmark world→NDC (wave 15)
  const homeProj = new THREE.Vector3();
  const navProj = new THREE.Vector3();
  const navGuide = initNavGuidance(ctx);
  let lastTargetRef = null;
  let targetDistNow = 0;
  let targetSpeedNow = 0;
  let targetClosNow = 0;
  let haveTargetVel = false;
  let navDistNow = 0;
  let homeDistNow = 0;
  let homeCue = false;
  let navHavePos = false;
  let navLastNext = '';
  let navLastDest = '';
  let navReroute = false;
  let navRerouteSig = null;
  let navArrivedWritten = false;

  // ---------- change-detection cache ----------
  const last = {
    retX: -1, retY: -1, fp: null,
    bracketShown: null, leadShown: null, arrowShown: null, bx: -1, by: -1,
    band: '', tName: '', tMeta: '', tResolve: '', oreBlocked: null,
    strainFlag: null, engine: '',
    subsys: { engine: '', weapons: '', shields: '', sensors: '' },
    burner: '', drift: '', driftActive: null,
    burnerPct: -1, driftPct: -1,
    weapon: '', weaponStrain: '',
    targetRail: null, railName: '', railDist: -1, railClos: '', railSubsysPart: undefined, railSubsysTagsKey: '', inRange: null,
    credits: -1, fear: -1, cargo: '',
    mood: '', echoes: -1, combat: null, contactsShown: null,
    prompt: '',
    promptSalvage: false,
    missionStatus: '',
    missionRecovery: false,
    contractKey: '',
    reducedMotion: null,
    posX: NaN, posY: NaN, posZ: NaN,
    homeRowShown: null, homeVal: '', homePipDist: '',
    homePipShown: null, homeChevShown: null,
    homePipX: -1, homePipY: -1, homeChevX: -1, homeChevY: -1, homeChevAng: NaN,
    system: '', jumpShown: null, jumpPct: -1, jumpDest: null,
    family: '', classKey: '', tgtClassKey: '', kind: undefined, faction: undefined, hudOverride: undefined,
    leadX: 0, leadY: 0, selfHairOff: true, tgtHairOff: true,
    bioPeriod: 4, textScale: ctx.settings?.textScale ?? 1,
    matchLamp: null, slowLamp: null, hullBand: '',
    navShown: null, cueShown: null, cueX: -1, cueY: -1, cueAng: NaN,
    navNext: '', navDest: '', navJumps: '', navStatus: '', navDist: '',
    navNextRow: null, navJumpsRow: null, navDistRow: null,
    apShown: null, apDest: '', apNext: '', apRem: '',
    amShown: null, amState: '', amOreSig: '', amOreVal: '', amBtnLabel: '',
    amRockShown: null, amRockLabel: '', amRockDim: null,
    agentHelmShown: null,
    yieldName: false, yieldRange: false, yieldLead: false, yieldHome: false,
  };
  const mem = {
    lastFear: Math.round(ctx.world.fear ?? 0),
    frameLines: [],
    lastIncomingDartAt: -1e9,
    lastIncomingFireAt: -1e9,
  };

  {
    const p0 = ctx.player;
    last.kind = p0 ? p0.hullKind : undefined;
    last.faction = p0 ? p0.faction : undefined;
    last.hudOverride = sessionHudFamilyOverride();
    last.family = hudFamily(ctx);
    root.dataset.family = last.family;
    applyClassKeyAttr(root, last, classKeyToken(ctx, last.family));
    root.style.setProperty('--rw-bio-period', '4s');
  }

  function emitFamilyTick(family, type, data) {
    if (ctx.settings && ctx.settings.reducedMotion) return;
    if (hudFamily(ctx) !== family) return;
    ctx.emit(type, data);
  }

  function considerNavEvent(ev) {
    if (!ev) return;
    if (ev.type !== 'systemLoaded' && ev.type !== 'navRoute') return;
    const info = readNavGuidance(ctx);
    if (info.kind !== 'plotted') {
      navReroute = false;
      navRerouteSig = null;
      return;
    }
    if (navLastDest && info.destId === navLastDest && info.nextId && info.nextId !== navLastNext) {
      navReroute = true;
      navRerouteSig = null;
    }
  }

  function hideHomeGlass() {
    if (last.homePipShown !== false) {
      last.homePipShown = false;
      homePip.classList.add('is-hidden');
    }
    if (last.homeChevShown !== false) {
      last.homeChevShown = false;
      homeChev.classList.add('is-hidden');
    }
  }

  function applyYield(node, key, on) {
    const v = !!on;
    if (last[key] === v) return;
    last[key] = v;
    if (node) node.classList.toggle('rw-yield', v);
  }

  function applyChartYield(slot, on) {
    const v = !!on;
    if (!slot || slot.yield === v) return;
    slot.yield = v;
    if (slot.label) slot.label.classList.toggle('rw-yield', v);
  }

  let textAccum = TEXT_UPDATE_INTERVAL; // refresh text on first frame
  let selfHitFlashUntil = 0;
  let selfHitFlashAft = false;
  let vignetteMode = '';
  let vignetteUntil = 0;
  let lastVignette = '';
  let reticleHitMode = '';
  let reticleHitUntil = 0;
  let lastReticleHit = '';

  function pushToast(text, cls, keyOverride) {
    if (!text) return;
    const now = ctx.elapsed;
    const key = typeof keyOverride === 'string' && keyOverride ? keyOverride : (cls + '|' + text);
    for (const s of toastSlots) {
      if (s.until > now && s.key === key) {
        s.until = now + TOAST_LIFETIME;
        toastLingerRecord(toastLinger, key, now);
        return;
      }
    }
    if (toastLingerHides(toastLinger, key, now)) return;
    let slot = null;
    for (let i = 0; i < TOAST_SLOTS; i++) {
      const s = toastSlots[(toastCursor + i) % TOAST_SLOTS];
      if (s.until <= now) { slot = s; toastCursor = (toastCursor + i + 1) % TOAST_SLOTS; break; }
    }
    if (!slot) { // all busy: overwrite the one expiring soonest
      slot = toastSlots[0];
      for (const s of toastSlots) if (s.until < slot.until) slot = s;
    }
    slot.key = key;
    slot.until = now + TOAST_LIFETIME;
    slot.el.setAttribute('aria-hidden', 'false');
    slot.el.textContent = text;
    slot.el.className = 'rw-toast show ' + cls;
    toastLingerRecord(toastLinger, key, now);
  }

  return {
    update(dt) {
      const cam = ctx.camera;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cx = vw * 0.5;
      const cy = vh * 0.5;

      // --- consume this frame's events → toasts (hud runs last; queue is
      // cleared by main.js right after us) ---
      const nowReal = ctx.elapsed;
      mem.frameLines.length = 0; // per-frame clue/landmark dedupe scratch
      const evs = ctx.events;
      for (let i = 0; i < evs.length; i++) {
        const ev = evs[i];
        considerNavEvent(ev);
        if (ev.type === 'playerHit') {
          selfHitFlashUntil = nowReal + 0.4;
          selfHitFlashAft = !!ev.fromAft;
          if (ev.shielded === false) {
            vignetteMode = 'hull';
            vignetteUntil = nowReal + 0.42;
          } else if (vignetteMode !== 'break' || nowReal >= vignetteUntil) {
            vignetteMode = ctx.player && ctx.player.screen <= 0 ? 'shell' : 'shield';
            vignetteUntil = nowReal + 0.30;
          }
        } else if (ev.type === 'shieldDown') {
          if (ev.player === true) {
            vignetteMode = 'break';
            vignetteUntil = nowReal + 0.48;
          } else if (ev.actor === 'npc') {
            reticleHitMode = 'hit-break';
            reticleHitUntil = nowReal + 0.24;
          }
        } else if (ev.type === 'npcHit' && ev.attackerId === 'player') {
          if (reticleHitMode !== 'hit-break' || nowReal >= reticleHitUntil) {
            const st = ev.ship?.state;
            const shieldedNow = !!(st && (st.screen > 0 || st.shell > 0));
            reticleHitMode = shieldedNow ? 'hit-shield' : 'hit-hull';
            reticleHitUntil = nowReal + (shieldedNow ? 0.16 : 0.18);
          }
        }
        const t = toastForEvent(ev, ctx, mem);
        if (t) pushToast(t.text, t.cls, t.key);
      }
      // Update screen-edge hit vignette & reticle hit-confirm classes (DOM writes on change only)
      const activeVig = (!ctx.flags.docked && nowReal < vignetteUntil) ? vignetteMode : '';
      if (activeVig !== lastVignette) {
        lastVignette = activeVig;
        hitVignette.className = activeVig ? ('rw-hit-vignette is-' + activeVig) : 'rw-hit-vignette';
      }
      const activeRetHit = (!ctx.flags.docked && nowReal < reticleHitUntil) ? reticleHitMode : '';
      if (activeRetHit !== lastReticleHit) {
        if (lastReticleHit) reticle.classList.remove(lastReticleHit);
        if (activeRetHit) reticle.classList.add(activeRetHit);
        lastReticleHit = activeRetHit;
      }
      // expire toasts
      for (const s of toastSlots) {
        if (s.until > 0 && nowReal > s.until) {
          s.until = 0;
          s.el.classList.remove('show');
          s.el.setAttribute('aria-hidden', 'true');
        }
      }

      // --- wave 2: arrival banner. Frozen jump flow delivers 'systemLoaded'
      // to consumers via lastEvents (the previous frame's queue) ---
      const prevEvs = ctx.lastEvents;
      for (let i = 0; i < prevEvs.length; i++) {
        const e = prevEvs[i];
        considerNavEvent(e);
        if (e.type !== 'systemLoaded') continue;
        const def = SYSTEMS[e.to];
        const fac = def && FACTIONS[def.faction];
        bannerName.textContent = def ? def.name : String(e.to ?? '—');
        bannerSub.textContent = fac ? fac.name + ' space' : '';
        bannerSub.style.display = fac ? '' : 'none';
        bannerUntil = nowReal + TOAST_LIFETIME;
        banner.classList.add('show');
      }
      if (bannerUntil > 0 && nowReal > bannerUntil) {
        bannerUntil = 0;
        banner.classList.remove('show');
      }

      // --- wave 2: jump charge indicator (bar tracks ctx.gate.progress 0→1) ---
      const jumping = !!ctx.gate.jumping;
      if (jumping !== last.jumpShown) {
        last.jumpShown = jumping;
        jumpBox.classList.toggle('is-hidden', !jumping);
      }
      if (jumping) {
        const destId = ctx.gate.destination;
        if (destId !== last.jumpDest) {
          last.jumpDest = destId;
          const destDef = SYSTEMS[destId];
          jumpLabel.textContent = 'JUMP — ' + (destDef ? destDef.name : String(destId ?? ''));
        }
        const jp = Math.round(Math.max(0, Math.min(1, ctx.gate.progress || 0)) * 100);
        if (jp !== last.jumpPct) {
          last.jumpPct = jp;
          jumpFill.style.width = jp + '%';
        }
      }

      // --- reticle: drifts from center with the mouse (reticleScreen is a
      // pixel offset from screen center); centered in first-person (§5.4) ---
      const fp = !!ctx.flags.firstPerson;
      const rs = ctx.targets.reticleScreen;
      let rx = fp ? 0 : rs.x;
      let ry = fp ? 0 : rs.y;
      const mx = cx - 44, my = cy - 44; // keep the 80 px hub on glass
      if (rx > mx) rx = mx; else if (rx < -mx) rx = -mx;
      if (ry > my) ry = my; else if (ry < -my) ry = -my;
      if (rx !== last.retX || ry !== last.retY) {
        last.retX = rx; last.retY = ry;
        reticle.style.transform = 'translate3d(' + (cx + rx) + 'px,' + (cy + ry) + 'px,0)';
      }
      if (fp !== last.fp) {
        last.fp = fp;
        root.classList.toggle('first-person', fp);
      }

      // --- target bracket / lead / edge arrow (positions every frame) ---
      const target = ctx.targets.current;
      const kind = allowedLockKind(target);
      const rockOk = isRockLock(ctx, target);
      const isShipLock = !!(target && !kind && (target.state || target.object));
      const lockOk = !!(isShipLock || rockOk || kind);
      const targetPos = lockOk ? (target.object ? target.object.position : target.position) : null;
      const targetDead = target && target.state && target.state.destroyed;
      const shipObj = ctx.ship.object;
      const fromPos = shipObj ? shipObj.position : cam.position;

      // Target combat rail: live ship only. Hide for no target, destroyed,
      // or asteroid (rocks keep the bracket ore readout, never ship vitals).
      const shipTgt = !!(isShipLock && target && target.state && !target.state.destroyed && targetPos);
      if (shipTgt !== last.targetRail) {
        last.targetRail = shipTgt;
        tgtRail.classList.toggle('is-hidden', !shipTgt);
        if (!shipTgt) {
          last.railName = '';
          last.railDist = -1;
          last.railClos = '';
          last.railSubsysPart = undefined;
          last.railSubsysTagsKey = '';
          tgtEngine.row.classList.remove('is-part');
          delete tgtEngine.row.dataset.part;
          tgtEngine.labelEl.textContent = 'ENGINE';
          tgtSubsysTags.classList.add('is-hidden');
          for (let ti = 0; ti < tgtSubsysTagEls.length; ti++) {
            tgtSubsysTagEls[ti].classList.add('is-hidden');
          }
          applyTgtClassKeyAttr(tgtRail, last, '');
        } else {
          textAccum = TEXT_UPDATE_INTERVAL;
          applyTgtClassKeyAttr(tgtRail, last, lockClassToken(target));
        }
      }

      if (!targetPos || targetDead) {
        if (last.bracketShown !== false) { last.bracketShown = false; bracket.classList.add('is-hidden'); }
        if (last.leadShown !== false) { last.leadShown = false; lead.classList.add('is-hidden'); }
        if (last.arrowShown !== false) { last.arrowShown = false; edgeArrow.classList.add('is-hidden'); }
        lastTargetRef = null;
        haveTargetVel = false;
        targetDistNow = 0;
        targetSpeedNow = 0;
        targetClosNow = 0;
        ctx.targets.aim = null;
      } else {
        // estimate target velocity from position deltas (works for live ships;
        // asteroids sit still so their pip hides itself)
        if (target !== lastTargetRef) {
          lastTargetRef = target;
          lastTargetPos.copy(targetPos);
          targetVel.set(0, 0, 0);
          haveTargetVel = false;
        } else if (dt > 0) {
          // clamp dt so a hiccup frame can't blow up (or zero out) the estimate
          const vdt = Math.min(dt, 0.1);
          velInst.copy(targetPos).sub(lastTargetPos).divideScalar(vdt);
          targetVel.lerp(velInst, Math.min(1, vdt * 8));
          lastTargetPos.copy(targetPos);
          haveTargetVel = true;
        }

        const dist = fromPos.distanceTo(targetPos);
        targetDistNow = dist;
        targetSpeedNow = shipTgt ? targetVel.length() : 0;
        const shipVel = ctx.ship.velocity;
        if (shipTgt && shipVel && haveTargetVel) {
          relVel.copy(targetVel).sub(shipVel);
          targetClosNow = losCloseRate(fromPos, targetPos, relVel);
        } else {
          targetClosNow = 0;
        }
        proj.copy(targetPos).project(cam);
        let ndcX = proj.x, ndcY = proj.y;
        const behind = proj.z > 1;
        if (behind) { ndcX = -ndcX; ndcY = -ndcY; }
        const onScreen = !behind && ndcX >= -0.95 && ndcX <= 0.95 && ndcY >= -0.92 && ndcY <= 0.92;

        // Agent v2 aim digest: the same player-visible bracket/lead geometry
        // the HUD draws this frame, plus ship-local unit bearings (x right,
        // y up, nose is -z). hud.js is the sole writer (ctx.js contract).
        const aimDigest = {
          targetId: shipTgt ? target.id : null,
          system: ctx.world.currentSystem,
          t: ctx.world.time,
          weaponGroup: ctx.input.weaponGroup,
          onScreen,
          behind,
          nx: ndcX,
          ny: ndcY,
          edge: null,
          lead: null,
          leadBearing: null,
          bearing: null,
          dist,
          closing: targetClosNow,
          speed: targetSpeedNow,
        };
        if (shipObj && shipObj.quaternion) {
          aimInv.copy(shipObj.quaternion).invert();
          aimVec.copy(targetPos).sub(shipObj.position);
          if (aimVec.lengthSq() > 1e-8) {
            aimVec.normalize().applyQuaternion(aimInv);
            aimDigest.bearing = [aimVec.x, aimVec.y, aimVec.z];
          }
        }

        if (onScreen) {
          if (last.bracketShown !== true) { last.bracketShown = true; bracket.classList.remove('is-hidden'); }
          if (last.arrowShown !== false) { last.arrowShown = false; edgeArrow.classList.add('is-hidden'); }
          const bxs = Math.round((ndcX * 0.5 + 0.5) * vw);
          const bys = Math.round((-ndcY * 0.5 + 0.5) * vh);
          if (bxs !== last.bx || bys !== last.by) {
            last.bx = bxs; last.by = bys;
            bracket.style.transform = 'translate3d(' + bxs + 'px,' + bys + 'px,0)';
          }

          // Lead reticle: primary weapon TOF in active fire group. Beams/mining hide.
          let wSpeed = 0;
          const fitRowLead = mountedRowForFit(ctx);
          if (fitRowLead && fitRowLead.fit) {
            const pMod = primaryGroupModule(ctx);
            if (pMod) {
              wSpeed = (pMod.beam === true || pMod.family === 'mining' || pMod.family === 'tractor' || pMod.family === 'mine')
                ? 0 : (pMod.speed ?? 0);
            } else if ((ctx.input.weaponGroup | 0) === 5 && psionicCatalogOk() && canFirePsionic(ctx)) {
              wSpeed = WEAPONS.psionic.speed ?? 0;
            }
          } else {
            const wKeyLead = hudWeaponKey(ctx);
            const wLead = WEAPONS[wKeyLead];
            wSpeed = wKeyLead === 'mining' ? 0 : (wLead?.speed ?? 0);
            if (wKeyLead === 'psionic' && !canFirePsionic(ctx)) wSpeed = 0;
          }
          const snsOutLead = subsystemStatus(ctx.player, 'sensors') === 'out';
          const showLead = !snsOutLead && shipTgt && wSpeed > 0;
          if (showLead) {
            // Issue #487: bolts fly at world speed wSpeed without inheriting ship
            // velocity, so the HUD lead pip & aimDigest.leadBearing solve the
            // world-frame intercept from targetVel alone.
            leadWorld.copy(targetPos);
            if (targetVel.length() > LEAD_MIN_SPEED) {
              const originPos = shipObj ? shipObj.position : cam.position;
              const tof = worldInterceptTime(originPos, targetPos, targetVel, wSpeed);
              leadWorld.addScaledVector(targetVel, tof);
            }
            leadProj.copy(leadWorld).project(cam);
            if (leadProj.z < 1 && Math.abs(leadProj.x) <= 1 && Math.abs(leadProj.y) <= 1) {
              if (last.leadShown !== true) { last.leadShown = true; lead.classList.remove('is-hidden'); }
              last.leadX = (leadProj.x * 0.5 + 0.5) * vw;
              last.leadY = (-leadProj.y * 0.5 + 0.5) * vh;
              lead.style.transform = 'translate3d(' + last.leadX + 'px,' + last.leadY + 'px,0)';

              aimDigest.lead = { nx: leadProj.x, ny: leadProj.y };
              if (shipObj && shipObj.quaternion) {
                aimVec.copy(leadWorld).sub(shipObj.position);
                if (aimVec.lengthSq() > 1e-8) {
                  aimVec.normalize().applyQuaternion(aimInv);
                  aimDigest.leadBearing = [aimVec.x, aimVec.y, aimVec.z];
                }
              }
            } else if (last.leadShown !== false) {
              last.leadShown = false; lead.classList.add('is-hidden');
            }
          } else if (last.leadShown !== false) {
            last.leadShown = false; lead.classList.add('is-hidden');
          }
        } else {
          // off-screen: edge arrow pointing toward the target
          if (last.bracketShown !== false) { last.bracketShown = false; bracket.classList.add('is-hidden'); }
          if (last.leadShown !== false) { last.leadShown = false; lead.classList.add('is-hidden'); }
          const lockPark = !!(ctx.flags.docked || (ctx.gate && ctx.gate.jumping));
          if (lockPark) {
            if (last.arrowShown !== false) { last.arrowShown = false; edgeArrow.classList.add('is-hidden'); }
          } else {
            if (last.arrowShown !== true) { last.arrowShown = true; edgeArrow.classList.remove('is-hidden'); }
            const dirX = ndcX * cx;
            const dirY = -ndcY * cy;
            const ax = Math.abs(dirX), ay = Math.abs(dirY);
            let s = Infinity;
            if (ax > 1e-4) s = (cx - EDGE_MARGIN) / ax;
            if (ay > 1e-4) s = Math.min(s, (cy - EDGE_MARGIN) / ay);
            if (!Number.isFinite(s)) s = 1;
            const px = cx + dirX * s;
            const py = cy + dirY * s;
            const ang = Math.atan2(dirY, dirX) + Math.PI / 2; // glyph points up at 0
            edgeArrow.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0) rotate(' + ang + 'rad)';
            {
              const edgeLen = Math.hypot(dirX, dirY);
              if (edgeLen > 1e-4) aimDigest.edge = [dirX / edgeLen, dirY / edgeLen];
            }
          }
        }
        ctx.targets.aim = aimDigest;
      }

      if (last.family === 'bio') {
        const combatHair = root.classList.contains('in-combat');
        const hx = cx + rx;
        const hy = cy + ry;
        const okH = vw > 0 && vh > 0;
        hairBoxForRail('self', vw, vh, selfSize.width, selfSize.height, combatHair, selfHairBox);
        hairBoxForRail('tgt', vw, vh, tgtSize.width, tgtSize.height, combatHair, tgtHairBox);
        const hideSelf = !okH || agezHairOff(hx, hy, last.leadShown === true, last.leadX, last.leadY, selfHairBox);
        const hideTgt = !okH || agezHairOff(hx, hy, last.leadShown === true, last.leadX, last.leadY, tgtHairBox);
        if (hideSelf !== last.selfHairOff) {
          last.selfHairOff = hideSelf;
          selfRail.classList.toggle('rw-hair-off', hideSelf);
        }
        if (hideTgt !== last.tgtHairOff) {
          last.tgtHairOff = hideTgt;
          tgtRail.classList.toggle('rw-hair-off', hideTgt);
        }
      }

      // Range pop (Wave D + Phase 3): active fire group primary weapon envelope.
      {
        let range = 0;
        const fitRowR = mountedRowForFit(ctx);
        if (fitRowR && fitRowR.fit) {
          const pModR = primaryGroupModule(ctx);
          if (pModR) range = pModR.range ?? 0;
          else if ((ctx.input.weaponGroup | 0) === 5 && psionicCatalogOk() && canFirePsionic(ctx)) {
            range = WEAPONS.psionic.range ?? 0;
          }
        } else {
          const wKeyR = hudWeaponKey(ctx);
          range = wKeyR === 'mining'
            ? miningLaserFor(ctx.world.miningLaser).range
            : (WEAPONS[wKeyR]?.range ?? 0);
          if (wKeyR === 'psionic' && !canFirePsionic(ctx)) range = 0;
        }
        const inRange = !!(shipTgt && range > 0 && targetDistNow <= range);
        if (inRange !== last.inRange) {
          last.inRange = inRange;
          reticle.classList.toggle('in-range', inRange);
          if (inRange) emitFamilyTick('mech', 'hudMechRange', {});
        }
      }

      // Facing glance (Wave C). No lock → both self ends dim.
      {
        const flashing = ctx.elapsed < selfHitFlashUntil;
        if (!shipTgt || !shipObj || !targetPos) {
          selfFacing.set(flashing ? (selfHitFlashAft ? 'flash-aft' : 'flash-fore') : 'dim');
          tgtFacing.set('dim');
        } else {
          playerFwd.set(0, 0, -1).applyQuaternion(shipObj.quaternion);
          toLock.copy(targetPos).sub(shipObj.position);
          let selfMode = playerFwd.dot(toLock) >= 0 ? 'fore' : 'aft';
          if (flashing) selfMode = selfHitFlashAft ? 'flash-aft' : 'flash-fore';
          selfFacing.set(selfMode);
          if (target.object?.quaternion) {
            lockFwd.set(0, 0, -1).applyQuaternion(target.object.quaternion);
            toLock.copy(shipObj.position).sub(target.object.position);
            tgtFacing.set(lockFwd.dot(toLock) >= 0 ? 'fore' : 'aft');
          } else {
            tgtFacing.set('dim');
          }
        }
      }

      // Wave F contacts: scanner-gated bottom arc. Core ships keep DIST /
      // edge / lead / MATCH. Hide while docked or jumping. No reticle ring.
      {
        const fitHud = resolveMountedFit(ctx);
        const scanner = contactsScanner(ctx.world.scanner);
        const snsArcStatus = subsystemStatus(ctx.player, 'sensors');
        const showArc = snsArcStatus !== 'out' && contactsGate(scanner, ctx.flags.docked, jumping) && !!shipObj;
        if (showArc !== last.contactsShown) {
          last.contactsShown = showArc;
          contacts.classList.toggle('is-hidden', !showArc);
        }
        if (!showArc) {
          if (seenHostiles.size) seenHostiles.clear();
          for (let i = 0; i < CONTACT_SLOTS; i++) {
            const s = contactSlots[i];
            if (s.shown) {
              s.shown = false;
              s.pip.classList.add('is-hidden');
            }
            s.shipId = '';
            s.haveLast = false;
          }
        } else {
          const lockMult = fitHud && Number.isFinite(fitHud.lockRangeMult) && fitHud.lockRangeMult > 0 ? fitHud.lockRangeMult : 1;
          const snsRangeMult = snsArcStatus === 'dmg' ? 0.6 : 1;
          const range = (scanner >= 2 ? U.ENCOUNTER_BUBBLE * 2 : U.ENCOUNTER_BUBBLE) * lockMult * snsRangeMult;
          const cap = scanner >= 2 ? CONTACT_SLOTS : CONTACT_MK1_CAP;
          const lockObj = shipTgt && target ? (target.object || null) : null;
          let nCand = 0;
          const list = ctx.ships;
          if (list) {
            for (let i = 0; i < list.length && nCand < CONTACT_CANDIDATES; i++) {
              const live = list[i];
              const obj = live && live.object;
              if (!obj || obj === shipObj) continue;
              if (live.state && live.state.destroyed) continue;
              const dist = shipObj.position.distanceTo(obj.position);
              if (dist > range) continue;
              const row = contactCand[nCand++];
              row.ship = live;
              row.dist = dist;
              row.hostile = !!(live.ai && live.ai.intent);
              row.isLock = !!(lockObj && obj === lockObj);
              row.isContract = !!(live.record && isActiveContractTargetRecord(ctx, live.record));
            }
          }
          for (let a = 1; a < nCand; a++) {
            const row = contactCand[a];
            let b = a;
            while (b > 0) {
              const prev = contactCand[b - 1];
              const worse = row.isLock !== prev.isLock ? !row.isLock
                : row.isContract !== prev.isContract ? !row.isContract
                : row.hostile !== prev.hostile ? !row.hostile
                : row.dist >= prev.dist;
              if (worse) break;
              contactCand[b] = prev;
              b--;
            }
            contactCand[b] = row;
          }
          const take = nCand < cap ? nCand : cap;
          stillHostiles.clear();
          playerFwd.set(0, 0, -1).applyQuaternion(shipObj.quaternion);
          contactRight.set(1, 0, 0).applyQuaternion(shipObj.quaternion);
          const nowT = ctx.elapsed;
          for (let i = 0; i < take; i++) {
            const row = contactCand[i];
            const live = row.ship;
            const obj = live.object;
            const id = live.id || (live.record && live.record.id) || ('i' + i);
            const slot = contactSlots[i];
            const kind = contactKind(row.hostile, row.isLock);
            if (slot.shown !== true) {
              slot.shown = true;
              slot.pip.classList.remove('is-hidden');
            }
            contactRel.copy(obj.position).sub(shipObj.position);
            const side = contactRel.dot(contactRight);
            const fwd = contactRel.dot(playerFwd);
            const yaw = Math.atan2(side, fwd);
            if (last.family === 'mech') {
              const horiz = Math.hypot(side, fwd);
              const frac = range > 1 ? Math.min(1, horiz / range) : 0;
              const rx = horiz > 1e-4 ? (side / horiz) * frac : 0;
              const rz = horiz > 1e-4 ? (-fwd / horiz) * frac : 0;
              _arcPt.x = 200 + rx * 96;
              _arcPt.y = 42 + rz * 31;
            } else {
              const u = contactYawToU(yaw);
              const elev = Math.max(-1, Math.min(1, contactRel.y / 40));
              contactArcPoint(u, elev, _arcPt);
            }
            slot.pip.style.transform = 'translate3d(' + _arcPt.x + 'px,' + _arcPt.y + 'px,0)';
            const aft = Math.abs(yaw) > Math.PI * 0.5;
            const far = !!(ctx.flags.combat && !row.hostile && !row.isLock && !row.isContract && row.dist > range * 0.45);
            if (slot.kind !== kind) {
              slot.kind = kind;
              slot.aft = aft;
              slot.far = far;
              slot.pip.className = 'rw-contact-pip is-' + kind + (aft ? ' is-aft' : '') + (far ? ' is-far' : '');
            } else {
              if (aft !== slot.aft) {
                slot.aft = aft;
                slot.pip.classList.toggle('is-aft', aft);
              }
              if (far !== slot.far) {
                slot.far = far;
                slot.pip.classList.toggle('is-far', far);
              }
            }
            let closeState = '';
            if (row.isLock && scanner >= 2) {
              if (slot.shipId === id && slot.haveLast && dt > 0 && dt < 0.2) {
                contactVel.set(obj.position.x - slot.lastX, obj.position.y - slot.lastY, obj.position.z - slot.lastZ);
                contactVel.divideScalar(dt);
                if (ctx.ship.velocity) contactVel.sub(ctx.ship.velocity);
                const along = contactRel.lengthSq() > 1e-4
                  ? contactVel.dot(contactRel) / Math.sqrt(contactRel.lengthSq())
                  : 0;
                if (along < -CONTACT_CLOSE_FLOOR) closeState = 'in';
                else if (along > CONTACT_CLOSE_FLOOR) closeState = 'out';
              }
            }
            if (closeState !== slot.closeState) {
              slot.closeState = closeState;
              slot.close.classList.toggle('is-hidden', !closeState);
              slot.close.textContent = closeState === 'in' ? '«' : closeState === 'out' ? '»' : '';
            }
            slot.lastX = obj.position.x;
            slot.lastY = obj.position.y;
            slot.lastZ = obj.position.z;
            slot.haveLast = true;
            if (row.hostile) {
              stillHostiles.add(id);
              if (!seenHostiles.has(id)) {
                seenHostiles.add(id);
                slot.pulseUntil = nowT + CONTACT_PULSE;
                if (scanner >= 1 && !(ctx.settings && ctx.settings.reducedMotion)) {
                  const fam = hudFamily(ctx);
                  if (fam === 'mech') ctx.emit('hudMechContact', { id });
                  else if (fam === 'bio' && nowT - lastHostileEnterAt >= 0.5) {
                    lastHostileEnterAt = nowT;
                    ctx.emit('hostileEnter', { id });
                  }
                }
              }
            }
            const pulsing = slot.pulseUntil > nowT;
            slot.pip.classList.toggle('is-enter', pulsing);
            if (!pulsing && slot.pulseUntil) slot.pulseUntil = 0;
            slot.shipId = id;
          }
          for (const id of seenHostiles) {
            if (!stillHostiles.has(id)) seenHostiles.delete(id);
          }
          for (let i = take; i < CONTACT_SLOTS; i++) {
            const s = contactSlots[i];
            if (s.shown) {
              s.shown = false;
              s.pip.classList.add('is-hidden');
            }
            s.shipId = '';
            s.haveLast = false;
            s.pulseUntil = 0;
          }
        }
      }

      // --- wave 15: charted landmark markers (positions every frame) ---
      // mystery is read FRESH each frame — save.js swaps the record on
      // restore (landmarks.js identity-watch discipline); ?? guards cover old
      // saves with no mystery record. A landmark already witnessed
      // (mystery.visited) no longer needs its mark; docking hides them all
      // (station screen is up — these are flight instruments).
      const mystery = ctx.world.mystery;
      const charted = mystery?.charted ?? EMPTY_LIST;
      const unvisited = mystery?.visited ?? EMPTY_LIST;
      const curLandmarks = SYSTEMS[ctx.world.currentSystem]?.landmarks ?? EMPTY_LIST;
      const recoveryJobs = ctx.world.jobs ?? EMPTY_LIST;
      const warTargets = !ctx.flags.docked && !jumping ? collectWarQuarryMarkers(ctx) : EMPTY_LIST;
      const lockedRecId = isShipLock && target && target.record && typeof target.record.id === 'string'
        ? target.record.id : '';
      let cmSlot = 0;
      const placeChartSlot = (s, isRecovery, isWarTarget, isWaypoint = false) => {
        s.dist = fromPos.distanceTo(chartProj);
        chartProj.project(cam);
        let mdx = chartProj.x, mdy = chartProj.y;
        const behind = chartProj.z > 1;
        if (behind) { mdx = -mdx; mdy = -mdy; }
        const onGlass = !behind && mdx >= -0.92 && mdx <= 0.92 && mdy >= -0.88 && mdy <= 0.88;
        let mpx;
        let mpy;
        let ang = 0;
        if (onGlass) {
          mpx = (mdx * 0.5 + 0.5) * vw;
          mpy = (-mdy * 0.5 + 0.5) * vh;
          if (mpx < EDGE_MARGIN) mpx = EDGE_MARGIN; else if (mpx > vw - EDGE_MARGIN) mpx = vw - EDGE_MARGIN;
          if (mpy < EDGE_MARGIN) mpy = EDGE_MARGIN; else if (mpy > vh - EDGE_MARGIN) mpy = vh - EDGE_MARGIN;
        } else {
          let dirX = mdx * cx;
          let dirY = -mdy * cy;
          if (Math.hypot(dirX, dirY) < 1e-4) {
            dirX = 0;
            dirY = -1;
          }
          const ax = Math.abs(dirX), ay = Math.abs(dirY);
          let scale = Infinity;
          if (ax > 1e-4) scale = (cx - EDGE_MARGIN) / ax;
          if (ay > 1e-4) scale = Math.min(scale, (cy - EDGE_MARGIN) / ay);
          if (!Number.isFinite(scale)) scale = 1;
          mpx = cx + dirX * scale;
          mpy = cy + dirY * scale;
          ang = Math.atan2(dirY, dirX) + Math.PI / 2;
        }
        const mrx = Math.round(mpx), mry = Math.round(mpy);
        if (mrx !== s.x || mry !== s.y) {
          s.x = mrx; s.y = mry;
          s.box.style.transform = 'translate3d(' + mrx + 'px,' + mry + 'px,0)';
        }
        const offScreen = !onGlass;
        const edgeRight = (isRecovery || isWarTarget || isWaypoint) && mrx > vw * 0.62;
        if (s.isRecovery !== isRecovery) {
          s.isRecovery = isRecovery;
          s.box.classList.toggle('is-recovery', isRecovery);
        }
        if (s.isWarTarget !== isWarTarget) {
          s.isWarTarget = isWarTarget;
          s.box.classList.toggle('is-war-target', isWarTarget);
        }
        if (s.isWaypoint !== isWaypoint) {
          s.isWaypoint = isWaypoint;
          s.box.classList.toggle('is-waypoint', isWaypoint);
        }
        if (s.offScreen !== offScreen) {
          s.offScreen = offScreen;
          s.box.classList.toggle('is-offscreen', offScreen);
        }
        if (s.edgeRight !== edgeRight) {
          s.edgeRight = edgeRight;
          s.box.classList.toggle('is-edge-right', edgeRight);
        }
        const showArrow = (isRecovery || isWarTarget || isWaypoint) && offScreen;
        s.arrow.classList.toggle('is-hidden', !showArrow);
        if (showArrow) {
          const qAng = Math.round(ang * 1000) / 1000;
          if (qAng !== s.arrowAng) {
            s.arrowAng = qAng;
            s.arrow.style.transform = 'rotate(' + qAng + 'rad)';
          }
        }
        if (s.shown !== true) { s.shown = true; s.box.classList.remove('is-hidden'); }
      };
      if (ctx.flags.docked) {
        const dockedWp = getActiveWaypoint(ctx);
        if (dockedWp && dockedWp.kind === 'station') clearWaypoint(ctx, true);
      }
      if (!ctx.flags.docked) {
        for (let i = 0; i < curLandmarks.length + recoveryJobs.length && cmSlot < CHARTMARK_SLOTS; i++) {
          const lm = curLandmarks[i];
          const job = recoveryJobs[i - curLandmarks.length];
          const pod = job && job.kind === 'recovery' && job.state === 'accepted' && !job.collected
            && job.originSystem === ctx.world.currentSystem && ctx.world.time < job.deadline
            ? recoveryPod(ctx, job) : null;
          if (lm ? ((charted.indexOf(lm.id) === -1 && !hasSurveyMarker(ctx, lm))
            || unvisited.indexOf(lm.id) !== -1) : !pod) continue;
          const s = chartSlots[cmSlot++];
          const isRecovery = !lm && !!pod;
          s.lmId = lm ? lm.id : job.id;
          s.lmName = lm ? lm.name : 'Recovery pod';
          s.deadline = isRecovery && Number.isFinite(job.deadline) ? job.deadline : NaN;
          if (lm) chartProj.fromArray(lm.position);
          else chartProj.copy(pod.mesh.position);
          placeChartSlot(s, isRecovery, false, false);
        }
        // Issue #505: accepted war-contract quarries in the current system get
        // a persistent flight marker (on-screen diamond + off-screen directional
        // arrow) whenever not already locked by the target bracket.
        for (let i = 0; i < warTargets.length && cmSlot < CHARTMARK_SLOTS; i++) {
          const wm = warTargets[i];
          if (!wm || (lockedRecId && wm.recordId === lockedRecId)) continue;
          const s = chartSlots[cmSlot++];
          s.lmId = 'war:' + wm.recordId;
          s.lmName = 'TARGET · ' + stripHudText(wm.name);
          s.deadline = Number.isFinite(wm.deadline) ? wm.deadline : NaN;
          chartProj.set(wm.x, wm.y, wm.z);
          placeChartSlot(s, false, true, false);
        }
        // Player-selected System Map waypoint: live 3D diamond + edge arrow.
        const activeWp = !jumping ? getActiveWaypoint(ctx) : null;
        if (activeWp && cmSlot < CHARTMARK_SLOTS) {
          chartProj.set(activeWp.x, activeWp.y, activeWp.z);
          const wpDist = fromPos.distanceTo(chartProj);
          const wpApFlying = waypointAutopilotActive(ctx);
          if (!wpApFlying && !ctx.flags.chartOpen && activeWp.kind !== 'station' && wpDist <= activeWp.arrivalRadius) {
            clearWaypoint(ctx, true);
            ctx.emit('commLine', { text: 'Arrived at ' + activeWp.label + '.' });
          } else {
            const s = chartSlots[cmSlot++];
            s.lmId = 'wpt:' + activeWp.system + ':' + activeWp.x + ':' + activeWp.z + ':' + activeWp.label;
            s.lmName = 'WPT · ' + stripHudText(activeWp.label);
            s.deadline = NaN;
            placeChartSlot(s, false, false, true);
          }
        }
      }
      for (let i = cmSlot; i < CHARTMARK_SLOTS; i++) {
        const s = chartSlots[i];
        if (s.shown !== false) { s.shown = false; s.box.classList.add('is-hidden'); }
        if (s.isRecovery) { s.isRecovery = false; s.box.classList.remove('is-recovery'); }
        if (s.isWarTarget) { s.isWarTarget = false; s.box.classList.remove('is-war-target'); }
        if (s.isWaypoint) { s.isWaypoint = false; s.box.classList.remove('is-waypoint'); }
        if (s.offScreen) { s.offScreen = false; s.box.classList.remove('is-offscreen'); }
        if (s.edgeRight) { s.edgeRight = false; s.box.classList.remove('is-edge-right'); }
        s.arrow.classList.add('is-hidden');
        s.lmId = '';
        s.deadline = NaN;
      }

      // NAV-02: re-read world.nav every frame (restore has no systemLoaded).
      const navInfo = readNavGuidance(ctx);
      const navPark = !!(ctx.flags.docked || (ctx.gate && ctx.gate.jumping));
      if (navInfo.kind !== 'arrived') navArrivedWritten = false;
      if (navInfo.kind === 'omit') {
        navLastNext = '';
        navLastDest = '';
      }
      const navReadoutOn = !navPark && (
        navInfo.kind === 'plotted'
        || navInfo.kind === 'blocked'
        || navInfo.kind === 'dest-only'
        || (navInfo.kind === 'arrived' && !navArrivedWritten)
      );
      if (navReadoutOn !== last.navShown) {
        last.navShown = navReadoutOn;
        navReadout.classList.toggle('is-hidden', !navReadoutOn);
      }
      const navMark = !navPark && navInfo.kind === 'plotted' && !!navInfo.pos;
      navHavePos = navMark;
      if (navMark) {
        navProj.set(navInfo.pos.x, navInfo.pos.y, navInfo.pos.z);
        navDistNow = fromPos.distanceTo(navProj);
      } else {
        navDistNow = 0;
      }
      navGuide.update(navInfo, navMark, !!(ctx.settings && ctx.settings.reducedMotion), dt);

      if (!navMark) {
        if (last.cueShown !== false) {
          last.cueShown = false;
          gateCue.classList.add('is-hidden');
        }
      } else {
        navProj.project(cam);
        let ndx = navProj.x, ndy = navProj.y;
        const behindNav = navProj.z > 1;
        if (behindNav) { ndx = -ndx; ndy = -ndy; }
        const navOnGlass = !behindNav && ndx >= -0.95 && ndx <= 0.95 && ndy >= -0.92 && ndy <= 0.92;
        if (navOnGlass) {
          if (last.cueShown !== false) {
            last.cueShown = false;
            gateCue.classList.add('is-hidden');
          }
        } else {
          if (last.cueShown !== true) {
            last.cueShown = true;
            gateCue.classList.remove('is-hidden');
          }
          const dirX = ndx * cx;
          const dirY = -ndy * cy;
          const ax = Math.abs(dirX), ay = Math.abs(dirY);
          let s = Infinity;
          if (ax > 1e-4) s = (cx - EDGE_MARGIN) / ax;
          if (ay > 1e-4) s = Math.min(s, (cy - EDGE_MARGIN) / ay);
          if (!Number.isFinite(s)) s = 1;
          const px = cx + dirX * s;
          const py = cy + dirY * s;
          const ang = Math.atan2(dirY, dirX) + Math.PI / 2;
          if (px !== last.cueX || py !== last.cueY || ang !== last.cueAng) {
            last.cueX = px; last.cueY = py; last.cueAng = ang;
            gateCue.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0) rotate(' + ang + 'rad)';
          }
        }
      }

      const routeApOn = !!(ctx.world && ctx.world.nav && ctx.world.nav.autopilot === true);
      const wpApOn = waypointAutopilotActive(ctx);
      const dockApOn = !!(ctx.autopilot && ctx.autopilot.engaged === true && ctx.autopilot.mode === 'dock');
      const apOnFrame = routeApOn || wpApOn || dockApOn;
      if (apOnFrame !== last.apShown) {
        last.apShown = apOnFrame;
        apChip.classList.toggle('is-hidden', !apOnFrame);
      }

      const amOnFrame = !!(ctx.automine && ctx.automine.engaged);
      const amInstalled = hasAutomineInstalled(ctx);
      const amFl = ctx.flags || {};
      const amBlockedUi = !!(amFl.docked || (ctx.gate && ctx.gate.jumping)
        || amFl.chartOpen || amFl.berthOpen || amFl.holdOpen || amFl.hailOpen
        || ctx.titleApi?.isOpen?.() || ctx.originsApi?.isOpen?.() || ctx.deathApi?.isOpen?.());
      const amShowChip = amOnFrame || (amInstalled && !amBlockedUi);
      if (amShowChip !== last.amShown) {
        last.amShown = amShowChip;
        amChip.classList.toggle('is-hidden', !amShowChip);
      }
      if (amShowChip) {
        const amState = amOnFrame
          ? (ctx.automine.phase === 'scooping'
            ? 'SCOOPING'
            : (ctx.automine.wantMine
              ? 'CUTTING'
              : (ctx.ship?.travelState === 'engaged'
                ? 'TRAVEL DRIVE'
                : (ctx.ship?.travelState === 'spooling'
                  ? 'SPOOLING'
                  : (ctx.automine.phase === 'bypass' ? 'CLEARING STATION' : 'APPROACH')))))
          : 'STANDBY';
        if (amState !== last.amState) {
          last.amState = amState;
          amChipState.textContent = amState;
        }
        const btnLabel = amOnFrame ? 'Cancel' : 'Engage';
        if (btnLabel !== last.amBtnLabel) {
          last.amBtnLabel = btnLabel;
          amChipCancel.textContent = btnLabel;
          amChipCancel.setAttribute('aria-label', amOnFrame ? 'Cancel automine' : 'Engage automine');
        }
        const oreStatus = automineOreStatus(ctx);
        let oreSig = `${ctx.world?.currentSystem || ''}|${oreStatus.laserTier}`;
        for (let i = 0; i < oreStatus.ores.length; i++) {
          oreSig += `|${oreStatus.ores[i].count}`;
        }
        if (oreSig !== last.amOreSig) {
          last.amOreSig = oreSig;
          amOreAllOpt.textContent = `All cuttable (${oreStatus.availableOres.length} types)`;
          const roman = ['I', 'II', 'III', 'IV'];
          for (let i = 0; i < oreStatus.ores.length; i++) {
            const row = oreStatus.ores[i];
            const opt = amOreOpts[i];
            let label = row.label;
            if (!row.present) label += ' (none)';
            else if (!row.cuttable) label += ` (${row.count} · Mk ${roman[row.hardness - 1] || row.hardness} req)`;
            else label += ` (${row.count})`;
            opt.textContent = label;
          }
        }
        if (oreStatus.ore !== last.amOreVal) {
          last.amOreVal = oreStatus.ore;
          amOreSelect.value = oreStatus.ore;
        }
      }

      // Keep an unexpected handback legible after its transient comm toast.
      const dockFailed = ctx.autopilot?.mode === 'dock' && ctx.autopilot.phase === 'failed'
        && !ctx.autopilot.engaged && !ctx.flags.docked
        && ['blocked', 'impact', 'stale', 'lost-station', 'dock-refused', 'jumping'].includes(ctx.autopilot.reason);
      dockFailureChip.classList.toggle('is-hidden', !dockFailed);
      const dockFailureText = dockFailed ? DOCK_APPROACH_LINES[ctx.autopilot.reason] : '';
      if (dockFailureChip.textContent !== dockFailureText) dockFailureChip.textContent = dockFailureText;

      // Issue #163: the takeover notice clears on handoff (Escape) or release.
      let agentHelmOn = false;
      try { agentHelmOn = agentOwnsShip(ctx) === true; } catch { agentHelmOn = false; }
      if (agentHelmOn !== last.agentHelmShown) {
        last.agentHelmShown = agentHelmOn;
        agentHelmChip.classList.toggle('is-hidden', !agentHelmOn);
      }

      {
        const st = ctx.station;
        const sp = st && st.position;
        const flags = ctx.flags;
        const homePosOk = !!(sp
          && Number.isFinite(sp.x)
          && Number.isFinite(sp.y)
          && Number.isFinite(sp.z));
        homeCue = !!(homePosOk
          && flags
          && !flags.docked
          && !(ctx.gate && ctx.gate.jumping)
          && flags.hailOpen !== true
          && flags.chartOpen !== true
          && flags.berthOpen !== true
          && flags.holdOpen !== true);
        if (!homeCue) {
          homeDistNow = 0;
          hideHomeGlass();
        } else {
          homeProj.set(sp.x, sp.y, sp.z);
          homeDistNow = fromPos.distanceTo(homeProj);
          if (!Number.isFinite(homeDistNow)) {
            homeCue = false;
            homeDistNow = 0;
            hideHomeGlass();
          } else if (kind === 'station') {
            hideHomeGlass();
          } else {
            homeProj.project(cam);
            let hdx = homeProj.x, hdy = homeProj.y;
            if (!Number.isFinite(hdx) || !Number.isFinite(hdy)) {
              hideHomeGlass();
            } else {
              const behindHome = homeProj.z > 1;
              if (behindHome) { hdx = -hdx; hdy = -hdy; }
              const homeOnGlass = !behindHome
                && hdx >= -0.95 && hdx <= 0.95
                && hdy >= -0.92 && hdy <= 0.92;
              if (homeOnGlass) {
                if (last.homeChevShown !== false) {
                  last.homeChevShown = false;
                  homeChev.classList.add('is-hidden');
                }
                if (last.homePipShown !== true) {
                  last.homePipShown = true;
                  homePip.classList.remove('is-hidden');
                }
                const hpx = Math.round((hdx * 0.5 + 0.5) * vw);
                const hpy = Math.round((-hdy * 0.5 + 0.5) * vh);
                if (hpx !== last.homePipX || hpy !== last.homePipY) {
                  last.homePipX = hpx;
                  last.homePipY = hpy;
                  homePip.style.transform = 'translate3d(' + hpx + 'px,' + hpy + 'px,0)';
                }
              } else {
                if (last.homePipShown !== false) {
                  last.homePipShown = false;
                  homePip.classList.add('is-hidden');
                }
                if (last.homeChevShown !== true) {
                  last.homeChevShown = true;
                  homeChev.classList.remove('is-hidden');
                }
                const dirX = hdx * cx;
                const dirY = -hdy * cy;
                const ax = Math.abs(dirX), ay = Math.abs(dirY);
                let s = Infinity;
                if (ax > 1e-4) s = (cx - HOME_EDGE_INSET) / ax;
                if (ay > 1e-4) s = Math.min(s, (cy - HOME_EDGE_INSET) / ay);
                if (!Number.isFinite(s)) s = 1;
                const px = cx + dirX * s;
                const py = cy + dirY * s;
                const ang = Math.atan2(dirY, dirX) + Math.PI / 2;
                if (px !== last.homeChevX || py !== last.homeChevY || ang !== last.homeChevAng) {
                  last.homeChevX = px;
                  last.homeChevY = py;
                  last.homeChevAng = ang;
                  homeChev.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0) rotate(' + ang + 'rad)';
                }
              }
            }
          }
        }
      }

      // Duplicate names / RANGE+LEAD words / overlapping labels yield.
      // Never throw; never remove pooled nodes.
      try {
        const hx = cx + rx;
        const hy = cy + ry;
        const okY = vw > 0 && vh > 0 && Number.isFinite(hx) && Number.isFinite(hy);
        if (okY) {
          setAabb(hubBox, hx - 40, hy - 40, hx + 40, hy + 40);
          const brackOn = last.bracketShown === true
            && Number.isFinite(last.bx) && Number.isFinite(last.by);
          if (brackOn) setAabb(brackBox, last.bx - 30, last.by - 30, last.bx + 30, last.by + 30);
          const pathOn = last.leadShown === true
            && Number.isFinite(last.leadX) && Number.isFinite(last.leadY);
          const lx = last.leadX;
          const ly = last.leadY;
          const inCombat = !!(ctx.flags && ctx.flags.combat);
          const ts = Number.isFinite(last.textScale) && last.textScale > 0 ? last.textScale : 1;

          applyYield(tName, 'yieldName', !!shipTgt);

          const distShown = !!(shipTgt || (last.bracketShown && last.tMeta));
          setAabb(yieldBox, hx - 28, hy + 40, hx + 28, hy + 58);
          applyYield(rangeWord, 'yieldRange', distShown
            || hitsSightProtect(yieldBox, hubBox, brackOn, brackBox, pathOn, hx, hy, lx, ly));

          if (pathOn) {
            setAabb(yieldBox, lx - 22, ly + 14, lx + 22, ly + 30);
            applyYield(leadLabel, 'yieldLead', !inCombat
              || hitsSightProtect(yieldBox, hubBox, brackOn, brackBox, true, hx, hy, lx, ly));
          } else {
            applyYield(leadLabel, 'yieldLead', !inCombat);
          }

          if (last.homePipShown === true && Number.isFinite(last.homePipX) && Number.isFinite(last.homePipY)) {
            const lw = 56 * ts;
            const lh = 16 * ts;
            setAabb(yieldBox, last.homePipX + 9, last.homePipY, last.homePipX + 9 + lw, last.homePipY + lh);
            applyYield(homePipLabel, 'yieldHome',
              hitsSightProtect(yieldBox, hubBox, brackOn, brackBox, pathOn, hx, hy, lx, ly));
          } else {
            applyYield(homePipLabel, 'yieldHome', false);
          }

          for (let ci = 0; ci < CHARTMARK_SLOTS; ci++) {
            const s = chartSlots[ci];
            if (s.isRecovery || s.isWarTarget || s.isWaypoint) {
              applyChartYield(s, false);
              continue;
            }
            if (!s.shown || !Number.isFinite(s.x) || !Number.isFinite(s.y)) {
              applyChartYield(s, false);
              continue;
            }
            const lw = 96 * ts;
            const lh = 16 * ts;
            setAabb(yieldBox, s.x + 9, s.y, s.x + 9 + lw, s.y + lh);
            applyChartYield(s, hitsSightProtect(yieldBox, hubBox, brackOn, brackBox, pathOn, hx, hy, lx, ly));
          }
        }
      } catch (_yieldErr) {
        /* skip yield */
      }

      const amRockOn = !!(last.bracketShown && rockOk);
      if (amRockOn !== last.amRockShown) {
        last.amRockShown = amRockOn;
        amRockBtn.classList.toggle('is-hidden', !amRockOn);
      }
      if (amRockOn) {
        const amEngaged = !!(ctx.automine && ctx.automine.engaged);
        const rockLabel = amEngaged ? 'Cancel automine' : 'Automine';
        if (rockLabel !== last.amRockLabel) {
          last.amRockLabel = rockLabel;
          amRockBtn.textContent = rockLabel;
          amRockBtn.setAttribute('aria-label', rockLabel);
        }
        const rockDim = !amEngaged && !!amRefuseToken(ctx);
        if (rockDim !== last.amRockDim) {
          last.amRockDim = rockDim;
          amRockBtn.classList.toggle('is-dim', rockDim);
          if (rockDim) amRockBtn.setAttribute('aria-disabled', 'true');
          else amRockBtn.removeAttribute('aria-disabled');
        }
      }

      // ---------- throttled text / bars (~5 Hz, write-on-change) ----------
      textAccum += dt;
      if (textAccum < TEXT_UPDATE_INTERVAL) return;
      textAccum = 0;

      const pFam = ctx.player;
      const kindNow = pFam ? pFam.hullKind : undefined;
      const facNow = pFam ? pFam.faction : undefined;
      const overNow = sessionHudFamilyOverride();
      if (kindNow !== last.kind || facNow !== last.faction || overNow !== last.hudOverride) {
        last.kind = kindNow;
        last.faction = facNow;
        last.hudOverride = overNow;
        const family = hudFamily(ctx);
        if (family !== last.family) {
          last.family = family;
          root.dataset.family = family;
          if (family === 'bio') {
            last.selfHairOff = true;
            last.tgtHairOff = true;
            selfRail.classList.add('rw-hair-off');
            tgtRail.classList.add('rw-hair-off');
          }
        }
      }
      // Class swap does not change hullKind. Compare every 5 Hz, not inside the family if.
      applyClassKeyAttr(root, last, classKeyToken(ctx, last.family));
      applyTgtClassKeyAttr(tgtRail, last, shipTgt ? lockClassToken(target) : '');

      const camNow = ctx.flags?.camera || (ctx.flags?.firstPerson ? 'first' : 'chase');
      if (camNow !== last.camera) {
        last.camera = camNow;
        root.dataset.camera = camNow;
      }

      const tsNow = ctx.settings ? ctx.settings.textScale : 1;
      if (tsNow !== last.textScale) {
        last.textScale = tsNow;
        measureRails();
      }

      const player = ctx.player;
      const now = ctx.world.time;

      // combat fade (§13.2): resources + controls dim, combat set stays lit
      const combat = !!ctx.flags.combat;
      if (combat !== last.combat) {
        last.combat = combat;
        root.classList.toggle('in-combat', combat);
        if (combat) {
          controlsCollapsed = true;
          applyControlsCollapse();
        }
      }

      // wave 15: charted marker labels — landmark name + distance (bracket's
      // ' · N u' convention, k-abbreviated past 1000); write-on-change per
      // slot, keyed on assigned landmark id + rounded distance bucket
      for (let i = 0; i < CHARTMARK_SLOTS; i++) {
        const s = chartSlots[i];
        if (!s.shown) continue;
        const bucket = s.dist >= 1000 ? Math.round(s.dist / 100) : Math.round(s.dist / 10);
        if (s.isRecovery) {
          const timeSec = Number.isFinite(s.deadline) ? Math.max(0, Math.ceil(s.deadline - ctx.world.time)) : -1;
          const nearRange = s.dist <= 120;
          if (s.lmId !== s.textId || bucket !== s.textBucket || timeSec !== s.timeSec || nearRange !== s.nearRange) {
            s.textId = s.lmId;
            s.textBucket = bucket;
            s.timeSec = timeSec;
            s.nearRange = nearRange;
            const distStr = s.dist >= 1000
              ? (Math.round(s.dist / 100) / 10) + 'k'
              : Math.round(s.dist) + 'u';
            const suffix = nearRange
              ? ' · SCOOP <10u'
              : (timeSec >= 0 ? ' · ' + formatCountdown(timeSec) : '');
            s.label.textContent = s.lmName + ' · ' + distStr + suffix;
          }
        } else if (s.lmId !== s.textId || bucket !== s.textBucket) {
          s.textId = s.lmId; s.textBucket = bucket;
          s.label.textContent = s.dist >= 1000
            ? s.lmName + ' · ' + (Math.round(s.dist / 100) / 10) + 'k'
            : s.lmName + ' · ' + Math.round(s.dist) + 'u';
        }
      }

      // player defense (§6.4): screen = thin outer bar, shell = thick inner,
      // hull = scale-petals (§14.9) on the self rail; strain/engine stay aux
      if (player) {
        selfScreen.set((player.screen / player.screenMax) * 100);
        selfShell.set((player.shell / player.shellMax) * 100);
        const hullFrac = player.hullMax > 0 ? player.hull / player.hullMax : 0;
        selfHull.set(hullFrac);
        const hullBandNow = hullFrac > 0.5 ? 'ok' : hullFrac > 0.25 ? 'warn' : 'crit';
        if (hullBandNow !== last.hullBand) {
          last.hullBand = hullBandNow;
          if (hullBandNow !== 'ok' && ctx.elapsed - lastHullBandAt >= 2) {
            lastHullBandAt = ctx.elapsed;
            emitFamilyTick('bio', 'hullBand', { band: hullBandNow });
          }
        }
        const heatMax = Number.isFinite(player.heatMax) && player.heatMax > 0 ? player.heatMax : HEAT.max;
        strainBar.set((player.heat / heatMax) * 100);
        const pwrMax = Number.isFinite(player.powerMax) && player.powerMax > 0
          ? player.powerMax
          : (POWER.max > 0 ? POWER.max : 1);
        const pwr = Number.isFinite(player.power) ? player.power : 0;
        powerBar.set((pwr / pwrMax) * 100);
        const oh = !!player.overheated;
        if (oh !== last.strainFlag) {
          last.strainFlag = oh;
          strainBar.row.classList.toggle('overheated', oh);
          strainFlag.style.display = oh ? '' : 'none';
        }
        for (let i = 0; i < SUBSYSTEM_KEYS.length; i++) {
          const ch = SUBSYSTEM_KEYS[i];
          const stWord = subsystemStatus(player, ch);
          const word = stWord === 'out' ? 'OUT' : (stWord === 'dmg' ? 'DMG' : 'OK');
          if (word !== last.subsys[ch]) {
            last.subsys[ch] = word;
            if (ch === 'engine') last.engine = word;
            const ui = plantSubsys[ch];
            ui.valEl.textContent = word;
            ui.row.dataset.state = word;
          }
        }
      }

      // flight: speed on the self rail; throttle / afterburner / drift stay aux
      const matchOn = !!(ctx.flags.matchSpeed && (shipTgt || isRockLock(ctx, target)));
      selfSpeed.set(ctx.ship.speed, matchOn);
      if (matchOn !== last.matchLamp) {
        last.matchLamp = matchOn;
        if (matchOn) emitFamilyTick('mech', 'hudMechMatch', {});
      }
      const padDist = padApproachDist(
        ctx.ship && ctx.ship.object && ctx.ship.object.position,
        ctx.station && ctx.station.position,
      );
      const slowOn = !!(selfSlowLamp && padSlowLampOn(ctx, padDist, ctx.ship.speed));
      if (selfSlowLamp && slowOn !== last.slowLamp) {
        last.slowLamp = slowOn;
        selfSlowLamp.classList.toggle('is-hidden', !slowOn);
      }
      if (selfTravelLamp) {
        const hw = ctx.ship.highwayActive === true;
        const ts = ctx.ship.travelState || 'off';
        let tKey = '';
        let tMode = '';
        let tLabel = '';
        if (hw) {
          tKey = 'highway';
          tMode = 'highway';
          tLabel = 'HIGHWAY';
        } else if (ts === 'spooling') {
          const pct = Math.round(Math.max(0, Math.min(1, ctx.ship.travelSpool || 0)) * 100);
          tKey = `spool:${pct}`;
          tMode = 'spool';
          tLabel = `SPOOL ${pct}%`;
        } else if (ts === 'engaged') {
          tKey = 'travel';
          tMode = 'travel';
          tLabel = 'TRAVEL';
        }
        if (tKey !== last.travelLamp) {
          last.travelLamp = tKey;
          if (!tKey) {
            selfTravelLamp.classList.add('is-hidden');
          } else {
            selfTravelLamp.dataset.mode = tMode;
            selfTravelLamp.textContent = tLabel;
            selfTravelLamp.classList.remove('is-hidden');
          }
        }
      }
      throttleBar.set(ctx.input.throttle * 100);

      const burnerCd = ctx.config.ship.afterburner.cooldown || 1;
      let bState, bPct;
      if (ctx.ship.burnerActive) { bState = 'BURNING'; bPct = 100; }
      else if (now < ctx.ship.burnerReadyAt) {
        bState = 'COOLDOWN';
        bPct = (1 - (ctx.ship.burnerReadyAt - now) / burnerCd) * 100;
      } else { bState = 'READY'; bPct = 100; }
      if (bState !== last.burner) {
        last.burner = bState;
        burnerState.textContent = bState;
        burnerRow.dataset.state = bState;
      }
      const bR = Math.round(bPct);
      if (bR !== last.burnerPct) { last.burnerPct = bR; burnerBarFill.style.width = bR + '%'; }

      const driftCd = ctx.config.ship.drift.cooldown || 1;
      let dState, dPct;
      if (ctx.ship.driftActive) { dState = 'HOLD'; dPct = 100; }
      else if (now < ctx.ship.driftReadyAt) {
        dState = 'COOLDOWN';
        dPct = (1 - (ctx.ship.driftReadyAt - now) / driftCd) * 100;
      } else { dState = 'READY'; dPct = 100; }
      if (dState !== last.drift) {
        last.drift = dState;
        driftState.textContent = dState;
        driftRow.dataset.state = dState;
      }
      const dR = Math.round(dPct);
      if (dR !== last.driftPct) { last.driftPct = dR; driftBarFill.style.width = dR + '%'; }
      const dActive = !!ctx.ship.driftActive;
      if (dActive !== last.driftActive) {
        last.driftActive = dActive;
        flight.classList.toggle('drift-active', dActive);
      }

      // weapon group + strain readout (configurable multi-weapon groups 1–5)
      const wLabel = weaponHudLabel(ctx);
      if (wLabel !== last.weapon) { last.weapon = wLabel; weaponName.textContent = wLabel; }
      const wHeatMax = player && Number.isFinite(player.heatMax) && player.heatMax > 0 ? player.heatMax : HEAT.max;
      const wStrain = player ? Math.round((player.heat / wHeatMax) * 100) + '%' : '—';
      if (wStrain !== last.weaponStrain) { last.weaponStrain = wStrain; weaponStrain.textContent = wStrain; }

      // resources (non-critical, fades in combat)
      const credits = Math.round(ctx.world.credits);
      if (credits !== last.credits) { last.credits = credits; credValue.textContent = String(credits); }
      const fear = Math.round(ctx.world.fear);
      if (fear !== last.fear) { last.fear = fear; fearValue.textContent = String(fear); }
      let used = 0;
      for (const c of ctx.cargo) used += c.units;
      // Issue #177: fronted consignment units share the hold total; say so, so
      // the reading is never mistaken for stock the player can sell.
      const fronted = consignedHoldUnits(ctx);
      const cargoStr = used + '/' + ctx.cargoCapacity + (fronted > 0 ? ' · ' + fronted + ' CONSIGNED' : '');
      if (cargoStr !== last.cargo) { last.cargo = cargoStr; cargoValueEl.textContent = cargoStr; }

      // bio companion: mood icon+label, hunger and wounds pips (vein green)
      const mood = ctx.bio.mood || 'serene';
      if (mood !== last.mood) {
        last.mood = mood;
        root.dataset.mood = mood;
        moodLabel.textContent = mood.toUpperCase();
        moodIcon.className = 'rw-bio-icon m-' + mood;
      }
      const reducedMotion = !!(ctx.settings && ctx.settings.reducedMotion);
      if (reducedMotion !== last.reducedMotion) {
        last.reducedMotion = reducedMotion;
        root.classList.toggle('is-reduced-motion', reducedMotion);
      }
      const moodPeriod = bioPeriodSec(mood, reducedMotion);
      if (moodPeriod !== last.bioPeriod) {
        last.bioPeriod = moodPeriod;
        root.style.setProperty('--rw-bio-period', moodPeriod ? moodPeriod + 's' : '0s');
      }
      hungerBar.set(ctx.bio.hunger * 100);
      woundsBar.set(ctx.bio.wounds * 100);
      woundsBar.row.classList.toggle('hurt', ctx.bio.wounds > 0.35);
      const echoes = ctx.world.mystery ? ctx.world.mystery.found.length : 0;
      if (echoes !== last.echoes) { last.echoes = echoes; echoesValue.textContent = String(echoes); }

      // position readout (bottom-right): current system name above coordinates
      const sysDef = SYSTEMS[ctx.world.currentSystem];
      const sysLabel = sysDef ? sysDef.name : '—';
      if (sysLabel !== last.system) {
        last.system = sysLabel;
        sysValue.textContent = sysLabel;
      }
      if (shipObj) {
        const p = shipObj.position;
        const x = Math.round(p.x), y = Math.round(p.y), z = Math.round(p.z);
        if (x !== last.posX || y !== last.posY || z !== last.posZ) {
          last.posX = x; last.posY = y; last.posZ = z;
          posValue.textContent = 'X ' + x + '  Y ' + y + '  Z ' + z;
        }
      }
      if (homeCue !== last.homeRowShown) {
        last.homeRowShown = homeCue;
        homeRow.classList.toggle('is-hidden', !homeCue);
      }
      if (homeCue) {
        const distText = formatNavDist(homeDistNow);
        const stName = stripHudText(ctx.station && ctx.station.name);
        const homeText = (stName || 'HOME') + ' · ' + distText;
        if (homeText !== last.homeVal) {
          last.homeVal = homeText;
          homeVal.textContent = homeText;
        }
        if (distText !== last.homePipDist) {
          last.homePipDist = distText;
          homePipLabel.textContent = distText;
        }
      }

      {
        const plotted = navInfo.kind === 'plotted';
        const nextOn = plotted;
        const jumpsOn = plotted && navInfo.remaining !== null;
        const distOn = plotted && navHavePos;
        if (nextOn !== last.navNextRow) {
          last.navNextRow = nextOn;
          navNextRow.classList.toggle('is-hidden', !nextOn);
        }
        if (jumpsOn !== last.navJumpsRow) {
          last.navJumpsRow = jumpsOn;
          navJumpsRow.classList.toggle('is-hidden', !jumpsOn);
        }
        if (distOn !== last.navDistRow) {
          last.navDistRow = distOn;
          navDistRow.classList.toggle('is-hidden', !distOn);
        }
        const nextText = nextOn ? (navInfo.nextName || '—') : '';
        const destText = navReadoutOn ? (navInfo.destName || '—') : '';
        const jumpsText = jumpsOn ? String(navInfo.remaining) : '';
        let statusText = '';
        if (navInfo.kind === 'blocked') statusText = isNavStandingBlocked(ctx) ? 'NO PASSAGE' : 'NO ROUTE';
        else if (navInfo.kind === 'arrived' && navReadoutOn) statusText = 'ARRIVED';
        const sig = nextText + '|' + destText + '|' + jumpsText;
        if (navReroute) {
          if (navRerouteSig === sig) navReroute = false;
          else navRerouteSig = sig;
        }
        if (navReroute && plotted) statusText = 'REROUTE';
        if (apOnFrame) {
          let dName = '—';
          let nName = '—';
          let rem = '—';
          if (wpApOn) {
            const wp = getActiveWaypoint(ctx);
            dName = wp ? ('WPT · ' + stripHudText(wp.label)) : 'WAYPOINT';
            nName = ctx.ship?.travelState === 'engaged'
              ? 'TRAVEL DRIVE'
              : (ctx.ship?.travelState === 'spooling'
                ? 'SPOOLING'
                : (ctx.autopilot?.phase === 'bypass' ? 'CLEARING STATION' : 'APPROACH'));
            rem = Number.isFinite(ctx.autopilot?.range) ? formatNavDist(ctx.autopilot.range) : '—';
          } else if (dockApOn) {
            const stName = stripHudText(ctx.station?.name) || 'STATION';
            dName = 'DOCK · ' + stName;
            nName = ctx.ship?.travelState === 'engaged'
              ? 'TRAVEL DRIVE'
              : (ctx.ship?.travelState === 'spooling'
                ? 'SPOOLING'
                : (ctx.autopilot?.phase === 'corridor' || ctx.autopilot?.phase === 'settle' ? 'FINAL APPROACH' : 'APPROACH'));
            rem = Number.isFinite(ctx.autopilot?.range) ? formatNavDist(ctx.autopilot.range) : '—';
          } else {
            const bag = ctx.world.nav;
            dName = apDestName(bag) || '—';
            nName = apNextName(bag) || '—';
            rem = bag && Number.isFinite(bag.remaining) ? String(Math.trunc(bag.remaining)) : '—';
          }
          if (dName !== last.apDest) { last.apDest = dName; apChipDest.textContent = dName; }
          if (nName !== last.apNext) { last.apNext = nName; apChipNext.textContent = nName; }
          if (rem !== last.apRem) { last.apRem = rem; apChipRem.textContent = rem; }
        }

        if (nextText !== last.navNext) { last.navNext = nextText; navNextVal.textContent = nextText || '—'; }
        if (destText !== last.navDest) { last.navDest = destText; navDestVal.textContent = destText || '—'; }
        if (jumpsText !== last.navJumps) { last.navJumps = jumpsText; navJumpsVal.textContent = jumpsText || '—'; }
        if (statusText !== last.navStatus) { last.navStatus = statusText; navStatusVal.textContent = statusText; }
        const distText = distOn ? formatNavDist(navDistNow) : '';
        if (distText !== last.navDist) { last.navDist = distText; navDistVal.textContent = distText || '—'; }
        if (navReadoutOn && plotted) {
          navLastNext = navInfo.nextId;
          navLastDest = navInfo.destId;
        }
        if (navInfo.kind === 'arrived' && navReadoutOn) navArrivedWritten = true;
      }

      // target bracket text: name/faction, distance, resolve band (+numeric)
      // with a Wolfeye scanner, §7.4); band also changes bracket shape (§7.3)
      if (last.bracketShown && target && lockOk) {
        const isShip = isShipLock;
        let name, meta, resText = '', band = 'neutral', blocked = false;
        const dist = Math.round(fromPos.distanceTo(targetPos));
        if (isShip) {
          const st = target.state;
          // wave 31: a Q-ship's record lies until it reveals; the Mk II
          // Wolfeye reads the hidden gunports through the disguise.
          const rec = target.record;
          const masked = !!(rec && rec.qship) && !rec.revealed;
          const pierced = masked && (ctx.world.scanner ?? 0) >= 2;
          let key = (st && st.faction) || rec?.faction || 'independent';
          name = rec?.name ?? (st && st.name) ?? 'CONTACT';
          if (masked && !pierced) {
            name = stripHudText(rec.coverName ?? name);
            key = rec.coverFaction ?? key;
          } else {
            name = stripHudText(name);
          }
          meta = (FACTIONS[key]?.name ?? key) + ' · ' + dist + 'u';
          if (pierced) meta += ' · CONCEALED MOUNTS';
          // Issue #271 / #505: one of MY bound kill contracts (hunt, accepted
          // war, or accepted bounty) names this hull — the bracket says CONTRACT
          // on the existing meta line. A word, not a gauge, and never a
          // colour-only cue; a masked quarry's cover shows it too (the mark
          // never unmasks what the scanner has not).
          if (rec && isContractTargetRecord(ctx, rec)) meta += ' · CONTRACT';
          // Issue #67: the existing resolve line states the OUTCOME, not just
          // the morale band. A completed surrender reads YIELDED, a hull that
          // is merely willing reads WILLING TO YIELD, and a dead hull reads
          // DEAD IN SPACE — one line, no extra row. Same classifier as the H
          // toast and observe(); scanner tiers and the Q-ship cover above are
          // untouched.
          const offer = st ? hailOffer(ctx, target) : null;
          if (st && st.disabled) {
            band = 'capitulate';
            resText = 'DEAD IN SPACE';
          } else if (st && rec && rec.state === 'derelict') {
            // Issue #148: crew gone, nobody flying it — claimable.
            band = 'capitulate';
            resText = 'DERELICT';
          } else if (st && offer && offer.state === 'yielded') {
            band = 'capitulate';
            resText = 'YIELDED';
            if (typeof st.resolve === 'number' && (ctx.world.scanner ?? 0) >= 1) {
              resText += ' ' + Math.round(st.resolve);
            }
          } else if (st && typeof st.resolve === 'number') {
            band = resolveBand(st.resolve);
            resText = BAND_LABEL[band];
            if ((ctx.world.scanner ?? 0) >= 1) resText += ' ' + Math.round(st.resolve);
          }
          // Issue #68: where a runner is going rides the SAME line, after the
          // existing status word — the player reading DEAD IN SPACE / YIELDED /
          // a morale band still reads it first, and now also learns whether the
          // hull is running for a named gate or the station holding lane. One
          // line, no new row, no new gauge. observe() publishes this exact
          // string, and the word is text-safe (authored vocabulary only).
          const escapeWord = escapeStatus(rec);
          if (escapeWord) {
            resText = resText ? resText + ' · ' + escapeWord.label : escapeWord.label;
          }
          // No passive clause is appended to the meta line. Owner call: an
          // inactive notice costs screen space that faction, distance and the
          // concealed-mounts mark have a better claim on. The status word above
          // already separates WILLING TO YIELD from YIELDED, and the deliberate
          // H press explains a refusal at the moment the player asks for it.
        } else if (kind === 'station') {
          name = stripHudText(ctx.station && ctx.station.name);
          meta = dist + 'u';
        } else if (kind === 'gate') {
          name = gateLockName(target);
          meta = dist + 'u';
        } else if (kind === 'pod') {
          name = podLockName(target.pod);
          meta = dist + 'u';
        } else if (kind === 'landmark') {
          name = landmarkLockName(ctx, target.id);
          meta = dist + 'u';
        } else if (rockOk) {
          name = 'ASTEROID';
          // wave 51: ore readout with a hardness gate. target.ore is the
          // remaining UNIT COUNT — the old COMMODITIES[target.ore] lookup
          // keyed a table by a number, always missed, and the bracket read
          // the literal 'Ore' since the day it shipped. Wave-51 entries
          // carry commodity/oreKey/hardness (batch contract).
          const oreKey = target.commodity;
          const oreName = (typeof oreKey === 'string' && Object.hasOwn(COMMODITIES, oreKey)
            && COMMODITIES[oreKey].name) || 'Ore';
          const hardness = target.hardness ?? ORE_TYPES[target.oreKey]?.hardness ?? 1;
          const laser = miningLaserFor(ctx.world.miningLaser);
          if (hardness <= laser.tier) {
            meta = oreName + ' · H' + hardness + ' · ' + Math.round(target.ore) + 'u left · ' + dist + 'u';
          } else {
            // too hard: name the cheapest head whose tier clears the rock
            // (MINING_LASERS is tier-ordered, first match wins)
            blocked = true;
            let needs = MINING_LASERS[MINING_LASERS.length - 1];
            for (let li = 0; li < MINING_LASERS.length; li++) {
              if (MINING_LASERS[li].tier >= hardness) { needs = MINING_LASERS[li]; break; }
            }
            meta = oreName + ' · H' + hardness + ' · NEEDS ' + needs.name + ' · ' + dist + 'u';
          }
        } else {
          name = '';
          meta = '';
        }
        if (name !== last.tName) { last.tName = name; tName.textContent = name; }
        if (meta !== last.tMeta) { last.tMeta = meta; tMeta.textContent = meta; }
        if (blocked !== last.oreBlocked) {
          last.oreBlocked = blocked;
          bracket.classList.toggle('ore-blocked', blocked);
        }
        if (resText !== last.tResolve) {
          last.tResolve = resText;
          tResolve.textContent = resText;
          tResolve.style.display = resText ? '' : 'none';
        }
        if (band !== last.band) {
          last.band = band;
          bracket.dataset.band = band;
        }
      }

      // HUD-01 target rail: ship vitals + name + distance (standard, not gated)
      if (last.targetRail && shipTgt && target && target.state) {
        const st = target.state;
        const rec = target.record;
        const masked = !!(rec && rec.qship) && !rec.revealed;
        const pierced = masked && (ctx.world.scanner ?? 0) >= 2;
        let railName = rec?.name ?? st.name ?? 'CONTACT';
        if (masked && !pierced) railName = rec.coverName ?? railName;
        railName = stripHudText(typeof railName === 'string' ? railName : '');
        if (!railName) railName = 'CONTACT';
        // Issue #271 / #505: the rail carries the same CONTRACT word the bracket
        // prints — one name law across both surfaces.
        if (rec && isContractTargetRecord(ctx, rec)) railName += ' · CONTRACT';
        if (railName !== last.railName) {
          last.railName = railName;
          tgtNameEl.textContent = railName;
          measureRails();
        }
        const distU = Math.round(targetDistNow);
        if (distU !== last.railDist) {
          last.railDist = distU;
          tgtDistVal.textContent = distU + ' u';
        }
        const closText = haveTargetVel ? formatClosRate(targetClosNow) : '0 u/s';
        if (closText !== last.railClos) {
          last.railClos = closText;
          tgtClosVal.textContent = closText;
          measureRails();
        }
        tgtScreen.set(st.screenMax > 0 ? (st.screen / st.screenMax) * 100 : 0);
        tgtShell.set(st.shellMax > 0 ? (st.shell / st.shellMax) * 100 : 0);
        const activePart = healSubsysPart(ctx.targets.part);
        const barPart = activePart || 'engine';
        const barMax = st[barPart + 'Max'];
        const barVal = st[barPart];
        tgtEngine.set(Number.isFinite(barMax) && barMax > 0 && Number.isFinite(barVal) ? (barVal / barMax) * 100 : 0);
        tgtHull.set(st.hullMax > 0 ? st.hull / st.hullMax : 0);
        tgtSpeed.set(targetSpeedNow);
        if (activePart !== last.railSubsysPart) {
          last.railSubsysPart = activePart;
          tgtEngine.labelEl.textContent = activePart ? SUBSYS_RAIL_LABEL[activePart] : 'ENGINE';
          tgtEngine.row.classList.toggle('is-part', activePart !== null);
          if (activePart) tgtEngine.row.dataset.part = activePart;
          else delete tgtEngine.row.dataset.part;
          measureRails();
        }
        // T4 Assembly Omniscient sensors: show all degraded/offline status tags on target rail
        const fitTgt = resolveMountedFit(ctx);
        const canReadAll = !!(fitTgt && fitTgt.readsSubsystems === true && subsystemStatus(ctx.player, 'sensors') !== 'out');
        let tagsKey = '';
        if (canReadAll) {
          for (let ti = 0; ti < SUBSYSTEM_KEYS.length; ti++) {
            const ch = SUBSYSTEM_KEYS[ti];
            const sWord = subsystemStatus(st, ch);
            if (sWord === 'dmg' || sWord === 'out') {
              tagsKey += ch + ':' + sWord + ';';
            }
          }
        }
        if (tagsKey !== last.railSubsysTagsKey) {
          last.railSubsysTagsKey = tagsKey;
          let shown = 0;
          for (let ti = 0; ti < SUBSYSTEM_KEYS.length; ti++) {
            const ch = SUBSYSTEM_KEYS[ti];
            const tagEl = tgtSubsysTagEls[ti];
            const sWord = canReadAll ? subsystemStatus(st, ch) : 'ok';
            if (sWord === 'dmg' || sWord === 'out') {
              const label = sWord === 'out' ? 'OUT' : 'DMG';
              tagEl.textContent = SUBSYS_SHORT[ch] + ' ' + label;
              tagEl.dataset.state = label;
              tagEl.classList.remove('is-hidden');
              shown++;
            } else {
              tagEl.classList.add('is-hidden');
            }
          }
          tgtSubsysTags.classList.toggle('is-hidden', shown === 0);
          measureRails();
        }
      }

      // context prompt (§13.4): one verb, explicit focus, priority order.
      // Gate sits below dock (zones never overlap in practice).
      maybeFillControlsHelp(false);
      let pKey = '', pVerb = '';
      if (ctx.station?.inZone && !ctx.flags.docked) {
        pKey = promptKeyFor('dock', 'J');
        const dockSpd = ctx.ship.speed;
        const skipSlow = !!(ctx.flags.berthHold || (ctx.gate && ctx.gate.jumping));
        pVerb = (!skipSlow && Number.isFinite(dockSpd) && dockSpd > DOCK_SLOW_SPEED)
          ? DOCK_SLOW_VERB
          : 'Dock';
      } else if (ctx.gate.inZone && ctx.gate.nearTo && !ctx.flags.docked && !ctx.gate.jumping) {
        const destDef = SYSTEMS[ctx.gate.nearTo];
        const destName = destDef ? destDef.name : String(ctx.gate.nearTo);
        if (ctx.gate.nearHub) {
          pKey = 'FLY IN';
          pVerb = 'Junction · ' + ctx.gate.nearRouteCount + ' destinations';
        } else {
          pKey = 'FLY IN';
          pVerb = 'Jump to ' + destName;
        }
      } else if (target && !kind && target.state && !target.state.destroyed) {
        // Issue #67: prompt only what the key really does. The old branch
        // offered 'Hail' for any bargaining/capitulate band, but hail.js opens
        // a player-initiated card for a disabled hull ONLY — so an intact
        // CAPITULATE trader advertised an action that answered "no hail".
        // The resolve line above carries the state for every other case, and
        // a deliberate H press explains any refusal on demand.
        // Issue #122: a willing intact hull is an action again — the key
        // opens the terms card — so the prompt names which card it opens.
        const offer = hailOffer(ctx, target);
        if (offer.available) {
          pKey = promptKeyFor('hail', 'H');
          pVerb = offer.state === 'willing' ? 'Hail — demand terms' : 'Hail — dead in space';
        }
      }
      if (!pKey && !target && shipObj) {
        const p = shipObj.position;
        const lim = effectiveTargetRange(ctx);
        const r2 = lim * lim;
        for (const s of ctx.ships) {
          if (s.state?.destroyed || !s.object) continue;
          const d = s.object.position;
          const dx = d.x - p.x, dy = d.y - p.y, dz = d.z - p.z;
          if (dx * dx + dy * dy + dz * dz <= r2) { pKey = promptKeyFor('targetCycle', 'T'); pVerb = 'Target'; break; }
        }
      }
      // Dock / Jump / Hail / Target win. A rock lock already has a mine target.
      if (!pKey && activeGroupHasMining(ctx) && shipObj && !isRockTarget(ctx, target)) {
        let n = NaN;
        let oreName = null;
        try {
          const cue = beltMineDist(ctx, shipObj.position);
          n = cue && cue.n;
          oreName = cue && cue.oreName;
        } catch {
          n = NaN;
          oreName = null;
        }
        if (Number.isFinite(n)) {
          pKey = String(ctx.input.weaponGroup | 0);
          pVerb = oreName
            ? ('Mine · ' + oreName + ' ' + n + 'u')
            : ('Mine · belt ' + n + 'u');
        }
      }
      if (!pKey && !target && shipObj) {
        const p = shipObj.position;
        const lim = effectiveTargetRange(ctx);
        const r2 = lim * lim;
        const rocks = ctx.asteroids && ctx.asteroids.list;
        if (rocks) {
          for (let i = 0; i < rocks.length; i++) {
            const d = rocks[i] && rocks[i].radius > 0 ? rocks[i].position : null; // #149
            if (!d) continue;
            const dx = d.x - p.x, dy = d.y - p.y, dz = d.z - p.z;
            if (dx * dx + dy * dy + dz * dz <= r2) { pKey = promptKeyFor('reticleLock', 'V'); pVerb = 'Lock'; break; }
          }
        }
      }
      // --- Issue #466: compact active-contract tracker ---
      refreshContractTracker();

      // --- Issue #236/#237 & Recovery: persistent mission status line ---
      {
        let line = '';
        let recoveryBanner = null;
        try {
          const desk = ctx.stationDesk;
          if (desk && typeof desk.peekShadowStatus === 'function') line = desk.peekShadowStatus();
        } catch {
          line = '';
        }
        if (!line && !ctx.flags.docked) {
          try {
            recoveryBanner = activeRecoveryStatus(ctx);
            if (recoveryBanner && recoveryBanner.text) line = recoveryBanner.text;
          } catch {
            recoveryBanner = null;
          }
        }
        const text = stripHudText(typeof line === 'string' ? line : '').slice(0, 200);
        const isRecoveryStatus = !!(recoveryBanner && text);
        const isWarned = text.includes('Give me room') || !!(recoveryBanner && recoveryBanner.warned);
        if (text !== last.missionStatus || isRecoveryStatus !== last.missionRecovery) {
          last.missionStatus = text;
          last.missionRecovery = isRecoveryStatus;
          missionStatus.textContent = text;
          missionStatus.classList.toggle('is-hidden', !text);
          missionStatus.classList.toggle('is-warned', isWarned);
          missionStatus.classList.toggle('is-recovery', isRecoveryStatus);
        }
      }

      const pStr = pKey + '|' + pVerb;
      const pSalvage = pVerb === 'Hail — dead in space';
      if (pStr !== last.prompt) {
        last.prompt = pStr;
        if (pKey) {
          promptKey.textContent = pKey;
          promptVerb.textContent = pVerb;
          prompt.classList.remove('is-hidden');
        } else {
          prompt.classList.add('is-hidden');
        }
      }
      if (pSalvage !== last.promptSalvage) {
        last.promptSalvage = pSalvage;
        prompt.classList.toggle('is-salvage', pSalvage);
      }
    },
  };
}
