"""Shared Blender 5.2 architectural kit for RIMWARD faction stations.

Station-space convention (matches Three.js Y-up, identical to ship_kit.py):
  x = +right, y = +up (spin/beacon axis), z = +front
  blender_location(x, y, z) = (x, -z, y)
  blender_size    (x, y, z) = (x,  z, y)

Constraints:
  - Blender 5.2 background Python (bpy, bmesh, math, mathutils only).
  - No random module: deterministic LCG via rng(seed).
  - Every part carries an explicit sRGB hex color ('part_col') or skin_role so
    multi-tone faction palettes bake cleanly into linear glTF COLOR_0.
  - Every part stays inside the docking envelope:
      |x|, |z| <= 31.5, y in [-25.5, 31.5]
    (beacon sits at y = 31.0; U.DOCK_RANGE = 45).
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


# ---------------------------------------------------------------------------
# Coordinate & RNG helpers
# ---------------------------------------------------------------------------

def bloc(loc):
    x, y, z = loc
    return (float(x), float(-z), float(y))


def bsize(size):
    x, y, z = size
    return (float(x), float(z), float(y))


def brot_y(yaw_rad):
    """Rotation about station +Y (up) maps to Blender +Z rotation."""
    return (0.0, 0.0, float(yaw_rad))


def rng(seed):
    state = [int(seed) & 0xFFFFFFFF]

    def _next():
        state[0] = (state[0] * 1664525 + 1013904223) & 0xFFFFFFFF
        return state[0] / 0x100000000

    return _next


def hex_rgba(hex_str, mult=1.0):
    s = hex_str.lstrip('#')
    r = min(1.0, max(0.0, (int(s[0:2], 16) / 255.0) * mult))
    g = min(1.0, max(0.0, (int(s[2:4], 16) / 255.0) * mult))
    b = min(1.0, max(0.0, (int(s[4:6], 16) / 255.0) * mult))
    return (r, g, b, 1.0)


def mix_hex(hex_a, hex_b, t):
    a = hex_rgba(hex_a)
    b = hex_rgba(hex_b)
    u = max(0.0, min(1.0, float(t)))
    r = int(round((a[0] * (1.0 - u) + b[0] * u) * 255))
    g = int(round((a[1] * (1.0 - u) + b[1] * u) * 255))
    bl = int(round((a[2] * (1.0 - u) + b[2] * u) * 255))
    return f'#{r:02X}{g:02X}{bl:02X}'


def _tag(parts, obj, name, mat, color_hex=None, role='hull'):
    obj.name = name
    if len(obj.data.materials) == 0:
        obj.data.materials.append(mat)
    else:
        obj.data.materials[0] = mat
    obj['skin_role'] = role
    if color_hex is not None:
        obj['part_col'] = color_hex
    parts.append(obj)
    return obj


def _make_mesh_obj(name, bm, loc=(0, 0, 0), rot=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = bloc(loc)
    obj.rotation_euler = rot
    return obj


def _apply_box_uv(obj, scale=0.12):
    """Write deterministic [0, 1] box-projected UVs for PBR atlas sampling."""
    mesh = obj.data
    uv_layer = mesh.uv_layers.get('UVMap') or mesh.uv_layers.new(name='UVMap')
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                u, w = v.x * scale, v.y * scale
            elif ax >= ay:
                u, w = v.y * scale, v.z * scale
            else:
                u, w = v.x * scale, v.z * scale
            # Wrap into [0.02, 0.98] so glTF quantization stays strictly inside [0, 1]
            uv_layer.data[li].uv = (0.02 + (u % 1.0) * 0.96, 0.02 + (w % 1.0) * 0.96)


# ---------------------------------------------------------------------------
# Architectural primitives
# ---------------------------------------------------------------------------

def box(parts, name, loc, size, mat, color=None, role='hull',
        bevel=0.0, segments=1, rot_y=0.0, rot_euler=None):
    """Bevelled architectural block in station-space."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sz, sy)), verts=bm.verts)
    if bevel > 0.0:
        safe = min(float(bevel), min(sx, sy, sz) * 0.40)
        if safe > 1e-4:
            bmesh.ops.bevel(
                bm,
                geom=list(bm.edges),
                offset=safe,
                offset_type='OFFSET',
                segments=max(1, int(segments)),
                profile=0.5,
                affect='EDGES',
                clamp_overlap=True,
            )
    rot = rot_euler if rot_euler is not None else brot_y(rot_y)
    obj = _make_mesh_obj(name, bm, loc=loc, rot=rot)
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def prism(parts, name, loc, radius_bot, radius_top, height, sides, mat,
          color=None, role='hull', bevel=0.0, segments=1, rot_y=0.0,
          rot_euler=None):
    """Polygonal prism / frustum (hex deck, octagonal core, tapered tower, silo)."""
    r1 = max(0.01, float(radius_bot))
    r2 = max(0.01, float(radius_top))
    h = max(0.02, float(height))
    n = max(3, int(sides))
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=n,
        radius1=r1,
        radius2=r2,
        depth=h,
    )
    if bevel > 0.0:
        safe = min(float(bevel), min(r1, r2, h) * 0.35)
        if safe > 1e-4:
            # Bevel top & bottom cap rims plus vertical seams
            bmesh.ops.bevel(
                bm,
                geom=list(bm.edges),
                offset=safe,
                offset_type='OFFSET',
                segments=max(1, int(segments)),
                profile=0.5,
                affect='EDGES',
                clamp_overlap=True,
            )
    rot = rot_euler if rot_euler is not None else brot_y(rot_y)
    obj = _make_mesh_obj(name, bm, loc=loc, rot=rot)
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def cyl_x(parts, name, loc, radius, length, sides, mat, color=None,
          role='hull', bevel=0.0, rot_y=0.0):
    """Horizontal cylinder aligned along local X (rotated around station Y by rot_y)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=max(6, int(sides)),
        radius1=float(radius),
        radius2=float(radius),
        depth=float(length),
    )
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0),
                     matrix=Matrix.Rotation(math.pi * 0.5, 3, 'Y'))
    if bevel > 0.0:
        safe = min(float(bevel), min(radius, length) * 0.30)
        if safe > 1e-4:
            cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and
                         abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.7]
            if cap_edges:
                bmesh.ops.bevel(
                    bm, geom=cap_edges, offset=safe, offset_type='OFFSET',
                    segments=1, profile=0.5, affect='EDGES', clamp_overlap=True,
                )
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_y(rot_y))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def cyl_z(parts, name, loc, radius, length, sides, mat, color=None,
          role='hull', bevel=0.0, rot_y=0.0):
    """Horizontal cylinder aligned along local Z (rotated around station Y by rot_y)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=max(6, int(sides)),
        radius1=float(radius),
        radius2=float(radius),
        depth=float(length),
    )
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0),
                     matrix=Matrix.Rotation(math.pi * 0.5, 3, 'X'))
    if bevel > 0.0:
        safe = min(float(bevel), min(radius, length) * 0.30)
        if safe > 1e-4:
            cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and
                         abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.7]
            if cap_edges:
                bmesh.ops.bevel(
                    bm, geom=cap_edges, offset=safe, offset_type='OFFSET',
                    segments=1, profile=0.5, affect='EDGES', clamp_overlap=True,
                )
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_y(rot_y))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def dome(parts, name, loc, radius, height, mat, color=None, role='hull',
         u_segs=18, v_rings=8, squash_y=1.0, rot_y=0.0):
    """Hemispherical / vaulted architectural dome sitting on y = loc[1]."""
    bm = bmesh.new()
    u_n = max(8, int(u_segs))
    v_n = max(4, int(v_rings))
    rings = []
    # Base ring at z = 0 up to crown at z = height
    for iv in range(v_n):
        phi = (math.pi * 0.5) * (iv / float(v_n))
        rr = radius * math.cos(phi)
        zz = height * math.sin(phi) * squash_y
        ring = []
        for iu in range(u_n):
            th = (2.0 * math.pi) * (iu / float(u_n))
            ring.append(bm.verts.new((rr * math.cos(th), rr * math.sin(th), zz)))
        rings.append(ring)
    apex = bm.verts.new((0.0, 0.0, height * squash_y))
    for iv in range(v_n - 1):
        r0, r1 = rings[iv], rings[iv + 1]
        for iu in range(u_n):
            iu2 = (iu + 1) % u_n
            bm.faces.new((r0[iu], r0[iu2], r1[iu2], r1[iu]))
    top_r = rings[-1]
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((top_r[iu], top_r[iu2], apex))
    # Cap underside
    bm.faces.new(list(reversed(rings[0])))
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_y(rot_y))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def barrel_vault(parts, name, loc, width, height, length, mat, color=None,
                 role='hull', arch_segs=10, rot_y=0.0):
    """Curved barrel-vault roof / greenhouse canopy running along local Z."""
    bm = bmesh.new()
    segs = max(6, int(arch_segs))
    hw = width * 0.5
    hl = length * 0.5
    front = []
    back = []
    # Bottom corners + semi-elliptical arch from +X to -X
    for i in range(segs + 1):
        th = math.pi * (i / float(segs))
        x = hw * math.cos(th)
        z = height * math.sin(th)
        front.append(bm.verts.new((x, -hl, z)))
        back.append(bm.verts.new((x, hl, z)))
    for i in range(segs):
        bm.faces.new((front[i], back[i], back[i + 1], front[i + 1]))
    # Close base & end caps
    bm.faces.new((front[-1], back[-1], back[0], front[0]))
    bm.faces.new(list(reversed(front)))
    bm.faces.new(back)
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_y(rot_y))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def ring_tube(parts, name, loc, major_r, radial_w, height_h, mat, color=None,
              role='hull', segs=24, bevel=0.0, rot_y=0.0):
    """Flat-topped chamfered orbital ring (much cleaner than a round donut torus)."""
    bm = bmesh.new()
    n = max(8, int(segs))
    ri = max(0.2, float(major_r) - float(radial_w) * 0.5)
    ro = float(major_r) + float(radial_w) * 0.5
    hh = float(height_h) * 0.5
    b = min(float(bevel), min(radial_w, height_h) * 0.30)
    # 8-point chamfered rectangular cross-section when bevel > 0, else 4-point
    if b > 1e-4:
        prof = [
            (ri + b, -hh), (ro - b, -hh),
            (ro, -hh + b), (ro, hh - b),
            (ro - b, hh), (ri + b, hh),
            (ri, hh - b), (ri, -hh + b),
        ]
    else:
        prof = [(ri, -hh), (ro, -hh), (ro, hh), (ri, hh)]
    rings = []
    for i in range(n):
        th = (2.0 * math.pi) * (i / float(n))
        c, s = math.cos(th), math.sin(th)
        rings.append([bm.verts.new((r * c, r * s, z)) for (r, z) in prof])
    m = len(prof)
    for i in range(n):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_y(rot_y))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def strut(parts, name, p0, p1, thickness, mat, color=None, role='hull', sides=6):
    """Structural beam / pipe connecting p0 to p1 in station-space."""
    a = Vector(bloc(p0))
    b = Vector(bloc(p1))
    diff = b - a
    length = diff.length
    if length < 1e-4:
        return None
    mid = (a + b) * 0.5
    quat = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=max(4, int(sides)),
        radius1=float(thickness) * 0.5, radius2=float(thickness) * 0.5, depth=length,
    )
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = mid
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = quat
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def truss_span(parts, name, p0, p1, width, height, bays, chord_t, mat,
               color=None, role='hull', detail=3):
    """Open architectural space-frame truss between p0 and p1 in station-space."""
    a = Vector(p0)
    b = Vector(p1)
    diff = b - a
    length = diff.length
    if length < 0.2:
        return
    fwd = diff.normalized()
    up_ref = Vector((0, 1, 0)) if abs(fwd.y) < 0.92 else Vector((1, 0, 0))
    side = fwd.cross(up_ref).normalized()
    up = side.cross(fwd).normalized()
    hw = width * 0.5
    hh = height * 0.5
    corners = [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
    for ci, (sx, sy) in enumerate(corners):
        off = side * sx + up * sy
        strut(parts, f'{name}-ch{ci}', a + off, b + off, chord_t, mat, color, role, sides=4)
    n_bays = max(1, int(bays)) if detail >= 2 else max(1, int(bays) // 2)
    brace_t = chord_t * 0.72
    for i in range(n_bays + 1):
        t = i / float(n_bays)
        c = a.lerp(b, t)
        pts = [c + side * sx + up * sy for (sx, sy) in corners]
        for j in range(4):
            strut(parts, f'{name}-f{i}-{j}', pts[j], pts[(j + 1) % 4], brace_t, mat, color, role, sides=4)
        if detail >= 2 and i < n_bays:
            c2 = a.lerp(b, (i + 1) / float(n_bays))
            pts2 = [c2 + side * sx + up * sy for (sx, sy) in corners]
            # Alternating X-bracing on flanks
            if i % 2 == 0:
                strut(parts, f'{name}-d{i}a', pts[0], pts2[3], brace_t * 0.85, mat, color, role, sides=4)
                strut(parts, f'{name}-d{i}b', pts[1], pts2[2], brace_t * 0.85, mat, color, role, sides=4)
            else:
                strut(parts, f'{name}-d{i}a', pts[3], pts2[0], brace_t * 0.85, mat, color, role, sides=4)
                strut(parts, f'{name}-d{i}b', pts[2], pts2[1], brace_t * 0.85, mat, color, role, sides=4)


def window_band_radial(glow_parts, name, center_y, radius, count, win_w, win_h,
                       win_d, mat, color, angle_offset=0.0, skip_fn=None):
    """Ring of crisp recessed/flush glowing window bays around a circular or polygonal drum."""
    for i in range(int(count)):
        if skip_fn and skip_fn(i):
            continue
        th = angle_offset + (2.0 * math.pi) * (i / float(count))
        x = radius * math.cos(th)
        z = radius * math.sin(th)
        # Box faces radially outward (+X rotated by -th around station Y -> faces (cos th, sin th))
        box(glow_parts, f'{name}-{i}', (x, center_y, z), (win_d, win_h, win_w),
            mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


def window_strip_line(glow_parts, name, p0, p1, count, win_w, win_h, win_d,
                      mat, color, rot_y=0.0):
    """Row of crisp glowing windows evenly spaced from p0 to p1."""
    a = Vector(p0)
    b = Vector(p1)
    n = max(1, int(count))
    for i in range(n):
        t = 0.5 if n == 1 else i / float(n - 1)
        p = a.lerp(b, t)
        box(glow_parts, f'{name}-{i}', (p.x, p.y, p.z), (win_w, win_h, win_d),
            mat, color=color, role='emissive', bevel=0.0, rot_y=rot_y)


def spire_mast(parts, glow_parts, name, base_loc, height, base_r, hull_mat,
               glow_mat, hull_col, trim_col, glow_col, detail=3):
    """Tapered communications / beacon / assay spire with dishes & running lamps."""
    bx, by, bz = base_loc
    # Stepped lower pedestal
    prism(parts, f'{name}-ped', (bx, by + height * 0.14, bz), base_r, base_r * 0.72,
          height * 0.28, 8, hull_mat, color=hull_col, bevel=base_r * 0.12)
    # Main tapered mast
    prism(parts, f'{name}-shaft', (bx, by + height * 0.56, bz), base_r * 0.58, base_r * 0.18,
          height * 0.68, 8, hull_mat, color=trim_col, bevel=0.04)
    # Top needle
    prism(parts, f'{name}-tip', (bx, by + height * 0.94, bz), base_r * 0.16, base_r * 0.05,
          height * 0.18, 6, hull_mat, color=trim_col)
    if detail >= 2:
        for frac in (0.34, 0.56, 0.76):
            r = base_r * (0.95 - frac * 0.55)
            prism(parts, f'{name}-col{int(frac*100)}', (bx, by + height * frac, bz),
                  r * 1.18, r * 1.05, height * 0.05, 8, hull_mat, color=hull_col, bevel=0.03)
        # Crown beacon ring glow
        prism(glow_parts, f'{name}-lamp', (bx, by + height * 0.84, bz),
              base_r * 0.28, base_r * 0.28, height * 0.07, 8, glow_mat, color=glow_col, role='emissive')
    if detail >= 3:
        # Crossed sensor dipoles near top
        for ang in (0.0, math.pi * 0.5):
            box(parts, f'{name}-dip{int(ang*10)}', (bx, by + height * 0.68, bz),
                (base_r * 2.4, 0.16, 0.16), hull_mat, color=trim_col, rot_y=ang)
