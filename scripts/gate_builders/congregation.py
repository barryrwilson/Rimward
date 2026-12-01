"""Congregation of the Further Shore Jump Gate — monumental circular gothic
cathedral-sanctuary disk city around a dark central well, with radial ribbed
buttresses, towering candle-amber shrine spires, and violet-blue Wakeglass lip.

Reference: docs/FactionExamples/09-congregation-further-shore-jump-gate.png
"""
import math
import gate_kit as gk

STONE_DK   = '#2D2A36'
STONE_MID  = '#4B4558'
BRONZE     = '#8E7352'
GOLD_TRIM  = '#BA9A62'
CANDLE_GL  = '#FFC66E'
AMBER_GL   = '#FFA43D'
WAKE_GL    = '#8A7BFF'
VIOLET_GL  = '#C0A8FF'
GLAZE_WK   = '#5B4BB0'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, zmat, fmat = mats['hull'], mats['emissive'], mats['glaze'], mats['field']

    segs = 48 if detail >= 3 else (32 if detail >= 2 else 20)
    bev = 0.30 if detail >= 2 else 0.0

    # =========================================================================
    # 1. WIDE TERRACED GOTHIC SANCTUARY DISK CITY (signature wide disc + well!)
    # =========================================================================
    # Deep sanctuary well lip around the central bore
    gk.bore_ring(hull, 'well-lip', 29.6, 35.4, 12.6, hmat, color=STONE_DK, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'well-gold-f', 30.2, 32.2, 1.4, hmat, color=GOLD_TRIM, z=6.2, segs=segs, bevel=0.08 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'well-gold-b', 30.2, 32.2, 1.4, hmat, color=GOLD_TRIM, z=-6.2, segs=segs, bevel=0.08 if detail >= 2 else 0.0)

    # Broad terraced concentric cathedral disk (r = 35 -> 51 — reads as a grand disc!)
    gk.bore_ring(hull, 'disc-inner', 34.8, 43.2, 8.8, hmat, color=STONE_MID, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'disc-outer', 42.6, 50.4, 5.4, hmat, color=STONE_DK, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'disc-rim-bronze', 49.4, 52.0, 3.6, hmat, color=BRONZE, z=0.0, segs=segs, bevel=0.18 if detail >= 2 else 0.0)

    # =========================================================================
    # 2. RADIAL GOTHIC FLYING BUTTRESSES, SHRINE CONES & NAVE SPIRES
    # =========================================================================
    # 12 radial cathedral nave ribs spanning across the sanctuary disk
    n_ribs = 12
    for i in range(n_ribs):
        th = (2.0 * math.pi) * (i / float(n_ribs))
        c, s = math.cos(th), math.sin(th)
        # Main radial nave rib
        gk.radial_block(hull, f'nave-rib-{i}', 41.5, th, 0.0, 21.0, 2.6, 10.6,
                        hmat, color=STONE_MID if i % 2 == 0 else STONE_DK,
                        bevel=0.18 if detail >= 2 else 0.0)
        # Bronze flying buttress crest on front & back
        gk.radial_block(hull, f'buttress-f-{i}', 39.5, th, 5.6, 14.5, 1.3, 1.8,
                        hmat, color=BRONZE, bevel=0.10 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'buttress-b-{i}', 39.5, th, -5.6, 14.5, 1.3, 1.8,
                        hmat, color=BRONZE, bevel=0.10 if detail >= 2 else 0.0)
        # Illuminated candle-amber cathedral lancet strip along each radial nave
        if detail >= 2:
            for sz in (5.0, -5.0):
                gk.radial_block(glow, f'nave-lancet-{i}-{int(sz)}', 42.5, th, sz,
                                10.5, 0.65, 0.4, gmat, color=CANDLE_GL, role='emissive')

        # 6 major pointed gothic shrine-cone spires projecting forward (+Z) & outward
        if i % 2 == 0:
            rx, ry = 46.5 * c, 46.5 * s
            # Pointed cathedral shrine cone rising along +Z (approach face!) and -Z
            gk.prism_z(hull, f'shrine-cone-f-{i}', (rx, ry, 7.6), 3.6, 0.25, 11.0, 8,
                       hmat, color=BRONZE, bevel=0.0)
            gk.prism_z(hull, f'shrine-cone-b-{i}', (rx, ry, -7.6), 0.25, 3.6, 11.0, 8,
                       hmat, color=STONE_MID, bevel=0.0)
            # Glowing candle-amber sanctuary lantern near the shrine spire peak
            gk.sphere(glow, f'shrine-flame-f-{i}', (rx, ry, 13.5), 0.95, gmat,
                      color=AMBER_GL, role='emissive', u_segs=8, v_rings=5)
            gk.sphere(glow, f'shrine-flame-b-{i}', (rx, ry, -13.5), 0.85, gmat,
                      color=CANDLE_GL, role='emissive', u_segs=8, v_rings=5)
            # Outer radial pointed spire extending past the disc rim (r -> 56.5!)
            gk.radial_block(hull, f'outer-pin-{i}', 53.6, th, 0.0, 5.4, 2.2, 2.6,
                            hmat, color=GOLD_TRIM, bevel=0.10 if detail >= 2 else 0.0)
            gk.sphere(glow, f'outer-beacon-{i}', (56.5 * c, 56.5 * s, 0.0), 0.75, gmat,
                      color=CANDLE_GL, role='emissive', u_segs=8, v_rings=5)
        else:
            # Alternating arched Wakeglass rose-window sanctuary pavilions between spires
            rx, ry = 45.0 * c, 45.0 * s
            gk.radial_block(hull, f'chapel-{i}', 45.5, th, 0.0, 7.2, 5.8, 7.6,
                            hmat, color=STONE_DK, bevel=0.16 if detail >= 2 else 0.0)
            for sz in (4.0, -4.0):
                gk.radial_block(glaze, f'rose-win-{i}-{int(sz)}', 45.5, th, sz,
                                4.2, 3.6, 0.45, zmat, color=GLAZE_WK, role='glaze')

    # Candle-amber pilgrim processional lamp rings encircling the cathedral city
    gk.window_arc(glow, 'pilgrim-ring-f', 37.8, 4.6, 36 if detail >= 2 else 18,
                  0.95, 0.65, 0.35, gmat, CANDLE_GL)
    gk.window_arc(glow, 'pilgrim-ring-b', 37.8, -4.6, 36 if detail >= 2 else 18,
                  0.95, 0.65, 0.35, gmat, AMBER_GL)
    if detail >= 2:
        gk.window_arc(glow, 'outer-rim-lamps', 50.8, 2.0, 24,
                      1.1, 0.55, 0.35, gmat, CANDLE_GL)

    # =========================================================================
    # 3. ROTATING SANCTUARY ASTROLABE SHUTTER & VIOLET-BLUE WAKEGLASS LIP
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'cong-shutter', 29.0, 12,
                     hmat, gmat, BRONZE, VIOLET_GL, z=-1.0,
                     vane_len=2.5, vane_w=1.4, vane_d=1.6, detail=detail)
    gk.energy_torus(field, 'wakeglass-lip-f', 28.4, 0.95, fmat, color=WAKE_GL,
                    loc=(0, 0, 2.2), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'wakeglass-lip-b', 27.6, 0.80, fmat, color=VIOLET_GL,
                    loc=(0, 0, -2.4), major_segs=segs, minor_segs=8)

    return {'beacon_pos': (0.0, 56.5, 0.0)}
