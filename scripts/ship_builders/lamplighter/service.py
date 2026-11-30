"""Lamplighter surface language (Pass C): industrial trusses, gantries, cable
reels, articulated clamp arms, utility modules, cobalt bays, and crane arches.

Bible §4.10 / synthesis §G6: exposed frame, utility. Soot-dark industrial
frames, weathered utility-yellow pressurized modules & crane housings, brushed
gunmetal steel rails/hardware, vibrant recessed cobalt diagnostic bays, and
practical warm work lamps.

Pass C craft upgrades:
- Multi-segment bevels (``segments=2`` at lod0, ``1`` at lod1) + weighted normals
- Authored linear ``Col`` pigments for machined steel, dark iron, utility
  yellow, braided cable, and deep cobalt diagnostic bays (eliminating flat
  pastel-blue handrails and raw sharp boxes)
- Ribbed wound cable drums with steel flanges and mounting yokes
- Articulated yellow-and-steel clamp arms with rotary shoulders, cylindrical
  elbow knuckles, hydraulic pistons, and twin-prong mechanical gripper jaws
- Recessed cobalt diagnostic alcoves and overhead transverse crane bridges

Size conventions:
    kit.box / chamfer_block / taper_block / wedge / hull_loft -> FULL extents
    kit.cyl / torus / strut                                   -> real radius / depth
Absolute sf.* constants are NEVER multiplied by ship l, b, or h.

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
# Lamplighter Pass C industrial pigment palette (sRGB -> linear Col)
# ---------------------------------------------------------------------------
SOOT_SRGB        = (0.145, 0.135, 0.118)  # deep weathered soot-dark frame
DARK_STEEL_SRGB  = (0.215, 0.225, 0.238)  # dark machined structural iron
STEEL_SRGB       = (0.365, 0.382, 0.402)  # brushed gunmetal rails, lips, pistons
YELLOW_SRGB      = (0.855, 0.655, 0.225)  # weathered utility yellow (#d8a83a)
YELLOW_DARK_SRGB = (0.640, 0.468, 0.148)  # worn ochre / hazard trim
COBALT_BAY_SRGB  = (0.240, 0.560, 1.000)  # vibrant cobalt diagnostic alcove/screen
COBALT_TRIM_SRGB = (0.310, 0.545, 0.900)  # cobalt diagnostic hardware body
CABLE_SRGB       = (0.255, 0.222, 0.182)  # dark braided hawser / umbilical hose
WARM_AMBER_SRGB  = (1.000, 0.755, 0.380)  # practical warm floodlight / drive glow


def _srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def paint_col(obj, srgb):
    """Write an authored linear 'Col' float-color attribute onto ``obj``.

    ``paint_parts_vc`` skips objects that already carry ``Col``, so authored
    industrial steel / yellow / cobalt tones survive skinning while every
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


def bev_box(parts, name, role, loc, size, mat, detail=3, bevel=0.025,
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


def _bl_local(ship_xyz):
    x, y, z = ship_xyz
    return (x, -z, y)


def torus_mesh(parts, name, role, loc, major, minor, mat, rotation=(0, 0, 0),
               major_seg=18, minor_seg=6, col=None):
    """Smooth custom-segment torus mesh for lips, collars, and cable coils."""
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
    if col is not None:
        paint_col(obj, col)
    return obj


def seam_collar(parts, name, stations, z, mat, over=0.06, thick=0.14,
                detail=3, col=DARK_STEEL_SRGB):
    """Beveled chamfered structural rib collar around a loft zone seam."""
    hw, hh, yo, ch = sf.seam_ring(stations, z, over=over)
    b = min(0.028, thick * 0.24) if detail >= 2 else 0.0
    obj = kit.chamfer_block(
        parts, name, kit.ROLE_HULL, (0.0, yo, z),
        (hw * 2.0, hh * 2.0, thick), mat,
        chamfer=ch, bevel=b)
    if col is not None:
        paint_col(obj, col)
    return obj


def clad_panel(parts, name, loc, size, mat, detail=3,
               col=YELLOW_SRGB, role=kit.ROLE_ACCENT):
    """Beveled industrial cowling / armor plate catching specular highlights."""
    return bev_box(parts, name, role, loc, size, mat,
                   detail=detail, bevel=min(0.045, min(size) * 0.24),
                   col=col)


_FACE_DIR = {
    'nose': (0.0, 0.0, -1.0),
    'stern': (0.0, 0.0, 1.0),
    'port': (-1.0, 0.0, 0.0),
    'starboard': (1.0, 0.0, 0.0),
    'up': (0.0, 1.0, 0.0),
    'down': (0.0, -1.0, 0.0),
}


def _add(a, b, s=1.0):
    return (a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s)


def _unit(v):
    n = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if n < 1e-9:
        return (0.0, 0.0, 1.0)
    return (v[0] / n, v[1] / n, v[2] / n)


def _cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _dir(facing):
    if isinstance(facing, tuple):
        return _unit(facing)
    return _FACE_DIR.get(facing, (0.0, 0.0, -1.0))


def _perp(d, hint=None):
    if hint is not None:
        hx, hy, hz = hint
        dot = hx * d[0] + hy * d[1] + hz * d[2]
        return _unit((hx - dot * d[0], hy - dot * d[1], hz - dot * d[2]))
    if abs(d[1]) < 0.75:
        return (0.0, 1.0, 0.0)
    return (1.0, 0.0, 0.0)


def _rot_align_y_to(vec):
    """Euler angles rotating default cylinder (ship +Y) onto unit ``vec``."""
    vx, vy, vz = _unit(vec)
    # In Blender space: ship (x, y, z) -> bl (x, -z, y); default cyl is +Z_bl = +Y_ship
    bx, by, bz = vx, -vz, vy
    # Align +Z_bl to (bx, by, bz)
    if bz > 0.9999:
        return (0.0, 0.0, 0.0)
    if bz < -0.9999:
        return (math.pi, 0.0, 0.0)
    # Use spherical angles: tilt from +Z_bl, yaw around Z_bl
    tilt = math.acos(max(-1.0, min(1.0, bz)))
    # Rotation axis in XY_bl is (-by, bx, 0); convert via yaw-pitch
    yaw = math.atan2(by, bx) - math.pi * 0.5
    return (tilt, 0.0, yaw)


# ---------------------------------------------------------------------------
# Exposed-Frame Truss Bay
# ---------------------------------------------------------------------------

def truss_bay(parts, name, mat, loc, detail=3):
    """One exposed-frame industrial girder bay. Open, not a solid box.

    FACING: longerons run along ship Z. ``loc`` is the bay centre. Size is
    the absolute ``sf.TRUSS_CHORD`` / ``sf.TRUSS_BAY_LEN`` module — never
    scaled. Members use dark machined steel with bolted steel corner gussets
    so joints catch crisp specular highlights without pastel-blue clutter.

    Detail: 0 = four longerons; 1 = + end frames; 2 = + mid frame + corner
    gussets; 3 = + diagonal braces.
    """
    lx, ly, lz = loc
    hw = sf.TRUSS_CHORD * 0.50
    hh = sf.TRUSS_CHORD * 0.42
    hl = sf.TRUSS_BAY_LEN * 0.50
    r = max(sf.TRUSS_MEMBER, 0.055)
    v_seg = 8 if detail >= 3 else 6
    corners = ((-hw, -hh), (-hw, hh), (hw, -hh), (hw, hh))
    objs = []
    for i, (cx, cy) in enumerate(corners):
        beam = kit.strut(parts, '%s.truss-bay.long.%d' % (name, i),
                         kit.ROLE_HULL,
                         (lx + cx, ly + cy, lz - hl),
                         (lx + cx, ly + cy, lz + hl),
                         mat, r * 1.08, vertices=v_seg)
        if beam:
            paint_col(beam, DARK_STEEL_SRGB)
            objs.append(beam)
    if detail < 1:
        return objs
    frame_zs = [-hl, hl]
    if detail >= 2:
        frame_zs.append(0.0)
    for zi, dz in enumerate(frame_zs):
        zz = lz + dz
        pairs = (
            ((-hw, -hh), (hw, -hh)),
            ((-hw, hh), (hw, hh)),
            ((-hw, -hh), (-hw, hh)),
            ((hw, -hh), (hw, hh)),
        )
        for j, (a, b) in enumerate(pairs):
            bar = kit.strut(parts, '%s.truss-bay.frame.%d.%d' % (name, zi, j),
                            kit.ROLE_HULL,
                            (lx + a[0], ly + a[1], zz),
                            (lx + b[0], ly + b[1], zz),
                            mat, r, vertices=v_seg)
            if bar:
                paint_col(bar, DARK_STEEL_SRGB)
                objs.append(bar)
    if detail >= 2:
        # Bolted steel corner node collars at the end frames
        gus_s = max(r * 2.75, 0.14)
        for zi, dz in enumerate((-hl, hl)):
            zz = lz + dz
            for ci, (cx, cy) in enumerate(corners):
                gus = kit.box(parts, '%s.truss-bay.gus.%d.%d' % (name, zi, ci),
                              kit.ROLE_HULL, (lx + cx, ly + cy, zz),
                              (gus_s, gus_s, gus_s), mat,
                              bevel=0.018 if detail >= 3 else 0.0,
                              segments=1)
                if gus:
                    paint_col(gus, STEEL_SRGB)
                    objs.append(gus)
    if detail >= 3:
        for j, (a, b) in enumerate((((-hw, -hh), (hw, hh)),
                                    ((-hw, hh), (hw, -hh)))):
            brace = kit.strut(parts, '%s.truss-bay.brace.%d' % (name, j),
                              kit.ROLE_TRIM,
                              (lx + a[0], ly + a[1], lz),
                              (lx + b[0], ly + b[1], lz),
                              mat, r * 0.90, vertices=6)
            if brace:
                paint_col(brace, STEEL_SRGB)
                objs.append(brace)
    return objs


# ---------------------------------------------------------------------------
# Walkable Access Gantry
# ---------------------------------------------------------------------------

def gantry(parts, name, mat, loc, length=None, detail=3):
    """Walkable yellow access gantry with industrial steel safety rails.

    FACING: deck in the XZ plane, run along ship Z. ``loc`` is the deck
    centre. Default length is ``sf.GANTRY_PITCH``. Deck is beveled utility
    yellow flanked by dark-steel side stringers and gunmetal steel rails.

    Detail: 0/1 = deck mass; 2 = + curbs & top rail strips; 3 = + mid-rail
    & stanchion posts.
    """
    if length is None:
        length = sf.GANTRY_PITCH
    length = max(length, 0.40)
    width = sf.GANTRY_WIDTH
    deck_t = 0.085
    lx, ly, lz = loc
    objs = []
    deck = bev_box(parts, name + '.gantry-deck', kit.ROLE_ACCENT, loc,
                   (width, deck_t, length), mat, detail=detail,
                   bevel=0.016, col=YELLOW_SRGB)
    if deck:
        objs.append(deck)
    if detail < 2:
        return objs
    rail_h = sf.GRAB_RAIL[1]
    rail_t = max(sf.RAIL_SECTION, 0.052)
    y_rail = ly + deck_t * 0.5 + rail_h
    y_mid = ly + deck_t * 0.5 + rail_h * 0.52
    x_off = width * 0.5 - rail_t * 0.85
    for side, sx in (('p', -x_off), ('s', x_off)):
        # Dark-steel side curb stringer catching the deck edge
        curb = kit.box(parts, '%s.gantry-curb.%s' % (name, side),
                       kit.ROLE_HULL, (lx + sx, ly + deck_t * 0.15, lz),
                       (0.065, deck_t * 1.25, length), mat,
                       bevel=0.010 if detail >= 3 else 0.0, segments=1)
        if curb:
            paint_col(curb, DARK_STEEL_SRGB)
            objs.append(curb)
        strip = kit.box(parts, '%s.gantry-rail.%s' % (name, side),
                        kit.ROLE_TRIM, (lx + sx, y_rail, lz),
                        (rail_t, rail_t, length), mat)
        if strip:
            paint_col(strip, STEEL_SRGB)
            objs.append(strip)
        if detail >= 3:
            mid = kit.box(parts, '%s.gantry-mid.%s' % (name, side),
                          kit.ROLE_TRIM, (lx + sx, y_mid, lz),
                          (rail_t * 0.88, rail_t * 0.88, length), mat)
            if mid:
                paint_col(mid, DARK_STEEL_SRGB)
                objs.append(mid)
            n_post = max(2, int(round(length / 0.52)))
        else:
            # Always emit end stanchion posts at detail==2 so rails never float!
            n_post = 2
        for i in range(n_post):
            t = i / float(n_post - 1) if n_post > 1 else 0.5
            pz = lz - length * 0.5 + t * length
            post = kit.box(parts, '%s.gantry-post.%s.%d' % (name, side, i),
                           kit.ROLE_TRIM,
                           (lx + sx, ly + deck_t * 0.5 + rail_h * 0.5, pz),
                           (rail_t, rail_h, rail_t), mat)
            if post:
                paint_col(post, DARK_STEEL_SRGB)
                objs.append(post)
    return objs


# ---------------------------------------------------------------------------
# Armored Cable Run
# ---------------------------------------------------------------------------

def cable_run(parts, name, mat, loc, length=1.60, axis='z', detail=3):
    """Visible armored cable / umbilical bundle with steel conduit clamps.

    FACING: ``axis`` is 'x' / 'y' / 'z'. ``loc`` is the run centre.
    Detail: 0/1 = one hose; 2 = two hoses; 3 = three hoses + clamp collars.
    """
    length = max(length, 0.40)
    if detail >= 3:
        n = 3
    elif detail == 2:
        n = 2
    else:
        n = 1
    r = sf.CABLE_HOSE_R if detail >= 1 else 0.070
    r = max(r, 0.042)
    if axis == 'x':
        off = (0.0, 0.0, 1.0)
        rot = sf.CYL_ALONG_X
        step_dir = (1.0, 0.0, 0.0)
        clamp_sz = (0.08, r * 2.5, 0.11 * (n - 1) + r * 2.5)
    elif axis == 'y':
        off = (1.0, 0.0, 0.0)
        rot = sf.CYL_ALONG_Y
        step_dir = (0.0, 1.0, 0.0)
        clamp_sz = (0.11 * (n - 1) + r * 2.5, 0.08, r * 2.5)
    else:
        off = (0.0, 1.0, 0.0)
        rot = sf.CYL_ALONG_Z
        step_dir = (0.0, 0.0, 1.0)
        clamp_sz = (r * 2.5, 0.11 * (n - 1) + r * 2.5, 0.08)
    pitch = 0.11
    origin = _add(loc, off, -pitch * (n - 1) * 0.5)
    objs = []
    for i in range(n):
        cloc = _add(origin, off, pitch * i)
        hose = kit.cyl(parts, '%s.cable-run.%d' % (name, i), kit.ROLE_TRIM,
                       cloc, r, length, mat, rotation=rot,
                       vertices=8 if detail >= 3 else 6)
        if hose:
            paint_col(hose, CABLE_SRGB if i % 2 == 0 else DARK_STEEL_SRGB)
            objs.append(hose)
    if detail >= 3:
        n_cl = max(2, min(6, int(round(length / 0.65))))
        for ci in range(n_cl):
            t = (ci + 0.5) / float(n_cl) - 0.5
            cloc = _add(loc, step_dir, t * length * 0.85)
            cl = kit.box(parts, '%s.cable-clamp.%d' % (name, ci),
                         kit.ROLE_HULL, cloc, clamp_sz, mat,
                         bevel=0.010, segments=1)
            if cl:
                paint_col(cl, STEEL_SRGB)
                objs.append(cl)
    return objs


# ---------------------------------------------------------------------------
# Heavy Ribbed Cable Reel / Winch Drum
# ---------------------------------------------------------------------------

def cable_reel(parts, name, mat, loc, detail=3):
    """Heavy industrial cable drum with wound hawser ribs, flanges & yoke.

    FACING: axle along ship X. ``loc`` is the drum centre. Radius is
    ``sf.CABLE_DRUM_R``.

    Detail: 0/1 = drum mass; 2 = + heavy steel flanges & yellow side rims;
    3 = + wound cable coils, axle shaft & mounting yoke bracket.
    """
    r = sf.CABLE_DRUM_R
    w = sf.CABLE_DRUM_W
    v_seg = 16 if detail >= 3 else (12 if detail == 2 else 10)
    objs = []
    drum = kit.cyl(parts, name + '.cable-reel', kit.ROLE_HULL, loc,
                   r * 0.94, w, mat, rotation=sf.CYL_ALONG_X, vertices=v_seg)
    if drum:
        paint_col(drum, CABLE_SRGB)
        objs.append(drum)
    if detail >= 2:
        flange_r = r + 0.10
        flange_w = 0.085
        half = w * 0.5 - flange_w * 0.25
        for suffix, dx in (('.flange.p', -half), ('.flange.s', half)):
            floc = _add(loc, (1.0, 0.0, 0.0), dx)
            fl = kit.cyl(parts, name + suffix, kit.ROLE_HULL,
                         floc, flange_r, flange_w, mat,
                         rotation=sf.CYL_ALONG_X, vertices=v_seg)
            if fl:
                paint_col(fl, DARK_STEEL_SRGB)
                objs.append(fl)
            rim = torus_mesh(parts, name + suffix + '.rim', kit.ROLE_ACCENT,
                             floc, flange_r * 0.97, 0.036, mat,
                             rotation=sf.CYL_ALONG_X,
                             major_seg=v_seg, minor_seg=6,
                             col=YELLOW_DARK_SRGB)
            if rim:
                objs.append(rim)
    if detail >= 3:
        # Coiled hawser ribs wrapping the drum core (concept-art silhouette!)
        for ci, dx in enumerate((-w * 0.22, 0.0, w * 0.22)):
            coil = torus_mesh(parts, '%s.coil.%d' % (name, ci),
                              kit.ROLE_TRIM,
                              _add(loc, (1.0, 0.0, 0.0), dx),
                              r * 0.96, 0.042, mat,
                              rotation=sf.CYL_ALONG_X,
                              major_seg=14, minor_seg=5,
                              col=CABLE_SRGB)
            if coil:
                objs.append(coil)
        axle = kit.cyl(parts, name + '.reel-axle', kit.ROLE_TRIM, loc,
                       0.085, w + 0.22, mat,
                       rotation=sf.CYL_ALONG_X, vertices=10)
        if axle:
            paint_col(axle, STEEL_SRGB)
            objs.append(axle)
        # Side mounting yoke arms straddling the axle up toward the host hull
        yoke_x = w * 0.5 + 0.07
        for side, sx in (('p', -yoke_x), ('s', yoke_x)):
            arm = kit.box(parts, '%s.yoke.%s' % (name, side), kit.ROLE_HULL,
                          (loc[0] + sx, loc[1] + r * 0.42, loc[2]),
                          (0.08, r * 0.98, 0.16), mat,
                          bevel=0.015, segments=1)
            if arm:
                paint_col(arm, DARK_STEEL_SRGB)
                objs.append(arm)
    return objs


# ---------------------------------------------------------------------------
# Pressurized Utility Module (Weathered Utility-Yellow ISO Box)
# ---------------------------------------------------------------------------

def utility_module(parts, name, mat, loc, detail=3):
    """Beveled utility-yellow pressurized access module with dark-steel cage.

    FACING: box axes follow ship axes. ``loc`` is the module centre.
    Size is ``sf.UTILITY_BOX``. The hatch is ``sf.TRANSFER_HATCH`` on the
    starboard face framed by dark-steel bumpers and brushed steel grab rails.

    Detail: 0/1 = beveled box mass; 2 = + ISO frame bumpers, recessed hatch
    & cobalt status panel; 3 = + steel grab rails & roof lifting ribs.
    """
    sx, sy, sz = sf.UTILITY_BOX
    lx, ly, lz = loc
    objs = []
    body = bev_box(parts, name + '.utility-module', kit.ROLE_ACCENT, loc,
                   (sx, sy, sz), mat, detail=detail, bevel=0.045,
                   col=YELLOW_SRGB)
    if body:
        objs.append(body)
    if detail < 2:
        return objs
    # Dark-steel ISO top & bottom structural bumper frames
    for tag, dy in (('top', sy * 0.46), ('bot', -sy * 0.46)):
        frame = bev_box(parts, '%s.iso.%s' % (name, tag), kit.ROLE_HULL,
                        (lx, ly + dy, lz),
                        (sx + 0.05, 0.085, sz + 0.05), mat,
                        detail=detail, bevel=0.016, col=DARK_STEEL_SRGB)
        if frame:
            objs.append(frame)
    # Recessed airlock hatch on starboard flank framed by steel surround
    door_w, door_h, recess = sf.TRANSFER_HATCH
    surround = bev_box(parts, name + '.hatch-frame', kit.ROLE_HULL,
                       (lx + sx * 0.5 + 0.005, ly, lz),
                       (0.075, door_h + 0.08, door_w + 0.08), mat,
                       detail=detail, bevel=0.014, col=DARK_STEEL_SRGB)
    if surround:
        objs.append(surround)
    hatch = kit.box(parts, name + '.access-hatch', kit.ROLE_RECESS,
                    (lx + sx * 0.5 + 0.025, ly, lz),
                    (max(recess, 0.065), door_h, door_w), mat)
    if hatch:
        objs.append(hatch)
    # Cobalt diagnostic status strip on opposite port flank so both sides read
    diag = bev_box(parts, name + '.diag-strip', kit.ROLE_ARMOUR,
                   (lx - sx * 0.5 - 0.005, ly + sy * 0.10, lz),
                   (0.07, 0.16, sz * 0.48), mat, detail=detail,
                   bevel=0.012, col=COBALT_BAY_SRGB)
    if diag:
        objs.append(diag)
    if detail >= 3:
        rail_t = max(sf.RAIL_SECTION, 0.052)
        rail_h = sf.GRAB_RAIL[1]
        face_x = lx + sx * 0.5 + 0.055
        for side, dz in (('n', -door_w * 0.62), ('s', door_w * 0.62)):
            rail = kit.box(parts, '%s.module-rail.%s' % (name, side),
                           kit.ROLE_TRIM,
                           (face_x, ly, lz + dz),
                           (rail_t, rail_h, rail_t), mat)
            if rail:
                paint_col(rail, STEEL_SRGB)
                objs.append(rail)
        # Roof lifting lugs / structural ribs
        for li, dz in enumerate((-sz * 0.28, sz * 0.28)):
            lug = bev_box(parts, '%s.lug.%d' % (name, li), kit.ROLE_HULL,
                          (lx, ly + sy * 0.5 + 0.035, lz + dz),
                          (sx * 0.72, 0.08, 0.09), mat, detail=detail,
                          bevel=0.014, col=STEEL_SRGB)
            if lug:
                objs.append(lug)
    return objs


# ---------------------------------------------------------------------------
# Articulated Industrial Clamp Arm & Gate-Arm Fork (§G2)
# ---------------------------------------------------------------------------

def clamp_arm(parts, name, mat, loc, facing='nose', reach=None,
              kink=1.0, detail=3):
    """Articulated yellow-and-steel manipulator arm (shoulder / elbow / jaw).

    FACING: the reach direction (nose / stern / a unit tuple). ``loc`` is
    the shoulder root. Default ``reach`` is ``sf.CLAMP_REACH`` (2.40).
    Every structural link keeps radius >= 0.085 so the island probe retains
    one connected body.

    Pass C craft: rotary shoulder collar, heavy structural boom flanked by
    utility-yellow armor casings and steel hydraulic pistons, machined
    cylindrical elbow knuckle drum, and twin-prong opposing clamp jaws.

    Detail: 0 = structural boom + jaw mass; 1 = + shoulder turret;
    2 = articulated upper/lower booms + cylindrical elbow + split jaws;
    3 = + utility-yellow boom casings, hydraulic pistons & jaw pads.
    """
    if reach is None:
        reach = sf.CLAMP_REACH
    reach = max(float(reach), 0.80)
    d = _dir(facing)
    perp = _perp(d)
    side_v = _unit(_cross(d, perp))
    kink = 1.0 if kink >= 0.0 else -1.0
    # Gentle structural-rigidity thickness factor for long shipyard arms
    # (exact 1.0 for default/light/ace/cutter reach <= 2.40; hub stays compact).
    r_fac = min(2.35, max(1.0, math.sqrt(reach / sf.CLAMP_REACH)))
    j_fac = min(1.85, max(1.0, math.sqrt(reach / sf.CLAMP_REACH)))
    link_r = max(sf.CLAMP_LINK_R, 0.092) * r_fac
    v_seg = 10 if detail >= 3 else 8

    shoulder = loc
    elbow = _add(_add(loc, d, reach * 0.48), perp, kink * reach * 0.20)
    jaw = _add(loc, d, reach)
    objs = []

    if detail >= 1:
        joint = bev_box(parts, name + '.clamp-shoulder', kit.ROLE_HULL,
                        shoulder, (sf.CLAMP_JOINT * 1.25 * min(j_fac, 1.35),) * 3,
                        mat, detail=detail, bevel=0.032, col=DARK_STEEL_SRGB)
        if joint:
            objs.append(joint)
        if detail >= 2:
            tur = kit.cyl(parts, name + '.clamp-turret', kit.ROLE_ACCENT,
                          _add(shoulder, perp, kink * 0.06 * j_fac),
                          sf.CLAMP_JOINT * 0.72 * min(j_fac, 1.45),
                          sf.CLAMP_JOINT * 0.90 * min(j_fac, 1.45),
                          mat, rotation=_rot_align_y_to(side_v),
                          vertices=12)
            if tur:
                paint_col(tur, YELLOW_SRGB)
                objs.append(tur)

    if detail >= 2:
        # Machined cylindrical elbow knuckle drum + yellow cheek plates
        elb_r = sf.CLAMP_JOINT * 0.72 * j_fac
        elb_w = sf.CLAMP_JOINT * 1.15 * j_fac
        elbow_drum = kit.cyl(parts, name + '.clamp-elbow', kit.ROLE_HULL,
                             elbow, elb_r, elb_w, mat,
                             rotation=_rot_align_y_to(side_v),
                             vertices=12 if detail >= 3 else 8)
        if elbow_drum:
            paint_col(elbow_drum, STEEL_SRGB)
            objs.append(elbow_drum)
        elbow_cap = bev_box(parts, name + '.clamp-elbow.cap', kit.ROLE_ACCENT,
                            _add(elbow, perp, kink * 0.04 * j_fac),
                            (sf.CLAMP_JOINT * 1.08 * j_fac,) * 3, mat,
                            detail=detail, bevel=0.028 * j_fac,
                            col=YELLOW_SRGB)
        if elbow_cap:
            objs.append(elbow_cap)

        upper = kit.strut(parts, name + '.clamp-arm.upper', kit.ROLE_HULL,
                          shoulder, elbow, mat, link_r, vertices=v_seg)
        if upper:
            paint_col(upper, DARK_STEEL_SRGB)
            objs.append(upper)
        lower = kit.strut(parts, name + '.clamp-arm.lower', kit.ROLE_HULL,
                          elbow, jaw, mat, link_r * 0.95, vertices=v_seg)
        if lower:
            paint_col(lower, DARK_STEEL_SRGB)
            objs.append(lower)

        if detail >= 3:
            # Parallel weathered utility-yellow boom casing & steel hydraulic piston!
            sh_out = _add(shoulder, perp, kink * link_r * 1.15)
            el_out = _add(elbow, perp, kink * link_r * 1.15)
            up_case = kit.strut(parts, name + '.clamp-arm.up-case',
                                kit.ROLE_ACCENT,
                                _add(sh_out, _unit((el_out[0] - sh_out[0],
                                                    el_out[1] - sh_out[1],
                                                    el_out[2] - sh_out[2])),
                                     0.10),
                                el_out, mat, link_r * 0.78, vertices=8)
            if up_case:
                paint_col(up_case, YELLOW_SRGB)
                objs.append(up_case)

            # Steel hydraulic actuator piston on inner elbow bend
            pist_a = _add(_add(shoulder, _unit((elbow[0] - shoulder[0],
                                                elbow[1] - shoulder[1],
                                                elbow[2] - shoulder[2])),
                               reach * 0.24),
                          perp, -kink * link_r * 1.05)
            pist_b = _add(_add(elbow, _unit((jaw[0] - elbow[0],
                                             jaw[1] - elbow[1],
                                             jaw[2] - elbow[2])),
                               reach * 0.20),
                          perp, -kink * link_r * 1.05)
            pist = kit.strut(parts, name + '.clamp-arm.piston', kit.ROLE_TRIM,
                             pist_a, pist_b, mat, max(link_r * 0.62, 0.055),
                             vertices=8)
            if pist:
                paint_col(pist, STEEL_SRGB)
                objs.append(pist)

            # Yellow armored sleeve on lower boom
            lo_dir = _unit((jaw[0] - elbow[0], jaw[1] - elbow[1],
                            jaw[2] - elbow[2]))
            lo_a = _add(_add(elbow, lo_dir, reach * 0.08),
                        perp, kink * link_r * 1.05)
            lo_b = _add(_add(jaw, lo_dir, -reach * 0.10),
                        perp, kink * link_r * 1.05)
            lo_case = kit.strut(parts, name + '.clamp-arm.lo-case',
                                kit.ROLE_ACCENT, lo_a, lo_b, mat,
                                link_r * 0.72, vertices=8)
            if lo_case:
                paint_col(lo_case, YELLOW_SRGB)
                objs.append(lo_case)
    else:
        bar = kit.strut(parts, name + '.clamp-arm', kit.ROLE_HULL,
                        shoulder, jaw, mat, link_r, vertices=8)
        if bar:
            paint_col(bar, DARK_STEEL_SRGB)
            objs.append(bar)

    # Articulated wrist block + twin-prong mechanical clamp jaws
    jw, jh, jd = (sf.CLAMP_JAW[0] * j_fac, sf.CLAMP_JAW[1] * j_fac,
                  sf.CLAMP_JAW[2] * j_fac)
    wrist_loc = _add(jaw, d, jd * 0.08)
    wrist = bev_box(parts, name + '.clamp-jaw', kit.ROLE_ACCENT,
                    wrist_loc, (jw * 0.96, jh * 1.05, jd * 0.72), mat,
                    detail=detail, bevel=0.028 * j_fac, col=YELLOW_SRGB)
    if wrist:
        objs.append(wrist)
    if detail >= 2:
        prong_t = max(0.085, jh * 0.36)
        prong_len = jd * 0.78
        for i, sign in enumerate((-1.0, 1.0)):
            ploc = _add(_add(wrist_loc, d, jd * 0.42),
                        perp, sign * (jh * 0.44))
            prong = bev_box(parts, '%s.clamp-jaw.prong.%d' % (name, i),
                            kit.ROLE_HULL, ploc,
                            (jw * 0.76, prong_t, prong_len), mat,
                            detail=detail, bevel=0.016 * j_fac,
                            col=STEEL_SRGB)
            if prong:
                objs.append(prong)
    if detail >= 3:
        # Yellow outer knuckle guard pads gripping the jaw prongs
        for i, sign in enumerate((-1.0, 1.0)):
            pad = bev_box(parts, '%s.clamp-jaw.pad.%d' % (name, i),
                          kit.ROLE_ACCENT,
                          _add(_add(wrist_loc, d, jd * 0.25),
                               perp, sign * (jh * 0.62)),
                          (jw * 0.82, max(0.08, 0.08 * j_fac), jd * 0.46),
                          mat, detail=detail, bevel=0.014 * j_fac,
                          col=YELLOW_DARK_SRGB)
            if pad:
                objs.append(pad)
    return objs


def gate_fork(parts, name, mat, loc, facing='nose', reach=None,
              plane='lr', detail=3):
    """THE G2 construct: a PAIR of articulated industrial clamp_arms that fork.

    FACING: the pair reaches that way (usually nose, toward a gate ring).
    ``loc`` is the compact mounting root — never inflated (Wave 11).
    Grow the fork with ``reach`` (arm length).
    """
    if reach is None:
        reach = sf.CLAMP_REACH
    reach = max(float(reach), 0.80)
    d = _dir(facing)
    if plane == 'ud':
        out_a = (0.0, 1.0, 0.0)
        out_b = (0.0, -1.0, 0.0)
    else:
        out_a = (-1.0, 0.0, 0.0)
        out_b = (1.0, 0.0, 0.0)
    objs = []
    # Root stays compact on purpose (never inflate the hub).
    root = bev_box(parts, name + '.gate-fork.hub', kit.ROLE_HULL, loc,
                   (0.36, 0.30, 0.34), mat, detail=detail,
                   bevel=0.032, col=DARK_STEEL_SRGB)
    if root:
        objs.append(root)
    spread = 0.20
    mix = 0.40
    fa = _unit((d[0] + mix * out_a[0], d[1] + mix * out_a[1],
                d[2] + mix * out_a[2]))
    fb = _unit((d[0] + mix * out_b[0], d[1] + mix * out_b[1],
                d[2] + mix * out_b[2]))
    root_a = _add(loc, out_a, spread)
    root_b = _add(loc, out_b, spread)
    objs.extend(clamp_arm(parts, name + '.fork.a', mat, root_a,
                          facing=fa, reach=reach, kink=1.0, detail=detail))
    objs.extend(clamp_arm(parts, name + '.fork.b', mat, root_b,
                          facing=fb, reach=reach, kink=-1.0, detail=detail))
    return objs


# ---------------------------------------------------------------------------
# Pressure-Suit Access Handrail
# ---------------------------------------------------------------------------

def access_rail(parts, name, mat, loc, length=1.40, axis='z', detail=3):
    """Pressure-suit handrail run in brushed industrial steel (no baby blue!).

    FACING: ``axis`` is 'x' / 'z' (deck run) or 'y' (ladder). ``loc`` is
    the base centre (bottom of the posts).
    Detail: 0/1 = top bar; 2 = top bar + posts; 3 = + mid-bar & foot pads.
    """
    length = max(length, 0.40)
    rail_t = max(sf.RAIL_SECTION, 0.052)
    rail_h = sf.GRAB_RAIL[1]
    lx, ly, lz = loc
    objs = []
    if axis == 'x':
        strip_loc = (lx, ly + rail_h, lz)
        mid_loc = (lx, ly + rail_h * 0.52, lz)
        strip_size = (length, rail_t, rail_t)
    elif axis == 'y':
        strip_loc = (lx, ly, lz + rail_h)
        mid_loc = (lx, ly, lz + rail_h * 0.52)
        strip_size = (rail_t, length, rail_t)
    else:
        strip_loc = (lx, ly + rail_h, lz)
        mid_loc = (lx, ly + rail_h * 0.52, lz)
        strip_size = (rail_t, rail_t, length)
    strip = kit.box(parts, name + '.access-rail', kit.ROLE_TRIM,
                    strip_loc, strip_size, mat)
    if strip:
        paint_col(strip, STEEL_SRGB)
        objs.append(strip)
    if detail < 2:
        return objs
    if detail >= 3:
        mid = kit.box(parts, name + '.access-rail.mid', kit.ROLE_TRIM,
                      mid_loc,
                      tuple(s if s == length else s * 0.85 for s in strip_size),
                      mat)
        if mid:
            paint_col(mid, DARK_STEEL_SRGB)
            objs.append(mid)
    n_post = max(2, int(round(length / 0.55)))
    for i in range(n_post):
        t = i / float(n_post - 1) if n_post > 1 else 0.5
        if axis == 'x':
            px = lx - length * 0.5 + t * length
            ploc = (px, ly + rail_h * 0.5, lz)
            psize = (rail_t, rail_h, rail_t)
        elif axis == 'y':
            py = ly - length * 0.5 + t * length
            ploc = (lx, py, lz + rail_h * 0.5)
            psize = (rail_t, rail_t, rail_h)
        else:
            pz = lz - length * 0.5 + t * length
            ploc = (lx, ly + rail_h * 0.5, pz)
            psize = (rail_t, rail_h, rail_t)
        post = kit.box(parts, '%s.access-rail.post.%d' % (name, i),
                       kit.ROLE_TRIM, ploc, psize, mat)
        if post:
            paint_col(post, DARK_STEEL_SRGB)
            objs.append(post)
    return objs


# ---------------------------------------------------------------------------
# Recessed Open Cobalt Engineering Bay (Concept-Art Signature!)
# ---------------------------------------------------------------------------

def cobalt_bay(parts, glow, name, hull_mat, glow_mat, loc, size,
               facing='starboard', detail=3):
    """Recessed open diagnostic/engineering alcove with cobalt interior.

    Echoes the concept art's illuminated blue-lit work bays cut into the
    flanks: beveled soot-iron structural outer frame, weathered yellow brow
    hood, recessed vibrant cobalt-blue interior bulkhead & console ribs,
    vertical safety mullions, and an overhead recessed warm work-light strip.

    ``loc`` is the bay centre (seated so the back buries >= 0.12 into the hull).
    ``size`` is (depth_into_hull, height, length_along_Z) for port/starboard.
    """
    if detail < 1:
        return []
    dx, dy, dz = size
    lx, ly, lz = loc
    sgn = -1.0 if facing == 'port' else 1.0
    objs = []

    # Recessed vibrant cobalt interior backplane (buries into host hull)
    back_t = max(0.16, dx * 0.72)
    back_x = lx - sgn * (dx * 0.44 - back_t * 0.5)
    back = bev_box(parts, name + '.cobalt-back', kit.ROLE_ARMOUR,
                   (back_x, ly, lz), (back_t, dy * 0.86, dz * 0.90),
                   hull_mat, detail=detail, bevel=0.018, col=COBALT_BAY_SRGB)
    if back:
        objs.append(back)

    # Top yellow brow hood + bottom dark-steel sill projecting outboard
    frame_t = max(0.09, min(0.16, dy * 0.14))
    brow = bev_box(parts, name + '.bay-brow', kit.ROLE_ACCENT,
                   (lx, ly + dy * 0.5 - frame_t * 0.42, lz),
                   (dx, frame_t * 1.15, dz + 0.08), hull_mat,
                   detail=detail, bevel=0.022, col=YELLOW_SRGB)
    if brow:
        objs.append(brow)
    sill = bev_box(parts, name + '.bay-sill', kit.ROLE_HULL,
                   (lx, ly - dy * 0.5 + frame_t * 0.42, lz),
                   (dx, frame_t, dz + 0.08), hull_mat,
                   detail=detail, bevel=0.020, col=DARK_STEEL_SRGB)
    if sill:
        objs.append(sill)

    # Fore and aft structural side cheeks
    cheek_t = max(0.09, min(0.18, dz * 0.09))
    for tag, z_sgn in (('fwd', -1.0), ('aft', 1.0)):
        cheek = bev_box(parts, '%s.bay-cheek.%s' % (name, tag), kit.ROLE_HULL,
                        (lx, ly, lz + z_sgn * (dz * 0.5 - cheek_t * 0.35)),
                        (dx, dy, cheek_t), hull_mat, detail=detail,
                        bevel=0.018, col=DARK_STEEL_SRGB)
        if cheek:
            objs.append(cheek)

    if detail >= 2:
        # Interior diagnostic console bench + vertical steel bay mullions
        bench = bev_box(parts, name + '.bay-console', kit.ROLE_HULL,
                        (lx - sgn * dx * 0.14, ly - dy * 0.24, lz),
                        (dx * 0.55, dy * 0.22, dz * 0.78), hull_mat,
                        detail=detail, bevel=0.014, col=STEEL_SRGB)
        if bench:
            objs.append(bench)
        n_mul = 3 if detail >= 3 else 2
        for mi in range(n_mul):
            t = (mi + 1) / float(n_mul + 1) - 0.5
            mz = lz + t * dz * 0.88
            mul = kit.box(parts, '%s.bay-mullion.%d' % (name, mi),
                          kit.ROLE_HULL,
                          (lx + sgn * (dx * 0.36), ly, mz),
                          (0.075, dy * 0.88, 0.075), hull_mat,
                          bevel=0.010 if detail >= 3 else 0.0, segments=1)
            if mul:
                paint_col(mul, DARK_STEEL_SRGB)
                objs.append(mul)

    if detail >= 2 and glow is not None and glow_mat is not None:
        # Subtle recessed warm overhead inspection strip tucked under the brow
        strip_len = max(0.24, min(dz * 0.55, 2.20))
        lamp = kit.box(glow, name + '.bay-light', kit.ROLE_RECESS,
                       (lx + sgn * (dx * 0.06),
                        ly + dy * 0.5 - frame_t * 1.02, lz),
                       (0.075, 0.07, strip_len), glow_mat)
        if lamp:
            lamp['skin_role'] = 'glow'
            paint_col(lamp, WARM_AMBER_SRGB)
            objs.append(lamp)

    if detail >= 3:
        # Brushed-steel safety handrail across the lower bay sill
        rail = kit.box(parts, name + '.bay-rail', kit.ROLE_TRIM,
                       (lx + sgn * (dx * 0.44), ly - dy * 0.18, lz),
                       (0.06, 0.06, dz * 0.90), hull_mat)
        if rail:
            paint_col(rail, STEEL_SRGB)
            objs.append(rail)
    return objs


# ---------------------------------------------------------------------------
# Transverse Overhead Gantry Crane Bridge (Vertical Depth for Cutter/Frigate/Freighter)
# ---------------------------------------------------------------------------

def crane_bridge(parts, glow, name, hull_mat, glow_mat, loc, span_x, height,
                 depth=0.72, leg_w=0.28, detail=3):
    """Overhead industrial gantry crane arch with traveling yellow hoist trolley.

    ``loc`` is the BASE centre (legs extend upward by ``height`` and bury
    0.16 below ``loc[1]`` into the deck/chords so every foot stays connected).
    ``span_x`` is the full outside width across the two legs.
    """
    lx, ly, lz = loc
    half_x = max(span_x * 0.5, 0.60)
    h = max(height, 0.80)
    lw = max(leg_w, 0.16)
    d = max(depth, 0.36)
    objs = []

    top_y = ly + h
    leg_h = h + 0.24
    leg_cy = ly + h * 0.5 - 0.12

    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        leg_x = lx + side * (half_x - lw * 0.5)
        leg = bev_box(parts, '%s.crane.leg.%s' % (name, tag), kit.ROLE_HULL,
                      (leg_x, leg_cy, lz), (lw, leg_h, d * 0.65), hull_mat,
                      detail=detail, bevel=0.026, col=DARK_STEEL_SRGB)
        if leg:
            objs.append(leg)
        # Gusset foot pad burying cleanly into host
        foot = bev_box(parts, '%s.crane.foot.%s' % (name, tag), kit.ROLE_HULL,
                       (leg_x, ly + 0.04, lz),
                       (lw * 1.55, 0.28, d * 1.05), hull_mat,
                       detail=detail, bevel=0.022, col=STEEL_SRGB)
        if foot:
            objs.append(foot)
        if detail >= 2:
            # Diagonal knee brace from leg into upper beam
            k_a = (leg_x, ly + h * 0.52, lz)
            k_b = (lx + side * max(0.15, half_x - lw - h * 0.38),
                   top_y - lw * 0.35, lz)
            knee = kit.strut(parts, '%s.crane.knee.%s' % (name, tag),
                             kit.ROLE_HULL, k_a, k_b, hull_mat,
                             max(lw * 0.28, 0.06), vertices=6)
            if knee:
                paint_col(knee, DARK_STEEL_SRGB)
                objs.append(knee)

    # Overhead double-girder weathered utility-yellow crane bridge beam
    beam_h = max(0.24, min(0.56, h * 0.20))
    beam = bev_box(parts, name + '.crane.beam', kit.ROLE_ACCENT,
                   (lx, top_y, lz), (span_x + lw * 0.35, beam_h, d),
                   hull_mat, detail=detail, bevel=0.032, col=YELLOW_SRGB)
    if beam:
        objs.append(beam)

    if detail >= 2:
        # Steel crane trolley rail cap on top of beam + hoist trolley housing
        cap = bev_box(parts, name + '.crane.cap', kit.ROLE_HULL,
                      (lx, top_y + beam_h * 0.5 + 0.04, lz),
                      (span_x + lw * 0.15, 0.10, d * 0.55), hull_mat,
                      detail=detail, bevel=0.015, col=STEEL_SRGB)
        if cap:
            objs.append(cap)
        # Offset yellow-and-steel traveling hoist trolley (industrial asymmetry)
        tx = lx + span_x * 0.14
        trol_w = max(0.56, min(1.40, span_x * 0.16))
        trol_h = max(0.32, beam_h * 1.05)
        trol = bev_box(parts, name + '.crane.trolley', kit.ROLE_HULL,
                       (tx, top_y - beam_h * 0.42 - trol_h * 0.35, lz),
                       (trol_w, trol_h, d * 1.18), hull_mat,
                       detail=detail, bevel=0.028, col=DARK_STEEL_SRGB)
        if trol:
            objs.append(trol)
        if detail >= 3:
            # Trolley hoist drum + cobalt control box + downward work lamp
            drum = kit.cyl(parts, name + '.crane.hoist', kit.ROLE_TRIM,
                           (tx, top_y - beam_h * 0.5 - trol_h * 0.65, lz),
                           max(0.11, trol_h * 0.32), trol_w * 0.65,
                           hull_mat, rotation=sf.CYL_ALONG_X, vertices=10)
            if drum:
                paint_col(drum, STEEL_SRGB)
                objs.append(drum)
            ctrl = bev_box(parts, name + '.crane.ctrl', kit.ROLE_ARMOUR,
                           (tx, top_y + beam_h * 0.5 + 0.18, lz),
                           (trol_w * 0.55, 0.24, d * 0.62), hull_mat,
                           detail=detail, bevel=0.018, col=COBALT_TRIM_SRGB)
            if ctrl:
                objs.append(ctrl)
            if glow is not None and glow_mat is not None:
                gl = kit.box(glow, name + '.crane.lamp', kit.ROLE_RECESS,
                             (tx, top_y - beam_h * 0.5 - trol_h * 0.88, lz),
                             (0.12, 0.08, 0.14), glow_mat)
                if gl:
                    gl['skin_role'] = 'glow'
                    paint_col(gl, WARM_AMBER_SRGB)
                    objs.append(gl)
    return objs
