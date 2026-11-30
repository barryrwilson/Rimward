"""Hollow Reach Light — LISTENING SKIFF (Pass C geometry overhaul).

Bible §5.2 Light: "A sealed listening skiff with one oversized sensor ear
and almost no windows."

Pass C Upgrades:
- Replaces dense flat plate_grid / plate_course stacking with sculpted
  beveled dusk-mauve wrap carapaces, armored shoulder chines, beveled zone
  collars, stepped dorsal vigil hood with deeply recessed buried lantern,
  braced 2.40 u listening mast carrying a smooth 24-side parabolic cold-blue
  dish ear, beveled bow shutter cowl, and a quiet 2-nozzle hollow baffled
  stern drive.
- Preserves compact skiff span (~6.9 u, strictly smaller than ace ~7.5 u).

STATIONS (z as fractions of l=7.8; half-extents ABSOLUTE):
    Loft bow at l*-0.375 = -2.925; transom at l*+0.470 = +3.666.
    Bow/mid seam at l*-0.180; mid/stern seam at l*+0.220.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import hardware as hw
from . import shroud as sh
from . import surface as sf


# Absolute seating. Never multiplied by ship l, b or h.
_BURY = 0.10
_WRAP_LAP = 0.03
_MAST_X = 0.22


# ===========================================================================
# STATION LIST
# ===========================================================================

def _light_stations(l, b, h):
    """Sealed oblong watch-hull loft. Half-extents are absolute."""
    _ = (b, h)
    return [
        sf.fair(l * -0.375, 0.46, 0.36, 0.00),  # bow sensor face
        sf.fair(l * -0.285, 0.58, 0.42, 0.00),
        sf.fair(l * -0.180, 0.65, 0.46, 0.00),  # bow/mid seam
        sf.fair(l * -0.040, 0.72, 0.49, 0.00),
        sf.fair(l *  0.080, 0.70, 0.48, 0.00),
        sf.fair(l *  0.220, 0.62, 0.44, 0.00),  # mid/stern seam
        sf.fair(l *  0.350, 0.56, 0.40, 0.00),
        sf.fair(l *  0.470, 0.52, 0.38, 0.00),  # transom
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


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Hollow Reach listening skiff (light class)."""
    H = kit.ROLE_HULL
    stations = _light_stations(l, b, h)

    z_loft0 = l * -0.375
    z_bow_s = l * -0.180
    z_mid_s = l *  0.220
    z_stern = l *  0.470

    z_mid = l * 0.010
    z_well = l * 0.125

    # ── Primary beveled watch-hull loft (always) ─────────────────────────
    sh.beveled_loft(parts, 'light.hull', H, stations, hull_mat,
                    detail=detail, bevel=0.028, col=sh.HULL_MID_SRGB)

    # ── DRIVE FACE — transom, 2 hollow baffled glowing nozzles (always) ──
    sec_t = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'light.drive', hull_mat, glow_mat,
                  (0.0, sec_t[2], z_stern),
                  min(sec_t[0], 0.52), min(sec_t[1], 0.38),
                  nozzles=2, depth=0.46, detail=detail)

    if detail < 1:
        return

    # ── WRAP CARAPACES — one sculpted mauve drape per flank (detail 1+) ──
    z_w0 = z_bow_s + 0.12
    z_w1 = z_mid_s - 0.12
    z_wrap = 0.5 * (z_w0 + z_w1)
    hw_w, st_w, fw_w, yo_w = _min_skin(stations, z_w0, z_w1)
    hw_peak = sf.section(stations, z_wrap)[0]
    wrap_fw = max(z_w1 - z_w0, 0.80)
    wrap_fh = max(st_w * 2.0 * 1.02, 0.48)
    wrap_th = 0.20
    wrap_size = (wrap_fw, wrap_fh, wrap_th)
    x_wrap = hw_peak - wrap_th * 0.36
    sh.wrap_panel(parts, 'light.wrap.s', hull_mat,
                  (x_wrap, yo_w, z_wrap),
                  size=wrap_size, facing='starboard', detail=detail)
    sh.wrap_panel(parts, 'light.wrap.p', hull_mat,
                  (-x_wrap, yo_w, z_wrap),
                  size=wrap_size, facing='port', detail=detail)

    # ── SENSOR ROOT + ONE OVERSIZED LISTENING EAR (detail 1+) ────────────
    ty_m = sf.top_y(stations, z_mid, _MAST_X)
    root_sy = sf.SENSOR_ROOT[1]
    if detail >= 2:
        sh.chamfer_bev(parts, 'light.ear.plinth', H,
                       (_MAST_X, ty_m + 0.04, z_mid),
                       (0.56, 0.22, 0.68), hull_mat,
                       chamfer=0.08, detail=detail, bevel=0.020,
                       col=sh.HULL_DARK_SRGB)
    y_root = ty_m + root_sy * 0.5 - _BURY + 0.08
    hw.sensor_root(parts, 'light.ear', hull_mat,
                   (_MAST_X, y_root, z_mid), detail=detail)
    mast_base = (_MAST_X, y_root + 0.04, z_mid)
    sh.listening_mast(parts, 'light.ear', hull_mat, mast_base,
                      facing='up', detail=detail, dish=True,
                      dish_facing=(0.24, 0.16, -0.96), dish_radius=0.34)
    if detail >= 2:
        # Compact tripod mast stays locking the tall ear solidly to the skiff
        stay_top = (_MAST_X, mast_base[1] + sf.LISTENING_MAST_LEN * 0.32, z_mid)
        for bi, (bx, bz) in enumerate(((_MAST_X - 0.44, z_mid - 0.44),
                                       (_MAST_X + 0.28, z_mid - 0.44),
                                       (_MAST_X - 0.08, z_mid + 0.50))):
            by = sf.top_y(stations, bz, bx) - 0.05
            sh.angled_strut(parts, 'light.ear.stay.%d' % bi, kit.ROLE_TRIM,
                            (bx, by, bz), stay_top, hull_mat,
                            radius=0.046, detail=detail,
                            col=sh.TRIM_STEEL_SRGB)

    # ── BOW SHUTTER BANK (detail 1 = backing only) ───────────────────────
    sec_b = sf.section(stations, z_loft0)
    bank_w = max(sec_b[0] * 2.0 * 0.96, 0.52)
    bank_h = max(sec_b[1] * 2.0 * 0.96, 0.44)
    bank_t = sf.SHUTTER_BANK[2]
    sh_det = 0 if detail < 2 else detail
    sh.shutter_bank(parts, 'light.bow', hull_mat,
                    (0.0, sec_b[2], z_loft0),
                    size=(bank_w, bank_h, bank_t),
                    facing='nose', detail=sh_det)

    if detail < 2:
        return

    # ── ZONE COLLARS + SHUTTER SEAMS (detail 2+) ─────────────────────────
    for tag, zz in (('bow', z_bow_s), ('stern', z_mid_s)):
        sh.seam_collar(parts, 'light.collar.' + tag, stations, zz,
                       hull_mat, over=0.055, thick=0.14, detail=detail,
                       col=sh.TRIM_STEEL_SRGB)
        ty_s = sf.top_y(stations, zz, 0.0)
        sh.shutter_seam(parts, 'light.seam.' + tag, hull_mat,
                        (0.0, ty_s + 0.02, zz), detail=detail)

    # ── BOW ARMORED SHROUD CHEEKS + PASSIVE ARRAY (detail 2+) ────────────
    z_arr = 0.5 * (z_loft0 + z_bow_s)
    hw_b, hh_b, yo_b, _ = sf.section(stations, z_arr)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'light.bow.cheek.' + tag, H,
                   (side * (hw_b - 0.02), yo_b, z_arr),
                   (0.18, hh_b * 1.14, (z_bow_s - z_loft0) * 0.84),
                   hull_mat, detail=detail, bevel=0.020,
                   col=sh.HULL_DARK_SRGB)
        if detail >= 3:
            sh.shutter_bank(parts, 'light.bow.slit.' + tag, hull_mat,
                            (side * (hw_b + 0.06), yo_b, z_arr),
                            size=(0.66, 0.34, 0.12),
                            facing='starboard' if side > 0 else 'port',
                            detail=detail)
    ty_a = sf.top_y(stations, z_arr, 0.0)
    hw.passive_array(parts, 'light.sensor', hull_mat,
                     (0.0, ty_a + 0.02, z_arr),
                     count=4 if detail >= 3 else 2, axis='z', detail=detail)

    # ── MID VIGIL WELL + HOODED BURIED LANTERN (detail 2+) ───────────────
    ty_w = sf.top_y(stations, z_well, 0.0)
    well = (0.64, 0.28, 0.86)
    y_well = ty_w + well[1] * 0.5 - _BURY
    sh.chamfer_bev(parts, 'light.well', H,
                   (0.0, y_well, z_well), well, hull_mat,
                   chamfer=0.10, detail=detail, bevel=0.020,
                   col=sh.HULL_DARK_SRGB)
    hw.buried_lantern(parts, glow, 'light.well', hull_mat, glow_mat,
                      (0.0, y_well + well[1] * 0.5 - 0.02, z_well),
                      facing='up', detail=detail)

    # ── ARMORED SHOULDER CHINES + KEEL SPINE + WRAP STRAPS (detail 2+) ───
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'light.chine.up.' + tag, H,
                   (side * (hw_w * 0.78), yo_w + st_w + 0.10, z_wrap),
                   (0.22, 0.16, wrap_fw * 0.92), hull_mat,
                   detail=detail, bevel=0.018, col=sh.HULL_MID_SRGB)
        sh.bev_box(parts, 'light.chine.lo.' + tag, H,
                   (side * (hw_w * 0.78), yo_w - st_w - 0.10, z_wrap),
                   (0.22, 0.16, wrap_fw * 0.92), hull_mat,
                   detail=detail, bevel=0.018, col=sh.HULL_DARK_SRGB)

    by_m = sf.bottom_y(stations, z_wrap, 0.0)
    sh.chamfer_bev(parts, 'light.keel.spine', H,
                   (0.0, by_m - 0.04, z_wrap),
                   (0.56, 0.22, wrap_fw * 0.96), hull_mat,
                   chamfer=0.08, detail=detail, bevel=0.020,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 3:
        for hi, zh in enumerate((z_wrap - 0.65, z_wrap + 0.65)):
            sh.bev_box(parts, 'light.keel.hatch.%d' % hi, kit.ROLE_RECESS,
                       (0.0, by_m - 0.12, zh), (0.34, 0.08, 0.46), hull_mat,
                       detail=detail, bevel=0.012, col=sh.RECESS_DEEP_SRGB)

    for si, z_st in enumerate((z_wrap - 0.78, z_wrap + 0.78)):
        ty_st = sf.top_y(stations, z_st, 0.0)
        by_st = sf.bottom_y(stations, z_st, 0.0)
        hw_st = sf.section(stations, z_st)[0]
        sh.wrap_strap(parts, 'light.strap.top.%d' % si, hull_mat,
                      (0.0, ty_st - 0.01, z_st),
                      span=hw_st * 1.56, axis='x', detail=detail)
        sh.wrap_strap(parts, 'light.strap.bot.%d' % si, hull_mat,
                      (0.0, by_st + 0.01, z_st),
                      span=hw_st * 1.46, axis='x', detail=detail)

    # ── STERN SHROUD FAIRINGS + STABILIZER SKEGS (detail 2+) ─────────────
    z_sm = 0.5 * (z_mid_s + z_stern)
    s_run = (z_stern - z_mid_s) * 0.80
    hw_s, hh_s, yo_s, _ = sf.section(stations, z_sm)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.chamfer_bev(parts, 'light.stern.shroud.' + tag, kit.ROLE_ARMOUR,
                       (side * (hw_s - 0.02), yo_s, z_sm),
                       (0.20, hh_s * 1.10, s_run), hull_mat,
                       chamfer=0.06, detail=detail, bevel=0.018,
                       col=sh.WRAP_MAUVE_SRGB)
    ty_st = sf.top_y(stations, z_sm, 0.0)
    by_st = sf.bottom_y(stations, z_sm, 0.0)
    sh.bev_box(parts, 'light.stern.fin.top', H,
               (0.0, ty_st + 0.05, z_sm + 0.12),
               (0.18, 0.20, s_run * 0.84), hull_mat,
               detail=detail, bevel=0.016, col=sh.HULL_DARK_SRGB)
    sh.bev_box(parts, 'light.stern.fin.bot', H,
               (0.0, by_st - 0.05, z_sm + 0.12),
               (0.18, 0.20, s_run * 0.84), hull_mat,
               detail=detail, bevel=0.016, col=sh.HULL_DARK_SRGB)
