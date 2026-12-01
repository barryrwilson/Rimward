"""Hollow Reach Jump Gate — shuttered dark-slate stealth Guild watch-gate clad
in faceted radar-absorbent angular baffles, shielded watch pods, minimal cold
slit beacons, and an austere, quiet dark-rim bore.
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

    # Intentionally low-poly faceted octagonal/dodecagonal stealth geometry!
    segs = 12
    bev = 0.24 if detail >= 2 else 0.0

    # =========================================================================
    # 1. FACETED RADAR-ABSORBENT STEALTH RING (12-sided sharp angular ring!)
    # =========================================================================
    gk.bore_ring(hull, 'stealth-core', 30.2, 37.0, 11.4, hmat, color=OBSIDIAN, z=0.0, segs=segs, bevel=bev)
    gk.bore_ring(hull, 'stealth-collar-f', 29.4, 32.8, 3.0, hmat, color=CARBON, z=5.2, segs=segs, bevel=0.14 if detail >= 2 else 0.0)
    gk.bore_ring(hull, 'stealth-collar-b', 29.4, 32.8, 3.0, hmat, color=CARBON, z=-5.2, segs=segs, bevel=0.14 if detail >= 2 else 0.0)

    # Overlapping angled stealth radar-baffle shrouds cladding the exterior (12 plates)
    for i in range(12):
        th = (2.0 * math.pi) * (i / 12.0)
        gk.radial_block(hull, f'baffle-{i}', 38.2, th, 0.0, 6.4, 14.2, 9.6,
                        hmat, color=SLATE_SH if i % 2 == 0 else CARBON,
                        bevel=0.18 if detail >= 2 else 0.0)
        # Recessed narrow cold-cyan sensor slit on alternating facets
        if detail >= 2 and i % 3 == 0:
            gk.radial_block(glow, f'slit-f-{i}', 38.6, th, 5.0,
                            0.65, 5.4, 0.30, gmat, color=COLD_GL, role='emissive')
            gk.radial_block(glow, f'slit-b-{i}', 38.6, th, -5.0,
                            0.65, 5.4, 0.30, gmat, color=COLD_GL, role='emissive')

    # =========================================================================
    # 2. THREE SHUTTERED ANGULAR STEALTH WATCH-BASTIONS (tri-fin silhouette!)
    #    120-degree asymmetric stealth watch fins at +90° (top) and ±30° bottom!
    # =========================================================================
    watch_angles = (math.pi * 0.5, math.pi * 0.5 + 2.0 * math.pi / 3.0, math.pi * 0.5 + 4.0 * math.pi / 3.0)
    for wi, th in enumerate(watch_angles):
        c, s = math.cos(th), math.sin(th)
        # Swept faceted stealth fin extending sharply out to r = 54!
        gk.radial_block(hull, f'watch-fin-base-{wi}', 43.2, th, 0.0, 11.5, 11.0, 12.0,
                        hmat, color=OBSIDIAN, bevel=0.22 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'watch-fin-mid-{wi}', 48.6, th, 0.0, 8.2, 6.8, 8.4,
                        hmat, color=SLATE_SH, bevel=0.18 if detail >= 2 else 0.0)
        gk.radial_block(hull, f'watch-fin-tip-{wi}', 53.0, th, 0.0, 5.0, 3.2, 4.6,
                        hmat, color=COLD_STEEL, bevel=0.12 if detail >= 2 else 0.0)
        # Shuttered visor glass slit on front of watch pod
        gk.radial_block(glaze, f'watch-visor-{wi}', 44.5, th, 6.2,
                        2.2, 6.2, 0.45, zmat, color=GLAZE_DK, role='glaze')
        # Single pinpoint crimson warning light at fin apex (minimal light signature!)
        gk.sphere(glow, f'watch-pin-{wi}', (55.5 * c, 55.5 * s, 0.0), 0.72, gmat,
                  color=DIM_RED_GL, role='emissive', u_segs=8, v_rings=5)

    # =========================================================================
    # 3. SHUTTERED DARK INNER BAFFLES & COLD SPARSE APERTURE RIM
    # =========================================================================
    gk.shutter_vanes(sh_hull, sh_glow, 'hollow-shutter', 29.1, 12,
                     hmat, gmat, CARBON, COLD_GL, z=-1.2,
                     vane_len=2.6, vane_w=2.0, vane_d=1.8, detail=detail)
    # Minimal cold-blue thin field lip (almost empty, austere Hollow aesthetic)
    gk.energy_torus(field, 'hollow-cold-lip', 28.6, 0.52, fmat, color=COLD_GL,
                    loc=(0, 0, 1.4), major_segs=36 if detail >= 2 else 18, minor_segs=6)

    return {'beacon_pos': (0.0, 55.5, 0.0)}
