"""Shared Blender 5.2 architectural & sculptural kit for RIMWARD hero landmarks.

Landmark-space convention (matches Three.js Y-up, identical to station_kit.py):
  x = +right, y = +up (mast/monolith/spin axis), z = +front
  blender_location(x, y, z) = (x, -z, y)
  blender_size    (x, y, z) = (x,  z, y)

Constraints:
  - Blender 5.2 background Python (bpy, bmesh, math, mathutils only).
  - No random module: deterministic LCG via rng(seed).
  - Every part carries an explicit sRGB hex color ('part_col') or 'skin_role'
    so multi-tone weathered palettes bake cleanly into linear glTF COLOR_0.
  - Box-projected UVs stay strictly inside [0.02, 0.98] for glTF quantization.
  - Clean assembly into canonical node collections:
      RIMWARD_LANDMARK_ROOT (scale (1, 1, 1))
        ├── RIMWARD_HULL             (static opaque hull/stone/alloy, COLOR_0)
        ├── RIMWARD_EMISSIVE         (static HDR glowing accents/runes/lamps)
        ├── RIMWARD_GLAZE            (optional reflective glass/ice/crystal)
        ├── RIMWARD_FIELD            (optional additive energy/lensing geometry)
        ├── RIMWARD_SPIN_GROUP       (optional rotating subassembly)
        │     ├── RIMWARD_SPIN_HULL
        │     ├── RIMWARD_SPIN_EMISSIVE
        │     ├── RIMWARD_SPIN_GLAZE
        │     └── RIMWARD_SPIN_FIELD
        └── RIMWARD_FX_ANCHOR_*      (optional empties for runtime beams/halos)
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


# ---------------------------------------------------------------------------
# Coordinate, RNG, & Weathering Ladder helpers
# ---------------------------------------------------------------------------

def bloc(loc):
    """Convert Three.js Y-up (x, y, z) to Blender Z-up (x, -z, y)."""
    x, y, z = loc
    return (float(x), float(-z), float(y))


def bsize(size):
    """Convert Three.js Y-up extents (w, h, d) to Blender (x, y, z)."""
    x, y, z = size
    return (float(x), float(z), float(y))


def brot_y(yaw_rad):
    """Rotation about landmark +Y (up) maps to Blender +Z rotation."""
    return (0.0, 0.0, float(yaw_rad))


def brot_xyz(rx=0.0, ry=0.0, rz=0.0):
    """Map Three.js (rx, ry, rz) Euler angles into Blender Z-up Euler."""
    return (float(rx), float(-rz), float(ry))


def rng(seed):
    """Deterministic 32-bit LCG PRNG in [0, 1)."""
    state = [int(seed) & 0xFFFFFFFF]

    def _next():
        state[0] = (state[0] * 1664525 + 1013904223) & 0xFFFFFFFF
        return state[0] / 0x100000000

    return _next


def hex_rgba(hex_str, mult=1.0, alpha=1.0):
    """Parse '#RRGGBB' into (r, g, b, a) in sRGB [0, 1]."""
    s = hex_str.lstrip('#')
    r = min(1.0, max(0.0, (int(s[0:2], 16) / 255.0) * mult))
    g = min(1.0, max(0.0, (int(s[2:4], 16) / 255.0) * mult))
    b = min(1.0, max(0.0, (int(s[4:6], 16) / 255.0) * mult))
    return (r, g, b, float(alpha))


def _srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def mix_hex(hex_a, hex_b, t):
    """Linearly interpolate two sRGB hex colors."""
    a = hex_rgba(hex_a)
    b = hex_rgba(hex_b)
    u = max(0.0, min(1.0, float(t)))
    r = int(round((a[0] * (1.0 - u) + b[0] * u) * 255))
    g = int(round((a[1] * (1.0 - u) + b[1] * u) * 255))
    bl = int(round((a[2] * (1.0 - u) + b[2] * u) * 255))
    return f'#{r:02X}{g:02X}{bl:02X}'


def weather_hex(base_hex, step=0):
    """Shift a base hex tone along RIMWARD's weathering ladder.

    step < 0 brightens (sun-bleached/highlight), step > 0 darkens & cools
    (soot/pitting/recess shadow).
    """
    factors = {
        -2: 1.22,
        -1: 1.11,
        0: 1.00,
        1: 0.86,
        2: 0.72,
        3: 0.56,
    }
    mult = factors.get(int(step), max(0.35, min(1.35, 1.0 - step * 0.13)))
    c = hex_rgba(base_hex, mult=mult)
    r = int(round(c[0] * 255))
    g = int(round(c[1] * 255))
    b = int(round(c[2] * 255))
    return f'#{r:02X}{g:02X}{b:02X}'


def weather_ladder(base_hex):
    """Return a 5-rung weathering dictionary for non-uniform COLOR_0 painting."""
    return {
        'highlight': weather_hex(base_hex, -1),
        'base': weather_hex(base_hex, 0),
        'weathered': weather_hex(base_hex, 1),
        'worn': weather_hex(base_hex, 2),
        'recess': weather_hex(base_hex, 3),
    }


# ---------------------------------------------------------------------------
# Vertex Color (COLOR_0), UV Projection, & Weighted Normal helpers
# ---------------------------------------------------------------------------

def assign_vertex_color(obj, color_srgb, ao_gradient=0.0):
    """Write linear COLOR_0 ('Col') attribute onto obj's mesh loops.

    When ao_gradient > 0, subtly darkens lower/inward vertices to break flat
    uniformity on monoliths and large panels while preserving the base hue.
    """
    mesh = obj.data
    mesh.update()
    attr = mesh.color_attributes.get('Col')
    if attr is None:
        attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    lin = (
        _srgb_to_linear(color_srgb[0]),
        _srgb_to_linear(color_srgb[1]),
        _srgb_to_linear(color_srgb[2]),
        1.0,
    )
    n = len(mesh.loops)
    if ao_gradient <= 1e-5 or n == 0:
        attr.data.foreach_set('color', lin * n)
    else:
        verts = mesh.vertices
        zs = [v.co.z for v in verts]
        z_min = min(zs)
        z_span = max(1e-4, max(zs) - z_min)
        buf = [0.0] * (n * 4)
        for li, loop in enumerate(mesh.loops):
            t = (verts[loop.vertex_index].co.z - z_min) / z_span
            k = 1.0 - ao_gradient * (1.0 - t)
            off = li * 4
            buf[off] = lin[0] * k
            buf[off + 1] = lin[1] * k
            buf[off + 2] = lin[2] * k
            buf[off + 3] = 1.0
        attr.data.foreach_set('color', buf)
    mesh.color_attributes.active_color = attr


def paint_landmark_parts(parts, palette, is_glow=False):
    """Paint vertex colors on every uncolored part using explicit color or role."""
    base_hex = palette.get('base', '#6E747C')
    panel_hex = palette.get('panel', weather_hex(base_hex, -1))
    accent_hex = palette.get('accent', '#C88E4B')
    emissive_hex = palette.get('emissive', '#FFDCA0')
    ladder = weather_ladder(base_hex)

    base_col = hex_rgba(base_hex)
    panel_col = hex_rgba(panel_hex)
    accent_col = hex_rgba(accent_hex)
    emissive_col = hex_rgba(emissive_hex)
    recess_col = hex_rgba(ladder['recess'])
    worn_col = hex_rgba(ladder['worn'])
    trim_col = hex_rgba(ladder['highlight'])

    for obj in parts:
        if obj.data.color_attributes.get('Col') is not None:
            continue
        ao = float(obj.get('ao_grad', 0.0))
        explicit = obj.get('part_col')
        if explicit is not None:
            assign_vertex_color(obj, hex_rgba(explicit), ao_gradient=ao)
            continue
        if is_glow:
            assign_vertex_color(obj, emissive_col, ao_gradient=0.0)
            continue
        role = obj.get('skin_role', 'hull')
        if role == 'armour' or role == 'panel':
            assign_vertex_color(obj, panel_col, ao_gradient=ao)
        elif role == 'accent':
            assign_vertex_color(obj, accent_col, ao_gradient=ao)
        elif role == 'recess':
            assign_vertex_color(obj, recess_col, ao_gradient=ao)
        elif role == 'worn':
            assign_vertex_color(obj, worn_col, ao_gradient=ao)
        elif role == 'trim':
            assign_vertex_color(obj, trim_col, ao_gradient=ao)
        else:
            assign_vertex_color(obj, base_col, ao_gradient=ao)


def apply_box_uv(obj, scale=0.12):
    """Write deterministic [0.02, 0.98] box-projected UVs for PBR/glTF compliance."""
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


def apply_weighted_normals(obj, angle_deg=38.0):
    """Apply shade_smooth_by_angle + WEIGHTED_NORMAL modifier (Blender 5.2)."""
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(float(angle_deg)))
    wn = obj.modifiers.new('Rimward_WeightedNormal', 'WEIGHTED_NORMAL')
    wn.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier=wn.name)


def _tag(parts, obj, name, mat, color_hex=None, role='hull', ao_grad=0.0):
    obj.name = name
    if len(obj.data.materials) == 0:
        obj.data.materials.append(mat)
    else:
        obj.data.materials[0] = mat
    obj['skin_role'] = role
    if color_hex is not None:
        obj['part_col'] = color_hex
    if ao_grad > 0.0:
        obj['ao_grad'] = float(ao_grad)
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


def make_empty(name, loc=(0, 0, 0), parent=None):
    """Create a named Empty at landmark-space location."""
    emp = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(emp)
    emp.location = bloc(loc)
    emp.scale = (1.0, 1.0, 1.0)
    if parent is not None:
        emp.parent = parent
    return emp


def fx_anchor(anchors_dict, suffix, loc):
    """Register a named RIMWARD_FX_ANCHOR_<suffix> location in landmark-space."""
    key = str(suffix).upper().replace(' ', '_')
    anchors_dict[key] = (float(loc[0]), float(loc[1]), float(loc[2]))
    return key


# ---------------------------------------------------------------------------
# Architectural & Sculptural Primitives
# ---------------------------------------------------------------------------

def box(parts, name, loc, size, mat, color=None, role='hull',
        bevel=0.08, segments=2, rot_y=0.0, rot_euler=None, ao_grad=0.0):
    """Beveled architectural slab/block in landmark-space (default segments=2)."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sz, sy)), verts=bm.verts)
    if bevel > 0.0:
        safe = min(float(bevel), min(sx, sy, sz) * 0.38)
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
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role, ao_grad=ao_grad)


def prism(parts, name, loc, radius_bot, radius_top, height, sides, mat,
          color=None, role='hull', bevel=0.0, segments=2, rot_y=0.0,
          rot_euler=None, ao_grad=0.0):
    """Tapered cylinder / cone / polygonal prism centered at loc."""
    r1 = max(0.005, float(radius_bot))
    r2 = max(0.005, float(radius_top))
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
        safe = min(float(bevel), min(r1, r2, h) * 0.32)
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
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role, ao_grad=ao_grad)


def tapered_cyl(parts, name, loc, radius_bot, radius_top, height, mat,
                sides=16, color=None, role='hull', bevel=0.04, segments=2,
                rot_y=0.0, rot_euler=None, ao_grad=0.0):
    """Smooth tapered cylinder or truncated cone."""
    return prism(
        parts, name, loc, radius_bot, radius_top, height, sides, mat,
        color=color, role=role, bevel=bevel, segments=segments,
        rot_y=rot_y, rot_euler=rot_euler, ao_grad=ao_grad,
    )


def hex_prism(parts, name, loc, radius_bot, radius_top, height, mat,
              color=None, role='hull', bevel=0.06, segments=2, rot_y=0.0,
              rot_euler=None, ao_grad=0.0):
    """Hexagonal architectural prism / plinth / drum."""
    return prism(
        parts, name, loc, radius_bot, radius_top, height, 6, mat,
        color=color, role=role, bevel=bevel, segments=segments,
        rot_y=rot_y, rot_euler=rot_euler, ao_grad=ao_grad,
    )


def oct_prism(parts, name, loc, radius_bot, radius_top, height, mat,
              color=None, role='hull', bevel=0.06, segments=2, rot_y=0.0,
              rot_euler=None, ao_grad=0.0):
    """Octagonal architectural prism / plinth / housing."""
    return prism(
        parts, name, loc, radius_bot, radius_top, height, 8, mat,
        color=color, role=role, bevel=bevel, segments=segments,
        rot_y=rot_y, rot_euler=rot_euler, ao_grad=ao_grad,
    )


def cyl_x(parts, name, loc, radius, length, sides, mat, color=None,
          role='hull', bevel=0.0, rot_y=0.0):
    """Horizontal cylinder aligned along local X."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=max(6, int(sides)),
        radius1=float(radius), radius2=float(radius), depth=float(length),
    )
    bmesh.ops.rotate(
        bm, verts=bm.verts, cent=(0, 0, 0),
        matrix=Matrix.Rotation(math.pi * 0.5, 3, 'Y'),
    )
    if bevel > 0.0:
        safe = min(float(bevel), min(radius, length) * 0.28)
        if safe > 1e-4:
            cap_edges = [
                e for e in bm.edges
                if len(e.link_faces) == 2
                and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.7
            ]
            if cap_edges:
                bmesh.ops.bevel(
                    bm, geom=cap_edges, offset=safe, offset_type='OFFSET',
                    segments=1, profile=0.5, affect='EDGES', clamp_overlap=True,
                )
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_y(rot_y))
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def cyl_z(parts, name, loc, radius, length, sides, mat, color=None,
          role='hull', bevel=0.0, rot_y=0.0):
    """Horizontal cylinder aligned along local Z."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=max(6, int(sides)),
        radius1=float(radius), radius2=float(radius), depth=float(length),
    )
    bmesh.ops.rotate(
        bm, verts=bm.verts, cent=(0, 0, 0),
        matrix=Matrix.Rotation(math.pi * 0.5, 3, 'X'),
    )
    if bevel > 0.0:
        safe = min(float(bevel), min(radius, length) * 0.28)
        if safe > 1e-4:
            cap_edges = [
                e for e in bm.edges
                if len(e.link_faces) == 2
                and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.7
            ]
            if cap_edges:
                bmesh.ops.bevel(
                    bm, geom=cap_edges, offset=safe, offset_type='OFFSET',
                    segments=1, profile=0.5, affect='EDGES', clamp_overlap=True,
                )
    obj = _make_mesh_obj(name, bm, loc=loc, rot=brot_y(rot_y))
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def carved_monolith(parts, name, loc, width, height, depth, mat,
                    color=None, relief_color=None, role='hull',
                    taper=0.72, bands=3, chisel=0.14, seed=101,
                    rot_y=0.0, rot_euler=None, detail=3):
    """Faceted, chiseled stone/alloy monolith block with stepped plinth & relief bands.

    loc sits at the monolith base center (y = loc[1] is the foot, crown reaches loc[1] + height).
    """
    w = max(0.3, float(width))
    h = max(0.5, float(height))
    d = max(0.3, float(depth))
    rand = rng(seed)
    base_col = color or '#6C6864'
    band_col = relief_color or weather_hex(base_col, 2)
    cap_col = weather_hex(base_col, -1)

    bx, by, bz = float(loc[0]), float(loc[1]), float(loc[2])
    rot = rot_euler if rot_euler is not None else brot_y(rot_y)

    # 1. Stepped plinth base
    plinth_h = h * 0.10
    box(
        parts, f'{name}-plinth', (bx, by + plinth_h * 0.5, bz),
        (w * 1.18, plinth_h, d * 1.18), mat, color=band_col, role=role,
        bevel=min(w, d, plinth_h) * 0.20, segments=2, rot_euler=rot, ao_grad=0.22,
    )

    # 2. Chiseled faceted shaft (subdivided vertical tiers with slight organic taper & chisel)
    tiers = max(3, int(bands) + 2) if detail >= 2 else 3
    bm = bmesh.new()
    rings = []
    chamfer = 0.22
    # 8-vertex chamfered rectangular profile per tier
    prof_unit = [
        (-0.5 + chamfer, -0.5), (0.5 - chamfer, -0.5),
        (0.5, -0.5 + chamfer), (0.5, 0.5 - chamfer),
        (0.5 - chamfer, 0.5), (-0.5 + chamfer, 0.5),
        (-0.5, 0.5 - chamfer), (-0.5, -0.5 + chamfer),
    ]
    shaft_base_z = plinth_h * 0.85
    shaft_top_z = h * 0.92
    for ti in range(tiers + 1):
        t = ti / float(tiers)
        z = shaft_base_z + (shaft_top_z - shaft_base_z) * t
        s_t = 1.0 - (1.0 - float(taper)) * t
        ring = []
        for (px, py) in prof_unit:
            jitter = (rand() - 0.5) * float(chisel) * (0.35 if ti in (0, tiers) else 1.0)
            vx = px * w * s_t * (1.0 + jitter)
            vy = py * d * s_t * (1.0 + jitter * 0.85)
            ring.append(bm.verts.new((vx, vy, z)))
        rings.append(ring)

    m = len(prof_unit)
    for ti in range(tiers):
        r0, r1 = rings[ti], rings[ti + 1]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
    # Chiseled crown apex
    crown_z = h
    crown_r = 0.28 * float(taper)
    crown_ring = [
        bm.verts.new((px * w * crown_r, py * d * crown_r, crown_z))
        for (px, py) in prof_unit
    ]
    top_r = rings[-1]
    for j in range(m):
        j2 = (j + 1) % m
        bm.faces.new((top_r[j], top_r[j2], crown_ring[j2], crown_ring[j]))
    bm.faces.new(crown_ring)
    bm.faces.new(list(reversed(rings[0])))

    shaft = _make_mesh_obj(f'{name}-shaft', bm, loc=(bx, by, bz), rot=rot)
    apply_box_uv(shaft, scale=0.10)
    _tag(parts, shaft, f'{name}-shaft', mat, base_col, role, ao_grad=0.25)

    # 3. Carved horizontal relief collars / inscription bands
    if detail >= 2 and bands > 0:
        for bi in range(int(bands)):
            frac = (bi + 1) / float(bands + 1)
            y_band = by + shaft_base_z + (shaft_top_z - shaft_base_z) * frac
            s_t = 1.0 - (1.0 - float(taper)) * frac
            box(
                parts, f'{name}-band{bi}', (bx, y_band, bz),
                (w * s_t * 1.05, h * 0.032, d * s_t * 1.05), mat,
                color=band_col if bi % 2 == 0 else cap_col, role='trim',
                bevel=min(w, d) * 0.04, segments=1, rot_euler=rot,
            )
    return shaft


def torus_arc(parts, name, loc, major_r, tube_r, mat, arc_rad=math.tau,
              major_segs=28, minor_segs=10, color=None, role='hull',
              rot_y=0.0, rot_euler=None, cap_ends=True):
    """Partial or full torus / curved structural ring arc lying in the XZ plane."""
    bm = bmesh.new()
    is_full = abs(float(arc_rad)) >= (math.tau - 1e-4)
    n_maj = max(6, int(major_segs))
    n_min = max(4, int(minor_segs))
    steps = n_maj if is_full else n_maj + 1
    rings = []
    for i in range(steps):
        th = (float(arc_rad) * i / float(n_maj))
        ct, st = math.cos(th), math.sin(th)
        ring = []
        for j in range(n_min):
            ph = math.tau * (j / float(n_min))
            cp, sp = math.cos(ph), math.sin(ph)
            rr = float(major_r) + float(tube_r) * cp
            zz = float(tube_r) * sp
            ring.append(bm.verts.new((rr * ct, rr * st, zz)))
        rings.append(ring)

    ring_count = n_maj if is_full else n_maj
    for i in range(ring_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n_maj] if is_full else rings[i + 1]
        for j in range(n_min):
            j2 = (j + 1) % n_min
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    if not is_full and cap_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    rot = rot_euler if rot_euler is not None else brot_y(rot_y)
    obj = _make_mesh_obj(name, bm, loc=loc, rot=rot)
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def ring_tube(parts, name, loc, major_r, radial_w, height_h, mat, color=None,
              role='hull', segs=24, bevel=0.08, rot_y=0.0, rot_euler=None):
    """Flat-topped chamfered orbital ring lying in the XZ plane."""
    bm = bmesh.new()
    n = max(8, int(segs))
    ri = max(0.15, float(major_r) - float(radial_w) * 0.5)
    ro = float(major_r) + float(radial_w) * 0.5
    hh = float(height_h) * 0.5
    b = min(float(bevel), min(radial_w, height_h) * 0.30)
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
        th = math.tau * (i / float(n))
        c, s = math.cos(th), math.sin(th)
        rings.append([bm.verts.new((r * c, r * s, z)) for (r, z) in prof])
    m = len(prof)
    for i in range(n):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    rot = rot_euler if rot_euler is not None else brot_y(rot_y)
    obj = _make_mesh_obj(name, bm, loc=loc, rot=rot)
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def parabolic_dish(parts, name, loc, radius, depth, mat, color=None,
                   trim_color=None, role='hull', radial_segs=20, ring_steps=6,
                   thickness=None, feed_horn=True, rot_y=0.0, rot_euler=None,
                   detail=3):
    """Solid double-walled parabolic dish bowl opening toward local +Y, with optional feed horn."""
    rad = max(0.3, float(radius))
    dep = max(0.15, float(depth))
    thk = float(thickness) if thickness is not None else max(0.08, rad * 0.06)
    u_n = max(10, int(radial_segs)) if detail >= 2 else max(8, int(radial_segs) // 2)
    v_n = max(3, int(ring_steps)) if detail >= 2 else 3
    rot = rot_euler if rot_euler is not None else brot_y(rot_y)

    bm = bmesh.new()
    # Profile from inner center -> inner rim -> outer rim -> outer center
    inner_rings = []
    outer_rings = []
    inner_hub = bm.verts.new((0.0, 0.0, 0.0))
    outer_hub = bm.verts.new((0.0, 0.0, -thk))
    for iv in range(1, v_n + 1):
        t = iv / float(v_n)
        rr = rad * t
        zz = dep * (t * t)
        in_r = []
        out_r = []
        for iu in range(u_n):
            th = math.tau * (iu / float(u_n))
            c, s = math.cos(th), math.sin(th)
            in_r.append(bm.verts.new((rr * c, rr * s, zz)))
            out_r.append(bm.verts.new(((rr + thk * 0.35) * c, (rr + thk * 0.35) * s, zz - thk)))
        inner_rings.append(in_r)
        outer_rings.append(out_r)

    # Inner hub fan & concave face
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((inner_hub, inner_rings[0][iu], inner_rings[0][iu2]))
        bm.faces.new((outer_hub, outer_rings[0][iu2], outer_rings[0][iu]))
    for iv in range(v_n - 1):
        ir0, ir1 = inner_rings[iv], inner_rings[iv + 1]
        or0, or1 = outer_rings[iv], outer_rings[iv + 1]
        for iu in range(u_n):
            iu2 = (iu + 1) % u_n
            bm.faces.new((ir0[iu], ir1[iu], ir1[iu2], ir0[iu2]))
            bm.faces.new((or0[iu], or0[iu2], or1[iu2], or1[iu]))
    # Rim bevel lip connecting inner rim to outer rim
    ir_rim = inner_rings[-1]
    or_rim = outer_rings[-1]
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((ir_rim[iu], or_rim[iu], or_rim[iu2], ir_rim[iu2]))

    bowl = _make_mesh_obj(f'{name}-bowl', bm, loc=loc, rot=rot)
    apply_box_uv(bowl)
    _tag(parts, bowl, f'{name}-bowl', mat, color, role, ao_grad=0.18)

    if feed_horn:
        rot_m = Euler(rot, 'XYZ').to_matrix()
        origin = Vector(bloc(loc))
        focal_h = dep + rad * 0.58
        horn_col = trim_color or weather_hex(color or '#8A909A', 1)

        # Feed receiver cylinder at focal point
        bm_h = bmesh.new()
        bmesh.ops.create_cone(
            bm_h, cap_ends=True, cap_tris=False, segments=8,
            radius1=rad * 0.12, radius2=rad * 0.07, depth=rad * 0.24,
        )
        bmesh.ops.translate(bm_h, vec=Vector((0.0, 0.0, focal_h)), verts=bm_h.verts)
        # 3 tripod struts from rim interior to feed receiver
        if detail >= 2:
            for k in range(3):
                ang = (math.tau * k / 3.0) + 0.35
                p_rim = Vector((rad * 0.78 * math.cos(ang), rad * 0.78 * math.sin(ang), dep * 0.60))
                p_top = Vector((0.0, 0.0, focal_h))
                diff = p_top - p_rim
                slen = diff.length
                if slen > 1e-4:
                    q = Vector((0, 0, 1)).rotation_difference(diff.normalized())
                    bm_s = bmesh.new()
                    bmesh.ops.create_cone(
                        bm_s, cap_ends=True, cap_tris=False, segments=4,
                        radius1=max(0.03, rad * 0.025), radius2=max(0.03, rad * 0.025),
                        depth=slen,
                    )
                    bmesh.ops.rotate(bm_s, verts=bm_s.verts, cent=(0, 0, 0), matrix=q.to_matrix())
                    bmesh.ops.translate(bm_s, vec=(p_rim + p_top) * 0.5, verts=bm_s.verts)
                    # Merge into bm_h
                    vmap = [bm_h.verts.new(v.co) for v in bm_s.verts]
                    for f in bm_s.faces:
                        bm_h.faces.new([vmap[v.index] for v in f.verts])
                    bm_s.free()

        horn_obj = _make_mesh_obj(f'{name}-horn', bm_h, loc=loc, rot=rot)
        horn_obj.location = origin
        apply_box_uv(horn_obj)
        _tag(parts, horn_obj, f'{name}-horn', mat, horn_col, 'trim')

    return bowl


def strut(parts, name, p0, p1, thickness, mat, color=None, role='hull', sides=6):
    """Structural beam/strut connecting p0 to p1 in landmark-space."""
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
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def truss_span(parts, name, p0, p1, width, height, bays, chord_t, mat,
               color=None, role='hull', detail=3):
    """Open diagonal-braced space-frame truss connecting p0 to p1."""
    a = Vector(p0)
    b = Vector(p1)
    diff = b - a
    if diff.length < 0.2:
        return
    fwd = diff.normalized()
    up_ref = Vector((0, 1, 0)) if abs(fwd.y) < 0.92 else Vector((1, 0, 0))
    side = fwd.cross(up_ref).normalized()
    up = side.cross(fwd).normalized()
    hw = float(width) * 0.5
    hh = float(height) * 0.5
    corners = [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
    for ci, (sx, sy) in enumerate(corners):
        off = side * sx + up * sy
        strut(parts, f'{name}-ch{ci}', a + off, b + off, chord_t, mat, color, role, sides=4)
    n_bays = max(1, int(bays)) if detail >= 2 else max(1, int(bays) // 2)
    brace_t = chord_t * 0.70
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
                strut(parts, f'{name}-d{i}a', pts[0], pts2[3], brace_t * 0.82, mat, color, role, sides=4)
                strut(parts, f'{name}-d{i}b', pts[1], pts2[2], brace_t * 0.82, mat, color, role, sides=4)
            else:
                strut(parts, f'{name}-d{i}a', pts[3], pts2[0], brace_t * 0.82, mat, color, role, sides=4)
                strut(parts, f'{name}-d{i}b', pts[2], pts2[1], brace_t * 0.82, mat, color, role, sides=4)


def truss_tower(parts, name, base_loc, height, base_w, top_w, bays, chord_t,
                mat, color=None, role='hull', detail=3):
    """Tapered vertical open lattice mast from base_loc up by height."""
    bx, by, bz = float(base_loc[0]), float(base_loc[1]), float(base_loc[2])
    h = max(0.5, float(height))
    n_bays = max(1, int(bays)) if detail >= 2 else max(1, int(bays) // 2)

    def _ring_pts(t):
        hw = (float(base_w) * (1.0 - t) + float(top_w) * t) * 0.5
        y = by + h * t
        return [
            (bx - hw, y, bz - hw),
            (bx + hw, y, bz - hw),
            (bx + hw, y, bz + hw),
            (bx - hw, y, bz + hw),
        ]

    bot = _ring_pts(0.0)
    top = _ring_pts(1.0)
    for c in range(4):
        strut(parts, f'{name}-leg{c}', bot[c], top[c], chord_t, mat, color, role, sides=4)

    brace_t = chord_t * 0.68
    for i in range(n_bays + 1):
        pts = _ring_pts(i / float(n_bays))
        for j in range(4):
            strut(parts, f'{name}-g{i}-{j}', pts[j], pts[(j + 1) % 4], brace_t, mat, color, role, sides=4)
        if detail >= 2 and i < n_bays:
            pts2 = _ring_pts((i + 1) / float(n_bays))
            for j in range(4):
                j2 = (j + 1) % 4
                if (i + j) % 2 == 0:
                    strut(parts, f'{name}-x{i}-{j}', pts[j], pts2[j2], brace_t * 0.80, mat, color, role, sides=4)
                else:
                    strut(parts, f'{name}-x{i}-{j}', pts[j2], pts2[j], brace_t * 0.80, mat, color, role, sides=4)


def rib_collar(parts, name, loc, radius, radial_w, height_h, rib_count, mat,
               color=None, rib_color=None, role='hull', rot_y=0.0, detail=3):
    """Chamfered collar ring reinforced with evenly spaced radial ribs."""
    ring_tube(
        parts, f'{name}-ring', loc, radius, radial_w, height_h, mat,
        color=color, role=role, segs=max(12, int(rib_count) * 2),
        bevel=min(radial_w, height_h) * 0.22, rot_y=rot_y,
    )
    if detail >= 2 and rib_count > 0:
        bx, by, bz = loc
        rc = rib_color or weather_hex(color or '#7A8088', -1)
        for i in range(int(rib_count)):
            th = rot_y + math.tau * (i / float(rib_count))
            rx = bx + radius * math.cos(th)
            rz = bz + radius * math.sin(th)
            box(
                parts, f'{name}-rib{i}', (rx, by, rz),
                (radial_w * 1.45, height_h * 1.28, max(0.14, radial_w * 0.36)),
                mat, color=rc, role='trim', bevel=0.03, segments=1, rot_y=-th,
            )


def dome(parts, name, loc, radius, height, mat, color=None, role='hull',
         u_segs=18, v_rings=8, rot_y=0.0):
    """Hemispherical / vaulted dome sitting on y = loc[1]."""
    bm = bmesh.new()
    u_n = max(8, int(u_segs))
    v_n = max(4, int(v_rings))
    rings = []
    for iv in range(v_n):
        phi = (math.pi * 0.5) * (iv / float(v_n))
        rr = float(radius) * math.cos(phi)
        zz = float(height) * math.sin(phi)
        ring = []
        for iu in range(u_n):
            th = math.tau * (iu / float(u_n))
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
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


def fractured_spur(parts, name, loc, width, depth, length, mat, color,
                   seed, rot_y=0.0, rot_euler=None):
    """Downward continuation of a cut stone. The shoulder fits a carved seat;
    below it the fracture planes split at different heights and converge off axis.
    Coordinates are relative to the upper joint, in the same frame as carved_monolith.
    """
    rand = rng(seed)
    bm = bmesh.new()
    profile = [(-.67, -1), (.72, -1), (1, -.6), (1, .65),
               (.64, 1), (-.55, 1), (-1, .65), (-1, -.58)]
    w, d = width * .5, depth * .5
    dx, dz = rand() - .5, rand() - .5
    tip = bm.verts.new(bloc((dx * w, -length, dz * d)))
    shoulder, cleft = [], []
    for x, z in profile:
        shoulder.append(bm.verts.new(bloc((x * w, 0, z * d))))
        scale = .48 + .33 * rand()
        cleft.append(bm.verts.new(bloc((
            (x * scale + dx * .42) * w, -length * (.25 + .41 * rand()),
            (z * scale + dz * .42) * d,
        ))))
    bm.faces.new(shoulder)
    for i in range(len(profile)):
        bm.faces.new((shoulder[i - 1], shoulder[i], cleft[i]))
        bm.faces.new((shoulder[i - 1], cleft[i], cleft[i - 1]))
        bm.faces.new((cleft[i - 1], cleft[i], tip))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    obj = _make_mesh_obj(name, bm, loc, rot_euler if rot_euler is not None else brot_y(rot_y))
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color)


def crystal_shard(parts, name, loc, radius, height, mat, sides=6, color=None,
                  role='glaze', rot_y=0.0, rot_euler=None):
    """Faceted double-terminated crystal / wakeglass shard."""
    bm = bmesh.new()
    n = max(5, int(sides))
    hh = float(height) * 0.5
    shoulder_z = hh * 0.42
    r_mid = float(radius)
    top = bm.verts.new((0.0, 0.0, hh))
    bot = bm.verts.new((0.0, 0.0, -hh))
    r_up = []
    r_dn = []
    for i in range(n):
        th = math.tau * (i / float(n))
        r_up.append(bm.verts.new((r_mid * math.cos(th), r_mid * math.sin(th), shoulder_z)))
        r_dn.append(bm.verts.new((r_mid * 0.88 * math.cos(th + 0.15), r_mid * 0.88 * math.sin(th + 0.15), -shoulder_z)))
    for i in range(n):
        i2 = (i + 1) % n
        bm.faces.new((r_up[i], r_up[i2], top))
        bm.faces.new((r_dn[i], r_dn[i2], r_up[i2], r_up[i]))
        bm.faces.new((r_dn[i2], r_dn[i], bot))
    rot = rot_euler if rot_euler is not None else brot_y(rot_y)
    obj = _make_mesh_obj(name, bm, loc=loc, rot=rot)
    apply_box_uv(obj)
    return _tag(parts, obj, name, mat, color, role)


# ---------------------------------------------------------------------------
# Node Hierarchy Assembly
# ---------------------------------------------------------------------------

def join_parts(parts, name, parent, weighted_normals=False, smooth_angle_deg=38.0):
    """Join a bucket of parts into one clean mesh baked into parent-local space."""
    if not parts:
        return None
    if len(parts) == 1:
        merged = parts[0]
    else:
        bpy.ops.object.select_all(action='DESELECT')
        for part in parts:
            part.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        bpy.ops.object.join()
        merged = bpy.context.object
    merged.name = name

    parent_inv = parent.matrix_world.inverted()
    local_mat = parent_inv @ merged.matrix_world
    merged.data.transform(local_mat)
    merged.parent = parent
    merged.matrix_parent_inverse.identity()
    merged.matrix_basis.identity()

    if weighted_normals:
        apply_weighted_normals(merged, angle_deg=smooth_angle_deg)
    elif smooth_angle_deg is not None:
        bpy.ops.object.select_all(action='DESELECT')
        merged.select_set(True)
        bpy.context.view_layer.objects.active = merged
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(float(smooth_angle_deg)))
    return merged


def assemble_landmark(buckets, palette, meta=None):
    """Assemble bucketed parts into RIMWARD's canonical landmark GLB hierarchy.

    Returns (root_empty, merged_meshes).
    """
    meta = meta or {}
    root = make_empty('RIMWARD_LANDMARK_ROOT', (0.0, 0.0, 0.0))

    # Paint vertex colors before joining
    paint_landmark_parts(buckets.get('hull', []), palette, is_glow=False)
    paint_landmark_parts(buckets.get('emissive', []), palette, is_glow=True)
    paint_landmark_parts(buckets.get('glaze', []), palette, is_glow=True)
    paint_landmark_parts(buckets.get('field', []), palette, is_glow=True)
    paint_landmark_parts(buckets.get('spin_hull', []), palette, is_glow=False)
    paint_landmark_parts(buckets.get('spin_emissive', []), palette, is_glow=True)
    paint_landmark_parts(buckets.get('spin_glaze', []), palette, is_glow=True)
    paint_landmark_parts(buckets.get('spin_field', []), palette, is_glow=True)

    # Optional spin subassembly
    has_spin = any(
        len(buckets.get(k, [])) > 0
        for k in ('spin_hull', 'spin_emissive', 'spin_glaze', 'spin_field')
    )
    spin_group = None
    if has_spin:
        spin_origin = meta.get('spin_origin', (0.0, 0.0, 0.0))
        spin_group = make_empty('RIMWARD_SPIN_GROUP', spin_origin, parent=root)
        # Parts in spin_* buckets are authored in spin-local coords or world coords;
        # by default treat them as landmark-space unless meta['spin_local'] is True.
        if meta.get('spin_local', False):
            ox, oy, oz = bloc(spin_origin)
            for k in ('spin_hull', 'spin_emissive', 'spin_glaze', 'spin_field'):
                for obj in buckets.get(k, []):
                    obj.location.x += ox
                    obj.location.y += oy
                    obj.location.z += oz

    # Optional FX anchor empties
    for suffix, loc in (meta.get('fx_anchors') or {}).items():
        clean = str(suffix).upper().replace(' ', '_')
        anchor_name = clean if clean.startswith('RIMWARD_FX_ANCHOR_') else f'RIMWARD_FX_ANCHOR_{clean}'
        make_empty(anchor_name, loc, parent=root)

    use_wn = bool(meta.get('weighted_normals', True))
    smooth_deg = float(meta.get('smooth_angle_deg', 38.0))
    bpy.context.view_layer.update()

    merged = []
    merged.append(join_parts(
        buckets.get('hull', []), 'RIMWARD_HULL', root,
        weighted_normals=use_wn, smooth_angle_deg=smooth_deg,
    ))
    merged.append(join_parts(
        buckets.get('emissive', []), 'RIMWARD_EMISSIVE', root,
        weighted_normals=False, smooth_angle_deg=smooth_deg,
    ))
    merged.append(join_parts(
        buckets.get('glaze', []), 'RIMWARD_GLAZE', root,
        weighted_normals=False, smooth_angle_deg=smooth_deg,
    ))
    merged.append(join_parts(
        buckets.get('field', []), 'RIMWARD_FIELD', root,
        weighted_normals=False, smooth_angle_deg=None,
    ))

    if spin_group is not None:
        merged.append(join_parts(
            buckets.get('spin_hull', []), 'RIMWARD_SPIN_HULL', spin_group,
            weighted_normals=use_wn, smooth_angle_deg=smooth_deg,
        ))
        merged.append(join_parts(
            buckets.get('spin_emissive', []), 'RIMWARD_SPIN_EMISSIVE', spin_group,
            weighted_normals=False, smooth_angle_deg=smooth_deg,
        ))
        merged.append(join_parts(
            buckets.get('spin_glaze', []), 'RIMWARD_SPIN_GLAZE', spin_group,
            weighted_normals=False, smooth_angle_deg=smooth_deg,
        ))
        merged.append(join_parts(
            buckets.get('spin_field', []), 'RIMWARD_SPIN_FIELD', spin_group,
            weighted_normals=False, smooth_angle_deg=None,
        ))

    return root, [m for m in merged if m is not None]
