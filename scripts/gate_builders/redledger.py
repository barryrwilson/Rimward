"""Red Ledger Jump Gate — dark weathered crimson-and-gunmetal tally-slab ring
with an asymmetric starboard toll keep, stacked cargo containers, port grappling
boom, and fiery amber-gold aperture.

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

    segs = 44 if detail >= 3 else (30 if detail >= 2 else 18)
    bev = 0.30 if detail >= 2 else 0.0

    # =========================================================================
    # 1. HEAVY TALLY-SLAB ARMORED RING (chunky alternating crimson/iron slabs!)
    # =========================================================================
    gk.bore_ring(hull, 'ring-core', 29.8, 35.8, 11.4, hmat, color=DARK_IRON, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'ring-throat-f', 29.2, 32.4, 2.8, hmat, color=GUNMETAL, z=5.2, segs=segs, bevel=0.18 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'ring-throat-b', 29.2, 32.4, 2.8, hmat, color=GUNMETAL, z=-5.2, segs=segs, bevel=0.18 if detail >= 2 else 0.0)

    # 12 heavy overlapping armored tally-slabs (alternating dried-red & dark iron)
    for i in range(12):
        a0 = (2.0 * math.pi) * (i / 12.0) + 0.04
        a1 = (2.0 * math.pi) * ((i + 0.88) / 12.0)
        col = TALLY_RED if i % 2 == 0 else GUNMETAL
        gk.bore_ring(hull, f'slab-{i}', 34.8, 40.4, 12.6, hmat, color=col, z=0.0,
                     segs=4 if detail >= 2 else 2, bevel=0.22 if detail >= 2 else 0.0,
                     arc_start=a0, arc_end=a1)
        # Copper radiator fins clamping each slab
        am = 0.5 * (a0 + a1)
        gk.radial_block(hull, f'copper-vent-{i}', 40.8, am, 0.0, 2.2, 2.6, 7.6,
                        hmat, color=COPPER, bevel=0.10 if detail >= 2 else 0.0)
        if detail >= 2:
            gk.radial_block(glow, f'slab-slit-f-{i}', 37.6, am, 6.4,
                            1.1, 3.2, 0.35, gmat, color=AMBER_GL if i % 2 == 0 else RED_GL,
                            role='emissive')

    # =========================================================================
    # 2. ASYMMETRIC STARBOARD (+X) TOLL KEEP, CARGO CRATES & GANTRY TOWER
    #    (Signature silhouette of Red Ledger plate!)
    # =========================================================================
    # Massive fortified toll-keep bastion bolted onto the starboard flank
    gk.box(hull, 'keep-base', (44.0, -8.0, 0.0), (16.5, 28.0, 16.0),
           hmat, color=DARK_IRON, bevel=0.32 if detail >= 2 else 0.0)
    gk.box(hull, 'keep-tower', (46.5, 11.5, 0.0), (11.0, 20.0, 12.0),
           hmat, color=GUNMETAL, bevel=0.28 if detail >= 2 else 0.0)
    gk.box(hull, 'keep-crown', (47.5, 22.8, 0.0), (8.2, 4.5, 8.8),
           hmat, color=TALLY_RED, bevel=0.18 if detail >= 2 else 0.0)
    # Tall twin toll-keep sensor/weapons spires
    gk.spire_up(hull, glow, 'keep-spire-a', (45.0, 25.0, 2.2),
                14.0, 1.5, hmat, gmat, DARK_IRON, COPPER, RED_GL, detail=detail)
    gk.spire_up(hull, glow, 'keep-spire-b', (49.5, 25.0, -2.2),
                10.5, 1.2, hmat, gmat, DARK_IRON, GUNMETAL, AMBER_GL, detail=detail)

    # Stacked seized red cargo containers hanging off the lower starboard keep
    gk.box(hull, 'cargo-deck', (44.0, -23.5, 4.0), (18.0, 3.4, 15.0),
           hmat, color=GUNMETAL, bevel=0.20 if detail >= 2 else 0.0)
    for row in range(2):
        for col_i in range(3):
            cx = 38.0 + col_i * 5.2
            cy = -19.2 + row * 4.2
            cz = 6.2 if (row + col_i) % 2 == 0 else 2.0
            gk.box(hull, f'seized-crate-{row}-{col_i}', (cx, cy, cz), (4.4, 3.4, 7.6),
                   hmat, color=TALLY_RED if (row + col_i) % 2 == 0 else DRIED_RED,
                   bevel=0.12 if detail >= 2 else 0.0)

    # Toll-keep glowing orange command slits
    gk.window_strip(glow, 'keep-win-1', (42.0, 6.0, 6.3), (50.5, 6.0, 6.3),
                    5, (1.1, 0.65, 0.4), gmat, AMBER_GL)
    gk.window_strip(glow, 'keep-win-2', (42.0, 14.0, 6.3), (50.5, 14.0, 6.3),
                    5, (1.1, 0.65, 0.4), gmat, FIRE_GL)
    gk.window_strip(glow, 'keep-win-b', (42.0, 10.0, -6.3), (50.5, 10.0, -6.3),
                    5, (1.1, 0.65, 0.4), gmat, AMBER_GL)

    # =========================================================================
    # 3. ASYMMETRIC PORT (-X) BOARDING / GRAPPLING BOOM & BEACON CAGE
    # =========================================================================
    gk.box(hull, 'port-mount', (-41.5, 2.0, 0.0), (9.0, 14.0, 11.0),
           hmat, color=GUNMETAL, bevel=0.24 if detail >= 2 else 0.0)
    # Long protruding port boarding/grappling truss arm reaching to x = -55
    gk.truss_span(hull, 'port-boom', (-43.0, 2.0, 0.0), (-55.0, 2.0, 0.0),
                  3.2, 3.6, 4, 0.45, hmat, color=COPPER, detail=detail)
    gk.box(hull, 'port-claw-u', (-53.5, 5.4, 0.0), (4.5, 1.8, 3.6),
           hmat, color=TALLY_RED, bevel=0.10 if detail >= 2 else 0.0)
    gk.box(hull, 'port-claw-d', (-53.5, -1.4, 0.0), (4.5, 1.8, 3.6),
           hmat, color=TALLY_RED, bevel=0.10 if detail >= 2 else 0.0)
    gk.box(glow, 'port-beacon-cage', (-55.2, 2.0, 0.0), (1.4, 2.4, 2.4),
           gmat, color=RED_GL, role='emissive')
    # Vertical tally spine on top of port mount
    gk.spire_up(hull, glow, 'port-mast', (-42.0, 9.0, 0.0),
                12.0, 1.4, hmat, gmat, DARK_IRON, TALLY_RED, AMBER_GL, detail=detail)

    # Lower armored keel counterweight under the ring
    gk.box(hull, 'ventral-keel', (4.0, -40.8, 0.0), (26.0, 5.4, 12.0),
           hmat, color=DARK_IRON, bevel=0.24 if detail >= 2 else 0.0)
    gk.box(hull, 'ventral-stripe', (4.0, -40.8, 6.2), (20.0, 2.2, 0.8),
           hmat, color=TALLY_RED)

    # =========================================================================
    # 4. ROTATING SHUTTER & FIERY AMBER-GOLD APERTURE FIELD
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'rl-shutter', 29.0, 12,
                     hmat, gmat, DARK_IRON, AMBER_GL, z=-1.2,
                     vane_len=2.5, vane_w=1.8, vane_d=1.8, detail=detail)
    gk.energy_torus(field, 'rl-amber-f', 28.6, 0.85, fmat, color=AMBER_GL,
                    loc=(0, 0, 1.6), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'rl-amber-b', 27.8, 0.70, fmat, color=FIRE_GL,
                    loc=(0, 0, -2.5), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (45.0, 40.0, 2.2)}
