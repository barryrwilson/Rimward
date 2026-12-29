"""Freehold Compact orbital mega-station — Sprawling Multi-Level Patchwork Homestead Village & Greenhouse Cluster.

Visual charter: docs/FactionExamples/03-freehold-compact-station.png
Palette harmony: scripts/ship_skins/freehold.py
  - Barn red civic domes & modules: #8E3E33 / #6E2F26
  - Weathered cream hull panels:    #C6BA9C / #A6997C
  - Faded slate-blue donated drums: #55778C / #415E70
  - Bare structural steel & iron:   #6E675F / #3B3733
  - Warm amber cabin windows:       #FFBC62 / #F09A3E
  - Sunlit botanical greenhouse:    #FFE27A (foliage core) + #C4A24A (canopy glaze)

Bespoke Megastructure Archetype (100% Connected Asymmetric Orbital Town, scaled 8x):
  1. Dense Central Patchwork Civic Village (r ~ 28..30):
     ribbed Barn-Red Civic Rotunda Dome, Grand Sunlit Barrel-Vaulted Glass Conservatory
     Greenhouse, a patchwork terraced East Market & Concourse Quarter uniting the village
     into the +X quay, a cozy jumble of donated faded slate-blue & weathered-cream
     cylindrical freighter hulls bolted sideways at human angles, twin spherical water
     tanks, warm amber cabin windows everywhere, and ONE tall crooked off-center community
     Lighthouse Watchtower rising at (-14, 0, +14) to y = +46.2!
  2. Four Asymmetric Sprawling Neighborhood Clusters at irregular angles & staggered
     elevations — connected solidly back into the central village via subdivided riveted
     wrought-iron truss skywalks, glazed conservatory transit tubes & pipe bundles:
     - West Agricultural Commons (-56, +6, -24): 3 barrel-vaulted glass hydroponic
       greenhouses + twin big cream water-reservoir spheres!
     - Northwest Donated-Hull Co-op (-48, -6, +46): 5 mismatched slate-blue & barn-red
       freighter drum habitats stacked & welded side-by-side!
     - North Civic Foundry & Silo Yard (+6, +8, +62): weathered-cream workshop halls,
       4 banded cargo silos & wrought-iron salvage gantry!
     - South Homestead Commons & Relay Spire (-10, -4, -64): cozy barn-red domed
       community hall, sunlit glass conservatory wing & tall beacon mast (y = +38.2)!
  3. +X Welcoming Open Homestead Quay (x = +30..+70, OPEN sky overhead):
     asymmetric community dock! Along -Z (z <= -10.8), a sunlit barrel-vaulted Welcome
     Conservatory & Warm Amber Concourse Gallery; along +Z (z >= +10.8), open wrought-iron
     unloading cranes, hanging warm lantern posts & a small docked slate-blue harbor
     tug-drum, framing the riveted cream/barn-red Landing Deck at (45.6, -5.1, 0).
  4. Iconic Slow-Turning Ventral Hydroponic Farm-Ring (RIMWARD_RING_GROUP at
     ring_y = -21.0, r = 46.0): patchwork cream, barn-red & sunlit glass greenhouse
     gravity wheel turning peacefully beneath the orbital village!
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

CREAM      = '#C6BA9C'
CREAM_DIM  = '#A6997C'
BARN_RED   = '#8E3E33'
RED_DARK   = '#6E2F26'
SLATE_BLUE = '#55778C'
BLUE_DIM   = '#415E70'
STEEL      = '#6E675F'
IRON       = '#3B3733'
RECESS     = '#23201D'

GLOW_AMBER = '#FFBC62'
GLOW_WARM  = '#F09A3E'
GLOW_LEAF  = '#FFE27A'
GLAZE_BIO  = '#C4A24A'
GLAZE_WARM = '#B89552'


# ---------------------------------------------------------------------------
# Subdivided structural helpers (guarantee >= 97% 6-connected 4u voxel mass!)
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
             rot_y=0.0, step=2.6, detail=3):
    """Subdivided rectangular beam/slab along its longest axis on lod0."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    if detail < 3 or max(sx, sy, sz) <= step * 1.1:
        return sk.box(parts, name, loc, size, mat, color=color, role=role,
                      bevel=0.14 if detail >= 2 else 0.0, rot_y=rot_y)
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
               sides=6, step=1.8, detail=3):
    """Watertight polygonal strut/pipe with intermediate rings on lod0."""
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


def _poly_r(radius, sides, th, rot_y=0.0, ring_tube=False):
    """Exact distance from center to the perimeter of Blender create_cone(segments=sides)
    or sk.ring_tube(segs=sides) rotated by brot_y(rot_y) at station angle th."""
    n = max(3, int(sides))
    step = (2.0 * math.pi) / float(n)
    if ring_tube:
        # sk.ring_tube puts vertices at k * step -> flat chords centered at (k+0.5)*step
        face0 = -float(rot_y) + step * 0.5
    else:
        face0 = -float(rot_y) + (0.0 if (n % 4 == 2) else step * 0.5)
    delta = ((th - face0 + step * 0.5) % step) - step * 0.5
    return float(radius) * math.cos(math.pi / float(n)) / max(0.2, math.cos(delta))


def _radial_windows(glow_parts, name, center, radius, count, win_w, win_h, win_d,
                    mat, color, angle_offset=0.0, sides=None, rot_y=0.0, ring_tube=False):
    """Ring of glowing cabin windows around an arbitrary (cx, cy, cz) center."""
    cx, cy, cz = center
    for i in range(int(count)):
        th = angle_offset + (2.0 * math.pi) * (i / float(count))
        r = _poly_r(radius, sides, th, rot_y=rot_y, ring_tube=ring_tube) if sides is not None else float(radius)
        x = cx + r * math.cos(th)
        z = cz + r * math.sin(th)
        sk.box(glow_parts, f'{name}-{i}', (x, cy, z), (win_d, win_h, win_w),
               mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


# ---------------------------------------------------------------------------
# Freehold Homestead Architectural Modules
# ---------------------------------------------------------------------------

def _greenhouse_vault(hull, glow, glaze, mats, name, loc, width, height, length,
                      rot_y=0.0, detail=3):
    """Sunlit curved barrel-vaulted Freehold greenhouse with exterior iron arch ribs."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cy, cz = loc
    sk.box(hull, f'{name}-plinth', (cx, cy - 0.65, cz), (width * 1.06, 1.45, length * 1.06),
           hmat, color=CREAM_DIM, bevel=0.14 if detail >= 2 else 0.0, rot_y=rot_y)
    sk.barrel_vault(glow, f'{name}-flora', (cx, cy - 0.05, cz),
                    width * 0.84, height * 0.72, length * 0.88, gmat,
                    color=GLOW_LEAF, arch_segs=10 if detail >= 2 else 6, rot_y=rot_y)
    sk.barrel_vault(glaze, f'{name}-glass', (cx, cy, cz),
                    width * 0.96, height * 0.96, length * 0.95, zmat,
                    color=GLAZE_BIO, arch_segs=12 if detail >= 2 else 7, rot_y=rot_y)

    n_ribs = 6 if detail >= 3 else (4 if detail >= 2 else 3)
    c_r, s_r = math.cos(rot_y), math.sin(rot_y)
    hw = width * 0.50
    for i in range(n_ribs):
        lz = -length * 0.46 + (length * 0.92) * (i / float(max(1, n_ribs - 1)))
        n_arc = 7 if detail >= 2 else 4
        for j in range(n_arc):
            t0 = math.pi * (j / float(n_arc))
            t1 = math.pi * ((j + 1) / float(n_arc))
            x0, y0 = hw * math.cos(t0), height * math.sin(t0)
            x1, y1 = hw * math.cos(t1), height * math.sin(t1)
            p0 = (cx + x0 * c_r + lz * s_r, cy + y0, cz - x0 * s_r + lz * c_r)
            p1 = (cx + x1 * c_r + lz * s_r, cy + y1, cz - x1 * s_r + lz * c_r)
            sk.strut(hull, f'{name}-rib{i}-{j}', p0, p1, 0.24, hmat, color=IRON, sides=6)

    if detail >= 2:
        for deg in (28, 60, 90, 120, 152):
            th = math.radians(deg)
            lx = hw * math.cos(th)
            ly = height * math.sin(th)
            p0 = (cx + lx * c_r - (length * 0.48) * s_r, cy + ly, cz - lx * s_r - (length * 0.48) * c_r)
            p1 = (cx + lx * c_r + (length * 0.48) * s_r, cy + ly, cz - lx * s_r + (length * 0.48) * c_r)
            _seg_strut(hull, f'{name}-pur{deg}', p0, p1, 0.18, hmat, color=STEEL,
                       sides=4, step=2.6, detail=detail)


def _habitat_drum(hull, glow, mats, name, loc, radius, length, rot_y,
                  primary_col, patch_col, detail=3, dock_boom=False):
    """Donated horizontal cylindrical freighter hull drum with steel ribs & warm portholes."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    dx, dz = math.cos(rot_y), -math.sin(rot_y)
    px, pz = -dz, dx
    sides = 14 if detail >= 2 else 8

    sk.cyl_x(hull, f'{name}-aft', (cx - dx * length * 0.24, cy, cz - dz * length * 0.24),
             radius, length * 0.54, sides, hmat, color=primary_col,
             bevel=0.14 if detail >= 2 else 0.0, rot_y=rot_y)
    sk.cyl_x(hull, f'{name}-fwd', (cx + dx * length * 0.24, cy, cz + dz * length * 0.24),
             radius * 0.99, length * 0.54, sides, hmat, color=patch_col,
             bevel=0.14 if detail >= 2 else 0.0, rot_y=rot_y)
    for frac in (-0.42, -0.14, 0.14, 0.42):
        sk.cyl_x(hull, f'{name}-rib{int(frac*100)}',
                 (cx + dx * length * frac, cy, cz + dz * length * frac),
                 radius * 1.07, 0.46, sides, hmat, color=IRON, rot_y=rot_y)
    end_x = cx + dx * (length * 0.50)
    end_z = cz + dz * (length * 0.50)
    sk.cyl_x(hull, f'{name}-col', (end_x + dx * 0.35, cy, end_z + dz * 0.35),
             radius * 0.80, 0.9, sides, hmat, color=STEEL, rot_y=rot_y)
    sk.cyl_x(hull, f'{name}-mouth', (end_x + dx * 0.72, cy, end_z + dz * 0.72),
             radius * 0.56, 0.34, sides, hmat, color=RECESS, rot_y=rot_y)
    sk.cyl_x(glow, f'{name}-baylit', (end_x + dx * 0.84, cy - radius * 0.08, end_z + dz * 0.84),
             radius * 0.36, 0.14, 10, gmat, color=GLOW_AMBER, rot_y=rot_y)
    for side in (-1.0, 1.0):
        ox = px * (radius * 0.98) * side
        oz = pz * (radius * 0.98) * side
        n_ports = 4 if detail >= 2 else 2
        p0 = (cx - dx * (length * 0.34) + ox, cy + 0.15, cz - dz * (length * 0.34) + oz)
        p1 = (cx + dx * (length * 0.34) + ox, cy + 0.15, cz + dz * (length * 0.34) + oz)
        sk.window_strip_line(glow, f'{name}-p{int(side)}', p0, p1, n_ports,
                             0.80, 0.58, 0.18, gmat, GLOW_AMBER, rot_y=rot_y)
    if dock_boom:
        g_len = 4.6
        gx = end_x + dx * (g_len * 0.5 + 0.3)
        gz = end_z + dz * (g_len * 0.5 + 0.3)
        sk.box(hull, f'{name}-gantry', (gx, cy - radius * 0.42, gz),
               (g_len, 0.65, radius * 0.80), hmat, color=STEEL, rot_y=rot_y)
        sk.box(glow, f'{name}-glight',
               (end_x + dx * (g_len + 0.22), cy - radius * 0.42 + 0.14, end_z + dz * (g_len + 0.22)),
               (0.52, 0.38, radius * 0.68), gmat, color=GLOW_WARM, rot_y=rot_y)


def _water_sphere(hull, glow, mats, name, loc, radius, detail=3):
    """Pressurized weathered-cream spherical water/ice storage tank with steel cradle."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    r = float(radius)
    u_segs = 16 if detail >= 2 else 10
    sk.prism(hull, f'{name}-ped', (cx, cy - r * 0.95, cz), r * 0.86, r * 0.72, r * 0.9,
             10, hmat, color=IRON)
    sk.dome(hull, f'{name}-u', (cx, cy, cz), r, r * 0.98, hmat, color=CREAM, u_segs=u_segs, v_rings=6)
    sk.dome(hull, f'{name}-l', (cx, cy, cz), r, -r * 0.94, hmat, color=CREAM_DIM, u_segs=u_segs, v_rings=5)
    sk.prism(hull, f'{name}-eq', (cx, cy, cz), r * 1.05, r * 1.05, 0.72, u_segs, hmat, color=STEEL)
    sk.prism(hull, f'{name}-cap', (cx, cy + r * 0.98, cz), r * 0.24, r * 0.14, 1.4, 8, hmat, color=BARN_RED)
    sk.box(glow, f'{name}-lamp', (cx, cy + r * 0.98 + 0.72, cz), (0.48, 0.56, 0.48), gmat,
           color=GLOW_WARM, role='emissive')


def _homestead_skywalk(hull, glow, glaze, mats, name, p0, p1, glazed=True, detail=3):
    """Bustling riveted wrought-iron truss skywalk, glazed conservatory tube & pipe bundle."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    a = Vector(p0)
    b = Vector(p1)
    diff = b - a
    length = diff.length
    if length < 1.0:
        return
    fwd = diff.normalized()
    up_ref = Vector((0, 1, 0)) if abs(fwd.y) < 0.92 else Vector((1, 0, 0))
    side = fwd.cross(up_ref).normalized()
    up = side.cross(fwd).normalized()

    _seg_strut(hull, f'{name}-core', a, b, 3.6, hmat, color=CREAM_DIM, sides=8, step=2.2, detail=detail)
    _seg_strut(hull, f'{name}-top', a + up * 2.2, b + up * 2.2, 1.15, hmat, color=IRON,
               sides=6, step=2.2, detail=detail)
    for sx in (-1.7, 1.7):
        _seg_strut(hull, f'{name}-pipe-{int(sx*10)}', a + side * sx - up * 1.4,
                   b + side * sx - up * 1.4, 1.05, hmat,
                   color=STEEL if sx > 0 else BARN_RED, sides=6, step=2.2, detail=detail)
    n_col = max(3, int(length / 7.5)) if detail >= 2 else max(2, int(length / 14.0))
    yaw = math.atan2(-fwd.z, fwd.x)
    for ci in range(n_col):
        frac = (ci + 0.5) / float(n_col)
        c = a.lerp(b, frac)
        sk.box(hull, f'{name}-col-{ci}', (c.x, c.y, c.z), (1.8, 5.2, 5.4), hmat,
               color=IRON if ci % 2 == 0 else (BARN_RED if ci % 4 == 1 else SLATE_BLUE),
               rot_y=yaw)
        if detail >= 2 and ci < n_col - 1:
            c2 = a.lerp(b, (ci + 1.5) / float(n_col))
            sk.strut(hull, f'{name}-br-{ci}a', c + side * 2.2 + up * 1.6,
                     c2 + side * 2.2 - up * 1.6, 0.36, hmat, color=IRON, sides=4)
            sk.strut(hull, f'{name}-br-{ci}b', c - side * 2.2 - up * 1.6,
                     c2 - side * 2.2 + up * 1.6, 0.36, hmat, color=IRON, sides=4)
        for sgn in (-1.0, 1.0):
            wp = c + side * (2.25 * sgn) + up * 0.45
            sk.box(glow, f'{name}-lit-{ci}-{int(sgn)}', (wp.x, wp.y, wp.z),
                   (2.4, 0.72, 0.24), gmat,
                   color=GLOW_LEAF if (glazed and ci % 2 == 0) else GLOW_AMBER,
                   role='emissive', rot_y=yaw)
            if glazed:
                gp = c + side * (2.10 * sgn) + up * 0.45
                sk.box(glaze, f'{name}-gz-{ci}-{int(sgn)}', (gp.x, gp.y, gp.z),
                       (3.4, 1.25, 0.16), zmat, color=GLAZE_BIO, rot_y=yaw)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. DENSE CENTRAL PATCHWORK CIVIC VILLAGE (r ~ 28..30)
    # =========================================================================
    sk.prism(hull, 'hub-lower', (-2.0, -1.2, -1.0), 13.5, 14.2, 6.4, 12, hmat,
             color=CREAM_DIM, bevel=0.24 if detail >= 2 else 0.0)
    sk.prism(hull, 'hub-mid', (-2.0, 4.2, -1.0), 11.4, 10.6, 5.2, 12, hmat,
             color=CREAM, bevel=0.20 if detail >= 2 else 0.0)
    sk.prism(hull, 'hub-collar', (-2.0, 7.2, -1.0), 9.6, 9.0, 1.8, 16, hmat, color=STEEL)
    _radial_windows(glow, 'hub-w1', (-2.0, 4.2, -1.0), 11.0, 18 if detail >= 2 else 10,
                    1.25, 0.78, 0.44, gmat, GLOW_AMBER, sides=12)
    _radial_windows(glow, 'hub-w2', (-2.0, -0.8, -1.0), 13.9, 20 if detail >= 2 else 10,
                    1.35, 0.72, 0.46, gmat, GLOW_WARM, sides=12)

    # Signature Ribbed Barn-Red Civic Rotunda Dome
    sk.dome(hull, 'civic-dome', (-2.0, 8.0, -1.0), 8.8, 6.8, hmat,
            color=BARN_RED, u_segs=20 if detail >= 2 else 12, v_rings=8 if detail >= 2 else 5)
    sk.prism(hull, 'dome-band', (-2.0, 10.2, -1.0), 8.35, 7.55, 1.45, 20 if detail >= 2 else 12,
             hmat, color=CREAM)
    _radial_windows(glow, 'dome-ports', (-2.0, 10.2, -1.0), 8.05, 14 if detail >= 2 else 8,
                    0.95, 0.56, 0.22, gmat, GLOW_AMBER)
    if detail >= 2:
        for i in range(8):
            th = (math.pi / 4.0) * i
            for s in range(4):
                p0_phi = (math.pi * 0.5) * (s / 4.0)
                p1_phi = (math.pi * 0.5) * ((s + 1) / 4.0)
                r0, y0 = 8.92 * math.cos(p0_phi), 8.0 + 6.88 * math.sin(p0_phi)
                r1, y1 = 8.92 * math.cos(p1_phi), 8.0 + 6.88 * math.sin(p1_phi)
                sk.strut(hull, f'dome-rib-{i}-{s}',
                         (-2.0 + r0 * math.cos(th), y0, -1.0 + r0 * math.sin(th)),
                         (-2.0 + r1 * math.cos(th), y1, -1.0 + r1 * math.sin(th)),
                         0.34, hmat, color=CREAM_DIM, sides=6)
    sk.prism(hull, 'cupola-base', (-2.0, 15.2, -1.0), 3.4, 2.8, 2.2, 12, hmat, color=CREAM)
    _radial_windows(glow, 'cupola-win', (-2.0, 15.3, -1.0), 3.07, 8, 0.65, 0.52, 0.36, gmat, GLOW_AMBER, sides=12)
    sk.dome(hull, 'cupola-cap', (-2.0, 16.3, -1.0), 2.85, 2.2, hmat, color=BARN_RED, u_segs=14, v_rings=5)
    sk.spire_mast(hull, glow, 'civic-mast', (-2.0, 18.2, -1.0), 10.5, 1.05,
                  hmat, gmat, STEEL, CREAM, GLOW_AMBER, detail=detail)

    # Grand Sunlit Barrel-Vaulted Glass Conservatory Greenhouse in central village
    gh_rot = math.radians(20)
    sk.box(hull, 'gh-grand-deck', (4.5, 1.0, 10.5), (10.4, 6.8, 13.6), hmat,
           color=CREAM, bevel=0.22 if detail >= 2 else 0.0, rot_y=gh_rot)
    sk.box(hull, 'gh-grand-patch', (8.8, -0.4, 13.2), (4.6, 3.6, 0.45), hmat,
           color=SLATE_BLUE, rot_y=gh_rot)
    gh_nx, gh_nz = math.sin(gh_rot), math.cos(gh_rot)
    gh_tx, gh_tz = math.cos(gh_rot), -math.sin(gh_rot)
    gh_fcx, gh_fcz = 4.5 + gh_nx * 6.76, 10.5 + gh_nz * 6.76
    sk.window_strip_line(glow, 'gh-deck-wf',
                         (gh_fcx - gh_tx * 3.8, 1.8, gh_fcz - gh_tz * 3.8),
                         (gh_fcx + gh_tx * 3.8, 1.8, gh_fcz + gh_tz * 3.8),
                         6 if detail >= 2 else 3, 0.90, 0.68, 0.40, gmat, GLOW_AMBER, rot_y=gh_rot)
    _greenhouse_vault(hull, glow, glaze, mats, 'gh-grand',
                      (4.5, 4.8, 10.5), 8.2, 4.6, 12.2, rot_y=math.radians(20), detail=detail)

    # Cozy jumble of donated sideways cylindrical freighter hulls bolted around village
    sk.box(hull, 'vil-port-link', (-11.0, -0.8, 7.5), (11.5, 6.2, 10.5), hmat,
           color=CREAM, bevel=0.20 if detail >= 2 else 0.0, rot_y=math.radians(26))
    _habitat_drum(hull, glow, mats, 'vil-drum-b1', (-15.0, -1.2, 14.2), 3.8, 12.4,
                  math.radians(-128), SLATE_BLUE, CREAM, detail=detail, dock_boom=True)
    _habitat_drum(hull, glow, mats, 'vil-drum-b2', (-20.2, 1.0, 8.8), 3.4, 11.2,
                  math.radians(-146), BLUE_DIM, SLATE_BLUE, detail=detail, dock_boom=False)
    sk.box(hull, 'vil-aft-link', (-11.5, -1.2, -7.8), (11.0, 6.0, 9.6), hmat,
           color=CREAM_DIM, bevel=0.18 if detail >= 2 else 0.0, rot_y=math.radians(-22))
    _habitat_drum(hull, glow, mats, 'vil-drum-r1', (-17.5, -2.0, -11.0), 3.8, 12.2,
                  math.radians(156), BARN_RED, CREAM_DIM, detail=detail, dock_boom=False)
    sk.box(hull, 'vil-mkt-base', (3.5, -1.2, -13.8), (11.4, 6.2, 10.8), hmat,
           color=CREAM_DIM, bevel=0.20 if detail >= 2 else 0.0, rot_y=math.radians(-14))
    sk.dome(hull, 'vil-mkt-dome', (3.5, 2.0, -13.8), 4.8, 3.2, hmat, color=BARN_RED, u_segs=14, v_rings=6)
    _greenhouse_vault(hull, glow, glaze, mats, 'vil-gh-south',
                      (-4.5, 2.6, -15.2), 5.6, 3.0, 8.2, rot_y=math.radians(-18), detail=detail)
    sk.box(hull, 'vil-gh-sdeck', (-4.5, -0.6, -15.2), (6.6, 5.4, 9.2), hmat,
           color=SLATE_BLUE, rot_y=math.radians(-18))

    # Twin Spherical Pressurized Water Tanks nestled on the northwest village shoulder
    sk.box(hull, 'vil-wt-deck', (-14.5, 0.2, -16.0), (13.0, 4.8, 10.2), hmat,
           color=STEEL, rot_y=math.radians(34))
    _water_sphere(hull, glow, mats, 'vil-wt-1', (-12.5, 6.2, -14.8), 4.4, detail=detail)
    _water_sphere(hull, glow, mats, 'vil-wt-2', (-19.2, 4.2, -18.5), 3.6, detail=detail)

    # ONE TALL CROOKED OFF-CENTER COMMUNITY LIGHTHOUSE WATCHTOWER at (-14, 0, +14) -> y = +46.2!
    lx, lz = -14.0, 14.0
    sk.box(hull, 'lh-plinth', (lx, 0.0, lz), (8.8, 7.2, 8.8), hmat,
           color=CREAM, bevel=0.22 if detail >= 2 else 0.0)
    sk.box(hull, 'lh-patch-r', (lx + 3.2, 2.8, lz + 2.8), (4.2, 4.2, 4.2), hmat, color=BARN_RED)
    sk.prism(hull, 'lh-shaft-lo', (lx, 12.2, lz), 3.6, 2.7, 17.8, 10, hmat,
             color=CREAM, bevel=0.14 if detail >= 2 else 0.0)
    sh_rot = math.radians(16)
    sk.box(hull, 'lh-shack', (lx - 2.6, 15.5, lz + 1.8), (4.6, 4.2, 4.4), hmat,
           color=SLATE_BLUE, rot_y=sh_rot)
    sk.box(glow, 'lh-shack-w',
           (lx - 2.6 - 2.26 * math.cos(sh_rot), 15.6, lz + 1.8 + 2.26 * math.sin(sh_rot)),
           (0.38, 1.1, 2.2), gmat, color=GLOW_AMBER, role='emissive', rot_y=sh_rot)
    sk.prism(hull, 'lh-shaft-hi', (lx + 0.45, 27.8, lz - 0.35), 2.55, 1.85, 14.8, 10, hmat,
             color=CREAM_DIM, bevel=0.10 if detail >= 2 else 0.0)
    for gy, gr, gcol in ((9.5, 4.1, IRON), (18.5, 3.4, STEEL), (26.5, 2.9, BARN_RED), (34.4, 2.6, IRON)):
        gx_j = lx + (0.45 if gy > 20 else 0.0)
        gz_j = lz - (0.35 if gy > 20 else 0.0)
        sk.prism(hull, f'lh-gal-{int(gy)}', (gx_j, gy, gz_j), gr, gr * 0.94, 0.84, 10, hmat, color=gcol)
    _radial_windows(glow, 'lh-win-1', (lx, 13.0, lz), 3.11, 6, 0.72, 0.85, 0.40, gmat, GLOW_AMBER, sides=10)
    _radial_windows(glow, 'lh-win-2', (lx + 0.45, 29.0, lz - 0.35), 2.14, 6, 0.62, 0.85, 0.40, gmat, GLOW_WARM, sides=10)
    lx2, lz2 = lx + 0.45, lz - 0.35
    sk.prism(glaze, 'lh-lan-gz', (lx2, 37.0, lz2), 2.05, 2.05, 4.6, 12, zmat, color=GLAZE_WARM)
    sk.prism(glow, 'lh-lan-lit', (lx2, 37.0, lz2), 1.65, 1.65, 4.5, 10, gmat,
             color=GLOW_AMBER, role='emissive')
    for i in range(6):
        th = (math.pi / 3.0) * i
        sk.strut(hull, f'lh-cage-{i}',
                 (lx2 + math.cos(th) * 2.1, 34.0, lz2 + math.sin(th) * 2.1),
                 (lx2 + math.cos(th) * 2.1, 39.7, lz2 + math.sin(th) * 2.1),
                 0.28, hmat, color=IRON, sides=4)
    sk.dome(hull, 'lh-roof', (lx2, 39.1, lz2), 2.45, 2.3, hmat, color=BARN_RED, u_segs=14, v_rings=5)
    _seg_strut(hull, 'lh-mast', (lx2, 40.9, lz2), (lx2, 46.2, lz2), 0.52, hmat,
               color=STEEL, sides=6, step=2.0, detail=detail)
    sk.prism(glow, 'lh-tip-lamp', (lx2, 45.6, lz2), 0.44, 0.44, 0.78, 6, gmat,
             color=GLOW_WARM, role='emissive')

    # Ventral Reactor & Recycling Spindle (with wrought-iron bearing collars framing ventral farm-ring)
    sk.prism(hull, 'ventral-core', (0.0, -7.2, 0.0), 7.4, 9.6, 7.6, 12, hmat,
             color=STEEL, bevel=0.20 if detail >= 2 else 0.0)
    _radial_windows(glow, 'ventral-cw', (0.0, -7.2, 0.0), 8.5, 12 if detail >= 2 else 6,
                    1.05, 0.58, 0.42, gmat, GLOW_AMBER, sides=12)
    _seg_box(hull, 'ventral-spindle', (0.0, -18.5, 0.0), (8.2, 16.5, 8.2),
             hmat, color=CREAM_DIM, step=2.6, detail=detail)
    for vy, vr, vcol in ((-12.0, 6.2, IRON), (-16.2, 6.2, BARN_RED), (-18.8, 6.9, IRON),
                         (-23.2, 6.9, IRON), (-24.8, 6.2, IRON)):
        sk.prism(hull, f'ventral-rib-{int(-vy*10)}', (0.0, vy, 0.0), vr, vr, 1.0,
                 12, hmat, color=vcol)
    sk.prism(hull, 'ventral-drum', (0.0, -28.6, 0.0), 6.4, 5.6, 5.8, 12, hmat, color=BARN_RED)
    _radial_windows(glow, 'ventral-dw', (0.0, -28.6, 0.0), 6.0, 12 if detail >= 2 else 6,
                    1.0, 0.58, 0.42, gmat, GLOW_WARM, sides=12)
    sk.prism(hull, 'ventral-tail', (0.0, -33.2, 0.0), 1.8, 4.2, 4.6, 8, hmat, color=IRON)
    sk.prism(glow, 'ventral-lamp', (0.0, -35.8, 0.0), 0.95, 0.95, 0.85, 8, gmat,
             color=GLOW_AMBER, role='emissive')

    # =========================================================================
    # 2. FOUR ASYMMETRIC SPRAWLING NEIGHBORHOOD CLUSTERS + SUBDIVIDED SKYWALKS
    # =========================================================================

    # --- Cluster 1: West Agricultural Commons (-56, +6, -24) ---
    c1x, c1y, c1z = -56.0, 6.0, -24.0
    sk.box(hull, 'c1-deck', (c1x, c1y - 2.6, c1z), (24.0, 4.8, 22.0), hmat,
           color=CREAM_DIM, bevel=0.22 if detail >= 2 else 0.0, rot_y=math.radians(14))
    sk.box(hull, 'c1-belt', (c1x, c1y - 2.6, c1z), (24.6, 0.95, 22.6), hmat,
           color=IRON, rot_y=math.radians(14))
    sk.box(hull, 'c1-keel', (c1x, c1y - 6.2, c1z), (16.5, 3.6, 15.0), hmat,
           color=STEEL, rot_y=math.radians(14))
    sk.box(hull, 'c1-barn', (c1x + 8.0, c1y + 1.2, c1z + 6.5), (7.2, 5.2, 6.8), hmat,
           color=BARN_RED, rot_y=math.radians(14))
    sk.dome(hull, 'c1-barn-cap', (c1x + 8.0, c1y + 3.4, c1z + 6.5), 3.2, 2.3, hmat,
            color=CREAM, u_segs=12, v_rings=4)
    _greenhouse_vault(hull, glow, glaze, mats, 'c1-gh-1', (c1x - 4.5, c1y + 0.2, c1z - 5.2),
                      6.4, 3.6, 11.4, rot_y=math.radians(14), detail=detail)
    _greenhouse_vault(hull, glow, glaze, mats, 'c1-gh-2', (c1x + 4.8, c1y + 0.2, c1z - 3.0),
                      6.2, 3.5, 11.0, rot_y=math.radians(14), detail=detail)
    _greenhouse_vault(hull, glow, glaze, mats, 'c1-gh-3', (c1x - 3.6, c1y + 0.2, c1z + 6.8),
                      5.8, 3.2, 9.6, rot_y=math.radians(104), detail=detail)
    sk.box(hull, 'c1-wt-shelf', (c1x - 13.5, c1y - 2.6, c1z), (7.6, 4.2, 17.5), hmat, color=IRON)
    _water_sphere(hull, glow, mats, 'c1-wt-a', (c1x - 14.5, c1y + 3.4, c1z - 5.6), 5.2, detail=detail)
    _water_sphere(hull, glow, mats, 'c1-wt-b', (c1x - 14.0, c1y + 2.8, c1z + 5.8), 4.6, detail=detail)
    # Pressurized irrigation pipe manifold tying twin water spheres into greenhouses
    _seg_strut(hull, 'c1-pipe-main', (c1x - 12.0, c1y + 0.4, c1z - 5.6),
               (c1x - 12.0, c1y + 0.4, c1z + 5.8), 0.95, hmat, color=STEEL, sides=6, step=2.2, detail=detail)
    c1_rot = math.radians(14)
    c1_nx, c1_nz = math.sin(c1_rot), math.cos(c1_rot)
    c1_tx, c1_tz = math.cos(c1_rot), -math.sin(c1_rot)
    c1_fcx, c1_fcz = c1x + c1_nx * 10.96, c1z + c1_nz * 10.96
    sk.window_strip_line(glow, 'c1-w-side',
                         (c1_fcx - c1_tx * 8.5, c1y - 2.2, c1_fcz - c1_tz * 8.5),
                         (c1_fcx + c1_tx * 8.5, c1y - 2.2, c1_fcz + c1_tz * 8.5),
                         6 if detail >= 2 else 3, 1.1, 0.72, 0.44, gmat, GLOW_AMBER, rot_y=c1_rot)
    _homestead_skywalk(hull, glow, glaze, mats, 'link-c1',
                       (-13.5, 0.0, -8.5), (c1x + 7.5, c1y - 2.0, c1z + 4.0),
                       glazed=True, detail=detail)

    # --- Cluster 2: Northwest Donated-Hull Co-op (-48, -6, +46) ---
    c2x, c2y, c2z = -48.0, -6.0, 46.0
    sk.box(hull, 'c2-core', (c2x, c2y, c2z), (16.0, 9.5, 16.0), hmat,
           color=STEEL, bevel=0.20 if detail >= 2 else 0.0, rot_y=math.radians(-22))
    sk.box(hull, 'c2-upper', (c2x, c2y + 5.6, c2z), (10.8, 3.8, 10.8), hmat,
           color=CREAM, rot_y=math.radians(-22))
    sk.dome(hull, 'c2-dome', (c2x, c2y + 7.4, c2z), 5.2, 3.8, hmat, color=BARN_RED, u_segs=14, v_rings=5)
    drum_specs = [
        ('c2-d1', (c2x - 8.5, c2y - 1.4, c2z + 4.5), 3.8, 13.8, math.radians(-140), SLATE_BLUE, CREAM),
        ('c2-d2', (c2x - 9.8, c2y + 3.2, c2z - 4.0), 3.5, 13.0, math.radians(155),  BARN_RED,   CREAM_DIM),
        ('c2-d3', (c2x + 7.5, c2y - 2.6, c2z + 7.5), 3.7, 13.2, math.radians(-52),  BLUE_DIM,   SLATE_BLUE),
        ('c2-d4', (c2x + 5.5, c2y + 3.8, c2z + 6.0), 3.2, 11.8, math.radians(-30),  CREAM,      BARN_RED),
        ('c2-d5', (c2x - 2.0, c2y - 5.2, c2z - 7.5), 3.6, 12.6, math.radians(110),  SLATE_BLUE, BARN_RED),
    ]
    for dname, dloc, drad, dlen, drot, dc1, dc2 in drum_specs:
        _habitat_drum(hull, glow, mats, dname, dloc, drad, dlen, drot, dc1, dc2,
                      detail=detail, dock_boom=(dname == 'c2-d1'))
    sk.spire_mast(hull, glow, 'c2-mast', (c2x, c2y + 11.0, c2z), 12.5, 0.95,
                  hmat, gmat, IRON, CREAM, GLOW_AMBER, detail=detail)
    _homestead_skywalk(hull, glow, glaze, mats, 'link-c2',
                       (-13.5, -1.5, 11.5), (c2x + 5.5, c2y + 0.5, c2z - 5.5),
                       glazed=False, detail=detail)
    _homestead_skywalk(hull, glow, glaze, mats, 'link-c1-c2',
                       (c1x + 1.0, c1y - 2.6, c1z + 9.0), (c2x - 4.0, c2y + 1.5, c2z - 6.5),
                       glazed=True, detail=detail)

    # --- Cluster 3: North Civic Foundry & Silo Yard (+6, +8, +62) ---
    c3x, c3y, c3z = 6.0, 8.0, 62.0
    sk.box(hull, 'c3-deck', (c3x, c3y - 3.6, c3z), (24.0, 4.6, 20.0), hmat,
           color=IRON, bevel=0.18 if detail >= 2 else 0.0)
    sk.box(hull, 'c3-hall-a', (c3x - 3.5, c3y + 1.6, c3z - 2.5), (14.5, 6.8, 10.2), hmat,
           color=CREAM, bevel=0.20 if detail >= 2 else 0.0)
    sk.box(hull, 'c3-hall-roof', (c3x - 3.5, c3y + 5.4, c3z - 2.5), (15.0, 1.4, 10.8), hmat,
           color=BARN_RED)
    sk.box(hull, 'c3-hall-b', (c3x + 6.5, c3y + 0.8, c3z - 5.0), (9.2, 5.4, 8.6), hmat,
           color=SLATE_BLUE, bevel=0.16 if detail >= 2 else 0.0)
    sk.window_strip_line(glow, 'c3-hw-1', (c3x - 9.5, c3y + 1.8, c3z + 2.62),
                         (c3x + 2.5, c3y + 1.8, c3z + 2.62), 6 if detail >= 2 else 3,
                         1.05, 0.95, 0.34, gmat, GLOW_AMBER)
    sk.window_strip_line(glow, 'c3-hw-2', (c3x - 9.5, c3y + 1.8, c3z - 7.62),
                         (c3x + 2.5, c3y + 1.8, c3z - 7.62), 5 if detail >= 2 else 3,
                         1.05, 0.95, 0.34, gmat, GLOW_WARM)
    silo_specs = [
        (-8.2, 6.5, 4.0, 16.5, CREAM,      BARN_RED),
        (-1.2, 7.6, 4.2, 18.5, SLATE_BLUE, STEEL),
        ( 5.8, 6.8, 3.8, 15.8, CREAM_DIM,  BARN_RED),
        (11.4, 2.2, 3.6, 14.2, BLUE_DIM,   CREAM),
    ]
    for si, (sx, sz, srad, sh, scol, ccol) in enumerate(silo_specs):
        sk.box(hull, f'c3-sl-{si}', (c3x + sx * 0.6, c3y - 1.2, c3z + sz * 0.6),
               (5.2, 3.6, 5.2), hmat, color=STEEL)
        sk.prism(hull, f'c3-silo-{si}', (c3x + sx, c3y + sh * 0.24, c3z + sz),
                 srad, srad * 0.96, sh, 12 if detail >= 2 else 8, hmat, color=scol)
        if detail >= 2:
            for by_f in (0.0, 0.36):
                sk.prism(hull, f'c3-sband-{si}-{int(by_f*10)}',
                         (c3x + sx, c3y + sh * by_f, c3z + sz),
                         srad * 1.05, srad * 1.05, 0.72, 12, hmat, color=IRON)
        sk.dome(hull, f'c3-scap-{si}', (c3x + sx, c3y + sh * 0.72, c3z + sz),
                srad * 0.96, srad * 0.62, hmat, color=ccol, u_segs=12, v_rings=4)
    # Silo manifold pipe tying silos into the foundry yard
    _seg_strut(hull, 'c3-silo-pipe', (c3x - 8.2, c3y + 7.2, c3z + 6.5),
               (c3x + 5.8, c3y + 7.2, c3z + 6.8), 1.0, hmat, color=STEEL, sides=6, step=2.4, detail=detail)
    for gx_o in (-10.5, 10.5):
        _seg_strut(hull, f'c3-gleg-{int(gx_o)}',
                   (c3x + gx_o, c3y - 2.0, c3z - 3.5), (c3x + gx_o, c3y + 14.5, c3z - 3.5),
                   1.25, hmat, color=IRON, sides=6, step=2.4, detail=detail)
    _seg_box(hull, 'c3-gbeam', (c3x, c3y + 14.8, c3z - 3.5), (25.5, 1.8, 2.2),
             hmat, color=BARN_RED, step=2.4, detail=detail)
    sk.box(hull, 'c3-gtrol', (c3x + 2.0, c3y + 13.4, c3z - 3.5), (3.4, 1.6, 2.8), hmat, color=STEEL)
    sk.box(glow, 'c3-glamp', (c3x + 2.0, c3y + 12.65, c3z - 3.5), (2.2, 0.50, 1.8), gmat,
           color=GLOW_AMBER, role='emissive')
    _homestead_skywalk(hull, glow, glaze, mats, 'link-c3',
                       (4.5, 1.2, 14.5), (c3x - 1.5, c3y - 2.6, c3z - 8.0),
                       glazed=False, detail=detail)

    # --- Cluster 4: South Homestead Commons & Relay Spire (-10, -4, -64) ---
    c4x, c4y, c4z = -10.0, -4.0, -64.0
    sk.prism(hull, 'c4-base', (c4x, c4y - 2.2, c4z), 12.6, 11.8, 7.6, 12, hmat,
             color=CREAM, bevel=0.22 if detail >= 2 else 0.0)
    sk.prism(hull, 'c4-belt', (c4x, c4y - 2.2, c4z), 12.5, 12.5, 1.0, 12, hmat, color=IRON)
    sk.prism(hull, 'c4-keel', (c4x, c4y - 8.2, c4z), 6.2, 10.6, 5.4, 12, hmat, color=STEEL)
    sk.dome(hull, 'c4-dome', (c4x, c4y + 1.6, c4z), 8.6, 6.2, hmat, color=BARN_RED,
            u_segs=18 if detail >= 2 else 10, v_rings=6)
    sk.prism(hull, 'c4-dband', (c4x, c4y + 3.6, c4z), 8.0, 7.3, 1.35, 16 if detail >= 2 else 10,
             hmat, color=CREAM)
    _radial_windows(glow, 'c4-w', (c4x, c4y - 1.8, c4z), 12.2, 14 if detail >= 2 else 8,
                    1.25, 0.72, 0.44, gmat, GLOW_AMBER, sides=12)
    sk.box(hull, 'c4-gh-deck', (c4x - 11.5, c4y - 2.2, c4z + 2.5), (10.8, 5.2, 9.6), hmat,
           color=SLATE_BLUE, rot_y=math.radians(15))
    _greenhouse_vault(hull, glow, glaze, mats, 'c4-gh', (c4x - 12.0, c4y + 0.6, c4z + 2.5),
                      6.4, 3.6, 8.6, rot_y=math.radians(15), detail=detail)
    _habitat_drum(hull, glow, mats, 'c4-drum', (c4x + 12.2, c4y - 1.8, c4z - 2.0),
                  3.5, 11.0, math.radians(-18), CREAM_DIM, BARN_RED, detail=detail, dock_boom=False)
    rx_m, rz_m = c4x + 3.8, c4z + 3.5
    sk.prism(hull, 'c4-mast-base', (rx_m, c4y + 6.5, rz_m), 3.0, 2.2, 11.5, 10, hmat, color=CREAM)
    _seg_strut(hull, 'c4-mast-shaft', (rx_m, c4y + 11.5, rz_m), (rx_m, 38.2, rz_m),
               1.55, hmat, color=STEEL, sides=8, step=2.2, detail=detail)
    for ry, rr, rcol in ((14.0, 2.8, BARN_RED), (22.0, 2.2, IRON), (30.0, 1.8, CREAM), (35.5, 1.3, BARN_RED)):
        sk.prism(hull, f'c4-mring-{int(ry)}', (rx_m, ry, rz_m), rr, rr * 0.9, 0.85, 8, hmat, color=rcol)
    sk.prism(glow, 'c4-beacon-lit', (rx_m, 36.8, rz_m), 1.15, 1.15, 2.0, 8, gmat,
             color=GLOW_AMBER, role='emissive')
    _homestead_skywalk(hull, glow, glaze, mats, 'link-c4',
                       (-3.5, -1.6, -15.5), (c4x + 1.5, c4y - 2.0, c4z + 9.5),
                       glazed=True, detail=detail)

    # =========================================================================
    # 3. PATCHWORK EAST CONCOURSE QUARTER + +X WELCOMING OPEN HOMESTEAD QUAY
    #    Replaces any bare connector block with a warm multi-level patchwork town
    #    quarter (greenhouse roof, cross-bolted slate-blue freighter drum, barn-red
    #    market hall, warm storefront windows) feeding straight into the +X Quay!
    # =========================================================================
    # Stepped lower iron-and-cream town concourse foundation (strictly x <= 29.0!)
    _seg_box(hull, 'east-quarter-base', (17.6, -1.6, 0.0), (22.4, 8.6, 18.6),
             hmat, color=CREAM_DIM, step=2.6, detail=detail)
    _seg_box(hull, 'east-quarter-belt', (17.6, -1.2, 0.0), (22.8, 1.1, 19.2),
             hmat, color=IRON, step=2.6, detail=detail)
    # Patchwork mismatched upper town roofs & donated modules on the East Quarter!
    sk.box(hull, 'east-annex-red', (16.0, 4.4, -5.2), (10.2, 4.6, 8.2), hmat,
           color=BARN_RED, bevel=0.18 if detail >= 2 else 0.0)
    sk.dome(hull, 'east-annex-dome', (16.0, 6.7, -5.2), 3.6, 2.4, hmat,
            color=CREAM, u_segs=12, v_rings=4)
    # Cross-bolted donated slate-blue & cream freighter drum perched across the quarter roof!
    _habitat_drum(hull, glow, mats, 'east-cross-drum', (17.8, 5.4, 5.2), 3.0, 12.2,
                  math.radians(82), SLATE_BLUE, CREAM, detail=detail, dock_boom=False)
    # Sunlit Barrel-Vaulted Civic Market Conservatory crowning the forward east roof!
    _greenhouse_vault(hull, glow, glaze, mats, 'east-market-gh', (23.0, 3.0, -1.5),
                      5.8, 3.5, 11.4, rot_y=0.0, detail=detail)
    # Exterior utility tanks & warm lit concourse storefront rows on both flanks!
    for side in (-1.0, 1.0):
        sk.box(hull, f'east-patch-{int(side)}', (20.5, 0.2, side * 9.28), (7.6, 4.2, 0.36),
               hmat, color=SLATE_BLUE if side > 0 else BARN_RED)
        sk.window_strip_line(glow, f'east-w-{int(side)}',
                             (10.0, 0.6, side * 9.38), (25.5, 0.6, side * 9.38),
                             7 if detail >= 2 else 3, 0.92, 0.56, 0.46, gmat, GLOW_AMBER)
        sk.window_strip_line(glow, f'east-w2-{int(side)}',
                             (11.5, -2.8, side * 9.36), (24.8, -2.8, side * 9.36),
                             6 if detail >= 2 else 3, 0.85, 0.50, 0.40, gmat, GLOW_WARM)

    # Welcoming Civic Reception Bulkhead recessed cleanly behind x <= 30.1 (clear of safe-launch!)
    sk.box(hull, 'quay-bulkhead', (28.0, 0.8, 0.0), (3.4, 13.6, 22.8),
           hmat, color=CREAM, bevel=0.20 if detail >= 2 else 0.0)
    sk.box(hull, 'quay-bh-red', (29.45, 5.6, 0.0), (0.95, 2.4, 22.0), hmat, color=BARN_RED)
    sk.box(hull, 'quay-bh-trim', (28.2, 7.8, 0.0), (3.4, 0.85, 23.4), hmat, color=IRON)
    sk.box(hull, 'quay-airlock-rec', (29.55, -1.4, 0.0), (0.75, 6.4, 11.8), hmat, color=RECESS)
    sk.box(glow, 'quay-airlock-lit', (29.96, -1.4, 0.0), (0.18, 4.6, 9.6), gmat,
           color=GLOW_AMBER, role='emissive')
    # Signature Illuminated Round Civic Concourse Oculus centered above the airlock (max x = 30.08!)
    sk.cyl_x(hull, 'quay-oc-rim', (29.62, 4.4, 0.0), 2.55, 0.72, 16 if detail >= 2 else 10, hmat, color=IRON)
    sk.cyl_x(glaze, 'quay-oc-gz', (29.94, 4.4, 0.0), 2.02, 0.18, 16 if detail >= 2 else 10, zmat, color=GLAZE_WARM)
    sk.cyl_x(glow, 'quay-oc-lit', (30.02, 4.4, 0.0), 1.58, 0.12, 12, gmat, color=GLOW_AMBER, role='emissive')

    # Riveted Cream & Barn-Red Freehold Landing Apron Deck (ALL verts strictly y <= -4.85!)
    _seg_box(hull, 'quay-deck-base', (48.5, -6.25, 0.0), (44.0, 2.0, 32.0),
             hmat, color=STEEL, step=2.6, detail=detail)
    _seg_box(hull, 'quay-deck-slab', (48.75, -5.18, 0.0), (40.5, 0.36, 19.6),
             hmat, color=CREAM_DIM, step=2.6, detail=detail)
    # Transverse riveted steel expansion deck ribs across quay apron (y <= -4.94)
    if detail >= 2:
        for rx_d in (35.5, 55.5, 61.5, 67.0):
            sk.box(hull, f'quay-drib-{int(rx_d)}', (rx_d, -5.00, 0.0), (0.55, 0.12, 18.8), hmat, color=IRON)
    # Barn-red & amber berth landing frame centered at (45.6, -5.0, 0.0)
    sk.box(hull, 'pad-trim-n', (45.6, -4.98, 5.4), (12.6, 0.20, 0.68), hmat, color=BARN_RED)
    sk.box(hull, 'pad-trim-s', (45.6, -4.98, -5.4), (12.6, 0.20, 0.68), hmat, color=BARN_RED)
    sk.box(hull, 'pad-trim-w', (39.5, -4.98, 0.0), (0.68, 0.20, 11.4), hmat, color=BARN_RED)
    sk.box(hull, 'pad-trim-e', (51.7, -4.98, 0.0), (0.68, 0.20, 11.4), hmat, color=BARN_RED)
    sk.box(glow, 'pad-glow-n', (45.6, -4.95, 4.88), (11.2, 0.20, 0.28), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -4.95, -4.88), (11.2, 0.20, 0.28), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'pad-glow-w', (40.0, -4.95, 0.0), (0.28, 0.20, 10.0), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.2, -4.95, 0.0), (0.28, 0.20, 10.0), gmat, color=GLOW_AMBER, role='emissive')
    for ci, cx in enumerate((55.5, 60.0, 64.5, 68.5)):
        sk.box(glow, f'pad-lead-{ci}', (cx, -4.95, 0.0), (1.8, 0.20, 0.58), gmat,
               color=GLOW_WARM if ci % 2 == 0 else GLOW_AMBER, role='emissive')

    # --- -Z SIDE (z <= -10.8): Sunlit Welcome Conservatory & Warm Amber Concourse Gallery! ---
    _seg_box(hull, 'quay-s-hall', (48.25, -0.4, -14.0), (39.5, 9.6, 6.2),
             hmat, color=CREAM, step=2.6, detail=detail)
    _seg_box(hull, 'quay-s-skirt', (48.25, -5.0, -14.0), (40.6, 1.4, 6.8),
             hmat, color=BARN_RED, step=2.6, detail=detail)
    _seg_box(hull, 'quay-s-cornice', (48.25, 4.6, -14.0), (40.6, 1.1, 6.8),
             hmat, color=IRON, step=2.6, detail=detail)
    for pi, (px, py, pw, ph, pcol) in enumerate((
        (37.5,  0.4, 8.2, 4.6, BARN_RED),
        (49.5, -1.2, 9.4, 4.8, SLATE_BLUE),
        (61.5,  0.6, 8.6, 4.4, BARN_RED),
    )):
        sk.box(hull, f'quay-s-patch-{pi}', (px, py, -14.0), (pw, ph, 6.6), hmat, color=pcol)
    _greenhouse_vault(hull, glow, glaze, mats, 'quay-s-gh-1', (41.0, 5.4, -14.0),
                      5.4, 3.2, 15.0, rot_y=math.pi * 0.5, detail=detail)
    _greenhouse_vault(hull, glow, glaze, mats, 'quay-s-gh-2', (58.0, 5.4, -14.0),
                      5.4, 3.2, 15.0, rot_y=math.pi * 0.5, detail=detail)
    sk.box(glow, 'quay-s-strip-hi', (49.5, 2.8, -10.82), (34.5, 0.34, 0.34), gmat, color=GLOW_WARM, role='emissive')
    sk.box(glow, 'quay-s-strip-lo', (49.5, -2.6, -10.82), (34.5, 0.34, 0.34), gmat, color=GLOW_AMBER, role='emissive')
    n_qw = 16 if detail >= 3 else (10 if detail >= 2 else 5)
    for ri, wy in enumerate((-1.0, 1.0)):
        sk.window_strip_line(glow, f'quay-s-w-{ri}', (34.0, wy, -10.82), (65.0, wy, -10.82),
                             n_qw, 0.85, 0.45, 0.34, gmat, GLOW_AMBER if ri == 0 else GLOW_WARM)

    # --- +Z SIDE (z >= +10.8): Asymmetric Working Harbor Quay! ---
    _seg_box(hull, 'quay-n-curb', (49.5, -5.05, 11.4), (39.0, 0.65, 1.8),
             hmat, color=IRON, step=2.6, detail=detail)
    for ci, cx in enumerate((38.5, 51.0, 64.5)):
        cz_c = 13.8
        sk.box(hull, f'crane-ped-{ci}', (cx, -3.6, cz_c), (3.8, 3.6, 3.8), hmat, color=STEEL)
        _seg_strut(hull, f'crane-mast-{ci}', (cx, -2.5, cz_c), (cx, 11.2, cz_c),
                   1.25, hmat, color=IRON, sides=6, step=2.2, detail=detail)
        sk.box(hull, f'crane-cab-{ci}', (cx, 6.2, cz_c - 0.8), (2.8, 2.4, 2.4),
               hmat, color=BARN_RED if ci % 2 == 0 else CREAM)
        sk.box(glow, f'crane-cabw-{ci}', (cx, 6.2, cz_c - 2.06), (1.8, 1.1, 0.16),
               gmat, color=GLOW_AMBER, role='emissive')
        jib_dx = 7.2 if ci < 2 else -6.8
        _seg_strut(hull, f'crane-jib-{ci}', (cx, 9.8, cz_c), (cx + jib_dx, 13.4, cz_c - 1.4),
                   0.85, hmat, color=IRON, sides=4, step=2.2, detail=detail)
        sk.strut(hull, f'crane-stay-{ci}', (cx, 11.2, cz_c), (cx + jib_dx * 0.72, 12.4, cz_c - 1.0),
                 0.32, hmat, color=STEEL, sides=4)
        sk.box(glow, f'crane-lamp-{ci}', (cx + jib_dx, 12.8, cz_c - 1.4), (0.75, 0.55, 0.75),
               gmat, color=GLOW_WARM, role='emissive')
    for li, lx_p in enumerate((34.5, 44.5, 57.5, 68.5)):
        sk.strut(hull, f'lpost-{li}', (lx_p, -5.4, 11.4), (lx_p, 1.6, 11.4), 0.34, hmat, color=IRON, sides=6)
        sk.strut(hull, f'larm-{li}', (lx_p, 1.4, 11.55), (lx_p, 1.4, 10.35), 0.24, hmat, color=IRON, sides=4)
        sk.box(glow, f'llamp-{li}', (lx_p, 1.00, 10.4), (0.62, 0.82, 0.62), gmat,
               color=GLOW_AMBER, role='emissive')
    _habitat_drum(hull, glow, mats, 'quay-harbor-tug', (56.5, -2.4, 18.2),
                  2.9, 12.4, math.radians(-8), SLATE_BLUE, CREAM, detail=detail, dock_boom=False)
    for gi, gx_g in enumerate((53.0, 59.5)):
        sk.box(hull, f'tug-gangway-{gi}', (gx_g, -4.4, 15.2), (2.4, 2.2, 6.2), hmat, color=STEEL)
    for ki, (kx, kz, kw, kh, kcol) in enumerate((
        (43.5, 13.8, 3.6, 2.8, CREAM_DIM),
        (46.2, 14.4, 2.8, 2.2, BARN_RED),
        (61.5, 13.6, 3.2, 2.6, SLATE_BLUE),
    )):
        sk.box(hull, f'quay-crate-{ki}', (kx, -5.0 + kh * 0.5 - 0.15, kz), (kw, kh + 0.30, 3.0), hmat, color=kcol)

    # =========================================================================
    # 4. ICONIC SLOW-TURNING VENTRAL HYDROPONIC FARM-RING (RIMWARD_RING_GROUP)
    # =========================================================================
    ring_y = -21.0
    ring_r = 46.0
    rr_segs = 44 if detail >= 3 else (32 if detail >= 2 else 18)

    sk.ring_tube(rhull, 'farm-ring-hull', (0.0, 0.0, 0.0), ring_r, 4.0, 2.8,
                 hmat, color=CREAM_DIM, segs=rr_segs, bevel=0.22 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'farm-ring-red', (0.0, 1.50, 0.0), ring_r, 2.6, 0.52,
                 hmat, color=BARN_RED, segs=rr_segs)
    sk.ring_tube(rhull, 'farm-ring-keel', (0.0, -1.50, 0.0), ring_r, 3.0, 0.52,
                 hmat, color=IRON, segs=rr_segs)
    sk.ring_tube(rhull, 'farm-ring-hub', (0.0, 0.0, 0.0), 6.4, 3.0, 3.0,
                 hmat, color=STEEL, segs=16)
    _radial_windows(rglow, 'farm-ring-w', (0.0, 0.0, 0.0), ring_r + 2.0,
                    36 if detail >= 3 else (24 if detail >= 2 else 12),
                    1.40, 0.60, 0.55, gmat, GLOW_AMBER, sides=rr_segs, ring_tube=True)

    for i in range(6):
        th = (2.0 * math.pi) * (i / 6.0) + math.pi / 6.0
        cx_s, cz_s = math.cos(th), math.sin(th)
        sk.truss_span(rhull, f'farm-spoke-{i}',
                      (cx_s * 6.0, 0.0, cz_s * 6.0),
                      (cx_s * ring_r, 0.0, cz_s * ring_r),
                      2.2, 1.8, 6 if detail >= 2 else 3, 0.44, hmat, color=STEEL, detail=detail)

    pod_cols = (BARN_RED, SLATE_BLUE, CREAM, CREAM_DIM)
    for i in range(12):
        th = (2.0 * math.pi) * (i / 12.0)
        cx_p, cz_p = math.cos(th), math.sin(th)
        px, pz = cx_p * ring_r, cz_p * ring_r
        pcol = pod_cols[i % 4]
        sk.box(rhull, f'farm-pod-{i}', (px, 0.2, pz), (6.0, 3.6, 8.8), hmat,
               color=pcol, bevel=0.22 if detail >= 2 else 0.0, rot_y=-th)
        sk.barrel_vault(rglow, f'farm-pod-flora-{i}', (px, 2.0, pz),
                        3.8, 1.5, 6.6, gmat, color=GLOW_LEAF,
                        arch_segs=8 if detail >= 2 else 5, rot_y=-th)
        sk.barrel_vault(rglaze, f'farm-pod-glaze-{i}', (px, 2.0, pz),
                        4.4, 1.9, 7.4, zmat, color=GLAZE_BIO,
                        arch_segs=8 if detail >= 2 else 5, rot_y=-th)
        sk.box(rglow, f'farm-pod-w-{i}', (cx_p * (ring_r + 3.08), 0.2, cz_p * (ring_r + 3.08)),
               (0.22, 0.90, 5.8), gmat, color=GLOW_AMBER, role='emissive', rot_y=-th)

    return {'ring_y': ring_y, 'beacon_pos': (lx2, 46.2, lz2), 'beacon_y': 46.2, 'mega': True}
