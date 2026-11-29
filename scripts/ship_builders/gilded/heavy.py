"""Gilded Chain Heavy — COLLECTION HUNTER (Pass C overhaul).

Bible §4.5 heavy: "a black armoured wedge with ivory scale margins, recessed
interdiction gear, and a cold illuminated gallery running deep inside rather
than across the surface".

Broad muscular black-ceramic armored wedge with sharper forward shoulders,
sweeping split ivory bow hood & armored ivory margins bounded in old gold,
two-tier arched overlapping black-ceramic dorsal scales, deep recessed
gold-colonnaded cold-turquoise interdiction galleries under the overhanging
flanks, dramatic ventral prow keel fin, twin swept ventral airfoil pylons,
paired swept aft stabilizer blades, recessed interdiction seams & precision
tractor lenses, ceremonial dorsal spire crown, and 4 hollow torus-bezeled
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


_HEAVY_PX = 0.72   # slightly squarer armored upper shoulders (wedge feel)
_HEAVY_BX = 1.14   # taut tucked lower hull overhanging the deep galleries


def _heavy_stations(l, b, h):
    """Armored wedge carapace stations for the collection hunter.

    l = 17.0; nose at l * -0.475 (-8.08), transom at l * +0.448 (+7.62),
    hollow 4-nozzle drive reaches l * +0.488 (+8.30), enclosing
    RIMWARD_ENGINE_GLOW (l * 0.47) cleanly with total span ~16.5 u.
    """
    return [
        sf.edge_section(l * -0.475, b * 0.012, h * 0.025, h *  0.004),  # needle prow
        sf.edge_section(l * -0.435, b * 0.055, h * 0.088, h *  0.004),
        sf.edge_section(l * -0.380, b * 0.112, h * 0.138, h *  0.006),
        sf.edge_section(l * -0.320, b * 0.168, h * 0.172, h *  0.008),
        sf.edge_section(l * -0.240, b * 0.228, h * 0.198, h *  0.010),  # bow/mid collar
        sf.fair(        l * -0.120, b * 0.256, h * 0.212, h *  0.014),  # max beam
        sf.fair(        l *  0.000, b * 0.252, h * 0.212, h *  0.016),
        sf.fair(        l *  0.105, b * 0.238, h * 0.205, h *  0.014),
        sf.fair(        l *  0.205, b * 0.218, h * 0.194, h *  0.012),  # mid/stern collar
        sf.fair(        l *  0.305, b * 0.188, h * 0.176, h *  0.008),
        sf.fair(        l *  0.385, b * 0.158, h * 0.158, h *  0.006),
        sf.fair(        l *  0.448, b * 0.132, h * 0.142, h *  0.004),  # transom
    ]


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Gilded Chain collection hunter (heavy class)."""
    H = kit.ROLE_HULL
    stations = _heavy_stations(l, b, h)

    z_nose  = l * -0.475
    z_bow_s = l * -0.240
    z_mid_s = l *  0.205
    z_stern = l *  0.448

    # ── 1. Primary smooth armored wedge carapace (always, detail 0+) ─────
    sh.carapace_loft(parts, 'heavy.hull', H, stations, hull_mat, detail=detail,
                     px=_HEAVY_PX, bx=_HEAVY_BX)

    # ── 2. Hollow torus-bezeled stern drive (4 nozzles, always) ──────────
    d_hw, d_hh, d_yo, _ = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'heavy.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern), d_hw * 0.88, d_hh * 0.84,
                  nozzles=4, depth=0.62, detail=detail)

    if detail < 1:
        return

    # ── 3. Sweeping split ivory bow hood + bold old-gold piping ──────────
    sh.ivory_hood(parts, 'heavy.ivory', hull_mat, stations,
                  l * -0.462, l * 0.055, detail=detail,
                  style='split_hood', proud=0.062, bury=0.16,
                  gold_trim=True, gold_thick=0.030,
                  aft_split=0.40, edge_lo=-0.16,
                  px=_HEAVY_PX, bx=_HEAVY_BX)

    # ── 4. Sculpted curved gold circumferential zone collars ─────────────
    sh.carapace_collar(parts, 'heavy.collar.bow', hull_mat, stations,
                       z_bow_s, width=0.24, proud=0.072, ribs=12,
                       detail=detail, px=_HEAVY_PX, bx=_HEAVY_BX)
    sh.carapace_collar(parts, 'heavy.collar.mid', hull_mat, stations,
                       z_mid_s, width=0.24, proud=0.072, ribs=12,
                       detail=detail, px=_HEAVY_PX, bx=_HEAVY_BX)

    # ── 5. HERO DEEP RECESSED INTERDICTION GALLERIES (two runs/flank) ────
    y_gal = -0.34
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_gallery(parts, glow, 'heavy.gallery.fwd.' + tag,
                            hull_mat, glow_mat, stations,
                            z_bow_s + 0.42, l * -0.025, y_gal, 0.24,
                            side=side, depth=0.30, detail=detail,
                            gold_ribs=True, px=_HEAVY_PX, bx=_HEAVY_BX)
        sh.carapace_gallery(parts, glow, 'heavy.gallery.aft.' + tag,
                            hull_mat, glow_mat, stations,
                            l * 0.020, z_mid_s - 0.40, y_gal, 0.24,
                            side=side, depth=0.30, detail=detail,
                            gold_ribs=True, px=_HEAVY_PX, bx=_HEAVY_BX)

    # ── 6. Dramatic ventral serpent-chin prow keel fin (concept art!) ────
    z_pfin = l * -0.255
    by_pfin = sf.carapace_bottom_y(stations, z_pfin, 0.0, bx=_HEAVY_BX)
    hw.dorsal_fin(parts, 'heavy.keel.prowfin', hull_mat,
                  z_pfin, by_pfin + 0.22,
                  l * -0.185, by_pfin - 0.88,
                  chord=2.85, thick=0.20, detail=detail,
                  role=kit.ROLE_HULL, gold_edge=True)

    # ── 7. Continuous sculpted ivory ventral keel ────────────────────────
    sh.carapace_keel(parts, 'heavy.keel', hull_mat, stations,
                     z_nose + 0.45, z_stern - 0.65, detail=detail,
                     half_w=0.075, proud=0.075, bury=0.16,
                     role=kit.ROLE_ARMOUR, bx=_HEAVY_BX)

    # ── 8. Paired swept airfoil aft stabilizer/radiator blades ───────────
    z_rad = l * 0.275
    y_rad = 0.10
    x_rad = sf.carapace_flank_x(stations, z_rad, y_rad, px=_HEAVY_PX, bx=_HEAVY_BX)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_vane(parts, 'heavy.radiator.' + tag, hull_mat,
                         (side * x_rad, y_rad, z_rad),
                         0.88, 2.20, thick=0.09, sweep=0.38,
                         detail=detail, side=side)
    z_rad2 = l * 0.365
    y_rad2 = 0.08
    x_rad2 = sf.carapace_flank_x(stations, z_rad2, y_rad2, px=_HEAVY_PX, bx=_HEAVY_BX)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_vane(parts, 'heavy.radiator.aft.' + tag, hull_mat,
                         (side * x_rad2, y_rad2, z_rad2),
                         0.66, 1.45, thick=0.08, sweep=0.38,
                         detail=detail, side=side)

    # ── 9. Swept ventral airfoil pylons (outline-breaker, detail 1+) ─────
    z_proot = l * 0.055
    x_proot = b * 0.082
    y_proot = sf.carapace_bottom_y(stations, z_proot, x_proot, bx=_HEAVY_BX) + 0.20
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.ventral_pylon(parts, glow, 'heavy.pylon.' + tag, hull_mat, glow_mat,
                         (side * x_proot, y_proot, z_proot),
                         (side * (x_proot + 0.28), y_proot - 1.32,
                          z_proot + l * 0.165),
                         2.95, 0.13, detail=detail, glow_edge=True)

    # ── 10. Sleek low aft dorsal spine fin (detail 1+) ───────────────────
    z_dfin = l * 0.310
    ty_dfin = sf.carapace_top_y(stations, z_dfin, 0.0, px=_HEAVY_PX)
    hw.dorsal_fin(parts, 'heavy.fin.dorsal', hull_mat,
                  z_dfin, ty_dfin - 0.20,
                  l * 0.420, ty_dfin + 0.56,
                  chord=2.80, thick=0.14, detail=detail, gold_edge=True)

    if detail < 2:
        return

    # ── 11. Layered arched black-ceramic dorsal scale shell (detail 2+) ──
    sh.carapace_scales(parts, 'heavy.scales.mid', hull_mat, stations,
                       z_bow_s + 0.22, z_mid_s - 0.22, detail=detail,
                       courses=10, count=12, proud=0.045, bury=0.16,
                       ang_lo=0.24, stagger=True, shingle_step=0.010,
                       px=_HEAVY_PX, bx=_HEAVY_BX)
    sh.carapace_scales(parts, 'heavy.scales.stern', hull_mat, stations,
                       z_mid_s + 0.22, z_stern - 0.65, detail=detail,
                       courses=8, count=7, proud=0.044, bury=0.16,
                       ang_lo=0.20, stagger=True, shingle_step=0.010,
                       px=_HEAVY_PX, bx=_HEAVY_BX)
    # Raised armored dorsal spine carapace layer (detail 3)
    if detail >= 3:
        sh.carapace_scales(parts, 'heavy.scales.ridge', hull_mat, stations,
                           l * -0.140, l * 0.180, detail=detail,
                           courses=4, count=8, proud=0.105, bury=0.16,
                           ang_lo=0.34, stagger=True,
                           px=_HEAVY_PX, bx=_HEAVY_BX)

    # ── 12. Full-length sculpted old-gold chine hairlines ────────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_chine_line(parts, 'heavy.chine.' + tag, hull_mat, stations,
                               l * -0.38, l * 0.42, side=side,
                               ang=0.15 * math.pi, proud=0.028, thick=0.028,
                               detail=detail, n_pts=18,
                               px=_HEAVY_PX, bx=_HEAVY_BX)

    # ── 13. Recessed interdiction weapon seams + precision tractor lenses ─
    y_seam = 0.04
    seam_specs = [
        (-1.0, l * -0.155, 1.55, 0.0, 'port.fwd'),
        (-1.0, l * -0.025, 1.55, 0.0, 'port.aft'),
        ( 1.0, l * -0.155, 1.55, 0.0, 'stbd.fwd'),
        ( 1.0, l * -0.025, 1.55, 0.0, 'stbd.mid'),
        ( 1.0, l *  0.095, 1.40, 0.6, 'stbd.aft'),   # the one open aperture
    ]
    for side, zs, slen, sopen, tag in seam_specs:
        fx = sf.carapace_flank_x(stations, zs, y_seam, px=_HEAVY_PX, bx=_HEAVY_BX)
        if fx <= 0.15:
            continue
        sh.aperture_seam(parts, glow, 'heavy.seam.' + tag, hull_mat, glow_mat,
                         (side * fx, y_seam, zs), slen, axis='z',
                         open=sopen, detail=detail)

    z_lens = l * 0.155
    y_lens = 0.22
    x_lens = sf.carapace_flank_x(stations, z_lens, y_lens, px=_HEAVY_PX, bx=_HEAVY_BX)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.tractor_lens(parts, glow, 'heavy.tractor.' + tag, hull_mat, glow_mat,
                        (side * x_lens, y_lens, z_lens), 0.32,
                        detail=detail, face='x')
    z_vtr = l * -0.125
    hw.tractor_lens(parts, glow, 'heavy.tractor.ventral', hull_mat, glow_mat,
                    (0.0, sf.carapace_bottom_y(stations, z_vtr, 0.0, bx=_HEAVY_BX), z_vtr),
                    0.34, detail=detail, face='y')

    # ── 14. Ornate ceremonial dorsal gold spire crown ────────────────────
    z_mast = l * -0.195
    hw.mast_cluster(parts, glow, 'heavy.mast', hull_mat, glow_mat,
                    (0.0, sf.carapace_top_y(stations, z_mast, 0.0, px=_HEAVY_PX), z_mast),
                    0.78, count=3, detail=detail)

    # ── 15. Navigation marker runs at absolute LAMP_SPACING ──────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.marker_run(parts, glow, 'heavy.markers.stern.' + tag,
                      hull_mat, glow_mat,
                      z_mid_s + 0.35, z_stern - 0.90, 0.42,
                      sf.surf_carapace_flank(stations, 0.42, px=_HEAVY_PX, bx=_HEAVY_BX),
                      side=side, detail=detail)
