"""Congregation Ace — VISIONARY PATHFINDER (Pass C).

Bible §4.9 ace: "A narrow, fast craft with an enlarged Wakeglass sight,
long forward keel, and sails folded so tightly they form a sharp dorsal
silhouette."

Pass C craft: smooth slim revolved drum spine, enlarged armored violet
Wakeglass sight hood crowning a sleek geodesic bow nave, sculpted long
swept ventral prow keel with silver leading-edge spine, razor-sharp tightly
folded dorsal sail crest (+ one asymmetric starboard canted vane), paired
reliquary shrine cans, recessed observation slits, and two hollow glowing
stern thruster bells.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import ritual as rt
from . import hardware as hw


# Absolute module sizes. Never multiply by l, b or h.
_NAVE_R = 0.34
_NAVE_LEN = 0.86
_NAVE_OVER = 0.30
_BAY_R = 0.34
_BAY_LEN = 1.00
_HUB_R = 0.28
_DRIVE_HW = 0.30
_DRIVE_HH = 0.25
_DRIVE_DEP = 0.46


def _ace_stations(l, b, h):
    """Slim fast pathfinder drum loft (narrower than the light courier)."""
    _ = (b, h)
    return [
        sf.fair(l * -0.520, 0.25, 0.25, 0.0),  # loft nose
        sf.fair(l * -0.455, 0.29, 0.28, 0.0),
        sf.fair(l * -0.385, 0.32, 0.30, 0.0),
        sf.fair(l * -0.300, 0.34, 0.32, 0.0),  # bow/mid seam
        sf.fair(l * -0.150, 0.36, 0.33, 0.0),
        sf.fair(l *  0.000, 0.36, 0.33, 0.0),
        sf.fair(l *  0.115, 0.34, 0.31, 0.0),
        sf.fair(l *  0.220, 0.32, 0.29, 0.0),  # mid/stern seam
        sf.fair(l *  0.340, 0.29, 0.26, 0.0),
        sf.fair(l *  0.415, 0.27, 0.24, 0.0),
        sf.fair(l *  0.465, 0.25, 0.23, 0.0),  # transom
    ]


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Congregation visionary pathfinder (ace class, Pass C)."""
    _ = b
    H = kit.ROLE_HULL
    segs = 2 if detail >= 3 else 1
    stations = _ace_stations(l, b, h)

    z_nose = l * -0.520
    z_bow_s = l * -0.300
    z_mid_s = l * 0.220
    z_trans = l * 0.465
    z_nave = z_nose - (_NAVE_LEN * 0.5 - _NAVE_OVER)
    z_keel = l * -0.380
    z_sail = l * -0.190

    # ── Slim smooth drum loft (always, detail 0+) ────────────────────────
    rt.drum_loft(parts, 'ace.drum', H, stations, hull_mat, detail=detail)

    # ── Sculpted long forward ventral keel blade (always) ────────────────
    by_k = sf.bottom_y(stations, z_keel, 0.0)
    hw.prow_keel(parts, 'ace.keel', hull_mat,
                 (0.0, by_k, z_keel), length=2.05, height=0.46, thick=0.16,
                 detail=detail)

    # ── Hollow glowing stern drive face (always; 2 bells) ────────────────
    yo_stern = sf.section(stations, z_trans)[2]
    hw.drive_face(parts, glow, 'ace.drive', hull_mat, glow_mat,
                  (0.0, yo_stern, z_trans), _DRIVE_HW, _DRIVE_HH,
                  nozzles=2, depth=_DRIVE_DEP, detail=detail)

    if detail < 1:
        return

    # ── Sleek forward observation nave (detail 1+) ───────────────────────
    hw.observation_nave(parts, glow, 'ace.nave', hull_mat, glow_mat,
                        (0.0, 0.0, z_nave),
                        radius=_NAVE_R, length=_NAVE_LEN, detail=detail)

    # ── ENLARGED WAKEGLASS SIGHT (detail 1+): aerodynamic dorsal-bow cowl ─
    # Sits prominently atop the forward bow brow so the polished violet
    # Wakeglass lens & sculpted silver sight hood define the Pathfinder!
    z_sight = z_nose + 0.36
    y_sight = sf.top_y(stations, z_sight, 0.0) + 0.04
    kit.taper_block(parts, 'ace.sight.hood', kit.ROLE_ARMOUR,
                    (0.0, y_sight - 0.02, z_sight + 0.24),
                    (0.42, 0.34, 0.78), hull_mat,
                    front=(0.82, 0.88), back=(0.55, 0.38), bevel=0.04)
    hw.wakeglass_optic(parts, glow, 'ace.sight.optic', hull_mat, glow_mat,
                       (0.0, y_sight + 0.01, z_sight - 0.14),
                       facing='nose', detail=detail, radius=0.22)
    if detail >= 2:
        # Twin secondary tracking Wakeglass optics on bow flanks
        for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
            fx_s = sf.flank_x(stations, z_sight + 0.18, 0.06)
            hw.wakeglass_optic(parts, glow, 'ace.sight.side.' + tag,
                               hull_mat, glow_mat,
                               (side * (fx_s - 0.01), 0.06, z_sight + 0.18),
                               facing=tag, detail=detail, radius=0.11)

    # ── SHARP DORSAL FOLDED SAIL CREST (detail 1+) ───────────────────────
    # Tightly folded vertical + acutely angled dorsal vanes forming a sharp
    # swept dorsal ridge (Bible §4.9), plus one deliberate starboard canted vane.
    y_sail = sf.top_y(stations, z_sail, 0.0) - 0.06
    kit.box(parts, 'ace.sail.spine', H,
            (0.0, y_sail + 0.06, z_sail + 0.28), (0.28, 0.24, 1.35),
            hull_mat, bevel=0.032, segments=segs)
    sail_loc = (0.0, y_sail + 0.10, z_sail)
    cluster_detail = 0 if detail < 2 else detail
    # Tight acute dorsal fan (centered straight up, ±24 deg) + subtle stbd vane
    dorsal_angles = (
        math.pi * 0.5,
        math.pi * 0.5 - 0.42,
        math.pi * 0.5 + 0.42,
    )
    rt.sail_cluster(parts, 'ace.sail', hull_mat, sail_loc,
                    hub_radius=_HUB_R, detail=cluster_detail,
                    angles=dorsal_angles, span=1.92, chord=0.82, sweep=0.38)
    if detail >= 2:
        # Deliberate functional asymmetry: one swept starboard-dorsal vane aft
        z_as = l * 0.080
        y_as = sf.top_y(stations, z_as, 0.0) - 0.06
        rt.folded_sail(parts, 'ace.sail.asym', hull_mat,
                       (0.14, y_as, z_as),
                       facing=(0.74, 0.67, 0.0), detail=detail,
                       span=1.55, chord=0.72, sweep=0.36)

    if detail < 2:
        return

    # ── Smooth mid drum bays ─────────────────────────────────────────────
    bay_locs = (
        ('fwd', l * -0.140, _BAY_R),
        ('aft', l *  0.105, _BAY_R + 0.01),
    )
    if detail < 3:
        bay_locs = bay_locs[:1]
    for tag, z_bay, r_bay in bay_locs:
        rx, ry, yo = sf.drum_rx_ry(stations, z_bay)
        rt.drum_bay(parts, 'ace.bay.' + tag, hull_mat,
                    (0.0, yo, z_bay), radius=max(r_bay, rx),
                    length=_BAY_LEN, detail=detail, ry=max(r_bay * 0.92, ry))

    # ── Continuous elliptical silver rib rings ───────────────────────────
    rib_z = (z_bow_s, l * -0.195, l * 0.000, l * 0.160, z_mid_s)
    if detail < 3:
        rib_z = (z_bow_s, l * 0.000, z_mid_s)
    for i, z_rib in enumerate(rib_z):
        rx, ry, yo = sf.drum_rx_ry(stations, z_rib)
        rt.rib_ring(parts, 'ace.rib.%d' % i, hull_mat,
                    (0.0, yo, z_rib), rx, detail=detail, ry=ry)

    # ── Candle guidance lamps on forward mid deck ────────────────────────
    for i, z_lp in enumerate((l * -0.120, l * 0.015)):
        y_lp = sf.top_y(stations, z_lp, 0.0) - 0.02
        hw.candle_lamp(parts, glow, 'ace.lamp.%d' % i, hull_mat, glow_mat,
                       (0.0, y_lp, z_lp), facing='up', detail=detail)

    # ── Recessed candle-amber flank slits ────────────────────────────────
    z_win = l * -0.055
    rx_w, _ry_w, yo_w = sf.drum_rx_ry(stations, z_win)
    for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
        rt.amber_bay_window(parts, glow, 'ace.win.' + tag,
                            hull_mat, glow_mat,
                            (side * (rx_w - 0.02), yo_w + 0.02, z_win),
                            (0.12, 0.16, 0.48), facing=tag,
                            mullions=2, detail=detail)

    if detail < 3:
        return

    # ── Paired reliquary shrine cans on mid flanks ───────────────────────
    z_can = l * 0.045
    rx_c, _ry_c, yo_c = sf.drum_rx_ry(stations, z_can)
    can_x = rx_c + sf.SHRINE_CAN_R - 0.17
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        rt.shrine_can(parts, 'ace.shrine.' + tag, hull_mat,
                      (side * can_x, yo_c, z_can), detail=detail)
