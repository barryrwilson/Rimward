"""Gilded Chain orbital mega-station — Unified Jewel-Like Domed Imperial Palace & Connected VIP Auction Galleries.

Visual charter: docs/FactionExamples/05-gilded-chain-station.png
Palette harmony: scripts/ship_skins/gilded.py
  - Glossy black obsidian:    #24282D / #32383F / #191D21
  - Immaculate ivory alloy:   #DFD7BD / #C3BAA0
  - Burnished old-gold ribs:  #CDA749 / #A38130
  - Cold turquoise gallery:   #6BD4DA / #A6F4F8 (HDR glow), #3E8F98 (glaze)
  - Glowing champagne gold:   #F5D276 (chandelier & ceremonial carpet glow)

Bespoke Megastructure Archetype (Unified Monumental Imperial Complex, scaled 8x):
  1. Monumental Central Black-Obsidian & Burnished-Gold Palace Rotunda at (-6, 0, 0):
     huge lamellar faceted black-obsidian dome (r = 32 rising to y = +38, golden finial
     spire to y = +51.2), 8 arched burnished-gold & ivory meridian ribs with gothic
     crown arches, radiant 360-deg Cold-Turquoise Panoramic Glass Observation Gallery
     with fine gold mullions, immense Flared Ivory Promenade Skirt (r = 38) with scalloped
     gold rim, 4 soaring sculpted ivory-and-gold Ceremonial Spire Pylons, radiating
     golden yacht-berth fingers (cleanly alternating between sky-bridges),
     and a stepped Inverted Black-Obsidian & Gold Chandelier Vault Cone plunging to y = -43.5.
  2. Five Opulent VIP Auction Pavilions unified directly into the Central Palace via
     sweeping arched ivory-and-gold Covered Sky-Promenades and lower gilded flying-buttress arches:
     (-64, +14, -36), (-54, -10, +48), (+12, +18, -64), (+14, -12, +64), (-68, +4, +6).
  3. +X Grand Imperial Yacht Promenade Carpet (x = +31..+74, OPEN starlight overhead):
     ornate arched medallion palace portal (x <= 32.6), opulent open ivory-and-gold
     promenade deck (y = -5.1, width 18) with glowing champagne-gold & turquoise inlaid
     carpet borders and Imperial Berth Cradle centered at (45.6, -5.0, 0.0), flanked at
     graceful distance (|z| >= 11.5) by 3 pairs of soaring slender sculpted Ivory-and-Gold
     Ceremonial Obelisk Pylons on sculpted ivory/gold outrigger plinths.
  4. Sparkling Inverted Golden Chandelier Halo (RIMWARD_RING_GROUP at ring_y = -24.0,
     r = 40.0): slender burnished-gold filigree ring studded with 12 champagne-gold
     crystal chandelier pendants, linked by 8 ornate filigree spokes to an inner rotating
     bearing race seated flush around a static gilded bearing collar beneath the palace keel.
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

CERAMIC    = '#24282D'
CERAMIC_HI = '#32383F'
CERAMIC_LO = '#191D21'
IVORY      = '#DFD7BD'
IVORY_DIM  = '#C3BAA0'
GOLD       = '#CDA749'
GOLD_DIM   = '#A38130'
GLOW_TURQ  = '#6BD4DA'
GLOW_PALE  = '#A6F4F8'
GLOW_GOLD  = '#F5D276'
GLAZE_TURQ = '#3E8F98'


# ---------------------------------------------------------------------------
# Subdivided architectural & radial helpers
# ---------------------------------------------------------------------------

def _apply_uv_and_tag(parts, name, bm, loc, rot, mat, color, role='hull', quat=None):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    if quat is not None:
        obj.rotation_mode = 'QUATERNION'
        obj.rotation_quaternion = quat
    else:
        obj.rotation_euler = rot
    uv_layer = mesh.uv_layers.get('UVMap') or mesh.uv_layers.new(name='UVMap')
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                u, w = v.x * 0.12, v.y * 0.12
            elif ax >= ay:
                u, w = v.y * 0.12, v.z * 0.12
            else:
                u, w = v.x * 0.12, v.z * 0.12
            uv_layer.data[li].uv = (0.02 + (u % 1.0) * 0.96, 0.02 + (w % 1.0) * 0.96)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    if color is not None:
        obj['part_col'] = color
    parts.append(obj)
    return obj


def _seg_box(parts, name, loc, size, mat, color=None, role='hull',
             rot_y=0.0, step=2.8, detail=3):
    """Subdivided architectural beam/slab along its longest axis on lod0."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    if detail < 3 or max(sx, sy, sz) <= step * 1.1:
        return sk.box(parts, name, loc, size, mat, color=color, role=role,
                      bevel=0.12 if detail >= 2 else 0.0, rot_y=rot_y)
    bx, by, bz = sx, sz, sy
    hx, hy, hz = bx * 0.5, by * 0.5, bz * 0.5
    bm = bmesh.new()
    if bx >= by and bx >= bz:
        nx = max(1, int(math.ceil(bx / step)))
        rings = []
        for i in range(nx + 1):
            x = -hx + bx * (i / float(nx))
            rings.append([
                bm.verts.new((x, -hy, -hz)),
                bm.verts.new((x,  hy, -hz)),
                bm.verts.new((x,  hy,  hz)),
                bm.verts.new((x, -hy,  hz)),
            ])
        for i in range(nx):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(4):
                j2 = (j + 1) % 4
                bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    elif by >= bz:
        ny = max(1, int(math.ceil(by / step)))
        rings = []
        for i in range(ny + 1):
            y = -hy + by * (i / float(ny))
            rings.append([
                bm.verts.new((-hx, y, -hz)),
                bm.verts.new(( hx, y, -hz)),
                bm.verts.new(( hx, y,  hz)),
                bm.verts.new((-hx, y,  hz)),
            ])
        for i in range(ny):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(4):
                j2 = (j + 1) % 4
                bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
        bm.faces.new(rings[0])
        bm.faces.new(list(reversed(rings[-1])))
    else:
        nz = max(1, int(math.ceil(bz / step)))
        rings = []
        for i in range(nz + 1):
            z = -hz + bz * (i / float(nz))
            rings.append([
                bm.verts.new((-hx, -hy, z)),
                bm.verts.new(( hx, -hy, z)),
                bm.verts.new(( hx,  hy, z)),
                bm.verts.new((-hx,  hy, z)),
            ])
        for i in range(nz):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(4):
                j2 = (j + 1) % 4
                bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _apply_uv_and_tag(parts, name, bm, sk.bloc(loc), sk.brot_y(rot_y), mat, color, role)


def _seg_strut(parts, name, p0, p1, thickness, mat, color=None, role='hull',
               sides=6, step=2.0, detail=3):
    """Watertight polygonal spire/rib strut with intermediate rings on lod0."""
    a = Vector(sk.bloc(p0))
    b = Vector(sk.bloc(p1))
    diff = b - a
    length = diff.length
    if length < 1e-4:
        return None
    n_seg = max(1, int(math.ceil(length / step))) if detail >= 3 else 1
    if n_seg == 1:
        return sk.strut(parts, name, p0, p1, thickness, mat, color=color, role=role, sides=sides)
    mid = (a + b) * 0.5
    quat = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    rad = float(thickness) * 0.5
    s_n = max(4, int(sides))
    bm = bmesh.new()
    rings = []
    for i in range(n_seg + 1):
        z = -length * 0.5 + length * (i / float(n_seg))
        ring = []
        for j in range(s_n):
            th = (2.0 * math.pi) * (j / float(s_n))
            ring.append(bm.verts.new((rad * math.cos(th), rad * math.sin(th), z)))
        rings.append(ring)
    for i in range(n_seg):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(s_n):
            j2 = (j + 1) % s_n
            bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _apply_uv_and_tag(parts, name, bm, mid, (0, 0, 0), mat, color, role, quat=quat)


def _radial_windows(glow_parts, name, center, radius, count, win_w, win_h, win_d,
                    mat, color, angle_offset=0.0):
    """Ring of radial glowing windows around an arbitrary (cx, cy, cz) center."""
    cx, cy, cz = center
    for i in range(int(count)):
        th = angle_offset + (2.0 * math.pi) * (i / float(count))
        x = cx + radius * math.cos(th)
        z = cz + radius * math.sin(th)
        sk.box(glow_parts, f'{name}-{i}', (x, cy, z), (win_d, win_h, win_w),
               mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


# ---------------------------------------------------------------------------
# Gilded Chain Opulent Architectural Modules
# ---------------------------------------------------------------------------

def _ceremonial_pylon(hull, glow, mats, name, loc, yaw_rad, height, scale=1.0, detail=3):
    """Soaring sculpted ivory-and-gold Gilded Chain blade-spire obelisk pylon (watertight overlap across all LODs)."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    s = float(scale)
    dx, dz = math.cos(yaw_rad), math.sin(yaw_rad)

    sk.box(hull, f'{name}-ped', (cx, cy + 1.4 * s, cz), (3.0 * s, 5.4 * s, 2.8 * s), hmat,
           color=IVORY, bevel=0.20 * s if detail >= 2 else 0.0, rot_y=-yaw_rad)
    sk.box(hull, f'{name}-gold-b', (cx, cy + 4.1 * s, cz), (2.7 * s, 0.85 * s, 2.6 * s), hmat,
           color=GOLD, rot_y=-yaw_rad)
    # Continuous overlapping two-tier tapered shaft extending past height + 0.5*s into the finial tip
    sk.prism(hull, f'{name}-shaft-lo', (cx, cy + 4.0 * s + height * 0.28, cz),
             1.35 * s, 1.05 * s, height * 0.60, 6, hmat, color=IVORY, rot_y=-yaw_rad)
    hi_h = height * 0.50 + 0.9 * s
    sk.prism(hull, f'{name}-shaft-hi', (cx, cy + 4.0 * s + height * 0.77 + 0.25 * s, cz),
             1.08 * s, 0.48 * s, hi_h, 6, hmat, color=IVORY_DIM, rot_y=-yaw_rad)
    sk.prism(hull, f'{name}-collar', (cx, cy + 4.0 * s + height * 0.55, cz),
             1.25 * s, 1.15 * s, 0.72 * s, 6, hmat, color=GOLD, rot_y=-yaw_rad)
    # Finial tip embedded deeply (-0.7*s) into top of shaft-hi so zero gap exists on any LOD
    sk.prism(hull, f'{name}-tip', (cx, cy + 4.0 * s + height + 1.2 * s, cz),
             0.52 * s, 0.10 * s, 3.8 * s, 6, hmat, color=GOLD, rot_y=-yaw_rad)
    sk.box(hull, f'{name}-inset', (cx + dx * 0.96 * s, cy + 5.6 * s, cz + dz * 0.96 * s),
           (0.68 * s, 6.2 * s, 0.96 * s), hmat, color=CERAMIC, rot_y=-yaw_rad)
    sk.box(glow, f'{name}-slit', (cx + dx * 1.26 * s, cy + 5.6 * s, cz + dz * 1.26 * s),
           (0.16 * s, 5.2 * s, 0.34 * s), gmat, color=GLOW_PALE, role='emissive', rot_y=-yaw_rad)
    sk.prism(glow, f'{name}-jewel', (cx, cy + 4.0 * s + height + 2.3 * s, cz),
             0.28 * s, 0.28 * s, 0.85 * s, 6, gmat, color=GLOW_GOLD, role='emissive')
    if detail >= 2:
        _seg_strut(hull, f'{name}-grib',
                   (cx + dx * 1.18 * s, cy + 1.0 * s, cz + dz * 1.18 * s),
                   (cx + dx * 0.45 * s, cy + 4.0 * s + height * 0.98, cz + dz * 0.45 * s),
                   0.34 * s, hmat, color=GOLD, sides=6, step=2.2, detail=detail)


def _yacht_berth_finger(hull, glow, glaze, mats, name, origin, th, r_start, length,
                        y=-0.6, scale=1.0, detail=3):
    """Sleek ivory-topped, gold-lipped, obsidian-flanked Imperial yacht-berth finger."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    ox0, oz0 = origin
    cx, cz = math.cos(th), math.sin(th)
    px, pz = -cz, cx
    s = float(scale)
    rm = r_start + length * 0.5
    mx, mz = ox0 + cx * rm, oz0 + cz * rm

    _seg_box(hull, f'{name}-body', (mx, y, mz), (length, 2.2 * s, 3.2 * s), hmat,
             color=CERAMIC, rot_y=-th, step=2.8, detail=detail)
    _seg_box(hull, f'{name}-roof', (mx, y + 1.18 * s, mz), (length * 0.98, 0.44 * s, 3.45 * s), hmat,
             color=IVORY, rot_y=-th, step=2.8, detail=detail)
    for frac in (0.35, 0.70):
        rf = r_start + length * frac
        sk.box(hull, f'{name}-rib-{int(frac*100)}', (ox0 + cx * rf, y, oz0 + cz * rf),
               (0.85 * s, 2.6 * s, 3.65 * s), hmat, color=GOLD if frac < 0.5 else IVORY_DIM, rot_y=-th)
    for side in (-1.0, 1.0):
        ox, oz = px * 1.72 * s * side, pz * 1.72 * s * side
        sk.box(hull, f'{name}-gold-{int(side)}', (mx + ox, y + 0.92 * s, mz + oz),
               (length * 0.96, 0.22 * s, 0.20 * s), hmat, color=GOLD, rot_y=-th)
        sk.box(glaze, f'{name}-gz-{int(side)}', (mx + ox * 0.95, y - 0.05 * s, mz + oz * 0.95),
               (length * 0.86, 0.85 * s, 0.12 * s), zmat, color=GLAZE_TURQ, rot_y=-th)
        sk.box(glow, f'{name}-w-{int(side)}', (mx + ox, y - 0.05 * s, mz + oz),
               (length * 0.78, 0.34 * s, 0.12 * s), gmat, color=GLOW_TURQ, role='emissive', rot_y=-th)
    re = r_start + length
    sk.box(hull, f'{name}-collar', (ox0 + cx * re, y, oz0 + cz * re),
           (1.15 * s, 2.5 * s, 3.55 * s), hmat, color=GOLD, rot_y=-th)
    sk.box(hull, f'{name}-mouth', (ox0 + cx * (re + 0.45 * s), y, oz0 + cz * (re + 0.45 * s)),
           (0.42 * s, 1.6 * s, 2.4 * s), hmat, color=CERAMIC_LO, rot_y=-th)
    sk.box(glow, f'{name}-lit', (ox0 + cx * (re + 0.62 * s), y, oz0 + cz * (re + 0.62 * s)),
           (0.16 * s, 0.95 * s, 1.75 * s), gmat, color=GLOW_GOLD, role='emissive', rot_y=-th)


def _lamellar_obsidian_dome(hull, mats, name, loc, radius, height, n_ribs=8,
                            rib_thick=0.95, gothic_arches=False, detail=3):
    """Grand lamellar faceted black-obsidian dome framed by burnished-gold & ivory ribs."""
    hmat = mats['hull']
    cx, cy, cz = loc
    u_segs = 32 if detail >= 3 else (22 if detail >= 2 else 14)
    v_rings = 10 if detail >= 3 else (7 if detail >= 2 else 5)

    sk.dome(hull, f'{name}-vault', (cx, cy, cz), radius, height, hmat,
            color=CERAMIC, u_segs=u_segs, v_rings=v_rings)
    # Fine recessed lamellar courses evoking sculpted black-obsidian scales
    if detail >= 2:
        course_degs = (14, 28, 42, 56) if detail >= 3 else (20, 44)
        for idx, deg in enumerate(course_degs):
            phi = math.radians(deg)
            rr = radius * math.cos(phi) + 0.08
            yy = cy + height * math.sin(phi)
            col = CERAMIC_HI if idx % 2 == 0 else CERAMIC_LO
            sk.ring_tube(hull, f'{name}-course-{deg}', (cx, yy, cz), rr,
                         0.26, 0.30, hmat, color=col, segs=u_segs)
    # Monumental arched burnished-gold & ivory meridian ribs framing the obsidian dome
    n_seg = 6 if detail >= 2 else 3
    for i in range(n_ribs):
        th = (2.0 * math.pi) * (i / float(n_ribs))
        c, s = math.cos(th), math.sin(th)
        for seg_i in range(n_seg):
            p0 = (math.pi * 0.45) * (seg_i / float(n_seg))
            p1 = (math.pi * 0.45) * ((seg_i + 1) / float(n_seg))
            r0 = (radius + 0.34) * math.cos(p0)
            y0 = cy + (height + 0.24) * math.sin(p0)
            r1 = (radius + 0.34) * math.cos(p1)
            y1 = cy + (height + 0.24) * math.sin(p1)
            sk.strut(hull, f'{name}-rib-{i}-{seg_i}',
                     (cx + r0 * c, y0, cz + r0 * s),
                     (cx + r1 * c, y1, cz + r1 * s),
                     rib_thick if i % 2 == 0 else rib_thick * 0.80, hmat,
                     color=GOLD if seg_i % 2 == 0 else IVORY, sides=6)
        # Sculpted curved gothic arch crown riding smoothly OUTSIDE the dome surface!
        if gothic_arches and detail >= 2:
            th_mid = th + (math.pi / float(n_ribs))
            th_next = th + (2.0 * math.pi / float(n_ribs))
            n_ga = 4 if detail >= 3 else 3
            p_base = math.radians(6.0)
            p_peak = math.radians(48.0)
            for half_i, th_end in enumerate((th, th_next)):
                for gi in range(n_ga):
                    t0 = gi / float(n_ga)
                    t1 = (gi + 1) / float(n_ga)
                    # Smooth gothic pointed arch curve in (theta, phi) on dome surface
                    a0 = th_end + (th_mid - th_end) * t0
                    a1 = th_end + (th_mid - th_end) * t1
                    phi0 = p_base + (p_peak - p_base) * math.sin(t0 * math.pi * 0.5)
                    phi1 = p_base + (p_peak - p_base) * math.sin(t1 * math.pi * 0.5)
                    r0_g, y0_g = (radius + 0.34) * math.cos(phi0), cy + (height + 0.24) * math.sin(phi0)
                    r1_g, y1_g = (radius + 0.34) * math.cos(phi1), cy + (height + 0.24) * math.sin(phi1)
                    sk.strut(hull, f'{name}-garch-{i}-{half_i}-{gi}',
                             (cx + r0_g * math.cos(a0), y0_g, cz + r0_g * math.sin(a0)),
                             (cx + r1_g * math.cos(a1), y1_g, cz + r1_g * math.sin(a1)),
                             rib_thick * 0.54, hmat, color=GOLD if gi % 2 == 0 else IVORY, sides=6)


def _vip_satellite_pavilion(hull, glow, glaze, mats, name, loc, radius,
                            inward_yaw, finger_offsets=(0.0, 102.0, -102.0), detail=3):
    """Detached floating VIP Satellite Auction Pavilion (coherent miniature palace villa)."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cy, cz = loc
    r = float(radius)
    segs = 20 if detail >= 2 else 12

    # 1. Flared Immaculate-Ivory Terrace Skirt + Scalloped Burnished-Gold Rim
    sk.prism(hull, f'{name}-sk-u', (cx, cy + 0.4, cz), r, r * 0.84, 2.2, segs, hmat, color=IVORY)
    sk.prism(hull, f'{name}-sk-l', (cx, cy - 1.5, cz), r * 0.88, r, 1.9, segs, hmat, color=IVORY_DIM)
    sk.ring_tube(hull, f'{name}-sk-g', (cx, cy - 0.5, cz), r + 0.22, 0.62, 0.48,
                 hmat, color=GOLD, segs=segs)
    sk.ring_tube(hull, f'{name}-sk-c', (cx, cy - 2.3, cz), r * 0.88, 1.1, 0.72,
                 hmat, color=CERAMIC, segs=segs)

    # 2. Glowing Cold-Turquoise Panoramic Observation Gallery (core widened flush behind windows)
    gr = r * 0.82
    sk.prism(hull, f'{name}-gal-core', (cx, cy + 2.8, cz), gr * 0.97, gr * 0.97, 3.1,
             segs, hmat, color=CERAMIC_LO)
    sk.prism(glaze, f'{name}-gal-gz', (cx, cy + 2.8, cz), gr * 0.99, gr * 0.99, 2.5,
             segs, zmat, color=GLAZE_TURQ)
    _radial_windows(glow, f'{name}-gal-w', (cx, cy + 2.8, cz), gr * 1.00,
                    16 if detail >= 2 else 8, 1.25, 1.15, 0.16, gmat, GLOW_TURQ)
    sk.prism(hull, f'{name}-gal-corn', (cx, cy + 4.4, cz), gr * 1.05, gr * 0.96, 0.85,
             segs, hmat, color=IVORY)
    sk.ring_tube(hull, f'{name}-gal-gtop', (cx, cy + 4.05, cz), gr * 1.03, 0.42, 0.34,
                 hmat, color=GOLD, segs=segs)
    n_m = 12 if detail >= 2 else 6
    for mi in range(n_m):
        th = (2.0 * math.pi) * (mi / float(n_m))
        sk.box(hull, f'{name}-mul-{mi}',
               (cx + math.cos(th) * (gr * 1.02), cy + 2.8, cz + math.sin(th) * (gr * 1.02)),
               (0.32, 2.8, 0.28), hmat, color=GOLD if mi % 2 == 0 else IVORY_DIM, rot_y=-th)

    # 3. Ribbed Black-Obsidian & Gold Dome + Golden Finial Spire
    _lamellar_obsidian_dome(hull, mats, f'{name}-dome', (cx, cy + 4.6, cz),
                            r * 0.78, r * 0.72, n_ribs=6, rib_thick=0.46,
                            gothic_arches=False, detail=max(1, detail - 1))
    dome_top = cy + 4.6 + r * 0.72
    sk.prism(hull, f'{name}-cap-g', (cx, dome_top + 0.1, cz), r * 0.28, r * 0.18, 1.1,
             10, hmat, color=GOLD)
    sk.prism(hull, f'{name}-fin-iv', (cx, dome_top + 1.6, cz), r * 0.16, r * 0.08, 2.4,
             8, hmat, color=IVORY)
    _seg_strut(hull, f'{name}-finial', (cx, dome_top + 2.0, cz), (cx, dome_top + 7.2, cz),
               0.52, hmat, color=GOLD, sides=6, step=2.0, detail=detail)
    sk.prism(glow, f'{name}-fin-lit', (cx, dome_top + 6.5, cz), 0.38, 0.38, 0.95, 6,
             gmat, color=GLOW_GOLD, role='emissive')

    # 4. Three Tall Sculpted Ivory-and-Gold Corner Finials + 3 Mini Yacht-Berth Fingers
    for fi, d_deg in enumerate(finger_offsets):
        f_th = inward_yaw + math.radians(d_deg)
        _yacht_berth_finger(hull, glow, glaze, mats, f'{name}-fp-{fi}', (cx, cz),
                            f_th, r * 0.80, 4.0, y=cy - 0.8, scale=0.60, detail=max(1, detail - 1))
        p_th = f_th + math.radians(52.0)
        _ceremonial_pylon(hull, glow, mats, f'{name}-pyl-{fi}',
                          (cx + math.cos(p_th) * (r * 0.86), cy + 0.4, cz + math.sin(p_th) * (r * 0.86)),
                          p_th, 7.6, scale=0.52, detail=max(1, detail - 1))

    # 5. Glowing Inverted Obsidian & Champagne-Gold Chandelier Under-Cone Drop
    v_tiers = [
        (-4.0, r * 0.64, r * 0.82, 3.4, CERAMIC,    True,  GLOW_GOLD),
        (-7.4, r * 0.42, r * 0.62, 3.6, CERAMIC_HI, True,  GLOW_TURQ),
        (-10.6, r * 0.22, r * 0.40, 3.2, CERAMIC_LO, False, GLOW_GOLD),
        (-13.2, 0.45, r * 0.20, 2.4, GOLD,          False, GLOW_GOLD),
    ]
    for tidx, (dy, r1, r2, vh, col, lit, gcol) in enumerate(v_tiers):
        sk.prism(hull, f'{name}-u{tidx}', (cx, cy + dy, cz), r1, r2, vh,
                 14 if detail >= 2 else 8, hmat, color=col)
        sk.ring_tube(hull, f'{name}-ug{tidx}', (cx, cy + dy + vh * 0.42, cz),
                     (r1 + r2) * 0.5 + 0.14, 0.36, 0.28, hmat, color=GOLD, segs=14 if detail >= 2 else 8)
        if lit:
            _radial_windows(glow, f'{name}-uw{tidx}', (cx, cy + dy, cz), (r1 + r2) * 0.5 + 0.16,
                            10 if detail >= 2 else 6, 0.95, 0.44, 0.16, gmat, gcol)
    sk.prism(glow, f'{name}-drop', (cx, cy - 14.8, cz), 0.72, 0.22, 1.8, 8,
             gmat, color=GLOW_GOLD, role='emissive')


def _imperial_skybridge(hull, glow, glaze, mats, name, p_deck0, p_deck1,
                        p_arch0, p_arch1, arch_lift=2.2, detail=3):
    """Opulent arched Gilded Chain covered sky-promenade & lower flying-buttress arch (all 3 LODs)."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    a = Vector(p_deck0)
    b = Vector(p_deck1)
    aa = Vector(p_arch0)
    ab = Vector(p_arch1)
    horiz = Vector((b.x - a.x, 0.0, b.z - a.z))
    if horiz.length < 1e-4:
        horiz = Vector((1.0, 0.0, 0.0))
    horiz.normalize()
    side = Vector((-horiz.z, 0.0, horiz.x))
    yaw = math.atan2(horiz.z, horiz.x)

    # 1. Sweeping Covered Ivory-and-Gold Gallery Promenade (continuous overlapping segments on all LODs)
    n_seg = 8 if detail >= 3 else (6 if detail == 2 else 4)
    deck_pts = []
    arch_pts = []
    for i in range(n_seg + 1):
        t = i / float(n_seg)
        dp = a.lerp(b, t)
        dp.y += arch_lift * 4.0 * t * (1.0 - t)
        deck_pts.append(dp)
        ap = aa.lerp(ab, t)
        ap.y += (arch_lift + 1.8) * 4.0 * t * (1.0 - t)
        arch_pts.append(ap)

    for i in range(n_seg):
        q0, q1 = deck_pts[i], deck_pts[i + 1]
        mid = (q0 + q1) * 0.5
        seg_len = (q1 - q0).length + 0.85
        # Solid structural obsidian keel + pressurized gallery core + ivory vaulted canopy + gold edge rails
        _seg_strut(hull, f'{name}-keel-{i}', q0 - Vector((0, 0.9, 0)), q1 - Vector((0, 0.9, 0)),
                   3.2, hmat, color=CERAMIC, sides=6, step=2.8, detail=detail)
        _seg_strut(hull, f'{name}-core-{i}', q0 + Vector((0, 0.65, 0)), q1 + Vector((0, 0.65, 0)),
                   3.4, hmat, color=CERAMIC_LO, sides=6, step=2.8, detail=detail)
        _seg_strut(hull, f'{name}-roof-{i}', q0 + Vector((0, 2.0, 0)), q1 + Vector((0, 2.0, 0)),
                   2.6, hmat, color=IVORY, sides=6, step=2.8, detail=detail)
        for sgn in (-1.0, 1.0):
            s_off = side * (1.88 * sgn)
            _seg_strut(hull, f'{name}-grail-lo-{i}-{int(sgn)}',
                       q0 + s_off - Vector((0, 0.35, 0)), q1 + s_off - Vector((0, 0.35, 0)),
                       0.68, hmat, color=GOLD, sides=6, step=2.8, detail=detail)
            _seg_strut(hull, f'{name}-grail-hi-{i}-{int(sgn)}',
                       q0 + s_off + Vector((0, 1.75, 0)), q1 + s_off + Vector((0, 1.75, 0)),
                       0.58, hmat, color=GOLD, sides=6, step=2.8, detail=detail)
            # Flush recessed gallery window lamps seated tightly against the obsidian core
            if detail >= 2 or i % 2 == 0:
                sk.box(glaze, f'{name}-gz-{i}-{int(sgn)}',
                       (mid.x + s_off.x * 0.92, mid.y + 0.72, mid.z + s_off.z * 0.92),
                       (seg_len * 0.78, 1.35, 0.16), zmat, color=GLAZE_TURQ, rot_y=-yaw)
                sk.box(glow, f'{name}-lit-{i}-{int(sgn)}',
                       (mid.x + s_off.x * 0.96, mid.y + 0.72, mid.z + s_off.z * 0.96),
                       (seg_len * 0.72, 0.52, 0.18), gmat,
                       color=GLOW_TURQ if i % 2 == 0 else GLOW_GOLD, role='emissive', rot_y=-yaw)
        # Lower gilded flying-buttress arch rib underneath the sky-bridge
        r0, r1 = arch_pts[i], arch_pts[i + 1]
        _seg_strut(hull, f'{name}-arch-{i}', r0, r1, 2.2, hmat, color=GOLD, sides=6, step=2.8, detail=detail)
        _seg_strut(hull, f'{name}-arch-c-{i}', r0 - Vector((0, 0.9, 0)), r1 - Vector((0, 0.9, 0)),
                   1.8, hmat, color=CERAMIC_LO, sides=6, step=2.8, detail=detail)

    # Ornate arched ivory-and-gold colonnade rib portals & vertical spandrel pillars tying arch -> promenade
    for i in range(n_seg + 1):
        dp = deck_pts[i]
        ap = arch_pts[i]
        sk.box(hull, f'{name}-rib-{i}', (dp.x, dp.y + 0.65, dp.z), (1.05, 3.6, 4.9),
               hmat, color=IVORY if i % 2 == 0 else GOLD, rot_y=-yaw)
        _seg_strut(hull, f'{name}-spandrel-{i}', ap - Vector((0, 0.5, 0)), dp + Vector((0, 0.2, 0)),
                   1.25, hmat, color=GOLD if i % 2 == 0 else IVORY_DIM, sides=6, step=2.6, detail=detail)
    # Grand portal collar plinths locking both bridge ends deeply into palace & pavilion skirts
    for tag, pt in (('pal', a), ('sat', b)):
        sk.box(hull, f'{name}-abut-{tag}', (pt.x, pt.y + 0.4, pt.z), (4.6, 5.2, 6.2),
               hmat, color=IVORY, rot_y=-yaw)
        sk.box(hull, f'{name}-agold-{tag}', (pt.x, pt.y + 3.0, pt.z), (4.8, 0.85, 6.4),
               hmat, color=GOLD, rot_y=-yaw)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. MONUMENTAL CENTRAL BLACK-OBSIDIAN & GOLD PALACE ROTUNDA at (-6, 0, 0)
    # =========================================================================
    px0, pz0 = -6.0, 0.0
    c_segs = 44 if detail >= 3 else (28 if detail >= 2 else 18)

    # Grand Lamellar Faceted Black-Obsidian Dome with gothic gold crown arches (r = 32, y -> +38)
    _lamellar_obsidian_dome(hull, mats, 'palace-dome', (px0, 10.0, pz0),
                            32.0, 28.0, n_ribs=8, rib_thick=1.18,
                            gothic_arches=True, detail=detail)

    # Sculpted Golden Oculus Crown Terrace & Finial Spire (y = +37.2 -> +51.2!)
    sk.prism(hull, 'crown-terrace', (px0, 37.6, pz0), 12.2, 10.2, 2.4, 24 if detail >= 2 else 12,
             hmat, color=CERAMIC_HI, bevel=0.18 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'crown-gold-1', (px0, 38.9, pz0), 10.6, 0.95, 0.65, hmat,
                 color=GOLD, segs=24 if detail >= 2 else 12)
    sk.dome(hull, 'crown-cupola-1', (px0, 38.8, pz0), 9.0, 4.6, hmat,
            color=CERAMIC, u_segs=20 if detail >= 2 else 12, v_rings=6)
    _radial_windows(glow, 'crown-w1', (px0, 39.8, pz0), 8.6, 16 if detail >= 2 else 8,
                    1.05, 0.56, 0.18, gmat, GLOW_PALE)
    sk.prism(hull, 'crown-lan-base', (px0, 43.8, pz0), 4.2, 3.2, 2.4, 12, hmat, color=IVORY)
    sk.prism(hull, 'crown-lan-body', (px0, 45.8, pz0), 3.0, 2.2, 2.2, 12, hmat, color=CERAMIC)
    _radial_windows(glow, 'crown-w2', (px0, 45.8, pz0), 2.75, 10 if detail >= 2 else 6,
                    0.65, 1.35, 0.18, gmat, GLOW_GOLD)
    sk.dome(hull, 'crown-cap-gold', (px0, 46.8, pz0), 2.5, 2.2, hmat, color=GOLD, u_segs=14, v_rings=5)
    _seg_strut(hull, 'palace-finial', (px0, 48.0, pz0), (px0, 51.2, pz0),
               0.95, hmat, color=GOLD, sides=8, step=1.8, detail=detail)
    sk.prism(glow, 'finial-jewel', (px0, 50.6, pz0), 0.55, 0.35, 1.2, 8,
             gmat, color=GLOW_GOLD, role='emissive')

    # Radiant 360-deg Cold-Turquoise Panoramic Glass Observation Gallery (core flush behind windows)
    sk.prism(hull, 'gal-upper-corn', (px0, 10.1, pz0), 34.4, 32.8, 1.4, c_segs, hmat, color=IVORY)
    sk.ring_tube(hull, 'gal-gold-top', (px0, 9.35, pz0), 34.1, 0.72, 0.52, hmat, color=GOLD, segs=c_segs)
    sk.prism(hull, 'gal-core', (px0, 6.6, pz0), 32.75, 32.75, 6.2, c_segs, hmat, color=CERAMIC_LO)
    sk.prism(glaze, 'gal-glass', (px0, 6.6, pz0), 33.15, 33.15, 5.4, c_segs, zmat, color=GLAZE_TURQ)
    _radial_windows(glow, 'gal-lights-hi', (px0, 7.6, pz0), 33.24, 44 if detail >= 3 else (28 if detail >= 2 else 16),
                    2.4, 1.35, 0.18, gmat, GLOW_TURQ)
    _radial_windows(glow, 'gal-lights-lo', (px0, 5.4, pz0), 33.24, 44 if detail >= 3 else (28 if detail >= 2 else 16),
                    2.2, 0.95, 0.18, gmat, GLOW_PALE)
    n_mul = 48 if detail >= 3 else (24 if detail >= 2 else 12)
    for i in range(n_mul):
        th = (2.0 * math.pi) * (i / float(n_mul))
        sk.box(hull, f'gal-mul-{i}',
               (px0 + math.cos(th) * 33.48, 6.6, pz0 + math.sin(th) * 33.48),
               (0.55, 5.8, 0.44), hmat, color=GOLD if i % 2 == 0 else IVORY_DIM, rot_y=-th)

    # Immense Flared Immaculate-Ivory Promenade Skirt (r = 38.0 -> x max = +32.0!)
    sk.prism(hull, 'skirt-upper', (px0, 2.0, pz0), 38.0, 34.2, 3.2, c_segs, hmat, color=IVORY)
    sk.prism(hull, 'skirt-lower', (px0, -0.8, pz0), 36.2, 38.0, 2.8, c_segs, hmat, color=IVORY_DIM)
    sk.ring_tube(hull, 'skirt-gold-rim', (px0, 0.55, pz0), 38.2, 0.92, 0.68, hmat, color=GOLD, segs=c_segs)
    sk.ring_tube(hull, 'skirt-gold-lo', (px0, -2.0, pz0), 36.2, 1.4, 0.85, hmat, color=CERAMIC, segs=c_segs)
    sk.ring_tube(glow, 'skirt-prom-glow', (px0, -0.55, pz0), 37.9, 0.24, 0.34, gmat,
                 color=GLOW_GOLD, segs=40 if detail >= 2 else 20)
    if detail >= 2:
        for i in range(24):
            th = (2.0 * math.pi) * (i / 24.0)
            sk.box(hull, f'skirt-rib-{i}',
                   (px0 + math.cos(th) * 36.4, 1.8, pz0 + math.sin(th) * 36.4),
                   (4.2, 0.72, 0.55), hmat, color=GOLD if i % 2 == 0 else IVORY, rot_y=-th)

    # 4 Soaring Sculpted Ivory-and-Gold Ceremonial Spire Pylons framing the obsidian dome!
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        _ceremonial_pylon(hull, glow, mats, f'pal-pylon-{i}',
                          (px0 + math.cos(th) * 34.8, 1.2, pz0 + math.sin(th) * 34.8),
                          th, 22.5, scale=1.35, detail=detail)

    # 3 Cardinal Ornate Arched Medallion Portals (90, 180, 270 deg)
    for i in (1, 2, 3):
        th = (math.pi * 0.5) * i
        c, s = math.cos(th), math.sin(th)
        sk.box(hull, f'med-arch-{i}', (px0 + c * 35.6, 4.2, pz0 + s * 35.6), (3.8, 10.6, 6.2),
               hmat, color=IVORY, bevel=0.25 if detail >= 2 else 0.0, rot_y=-th)
        sk.box(hull, f'med-gold-{i}', (px0 + c * 37.2, 6.8, pz0 + s * 37.2), (1.0, 3.8, 3.6),
               hmat, color=GOLD, rot_y=-th)
        sk.box(glow, f'med-slit-{i}', (px0 + c * 37.65, 2.2, pz0 + s * 37.65), (0.24, 5.2, 1.45),
               gmat, color=GLOW_GOLD, role='emissive', rot_y=-th)

    # 6 Radiating Golden Yacht-Berth Fingers alternating cleanly between the 5 grand VIP sky-bridges
    finger_degs = (42, 104, 155, -166, -112, -42)
    for fi, deg in enumerate(finger_degs):
        th = math.radians(deg)
        flen = 11.4 if fi % 2 == 0 else 9.4
        _yacht_berth_finger(hull, glow, glaze, mats, f'pal-pier-{fi}', (px0, pz0),
                            th, 36.2, flen, y=-0.9, scale=1.05, detail=detail)

    # Magnificent Stepped Inverted Black-Obsidian & Gold Chandelier Vault Cone (y -> -43.5!)
    vault_tiers = [
        (-5.2,  30.5, 35.2, 6.0, CERAMIC,    True,  GLOW_TURQ),
        (-11.2, 24.5, 29.8, 6.2, CERAMIC_HI, True,  GLOW_GOLD),
        (-17.4, 18.8, 23.8, 6.4, CERAMIC,    True,  GLOW_TURQ),
        (-23.6, 13.6, 18.2, 6.2, CERAMIC_LO, True,  GLOW_GOLD),
        (-29.4,  9.2, 13.0, 5.8, CERAMIC,    True,  GLOW_TURQ),
        (-34.6,  5.6,  8.8, 5.0, CERAMIC_HI, True,  GLOW_GOLD),
        (-39.0,  2.2,  5.2, 4.2, GOLD,       False, GLOW_GOLD),
    ]
    for idx, (vy, r1, r2, vh, col, lit, gcol) in enumerate(vault_tiers):
        sk.prism(hull, f'vault-t{idx}', (px0, vy, pz0), r1, r2, vh,
                 28 if detail >= 2 else 14, hmat, color=col, bevel=0.16 if detail >= 2 else 0.0)
        sk.ring_tube(hull, f'vault-g{idx}', (px0, vy + vh * 0.44, pz0),
                     (r1 + r2) * 0.5 + 0.24, 0.62, 0.48, hmat, color=GOLD,
                     segs=28 if detail >= 2 else 14)
        if lit:
            _radial_windows(glow, f'vault-w{idx}', (px0, vy, pz0), (r1 + r2) * 0.5 + 0.24,
                            24 if detail >= 2 else 12, 1.55, 0.66, 0.20, gmat, gcol)
    sk.prism(glow, 'ventral-chandelier-drop', (px0, -42.4, pz0), 1.45, 0.35, 3.0, 12, gmat,
             color=GLOW_GOLD, role='emissive')

    # =========================================================================
    # 2. FIVE VIP AUCTION PAVILIONS UNIFIED VIA ARCHED GILDED SKY-PROMENADES!
    # =========================================================================
    satellites = [
        # (name, loc, radius, outward finger offsets, pal_deck_y, pal_arch_y, sat_arch_dy, arch_lift)
        ('sat-nw', (-64.0,  14.0, -36.0), 10.8, (115.0, -115.0, 180.0),  1.4,  -6.5, -6.5, 2.4),
        ('sat-sw', (-54.0, -10.0,  48.0), 10.6, (115.0, -115.0, 180.0),  0.0, -10.5, -6.2, 1.8),
        ('sat-ne', ( 12.0,  18.0, -64.0), 10.4, (115.0, -115.0, 180.0),  1.6,  -6.0, -6.5, 2.6),
        ('sat-se', ( 14.0, -12.0,  64.0), 10.4, (115.0, -115.0, 180.0),  0.0, -11.0, -5.8, 1.8),
        ('sat-w',  (-68.0,   4.0,   6.0), 10.2, (115.0, -115.0, 180.0),  0.8,  -8.5, -6.2, 2.2),
    ]
    for s_name, s_loc, s_rad, s_foffs, pd_y, pa_y, sa_dy, a_lift in satellites:
        inward_yaw = math.atan2(pz0 - s_loc[2], px0 - s_loc[0])
        _vip_satellite_pavilion(hull, glow, glaze, mats, s_name, s_loc, s_rad,
                                inward_yaw, finger_offsets=s_foffs, detail=detail)
        # Direction from palace center (-6, 0) outward toward satellite center
        out_yaw = math.atan2(s_loc[2] - pz0, s_loc[0] - px0)
        oc, os = math.cos(out_yaw), math.sin(out_yaw)
        p_deck0 = (px0 + oc * 33.5, pd_y, pz0 + os * 33.5)
        p_deck1 = (s_loc[0] - oc * (s_rad * 0.62), s_loc[1] - 0.3, s_loc[2] - os * (s_rad * 0.62))
        p_arch0 = (px0 + oc * 25.5, pa_y, pz0 + os * 25.5)
        p_arch1 = (s_loc[0] - oc * (s_rad * 0.42), s_loc[1] + sa_dy, s_loc[2] - os * (s_rad * 0.42))
        _imperial_skybridge(hull, glow, glaze, mats, f'{s_name}-bridge',
                            p_deck0, p_deck1, p_arch0, p_arch1, arch_lift=a_lift, detail=detail)

    # =========================================================================
    # 3. +X GRAND IMPERIAL YACHT PROMENADE CARPET (x = +31..+74, OPEN STARLIGHT!)
    # =========================================================================
    sk.box(hull, 'portal-wall', (30.4, 2.2, 0.0), (4.0, 15.2, 22.0),
           hmat, color=CERAMIC, bevel=0.22 if detail >= 2 else 0.0)
    sk.box(hull, 'portal-ivory-crown', (31.8, 9.6, 0.0), (1.8, 2.2, 21.4), hmat, color=IVORY)
    sk.box(hull, 'portal-gold-band', (32.0, 8.2, 0.0), (1.6, 0.65, 20.6), hmat, color=GOLD)
    for sz in (-8.4, 8.4):
        sk.box(hull, f'portal-pil-{int(sz)}', (31.8, 2.2, sz), (1.8, 14.4, 2.6), hmat, color=IVORY)
        sk.box(hull, f'portal-pgold-{int(sz)}', (32.5, 2.2, sz), (0.36, 13.0, 0.90), hmat, color=GOLD)
    sk.cyl_x(hull, 'portal-med-iv', (32.20, 5.2, 0.0), 3.1, 0.72, 18 if detail >= 2 else 10, hmat, color=IVORY)
    sk.cyl_x(hull, 'portal-med-g', (32.48, 5.2, 0.0), 2.45, 0.30, 18 if detail >= 2 else 10, hmat, color=GOLD)
    sk.cyl_x(hull, 'portal-med-c', (32.58, 5.2, 0.0), 1.75, 0.16, 12, hmat, color=CERAMIC)
    sk.cyl_x(glow, 'portal-med-lit', (32.64, 5.2, 0.0), 1.18, 0.10, 12, gmat, color=GLOW_PALE, role='emissive')
    sk.box(hull, 'portal-gate-rec', (32.15, -1.2, 0.0), (0.65, 7.0, 12.6), hmat, color=CERAMIC_LO)
    sk.box(glaze, 'portal-gate-gz', (32.46, -1.2, 0.0), (0.14, 5.8, 10.8), zmat, color=GLAZE_TURQ)
    sk.box(glow, 'portal-gate-lit', (32.58, -1.2, 0.0), (0.16, 4.8, 9.4), gmat, color=GLOW_GOLD, role='emissive')

    # Opulent Open Ivory-and-Gold Ceremonial Promenade Carpet Deck (ALL verts y <= -4.85!)
    _seg_box(hull, 'carpet-keel', (50.0, -6.25, 0.0), (47.0, 1.85, 19.2),
             hmat, color=CERAMIC_LO, step=2.8, detail=detail)
    _seg_box(hull, 'carpet-under', (48.0, -7.8, 0.0), (40.0, 1.5, 13.6),
             hmat, color=CERAMIC, step=2.8, detail=detail)
    _seg_box(hull, 'carpet-ivory', (51.0, -5.22, 0.0), (45.0, 0.36, 17.8),
             hmat, color=IVORY, step=2.8, detail=detail)
    for side in (-1.0, 1.0):
        _seg_box(hull, f'carpet-gtrim-{int(side)}', (51.0, -5.06, side * 8.65),
                 (45.2, 0.28, 0.72), hmat, color=GOLD, step=2.8, detail=detail)
        sk.box(glow, f'carpet-gglow-{int(side)}', (52.0, -4.96, side * 7.85),
               (42.0, 0.14, 0.34), gmat, color=GLOW_GOLD, role='emissive')
        sk.box(glow, f'carpet-tglow-{int(side)}', (52.0, -4.96, side * 7.05),
               (42.0, 0.12, 0.22), gmat, color=GLOW_TURQ, role='emissive')
    sk.box(hull, 'carpet-prow-iv', (74.2, -5.6, 0.0), (3.2, 1.3, 14.0), hmat, color=IVORY)
    sk.box(hull, 'carpet-prow-g', (75.8, -5.5, 0.0), (1.2, 1.0, 10.6), hmat, color=GOLD)
    sk.box(glow, 'carpet-prow-lit', (76.45, -5.5, 0.0), (0.20, 0.45, 9.2), gmat, color=GLOW_GOLD, role='emissive')

    # Imperial Landing Berth Cradle centered at (45.6, -5.0, 0.0) (ALL verts y <= -4.85!)
    sk.box(hull, 'pad-slab-obs', (45.6, -5.08, 0.0), (13.4, 0.18, 12.2), hmat, color=CERAMIC_HI)
    sk.box(hull, 'pad-trim-n', (45.6, -4.96, 5.5), (12.8, 0.18, 0.68), hmat, color=GOLD)
    sk.box(hull, 'pad-trim-s', (45.6, -4.96, -5.5), (12.8, 0.18, 0.68), hmat, color=GOLD)
    sk.box(hull, 'pad-trim-w', (39.4, -4.96, 0.0), (0.68, 0.18, 11.6), hmat, color=GOLD)
    sk.box(hull, 'pad-trim-e', (51.8, -4.96, 0.0), (0.68, 0.18, 11.6), hmat, color=GOLD)
    sk.box(glow, 'pad-glow-n', (45.6, -4.90, 4.95), (11.4, 0.10, 0.28), gmat, color=GLOW_GOLD, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -4.90, -4.95), (11.4, 0.10, 0.28), gmat, color=GLOW_GOLD, role='emissive')
    sk.box(glow, 'pad-glow-w', (39.9, -4.90, 0.0), (0.28, 0.10, 10.0), gmat, color=GLOW_PALE, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.3, -4.90, 0.0), (0.28, 0.10, 10.0), gmat, color=GLOW_PALE, role='emissive')
    for ci, cx in enumerate((55.5, 60.0, 64.5, 69.0, 73.0)):
        sk.box(glow, f'pad-lead-{ci}', (cx, -4.94, 0.0), (1.8, 0.12, 0.62), gmat,
               color=GLOW_GOLD if ci % 2 == 0 else GLOW_TURQ, role='emissive')

    # 3 Pairs of Soaring Sculpted Ivory-and-Gold Ceremonial Obelisk Pylons (|z| >= 11.5!)
    for oi, (ox, oh) in enumerate(((40.5, 16.5), (55.5, 14.2), (70.0, 12.2))):
        _seg_box(hull, f'ob-tie-{oi}', (ox, -6.2, 0.0), (3.4, 2.0, 28.0),
                 hmat, color=CERAMIC, step=2.8, detail=detail)
        sk.box(hull, f'ob-tieg-{oi}', (ox, -5.12, 0.0), (2.4, 0.32, 27.6), hmat, color=GOLD)
        for side in (-1.0, 1.0):
            s_tag = 'n' if side > 0 else 's'
            # Sculpted terraced ivory-and-gold obelisk plinth (blends smoothly with promenade!)
            sk.prism(hull, f'ob-base-{s_tag}-{oi}', (ox, -5.0, side * 13.2),
                     2.7, 2.2, 3.0, 8, hmat, color=IVORY)
            sk.prism(hull, f'ob-bgold-{s_tag}-{oi}', (ox, -3.5, side * 13.2),
                     2.35, 2.25, 0.55, 8, hmat, color=GOLD)
            _ceremonial_pylon(hull, glow, mats, f'ob-pylon-{s_tag}-{oi}',
                              (ox, -4.0, side * 13.2),
                              -math.pi * 0.5 if side > 0 else math.pi * 0.5,
                              oh, scale=0.88, detail=detail)

    # =========================================================================
    # 4. STATIC BEARING COLLAR & SPARKLING INVERTED GOLDEN CHANDELIER HALO
    #    Static circular collar at (0, -24, 0) anchored to vault & promenade keel;
    #    RIMWARD_RING_GROUP rotates flush around the collar with 8 gilded spokes!
    # =========================================================================
    ring_y = -24.0
    ring_r = 40.0
    rr_segs = 56 if detail >= 3 else (36 if detail >= 2 else 20)

    # Static gilded bearing collar centered on the spin axis (0, -24, 0)
    sk.ring_tube(hull, 'halo-bearing-core', (0.0, ring_y, 0.0), 21.8, 3.6, 3.6,
                 hmat, color=CERAMIC, segs=rr_segs)
    sk.ring_tube(hull, 'halo-bearing-gtop', (0.0, ring_y + 1.9, 0.0), 22.4, 2.2, 0.85,
                 hmat, color=GOLD, segs=rr_segs)
    sk.ring_tube(hull, 'halo-bearing-gbot', (0.0, ring_y - 1.9, 0.0), 22.4, 2.2, 0.85,
                 hmat, color=GOLD_DIM, segs=rr_segs)
    # 6 Ornate static gilded keel buttresses anchoring the bearing collar to palace vault & promenade keel
    for bi, (p0_b, p1_b) in enumerate((
        (( 19.8, ring_y + 1.2,  7.8), ( 31.0,  -7.6,  6.0)),
        (( 19.8, ring_y + 1.2, -7.8), ( 31.0,  -7.6, -6.0)),
        ((  2.0, ring_y + 1.2, 21.2), ( -4.0,  -7.5, 25.0)),
        ((  2.0, ring_y + 1.2,-21.2), ( -4.0,  -7.5,-25.0)),
        ((-16.5, ring_y + 1.2, 13.5), (-18.0, -11.0, 18.0)),
        ((-16.5, ring_y + 1.2,-13.5), (-18.0, -11.0,-18.0)),
    )):
        _seg_strut(hull, f'halo-brace-c-{bi}', p0_b, p1_b, 2.2, hmat, color=CERAMIC_HI, sides=6, step=2.8, detail=detail)
        _seg_strut(hull, f'halo-brace-g-{bi}',
                   (p0_b[0], p0_b[1] + 0.9, p0_b[2]), (p1_b[0], p1_b[1] + 0.9, p1_b[2]),
                   1.05, hmat, color=GOLD, sides=6, step=2.8, detail=detail)

    # Rotating inner gilded bearing race hugging the static collar (r = 23.4..25.4, 0.0u gap!)
    sk.ring_tube(rhull, 'chan-hub-race', (0.0, 0.1, 0.0), 24.4, 2.2, 2.8,
                 hmat, color=GOLD, segs=rr_segs)
    sk.ring_tube(rhull, 'chan-hub-iv', (0.0, 1.55, 0.0), 24.4, 1.5, 0.60,
                 hmat, color=IVORY, segs=rr_segs)
    sk.ring_tube(rhull, 'chan-halo-out', (0.0, 0.4, 0.0), ring_r, 2.0, 1.5,
                 hmat, color=GOLD, segs=rr_segs, bevel=0.18 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'chan-halo-iv', (0.0, 1.32, 0.0), ring_r, 1.4, 0.42,
                 hmat, color=IVORY, segs=rr_segs)
    sk.ring_tube(rhull, 'chan-halo-in', (0.0, 0.2, 0.0), ring_r - 4.4, 1.1, 0.95,
                 hmat, color=GOLD_DIM, segs=rr_segs)
    sk.ring_tube(rglow, 'chan-halo-glow', (0.0, -0.45, 0.0), ring_r, 0.65, 0.24,
                 gmat, color=GLOW_GOLD, segs=40 if detail >= 2 else 20)

    # 8 Ornate Ivory-and-Gold Filigree Spokes spanning hub race (r=24.0) -> chandelier halo (r=40.0) across ALL LODs
    for i in range(8):
        th = (2.0 * math.pi) * (i / 8.0)
        c, s = math.cos(th), math.sin(th)
        _seg_strut(rhull, f'chan-spoke-main-{i}',
                   (c * 23.8, 0.2, s * 23.8), (c * (ring_r - 0.2), 0.3, s * (ring_r - 0.2)),
                   1.55, hmat, color=IVORY if i % 2 == 0 else GOLD, sides=6, step=2.8, detail=detail)
        _seg_strut(rhull, f'chan-spoke-top-{i}',
                   (c * 24.0, 1.35, s * 24.0), (c * (ring_r - 4.2), 0.9, s * (ring_r - 4.2)),
                   0.68, hmat, color=GOLD, sides=6, step=2.8, detail=detail)
        sk.box(rhull, f'chan-spoke-col-{i}', (c * 31.8, 0.35, s * 31.8),
               (1.6, 2.0, 2.2), hmat, color=CERAMIC_HI, rot_y=-th)
        sk.box(rglow, f'chan-spoke-lit-{i}', (c * 31.8, 1.4, s * 31.8),
               (0.85, 0.22, 1.25), gmat, color=GLOW_GOLD, role='emissive', rot_y=-th)

    n_fil = 24 if detail >= 2 else 12
    for i in range(n_fil):
        th = (2.0 * math.pi) * (i / float(n_fil))
        c, s = math.cos(th), math.sin(th)
        sk.box(rhull, f'chan-fil-{i}', (c * (ring_r - 2.2), 0.3, s * (ring_r - 2.2)),
               (4.6, 0.55, 0.55), hmat, color=GOLD if i % 2 == 0 else IVORY, rot_y=-th)

    for i in range(12):
        th = (2.0 * math.pi) * (i / 12.0)
        c, s = math.cos(th), math.sin(th)
        px, pz = c * ring_r, s * ring_r
        sk.prism(rhull, f'chan-pbase-{i}', (px, 0.4, pz), 2.1, 1.6, 2.6, 8, hmat, color=CERAMIC)
        sk.prism(rhull, f'chan-pgold-{i}', (px, 2.0, pz), 1.8, 0.85, 1.4, 8, hmat, color=GOLD)
        sk.prism(rhull, f'chan-pcone-{i}', (px, -1.6, pz), 0.85, 1.8, 1.8, 8, hmat, color=GOLD)
        sk.prism(rglow, f'chan-crys-{i}', (px, -2.9, pz), 0.35, 1.15, 1.7, 8, gmat,
                 color=GLOW_GOLD if i % 2 == 0 else GLOW_PALE, role='emissive')
        sk.box(rglow, f'chan-band-{i}', (c * (ring_r + 1.9), 0.4, s * (ring_r + 1.9)),
               (0.18, 0.72, 2.2), gmat, color=GLOW_TURQ if i % 3 == 0 else GLOW_GOLD,
               role='emissive', rot_y=-th)

    return {'ring_y': ring_y, 'beacon_pos': (px0, 51.2, pz0), 'mega': True}
