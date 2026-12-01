"""Lamplighter Guild Jump Gate — iconic standing industrial open-truss service
ring with crisp yellow/black hazard gantry frames, delicate cantilevered crane
booms, spherical propellant depots, sodium-amber lamps, and crisp blue throat.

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

    segs = 52 if detail >= 3 else (32 if detail >= 2 else 20)
    bev = 0.11 if detail >= 2 else 0.0

    # =========================================================================
    # 1. SLENDER TWIN-RAIL GUILD SERVICE RING & OPEN HAZARD GANTRY TRUSS
    # =========================================================================
    gk.bore_ring(hull, 'guild-core', 29.8, 32.0, 5.2, hmat, color=STEEL_DK, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'guild-outer', 34.4, 36.2, 3.8, hmat, color=STEEL_MID, z=0.0, segs=segs, bevel=bev)
    gk.open_truss_ring(hull, 'guild-truss', 31.8, 34.6, 2.4, 24, 0.19,
                       hmat, color=STEEL_DK, detail=detail)
    # Recessed stepped brass throat collars
    gk.bore_ring(hull, 'throat-f', 29.2, 30.8, 1.3, hmat, color=BRASS, z=2.4, segs=segs, bevel=0.06 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'throat-b', 29.2, 30.8, 1.3, hmat, color=BRASS, z=-2.4, segs=segs, bevel=0.06 if detail >= 2 else 0.0)

    # 24 crisp slender alternating yellow/black hazard gantry clamp frames
    n_ribs = 24 if detail >= 2 else 12
    for i in range(n_ribs):
        th = (2.0 * math.pi) * (i / float(n_ribs))
        col = HAZARD_YEL if i % 2 == 0 else HAZARD_BLK
        gk.radial_block(hull, f'gantry-rib-{i}', 33.4, th, 0.0, 6.8, 0.72, 5.8,
                        hmat, color=col, bevel=0.05 if detail >= 2 else 0.0)
        # Fine sodium-amber work floodlight mounted on every yellow rib
        if detail >= 2 and i % 2 == 0:
            gk.radial_block(glow, f'rib-flood-f-{i}', 35.6, th, 3.0,
                            0.42, 0.78, 0.18, gmat, color=SODIUM_GL, role='emissive')
            gk.radial_block(glow, f'rib-flood-b-{i}', 35.6, th, -3.0,
                            0.42, 0.78, 0.18, gmat, color=WARM_GL, role='emissive')

    # Iconic Lamplighter slender lamp-crown gantry arch capping the dorsal rim
    gk.bore_ring(hull, 'crown-arch', 38.4, 39.4, 1.8, hmat, color=HAZARD_YEL, z=0.0,
                 segs=20 if detail >= 2 else 10, bevel=0.05 if detail >= 2 else 0.0,
                 arc_start=math.pi * 0.22, arc_end=math.pi * 0.78)
    for k in range(7):
        th = math.pi * (0.24 + 0.52 * (k / 6.0))
        c, s = math.cos(th), math.sin(th)
        gk.strut(hull, f'crown-post-{k}', (36.0 * c, 36.0 * s, 0.0), (38.8 * c, 38.8 * s, 0.0),
                 0.24, hmat, color=STEEL_DK, sides=4)
    gk.window_arc(glow, 'crown-lamps', 39.7, 0.0, 15 if detail >= 2 else 7,
                  0.62, 0.45, 0.58, gmat, SODIUM_GL, a0=math.pi * 0.25, a1=math.pi * 0.75)
    # Tall needle Guild relay lantern spire at top (+Y)
    gk.spire_up(hull, glow, 'guild-relay-spire', (0.0, 39.4, 0.0),
                16.0, 1.25, hmat, gmat, STEEL_DK, HAZARD_YEL, SODIUM_GL, detail=detail)

    # =========================================================================
    # 2. SLEEK PORT & STARBOARD INDUSTRIAL LATTICE GANTRY CRANES
    # =========================================================================
    gk.box(hull, 'crane-mount-l', (-38.8, 4.0, 0.0), (4.8, 11.5, 5.4),
           hmat, color=STEEL_MID, bevel=0.09 if detail >= 2 else 0.0)
    gk.box(hull, 'crane-stripe-l', (-38.8, 4.0, 2.8), (3.4, 8.2, 0.28),
           hmat, color=HAZARD_YEL)
    gk.gantry_crane(hull, glow, 'guild-crane-l', (-40.2, 7.2, 0.0), (-0.95, 0.28, 0.0), 15.2,
                    hmat, gmat, HAZARD_YEL, STEEL_DK, SODIUM_GL, detail=detail)

    gk.box(hull, 'crane-mount-r', (39.0, 2.5, 0.0), (5.2, 13.5, 5.6),
           hmat, color=STEEL_MID, bevel=0.09 if detail >= 2 else 0.0)
    gk.box(hull, 'crane-stripe-r', (39.0, 2.5, 2.9), (3.6, 9.6, 0.28),
           hmat, color=HAZARD_YEL)
    gk.gantry_crane(hull, glow, 'guild-crane-r', (40.5, 8.0, 0.0), (0.90, 0.42, 0.0), 14.2,
                    hmat, gmat, BRASS, HAZARD_BLK, WARM_GL, detail=detail)

    # =========================================================================
    # 3. THIN CANTILEVERED MAINTENANCE DEPOT, PROPELLANT SPHERES & TUG DECK
    # =========================================================================
    gk.box(hull, 'depot-deck', (0.0, -36.8, 0.0), (82.0, 1.7, 14.5),
           hmat, color=STEEL_DK, bevel=0.09 if detail >= 2 else 0.0)
    gk.box(hull, 'depot-pad', (0.0, -35.5, 1.2), (64.0, 1.1, 11.5),
           hmat, color=STEEL_MID, bevel=0.07 if detail >= 2 else 0.0)
    for side in (-1, 1):
        gk.box(hull, f'hazard-curb-{side}', (side * 21.0, -34.8, 6.8), (19.0, 0.45, 0.65),
               hmat, color=HAZARD_YEL)
        # Refined spherical Guild propellant / relay depot domes on lower flanks
        gk.sphere(hull, f'depot-dome-{side}', (side * 33.5, -32.6, 0.0), 3.3,
                  hmat, color=BRASS if side > 0 else STEEL_MID,
                  u_segs=16 if detail >= 2 else 10, v_rings=10 if detail >= 2 else 6)
        gk.box(hull, f'dome-collar-{side}', (side * 33.5, -32.6, 0.0), (6.9, 0.55, 6.9),
               hmat, color=HAZARD_YEL, bevel=0.04 if detail >= 2 else 0.0)
        # Delicate open truss struts bracing depot deck up to ring haunches
        gk.truss_span(hull, f'depot-brace-{side}',
                      (side * 28.0, -35.4, 0.0), (side * 34.0, -16.0, 0.0),
                      1.35, 1.35, 6, 0.17, hmat, color=STEEL_DK, detail=detail)

    gk.window_strip(glow, 'depot-lamps-f', (-39.0, -36.5, 7.4), (39.0, -36.5, 7.4),
                    24 if detail >= 2 else 10, (0.55, 0.24, 0.16), gmat, SODIUM_GL)
    gk.window_strip(glow, 'depot-lamps-b', (-39.0, -36.5, -7.4), (39.0, -36.5, -7.4),
                    24 if detail >= 2 else 10, (0.55, 0.24, 0.16), gmat, WARM_GL)

    # =========================================================================
    # 4. PRECISION SERVICE SHUTTER & HAIRLINE BLUE-WHITE THROAT FIELD
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'lamp-shutter', 29.0, 16,
                     hmat, gmat, HAZARD_YEL, WHITE_GL, z=-0.6,
                     vane_len=1.6, vane_w=0.64, vane_d=0.70, detail=detail)
    gk.energy_torus(field, 'lamp-throat-f', 28.6, 0.28, fmat, color=THROAT_GL,
                    loc=(0, 0, 1.1), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'lamp-throat-b', 28.0, 0.22, fmat, color=WHITE_GL,
                    loc=(0, 0, -1.4), major_segs=segs, minor_segs=8)

    return {'beacon_pos': (0.0, 55.5, 0.0)}
