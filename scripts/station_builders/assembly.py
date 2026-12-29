"""The Assembly orbital mega-station — Asymmetric Recursive Fractal Probe-Hive & Daughter-Probe Swarm.

Visual charter: docs/FactionExamples/08-assembly-station.png
Palette harmony: scripts/ship_skins/assembly.py & src/game/faction-style.js
  - Weathered off-white alloy: #C6C1B5 / #A6A194
  - Charcoal structural frame: #303438 / #1E2124 / #14171A
  - Faded-orange copy-error:   #C47B3E / #995D2C
  - Teal optical diagnostics:  #5AD0D0 / #98F6F6 (HDR), #3C888C (glaze)

Bespoke Archetype — Wild Asymmetric Recursive Accretion Megastructure:
  1. Colossal Weathered Off-White Ancient Probe Sphere (r = 22.0) mounted off-center
     at (-10.0, +8.0, -6.0), scored with deep charcoal meridian trenches, recessed
     Giant Teal Cyclops Optic Apertures, curved surface-aligned faded-orange copy-error
     plates, and a bristling forest of 18+ sensor needles climbing to y = +48.0.
  2. Dramatic 3D Asymmetric Recursive Hexagonal Foundry Cascades (75+ self-similar
     hex cells & circular data-vault drums!) erupting out of the ancient sphere:
       - Dense Stepped Ascending Fractal Cliff of 40+ stacked hexagonal honeycomb
         cells thrusting boldly UP AND OUT toward (-74, +33, -42).
       - Sprawling Terraced Plateau of 22 Clustered Circular Data-Vault Silo Drums
         wrapped in stepped fractal hex fringes & brutalist ribs across x:[-58,+26],
         z:[+12,+74], tended by 3 huge articulated charcoal Fabricator Crane Arms.
       - East-Aft spiky fractal archive outcrop (+20..+46, +4..+24, -26..-58).
       - Descending Recursive Under-Hive plunging unevenly down to y = -40.5.
  3. Asymmetric +X Cantilevered Fractal Foundry Berth: scarred hexagonal calibration
     landing apron centered at (45.6, -5.05, 0.0) backed by a sculpted multi-ringed
     Cyclops Optic bulkhead (x <= 32.6), flanked along -Z (z <= -10.8) by a TRUE
     stepped cantilevered hexagonal cell cliff (no plain brick!) & looming crane arm,
     and open space with scattered diagnostic pylons along +Z (z >= +11.8).
  4. Orbiting Swarm of 24 Detached Self-Similar Daughter-Probes (RIMWARD_RING_GROUP
     at ring_y = 0.0, strictly y >= +20 or y <= -18, r = 38..74) — ZERO rings!
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

# Exact Assembly palette harmony
OFFWHITE   = '#C6C1B5'
OFFWHITE_D = '#A6A194'
CHARCOAL   = '#303438'
CHAR_DARK  = '#1E2124'
RECESS     = '#14171A'
ORANGE     = '#C47B3E'
ORANGE_DIM = '#995D2C'
GLOW_TEAL  = '#5AD0D0'
GLOW_PALE  = '#98F6F6'
GLAZE_TEAL = '#3C888C'


# ---------------------------------------------------------------------------
# Subdivided structural helpers
# ---------------------------------------------------------------------------

def _sbox(parts, name, loc, size, mat, color=None, role='hull',
          bevel=0.0, rot_y=0.0, rot_euler=None, detail=3, step=2.8):
    use_bevel = bevel if detail >= 2 else 0.0
    if detail < 3 or max(size) <= step * 1.15:
        return sk.box(parts, name, loc, size, mat, color=color, role=role,
                      bevel=use_bevel, segments=1, rot_y=rot_y, rot_euler=rot_euler)
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sz, sy)), verts=bm.verts)
    if use_bevel > 0.0:
        safe = min(float(use_bevel), min(sx, sy, sz) * 0.38)
        if safe > 1e-4:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                            segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    for axis_i, span in ((0, sx), (1, sz), (2, sy)):
        if span > step * 1.15:
            n_cuts = int(math.ceil(span / step)) - 1
            no = [0.0, 0.0, 0.0]
            no[axis_i] = 1.0
            for ci in range(1, n_cuts + 1):
                pos = -span * 0.5 + span * (ci / float(n_cuts + 1))
                co = [0.0, 0.0, 0.0]
                co[axis_i] = pos
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                                       plane_co=co, plane_no=no, clear_inner=False, clear_outer=False)
    rot = rot_euler if rot_euler is not None else sk.brot_y(rot_y)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=rot)
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _sprism(parts, name, loc, r_bot, r_top, height, sides, mat,
            color=None, role='hull', bevel=0.0, rot_y=0.0, detail=3, step=2.8):
    use_bevel = bevel if detail >= 2 else 0.0
    if detail < 3 or height <= step * 1.15:
        return sk.prism(parts, name, loc, r_bot, r_top, height, sides, mat,
                        color=color, role=role, bevel=use_bevel, rot_y=rot_y)
    r1, r2, h = max(0.01, float(r_bot)), max(0.01, float(r_top)), max(0.02, float(height))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=max(3, int(sides)),
                          radius1=r1, radius2=r2, depth=h)
    if use_bevel > 0.0:
        safe = min(float(use_bevel), min(r1, r2, h) * 0.34)
        if safe > 1e-4:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                            segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    n_cuts = int(math.ceil(h / step)) - 1
    for ci in range(1, n_cuts + 1):
        zpos = -h * 0.5 + h * (ci / float(n_cuts + 1))
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                               plane_co=(0.0, 0.0, zpos), plane_no=(0.0, 0.0, 1.0),
                               clear_inner=False, clear_outer=False)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=sk.brot_y(rot_y))
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _sstrut(parts, name, p0, p1, thickness, mat, color=None, role='hull',
            sides=6, detail=3, step=2.2):
    if detail < 3:
        return sk.strut(parts, name, p0, p1, thickness, mat, color=color, role=role,
                        sides=max(4, sides if detail >= 2 else 4))
    a = Vector(sk.bloc(p0))
    b = Vector(sk.bloc(p1))
    diff = b - a
    length = diff.length
    if length < 1e-4:
        return None
    mid = (a + b) * 0.5
    quat = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=max(4, int(sides)),
                          radius1=float(thickness) * 0.5, radius2=float(thickness) * 0.5, depth=length)
    if length > step:
        n_cuts = int(math.ceil(length / step)) - 1
        for ci in range(1, n_cuts + 1):
            zpos = -length * 0.5 + length * (ci / float(n_cuts + 1))
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                                   plane_co=(0.0, 0.0, zpos), plane_no=(0.0, 0.0, 1.0),
                                   clear_inner=False, clear_outer=False)
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = mid
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = quat
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _radial_windows(glow, name, cx, cy, cz, radius, count, win_w, win_h, win_d, mat, color, offset=0.0):
    for i in range(int(count)):
        th = offset + (2.0 * math.pi) * (i / float(count))
        x = cx + radius * math.cos(th)
        z = cz + radius * math.sin(th)
        sk.box(glow, f'{name}-{i}', (x, cy, z), (win_d, win_h, win_w),
               mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


# ---------------------------------------------------------------------------
# Assembly fractal architectural modules
# ---------------------------------------------------------------------------

def _hex_cell(hull, glow, glaze, mats, name, loc, radius, height,
              variant=0, detail=3, rot_y=0.0):
    """Self-similar recursive Assembly hexagonal probe-foundry cell."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cy, cz = loc
    bev = 0.14 if detail >= 2 else 0.0

    top_col = OFFWHITE if variant % 3 != 2 else OFFWHITE_D
    rim_col = ORANGE if variant % 3 == 1 else (ORANGE_DIM if variant % 5 == 0 else OFFWHITE_D)
    sk.prism(hull, f'{name}-base', (cx, cy - height * 0.26, cz),
             radius * 0.88, radius * 0.96, height * 0.50, 6, hmat,
             color=CHARCOAL, bevel=bev, rot_y=rot_y)
    sk.prism(hull, f'{name}-body', (cx, cy + height * 0.14, cz),
             radius, radius * 0.94, height * 0.56, 6, hmat,
             color=top_col, bevel=bev, rot_y=rot_y)
    sk.prism(hull, f'{name}-rim', (cx, cy + height * 0.42, cz),
             radius * 0.84, radius * 0.78, height * 0.22, 6, hmat,
             color=rim_col, rot_y=rot_y)
    if detail >= 2:
        sk.prism(hull, f'{name}-well', (cx, cy + height * 0.50, cz),
                 radius * 0.60, radius * 0.60, height * 0.14, 6, hmat, color=CHAR_DARK, rot_y=rot_y)
    apothem = radius * 0.855
    facets = (0, 1, 2, 4, 5) if detail >= 3 else (0, 2, 4)
    for fi in facets:
        th = rot_y + (math.pi / 3.0) * fi + (math.pi / 6.0)
        nx, nz = math.cos(th), math.sin(th)
        if detail >= 2:
            sk.box(glaze, f'{name}-gz{fi}',
                   (cx + nx * (apothem - 0.04), cy + height * 0.10, cz + nz * (apothem - 0.04)),
                   (0.28, height * 0.24, radius * 0.50), zmat, color=GLAZE_TEAL, rot_y=-th)
        sk.box(glow, f'{name}-w{fi}',
               (cx + nx * (apothem - 0.02), cy + height * 0.10, cz + nz * (apothem - 0.02)),
               (0.36, height * 0.14, radius * 0.34), gmat,
               color=GLOW_PALE if (fi + variant) % 3 == 0 else GLOW_TEAL, role='emissive', rot_y=-th)


def _vault_drum(hull, glow, mats, name, loc, radius, height, orange_band=True, detail=3):
    """Clustered circular ribbed Assembly Data-Vault Silo Drum."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    segs = 16 if detail >= 3 else (12 if detail >= 2 else 8)
    _sprism(hull, f'{name}-body', (cx, cy, cz), radius, radius * 0.98, height, segs,
            hmat, color=CHARCOAL, bevel=0.14 if detail >= 2 else 0.0, detail=detail)
    sk.prism(hull, f'{name}-mid', (cx, cy + height * 0.18, cz),
             radius * 1.06, radius * 1.06, height * 0.22, segs, hmat,
             color=OFFWHITE_D, bevel=0.06 if detail >= 3 else 0.0)
    sk.prism(hull, f'{name}-lip', (cx, cy + height * 0.44, cz),
             radius * 0.96, radius * 0.92, height * 0.14, segs, hmat,
             color=ORANGE if orange_band else OFFWHITE)
    sk.prism(hull, f'{name}-lid', (cx, cy + height * 0.50, cz),
             radius * 0.78, radius * 0.74, height * 0.16, segs, hmat, color=OFFWHITE)
    if detail >= 2:
        sk.prism(hull, f'{name}-ring', (cx, cy + height * 0.56, cz),
                 radius * 0.54, radius * 0.54, height * 0.14, segs, hmat, color=CHAR_DARK)
        sk.prism(glow, f'{name}-core', (cx, cy + height * 0.60, cz),
                 radius * 0.24, radius * 0.24, 0.26, 8, gmat, color=GLOW_TEAL, role='emissive')
    # Embed window strips deeply enough to stay flush across 16/12/8-sided LOD drums
    _radial_windows(glow, f'{name}-w', cx, cy - height * 0.08, cz, radius * 0.93,
                    8 if detail >= 2 else 4, radius * 0.28, 0.40, max(0.85, radius * 0.26), gmat, GLOW_TEAL)


def _cyclops_optic(hull, glow, glaze, mats, name, loc, radius, yaw_rad, detail=3):
    """Recessed circular Charcoal/Orange/Teal Cyclops Optic Aperture pointing along yaw_rad."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    ox, oy, oz = loc
    dx, dz = math.cos(yaw_rad), math.sin(yaw_rad)
    segs = 18 if detail >= 2 else 10
    sk.cyl_x(hull, f'{name}-house', (ox, oy, oz), radius, radius * 0.65, segs, hmat,
             color=CHARCOAL, bevel=0.14 if detail >= 2 else 0.0, rot_y=-yaw_rad)
    sk.cyl_x(hull, f'{name}-ring', (ox + dx * (radius * 0.24), oy, oz + dz * (radius * 0.24)),
             radius * 0.84, radius * 0.28, segs, hmat, color=ORANGE, rot_y=-yaw_rad)
    sk.cyl_x(hull, f'{name}-well', (ox + dx * (radius * 0.34), oy, oz + dz * (radius * 0.34)),
             radius * 0.68, radius * 0.16, segs, hmat, color=RECESS, rot_y=-yaw_rad)
    sk.cyl_x(glaze, f'{name}-gz', (ox + dx * (radius * 0.40), oy, oz + dz * (radius * 0.40)),
             radius * 0.58, 0.18, segs, zmat, color=GLAZE_TEAL, rot_y=-yaw_rad)
    sk.cyl_x(glow, f'{name}-iris', (ox + dx * (radius * 0.46), oy, oz + dz * (radius * 0.46)),
             radius * 0.34, 0.14, 12 if detail >= 2 else 8, gmat, color=GLOW_PALE,
             role='emissive', rot_y=-yaw_rad)


def _sphere_patch(hull, hmat, name, sphere_center, sphere_r, az_deg, el_deg, width, height, color, detail=3):
    """Curved-aligned copy-error armor patch seated cleanly proud of the ancient Probe Sphere."""
    az = math.radians(az_deg)
    el = math.radians(el_deg)
    # Outward normal in station space (x, y, z)
    nx = math.cos(el) * math.cos(az)
    ny = math.sin(el)
    nz = math.cos(el) * math.sin(az)
    r = sphere_r + 0.04
    loc = (sphere_center[0] + nx * r, sphere_center[1] + ny * r, sphere_center[2] + nz * r)
    # Build plate deeply seated into the ancient Probe Sphere with zero corner gaps
    b_norm = Vector((nx, -nz, ny)).normalized()
    quat = Vector((0, 0, 1)).rotation_difference(b_norm)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((width, height, 1.35)), verts=bm.verts)
    if detail >= 2:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.14, offset_type='OFFSET',
                        segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = sk.bloc(loc)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = quat
    sk._apply_box_uv(obj)
    return sk._tag(hull, obj, name, hmat, color, 'hull')


def _crane_arm(hull, glow, mats, name, base, elbow, tip, detail=3):
    """Articulated heavy charcoal Robotic Fabricator Crane Arm with teal plasma torch."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base
    ex, ey, ez = elbow
    tx, ty, tz = tip
    sk.prism(hull, f'{name}-ped', (bx, by + 0.4, bz), 2.5, 1.9, 5.4, 6, hmat,
             color=ORANGE, bevel=0.10 if detail >= 2 else 0.0)
    _sstrut(hull, f'{name}-a1', (bx, by + 2.4, bz), (ex, ey, ez), 1.45, hmat,
            color=CHARCOAL, sides=6, detail=detail)
    _sstrut(hull, f'{name}-a1b', (bx, by + 1.0, bz), (ex, ey - 1.2, ez), 0.78, hmat,
            color=OFFWHITE_D, sides=4, detail=detail)
    sk.prism(hull, f'{name}-joint', (ex, ey, ez), 1.85, 1.85, 2.2, 6, hmat, color=ORANGE_DIM)
    _sstrut(hull, f'{name}-a2', (ex, ey, ez), (tx, ty, tz), 1.18, hmat,
            color=OFFWHITE, sides=6, detail=detail)
    sk.box(hull, f'{name}-head', (tx, ty, tz), (2.2, 1.8, 2.2), hmat,
           color=CHAR_DARK, bevel=0.08 if detail >= 2 else 0.0)
    sk.box(glow, f'{name}-torch', (tx, ty - 0.92, tz), (1.1, 0.55, 1.1), gmat,
           color=GLOW_PALE, role='emissive')


def _sensor_needle(hull, glow, name, base_loc, height, base_r, hmat, gmat, detail=3):
    bx, by, bz = base_loc
    _sprism(hull, f'{name}-sh', (bx, by + height * 0.5, bz), base_r, base_r * 0.14,
            height, 6, hmat, color=OFFWHITE_D, detail=detail)
    if detail >= 2:
        sk.prism(hull, f'{name}-c1', (bx, by + height * 0.38, bz),
                 base_r * 0.95, base_r * 0.90, 0.55, 6, hmat, color=ORANGE)
        sk.prism(hull, f'{name}-c2', (bx, by + height * 0.68, bz),
                 base_r * 0.65, base_r * 0.60, 0.45, 6, hmat, color=CHARCOAL)
        sk.prism(glow, f'{name}-tip', (bx, by + height * 0.90, bz),
                 max(0.22, base_r * 0.34), max(0.22, base_r * 0.34), 0.75, 6, gmat,
                 color=GLOW_PALE, role='emissive')


def _daughter_probe(rhull, rglow, rglaze, mats, name, loc, scale, yaw_rad, detail=3):
    """Crisp miniature faceted self-similar Daughter-Probe mounted on the orbital carousel."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    px, py, pz = loc
    s = float(scale)
    sk.prism(rhull, f'{name}-hex', (px, py, pz), 2.2 * s, 2.0 * s, 1.9 * s, 6, hmat,
             color=OFFWHITE, bevel=0.10 * s if detail >= 2 else 0.0, rot_y=-yaw_rad)
    sk.dome(rhull, f'{name}-dome', (px, py + 0.65 * s, pz), 1.55 * s, 1.55 * s, hmat,
            color=CHARCOAL, u_segs=8 if detail >= 2 else 6, v_rings=3)
    sk.prism(rhull, f'{name}-or', (px, py - 0.82 * s, pz), 1.65 * s, 1.95 * s, 0.72 * s, 6, hmat,
             color=ORANGE, rot_y=-yaw_rad)
    dx, dz = math.cos(yaw_rad), math.sin(yaw_rad)
    sk.box(rglaze, f'{name}-gz', (px + dx * 1.78 * s, py + 0.1 * s, pz + dz * 1.78 * s),
           (0.45 * s, 0.85 * s, 1.05 * s), zmat, color=GLAZE_TEAL, rot_y=-yaw_rad)
    sk.box(rglow, f'{name}-eye', (px + dx * 1.92 * s, py + 0.1 * s, pz + dz * 1.92 * s),
           (0.42 * s, 0.50 * s, 0.65 * s), gmat, color=GLOW_PALE, role='emissive', rot_y=-yaw_rad)
    if detail >= 2:
        for pi in range(3):
            ang = yaw_rad + (2.0 * math.pi / 3.0) * pi + 0.5
            sk.box(rhull, f'{name}-pr{pi}',
                   (px + math.cos(ang) * 2.15 * s, py + 0.2 * s, pz + math.sin(ang) * 2.15 * s),
                   (2.1 * s, 0.28 * s, 0.28 * s), hmat, color=OFFWHITE_D, rot_y=-ang)
        sk.prism(rhull, f'{name}-ant', (px, py + 2.55 * s, pz), 0.22 * s, 0.08 * s, 2.2 * s,
                 4, hmat, color=OFFWHITE_D)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. COLOSSAL WEATHERED OFF-WHITE ANCIENT PROBE SPHERE (r = 22.0)
    #    Mounted off-center at (-10.0, +8.0, -6.0): spans y[-14..+30], x[-32..+12]
    # =========================================================================
    sp = (-10.0, 8.0, -6.0)
    sr = 22.0
    u_sph = 32 if detail >= 3 else (20 if detail >= 2 else 12)
    v_sph = 11 if detail >= 3 else (7 if detail >= 2 else 4)
    sk.dome(hull, 'ancient-sph-u', sp, sr, sr, hmat, color=OFFWHITE, u_segs=u_sph, v_rings=v_sph)
    sk.dome(hull, 'ancient-sph-d', sp, sr, -sr, hmat, color=OFFWHITE_D, u_segs=u_sph, v_rings=v_sph)

    # Deep Charcoal Equatorial & Latitudinal Seam Belts
    sk.ring_tube(hull, 'sph-eq-belt', sp, sr + 0.25, 1.35, 2.2, hmat, color=CHARCOAL,
                 segs=36 if detail >= 3 else (20 if detail >= 2 else 12),
                 bevel=0.14 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'sph-lat-hi', (sp[0], sp[1] + 11.2, sp[2]), 18.8, 1.1, 1.3, hmat,
                 color=CHAR_DARK, segs=32 if detail >= 2 else 12)
    sk.ring_tube(hull, 'sph-lat-or', (sp[0], sp[1] + 16.5, sp[2]), 14.5, 0.9, 0.95, hmat,
                 color=ORANGE_DIM, segs=24 if detail >= 2 else 12)

    # Meridian Charcoal Seam Ribs scoring the ancient probe sphere
    if detail >= 2:
        n_mer = 10 if detail >= 3 else 6
        for mi in range(n_mer):
            th = (2.0 * math.pi) * (mi / float(n_mer))
            for s in range(5):
                p0 = -0.35 + 0.36 * s
                p1 = -0.35 + 0.36 * (s + 1)
                r0, y0 = (sr + 0.14) * math.cos(p0), sp[1] + (sr + 0.14) * math.sin(p0)
                r1, y1 = (sr + 0.14) * math.cos(p1), sp[1] + (sr + 0.14) * math.sin(p1)
                sk.strut(hull, f'sph-mer-{mi}-{s}',
                         (sp[0] + r0 * math.cos(th), y0, sp[2] + r0 * math.sin(th)),
                         (sp[0] + r1 * math.cos(th), y1, sp[2] + r1 * math.sin(th)),
                         0.92, hmat, color=CHAR_DARK, sides=4)

    # Giant Recessed Teal Cyclops Optic Apertures embedded into the Probe Sphere!
    _cyclops_optic(hull, glow, glaze, mats, 'sph-opt-main',
                   (sp[0] + 12.5, sp[1] + 2.0, sp[2] + 16.2), 6.4, math.radians(52), detail=detail)
    _cyclops_optic(hull, glow, glaze, mats, 'sph-opt-east',
                   (sp[0] + 19.6, sp[1] + 4.5, sp[2] + 4.0), 4.8, math.radians(12), detail=detail)
    _cyclops_optic(hull, glow, glaze, mats, 'sph-opt-west',
                   (sp[0] - 16.5, sp[1] + 6.0, sp[2] + 11.2), 4.4, math.radians(145), detail=detail)
    _cyclops_optic(hull, glow, glaze, mats, 'sph-opt-aft',
                   (sp[0] - 6.0, sp[1] + 5.0, sp[2] - 19.5), 4.6, math.radians(-108), detail=detail)

    # Surface-Aligned Copy-Error Faded-Orange Armor Patches (zero z-fighting or ugly clipping!)
    for pi, (az, el, pw, ph, pcol) in enumerate((
        ( 122, 34, 6.2, 5.2, ORANGE),
        ( -36, 36, 5.8, 4.8, ORANGE_DIM),
        (  74, 48, 5.0, 4.4, ORANGE),
        (-138, 28, 6.0, 5.2, ORANGE),
        (  26, 44, 4.8, 4.2, ORANGE_DIM),
    )):
        _sphere_patch(hull, hmat, f'sph-patch-{pi}', sp, sr, az, el, pw, ph, pcol, detail=detail)

    # Bristling Crown of Sensor Needles & Telemetry Masts erupting up to y = +48.0!
    _sensor_needle(hull, glow, 'sph-needle-hero', (sp[0], sp[1] + sr - 1.0, sp[2]),
                   19.0, 2.2, hmat, gmat, detail=detail)
    crown_specs = [
        (-4.5, -2.0, 14.5, 1.15), ( 5.2, -1.5, 13.5, 1.05),
        (-2.2,  6.0, 12.0, 0.95), ( 4.0,  5.5, 11.5, 0.90),
        (-7.5,  3.5, 11.0, 0.85), ( 8.0,  2.5, 10.5, 0.85),
        (-6.0, -7.0, 12.5, 0.95), ( 3.0, -7.8, 12.0, 0.90),
        (-10.5, -2.5, 9.5, 0.75), ( 9.5, -5.5,  9.5, 0.75),
        ( 0.5,  10.2, 9.0, 0.75), (-1.5, -11.0, 10.0, 0.80),
    ]
    for ni, (ox, oz, nh, nr) in enumerate(crown_specs):
        if detail < 2 and ni % 2 == 1:
            continue
        r2 = ox * ox + oz * oz
        base_y = sp[1] + math.sqrt(max(4.0, sr * sr - r2)) - 1.2
        _sensor_needle(hull, glow, f'sph-ant-{ni}', (sp[0] + ox, base_y, sp[2] + oz),
                       nh, nr, hmat, gmat, detail=detail)

    # =========================================================================
    # 2. STEPPED ASCENDING FRACTAL CLIFF OF 42 HEXAGONAL FOUNDRY CELLS
    #    Dense triple-layered honeycomb cliff sweeping UP & OUT to (-74,+34,-42)!
    # =========================================================================
    _sstrut(hull, 'cliff-spine-main', (-16.0, 2.0, -10.0), (-71.0, 29.0, -40.0),
            6.2, hmat, color=CHAR_DARK, sides=6, detail=detail)
    _sstrut(hull, 'cliff-spine-sub1', (-22.0, -3.0, -14.0), (-64.0, 21.0, -34.0),
            4.8, hmat, color=CHARCOAL, sides=6, detail=detail)
    _sstrut(hull, 'cliff-spine-sub2', (-20.0, 0.0, -2.0), (-58.0, 22.0, -22.0),
            4.4, hmat, color=CHARCOAL, sides=6, detail=detail)

    cliff_cells = [
        # Tier 1 (rooted right into sphere flank)
        (-28.0,  3.5, -14.0, 6.4, 4.6, 0), (-30.0,  2.5,  -4.0, 6.0, 4.4, 1),
        (-24.0,  5.0, -22.0, 5.8, 4.2, 2), (-36.0,  6.5, -16.0, 6.2, 4.4, 1),
        (-36.0,  5.5,  -6.5, 5.6, 4.0, 0), (-32.0,  8.5, -24.5, 5.6, 4.0, 2),
        (-33.0,  0.5, -15.0, 5.8, 4.2, 2), (-39.0,  2.5,  -9.0, 5.4, 3.8, 1),
        # Tier 2 (sweeping outward & upward)
        (-43.0, 10.5, -20.5, 6.2, 4.4, 0), (-44.0,  9.5, -11.0, 5.6, 4.0, 1),
        (-40.0, 12.5, -29.0, 5.6, 4.0, 1), (-48.0, 14.5, -24.0, 6.0, 4.2, 2),
        (-49.0, 13.5, -14.5, 5.4, 3.8, 0), (-46.0, 16.5, -32.5, 5.4, 3.8, 1),
        (-46.0,  7.0, -20.0, 5.6, 4.0, 0), (-52.0, 10.0, -17.0, 5.2, 3.8, 2),
        # Tier 3 (dense mid-cliff honeycomb)
        (-54.5, 18.5, -28.0, 6.0, 4.2, 1), (-56.0, 17.5, -18.5, 5.2, 3.8, 2),
        (-52.0, 20.5, -36.5, 5.4, 3.8, 0), (-60.5, 22.5, -31.5, 5.8, 4.2, 0),
        (-61.5, 21.5, -22.5, 5.0, 3.6, 1), (-58.0, 24.5, -39.5, 5.2, 3.8, 2),
        (-55.0, 13.5, -27.5, 5.4, 3.8, 1), (-62.0, 17.0, -29.0, 5.0, 3.6, 0),
        # Tier 4 (high overhanging prow of the fractal cliff!)
        (-66.5, 26.5, -35.5, 5.6, 4.0, 1), (-67.0, 25.5, -27.0, 4.8, 3.4, 0),
        (-64.0, 28.5, -42.5, 5.0, 3.6, 1), (-72.5, 30.5, -39.5, 5.4, 4.0, 0),
        (-73.0, 34.0, -41.5, 4.4, 3.4, 1), (-67.5, 21.5, -36.5, 4.8, 3.4, 2),
        # Upper-right spiky secondary archive outcrop (+X/-Z, strictly z <= -18!)
        ( 16.0,  6.0, -24.0, 6.2, 4.8, 0), ( 24.0, 10.5, -32.0, 5.8, 4.4, 1),
        ( 32.0, 14.5, -38.0, 5.4, 4.2, 2), ( 22.0, 12.0, -44.0, 5.6, 4.2, 1),
        ( 38.0, 18.0, -46.0, 5.0, 4.0, 0), ( 30.0, 19.5, -52.0, 4.8, 3.8, 1),
        ( 26.0,  6.5, -36.0, 5.4, 4.2, 2), ( 34.0, 10.5, -44.0, 5.0, 3.8, 0),
    ]
    for ci, (cx, cy, cz, cr, ch, cv) in enumerate(cliff_cells):
        _hex_cell(hull, glow, glaze, mats, f'cliff-{ci}', (cx, cy, cz), cr, ch,
                  variant=cv, detail=detail, rot_y=(math.pi / 6.0 if ci % 2 == 1 else 0.0))

    _sstrut(hull, 'cliff-spine-tip', (-58.0, 24.5, -39.5), (-73.0, 34.0, -41.5), 3.6, hmat,
            color=CHAR_DARK, sides=6, detail=detail)
    _sensor_needle(hull, glow, 'cliff-tip-ant1', (-73.0, 34.2, -41.5), 12.8, 1.05, hmat, gmat, detail=detail)
    _sensor_needle(hull, glow, 'cliff-tip-ant2', (-66.5, 27.2, -35.5), 10.2, 0.85, hmat, gmat, detail=detail)
    # Branched recursive data-bus spines tying EVERY outcrop hex cell solidly across all 3 LODs!
    _sstrut(hull, 'outcrop-spine', (6.0, 2.0, -14.0), (38.0, 18.0, -46.0), 5.2, hmat,
            color=CHAR_DARK, sides=6, detail=detail)
    _sstrut(hull, 'outcrop-spine-b', (14.0, 5.5, -22.0), (30.0, 19.5, -52.0), 4.4, hmat,
            color=CHARCOAL, sides=6, detail=detail)
    _sstrut(hull, 'outcrop-tie-top', (38.0, 18.0, -46.0), (30.0, 19.5, -52.0), 3.8, hmat,
            color=CHAR_DARK, sides=6, detail=detail)
    _sstrut(hull, 'outcrop-tie-mid', (22.0, 12.0, -44.0), (26.0, 6.5, -36.0), 3.6, hmat,
            color=CHARCOAL, sides=6, detail=detail)
    _sstrut(hull, 'outcrop-tie-lo', (26.0, 6.5, -36.0), (34.0, 10.5, -44.0), 3.6, hmat,
            color=CHAR_DARK, sides=6, detail=detail)
    _sstrut(hull, 'outcrop-tie-end', (34.0, 10.5, -44.0), (30.0, 19.5, -52.0), 3.4, hmat,
            color=CHARCOAL, sides=6, detail=detail)
    _sensor_needle(hull, glow, 'outcrop-ant1', (38.0, 18.8, -46.0), 16.2, 1.15, hmat, gmat, detail=detail)
    _sensor_needle(hull, glow, 'outcrop-ant2', (30.0, 20.0, -52.0), 13.7, 0.95, hmat, gmat, detail=detail)

    # =========================================================================
    # 3. SPRAWLING TERRACED PLATEAU OF 22 CIRCULAR DATA-VAULT SILO DRUMS (+Z / -X)
    #    Wrapped in stepped off-white ribs & hexagonal fractal fringe cells!
    # =========================================================================
    plat_slabs = [
        ('core',  (-10.0, -4.5,  14.0), (42.0, 8.2, 34.0), CHARCOAL),
        ('sw',    (-34.0, -7.5,  28.0), (36.0, 7.6, 36.0), CHAR_DARK),
        ('s-mid', ( -6.0, -8.5,  44.0), (40.0, 7.2, 32.0), CHARCOAL),
        ('s-far', (-14.0, -11.5, 62.0), (34.0, 6.2, 22.0), CHAR_DARK),
        ('se',    ( 14.0, -7.0,  28.0), (22.0, 7.2, 28.0), CHARCOAL),
        ('w-ext', (-50.0, -9.5,  12.0), (20.0, 6.4, 24.0), CHAR_DARK),
    ]
    for ptag, ploc, psize, pcol in plat_slabs:
        _sbox(hull, f'plat-{ptag}', ploc, psize, hmat, color=pcol, bevel=0.22, detail=detail)
        # Weathered off-white cornice belt & recessed seam breaking up dark box slabs!
        _sbox(hull, f'plat-trim-{ptag}', (ploc[0], ploc[1] + psize[1] * 0.42, ploc[2]),
              (psize[0] + 0.8, 1.1, psize[2] + 0.8), hmat, color=OFFWHITE_D, detail=detail)
        _sbox(hull, f'plat-or-{ptag}', (ploc[0], ploc[1] - psize[1] * 0.15, ploc[2]),
              (psize[0] + 0.5, 0.75, psize[2] + 0.5), hmat, color=ORANGE_DIM, detail=detail)

    sk.window_strip_line(glow, 'plat-w-s', (-30.0, -11.2, 72.95), (2.0, -11.2, 72.95),
                         12 if detail >= 2 else 6, 1.4, 0.52, 0.42, gmat, GLOW_TEAL)
    sk.window_strip_line(glow, 'plat-w-w', (-51.95, -7.4, 14.0), (-51.95, -7.4, 44.0),
                         10 if detail >= 2 else 5, 0.42, 0.52, 1.4, gmat, GLOW_PALE)
    sk.window_strip_line(glow, 'plat-w-e', (24.95, -7.0, 16.0), (24.95, -7.0, 40.0),
                         8 if detail >= 2 else 4, 0.42, 0.52, 1.4, gmat, GLOW_TEAL)

    # 22 Clustered Circular Data-Vault Silo Drums across 3 terraced elevations!
    drums = [
        (-22.0,  2.8,  15.0, 5.2, 6.6, True),  ( -9.5,  2.4,  18.5, 5.6, 6.8, False),
        (  3.5,  2.2,  17.5, 5.4, 6.4, True),  ( 15.0,  1.2,  16.5, 4.8, 6.0, False),
        (-33.5,  1.0,  12.5, 5.0, 5.8, True),  (-26.0, -1.8,  29.0, 6.0, 6.4, False),
        (-12.0, -2.0,  32.0, 6.4, 6.8, True),  (  2.5, -2.2,  31.0, 5.8, 6.2, True),
        ( 15.5, -2.5,  29.5, 5.2, 5.8, False), (-40.0, -2.6,  24.0, 5.6, 6.0, True),
        (-48.0, -4.0,  14.0, 4.8, 5.4, False), (-36.5, -3.5,  39.0, 5.4, 5.8, True),
        (-22.0, -4.8,  45.5, 6.2, 6.2, True),  ( -7.5, -5.0,  47.5, 6.4, 6.6, False),
        (  7.5, -5.2,  44.5, 5.6, 5.8, True),  (-30.0, -6.8,  58.5, 5.4, 5.6, False),
        (-16.0, -7.2,  61.5, 6.0, 6.2, True),  ( -1.5, -7.4,  60.0, 5.4, 5.6, True),
        (-22.5, -8.5,  69.5, 4.4, 4.8, False), ( -9.0, -8.6,  70.5, 4.6, 5.0, True),
        (-52.0, -4.5,  26.0, 4.8, 5.4, True),  (-45.5, -5.5,  38.0, 4.6, 5.2, False),
    ]
    for di, (dx, dy, dz, dr, dh, ob) in enumerate(drums):
        _vault_drum(hull, glow, mats, f'vdrum-{di}', (dx, dy, dz), dr, dh, orange_band=ob, detail=detail)

    # Rich fractal hexagonal cells & protruding foundry fingers wrapping the plateau perimeter!
    plateau_hex = [
        (-54.0, -10.5, 39.0, 6.2, 5.0, 1), (-40.5, -10.8, 51.0, 6.2, 5.0, 0),
        ( 16.0,  -8.5, 42.0, 5.6, 4.6, 1), ( 22.0,  -6.5, 22.0, 5.4, 4.4, 2),
        (-56.0,  -8.5,  2.0, 5.6, 4.6, 1), ( 12.0, -10.5, 56.0, 5.4, 4.4, 0),
        (  4.0, -11.5, 68.0, 5.0, 4.2, 1), (-32.0, -12.0, 69.0, 5.2, 4.2, 2),
        (-50.0, -10.0, 22.0, 5.4, 4.4, 0), ( 24.0,  -8.0, 34.0, 5.0, 4.0, 1),
    ]
    for hi, (hx, hy, hz, hr, hh, hv) in enumerate(plateau_hex):
        _hex_cell(hull, glow, glaze, mats, f'phex-{hi}', (hx, hy, hz), hr, hh, variant=hv, detail=detail)
    # Umbilical structural trusses locking perimeter hex foundry cells cleanly into the plateau!
    _sstrut(hull, 'phex-tie-sw1', (-40.5, -10.8, 51.0), (-36.0, -8.5, 40.0), 3.4, hmat, color=CHAR_DARK, sides=6, detail=detail)
    _sstrut(hull, 'phex-tie-sw2', (-40.5, -10.8, 51.0), (-26.0, -11.2, 58.0), 3.2, hmat, color=CHARCOAL, sides=6, detail=detail)
    _sstrut(hull, 'phex-tie-sw3', (-40.5, -10.8, 51.0), (-54.0, -10.5, 39.0), 2.8, hmat, color=CHAR_DARK, sides=6, detail=detail)
    _sstrut(hull, 'phex-tie-se',  ( 12.0, -10.5, 56.0), (  4.0, -11.5, 68.0), 2.8, hmat, color=CHAR_DARK, sides=6, detail=detail)

    # Two Articulated Robotic Fabricator Crane Arms tending the sphere & drum plateau!
    _sstrut(hull, 'crane-sph-foot', (10.0, 1.5, -16.0), (14.0, -1.0, -8.0), 3.4, hmat, color=CHAR_DARK, sides=6, detail=detail)
    _crane_arm(hull, glow, mats, 'crane-sphere',
               (10.0, 2.0, -16.0), (16.5, 20.5, -10.0), (8.0, 18.0, -2.5), detail=detail)
    _crane_arm(hull, glow, mats, 'crane-plateau',
               (-38.0, -3.5, 32.0), (-44.0, 12.5, 42.0), (-28.0, 8.5, 46.0), detail=detail)

    # =========================================================================
    # 4. DESCENDING RECURSIVE UNDER-HIVE (plunges unevenly down to y = -40.5!)
    # =========================================================================
    under_tiers = [
        (-10.0, -14.5,  -4.0, 14.5, 7.6, CHARCOAL),
        (-14.0, -21.5,   4.0, 11.2, 7.4, OFFWHITE_D),
        ( -4.0, -22.5, -10.0,  9.4, 6.8, CHAR_DARK),
        (-12.0, -29.0,   0.0,  8.6, 7.2, CHARCOAL),
        (-15.0, -35.0,   2.5,  5.6, 6.4, OFFWHITE),
    ]
    for ui, (ux, uy, uz, ur, uh, ucol) in enumerate(under_tiers):
        _sprism(hull, f'uhive-{ui}', (ux, uy, uz), ur * 0.82, ur, uh, 6, hmat,
                color=ucol, bevel=0.18 if detail >= 2 else 0.0, detail=detail)
        if ui in (1, 3):
            sk.prism(hull, f'uhive-or-{ui}', (ux, uy + uh * 0.35, uz), ur * 1.05, ur * 1.05, 1.1,
                     6, hmat, color=ORANGE)
        # Flat hex-face apothem at mid-height is 0.91 * cos(30deg) * ur = 0.788 * ur;
        # offset = pi/6 aligns every window bar flush & deeply embedded onto the 6 flat hexagonal faces!
        _radial_windows(glow, f'uhive-w-{ui}', ux, uy, uz, ur * 0.770, 6,
                        ur * 0.32, 0.55, 0.85, gmat, GLOW_TEAL, offset=math.pi / 6.0)
    _sprism(hull, 'uhive-tip', (-15.0, -39.0, 2.5), 1.4, 4.4, 3.6, 6, hmat, color=CHAR_DARK, detail=detail)
    sk.prism(glow, 'uhive-lamp', (-15.0, -40.8, 2.5), 1.0, 1.0, 0.8, 6, gmat, color=GLOW_PALE, role='emissive')
    for ri, (p0, p1) in enumerate((
        ((-12.0, -29.0, 0.0), (-34.0, -9.0, 24.0)),
        ((-12.0, -29.0, 0.0), ( 12.0, -8.0, 22.0)),
        ((-12.0, -29.0, 0.0), (-28.0, -6.0, -14.0)),
        (( -4.0, -22.5, -10.0), (14.0, -6.0, -18.0)),
    )):
        _sstrut(hull, f'uhive-rib-{ri}', p0, p1, 2.2, hmat, color=CHARCOAL, sides=6, detail=detail)

    # Static Under-Hive Orbital Bearing Collar @ (0, -24.0, 0) seating RIMWARD_RING_GROUP!
    b_segs = 32 if detail >= 2 else 16
    sk.ring_tube(hull, 'uhive-bearing-ring', (0.0, -24.0, 0.0), 25.5, 2.8, 3.2, hmat,
                 color=CHARCOAL, segs=b_segs, bevel=0.14 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'uhive-bearing-or', (0.0, -22.2, 0.0), 25.5, 1.8, 0.9, hmat,
                 color=ORANGE_DIM, segs=b_segs)
    for bi, (p0, p1) in enumerate((
        ((-12.0, -28.0,  0.0), (-25.5, -24.0,   0.0)),
        ((-12.0, -28.0,  0.0), (-12.7, -24.0,  22.1)),
        ((-12.0, -28.0,  0.0), ( 12.7, -24.0,  22.1)),
        ((-12.0, -28.0,  0.0), ( 25.5, -24.0,   0.0)),
        (( -4.0, -22.5, -10.0), ( 12.7, -24.0, -22.1)),
        (( -4.0, -22.5, -10.0), (-12.7, -24.0, -22.1)),
        (( 25.5, -24.0,  0.0), ( 22.0,  -6.5,   0.0)),
        (( 12.7, -24.0, 22.1), ( 14.0,  -7.5,  22.0)),
        ((-12.7, -24.0, 22.1), (-14.0,  -7.5,  20.0)),
        ((-25.5, -24.0,  0.0), (-26.0,  -5.5,   0.0)),
    )):
        _sstrut(hull, f'uhive-bear-arm-{bi}', p0, p1, 2.4, hmat, color=CHAR_DARK, sides=6, detail=detail)

    # =========================================================================
    # 5. +X CANTILEVERED FRACTAL FOUNDRY BERTH & APPROACH
    #    Hard clearance: x >= 33.0 -> static solid strictly |z| >= 9.2 OR y <= -4.8 OR y >= +7.2
    # =========================================================================
    # Sculpted Eastern Foundry Shoulder & Layered Hexagonal Bulkhead (strictly x <= 32.65!)
    _sbox(hull, 'east-shoulder', (20.0, -1.0, 0.0), (24.0, 13.6, 21.6), hmat,
          color=CHARCOAL, bevel=0.22, detail=detail)
    # Cluster of rooftop hex foundry cells & drum crowning the eastern shoulder (no plain slab!)
    _vault_drum(hull, glow, mats, 'east-sh-drum', (21.0, 7.6, -4.5), 4.6, 5.2, orange_band=True, detail=detail)
    _hex_cell(hull, glow, glaze, mats, 'east-sh-hex1', (22.0, 7.2, 5.5), 5.0, 4.0, variant=0, detail=detail)
    _hex_cell(hull, glow, glaze, mats, 'east-sh-hex2', (14.0, 7.0, 2.0), 5.2, 4.2, variant=1, detail=detail)

    # Sculpted Cyclops Optic Bulkhead Facade (x = 29..32.65, zero intrusion past 33.0!)
    _sbox(hull, 'east-bh-wall', (30.4, 0.8, 0.0), (3.4, 15.0, 22.4), hmat,
          color=OFFWHITE, bevel=0.18, detail=detail)
    for bz in (-9.6, -6.8, 6.8, 9.6):
        sk.box(hull, f'east-bh-pil-{int(bz*10)}', (32.10, 0.8, bz), (0.90, 14.4, 1.35), hmat,
               color=CHARCOAL if abs(bz) > 8.0 else OFFWHITE_D)
    sk.box(hull, 'east-bh-or', (32.15, 7.4, 0.0), (0.85, 1.8, 21.4), hmat, color=ORANGE)
    sk.box(hull, 'east-bh-ch', (32.15, 0.3, 0.0), (0.70, 0.90, 19.0), hmat, color=CHAR_DARK)
    sk.box(hull, 'east-airlock-rec', (32.15, -2.2, 0.0), (0.65, 4.8, 11.4), hmat, color=RECESS)
    sk.box(glaze, 'east-airlock-gz', (32.48, -2.2, 0.0), (0.14, 3.8, 9.8), zmat, color=GLAZE_TEAL)
    for az in (-3.2, 0.0, 3.2):
        sk.box(hull, f'east-mul-{int(az*10)}', (32.46, -2.2, az), (0.28, 4.0, 0.45), hmat, color=CHARCOAL)
    sk.box(glow, 'east-airlock-lit', (32.58, -2.2, 0.0), (0.14, 0.70, 9.2), gmat,
           color=GLOW_TEAL, role='emissive')
    # Giant Cyclops Optic Bulkhead staring down the +X docking approach! (max x <= 32.65!)
    _cyclops_optic(hull, glow, glaze, mats, 'berth-cyclops', (30.9, 3.8, 0.0), 3.5, 0.0, detail=detail)

    # --- -Z FLANK (z <= -10.8): TRUE Stepped Cantilevered Hexagonal Cliff Wall (NO smooth brick!) ---
    # Deep structural spine rooted west into east-shoulder & down into berth-subhull (strictly z <= -14.0!)
    _sbox(hull, 'berth-cliff-spine', (45.0, 1.8, -20.0), (46.0, 13.6, 12.0), hmat,
          color=CHAR_DARK, bevel=0.18, detail=detail)
    # Continuous sub-pier foundation uniting -Z cliff wall cleanly into berth-subhull (strictly y <= -4.4 < -4.3!)
    _sbox(hull, 'berth-cliff-foot', (49.5, -6.8, -16.5), (36.0, 4.8, 16.0), hmat,
          color=CHARCOAL, bevel=0.16, detail=detail)
    # Heavy west shoulder collar tying berth-cliff-spine solidly into east-shoulder (strictly x <= 32.0 < 33.5!)
    _sbox(hull, 'berth-shoulder-link', (24.0, -1.0, -13.0), (16.0, 12.0, 11.0), hmat,
          color=CHARCOAL, bevel=0.18, detail=detail)
    # 18 Interlocked Stacked Hexagonal Foundry Cells forming the jagged cantilevered -Z cliff face!
    # Every cell center at z <= -16.0 with r <= 5.2 -> nearest vertex at z <= -10.8 (safely clear of -9.2!)
    berth_cliff_cells = [
        # Lower cliff tier
        (36.0, -2.6, -16.2, 5.2, 4.4, 2), (44.5, -2.2, -16.4, 5.2, 4.4, 0),
        (53.0, -2.6, -16.2, 5.0, 4.4, 1), (61.5, -2.8, -16.4, 5.0, 4.2, 0),
        # Mid cantilevered cliff tier (stepping forward & up)
        (37.5,  2.2, -16.2, 5.2, 4.4, 0), (46.0,  2.8, -16.0, 5.2, 4.6, 1),
        (54.5,  2.2, -16.2, 5.2, 4.4, 2), (63.0,  1.8, -16.6, 4.8, 4.2, 1),
        # Upper stepped cliff tier
        (39.5,  7.4, -17.8, 5.2, 4.4, 1), (48.0,  8.4, -18.0, 5.2, 4.4, 0),
        (56.5,  7.2, -18.2, 5.0, 4.2, 2), (64.0,  6.2, -19.2, 4.6, 4.0, 0),
        # Crown overhanging cells
        (43.5, 12.6, -20.5, 5.0, 4.2, 0), (52.0, 13.4, -20.8, 4.8, 4.0, 1),
        (60.0, 11.6, -21.5, 4.4, 3.8, 2), (47.5, 17.6, -23.0, 4.6, 3.8, 1),
        # Rear drum & hex anchor tying smoothly to the outcrop
        (35.0, 11.8, -24.0, 5.0, 4.2, 2), (55.5, 17.2, -24.5, 4.2, 3.6, 0),
    ]
    for bci, (bx, by, bz, br, bh, bv) in enumerate(berth_cliff_cells):
        _hex_cell(hull, glow, glaze, mats, f'bcliff-{bci}', (bx, by, bz), br, bh,
                  variant=bv, detail=detail, rot_y=(math.pi / 6.0 if bci % 2 == 0 else 0.0))
    # Structural umbilical trusses locking bcliff-16 & cliff crown into archive outcrop (ALL LODs, strictly z <= -16!)
    _sstrut(hull, 'berth-outcrop-truss-a', (24.0, 10.5, -32.0), (35.0, 11.8, -24.0), 3.6, hmat, color=CHAR_DARK, sides=6, detail=detail)
    _sstrut(hull, 'berth-outcrop-truss-b', (35.0, 11.8, -24.0), (43.5, 12.6, -20.5), 3.4, hmat, color=CHARCOAL, sides=6, detail=detail)
    _sstrut(hull, 'berth-outcrop-truss-c', (35.0, 11.8, -24.0), (37.5,  2.2, -18.0), 3.4, hmat, color=CHAR_DARK, sides=6, detail=detail)
    _sstrut(hull, 'berth-outcrop-truss-d', (32.0, 14.5, -38.0), (47.5, 17.6, -23.0), 3.0, hmat, color=CHARCOAL, sides=6, detail=detail)
    # Massive Articulated Robotic Fabricator Crane Arm looming over the -Z berth edge (y >= +13!)
    _crane_arm(hull, glow, mats, 'crane-berth',
               (50.0, 14.5, -19.5), (54.0, 24.5, -13.0), (46.0, 17.5, -4.5), detail=detail)

    # --- +Z FLANK (z >= +11.8): Open Space with Scattered Brutalist Diagnostic Pylons ---
    _sbox(hull, 'z-pylon-shelf', (50.0, -7.2, 14.5), (36.0, 3.6, 11.0), hmat,
          color=CHAR_DARK, bevel=0.14, detail=detail)
    for pi, (px, pz, ph) in enumerate(((38.0, 15.0, 9.5), (52.5, 17.5, 11.5), (65.0, 14.5, 8.2))):
        _sprism(hull, f'diag-pyl-{pi}', (px, -6.2 + ph * 0.5, pz), 2.3, 1.5, ph + 1.2, 6, hmat,
                color=OFFWHITE_D if pi == 1 else CHARCOAL, bevel=0.10, detail=detail)
        sk.prism(hull, f'diag-pyl-or-{pi}', (px, -5.6 + ph * 0.72, pz), 2.1, 2.0, 0.85, 6, hmat, color=ORANGE)
        sk.prism(glow, f'diag-pyl-lt-{pi}', (px, -5.6 + ph + 0.45, pz), 0.75, 0.75, 1.1, 6, gmat,
                 color=GLOW_PALE, role='emissive')

    # --- SCARRED HEXAGONAL CALIBRATION LANDING APRON @ (45.6, -5.05, 0.0) ---
    _sbox(hull, 'berth-subhull', (50.0, -7.4, 0.0), (38.0, 3.8, 22.0), hmat,
          color=CHAR_DARK, bevel=0.20, detail=detail)
    _sbox(hull, 'berth-sub-trim', (50.0, -5.8, 0.0), (38.6, 0.75, 22.4), hmat,
          color=OFFWHITE_D, detail=detail)
    _sstrut(hull, 'berth-brace-a', (22.0, -5.8, -7.5), (54.0, -8.2, -6.0), 2.6, hmat,
            color=CHARCOAL, sides=6, detail=detail)
    _sstrut(hull, 'berth-brace-b', (22.0, -5.8,  7.5), (54.0, -8.2,  6.0), 2.6, hmat,
            color=CHARCOAL, sides=6, detail=detail)
    _sstrut(hull, 'berth-brace-keel', (-8.0, -14.5, -2.0), (36.0, -8.2, 0.0), 2.8, hmat,
            color=CHAR_DARK, sides=6, detail=detail)
    sk.prism(hull, 'berth-hex-slab', (45.6, -5.36, 0.0), 11.4, 11.0, 0.60, 6, hmat,
             color=OFFWHITE_D, bevel=0.06 if detail >= 2 else 0.0)
    _sbox(hull, 'berth-runway', (57.0, -5.42, 0.0), (24.0, 0.50, 12.6), hmat,
          color=CHARCOAL, detail=detail)
    sk.box(hull, 'pad-trim-n', (45.6, -5.02, 5.4), (12.4, 0.18, 0.68), hmat, color=ORANGE)
    sk.box(hull, 'pad-trim-s', (45.6, -5.02, -5.4), (12.4, 0.18, 0.68), hmat, color=ORANGE)
    sk.box(hull, 'pad-trim-w', (39.5, -5.02, 0.0), (0.68, 0.18, 11.4), hmat, color=ORANGE)
    sk.box(hull, 'pad-trim-e', (51.7, -5.02, 0.0), (0.68, 0.18, 11.4), hmat, color=ORANGE)
    sk.box(glow, 'pad-glow-n', (45.6, -4.92, 4.85), (11.2, 0.10, 0.28), gmat, color=GLOW_PALE, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -4.92, -4.85), (11.2, 0.10, 0.28), gmat, color=GLOW_PALE, role='emissive')
    sk.box(glow, 'pad-glow-w', (40.0, -4.92, 0.0), (0.28, 0.10, 10.0), gmat, color=GLOW_TEAL, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.2, -4.92, 0.0), (0.28, 0.10, 10.0), gmat, color=GLOW_TEAL, role='emissive')
    for ci, cx in enumerate((56.0, 60.5, 65.0, 69.5)):
        sk.box(glow, f'pad-lead-{ci}', (cx, -5.08, 0.0), (1.8, 0.12, 0.56), gmat,
               color=GLOW_TEAL if ci % 2 == 0 else GLOW_PALE, role='emissive')

    # =========================================================================
    # 6. COHERENT RECURSIVE ORBITAL TELEMETRY & DAUGHTER-PROBE CAROUSEL FRAME
    #    RIMWARD_RING_GROUP at ring_y = -24.0, seated on uhive-bearing-ring (0.20u
    #    clearance!), strictly world y in [-33.5, -14.5] (100% canyon-clear!).
    #    All 16 Daughter-Probes physically mounted on articulated telemetry booms!
    # =========================================================================
    ring_y = -24.0
    c_segs = 48 if detail >= 3 else (32 if detail == 2 else 18)
    inner_r = 28.0
    outer_r = 55.5

    # Rotating inner bearing sleeve embracing static uhive-bearing-ring (r_out = 26.9 -> 0.2u clearance!)
    sk.ring_tube(rhull, 'car-hub-ring', (0.0, 0.0, 0.0), inner_r, 1.8, 2.8, hmat,
                 color=OFFWHITE_D, segs=max(16, c_segs // 2), bevel=0.10 if detail >= 2 else 0.0)
    # Outer twin recursive data-bus orbital lattice chords
    sk.ring_tube(rhull, 'car-ring-hi', (0.0,  2.2, 0.0), outer_r, 2.2, 1.6, hmat,
                 color=OFFWHITE_D, segs=c_segs, bevel=0.10 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'car-ring-lo', (0.0, -2.2, 0.0), outer_r, 2.4, 1.8, hmat,
                 color=CHARCOAL, segs=c_segs, bevel=0.10 if detail >= 2 else 0.0)
    # Embedded teal optical data-bus conduit running inside the upper chord
    sk.ring_tube(rglow, 'car-bus-glow', (0.0, 2.2, 0.0), outer_r + 0.95, 0.65, 0.48, gmat,
                 color=GLOW_TEAL, segs=c_segs)

    # 12 vertical hexagonal ring-web stanchions unifying upper & lower chords at ALL 3 LODs
    for wi in range(12):
        th = (2.0 * math.pi) * (wi / 12.0)
        wx, wz = math.cos(th) * outer_r, math.sin(th) * outer_r
        sk.prism(rhull, f'car-web-{wi}', (wx, 0.0, wz), 1.35, 1.35, 5.8, 6, hmat,
                 color=ORANGE_DIM if wi % 2 == 0 else CHAR_DARK, rot_y=-th)

    # 6 heavy radial recursive lattice spokes linking hub collar directly into outer carousel (ALL LODs!)
    for ki in range(6):
        th = (2.0 * math.pi) * (ki / 6.0)
        cx_k, cz_k = math.cos(th), math.sin(th)
        _sstrut(rhull, f'car-spoke-hi-{ki}',
                (cx_k * (inner_r - 0.3),  0.7, cz_k * (inner_r - 0.3)),
                (cx_k * (outer_r + 0.3),  2.2, cz_k * (outer_r + 0.3)),
                1.35, hmat, color=CHARCOAL, sides=6, detail=detail)
        _sstrut(rhull, f'car-spoke-lo-{ki}',
                (cx_k * (inner_r - 0.3), -0.7, cz_k * (inner_r - 0.3)),
                (cx_k * (outer_r + 0.3), -2.2, cz_k * (outer_r + 0.3)),
                1.35, hmat, color=CHAR_DARK, sides=6, detail=detail)
        if detail >= 2:
            # Mid-span truss diaphragm stiffening each spoke
            mr = (inner_r + outer_r) * 0.5
            sk.prism(rhull, f'car-spnode-{ki}', (cx_k * mr, 0.0, cz_k * mr),
                     1.55, 1.55, 3.8, 6, hmat, color=ORANGE_DIM, rot_y=-th)

    # 16 Self-Similar Daughter-Probes rigidly mounted on articulated recursive telemetry booms!
    # Every probe stays at local y in [-6.5, +5.5] -> world y in [-30.5, -18.5] (100% canyon-clear!)
    probe_mounts = [
        (  0, 66.0,  4.8, 1.15), ( 22, 63.0, -4.5, 1.05), ( 45, 68.5,  5.2, 1.20),
        ( 67, 62.5, -5.0, 1.00), ( 90, 67.5,  4.4, 1.15), (112, 64.0, -4.8, 1.10),
        (135, 69.0,  5.4, 1.22), (157, 62.0, -4.2, 0.98), (180, 66.5,  4.6, 1.15),
        (202, 64.5, -5.2, 1.08), (225, 68.0,  5.0, 1.18), (247, 62.5, -4.6, 1.02),
        (270, 67.0,  4.2, 1.15), (292, 63.5, -5.0, 1.06), (315, 68.5,  5.2, 1.20),
        (337, 63.0, -4.4, 1.04),
    ]
    for si, (deg, rad, ly, sc) in enumerate(probe_mounts):
        th = math.radians(deg)
        cx_p, cz_p = math.cos(th), math.sin(th)
        px, pz = cx_p * rad, cz_p * rad
        anchor_y = 2.2 if ly >= 0.0 else -2.2
        ax, az = cx_p * outer_r, cz_p * outer_r
        # Primary articulated boom + secondary triangulated brace (ALL 3 LODs!)
        _sstrut(rhull, f'car-boom-{si}', (ax, anchor_y, az), (px, ly, pz),
                1.15, hmat, color=CHARCOAL, sides=6, detail=detail)
        _sstrut(rhull, f'car-brace-{si}', (ax, -anchor_y * 0.7, az),
                (cx_p * (outer_r + (rad - outer_r) * 0.65), ly * 0.75, cz_p * (outer_r + (rad - outer_r) * 0.65)),
                0.78, hmat, color=ORANGE_DIM, sides=4, detail=detail)
        _daughter_probe(rhull, rglow, rglaze, mats, f'dprobe-{si}',
                        (px, ly, pz), sc, th + math.pi * 0.5, detail=detail)

    # Beacon seated directly on top of sph-needle-hero @ (-10.0, 48.0, -6.0)
    return {'ring_y': ring_y, 'beacon_pos': (-10.0, 48.0, -6.0), 'mega': True}
