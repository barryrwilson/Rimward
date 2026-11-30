"""Independent equipment (Pass C): beveled lamps, collars, hollow glowing
commercial drives, framed radiators, mission pods, salvage clamps, and tug cores.

Bible §5.1: warm universal navigation lights, modular mission pods,
salvage-tug clamps, an old commercial tug core.

Pass C craft upgrades:
- True closed-manifold hollow revolved commercial thruster bells
  (``hollow_nozzle``) with machined steel exit lips, stepped cooling bands,
  deep dark interior throats, and recessed glowing warm-amber exhaust cores
  visible cleanly from astern (never occluded by solid cylinder caps!)
- Multi-segment bevels (``segments=2`` at lod0, ``1`` at lod1) + weighted normals
- Stepped docking collars with machined torus lips and radial clamp dogs
- Framed flat thermal radiator slabs with root mounting collars
- Beveled mission pods with recessed optical/sensor bays and access hatches
- Hydraulic salvage-tug clamp pairs with stepped jaws and brushed-steel rams
- Beveled commercial tug cores with recessed intake grilles and louvered vents

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
Emissive parts go in the glow list with skin_role 'glow' (warm amber).
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf
from . import surplus as su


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

_AXIS_DIR = {
    'x': (1.0, 0.0, 0.0),
    'y': (0.0, 1.0, 0.0),
    'z': (0.0, 0.0, 1.0),
}


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _dir(facing):
    if isinstance(facing, tuple):
        n = math.sqrt(facing[0] ** 2 + facing[1] ** 2 + facing[2] ** 2)
        if n < 1e-9:
            return (0.0, 0.0, -1.0)
        return (facing[0] / n, facing[1] / n, facing[2] / n)
    return _FACE_DIR.get(facing, (0.0, 1.0, 0.0))


def _add(a, b, s=1.0):
    return (a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s)


def _cyl_rot(facing, d):
    rot = _CYL_ROT.get(facing)
    if rot is not None:
        return rot
    if abs(d[2]) >= abs(d[0]) and abs(d[2]) >= abs(d[1]):
        return sf.CYL_ALONG_Z
    if abs(d[0]) >= abs(d[1]):
        return sf.CYL_ALONG_X
    return sf.CYL_ALONG_Y


def _bl_local(ship_xyz):
    x, y, z = ship_xyz
    return (x, -z, y)


def _radial_axes(facing):
    d = _dir(facing)
    if abs(d[1]) < 0.9:
        up = (0.0, 1.0, 0.0)
    else:
        up = (0.0, 0.0, 1.0)
    ux = up[1] * d[2] - up[2] * d[1]
    uy = up[2] * d[0] - up[0] * d[2]
    uz = up[0] * d[1] - up[1] * d[0]
    un = math.sqrt(ux * ux + uy * uy + uz * uz) or 1.0
    u = (ux / un, uy / un, uz / un)
    v = (d[1] * u[2] - d[2] * u[1],
         d[2] * u[0] - d[0] * u[2],
         d[0] * u[1] - d[1] * u[0])
    return u, v


def _lens_scale(facing, radius, flat=0.40):
    d = _dir(facing)
    if abs(d[2]) >= abs(d[0]) and abs(d[2]) >= abs(d[1]):
        return (radius, radius, max(0.036, radius * flat))
    if abs(d[0]) >= abs(d[1]):
        return (max(0.036, radius * flat), radius, radius)
    return (radius, max(0.036, radius * flat), radius)


def _bm_finish(bm, name, role, mat, parts, loc=(0.0, 0.0, 0.0), col=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = _bl_local(loc)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    parts.append(obj)
    if col is not None:
        su.paint_col(obj, col)
    return obj


def _revolved_axis(parts, name, role, mat, loc, profile, sides,
                   facing='stern', cap_start=True, cap_end=False, col=None):
    """Build a revolved bmesh solid/hollow profile along ``facing``."""
    d = _dir(facing)
    u, v = _radial_axes(facing)
    bm = bmesh.new()
    rings = []
    for r, ax in profile:
        ring = []
        for k in range(sides):
            ang = 2.0 * math.pi * k / float(sides)
            ca, sa = math.cos(ang), math.sin(ang)
            sx = d[0] * ax + (u[0] * ca + v[0] * sa) * r
            sy = d[1] * ax + (u[1] * ca + v[1] * sa) * r
            sz = d[2] * ax + (u[2] * ca + v[2] * sa) * r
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
    return _bm_finish(bm, name, role, mat, parts, loc=loc, col=col)


# ---------------------------------------------------------------------------
# Commercial Navigation Lamps & Lamp Runs
# ---------------------------------------------------------------------------

def nav_lamp(parts, glow, name, hull_mat, glow_mat, loc,
             facing='up', detail=3):
    """One HUMAN-scale beveled commercial navigation lamp.

    FACING: the lamp looks that way. ``loc`` is the housing centre.
    Beveled steel shroud with dark reflector bezel and warm-amber glowing lens.
    All extents >= 0.068 so zero sub-voxel artifacts.

    Detail: 0 = nothing; 1 = beveled housing; 2+ = + bezel + glow iris.
    """
    if detail < 1:
        return []
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    objs = []
    hous = su.bev_box(parts, name + '.nav-lamp', kit.ROLE_TRIM, loc,
                      sf.LAMP_HOUSING, hull_mat, detail=detail,
                      bevel=0.020, col=su.STEEL_SRGB)
    if hous:
        objs.append(hous)
    if detail >= 2:
        well = kit.cyl(parts, name + '.lamp-well', kit.ROLE_RECESS,
                       _add(loc, d, 0.042), 0.056, 0.068, hull_mat,
                       rotation=rot, vertices=10)
        if well:
            su.paint_col(well, su.DARK_IRON_SRGB)
            objs.append(well)
        iris = kit.cyl(glow, name + '.lamp-iris', kit.ROLE_RECESS,
                       _add(loc, d, 0.062), 0.044, 0.068, glow_mat,
                       rotation=rot, vertices=10)
        if iris:
            objs.append(_glow_tag(iris))
    return objs


def lamp_run(parts, glow, name, hull_mat, glow_mat, loc, count=3,
             axis='z', facing='up', detail=3):
    """Row of nav lamps on a steel conduit bar at HUMAN LAMP_SPACING 1.20.

    Detail: 3 = ``count``; 2 = half; 1 = one lamp; 0 = empty.
    """
    if detail < 1:
        return []
    if detail >= 3:
        n = max(1, int(count))
    elif detail == 2:
        n = max(1, int(count) // 2)
    else:
        n = 1
    step = _AXIS_DIR.get(axis, (0.0, 0.0, 1.0))
    d = _dir(facing)
    pitch = sf.LAMP_SPACING
    origin = _add(loc, step, -pitch * (n - 1) * 0.5)
    objs = []
    if n >= 2 and detail >= 2:
        bar_len = pitch * (n - 1) + 0.18
        if axis == 'x':
            bsz = (bar_len, 0.075, 0.085)
        elif axis == 'y':
            bsz = (0.085, bar_len, 0.075)
        else:
            bsz = (0.085, 0.075, bar_len)
        bar = su.bev_box(parts, name + '.lamp-conduit', kit.ROLE_HULL,
                         _add(loc, d, -0.042), bsz, hull_mat,
                         detail=detail, bevel=0.014, col=su.DARK_IRON_SRGB)
        if bar:
            objs.append(bar)
    for i in range(n):
        lloc = _add(origin, step, pitch * i)
        objs.extend(nav_lamp(parts, glow, '%s.lamp-run.%d' % (name, i),
                             hull_mat, glow_mat, lloc, facing=facing,
                             detail=detail))
    return objs


# ---------------------------------------------------------------------------
# Stepped Commercial Docking Collar (with Radial Clamp Dogs)
# ---------------------------------------------------------------------------

def docking_collar(parts, glow, name, hull_mat, glow_mat, loc,
                   facing='nose', detail=3):
    """Fleet-diameter commercial docking collar. Bore is sf.COLLAR_BORE = 0.62.

    FACING: the mating face (nose = -Z, down = ventral -Y, stern = +Z).
    ``loc`` is the mating-plane centre. Barrel buries >= 0.12 into the host.

    Detail: 0 = barrel; 1 = + bore disc; 2 = + stepped outer flange, machined
    steel lip & warm alignment slit; 3 = + 6 radial commercial clamp dogs.
    """
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    bore = sf.COLLAR_BORE
    r_bar = bore + 0.15
    depth = 0.36
    v_seg = 18 if detail >= 3 else (14 if detail == 2 else 10)
    objs = []
    bar = kit.cyl(parts, name + '.collar.barrel', kit.ROLE_HULL,
                  _add(loc, d, -depth * 0.5 + 0.12),
                  r_bar, depth, hull_mat, rotation=rot, vertices=v_seg)
    if bar:
        su.paint_col(bar, su.DARK_IRON_SRGB)
        objs.append(bar)
    if detail >= 1:
        bd = kit.cyl(parts, name + '.collar.bore', kit.ROLE_RECESS,
                     _add(loc, d, 0.024), bore * 0.94, 0.075,
                     hull_mat, rotation=rot, vertices=v_seg)
        if bd:
            su.paint_col(bd, su.CHARCOAL_SRGB)
            objs.append(bd)
    if detail >= 2:
        flange = kit.cyl(parts, name + '.collar.flange', kit.ROLE_HULL,
                         _add(loc, d, -0.04), r_bar + 0.07, 0.10,
                         hull_mat, rotation=rot, vertices=v_seg)
        if flange:
            su.paint_col(flange, su.STEEL_SRGB)
            objs.append(flange)
        lip = su.torus_mesh(parts, name + '.collar.lip', kit.ROLE_TRIM,
                            _add(loc, d, 0.05), bore + 0.05,
                            max(sf.LIP_MINOR, 0.050), hull_mat,
                            rotation=rot, major_seg=v_seg, minor_seg=6,
                            col=su.HULL_LIGHT_SRGB)
        if lip:
            objs.append(lip)
        slit = kit.box(glow, name + '.collar.mark', kit.ROLE_RECESS,
                       _add(loc, d, 0.062),
                       (0.14, 0.072, 0.072), glow_mat)
        if slit:
            objs.append(_glow_tag(slit))
    if detail >= 3:
        u, v = _radial_axes(facing)
        for k in range(6):
            ang = k * (math.pi / 3.0) + math.pi / 6.0
            ca, sa = math.cos(ang), math.sin(ang)
            off = (u[0] * ca + v[0] * sa,
                   u[1] * ca + v[1] * sa,
                   u[2] * ca + v[2] * sa)
            lc = _add(_add(loc, d, 0.015), off, bore + 0.12)
            dog = su.bev_box(parts, '%s.collar.dog.%d' % (name, k),
                             kit.ROLE_TRIM, lc, (0.10, 0.10, 0.10), hull_mat,
                             detail=detail, bevel=0.015,
                             col=su.STEEL_SRGB if k % 2 == 0 else su.CHARCOAL_SRGB)
            if dog:
                objs.append(dog)
    return objs


# ---------------------------------------------------------------------------
# True Hollow Revolved Commercial Drive Bells & Countable Drive Face
# ---------------------------------------------------------------------------

def hollow_nozzle(parts, glow, name, hull_mat, glow_mat, loc, radius, length,
                  detail=3, facing='stern'):
    """Closed-manifold hollow revolved commercial thruster bell with amber core.

    ``loc`` is the forward mounting root buried inside the stern cowling;
    the stepped bell projects ``length`` along ``facing`` (stern +Z). The deep
    hollow chamber guarantees the bright warm-amber exhaust core is clearly
    visible from astern and 3/4 stern views — NEVER occluded by a solid cap!
    """
    r = max(radius, 0.08)
    ln = max(length, 0.22)
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    verts = 18 if detail >= 3 else (14 if detail == 2 else (10 if detail == 1 else 8))
    objs = []

    r_root = r * 0.96
    r_mid = r * 1.04
    r_lip = r * 1.12
    wall_t = max(0.026, r * 0.16)
    r_in = min(r * 0.80, r_lip - wall_t)
    z_floor = ln * 0.32

    if detail >= 2:
        profile = [
            (r_root * 0.88, -0.08),
            (r_root, 0.0),
            (r_mid, ln * 0.42),
            (r_mid * 0.97, ln * 0.54),
            (r_lip, ln * 0.90),
            (r_lip * 0.96, ln),
            (r_in + wall_t * 0.25, ln),
            (r_in, ln * 0.90),
            (r_in * 0.82, z_floor),
            (0.004, z_floor - 0.02),
        ]
    else:
        profile = [
            (r_root, -0.06),
            (r_lip, ln),
            (r_in, ln),
            (r_in * 0.82, z_floor),
            (0.004, z_floor - 0.02),
        ]
    bell = _revolved_axis(parts, name + '.bell', kit.ROLE_HULL, hull_mat,
                          loc, profile, verts, facing=facing,
                          cap_start=True, cap_end=False,
                          col=su.DARK_IRON_SRGB)
    if bell:
        objs.append(bell)

    if detail >= 2:
        # Machined steel exit lip ring catching specular rim light
        lip_minor = max(0.032, min(0.068, r * 0.14))
        lip = su.torus_mesh(parts, name + '.lip', kit.ROLE_TRIM,
                            _add(loc, d, ln - lip_minor * 0.18),
                            r_lip * 0.92, lip_minor, hull_mat, rotation=rot,
                            major_seg=verts, minor_seg=6 if detail >= 3 else 5,
                            col=su.STEEL_SRGB)
        if lip:
            objs.append(lip)
        if detail >= 3 and ln >= 0.26:
            # Stepped commercial cooling/gimbal collar band around mid-bell
            band = kit.cyl(parts, name + '.band', kit.ROLE_HULL,
                           _add(loc, d, ln * 0.40), r_mid * 1.09,
                           max(0.072, ln * 0.18), hull_mat,
                           rotation=rot, vertices=verts)
            if band:
                su.paint_col(band, su.STEEL_SRGB)
                objs.append(band)

    # Recessed glowing warm-amber exhaust core seated cleanly inside hollow mouth!
    core_r = max(0.056, r_in * 0.90)
    core_z = ln * 0.74 if detail >= 2 else ln * 0.78
    if detail >= 3:
        core = kit.sphere(glow, name + '.core', kit.ROLE_RECESS,
                          _add(loc, d, core_z),
                          _lens_scale(facing, core_r, flat=0.42),
                          glow_mat, segments=10)
    else:
        core = kit.cyl(glow, name + '.core', kit.ROLE_RECESS,
                       _add(loc, d, core_z), core_r, 0.068,
                       glow_mat, rotation=rot,
                       vertices=10 if detail >= 1 else 8)
    if core:
        objs.append(_glow_tag(core))
    return objs


def drive_face(parts, glow, name, hull_mat, glow_mat, loc, half_w, half_h,
               nozzles=4, depth=0.50, detail=3):
    """Countable hollow nozzle group 2/4/6/8 on a beveled commercial housing.

    FACING: nozzles look stern (+Z). ``loc`` is the transom plane. The housing
    buries forward into the stern hull and projects true hollow glowing bells
    cleanly out the aft face, framed by beveled commercial bumper shrouds.

    Do not use kit.engine_bank.
    Detail: >= 2 = full count; 1 = half (min 2); 0 = housing + 2 hollow bells.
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
    hz = lz - depth * 0.5 + 0.10
    bev = min(0.052, min(hw, hh) * 0.16) if detail >= 2 else 0.0
    hous = kit.chamfer_block(parts, name + '.drive-face.housing', kit.ROLE_HULL,
                             (lx, ly, hz), (hw * 2.0, hh * 2.0, depth),
                             hull_mat, chamfer=min(hw, hh) * 0.22, bevel=bev)
    if hous:
        su.paint_col(hous, su.CHARCOAL_SRGB)
        objs.append(hous)

    # Beveled steel side bumper shrouds framing the commercial transom
    if detail >= 2:
        cowl_t = max(0.08, min(0.24, min(hw, hh) * 0.20))
        cowl_d = depth * 0.65
        for side, sx in (('p', -1.0), ('s', 1.0)):
            cw = su.bev_box(parts, '%s.cowl.%s' % (name, side),
                            kit.ROLE_HULL,
                            (lx + sx * (hw - cowl_t * 0.30), ly,
                             hz - depth * 0.06),
                            (cowl_t, hh * 1.48, cowl_d), hull_mat,
                            detail=detail, bevel=0.022, col=su.STEEL_SRGB)
            if cw:
                objs.append(cw)

    # Recessed dark transom backing plate behind the hollow bells
    face_z = lz + 0.06
    plate = kit.box(parts, name + '.drive-face.back', kit.ROLE_RECESS,
                    (lx, ly, face_z - 0.02),
                    (hw * 1.56, hh * 1.48, 0.12), hull_mat)
    if plate:
        su.paint_col(plate, su.DARK_IRON_SRGB)
        objs.append(plate)

    span_x = hw * 0.72
    span_y = hh * 0.72
    pitch_x = (2.0 * span_x) / cols
    pitch_y = (2.0 * span_y) / rows
    r = max(0.085, min(pitch_x, pitch_y) * 0.36)
    bell_len = max(0.22, min(0.85, r * 1.65))
    made = 0
    for row in range(rows):
        for col in range(cols):
            if made >= n:
                break
            nx = lx - span_x + pitch_x * (col + 0.5)
            ny = ly - span_y + pitch_y * (row + 0.5)
            objs.extend(hollow_nozzle(
                parts, glow, '%s.nozzle.%d' % (name, made),
                hull_mat, glow_mat, (nx, ny, face_z - 0.04),
                r, bell_len, detail=detail, facing='stern'))
            made += 1
    return objs


# ---------------------------------------------------------------------------
# Flat Commercial Thermal Radiator Panel (Beveled Frame + Root Hinge)
# ---------------------------------------------------------------------------

def radiator_panel(parts, name, mat, loc, size, detail=3):
    """FLAT commercial thermal slab with beveled perimeter frame. No spiky fins.

    Detail: 0/1 = flat slab; 2+ = beveled dark slab + structural perimeter rail.
    Thickness clamped to >= 0.08 so the island probe always sees it.
    """
    sx, sy, sz = size
    sx = max(sx, 0.14)
    sy = max(sy, 0.10)
    sz = max(sz, 0.28)
    objs = []
    panel = su.bev_box(parts, name + '.radiator', kit.ROLE_HULL, loc,
                       (sx, sy, sz), mat, detail=detail,
                       bevel=min(0.032, min(sx, sy, sz) * 0.18),
                       col=su.DARK_IRON_SRGB)
    if panel:
        objs.append(panel)
    if detail < 2:
        return objs
    # Clean beveled structural edge rails framing the flat radiator plane
    if sx <= sy and sx <= sz:
        # Vertical radiator slab (thin in X, tall in Y, long in Z)
        rail_t = min(0.14, sx + 0.05)
        edge_h = min(0.16, sy * 0.12)
        for tag, sgn in (('top', 1.0), ('bot', -1.0)):
            r_obj = su.bev_box(parts, '%s.rad.rail.%s' % (name, tag),
                               kit.ROLE_TRIM,
                               (loc[0], loc[1] + sgn * (sy * 0.5 - edge_h * 0.35),
                                loc[2]),
                               (rail_t, edge_h, sz + 0.04), mat,
                               detail=min(detail, 2), bevel=0.018,
                               col=su.STEEL_SRGB)
            if r_obj:
                objs.append(r_obj)
        if detail >= 3 and sz >= 2.0:
            # Transverse & horizontal steel stiffener bars across flat panel
            mid = su.bev_box(parts, name + '.rad.spine', kit.ROLE_TRIM,
                             loc, (rail_t + 0.03, sy + 0.02, min(0.28, sz * 0.08)),
                             mat, detail=2, bevel=0.018, col=su.STEEL_SRGB)
            if mid:
                objs.append(mid)
            if sy >= 2.2:
                for htag, frac in (('u', 0.18), ('l', -0.18)):
                    hbar = su.bev_box(
                        parts, '%s.rad.bar.%s' % (name, htag), kit.ROLE_TRIM,
                        (loc[0], loc[1] + sy * frac, loc[2]),
                        (rail_t + 0.02, min(0.22, sy * 0.06), sz + 0.02),
                        mat, detail=2, bevel=0.016, col=su.STEEL_SRGB)
                    if hbar:
                        objs.append(hbar)
    else:
        # Horizontal radiator slab (thin in Y, wide in X, long in Z)
        rail_t = min(0.16, sy + 0.05)
        edge_w = min(0.22, sx * 0.12)
        for tag, sgn in (('f', -1.0), ('a', 1.0)):
            r_obj = su.bev_box(parts, '%s.rad.rail.%s' % (name, tag),
                               kit.ROLE_TRIM,
                               (loc[0], loc[1],
                                loc[2] + sgn * (sz * 0.5 - edge_w * 0.35)),
                               (sx + 0.04, rail_t, edge_w), mat,
                               detail=min(detail, 2), bevel=0.018,
                               col=su.STEEL_SRGB)
            if r_obj:
                objs.append(r_obj)
    return objs


# ---------------------------------------------------------------------------
# Modular Commercial Mission Pod
# ---------------------------------------------------------------------------

def mission_pod(parts, name, mat, loc, detail=3, col=None):
    """Modular commercial mission pod. Absolute ``sf.MISSION_POD`` size.

    Detail: 0/1 = beveled pod mass; 2 = + framed hatch & forward sensor bezel;
    3 = + dorsal locking latch, cooling collar & corner rails.
    """
    sx, sy, sz = sf.MISSION_POD
    pod_col = col if col is not None else su.CHARCOAL_SRGB
    objs = []
    bev = 0.028 if detail >= 2 else 0.0
    body = kit.chamfer_block(parts, name + '.mission-pod', kit.ROLE_HULL, loc,
                             (sx, sy, sz), mat,
                             chamfer=min(sx, sy) * 0.16, bevel=bev)
    if body:
        su.paint_col(body, pod_col)
        objs.append(body)
    if detail < 2:
        return objs
    door_w, door_h, recess = sf.TRANSFER_HATCH
    dh = min(door_h, sy * 0.68)
    dw = min(door_w, sz * 0.44)
    hfr = su.bev_box(parts, name + '.mission-hatch.fr', kit.ROLE_HULL,
                     _add(loc, (1.0, 0.0, 0.0), sx * 0.5 - 0.01),
                     (recess + 0.04, dh + 0.07, dw + 0.07), mat,
                     detail=detail, bevel=0.014, col=su.DARK_IRON_SRGB)
    if hfr:
        objs.append(hfr)
    hatch = kit.box(parts, name + '.mission-hatch', kit.ROLE_RECESS,
                    _add(loc, (1.0, 0.0, 0.0), sx * 0.5 + 0.015),
                    (recess, dh, dw), mat)
    if hatch:
        su.paint_col(hatch, su.STEEL_SRGB)
        objs.append(hatch)
    # Forward recessed sensor/aperture bezel
    bz = su.bev_box(parts, name + '.mission-port.fr', kit.ROLE_HULL,
                    _add(loc, (0.0, 0.0, -1.0), sz * 0.5 - 0.01),
                    (sf.PORT_LIGHT[0] + 0.10, sf.PORT_LIGHT[1] + 0.09, 0.09),
                    mat, detail=detail, bevel=0.014, col=su.DARK_IRON_SRGB)
    if bz:
        objs.append(bz)
    port = kit.box(parts, name + '.mission-port', kit.ROLE_RECESS,
                   _add(loc, (0.0, 0.0, -1.0), sz * 0.5 + 0.005),
                   sf.PORT_LIGHT, mat)
    if port:
        su.paint_col(port, su.GLASS_SRGB)
        objs.append(port)
    if detail < 3:
        return objs
    latch = su.bev_box(parts, name + '.mission-latch', kit.ROLE_TRIM,
                       _add(loc, (0.0, 1.0, 0.0), sy * 0.5 - 0.02),
                       (sx * 0.46, 0.09, sz * 0.34), mat,
                       detail=detail, bevel=0.016, col=su.STEEL_SRGB)
    if latch:
        objs.append(latch)
    # Aft structural cooling rib collar
    collar = su.bev_box(parts, name + '.mission-collar', kit.ROLE_TRIM,
                        _add(loc, (0.0, 0.0, 1.0), sz * 0.28),
                        (sx + 0.05, sy + 0.05, 0.11), mat,
                        detail=2, bevel=0.016, col=su.STEEL_SRGB)
    if collar:
        objs.append(collar)
    return objs


# ---------------------------------------------------------------------------
# Salvage-Tug / Container Hydraulic Clamp Pair
# ---------------------------------------------------------------------------

def clamp_pair(parts, name, mat, loc, span=None, detail=3):
    """Beveled salvage-tug / container clamp pair. Short yoke, stepped jaws,
    and hydraulic piston rams.

    FACING: spans ship X and grips a crate on the centreline.
    Detail: 0/1 = yoke + two jaws; 2 = + hydraulic rams & pivot knuckles;
    3 = + inward grip pads & reinforced yoke gusset.
    """
    crate = sf.CARGO_CRATE[0]
    if span is None:
        span = crate
    span = max(float(span), 0.50)
    lx, ly, lz = loc
    yw, yh, yd = sf.CLAMP_YOKE
    yw = max(span + 0.14, yw)
    yh = max(yh, 0.12)
    yd = max(yd, 0.16)
    pw, ph, pd = sf.CLAMP_PAD
    objs = []
    yoke = su.bev_box(parts, name + '.clamp-pair.yoke', kit.ROLE_HULL,
                      loc, (yw, yh, yd), mat, detail=detail,
                      bevel=0.024, col=su.STEEL_SRGB)
    if yoke:
        objs.append(yoke)
    jaw_x = span * 0.5 + pw * 0.15
    jaw_y = ly - yh * 0.5 - ph * 0.25
    for side, sx in (('p', -1.0), ('s', 1.0)):
        jaw = su.bev_box(parts, '%s.clamp-pair.jaw.%s' % (name, side),
                         kit.ROLE_TRIM,
                         (lx + sx * jaw_x, jaw_y, lz),
                         (pw, ph + 0.04, pd + 0.04), mat,
                         detail=detail, bevel=0.022, col=su.CHARCOAL_SRGB)
        if jaw:
            objs.append(jaw)
    if detail < 2:
        return objs
    ram_r = 0.065
    ram_len = max(ph * 0.78, 0.18)
    for side, sx in (('p', -1.0), ('s', 1.0)):
        ram = kit.cyl(parts, '%s.clamp-pair.ram.%s' % (name, side),
                      kit.ROLE_HULL,
                      (lx + sx * (span * 0.36), ly - 0.02, lz),
                      ram_r, ram_len, mat,
                      rotation=sf.CYL_ALONG_Y, vertices=10)
        if ram:
            su.paint_col(ram, su.HULL_LIGHT_SRGB)
            objs.append(ram)
        knuckle = kit.cyl(parts, '%s.clamp-pair.pivot.%s' % (name, side),
                          kit.ROLE_TRIM,
                          (lx + sx * jaw_x, ly - yh * 0.35, lz),
                          0.085, pd * 0.85, mat,
                          rotation=sf.CYL_ALONG_Z, vertices=10)
        if knuckle:
            su.paint_col(knuckle, su.DARK_IRON_SRGB)
            objs.append(knuckle)
    if detail >= 3:
        # Inward toothed/stepped container grip pads + centre yoke saddle
        for side, sx in (('p', -1.0), ('s', 1.0)):
            pad = su.bev_box(parts, '%s.clamp-pair.grip.%s' % (name, side),
                             kit.ROLE_HULL,
                             (lx + sx * (jaw_x - pw * 0.42),
                              jaw_y - ph * 0.18, lz),
                             (0.08, ph * 0.56, pd * 0.84), mat,
                             detail=2, bevel=0.012, col=su.DARK_IRON_SRGB)
            if pad:
                objs.append(pad)
        saddle = su.bev_box(parts, name + '.clamp-pair.saddle', kit.ROLE_HULL,
                            (lx, ly + yh * 0.25, lz),
                            (span * 0.42, yh * 0.90, yd + 0.06), mat,
                            detail=2, bevel=0.018, col=su.DARK_IRON_SRGB)
        if saddle:
            objs.append(saddle)
    return objs


# ---------------------------------------------------------------------------
# Old Commercial Tug Engineering Block
# ---------------------------------------------------------------------------

def tug_core(parts, name, mat, loc, detail=3):
    """Beveled old commercial tug engineering block.

    Size is ``sf.TUG_CORE`` (1.16 x 0.88 x 1.48).
    Detail: 0/1 = block mass; 2 = + stepped intake collar;
    3 = + framed service hatch, louvered dorsal vent hood & tie-down ribs.
    """
    sx, sy, sz = sf.TUG_CORE
    objs = []
    bev = 0.036 if detail >= 2 else 0.0
    body = kit.chamfer_block(parts, name + '.tug-core', kit.ROLE_HULL,
                             loc, (sx, sy, sz), mat,
                             chamfer=min(sx, sy) * 0.16, bevel=bev)
    if body:
        su.paint_col(body, su.CHARCOAL_SRGB)
        objs.append(body)
    if detail < 2:
        return objs
    v_seg = 14 if detail >= 3 else 10
    intake_col = kit.cyl(parts, name + '.tug-intake.ring', kit.ROLE_TRIM,
                         _add(loc, (0.0, 0.0, 1.0), sz * 0.5 - 0.02),
                         0.22, 0.14, mat, rotation=sf.CYL_ALONG_Z,
                         vertices=v_seg)
    if intake_col:
        su.paint_col(intake_col, su.STEEL_SRGB)
        objs.append(intake_col)
    intake = kit.cyl(parts, name + '.tug-intake', kit.ROLE_RECESS,
                     _add(loc, (0.0, 0.0, 1.0), sz * 0.5 + 0.02),
                     0.15, 0.10, mat, rotation=sf.CYL_ALONG_Z, vertices=v_seg)
    if intake:
        su.paint_col(intake, su.DARK_IRON_SRGB)
        objs.append(intake)
    if detail < 3:
        return objs
    door_w, door_h, recess = sf.TRANSFER_HATCH
    dh = min(door_h, sy * 0.60)
    dw = min(door_w, sz * 0.30)
    hfr = su.bev_box(parts, name + '.tug-hatch.fr', kit.ROLE_HULL,
                     _add(loc, (1.0, 0.0, 0.0), sx * 0.5 - 0.01),
                     (recess + 0.04, dh + 0.07, dw + 0.07), mat,
                     detail=2, bevel=0.014, col=su.DARK_IRON_SRGB)
    if hfr:
        objs.append(hfr)
    hatch = kit.box(parts, name + '.tug-hatch', kit.ROLE_RECESS,
                    _add(loc, (1.0, 0.0, 0.0), sx * 0.5 + 0.015),
                    (recess, dh, dw), mat)
    if hatch:
        su.paint_col(hatch, su.STEEL_SRGB)
        objs.append(hatch)
    # Dorsal louvered heat-exchanger hood + structural rib band
    vent = su.bev_box(parts, name + '.tug-vent', kit.ROLE_ARMOUR,
                      _add(loc, (0.0, 1.0, 0.0), sy * 0.5 + 0.01),
                      (sx * 0.54, 0.13, sz * 0.42), mat,
                      detail=detail, bevel=0.020, col=su.DARK_IRON_SRGB)
    if vent:
        objs.append(vent)
    rib = su.bev_box(parts, name + '.tug-rib', kit.ROLE_TRIM,
                     (loc[0], loc[1], loc[2] - sz * 0.12),
                     (sx + 0.07, sy + 0.06, 0.14), mat,
                     detail=2, bevel=0.018, col=su.STEEL_SRGB)
    if rib:
        objs.append(rib)
    return objs
