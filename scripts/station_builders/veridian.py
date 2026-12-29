"""Veridian Combine orbital mega-station — Sprawling Flat Hexagonal Corporate Mega-Campus.

Visual charter: docs/FactionExamples/01-veridian-combine-station.png
Palette harmony: scripts/ship_skins/veridian.py
  - Primary graphite armor:  #2D383E / #3C4A52 / #212A2F
  - Pale structural alloy:   #889D98 / #687D78
  - Dark mechanical recess:  #171E22
  - Muted emerald trim:      #4B967C
  - Survey bay & window HDR: #A6F2D4 (mint-white), #56CFA0 (emerald),
                             #E6BD6A (amber dock approach markers)
  - Survey glass canopy:     #3E826E (reflective emerald-slate glaze)

Bespoke Archetype — Asymmetric Horizontal Hexagonal Corporate City-Grid:
  1. 21+ Interlocked Chamfered Hexagonal Deck Plazas sprawling organically across
     x:[-80,+78], z:[-80,+78] as a dense multi-level horizontal corporate honeycomb
     campus (terraced slab y:[-14,+15]), connected by broad emerald-glazed concourse
     skybridges and hung with asymmetric ventral extraction hangars & survey spire.
  2. Dramatic Off-Center Corporate Registry Ziggurat Spire at (-14, 0, -16) soaring
     to y = +48.5 (beacon_y = 49.0), paired with asymmetric corner survey/relay
     towers (-34, +26) and (-42, -45) and a slender central telemetry mast at (0, 0).
  3. Colossal Industrial Ore-Silo Tank Farm: 33 tall pale-alloy extraction silos
     packed densely in two main -Z refinery batteries plus a Customs silo ridge.
  4. Staggered Angled Hexagonal Emerald-Glass Collector Arrays fanning across the
     +Z / -X survey wing, plus 8 multi-fingered corporate freighter piers.
  5. Asymmetric Open +X Corporate Freight-Terminal Apron: wide cantilevered landing
     deck centered at (45.6, -5.05, 0.0) with completely open sky overhead, flanked
     asymmetrically by a tall emerald-glass Customs & Audit Complex on -Z (z <= -11.2)
     and a low hexagonal Survey Annex with angled collector arrays on +Z (z >= +11.4).
  6. High-Altitude Corporate Orbital Survey & Telemetry Radar Carousel (RIMWARD_RING_GROUP
     at ring_y = +34.0, r <= 15.5, local y in [-2.6, +5.4]) spinning crisply atop the
     central telemetry hub — ZERO giant halo rings.
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

# Exact Veridian palette harmony (calibrated for Three.js ACES + UnrealBloom emissiveIntensity 2.35)
GRAPHITE   = '#2D383E'
GRAPH_HI   = '#3C4A52'
GRAPH_LO   = '#212A2F'
RECESS     = '#171E22'
ALLOY      = '#889D98'
ALLOY_DIM  = '#687D78'
EMERALD    = '#4B967C'
GLOW_MINT  = '#6FD9B5'
GLOW_EMER  = '#3EA882'
GLOW_AMBER = '#D9AD58'
GLAZE_EMER = '#285C4E'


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
                bmesh.ops.bisect_plane(
                    bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                    plane_co=co, plane_no=no, clear_inner=False, clear_outer=False,
                )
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
            sides=6, detail=3, step=2.4):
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


def _poly_r(radius, sides, th, rot_y=0.0):
    """Exact distance from center to the perimeter of Blender create_cone(segments=sides)
    rotated by brot_y(rot_y) at station-space angle th = atan2(z, x)."""
    n = max(3, int(sides))
    step = (2.0 * math.pi) / float(n)
    # Blender create_cone: N%4==2 -> faces at k*step; N%4==0 -> faces at (k+0.5)*step.
    # brot_y(rot_y) shifts station-space angles by -rot_y.
    face0 = -float(rot_y) + (0.0 if (n % 4 == 2) else step * 0.5)
    delta = ((th - face0 + step * 0.5) % step) - step * 0.5
    return float(radius) * math.cos(math.pi / float(n)) / max(0.2, math.cos(delta))


def _radial_windows(glow, name, cx, cy, cz, radius, count, win_w, win_h, win_d, mat, color,
                    offset=0.0, sides=None, rot_y=0.0):
    for i in range(int(count)):
        th = offset + (2.0 * math.pi) * (i / float(count))
        r = _poly_r(radius, sides, th, rot_y=rot_y) if sides is not None else float(radius)
        x = cx + r * math.cos(th)
        z = cz + r * math.sin(th)
        sk.box(glow, f'{name}-{i}', (x, cy, z), (win_d, win_h, win_w),
               mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


# ---------------------------------------------------------------------------
# Veridian architectural modules
# ---------------------------------------------------------------------------

def _hex_plaza(hull, glow, glaze, mats, name, loc, radius, height,
               detail=3, rot_y=0.0, roof_penthouse=True, sub_keel=0.0):
    """Multi-tiered chamfered hexagonal Veridian corporate plaza block."""
    cx, cy, cz = loc
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    bev = 0.22 if detail >= 2 else 0.0

    sk.prism(hull, f'{name}-base', (cx, cy - height * 0.34, cz),
             radius * 0.86, radius * 0.96, height * 0.34, 6, hmat,
             color=GRAPH_LO, bevel=0.0, rot_y=rot_y)
    _sprism(hull, f'{name}-core', (cx, cy, cz),
            radius, radius * 0.98, height * 0.50, 6, hmat,
            color=GRAPHITE, bevel=bev, rot_y=rot_y, detail=detail)
    sk.prism(hull, f'{name}-cornice', (cx, cy + height * 0.28, cz),
             radius * 1.04, radius * 0.97, height * 0.14, 6, hmat,
             color=ALLOY_DIM, bevel=bev * 0.35 if detail >= 3 else 0.0, rot_y=rot_y)
    sk.prism(hull, f'{name}-trim', (cx, cy + height * 0.36, cz),
             radius * 0.90, radius * 0.89, height * 0.07, 6, hmat,
             color=EMERALD, rot_y=rot_y)
    sk.prism(hull, f'{name}-roof', (cx, cy + height * 0.44, cz),
             radius * 0.84, radius * 0.78, height * 0.16, 6, hmat,
             color=GRAPH_HI, bevel=0.0, rot_y=rot_y)

    if roof_penthouse and detail >= 2:
        sk.prism(hull, f'{name}-pent', (cx, cy + height * 0.58, cz),
                 radius * 0.54, radius * 0.48, height * 0.18, 6, hmat,
                 color=GRAPH_LO, bevel=0.0, rot_y=rot_y)
        sk.prism(hull, f'{name}-pcap', (cx, cy + height * 0.69, cz),
                 radius * 0.42, radius * 0.38, height * 0.07, 6, hmat,
                 color=ALLOY_DIM, rot_y=rot_y)
        if detail >= 3 and radius >= 10.0:
            for ri in range(3):
                rang = -rot_y + (2.0 * math.pi / 3.0) * ri
                rx = cx + math.cos(rang) * (radius * 0.62)
                rz = cz + math.sin(rang) * (radius * 0.62)
                sk.box(hull, f'{name}-hvac{ri}', (rx, cy + height * 0.49, rz),
                       (radius * 0.18, 0.78, radius * 0.12), hmat, color=ALLOY_DIM, rot_y=-rang)

    if sub_keel > 1.0:
        _sprism(hull, f'{name}-keel1', (cx, cy - height * 0.5 - sub_keel * 0.35, cz),
                radius * 0.56, radius * 0.78, sub_keel * 0.70, 6, hmat,
                color=GRAPH_LO, bevel=0.0, rot_y=rot_y, detail=detail)
        sk.prism(hull, f'{name}-keel2', (cx, cy - height * 0.5 - sub_keel * 0.85, cz),
                 radius * 0.24, radius * 0.52, sub_keel * 0.38, 6, hmat,
                 color=GRAPHITE, rot_y=rot_y)
        if detail >= 2:
            r_kw = radius * (0.56 + (0.78 - 0.56) * ((0.70 - 0.32) / 0.70))
            _radial_windows(glow, f'{name}-kw', cx, cy - height * 0.5 - sub_keel * 0.32, cz,
                            r_kw, 6, radius * 0.34, 0.45, 0.46, gmat, GLOW_EMER,
                            offset=-rot_y, sides=6, rot_y=rot_y)

    # Glazed emerald curtain walls + double-deck corporate office windows
    # Blender create_cone(6) with brot_y(rot_y) has flat face normals at -rot_y + k*pi/3
    # and vertices at -rot_y + k*pi/3 + pi/6.
    apothem = radius * 0.988 * math.cos(math.pi / 6.0)
    face_w = radius * 0.72
    for i in range(6):
        ang = -rot_y + (math.pi / 3.0) * i
        nx, nz = math.cos(ang), math.sin(ang)
        tx, tz = -nz, nx
        sk.box(glaze, f'{name}-gz{i}',
               (cx + nx * (apothem - 0.02), cy + height * 0.02, cz + nz * (apothem - 0.02)),
               (0.28, height * 0.28, face_w * 0.90), zmat, color=GLAZE_EMER, rot_y=-ang)
        if detail >= 2:
            cols = 4 if (detail >= 3 and radius >= 10.0) else 3
            rows = (-0.08, 0.09) if (detail >= 3 and radius >= 10.0) else (0.01,)
            for ri, ry in enumerate(rows):
                p0 = (cx + nx * (apothem + 0.01) - tx * (face_w * 0.35),
                      cy + height * ry,
                      cz + nz * (apothem + 0.01) - tz * (face_w * 0.35))
                p1 = (cx + nx * (apothem + 0.01) + tx * (face_w * 0.35),
                      cy + height * ry,
                      cz + nz * (apothem + 0.01) + tz * (face_w * 0.35))
                sk.window_strip_line(
                    glow, f'{name}-w{i}r{ri}', p0, p1, cols,
                    0.34, height * 0.062, face_w * 0.11, gmat,
                    GLOW_MINT if (i + ri) % 2 == 0 else GLOW_EMER, rot_y=-ang,
                )
            vang = -rot_y + (math.pi / 3.0) * i + (math.pi / 6.0)
            vx, vz = math.cos(vang) * (radius * 0.94), math.sin(vang) * (radius * 0.94)
            sk.box(hull, f'{name}-pil{i}', (cx + vx, cy, cz + vz),
                   (0.90, height * 0.78, 0.90), hmat, color=ALLOY_DIM, rot_y=-vang)
        else:
            sk.box(glow, f'{name}-wl{i}',
                   (cx + nx * (apothem + 0.01), cy + height * 0.02, cz + nz * (apothem + 0.01)),
                   (0.34, height * 0.14, face_w * 0.78), gmat,
                   color=GLOW_MINT if i % 2 == 0 else GLOW_EMER, role='emissive', rot_y=-ang)


def _concourse_bridge(hull, glow, glaze, mats, name, p0, p1, width, height, detail=3):
    """Broad pressurized emerald-glazed corporate skybridge linking two hex plazas."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    x0, y0, z0 = p0
    x1, y1, z1 = p1
    dx, dz = x1 - x0, z1 - z0
    length = math.hypot(dx, dz)
    if length < 0.5:
        return
    ang = math.atan2(dz, dx)
    mx, my, mz = (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5
    px, pz = -math.sin(ang), math.cos(ang)

    _sbox(hull, f'{name}-core', (mx, my, mz), (length, height, width),
          hmat, color=GRAPHITE, bevel=0.0, rot_y=-ang, detail=detail)
    _sbox(hull, f'{name}-roof', (mx, my + height * 0.52, mz), (length * 0.96, height * 0.22, width * 0.84),
          hmat, color=GRAPH_HI, rot_y=-ang, detail=detail)
    _sbox(hull, f'{name}-keel', (mx, my - height * 0.54, mz), (length * 0.92, height * 0.30, width * 0.68),
          hmat, color=GRAPH_LO, rot_y=-ang, detail=detail)
    sk.box(hull, f'{name}-col', (mx, my + 0.1, mz), (2.2, height * 1.18, width * 1.14),
           hmat, color=ALLOY_DIM, rot_y=-ang)
    sk.box(hull, f'{name}-em', (mx, my + height * 0.62, mz), (2.3, 0.32, width * 1.16),
           hmat, color=EMERALD, rot_y=-ang)
    for side in (-1.0, 1.0):
        ox, oz = px * (width * 0.495) * side, pz * (width * 0.495) * side
        sk.box(glaze, f'{name}-gz{int(side)}', (mx + ox, my + 0.1, mz + oz),
               (length * 0.78, height * 0.30, 0.24), zmat, color=GLAZE_EMER, rot_y=-ang)
        if detail >= 2:
            ux, uz = math.cos(ang), math.sin(ang)
            n_bw = max(2, min(4, int(length / 5.5)))
            span = length * 0.32
            p_a = (mx - ux * span + ox, my + 0.1, mz - uz * span + oz)
            p_b = (mx + ux * span + ox, my + 0.1, mz + uz * span + oz)
            sk.window_strip_line(glow, f'{name}-gw{int(side)}', p_a, p_b, n_bw,
                                 0.85, height * 0.09, 0.32, gmat, GLOW_EMER, rot_y=-ang)
        else:
            sk.box(glow, f'{name}-gl{int(side)}', (mx + ox, my + 0.1, mz + oz),
                   (length * 0.50, height * 0.08, 0.32), gmat, color=GLOW_EMER, role='emissive', rot_y=-ang)


def _freighter_pier(hull, glow, glaze, mats, name, start, direction_rad, length,
                    width, height, detail=3, twin_berth=False):
    """Multi-fingered Veridian corporate freighter pier jutting from an outer hex plaza."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    dx, dz = math.cos(direction_rad), math.sin(direction_rad)
    px, pz = -dz, dx
    sx, sy, sz = start
    mx = sx + dx * (length * 0.5)
    mz = sz + dz * (length * 0.5)

    _sbox(hull, f'{name}-spine', (mx, sy, mz), (length, height, width),
          hmat, color=GRAPHITE, bevel=0.12 if detail >= 3 else 0.0, rot_y=-direction_rad, detail=detail)
    sk.box(hull, f'{name}-keel', (mx, sy - height * 0.56, mz),
           (length * 0.86, height * 0.30, width * 0.62),
           hmat, color=GRAPH_LO, rot_y=-direction_rad)
    n_caps = max(2, int(length / 4.4)) if detail >= 2 else 2
    for i in range(n_caps):
        frac = (i + 0.5) / float(n_caps)
        cx, cz = sx + dx * (length * frac), sz + dz * (length * frac)
        sk.box(hull, f'{name}-cap{i}', (cx, sy + height * 0.54, cz),
               (length / n_caps * 0.70, height * 0.24, width * 0.88),
               hmat, color=ALLOY if i % 2 == 0 else GRAPH_HI, rot_y=-direction_rad)

    for side in (-1.0, 1.0):
        ox, oz = px * (width * 0.495) * side, pz * (width * 0.495) * side
        sk.box(glaze, f'{name}-gz{int(side)}', (mx + ox, sy + 0.05, mz + oz),
               (length * 0.80, height * 0.24, 0.24), zmat, color=GLAZE_EMER, rot_y=-direction_rad)
        if detail >= 2:
            p0 = (sx + dx * 1.4 + ox, sy + 0.06, sz + dz * 1.4 + oz)
            p1 = (sx + dx * (length - 1.4) + ox, sy + 0.06, sz + dz * (length - 1.4) + oz)
            sk.window_strip_line(glow, f'{name}-w{int(side)}', p0, p1, max(3, int(length / 3.0)),
                                 0.70, height * 0.14, 0.32, gmat, GLOW_MINT, rot_y=-direction_rad)
        else:
            sk.box(glow, f'{name}-wl{int(side)}', (mx + ox, sy + 0.06, mz + oz),
                   (length * 0.74, height * 0.14, 0.32), gmat, color=GLOW_MINT, role='emissive',
                   rot_y=-direction_rad)

    ex, ez = sx + dx * (length + 0.5), sz + dz * (length + 0.5)
    if twin_berth:
        for side in (-1.0, 1.0):
            bx, bz = ex + px * (width * 0.34) * side, ez + pz * (width * 0.34) * side
            sk.cyl_x(hull, f'{name}-col{int(side)}', (bx, sy, bz),
                     height * 0.55, 2.8, 8, hmat, color=ALLOY_DIM, rot_y=-direction_rad)
            sk.cyl_x(hull, f'{name}-mouth{int(side)}', (bx + dx * 1.2, sy, bz + dz * 1.2),
                     height * 0.38, 0.7, 8, hmat, color=RECESS, rot_y=-direction_rad)
            sk.box(glow, f'{name}-lamp{int(side)}', (bx + dx * 0.8, sy + height * 0.58, bz + dz * 0.8),
                   (0.5, 0.24, 0.7), gmat, color=GLOW_AMBER, role='emissive', rot_y=-direction_rad)
    else:
        sk.box(hull, f'{name}-jaw', (ex, sy, ez), (2.2, height * 1.18, width * 1.16),
               hmat, color=ALLOY, rot_y=-direction_rad)
        sk.box(hull, f'{name}-bay', (ex + dx * 0.9, sy, ez + dz * 0.9),
               (0.7, height * 0.72, width * 0.72), hmat, color=RECESS, rot_y=-direction_rad)
        sk.box(glow, f'{name}-core', (ex + dx * 1.18, sy - height * 0.06, ez + dz * 1.18),
               (0.16, height * 0.42, width * 0.48), gmat, color=GLOW_MINT, role='emissive',
               rot_y=-direction_rad)
        sk.box(glow, f'{name}-mark', (ex + dx * 0.95, sy + height * 0.44, ez + dz * 0.95),
               (0.24, 0.24, width * 0.64), gmat, color=GLOW_AMBER, role='emissive', rot_y=-direction_rad)


def _hex_collector_wing(hull, glaze, mats, name, base_loc, yaw_rad, radius, detail=3):
    """Angled hexagonal emerald-glass collector array on alloy truss boom."""
    hmat, zmat = mats['hull'], mats['glaze']
    bx, by, bz = base_loc
    dx, dz = math.cos(yaw_rad), math.sin(yaw_rad)
    # Root deeply inward (-2.4u) into parent plaza/bridge so all 3 LODs overlap cleanly
    root = (bx - dx * 2.4, by - 0.5, bz - dz * 2.4)
    tip = (bx + dx * (radius * 1.45), by + 2.2, bz + dz * (radius * 1.45))
    _sstrut(hull, f'{name}-arm', root, (tip[0], tip[1] + 0.25, tip[2]),
            0.95, hmat, color=ALLOY_DIM, sides=6, detail=detail)
    _sstrut(hull, f'{name}-brace', (bx - dx * 2.4, by - 2.2, bz - dz * 2.4),
            (bx + dx * (radius * 1.25), by + 1.85, bz + dz * (radius * 1.25)),
            0.68, hmat, color=GRAPH_HI, sides=6, detail=detail)
    rot_e = (math.radians(36), 0.0, -yaw_rad + math.pi * 0.5)
    sk.prism(hull, f'{name}-frame', (tip[0], tip[1] + 0.3, tip[2]), radius, radius, 0.52, 6, hmat,
             color=ALLOY, bevel=0.06 if detail >= 3 else 0.0, rot_euler=rot_e)
    sk.prism(hull, f'{name}-back', (tip[0], tip[1] - 0.1, tip[2]), radius * 0.72, radius * 0.56, 0.42, 6,
             hmat, color=GRAPH_LO, rot_euler=rot_e)
    sk.prism(glaze, f'{name}-glass', (tip[0], tip[1] + 0.54, tip[2]), radius * 0.86, radius * 0.86, 0.18, 6,
             zmat, color=GLAZE_EMER, rot_euler=rot_e)


def _silo_battery(hull, glow, mats, name, origin, rows, cols, spacing_x, spacing_z,
                  silo_r, silo_h, detail=3):
    """Dense industrial pale-alloy Veridian ore-silo tank farm battery."""
    hmat, gmat = mats['hull'], mats['emissive']
    ox, oy, oz = origin
    segs = 10 if detail >= 2 else 8
    pad_w = (cols - 1) * spacing_x + silo_r * 3.4
    pad_d = (rows - 1) * spacing_z + silo_r * 3.4
    _sbox(hull, f'{name}-pad', (ox, oy - 1.8, oz), (pad_w, 3.8, pad_d),
          hmat, color=GRAPH_LO, bevel=0.16, detail=detail)
    _sbox(hull, f'{name}-deck', (ox, oy + 0.25, oz), (pad_w * 0.94, 0.65, pad_d * 0.94),
          hmat, color=GRAPH_HI, detail=detail)
    for ri in range(rows):
        rz = (ri - (rows - 1) * 0.5) * spacing_z
        for ci in range(cols):
            rx = (ci - (cols - 1) * 0.5) * spacing_x
            sx, sz = ox + rx, oz + rz
            h = silo_h * (1.06 if (ri + ci) % 3 == 0 else (0.96 if (ri + ci) % 3 == 1 else 0.88))
            cy = oy + h * 0.5
            _sprism(hull, f'{name}-s{ri}-{ci}', (sx, cy, sz), silo_r, silo_r * 0.96, h,
                    segs, hmat, color=ALLOY if (ci + ri) % 2 == 0 else ALLOY_DIM,
                    bevel=0.0, detail=detail)
            sk.prism(hull, f'{name}-cap{ri}-{ci}', (sx, oy + h + 0.25, sz),
                     silo_r * 0.90, silo_r * 0.52, 1.05, segs, hmat, color=GRAPH_HI)
            for bf in (-0.28, 0.0, 0.28):
                sk.prism(hull, f'{name}-rib{ri}-{ci}-{int(bf*10)}', (sx, cy + h * bf, sz),
                         silo_r * 1.12, silo_r * 1.12, 0.42, segs, hmat,
                         color=EMERALD if bf == 0.0 else GRAPHITE)
            if detail >= 2:
                _sprism(hull, f'{name}-vent{ri}-{ci}', (sx, oy + h + 2.0, sz),
                        0.16, 0.06, 3.2, 6, hmat, color=ALLOY, detail=detail)
        span_x = max(1.0, (cols - 1) * spacing_x + silo_r * 1.5)
        _sbox(hull, f'{name}-man{ri}', (ox, oy + silo_h * 0.78, oz + rz),
              (span_x, 0.65, 0.65), hmat, color=GRAPH_HI, detail=detail)
    span_z = max(1.0, (rows - 1) * spacing_z + silo_r * 1.2)
    _sbox(hull, f'{name}-xman', (ox, oy + silo_h * 0.78, oz),
          (0.80, 0.75, span_z), hmat, color=ALLOY_DIM, detail=detail)
    sk.box(glow, f'{name}-ind-a', (ox, oy + 0.45, oz + pad_d * 0.468),
           (pad_w * 0.76, 0.42, 0.36), gmat, color=GLOW_EMER, role='emissive')
    sk.box(glow, f'{name}-ind-b', (ox, oy + 0.45, oz - pad_d * 0.468),
           (pad_w * 0.76, 0.42, 0.36), gmat, color=GLOW_MINT, role='emissive')


def _relay_tower(hull, glow, mats, name, base_loc, total_h, base_r, detail=3):
    """Stepped hexagonal corporate survey & communications tower."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    t1 = total_h * 0.28
    t2 = total_h * 0.26
    _sprism(hull, f'{name}-t1', (bx, by + t1 * 0.5, bz), base_r, base_r * 0.76, t1,
            6, hmat, color=GRAPHITE, bevel=0.12, detail=detail)
    sk.prism(hull, f'{name}-c1', (bx, by + t1, bz), base_r * 0.84, base_r * 0.78, 0.65, 6, hmat, color=ALLOY)
    r_w1 = base_r * (1.0 - 0.24 * 0.55)
    _radial_windows(glow, f'{name}-w1', bx, by + t1 * 0.55, bz, r_w1, 6,
                    base_r * 0.44, 0.52, 0.44, gmat, GLOW_MINT, offset=0.0, sides=6)
    _sprism(hull, f'{name}-t2', (bx, by + t1 + t2 * 0.5, bz), base_r * 0.68, base_r * 0.44, t2,
            6, hmat, color=GRAPH_HI, bevel=0.08, detail=detail)
    sk.prism(hull, f'{name}-c2', (bx, by + t1 + t2, bz), base_r * 0.52, base_r * 0.46, 0.55, 6, hmat, color=EMERALD)
    _sstrut(hull, f'{name}-mast', (bx, by + t1 + t2 - 0.5, bz), (bx, by + total_h, bz),
            base_r * 0.40, hmat, color=ALLOY, sides=8, detail=detail)
    for frac in (0.68, 0.82, 0.92):
        rr = base_r * (0.40 * (1.2 - frac * 0.75))
        sk.prism(hull, f'{name}-col{int(frac*100)}', (bx, by + total_h * frac, bz),
                 rr * 1.4, rr * 1.2, 0.55, 6, hmat, color=GRAPHITE)
    sk.prism(glow, f'{name}-lamp', (bx, by + total_h - 1.1, bz), 0.55, 0.55, 1.3, 8, gmat,
             color=GLOW_MINT, role='emissive')


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. SPRAWLING HORIZONTAL HEXAGONAL CORPORATE CITY-GRID (21+ HEX PLAZAS!)
    #    Dense asymmetric corporate honeycomb slab across x:[-80,+78], z:[-80,+78]
    # =========================================================================
    plazas = [
        # Central Corporate Honeycomb Core
        ('ctr',      0.0,  0.0,   0.0, 12.2, 7.6, 0.0,             False, 11.0),
        ('zig-base', -14.0, 2.0, -16.0, 13.6, 9.0, math.pi / 6.0,  False, 14.0),
        ('nw-mid',   -21.0, 0.6,   3.5, 11.4, 7.4, 0.0,            True,  10.0),
        ('sw-mid',    -4.0, -0.4, 19.5, 11.2, 7.0, math.pi / 6.0,  True,   9.0),
        ('ne-mid',    15.5,  1.2, -16.5, 10.6, 7.6, 0.0,           True,   8.0),
        ('se-mid',    17.0, -1.6,  16.5,  9.8, 6.4, math.pi / 6.0, True,   7.5),
        ('e-throat',  19.2, -0.8,   0.0,  9.4, 7.8, 0.0,           True,   9.5),

        # West / Port Corporate Campus Terrace (-X)
        ('w-hub',    -40.0, -0.8,   2.0, 11.8, 7.6, math.pi / 6.0, True,  12.0),
        ('w-far',    -59.0, -2.0,  -4.0, 10.4, 6.6, 0.0,           True,   8.0),
        ('nw-wing',  -36.0,  0.2, -21.0, 10.6, 7.2, 0.0,           True,   8.5),
        ('nw-far',   -56.0, -1.6, -26.0,  9.4, 6.2, math.pi / 6.0, True,   6.5),
        ('nw-tower', -42.0,  1.0, -45.0,  9.8, 7.4, 0.0,           False,  9.0),

        # South-West & +Z Survey / Collector Campus
        ('sw-hero',  -34.0,  1.2,  25.5, 12.4, 8.2, math.pi / 6.0, False, 17.0),
        ('sw-far',   -53.5, -1.6,  33.5,  9.6, 6.2, 0.0,           True,   7.0),
        ('s-plaza',  -14.0, -1.0,  42.5, 11.2, 7.0, 0.0,           True,   8.5),
        ('s-far',    -27.5, -2.4,  61.5,  9.4, 6.0, math.pi / 6.0, True,   6.0),
        ('se-plaza',  11.5, -2.0,  39.0, 10.0, 6.4, math.pi / 6.0, True,   7.5),
        ('se-far',     4.0, -3.0,  61.0,  8.8, 5.8, 0.0,           True,   5.5),

        # North / -Z Corporate Refinery Terrace (anchoring giant ore-silo farm!)
        ('n-ref1',   -16.0,  0.0, -51.5, 11.6, 7.0, 0.0,           False, 10.0),
        ('n-ref2',    22.0, -0.4, -44.0, 11.4, 6.8, math.pi / 6.0, False,  9.0),
        ('n-edge',     5.5, -1.6, -64.5,  9.2, 5.8, 0.0,           True,   6.5),
    ]

    pos_map = {}
    for pid, px, py, pz, pr, ph, ry, pent, keel in plazas:
        pos_map[pid] = (px, py, pz)
        _hex_plaza(hull, glow, glaze, mats, f'hx-{pid}', (px, py, pz),
                   pr, ph, detail=detail, rot_y=ry, roof_penthouse=pent, sub_keel=keel)

    bridges = [
        ('ctr', 'zig-base', 7.4, 4.8), ('ctr', 'nw-mid',   6.8, 4.6),
        ('ctr', 'sw-mid',   6.8, 4.4), ('ctr', 'ne-mid',   6.6, 4.6),
        ('ctr', 'se-mid',   6.2, 4.2), ('ctr', 'e-throat', 8.4, 5.4),
        ('zig-base', 'nw-mid',   6.0, 4.4), ('zig-base', 'ne-mid',   6.2, 4.6),
        ('zig-base', 'nw-wing',  6.2, 4.4), ('zig-base', 'n-ref1',   6.8, 4.4),
        ('nw-mid', 'w-hub',      6.8, 4.6), ('nw-mid', 'sw-hero',    6.4, 4.6),
        ('sw-mid', 'sw-hero',    6.2, 4.4), ('sw-mid', 'se-mid',     5.8, 4.0),
        ('sw-mid', 's-plaza',    6.4, 4.4), ('w-hub', 'w-far',       6.2, 4.2),
        ('w-hub', 'nw-wing',     6.0, 4.2), ('w-hub', 'sw-hero',     6.2, 4.4),
        ('nw-wing', 'nw-far',    5.6, 4.0), ('nw-wing', 'nw-tower',  5.8, 4.2),
        ('nw-tower', 'n-ref1',   6.2, 4.2), ('n-ref1', 'n-edge',     5.8, 4.0),
        ('n-ref1', 'n-ref2',     6.4, 4.2), ('n-ref2', 'ne-mid',     6.4, 4.4),
        ('n-ref2', 'n-edge',     5.6, 4.0), ('sw-hero', 'sw-far',    6.0, 4.2),
        ('sw-hero', 's-plaza',   5.8, 4.2), ('s-plaza', 's-far',     5.8, 4.0),
        ('s-plaza', 'se-plaza',  5.8, 4.0), ('se-mid', 'se-plaza',   5.8, 4.0),
        ('se-plaza', 'se-far',   5.6, 3.8), ('s-far', 'se-far',      5.4, 3.8),
        ('e-throat', 'ne-mid',   5.8, 4.4), ('e-throat', 'se-mid',   5.6, 4.0),
    ]
    for bi, (a, b, bw, bh) in enumerate(bridges):
        _concourse_bridge(hull, glow, glaze, mats, f'br-{bi}',
                          pos_map[a], pos_map[b], bw, bh, detail=detail)

    # Terraced executive atrium straddling central campus (dark roof + recessed emerald glass, no bloom slab!)
    _sbox(hull, 'exec-atrium', (-6.5, 5.2, -7.5), (16.0, 3.8, 12.5), hmat,
          color=GRAPHITE, bevel=0.18, rot_y=math.radians(38), detail=detail)
    sk.box(hull, 'exec-atrium-cap', (-6.5, 7.4, -7.5), (13.6, 1.0, 10.2), hmat,
           color=GRAPH_LO, rot_y=math.radians(38))
    sk.box(hull, 'exec-atrium-em', (-6.5, 6.85, -7.5), (14.4, 0.36, 11.0), hmat,
           color=EMERALD, rot_y=math.radians(38))
    sk.box(glaze, 'exec-atrium-gz', (-6.5, 5.3, -7.5), (16.16, 1.35, 9.2), zmat,
           color=GLAZE_EMER, rot_y=math.radians(38))
    sk.box(glaze, 'exec-atrium-gz-b', (-6.5, 5.3, -7.5), (12.0, 1.35, 12.66), zmat,
           color=GLAZE_EMER, rot_y=math.radians(38))

    # Deep dramatic ventral survey spire hanging beneath foreground-port hex plaza (-34, +25.5)
    _sstrut(hull, 'sw-ventral-mast', (-34.0, -18.0, 25.5), (-34.0, -35.5, 25.5),
            2.4, hmat, color=GRAPH_HI, sides=6, detail=detail)
    for vy, vr in ((-23.0, 3.4), (-28.5, 2.4), (-33.0, 1.6)):
        sk.prism(hull, f'sw-vcol-{int(-vy)}', (-34.0, vy, 25.5), vr, vr * 0.9, 1.0, 6, hmat,
                 color=ALLOY_DIM if vy > -29 else EMERALD)
    sk.prism(glow, 'sw-vlamp', (-34.0, -35.6, 25.5), 0.75, 0.75, 1.1, 6, gmat,
             color=GLOW_MINT, role='emissive')

    # =========================================================================
    # 2. DRAMATIC OFF-CENTER CORPORATE REGISTRY ZIGGURAT SPIRE @ (-14, 0, -16)
    #    Soars boldly up to y = +48.5, plus 2 corner towers
    # =========================================================================
    zx, zz = -14.0, -16.0
    tiers = [
        (10.0, 9.8, 7.8, 5.6, GRAPHITE, ALLOY,    16, GLOW_MINT),
        (15.6, 7.4, 5.8, 5.8, GRAPH_HI, EMERALD,  12, GLOW_EMER),
        (21.4, 5.4, 4.1, 6.0, GRAPHITE, ALLOY_DIM, 8, GLOW_MINT),
        (27.4, 3.9, 3.0, 6.2, GRAPH_HI, ALLOY,     8, GLOW_MINT),
        (33.2, 2.9, 2.0, 5.6, ALLOY,    EMERALD,   8, GLOW_EMER),
    ]
    for ti, (ty, rb, rt, th, col, tcol, nw, gcol) in enumerate(tiers):
        _sprism(hull, f'zig-t{ti}', (zx, ty, zz), rb, rt, th, 8, hmat,
                color=col, bevel=0.14 if detail >= 2 else 0.0, detail=detail)
        sk.prism(hull, f'zig-tr{ti}', (zx, ty + th * 0.5 + 0.25, zz),
                 rt * 1.08, rt * 1.02, 0.62, 8, hmat, color=tcol)
        r_zw = rb + (rt - rb) * (0.5 + 0.2 / float(th))
        _radial_windows(glow, f'zig-w{ti}', zx, ty + 0.2, zz, r_zw,
                        nw if detail >= 2 else max(4, nw // 2),
                        rb * 0.22, 0.72, 0.44, gmat, gcol,
                        offset=math.pi / 8.0, sides=8)
    _sstrut(hull, 'zig-needle', (zx, 35.8, zz), (zx, 48.5, zz), 1.35, hmat, color=ALLOY, sides=8, detail=detail)
    for by_c, br_c in ((38.8, 1.55), (42.2, 1.15), (45.4, 0.82)):
        sk.prism(hull, f'zig-ncol-{int(by_c)}', (zx, by_c, zz), br_c, br_c * 0.88, 0.60, 8, hmat, color=GRAPHITE)
    sk.prism(glow, 'zig-beacon', (zx, 47.4, zz), 0.65, 0.65, 1.35, 8, gmat, color=GLOW_MINT, role='emissive')

    # Two Asymmetric Secondary Corner Survey & Relay Towers (rooted deep inside plaza roofs across all LODs)
    _relay_tower(hull, glow, mats, 'sw-survey-spire', (-34.0, 4.4, 25.5), 25.3, 4.2, detail=detail)
    _relay_tower(hull, glow, mats, 'nw-relay-spire',  (-42.0, 4.0, -45.0), 27.1, 3.8, detail=detail)

    # Slender Central Telemetry Mast at (0, 0, 0) mounting the spinning radar carousel at y = +34.0
    _sprism(hull, 'ctr-mast-base', (0.0, 5.8, 0.0), 4.6, 2.8, 4.8, 6, hmat,
            color=GRAPH_HI, bevel=0.10, detail=detail)
    _sprism(hull, 'ctr-mast-shaft', (0.0, 21.0, 0.0), 2.1, 1.3, 26.2, 8, hmat,
            color=GRAPHITE, detail=detail)
    for my, mr in ((12.0, 2.4), (19.0, 2.1), (26.0, 1.9), (32.1, 3.1), (35.9, 2.9), (38.2, 1.8)):
        sk.prism(hull, f'ctr-mcol-{int(my*10)}', (0.0, my, 0.0), mr, mr * 0.92, 0.85, 8, hmat,
                 color=ALLOY if my > 24 else EMERALD)
    _sstrut(hull, 'ctr-mast-top', (0.0, 33.5, 0.0), (0.0, 41.6, 0.0), 1.15, hmat, color=ALLOY, sides=8, detail=detail)
    sk.prism(hull, 'ctr-mast-finial', (0.0, 41.3, 0.0), 0.95, 0.62, 0.70, 8, hmat, color=EMERALD)
    sk.prism(glow, 'ctr-mast-lamp', (0.0, 40.6, 0.0), 0.56, 0.56, 0.95, 8, gmat, color=GLOW_EMER, role='emissive')

    # =========================================================================
    # 3. COLOSSAL INDUSTRIAL ORE-SILO TANK FARM (27+ VERTICAL ALLOY SILOS!)
    # =========================================================================
    _silo_battery(hull, glow, mats, 'silo-farm-w', (-16.0, 3.5, -51.5),
                  rows=3, cols=5, spacing_x=4.4, spacing_z=4.6,
                  silo_r=1.45, silo_h=14.2, detail=detail)
    _silo_battery(hull, glow, mats, 'silo-farm-e', (22.0, 3.0, -44.0),
                  rows=3, cols=4, spacing_x=4.5, spacing_z=4.8,
                  silo_r=1.45, silo_h=13.2, detail=detail)

    # =========================================================================
    # 4. STAGGERED ANGLED HEXAGONAL EMERALD-GLASS COLLECTOR ARRAYS (+Z / -X)
    # =========================================================================
    collectors = [
        ((-14.0, 2.0, 50.2),  math.radians(90),   4.0),
        ((-21.4, 2.0, 47.4),  math.radians(118),  3.6),
        ((-27.5, 0.4, 68.2),  math.radians(102),  3.8),
        ((-34.8, 0.4, 63.6),  math.radians(145),  3.4),
        ((  4.0, -0.4, 67.6), math.radians(82),   3.8),
        (( 10.6, -0.6, 63.4), math.radians(48),   3.5),
        (( 19.0, 0.8, 41.8),  math.radians(22),   3.6),
        (( 15.0, 0.8, 47.2),  math.radians(55),   3.4),
        ((-59.0, 1.0, 38.0),  math.radians(150),  3.6),
        ((-53.0, 1.0, 41.2),  math.radians(115),  3.4),
        ((-62.5, 1.0, -28.6), math.radians(-155), 3.4),
    ]
    for ci, (cloc, cyaw, crad) in enumerate(collectors):
        _hex_collector_wing(hull, glaze, mats, f'hex-col-{ci}', cloc, cyaw, crad, detail=detail)

    # =========================================================================
    # 5. MULTI-FINGERED CORPORATE FREIGHTER PIERS (strictly inside |x|,|z| <= 81!)
    # =========================================================================
    piers = [
        ('sw-bow-a',  (-43.0,  0.4,  30.0),  150, 15.0, 4.6, 2.6, True),
        ('sw-bow-b',  (-39.0, -0.4,  35.5),  125, 13.5, 4.0, 2.4, False),
        ('w-far-a',   (-66.5, -2.0,  -4.0),  180, 11.5, 4.8, 2.6, True),
        ('w-far-b',   (-65.0, -2.4,   3.5),  165, 11.0, 3.6, 2.2, False),
        ('nw-far-a',  (-62.5, -1.6, -29.5), -155, 14.0, 4.2, 2.4, False),
        ('n-edge-a',  (  5.5, -1.6, -71.0),  -90,  6.8, 4.4, 2.4, True),
        ('s-far-a',   (-27.5, -2.4,  68.5),   95,  9.0, 4.2, 2.4, False),
        ('ne-ref-a',  ( 30.5, -0.4, -46.5),  -18, 13.0, 4.2, 2.4, False),
    ]
    for pname, pstart, pdeg, plen, pw, ph, ptwin in piers:
        _freighter_pier(hull, glow, glaze, mats, f'pier-{pname}',
                        pstart, math.radians(pdeg), plen, pw, ph, detail=detail, twin_berth=ptwin)

    # =========================================================================
    # 6. ASYMMETRIC OPEN +X CORPORATE FREIGHT-TERMINAL APPROACH & LANDING BERTH
    # =========================================================================
    # Architectural Corporate Registry Customs Airlock Bulkhead (strictly x <= 30.15
    # inside |z| < 8.5, y in (-4.3, +6.4) so both +X canyon & planLaunch x=32.25 clear!)
    _sbox(hull, 'customs-bh', (27.8, 0.2, 0.0), (3.8, 13.0, 21.4), hmat,
          color=GRAPHITE, bevel=0.18, detail=detail)
    sk.box(hull, 'customs-bh-cap', (29.2, 6.4, 0.0), (1.4, 1.5, 20.4), hmat, color=ALLOY)
    sk.box(hull, 'customs-bh-em', (29.3, 5.2, 0.0), (1.2, 0.55, 19.6), hmat, color=EMERALD)
    # Flanking vertical alloy buttress pilasters on customs bulkhead (max x = 30.08)
    for bz in (-8.4, -6.2, 6.2, 8.4):
        sk.box(hull, f'customs-pil-{int(bz*10)}', (29.65, 0.2, bz), (0.85, 12.2, 1.15), hmat,
               color=ALLOY_DIM if abs(bz) > 7.0 else GRAPH_HI)
    # Recessed airlock bay with glazed mullions (not a plain white rectangle!)
    sk.box(hull, 'customs-airlock-rec', (29.62, -1.8, 0.0), (0.60, 5.4, 11.2), hmat, color=RECESS)
    sk.box(glaze, 'customs-airlock-gz', (29.96, -1.8, 0.0), (0.14, 4.2, 9.6), zmat, color=GLAZE_EMER)
    for az in (-3.6, 0.0, 3.6):
        sk.box(hull, f'customs-mul-{int(az*10)}', (29.94, -1.8, az), (0.28, 4.6, 0.42), hmat, color=GRAPHITE)
    sk.box(glow, 'customs-airlock-top', (30.04,  0.5, 0.0), (0.14, 0.24, 9.4), gmat, color=GLOW_EMER, role='emissive')
    sk.box(glow, 'customs-airlock-mid', (30.04, -1.8, 0.0), (0.14, 0.28, 8.8), gmat, color=GLOW_MINT, role='emissive')
    sk.box(glow, 'customs-airlock-bot', (30.04, -4.1, 0.0), (0.14, 0.24, 9.4), gmat, color=GLOW_AMBER, role='emissive')
    # Octagonal Emerald-Glazed Customs Oversight Atrium above airlock (max x = 30.12 < 30.5!)
    sk.cyl_x(hull, 'customs-atr-rim', (29.55, 3.6, 0.0), 2.55, 0.85, 8, hmat, color=ALLOY_DIM)
    sk.cyl_x(glaze, 'customs-atr-gz', (29.94, 3.6, 0.0), 2.05, 0.16, 8, zmat, color=GLAZE_EMER)
    sk.cyl_x(glow, 'customs-atr-lit', (30.04, 3.6, 0.0), 1.15, 0.14, 8, gmat,
             color=GLOW_EMER, role='emissive')

    # --- -Z FLANK (z <= -11.2): Tall Terraced Emerald-Glass Customs & Audit Control Complex ---
    _hex_plaza(hull, glow, glaze, mats, 'hx-customs-main', (46.0, 2.0, -24.5),
               11.2, 10.6, detail=detail, rot_y=0.0, roof_penthouse=True, sub_keel=11.0)
    _hex_plaza(hull, glow, glaze, mats, 'hx-customs-east', (65.0, -0.8, -21.0),
               8.8, 7.2, detail=detail, rot_y=math.pi / 6.0, roof_penthouse=True, sub_keel=7.0)
    _concourse_bridge(hull, glow, glaze, mats, 'br-cust-1',
                      (15.5, 1.2, -16.5), (46.0, 2.0, -24.5), 6.8, 5.0, detail=detail)
    _concourse_bridge(hull, glow, glaze, mats, 'br-cust-2',
                      (22.0, -0.4, -44.0), (46.0, 2.0, -24.5), 6.0, 4.4, detail=detail)
    _concourse_bridge(hull, glow, glaze, mats, 'br-cust-3',
                      (46.0, 1.0, -24.5), (65.0, -0.8, -21.0), 6.0, 4.4, detail=detail)
    _sbox(hull, 'cust-ridge-lo', (49.5, -0.2, -13.6), (34.0, 10.4, 4.6), hmat,
          color=GRAPHITE, bevel=0.14, detail=detail)
    _sbox(hull, 'cust-ridge-hi', (46.0, 7.6, -15.6), (22.0, 6.2, 5.2), hmat,
          color=GRAPH_HI, bevel=0.14, detail=detail)
    _sbox(hull, 'cust-ridge-cap', (46.0, 11.0, -15.6), (20.4, 1.0, 4.6), hmat,
          color=ALLOY, detail=detail)
    _sbox(hull, 'cust-ridge-em', (49.5, 5.1, -13.4), (34.4, 0.55, 4.8), hmat,
          color=EMERALD, detail=detail)
    sk.box(glaze, 'cust-ridge-gz1', (49.5, 1.4, -11.28), (31.0, 3.2, 0.24), zmat, color=GLAZE_EMER)
    sk.box(glaze, 'cust-ridge-gz2', (46.0, 7.6, -12.98), (19.6, 2.8, 0.24), zmat, color=GLAZE_EMER)
    sk.box(glow, 'cust-strip-lo', (49.5, -2.6, -11.24), (31.6, 0.24, 0.30), gmat, color=GLOW_AMBER)
    sk.box(glow, 'cust-strip-hi', (49.5, 4.0, -11.24), (31.6, 0.22, 0.30), gmat, color=GLOW_EMER)
    if detail >= 2:
        for ri, wy in enumerate((-1.2, 0.6, 2.2)):
            sk.window_strip_line(glow, f'cust-w-{ri}', (35.5, wy, -11.24), (63.5, wy, -11.24),
                                 12 if detail >= 3 else 6, 0.68, 0.26, 0.30, gmat,
                                 GLOW_MINT if ri % 2 == 0 else GLOW_EMER)
        sk.window_strip_line(glow, 'cust-whi', (37.5, 7.6, -12.94), (54.5, 7.6, -12.94),
                             8 if detail >= 3 else 4, 0.72, 0.34, 0.30, gmat, GLOW_EMER)
    _silo_battery(hull, glow, mats, 'cust-silos', (58.0, 3.2, -33.0),
                  rows=2, cols=3, spacing_x=4.2, spacing_z=4.2,
                  silo_r=1.30, silo_h=10.5, detail=detail)
    _concourse_bridge(hull, glow, glaze, mats, 'br-cust-silo',
                      (46.0, 1.0, -24.5), (58.0, 1.0, -33.0), 5.4, 3.8, detail=detail)
    _relay_tower(hull, glow, mats, 'cust-ctrl-spire', (46.0, 6.8, -24.5), 17.9, 3.0, detail=detail)

    # --- +Z FLANK (z >= +11.4): Low Terraced Hexagonal Survey Annex & Angled Collector Wing ---
    _hex_plaza(hull, glow, glaze, mats, 'hx-annex-a', (42.5, -3.4, 22.0),
               9.8, 5.2, detail=detail, rot_y=math.pi / 6.0, roof_penthouse=True, sub_keel=6.5)
    _hex_plaza(hull, glow, glaze, mats, 'hx-annex-b', (60.0, -4.2, 23.5),
               8.0, 4.4, detail=detail, rot_y=0.0, roof_penthouse=False, sub_keel=5.0)
    _concourse_bridge(hull, glow, glaze, mats, 'br-annex-1',
                      (17.0, -2.0, 16.5), (42.5, -3.4, 22.0), 6.2, 3.8, detail=detail)
    _concourse_bridge(hull, glow, glaze, mats, 'br-annex-2',
                      (42.5, -3.6, 22.0), (60.0, -4.2, 23.5), 5.4, 3.4, detail=detail)
    # Outrigger mounting pier tying annex-col-1 solidly into br-annex-2 across all 3 LODs
    _sbox(hull, 'annex-col1-pier', (51.8, -3.4, 25.8), (3.4, 3.0, 7.6), hmat,
          color=GRAPHITE, bevel=0.10, detail=detail)
    sk.box(hull, 'annex-col1-cap', (51.8, -1.8, 25.8), (3.6, 0.45, 7.8), hmat, color=ALLOY_DIM)
    _sbox(hull, 'annex-curb', (49.0, -4.0, 13.0), (32.0, 4.6, 3.2), hmat,
          color=GRAPHITE, bevel=0.12, detail=detail)
    sk.box(hull, 'annex-curb-em', (49.0, -1.55, 13.0), (32.2, 0.42, 3.3), hmat, color=EMERALD)
    sk.box(glow, 'annex-strip', (49.0, -2.8, 11.42), (30.0, 0.34, 0.32), gmat, color=GLOW_AMBER)
    for ci, (cloc, cyaw, crad) in enumerate((
        ((42.5, -1.0, 29.0), math.radians(78), 3.6),
        ((52.0, -1.8, 28.4), math.radians(65), 3.4),
        ((60.0, -2.2, 29.2), math.radians(52), 3.4),
        ((66.2, -2.4, 23.5), math.radians(15), 3.2),
    )):
        _hex_collector_wing(hull, glaze, mats, f'annex-col-{ci}', cloc, cyaw, crad, detail=detail)

    # --- OPEN CANTILEVERED CORPORATE LANDING BERTH APRON @ (45.6, -5.05, 0.0) ---
    _sbox(hull, 'apron-subhull', (49.5, -7.2, 0.0), (45.0, 3.6, 26.0), hmat,
          color=GRAPH_LO, bevel=0.16, detail=detail)
    _sbox(hull, 'apron-keel', (47.0, -10.8, 0.0), (30.0, 4.2, 16.0), hmat,
          color=GRAPHITE, bevel=0.14, detail=detail)
    _sbox(hull, 'apron-deck', (51.0, -5.24, 0.0), (44.0, 0.40, 19.8), hmat,
          color=GRAPHITE, detail=detail)
    sk.prism(hull, 'apron-nose', (72.5, -6.2, 0.0), 6.2, 7.6, 2.2, 6, hmat, color=GRAPH_HI)
    sk.box(hull, 'pad-trim-n', (45.6, -5.00, 5.4), (12.8, 0.22, 0.70), hmat, color=EMERALD)
    sk.box(hull, 'pad-trim-s', (45.6, -5.00, -5.4), (12.8, 0.22, 0.70), hmat, color=EMERALD)
    sk.box(hull, 'pad-trim-w', (39.4, -5.00, 0.0), (0.70, 0.22, 11.4), hmat, color=EMERALD)
    sk.box(hull, 'pad-trim-e', (51.8, -5.00, 0.0), (0.70, 0.22, 11.4), hmat, color=EMERALD)
    sk.box(glow, 'pad-glow-n', (45.6, -4.98, 4.9), (11.6, 0.20, 0.28), gmat, color=GLOW_MINT, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -4.98, -4.9), (11.6, 0.20, 0.28), gmat, color=GLOW_MINT, role='emissive')
    sk.box(glow, 'pad-glow-w', (39.9, -4.98, 0.0), (0.28, 0.20, 10.0), gmat, color=GLOW_MINT, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.3, -4.98, 0.0), (0.28, 0.20, 10.0), gmat, color=GLOW_MINT, role='emissive')
    for cx_b in (39.2, 52.0):
        for cz_b in (-5.8, 5.8):
            sk.box(glow, f'pad-cor-{int(cx_b)}-{int(cz_b)}', (cx_b, -4.98, cz_b),
                   (0.65, 0.22, 0.65), gmat, color=GLOW_AMBER, role='emissive')
    for ci, cx in enumerate((56.0, 60.5, 65.0, 69.5, 73.5)):
        sk.box(glow, f'pad-lead-{ci}', (cx, -5.00, 0.0), (1.8, 0.20, 0.62), gmat,
               color=GLOW_AMBER if ci % 2 == 0 else GLOW_MINT, role='emissive')

    # =========================================================================
    # 7. HIGH-ALTITUDE CORPORATE ORBITAL SURVEY & TELEMETRY RADAR CAROUSEL
    #    RIMWARD_RING_GROUP at ring_y = +34.0, r <= 15.5, local y in [-2.6, +5.4]
    # =========================================================================
    ring_y = 34.0
    sk.prism(rhull, 'radar-hub', (0.0, 0.0, 0.0), 3.6, 3.2, 3.0, 6, hmat,
             color=GRAPH_HI, bevel=0.10 if detail >= 2 else 0.0)
    sk.prism(rhull, 'radar-hub-em', (0.0, 1.45, 0.0), 3.2, 3.0, 0.65, 6, hmat, color=EMERALD)
    sk.ring_tube(rhull, 'radar-collar', (0.0, 0.0, 0.0), 9.4, 1.4, 1.2, hmat,
                 color=ALLOY_DIM, segs=24 if detail >= 2 else 12, bevel=0.06 if detail >= 2 else 0.0)
    _radial_windows(rglow, 'radar-hub-w', 0.0, 0.0, 0.0, 3.4, 6, 1.2, 0.44, 0.46, gmat, GLOW_MINT,
                    offset=0.0, sides=6)

    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        cx_r, cz_r = math.cos(th), math.sin(th)
        # Boom runs continuously from deep inside radar-hub (r=1.7) through collar out to r=14.3
        sk.box(rhull, f'radar-boom-{i}', (cx_r * 8.0, 0.2, cz_r * 8.0), (12.6, 0.95, 1.25),
               hmat, color=ALLOY if i % 2 == 0 else GRAPHITE, rot_y=-th)
        px, pz = cx_r * 13.8, cz_r * 13.8
        # Gimbal mast & diagonal strut physically locking dish onto outer boom across all LODs
        sk.strut(rhull, f'radar-ped-{i}', (cx_r * 13.4, 0.1, cz_r * 13.4), (px, 2.2, pz),
                 1.10, hmat, color=ALLOY_DIM, sides=6)
        sk.strut(rhull, f'radar-brace-{i}', (cx_r * 11.4, 0.3, cz_r * 11.4), (cx_r * 13.5, 1.9, cz_r * 13.5),
                 0.62, hmat, color=GRAPH_HI, sides=6)
        rot_e = (math.radians(48), 0.0, -th + math.pi * 0.5)
        sk.prism(rhull, f'radar-dish-{i}', (px, 2.2, pz), 2.8, 2.8, 0.46, 6, hmat,
                 color=ALLOY, rot_euler=rot_e)
        sk.prism(rglaze, f'radar-glass-{i}', (px, 2.46, pz), 2.3, 2.3, 0.18, 6, zmat,
                 color=GLAZE_EMER, rot_euler=rot_e)
        # Underslung telemetry pod locked solidly to boom via vertical mounting pylon
        sk.strut(rhull, f'radar-pod-pyl-{i}', (cx_r * 11.6, 0.3, cz_r * 11.6),
                 (cx_r * 11.6, -1.4, cz_r * 11.6), 1.15, hmat, color=ALLOY_DIM, sides=6)
        sk.box(rhull, f'radar-pod-{i}', (cx_r * 11.6, -1.4, cz_r * 11.6), (2.2, 1.4, 1.6),
               hmat, color=GRAPH_LO, rot_y=-th)
        sk.box(rglow, f'radar-strobe-{i}', (cx_r * 14.2, 0.2, cz_r * 14.2), (0.68, 0.65, 0.90),
               gmat, color=GLOW_AMBER if i % 2 == 0 else GLOW_MINT, role='emissive', rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 41.6, 'mega': True}
