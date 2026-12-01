"""Freehold Compact Jump Gate — warm patchwork bolted village-ring built on a
slender open-truss iron spine, with a cantilevered service apron, vaulted
greenhouses, barn workshops, grain silos, and delicate lattice cranes.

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
    segs = 52 if detail >= 3 else (32 if detail >= 2 else 20)
    bev = 0.10 if detail >= 2 else 0.0

    # =========================================================================
    # 1. SLENDER PATCHWORK BOLTED INDUSTRIAL RING (open inner truss + plating)
    # =========================================================================
    # Slender structural iron inner bore spine
    gk.bore_ring(hull, 'ring-spine', 29.8, 31.8, 4.4, hmat, color=IRON_DARK, z=0.0, segs=segs, bevel=bev)
    # Open diagonal space-frame truss linking inner spine to outer patchwork ring
    gk.open_truss_ring(hull, 'ring-truss', 31.6, 33.8, 2.4, 24, 0.18,
                       hmat, color=IRON, detail=detail)
    # 18 bolted patchwork hull segments in Freehold's donated plating palette
    patch_cols = [RUST_RED, CREAM, SLATE_BLUE, IRON, OCHRE, CREAM, RUST_RED, SLATE_BLUE]
    n_seg = 18
    for i in range(n_seg):
        a0 = (2.0 * math.pi) * (i / float(n_seg))
        a1 = (2.0 * math.pi) * ((i + 0.93) / float(n_seg))
        col = patch_cols[i % len(patch_cols)]
        r_out = 35.4 + (rand() - 0.5) * 0.9
        depth = 4.6 + (rand() - 0.5) * 1.1
        gk.bore_ring(hull, f'patch-{i}', 33.4, r_out, depth, hmat, color=col,
                     z=(rand() - 0.5) * 0.4, segs=4 if detail >= 2 else 2,
                     bevel=0.07 if detail >= 2 else 0.0, arc_start=a0, arc_end=a1)
        # Crisp bolted seam rib between patchwork plates
        gk.radial_block(hull, f'rib-{i}', 33.2, a0, 0.0, 5.6, 0.58, depth + 0.8,
                        hmat, color=IRON, bevel=0.04 if detail >= 2 else 0.0)
        # Fine warm work-lamp clusters along the ring face
        if detail >= 2 and i % 2 == 0:
            am = 0.5 * (a0 + a1)
            gk.radial_block(glow, f'ring-lamp-f-{i}', 34.4, am, depth * 0.52,
                            0.36, 1.35, 0.18, gmat, color=AMBER_GL, role='emissive')
            gk.radial_block(glow, f'ring-lamp-b-{i}', 34.4, am, -depth * 0.52,
                            0.36, 1.35, 0.18, gmat, color=WARM_GL, role='emissive')

    # =========================================================================
    # 2. SLEEK OCCUPIED VILLAGE APRON & SERVICE QUAY (bottom half!)
    # =========================================================================
    # Thin wide lower quay deck with sub-structure
    gk.box(hull, 'apron-main', (0.0, -36.2, 0.8), (80.0, 1.7, 15.0),
           hmat, color=IRON, bevel=0.10 if detail >= 2 else 0.0)
    gk.box(hull, 'apron-sub', (0.0, -37.9, 0.0), (62.0, 1.3, 10.5),
           hmat, color=IRON_DARK, bevel=0.08 if detail >= 2 else 0.0)
    # Sleek forward projecting landing apron piers
    gk.box(hull, 'apron-pier-c', (0.0, -35.8, 9.2), (22.0, 1.3, 7.8),
           hmat, color=CREAM, bevel=0.07 if detail >= 2 else 0.0)
    gk.box(hull, 'apron-pier-l', (-28.0, -35.8, 8.2), (10.5, 1.3, 9.0),
           hmat, color=SLATE_BLUE, bevel=0.07 if detail >= 2 else 0.0)
    gk.box(hull, 'apron-pier-r', (28.0, -35.8, 8.2), (10.5, 1.3, 9.0),
           hmat, color=RUST_RED, bevel=0.07 if detail >= 2 else 0.0)

    # Port-side vaulted agricultural greenhouse domes & slender grain silos
    gk.box(hull, 'farm-deck-l', (-40.5, -27.5, 0.0), (14.5, 1.5, 12.5),
           hmat, color=IRON, bevel=0.08 if detail >= 2 else 0.0)
    gk.dome_y(glaze, 'greenhouse-l1', (-42.0, -26.7, 1.8), 4.0, 3.2, zmat,
              color=GREEN_GLZ, role='glaze', u_segs=16 if detail >= 2 else 10, v_rings=6 if detail >= 2 else 4)
    gk.dome_y(glaze, 'greenhouse-l2', (-37.2, -26.7, -3.0), 3.0, 2.5, zmat,
              color=GREEN_GLZ, role='glaze', u_segs=14 if detail >= 2 else 8, v_rings=5 if detail >= 2 else 3)
    # Slender grain silos beside the greenhouse
    for j in range(3):
        gk.prism_y(hull, f'silo-l-{j}', (-44.2 + j * 2.5, -22.2, -3.8),
                   0.95, 0.95, 9.2, 10 if detail >= 2 else 6, hmat,
                   color=CREAM if j != 1 else RUST_RED, bevel=0.05 if detail >= 2 else 0.0)
        gk.dome_y(hull, f'silo-cap-l-{j}', (-44.2 + j * 2.5, -17.6, -3.8),
                  0.95, 0.72, hmat, color=OCHRE, u_segs=10, v_rings=4)

    # Starboard-side barn-roofed workshop shed & cargo docks
    gk.box(hull, 'barn-deck-r', (41.0, -27.5, 0.4), (15.0, 1.5, 12.5),
           hmat, color=IRON_DARK, bevel=0.08 if detail >= 2 else 0.0)
    gk.box(hull, 'barn-body', (42.0, -24.5, 1.0), (8.6, 4.4, 7.6),
           hmat, color=RUST_RED, bevel=0.08 if detail >= 2 else 0.0)
    # Crisp pitched barn roof
    gk.prism_z(hull, 'barn-roof', (42.0, -21.2, 1.0), 4.8, 4.8, 8.0, 3, hmat,
               color=CREAM, rot_z=math.pi * 0.5)
    # Fine warm barn windows
    gk.window_strip(glow, 'barn-win-f', (38.8, -24.6, 4.9), (45.2, -24.6, 4.9),
                    7, (0.48, 0.58, 0.16), gmat, AMBER_GL)
    gk.window_strip(glow, 'barn-win-b', (38.8, -24.6, -2.9), (45.2, -24.6, -2.9),
                    7, (0.48, 0.58, 0.16), gmat, AMBER_GL)

    # Upper-left & upper-right lashed-on maintenance lattice cranes
    gk.gantry_crane(hull, glow, 'crane-ul', (-34.5, 13.5, 1.4), (-0.72, 0.68, 0.08), 14.5,
                    hmat, gmat, OCHRE, RUST_RED, AMBER_GL, detail=detail)
    gk.gantry_crane(hull, glow, 'crane-ur', (34.5, 13.5, -1.4), (0.72, 0.62, 0.08), 13.5,
                    hmat, gmat, SLATE_BLUE, OCHRE, WARM_GL, detail=detail)

    # Delicate open truss struts bracing the village apron & flank decks into the ring
    for side in (-1, 1):
        gk.truss_span(hull, f'apron-truss-{side}',
                      (side * 33.0, -35.2, 0.0), (side * 34.5, -14.0, 0.0),
                      1.35, 1.35, 6, 0.17, hmat, color=IRON, detail=detail)
        gk.truss_span(hull, f'flank-tie-{side}',
                      (side * 22.0, -27.5, 0.0), (side * 34.5, -27.5, 0.0),
                      1.1, 1.1, 4, 0.15, hmat, color=IRON_DARK, detail=detail)
        if detail >= 2:
            for ci in range(4):
                gk.box(hull, f'crate-{side}-{ci}',
                       (side * (14.5 + ci * 2.7), -34.6, 3.2 + (ci % 2) * 2.4),
                       (2.1, 1.35, 3.5), hmat, color=patch_cols[(ci + (1 if side > 0 else 0)) % len(patch_cols)],
                       bevel=0.04)

    # Fine warm village deck lights along the front apron edge
    gk.window_strip(glow, 'apron-lights-f', (-38.0, -35.8, 8.4), (38.0, -35.8, 8.4),
                    24 if detail >= 2 else 10, (0.50, 0.24, 0.18), gmat, AMBER_GL)
    gk.window_strip(glow, 'apron-lights-p', (-10.0, -35.2, 13.2), (10.0, -35.2, 13.2),
                    10, (0.52, 0.22, 0.18), gmat, WARM_GL)

    # Slender dorsal beacon mast
    gk.spire_up(hull, glow, 'fh-beacon-mast', (0.0, 35.6, 0.0),
                13.8, 1.15, hmat, gmat, IRON_DARK, CREAM, AMBER_GL, detail=detail)

    # =========================================================================
    # 3. PRECISION ROTATING SHUTTER & RAZOR-CRISP OPEN BORE RIM
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'fh-shutter', 29.0, 14,
                     hmat, gmat, IRON, AMBER_GL, z=-0.7,
                     vane_len=1.6, vane_w=0.65, vane_d=0.68, detail=detail)
    gk.energy_torus(field, 'fh-bore-rim', 28.8, 0.26, fmat, color=SKY_GL,
                    loc=(0, 0, 1.0), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'fh-bore-rim-b', 28.2, 0.20, fmat, color=WARM_GL,
                    loc=(0, 0, -1.4), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (0.0, 49.5, 0.0)}
