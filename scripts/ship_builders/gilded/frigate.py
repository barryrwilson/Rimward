"""Gilded Chain Frigate — PAVILION ESCORT (Pass C hero overhaul).

Bible §4.5 frigate: "a long ceremonial warship with layered dorsal scales,
hidden batteries, a protected transfer bay, and an observation rotunda whose
elegance feels unnervingly calm."

Direct hero realization of docs/FactionExamples/05-gilded-chain-ship.png:
- Long, sleek, arched reptilian lacquered black-ceramic carapace loft.
- Dramatic sweeping split ivory ceramic bow hood framed in gleaming old gold.
- Two-tier layered arched black-ceramic dorsal scale shell.
- Prominent sculpted stepped old-gold circumferential articulation collars.
- Dramatic ventral serpent-chin prow keel fin + twin ventral cylindrical
  tractor aperture pods emitting cold turquoise light.
- Deep recessed gold-colonnaded cold-turquoise galleries along both flanks.
- Ornate ceremonial old-gold dorsal spire crowns (fore + mid-aft).
- Streamlined ceremonial observation rotunda pavilion with recessed turquoise
  colonnade & gleaming gold cornice rings, backed by a regal swept curved
  aft dorsal tail fin.
- Twin swept aft airfoil stabilizer wings + two pairs of swept ventral
  airfoil pylons (outline-breaker).
- Starboard protected transfer bay with a smooth nested docked_leaf craft
  (deliberate functional asymmetry) + hidden battery seams (1 open port).
- 6 hollow torus-bezeled glowing cold-turquoise stern drive nozzles.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import shell as sh
from . import hardware as hw


def _frigate_stations(l, b, h):
    """Regal long curved serpent-carapace stations for the pavilion escort.

    l = 32.0; nose at l * -0.475 (-15.20), transom at l * +0.452 (+14.46),
    hollow 6-nozzle drive reaches l * +0.492 (+15.74), enclosing
    RIMWARD_ENGINE_GLOW (l * 0.47) cleanly with total span ~31.0 u.
    """
    return [
        sf.edge_section(l * -0.475, b * 0.008, h * 0.020, h *  0.006),  # needle prow
        sf.edge_section(l * -0.440, b * 0.048, h * 0.074, h *  0.004),
        sf.fair(        l * -0.395, b * 0.106, h * 0.114, h *  0.000),
        sf.fair(        l * -0.345, b * 0.168, h * 0.144, h * -0.004),
        sf.fair(        l * -0.295, b * 0.220, h * 0.164, h * -0.004),
        sf.fair(        l * -0.255, b * 0.254, h * 0.174, h * -0.002),  # bow/mid collar
        sf.fair(        l * -0.145, b * 0.272, h * 0.180, h *  0.002),
        sf.fair(        l *  0.000, b * 0.274, h * 0.180, h *  0.004),  # max beam
        sf.fair(        l *  0.105, b * 0.264, h * 0.176, h *  0.006),
        sf.fair(        l *  0.205, b * 0.244, h * 0.168, h *  0.008),  # mid/stern collar
        sf.fair(        l *  0.295, b * 0.204, h * 0.154, h *  0.010),
        sf.fair(        l *  0.380, b * 0.152, h * 0.136, h *  0.010),
        sf.fair(        l *  0.452, b * 0.102, h * 0.114, h *  0.010),  # transom
    ]


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Gilded Chain pavilion escort (frigate class)."""
    H = kit.ROLE_HULL
    stations = _frigate_stations(l, b, h)

    z_nose  = l * -0.475
    z_bow_s = l * -0.255
    z_mid_s = l *  0.205
    z_stern = l *  0.452

    # ── 1. Primary smooth curved carapace loft (always, detail 0+) ───────
    sh.carapace_loft(parts, 'frigate.hull', H, stations, hull_mat, detail=detail)

    # ── 2. Hollow torus-bezeled stern drive (6 nozzles, always) ──────────
    d_w, d_h, d_yo, _ = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'frigate.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern), d_w * 0.92, d_h * 0.88,
                  nozzles=6, depth=0.68, detail=detail)

    if detail < 1:
        return

    # ── 3. Sweeping split ivory bow hood + gleaming gold piping ──────────
    sh.ivory_hood(parts, 'frigate.ivory', hull_mat, stations,
                  l * -0.464, l * -0.020, detail=detail,
                  style='split_hood', proud=0.072, bury=0.18,
                  gold_trim=True, gold_thick=0.038,
                  aft_split=0.44, edge_lo=-0.16)

    # ── 4. Prominent sculpted gold circumferential zone collars ──────────
    sh.carapace_collar(parts, 'frigate.collar.bow', hull_mat, stations,
                       z_bow_s, width=0.34, proud=0.092, ribs=14, detail=detail)
    sh.carapace_collar(parts, 'frigate.collar.mid', hull_mat, stations,
                       z_mid_s, width=0.34, proud=0.092, ribs=14, detail=detail)

    # ── 5. Deep recessed gold-colonnaded turquoise galleries (flanks) ────
    sh.carapace_gallery(parts, glow, 'frigate.gallery.up.stbd',
                        hull_mat, glow_mat, stations,
                        z_bow_s + 0.45, 2.35, -0.18, 0.30,
                        side=1.0, depth=0.28, detail=detail, gold_ribs=True)
    sh.carapace_gallery(parts, glow, 'frigate.gallery.up.port',
                        hull_mat, glow_mat, stations,
                        z_bow_s + 0.45, z_mid_s - 0.40, -0.18, 0.30,
                        side=-1.0, depth=0.28, detail=detail, gold_ribs=True)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_gallery(parts, glow, 'frigate.gallery.low.%s' % tag,
                            hull_mat, glow_mat, stations,
                            z_bow_s + 0.45, z_mid_s - 0.40, -0.62, 0.24,
                            side=side, depth=0.24, detail=detail, gold_ribs=True)

    # ── 6. Dramatic ventral serpent-chin prow keel fin (concept art!) ────
    z_pfin = l * -0.275
    by_pfin = sf.carapace_bottom_y(stations, z_pfin, 0.0)
    hw.dorsal_fin(parts, 'frigate.keel.prowfin', hull_mat,
                  z_pfin, by_pfin + 0.28,
                  l * -0.205, by_pfin - 1.25,
                  chord=4.60, thick=0.26, detail=detail,
                  role=kit.ROLE_HULL, gold_edge=True)

    # ── 7. Regal swept aft dorsal tail fin behind the rotunda (concept!) ─
    z_dfin = l * 0.285
    ty_dfin = sf.carapace_top_y(stations, z_dfin, 0.0)
    hw.dorsal_fin(parts, 'frigate.fin.dorsal', hull_mat,
                  z_dfin, ty_dfin - 0.26,
                  l * 0.395, ty_dfin + 1.35,
                  chord=4.80, thick=0.22, detail=detail, gold_edge=True)

    # ── 8. Ceremonial Observation Rotunda pavilion (hero class feature!) ─
    rot_z = l * 0.175
    rot_y = sf.carapace_top_y(stations, rot_z, 0.0)
    hw.observation_rotunda(parts, glow, 'frigate.rotunda', hull_mat, glow_mat,
                           (0.0, rot_y, rot_z),
                           1.12, 0.84, detail=detail, tail_len=2.60)

    # ── 9. Starboard Protected Transfer Bay with nested docked_leaf ──────
    bay_z0, bay_z1 = 2.65, 6.05
    bay_y, bay_h, bay_depth = 0.02, 0.78, 0.58
    bay_bury = 0.16
    n_seg = 4
    seg_len = (bay_z1 - bay_z0) / n_seg + 0.05
    bev = 0.025 if detail >= 2 else 0.0
    for i in range(n_seg):
        cz = bay_z0 + (i + 0.5) * (bay_z1 - bay_z0) / n_seg
        fx = sf.carapace_flank_x(stations, cz, bay_y)
        if fx <= 0.1:
            continue
        wall_x = bay_depth + 0.02
        kit.box(parts, 'frigate.bay.wall.%02d' % i, kit.ROLE_RECESS,
                (fx + 0.02 - wall_x * 0.5, bay_y, cz),
                (wall_x, bay_h, seg_len), hull_mat)
        ccx = fx + (bay_depth - bay_bury) * 0.5
        for sy_sign, tag in ((1.0, 't'), (-1.0, 'b')):
            kit.box(parts, 'frigate.bay.cheek.%s%02d' % (tag, i),
                    kit.ROLE_RECESS,
                    (ccx, bay_y + sy_sign * (bay_h * 0.5 + 0.06), cz),
                    (bay_depth + bay_bury, 0.12, seg_len), hull_mat,
                    bevel=bev, segments=2 if detail >= 3 else 1)
        if detail >= 2:
            lx = fx + bay_depth - 0.02
            for sy_sign, tag in ((1.0, 't'), (-1.0, 'b')):
                kit.box(parts, 'frigate.bay.lip.%s%02d' % (tag, i),
                        kit.ROLE_ACCENT,
                        (lx, bay_y + sy_sign * (bay_h * 0.5 + 0.03), cz),
                        (0.08, 0.06, seg_len), hull_mat,
                        bevel=0.012, segments=1)
    for z_end, tag in ((bay_z0, 'n'), (bay_z1, 's')):
        fx = sf.carapace_flank_x(stations, z_end, bay_y)
        if fx <= 0.1:
            continue
        kit.box(parts, 'frigate.bay.post.%s' % tag, kit.ROLE_RECESS,
                (fx + (bay_depth - bay_bury) * 0.5, bay_y, z_end),
                (bay_depth + bay_bury, bay_h + 0.12, 0.12), hull_mat,
                bevel=bev, segments=1)
    bay_zc = (bay_z0 + bay_z1) * 0.5
    fx_c = sf.carapace_flank_x(stations, bay_zc, bay_y)
    kit.box(parts, 'frigate.bay.cradle', H,
            (fx_c + 0.18, -0.18, bay_zc), (1.05, 0.18, 2.95), hull_mat,
            bevel=bev, segments=1)
    hw.docked_leaf(parts, glow, 'frigate.berth.leaf', hull_mat, glow_mat,
                   (fx_c + 0.28, -0.04, bay_zc), 3.0, detail=detail)

    # ── 10. Two pairs of swept ventral airfoil pylons (outline-breaker) ──
    pylon_chord = l * 0.162
    for pair_z, pair_tag in ((-4.60, 'fore'), (2.40, 'aft')):
        for side, tag in ((1.18, 'stbd'), (-1.18, 'port')):
            root_y = sf.carapace_bottom_y(stations, pair_z, abs(side)) + 0.24
            hw.ventral_pylon(parts, glow,
                             'frigate.pylon.%s.%s' % (pair_tag, tag),
                             hull_mat, glow_mat,
                             (side, root_y, pair_z),
                             (side * 1.12, -2.05, pair_z + 2.65),
                             pylon_chord, 0.18, detail=detail)

    # ── 11. Swept aft airfoil stabilizer wings (concept art!) ────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.radiator_vane(parts, 'frigate.stab.a.%s' % tag, hull_mat,
                         (side * sf.carapace_flank_x(stations, -2.40, 0.12), 0.12, -2.40),
                         1.45, 2.60, thick=0.10, sweep=0.40,
                         detail=detail, side=side)
        hw.radiator_vane(parts, 'frigate.stab.b.%s' % tag, hull_mat,
                         (side * sf.carapace_flank_x(stations, 9.80, 0.10), 0.10, 9.80),
                         1.65, 3.20, thick=0.10, sweep=0.45,
                         detail=detail, side=side)

    # ── 12. Continuous sculpted ivory ventral keel ───────────────────────
    sh.carapace_keel(parts, 'frigate.keel', hull_mat, stations,
                     z_nose + 0.80, z_stern - 0.80, detail=detail,
                     half_w=0.09, proud=0.09, bury=0.18,
                     role=kit.ROLE_ARMOUR)

    if detail < 2:
        return

    # ── 13. Layered arched black-ceramic dorsal carapace scales ──────────
    sh.carapace_scales(parts, 'frigate.scales.mid', hull_mat, stations,
                       z_bow_s + 0.30, z_mid_s - 0.30, detail=detail,
                       courses=11, count=18, proud=0.056, bury=0.18,
                       ang_lo=0.23, stagger=True, shingle_step=0.012)
    sh.carapace_scales(parts, 'frigate.scales.stern', hull_mat, stations,
                       z_mid_s + 0.30, z_stern - 0.90, detail=detail,
                       courses=8, count=9, proud=0.052, bury=0.18,
                       ang_lo=0.20, stagger=True, shingle_step=0.012)
    # Raised second layered dorsal carapace armor mantle (detail 3)
    if detail >= 3:
        sh.carapace_scales(parts, 'frigate.scales.overlay', hull_mat, stations,
                           -5.20, 4.60, detail=detail,
                           courses=5, count=11, proud=0.135, bury=0.18,
                           ang_lo=0.33, stagger=True)

    # ── 14. Full-length sculpted old-gold chine hairlines ────────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_chine_line(parts, 'frigate.chine.%s' % tag, hull_mat, stations,
                               l * -0.42, l * 0.42, side=side,
                               ang=0.14 * math.pi, proud=0.036, thick=0.036,
                               detail=detail, n_pts=22)

    # ── 15. Ventral cylindrical tractor aperture pods (concept art!) ─────
    for zt, r_t, tag in ((l * -0.145, 0.44, 'fore'), (l * 0.020, 0.40, 'mid')):
        hw.tractor_lens(parts, glow, 'frigate.vtractor.%s' % tag,
                        hull_mat, glow_mat,
                        (0.0, sf.carapace_bottom_y(stations, zt, 0.0), zt),
                        r_t, detail=detail, face='y')

    # ── 16. Hidden battery hairline seams (1 open port asymmetry) ────────
    seam_zs = (-5.80, -3.20, -0.60, 1.80)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        for i, sz in enumerate(seam_zs):
            fx = sf.carapace_flank_x(stations, sz, 0.38)
            if fx <= 0.2:
                continue
            open_v = 0.6 if (side < 0.0 and i == 2) else 0.0
            sh.aperture_seam(parts, glow,
                             'frigate.battery.%s.%d' % (tag, i),
                             hull_mat, glow_mat,
                             (side * fx, 0.38, sz), 1.55, axis='z',
                             open=open_v, detail=detail)

    # ── 17. Sealed starboard transfer chamber aft of the berth ───────────
    tc_z = 7.45
    tc_x = sf.carapace_flank_x(stations, tc_z, 0.06) - 0.14
    hw.transfer_chamber(parts, glow, 'frigate.transfer', hull_mat, glow_mat,
                        (tc_x, 0.06, tc_z), (0.58, 0.72, 1.15),
                        detail=detail, face='x')

    # ── 18. Ornate ceremonial dorsal old-gold spire crowns (concept art!) ─
    for mz, mh, cnt, tag in ((-6.80, 1.15, 5, 'fore'),
                             (-0.50, 0.85, 3, 'mid')):
        hw.mast_cluster(parts, glow, 'frigate.mast.%s' % tag,
                        hull_mat, glow_mat,
                        (0.0, sf.carapace_top_y(stations, mz, 0.0), mz),
                        mh, count=cnt, detail=detail)

    # ── 19. Navigation marker runs at absolute LAMP_SPACING ──────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.marker_run(parts, glow, 'frigate.markers.%s' % tag,
                      hull_mat, glow_mat, z_bow_s + 0.50, z_mid_s - 0.40,
                      0.72, sf.surf_carapace_flank(stations, 0.72),
                      side=side, detail=detail)
