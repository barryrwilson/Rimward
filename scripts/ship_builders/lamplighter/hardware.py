"""Lamplighter equipment (Pass C): hollow tug drive bells, recessed floodlights,
lattice relay masts, cobalt diagnostic panels, industrial collars, radiators,
hot-swap tool carousels, beacon racks, and open-bay workshops.

Bible §4.10: floodlights and diagnostic panels are the equivalent of other
factions' weapon mounts.

Pass C craft upgrades:
- True closed-manifold hollow revolved stern tug nozzles with stepped ribbed
  outer sleeves, brushed-steel exit lips, deep dark throats, and recessed warm
  amber glowing exhaust cores (never occluded by flat cylinder caps!)
- Weathered utility-yellow stern drive cowling corners & multi-segment bevels
- Recessed floodlight hoods & steel mounting bars on ``work_lamp`` / ``lamp_bar``
- True 4-chord open lattice relay towers with crow's-nest & cobalt arrays
- Recessed open-alcove cobalt engineering bay inside ``workshop_volume``
- Beveled industrial collars with radial locking clamp dogs
- Multi-segment beveled tool pods, carousels, beacon racks & flat radiators

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
Emissive parts go in the glow list with skin_role 'glow' (warm amber lamp).
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf
from . import service as sv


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
        sv.paint_col(obj, sv.WARM_AMBER_SRGB)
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


def _radial_axes(facing):
    if facing in ('port', 'starboard'):
        return (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)
    if facing in ('up', 'down'):
        return (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)
    return (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)


def _lens_scale(facing, r, flat=0.38):
    if facing in ('port', 'starboard'):
        return (r * flat, r, r)
    if facing in ('up', 'down'):
        return (r, r * flat, r)
    return (r, r, r * flat)


def _bl_local(ship_xyz):
    x, y, z = ship_xyz
    return (x, -z, y)


def _bm_finish(bm, name, role, mat, parts, loc=(0.0, 0.0, 0.0), col=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = _bl_local(loc)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    parts.append(obj)
    if col is not None:
        sv.paint_col(obj, col)
    return obj


def _revolved_axis(parts, name, role, mat, loc, profile, sides,
                   facing='stern', cap_start=True, cap_end=False, col=None):
    """Build a closed-manifold revolved solid along ``facing``."""
    d = _dir(facing)
    u, v = _radial_axes(facing)
    bm = bmesh.new()
    rings = []
    for (rad, ax) in profile:
        r = max(rad, 0.002)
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
# Work Lamps & Lamp Bars (Recessed Floodlight Hoods + Steel Mounting Bars)
# ---------------------------------------------------------------------------

def work_lamp(parts, glow, name, hull_mat, glow_mat, loc,
              facing='down', detail=3):
    """One HUMAN-scale beveled industrial floodlight.

    FACING: the lamp looks that way. ``loc`` is the housing centre.
    Beveled weathered-yellow shroud with dark recessed reflector hood and
    bright recessed warm-amber glowing lens (all extents >= 0.07 so zero
    sub-voxel artifacts).

    Detail: 0 = nothing; 1 = beveled housing; 2+ = + recessed well & glow iris.
    """
    if detail < 1:
        return []
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    objs = []
    hous = sv.bev_box(parts, name + '.work-lamp', kit.ROLE_ACCENT, loc,
                      sf.LAMP_HOUSING, hull_mat, detail=detail,
                      bevel=0.022, col=sv.YELLOW_SRGB)
    if hous:
        objs.append(hous)
    if detail >= 2:
        # Dark recessed reflector collar framing the warm bulb
        well = kit.cyl(parts, name + '.lamp-well', kit.ROLE_RECESS,
                       _add(loc, d, 0.045), 0.058, 0.068, hull_mat,
                       rotation=rot, vertices=10)
        if well:
            objs.append(well)
        # Warm floodlight lens seated cleanly inside the hood mouth (visible!)
        iris = kit.cyl(glow, name + '.lamp-iris', kit.ROLE_RECESS,
                       _add(loc, d, 0.065), 0.046, 0.068, glow_mat,
                       rotation=rot, vertices=10)
        if iris:
            objs.append(_glow_tag(iris))
    if detail >= 3:
        # Back steel mounting bracket collar tying housing cleanly into host
        brk = kit.box(parts, name + '.lamp-mount', kit.ROLE_HULL,
                      _add(loc, d, -0.055), (0.11, 0.10, 0.11), hull_mat,
                      bevel=0.012, segments=1)
        if brk:
            sv.paint_col(brk, sv.DARK_STEEL_SRGB)
            objs.append(brk)
    return objs


def lamp_bar(parts, glow, name, hull_mat, glow_mat, loc, count=4,
             axis='z', facing='down', detail=3):
    """Row of recessed work lamps on a steel conduit bar at LAMP_SPACING 1.20.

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
        # Steel conduit mounting bar connecting the lamp housings
        bar_len = pitch * (n - 1) + 0.20
        if axis == 'x':
            bsz = (bar_len, 0.075, 0.085)
        elif axis == 'y':
            bsz = (0.085, bar_len, 0.075)
        else:
            bsz = (0.085, 0.075, bar_len)
        bar = sv.bev_box(parts, name + '.lamp-conduit', kit.ROLE_HULL,
                         _add(loc, d, -0.045), bsz, hull_mat,
                         detail=detail, bevel=0.014, col=sv.DARK_STEEL_SRGB)
        if bar:
            objs.append(bar)
    for i in range(n):
        lloc = _add(origin, step, pitch * i)
        objs.extend(work_lamp(parts, glow, '%s.lamp-bar.%d' % (name, i),
                              hull_mat, glow_mat, lloc, facing=facing,
                              detail=detail))
    return objs


# ---------------------------------------------------------------------------
# Industrial Lattice Relay Mast (Echoing Concept-Art Tower!)
# ---------------------------------------------------------------------------

def relay_mast(parts, name, mat, loc, height=None, detail=3):
    """Industrial lattice relay tower with crow's-nest & cobalt telemetry array.

    FACING: stands along +Y. ``loc`` is the BASE centre.
    Replaces the flat baby-blue stick with a real 4-chord steel lattice
    mast, bolted base plinth, yellow maintenance crow's-nest deck, recessed
    cobalt diagnostic telemetry panel, and structural twin whip antennas.

    Detail: 0/1 = stepped base + core shaft; 2 = + lattice chords, crow's-nest
    platform & cap; 3 = + horizontal lattice rungs, cobalt readout array &
    antenna spars.
    """
    if height is None:
        height = sf.RELAY_MAST_H
    height = max(height, 0.50)
    sec = sf.RELAY_MAST_SEC
    lx, ly, lz = loc
    objs = []

    # Bolted soot-iron base plinth
    plinth_h = min(0.24, height * 0.22)
    plinth = sv.bev_box(parts, name + '.relay-mast.base', kit.ROLE_HULL,
                        (lx, ly + plinth_h * 0.5, lz),
                        (sec * 2.4, plinth_h, sec * 2.4), mat,
                        detail=detail, bevel=0.022, col=sv.DARK_STEEL_SRGB)
    if plinth:
        objs.append(plinth)

    # Central dark-steel structural spine (cobalt core sleeve)
    shaft = sv.bev_box(parts, name + '.relay-mast', kit.ROLE_ARMOUR,
                       (lx, ly + height * 0.5, lz),
                       (sec * 0.85, height, sec * 0.85), mat,
                       detail=detail, bevel=0.015, col=sv.DARK_STEEL_SRGB)
    if shaft:
        objs.append(shaft)

    if detail >= 2:
        # Four steel corner lattice chords tapering slightly up the mast
        base_r = max(sec * 1.05, 0.14)
        top_r = max(sec * 0.72, 0.10)
        chord_r = 0.036
        for ci, (sx, sz) in enumerate(((-1, -1), (-1, 1), (1, -1), (1, 1))):
            ch = kit.strut(parts, '%s.relay-mast.chord.%d' % (name, ci),
                           kit.ROLE_HULL,
                           (lx + sx * base_r, ly + 0.04, lz + sz * base_r),
                           (lx + sx * top_r, ly + height, lz + sz * top_r),
                           mat, chord_r, vertices=6)
            if ch:
                sv.paint_col(ch, sv.STEEL_SRGB)
                objs.append(ch)

        # Weathered-yellow crow's-nest service platform near top
        nest_y = ly + height * 0.82
        nest = sv.bev_box(parts, name + '.relay-mast.nest', kit.ROLE_ACCENT,
                          (lx, nest_y, lz),
                          (top_r * 3.1, 0.09, top_r * 3.1), mat,
                          detail=detail, bevel=0.016, col=sv.YELLOW_SRGB)
        if nest:
            objs.append(nest)

        # Top telemetry head cap (cobalt + steel crown)
        cap = sv.bev_box(parts, name + '.relay-mast.cap', kit.ROLE_ARMOUR,
                         (lx, ly + height + 0.05, lz),
                         (top_r * 2.5, 0.13, top_r * 2.5), mat,
                         detail=detail, bevel=0.018, col=sv.COBALT_TRIM_SRGB)
        if cap:
            objs.append(cap)

    if detail >= 3:
        # Horizontal lattice collar bands up the mast
        n_rungs = max(2, min(6, int(round(height / 0.55))))
        for ri in range(n_rungs):
            t = (ri + 0.5) / float(n_rungs)
            ry = ly + height * (0.12 + 0.72 * t)
            rr = max(sec * (1.05 - 0.30 * t), 0.10)
            rung = kit.box(parts, '%s.relay-mast.rung.%d' % (name, ri),
                           kit.ROLE_HULL, (lx, ry, lz),
                           (rr * 2.25, 0.068, rr * 2.25), mat,
                           bevel=0.010, segments=1)
            if rung:
                sv.paint_col(rung, sv.DARK_STEEL_SRGB)
                objs.append(rung)

        # Cobalt diagnostic telemetry array panel mounted cleanly on mast flank
        plate_y = ly + height * 0.58
        plate = sv.bev_box(parts, name + '.diag-panel', kit.ROLE_ARMOUR,
                           (lx + sec * 1.15, plate_y, lz),
                           (0.085, sf.DIAG_PANEL[1] * 1.10,
                            sf.DIAG_PANEL[0] * 1.05), mat,
                           detail=detail, bevel=0.014, col=sv.COBALT_BAY_SRGB)
        if plate:
            objs.append(plate)
        # Opposite utility-yellow junction box
        jbox = sv.bev_box(parts, name + '.relay-jbox', kit.ROLE_ACCENT,
                          (lx - sec * 1.05, ly + height * 0.34, lz),
                          (0.14, 0.20, 0.18), mat, detail=detail,
                          bevel=0.016, col=sv.YELLOW_SRGB)
        if jbox:
            objs.append(jbox)
        # Twin top structural antenna rods (diameter >= 0.064 so never sub-voxel)
        rod_h = min(0.55, height * 0.34)
        for ai, dx in enumerate((-0.09, 0.09)):
            rod = kit.cyl(parts, '%s.relay-ant.%d' % (name, ai),
                          kit.ROLE_TRIM,
                          (lx + dx, ly + height + 0.08 + rod_h * 0.5, lz),
                          0.034, rod_h, mat, rotation=sf.CYL_ALONG_Y,
                          vertices=6)
            if rod:
                sv.paint_col(rod, sv.STEEL_SRGB)
                objs.append(rod)
    return objs


# ---------------------------------------------------------------------------
# Recessed Cobalt Diagnostic Panel
# ---------------------------------------------------------------------------

def diag_panel(parts, name, mat, loc, facing='starboard', detail=3):
    """Recessed cobalt diagnostic readout plate inside a dark-steel bezel.

    FACING: the plate looks that way. ``loc`` is the plate centre.
    Detail: 0/1 = cobalt plate; 2 = + dark-steel bezel & recessed status bar;
    3 = + twin recessed readout slits & yellow service latch.
    """
    d = _dir(facing)
    sx, sy, sz = sf.DIAG_PANEL
    if facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
        size = (sx, sy, max(sz, 0.065))
        bez = (sx + 0.06, sy + 0.06, max(sz, 0.065))
        slit_sz = (sx * 0.62, 0.065, 0.065)
        u_ax = (0.0, 1.0, 0.0)
    elif facing in ('up', 'down') or abs(d[1]) >= 0.7:
        size = (sx, max(sz, 0.065), sy)
        bez = (sx + 0.06, max(sz, 0.065), sy + 0.06)
        slit_sz = (sx * 0.62, 0.065, 0.065)
        u_ax = (0.0, 0.0, 1.0)
    else:
        size = (max(sz, 0.065), sy, sx)
        bez = (max(sz, 0.065), sy + 0.06, sx + 0.06)
        slit_sz = (0.065, 0.065, sx * 0.62)
        u_ax = (0.0, 1.0, 0.0)
    objs = []
    if detail >= 2:
        frame = sv.bev_box(parts, name + '.diag-bezel', kit.ROLE_HULL,
                           _add(loc, d, -0.012), bez, mat, detail=detail,
                           bevel=0.014, col=sv.DARK_STEEL_SRGB)
        if frame:
            objs.append(frame)
    plate = sv.bev_box(parts, name + '.diag-panel', kit.ROLE_ARMOUR, loc,
                       size, mat, detail=detail, bevel=0.012,
                       col=sv.COBALT_BAY_SRGB)
    if plate:
        objs.append(plate)
    if detail >= 2:
        slit = kit.box(parts, name + '.diag-slit', kit.ROLE_RECESS,
                       _add(_add(loc, d, 0.020), u_ax, 0.042),
                       slit_sz, mat)
        if slit:
            objs.append(slit)
    if detail >= 3:
        slit2 = kit.box(parts, name + '.diag-slit.lo', kit.ROLE_RECESS,
                        _add(_add(loc, d, 0.020), u_ax, -0.048),
                        slit_sz, mat)
        if slit2:
            objs.append(slit2)
    return objs


# ---------------------------------------------------------------------------
# Stepped Industrial Docking Collar (with Radial Clamp Dogs)
# ---------------------------------------------------------------------------

def docking_collar(parts, glow, name, hull_mat, glow_mat, loc,
                   facing='nose', detail=3):
    """Fleet-diameter industrial docking collar (bore = sf.COLLAR_BORE = 0.62).

    FACING: the mating face (nose = -Z, down = ventral -Y, stern = +Z).
    ``loc`` is the mating-plane centre. Barrel buries >= 0.14 into the host.

    Detail: 0 = barrel; 1 = + bore disc; 2 = + stepped outer flange, machined
    steel mating lip & warm alignment slit; 3 = + 6 radial yellow/steel clamp
    dogs & internal airlock hatch ribs.
    """
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    bore = sf.COLLAR_BORE
    r_bar = bore + 0.16
    depth = 0.38
    v_seg = 18 if detail >= 3 else (14 if detail == 2 else 10)
    objs = []

    bar = kit.cyl(parts, name + '.collar.barrel', kit.ROLE_HULL,
                  _add(loc, d, -depth * 0.5 + 0.12),
                  r_bar, depth, hull_mat, rotation=rot, vertices=v_seg)
    if bar:
        sv.paint_col(bar, sv.DARK_STEEL_SRGB)
        objs.append(bar)
    if detail >= 1:
        bd = kit.cyl(parts, name + '.collar.bore', kit.ROLE_RECESS,
                     _add(loc, d, 0.025), bore * 0.94, 0.08,
                     hull_mat, rotation=rot, vertices=v_seg)
        if bd:
            objs.append(bd)
    if detail >= 2:
        flange = kit.cyl(parts, name + '.collar.flange', kit.ROLE_ACCENT,
                         _add(loc, d, -0.04), r_bar + 0.08, 0.11,
                         hull_mat, rotation=rot, vertices=v_seg)
        if flange:
            sv.paint_col(flange, sv.YELLOW_DARK_SRGB)
            objs.append(flange)
        lip = sv.torus_mesh(parts, name + '.collar.lip', kit.ROLE_TRIM,
                            _add(loc, d, 0.055), bore + 0.05,
                            max(sf.LIP_MINOR, 0.052), hull_mat,
                            rotation=rot, major_seg=v_seg, minor_seg=6,
                            col=sv.STEEL_SRGB)
        if lip:
            objs.append(lip)
        # Warm alignment guide markers flanking the collar rim
        slit = kit.box(glow, name + '.collar.mark', kit.ROLE_RECESS,
                       _add(loc, d, 0.068),
                       (0.14, 0.075, 0.075), glow_mat)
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
            lc = _add(_add(loc, d, 0.02), off, bore + 0.13)
            dog = sv.bev_box(parts, '%s.collar.dog.%d' % (name, k),
                             kit.ROLE_ACCENT if k % 2 == 0 else kit.ROLE_HULL,
                             lc, (0.11, 0.11, 0.11), hull_mat,
                             detail=detail, bevel=0.016,
                             col=sv.YELLOW_SRGB if k % 2 == 0 else sv.STEEL_SRGB)
            if dog:
                objs.append(dog)
    return objs


# ---------------------------------------------------------------------------
# True Hollow Revolved Tug Thruster Bell & Countable Drive Face
# ---------------------------------------------------------------------------

def hollow_nozzle(parts, glow, name, hull_mat, glow_mat, loc, radius, length,
                  detail=3, facing='stern'):
    """Closed-manifold hollow revolved industrial tug nozzle with amber core.

    ``loc`` is the forward mounting root buried inside the stern cowling;
    the stepped bell projects ``length`` along ``facing`` (stern +Z). The deep
    hollow chamber guarantees the bright warm-amber exhaust core is clearly
    visible from astern and 3/4 stern views — NEVER occluded by a solid cap!
    """
    r = max(radius, 0.08)
    ln = max(length, 0.24)
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    verts = 18 if detail >= 3 else (14 if detail == 2 else (10 if detail == 1 else 8))
    objs = []

    r_root = r * 0.96
    r_mid = r * 1.04
    r_lip = r * 1.12
    wall_t = max(0.028, r * 0.16)
    r_in = min(r * 0.80, r_lip - wall_t)
    z_floor = ln * 0.34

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
                          col=sv.DARK_STEEL_SRGB)
    if bell:
        objs.append(bell)

    if detail >= 2:
        # Brushed steel machined exit lip ring catching specular rim light
        lip_minor = max(0.032, min(0.068, r * 0.15))
        lip = sv.torus_mesh(parts, name + '.lip', kit.ROLE_TRIM,
                            _add(loc, d, ln - lip_minor * 0.20),
                            r_lip * 0.91, lip_minor, hull_mat, rotation=rot,
                            major_seg=verts, minor_seg=6 if detail >= 3 else 5,
                            col=sv.STEEL_SRGB)
        if lip:
            objs.append(lip)
        if detail >= 3 and ln >= 0.28:
            # Stepped industrial cooling/gimbal collar band around mid-bell
            band = kit.cyl(parts, name + '.band', kit.ROLE_HULL,
                           _add(loc, d, ln * 0.40), r_mid * 1.09,
                           max(0.075, ln * 0.18), hull_mat,
                           rotation=rot, vertices=verts)
            if band:
                sv.paint_col(band, sv.STEEL_SRGB)
                objs.append(band)

    # Recessed glowing warm-amber exhaust core seated cleanly inside hollow mouth!
    core_r = max(0.056, r_in * 0.86)
    core_z = ln * 0.68 if detail >= 2 else ln * 0.74
    if detail >= 3:
        core = kit.sphere(glow, name + '.core', kit.ROLE_RECESS,
                          _add(loc, d, core_z),
                          _lens_scale(facing, core_r, flat=0.40),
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
    """Countable hollow nozzle group 2/4/6/8 on a beveled industrial cowling.

    FACING: nozzles look stern (+Z). ``loc`` is the transom plane. The housing
    buries forward into the stern hull and projects true hollow glowing tug
    bells cleanly out the aft face, framed by weathered utility-yellow bumper
    corners echoing the concept art's stern thruster housing.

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

    # Beveled soot-dark main stern thruster housing
    bev = min(0.055, min(hw, hh) * 0.16) if detail >= 2 else 0.0
    hous = kit.chamfer_block(parts, name + '.drive-face.housing', kit.ROLE_HULL,
                             (lx, ly, hz), (hw * 2.0, hh * 2.0, depth),
                             hull_mat, chamfer=min(hw, hh) * 0.24, bevel=bev)
    if hous:
        sv.paint_col(hous, sv.SOOT_SRGB)
        objs.append(hous)

    # Utility-yellow industrial stern quarter cowling collars (concept art!)
    if detail >= 2:
        cowl_t = max(0.08, min(0.24, min(hw, hh) * 0.22))
        cowl_d = depth * 0.62
        for side, sx in (('p', -1.0), ('s', 1.0)):
            cw = sv.bev_box(parts, '%s.cowl.%s' % (name, side),
                            kit.ROLE_ACCENT,
                            (lx + sx * (hw - cowl_t * 0.35), ly,
                             hz - depth * 0.08),
                            (cowl_t, hh * 1.50, cowl_d), hull_mat,
                            detail=detail, bevel=0.022, col=sv.YELLOW_SRGB)
            if cw:
                objs.append(cw)

    # Recessed dark transom backing plate behind the nozzles
    face_z = lz + 0.06
    plate = kit.box(parts, name + '.drive-face.back', kit.ROLE_RECESS,
                    (lx, ly, face_z - 0.02),
                    (hw * 1.62, hh * 1.62, 0.10), hull_mat)
    if plate:
        objs.append(plate)

    span_x = hw * 0.72
    span_y = hh * 0.72
    pitch_x = (2.0 * span_x) / cols
    pitch_y = (2.0 * span_y) / rows
    r = max(0.08, min(pitch_x, pitch_y) * 0.37)
    bell_len = max(0.24, min(0.85, r * 1.35))
    made = 0
    for row in range(rows):
        for col in range(cols):
            if made >= n:
                break
            nx = lx - span_x + pitch_x * (col + 0.5)
            ny = ly - span_y + pitch_y * (row + 0.5)
            objs.extend(hollow_nozzle(
                parts, glow, '%s.noz.%d' % (name, made),
                hull_mat, glow_mat, (nx, ny, face_z - 0.04),
                r, bell_len, detail=detail, facing='stern'))
            made += 1
    return objs


# ---------------------------------------------------------------------------
# Flat Thermal Radiator Slab (§G3 — Flat, No Fins, Beveled Manifold Frame)
# ---------------------------------------------------------------------------

def radiator_panel(parts, name, mat, loc, size, detail=3):
    """FLAT thermal radiator slab with beveled structural perimeter frame.

    FACING: box axes follow ship axes. Keeps the strict §G3 flat thermal slab
    read (no fins or greeble noise) while adding crisp specular bevels and a
    dark-steel mounting manifold rim.
    """
    sx, sy, sz = size
    sx = max(sx, 0.20)
    sy = max(sy, 0.10)
    sz = max(sz, 0.28)
    objs = []
    panel = sv.bev_box(parts, name + '.radiator', kit.ROLE_HULL, loc,
                       (sx, sy, sz), mat, detail=detail, bevel=0.028,
                       col=sv.SOOT_SRGB)
    if panel:
        objs.append(panel)
    if detail >= 2:
        # Flush manifold frame ribs along the thin perimeter edges
        lx, ly, lz = loc
        if sx <= sy and sx <= sz:
            # Vertical slab (thin in X): top & bottom steel headers
            hdr_h = max(0.09, min(0.24, sy * 0.08))
            for tag, sgn in (('top', 1.0), ('bot', -1.0)):
                hdr = sv.bev_box(parts, '%s.rad-hdr.%s' % (name, tag),
                                 kit.ROLE_HULL,
                                 (lx, ly + sgn * (sy * 0.5 - hdr_h * 0.35), lz),
                                 (sx + 0.05, hdr_h, sz + 0.06), mat,
                                 detail=detail, bevel=0.016,
                                 col=sv.DARK_STEEL_SRGB)
                if hdr:
                    objs.append(hdr)
        else:
            # Horizontal slab (thin in Y): fore & aft steel headers
            hdr_z = max(0.12, min(0.45, sz * 0.07))
            for tag, sgn in (('fwd', -1.0), ('aft', 1.0)):
                hdr = sv.bev_box(parts, '%s.rad-hdr.%s' % (name, tag),
                                 kit.ROLE_HULL,
                                 (lx, ly, lz + sgn * (sz * 0.5 - hdr_z * 0.35)),
                                 (sx + 0.06, sy + 0.05, hdr_z), mat,
                                 detail=detail, bevel=0.018,
                                 col=sv.DARK_STEEL_SRGB)
                if hdr:
                    objs.append(hdr)
    return objs


# ---------------------------------------------------------------------------
# Hot-Swap Tool Pod & Rotating Tool Carousel
# ---------------------------------------------------------------------------

def tool_pod(parts, name, mat, loc, detail=3):
    """Beveled hot-swap industrial tool canister. Absolute ``sf.TOOL_POD`` size.

    Detail: 0/1 = beveled pod body; 2 = + yellow armor cap & steel latch;
    3 = + face coupling socket & cobalt status strip.
    """
    sx, sy, sz = sf.TOOL_POD
    lx, ly, lz = loc
    objs = []
    body = sv.bev_box(parts, name + '.tool-pod', kit.ROLE_HULL, loc,
                      (sx, sy, sz), mat, detail=detail, bevel=0.030,
                      col=sv.DARK_STEEL_SRGB)
    if body:
        objs.append(body)
    if detail < 2:
        return objs
    # Weathered-yellow upper service jacket + steel top quick-release latch
    jacket = sv.bev_box(parts, name + '.tool-pod.jacket', kit.ROLE_ACCENT,
                        (lx, ly + sy * 0.22, lz),
                        (sx + 0.03, sy * 0.42, sz * 0.72), mat,
                        detail=detail, bevel=0.020, col=sv.YELLOW_SRGB)
    if jacket:
        objs.append(jacket)
    latch = sv.bev_box(parts, name + '.tool-pod.latch', kit.ROLE_TRIM,
                       (lx, ly + sy * 0.5 + 0.01, lz),
                       (sx * 0.48, 0.085, sz * 0.34), mat,
                       detail=detail, bevel=0.014, col=sv.STEEL_SRGB)
    if latch:
        objs.append(latch)
    if detail >= 3:
        sock = kit.cyl(parts, name + '.tool-pod.socket', kit.ROLE_RECESS,
                       (lx, ly, lz + sz * 0.5 - 0.01),
                       0.082, 0.09, mat, rotation=sf.CYL_ALONG_Z, vertices=10)
        if sock:
            objs.append(sock)
        strip = kit.box(parts, name + '.tool-pod.diag', kit.ROLE_ARMOUR,
                        (lx, ly - sy * 0.14, lz - sz * 0.5 + 0.01),
                        (sx * 0.52, 0.075, 0.068), mat)
        if strip:
            sv.paint_col(strip, sv.COBALT_BAY_SRGB)
            objs.append(strip)
    return objs


def tool_carousel(parts, name, mat, loc, count=4, detail=3):
    """Rotating skiff tool carousel: stepped turret drum, arms & hot-swap pods.

    FACING: hub stands along +Y. ``loc`` is the hub centre.
    Detail: 0 = hub; 1 = hub + one pod; 2 = half of ``count``; 3 = full.
    """
    if detail >= 3:
        n = max(1, int(count))
    elif detail == 2:
        n = max(1, int(count) // 2)
    elif detail == 1:
        n = 1
    else:
        n = 0
    objs = []
    hub_r = 0.24
    hub_h = 0.34
    v_seg = 14 if detail >= 3 else 10
    hub = kit.cyl(parts, name + '.carousel-hub', kit.ROLE_HULL, loc,
                  hub_r, hub_h, mat, rotation=sf.CYL_ALONG_Y, vertices=v_seg)
    if hub:
        sv.paint_col(hub, sv.DARK_STEEL_SRGB)
        objs.append(hub)
    if detail >= 2:
        cap = kit.cyl(parts, name + '.carousel-cap', kit.ROLE_ACCENT,
                      (loc[0], loc[1] + hub_h * 0.52, loc[2]),
                      hub_r * 1.12, 0.09, mat, rotation=sf.CYL_ALONG_Y,
                      vertices=v_seg)
        if cap:
            sv.paint_col(cap, sv.YELLOW_SRGB)
            objs.append(cap)
    if n < 1:
        return objs
    ring = hub_r + sf.TOOL_POD[0] * 0.54
    for i in range(n):
        ang = 2.0 * math.pi * i / float(n)
        ca, sa = math.cos(ang), math.sin(ang)
        ploc = (loc[0] + ring * ca, loc[1] + 0.04, loc[2] + ring * sa)
        if detail >= 2:
            arm = kit.strut(parts, '%s.arm.%d' % (name, i), kit.ROLE_HULL,
                            (loc[0], loc[1] + 0.04, loc[2]), ploc,
                            mat, 0.065, vertices=6)
            if arm:
                sv.paint_col(arm, sv.STEEL_SRGB)
                objs.append(arm)
        objs.extend(tool_pod(parts, '%s.pod.%d' % (name, i), mat, ploc,
                             detail=detail))
    return objs


# ---------------------------------------------------------------------------
# Replacement Beacon Rack
# ---------------------------------------------------------------------------

def beacon_rack(parts, name, mat, loc, count=4, detail=3):
    """Industrial replacement beacon cradle holding stepped cobalt beacons.

    FACING: beacons stand along +Y in a row along Z. ``loc`` is rack centre.
    Detail: 3 = ``count``; 2 = half; 1 = frame + one beacon; 0 = frame.
    """
    if detail >= 3:
        n = max(1, int(count))
    elif detail == 2:
        n = max(1, int(count) // 2)
    elif detail == 1:
        n = 1
    else:
        n = 0
    pitch = 0.30
    bw, _bh, bd = sf.BEACON
    span = pitch * max(n - 1, 0)
    frame_z = max(span + 0.28, 0.52)
    objs = []
    frame = sv.bev_box(parts, name + '.beacon-rack', kit.ROLE_HULL, loc,
                       (0.32, 0.14, frame_z), mat, detail=detail,
                       bevel=0.020, col=sv.DARK_STEEL_SRGB)
    if frame:
        objs.append(frame)
    if detail >= 2:
        # Yellow side retaining bars clamping the beacon slots
        for side, sx in (('p', -0.15), ('s', 0.15)):
            bar = sv.bev_box(parts, '%s.clamp.%s' % (name, side),
                             kit.ROLE_ACCENT,
                             (loc[0] + sx, loc[1] + 0.09, loc[2]),
                             (0.068, 0.08, frame_z * 0.92), mat,
                             detail=detail, bevel=0.012, col=sv.YELLOW_SRGB)
            if bar:
                objs.append(bar)
    if n < 1:
        return objs
    origin = _add(loc, (0.0, 0.0, 1.0), -pitch * (n - 1) * 0.5)
    v_seg = 10 if detail >= 3 else 8
    for i in range(n):
        bloc = _add(_add(origin, (0.0, 1.0, 0.0), 0.19),
                    (0.0, 0.0, 1.0), pitch * i)
        body = kit.cyl(parts, '%s.beacon.%d' % (name, i), kit.ROLE_ARMOUR,
                       bloc, max(bw, 0.085), bd, mat,
                       rotation=sf.CYL_ALONG_Y, vertices=v_seg)
        if body:
            sv.paint_col(body, sv.COBALT_TRIM_SRGB)
            objs.append(body)
        if detail >= 3:
            cap = kit.cyl(parts, '%s.beacon.cap.%d' % (name, i),
                          kit.ROLE_TRIM,
                          (bloc[0], bloc[1] + bd * 0.52, bloc[2]),
                          max(bw * 0.76, 0.068), 0.075, mat,
                          rotation=sf.CYL_ALONG_Y, vertices=v_seg)
            if cap:
                sv.paint_col(cap, sv.STEEL_SRGB)
                objs.append(cap)
    return objs


# ---------------------------------------------------------------------------
# Protected Workshop Volume (Visible Open Cobalt Bay + Crew Airlock)
# ---------------------------------------------------------------------------

def workshop_volume(parts, name, mat, loc, detail=3):
    """Protected crew / workshop module with visible recessed cobalt bay.

    FACING: box axes follow ship axes. ``loc`` is the volume centre.
    Size is ``sf.WORKSHOP``. Features a beveled soot-dark armored shell,
    weathered utility-yellow roof cap, recessed starboard transfer hatch,
    and an EXPOSED recessed cobalt-blue diagnostic bay window/alcove on the
    flanks (no longer buried invisibly inside an opaque cube!).

    Detail: 0/1 = beveled shell; 2 = + yellow roof cap, cobalt flank bays &
    hatch; 3 = + steel structural ribs, corner bumpers & roof viewport.
    """
    sx, sy, sz = sf.WORKSHOP
    lx, ly, lz = loc
    objs = []
    shell = sv.bev_box(parts, name + '.workshop-volume', kit.ROLE_HULL, loc,
                       (sx, sy, sz), mat, detail=detail, bevel=0.048,
                       col=sv.SOOT_SRGB)
    if shell:
        objs.append(shell)
    if detail < 2:
        return objs
    # Weathered utility-yellow roof deckhouse armor cap
    roof = sv.bev_box(parts, name + '.workshop-roof', kit.ROLE_ACCENT,
                      (lx, ly + sy * 0.45, lz),
                      (sx * 0.94, 0.14, sz * 0.94), mat, detail=detail,
                      bevel=0.024, col=sv.YELLOW_SRGB)
    if roof:
        objs.append(roof)
    # Visible recessed cobalt diagnostic alcove windows on BOTH flanks
    for side, sgn in (('stbd', 1.0), ('port', -1.0)):
        c_loc = (lx + sgn * (sx * 0.5 - 0.01), ly + sy * 0.04, lz - sz * 0.14)
        core = sv.bev_box(parts, '%s.workshop-core.%s' % (name, side),
                          kit.ROLE_ARMOUR, c_loc,
                          (0.085, sy * 0.48, sz * 0.46), mat,
                          detail=detail, bevel=0.014, col=sv.COBALT_BAY_SRGB)
        if core:
            objs.append(core)
    # Suited crew transfer hatch on starboard aft
    door_w, door_h, recess = sf.TRANSFER_HATCH
    hatch = kit.box(parts, name + '.workshop-hatch', kit.ROLE_RECESS,
                    (lx + sx * 0.5 + 0.015, ly - sy * 0.04, lz + sz * 0.26),
                    (max(recess, 0.068), door_h, door_w), mat)
    if hatch:
        objs.append(hatch)
    if detail >= 3:
        # Roof skylight viewport + steel frame ribs wrapping the workshop shell
        port = kit.box(parts, name + '.workshop-port', kit.ROLE_RECESS,
                       (lx, ly + sy * 0.5 + 0.04, lz - sz * 0.12),
                       (sf.PORT_LIGHT[0] * 1.4, 0.075, sf.PORT_LIGHT[1] * 1.6),
                       mat)
        if port:
            objs.append(port)
        for ri, dz in enumerate((-sz * 0.36, 0.0, sz * 0.36)):
            rib = sv.bev_box(parts, '%s.workshop-rib.%d' % (name, ri),
                             kit.ROLE_HULL, (lx, ly, lz + dz),
                             (sx + 0.07, sy + 0.06, 0.09), mat,
                             detail=detail, bevel=0.014,
                             col=sv.DARK_STEEL_SRGB)
            if rib:
                objs.append(rib)
    return objs
