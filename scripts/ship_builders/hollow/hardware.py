"""Hollow Reach equipment (Pass C): hooded buried lanterns, stepped docking
collars, hollow baffled quiet drives with recessed mauve glow, beveled flat
radiators, passive arrays, armored sensor roots, soft fuel bladders, and
beveled shielded holds.

Bible §5.2: one dim buried command lantern, docking collar hidden behind a
shutter, quiet countable drive, flat radiators, passive sensor vanes, armored
mast roots, fuel bladders, and shielded holds.

Pass C craft upgrades:
- True closed-manifold hollow revolved stern thruster bells (``hollow_nozzle``)
  with stealth baffle shrouds, machined exit lips, deep dark interior throats,
  and recessed dim-mauve glowing cores cleanly visible from astern (NEVER
  occluded by solid cylinder caps!)
- Multi-segment bevels (``segments=2`` at lod0, ``1`` at lod1) + weighted normals
- Authored linear ``Col`` dusk-mauve / dark-metal / steel-trim pigments
- Smooth 20-segment revolved stepped docking collars with 6 radial lock dogs
- Hooded recessed vigil command lanterns (HUMAN.lampSize 0.10, dim mauve)
- Armored multi-tier sensor-root bastions with cable conduit ribs
- Quilted smooth cryogenic fuel bladders with tension harness straps
- Beveled shielded holds with corner bumpers, recessed transfer hatches, and
  mauve wrap bands

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
Emissive parts go in the glow list with skin_role 'glow' (dim mauve).
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import shroud as sh
from . import surface as sf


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


def _lens_scale(facing, radius, flat=0.40):
    d = _dir(facing)
    if abs(d[2]) >= abs(d[0]) and abs(d[2]) >= abs(d[1]):
        return (radius, radius, max(0.036, radius * flat))
    if abs(d[0]) >= abs(d[1]):
        return (max(0.036, radius * flat), radius, radius)
    return (radius, max(0.036, radius * flat), radius)


# ---------------------------------------------------------------------------
# Hooded Buried Command Lantern (HUMAN.lampSize 0.10)
# ---------------------------------------------------------------------------

def buried_lantern(parts, glow, name, hull_mat, glow_mat, loc,
                   facing='up', detail=3):
    """Dim recessed command lantern in a baffled vigil hood.

    FACING: the iris looks that way. ``loc`` is the well centre.
    Housing is ``sf.LAMP_HOUSING``. The iris is ``sf.BURIED_LANTERN``
    (HUMAN.lampSize 0.10) recessed behind protective side cheeks so the
    Hollow do not advertise their presence.
    Name includes ``buried-command-lantern``.

    Detail: 0 = nothing; 1 = armored well; 2 = + recessed glow iris;
    3 = + beveled vigil hood bezel.
    """
    if detail < 1:
        return []
    d = _dir(facing)
    u, v = sh.radial_axes(facing)
    objs = []

    hx, hy, hz = sf.LAMP_HOUSING
    well = sh.bev_box(parts, name + '.buried-command-lantern.well',
                      kit.ROLE_RECESS, loc, (hx, hy, hz), hull_mat,
                      detail=detail, bevel=0.018, col=sh.RECESS_DEEP_SRGB)
    if well:
        objs.append(well)
    if detail < 2:
        return objs

    # Recessed dim-mauve glow iris (exact HUMAN.lampSize 0.10)
    iris = kit.box(glow, name + '.buried-command-lantern', kit.ROLE_RECESS,
                   _add(loc, d, 0.025), sf.BURIED_LANTERN, glow_mat)
    if iris:
        objs.append(_glow_tag(iris))

    # Protective armored baffle cheeks framing the lantern well (detail 3)
    if detail >= 3:
        cheek_off = max(hx, hz) * 0.48
        for ci, sign in enumerate((-1.0, 1.0)):
            cloc = _add(_add(loc, u, sign * cheek_off), d, 0.030)
            if abs(d[1]) >= 0.7:
                csz = (0.068, 0.10, hz * 1.15)
            elif abs(d[2]) >= 0.7:
                csz = (0.068, hy * 1.15, 0.10)
            else:
                csz = (0.10, hy * 1.15, 0.068)
            cheek = sh.bev_box(parts, '%s.buried-command-lantern.hood.%d' % (name, ci),
                               kit.ROLE_TRIM, cloc, csz, hull_mat,
                               detail=detail, bevel=0.012, col=sh.TRIM_STEEL_SRGB)
            if cheek:
                objs.append(cheek)
    return objs


# ---------------------------------------------------------------------------
# Stepped Quiet Docking Collar (COLLAR_BORE = 0.62)
# ---------------------------------------------------------------------------

def docking_collar(parts, glow, name, hull_mat, glow_mat, loc,
                   facing='nose', detail=3):
    """Fleet-diameter quiet docking collar. Bore is sf.COLLAR_BORE = 0.62.

    FACING: the mating face (nose = -Z, down = ventral -Y, stern = +Z).
    ``loc`` is the mating-plane centre. Barrel buries >= 0.12 into the host.
    Hollow keeps the collar silent: zero slit glow.

    Detail: 0 = barrel; 1 = + bore disc; 2 = + stepped outer flange & machined
    seal lip; 3 = + 6 radial lock dogs.
    """
    _ = (glow, glow_mat)
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    bore = sf.COLLAR_BORE
    r_bar = bore + 0.14
    depth = 0.36
    v_seg = 20 if detail >= 3 else (14 if detail == 2 else 10)
    objs = []

    bar = kit.cyl(parts, name + '.collar.barrel', kit.ROLE_HULL,
                  _add(loc, d, -depth * 0.5 + 0.12),
                  r_bar, depth, hull_mat, rotation=rot, vertices=v_seg)
    if bar:
        sh.paint_col(bar, sh.HULL_DARK_SRGB)
        objs.append(bar)
    if detail >= 1:
        bd = kit.cyl(parts, name + '.collar.bore', kit.ROLE_RECESS,
                     _add(loc, d, 0.022), bore * 0.94, 0.072,
                     hull_mat, rotation=rot, vertices=v_seg)
        if bd:
            sh.paint_col(bd, sh.RECESS_DEEP_SRGB)
            objs.append(bd)
    if detail >= 2:
        flange = kit.cyl(parts, name + '.collar.flange', kit.ROLE_HULL,
                         _add(loc, d, -0.035), r_bar + 0.06, 0.10,
                         hull_mat, rotation=rot, vertices=v_seg)
        if flange:
            sh.paint_col(flange, sh.TRIM_STEEL_SRGB)
            objs.append(flange)
        lip = sh.torus_mesh(parts, name + '.collar.lip', kit.ROLE_TRIM,
                            _add(loc, d, 0.048), bore + 0.05,
                            max(sf.LIP_MINOR, 0.050), hull_mat,
                            rotation=rot, major_seg=v_seg, minor_seg=6,
                            col=sh.WRAP_LIGHT_SRGB)
        if lip:
            objs.append(lip)
    if detail >= 3:
        u, v = sh.radial_axes(facing)
        for k in range(6):
            ang = k * (math.pi / 3.0) + math.pi / 6.0
            ca, sa = math.cos(ang), math.sin(ang)
            off = (u[0] * ca + v[0] * sa,
                   u[1] * ca + v[1] * sa,
                   u[2] * ca + v[2] * sa)
            lc = _add(_add(loc, d, 0.015), off, bore + 0.12)
            dog = sh.bev_box(parts, '%s.collar.dog.%d' % (name, k),
                             kit.ROLE_TRIM, lc, (0.095, 0.095, 0.095),
                             hull_mat, detail=detail, bevel=0.015,
                             col=sh.TRIM_STEEL_SRGB if k % 2 == 0 else sh.HULL_MID_SRGB)
            if dog:
                objs.append(dog)
    return objs


# ---------------------------------------------------------------------------
# True Hollow Baffled Quiet Drive Bells & Countable Drive Face
# ---------------------------------------------------------------------------

def hollow_nozzle(parts, glow, name, hull_mat, glow_mat, loc, radius, length,
                  detail=3, facing='stern'):
    """Closed-manifold hollow baffled stern drive bell with recessed mauve core.

    ``loc`` is the forward mounting root buried inside the drive housing;
    the shrouded bell projects ``length`` along ``facing`` (stern +Z). The deep
    hollow interior chamber ensures the dim-mauve recessed exhaust core is
    clearly visible from astern and 3/4 stern views — NEVER occluded by a solid
    cylinder cap!
    """
    r = max(radius, 0.075)
    ln = max(length, 0.22)
    d = _dir(facing)
    rot = _cyl_rot(facing, d)
    verts = 20 if detail >= 3 else (14 if detail == 2 else (10 if detail == 1 else 8))
    objs = []

    # Hollow Reach nozzles have a quiet baffled stealth profile: stout root,
    # stepped thermal-baffle sleeve, clean slightly-beveled exit rim, and a
    # deep dark hollow throat housing a dim mauve glow core.
    r_root = r * 1.00
    r_mid = r * 1.08
    r_lip = r * 1.04
    wall_t = max(0.025, r * 0.18)
    r_in = min(r * 0.78, r_lip - wall_t)
    z_floor = ln * 0.30

    if detail >= 2:
        profile = [
            (r_root * 0.88, -0.10),
            (r_root,         0.00),
            (r_mid,          ln * 0.36),
            (r_mid * 0.96,   ln * 0.56),
            (r_lip * 1.02,   ln * 0.88),
            (r_lip * 0.96,   ln),
            (r_in + wall_t * 0.25, ln),
            (r_in,           ln * 0.88),
            (r_in * 0.80,    z_floor),
            (0.005,          z_floor - 0.02),
        ]
    else:
        profile = [
            (r_root,      -0.08),
            (r_lip,        ln),
            (r_in,         ln),
            (r_in * 0.80,  z_floor),
            (0.005,        z_floor - 0.02),
        ]
    bell = sh.revolved_axis(parts, name + '.bell', kit.ROLE_HULL, hull_mat,
                            loc, profile, verts, facing=facing,
                            cap_start=True, cap_end=False,
                            col=sh.HULL_DARK_SRGB)
    if bell:
        objs.append(bell)

    if detail >= 2:
        # Machined dusk-steel exit rim torus catching specular rim light
        lip_minor = max(0.028, min(0.062, r * 0.14))
        lip = sh.torus_mesh(parts, name + '.lip', kit.ROLE_TRIM,
                            _add(loc, d, ln - lip_minor * 0.15),
                            r_lip * 0.90, lip_minor, hull_mat, rotation=rot,
                            major_seg=verts, minor_seg=6 if detail >= 3 else 5,
                            col=sh.TRIM_STEEL_SRGB)
        if lip:
            objs.append(lip)
        if detail >= 3 and ln >= 0.24:
            # Baffle collar ring around mid-shroud
            band = kit.cyl(parts, name + '.baffle', kit.ROLE_ARMOUR,
                           _add(loc, d, ln * 0.38), r_mid * 1.07,
                           max(0.068, ln * 0.20), hull_mat,
                           rotation=rot, vertices=verts)
            if band:
                sh.paint_col(band, sh.WRAP_MAUVE_SRGB)
                objs.append(band)

    # Recessed dim-mauve glowing exhaust core cleanly visible inside hollow mouth
    core_r = max(0.056, r_in * 0.92)
    core_z = ln * 0.74 if detail >= 2 else ln * 0.78
    if detail >= 3:
        core = kit.sphere(glow, name + '.core', kit.ROLE_RECESS,
                          _add(loc, d, core_z),
                          _lens_scale(facing, core_r, flat=0.40),
                          glow_mat, segments=10)
    else:
        core = kit.cyl(glow, name + '.core', kit.ROLE_RECESS,
                       _add(loc, d, core_z), core_r, 0.065,
                       glow_mat, rotation=rot,
                       vertices=10 if detail >= 1 else 8)
    if core:
        objs.append(_glow_tag(core))
    return objs


def drive_face(parts, glow, name, hull_mat, glow_mat, loc, half_w, half_h,
               nozzles=4, depth=0.50, detail=3):
    """Countable hollow baffled nozzle group 2/4/6/8 on a sealed housing.

    FACING: nozzles look stern (+Z). ``loc`` is the transom plane. Housing
    buries forward into the stern loft and frames true hollow glowing bells
    with beveled thermal baffle hoods.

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
    hz = lz - depth * 0.5 + 0.12

    hous = sh.chamfer_bev(parts, name + '.drive-face.housing', kit.ROLE_HULL,
                          (lx, ly, hz), (hw * 2.0, hh * 2.0, depth),
                          hull_mat, chamfer=min(hw, hh) * 0.22,
                          detail=detail, bevel=min(0.036, depth * 0.08),
                          col=sh.HULL_DARK_SRGB)
    if hous:
        objs.append(hous)

    face_z = lz + 0.12
    # Deep dark recessed engine bay transom plate behind the bells
    if detail >= 2:
        recess = sh.bev_box(parts, name + '.drive-face.recess',
                            kit.ROLE_RECESS,
                            (lx, ly, face_z - 0.02),
                            (hw * 1.72, hh * 1.66, 0.08), hull_mat,
                            detail=detail, bevel=0.012,
                            col=sh.RECESS_DEEP_SRGB)
        if recess:
            objs.append(recess)

    span_x = hw * 0.72
    span_y = hh * 0.70
    pitch_x = (2.0 * span_x) / cols
    pitch_y = (2.0 * span_y) / rows
    r = max(0.075, min(pitch_x, pitch_y) * 0.36)
    bell_len = max(0.22, min(depth * 0.62, r * 1.85))
    bell_root_z = face_z - 0.06

    made = 0
    for row in range(rows):
        for col_i in range(cols):
            if made >= n:
                break
            nx = lx - span_x + pitch_x * (col_i + 0.5)
            ny = ly - span_y + pitch_y * (row + 0.5)
            objs.extend(hollow_nozzle(parts, glow, '%s.nozzle.%d' % (name, made),
                                      hull_mat, glow_mat,
                                      (nx, ny, bell_root_z), r, bell_len,
                                      detail=detail, facing='stern'))
            made += 1

    # Upper & lower stealth thermal-baffle cowl hoods framing the nozzle bank
    if detail >= 2:
        hood_d = min(bell_len * 0.85, 0.34)
        hood_t = max(0.075, hh * 0.16)
        for sign, tag in ((1.0, 'top'), (-1.0, 'bot')):
            hood = sh.bev_box(parts, '%s.baffle.%s' % (name, tag),
                              kit.ROLE_ARMOUR,
                              (lx, ly + sign * (hh * 0.90), face_z + hood_d * 0.32),
                              (hw * 1.78, hood_t, hood_d), hull_mat,
                              detail=detail, bevel=0.020,
                              col=sh.WRAP_MAUVE_SRGB)
            if hood:
                objs.append(hood)
    return objs


# ---------------------------------------------------------------------------
# Flat Thermal Radiator Slab (§G3 — flat, no fins, beveled frame + root clamp)
# ---------------------------------------------------------------------------

def radiator_panel(parts, name, mat, loc, size, detail=3):
    """FLAT thermal slab with Pass C bevels and armored root edge trim.

    No fins, no greeble, no window clutter (§G3). Thickness clamped >= 0.08.
    Detail: 0/1 = flat slab; 2 = + beveled edge frame rails; 3 = + heat-pipe
    header manifold at the inboard edge.
    """
    sx, sy, sz = size
    sx = max(sx, 0.20)
    sy = max(sy, 0.08)
    sz = max(sz, 0.28)
    objs = []
    panel = sh.bev_box(parts, name + '.radiator', kit.ROLE_HULL, loc,
                       (sx, sy, sz), mat, detail=detail,
                       bevel=min(0.024, min(sx, sy, sz) * 0.22),
                       col=sh.HULL_DARK_SRGB)
    if panel:
        objs.append(panel)
    if detail < 2:
        return objs

    # Subtle beveled perimeter structural frame rails (keeps silhouette flat!)
    # Determine thin axis so frame rails wrap the broad face edges cleanly.
    if sy <= sx and sy <= sz:
        # Horizontal wing slab (thin in Y): fore/aft edge beams
        rail_t = max(0.075, sy * 1.32)
        rail_z = max(0.10, min(0.28, sz * 0.075))
        for ri, sign in enumerate((-1.0, 1.0)):
            r = sh.bev_box(parts, '%s.radiator.edge.%d' % (name, ri),
                           kit.ROLE_TRIM,
                           (loc[0], loc[1], loc[2] + sign * (sz * 0.5 - rail_z * 0.45)),
                           (sx * 0.98, rail_t, rail_z), mat, detail=detail,
                           bevel=0.018, col=sh.TRIM_STEEL_SRGB)
            if r:
                objs.append(r)
        if detail >= 3:
            # Mid flat collector bus bar (no protruding fins)
            bus = sh.bev_box(parts, name + '.radiator.bus', kit.ROLE_ARMOUR,
                             loc, (sx * 0.92, sy + 0.036, max(0.14, sz * 0.08)),
                             mat, detail=detail, bevel=0.014,
                             col=sh.WRAP_MAUVE_SRGB)
            if bus:
                objs.append(bus)
    else:
        # Vertical fin-slab (thin in X): top/bottom edge beams
        rail_t = max(0.075, sx * 1.32)
        rail_y = max(0.10, min(0.24, sy * 0.09))
        for ri, sign in enumerate((-1.0, 1.0)):
            r = sh.bev_box(parts, '%s.radiator.edge.%d' % (name, ri),
                           kit.ROLE_TRIM,
                           (loc[0], loc[1] + sign * (sy * 0.5 - rail_y * 0.45), loc[2]),
                           (rail_t, rail_y, sz * 0.98), mat, detail=detail,
                           bevel=0.018, col=sh.TRIM_STEEL_SRGB)
            if r:
                objs.append(r)
        if detail >= 3:
            bus = sh.bev_box(parts, name + '.radiator.bus', kit.ROLE_ARMOUR,
                             loc, (sx + 0.036, max(0.14, sy * 0.09), sz * 0.92),
                             mat, detail=detail, bevel=0.014,
                             col=sh.WRAP_MAUVE_SRGB)
            if bus:
                objs.append(bus)
    return objs


# ---------------------------------------------------------------------------
# Passive Sensor Array (absolute vane size; grow COUNT with class)
# ---------------------------------------------------------------------------

def passive_array(parts, name, mat, loc, count=4, axis='z', detail=3):
    """Repeated beveled passive sensor vanes on a shielded conduit rail.

    Absolute vane size (``sf.PASSIVE_VANE``). Pitch 0.22 — grow COUNT on
    bigger ships, never vane size.

    Detail: 3 = ``count`` beveled vanes + end caps; 2 = half; 1 = 1 vane;
    0 = conduit bar only.
    """
    vx, vy, vz = sf.PASSIVE_VANE
    vx = max(vx, 0.08)
    vy = max(vy, 0.16)
    vz = max(vz, 0.10)
    if detail >= 3:
        n = max(1, int(count))
    elif detail == 2:
        n = max(1, int(count) // 2)
    elif detail == 1:
        n = 1
    else:
        n = 0
    step = _AXIS_DIR.get(axis, (0.0, 0.0, 1.0))
    pitch = 0.22
    run = max(pitch * max(n, int(count)) + 0.18, 0.40)
    objs = []

    bar_sz = (0.14 if axis == 'z' else run,
              0.11,
              run if axis == 'z' else 0.14)
    bar = sh.bev_box(parts, name + '.passive-array.bar', kit.ROLE_HULL, loc,
                     bar_sz, mat, detail=detail, bevel=0.018,
                     col=sh.HULL_DARK_SRGB)
    if bar:
        objs.append(bar)
    if n < 1:
        return objs

    origin = _add(loc, step, -pitch * (n - 1) * 0.5)
    for i in range(n):
        vloc = _add(origin, step, pitch * i)
        vloc = (vloc[0], vloc[1] + vy * 0.26, vloc[2])
        vcol = sh.WRAP_LIGHT_SRGB if (i % 2 == 0) else sh.TRIM_STEEL_SRGB
        vane = sh.bev_box(parts, '%s.passive-vane.%d' % (name, i),
                          kit.ROLE_TRIM, vloc, (vx, vy, vz), mat,
                          detail=detail, bevel=0.014, col=vcol)
        if vane:
            objs.append(vane)

    if detail >= 3:
        cap_sz = (0.18, 0.14, 0.10) if axis == 'z' else (0.10, 0.14, 0.18)
        for ci, sign in enumerate((-1.0, 1.0)):
            cap = sh.bev_box(parts, '%s.passive-array.cap.%d' % (name, ci),
                             kit.ROLE_ARMOUR,
                             _add(loc, step, sign * (run * 0.5 - 0.04)),
                             cap_sz, mat, detail=detail, bevel=0.014,
                             col=sh.WRAP_MAUVE_SRGB)
            if cap:
                objs.append(cap)
    return objs


# ---------------------------------------------------------------------------
# Armored Sensor Root (bastion pedestal for listening masts)
# ---------------------------------------------------------------------------

def sensor_root(parts, name, mat, loc, detail=3):
    """Armored multi-tier root housing for a listening mast.

    Size is ``sf.SENSOR_ROOT`` (0.40, 0.32, 0.40). Stepped beveled shroud
    pedestal with machined mast collar and cable-baffle cheek ribs.

    Detail: 0/1 = beveled root block; 2 = + machined mast collar;
    3 = + stepped upper armor cap & flanking buttress ribs.
    """
    sx, sy, sz = sf.SENSOR_ROOT
    objs = []
    body = sh.chamfer_bev(parts, name + '.sensor-root', kit.ROLE_ARMOUR,
                          loc, (sx, sy, sz), mat,
                          chamfer=min(sx, sy) * 0.20, detail=detail,
                          bevel=0.024, col=sh.WRAP_MAUVE_SRGB)
    if body:
        objs.append(body)
    if detail < 2:
        return objs

    ring = kit.cyl(parts, name + '.sensor-root.collar', kit.ROLE_TRIM,
                   (loc[0], loc[1] + sy * 0.36, loc[2]),
                   max(sf.MAST_RADIUS + 0.06, 0.14), 0.13, mat,
                   rotation=sf.CYL_ALONG_Y, vertices=14 if detail >= 3 else 10)
    if ring:
        sh.paint_col(ring, sh.TRIM_STEEL_SRGB)
        objs.append(ring)
    if detail < 3:
        return objs

    # Upper armored collar plinth + twin side buttresses
    plinth = sh.bev_box(parts, name + '.sensor-root.plinth', kit.ROLE_HULL,
                        (loc[0], loc[1] + sy * 0.22, loc[2]),
                        (sx * 0.78, sy * 0.42, sz * 0.78), mat,
                        detail=detail, bevel=0.018, col=sh.HULL_DARK_SRGB)
    if plinth:
        objs.append(plinth)
    for si, sign in enumerate((-1.0, 1.0)):
        butt = sh.bev_box(parts, '%s.sensor-root.rib.%d' % (name, si),
                          kit.ROLE_TRIM,
                          (loc[0] + sign * (sx * 0.44), loc[1] - sy * 0.04, loc[2]),
                          (0.085, sy * 0.76, sz * 0.56), mat,
                          detail=detail, bevel=0.014, col=sh.TRIM_STEEL_SRGB)
        if butt:
            objs.append(butt)
    return objs


# ---------------------------------------------------------------------------
# Quilted Cryogenic Fuel Bladder (absolute module size; freighter keel)
# ---------------------------------------------------------------------------

def fuel_bladder(parts, name, mat, loc, detail=3):
    """Smooth pillowed cryogenic provision bladder with containment straps.

    Size is ``sf.FUEL_BLADDER`` (0.96, 0.72, 1.20). Smooth revolved elliptical
    pressure vessel rather than a sharp crate, cinched by steel bands.

    Detail: 0/1 = soft tank body; 2 = + two cinch bands; 3 = + end dome caps.
    """
    sx, sy, sz = sf.FUEL_BLADDER
    objs = []
    if detail >= 2:
        # Smooth rounded-pill tank via chamfer_bev with generous chamfer + bevel
        body = sh.chamfer_bev(parts, name + '.fuel-bladder', kit.ROLE_ARMOUR,
                              loc, (sx, sy, sz), mat,
                              chamfer=min(sx, sy) * 0.40, detail=detail,
                              bevel=0.048, col=sh.BLADDER_SRGB)
    else:
        body = kit.chamfer_block(parts, name + '.fuel-bladder', kit.ROLE_ARMOUR,
                                 loc, (sx, sy, sz), mat,
                                 chamfer=min(sx, sy) * 0.36)
        if body:
            sh.paint_col(body, sh.BLADDER_SRGB)
    if body:
        objs.append(body)
    if detail < 2:
        return objs

    t = max(sf.WRAP_STRAP_T, 0.10)
    for i, u in enumerate((-0.24, 0.24)):
        band = sh.chamfer_bev(parts, '%s.fuel-bladder.band.%d' % (name, i),
                              kit.ROLE_TRIM,
                              (loc[0], loc[1], loc[2] + sz * u),
                              (sx * 1.05, sy * 1.05, t), mat,
                              chamfer=min(sx, sy) * 0.36, detail=detail,
                              bevel=0.016, col=sh.TRIM_STEEL_SRGB)
        if band:
            objs.append(band)
    if detail >= 3:
        for ei, sign in enumerate((-1.0, 1.0)):
            cap = kit.cyl(parts, '%s.fuel-bladder.cap.%d' % (name, ei),
                          kit.ROLE_HULL,
                          (loc[0], loc[1], loc[2] + sign * (sz * 0.49)),
                          min(sx, sy) * 0.30, 0.085, mat,
                          rotation=sf.CYL_ALONG_Z, vertices=12)
            if cap:
                sh.paint_col(cap, sh.HULL_DARK_SRGB)
                objs.append(cap)
    return objs


# ---------------------------------------------------------------------------
# Shielded Provision Hold (absolute module size; freighter mid)
# ---------------------------------------------------------------------------

def shielded_hold(parts, name, mat, loc, detail=3):
    """Sealed provision hold module. Calm metal with dusk-mauve containment band.

    Size is ``sf.SHIELDED_HOLD`` (1.36, 0.92, 1.70). No windows.
    Detail: 0/1 = chamfered hold mass; 2 = + beveled body & recessed transfer
    hatch; 3 = + dusk-mauve containment wrap band & end bumper rails.
    """
    sx, sy, sz = sf.SHIELDED_HOLD
    objs = []
    if detail >= 2:
        body = sh.chamfer_bev(parts, name + '.shielded-hold', kit.ROLE_HULL,
                              loc, (sx, sy, sz), mat,
                              chamfer=min(sx, sy) * 0.16, detail=detail,
                              bevel=0.032, col=sh.HOLD_METAL_SRGB)
    else:
        body = kit.chamfer_block(parts, name + '.shielded-hold', kit.ROLE_HULL,
                                 loc, (sx, sy, sz), mat,
                                 chamfer=min(sx, sy) * 0.14)
        if body:
            sh.paint_col(body, sh.HOLD_METAL_SRGB)
    if body:
        objs.append(body)
    if detail < 2:
        return objs

    door_w, door_h, recess = sf.TRANSFER_HATCH
    hatch = sh.bev_box(parts, name + '.hold-hatch', kit.ROLE_RECESS,
                       _add(loc, (1.0, 0.0, 0.0), sx * 0.5 - recess * 0.25),
                       (max(recess, 0.075), min(door_h, sy * 0.58),
                        min(door_w, sz * 0.28)),
                       mat, detail=detail, bevel=0.012,
                       col=sh.RECESS_DEEP_SRGB)
    if hatch:
        objs.append(hatch)
    if detail < 3:
        return objs

    strap = sh.chamfer_bev(parts, name + '.hold-wrap-strap', kit.ROLE_ARMOUR,
                           (loc[0], loc[1] + sy * 0.02, loc[2]),
                           (sx * 1.04, sy * 1.04, sz * 0.34), mat,
                           chamfer=min(sx, sy) * 0.16, detail=detail,
                           bevel=0.020, col=sh.WRAP_MAUVE_SRGB)
    if strap:
        objs.append(strap)
    return objs
