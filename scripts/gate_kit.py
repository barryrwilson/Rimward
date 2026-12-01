"""Shared Blender 5.2 architectural & organic kit for RIMWARD faction jump gates.

Gate-space convention (matches Three.js Y-up, lookAt(0,0,0) in gate.js):
  x = +right (in bore plane)
  y = +up    (in bore plane)
  z = +front (approach axis facing system origin; -z = transit throat)
  blender_location(x, y, z) = (x, -z, y)
  rotation around Three.js +Z (bore axis) = Blender Euler (0, -ang, 0)
  rotation around Three.js +Y (up axis)   = Blender Euler (0, 0, ang)

Canonical 1x authoring scale (scaled 4x at runtime to BORE_RADIUS = 120):
  BORE_R = 30.0 (inner clear >= 26.5 for solid hull; Gilded oval >= 23.5 x 32)
  Outer envelope: |x|, |y| <= 56.0, |z| <= 16.0
  (At 4x scale: 240u bore diameter, ~360-430u span, <= 64u half-depth so
   adjacent gate+hub pairs 160u apart along Z never intersect.)
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

BORE_R = 30.0


# ---------------------------------------------------------------------------
# Coordinate, RNG & color helpers
# ---------------------------------------------------------------------------

def bloc(loc):
    x, y, z = loc
    return (float(x), float(-z), float(y))


def brot_z(ang_rad):
    """Rotation around Three.js +Z (bore axis) maps to Blender -Y."""
    return (0.0, float(-ang_rad), 0.0)


def brot_y(ang_rad):
    """Rotation around Three.js +Y (up axis) maps to Blender +Z."""
    return (0.0, 0.0, float(ang_rad))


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


def _apply_box_uv(obj, scale=0.09):
    """Deterministic [0.02, 0.98] box-projected UVs for PBR atlas sampling."""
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
            uv_layer.data[li].uv = (0.02 + (u % 1.0) * 0.96, 0.02 + (w % 1.0) * 0.96)


# ---------------------------------------------------------------------------
# General architectural primitives (gate-space: x=right, y=up, z=front)
# ---------------------------------------------------------------------------

def box(parts, name, loc, size, mat, color=None, role='hull',
        bevel=0.0, segments=1, rot_z=0.0, rot_y=0.0, rot_euler=None):
    """Bevelled architectural block in gate-space."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sz, sy)), verts=bm.verts)
    if bevel > 0.0:
        safe = min(float(bevel), min(sx, sy, sz) * 0.38)
        if safe > 1e-4:
            bmesh.ops.bevel(
                bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                segments=max(1, int(segments)), profile=0.5,
                affect='EDGES', clamp_overlap=True,
            )
    if rot_euler is not None:
        rot = rot_euler
    elif rot_z != 0.0 and rot_y != 0.0:
        rot = (0.0, float(-rot_z), float(rot_y))
    elif rot_z != 0.0:
        rot = brot_z(rot_z)
    else:
        rot = brot_y(rot_y)
    obj = _make_mesh_obj(name, bm, loc=loc, rot=rot)
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def prism_y(parts, name, loc, r_bot, r_top, height, sides, mat,
            color=None, role='hull', bevel=0.0, rot_y=0.0, rot_z=0.0):
    """Vertical polygonal prism / frustum aligned along gate +Y."""
    r1 = max(0.02, float(r_bot))
    r2 = max(0.02, float(r_top))
    h = max(0.04, float(height))
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=max(3, int(sides)),
        radius1=r1, radius2=r2, depth=h,
    )
    if bevel > 0.0:
        safe = min(float(bevel), min(r1, r2, h) * 0.32)
        if safe > 1e-4:
            bmesh.ops.bevel(
                bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                segments=1, profile=0.5, affect='EDGES', clamp_overlap=True,
            )
    rot = (0.0, float(-rot_z), float(rot_y))
    obj = _make_mesh_obj(name, bm, loc=loc, rot=rot)
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def prism_z(parts, name, loc, r_front, r_back, depth, sides, mat,
            color=None, role='hull', bevel=0.0, rot_z=0.0):
    """Polygonal prism / cylinder aligned along gate Z (bore axis)."""
    r1 = max(0.02, float(r_front))
    r2 = max(0.02, float(r_back))
    d = max(0.04, float(depth))
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=max(3, int(sides)),
        radius1=r1, radius2=r2, depth=d,
    )
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0),
                     matrix=Matrix.Rotation(math.pi * 0.5, 3, 'X'))
    if bevel > 0.0:
        safe = min(float(bevel), min(r1, r2, d) * 0.30)
        if safe > 1e-4:
            cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and
                         abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.7]
            if cap_edges:
                bmesh.ops.bevel(
                    bm, geom=cap_edges, offset=safe, offset_type='OFFSET',
                    segments=1, profile=0.5, affect='EDGES', clamp_overlap=True,
                )
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_z(rot_z))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def cyl_x(parts, name, loc, radius, length, sides, mat, color=None,
          role='hull', bevel=0.0, rot_z=0.0):
    """Horizontal cylinder aligned along gate X."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=max(6, int(sides)),
        radius1=float(radius), radius2=float(radius), depth=float(length),
    )
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0),
                     matrix=Matrix.Rotation(math.pi * 0.5, 3, 'Y'))
    if bevel > 0.0:
        safe = min(float(bevel), min(radius, length) * 0.28)
        if safe > 1e-4:
            cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and
                         abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.7]
            if cap_edges:
                bmesh.ops.bevel(
                    bm, geom=cap_edges, offset=safe, offset_type='OFFSET',
                    segments=1, profile=0.5, affect='EDGES', clamp_overlap=True,
                )
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_z(rot_z))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def dome_y(parts, name, loc, radius, height, mat, color=None, role='hull',
           u_segs=16, v_rings=6, rot_y=0.0):
    """Hemispherical dome sitting on y = loc[1], arching toward +Y."""
    bm = bmesh.new()
    u_n = max(8, int(u_segs))
    v_n = max(4, int(v_rings))
    rings = []
    for iv in range(v_n):
        phi = (math.pi * 0.5) * (iv / float(v_n))
        rr = radius * math.cos(phi)
        zz = height * math.sin(phi)
        ring = []
        for iu in range(u_n):
            th = (2.0 * math.pi) * (iu / float(u_n))
            ring.append(bm.verts.new((rr * math.cos(th), rr * math.sin(th), zz)))
        rings.append(ring)
    apex = bm.verts.new((0.0, 0.0, float(height)))
    for iv in range(v_n - 1):
        r0, r1 = rings[iv], rings[iv + 1]
        for iu in range(u_n):
            iu2 = (iu + 1) % u_n
            bm.faces.new((r0[iu], r0[iu2], r1[iu2], r1[iu]))
    top_r = rings[-1]
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((top_r[iu], top_r[iu2], apex))
    bm.faces.new(list(reversed(rings[0])))
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_y(rot_y))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def sphere(parts, name, loc, radius, mat, color=None, role='hull',
           u_segs=16, v_rings=10, scale=(1.0, 1.0, 1.0)):
    """UV sphere / ellipsoid in gate-space."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(
        bm, u_segments=max(6, int(u_segs)), v_segments=max(4, int(v_rings)),
        radius=float(radius),
    )
    if scale != (1.0, 1.0, 1.0):
        bmesh.ops.scale(bm, vec=Vector((scale[0], scale[2], scale[1])), verts=bm.verts)
    obj = _make_mesh_obj(name, bm, loc=loc)
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def strut(parts, name, p0, p1, thickness, mat, color=None, role='hull', sides=6):
    """Structural beam connecting p0 to p1 in gate-space."""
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
    """Open space-frame truss between p0 and p1 in gate-space."""
    a = Vector(p0)
    b = Vector(p1)
    diff = b - a
    if diff.length < 0.2:
        return
    fwd = diff.normalized()
    up_ref = Vector((0, 1, 0)) if abs(fwd.y) < 0.92 else Vector((1, 0, 0))
    side = fwd.cross(up_ref).normalized()
    up = side.cross(fwd).normalized()
    hw, hh = width * 0.5, height * 0.5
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
            if i % 2 == 0:
                strut(parts, f'{name}-d{i}a', pts[0], pts2[3], brace_t * 0.85, mat, color, role, sides=4)
                strut(parts, f'{name}-d{i}b', pts[1], pts2[2], brace_t * 0.85, mat, color, role, sides=4)
            else:
                strut(parts, f'{name}-d{i}a', pts[3], pts2[0], brace_t * 0.85, mat, color, role, sides=4)
                strut(parts, f'{name}-d{i}b', pts[2], pts2[1], brace_t * 0.85, mat, color, role, sides=4)


# ---------------------------------------------------------------------------
# Bore-oriented gate primitives (XY ring plane, Z approach axis)
# ---------------------------------------------------------------------------

def _make_xy_swept_ring(bm, centers_radii, prof):
    """Sweep a 2D profile [(radial_offset, z_offset), ...] around a closed or open loop.
    centers_radii: list of (rx, ry, theta) in gate XY plane.
    """
    rings = []
    for (rx, ry, th) in centers_radii:
        c, s = math.cos(th), math.sin(th)
        ring = []
        for (dr, dz) in prof:
            gx = (rx + dr) * c
            gy = (ry + dr) * s
            gz = dz
            # Convert gate-space (gx, gy, gz) -> Blender-space (gx, -gz, gy)
            ring.append(bm.verts.new((gx, -gz, gy)))
        rings.append(ring)
    return rings


def bore_ring(parts, name, r_inner, r_outer, depth, mat, color=None, role='hull',
              z=0.0, segs=48, bevel=0.35, arc_start=0.0, arc_end=None):
    """Chamfered rectangular-section ring in the gate XY bore plane."""
    bm = bmesh.new()
    ri = float(r_inner)
    ro = float(r_outer)
    hd = float(depth) * 0.5
    b = min(float(bevel), min(ro - ri, depth) * 0.30)
    if b > 1e-4:
        prof = [
            (ri + b, -hd), (ro - b, -hd),
            (ro, -hd + b), (ro, hd - b),
            (ro - b, hd), (ri + b, hd),
            (ri, hd - b), (ri, -hd + b),
        ]
    else:
        prof = [(ri, -hd), (ro, -hd), (ro, hd), (ri, hd)]

    closed = arc_end is None
    n = max(6, int(segs))
    a0 = float(arc_start)
    a1 = a0 + 2.0 * math.pi if closed else float(arc_end)
    steps = n if closed else n + 1

    rings = []
    for i in range(steps):
        th = a0 + (a1 - a0) * (i / float(n))
        c, s = math.cos(th), math.sin(th)
        ring = [bm.verts.new((r * c, -(z + dz), r * s)) for (r, dz) in prof]
        rings.append(ring)

    m = len(prof)
    span = n if closed else n
    for i in range(span):
        r0 = rings[i]
        r1 = rings[(i + 1) % len(rings)]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    obj = _make_mesh_obj(name, bm, loc=(0, 0, 0))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def hex_bore_ring(parts, name, r_inner, r_outer, depth, mat, color=None,
                  role='hull', z=0.0, bevel=0.45, rot_offset=0.0):
    """Monumental 6-sided chamfered hexagonal collar in the gate XY plane."""
    bm = bmesh.new()
    ri = float(r_inner)
    ro = float(r_outer)
    hd = float(depth) * 0.5
    b = min(float(bevel), min(ro - ri, depth) * 0.30)
    if b > 1e-4:
        prof = [
            (ri + b, -hd), (ro - b, -hd),
            (ro, -hd + b), (ro, hd - b),
            (ro - b, hd), (ri + b, hd),
            (ri, hd - b), (ri, -hd + b),
        ]
    else:
        prof = [(ri, -hd), (ro, -hd), (ro, hd), (ri, hd)]

    # 6 vertices around hexagon (with chamfered outer corners via 2 pts per corner)
    angles = []
    for k in range(6):
        th = rot_offset + k * (math.pi / 3.0)
        angles.append(th - 0.06)
        angles.append(th + 0.06)
    rings = []
    for th in angles:
        c, s = math.cos(th), math.sin(th)
        ring = [bm.verts.new((r * c, -(z + dz), r * s)) for (r, dz) in prof]
        rings.append(ring)
    m = len(prof)
    n = len(rings)
    for i in range(n):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    obj = _make_mesh_obj(name, bm, loc=(0, 0, 0))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def oval_bore_ring(parts, name, rx_in, ry_in, thick, depth, mat, color=None,
                   role='hull', z=0.0, segs=56, bevel=0.35):
    """Tall elliptical / egg-arch ring in the gate XY plane (Gilded Chain)."""
    bm = bmesh.new()
    hd = float(depth) * 0.5
    t = float(thick)
    b = min(float(bevel), min(t, depth) * 0.28)
    if b > 1e-4:
        prof = [
            (b, -hd), (t - b, -hd),
            (t, -hd + b), (t, hd - b),
            (t - b, hd), (b, hd),
            (0.0, hd - b), (0.0, -hd + b),
        ]
    else:
        prof = [(0.0, -hd), (t, -hd), (t, hd), (0.0, hd)]
    n = max(16, int(segs))
    rings = []
    for i in range(n):
        th = (2.0 * math.pi) * (i / float(n))
        c, s = math.cos(th), math.sin(th)
        ring = [bm.verts.new(((rx_in + dr) * c, -(z + dz), (ry_in + dr) * s)) for (dr, dz) in prof]
        rings.append(ring)
    m = len(prof)
    for i in range(n):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    obj = _make_mesh_obj(name, bm, loc=(0, 0, 0))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def radial_block(parts, name, radius, theta, z, radial_len, tangent_w, depth_z,
                 mat, color=None, role='hull', bevel=0.12):
    """Block placed at polar (radius, theta, z), aligned radially (+X = outward)."""
    x = radius * math.cos(theta)
    y = radius * math.sin(theta)
    return box(
        parts, name, (x, y, z), (radial_len, tangent_w, depth_z),
        mat, color=color, role=role, bevel=bevel, rot_z=theta,
    )


def radial_rib_ring(parts, name, r_inner, r_outer, depth, count, tangent_w, mat,
                    color=None, role='hull', z=0.0, angle_offset=0.0, bevel=0.14,
                    skip_fn=None):
    """Evenly spaced radial structural ribs/clamp frames straddling the main ring."""
    r_mid = 0.5 * (r_inner + r_outer)
    r_len = r_outer - r_inner
    for i in range(int(count)):
        if skip_fn and skip_fn(i):
            continue
        th = angle_offset + (2.0 * math.pi) * (i / float(count))
        radial_block(parts, f'{name}-{i}', r_mid, th, z, r_len, tangent_w, depth,
                     mat, color=color, role=role, bevel=bevel)


def radial_pylon(parts, glow_parts, name, r_base, theta, height, width, depth,
                 hull_mat, glow_mat, hull_col, trim_col, glow_col,
                 z=0.0, detail=3):
    """Slender stepped radial armored bastion/pylon extending outward from the ring."""
    # 3 crisp stepped tiers with tighter bevels and narrower taper
    tiers = [
        (0.0, 0.34, 1.0, 1.0, hull_col),
        (0.34, 0.70, 0.72, 0.76, trim_col),
        (0.70, 1.0, 0.44, 0.52, hull_col),
    ]
    for ti, (f0, f1, wf, df, col) in enumerate(tiers):
        rm = r_base + height * 0.5 * (f0 + f1)
        rl = height * (f1 - f0) + 0.22
        radial_block(parts, f'{name}-t{ti}', rm, theta, z, rl, width * wf, depth * df,
                     hull_mat, color=col, bevel=0.08 if detail >= 2 else 0.0)
    if detail >= 2:
        # Crisp narrow glowing flank strips on front and back
        r_glow = r_base + height * 0.50
        for side_z in (depth * 0.42, -depth * 0.42):
            radial_block(glow_parts, f'{name}-gl{int(side_z*10)}', r_glow, theta, z + side_z,
                         height * 0.46, max(0.24, width * 0.10), 0.16, glow_mat, color=glow_col,
                         role='emissive', bevel=0.0)
    if detail >= 3:
        # Needle-slender tip beacon mast extending slightly outward
        r_tip = r_base + height + 1.8
        radial_block(parts, f'{name}-mast', r_tip, theta, z, 3.8, 0.22, 0.22,
                     hull_mat, color=trim_col, bevel=0.0)
        radial_block(glow_parts, f'{name}-tip', r_base + height + 3.7, theta, z,
                     0.36, 0.36, 0.36, glow_mat, color=glow_col, role='emissive', bevel=0.0)


def open_truss_ring(parts, name, r_inner, r_outer, depth_z, bays, chord_t,
                    mat, color=None, role='hull', z=0.0, angle_offset=0.0,
                    detail=3, skip_fn=None):
    """Open space-frame diagonal lattice bridging an inner and outer concentric ring.
    Creates crisp orbital megastructure transparency instead of solid thick slabs.
    """
    n = max(6, int(bays)) if detail >= 2 else max(6, int(bays) // 2)
    z_offsets = (depth_z * 0.5, -depth_z * 0.5) if (depth_z > 0.2 and detail >= 2) else (0.0,)
    diag_t = chord_t * 0.80
    for zi, dz in enumerate(z_offsets):
        zz = z + dz
        for i in range(n):
            if skip_fn and skip_fn(i):
                continue
            th0 = angle_offset + (2.0 * math.pi) * (i / float(n))
            th1 = angle_offset + (2.0 * math.pi) * ((i + 1) / float(n))
            p_in0 = (r_inner * math.cos(th0), r_inner * math.sin(th0), zz)
            p_out0 = (r_outer * math.cos(th0), r_outer * math.sin(th0), zz)
            p_in1 = (r_inner * math.cos(th1), r_inner * math.sin(th1), zz)
            p_out1 = (r_outer * math.cos(th1), r_outer * math.sin(th1), zz)
            # Radial post
            strut(parts, f'{name}-r-{zi}-{i}', p_in0, p_out0, chord_t, mat, color, role, sides=4)
            # Alternating Warren-truss diagonal
            if i % 2 == 0:
                strut(parts, f'{name}-d-{zi}-{i}', p_in0, p_out1, diag_t, mat, color, role, sides=4)
            else:
                strut(parts, f'{name}-d-{zi}-{i}', p_out0, p_in1, diag_t, mat, color, role, sides=4)
    # Axial tie-bars linking front & rear truss faces
    if len(z_offsets) == 2 and detail >= 3:
        for i in range(0, n, 2):
            if skip_fn and skip_fn(i):
                continue
            th = angle_offset + (2.0 * math.pi) * (i / float(n))
            r_mid = 0.5 * (r_inner + r_outer)
            c, s = math.cos(th), math.sin(th)
            strut(parts, f'{name}-tie-{i}',
                  (r_mid * c, r_mid * s, z + z_offsets[0]),
                  (r_mid * c, r_mid * s, z + z_offsets[1]),
                  diag_t, mat, color, role, sides=4)


def shutter_vanes(shutter_hull, shutter_glow, name, radius, count,
                  hull_mat, glow_mat, hull_col, glow_col,
                  z=0.0, vane_len=1.8, vane_w=0.68, vane_d=0.72, detail=3):
    """Slender rotating mechanical shutter ring + crisp inner bore vanes around Z."""
    segs = 44 if detail >= 2 else 22
    bore_ring(shutter_hull, f'{name}-track', radius - 0.30, radius + 0.55, vane_d * 0.82,
              hull_mat, color=hull_col, z=z, segs=segs, bevel=0.06 if detail >= 2 else 0.0)
    n = max(6, int(count)) if detail >= 2 else max(4, int(count) // 2)
    for i in range(n):
        th = (2.0 * math.pi) * (i / float(n))
        radial_block(shutter_hull, f'{name}-v{i}', radius + 0.35, th, z,
                     vane_len, vane_w, vane_d, hull_mat, color=hull_col,
                     bevel=0.04 if detail >= 3 else 0.0)
        if detail >= 2 and i % 2 == 0:
            radial_block(shutter_glow, f'{name}-vg{i}', radius - 0.08, th, z + vane_d * 0.50,
                         0.32, vane_w * 0.50, 0.16, glow_mat, color=glow_col,
                         role='emissive', bevel=0.0)


def window_arc(glow_parts, name, radius, z, count, win_w, win_h, win_d,
               mat, color, a0=0.0, a1=None, skip_fn=None):
    """Arc of crisp HDR glowing window bays / runway lamps in the XY bore plane."""
    full = a1 is None
    end = a0 + 2.0 * math.pi if full else float(a1)
    n = max(1, int(count))
    denom = float(n) if full else max(1.0, float(n - 1))
    for i in range(n):
        if skip_fn and skip_fn(i):
            continue
        th = a0 + (end - a0) * (i / denom)
        radial_block(glow_parts, f'{name}-{i}', radius, th, z,
                     win_h, win_w, win_d, mat, color=color, role='emissive', bevel=0.0)


def window_strip(glow_parts, name, p0, p1, count, size, mat, color, rot_z=0.0, rot_y=0.0):
    """Linear run of crisp HDR glowing windows/lamps between p0 and p1."""
    a = Vector(p0)
    b = Vector(p1)
    n = max(1, int(count))
    for i in range(n):
        t = 0.5 if n == 1 else i / float(n - 1)
        p = a.lerp(b, t)
        box(glow_parts, f'{name}-{i}', (p.x, p.y, p.z), size,
            mat, color=color, role='emissive', bevel=0.0, rot_z=rot_z, rot_y=rot_y)


def spire_up(parts, glow_parts, name, base_loc, height, base_r,
             hull_mat, glow_mat, hull_col, trim_col, glow_col, detail=3):
    """Slender vertical tapered tower/cathedral spire rising along +Y from base_loc."""
    bx, by, bz = base_loc
    r0 = float(base_r) * 0.72
    prism_y(parts, f'{name}-ped', (bx, by + height * 0.14, bz),
            r0, r0 * 0.62, height * 0.28, 8, hull_mat, color=hull_col,
            bevel=r0 * 0.08 if detail >= 2 else 0.0)
    prism_y(parts, f'{name}-shaft', (bx, by + height * 0.54, bz),
            r0 * 0.44, r0 * 0.12, height * 0.56, 8, hull_mat, color=trim_col)
    prism_y(parts, f'{name}-tip', (bx, by + height * 0.91, bz),
            r0 * 0.12, max(0.03, r0 * 0.03), height * 0.22, 6, hull_mat, color=trim_col)
    if detail >= 2:
        prism_y(glow_parts, f'{name}-lamp', (bx, by + height * 0.84, bz),
                max(0.14, r0 * 0.22), max(0.14, r0 * 0.22), max(0.28, height * 0.045), 8, glow_mat,
                color=glow_col, role='emissive')


def gantry_crane(parts, glow_parts, name, base_loc, boom_dir, length,
                 hull_mat, glow_mat, body_col, accent_col, glow_col, detail=3):
    """Slender industrial orbital gantry crane boom with counterweight & work floodlight."""
    base = Vector(base_loc)
    d = Vector(boom_dir).normalized()
    tip = base + d * length
    tail = base - d * (length * 0.26)
    # Slewing turret pedestal
    box(parts, f'{name}-turret', tuple(base), (1.45, 1.35, 1.45), hull_mat,
        color=accent_col, bevel=0.07 if detail >= 2 else 0.0)
    # Open lattice truss boom
    truss_span(parts, f'{name}-boom', tuple(base), tuple(tip), 0.85, 0.85,
               max(4, int(length / 2.4)), 0.14, hull_mat, color=body_col, detail=detail)
    # Counterweight block
    box(parts, f'{name}-cwt', tuple(tail), (1.25, 0.95, 1.15), hull_mat,
        color=accent_col, bevel=0.06 if detail >= 2 else 0.0)
    if detail >= 2:
        box(glow_parts, f'{name}-lamp', tuple(tip), (0.42, 0.42, 0.42), glow_mat,
            color=glow_col, role='emissive')


# ---------------------------------------------------------------------------
# Organic & Energy-Field Primitives (Beautiful Ones & Unknowables)
# ---------------------------------------------------------------------------

def organic_ribbon(parts, name, stations, mat, color=None, role='hull',
                   cross_segs=10):
    """Lofted smooth organic wing/petal/tendril tube along station descriptors.
    stations: list of (center_xyz, width_vec, thick_vec) in gate-space.
    Closed elliptical cross-section smoothly pinched at start & end.
    """
    bm = bmesh.new()
    m = max(6, int(cross_segs))
    rings = []
    for (center, w_vec, t_vec) in stations:
        c = Vector(center)
        wv = Vector(w_vec)
        tv = Vector(t_vec)
        ring = []
        for j in range(m):
            phi = (2.0 * math.pi) * (j / float(m))
            p = c + wv * math.cos(phi) + tv * math.sin(phi)
            ring.append(bm.verts.new(bloc((p.x, p.y, p.z))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    obj = _make_mesh_obj(name, bm, loc=(0, 0, 0))
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def energy_torus(parts, name, major_r, tube_r, mat, color=None, role='field',
                 loc=(0, 0, 0), rot_euler=(0, 0, 0), major_segs=48, minor_segs=10,
                 arc_start=0.0, arc_end=None):
    """Smooth plasma / lensing torus or partial arc in gate XY plane (or tilted)."""
    bm = bmesh.new()
    closed = arc_end is None
    n = max(12, int(major_segs))
    m = max(5, int(minor_segs))
    a0 = float(arc_start)
    a1 = a0 + 2.0 * math.pi if closed else float(arc_end)
    steps = n if closed else n + 1

    rings = []
    for i in range(steps):
        th = a0 + (a1 - a0) * (i / float(n))
        ct, st = math.cos(th), math.sin(th)
        ring = []
        for j in range(m):
            ph = (2.0 * math.pi) * (j / float(m))
            r = major_r + tube_r * math.cos(ph)
            dz = tube_r * math.sin(ph)
            # Gate XY plane -> Blender XZ plane
            ring.append(bm.verts.new((r * ct, -dz, r * st)))
        rings.append(ring)
    for i in range(n):
        r0 = rings[i]
        r1 = rings[(i + 1) % len(rings)]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    obj = _make_mesh_obj(name, bm, loc=loc, rot=rot_euler)
    _apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)
