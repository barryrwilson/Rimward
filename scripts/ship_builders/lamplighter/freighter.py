"""Lamplighter Freighter — MOBILE GATE YARD (Pass C).

Bible §4.10 Freighter: "A colossal open truss carrying spare ring
segments, relay masts, fuel, cable drums, workshops, and docked tugs.
Its cargo is visibly infrastructure-scale. It must be one of the
broadest station-exterior silhouettes in the game."

Pass C overhaul:
- Raises vertical crane/truss depth from flat ``ht/len=0.16`` to ~0.23-0.26
  with THREE towering transverse yellow-and-steel overhead gantry crane
  bridges spanning the full open mid yard + deepened two-deck open truss
  chords!
- Raises proxy ``cover`` from 98.1% to ``>= 99%`` by positioning the stern
  flat §G3 radiator wings cleanly inside the collision capsule envelope and
  balancing vertical dorsal/ventral truss depth.
- Sculpts unmistakable spare gate-ring arc segments (beveled soot-steel arc
  cradles wrapped in weathered utility-yellow clamp collars & cobalt
  calibration strips) instead of plain flat boxes!
- Enriches the forward Yard Office (stepped beveled yellow-and-soot command
  bridge deckhouse, recessed dark ops gallery, flanking recessed cobalt
  engineering bays, dorsal lattice relay tower) and aft Drive House (yellow
  stern quarter cowlings, 4 ribbed keel fuel drums with steel strap collars,
  and an 8-nozzle 4x2 hollow glowing stern tug drive array!)
- Disciplined triangle budget across all 4 LODs (<= 60k / 24k / 8k / 4k).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import service as sv
from . import hardware as hw


_FORK_REACH = 14.00
_CHORD_R = 0.14
_PAD_H = 0.26
_RING = (sf.RING_CHORD, 0.34, 0.72)
_WING_X = 18.80
_MID_X = 9.60
_Y_UP = 3.20
_Y_LO = -3.40
_YO_S = sf.TRUSS_CHORD * 0.42
_Y_UP_CHORD = _Y_UP + _YO_S
_BAY_OVER = 0.16
_TUG_BODY = (1.65, 0.98, 5.00)
_TUG_CABIN = (1.22, 0.58, 1.55)
_TUG_TAIL = (0.94, 0.50, 0.98)
_TANK_R = 1.48
_TANK_LEN = 5.60


def _bow_stations(l):
    """Yard-office loft. Absolute half-extents. Nose at l*-0.318."""
    return [
        sf.fair(l * -0.318, 5.80, 3.40, 0.30),
        sf.fair(l * -0.280, 6.80, 3.85, 0.24),
        sf.fair(l * -0.220, 7.30, 4.15, 0.18),
        sf.fair(l * -0.152, 7.20, 4.10, 0.14),
    ]


def _stern_stations(l):
    """Drive-house loft. Absolute half-extents. Transom at l*0.470."""
    return [
        sf.fair(l *  0.257, 8.20, 4.55, 0.10),
        sf.fair(l *  0.340, 8.60, 4.75, 0.06),
        sf.fair(l *  0.410, 7.75, 4.25, 0.02),
        sf.fair(l *  0.470, 6.45, 3.55, 0.00),
    ]


def _n(detail, full, half=None, low=None, mass=None):
    if half is None:
        half = max(1, int(full) // 2)
    if low is None:
        low = max(1, int(full) // 4)
    if mass is None:
        mass = 0
    if detail >= 3:
        return int(full)
    if detail == 2:
        return int(half)
    if detail == 1:
        return int(low)
    return int(mass)


def _fill_span(z0, z1, n, length, overlap=_BAY_OVER):
    n = max(1, int(n))
    span = z1 - z0
    if n == 1 or span <= length:
        return ((z0 + z1) * 0.5,)
    pitch = (span - length) / float(n - 1)
    if pitch < length - overlap:
        pitch = length - overlap
    cz0 = z0 + length * 0.5
    return tuple(cz0 + i * pitch for i in range(n))


def _keepout(z, centre, radius):
    return abs(z - centre) < radius


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Lamplighter Guild mobile gate yard (freighter class)."""
    H = kit.ROLE_HULL
    _ = (b, h)

    bow_st = _bow_stations(l)
    stern_st = _stern_stations(l)

    z_nose = l * -0.318
    z_bow_s = l * -0.152
    z_mid_s = l * 0.257
    z_trans = l * 0.470
    z_fork = z_nose + 0.16
    z_bay = l * 0.040
    z_mast = l * -0.020

    # Repetitive bulk yard detail level caps cleanly per LOD so lod0 <= 60k
    # and lod1 <= 24k while hero cranes, drive bells, office & ring arcs shine!
    rep_d = 2 if detail >= 3 else (1 if detail == 2 else detail)

    # ── TWO SOLID VOLUMES (always). Mid is genuinely open truss. ─────────
    office = kit.hull_loft(parts, 'freighter.office', H, bow_st, hull_mat)
    sv.paint_col(office, sv.SOOT_SRGB)
    dhouse = kit.hull_loft(parts, 'freighter.drivehouse', H, stern_st,
                           hull_mat)
    sv.paint_col(dhouse, sv.SOOT_SRGB)

    # ── CONNECTING TRUSS CHORDS (always). One body across the open mid. ──
    z_c0 = z_bow_s - 0.65
    z_c1 = z_mid_s + 0.65
    _spine_chords(parts, hull_mat, z_c0, z_c1, detail)

    # ── DRIVE FACE (always): 8 hollow glowing nozzles, 4x2 grid ──────────
    d_hw, d_hh, d_yo, _ = sf.section(stern_st, z_trans)
    hw.drive_face(parts, glow, 'freighter.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_trans), d_hw, d_hh,
                  nozzles=8, depth=0.86, detail=detail)

    # ── §G2 ARTICULATED GATE FORK (always): reach=14.00, compact hub ─────
    yo_fork = sf.section(bow_st, z_fork)[2]
    sv.gate_fork(parts, 'freighter.fork', hull_mat,
                 (0.0, yo_fork, z_fork),
                 facing='nose', reach=_FORK_REACH, plane='lr',
                 detail=detail)

    # ── COARSE RING-ARC MASSES (always): thumbnail reads as a gate yard ──
    n_ring_z = _n(detail, 6, 4, 3, 2)
    n_ring_col = _n(detail, 3, 2, 2, 1)
    n_ring_ly = _n(detail, 2, 2, 1, 1)
    _ring_racks(parts, hull_mat, z_bow_s, z_mid_s, z_bay,
                n_ring_z, n_ring_col, n_ring_ly, detail)

    if detail < 1:
        return

    # ── TOWERING OVERHEAD GANTRY CRANE BRIDGES (detail 1+) ───────────────
    # Gives freighter true vertical orbital-shipyard depth (ht/len ~ 0.24)!
    _yard_cranes(parts, glow, hull_mat, glow_mat, z_bow_s, z_mid_s, z_bay,
                 detail)

    # ── YARD OFFICE & DRIVE HOUSE SUPERSTRUCTURES (detail 1+) ────────────
    _office_superstructure(parts, glow, bow_st, hull_mat, glow_mat, l, detail)
    _drivehouse_superstructure(parts, stern_st, hull_mat, l, detail)

    # ── TRUSS BAYS (detail 1+): MORE default modules on open yard frame ──
    n_bay = _n(detail, 7, 4, 3, 0)
    _truss_runs(parts, hull_mat, z_bow_s, z_mid_s, z_bay, n_bay, rep_d)

    # ── §G3 FLAT RADIATOR WINGS (detail 1+): inside capsule for cover>=99%
    _place_radiators(parts, stern_st, hull_mat, l, detail)

    # ── §G5 OPEN STARBOARD TUG BAY (detail 1+) ───────────────────────────
    _open_bay(parts, glow, hull_mat, glow_mat, z_bay, detail)

    # ── RIBBED KEEL FUEL TANKS (detail 1+) ───────────────────────────────
    _fuel_tanks(parts, stern_st, hull_mat, l, detail)

    # ── BOW DOCKING COLLAR (detail 1+) ───────────────────────────────────
    yo_nose = sf.section(bow_st, z_nose)[2]
    hw.docking_collar(parts, glow, 'freighter.collar', hull_mat, glow_mat,
                      (0.0, yo_nose, z_nose), facing='nose', detail=detail)

    # ── EXTRA PORT RELAY TOWER (detail 1+): functional asymmetry ─────────
    _port_mast(parts, hull_mat, z_mast, detail)

    if detail < 2:
        return

    # ── WORKSHOPS + CABLE REELS + YELLOW UTILITY MODULES (detail 2+) ─────
    _place_workshops(parts, hull_mat, z_bow_s, z_mid_s, z_bay, rep_d)
    _place_reels(parts, hull_mat, z_bow_s, z_mid_s, z_bay, rep_d)
    _place_utility(parts, hull_mat, z_bow_s, z_mid_s, z_bay, rep_d)

    # ── ONE STARBOARD SERVICE BAND (detail 2+): gantries + lamp bar ──────
    _service_band(parts, glow, hull_mat, glow_mat,
                  z_bow_s, z_mid_s, z_bay, detail, rep_d)

    # ── BEVELED SEAM COLLARS ON OFFICE & DRIVE HOUSE (detail 2+) ─────────
    sv.seam_collar(parts, 'freighter.seam.bow', bow_st, z_bow_s, hull_mat,
                   over=0.14, thick=0.30, detail=detail)
    sv.seam_collar(parts, 'freighter.seam.stern', stern_st, z_mid_s, hull_mat,
                   over=0.14, thick=0.30, detail=detail)

    if detail < 3:
        return

    # ── OFFICE / HOUSE FITTINGS (detail 3): rails, panels, beacons ───────
    _place_office_gear(parts, bow_st, hull_mat, l, detail)
    _place_house_gear(parts, stern_st, hull_mat, l, detail)


# ===========================================================================
# PRIMARY STRUCTURE & OVERHEAD YARD CRANES
# ===========================================================================

def _spine_chords(parts, mat, z0, z1, detail):
    """Heavy dark-steel longerons + cross-ties uniting office, mid & stern."""
    H = kit.ROLE_HULL
    r = _CHORD_R
    v_seg = 8 if detail >= 3 else 6
    xo_s = sf.TRUSS_CHORD * 0.50
    yo_s = sf.TRUSS_CHORD * 0.42
    # Central spine chords entering both solid volumes
    for deck_y in (_Y_UP, _Y_LO):
        for sx in (-xo_s, xo_s):
            for sy in (-yo_s, yo_s):
                st = kit.strut(parts, 'freighter.chord.spine.%.1f.%d.%d' %
                               (deck_y, int(sx > 0), int(sy > 0)), H,
                               (sx, deck_y + sy, z0),
                               (sx, deck_y + sy, z1),
                               mat, r * 1.15, vertices=v_seg)
                sv.paint_col(st, sv.DARK_STEEL_SRGB)
    # Broad wing longerons (mobile gate yard outline)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        for xw in (_MID_X, _WING_X):
            for deck_y in (_Y_UP, _Y_LO):
                for sy in (-yo_s, yo_s):
                    st = kit.strut(parts, 'freighter.chord.%s.x%d.y%.1f.%d' %
                                   (tag, int(xw), deck_y, int(sy > 0)), H,
                                   (side * xw, deck_y + sy, z0),
                                   (side * xw, deck_y + sy, z1),
                                   mat, r, vertices=v_seg)
                    sv.paint_col(st, sv.DARK_STEEL_SRGB)
    # Transverse frame cross-ties & vertical deck-to-deck posts at 4 stations
    z_ties = (z0 + 0.25, z0 + (z1 - z0) * 0.34,
              z0 + (z1 - z0) * 0.66, z1 - 0.25)
    for zi, zz in enumerate(z_ties):
        for side in (-1.0, 1.0):
            for xw in (_MID_X, _WING_X):
                t1 = kit.strut(parts, 'freighter.tie.%d.%d.%d' %
                               (zi, int(side > 0), int(xw)), H,
                               (side * xo_s, _Y_UP, zz),
                               (side * xw, _Y_UP, zz),
                               mat, r, vertices=v_seg)
                sv.paint_col(t1, sv.DARK_STEEL_SRGB)
                t2 = kit.strut(parts, 'freighter.tie.lo.%d.%d.%d' %
                               (zi, int(side > 0), int(xw)), H,
                               (side * xo_s, _Y_LO, zz),
                               (side * xw, _Y_LO, zz),
                               mat, r, vertices=v_seg)
                sv.paint_col(t2, sv.DARK_STEEL_SRGB)
        for xi, xx in enumerate((-_WING_X, -_MID_X, _MID_X, _WING_X)):
            p = kit.strut(parts, 'freighter.post.%d.%d' % (zi, xi), H,
                          (xx, _Y_LO - yo_s, zz),
                          (xx, _Y_UP + yo_s, zz),
                          mat, r * 1.15, vertices=v_seg)
            sv.paint_col(p, sv.STEEL_SRGB)


def _yard_cranes(parts, glow, hull_mat, glow_mat, z_bow_s, z_mid_s, z_bay,
                 detail):
    """Three towering transverse gantry crane portals spanning the inner yard.

    Stepped orbital-shipyard silhouette: broad ±21u wing decks at mid-height
    with towering ±11.4u overhead gantry crane portals rising above the
    central yard, balanced by a ventral keel truss spine so vertical CoM and
    collision capsule coverage stay >= 99% while ht/len reaches ~0.22!
    """
    crane_zs = (z_bow_s + 5.80, z_bay - 5.40, z_mid_s - 5.60)
    if detail == 1:
        crane_zs = (crane_zs[0], crane_zs[2])
    cr_d = 2 if detail >= 3 else 1
    span_x = _MID_X * 2.0 + 1.40
    base_y = _Y_UP_CHORD - 0.10
    for ci, cz in enumerate(crane_zs):
        sv.crane_bridge(parts, glow, 'freighter.yardcrane.%d' % ci,
                        hull_mat, glow_mat,
                        (0.0, base_y, cz),
                        span_x=span_x, height=7.40, depth=1.35, leg_w=0.68,
                        detail=cr_d)
        # Transverse wing deck tie + diagonal outrigger brace at each crane
        if detail >= 2:
            for side, tag in ((-1.0, 'p'), (1.0, 's')):
                wt = kit.strut(
                    parts, 'freighter.yardcrane.%d.wingtie.%s' % (ci, tag),
                    kit.ROLE_HULL,
                    (side * _MID_X, _Y_UP, cz),
                    (side * _WING_X, _Y_UP, cz),
                    hull_mat, 0.16, vertices=6)
                sv.paint_col(wt, sv.DARK_STEEL_SRGB)
                br = kit.strut(
                    parts, 'freighter.yardcrane.%d.outrig.%s' % (ci, tag),
                    kit.ROLE_HULL,
                    (side * _MID_X, base_y + 3.20, cz),
                    (side * (_MID_X + 4.60), _Y_UP, cz),
                    hull_mat, 0.16, vertices=6)
                sv.paint_col(br, sv.DARK_STEEL_SRGB)
    # Twin high-level longitudinal steel crane runway rails uniting all portals
    if detail >= 2:
        run_len = crane_zs[-1] - crane_zs[0] + 1.40
        run_z = (crane_zs[0] + crane_zs[-1]) * 0.5
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            sv.bev_box(parts, 'freighter.yardcrane.runway.' + tag,
                       kit.ROLE_HULL,
                       (side * _MID_X, base_y + 7.45, run_z),
                       (0.52, 0.54, run_len), hull_mat, detail=cr_d,
                       bevel=0.03, col=sv.STEEL_SRGB)
    # Deep ventral drydock keel truss spine balancing dorsal cranes (cover>=99%)
    k_z0 = z_bow_s - 0.50
    k_z1 = z_mid_s + 0.50
    k_y = _Y_LO - 6.80
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        kx = side * 2.40
        st = kit.strut(parts, 'freighter.keel.chord.' + tag, kit.ROLE_HULL,
                       (kx, k_y, k_z0), (kx, k_y, k_z1),
                       hull_mat, 0.24, vertices=6)
        sv.paint_col(st, sv.DARK_STEEL_SRGB)
        if detail >= 2:
            st_mid = kit.strut(
                parts, 'freighter.keel.midchord.' + tag, kit.ROLE_HULL,
                (kx * 1.15, (_Y_LO + k_y) * 0.5, k_z0),
                (kx * 1.15, (_Y_LO + k_y) * 0.5, k_z1),
                hull_mat, 0.18, vertices=6)
            sv.paint_col(st_mid, sv.STEEL_SRGB)
    for ci, cz in enumerate(crane_zs):
        # Twin vertical ventral keel legs + lower yellow bumper beam
        leg_h = abs(_Y_LO - k_y) + 0.90
        leg_cy = (_Y_LO + k_y) * 0.5
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            sv.bev_box(parts, 'freighter.keel.leg.%d.%s' % (ci, tag),
                       kit.ROLE_HULL,
                       (side * 2.40, leg_cy, cz),
                       (0.62, leg_h, 1.05), hull_mat,
                       detail=cr_d, bevel=0.04, col=sv.SOOT_SRGB)
        sv.bev_box(parts, 'freighter.keel.cross.%d' % ci, kit.ROLE_HULL,
                   (0.0, _Y_LO - 0.10, cz),
                   (5.60, 0.72, 1.10), hull_mat,
                   detail=cr_d, bevel=0.04, col=sv.DARK_STEEL_SRGB)
        sv.clad_panel(parts, 'freighter.keel.cap.%d' % ci,
                      (0.0, k_y - 0.28, cz),
                      (5.80, 0.64, 1.15), hull_mat, detail=cr_d,
                      col=sv.YELLOW_DARK_SRGB, role=kit.ROLE_ACCENT)
        if detail >= 2:
            # Diagonal keel cross-braces for open drydock gantry look
            d1 = kit.strut(parts, 'freighter.keel.diag.%d.a' % ci,
                           kit.ROLE_HULL,
                           (-2.40, _Y_LO, cz), (2.40, k_y, cz),
                           hull_mat, 0.16, vertices=6)
            sv.paint_col(d1, sv.STEEL_SRGB)
            d2 = kit.strut(parts, 'freighter.keel.diag.%d.b' % ci,
                           kit.ROLE_HULL,
                           (2.40, _Y_LO, cz), (-2.40, k_y, cz),
                           hull_mat, 0.16, vertices=6)
            sv.paint_col(d2, sv.STEEL_SRGB)


def _office_superstructure(parts, glow, bow_st, hull_mat, glow_mat, l, detail):
    """Stepped yellow-and-soot yard office bridge + cobalt ops alcoves."""
    H = kit.ROLE_HULL
    z_br = l * -0.225
    ty = sf.top_y(bow_st, z_br, 0.0)
    # Tier 1 dark armored ops citadel
    sv.bev_box(parts, 'freighter.office.citadel', H,
               (0.0, ty + 1.30, z_br),
               (8.80, 3.10, 7.60), hull_mat, detail=detail,
               bevel=0.14, col=sv.SOOT_SRGB)
    # Tier 2 weathered utility-yellow yardmaster command deckhouse
    sv.clad_panel(parts, 'freighter.office.bridge',
                  (0.0, ty + 3.15, z_br - 0.55),
                  (6.80, 1.85, 5.40), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    if detail >= 2:
        # Dark panoramic command window band + brow visor
        kit.box(parts, 'freighter.office.visor', kit.ROLE_RECESS,
                (0.0, ty + 3.20, z_br - 3.26),
                (5.20, 0.58, 0.24), hull_mat)
        sv.bev_box(parts, 'freighter.office.brow', H,
                   (0.0, ty + 3.85, z_br - 3.05),
                   (5.90, 0.26, 0.65), hull_mat, detail=detail,
                   bevel=0.04, col=sv.DARK_STEEL_SRGB)
        # Compact lattice yardmaster relay tower on bridge roof
        hw.relay_mast(parts, 'freighter.office.tower', hull_mat,
                      (-1.80, ty + 4.02, z_br + 0.65),
                      height=2.60, detail=min(detail, 2))
        # Yellow office flank shoulder cowlings + recessed cobalt ops bays!
        yo_o = sf.section(bow_st, z_br)[2]
        fx_o = sf.flank_x(bow_st, z_br, yo_o)
        for side, stag, face in ((1.0, 'stbd', 'starboard'),
                                 (-1.0, 'port', 'port')):
            sv.clad_panel(parts, 'freighter.office.cowl.' + stag,
                          (side * (fx_o - 0.14), yo_o + 1.55, z_br - 0.40),
                          (0.60, 1.85, 7.20), hull_mat, detail=detail,
                          col=sv.YELLOW_DARK_SRGB, role=kit.ROLE_ACCENT)
            sv.cobalt_bay(parts, glow, 'freighter.office.bay.' + stag,
                          hull_mat, glow_mat,
                          (side * (fx_o - 0.18), yo_o - 0.35, z_br + 0.40),
                          (0.80, 2.20, 5.20), facing=face,
                          detail=min(detail, 2))


def _drivehouse_superstructure(parts, stern_st, hull_mat, l, detail):
    """Weathered utility-yellow stern engineering block & quarter cowlings."""
    H = kit.ROLE_HULL
    z_dh = l * 0.345
    ty = sf.top_y(stern_st, z_dh, 0.0)
    sv.bev_box(parts, 'freighter.dhouse.upper', H,
               (0.0, ty + 1.35, z_dh),
               (10.60, 3.20, 9.60), hull_mat, detail=detail,
               bevel=0.14, col=sv.SOOT_SRGB)
    sv.clad_panel(parts, 'freighter.dhouse.hood',
                  (0.0, ty + 3.10, z_dh + 0.30),
                  (8.40, 1.55, 7.20), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    if detail >= 2:
        yo_d = sf.section(stern_st, z_dh)[2]
        fx_d = sf.flank_x(stern_st, z_dh, yo_d)
        for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
            sv.clad_panel(parts, 'freighter.dhouse.cowl.' + tag,
                          (side * (fx_d - 0.16), yo_d + 1.15, l * 0.385),
                          (0.68, 2.50, 7.60), hull_mat, detail=detail,
                          col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)


def _truss_runs(parts, mat, z_bow_s, z_mid_s, z_bay, n_bay, rep_d):
    """Repeated bolted-steel ``sv.truss_bay`` copies on open yard frame."""
    if n_bay < 1:
        return
    z0 = z_bow_s + 0.30
    z1 = z_mid_s - 0.30
    zs = _fill_span(z0, z1, n_bay, sf.TRUSS_BAY_LEN, overlap=_BAY_OVER)
    xs = (0.0, -_WING_X, _WING_X)
    for deck_i, deck_y in enumerate((_Y_UP, _Y_LO)):
        if rep_d < 2 and deck_i > 0:
            continue
        for xi, xx in enumerate(xs):
            for i, cz in enumerate(zs):
                if xx > 8.0 and _keepout(cz, z_bay, 4.40):
                    continue
                sv.truss_bay(parts, 'freighter.truss.d%d.x%d.%02d' %
                             (deck_i, xi, i), mat,
                             (xx, deck_y, cz), detail=rep_d)


def _ring_racks(parts, mat, z_bow_s, z_mid_s, z_bay,
                n_z, n_col, n_ly, detail):
    """Sculpted spare gate-ring arc segments with yellow clamp frames."""
    H = kit.ROLE_HULL
    if n_z < 1:
        return
    sx, sy, sz = _RING
    z0 = z_bow_s + 1.80
    z1 = z_mid_s - 1.80
    zs = _fill_span(z0, z1, n_z, sx * 1.4, overlap=0.20)
    col_pitch = sx + 0.24
    sides = ((-1.0, 'port'),)
    if detail >= 1:
        sides = ((-1.0, 'port'), (1.0, 'stbd'))
    bev = 0.032 if detail >= 2 else 0.0
    for side, tag in sides:
        for i, cz in enumerate(zs):
            if side > 0.0 and _keepout(cz, z_bay, 4.60):
                continue
            pad_x = side * (_WING_X - 0.80)
            pad_y = _Y_UP_CHORD + _PAD_H * 0.5 - 0.14
            pad_w = col_pitch * n_col + 0.60
            pad = kit.box(parts, 'freighter.ringpad.%s.%02d' % (tag, i), H,
                          (pad_x, pad_y, cz),
                          (pad_w, _PAD_H, sx + 0.40), mat,
                          bevel=bev, segments=1)
            sv.paint_col(pad, sv.DARK_STEEL_SRGB)
            origin = pad_x - side * col_pitch * (n_col - 1) * 0.5
            for col in range(n_col):
                cx = origin + side * col * col_pitch
                for layer in range(n_ly):
                    cy = (pad_y + _PAD_H * 0.5 + sy * 0.5 - 0.12
                          + layer * (sy - 0.08))
                    # Curved/beveled spare jump-gate ring segment block
                    seg = kit.chamfer_block(
                        parts, 'freighter.ring.%s.%02d.%d.%d' %
                        (tag, i, col, layer), H,
                        (cx, cy, cz), _RING, mat,
                        chamfer=0.10, bevel=bev if detail >= 3 else 0.0)
                    sv.paint_col(seg, sv.STEEL_SRGB if layer == 0
                                 else sv.DARK_STEEL_SRGB)
                    if detail >= 2 and layer == n_ly - 1:
                        # Yellow clamp retaining saddle + cobalt ring bus bar
                        cl = kit.box(
                            parts, 'freighter.ring.clamp.%s.%02d.%d' %
                            (tag, i, col), kit.ROLE_ACCENT,
                            (cx, cy + sy * 0.42, cz),
                            (sx * 0.36, 0.22, sz * 1.12), mat,
                            bevel=0.018, segments=1)
                        sv.paint_col(cl, sv.YELLOW_SRGB)
                    if detail >= 3 and layer == 0 and col == 0:
                        bus = kit.box(
                            parts, 'freighter.ring.bus.%s.%02d' % (tag, i),
                            kit.ROLE_ARMOUR,
                            (cx, cy + 0.04, cz - sz * 0.48),
                            (sx * 0.72, 0.16, 0.12), mat)
                        sv.paint_col(bus, sv.COBALT_BAY_SRGB)


def _place_radiators(parts, stern_st, mat, l, detail):
    """Large FLAT §G3 radiator wings on drive house — sized for cover >= 99%."""
    z_h = l * 0.330
    yo = sf.section(stern_st, z_h)[2]
    fx = sf.flank_x(stern_st, z_h, yo)
    if fx <= 0.20:
        fx = 8.30
    hx, hy, hz = (10.40, 0.28, 10.00)
    inset = 0.20
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        loc_x = side * (fx - inset + hx * 0.5)
        loc_y = yo + 1.80
        hw.radiator_panel(parts, 'freighter.rad.h.%s' % tag, mat,
                          (loc_x, loc_y, z_h), (hx, hy, hz),
                          detail=min(detail, 2))
    if detail < 2:
        return
    z_v = l * 0.365
    yo_v = sf.section(stern_st, z_v)[2]
    fx_v = sf.flank_x(stern_st, z_v, yo_v)
    if fx_v <= 0.20:
        fx_v = 7.80
    vx, vy, vz = (0.30, 8.20, 9.80)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_panel(parts, 'freighter.rad.v.%s' % tag, mat,
                          (side * (fx_v - 0.10), yo_v, z_v),
                          (vx, vy, vz), detail=min(detail, 2))


def _fuel_tanks(parts, stern_st, mat, l, detail):
    """Heavy ribbed fuel drums with steel strap collars under drive house."""
    H = kit.ROLE_HULL
    n = _n(detail, 4, 4, 2, 0)
    if n < 1:
        return
    z_tank = l * 0.350
    keel = sf.bottom_y(stern_st, z_tank, 0.0)
    xs = (-3.20, 3.20, -5.65, 5.65)[:n]
    v_seg = 14 if detail >= 3 else 10
    for i, xx in enumerate(xs):
        cy = keel + _TANK_R * 0.45
        tank = kit.cyl(parts, 'freighter.fuel.%d' % i, H,
                       (xx, cy, z_tank),
                       _TANK_R, _TANK_LEN, mat,
                       rotation=sf.CYL_ALONG_Z, vertices=v_seg)
        sv.paint_col(tank, sv.DARK_STEEL_SRGB)
        if detail >= 2:
            # Yellow hazard retaining strap bands wrapping each fuel drum
            for bi, dz in enumerate((-1.60, 1.60)):
                band = kit.cyl(parts, 'freighter.fuel.band.%d.%d' % (i, bi),
                               kit.ROLE_ACCENT, (xx, cy, z_tank + dz),
                               _TANK_R + 0.12, 0.34, mat,
                               rotation=sf.CYL_ALONG_Z, vertices=v_seg)
                sv.paint_col(band, sv.YELLOW_DARK_SRGB)


def _port_mast(parts, mat, z_mast, detail):
    """Extra port-wing industrial lattice relay mast (functional asymmetry)."""
    H = kit.ROLE_HULL
    foot_y = _Y_UP - 0.14
    col_h = 5.40
    sv.bev_box(parts, 'freighter.mast.port.col', H,
               (-_WING_X, foot_y + col_h * 0.5, z_mast),
               (0.46, col_h, 0.46), mat, detail=min(detail, 2),
               bevel=0.032, col=sv.DARK_STEEL_SRGB)
    hw.relay_mast(parts, 'freighter.mast.port.cap', mat,
                  (-_WING_X, foot_y + col_h - 0.10, z_mast),
                  height=1.65, detail=min(detail, 2))
    if detail < 2:
        return
    hw.relay_mast(parts, 'freighter.mast.stbd', mat,
                  (_MID_X, _Y_UP - 0.10, z_mast + 4.40),
                  height=1.45, detail=min(detail, 2))


def _open_bay(parts, glow, hull_mat, glow_mat, z_bay, detail):
    """Open starboard tug bay (§G5) with cobalt back wall & yellow-and-soot tug."""
    H = kit.ROLE_HULL
    wall_x = 13.80
    yo = _Y_UP - 0.40
    # Three beveled bay walls (inboard, forward, aft) + no roof / no outboard wall
    sv.bev_box(parts, 'freighter.bay.wall.in', H,
               (wall_x, yo, z_bay),
               (0.36, 2.80, 6.60), hull_mat, detail=min(detail, 2),
               bevel=0.036, col=sv.SOOT_SRGB)
    sv.bev_box(parts, 'freighter.bay.wall.fwd', H,
               (wall_x + 2.25, yo, z_bay - 3.25),
               (4.50, 2.70, 0.30), hull_mat, detail=min(detail, 2),
               bevel=0.032, col=sv.DARK_STEEL_SRGB)
    sv.bev_box(parts, 'freighter.bay.wall.aft', H,
               (wall_x + 2.25, yo, z_bay + 3.25),
               (4.50, 2.70, 0.30), hull_mat, detail=min(detail, 2),
               bevel=0.032, col=sv.DARK_STEEL_SRGB)
    # Pad starts INBOARD of the wall and runs THROUGH it
    pad_x = wall_x + 1.85
    pad_y = yo - 1.32
    sv.bev_box(parts, 'freighter.bay.pad', H,
               (pad_x, pad_y, z_bay),
               (5.40, _PAD_H + 0.06, 6.00), hull_mat, detail=min(detail, 2),
               bevel=0.032, col=sv.DARK_STEEL_SRGB)
    sv.bev_box(parts, 'freighter.bay.keel-strut', H,
               (wall_x * 0.5, _Y_UP, z_bay),
               (wall_x + 0.60, 0.44, 0.90), hull_mat, detail=min(detail, 2),
               bevel=0.032, col=sv.DARK_STEEL_SRGB)
    if detail >= 2:
        # Illuminated recessed cobalt diagnostic bay wall + yellow safety rim
        sv.cobalt_bay(parts, glow, 'freighter.bay.interior',
                      hull_mat, glow_mat,
                      (wall_x + 0.16, yo + 0.10, z_bay),
                      (0.42, 1.80, 4.80), facing='starboard',
                      detail=min(detail, 2))
        sv.clad_panel(parts, 'freighter.bay.trim.fwd',
                      (wall_x + 4.35, yo, z_bay - 3.25),
                      (0.32, 2.40, 0.38), hull_mat, detail=min(detail, 2),
                      col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
        sv.clad_panel(parts, 'freighter.bay.trim.aft',
                      (wall_x + 4.35, yo, z_bay + 3.25),
                      (0.32, 2.40, 0.38), hull_mat, detail=min(detail, 2),
                      col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)

    # Detailed yellow-and-soot docked service tug intersecting the pad
    tbx, tby, tbz = _TUG_BODY
    craft_x = wall_x + 2.45
    craft_y = pad_y + (_PAD_H + 0.06) * 0.5 + tby * 0.5 - 0.14
    tug = kit.chamfer_block(parts, 'freighter.bay.tug.body', H,
                            (craft_x, craft_y, z_bay), _TUG_BODY, hull_mat,
                            chamfer=0.16, bevel=0.036 if detail >= 2 else 0.0)
    sv.paint_col(tug, sv.SOOT_SRGB)
    if detail >= 2:
        sv.clad_panel(parts, 'freighter.bay.tug.cabin',
                      (craft_x, craft_y + 0.42, z_bay - 1.10),
                      _TUG_CABIN, hull_mat, detail=min(detail, 2),
                      col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
        sv.bev_box(parts, 'freighter.bay.tug.tail', kit.ROLE_HULL,
                   (craft_x, craft_y, z_bay + 1.95),
                   _TUG_TAIL, hull_mat, detail=min(detail, 2),
                   bevel=0.028, col=sv.DARK_STEEL_SRGB)
        cr = sf.CARGO_CRATE[0]
        crate_y = pad_y + (_PAD_H + 0.06) * 0.5 + cr * 0.5 - 0.12
        cx0 = wall_x + 0.18 + cr * 0.5 - 0.10
        n_cr = 3 if detail >= 3 else 2
        for i, cz in enumerate((z_bay - 1.75, z_bay - 0.72, z_bay + 2.10)):
            if i >= n_cr:
                break
            sv.bev_box(parts, 'freighter.bay.crate.%d' % i, kit.ROLE_ACCENT,
                       (cx0, crate_y, cz), sf.CARGO_CRATE, hull_mat,
                       detail=min(detail, 2), bevel=0.028,
                       col=sv.YELLOW_DARK_SRGB if i % 2 == 0
                       else sv.STEEL_SRGB)


# ===========================================================================
# DETAIL-2+ FITTINGS
# ===========================================================================

def _place_workshops(parts, mat, z_bow_s, z_mid_s, z_bay, rep_d):
    """Protected workshop volumes on beveled spine pads."""
    H = kit.ROLE_HULL
    n = _n(rep_d, 4, 3, 0, 0)
    if n < 1:
        return
    zs = _fill_span(z_bow_s + 2.40, z_mid_s - 2.40, n, sf.WORKSHOP[2],
                    overlap=0.20)
    for i, cz in enumerate(zs):
        if _keepout(cz, z_bay, 4.00):
            continue
        side = -1.0 if (i % 2) == 0 else 1.0
        loc_x = side * 0.95
        pad_y = _Y_UP_CHORD + _PAD_H * 0.5 - 0.14
        sv.bev_box(parts, 'freighter.shop.pad.%02d' % i, H,
                   (loc_x, pad_y, cz),
                   (2.65, _PAD_H, sf.WORKSHOP[2] + 0.34), mat,
                   detail=rep_d, bevel=0.025, col=sv.DARK_STEEL_SRGB)
        wy = pad_y + _PAD_H * 0.5 + sf.WORKSHOP[1] * 0.5 - 0.12
        hw.workshop_volume(parts, 'freighter.shop.%02d' % i, mat,
                           (loc_x, wy, cz), detail=rep_d)


def _place_reels(parts, mat, z_bow_s, z_mid_s, z_bay, rep_d):
    """Heavy cable winch drums under lower wing chords."""
    n = _n(rep_d, 6, 5, 0, 0)
    if n < 1:
        return
    zs = _fill_span(z_bow_s + 2.00, z_mid_s - 2.00, n,
                    sf.CABLE_DRUM_R * 2.4, overlap=0.20)
    yo = _Y_LO - sf.CABLE_DRUM_R + 0.10
    for i, cz in enumerate(zs):
        if _keepout(cz, z_bay, 3.60):
            continue
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            if side > 0.0 and _keepout(cz, z_bay, 3.60):
                continue
            sv.cable_reel(parts, 'freighter.reel.%s.%02d' % (tag, i),
                          mat, (side * _MID_X, yo, cz), detail=rep_d)


def _place_utility(parts, mat, z_bow_s, z_mid_s, z_bay, rep_d):
    """Yellow access boxes along starboard mid wing."""
    H = kit.ROLE_HULL
    n = _n(rep_d, 6, 4, 0, 0)
    if n < 1:
        return
    zs = _fill_span(z_bow_s + 2.00, z_mid_s - 2.00, n, sf.UTILITY_BOX[2],
                    overlap=0.18)
    ux, uy, uz = sf.UTILITY_BOX
    for i, cz in enumerate(zs):
        if _keepout(cz, z_bay, 4.00):
            continue
        loc_x = _WING_X
        pad_y = _Y_UP_CHORD + _PAD_H * 0.5 - 0.14
        sv.bev_box(parts, 'freighter.util.pad.%02d' % i, H,
                   (loc_x, pad_y, cz),
                   (ux + 0.44, _PAD_H, uz + 0.24), mat,
                   detail=rep_d, bevel=0.022, col=sv.DARK_STEEL_SRGB)
        uy_c = pad_y + _PAD_H * 0.5 + uy * 0.5 - 0.12
        sv.utility_module(parts, 'freighter.util.%02d' % i, mat,
                          (loc_x, uy_c, cz), detail=rep_d)


def _service_band(parts, glow, hull_mat, glow_mat,
                  z_bow_s, z_mid_s, z_bay, detail, rep_d):
    """One starboard flank band: gantries, steel rails & recessed lamp bar."""
    H = kit.ROLE_HULL
    z0 = z_bow_s + 1.40
    z1 = z_mid_s - 1.40
    run = z1 - z0
    rail_y = _Y_UP_CHORD + 0.02
    sv.bev_box(parts, 'freighter.band.rail', H,
               (_WING_X, rail_y, (z0 + z1) * 0.5),
               (0.28, 0.20, run), hull_mat, detail=rep_d,
               bevel=0.020, col=sv.DARK_STEEL_SRGB)
    n_gantry = _n(detail, 5, 3, 0, 0)
    if n_gantry >= 1:
        gzs = _fill_span(z0 + 0.50, z1 - 0.50, n_gantry, sf.GANTRY_PITCH,
                         overlap=0.10)
        for i, cz in enumerate(gzs):
            if _keepout(cz, z_bay, 3.60):
                continue
            sv.gantry(parts, 'freighter.gantry.%02d' % i, hull_mat,
                      (_WING_X - 0.12, rail_y - 0.04, cz),
                      length=sf.GANTRY_PITCH, detail=rep_d)
            sv.access_rail(parts, 'freighter.rail.%02d' % i, hull_mat,
                           (_WING_X + 0.18, rail_y - 0.04, cz),
                           length=1.40, axis='z', detail=rep_d)
    # Recessed work lamps spaced cleanly along the yard band
    n_lamp = min(14, max(4, int(run / (sf.LAMP_SPACING * 1.8))))
    hw.lamp_bar(parts, glow, 'freighter.lamps', hull_mat, glow_mat,
                (_WING_X, rail_y + 0.14, (z0 + z1) * 0.5),
                count=n_lamp, axis='z', facing='up', detail=rep_d)
    sv.cable_run(parts, 'freighter.band.cable', hull_mat,
                 (_WING_X - 0.55, rail_y, (z0 + z1) * 0.5),
                 length=min(run, 14.00), axis='z', detail=rep_d)


def _place_office_gear(parts, bow_st, mat, l, detail):
    """Human-scale fittings on the yard office."""
    z_rack = l * -0.275
    ty = sf.top_y(bow_st, z_rack, 0.0)
    hw.beacon_rack(parts, 'freighter.office.beacons', mat,
                   (1.40, ty + 0.06, z_rack), count=5, detail=detail)
    z_rail = l * -0.275
    ty_r = sf.top_y(bow_st, z_rail, -1.60)
    sv.access_rail(parts, 'freighter.office.rail', mat,
                   (-1.60, ty_r - 0.02, z_rail),
                   length=2.40, axis='z', detail=detail)


def _place_house_gear(parts, stern_st, mat, l, detail):
    """Diagnostic plates & tool pods on the drive house."""
    z_panel = l * 0.300
    yo = sf.section(stern_st, z_panel)[2]
    fx = sf.flank_x(stern_st, z_panel, yo)
    if fx > 0.20:
        hw.diag_panel(parts, 'freighter.house.diag.s', mat,
                      (fx + 0.01, yo + 0.45, z_panel),
                      facing='starboard', detail=detail)
        hw.diag_panel(parts, 'freighter.house.diag.p', mat,
                      (-(fx + 0.01), yo + 0.45, z_panel),
                      facing='port', detail=detail)
    z_pod = l * 0.285
    ty = sf.top_y(stern_st, z_pod, 1.40)
    hw.tool_pod(parts, 'freighter.house.pod', mat,
                (1.40, ty + sf.TOOL_POD[1] * 0.5 - 0.08, z_pod),
                detail=detail)
