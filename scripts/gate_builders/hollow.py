"""Hollow Reach Jump Gate — razor-sleek shuttered dark-slate stealth watch-gate
clad in thin faceted radar-absorbent angular baffles, three swept knife-edge
stealth watch fins, minimal hairline cold-cyan slits, and austere dark bore.
"""
import math
import gate_kit as gk

OBSIDIAN   = '#1E2228'
SLATE_SH   = '#313842'
CARBON     = '#262B33'
COLD_STEEL = '#4A5461'
COLD_GL    = '#78C2D8'
DIM_RED_GL = '#D94B4B'
GLAZE_DK   = '#2A4E5C'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    hmat, gmat, zmat, fmat = mats['hull'], mats['emissive'], mats['glaze'], mats['field']

    # Crisp 12-sided faceted stealth geometry!
    segs = 12
    bev = 0.09 if detail >= 2 else 0.0

    # =========================================================================
    # 1. RAZOR-SLENDER FACETED RADAR-ABSORBENT STEALTH RING (12-sided knife!)
    # =========================================================================
    gk.bore_ring(hull, 'stealth-core', 30.0, 32.6, 4.8, hmat, color=OBSIDIAN, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'stealth-collar-f', 29.4, 30.9, 1.3, hmat, color=CARBON, z=2.2, segs=segs, bevel=0.05 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'stealth-collar-b', 29.4, 30.9, 1.3, hmat, color=CARBON, z=-2.2, segs=segs, bevel=0.05 if detail >= 2 else 0.0)

    # 12 thin angled stealth radar-baffle shrouds cladding the exterior
    for i in range(12):
        th = (2.0 * math.pi) * (i / 12.0)
        gk.radial_block(hull, f'baffle-{i}', 33.8, th, 0.0, 3.0, 13.0, 4.0,
                        hmat, color=SLATE_SH if i % 2 == 0 else CARBON,
                        bevel=0.07 if detail >= 2 else 0.0)
        # Hairline cold-cyan sensor slit on alternating facets
        if detail >= 2 and i % 3 == 0:
            gk.radial_block(glow, f'slit-f-{i}', 34.4, th, 2.1,
                            0.24, 4.8, 0.14, gmat, color=COLD_GL, role='emissive')
            gk.radial_block(glow, f'slit-b-{i}', 34.4, th, -2.1,
                            0.24, 4.8, 0.14, gmat, color=COLD_GL, role='emissive')

    # =========================================================================
    # 2. THREE RAZOR-SLEEK SWEPT STEALTH WATCH FINS (120° tri-fin silhouette!)
    # =========================================================================
    watch_angles = (math.pi * 0.5, math.pi * 0.5 + 2.0 * math.pi / 3.0, math.pi * 0.5 + 4.0 * math.pi / 3.0)
    for wi, th in enumerate(watch_angles):
        c, s = math.cos(th), math.sin(th)
        # Sleek knife-blade stealth fin extending sharply out to r = 55!
        gk.radial_block(hull, f'watch-fin-base-{wi}', 39.2, th, 0.0, 10.5, 4.8, 5.2,
                        hmat, color=OBSIDIAN, bevel=0.09 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'watch-fin-mid-{wi}', 46.2, th, 0.0, 9.2, 2.8, 3.4,
                        hmat, color=SLATE_SH, bevel=0.07 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'watch-fin-tip-{wi}', 52.4, th, 0.0, 6.2, 1.3, 1.8,
                        hmat, color=COLD_STEEL, bevel=0.05 if detail >= 2 else 0.0)
        # Crisp cold-steel stealth spine ridge catching edge specular light
        gk.radial_block(hull, f'watch-fin-spine-{wi}', 43.8, th, 0.0, 18.5, 0.45, 5.5,
                        hmat, color=COLD_STEEL, bevel=0.03 if detail >= 2 else 0.0)
        # Narrow shuttered visor glass slit on front of watch pod
        gk.radial_block(glaze, f'watch-visor-{wi}', 40.5, th, 2.7,
                        1.2, 3.4, 0.18, zmat, color=GLAZE_DK, role='glaze')
        # Single pinpoint crimson warning light at fin apex (minimal stealth signature!)
        gk.sphere(glow, f'watch-pin-{wi}', (55.6 * c, 55.6 * s, 0.0), 0.34, gmat,
                  color=DIM_RED_GL, role='emissive', u_segs=8, v_rings=5)

    # =========================================================================
    # 3. WHISPER-THIN DARK INNER BAFFLES & COLD SPARSE APERTURE RIM
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'hollow-shutter', 29.0, 12,
                     hmat, gmat, CARBON, COLD_GL, z=-0.6,
                     vane_len=1.6, vane_w=0.66, vane_d=0.68, detail=detail)
    # Minimal hairline cold-blue field lip (austere Hollow aesthetic)
    gk.energy_torus(field, 'hollow-cold-lip', 28.6, 0.20, fmat, color=COLD_GL,
                    loc=(0, 0, 0.9), major_segs=44 if detail >= 2 else 18, minor_segs=6)

    return {'beacon_pos': (0.0, 55.6, 0.0)}
