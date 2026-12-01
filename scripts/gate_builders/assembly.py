"""The Assembly Jump Gate — ancient circular ring encrusted with recursive copied
foundry modules, probe-sphere clusters, terracotta copy-error plates, antenna
forests, and a sprawling recursive industrial base plaza with teal aperture.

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
    """Recursive Assembly probe-sphere cluster bud (signature cracked sphere motif)."""
    cx, cy, cz = center
    gk.sphere(parts, f'{name}-main', center, radius, hmat, color=CHALK,
              u_segs=12 if detail >= 2 else 8, v_rings=8 if detail >= 2 else 5)
    gk.box(parts, f'{name}-collar', center, (radius * 2.15, radius * 0.45, radius * 2.15),
           hmat, color=SLATE_DK, bevel=0.06 if detail >= 2 else 0.0)
    if detail >= 2:
        gk.sphere(glow_parts, f'{name}-eye', (cx, cy, cz + radius * 0.92), radius * 0.28,
                  gmat, color=TEAL_GL, role='emissive', u_segs=8, v_rings=5)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    rand = gk.rng(8088)
    segs = 48 if detail >= 3 else (32 if detail >= 2 else 20)
    bev = 0.28 if detail >= 2 else 0.0

    # =========================================================================
    # 1. ANCIENT FAT WHEEL CORE ENCRUSTED WITH RECURSIVE FOUNDRY CELLS
    # =========================================================================
    gk.bore_ring(hull, 'wheel-core', 29.8, 37.6, 12.2, hmat, color=ASH, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'wheel-lip-f', 29.0, 32.2, 3.0, hmat, color=SLATE_DK, z=5.4, segs=segs, bevel=0.18 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'wheel-lip-b', 29.0, 32.2, 3.0, hmat, color=SLATE_DK, z=-5.4, segs=segs, bevel=0.18 if detail >= 2 else 0.0)

    # Recursive copied foundry cells bristling asymmetrically all around the wheel!
    n_cells = 28 if detail >= 2 else 14
    for i in range(n_cells):
        th = (2.0 * math.pi) * (i / float(n_cells))
        # Denser, larger recursive outgrowth on upper-left quadrant (matches concept plate!)
        bias = 1.0 + 0.45 * max(0.0, math.cos(th - 2.3))
        r_cell = 38.2 + rand() * 3.8 * bias
        w_rad = (3.4 + rand() * 3.6) * bias
        w_tan = 2.6 + rand() * 2.8
        d_z = 5.5 + rand() * 6.0
        z_off = (rand() - 0.5) * 3.2
        # Occasional orange/terracotta copy-error plate!
        col = RUST_ERR if (i % 7 == 2) else (CHALK if i % 3 == 0 else (ASH if i % 3 == 1 else SLATE_DK))
        gk.radial_block(hull, f'rec-cell-{i}', r_cell, th, z_off, w_rad, w_tan, d_z,
                        hmat, color=col, bevel=0.12 if detail >= 2 else 0.0)
        # Second-generation smaller copied sub-cell perched atop the first
        if detail >= 2 and (i % 2 == 0):
            r2 = r_cell + w_rad * 0.55 + 1.2
            if r2 < 52.0:
                gk.radial_block(hull, f'rec-sub-{i}', r2, th + 0.04, z_off * 0.6,
                                w_rad * 0.52, w_tan * 0.62, d_z * 0.58,
                                hmat, color=CHALK if col != CHALK else SLATE_DK,
                                bevel=0.08 if detail >= 3 else 0.0)
        # Protruding recursive antenna spikes & probe buds around the upper rim
        if detail >= 2 and i % 3 == 0:
            c, s = math.cos(th), math.sin(th)
            r_tip = min(54.5, r_cell + w_rad * 0.5 + 5.8 * bias)
            gk.strut(hull, f'ant-rod-{i}',
                     ((r_cell + 1.0) * c, (r_cell + 1.0) * s, z_off),
                     (r_tip * c, r_tip * s, z_off),
                     0.55, hmat, color=SLATE_DK, sides=5)
            gk.sphere(glow, f'ant-tip-{i}', (r_tip * c, r_tip * s, z_off),
                      0.65, gmat, color=AMBER_GL if i % 6 == 0 else TEAL_GL,
                      role='emissive', u_segs=6, v_rings=4)

    # Iconic clustered probe-sphere colonies budded onto the flanks
    bud_spots = [
        (-43.5, 22.0, 2.8, 3.6),
        (-47.0, 12.5, -2.5, 3.0),
        (-45.0, -4.0, 3.4, 3.2),
        (43.5, 18.0, -2.4, 3.3),
        (46.5, 6.0, 3.0, 2.8),
        (16.0, 44.0, 1.5, 3.1),
        (-18.0, 43.0, -2.0, 3.4),
    ]
    for bi, (bx, by, bz, br) in enumerate(bud_spots):
        _probe_cluster(hull, glow, f'probe-bud-{bi}', (bx, by, bz), br, hmat, gmat, detail=detail)
        # Connect each bud solidly to the wheel core
        ang = math.atan2(by, bx)
        gk.strut(hull, f'bud-stem-{bi}', (35.0 * math.cos(ang), 35.0 * math.sin(ang), 0.0),
                 (bx, by, bz), 1.4, hmat, color=SLATE_DK, sides=6)

    # =========================================================================
    # 2. SPRAWLING RECURSIVE FACTORY PLAZA & ANTENNA FOREST BASE (bottom!)
    # =========================================================================
    gk.box(hull, 'factory-base', (0.0, -39.5, 0.0), (88.0, 4.8, 22.0),
           hmat, color=SLATE_DK, bevel=0.28 if detail >= 2 else 0.0)
    gk.box(hull, 'factory-deck', (0.0, -36.2, 0.8), (74.0, 2.8, 17.5),
           hmat, color=ASH, bevel=0.22 if detail >= 2 else 0.0)
    gk.box(hull, 'factory-err-pad', (18.0, -34.2, 4.0), (14.0, 2.4, 8.0),
           hmat, color=RUST_ERR, bevel=0.14 if detail >= 2 else 0.0)

    # Recursive stacked foundry towers & antenna spires rising from the outer plaza wings
    tower_xs = (-41.5, -35.0, -29.0, 29.0, 35.5, 42.0)
    for ti, tx in enumerate(tower_xs):
        th_h = 8.0 + (ti % 3) * 3.8
        gk.box(hull, f'f-tower-{ti}', (tx, -35.0 + th_h * 0.5, -2.5 + (ti % 2) * 5.0),
               (5.0, th_h, 5.2), hmat, color=CHALK if ti % 2 == 0 else ASH,
               bevel=0.14 if detail >= 2 else 0.0)
        gk.spire_up(hull, glow, f'f-spire-{ti}', (tx, -35.0 + th_h, -2.5 + (ti % 2) * 5.0),
                    7.2, 0.95, hmat, gmat, SLATE_DK, CHALK, TEAL_GL, detail=detail)

    gk.window_strip(glow, 'factory-lights-f', (-38.0, -37.2, 11.2), (38.0, -37.2, 11.2),
                    15 if detail >= 2 else 8, (1.2, 0.55, 0.35), gmat, TEAL_GL)
    gk.window_strip(glow, 'factory-lights-b', (-38.0, -37.2, -11.2), (38.0, -37.2, -11.2),
                    13 if detail >= 2 else 7, (1.2, 0.55, 0.35), gmat, AMBER_GL)

    # =========================================================================
    # 3. ROTATING RECURSIVE SHUTTER & OPAQUE-TEAL GLOWING APERTURE RIM
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'asm-shutter', 29.0, 14,
                     hmat, gmat, SLATE_DK, TEAL_GL, z=-1.0,
                     vane_len=2.5, vane_w=1.6, vane_d=1.8, detail=detail)
    gk.energy_torus(field, 'asm-teal-f', 28.4, 0.95, fmat, color=TEAL_GL,
                    loc=(0, 0, 1.8), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'asm-teal-b', 27.6, 0.80, fmat, color=CYAN_GL,
                    loc=(0, 0, -2.4), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (0.0, 50.0, 0.0)}
