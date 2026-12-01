"""The Beautiful Ones orbital station — Living Xenobiology Petal Sanctuary.

Visual charter: docs/FactionExamples/06-beautiful-ones-station.png
Aesthetic harmony: #425 Beautiful Ones xenobiology redesign + ship_skins/beautiful.py
  - Iridescent pearl-nacre bone: #DDD4E6 / #C2B6D0
  - Deep indigo living tissue:   #6B5F80 / #4E4464
  - Warm rose-coral reef tissue: #C98A9C / #9C627A
  - Violet bioluminescent veins: #8A62E6
  - Luminous turquoise lagoon:   #62E4EC / #A8FAFE (HDR glow), #3CAAB8 (glaze)
  - Warm golden hearth glow:     #FFE086

Architectural composition (organic grown sanctuary — zero manufactured boxes,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Warm luminous Turquoise-Cyan Central Lagoon Basin (r = 10.5) cradled by a
     curved calcareous bone rim & delicate organic bridge arch.
  2. 5 sweeping monumental Pearl-and-Indigo Protective Sanctuary Petals curving
     gracefully up and inward around the lagoon (y up to 22.5) with glowing
     violet/cyan bioluminescent nerve ribs along their inner concavities.
  3. 5 outward-reaching Organic Cradle Docking Fronds cradling glowing cyan-blue
     & golden sanctuary clutch pods (matching foreground cradles in art).
  4. Graceful central calcareous Sanctuary Spire Filament rising out of the
     lagoon heart to y = 30.6 (flush with beacon at 31.0).
  5. Sculpted ventral Root-Reef & organic bioluminescent keel down to y = -21.5.
  6. Rotating subassembly (RIMWARD_RING_GROUP at y = 3.2, r = 8.4): ethereal
     Inner Floating Lotus-Cradle Crown of 7 curved nacre petals & warm golden
     spore-lanterns gliding serenely above the lagoon.
"""
import math
import bmesh
import bpy
from mathutils import Vector
import station_kit as sk

NACRE      = '#DDD4E6'
PEARL      = '#BFB3CE'
INDIGO     = '#6D6182'
INDIGO_DK  = '#4E4464'
CORAL_ROSE = '#C98A9C'
VIOLET_VEIN = '#9068EC'
LAGOON_GLW = '#6AE8F0'
LAGOON_HI  = '#B0FCFF'
LAGOON_GZ  = '#3EAEC0'
HEARTH_GLD = '#FFE28A'


def _swept_petal(parts, name, yaw_rad, base_r, tip_r, base_y, tip_y,
                 max_w, thick, mat, color, curl_in=0.25, u_segs=9, v_segs=7):
    """Smooth curved organic lotus/sanctuary petal shell in station-space."""
    bm = bmesh.new()
    ca, sa = math.cos(yaw_rad), math.sin(yaw_rad)
    px, pz = -sa, ca
    # Build two offset surfaces (outer & inner) so the petal is a solid watertight shell
    front_grid = []
    back_grid = []
    for iv in range(v_segs + 1):
        t = iv / float(v_segs)
        # Organic sweeping curve: swells outward mid-petal, curls gracefully inward at tip
        bulge = math.sin(t * math.pi)
        r = base_r + (tip_r - base_r) * (t ** 0.85) - curl_in * (t ** 2.2) * (tip_r - base_r)
        y = base_y + (tip_y - base_y) * (t ** 1.15)
        w = max_w * (0.34 + 0.66 * math.sin(t * math.pi * 0.88)) * (1.0 - 0.62 * (t ** 3))
        th = thick * (1.0 - 0.65 * t)
        f_row = []
        b_row = []
        for iu in range(u_segs + 1):
            s = (iu / float(u_segs)) * 2.0 - 1.0  # -1..+1 across width
            # Concave bowl cupping inward toward the central lagoon
            cup = (1.0 - s * s) * (max_w * 0.24) * (0.4 + 0.6 * bulge)
            local_r = r + cup
            lat = s * w * 0.5
            # Station space (x, y, z) -> Blender space (x, -z, y)
            sx_f = ca * (local_r + th * 0.5) + px * lat
            sz_f = sa * (local_r + th * 0.5) + pz * lat
            sx_b = ca * (local_r - th * 0.5) + px * lat
            sz_b = sa * (local_r - th * 0.5) + pz * lat
            f_row.append(bm.verts.new((sx_f, -sz_f, y)))
            b_row.append(bm.verts.new((sx_b, -sz_b, y)))
        front_grid.append(f_row)
        back_grid.append(b_row)

    for iv in range(v_segs):
        for iu in range(u_segs):
            bm.faces.new((front_grid[iv][iu], front_grid[iv][iu + 1],
                          front_grid[iv + 1][iu + 1], front_grid[iv + 1][iu]))
            bm.faces.new((back_grid[iv][iu], back_grid[iv + 1][iu],
                          back_grid[iv + 1][iu + 1], back_grid[iv][iu + 1]))
    # Stitch perimeter edges
    for iv in range(v_segs):
        bm.faces.new((front_grid[iv][0], front_grid[iv + 1][0], back_grid[iv + 1][0], back_grid[iv][0]))
        bm.faces.new((front_grid[iv][-1], back_grid[iv][-1], back_grid[iv + 1][-1], front_grid[iv + 1][-1]))
    for iu in range(u_segs):
        bm.faces.new((front_grid[0][iu], back_grid[0][iu], back_grid[0][iu + 1], front_grid[0][iu + 1]))
        bm.faces.new((front_grid[-1][iu], front_grid[-1][iu + 1], back_grid[-1][iu + 1], back_grid[-1][iu]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj, scale=0.09)
    return sk._tag(parts, obj, name, mat, color, 'hull')


def _organic_arc(parts, name, p0, p1, arch_h, radius, segs, mat, color):
    """Smooth curved calcareous bone arch connecting p0 to p1."""
    a = Vector(p0)
    b = Vector(p1)
    pts = []
    for i in range(segs + 1):
        t = i / float(segs)
        p = a.lerp(b, t)
        p.y += math.sin(t * math.pi) * arch_h
        pts.append(p)
    for i in range(segs):
        sk.strut(parts, f'{name}-s{i}', pts[i], pts[i + 1], radius * 2.0, mat, color=color, sides=8)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. WARM LUMINOUS CENTRAL LAGOON BASIN & CALCAREOUS SANCTUARY BOWL
    # =========================================================================
    # Sculpted curved coral-bone sanctuary basin cradling the lagoon
    sk.dome(hull, 'basin-under', (0.0, 0.2, 0.0), 13.6, -7.8, hmat, color=INDIGO,
            u_segs=24 if detail >= 2 else 14, v_rings=7 if detail >= 2 else 4)
    sk.ring_tube(hull, 'basin-rim', (0.0, 0.6, 0.0), 12.2, 3.2, 2.2, hmat,
                 color=NACRE, segs=28 if detail >= 2 else 16, bevel=0.45)
    sk.ring_tube(hull, 'basin-coral', (0.0, 1.5, 0.0), 10.6, 1.4, 0.9, hmat,
                 color=CORAL_ROSE, segs=24 if detail >= 2 else 14, bevel=0.22)
    # Shimmering turquoise-cyan central lagoon surface + warm sunlit heart
    sk.prism(glaze, 'lagoon-water', (0.0, 0.75, 0.0), 10.6, 10.6, 0.45,
             24 if detail >= 2 else 14, zmat, color=LAGOON_GZ)
    sk.prism(glow, 'lagoon-glow', (0.0, 0.95, 0.0), 8.2, 8.2, 0.22,
             20 if detail >= 2 else 12, gmat, color=LAGOON_GLW)
    sk.dome(glow, 'lagoon-hearth', (0.0, 1.0, 0.0), 3.8, 1.6, gmat, color=HEARTH_GLD,
            u_segs=16, v_rings=5)

    # Graceful central calcareous lotus spire rising out of the lagoon to y = 30.6
    # Submerged calcareous reef-pedestal anchoring the spire to the basin floor
    sk.prism(hull, 'center-root', (0.0, -3.5, 0.0), 4.6, 3.6, 8.8, 12, hmat, color=INDIGO)
    sk.prism(hull, 'center-root-band', (0.0, -3.5, 0.0), 4.4, 4.4, 1.0, 12, hmat, color=CORAL_ROSE)
    # 5 delicate curved nacre sanctuary footbridges arching across the turquoise lagoon
    for i in range(5):
        th_b = (2.0 * math.pi / 5.0) * i + (math.pi / 5.0)
        _organic_arc(hull, f'lagoon-bridge-{i}',
                     (math.cos(th_b) * 3.0, 1.0, math.sin(th_b) * 3.0),
                     (math.cos(th_b) * 11.4, 0.8, math.sin(th_b) * 11.4),
                     1.45, 0.42, 4, hmat, NACRE)
    sk.dome(hull, 'center-bud', (0.0, 0.8, 0.0), 3.6, 6.4, hmat, color=NACRE, u_segs=16, v_rings=6)
    sk.prism(hull, 'center-stem1', (0.0, 11.5, 0.0), 1.65, 1.10, 11.0, 10, hmat, color=PEARL, bevel=0.14)
    for k, (ny, nr, nc) in enumerate([
        (8.2, 2.05, INDIGO), (11.5, 1.95, CORAL_ROSE), (14.8, 1.65, NACRE),
        (18.0, 1.48, CORAL_ROSE), (21.2, 1.35, INDIGO), (24.4, 1.05, PEARL),
    ]):
        sk.prism(hull, f'center-node-{k}', (0.0, ny, 0.0), nr, nr * 0.92, 0.95, 10, hmat, color=nc)
    sk.prism(hull, 'center-stem2', (0.0, 21.0, 0.0), 1.05, 0.55, 10.0, 10, hmat, color=NACRE, bevel=0.08)
    sk.prism(hull, 'center-tip', (0.0, 27.8, 0.0), 0.52, 0.14, 5.6, 8, hmat, color=NACRE)
    sk.dome(glow, 'center-pearl', (0.0, 26.2, 0.0), 0.95, 1.15, gmat, color=HEARTH_GLD, u_segs=12, v_rings=4)

    # =========================================================================
    # 2. 5 MONUMENTAL SWEEPING PROTECTIVE SANCTUARY PETALS (curved up to y=22)
    # =========================================================================
    u_s = 8 if detail >= 2 else 5
    v_s = 7 if detail >= 2 else 4
    for i in range(5):
        th = (2.0 * math.pi / 5.0) * i
        cx, cz = math.cos(th), math.sin(th)
        # Main sweeping outer nacre-and-indigo sanctuary petal
        _swept_petal(hull, f'petal-outer-{i}', th,
                     base_r=10.8, tip_r=22.5, base_y=-1.2, tip_y=21.8,
                     max_w=13.5, thick=1.35, mat=hmat,
                     color=NACRE if i % 2 == 0 else PEARL,
                     curl_in=0.42, u_segs=u_s, v_segs=v_s)
        # Inner luminous violet/cyan membrane lining curving inside each petal
        _swept_petal(glaze, f'petal-mem-{i}', th,
                     base_r=10.2, tip_r=19.8, base_y=0.2, tip_y=18.2,
                     max_w=9.8, thick=0.35, mat=zmat, color=INDIGO,
                     curl_in=0.36, u_segs=max(4, u_s - 2), v_segs=max(3, v_s - 2))
        # Glowing bioluminescent nerve spine running up inner petal midline
        for s in range(4):
            t0, t1 = s / 4.0, (s + 1) / 4.0
            r0 = 10.6 + 8.5 * t0 - 3.6 * (t0 ** 2)
            r1 = 10.6 + 8.5 * t1 - 3.6 * (t1 ** 2)
            y0, y1 = 1.0 + 16.5 * t0, 1.0 + 16.5 * t1
            sk.strut(glow, f'petal-vein-{i}-{s}',
                     (cx * r0, y0, cz * r0), (cx * r1, y1, cz * r1),
                     0.42, gmat, color=VIOLET_VEIN if s < 2 else LAGOON_GLW, sides=6)

        # =====================================================================
        # 3. 5 ORGANIC CRADLE DOCKING FRONDS & LUMINOUS CLUTCH PODS (between petals)
        # =====================================================================
        th_f = th + (math.pi / 5.0)
        fx, fz = math.cos(th_f), math.sin(th_f)
        px, pz = -fz, fx
        # Sweeping organic calcareous docking frond reaching r = 27.5
        _organic_arc(hull, f'frond-spine-{i}',
                     (fx * 11.2, -0.8, fz * 11.2), (fx * 26.8, -1.8, fz * 26.8),
                     2.8, 0.95, 5 if detail >= 2 else 3, hmat, NACRE)
        # Paired curved bone guard ribs embracing a luminous clutch pod
        for side in (-1.0, 1.0):
            _organic_arc(hull, f'frond-rib-{i}-{int(side)}',
                         (fx * 12.2 + px * 2.2 * side, -0.4, fz * 12.2 + pz * 2.2 * side),
                         (fx * 24.5 + px * 1.4 * side, -1.2, fz * 24.5 + pz * 1.4 * side),
                         2.4, 0.58, 4, hmat, PEARL)
        # Luminous ovoid clutch sanctuary pod cradled inside each frond
        pod_r = 18.8
        sk.dome(glaze, f'clutch-top-{i}', (fx * pod_r, -0.6, fz * pod_r), 3.4, 2.2,
                zmat, color=LAGOON_GZ, u_segs=14 if detail >= 2 else 8, v_rings=5)
        sk.dome(hull, f'clutch-bot-{i}', (fx * pod_r, -0.6, fz * pod_r), 3.4, -2.0,
                hmat, color=INDIGO_DK, u_segs=14 if detail >= 2 else 8, v_rings=4)
        sk.dome(glow, f'clutch-heart-{i}', (fx * pod_r, -0.4, fz * pod_r), 2.1, 1.25,
                gmat, color=LAGOON_HI if i % 2 == 0 else HEARTH_GLD, u_segs=10, v_rings=4)
        # Coral garden bloom cushions at frond root
        sk.dome(hull, f'coral-root-{i}', (fx * 13.4, 0.6, fz * 13.4), 2.6, 2.0,
                hmat, color=CORAL_ROSE, u_segs=10, v_rings=4)

    # =========================================================================
    # 4. VENTRAL ROOT-REEF & BIO-TENDRIL KEEL (down to y = -21.5)
    # =========================================================================
    sk.dome(hull, 'ventral-bell', (0.0, -7.2, 0.0), 8.4, -7.2, hmat, color=INDIGO_DK,
            u_segs=18 if detail >= 2 else 10, v_rings=6)
    sk.ring_tube(hull, 'ventral-coral', (0.0, -9.8, 0.0), 6.8, 1.2, 0.85, hmat,
                 color=NACRE, segs=18 if detail >= 2 else 10, bevel=0.16)
    sk.dome(hull, 'ventral-bud', (0.0, -14.0, 0.0), 4.2, -6.8, hmat, color=PEARL,
            u_segs=14, v_rings=5)
    sk.dome(glow, 'ventral-lantern', (0.0, -20.2, 0.0), 1.4, -1.6, gmat, color=LAGOON_HI,
            u_segs=10, v_rings=4)
    # 5 graceful curved root-arches sweeping from ventral bud up to the docking fronds
    for i in range(5):
        th = (2.0 * math.pi / 5.0) * i + (math.pi / 5.0)
        _organic_arc(hull, f'root-arch-{i}',
                     (math.cos(th) * 3.8, -14.8, math.sin(th) * 3.8),
                     (math.cos(th) * 16.5, -2.4, math.sin(th) * 16.5),
                     -2.2, 0.65, 5 if detail >= 2 else 3, hmat, PEARL)

    # =========================================================================
    # 5. ROTATING INNER LOTUS-CRADLE CROWN (RIMWARD_RING_GROUP at y = 3.2)
    # =========================================================================
    ring_y = 3.2
    crown_r = 7.4
    sk.ring_tube(rhull, 'crown-hub', (0.0, 0.0, 0.0), 3.4, 0.65, 0.55, hmat,
                 color=CORAL_ROSE, segs=18 if detail >= 2 else 12, bevel=0.12)
    sk.ring_tube(rhull, 'crown-ring', (0.0, 0.0, 0.0), crown_r, 0.95, 0.65, hmat,
                 color=NACRE, segs=24 if detail >= 2 else 14, bevel=0.18)
    for i in range(7):
        th = (2.0 * math.pi / 7.0) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.strut(rhull, f'crown-tendril-a-{i}', (cx * 3.4, 0.0, cz * 3.4),
                 (cx * 5.4, 0.25, cz * 5.4), 0.42, hmat, color=PEARL, sides=6)
        sk.strut(rhull, f'crown-tendril-b-{i}', (cx * 5.4, 0.25, cz * 5.4),
                 (cx * (crown_r - 0.3), 0.0, cz * (crown_r - 0.3)), 0.38, hmat, color=NACRE, sides=6)
        _swept_petal(rhull, f'crown-petal-{i}', th,
                     base_r=5.2, tip_r=9.4, base_y=-0.6, tip_y=5.4,
                     max_w=3.8, thick=0.45, mat=hmat,
                     color=NACRE if i % 2 == 0 else CORAL_ROSE,
                     curl_in=0.28, u_segs=5, v_segs=4)
        sk.dome(rglaze, f'crown-orb-gz-{i}', (cx * crown_r, 0.4, cz * crown_r),
                1.05, 1.15, zmat, color=LAGOON_GZ, u_segs=10, v_rings=4)
        sk.dome(rglow, f'crown-orb-lit-{i}', (cx * crown_r, 0.45, cz * crown_r),
                0.72, 0.80, gmat, color=HEARTH_GLD if i % 2 == 0 else LAGOON_HI, u_segs=8, v_rings=3)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
