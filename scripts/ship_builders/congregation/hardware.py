"""Congregation equipment (Pass C): geodesic observation nave, hollow stern
drive bells, violet Wakeglass optics, candle lamps, archive vaults, locks,
beveled radiators, prow keels, and wardship ventral batteries.

Pass C geometry craft:
- Smooth ogive glowing candle-amber observation chamber inside open silver
  geodesic arches (zero opaque boxes hiding the nave glow)
- True closed-manifold hollow revolved stern thruster bells with beveled
  metallic silver exit lips and deeply recessed glowing amber cores (never
  occluded by flat cylinder caps!)
- Restrained violet Wakeglass optics using authored ``Col`` deep violet
  crystal pigments inside smooth beveled optical bezels
- Multi-segment beveled archive vaults, candle lanterns, docking collars,
  radiator vane frames, prow keel fins, and recessed ventral gun casemates

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
Emissive parts go in the glow list with skin_role 'glow' (candle amber).
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf
from . import ritual as rt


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

# Restrained violet Wakeglass pigments (sRGB -> converted to linear for Col)
_WAKEGLASS_RIM_SRGB = (0.36, 0.24, 0.68)
_WAKEGLASS_LENS_SRGB = (0.58, 0.40, 0.96)
# Deep warm candle-amber glass tint for observation nave interior glow
_CANDLE_AMBER_SRGB = (0.94, 0.56, 0.14)


def _srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _paint_col(obj, srgb):
    """Write an authored 'Col' float-color attribute (linear) onto ``obj``."""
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
    x, y, z = ship_xyz
    return (x, -z, y)


def _segs(detail):
    return 2 if detail >= 3 else 1


def _radial_axes(facing):
    if facing in ('port', 'starboard'):
        return (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)
    if facing in ('up', 'down'):
        return (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)
    return (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)


def _lens_scale(facing, r, flat=0.34):
    if facing in ('port', 'starboard'):
        return (max(0.038, r * flat), r, r)
    if facing in ('up', 'down'):
        return (r, max(0.038, r * flat), r)
    return (r, r, max(0.038, r * flat))


def _bm_finish(bm, name, role, mat, parts, loc=(0.0, 0.0, 0.0)):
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


def _torus_mesh(parts, name, role, loc, major, minor, mat, rotation=(0, 0, 0),
                major_seg=20, minor_seg=7):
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


# ===========================================================================
# Observation Nave (Ogive Geodesic Cage + Warm Candle-Amber Interior)
# ===========================================================================

def observation_nave(parts, glow, name, hull_mat, glow_mat, loc,
                     radius=None, length=None, detail=3, ry=None):
    """Geodesic ogive cage + smooth glowing candle-amber observatory dome.

    Pass C: smooth revolved ogive glowing amber chamber sits cleanly inboard
    of the curved silver meridian arches and latitude rings, backed by an
    armored midnight bulkhead core and a warm bronze-amber brow collar at the
    aft junction — unmistakably echoing the concept art's luminous bow nave.

    Detail: 0 = cage base/tip + dark core; 1 = + glowing ogive chamber;
    2+ = + stepped amber/silver brow ring.
    """
    if radius is None:
        radius = sf.NAVE_R
    if length is None:
        length = sf.NAVE_LEN
    rx = max(radius, 0.28)
    ry_v = max(ry if ry is not None else rx, 0.28)
    ln = max(length, 0.70)
    sides = 18 if detail >= 3 else (14 if detail == 2 else 10)
    objs = []

    objs.extend(rt.nave_cage(parts, name + '.cage', hull_mat, loc,
                             radius=rx, length=ln, detail=detail, ry=ry_v))

    # Solid midnight-blue interior structural core (slightly recessed inside glow)
    n_s = 5 if detail >= 2 else 3
    core_prof = []
    for i in range(n_s + 1):
        t = i / float(n_s)
        f = rt.ogive_factor(t) * 0.74
        zo = -ln * 0.42 + (ln * 0.86) * t
        core_prof.append((rx * f, ry_v * f, zo))
    core = rt._elliptical_profile_ring(
        parts, name + '.observation-nave.core', kit.ROLE_HULL, hull_mat,
        loc, core_prof, sides)
    if core:
        objs.append(core)

    if detail >= 1:
        # Smooth revolved ogive warm candle-amber glowing observatory dome
        # cleanly visible through the open silver geodesic meridian arches!
        g_steps = 6 if detail >= 3 else (4 if detail == 2 else 3)
        glow_prof = []
        for i in range(g_steps + 1):
            t = i / float(g_steps)
            f = rt.ogive_factor(t) * 0.88
            zo = -ln * 0.44 + (ln * 0.82) * t
            glow_prof.append((rx * f, ry_v * f, zo))
        ember = rt._elliptical_profile_ring(
            glow, name + '.observation-nave.glow', kit.ROLE_RECESS, glow_mat,
            loc, glow_prof, sides)
        if ember:
            _paint_col(ember, _CANDLE_AMBER_SRGB)
            objs.append(_glow_tag(ember))

    if detail >= 2:
        # Warm bronze-amber architectural gallery deck rings inside the dome
        deck_ts = (0.44, 0.72) if detail >= 3 else (0.58,)
        for di, dt in enumerate(deck_ts):
            dz = loc[2] - ln * 0.44 + (ln * 0.82) * dt
            fd = rt.ogive_factor(dt) * 0.91
            deck = rt._elliptical_tube_ring(
                parts, '%s.nave-deck.%d' % (name, di), kit.ROLE_ACCENT,
                hull_mat, (loc[0], loc[1], dz),
                rx * fd, ry_v * fd,
                max(0.024, min(0.060, min(rx, ry_v) * 0.045)),
                major_seg=sides, minor_seg=6)
            if deck:
                objs.append(deck)
        # Warm bronze-amber architectural gallery lip ring at the aft nave rim
        lip_z = loc[2] + ln * 0.34
        f_lip = rt.ogive_factor(0.84)
        lip = rt._elliptical_tube_ring(
            parts, name + '.nave-lip', kit.ROLE_ACCENT, hull_mat,
            (loc[0], loc[1], lip_z),
            rx * f_lip * 0.99, ry_v * f_lip * 0.99,
            max(0.032, min(0.075, min(rx, ry_v) * 0.06)),
            major_seg=sides, minor_seg=6)
        if lip:
            objs.append(lip)
    return objs


# ===========================================================================
# Candle Lamps & Lamp Rows
# ===========================================================================

def candle_lamp(parts, glow, name, hull_mat, glow_mat, loc,
                facing='up', detail=3):
    """One HUMAN-scale beveled candle lantern. Housing is amber; recessed bulb glows."""
    if detail < 1:
        return []
    d = _dir(facing)
    rot = _CYL_ROT.get(facing, sf.CYL_ALONG_Y)
    if isinstance(facing, tuple):
        if abs(d[2]) >= abs(d[0]) and abs(d[2]) >= abs(d[1]):
            rot = sf.CYL_ALONG_Z
        elif abs(d[0]) >= abs(d[1]):
            rot = sf.CYL_ALONG_X
        else:
            rot = sf.CYL_ALONG_Y
    objs = []
    hous = kit.box(parts, name + '.candle-lamp', kit.ROLE_ACCENT, loc,
                   sf.LAMP_HOUSING, hull_mat,
                   bevel=0.018, segments=_segs(detail))
    if hous:
        objs.append(hous)
    if detail >= 2:
        well = kit.cyl(parts, name + '.lamp-well', kit.ROLE_RECESS,
                       _add(loc, d, 0.032), 0.048, 0.042, hull_mat,
                       rotation=rot, vertices=10)
        if well:
            objs.append(well)
        # Keep iris extent >= 0.068 so probe-congregation-parts never flags sub-voxel
        iris = kit.cyl(glow, name + '.lamp-iris', kit.ROLE_RECESS,
                       _add(loc, d, 0.045), 0.038, 0.042, glow_mat,
                       rotation=rot, vertices=10)
        if iris:
            objs.append(_glow_tag(iris))
    return objs


def lamp_row(parts, glow, name, hull_mat, glow_mat, loc, count=4,
             axis='z', detail=3):
    """Row of beveled candle lamps at HUMAN LAMP_SPACING 1.20."""
    if detail < 1:
        return []
    if detail >= 3:
        n = max(1, int(count))
    elif detail == 2:
        n = max(1, int(count) // 2)
    else:
        n = 1
    step = {'x': (1.0, 0.0, 0.0), 'y': (0.0, 1.0, 0.0),
            'z': (0.0, 0.0, 1.0)}.get(axis, (0.0, 0.0, 1.0))
    pitch = sf.LAMP_SPACING
    origin = _add(loc, step, -pitch * (n - 1) * 0.5)
    objs = []
    for i in range(n):
        lloc = _add(origin, step, pitch * i)
        objs.extend(candle_lamp(parts, glow, '%s.lamp.%d' % (name, i),
                                hull_mat, glow_mat, lloc, facing='up',
                                detail=detail))
    return objs


# ===========================================================================
# Restrained Violet Wakeglass Optics
# ===========================================================================

def wakeglass_optic(parts, glow, name, hull_mat, glow_mat, loc,
                    facing='nose', detail=3, radius=None):
    """Sculpted framed violet Wakeglass optical sight assembly.

    Pass C: smooth chamfered circular/octagonal metallic bezel housing,
    recessed dark optical chamber, faceted domed **violet Wakeglass crystal
    lens** (authored ``Col`` royal-violet glass pigment so it gleams violet
    under PBR clearcoat without adding extra material slots!), and a crisp
    restrained candle-amber reticle glint at detail 2+.

    Detail: 0 = nothing; 1 = beveled housing + violet pane; 2+ = + silver rim
    bezel + crystal lens + focal glint.
    """
    if detail < 1:
        return []
    d = _dir(facing)
    rot = _CYL_ROT.get(facing, sf.CYL_ALONG_Z)
    if isinstance(facing, tuple):
        if abs(d[2]) >= abs(d[0]) and abs(d[2]) >= abs(d[1]):
            rot = sf.CYL_ALONG_Z
        elif abs(d[0]) >= abs(d[1]):
            rot = sf.CYL_ALONG_X
        else:
            rot = sf.CYL_ALONG_Y
    r = max(0.11, radius if radius is not None else sf.WAKEGLASS[0] * 0.64)
    depth = max(0.10, r * 0.72)
    verts = 16 if detail >= 3 else (12 if detail == 2 else 10)
    objs = []

    # Chamfered outer optical barrel buried cleanly inboard
    ch = min(0.026, r * 0.16, depth * 0.28)
    z_in = -depth + 0.045
    z_out = 0.048
    profile = [
        (r * 0.94, z_in),
        (r * 1.05, z_in + ch),
        (r * 1.05, z_out - ch),
        (r * 0.88, z_out),
    ]
    frame = _revolved_axis(parts, name + '.wakeglass.frame', kit.ROLE_TRIM,
                           hull_mat, loc, profile, verts, facing=facing)
    if frame:
        objs.append(frame)

    # Recessed dark optical housing socket
    well = kit.cyl(parts, name + '.wakeglass.well', kit.ROLE_RECESS,
                   _add(loc, d, 0.020), r * 0.78, 0.045,
                   hull_mat, rotation=rot, vertices=verts)
    if well:
        objs.append(well)

    # Violet Wakeglass outer ring crystal + domed central optical lens
    pane = kit.cyl(parts, name + '.wakeglass.pane', kit.ROLE_ARMOUR,
                   _add(loc, d, 0.034), r * 0.72, 0.036,
                   hull_mat, rotation=rot, vertices=verts)
    if pane:
        _paint_col(pane, _WAKEGLASS_RIM_SRGB)
        objs.append(pane)

    if detail >= 2:
        # Smooth metallic rim bezel torus catching HDR highlights
        minor = max(0.018, min(0.042, r * 0.14))
        bezel = _torus_mesh(parts, name + '.wakeglass.bezel', kit.ROLE_TRIM,
                            _add(loc, d, 0.048), r * 0.86, minor,
                            hull_mat, rotation=rot,
                            major_seg=verts, minor_seg=6)
        if bezel:
            objs.append(bezel)

        # Domed polished violet Wakeglass crystal lens (authored violet Col)
        lens_r = max(0.055, r * 0.56)
        lens = kit.sphere(parts, name + '.wakeglass.lens', kit.ROLE_ARMOUR,
                          _add(loc, d, 0.042),
                          _lens_scale(facing, lens_r, flat=0.42),
                          hull_mat, segments=12 if detail >= 3 else 8)
        if lens:
            _paint_col(lens, _WAKEGLASS_LENS_SRGB)
            objs.append(lens)

        # Tiny restrained warm optical focal glint at center (extent >= 0.068)
        iris_r = max(0.036, min(0.072, r * 0.24))
        iris = kit.cyl(glow, name + '.wakeglass.iris', kit.ROLE_RECESS,
                       _add(loc, d, 0.056), iris_r, 0.028, glow_mat,
                       rotation=rot, vertices=8)
        if iris:
            objs.append(_glow_tag(iris))
    return objs


# ===========================================================================
# Archive Vaults, Receiving Locks & Docking Collars
# ===========================================================================

def archive_box(parts, name, mat, loc, detail=3):
    """Beveled crate-scale archive vault with silver bands and amber seal."""
    objs = []
    sx, sy, sz = sf.ARCHIVE
    body = kit.box(parts, name + '.archive-box', kit.ROLE_HULL, loc,
                   sf.ARCHIVE, mat, bevel=0.028, segments=_segs(detail))
    if body:
        objs.append(body)
    if detail >= 2:
        lid = kit.box(parts, name + '.archive-lid', kit.ROLE_TRIM,
                      _add(loc, (0.0, 1.0, 0.0), sy * 0.5 - 0.02),
                      (sx * 0.94, 0.085, sz * 0.94), mat,
                      bevel=0.018, segments=_segs(detail))
        if lid:
            objs.append(lid)
    if detail >= 3:
        # Silver reinforcement strap & small amber reliquary seal clasp
        for tag, dz in (('a', -sz * 0.26), ('b', sz * 0.26)):
            strap = kit.box(parts, '%s.strap.%s' % (name, tag), kit.ROLE_ARMOUR,
                            _add(loc, (0.0, 0.0, 1.0), dz),
                            (sx + 0.035, sy + 0.025, 0.075), mat,
                            bevel=0.010, segments=1)
            if strap:
                objs.append(strap)
        clasp = kit.box(parts, name + '.seal', kit.ROLE_ACCENT,
                        _add(loc, (0.0, 0.0, -1.0), sz * 0.5 + 0.01),
                        (0.12, 0.10, 0.045), mat, bevel=0.008, segments=1)
        if clasp:
            objs.append(clasp)
    return objs


def _beveled_collar_assembly(parts, glow, name, hull_mat, glow_mat, loc,
                             bore, barrel_over, depth, facing, detail,
                             with_latches=True):
    """Shared Pass C smooth revolved docking/receiving lock collar."""
    d = _dir(facing)
    rot = _CYL_ROT.get(facing, sf.CYL_ALONG_Y)
    r_bar = bore + barrel_over
    verts = 20 if detail >= 3 else (14 if detail == 2 else 10)
    objs = []

    ch = min(0.045, barrel_over * 0.45, depth * 0.20)
    z_in = -depth + 0.12
    z_out = 0.055
    profile = [
        (r_bar * 0.94, z_in),
        (r_bar * 1.03, z_in + ch),
        (r_bar * 1.03, z_out - ch),
        (bore + barrel_over * 0.55, z_out),
    ]
    bar = _revolved_axis(parts, name + '.barrel', kit.ROLE_HULL, hull_mat,
                         loc, profile, verts, facing=facing)
    if bar:
        objs.append(bar)

    if detail >= 1:
        # Deeply recessed dark airlock bore chamber
        bd = kit.cyl(parts, name + '.bore', kit.ROLE_RECESS,
                     _add(loc, d, 0.018), bore * 0.96, 0.075,
                     hull_mat, rotation=rot, vertices=verts)
        if bd:
            objs.append(bd)

    if detail >= 2:
        lip = _torus_mesh(parts, name + '.lip', kit.ROLE_TRIM,
                          _add(loc, d, 0.052), bore + barrel_over * 0.45,
                          max(sf.RIB_MINOR, 0.052), hull_mat, rotation=rot,
                          major_seg=verts, minor_seg=7 if detail >= 3 else 5)
        if lip:
            objs.append(lip)
        # Recessed candle-amber guidance slit inside the bore lip
        slit = kit.box(glow, name + '.slit', kit.ROLE_RECESS,
                       _add(loc, d, 0.048),
                       (sf.STATUS_SLIT[0] * 1.35, sf.STATUS_SLIT[1] * 1.15,
                        max(0.045, sf.STATUS_SLIT[2])),
                       glow_mat)
        if slit:
            objs.append(_glow_tag(slit))

    if detail >= 3 and with_latches:
        u, v = _radial_axes(facing)
        for k in range(4):
            a = k * math.pi * 0.5 + math.pi * 0.25
            ca, sa = math.cos(a), math.sin(a)
            off = (u[0] * ca + v[0] * sa,
                   u[1] * ca + v[1] * sa,
                   u[2] * ca + v[2] * sa)
            lc = _add(_add(loc, d, 0.032), off, bore + barrel_over * 0.65)
            dog = kit.box(parts, '%s.latch.%d' % (name, k), kit.ROLE_ARMOUR,
                          lc, (0.11, 0.11, 0.11), hull_mat,
                          bevel=0.016, segments=2)
            if dog:
                objs.append(dog)
    return objs


def receiving_lock(parts, glow, name, hull_mat, glow_mat, loc,
                   facing='down', detail=3):
    """Rescue / boarding collar with beveled flange, latch dogs & amber slit."""
    return _beveled_collar_assembly(
        parts, glow, name + '.receiving-lock', hull_mat, glow_mat, loc,
        bore=sf.COLLAR_BORE, barrel_over=0.18, depth=0.42,
        facing=facing, detail=detail, with_latches=True)


def docking_collar(parts, glow, name, hull_mat, glow_mat, loc,
                   facing='down', detail=3):
    """Fleet-diameter docking collar (bore = sf.COLLAR_BORE = 0.62)."""
    return _beveled_collar_assembly(
        parts, glow, name + '.collar', hull_mat, glow_mat, loc,
        bore=sf.COLLAR_BORE, barrel_over=0.14, depth=0.36,
        facing=facing, detail=detail, with_latches=True)


# ===========================================================================
# Hollow Revolved Stern Drive Bells & Drive Face
# ===========================================================================

def hollow_nozzle(parts, glow, name, hull_mat, glow_mat, loc, radius, length,
                  detail=3, facing='stern'):
    """True hollow revolved stern thruster bell with silver lip & amber core.

    ``loc`` is the forward mounting root buried inside the stern cowling;
    the flared bell extends ``length`` along ``facing`` (stern +Z). The deep
    hollow chamber guarantees the glowing candle-amber exhaust core is clearly
    visible from astern and 3/4 stern views — NEVER occluded by a solid cap!
    """
    r = max(radius, 0.075)
    ln = max(length, 0.22)
    d = _dir(facing)
    rot = _CYL_ROT.get(facing, sf.CYL_ALONG_Z)
    verts = 18 if detail >= 3 else (14 if detail == 2 else (10 if detail == 1 else 8))
    objs = []

    r_root = r * 0.86
    r_mid = r * 0.96
    r_lip = r * 1.14
    wall_t = max(0.026, r * 0.14)
    r_in = min(r * 0.82, r_lip - wall_t)
    z_floor = ln * 0.36

    if detail >= 2:
        profile = [
            (r_root * 0.84, -0.06),
            (r_root, 0.0),
            (r_mid, ln * 0.45),
            (r_lip, ln * 0.90),
            (r_lip * 0.97, ln),
            (r_in + wall_t * 0.24, ln),
            (r_in, ln * 0.92),
            (r_in * 0.84, z_floor),
            (0.004, z_floor - 0.02),
        ]
    else:
        profile = [
            (r_root, -0.04),
            (r_lip, ln),
            (r_in, ln),
            (r_in * 0.84, z_floor),
            (0.004, z_floor - 0.02),
        ]
    bell = _revolved_axis(parts, name + '.bell', kit.ROLE_HULL, hull_mat,
                          loc, profile, verts, facing=facing,
                          cap_start=True, cap_end=False)
    if bell:
        objs.append(bell)

    if detail >= 2:
        # Machined silver exit lip torus catching rim reflections
        lip_minor = max(0.022, min(0.055, r * 0.13))
        lip = _torus_mesh(parts, name + '.lip', kit.ROLE_TRIM,
                          _add(loc, d, ln - lip_minor * 0.25),
                          r_lip * 0.92, lip_minor, hull_mat, rotation=rot,
                          major_seg=verts, minor_seg=6 if detail >= 3 else 5)
        if lip:
            objs.append(lip)
        if detail >= 3 and ln >= 0.30:
            # Recessed mid cooling collar band on larger bells
            band = kit.cyl(parts, name + '.band', kit.ROLE_ARMOUR,
                           _add(loc, d, ln * 0.44), r_mid * 1.07,
                           max(0.065, ln * 0.16), hull_mat,
                           rotation=rot, vertices=verts)
            if band:
                objs.append(band)

    # Recessed glowing candle-amber exhaust core seated cleanly inside the hollow mouth
    core_r = max(0.052, r_in * 0.88)
    core_z = ln * 0.68 if detail >= 2 else ln * 0.76
    if detail >= 3:
        core = kit.sphere(glow, name + '.core', kit.ROLE_RECESS,
                          _add(loc, d, core_z),
                          _lens_scale(facing, core_r, flat=0.38),
                          glow_mat, segments=10)
    else:
        core = kit.cyl(glow, name + '.core', kit.ROLE_RECESS,
                       _add(loc, d, core_z), core_r, 0.055,
                       glow_mat, rotation=rot,
                       vertices=10 if detail >= 1 else 8)
    if core:
        objs.append(_glow_tag(core))
    return objs


def drive_face(parts, glow, name, hull_mat, glow_mat, loc, half_w, half_h,
               nozzles=4, depth=0.50, detail=3):
    """Countable hollow nozzle group 2/4/6/8 on a smooth beveled stern cowling.

    FACING: nozzles look stern (+Z). ``loc`` is the transom plane; the housing
    buries forward into the stern spine and projects true hollow glowing bells
    cleanly out the aft face.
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
    dep = max(depth, 0.36)
    hz = lz - dep * 0.5 + 0.10
    sides = 18 if detail >= 3 else (14 if detail == 2 else 10)

    # Smooth beveled elliptical stern drive cowling
    ch_z = min(0.08, dep * 0.18)
    cowl_prof = [
        (hw * 0.98, hh * 0.98, -dep * 0.5),
        (hw * 1.03, hh * 1.03, -dep * 0.5 + ch_z),
        (hw * 1.00, hh * 1.00, dep * 0.5 - ch_z),
        (hw * 0.92, hh * 0.92, dep * 0.5),
    ]
    hous = rt._elliptical_profile_ring(
        parts, name + '.drive-face.housing', kit.ROLE_HULL, hull_mat,
        (lx, ly, hz), cowl_prof, sides)
    if hous:
        objs.append(hous)

    if detail >= 2:
        # Silver stern frame rib ringing the drive shroud
        objs.extend(rt.rib_ring(parts, name + '.cowl-rib', hull_mat,
                                (lx, ly, hz - dep * 0.18), hw * 1.00,
                                detail=min(detail, 2), ry=hh * 1.00,
                                depth=min(0.18, dep * 0.30), proud=0.05))
        # Dark recessed transom backing plate around nozzle roots
        plate_prof = [
            (hw * 0.84, hh * 0.84, -0.04),
            (hw * 0.84, hh * 0.84, 0.04),
        ]
        plate = rt._elliptical_profile_ring(
            parts, name + '.transom', kit.ROLE_RECESS, hull_mat,
            (lx, ly, lz + 0.07), plate_prof, sides)
        if plate:
            objs.append(plate)

    # Grid of true hollow glowing thruster bells seated cleanly on the aft face
    span_x = hw * 0.68
    span_y = hh * 0.64
    pitch_x = (2.0 * span_x) / cols
    pitch_y = (2.0 * span_y) / rows
    r = max(0.085, min(pitch_x, pitch_y) * 0.35)
    bell_len = max(0.24, min(0.68, r * 1.55))
    root_z = lz + 0.04
    made = 0
    for row in range(rows):
        for col in range(cols):
            if made >= n:
                break
            nx = lx - span_x + pitch_x * (col + 0.5)
            ny = ly - span_y + pitch_y * (row + 0.5)
            objs.extend(hollow_nozzle(
                parts, glow, '%s.noz.%d' % (name, made),
                hull_mat, glow_mat, (nx, ny, root_z),
                radius=r, length=bell_len, detail=detail, facing='stern'))
            made += 1
    return objs


# ===========================================================================
# Beveled Thermal Radiators, Prow Keels & Wardship Batteries
# ===========================================================================

def radiator_panel(parts, name, mat, loc, size, detail=3):
    """Beveled flat thermal radiator slab with silver perimeter collector spars.

    Stays flat-reading (no noisy fins) while catching clean HDR bevel edges.
    """
    sx, sy, sz = size
    sx = max(sx, 0.16)
    sy = max(sy, 0.08)
    sz = max(sz, 0.28)
    objs = []
    bev = min(0.032, sx * 0.22, sy * 0.12, sz * 0.08)
    panel = kit.box(parts, name + '.radiator', kit.ROLE_HULL, loc,
                    (sx, sy, sz), mat, bevel=bev, segments=_segs(detail))
    if panel:
        objs.append(panel)
    if detail >= 2:
        lx, ly, lz = loc
        # Top and bottom silver collector manifold rails framing the flat slab
        rail_h = max(0.075, min(0.18, sy * 0.08))
        rail_w = sx + 0.04
        for tag, dy in (('top', sy * 0.5 - rail_h * 0.35),
                        ('bot', -(sy * 0.5 - rail_h * 0.35))):
            rail = kit.box(parts, '%s.rail.%s' % (name, tag), kit.ROLE_ARMOUR,
                           (lx, ly + dy, lz), (rail_w, rail_h, sz * 0.98),
                           mat, bevel=min(0.018, rail_h * 0.24),
                           segments=_segs(detail))
            if rail:
                objs.append(rail)
    if detail >= 3:
        # Fore & aft silver edge-frame endcaps
        lx, ly, lz = loc
        cap_l = max(0.075, min(0.22, sz * 0.04))
        for tag, dz in (('fwd', -sz * 0.5 + cap_l * 0.4),
                        ('aft', sz * 0.5 - cap_l * 0.4)):
            cap = kit.box(parts, '%s.cap.%s' % (name, tag), kit.ROLE_TRIM,
                          (lx, ly, lz + dz), (sx + 0.03, sy * 0.94, cap_l),
                          mat, bevel=0.012, segments=1)
            if cap:
                objs.append(cap)
    return objs


def prow_keel(parts, name, mat, loc, length, height, thick=0.18, detail=3):
    """Sculpted beveled ventral prow keel fin beneath the forward bow dome.

    Inspired by the strong forward keel blade in 09-congregation-further-shore-ship.png.
    ``loc`` is the upper-center attachment point buried into the ventral drum;
    the keel sweeps downward along -Y and forward toward -Z.
    """
    ln = max(length, 0.60)
    ht = max(height, 0.30)
    th = max(thick, 0.10)
    lx, ly, lz = loc
    objs = []

    # Swept beveled ventral fin blade (closed bmesh, tapered noseward & downward)
    bm = bmesh.new()
    top_hw = th * 0.52
    bot_hw = th * 0.26
    y_top = ly + 0.14  # buried cleanly into hull keel
    y_bot = ly - ht
    z_top_f = lz - ln * 0.52
    z_top_a = lz + ln * 0.48
    z_bot_f = lz - ln * 0.34
    z_bot_a = lz + ln * 0.18

    def _ring(y, hw, zf, za):
        be = min(0.05, (za - zf) * 0.12)
        return [
            bm.verts.new(_bl_local((lx, y, zf))),
            bm.verts.new(_bl_local((lx + hw, y, zf + be))),
            bm.verts.new(_bl_local((lx + hw, y, za - be))),
            bm.verts.new(_bl_local((lx, y, za))),
            bm.verts.new(_bl_local((lx - hw, y, za - be))),
            bm.verts.new(_bl_local((lx - hw, y, zf + be))),
        ]

    r_top = _ring(y_top, top_hw, z_top_f, z_top_a)
    r_mid = _ring((y_top + y_bot) * 0.5, (top_hw + bot_hw) * 0.55,
                  (z_top_f + z_bot_f) * 0.5, (z_top_a + z_bot_a) * 0.5)
    r_bot = _ring(y_bot, bot_hw, z_bot_f, z_bot_a)
    rings = [r_top, r_mid, r_bot]
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(6):
            k2 = (k + 1) % 6
            bm.faces.new((a[k], a[k2], b[k2], b[k]))
    bm.faces.new(r_top[::-1])
    bm.faces.new(r_bot)
    blade = _bm_finish(bm, name + '.keel-blade', kit.ROLE_HULL, mat, parts)
    if blade:
        objs.append(blade)

    if detail >= 2:
        # Silver structural leading-edge spine along the forward prow edge
        spine = kit.strut(parts, name + '.keel-spine', kit.ROLE_TRIM,
                          (lx, y_top - 0.04, z_top_f + 0.04),
                          (lx, y_bot + 0.02, z_bot_f + 0.02),
                          mat, max(0.032, th * 0.24),
                          vertices=8 if detail >= 3 else 6)
        if spine:
            objs.append(spine)
    if detail >= 3:
        # Silver armored flank rib bracing the keel root
        brace = kit.box(parts, name + '.keel-brace', kit.ROLE_ARMOUR,
                        (lx, ly - ht * 0.26, lz - ln * 0.05),
                        (th * 1.24, ht * 0.22, ln * 0.56),
                        mat, bevel=0.022, segments=2)
        if brace:
            objs.append(brace)
    return objs


def wardship_battery(parts, name, mat, loc, size=(0.64, 0.34, 0.86),
                     facing='port', detail=3):
    """Beveled defensive gun casemate with twin stub barrels below rib line."""
    sx, sy, sz = size
    lx, ly, lz = loc
    sign = 1.0 if facing == 'starboard' else -1.0
    objs = []
    casemate = kit.box(parts, name + '.casemate', kit.ROLE_HULL, loc,
                       (sx, sy, sz), mat,
                       bevel=min(0.045, sy * 0.18), segments=_segs(detail))
    if casemate:
        objs.append(casemate)
    if detail >= 2:
        # Armored silver brow shield + recessed gun port
        brow = kit.box(parts, name + '.brow', kit.ROLE_ARMOUR,
                       (lx + sign * sx * 0.14, ly + sy * 0.26, lz - sz * 0.06),
                       (sx * 0.92, sy * 0.36, sz * 0.88), mat,
                       bevel=0.024, segments=_segs(detail))
        if brow:
            objs.append(brow)
        # Twin forward-facing defensive barrels tucked below the rib line
        br_r = max(0.034, min(0.06, sy * 0.14))
        br_l = max(0.32, sz * 0.55)
        for bi, dx in enumerate((-sx * 0.16, sx * 0.16)):
            bx = lx + sign * sx * 0.18 + dx * 0.65
            by = ly - sy * 0.04
            barrel = kit.strut(parts, '%s.barrel.%d' % (name, bi),
                               kit.ROLE_TRIM,
                               (bx, by, lz - sz * 0.32),
                               (bx, by, lz - sz * 0.50 - br_l),
                               mat, br_r, vertices=8 if detail >= 3 else 6)
            if barrel:
                objs.append(barrel)
    return objs
