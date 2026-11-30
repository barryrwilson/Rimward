"""Assembly equipment: optics, booms, report dish, hollow drives, radiators, daughters.

Pass C geometry craft (2026-09 owner-approved concept): smooth parabolic report
dish with zero rib poke-through and gap-free circular rim, true hollow revolved
stern thruster nozzles with glowing teal cores, deeply recessed bezeled teal
optics, beveled survey vanes and radiators, articulated contact manipulator
arms, sculpted resource hoppers and foundry cells, Assembly weapon barbettes,
and nested daughter craft.

Size conventions (verified against scripts/ship_kit.py source):
    kit.box / plate_course / plate_grid / panel_lines / greeble_field
    / chamfer_block / taper_block / wedge / hull_loft   -> FULL extents
    kit.cyl / torus / strut                             -> real radius / depth

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
Emissive parts go in the glow list with skin_role 'glow' (teal by palette).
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

_CYL_ROT = {
    'nose': sf.CYL_ALONG_Z,
    'stern': sf.CYL_ALONG_Z,
    'port': sf.CYL_ALONG_X,
    'starboard': sf.CYL_ALONG_X,
    'up': sf.CYL_ALONG_Y,
    'down': sf.CYL_ALONG_Y,
}


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _dir(facing):
    if isinstance(facing, tuple):
        return facing
    return _FACE_DIR.get(facing, (0.0, 0.0, -1.0))


def _add(a, b, s=1.0):
    return (a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s)


def _bl_local(ship_xyz):
    """Ship-space local offset -> Blender local offset (x, -z, y)."""
    x, y, z = ship_xyz
    return (x, -z, y)


def _segs(detail):
    return 2 if detail >= 3 else 1


def _cyl_v(detail, hi=20, mid=14, lo=10):
    if detail >= 3:
        return hi
    if detail == 2:
        return mid
    return lo


def _bm_finish(bm, name, role, mat, parts, loc=(0.0, 0.0, 0.0)):
    """Finalise a bmesh into a linked scene object at ship-space loc."""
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


def _torus_mesh(parts, name, role, loc, major, minor, mat, rotation=(0, 0, 0),
                major_seg=22, minor_seg=8):
    """Smooth custom torus for Pass C optic bezels, rims, and nozzle lips."""
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major,
        minor_radius=minor,
        major_segments=major_seg,
        minor_segments=minor_seg,
        location=_bl_local(loc),
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    parts.append(obj)
    return obj


def _aim_long_axis(obj, ship_dir):
    target = mathutils.Vector((ship_dir[0], -ship_dir[2], ship_dir[1]))
    if target.length < 1e-6:
        return
    obj.rotation_euler = _BL_LONG.rotation_difference(target.normalized()).to_euler()


def _lens_scale(facing, r, flat=0.34):
    """Flattened sphere scale along ``facing`` axis for a recessed domed iris."""
    if facing in ('port', 'starboard'):
        return (max(0.035, r * flat), r, r)
    if facing in ('up', 'down'):
        return (r, max(0.035, r * flat), r)
    return (r, r, max(0.035, r * flat))


def _radial_axes(facing):
    """Two unit vectors orthogonal to ``facing``."""
    if facing in ('port', 'starboard'):
        return (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)
    if facing in ('up', 'down'):
        return (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)
    return (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)


def _revolved_axis(parts, name, role, mat, loc, profile, sides, facing='stern',
                   cap_start=True, cap_end=True):
    """Closed revolved solid along ``facing`` from ``profile`` = [(r, axial), ...]."""
    if len(profile) < 2 or sides < 3:
        return None
    d = _dir(facing)
    u, v = _radial_axes(facing)
    bm = bmesh.new()
    rings = []
    for r, ax in profile:
        rr = max(r, 1e-4)
        ring = []
        for k in range(sides):
            a = 2.0 * math.pi * k / float(sides)
            ca, sa = math.cos(a), math.sin(a)
            sx = d[0] * ax + (u[0] * ca + v[0] * sa) * rr
            sy = d[1] * ax + (u[1] * ca + v[1] * sa) * rr
            sz = d[2] * ax + (u[2] * ca + v[2] * sa) * rr
            ring.append(bm.verts.new(_bl_local((sx, sy, sz))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            bm.faces.new((r0[k], r0[k2], r1[k2], r1[k]))
    if cap_start:
        bm.faces.new(rings[0][::-1])
    if cap_end:
        bm.faces.new(rings[-1])
    return _bm_finish(bm, name, role, mat, parts, loc=loc)


# ===========================================================================
# Optics & sockets
# ===========================================================================

def teal_optic(parts, glow, name, hull_mat, glow_mat, loc, radius=None,
               facing='nose', detail=3):
    """Deeply recessed circular teal optical assembly in a beveled dark collar.

    Pass C: smooth 24-segment chamfered outer barrel, metallic trim bezel
    torus, recessed dark optical chamber well, gently domed glowing teal iris
    lens seated inside the rim, and 4 alignment lugs on large hero optics.

    Detail: 0 = collar mass; 1 = collar + recess well; 2+ = + trim bezel +
    domed teal iris (+ alignment lugs at detail 3 for large optics).
    """
    if radius is None:
        radius = sf.OPTIC_COLLAR_R
    d = _dir(facing)
    rot = _CYL_ROT.get(facing, sf.CYL_ALONG_Z)
    depth = max(sf.OPTIC_DEPTH, radius * 0.44)
    is_hero = radius >= 0.34
    if detail >= 3:
        verts = 20 if is_hero else 16
    elif detail == 2:
        verts = 12
    else:
        verts = 10
    objs = []

    # Chamfered outer optical housing buried inboard of surface plane.
    if detail >= 2:
        ch = min(0.030, radius * 0.12, depth * 0.24)
        z_in = -depth + 0.055
        z_out = 0.055
        profile = [
            (radius * 0.96, z_in),
            (radius * 1.02, z_in + ch),
            (radius * 1.02, z_out - ch),
            (radius * 0.90, z_out),
        ]
        col = _revolved_axis(parts, name + '.teal-optic.collar', kit.ROLE_HULL,
                             hull_mat, loc, profile, verts, facing=facing)
    else:
        col_c = _add(loc, d, -depth * 0.5 + 0.04)
        col = kit.cyl(parts, name + '.teal-optic.collar', kit.ROLE_HULL, col_c,
                      radius, depth, hull_mat, rotation=rot, vertices=verts)
    if col:
        objs.append(col)

    if detail >= 1:
        # Dark recessed aperture backing well inside the housing lip.
        well = kit.cyl(parts, name + '.well', kit.ROLE_RECESS,
                       _add(loc, d, 0.025), radius * 0.78, 0.055,
                       hull_mat, rotation=rot, vertices=verts)
        if well:
            objs.append(well)

    if detail >= 2:
        # Crisp circular trim bezel ring catching HDR rim reflections.
        if detail >= 3 or is_hero:
            minor = max(0.022, min(0.055, radius * 0.11))
            bezel = _torus_mesh(parts, name + '.bezel', kit.ROLE_TRIM,
                                _add(loc, d, 0.055), radius * 0.86, minor,
                                hull_mat, rotation=rot,
                                major_seg=verts,
                                minor_seg=6 if detail >= 3 else 5)
            if bezel:
                objs.append(bezel)

        # Gently domed glowing teal iris lens recessed cleanly inside the rim.
        iris_r = max(0.075, radius * 0.52)
        if detail >= 3:
            iris = kit.sphere(glow, name + '.iris', kit.ROLE_RECESS,
                              _add(loc, d, 0.036),
                              _lens_scale(facing, iris_r, flat=0.30),
                              glow_mat, segments=12 if is_hero else 10)
        else:
            iris = kit.cyl(glow, name + '.iris', kit.ROLE_RECESS,
                           _add(loc, d, 0.042), iris_r, 0.05,
                           glow_mat, rotation=rot, vertices=10)
        if iris:
            objs.append(_glow_tag(iris))

    if detail >= 3 and radius >= 0.28:
        # Four machined calibration clamp lugs around large survey optics.
        u, v = _radial_axes(facing)
        lug_s = max(0.065, radius * 0.18)
        for k in range(4):
            a = math.pi * 0.25 + k * math.pi * 0.5
            ca, sa = math.cos(a), math.sin(a)
            off = (u[0] * ca + v[0] * sa,
                   u[1] * ca + v[1] * sa,
                   u[2] * ca + v[2] * sa)
            lc = _add(_add(loc, d, 0.025), off, radius * 0.94)
            lug = kit.box(parts, '%s.lug.%d' % (name, k), kit.ROLE_HULL, lc,
                          (lug_s, lug_s, lug_s), hull_mat)
            if lug:
                objs.append(lug)
    return objs


def instrument_petal(parts, name, mat, loc, facing='starboard', size=None,
                     detail=3):
    """One beveled survey vane / probe-launch petal with dark root collar.

    FACING: tip direction (nose / stern / port / starboard / up / down).
    ``loc`` is the petal centre. Default ``size`` is (PETAL_W, PETAL_T,
    PETAL_LEN). Caller buries ~0.16 of length into the host body.

    Detail: 0 = nothing; 1 = beveled vane; 2+ = + root collar + spine rib.
    """
    if detail < 1:
        return []
    if size is None:
        size = (sf.PETAL_W, sf.PETAL_T, sf.PETAL_LEN)
    d = _dir(facing)
    sx = max(size[0], 0.16)
    sy = max(size[1], 0.08)
    sz = max(size[2], 0.28)
    bev = min(0.018, min(sx, sy) * 0.22) if detail >= 2 else 0.0
    objs = []

    petal = kit.taper_block(parts, name + '.instrument-petal', kit.ROLE_ARMOUR,
                            loc, (sx, sy, sz), mat,
                            front=(0.42, 0.78), back=(1.0, 1.0), bevel=bev)
    if not petal:
        return []
    _aim_long_axis(petal, (-d[0], -d[1], -d[2]))
    objs.append(petal)

    if detail >= 2:
        # Dark machined root mounting cuff where the vane joins the bus can.
        root_c = _add(loc, d, -sz * 0.36)
        cuff = kit.box(parts, name + '.cuff', kit.ROLE_HULL, root_c,
                       (sx * 1.12, sy * 1.38, max(0.14, sz * 0.24)), mat,
                       bevel=0.012, segments=_segs(detail))
        if cuff:
            _aim_long_axis(cuff, (-d[0], -d[1], -d[2]))
            objs.append(cuff)

    if detail >= 3:
        # Central dark sensor channel rib along the vane length.
        rib = kit.taper_block(parts, name + '.spine', kit.ROLE_RECESS,
                              _add(loc, d, sz * 0.04),
                              (max(0.06, sx * 0.28), sy * 1.18, sz * 0.76),
                              mat, front=(0.55, 0.85), back=(1.0, 1.0),
                              bevel=0.008)
        if rib:
            _aim_long_axis(rib, (-d[0], -d[1], -d[2]))
            objs.append(rib)
    return objs


def fabrication_socket(parts, glow, name, hull_mat, glow_mat, loc,
                       radius=None, facing='nose', detail=3):
    """Sample-exchange / daughter-nesting aperture: chamfered dark collar,
    deep recess well, smooth clamping torus lip, radial latches, and teal iris.

    Detail: 0 = collar; 1 = + well; 2 = + lip + iris; 3 = + 4 clamp latches.
    """
    if radius is None:
        radius = sf.FAB_SOCKET_COLLAR_R
    d = _dir(facing)
    rot = _CYL_ROT.get(facing, sf.CYL_ALONG_Z)
    depth = max(sf.FAB_SOCKET_DEPTH, radius * 0.32)
    verts = _cyl_v(detail, 24, 16, 12)
    objs = []

    if detail >= 2:
        ch = min(0.036, radius * 0.10, depth * 0.22)
        z_in = -depth + 0.07
        z_out = 0.07
        profile = [
            (radius * 0.96, z_in),
            (radius * 1.04, z_in + ch),
            (radius * 1.04, z_out - ch),
            (radius * 0.92, z_out),
        ]
        col = _revolved_axis(parts, name + '.socket.collar', kit.ROLE_HULL,
                             hull_mat, loc, profile, verts, facing=facing)
    else:
        col = kit.cyl(parts, name + '.socket.collar', kit.ROLE_HULL,
                      _add(loc, d, -depth * 0.5 + 0.06),
                      radius, depth, hull_mat, rotation=rot, vertices=verts)
    if col:
        objs.append(col)

    if detail >= 1:
        well = kit.cyl(parts, name + '.socket.well', kit.ROLE_RECESS,
                       _add(loc, d, 0.025), radius * 0.76, 0.08,
                       hull_mat, rotation=rot, vertices=verts)
        if well:
            objs.append(well)

    if detail >= 2:
        lip = _torus_mesh(parts, name + '.socket.lip', kit.ROLE_TRIM,
                          _add(loc, d, 0.068), radius * 0.86,
                          max(sf.JOINT_MINOR, radius * 0.085),
                          hull_mat, rotation=rot,
                          major_seg=24 if detail >= 3 else 16,
                          minor_seg=8 if detail >= 3 else 6)
        if lip:
            objs.append(lip)
        iris_r = max(0.10, radius * 0.46)
        iris = kit.sphere(glow, name + '.socket.iris', kit.ROLE_RECESS,
                          _add(loc, d, 0.038),
                          _lens_scale(facing, iris_r, flat=0.28),
                          glow_mat, segments=14 if detail >= 3 else 10)
        if iris:
            objs.append(_glow_tag(iris))

    if detail >= 3:
        # Four machined docking latch dogs around the socket rim.
        u, v = _radial_axes(facing)
        ls = max(0.08, radius * 0.20)
        for k in range(4):
            a = k * math.pi * 0.5 + math.pi * 0.25
            ca, sa = math.cos(a), math.sin(a)
            off = (u[0] * ca + v[0] * sa,
                   u[1] * ca + v[1] * sa,
                   u[2] * ca + v[2] * sa)
            lc = _add(_add(loc, d, 0.04), off, radius * 0.94)
            latch = kit.box(parts, '%s.latch.%d' % (name, k), kit.ROLE_HULL,
                            lc, (ls, ls, ls), hull_mat,
                            bevel=0.012, segments=2)
            if latch:
                objs.append(latch)
    return objs


def antenna_mast(parts, name, mat, loc, height=None, detail=3):
    """Stepped survey mast with base collar and optional cross-dipole bar.

    FACING: stands along +Y. Root buried 0.14 below ``loc``.
    Detail: 0 = nothing; 1 = shaft; 2 = + base collar; 3 = + cross-bar.
    """
    if detail < 1:
        return []
    if height is None:
        height = sf.ANTENNA_H
    h = max(height, 0.40)
    lx, ly, lz = loc
    objs = []
    shaft = kit.strut(parts, name + '.mast', kit.ROLE_TRIM,
                      (lx, ly - 0.14, lz), (lx, ly + h, lz),
                      mat, sf.ANTENNA_R, vertices=8 if detail >= 2 else 6)
    if shaft:
        objs.append(shaft)
    if detail >= 2:
        base = kit.cyl(parts, name + '.base', kit.ROLE_HULL,
                       (lx, ly + 0.04, lz), sf.ANTENNA_R * 2.1, 0.14,
                       mat, rotation=sf.CYL_ALONG_Y, vertices=10)
        if base:
            objs.append(base)
    if detail >= 3 and h >= 0.90:
        # Subtle high-frequency dipole crossbar near upper third of mast.
        bar = kit.box(parts, name + '.dipole', kit.ROLE_TRIM,
                      (lx, ly + h * 0.68, lz),
                      (0.24, 0.045, 0.045), mat, bevel=0.008, segments=1)
        if bar:
            objs.append(bar)
    return objs


def antenna_forest(parts, glow, name, hull_mat, glow_mat, loc, count=5,
                   detail=3, seed=1):
    """Cluster of stepped survey masts seated on a beveled charcoal plinth.

    FACING: each mast stands +Y. ``loc`` is the forest centre on the deck.
    Count steps down with detail: 3 = ``count``, 2 = half, 1 = 1, 0 = empty.
    """
    if detail < 1:
        return []
    if detail >= 3:
        n = max(1, int(count))
    elif detail == 2:
        n = max(1, int(count) // 2)
    else:
        n = 1
    rand = kit.rng(int(seed) & 0xFFFFFFFF)
    objs = []
    lx, ly, lz = loc
    if detail >= 2:
        plinth = kit.box(parts, name + '.plinth', kit.ROLE_HULL,
                         (lx, ly - 0.02, lz), (0.50, 0.14, 0.86), hull_mat,
                         bevel=0.018, segments=_segs(detail))
        if plinth:
            objs.append(plinth)
    tallest = None
    tall_h = -1.0
    for i in range(n):
        ox = (rand() - 0.5) * 0.36
        oz = (rand() - 0.5) * 0.70
        h = sf.ANTENNA_H * (0.82 + rand() * 0.28)
        mast = antenna_mast(parts, '%s.ant.%d' % (name, i), hull_mat,
                            (lx + ox, ly, lz + oz), height=h, detail=detail)
        objs.extend(mast)
        if h > tall_h:
            tall_h = h
            tallest = (lx + ox, ly + h, lz + oz)
    if detail >= 2 and tallest is not None:
        tip = kit.sphere(glow, name + '.marker', kit.ROLE_RECESS, tallest,
                         (0.052, 0.052, 0.052), glow_mat, segments=10)
        if tip:
            objs.append(_glow_tag(tip))
    return objs


# ===========================================================================
# Hollow revolved stern thruster nozzles & drive face
# ===========================================================================

def hollow_nozzle(parts, glow, name, hull_mat, glow_mat, loc, radius, length,
                  detail=3, facing='stern', collar_role=kit.ROLE_HULL):
    """True hollow revolved thruster bell with beveled exit lip & teal core.

    ``loc`` is the forward mounting root (buried inboard by caller); the bell
    extends ``length`` along ``facing`` (default stern +Z). The interior is a
    genuine recessed hollow chamber so the glowing teal exhaust core is clearly
    visible from astern and 3/4 stern angles — never occluded by a flat cap.
    """
    r = max(radius, 0.07)
    ln = max(length, 0.16)
    d = _dir(facing)
    rot = _CYL_ROT.get(facing, sf.CYL_ALONG_Z)
    verts = 18 if detail >= 3 else (14 if detail == 2 else (10 if detail == 1 else 8))
    objs = []

    # True closed-manifold hollow bell wall: outer conical shroud -> beveled
    # exit lip -> deep hollow inner chamber wall -> recessed back floor.
    r_root = r * 0.90
    r_mid = r * 0.96
    r_lip = r * 1.12
    r_in = r * 0.80
    wall_t = max(0.025, r * 0.14)
    r_in = min(r_in, r_lip - wall_t)
    z_floor = ln * 0.42
    if detail >= 2:
        profile = [
            (r_root * 0.85, -0.06),
            (r_root, 0.0),
            (r_mid, ln * 0.48),
            (r_lip, ln * 0.90),
            (r_lip * 0.96, ln),
            (r_in + wall_t * 0.25, ln),
            (r_in, ln * 0.92),
            (r_in * 0.86, z_floor),
            (0.004, z_floor - 0.02),
        ]
    else:
        profile = [
            (r_root, -0.04),
            (r_lip, ln),
            (r_in, ln),
            (r_in * 0.86, z_floor),
            (0.004, z_floor - 0.02),
        ]
    bell = _revolved_axis(parts, name + '.bell', collar_role, hull_mat,
                          loc, profile, verts, facing=facing,
                          cap_start=True, cap_end=False)
    if bell:
        objs.append(bell)

    if detail >= 2:
        # Raised machined metallic exit rim & mid cooling band.
        lip_minor = max(0.022, min(0.055, r * 0.13))
        lip = _torus_mesh(parts, name + '.lip', kit.ROLE_TRIM,
                          _add(loc, d, ln - lip_minor * 0.25),
                          r_lip * 0.92, lip_minor, hull_mat, rotation=rot,
                          major_seg=18 if detail >= 3 else 12,
                          minor_seg=6 if detail >= 3 else 5)
        if lip:
            objs.append(lip)
        if detail >= 3 and ln >= 0.34:
            band = kit.cyl(parts, name + '.band', kit.ROLE_RECESS,
                           _add(loc, d, ln * 0.46), r_mid * 1.08,
                           max(0.07, ln * 0.16), hull_mat,
                           rotation=rot, vertices=verts)
            if band:
                objs.append(band)

    # Recessed glowing teal plasma core cleanly inside the hollow mouth.
    core_r = max(0.05, r_in * 0.88)
    core_z = ln * 0.72 if detail >= 2 else ln * 0.80
    if detail >= 3:
        core = kit.sphere(glow, name + '.core', kit.ROLE_RECESS,
                          _add(loc, d, core_z),
                          _lens_scale(facing, core_r, flat=0.38),
                          glow_mat, segments=10)
    else:
        core = kit.cyl(glow, name + '.core', kit.ROLE_RECESS,
                       _add(loc, d, core_z), core_r, 0.05,
                       glow_mat, rotation=rot,
                       vertices=10 if detail >= 1 else 8)
    if core:
        objs.append(_glow_tag(core))
    return objs


def drive_face(parts, glow, name, hull_mat, glow_mat, loc, half_w, half_h,
               nozzles=4, depth=0.50, detail=3):
    """Countable hollow nozzle group 2/4/6/8 on a beveled charcoal housing.

    FACING: nozzles look stern (+Z). ``loc`` is the housing back-face centre.
    Throats stay inside 72 % of the face half-extents.
    """
    n = nozzles
    if detail == 1:
        n = max(2, nozzles // 2)
    elif detail <= 0:
        n = 2
    grid = {2: (2, 1), 4: (2, 2), 6: (3, 2), 8: (4, 2)}
    if n in grid:
        cols, rows = grid[n]
    else:
        cols = int(math.ceil(math.sqrt(n)))
        rows = int(math.ceil(n / float(cols)))
    objs = []
    lx, ly, lz = loc
    hw = max(half_w, 0.28)
    hh = max(half_h, 0.22)
    hz = lz - depth * 0.5 + 0.12
    bev = min(0.03, min(hw, hh) * 0.12) if detail >= 2 else 0.0
    hous = kit.chamfer_block(parts, name + '.housing', kit.ROLE_HULL,
                             (lx, ly, hz), (hw * 2.0, hh * 2.0, depth),
                             hull_mat, chamfer=min(hw, hh) * 0.22, bevel=bev)
    if hous:
        objs.append(hous)
    face_z = lz + 0.04
    span_x = hw * 0.70
    span_y = hh * 0.70
    pitch_x = (2.0 * span_x) / cols
    pitch_y = (2.0 * span_y) / rows
    r = max(0.075, min(pitch_x, pitch_y) * 0.34)
    noz_len = max(0.18, r * 1.45)
    made = 0
    for row in range(rows):
        for col in range(cols):
            if made >= n:
                break
            nx = lx - span_x + pitch_x * (col + 0.5)
            ny = ly - span_y + pitch_y * (row + 0.5)
            objs.extend(hollow_nozzle(parts, glow, '%s.noz.%d' % (name, made),
                                      hull_mat, glow_mat, (nx, ny, face_z),
                                      r, noz_len, detail=detail,
                                      facing='stern'))
            made += 1
    return objs


def radiator_panel(parts, name, mat, loc, size, detail=3):
    """FLAT beveled thermal slab. Always built (primary outline mass)."""
    sx, sy, sz = size
    sx = max(sx, 0.20)
    sy = max(sy, 0.08)
    sz = max(sz, 0.28)
    bev = min(0.018, min(sx, sy, sz) * 0.22) if detail >= 2 else 0.0
    panel = kit.box(parts, name + '.radiator', kit.ROLE_HULL, loc,
                    (sx, sy, sz), mat, bevel=bev, segments=_segs(detail))
    if panel:
        return [panel]
    return []


def docking_collar(parts, glow, name, hull_mat, glow_mat, loc,
                   facing='down', detail=3):
    """Fleet-diameter docking collar. Bore is sf.COLLAR_BORE = 0.62.

    Pass C: smooth 24-segment chamfered barrel, deep bore recess, smooth outer
    clamping torus lip, 4 radial guide clamps at detail 3, and teal status slit.
    """
    d = _dir(facing)
    rot = _CYL_ROT.get(facing, sf.CYL_ALONG_Y)
    bore = sf.COLLAR_BORE
    r_bar = bore + 0.14
    depth = 0.36
    verts = _cyl_v(detail, 24, 16, 12)
    objs = []

    if detail >= 2:
        ch = 0.032
        z_in = -depth + 0.10
        z_out = 0.08
        profile = [
            (r_bar * 0.96, z_in),
            (r_bar, z_in + ch),
            (r_bar, z_out - ch),
            (r_bar * 0.92, z_out),
        ]
        bar = _revolved_axis(parts, name + '.collar.barrel', kit.ROLE_HULL,
                             hull_mat, loc, profile, verts, facing=facing)
    else:
        bar = kit.cyl(parts, name + '.collar.barrel', kit.ROLE_HULL,
                      _add(loc, d, -depth * 0.5 + 0.12),
                      r_bar, depth, hull_mat, rotation=rot, vertices=verts)
    if bar:
        objs.append(bar)

    if detail >= 1:
        bd = kit.cyl(parts, name + '.collar.bore', kit.ROLE_RECESS,
                     _add(loc, d, 0.03), bore, 0.07,
                     hull_mat, rotation=rot, vertices=verts)
        if bd:
            objs.append(bd)

    if detail >= 2:
        lip = _torus_mesh(parts, name + '.collar.lip', kit.ROLE_TRIM,
                          _add(loc, d, 0.075), bore + 0.07,
                          sf.JOINT_MINOR * 1.1, hull_mat, rotation=rot,
                          major_seg=24 if detail >= 3 else 16,
                          minor_seg=8 if detail >= 3 else 6)
        if lip:
            objs.append(lip)
        slit = kit.box(glow, name + '.collar.mark', kit.ROLE_RECESS,
                       _add(loc, d, 0.06),
                       (sf.STATUS_SLIT[0], sf.STATUS_SLIT[1], sf.STATUS_SLIT[2]),
                       glow_mat)
        if slit:
            objs.append(_glow_tag(slit))

    if detail >= 3:
        u, v = _radial_axes(facing)
        for k in range(4):
            a = k * math.pi * 0.5 + math.pi * 0.25
            ca, sa = math.cos(a), math.sin(a)
            off = (u[0] * ca + v[0] * sa,
                   u[1] * ca + v[1] * sa,
                   u[2] * ca + v[2] * sa)
            lc = _add(_add(loc, d, 0.03), off, r_bar * 0.96)
            lug = kit.box(parts, '%s.clamp.%d' % (name, k), kit.ROLE_HULL,
                          lc, (0.11, 0.11, 0.11), hull_mat,
                          bevel=0.014, segments=2)
            if lug:
                objs.append(lug)
    return objs


# ===========================================================================
# Survey-probe lineage hardware (2026-09 redesign — Pass C)
# ===========================================================================

def _dish_zr(r, R, depth):
    return -depth * (1.0 - (r / R) ** 2)


def report_dish(parts, name, hull_mat, loc, radius, hole_r, gores=12,
                detail=3, seed=1, depth=None, thick=None):
    """THE REPORT DISH: smooth annular high-gain paraboloid facing home (+Z).

    Pass C overhaul:
      * Each gore is subdivided into smooth angular steps (30..42 segments at
        lod0 -> <= 12 deg per step, well below Blender 5.2's 38-deg smooth
        angle) so the parabolic bowl catches unbroken HDR specular bands.
      * Gap-free profiled circular outer rim ring + backing rim flange matched
        to the exact dish circumference (zero daylight gaps).
      * Bold dark central aperture collar framing the stern drive cluster.
      * Curved parabolic radial gore seam ribs on the concave front face and
        curved parabolic backing truss ribs + concentric stiffener ring on the
        convex back face — mathematically guaranteed NEVER to poke through the
        concave front of the dish.
      * Smooth multi-segment curved faded-orange re-fabricated gore.
    """
    R = max(radius, 0.30)
    h = min(max(hole_r, 0.06), R * 0.62)
    if depth is None:
        depth = R * sf.DISH_DEPTH_RATIO
    if thick is None:
        thick = max(sf.DISH_THICK, min(0.45, R * 0.026))
    g = max(6, int(gores))
    if detail >= 3:
        sub = 3 if g <= 12 else 2
        n = 6
    elif detail == 2:
        sub = 2 if g <= 10 else 1
        n = 4
    elif detail == 1:
        sub = 1
        n = 3
    else:
        g = min(g, 10)
        sub = 1
        n = 2
    g_total = g * sub
    rand = kit.rng(int(seed) & 0xFFFFFFFF)
    twist = (rand() - 0.5) * 0.10

    def zr(r):
        return _dish_zr(r, R, depth)

    radii = [h + (R - h) * i / float(n) for i in range(n + 1)]
    angles = [2.0 * math.pi * k / float(g_total) + twist for k in range(g_total)]
    objs = []

    # ── 1. Smooth parabolic off-white bowl with chamfered inner/outer lips ──
    bm = bmesh.new()
    front = []
    back = []
    for r in radii:
        fr = []
        br = []
        zf = zr(r)
        zb = zf - thick
        for a in angles:
            ca, sa = math.cos(a), math.sin(a)
            fr.append(bm.verts.new(_bl_local((r * ca, r * sa, zf))))
            br.append(bm.verts.new(_bl_local((r * ca, r * sa, zb))))
        front.append(fr)
        back.append(br)

    # Outer beveled rim edge ring (breaks 90-deg lip for clean HDR catch-light)
    rim_mid = []
    r_bevel = R + max(0.014, thick * 0.16)
    z_mid = -thick * 0.5
    for a in angles:
        rim_mid.append(bm.verts.new(_bl_local((r_bevel * math.cos(a),
                                               r_bevel * math.sin(a), z_mid))))

    for i in range(n):
        for k in range(g_total):
            k2 = (k + 1) % g_total
            bm.faces.new((front[i][k], front[i][k2], front[i + 1][k2], front[i + 1][k]))
            bm.faces.new((back[i + 1][k], back[i + 1][k2], back[i][k2], back[i][k]))
    for k in range(g_total):
        k2 = (k + 1) % g_total
        bm.faces.new((front[0][k2], front[0][k], back[0][k], back[0][k2]))
        bm.faces.new((front[n][k], front[n][k2], rim_mid[k2], rim_mid[k]))
        bm.faces.new((rim_mid[k], rim_mid[k2], back[n][k2], back[n][k]))

    bowl = _bm_finish(bm, name + '.report-dish', kit.ROLE_ARMOUR, hull_mat,
                      parts, loc=loc)
    if bowl:
        objs.append(bowl)

    # ── 2. Smooth curved faded-orange re-fabricated gore (detail 1+) ────────
    if detail >= 1:
        kg = int(rand() * g) % g
        a0 = 2.0 * math.pi * kg / float(g) + twist
        a1 = 2.0 * math.pi * (kg + 1) / float(g) + twist
        # Tiny angular inset so the dark radial gore seams frame it cleanly.
        pad = min(0.008, (a1 - a0) * 0.04) if detail >= 2 else 0.0
        g_angs = [a0 + pad + (a1 - a0 - 2.0 * pad) * s / float(sub)
                  for s in range(sub + 1)]
        proud = max(0.016, min(0.055, thick * 0.18))
        bm = bmesh.new()
        fr_g = []
        br_g = []
        for r in radii:
            zf = zr(r) + proud
            zb = zr(r) - thick - proud
            fr_g.append([bm.verts.new(_bl_local((r * math.cos(a), r * math.sin(a), zf)))
                         for a in g_angs])
            br_g.append([bm.verts.new(_bl_local((r * math.cos(a), r * math.sin(a), zb)))
                         for a in g_angs])
        for i in range(n):
            for s in range(sub):
                bm.faces.new((fr_g[i][s], fr_g[i][s + 1],
                              fr_g[i + 1][s + 1], fr_g[i + 1][s]))
                bm.faces.new((br_g[i + 1][s], br_g[i + 1][s + 1],
                              br_g[i][s + 1], br_g[i][s]))
            # Radial side walls of the orange gore
            bm.faces.new((fr_g[i][0], fr_g[i + 1][0],
                          br_g[i + 1][0], br_g[i][0]))
            bm.faces.new((fr_g[i + 1][sub], fr_g[i][sub],
                          br_g[i][sub], br_g[i + 1][sub]))
        for s in range(sub):
            bm.faces.new((fr_g[0][s + 1], fr_g[0][s],
                          br_g[0][s], br_g[0][s + 1]))
            bm.faces.new((fr_g[n][s], fr_g[n][s + 1],
                          br_g[n][s + 1], br_g[n][s]))
        gore = _bm_finish(bm, name + '.orange-gore', kit.ROLE_ACCENT,
                          hull_mat, parts, loc=loc)
        if gore:
            objs.append(gore)

    # ── 3. Gap-free circular outer rim + dark central aperture collar ───────
    if detail >= 2:
        rim_t = max(sf.DISH_RIM_MINOR, min(0.24, R * 0.018))
        # Outer profiled circular trim lip (exact g_total alignment -> zero gap)
        rim_prof = [
            (R - rim_t * 0.5, -thick - rim_t * 0.35),
            (R + rim_t * 0.55, -thick - rim_t * 0.15),
            (R + rim_t * 0.85, -thick * 0.5),
            (R + rim_t * 0.55, rim_t * 0.55),
            (R - rim_t * 0.35, rim_t * 0.55),
            (R - rim_t * 0.65, 0.0),
        ]
        bm = bmesh.new()
        rings = []
        for rr, zz in rim_prof:
            rings.append([bm.verts.new(_bl_local((rr * math.cos(a),
                                                  rr * math.sin(a), zz)))
                          for a in angles])
        np = len(rings)
        for p in range(np):
            p2 = (p + 1) % np
            for k in range(g_total):
                k2 = (k + 1) % g_total
                bm.faces.new((rings[p][k], rings[p][k2],
                              rings[p2][k2], rings[p2][k]))
        rim = _bm_finish(bm, name + '.rim', kit.ROLE_TRIM, hull_mat,
                         parts, loc=loc)
        if rim:
            objs.append(rim)

        # Twin-flange dark backing rim ring (concept side-view signature)
        if detail >= 3:
            r_bk = R * 0.965
            z_bk = zr(r_bk) - thick
            fl_w = max(0.06, min(0.32, R * 0.024))
            fl_d = max(0.06, min(0.28, R * 0.022))
            fl_prof = [
                (r_bk - fl_w, z_bk + thick * 0.3),
                (r_bk + fl_w * 0.3, z_bk + thick * 0.3),
                (r_bk + fl_w * 0.3, z_bk - fl_d),
                (r_bk - fl_w, z_bk - fl_d),
            ]
            bm = bmesh.new()
            rings = []
            for rr, zz in fl_prof:
                rings.append([bm.verts.new(_bl_local((rr * math.cos(a),
                                                      rr * math.sin(a), zz)))
                              for a in angles])
            for p in range(4):
                p2 = (p + 1) % 4
                for k in range(g_total):
                    k2 = (k + 1) % g_total
                    bm.faces.new((rings[p][k], rings[p][k2],
                                  rings[p2][k2], rings[p2][k]))
            flange = _bm_finish(bm, name + '.rim-flange', kit.ROLE_HULL,
                                hull_mat, parts, loc=loc)
            if flange:
                objs.append(flange)

        # Bold dark circular central aperture collar (concept aft-view ring)
        z_h = zr(h)
        ap_w = max(0.08, min(0.55, R * 0.048))
        ap_prof = [
            (max(0.04, h * 0.92), z_h - thick - 0.05),
            (h + ap_w, z_h - thick - 0.04),
            (h + ap_w, z_h + max(0.05, thick * 0.45)),
            (h + ap_w * 0.55, z_h + max(0.075, thick * 0.65)),
            (max(0.04, h * 0.92), z_h + max(0.065, thick * 0.55)),
        ]
        bm = bmesh.new()
        rings = []
        for rr, zz in ap_prof:
            rings.append([bm.verts.new(_bl_local((rr * math.cos(a),
                                                  rr * math.sin(a), zz)))
                          for a in angles])
        np = len(rings)
        for p in range(np):
            p2 = (p + 1) % np
            for k in range(g_total):
                k2 = (k + 1) % g_total
                bm.faces.new((rings[p][k], rings[p][k2],
                              rings[p2][k2], rings[p2][k]))
        ap_ring = _bm_finish(bm, name + '.aperture-collar', kit.ROLE_RECESS,
                             hull_mat, parts, loc=loc)
        if ap_ring:
            objs.append(ap_ring)

        # ── 4. Concave-face curved radial gore seams (batched, zero poke) ──
        seam_hw = max(0.016, min(0.075, R * 0.0055))
        seam_p = max(0.014, min(0.045, thick * 0.16))
        bm_s = bmesh.new()
        for k in range(g):
            a = 2.0 * math.pi * k / float(g) + twist
            ca, sa = math.cos(a), math.sin(a)
            tx, ty = -sa * seam_hw, ca * seam_hw
            s_rings = []
            for r in radii:
                zf = zr(r)
                cx, cy = r * ca, r * sa
                v0 = bm_s.verts.new(_bl_local((cx - tx, cy - ty, zf + seam_p)))
                v1 = bm_s.verts.new(_bl_local((cx + tx, cy + ty, zf + seam_p)))
                v2 = bm_s.verts.new(_bl_local((cx + tx, cy + ty, zf - thick * 0.55)))
                v3 = bm_s.verts.new(_bl_local((cx - tx, cy - ty, zf - thick * 0.55)))
                s_rings.append((v0, v1, v2, v3))
            for i in range(n):
                r0, r1 = s_rings[i], s_rings[i + 1]
                for e in range(4):
                    e2 = (e + 1) % 4
                    bm_s.faces.new((r0[e], r0[e2], r1[e2], r1[e]))
            bm_s.faces.new(s_rings[0][::-1])
            bm_s.faces.new(s_rings[-1])
        seams = _bm_finish(bm_s, name + '.gore-seams', kit.ROLE_RECESS,
                           hull_mat, parts, loc=loc)
        if seams:
            objs.append(seams)

        # ── 5. Curved parabolic back-side structural ribs (strictly <= zr) ─
        step = 1 if detail >= 3 else 2
        rib_hw = max(0.032, min(0.14, R * 0.011))
        bm_r = bmesh.new()
        for k in range(0, g, step):
            a = 2.0 * math.pi * k / float(g) + twist
            ca, sa = math.cos(a), math.sin(a)
            tx, ty = -sa * rib_hw, ca * rib_hw
            r_rings = []
            for i, r in enumerate(radii):
                t = i / float(n)
                # Taper rib depth: deep structural spine near hub, slim at rim.
                rh = max(0.06, min(0.65, R * (0.068 * (1.0 - 0.62 * t))))
                zf = zr(r) - thick * 0.35   # buried strictly behind concave face
                zb = zr(r) - thick - rh
                cx, cy = r * ca, r * sa
                v0 = bm_r.verts.new(_bl_local((cx - tx, cy - ty, zf)))
                v1 = bm_r.verts.new(_bl_local((cx + tx, cy + ty, zf)))
                v2 = bm_r.verts.new(_bl_local((cx + tx, cy + ty, zb)))
                v3 = bm_r.verts.new(_bl_local((cx - tx, cy - ty, zb)))
                r_rings.append((v0, v1, v2, v3))
            for i in range(n):
                r0, r1 = r_rings[i], r_rings[i + 1]
                for e in range(4):
                    e2 = (e + 1) % 4
                    bm_r.faces.new((r0[e], r0[e2], r1[e2], r1[e]))
            bm_r.faces.new(r_rings[0][::-1])
            bm_r.faces.new(r_rings[-1])
        ribs = _bm_finish(bm_r, name + '.back-ribs', kit.ROLE_HULL,
                          hull_mat, parts, loc=loc)
        if ribs:
            objs.append(ribs)

        # ── 6. Concentric mid-dish backing stiffener ring (detail 3) ───────
        if detail >= 3:
            r_mid = h + (R - h) * 0.56
            z_m = zr(r_mid) - thick
            sw = max(0.055, min(0.28, R * 0.022))
            sd = max(0.075, min(0.36, R * 0.032))
            st_prof = [
                (r_mid - sw, z_m + thick * 0.25),
                (r_mid + sw, z_m + thick * 0.25),
                (r_mid + sw * 0.85, z_m - sd),
                (r_mid - sw * 0.85, z_m - sd),
            ]
            bm = bmesh.new()
            rings = []
            for rr, zz in st_prof:
                rings.append([bm.verts.new(_bl_local((rr * math.cos(a),
                                                      rr * math.sin(a), zz)))
                              for a in angles])
            for p in range(4):
                p2 = (p + 1) % 4
                for k in range(g_total):
                    k2 = (k + 1) % g_total
                    bm.faces.new((rings[p][k], rings[p][k2],
                                  rings[p2][k2], rings[p2][k]))
            stiff = _bm_finish(bm, name + '.back-ring', kit.ROLE_HULL,
                               hull_mat, parts, loc=loc)
            if stiff:
                objs.append(stiff)
    return objs


def _nozzle_layout(n, ring_r):
    """(x, y) offsets for n clearly separated nozzles inside radius ring_r."""
    if n <= 1:
        return [(0.0, 0.0)]
    if n == 2:
        return [(-ring_r * 0.50, 0.0), (ring_r * 0.50, 0.0)]
    if n == 4:
        d = ring_r * 0.48
        return [(-d, -d), (d, -d), (-d, d), (d, d)]
    out = []
    for i in range(n):
        a = 2.0 * math.pi * i / float(n) + math.pi / float(n)
        out.append((ring_r * 0.64 * math.cos(a), ring_r * 0.64 * math.sin(a)))
    return out


def stern_cluster(parts, glow, name, hull_mat, glow_mat, z0, z1, half_w, half_h,
                  nozzles, dish_r, z_rim, detail=3, seed=1, gores=12,
                  x=0.0, y=0.0):
    """Sculpted drive housing + stepped neck + structural dish braces + smooth
    report dish + countable hollow glowing teal nozzle cluster.
    """
    objs = []
    hw_ = max(half_w, 0.24)
    hh_ = max(half_h, 0.20)
    hlen = max(0.30, z1 - z0)
    hzc = (z0 + z1) * 0.5
    bev = min(0.036, min(hw_, hh_) * 0.12) if detail >= 2 else 0.0

    # Beveled charcoal drive housing core
    hous = kit.chamfer_block(parts, name + '.housing', kit.ROLE_HULL,
                             (x, y, hzc), (hw_ * 2.0, hh_ * 2.0, hlen),
                             hull_mat, chamfer=min(hw_, hh_) * 0.24, bevel=bev)
    if hous:
        objs.append(hous)

    # Stepped housing collars and radial cooling ribs (detail 2+)
    if detail >= 2:
        col_r = min(hw_, hh_) * 1.04
        for tag, cz in (('fwd', z0 + hlen * 0.16), ('aft', z1 - hlen * 0.14)):
            cr = kit.cyl(parts, '%s.hous-collar.%s' % (name, tag),
                         kit.ROLE_RECESS, (x, y, cz), col_r,
                         max(0.10, hlen * 0.14), hull_mat,
                         rotation=sf.CYL_ALONG_Z,
                         vertices=_cyl_v(detail, 20, 14, 10))
            if cr:
                objs.append(cr)
        if detail >= 3:
            rw = max(0.07, min(hw_, hh_) * 0.18)
            for k, (dx, dy) in enumerate(((1.0, 0.0), (-1.0, 0.0),
                                          (0.0, 1.0), (0.0, -1.0))):
                ox = dx * (hw_ - rw * 0.20)
                oy = dy * (hh_ - rw * 0.20)
                rib = kit.box(parts, '%s.hous-rib.%d' % (name, k),
                              kit.ROLE_RECESS, (x + ox, y + oy, hzc),
                              (rw, rw, hlen * 0.78), hull_mat,
                              bevel=min(0.014, rw * 0.20), segments=2)
                if rib:
                    objs.append(rib)

    # Generous central drive aperture & stepped reactor neck
    neck_r = max(0.24, min(hw_, hh_) * 0.78)
    hole_r = max(0.14, min(dish_r * 0.45, neck_r * 0.84))
    depth = dish_r * sf.DISH_DEPTH_RATIO
    z_vertex = z_rim + _dish_zr(hole_r, dish_r, depth)
    n0 = z1 - 0.12
    n1 = max(z_vertex + 0.16, n0 + 0.30)
    n_verts = _cyl_v(detail, 24, 16, 12)
    neck = kit.cyl(parts, name + '.neck', kit.ROLE_HULL,
                   (x, y, (n0 + n1) * 0.5), neck_r, n1 - n0, hull_mat,
                   rotation=sf.CYL_ALONG_Z, vertices=n_verts)
    if neck:
        objs.append(neck)
    if detail >= 2:
        n_ring = _torus_mesh(parts, name + '.neck-collar', kit.ROLE_TRIM,
                             (x, y, (n0 + n1) * 0.5), neck_r * 1.04,
                             max(0.035, neck_r * 0.09), hull_mat,
                             rotation=sf.CYL_ALONG_Z,
                             major_seg=22 if detail >= 3 else 16,
                             minor_seg=8 if detail >= 3 else 6)
        if n_ring:
            objs.append(n_ring)

    # Structural dish-brace struts anchoring the housing to the dish back wall
    if detail >= 2 and dish_r >= 1.2:
        n_br = 6 if (detail >= 3 and dish_r >= 8.0) else 4
        r_b = hole_r + (dish_r - hole_r) * 0.46
        z_b = z_rim + _dish_zr(r_b, dish_r, depth) - max(sf.DISH_THICK, dish_r * 0.026) * 0.75
        z_a = min(z1 - 0.08, z_b - 0.15)
        br_r = max(0.055, min(0.26, dish_r * 0.015))
        for k in range(n_br):
            a = 2.0 * math.pi * k / float(n_br) + math.pi / float(n_br)
            ca, sa = math.cos(a), math.sin(a)
            p0 = (x + ca * (min(hw_, hh_) * 0.72),
                  y + sa * (min(hw_, hh_) * 0.72), z_a)
            p1 = (x + ca * r_b, y + sa * r_b, z_b)
            st = kit.strut(parts, '%s.dish-brace.%d' % (name, k),
                           kit.ROLE_HULL, p0, p1, hull_mat, br_r,
                           vertices=8 if detail >= 3 else 6)
            if st:
                objs.append(st)

    # Smooth parabolic report dish
    objs.extend(report_dish(parts, name + '.dish', hull_mat, (x, y, z_rim),
                            dish_r, hole_r, gores=gores, detail=detail,
                            seed=seed))

    # Countable hollow glowing teal drive nozzles firing through dish center
    n = nozzles
    if detail == 1:
        n = max(1, nozzles // 2)
    elif detail <= 0:
        n = min(nozzles, 2)
    layout = _nozzle_layout(n, neck_r * 0.88)
    if n <= 1:
        rn = neck_r * 0.54
    elif n == 2:
        rn = neck_r * 0.34
    elif n <= 4:
        rn = neck_r * 0.29
    else:
        rn = neck_r * 0.21
    z_exit = z_rim - 0.04
    b0 = z1 - 0.10
    blen = max(0.32, z_exit - b0)
    for i, (ox, oy) in enumerate(layout):
        objs.extend(hollow_nozzle(parts, glow, '%s.noz.%d' % (name, i),
                                  hull_mat, glow_mat, (x + ox, y + oy, b0),
                                  rn, blen, detail=detail, facing='stern'))
    return objs


def survey_boom(parts, glow, name, hull_mat, glow_mat, root, length,
                detail=3, seed=1):
    """One forward survey boom (magnetometer / RTG): smooth shaft along -Z,
    beveled root flange, stepped collars, beveled sensor head, teal tip orb.

    ``root`` is buried >= 0.20 inside the survey head can by the caller.
    Detail: 0 = shaft; 1 = + head box; 2 = + collars + root; 3 = + tip + coil.
    """
    ln = max(length, 0.40)
    rx, ry, rz = root
    tip = (rx, ry, rz - ln)
    objs = []
    shaft = kit.strut(parts, name + '.boom', kit.ROLE_TRIM, root, tip,
                      hull_mat, sf.BOOM_R, vertices=8 if detail >= 2 else 6)
    if shaft:
        objs.append(shaft)
    if detail >= 1:
        bw, bh, bd = sf.BOOM_TIP_BOX
        bev = 0.018 if detail >= 2 else 0.0
        head = kit.box(parts, name + '.boom-head', kit.ROLE_HULL,
                       (rx, ry, rz - ln + bd * 0.5 - 0.02), (bw, bh, bd),
                       hull_mat, bevel=bev, segments=_segs(detail))
        if head:
            objs.append(head)
    if detail >= 2:
        # Root mounting flange & stepped segment collars along the boom.
        rf = kit.cyl(parts, name + '.root-flange', kit.ROLE_HULL,
                     (rx, ry, rz - 0.28), sf.BOOM_COLLAR_R * 1.25, 0.14,
                     hull_mat, rotation=sf.CYL_ALONG_Z, vertices=12)
        if rf:
            objs.append(rf)
        n = max(1, int(ln / 0.9))
        for i in range(n):
            cz = rz - ln * (i + 0.5) / float(n)
            col = kit.cyl(parts, '%s.collar.%d' % (name, i), kit.ROLE_HULL,
                          (rx, ry, cz), sf.BOOM_COLLAR_R, 0.10, hull_mat,
                          rotation=sf.CYL_ALONG_Z,
                          vertices=12 if detail >= 3 else 8)
            if col:
                objs.append(col)
    if detail >= 3:
        # Magnetometer sensor collar ring & glowing teal tip beacon.
        coil = _torus_mesh(parts, name + '.coil', kit.ROLE_TRIM,
                           (rx, ry, rz - ln + 0.08), sf.BOOM_COLLAR_R * 1.15,
                           0.026, hull_mat, rotation=sf.CYL_ALONG_Z,
                           major_seg=14, minor_seg=6)
        if coil:
            objs.append(coil)
        mk = kit.sphere(glow, name + '.tip', kit.ROLE_RECESS,
                        (rx, ry, rz - ln - 0.02),
                        (sf.BOOM_TIP_R, sf.BOOM_TIP_R, sf.BOOM_TIP_R),
                        glow_mat, segments=12)
        if mk:
            objs.append(_glow_tag(mk))
    return objs


def boom_set(parts, glow, name, hull_mat, glow_mat, head_loc, head_r, head_z0,
             lengths, detail=3, seed=1):
    """Two to four survey booms of UNEQUAL length rooted in the head can."""
    objs = []
    n = len(lengths)
    use = lengths if detail >= 1 else lengths[:1]
    rand = kit.rng(int(seed) & 0xFFFFFFFF)
    for i, ln in enumerate(use):
        a = math.pi * 0.5 + 2.0 * math.pi * i / max(n, 1) + (rand() - 0.5) * 0.2
        rr = head_r * 0.48
        root = (head_loc[0] + math.cos(a) * rr, head_loc[1] + math.sin(a) * rr,
                head_z0 + 0.30)
        objs.extend(survey_boom(parts, glow, '%s.%d' % (name, i), hull_mat,
                                glow_mat, root, ln + 0.30, detail=detail,
                                seed=seed + i))
    return objs


def radiator_set(parts, name, mat, loc, seat_r, length, reach, count=2,
                 detail=3):
    """Flat beveled charcoal radiator panels beside the reactor (G3).

    Pass C: segments=2 beveled thermal slabs, machined root manifold header
    bars burying cleanly into the can, subtle longitudinal heat-pipe ribs at
    detail 3, and beveled faded-orange outer tip strips.
    """
    objs = []
    dirs = [(0.0, 1.0), (0.0, -1.0)]
    if count >= 4:
        dirs += [(1.0, 0.0), (-1.0, 0.0)]
    segs = _segs(detail)
    bev = 0.018 if detail >= 2 else 0.0
    for i, (dx, dy) in enumerate(dirs):
        dist = seat_r - 0.15 + reach * 0.5
        c = (loc[0] + dx * dist, loc[1] + dy * dist, loc[2])
        if abs(dx) > 0.5:
            size = (reach, 0.11, length)
            esz = (0.12, 0.15, length)
            e = (loc[0] + dx * (seat_r - 0.15 + reach - 0.05), loc[1], loc[2])
            hsz = (0.24, 0.18, length * 1.04)
            hc = (loc[0] + dx * (seat_r - 0.04), loc[1], loc[2])
        else:
            size = (0.11, reach, length)
            esz = (0.15, 0.12, length)
            e = (loc[0], loc[1] + dy * (seat_r - 0.15 + reach - 0.05), loc[2])
            hsz = (0.18, 0.24, length * 1.04)
            hc = (loc[0], loc[1] + dy * (seat_r - 0.04), loc[2])
        panel = kit.box(parts, '%s.radiator.%d' % (name, i), kit.ROLE_HULL,
                        c, size, mat, bevel=bev, segments=segs)
        if panel:
            objs.append(panel)
        if detail >= 2:
            edge = kit.box(parts, '%s.radiator-edge.%d' % (name, i),
                           kit.ROLE_ACCENT, e, esz, mat,
                           bevel=0.016, segments=segs)
            if edge:
                objs.append(edge)
            hdr = kit.box(parts, '%s.radiator-hdr.%d' % (name, i),
                          kit.ROLE_RECESS, hc, hsz, mat,
                          bevel=0.016, segments=1)
            if hdr:
                objs.append(hdr)
        if detail >= 3:
            # Subtle twin longitudinal structural manifold strips keeping slab flat.
            for ri, frac in enumerate((0.34, 0.68)):
                rd = seat_r - 0.15 + reach * frac
                if abs(dx) > 0.5:
                    rc = (loc[0] + dx * rd, loc[1], loc[2])
                    rsz = (0.07, 0.145, length * 0.98)
                else:
                    rc = (loc[0], loc[1] + dy * rd, loc[2])
                    rsz = (0.145, 0.07, length * 0.98)
                pipe = kit.box(parts, '%s.rad-pipe.%d.%d' % (name, i, ri),
                               kit.ROLE_TRIM, rc, rsz, mat,
                               bevel=0.008, segments=1)
                if pipe:
                    objs.append(pipe)
    return objs


def manipulator_arm(parts, name, mat, root, elbow, tip, detail=3):
    """Articulated contact-probe manipulator arm with turret shoulder mount,
    sleeved boom segments, machined elbow hinge drum, and twin-jaw pincer claw.
    """
    objs = []
    v_seg = 10 if detail >= 3 else 8
    s1 = kit.strut(parts, name + '.arm-a', kit.ROLE_TRIM, root, elbow, mat,
                   sf.ARM_R, vertices=v_seg)
    s2 = kit.strut(parts, name + '.arm-b', kit.ROLE_TRIM, elbow, tip, mat,
                   sf.ARM_R * 0.92, vertices=v_seg)
    objs.extend([o for o in (s1, s2) if o])

    # Forearm direction for orienting the wrist & pincer jaws.
    v_fore = mathutils.Vector((tip[0] - elbow[0],
                               tip[1] - elbow[1],
                               tip[2] - elbow[2]))
    if v_fore.length < 1e-4:
        v_fore = mathutils.Vector((0.0, 0.0, -1.0))
    else:
        v_fore.normalize()
    fdir = (v_fore.x, v_fore.y, v_fore.z)

    cw, ch, cd = sf.ARM_CLAW
    bev = 0.016 if detail >= 2 else 0.0
    claw = kit.box(parts, name + '.claw', kit.ROLE_HULL, tip, (cw, ch, cd),
                   mat, bevel=bev, segments=_segs(detail))
    if claw:
        _aim_long_axis(claw, (-fdir[0], -fdir[1], -fdir[2]))
        objs.append(claw)

    if detail >= 1:
        # Turret shoulder mount + machined elbow hinge housing.
        sh = kit.sphere(parts, name + '.shoulder', kit.ROLE_HULL, root,
                        (0.16, 0.16, 0.16), mat, segments=12 if detail >= 3 else 8)
        el = kit.sphere(parts, name + '.elbow', kit.ROLE_HULL, elbow,
                        (0.14, 0.14, 0.14), mat, segments=12 if detail >= 3 else 8)
        objs.extend([o for o in (sh, el) if o])

    if detail >= 2:
        # Mid-segment reinforcing cuffs & articulated twin pincer jaws.
        mid1 = ((root[0] + elbow[0]) * 0.5, (root[1] + elbow[1]) * 0.5,
                (root[2] + elbow[2]) * 0.5)
        mid2 = ((elbow[0] + tip[0]) * 0.5, (elbow[1] + tip[1]) * 0.5,
                (elbow[2] + tip[2]) * 0.5)
        for tag, mp, p_a, p_b in (('a', mid1, root, elbow),
                                  ('b', mid2, elbow, tip)):
            seg_v = mathutils.Vector((p_b[0] - p_a[0], p_b[1] - p_a[1],
                                      p_b[2] - p_a[2]))
            if seg_v.length > 0.25:
                seg_v.normalize()
                c0 = (mp[0] - seg_v.x * 0.10, mp[1] - seg_v.y * 0.10,
                      mp[2] - seg_v.z * 0.10)
                c1 = (mp[0] + seg_v.x * 0.10, mp[1] + seg_v.y * 0.10,
                      mp[2] + seg_v.z * 0.10)
                cuff = kit.strut(parts, '%s.cuff.%s' % (name, tag),
                                 kit.ROLE_HULL, c0, c1, mat,
                                 sf.ARM_R * 1.45, vertices=10)
                if cuff:
                    objs.append(cuff)

        # Twin pincer tongs extending forward from the wrist block.
        up = mathutils.Vector((0.0, 1.0, 0.0))
        side = v_fore.cross(up)
        if side.length < 1e-3:
            side = mathutils.Vector((1.0, 0.0, 0.0))
        else:
            side.normalize()
        for jtag, sgn in (('l', -1.0), ('r', 1.0)):
            j0 = (tip[0] + side.x * sgn * (cw * 0.36) + fdir[0] * (cd * 0.25),
                  tip[1] + side.y * sgn * (cw * 0.36) + fdir[1] * (cd * 0.25),
                  tip[2] + side.z * sgn * (cw * 0.36) + fdir[2] * (cd * 0.25))
            j1 = (tip[0] + side.x * sgn * (cw * 0.22) + fdir[0] * (cd * 0.92),
                  tip[1] + side.y * sgn * (cw * 0.22) + fdir[1] * (cd * 0.92),
                  tip[2] + side.z * sgn * (cw * 0.22) + fdir[2] * (cd * 0.92))
            jaw = kit.strut(parts, '%s.jaw.%s' % (name, jtag), kit.ROLE_TRIM,
                            j0, j1, mat, 0.042, vertices=6)
            if jaw:
                objs.append(jaw)
    return objs


def cradle(parts, name, mat, host_pt, craft_pt, detail=3):
    """Structural docking cradle hanging a nested daughter craft from a keel.

    Pass C: twin charcoal pylons, host mounting collar plate, and cross-brace
    spreader bar at detail >= 2. Always built for solid connection.
    """
    objs = []
    for i, dz in enumerate((-0.22, 0.22)):
        a = (host_pt[0], host_pt[1], host_pt[2] + dz)
        b = (craft_pt[0], craft_pt[1], craft_pt[2] + dz)
        s = kit.strut(parts, '%s.cradle.%d' % (name, i), kit.ROLE_HULL, a, b,
                      mat, 0.085, vertices=8 if detail >= 2 else 6)
        if s:
            objs.append(s)
    if detail >= 2:
        # Host mounting yoke pad & mid spreader cross-bar.
        pad = kit.box(parts, name + '.cradle.pad', kit.ROLE_RECESS,
                      (host_pt[0], host_pt[1] - 0.06, host_pt[2]),
                      (0.28, 0.14, 0.62), mat, bevel=0.016, segments=1)
        if pad:
            objs.append(pad)
        mid_y = (host_pt[1] + craft_pt[1]) * 0.5
        brace = kit.strut(parts, name + '.cradle.brace', kit.ROLE_TRIM,
                          (host_pt[0], mid_y, host_pt[2] - 0.22),
                          (host_pt[0], mid_y, host_pt[2] + 0.22),
                          mat, 0.055, vertices=6)
        if brace:
            objs.append(brace)
    return objs


def daughter_craft(parts, glow, name, hull_mat, glow_mat, loc, detail=3,
                   seed=1):
    """The nested light-class daughter: one can, one boom, one smooth report
    dish, and one hollow central nozzle.

    ABSOLUTE size (sf.DAUGHTER_*), never scaled by the host. Returns
    (objs, can_r).
    """
    from . import lineage as ln
    d = max(0, detail - 1)
    r = sf.DAUGHTER_CAN_R
    cx, cy, cz = loc
    objs = []
    can, sides = ln.bus_can(parts, name + '.can', hull_mat, (cx, cy, cz), r,
                            0.80, detail=d, seed=seed, rows=1, band=False)
    objs.extend(can)
    objs.extend(ln.spine_bar(parts, name, hull_mat, cz + 0.20, cz + 0.85,
                             0.15, x=cx, y=cy, detail=min(d, 1)))
    objs.extend(stern_cluster(parts, glow, name + '.stern', hull_mat, glow_mat,
                              cz + 0.55, cz + 0.85, 0.28, 0.24, 1,
                              sf.DAUGHTER_DISH_R, cz + 1.15, detail=min(d, 1),
                              seed=seed + 5, gores=16 if detail >= 2 else 10,
                              x=cx, y=cy))
    if detail >= 1:
        objs.extend(survey_boom(parts, glow, name + '.boom', hull_mat, glow_mat,
                                (cx, cy + 0.12, cz - 0.10), 1.35 + 0.30,
                                detail=d, seed=seed + 9))
        f = ln.top_facet(sides)
        objs.extend(teal_optic(parts, glow, name + '.eye', hull_mat, glow_mat,
                               ln.facet_point((cx, cy, cz), r, sides, f, -0.10),
                               radius=0.16, facing='up', detail=d))
    return objs, r


# ===========================================================================
# Class-specific Pass C Assembly constructs (Heavy / Freighter)
# ===========================================================================

def weapon_barbette(parts, glow, name, hull_mat, glow_mat, loc, radius=0.40,
                    height=0.48, facing='up', detail=3):
    """Assembly-native armored optical/beam weapon barbette (Heavy class).

    Beveled octagonal turret pedestal, chamfered armored shroud, twin forward
    barrels with muzzle collars, and a recessed teal targeting optic.
    ``facing`` is 'up' (+Y) or 'down' (-Y).
    """
    if detail < 1:
        return []
    lx, ly, lz = loc
    sy = 1.0 if facing == 'up' else -1.0
    r = max(radius, 0.24)
    h = max(height, 0.26)
    segs = _segs(detail)
    objs = []

    # Stepped circular pedestal ring buried cleanly into the host can.
    ped = kit.cyl(parts, name + '.ped', kit.ROLE_RECESS,
                  (lx, ly + sy * (h * 0.20 - 0.08), lz),
                  r * 1.08, h * 0.45 + 0.16, hull_mat,
                  rotation=sf.CYL_ALONG_Y, vertices=_cyl_v(detail, 18, 12, 10))
    if ped:
        objs.append(ped)

    # Beveled armored turret mantle block
    mantle_y = ly + sy * (h * 0.56)
    mantle = kit.chamfer_block(parts, name + '.mantle', kit.ROLE_ARMOUR,
                               (lx, mantle_y, lz + 0.04),
                               (r * 1.75, h * 0.68, r * 2.05), hull_mat,
                               chamfer=r * 0.28,
                               bevel=0.022 if detail >= 2 else 0.0)
    if mantle:
        objs.append(mantle)

    # Twin forward (-Z) weapon barrels + cooling collars
    b_len = r * 2.35
    b_rad = max(0.055, r * 0.16)
    for tag, sx in (('l', -1.0), ('r', 1.0)):
        bx = lx + sx * (r * 0.44)
        bz0 = lz - r * 0.45
        bz1 = bz0 - b_len
        brl = kit.strut(parts, '%s.brl.%s' % (name, tag), kit.ROLE_HULL,
                        (bx, mantle_y, bz0), (bx, mantle_y, bz1),
                        hull_mat, b_rad, vertices=10 if detail >= 3 else 6)
        if brl:
            objs.append(brl)
        if detail >= 2:
            muz = kit.cyl(parts, '%s.muz.%s' % (name, tag), kit.ROLE_TRIM,
                          (bx, mantle_y, bz1 + 0.10), b_rad * 1.45, 0.16,
                          hull_mat, rotation=sf.CYL_ALONG_Z, vertices=10)
            if muz:
                objs.append(muz)

    # Subtle recessed teal targeting sight between the barrels
    if detail >= 2:
        objs.extend(teal_optic(parts, glow, name + '.sight', hull_mat, glow_mat,
                               (lx, mantle_y, lz - r * 0.98),
                               radius=max(0.11, r * 0.30), facing='nose',
                               detail=min(detail, 2)))
    return objs


def resource_hopper(parts, name, mat, loc, size, detail=3):
    """Sculpted industrial Assembly resource hopper (Freighter class).

    Beveled base plinth collar seated into the can crown, tiered beveled
    trapezoidal off-white bin, 4 vertical charcoal structural buttress ribs,
    recessed dark top intake grate with divider bars, and faded-orange rim band.
    """
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    bev = min(0.04, min(sx, sy, sz) * 0.04) if detail >= 2 else 0.0
    objs = []

    # Main beveled tapered hopper body (buried at base by caller)
    body = kit.taper_block(parts, name + '.body', kit.ROLE_ARMOUR,
                           loc, (sx, sy, sz), mat,
                           front=(0.82, 0.78), back=(0.94, 0.92), bevel=bev)
    if body:
        objs.append(body)

    if detail < 1:
        return objs

    # Charcoal base adapter plinth anchoring hopper onto the bus can
    plinth = kit.box(parts, name + '.plinth', kit.ROLE_HULL,
                     (lx, ly - sy * 0.42, lz),
                     (sx * 1.06, sy * 0.24, sz * 1.04), mat,
                     bevel=min(0.03, bev), segments=segs)
    if plinth:
        objs.append(plinth)

    # Top recessed dark intake bay + faded-orange rim collar
    top_y = ly + sy * 0.48
    intake = kit.box(parts, name + '.intake', kit.ROLE_RECESS,
                     (lx, top_y, lz),
                     (sx * 0.74, 0.16, sz * 0.74), mat,
                     bevel=0.016, segments=1)
    if intake:
        objs.append(intake)

    if detail >= 2:
        # Four vertical charcoal structural buttress ribs on port/starboard
        for sx_s in (-1.0, 1.0):
            for zi, zf in enumerate((-0.26, 0.26)):
                rib = kit.box(parts, '%s.rib.%d.%d' % (name, 0 if sx_s < 0 else 1, zi),
                              kit.ROLE_HULL,
                              (lx + sx_s * (sx * 0.44), ly - sy * 0.04, lz + sz * zf),
                              (0.22, sy * 0.86, 0.24), mat,
                              bevel=0.020, segments=segs)
                if rib:
                    objs.append(rib)
        # Faded-orange rim band framing the hopper mouth
        rim = kit.box(parts, name + '.rim', kit.ROLE_ACCENT,
                      (lx, ly + sy * 0.36, lz),
                      (sx * 0.90, 0.18, sz * 0.86), mat,
                      bevel=0.020, segments=segs)
        if rim:
            objs.append(rim)

    if detail >= 3:
        # Cross divider bars across the recessed dark intake grate
        for gi, gf in enumerate((-0.18, 0.18)):
            bar = kit.box(parts, '%s.grate.%d' % (name, gi), kit.ROLE_TRIM,
                          (lx, top_y + 0.04, lz + sz * gf),
                          (sx * 0.72, 0.08, 0.12), mat,
                          bevel=0.010, segments=1)
            if bar:
                objs.append(bar)
    return objs


def foundry_cell(parts, glow, name, hull_mat, glow_mat, loc, size,
                 facing='starboard', detail=3):
    """Beveled repeating foundry bay cell with framing shroud & teal iris."""
    lx, ly, lz = loc
    sx, sy, sz = size
    d = _dir(facing)
    segs = _segs(detail)
    bev = min(0.032, min(sx, sy, sz) * 0.06) if detail >= 2 else 0.0
    objs = []

    hous = kit.box(parts, name + '.cell', kit.ROLE_HULL, loc, (sx, sy, sz),
                   hull_mat, bevel=bev, segments=segs)
    if hous:
        objs.append(hous)

    if detail >= 2:
        # Top and bottom chamfered structural frame rails on the cell
        for tag, dy in (('t', 0.42), ('b', -0.42)):
            rail = kit.box(parts, '%s.rail.%s' % (name, tag), kit.ROLE_ARMOUR,
                           (lx + d[0] * (sx * 0.10), ly + dy * sy, lz),
                           (sx * 0.86, sy * 0.14, sz * 0.94), hull_mat,
                           bevel=0.016, segments=1)
            if rail:
                objs.append(rail)

    iris_loc = (lx + d[0] * (sx * 0.50), ly, lz)
    objs.extend(teal_optic(parts, glow, name + '.iris', hull_mat, glow_mat,
                           iris_loc, radius=min(0.28, min(sy, sz) * 0.28),
                           facing=facing, detail=detail))
    return objs
