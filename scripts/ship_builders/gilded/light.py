"""Gilded Chain Light — CATALOG COURIER (Pass C overhaul).

Bible §4.5 light: "a small polished seed/scale shape with one turquoise
sensory slit, hidden landing geometry, and a perfectly flush sealed payload
chamber". The smallest, sleekest lacquered ceramic seed in the fleet:
continuous smooth curved carapace, sweeping ivory ceramic bow cowl edged in
old gold, overlapping arched black-ceramic scales, one deep recessed
cold-turquoise sensory slit per flank, flush sealed payload chamber, subtle
swept ventral landing pylons, and 2 hollow torus-bezeled turquoise stern
drive nozzles.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import shell as sh
from . import hardware as hw


def _light_stations(l, b, h):
    """Smooth seed/leaf carapace stations for the catalog courier.

    Nose at l * -0.455 (-3.55), transom at l * +0.440 (+3.43).
    Drive housing & hollow torus nozzle mouths extend to l * +0.482 (+3.76),
    enclosing RIMWARD_ENGINE_GLOW (l * 0.47) cleanly with zero detached glow.
    """
    return [
        sf.fair(l * -0.455, b * 0.010, h * 0.018, h *  0.015),  # needle tip
        sf.fair(l * -0.420, b * 0.045, h * 0.068, h *  0.014),
        sf.fair(l * -0.375, b * 0.100, h * 0.125, h *  0.010),
        sf.fair(l * -0.320, b * 0.165, h * 0.175, h *  0.005),
        sf.fair(l * -0.245, b * 0.225, h * 0.212, 0.0),         # bow/mid collar
        sf.fair(l * -0.130, b * 0.255, h * 0.228, 0.0),
        sf.fair(l *  0.000, b * 0.262, h * 0.222, 0.0),         # max beam
        sf.fair(l *  0.100, b * 0.248, h * 0.205, 0.0),
        sf.fair(l *  0.190, b * 0.220, h * 0.185, 0.0),         # mid/stern collar
        sf.fair(l *  0.295, b * 0.178, h * 0.155, 0.0),
        sf.fair(l *  0.380, b * 0.132, h * 0.125, 0.0),
        sf.fair(l *  0.440, b * 0.095, h * 0.100, 0.0),         # transom
    ]


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Gilded Chain catalog courier (light class)."""
    H = kit.ROLE_HULL
    stations = _light_stations(l, b, h)

    z_bow   = l * -0.245
    z_mid   = l *  0.190
    z_trans = l *  0.440

    # ── 1. Primary smooth curved lacquered carapace (always, detail 0+) ──
    sh.carapace_loft(parts, 'light.hull', H, stations, hull_mat, detail=detail)

    # ── 2. Hollow torus-bezeled stern drive (2 countable nozzles, always) ─
    d_hw, d_hh, d_yo, _ = sf.section(stations, z_trans)
    hw.drive_face(parts, glow, 'light.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_trans), d_hw * 0.94, d_hh * 0.92,
                  nozzles=2, depth=0.40, detail=detail)

    if detail < 1:
        return

    # ── 3. Sweeping ivory ceramic bow cowl + gold piping (detail 1+) ─────
    sh.ivory_hood(parts, 'light.ivory', hull_mat, stations,
                  l * -0.445, l * -0.020, detail=detail,
                  style='split_hood', proud=0.044, bury=0.12,
                  gold_trim=True, gold_thick=0.022,
                  aft_split=0.46, edge_lo=-0.16)

    # ── 4. Sculpted curved old-gold zone collars (detail 1+) ─────────────
    sh.carapace_collar(parts, 'light.collar.bow', hull_mat, stations,
                       z_bow, width=0.14, proud=0.048, ribs=8, detail=detail)
    sh.carapace_collar(parts, 'light.collar.mid', hull_mat, stations,
                       z_mid, width=0.14, proud=0.048, ribs=8, detail=detail)

    # ── 5. One recessed turquoise sensory slit per flank (detail 1+) ─────
    y_gal = -0.14
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_gallery(parts, glow, 'light.gallery.' + tag,
                            hull_mat, glow_mat, stations,
                            l * -0.195, l * 0.145, y_gal, 0.14,
                            side=side, depth=0.18, detail=detail,
                            gold_ribs=True)

    # ── 6. Swept ventral landing pylons (outline-breaker, detail 1+) ─────
    z_py = l * 0.04
    py_ry = sf.carapace_bottom_y(stations, z_py, 0.28) + 0.16
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.ventral_pylon(parts, glow, 'light.pylon.' + tag, hull_mat, glow_mat,
                         (side * 0.28, py_ry, z_py),
                         (side * 0.36, -0.58, l * 0.18),
                         1.32, 0.10, detail=detail)

    # ── 7. Continuous sculpted ivory ventral keel (detail 1+) ────────────
    sh.carapace_keel(parts, 'light.keel', hull_mat, stations,
                     l * -0.410, l * 0.410, detail=detail,
                     half_w=0.055, proud=0.048, bury=0.12,
                     role=kit.ROLE_ARMOUR)

    if detail < 2:
        return

    # ── 8. Overlapping arched black-ceramic dorsal scales (detail 2+) ────
    sh.carapace_scales(parts, 'light.scales.mid', hull_mat, stations,
                       z_bow + 0.10, z_mid - 0.10, detail=detail,
                       courses=7, count=7, proud=0.032, bury=0.12,
                       ang_lo=0.24, stagger=True, shingle_step=0.006)
    sh.carapace_scales(parts, 'light.scales.stern', hull_mat, stations,
                       z_mid + 0.10, z_trans - 0.12, detail=detail,
                       courses=5, count=5, proud=0.032, bury=0.12,
                       ang_lo=0.22, stagger=True, shingle_step=0.006)

    # ── 9. Sculpted old-gold chine hairlines (detail 2+) ─────────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_chine_line(parts, 'light.chine.' + tag, hull_mat, stations,
                               l * -0.34, l * 0.39, side=side,
                               ang=0.18 * math.pi, proud=0.020, thick=0.020,
                               detail=detail, n_pts=12)

    # ── 10. Flush sealed ventral payload chamber (closed, open=0.0) ──────
    z_sm = l * -0.10
    sh.aperture_seam(parts, glow, 'light.payload.seam', hull_mat, glow_mat,
                     (0.0, sf.carapace_bottom_y(stations, z_sm, 0.0), z_sm),
                     l * 0.14, axis='x', open=0.0, detail=detail)

    # ── 11. Starboard-only stern marker run (deliberate asymmetry) ───────
    y_mk = -0.14
    hw.marker_run(parts, glow, 'light.markers', hull_mat, glow_mat,
                  l * 0.21, l * 0.40, y_mk,
                  sf.surf_carapace_flank(stations, y_mk),
                  side=1.0, detail=detail)
