"""Red Ledger Jump Gate — dark weathered crimson-and-gunmetal open-frame
tally-slab ring with a tall slender asymmetric starboard toll keep, stacked
seized cargo racks, port lattice grappling boom, and fiery amber-gold rim.

Reference: docs/FactionExamples/04-red-ledger-jump-gate.png
"""
import math
import gate_kit as gk

DARK_IRON  = '#282628'
GUNMETAL   = '#433F42'
TALLY_RED  = '#7D2322'
DRIED_RED  = '#5C1B1B'
COPPER     = '#8F5938'
AMBER_GL   = '#FFA838'
FIRE_GL    = '#FFD27A'
RED_GL     = '#FF4A38'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    segs = 52 if detail >= 3 else (32 if detail >= 2 else 18)
    bev = 0.11 if detail >= 2 else 0.0

    # =========================================================================
    # 1. SLENDER TALLY-SLAB ARMORED RING (open inner truss + segmented plates!)
    # =========================================================================
    gk.bore_ring(hull, 'ring-core', 29.8, 32.0, 5.2, hmat, color=DARK_IRON, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'ring-throat-f', 29.2, 30.8, 1.4, hmat, color=GUNMETAL, z=2.3, segs=segs, bevel=0.07 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'ring-throat-b', 29.2, 30.8, 1.4, hmat, color=GUNMETAL, z=-2.3, segs=segs, bevel=0.07 if detail >= 2 else 0.0)
    gk.open_truss_ring(hull, 'ring-truss', 31.8, 33.8, 2.4, 24, 0.18,
                       hmat, color=DARK_IRON, detail=detail)

    # 12 crisp thin overlapping armored tally-slabs (alternating dried-red & gunmetal)
    for i in range(12):
        a0 = (2.0 * math.pi) * (i / 12.0) + 0.05
        a1 = (2.0 * math.pi) * ((i + 0.87) / 12.0)
        col = TALLY_RED if i % 2 == 0 else GUNMETAL
        gk.bore_ring(hull, f'slab-{i}', 33.5, 36.4, 5.8, hmat, color=col, z=0.0,
                     segs=4 if detail >= 2 else 2, bevel=0.08 if detail >= 2 else 0.0,
                     arc_start=a0, arc_end=a1)
        # Thin copper radiator fin clamping each slab
        am = 0.5 * (a0 + a1)
        gk.radial_block(hull, f'copper-vent-{i}', 36.8, am, 0.0, 1.6, 0.85, 4.2,
                        hmat, color=COPPER, bevel=0.04 if detail >= 2 else 0.0)
        if detail >= 2:
            gk.radial_block(glow, f'slab-slit-f-{i}', 35.0, am, 3.0,
                            0.42, 2.2, 0.16, gmat, color=AMBER_GL if i % 2 == 0 else RED_GL,
                            role='emissive')
            gk.radial_block(glow, f'slab-slit-b-{i}', 35.0, am, -3.0,
                            0.42, 2.2, 0.16, gmat, color=AMBER_GL if i % 2 == 0 else RED_GL,
                            role='emissive')

    # =========================================================================
    # 2. TALL SLENDER ASYMMETRIC STARBOARD (+X) TOLL KEEP & CARGO RACKS
    # =========================================================================
    # Open truss yoke joining ring to starboard toll keep
    gk.truss_span(hull, 'keep-yoke-u', (35.5, 4.0, 0.0), (39.5, 4.0, 0.0),
                  2.2, 2.8, 2, 0.22, hmat, color=DARK_IRON, detail=detail)
    gk.truss_span(hull, 'keep-yoke-d', (34.0, -10.0, 0.0), (39.5, -10.0, 0.0),
                  2.2, 2.8, 2, 0.22, hmat, color=DARK_IRON, detail=detail)
    # Tall knife-edged toll-keep bastion on starboard flank
    gk.box(hull, 'keep-base', (41.5, -7.0, 0.0), (7.8, 25.0, 7.6),
           hmat, color=DARK_IRON, bevel=0.11 if detail >= 2 else 0.0)
    gk.box(hull, 'keep-tower', (43.2, 12.0, 0.0), (5.8, 19.0, 6.0),
           hmat, color=GUNMETAL, bevel=0.09 if detail >= 2 else 0.0)
    gk.box(hull, 'keep-crown', (43.8, 22.8, 0.0), (4.6, 2.8, 4.8),
           hmat, color=TALLY_RED, bevel=0.07 if detail >= 2 else 0.0)
    # Tall twin needle toll-keep sensor/weapons spires
    gk.spire_up(hull, glow, 'keep-spire-a', (42.2, 24.2, 1.3),
                15.5, 1.0, hmat, gmat, DARK_IRON, COPPER, RED_GL, detail=detail)
    gk.spire_up(hull, glow, 'keep-spire-b', (45.2, 24.2, -1.3),
                11.8, 0.85, hmat, gmat, DARK_IRON, GUNMETAL, AMBER_GL, detail=detail)

    # Stacked seized red cargo containers on a thin cantilevered deck
    gk.box(hull, 'cargo-deck', (42.5, -20.8, 2.4), (15.5, 1.4, 11.2),
           hmat, color=GUNMETAL, bevel=0.07 if detail >= 2 else 0.0)
    for row in range(2):
        for col_i in range(4):
            cx = 36.8 + col_i * 3.4
            cy = -18.8 + row * 2.2
            cz = 4.2 if (row + col_i) % 2 == 0 else 0.8
            gk.box(hull, f'seized-crate-{row}-{col_i}', (cx, cy, cz), (2.7, 1.8, 4.6),
                   hmat, color=TALLY_RED if (row + col_i) % 2 == 0 else DRIED_RED,
                   bevel=0.05 if detail >= 2 else 0.0)

    # Crisp toll-keep glowing orange command slits
    gk.window_strip(glow, 'keep-win-1', (40.8, 6.0, 3.1), (45.6, 6.0, 3.1),
                    6, (0.48, 0.28, 0.16), gmat, AMBER_GL)
    gk.window_strip(glow, 'keep-win-2', (40.8, 12.0, 3.1), (45.6, 12.0, 3.1),
                    6, (0.48, 0.28, 0.16), gmat, FIRE_GL)
    gk.window_strip(glow, 'keep-win-3', (40.8, 17.5, 3.1), (45.6, 17.5, 3.1),
                    6, (0.48, 0.28, 0.16), gmat, AMBER_GL)
    gk.window_strip(glow, 'keep-win-b', (40.8, 10.0, -3.1), (45.6, 10.0, -3.1),
                    6, (0.48, 0.28, 0.16), gmat, AMBER_GL)

    # =========================================================================
    # 3. ASYMMETRIC PORT (-X) LATTICE GRAPPLING BOOM & BEACON CAGE
    # =========================================================================
    gk.box(hull, 'port-mount', (-38.2, 2.0, 0.0), (5.2, 10.5, 5.4),
           hmat, color=GUNMETAL, bevel=0.09 if detail >= 2 else 0.0)
    # Long protruding slender port lattice grappling boom reaching to x = -55
    gk.truss_span(hull, 'port-boom', (-40.2, 2.0, 0.0), (-55.0, 2.0, 0.0),
                  1.7, 1.9, 6, 0.20, hmat, color=COPPER, detail=detail)
    gk.box(hull, 'port-claw-u', (-53.8, 4.2, 0.0), (3.4, 0.85, 1.8),
           hmat, color=TALLY_RED, bevel=0.05 if detail >= 2 else 0.0)
    gk.box(hull, 'port-claw-d', (-53.8, -0.2, 0.0), (3.4, 0.85, 1.8),
           hmat, color=TALLY_RED, bevel=0.05 if detail >= 2 else 0.0)
    gk.box(glow, 'port-beacon-cage', (-55.2, 2.0, 0.0), (0.65, 1.1, 1.1),
           gmat, color=RED_GL, role='emissive')
    # Tall slender vertical tally spine on top of port mount
    gk.spire_up(hull, glow, 'port-mast', (-38.8, 7.2, 0.0),
                14.5, 0.95, hmat, gmat, DARK_IRON, TALLY_RED, AMBER_GL, detail=detail)

    # Sleek lower armored keel counterweight under the ring
    gk.box(hull, 'ventral-keel', (4.0, -37.6, 0.0), (24.0, 2.2, 5.8),
           hmat, color=DARK_IRON, bevel=0.09 if detail >= 2 else 0.0)
    gk.box(hull, 'ventral-stripe', (4.0, -37.6, 3.0), (19.0, 0.85, 0.3),
           hmat, color=TALLY_RED)

    # =========================================================================
    # 4. PRECISION SHUTTER & RAZOR-CRISP FIERY AMBER-GOLD APERTURE FIELD
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'rl-shutter', 29.0, 14,
                     hmat, gmat, DARK_IRON, AMBER_GL, z=-0.7,
                     vane_len=1.6, vane_w=0.68, vane_d=0.72, detail=detail)
    gk.energy_torus(field, 'rl-amber-f', 28.6, 0.30, fmat, color=AMBER_GL,
                    loc=(0, 0, 1.1), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'rl-amber-b', 28.0, 0.22, fmat, color=FIRE_GL,
                    loc=(0, 0, -1.5), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (42.2, 40.0, 1.3)}
