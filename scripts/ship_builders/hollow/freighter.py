"""Hollow Reach Freighter — DEEP-RIM PROVISION CARRIER (Pass C overhaul).

Bible §5.2 Freighter: "A deep-rim provision carrier with shielded holds,
fuel bladders, and sensor masts carried far from the noisy drives;
enormous, slow, and externally serviced."

Pass C Upgrades:
- Smooth beveled carrier watch-hull loft with heavy zone bulkhead collars &
  structural hull ribs breaking up the 78 u span cleanly.
- Sculpted beveled shielded-hold racks with mauve containment frame arches,
  capped cleanly per LOD so lod0 <= 60k, lod1 <= 24k, lod2 <= 8k, lod3 <= 4k.
- Quilted smooth cryogenic fuel bladders along the ventral keel spine (+
  starboard extra bladder functional asymmetry).
- Braced forward-only tall listening masts (14.0 u bow + 9.0 u mid, far from
  the noisy stern drives!) with smooth 24-side parabolic cold-blue dish ears.
- Sculpted bow shuttered sensor superstructure + ventral external docking bay
  + open starboard §G5 transfer bay with beveled tender craft & nested hold.
- Armored stern engine house with flat beveled thermal radiator wings (§G3)
  and 8 large true hollow glowing stern drive bells.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import hardware as hw
from . import shroud as sh
from . import surface as sf


# Absolute modules. Never multiply by l, b or h.
_MAST_PRI = 14.00
_MAST_MID = 9.00
_HOLD_OVER = 0.20
_BAY_KEEP = 4.60
_CRAFT_BODY = (1.14, 0.50, 2.24)
_CRAFT_NOSE = (0.76, 0.40, 0.76)
_CRAFT_TAIL = (0.64, 0.36, 0.54)
_PAD_T = 0.24


# ===========================================================================
# STATION LIST
# ===========================================================================

def _freighter_stations(l):
    """Long sealed carrier watch-hull loft. Absolute half-extents."""
    return [
        sf.fair(l * -0.448, 4.25, 3.40, 0.12),  # nose
        sf.fair(l * -0.360, 5.10, 3.90, 0.09),
        sf.fair(l * -0.246, 5.85, 4.25, 0.06),  # bow / mid seam
        sf.fair(l * -0.120, 6.30, 4.45, 0.04),
        sf.fair(l * -0.010, 6.55, 4.60, 0.02),
        sf.fair(l *  0.110, 6.50, 4.55, 0.00),
        sf.fair(l *  0.213, 6.15, 4.35, 0.00),  # mid / stern seam
        sf.fair(l *  0.330, 5.70, 4.05, 0.00),
        sf.fair(l *  0.410, 5.35, 3.78, 0.00),
        sf.fair(l *  0.470, 5.55, 3.92, 0.00),  # transom
    ]


# ===========================================================================
# COUNTS AND SPANS
# ===========================================================================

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


def _keepout(z, centre, radius):
    return abs(z - centre) < radius


def _min_skin(stations, z0, z1, samples=9):
    """Min straight-flank half-extents on [z0, z1]."""
    hw_m = 1e9
    st_h = 1e9
    fw_m = 1e9
    yo_s = 0.0
    n = max(int(samples), 2)
    for i in range(n):
        z = z0 + (z1 - z0) * i / float(n - 1)
        hw_v, hh_v, yo, ch = sf.section(stations, z)
        ch = sf.clamped(hw_v, hh_v, ch)
        hw_m = min(hw_m, hw_v)
        st_h = min(st_h, hh_v - ch)
        fw_m = min(fw_m, hw_v - ch)
        yo_s += yo
    return hw_m, st_h, fw_m, yo_s / float(n)


def _fill_span(z0, z1, n, length, overlap=_HOLD_OVER):
    """Return centres that place n modules of ``length`` inside [z0, z1]."""
    n = max(1, int(n))
    span = z1 - z0
    if n == 1 or span <= length:
        return ((z0 + z1) * 0.5,)
    pitch = (span - length) / float(n - 1)
    if pitch < length - overlap:
        pitch = length - overlap
    cz0 = z0 + length * 0.5
    return tuple(cz0 + i * pitch for i in range(n))


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Hollow Reach provision carrier (freighter class)."""
    H = kit.ROLE_HULL
    _ = (b, h)

    st = _freighter_stations(l)

    z_nose = l * -0.448
    z_bow_s = l * -0.246
    z_mid_s = l *  0.213
    z_trans = l *  0.470
    z_bay = l *  0.055
    z_dock = z_nose + 2.60
    z_mast_bow = l * -0.340
    z_mast_mid = l * -0.095

    # ── SEALED BEVELED CARRIER LOFT (always) ─────────────────────────────
    sh.beveled_loft(parts, 'freighter.hull', H, st, hull_mat,
                    detail=detail, bevel=0.055, col=sh.HULL_MID_SRGB)

    # ── DRIVE FACE (always): 8 hollow baffled glowing nozzles ────────────
    d_hw, d_hh, d_yo, _ = sf.section(st, z_trans)
    hw.drive_face(parts, glow, 'freighter.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_trans), d_hw, d_hh,
                  nozzles=8, depth=0.84, detail=detail)

    # ── §G3 RADIATORS (always): large flat slabs + armored roots ─────────
    _place_radiators(parts, st, hull_mat, l, detail)

    # ── HOLD BATTERY (always): provision identity at every LOD ───────────
    _place_holds(parts, st, hull_mat, z_bow_s, z_mid_s, z_bay, detail)

    # ── §G2 MASTS (always): bow 14.00 + mid 9.00. Never on the stern. ───
    _place_masts(parts, st, hull_mat, z_mast_bow, z_mast_mid, detail)

    # ── BOW SENSOR + VENTRAL EXTERNAL COLLAR (always) ────────────────────
    _bow_sensor(parts, glow, st, hull_mat, glow_mat, z_nose, z_bow_s,
                z_dock, detail)

    if detail < 1:
        return

    # ── ONE LARGE WRAP DRAPE A SIDE + DORSAL/VENTRAL SPINES (detail 1+) ──
    _place_wraps_and_spines(parts, st, hull_mat, z_bow_s, z_mid_s, detail)

    # ── HEAVY ZONE COLLARS + HULL RIBS (detail 1+) ───────────────────────
    _place_seams(parts, st, hull_mat, z_bow_s, z_mid_s, detail)

    # ── KEEL FUEL BLADDERS (detail 1+): mid/keel, away from stern drive ──
    _place_bladders(parts, st, hull_mat, z_bow_s, z_mid_s, detail)

    # ── §G5 OPEN TRANSFER BAY + TENDER CRAFT (detail 1+) ─────────────────
    _open_bay(parts, hull_mat, z_bay, detail)

    if detail < 2:
        return

    # ── STERN ENGINE HOUSE SHROUD (detail 2+) ────────────────────────────
    _stern_house(parts, st, hull_mat, z_mid_s, z_trans, detail)

    # ── BOW/MID SENSOR ARRAYS + COMMAND CITADEL LANTERNS (detail 2+) ─────
    _sensor_band(parts, glow, st, hull_mat, glow_mat, l, detail)

    if detail < 3:
        return

    # ── SECOND BURIED LANTERN IN MID WATCH BUNKER (detail 3) ─────────────
    z_ln = l * -0.045
    ty_ln = sf.top_y(st, z_ln, 0.12)
    sh.chamfer_bev(parts, 'freighter.mid.citadel', H,
                   (0.12, ty_ln + 0.42, z_ln),
                   (2.80, 1.05, 4.60), hull_mat,
                   chamfer=0.28, detail=detail, bevel=0.040,
                   col=sh.HULL_DARK_SRGB)
    hw.buried_lantern(parts, glow, 'freighter.lantern.mid', hull_mat,
                      glow_mat, (0.12, ty_ln + 0.92, z_ln),
                      facing='up', detail=detail)


# ===========================================================================
# HOLDS / BLADDERS / WRAPS
# ===========================================================================

def _place_holds(parts, st, mat, z_bow_s, z_mid_s, z_bay, detail):
    """Repeated absolute shielded holds along mid with mauve rack frames.

    Caps per-hold repeat detail at 2 for lod0 (beveled body + recessed hatch)
    so 110+ holds stay richly beveled while total freighter lod0 stays well
    under the 60,000-triangle contract limit.
    """
    H = kit.ROLE_HULL
    sz = sf.SHIELDED_HOLD[2]
    z0 = z_bow_s + 1.80
    z1 = z_mid_s - 1.80

    if detail < 1:
        zs = (z_bow_s + 6.40, (z_bow_s + z_mid_s) * 0.42, z_mid_s - 7.20)
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            for i, cz in enumerate(zs):
                if side > 0.0 and _keepout(cz, z_bay, _BAY_KEEP):
                    continue
                yo = sf.section(st, cz)[2]
                fx = sf.flank_x(st, cz, yo)
                if fx <= 0.20:
                    fx = 5.85
                kit.box(parts, 'freighter.hold-mass.%s.%d' % (tag, i), H,
                        (side * (fx + 0.35), yo, cz),
                        (2.25, 1.55, 5.80), mat)
        return

    n_z = _n(detail, 14, 9, 6, 0)
    n_col = _n(detail, 2, 2, 1, 0)
    n_ly = _n(detail, 2, 1, 1, 0)
    rep_d = 2 if detail >= 3 else (1 if detail == 2 else 0)
    if n_z < 1:
        return
    zs = _fill_span(z0, z1, n_z, sz, overlap=_HOLD_OVER)
    x_off = (0.44, 1.40)
    y_off = (-0.18, 0.52)

    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        for zi, cz in enumerate(zs):
            if side > 0.0 and _keepout(cz, z_bay, _BAY_KEEP):
                continue
            for ci in range(n_col):
                for li in range(n_ly):
                    yo = sf.section(st, cz)[2] + y_off[li]
                    fx = sf.flank_x(st, cz, yo)
                    if fx <= 0.20:
                        fx = 5.85
                    loc_x = side * (fx + x_off[ci])
                    hw.shielded_hold(parts, 'freighter.hold.%s.%d.%d.%d' %
                                     (tag, zi, ci, li), mat,
                                     (loc_x, yo, cz), detail=rep_d)

    # Longitudinal mauve containment rails & bulkhead clamp frames tying the
    # hold racks cleanly to the carrier hull (detail 2+)
    if detail >= 2:
        zc = 0.5 * (z0 + z1)
        span = (z1 - z0) * 0.94
        hw_m = _min_skin(st, z0, z1)[0]
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            sh.bev_box(parts, 'freighter.hold-rail.top.' + tag,
                       kit.ROLE_ARMOUR,
                       (side * (hw_m + 0.96), 1.08, zc),
                       (2.10, 0.28, span), mat,
                       detail=detail, bevel=0.030, col=sh.WRAP_MAUVE_SRGB)
            sh.bev_box(parts, 'freighter.hold-rail.bot.' + tag,
                       kit.ROLE_HULL,
                       (side * (hw_m + 0.92), -0.78, zc),
                       (2.05, 0.30, span), mat,
                       detail=detail, bevel=0.030, col=sh.HULL_DARK_SRGB)
        if detail >= 3:
            for bi, bz in enumerate((z0 + 4.0, (z0 + z1) * 0.5 - 3.5,
                                     z1 - 4.0)):
                for side, tag in ((-1.0, 'p'), (1.0, 's')):
                    if side > 0.0 and _keepout(bz, z_bay, _BAY_KEEP):
                        continue
                    fx = sf.flank_x(st, bz, 0.0)
                    sh.bev_box(parts, 'freighter.hold-frame.%s.%d' % (tag, bi),
                               kit.ROLE_TRIM,
                               (side * (fx + 1.05), 0.16, bz),
                               (2.35, 2.15, 0.42), mat,
                               detail=detail, bevel=0.028,
                               col=sh.TRIM_STEEL_SRGB)


def _place_bladders(parts, st, mat, z_bow_s, z_mid_s, detail):
    """Smooth quilted keel fuel bladders + extra starboard asymmetry."""
    H = kit.ROLE_HULL
    n = _n(detail, 8, 4, 3, 0)
    if n < 1:
        return
    sz = sf.FUEL_BLADDER[2]
    z0 = z_bow_s + 3.20
    z1 = z_mid_s - 4.80
    zs = _fill_span(z0, z1, n, sz, overlap=0.18)
    cz_k = (z0 + z1) * 0.5
    by_k = sf.bottom_y(st, cz_k, 0.0)

    sh.chamfer_bev(parts, 'freighter.keel.bladder-spine', H,
                   (0.0, by_k + 0.06, cz_k),
                   (2.60, 0.54, (z1 - z0) * 0.96), mat,
                   chamfer=0.16, detail=detail, bevel=0.036,
                   col=sh.HULL_DARK_SRGB)
    blad_d = 3 if detail >= 3 else (2 if detail == 2 else 1)
    for i, cz in enumerate(zs):
        by = sf.bottom_y(st, cz, 0.0)
        hw.fuel_bladder(parts, 'freighter.bladder.%d' % i, mat,
                        (0.0, by + 0.06, cz), detail=blad_d)
    if detail < 2:
        return
    # Functional asymmetry: extra starboard fuel bladder + manifold shroud
    cz_a = zs[min(2, len(zs) - 1)] + 0.40
    by_a = sf.bottom_y(st, cz_a, 0.60)
    hw.fuel_bladder(parts, 'freighter.bladder.stbd-extra', mat,
                    (0.68, by_a + 0.08, cz_a), detail=blad_d)


def _place_wraps_and_spines(parts, st, mat, z_bow_s, z_mid_s, detail):
    """Large mid wrap carapaces (wave-46 value contrast) + dorsal armor spine."""
    z0 = z_bow_s + 2.40
    z1 = z_mid_s - 2.40
    hw_m, st_h, fw_m, yo_m = _min_skin(st, z0, z1)
    if hw_m <= 0.40 or st_h <= 0.40:
        return
    face_w = (z1 - z0) * 0.90
    face_h = st_h * 2.0 * 0.94
    th = 0.48
    cz = (z0 + z1) * 0.5
    hw_peak = sf.section(st, cz)[0]
    for side, facing, tag in ((1.0, 'starboard', 's'), (-1.0, 'port', 'p')):
        loc_x = side * (hw_peak - 0.12)
        sh.wrap_panel(parts, 'freighter.wrap.%s' % tag, mat,
                      (loc_x, yo_m, cz),
                      size=(face_w, face_h, th), facing=facing,
                      detail=detail)
    if detail >= 2:
        # Dorsal armored provision deck carapace & flanking wrap shoulders
        ty = sf.top_y(st, cz, 0.0)
        sh.chamfer_bev(parts, 'freighter.dorsal.deck', kit.ROLE_HULL,
                       (0.0, ty + 0.14, cz),
                       (fw_m * 1.56, 0.66, face_w * 0.94), mat,
                       chamfer=0.22, detail=detail, bevel=0.040,
                       col=sh.HULL_DARK_SRGB)
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            sh.bev_box(parts, 'freighter.dorsal.shoulder.' + tag,
                       kit.ROLE_ARMOUR,
                       (side * (fw_m * 0.88), ty + 0.08, cz),
                       (0.95, 0.52, face_w * 0.88), mat,
                       detail=detail, bevel=0.036, col=sh.WRAP_MAUVE_SRGB)


def _place_seams(parts, st, mat, z_bow_s, z_mid_s, detail):
    """Heavy structural zone bulkhead collars and intermediate hull ribs."""
    for tag, zs in (('bow', z_bow_s), ('stern', z_mid_s)):
        sh.seam_collar(parts, 'freighter.collar.' + tag, st, zs,
                       mat, over=0.24, thick=0.72, detail=detail,
                       col=sh.TRIM_STEEL_SRGB)
        if detail >= 2:
            ty = sf.top_y(st, zs, 0.0)
            sh.shutter_seam(parts, 'freighter.seam.%s.top' % tag, mat,
                            (0.0, ty + 0.14, zs),
                            size=(1.80, 0.36, 0.40), detail=detail)
    if detail >= 2:
        for ri, zr in enumerate((-30.0, -10.5, 4.0, 26.5, 34.0)):
            sh.seam_collar(parts, 'freighter.rib.%d' % ri, st, zr,
                           mat, over=0.14, thick=0.44, detail=detail,
                           col=sh.HULL_DARK_SRGB)


# ===========================================================================
# MASTS / BOW / BAY / STERN
# ===========================================================================

def _place_masts(parts, st, mat, z_bow, z_mid, detail):
    """Bow G2 mast 14.00 and mid mast 9.00 — carried FAR from noisy drives!"""
    specs = (
        ('freighter.mast.bow', 0.0,  z_bow, _MAST_PRI, (-0.25, 0.14, -0.96), 1.6),
        ('freighter.mast.mid', 0.65, z_mid, _MAST_MID, ( 0.38, 0.16, -0.91), 1.3),
    )
    for name, mx, mz, mlen, df, sc in specs:
        ty = sf.top_y(st, mz, mx)
        p_h = 0.72 * sc
        sh.chamfer_bev(parts, name + '.bastion', kit.ROLE_HULL,
                       (mx, ty + p_h * 0.5 - 0.16, mz),
                       (1.40 * sc, p_h, 1.75 * sc), mat,
                       chamfer=0.20 * sc, detail=detail, bevel=0.036,
                       col=sh.HULL_DARK_SRGB)
        root_y = ty + p_h - 0.14
        hw.sensor_root(parts, name, mat, (mx, root_y, mz), detail=detail)
        mast_base = (mx, root_y + 0.10, mz)
        sh.listening_mast(parts, name, mat, mast_base,
                          length=mlen, facing='up', detail=detail,
                          dish=(detail >= 3), dish_facing=df,
                          dish_radius=0.42 if mlen > 10 else 0.34)
        if detail >= 2:
            # Heavy tripod structural guy-stays anchoring towering carrier masts
            stay_top = (mx, mast_base[1] + mlen * 0.32, mz)
            sx = 1.65 * sc
            sz = 2.10 * sc
            for si, (dx, dz) in enumerate(((-sx, -sz), (sx, -sz), (0.0, sz))):
                ax = mx + dx
                az = mz + dz
                ay = sf.top_y(st, az, ax) - 0.14
                sh.angled_strut(parts, '%s.stay.%d' % (name, si),
                                kit.ROLE_TRIM, (ax, ay, az), stay_top, mat,
                                radius=0.11, detail=detail,
                                col=sh.TRIM_STEEL_SRGB)


def _bow_sensor(parts, glow, st, hull_mat, glow_mat, z_nose, z_bow_s,
                z_dock, detail):
    """Shuttered bow sensor superstructure + ventral external docking bay."""
    H = kit.ROLE_HULL
    hw_n, hh_n, yo_n, _ = sf.section(st, z_nose)
    sh.shutter_bank(parts, 'freighter.bow.shutter', hull_mat,
                    (0.0, yo_n, z_nose + 0.04),
                    size=(hw_n * 2.0 * 0.90, hh_n * 2.0 * 0.86, 0.26),
                    facing='nose', detail=detail)

    if detail >= 2:
        # Heavy armored bow prow brow & cheek fairings
        for sign, tag in ((1.0, 'top'), (-1.0, 'bot')):
            sh.bev_box(parts, 'freighter.bow.brow.' + tag, kit.ROLE_ARMOUR,
                       (0.0, yo_n + sign * (hh_n + 0.08), z_nose + 1.80),
                       (hw_n * 1.78, 0.62, 4.40), hull_mat,
                       detail=detail, bevel=0.044, col=sh.WRAP_MAUVE_SRGB)
        z_bm = 0.5 * (z_nose + z_bow_s)
        hw_b, hh_b, yo_b, _ = sf.section(st, z_bm)
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            sh.chamfer_bev(parts, 'freighter.bow.cheek.' + tag, H,
                           (side * (hw_b + 0.04), yo_b, z_bm),
                           (0.86, hh_b * 1.12, 10.60), hull_mat,
                           chamfer=0.22, detail=detail, bevel=0.042,
                           col=sh.HULL_DARK_SRGB)

    # Ventral external berth pad + fleet docking collar behind shutter
    by = sf.bottom_y(st, z_dock, 0.0)
    sh.chamfer_bev(parts, 'freighter.berth.pad', H,
                   (0.0, by + 0.04, z_dock),
                   (2.80, 0.44, 3.00), hull_mat,
                   chamfer=0.18, detail=detail, bevel=0.032,
                   col=sh.HULL_DARK_SRGB)
    hw.docking_collar(parts, glow, 'freighter.collar', hull_mat, glow_mat,
                      (0.0, by - 0.08, z_dock), facing='down',
                      detail=detail)
    if detail >= 1:
        sh.shutter_bank(parts, 'freighter.collar.shutter', hull_mat,
                        (0.0, by + 0.02, z_dock),
                        size=(1.96, 1.96, 0.18), facing='down',
                        detail=detail)


def _place_radiators(parts, st, mat, l, detail):
    """Large FLAT thermal radiator wings on stern flanks + armored root fairings."""
    z_h = l * 0.360
    yo = sf.section(st, z_h)[2]
    fx = sf.flank_x(st, z_h, yo)
    if fx <= 0.20:
        fx = 5.45
    hx, hy, hz = (11.40, 0.26, 15.60)
    inset = 0.24
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        loc_x = side * (fx - inset + hx * 0.5)
        loc_y = yo + 0.85
        hw.radiator_panel(parts, 'freighter.rad.%s' % tag, mat,
                          (loc_x, loc_y, z_h), (hx, hy, hz),
                          detail=detail)
        if detail >= 2:
            sh.chamfer_bev(parts, 'freighter.rad.root.%s' % tag,
                           kit.ROLE_ARMOUR,
                           (side * (fx + 0.15), loc_y, z_h),
                           (1.45, 1.25, hz * 0.88), mat,
                           chamfer=0.22, detail=detail, bevel=0.042,
                           col=sh.WRAP_MAUVE_SRGB)


def _stern_house(parts, st, mat, z_mid_s, z_trans, detail):
    """Armored stern propulsion superstructure isolating the noisy drives."""
    z_sc = 0.5 * (z_mid_s + z_trans)
    s_len = (z_trans - z_mid_s) * 0.86
    ty = sf.top_y(st, z_sc, 0.0)
    by = sf.bottom_y(st, z_sc, 0.0)
    sh.chamfer_bev(parts, 'freighter.stern.dorsal', kit.ROLE_HULL,
                   (0.0, ty + 0.42, z_sc),
                   (4.40, 1.25, s_len), mat,
                   chamfer=0.34, detail=detail, bevel=0.045,
                   col=sh.HULL_DARK_SRGB)
    sh.chamfer_bev(parts, 'freighter.stern.ventral', kit.ROLE_HULL,
                   (0.0, by - 0.36, z_sc),
                   (3.80, 1.15, s_len), mat,
                   chamfer=0.30, detail=detail, bevel=0.045,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 3:
        sh.shutter_bank(parts, 'freighter.stern.vent', mat,
                        (0.0, ty + 1.02, z_sc + 1.20),
                        size=(2.60, 4.40, 0.22), facing='up', detail=detail)


def _open_bay(parts, mat, z_bay, detail):
    """Open starboard §G5 transfer bay with beveled tender shuttle + nested hold."""
    H = kit.ROLE_HULL
    wall_x = 6.45
    yo = 0.20

    sh.bev_box(parts, 'freighter.bay.wall.in', H,
               (wall_x, yo, z_bay), (0.42, 2.60, 6.40), mat,
               detail=detail, bevel=0.032, col=sh.HULL_DARK_SRGB)
    for tag, zz in (('fwd', z_bay - 3.10), ('aft', z_bay + 3.10)):
        sh.chamfer_bev(parts, 'freighter.bay.wall.' + tag, H,
                       (wall_x + 1.95, yo, zz), (3.90, 2.50, 0.34), mat,
                       chamfer=0.14, detail=detail, bevel=0.030,
                       col=sh.HULL_MID_SRGB)
    if detail >= 2:
        # Half-canopy overhead gantry hood (outboard stays fully open!)
        sh.bev_box(parts, 'freighter.bay.canopy', kit.ROLE_ARMOUR,
                   (wall_x + 1.25, yo + 1.25, z_bay),
                   (2.60, 0.30, 6.50), mat,
                   detail=detail, bevel=0.028, col=sh.WRAP_MAUVE_SRGB)
        sh.shutter_bank(parts, 'freighter.bay.door', mat,
                        (wall_x + 0.22, yo, z_bay),
                        size=(5.40, 2.10, 0.20), facing='starboard',
                        detail=detail)

    # Cradle pad starting inboard & running through wall + keel strut
    pad_x = wall_x + 1.65
    pad_y = yo - 1.20
    sh.bev_box(parts, 'freighter.bay.pad', H,
               (pad_x, pad_y, z_bay), (5.20, _PAD_T, 5.80), mat,
               detail=detail, bevel=0.028, col=sh.TRIM_STEEL_SRGB)
    sh.bev_box(parts, 'freighter.bay.keel-strut', H,
               (wall_x * 0.50, yo - 0.42, z_bay),
               (wall_x + 0.50, 0.42, 1.10), mat,
               detail=detail, bevel=0.028, col=sh.HULL_DARK_SRGB)

    # Sculpted human-scale transfer shuttle anchored solidly to the cradle pad
    tby = _CRAFT_BODY[1]
    craft_x = wall_x + 2.25
    craft_y = pad_y + _PAD_T * 0.5 + tby * 0.5 - 0.14
    sh.chamfer_bev(parts, 'freighter.bay.craft.body', H,
                   (craft_x, craft_y, z_bay), _CRAFT_BODY, mat,
                   chamfer=0.10, detail=detail, bevel=0.022,
                   col=sh.HULL_MID_SRGB)
    if detail < 2:
        return
    sh.bev_box(parts, 'freighter.bay.craft.nose', kit.ROLE_ARMOUR,
               (craft_x, craft_y + 0.05, z_bay - 0.94), _CRAFT_NOSE, mat,
               detail=detail, bevel=0.018, col=sh.WRAP_MAUVE_SRGB)
    sh.bev_box(parts, 'freighter.bay.craft.tail', H,
               (craft_x, craft_y, z_bay + 0.98), _CRAFT_TAIL, mat,
               detail=detail, bevel=0.018, col=sh.HULL_DARK_SRGB)
    if detail < 3:
        return
    hy = sf.SHIELDED_HOLD[1]
    hw.shielded_hold(parts, 'freighter.bay.hold', mat,
                     (wall_x + 1.15, pad_y + _PAD_T * 0.5 + hy * 0.5 - 0.14,
                      z_bay + 1.75),
                     detail=2)


def _sensor_band(parts, glow, st, hull_mat, glow_mat, l, detail):
    """Forward passive arrays and bow buried command lantern bunker."""
    z_arr = l * -0.365
    ty = sf.top_y(st, z_arr, 0.0)
    hw.passive_array(parts, 'freighter.array.bow', hull_mat,
                     (0.0, ty + 0.08, z_arr),
                     count=10, axis='z', detail=detail)
    yo = sf.section(st, z_arr)[2]
    fx = sf.flank_x(st, z_arr, yo)
    if fx > 0.30:
        n_flank = 6 if detail >= 3 else 3
        hw.passive_array(parts, 'freighter.array.bow.s', hull_mat,
                         (fx + 0.04, yo + 0.65, z_arr),
                         count=n_flank, axis='z', detail=detail)
        hw.passive_array(parts, 'freighter.array.bow.p', hull_mat,
                         (-(fx + 0.04), yo + 0.65, z_arr),
                         count=n_flank, axis='z', detail=detail)

    z_ln = l * -0.295
    ty_ln = sf.top_y(st, z_ln, 0.18)
    sh.chamfer_bev(parts, 'freighter.bow.citadel', kit.ROLE_HULL,
                   (0.18, ty_ln + 0.38, z_ln),
                   (2.40, 0.92, 3.80), hull_mat,
                   chamfer=0.24, detail=detail, bevel=0.036,
                   col=sh.HULL_DARK_SRGB)
    hw.buried_lantern(parts, glow, 'freighter.lantern.bow', hull_mat,
                      glow_mat, (0.18, ty_ln + 0.82, z_ln),
                      facing='up', detail=detail)
