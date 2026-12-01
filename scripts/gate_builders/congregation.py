"""Congregation of the Further Shore Jump Gate — monumental open rose-window
gothic cathedral-sanctuary wheel around a dark central well, with slender
concentric cloister rings, radial nave bridges, needle shrine spires, and a
hairline violet-blue Wakeglass aperture.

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

    segs = 56 if detail >= 3 else (36 if detail >= 2 else 20)
    bev = 0.11 if detail >= 2 else 0.0

    # =========================================================================
    # 1. OPEN CONCENTRIC GOTHIC ROSE-WINDOW CATHEDRAL WHEEL (r = 29.6 -> 51.8!)
    # =========================================================================
    # Slender deep-carved inner sanctuary well lip
    gk.bore_ring(hull, 'well-lip', 29.6, 32.0, 5.2, hmat, color=STONE_DK, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'well-gold-f', 30.0, 30.9, 0.65, hmat, color=GOLD_TRIM, z=2.6, segs=segs, bevel=0.04 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'well-gold-b', 30.0, 30.9, 0.65, hmat, color=GOLD_TRIM, z=-2.6, segs=segs, bevel=0.04 if detail >= 2 else 0.0)

    # Open vaulted inner cloister tracery linking inner well (32) to mid ring (38.6)
    gk.open_truss_ring(hull, 'cloister-tracery-in', 31.8, 38.8, 2.2, 24, 0.18,
                       hmat, color=STONE_MID, detail=detail)
    # Slender middle cloister cathedral ring
    gk.bore_ring(hull, 'disc-mid', 38.6, 41.2, 3.4, hmat, color=STONE_MID, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'disc-mid-bronze', 39.4, 40.4, 3.8, hmat, color=BRONZE, z=0.0, segs=segs, bevel=0.05 if detail >= 2 else 0.0)

    # Open outer ambulatory tracery linking mid ring (41.2) to outer sanctuary rim (48.2)
    gk.open_truss_ring(hull, 'cloister-tracery-out', 41.0, 48.4, 1.4, 36, 0.16,
                       hmat, color=STONE_DK, detail=detail)
    # Slender outer sanctuary wheel & bronze bezel
    gk.bore_ring(hull, 'disc-outer', 48.2, 50.6, 2.4, hmat, color=STONE_DK, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'disc-rim-bronze', 50.4, 51.8, 1.6, hmat, color=BRONZE, z=0.0, segs=segs, bevel=0.06 if detail >= 2 else 0.0)

    # =========================================================================
    # 2. RADIAL GOTHIC NAVE BRIDGES, FLYING BUTTRESSES & NEEDLE SHRINE SPIRES
    # =========================================================================
    n_ribs = 12
    for i in range(n_ribs):
        th = (2.0 * math.pi) * (i / float(n_ribs))
        c, s = math.cos(th), math.sin(th)
        # Slender radial cathedral nave bridge spanning from inner well to outer rim
        gk.radial_block(hull, f'nave-rib-{i}', 41.0, th, 0.0, 21.0, 1.15, 4.4,
                        hmat, color=STONE_MID if i % 2 == 0 else STONE_DK,
                        bevel=0.07 if detail >= 2 else 0.0)
        # Delicate bronze flying buttress spine on front & back
        gk.radial_block(hull, f'buttress-f-{i}', 39.5, th, 2.5, 16.0, 0.52, 0.85,
                        hmat, color=BRONZE, bevel=0.04 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'buttress-b-{i}', 39.5, th, -2.5, 16.0, 0.52, 0.85,
                        hmat, color=BRONZE, bevel=0.04 if detail >= 2 else 0.0)
        # Crisp candle-amber cathedral lancet strip along each radial nave
        if detail >= 2:
            for sz in (2.3, -2.3):
                gk.radial_block(glow, f'nave-lancet-{i}-{int(sz*10)}', 42.0, th, sz,
                                13.0, 0.24, 0.16, gmat, color=CANDLE_GL, role='emissive')

        # 6 razor-sharp pointed gothic needle shrine spires projecting along +Z & -Z
        if i % 2 == 0:
            rx, ry = 46.5 * c, 46.5 * s
            gk.prism_z(hull, f'shrine-cone-f-{i}', (rx, ry, 6.2), 1.45, 0.08, 11.4, 8,
                       hmat, color=BRONZE, bevel=0.0)
            gk.prism_z(hull, f'shrine-cone-b-{i}', (rx, ry, -6.2), 0.08, 1.45, 11.4, 8,
                       hmat, color=STONE_MID, bevel=0.0)
            # Small candle-amber sanctuary flame at each needle spire apex
            gk.sphere(glow, f'shrine-flame-f-{i}', (rx, ry, 12.1), 0.42, gmat,
                      color=AMBER_GL, role='emissive', u_segs=8, v_rings=5)
            gk.sphere(glow, f'shrine-flame-b-{i}', (rx, ry, -12.1), 0.38, gmat,
                      color=CANDLE_GL, role='emissive', u_segs=8, v_rings=5)
            # Slender outer radial gilded needle finial extending past disc rim to r = 56.5
            gk.radial_block(hull, f'outer-pin-{i}', 53.8, th, 0.0, 5.4, 0.72, 0.95,
                            hmat, color=GOLD_TRIM, bevel=0.04 if detail >= 2 else 0.0)
            gk.sphere(glow, f'outer-beacon-{i}', (56.6 * c, 56.6 * s, 0.0), 0.34, gmat,
                      color=CANDLE_GL, role='emissive', u_segs=8, v_rings=5)
        else:
            # Alternating arched Wakeglass rose-window sanctuary chapels between spires
            gk.radial_block(hull, f'chapel-{i}', 44.8, th, 0.0, 5.2, 3.2, 3.6,
                            hmat, color=STONE_DK, bevel=0.07 if detail >= 2 else 0.0)
            for sz in (1.9, -1.9):
                gk.radial_block(glaze, f'rose-win-{i}-{int(sz*10)}', 44.8, th, sz,
                                3.0, 2.0, 0.18, zmat, color=GLAZE_WK, role='glaze')

    # Fine candle-amber pilgrim processional lamp rings encircling the cathedral wheel
    gk.window_arc(glow, 'pilgrim-ring-f', 39.9, 1.9, 48 if detail >= 2 else 20,
                  0.42, 0.28, 0.16, gmat, CANDLE_GL)
    gk.window_arc(glow, 'pilgrim-ring-b', 39.9, -1.9, 48 if detail >= 2 else 20,
                  0.42, 0.28, 0.16, gmat, AMBER_GL)
    if detail >= 2:
        gk.window_arc(glow, 'outer-rim-lamps', 50.9, 0.9, 36,
                      0.45, 0.24, 0.16, gmat, CANDLE_GL)

    # =========================================================================
    # 3. PRECISION SANCTUARY ASTROLABE SHUTTER & HAIRLINE WAKEGLASS BORE LIP
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'cong-shutter', 29.0, 16,
                     hmat, gmat, BRONZE, VIOLET_GL, z=-0.6,
                     vane_len=1.6, vane_w=0.58, vane_d=0.68, detail=detail)
    gk.energy_torus(field, 'wakeglass-lip-f', 28.6, 0.28, fmat, color=WAKE_GL,
                    loc=(0, 0, 1.1), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'wakeglass-lip-b', 28.0, 0.22, fmat, color=VIOLET_GL,
                    loc=(0, 0, -1.3), major_segs=segs, minor_segs=8)

    return {'beacon_pos': (0.0, 56.5, 0.0)}
