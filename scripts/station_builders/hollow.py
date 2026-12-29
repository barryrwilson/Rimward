"""Hollow Reach / Hush / Verge orbital mega-station — Shattered 1.2 km Diagonal Leviathan Megaship Spine & Keeper Boneyard.

Aesthetic harmony: scripts/ship_skins/hollow.py + eerie deep-rim vigil charter
  - Ancient weathered charcoal-violet hull: #352E3E / #4B4157
  - Dusk-mauve armor ribs & wrap shrouds:   #7C6C8E / #625474
  - Desaturated cold slate-blue dishes:     #5B6A7C / #424F60
  - Deep shadowed shutter & rib recesses:   #1B1722
  - Lonely keeper lanterns (amber/lavender): #D8A464 / #BCA4D2 / #8E76A8
  - Shrouded dusk-violet louver glass:      #504262

Bespoke Archetype — Haunting Diagonal Linear Megastructure (zero full rings, zero -X/+Z/-Z arms, zero canyon box):
  1. Colossal Gently-Curving Broken Leviathan Spinal Keel stretching diagonally from (-74, -14, -44)
     through (0, 0, 0) into the forward shattered engine throat at (+21, +7, +27): heavy weathered
     charcoal-violet twin-box spinal girders with exposed conduit ribs, interior torn cross-decks
     & subdivided <= 2.5u on lod0 for 100% single connected voxel mass!
  2. 16 Towering Curved Dark-Iron Leviathan Hull Ribs sweeping unevenly off the diagonal spine
     (r = 16..26, alternating whole catenary arches and jaggedly snapped mid-curve ribs) bridged by
     discontinuous broken hull-stringer beams & tattered weathered dusk-mauve armor wrap shrouds.
  3. 4 Clustered Keeper Watch-Bunkers & Listening Outposts lashed along the broken backbone:
     - Central sealed octagonal Vigil Keep & Gaunt Tapered Lighthouse Spire (y = +48.2, beacon 49.0)
     - Aft-port Deep-Rim Passive Listening Array (-56, -11, -37) bristling with 4 huge concave
       parabolic desaturated slate-blue listening dish ears & tripod feed horns
     - Forward-port Shattered Engine Bell Hulk (+22, +8, +29) — true hollow flaring dead thruster
       bell with cracked interior stator vanes & sweeping cold-sink radiator fins
     - Ventral Armored Cold-Sink Radiator Blade Spine descending to y = -38.5
  4. +X Docking Approach — Haunting Half-Stripped Skeletal Ribcage Berth (ZERO boxy walls!):
     5 uneven, jaggedly weathered dark-iron hull ribs arching asymmetrically HIGH over the +X
     landing cradle (underside strictly y >= +9.2, varied broken tips), hung with lonely glowing
     amber & lavender keeper-lanterns, leading to a stark dark-iron Landing Berth Frame at
     (45.6, -5.1, 0.0).
  5. Rotating Incomplete Broken Wreckage Arc (RIMWARD_RING_GROUP at ring_y = +24.0, r = 46.0,
     local y in [-4.0, +6.0]): ONLY a 210-degree jagged snapped arc of torn iron girders,
     open X-truss webbing, battered dusk-mauve hull shreds & a lonely drifting beacon overhead!
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

HULL_CHAR  = '#352E3E'
HULL_MAIN  = '#4B4157'
MAUVE_WRAP = '#7C6C8E'
MAUVE_DIM  = '#625474'
DISH_BLUE  = '#5B6A7C'
DISH_DARK  = '#424F60'
RECESS     = '#1B1722'
AMBER_KPR  = '#D8A464'
AMBER_DIM  = '#AD7D46'
LAV_KPR    = '#BCA4D2'
LAV_DIM    = '#8E76A8'
GLAZE_DUSK = '#504262'


# ---------------------------------------------------------------------------
# Subdivided structural helpers (guarantee 100% 4u voxel connectedness on lod0)
# ---------------------------------------------------------------------------

def _seg_box(parts, name, loc, size, mat, color=None, role='hull',
             bevel=0.0, rot_y=0.0, rot_euler=None, max_step=2.5, detail=3):
    """Architectural box subdivided along long axes on lod0 for 100% 4u voxel mass."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    if detail < 3 or max(sx, sy, sz) <= max_step * 1.15:
        return sk.box(parts, name, loc, size, mat, color=color, role=role,
                      bevel=bevel if detail >= 2 else 0.0, segments=1,
                      rot_y=rot_y, rot_euler=rot_euler)
    nx = max(1, int(math.ceil(sx / max_step)))
    ny = max(1, int(math.ceil(sz / max_step)))
    nz = max(1, int(math.ceil(sy / max_step)))
    bm = bmesh.new()
    verts = {}

    def v(ix, iy, iz):
        key = (ix, iy, iz)
        pt = verts.get(key)
        if pt is None:
            x = -0.5 * sx + sx * (ix / float(nx))
            y = -0.5 * sz + sz * (iy / float(ny))
            z = -0.5 * sy + sy * (iz / float(nz))
            pt = bm.verts.new((x, y, z))
            verts[key] = pt
        return pt

    for ix in range(nx):
        for iy in range(ny):
            bm.faces.new((v(ix, iy, 0), v(ix, iy + 1, 0), v(ix + 1, iy + 1, 0), v(ix + 1, iy, 0)))
            bm.faces.new((v(ix, iy, nz), v(ix + 1, iy, nz), v(ix + 1, iy + 1, nz), v(ix, iy + 1, nz)))
    for ix in range(nx):
        for iz in range(nz):
            bm.faces.new((v(ix, 0, iz), v(ix + 1, 0, iz), v(ix + 1, 0, iz + 1), v(ix, 0, iz + 1)))
            bm.faces.new((v(ix, ny, iz), v(ix, ny, iz + 1), v(ix + 1, ny, iz + 1), v(ix + 1, ny, iz)))
    for iy in range(ny):
        for iz in range(nz):
            bm.faces.new((v(0, iy, iz), v(0, iy, iz + 1), v(0, iy + 1, iz + 1), v(0, iy + 1, iz)))
            bm.faces.new((v(nx, iy, iz), v(nx, iy + 1, iz), v(nx, iy + 1, iz + 1), v(nx, iy, iz + 1)))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rot = rot_euler if rot_euler is not None else sk.brot_y(rot_y)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=rot)
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _seg_strut(parts, name, p0, p1, thickness, mat, color=None, role='hull',
               sides=6, max_step=2.4, detail=3):
    """Watertight structural beam/girder subdivided along its span on lod0."""
    a = Vector(sk.bloc(p0))
    b = Vector(sk.bloc(p1))
    diff = b - a
    length = diff.length
    if length < 1e-4:
        return None
    if detail < 3 or length <= max_step * 1.15:
        return sk.strut(parts, name, p0, p1, thickness, mat, color=color, role=role,
                        sides=max(4, sides if detail >= 2 else 4))
    n_segs = max(2, int(math.ceil(length / max_step)))
    n_sides = max(4, int(sides))
    tang = diff.normalized()
    ref = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
    u = tang.cross(ref).normalized()
    w = tang.cross(u).normalized()
    r = float(thickness) * 0.5
    bm = bmesh.new()
    rings = []
    for i in range(n_segs + 1):
        pt = a.lerp(b, i / float(n_segs))
        ring = []
        for s in range(n_sides):
            ang = (2.0 * math.pi * s) / float(n_sides)
            ring.append(bm.verts.new(pt + u * (math.cos(ang) * r) + w * (math.sin(ang) * r)))
        rings.append(ring)
    for i in range(n_segs):
        ra, rb = rings[i], rings[i + 1]
        for s in range(n_sides):
            s2 = (s + 1) % n_sides
            bm.faces.new((ra[s], ra[s2], rb[s2], rb[s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _swept_beam_polyline(parts, name, pts_station, width, height, mat, color=None,
                         role='hull', detail=3):
    """Sweep a continuous watertight rectangular girder along a 3D station-space polyline."""
    if len(pts_station) < 2:
        return None
    pts = [Vector(p) for p in pts_station]
    if detail >= 2:
        step = 2.4 if detail >= 3 else 4.2
        dense = [pts[0]]
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            d = (b - a).length
            n = max(1, int(math.ceil(d / step)))
            for k in range(1, n + 1):
                dense.append(a.lerp(b, k / float(n)))
        pts = dense

    bm = bmesh.new()
    hw, hh = float(width) * 0.5, float(height) * 0.5
    rings = []
    n_pts = len(pts)
    for i, p in enumerate(pts):
        if i == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif i == n_pts - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[i + 1] - pts[i - 1]).normalized()
        if tang.length < 1e-5:
            tang = Vector((1, 0, 0))
        ref = Vector((0, 1, 0)) if abs(tang.y) < 0.90 else Vector((1, 0, 0))
        right = tang.cross(ref).normalized()
        up = right.cross(tang).normalized()
        ring = []
        for (sx, sy) in ((-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)):
            sp = p + right * sx + up * sy
            ring.append(bm.verts.new(sk.bloc((sp.x, sp.y, sp.z))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(4):
            j2 = (j + 1) % 4
            bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _shroud_ribbon(parts, name, strip_a, strip_b, thickness, mat, color=MAUVE_WRAP, role='hull'):
    """Weathered curved armor wrap plate bridging two parallel station-space rib curves."""
    n = min(len(strip_a), len(strip_b))
    if n < 2:
        return None
    bm = bmesh.new()
    top_a, top_b, bot_a, bot_b = [], [], [], []
    half_t = float(thickness) * 0.5
    for i in range(n):
        pa = Vector(strip_a[i])
        pb = Vector(strip_b[i])
        ab = pb - pa
        ta = (Vector(strip_a[i + 1]) - pa) if i < n - 1 else (pa - Vector(strip_a[i - 1]))
        nrm = ab.cross(ta)
        nrm = Vector((0, 1, 0)) if nrm.length < 1e-5 else nrm.normalized()
        top_a.append(bm.verts.new(sk.bloc(pa + nrm * half_t)))
        top_b.append(bm.verts.new(sk.bloc(pb + nrm * half_t)))
        bot_a.append(bm.verts.new(sk.bloc(pa - nrm * half_t)))
        bot_b.append(bm.verts.new(sk.bloc(pb - nrm * half_t)))
    for i in range(n - 1):
        bm.faces.new((top_a[i], top_b[i], top_b[i + 1], top_a[i + 1]))
        bm.faces.new((bot_a[i], bot_a[i + 1], bot_b[i + 1], bot_b[i]))
        bm.faces.new((top_a[i], top_a[i + 1], bot_a[i + 1], bot_a[i]))
        bm.faces.new((top_b[i], bot_b[i], bot_b[i + 1], top_b[i + 1]))
    bm.faces.new((top_a[0], bot_a[0], bot_b[0], top_b[0]))
    bm.faces.new((top_a[-1], top_b[-1], bot_b[-1], bot_a[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _revolved_shell(parts, name, center_st, axis_st, profile_rz, segs, mat, color, role='hull'):
    """Build a watertight revolved shell (hollow engine bell, concave parabolic dish) oriented along axis_st."""
    bm = bmesh.new()
    n = max(8, int(segs))
    m = len(profile_rz)
    rings = []
    for i in range(n):
        th = (2.0 * math.pi) * (i / float(n))
        c, s = math.cos(th), math.sin(th)
        rings.append([bm.verts.new((r * c, r * s, z)) for (r, z) in profile_rz])
    for i in range(n):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    dir_b = Vector(sk.bloc((axis_st.x, axis_st.y, axis_st.z))).normalized()
    quat = Vector((0, 0, 1)).rotation_difference(dir_b)
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = sk.bloc((center_st.x, center_st.y, center_st.z))
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = quat
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


# ---------------------------------------------------------------------------
# Diagonal Leviathan spine curve & safety guards
# ---------------------------------------------------------------------------

_SPINE_A = Vector((-74.0, -14.0, -44.0))
_SPINE_M = Vector(( -6.08, -5.52, -23.44))
_SPINE_C = Vector(( 28.0,  10.0,  38.0))


def _spine_pos(t):
    u = 1.0 - t
    return _SPINE_A * (u * u) + _SPINE_M * (2.0 * u * t) + _SPINE_C * (t * t)


def _spine_tan(t):
    u = 1.0 - t
    v = (_SPINE_M - _SPINE_A) * (2.0 * u) + (_SPINE_C - _SPINE_M) * (2.0 * t)
    return v.normalized()


def _spine_frame(t):
    pos = _spine_pos(t)
    tang = _spine_tan(t)
    right = tang.cross(Vector((0.0, 1.0, 0.0))).normalized()
    up = right.cross(tang).normalized()
    return pos, tang, right, up


def _in_forbidden_corridor(p):
    return (p.x >= 32.0) and (abs(p.z) < 10.2) and (-5.2 < p.y < 8.2)


def _in_envelope(p):
    return (abs(p.x) <= 79.5) and (abs(p.z) <= 79.5) and (-43.5 <= p.y <= 47.5)


def _keeper_lantern(hull, glow, mats, name, loc, scale=1.0, warm=True, detail=3):
    """Lonely dark-iron caged keeper-vigil lantern with continuous cage bars linking base & cap on ALL LODs."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    s = float(scale)
    sk.prism(hull, f'{name}-cap', (cx, cy + 0.58 * s, cz), 0.80 * s, 0.36 * s, 0.50 * s, 6, hmat, color=HULL_CHAR)
    sk.prism(hull, f'{name}-base', (cx, cy - 0.58 * s, cz), 0.36 * s, 0.78 * s, 0.44 * s, 6, hmat, color=HULL_CHAR)
    # Always build vertical cage bars bridging base into cap across every scale and LOD (zero detached caps!)
    n_bars = 4 if detail >= 2 else 3
    for bi in range(n_bars):
        th = (2.0 * math.pi / float(n_bars)) * bi + 0.4
        r_bar = 0.56 * s
        _seg_strut(hull, f'{name}-bar-{bi}',
                   (cx + math.cos(th) * r_bar, cy - 0.65 * s, cz + math.sin(th) * r_bar),
                   (cx + math.cos(th) * r_bar, cy + 0.65 * s, cz + math.sin(th) * r_bar),
                   max(0.14, 0.16 * s), hmat, color=DISH_DARK, sides=4, detail=detail)
    sk.prism(glow, f'{name}-ember', (cx, cy, cz), 0.48 * s, 0.48 * s, 1.05 * s,
             6, gmat, color=AMBER_KPR if warm else LAV_KPR, role='emissive')


def _listening_dish(hull, glow, mats, name, base_loc, yaw_rad, pitch_rad, radius,
                    arm_len=9.0, detail=3):
    """Huge concave parabolic desaturated slate-blue deep-rim listening dish ear with tripod feed horn."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    cy, sy = math.cos(yaw_rad), math.sin(yaw_rad)
    cp, sp = math.cos(pitch_rad), math.sin(pitch_rad)
    axis = Vector((cy * cp, sp, sy * cp)).normalized()
    arm_end = Vector((bx, by, bz)) + axis * arm_len
    # Clamp arm_end cleanly inside envelope
    if not _in_envelope(arm_end + axis * (radius * 0.6)):
        arm_end = Vector((bx, by, bz)) + axis * (arm_len * 0.55)
    _seg_strut(hull, f'{name}-boom', (bx, by, bz), arm_end, 1.85, hmat,
               color=HULL_CHAR, sides=6, detail=detail)
    mid_b = (Vector((bx, by, bz)) + arm_end) * 0.5
    sk.box(hull, f'{name}-shroud', (mid_b.x, mid_b.y, mid_b.z),
           (5.0, 2.3, 2.5), hmat, color=MAUVE_DIM, bevel=0.12 if detail >= 2 else 0.0, rot_y=-yaw_rad)

    # True concave parabolic revolved bowl shell!
    r = float(radius)
    segs = 20 if detail >= 3 else (14 if detail == 2 else 8)
    # Cross-section profile (radius, axial_z) forming hollow concave dish bowl
    prof_bowl = [
        (0.5, 0.0),
        (r * 0.45, 0.35),
        (r * 0.82, 1.45),
        (r * 1.00, 2.75),
        (r * 0.94, 2.95),
        (r * 0.76, 1.95),
        (r * 0.38, 0.95),
        (0.5, 0.72),
    ]
    _revolved_shell(hull, f'{name}-dish', arm_end, axis, prof_bowl, segs, hmat, DISH_BLUE)
    # Dark outer structural back-hub ring
    prof_back = [(0.6, -0.8), (r * 0.52, -0.5), (r * 0.48, 0.35), (0.6, 0.1)]
    _revolved_shell(hull, f'{name}-hub', arm_end, axis, prof_back, max(8, segs // 2), hmat, DISH_DARK)

    # Tripod feed-horn struts & central receiver mast rooted deep into boom/hub on ALL LODs!
    tip = arm_end + axis * (r * 0.92)
    _seg_strut(hull, f'{name}-horn', arm_end - axis * 0.8, tip, 0.62, hmat, color=MAUVE_WRAP, sides=5, detail=detail)
    ref = Vector((0, 1, 0)) if abs(axis.y) < 0.9 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    w = axis.cross(u).normalized()
    for ti in range(3):
        ang = (2.0 * math.pi) * (ti / 3.0)
        rim_pt = arm_end + axis * 2.4 + (u * math.cos(ang) + w * math.sin(ang)) * (r * 0.86)
        _seg_strut(hull, f'{name}-trip-{ti}', rim_pt, tip, 0.34, hmat, color=HULL_CHAR, sides=4, detail=detail)
    sk.box(glow, f'{name}-pip', (tip.x, tip.y, tip.z), (0.68, 0.68, 0.68), gmat, color=LAV_KPR, role='emissive')


def _engine_bell_hulk(hull, glow, mats, center, tang, detail=3):
    """True hollow flaring shattered dead leviathan engine bell with interior stator vanes & radiator fins."""
    hmat, gmat = mats['hull'], mats['emissive']
    segs = 26 if detail >= 3 else (18 if detail == 2 else 10)

    # Outer & inner wall profile for a TRUE HOLLOW dead engine thruster bell (nothing pokes through mouth!)
    # Axial z runs from -5.5 (throat attached to spine) to +12.5 (open flared bell mouth)
    bell_prof = [
        ( 4.2, -5.8),   # Throat outer rear
        ( 8.2, -3.5),   # Chamber shoulder
        ( 7.2,  0.5),   # Nozzle waist
        ( 9.8,  5.5),   # Flaring bell mid
        (12.8, 12.0),   # Outer mouth lip
        (12.2, 12.6),   # Lip rim
        (11.4, 11.8),   # Inner bell mouth
        ( 8.4,  5.4),   # Inner bell mid
        ( 5.6,  0.6),   # Inner throat wall
        ( 1.2, -3.0),   # Deep dark reactor recess floor
        ( 1.2, -5.8),   # Solid backseal inside throat
    ]
    _revolved_shell(hull, 'eng-hollow-bell', center, tang, bell_prof, segs, hmat, HULL_CHAR)
    # Exterior armor reinforcement bands around dead engine bell
    for bi, (bz, br, bcol) in enumerate(((-2.5, 8.6, MAUVE_DIM), (2.2, 8.4, HULL_MAIN), (7.8, 11.2, DISH_DARK))):
        band_prof = [(br - 0.5, bz - 0.85), (br + 0.55, bz - 0.75), (br + 0.55, bz + 0.75), (br - 0.5, bz + 0.85)]
        _revolved_shell(hull, f'eng-band-{bi}', center, tang, band_prof, segs, hmat, bcol)

    # Faint eerie dead-reactor lavender core ring tucked DEEP inside the hollow nozzle throat!
    ember_prof = [(2.6, -2.4), (4.6, -2.4), (4.6, -1.6), (2.6, -1.6)]
    _revolved_shell(glow, 'eng-core-ember', center, tang, ember_prof, 14 if detail >= 2 else 8,
                    gmat, LAV_DIM, role='emissive')

    # 8 Cracked Radial Interior Exhaust Baffle Vanes + 6 Sweeping Exterior Cold-Sink Radiator Fins!
    right = tang.cross(Vector((0.0, 1.0, 0.0))).normalized()
    up = right.cross(tang).normalized()
    if detail >= 2:
        for vi in range(8):
            ang = (2.0 * math.pi) * (vi / 8.0)
            rad_d = right * math.cos(ang) + up * math.sin(ang)
            v_len = 8.6 if vi % 3 != 0 else 5.2   # Some vanes snapped shorter for shattered look!
            p0 = center + tang * (-1.5) + rad_d * 2.8
            p1 = center + tang * (v_len) + rad_d * (6.2 + v_len * 0.44)
            _seg_strut(hull, f'eng-vane-{vi}', p0, p1, 0.65, hmat, color=RECESS if vi % 2 == 0 else HULL_MAIN,
                       sides=4, detail=detail)

    for fi in range(6):
        ang = (2.0 * math.pi) * (fi / 6.0) + 0.35
        rad_dir = right * math.cos(ang) + up * math.sin(ang)
        p_in0 = center + tang * (-4.5) + rad_dir * 6.8
        p_in1 = center + tang * (9.5) + rad_dir * 10.8
        p_out0 = center + tang * (-2.0) + rad_dir * 16.5
        p_out1 = center + tang * (11.2) + rad_dir * 18.2
        if not (_in_envelope(p_out0) and _in_envelope(p_out1)):
            p_out0 = center + tang * (-2.0) + rad_dir * 13.5
            p_out1 = center + tang * (10.2) + rad_dir * 14.5
        _shroud_ribbon(hull, f'eng-radfin-{fi}', [p_in0, p_in1], [p_out0, p_out1],
                       0.95, hmat, color=DISH_DARK if fi % 2 == 0 else DISH_BLUE)
        _seg_strut(hull, f'eng-finrib-{fi}', p_in0, p_out0, 1.1, hmat, color=HULL_CHAR, sides=5, detail=detail)


def _broken_wreckage_arc(rhull, rglow, mats, ring_r, detail=3):
    """210-degree JAGGED SNAPPED WRECKAGE ARC (NOT a full circle!) with open X-truss webbing."""
    hmat, gmat = mats['hull'], mats['emissive']
    sk.ring_tube(rhull, 'arc-hub', (0.0, 0.0, 0.0), 4.6, 2.2, 3.4, hmat, color=HULL_CHAR, segs=16)
    sk.ring_tube(rhull, 'arc-hub-mauve', (0.0, 1.6, 0.0), 4.8, 1.4, 0.7, hmat, color=MAUVE_DIM, segs=16)

    ang0 = math.radians(-25.0)
    ang1 = math.radians(185.0)
    n_arc = 42 if detail >= 3 else (28 if detail == 2 else 14)

    pts_hi, pts_lo, pts_out = [], [], []
    for i in range(n_arc + 1):
        frac = i / float(n_arc)
        th = ang0 + (ang1 - ang0) * frac
        warp_y = math.sin(frac * math.pi * 2.5) * 1.4
        warp_r = ring_r + math.cos(frac * math.pi * 3.0) * 1.1
        c, s = math.cos(th), math.sin(th)
        pts_hi.append(Vector((c * warp_r, 2.2 + warp_y, s * warp_r)))
        pts_lo.append(Vector((c * (warp_r - 1.4), -1.8 + warp_y, s * (warp_r - 1.4))))
        pts_out.append(Vector((c * (warp_r + 2.5), 0.2 + warp_y, s * (warp_r + 2.5))))

    _swept_beam_polyline(rhull, 'arc-girder-hi', pts_hi, 1.9, 1.5, hmat, color=HULL_CHAR, detail=detail)
    _swept_beam_polyline(rhull, 'arc-girder-lo', pts_lo, 2.1, 1.6, hmat, color=HULL_MAIN, detail=detail)
    i_s, i_e = int(n_arc * 0.12), int(n_arc * 0.84)
    _swept_beam_polyline(rhull, 'arc-girder-out', pts_out[i_s:i_e], 1.25, 1.15, hmat, color=DISH_DARK, detail=detail)

    # Open diagonal X-truss webbing + outrigger struts locking arc-girder-out solidly across ALL LODs!
    step = 2 if detail >= 2 else 3
    for i in range(0, n_arc + 1, step):
        _seg_strut(rhull, f'arc-frame-{i}', pts_hi[i], pts_lo[i], 0.95, hmat, color=HULL_CHAR, sides=4, detail=detail)
        if i_s <= i < i_e:
            _seg_strut(rhull, f'arc-out-hi-{i}', pts_hi[i], pts_out[i], 0.72, hmat, color=HULL_CHAR, sides=4, detail=detail)
            _seg_strut(rhull, f'arc-out-lo-{i}', pts_lo[i], pts_out[i], 0.72, hmat, color=DISH_DARK, sides=4, detail=detail)
        if detail >= 2 and i + step <= n_arc:
            _seg_strut(rhull, f'arc-xbr-{i}', pts_hi[i], pts_lo[i + step], 0.58, hmat,
                       color=DISH_DARK if (i // step) % 2 == 0 else HULL_MAIN, sides=4, detail=detail)
        if i % 4 == 0 and i + 2 <= n_arc:
            _shroud_ribbon(rhull, f'arc-shred-{i}', pts_hi[i:i + 3], pts_lo[i:i + 3], 0.72,
                           hmat, color=MAUVE_WRAP if (i // 4) % 2 == 0 else MAUVE_DIM)
        if i % 6 == 3:
            frac = i / float(n_arc)
            th = ang0 + (ang1 - ang0) * frac
            p_mid = (pts_hi[i] + pts_lo[i]) * 0.5
            sk.box(rhull, f'arc-husk-{i}', (p_mid.x, p_mid.y + 0.6, p_mid.z), (4.6, 3.8, 7.8),
                   hmat, color=DISH_BLUE if i % 12 == 3 else HULL_MAIN,
                   bevel=0.14 if detail >= 2 else 0.0, rot_y=-th)
            sk.box(rglow, f'arc-husk-lit-{i}', (p_mid.x, p_mid.y - 1.4, p_mid.z), (1.4, 0.25, 3.6),
                   gmat, color=LAV_DIM if i % 12 == 3 else AMBER_DIM, role='emissive', rot_y=-th)
    # Guarantee BOTH ends of arc-girder-out are braced even on coarse LOD2 step cadence
    for end_i in (i_s, i_e - 1):
        _seg_strut(rhull, f'arc-out-end-hi-{end_i}', pts_hi[end_i], pts_out[end_i], 0.78, hmat, color=HULL_CHAR, sides=4, detail=detail)
        _seg_strut(rhull, f'arc-out-end-lo-{end_i}', pts_lo[end_i], pts_out[end_i], 0.78, hmat, color=DISH_DARK, sides=4, detail=detail)

    # Jagged sheared-off bent girder splinters at BOTH fracture ends (-25 deg and +185 deg)!
    for end_tag, idx, sgn in (('lead', 0, -1.0), ('trail', n_arc, 1.0)):
        th = ang0 if idx == 0 else ang1
        tang = Vector((-math.sin(th) * sgn, 0.0, math.cos(th) * sgn))
        rad = Vector((math.cos(th), 0.0, math.sin(th)))
        p_hi = pts_hi[idx]
        p_lo = pts_lo[idx]
        _seg_strut(rhull, f'arc-snap-a-{end_tag}', p_hi,
                   p_hi + tang * 7.0 + rad * 2.4 + Vector((0, 2.4, 0)), 0.85, hmat, color=MAUVE_DIM, sides=4, detail=detail)
        _seg_strut(rhull, f'arc-snap-b-{end_tag}', p_lo,
                   p_lo + tang * 5.6 - rad * 2.6 + Vector((0, -1.8, 0)), 0.78, hmat, color=HULL_CHAR, sides=4, detail=detail)
        _seg_strut(rhull, f'arc-snap-c-{end_tag}', (p_hi + p_lo) * 0.5,
                   (p_hi + p_lo) * 0.5 + tang * 4.2 + rad * 3.8, 0.65, hmat, color=DISH_DARK, sides=4, detail=detail)

    # Lonely eerie drifting keeper-beacon mounted near the lead fracture tip!
    p_b = pts_hi[2] + Vector((0.0, 2.4, 0.0))
    _seg_strut(rhull, 'arc-beacon-post', pts_hi[2], p_b, 0.65, hmat, color=HULL_CHAR, sides=5, detail=detail)
    _keeper_lantern(rhull, rglow, mats, 'arc-drift-beacon', (p_b.x, p_b.y + 0.6, p_b.z),
                    scale=1.95, warm=True, detail=detail)

    # 3 Gaunt Weathered Spoke-Tethers linking the 210-degree arc to the central spire bearing!
    for si, deg in enumerate((12.0, 82.0, 152.0)):
        th = math.radians(deg)
        c, s = math.cos(th), math.sin(th)
        sk.truss_span(rhull, f'arc-spoke-tr-{si}',
                      (c * 4.4, 0.0, s * 4.4), (c * (ring_r - 1.2), 0.0, s * (ring_r - 1.2)),
                      2.2, 2.4, 7 if detail >= 3 else (5 if detail == 2 else 3),
                      0.45, hmat, color=HULL_CHAR if si % 2 == 0 else DISH_DARK, detail=detail)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. COLOSSAL GENTLY-CURVING BROKEN LEVIATHAN SPINAL KEEL
    #    (-74, -14, -44) -> (0, 0, 0) -> (+19, +6.5, +24.5) [ends cleanly inside Engine Throat!]
    # =========================================================================
    t_end = 0.88
    n_sp = 36 if detail >= 3 else (26 if detail == 2 else 14)
    keel_hi, keel_lo, pipe_l, pipe_r = [], [], [], []
    for i in range(n_sp + 1):
        t = t_end * (i / float(n_sp))
        pos, tang, right, up = _spine_frame(t)
        keel_hi.append(pos + up * 2.8)
        keel_lo.append(pos - up * 2.8)
        pipe_l.append(pos - right * 4.2)
        pipe_r.append(pos + right * 4.2)

    _swept_beam_polyline(hull, 'spine-keel-hi', keel_hi, 5.2, 3.6, hmat, color=HULL_CHAR, detail=detail)
    _swept_beam_polyline(hull, 'spine-keel-lo', keel_lo, 5.8, 3.8, hmat, color=HULL_MAIN, detail=detail)
    _swept_beam_polyline(hull, 'spine-conduit-l', pipe_l, 1.8, 1.8, hmat, color=DISH_DARK, detail=detail)
    _swept_beam_polyline(hull, 'spine-conduit-r', pipe_r, 1.8, 1.8, hmat, color=MAUVE_DIM, detail=detail)

    # Transverse fractured bulkhead collars & torn interior cross-decks along the spine!
    for i in range(0, n_sp + 1, 2 if detail >= 2 else 3):
        t = t_end * (i / float(n_sp))
        pos, tang, right, up = _spine_frame(t)
        yaw = math.atan2(tang.z, tang.x)
        _seg_box(hull, f'spine-collar-{i}', (pos.x, pos.y, pos.z), (2.4, 8.6, 10.6),
                 hmat, color=MAUVE_DIM if i % 4 == 0 else HULL_CHAR, rot_y=-yaw, detail=detail)
        if detail >= 2 and i % 4 == 2:
            lp = pos - right * 5.4
            rp = pos + right * 5.4
            sk.box(glow, f'spine-lit-l-{i}', (lp.x, lp.y, lp.z), (1.8, 0.45, 0.25),
                   gmat, color=LAV_DIM if i % 8 == 2 else AMBER_DIM, role='emissive', rot_y=-yaw)
            sk.box(glow, f'spine-lit-r-{i}', (rp.x, rp.y, rp.z), (1.8, 0.45, 0.25),
                   gmat, color=AMBER_DIM if i % 8 == 2 else LAV_DIM, role='emissive', rot_y=-yaw)
        # Torn interior megaship cross-deck remnant platforms sticking out inside the ribcage!
        if detail >= 2 and i % 6 == 4 and 0.16 < t < 0.80:
            dk_p = pos - up * 4.5
            sk.box(hull, f'spine-tdeck-{i}', (dk_p.x, dk_p.y, dk_p.z), (6.5, 1.1, 18.0),
                   hmat, color=DISH_DARK if i % 12 == 4 else HULL_MAIN, rot_y=-yaw)

    # Aft Shattered Spinal Fracture Splinters at (-74, -14, -44)
    p0, t0, r0, u0 = _spine_frame(0.0)
    for si, (off, vec, thick, col) in enumerate((
        ( u0 * 2.8 - r0 * 2.2, -t0 * 7.5 + u0 * 2.5 - r0 * 1.4, 1.6, HULL_CHAR),
        (-u0 * 2.8 + r0 * 2.0, -t0 * 6.2 - u0 * 3.0 + r0 * 2.2, 1.5, MAUVE_DIM),
        ( r0 * 4.0,            -t0 * 5.0 + r0 * 3.8 + u0 * 1.0, 1.1, DISH_DARK),
        (-r0 * 4.0,            -t0 * 8.0 - r0 * 2.0 - u0 * 1.6, 1.2, HULL_MAIN),
    )):
        a = p0 + off
        b = a + vec
        if _in_envelope(b):
            _seg_strut(hull, f'aft-snap-{si}', a, b, thick, hmat, color=col, sides=5, detail=detail)

    # =========================================================================
    # 2. 16 TOWERING CURVED DARK-IRON LEVIATHAN HULL RIBS, BROKEN STRINGERS & MAUVE SHROUDS
    # =========================================================================
    r_gen = sk.rng(7711)
    rib_curves_port = {}
    rib_curves_stbd = {}

    for ri in range(16):
        t = 0.06 + 0.78 * (ri / 15.0)
        if 0.60 <= t <= 0.70:
            t = 0.58 if ri == 10 else 0.72
        pos, tang, right, up = _spine_frame(t)
        belly = math.sin(t * math.pi)
        r_lat = 15.8 + 10.5 * belly + (r_gen() - 0.5) * 3.5
        r_vert = 14.8 + 9.5 * belly + (r_gen() - 0.5) * 3.0

        for side_sign, store in ((-1.0, rib_curves_port), (1.0, rib_curves_stbd)):
            snap_roll = r_gen()
            if snap_roll < 0.30:
                ang_lo = math.radians(-82.0)
                ang_hi = math.radians(32.0 + r_gen() * 34.0)
                snapped_hi, snapped_lo = True, False
            elif snap_roll < 0.48:
                ang_lo = math.radians(-35.0 - r_gen() * 25.0)
                ang_hi = math.radians(88.0)
                snapped_hi, snapped_lo = False, True
            else:
                ang_lo = math.radians(-88.0)
                ang_hi = math.radians(88.0)
                snapped_hi, snapped_lo = False, False

            n_rpts = 11 if detail >= 3 else (8 if detail == 2 else 5)
            raw_pts = []
            for k in range(n_rpts + 1):
                a = ang_lo + (ang_hi - ang_lo) * (k / float(n_rpts))
                ca, sa = math.cos(a), math.sin(a)
                lat_d = 3.2 + r_lat * (0.20 + 0.80 * (ca ** 0.85))
                vert_d = r_vert * sa
                pt = pos + right * (side_sign * lat_d) + up * vert_d
                if _in_forbidden_corridor(pt) or not _in_envelope(pt):
                    break
                raw_pts.append(pt)

            if len(raw_pts) < 3:
                continue

            mid_idx = len(raw_pts) // 2
            _seg_strut(hull, f'rib-root-m-{ri}-{int(side_sign)}', pos, raw_pts[mid_idx],
                       1.85, hmat, color=HULL_CHAR, sides=6, detail=detail)
            if len(raw_pts) >= 5:
                _seg_strut(hull, f'rib-root-l-{ri}-{int(side_sign)}', pos - up * 2.5, raw_pts[1],
                           1.45, hmat, color=HULL_MAIN, sides=5, detail=detail)
                _seg_strut(hull, f'rib-root-h-{ri}-{int(side_sign)}', pos + up * 2.5, raw_pts[-2],
                           1.45, hmat, color=DISH_DARK, sides=5, detail=detail)

            rib_col = HULL_CHAR if ri % 3 != 0 else HULL_MAIN
            _swept_beam_polyline(hull, f'lev-rib-{ri}-{int(side_sign)}', raw_pts,
                                 1.60 if ri % 2 == 0 else 1.30, 2.1, hmat, color=rib_col, detail=detail)
            store[ri] = raw_pts

            if detail >= 2 and snapped_hi and len(raw_pts) >= 4:
                tip, prev = raw_pts[-1], raw_pts[-2]
                splinter = tip + (tip - prev).normalized() * 3.6 + tang * (1.8 * side_sign)
                if _in_envelope(splinter) and not _in_forbidden_corridor(splinter):
                    _seg_strut(hull, f'rib-snap-h-{ri}-{int(side_sign)}', tip, splinter,
                               0.80, hmat, color=MAUVE_DIM, sides=4, detail=detail)
            if detail >= 2 and snapped_lo and len(raw_pts) >= 4:
                tip, nxt = raw_pts[0], raw_pts[1]
                splinter = tip + (tip - nxt).normalized() * 3.4 - tang * (1.6 * side_sign)
                if _in_envelope(splinter) and not _in_forbidden_corridor(splinter):
                    _seg_strut(hull, f'rib-snap-l-{ri}-{int(side_sign)}', tip, splinter,
                               0.75, hmat, color=HULL_CHAR, sides=4, detail=detail)

    # Discontinuous Broken Longitudinal Hull-Stringer Beams linking runs of 3-5 ribs then snapping off!
    if detail >= 2:
        stringer_runs = [
            (rib_curves_port, (1, 2, 3, 4, 5), 0.50, HULL_CHAR),
            (rib_curves_port, (3, 4, 5, 6, 7), 0.78, DISH_DARK),
            (rib_curves_port, (9, 10, 11, 12, 13), 0.45, MAUVE_DIM),
            (rib_curves_stbd, (0, 1, 2, 3, 4), 0.55, HULL_MAIN),
            (rib_curves_stbd, (5, 6, 7, 8, 9), 0.72, HULL_CHAR),
            (rib_curves_stbd, (10, 11, 12, 13, 14), 0.38, DISH_DARK),
        ]
        for si, (store, indices, frac, col) in enumerate(stringer_runs):
            s_pts = []
            for ri in indices:
                rc = store.get(ri)
                if rc:
                    pt = rc[min(len(rc) - 1, max(0, int(len(rc) * frac)))]
                    if not _in_forbidden_corridor(pt) and _in_envelope(pt):
                        s_pts.append(pt)
            if len(s_pts) >= 2:
                _swept_beam_polyline(hull, f'lev-stringer-{si}', s_pts, 1.15, 1.35, hmat, color=col, detail=detail)

    # Tattered weathered dusk-mauve armor wrap shrouds draped asymmetrically across rib pairs!
    shroud_patches = [
        (rib_curves_port, 1, 2, 0.35, 0.85, MAUVE_WRAP),
        (rib_curves_port, 4, 5, 0.15, 0.72, MAUVE_DIM),
        (rib_curves_port, 7, 8, 0.40, 0.92, MAUVE_WRAP),
        (rib_curves_port, 11, 12, 0.25, 0.80, DISH_DARK),
        (rib_curves_stbd, 2, 3, 0.20, 0.78, MAUVE_DIM),
        (rib_curves_stbd, 5, 6, 0.42, 0.90, MAUVE_WRAP),
        (rib_curves_stbd, 8, 9, 0.15, 0.65, MAUVE_DIM),
        (rib_curves_stbd, 12, 13, 0.30, 0.82, MAUVE_WRAP),
    ]
    for idx, (store, r_a, r_b, f0, f1, scol) in enumerate(shroud_patches):
        pa, pb = store.get(r_a), store.get(r_b)
        if not pa or not pb:
            continue
        ia0, ia1 = int(len(pa) * f0), max(int(len(pa) * f1), int(len(pa) * f0) + 2)
        ib0, ib1 = int(len(pb) * f0), max(int(len(pb) * f1), int(len(pb) * f0) + 2)
        sa, sb = pa[ia0:min(len(pa), ia1)], pb[ib0:min(len(pb), ib1)]
        n_m = min(len(sa), len(sb))
        if n_m >= 2:
            _shroud_ribbon(hull, f'lev-shroud-{idx}', sa[:n_m], sb[:n_m], 0.95, hmat, color=scol)
            mid_pt = (sa[n_m // 2] + sb[n_m // 2]) * 0.5
            sk.box(glow, f'lev-shroud-lit-{idx}', (mid_pt.x, mid_pt.y, mid_pt.z),
                   (0.65, 1.4, 0.65), gmat, color=AMBER_DIM if idx % 2 == 0 else LAV_DIM, role='emissive')

    # =========================================================================
    # 3. FOUR CLUSTERED KEEPER WATCH-BUNKERS & LISTENING OUTPOSTS ON THE BACKBONE
    # =========================================================================

    # --- Outpost 1 (Core @ (0,0,0)): Central Sealed Octagonal Vigil Keep & Lighthouse Spire (y -> +48.2) ---
    sk.prism(hull, 'vigil-keep-base', (0.0, -0.5, 0.0), 12.8, 13.8, 10.2, 8, hmat,
             color=HULL_MAIN, bevel=0.30 if detail >= 2 else 0.0)
    sk.prism(hull, 'vigil-keep-upper', (0.0, 6.8, 0.0), 11.4, 8.8, 6.8, 8, hmat,
             color=HULL_CHAR, bevel=0.24 if detail >= 2 else 0.0)
    sk.prism(hull, 'vigil-keep-crown', (0.0, 11.8, 0.0), 8.2, 5.4, 4.4, 8, hmat,
             color=MAUVE_DIM, bevel=0.18 if detail >= 2 else 0.0)
    for i in range(8):
        th = (math.pi / 4.0) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.box(hull, f'keep-shroud-{i}', (cx * 13.0, 1.4 if i % 3 != 1 else 0.0, cz * 13.0),
               (2.2, 8.8 if i % 3 != 1 else 5.8, 6.4), hmat,
               color=MAUVE_WRAP if i % 2 == 0 else MAUVE_DIM,
               bevel=0.16 if detail >= 2 else 0.0, rot_y=-th)
        if i != 0:
            sk.box(hull, f'keep-shut-{i}', (cx * 13.9, 1.6, cz * 13.9), (0.6, 5.2, 2.8), hmat, color=RECESS, rot_y=-th)
            sk.box(glaze, f'keep-gz-{i}', (cx * 14.1, 1.6, cz * 14.1), (0.14, 4.0, 1.8), zmat, color=GLAZE_DUSK, rot_y=-th)
            sk.box(glow, f'keep-slit-{i}', (cx * 14.22, 1.6, cz * 14.22), (0.12, 2.0, 0.72),
                   gmat, color=AMBER_KPR if i % 2 == 0 else LAV_KPR, role='emissive', rot_y=-th)
            _seg_strut(hull, f'keep-rib-a-{i}', (cx * 9.6, -9.2, cz * 9.6), (cx * 15.0, 1.8, cz * 15.0),
                       1.45, hmat, color=HULL_CHAR, sides=6, detail=detail)
            _seg_strut(hull, f'keep-rib-b-{i}', (cx * 15.0, 1.8, cz * 15.0), (cx * 5.6, 13.8, cz * 5.6),
                       1.25, hmat, color=DISH_DARK if i % 2 == 0 else MAUVE_DIM, sides=6, detail=detail)

    # Gaunt Tapered Keeper Lighthouse Spire stabbing to y = +48.5!
    _seg_strut(hull, 'lh-spire-spine', (0.0, 11.5, 0.0), (0.0, 48.5, 0.0), 2.8, hmat, color=HULL_CHAR, sides=8, detail=detail)
    sk.prism(hull, 'lh-shaft-1', (0.0, 18.0, 0.0), 5.0, 3.5, 11.0, 8, hmat, color=HULL_MAIN, bevel=0.16 if detail >= 2 else 0.0)
    sk.prism(hull, 'lh-shaft-2', (0.0, 29.0, 0.0), 3.3, 2.0, 12.0, 8, hmat, color=HULL_CHAR, bevel=0.12 if detail >= 2 else 0.0)
    for sy, sr, sc in ((16.5, 4.8, MAUVE_WRAP), (24.0, 4.2, DISH_DARK), (32.5, 3.0, DISH_BLUE), (39.5, 2.2, MAUVE_DIM)):
        sk.prism(hull, f'lh-col-{int(sy)}', (0.0, sy, 0.0), sr, sr * 0.92, 1.25, 8, hmat, color=sc)
    sk.window_band_radial(glow, 'lh-slits', 20.5, 3.62, 8, 0.75, 0.50, 0.48, gmat, LAV_KPR)
    _keeper_lantern(hull, glow, mats, 'lh-summit-lantern', (0.0, 43.2, 0.0), scale=2.55, warm=True, detail=detail)
    _keeper_lantern(hull, glow, mats, 'lh-crown-pip', (0.0, 47.4, 0.0), scale=1.1, warm=False, detail=detail)
    if detail >= 2:
        _seg_strut(hull, 'lh-yard-a', (-6.8, 36.2, 0.0), (6.0, 36.8, 0.0), 0.52, hmat, color=DISH_BLUE, sides=4, detail=detail)
        _seg_strut(hull, 'lh-yard-b', (0.0, 38.8, -5.5), (0.0, 38.0, 6.6), 0.48, hmat, color=HULL_CHAR, sides=4, detail=detail)

    # --- Outpost 2 (Aft-Port @ t=0.14): Deep-Rim Passive Listening Array & 4 Soaring Parabolic Dishes ---
    ap, at, ar, au = _spine_frame(0.14)
    sk.prism(hull, 'listen-bunker', (ap.x, ap.y + 1.5, ap.z), 9.6, 8.4, 15.5, 8, hmat,
             color=HULL_MAIN, bevel=0.22 if detail >= 2 else 0.0)
    sk.prism(hull, 'listen-cap', (ap.x, ap.y + 10.5, ap.z), 8.2, 5.4, 4.2, 8, hmat, color=MAUVE_WRAP)
    sk.prism(hull, 'listen-belt', (ap.x, ap.y + 2.0, ap.z), 10.0, 10.0, 1.8, 8, hmat, color=DISH_DARK)
    _seg_strut(hull, 'listen-spire', (ap.x, ap.y + 11.5, ap.z), (ap.x, ap.y + 30.0, ap.z),
               1.85, hmat, color=HULL_CHAR, sides=6, detail=detail)
    _keeper_lantern(hull, glow, mats, 'listen-kpr', (ap.x, ap.y + 28.0, ap.z), scale=1.55, warm=False, detail=detail)
    # 4 HUGE Concave Parabolic Desaturated Slate-Blue Listening Dish Ears soaring clear of the ribcage!
    dish_specs = (
        (math.radians(135), math.radians(48), 7.8, (ap.x - 2.0, ap.y + 12.0, ap.z + 3.0), 10.5),
        (math.radians(-125), math.radians(38), 8.2, (ap.x - 2.5, ap.y + 11.0, ap.z - 4.0), 11.0),
        (math.radians(-62), math.radians(-16), 7.2, (ap.x + 3.0, ap.y - 3.0, ap.z - 6.0), 10.0),
        (math.radians(65), math.radians(44), 7.0, (ap.x + 3.0, ap.y + 10.5, ap.z + 5.5), 10.5),
    )
    for di, (dyaw, dpitch, drad, dloc, alen) in enumerate(dish_specs):
        _listening_dish(hull, glow, mats, f'deep-dish-{di}', dloc, dyaw, dpitch, drad,
                        arm_len=alen, detail=detail)

    # --- Mid-Aft Reliquary Watch-Bunker (@ t=0.38) ---
    mp, mt, mr, mu = _spine_frame(0.38)
    _seg_box(hull, 'mid-bunker-main', (mp.x, mp.y + 3.5, mp.z), (11.5, 11.0, 11.5),
             hmat, color=HULL_CHAR, rot_y=-math.atan2(mt.z, mt.x), detail=detail)
    sk.box(hull, 'mid-bunker-shroud', (mp.x, mp.y + 8.5, mp.z), (9.5, 2.5, 9.5),
           hmat, color=MAUVE_DIM, rot_y=-math.atan2(mt.z, mt.x))
    _seg_strut(hull, 'mid-bunker-mast', (mp.x, mp.y + 9.0, mp.z), (mp.x, mp.y + 22.0, mp.z),
               1.25, hmat, color=DISH_DARK, sides=6, detail=detail)
    _keeper_lantern(hull, glow, mats, 'mid-bunker-kpr', (mp.x, mp.y + 20.5, mp.z), scale=1.30, warm=True, detail=detail)

    # --- Outpost 3 (Forward-Port @ t=0.92): True Hollow Shattered Engine Bell Hulk ---
    ep, et, er, eu = _spine_frame(0.92)
    _engine_bell_hulk(hull, glow, mats, ep, et, detail=detail)
    _seg_box(hull, 'eng-watch-cupola', (ep.x - 2.0, ep.y + 9.8, ep.z - 2.5), (6.5, 6.2, 6.5),
             hmat, color=MAUVE_DIM, detail=detail)
    _seg_strut(hull, 'eng-cupola-post', (ep.x - 2.0, ep.y + 11.2, ep.z - 2.5),
               (ep.x - 2.0, ep.y + 14.5, ep.z - 2.5), 0.78, hmat, color=HULL_CHAR, sides=5, detail=detail)
    _keeper_lantern(hull, glow, mats, 'eng-cupola-kpr', (ep.x - 2.0, ep.y + 14.4, ep.z - 2.5),
                    scale=1.35, warm=True, detail=detail)

    # --- Outpost 4 (Ventral Spine Core @ (0, -10..-38.5, 0)): Armored Cold-Sink Radiator Blade Spine ---
    sk.prism(hull, 'ventral-neck', (0.0, -8.5, 0.0), 8.6, 11.4, 7.2, 8, hmat, color=HULL_CHAR, bevel=0.22 if detail >= 2 else 0.0)
    _seg_strut(hull, 'ventral-blade-spine', (0.0, -7.5, 0.0), (0.0, -37.8, 0.0),
               6.0, hmat, color=HULL_MAIN, sides=8, detail=detail)
    for vy, vr, vc in ((-14.0, 7.2, MAUVE_DIM), (-20.5, 6.0, HULL_CHAR), (-27.5, 5.2, MAUVE_WRAP), (-33.5, 4.0, DISH_DARK)):
        sk.prism(hull, f'ventral-col-{int(-vy)}', (0.0, vy, 0.0), vr, vr * 0.92, 1.35, 8, hmat, color=vc)
    for fi in range(4):
        th = (math.pi * 0.5) * fi + math.pi * 0.25
        c, s = math.cos(th), math.sin(th)
        _seg_box(hull, f'ventral-blade-{fi}', (c * 10.5, -19.5, s * 10.5), (12.8, 22.0, 1.05),
                 hmat, color=DISH_DARK if fi % 2 == 0 else DISH_BLUE, rot_y=-th, detail=detail)
        _seg_box(hull, f'ventral-brib-{fi}', (c * 10.5, -19.5, s * 10.5), (13.2, 1.8, 1.65),
                 hmat, color=MAUVE_DIM, rot_y=-th, detail=detail)
        _seg_strut(hull, f'ventral-bstrut-{fi}', (c * 3.0, -35.0, s * 3.0), (c * 16.0, -12.0, s * 16.0),
                   1.1, hmat, color=HULL_CHAR, sides=5, detail=detail)
    _keeper_lantern(hull, glow, mats, 'ventral-abyss-kpr', (0.0, -38.5, 0.0), scale=1.55, warm=False, detail=detail)

    # =========================================================================
    # 4. +X DOCKING APPROACH — HAUNTING HALF-STRIPPED SKELETAL RIBCAGE BERTH
    #    ZERO solid boxy walls! 5 uneven weathered iron hull ribs arching HIGH
    #    over the +X landing cradle (underside strictly y >= +9.2, |z| >= 10.4)!
    # =========================================================================
    _seg_box(hull, 'berth-root-causeway', (20.5, -1.5, 0.0), (22.5, 11.2, 16.5), hmat, color=HULL_CHAR, detail=detail)
    _seg_box(hull, 'berth-bulkhead', (30.8, 0.4, 0.0), (3.4, 13.4, 20.4), hmat, color=HULL_MAIN, detail=detail)
    sk.box(hull, 'berth-bh-shroud', (32.1, 5.6, 0.0), (1.0, 2.4, 19.6), hmat, color=MAUVE_WRAP)
    sk.box(hull, 'berth-bh-rec', (32.25, -1.6, 0.0), (0.85, 6.2, 11.4), hmat, color=RECESS)
    sk.box(glaze, 'berth-bh-gz', (32.55, -1.6, 0.0), (0.14, 4.6, 9.4), zmat, color=GLAZE_DUSK)
    sk.box(glow, 'berth-bh-lit-l', (32.65, -1.6, -3.4), (0.14, 3.8, 1.2), gmat, color=AMBER_KPR, role='emissive')
    sk.box(glow, 'berth-bh-lit-r', (32.65, -1.6,  3.4), (0.14, 3.8, 1.2), gmat, color=AMBER_KPR, role='emissive')
    sk.box(glow, 'berth-bh-lit-c', (32.65, -1.6,  0.0), (0.14, 2.4, 2.6), gmat, color=LAV_KPR, role='emissive')

    # Stark Dark-Iron Landing Berth Deck & Open Skeletal Keel (strictly y <= -4.92!)
    _seg_box(hull, 'berth-deck-base', (49.5, -6.2, 0.0), (39.0, 2.0, 21.8), hmat, color=HULL_CHAR, detail=detail)
    _seg_box(hull, 'berth-deck-plate', (46.8, -5.22, 0.0), (26.0, 0.36, 13.8), hmat, color=HULL_MAIN, detail=detail)
    _seg_box(hull, 'berth-under-keel', (44.0, -9.2, 0.0), (28.0, 4.2, 9.5), hmat, color=DISH_DARK, detail=detail)
    # Transverse skeletal keel cross-ribs protruding below the berth apron (y <= -6.4)
    if detail >= 2:
        for ki, kx in enumerate((36.0, 43.5, 51.0, 59.0, 67.0)):
            sk.box(hull, f'berth-krib-{ki}', (kx, -7.8, 0.0), (1.4, 2.6, 25.5), hmat, color=HULL_MAIN)
    for side in (-1.0, 1.0):
        _seg_strut(hull, f'berth-brace-{int(side)}', (28.0, -11.5, side * 6.5), (67.5, -6.6, side * 10.8),
                   1.4, hmat, color=HULL_CHAR, sides=5, detail=detail)
        _seg_box(hull, f'berth-edge-rail-{int(side)}', (51.5, -6.0, side * 11.6), (38.0, 1.8, 2.2),
                 hmat, color=HULL_MAIN, detail=detail)

    # Stark Dark-Iron & Dusk-Violet Landing Berth Cradle centered at (45.6, -5.1, 0.0) (verts y <= -4.92!)
    sk.box(hull, 'pad-cradle-n', (45.6, -5.06,  5.4), (12.2, 0.26, 0.72), hmat, color=MAUVE_DIM)
    sk.box(hull, 'pad-cradle-s', (45.6, -5.06, -5.4), (12.2, 0.26, 0.72), hmat, color=MAUVE_DIM)
    sk.box(hull, 'pad-cradle-w', (39.6, -5.06,  0.0), (0.72, 0.26, 11.4), hmat, color=DISH_BLUE)
    sk.box(hull, 'pad-cradle-e', (51.6, -5.06,  0.0), (0.72, 0.26, 11.4), hmat, color=DISH_BLUE)
    sk.box(glow, 'pad-glow-n', (45.6, -5.00,  4.98), (10.8, 0.24, 0.30), gmat, color=AMBER_KPR, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -5.00, -4.98), (10.8, 0.24, 0.30), gmat, color=AMBER_KPR, role='emissive')
    sk.box(glow, 'pad-glow-w', (40.0, -5.00,  0.0),  (0.30, 0.24, 9.8),  gmat, color=LAV_KPR, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.2, -5.00,  0.0),  (0.30, 0.24, 9.8),  gmat, color=LAV_KPR, role='emissive')
    for ci, cx in enumerate((55.4, 59.6, 63.8, 68.0)):
        sk.box(glow, f'pad-lead-{ci}', (cx, -5.16, 0.0), (1.35, 0.26, 0.44),
               gmat, color=AMBER_KPR if ci % 2 == 0 else LAV_DIM, role='emissive')

    # 5 UNEVEN, JAGGEDLY WEATHERED DARK-IRON HULL RIBS ARCHING HIGH OVER THE +X BERTH!
    berth_ribs = [
        (36.0, 15.5, 'full_shroud_s',  0.0, True),
        (43.5, 17.6, 'snap_n',        -3.5, False),
        (51.0, 14.2, 'full_canted',    1.5, True),
        (59.0, 16.4, 'split_broken',  -4.0, False),
        (67.0, 18.0, 'sentinel_jaws',  0.0, True),
    ]
    for ri, (rx, cy, mode, lz, warm) in enumerate(berth_ribs):
        cant = 1.6 if mode == 'full_canted' else 0.0
        pts_s = [
            Vector((rx, -6.2, -11.6)),
            Vector((rx,  2.5, -13.4)),
            Vector((rx,  9.8, -11.6)),
            Vector((rx + cant * 0.5, cy - 1.2, -5.8)),
            Vector((rx + cant, cy, 0.0)),
        ]
        pts_n = [
            Vector((rx, -6.2,  11.6)),
            Vector((rx,  2.5,  13.2)),
            Vector((rx,  9.6,  11.4)),
            Vector((rx + cant * 0.5, cy - 1.6,  5.6)),
            Vector((rx + cant, cy, 0.0)),
        ]
        if mode == 'full_shroud_s' or mode == 'full_canted':
            full_pts = pts_s + list(reversed(pts_n[:-1]))
            _swept_beam_polyline(hull, f'berth-arch-{ri}', full_pts, 1.65, 1.95,
                                 hmat, color=HULL_CHAR if ri % 2 == 0 else HULL_MAIN, detail=detail)
            l_anchor = Vector((rx + cant, cy - 0.8, lz))
            l_pos = Vector((rx + cant, cy - 3.0, lz))
            _seg_strut(hull, f'berth-lchain-{ri}', l_anchor, l_pos, 0.36, hmat, color=HULL_CHAR, sides=4, detail=detail)
            _keeper_lantern(hull, glow, mats, f'berth-kpr-{ri}', (l_pos.x, l_pos.y - 0.6, l_pos.z),
                            scale=1.25, warm=warm, detail=detail)
            if mode == 'full_shroud_s':
                _seg_box(hull, 'berth-shroud-0', (rx, 11.4, -10.4), (3.8, 4.8, 3.6),
                         hmat, color=MAUVE_WRAP, rot_euler=(math.radians(32), 0.0, 0.0), detail=detail)
        elif mode == 'snap_n':
            arc_a = pts_s + [Vector((rx + 0.8, cy - 1.8, 4.4))]
            _swept_beam_polyline(hull, f'berth-arch-{ri}a', arc_a, 1.55, 1.85, hmat, color=HULL_CHAR, detail=detail)
            arc_b = pts_n[:3] + [Vector((rx - 1.2, 12.2, 10.2))]
            _swept_beam_polyline(hull, f'berth-arch-{ri}b', arc_b, 1.45, 1.75, hmat, color=DISH_DARK, detail=detail)
            _seg_strut(hull, f'berth-lchain-{ri}', (rx - 1.2, 11.8, 10.2), (rx - 1.2, 13.6, 10.2),
                       0.42, hmat, color=HULL_CHAR, sides=4, detail=detail)
            _keeper_lantern(hull, glow, mats, f'berth-kpr-{ri}', (rx - 1.2, 13.6, 10.2), scale=1.15, warm=warm, detail=detail)
        elif mode == 'split_broken':
            arc_s = pts_s[:4] + [Vector((rx + 1.4, cy - 0.4, -2.0))]
            arc_n = pts_n[:3] + [Vector((rx - 1.0, 13.0, 8.8))]
            _swept_beam_polyline(hull, f'berth-arch-{ri}s', arc_s, 1.55, 1.85, hmat, color=MAUVE_DIM, detail=detail)
            _swept_beam_polyline(hull, f'berth-arch-{ri}n', arc_n, 1.45, 1.75, hmat, color=HULL_CHAR, detail=detail)
            _seg_strut(hull, f'berth-lchain-{ri}s', (rx + 1.4, cy - 0.2, -2.0), (rx + 1.4, cy - 2.0, -2.0),
                       0.38, hmat, color=HULL_CHAR, sides=4, detail=detail)
            _keeper_lantern(hull, glow, mats, f'berth-kpr-{ri}s', (rx + 1.4, cy - 2.0, -2.0), scale=1.15, warm=True, detail=detail)
            _seg_strut(hull, f'berth-lchain-{ri}n', (rx - 1.0, 12.6, 8.8), (rx - 1.0, 14.3, 8.8),
                       0.38, hmat, color=HULL_CHAR, sides=4, detail=detail)
            _keeper_lantern(hull, glow, mats, f'berth-kpr-{ri}n', (rx - 1.0, 14.2, 8.8), scale=1.15, warm=False, detail=detail)
        else:
            arc_s = pts_s[:4] + [Vector((rx + 2.2, cy + 0.5, -4.5))]
            arc_n = pts_n[:4] + [Vector((rx + 1.8, cy - 2.2,  4.2))]
            _swept_beam_polyline(hull, f'berth-arch-{ri}s', arc_s, 1.70, 2.05, hmat, color=HULL_CHAR, detail=detail)
            _swept_beam_polyline(hull, f'berth-arch-{ri}n', arc_n, 1.65, 1.95, hmat, color=HULL_MAIN, detail=detail)
            _seg_strut(hull, f'berth-lchain-{ri}s', (rx + 2.2, cy + 0.6, -4.5), (rx + 2.2, cy - 1.3, -4.5),
                       0.40, hmat, color=HULL_CHAR, sides=4, detail=detail)
            _keeper_lantern(hull, glow, mats, f'berth-kpr-{ri}s', (rx + 2.2, cy - 1.2, -4.5), scale=1.35, warm=True, detail=detail)
            _seg_strut(hull, f'berth-lchain-{ri}n', (rx + 1.8, cy - 2.0,  4.2), (rx + 1.8, cy - 3.9,  4.2),
                       0.40, hmat, color=HULL_CHAR, sides=4, detail=detail)
            _keeper_lantern(hull, glow, mats, f'berth-kpr-{ri}n', (rx + 1.8, cy - 3.8,  4.2), scale=1.35, warm=False, detail=detail)

    _seg_strut(hull, 'berth-purlin-s', (32.0, 9.6, -11.6), (59.0, 9.8, -11.6), 1.05, hmat, color=HULL_CHAR, sides=5, detail=detail)
    _seg_strut(hull, 'berth-purlin-n1', (32.0, 9.6, 11.4), (43.5, 9.6, 11.4), 1.05, hmat, color=DISH_DARK, sides=5, detail=detail)
    _seg_strut(hull, 'berth-purlin-n2', (51.0, 9.6, 11.4), (67.0, 9.6, 11.4), 0.95, hmat, color=MAUVE_DIM, sides=5, detail=detail)
    # Angled knee-braces tying the inner purlin ends solidly into berth-bulkhead (strictly x <= 32.2, |z| >= 9.2!)
    _seg_strut(hull, 'berth-purlin-brace-s', (30.8, 5.8, -9.2), (32.4, 9.6, -11.6), 1.10, hmat, color=HULL_CHAR, sides=5, detail=detail)
    _seg_strut(hull, 'berth-purlin-brace-n', (30.8, 5.8,  9.2), (32.4, 9.6,  11.4), 1.10, hmat, color=DISH_DARK, sides=5, detail=detail)

    # =========================================================================
    # 5. ROTATING INCOMPLETE BROKEN WRECKAGE ARC (RIMWARD_RING_GROUP @ y = +24.0)
    # =========================================================================
    ring_y = 24.0
    _broken_wreckage_arc(rhull, rglow, mats, 46.0, detail=detail)

    return {'ring_y': ring_y, 'beacon_y': 48.6, 'mega': True}
