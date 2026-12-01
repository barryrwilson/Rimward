"""Veridian Combine Jump Gate — monumental hexagonal stepped collar on an
armored survey claim plaza with assay blocks, beacon pylons, and emerald throat.

Reference: docs/FactionExamples/01-veridian-combine-jump-gate.png
"""
import math
import gate_kit as gk

SLATE      = '#5E6866'
SLATE_DARK = '#39403F'
IVORY      = '#C6CEC9'
STEEL      = '#8A9491'
EMERALD    = '#2F8A64'
EMERALD_GL = '#5FF5B5'
WHITE_GL   = '#D8FFF0'
GLAZE_EM   = '#2A8A68'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, zmat, fmat = mats['hull'], mats['emissive'], mats['glaze'], mats['field']

    bev = 0.35 if detail >= 2 else 0.0

    # =========================================================================
    # 1. MONUMENTAL STEPPED HEXAGONAL COLLAR (iconic Veridian hex silhouette!)
    # =========================================================================
    # Primary heavy chamfered hexagonal collar (r_in=30.2 -> flat-to-flat clear >= 26.2)
    gk.hex_bore_ring(hull, 'hex-core', 30.8, 39.2, 11.6, hmat, color=IVORY, z=0.0, bevel=bev)
    # Recessed dark inner stepped throat rings inside the hexagon
    gk.hex_bore_ring(hull, 'hex-throat-f', 29.8, 32.8, 3.2, hmat, color=SLATE_DARK, z=4.6, bevel=0.2 if detail >= 2 else 0.0)
    gk.hex_bore_ring(hull, 'hex-throat-b', 29.8, 32.8, 3.2, hmat, color=SLATE_DARK, z=-4.6, bevel=0.2 if detail >= 2 else 0.0)
    # Heavy outer armor flanges on front & rear faces
    gk.hex_bore_ring(hull, 'hex-flange-f', 36.2, 41.4, 3.0, hmat, color=STEEL, z=4.8, bevel=bev)
    gk.hex_bore_ring(hull, 'hex-flange-b', 36.2, 41.4, 3.0, hmat, color=SLATE, z=-4.8, bevel=bev)
    # Emerald corporate livery band around mid-belly
    gk.hex_bore_ring(hull, 'hex-livery', 38.6, 40.4, 2.2, hmat, color=EMERALD, z=0.0, bevel=0.12 if detail >= 2 else 0.0)

    # Corner armored gusset bulkheads at all 6 hex vertices
    for k in range(6):
        th = k * (math.pi / 3.0)
        gk.radial_block(hull, f'hex-gusset-{k}', 39.4, th, 0.0, 5.2, 6.4, 12.8,
                        hmat, color=SLATE, bevel=0.24 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'hex-cap-{k}', 42.2, th, 0.0, 2.2, 4.2, 9.0,
                        hmat, color=IVORY, bevel=0.14 if detail >= 2 else 0.0)
        if detail >= 2:
            for sz in (5.6, -5.6):
                gk.radial_block(glow, f'hex-lamp-{k}-{int(sz)}', 40.2, th, sz,
                                1.2, 2.6, 0.5, gmat, color=EMERALD_GL, role='emissive')

    # Emerald inner bore chevron light channels along all 6 inner hex flats
    for k in range(6):
        th_mid = (k + 0.5) * (math.pi / 3.0)
        r_flat = 29.8 * math.cos(math.pi / 6.0) + 1.2
        gk.radial_block(glow, f'bore-strip-f-{k}', r_flat, th_mid, 2.4,
                        0.7, 16.0, 1.1, gmat, color=EMERALD_GL, role='emissive')
        gk.radial_block(glow, f'bore-strip-b-{k}', r_flat, th_mid, -2.4,
                        0.7, 16.0, 1.1, gmat, color=WHITE_GL, role='emissive')
        if detail >= 3:
            # Fine stepped emerald window louvers inside the throat
            for zi in (-4.0, 0.0, 4.0):
                gk.radial_block(glaze, f'bore-louver-{k}-{int(zi)}', r_flat + 0.5, th_mid, zi,
                                0.5, 13.0, 0.65, zmat, color=GLAZE_EM, role='glaze')

    # =========================================================================
    # 2. FLANKING PORT & STARBOARD ASSAY MACHINERY PODS
    # =========================================================================
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        sx = side * 44.5
        gk.box(hull, f'assay-pod-{tag}', (sx, 1.0, 0.0), (10.5, 17.0, 11.4),
               hmat, color=SLATE, bevel=0.30 if detail >= 2 else 0.0)
        gk.box(hull, f'assay-armor-{tag}', (sx + side * 2.2, 2.0, 0.0), (6.8, 12.0, 12.6),
               hmat, color=IVORY, bevel=0.22 if detail >= 2 else 0.0)
        gk.box(hull, f'assay-band-{tag}', (sx + side * 4.8, 2.0, 0.0), (2.0, 9.0, 6.0),
               hmat, color=EMERALD, bevel=0.10 if detail >= 2 else 0.0)
        # Glazed assay observation bays on front & back
        for sz in (6.1, -6.1):
            gk.box(glaze, f'assay-glaze-{tag}-{int(sz)}', (sx, 2.5, sz), (7.2, 6.0, 0.6),
                   zmat, color=GLAZE_EM, role='glaze')
            if detail >= 2:
                gk.window_strip(glow, f'assay-win-{tag}-{int(sz)}',
                                (sx - 2.6, 4.2, sz + (0.35 if sz > 0 else -0.35)),
                                (sx + 2.6, 4.2, sz + (0.35 if sz > 0 else -0.35)),
                                5, (0.75, 0.55, 0.35), gmat, EMERALD_GL)
        # Tall outer beacon pylon rising from each flank pod
        gk.spire_up(hull, glow, f'flank-spire-{tag}', (sx + side * 3.0, 9.5, 0.0),
                    13.5, 1.8, hmat, gmat, SLATE_DARK, STEEL, EMERALD_GL, detail=detail)

    # =========================================================================
    # 3. MONUMENTAL LOWER SURVEY CLAIM PLAZA & APPROACH DECK (concept art base!)
    # =========================================================================
    # Wide terraced horizontal claim platform anchoring the bottom of the hexagon
    gk.box(hull, 'plaza-main', (0.0, -39.2, 0.5), (84.0, 5.2, 24.0),
           hmat, color=SLATE_DARK, bevel=0.35 if detail >= 2 else 0.0)
    gk.box(hull, 'plaza-upper', (0.0, -35.8, 0.5), (68.0, 3.2, 19.0),
           hmat, color=IVORY, bevel=0.28 if detail >= 2 else 0.0)
    gk.box(hull, 'plaza-sub', (0.0, -43.2, 0.0), (62.0, 3.6, 16.0),
           hmat, color=SLATE, bevel=0.25 if detail >= 2 else 0.0)

    # Twin forward docking piers projecting toward the approach axis (+Z)
    for side in (-1, 1):
        px = side * 26.0
        gk.box(hull, f'pier-{side}', (px, -37.2, 9.2), (11.5, 3.6, 11.5),
               hmat, color=STEEL, bevel=0.20 if detail >= 2 else 0.0)
        gk.box(hull, f'pier-tower-{side}', (px + side * 3.8, -32.2, 6.2), (4.6, 7.6, 5.2),
               hmat, color=IVORY, bevel=0.16 if detail >= 2 else 0.0)
        gk.box(glaze, f'pier-glass-{side}', (px + side * 3.8, -31.2, 8.9), (3.4, 2.2, 0.5),
               zmat, color=GLAZE_EM, role='glaze')
        # Approach runway strips on the piers
        gk.window_strip(glow, f'pier-runway-{side}',
                        (px - 3.6, -35.2, 4.5), (px - 3.6, -35.2, 14.2),
                        5, (0.55, 0.4, 0.85), gmat, EMERALD_GL)
        gk.window_strip(glow, f'pier-runway2-{side}',
                        (px + 3.6, -35.2, 4.5), (px + 3.6, -35.2, 14.2),
                        5, (0.55, 0.4, 0.85), gmat, WHITE_GL)
        # Diagonal structural buttresses tying the hex collar down to the claim plaza
        gk.strut(hull, f'plaza-brace-a-{side}', (side * 22.0, -34.5, 4.0), (side * 34.0, -18.0, 3.5),
                 2.4, hmat, color=STEEL, sides=6)
        gk.strut(hull, f'plaza-brace-b-{side}', (side * 22.0, -34.5, -4.0), (side * 34.0, -18.0, -3.5),
                 2.4, hmat, color=STEEL, sides=6)
        if detail >= 2:
            # Ore assay silos flanking the plaza wings
            for j in range(3):
                gk.prism_y(hull, f'assay-silo-{side}-{j}',
                           (side * (34.0 + j * 3.2), -34.0, -4.0),
                           1.4, 1.4, 5.8, 6, hmat, color=SLATE if j % 2 else EMERALD,
                           bevel=0.08 if detail >= 3 else 0.0)

    # Central approach taxiway lights across the plaza lip
    gk.window_strip(glow, 'plaza-lip-f', (-36.0, -37.2, 12.6), (36.0, -37.2, 12.6),
                    13 if detail >= 2 else 7, (1.4, 0.65, 0.4), gmat, EMERALD_GL)
    gk.window_strip(glow, 'plaza-lip-b', (-36.0, -37.2, -11.6), (36.0, -37.2, -11.6),
                    13 if detail >= 2 else 7, (1.4, 0.65, 0.4), gmat, WHITE_GL)

    # Dorsal survey sensor crown atop the hexagon
    gk.box(hull, 'crown-deck', (0.0, 39.8, 0.0), (24.0, 4.2, 9.6),
           hmat, color=SLATE, bevel=0.22 if detail >= 2 else 0.0)
    gk.spire_up(hull, glow, 'crown-mast', (0.0, 41.8, 0.0),
                11.5, 2.0, hmat, gmat, SLATE_DARK, IVORY, WHITE_GL, detail=detail)

    # =========================================================================
    # 4. ROTATING HEXAGONAL SHUTTER SUBASSEMBLY & EMERALD APERTURE FIELD
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'verid-shutter', 29.0, 12,
                     hmat, gmat, SLATE_DARK, EMERALD_GL, z=-1.5,
                     vane_len=2.6, vane_w=1.8, vane_d=1.6, detail=detail)
    # Subtle additive emerald energy halo inside the hex throat
    gk.energy_torus(field, 'verid-field-f', 28.4, 0.75, fmat, color=EMERALD_GL,
                    loc=(0, 0, 1.5), major_segs=36 if detail >= 2 else 18, minor_segs=6)
    gk.energy_torus(field, 'verid-field-b', 27.6, 0.65, fmat, color=WHITE_GL,
                    loc=(0, 0, -2.5), major_segs=36 if detail >= 2 else 18, minor_segs=6)

    return {'beacon_pos': (0.0, 53.0, 0.0)}
