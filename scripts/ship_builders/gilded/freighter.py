"""Gilded Chain Freighter — CATALOG ARK (Pass C overhaul).

Bible §4.5 freighter: "a huge, immaculate acquisition carrier composed of
several sealed vault/gallery bodies beneath one flowing scale shell. Multiple
transfer salons and tug points establish scale. It never enters a station;
the station connects to it through controlled bridges."

Pass C craft overhaul:
- Replaces 99k-vertex micro-box waffle clutter with ONE monumental smooth
  curved lacquered carapace loft over FIVE sculpted curved sealed vault
  sarcophagi wrapped in old-gold collar rings.
- Dramatic sweeping split ivory bow hood framed in gleaming old gold.
- Grand sculpted arched black-ceramic dorsal scale shell (overlapping
  chevron carapace shingles catching sweeping HDR clearcoat specular bands).
- Prominent stepped gold circumferential zone collars + dramatic ventral
  serpent-chin prow keel fin + regal swept aft dorsal tail crest.
- Deep recessed gold-colonnaded cold-turquoise galleries along both flanks.
- Full human-scale cues: starboard open acquisition bay with nested smooth
  docked_leaf + 8 cargo crates, four sealed transfer salons, three unscaled
  ventral capture-collar tug points at fleet COLLAR_BORE, ornate ceremonial
  dorsal gold spire crowns, three swept ventral airfoil pylon pairs, three
  swept aft airfoil stabilizer vane pairs, and 8 hollow torus-bezeled glowing
  cold-turquoise stern drive nozzles.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import shell as sh
from . import hardware as hw


def _freighter_stations(l, b, h):
    """Monumental flowing arched carapace stations for the catalog ark.

    l = 85.0; nose at l * -0.460 (-39.10), transom at l * +0.445 (+37.82),
    hollow 8-nozzle drive reaches l * +0.478 (+40.63), enclosing
    RIMWARD_ENGINE_GLOW (l * 0.47) cleanly with total span ~79.8 u.
    """
    return [
        sf.edge_section(l * -0.4600, b * 0.0070, h * 0.0130, h * -0.004),  # needle nose
        sf.fair(        l * -0.4235, b * 0.0380, h * 0.0420, h * -0.004),
        sf.fair(        l * -0.3765, b * 0.0800, h * 0.0720, h * -0.004),
        sf.fair(        l * -0.3176, b * 0.1280, h * 0.0980, h * -0.002),
        sf.fair(        l * -0.2500, b * 0.1720, h * 0.1180, 0.0),         # bow/mid collar
        sf.fair(        l * -0.1647, b * 0.1980, h * 0.1320, h *  0.002),
        sf.fair(        l * -0.0706, b * 0.2100, h * 0.1380, h *  0.004),  # max beam
        sf.fair(        l *  0.0471, b * 0.2080, h * 0.1380, h *  0.004),
        sf.fair(        l *  0.1412, b * 0.1980, h * 0.1320, h *  0.004),
        sf.fair(        l *  0.2000, b * 0.1860, h * 0.1260, h *  0.004),  # mid/stern collar
        sf.fair(        l *  0.2824, b * 0.1580, h * 0.1120, h *  0.005),
        sf.fair(        l *  0.3647, b * 0.1220, h * 0.0960, h *  0.006),
        sf.fair(        l *  0.4450, b * 0.0920, h * 0.0820, h *  0.006),  # transom
    ]


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Gilded Chain catalog ark (freighter class)."""
    H = kit.ROLE_HULL
    REC = kit.ROLE_RECESS
    TRM = kit.ROLE_TRIM

    stations = _freighter_stations(l, b, h)

    z_nose     = l * -0.460
    z_seam_bow = l * -0.250
    z_seam_mid = l *  0.200
    z_transom  = l *  0.445

    # ── 1. Monumental flowing smooth curved carapace loft (always) ───────
    sh.carapace_loft(parts, 'frt.hull', H, stations, hull_mat, detail=detail)

    # ── 2. FIVE sculpted curved sealed vault sarcophagi beneath the shell ─
    # Deeply lapped (+0.65) into the curved underbelly so the five smooth
    # vaults read unmistakably as sealed chambers under one flowing carapace.
    for i, zf in enumerate((-0.194, -0.115, -0.035, 0.044, 0.124)):
        zc = l * zf
        keel = sf.carapace_bottom_y(stations, zc, 0.0)
        vhw = sf.section(stations, zc)[0]
        vhh = sf.section(stations, zc)[1]
        vsy = vhh * 0.82
        vsx = vhw * 0.68 * 2.0
        vsz = l * 0.066
        vcy = keel - vsy * 0.38 + 0.55
        hw.vault_body(parts, 'frt.vault.%d' % i, hull_mat,
                      (0.0, vcy, zc), (vsx, vsy, vsz), detail=detail)

    # ── 3. Hollow torus-bezeled stern drive (8 nozzles, always) ──────────
    dhw, dhh, dyo, _ = sf.section(stations, z_transom)
    hw.drive_face(parts, glow, 'frt.drive', hull_mat, glow_mat,
                  (0.0, dyo, z_transom), dhw * 0.90, dhh * 0.88,
                  nozzles=8, depth=1.10, detail=detail)

    if detail < 1:
        return

    # ── 4. Monumental sweeping split ivory bow hood + gold piping ────────
    sh.ivory_hood(parts, 'frt.ivory', hull_mat, stations,
                  l * -0.448, l * 0.040, detail=detail,
                  style='split_hood', proud=0.17, bury=0.35,
                  gold_trim=True, gold_thick=0.085,
                  aft_split=0.40, edge_lo=-0.16)

    # ── 5. Monumental sculpted gold circumferential zone collars ─────────
    sh.carapace_collar(parts, 'frt.collar.bow', hull_mat, stations,
                       z_seam_bow, width=0.85, proud=0.22, ribs=16, detail=detail)
    sh.carapace_collar(parts, 'frt.collar.mid', hull_mat, stations,
                       z_seam_mid, width=0.85, proud=0.22, ribs=16, detail=detail)

    # ── 6. Dramatic ventral serpent-chin prow keel fin + aft dorsal fin ──
    z_pfin = l * -0.285
    by_pfin = sf.carapace_bottom_y(stations, z_pfin, 0.0)
    hw.dorsal_fin(parts, 'frt.keel.prowfin', hull_mat,
                  z_pfin, by_pfin + 0.55,
                  l * -0.225, by_pfin - 2.60,
                  chord=9.50, thick=0.55, detail=detail,
                  role=kit.ROLE_HULL, gold_edge=True)

    z_dfin = l * 0.300
    ty_dfin = sf.carapace_top_y(stations, z_dfin, 0.0)
    hw.dorsal_fin(parts, 'frt.fin.dorsal', hull_mat,
                  z_dfin, ty_dfin - 0.55,
                  l * 0.395, ty_dfin + 2.85,
                  chord=10.80, thick=0.48, detail=detail, gold_edge=True)

    # ── 7. THE OPEN BAY — starboard only, deliberate asymmetry ───────────
    bay_z0 = l * 0.047
    bay_z1 = l * 0.182
    bay_zc = (bay_z0 + bay_z1) * 0.5
    bay_len = bay_z1 - bay_z0
    bay_y = 0.0
    fx_bay = sf.carapace_flank_x(stations, bay_zc, bay_y)
    dep = b * 0.064
    mh = h * 0.088
    bev = 0.05 if detail >= 2 else 0.0
    if fx_bay > 0.0:
        kit.box(parts, 'frt.bay.wall', REC,
                (fx_bay - dep * 0.5 + 0.02, bay_y, bay_zc),
                (dep + 0.04, mh, bay_len), hull_mat)
        for sgn, tag in ((1.0, 't'), (-1.0, 'b')):
            kit.box(parts, 'frt.bay.cheek.%s' % tag, REC,
                    (fx_bay - dep * 0.5 + 0.22,
                     bay_y + sgn * (mh * 0.5 + h * 0.011), bay_zc),
                    (dep, h * 0.022, bay_len + 0.4), hull_mat,
                    bevel=bev, segments=2 if detail >= 3 else 1)
        for ze, tag in ((bay_z0, 'n'), (bay_z1, 's')):
            kit.box(parts, 'frt.bay.post.%s' % tag, REC,
                    (fx_bay - dep * 0.5 + 0.22, bay_y, ze),
                    (dep, mh + 0.45, 0.55), hull_mat,
                    bevel=bev, segments=1)
        kit.box(parts, 'frt.bay.lip.t', kit.ROLE_ACCENT,
                (fx_bay + 0.18, bay_y + mh * 0.5 + 0.06, bay_zc),
                (0.16, 0.26, bay_len), hull_mat, bevel=0.02, segments=1)
        kit.box(parts, 'frt.bay.lip.b', TRM,
                (fx_bay + 0.18, bay_y - mh * 0.5 - 0.06, bay_zc),
                (0.16, 0.26, bay_len), hull_mat, bevel=0.02, segments=1)
        for ze, tag in ((bay_z0, 'n'), (bay_z1, 's')):
            kit.box(parts, 'frt.bay.lip.%s' % tag, kit.ROLE_ACCENT,
                    (fx_bay + 0.18, bay_y, ze),
                    (0.16, mh, 0.16), hull_mat)

        # Nested smooth leaf craft on cradle pad piercing inner wall
        leaf_len = l * 0.0706
        leaf_z = bay_z0 + leaf_len * 0.5 + l * 0.0094
        leaf_x = fx_bay - dep * 0.60
        pad_x0 = fx_bay - dep - 0.18
        pad_x1 = leaf_x + leaf_len * 0.14
        kit.box(parts, 'frt.bay.cradle', REC,
                ((pad_x0 + pad_x1) * 0.5, bay_y - h * 0.017, leaf_z),
                (pad_x1 - pad_x0, h * 0.017, leaf_len * 0.85), hull_mat)
        hw.docked_leaf(parts, glow, 'frt.bay.leaf', hull_mat, glow_mat,
                       (leaf_x, bay_y - 0.02, leaf_z), leaf_len, detail=detail)

        # Container stack: 2x2x2 at absolute CARGO_CRATE piercing inner wall
        cr = sf.CARGO_CRATE[0]
        cz0 = bay_z1 - l * 0.0235
        cx0 = fx_bay - dep - 0.12 + cr * 0.5
        for ix, cxx in enumerate((cx0, cx0 + (cr - 0.15))):
            for iz in range(2):
                for iy in range(2):
                    kit.box(parts, 'frt.bay.crate.%d%d%d' % (ix, iz, iy), H,
                            (cxx,
                             bay_y - 0.62 + iy * (cr - 0.10),
                             cz0 - cr * 0.5 + iz * cr),
                            (cr, cr, cr), hull_mat,
                            bevel=0.025 if detail >= 3 else 0.0, segments=1)

    # ── 8. Four human-scale sealed transfer salons on the stern flanks ───
    salon_size = (b * 0.018, h * 0.042, l * 0.018)
    for side, zf, tag in ((1.0, 0.282, 'a.stbd'), (1.0, 0.353, 'b.stbd'),
                          (-1.0, 0.262, 'a.port'), (-1.0, 0.329, 'b.port')):
        zc = l * zf
        yc = h * 0.010
        xc = sf.carapace_flank_x(stations, zc, yc) - salon_size[0] * 0.42
        hw.transfer_chamber(parts, glow, 'frt.salon.%s' % tag,
                            hull_mat, glow_mat,
                            (side * xc, yc, zc), salon_size,
                            detail=detail, face='x')

    # ── 9. Three ventral capture-collar tug points at ONE fleet bore ─────
    for zf, tag in ((-0.237, 'fore'), (0.182, 'mid'), (0.258, 'aft')):
        zc = l * zf
        hw.capture_collar(parts, glow, 'frt.tug.%s' % tag, hull_mat, glow_mat,
                          (0.0, sf.carapace_bottom_y(stations, zc, 0.0), zc),
                          detail=detail)

    # ── 10. Three staggered pairs of swept airfoil aft stabilizer vanes ──
    for side, zfs in ((1.0, (0.247, 0.318, 0.388)),
                      (-1.0, (0.224, 0.294, 0.365))):
        stag = 'stbd' if side > 0.0 else 'port'
        for k, zf in enumerate(zfs):
            zc = l * zf
            yc = h * 0.012
            fxr = sf.carapace_flank_x(stations, zc, yc)
            hw.radiator_vane(parts, 'frt.rad.%s.%d' % (stag, k), hull_mat,
                             (side * fxr, yc, zc),
                             b * 0.040, l * 0.052, thick=0.18, sweep=0.42,
                             detail=detail, side=side)

    # ── 11. Three pairs of swept ventral airfoil pylons (outline-breaker) ─
    for side in (1.0, -1.0):
        stag = 'stbd' if side > 0.0 else 'port'
        for k, zf in enumerate((-0.165, -0.024, 0.118)):
            zr = l * zf
            yr = h * -0.072
            xr = sf.carapace_flank_x(stations, zr, yr) * 0.58
            hw.ventral_pylon(parts, glow, 'frt.pylon.%s.%d' % (stag, k),
                             hull_mat, glow_mat,
                             (side * xr, yr, zr),
                             (side * (xr + b * 0.048), h * -0.245,
                              zr + l * 0.052),
                             l * 0.155, 0.32, detail=detail)

    # ── 12. Deep recessed gold-colonnaded cold-turquoise galleries ───────
    for side in (1.0, -1.0):
        stag = 'stbd' if side > 0.0 else 'port'
        sh.carapace_gallery(parts, glow, 'frt.gallery.a.%s' % stag,
                            hull_mat, glow_mat, stations,
                            l * -0.230, l * 0.038, h * -0.060, h * 0.024,
                            side=side, depth=0.42, detail=detail,
                            panes=26, gold_ribs=True)

    # ── 13. Continuous sculpted ivory ventral keel ───────────────────────
    sh.carapace_keel(parts, 'frt.keel.fwd', hull_mat, stations,
                     l * -0.440, l * -0.255, detail=detail,
                     half_w=0.16, proud=0.18, bury=0.35,
                     role=kit.ROLE_ARMOUR)
    sh.carapace_keel(parts, 'frt.keel.aft', hull_mat, stations,
                     l * 0.275, l * 0.425, detail=detail,
                     half_w=0.14, proud=0.16, bury=0.35,
                     role=kit.ROLE_ARMOUR)

    if detail < 2:
        return

    # ── 14. Flowing sculpted arched dorsal carapace scales (trimmed!) ────
    # Clean monumental overlapping ceramic scales replacing 99k-vert micro boxes.
    sh.carapace_scales(parts, 'frt.scales.mid', hull_mat, stations,
                       z_seam_bow + 0.65, z_seam_mid - 0.65, detail=detail,
                       courses=11, count=24, proud=0.12, bury=0.36,
                       ang_lo=0.23, stagger=True, shingle_step=0.022)
    sh.carapace_scales(parts, 'frt.scales.stern', hull_mat, stations,
                       z_seam_mid + 0.65, z_transom - 1.40, detail=detail,
                       courses=8, count=11, proud=0.11, bury=0.36,
                       ang_lo=0.20, stagger=True, shingle_step=0.020)
    if detail >= 3:
        # Raised ceremonial dorsal spine scale mantle
        sh.carapace_scales(parts, 'frt.scales.spine', hull_mat, stations,
                           l * -0.180, l * 0.165, detail=detail,
                           courses=5, count=15, proud=0.28, bury=0.36,
                           ang_lo=0.34, stagger=True, shingle_step=0.06)

    # ── 15. Full-length sculpted old-gold chine hairlines ────────────────
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        sh.carapace_chine_line(parts, 'frt.chine.%s' % tag, hull_mat, stations,
                               l * -0.40, l * 0.41, side=side,
                               ang=0.14 * math.pi, proud=0.08, thick=0.08,
                               detail=detail, n_pts=24)

    # ── 16. Closed hairline aperture seams (hidden threats) ──────────────
    for side, zf, tag in ((1.0, -0.215, 'a.stbd'), (1.0, -0.090, 'b.stbd'),
                          (-1.0, -0.160, 'a.port'), (-1.0, 0.020, 'b.port')):
        zc = l * zf
        yc = h * -0.025
        xc = sf.carapace_flank_x(stations, zc, yc)
        sh.aperture_seam(parts, glow, 'frt.seam.%s' % tag, hull_mat, glow_mat,
                         (side * xc, yc, zc), l * 0.036,
                         axis='z', open=0.0, detail=detail)

    # ── 17. Stern recessed gallery B + bow marker runs (detail 3) ────────
    if detail >= 3:
        for side in (1.0, -1.0):
            stag = 'stbd' if side > 0.0 else 'port'
            sh.carapace_gallery(parts, glow, 'frt.gallery.b.%s' % stag,
                                hull_mat, glow_mat, stations,
                                l * 0.220, l * 0.395, h * -0.045, h * 0.022,
                                side=side, depth=0.38, detail=detail,
                                panes=14, gold_ribs=True)
            hw.marker_run(parts, glow, 'frt.mark.%s' % stag, hull_mat, glow_mat,
                          l * -0.220, l * 0.180, h * 0.088,
                          sf.surf_carapace_flank(stations, h * 0.088),
                          side=side, spacing=sf.LAMP_SPACING * 2.0,
                          detail=detail)

    # ── 18. Ornate ceremonial dorsal gold spire crowns & pavilion dome ───
    if detail >= 2:
        rot_z = l * 0.155
        hw.observation_rotunda(parts, glow, 'frt.pavilion', hull_mat, glow_mat,
                               (0.0, sf.carapace_top_y(stations, rot_z, 0.0), rot_z),
                               2.20, 1.45, detail=detail, tail_len=4.60)
    if detail >= 3:
        for zf, mhgt, cnt, tag in ((-0.200, 2.20, 5, 'fore'),
                                   ( 0.020, 1.75, 4, 'mid')):
            zc = l * zf
            hw.mast_cluster(parts, glow, 'frt.mast.%s' % tag, hull_mat, glow_mat,
                            (0.0, sf.carapace_top_y(stations, zc, 0.0), zc),
                            mhgt, count=cnt, detail=detail)
