"""Gilded Chain Ace — ACQUISITION DUELIST (Pass C overhaul).

Bible §4.5 ace: "a thin crescent or predatory leaf with tightly overlapped
ceramic scales, swept gold control spines, and weapon apertures visible
only as hairline seams".

The sleekest predatory blade in the fleet: arched crescent sheer lifting
toward a razor needle prow, sweeping split ivory brow hood framing tightly
overlapped arched black-ceramic dorsal scales, swept old-gold control spines
hugging the curved carapace, razor swept aft crescent wing-blades, subtle
dorsal tail spine fin, ventral blade pylons, hairline weapon apertures (one
open starboard seam as deliberate asymmetry), and 2 hollow torus-bezeled
turquoise stern drive nozzles.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import shell as sh
from . import hardware as hw


def _ace_stations(l, b, h):
    """Predatory crescent carapace stations for the acquisition duelist.

    l = 7.2; spans z = -3.60 .. +3.53 (plus drive mouths -> +3.85, total ~7.6 u
    so ace stays cleanly > light while reading razor-slim and blade-like).
    """
    return [
        sf.edge_section(l * -0.500, b * 0.008, h * 0.022, h *  0.070),  # razor tip
        sf.edge_section(l * -0.455, b * 0.052, h * 0.085, h *  0.062),
        sf.edge_section(l * -0.400, b * 0.115, h * 0.140, h *  0.050),
        sf.fair(        l * -0.335, b * 0.182, h * 0.185, h *  0.036),
        sf.fair(        l * -0.255, b * 0.238, h * 0.210, h *  0.022),  # bow/mid collar
        sf.fair(        l * -0.115, b * 0.272, h * 0.218, h *  0.012),  # max beam
        sf.fair(        l *  0.000, b * 0.268, h * 0.212, h *  0.002),
        sf.fair(        l *  0.105, b * 0.248, h * 0.200, h * -0.008),
        sf.fair(        l *  0.205, b * 0.222, h * 0.188, h * -0.018),  # mid/stern collar
        sf.fair(        l *  0.310, b * 0.182, h * 0.165, h * -0.028),
        sf.fair(        l *  0.415, b * 0.145, h * 0.142, h * -0.034),
        sf.fair(        l *  0.490, b * 0.112, h * 0.122, h * -0.038),  # transom
    ]


def _spine_path(stations, side, z0, z1):
    """One swept old-gold control spine curving cleanly over the arched carapace."""
    pts = []
    n = 7
    for i in range(n):
        t = i / float(n - 1)
        z = z0 + (z1 - z0) * t
        hw_, hh_, yo_, _ = sf.section(stations, z)
        # Sweep gracefully from near dorsal crown out to the upper shoulder
        ang_s = math.pi * (0.46 - 0.34 * (t ** 1.25))
        ang = ang_s if side > 0.0 else (math.pi - ang_s)
        off = -0.10 if (i == 0 or i == n - 1) else 0.046
        x, y = sh._offset_carapace(hw_, hh_, yo_, ang, off,
                                   sf.CARAPACE_PX, sf.CARAPACE_BX)
        pts.append((x, y, z))
    return pts


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Gilded Chain acquisition duelist (ace class)."""
    stations = _ace_stations(l, b, h)

    z_bow_s = l * -0.255
    z_mid_s = l *  0.205
    z_stern = l *  0.490

    # ── 1. Primary smooth crescent carapace loft (always, detail 0+) ─────
    sh.carapace_loft(parts, 'ace.hull', kit.ROLE_HULL, stations, hull_mat,
                     detail=detail)

    # ── 2. Hollow torus-bezeled stern drive (2 nozzles, always) ──────────
    d_hw, d_hh, d_yo, _ = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'ace.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern), d_hw * 0.88, d_hh * 0.86,
                  nozzles=2, depth=0.40, detail=detail)

    if detail < 1:
        return

    # ── 3. Sweeping split ivory brow hood + gold piping (detail 1+) ──────
    sh.ivory_hood(parts, 'ace.ivory', hull_mat, stations,
                  l * -0.490, l * -0.020, detail=detail,
                  style='split_hood', proud=0.042, bury=0.12,
                  gold_trim=True, gold_thick=0.022,
                  aft_split=0.44, edge_lo=-0.16)

    # ── 4. Sculpted curved gold zone collars (detail 1+) ─────────────────
    sh.carapace_collar(parts, 'ace.collar.bow', hull_mat, stations,
                       z_bow_s, width=0.13, proud=0.046, ribs=8, detail=detail)
    sh.carapace_collar(parts, 'ace.collar.mid', hull_mat, stations,
                       z_mid_s, width=0.13, proud=0.046, ribs=8, detail=detail)

    # ── 5. Deep recessed turquoise flank galleries (detail 1+) ───────────
    y_gal = h * -0.045
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_gallery(parts, glow, 'ace.gallery.' + tag,
                            hull_mat, glow_mat, stations,
                            l * -0.215, l * 0.175, y_gal, 0.13,
                            side=side, depth=0.20, detail=detail,
                            gold_ribs=True)

    # ── 6. Swept ventral blade pylons (outline-breaker, detail 1+) ───────
    py_rz = l * 0.085
    py_ry = sf.carapace_bottom_y(stations, py_rz, b * 0.095) + 0.14
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.ventral_pylon(parts, glow, 'ace.pylon.' + tag, hull_mat, glow_mat,
                         (side * b * 0.095, py_ry, py_rz),
                         (side * b * 0.155, h * -0.375,
                          py_rz + l * 0.18 * 0.42),
                         l * 0.185, 0.09, detail=detail)

    # ── 7. Swept aft crescent stabilizer blades & dorsal tail spine ──────
    z_wing = l * 0.300
    y_wing = sf.section(stations, z_wing)[2] - 0.02
    x_wing = sf.carapace_flank_x(stations, z_wing, y_wing)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_vane(parts, 'ace.wing.' + tag, hull_mat,
                         (side * x_wing, y_wing, z_wing),
                         0.36, 1.55, thick=0.075, sweep=0.45,
                         detail=detail, side=side)

    z_fin = l * 0.280
    hw.dorsal_fin(parts, 'ace.fin.dorsal', hull_mat,
                  z_fin, sf.carapace_top_y(stations, z_fin, 0.0) - 0.14,
                  l * 0.440, sf.carapace_top_y(stations, z_fin, 0.0) + 0.26,
                  chord=1.65, thick=0.09, detail=detail, gold_edge=True)

    # ── 8. Sculpted ivory crescent keel blade (detail 1+) ────────────────
    sh.carapace_keel(parts, 'ace.keel', hull_mat, stations,
                     l * -0.440, l * 0.450, detail=detail,
                     half_w=0.055, proud=0.050, bury=0.12,
                     role=kit.ROLE_ARMOUR)

    if detail < 2:
        return

    # ── 9. Tightly overlapped curved black-ceramic dorsal scales ─────────
    sh.carapace_scales(parts, 'ace.scales.mid', hull_mat, stations,
                       z_bow_s + 0.10, z_mid_s - 0.10, detail=detail,
                       courses=8, count=8, proud=0.032, bury=0.12,
                       ang_lo=0.24, stagger=True, shingle_step=0.006)
    sh.carapace_scales(parts, 'ace.scales.stern', hull_mat, stations,
                       z_mid_s + 0.10, l * 0.440, detail=detail,
                       courses=6, count=5, proud=0.030, bury=0.12,
                       ang_lo=0.22, stagger=True, shingle_step=0.006)

    # ── 10. Swept old-gold control spines + chine lines (class signature) ─
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_chine_line(parts, 'ace.chine.' + tag, hull_mat, stations,
                               l * -0.35, l * 0.43, side=side,
                               ang=0.16 * math.pi, proud=0.020, thick=0.020,
                               detail=detail, n_pts=14)
        for si in range(3):
            z_s0 = l * (-0.210 + si * 0.075)
            z_s1 = z_s0 + l * 0.245
            sh.gold_line(parts, 'ace.spine.%s%d' % (tag, si), hull_mat,
                         _spine_path(stations, side, z_s0, z_s1),
                         thick=0.022, detail=detail)

    # ── 11. Flush hairline weapon apertures (1 open stbd asymmetry) ──────
    y_seam = h * 0.045
    seam_z = (l * -0.175, l * -0.055, l * 0.065)
    for si, sz in enumerate(seam_z):
        fx = sf.carapace_flank_x(stations, sz, y_seam)
        if fx <= 0.10:
            continue
        for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
            open_f = 0.6 if (side > 0.0 and si == 1) else 0.0
            sh.aperture_seam(parts, glow, 'ace.seam.%s%d' % (tag, si),
                             hull_mat, glow_mat,
                             (side * fx, y_seam, sz), 0.65, axis='z',
                             open=open_f, detail=detail)
