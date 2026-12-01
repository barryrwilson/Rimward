"""The Unknowables Jump Gate — zero continuous mechanical hull; suspended razor-
sharp obsidian slivers and crystalline monolith anchors inside a delicate web
of hairline electric-cobalt, cyan, and white-gold astronomical lensing orbits.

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

    segs = 64 if detail >= 3 else (40 if detail >= 2 else 22)

    # =========================================================================
    # 1. FLOATING RAZOR-SLENDER OBSIDIAN ANCHOR SLIVERS & MONOLITH NEEDLES
    # =========================================================================
    for i in range(8):
        a0 = (2.0 * math.pi) * (i / 8.0) + 0.11
        a1 = (2.0 * math.pi) * ((i + 0.66) / 8.0)
        gk.bore_ring(hull, f'ghost-arc-{i}', 30.8, 32.1, 1.9, hmat,
                     color=OBSIDIAN if i % 2 == 0 else SLATE_VOID, z=0.0,
                     segs=5 if detail >= 2 else 2, bevel=0.08 if detail >= 2 else 0.0,
                     arc_start=a0, arc_end=a1)
        # Floating slender crystalline obsidian monolith needles
        am = 0.5 * (a0 + a1)
        c, s = math.cos(am), math.sin(am)
        r_node = 40.5 if i % 2 == 0 else 36.8
        gk.radial_block(hull, f'anchor-monolith-{i}', r_node, am, 0.0,
                        4.2 if i % 2 == 0 else 2.8, 1.1, 1.5, hmat,
                        color=OBSIDIAN, bevel=0.07 if detail >= 2 else 0.0)
        gk.sphere(glow, f'anchor-core-{i}', (r_node * c, r_node * s, 0.0),
                  0.58 if i % 2 == 0 else 0.42, gmat,
                  color=WHITE_GOLD if i % 2 == 0 else CYAN_GL, role='emissive',
                  u_segs=10, v_rings=6)

    # Outer orbiting dark crystalline containment spheres with hairline halos
    orb_specs = [
        (48.5, 0.32, 4.0, 1.35, GOLD_GL),
        (46.5, 1.85, -3.4, 1.10, CYAN_GL),
        (50.5, 3.45, 3.0, 1.45, COBALT_GL),
        (47.2, 4.95, -4.2, 1.20, WHITE_GOLD),
        (42.5, 0.95, -5.6, 0.95, VIOLET_GL),
        (43.5, 4.10, 5.4, 1.00, CYAN_GL),
    ]
    for oi, (rr, th, oz, rad, gcol) in enumerate(orb_specs):
        ox, oy = rr * math.cos(th), rr * math.sin(th)
        gk.sphere(hull, f'orbit-orb-{oi}', (ox, oy, oz), rad, hmat, color=OBSIDIAN,
                  u_segs=12 if detail >= 2 else 8, v_rings=8 if detail >= 2 else 5)
        gk.energy_torus(field, f'orb-halo-{oi}', rad * 1.65, 0.12, fmat, color=gcol,
                        loc=(ox, oy, oz), rot_euler=(0.6, oi * 0.7, 0.3),
                        major_segs=24 if detail >= 2 else 12, minor_segs=5)

    # =========================================================================
    # 2. HAIRLINE COHERENT ENERGY-FIELD LENSING ORBITS (gossamer gyro-web!)
    # =========================================================================
    gk.energy_torus(field, 'field-bore-gold', 29.3, 0.28, fmat, color=GOLD_GL,
                    loc=(0, 0, 0.0), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'field-bore-cyan-f', 30.6, 0.20, fmat, color=CYAN_GL,
                    loc=(0, 0, 1.8), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'field-bore-cyan-b', 30.6, 0.20, fmat, color=COBALT_GL,
                    loc=(0, 0, -1.8), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'field-mid-cobalt', 35.4, 0.22, fmat, color=COBALT_GL,
                    loc=(0, 0, 0.0), major_segs=segs, minor_segs=6)
    gk.energy_torus(field, 'field-mid-gold', 38.8, 0.16, fmat, color=WHITE_GOLD,
                    loc=(0, 0, 0.0), major_segs=segs, minor_segs=6)

    # Sweeping tilted astronomical hairline lensing orbits extending out to r = 53.5!
    tilt_rings = [
        (43.0, 0.22, COBALT_GL, (0.20, 0.20, 0.12)),
        (47.2, 0.20, CYAN_GL,   (-0.18, 0.90, 0.12)),
        (51.8, 0.18, VIOLET_GL, (0.14, 1.75, -0.15)),
        (45.2, 0.16, GOLD_GL,   (-0.16, 2.45, -0.14)),
        (53.4, 0.15, COBALT_GL, (0.12, 3.10, 0.16)),
        (40.5, 0.15, CYAN_GL,   (-0.22, 1.35, -0.10)),
    ]
    for ri, (rr, tr, col, rot) in enumerate(tilt_rings):
        if detail == 1 and ri >= 3:
            continue
        gk.energy_torus(field, f'lens-orbit-{ri}', rr, tr, fmat, color=col,
                        loc=(0, 0, 0), rot_euler=rot, major_segs=segs, minor_segs=6)

    # Fine hairline radial golden-white light needles framing the inner bore lip
    n_rays = 24 if detail >= 2 else 12
    for i in range(n_rays):
        th = (2.0 * math.pi) * (i / float(n_rays))
        c, s = math.cos(th), math.sin(th)
        r0 = 28.8
        r1 = 41.5 if i % 3 == 0 else 35.5
        gk.strut(field, f'energy-ray-{i}', (r0 * c, r0 * s, 0.0), (r1 * c, r1 * s, 0.0),
                 0.16 if i % 3 == 0 else 0.10, fmat,
                 color=WHITE_GOLD if i % 2 == 0 else CYAN_GL, role='field', sides=4)

    # =========================================================================
    # 3. ROTATING HAIRLINE SHUTTER ARCS & ORBITING LIGHT GLYPHS
    # =========================================================================
    for i in range(6):
        a0 = (2.0 * math.pi) * (i / 6.0) + 0.14
        a1 = (2.0 * math.pi) * ((i + 0.50) / 6.0)
        gk.bore_ring(sh_hull, f'unk-sh-arc-{i}', 28.1, 28.8, 0.65, hmat,
                     color=OBSIDIAN, z=0.0, segs=4, bevel=0.0, arc_start=a0, arc_end=a1)
        gk.energy_torus(sh_field, f'unk-sh-field-{i}', 28.2, 0.18, fmat,
                        color=WHITE_GOLD if i % 2 == 0 else CYAN_GL,
                        loc=(0, 0, 0.85 if i % 2 == 0 else -0.85),
                        major_segs=12, minor_segs=5, arc_start=a0, arc_end=a1)
    # Counter-angled spinning gossamer golden ellipse inside shutter group
    gk.energy_torus(sh_field, 'unk-sh-spin-a', 39.8, 0.18, fmat, color=GOLD_GL,
                    loc=(0, 0, 0), rot_euler=(0.22, 0.40, 0.12),
                    major_segs=segs, minor_segs=6)
    gk.energy_torus(sh_glow, 'unk-sh-core-gl', 28.8, 0.14, gmat, color=WHITE_GOLD,
                    role='emissive', loc=(0, 0, 0), major_segs=segs, minor_segs=5)

    return {'beacon_pos': (0.0, 52.0, 0.0)}
