"""Independent Frontier Jump Gate — secondhand Guild space-frame ring with
lashed-up modular frontier utility cabins, relay dish, docking stanchions,
weathered industrial steel plating, and warm amber work lamps.
"""
import math
import gate_kit as gk

STEEL_DK   = '#35393E'
STEEL_MID  = '#5C636B'
STEEL_LT   = '#828B94'
OCHRE      = '#B8843B'
RUST_PATCH = '#8C4E38'
AMBER_GL   = '#FFC86A'
WARM_GL    = '#FFE8B0'
CYAN_GL    = '#8FD8E8'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    segs = 44 if detail >= 3 else (30 if detail >= 2 else 18)
    bev = 0.28 if detail >= 2 else 0.0

    # =========================================================================
    # 1. SECONDHAND GUILD STRUCTURAL RING (open truss + bolted utility plates)
    # =========================================================================
    gk.bore_ring(hull, 'indy-inner', 29.8, 34.4, 9.8, hmat, color=STEEL_DK, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'indy-outer-track', 36.2, 38.4, 5.2, hmat, color=STEEL_MID, z=0.0, segs=segs, bevel=0.18 if detail >= 2 else 0.0)

    # 16 structural frame ribs bridging inner bore ring to outer service track
    for i in range(16):
        th = (2.0 * math.pi) * (i / 16.0)
        gk.radial_block(hull, f'indy-rib-{i}', 34.8, th, 0.0, 8.2, 1.6, 10.6,
                        hmat, color=STEEL_MID if i % 2 == 0 else STEEL_DK,
                        bevel=0.10 if detail >= 2 else 0.0)
        # Occasional weathered ochre/rust replacement hull plate
        if i % 3 == 0:
            a0 = th + 0.04
            a1 = th + (2.0 * math.pi / 16.0) - 0.04
            gk.bore_ring(hull, f'indy-plate-{i}', 34.0, 38.6, 8.6, hmat,
                         color=OCHRE if i % 6 == 0 else RUST_PATCH, z=0.0,
                         segs=3, bevel=0.12 if detail >= 2 else 0.0,
                         arc_start=a0, arc_end=a1)

    # =========================================================================
    # 2. LASHED-UP FRONTIER UTILITY CABINS, RELAY DISH & STANCHION PIERS
    # =========================================================================
    # Port-side control & customs shack bolted onto the ring
    gk.box(hull, 'customs-hub', (-41.5, -4.0, 0.0), (11.5, 16.0, 11.0),
           hmat, color=STEEL_MID, bevel=0.22 if detail >= 2 else 0.0)
    gk.box(hull, 'customs-cap', (-43.0, 5.2, 0.0), (8.2, 4.2, 8.0),
           hmat, color=OCHRE, bevel=0.14 if detail >= 2 else 0.0)
    gk.window_strip(glow, 'customs-win-f', (-45.0, -2.0, 5.7), (-38.0, -2.0, 5.7),
                    4, (1.1, 0.75, 0.35), gmat, AMBER_GL)
    gk.window_strip(glow, 'customs-win-b', (-45.0, -2.0, -5.7), (-38.0, -2.0, -5.7),
                    4, (1.1, 0.75, 0.35), gmat, WARM_GL)
    # Frontier relay antenna mast on port cabin
    gk.spire_up(hull, glow, 'indy-relay-mast', (-43.0, 7.2, 0.0),
                14.5, 1.5, hmat, gmat, STEEL_DK, STEEL_LT, AMBER_GL, detail=detail)

    # Starboard-side fuel-tank rack & utility docking boom
    gk.box(hull, 'stbd-frame', (41.5, -6.0, 0.0), (10.0, 18.0, 10.0),
           hmat, color=STEEL_DK, bevel=0.20 if detail >= 2 else 0.0)
    for ti in range(3):
        gk.prism_y(hull, f'fuel-drum-{ti}', (44.0, -6.0, -3.4 + ti * 3.4),
                   1.5, 1.5, 12.0, 10 if detail >= 2 else 6, hmat,
                   color=STEEL_LT if ti != 1 else OCHRE, bevel=0.08 if detail >= 2 else 0.0)
    gk.truss_span(hull, 'stbd-boom', (42.0, 4.0, 0.0), (53.0, 10.0, 0.0),
                  2.0, 2.0, 4, 0.32, hmat, color=STEEL_MID, detail=detail)
    gk.box(glow, 'stbd-boom-lamp', (53.2, 10.2, 0.0), (1.1, 1.1, 1.1),
           gmat, color=AMBER_GL, role='emissive')

    # Practical lower docking & traffic-control apron bridge
    gk.box(hull, 'lower-bridge', (0.0, -38.8, 0.0), (54.0, 4.4, 15.0),
           hmat, color=STEEL_DK, bevel=0.24 if detail >= 2 else 0.0)
    gk.box(hull, 'lower-cabin', (0.0, -35.4, 0.0), (24.0, 3.2, 11.0),
           hmat, color=STEEL_LT, bevel=0.16 if detail >= 2 else 0.0)
    gk.window_strip(glow, 'bridge-lights-f', (-22.0, -38.8, 7.8), (22.0, -38.8, 7.8),
                    9 if detail >= 2 else 5, (1.4, 0.55, 0.35), gmat, AMBER_GL)

    # Dorsal warning beacon stanchion
    gk.box(hull, 'top-stanchion', (0.0, 40.5, 0.0), (12.0, 4.0, 7.4),
           hmat, color=STEEL_MID, bevel=0.18 if detail >= 2 else 0.0)
    gk.spire_up(hull, glow, 'top-beacon', (0.0, 42.5, 0.0),
                9.5, 1.4, hmat, gmat, STEEL_DK, OCHRE, AMBER_GL, detail=detail)

    # Warm nav lamp arc around ring face
    gk.window_arc(glow, 'indy-nav-f', 35.0, 5.2, 16 if detail >= 2 else 8,
                  1.2, 0.55, 0.35, gmat, AMBER_GL)
    gk.window_arc(glow, 'indy-nav-b', 35.0, -5.2, 16 if detail >= 2 else 8,
                  1.2, 0.55, 0.35, gmat, WARM_GL)

    # =========================================================================
    # 3. ROTATING WORK SHUTTER & DIM AMBER-CYAN THROAT
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'indy-shutter', 29.0, 10,
                     hmat, gmat, STEEL_MID, AMBER_GL, z=-1.0,
                     vane_len=2.4, vane_w=1.5, vane_d=1.5, detail=detail)
    gk.energy_torus(field, 'indy-field-f', 28.6, 0.65, fmat, color=CYAN_GL,
                    loc=(0, 0, 1.6), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (0.0, 52.0, 0.0)}
