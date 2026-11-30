"""Hollow Reach FRIGATE — LONG-RANGE VIGIL SHIP (Pass C full overhaul).

Bible §5.2: "A long-range vigil ship with redundant listening spines,
shuttered bays, and a small command lantern buried inside the hull."

Envelope (driver): l = 32.0, b = 12.48, h = 8.32.
Span target ≈ 32.1 u. Triangle budget: lod0 <= 60k, lod1 <= 24k, lod2 <= 8k.

Construction: CLOSED SHELL, SHUTTERED. Long, imposing sealed vigil hull with
layered dusk-mauve wrap carapaces, beveled structural zone bulkheads, three
redundant braced listening spines (6.40 u, 4.00 u, 3.20 u) with smooth
parabolic dish ears linked by an armored dorsal sensor spine, buried command
lantern citadel, starboard open §G5 shuttered bay with sculpted human-scale
nested watch-shuttle + port sealed shuttered bay, §G3 flat radiator pair with
armored root fairings, and an 8-nozzle hollow baffled vigil stern drive.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import hardware as hw
from . import shroud as sh
from . import surface as sf


_BURY = 0.14
_SKIN = 0.08
_MAST0 = 6.40
_MAST1 = 4.00
_MAST2 = 3.20
_RAD = (0.18, 2.20, 3.60)
_WRAP_T = 0.22


# ===========================================================================
# STATION LIST
# ===========================================================================

def _frigate_stations(l, _b, _h):
    """Long slim sealed vigil watch-hull loft. Half-extents are absolute."""
    return [
        sf.fair(l * -0.530, 1.66, 0.96, 0.04),  # bow sensor nose
        sf.fair(l * -0.470, 1.84, 1.08, 0.03),
        sf.fair(l * -0.390, 1.96, 1.20, 0.02),
        sf.fair(l * -0.310, 2.04, 1.26, 0.01),  # bow/mid seam
        sf.fair(l * -0.190, 2.16, 1.34, 0.00),
        sf.fair(l * -0.050, 2.24, 1.40, 0.00),  # command citadel swell
        sf.fair(l *  0.080, 2.22, 1.38, 0.00),
        sf.fair(l *  0.210, 2.10, 1.30, 0.01),  # mid/stern seam
        sf.fair(l *  0.310, 1.96, 1.22, 0.02),
        sf.fair(l *  0.395, 1.84, 1.16, 0.04),
        sf.fair(l *  0.470, 1.74, 1.12, 0.06),  # stern transom
    ]


def _flank(stations, z, y):
    """Outer skin x at (z, y); fall back to section half-beam."""
    fx = sf.flank_x(stations, z, y)
    if fx > 0.0:
        return fx
    return sf.section(stations, z)[0]


# ===========================================================================
# STRUCTURAL SUB-ASSEMBLIES
# ===========================================================================

def _radiators(parts, hull_mat, stations, z_rad, detail):
    """Flat §G3 radiator wings anchored by beveled stern root fairings."""
    _hw, _hh, yo, _ = sf.section(stations, z_rad)
    fx = _flank(stations, z_rad, yo)
    sx, sy, sz = _RAD
    rad_x = fx + sx * 0.5 - _BURY
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_panel(parts, 'frigate.rad.%s' % tag, hull_mat,
                          (side * rad_x, yo, z_rad),
                          (sx, sy, sz), detail=detail)
        if detail >= 2:
            sh.chamfer_bev(parts, 'frigate.rad.root.%s' % tag, kit.ROLE_ARMOUR,
                           (side * (fx - 0.02), yo, z_rad),
                           (0.36, sy * 0.86, sz * 0.88), hull_mat,
                           chamfer=0.10, detail=detail, bevel=0.026,
                           col=sh.WRAP_MAUVE_SRGB)


def _wraps_and_chines(parts, hull_mat, stations, z_bow_s, z_mid_s, z_bay,
                      detail):
    """Layered dusk-mauve wrap carapaces, shoulder chines, and keel spine."""
    # Port side: two heavy sculpted wrap segments separated by a structural rib
    z_p0 = z_bow_s + 0.40
    z_p1 = z_mid_s - 0.45
    z_pmid = 0.5 * (z_p0 + z_p1)
    p_segs = ((z_p0, z_pmid - 0.25, 'port.fwd'),
              (z_pmid + 0.25, z_p1, 'port.aft'))
    for za, zb, tag in p_segs:
        zc = 0.5 * (za + zb)
        hw_v, hh_v, yo, ch = sf.section(stations, zc)
        ch = sf.clamped(hw_v, hh_v, ch)
        face_h = max((hh_v - ch) * 2.0 * 0.96, 1.24)
        fx = _flank(stations, zc, yo)
        loc_x = fx - _SKIN + _WRAP_T * 0.5
        sh.wrap_panel(parts, 'frigate.wrap.' + tag, hull_mat,
                      (-loc_x, yo, zc),
                      size=(zb - za, face_h, _WRAP_T),
                      facing='port', detail=detail)

    # Starboard side: forward-of-bay dual wraps stopping cleanly before z_bay
    z_s0 = z_bow_s + 0.40
    z_s1 = z_bay - 2.10
    z_smid = 0.5 * (z_s0 + z_s1)
    s_segs = ((z_s0, z_smid - 0.22, 'stbd.fwd'),
              (z_smid + 0.22, z_s1, 'stbd.mid'))
    for za, zb, tag in s_segs:
        zc = 0.5 * (za + zb)
        hw_v, hh_v, yo, ch = sf.section(stations, zc)
        ch = sf.clamped(hw_v, hh_v, ch)
        face_h = max((hh_v - ch) * 2.0 * 0.96, 1.24)
        fx = _flank(stations, zc, yo)
        loc_x = fx - _SKIN + _WRAP_T * 0.5
        sh.wrap_panel(parts, 'frigate.wrap.' + tag, hull_mat,
                      (loc_x, yo, zc),
                      size=(zb - za, face_h, _WRAP_T),
                      facing='starboard', detail=detail)

    if detail < 2:
        return

    # Longitudinal armored upper & lower flank chines + dorsal sensor conduit
    z_mid_c = 0.5 * (z_bow_s + z_mid_s)
    mid_len = (z_mid_s - z_bow_s) * 0.92
    hw_c, hh_c, yo_c, ch_c = sf.section(stations, z_mid_c)
    st_h = hh_c - sf.clamped(hw_c, hh_c, ch_c)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'frigate.chine.up.' + tag, kit.ROLE_HULL,
                   (side * (hw_c * 0.80), yo_c + st_h + 0.24, z_mid_c),
                   (0.46, 0.30, mid_len), hull_mat,
                   detail=detail, bevel=0.030, col=sh.HULL_MID_SRGB)
        sh.bev_box(parts, 'frigate.chine.lo.' + tag, kit.ROLE_HULL,
                   (side * (hw_c * 0.80), yo_c - st_h - 0.24, z_mid_c),
                   (0.46, 0.30, mid_len), hull_mat,
                   detail=detail, bevel=0.030, col=sh.HULL_DARK_SRGB)

    # Ventral armored keel sensor spine + service hatch recesses
    by_c = sf.bottom_y(stations, z_mid_c, 0.0)
    sh.chamfer_bev(parts, 'frigate.keel.spine', kit.ROLE_HULL,
                   (0.0, by_c - 0.10, z_mid_c),
                   (1.48, 0.42, mid_len), hull_mat,
                   chamfer=0.16, detail=detail, bevel=0.030,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 3:
        for hi, zh in enumerate((-6.8, -1.6, 3.6)):
            sh.bev_box(parts, 'frigate.keel.hatch.%d' % hi, kit.ROLE_RECESS,
                       (0.0, by_c - 0.28, zh),
                       (0.76, 0.12, 1.40), hull_mat,
                       detail=detail, bevel=0.016, col=sh.RECESS_DEEP_SRGB)

    # Wrap tension straps across mid-hull deck & keel
    for si, zs in enumerate((-7.4, -3.2, 1.4)):
        ty_s = sf.top_y(stations, zs, 0.0)
        by_s = sf.bottom_y(stations, zs, 0.0)
        hw_s = sf.section(stations, zs)[0]
        sh.wrap_strap(parts, 'frigate.strap.top.%d' % si, hull_mat,
                      (0.0, ty_s - 0.02, zs),
                      span=hw_s * 1.48, axis='x', detail=detail)
        sh.wrap_strap(parts, 'frigate.strap.bot.%d' % si, hull_mat,
                      (0.0, by_s + 0.02, zs),
                      span=hw_s * 1.38, axis='x', detail=detail)


def _seams_and_ribs(parts, hull_mat, stations, z_bow_s, z_mid_s, detail):
    """Heavy beveled structural zone bulkhead collars and hull frame ribs."""
    for tag, zs in (('bow', z_bow_s), ('stern', z_mid_s)):
        sh.seam_collar(parts, 'frigate.collar.' + tag, stations, zs,
                       hull_mat, over=0.085, thick=0.28, detail=detail,
                       col=sh.TRIM_STEEL_SRGB)
        if detail >= 2:
            deck = sf.top_y(stations, zs, 0.0)
            sh.shutter_seam(parts, 'frigate.seam.%s.deck' % tag, hull_mat,
                            (0.0, deck + 0.04, zs),
                            size=(1.10, 0.20, 0.22), detail=detail)
    if detail >= 2:
        # Intermediate structural frame ribs breaking up the 32u hull cleanly
        for ri, zr in enumerate((-13.4, -6.2, -0.4, 9.6, 13.0)):
            sh.seam_collar(parts, 'frigate.rib.%d' % ri, stations, zr,
                           hull_mat, over=0.055, thick=0.18, detail=detail,
                           col=sh.HULL_DARK_SRGB)


def _bow_sensor(parts, glow, hull_mat, glow_mat, stations, z_loft0,
                z_bow_s, z_collar, detail):
    """Sculpted armored bow prow, shuttered sensor bay, and hidden collar."""
    hw0, hh0, yo0, _ = sf.section(stations, z_loft0 + 0.22)
    sh.shutter_bank(parts, 'frigate.sensor.nose', hull_mat,
                    (0.0, yo0, z_loft0 + 0.06),
                    size=(max(hw0 * 1.72, 1.30), max(hh0 * 1.62, 0.96), 0.18),
                    facing='nose', detail=detail)
    hw.docking_collar(parts, glow, 'frigate.collar', hull_mat, glow_mat,
                      (0.0, yo0, z_collar), facing='nose', detail=detail)
    sh.shutter_bank(parts, 'frigate.collar.shutter', hull_mat,
                    (0.0, yo0, z_collar - 0.06),
                    size=(1.08, 0.90, 0.18), facing='nose', detail=detail)

    if detail < 2:
        return

    # Armored bow brow cowl & side cheek armor plates
    for sign, tag in ((1.0, 'top'), (-1.0, 'bot')):
        sh.bev_box(parts, 'frigate.bow.brow.' + tag, kit.ROLE_ARMOUR,
                   (0.0, yo0 + sign * (hh0 + 0.02), z_loft0 + 0.85),
                   (hw0 * 1.76, 0.26, 2.00), hull_mat,
                   detail=detail, bevel=0.028, col=sh.WRAP_MAUVE_SRGB)
    z_bm = 0.5 * (z_loft0 + z_bow_s)
    hw_b, hh_b, yo_b, _ = sf.section(stations, z_bm)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.chamfer_bev(parts, 'frigate.bow.cheek.' + tag, kit.ROLE_HULL,
                       (side * (hw_b - 0.02), yo_b, z_bm),
                       (0.38, hh_b * 1.14, 4.40), hull_mat,
                       chamfer=0.12, detail=detail, bevel=0.028,
                       col=sh.HULL_DARK_SRGB)
        if detail >= 3:
            sh.shutter_bank(parts, 'frigate.bow.slit.' + tag, hull_mat,
                            (side * (hw_b + 0.16), yo_b + 0.04, z_bm),
                            size=(1.50, 0.62, 0.16),
                            facing='starboard' if side > 0 else 'port',
                            detail=detail)

    # Dorsal bow shuttered sensor deck
    deck = sf.top_y(stations, z_loft0 + 1.80, 0.0)
    sh.shutter_bank(parts, 'frigate.sensor.deck', hull_mat,
                    (0.0, deck + 0.02, z_loft0 + 1.80),
                    size=(1.40, 1.10, 0.16), facing='up', detail=detail)


def _lantern_citadel(parts, glow, hull_mat, glow_mat, stations, z_lantern,
                     detail):
    """Multi-tier buried command lantern bunker + dorsal spine conduit."""
    deck = sf.top_y(stations, z_lantern, 0.16)
    sh.chamfer_bev(parts, 'frigate.lantern.citadel', kit.ROLE_HULL,
                   (0.16, deck + 0.24, z_lantern),
                   (1.96, 0.72, 3.60), hull_mat,
                   chamfer=0.18, detail=detail, bevel=0.032,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 2:
        # Mauve wrap armor cheek shrouds on command citadel
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            sh.bev_box(parts, 'frigate.lantern.cheek.' + tag, kit.ROLE_ARMOUR,
                       (0.16 + side * 0.94, deck + 0.26, z_lantern),
                       (0.28, 0.54, 2.90), hull_mat,
                       detail=detail, bevel=0.024, col=sh.WRAP_MAUVE_SRGB)
        # Upper recessed command shroud framing the buried lantern well
        sh.chamfer_bev(parts, 'frigate.lantern.crown', kit.ROLE_TRIM,
                       (0.16, deck + 0.64, z_lantern - 0.20),
                       (1.20, 0.28, 1.80), hull_mat,
                       chamfer=0.10, detail=detail, bevel=0.022,
                       col=sh.TRIM_STEEL_SRGB)
    hw.buried_lantern(parts, glow, 'frigate.lantern', hull_mat, glow_mat,
                      (0.16, deck + 0.76, z_lantern - 0.20),
                      facing='up', detail=detail)


def _listening_spine(parts, hull_mat, stations, z, x, length, name,
                     detail, dish, dish_facing):
    """Armored sensor-root bastion + tall braced listening spine."""
    deck = sf.top_y(stations, z, x)
    _rx, ry, _rz = sf.SENSOR_ROOT
    sc = 1.25 if length >= 5.5 else 1.0
    p_w = 0.98 * sc
    p_h = 0.44 * sc
    p_z = 1.24 * sc

    sh.chamfer_bev(parts, name + '.bastion', kit.ROLE_HULL,
                   (x, deck + p_h * 0.5 - _BURY, z),
                   (p_w, p_h, p_z), hull_mat,
                   chamfer=0.14 * sc, detail=detail, bevel=0.028,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 2:
        sh.chamfer_bev(parts, name + '.hood', kit.ROLE_ARMOUR,
                       (x, deck + p_h - _BURY + 0.05, z),
                       (p_w * 0.78, 0.22, p_z * 0.78), hull_mat,
                       chamfer=0.10, detail=detail, bevel=0.022,
                       col=sh.WRAP_MAUVE_SRGB)

    root_y = deck + p_h - _BURY + ry * 0.46
    hw.sensor_root(parts, name + '.root', hull_mat,
                   (x, root_y, z), detail=detail)
    mast_base = (x, root_y + ry * 0.14, z)
    sh.listening_mast(parts, name, hull_mat, mast_base,
                      length=length, facing='up', detail=detail,
                      dish=dish, dish_facing=dish_facing)

    # Structural guy-stays anchoring each tall listening spine cleanly
    if detail >= 2:
        stay_top = (x, mast_base[1] + length * 0.34, z)
        sx = 0.72 * sc
        sz = 0.92 * sc
        for si, (dx, dz) in enumerate(((-sx, -sz), (sx, -sz), (0.0, sz))):
            ax = max(-1.60, min(1.60, x + dx))
            az = z + dz
            ay = sf.top_y(stations, az, ax) - 0.08
            sh.angled_strut(parts, '%s.stay.%d' % (name, si), kit.ROLE_TRIM,
                            (ax, ay, az), stay_top, hull_mat,
                            radius=0.068, detail=detail,
                            col=sh.TRIM_STEEL_SRGB)


def _spine_conduit_and_arrays(parts, hull_mat, stations, specs, detail):
    """Dorsal armored sensor conduit linking spines + passive array runs."""
    # Quiet armored dorsal conduit linking forward to aft listening spines
    z0, z1 = -12.6, 1.2
    zc = 0.5 * (z0 + z1)
    ty = sf.top_y(stations, zc, 0.0)
    sh.bev_box(parts, 'frigate.dorsal.conduit', kit.ROLE_HULL,
               (0.0, ty - 0.04, zc),
               (0.56, 0.24, z1 - z0), hull_mat,
               detail=detail, bevel=0.024, col=sh.HULL_DARK_SRGB)
    for z, x, count in specs:
        deck = sf.top_y(stations, z, x)
        hw.passive_array(parts, 'frigate.array.z%+.0f' % z, hull_mat,
                         (x + (0.66 if x <= 0 else -0.66), deck + 0.02, z),
                         count=count, axis='z', detail=detail)


def _bays(parts, hull_mat, stations, z_bay, detail):
    """Starboard open §G5 shuttered bay + mirrored port sealed shuttered bay."""
    H = kit.ROLE_HULL
    _hw, _hh, yo, _ = sf.section(stations, z_bay)
    fx = _flank(stations, z_bay, yo)
    bay_sz = 3.50
    bay_sy = 1.56
    bay_depth = 1.80
    wall_t = 0.26

    # Starboard OPEN service bay (inboard + fwd + aft walls; NO outboard face!)
    in_x = fx - _SKIN + wall_t * 0.5
    sh.bev_box(parts, 'frigate.bay.inboard', H,
               (in_x, yo, z_bay), (wall_t, bay_sy, bay_sz), hull_mat,
               detail=detail, bevel=0.024, col=sh.HULL_DARK_SRGB)
    wall_x = fx + bay_depth * 0.5 - _SKIN
    wall_sx = bay_depth + _SKIN + 0.06
    for tag, zz in (('fwd', z_bay - bay_sz * 0.5),
                    ('aft', z_bay + bay_sz * 0.5)):
        sh.chamfer_bev(parts, 'frigate.bay.%s' % tag, H,
                       (wall_x, yo, zz), (wall_sx, bay_sy, 0.26), hull_mat,
                       chamfer=0.08, detail=detail, bevel=0.024,
                       col=sh.HULL_MID_SRGB)
    # Recessed half-canopy overhead gantry lintel (outboard stays fully open)
    if detail >= 2:
        sh.bev_box(parts, 'frigate.bay.canopy', kit.ROLE_ARMOUR,
                   (fx + bay_depth * 0.34, yo + bay_sy * 0.46, z_bay),
                   (bay_depth * 0.72, 0.20, bay_sz + 0.16), hull_mat,
                   detail=detail, bevel=0.022, col=sh.WRAP_MAUVE_SRGB)

    # Cradle pad + heavy keel support strut
    pad_sx, pad_sy, pad_sz = 1.62, 0.24, 2.40
    pad_x = fx + 0.68
    pad_y = yo - 0.48
    sh.bev_box(parts, 'frigate.bay.pad', H,
               (pad_x, pad_y, z_bay), (pad_sx, pad_sy, pad_sz), hull_mat,
               detail=detail, bevel=0.022, col=sh.TRIM_STEEL_SRGB)
    sh.bev_box(parts, 'frigate.bay.keel', H,
               ((fx + pad_x) * 0.5, (yo + pad_y) * 0.5, z_bay),
               (abs(pad_x - fx) + 0.46, abs(yo - pad_y) + 0.30, 0.86),
               hull_mat, detail=detail, bevel=0.022, col=sh.HULL_DARK_SRGB)

    # Shuttered inner blast door overlapping the inboard wall
    sh.shutter_bank(parts, 'frigate.bay.door', hull_mat,
                    (fx + 0.12, yo, z_bay),
                    size=(bay_sz * 0.86, bay_sy * 0.86, 0.16),
                    facing='starboard', detail=detail)

    # Port mirrored CLOSED shuttered bay (fulfills "shuttered bays" + balances X)
    if detail >= 2:
        sh.chamfer_bev(parts, 'frigate.bay.port.frame', H,
                       (-(fx + 0.14), yo, z_bay),
                       (0.54, bay_sy * 0.94, bay_sz * 0.94), hull_mat,
                       chamfer=0.12, detail=detail, bevel=0.026,
                       col=sh.HULL_DARK_SRGB)
        sh.shutter_bank(parts, 'frigate.bay.port.door', hull_mat,
                        (-(fx + 0.38), yo, z_bay),
                        size=(bay_sz * 0.80, bay_sy * 0.78, 0.16),
                        facing='port', detail=detail)


def _bay_craft(parts, hull_mat, stations, z_bay, detail):
    """Sculpted human-scale (~2.0 u) nested watch-shuttle anchored to pad."""
    H = kit.ROLE_HULL
    _hw, _hh, yo, _ = sf.section(stations, z_bay)
    fx = _flank(stations, z_bay, yo)
    pad_x = fx + 0.68
    pad_y = yo - 0.48
    y_c = pad_y + 0.20

    sh.chamfer_bev(parts, 'frigate.berth.craft.body', H,
                   (pad_x, y_c, z_bay), (0.56, 0.32, 1.28), hull_mat,
                   chamfer=0.08, detail=detail, bevel=0.018,
                   col=sh.HULL_MID_SRGB)
    sh.bev_box(parts, 'frigate.berth.craft.nose', kit.ROLE_ARMOUR,
               (pad_x, y_c - 0.02, z_bay - 0.76), (0.40, 0.24, 0.46),
               hull_mat, detail=detail, bevel=0.016, col=sh.WRAP_MAUVE_SRGB)
    sh.bev_box(parts, 'frigate.berth.craft.tail', H,
               (pad_x, y_c + 0.02, z_bay + 0.76), (0.38, 0.24, 0.40),
               hull_mat, detail=detail, bevel=0.016, col=sh.HULL_DARK_SRGB)
    sh.bev_box(parts, 'frigate.berth.craft.keel', kit.ROLE_TRIM,
               (pad_x, pad_y + 0.08, z_bay), (0.34, 0.18, 0.92),
               hull_mat, detail=detail, bevel=0.014, col=sh.TRIM_STEEL_SRGB)
    # Tiny mauve wrap cheeks on nested tender
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        sh.bev_box(parts, 'frigate.berth.craft.wrap.' + tag, kit.ROLE_ARMOUR,
                   (pad_x + side * 0.27, y_c, z_bay),
                   (0.08, 0.20, 0.82), hull_mat,
                   detail=detail, bevel=0.010, col=sh.WRAP_MAUVE_SRGB)


def _stern_shroud(parts, hull_mat, stations, z_mid_s, z_trans, detail):
    """Armored stern drive superstructure, stabilizer spines, and cooling bays."""
    if detail < 2:
        return
    z_sc = 0.5 * (z_mid_s + z_trans)
    s_len = (z_trans - z_mid_s) * 0.84
    hw_s, hh_s, yo_s, _ = sf.section(stations, z_sc)
    ty_s = sf.top_y(stations, z_sc, 0.0)
    by_s = sf.bottom_y(stations, z_sc, 0.0)

    sh.chamfer_bev(parts, 'frigate.stern.dorsal', kit.ROLE_HULL,
                   (0.0, ty_s + 0.14, z_sc),
                   (1.56, 0.44, s_len), hull_mat,
                   chamfer=0.14, detail=detail, bevel=0.028,
                   col=sh.HULL_DARK_SRGB)
    sh.chamfer_bev(parts, 'frigate.stern.ventral', kit.ROLE_HULL,
                   (0.0, by_s - 0.14, z_sc),
                   (1.40, 0.42, s_len), hull_mat,
                   chamfer=0.14, detail=detail, bevel=0.028,
                   col=sh.HULL_DARK_SRGB)
    if detail >= 3:
        # Stern mauve baffle side-plates forward of radiator wings
        z_sp = z_mid_s + 1.85
        hw_p, hh_p, yo_p, _ = sf.section(stations, z_sp)
        for side, facing in ((-1.0, 'port'), (1.0, 'starboard')):
            sh.wrap_panel(parts, 'frigate.stern.wrap.' + facing, hull_mat,
                          (side * (hw_p - 0.02), yo_p, z_sp),
                          size=(2.60, hh_p * 1.16, 0.18),
                          facing=facing, detail=2)
        sh.shutter_bank(parts, 'frigate.stern.vent', hull_mat,
                        (0.0, ty_s + 0.34, z_sc + 0.60),
                        size=(1.08, 1.80, 0.14), facing='up', detail=detail)


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Hollow Reach vigil ship (frigate class)."""
    H = kit.ROLE_HULL
    stations = _frigate_stations(l, b, h)

    z_loft0 = l * -0.530
    z_bow_s = l * -0.310
    z_mid_s = l *  0.210
    z_trans = l *  0.470
    z_drive = l *  0.470

    z_collar = z_loft0 + 0.20
    z_bay = 4.20
    z_lantern = -1.60
    z_rad = 11.40
    z_mast0 = -12.40
    z_mast1 = -5.60
    z_mast2 = 0.80

    # ── WATCH LOFT (always) ──────────────────────────────────────────────
    sh.beveled_loft(parts, 'frigate.watchloft', H, stations, hull_mat,
                    detail=detail, bevel=0.038, col=sh.HULL_MID_SRGB)

    # ── DRIVE FACE (always): 8 hollow baffled glowing nozzles ────────────
    d_w, d_h, d_yo, _ = sf.section(stations, z_trans)
    hw.drive_face(parts, glow, 'frigate.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_drive), max(d_w * 0.92, 1.00),
                  max(d_h * 0.88, 0.78),
                  nozzles=8, depth=0.62, detail=detail)
    sh.chamfer_bev(parts, 'frigate.drive.root', H,
                   (0.0, d_yo, z_trans - 0.42),
                   (d_w * 2.0 + 0.22, d_h * 2.0 + 0.16, 1.10), hull_mat,
                   chamfer=0.26, detail=detail, bevel=0.030,
                   col=sh.HULL_DARK_SRGB)

    # ── §G3 RADIATORS (always) ───────────────────────────────────────────
    _radiators(parts, hull_mat, stations, z_rad, detail)

    # ── PRIMARY LISTENING SPINE (always; dish at detail 3) ───────────────
    _listening_spine(parts, hull_mat, stations, z_mast0, -0.38, _MAST0,
                     'frigate.mast.0', detail, dish=(detail >= 3),
                     dish_facing=(-0.32, 0.16, -0.93))

    if detail < 1:
        return

    # ── MID WRAPS, CHINES, KEEL SPINE (detail 1+) ────────────────────────
    _wraps_and_chines(parts, hull_mat, stations, z_bow_s, z_mid_s, z_bay,
                      detail)

    # ── ZONE BULKHEAD COLLARS + RIBS (detail 1+) ─────────────────────────
    _seams_and_ribs(parts, hull_mat, stations, z_bow_s, z_mid_s, detail)

    # ── BOW SHUTTERED SENSOR + HIDDEN COLLAR (detail 1+) ─────────────────
    _bow_sensor(parts, glow, hull_mat, glow_mat, stations, z_loft0,
                z_bow_s, z_collar, detail)

    # ── BURIED COMMAND LANTERN CITADEL (detail 1+) ───────────────────────
    _lantern_citadel(parts, glow, hull_mat, glow_mat, stations, z_lantern,
                     detail)

    # ── §G5 SHUTTERED BAYS (detail 1+) ───────────────────────────────────
    _bays(parts, hull_mat, stations, z_bay, detail)

    # ── REDUNDANT LISTENING SPINES (detail 1+) ───────────────────────────
    _listening_spine(parts, hull_mat, stations, z_mast1, 1.05, _MAST1,
                     'frigate.mast.1', detail, dish=(detail >= 3),
                     dish_facing=(0.45, 0.15, -0.88))
    _listening_spine(parts, hull_mat, stations, z_mast2, -0.92, _MAST2,
                     'frigate.mast.2', detail, dish=(detail >= 3),
                     dish_facing=(-0.48, 0.16, -0.86))

    if detail < 2:
        return

    # ── STERN SUPERSTRUCTURE SHROUDS (detail 2+) ─────────────────────────
    _stern_shroud(parts, hull_mat, stations, z_mid_s, z_trans, detail)

    # ── DORSAL CONDUIT + PASSIVE ARRAYS ALONG SPINES (detail 2+) ─────────
    _spine_conduit_and_arrays(parts, hull_mat, stations,
                              ((z_mast0, -0.38, 10),
                               (z_mast1,  1.05,  6),
                               (z_mast2, -0.92,  5)),
                              detail)

    if detail < 3:
        return

    # ── NESTED WATCH-SHUTTLE (detail 3) ──────────────────────────────────
    _bay_craft(parts, hull_mat, stations, z_bay, detail)
