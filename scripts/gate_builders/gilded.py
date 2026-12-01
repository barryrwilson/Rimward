"""Gilded Chain Jump Gate — razor-sleek standing black-ceramic oval arch framed
in brushed gold and ivory fluted classical colonnade piers, sweeping luxury
inspection galleries, slender arrival causeways, and a turquoise-white rim.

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
    sh_field = buckets['shutter_field']
    hmat, gmat, zmat, fmat = mats['hull'], mats['emissive'], mats['glaze'], mats['field']

    segs = 60 if detail >= 3 else (36 if detail >= 2 else 22)
    bev = 0.11 if detail >= 2 else 0.0

    # =========================================================================
    # 1. SLENDER STANDING BLACK-CERAMIC OVAL ARCH (iconic tall Gilded oval!)
    #    rx_in = 25.0, ry_in = 34.5 -> tall dramatic vertical oval!
    # =========================================================================
    # Sleek ribbed obsidian/black-ceramic oval arch (60% thinner than before!)
    gk.oval_bore_ring(hull, 'oval-obsidian', 25.0, 34.5, 3.8, 5.4, hmat,
                      color=OBSIDIAN, z=0.0, segs=segs, bevel=bev)
    # Recessed delicate inner ivory & brushed-gold arch liners
    gk.oval_bore_ring(hull, 'oval-ivory-f', 24.6, 34.1, 1.0, 1.3, hmat,
                      color=IVORY, z=2.3, segs=segs, bevel=0.06 if detail >= 2 else 0.0)
    gk.oval_bore_ring(hull, 'oval-ivory-b', 24.6, 34.1, 1.0, 1.3, hmat,
                      color=IVORY, z=-2.3, segs=segs, bevel=0.06 if detail >= 2 else 0.0)
    # Razor-crisp brushed-gold outer crest fillet framing the obsidian arch
    gk.oval_bore_ring(hull, 'oval-gold-crest', 28.6, 38.1, 0.85, 2.2, hmat,
                      color=GOLD, z=0.0, segs=segs, bevel=0.05 if detail >= 2 else 0.0)

    # 24 fine fluted sculptural gold ribs wrapping over the obsidian arch
    n_ribs = 24 if detail >= 2 else 12
    for i in range(n_ribs):
        th = (2.0 * math.pi) * (i / float(n_ribs))
        rx = 27.1 * math.cos(th)
        ry = 36.6 * math.sin(th)
        ang = math.atan2(ry / 36.6, rx / 27.1)
        gk.box(hull, f'oval-rib-{i}', (rx, ry, 0.0), (4.4, 0.44, 5.8),
               hmat, color=GOLD if i % 2 == 0 else CERAMIC,
               bevel=0.04 if detail >= 2 else 0.0, rot_z=ang)

    # Graceful crown gilded finial crest at top of oval
    gk.box(hull, 'crown-plinth', (0.0, 39.8, 0.0), (9.5, 2.0, 4.8),
           hmat, color=IVORY, bevel=0.08 if detail >= 2 else 0.0)
    gk.box(hull, 'crown-gold', (0.0, 41.5, 0.0), (5.8, 1.4, 3.2),
           hmat, color=GOLD_BRT, bevel=0.06 if detail >= 2 else 0.0)
    gk.spire_up(hull, glow, 'crown-finial', (0.0, 42.2, 0.0),
                12.5, 1.05, hmat, gmat, IVORY, GOLD, WHITE_GL, detail=detail)

    # =========================================================================
    # 2. SYMMETRICAL FLANKING IVORY & GOLD COLONNADE PIERS + INSPECTION SALONS
    # =========================================================================
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        # Tall slender classical fluted pilaster pier hugging the oval flanks
        px = side * 31.8
        gk.box(hull, f'pilaster-core-{tag}', (px, -17.0, 0.0), (5.4, 34.0, 6.4),
               hmat, color=IVORY, bevel=0.09 if detail >= 2 else 0.0)
        gk.box(hull, f'pilaster-gold-{tag}', (px, -17.0, 0.0), (5.8, 31.0, 2.2),
               hmat, color=GOLD, bevel=0.06 if detail >= 2 else 0.0)
        gk.box(hull, f'pilaster-cap-{tag}', (px, 0.8, 0.0), (6.6, 1.8, 7.2),
               hmat, color=GOLD_BRT, bevel=0.07 if detail >= 2 else 0.0)
        gk.dome_y(hull, f'pilaster-dome-{tag}', (px, 1.7, 0.0), 2.5, 3.2,
                  hmat, color=OBSIDIAN, u_segs=16 if detail >= 2 else 10, v_rings=6 if detail >= 2 else 4)
        # Slender finial spire atop each pilaster cupola
        gk.spire_up(hull, glow, f'pilaster-spire-{tag}', (px, 4.7, 0.0),
                    7.5, 0.55, hmat, gmat, GOLD, GOLD_BRT, WHITE_GL, detail=detail)

        # Sweeping sleek outer grand gallery wing (reaching to |x| = 54.5!)
        wx = side * 44.5
        gk.box(hull, f'salon-wing-{tag}', (wx, -23.5, 0.0), (19.5, 16.5, 5.8),
               hmat, color=IVORY, bevel=0.09 if detail >= 2 else 0.0)
        gk.box(hull, f'salon-recess-{tag}', (wx, -23.5, 0.0), (16.5, 11.2, 6.2),
               hmat, color=OBSIDIAN, bevel=0.06 if detail >= 2 else 0.0)
        gk.box(hull, f'salon-cornice-{tag}', (wx, -14.7, 0.0), (20.8, 1.2, 6.8),
               hmat, color=GOLD, bevel=0.06 if detail >= 2 else 0.0)
        gk.box(hull, f'salon-base-{tag}', (wx, -32.2, 0.0), (20.4, 1.2, 6.6),
               hmat, color=CREAM_SH, bevel=0.06 if detail >= 2 else 0.0)
        # Fine neoclassical colonnade bays on front & rear
        for sz in (3.2, -3.2):
            gk.box(glaze, f'salon-glass-{tag}-{int(sz*10)}', (wx, -23.5, sz), (14.5, 9.4, 0.22),
                   zmat, color=GLAZE_TQ, role='glaze')
            if detail >= 2:
                for wi in range(6):
                    col_x = wx - 6.5 + wi * 2.6
                    gk.box(hull, f'colonnade-{tag}-{int(sz*10)}-{wi}',
                           (col_x, -23.5, sz + (0.22 if sz > 0 else -0.22)),
                           (0.36, 10.2, 0.42), hmat, color=GOLD)
                    if wi < 5:
                        gk.box(glow, f'salon-glow-{tag}-{int(sz*10)}-{wi}',
                               (col_x + 1.3, -23.5, sz + (0.12 if sz > 0 else -0.12)),
                               (0.24, 8.4, 0.14), gmat, color=TURQ_GL, role='emissive')

        # Sleek forward ceremonial arrival causeway promenade projecting along +Z
        gk.box(hull, f'causeway-{tag}', (side * 22.0, -35.8, 5.2), (8.2, 1.6, 18.0),
               hmat, color=IVORY, bevel=0.07 if detail >= 2 else 0.0)
        gk.box(hull, f'causeway-trim-{tag}', (side * 22.0, -34.8, 5.2), (8.6, 0.45, 18.4),
               hmat, color=GOLD, bevel=0.04 if detail >= 2 else 0.0)
        # Fine ceremonial turquoise & white runway strips along the causeway
        gk.window_strip(glow, f'causeway-lights-{tag}',
                        (side * 22.0 - 2.6, -34.4, -2.5), (side * 22.0 - 2.6, -34.4, 13.8),
                        10 if detail >= 2 else 5, (0.28, 0.18, 0.85), gmat, WHITE_GL)
        gk.window_strip(glow, f'causeway-lights2-{tag}',
                        (side * 22.0 + 2.6, -34.4, -2.5), (side * 22.0 + 2.6, -34.4, 13.8),
                        10 if detail >= 2 else 5, (0.28, 0.18, 0.85), gmat, TURQ_GL)

    # Thin monumental gilded plinth bridge joining the twin causeways under the oval
    gk.box(hull, 'base-plinth', (0.0, -37.8, 0.0), (98.0, 1.9, 9.2),
           hmat, color=CREAM_SH, bevel=0.09 if detail >= 2 else 0.0)
    gk.box(hull, 'base-gold-band', (0.0, -36.7, 0.0), (99.0, 0.65, 9.6),
           hmat, color=GOLD, bevel=0.04 if detail >= 2 else 0.0)
    gk.window_strip(glow, 'base-lamps-f', (-46.0, -37.8, 4.8), (46.0, -37.8, 4.8),
                    28 if detail >= 2 else 12, (0.55, 0.22, 0.16), gmat, TURQ_GL)
    gk.window_strip(glow, 'base-lamps-b', (-46.0, -37.8, -4.8), (46.0, -37.8, -4.8),
                    28 if detail >= 2 else 12, (0.55, 0.22, 0.16), gmat, WHITE_GL)

    # =========================================================================
    # 3. ROTATING LUMINOUS APERTURE FILAMENTS & RAZOR-CRISP OVAL LENS RIM
    #    (No opaque circle cutting across the pure tall obsidian oval arch!)
    # =========================================================================
    for i in range(6):
        a0 = (2.0 * math.pi) * (i / 6.0) + 0.15
        a1 = (2.0 * math.pi) * ((i + 0.42) / 6.0)
        gk.energy_torus(sh_field, f'gilded-sh-arc-{i}', 23.6, 0.14, fmat,
                        color=TURQ_GL if i % 2 == 0 else WHITE_GL,
                        loc=(0, 0, 0.4 if i % 2 == 0 else -0.4),
                        major_segs=10, minor_segs=5, arc_start=a0, arc_end=a1)
        if detail >= 2:
            am = 0.5 * (a0 + a1)
            gk.sphere(sh_glow, f'gilded-mote-{i}', (23.6 * math.cos(am), 23.6 * math.sin(am), 0.0),
                      0.22, gmat, color=WHITE_GL, role='emissive', u_segs=6, v_rings=4)

    # Razor-crisp pale turquoise-white glowing lens filaments following the oval
    gk.oval_bore_ring(glow, 'oval-lens-glow-f', 24.2, 33.7, 0.34, 0.48, gmat,
                      color=TURQ_GL, role='emissive', z=1.8, segs=segs, bevel=0.0)
    gk.oval_bore_ring(glow, 'oval-lens-glow-b', 24.2, 33.7, 0.34, 0.48, gmat,
                      color=WHITE_GL, role='emissive', z=-1.8, segs=segs, bevel=0.0)
    gk.oval_bore_ring(field, 'oval-field-rim', 23.7, 33.2, 0.55, 0.85, fmat,
                      color=TURQ_GL, role='field', z=0.0, segs=segs, bevel=0.0)

    return {'beacon_pos': (0.0, 55.0, 0.0)}
