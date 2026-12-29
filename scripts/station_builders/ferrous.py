"""Ferrous Hegemony orbital mega-station — Colossal Monolithic Armored Star-Fortress Disc.

Visual charter: docs/FactionExamples/02-ferrous-hegemony-station.png
Palette harmony: scripts/ship_skins/ferrous.py
  - Gunmetal armor base:   #343A42 / #4B535E / #24292F
  - Cold steel trim:       #6D7886
  - Dark recessed bays:    #171B20
  - Crimson honor banners: #8F2E2F / #6B2122
  - Brass service honors:  #C59E54
  - Blast-furnace ribs:    #F28636 / #EBB968 / #C98A3C

Bespoke Megastructure Archetype (model space, scaled 8x at runtime):
  1. Solid Monolithic Armored Star-Fortress Hull Plate (r = 58..63, y = -13..+5):
     pure brutalist dreadnought armor mass with terraced circular battle-decks,
     inter-bastion armored casemate bunkers, recessed blast-furnace orange perimeter
     casemates, crenellated parapets, and crimson legion honor banners — zero skinny
     spokes, zero floating sky-ring.
  2. Sunken Circular Formal Parade Court (r = 17..39, y = +1.0):
     ringed by illuminated amber/orange furnace balustrades, honor lamp colonnades,
     and 7 radial crimson honor causeways converging on the Towering 5-Tier Central
     Armored Command Citadel Keep (r = 18 tapering up to y = +50.4, framed in stepped
     gothic brutalist ribs, brass honors & crimson banners).
  3. Seven Radiating Armored Arrowhead Defense Bastions (45, 90, 135, 180, 225, 270,
     315 deg jutting out to r = 76.5): each a heavy sloped brutalist gun-fort mounting
     a colossal twin-barrel heavy naval rail-cannon turret, blast-furnace radiator
     vents, and flanking sentinel watch-spires.
  4. Stepped Armored Ventral Citadel Keel plunging beneath the fortress plate to y = -38.8.
  5. +X 0-deg Armored Naval Drydock Notch (x = +32.4..+76.0, open |z| >= 9.8, open sky
     overhead): carved directly into the +X face of the solid fortress disc with
     sculpted terraced cheek shoulders, sloped casemate walls, blast-furnace orange ribs,
     twin high naval rail-turrets per flank, sentinel watch-towers at the notch mouth
     (x = +72, |z| = 15), Fortified Blast-Door Bulkhead (x <= 32.5), and illuminated
     Armored Naval Berth Deck centered at (45.6, -5.1, 0).
  6. Heavy Ventral Point-Defense Armored Collar (RIMWARD_RING_GROUP at ring_y = -18.0,
     r = 48.0): slowly sweeping armored gun collar beneath the fortress disc with 8
     armored turret casemates & glowing orange firing-slit indicators.
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

IRON_BASE    = '#343A42'
IRON_LIGHT   = '#4B535E'
IRON_DARK    = '#24292F'
STEEL_TRIM   = '#6D7886'
RECESS       = '#171B20'
CRIMSON      = '#8F2E2F'
CRIMSON_DK   = '#6B2122'
BRASS        = '#C59E54'
GLOW_FURNACE = '#F28636'
GLOW_AMBER   = '#EBB968'
GLOW_WARM    = '#C98A3C'
GLAZE_DARK   = '#3B4854'


# ---------------------------------------------------------------------------
# Custom watertight bmesh helpers (notched star-fortress discs + subdivided spans)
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


def _notched_arc_slab(parts, name, r_in, r_out, y_bot, y_top, notch_hz,
                      segs, mat, color, role='hull', bevel_top=0.0):
    """Watertight C-shaped armored annulus carved cleanly at z = +/-notch_hz on +X."""
    r0 = float(r_in)
    r1 = float(r_out)
    yb = float(y_bot)
    yt = float(y_top)
    hz = float(notch_hz)
    n = max(12, int(segs))
    th_in = math.asin(min(0.995, hz / r0))
    th_out = math.asin(min(0.995, hz / r1))

    b = min(float(bevel_top), (r1 - r0) * 0.25, (yt - yb) * 0.32)
    bm = bmesh.new()
    rings = []
    for i in range(n + 1):
        u = i / float(n)
        ai = th_in + (2.0 * math.pi - 2.0 * th_in) * u
        ao = th_out + (2.0 * math.pi - 2.0 * th_out) * u
        xi, zi = r0 * math.cos(ai), r0 * math.sin(ai)
        xo, zo = r1 * math.cos(ao), r1 * math.sin(ao)
        if b > 1e-3:
            frac = b / max(0.1, r1 - r0)
            xi_b = xi + (xo - xi) * frac
            zi_b = zi + (zo - zi) * frac
            xo_b = xo - (xo - xi) * frac
            zo_b = zo - (zo - zi) * frac
            pts = [
                (xi, -zi, yb),
                (xo, -zo, yb),
                (xo, -zo, yt - b),
                (xo_b, -zo_b, yt),
                (xi_b, -zi_b, yt),
                (xi, -zi, yt - b),
            ]
        else:
            pts = [
                (xi, -zi, yb),
                (xo, -zo, yb),
                (xo, -zo, yt),
                (xi, -zi, yt),
            ]
        rings.append([bm.verts.new(p) for p in pts])

    m = len(rings[0])
    for i in range(n):
        r_a, r_b = rings[i], rings[i + 1]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r_a[j], r_a[j2], r_b[j2], r_b[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _apply_uv_and_tag(parts, name, bm, (0.0, 0.0, 0.0), (0.0, 0.0, 0.0), mat, color, role)


def _seg_box(parts, name, loc, size, mat, color=None, role='hull',
             rot_y=0.0, step=2.6, detail=3):
    """Subdivided rectangular armor beam/wall along its longest axis on lod0."""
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
    """Watertight polygonal armored strut with intermediate rings on lod0."""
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


def _poly_r(radius, sides, th, rot_y=0.0):
    """Exact distance from center to perimeter of Blender create_cone(segments=sides)."""
    n = max(3, int(sides))
    step = (2.0 * math.pi) / float(n)
    face0 = -float(rot_y) + (0.0 if (n % 4 == 2) else step * 0.5)
    delta = ((th - face0 + step * 0.5) % step) - step * 0.5
    return float(radius) * math.cos(math.pi / float(n)) / max(0.2, math.cos(delta))


def _notched_arc_r(r_out, notch_hz, segs, th):
    """Exact outer chord radius of _notched_arc_slab at station angle th."""
    r1 = float(r_out)
    n = max(12, int(segs))
    th_out = math.asin(min(0.995, float(notch_hz) / r1))
    ang = th % (2.0 * math.pi)
    if ang < th_out or ang > (2.0 * math.pi - th_out):
        return r1
    span = 2.0 * math.pi - 2.0 * th_out
    step = span / float(n)
    idx = min(n - 1, max(0, int((ang - th_out) / step)))
    a0 = th_out + step * idx
    a1 = a0 + step
    mid = 0.5 * (a0 + a1)
    return r1 * math.cos(0.5 * step) / max(0.2, math.cos(ang - mid))


def _radial_windows(glow_parts, name, center, radius, count, win_w, win_h, win_d,
                    mat, color, angle_offset=0.0, skip_notch_hz=None,
                    sides=None, notched_arc=None):
    """Radial emissive embrasures around an arbitrary center (cx, cy, cz)."""
    cx, cy, cz = center
    for i in range(int(count)):
        th = angle_offset + (2.0 * math.pi) * (i / float(count))
        if notched_arc is not None:
            r_arc, hz_arc, segs_arc = notched_arc
            r = _notched_arc_r(r_arc, hz_arc, segs_arc, th)
        elif sides is not None:
            r = _poly_r(radius, sides, th)
        else:
            r = float(radius)
        x = cx + r * math.cos(th)
        z = cz + r * math.sin(th)
        if skip_notch_hz is not None and x > 30.5 and abs(z) < skip_notch_hz:
            continue
        sk.box(glow_parts, f'{name}-{i}', (x, cy, z), (win_d, win_h, win_w),
               mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


# ---------------------------------------------------------------------------
# Ferrous Hegemony Fortress Modules
# ---------------------------------------------------------------------------

def _twin_turret(hull, glow, mats, name, loc, yaw_rad, scale=1.0, detail=3):
    """Colossal circular armored barbette + twin-barrel heavy naval rail-cannon turret."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    dx, dz = math.cos(yaw_rad), math.sin(yaw_rad)
    px, pz = -dz, dx
    s = float(scale)
    segs = 14 if detail >= 2 else 8

    sk.prism(hull, f'{name}-barb', (cx, cy + 0.35 * s, cz), 3.4 * s, 3.0 * s, 2.3 * s, segs,
             hmat, color=IRON_DARK, bevel=0.12 * s if detail >= 2 else 0.0)
    sk.prism(hull, f'{name}-ring', (cx, cy + 1.48 * s, cz), 3.15 * s, 2.9 * s, 0.38 * s,
             segs, hmat, color=STEEL_TRIM)
    sk.box(hull, f'{name}-house', (cx - dx * 0.25 * s, cy + 2.45 * s, cz - dz * 0.25 * s),
           (4.5 * s, 2.05 * s, 3.5 * s), hmat, color=IRON_LIGHT,
           bevel=0.18 * s if detail >= 2 else 0.0, rot_y=-yaw_rad)
    sk.box(hull, f'{name}-crown', (cx - dx * 0.65 * s, cy + 3.55 * s, cz - dz * 0.65 * s),
           (2.8 * s, 0.58 * s, 2.5 * s), hmat, color=IRON_BASE, rot_y=-yaw_rad)
    sk.box(hull, f'{name}-brass', (cx - dx * 1.65 * s, cy + 3.55 * s, cz - dz * 1.65 * s),
           (0.65 * s, 0.44 * s, 2.0 * s), hmat, color=BRASS, rot_y=-yaw_rad)
    sk.box(glow, f'{name}-optic', (cx + dx * 2.02 * s, cy + 2.75 * s, cz + dz * 2.02 * s),
           (0.20 * s, 0.34 * s, 1.60 * s), gmat, color=GLOW_FURNACE, role='emissive', rot_y=-yaw_rad)
    for side in (-0.80 * s, 0.80 * s):
        p0 = (cx + dx * 1.0 * s + px * side, cy + 2.45 * s, cz + dz * 1.0 * s + pz * side)
        p1 = (cx + dx * 6.5 * s + px * side, cy + 3.70 * s, cz + dz * 6.5 * s + pz * side)
        _seg_strut(hull, f'{name}-b{int(side*10)}', p0, p1, 0.58 * s, hmat,
                   color=STEEL_TRIM, sides=6, step=2.0, detail=detail)
        p_mid = (cx + dx * 3.4 * s + px * side, cy + 2.98 * s, cz + dz * 3.4 * s + pz * side)
        sk.strut(hull, f'{name}-sl{int(side*10)}', p0, p_mid, 0.88 * s, hmat, color=IRON_DARK, sides=6)


def _watch_spire(hull, glow, mats, name, loc, height, radius_scale=1.0, detail=3):
    """Sentinel octagonal fortress watchtower with crimson honor band & brass crown."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    rs = float(radius_scale)
    sk.prism(hull, f'{name}-base', (cx, cy + height * 0.20 - 0.6, cz), 2.15 * rs, 1.70 * rs,
             height * 0.46 + 1.2, 8, hmat, color=IRON_BASE, bevel=0.10 if detail >= 2 else 0.0)
    sk.prism(hull, f'{name}-mid', (cx, cy + height * 0.58, cz), 1.56 * rs, 1.22 * rs,
             height * 0.36, 8, hmat, color=IRON_LIGHT, bevel=0.08 if detail >= 2 else 0.0)
    sk.prism(hull, f'{name}-band', (cx, cy + height * 0.43, cz), 1.80 * rs, 1.72 * rs,
             height * 0.10, 8, hmat, color=CRIMSON)
    sk.prism(hull, f'{name}-crown', (cx, cy + height * 0.81, cz), 1.38 * rs, 0.98 * rs,
             height * 0.14, 8, hmat, color=BRASS)
    r_w = (1.56 + (1.22 - 1.56) * (0.5 + 0.04 / 0.36)) * rs
    _radial_windows(glow, f'{name}-w', (cx, cy + height * 0.62, cz), r_w,
                    4, 0.58 * rs, 0.52, 0.38, gmat, GLOW_AMBER, sides=8)
    _seg_strut(hull, f'{name}-tip', (cx, cy + height * 0.85, cz), (cx, cy + height * 1.15, cz),
               0.40 * rs, hmat, color=STEEL_TRIM, sides=6, step=2.0, detail=detail)
    sk.prism(glow, f'{name}-lamp', (cx, cy + height * 1.07, cz), 0.30 * rs, 0.30 * rs,
             0.55, 6, gmat, color=GLOW_FURNACE, role='emissive')


def _arrowhead_bastion(hull, glow, mats, name, th, detail=3):
    """Heavy sloped brutalist arrowhead gun-fort bastion jutting out to r = 76.5."""
    hmat, gmat = mats['hull'], mats['emissive']
    c, s = math.cos(th), math.sin(th)
    px, pz = -s, c

    sk.box(hull, f'{name}-root', (c * 61.5, -2.6, s * 61.5), (13.8, 13.6, 16.4),
           hmat, color=IRON_BASE, bevel=0.22 if detail >= 2 else 0.0, rot_y=-th)
    sk.box(hull, f'{name}-deck', (c * 62.5, 4.4, s * 62.5), (12.0, 1.25, 14.2),
           hmat, color=IRON_LIGHT, bevel=0.14 if detail >= 2 else 0.0, rot_y=-th)
    sk.box(hull, f'{name}-mid', (c * 69.5, -2.8, s * 69.5), (8.4, 11.2, 11.6),
           hmat, color=IRON_LIGHT, bevel=0.20 if detail >= 2 else 0.0, rot_y=-th)
    sk.box(hull, f'{name}-prow', (c * 74.2, -3.2, s * 74.2), (4.6, 8.2, 6.8),
           hmat, color=STEEL_TRIM, bevel=0.16 if detail >= 2 else 0.0, rot_y=-th)
    sk.box(hull, f'{name}-keel', (c * 64.0, -10.8, s * 64.0), (14.5, 3.8, 10.6),
           hmat, color=IRON_DARK, rot_y=-th)
    sk.box(hull, f'{name}-red-top', (c * 69.8, 3.05, s * 69.8), (7.6, 0.30, 3.2),
           hmat, color=CRIMSON, rot_y=-th)
    sk.box(hull, f'{name}-red-front', (c * 76.55, -3.2, s * 76.55), (0.36, 6.6, 2.4),
           hmat, color=CRIMSON, rot_y=-th)
    for side in (-1.0, 1.0):
        sk.box(hull, f'{name}-radh-{int(side)}',
               (c * 65.0 + px * 8.0 * side, -2.4, s * 65.0 + pz * 8.0 * side),
               (9.2, 5.2, 1.2), hmat, color=RECESS, rot_y=-th)
        sk.box(glow, f'{name}-radg-{int(side)}',
               (c * 65.0 + px * 8.62 * side, -2.4, s * 65.0 + pz * 8.62 * side),
               (7.8, 2.6, 0.24), gmat, color=GLOW_FURNACE, role='emissive', rot_y=-th)
        if detail >= 2:
            for ri in (-2.4, 0.0, 2.4):
                sk.box(hull, f'{name}-rib-{int(side)}-{int(ri*10)}',
                       (c * (65.0 + ri) + px * 8.66 * side, -2.4, s * (65.0 + ri) + pz * 8.66 * side),
                       (0.45, 4.8, 0.45), hmat, color=IRON_DARK, rot_y=-th)
            # Sloped bastion shoulder armor parapet blocks
            sk.box(hull, f'{name}-shld-{int(side)}',
                   (c * 63.0 + px * 6.8 * side, 5.4, s * 63.0 + pz * 6.8 * side),
                   (7.8, 1.1, 1.6), hmat, color=IRON_DARK, rot_y=-th)
    sk.box(glow, f'{name}-prow-lit', (c * 76.62, -1.6, s * 76.62), (0.20, 1.4, 4.6),
           gmat, color=GLOW_AMBER, role='emissive', rot_y=-th)
    _twin_turret(hull, glow, mats, f'{name}-tur', (c * 63.2, 4.8, s * 63.2),
                 th, scale=1.45, detail=detail)
    _watch_spire(hull, glow, mats, f'{name}-watch',
                 (c * 56.2 + px * 8.8, 3.6, s * 56.2 + pz * 8.8),
                 13.6, radius_scale=1.20, detail=max(1, detail - 1))


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. SOLID MONOLITHIC ARMORED STAR-FORTRESS HULL PLATE (r = 0..63.2)
    # =========================================================================
    d_segs = 48 if detail >= 3 else (32 if detail >= 2 else 20)
    arc_segs = 44 if detail >= 3 else (28 if detail >= 2 else 18)

    # Uninterrupted solid foundation disc strictly y <= -5.05 (100% below docking corridor!)
    sk.prism(hull, 'disc-belly-main', (0.0, -9.0, 0.0), 56.5, 62.2, 7.9, d_segs,
             hmat, color=IRON_DARK, bevel=0.25 if detail >= 2 else 0.0)
    sk.prism(hull, 'disc-belly-skirt', (0.0, -13.2, 0.0), 46.0, 56.0, 2.2, d_segs,
             hmat, color=IRON_BASE)
    sk.ring_tube(hull, 'disc-belly-rim', (0.0, -7.8, 0.0), 61.6, 2.8, 3.2,
                 hmat, color=IRON_BASE, segs=d_segs, bevel=0.20 if detail >= 2 else 0.0)

    # Sunken Circular Formal Parade Court floor
    sk.prism(hull, 'court-floor-inner', (0.0, -2.1, 0.0), 32.2, 32.2, 6.2, d_segs,
             hmat, color=IRON_DARK)
    _notched_arc_slab(hull, 'court-floor-outer', 31.4, 39.8, -5.2, 1.0, 9.8,
                      arc_segs, hmat, IRON_DARK)
    sk.ring_tube(hull, 'court-medal-1', (0.0, 1.08, 0.0), 23.5, 1.6, 0.24,
                 hmat, color=STEEL_TRIM, segs=d_segs)
    sk.ring_tube(hull, 'court-red-1', (0.0, 1.12, 0.0), 25.4, 0.85, 0.20,
                 hmat, color=CRIMSON, segs=d_segs)
    sk.ring_tube(hull, 'court-medal-2', (0.0, 1.08, 0.0), 30.8, 1.1, 0.22,
                 hmat, color=IRON_LIGHT, segs=d_segs)
    _notched_arc_slab(hull, 'court-balustrade', 38.0, 40.0, 0.8, 2.7, 9.8,
                      arc_segs, hmat, STEEL_TRIM, bevel_top=0.25 if detail >= 2 else 0.0)
    _notched_arc_slab(hull, 'court-bal-red', 37.6, 38.2, 1.4, 2.2, 9.8,
                      arc_segs, hmat, CRIMSON)
    _radial_windows(glow, 'court-lamps-in', (0.0, 1.9, 0.0), 37.55,
                    48 if detail >= 3 else (28 if detail >= 2 else 16),
                    1.35, 0.56, 0.22, gmat, GLOW_FURNACE, skip_notch_hz=10.4)
    # Honor Parade Court standing lamp-columns (evokes the glowing courtyard grid in concept art!)
    if detail >= 2:
        for ri, r_col in enumerate((21.5, 28.5, 34.8)):
            n_lp = 24 if detail >= 3 else 12
            for li in range(n_lp):
                th = (2.0 * math.pi) * (li / float(n_lp)) + math.pi / float(n_lp)
                lx, lz = r_col * math.cos(th), r_col * math.sin(th)
                if lx > 29.0 and abs(lz) < 10.6:
                    continue
                sk.box(hull, f'court-post-{ri}-{li}', (lx, 1.65, lz), (0.36, 1.35, 0.36), hmat, color=IRON_LIGHT)
                sk.box(glow, f'court-lit-{ri}-{li}', (lx, 2.45, lz), (0.44, 0.36, 0.44),
                       gmat, color=GLOW_AMBER, role='emissive')

    # Terraced Armored Battle-Fortress Rampart Disc (r = 39.4..63.2, notched at |z| >= 9.8)
    _notched_arc_slab(hull, 'rampart-inner', 39.4, 48.6, -5.2, 5.2, 9.8,
                      arc_segs, hmat, IRON_BASE, bevel_top=0.45 if detail >= 2 else 0.0)
    _notched_arc_slab(hull, 'rampart-inner-cap', 40.2, 47.6, 5.0, 5.8, 9.8,
                      arc_segs, hmat, STEEL_TRIM)
    _notched_arc_slab(hull, 'rampart-red-belt', 48.2, 49.0, 3.8, 4.9, 9.8,
                      arc_segs, hmat, CRIMSON)
    _notched_arc_slab(hull, 'rampart-mid', 48.0, 59.6, -5.2, 3.9, 9.8,
                      arc_segs, hmat, IRON_LIGHT, bevel_top=0.35 if detail >= 2 else 0.0)
    _notched_arc_slab(hull, 'rampart-outer-top', 58.6, 63.2, 0.8, 3.3, 9.8,
                      arc_segs, hmat, IRON_BASE, bevel_top=0.40 if detail >= 2 else 0.0)
    _notched_arc_slab(hull, 'rampart-outer-recess', 58.0, 61.8, -3.4, 1.0, 9.8,
                      arc_segs, hmat, RECESS)
    _notched_arc_slab(hull, 'rampart-outer-lip', 58.4, 63.0, -5.4, -3.0, 9.8,
                      arc_segs, hmat, STEEL_TRIM, bevel_top=0.25 if detail >= 2 else 0.0)
    _radial_windows(glow, 'perim-furnace', (0.0, -1.2, 0.0), 61.8,
                    48 if detail >= 3 else (32 if detail >= 2 else 18),
                    2.6, 1.55, 0.65, gmat, GLOW_FURNACE, skip_notch_hz=11.0,
                    notched_arc=(61.8, 9.8, arc_segs))
    _radial_windows(glow, 'perim-amber-hi', (0.0, 2.2, 0.0), 63.2,
                    48 if detail >= 3 else (28 if detail >= 2 else 16),
                    1.8, 0.58, 0.55, gmat, GLOW_AMBER, skip_notch_hz=11.0,
                    notched_arc=(63.2, 9.8, arc_segs))
    _radial_windows(glow, 'rampart-mid-w', (0.0, 4.4, 0.0), 49.0,
                    40 if detail >= 2 else 20,
                    1.6, 0.56, 0.55, gmat, GLOW_AMBER, skip_notch_hz=10.6,
                    notched_arc=(49.0, 9.8, arc_segs))
    _notched_arc_slab(glaze, 'rampart-in-glaze', 39.2, 39.5, 3.1, 4.3, 10.0,
                      arc_segs, zmat, GLAZE_DARK, role='glaze')

    # Dreadnought Deck Superstructure: armored inter-bastion casemate bunkers & terraced battlements
    for deg in (24, 67, 112, 157, 202, 247, 292, 336):
        th = math.radians(deg)
        c, s = math.cos(th), math.sin(th)
        # Skip only if encroaching on the +X notch wall
        if c > 0.0 and abs(s) * 53.0 < 15.5:
            continue
        sk.box(hull, f'deck-bunk-{deg}', (c * 53.5, 5.2, s * 53.5), (7.6, 2.9, 10.2),
               hmat, color=IRON_BASE, bevel=0.18 if detail >= 2 else 0.0, rot_y=-th)
        sk.box(hull, f'deck-bcap-{deg}', (c * 53.2, 6.9, s * 53.2), (5.6, 0.85, 7.6),
               hmat, color=STEEL_TRIM, rot_y=-th)
        sk.box(hull, f'deck-bred-{deg}', (c * 57.4, 5.3, s * 57.4), (0.35, 1.9, 3.2),
               hmat, color=CRIMSON, rot_y=-th)
        sk.box(glow, f'deck-bl-{deg}', (c * 57.48, 5.2, s * 57.48), (0.20, 0.56, 6.6),
               gmat, color=GLOW_FURNACE, role='emissive', rot_y=-th)
        if detail >= 2:
            # Stepped inner parapet armored blockhouses overlooking the Parade Court
            sk.box(hull, f'inner-bh-{deg}', (c * 43.8, 6.8, s * 43.8), (5.8, 2.2, 7.4),
                   hmat, color=IRON_DARK, bevel=0.14, rot_y=-th)
            sk.box(glow, f'inner-bhl-{deg}', (c * 40.82, 6.7, s * 40.82), (0.18, 0.48, 4.6),
                   gmat, color=GLOW_AMBER, role='emissive', rot_y=-th)

    # Radial armored armor ribs, outer buttresses & draped crimson banners every 15 deg
    for i in range(24):
        th = (2.0 * math.pi) * (i / 24.0)
        c, s = math.cos(th), math.sin(th)
        if c > 0.0 and abs(s) * 63.0 < 12.6:
            continue
        sk.box(hull, f'perim-pil-{i}', (c * 62.6, -1.2, s * 62.6), (2.8, 8.8, 2.2),
               hmat, color=IRON_DARK if i % 2 == 0 else IRON_LIGHT,
               bevel=0.14 if detail >= 2 else 0.0, rot_y=-th)
        if i % 2 == 0:
            sk.box(hull, f'perim-ban-{i}', (c * 64.08, -1.2, s * 64.08), (0.28, 6.4, 1.35),
                   hmat, color=CRIMSON, rot_y=-th)
            sk.box(hull, f'perim-brs-{i}', (c * 64.12, 2.1, s * 64.12), (0.30, 0.45, 1.55),
                   hmat, color=BRASS, rot_y=-th)
        if detail >= 2:
            sk.box(hull, f'deck-rib-{i}', (c * 51.0, 4.6, s * 51.0), (16.2, 1.25, 1.65),
                   hmat, color=IRON_DARK, rot_y=-th)
            # Crenellated outer rampart merlons along the rim
            sk.box(hull, f'merlon-{i}', (c * 60.8, 4.1, s * 60.8), (2.4, 1.6, 2.8),
                   hmat, color=STEEL_TRIM if i % 2 == 0 else IRON_BASE, rot_y=-th)

    # 7 Radial Crimson Honor Causeways across the Sunken Parade Court (45..315 deg)
    for deg in (45, 90, 135, 180, 225, 270, 315):
        th = math.radians(deg)
        c, s = math.cos(th), math.sin(th)
        sk.box(hull, f'hon-walk-{deg}', (c * 29.0, 1.25, s * 29.0), (24.0, 0.55, 3.8),
               hmat, color=IRON_LIGHT, rot_y=-th)
        sk.box(hull, f'hon-red-{deg}', (c * 29.0, 1.58, s * 29.0), (23.4, 0.18, 1.8),
               hmat, color=CRIMSON, rot_y=-th)
        if detail >= 2:
            for frac in (0.35, 0.65, 0.90):
                rm = 18.0 + 21.0 * frac
                sk.box(glow, f'hon-lamp-{deg}-{int(frac*10)}', (c * rm, 1.68, s * rm),
                       (0.55, 0.24, 2.6), gmat, color=GLOW_AMBER, role='emissive', rot_y=-th)
    sk.box(hull, 'hon-walk-0', (24.0, 1.25, 0.0), (15.2, 0.55, 4.4), hmat, color=IRON_LIGHT)
    sk.box(hull, 'hon-red-0', (24.0, 1.58, 0.0), (14.6, 0.18, 2.2), hmat, color=CRIMSON)

    # =========================================================================
    # 2. TOWERING 5-TIER CENTRAL ARMORED COMMAND CITADEL KEEP (r = 18 -> y = +50.4)
    # =========================================================================
    # Tier 1: Colossal Octagonal Armored Keep Base (y = 0..+11.5)
    sk.prism(hull, 'keep-t1', (0.0, 5.6, 0.0), 18.0, 15.6, 11.4, 8, hmat,
             color=IRON_BASE, bevel=0.35 if detail >= 2 else 0.0)
    sk.prism(hull, 'keep-t1-collar', (0.0, 11.6, 0.0), 16.0, 14.6, 1.4, 8, hmat, color=STEEL_TRIM)
    for i in range(8):
        th = (math.pi * 0.25) * i
        c, s = math.cos(th), math.sin(th)
        sk.box(hull, f'keep-but-{i}', (c * 16.0, 5.8, s * 16.0), (3.8, 11.4, 4.2),
               hmat, color=IRON_LIGHT if i % 2 == 0 else IRON_DARK,
               bevel=0.16 if detail >= 2 else 0.0, rot_y=-th)
        if i % 2 == 0:
            sk.box(hull, f'keep-ban-{i}', (c * 17.95, 7.2, s * 17.95), (0.30, 7.0, 2.3),
                   hmat, color=CRIMSON, rot_y=-th)
            sk.box(hull, f'keep-bbr-{i}', (c * 18.02, 10.8, s * 18.02), (0.34, 0.55, 2.6),
                   hmat, color=BRASS, rot_y=-th)
            sk.box(hull, f'keep-gate-{i}', (c * 18.05, 2.4, s * 18.05), (0.8, 3.2, 2.8),
                   hmat, color=RECESS, rot_y=-th)
            sk.box(glow, f'keep-glit-{i}', (c * 18.35, 2.4, s * 18.35), (0.22, 2.2, 2.0),
                   gmat, color=GLOW_FURNACE, role='emissive', rot_y=-th)
        else:
            _watch_spire(hull, glow, mats, f'keep-tur-{i}', (c * 14.8, 11.4, s * 14.8),
                         10.4, radius_scale=0.98, detail=max(1, detail - 1))
    _radial_windows(glow, 'keep-w1', (0.0, 6.8, 0.0), 16.55, 24 if detail >= 2 else 12,
                    1.0, 0.65, 0.46, gmat, GLOW_AMBER, sides=8)

    # Tier 2: Gothic-Brutalist Ribbed Mid Armored Command Bastion (y = 11.8..21.8)
    sk.prism(hull, 'keep-t2', (0.0, 16.8, 0.0), 13.8, 12.2, 10.0, 8, hmat,
             color=IRON_LIGHT, bevel=0.28 if detail >= 2 else 0.0)
    sk.prism(hull, 'keep-t2-belt', (0.0, 16.8, 0.0), 13.6, 13.2, 1.3, 8, hmat, color=IRON_DARK)
    sk.prism(hull, 'keep-t2-cap', (0.0, 22.0, 0.0), 12.4, 11.0, 1.2, 8, hmat, color=STEEL_TRIM)
    for i in range(8):
        th = (math.pi * 0.25) * i
        c, s = math.cos(th), math.sin(th)
        sk.box(hull, f'keep-t2-rib-{i}', (c * 12.6, 17.0, s * 12.6),
               (2.4, 10.2, 2.4), hmat, color=IRON_BASE if i % 2 == 0 else IRON_DARK, rot_y=-th)
        if i % 2 == 0:
            sk.box(hull, f'keep-t2-red-{i}', (c * 13.86, 17.0, s * 13.86),
                   (0.26, 7.6, 1.5), hmat, color=CRIMSON, rot_y=-th)
            sk.box(glow, f'keep-t2-vslit-{i}', (c * 13.90, 17.0, s * 13.90),
                   (0.16, 6.2, 0.28), gmat, color=GLOW_FURNACE, role='emissive', rot_y=-th)
    _radial_windows(glow, 'keep-w2a', (0.0, 14.5, 0.0), 13.37, 16 if detail >= 2 else 8,
                    0.95, 0.58, 0.46, gmat, GLOW_AMBER, sides=8)
    _radial_windows(glow, 'keep-w2b', (0.0, 19.4, 0.0), 12.58, 16 if detail >= 2 else 8,
                    0.85, 0.56, 0.46, gmat, GLOW_FURNACE, sides=8)

    # Tier 3: Upper Fleet Tactical Tower with 8 vertical brutalist armor pilasters (y = 22.0..31.4)
    sk.prism(hull, 'keep-t3', (0.0, 26.7, 0.0), 10.2, 8.8, 9.4, 8, hmat,
             color=IRON_BASE, bevel=0.22 if detail >= 2 else 0.0)
    sk.prism(hull, 'keep-t3-cap', (0.0, 31.6, 0.0), 9.0, 8.0, 1.2, 8, hmat, color=IRON_DARK)
    for i in range(8):
        th = (math.pi * 0.25) * i
        sk.box(hull, f'keep-t3-fin-{i}', (math.cos(th) * 9.1, 26.8, math.sin(th) * 9.1),
               (2.0, 9.4, 1.9), hmat, color=STEEL_TRIM if i % 2 == 1 else IRON_LIGHT, rot_y=-th)
    _radial_windows(glow, 'keep-w3', (0.0, 27.8, 0.0), 9.34, 16 if detail >= 2 else 8,
                    0.82, 0.65, 0.44, gmat, GLOW_AMBER, sides=8)

    # Tier 4: Supreme Fleet Overwatch & Brass Honor Gallery (y = 31.8..39.8)
    sk.prism(hull, 'keep-t4', (0.0, 35.8, 0.0), 7.5, 6.0, 8.0, 8, hmat,
             color=IRON_LIGHT, bevel=0.18 if detail >= 2 else 0.0)
    sk.prism(hull, 'keep-t4-brass', (0.0, 39.5, 0.0), 6.6, 5.9, 1.6, 8, hmat, color=BRASS)
    for i in range(4):
        th = (math.pi * 0.5) * i
        sk.box(hull, f'keep-t4-red-{i}', (math.cos(th) * 6.85, 35.6, math.sin(th) * 6.85),
               (0.28, 5.8, 1.35), hmat, color=CRIMSON, rot_y=-th)
        sk.box(hull, f'keep-t4-pil-{i}', (math.cos(th + math.pi * 0.25) * 6.6, 36.2,
                                          math.sin(th + math.pi * 0.25) * 6.6),
               (1.6, 8.6, 1.6), hmat, color=IRON_DARK, rot_y=-(th + math.pi * 0.25))
    _radial_windows(glow, 'keep-w4', (0.0, 37.0, 0.0), 6.53, 12 if detail >= 2 else 6,
                    0.75, 0.72, 0.44, gmat, GLOW_FURNACE, sides=8)

    # Tier 5: Imperial Brass Honor Crown & Command Spire reaching y = +51.0!
    sk.prism(hull, 'keep-t5', (0.0, 42.2, 0.0), 5.2, 3.8, 4.4, 8, hmat,
             color=IRON_DARK, bevel=0.14 if detail >= 2 else 0.0)
    sk.prism(hull, 'keep-t5-crown', (0.0, 44.6, 0.0), 4.1, 3.0, 1.5, 8, hmat, color=BRASS)
    _radial_windows(glow, 'keep-w5', (0.0, 42.4, 0.0), 4.44, 8, 0.65, 0.78, 0.40, gmat, GLOW_AMBER, sides=8)
    _seg_strut(hull, 'keep-spire', (0.0, 44.4, 0.0), (0.0, 51.0, 0.0),
               1.25, hmat, color=BRASS, sides=8, step=2.0, detail=detail)
    sk.prism(hull, 'keep-spire-finial', (0.0, 50.6, 0.0), 0.95, 0.65, 0.70, 8, hmat, color=BRASS)
    sk.prism(glow, 'keep-beacon-lit', (0.0, 49.6, 0.0), 0.68, 0.68, 1.4, 8,
             gmat, color=GLOW_AMBER, role='emissive')
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        _seg_strut(hull, f'keep-needle-{i}',
                   (math.cos(th) * 3.3, 43.4, math.sin(th) * 3.3),
                   (math.cos(th) * 3.3, 47.8, math.sin(th) * 3.3),
                   0.48, hmat, color=BRASS, sides=6, step=2.0, detail=detail)

    # =========================================================================
    # 3. SEVEN RADIATING ARMORED ARROWHEAD DEFENSE BASTIONS (r -> 76.5)
    # =========================================================================
    for deg in (45, 90, 135, 180, 225, 270, 315):
        _arrowhead_bastion(hull, glow, mats, f'bast-{deg}', math.radians(deg), detail=detail)

    # =========================================================================
    # 4. STEPPED ARMORED VENTRAL CITADEL KEEL (y = -13.0 -> -38.8)
    # =========================================================================
    keel_tiers = [
        (-16.0, 36.0, 45.0, 4.6, IRON_DARK,  True,  GLOW_FURNACE),
        (-20.4, 24.0, 33.0, 4.8, IRON_BASE,  False, GLOW_AMBER),
        (-25.0, 16.5, 22.5, 4.8, IRON_LIGHT, True,  GLOW_FURNACE),
        (-29.6, 11.2, 15.2, 4.8, IRON_BASE,  True,  GLOW_AMBER),
        (-34.0,  6.2, 10.2, 4.6, IRON_DARK,  False, GLOW_FURNACE),
        (-37.2,  2.2,  5.6, 2.8, STEEL_TRIM, False, GLOW_FURNACE),
    ]
    for idx, (ky, r1, r2, kh, col, lit, gcol) in enumerate(keel_tiers):
        sk.prism(hull, f'vkeel-t{idx}', (0.0, ky, 0.0), r1, r2, kh,
                 16 if detail >= 2 else 8, hmat, color=col, bevel=0.18 if detail >= 2 else 0.0)
        if lit:
            _radial_windows(glow, f'vkeel-w{idx}', (0.0, ky, 0.0), (r1 + r2) * 0.5 + 0.25,
                            16 if detail >= 2 else 8, 1.6, 0.68, 0.22, gmat, gcol)
    if detail >= 2:
        for i in range(8):
            th = (math.pi * 0.25) * i
            _seg_strut(hull, f'vkeel-rib-{i}',
                       (math.cos(th) * 14.0, -29.0, math.sin(th) * 14.0),
                       (math.cos(th) * 52.0, -11.5, math.sin(th) * 52.0),
                       2.4, hmat, color=STEEL_TRIM, sides=4, step=2.8, detail=detail)
    sk.prism(glow, 'vkeel-lamp', (0.0, -38.8, 0.0), 1.4, 0.6, 1.2, 8, gmat,
             color=GLOW_FURNACE, role='emissive')

    # =========================================================================
    # 5. +X ARMORED NAVAL DRYDOCK NOTCH (Carved Fortress Slip, x = +32..+76)
    #    COMPLETELY OPEN SKY OVERHEAD! Sculpted terraced shoulders integrate
    #    seamlessly into the circular rampart disc!
    # =========================================================================
    # Massive Fortified Blast-Door Bulkhead sealing the inner end (strictly x <= 32.5!)
    sk.box(hull, 'notch-bulkhead', (30.8, 2.4, 0.0), (3.2, 15.6, 22.8),
           hmat, color=IRON_BASE, bevel=0.22 if detail >= 2 else 0.0)
    sk.box(hull, 'notch-bh-cap', (30.8, 10.6, 0.0), (3.8, 1.4, 24.0), hmat, color=STEEL_TRIM)
    sk.box(hull, 'notch-bh-crest', (30.8, 12.2, 0.0), (3.0, 2.0, 12.0), hmat, color=IRON_DARK)
    sk.box(hull, 'notch-bh-brass', (32.15, 6.8, 0.0), (0.85, 1.6, 13.6), hmat, color=BRASS)
    for sz in (-8.2, 8.2):
        sk.box(hull, f'notch-bh-ban-{int(sz)}', (32.42, 2.2, sz), (0.30, 11.4, 2.4),
               hmat, color=CRIMSON)
    sk.box(hull, 'notch-gate-rec', (32.25, -1.2, 0.0), (0.60, 7.0, 12.2), hmat, color=RECESS)
    sk.box(glow, 'notch-gate-lit', (32.60, -1.2, 0.0), (0.18, 5.2, 9.8), gmat,
           color=GLOW_FURNACE, role='emissive')
    for bz in (-3.0, 0.0, 3.0):
        sk.box(hull, f'notch-bar-{int(bz*10)}', (32.62, -1.2, bz), (0.20, 6.6, 0.50),
               hmat, color=IRON_DARK)

    # Flanking Sculpted Terraced Armored Drydock Mole Walls (inner |z| >= 9.85!)
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        # Lower armored casemate wall (inner face |z| = 9.85, blends into disc mass)
        _seg_box(hull, f'notch-wall-lo-{s_tag}', (53.8, -0.6, side * 12.65), (44.0, 10.8, 5.6),
                 hmat, color=IRON_BASE, step=2.8, detail=detail)
        # Stepped sloped upper parapet tier (steps back to |z| = 11.0 for brutalist V-silhouette!)
        _seg_box(hull, f'notch-wall-hi-{s_tag}', (53.8, 6.8, side * 13.85), (43.6, 4.2, 5.7),
                 hmat, color=IRON_LIGHT, step=2.8, detail=detail)
        _seg_box(hull, f'notch-cornice-{s_tag}', (53.8, 9.2, side * 14.0), (44.4, 0.9, 6.2),
                 hmat, color=STEEL_TRIM, step=2.8, detail=detail)
        # Sculpted angled outer cheek glacis blending the drydock mole arms into the fortress disc!
        sk.box(hull, f'notch-cheek-a-{s_tag}', (48.0, 5.2, side * 18.0), (24.0, 5.6, 4.4),
               hmat, color=IRON_DARK, bevel=0.18 if detail >= 2 else 0.0,
               rot_y=math.radians(14 * side))
        sk.box(hull, f'notch-cheek-b-{s_tag}', (63.5, 4.2, side * 17.6), (16.0, 6.4, 3.8),
               hmat, color=IRON_BASE, bevel=0.16 if detail >= 2 else 0.0,
               rot_y=math.radians(-16 * side))
        _seg_box(hull, f'notch-red-{s_tag}', (53.8, 4.8, side * 10.75), (43.0, 0.95, 0.45),
                 hmat, color=CRIMSON, step=2.8, detail=detail)
        _seg_box(hull, f'notch-mole-foot-{s_tag}', (66.5, -8.2, side * 13.2), (19.0, 6.6, 7.0),
                 hmat, color=IRON_DARK, step=2.8, detail=detail)
        # Blazing Blast-Furnace Orange Horizontal Structural Ribs inside drydock!
        sk.box(glow, f'notch-frib-hi-{s_tag}', (53.8, 3.0, side * 9.82), (41.6, 0.48, 0.18),
               gmat, color=GLOW_FURNACE, role='emissive')
        sk.box(glow, f'notch-frib-lo-{s_tag}', (53.8, -2.8, side * 9.82), (41.6, 0.48, 0.18),
               gmat, color=GLOW_FURNACE, role='emissive')
        for bi, bx in enumerate((38.0, 47.0, 56.0, 65.0, 73.0)):
            sk.box(hull, f'notch-rib-{s_tag}-{bi}', (bx, 2.0, side * 10.1), (2.0, 14.0, 0.65),
                   hmat, color=IRON_DARK)
            sk.box(glow, f'notch-vrib-{s_tag}-{bi}', (bx, 0.4, side * 9.75), (0.36, 7.6, 0.16),
                   gmat, color=GLOW_FURNACE, role='emissive')
            if bx >= 63.0:
                sk.box(hull, f'notch-xban-{s_tag}-{bi}', (bx, 1.5, side * 16.9), (1.8, 9.6, 0.30),
                       hmat, color=CRIMSON)
        if detail >= 2:
            n_w = 16 if detail >= 3 else 10
            for ri, wy in enumerate((-1.0, 1.2)):
                sk.window_strip_line(glow, f'notch-w-{s_tag}-{ri}',
                                     (35.5, wy, side * 9.80), (72.0, wy, side * 9.80),
                                     n_w, 0.78, 0.36, 0.16, gmat, GLOW_AMBER)
        # Twin Heavy Naval Rail-Turrets perched HIGH on flanking casemates (y = +9.6)!
        for ti, tx in enumerate((45.0, 60.5)):
            t_yaw = math.radians(28 if side > 0 else -28)
            _twin_turret(hull, glow, mats, f'notch-tur-{s_tag}-{ti}',
                         (tx, 9.4, side * 14.0), t_yaw, scale=1.00, detail=detail)
        # Sentinel Watch-Towers framing the Drydock Notch Mouth (x = +72, |z| = 15)!
        sk.box(hull, f'notch-mouth-ped-{s_tag}', (72.0, 1.5, side * 15.0), (7.2, 16.6, 6.8),
               hmat, color=IRON_DARK, bevel=0.18 if detail >= 2 else 0.0)
        sk.box(hull, f'notch-mouth-ban-{s_tag}', (75.65, 1.2, side * 15.0), (0.28, 10.4, 2.2),
               hmat, color=CRIMSON)
        _watch_spire(hull, glow, mats, f'notch-watch-{s_tag}',
                     (72.0, 9.6, side * 15.0), 14.8, radius_scale=1.35, detail=detail)

    # Illuminated Armored Naval Berth Deck centered at (45.6, -5.1, 0.0) (ALL verts y <= -4.85!)
    _seg_box(hull, 'berth-deck-base', (54.0, -7.2, 0.0), (45.0, 3.8, 22.0),
             hmat, color=IRON_DARK, step=2.8, detail=detail)
    _seg_box(hull, 'berth-deck-slab', (52.5, -5.18, 0.0), (41.0, 0.36, 17.6),
             hmat, color=IRON_LIGHT, step=2.8, detail=detail)
    sk.box(hull, 'pad-trim-n', (45.6, -4.98, 5.4), (12.8, 0.20, 0.72), hmat, color=CRIMSON)
    sk.box(hull, 'pad-trim-s', (45.6, -4.98, -5.4), (12.8, 0.20, 0.72), hmat, color=CRIMSON)
    sk.box(hull, 'pad-trim-w', (39.4, -4.98, 0.0), (0.72, 0.20, 11.5), hmat, color=CRIMSON)
    sk.box(hull, 'pad-trim-e', (51.8, -4.98, 0.0), (0.72, 0.20, 11.5), hmat, color=CRIMSON)
    sk.box(glow, 'pad-glow-n', (45.6, -4.95, 4.86), (11.4, 0.20, 0.28), gmat, color=GLOW_FURNACE, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -4.95, -4.86), (11.4, 0.20, 0.28), gmat, color=GLOW_FURNACE, role='emissive')
    sk.box(glow, 'pad-glow-w', (39.9, -4.95, 0.0), (0.28, 0.20, 10.0), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.3, -4.95, 0.0), (0.28, 0.20, 10.0), gmat, color=GLOW_AMBER, role='emissive')
    for ci, cx in enumerate((56.0, 60.5, 65.0, 69.5, 73.5)):
        sk.box(glow, f'pad-lead-{ci}', (cx, -4.96, 0.0), (1.9, 0.20, 0.66), gmat,
               color=GLOW_FURNACE if ci % 2 == 0 else GLOW_AMBER, role='emissive')

    # =========================================================================
    # 6. HEAVY VENTRAL POINT-DEFENSE ARMORED COLLAR (RIMWARD_RING_GROUP)
    # =========================================================================
    ring_y = -18.0
    ring_r = 48.0
    rr_segs = 48 if detail >= 3 else (32 if detail >= 2 else 18)
    sk.ring_tube(rhull, 'pd-collar-main', (0.0, 0.0, 0.0), ring_r, 5.2, 3.4,
                 hmat, color=IRON_BASE, segs=rr_segs, bevel=0.28 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'pd-collar-top', (0.0, 1.95, 0.0), ring_r, 3.8, 0.65,
                 hmat, color=STEEL_TRIM, segs=rr_segs)
    sk.ring_tube(rhull, 'pd-collar-red', (0.0, 1.35, 0.0), ring_r + 2.66, 0.30, 0.65,
                 hmat, color=CRIMSON, segs=rr_segs)
    sk.ring_tube(rhull, 'pd-collar-bot', (0.0, -1.95, 0.0), ring_r, 4.0, 0.65,
                 hmat, color=IRON_DARK, segs=rr_segs)
    sk.ring_tube(rhull, 'pd-collar-hub', (0.0, 0.0, 0.0), 28.0, 3.8, 3.0,
                 hmat, color=IRON_DARK, segs=24 if detail >= 2 else 12)
    sk.ring_tube(rglow, 'pd-collar-furnace', (0.0, -0.35, 0.0), ring_r + 2.68, 0.22, 0.50,
                 gmat, color=GLOW_FURNACE, segs=36 if detail >= 2 else 18)

    for i in range(8):
        th = (2.0 * math.pi) * (i / 8.0) + math.pi / 8.0
        cx_s, cz_s = math.cos(th), math.sin(th)
        sk.box(rhull, f'pd-spoke-{i}', (cx_s * 38.0, 0.0, cz_s * 38.0),
               (20.5, 2.2, 2.8), hmat, color=STEEL_TRIM,
               bevel=0.14 if detail >= 2 else 0.0, rot_y=-th)

    for i in range(8):
        th = (2.0 * math.pi) * (i / 8.0)
        cx_p, cz_p = math.cos(th), math.sin(th)
        px, pz = cx_p * ring_r, cz_p * ring_r
        sk.box(rhull, f'pd-cas-{i}', (px, 0.0, pz), (7.8, 4.8, 10.6), hmat,
               color=IRON_LIGHT if i % 2 == 0 else IRON_BASE,
               bevel=0.22 if detail >= 2 else 0.0, rot_y=-th)
        sk.box(rhull, f'pd-brs-{i}', (px, 2.65, pz), (4.6, 0.72, 6.2), hmat,
               color=BRASS if i % 2 == 0 else CRIMSON, rot_y=-th)
        sk.box(rhull, f'pd-keel-{i}', (px, -2.75, pz), (5.2, 0.90, 7.0), hmat,
               color=IRON_DARK, rot_y=-th)
        sk.box(rglow, f'pd-slit-{i}', (cx_p * (ring_r + 3.96), 0.1, cz_p * (ring_r + 3.96)),
               (0.24, 1.15, 7.2), gmat, color=GLOW_FURNACE if i % 2 == 0 else GLOW_AMBER,
               role='emissive', rot_y=-th)
        if detail >= 2:
            px_t, pz_t = -cz_p, cx_p
            for side in (-1.3, 1.3):
                p0 = (cx_p * (ring_r + 3.4) + px_t * side, -0.8, cz_p * (ring_r + 3.4) + pz_t * side)
                p1 = (cx_p * (ring_r + 7.2) + px_t * side, -1.6, cz_p * (ring_r + 7.2) + pz_t * side)
                sk.strut(rhull, f'pd-gun-{i}-{int(side*10)}', p0, p1, 0.52, hmat,
                         color=STEEL_TRIM, sides=6)

    return {'ring_y': ring_y, 'beacon_y': 51.0, 'mega': True}
