"""Independent (Drifters) orbital mega-station — Unified Frontier Shipbreaker Hub & Trussed Scrapyard Complex.

Aesthetic harmony: scripts/ship_skins/independent.py & src/game/faction-style.js
  - Commercial neutral gray:    #6D747A / #868E96
  - Secondhand charcoal-gray:   #3B4047 / #282C32 / #181B20
  - Owner slate-blue module:    #889BB2 (signature secondhand accent)
  - Cargo container rust/ochre: #8C6549 / #8A806E / #677060
  - Practical amber nav lamps:  #FFA950 / #E68A32
  - Smoked commercial glass:    #4C5B6B

Bespoke Archetype — Sprawling Unified Frontier Shipbreaker Orbital Hub (1 Connected Structural Complex):
  1. Central Battered Frontier Hub (0, 0, 0) + Clamped Shipbreaker Freighter Wreck (-54, +6, -36)
     + Asymmetric +X Shipbreaker Slipway (COMPLETELY OPEN SKY OVERHEAD! Towering corrugated ISO
     container cliff & derrick cranes along -Z vs low skeletal fuel-pipe boom & tethered amber
     marker buoys along +Z, scarred Free-Trader Berth Deck at (45.6, -5.1, 0)).
  2. Towering ISO Container Jenga Cluster (-40, +10, +50): linked to the Central Hub via a heavy
     cargo-tramway spaceframe truss & pressurized docking tube plus upper catwalk cableway.
  3. Propellant Sphere Tank Farm (+6, -8, -60): linked to the Central Hub via a twin-pipe
     cryo-propellant manifold bridge & open steel service truss (passing cleanly above hab-wheel).
  4. Moored Drifter Salvage Barge Alpha (+14, +16, +60): anchored to BOTH the Central Hub shoulder
     and the ISO Jenga Tower via welded docking umbilical trusses & overhead gantry rails.
  5. Moored Drifter Salvage Barge Beta (-65.5, -14, +14): tethered to BOTH Hub-SW (passing cleanly
     above hab-wheel) and the ISO Jenga Tower via rugged mooring trusses & boarding tubes.
  6. Elevated Shipyard Derrick Pontoon (+44, +24, -44): cantilevered solidly off the -Z Slipway
     Container Cliff via a heavy diagonal hoist truss & braced to the Propellant Tank Farm.
  7. Rotating Cobbled Secondhand Centrifugal Hab-Wheel (RIMWARD_RING_GROUP at ring_y=-21.0, r=38.0,
     local y in [-4.0, +4.0]): seated flush around a heavy ventral spindle bearing collar.
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

GRAY_MAIN  = '#6D747A'
GRAY_HI    = '#868E96'
CHARCOAL   = '#3B4047'
CHAR_DARK  = '#282C32'
RECESS     = '#181B20'
SLATE_BLUE = '#889BB2'
CARGO_RUST = '#8C6549'
CARGO_TAN  = '#8A806E'
CARGO_OLIV = '#677060'
GLOW_AMBER = '#FFA950'
GLOW_WARM  = '#E68A32'
GLAZE_DARK = '#4C5B6B'

ISO_PALETTE = (CARGO_RUST, GRAY_HI, CARGO_TAN, CARGO_OLIV, CHARCOAL, GRAY_MAIN, SLATE_BLUE)


# ---------------------------------------------------------------------------
# Subdivided structural & corrugated container helpers
# ---------------------------------------------------------------------------

def _sbox(parts, name, loc, size, mat, color=None, role='hull',
          bevel=0.0, rot_y=0.0, rot_euler=None, detail=3, max_step=3.0):
    use_bevel = bevel if detail >= 2 else 0.0
    if detail < 3 or max(size) <= max_step * 1.15:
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
        if span > max_step * 1.15:
            n_cuts = int(math.ceil(span / max_step)) - 1
            no = [0.0, 0.0, 0.0]
            no[axis_i] = 1.0
            for ci in range(1, n_cuts + 1):
                pos = -span * 0.5 + span * (ci / float(n_cuts + 1))
                co = [0.0, 0.0, 0.0]
                co[axis_i] = pos
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                                       plane_co=co, plane_no=no, clear_inner=False, clear_outer=False)
    rot = rot_euler if rot_euler is not None else sk.brot_y(rot_y)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=rot)
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _sstrut(parts, name, p0, p1, thickness, mat, color=None, role='hull',
            sides=6, detail=3, max_step=2.4):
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
    if length > max_step:
        n_cuts = int(math.ceil(length / max_step)) - 1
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


def _iso_container(parts, name, loc, size, mat, color, rot_y=0.0, detail=3):
    """Corrugated industrial ISO shipping container with dark corner-post frames & vertical wall ribs."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    sk.box(parts, name, loc, (sx, sy, sz), mat, color=color,
           bevel=0.08 if detail >= 2 else 0.0, rot_y=rot_y)
    if detail < 2:
        return
    # Corner-frame end collars + corrugated vertical wall ribs along the longest horizontal axis!
    c, s = math.cos(-rot_y), math.sin(-rot_y)
    cx, cy, cz = loc
    n_ribs = 3 if detail >= 3 else 2
    if sx >= sz:
        for ri in range(n_ribs):
            ox = -sx * 0.36 + (sx * 0.72) * (ri / float(max(1, n_ribs - 1)))
            wx, wz = cx + ox * c, cz + ox * s
            sk.box(parts, f'{name}-r{ri}', (wx, cy, wz), (0.34, sy * 1.04, sz * 1.05),
                   mat, color=CHAR_DARK, rot_y=rot_y)
    else:
        for ri in range(n_ribs):
            oz = -sz * 0.36 + (sz * 0.72) * (ri / float(max(1, n_ribs - 1)))
            wx, wz = cx - oz * s, cz + oz * c
            sk.box(parts, f'{name}-r{ri}', (wx, cy, wz), (sx * 1.05, sy * 1.04, 0.34),
                   mat, color=CHAR_DARK, rot_y=rot_y)


def _oriented_box(parts, name, center_st, axes_st, size_local, mat, color=None, role='hull', bevel=0.0):
    """Build a box aligned to an arbitrary orthonormal station-space basis (ux, uy, uz)."""
    ux, uy, uz = axes_st
    sx, sy, sz = float(size_local[0]), float(size_local[1]), float(size_local[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sz, sy)), verts=bm.verts)
    if bevel > 0.0:
        safe = min(float(bevel), min(sx, sy, sz) * 0.35)
        if safe > 1e-4:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                            segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    c_st = Vector(center_st)
    for v in bm.verts:
        p_st = c_st + ux * v.co.x + uy * v.co.z + uz * v.co.y
        v.co = Vector(sk.bloc((p_st.x, p_st.y, p_st.z)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _radial_windows(glow_parts, name, cx, cy, cz, radius, count, win_w, win_h,
                    win_d, mat, color, angle_offset=0.0):
    for i in range(int(count)):
        th = angle_offset + (2.0 * math.pi) * (i / float(count))
        x = cx + radius * math.cos(th)
        z = cz + radius * math.sin(th)
        sk.box(glow_parts, f'{name}-{i}', (x, cy, z), (win_d, win_h, win_w),
               mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


def _breaker_crane(hull, glow, mats, name, base_loc, yaw, height, boom_len, detail=3):
    """Rugged welded frontier shipbreaker jib crane with truss boom."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    dx, dz = math.cos(yaw), math.sin(yaw)
    _sbox(hull, f'{name}-col', (bx, by + height * 0.5, bz), (2.2, height, 2.2),
          hmat, color=CHARCOAL, bevel=0.08, rot_y=-yaw, detail=detail)
    sk.box(hull, f'{name}-cab', (bx + dx * 0.9, by + height * 0.72, bz + dz * 0.9),
           (2.6, 2.4, 2.4), hmat, color=CARGO_RUST, bevel=0.08 if detail >= 2 else 0.0, rot_y=-yaw)
    sk.box(glow, f'{name}-cw', (bx + dx * 2.25, by + height * 0.72, bz + dz * 2.25),
           (0.16, 0.85, 1.5), gmat, color=GLOW_AMBER, role='emissive', rot_y=-yaw)
    tip = (bx + dx * boom_len, by + height + boom_len * 0.30, bz + dz * boom_len)
    if detail >= 2:
        sk.truss_span(hull, f'{name}-btr', (bx, by + height * 0.86, bz), tip,
                      1.4, 1.3, 4 if detail >= 3 else 2, 0.30, hmat, color=GRAY_MAIN, detail=detail)
    else:
        _sstrut(hull, f'{name}-boom', (bx, by + height * 0.86, bz), tip, 1.25, hmat,
                color=GRAY_MAIN, sides=4, detail=detail)
    if detail >= 2:
        _sstrut(hull, f'{name}-stay', (bx - dx * 2.8, by + height + 2.0, bz - dz * 2.8), tip,
                0.48, hmat, color=CHAR_DARK, sides=4, detail=detail)
    sk.box(glow, f'{name}-lamp', (tip[0], tip[1] - 0.65, tip[2]), (0.85, 0.55, 0.85),
           gmat, color=GLOW_WARM, role='emissive')


def _patchwork_solar_wing(hull, mats, name, root_loc, dir_vec, length, width, tilt_rad,
                          seed, detail=3):
    """Cobbled secondhand solar array wing with metallic frame struts & crooked mismatched sub-panels."""
    hmat = mats['hull']
    r = sk.rng(seed)
    root = Vector(root_loc)
    fwd = Vector(dir_vec).normalized()
    up_ref = Vector((0, 1, 0)) if abs(fwd.y) < 0.9 else Vector((1, 0, 0))
    side = fwd.cross(up_ref).normalized()
    up = side.cross(fwd).normalized()
    ct, st = math.cos(tilt_rad), math.sin(tilt_rad)
    s_tilt = side * ct + up * st
    u_tilt = -side * st + up * ct

    tip = root + fwd * length
    _sstrut(hull, f'{name}-spar', root, tip, 0.78, hmat, color=CHAR_DARK, sides=4, detail=detail)
    if detail >= 2:
        # Twin side edge rails framing the solar wing
        for sgn in (-0.48, 0.48):
            off = s_tilt * (width * sgn)
            _sstrut(hull, f'{name}-rail-{int(sgn*10)}', root + fwd * 1.8 + off, tip + off,
                    0.32, hmat, color=GRAY_MAIN, sides=4, detail=detail)
    n_p = 5 if detail >= 3 else (3 if detail == 2 else 2)
    seg_l = (length - 2.0) / float(n_p)
    for i in range(n_p):
        p_w = width * (0.70 if (i == 2 and r() < 0.65) else 1.0)
        p_col = SLATE_BLUE if (i == 1 and r() < 0.55) else (CHARCOAL if i % 2 == 0 else GRAY_MAIN)
        mid = root + fwd * (2.0 + (i + 0.5) * seg_l)
        _oriented_box(hull, f'{name}-pan-{i}', mid, (fwd, u_tilt, s_tilt),
                      (seg_l * 0.86, 0.28, p_w), hmat, color=p_col)
        if detail >= 2:
            _oriented_box(hull, f'{name}-rib-{i}', mid, (fwd, u_tilt, s_tilt),
                          (0.34, 0.48, p_w * 1.04), hmat, color=CHAR_DARK)


# ---------------------------------------------------------------------------
# Hero Sub-Clusters (6 Distinct Frontier Archipelago Modules!)
# ---------------------------------------------------------------------------

def _build_clamped_freighter_wreck(hull, glow, glaze, mats, detail=3):
    """Colossal ~38u half-dismantled bulk freighter tilted ~18 deg inside truss breaker scaffolds."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    center = Vector((-54.0, 6.0, -36.0))
    ux = Vector((0.68, 0.31, -0.66)).normalized()
    world_up = Vector((0.0, 1.0, 0.0))
    uz = ux.cross(world_up).normalized()
    uy = uz.cross(ux).normalized()
    axes = (ux, uy, uz)

    def wp(lx, ly, lz):
        return center + ux * lx + uy * ly + uz * lz

    _oriented_box(hull, 'wreck-keel-main', wp(0.0, -2.8, 0.0), axes, (37.5, 2.8, 5.2), hmat, color=CHAR_DARK)
    _oriented_box(hull, 'wreck-keel-top', wp(-3.0, 4.2, 0.0), axes, (29.0, 1.8, 4.2), hmat, color=CHARCOAL)

    # Stern half (lx in [-18.5, +1.0]): intact battered commercial bulk-freighter hull & cargo holds!
    _oriented_box(hull, 'wreck-stern-hull', wp(-9.5, 0.5, 0.0), axes, (18.5, 9.6, 12.8),
                  hmat, color=GRAY_MAIN, bevel=0.22 if detail >= 2 else 0.0)
    _oriented_box(hull, 'wreck-stern-rust', wp(-11.0, 2.2, 0.0), axes, (10.5, 5.2, 13.4), hmat, color=CARGO_RUST)
    _oriented_box(hull, 'wreck-stern-tan', wp(-4.5, -1.8, 0.0), axes, (7.8, 4.8, 13.2), hmat, color=CARGO_TAN)
    _oriented_box(hull, 'wreck-bridge', wp(-12.5, 7.6, 0.0), axes, (7.6, 5.4, 8.8),
                  hmat, color=SLATE_BLUE, bevel=0.16 if detail >= 2 else 0.0)
    _oriented_box(glaze, 'wreck-bridge-gz', wp(-8.6, 8.2, 0.0), axes, (0.28, 1.8, 6.8), zmat, color=GLAZE_DARK)
    _oriented_box(glow, 'wreck-bridge-lit', wp(-8.5, 8.2, 0.0), axes, (0.24, 0.72, 4.8), gmat, color=GLOW_AMBER, role='emissive')
    for sz in (-3.6, 3.6):
        _oriented_box(hull, f'wreck-eng-{int(sz)}', wp(-19.5, 0.0, sz), axes, (3.4, 4.8, 4.8), hmat, color=CHAR_DARK)
        _oriented_box(hull, f'wreck-eng-rec-{int(sz)}', wp(-21.0, 0.0, sz), axes, (0.8, 3.6, 3.6), hmat, color=RECESS)

    # Bow half (lx in [+1.0, +18.5]): RIPPED OPEN TO BARE CHARCOAL RIBS & HALF-PEELED PLATES!
    for ri, lx in enumerate((2.5, 6.2, 9.8, 13.4, 17.0)):
        _oriented_box(hull, f'wreck-rib-l-{ri}', wp(lx, 0.8, -5.8), axes, (1.35, 9.2, 1.45), hmat, color=CHARCOAL)
        _oriented_box(hull, f'wreck-rib-r-{ri}', wp(lx, 0.8,  5.8), axes, (1.35, 9.2, 1.45), hmat, color=CHARCOAL)
        _oriented_box(hull, f'wreck-rib-b-{ri}', wp(lx, -3.6, 0.0), axes, (1.45, 1.45, 13.0), hmat, color=CHAR_DARK)
        if ri % 2 == 0:
            _oriented_box(hull, f'wreck-rib-t-{ri}', wp(lx, 5.2, -1.8), axes, (1.25, 1.25, 9.4), hmat, color=GRAY_HI)
    # Half-peeled torn steel hull armor plates hanging crookedly off the bow ribs!
    if detail >= 2:
        _oriented_box(hull, 'wreck-peel-a', wp(5.2, 3.2, -6.8), (ux, (uy + uz * 0.25).normalized(), (uz - uy * 0.25).normalized()),
                      (5.8, 4.5, 0.65), hmat, color=CARGO_RUST)
        _oriented_box(hull, 'wreck-peel-b', wp(12.2, -1.2, 6.8), (ux, (uy - uz * 0.28).normalized(), (uz + uy * 0.28).normalized()),
                      (6.2, 4.2, 0.65), hmat, color=GRAY_HI)
    for sz in (-6.0, 6.0):
        _sstrut(hull, f'wreck-strg-hi-{int(sz)}', wp(0.0, 4.8, sz), wp(18.2, 4.8, sz), 0.95, hmat, color=GRAY_MAIN, sides=4, detail=detail)
        _sstrut(hull, f'wreck-strg-lo-{int(sz)}', wp(0.0, -3.4, sz), wp(18.2, -3.4, sz), 1.05, hmat, color=CARGO_RUST, sides=4, detail=detail)
    _oriented_box(hull, 'wreck-inner-crate', wp(7.8, -0.6, 1.8), axes, (5.8, 4.4, 5.2), hmat, color=CARGO_OLIV)
    _oriented_box(glow, 'wreck-torch-1', wp(6.2, 1.8, -5.0), axes, (1.6, 1.6, 0.48), gmat, color=GLOW_AMBER, role='emissive')
    _oriented_box(glow, 'wreck-torch-2', wp(13.4, -0.8, 5.0), axes, (1.8, 1.4, 0.48), gmat, color=GLOW_WARM, role='emissive')
    _oriented_box(glow, 'wreck-torch-3', wp(16.8, 2.2, -4.5), axes, (1.4, 1.4, 0.48), gmat, color=GLOW_AMBER, role='emissive')

    # Heavy Welded Breaker Scaffold Clamping Frames with open truss towers!
    clamp_xs = (-10.0, 0.5, 11.5)
    for ci, lx in enumerate(clamp_xs):
        c_pt = wp(lx, 0.0, 0.0)
        _sbox(hull, f'brk-frame-b-{ci}', (c_pt.x, c_pt.y - 9.5, c_pt.z), (3.2, 2.8, 22.0),
              hmat, color=CHAR_DARK, rot_y=math.radians(44), detail=detail)
        _sbox(hull, f'brk-frame-t-{ci}', (c_pt.x, c_pt.y + 10.5, c_pt.z), (2.8, 2.4, 21.0),
              hmat, color=CHARCOAL, rot_y=math.radians(44), detail=detail)
        for sgn in (-1.0, 1.0):
            p_side = c_pt + uz * (sgn * 9.8)
            if detail >= 2:
                sk.truss_span(hull, f'brk-trpost-{ci}-{int(sgn)}',
                              (p_side.x, c_pt.y - 9.5, p_side.z), (p_side.x, c_pt.y + 10.5, p_side.z),
                              2.4, 2.4, 5 if detail >= 3 else 3, 0.42, hmat,
                              color=CARGO_RUST if ci == 1 else CHARCOAL, detail=detail)
            else:
                _sstrut(hull, f'brk-post-{ci}-{int(sgn)}',
                        (p_side.x, c_pt.y - 9.5, p_side.z), (p_side.x, c_pt.y + 10.5, p_side.z),
                        2.2, hmat, color=CARGO_RUST if ci == 1 else CHARCOAL, sides=4, detail=detail)
            _sstrut(hull, f'brk-jaw-{ci}-{int(sgn)}',
                    (p_side.x, c_pt.y + 0.5, p_side.z), (c_pt.x, c_pt.y + 0.5, c_pt.z),
                    1.6, hmat, color=GRAY_HI, sides=4, detail=detail)
    for sgn in (-1.0, 1.0):
        p0 = wp(-10.0, 0.0, 0.0) + uz * (sgn * 9.8)
        p1 = wp(11.5, 0.0, 0.0) + uz * (sgn * 9.8)
        _sstrut(hull, f'brk-rail-lo-{int(sgn)}', (p0.x, p0.y - 8.8, p0.z), (p1.x, p1.y - 8.8, p1.z),
                1.4, hmat, color=CHAR_DARK, sides=4, detail=detail)
        _sstrut(hull, f'brk-rail-hi-{int(sgn)}', (p0.x, p0.y + 9.8, p0.z), (p1.x, p1.y + 9.8, p1.z),
                1.4, hmat, color=GRAY_MAIN, sides=4, detail=detail)

    p_cr1 = wp(1.0, 0.0, 0.0) + uz * 9.8
    p_cr2 = wp(11.5, 0.0, 0.0) - uz * 9.8
    _breaker_crane(hull, glow, mats, 'wreck-crane-1', (p_cr1.x, p_cr1.y + 10.2, p_cr1.z),
                   math.radians(-125), 9.5, 11.5, detail=detail)
    _breaker_crane(hull, glow, mats, 'wreck-crane-2', (p_cr2.x, p_cr2.y + 10.2, p_cr2.z),
                   math.radians(55), 8.5, 10.5, detail=detail)

    # Rugged Welded Freight-Truss Causeway tethering Central Hub <-> Freighter Breaker Scaffold!
    t0 = Vector((-10.0, 1.0, -7.0))
    t1 = wp(4.0, -4.0, 0.0) + uz * 9.0
    sk.truss_span(hull, 'hub-wreck-truss', t0, t1, 4.6, 4.2, 8 if detail >= 2 else 4,
                  0.62, hmat, color=CHAR_DARK, detail=detail)
    _sstrut(hull, 'hub-wreck-tube', t0, t1, 2.4, hmat, color=GRAY_MAIN, sides=8, detail=detail)
    mid_t = (t0 + t1) * 0.5
    sk.box(hull, 'hub-wreck-collar', (mid_t.x, mid_t.y, mid_t.z), (5.8, 5.4, 5.8),
           hmat, color=CARGO_RUST, rot_y=math.radians(35))
    sk.box(glow, 'hub-wreck-lamp', (mid_t.x, mid_t.y + 2.9, mid_t.z), (2.4, 0.45, 2.4),
           gmat, color=GLOW_AMBER, role='emissive', rot_y=math.radians(35))


def _build_iso_jenga_cluster(hull, glow, glaze, mats, detail=3):
    """Unified Tower Module: Towering Corrugated ISO Container Jenga Cluster at (-40, +10, +50)."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cy, cz = -40.0, 10.0, 50.0
    r = sk.rng(8821)

    # Full-height elevator core piercing all 5 decks right up into rooftop cargo shack
    _sbox(hull, 'jenga-core', (cx, cy + 6.5, cz), (9.5, 38.0, 9.5), hmat, color=CHAR_DARK, detail=detail)
    deck_ys = (-10.0, -1.5, 7.0, 15.5, 23.0)
    deck_spans = ((28.0, 26.0), (26.0, 24.0), (22.0, 21.0), (18.0, 17.0), (12.0, 12.0))
    for di, (dy, (dw, dd)) in enumerate(zip(deck_ys, deck_spans)):
        _sbox(hull, f'jenga-deck-{di}', (cx, cy + dy, cz), (dw, 1.8, dd),
              hmat, color=CHARCOAL if di % 2 == 0 else GRAY_MAIN, detail=detail)
        if di < len(deck_ys) - 1:
            ny = deck_ys[di + 1]
            nw, nd = deck_spans[di + 1]
            hx, hz = min(dw, nw) * 0.42, min(dd, nd) * 0.42
            for sx in (-hx, hx):
                for sz in (-hz, hz):
                    _sstrut(hull, f'jenga-col-{di}-{int(sx)}-{int(sz)}',
                            (cx + sx, cy + dy, cz + sz), (cx + sx, cy + ny, cz + sz),
                            1.15, hmat, color=CHAR_DARK, sides=4, detail=detail)
            # Zig-zag industrial steel catwalk access stairs between decks!
            if detail >= 2:
                sgn_s = 1.0 if di % 2 == 0 else -1.0
                _sstrut(hull, f'jenga-stair-{di}',
                        (cx + hx * 1.05, cy + dy + 0.5, cz - hz * 0.65 * sgn_s),
                        (cx + hx * 1.05, cy + ny + 0.5, cz + hz * 0.65 * sgn_s),
                        0.95, hmat, color=CARGO_RUST, sides=4, detail=detail)

    tier_specs = [
        (-7.5, [
            (-10.5, -8.5, 0), (-5.5, -9.2, 0), (0.5, -9.8, 1), (7.5, -9.0, 0), (11.8, -5.5, 1),
            (-11.2, -1.5, 1), (11.2,  1.0, 0), (-10.0, 6.8, 0), (-4.0, 9.2, 1), (3.5, 9.0, 0),
            (9.8, 7.5, 0), (-12.5, 2.8, 0),
        ]),
        (-4.8, [
            (-10.0, -8.2, 0), (-5.2, -9.0, 0), (7.2, -8.8, 0), (-11.0, 6.5, 0),
            (3.8, 8.8, 0), (10.2, 6.8, 1), (-11.5, -1.2, 1), (11.0, 0.8, 0),
        ]),
        (1.0, [
            (-9.2, -7.8, 0), (-3.0, -8.8, 1), (5.2, -8.2, 0), (9.8, -4.5, 1),
            (-9.8,  0.5, 0), (9.6, 2.2, 0), (-8.5, 7.2, 1), (-1.5, 8.2, 0), (6.5, 7.8, 0),
        ]),
        (3.7, [
            (-9.0, -7.5, 0), (5.5, -8.0, 0), (-9.4, 0.8, 0), (9.2, 2.0, 0), (6.2, 7.5, 0),
        ]),
        (9.5, [
            (-7.8, -6.5, 0), (1.0, -7.6, 1), (7.6, -5.8, 0), (-8.2, 1.5, 1),
            (8.0, 2.0, 0), (-6.8, 6.8, 0), (2.2, 7.2, 1),
        ]),
        (12.2, [
            (-7.5, -6.2, 0), (7.4, -5.5, 0), (7.8, 1.8, 0), (-6.4, 6.5, 0),
        ]),
        (18.0, [
            (-5.8, -5.2, 0), (5.8, -4.8, 1), (-5.4, 5.2, 1), (5.2, 5.4, 0),
        ]),
    ]
    c_idx = 0
    upper_stack_ys = {-4.8, 3.7, 12.2}
    for ty, entries in tier_specs:
        # On LOD2, skip upper-stacked tiers FIRST so no upper container is ever left floating over an omitted base!
        if detail == 1 and ty in upper_stack_ys:
            c_idx += len(entries)
            continue
        for (ox, oz, rot_m) in entries:
            c_idx += 1
            col = ISO_PALETTE[int(r() * len(ISO_PALETTE)) % len(ISO_PALETTE)]
            w = 4.2 if rot_m == 0 else 7.4
            d = 7.4 if rot_m == 0 else 4.2
            jitter = (r() - 0.5) * 0.14
            _iso_container(hull, f'jenga-iso-{c_idx}', (cx + ox, cy + ty, cz + oz),
                           (w, 2.8, d), hmat, col, rot_y=jitter, detail=detail)

    sk.box(hull, 'jenga-shack', (cx - 1.0, cy + 25.8, cz + 1.0), (8.2, 4.8, 7.6),
           hmat, color=SLATE_BLUE, bevel=0.14 if detail >= 2 else 0.0, rot_y=0.22)
    sk.box(glaze, 'jenga-shack-gz', (cx + 3.1, cy + 26.2, cz + 1.0), (0.20, 1.6, 5.6),
           zmat, color=GLAZE_DARK, rot_y=0.22)
    sk.box(glow, 'jenga-shack-lit', (cx + 3.22, cy + 26.2, cz + 1.0), (0.16, 0.70, 4.4),
           gmat, color=GLOW_AMBER, role='emissive', rot_y=0.22)

    _breaker_crane(hull, glow, mats, 'jenga-crane-a', (cx + 10.5, cy - 1.0, cz - 10.5), math.radians(-35), 11.0, 11.5, detail=detail)
    _breaker_crane(hull, glow, mats, 'jenga-crane-b', (cx - 9.5, cy + 7.5, cz + 8.5), math.radians(135), 10.5, 10.5, detail=detail)
    _breaker_crane(hull, glow, mats, 'jenga-crane-c', (cx + 5.0, cy + 23.5, cz - 4.0), math.radians(-110), 8.5, 9.5, detail=detail)

    # Flush deck-edge work floodlight strips seated tightly on each deck's actual edge (zero float!)
    for li, (lx, ly, lz, rot_y) in enumerate((
        (cx + 13.08, cy - 1.5, cz, 0.0),
        (cx - 11.08, cy + 7.0, cz, 0.0),
        (cx, cy + 7.0, cz - 10.58, math.pi * 0.5),
        (cx, cy + 15.5, cz + 8.58, math.pi * 0.5),
    )):
        sk.box(glow, f'jenga-flood-{li}', (lx, ly, lz), (0.35, 0.85, 8.8),
               gmat, color=GLOW_AMBER if li % 2 == 0 else GLOW_WARM, role='emissive', rot_y=rot_y)


def _build_propellant_tank_farm(hull, glow, mats, detail=3):
    """Detached Island: Propellant Sphere Tank Farm at (+6, -8, -60) — 6 giant fuel tanks & flare tower!"""
    hmat, gmat = mats['hull'], mats['emissive']
    tx, ty, tz = 6.0, -8.0, -60.0

    _sbox(hull, 'tfarm-base-deck', (tx, ty - 7.5, tz), (28.0, 2.4, 24.0), hmat, color=CHAR_DARK, detail=detail)
    _sbox(hull, 'tfarm-mid-rack', (tx, ty + 0.5, tz), (25.0, 2.0, 20.0), hmat, color=CHARCOAL, detail=detail)
    for sx in (-12.5, 0.0, 12.5):
        for sz in (-10.5, 10.5):
            _sstrut(hull, f'tfarm-leg-{int(sx)}-{int(sz)}',
                    (tx + sx, ty - 8.5, tz + sz), (tx + sx, ty + 8.5, tz + sz),
                    1.6, hmat, color=CHAR_DARK, sides=4, detail=detail)
    for pz in (-7.5, 0.0, 7.5):
        _sstrut(hull, f'tfarm-pipe-x-{int(pz)}', (tx - 14.0, ty + 1.8, tz + pz), (tx + 14.0, ty + 1.8, tz + pz),
                1.35, hmat, color=CARGO_RUST if pz == 0 else GRAY_HI, sides=8, detail=detail)
    for px in (-8.5, 8.5):
        _sstrut(hull, f'tfarm-pipe-z-{int(px)}', (tx + px, ty - 5.5, tz - 12.0), (tx + px, ty - 5.5, tz + 12.0),
                1.45, hmat, color=GRAY_MAIN, sides=8, detail=detail)

    sphere_specs = (
        (-8.8, -3.2, -7.2, 5.8, GRAY_HI,    CARGO_TAN),
        ( 8.8, -3.2, -7.2, 5.8, CARGO_TAN,  CARGO_RUST),
        (-8.8, -3.2,  7.2, 5.8, CARGO_RUST, GRAY_MAIN),
        ( 8.8, -3.2,  7.2, 5.8, SLATE_BLUE, CHARCOAL),
    )
    u_s = 18 if detail >= 3 else (14 if detail == 2 else 8)
    for si, (ox, oy, oz, rad, col_u, col_d) in enumerate(sphere_specs):
        sk.dome(hull, f'tfarm-sph-u-{si}', (tx + ox, ty + oy, tz + oz), rad, rad * 0.96, hmat,
                color=col_u, u_segs=u_s, v_rings=6 if detail >= 3 else (4 if detail == 2 else 3))
        sk.dome(hull, f'tfarm-sph-d-{si}', (tx + ox, ty + oy, tz + oz), rad, -rad * 0.96, hmat,
                color=col_d, u_segs=u_s, v_rings=6 if detail >= 3 else (4 if detail == 2 else 3))
        sk.prism(hull, f'tfarm-sph-eq-{si}', (tx + ox, ty + oy, tz + oz), rad + 0.38, rad + 0.38,
                 1.15, u_s, hmat, color=CHAR_DARK)
        # 4 inclined steel cradle legs bracing each giant propellant sphere to the rack!
        if detail >= 2:
            for li in range(4):
                ang = (math.pi * 0.5) * li + math.pi * 0.25
                _sstrut(hull, f'tfarm-cradle-{si}-{li}',
                        (tx + ox + math.cos(ang) * (rad * 0.95), ty - 7.2, tz + oz + math.sin(ang) * (rad * 0.95)),
                        (tx + ox + math.cos(ang) * (rad * 0.98), ty + oy, tz + oz + math.sin(ang) * (rad * 0.98)),
                        0.72, hmat, color=CHARCOAL, sides=4, detail=detail)

    for ci, (cz_off, ccol) in enumerate(((-5.2, GRAY_HI), (5.2, CARGO_TAN))):
        sk.cyl_x(hull, f'tfarm-cyl-{ci}', (tx, ty + 6.2, tz + cz_off), 4.0, 21.0,
                 16 if detail >= 2 else 8, hmat, color=ccol, bevel=0.16 if detail >= 2 else 0.0)
        for rx in (-6.5, 0.0, 6.5):
            sk.cyl_x(hull, f'tfarm-crib-{ci}-{int(rx+10)}', (tx + rx, ty + 6.2, tz + cz_off),
                     4.38, 1.15, 16 if detail >= 2 else 8, hmat, color=CARGO_RUST if rx == 0 else CHAR_DARK)
    # Upper inspection catwalk spanning across both giant cryo-cylinders
    _sbox(hull, 'tfarm-top-walk', (tx, ty + 10.6, tz), (18.0, 0.85, 4.2), hmat, color=CHARCOAL, detail=detail)
    sk.box(glow, 'tfarm-top-lit', (tx, ty + 11.1, tz), (15.5, 0.22, 0.55), gmat, color=GLOW_WARM, role='emissive')

    _sbox(hull, 'tfarm-pumphouse', (tx, ty - 2.0, tz), (9.5, 10.5, 9.5), hmat, color=CHARCOAL, detail=detail)
    sk.box(glow, 'tfarm-pump-lit', (tx, ty - 1.5, tz + 4.9), (6.4, 1.4, 0.25), gmat, color=GLOW_AMBER, role='emissive')
    sk.truss_span(hull, 'tfarm-flare-mast', (tx, ty + 3.0, tz), (tx, ty + 31.0, tz),
                  3.2, 3.2, 8 if detail >= 3 else (5 if detail == 2 else 4), 0.55, hmat, color=CHAR_DARK, detail=detail)
    _sstrut(hull, 'tfarm-flare-pipe', (tx, ty + 3.0, tz), (tx, ty + 33.0, tz), 1.35, hmat, color=CARGO_RUST, sides=6, detail=detail)
    sk.prism(hull, 'tfarm-flare-crown', (tx, ty + 32.0, tz), 2.4, 1.4, 2.0, 8, hmat, color=GRAY_HI)
    sk.prism(glow, 'tfarm-flare-flame', (tx, ty + 33.8, tz), 1.65, 0.45, 2.8, 8, gmat, color=GLOW_AMBER, role='emissive')


def _build_drifter_barge_alpha(hull, glow, glaze, mats, detail=3):
    """Detached Island: Floating Drifter Salvage Barge Alpha at (+14, +16, +60)."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    bx, by, bz = 14.0, 16.0, 60.0
    yaw = math.radians(-18.0)

    _sbox(hull, 'barge-a-deck', (bx, by - 1.5, bz), (22.0, 3.6, 13.5), hmat, color=CHARCOAL, rot_y=yaw, detail=detail)
    sk.cyl_x(hull, 'barge-a-drum-1', (bx, by - 4.2, bz - 4.4), 3.4, 21.0, 14 if detail >= 2 else 8,
             hmat, color=GRAY_MAIN, rot_y=yaw)
    sk.cyl_x(hull, 'barge-a-drum-2', (bx, by - 4.2, bz + 4.4), 3.4, 21.0, 14 if detail >= 2 else 8,
             hmat, color=CARGO_RUST, rot_y=yaw)
    _sbox(hull, 'barge-a-cabin', (bx - 6.5, by + 3.2, bz), (8.2, 6.2, 9.2), hmat, color=SLATE_BLUE, rot_y=yaw, detail=detail)
    sk.box(glaze, 'barge-a-gz', (bx - 2.3, by + 3.6, bz + 1.2), (0.22, 1.8, 6.4), zmat, color=GLAZE_DARK, rot_y=yaw)
    sk.box(glow, 'barge-a-lit', (bx - 2.2, by + 3.6, bz + 1.2), (0.18, 0.85, 5.2), gmat, color=GLOW_AMBER, role='emissive', rot_y=yaw)
    c, s = math.cos(-yaw), math.sin(-yaw)
    for ci, (ox, oy, oz, ccol) in enumerate((
        (3.5, 1.8, -3.2, CARGO_TAN), (3.5, 1.8, 2.8, CARGO_OLIV),
        (8.2, 1.8, -2.6, CARGO_RUST), (8.2, 1.8, 3.0, GRAY_HI),
        (5.6, 4.6, -0.4, CHARCOAL), (4.2, 4.6, 3.6, CARGO_RUST),
    )):
        wx = bx + ox * c - oz * s
        wz = bz + ox * s + oz * c
        _iso_container(hull, f'barge-a-iso-{ci}', (wx, by + oy, wz), (4.2, 2.8, 4.8), hmat, ccol, rot_y=yaw, detail=detail)
    _breaker_crane(hull, glow, mats, 'barge-a-crane', (bx + 8.5, by + 0.2, bz - 5.2),
                   math.radians(30), 7.5, 8.2, detail=detail)
    sk.box(hull, 'barge-a-thr', (bx - 11.8, by - 1.5, bz - 3.6), (3.0, 4.2, 9.5), hmat, color=CHAR_DARK, rot_y=yaw)
    _patchwork_solar_wing(hull, mats, 'barge-a-sol-n', (bx, by - 0.5, bz + 4.8), (0.2, 0.25, 1.0),
                          14.5, 6.8, 0.35, 9101, detail=detail)
    _patchwork_solar_wing(hull, mats, 'barge-a-sol-s', (bx - 1.5, by - 0.5, bz - 4.8), (-0.15, -0.18, -1.0),
                          12.5, 6.0, -0.42, 9145, detail=detail)


def _build_drifter_barge_beta(hull, glow, glaze, mats, detail=3):
    """Detached Island: Floating Drifter Salvage Barge Beta at (-65.5, -14, +14)."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    bx, by, bz = -65.5, -14.0, 14.0
    yaw = math.radians(24.0)

    _sbox(hull, 'barge-b-hull', (bx, by, bz), (16.5, 9.5, 18.5), hmat, color=CHARCOAL, rot_y=yaw, detail=detail)
    sk.cyl_z(hull, 'barge-b-hopper', (bx, by + 6.8, bz), 4.6, 15.5, 14 if detail >= 2 else 8,
             hmat, color=CARGO_RUST, rot_y=yaw)
    for dz in (-4.5, 0.0, 4.5):
        sk.cyl_z(hull, f'barge-b-hrib-{int(dz+10)}', (bx, by + 6.8, bz + dz), 4.95, 0.9,
                 14 if detail >= 2 else 8, hmat, color=CHAR_DARK, rot_y=yaw)
    _sbox(hull, 'barge-b-pilot', (bx + 7.2, by + 2.5, bz + 3.5), (7.0, 6.4, 7.6), hmat, color=SLATE_BLUE, rot_y=yaw, detail=detail)
    sk.box(glaze, 'barge-b-gz', (bx + 10.6, by + 3.2, bz + 2.2), (0.22, 1.8, 5.4), zmat, color=GLAZE_DARK, rot_y=yaw)
    sk.box(glow, 'barge-b-lit', (bx + 10.8, by + 3.2, bz + 2.2), (0.18, 0.85, 4.4), gmat, color=GLOW_AMBER, role='emissive', rot_y=yaw)
    for ci, (ox, oy, oz, ccol) in enumerate((
        (-7.5, -1.5, -5.5, CARGO_TAN), (-7.5, 1.6, -5.5, GRAY_HI),
        (-7.5, -1.5,  3.5, CARGO_OLIV), (-7.5, 1.6, 3.5, CARGO_RUST),
    )):
        _iso_container(hull, f'barge-b-crate-{ci}', (bx + ox, by + oy, bz + oz), (4.6, 3.0, 5.8),
                       hmat, ccol, rot_y=yaw, detail=detail)
    _patchwork_solar_wing(hull, mats, 'barge-b-sol-n', (bx + 1.0, by + 1.0, bz + 7.2), (0.35, 0.30, 1.0),
                          14.5, 6.4, 0.45, 9203, detail=detail)
    _patchwork_solar_wing(hull, mats, 'barge-b-sol-s', (bx + 1.5, by - 1.0, bz - 7.2), (0.30, -0.25, -1.0),
                          13.0, 5.8, -0.30, 9277, detail=detail)
    sk.box(glow, 'barge-b-under', (bx, by - 4.9, bz), (9.5, 0.35, 1.4), gmat, color=GLOW_WARM, role='emissive', rot_y=yaw)


def _build_high_salvage_pontoon(hull, glow, glaze, mats, detail=3):
    """Detached Island 6: High-Orbit Salvage Tug & Radar Derrick Pontoon at (+44, +24, -44)."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    px, py, pz = 44.0, 24.0, -44.0
    yaw = math.radians(32.0)

    # Bolted industrial pontoon chassis + twin underslung buoyancy fuel drums
    _sbox(hull, 'pont-deck', (px, py, pz), (19.0, 4.2, 14.0), hmat, color=CHARCOAL, rot_y=yaw, detail=detail)
    sk.cyl_x(hull, 'pont-drum-a', (px, py - 3.6, pz - 4.2), 2.8, 17.5, 12 if detail >= 2 else 8,
             hmat, color=GRAY_MAIN, rot_y=yaw)
    sk.cyl_x(hull, 'pont-drum-b', (px, py - 3.6, pz + 4.2), 2.8, 17.5, 12 if detail >= 2 else 8,
             hmat, color=CARGO_TAN, rot_y=yaw)
    # Salvaged Slate-Blue Watch-House & Stacked Containers on Deck
    _sbox(hull, 'pont-house', (px - 4.5, py + 4.5, pz - 1.0), (7.6, 5.6, 8.2), hmat, color=SLATE_BLUE, rot_y=yaw, detail=detail)
    sk.box(glaze, 'pont-gz', (px - 0.5, py + 4.8, pz + 1.0), (0.20, 1.6, 5.8), zmat, color=GLAZE_DARK, rot_y=yaw)
    sk.box(glow, 'pont-lit', (px - 0.4, py + 4.8, pz + 1.0), (0.16, 0.78, 4.6), gmat, color=GLOW_AMBER, role='emissive', rot_y=yaw)
    for ci, (ox, oy, oz, ccol) in enumerate(((4.2, 3.4, -2.5, CARGO_RUST), (4.2, 3.4, 2.8, CARGO_OLIV), (4.2, 6.4, 0.2, GRAY_HI))):
        _iso_container(hull, f'pont-iso-{ci}', (px + ox, py + oy, pz + oz), (6.4, 2.8, 4.2),
                       hmat, ccol, rot_y=yaw, detail=detail)
    # Tall Salvage Radar Derrick Crane & Cockeyed Patchwork Solar Wing!
    _breaker_crane(hull, glow, mats, 'pont-crane', (px - 6.0, py + 2.0, pz + 4.5),
                   math.radians(140), 9.5, 9.5, detail=detail)
    _patchwork_solar_wing(hull, mats, 'pont-sol-e', (px + 6.2, py + 0.2, pz - 2.2), (0.85, 0.25, -0.55),
                          13.2, 5.8, 0.30, 9511, detail=detail)
    _patchwork_solar_wing(hull, mats, 'pont-sol-w', (px - 6.2, py - 0.2, pz + 2.2), (-0.80, -0.20, 0.50),
                          11.8, 5.2, -0.35, 9577, detail=detail)


def _industrial_link(hull, glow, mats, name, p0, p1, width, height, tube_d,
                     truss_col, tube_col, collar_col, detail=3, add_pipes=False):
    """Rugged welded frontier spaceframe truss + pressurized tube & mid-span collar (all 3 LODs)."""
    hmat, gmat = mats['hull'], mats['emissive']
    a = Vector(p0)
    b = Vector(p1)
    bays = 8 if detail >= 3 else (5 if detail == 2 else 3)
    sk.truss_span(hull, f'{name}-tr', a, b, width, height, bays, 0.56, hmat, color=truss_col, detail=detail)
    _sstrut(hull, f'{name}-tube', a, b, tube_d, hmat, color=tube_col, sides=8, detail=detail)
    diff = b - a
    yaw = math.atan2(diff.z, diff.x)
    if add_pipes:
        horiz = Vector((diff.x, 0.0, diff.z))
        if horiz.length < 1e-4:
            horiz = Vector((1.0, 0.0, 0.0))
        horiz.normalize()
        side = Vector((-horiz.z, 0.0, horiz.x))
        for sgn, pcol in ((-1.0, CARGO_RUST), (1.0, GRAY_HI)):
            off = side * (width * 0.48 * sgn) + Vector((0.0, height * 0.35, 0.0))
            _sstrut(hull, f'{name}-pipe-{int(sgn)}', a + off, b + off, 1.15, hmat, color=pcol, sides=6, detail=detail)
    mid = (a + b) * 0.5
    sk.box(hull, f'{name}-col', (mid.x, mid.y, mid.z), (width * 1.18, height * 1.18, width * 1.18),
           hmat, color=collar_col, rot_y=-yaw)
    sk.box(glow, f'{name}-lamp', (mid.x, mid.y + height * 0.62, mid.z), (width * 0.55, 0.32, width * 0.55),
           gmat, color=GLOW_AMBER, role='emissive', rot_y=-yaw)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. CENTRAL BATTERED FRONTIER HUB & SIGNATURE SLATE-BLUE OWNER MODULE
    # =========================================================================
    sk.prism(hull, 'hub-core-lo', (0.0, -0.5, 0.0), 13.0, 12.6, 12.2, 8, hmat,
             color=GRAY_MAIN, bevel=0.26 if detail >= 2 else 0.0)
    sk.prism(hull, 'hub-belt-mid', (0.0, 0.8, 0.0), 13.5, 13.5, 2.0, 8, hmat, color=CHARCOAL)
    sk.prism(hull, 'hub-core-hi', (0.0, 8.2, 0.0), 10.2, 9.0, 7.8, 8, hmat,
             color=CHARCOAL, bevel=0.22 if detail >= 2 else 0.0)
    sk.prism(hull, 'hub-cap', (0.0, 13.0, 0.0), 9.4, 7.8, 2.4, 8, hmat, color=GRAY_HI)
    for i in range(8):
        th = (math.pi * 0.25) * i
        c, s = math.cos(th), math.sin(th)
        sk.box(hull, f'hub-rib-{i}', (c * 12.8, 0.0, s * 12.8), (1.8, 13.4, 1.8), hmat, color=CHAR_DARK, rot_y=-th)
        if i in (2, 5, 7):
            sk.box(hull, f'hub-patch-{i}', (c * 13.1, -1.2 if i == 5 else 2.2, s * 13.1),
                   (1.2, 5.2, 5.6), hmat, color=(CARGO_RUST, CARGO_TAN, CARGO_OLIV)[i % 3], rot_y=-th)
    # Flush octagonal hub windows seated directly on the 8 flat prism faces (apothem = r * cos(pi/8))
    _radial_windows(glow, 'hub-w1', 0.0, 2.8, 0.0, 11.92, 8, 2.8, 0.78, 0.22, gmat, GLOW_AMBER, angle_offset=math.pi / 8.0)
    _radial_windows(glow, 'hub-w2', 0.0, 8.6, 0.0, 8.92, 8, 2.1, 0.68, 0.20, gmat, GLOW_WARM, angle_offset=math.pi / 8.0)

    # Signature Slate-Blue Secondhand Owner-Marked Control Block welded awkwardly on upper shoulder!
    ctl_yaw = math.radians(-26)
    cc, cs = math.cos(ctl_yaw), math.sin(ctl_yaw)
    _sbox(hull, 'owner-ctl-block', (7.8, 11.4, 6.6), (10.2, 6.8, 8.2), hmat,
          color=SLATE_BLUE, bevel=0.22, rot_y=ctl_yaw, detail=detail)
    sk.box(hull, 'owner-ctl-roof', (7.8, 15.2, 6.6), (8.0, 1.2, 6.4), hmat, color=CHARCOAL, rot_y=ctl_yaw)
    # Exact local +X face of rotated control block: sx = cx + lx*cos(a) + lz*sin(a), sz = cz - lx*sin(a) + lz*cos(a)
    sk.box(glaze, 'owner-ctl-gz', (7.8 + 5.14 * cc, 11.6, 6.6 - 5.14 * cs), (0.20, 2.2, 5.8),
           zmat, color=GLAZE_DARK, rot_y=ctl_yaw)
    p_w0 = (7.8 + 5.20 * cc - 2.4 * cs, 11.6, 6.6 - 5.20 * cs - 2.4 * cc)
    p_w1 = (7.8 + 5.20 * cc + 2.4 * cs, 11.6, 6.6 - 5.20 * cs + 2.4 * cc)
    sk.window_strip_line(glow, 'owner-ctl-w', p_w0, p_w1,
                         5 if detail >= 2 else 3, 0.20, 0.90, 0.90, gmat, GLOW_AMBER, rot_y=ctl_yaw)

    # Patched Commercial Cargo Sheds & Salvage Workshops welded haphazardly around Hub
    _sbox(hull, 'hub-shed-sw', (-12.5, 1.2, 10.2), (11.5, 7.6, 10.5), hmat,
          color=CARGO_TAN, bevel=0.14, rot_y=math.radians(-18), detail=detail)
    sk.box(hull, 'hub-shed-roof', (-12.5, 5.8, 10.2), (9.0, 2.4, 8.5), hmat, color=CARGO_RUST, rot_y=math.radians(-18))
    _sbox(hull, 'hub-shed-ne', (7.5, -1.2, -13.0), (11.0, 7.2, 9.5), hmat,
          color=CHARCOAL, bevel=0.14, rot_y=math.radians(15), detail=detail)
    sk.cyl_x(hull, 'hub-tank-ne', (7.5, 4.4, -13.0), 3.0, 10.5, 14 if detail >= 2 else 8,
             hmat, color=GRAY_HI, rot_y=math.radians(15))
    _breaker_crane(hull, glow, mats, 'hub-shoulder-crane', (-8.5, 13.2, -5.5),
                   math.radians(145), 8.5, 9.2, detail=detail)

    # Crooked Welded Comm Mast rising to y = +45.0!
    mast_base = Vector((0.0, 13.5, 0.0))
    mast_top = Vector((-3.2, 44.8, 1.8))
    _sstrut(hull, 'hub-crooked-mast', mast_base, mast_top, 3.0, hmat, color=CHARCOAL, sides=8, detail=detail)
    _sstrut(hull, 'hub-mast-needle', mast_base.lerp(mast_top, 0.55), mast_top + Vector((-0.2, 0.8, 0.1)),
            1.4, hmat, color=GRAY_HI, sides=6, detail=detail)
    for gi, (gx, gz) in enumerate(((7.2, -4.5), (-7.5, -5.5), (-5.0, 7.5))):
        _sstrut(hull, f'hub-mast-guy-{gi}', (gx, 13.0, gz), mast_base.lerp(mast_top, 0.58),
                0.78, hmat, color=CARGO_RUST if gi == 0 else CHAR_DARK, sides=4, detail=detail)
    for frac, yw, col in ((0.42, 11.5, CARGO_RUST), (0.68, 8.8, GRAY_HI), (0.85, 5.8, SLATE_BLUE)):
        mp = mast_base.lerp(mast_top, frac)
        sk.box(hull, f'hub-yard-{int(frac*100)}', (mp.x, mp.y, mp.z), (yw, 0.72, 0.72),
               hmat, color=col, rot_y=frac * 2.4)
    p_b = mast_base.lerp(mast_top, 0.92)
    sk.prism(glow, 'hub-mast-beacon', (p_b.x, p_b.y, p_b.z), 1.35, 1.35, 1.8, 8, gmat, color=GLOW_AMBER, role='emissive')

    # Rugged Ventral Reactor & Bearing Spindle descending to y = -32.2
    sk.prism(hull, 'ventral-neck', (0.0, -8.5, 0.0), 8.2, 10.6, 6.8, 8, hmat, color=CHAR_DARK)
    _sstrut(hull, 'ventral-spindle', (0.0, -7.5, 0.0), (0.0, -31.8, 0.0), 6.4, hmat, color=GRAY_MAIN, sides=8, detail=detail)
    # Heavy static spindle bearing drum at y = -21.0 so rotating hab-wheel hub rides flush with zero gap
    sk.prism(hull, 'ventral-bearing', (0.0, -21.0, 0.0), 5.6, 5.6, 4.8, 16 if detail >= 2 else 10, hmat, color=CHAR_DARK)
    for vy, col in ((-13.0, CARGO_RUST), (-16.8, CHARCOAL), (-25.5, CARGO_TAN)):
        sk.prism(hull, f'ventral-band-{int(-vy)}', (0.0, vy, 0.0), 6.8, 6.8, 1.2, 8, hmat, color=col)
    sk.prism(hull, 'ventral-cap', (0.0, -30.2, 0.0), 4.2, 6.2, 3.8, 8, hmat, color=CHAR_DARK)
    sk.prism(glow, 'ventral-lamp', (0.0, -32.4, 0.0), 1.4, 1.4, 0.9, 8, gmat, color=GLOW_AMBER, role='emissive')

    # =========================================================================
    # 2. +X DOCKING APPROACH — ASYMMETRIC SHIPBREAKER SLIPWAY (OPEN SKY OVERHEAD!)
    #    ZERO boxy smooth throat! External girder cages, clamped pipes & sheds!
    # =========================================================================
    _sbox(hull, 'slip-root-link', (20.2, -0.8, 0.0), (22.5, 10.8, 18.6), hmat, color=CHARCOAL, detail=detail)
    # Break up the throat visually with bolted steel girder ribs, clamped fuel pipes & rooftop ISO sheds!
    for ti, tx_r in enumerate((13.5, 18.5, 23.5, 28.0)):
        sk.box(hull, f'throat-rib-{ti}', (tx_r, -0.6, 0.0), (1.4, 11.8, 19.8), hmat, color=CHAR_DARK)
    for side in (-1.0, 1.0):
        _sstrut(hull, f'throat-pipe-{int(side)}', (11.0, 2.2, side * 10.0), (30.5, 2.2, side * 10.0),
                1.35, hmat, color=CARGO_RUST if side > 0 else GRAY_HI, sides=8, detail=detail)
        sk.window_strip_line(glow, f'throat-win-{int(side)}', (14.5, -1.5, side * 9.5), (27.5, -1.5, side * 9.5),
                             5 if detail >= 2 else 3, 1.2, 0.72, 0.22, gmat, GLOW_AMBER)
    _iso_container(hull, 'throat-roof-c1', (19.0, 6.4, -4.5), (7.6, 3.2, 4.4), hmat, CARGO_RUST, rot_y=0.05, detail=detail)
    _iso_container(hull, 'throat-roof-c2', (24.5, 6.4,  3.8), (7.2, 3.2, 4.4), hmat, CARGO_TAN, rot_y=-0.08, detail=detail)

    # Commercial Freight Airlock Bulkhead & Smoked-Glass Dockmaster Booth (strictly x <= 32.75!)
    _sbox(hull, 'slip-bulkhead', (30.8, 0.8, 0.0), (3.4, 14.0, 22.8), hmat, color=CHARCOAL, detail=detail)
    sk.box(hull, 'slip-bh-rust', (32.35, 6.6, 0.0), (0.6, 1.8, 21.6), hmat, color=CARGO_RUST)
    sk.box(hull, 'slip-airlock-rec', (32.35, -1.8, 0.0), (0.65, 5.6, 12.2), hmat, color=RECESS)
    sk.box(glow, 'slip-airlock-lit', (32.68, -1.8, 0.0), (0.18, 4.0, 9.8), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(hull, 'slip-ctl-box', (32.18, 3.8, 0.0), (0.9, 3.6, 11.2), hmat, color=SLATE_BLUE)
    sk.box(glaze, 'slip-ctl-gz', (32.64, 3.8, 0.0), (0.16, 2.0, 9.2), zmat, color=GLAZE_DARK)
    sk.box(glow, 'slip-ctl-lit', (32.74, 3.8, 0.0), (0.12, 0.90, 8.0), gmat, color=GLOW_WARM, role='emissive')

    # Scarred Charcoal-Steel Free-Trader Berth Deck (top strictly <= -4.90!)
    _sbox(hull, 'slip-deck-base', (51.5, -6.2, 0.0), (41.0, 1.8, 20.6), hmat, color=CHAR_DARK, detail=detail)
    _sbox(hull, 'slip-deck-slab', (48.0, -5.22, 0.0), (29.0, 0.34, 14.4), hmat, color=GRAY_MAIN, detail=detail)
    _sbox(hull, 'slip-deck-keel', (46.0, -9.2, 0.0), (28.0, 4.4, 11.0), hmat, color=CHARCOAL, detail=detail)
    sk.box(hull, 'pad-trim-n', (45.6, -5.04,  5.4), (12.4, 0.22, 0.68), hmat, color=CARGO_RUST)
    sk.box(hull, 'pad-trim-s', (45.6, -5.04, -5.4), (12.4, 0.22, 0.68), hmat, color=CARGO_RUST)
    sk.box(hull, 'pad-trim-w', (39.6, -5.04,  0.0), (0.68, 0.22, 11.4), hmat, color=CARGO_RUST)
    sk.box(hull, 'pad-trim-e', (51.6, -5.04,  0.0), (0.68, 0.22, 11.4), hmat, color=CARGO_RUST)
    sk.box(glow, 'pad-glow-n', (45.6, -4.92,  4.9), (11.2, 0.12, 0.28), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -4.92, -4.9), (11.2, 0.12, 0.28), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'pad-glow-w', (40.1, -4.92,  0.0), (0.28, 0.12, 10.0), gmat, color=GLOW_WARM, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.1, -4.92,  0.0), (0.28, 0.12, 10.0), gmat, color=GLOW_WARM, role='emissive')
    for ci, cx_l in enumerate((55.8, 60.5, 65.2, 69.8)):
        sk.box(glow, f'pad-lead-{ci}', (cx_l, -5.22, 0.0), (1.8, 0.14, 0.55), gmat, color=GLOW_WARM, role='emissive')

    # --- -Z FLANK (z <= -10.6): TOWERING CORRUGATED ISO CONTAINER CLIFF & OVERHANGING CRANES ---
    _sbox(hull, 'slip-cliff-base', (53.5, -5.6, -15.2), (43.0, 3.0, 9.2), hmat, color=CHAR_DARK, detail=detail)
    for bi, bx_c in enumerate((34.5, 44.0, 53.5, 63.0, 72.5)):
        _sstrut(hull, f'slip-rack-col-{bi}', (bx_c, -6.5, -11.4), (bx_c, 15.5, -11.4), 1.2, hmat, color=CHAR_DARK, sides=4, detail=detail)
        _sstrut(hull, f'slip-rack-back-{bi}', (bx_c, -6.5, -19.2), (bx_c, 15.5, -19.2), 1.3, hmat, color=CHARCOAL, sides=4, detail=detail)
        _sstrut(hull, f'slip-rack-tie-{bi}', (bx_c, 15.0, -11.4), (bx_c, 15.0, -19.2), 1.0, hmat, color=CHAR_DARK, sides=4, detail=detail)
    _sstrut(hull, 'slip-rack-beam-hi', (34.5, 15.0, -11.4), (72.5, 15.0, -11.4), 1.2, hmat, color=GRAY_MAIN, sides=4, detail=detail)
    r_sl = sk.rng(5543)
    cliff_tiers = (
        (-2.2, (37.5, 45.5, 53.5, 61.5, 69.5)),
        ( 1.2, (36.8, 44.8, 52.8, 60.8, 68.8)),
        ( 4.6, (38.2, 46.2, 54.2, 62.2, 70.0)),
        ( 8.0, (37.5, 45.5, 54.0, 62.5)),
        (11.4, (39.0, 48.0, 57.0)),
    )
    sc_i = 0
    for ty_c, xs in cliff_tiers:
        for cx_c in xs:
            sc_i += 1
            col = ISO_PALETTE[int(r_sl() * len(ISO_PALETTE)) % len(ISO_PALETTE)]
            _iso_container(hull, f'slip-iso-f-{sc_i}', (cx_c, ty_c, -13.3), (7.6, 3.2, 4.2),
                           hmat, col, detail=detail)
            if detail >= 2 and (sc_i % 2 == 0 or ty_c < 4.0):
                col2 = ISO_PALETTE[int(r_sl() * len(ISO_PALETTE)) % len(ISO_PALETTE)]
                _iso_container(hull, f'slip-iso-b-{sc_i}', (cx_c + 0.6, ty_c, -17.5), (7.2, 3.2, 4.2),
                               hmat, col2, detail=detail)
    sk.box(glow, 'slip-cliff-strip', (53.5, -3.5, -10.9), (38.0, 0.42, 0.20), gmat, color=GLOW_AMBER, role='emissive')
    sk.window_strip_line(glow, 'slip-cliff-lamps', (37.0, 6.2, -10.9), (68.0, 6.2, -10.9),
                         7 if detail >= 2 else 4, 1.3, 0.60, 0.22, gmat, GLOW_WARM)
    _breaker_crane(hull, glow, mats, 'slip-cliff-crane-1', (42.5, 13.0, -15.0), math.radians(72), 8.5, 11.0, detail=detail)
    _breaker_crane(hull, glow, mats, 'slip-cliff-crane-2', (59.5, 12.8, -15.5), math.radians(105), 9.0, 11.5, detail=detail)

    # --- +Z FLANK (z >= +11.6): OPEN SKELETAL FUEL-PIPE BOOM & TETHERED AMBER MARKER BUOYS ---
    _sstrut(hull, 'slip-pipe-hi', (31.5, -1.6, 13.8), (76.0, -1.6, 13.8), 1.35, hmat, color=GRAY_HI, sides=8, detail=detail)
    _sstrut(hull, 'slip-pipe-lo', (31.5, -3.8, 13.8), (76.0, -3.8, 13.8), 1.45, hmat, color=CARGO_RUST, sides=8, detail=detail)
    _sstrut(hull, 'slip-pipe-out', (31.5, -2.8, 16.4), (74.0, -2.8, 16.4), 0.95, hmat, color=CHARCOAL, sides=6, detail=detail)
    for bi, bx_b in enumerate((36.0, 45.6, 55.5, 65.5, 74.5)):
        _sstrut(hull, f'slip-boom-out-{bi}', (min(bx_b, 71.0), -6.2, 9.8), (bx_b, -5.8, 14.2),
                1.15, hmat, color=CHAR_DARK, sides=4, detail=detail)
        _sstrut(hull, f'slip-boom-post-{bi}', (bx_b, -6.0, 14.0), (bx_b, -1.2, 14.0),
                1.05, hmat, color=CHARCOAL, sides=4, detail=detail)
        _sstrut(hull, f'slip-boom-tie-{bi}', (bx_b, -2.8, 13.8), (min(bx_b, 74.0), -2.8, 16.4),
                0.75, hmat, color=CHAR_DARK, sides=4, detail=detail)
    for mi, mx_b in enumerate((39.5, 48.5, 57.5, 66.5, 75.5)):
        top_y = 2.6 + (mi % 2) * 1.4
        mz = 13.8 + (mi % 2) * 1.4
        _sstrut(hull, f'slip-buoy-arm-{mi}', (mx_b, -1.6, 13.8), (mx_b, top_y, mz),
                0.68, hmat, color=CHARCOAL, sides=5, detail=detail)
        sk.prism(hull, f'slip-buoy-body-{mi}', (mx_b, top_y + 0.4, mz), 1.25, 1.05, 1.8, 6,
                 hmat, color=CARGO_RUST if mi % 2 == 0 else SLATE_BLUE)
        sk.prism(glow, f'slip-buoy-lamp-{mi}', (mx_b, top_y + 1.8, mz), 0.85, 0.85, 1.25, 6,
                 gmat, color=GLOW_AMBER if mi % 2 == 0 else GLOW_WARM, role='emissive')

    # =========================================================================
    # 3. CLAMPED SHIPBREAKER FREIGHTER WRECK (Tethered to Hub @ (-54, +6, -36))
    # =========================================================================
    _build_clamped_freighter_wreck(hull, glow, glaze, mats, detail=detail)

    # =========================================================================
    # 4. FIVE FRONTIER SUB-MODULES UNIFIED BY SPACEFRAME TRUSSES, PIPES & TUBES!
    #    Every connector stays clear of +X docking canyon AND rotating hab-wheel!
    # =========================================================================
    _build_iso_jenga_cluster(hull, glow, glaze, mats, detail=detail)
    _build_propellant_tank_farm(hull, glow, mats, detail=detail)
    _build_drifter_barge_alpha(hull, glow, glaze, mats, detail=detail)
    _build_drifter_barge_beta(hull, glow, glaze, mats, detail=detail)
    _build_high_salvage_pontoon(hull, glow, glaze, mats, detail=detail)

    # Link 1: Hub-SW <-> ISO Container Jenga Cluster (cargo-tramway truss + upper cableway, y >= 1.5!)
    _industrial_link(hull, glow, mats, 'link-hub-jenga',
                     (-12.0, 1.5, 10.0), (-38.5, 1.5, 48.0),
                     4.4, 3.8, 2.4, CHAR_DARK, GRAY_MAIN, CARGO_RUST, detail=detail)
    _sstrut(hull, 'link-hub-jenga-hi', (-6.0, 9.5, 6.0), (-36.5, 10.0, 44.0),
            1.35, hmat, color=CHARCOAL, sides=6, detail=detail)

    # Link 2: Hub-NE <-> Propellant Sphere Tank Farm (cryo-pipe bridge + service truss, y in [-7.5, -2.0] > wheel!)
    _industrial_link(hull, glow, mats, 'link-hub-tfarm',
                     (6.5, -2.5, -12.5), (6.0, -7.5, -54.0),
                     4.4, 3.6, 2.2, CHAR_DARK, GRAY_MAIN, CARGO_TAN, detail=detail, add_pipes=True)

    # Link 3: Hub & ISO Jenga <-> Drifter Salvage Barge Alpha (umbilical truss + cargo gantry, z >= 9.0!)
    _industrial_link(hull, glow, mats, 'link-hub-bargea',
                     (7.5, 10.5, 8.5), (12.0, 15.0, 56.5),
                     3.8, 3.2, 2.2, CHARCOAL, SLATE_BLUE, CARGO_RUST, detail=detail)
    _industrial_link(hull, glow, mats, 'link-jenga-bargea',
                     (-31.0, 16.5, 51.0), (9.0, 16.2, 58.8),
                     3.4, 2.8, 1.8, CHAR_DARK, GRAY_HI, CARGO_OLIV, detail=detail)

    # Link 4: Hub-SW & ISO Jenga <-> Drifter Salvage Barge Beta (above wheel y >= -12 & outer truss r > 55!)
    _industrial_link(hull, glow, mats, 'link-hub-bargeb',
                     (-14.5, -0.5, 10.5), (-61.0, -11.5, 15.0),
                     4.0, 3.4, 2.2, CHAR_DARK, CARGO_RUST, CHARCOAL, detail=detail)
    _industrial_link(hull, glow, mats, 'link-jenga-bargeb',
                     (-44.0, 1.0, 44.0), (-63.5, -12.0, 17.0),
                     3.4, 3.0, 1.8, CHARCOAL, GRAY_MAIN, CARGO_TAN, detail=detail)

    # Link 5: -Z Slipway Container Cliff & Tank Farm <-> High-Orbit Salvage Pontoon (strictly z <= -15!)
    _industrial_link(hull, glow, mats, 'link-slip-pont',
                     (44.0, 14.5, -15.5), (44.0, 23.5, -42.5),
                     4.2, 3.8, 2.4, CHAR_DARK, CHARCOAL, CARGO_RUST, detail=detail)
    _sstrut(hull, 'link-slip-pont-brace', (44.0, -4.5, -19.0), (44.0, 22.0, -39.0),
            1.8, hmat, color=GRAY_MAIN, sides=6, detail=detail)
    _industrial_link(hull, glow, mats, 'link-tfarm-pont',
                     (13.0, 0.5, -56.5), (41.0, 21.8, -44.0),
                     3.4, 2.8, 1.8, CHAR_DARK, GRAY_HI, CARGO_RUST, detail=detail, add_pipes=True)

    # =========================================================================
    # 5. ROTATING COBBLED SECONDHAND CENTRIFUGAL HAB-WHEEL (RIMWARD_RING_GROUP)
    #    ring_y = -21.0, r = 38.0, local y in [-4.0, +4.0] -> station y in [-25, -17]
    # =========================================================================
    ring_y = -21.0
    ring_r = 38.0
    r_segs = 44 if detail >= 3 else (30 if detail == 2 else 16)

    sk.ring_tube(rhull, 'hab-hub', (0.0, 0.0, 0.0), 6.2, 2.8, 3.8, hmat, color=CHARCOAL, segs=16 if detail >= 2 else 10)
    sk.ring_tube(rhull, 'hab-rim-core', (0.0, 0.0, 0.0), ring_r, 3.2, 2.4, hmat, color=GRAY_MAIN, segs=r_segs, bevel=0.16 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'hab-rim-rail', (0.0, -1.45, 0.0), ring_r, 2.4, 0.55, hmat, color=CHAR_DARK, segs=r_segs)
    sk.ring_tube(rhull, 'hab-rim-pipe', (0.0, 1.55, 0.0), ring_r - 1.2, 0.85, 0.85, hmat, color=CARGO_RUST, segs=r_segs)

    for si, deg in enumerate((15.0, 88.0, 152.0, 224.0, 298.0)):
        th = math.radians(deg)
        c, s = math.cos(th), math.sin(th)
        sk.truss_span(rhull, f'hab-spoke-{si}',
                      (c * 6.2, 0.0, s * 6.2), (c * (ring_r - 1.0), 0.0, s * (ring_r - 1.0)),
                      2.4, 2.0, 6 if detail >= 3 else (4 if detail == 2 else 3),
                      0.44, hmat, color=CHAR_DARK if si % 2 == 0 else CARGO_RUST, detail=detail)

    r_wh = sk.rng(6619)
    for i in range(12):
        th = (2.0 * math.pi) * (i / 12.0)
        c, s = math.cos(th), math.sin(th)
        px, pz = c * ring_r, s * ring_r
        pcol = ISO_PALETTE[i % len(ISO_PALETTE)]
        if i % 3 == 0:
            sk.cyl_z(rhull, f'hab-drum-{i}', (px, 0.2, pz), 2.7, 9.6, 12 if detail >= 2 else 6,
                     hmat, color=pcol, rot_y=-th)
            sk.box(rglow, f'hab-dlit-{i}', (c * (ring_r + 2.75), 0.2, s * (ring_r + 2.75)),
                   (0.20, 0.72, 5.2), gmat, color=GLOW_AMBER, role='emissive', rot_y=-th)
        elif i % 3 == 1:
            sk.box(rhull, f'hab-box-{i}', (px, 0.0, pz), (5.8, 4.2, 9.0), hmat,
                   color=pcol, bevel=0.16 if detail >= 2 else 0.0, rot_y=-th)
            sk.box(rhull, f'hab-patch-{i}', (px, 2.45, pz), (3.8, 0.9, 5.6), hmat,
                   color=CARGO_RUST if pcol != CARGO_RUST else GRAY_HI, rot_y=-th + 0.08)
            sk.box(rglaze, f'hab-gz-{i}', (c * (ring_r + 2.95), 0.0, s * (ring_r + 2.95)),
                   (0.18, 1.4, 5.4), zmat, color=GLAZE_DARK, rot_y=-th)
            sk.box(rglow, f'hab-blit-{i}', (c * (ring_r + 3.05), 0.0, s * (ring_r + 3.05)),
                   (0.16, 0.72, 4.2), gmat, color=GLOW_WARM, role='emissive', rot_y=-th)
        else:
            sk.box(rhull, f'hab-iso1-{i}', (px, -1.0, pz), (5.0, 2.4, 8.2), hmat, color=pcol, rot_y=-th)
            sk.box(rhull, f'hab-iso2-{i}', (px,  1.5, pz), (4.6, 2.2, 7.0), hmat,
                   color=SLATE_BLUE if i == 2 else CARGO_TAN, rot_y=-th - 0.06)
            tilt = (r_wh() - 0.5) * 0.45
            _patchwork_solar_wing(rhull, mats, f'hab-sol-{i}', (c * (ring_r + 2.2), 0.0, s * (ring_r + 2.2)),
                                  (c, 0.0, s), 8.2, 4.6, tilt, 7000 + i * 31, detail=min(detail, 2))

    return {'ring_y': ring_y, 'beacon_pos': (-3.4, 45.8, 1.9), 'mega': True}
