"""Lamplighter Guild Jump Gate — iconic standing heavy industrial maintenance
ring with yellow/black hazard gantry frames, radial service crane booms,
spherical propellant/relay depots, sodium-amber lamps, and blue-white throat.

Reference: docs/FactionExamples/10-lamplighter-guild-jump-gate.png
"""
import math
import gate_kit as gk

STEEL_DK   = '#2F3338'
STEEL_MID  = '#545A62'
BRASS      = '#9A7B3E'
HAZARD_YEL = '#E2A829'
HAZARD_BLK = '#232426'
SODIUM_GL  = '#FFBE55'
WARM_GL    = '#FFE4A8'
THROAT_GL  = '#9AD8FF'
WHITE_GL   = '#ECF7FF'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    segs = 48 if detail >= 3 else (32 if detail >= 2 else 20)
    bev = 0.32 if detail >= 2 else 0.0

    # =========================================================================
    # 1. HEAVY CONCENTRIC GUILD SERVICE RING & DEEP NESTED THROAT
    # =========================================================================
    gk.bore_ring(hull, 'guild-core', 30.0, 36.8, 12.6, hmat, color=STEEL_DK, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'guild-outer', 36.2, 40.6, 8.8, hmat, color=STEEL_MID, z=0.0, segs=segs, bevel=bev)
    # Recessed stepped service throat collars (deep blue-white tunnel read!)
    gk.bore_ring(hull, 'throat-f', 29.2, 32.4, 2.8, hmat, color=BRASS, z=5.8, segs=segs, bevel=0.16 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'throat-b', 29.2, 32.4, 2.8, hmat, color=BRASS, z=-5.8, segs=segs, bevel=0.16 if detail >= 2 else 0.0)

    # Alternating yellow/black hazard gantry clamp ribs all around the ring (20 ribs!)
    n_ribs = 20 if detail >= 2 else 10
    for i in range(n_ribs):
        th = (2.0 * math.pi) * (i / float(n_ribs))
        col = HAZARD_YEL if i % 2 == 0 else HAZARD_BLK
        gk.radial_block(hull, f'gantry-rib-{i}', 38.6, th, 0.0, 6.2, 2.1, 13.6,
                        hmat, color=col, bevel=0.14 if detail >= 2 else 0.0)
        # Sodium-amber work floodlight mounted on every yellow rib
        if detail >= 2 and i % 2 == 0:
            gk.radial_block(glow, f'rib-flood-f-{i}', 39.2, th, 7.0,
                            1.1, 1.8, 0.45, gmat, color=SODIUM_GL, role='emissive')
            gk.radial_block(glow, f'rib-flood-b-{i}', 39.2, th, -7.0,
                            1.1, 1.8, 0.45, gmat, color=WARM_GL, role='emissive')

    # Iconic Lamplighter lamp-crown gantry arches capping the dorsal rim
    gk.bore_ring(hull, 'crown-arch', 41.2, 43.2, 4.4, hmat, color=HAZARD_YEL, z=0.0,
                 segs=16 if detail >= 2 else 8, bevel=0.12 if detail >= 2 else 0.0,
                 arc_start=math.pi * 0.22, arc_end=math.pi * 0.78)
    gk.window_arc(glow, 'crown-lamps', 43.6, 0.0, 11 if detail >= 2 else 6,
                  1.5, 1.2, 1.6, gmat, SODIUM_GL, a0=math.pi * 0.26, a1=math.pi * 0.74)
    # Central Guild relay lantern spire at top (+Y)
    gk.spire_up(hull, glow, 'guild-relay-spire', (0.0, 43.0, 0.0),
                12.5, 1.8, hmat, gmat, STEEL_DK, HAZARD_YEL, SODIUM_GL, detail=detail)

    # =========================================================================
    # 2. MASSIVE PORT & STARBOARD INDUSTRIAL GANTRY CRANES (iconic crane boom!)
    # =========================================================================
    # Huge cantilevered port service crane boom extending out to x = -55
    gk.box(hull, 'crane-mount-l', (-42.0, 4.0, 0.0), (8.2, 14.0, 11.4),
           hmat, color=STEEL_MID, bevel=0.22 if detail >= 2 else 0.0)
    gk.box(hull, 'crane-stripe-l', (-42.0, 4.0, 5.9), (6.4, 10.0, 0.6),
           hmat, color=HAZARD_YEL)
    gk.gantry_crane(hull, glow, 'guild-crane-l', (-43.0, 8.0, 0.0), (-0.95, 0.28, 0.0), 13.5,
                    hmat, gmat, HAZARD_YEL, STEEL_DK, SODIUM_GL, detail=detail)

    # Starboard service gantry tower & spare-ring hoist arm
    gk.box(hull, 'crane-mount-r', (42.5, 2.0, 0.0), (9.0, 18.0, 12.0),
           hmat, color=STEEL_MID, bevel=0.22 if detail >= 2 else 0.0)
    gk.box(hull, 'crane-stripe-r', (42.5, 2.0, 6.2), (6.8, 12.0, 0.6),
           hmat, color=HAZARD_YEL)
    gk.gantry_crane(hull, glow, 'guild-crane-r', (44.0, 9.0, 0.0), (0.90, 0.42, 0.0), 12.0,
                    hmat, gmat, BRASS, HAZARD_BLK, WARM_GL, detail=detail)

    # =========================================================================
    # 3. BASE MAINTENANCE DEPOT, SPHERICAL TANKS & TUG SERVICE DECK
    # =========================================================================
    gk.box(hull, 'depot-deck', (0.0, -39.5, 0.0), (84.0, 4.8, 22.0),
           hmat, color=STEEL_DK, bevel=0.28 if detail >= 2 else 0.0)
    gk.box(hull, 'depot-pad', (0.0, -36.2, 2.0), (66.0, 2.6, 18.0),
           hmat, color=STEEL_MID, bevel=0.20 if detail >= 2 else 0.0)
    # Yellow hazard docking curb strips
    for side in (-1, 1):
        gk.box(hull, f'hazard-curb-{side}', (side * 22.0, -34.6, 10.4), (20.0, 1.0, 1.4),
               hmat, color=HAZARD_YEL)
        # Iconic spherical Guild propellant / relay depot domes on lower flanks!
        gk.sphere(hull, f'depot-dome-{side}', (side * 34.0, -32.2, 0.0), 5.6,
                  hmat, color=BRASS if side > 0 else STEEL_MID,
                  u_segs=16 if detail >= 2 else 10, v_rings=10 if detail >= 2 else 6)
        gk.bore_ring(hull, f'dome-band-{side}', 35.0, 36.2, 1.0, hmat, color=HAZARD_YEL,
                     z=0.0, segs=6, bevel=0.0, arc_start=0.0, arc_end=0.15)  # minimal accent
        # Diagonal truss struts bracing depot deck to ring
        gk.truss_span(hull, f'depot-brace-{side}',
                      (side * 28.0, -36.0, 0.0), (side * 36.0, -16.0, 0.0),
                      2.4, 2.4, 4, 0.36, hmat, color=STEEL_DK, detail=detail)

    gk.window_strip(glow, 'depot-lamps-f', (-36.0, -37.2, 11.2), (36.0, -37.2, 11.2),
                    15 if detail >= 2 else 8, (1.4, 0.65, 0.4), gmat, SODIUM_GL)
    gk.window_strip(glow, 'depot-lamps-b', (-36.0, -37.2, -11.2), (36.0, -37.2, -11.2),
                    15 if detail >= 2 else 8, (1.4, 0.65, 0.4), gmat, WARM_GL)

    # =========================================================================
    # 4. ROTATING SERVICE SHUTTER & DEEP BLUE-WHITE THROAT FIELD
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'lamp-shutter', 29.0, 16,
                     hmat, gmat, HAZARD_YEL, WHITE_GL, z=-1.0,
                     vane_len=2.6, vane_w=1.6, vane_d=1.8, detail=detail)
    gk.energy_torus(field, 'lamp-throat-f', 28.6, 0.85, fmat, color=THROAT_GL,
                    loc=(0, 0, 2.2), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'lamp-throat-b', 27.8, 0.72, fmat, color=WHITE_GL,
                    loc=(0, 0, -2.6), major_segs=segs, minor_segs=8)

    return {'beacon_pos': (0.0, 55.5, 0.0)}
