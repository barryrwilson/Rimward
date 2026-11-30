"""Independent surface language (Pass C): beveled commercial plates, welds,
ISO crates, racks, bulk container bays, gantry arches, and recessed cabins.

Bible §5.1 / VisualUpdatePlan lash-up: commercially available frames,
secondhand surplus modules, practical field repairs, neutral weathered grays
with occasional muted secondhand panels and one slate-blue owner accent.
Practical civilian machinery — never random junk.

Pass C craft upgrades:
- Multi-segment bevels (``segments=2`` at lod0, ``1`` at lod1) + weighted normals
- Authored linear ``Col`` pigments for weathered commercial gray, charcoal
  surplus panels, raw gunmetal steel straps/rails, dark iron hardware,
  smoked recessed bridge glazing, muted secondhand container tones, and the
  muted slate-blue owner accent (#9aa7b8)
- Recessed commercial cabin/bridge glazing with beveled brow hoods and
  structural mullions
- Beveled ISO containers with corner twist-lock castings and side ribs while
  strictly preserving ``HUMAN.crateS = 0.85``
- Overhead commercial gantry portal frames and multi-tier container bay helpers
  for frigate and freighter vertical volume

Size conventions:
    kit.box / plate_course / plate_grid / panel_lines / greeble_field
    / chamfer_block / taper_block / wedge / hull_loft   -> FULL extents
    kit.cyl / torus / strut                             -> real radius / depth
Absolute sf.* constants are NEVER multiplied by ship l, b or h.

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
"""
import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


# ---------------------------------------------------------------------------
# Independent Pass C weathered commercial pigment palette (sRGB -> linear Col)
# ---------------------------------------------------------------------------
HULL_GRAY_SRGB    = (0.435, 0.458, 0.482)  # neutral commercial gray (#6a7076)
HULL_LIGHT_SRGB   = (0.540, 0.562, 0.585)  # sun-bleached commercial fairing
CHARCOAL_SRGB     = (0.240, 0.260, 0.285)  # secondhand charcoal plate (#3a3f45)
STEEL_SRGB        = (0.350, 0.372, 0.398)  # structural gunmetal rails/gantries
DARK_IRON_SRGB    = (0.165, 0.178, 0.195)  # machined iron collars, bells, recesses
OWNER_SLATE_SRGB  = (0.550, 0.625, 0.715)  # muted slate-blue owner mark (#9aa7b8)
OWNER_TRIM_SRGB   = (0.415, 0.478, 0.555)  # deeper weathered slate trim
GLASS_SRGB        = (0.085, 0.115, 0.155)  # recessed smoked commercial bridge glass

# Muted secondhand commercial container / patch tones (practical, never neon)
CRATE_PALETTE_SRGB = (
    (0.285, 0.305, 0.328),  # weathered slate charcoal
    (0.455, 0.438, 0.398),  # faded cargo sand-gray
    (0.345, 0.375, 0.358),  # worn commercial olive-gray
    (0.425, 0.335, 0.302),  # aged oxide primer red-brown
    (0.395, 0.415, 0.438),  # neutral fleet gray
)

PATCH_PALETTE_SRGB = (
    (0.275, 0.295, 0.320),  # charcoal surplus patch
    (0.475, 0.465, 0.440),  # faded primer gray
    (0.385, 0.335, 0.312),  # weathered rust-oxide primer
    (0.345, 0.375, 0.390),  # old commercial slate
)


def _srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def paint_col(obj, srgb):
    """Write an authored linear 'Col' float-color attribute onto ``obj``.

    ``paint_parts_vc`` skips objects that already carry ``Col``, so authored
    commercial gray / steel / primer / slate-blue tones survive skinning while
    every object keeps a legal ``skin_role`` for the part probe.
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


def bev_box(parts, name, role, loc, size, mat, detail=3, bevel=0.028,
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
    """Smooth custom-segment torus mesh for nozzle lips and docking collars."""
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
                detail=3, col=STEEL_SRGB):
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


def hull_armor(parts, name, loc, size, mat, detail=3,
               col=CHARCOAL_SRGB, role=kit.ROLE_ARMOUR):
    """Beveled commercial bolt-on armor/hull plate catching specular light."""
    return bev_box(parts, name, role, loc, size, mat,
                   detail=detail, bevel=min(0.042, min(size) * 0.24),
                   col=col)


def _pick_col(palette, name):
    h = 0
    for ch in name:
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    return palette[h % len(palette)]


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


def _dir(facing):
    if isinstance(facing, tuple):
        return _unit(facing)
    return _FACE_DIR.get(facing, (0.0, 1.0, 0.0))


def _plate_size(size, facing):
    """Map (face_w, thickness, face_l) so thickness sits on the face normal."""
    fw, th, fl = size
    fw = max(fw, 0.20)
    fl = max(fl, 0.20)
    th = max(th, 0.08)
    d = _dir(facing)
    if facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
        return (th, fw, fl)
    if facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
        return (fw, fl, th)
    return (fw, th, fl)


def _plate_bolt_offsets(mapped, facing):
    mx, my, mz = mapped
    d = _dir(facing)
    if facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
        sign = 1.0 if (facing == 'starboard' or d[0] > 0.0) else -1.0
        return (
            (sign * mx * 0.35, my * 0.32, mz * 0.32),
            (sign * mx * 0.35, my * 0.32, -mz * 0.32),
            (sign * mx * 0.35, -my * 0.32, mz * 0.32),
            (sign * mx * 0.35, -my * 0.32, -mz * 0.32),
        )
    if facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
        sign = 1.0 if (facing == 'stern' or d[2] > 0.0) else -1.0
        return (
            (mx * 0.32, my * 0.32, sign * mz * 0.35),
            (mx * 0.32, -my * 0.32, sign * mz * 0.35),
            (-mx * 0.32, my * 0.32, sign * mz * 0.35),
            (-mx * 0.32, -my * 0.32, sign * mz * 0.35),
        )
    sign = 1.0 if (facing == 'up' or d[1] > 0.0) else -1.0
    return (
        (mx * 0.32, sign * my * 0.35, mz * 0.32),
        (mx * 0.32, sign * my * 0.35, -mz * 0.32),
        (-mx * 0.32, sign * my * 0.35, mz * 0.32),
        (-mx * 0.32, sign * my * 0.35, -mz * 0.32),
    )


def patch_plate(parts, name, mat, loc, size=None, facing='starboard',
                detail=3, col=None):
    """Beveled mismatched commercial repair plate with corner fasteners.

    FACING: the plate looks that way. ``loc`` is the plate centre.
    ``size`` is (face_w, thickness, face_l). Default is ``sf.PATCH_PLATE``.
    Detail: 0/1 = plate; 2+ = + beveled corner bolts.
    """
    if size is None:
        size = sf.PATCH_PLATE
    mapped = _plate_size(size, facing)
    plate_col = col if col is not None else _pick_col(PATCH_PALETTE_SRGB, name)
    objs = []
    body = bev_box(parts, name + '.patch-plate', kit.ROLE_ARMOUR, loc,
                   mapped, mat, detail=detail, bevel=0.020, col=plate_col)
    if body:
        objs.append(body)
    if detail < 2:
        return objs
    bolt = 0.08
    for i, off in enumerate(_plate_bolt_offsets(mapped, facing)):
        bloc = (loc[0] + off[0], loc[1] + off[1], loc[2] + off[2])
        cap = bev_box(parts, '%s.patch-bolt.%d' % (name, i), kit.ROLE_TRIM,
                      bloc, (bolt, bolt, bolt), mat, detail=min(detail, 2),
                      bevel=0.014, col=STEEL_SRGB)
        if cap:
            objs.append(cap)
    return objs


def field_weld(parts, name, mat, loc, length=None, axis='z', detail=3):
    """Beveled raised weld rib that joins two structural masses.

    Detail: 0/1 = bead; 2+ = + two stepped end anchor lugs.
    """
    if length is None:
        length = sf.WELD_BEAD[2]
    length = max(float(length), 0.24)
    t = max(sf.WELD_BEAD[0], 0.085)
    h = max(sf.WELD_BEAD[1], 0.085)
    if axis == 'x':
        size = (length, h, t)
    elif axis == 'y':
        size = (t, length, h)
    else:
        size = (t, h, length)
    objs = []
    bead = bev_box(parts, name + '.field-weld', kit.ROLE_TRIM, loc, size, mat,
                   detail=detail, bevel=0.016, col=STEEL_SRGB)
    if bead:
        objs.append(bead)
    if detail < 2:
        return objs
    step = {'x': (1.0, 0.0, 0.0), 'y': (0.0, 1.0, 0.0)}.get(
        axis, (0.0, 0.0, 1.0))
    lump = 0.11
    for i, sign in enumerate((-1.0, 1.0)):
        cap = bev_box(parts, '%s.field-weld.end.%d' % (name, i), kit.ROLE_TRIM,
                      _add(loc, step, sign * (length * 0.5 - 0.04)),
                      (lump, lump, lump), mat, detail=min(detail, 2),
                      bevel=0.016, col=DARK_IRON_SRGB)
        if cap:
            objs.append(cap)
    return objs


def strap_clamp(parts, name, mat, loc, span=None, axis='x', detail=3):
    """Beveled structural steel clamp strap joining two modules.

    Detail: 0/1 = strap; 2 = + bolted end pads; 3 = + centre tension turnbuckle.
    """
    if span is None:
        span = max(sf.STRAP_CLAMP[2], 0.42)
    span = max(float(span), 0.28)
    t = max(sf.STRAP_CLAMP[0], 0.09)
    h = max(sf.STRAP_CLAMP[1], 0.09)
    if axis == 'z':
        size = (t, h, span)
        step = (0.0, 0.0, 1.0)
        pad = (t + 0.07, h + 0.05, 0.14)
        lug = (t + 0.05, h + 0.04, 0.16)
    else:
        size = (span, h, t)
        step = (1.0, 0.0, 0.0)
        pad = (0.14, h + 0.05, t + 0.07)
        lug = (0.16, h + 0.04, t + 0.05)
    objs = []
    strap = bev_box(parts, name + '.strap-clamp', kit.ROLE_TRIM, loc,
                    size, mat, detail=detail, bevel=0.018, col=STEEL_SRGB)
    if strap:
        objs.append(strap)
    if detail < 2:
        return objs
    for i, sign in enumerate((-1.0, 1.0)):
        ploc = _add(loc, step, sign * (span * 0.5 - 0.04))
        cap = bev_box(parts, '%s.strap-pad.%d' % (name, i), kit.ROLE_HULL,
                      ploc, pad, mat, detail=detail, bevel=0.016,
                      col=DARK_IRON_SRGB)
        if cap:
            objs.append(cap)
    if detail >= 3:
        buckle = bev_box(parts, name + '.strap-buckle', kit.ROLE_HULL,
                         loc, lug, mat, detail=detail, bevel=0.016,
                         col=DARK_IRON_SRGB)
        if buckle:
            objs.append(buckle)
    return objs


def iso_crate(parts, name, mat, loc, detail=3, col=None):
    """One standardized ISO cargo cube. HUMAN.crateS = 0.85.

    Size is ALWAYS ``sf.CARGO_CRATE`` (0.85 cube). Never inflated.
    Detail: 0/1 = clean beveled/plain cube; 2 = + ISO corner twist-locks;
    3 = + side corrugation ribs catching specular rim light.
    """
    edge = sf.CARGO_CRATE[0]
    crate_col = col if col is not None else _pick_col(CRATE_PALETTE_SRGB, name)
    objs = []
    body = bev_box(parts, name + '.iso-crate', kit.ROLE_ARMOUR, loc,
                   (edge, edge, edge), mat,
                   detail=detail if detail >= 2 else 1,
                   bevel=0.032, col=crate_col)
    if body:
        objs.append(body)
    if detail < 2:
        return objs
    fit = 0.115
    half = edge * 0.5 - fit * 0.30
    for i, (dx, dy, dz) in enumerate((
            (-1, -1, -1), (-1, -1, 1), (-1, 1, -1), (-1, 1, 1),
            (1, -1, -1), (1, -1, 1), (1, 1, -1), (1, 1, 1))):
        floc = (loc[0] + dx * half, loc[1] + dy * half, loc[2] + dz * half)
        cap = kit.box(parts, '%s.iso-corner.%d' % (name, i), kit.ROLE_TRIM,
                      floc, (fit, fit, fit), mat,
                      bevel=0.014 if detail >= 3 else 0.0, segments=1)
        if cap:
            paint_col(cap, DARK_IRON_SRGB)
            objs.append(cap)
    if detail >= 3:
        # Subtle mid-height reinforcing belly band around the container
        band = kit.box(parts, name + '.iso-band', kit.ROLE_TRIM,
                       loc, (edge + 0.04, 0.11, edge + 0.04), mat,
                       bevel=0.014, segments=1)
        if band:
            paint_col(band, STEEL_SRGB)
            objs.append(band)
    return objs


def crate_rack(parts, name, mat, loc, length=None, count=None, detail=3,
               crate_detail=None):
    """THE G2 construct: beveled steel frame + N standardized 0.85 crates.

    FACING: runs along ship Z. ``loc`` is the pad centre.
    Default ``length`` is ``sf.CRATE_RACK_LEN`` (1.80) >= 1.65.
    Crates sit IN the side rails and pierce the floor pad so every crate
    shares voxels with the frame.
    """
    if length is None:
        length = sf.CRATE_RACK_LEN
    length = max(float(length), 0.90)
    crate = sf.CARGO_CRATE[0]
    if count is None:
        count = max(1, int(round(length / sf.CRATE_PITCH)))
    if detail >= 3:
        n = max(1, int(count))
    elif detail == 2:
        n = max(1, int(count) // 2)
    elif detail == 1:
        n = 1
    else:
        n = 0
    lx, ly, lz = loc
    rail_t = max(sf.RAIL_SECTION, 0.085)
    rail_h = max(sf.RACK_RAIL_H, 0.18)
    pad_t = max(sf.RACK_PAD_T, 0.10)
    end_t = 0.14
    # Rails sit inside the crate half-width so crates share voxels with rails.
    rail_x = crate * 0.50 - rail_t * 0.32
    pad_w = crate + 0.10
    objs = []
    pad = bev_box(parts, name + '.crate-rack.pad', kit.ROLE_HULL,
                  (lx, ly, lz), (pad_w, pad_t, length), mat,
                  detail=detail, bevel=0.020, col=DARK_IRON_SRGB)
    if pad:
        objs.append(pad)
    rail_y = ly + pad_t * 0.5 + rail_h * 0.35
    for side, sx in (('p', -rail_x), ('s', rail_x)):
        rail = bev_box(parts, '%s.crate-rack.rail.%s' % (name, side),
                       kit.ROLE_HULL, (lx + sx, rail_y, lz),
                       (rail_t, rail_h, length), mat,
                       detail=detail, bevel=0.016, col=STEEL_SRGB)
        if rail:
            objs.append(rail)
    end_h = pad_t + rail_h * 0.85
    end_y = ly + (end_h - pad_t) * 0.35
    for i, sign in enumerate((-1.0, 1.0)):
        end = bev_box(parts, '%s.crate-rack.end.%d' % (name, i),
                      kit.ROLE_HULL,
                      (lx, end_y, lz + sign * (length * 0.5 - end_t * 0.35)),
                      (pad_w + 0.04, end_h, end_t), mat,
                      detail=detail, bevel=0.020, col=STEEL_SRGB)
        if end:
            objs.append(end)
    if n < 1:
        return objs
    # Crate bottoms pierce the pad; sides sit in the rails.
    crate_y = ly + pad_t * 0.5 + crate * 0.5 - 0.06
    usable = max(length - end_t * 1.2, crate)
    if n == 1:
        zs = [lz]
    else:
        span = min(usable - crate, (n - 1) * sf.CRATE_PITCH)
        span = max(span, 0.0)
        z0 = lz - span * 0.5
        zs = [z0 + span * i / float(n - 1) for i in range(n)]
    cd = detail if crate_detail is None else crate_detail
    for i, cz in enumerate(zs):
        c_col = CRATE_PALETTE_SRGB[(i + len(name)) % len(CRATE_PALETTE_SRGB)]
        objs.extend(iso_crate(parts, '%s.rack-crate.%d' % (name, i), mat,
                              (lx, crate_y, cz), detail=cd, col=c_col))
    return objs


def bulk_container(parts, name, mat, loc, size, detail=3, col=None):
    """Standardized heavy commercial shipping container block (for Freighter/Frigate).

    Beveled container shell with dark-iron ISO corner frame rails and optional
    corrugation rib collars so large cargo stacks catch rich specular light
    without blowing the triangle budget.
    """
    sx, sy, sz = size
    c_col = col if col is not None else _pick_col(CRATE_PALETTE_SRGB, name)
    objs = []
    body = bev_box(parts, name + '.bulk-box', kit.ROLE_ARMOUR, loc,
                   (sx, sy, sz), mat, detail=detail,
                   bevel=min(0.08, min(sx, sy, sz) * 0.08), col=c_col)
    if body:
        objs.append(body)
    if detail < 2:
        return objs
    # End steel structural frame collars (front & back) catching rim light
    fr_d = min(0.28, sz * 0.14)
    for tag, sign in (('f', -1.0), ('a', 1.0)):
        fr = bev_box(parts, '%s.frame.%s' % (name, tag), kit.ROLE_HULL,
                     (loc[0], loc[1], loc[2] + sign * (sz * 0.5 - fr_d * 0.45)),
                     (sx + 0.10, sy + 0.10, fr_d), mat,
                     detail=min(detail, 2), bevel=0.025, col=DARK_IRON_SRGB)
        if fr:
            objs.append(fr)
    if detail >= 3 and sz >= 2.2:
        # Mid structural stiffening rib ring
        rib = bev_box(parts, name + '.rib', kit.ROLE_TRIM, loc,
                      (sx + 0.08, sy + 0.08, 0.22), mat,
                      detail=2, bevel=0.020, col=STEEL_SRGB)
        if rib:
            objs.append(rib)
    return objs


def gantry_arch(parts, name, mat, loc, width, height, depth=0.55,
                leg_t=0.42, beam_h=0.46, detail=3, col=STEEL_SRGB):
    """Commercial overhead cargo gantry portal frame spanning a container deck.

    ``loc`` is the bottom-centre of the arch (legs extend upward by ``height``,
    spanning ``±width * 0.5`` in X). Roots bury cleanly into the host deck.
    """
    lx, ly, lz = loc
    w = max(float(width), 1.20)
    h = max(float(height), 1.00)
    lt = max(float(leg_t), 0.16)
    bh = max(float(beam_h), 0.18)
    dp = max(float(depth), 0.20)
    objs = []
    # Port & starboard vertical portal legs
    for tag, sx in (('p', -1.0), ('s', 1.0)):
        leg = bev_box(parts, '%s.gantry.leg.%s' % (name, tag), kit.ROLE_HULL,
                      (lx + sx * (w * 0.5 - lt * 0.5), ly + h * 0.5, lz),
                      (lt, h, dp), mat, detail=detail,
                      bevel=min(0.036, lt * 0.18), col=col)
        if leg:
            objs.append(leg)
        if detail >= 2:
            # Stepped base gusset foot burying solidly into the deck
            foot = bev_box(parts, '%s.gantry.foot.%s' % (name, tag),
                           kit.ROLE_HULL,
                           (lx + sx * (w * 0.5 - lt * 0.5), ly + 0.18, lz),
                           (lt + 0.18, 0.44, dp + 0.22), mat,
                           detail=detail, bevel=0.024, col=DARK_IRON_SRGB)
            if foot:
                objs.append(foot)
    # Overhead transverse crane bridge girder
    top_y = ly + h - bh * 0.35
    beam = bev_box(parts, name + '.gantry.beam', kit.ROLE_HULL,
                   (lx, top_y, lz), (w + lt * 0.35, bh, dp + 0.08), mat,
                   detail=detail, bevel=min(0.038, bh * 0.18), col=col)
    if beam:
        objs.append(beam)
    if detail >= 2:
        # Upper trolley cap rail and corner knee gussets
        cap = bev_box(parts, name + '.gantry.cap', kit.ROLE_TRIM,
                      (lx, top_y + bh * 0.5 + 0.06, lz),
                      (w + lt * 0.10, 0.16, dp * 0.72), mat,
                      detail=detail, bevel=0.018, col=DARK_IRON_SRGB)
        if cap:
            objs.append(cap)
        for tag, sx in (('p', -1.0), ('s', 1.0)):
            knee = bev_box(parts, '%s.gantry.knee.%s' % (name, tag),
                           kit.ROLE_TRIM,
                           (lx + sx * (w * 0.5 - lt * 1.05),
                            top_y - bh * 0.55, lz),
                           (lt * 1.10, bh * 0.90, dp * 0.85), mat,
                           detail=min(detail, 2), bevel=0.020,
                           col=DARK_IRON_SRGB)
            if knee:
                objs.append(knee)
    return objs


def owner_module(parts, name, mat, loc, size=None, detail=3):
    """One secondhand bolted slate-blue module. The owner mark. ROLE_ACCENT.

    Default size is ``sf.OWNER_MODULE`` (0.92 x 0.74 x 1.80; Z >= 1.65).
    Detail: 0/1 = beveled box; 2 = + framed recessed hatch; 3 = + corner lugs,
    beveled trim band, recessed port & port patch plate.
    """
    if size is None:
        size = sf.OWNER_MODULE
    sx, sy, sz = size
    sz = max(sz, 0.90)
    sx = max(sx, 0.40)
    sy = max(sy, 0.36)
    objs = []
    body = bev_box(parts, name + '.owner-module', kit.ROLE_ACCENT, loc,
                   (sx, sy, sz), mat, detail=detail,
                   bevel=min(0.042, min(sx, sy) * 0.12), col=OWNER_SLATE_SRGB)
    if body:
        objs.append(body)
    if detail < 2:
        return objs
    door_w, door_h, recess = sf.TRANSFER_HATCH
    dh = min(door_h, sy * 0.70)
    dw = min(door_w, sz * 0.40)
    # Beveled dark-iron door frame framing the recessed hatch
    frame = bev_box(parts, name + '.owner-hatch.frame', kit.ROLE_HULL,
                    _add(loc, (1.0, 0.0, 0.0), sx * 0.5 - 0.01),
                    (recess + 0.04, dh + 0.08, dw + 0.08), mat,
                    detail=detail, bevel=0.014, col=DARK_IRON_SRGB)
    if frame:
        objs.append(frame)
    hatch = kit.box(parts, name + '.owner-hatch', kit.ROLE_RECESS,
                    _add(loc, (1.0, 0.0, 0.0), sx * 0.5 + 0.02),
                    (recess, dh, dw), mat)
    if hatch:
        paint_col(hatch, CHARCOAL_SRGB)
        objs.append(hatch)
    if detail < 3:
        return objs
    # Subtle roof collar trim & corner tie-down bolts
    crown = bev_box(parts, name + '.owner-crown', kit.ROLE_TRIM,
                    (loc[0], loc[1] + sy * 0.5 - 0.02, loc[2]),
                    (sx * 0.72, 0.08, sz * 0.78), mat,
                    detail=detail, bevel=0.016, col=OWNER_TRIM_SRGB)
    if crown:
        objs.append(crown)
    bolt = 0.09
    for i, (dx, dy, dz) in enumerate((
            (1, 1, 1), (1, 1, -1), (1, -1, 1), (1, -1, -1))):
        bloc = (loc[0] + dx * (sx * 0.5 - 0.04),
                loc[1] + dy * (sy * 0.5 - 0.04),
                loc[2] + dz * (sz * 0.5 - 0.06))
        cap = bev_box(parts, '%s.owner-bolt.%d' % (name, i), kit.ROLE_TRIM,
                      bloc, (bolt, bolt, bolt), mat, detail=2, bevel=0.012,
                      col=STEEL_SRGB)
        if cap:
            objs.append(cap)
    # Centre on the port face so 0.05 of the 0.10 plate sits inside the box.
    plate_loc = (loc[0] - sx * 0.5, loc[1] + sy * 0.08, loc[2])
    objs.extend(patch_plate(parts, name + '.owner', mat, plate_loc,
                            size=(0.36, 0.10, 0.44), facing='port',
                            detail=2))
    return objs


def cargo_net(parts, name, mat, loc, face=None, facing='up', detail=3):
    """Coarse beveled strap grid over a crate face.

    Members are ``sf.NET_MEMBER`` (>= 0.07) so no axis is a SUB-VOXEL island.
    Detail: 0/1 = two straps; 2 = four; 3 = six.
    """
    if face is None:
        face = (sf.CARGO_CRATE[0], sf.CARGO_CRATE[2])
    fw, fd = face
    fw = max(fw, 0.40)
    fd = max(fd, 0.40)
    t = max(sf.NET_MEMBER, 0.07)
    if detail >= 3:
        n = 3
    elif detail == 2:
        n = 2
    else:
        n = 1
    d = _dir(facing)
    objs = []
    if facing in ('up', 'down') or abs(d[1]) >= 0.7:
        for i in range(n):
            u = (i + 0.5) / float(n) - 0.5
            a = kit.box(parts, '%s.cargo-net.x.%d' % (name, i), kit.ROLE_TRIM,
                        (loc[0] + u * fw * 0.70, loc[1], loc[2]),
                        (t, t, fd * 0.92), mat,
                        bevel=0.010 if detail >= 3 else 0.0, segments=1)
            if a:
                paint_col(a, DARK_IRON_SRGB)
                objs.append(a)
            b = kit.box(parts, '%s.cargo-net.z.%d' % (name, i), kit.ROLE_TRIM,
                        (loc[0], loc[1], loc[2] + u * fd * 0.70),
                        (fw * 0.92, t, t), mat,
                        bevel=0.010 if detail >= 3 else 0.0, segments=1)
            if b:
                paint_col(b, DARK_IRON_SRGB)
                objs.append(b)
    elif facing in ('port', 'starboard') or abs(d[0]) >= 0.7:
        for i in range(n):
            u = (i + 0.5) / float(n) - 0.5
            a = kit.box(parts, '%s.cargo-net.y.%d' % (name, i), kit.ROLE_TRIM,
                        (loc[0], loc[1] + u * fw * 0.70, loc[2]),
                        (t, t, fd * 0.92), mat,
                        bevel=0.010 if detail >= 3 else 0.0, segments=1)
            if a:
                paint_col(a, DARK_IRON_SRGB)
                objs.append(a)
            b = kit.box(parts, '%s.cargo-net.z.%d' % (name, i), kit.ROLE_TRIM,
                        (loc[0], loc[1], loc[2] + u * fd * 0.70),
                        (t, fw * 0.92, t), mat,
                        bevel=0.010 if detail >= 3 else 0.0, segments=1)
            if b:
                paint_col(b, DARK_IRON_SRGB)
                objs.append(b)
    else:
        for i in range(n):
            u = (i + 0.5) / float(n) - 0.5
            a = kit.box(parts, '%s.cargo-net.x.%d' % (name, i), kit.ROLE_TRIM,
                        (loc[0] + u * fw * 0.70, loc[1], loc[2]),
                        (t, fd * 0.92, t), mat,
                        bevel=0.010 if detail >= 3 else 0.0, segments=1)
            if a:
                paint_col(a, DARK_IRON_SRGB)
                objs.append(a)
            b = kit.box(parts, '%s.cargo-net.y.%d' % (name, i), kit.ROLE_TRIM,
                        (loc[0], loc[1] + u * fd * 0.70, loc[2]),
                        (fw * 0.92, t, t), mat,
                        bevel=0.010 if detail >= 3 else 0.0, segments=1)
            if b:
                paint_col(b, DARK_IRON_SRGB)
                objs.append(b)
    return objs


def recessed_bridge_glass(parts, name, mat, loc, width, height, depth=0.14,
                          facing='nose', mullions=2, detail=3,
                          frame_col=DARK_IRON_SRGB):
    """Recessed smoked-glass commercial bridge/cabin window bay with brow & mullions.

    ``loc`` is the outer face centre of the window opening.
    """
    w = max(float(width), 0.30)
    h = max(float(height), 0.14)
    dp = max(float(depth), 0.08)
    d = _dir(facing)
    objs = []
    # Outer beveled surround brow/sill framing the recessed glazing
    brow_h = max(0.075, h * 0.28)
    sill_h = max(0.070, h * 0.24)
    if facing in ('nose', 'stern') or abs(d[2]) >= 0.7:
        sign = -1.0 if (facing == 'nose' or d[2] < 0.0) else 1.0
        # Recessed smoked glass pane slightly proud of the recess floor
        pane = kit.box(parts, name + '.glass', kit.ROLE_RECESS,
                       (loc[0], loc[1], loc[2] - sign * 0.01),
                       (w, h, dp), mat)
        if pane:
            paint_col(pane, GLASS_SRGB)
            objs.append(pane)
        if detail >= 2:
            # Top armored brow hood overhanging slightly in front of glass
            brow = bev_box(parts, name + '.brow', kit.ROLE_HULL,
                           (loc[0], loc[1] + h * 0.5 + brow_h * 0.35,
                            loc[2] + sign * 0.045),
                           (w + 0.14, brow_h, dp + 0.09), mat,
                           detail=detail, bevel=0.018, col=frame_col)
            if brow:
                objs.append(brow)
            sill = bev_box(parts, name + '.sill', kit.ROLE_HULL,
                           (loc[0], loc[1] - h * 0.5 - sill_h * 0.35,
                            loc[2] + sign * 0.025),
                           (w + 0.12, sill_h, dp + 0.06), mat,
                           detail=detail, bevel=0.016, col=frame_col)
            if sill:
                objs.append(sill)
            for tag, sx in (('p', -1.0), ('s', 1.0)):
                jamb = bev_box(parts, '%s.jamb.%s' % (name, tag),
                               kit.ROLE_HULL,
                               (loc[0] + sx * (w * 0.5 + 0.035), loc[1],
                                loc[2] + sign * 0.025),
                               (0.09, h + brow_h + sill_h * 0.5, dp + 0.06),
                               mat, detail=min(detail, 2), bevel=0.014,
                               col=frame_col)
                if jamb:
                    objs.append(jamb)
        if detail >= 3 and mullions > 0:
            for i in range(mullions):
                u = (i + 1.0) / float(mullions + 1.0) - 0.5
                mul = kit.box(parts, '%s.mullion.%d' % (name, i),
                              kit.ROLE_TRIM,
                              (loc[0] + u * w, loc[1], loc[2] + sign * 0.02),
                              (0.065, h + 0.04, dp + 0.04), mat)
                if mul:
                    paint_col(mul, STEEL_SRGB)
                    objs.append(mul)
    else:
        sign = 1.0 if (facing == 'starboard' or d[0] > 0.0) else -1.0
        pane = kit.box(parts, name + '.glass', kit.ROLE_RECESS,
                       (loc[0] - sign * 0.01, loc[1], loc[2]),
                       (dp, h, w), mat)
        if pane:
            paint_col(pane, GLASS_SRGB)
            objs.append(pane)
        if detail >= 2:
            brow = bev_box(parts, name + '.brow', kit.ROLE_HULL,
                           (loc[0] + sign * 0.04,
                            loc[1] + h * 0.5 + brow_h * 0.35, loc[2]),
                           (dp + 0.08, brow_h, w + 0.12), mat,
                           detail=detail, bevel=0.016, col=frame_col)
            if brow:
                objs.append(brow)
            sill = bev_box(parts, name + '.sill', kit.ROLE_HULL,
                           (loc[0] + sign * 0.02,
                            loc[1] - h * 0.5 - sill_h * 0.35, loc[2]),
                           (dp + 0.06, sill_h, w + 0.10), mat,
                           detail=detail, bevel=0.014, col=frame_col)
            if sill:
                objs.append(sill)
    return objs


def civilian_cabin(parts, name, mat, loc, detail=3, col=None):
    """Commercial bow cabin mass with beveled chamfers and recessed glazing.

    FACING: box axes follow ship axes; nose is -Z. ``loc`` is the cabin
    centre. Size is ``sf.CIVILIAN_CABIN`` (1.10 x 0.72 x 1.40).

    Detail: 0/1 = chamfered cabin mass; 2 = + recessed forward windshield &
    framed hatch; 3 = + recessed flank viewports, roof cowl & grab rail.
    """
    sx, sy, sz = sf.CIVILIAN_CABIN
    cab_col = col if col is not None else HULL_LIGHT_SRGB
    objs = []
    bev = 0.030 if detail >= 2 else 0.0
    body = kit.chamfer_block(parts, name + '.civilian-cabin', kit.ROLE_HULL,
                             loc, (sx, sy, sz), mat,
                             chamfer=min(sx, sy) * 0.18, bevel=bev)
    if body:
        paint_col(body, cab_col)
        objs.append(body)
    if detail < 2:
        return objs
    # Recessed smoked-glass forward commercial windshield with armored brow
    objs.extend(recessed_bridge_glass(
        parts, name + '.windshield', mat,
        (loc[0], loc[1] + 0.08, loc[2] - sz * 0.5 + 0.01),
        width=sx * 0.68, height=0.22, depth=0.12,
        facing='nose', mullions=1, detail=detail, frame_col=DARK_IRON_SRGB))
    # Framed recessed transfer hatch on starboard side
    door_w, door_h, recess = sf.TRANSFER_HATCH
    dh = min(door_h, sy * 0.72)
    dw = min(door_w, sz * 0.36)
    hframe = bev_box(parts, name + '.cabin-hatch.frame', kit.ROLE_HULL,
                     _add(loc, (1.0, 0.0, 0.0), sx * 0.5 - 0.01),
                     (recess + 0.04, dh + 0.07, dw + 0.07), mat,
                     detail=detail, bevel=0.014, col=DARK_IRON_SRGB)
    if hframe:
        objs.append(hframe)
    hatch = kit.box(parts, name + '.cabin-hatch', kit.ROLE_RECESS,
                    _add(loc, (1.0, 0.0, 0.0), sx * 0.5 + 0.015),
                    (recess, dh, dw), mat)
    if hatch:
        paint_col(hatch, CHARCOAL_SRGB)
        objs.append(hatch)
    if detail < 3:
        return objs
    # Recessed smoked-glass flank ports in dark steel frames
    port = sf.FLANK_PORT
    for side, sxn in (('p', -1.0), ('s', 1.0)):
        ploc = (loc[0] + sxn * (sx * 0.5 - 0.005), loc[1] + 0.06,
                loc[2] - sz * 0.22)
        pfr = bev_box(parts, '%s.cabin-port.fr.%s' % (name, side),
                      kit.ROLE_HULL,
                      (loc[0] + sxn * (sx * 0.5 - 0.015), loc[1] + 0.06,
                       loc[2] - sz * 0.22),
                      (port[0] + 0.04, port[1] + 0.06, port[2] + 0.06), mat,
                      detail=2, bevel=0.012, col=DARK_IRON_SRGB)
        if pfr:
            objs.append(pfr)
        pane = kit.box(parts, '%s.cabin-port.%s' % (name, side),
                       kit.ROLE_RECESS, ploc, port, mat)
        if pane:
            paint_col(pane, GLASS_SRGB)
            objs.append(pane)
    # Beveled commercial roof equipment/HVAC cowl
    cowl = bev_box(parts, name + '.cabin-cowl', kit.ROLE_ARMOUR,
                   (loc[0], loc[1] + sy * 0.5 + 0.02, loc[2] + sz * 0.14),
                   (sx * 0.58, 0.12, sz * 0.44), mat,
                   detail=detail, bevel=0.022, col=CHARCOAL_SRGB)
    if cowl:
        objs.append(cowl)
    # Grab rail bar (guaranteed >= 0.07 in max axis; posts tie into cabin)
    rail_t = max(sf.RAIL_SECTION, 0.065)
    rail_h = max(sf.GRAB_RAIL[1] * 0.45, 0.08)
    rail = bev_box(parts, name + '.cabin-rail', kit.ROLE_TRIM,
                   (loc[0] + sx * 0.5 + 0.03, loc[1] + 0.02, loc[2] + 0.12),
                   (rail_t, rail_h, sz * 0.48), mat,
                   detail=2, bevel=0.012, col=STEEL_SRGB)
    if rail:
        objs.append(rail)
    return objs


def zone_strap(parts, name, mat, loc, width=1.20, height=0.80, detail=3):
    """Beveled structural collar / strap between thrust zones.

    FACING: sits in the XY plane at ship Z = loc.z.
    Detail: 0/1 = four face straps; 2+ = + beveled corner clamp blocks.
    """
    w = max(float(width), 0.40)
    h = max(float(height), 0.32)
    depth = max(sf.ZONE_STRAP_T, 0.12)
    t = max(sf.RAIL_SECTION, 0.095)
    lx, ly, lz = loc
    objs = []
    faces = (
        ('top', (lx, ly + h * 0.5 - t * 0.5, lz), (w, t, depth)),
        ('bot', (lx, ly - h * 0.5 + t * 0.5, lz), (w, t, depth)),
        ('p', (lx - w * 0.5 + t * 0.5, ly, lz), (t, h, depth)),
        ('s', (lx + w * 0.5 - t * 0.5, ly, lz), (t, h, depth)),
    )
    for suffix, floc, fsize in faces:
        strap = bev_box(parts, '%s.zone-strap.%s' % (name, suffix),
                        kit.ROLE_TRIM, floc, fsize, mat,
                        detail=detail, bevel=0.018, col=STEEL_SRGB)
        if strap:
            objs.append(strap)
    if detail < 2:
        return objs
    block = 0.12
    for i, (dx, dy) in enumerate(((-1, -1), (-1, 1), (1, -1), (1, 1))):
        bloc = (lx + dx * (w * 0.5 - t * 0.55),
                ly + dy * (h * 0.5 - t * 0.55), lz)
        cap = bev_box(parts, '%s.zone-block.%d' % (name, i), kit.ROLE_HULL,
                      bloc, (block, block, depth + 0.04), mat,
                      detail=detail, bevel=0.018, col=DARK_IRON_SRGB)
        if cap:
            objs.append(cap)
    return objs
