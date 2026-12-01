"""Veridian Combine Jump Gate — monumental slender twin-shell hexagonal collar
on a sleek cantilevered survey claim plaza with assay pods, needle beacon
pylons, open structural ribs, and crisp emerald throat.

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

    bev = 0.12 if detail >= 2 else 0.0

    # =========================================================================
    # 1. SLENDER TWIN-SHELL HEXAGONAL COLLAR (iconic Veridian hex silhouette!)
    # =========================================================================
    # Crisp slender inner hexagonal bore collar (flat-to-flat clear >= 26.2)
    gk.hex_bore_ring(hull, 'hex-inner', 30.2, 32.8, 5.4, hmat, color=IVORY, z=0.0, bevel=bev)
    # Recessed dark inner stepped throat lips
    gk.hex_bore_ring(hull, 'hex-throat-f', 29.6, 31.1, 1.5, hmat, color=SLATE_DARK, z=2.4, bevel=0.07 if detail >= 2 else 0.0)
    gk.hex_bore_ring(hull, 'hex-throat-b', 29.6, 31.1, 1.5, hmat, color=SLATE_DARK, z=-2.4, bevel=0.07 if detail >= 2 else 0.0)
    # Slender outer hexagonal structural frame (open channel between 32.8 and 35.0!)
    gk.hex_bore_ring(hull, 'hex-outer', 35.0, 36.8, 3.8, hmat, color=STEEL, z=0.0, bevel=bev)
    # Thin front & rear architectural flanges
    gk.hex_bore_ring(hull, 'hex-flange-f', 35.2, 37.4, 1.1, hmat, color=IVORY, z=2.1, bevel=0.06 if detail >= 2 else 0.0)
    gk.hex_bore_ring(hull, 'hex-flange-b', 35.2, 37.4, 1.1, hmat, color=SLATE, z=-2.1, bevel=0.06 if detail >= 2 else 0.0)
    # Razor-crisp emerald corporate livery band around outer waist
    gk.hex_bore_ring(hull, 'hex-livery', 36.6, 37.3, 0.9, hmat, color=EMERALD, z=0.0, bevel=0.05 if detail >= 2 else 0.0)

    # Structural trusses & ribs spanning the open bay between inner & outer hex frames
    for k in range(6):
        th0 = k * (math.pi / 3.0)
        th1 = (k + 1) * (math.pi / 3.0)
        # Corner gusset brackets at all 6 hex vertices
        gk.radial_block(hull, f'hex-gusset-{k}', 34.4, th0, 0.0, 5.4, 2.2, 6.2,
                        hmat, color=SLATE, bevel=0.09 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'hex-cap-{k}', 37.6, th0, 0.0, 1.6, 1.7, 4.4,
                        hmat, color=IVORY, bevel=0.06 if detail >= 2 else 0.0)
        if detail >= 2:
            for sz in (2.8, -2.8):
                gk.radial_block(glow, f'hex-lamp-{k}-{int(sz*10)}', 35.8, th0, sz,
                                0.55, 1.1, 0.22, gmat, color=EMERALD_GL, role='emissive')
        # Open Warren truss struts along each of the 6 hexagonal flats
        n_sub = 4 if detail >= 2 else 2
        c0, s0 = math.cos(th0), math.sin(th0)
        c1, s1 = math.cos(th1), math.sin(th1)
        for j in range(n_sub):
            t0 = (j + 0.12) / float(n_sub)
            t1 = (j + 0.88) / float(n_sub)
            for sz in (1.2, -1.2) if detail >= 2 else (0.0,):
                pi0 = ((32.6 * c0) * (1 - t0) + (32.6 * c1) * t0, (32.6 * s0) * (1 - t0) + (32.6 * s1) * t0, sz)
                po0 = ((35.2 * c0) * (1 - t0) + (35.2 * c1) * t0, (35.2 * s0) * (1 - t0) + (35.2 * s1) * t0, sz)
                pi1 = ((32.6 * c0) * (1 - t1) + (32.6 * c1) * t1, (32.6 * s0) * (1 - t1) + (32.6 * s1) * t1, sz)
                po1 = ((35.2 * c0) * (1 - t1) + (35.2 * c1) * t1, (35.2 * s0) * (1 - t1) + (35.2 * s1) * t1, sz)
                gk.strut(hull, f'hex-rib-{k}-{j}-{int(sz*10)}', pi0, po0, 0.28, hmat, color=SLATE_DARK, sides=4)
                if detail >= 2:
                    gk.strut(hull, f'hex-diag-{k}-{j}-{int(sz*10)}',
                             pi0 if j % 2 == 0 else po0,
                             po1 if j % 2 == 0 else pi1,
                             0.20, hmat, color=STEEL, sides=4)

    # Crisp emerald inner bore chevron light channels along all 6 inner hex flats
    for k in range(6):
        th_mid = (k + 0.5) * (math.pi / 3.0)
        r_flat = 29.8 * math.cos(math.pi / 6.0) + 0.7
        gk.radial_block(glow, f'bore-strip-f-{k}', r_flat, th_mid, 1.4,
                        0.32, 15.0, 0.42, gmat, color=EMERALD_GL, role='emissive')
        gk.radial_block(glow, f'bore-strip-b-{k}', r_flat, th_mid, -1.4,
                        0.32, 15.0, 0.42, gmat, color=WHITE_GL, role='emissive')
        if detail >= 3:
            for zi in (-2.0, 0.0, 2.0):
                gk.radial_block(glaze, f'bore-louver-{k}-{int(zi)}', r_flat + 0.25, th_mid, zi,
                                0.22, 12.5, 0.30, zmat, color=GLAZE_EM, role='glaze')

    # =========================================================================
    # 2. SLEEK FLANKING PORT & STARBOARD ASSAY MACHINERY PODS
    # =========================================================================
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        sx = side * 42.5
        # Open truss collar linking hex flank to assay pod
        gk.truss_span(hull, f'assay-bridge-{tag}', (side * 36.2, 0.5, 0.0), (side * 40.0, 0.5, 0.0),
                      2.4, 4.2, 2, 0.22, hmat, color=SLATE_DARK, detail=detail)
        gk.box(hull, f'assay-pod-{tag}', (sx, 1.0, 0.0), (5.4, 14.5, 5.8),
               hmat, color=SLATE, bevel=0.10 if detail >= 2 else 0.0)
        gk.box(hull, f'assay-armor-{tag}', (sx + side * 1.3, 1.5, 0.0), (3.4, 10.5, 6.4),
               hmat, color=IVORY, bevel=0.08 if detail >= 2 else 0.0)
        gk.box(hull, f'assay-band-{tag}', (sx + side * 2.8, 1.5, 0.0), (0.9, 8.2, 3.0),
               hmat, color=EMERALD, bevel=0.04 if detail >= 2 else 0.0)
        # Fine glazed assay observation bays on front & back
        for sz in (3.1, -3.1):
            gk.box(glaze, f'assay-glaze-{tag}-{int(sz*10)}', (sx, 2.0, sz), (3.8, 4.8, 0.26),
                   zmat, color=GLAZE_EM, role='glaze')
            if detail >= 2:
                gk.window_strip(glow, f'assay-win-{tag}-{int(sz*10)}',
                                (sx - 1.5, 3.6, sz + (0.18 if sz > 0 else -0.18)),
                                (sx + 1.5, 3.6, sz + (0.18 if sz > 0 else -0.18)),
                                6, (0.32, 0.24, 0.16), gmat, EMERALD_GL)
                gk.window_strip(glow, f'assay-win2-{tag}-{int(sz*10)}',
                                (sx - 1.5, 0.4, sz + (0.18 if sz > 0 else -0.18)),
                                (sx + 1.5, 0.4, sz + (0.18 if sz > 0 else -0.18)),
                                6, (0.32, 0.24, 0.16), gmat, WHITE_GL)
        # Tall slender needle beacon pylon rising from each flank pod
        gk.spire_up(hull, glow, f'flank-spire-{tag}', (sx + side * 1.4, 8.2, 0.0),
                    15.5, 1.25, hmat, gmat, SLATE_DARK, STEEL, EMERALD_GL, detail=detail)

    # =========================================================================
    # 3. SLEEK CANTILEVERED LOWER SURVEY CLAIM PLAZA & APPROACH DECK
    # =========================================================================
    # Thin wide terraced horizontal claim platform anchoring the bottom of the hexagon
    gk.box(hull, 'plaza-main', (0.0, -36.8, 0.5), (84.0, 1.8, 15.5),
           hmat, color=SLATE_DARK, bevel=0.10 if detail >= 2 else 0.0)
    gk.box(hull, 'plaza-upper', (0.0, -35.4, 0.5), (66.0, 1.1, 12.0),
           hmat, color=IVORY, bevel=0.08 if detail >= 2 else 0.0)
    gk.box(hull, 'plaza-sub', (0.0, -38.6, 0.0), (54.0, 1.3, 9.5),
           hmat, color=SLATE, bevel=0.08 if detail >= 2 else 0.0)

    # Twin sleek forward docking piers projecting toward the approach axis (+Z)
    for side in (-1, 1):
        px = side * 26.0
        gk.box(hull, f'pier-{side}', (px, -36.2, 8.8), (6.0, 1.4, 11.5),
               hmat, color=STEEL, bevel=0.07 if detail >= 2 else 0.0)
        gk.box(hull, f'pier-tower-{side}', (px + side * 2.0, -33.0, 5.8), (2.4, 5.2, 2.8),
               hmat, color=IVORY, bevel=0.06 if detail >= 2 else 0.0)
        gk.box(glaze, f'pier-glass-{side}', (px + side * 2.0, -32.2, 7.3), (1.8, 1.3, 0.22),
               zmat, color=GLAZE_EM, role='glaze')
        # Crisp micro-scale approach runway strips on the piers
        gk.window_strip(glow, f'pier-runway-{side}',
                        (px - 2.0, -35.3, 3.8), (px - 2.0, -35.3, 14.0),
                        8 if detail >= 2 else 4, (0.24, 0.18, 0.52), gmat, EMERALD_GL)
        gk.window_strip(glow, f'pier-runway2-{side}',
                        (px + 2.0, -35.3, 3.8), (px + 2.0, -35.3, 14.0),
                        8 if detail >= 2 else 4, (0.24, 0.18, 0.52), gmat, WHITE_GL)
        # Open truss diagonal buttresses tying the hex collar down to the claim plaza
        gk.truss_span(hull, f'plaza-brace-{side}',
                      (side * 22.0, -35.5, 0.0), (side * 33.0, -18.5, 0.0),
                      1.3, 1.6, 5, 0.18, hmat, color=STEEL, detail=detail)
        if detail >= 2:
            # Slender ore assay silos flanking the plaza wings
            for j in range(3):
                gk.prism_y(hull, f'assay-silo-{side}-{j}',
                           (side * (34.0 + j * 2.4), -33.2, -3.5),
                           0.78, 0.78, 5.2, 8, hmat, color=SLATE if j % 2 else EMERALD,
                           bevel=0.04 if detail >= 3 else 0.0)

    # Central structural stanchions anchoring bottom hex flat (y = -31.87) onto plaza
    for side in (-1, 1):
        gk.box(hull, f'plaza-center-pier-{side}', (side * 10.5, -33.6, 0.0), (2.2, 4.0, 4.6),
               hmat, color=SLATE, bevel=0.06 if detail >= 2 else 0.0)

    # Fine approach taxiway lights across the plaza lip
    gk.window_strip(glow, 'plaza-lip-f', (-39.0, -36.5, 8.4), (39.0, -36.5, 8.4),
                    24 if detail >= 2 else 10, (0.55, 0.24, 0.18), gmat, EMERALD_GL)
    gk.window_strip(glow, 'plaza-lip-b', (-39.0, -36.5, -7.4), (39.0, -36.5, -7.4),
                    24 if detail >= 2 else 10, (0.55, 0.24, 0.18), gmat, WHITE_GL)

    # Sleek dorsal survey sensor crown seated solidly onto the top hex flat (y = 31.87)
    for side in (-1, 1):
        gk.box(hull, f'crown-stanchion-{side}', (side * 6.2, 32.3, 0.0), (1.8, 2.2, 4.2),
               hmat, color=SLATE_DARK, bevel=0.05 if detail >= 2 else 0.0)
    gk.box(hull, 'crown-deck', (0.0, 33.6, 0.0), (16.5, 1.8, 4.6),
           hmat, color=SLATE, bevel=0.08 if detail >= 2 else 0.0)
    gk.spire_up(hull, glow, 'crown-mast', (0.0, 34.5, 0.0),
                17.5, 1.35, hmat, gmat, SLATE_DARK, IVORY, WHITE_GL, detail=detail)

    # =========================================================================
    # 4. PRECISION ROTATING SHUTTER & RAZOR-CRISP EMERALD APERTURE FIELD
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'verid-shutter', 29.0, 16,
                     hmat, gmat, SLATE_DARK, EMERALD_GL, z=-0.9,
                     vane_len=1.7, vane_w=0.68, vane_d=0.72, detail=detail)
    gk.energy_torus(field, 'verid-field-f', 28.6, 0.28, fmat, color=EMERALD_GL,
                    loc=(0, 0, 1.0), major_segs=44 if detail >= 2 else 20, minor_segs=6)
    gk.energy_torus(field, 'verid-field-b', 28.0, 0.22, fmat, color=WHITE_GL,
                    loc=(0, 0, -1.6), major_segs=44 if detail >= 2 else 20, minor_segs=6)

    return {'beacon_pos': (0.0, 53.0, 0.0)}
