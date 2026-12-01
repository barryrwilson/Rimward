"""The Assembly Jump Gate — ancient skeletal twin-rail wheel encrusted with
intricate recursive copied foundry micro-modules, refined probe-sphere colonies,
needle-thin antenna forests, terracotta copy-error plates, and a thin plaza.

Reference: docs/FactionExamples/08-assembly-jump-gate.png
"""
import math
import gate_kit as gk

CHALK      = '#C2C4BF'
ASH        = '#8D918C'
SLATE_DK   = '#4A4E4C'
RUST_ERR   = '#C7653A'
TEAL_GL    = '#62F2E8'
CYAN_GL    = '#A8FFF8'
AMBER_GL   = '#FFAE52'


def _probe_cluster(parts, glow_parts, name, center, radius, hmat, gmat, detail=3):
    """Refined recursive Assembly probe-sphere cluster bud."""
    cx, cy, cz = center
    gk.sphere(parts, f'{name}-main', center, radius, hmat, color=CHALK,
              u_segs=12 if detail >= 2 else 8, v_rings=8 if detail >= 2 else 5)
    gk.box(parts, f'{name}-collar', center, (radius * 2.15, radius * 0.28, radius * 2.15),
           hmat, color=SLATE_DK, bevel=0.03 if detail >= 2 else 0.0)
    if detail >= 2:
        gk.sphere(glow_parts, f'{name}-eye', (cx, cy, cz + radius * 0.94), radius * 0.22,
                  gmat, color=TEAL_GL, role='emissive', u_segs=8, v_rings=5)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    rand = gk.rng(8088)
    segs = 52 if detail >= 3 else (32 if detail >= 2 else 20)
    bev = 0.10 if detail >= 2 else 0.0

    # =========================================================================
    # 1. SLENDER TWIN-RAIL WHEEL CORE ENCRUSTED WITH RECURSIVE FOUNDRY CELLS
    # =========================================================================
    gk.bore_ring(hull, 'wheel-inner', 29.8, 32.0, 4.8, hmat, color=ASH, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'wheel-lip-f', 29.2, 30.8, 1.3, hmat, color=SLATE_DK, z=2.2, segs=segs, bevel=0.06 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'wheel-lip-b', 29.2, 30.8, 1.3, hmat, color=SLATE_DK, z=-2.2, segs=segs, bevel=0.06 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'wheel-outer', 34.0, 35.6, 3.6, hmat, color=CHALK, z=0.0, segs=segs, bevel=bev)
    gk.open_truss_ring(hull, 'wheel-truss', 31.8, 34.2, 2.2, 28, 0.16,
                       hmat, color=SLATE_DK, detail=detail)

    # Recursive copied micro-foundry cells bristling asymmetrically around the wheel!
    n_cells = 36 if detail >= 2 else 16
    for i in range(n_cells):
        th = (2.0 * math.pi) * (i / float(n_cells))
        bias = 1.0 + 0.55 * max(0.0, math.cos(th - 2.3))
        r_cell = 36.0 + rand() * 3.2 * bias
        w_rad = (1.8 + rand() * 2.4) * bias
        w_tan = 1.2 + rand() * 1.5
        d_z = 2.4 + rand() * 2.8
        z_off = (rand() - 0.5) * 1.8
        col = RUST_ERR if (i % 7 == 2) else (CHALK if i % 3 == 0 else (ASH if i % 3 == 1 else SLATE_DK))
        gk.radial_block(hull, f'rec-cell-{i}', r_cell, th, z_off, w_rad, w_tan, d_z,
                        hmat, color=col, bevel=0.05 if detail >= 2 else 0.0)
        # Second-generation smaller copied sub-cell perched atop the first
        if detail >= 2 and (i % 2 == 0):
            r2 = r_cell + w_rad * 0.55 + 0.8
            if r2 < 52.0:
                gk.radial_block(hull, f'rec-sub-{i}', r2, th + 0.03, z_off * 0.6,
                                w_rad * 0.50, w_tan * 0.58, d_z * 0.55,
                                hmat, color=CHALK if col != CHALK else SLATE_DK,
                                bevel=0.04 if detail >= 3 else 0.0)
        # Needle-thin protruding recursive antenna rods & sensor tips (clear bottom plaza)
        if detail >= 2 and i % 2 == 0 and math.sin(th) > -0.68:
            c, s = math.cos(th), math.sin(th)
            r_tip = min(54.8, r_cell + w_rad * 0.5 + 7.2 * bias)
            gk.strut(hull, f'ant-rod-{i}',
                     ((r_cell + 0.5) * c, (r_cell + 0.5) * s, z_off),
                     (r_tip * c, r_tip * s, z_off),
                     0.18, hmat, color=SLATE_DK, sides=4)
            gk.sphere(glow, f'ant-tip-{i}', (r_tip * c, r_tip * s, z_off),
                      0.28, gmat, color=AMBER_GL if i % 6 == 0 else TEAL_GL,
                      role='emissive', u_segs=6, v_rings=4)

    # Refined clustered probe-sphere colonies budded onto slender truss stems
    bud_spots = [
        (-42.5, 22.0, 1.8, 2.2),
        (-46.8, 12.0, -1.6, 1.8),
        (-44.0, -4.5, 2.2, 1.9),
        (42.5, 18.0, -1.5, 2.0),
        (46.0, 6.0, 1.8, 1.7),
        (16.0, 43.5, 1.2, 1.9),
        (-18.0, 42.5, -1.4, 2.1),
    ]
    for bi, (bx, by, bz, br) in enumerate(bud_spots):
        _probe_cluster(hull, glow, f'probe-bud-{bi}', (bx, by, bz), br, hmat, gmat, detail=detail)
        ang = math.atan2(by, bx)
        gk.strut(hull, f'bud-stem-{bi}', (34.8 * math.cos(ang), 34.8 * math.sin(ang), 0.0),
                 (bx, by, bz), 0.45, hmat, color=SLATE_DK, sides=5)

    # =========================================================================
    # 2. THIN CANTILEVERED RECURSIVE FACTORY PLAZA & ANTENNA FOREST BASE
    # =========================================================================
    gk.box(hull, 'factory-base', (0.0, -37.2, 0.0), (86.0, 1.7, 14.0),
           hmat, color=SLATE_DK, bevel=0.09 if detail >= 2 else 0.0)
    gk.box(hull, 'factory-deck', (0.0, -35.8, 0.5), (72.0, 1.1, 11.2),
           hmat, color=ASH, bevel=0.07 if detail >= 2 else 0.0)
    gk.box(hull, 'factory-err-pad', (18.0, -34.8, 2.8), (12.0, 0.9, 5.4),
           hmat, color=RUST_ERR, bevel=0.05 if detail >= 2 else 0.0)

    # Slender recursive foundry towers & needle antenna spires rising from plaza wings
    tower_xs = (-41.5, -36.0, -30.5, -25.0, 25.0, 30.5, 36.0, 41.5)
    for ti, tx in enumerate(tower_xs):
        th_h = 7.5 + (ti % 3) * 3.5
        tz = -1.8 + (ti % 2) * 3.6
        gk.box(hull, f'f-tower-{ti}', (tx, -35.2 + th_h * 0.5, tz),
               (2.4, th_h, 2.5), hmat, color=CHALK if ti % 2 == 0 else ASH,
               bevel=0.05 if detail >= 2 else 0.0)
        gk.spire_up(hull, glow, f'f-spire-{ti}', (tx, -35.2 + th_h, tz),
                    8.5, 0.65, hmat, gmat, SLATE_DK, CHALK, TEAL_GL, detail=detail)

    gk.window_strip(glow, 'factory-lights-f', (-40.0, -36.8, 7.2), (40.0, -36.8, 7.2),
                    24 if detail >= 2 else 10, (0.50, 0.22, 0.16), gmat, TEAL_GL)
    gk.window_strip(glow, 'factory-lights-b', (-40.0, -36.8, -7.2), (40.0, -36.8, -7.2),
                    24 if detail >= 2 else 10, (0.50, 0.22, 0.16), gmat, AMBER_GL)

    # =========================================================================
    # 3. PRECISION SHUTTER & RAZOR-CRISP TEAL GLOWING APERTURE RIM
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'asm-shutter', 29.0, 16,
                     hmat, gmat, SLATE_DK, TEAL_GL, z=-0.6,
                     vane_len=1.6, vane_w=0.62, vane_d=0.68, detail=detail)
    gk.energy_torus(field, 'asm-teal-f', 28.6, 0.28, fmat, color=TEAL_GL,
                    loc=(0, 0, 1.0), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'asm-teal-b', 28.0, 0.22, fmat, color=CYAN_GL,
                    loc=(0, 0, -1.4), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (0.0, 50.0, 0.0)}
