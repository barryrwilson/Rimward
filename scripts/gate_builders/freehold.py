"""Freehold Compact Jump Gate — warm patchwork bolted village-ring grown into
an occupied apron with vaulted greenhouses, barn sheds, fuel silos, and cranes.

Reference: docs/FactionExamples/03-freehold-compact-jump-gate.png
"""
import math
import gate_kit as gk

RUST_RED   = '#9C4233'
CREAM      = '#C9BFA8'
SLATE_BLUE = '#586F7C'
OCHRE      = '#B88B4A'
IRON       = '#4D4B48'
IRON_DARK  = '#33312F'
AMBER_GL   = '#FFD07A'
WARM_GL    = '#FFF0C4'
SKY_GL     = '#A8DEFF'
GREEN_GLZ  = '#8ED89B'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, zmat, fmat = mats['hull'], mats['emissive'], mats['glaze'], mats['field']

    rand = gk.rng(3042)
    segs = 48 if detail >= 3 else (32 if detail >= 2 else 20)
    bev = 0.28 if detail >= 2 else 0.0

    # =========================================================================
    # 1. PATCHWORK BOLTED INDUSTRIAL RING (alternating donated hull plates!)
    # =========================================================================
    # Structural iron inner spine
    gk.bore_ring(hull, 'ring-spine', 29.8, 34.4, 9.4, hmat, color=IRON_DARK, z=0.0, segs=segs, bevel=bev)
    # 18 bolted patchwork hull segments in Freehold's signature barn-red, cream,
    # faded-blue, and ochre donated plating!
    patch_cols = [RUST_RED, CREAM, SLATE_BLUE, IRON, OCHRE, CREAM, RUST_RED, SLATE_BLUE]
    n_seg = 18
    for i in range(n_seg):
        a0 = (2.0 * math.pi) * (i / float(n_seg))
        a1 = (2.0 * math.pi) * ((i + 0.94) / float(n_seg))
        col = patch_cols[i % len(patch_cols)]
        r_out = 38.4 + (rand() - 0.5) * 1.6
        depth = 10.6 + (rand() - 0.5) * 2.2
        gk.bore_ring(hull, f'patch-{i}', 33.4, r_out, depth, hmat, color=col,
                     z=(rand() - 0.5) * 0.8, segs=4 if detail >= 2 else 2,
                     bevel=0.18 if detail >= 2 else 0.0, arc_start=a0, arc_end=a1)
        # Bolted seam rib between patchwork plates
        gk.radial_block(hull, f'rib-{i}', 35.6, a0, 0.0, 7.6, 1.35, depth + 1.4,
                        hmat, color=IRON, bevel=0.10 if detail >= 2 else 0.0)
        # Warm work-lamp clusters along the ring face
        if detail >= 2 and i % 2 == 0:
            am = 0.5 * (a0 + a1)
            gk.radial_block(glow, f'ring-lamp-f-{i}', 35.8, am, depth * 0.52,
                            0.8, 2.4, 0.4, gmat, color=AMBER_GL, role='emissive')
            gk.radial_block(glow, f'ring-lamp-b-{i}', 35.8, am, -depth * 0.52,
                            0.8, 2.4, 0.4, gmat, color=WARM_GL, role='emissive')

    # =========================================================================
    # 2. SPRAWLING OCCUPIED VILLAGE APRON & SERVICE QUAY (bottom half!)
    # =========================================================================
    # Main wide lower quay deck
    gk.box(hull, 'apron-main', (0.0, -37.5, 1.0), (80.0, 4.6, 22.0),
           hmat, color=IRON, bevel=0.28 if detail >= 2 else 0.0)
    gk.box(hull, 'apron-sub', (0.0, -41.2, 0.0), (62.0, 3.8, 16.0),
           hmat, color=IRON_DARK, bevel=0.22 if detail >= 2 else 0.0)
    # Forward projecting landing apron pier
    gk.box(hull, 'apron-pier-c', (0.0, -36.5, 10.5), (26.0, 3.0, 9.5),
           hmat, color=CREAM, bevel=0.18 if detail >= 2 else 0.0)
    gk.box(hull, 'apron-pier-l', (-28.0, -36.5, 8.5), (14.0, 3.2, 11.0),
           hmat, color=SLATE_BLUE, bevel=0.18 if detail >= 2 else 0.0)
    gk.box(hull, 'apron-pier-r', (28.0, -36.5, 8.5), (14.0, 3.2, 11.0),
           hmat, color=RUST_RED, bevel=0.18 if detail >= 2 else 0.0)

    # Port-side vaulted agricultural greenhouse domes & grain silos (left of ring!)
    gk.box(hull, 'farm-deck-l', (-42.0, -28.0, 0.0), (16.0, 4.0, 15.0),
           hmat, color=IRON, bevel=0.20 if detail >= 2 else 0.0)
    gk.dome_y(glaze, 'greenhouse-l1', (-43.5, -26.0, 2.2), 5.6, 4.8, zmat,
              color=GREEN_GLZ, role='glaze', u_segs=16 if detail >= 2 else 10, v_rings=6 if detail >= 2 else 4)
    gk.dome_y(glaze, 'greenhouse-l2', (-38.0, -26.0, -3.5), 4.2, 3.8, zmat,
              color=GREEN_GLZ, role='glaze', u_segs=14 if detail >= 2 else 8, v_rings=5 if detail >= 2 else 3)
    # Structural arch ribs & farm silos beside the greenhouse
    for j in range(3):
        gk.prism_y(hull, f'silo-l-{j}', (-45.0 + j * 3.6, -21.0, -4.5),
                   1.7, 1.7, 11.0, 10 if detail >= 2 else 6, hmat,
                   color=CREAM if j != 1 else RUST_RED, bevel=0.10 if detail >= 2 else 0.0)
        gk.dome_y(hull, f'silo-cap-l-{j}', (-45.0 + j * 3.6, -15.5, -4.5),
                  1.7, 1.2, hmat, color=OCHRE, u_segs=10, v_rings=4)

    # Starboard-side barn-roofed workshop sheds & cargo docks (right of ring!)
    gk.box(hull, 'barn-deck-r', (42.5, -28.0, 0.5), (17.0, 4.2, 16.0),
           hmat, color=IRON_DARK, bevel=0.20 if detail >= 2 else 0.0)
    gk.box(hull, 'barn-body', (43.5, -23.0, 1.5), (11.0, 6.2, 10.0),
           hmat, color=RUST_RED, bevel=0.18 if detail >= 2 else 0.0)
    # Pitched barn roof
    gk.prism_z(hull, 'barn-roof', (43.5, -18.5, 1.5), 6.2, 6.2, 10.6, 3, hmat,
               color=CREAM, rot_z=math.pi * 0.5)
    # Cozy warm barn windows
    gk.window_strip(glow, 'barn-win-f', (39.5, -23.0, 6.7), (47.5, -23.0, 6.7),
                    5, (1.1, 1.3, 0.35), gmat, AMBER_GL)
    gk.window_strip(glow, 'barn-win-b', (39.5, -23.0, -3.7), (47.5, -23.0, -3.7),
                    5, (1.1, 1.3, 0.35), gmat, AMBER_GL)

    # Upper-left & upper-right lashed-on maintenance gantries & cranes
    gk.gantry_crane(hull, glow, 'crane-ul', (-37.0, 14.0, 2.5), (-0.7, 0.7, 0.1), 13.0,
                    hmat, gmat, OCHRE, RUST_RED, AMBER_GL, detail=detail)
    gk.gantry_crane(hull, glow, 'crane-ur', (37.0, 14.0, -2.0), (0.7, 0.6, 0.1), 12.0,
                    hmat, gmat, SLATE_BLUE, OCHRE, WARM_GL, detail=detail)

    # Truss struts bracing the village apron up into the ring haunches
    for side in (-1, 1):
        gk.truss_span(hull, f'apron-truss-{side}',
                      (side * 34.0, -35.0, 0.0), (side * 37.0, -14.0, 0.0),
                      2.6, 2.6, 4, 0.38, hmat, color=IRON, detail=detail)
        # Stacked shipping containers on the apron
        if detail >= 2:
            for ci in range(3):
                gk.box(hull, f'crate-{side}-{ci}',
                       (side * (16.0 + ci * 3.8), -34.0, 4.0 + (ci % 2) * 3.2),
                       (3.2, 2.4, 5.2), hmat, color=patch_cols[(ci + (1 if side > 0 else 0)) % len(patch_cols)],
                       bevel=0.08)

    # Warm village deck lights along the front apron edge
    gk.window_strip(glow, 'apron-lights-f', (-36.0, -35.8, 12.2), (36.0, -35.8, 12.2),
                    15 if detail >= 2 else 8, (1.1, 0.55, 0.4), gmat, AMBER_GL)
    gk.window_strip(glow, 'apron-lights-p', (-11.0, -34.8, 15.2), (11.0, -34.8, 15.2),
                    7, (1.2, 0.45, 0.4), gmat, WARM_GL)

    # Dorsal beacon mast
    gk.spire_up(hull, glow, 'fh-beacon-mast', (0.0, 38.2, 0.0),
                11.0, 1.6, hmat, gmat, IRON_DARK, CREAM, AMBER_GL, detail=detail)

    # =========================================================================
    # 3. ROTATING SHUTTER RING & WHITE-BLUE OPEN BORE RIM
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'fh-shutter', 29.0, 12,
                     hmat, gmat, IRON, AMBER_GL, z=-1.0,
                     vane_len=2.4, vane_w=1.6, vane_d=1.6, detail=detail)
    gk.energy_torus(field, 'fh-bore-rim', 28.8, 0.72, fmat, color=SKY_GL,
                    loc=(0, 0, 1.6), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'fh-bore-rim-b', 28.0, 0.58, fmat, color=WARM_GL,
                    loc=(0, 0, -2.4), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (0.0, 49.5, 0.0)}
