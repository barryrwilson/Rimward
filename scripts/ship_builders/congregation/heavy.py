"""Congregation Heavy — WARDSHIP (Pass C).

Bible §4.9 heavy: "A compact armored pilgrim escort with a protected
forward chapel/observatory, defensive batteries kept below the rib line,
and redundant life-support vaults."

Pass C craft: smooth thick armored cylindrical drum spine, continuous
elliptical-wrapping silver structural ribs (zero stitch-dots), luminous
geodesic forward chapel/observatory framed by heavy arched silver brow cage
ribs and a sculpted armored ventral prow keel, recessed ventral defensive
gun casemates with twin barrels below the rib line, four smooth life-support
vault shrines on beveled cradles, recessed candle-amber flank galleries,
dual violet Wakeglass fire-control optics, swept dorsal shelter sails,
beveled stern radiators, and 6 hollow glowing stern thruster bells.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import ritual as rt
from . import surface as sf


# Absolute structural sizes. Not scaled by l, b or h.
_NAVE_R = 1.32
_NAVE_RY = 1.24
_NAVE_LEN = 2.75
_HUB_R = 1.02
_BAY_LEN = sf.DRUM_BAY_LEN
_BAY_N = 6
_BURY = 0.14
_BAT = (0.72, 0.40, 1.04)
_PAD = (0.56, 0.36, 1.66)
_RAD = (0.24, 1.48, 2.35)


def _heavy_stations(l, b, h):
    """Thick armored nearly-circular wardship drum."""
    return [
        sf.fair(l * -0.455, b * 0.150, h * 0.215, 0.00),  # loft bow collar
        sf.fair(l * -0.390, b * 0.228, h * 0.330, 0.00),
        sf.fair(l * -0.310, b * 0.275, h * 0.398, 0.00),
        sf.fair(l * -0.240, b * 0.296, h * 0.428, 0.00),  # bow/mid
        sf.fair(l * -0.090, b * 0.312, h * 0.448, 0.00),
        sf.fair(l *  0.045, b * 0.314, h * 0.450, 0.00),  # max armored drum
        sf.fair(l *  0.185, b * 0.298, h * 0.430, 0.00),  # mid/stern
        sf.fair(l *  0.320, b * 0.268, h * 0.386, 0.00),
        sf.fair(l *  0.400, b * 0.234, h * 0.340, 0.00),
        sf.fair(l *  0.455, b * 0.194, h * 0.276, 0.00),  # transom
    ]


def _centers(z0, z1, n):
    if n <= 1:
        return ((z0 + z1) * 0.5,)
    step = (z1 - z0) / float(n - 1)
    return tuple(z0 + step * i for i in range(n))


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Congregation wardship (heavy class, Pass C)."""
    segs = 2 if detail >= 3 else 1
    stations = _heavy_stations(l, b, h)

    z_nose = l * -0.455
    z_stern = l * 0.455
    z_nave = z_nose - (_NAVE_LEN * 0.5 - 0.72)

    # ── Thick smooth armored drum loft (detail 0+) ───────────────────────
    rt.drum_loft(parts, 'heavy.drum', kit.ROLE_HULL, stations, hull_mat,
                 detail=detail)

    # ── Protected forward geodesic chapel/observatory (detail 0+) ────────
    hw.observation_nave(parts, glow, 'heavy.nave', hull_mat, glow_mat,
                        (0.0, 0.04, z_nave),
                        radius=_NAVE_R, length=_NAVE_LEN, detail=detail,
                        ry=_NAVE_RY)

    # ── Hollow glowing stern drive face — 6 bells (detail 0+) ────────────
    d_rx, d_ry, d_yo = sf.drum_rx_ry(stations, z_stern)
    hw.drive_face(parts, glow, 'heavy.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern), max(d_rx * 0.94, 0.78),
                  max(d_ry * 0.90, 0.64),
                  nozzles=6, depth=0.60, detail=detail)

    if detail < 1:
        return

    # ── Armored ventral prow keel & chapel brow armor guards ─────────────
    z_keel = l * -0.365
    by_k = sf.bottom_y(stations, z_keel, 0.0)
    hw.prow_keel(parts, 'heavy.prow-keel', hull_mat,
                 (0.0, by_k, z_keel), length=2.85, height=0.88, thick=0.28,
                 detail=detail)

    # Heavy silver protective brow cage ribs framing the forward observatory
    cage_specs = (
        (z_nose + 0.16, 1.04),
        (z_nose - 0.36, 0.98),
        (z_nose + 0.92, 1.02),
    )
    if detail == 2:
        cage_specs = cage_specs[:2]
    for i, (cz, mult) in enumerate(cage_specs):
        rx_c, ry_c, yo_c = sf.drum_rx_ry(stations, max(cz, z_nose))
        if cz < z_nose:
            rx_c, ry_c = _NAVE_R * 0.95, _NAVE_RY * 0.95
        rt.rib_ring(parts, 'heavy.cage.%02d' % i, hull_mat,
                    (0.0, yo_c + (0.04 if cz < z_nose else 0.0), cz),
                    rx_c * mult, detail=detail, ry=ry_c * mult,
                    depth=0.26, proud=0.11)

    if detail >= 2:
        # Dorsal & ventral armored brow cheek plates shielding the observatory
        for tag, dy in (('top', _NAVE_RY * 0.96), ('bot', -_NAVE_RY * 0.92)):
            kit.box(parts, 'heavy.brow.' + tag, kit.ROLE_HULL,
                    (0.0, dy, z_nose - 0.10), (1.05, 0.24, 1.35),
                    hull_mat, bevel=0.04, segments=segs)

    # ── Dorsal armored spine drum bays ───────────────────────────────────
    n_bay = _BAY_N if detail != 2 else _BAY_N // 2
    bay_first = l * -0.220
    bay_last = l * 0.240
    bay_zs = _centers(bay_first, bay_last, n_bay)
    for i, cz in enumerate(bay_zs):
        ty = sf.top_y(stations, cz, 0.0)
        rt.drum_bay(parts, 'heavy.bay.%02d' % i, hull_mat,
                    (0.0, ty - 0.34, cz),
                    radius=sf.DRUM_BAY_R * 1.18,
                    length=_BAY_LEN, detail=detail)

    # ── Four redundant life-support shrine vaults on beveled flank pads ──
    vault_zs = (l * -0.060, l * 0.090)
    if detail == 2:
        vault_zs = vault_zs[:1]
    y_vault = 0.22
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        for i, cz in enumerate(vault_zs):
            fx = sf.flank_x(stations, cz, y_vault)
            if fx <= 0.0:
                continue
            x_pad = side * (fx - _PAD[0] * 0.5 + _BURY)
            kit.box(parts, 'heavy.vault.pad.%s.%d' % (tag, i), kit.ROLE_HULL,
                    (x_pad, y_vault, cz), _PAD, hull_mat,
                    bevel=0.036, segments=segs)
            x_can = side * (abs(x_pad) + 0.14)
            rt.shrine_can(parts, 'heavy.vault.%s.%d' % (tag, i), hull_mat,
                          (x_can, y_vault, cz), detail=detail)

    # ── Beveled flat stern thermal radiator slabs (pair) ─────────────────
    z_rad = l * 0.365
    sx, sy = _RAD[0], _RAD[1]
    y_rad = sf.straight_top(stations, z_rad) - sy * 0.24
    fx_rad = sf.flank_x(stations, z_rad, y_rad)
    x_rad = fx_rad - sx * 0.5 + _BURY
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_panel(parts, 'heavy.radiator.' + tag, hull_mat,
                          (side * x_rad, y_rad, z_rad), _RAD, detail=detail)

    if detail < 2:
        return

    # ── Continuous elliptical silver structural rib rings ────────────────
    n_rib = 11 if detail >= 3 else 6
    rib_zs = _centers(l * -0.340, l * 0.345, n_rib)
    for i, cz in enumerate(rib_zs):
        rx, ry, yo = sf.drum_rx_ry(stations, cz)
        rt.rib_ring(parts, 'heavy.rib.%02d' % i, hull_mat,
                    (0.0, yo, cz), rx, detail=detail, ry=ry,
                    depth=0.22, proud=0.09)

    # ── Swept dorsal shelter sail cluster ────────────────────────────────
    z_hub = l * -0.035
    y_hub = sf.top_y(stations, z_hub, 0.0) - 0.06
    kit.cyl(parts, 'heavy.sail.plinth', kit.ROLE_HULL,
            (0.0, y_hub, z_hub), 0.72, 0.65, hull_mat,
            rotation=sf.CYL_ALONG_Y, vertices=14)
    sail_angles = (0.42, 1.15, 1.99, 2.72)
    rt.sail_cluster(parts, 'heavy.sails', hull_mat,
                    (0.0, y_hub + 0.16, z_hub),
                    hub_radius=_HUB_R, detail=detail,
                    angles=sail_angles, span=2.25, chord=1.28, sweep=0.28)

    # ── Recessed ventral defensive gun batteries below the rib line ──────
    # Extra aft port casemate gives functional wardship asymmetry.
    bat_plan = (
        (1.0, 'starboard', 'stbd.fwd', l * -0.175),
        (-1.0, 'port', 'port.fwd', l * -0.175),
        (1.0, 'starboard', 'stbd.aft', l *  0.195),
        (-1.0, 'port', 'port.aft', l *  0.195),
        (-1.0, 'port', 'port.mid', l *  0.015),
    )
    if detail < 3:
        bat_plan = bat_plan[:2]
    bx, by = _BAT[0], _BAT[1]
    for side, face, tag, cz in bat_plan:
        rx_b, ry_b, yo_b = sf.drum_rx_ry(stations, cz)
        y_b = yo_b - ry_b * 0.62
        fx_b = rx_b * 0.80
        x_b = side * (fx_b - bx * 0.18)
        hw.wardship_battery(parts, 'heavy.battery.' + tag, hull_mat,
                            (x_b, y_b, cz), size=_BAT, facing=face,
                            detail=detail)

    # ── Ventral fleet docking collar ─────────────────────────────────────
    z_dock = l * 0.065
    y_dock = sf.bottom_y(stations, z_dock, 0.0)
    hw.docking_collar(parts, glow, 'heavy.dock', hull_mat, glow_mat,
                      (0.0, y_dock, z_dock), facing='down', detail=detail)

    # ── Recessed candle-amber flank observation gallery bays ─────────────
    for idx, zf in enumerate((-0.245, 0.015, 0.220)):
        if detail < 3 and idx == 1:
            continue
        cz = l * zf
        rx_w, _ry_w, yo_w = sf.drum_rx_ry(stations, cz)
        for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
            rt.amber_bay_window(parts, glow, 'heavy.win.%s.%d' % (tag, idx),
                                hull_mat, glow_mat,
                                (side * (rx_w - 0.02), yo_w + 0.18, cz),
                                (0.20, 0.34, 1.05), facing=tag,
                                mullions=3, detail=detail)

    # ── Mid-band candle guidance lamps ───────────────────────────────────
    z_lamp = l * 0.015
    y_lamp = 0.72
    rx_l, ry_l, yo_l = sf.drum_rx_ry(stations, z_lamp)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        lx = side * (rx_l * 0.92)
        hw.lamp_row(parts, glow, 'heavy.lamps.' + tag,
                    hull_mat, glow_mat, (lx, yo_l + y_lamp, z_lamp),
                    count=4, axis='z', detail=detail)

    # ── Dual restrained violet Wakeglass fire-control optics on bow brow ─
    z_opt = l * -0.345
    rx_o, ry_o, yo_o = sf.drum_rx_ry(stations, z_opt)
    for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
        hw.wakeglass_optic(parts, glow, 'heavy.optic.' + tag,
                           hull_mat, glow_mat,
                           (side * (rx_o * 0.84), yo_o + ry_o * 0.44, z_opt),
                           facing=tag, detail=detail, radius=0.20)
