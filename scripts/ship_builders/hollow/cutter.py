"""Hollow Reach Cutter — PATIENT PICKET (Pass C full geometry overhaul).

Bible §5.2: "A patient picket with docking collar hidden behind shutters
and multiple passive arrays."

Construction logic: CLOSED SHELL, SHUTTERED. Sealed sculpted oblong watch-hull
under draped dusk-mauve wrap carapaces, armored bow picket shroud hiding the
docking collar behind beveled louver shutters, dorsal vigil deckhouse with one
hooded buried command lantern, reinforced sensor root carrying a 3.20 u tall
listening mast with smooth parabolic dish ear, multiple passive sensor arrays,
and a quiet 4-nozzle hollow baffled stern drive.

STATIONS (z as fractions of l=11.0; half-extents ABSOLUTE):
    Loft bow at l*-0.490 = -5.390; transom at l*+0.470 = +5.170.
    Bow/mid seam at l*-0.250; mid/stern seam at l*+0.220.
    Max core half-beam 1.24, half-height 0.84.

OUTLINE-BREAKER (§G2): listening_mast length=3.20 >= 0.15*l = 1.65 (29.1%).
EMISSIVE BUDGET (<= 5%, dim mauve only): 4 recessed hollow drive cores + 1
buried command lantern. Zero window rows.

DETAIL LADDER:
    3  full Pass C bevels (segments=2), parabolic dish, braced mast, full arrays
    2  half slat/vane counts, 1-seg bevels, all primary equipment kept
    1  loft + wraps + mast shaft + shutter + collar + drive
    0  loft + drive
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import hardware as hw
from . import shroud as sh
from . import surface as sf


# Absolute module sizes. Never multiplied by ship l, b or h.
_MAST_LEN = 3.20
_BURY = 0.10
_WRAP_LAP = 0.03


# ===========================================================================
# STATION LIST
# ===========================================================================

def _cutter_stations(l, b, h):
    """Sealed oblong watch-hull loft with sculpted prow & stern taper."""
    _ = (b, h)
    return [
        sf.fair(l * -0.490, 1.00, 0.82, 0.00),  # bow picket face
        sf.fair(l * -0.430, 1.08, 0.84, 0.01),
        sf.fair(l * -0.340, 1.14, 0.82, 0.01),
        sf.fair(l * -0.250, 1.18, 0.78, 0.00),  # bow/mid seam
        sf.fair(l * -0.110, 1.24, 0.80, 0.01),  # forward watch swell
        sf.fair(l *  0.050, 1.22, 0.78, 0.01),  # mid watch swell
        sf.fair(l *  0.220, 1.14, 0.72, 0.00),  # mid/stern seam
        sf.fair(l *  0.340, 1.02, 0.62, 0.00),
        sf.fair(l *  0.420, 0.92, 0.56, 0.00),
        sf.fair(l *  0.470, 0.86, 0.52, 0.00),  # transom
    ]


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


def _seat_flank_array(parts, stations, name, mat, side, z, count, detail,
                      y_off=0.0):
    """Bury one passive-array run in a beveled flank blister at station z."""
    sec = sf.section(stations, z)
    y = sec[2] + y_off
    fx = sf.flank_x(stations, z, y)
    if fx < 0.16:
        fx = sec[0] * 0.92
    # Beveled sensor blister mounting pad
    if detail >= 2:
        run_len = max(0.22 * count + 0.34, 0.80)
        sh.bev_box(parts, name + '.blister', kit.ROLE_HULL,
                   (side * (fx - 0.04), y, z),
                   (0.20, 0.30, run_len), mat,
                   detail=detail, bevel=0.022, col=sh.HULL_DARK_SRGB)
    x = side * (fx + 0.04)
    hw.passive_array(parts, name, mat, (x, y, z),
                     count=count, axis='z', detail=detail)


def _seat_dorsal_array(parts, stations, name, mat, z, count, detail, x=0.0):
    """Bury one passive-array run on a dorsal mounting pad at station z."""
    ty = sf.top_y(stations, z, x)
    if detail >= 2:
        run_len = max(0.22 * count + 0.32, 0.72)
        sh.bev_box(parts, name + '.pad', kit.ROLE_HULL,
                   (x, ty - 0.02, z),
                   (0.28, 0.12, run_len), mat,
                   detail=detail, bevel=0.018, col=sh.HULL_DARK_SRGB)
    hw.passive_array(parts, name, mat, (x, ty + 0.02, z),
                     count=count, axis='z', detail=detail)


# ===========================================================================
# STRUCTURAL SUB-ASSEMBLIES
# ===========================================================================

def _bow_picket_shroud(parts, glow, hull_mat, glow_mat, stations, z_loft0,
                       z_bow_s, detail):
    """Armored bow picket cowl, hidden docking collar, and louver shutter."""
    sec_b = sf.section(stations, z_loft0)
    collar_loc = (0.0, sec_b[2], z_loft0)
    hw.docking_collar(parts, glow, 'cutter.collar', hull_mat, glow_mat,
                      collar_loc, facing='nose', detail=detail)

    bar_d = (sf.COLLAR_BORE + 0.14) * 2.0
    shut_w = max(sf.SHUTTER_BANK[0], min(sec_b[0] * 2.0 * 0.94, bar_d * 1.08))
    shut_h = max(sf.SHUTTER_BANK[1], min(sec_b[1] * 2.0 * 0.96, bar_d * 1.04))
    shut_t = max(sf.SHUTTER_BANK[2], 0.16)
    sh.shutter_bank(parts, 'cutter.picket', hull_mat, collar_loc,
                    size=(max(shut_w, 0.24), max(shut_h, 0.24), shut_t),
                    facing='nose', detail=detail)

    if detail < 2:
        return

    # Armored prow hood cheeks framing the bow shutter bay (top, bottom, sides)
    z_hood = z_loft0 + 0.42
    hw_h, hh_h, yo_h, _ = sf.section(stations, z_hood)
    for sign, tag in ((1.0, 'top'), (-1.0, 'bot')):
        sh.bev_box(parts, 'cutter.bow.cowl.' + tag, kit.ROLE_ARMOUR,
                   (0.0, yo_h + sign * (hh_h - 0.04), z_hood - 0.14),
                   (hw_h * 1.62, 0.18, 0.96), hull_mat,
                   detail=detail, bevel=0.026, col=sh.WRAP_MAUVE_SRGB)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'cutter.bow.cheek.' + tag, kit.ROLE_HULL,
                   (side * (hw_h - 0.02), yo_h, z_hood - 0.10),
                   (0.20, hh_h * 1.38, 1.04), hull_mat,
                   detail=detail, bevel=0.024, col=sh.HULL_DARK_SRGB)

    # Bow flanking sensor louver slits + dorsal fore-sensor cap
    z_bm = 0.5 * (z_loft0 + z_bow_s)
    ty_b = sf.top_y(stations, z_bm, 0.0)
    sh.chamfer_bev(parts, 'cutter.bow.sensorcap', kit.ROLE_HULL,
                   (0.0, ty_b + 0.04, z_bm),
                   (1.16, 0.26, 1.40), hull_mat,
                   chamfer=0.12, detail=detail, bevel=0.024,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 3:
        fx_b = sf.flank_x(stations, z_bm, 0.0)
        for side, facing in ((-1.0, 'port'), (1.0, 'starboard')):
            sh.shutter_bank(parts, 'cutter.bow.slit.' + facing, hull_mat,
                            (side * (fx_b - 0.02), 0.02, z_bm),
                            size=(0.92, 0.48, 0.14),
                            facing=facing, detail=detail)


def _mid_carapace_and_deckhouse(parts, glow, hull_mat, glow_mat, stations,
                                z_bow_s, z_mid_s, l, detail):
    """Dusk-mauve wrap carapaces, beveled dorsal vigil deckhouse, keel ribs."""
    z_w0 = z_bow_s + 0.14
    z_w1 = z_mid_s - 0.14
    hw_m, st_h, fw_m, yo_m = _min_skin(stations, z_w0, z_w1)
    z_wrap = 0.5 * (z_w0 + z_w1)
    hw_peak = sf.section(stations, z_wrap)[0]
    wrap_t = 0.24
    wrap_w = max(z_w1 - z_w0, 0.80)
    wrap_h = max(st_h * 2.0 * 1.04, 0.56)
    x_wrap = hw_peak - wrap_t * 0.34

    for side, facing in ((-1.0, 'port'), (1.0, 'starboard')):
        if hw_m < 0.16:
            continue
        sh.wrap_panel(parts, 'cutter.wrap.' + facing, hull_mat,
                      (side * x_wrap, yo_m, z_wrap),
                      size=(wrap_w, wrap_h, wrap_t),
                      facing=facing, detail=detail)

    if detail < 2:
        return

    # Stepped beveled dorsal vigil deckhouse + hooded buried command lantern
    z_dh = l * -0.055
    ty_dh = sf.top_y(stations, z_dh, 0.0)
    dh_w = min(fw_m * 1.90, 1.56)
    dh_h = 0.34
    dh_z = 2.60
    sh.chamfer_bev(parts, 'cutter.deckhouse', kit.ROLE_HULL,
                   (0.0, ty_dh + dh_h * 0.5 - _BURY, z_dh),
                   (dh_w, dh_h, dh_z), hull_mat,
                   chamfer=0.14, detail=detail, bevel=0.026,
                   col=sh.HULL_DARK_SRGB)
    # Mauve wrap shoulders flanking the vigil deckhouse
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'cutter.deckhouse.cheek.' + tag, kit.ROLE_ARMOUR,
                   (side * (dh_w * 0.46), ty_dh + 0.04, z_dh),
                   (0.22, 0.24, dh_z * 0.82), hull_mat,
                   detail=detail, bevel=0.022, col=sh.WRAP_MAUVE_SRGB)

    # One dim hooded buried command lantern inset into deckhouse crown
    z_lp = z_dh - 0.48
    y_lp = ty_dh + dh_h - _BURY - 0.03
    hw.buried_lantern(parts, glow, 'cutter.lantern', hull_mat, glow_mat,
                      (0.0, y_lp, z_lp), facing='up', detail=detail)

    # Dorsal & ventral wrap cinch straps locking the mauve carapaces
    for si, z_st in enumerate((z_wrap - 1.30, z_wrap + 1.30)):
        ty_s = sf.top_y(stations, z_st, 0.0)
        by_s = sf.bottom_y(stations, z_st, 0.0)
        hw_s = sf.section(stations, z_st)[0]
        sh.wrap_strap(parts, 'cutter.strap.top.%d' % si, hull_mat,
                      (0.0, ty_s - 0.02, z_st),
                      span=hw_s * 1.65, axis='x', detail=detail)
        sh.wrap_strap(parts, 'cutter.strap.bot.%d' % si, hull_mat,
                      (0.0, by_s + 0.02, z_st),
                      span=hw_s * 1.50, axis='x', detail=detail)

    # Armored upper & lower flank shoulder chines + ventral keel spine
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'cutter.chine.up.' + tag, kit.ROLE_HULL,
                   (side * (hw_m * 0.78), yo_m + st_h + 0.14, z_wrap),
                   (0.28, 0.20, wrap_w * 0.92), hull_mat,
                   detail=detail, bevel=0.024, col=sh.HULL_MID_SRGB)
        sh.bev_box(parts, 'cutter.chine.lo.' + tag, kit.ROLE_HULL,
                   (side * (hw_m * 0.78), yo_m - st_h - 0.14, z_wrap),
                   (0.28, 0.20, wrap_w * 0.92), hull_mat,
                   detail=detail, bevel=0.024, col=sh.HULL_DARK_SRGB)

    by_m = sf.bottom_y(stations, z_wrap, 0.0)
    sh.chamfer_bev(parts, 'cutter.keel.spine', kit.ROLE_HULL,
                   (0.0, by_m - 0.04, z_wrap),
                   (0.76, 0.26, wrap_w * 0.96), hull_mat,
                   chamfer=0.10, detail=detail, bevel=0.024,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 3:
        # Ventral sealed service hatch wells along keel spine
        for hi, zh in enumerate((z_wrap - 1.15, z_wrap + 0.15, z_wrap + 1.35)):
            sh.bev_box(parts, 'cutter.keel.hatch.%d' % hi, kit.ROLE_RECESS,
                       (0.0, by_m - 0.14, zh),
                       (0.46, 0.09, 0.64), hull_mat,
                       detail=detail, bevel=0.014, col=sh.RECESS_DEEP_SRGB)
        # Dorsal aft utility louvre hatch behind deckhouse
        z_ut = z_dh + 1.72
        if z_ut < z_mid_s - 0.24:
            ty_u = sf.top_y(stations, z_ut, 0.0)
            sh.shutter_bank(parts, 'cutter.deck.vent', hull_mat,
                            (0.0, ty_u - 0.01, z_ut),
                            size=(0.82, 0.64, 0.14),
                            facing='up', detail=detail)


def _stern_shrouds(parts, hull_mat, stations, z_mid_s, z_stern, detail):
    """Beveled stern thruster fairings, dorsal/ventral baffle fins, and ribs."""
    if detail < 2:
        return
    z_st_m = 0.5 * (z_mid_s + z_stern)
    run = (z_stern - z_mid_s) * 0.82
    hw_s, hh_s, yo_s, _ = sf.section(stations, z_st_m)
    # Armored stern side engine nacelles / baffle shrouds
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.chamfer_bev(parts, 'cutter.stern.shroud.' + tag, kit.ROLE_ARMOUR,
                       (side * (hw_s - 0.02), yo_s, z_st_m),
                       (0.28, hh_s * 1.18, run), hull_mat,
                       chamfer=0.09, detail=detail, bevel=0.024,
                       col=sh.WRAP_MAUVE_SRGB)
    # Dorsal & ventral low stabilizer skegs framing the drive transom
    ty_s = sf.top_y(stations, z_st_m, 0.0)
    by_s = sf.bottom_y(stations, z_st_m, 0.0)
    sh.bev_box(parts, 'cutter.stern.fin.top', kit.ROLE_HULL,
               (0.0, ty_s + 0.06, z_st_m + 0.18),
               (0.24, 0.28, run * 0.85), hull_mat,
               detail=detail, bevel=0.022, col=sh.HULL_DARK_SRGB)
    sh.bev_box(parts, 'cutter.stern.fin.bot', kit.ROLE_HULL,
               (0.0, by_s - 0.06, z_st_m + 0.18),
               (0.24, 0.28, run * 0.85), hull_mat,
               detail=detail, bevel=0.022, col=sh.HULL_DARK_SRGB)
    if detail >= 3:
        sh.seam_collar(parts, 'cutter.stern.rib', stations, z_st_m,
                       hull_mat, over=0.045, thick=0.14, detail=detail,
                       col=sh.HULL_DARK_SRGB)


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Hollow Reach patient picket (cutter class)."""
    H = kit.ROLE_HULL
    stations = _cutter_stations(l, b, h)

    z_loft0 = l * -0.490
    z_bow_s = l * -0.250
    z_mid_s = l *  0.220
    z_stern = l *  0.470

    # ── Primary sealed beveled watch-hull loft (always) ──────────────────
    sh.beveled_loft(parts, 'cutter.hull', H, stations, hull_mat,
                    detail=detail, bevel=0.032, col=sh.HULL_MID_SRGB)

    # ── DRIVE FACE — transom, 4 hollow baffled glowing nozzles (always) ──
    sec_t = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'cutter.drive', hull_mat, glow_mat,
                  (0.0, sec_t[2], z_stern),
                  min(sec_t[0], 0.78), min(sec_t[1], 0.48),
                  nozzles=4, depth=0.52, detail=detail)

    if detail < 1:
        return

    # ── BOW PICKET SHROUD + HIDDEN COLLAR (detail 1+) ────────────────────
    _bow_picket_shroud(parts, glow, hull_mat, glow_mat, stations,
                       z_loft0, z_bow_s, detail)

    # ── WRAP CARAPACES + VIGIL DECKHOUSE + KEEL (detail 1+) ──────────────
    _mid_carapace_and_deckhouse(parts, glow, hull_mat, glow_mat, stations,
                                z_bow_s, z_mid_s, l, detail)

    # ── LISTENING MAST — §G2 (3.20 u), armored root + braced parabolic ear
    z_mast = l * 0.035
    x_mast = 0.16
    _sx, ry, _sz = sf.SENSOR_ROOT
    ty_m = sf.top_y(stations, z_mast, x_mast)
    # Raised armored root plinth overlapping deck & deckhouse aft shoulder
    if detail >= 2:
        sh.chamfer_bev(parts, 'cutter.mast.plinth', kit.ROLE_HULL,
                       (x_mast, ty_m + 0.06, z_mast),
                       (0.72, 0.28, 0.86), hull_mat,
                       chamfer=0.10, detail=detail, bevel=0.022,
                       col=sh.HULL_DARK_SRGB)
    y_root = ty_m + 0.14 - _BURY + ry * 0.5
    hw.sensor_root(parts, 'cutter.mast-root', hull_mat,
                   (x_mast, y_root, z_mast), detail=detail)
    mast_base = (x_mast, y_root + ry * 0.10, z_mast)
    sh.listening_mast(parts, 'cutter.mast', hull_mat, mast_base,
                      length=_MAST_LEN, facing='up', detail=detail,
                      dish=True, dish_facing=(0.32, 0.16, -0.93))
    if detail >= 2:
        # Structural tripod guy-struts anchoring the tall mast to the hull
        brace_top = (x_mast, mast_base[1] + _MAST_LEN * 0.36, z_mast)
        for bi, (bx, bz) in enumerate(((x_mast - 0.56, z_mast - 0.58),
                                       (x_mast + 0.44, z_mast - 0.58),
                                       (x_mast - 0.08, z_mast + 0.68))):
            by = sf.top_y(stations, bz, bx) - 0.06
            sh.angled_strut(parts, 'cutter.mast.brace.%d' % bi, kit.ROLE_TRIM,
                            (bx, by, bz), brace_top, hull_mat,
                            radius=0.055, detail=detail,
                            col=sh.TRIM_STEEL_SRGB)

    if detail < 2:
        return

    # ── ZONE COLLARS + SHUTTER SEAMS (detail 2+) ─────────────────────────
    for tag, zz in (('bow', z_bow_s), ('mid', z_mid_s)):
        sh.seam_collar(parts, 'cutter.collar.' + tag, stations, zz,
                       hull_mat, over=0.065, thick=0.18, detail=detail,
                       col=sh.TRIM_STEEL_SRGB)
        ty_s = sf.top_y(stations, zz)
        sh.shutter_seam(parts, 'cutter.seam.' + tag, hull_mat,
                        (0.0, ty_s + 0.02, zz),
                        size=(0.74, 0.16, 0.18), detail=detail)

    # ── STERN SHROUDS & BAFFLE FINS (detail 2+) ──────────────────────────
    _stern_shrouds(parts, hull_mat, stations, z_mid_s, z_stern, detail)

    # ── MULTIPLE PASSIVE ARRAYS (detail 2+): picket signature ────────────
    z_arr = l * -0.020
    _seat_flank_array(parts, stations, 'cutter.array.port', hull_mat,
                      -1.0, z_arr, 6, detail, y_off=0.22)
    _seat_flank_array(parts, stations, 'cutter.array.stbd', hull_mat,
                      1.0, z_arr, 6, detail, y_off=0.22)
    _seat_dorsal_array(parts, stations, 'cutter.array.bow', hull_mat,
                       l * -0.340, 5, detail, x=0.0)
    if detail >= 3:
        # Functional asymmetry: extra starboard aft listening array + ventral probe
        z_as = l * 0.140
        _seat_flank_array(parts, stations, 'cutter.array.stbd-aft',
                          hull_mat, 1.0, z_as, 4, detail, y_off=-0.16)
        _seat_dorsal_array(parts, stations, 'cutter.array.stbd-fore', hull_mat,
                           l * -0.170, 4, detail, x=0.52)
