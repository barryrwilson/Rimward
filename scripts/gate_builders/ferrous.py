"""Ferrous Hegemony Jump Gate — precision naval twin-ring armored fortress gate
with open structural lattice, four sleek cardinal bastion towers, cantilevered
parade-dock quays, crimson command pinstripes, and razor-crisp ice-blue bore.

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

    segs = 56 if detail >= 3 else (36 if detail >= 2 else 20)
    bev = 0.12 if detail >= 2 else 0.0

    # =========================================================================
    # 1. PRECISION TWIN-RING ARMORED FORTRESS FRAME (open lattice between rings)
    # =========================================================================
    # Slender armored inner bore ring
    gk.bore_ring(hull, 'ring-core', 30.0, 32.4, 5.6, hmat, color=GUNMETAL, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'ring-collar-f', 29.4, 31.0, 1.5, hmat, color=IRON_DARK, z=2.5, segs=segs, bevel=0.07 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'ring-collar-b', 29.4, 31.0, 1.5, hmat, color=IRON_DARK, z=-2.5, segs=segs, bevel=0.07 if detail >= 2 else 0.0)
    # Slender outer armored chord ring (open truss gap between 32.4 and 34.8)
    gk.bore_ring(hull, 'ring-armor-outer', 34.8, 36.8, 4.2, hmat, color=ARMOR_LT, z=0.0, segs=segs, bevel=bev)
    # Open diagonal space-frame truss linking inner & outer armor rings
    gk.open_truss_ring(hull, 'ring-truss', 32.2, 35.0, 2.6, 24, 0.22,
                       hmat, color=IRON_DARK, detail=detail)
    # Razor-crisp recessed crimson Hegemony livery rings on front & rear faces
    gk.bore_ring(hull, 'ring-crimson-f', 35.2, 36.4, 0.6, hmat, color=CRIMSON, z=2.3, segs=segs, bevel=0.04 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'ring-crimson-b', 35.2, 36.4, 0.6, hmat, color=CRIMSON, z=-2.3, segs=segs, bevel=0.04 if detail >= 2 else 0.0)

    # 24 crisp slender radial armored clamp ribs straddling both rings
    gk.radial_rib_ring(hull, 'ring-rib', 30.0, 37.6, 6.2, 24 if detail >= 2 else 12, 0.72,
                       hmat, color=IRON_DARK, z=0.0, angle_offset=math.pi / 24.0,
                       bevel=0.06 if detail >= 2 else 0.0)

    # Sleek diagonal secondary weapon battery pods at 45°, 135°, 225°, 315°
    for k in range(4):
        th = (k + 0.5) * (math.pi * 0.5)
        gk.radial_block(hull, f'battery-{k}', 38.4, th, 0.0, 3.8, 4.6, 5.2,
                        hmat, color=GUNMETAL, bevel=0.09 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'battery-cap-{k}', 40.6, th, 0.0, 1.5, 3.0, 3.6,
                        hmat, color=CRIMSON, bevel=0.06 if detail >= 2 else 0.0)
        if detail >= 2:
            for sz in (2.7, -2.7):
                gk.radial_block(glow, f'battery-gl-{k}-{int(sz*10)}', 38.6, th, sz,
                                0.45, 2.8, 0.18, gmat, color=ICE_GL, role='emissive')

    # =========================================================================
    # 2. FOUR MONUMENTAL SLEEK CARDINAL ARMORED BASTIONS (N, S, E, W cross!)
    # =========================================================================
    # Dorsal (+Y) & Ventral (-Y) stepped naval command spires
    for sign, tag in ((1, 'north'), (-1, 'south')):
        th = math.pi * 0.5 if sign > 0 else -math.pi * 0.5
        gk.radial_pylon(hull, glow, f'bastion-{tag}', 36.2, th, 15.8, 6.8, 5.8,
                        hmat, gmat, GUNMETAL, ARMOR_LT, CRIMSON_GL, z=0.0, detail=detail)
        # Sleek flanking buttress cheek fins on each vertical citadel
        for side in (-1, 1):
            gk.box(hull, f'cheek-{tag}-{side}', (side * 4.4, sign * 40.5, 0.0), (2.2, 8.2, 4.4),
                   hmat, color=IRON_DARK, bevel=0.07 if detail >= 2 else 0.0)
            gk.box(hull, f'cheek-trim-{tag}-{side}', (side * 4.4, sign * 42.0, 2.3), (1.4, 4.6, 0.4),
                   hmat, color=CRIMSON, bevel=0.04 if detail >= 2 else 0.0)
            if detail >= 2:
                gk.window_strip(glow, f'cheek-win-{tag}-{side}',
                                (side * 4.4, sign * 38.0, 2.4), (side * 4.4, sign * 44.0, 2.4),
                                6, (0.55, 0.22, 0.16), gmat, WHITE_GL)

    # Port (-X) & Starboard (+X) horizontal armored parade-dock bastion arms!
    for sign, tag in ((1, 'east'), (-1, 'west')):
        th = 0.0 if sign > 0 else math.pi
        gk.radial_pylon(hull, glow, f'bastion-{tag}', 36.2, th, 16.0, 6.2, 5.6,
                        hmat, gmat, GUNMETAL, ARMOR_LT, CRIMSON_GL, z=0.0, detail=detail)
        # Sleek parade-dock quay arms projecting forward (+Z) and aft (-Z) from the wingtips
        wx = sign * 45.8
        gk.box(hull, f'dock-arm-{tag}', (wx, 0.0, 0.0), (3.8, 3.6, 21.5),
               hmat, color=IRON_DARK, bevel=0.09 if detail >= 2 else 0.0)
        gk.box(hull, f'dock-cap-{tag}', (wx, 0.0, 11.0), (2.8, 2.6, 1.2),
               hmat, color=ARMOR_LT, bevel=0.06 if detail >= 2 else 0.0)
        gk.box(hull, f'dock-cap-b-{tag}', (wx, 0.0, -11.0), (2.8, 2.6, 1.2),
               hmat, color=ARMOR_LT, bevel=0.06 if detail >= 2 else 0.0)
        # Tall needle dorsal crimson-tipped comms/radar masts on each horizontal bastion
        gk.spire_up(hull, glow, f'wing-mast-{tag}', (wx, 1.8, 0.0),
                    15.0, 1.05, hmat, gmat, IRON_DARK, ARMOR_LT, CRIMSON_GL, detail=detail)
        if detail >= 2:
            gk.window_strip(glow, f'arm-lights-f-{tag}',
                            (wx, 1.2, 2.5), (wx, 1.2, 10.2),
                            8, (0.55, 0.20, 0.35), gmat, ICE_GL)
            gk.window_strip(glow, f'arm-lights-b-{tag}',
                            (wx, -1.2, -2.5), (wx, -1.2, -10.2),
                            8, (0.55, 0.20, 0.35), gmat, ICE_GL)

    # =========================================================================
    # 3. FINE INNER BORE ILLUMINATION & PRECISION BLAST-SHUTTER RING
    # =========================================================================
    gk.window_arc(glow, 'bore-lamps-f', 30.8, 3.1, 48 if detail >= 2 else 20,
                  0.65, 0.24, 0.18, gmat, ICE_GL)
    gk.window_arc(glow, 'bore-lamps-b', 30.8, -3.1, 48 if detail >= 2 else 20,
                  0.65, 0.24, 0.18, gmat, WHITE_GL)
    if detail >= 3:
        gk.window_arc(glow, 'outer-trim-lamps', 36.2, 2.2, 32,
                      0.50, 0.22, 0.16, gmat, CRIMSON_GL)

    # Rotating armored blast-shutter ring (never closes bore: r >= 28.4)
    gk.shutter_vanes(sh_hull, sh_glow, 'ferrous-shutter', 29.0, 18,
                     hmat, gmat, IRON_DARK, ICE_GL, z=-0.6,
                     vane_len=1.7, vane_w=0.72, vane_d=0.78, detail=detail)
    # Razor-crisp ice-blue energy filaments inside bore
    gk.energy_torus(field, 'ferrous-field-f', 28.8, 0.28, fmat, color=ICE_GL,
                    loc=(0, 0, 1.2), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'ferrous-field-b', 28.1, 0.22, fmat, color=WHITE_GL,
                    loc=(0, 0, -1.6), major_segs=segs, minor_segs=6)

    return {'beacon_pos': (0.0, 55.5, 0.0)}
