"""Congregation Cutter — REFUGE LAUNCH (Pass C).

Bible §4.9: "A rescue-oriented vessel with a broad receiving lock, warm
beacon nave, medical stores, and deployable shelter sails. Its posture is
invitational but durable."

Pass C craft: smooth revolved elliptical durable drum spine, continuous
elliptical-wrapping silver structural ribs (eliminating stitch-dots), warm
luminous geodesic ogive beacon nave, broad chin-faired receiving lock,
beveled medical archive vaults, recessed candle-amber refuge bay galleries,
dorsal shelter sail fan + sculpted pleated ventral shelter drapes, ventral
docking collar, and 4 hollow glowing stern thruster bells.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import ritual as rt
from . import hardware as hw


# Absolute repeated-module sizes. Never multiplied by ship l, b or h.
_BAY_N = 4
_BAY_LEN = sf.DRUM_BAY_LEN
_BAY_R = sf.DRUM_BAY_R
_BAY_OVER = 0.12
_BAY_PITCH = _BAY_LEN - _BAY_OVER
_HUB_R = 0.44
_NAVE_R = 0.78
_NAVE_RY = 0.74
_NAVE_LEN = 1.80
_PAD = (0.64, 0.18, 0.80)


def _cutter_stations(l, b, h):
    """Durable smooth elliptical drum loft stations."""
    r = min(1.08, b * 0.22, h * 0.34)
    z0 = l * -0.382
    z1 = l * 0.465
    return [
        sf.fair(z0,          r * 0.72, r * 0.69, 0.0),
        sf.fair(l * -0.300,  r * 0.90, r * 0.84, 0.0),
        sf.fair(l * -0.120,  r,        r * 0.93, 0.0),
        sf.fair(0.0,         r,        r * 0.93, 0.0),
        sf.fair(l *  0.227,  r * 0.93, r * 0.87, 0.0),
        sf.fair(l *  0.360,  r * 0.78, r * 0.72, 0.0),
        sf.fair(z1,          r * 0.64, r * 0.56, 0.0),
    ]


def _bay0_z(l):
    return l * -0.300 + 0.10


def _bay_center_z(l, i):
    return _bay0_z(l) + _BAY_LEN * 0.5 + i * _BAY_PITCH


def _bay_joint_z(l, i):
    return _bay_center_z(l, i) + _BAY_PITCH * 0.5


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Congregation refuge launch (cutter class, Pass C)."""
    H = kit.ROLE_HULL
    segs = 2 if detail >= 3 else 1
    stations = _cutter_stations(l, b, h)

    z_nose = l * -0.495
    z_loft0 = l * -0.382
    z_bow_s = l * -0.300
    z_mid_s = l * 0.227
    z_stern = l * 0.465

    # ── Primary smooth elliptical drum loft (always) ─────────────────────
    rt.drum_loft(parts, 'cutter.hull', H, stations, hull_mat, detail=detail)

    # ── Warm luminous geodesic beacon nave at bow (always) ───────────────
    nave_z = z_nose + _NAVE_LEN * 0.5
    hw.observation_nave(parts, glow, 'cutter.nave', hull_mat, glow_mat,
                        (0.0, 0.06, nave_z),
                        radius=_NAVE_R, length=_NAVE_LEN, detail=detail,
                        ry=_NAVE_RY)

    # ── Hollow glowing stern drive face — 4 bells (always) ───────────────
    rx_t, ry_t, yo_t = sf.drum_rx_ry(stations, z_stern)
    hw.drive_face(parts, glow, 'cutter.drive', hull_mat, glow_mat,
                  (0.0, yo_t, z_stern),
                  min(rx_t, 0.64), min(ry_t, 0.54),
                  nozzles=4, depth=0.52, detail=detail)

    if detail < 1:
        return

    # ── Four smooth dorsal drum bays along mid spine ─────────────────────
    for i in range(_BAY_N):
        cz = _bay_center_z(l, i)
        ty = sf.top_y(stations, cz)
        rt.drum_bay(parts, 'cutter.bay.%02d' % i, hull_mat,
                    (0.0, ty - 0.24, cz),
                    radius=_BAY_R, length=_BAY_LEN, detail=detail)

    # ── Dorsal deployable shelter sail fan (upward/outward wings) ────────
    z_sail = l * 0.065
    ty_sail = sf.top_y(stations, z_sail)
    sail_det = detail if detail >= 2 else 0
    shelter_angles = (0.34, 1.18, 1.96, 2.80)
    rt.sail_cluster(parts, 'cutter.sails', hull_mat,
                    (0.0, ty_sail - 0.06, z_sail),
                    hub_radius=_HUB_R, detail=sail_det,
                    angles=shelter_angles, span=1.95, chord=1.18, sweep=0.26)

    # ── Broad receiving lock nested into chin fairing beneath bow nave ───
    y_lock = sf.bottom_y(stations, z_loft0, 0.0) + 0.16
    kit.box(parts, 'cutter.lock.chin', H,
            (0.0, y_lock + 0.08, z_loft0 + 0.26), (1.16, 0.72, 0.78),
            hull_mat, bevel=0.06, segments=segs)
    hw.receiving_lock(parts, glow, 'cutter.lock', hull_mat, glow_mat,
                      (0.0, y_lock, z_loft0 - 0.04),
                      facing='nose', detail=detail)

    # ── Ventral fleet docking collar (mid band) ──────────────────────────
    z_cc = l * 0.030
    hw.docking_collar(parts, glow, 'cutter.collar', hull_mat, glow_mat,
                      (0.0, sf.bottom_y(stations, z_cc), z_cc),
                      facing='down', detail=detail)

    if detail < 2:
        return

    # ── Continuous elliptical silver ribs at bay joints + zone seams ─────
    rib_zs = [(_bay_joint_z(l, i), 'cutter.joint.%02d' % i)
              for i in range(_BAY_N - 1)]
    rib_zs += [(z_bow_s, 'cutter.zone.bow'), (z_mid_s, 'cutter.zone.mid'),
               (l * 0.345, 'cutter.zone.aft')]
    for zz, rname in rib_zs:
        rx, ry, yo = sf.drum_rx_ry(stations, zz)
        rt.rib_ring(parts, rname, hull_mat,
                    (0.0, yo, zz), rx, detail=detail, ry=ry)

    # ── Sculpted pleated ventral shelter canvas drapes (+ stbd asym) ─────
    z_drape = l * -0.085
    by_drape = sf.bottom_y(stations, z_drape)
    rt.canvas_drape(parts, 'cutter.drape.keel', hull_mat,
                    (0.0, by_drape + 0.04, z_drape), detail=detail, scale=1.08)
    z_asym = l * 0.130
    by_as = sf.bottom_y(stations, z_asym, 0.52)
    rt.canvas_drape(parts, 'cutter.drape.stbd', hull_mat,
                    (0.52, by_as + 0.05, z_asym), detail=detail, scale=0.96)

    # ── Medical stores: 3 beveled archive vaults on beveled cradles ──────
    stores = (
        ('port', -1.0, l * -0.140),
        ('stbd.a', 1.0, l * -0.060),
        ('stbd.b', 1.0, l * 0.090),
    )
    for tag, side, zz in stores:
        if zz <= z_bow_s or zz >= z_mid_s:
            continue
        ty = sf.top_y(stations, zz, side * 0.50)
        fx = sf.flat_half(stations, zz)
        if fx < 0.28:
            continue
        cx = side * min(fx * 0.56, 0.54)
        kit.box(parts, 'cutter.storepad.' + tag, H,
                (cx, ty - 0.05, zz), _PAD, hull_mat,
                bevel=0.025, segments=segs)
        hw.archive_box(parts, 'cutter.store.' + tag, hull_mat,
                       (cx, ty + 0.08, zz), detail=detail)

    # ── Shrine procession on mid port flank ──────────────────────────────
    z_shr = l * -0.080
    rx_sh, _ry_sh, yo_sh = sf.drum_rx_ry(stations, z_shr)
    rt.shrine_procession(parts, 'cutter.shrines', hull_mat,
                         (-(rx_sh - 0.14), yo_sh, z_shr),
                         count=4, axis='z', detail=detail)

    # ── Recessed candle-amber refuge observation galleries (both flanks) ─
    for idx, zf in enumerate((-0.180, 0.015, 0.155)):
        if detail < 3 and idx == 1:
            continue
        zz = l * zf
        rx_w, _ry_w, yo_w = sf.drum_rx_ry(stations, zz)
        for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
            # Skip port mid where shrine procession sits
            if side < 0.0 and idx == 0:
                continue
            rt.amber_bay_window(parts, glow, 'cutter.win.%s.%d' % (tag, idx),
                                hull_mat, glow_mat,
                                (side * (rx_w - 0.02), yo_w + 0.08, zz),
                                (0.16, 0.26, 0.78), facing=tag,
                                mullions=3, detail=detail)

    # ── Restrained violet Wakeglass search optics on forward brow ────────
    z_opt = l * -0.325
    rx_o, _ry_o, yo_o = sf.drum_rx_ry(stations, z_opt)
    for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
        hw.wakeglass_optic(parts, glow, 'cutter.optic.' + tag,
                           hull_mat, glow_mat,
                           (side * (rx_o * 0.78), yo_o + 0.40, z_opt),
                           facing=tag, detail=detail, radius=0.14)

    # ── Mid service-band candle lamps ────────────────────────────────────
    z_lp = l * 0.015
    y_lp = 0.22
    rx_l, _ry_l, _yo_l = sf.drum_rx_ry(stations, z_lp)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.candle_lamp(parts, glow, 'cutter.lamp.' + tag,
                       hull_mat, glow_mat, (side * (rx_l - 0.04), y_lp, z_lp),
                       facing='up', detail=detail)
