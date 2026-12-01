"""Ferrous Hegemony Jump Gate — monumental circular fortress-bastion ring with
four cardinal armored bastion towers, crimson command bands, and ice-blue bore.

Reference: docs/FactionExamples/02-ferrous-hegemony-jump-gate.png
"""
import math
import gate_kit as gk

GUNMETAL   = '#474C52'
IRON_DARK  = '#2A2E33'
ARMOR_LT   = '#757B82'
CRIMSON    = '#9E2A2B'
CRIMSON_GL = '#FF4D4D'
ICE_GL     = '#A8D8FF'
WHITE_GL   = '#E8F4FF'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    segs = 48 if detail >= 3 else (32 if detail >= 2 else 20)
    bev = 0.38 if detail >= 2 else 0.0

    # =========================================================================
    # 1. HEAVY CONCENTRIC FORTRESS RING (tiered armored citadel ring!)
    # =========================================================================
    gk.bore_ring(hull, 'ring-core', 30.2, 37.8, 12.0, hmat, color=GUNMETAL, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'ring-collar-f', 29.5, 33.4, 3.0, hmat, color=IRON_DARK, z=5.4, segs=segs, bevel=0.22 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'ring-collar-b', 29.5, 33.4, 3.0, hmat, color=IRON_DARK, z=-5.4, segs=segs, bevel=0.22 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'ring-armor-outer', 36.4, 40.6, 7.6, hmat, color=ARMOR_LT, z=0.0, segs=segs, bevel=bev)
    # Recessed crimson Hegemony livery rings on front & rear faces
    gk.bore_ring(hull, 'ring-crimson-f', 34.4, 36.2, 1.2, hmat, color=CRIMSON, z=5.8, segs=segs, bevel=0.08 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'ring-crimson-b', 34.4, 36.2, 1.2, hmat, color=CRIMSON, z=-5.8, segs=segs, bevel=0.08 if detail >= 2 else 0.0)

    # Heavy radial armored rib clamps around the perimeter (16 ribs)
    gk.radial_rib_ring(hull, 'ring-rib', 30.0, 41.6, 13.2, 16 if detail >= 2 else 8, 2.3,
                       hmat, color=IRON_DARK, z=0.0, angle_offset=math.pi / 16.0,
                       bevel=0.16 if detail >= 2 else 0.0)

    # Diagonal secondary battery blisters at 45°, 135°, 225°, 315°
    for k in range(4):
        th = (k + 0.5) * (math.pi * 0.5)
        gk.radial_block(hull, f'battery-{k}', 41.8, th, 0.0, 5.4, 9.6, 10.4,
                        hmat, color=GUNMETAL, bevel=0.24 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'battery-cap-{k}', 44.8, th, 0.0, 2.4, 6.2, 7.0,
                        hmat, color=CRIMSON, bevel=0.14 if detail >= 2 else 0.0)
        if detail >= 2:
            for sz in (5.2, -5.2):
                gk.radial_block(glow, f'battery-gl-{k}-{int(sz)}', 42.2, th, sz,
                                1.1, 4.8, 0.45, gmat, color=ICE_GL, role='emissive')

    # =========================================================================
    # 2. FOUR MONUMENTAL CARDINAL ARMORED BASTIONS (N, S, E, W — iconic cross!)
    # =========================================================================
    # Dorsal (+Y) & Ventral (-Y) command citadel towers
    for sign, tag in ((1, 'north'), (-1, 'south')):
        th = math.pi * 0.5 if sign > 0 else -math.pi * 0.5
        gk.radial_pylon(hull, glow, f'bastion-{tag}', 38.0, th, 14.5, 13.5, 13.0,
                        hmat, gmat, GUNMETAL, ARMOR_LT, CRIMSON_GL, z=0.0, detail=detail)
        # Flanking buttress cheek plates on each vertical citadel
        for side in (-1, 1):
            gk.box(hull, f'cheek-{tag}-{side}', (side * 8.2, sign * 42.5, 0.0), (4.8, 9.5, 9.2),
                   hmat, color=IRON_DARK, bevel=0.20 if detail >= 2 else 0.0)
            gk.box(hull, f'cheek-trim-{tag}-{side}', (side * 8.2, sign * 44.5, 4.8), (3.4, 5.0, 1.0),
                   hmat, color=CRIMSON, bevel=0.08 if detail >= 2 else 0.0)
            if detail >= 2:
                gk.window_strip(glow, f'cheek-win-{tag}-{side}',
                                (side * 8.2, sign * 39.5, 4.8), (side * 8.2, sign * 45.5, 4.8),
                                4, (1.4, 0.45, 0.4), gmat, WHITE_GL)

    # Port (-X) & Starboard (+X) horizontal armored parade-dock bastion arms!
    for sign, tag in ((1, 'east'), (-1, 'west')):
        th = 0.0 if sign > 0 else math.pi
        gk.radial_pylon(hull, glow, f'bastion-{tag}', 38.0, th, 15.0, 12.0, 12.6,
                        hmat, gmat, GUNMETAL, ARMOR_LT, CRIMSON_GL, z=0.0, detail=detail)
        # Heavy parade-dock quay arms projecting forward (+Z) and aft (-Z) from the wingtips
        wx = sign * 46.5
        gk.box(hull, f'dock-arm-{tag}', (wx, 0.0, 0.0), (7.6, 8.6, 22.0),
               hmat, color=IRON_DARK, bevel=0.22 if detail >= 2 else 0.0)
        gk.box(hull, f'dock-cap-{tag}', (wx, 0.0, 11.4), (5.6, 6.2, 2.2),
               hmat, color=ARMOR_LT, bevel=0.14 if detail >= 2 else 0.0)
        gk.box(hull, f'dock-cap-b-{tag}', (wx, 0.0, -11.4), (5.6, 6.2, 2.2),
               hmat, color=ARMOR_LT, bevel=0.14 if detail >= 2 else 0.0)
        # Tall dorsal crimson-tipped comms/radar masts on each horizontal bastion
        gk.spire_up(hull, glow, f'wing-mast-{tag}', (wx, 4.4, 0.0),
                    12.5, 1.5, hmat, gmat, IRON_DARK, ARMOR_LT, CRIMSON_GL, detail=detail)
        if detail >= 2:
            gk.window_strip(glow, f'arm-lights-f-{tag}',
                            (wx, 2.6, 3.0), (wx, 2.6, 10.5),
                            5, (1.2, 0.45, 0.55), gmat, ICE_GL)
            gk.window_strip(glow, f'arm-lights-b-{tag}',
                            (wx, -2.6, -3.0), (wx, -2.6, -10.5),
                            5, (1.2, 0.45, 0.55), gmat, ICE_GL)

    # =========================================================================
    # 3. CRISP INNER BORE ILLUMINATION & BLAST-SHUTTER RING
    # =========================================================================
    gk.window_arc(glow, 'bore-lamps-f', 30.8, 6.2, 32 if detail >= 2 else 16,
                  1.5, 0.55, 0.45, gmat, ICE_GL)
    gk.window_arc(glow, 'bore-lamps-b', 30.8, -6.2, 32 if detail >= 2 else 16,
                  1.5, 0.55, 0.45, gmat, WHITE_GL)
    if detail >= 3:
        gk.window_arc(glow, 'outer-trim-lamps', 38.2, 4.2, 24,
                      1.1, 0.5, 0.4, gmat, CRIMSON_GL)

    # Rotating armored blast-shutter ring (never closes bore: r >= 28.4)
    gk.shutter_vanes(sh_hull, sh_glow, 'ferrous-shutter', 29.1, 16,
                     hmat, gmat, IRON_DARK, ICE_GL, z=-0.8,
                     vane_len=2.6, vane_w=2.1, vane_d=2.0, detail=detail)
    # Ice-blue energy lip inside bore
    gk.energy_torus(field, 'ferrous-field-f', 28.8, 0.80, fmat, color=ICE_GL,
                    loc=(0, 0, 2.0), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'ferrous-field-b', 28.0, 0.65, fmat, color=WHITE_GL,
                    loc=(0, 0, -2.8), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (0.0, 55.5, 0.0)}
