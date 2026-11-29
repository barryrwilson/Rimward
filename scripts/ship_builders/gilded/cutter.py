"""Gilded Chain Cutter — CUSTOMS ACQUISITOR (Pass C overhaul).

Bible §4.5 cutter: "a poised vessel with a ventral capture collar, precision
tractor lenses, two sealed transfer chambers, and symmetrical inspection
sensor arrays".

Poised smooth curved carapace with sweeping split ivory bow hood and gleaming
old-gold trim, prominent ventral capture collar at fleet bore, precision
tractor lenses (flanks + forward ventral pod), two beveled sealed transfer
chambers, symmetrical ornate dorsal inspection spire clusters, deep recessed
gold-colonnaded turquoise galleries, swept ventral airfoil pylons, swept aft
stabilizer blades, and 4 hollow torus-bezeled turquoise stern drive nozzles.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import shell as sh
from . import hardware as hw


def _cutter_stations(l, b, h):
    """Smooth curved carapace stations for the customs acquisitor.

    l = 11.0; nose at l * -0.470 (-5.17), transom at l * +0.445 (+4.90),
    drive housing + hollow nozzle mouths reach l * +0.490 (+5.39), enclosing
    RIMWARD_ENGINE_GLOW (l * 0.47) cleanly with total span ~10.6 u.
    """
    return [
        sf.edge_section(l * -0.470, b * 0.009, h * 0.016, h *  0.012),  # nose tip
        sf.fair(        l * -0.430, b * 0.042, h * 0.045, h *  0.010),
        sf.fair(        l * -0.385, b * 0.095, h * 0.082, h *  0.006),
        sf.fair(        l * -0.330, b * 0.162, h * 0.118, h *  0.002),
        sf.fair(        l * -0.240, b * 0.238, h * 0.148, 0.0),         # bow/mid collar
        sf.fair(        l * -0.120, b * 0.270, h * 0.158, 0.0),         # max beam
        sf.fair(        l *  0.000, b * 0.266, h * 0.156, 0.0),
        sf.fair(        l *  0.105, b * 0.252, h * 0.148, 0.0),
        sf.fair(        l *  0.205, b * 0.230, h * 0.138, 0.0),         # mid/stern collar
        sf.fair(        l *  0.305, b * 0.198, h * 0.122, 0.0),
        sf.fair(        l *  0.385, b * 0.160, h * 0.105, 0.0),
        sf.fair(        l *  0.445, b * 0.125, h * 0.088, 0.0),         # transom
    ]


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Gilded Chain customs acquisitor (cutter class)."""
    H = kit.ROLE_HULL
    stations = _cutter_stations(l, b, h)

    z_bow_s = l * -0.240
    z_mid_s = l *  0.205
    z_stern = l *  0.445

    # ── 1. Primary smooth curved carapace loft (always, detail 0+) ───────
    sh.carapace_loft(parts, 'cutter.hull', H, stations, hull_mat, detail=detail)

    # ── 2. Hollow torus-bezeled stern drive (4 nozzles, always) ──────────
    sec_t = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'cutter.drive', hull_mat, glow_mat,
                  (0.0, sec_t[2], z_stern),
                  sec_t[0] * 0.90, sec_t[1] * 0.88,
                  nozzles=4, depth=0.52, detail=detail)

    if detail < 1:
        return

    # ── 3. Sweeping split ivory bow hood + gold piping (detail 1+) ───────
    sh.ivory_hood(parts, 'cutter.ivory', hull_mat, stations,
                  l * -0.460, l * -0.025, detail=detail,
                  style='split_hood', proud=0.048, bury=0.14,
                  gold_trim=True, gold_thick=0.024,
                  aft_split=0.45, edge_lo=-0.16)

    # ── 4. Sculpted curved gold zone collars (detail 1+) ─────────────────
    sh.carapace_collar(parts, 'cutter.collar.bow', hull_mat, stations,
                       z_bow_s, width=0.18, proud=0.058, ribs=10, detail=detail)
    sh.carapace_collar(parts, 'cutter.collar.mid', hull_mat, stations,
                       z_mid_s, width=0.18, proud=0.058, ribs=10, detail=detail)

    # ── 5. Ventral capture collar at fleet COLLAR_BORE (class hero!) ─────
    z_cc = l * -0.020
    cc_by = sf.carapace_bottom_y(stations, z_cc, 0.0)
    hw.capture_collar(parts, glow, 'cutter.collar', hull_mat, glow_mat,
                      (0.0, cc_by, z_cc), bore=None, ribs=8, detail=detail)

    # ── 6. Swept ventral airfoil pylons (outline-breaker, detail 1+) ─────
    py_rz = l * 0.095
    py_ry = sf.carapace_bottom_y(stations, py_rz, 0.54) + 0.18
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.ventral_pylon(parts, glow, 'cutter.pylon.' + tag,
                         hull_mat, glow_mat,
                         (side * 0.54, py_ry, py_rz),
                         (side * 0.62, -0.88, py_rz + l * 0.165 * 0.42),
                         l * 0.165, 0.11, detail=detail)

    # ── 7. Slept aft stabilizer fins & subtle dorsal spine crest ─────────
    z_stab = l * 0.310
    x_stab = sf.carapace_flank_x(stations, z_stab, 0.02)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_vane(parts, 'cutter.stab.' + tag, hull_mat,
                         (side * x_stab, 0.02, z_stab),
                         0.55, 1.95, thick=0.08, sweep=0.38,
                         detail=detail, side=side)

    # ── 8. Deep recessed gold-colonnaded turquoise galleries (detail 1+) ─
    gz0 = l * -0.145
    gz1 = l *  0.070
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_gallery(parts, glow, 'cutter.gallery.' + tag,
                            hull_mat, glow_mat, stations,
                            gz0, gz1, -0.16, 0.16,
                            side=side, depth=0.24, detail=detail,
                            gold_ribs=True)

    # ── 9. Continuous sculpted ivory ventral keel (fore of collar) ───────
    sh.carapace_keel(parts, 'cutter.keel.fwd', hull_mat, stations,
                     l * -0.425, l * -0.115, detail=detail,
                     half_w=0.065, proud=0.060, bury=0.14,
                     role=kit.ROLE_ARMOUR)
    sh.carapace_keel(parts, 'cutter.keel.aft', hull_mat, stations,
                     l * 0.110, l * 0.415, detail=detail,
                     half_w=0.060, proud=0.050, bury=0.14,
                     role=kit.ROLE_ARMOUR)

    if detail < 2:
        return

    # ── 10. Overlapping curved black-ceramic dorsal carapace scales ──────
    sh.carapace_scales(parts, 'cutter.scales.mid', hull_mat, stations,
                       z_bow_s + 0.14, z_mid_s - 0.14, detail=detail,
                       courses=9, count=10, proud=0.036, bury=0.14,
                       ang_lo=0.24, stagger=True, shingle_step=0.008)
    sh.carapace_scales(parts, 'cutter.scales.stern', hull_mat, stations,
                       z_mid_s + 0.14, z_stern - 0.18, detail=detail,
                       courses=7, count=6, proud=0.034, bury=0.14,
                       ang_lo=0.22, stagger=True, shingle_step=0.008)

    # ── 11. Precision tractor lenses (flanks + forward ventral pod) ──────
    z_tr = l * -0.160
    x_tr = sf.carapace_flank_x(stations, z_tr, 0.02)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.tractor_lens(parts, glow, 'cutter.tractor.' + tag,
                        hull_mat, glow_mat,
                        (side * x_tr, 0.02, z_tr),
                        0.19, detail=detail, face='x')
    z_vtr = l * -0.155
    hw.tractor_lens(parts, glow, 'cutter.tractor.ventral',
                    hull_mat, glow_mat,
                    (0.0, sf.carapace_bottom_y(stations, z_vtr, 0.0), z_vtr),
                    0.22, detail=detail, face='y')

    # ── 12. Two sealed beveled transfer chambers (flanks) ────────────────
    z_tc = l * 0.135
    x_tc = sf.carapace_flank_x(stations, z_tc, 0.0) - 0.10
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.transfer_chamber(parts, glow, 'cutter.chamber.' + tag,
                            hull_mat, glow_mat,
                            (side * x_tc, 0.0, z_tc),
                            (0.38, 0.78, 1.18), detail=detail, face='x')

    # ── 13. Symmetrical dorsal inspection spire clusters ─────────────────
    z_ms = l * -0.100
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        ms_x = side * 0.48
        hw.mast_cluster(parts, glow, 'cutter.mast.' + tag,
                        hull_mat, glow_mat,
                        (ms_x, sf.carapace_top_y(stations, z_ms, abs(ms_x)), z_ms),
                        0.42, count=3, detail=detail)

    # ── 14. Full-length sculpted old-gold chine hairlines ────────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_chine_line(parts, 'cutter.chine.' + tag, hull_mat, stations,
                               l * -0.38, l * 0.41, side=side,
                               ang=0.16 * math.pi, proud=0.022, thick=0.022,
                               detail=detail, n_pts=16)

    # ── 15. Hidden weapon seams + 1 open port inspection seam (asymmetry) ─
    z_ws = l * 0.285
    x_ws = sf.carapace_flank_x(stations, z_ws, 0.04)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.aperture_seam(parts, glow, 'cutter.aperture.weapon.' + tag,
                         hull_mat, glow_mat,
                         (side * x_ws, 0.04, z_ws), 0.85, axis='z',
                         open=0.0, detail=detail)

    z_os = l * -0.200
    x_os = sf.carapace_flank_x(stations, z_os, 0.14)
    sh.aperture_seam(parts, glow, 'cutter.aperture.inspect.port',
                     hull_mat, glow_mat,
                     (-x_os, 0.14, z_os), 0.72, axis='z',
                     open=0.6, detail=detail)

    # ── 16. Navigation marker runs at absolute LAMP_SPACING ──────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.marker_run(parts, glow, 'cutter.markers.' + tag,
                      hull_mat, glow_mat, z_bow_s + 0.30, l * 0.38, 0.18,
                      sf.surf_carapace_flank(stations, 0.18),
                      side=side, detail=detail)
