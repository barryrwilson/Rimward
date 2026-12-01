"""Gilded Chain Jump Gate — sleek standing black-ceramic oval arch framed in
brushed gold and ivory fluted classical pilasters, flanked by sweeping luxury
inspection salons, causeways, and a pale turquoise-white glowing aperture.

Reference: docs/FactionExamples/05-gilded-chain-jump-gate.png
"""
import math
import gate_kit as gk

OBSIDIAN   = '#1C1D22'
CERAMIC    = '#2B2D35'
IVORY      = '#DDD6C5'
CREAM_SH   = '#BFB6A2'
GOLD       = '#C9A24B'
GOLD_BRT   = '#E4C26E'
TURQ_GL    = '#8EF7EC'
WHITE_GL   = '#EEFFFD'
GLAZE_TQ   = '#55C8C0'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, zmat, fmat = mats['hull'], mats['emissive'], mats['glaze'], mats['field']

    segs = 56 if detail >= 3 else (36 if detail >= 2 else 22)
    bev = 0.35 if detail >= 2 else 0.0

    # =========================================================================
    # 1. STANDING BLACK-CERAMIC OVAL ARCH (iconic tall egg-oval Gilded silhouette!)
    #    rx_in = 24.5, ry_in = 34.0 -> tall dramatic vertical oval!
    # =========================================================================
    # Primary ribbed obsidian/black-ceramic oval arch
    gk.oval_bore_ring(hull, 'oval-obsidian', 25.0, 34.5, 9.2, 12.4, hmat,
                      color=OBSIDIAN, z=0.0, segs=segs, bevel=bev)
    # Recessed inner ivory & brushed-gold arch liner
    gk.oval_bore_ring(hull, 'oval-ivory-f', 24.4, 33.8, 2.4, 3.0, hmat,
                      color=IVORY, z=5.2, segs=segs, bevel=0.18 if detail >= 2 else 0.0)
    gk.oval_bore_ring(hull, 'oval-ivory-b', 24.4, 33.8, 2.4, 3.0, hmat,
                      color=IVORY, z=-5.2, segs=segs, bevel=0.18 if detail >= 2 else 0.0)
    # Brushed-gold outer crest fillet framing the obsidian dome
    gk.oval_bore_ring(hull, 'oval-gold-crest', 33.6, 43.1, 1.8, 5.2, hmat,
                      color=GOLD, z=0.0, segs=segs, bevel=0.15 if detail >= 2 else 0.0)

    # Fluted sculptural gold ribs wrapping over the upper obsidian arch
    n_ribs = 18 if detail >= 2 else 10
    for i in range(n_ribs):
        th = (2.0 * math.pi) * (i / float(n_ribs))
        rx = 29.8 * math.cos(th)
        ry = 39.2 * math.sin(th)
        # Tangent normal angle for the ellipse
        ang = math.atan2(ry / 39.2, rx / 29.8)
        gk.box(hull, f'oval-rib-{i}', (rx, ry, 0.0), (9.6, 1.15, 13.0),
               hmat, color=GOLD if i % 2 == 0 else CERAMIC,
               bevel=0.10 if detail >= 2 else 0.0, rot_z=ang)

    # Crown gilded finial crest at top of oval
    gk.box(hull, 'crown-plinth', (0.0, 45.2, 0.0), (14.0, 4.4, 9.6),
           hmat, color=IVORY, bevel=0.25 if detail >= 2 else 0.0)
    gk.box(hull, 'crown-gold', (0.0, 48.2, 0.0), (8.5, 3.0, 6.2),
           hmat, color=GOLD_BRT, bevel=0.20 if detail >= 2 else 0.0)
    gk.spire_up(hull, glow, 'crown-finial', (0.0, 49.5, 0.0),
                6.5, 1.2, hmat, gmat, IVORY, GOLD, WHITE_GL, detail=detail)

    # =========================================================================
    # 2. SYMMETRICAL FLANKING IVORY & GOLD INSPECTION SALONS + COLONNADE WINGS
    # =========================================================================
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        # Classical fluted vertical pilaster tower hugging the lower flanks of the oval
        px = side * 35.5
        gk.box(hull, f'pilaster-core-{tag}', (px, -16.0, 0.0), (10.5, 36.0, 14.0),
               hmat, color=IVORY, bevel=0.30 if detail >= 2 else 0.0)
        gk.box(hull, f'pilaster-gold-{tag}', (px, -16.0, 0.0), (11.2, 32.0, 5.2),
               hmat, color=GOLD, bevel=0.18 if detail >= 2 else 0.0)
        gk.box(hull, f'pilaster-cap-{tag}', (px, 3.5, 0.0), (12.2, 4.2, 15.2),
               hmat, color=GOLD_BRT, bevel=0.22 if detail >= 2 else 0.0)
        gk.dome_y(hull, f'pilaster-dome-{tag}', (px, 5.6, 0.0), 4.6, 4.8,
                  hmat, color=OBSIDIAN, u_segs=16 if detail >= 2 else 10, v_rings=6 if detail >= 2 else 4)

        # Sweeping outer grand gallery wing (reaching to |x| = 55!)
        wx = side * 47.0
        gk.box(hull, f'salon-wing-{tag}', (wx, -21.5, 0.0), (16.0, 22.0, 12.2),
               hmat, color=IVORY, bevel=0.28 if detail >= 2 else 0.0)
        gk.box(hull, f'salon-recess-{tag}', (wx, -21.5, 0.0), (13.0, 14.0, 13.0),
               hmat, color=OBSIDIAN, bevel=0.16 if detail >= 2 else 0.0)
        gk.box(hull, f'salon-cornice-{tag}', (wx, -9.8, 0.0), (17.5, 2.8, 13.6),
               hmat, color=GOLD, bevel=0.16 if detail >= 2 else 0.0)
        # Tall vertical turquoise-lit auction gallery windows on front & rear
        for sz in (6.6, -6.6):
            gk.box(glaze, f'salon-glass-{tag}-{int(sz)}', (wx, -21.5, sz), (10.5, 10.5, 0.45),
                   zmat, color=GLAZE_TQ, role='glaze')
            if detail >= 2:
                for wi in range(4):
                    col_x = wx - 4.2 + wi * 2.8
                    gk.box(hull, f'colonnade-{tag}-{int(sz)}-{wi}', (col_x, -21.5, sz + (0.35 if sz > 0 else -0.35)),
                           (0.65, 11.4, 0.7), hmat, color=GOLD)
                    gk.box(glow, f'salon-glow-{tag}-{int(sz)}-{wi}', (col_x + 1.1, -21.5, sz + (0.2 if sz > 0 else -0.2)),
                           (0.55, 9.2, 0.3), gmat, color=TURQ_GL, role='emissive')

        # Forward ceremonial arrival causeway promenade projecting along +Z
        gk.box(hull, f'causeway-{tag}', (side * 22.5, -36.0, 5.5), (12.5, 4.4, 19.0),
               hmat, color=IVORY, bevel=0.22 if detail >= 2 else 0.0)
        gk.box(hull, f'causeway-trim-{tag}', (side * 22.5, -33.4, 5.5), (13.2, 1.1, 19.6),
               hmat, color=GOLD, bevel=0.08 if detail >= 2 else 0.0)
        # Ceremonial turquoise runway strips along the causeway
        gk.window_strip(glow, f'causeway-lights-{tag}',
                        (side * 22.5, -32.7, -2.5), (side * 22.5, -32.7, 14.5),
                        7 if detail >= 2 else 4, (0.95, 0.4, 1.4), gmat, WHITE_GL)

    # Lower monumental gilded bridge slab joining the twin causeways under the oval
    gk.box(hull, 'base-plinth', (0.0, -39.5, 0.0), (96.0, 5.2, 15.0),
           hmat, color=CREAM_SH, bevel=0.30 if detail >= 2 else 0.0)
    gk.box(hull, 'base-gold-band', (0.0, -37.2, 0.0), (97.0, 1.4, 15.6),
           hmat, color=GOLD, bevel=0.10 if detail >= 2 else 0.0)
    gk.window_strip(glow, 'base-lamps-f', (-44.0, -39.5, 7.8), (44.0, -39.5, 7.8),
                    15 if detail >= 2 else 8, (1.4, 0.55, 0.35), gmat, TURQ_GL)

    # =========================================================================
    # 3. ROTATING GILDED SHUTTER & PALE TURQUOISE-WHITE LENS APERTURE
    # =========================================================================
    # Subtle circular inner gimbal track inside the oval (r = 24.4 -> clears >= 23.8)
    gk.shutter_vanes(sh_hull, sh_glow, 'gilded-shutter', 24.6, 16,
                     hmat, gmat, GOLD, WHITE_GL, z=-1.2,
                     vane_len=1.8, vane_w=1.2, vane_d=1.4, detail=detail)
    # Pale turquoise-white glowing lens rim following the oval aperture
    gk.oval_bore_ring(glow, 'oval-lens-glow-f', 23.8, 33.2, 0.85, 1.2, gmat,
                      color=TURQ_GL, role='emissive', z=3.6, segs=segs, bevel=0.0)
    gk.oval_bore_ring(glow, 'oval-lens-glow-b', 23.8, 33.2, 0.85, 1.2, gmat,
                      color=WHITE_GL, role='emissive', z=-3.6, segs=segs, bevel=0.0)
    gk.oval_bore_ring(field, 'oval-field-rim', 22.8, 32.2, 1.6, 2.2, fmat,
                      color=TURQ_GL, role='field', z=0.0, segs=segs, bevel=0.0)

    return {'beacon_pos': (0.0, 55.5, 0.0)}
