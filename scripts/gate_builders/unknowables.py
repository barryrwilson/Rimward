"""The Unknowables Jump Gate — zero continuous mechanical hull; suspended dark
obsidian geometric anchors inside a breathtaking coherent energy-field aperture
of electric cobalt-blue and radiant white-gold lensing orbits and filaments.

Reference: docs/FactionExamples/07-unknowables-jump-gate.png (+ #424 ship DNA)
"""
import math
import gate_kit as gk

OBSIDIAN   = '#161A24'
SLATE_VOID = '#2A3346'
COBALT_GL  = '#4B8BFF'
CYAN_GL    = '#78E0FF'
GOLD_GL    = '#FFD47A'
WHITE_GOLD = '#FFF5D4'
VIOLET_GL  = '#7D66FF'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    sh_hull = buckets['shutter_hull']
    sh_glow = buckets['shutter_emissive']
    sh_field = buckets['shutter_field']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    segs = 56 if detail >= 3 else (36 if detail >= 2 else 20)

    # =========================================================================
    # 1. FLOATING OBSIDIAN GEOMETRIC ANCHOR NODES (ghost ring + orbiting vaults!)
    #    Intentionally non-continuous: suspended obsidian monoliths bound by light.
    # =========================================================================
    # 8 separated dark obsidian arc-anchors forming a ghostly discontinuous ring
    for i in range(8):
        a0 = (2.0 * math.pi) * (i / 8.0) + 0.09
        a1 = (2.0 * math.pi) * ((i + 0.68) / 8.0)
        gk.bore_ring(hull, f'ghost-arc-{i}', 31.0, 34.4, 4.6, hmat,
                     color=OBSIDIAN if i % 2 == 0 else SLATE_VOID, z=0.0,
                     segs=4 if detail >= 2 else 2, bevel=0.22 if detail >= 2 else 0.0,
                     arc_start=a0, arc_end=a1)
        # Cardinal & intercardinal floating obsidian crystal pylons
        am = 0.5 * (a0 + a1)
        c, s = math.cos(am), math.sin(am)
        r_node = 41.5 if i % 2 == 0 else 38.0
        gk.radial_block(hull, f'anchor-monolith-{i}', r_node, am, 0.0,
                        5.2 if i % 2 == 0 else 3.6, 2.8, 3.8, hmat,
                        color=OBSIDIAN, bevel=0.18 if detail >= 2 else 0.0)
        gk.sphere(glow, f'anchor-core-{i}', (r_node * c, r_node * s, 0.0),
                  1.35 if i % 2 == 0 else 0.95, gmat,
                  color=WHITE_GOLD if i % 2 == 0 else CYAN_GL, role='emissive',
                  u_segs=10, v_rings=6)

    # Outer orbiting dark crystalline containment spheres (signature plate orbs!)
    orb_specs = [
        (48.0, 0.32, 4.2, 2.2, GOLD_GL),
        (46.5, 1.85, -3.6, 1.8, CYAN_GL),
        (50.0, 3.45, 3.2, 2.4, COBALT_GL),
        (47.0, 4.95, -4.4, 2.0, WHITE_GOLD),
        (42.5, 0.95, -6.0, 1.5, VIOLET_GL),
        (43.5, 4.10, 5.8, 1.6, CYAN_GL),
    ]
    for oi, (rr, th, oz, rad, gcol) in enumerate(orb_specs):
        ox, oy = rr * math.cos(th), rr * math.sin(th)
        gk.sphere(hull, f'orbit-orb-{oi}', (ox, oy, oz), rad, hmat, color=OBSIDIAN,
                  u_segs=12 if detail >= 2 else 8, v_rings=8 if detail >= 2 else 5)
        gk.energy_torus(field, f'orb-halo-{oi}', rad * 1.45, 0.28, fmat, color=gcol,
                        loc=(ox, oy, oz), rot_euler=(0.6, oi * 0.7, 0.3),
                        major_segs=20 if detail >= 2 else 12, minor_segs=5)

    # =========================================================================
    # 2. MULTI-LAYERED COHERENT ENERGY-FIELD LENSING RINGS (far-read silhouette!)
    # =========================================================================
    # Primary concentric electric cobalt & white-gold energy halos around bore
    gk.energy_torus(field, 'field-bore-gold', 29.2, 0.95, fmat, color=GOLD_GL,
                    loc=(0, 0, 0.0), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'field-bore-cyan-f', 30.8, 0.65, fmat, color=CYAN_GL,
                    loc=(0, 0, 2.8), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'field-bore-cyan-b', 30.8, 0.65, fmat, color=COBALT_GL,
                    loc=(0, 0, -2.8), major_segs=segs, minor_segs=8)
    gk.energy_torus(field, 'field-mid-cobalt', 36.6, 0.75, fmat, color=COBALT_GL,
                    loc=(0, 0, 0.0), major_segs=segs, minor_segs=8)

    # Sweeping tilted astronomical lensing orbits extending out to r = 52!
    # In Blender space, gate XY is Blender XZ; small X/Z tilts (<=0.26 rad) keep
    # gate Z depth within [-14, +14] while giving dramatic 3D gyroscopic parallax.
    tilt_rings = [
        (43.0, 0.62, COBALT_GL, (0.20, 0.20, 0.12)),
        (47.5, 0.55, CYAN_GL,   (-0.18, 0.90, 0.12)),
        (51.5, 0.48, VIOLET_GL, (0.14, 1.75, -0.15)),
        (45.0, 0.44, GOLD_GL,   (-0.16, 2.45, -0.14)),
    ]
    for ri, (rr, tr, col, rot) in enumerate(tilt_rings):
        if detail == 1 and ri >= 2:
            continue
        gk.energy_torus(field, f'lens-orbit-{ri}', rr, tr, fmat, color=col,
                        loc=(0, 0, 0), rot_euler=rot, major_segs=segs, minor_segs=6)

    # Radial golden-white energy rays framing the inner bore lip (leave center open)
    n_rays = 16 if detail >= 2 else 8
    for i in range(n_rays):
        th = (2.0 * math.pi) * (i / float(n_rays))
        c, s = math.cos(th), math.sin(th)
        r0 = 28.6
        r1 = 39.5 if i % 2 == 0 else 35.0
        gk.strut(field, f'energy-ray-{i}', (r0 * c, r0 * s, 0.0), (r1 * c, r1 * s, 0.0),
                 0.45 if i % 2 == 0 else 0.30, fmat,
                 color=WHITE_GOLD if i % 2 == 0 else CYAN_GL, role='field', sides=5)

    # =========================================================================
    # 3. ROTATING ENERGY-FIELD SHUTTER RINGS & ORBITING LIGHT GLYPHS
    # =========================================================================
    # Rotating discontinuous obsidian + radiant gold inner shutter arcs
    for i in range(6):
        a0 = (2.0 * math.pi) * (i / 6.0) + 0.12
        a1 = (2.0 * math.pi) * ((i + 0.52) / 6.0)
        gk.bore_ring(sh_hull, f'unk-sh-arc-{i}', 27.8, 29.2, 1.4, hmat,
                     color=OBSIDIAN, z=0.0, segs=3, bevel=0.0, arc_start=a0, arc_end=a1)
        gk.energy_torus(sh_field, f'unk-sh-field-{i}', 28.0, 0.55, fmat,
                        color=WHITE_GOLD if i % 2 == 0 else CYAN_GL,
                        loc=(0, 0, 1.4 if i % 2 == 0 else -1.4),
                        major_segs=10, minor_segs=5, arc_start=a0, arc_end=a1)
    # Counter-angled spinning energy ellipse inside shutter group (keep |z| <= 12)
    gk.energy_torus(sh_field, 'unk-sh-spin-a', 39.5, 0.45, fmat, color=GOLD_GL,
                    loc=(0, 0, 0), rot_euler=(0.22, 0.40, 0.12),
                    major_segs=segs, minor_segs=6)
    gk.energy_torus(sh_glow, 'unk-sh-core-gl', 28.8, 0.32, gmat, color=WHITE_GOLD,
                    role='emissive', loc=(0, 0, 0), major_segs=segs, minor_segs=5)

    return {'beacon_pos': (0.0, 52.0, 0.0)}
