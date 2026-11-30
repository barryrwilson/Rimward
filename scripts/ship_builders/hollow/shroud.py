"""Hollow Reach surface language (Pass C): sculpted wrap carapaces, beveled
shutter banks, tension straps, smooth parabolic dish ears, stepped listening
masts, and structural hull collars.

Bible §5.2 / VisualUpdatePlan shrouded: sealed and shuttered hulls, dusk-mauve
and dark metal, wrap panels, long listening masts, parabolic dish ears, minimal
dim lighting, and patient station-keeping.

Pass C craft upgrades:
- Multi-segment bevels (``segments=2`` at lod0, ``1`` at lod1) + weighted normals
- Authored linear ``Col`` pigments preserving Hollow's dusk-mauve / dark sealed
  slate / cold steel-blue dish palette (wave-46 value-contrast lesson)
- Smooth closed-manifold revolved parabolic ``listening_dish`` ears with
  machined rims, feed-horn stalks, tripod struts, and armored rear gimbals
- Stepped tapered ``listening_mast`` shafts with armored base sleeves,
  intermediate signal-repeater collars, and optional directional dish orientation
- Multi-layered draped ``wrap_panel`` carapaces with beveled shoulder flanges,
  expansion seams, and clamp hardware (keeping substring ``wrap-panel``)
- Deep-throated ``shutter_bank`` louver modules with beveled perimeter frames,
  side actuator rails, and crisp beveled slats

Size conventions:
    kit.box / chamfer_block / taper_block / wedge / hull_loft -> FULL extents
    kit.cyl / torus / strut                                   -> real radius / depth
Absolute sf.* constants are NEVER multiplied by ship l, b or h.

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


# ---------------------------------------------------------------------------
# Hollow Reach Pass C dusk-mauve & dark-metal palette (sRGB -> linear Col)
# Wave-46 binding lesson: wrap / trim mauve MUST hold strong value contrast
# against the dark sealed slate hull in band-3 lighting.
# ---------------------------------------------------------------------------
HULL_DARK_SRGB    = (0.215, 0.184, 0.256)  # deep sealed slate-plum (#372f41)
HULL_MID_SRGB     = (0.298, 0.258, 0.345)  # primary watch-hull metal (#4c4258)
HOLD_METAL_SRGB   = (0.355, 0.312, 0.405)  # sealed provision hold casing (#5a5067)
WRAP_MAUVE_SRGB   = (0.515, 0.448, 0.585)  # dusk-mauve wrap carapace (#837295)
WRAP_LIGHT_SRGB   = (0.628, 0.562, 0.695)  # sun-caught mauve rim / latch trim (#a08fb1)
TRIM_STEEL_SRGB   = (0.445, 0.408, 0.502)  # dusk-slate masts, straps, collars (#716880)
RECESS_DEEP_SRGB  = (0.118, 0.100, 0.148)  # deep shutter throat, collar bore, nozzle chamber
DISH_BLUE_SRGB    = (0.378, 0.448, 0.525)  # cold desaturated steel-blue dish face (#607286)
DISH_RIM_SRGB     = (0.505, 0.575, 0.650)  # brushed cold-blue dish rim / feed tip (#8193a6)
BLADDER_SRGB      = (0.415, 0.352, 0.478)  # quilted mauve-plum cryogenic fuel bladder


def _srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def paint_col(obj, srgb):
    """Write an authored linear 'Col' float-color attribute onto ``obj``.

    ``paint_parts_vc`` skips objects that already carry ``Col``, so authored
    dusk-mauve / sealed-slate / cold-blue tones survive skinning while every
    object keeps a legal ``skin_role`` for the part probe.
    """
    if obj is None or obj.type != 'MESH':
        return obj
    mesh = obj.data
    mesh.update()
    attr = mesh.color_attributes.get('Col')
    if attr is None:
        attr = mesh.color_attributes.new(
            name='Col', type='FLOAT_COLOR', domain='CORNER')
    c = (_srgb_to_linear(srgb[0]),
         _srgb_to_linear(srgb[1]),
         _srgb_to_linear(srgb[2]), 1.0)
    for i in range(len(mesh.loops)):
        attr.data[i].color = c
    mesh.color_attributes.active_color = attr
    return obj


def segs(detail):
    """Return bevel segment count for the detail level."""
    return 2 if detail >= 3 else 1


def _bl_local(ship_xyz):
    x, y, z = ship_xyz
    return (x, -z, y)


def _apply_bevel(obj, width, segments=2, angle_deg=32.0):
    if obj is None or width <= 0.003:
        return obj
    mod = obj.modifiers.new('Hollow_Bevel', 'BEVEL')
    mod.width = width
    mod.segments = max(1, int(segments))
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(angle_deg)
    mod.use_clamp_overlap = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def bev_box(parts, name, role, loc, size, mat, detail=3, bevel=0.026,
            col=None, max_frac=0.22):
    """Create a multi-segment beveled box scaled cleanly by ``detail``."""
    b = 0.0
    if detail >= 2 and bevel > 0.0:
        b = min(bevel, min(size) * max_frac)
        if b < 0.004:
            b = 0.0
    obj = kit.box(parts, name, role, loc, size, mat,
                  bevel=b, segments=segs(detail))
    if col is not None:
        paint_col(obj, col)
    return obj


def chamfer_bev(parts, name, role, loc, size, mat, chamfer=0.14, detail=3,
                bevel=0.028, col=None, max_frac=0.20):
    """Chamfered block with multi-segment Pass C edge bevels."""
    obj = kit.chamfer_block(parts, name, role, loc, size, mat,
                            chamfer=chamfer, bevel=0.0)
    if obj is not None and detail >= 2 and bevel > 0.0:
        b = min(bevel, min(size) * max_frac)
        if b >= 0.004:
            _apply_bevel(obj, b, segments=segs(detail))
    if col is not None:
        paint_col(obj, col)
    return obj


def beveled_loft(parts, name, role, stations, mat, detail=3, bevel=0.032,
                 col=HULL_MID_SRGB):
    """Build a sealed watch-hull loft with crisp Pass C cap/step bevels."""
    obj = kit.hull_loft(parts, name, role, stations, mat)
    if obj is not None and detail >= 2 and bevel > 0.0:
        _apply_bevel(obj, bevel, segments=segs(detail), angle_deg=36.0)
    if col is not None:
        paint_col(obj, col)
    return obj


def torus_mesh(parts, name, role, loc, major, minor, mat, rotation=(0, 0, 0),
               major_seg=20, minor_seg=6, col=None):
    """Build a clean closed torus mesh with controlled segment count."""
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        theta = 2.0 * math.pi * i / float(major_seg)
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_seg):
            phi = 2.0 * math.pi * j / float(minor_seg)
            cp, sp = math.cos(phi), math.sin(phi)
            rr = major + minor * cp
            x = rr * ct
            y = rr * st
            z = minor * sp
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(major_seg):
        r0 = rings[i]
        r1 = rings[(i + 1) % major_seg]
        for j in range(minor_seg):
            j2 = (j + 1) % minor_seg
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = _bl_local(loc)
    obj.rotation_euler = rotation
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    parts.append(obj)
    if col is not None:
        paint_col(obj, col)
    return obj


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
        paint_col(obj, col)
    return obj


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


def _add(a, b, s=1.0):
    return (a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s)


def _unit(v):
    n = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if n < 1e-9:
        return (0.0, 0.0, 1.0)
    return (v[0] / n, v[1] / n, v[2] / n)


def _dir(facing):
    if isinstance(facing, tuple):
        return _unit(facing)
    return _FACE_DIR.get(facing, (1.0, 0.0, 0.0))


def _cyl_rot(facing, d):
    rot = _CYL_ROT.get(facing)
    if rot is not None:
        return rot
    if abs(d[2]) >= abs(d[0]) and abs(d[2]) >= abs(d[1]):
        return sf.CYL_ALONG_Z
    if abs(d[0]) >= abs(d[1]):
        return sf.CYL_ALONG_X
    return sf.CYL_ALONG_Y


def radial_axes(facing):
    """Return orthonormal radial basis (u, v) perpendicular to ``facing``."""
    d = _dir(facing)
    up = (0.0, 1.0, 0.0) if abs(d[1]) < 0.9 else (0.0, 0.0, 1.0)
    ux = up[1] * d[2] - up[2] * d[1]
    uy = up[2] * d[0] - up[0] * d[2]
    uz = up[0] * d[1] - up[1] * d[0]
    un = math.sqrt(ux * ux + uy * uy + uz * uz) or 1.0
    u = (ux / un, uy / un, uz / un)
    v = (d[1] * u[2] - d[2] * u[1],
         d[2] * u[0] - d[0] * u[2],
         d[0] * u[1] - d[1] * u[0])
    return u, v


def revolved_axis(parts, name, role, mat, loc, profile, sides,
                  facing='up', cap_start=True, cap_end=False, col=None):
    """Build a revolved closed/hollow bmesh solid along arbitrary ``facing``."""
    d = _dir(facing)
    u, v = radial_axes(facing)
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


def seam_collar(parts, name, stations, z, mat, over=0.06, thick=0.16,
                detail=3, col=TRIM_STEEL_SRGB):
    """Beveled structural zone-collar ring hugging a hull loft station."""
    hw, hh, yo, ch = sf.seam_ring(stations, z, over=over)
    return chamfer_bev(parts, name, kit.ROLE_TRIM, (0.0, yo, z),
                       (hw * 2.0, hh * 2.0, thick), mat,
                       chamfer=ch, detail=detail,
                       bevel=min(0.030, thick * 0.22), col=col)


def angled_strut(parts, name, role, a, b, mat, radius=0.065, detail=3,
                 col=TRIM_STEEL_SRGB):
    """Structural brace strut with authored Pass C pigment."""
    verts = 10 if detail >= 3 else 8
    obj = kit.strut(parts, name, role, a, b, mat,
                    radius=max(radius, 0.035), vertices=verts)
    if col is not None:
        paint_col(obj, col)
    return obj


def _plate_size(size, facing):
    """Map (face_w, face_h, thickness) so thickness sits on the face normal."""
    fw, fh, th = size
    fw = max(fw, 0.24)
    fh = max(fh, 0.24)
    th = max(th, 0.10)
    d = _dir(facing)
    if facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
        return (th, fh, fw)
    if facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
        return (fw, fh, th)
    return (fw, th, fh)


# ---------------------------------------------------------------------------
# Core Hollow Reach Surface Language Constructs
# ---------------------------------------------------------------------------

def wrap_panel(parts, name, mat, loc, size=None, facing='starboard',
               detail=3):
    """Bilateral sculpted dusk-mauve drape carapace. ROLE_ARMOUR.

    Name contains ``wrap-panel``. Carries strong wave-46 dusk-mauve contrast
    against the dark sealed slate watch-hull, with stepped outer bevels,
    recessed expansion seam, and structural tensioner straps.

    Detail: 0/1 = beveled wrap carapace; 2 = + stepped outer flange & clamp
    straps; 3 = + expansion seam groove, cinch ribs & lock bosses.
    """
    if size is None:
        size = sf.WRAP_PANEL
    mapped = _plate_size(size, facing)
    d = _dir(facing)
    mx, my, mz = mapped
    objs = []

    body = chamfer_bev(parts, name + '.wrap-panel', kit.ROLE_ARMOUR,
                       loc, mapped, mat,
                       chamfer=min(mx, my, mz) * 0.14 if detail >= 2 else min(mx, my) * 0.12,
                       detail=detail, bevel=min(0.032, min(mapped) * 0.22),
                       col=WRAP_MAUVE_SRGB)
    if body:
        objs.append(body)
    if detail < 2:
        return objs

    # Stepped outer mauve crown plate (catches crisp specular bevel highlights)
    if facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
        fl_sz = (max(0.065, mx * 0.45), my * 0.76, mz * 0.84)
        fl_off = (d[0] * (mx * 0.34), 0.0, 0.0)
        pad = (max(0.08, mx * 0.72), max(0.11, my * 0.16), max(0.14, min(0.32, mz * 0.14)))
        offs = ((d[0] * mx * 0.24, my * 0.32, mz * 0.30),
                (d[0] * mx * 0.24, -my * 0.32, -mz * 0.30),
                (d[0] * mx * 0.24, my * 0.32, -mz * 0.30),
                (d[0] * mx * 0.24, -my * 0.32, mz * 0.30))
        seam_sz = (max(0.062, mx * 0.28), max(0.070, my * 0.10), mz * 0.76)
        seam_off = (d[0] * (mx * 0.52), 0.0, 0.0)
    elif facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
        fl_sz = (mx * 0.84, my * 0.76, max(0.065, mz * 0.45))
        fl_off = (0.0, 0.0, d[2] * (mz * 0.34))
        pad = (max(0.14, min(0.32, mx * 0.14)), max(0.11, my * 0.16), max(0.08, mz * 0.72))
        offs = ((mx * 0.30, my * 0.32, d[2] * mz * 0.24),
                (-mx * 0.30, -my * 0.32, d[2] * mz * 0.24),
                (-mx * 0.30, my * 0.32, d[2] * mz * 0.24),
                (mx * 0.30, -my * 0.32, d[2] * mz * 0.24))
        seam_sz = (mx * 0.76, max(0.070, my * 0.10), max(0.062, mz * 0.28))
        seam_off = (0.0, 0.0, d[2] * (mz * 0.52))
    else:
        fl_sz = (mx * 0.84, max(0.065, my * 0.45), mz * 0.76)
        fl_off = (0.0, d[1] * (my * 0.34), 0.0)
        pad = (max(0.14, min(0.32, mx * 0.14)), max(0.08, my * 0.72), max(0.11, mz * 0.16))
        offs = ((mx * 0.30, d[1] * my * 0.24, mz * 0.30),
                (-mx * 0.30, d[1] * my * 0.24, -mz * 0.30),
                (-mx * 0.30, d[1] * my * 0.24, mz * 0.30),
                (mx * 0.30, d[1] * my * 0.24, -mz * 0.30))
        seam_sz = (mx * 0.76, max(0.062, my * 0.28), max(0.070, mz * 0.10))
        seam_off = (0.0, d[1] * (my * 0.52), 0.0)

    flange = bev_box(parts, name + '.wrap-panel.crown', kit.ROLE_ARMOUR,
                     _add(loc, fl_off), fl_sz, mat, detail=detail,
                     bevel=0.024, col=WRAP_LIGHT_SRGB)
    if flange:
        objs.append(flange)

    pad_count = 4 if detail >= 3 else 2
    for i in range(pad_count):
        cap = bev_box(parts, '%s.wrap-panel.pad.%d' % (name, i),
                      kit.ROLE_TRIM, _add(loc, offs[i]), pad, mat,
                      detail=detail, bevel=0.018, col=TRIM_STEEL_SRGB)
        if cap:
            objs.append(cap)

    if detail >= 3:
        groove = bev_box(parts, name + '.wrap-panel.seam', kit.ROLE_RECESS,
                         _add(loc, seam_off), seam_sz, mat, detail=detail,
                         bevel=0.010, col=RECESS_DEEP_SRGB)
        if groove:
            objs.append(groove)
        # Add intermediate cinch ribs on long wrap carapaces (> 2.4 u span)
        long_span = mz if (facing in ('port', 'starboard') or abs(d[0]) >= 0.7) else mx
        if long_span >= 2.40:
            n_ribs = min(5, max(2, int(round(long_span / 2.2))))
            for ri in range(n_ribs):
                frac = -0.34 + 0.68 * (ri / float(max(1, n_ribs - 1)))
                if facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
                    rloc = (loc[0] + d[0] * mx * 0.38, loc[1], loc[2] + mz * frac)
                    rsz = (max(0.075, mx * 0.52), my * 0.90, 0.14)
                elif facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
                    rloc = (loc[0] + mx * frac, loc[1], loc[2] + d[2] * mz * 0.38)
                    rsz = (0.14, my * 0.90, max(0.075, mz * 0.52))
                else:
                    rloc = (loc[0] + mx * frac, loc[1] + d[1] * my * 0.38, loc[2])
                    rsz = (0.14, max(0.075, my * 0.52), mz * 0.90)
                rib = bev_box(parts, '%s.wrap-panel.rib.%d' % (name, ri),
                              kit.ROLE_TRIM, rloc, rsz, mat, detail=detail,
                              bevel=0.018, col=TRIM_STEEL_SRGB)
                if rib:
                    objs.append(rib)
    return objs


def shutter_bank(parts, name, mat, loc, size=None, facing='nose',
                 detail=3):
    """Deep-throated armored louvre shutter bank. Slat pitch is absolute.

    FACING: the bank looks that way. ``loc`` is the bank centre.
    ``size`` is (face_w, face_h, thickness). Slats use ``sf.SHUTTER_SLAT_PITCH``
    and stay thick enough for the 0.06 voxel.

    Detail: 3 = full beveled slats + side guide rails + dark throat;
    2 = half beveled slats + frame; 1 = backing + 2 slats; 0 = backing only.
    """
    if size is None:
        size = sf.SHUTTER_BANK
    mapped = _plate_size(size, facing)
    d = _dir(facing)
    objs = []

    back = bev_box(parts, name + '.shutter-bank', kit.ROLE_HULL, loc,
                   mapped, mat, detail=detail,
                   bevel=min(0.024, min(mapped) * 0.20), col=HULL_DARK_SRGB)
    if back:
        objs.append(back)
    if detail < 1:
        return objs

    fw, fh, th = size
    fw = max(fw, 0.24)
    fh = max(fh, 0.24)
    th = max(th, 0.10)

    # Dark recessed shutter throat sitting slightly proud of the backing box
    if detail >= 2:
        if facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
            th_sz = (max(0.065, th * 0.55), fh * 0.84, fw * 0.86)
        elif facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
            th_sz = (fw * 0.86, fh * 0.84, max(0.065, th * 0.55))
        else:
            th_sz = (fw * 0.86, max(0.065, th * 0.55), fh * 0.84)
        throat = kit.box(parts, name + '.shutter-throat', kit.ROLE_RECESS,
                         _add(loc, d, th * 0.26), th_sz, mat)
        if throat:
            paint_col(throat, RECESS_DEEP_SRGB)
            objs.append(throat)

    pitch = max(sf.SHUTTER_SLAT_PITCH, 0.12)
    slat_t = max(sf.SHUTTER_SLAT_T, 0.072)
    slat_d = max(sf.SHUTTER_SLAT_D, 0.085)
    n_full = max(2, min(14, int(round((fh * 0.84) / pitch))))
    if detail >= 3:
        n = n_full
    elif detail == 2:
        n = max(2, n_full // 2)
    else:
        n = 2

    if facing in ('up', 'down') or abs(d[1]) >= 0.7:
        stack = (0.0, 0.0, 1.0)
        across = (1.0, 0.0, 0.0)
    elif facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
        stack = (0.0, 1.0, 0.0)
        across = (0.0, 0.0, 1.0)
    else:
        stack = (0.0, 1.0, 0.0)
        across = (1.0, 0.0, 0.0)

    span = (n - 1) * min(pitch, (fh * 0.78) / float(max(1, n - 1)))
    step_p = span / float(max(1, n - 1))
    origin = _add(loc, stack, -span * 0.5)
    proud = _add((0.0, 0.0, 0.0), d, th * 0.36)
    for i in range(n):
        sloc = _add(origin, stack, step_p * i)
        sloc = (sloc[0] + proud[0], sloc[1] + proud[1], sloc[2] + proud[2])
        if facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
            ssize = (slat_d, slat_t, fw * 0.84)
        elif facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
            ssize = (fw * 0.84, slat_t, slat_d)
        else:
            ssize = (fw * 0.84, slat_d, slat_t)
        slat_col = WRAP_LIGHT_SRGB if (i % 2 == 0) else TRIM_STEEL_SRGB
        slat = bev_box(parts, '%s.shutter-slat.%d' % (name, i),
                       kit.ROLE_TRIM, sloc, ssize, mat,
                       detail=detail, bevel=0.014, col=slat_col)
        if slat:
            objs.append(slat)

    # Side actuator guide rails framing the shutter louvres (detail 2+)
    if detail >= 2:
        rail_w = max(0.072, min(0.12, fw * 0.11))
        rail_d = max(0.095, slat_d + 0.035)
        for ri, sign in enumerate((-1.0, 1.0)):
            rloc = _add(_add(loc, across, sign * (fw * 0.45)), d, th * 0.34)
            if facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
                rsz = (rail_d, fh * 0.96, rail_w)
            elif facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
                rsz = (rail_w, fh * 0.96, rail_d)
            else:
                rsz = (rail_w, rail_d, fh * 0.96)
            rail = bev_box(parts, '%s.shutter-rail.%d' % (name, ri),
                           kit.ROLE_TRIM, rloc, rsz, mat, detail=detail,
                           bevel=0.016, col=TRIM_STEEL_SRGB)
            if rail:
                objs.append(rail)
    return objs


def wrap_strap(parts, name, mat, loc, span=None, axis='z', detail=3):
    """Beveled tension strap / clamp across a wrap carapace. ROLE_TRIM.

    Detail: 0/1 = strap; 2 = + beveled end clamps; 3 = + central cinch buckle.
    """
    if span is None:
        span = sf.WRAP_STRAP[2]
    span = max(float(span), 0.32)
    t = max(sf.WRAP_STRAP_T, 0.10)
    w = max(sf.WRAP_STRAP[0], 0.14)
    if axis == 'x':
        size = (span, t, w)
        step = (1.0, 0.0, 0.0)
        pad = (0.16, t + 0.045, w + 0.065)
        buck = (0.18, t + 0.06, w + 0.07)
    else:
        size = (w, t, span)
        step = (0.0, 0.0, 1.0)
        pad = (w + 0.065, t + 0.045, 0.16)
        buck = (w + 0.07, t + 0.06, 0.18)
    objs = []
    strap = bev_box(parts, name + '.wrap-strap', kit.ROLE_TRIM, loc,
                    size, mat, detail=detail, bevel=0.018, col=TRIM_STEEL_SRGB)
    if strap:
        objs.append(strap)
    if detail < 2:
        return objs
    for i, sign in enumerate((-1.0, 1.0)):
        cap = bev_box(parts, '%s.wrap-strap.clamp.%d' % (name, i),
                      kit.ROLE_TRIM,
                      _add(loc, step, sign * (span * 0.5 - 0.07)),
                      pad, mat, detail=detail, bevel=0.016,
                      col=WRAP_LIGHT_SRGB)
        if cap:
            objs.append(cap)
    if detail >= 3:
        buckle = bev_box(parts, name + '.wrap-strap.buckle', kit.ROLE_HULL,
                         loc, buck, mat, detail=detail, bevel=0.018,
                         col=HULL_DARK_SRGB)
        if buckle:
            objs.append(buckle)
    return objs


def listening_dish(parts, name, mat, loc, radius=None, facing='starboard',
                   detail=3):
    """Smooth revolved parabolic dish ear. ROLE_ACCENT. Name contains listening-dish.

    FACING: the dish listens that way. ``loc`` is the dish gimbal centre.
    Radius defaults to ``sf.DISH_EAR_R`` (0.30). Closed-manifold concave
    paraboloid bowl with cold steel-blue finish, machined rim torus, central
    feed-horn stalk, tripod brace struts, and rear gimbal housing.

    Detail: 0/1 = parabolic bowl; 2 = + rear gimbal & feed stalk;
    3 = + machined rim torus & 3 tripod feed struts.
    """
    if radius is None:
        radius = sf.DISH_EAR_R
    radius = max(float(radius), 0.18)
    depth = max(sf.DISH_EAR_T * 1.35, radius * 0.42)
    rim_t = max(0.032, radius * 0.11)
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    sides = 24 if detail >= 3 else (16 if detail == 2 else 10)
    objs = []

    # True concave parabolic bowl profile (closed manifold, rear boss -> curved
    # outer shell -> rounded outer lip -> concave inner dish -> central focus).
    if detail >= 2:
        profile = [
            (radius * 0.24, -depth * 0.30),
            (radius * 0.44, -depth * 0.16),
            (radius * 0.76,  depth * 0.16),
            (radius * 0.98,  depth * 0.62),
            (radius * 1.02,  depth * 0.88),
            (radius * 0.96,  depth * 0.94),
            (radius * 0.86,  depth * 0.72),
            (radius * 0.62,  depth * 0.34),
            (radius * 0.32,  depth * 0.12),
            (0.008,          depth * 0.06),
        ]
    else:
        profile = [
            (radius * 0.30, -depth * 0.22),
            (radius * 1.00,  depth * 0.85),
            (radius * 0.88,  depth * 0.85),
            (0.010,          depth * 0.08),
        ]
    bowl = revolved_axis(parts, name + '.listening-dish', kit.ROLE_ACCENT,
                         mat, loc, profile, sides, facing=facing,
                         cap_start=True, cap_end=False, col=DISH_BLUE_SRGB)
    if bowl:
        objs.append(bowl)
    if detail < 2:
        return objs

    # Rear armored gimbal housing (buries into mast yoke / root)
    hub_r = max(sf.MAST_RADIUS * 1.25, radius * 0.34)
    hub_prof = [
        (hub_r * 0.85, -depth * 0.82),
        (hub_r * 1.05, -depth * 0.56),
        (hub_r * 0.95,  depth * 0.04),
    ]
    hub = revolved_axis(parts, name + '.listening-dish.hub', kit.ROLE_HULL,
                        mat, loc, hub_prof, max(12, sides // 2),
                        facing=facing, cap_start=True, cap_end=True,
                        col=HULL_DARK_SRGB)
    if hub:
        objs.append(hub)

    # Central parabolic feed-horn receiver stalk + collector tip
    feed_len = max(0.18, radius * 0.86)
    feed_r = max(0.032, radius * 0.115)
    feed_prof = [
        (feed_r * 1.30,  0.02),
        (feed_r * 0.85,  feed_len * 0.68),
        (feed_r * 1.55,  feed_len * 0.86),
        (feed_r * 1.35,  feed_len),
    ]
    feed = revolved_axis(parts, name + '.listening-dish.feed', kit.ROLE_TRIM,
                         mat, loc, feed_prof, 12 if detail >= 3 else 8,
                         facing=facing, cap_start=True, cap_end=True,
                         col=DISH_RIM_SRGB)
    if feed:
        objs.append(feed)

    if detail < 3:
        return objs

    # Machined cold-blue outer rim torus catching sharp rim specular
    u, v = radial_axes(facing)
    # Build rim via revolved_axis ring or torus aligned to arbitrary facing
    rim_c = _add(loc, d, depth * 0.88)
    rim_r = max(sf.LIP_MINOR * 0.78, rim_t * 0.72)
    rim_prof = []
    minor_n = 8
    for j in range(minor_n + 1):
        phi = 2.0 * math.pi * j / float(minor_n)
        rim_prof.append((radius * 0.99 + rim_r * math.cos(phi),
                         depth * 0.88 + rim_r * math.sin(phi)))
    rim = revolved_axis(parts, name + '.listening-dish.rim', kit.ROLE_ACCENT,
                        mat, loc, rim_prof, sides, facing=facing,
                        cap_start=False, cap_end=False, col=DISH_RIM_SRGB)
    if rim:
        objs.append(rim)

    # Three radial tripod feed-horn struts connecting inner dish lip to collector
    tip_pt = _add(loc, d, feed_len * 0.84)
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0) + math.pi / 6.0
        ca, sa = math.cos(ang), math.sin(ang)
        r_vec = (u[0] * ca + v[0] * sa,
                 u[1] * ca + v[1] * sa,
                 u[2] * ca + v[2] * sa)
        rim_pt = _add(_add(loc, d, depth * 0.66), r_vec, radius * 0.84)
        st = kit.strut(parts, '%s.listening-dish.tripod.%d' % (name, k),
                       kit.ROLE_TRIM, rim_pt, tip_pt, mat,
                       radius=max(0.020, radius * 0.055), vertices=6)
        if st:
            paint_col(st, TRIM_STEEL_SRGB)
            objs.append(st)
    return objs


def listening_mast(parts, name, mat, loc, length=None, facing='up',
                   detail=3, dish=True, dish_facing=None, dish_radius=None):
    """THE §G2 construct: stepped structural listening mast + parabolic dish ear.

    FACING: the mast grows that way from ``loc`` (the root). Default ``length``
    is ``sf.LISTENING_MAST_LEN`` (2.40) >= 15% of cutter length 11.0. Grow
    HEIGHT / boom reach with class; keep dish radius disciplined.

    ``dish_facing`` optionally aims the parabolic ear in a different direction
    from the mast axis (e.g. mast grows ``up`` while dish listens toward
    ``nose`` or angled ``(0.5, 0.18, -0.85)``). Defaults to ``facing``.

    Detail: 0/1 = stepped mast shaft; 2 = + armored base collar & repeater
    rings; 3 = + gimbal yoke + smooth parabolic dish ear (if ``dish``).
    """
    if length is None:
        length = sf.LISTENING_MAST_LEN
    length = max(float(length), 0.80)
    d = _dir(facing)
    r = max(sf.MAST_RADIUS, 0.085)
    if length >= 6.0:
        r = max(r, min(0.17, length * 0.013))
    sides = 16 if detail >= 3 else (12 if detail == 2 else 8)
    objs = []

    # Stepped tapered mast shaft (closed revolved solid: sturdy root -> main
    # spar -> slightly tapered upper spar -> head collar)
    if detail >= 2:
        prof = [
            (r * 1.48, 0.00),
            (r * 1.42, min(0.28, length * 0.12)),
            (r * 1.12, min(0.42, length * 0.18)),
            (r * 1.04, length * 0.56),
            (r * 0.86, length * 0.62),
            (r * 0.78, length * 0.94),
            (r * 0.96, length),
        ]
    else:
        prof = [
            (r * 1.25, 0.00),
            (r * 0.95, length * 0.60),
            (r * 0.82, length),
        ]
    shaft = revolved_axis(parts, name + '.listening-mast', kit.ROLE_TRIM,
                          mat, loc, prof, sides, facing=facing,
                          cap_start=True, cap_end=True, col=TRIM_STEEL_SRGB)
    if shaft:
        objs.append(shaft)
    if detail < 2:
        return objs

    # Armored root collar sleeve
    c_prof = [
        (r * 1.85, 0.00),
        (r * 1.78, min(0.22, length * 0.10)),
        (r * 1.45, min(0.32, length * 0.14)),
    ]
    collar = revolved_axis(parts, name + '.listening-mast.collar',
                           kit.ROLE_HULL, mat, loc, c_prof, sides,
                           facing=facing, cap_start=True, cap_end=True,
                           col=HULL_DARK_SRGB)
    if collar:
        objs.append(collar)

    # Intermediate signal-repeater rings along the mast (more rings on tall masts)
    n_rings = 1 if length < 3.6 else (2 if length < 8.0 else 3)
    for ri in range(n_rings):
        frac = 0.34 + 0.44 * ((ri + 0.5) / float(n_rings))
        rloc = _add(loc, d, length * frac)
        ring_prof = [
            (r * 1.32, -0.065),
            (r * 1.44, -0.040),
            (r * 1.44,  0.040),
            (r * 1.32,  0.065),
        ]
        ring = revolved_axis(parts, '%s.listening-mast.ring.%d' % (name, ri),
                             kit.ROLE_TRIM, mat, rloc, ring_prof, sides,
                             facing=facing, cap_start=True, cap_end=True,
                             col=WRAP_LIGHT_SRGB if ri % 2 == 0 else HULL_MID_SRGB)
        if ring:
            objs.append(ring)

    if detail < 3 or not dish:
        return objs

    # Gimbal yoke block at mast tip overlapping shaft and dish hub solidly
    df = dish_facing if dish_facing is not None else facing
    dd = _dir(df)
    tip_base = _add(loc, d, length - 0.06)
    yoke = bev_box(parts, name + '.listening-mast.yoke', kit.ROLE_HULL,
                   tip_base, (r * 2.4, r * 2.4, r * 2.4), mat,
                   detail=detail, bevel=0.022, col=HULL_DARK_SRGB)
    if yoke:
        objs.append(yoke)

    dish_loc = _add(tip_base, dd, 0.06)
    objs.extend(listening_dish(parts, name + '.mast', mat, dish_loc,
                               radius=dish_radius, facing=df, detail=detail))
    return objs


def shutter_seam(parts, name, mat, loc, size=None, detail=3):
    """Beveled local zone-seam expansion bead + lock clamps.

    Detail: 0/1 = beveled bead; 2+ = + twin armored clamp pads.
    """
    if size is None:
        size = sf.SHUTTER_SEAM
    sx, sy, sz = size
    sx = max(sx, 0.28)
    sy = max(sy, 0.12)
    sz = max(sz, 0.12)
    objs = []
    bead = bev_box(parts, name + '.shutter-seam', kit.ROLE_TRIM, loc,
                   (sx, sy, sz), mat, detail=detail,
                   bevel=min(0.020, min(sx, sy, sz) * 0.20),
                   col=TRIM_STEEL_SRGB)
    if bead:
        objs.append(bead)
    if detail < 2:
        return objs
    pad = (max(sx * 0.24, 0.13), sy + 0.045, sz + 0.045)
    for i, sign in enumerate((-1.0, 1.0)):
        cap = bev_box(parts, '%s.shutter-seam.pad.%d' % (name, i),
                      kit.ROLE_HULL,
                      (loc[0] + sign * (sx * 0.5 - pad[0] * 0.35),
                       loc[1], loc[2]),
                      pad, mat, detail=detail, bevel=0.016,
                      col=HULL_DARK_SRGB)
        if cap:
            objs.append(cap)
    return objs
