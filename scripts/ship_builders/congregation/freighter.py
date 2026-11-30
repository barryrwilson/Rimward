"""Congregation Freighter — WANDERING BASILICA (Pass C).

Bible §4.9 Freighter: "A huge pilgrimage and refuge vessel with habitation
districts, archive vaults, supply holds, and an immense forward-facing
nave/observatory. Repeated amber-lit rib bays create scale. It remains
outside stations and receives pilgrims by shuttle and bridge."

Pass C craft (directly honoring 09-congregation-further-shore-ship.png):
- Smooth 20-sided monumental cylindrical drum hull (trimming boxy micro-noise)
- Immense forward-facing ogive geodesic observation nave with warm amber
  multi-stepped interior glow, astrolabe prow spire, and bold ventral prow keel
- Continuous architectural silver structural rib rings wrapping the full
  elliptical hull cross-section from bow nave to stern drive cowling
- Repeated recessed candle-amber rib-bay observation galleries along the
  habitation districts creating monumental scale
- Swept radial framed dorsal & ventral solar pilgrimage sail vanes mounted
  on armored braced mast pylons (replacing the thin solo flagpole!)
- Sculpted monumental pleated ventral shelter canvas drapes
- Beveled open starboard shuttle bay + sculpted shuttle + boarding bridge
- Twin beveled stern radiator vane arrays, restrained violet Wakeglass
  command optics, and 8 hollow glowing stern thruster bells
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import ritual as rt
from . import hardware as hw


# Absolute modules. Never multiply by l, b or h.
_BAY_R = sf.DRUM_BAY_R
_BAY_LEN = sf.DRUM_BAY_LEN
_NAVE_R = 2.65
_NAVE_RY = 2.08
_NAVE_LEN = 7.90
_PAD_H = 0.24
_CRATE = sf.CARGO_CRATE


def _freighter_stations(l, _b, _h):
    """Monumental smooth wandering-basilica cylindrical drum spine."""
    return [
        sf.fair(l * -0.426, 2.55, 1.98, 0.0),  # bow collar meeting grand nave
        sf.fair(l * -0.365, 3.35, 2.54, 0.0),
        sf.fair(l * -0.270, 3.92, 2.98, 0.0),  # bow / mid seam
        sf.fair(l * -0.120, 4.18, 3.16, 0.0),
        sf.fair(l *  0.000, 4.24, 3.22, 0.0),  # fullest mid basilica drum
        sf.fair(l *  0.120, 4.16, 3.14, 0.0),
        sf.fair(l *  0.215, 3.95, 2.98, 0.0),  # mid / stern seam
        sf.fair(l *  0.340, 3.60, 2.68, 0.0),
        sf.fair(l *  0.420, 3.25, 2.40, 0.0),
        sf.fair(l *  0.468, 2.95, 2.15, 0.0),  # transom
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


def _centers(z0, z1, n):
    if n <= 1:
        return ((z0 + z1) * 0.5,)
    step = (z1 - z0) / float(n - 1)
    return tuple(z0 + step * i for i in range(n))


def _keepout(z, centre, radius):
    return abs(z - centre) < radius


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Congregation wandering basilica (freighter class, Pass C)."""
    H = kit.ROLE_HULL
    _ = (b, h)
    segs = 2 if detail >= 3 else 1
    stations = _freighter_stations(l, b, h)

    z_loft0 = l * -0.426
    z_bow_s = l * -0.270
    z_mid_s = l * 0.215
    z_trans = l * 0.468
    z_nave = z_loft0 - (_NAVE_LEN * 0.5 - 1.25)

    z_hub = l * -0.025
    z_sail_fwd = l * -0.175
    z_sail_aft = l * 0.145
    z_bay_open = l * 0.055
    z_dock = l * 0.000
    z_bridge = l * -0.095

    # ── Smooth monumental cylindrical drum loft (always) ─────────────────
    rt.drum_loft(parts, 'freighter.coreloft', H, stations, hull_mat,
                 detail=detail)

    # ── Immense forward-facing geodesic observation nave (always) ────────
    hw.observation_nave(parts, glow, 'freighter.nave', hull_mat, glow_mat,
                        (0.0, 0.0, z_nave),
                        radius=_NAVE_R, length=_NAVE_LEN, detail=detail,
                        ry=_NAVE_RY)

    # ── Hollow glowing stern drive face — 8 bells (always) ───────────────
    d_rx, d_ry, d_yo = sf.drum_rx_ry(stations, z_trans)
    hw.drive_face(parts, glow, 'freighter.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_trans), d_rx * 0.94, d_ry * 0.90,
                  nozzles=8, depth=0.90, detail=detail)

    # ── Architectural silver rib-ring rhythm along full 83u spine ────────
    n_ribs = _n(detail, 19, 10, 5, 3)
    for i, rz in enumerate(_centers(z_loft0 + 1.40, z_trans - 1.60, n_ribs)):
        rx, ry, yo = sf.drum_rx_ry(stations, rz)
        # Keep freighter rib rings crisp and well within triangle budget
        rib_det = min(detail, 2) if (i % 2 == 1 and detail >= 3) else detail
        rt.rib_ring(parts, 'freighter.rib.%02d' % i, hull_mat,
                    (0.0, yo, rz), rx, detail=rib_det, ry=ry,
                    depth=0.46, proud=0.18)

    if detail < 1:
        return

    # ── Monumental ventral prow keel strut beneath bow observatory ───────
    z_keel = l * -0.355
    by_k = sf.bottom_y(stations, z_keel, 0.0)
    hw.prow_keel(parts, 'freighter.prow-keel', hull_mat,
                 (0.0, by_k, z_keel), length=7.20, height=3.80, thick=0.58,
                 detail=detail)

    # ── Clean dorsal spine drum-bay procession (trimmed micro-noise) ─────
    n_bay = _n(detail, 12, 6, 4, 0)
    bay_zs = _centers(z_bow_s + 1.20, z_mid_s - 1.20, n_bay)
    for i, cz in enumerate(bay_zs):
        if _keepout(cz, z_hub, 2.60) or _keepout(cz, z_sail_fwd, 1.80) or _keepout(cz, z_sail_aft, 1.80):
            continue
        ty = sf.top_y(stations, cz, 0.0)
        rt.drum_bay(parts, 'freighter.bay.%02d' % i, hull_mat,
                    (0.0, ty - 0.30, cz),
                    radius=_BAY_R * 1.35, length=_BAY_LEN * 1.45,
                    detail=min(detail, 2))

    # ── Dramatic swept dorsal & ventral radial pilgrimage sail array ─────
    _place_sails(parts, stations, hull_mat, z_hub, z_sail_fwd, z_sail_aft,
                 detail, segs)

    # ── Twin pairs of sleek beveled stern thermal radiator slabs ─────────
    _place_radiators(parts, stations, hull_mat, l, detail)

    # ── Open starboard shuttle bay + sculpted pilgrim shuttle ────────────
    _open_bay(parts, glow, stations, hull_mat, glow_mat, z_bay_open, detail, segs)

    # ── Ventral fleet docking collar + lock-to-outboard pilgrim bridge ───
    keel_d = sf.bottom_y(stations, z_dock, 0.0)
    hw.docking_collar(parts, glow, 'freighter.dock', hull_mat, glow_mat,
                      (0.0, keel_d, z_dock), facing='down', detail=detail)
    _place_bridge(parts, glow, stations, hull_mat, glow_mat, z_bridge,
                  detail, segs)

    if detail < 2:
        return

    # ── Repeated recessed candle-amber rib-bay observation galleries ─────
    _place_amber_galleries(parts, glow, stations, hull_mat, glow_mat, detail,
                           z_bow_s, z_mid_s, z_bay_open, z_bridge)

    # ── Clean beveled habitation district blisters & archive vaults ──────
    _place_habitation_and_vaults(parts, stations, hull_mat, detail, l,
                                 z_bow_s, z_mid_s, z_bay_open, z_bridge, segs)

    # ── Monumental sculpted pleated ventral stowed shelter canvas drapes ─
    _place_drapes(parts, stations, hull_mat, detail, z_bow_s, z_mid_s)

    # ── Supply hold crate stacks on beveled deck pads ────────────────────
    _place_holds(parts, stations, hull_mat, detail, z_bow_s, z_mid_s,
                 z_bay_open, segs)

    if detail < 3:
        return

    # ── Restrained violet Wakeglass command optics (bow brow & dorsal) ───
    z_op_bow = l * -0.345
    rx_ob, ry_ob, yo_ob = sf.drum_rx_ry(stations, z_op_bow)
    hw.wakeglass_optic(parts, glow, 'freighter.optic.dorsal',
                       hull_mat, glow_mat,
                       (0.0, yo_ob + ry_ob + 0.02, z_op_bow),
                       facing='up', detail=detail, radius=0.42)
    for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
        hw.wakeglass_optic(parts, glow, 'freighter.optic.' + tag,
                           hull_mat, glow_mat,
                           (side * (rx_ob * 0.88), yo_ob + ry_ob * 0.44, z_op_bow),
                           facing=tag, detail=detail, radius=0.38)

    # ── Lower starboard guidance lamp promenade (spaced at 1.20 pitch) ───
    _place_lamps(parts, glow, stations, hull_mat, glow_mat, detail,
                 z_bow_s, z_mid_s, z_bay_open, z_bridge)


# ===========================================================================
# Placement Helpers
# ===========================================================================

def _place_sails(parts, stations, hull_mat, z_hub, z_fwd, z_aft, detail, segs):
    """Armored braced sail crowns with tall swept dorsal + ventral solar vanes.

    Directly honors 09-congregation-further-shore-ship.png: 4 bold swept dorsal
    vanes rising from substantial armored dorsal rib-crowns plus 2 swept aft
    ventral vanes — eliminating the awkward skinny solo flagpole.
    """
    H = kit.ROLE_HULL
    # 1. Central dorsal cathedral-spine sail crown (tall braced pylon)
    deck_c = sf.top_y(stations, z_hub, 0.0)
    kit.box(parts, 'freighter.sail.main.base', H,
            (0.0, deck_c + 0.20, z_hub), (1.90, 1.35, 3.40),
            hull_mat, bevel=0.14, segments=segs)
    kit.taper_block(parts, 'freighter.sail.main.pylon', kit.ROLE_ARMOUR,
                    (0.0, deck_c + 2.40, z_hub + 0.35),
                    (1.10, 3.80, 2.00), hull_mat,
                    front=(0.65, 0.65), back=(0.95, 0.95), bevel=0.08)
    crown_c = (0.0, deck_c + 3.60, z_hub + 0.35)
    # Two dramatic swept upper-outward radial vanes on the central crown
    for side, tag, ang in ((1.0, 'stbd', 1.18), (-1.0, 'port', 1.96)):
        rt.folded_sail(parts, 'freighter.sail.main.' + tag, hull_mat,
                       (side * 0.25, crown_c[1], crown_c[2]),
                       facing=(math.cos(ang), math.sin(ang), 0.0),
                       detail=detail, span=8.60, chord=2.55, sweep=0.36)

    if detail < 2:
        return

    # 2. Forward & aft dorsal swept sail crowns (like the 4 dorsal sails in plate)
    for tag, zz, sp, ch, angs in (
        ('fwd', z_fwd, 7.60, 2.25, (1.02, 2.12)),
        ('aft', z_aft, 7.20, 2.15, (0.92, 2.22)),
    ):
        deck = sf.top_y(stations, zz, 0.0)
        kit.box(parts, 'freighter.sail.%s.base' % tag, H,
                (0.0, deck + 0.16, zz), (1.65, 1.10, 2.65),
                hull_mat, bevel=0.12, segments=segs)
        kit.cyl(parts, 'freighter.sail.%s.collar' % tag, kit.ROLE_ARMOUR,
                (0.0, deck + 0.95, zz), 0.72, 1.30, hull_mat,
                rotation=sf.CYL_ALONG_Y, vertices=12)
        for vi, ang in enumerate(angs):
            if detail == 2 and vi > 0:
                continue
            rt.folded_sail(parts, 'freighter.sail.%s.vane.%d' % (tag, vi),
                           hull_mat, (0.0, deck + 1.25, zz),
                           facing=(math.cos(ang), math.sin(ang), 0.0),
                           detail=detail, span=sp, chord=ch, sweep=0.38)

    # 3. Aft ventral swept solar vanes (directly echoing concept art stern keel)
    for vi, zz in enumerate((z_aft + 4.80, z_aft + 10.60)):
        if detail == 2 and vi > 0:
            continue
        keel = sf.bottom_y(stations, zz, 0.0)
        kit.box(parts, 'freighter.sail.vbase.%d' % vi, H,
                (0.0, keel - 0.10, zz), (1.15, 0.75, 1.85),
                hull_mat, bevel=0.08, segments=segs)
        for side, tag, ang in ((1.0, 'stbd', -0.95), (-1.0, 'port', -2.19)):
            rt.folded_sail(parts, 'freighter.sail.vent.%d.%s' % (vi, tag),
                           hull_mat, (side * 0.25, keel - 0.22, zz),
                           facing=(math.cos(ang), math.sin(ang), 0.0),
                           detail=detail, span=5.20, chord=1.75, sweep=0.38)


def _place_radiators(parts, stations, hull_mat, l, detail):
    """Two pairs of sleek beveled stern radiator thermal slabs."""
    rad_size = (0.28, 5.20, 11.40)
    inset = rad_size[0] * 0.5 - 0.18
    for i, zf in enumerate((0.280, 0.385)):
        z_rad = l * zf
        rx, _ry, yo = sf.drum_rx_ry(stations, z_rad)
        for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
            hw.radiator_panel(parts, 'freighter.rad.%d.%s' % (i, tag),
                              hull_mat,
                              (side * (rx - inset), yo, z_rad),
                              rad_size, detail=detail)


def _place_amber_galleries(parts, glow, stations, hull_mat, glow_mat, detail,
                           z_bow_s, z_mid_s, z_bay, z_bridge):
    """Repeated recessed candle-amber rib-bay observation galleries along midship."""
    n_win = 8 if detail >= 3 else 4
    wzs = _centers(z_bow_s + 2.60, z_mid_s - 2.60, n_win)
    for i, cz in enumerate(wzs):
        rx, ry, yo = sf.drum_rx_ry(stations, cz)
        for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
            if side > 0.0 and (_keepout(cz, z_bay, 3.80) or _keepout(cz, z_bridge, 2.40)):
                continue
            rt.amber_bay_window(parts, glow, 'freighter.gallery.%s.%02d' % (tag, i),
                                hull_mat, glow_mat,
                                (side * (rx - 0.04), yo + ry * 0.18, cz),
                                (0.30, 0.92, 2.35), facing=tag,
                                mullions=3, detail=detail)


def _place_habitation_and_vaults(parts, stations, hull_mat, detail, l,
                                 z_bow_s, z_mid_s, z_bay, z_bridge, segs):
    """Clean beveled habitation blisters & archive shrine vaults (low noise)."""
    H = kit.ROLE_HULL
    # Habitation district pods along lower flanks
    n_hab = 4 if detail >= 3 else 2
    hzs = _centers(z_bow_s + 4.00, z_mid_s - 4.00, n_hab)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        for i, cz in enumerate(hzs):
            if side > 0.0 and (_keepout(cz, z_bay, 4.20) or _keepout(cz, z_bridge, 2.80)):
                continue
            rx, ry, yo = sf.drum_rx_ry(stations, cz)
            y_row = yo - ry * 0.34
            loc_x = side * (rx * 0.88 + _BAY_R * 0.45)
            rt.drum_bay(parts, 'freighter.hab.%s.%02d' % (tag, i),
                        hull_mat, (loc_x, y_row, cz),
                        radius=_BAY_R * 1.15, length=_BAY_LEN * 1.65,
                        detail=min(detail, 2))

    # Archive shrine vault runs (4 disciplined midship runs instead of 8 noisy ones)
    runs = (
        ('stbd.a',  1.0, l * -0.195, 5),
        ('stbd.b',  1.0, l *  0.145, 5),
        ('port.a', -1.0, l * -0.165, 5),
        ('port.b', -1.0, l *  0.110, 5),
    )
    if detail < 3:
        runs = runs[:2]
    for tag, side, cz, count in runs:
        rx, _ry, yo = sf.drum_rx_ry(stations, cz)
        loc = (side * (rx + sf.SHRINE_CAN_R - 0.16), yo - 0.35, cz)
        kit.box(parts, 'freighter.vaultpad.%s' % tag, H,
                (side * (rx - 0.06), yo - 0.55, cz),
                (0.75, 0.24, count * sf.SHRINE_PITCH + 0.35), hull_mat,
                bevel=0.032, segments=segs)
        rt.shrine_procession(parts, 'freighter.vault.%s' % tag, hull_mat,
                             loc, count=count, axis='z', detail=min(detail, 2))
        hw.archive_box(parts, 'freighter.archive.%s' % tag, hull_mat,
                       (loc[0], loc[1] - 0.42, cz), detail=detail)


def _place_drapes(parts, stations, hull_mat, detail, z_bow_s, z_mid_s):
    """Monumental sculpted pleated ventral shelter canvas drapes."""
    n = 3 if detail >= 3 else 2
    zs = _centers(z_bow_s + 5.50, z_mid_s - 5.50, n)
    for i, cz in enumerate(zs):
        keel = sf.bottom_y(stations, cz, 0.0)
        rt.canvas_drape(parts, 'freighter.drape.%02d' % i, hull_mat,
                        (0.0, keel + 0.16, cz), detail=detail, scale=2.95)
    if detail >= 3:
        # One port-offset shelter canopy for authentic civic asymmetry
        cz = zs[len(zs) // 2] + 1.60
        keel_p = sf.bottom_y(stations, cz, -1.35)
        rt.canvas_drape(parts, 'freighter.drape.port', hull_mat,
                        (-1.35, keel_p + 0.18, cz), detail=detail, scale=2.55)


def _place_holds(parts, stations, hull_mat, detail, z_bow_s, z_mid_s,
                 z_bay, segs):
    """Beveled supply-hold cargo containers on beveled flank deck pads."""
    H = kit.ROLE_HULL
    cr = _CRATE[0]
    zs = _centers(z_bow_s + 6.00, z_mid_s - 6.00, 4 if detail >= 3 else 2)
    for i, cz in enumerate(zs):
        side = -1.0 if (i % 2) == 0 else 1.0
        if side > 0.0 and _keepout(cz, z_bay, 3.80):
            continue
        rx, ry, yo = sf.drum_rx_ry(stations, cz)
        pad_x = side * (rx * 0.82)
        pad_y = yo - ry * 0.56
        kit.box(parts, 'freighter.hold.pad.%02d' % i, H,
                (pad_x, pad_y, cz), (1.90, _PAD_H, 2.30), hull_mat,
                bevel=0.032, segments=segs)
        crate_y = pad_y + _PAD_H * 0.5 + cr * 0.5 - 0.12
        n_col = 2 if detail >= 3 else 1
        for col in range(n_col):
            kit.box(parts, 'freighter.hold.crate.%02d.%d' % (i, col),
                    kit.ROLE_ARMOUR if col == 1 else H,
                    (pad_x + side * (0.14 + col * 0.80), crate_y, cz),
                    _CRATE, hull_mat, bevel=0.032, segments=segs)


def _place_lamps(parts, glow, stations, hull_mat, glow_mat, detail,
                 z_bow_s, z_mid_s, z_bay, z_bridge):
    """Spaced lower starboard guidance lamps (clean pitch, low poly)."""
    zs = _centers(z_bow_s + 2.00, z_mid_s - 2.00, 10)
    for i, cz in enumerate(zs):
        if _keepout(cz, z_bay, 3.40) or _keepout(cz, z_bridge, 2.20):
            continue
        rx, ry, yo = sf.drum_rx_ry(stations, cz)
        y = yo - ry * 0.44
        x = rx * 0.89
        hw.candle_lamp(parts, glow, 'freighter.lamps.lamp.%d' % i,
                       hull_mat, glow_mat, (x, y, cz),
                       facing='starboard', detail=detail)


def _place_bridge(parts, glow, stations, hull_mat, glow_mat, z_bridge,
                  detail, segs):
    """Beveled starboard lock-to-outboard pilgrim boarding bridge."""
    H = kit.ROLE_HULL
    rx, _ry, yo = sf.drum_rx_ry(stations, z_bridge)
    hw.receiving_lock(parts, glow, 'freighter.lock', hull_mat, glow_mat,
                      (rx, yo, z_bridge), facing='starboard', detail=detail)
    kit.box(parts, 'freighter.bridge.deck', H,
            (rx + 2.15, yo + 0.06, z_bridge),
            (4.30, 0.22, 0.52), hull_mat, bevel=0.03, segments=segs)
    kit.strut(parts, 'freighter.bridge.strut', kit.ROLE_TRIM,
              (rx - 0.20, yo - 0.14, z_bridge),
              (rx + 4.15, yo + 0.04, z_bridge),
              hull_mat, 0.08, vertices=8 if detail >= 3 else 6)
    kit.box(parts, 'freighter.bridge.cheek', kit.ROLE_ARMOUR,
            (rx + 0.36, yo + 0.18, z_bridge),
            (0.62, 0.34, 0.58), hull_mat, bevel=0.03, segments=segs)


def _open_bay(parts, glow, stations, hull_mat, glow_mat, z_bay, detail, segs):
    """Beveled open starboard shuttle bay with sculpted pilgrim shuttle."""
    H = kit.ROLE_HULL
    rx, _ry, yo = sf.drum_rx_ry(stations, z_bay)

    kit.box(parts, 'freighter.bay.wall.in', H,
            (rx - 0.06, yo - 0.20, z_bay),
            (0.28, 2.25, 3.80), hull_mat, bevel=0.04, segments=segs)
    kit.box(parts, 'freighter.bay.wall.fwd', H,
            (rx + 0.96, yo - 0.22, z_bay - 1.84),
            (2.20, 2.15, 0.22), hull_mat, bevel=0.04, segments=segs)
    kit.box(parts, 'freighter.bay.wall.aft', H,
            (rx + 0.96, yo - 0.22, z_bay + 1.84),
            (2.20, 2.15, 0.22), hull_mat, bevel=0.04, segments=segs)

    pad_x = rx + 0.72
    pad_y = yo - 1.22
    kit.box(parts, 'freighter.bay.pad', H,
            (pad_x, pad_y, z_bay),
            (2.90, _PAD_H, 3.40), hull_mat, bevel=0.04, segments=segs)
    kit.box(parts, 'freighter.bay.keel-strut', kit.ROLE_ARMOUR,
            (rx - 0.16, yo - 0.72, z_bay),
            (0.86, 0.36, 0.78), hull_mat, bevel=0.03, segments=segs)

    if detail >= 2:
        for tag, dz in (('fwd', -1.84), ('aft', 1.84)):
            kit.box(parts, 'freighter.bay.rib.' + tag, kit.ROLE_ARMOUR,
                    (rx + 1.98, yo - 0.22, z_bay + dz),
                    (0.22, 2.25, 0.26), hull_mat, bevel=0.03, segments=segs)
        guide = kit.box(glow, 'freighter.bay.guide', kit.ROLE_RECESS,
                        (rx + 2.02, pad_y + _PAD_H * 0.5 + 0.03, z_bay),
                        (0.10, 0.06, 2.10), glow_mat)
        if guide:
            guide['skin_role'] = 'glow'

    # Sculpted pilgrim shuttle seated cleanly into the pad
    craft_x = rx + 1.18
    craft_y = pad_y + _PAD_H * 0.5 + 0.10
    kit.taper_block(parts, 'freighter.bay.shuttle.body', H,
                    (craft_x, craft_y, z_bay),
                    (0.54, 0.32, 1.48), hull_mat,
                    front=(0.40, 0.50), back=(0.88, 0.88), bevel=0.035)
    if detail >= 2:
        kit.taper_block(parts, 'freighter.bay.shuttle.cabin', kit.ROLE_ARMOUR,
                        (craft_x, craft_y + 0.14, z_bay - 0.18),
                        (0.34, 0.20, 0.58), hull_mat,
                        front=(0.50, 0.55), back=(0.86, 0.86), bevel=0.024)
        kit.box(parts, 'freighter.bay.shuttle.wing', kit.ROLE_TRIM,
                (craft_x, craft_y + 0.02, z_bay + 0.16),
                (1.12, 0.09, 0.38), hull_mat, bevel=0.014, segments=1)
        # Beveled cargo containers seated cleanly against the inboard wall
        cr = _CRATE[0]
        crate_y = pad_y + _PAD_H * 0.5 + cr * 0.5 - 0.12
        cx0 = rx + 0.36
        for i, cz in enumerate((z_bay - 1.00, z_bay + 0.95)):
            kit.box(parts, 'freighter.bay.crate.%d' % i, H,
                    (cx0, crate_y, cz), _CRATE, hull_mat,
                    bevel=0.03, segments=segs)
