"""Independent Frontier Jump Gate — secondhand Guild open space-frame ring with
lashed-up modular frontier utility cabins, needle relay mast, slender fuel-drum
rack, lattice docking boom, and warm amber work lamps.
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

    segs = 48 if detail >= 3 else (32 if detail >= 2 else 18)
    bev = 0.10 if detail >= 2 else 0.0

    # =========================================================================
    # 1. SECONDHAND GUILD OPEN SPACE-FRAME RING (true exposed lattice truss!)
    # =========================================================================
    gk.bore_ring(hull, 'indy-inner', 29.8, 31.6, 4.4, hmat, color=STEEL_DK, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'indy-outer-track', 34.4, 35.6, 2.8, hmat, color=STEEL_MID, z=0.0, segs=segs, bevel=0.07 if detail >= 2 else 0.0)
    # Exposed diagonal space-frame truss spanning the open gap between rails
    gk.open_truss_ring(hull, 'indy-truss', 31.4, 34.6, 2.0, 24, 0.17,
                       hmat, color=STEEL_MID, detail=detail)

    # 16 slender structural frame ribs + occasional weathered patch hull plates
    for i in range(16):
        th = (2.0 * math.pi) * (i / 16.0)
        gk.radial_block(hull, f'indy-rib-{i}', 32.8, th, 0.0, 6.0, 0.60, 4.8,
                        hmat, color=STEEL_MID if i % 2 == 0 else STEEL_DK,
                        bevel=0.04 if detail >= 2 else 0.0)
        if i % 3 == 0:
            a0 = th + 0.05
            a1 = th + (2.0 * math.pi / 16.0) - 0.05
            gk.bore_ring(hull, f'indy-plate-{i}', 33.4, 35.8, 4.0, hmat,
                         color=OCHRE if i % 6 == 0 else RUST_PATCH, z=0.0,
                         segs=3, bevel=0.05 if detail >= 2 else 0.0,
                         arc_start=a0, arc_end=a1)

    # =========================================================================
    # 2. LASHED-UP FRONTIER UTILITY CABINS, RELAY MAST & LATTICE BOOM
    # =========================================================================
    # Port-side control & customs shack bolted onto the ring
    gk.box(hull, 'customs-hub', (-38.6, -3.5, 0.0), (5.8, 12.5, 5.4),
           hmat, color=STEEL_MID, bevel=0.08 if detail >= 2 else 0.0)
    gk.box(hull, 'customs-cap', (-39.4, 3.8, 0.0), (4.4, 2.2, 4.2),
           hmat, color=OCHRE, bevel=0.06 if detail >= 2 else 0.0)
    gk.window_strip(glow, 'customs-win-f', (-40.6, -2.0, 2.8), (-36.6, -2.0, 2.8),
                    5, (0.45, 0.32, 0.16), gmat, AMBER_GL)
    gk.window_strip(glow, 'customs-win-b', (-40.6, -2.0, -2.8), (-36.6, -2.0, -2.8),
                    5, (0.45, 0.32, 0.16), gmat, WARM_GL)
    # Tall slender frontier relay antenna mast on port cabin
    gk.spire_up(hull, glow, 'indy-relay-mast', (-39.4, 4.9, 0.0),
                16.5, 0.95, hmat, gmat, STEEL_DK, STEEL_LT, AMBER_GL, detail=detail)

    # Starboard-side fuel-tank rack & open lattice utility docking boom
    gk.box(hull, 'stbd-frame', (38.4, -5.0, 0.0), (5.0, 13.5, 5.2),
           hmat, color=STEEL_DK, bevel=0.08 if detail >= 2 else 0.0)
    for ti in range(3):
        gk.prism_y(hull, f'fuel-drum-{ti}', (40.2, -5.0, -1.9 + ti * 1.9),
                   0.82, 0.82, 10.5, 10 if detail >= 2 else 6, hmat,
                   color=STEEL_LT if ti != 1 else OCHRE, bevel=0.04 if detail >= 2 else 0.0)
    gk.truss_span(hull, 'stbd-boom', (38.8, 3.0, 0.0), (53.5, 10.0, 0.0),
                  1.15, 1.15, 6, 0.16, hmat, color=STEEL_MID, detail=detail)
    gk.box(glow, 'stbd-boom-lamp', (53.7, 10.1, 0.0), (0.48, 0.48, 0.48),
           gmat, color=AMBER_GL, role='emissive')

    # Thin practical lower docking & traffic-control bridge
    gk.box(hull, 'lower-bridge', (0.0, -36.5, 0.0), (54.0, 1.6, 10.2),
           hmat, color=STEEL_DK, bevel=0.08 if detail >= 2 else 0.0)
    gk.box(hull, 'lower-cabin', (0.0, -35.0, 0.0), (22.0, 1.5, 6.8),
           hmat, color=STEEL_LT, bevel=0.06 if detail >= 2 else 0.0)
    gk.window_strip(glow, 'bridge-lights-f', (-24.0, -36.5, 5.2), (24.0, -36.5, 5.2),
                    16 if detail >= 2 else 7, (0.50, 0.22, 0.16), gmat, AMBER_GL)

    # Sleek dorsal warning beacon stanchion
    gk.box(hull, 'top-stanchion', (0.0, 36.8, 0.0), (8.2, 1.8, 3.8),
           hmat, color=STEEL_MID, bevel=0.07 if detail >= 2 else 0.0)
    gk.spire_up(hull, glow, 'top-beacon', (0.0, 37.7, 0.0),
                14.2, 0.95, hmat, gmat, STEEL_DK, OCHRE, AMBER_GL, detail=detail)

    # Fine warm nav lamp arc around ring face
    gk.window_arc(glow, 'indy-nav-f', 34.8, 1.6, 24 if detail >= 2 else 10,
                  0.52, 0.24, 0.16, gmat, AMBER_GL)
    gk.window_arc(glow, 'indy-nav-b', 34.8, -1.6, 24 if detail >= 2 else 10,
                  0.52, 0.24, 0.16, gmat, WARM_GL)

    # =========================================================================
    # 3. PRECISION WORK SHUTTER & HAIRLINE CYAN THROAT RIM
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'indy-shutter', 29.0, 12,
                     hmat, gmat, STEEL_MID, AMBER_GL, z=-0.6,
                     vane_len=1.55, vane_w=0.60, vane_d=0.66, detail=detail)
    gk.energy_torus(field, 'indy-field-f', 28.6, 0.24, fmat, color=CYAN_GL,
                    loc=(0, 0, 1.0), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (0.0, 52.0, 0.0)}
