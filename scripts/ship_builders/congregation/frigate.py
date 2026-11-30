"""Congregation Frigate — PILGRIMAGE ESCORT (Pass C).

Bible §4.9: "A long outward-pointing command ship with a luminous forward
observation chamber, repeated silver ribs, sect-specific modular bays,
rescue hangar, and folded radial sails."

Pass C craft: long smooth 20-sided cylindrical drum spine directly echoing
09-congregation-further-shore-ship.png; grand luminous ogive geodesic bow
observatory with bold sculpted ventral prow keel; continuous elliptical
silver structural ribs wrapping the entire hull; repeated recessed
candle-amber observation bay galleries; sculpted radial dorsal + ventral
framed sail vanes on stepped mast crowns; pleated ventral shelter canvas
drapes; beveled open starboard rescue hangar with sculpted pilgrim shuttle;
restrained violet Wakeglass command optics; beveled stern thermal radiators;
and 8 hollow glowing stern thruster bells.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import ritual as rt
from . import hardware as hw


_OVERLAP = 0.12
_BAY_LEN = sf.DRUM_BAY_LEN
_NAVE_R = 1.24
_NAVE_RY = 1.16
_NAVE_LEN = 2.95


def _frigate_stations(l, _b, _h):
    """Long smooth cylindrical pilgrimage escort drum."""
    return [
        sf.fair(l * -0.415, 1.16, 1.10, 0.0),  # bow collar meeting nave
        sf.fair(l * -0.355, 1.50, 1.40, 0.0),
        sf.fair(l * -0.250, 1.74, 1.62, 0.0),  # bow/mid seam
        sf.fair(l * -0.120, 1.84, 1.72, 0.0),
        sf.fair(l *  0.000, 1.88, 1.76, 0.0),  # mid fullest drum
        sf.fair(l *  0.100, 1.84, 1.72, 0.0),
        sf.fair(l *  0.200, 1.74, 1.62, 0.0),  # mid/stern seam
        sf.fair(l *  0.320, 1.60, 1.48, 0.0),
        sf.fair(l *  0.405, 1.44, 1.34, 0.0),
        sf.fair(l *  0.465, 1.24, 1.14, 0.0),  # transom
    ]


def _n(detail, full, half=None, low=None, mass=None):
    if half is None:
        half = max(1, int(full) // 2)
    if low is None:
        low = max(1, int(full) // 3)
    if mass is None:
        mass = max(1, int(full) // 4)
    if detail >= 3:
        return int(full)
    if detail == 2:
        return int(half)
    if detail == 1:
        return int(low)
    return int(mass)


def _centers(z0, z1, n):
    if n <= 1:
        return ((z0 + z1) * 0.5,)
    step = (z1 - z0) / float(n - 1)
    return tuple(z0 + step * i for i in range(n))


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Congregation pilgrimage escort (frigate class, Pass C)."""
    H = kit.ROLE_HULL
    segs = 2 if detail >= 3 else 1
    stations = _frigate_stations(l, b, h)

    z_loft0 = l * -0.415
    z_bow_s = l * -0.250
    z_mid_s = l * 0.200
    z_trans = l * 0.465
    z_nave = z_loft0 - (_NAVE_LEN * 0.5 - 0.65)

    z_sail_aft = l * 0.175
    z_sail_fwd = l * -0.155
    z_hang = l * -0.045
    z_dock = l * 0.085
    z_lock = l * -0.105
    z_rad = l * 0.355
    z_lamp = l * 0.000
    z_drape = l * 0.035

    # ── Long smooth 20-sided drum loft (always) ──────────────────────────
    rt.drum_loft(parts, 'frigate.drumloft', H, stations, hull_mat,
                 detail=detail)

    # ── Grand luminous forward geodesic observation nave (always) ────────
    hw.observation_nave(parts, glow, 'frigate.nave', hull_mat, glow_mat,
                        (0.0, 0.0, z_nave),
                        radius=_NAVE_R, length=_NAVE_LEN, detail=detail,
                        ry=_NAVE_RY)

    # ── Hollow glowing stern drive face — 8 bells (always) ───────────────
    d_rx, d_ry, d_yo = sf.drum_rx_ry(stations, z_trans)
    hw.drive_face(parts, glow, 'frigate.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_trans), max(d_rx * 0.94, 0.82),
                  max(d_ry * 0.90, 0.68),
                  nozzles=8, depth=0.62, detail=detail)

    if detail < 1:
        return

    # ── Bold sculpted ventral prow keel fin beneath forward nave ─────────
    z_keel = l * -0.340
    by_k = sf.bottom_y(stations, z_keel, 0.0)
    hw.prow_keel(parts, 'frigate.prow-keel', hull_mat,
                 (0.0, by_k, z_keel), length=3.10, height=1.35, thick=0.30,
                 detail=detail)

    # ── Continuous elliptical silver structural ribs marching the spine ──
    n_ribs = _n(detail, 15, 8, 5, 0)
    for i, rz in enumerate(_centers(z_loft0 + 0.55, z_trans - 0.65, n_ribs)):
        rx, ry, yo = sf.drum_rx_ry(stations, rz)
        rt.rib_ring(parts, 'frigate.rib.%02d' % i, hull_mat,
                    (0.0, yo, rz), rx, detail=detail, ry=ry,
                    depth=0.24, proud=0.095)

    # ── Dorsal modular drum-bay spine procession ─────────────────────────
    n_bay = _n(detail, 9, 5, 3, 0)
    bay_zs = _centers(z_bow_s + 0.90, z_mid_s - 0.90, n_bay)
    for i, cz in enumerate(bay_zs):
        ty = sf.top_y(stations, cz, 0.0)
        rt.drum_bay(parts, 'frigate.bay.%02d' % i, hull_mat,
                    (0.0, ty - 0.36, cz), radius=sf.DRUM_BAY_R * 1.05,
                    length=_BAY_LEN, detail=min(detail, 2))

    # ── Sculpted radial folded sail crowns (dorsal + ventral concept fan) ─
    sail_d = detail if detail >= 2 else 1
    # Aft primary radial crown: dorsal 4-vane fan + 2 ventral vanes
    deck_aft = sf.top_y(stations, z_sail_aft, 0.0)
    keel_aft = sf.bottom_y(stations, z_sail_aft, 0.0)
    kit.cyl(parts, 'frigate.sail.aft.plinth', H,
            (0.0, deck_aft + 0.12, z_sail_aft), 0.72, 0.90, hull_mat,
            rotation=sf.CYL_ALONG_Y, vertices=14 if detail >= 3 else 10)
    kit.cyl(parts, 'frigate.sail.aft.collar', kit.ROLE_ARMOUR,
            (0.0, deck_aft + 0.35, z_sail_aft), 0.84, 0.24, hull_mat,
            rotation=sf.CYL_ALONG_Y, vertices=14 if detail >= 3 else 10)
    aft_dorsal = (0.48, 1.15, 1.99, 2.66)
    rt.sail_cluster(parts, 'frigate.sail.aft.dorsal', hull_mat,
                    (0.0, deck_aft + 0.36, z_sail_aft),
                    hub_radius=0.72, detail=sail_d,
                    angles=aft_dorsal, span=3.45, chord=1.38, sweep=0.34)
    if detail >= 2:
        # Pair of aft ventral swept solar vanes (straight from concept art!)
        for side, tag, ang in ((1.0, 'stbd', -0.78), (-1.0, 'port', -2.36)):
            radial = (math.cos(ang), math.sin(ang), 0.0)
            rt.folded_sail(parts, 'frigate.sail.aft.ventral.' + tag, hull_mat,
                           (side * 0.42, keel_aft + 0.14, z_sail_aft + 0.65),
                           facing=radial, detail=detail,
                           span=2.35, chord=1.08, sweep=0.34)

    # Forward secondary dorsal folded sail crown
    deck_fwd = sf.top_y(stations, z_sail_fwd, 0.0)
    kit.cyl(parts, 'frigate.sail.fwd.plinth', H,
            (0.0, deck_fwd + 0.10, z_sail_fwd), 0.56, 0.80, hull_mat,
            rotation=sf.CYL_ALONG_Y, vertices=12 if detail >= 3 else 8)
    fwd_dorsal = (0.68, 1.57, 2.46)
    rt.sail_cluster(parts, 'frigate.sail.fwd.dorsal', hull_mat,
                    (0.0, deck_fwd + 0.30, z_sail_fwd),
                    hub_radius=0.58, detail=sail_d,
                    angles=fwd_dorsal, span=2.85, chord=1.22, sweep=0.34)

    # ── Beveled stern thermal radiator slabs (pair) ──────────────────────
    rad_rx, _rad_ry, rad_yo = sf.drum_rx_ry(stations, z_rad)
    rad_size = (0.20, 2.55, 4.15)
    rad_x = rad_rx + rad_size[0] * 0.5 - 0.16
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_panel(parts, 'frigate.rad.%s' % tag, hull_mat,
                          (side * rad_x, rad_yo + 0.35, z_rad),
                          rad_size, detail=detail)

    # ── Upgraded open starboard rescue hangar + sculpted shuttle ─────────
    _hangar(parts, glow, hull_mat, glow_mat, stations, z_hang, detail, segs)

    # ── Ventral fleet docking collar + receiving lock ────────────────────
    keel_d = sf.bottom_y(stations, z_dock, 0.0)
    hw.docking_collar(parts, glow, 'frigate.dock', hull_mat, glow_mat,
                      (0.0, keel_d, z_dock), facing='down', detail=detail)
    keel_l = sf.bottom_y(stations, z_lock, 0.0)
    hw.receiving_lock(parts, glow, 'frigate.lock', hull_mat, glow_mat,
                      (0.0, keel_l, z_lock), facing='down', detail=detail)

    if detail < 2:
        return

    # ── Sect-specific shrine processions (starboard one can longer) ──────
    _sect_bays(parts, hull_mat, stations, l, detail)

    # ── Repeated recessed candle-amber observation gallery bays ──────────
    win_zs = (l * -0.305, l * -0.195, l * -0.085, l * 0.045, l * 0.135)
    if detail < 3:
        win_zs = win_zs[::2]
    for i, wz in enumerate(win_zs):
        rx_w, _ry_w, yo_w = sf.drum_rx_ry(stations, wz)
        for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
            # Avoid overlapping the open starboard hangar
            if side > 0.0 and abs(wz - z_hang) < 2.1:
                continue
            rt.amber_bay_window(parts, glow, 'frigate.win.%s.%d' % (tag, i),
                                hull_mat, glow_mat,
                                (side * (rx_w - 0.02), yo_w + 0.16, wz),
                                (0.22, 0.42, 1.35), facing=tag,
                                mullions=3, detail=detail)

    # ── Mid-band dorsal candle lamp rail ─────────────────────────────────
    lamp_y = sf.top_y(stations, z_lamp, 0.0)
    kit.box(parts, 'frigate.lamps.rail', H,
            (0.0, lamp_y - 0.04, z_lamp),
            (0.32, 0.16, 5.40), hull_mat, bevel=0.025, segments=segs)
    hw.lamp_row(parts, glow, 'frigate.lamps', hull_mat, glow_mat,
                (0.0, lamp_y + 0.03, z_lamp), count=5, axis='z',
                detail=detail)

    # ── Sculpted pleated stowed shelter canvas drapes under midship ──────
    keel_c = sf.bottom_y(stations, z_drape, 0.0)
    rt.canvas_drape(parts, 'frigate.drape.a', hull_mat,
                    (0.0, keel_c + 0.06, z_drape), detail=detail, scale=1.55)
    if detail >= 3:
        keel_c2 = sf.bottom_y(stations, z_drape - 2.10, -0.55)
        rt.canvas_drape(parts, 'frigate.drape.b', hull_mat,
                        (-0.55, keel_c2 + 0.08, z_drape - 2.10),
                        detail=detail, scale=1.35)

    if detail < 3:
        return

    # ── Restrained violet Wakeglass command optics on forward bow brow ───
    z_opt = l * -0.310
    rx_o, ry_o, yo_o = sf.drum_rx_ry(stations, z_opt)
    hw.wakeglass_optic(parts, glow, 'frigate.optic.dorsal',
                       hull_mat, glow_mat,
                       (0.0, yo_o + ry_o - 0.02, z_opt - 0.45),
                       facing='up', detail=detail, radius=0.22)
    for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
        hw.wakeglass_optic(parts, glow, 'frigate.optic.' + tag,
                           hull_mat, glow_mat,
                           (side * (rx_o * 0.88), yo_o + ry_o * 0.42, z_opt),
                           facing=tag, detail=detail, radius=0.22)

    # ── Beveled rescue archive stores seated on hangar pad ───────────────
    hang_rx, _hang_ry, hang_yo = sf.drum_rx_ry(stations, z_hang)
    pad_top = hang_yo - 0.84 + 0.10
    store_y = pad_top + sf.ARCHIVE[1] * 0.5 - 0.14
    hw.archive_box(parts, 'frigate.store.0', hull_mat,
                   (hang_rx + 0.52, store_y, z_hang - 0.92), detail=detail)
    hw.archive_box(parts, 'frigate.store.1', hull_mat,
                   (hang_rx + 0.52, store_y, z_hang + 0.92), detail=detail)


def _sect_bays(parts, hull_mat, stations, l, detail):
    """Port / starboard / dorsal shrine processions. Starboard run is longer."""
    specs = (
        ('stbd', l * 0.125, 4, 1.0, 0.0),
        ('port', l * 0.000, 3, -1.0, 0.0),
        ('dorsal', l * -0.335, 3, 0.0, 1.0),
    )
    for tag, cz, count, sx, sy in specs:
        rx, ry, yo = sf.drum_rx_ry(stations, cz)
        if sy > 0.0:
            loc = (0.0, yo + ry + sf.SHRINE_CAN_R - 0.16, cz)
        else:
            loc = (sx * (rx + sf.SHRINE_CAN_R - 0.16), yo - 0.28, cz)
        rt.shrine_procession(parts, 'frigate.sect.%s' % tag, hull_mat,
                             loc, count=count, axis='z', detail=detail)


def _hangar(parts, glow, hull_mat, glow_mat, stations, z_hang, detail, segs):
    """Beveled open starboard rescue hangar with sculpted pilgrim shuttle."""
    H = kit.ROLE_HULL
    rx, _ry, yo = sf.drum_rx_ry(stations, z_hang)
    wall_x = rx - 0.04

    # Three beveled structural hangar walls (open outboard & overhead)
    kit.box(parts, 'frigate.hangar.wall.in', H,
            (wall_x, yo - 0.16, z_hang),
            (0.26, 1.28, 2.75), hull_mat, bevel=0.032, segments=segs)
    kit.box(parts, 'frigate.hangar.wall.fwd', H,
            (rx + 0.72, yo - 0.20, z_hang - 1.32),
            (1.68, 1.22, 0.20), hull_mat, bevel=0.032, segments=segs)
    kit.box(parts, 'frigate.hangar.wall.aft', H,
            (rx + 0.72, yo - 0.20, z_hang + 1.32),
            (1.68, 1.22, 0.20), hull_mat, bevel=0.032, segments=segs)

    # Floor pad runs cleanly through inboard wall into the drum
    pad_x = rx + 0.56
    pad_y = yo - 0.84
    kit.box(parts, 'frigate.hangar.pad', H,
            (pad_x, pad_y, z_hang),
            (2.55, 0.20, 2.90), hull_mat, bevel=0.032, segments=segs)
    kit.box(parts, 'frigate.hangar.keel-strut', kit.ROLE_ARMOUR,
            (rx - 0.08, yo - 0.50, z_hang),
            (0.82, 0.30, 0.65), hull_mat, bevel=0.025, segments=segs)

    if detail >= 2:
        # Silver gantry framing ribs along fwd/aft hangar lips + deck guide light
        for tag, dz in (('fwd', -1.32), ('aft', 1.32)):
            kit.box(parts, 'frigate.hangar.rib.' + tag, kit.ROLE_ARMOUR,
                    (rx + 1.48, yo - 0.20, z_hang + dz),
                    (0.18, 1.30, 0.24), hull_mat, bevel=0.024, segments=segs)
        guide = kit.box(glow, 'frigate.hangar.guide', kit.ROLE_RECESS,
                        (rx + 1.52, pad_y + 0.11, z_hang),
                        (0.08, 0.05, 1.50), glow_mat)
        if guide:
            guide['skin_role'] = 'glow'

    # Sculpted pilgrim rescue shuttle seated cleanly on beveled deck cradle
    craft_x = rx + 0.94
    craft_y = pad_y + 0.28
    kit.box(parts, 'frigate.hangar.cradle', kit.ROLE_ARMOUR,
            (craft_x, pad_y + 0.13, z_hang),
            (0.62, 0.18, 0.92), hull_mat, bevel=0.022, segments=segs)
    kit.taper_block(parts, 'frigate.hangar.craft.hull', H,
                    (craft_x, craft_y + 0.04, z_hang),
                    (0.56, 0.34, 1.38), hull_mat,
                    front=(0.42, 0.52), back=(0.86, 0.86), bevel=0.04)
    if detail >= 2:
        kit.taper_block(parts, 'frigate.hangar.craft.cabin', kit.ROLE_ARMOUR,
                        (craft_x, craft_y + 0.18, z_hang - 0.16),
                        (0.36, 0.20, 0.62), hull_mat,
                        front=(0.50, 0.55), back=(0.85, 0.85), bevel=0.025)
        kit.box(parts, 'frigate.hangar.craft.wing', kit.ROLE_TRIM,
                (craft_x, craft_y + 0.06, z_hang + 0.08),
                (1.18, 0.09, 0.42), hull_mat, bevel=0.016, segments=1)
