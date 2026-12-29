"""Lamplighter Guild orbital mega-station — Colossal Open-Well Torus Gate-Drydock & Spare-Parts Boneyard.

Visual charter: docs/FactionExamples/10-lamplighter-guild-station.png
Palette harmony: scripts/ship_skins/lamplighter.py & src/game/faction-style.js
  - Soot-black service steel: #282522 / #3C3833 / #1A1816 / #12100E
  - Weathered utility yellow: #DBA83A / #B48628
  - Cobalt diagnostic panels: #4F84DA / #6AA8FF (HDR), #3B64A8 (glaze)
  - Warm practical worklamps: #FFC468 / #E89C3A

Bespoke Archetype — Monumental Single Open-Well Drydock Torus & Flat Spare-Parts Yard:
  1. Colossal Hollow-Well Circular Gate-Service Drydock Torus centered at (-12, +1, 0)
     with major_r = 38.0, radial_w = 11.5, height = 10.5 (outer x <= +32.5, massive
     100%-UNOBSTRUCTED open hollow central drydock well inner_r ~ 32.0 big enough to
     assemble Jump Gates!):
       - Alternating weathered utility-yellow & soot-black armor blocks, heavy black
         transverse rib arches, inner radial drydock clamping arms, inner & outer
         glowing warm-amber worklamp galleries, and 6 cobalt diagnostic booths.
       - 4 giant inward-cantilevered yellow Overhead Gantry Cranes reaching over the
         open hollow drydock well.
       - ONE soaring off-center Guild Lighthouse Beacon Tower rising off the rim at
         (-38, +6.5, -24) up to y = +50.0 (beacon_y = 51.0) with Fresnel lantern crown.
  2. Massive Asymmetric Flat Spare-Parts Staging Deck & Gate-Ring Boneyard hugging
     the OUTSIDE of the -X and -Z torus flanks (100% outside the open inner well!),
     deck at y = -6..-10.5 with deep keel trusses to y = -32, densely packed with
     4 giant standing & lying-flat Spare Jump-Gate Ring Segments, ribbed capacitor
     drums, steel decking ribs, pipe manifolds, cobalt repair bays, and yard cranes.
  3. Open Industrial +X Gate-Slipway Pier projecting straight off the +X torus rim
     (x = +31..+77), with illuminated Guild Service Berth Pad at (45.6, -5.05, 0.0),
     flanked by open-truss crane towers at |z| >= 11.5 and high cantilevered hoist
     arms (y >= +13.0) with open starlit sky above the slipway!
  4. Rotating Under-Drydock Traveling Calibration Carriage Ring (RIMWARD_RING_GROUP
     at ring_y = -18.0, r = 46.0, local y in [-3.8, +3.8]) carrying 10 traveling
     yellow gantry hoists & warm worklamps orbiting cleanly beneath the drydock!
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

# Exact Lamplighter palette harmony
SOOT       = '#282522'
SOOT_HI    = '#3C3833'
SOOT_DARK  = '#1A1816'
RECESS     = '#12100E'
YELLOW     = '#DBA83A'
YELLOW_DIM = '#B48628'
COBALT     = '#4F84DA'
GLOW_LAMP  = '#FFC468'
GLOW_AMBER = '#E89C3A'
GLOW_BLUE  = '#6AA8FF'
GLAZE_BLUE = '#3B64A8'


# ---------------------------------------------------------------------------
# Subdivided structural helpers
# ---------------------------------------------------------------------------

def _sbox(parts, name, loc, size, mat, color=None, role='hull',
          bevel=0.0, rot_y=0.0, rot_euler=None, detail=3, step=2.8):
    use_bevel = bevel if detail >= 2 else 0.0
    if detail < 3 or max(size) <= step * 1.15:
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
        if span > step * 1.15:
            n_cuts = int(math.ceil(span / step)) - 1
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


def _sprism(parts, name, loc, r_bot, r_top, height, sides, mat,
            color=None, role='hull', bevel=0.0, rot_y=0.0, detail=3, step=2.8):
    use_bevel = bevel if detail >= 2 else 0.0
    if detail < 3 or height <= step * 1.15:
        return sk.prism(parts, name, loc, r_bot, r_top, height, sides, mat,
                        color=color, role=role, bevel=use_bevel, rot_y=rot_y)
    r1, r2, h = max(0.01, float(r_bot)), max(0.01, float(r_top)), max(0.02, float(height))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=max(3, int(sides)),
                          radius1=r1, radius2=r2, depth=h)
    if use_bevel > 0.0:
        safe = min(float(use_bevel), min(r1, r2, h) * 0.34)
        if safe > 1e-4:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                            segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    n_cuts = int(math.ceil(h / step)) - 1
    for ci in range(1, n_cuts + 1):
        zpos = -h * 0.5 + h * (ci / float(n_cuts + 1))
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                               plane_co=(0.0, 0.0, zpos), plane_no=(0.0, 0.0, 1.0),
                               clear_inner=False, clear_outer=False)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=sk.brot_y(rot_y))
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _sstrut(parts, name, p0, p1, thickness, mat, color=None, role='hull',
            sides=6, detail=3, step=2.2):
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
    if length > step:
        n_cuts = int(math.ceil(length / step)) - 1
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


def _radial_windows(glow, name, cx, cy, cz, radius, count, win_w, win_h, win_d, mat, color, offset=0.0):
    for i in range(int(count)):
        th = offset + (2.0 * math.pi) * (i / float(count))
        x = cx + radius * math.cos(th)
        z = cz + radius * math.sin(th)
        sk.box(glow, f'{name}-{i}', (x, cy, z), (win_d, win_h, win_w),
               mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


# ---------------------------------------------------------------------------
# Lamplighter architectural modules
# ---------------------------------------------------------------------------

def _gantry_crane(hull, glow, mats, name, base_loc, inward_rad, height, jib_len, detail=3):
    """Giant open-truss weathered utility-yellow & soot-black orbital drydock gantry crane."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    dx, dz = math.cos(inward_rad), math.sin(inward_rad)
    # Deep steel pedestal embeds >= 1.2u into torus/yard/curb deck
    sk.box(hull, f'{name}-ped', (bx, by + 0.5, bz), (4.8, 4.4, 4.8), hmat,
           color=SOOT_HI, bevel=0.14 if detail >= 2 else 0.0, rot_y=-inward_rad)
    # Open lattice steel tower legs (embedded cleanly into both pedestal & overhead jib!)
    if detail >= 2:
        sk.truss_span(hull, f'{name}-tr', (bx, by + 1.2, bz), (bx, by + height + 1.2, bz),
                      2.6, 2.6, 4 if detail >= 3 else 2, 0.54, hmat, color=SOOT, detail=detail)
    else:
        _sbox(hull, f'{name}-col', (bx, by + 1.2 + height * 0.50, bz), (2.6, height + 1.2, 2.6),
              hmat, color=SOOT, rot_y=-inward_rad, detail=detail)
    # Yellow operator control cabin & warm floodlit window
    sk.box(hull, f'{name}-cab', (bx + dx * 1.6, by + height - 1.5, bz + dz * 1.6),
           (3.2, 2.6, 3.0), hmat, color=YELLOW, bevel=0.10 if detail >= 2 else 0.0, rot_y=-inward_rad)
    sk.box(glow, f'{name}-cabw', (bx + dx * 3.25, by + height - 1.5, bz + dz * 3.25),
           (0.18, 1.0, 2.0), gmat, color=GLOW_LAMP, role='emissive', rot_y=-inward_rad)
    # Long cantilevered yellow overhead jib + counterweight tail
    jx = bx + dx * (jib_len * 0.36)
    jz = bz + dz * (jib_len * 0.36)
    _sbox(hull, f'{name}-jib', (jx, by + height + 0.9, jz), (jib_len, 1.9, 2.2),
          hmat, color=YELLOW, bevel=0.10, rot_y=-inward_rad, detail=detail)
    sk.box(hull, f'{name}-jtop', (jx, by + height + 2.0, jz), (jib_len * 0.86, 0.55, 1.3),
           hmat, color=SOOT_DARK, rot_y=-inward_rad)
    cwx, cwz = bx - dx * (jib_len * 0.24), bz - dz * (jib_len * 0.24)
    sk.box(hull, f'{name}-cw', (cwx, by + height + 0.6, cwz), (4.0, 2.6, 3.2),
           hmat, color=SOOT_HI, bevel=0.10 if detail >= 2 else 0.0, rot_y=-inward_rad)
    _sstrut(hull, f'{name}-tie', (bx, by + height + 4.4, bz),
            (bx + dx * (jib_len * 0.68), by + height + 1.8, bz + dz * (jib_len * 0.68)),
            0.55, hmat, color=SOOT_DARK, sides=4, detail=detail)
    _sstrut(hull, f'{name}-tie-b', (bx, by + height + 4.4, bz),
            (cwx, by + height + 1.8, cwz), 0.50, hmat, color=SOOT_DARK, sides=4, detail=detail)
    _sprism(hull, f'{name}-mast', (bx, by + height + 2.6, bz), 0.9, 0.4, 4.0, 4, hmat,
            color=YELLOW_DIM, detail=detail)
    tx = bx + dx * (jib_len * 0.72)
    tz = bz + dz * (jib_len * 0.72)
    sk.box(hull, f'{name}-trol', (tx, by + height - 0.8, tz), (2.4, 1.6, 2.2),
           hmat, color=SOOT_HI, rot_y=-inward_rad)
    sk.box(glow, f'{name}-spot', (tx, by + height - 1.68, tz), (1.4, 0.28, 1.4),
           gmat, color=GLOW_LAMP, role='emissive')


def _lighthouse_tower(hull, glow, glaze, mats, name, base_loc, shaft_h, base_r, detail=3):
    """Soaring Guild Lighthouse Beacon Tower with glowing warm-amber Fresnel lantern crown."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    _sprism(hull, f'{name}-base', (bx, by + shaft_h * 0.14, bz), base_r * 1.25, base_r * 0.98,
            shaft_h * 0.34, 8, hmat, color=SOOT, bevel=0.18, detail=detail)
    _sprism(hull, f'{name}-sh1', (bx, by + shaft_h * 0.45, bz), base_r * 0.94, base_r * 0.70,
            shaft_h * 0.38, 8, hmat, color=SOOT_HI, bevel=0.14, detail=detail)
    # Upper shaft extends solidly into catwalk deck (zero floating gap at any height or LOD!)
    sh2_bot = by + shaft_h * 0.58
    sh2_top = by + shaft_h + 0.55
    _sprism(hull, f'{name}-sh2', (bx, (sh2_bot + sh2_top) * 0.5, bz), base_r * 0.70, base_r * 0.58,
            sh2_top - sh2_bot, 8, hmat, color=SOOT, detail=detail)
    for frac, col, gcol in ((0.28, YELLOW, GLOW_LAMP), (0.52, COBALT, GLOW_BLUE), (0.76, YELLOW, GLOW_AMBER)):
        rr = base_r * (1.16 - frac * 0.52)
        gy = by + shaft_h * frac
        sk.prism(hull, f'{name}-gal-{int(frac*100)}', (bx, gy, bz), rr * 1.15, rr * 1.10, 1.4,
                 8, hmat, color=col, bevel=0.06 if detail >= 2 else 0.0)
        # Octagonal flat-face apothem = 1.12 * 0.924 * rr = 1.035 * rr; embed flush!
        _radial_windows(glow, f'{name}-gw-{int(frac*100)}', bx, gy, bz, rr * 1.04,
                        8 if detail >= 2 else 4, rr * 0.42, 0.56, 0.42, gmat, gcol)
    ly = by + shaft_h
    sk.prism(hull, f'{name}-catwalk', (bx, ly, bz), base_r * 0.88, base_r * 0.88, 1.10, 8, hmat, color=YELLOW)
    # Diagonal corbel brackets bracing the overhanging catwalk onto the shaft (ALL LODs!)
    for bi in range(4):
        th_c = (math.pi * 0.5) * bi + math.pi * 0.25
        sk.strut(hull, f'{name}-corb{bi}',
                 (bx + math.cos(th_c) * (base_r * 0.52), ly - 2.0, bz + math.sin(th_c) * (base_r * 0.52)),
                 (bx + math.cos(th_c) * (base_r * 0.80), ly - 0.1, bz + math.sin(th_c) * (base_r * 0.80)),
                 0.45, hmat, color=SOOT_DARK, sides=4)
    # Internal structural steel core + exterior cage mullions ALWAYS present across ALL 3 LODs!
    sk.prism(hull, f'{name}-lcore', (bx, ly + 2.4, bz), base_r * 0.22, base_r * 0.22, 5.2,
             6, hmat, color=SOOT_DARK)
    sk.prism(glow, f'{name}-lantern', (bx, ly + 2.4, bz), base_r * 0.56, base_r * 0.56, 4.2,
             12 if detail >= 2 else 8, gmat, color=GLOW_LAMP, role='emissive')
    n_mul = 6 if detail >= 2 else 4
    for i in range(n_mul):
        th = (2.0 * math.pi) * (i / float(n_mul))
        mx, mz = bx + math.cos(th) * (base_r * 0.62), bz + math.sin(th) * (base_r * 0.62)
        sk.prism(hull, f'{name}-mul{i}', (mx, ly + 2.4, mz), 0.26, 0.26, 5.0, 4, hmat, color=SOOT_DARK)
    sk.dome(hull, f'{name}-dome', (bx, ly + 4.3, bz), base_r * 0.78, base_r * 0.68, hmat,
            color=SOOT_HI, u_segs=12 if detail >= 2 else 8, v_rings=4)
    tip_base = ly + 4.2 + base_r * 0.64
    _sprism(hull, f'{name}-needle', (bx, tip_base + 3.0, bz), 0.44, 0.08, 7.2, 6, hmat,
            color=YELLOW, detail=detail)
    sk.prism(glow, f'{name}-tip-l', (bx, tip_base + 6.2, bz), 0.48, 0.48, 0.90, 8, gmat,
             color=GLOW_LAMP, role='emissive')


def _standing_spare_ring(hull, glow, mats, name, loc, radius, depth, rot_y=0.0, detail=3):
    """Massive standing circular yellow-and-black Spare Jump-Gate Ring Segment locked in A-frame yard cradle."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    segs = 24 if detail >= 3 else (16 if detail >= 2 else 10)
    bm = bmesh.new()
    ri = radius * 0.74
    ro = radius
    hd = depth * 0.5
    prof = [(ri, -hd), (ro, -hd), (ro, hd), (ri, hd)]
    rings = []
    for i in range(segs):
        th = (2.0 * math.pi) * (i / float(segs))
        c, s = math.cos(th), math.sin(th)
        rings.append([bm.verts.new((r * c, y_d, r * s)) for (r, y_d) in prof])
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for j in range(4):
            j2 = (j + 1) % 4
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    obj = sk._make_mesh_obj(f'{name}-ring', bm, loc=(cx, cy + radius * 0.88, cz), rot=sk.brot_y(rot_y))
    sk._apply_box_uv(obj)
    sk._tag(hull, obj, f'{name}-ring', hmat, SOOT_HI, 'hull')
    # Heavy embedded drydock crib & A-frame side clamp trusses gripping the standing ring!
    sk.box(hull, f'{name}-cradle', (cx, cy + 0.6, cz), (radius * 1.55, 3.0, depth * 1.35),
           hmat, color=SOOT_DARK, bevel=0.14 if detail >= 2 else 0.0, rot_y=rot_y)
    dx, dz = math.cos(-rot_y), math.sin(-rot_y)
    px_n, pz_n = -dz, dx
    for side in (-1.0, 1.0):
        for end in (-1.0, 1.0):
            # Angled steel clamp stanchion bracing ring cheeks down into yard cradle (ALL LODs!)
            p_base = (cx + dx * (radius * 0.72 * end) + px_n * (depth * 0.62 * side),
                      cy - 0.4,
                      cz + dz * (radius * 0.72 * end) + pz_n * (depth * 0.62 * side))
            p_grip = (cx + dx * (radius * 0.86 * end) + px_n * (depth * 0.35 * side),
                      cy + radius * 0.56,
                      cz + dz * (radius * 0.86 * end) + pz_n * (depth * 0.35 * side))
            sk.strut(hull, f'{name}-clmp-{int(side)}-{int(end)}', p_base, p_grip, 0.75,
                     hmat, color=YELLOW_DIM, sides=4)
    for bi in range(8 if detail >= 2 else 4):
        ang = (2.0 * math.pi) * (bi / float(8 if detail >= 2 else 4))
        rx = cx + dx * (radius * 0.90 * math.cos(ang))
        rz = cz + dz * (radius * 0.90 * math.cos(ang))
        ry = cy + radius * 0.88 + radius * 0.90 * math.sin(ang)
        sk.box(hull, f'{name}-yrib{bi}', (rx, ry, rz), (2.1, 2.1, depth * 1.08),
               hmat, color=YELLOW if bi % 2 == 0 else SOOT_DARK, rot_y=rot_y)
    sk.box(glow, f'{name}-lamp', (cx, cy + radius * 1.82, cz), (1.4, 0.42, depth * 0.7),
           gmat, color=GLOW_AMBER, role='emissive', rot_y=rot_y)


def _capacitor_drum(hull, glow, mats, name, loc, radius, length, rot_y=0.0, detail=3):
    """Horizontal ribbed utility-yellow & soot-black Jump-Gate Capacitor Drum on yard cradle."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    segs = 14 if detail >= 2 else 8
    sk.cyl_x(hull, f'{name}-body', (cx, cy + radius, cz), radius, length, segs,
             hmat, color=SOOT_HI, bevel=0.10 if detail >= 2 else 0.0, rot_y=rot_y)
    dx, dz = math.cos(-rot_y), math.sin(-rot_y)
    for fi, frac in enumerate((-0.34, 0.0, 0.34)):
        ox, oz = cx + dx * (length * frac), cz + dz * (length * frac)
        sk.cyl_x(hull, f'{name}-rib{fi}', (ox, cy + radius, oz), radius * 1.10, length * 0.16,
                 segs, hmat, color=YELLOW if fi != 1 else COBALT, rot_y=rot_y)
    sk.box(hull, f'{name}-cradle', (cx, cy + 0.65, cz), (length * 0.82, 1.5, radius * 1.6),
           hmat, color=SOOT_DARK, rot_y=rot_y)
    sk.box(glow, f'{name}-ind', (cx, cy + radius * 2.04, cz), (length * 0.45, 0.22, 0.55),
           gmat, color=GLOW_LAMP, role='emissive', rot_y=rot_y)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. COLOSSAL HOLLOW-WELL CIRCULAR GATE-SERVICE DRYDOCK TORUS
    #    Centered at (-12.0, +1.0, 0.0), major_r = 38.0, radial_w = 11.5, h = 10.5
    #    Outer x reaches +31.75 (clear of x = 33.5!); Inner open well r = 32.25
    #    100% OPEN & UNOBSTRUCTED hollow drydock center!
    # =========================================================================
    tcx, tcy, tcz = -12.0, 1.0, 0.0
    major_r = 38.0
    t_segs = 72 if detail >= 3 else (40 if detail >= 2 else 22)

    sk.ring_tube(hull, 'torus-keel', (tcx, tcy - 3.6, tcz), major_r, 11.4, 3.6, hmat,
                 color=SOOT_DARK, segs=t_segs, bevel=0.30 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'torus-mid',  (tcx, tcy + 0.4, tcz), major_r, 10.4, 4.6, hmat,
                 color=SOOT, segs=t_segs, bevel=0.26 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'torus-deck', (tcx, tcy + 4.0, tcz), major_r, 9.2, 2.8, hmat,
                 color=SOOT_HI, segs=t_segs, bevel=0.20 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'torus-in-lip', (tcx, tcy + 5.6, tcz), major_r - 3.8, 1.6, 0.9, hmat,
                 color=YELLOW_DIM, segs=t_segs)
    sk.ring_tube(hull, 'torus-out-lip', (tcx, tcy + 5.6, tcz), major_r + 3.8, 1.4, 0.8, hmat,
                 color=SOOT_DARK, segs=t_segs)
    # Outer industrial maintenance catwalk ring wrapping outside torus belly
    sk.ring_tube(hull, 'torus-catwalk', (tcx, tcy - 1.2, tcz), major_r + 6.2, 1.8, 1.0, hmat,
                 color=SOOT_HI, segs=t_segs)

    # 24 Alternating Weathered Utility-Yellow & Soot-Black Armor Blocks + Transverse Rib-Arches
    # + 12 Inner Drydock Gate-Stabilizer Clamps facing into the open hollow well!
    n_arc = 24 if detail >= 2 else 12
    for i in range(n_arc):
        th = (2.0 * math.pi) * (i / float(n_arc))
        c, s = math.cos(th), math.sin(th)
        out_r = major_r + 4.4
        rx, rz = tcx + c * major_r, tcz + s * major_r
        ox, oz = tcx + c * out_r, tcz + s * out_r
        is_yel = (i % 2 == 0)
        sk.box(hull, f'torus-top-{i}', (rx, tcy + 5.6, rz), (7.6, 0.85, 7.2), hmat,
               color=YELLOW if is_yel else SOOT_HI, bevel=0.10 if detail >= 2 else 0.0, rot_y=-th)
        if detail >= 2 and i % 3 == 1:
            # Stepped rooftop machinery deckhouse breaking up the flat torus top
            sk.box(hull, f'torus-mach-{i}', (rx, tcy + 6.6, rz), (4.6, 1.4, 5.2), hmat,
                   color=SOOT_DARK, bevel=0.08, rot_y=-th)
            sk.box(glow, f'torus-machl-{i}', (tcx + c * (major_r - 2.4), tcy + 6.6, tcz + s * (major_r - 2.4)),
                   (0.20, 0.55, 3.0), gmat, color=GLOW_LAMP, role='emissive', rot_y=-th)
        if ox < 31.0:
            sk.box(hull, f'torus-out-{i}', (ox, tcy + 0.6, oz), (2.4, 4.4, 7.6), hmat,
                   color=YELLOW_DIM if is_yel else SOOT_HI, bevel=0.12 if detail >= 2 else 0.0, rot_y=-th)
        # Inner drydock gate-alignment clamp stubs protruding 2.8u into the hollow well!
        if detail >= 2 and i % 2 == 0:
            ix, iz = tcx + c * (major_r - 6.6), tcz + s * (major_r - 6.6)
            sk.box(hull, f'torus-clamp-{i}', (ix, tcy + 0.4, iz), (3.4, 2.2, 2.4), hmat,
                   color=YELLOW_DIM if i % 4 == 0 else SOOT_HI, rot_y=-th)
            sk.box(glow, f'torus-clampl-{i}', (tcx + c * (major_r - 8.35), tcy + 0.4, tcz + s * (major_r - 8.35)),
                   (0.22, 0.80, 1.2), gmat, color=GLOW_LAMP, role='emissive', rot_y=-th)
        rib_th = th + (math.pi / float(n_arc))
        rc, rs = math.cos(rib_th), math.sin(rib_th)
        if tcx + rc * (major_r + 5.6) < 32.5:
            sk.box(hull, f'torus-rib-{i}', (tcx + rc * major_r, tcy + 1.0, tcz + rs * major_r),
                   (12.2, 9.8, 1.35), hmat, color=SOOT_DARK, rot_y=-rib_th)

    # Dense Inner & Outer Glowing Warm-Amber Worklamp Galleries (embedded flush across all 3 LODs!)
    _radial_windows(glow, 'torus-out-w1', tcx, tcy + 1.2, tcz, major_r + 5.15,
                    48 if detail >= 3 else (28 if detail >= 2 else 14),
                    1.75, 0.55, 0.95, gmat, GLOW_LAMP)
    _radial_windows(glow, 'torus-out-w2', tcx, tcy - 2.6, tcz, major_r + 5.25,
                    36 if detail >= 3 else (20 if detail >= 2 else 12),
                    1.90, 0.55, 0.95, gmat, GLOW_AMBER)
    _radial_windows(glow, 'torus-in-w1', tcx, tcy + 1.8, tcz, major_r - 5.05,
                    40 if detail >= 3 else (24 if detail >= 2 else 12),
                    1.90, 0.72, 0.75, gmat, GLOW_LAMP)
    _radial_windows(glow, 'torus-in-w2', tcx, tcy - 2.2, tcz, major_r - 5.30,
                    32 if detail >= 3 else (18 if detail >= 2 else 10),
                    1.80, 0.65, 0.75, gmat, GLOW_AMBER)

    # 6 Cobalt Diagnostic Control Booths perched around the torus rim!
    for bi, deg in enumerate((38, 95, 152, 208, 265, 322)):
        th = math.radians(deg)
        c, s = math.cos(th), math.sin(th)
        bx, bz = tcx + c * (major_r + 4.8), tcz + s * (major_r + 4.8)
        sk.box(hull, f'torus-diag-{bi}', (bx, tcy + 2.4, bz), (3.4, 4.2, 6.4), hmat,
               color=COBALT, bevel=0.14 if detail >= 2 else 0.0, rot_y=-th)
        sk.box(glaze, f'torus-dgz-{bi}', (tcx + c * (major_r + 6.54), tcy + 2.4, tcz + s * (major_r + 6.54)),
               (0.16, 2.0, 4.8), zmat, color=GLAZE_BLUE, rot_y=-th)
        sk.box(glow, f'torus-dlit-{bi}', (tcx + c * (major_r + 6.64), tcy + 2.4, tcz + s * (major_r + 6.64)),
               (0.14, 0.90, 3.8), gmat, color=GLOW_BLUE, role='emissive', rot_y=-th)

    # 4 Giant Inward-Cantilevered Utility-Yellow Overhead Gantry Cranes perched on the torus rim!
    for ci, (deg, ch, cj) in enumerate(((46, 13.5, 17.5), (134, 14.5, 18.5),
                                        (224, 13.0, 16.5), (314, 14.0, 18.0))):
        th = math.radians(deg)
        bx, bz = tcx + math.cos(th) * major_r, tcz + math.sin(th) * major_r
        _gantry_crane(hull, glow, mats, f'drydock-crane-{ci}', (bx, tcy + 5.2, bz),
                      th + math.pi, ch, cj, detail=detail)

    # ONE Soaring Off-Center Guild Lighthouse Beacon Tower rising off (-38, +5.8, -24) to y = +50.0!
    _lighthouse_tower(hull, glow, glaze, mats, 'guild-hero-lh',
                      (-38.0, tcy + 4.8, -24.0), 30.8, 4.6, detail=detail)
    _lighthouse_tower(hull, glow, glaze, mats, 'rim-mast-n',
                      (-16.0, tcy + 4.8, -38.0), 14.5, 2.8, detail=detail)
    _lighthouse_tower(hull, glow, glaze, mats, 'rim-mast-sw',
                      (-46.0, tcy + 4.8,  17.5), 13.0, 2.6, detail=detail)

    # =========================================================================
    # 2. MASSIVE ASYMMETRIC FLAT SPARE-PARTS STAGING DECK & GATE-RING BONEYARD
    #    Engineered to HUG THE OUTSIDE OF THE TORUS — ZERO poke into the inner
    #    hollow drydock well (r_from_torus_center >= 34.5 everywhere!)
    # =========================================================================
    # North / -Z Outer Boneyard Slab: z in [-77, -38] (torus outer edge is at z = -43.75, inner well at -32.25!)
    _sbox(hull, 'yard-n-deck', (-30.0, -7.8, -57.5), (96.0, 4.6, 39.0), hmat,
          color=SOOT, bevel=0.28, detail=detail)
    _sbox(hull, 'yard-n-trim', (-30.0, -5.4, -76.2), (96.0, 0.85, 1.8), hmat,
          color=YELLOW_DIM, detail=detail)
    # West / -X Outer Staging Apron: x in [-79, -49] (torus outer edge at x = -55.75, inner well at -44.25!)
    _sbox(hull, 'yard-w-deck', (-64.0, -8.2, 6.0), (30.0, 4.6, 100.0), hmat,
          color=SOOT, bevel=0.28, detail=detail)
    _sbox(hull, 'yard-w-trim', (-78.2, -5.8, 6.0), (1.8, 0.85, 100.0), hmat,
          color=YELLOW, detail=detail)
    # Chamfered NW corner apron bridging seamlessly outside the NW torus arc (nearest dist to (-12,0) = 36.2 > 32.25!)
    _sbox(hull, 'yard-nw-chamf', (-52.0, -8.0, -40.0), (34.0, 4.6, 26.0), hmat,
          color=SOOT, bevel=0.22, rot_y=math.radians(45), detail=detail)
    # Chamfered SW corner apron bridging cleanly outside the SW torus arc (nearest dist to (-12,0) = 35.8 > 32.25!)
    _sbox(hull, 'yard-sw-chamf', (-50.0, -8.2, 38.0), (30.0, 4.6, 22.0), hmat,
          color=SOOT, bevel=0.22, rot_y=math.radians(-42), detail=detail)
    # Solid steel structural gussets uniting torus belly directly into North & West outer yards
    _sbox(hull, 'yard-torus-tie-n', (-14.0, -4.6, -40.5), (36.0, 4.4, 8.0), hmat, color=SOOT_DARK, detail=detail)
    _sbox(hull, 'yard-torus-tie-w', (-51.5, -4.6,   0.0), (8.0, 4.4, 34.0), hmat, color=SOOT_DARK, detail=detail)

    # Industrial deck plating ribs, machinery trenches & yellow rail tracks breaking up the flat yard!
    for gx in (-68.0, -54.0, -40.0, -24.0, -8.0, 8.0):
        _sbox(hull, f'yard-rib-n-{int(gx)}', (gx, -5.32, -58.0), (1.6, 0.45, 36.0), hmat,
              color=SOOT_HI, detail=detail)
    for gz in (-34.0, -18.0, -2.0, 14.0, 30.0, 46.0):
        _sbox(hull, f'yard-rib-w-{int(gz)}', (-64.0, -5.72, gz), (26.0, 0.45, 1.6), hmat,
              color=SOOT_HI, detail=detail)
    # Dual yellow shipyard gantry rails running across the North & West yards
    for rz in (-72.0, -44.0):
        _sbox(hull, f'yard-rail-n-{int(-rz)}', (-30.0, -5.25, rz), (90.0, 0.55, 1.0), hmat,
              color=YELLOW_DIM, detail=detail)
    for rx in (-74.0, -54.0):
        _sbox(hull, f'yard-rail-w-{int(-rx)}', (rx, -5.65, 8.0), (1.0, 0.55, 88.0), hmat,
              color=YELLOW_DIM, detail=detail)

    # Deep Heavy Industrial Keel Trusses descending to y = -32.0 (strictly r > 55 -> clear of r=46 ring!)
    keel_pilings = [
        (-62.0, -58.0, 22.0), (-64.0, -18.0, 21.0), (-62.0,  28.0, 19.5),
        (-28.0, -64.0, 21.5), (  4.0, -62.0, 19.0),
    ]
    for ki, (kx, kz, kh) in enumerate(keel_pilings):
        _sprism(hull, f'keel-pyl-{ki}', (kx, -10.0 - kh * 0.5, kz), 4.6, 6.8, kh, 8, hmat,
                color=SOOT_DARK, bevel=0.18, detail=detail)
        sk.prism(hull, f'keel-y-{ki}', (kx, -10.0 - kh * 0.45, kz), 6.2, 6.2, 1.4, 8, hmat, color=YELLOW_DIM)
        _radial_windows(glow, f'keel-w-{ki}', kx, -10.0 - kh * 0.72, kz, 4.90, 4,
                        2.0, 0.65, 0.48, gmat, GLOW_AMBER)
    for bi, (a, b) in enumerate((
        ((-62.0, -26.0, -58.0), (-64.0, -25.0, -18.0)),
        ((-64.0, -25.0, -18.0), (-62.0, -24.0,  28.0)),
        ((-62.0, -26.0, -58.0), (-28.0, -25.5, -64.0)),
        ((-28.0, -25.5, -64.0), (  4.0, -24.0, -62.0)),
    )):
        _sstrut(hull, f'keel-tie-{bi}', a, b, 2.4, hmat, color=SOOT_HI, sides=6, detail=detail)

    # --- ICONIC BONEYARD CARGO: 5 GIANT SPARE JUMP-GATE RINGS + CAPACITOR DRUMS + BAYS ---
    _standing_spare_ring(hull, glow, mats, 'spare-up-1', (-64.0, -5.8, -50.0), 8.2, 4.4,
                         rot_y=math.radians(32), detail=detail)
    _standing_spare_ring(hull, glow, mats, 'spare-up-2', (-56.0, -5.8, -59.0), 7.6, 4.2,
                         rot_y=math.radians(32), detail=detail)
    _standing_spare_ring(hull, glow, mats, 'spare-up-3', (-66.0, -5.9, -26.0), 6.8, 3.8,
                         rot_y=math.radians(90), detail=detail)
    # 2 Massive Lying-Flat Concentric Spare Jump-Gate Rings locked inside heavy yard cribs & clamps!
    sk.ring_tube(hull, 'spare-flat-a1', (-34.0, -3.7, -61.0), 8.8, 3.2, 4.0, hmat,
                 color=SOOT_HI, segs=24 if detail >= 2 else 12, bevel=0.16 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'spare-flat-a2', (-34.0, -1.5, -61.0), 8.8, 2.6, 1.0, hmat,
                 color=YELLOW, segs=24 if detail >= 2 else 12)
    sk.ring_tube(hull, 'spare-flat-b1', (-62.0, -4.2,  24.0), 7.8, 2.8, 3.8, hmat,
                 color=YELLOW_DIM, segs=24 if detail >= 2 else 12, bevel=0.14 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'spare-flat-b2', (-62.0, -2.2,  24.0), 7.8, 2.2, 0.95, hmat,
                 color=SOOT_DARK, segs=24 if detail >= 2 else 12)
    # Visible steel cradle chocks & radial clamp shoes locking both flat spare rings to the yard deck!
    for ftag, fx, fy_deck, fz, fr in (('a', -34.0, -5.6, -61.0, 8.8), ('b', -62.0, -6.0, 24.0, 7.8)):
        for ci_r in range(4):
            ang_c = math.radians(45 + ci_r * 90)
            cc, cs = math.cos(ang_c), math.sin(ang_c)
            sk.box(hull, f'spare-flat-{ftag}-chock-{ci_r}',
                   (fx + cc * (fr + 1.1), fy_deck + 1.4, fz + cs * (fr + 1.1)),
                   (3.4, 3.8, 2.4), hmat, color=SOOT_DARK, rot_y=-ang_c)
            sk.box(hull, f'spare-flat-{ftag}-clamp-{ci_r}',
                   (fx + cc * (fr + 0.2), fy_deck + 3.4, fz + cs * (fr + 0.2)),
                   (3.8, 0.85, 1.8), hmat, color=YELLOW, rot_y=-ang_c)

    # Heavy Ribbed Yellow & Soot Capacitor Drums lying horizontally on the boneyard!
    _capacitor_drum(hull, glow, mats, 'cap-drum-1', (-48.0, -5.5, -67.0), 2.4, 11.5, rot_y=math.radians(8), detail=detail)
    _capacitor_drum(hull, glow, mats, 'cap-drum-2', (-16.0, -5.5, -68.0), 2.4, 11.5, rot_y=math.radians(-6), detail=detail)
    _capacitor_drum(hull, glow, mats, 'cap-drum-3', (-66.0, -5.9, -10.0), 2.6, 12.0, rot_y=math.radians(86), detail=detail)
    _capacitor_drum(hull, glow, mats, 'cap-drum-4', (-66.0, -5.9,   6.0), 2.4, 11.0, rot_y=math.radians(92), detail=detail)
    _capacitor_drum(hull, glow, mats, 'cap-drum-5', ( -4.0, -5.5, -48.0), 2.2, 10.5, rot_y=math.radians(4), detail=detail)

    # Cobalt Repair Bays, Yellow Utility Cargo Crates & 2 Yard Gantry Cranes
    repair_bays = [
        (  6.0, -3.2, -57.0, 14.0, 5.2, 10.0, COBALT),
        (-62.0, -3.5,  42.0, 13.0, 5.0, 11.0, COBALT),
        (-18.0, -3.6, -54.0, 10.0, 4.4,  8.5, SOOT_HI),
    ]
    for rbi, (rx, ry, rz, sx, sy, sz, col) in enumerate(repair_bays):
        _sbox(hull, f'yard-bay-{rbi}', (rx, ry, rz), (sx, sy, sz), hmat,
              color=col, bevel=0.14, detail=detail)
        sk.box(hull, f'yard-bay-cap-{rbi}', (rx, ry + sy * 0.5 + 0.35, rz), (sx * 0.86, 0.70, sz * 0.86),
               hmat, color=YELLOW if rbi != 2 else SOOT_DARK)
        sk.box(glaze, f'yard-bay-gz-{rbi}', (rx, ry + 0.2, rz - sz * 0.51), (sx * 0.70, sy * 0.42, 0.16),
               zmat, color=GLAZE_BLUE)
        sk.box(glow, f'yard-bay-lt-{rbi}', (rx, ry + 0.2, rz - sz * 0.53), (sx * 0.58, sy * 0.22, 0.16),
               gmat, color=GLOW_BLUE if col == COBALT else GLOW_LAMP, role='emissive')

    for ci, (cx, cz, col) in enumerate((
        (-46.0, -49.0, YELLOW), (-26.0, -48.0, YELLOW_DIM), (-6.0, -68.0, YELLOW),
        (-56.0, -36.0, YELLOW), (-56.0,  10.0, YELLOW_DIM), (-55.0, 38.0, YELLOW),
        (  8.0, -69.0, YELLOW), (-70.0, -38.0, YELLOW_DIM),
    )):
        sk.box(hull, f'yard-crate-{ci}', (cx, -4.0, cz), (5.8, 3.2, 4.2), hmat,
               color=col, bevel=0.10 if detail >= 2 else 0.0)

    _gantry_crane(hull, glow, mats, 'yard-crane-n', (-42.0, -5.6, -68.0), math.radians(65),  14.0, 15.5, detail=detail)
    _gantry_crane(hull, glow, mats, 'yard-crane-w', (-73.0, -6.0,  14.0), math.radians(5),   13.5, 14.5, detail=detail)

    sk.window_strip_line(glow, 'yard-edge-n', (-74.0, -6.8, -77.2), (14.0, -6.8, -77.2),
                         16 if detail >= 2 else 8, 2.2, 0.55, 0.22, gmat, GLOW_LAMP)
    sk.window_strip_line(glow, 'yard-edge-w', (-79.2, -7.2, -40.0), (-79.2, -7.2, 52.0),
                         16 if detail >= 2 else 8, 0.22, 0.55, 2.2, gmat, GLOW_AMBER)

    # =========================================================================
    # 3. OPEN INDUSTRIAL +X GATE-SLIPWAY PIER & LANDING BERTH (x = +31..+77)
    # =========================================================================
    _sbox(hull, 'slip-bh', (30.6, 0.8, 0.0), (3.6, 12.6, 21.6), hmat,
          color=SOOT_HI, bevel=0.18, detail=detail)
    sk.box(hull, 'slip-bh-y', (32.2, 6.4, 0.0), (0.8, 1.6, 20.6), hmat, color=YELLOW)
    for bz in (-8.4, -6.4, 6.4, 8.4):
        sk.box(hull, f'slip-bh-pil-{int(bz*10)}', (32.22, 0.6, bz), (0.80, 11.8, 1.10), hmat,
               color=YELLOW_DIM if abs(bz) < 7.0 else SOOT_DARK)
    sk.box(hull, 'slip-airlock-rec', (32.20, -1.8, 0.0), (0.65, 5.4, 11.6), hmat, color=RECESS)
    sk.box(hull, 'slip-door-l', (32.45, -1.8, -2.6), (0.28, 4.4, 4.4), hmat, color=SOOT_HI)
    sk.box(hull, 'slip-door-r', (32.45, -1.8,  2.6), (0.28, 4.4, 4.4), hmat, color=SOOT_HI)
    sk.box(glow, 'slip-airlock-seam', (32.60, -1.8, 0.0), (0.14, 4.2, 0.55), gmat, color=GLOW_LAMP, role='emissive')
    sk.box(glow, 'slip-airlock-top', (32.60,  0.6, 0.0), (0.16, 0.36, 9.8), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'slip-airlock-bot', (32.60, -4.1, 0.0), (0.16, 0.36, 9.8), gmat, color=GLOW_AMBER, role='emissive')
    # Cobalt Diagnostic Control Bay above airlock (max x = 32.68 < 33.0!)
    sk.box(hull, 'slip-diag-fr', (32.15, 3.6, 0.0), (0.8, 3.6, 11.4), hmat, color=COBALT)
    sk.box(glaze, 'slip-diag-gz', (32.54, 3.6, 0.0), (0.16, 2.2, 9.2), zmat, color=GLAZE_BLUE)
    sk.box(glow, 'slip-diag-lit', (32.64, 3.6, 0.0), (0.12, 1.1, 8.0), gmat,
           color=GLOW_BLUE, role='emissive')

    # Heavy Industrial Slipway Berth Deck (strictly y <= -4.85!)
    _sbox(hull, 'slip-deck-base', (52.5, -7.2, 0.0), (48.0, 3.6, 28.0), hmat,
          color=SOOT_DARK, bevel=0.20, detail=detail)
    _sbox(hull, 'slip-deck-keel', (48.0, -10.2, 0.0), (34.0, 2.8, 18.0), hmat,
          color=SOOT, detail=detail)
    _sbox(hull, 'slip-deck-slab', (53.5, -5.22, 0.0), (44.0, 0.38, 18.6), hmat,
          color=SOOT_HI, detail=detail)
    sk.box(hull, 'pad-trim-n', (45.6, -5.00, 5.4), (12.6, 0.18, 0.72), hmat, color=YELLOW)
    sk.box(hull, 'pad-trim-s', (45.6, -5.00, -5.4), (12.6, 0.18, 0.72), hmat, color=YELLOW)
    sk.box(hull, 'pad-trim-w', (39.5, -5.00, 0.0), (0.72, 0.18, 11.4), hmat, color=YELLOW)
    sk.box(hull, 'pad-trim-e', (51.7, -5.00, 0.0), (0.72, 0.18, 11.4), hmat, color=YELLOW)
    sk.box(glow, 'pad-glow-n', (45.6, -4.92, 4.9), (11.4, 0.10, 0.28), gmat, color=GLOW_LAMP, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -4.92, -4.9), (11.4, 0.10, 0.28), gmat, color=GLOW_LAMP, role='emissive')
    sk.box(glow, 'pad-glow-w', (40.0, -4.92, 0.0), (0.28, 0.10, 10.0), gmat, color=GLOW_BLUE, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.2, -4.92, 0.0), (0.28, 0.10, 10.0), gmat, color=GLOW_BLUE, role='emissive')
    for ci, cx in enumerate((56.0, 61.0, 66.0, 71.0, 75.0)):
        sk.box(glow, f'pad-lead-{ci}', (cx, -5.00, 0.0), (2.0, 0.12, 0.60), gmat,
               color=GLOW_AMBER if ci % 2 == 0 else GLOW_LAMP, role='emissive')

    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        _sbox(hull, f'slip-curb-{s_tag}', (53.5, -2.6, side * 12.6), (44.0, 5.6, 4.4), hmat,
              color=SOOT, bevel=0.16, detail=detail)
        _sbox(hull, f'slip-yrail-{s_tag}', (53.5, 0.4, side * 12.6), (44.4, 0.72, 4.6), hmat,
              color=YELLOW, detail=detail)
        sk.box(glow, f'slip-lamps-{s_tag}', (53.5, -2.0, side * 10.34), (42.0, 0.42, 0.18), gmat,
               color=GLOW_LAMP, role='emissive')
        bx_d = 46.0 if side > 0 else 58.0
        _sbox(hull, f'slip-booth-{s_tag}', (bx_d, 2.8, side * 13.8), (10.4, 4.8, 5.0), hmat,
              color=COBALT, bevel=0.14, detail=detail)
        sk.box(glaze, f'slip-bgz-{s_tag}', (bx_d, 3.0, side * 11.24), (8.2, 2.2, 0.16), zmat, color=GLAZE_BLUE)
        sk.box(glow, f'slip-blt-{s_tag}', (bx_d, 3.0, side * 11.16), (7.0, 0.90, 0.16), gmat,
               color=GLOW_BLUE, role='emissive')

    # Asymmetric Open-Truss Slipway Gantry Crane Towers at |z| = 13.6 (high jibs strictly y >= +13.0!)
    for ci, (cx, cz, ch, cj) in enumerate((
        (38.0, -13.6, 14.5, 11.0),
        (56.0, -13.6, 13.5, 10.0),
        (71.0, -13.6, 12.5,  9.0),
        (43.0,  13.6, 13.0, 10.5),
        (65.0,  13.6, 14.0, 10.5),
    )):
        in_rad = math.pi * 0.5 if cz < 0 else -math.pi * 0.5
        _gantry_crane(hull, glow, mats, f'slip-crane-{ci}', (cx, 0.2, cz), in_rad, ch, cj, detail=detail)

    # =========================================================================
    # 4. STATIC UNDER-DRYDOCK MONORAIL SUPPORT TRACK + ROTATING CALIBRATION
    #    CARRIAGE RING (RIMWARD_RING_GROUP at ring_y = -14.8, r = 44.0)
    #    Every traveling gantry carriage rides on roller bogies 0.35u beneath a
    #    heavy static steel monorail ring rigidly trussed to torus, yard & slipway!
    # =========================================================================
    ring_y = -14.8
    ring_r = 44.0
    r_segs = 56 if detail >= 3 else (32 if detail >= 2 else 18)

    # Static overhead monorail track ring @ y = -10.8 (strictly below canyon y = -4.3!)
    sk.ring_tube(hull, 'mono-track-beam', (0.0, -10.8, 0.0), ring_r, 3.2, 2.0,
                 hmat, color=SOOT_DARK, segs=r_segs, bevel=0.14 if detail >= 2 else 0.0)
    sk.ring_tube(hull, 'mono-track-flange', (0.0, -11.75, 0.0), ring_r, 3.8, 0.55,
                 hmat, color=YELLOW_DIM, segs=r_segs)
    # 12 heavy structural steel hanger-trusses tying mono-track-beam directly to torus, slipway & yards!
    for mi in range(12):
        th_m = (2.0 * math.pi) * (mi / 12.0)
        mx, mz = math.cos(th_m) * ring_r, math.sin(th_m) * ring_r
        # Guide-roller cheek clamp embedded deeply into mono-track-beam/flange across all 3 LODs (incl. 18-gon LOD2!)
        sk.box(hull, f'mono-guide-{mi}', (math.cos(th_m) * (ring_r + 1.35), -11.95, math.sin(th_m) * (ring_r + 1.35)),
               (2.0, 2.3, 2.2), hmat, color=SOOT_HI, rot_y=-th_m)
        if mi == 0:
            # +X: embeds directly into slip-deck-keel & braced to slip-deck-base flanks (strictly y <= -7.0!)
            _sstrut(hull, 'mono-hang-0a', (mx, -10.8, -1.5), (mx, -7.2, -10.0), 2.2, hmat, color=SOOT_HI, sides=6, detail=detail)
            _sstrut(hull, 'mono-hang-0b', (mx, -10.8,  1.5), (mx, -7.2,  10.0), 2.2, hmat, color=SOOT_HI, sides=6, detail=detail)
        else:
            # Connect radially & upward to nearest point on the drydock torus keel (center (-12, -3.4, 0), r = 38.0)
            ang_t = math.atan2(mz - tcz, mx - tcx)
            tx_a = tcx + math.cos(ang_t) * major_r
            tz_a = tcz + math.sin(ang_t) * major_r
            # Keep torus anchor point safely at y = -3.6 and west of x = 25 (100% canyon-clear!)
            _sstrut(hull, f'mono-hang-{mi}', (mx, -10.8, mz), (tx_a, -3.6, tz_a),
                    2.4, hmat, color=SOOT_HI, sides=6, detail=detail)
            if mi in (1, 11):
                # Extra lateral brace into slip-deck-base flank (|z| = 12.5 >> 8.5!)
                sgn_z = 1.0 if mi == 1 else -1.0
                _sstrut(hull, f'mono-slip-{mi}', (mx, -10.8, mz), (mx, -7.2, sgn_z * 12.5),
                        2.0, hmat, color=SOOT_DARK, sides=6, detail=detail)
            elif mi in (6, 8, 9, 10):
                # Extra vertical pier tie directly up into adjacent North/West yard decks!
                ty_d = -7.8 if mz < -30.0 else -8.2
                tx_d = -52.0 if mi == 6 else (14.0 if mi == 10 else mx)
                tz_d = -42.0 if mi in (8, 10) else mz
                _sstrut(hull, f'mono-yard-{mi}', (mx, -10.8, mz), (tx_d, ty_d, tz_d),
                        2.2, hmat, color=SOOT_DARK, sides=6, detail=detail)

    # Rotating Calibration Carriage Ring riding on bogie rollers 0.35u beneath mono-track-flange!
    sk.ring_tube(rhull, 'cal-track-main', (0.0, 0.0, 0.0), ring_r, 3.2, 2.0,
                 hmat, color=SOOT, segs=r_segs, bevel=0.16 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'cal-track-y', (0.0, 1.15, 0.0), ring_r, 2.4, 0.55,
                 hmat, color=YELLOW, segs=r_segs)
    sk.ring_tube(rhull, 'cal-track-lo', (0.0, -1.15, 0.0), ring_r, 2.6, 0.55,
                 hmat, color=SOOT_DARK, segs=r_segs)
    # Embedded deeply enough to stay flush even on 18-sided LOD2 ring!
    _radial_windows(rglow, 'cal-track-w', 0.0, 0.0, 0.0, ring_r + 1.25,
                    30 if detail >= 3 else (18 if detail >= 2 else 10),
                    1.5, 0.48, 1.05, gmat, GLOW_LAMP)

    for i in range(10):
        th = (2.0 * math.pi) * (i / 10.0)
        cx_p, cz_p = math.cos(th), math.sin(th)
        px, pz = cx_p * ring_r, cz_p * ring_r
        pcol = YELLOW if i % 2 == 0 else SOOT_HI
        sk.box(rhull, f'cal-car-{i}', (px, 0.2, pz), (5.4, 3.6, 8.2), hmat,
               color=pcol, bevel=0.18 if detail >= 2 else 0.0, rot_y=-th)
        # Overhead bogie roller saddle reaching world y = -12.35 (0.35u crisp clearance below static track!)
        sk.box(rhull, f'cal-bogie-{i}', (px, 2.05, pz), (2.8, 0.80, 4.6), hmat,
               color=SOOT_DARK, rot_y=-th)
        sk.box(rhull, f'cal-hoist-{i}', (cx_p * (ring_r - 3.6), 1.8, cz_p * (ring_r - 3.6)),
               (5.4, 1.1, 2.2), hmat, color=YELLOW_DIM if pcol == SOOT_HI else SOOT_DARK, rot_y=-th)
        sk.box(rhull, f'cal-under-{i}', (px, -2.2, pz), (3.6, 1.8, 4.8), hmat,
               color=COBALT if i % 3 == 0 else SOOT_DARK, rot_y=-th)
        sk.box(rglaze, f'cal-gz-{i}', (cx_p * (ring_r + 2.66), 0.2, cz_p * (ring_r + 2.66)),
               (0.32, 1.3, 4.8), zmat, color=GLAZE_BLUE, rot_y=-th)
        sk.box(rglow, f'cal-lit-{i}', (cx_p * (ring_r + 2.76), 0.2, cz_p * (ring_r + 2.76)),
               (0.30, 0.65, 3.8), gmat, color=GLOW_BLUE if i % 2 == 1 else GLOW_LAMP,
               role='emissive', rot_y=-th)
        sk.box(rglow, f'cal-spot-{i}', (cx_p * (ring_r - 6.1), 1.4, cz_p * (ring_r - 6.1)),
               (0.65, 0.65, 1.4), gmat, color=GLOW_LAMP, role='emissive', rot_y=-th)

    # Beacon seated directly on top of guild-hero-lh lightning needle @ (-38.0, 50.39, -24.0)
    return {'ring_y': ring_y, 'beacon_pos': (-38.0, 50.4, -24.0), 'mega': True}
