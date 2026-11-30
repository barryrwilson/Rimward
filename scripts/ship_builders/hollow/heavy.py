"""Hollow Reach Heavy — COMPACT WATCH POST (Pass C full geometry overhaul).

Bible §5.2 heavy: "A compact watch post with armored sensor roots and
only a few protected defensive apertures."

Construction logic: CLOSED SHELL, SHUTTERED. Compact, thick, fortified
deep-rim watch bastion under layered dusk-mauve wrap armor skirts, beveled
armored prow glacis with deep shuttered sensor bay, stepped two-tier central
watch citadel with hooded buried command lantern, protected recessed defensive
aperture casemates (louvered slits — NOT weapon turrets!), twin heavy armored
sensor-root bastions carrying braced listening masts (4.40 u port primary +
2.80 u starboard asym) with smooth parabolic dish ears, ventral shuttered
docking collar well, flat beveled thermal radiators (§G3), and a 6-nozzle
hollow baffled stern drive.

STATIONS (z as fractions of l=17.0; half-extents ABSOLUTE):
    Loft nose at l*-0.488 = -8.296; transom at l*+0.470 = +7.990.
    Bow/mid seam at l*-0.230; mid/stern seam at l*+0.185.
    Max core half-beam 1.80, half-height 1.42.

OUTLINE-BREAKER (§G2): listening_mast length=4.40 >= 0.15*17.0 = 2.55 (25.9%).
§G3 THERMAL / DRIVE: flat radiator pair (2.40, 0.16, 3.10) + 6 hollow nozzles.
EMISSIVE (<= 5%, dim mauve): 6 recessed hollow drive cores + 1 buried lantern.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import shroud as sh
from . import surface as sf


# Absolute structural sizes. Not scaled by l, b or h.
_BURY = 0.12
_MAST_LEN = 4.40
_MAST_LEN_SHORT = 2.80
_WRAP = (5.60, 1.76, 0.24)
_RAD = (2.40, 0.16, 3.10)
_BOW_FACE = (2.24, 1.72, 0.66)
_BOW_SHUTTER = (1.68, 1.18, 0.18)
_SLIT = (0.86, 0.48, 0.16)
_CITADEL_H = 0.84


def _heavy_stations(l, b, h):
    """Compact sealed armored watch-hull loft."""
    _ = (b, h)
    return [
        sf.fair(l * -0.488, 1.24, 1.02,  0.04),  # loft nose
        sf.fair(l * -0.420, 1.44, 1.16,  0.06),
        sf.fair(l * -0.320, 1.56, 1.24,  0.07),
        sf.fair(l * -0.230, 1.66, 1.30,  0.08),  # bow/mid seam
        sf.fair(l * -0.100, 1.80, 1.42,  0.10),  # watch bastion swell
        sf.fair(l *  0.050, 1.78, 1.40,  0.09),
        sf.fair(l *  0.185, 1.60, 1.26,  0.06),  # mid/stern seam
        sf.fair(l *  0.310, 1.44, 1.12,  0.02),
        sf.fair(l *  0.400, 1.32, 1.04,  0.00),
        sf.fair(l *  0.470, 1.24, 0.98, -0.02),  # transom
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


def _min_flank(stations, z0, z1, y, samples=9):
    """Smallest positive flank_x on [z0, z1] at height y, or 0.0."""
    fx_m = 1e9
    n = max(int(samples), 2)
    for i in range(n):
        z = z0 + (z1 - z0) * i / float(n - 1)
        fx = sf.flank_x(stations, z, y)
        if fx > 0.0:
            fx_m = min(fx_m, fx)
    if fx_m > 1e8:
        return 0.0
    return fx_m


def _armored_root_and_mast(parts, name, mat, stations, x, z, length,
                           dish_facing, detail, plinth_scale=1.0):
    """Fortified armored sensor-root bastion + braced listening mast."""
    ty = sf.top_y(stations, z, x)
    _rx, ry, _rz = sf.SENSOR_ROOT
    p_w = 0.96 * plinth_scale
    p_h = 0.42 * plinth_scale
    p_z = 1.12 * plinth_scale

    # Heavy multi-tier armored bastion pedestal (Hollow Heavy signature!)
    sh.chamfer_bev(parts, name + '.bastion', kit.ROLE_HULL,
                   (x, ty + p_h * 0.5 - _BURY, z),
                   (p_w, p_h, p_z), mat,
                   chamfer=0.14 * plinth_scale, detail=detail, bevel=0.028,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 2:
        # Sloped dusk-mauve collar hood + 4 armored corner buttress ribs
        sh.chamfer_bev(parts, name + '.hood', kit.ROLE_ARMOUR,
                       (x, ty + p_h - _BURY + 0.06, z),
                       (p_w * 0.80, 0.22, p_z * 0.80), mat,
                       chamfer=0.10, detail=detail, bevel=0.024,
                       col=sh.WRAP_MAUVE_SRGB)
        for bi, (sx, sz) in enumerate(((-1.0, -1.0), (1.0, -1.0),
                                       (-1.0, 1.0), (1.0, 1.0))):
            sh.bev_box(parts, '%s.buttress.%d' % (name, bi), kit.ROLE_TRIM,
                       (x + sx * p_w * 0.44, ty + p_h * 0.36 - _BURY,
                        z + sz * p_z * 0.42),
                       (0.18, p_h * 0.84, 0.22), mat,
                       detail=detail, bevel=0.018, col=sh.TRIM_STEEL_SRGB)

    root_y = ty + p_h - _BURY + ry * 0.48
    hw.sensor_root(parts, name, mat, (x, root_y, z), detail=detail)
    mast_base = (x, root_y + ry * 0.16, z)
    sh.listening_mast(parts, name + '.mast', mat, mast_base,
                      length=length, facing='up', detail=detail,
                      dish=True, dish_facing=dish_facing)

    # Diagonal structural mast stays anchored into the deck & bastion
    if detail >= 2:
        stay_top = (x, mast_base[1] + length * 0.34, z)
        spread_x = 0.62 * plinth_scale
        spread_z = 0.78 * plinth_scale
        for si, (dx, dz) in enumerate(((-spread_x, -spread_z),
                                       (spread_x, -spread_z),
                                       (0.0, spread_z))):
            ax = x + dx
            az = z + dz
            ay = sf.top_y(stations, az, ax) - 0.08
            sh.angled_strut(parts, '%s.stay.%d' % (name, si), kit.ROLE_TRIM,
                            (ax, ay, az), stay_top, mat,
                            radius=0.062, detail=detail,
                            col=sh.TRIM_STEEL_SRGB)


def _defensive_casemate(parts, name, mat, loc, facing, detail):
    """Protected defensive aperture casemate — recessed louvered slit."""
    d = (1.0, 0.0, 0.0) if facing == 'starboard' else (-1.0, 0.0, 0.0)
    # Armored outer cheek shroud framing the aperture (not a gun turret!)
    sh.chamfer_bev(parts, name + '.casemate', kit.ROLE_HULL,
                   (loc[0] - d[0] * 0.08, loc[1], loc[2]),
                   (0.36, 0.72, 1.18), mat,
                   chamfer=0.10, detail=detail, bevel=0.024,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 2:
        # Upper & lower beveled blast brow cheeks
        for sign, tag in ((1.0, 'top'), (-1.0, 'bot')):
            sh.bev_box(parts, '%s.brow.%s' % (name, tag), kit.ROLE_ARMOUR,
                       (loc[0] + d[0] * 0.04, loc[1] + sign * 0.34, loc[2]),
                       (0.28, 0.14, 1.06), mat,
                       detail=detail, bevel=0.018, col=sh.WRAP_MAUVE_SRGB)
    sh.shutter_bank(parts, name + '.slit', mat,
                    (loc[0] + d[0] * 0.06, loc[1], loc[2]),
                    size=_SLIT, facing=facing, detail=detail)


def _bow_bastion(parts, hull_mat, stations, z_nose, z_bow, detail):
    """Armored prow glacis, deep shuttered bow sensor hood, cheek pods."""
    bx, by, bz = _BOW_FACE
    n_hw, n_hh, n_yo, _ = sf.section(stations, z_nose)
    bow_sx = min(bx, n_hw * 2.0 - 0.08)
    bow_sy = min(by, n_hh * 2.0 - 0.06)
    z_face = z_nose - bz * 0.5 + 0.18

    sh.chamfer_bev(parts, 'heavy.bow.face', kit.ROLE_ARMOUR,
                   (0.0, n_yo, z_face), (bow_sx, bow_sy, bz),
                   hull_mat, chamfer=min(bow_sx, bow_sy) * 0.16,
                   detail=detail, bevel=0.032, col=sh.WRAP_MAUVE_SRGB)

    if detail < 2:
        return

    # Deep bow shutter bank + heavy beveled upper/lower sensor brow hoods
    sh.shutter_bank(parts, 'heavy.shutter.bow', hull_mat,
                    (0.0, n_yo, z_face - bz * 0.5 + _BOW_SHUTTER[2] * 0.34),
                    size=_BOW_SHUTTER, facing='nose', detail=detail)
    for sign, tag in ((1.0, 'top'), (-1.0, 'bot')):
        sh.bev_box(parts, 'heavy.bow.brow.' + tag, kit.ROLE_HULL,
                   (0.0, n_yo + sign * (bow_sy * 0.48), z_face - 0.04),
                   (bow_sx * 0.92, 0.24, bz * 1.18), hull_mat,
                   detail=detail, bevel=0.028, col=sh.HULL_DARK_SRGB)

    # Flanking armored bow cheek pods + dorsal fore-glacis shroud
    z_bm = 0.5 * (z_nose + z_bow)
    hw_b, hh_b, yo_b, _ = sf.section(stations, z_bm)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.chamfer_bev(parts, 'heavy.bow.cheek.' + tag, kit.ROLE_HULL,
                       (side * (hw_b - 0.04), yo_b, z_bm),
                       (0.38, hh_b * 1.12, 2.80), hull_mat,
                       chamfer=0.10, detail=detail, bevel=0.026,
                       col=sh.HULL_DARK_SRGB)
        if detail >= 3:
            sh.shutter_bank(parts, 'heavy.bow.cheek.slit.' + tag, hull_mat,
                            (side * (hw_b + 0.12), yo_b + 0.04, z_bm),
                            size=(1.10, 0.54, 0.14),
                            facing='starboard' if side > 0 else 'port',
                            detail=detail)
    ty_b = sf.top_y(stations, z_bm, 0.0)
    sh.chamfer_bev(parts, 'heavy.bow.glacis', kit.ROLE_ARMOUR,
                   (0.0, ty_b + 0.06, z_bm + 0.12),
                   (1.64, 0.32, 2.50), hull_mat,
                   chamfer=0.14, detail=detail, bevel=0.028,
                   col=sh.WRAP_MAUVE_SRGB)


def _mid_citadel_and_armor(parts, glow, hull_mat, glow_mat, stations,
                           z_bow, z_mid, l, detail):
    """Layered mid wrap skirts, stepped watch citadel, defensive casemates."""
    z_wrap = (z_bow + z_mid) * 0.5
    y_wrap = 0.10
    fw, fh, th = _WRAP
    z_w0 = z_wrap - fw * 0.5
    z_w1 = z_wrap + fw * 0.5
    fx_wrap = _min_flank(stations, z_w0, z_w1, y_wrap)
    if fx_wrap > 0.0:
        x_wrap = fx_wrap + th * 0.5 - _BURY
        for side, facing in ((-1.0, 'port'), (1.0, 'starboard')):
            sh.wrap_panel(parts, 'heavy.wrap.' + facing, hull_mat,
                          (side * x_wrap, y_wrap, z_wrap),
                          size=_WRAP, facing=facing, detail=detail)

    # Stepped two-tier central watch citadel
    z_c0 = l * -0.145
    z_c1 = l *  0.095
    _hw_m, _st_h, fw_m, _yo_m = _min_skin(stations, z_c0, z_c1)
    z_cit = (z_c0 + z_c1) * 0.5
    y_deck = sf.top_y(stations, z_cit, 0.0)
    cit_sx = max(min(fw_m * 2.0 * 0.94, 2.52), 1.30)
    cit_sz = max(z_c1 - z_c0, 2.40)
    cit_y = y_deck + _CITADEL_H * 0.5 - _BURY

    sh.chamfer_bev(parts, 'heavy.citadel', kit.ROLE_HULL,
                   (0.0, cit_y, z_cit),
                   (cit_sx, _CITADEL_H, cit_sz), hull_mat,
                   chamfer=min(cit_sx, _CITADEL_H) * 0.18,
                   detail=detail, bevel=0.032, col=sh.HULL_DARK_SRGB)

    if detail < 2:
        return

    # Upper stepped watch crown + mauve shoulder cheeks + hooded lantern
    crown_h = 0.36
    crown_y = cit_y + _CITADEL_H * 0.5 + crown_h * 0.5 - 0.10
    sh.chamfer_bev(parts, 'heavy.citadel.crown', kit.ROLE_ARMOUR,
                   (0.0, crown_y, z_cit - 0.15),
                   (cit_sx * 0.68, crown_h, cit_sz * 0.64), hull_mat,
                   chamfer=0.10, detail=detail, bevel=0.024,
                   col=sh.WRAP_MAUVE_SRGB)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'heavy.citadel.cheek.' + tag, kit.ROLE_TRIM,
                   (side * (cit_sx * 0.48), cit_y + 0.04, z_cit),
                   (0.24, _CITADEL_H * 0.72, cit_sz * 0.84), hull_mat,
                   detail=detail, bevel=0.022, col=sh.TRIM_STEEL_SRGB)

    y_lantern = crown_y + crown_h * 0.5 - 0.03
    hw.buried_lantern(parts, glow, 'heavy.lantern', hull_mat, glow_mat,
                      (0.0, y_lantern, z_cit - 0.15),
                      facing='up', detail=detail)

    # Protected defensive apertures (4 recessed shuttered casemates)
    y_slit = 0.12
    for tag_z, zs in (('fwd', z_wrap - 1.35), ('aft', z_wrap + 1.35)):
        fx_s = sf.flank_x(stations, zs, y_slit)
        if fx_s > 0.0:
            x_slit = fx_s + _SLIT[2] * 0.5 - _BURY + 0.06
            _defensive_casemate(parts, 'heavy.casemate.port.' + tag_z,
                                hull_mat, (-x_slit, y_slit, zs),
                                'port', detail)
            _defensive_casemate(parts, 'heavy.casemate.stbd.' + tag_z,
                                hull_mat, (x_slit, y_slit, zs),
                                'starboard', detail)

    # Heavy wrap straps cinching the mid armor skirts
    if fx_wrap > 0.0:
        for i, cz in enumerate((z_wrap - 2.15, z_wrap, z_wrap + 2.15)):
            for side, tag in ((-1.0, 'p'), (1.0, 's')):
                sh.wrap_strap(parts, 'heavy.wrap.strap.%s.%d' % (tag, i),
                              hull_mat, (side * (x_wrap + 0.04), y_wrap, cz),
                              span=min(fh * 0.78, 1.36), axis='z',
                              detail=detail)

    # Armored upper & lower flank chines + ventral armored keel spine
    hw_m, st_h, _fw_m, yo_m = _min_skin(stations, z_w0, z_w1)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'heavy.chine.up.' + tag, kit.ROLE_HULL,
                   (side * (hw_m * 0.80), yo_m + st_h + 0.26, z_wrap),
                   (0.42, 0.30, fw * 0.94), hull_mat,
                   detail=detail, bevel=0.028, col=sh.HULL_MID_SRGB)
        sh.bev_box(parts, 'heavy.chine.lo.' + tag, kit.ROLE_HULL,
                   (side * (hw_m * 0.80), yo_m - st_h - 0.26, z_wrap),
                   (0.42, 0.30, fw * 0.94), hull_mat,
                   detail=detail, bevel=0.028, col=sh.HULL_DARK_SRGB)

    by_w = sf.bottom_y(stations, z_wrap, 0.0)
    sh.chamfer_bev(parts, 'heavy.keel.spine', kit.ROLE_HULL,
                   (0.0, by_w - 0.08, z_wrap),
                   (1.24, 0.36, fw * 0.96), hull_mat,
                   chamfer=0.14, detail=detail, bevel=0.028,
                   col=sh.HULL_DARK_SRGB)

    # Ventral docking collar hidden behind downward shutter
    z_col = l * -0.040
    y_keel = sf.bottom_y(stations, z_col, 0.0)
    hw.docking_collar(parts, glow, 'heavy.collar', hull_mat, glow_mat,
                      (0.0, y_keel + 0.06, z_col),
                      facing='down', detail=detail)
    sh.shutter_bank(parts, 'heavy.collar.shutter', hull_mat,
                    (0.0, y_keel - 0.04, z_col),
                    size=(0.96, 0.96, 0.16), facing='down', detail=detail)


def _stern_bastion(parts, hull_mat, stations, z_mid, z_stern, l, detail):
    """Beveled radiator roots, stern engine shrouds, and drive ribs."""
    if detail < 2:
        return
    z_rad = l * 0.418
    y_rad = sf.straight_top(stations, z_rad) - 0.04
    fx_rad = _min_flank(stations, z_rad - _RAD[2] * 0.5,
                        z_rad + _RAD[2] * 0.5, y_rad)
    # Armored radiator root fairings anchoring the flat slabs to stern flanks
    if fx_rad > 0.0:
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            sh.chamfer_bev(parts, 'heavy.rad.root.' + tag, kit.ROLE_ARMOUR,
                           (side * (fx_rad + 0.04), y_rad, z_rad),
                           (0.42, 0.46, _RAD[2] * 0.86), hull_mat,
                           chamfer=0.10, detail=detail, bevel=0.026,
                           col=sh.WRAP_MAUVE_SRGB)

    z_sm = 0.5 * (z_mid + z_stern)
    s_run = (z_stern - z_mid) * 0.80
    hw_s, hh_s, yo_s, _ = sf.section(stations, z_sm)
    ty_s = sf.top_y(stations, z_sm, 0.0)
    by_s = sf.bottom_y(stations, z_sm, 0.0)
    sh.chamfer_bev(parts, 'heavy.stern.spine.top', kit.ROLE_HULL,
                   (0.0, ty_s + 0.10, z_sm),
                   (1.10, 0.34, s_run), hull_mat,
                   chamfer=0.10, detail=detail, bevel=0.026,
                   col=sh.HULL_DARK_SRGB)
    sh.chamfer_bev(parts, 'heavy.stern.spine.bot', kit.ROLE_HULL,
                   (0.0, by_s - 0.10, z_sm),
                   (1.00, 0.34, s_run), hull_mat,
                   chamfer=0.10, detail=detail, bevel=0.026,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 3:
        sh.seam_collar(parts, 'heavy.stern.rib', stations, z_sm,
                       hull_mat, over=0.055, thick=0.18, detail=detail,
                       col=sh.HULL_DARK_SRGB)
        # Dorsal stern exhaust cooling louver
        sh.shutter_bank(parts, 'heavy.stern.vent', hull_mat,
                        (0.0, ty_s + 0.24, z_sm),
                        size=(0.86, 1.40, 0.14), facing='up', detail=detail)


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Hollow Reach compact watch post (heavy class)."""
    stations = _heavy_stations(l, b, h)

    z_nose = l * -0.488
    z_bow = l * -0.230
    z_mid = l *  0.185
    z_stern = l *  0.470

    # ── Sealed beveled watch-hull loft + drive + radiators (detail 0+) ───
    sh.beveled_loft(parts, 'heavy.hull', kit.ROLE_HULL, stations, hull_mat,
                    detail=detail, bevel=0.036, col=sh.HULL_MID_SRGB)

    d_hw, d_hh, d_yo, _ = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'heavy.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern),
                  max(d_hw * 0.86, 0.82), max(d_hh * 0.78, 0.58),
                  nozzles=6, depth=0.58, detail=detail)

    z_rad = l * 0.418
    rx, _ry, rz = _RAD
    y_rad = sf.straight_top(stations, z_rad) - 0.04
    fx_rad = _min_flank(stations, z_rad - rz * 0.5, z_rad + rz * 0.5, y_rad)
    if fx_rad > 0.0:
        x_rad = fx_rad + rx * 0.5 - 0.14
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.radiator_panel(parts, 'heavy.radiator.' + tag, hull_mat,
                              (side * x_rad, y_rad, z_rad), _RAD,
                              detail=detail)

    if detail < 1:
        return

    # ── Bow bastion, mid armor + citadel, armored sensor roots (detail 1+)
    _bow_bastion(parts, hull_mat, stations, z_nose, z_bow, detail)
    _mid_citadel_and_armor(parts, glow, hull_mat, glow_mat, stations,
                           z_bow, z_mid, l, detail)

    # Twin armored sensor-root bastions + braced listening masts
    _armored_root_and_mast(parts, 'heavy.root.port', hull_mat, stations,
                           -0.36, l * -0.105, _MAST_LEN,
                           (-0.34, 0.16, -0.92), detail, plinth_scale=1.12)
    _armored_root_and_mast(parts, 'heavy.root.stbd', hull_mat, stations,
                           0.58, l * 0.110, _MAST_LEN_SHORT,
                           (0.46, 0.14, -0.88), detail, plinth_scale=0.95)

    if detail < 2:
        return

    # ── Zone bulkhead collars + seams (detail 2+) ────────────────────────
    for tag, zs in (('bow', z_bow), ('mid', z_mid)):
        sh.seam_collar(parts, 'heavy.collar.' + tag, stations, zs,
                       hull_mat, over=0.075, thick=0.22, detail=detail,
                       col=sh.TRIM_STEEL_SRGB)
        ty_s = sf.top_y(stations, zs, 0.0)
        sh.shutter_seam(parts, 'heavy.seam.' + tag, hull_mat,
                        (0.0, ty_s + 0.02, zs),
                        size=(1.32, 0.18, 0.18), detail=detail)

    # ── Stern shrouds & radiator roots (detail 2+) ───────────────────────
    _stern_bastion(parts, hull_mat, stations, z_mid, z_stern, l, detail)

    # ── Passive arrays (detail 2+): fore dorsal + fore flanks ────────────
    z_arr = (z_nose + z_bow) * 0.52
    y_arr = sf.top_y(stations, z_arr, 0.22) + 0.14
    hw.passive_array(parts, 'heavy.array.dorsal', hull_mat,
                     (0.22, y_arr, z_arr), count=7, axis='z', detail=detail)
    if detail >= 3:
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            z_fa = l * -0.340
            yo_fa = sf.section(stations, z_fa)[2] + 0.56
            fx_fa = sf.flank_x(stations, z_fa, yo_fa)
            if fx_fa > 0.30:
                hw.passive_array(parts, 'heavy.array.fore.' + tag, hull_mat,
                                 (side * (fx_fa + 0.02), yo_fa, z_fa),
                                 count=5, axis='z', detail=detail)
