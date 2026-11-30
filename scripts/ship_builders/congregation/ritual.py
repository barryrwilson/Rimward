"""Congregation surface language (Pass C): smooth drums, arched ribs, shrines,
framed folded sails, pleated shelter drapes, geodesic ogive nave cages, and
recessed amber gallery windows.

Bible §4.9 / synthesis §G6: pilgrimage aimed outward; repeated structural
rhythm along a ribbed midnight-blue cylindrical drum spine with weathered
silver ribs, candle-amber observation bays, and practical stowable sails.

Pass C geometry craft:
- Smooth multi-sided revolved elliptical drum lofts (no octagonal slab facets)
- Elliptical-conforming beveled structural rib collars with raised trim beads
- Curved ogive geodesic nave cages with open meridian arches & latitude rings
- Framed solar pilgrimage vanes with structural spars, beveled foils & battens
- Sculpted pleated stowed shelter canvas drapes on armored keel cradles
- Recessed candle-amber observation bay windows framed by silver mullions

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
import mathutils

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


_BL_LONG = mathutils.Vector((0.0, 1.0, 0.0))

_FACE_DIR = {
    'nose': (0.0, 0.0, -1.0),
    'stern': (0.0, 0.0, 1.0),
    'port': (-1.0, 0.0, 0.0),
    'starboard': (1.0, 0.0, 0.0),
    'up': (0.0, 1.0, 0.0),
    'down': (0.0, -1.0, 0.0),
}

_AXIS_DIR = {
    'x': (1.0, 0.0, 0.0),
    'y': (0.0, 1.0, 0.0),
    'z': (0.0, 0.0, 1.0),
}


def _add(a, b, s=1.0):
    return (a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s)


def _dir(facing):
    if isinstance(facing, tuple):
        return facing
    return _FACE_DIR.get(facing, (0.0, 1.0, 0.0))


def _bl_local(ship_xyz):
    """Ship-space offset -> Blender local offset (x, -z, y)."""
    x, y, z = ship_xyz
    return (x, -z, y)


def _segs(detail):
    return 2 if detail >= 3 else 1


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _bm_finish(bm, name, role, mat, parts, loc=(0.0, 0.0, 0.0)):
    """Finalise a bmesh into a linked scene object at ship-space ``loc``."""
    if len(bm.faces) == 0:
        bm.free()
        return None
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = _bl_local(loc)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    parts.append(obj)
    return obj


def _elliptical_profile_ring(parts, name, role, mat, loc, profile, sides):
    """Closed revolved/elliptical solid around ship Z.

    ``profile`` is a list of ``(rx, ry, z_off)`` tuples along ship Z.
    """
    if len(profile) < 2 or sides < 3:
        return None
    bm = bmesh.new()
    rings = []
    for rx, ry, zo in profile:
        rx_c = max(rx, 1e-4)
        ry_c = max(ry, 1e-4)
        ring = []
        for k in range(sides):
            a = 2.0 * math.pi * k / float(sides)
            sx = math.cos(a) * rx_c
            sy = math.sin(a) * ry_c
            ring.append(bm.verts.new(_bl_local((sx, sy, zo))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            bm.faces.new((r0[k], r0[k2], r1[k2], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return _bm_finish(bm, name, role, mat, parts, loc=loc)


def _elliptical_tube_ring(parts, name, role, mat, loc, rx, ry, minor,
                          major_seg=20, minor_seg=6):
    """Closed smooth elliptical torus tube wrapping ship Z at ``(rx, ry)``."""
    if major_seg < 6 or minor_seg < 4:
        return None
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        a = 2.0 * math.pi * i / float(major_seg)
        ca, sa = math.cos(a), math.sin(a)
        cx, cy = rx * ca, ry * sa
        # Outward normal on ellipse (rx*cos, ry*sin) is proportional to (ca/rx, sa/ry)
        nx, ny = ca / max(rx, 1e-4), sa / max(ry, 1e-4)
        nl = math.hypot(nx, ny)
        nx, ny = nx / nl, ny / nl
        ring = []
        for j in range(minor_seg):
            b = 2.0 * math.pi * j / float(minor_seg)
            cb, sb = math.cos(b), math.sin(b)
            sx = cx + nx * (minor * cb)
            sy = cy + ny * (minor * cb)
            sz = minor * sb
            ring.append(bm.verts.new(_bl_local((sx, sy, sz))))
        rings.append(ring)
    for i in range(major_seg):
        r0 = rings[i]
        r1 = rings[(i + 1) % major_seg]
        for j in range(minor_seg):
            j2 = (j + 1) % minor_seg
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    return _bm_finish(bm, name, role, mat, parts, loc=loc)


def _curved_tube(parts, name, role, mat, points, radius, sides=6):
    """Closed polyline tube through ship-space ``points`` (with capped ends)."""
    if len(points) < 2:
        return None
    pts = [mathutils.Vector(_bl_local(p)) for p in points]
    bm = bmesh.new()
    rings = []
    up_ref = mathutils.Vector((0.0, 0.0, 1.0))
    for i, p in enumerate(pts):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == len(pts) - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-6:
            t = mathutils.Vector((0.0, 1.0, 0.0))
        else:
            t = t.normalized()
        u = t.cross(up_ref)
        if u.length < 1e-4:
            u = t.cross(mathutils.Vector((1.0, 0.0, 0.0)))
        u.normalize()
        v = t.cross(u).normalized()
        ring = []
        for k in range(sides):
            a = 2.0 * math.pi * k / float(sides)
            vpos = p + (u * math.cos(a) + v * math.sin(a)) * radius
            ring.append(bm.verts.new(vpos))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            bm.faces.new((r0[k], r0[k2], r1[k2], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return _bm_finish(bm, name, role, mat, parts, loc=(0.0, 0.0, 0.0))


def _boom_xy(facing):
    """Unit boom in the XY plane. Nose/stern map to a dorsal boom."""
    d = _dir(facing)
    hx, hy = d[0], d[1]
    horiz = math.hypot(hx, hy)
    if horiz < 0.20:
        return (0.0, 1.0, 0.0)
    return (hx / horiz, hy / horiz, 0.0)


def _sail_frame_basis(boom_ship, tilt):
    """Return orthonormal ship-space vectors (width, boom, thin) for a sail."""
    bv = mathutils.Vector(boom_ship)
    if bv.length < 1e-6:
        bv = mathutils.Vector((0.0, 1.0, 0.0))
    bv.normalize()
    aft = mathutils.Vector((0.0, 0.0, 1.0))
    thin = aft - bv * aft.dot(bv)
    if thin.length < 0.15:
        thin = mathutils.Vector((0.0, 1.0, 0.0))
        thin = thin - bv * thin.dot(bv)
    thin.normalize()
    up = mathutils.Vector((0.0, 1.0, 0.0))
    side = mathutils.Vector((1.0, 0.0, 0.0))
    up_p = up - bv * up.dot(bv)
    side_p = side - bv * side.dot(bv)
    lean = None
    if up_p.length > 0.1:
        lean = up_p.normalized()
    elif side_p.length > 0.1:
        lean = side_p.normalized()
    if lean is not None:
        thin = (thin * math.cos(tilt) + lean * math.sin(tilt)).normalized()
    width = bv.cross(thin)
    if width.length < 1e-6:
        width = mathutils.Vector((1.0, 0.0, 0.0))
    else:
        width.normalize()
    thin = width.cross(bv).normalized()
    return width, bv, thin


def _lod_count(n, detail, floor=1):
    if detail >= 3:
        return max(floor, int(n))
    if detail == 2:
        return max(floor, int(n) // 2)
    return floor


def ogive_factor(t):
    """Graceful parabolic/ogive dome radius factor for t in [0 (tip), 1 (base)]."""
    tc = max(0.0, min(1.0, t))
    return 0.06 + 0.94 * (tc ** 0.56)


# ===========================================================================
# Pass C Smooth Drum Hull Loft
# ===========================================================================

def drum_loft(parts, name, role, stations, mat, detail=3, sides=None):
    """Smooth elliptical/cylindrical drum loft replacing flat octagonal slabs.

    Accepts the same station list ``[(z, half_w, half_h, y_offset, ch), ...]``
    as ``kit.hull_loft`` so every surface query in ``surface.py`` continues to
    anchor attachments accurately. Adds beveled nose/transom end-caps so
    weighted normals shade the hull like brushed space-naval steel.
    """
    if len(stations) < 2:
        return None
    if sides is None:
        sides = 20 if detail >= 3 else (14 if detail == 2 else 10)
    bm = bmesh.new()

    def _add_ring(z, rx, ry, yo):
        rx_c = max(rx, 0.02)
        ry_c = max(ry, 0.02)
        ring = []
        for k in range(sides):
            a = 2.0 * math.pi * k / float(sides)
            sx = math.cos(a) * rx_c
            sy = yo + math.sin(a) * ry_c
            ring.append(bm.verts.new(_bl_local((sx, sy, z))))
        return ring

    rings = []
    # Subtle beveled bow cap just ahead of station 0
    z0, w0, h0, y0, _ = stations[0]
    z1 = stations[1][0]
    bev0 = min(0.06, abs(z1 - z0) * 0.18, min(w0, h0) * 0.16)
    if detail >= 2 and bev0 > 0.01:
        rings.append(_add_ring(z0, w0 * 0.86, h0 * 0.86, y0))
        rings.append(_add_ring(z0 + bev0, w0, h0, y0))
    else:
        rings.append(_add_ring(z0, w0, h0, y0))

    for st in stations[1:-1]:
        z, w, h, yo, _ = st
        rings.append(_add_ring(z, w, h, yo))

    # Subtle beveled stern cap just before final station
    zn, wn, hn, yn, _ = stations[-1]
    zp = stations[-2][0]
    bevn = min(0.06, abs(zn - zp) * 0.18, min(wn, hn) * 0.16)
    if detail >= 2 and bevn > 0.01:
        rings.append(_add_ring(zn - bevn, wn, hn, yn))
        rings.append(_add_ring(zn, wn * 0.88, hn * 0.88, yn))
    else:
        rings.append(_add_ring(zn, wn, hn, yn))

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            bm.faces.new((r0[k], r0[k2], r1[k2], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return _bm_finish(bm, name, role, mat, parts, loc=(0.0, 0.0, 0.0))


# ===========================================================================
# Structural Ribs, Shrines, and Drum Bays
# ===========================================================================

def rib_ring(parts, name, mat, loc, radius, detail=3, ry=None,
             depth=None, proud=None):
    """Weathered silver architectural structural rib wrapping a circular or
    elliptical drum cleanly all the way around.

    Pass C: beveled stepped collar profile conforming to ``(rx, ry)`` so
    elliptical hulls never show stitch-dots, topped by a smooth raised center
    trim spine ridge at detail 2+.

    Detail: 0/1 = beveled collar mass; 2+ = collar + raised trim bead ring.
    """
    rx = max(radius, 0.16)
    ry_v = max(ry if ry is not None else radius, 0.16)
    dep = depth if depth is not None else sf.RIB_DEPTH
    pr = proud if proud is not None else max(sf.RIB_PROUD, 0.065)
    sides = 20 if detail >= 3 else (14 if detail == 2 else 10)
    half = dep * 0.5
    ch = min(half * 0.34, pr * 0.55)
    objs = []

    if detail >= 2:
        profile = [
            (rx - 0.02, ry_v - 0.02, -half),
            (rx + pr * 0.72, ry_v + pr * 0.72, -half + ch * 0.6),
            (rx + pr, ry_v + pr, -half + ch * 1.4),
            (rx + pr, ry_v + pr, half - ch * 1.4),
            (rx + pr * 0.72, ry_v + pr * 0.72, half - ch * 0.6),
            (rx - 0.02, ry_v - 0.02, half),
        ]
    else:
        profile = [
            (rx + pr * 0.85, ry_v + pr * 0.85, -half),
            (rx + pr, ry_v + pr, -half * 0.4),
            (rx + pr, ry_v + pr, half * 0.4),
            (rx + pr * 0.85, ry_v + pr * 0.85, half),
        ]
    collar = _elliptical_profile_ring(
        parts, name + '.rib-ring', kit.ROLE_ARMOUR, mat, loc, profile, sides)
    if collar:
        objs.append(collar)

    if detail >= 2:
        minor = max(sf.RIB_MINOR * 0.85, min(0.065, pr * 0.65))
        bead = _elliptical_tube_ring(
            parts, name + '.rib-bead', kit.ROLE_TRIM, mat, loc,
            rx + pr * 0.92, ry_v + pr * 0.92, minor,
            major_seg=sides, minor_seg=6 if detail >= 3 else 5)
        if bead:
            objs.append(bead)
    return objs


def shrine_can(parts, name, mat, loc, detail=3):
    """ONE reliquary / shrine cylinder with beveled silver end joints.

    Size stays the absolute ``sf.SHRINE_CAN_*`` module — never scaled.
    Detail: 0/1 = smooth can mass; 2 = + beveled end collars; 3 = + amber plaque.
    """
    objs = []
    r = sf.SHRINE_CAN_R
    ln = sf.SHRINE_CAN_LEN
    half = ln * 0.5
    sides = 16 if detail >= 3 else (12 if detail == 2 else 8)
    ch = 0.045
    if detail >= 2:
        profile = [
            (r * 0.84, r * 0.84, -half),
            (r, r, -half + ch),
            (r, r, -0.05),
            (r * 0.94, r * 0.94, -0.03),
            (r * 0.94, r * 0.94, 0.03),
            (r, r, 0.05),
            (r, r, half - ch),
            (r * 0.84, r * 0.84, half),
        ]
    else:
        profile = [
            (r * 0.90, r * 0.90, -half),
            (r, r, -half + ch),
            (r, r, half - ch),
            (r * 0.90, r * 0.90, half),
        ]
    body = _elliptical_profile_ring(
        parts, name + '.shrine-can', kit.ROLE_HULL, mat, loc, profile, sides)
    if body:
        objs.append(body)

    if detail >= 2:
        jh = half - sf.SHRINE_JOINT * 0.42
        jd = sf.SHRINE_JOINT * 0.5
        for suffix, dz in (('.joint.n', -jh), ('.joint.s', jh)):
            jloc = _add(loc, (0.0, 0.0, 1.0), dz)
            jprof = [
                (r + 0.015, r + 0.015, -jd),
                (r + 0.055, r + 0.055, -jd * 0.55),
                (r + 0.055, r + 0.055, jd * 0.55),
                (r + 0.015, r + 0.015, jd),
            ]
            joint = _elliptical_profile_ring(
                parts, name + suffix, kit.ROLE_ARMOUR, mat, jloc, jprof, sides)
            if joint:
                objs.append(joint)

    if detail >= 3:
        plaque = kit.box(parts, name + '.ritual-plaque', kit.ROLE_ACCENT,
                         _add(loc, (1.0, 0.0, 0.0), r + 0.005),
                         sf.PLAQUE, mat, bevel=0.016, segments=2)
        if plaque:
            objs.append(plaque)
    return objs


def shrine_procession(parts, name, mat, loc, count=4, pitch=None,
                      axis='z', detail=3):
    """Linear array of shrine_can. Count by argument, pitch ABSOLUTE."""
    if pitch is None:
        pitch = sf.SHRINE_PITCH
    step = _AXIS_DIR.get(axis, axis)
    if not isinstance(step, tuple):
        step = (0.0, 0.0, 1.0)
    n = _lod_count(count, detail, floor=1)
    if n < 1:
        return []
    span = pitch * (n - 1)
    origin = _add(loc, step, -span * 0.5)
    objs = []
    for i in range(n):
        cloc = _add(origin, step, pitch * i)
        objs.extend(shrine_can(parts, '%s.can.%02d' % (name, i), mat,
                               cloc, detail=detail))
    return objs


def drum_bay(parts, name, mat, loc, radius=None, length=None, detail=3,
             ry=None):
    """One repeating smooth cylindrical/elliptical bay with beveled rib rhythm.

    Detail: 0/1 = beveled bay mass; 2 = + end ribs; 3 = + mid rib.
    """
    if radius is None:
        radius = sf.DRUM_BAY_R
    if length is None:
        length = sf.DRUM_BAY_LEN
    rx = max(radius, 0.20)
    ry_v = max(ry if ry is not None else rx, 0.20)
    ln = max(length, 0.50)
    half = ln * 0.5
    sides = 18 if detail >= 3 else (14 if detail == 2 else 10)
    ch = min(0.06, ln * 0.10, min(rx, ry_v) * 0.14)
    objs = []
    profile = [
        (rx * 0.90, ry_v * 0.90, -half),
        (rx, ry_v, -half + ch),
        (rx, ry_v, half - ch),
        (rx * 0.90, ry_v * 0.90, half),
    ]
    bay = _elliptical_profile_ring(
        parts, name + '.drum-bay', kit.ROLE_HULL, mat, loc, profile, sides)
    if bay:
        objs.append(bay)
    if detail >= 2:
        inset = half - sf.RIB_DEPTH * 0.48
        objs.extend(rib_ring(parts, name + '.rib.n', mat,
                             _add(loc, (0.0, 0.0, 1.0), -inset),
                             rx, detail=detail, ry=ry_v))
        objs.extend(rib_ring(parts, name + '.rib.s', mat,
                             _add(loc, (0.0, 0.0, 1.0), inset),
                             rx, detail=detail, ry=ry_v))
    if detail >= 3:
        objs.extend(rib_ring(parts, name + '.rib.m', mat, loc, rx,
                             detail=detail, ry=ry_v))
    return objs


# ===========================================================================
# Framed Stowable Solar Sails & Clusters
# ===========================================================================

def folded_sail(parts, name, mat, loc, facing='up', detail=3,
                span=None, chord=None, sweep=0.22, tilt=None):
    """One framed stowable solar/pilgrimage vane on a structural mast spar.

    Pass C: sculpted swept-trapezoid beveled sail membrane with central boom
    spar, root mounting knuckle, twin outer edge frame spars, tip yardarm,
    and transverse fold battens so it reads as a rigid stowable space sail
    rather than a bare flat cardboard wedge.

    Detail: 0 = nothing; 1 = boom + beveled foil; 2 = + edge spars & yard;
    3 = + root yoke + cross-battens.
    """
    if detail < 1:
        return []
    boom_dir = _boom_xy(facing)
    sp = span if span is not None else sf.SAIL_SPAN
    ch = chord if chord is not None else sf.SAIL_CHORD
    tl = tilt if tilt is not None else sf.SAIL_TILT
    thick = max(0.042, sf.SAIL_THICK * 1.8)
    bury = sf.SAIL_BURY
    boom_r = max(sf.SAIL_BOOM_R, min(0.095, sp * 0.024))
    width_v, boom_v, thin_v = _sail_frame_basis(boom_dir, tl)

    def _pt(w_off, b_off, t_off):
        # Apply gentle aft sweep (+Z) as we move outboard along the boom
        z_sweep = sweep * max(0.0, b_off)
        return (
            loc[0] + width_v.x * w_off + boom_v.x * b_off + thin_v.x * t_off,
            loc[1] + width_v.y * w_off + boom_v.y * b_off + thin_v.y * t_off,
            loc[2] + width_v.z * w_off + boom_v.z * b_off + thin_v.z * t_off + z_sweep,
        )

    objs = []
    # Main central structural boom spar (buries into root host)
    p_root = _pt(0.0, -bury * 0.5, 0.0)
    p_tip = _pt(0.0, sp, 0.0)
    boom = kit.strut(parts, name + '.sail-boom', kit.ROLE_TRIM,
                     p_root, p_tip, mat, boom_r,
                     vertices=8 if detail >= 3 else 6)
    if boom:
        objs.append(boom)

    # Root hinge knuckle / yoke anchoring the sail cleanly into the mast/hull
    if detail >= 2:
        yoke = kit.box(parts, name + '.sail-yoke', kit.ROLE_HULL,
                       _pt(0.0, bury * 0.55, 0.0),
                       (max(0.16, ch * 0.22), max(0.16, ch * 0.22),
                        max(0.18, boom_r * 3.8)),
                       mat, bevel=0.022, segments=_segs(detail))
        if yoke:
            objs.append(yoke)

    # Swept trapezoidal beveled sail foil (narrow at root, wide at tip)
    root_hw = max(0.09, ch * 0.14)
    tip_hw = ch * 0.50
    ht = thick * 0.5
    b0 = bury * 0.20
    b1 = sp - 0.04
    bm = bmesh.new()
    # 3 stations along span with beveled cross-section (6-vert hexagonal foil)
    b_vals = (b0, (b0 + b1) * 0.5, b1) if detail >= 2 else (b0, b1)
    rings = []
    for bv_pos in b_vals:
        frac = (bv_pos - b0) / max(b1 - b0, 1e-4)
        hw = root_hw + (tip_hw - root_hw) * frac
        edge_w = hw * 0.84
        # 6-point beveled wing-foil cross-section (catches crisp rim specular)
        prof = [
            (-hw, 0.0),
            (-edge_w, ht),
            (edge_w, ht),
            (hw, 0.0),
            (edge_w, -ht),
            (-edge_w, -ht),
        ]
        ring = [bm.verts.new(_bl_local(_pt(wp, bv_pos, tp))) for wp, tp in prof]
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(6):
            k2 = (k + 1) % 6
            bm.faces.new((r0[k], r0[k2], r1[k2], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    foil = _bm_finish(bm, name + '.solar-foil', kit.ROLE_ARMOUR, mat, parts)
    if foil:
        objs.append(foil)

    # Outer leading & trailing structural edge spars + tip yardarm
    spar_r = max(0.024, boom_r * 0.62)
    if detail >= 2:
        for side_s, tag in ((-1.0, 'le'), (1.0, 'te')):
            e0 = _pt(side_s * root_hw, b0, 0.0)
            e1 = _pt(side_s * tip_hw, b1, 0.0)
            spar = kit.strut(parts, '%s.spar.%s' % (name, tag), kit.ROLE_TRIM,
                             e0, e1, mat, spar_r, vertices=6)
            if spar:
                objs.append(spar)
        yard = kit.strut(parts, name + '.sail-yard', kit.ROLE_TRIM,
                         _pt(-tip_hw * 1.02, b1, 0.0),
                         _pt(tip_hw * 1.02, b1, 0.0),
                         mat, max(spar_r * 1.15, 0.032), vertices=6)
        if yard:
            objs.append(yard)

    # Transverse folding battens along the sail face (detail 3)
    if detail >= 3:
        n_bat = 3 if sp >= 2.8 else 2
        for bi in range(n_bat):
            frac = (bi + 1) / float(n_bat + 1)
            bv_pos = b0 + (b1 - b0) * frac
            hw = root_hw + (tip_hw - root_hw) * frac
            bat = kit.strut(parts, '%s.batten.%d' % (name, bi), kit.ROLE_TRIM,
                            _pt(-hw * 0.96, bv_pos, 0.0),
                            _pt(hw * 0.96, bv_pos, 0.0),
                            mat, max(0.018, spar_r * 0.72), vertices=6)
            if bat:
                objs.append(bat)
    return objs


def sail_cluster(parts, name, mat, loc, count=4, hub_radius=0.35,
                 plane='xy', detail=3, angles=None, span=None, chord=None,
                 sweep=0.22):
    """Aft-facing framed solar vanes around a beveled structural hub drum.

    Pass C: smooth revolved chamfered hub cylinder with silver trim rings and
    solid radial root pegs into every vane. Optional ``angles`` list (radians
    from +X toward +Y) lets classes tailor sharp dorsal crests or dorsal+ventral
    asymmetrical fan clusters.
    """
    _ = plane
    if angles is not None:
        if detail >= 3:
            ang_list = list(angles)
        elif detail == 2:
            ang_list = list(angles)[::2] if len(angles) > 2 else list(angles)[:max(1, len(angles) // 2)]
        elif detail == 1:
            ang_list = list(angles)[:1]
        else:
            ang_list = []
    else:
        if detail >= 3:
            n = max(1, int(count))
        elif detail == 2:
            n = max(1, int(count) // 2)
        elif detail == 1:
            n = 1
        else:
            n = 0
        ang_list = [2.0 * math.pi * i / n + math.pi * 0.5 for i in range(n)]

    objs = []
    hub_r = max(min(hub_radius, 1.25), 0.22)
    hub_half = 0.16
    sides = 16 if detail >= 3 else (12 if detail == 2 else 10)
    hprof = [
        (hub_r * 0.86, hub_r * 0.86, -hub_half),
        (hub_r, hub_r, -hub_half + 0.04),
        (hub_r, hub_r, hub_half - 0.04),
        (hub_r * 0.86, hub_r * 0.86, hub_half),
    ]
    hub = _elliptical_profile_ring(
        parts, name + '.sail-hub', kit.ROLE_HULL, mat, loc, hprof, sides)
    if hub:
        objs.append(hub)
    if detail >= 2:
        hrib = _elliptical_tube_ring(
            parts, name + '.sail-hub.trim', kit.ROLE_TRIM, mat, loc,
            hub_r + 0.02, hub_r + 0.02, 0.036,
            major_seg=sides, minor_seg=6)
        if hrib:
            objs.append(hrib)

    if not ang_list:
        return objs
    for i, ang in enumerate(ang_list):
        radial = (math.cos(ang), math.sin(ang), 0.0)
        root = _add(loc, radial, hub_r - 0.05)
        peg = kit.strut(parts, '%s.peg.%d' % (name, i), kit.ROLE_TRIM,
                        _add(loc, radial, max(0.02, hub_r - 0.24)),
                        _add(loc, radial, hub_r + 0.20),
                        mat, 0.075, vertices=8 if detail >= 3 else 6)
        if peg:
            objs.append(peg)
        objs.extend(folded_sail(parts, '%s.vane.%d' % (name, i), mat,
                                root, facing=radial, detail=detail,
                                span=span, chord=chord, sweep=sweep))
    return objs


# ===========================================================================
# Sculpted Pleated Stowed Shelter Canvas Drapes
# ===========================================================================

def canvas_drape(parts, name, mat, loc, detail=3, scale=1.0):
    """Stowed pleated shelter sail hanging cleanly from a beveled keel cradle.

    Pass C: beveled armored keel cradle pad, transverse silver roller bar,
    sculpted multi-pleat draped shelter canopy (thick manifold bmesh with
    natural wave pleats and angled bottom edge), and bottom tension spars.
    """
    s = max(0.65, float(scale))
    objs = []
    pad_sz = (sf.CANVAS_PAD[0] * s, sf.CANVAS_PAD[1] * s, sf.CANVAS_PAD[2] * s)
    pad = kit.box(parts, name + '.drape-pad', kit.ROLE_HULL, loc,
                  pad_sz, mat, bevel=0.022 * s, segments=_segs(detail))
    if pad:
        objs.append(pad)

    w = sf.CANVAS[0] * s
    hang = sf.CANVAS[1] * s
    thick = max(0.085, sf.CANVAS_THICK * s * 0.9)
    hx, hy, hz = loc
    top_y = hy - 0.02 * s
    bot_y = hy - hang

    # Sculpted pleated shelter fabric canopy (closed thick manifold bmesh)
    cols = 6 if detail >= 3 else (4 if detail == 2 else 2)
    rows = 3 if detail >= 2 else 1
    bm = bmesh.new()
    front_grid = []
    back_grid = []
    for r in range(rows + 1):
        v = r / float(rows)  # 0 at top, 1 at bottom
        # Gentle inward taper + slight forward-aft billow
        width_scale = 0.88 + 0.12 * (1.0 - v * 0.35)
        yy = top_y + (bot_y - top_y) * v
        z_curve = math.sin(v * math.pi) * (0.08 * s) + v * (0.05 * s)
        f_row = []
        b_row = []
        for c in range(cols + 1):
            u = (c / float(cols)) * 2.0 - 1.0  # -1..1
            xx = hx + u * (w * 0.5 * width_scale)
            # Subtle vertical pleat folds deepening toward the hanging hem
            pleat = math.cos(u * math.pi * 2.0) * (0.048 * s * (0.25 + 0.75 * v))
            zz_c = hz + z_curve + pleat
            # Slight asymmetric diagonal hem lift (like concept art draped sails)
            y_hem = yy + (0.09 * s * v * (0.5 + 0.5 * u))
            f_row.append(bm.verts.new(_bl_local((xx, y_hem, zz_c + thick * 0.5))))
            b_row.append(bm.verts.new(_bl_local((xx, y_hem, zz_c - thick * 0.5))))
        front_grid.append(f_row)
        back_grid.append(b_row)

    for r in range(rows):
        for c in range(cols):
            bm.faces.new((front_grid[r][c], front_grid[r + 1][c],
                          front_grid[r + 1][c + 1], front_grid[r][c + 1]))
            bm.faces.new((back_grid[r][c], back_grid[r][c + 1],
                          back_grid[r + 1][c + 1], back_grid[r + 1][c]))
    # Stitch perimeter edges closed
    for c in range(cols):
        bm.faces.new((front_grid[0][c], front_grid[0][c + 1],
                      back_grid[0][c + 1], back_grid[0][c]))
        bm.faces.new((front_grid[rows][c], back_grid[rows][c],
                      back_grid[rows][c + 1], front_grid[rows][c + 1]))
    for r in range(rows):
        bm.faces.new((front_grid[r][0], back_grid[r][0],
                      back_grid[r + 1][0], front_grid[r + 1][0]))
        bm.faces.new((front_grid[r][cols], front_grid[r + 1][cols],
                      back_grid[r + 1][cols], back_grid[r][cols]))
    drape = _bm_finish(bm, name + '.canvas-drape', kit.ROLE_ARMOUR, mat, parts)
    if drape:
        objs.append(drape)

    if detail >= 2:
        bar_hw = w * 0.48
        bar = kit.strut(parts, name + '.drape-bar', kit.ROLE_TRIM,
                        (hx - bar_hw, hy - 0.02 * s, hz),
                        (hx + bar_hw, hy - 0.02 * s, hz),
                        mat, 0.042 * s, vertices=8 if detail >= 3 else 6)
        if bar:
            objs.append(bar)
    if detail >= 3:
        # Bottom tension hem weight spar
        hem_hw = w * 0.42
        hem = kit.strut(parts, name + '.drape-hem', kit.ROLE_TRIM,
                        (hx - hem_hw, bot_y + 0.02 * s, hz + 0.05 * s),
                        (hx + hem_hw, bot_y + 0.09 * s, hz + 0.05 * s),
                        mat, 0.028 * s, vertices=6)
        if hem:
            objs.append(hem)
    return objs


# ===========================================================================
# Geodesic Ogive Observation Nave Cage
# ===========================================================================

def nave_cage(parts, name, mat, loc, radius=None, length=None, detail=3,
              ry=None):
    """Curved geodesic ogive glass-frame cage pointing toward ship -Z.

    Pass C: eliminates blocky axis-aligned cubes in favour of graceful curved
    ogive silver meridian arches, stepped aft mounting collar, smooth
    elliptical latitude rings, and a sculpted forward astrolabe prow finial —
    leaving the warm candle-amber observation chamber clearly visible inside!

    Detail: 0 = stepped base collar + prow cap; 1 = + curved meridian arches;
    2 = + latitude structural rings; 3 = + dense meridian lattice + brow finial.
    """
    if radius is None:
        radius = sf.NAVE_R
    if length is None:
        length = sf.NAVE_LEN
    rx = max(radius, 0.28)
    ry_v = max(ry if ry is not None else rx, 0.28)
    ln = max(length, 0.70)
    lx, ly, lz = loc
    tip_z = lz - ln * 0.5
    base_z = lz + ln * 0.5
    sides = 20 if detail >= 3 else (14 if detail == 2 else 10)
    objs = []

    # Stepped beveled mounting collar at base (buries cleanly into bow drum)
    col_d = max(0.24, min(0.55, ln * 0.16))
    cprof = [
        (rx * 1.04, ry_v * 1.04, -col_d * 0.5),
        (rx * 1.09, ry_v * 1.09, -col_d * 0.20),
        (rx * 1.09, ry_v * 1.09, col_d * 0.22),
        (rx * 0.98, ry_v * 0.98, col_d * 0.5),
    ]
    collar = _elliptical_profile_ring(
        parts, name + '.nave-base', kit.ROLE_ARMOUR, mat,
        (lx, ly, base_z - col_d * 0.30), cprof, sides)
    if collar:
        objs.append(collar)

    # Sculpted tapered prow cap + forward astrolabe spire pointing toward -Z
    cap_r = max(0.08, min(rx, ry_v) * 0.24)
    cap_l = max(0.18, min(0.45, ln * 0.16))
    tprof = [
        (cap_r * 0.28, cap_r * 0.28, -cap_l * 0.55),
        (cap_r * 0.72, cap_r * 0.72, -cap_l * 0.12),
        (cap_r, cap_r, cap_l * 0.35),
        (cap_r * 0.78, cap_r * 0.78, cap_l * 0.55),
    ]
    tip = _elliptical_profile_ring(
        parts, name + '.nave-tip', kit.ROLE_TRIM, mat,
        (lx, ly, tip_z + cap_l * 0.40), tprof, 12 if detail >= 2 else 8)
    if tip:
        objs.append(tip)

    if detail >= 2:
        # Fine bow navigation needle extending just ahead of the prow cap
        spire_l = max(0.16, min(0.55, ln * 0.18))
        spire = kit.strut(parts, name + '.nave-spire', kit.ROLE_TRIM,
                          (lx, ly, tip_z + 0.08),
                          (lx, ly, tip_z - spire_l),
                          mat, max(0.022, cap_r * 0.18), vertices=6)
        if spire:
            objs.append(spire)

    if detail < 1:
        return objs

    # Curved ogive meridian arches from base collar to prow tip
    n_mer = 10 if detail >= 3 else (8 if detail == 2 else 6)
    n_steps = 5 if detail >= 3 else (4 if detail == 2 else 3)
    rib_r = max(0.026, min(0.068, min(rx, ry_v) * 0.048))
    rib_sides = 6 if detail >= 3 else 5
    for i in range(n_mer):
        ang = 2.0 * math.pi * i / float(n_mer)
        ca, sa = math.cos(ang), math.sin(ang)
        pts = []
        for s_i in range(n_steps + 1):
            t = s_i / float(n_steps)  # 0 at tip, 1 at base
            f = ogive_factor(t)
            zz = tip_z + 0.06 + (ln - 0.12) * t
            pts.append((lx + rx * f * ca, ly + ry_v * f * sa, zz))
        mer = _curved_tube(parts, '%s.nave-mer.%d' % (name, i), kit.ROLE_TRIM,
                           mat, pts, rib_r, sides=rib_sides)
        if mer:
            objs.append(mer)

    if detail < 2:
        return objs

    # Smooth elliptical latitude rings bracing the ogive arches
    lat_ts = (0.24, 0.50, 0.76) if detail >= 3 else (0.35, 0.70)
    lat_r = max(0.022, rib_r * 0.88)
    for j, t in enumerate(lat_ts):
        f = ogive_factor(t)
        zz = tip_z + 0.06 + (ln - 0.12) * t
        ring = _elliptical_tube_ring(
            parts, '%s.nave-lat.%d' % (name, j), kit.ROLE_ARMOUR, mat,
            (lx, ly, zz), rx * f, ry_v * f, lat_r,
            major_seg=sides, minor_seg=6 if detail >= 3 else 5)
        if ring:
            objs.append(ring)

    return objs


# ===========================================================================
# Recessed Candle-Amber Observation Gallery Bays
# ===========================================================================

def amber_bay_window(parts, glow, name, hull_mat, glow_mat, loc, size,
                     facing='starboard', mullions=3, detail=3):
    """Recessed candle-amber observation gallery bay with silver arch frame.

    ``size`` is ``(depth_into_hull, height_y, length_z)`` for flank facings
    (port/starboard) or ``(width_x, depth_into_hull, length_z)`` for dorsal.
    Keeps emissive deeply recessed and crisp behind structural mullions.

    Detail: 0 = nothing; 1 = recessed dark bay; 2 = + beveled frame + amber
    pane; 3 = + vertical silver mullions & sill trim.
    """
    if detail < 1:
        return []
    d = _dir(facing)
    sx, sy, sz = size
    objs = []
    if facing in ('port', 'starboard'):
        depth = max(sx, 0.12)
        bh = max(sy, 0.18)
        bl = max(sz, 0.32)
        frame_sz = (depth, bh + 0.10, bl + 0.12)
        well_sz = (depth * 0.65, bh * 0.84, bl * 0.88)
        pane_sz = (0.045, bh * 0.66, bl * 0.80)
        sign = 1.0 if facing == 'starboard' else -1.0
        # Outer silver frame buried cleanly into flank
        frame = kit.box(parts, name + '.bay-frame', kit.ROLE_ARMOUR,
                        (loc[0] - sign * depth * 0.30, loc[1], loc[2]),
                        frame_sz, hull_mat,
                        bevel=min(0.024, bh * 0.12), segments=_segs(detail))
        if frame:
            objs.append(frame)
        # Dark recessed interior backing well seated inboard of the amber glass
        well = kit.box(parts, name + '.bay-well', kit.ROLE_RECESS,
                       (loc[0] - sign * depth * 0.12, loc[1], loc[2]),
                       (depth * 0.44, bh * 0.86, bl * 0.90), hull_mat)
        if well:
            objs.append(well)
        if detail >= 2:
            # Recessed warm candle-amber observation glass proud of well, inside frame lip
            pane = kit.box(glow, name + '.bay-glow', kit.ROLE_RECESS,
                           (loc[0] + sign * (depth * 0.155), loc[1], loc[2]),
                           pane_sz, glow_mat)
            if pane:
                objs.append(_glow_tag(pane))
        if detail >= 3 and mullions >= 1:
            # Crisp vertical silver mullions dividing the glowing gallery bay
            mw = max(0.036, bl * 0.048)
            for mi in range(mullions):
                frac = (mi + 1) / float(mullions + 1) - 0.5
                mz = loc[2] + frac * (bl * 0.84)
                mul = kit.box(parts, '%s.mul.%d' % (name, mi), kit.ROLE_TRIM,
                              (loc[0] + sign * (depth * 0.195), loc[1], mz),
                              (0.055, bh * 0.94, mw), hull_mat,
                              bevel=0.008, segments=1)
                if mul:
                    objs.append(mul)
    else:
        # Dorsal / ventral facing
        bw = max(sx, 0.24)
        depth = max(sy, 0.12)
        bl = max(sz, 0.32)
        sign = 1.0 if d[1] >= 0.0 else -1.0
        frame = kit.box(parts, name + '.bay-frame', kit.ROLE_ARMOUR,
                        (loc[0], loc[1] - sign * depth * 0.30, loc[2]),
                        (bw + 0.10, depth, bl + 0.12), hull_mat,
                        bevel=min(0.024, bw * 0.12), segments=_segs(detail))
        if frame:
            objs.append(frame)
        well = kit.box(parts, name + '.bay-well', kit.ROLE_RECESS,
                       (loc[0], loc[1] - sign * depth * 0.12, loc[2]),
                       (bw * 0.86, depth * 0.44, bl * 0.90), hull_mat)
        if well:
            objs.append(well)
        if detail >= 2:
            pane = kit.box(glow, name + '.bay-glow', kit.ROLE_RECESS,
                           (loc[0], loc[1] + sign * (depth * 0.155), loc[2]),
                           (bw * 0.66, 0.045, bl * 0.80), glow_mat)
            if pane:
                objs.append(_glow_tag(pane))
    return objs
