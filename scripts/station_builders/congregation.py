"""Congregation of the Further Shore mega-station — Sprawling 5-Armed Gothic Orbital Star-Cathedral & Cloister Gardens.

Visual charter: docs/FactionExamples/09-congregation-further-shore-station.png
Palette harmony: scripts/ship_skins/congregation.py & src/game/faction-style.js
  - Midnight blue sacred hull:  #1F2F4E / #2F436A / #152036
  - Weathered silver stonework: #B4BAC0 / #8D959E
  - Warm candle-amber lancets:  #F2B45C / #FFD98A (HDR), #9E7438 (amber glaze)
  - Violet Wakeglass spires:    #A68CF6 (HDR), #634EA8 (glaze)
  - Cloister garden foliage:    #3F6B54 (glaze)

Bespoke Megastructure Archetype (ZERO upper/lower halo rings, ZERO 3-arm cross, ZERO boxy canyon):
  1. Grand Central Ribbed Cathedral Rotunda (r = 22.5):
     broad circular midnight-blue & weathered-silver basilica rotunda ringed with double-tier
     warm candle-amber clerestory stained-glass lancets & projecting silver buttress fins,
     vaulted silver-ribbed dome crowned by a soaring clustered Gothic Wakeglass Spire (y = +47.8),
     and a restrained Gothic crypt keel descending to y = -24.5.
  2. Five Sweeping Long Barrel-Vaulted Gothic Nave Arms (True 5-Point Star: 0, 72, 144, 216, 288 deg):
     the 4 sanctuary naves (72, 144, 216, 288 deg, reaching r = 75..77) are long silver-ribbed
     cathedral halls lined with warm candle-amber stained-glass lancet bays & flying buttresses,
     each terminating in a soaring Gothic Bell-Tower & Violet Wakeglass Spire (y = +42..+47)
     and glowing arched mullioned stained-glass cathedral end-facade!
  3. Five Terraced Illuminated Cloister Garden Courtyards (36, 108, 180, 252, 324 deg, r = 24..48):
     emerald-green botanical garden beds, multi-cluster grove trees, silver cloister walkways,
     warm lantern pavilions & slender radiating pilgrim observation causeways.
  4. Open Starlight +X Grand Cathedral Entrance Plaza (0 deg arm):
     NO boxed canyon walls or overhead bridge tunnel! Ornate Gothic Westwork Facade with
     deep arched mullioned sanctuary portal & sculpted Radiant Rose-Window Oculus at x = +28..+32.8
     framed by buttressed twin Belfry Spires (|z| = 14.8), opening onto a wide open illuminated
     Pilgrim Landing Causeway (y = -5.12, stretching to x = +77.5) with a Basilica Landing Pad
     at (45.6, -5.05, 0), low silver balustrades, warm braziers & flanking outer garden quays.
  5. Delicate Spinning Celestial Wakeglass Astrolabe Orrery (RIMWARD_RING_GROUP at ring_y = +26.0,
     r <= 27.0, local y in [-4.0, +13.0]): slender silver astrolabe bands, violet Wakeglass
     shrine lanterns & liturgical pointers circling serenely high around the central spire.
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

MIDNIGHT   = '#1F2F4E'
MID_LIGHT  = '#2F436A'
MID_DARK   = '#152036'
SILVER     = '#B4BAC0'
SILVER_DIM = '#8D959E'
RECESS     = '#101624'
CANDLE     = '#F2B45C'
CANDLE_HI  = '#FFD98A'
WAKE_LIT   = '#A68CF6'
WAKE_GLAZE = '#634EA8'
AMBER_GZ   = '#9E7438'
GARDEN_GZ  = '#3F6B54'


def _sbox(parts, name, loc, size, mat, color=None, role='hull',
          bevel=0.0, segments=1, rot_y=0.0, rot_euler=None, detail=3, max_step=2.7):
    use_bevel = bevel if detail >= 2 else 0.0
    if detail < 3 or max(size) <= max_step * 1.15:
        return sk.box(parts, name, loc, size, mat, color=color, role=role,
                      bevel=use_bevel, segments=segments if detail >= 3 else 1,
                      rot_y=rot_y, rot_euler=rot_euler)
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sz, sy)), verts=bm.verts)
    if use_bevel > 0.0:
        safe = min(float(use_bevel), min(sx, sy, sz) * 0.40)
        if safe > 1e-4:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                            segments=max(1, int(segments)), profile=0.5, affect='EDGES', clamp_overlap=True)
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


def _sprism(parts, name, loc, r_bot, r_top, height, sides, mat,
            color=None, role='hull', bevel=0.0, rot_y=0.0, detail=3, max_step=2.7):
    use_bevel = bevel if detail >= 2 else 0.0
    if detail < 3 or height <= max_step * 1.15:
        return sk.prism(parts, name, loc, r_bot, r_top, height, sides, mat,
                        color=color, role=role, bevel=use_bevel, rot_y=rot_y)
    r1, r2, h = max(0.01, float(r_bot)), max(0.01, float(r_top)), max(0.02, float(height))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=max(3, int(sides)),
                          radius1=r1, radius2=r2, depth=h)
    if use_bevel > 0.0:
        safe = min(float(use_bevel), min(r1, r2, h) * 0.35)
        if safe > 1e-4:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                            segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
    n_cuts = int(math.ceil(h / max_step)) - 1
    for ci in range(1, n_cuts + 1):
        zpos = -h * 0.5 + h * (ci / float(n_cuts + 1))
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                               plane_co=(0.0, 0.0, zpos), plane_no=(0.0, 0.0, 1.0),
                               clear_inner=False, clear_outer=False)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=sk.brot_y(rot_y))
    sk._apply_box_uv(obj)
    return sk._tag(parts, obj, name, mat, color, role)


def _sstrut(parts, name, p0, p1, thickness, mat, color=None, role='hull',
            sides=6, detail=3, max_step=2.2):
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


def _subdiv_barrel_vault(parts, name, loc, width, height, length, mat, color=None,
                         role='hull', arch_segs=10, rot_y=0.0, detail=3, max_step=2.8):
    """Longitudinally subdivided vaulted Gothic roof running along local Z (station-space)."""
    bm = bmesh.new()
    segs = max(6, int(arch_segs))
    n_len = max(1, int(math.ceil(length / max_step))) if detail >= 3 else (max(1, int(math.ceil(length / 10.0))) if detail == 2 else 1)
    hw = width * 0.5
    hl = length * 0.5
    slices = []
    for il in range(n_len + 1):
        y_bl = -hl + length * (il / float(n_len))
        row = []
        for i in range(segs + 1):
            th = math.pi * (i / float(segs))
            x = hw * math.cos(th)
            z = height * (math.sin(th) ** 0.88)
            row.append(bm.verts.new((x, y_bl, z)))
        slices.append(row)
    for il in range(n_len):
        r0, r1 = slices[il], slices[il + 1]
        for i in range(segs):
            bm.faces.new((r0[i], r1[i], r1[i + 1], r0[i + 1]))
        bm.faces.new((r0[-1], r1[-1], r1[0], r0[0]))
    bm.faces.new(list(reversed(slices[0])))
    bm.faces.new(slices[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=sk.brot_y(rot_y))
    sk._apply_box_uv(obj, scale=0.10)
    return sk._tag(parts, obj, name, mat, color, role)


def _sector_terrace(parts, name, r_in, r_out, ang0_rad, ang1_rad, y_bot, y_top,
                    mat, color, role='hull', detail=3, min_abs_z_at_pos_x=None):
    """Solid sector-wedge cloister garden terrace bridging cleanly between two star nave arms."""
    bm = bmesh.new()
    n_ang = 12 if detail >= 3 else (7 if detail == 2 else 4)
    n_rad = 8 if detail >= 3 else (4 if detail == 2 else 2)
    top_g = []
    bot_g = []
    for ir in range(n_rad + 1):
        rr = r_in + (r_out - r_in) * (ir / float(n_rad))
        t_row = []
        b_row = []
        for ia in range(n_ang + 1):
            th = ang0_rad + (ang1_rad - ang0_rad) * (ia / float(n_ang))
            sx = rr * math.cos(th)
            sz = rr * math.sin(th)
            if min_abs_z_at_pos_x is not None and sx >= 31.0:
                if abs(sz) < min_abs_z_at_pos_x:
                    sz = math.copysign(min_abs_z_at_pos_x, sz if abs(sz) > 1e-4 else (1.0 if ang1_rad > 0 else -1.0))
            t_row.append(bm.verts.new((sx, -sz, y_top)))
            b_row.append(bm.verts.new((sx, -sz, y_bot)))
        top_g.append(t_row)
        bot_g.append(b_row)
    for ir in range(n_rad):
        for ia in range(n_ang):
            bm.faces.new((top_g[ir][ia], top_g[ir + 1][ia], top_g[ir + 1][ia + 1], top_g[ir][ia + 1]))
            bm.faces.new((bot_g[ir][ia], bot_g[ir][ia + 1], bot_g[ir + 1][ia + 1], bot_g[ir + 1][ia]))
    for ia in range(n_ang):
        bm.faces.new((top_g[0][ia], top_g[0][ia + 1], bot_g[0][ia + 1], bot_g[0][ia]))
        bm.faces.new((top_g[-1][ia], bot_g[-1][ia], bot_g[-1][ia + 1], top_g[-1][ia + 1]))
    for ir in range(n_rad):
        bm.faces.new((top_g[ir][0], bot_g[ir][0], bot_g[ir + 1][0], top_g[ir + 1][0]))
        bm.faces.new((top_g[ir][-1], top_g[ir + 1][-1], bot_g[ir + 1][-1], bot_g[ir][-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj, scale=0.09)
    return sk._tag(parts, obj, name, mat, color, role)


def _radial_windows(glow_parts, name, cx, cy, cz, radius, count, win_w, win_h,
                    win_d, mat, color, angle_offset=0.0):
    for i in range(int(count)):
        th = angle_offset + (2.0 * math.pi) * (i / float(count))
        x = cx + radius * math.cos(th)
        z = cz + radius * math.sin(th)
        sk.box(glow_parts, f'{name}-{i}', (x, cy, z), (win_d, win_h, win_w),
               mat, color=color, role='emissive', bevel=0.0, rot_y=-th)


def _gothic_spire(hull, glow, glaze, mats, name, base_loc, height, base_r,
                  wakeglass=True, detail=3):
    """Clustered Congregation gothic cathedral bell-tower spire with violet Wakeglass crown."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    bx, by, bz = base_loc
    _sprism(hull, f'{name}-b', (bx, by + height * 0.18, bz), base_r, base_r * 0.76,
            height * 0.42, 8, hmat, color=SILVER_DIM, bevel=0.10 if detail >= 2 else 0.0, detail=detail)
    _sprism(hull, f'{name}-m', (bx, by + height * 0.52, bz), base_r * 0.74, base_r * 0.28,
            height * 0.42, 8, hmat, color=SILVER, bevel=0.06 if detail >= 2 else 0.0, detail=detail)
    _sprism(hull, f'{name}-t', (bx, by + height * 0.84, bz), base_r * 0.28, base_r * 0.06,
            height * 0.34, 6, hmat, color=MID_LIGHT, detail=detail)
    if height >= 14.0 and detail >= 2:
        for frac in (0.40, 0.62, 0.78):
            cr = base_r * (0.90 - frac * 0.65)
            sk.prism(hull, f'{name}-col{int(frac*100)}', (bx, by + height * frac, bz),
                     cr * 1.20, cr * 1.06, 0.85, 8, hmat, color=SILVER)
    if detail >= 2:
        for i in range(4):
            th = (math.pi * 0.5) * i + math.pi * 0.25
            px = bx + math.cos(th) * (base_r * 0.78)
            pz = bz + math.sin(th) * (base_r * 0.78)
            _sprism(hull, f'{name}-pin{i}', (px, by + height * 0.34, pz),
                    base_r * 0.28, base_r * 0.06, height * 0.56, 6, hmat,
                    color=SILVER, detail=detail)
    if wakeglass:
        sk.prism(glaze, f'{name}-wgz', (bx, by + height * 0.60, bz),
                 base_r * 0.46, base_r * 0.26, height * 0.24, 6, zmat, color=WAKE_GLAZE)
        sk.prism(glow, f'{name}-wlit', (bx, by + height * 0.60, bz),
                 base_r * 0.34, base_r * 0.20, height * 0.18, 6, gmat, color=WAKE_LIT)
    _radial_windows(glow, f'{name}-cw', bx, by + height * 0.18, bz, base_r * 0.90,
                    4 if detail >= 2 else 2, base_r * 0.48, height * 0.14, 0.18, gmat, CANDLE)


def _cathedral_nave_arm(hull, glow, glaze, mats, name, deg, r_start, r_end, spire_top_y, detail=3):
    """Monumental long barrel-vaulted Gothic cathedral nave arm terminating in a soaring Wakeglass spire."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    th = math.radians(deg)
    vx, vz = math.cos(th), math.sin(th)
    px, pz = -vz, vx
    length = r_end - r_start
    rm = (r_start + r_end) * 0.5
    mx, mz = vx * rm, vz * rm

    _sbox(hull, f'{name}-keel', (mx, -3.8, mz), (length, 4.4, 12.6), hmat,
          color=MIDNIGHT, bevel=0.22, rot_y=-th, detail=detail)
    _sbox(hull, f'{name}-hall', (mx, 1.4, mz), (length, 6.2, 10.6), hmat,
          color=SILVER_DIM, bevel=0.18, rot_y=-th, detail=detail)
    _sbox(hull, f'{name}-cornice', (mx, 4.8, mz), (length + 0.6, 0.9, 11.8), hmat,
          color=SILVER, bevel=0.10, rot_y=-th, detail=detail)

    _subdiv_barrel_vault(hull, f'{name}-vault', (mx, 5.1, mz), 10.6, 4.8, length * 0.99,
                         hmat, color=MID_LIGHT, arch_segs=10 if detail >= 2 else 6,
                         rot_y=-th + math.pi * 0.5, detail=detail)
    _sbox(hull, f'{name}-ridge', (mx, 10.0, mz), (length * 0.95, 0.75, 0.95), hmat,
          color=SILVER, rot_y=-th, detail=detail)

    n_bays = 12 if detail >= 3 else (7 if detail == 2 else 4)
    for i in range(n_bays):
        rf = r_start + 3.0 + (length - 8.0) * (i / float(max(1, n_bays - 1)))
        rx, rz = vx * rf, vz * rf
        sk.box(hull, f'{name}-rib-{i}', (rx, 2.2, rz), (1.05, 8.6, 11.4), hmat,
               color=SILVER, bevel=0.06 if detail >= 2 else 0.0, rot_y=-th)
        for side in (-1.0, 1.0):
            bx = rx + px * 7.0 * side
            bz = rz + pz * 7.0 * side
            # Buttress piers overlap keel & nave hall cleanly across ALL 3 LODs (0.80u masonry embed)
            _sbox(hull, f'{name}-but-{i}-{int(side)}', (bx, -0.4, bz), (1.35, 8.6, 3.0), hmat,
                  color=MID_DARK, bevel=0.08, rot_y=-th, detail=min(detail, 2))
            # Flying buttress arches stay present across ALL 3 LODs (4-sided at LOD2)
            _sstrut(hull, f'{name}-fly-{i}-{int(side)}',
                    (rx + px * 7.0 * side, 2.8, rz + pz * 7.0 * side),
                    (rx + px * 4.4 * side, 6.4, rz + pz * 4.4 * side),
                    0.76, hmat, color=SILVER, sides=5 if detail >= 2 else 4, detail=detail)
            if detail >= 2:
                sk.prism(hull, f'{name}-pin-{i}-{int(side)}', (bx, 5.0, bz),
                         0.62, 0.10, 3.4, 6, hmat, color=SILVER)
            if i < n_bays - 1:
                rf_w = rf + ((length - 8.0) / float(max(1, n_bays - 1))) * 0.5
                wx = vx * rf_w + px * 5.38 * side
                wz = vz * rf_w + pz * 5.38 * side
                if detail >= 2:
                    sk.box(glaze, f'{name}-lgz-{i}-{int(side)}', (wx, 1.4, wz), (2.2, 4.4, 0.14),
                           zmat, color=AMBER_GZ, rot_y=-th)
                sk.box(glow, f'{name}-lan-{i}-{int(side)}',
                       (wx + px * 0.06 * side, 1.4, wz + pz * 0.06 * side),
                       (1.55, 3.7, 0.16), gmat, color=CANDLE_HI if i % 2 == 0 else CANDLE, rot_y=-th)

    if detail >= 2:
        for mf in (r_start + length * 0.52, r_start + length * 0.78):
            for side in (-1.0, 1.0):
                px_b = vx * mf + px * 9.8 * side
                pz_b = vz * mf + pz * 9.8 * side
                _sbox(hull, f'{name}-berth-{int(mf)}-{int(side)}', (px_b, -4.4, pz_b),
                      (4.6, 1.4, 6.8), hmat, color=MIDNIGHT, bevel=0.10, rot_y=-th, detail=min(detail, 2))
                sk.box(glow, f'{name}-blamp-{int(mf)}-{int(side)}',
                       (px_b + px * 2.4 * side, -3.6, pz_b + pz * 2.4 * side),
                       (2.4, 0.22, 0.35), gmat, color=CANDLE, rot_y=-th)

    # Terminal Soaring Gothic Bell-Tower & Violet Wakeglass Spire
    r_tower = r_end - 8.5
    tx, tz = vx * r_tower, vz * r_tower
    _sprism(hull, f'{name}-tbase', (tx, 2.2, tz), 6.2, 5.4, 15.6, 8, hmat,
            color=MIDNIGHT, bevel=0.22, detail=detail)
    _sprism(hull, f'{name}-tcrypt', (tx, -8.2, tz), 3.6, 5.8, 6.4, 8, hmat,
            color=MID_DARK, bevel=0.16, detail=detail)
    _gothic_spire(hull, glow, glaze, mats, f'{name}-spire', (tx, 9.8, tz),
                  spire_top_y - 9.8, 4.4, wakeglass=True, detail=detail)

    # Monumental Outward Arched Mullioned Stained-Glass Cathedral Facade (hero bottom-right of 09!)
    ex, ez = vx * r_end, vz * r_end
    sk.barrel_vault(hull, f'{name}-end-arch', (ex + vx * 0.08, 1.4, ez + vz * 0.08),
                    10.2, 7.0, 0.75, hmat, color=SILVER,
                    arch_segs=10 if detail >= 2 else 6, rot_y=-th + math.pi * 0.5)
    sk.barrel_vault(glaze, f'{name}-end-gz', (ex + vx * 0.28, 1.4, ez + vz * 0.28),
                    8.6, 6.0, 0.30, zmat, color=AMBER_GZ,
                    arch_segs=10 if detail >= 2 else 6, rot_y=-th + math.pi * 0.5)
    sk.barrel_vault(glow, f'{name}-end-lit', (ex + vx * 0.38, 1.4, ez + vz * 0.38),
                    7.6, 5.2, 0.16, gmat, color=CANDLE_HI,
                    arch_segs=10 if detail >= 2 else 6, rot_y=-th + math.pi * 0.5)
    # Crisp vertical stone Gothic mullions dividing the arched end-window!
    if detail >= 2:
        for mo in (-2.4, 0.0, 2.4):
            sk.box(hull, f'{name}-end-mul-{int(mo*10)}',
                   (ex + vx * 0.44 + px * mo, 3.8, ez + vz * 0.44 + pz * mo),
                   (0.24, 4.8 if mo == 0 else 4.0, 0.32), hmat, color=SILVER, rot_y=-th)
        sk.box(hull, f'{name}-end-trans', (ex + vx * 0.44, 3.6, ez + vz * 0.44),
               (0.24, 0.34, 7.8), hmat, color=SILVER, rot_y=-th)
    ax, az = vx * (r_end + 2.8), vz * (r_end + 2.8)
    _sbox(hull, f'{name}-apron', (ax, -4.6, az), (6.2, 2.2, 12.8), hmat,
          color=SILVER_DIM, bevel=0.14, rot_y=-th, detail=min(detail, 2))
    sk.box(glow, f'{name}-apron-g', (vx * (r_end + 5.6), -3.4, vz * (r_end + 5.6)),
           (0.28, 0.24, 9.6), gmat, color=CANDLE_HI, rot_y=-th)


def _cloister_garden_courtyard(hull, glow, glaze, mats, name, deg_mid, detail=3,
                               is_fore_quadrant=False):
    """Terraced illuminated emerald Cloister Garden Courtyard tucked between two 5-star nave arms!"""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    ang_c = math.radians(deg_mid)
    if is_fore_quadrant:
        if deg_mid < 90:
            a0 = math.radians(17.5)
            a1 = math.radians(60.5)
        else:
            a0 = math.radians(299.5)
            a1 = math.radians(342.5)
        z_guard = 11.4
    else:
        a0 = math.radians(deg_mid - 26.5)
        a1 = math.radians(deg_mid + 26.5)
        z_guard = None

    _sector_terrace(hull, f'{name}-deck', 19.0, 45.5, a0, a1, -5.8, -2.5,
                    hmat, MIDNIGHT, detail=detail, min_abs_z_at_pos_x=z_guard)
    _sector_terrace(hull, f'{name}-rim', 44.0, 46.2, a0, a1, -2.5, -1.6,
                    hmat, SILVER, detail=min(detail, 2), min_abs_z_at_pos_x=z_guard)
    _sector_terrace(glaze, f'{name}-foliage', 23.0, 42.5, a0 + 0.08, a1 - 0.08, -2.52, -2.15,
                    zmat, GARDEN_GZ, role='emissive', detail=min(detail, 2),
                    min_abs_z_at_pos_x=(12.2 if is_fore_quadrant else None))

    vcx, vcz = math.cos(ang_c), math.sin(ang_c)
    _sbox(hull, f'{name}-walk-rad', (vcx * 33.0, -2.28, vcz * 33.0), (26.0, 0.50, 2.4),
          hmat, color=SILVER, rot_y=-ang_c, detail=detail)
    _sbox(hull, f'{name}-walk-tan', (vcx * 33.5, -2.28, vcz * 33.5), (2.2, 0.50, 22.0),
          hmat, color=SILVER, rot_y=-ang_c, detail=min(detail, 2))

    # Multi-cluster stylized botanical groves, stone cloister pavilion & warm lantern rim!
    if detail >= 2:
        # Central silver gothic garden lantern pavilion at the cruciform walkway intersection
        px_c0, pz_c0 = vcx * 33.5, vcz * 33.5
        if not (z_guard is not None and px_c0 >= 31.0 and abs(pz_c0) < 12.6):
            sk.prism(hull, f'{name}-pav-b', (px_c0, -1.65, pz_c0), 1.65, 1.45, 2.5, 6, hmat, color=SILVER)
            sk.dome(hull, f'{name}-pav-d', (px_c0, -0.78, pz_c0), 1.68, 1.42, hmat, color=MID_LIGHT, u_segs=8, v_rings=3)
            sk.prism(glow, f'{name}-pav-l', (px_c0, -1.25, pz_c0), 1.25, 1.25, 0.95, 6, gmat, color=CANDLE_HI)

        grove_spots = [
            (28.5, -11.0, 1.8), (29.5, -7.2, 1.4), (28.5, +11.0, 1.8), (29.5, +7.2, 1.4),
            (38.0, -12.0, 2.1), (36.8, -8.0, 1.5), (38.0, +12.0, 2.1), (36.8, +8.0, 1.5),
            (40.5, -4.5, 1.4),  (40.5, +4.5, 1.4),
        ]
        for gi, (gr, da_d, sz_g) in enumerate(grove_spots):
            if detail == 2 and gi % 2 == 1:
                continue
            th_g = math.radians(deg_mid + da_d)
            gx, gz = math.cos(th_g) * gr, math.sin(th_g) * gr
            if z_guard is not None and gx >= 31.0 and abs(gz) < 12.8:
                continue
            # Seat foliage domes & lantern posts solidly into the stone terrace deck (y_top = -2.5)
            sk.dome(glaze, f'{name}-tree-{gi}', (gx, -2.62, gz), sz_g, sz_g * 1.10, zmat,
                    color=GARDEN_GZ, u_segs=7, v_rings=3)
            if gi % 2 == 0:
                sk.prism(hull, f'{name}-lpost-{gi}', (gx, -1.85, gz), 0.34, 0.24, 2.2, 6, hmat, color=SILVER)
                sk.prism(glow, f'{name}-lamp-{gi}', (gx, -0.78, gz), 0.44, 0.44, 0.52, 6, gmat, color=CANDLE_HI)
        # Warm candle-amber lantern string curving along the outer garden terrace rim!
        for li in range(5):
            th_l = a0 + 0.12 + (a1 - a0 - 0.24) * (li / 4.0)
            lx, lz = math.cos(th_l) * 44.8, math.sin(th_l) * 44.8
            if z_guard is not None and lx >= 31.0 and abs(lz) < 12.4:
                continue
            sk.prism(glow, f'{name}-riml-{li}', (lx, -1.25, lz), 0.38, 0.38, 0.44, 6, gmat, color=CANDLE)

    # Slender Illuminated Pilgrim Observation Causeway projecting radially from the garden courtyard
    p_start, p_end = 43.0, 61.0
    pm = (p_start + p_end) * 0.5
    _sbox(hull, f'{name}-pier', (vcx * pm, -4.1, vcz * pm), (p_end - p_start, 2.6, 4.4),
          hmat, color=MID_LIGHT, bevel=0.12, rot_y=-ang_c, detail=detail)
    sk.box(hull, f'{name}-pier-cap', (vcx * p_end, -3.5, vcz * p_end), (3.8, 3.2, 6.2),
           hmat, color=SILVER_DIM, bevel=0.10 if detail >= 2 else 0.0, rot_y=-ang_c)
    px_c, pz_c = -vcz, vcx
    for side in (-1.0, 1.0):
        sk.window_strip_line(glow, f'{name}-pl-{int(side)}',
                             (vcx * 45.5 + px_c * 1.9 * side, -2.55, vcz * 45.5 + pz_c * 1.9 * side),
                             (vcx * 59.5 + px_c * 1.9 * side, -2.55, vcz * 59.5 + pz_c * 1.9 * side),
                             6 if detail >= 2 else 3, 0.42, 0.34, 0.42, gmat, CANDLE_HI, rot_y=-ang_c)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. GRAND CENTRAL RIBBED CATHEDRAL ROTUNDA (r = 22.5) & GREAT SPIRE (y -> 47.8)
    # =========================================================================
    rot_segs = 36 if detail >= 3 else (22 if detail == 2 else 14)
    _sprism(hull, 'rot-plinth', (0.0, -3.2, 0.0), 23.0, 22.4, 6.8, rot_segs,
            hmat, color=MIDNIGHT, bevel=0.30, detail=detail)
    _sprism(hull, 'rot-ambulatory', (0.0, 1.0, 0.0), 22.0, 20.8, 2.0, rot_segs,
            hmat, color=SILVER, bevel=0.14, detail=detail)
    _sprism(hull, 'rot-clerestory', (0.0, 4.6, 0.0), 20.4, 19.0, 5.8, rot_segs,
            hmat, color=SILVER_DIM, bevel=0.22, detail=detail)
    # Tall Warm Glowing Candle-Amber Clerestory Lancets + Projecting Silver Buttress Fins!
    n_clere = 30 if detail >= 3 else (20 if detail == 2 else 12)
    _radial_windows(glow, 'rot-clere-lit', 0.0, 4.6, 0.0, 19.85, n_clere,
                    1.55, 3.6, 0.24, gmat, CANDLE_HI)
    if detail >= 2:
        _radial_windows(glow, 'rot-low-lit', 0.0, -1.8, 0.0, 22.75, 24 if detail >= 3 else 12,
                        1.75, 1.65, 0.22, gmat, CANDLE)
        # 20 projecting sculpted silver buttress fins framing the grand rotunda clerestory!
        for bi in range(20 if detail >= 3 else 10):
            th_b = (2.0 * math.pi) * (bi / float(20 if detail >= 3 else 10))
            bx_r, bz_r = math.cos(th_b) * 20.6, math.sin(th_b) * 20.6
            sk.box(hull, f'rot-fin-{bi}', (bx_r, 4.4, bz_r), (1.8, 6.2, 0.78), hmat,
                   color=SILVER, rot_y=-th_b)
    # Broad Sloping Ribbed Midnight-Blue Cathedral Dome + Mid-Dome Glowing Clerestory Ring!
    sk.dome(hull, 'rot-dome', (0.0, 7.2, 0.0), 19.2, 8.6, hmat, color=MID_LIGHT,
            u_segs=rot_segs, v_rings=8 if detail >= 2 else 4)
    _radial_windows(glow, 'rot-dome-lit', 0.0, 11.4, 0.0, 14.5, 20 if detail >= 2 else 10,
                    1.35, 1.35, 0.24, gmat, CANDLE)
    n_ribs = 20 if detail >= 3 else (12 if detail == 2 else 6)
    for i in range(n_ribs):
        th = (2.0 * math.pi) * (i / float(n_ribs))
        c, s = math.cos(th), math.sin(th)
        _sstrut(hull, f'rot-drib-a-{i}', (c * 19.3, 7.2, s * 19.3), (c * 12.2, 13.2, s * 12.2),
                0.68, hmat, color=SILVER, sides=6, detail=detail)
        _sstrut(hull, f'rot-drib-b-{i}', (c * 12.2, 13.2, s * 12.2), (c * 5.2, 15.8, s * 5.2),
                0.58, hmat, color=SILVER, sides=6, detail=detail)
    # Illuminated Cathedral Lantern Cupola Drum atop the dome (y = 14.8..18.2)
    _sprism(hull, 'rot-lantern', (0.0, 16.4, 0.0), 6.2, 5.6, 3.8, 12, hmat,
            color=SILVER_DIM, bevel=0.14, detail=detail)
    _radial_windows(glow, 'rot-lan-w', 0.0, 16.4, 0.0, 6.0, 12 if detail >= 2 else 6,
                    1.15, 1.95, 0.18, gmat, CANDLE_HI)
    # Soaring Central Clustered Gothic Wakeglass Spire reaching y = +48.3 (beacon 48.4)
    _gothic_spire(hull, glow, glaze, mats, 'center-spire', (0.0, 17.6, 0.0),
                  30.7, 4.8, wakeglass=True, detail=detail)
    # Sculpted static silver Astrolabe Bearing Collars seating the rotating orrery around center-spire!
    sk.prism(hull, 'spire-orr-bear-lo', (0.0, 26.0, 0.0), 4.05, 3.85, 2.2, 16 if detail >= 2 else 10,
             hmat, color=SILVER, bevel=0.10 if detail >= 2 else 0.0)
    sk.prism(hull, 'spire-orr-bear-hi', (0.0, 35.2, 0.0), 3.15, 2.95, 1.8, 16 if detail >= 2 else 10,
             hmat, color=SILVER, bevel=0.08 if detail >= 2 else 0.0)

    # Restrained Gothic Crypt Keel beneath the central rotunda (y = -6.6..-24.5)
    _sprism(hull, 'crypt-t1', (0.0, -9.8, 0.0), 14.5, 19.5, 6.8, 16, hmat,
            color=MID_DARK, bevel=0.22, detail=detail)
    _sprism(hull, 'crypt-t2', (0.0, -15.6, 0.0), 8.2, 13.8, 5.4, 12, hmat,
            color=MIDNIGHT, bevel=0.18, detail=detail)
    _radial_windows(glow, 'crypt-w', 0.0, -15.2, 0.0, 11.4, 12 if detail >= 2 else 6,
                    1.4, 1.1, 0.20, gmat, CANDLE)
    _sprism(hull, 'crypt-tip', (0.0, -21.2, 0.0), 1.4, 7.6, 6.2, 8, hmat,
            color=SILVER_DIM, detail=detail)
    sk.prism(glow, 'crypt-wake', (0.0, -24.4, 0.0), 1.25, 1.25, 1.15, 8, gmat, color=WAKE_LIT)

    # =========================================================================
    # 2. FOUR SWEEPING BARREL-VAULTED GOTHIC SANCTUARY NAVE ARMS (72, 144, 216, 288 deg)
    # =========================================================================
    nave_specs = [
        ('nave-ne',  72.0, 16.5, 76.5, 45.5),
        ('nave-nw', 144.0, 16.5, 75.0, 42.5),
        ('nave-sw', 216.0, 16.5, 75.5, 44.0),
        ('nave-se', 288.0, 16.5, 77.0, 46.5),
    ]
    for nname, ndeg, r0, r1, stop in nave_specs:
        _cathedral_nave_arm(hull, glow, glaze, mats, nname, ndeg, r0, r1, stop, detail=detail)

    # =========================================================================
    # 3. FIVE TERRACED ILLUMINATED CLOISTER GARDEN COURTYARDS (36, 108, 180, 252, 324 deg)
    # =========================================================================
    for qi, qdeg in enumerate((36.0, 108.0, 180.0, 252.0, 324.0)):
        _cloister_garden_courtyard(hull, glow, glaze, mats, f'cloister-{qi}', qdeg,
                                   detail=detail, is_fore_quadrant=(qdeg < 60.0 or qdeg > 300.0))

    # =========================================================================
    # 4. OPEN STARLIGHT +X GRAND CATHEDRAL ENTRANCE PLAZA (0 deg arm!)
    #    Sculpted Ornate Gothic Westwork Facade (x <= 32.85 < 33.0!) + Open Starlight Causeway!
    # =========================================================================
    _sbox(hull, 'facade-choir', (24.5, 0.4, 0.0), (15.4, 14.4, 22.8), hmat,
          color=MIDNIGHT, bevel=0.28, detail=detail)
    _subdiv_barrel_vault(hull, 'facade-vault', (24.5, 7.4, 0.0), 19.6, 7.0, 14.8, hmat,
                         color=MID_LIGHT, arch_segs=12 if detail >= 2 else 6,
                         rot_y=math.pi * 0.5, detail=detail)
    # Stepped Sculpted Gothic Westwork Facade Bulkhead (strictly x <= 32.82 < 33.0!)
    _sbox(hull, 'facade-wall', (30.8, 1.8, 0.0), (3.0, 16.8, 24.4), hmat,
          color=MIDNIGHT, bevel=0.20, detail=detail)
    # Recessed sculpted dark stone facade niches + bold weathered-silver Gothic cornice bands!
    sk.box(hull, 'facade-cornice-mid', (32.15, 2.2, 0.0), (0.95, 0.72, 24.8), hmat, color=SILVER)
    sk.box(hull, 'facade-cornice-top', (32.15, 10.2, 0.0), (1.05, 0.85, 24.2), hmat, color=SILVER)
    # Sculpted stone vertical Gothic buttress pilasters framing the Westwork facade (x <= 32.8!)
    for pi, pz_p in enumerate((-10.4, -7.2, 7.2, 10.4)):
        _sbox(hull, f'facade-pil-{pi}', (32.20, 2.4, pz_p), (1.10, 17.6, 1.15), hmat,
              color=SILVER, bevel=0.06, detail=min(detail, 2))
        if detail >= 2:
            sk.prism(hull, f'facade-ppin-{pi}', (32.20, 12.8, pz_p), 0.70, 0.12, 3.8, 6, hmat, color=SILVER)
    # Flanking tall arched stained-glass side-lancets on the Westwork wings (z = +-8.8, x <= 32.78!)
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        sk.box(glaze, f'facade-side-gz-{s_tag}', (32.42, 6.2, side * 8.8), (0.18, 5.2, 1.9), zmat, color=AMBER_GZ)
        sk.box(glow, f'facade-side-lit-{s_tag}', (32.56, 6.2, side * 8.8), (0.14, 4.4, 1.3), gmat, color=CANDLE_HI)
        sk.box(glow, f'facade-lo-lit-{s_tag}', (32.56, -1.6, side * 8.8), (0.14, 4.2, 1.4), gmat, color=CANDLE)

    # Pointed Gothic Gable Pediment filled with stepped silver stonework & Wakeglass trefoil (x <= 32.3!)
    _sbox(hull, 'facade-tymp-a', (31.2, 12.2, 0.0), (2.0, 3.6, 14.5), hmat, color=MID_LIGHT, detail=min(detail, 2))
    _sbox(hull, 'facade-tymp-b', (31.2, 15.0, 0.0), (1.8, 3.0, 7.8), hmat, color=SILVER_DIM, detail=min(detail, 2))
    sk.cyl_x(glow, 'facade-trefoil', (32.25, 13.6, 0.0), 1.35, 0.14, 12, gmat, color=WAKE_LIT)
    _sstrut(hull, 'facade-gbl-n', (31.4, 10.0, 11.4), (31.4, 18.6, 0.0),
            1.65, hmat, color=SILVER, sides=6, detail=detail)
    _sstrut(hull, 'facade-gbl-s', (31.4, 10.0, -11.4), (31.4, 18.6, 0.0),
            1.65, hmat, color=SILVER, sides=6, detail=detail)
    sk.prism(hull, 'facade-fin', (31.4, 20.6, 0.0), 1.1, 0.16, 4.6, 6, hmat, color=SILVER)
    sk.prism(glow, 'facade-finw', (31.4, 20.4, 0.0), 0.65, 0.24, 1.6, 6, gmat, color=WAKE_LIT)

    # DEEP STEPPED ARCHED GOTHIC CATHEDRAL ENTRANCE PORTAL (strictly x <= 32.85 < 33.0!)
    # Replaces flat rectangle with a grand arched glowing nave portal & stepped silver archivolts!
    sk.barrel_vault(hull, 'portal-arch-outer', (32.10, -4.6, 0.0), 13.2, 6.8, 1.15, hmat,
                    color=SILVER, arch_segs=14 if detail >= 2 else 8, rot_y=math.pi * 0.5)
    sk.barrel_vault(hull, 'portal-arch-mid', (32.28, -4.6, 0.0), 11.4, 5.9, 0.85, hmat,
                    color=MID_DARK, arch_segs=12 if detail >= 2 else 8, rot_y=math.pi * 0.5)
    sk.barrel_vault(glaze, 'portal-arch-gz', (32.52, -4.6, 0.0), 10.2, 5.2, 0.22, zmat,
                    color=AMBER_GZ, arch_segs=12 if detail >= 2 else 8, rot_y=math.pi * 0.5)
    sk.barrel_vault(glow, 'portal-arch-lit', (32.64, -4.6, 0.0), 9.2, 4.6, 0.16, gmat,
                    color=CANDLE_HI, arch_segs=12 if detail >= 2 else 8, rot_y=math.pi * 0.5)
    # Crisp vertical Gothic portal mullions & silver tympanum transom (x <= 32.84!)
    if detail >= 2:
        for mz_p in (-3.0, -1.5, 0.0, 1.5, 3.0):
            mh_p = 4.6 if abs(mz_p) < 0.5 else (4.2 if abs(mz_p) < 2.0 else 3.4)
            sk.box(hull, f'portal-mul-{int(mz_p*10)}', (32.74, -4.6 + mh_p * 0.5, mz_p),
                   (0.18, mh_p, 0.24), hmat, color=SILVER)
        sk.box(hull, 'portal-transom', (32.74, -1.8, 0.0), (0.20, 0.28, 9.8), hmat, color=SILVER)

    # ORNATE 3D SCULPTED RADIANT ROSE-WINDOW OCULUS crowning the portal (x <= 32.84!)
    sk.cyl_x(hull, 'rose-rim-out', (32.28, 6.2, 0.0), 4.45, 0.80, 24 if detail >= 2 else 12,
             hmat, color=SILVER)
    sk.cyl_x(hull, 'rose-rim-in', (32.48, 6.2, 0.0), 3.85, 0.50, 22 if detail >= 2 else 12,
             hmat, color=MID_DARK)
    sk.cyl_x(glaze, 'rose-amber-gz', (32.60, 6.2, 0.0), 3.55, 0.16, 20 if detail >= 2 else 10,
             zmat, color=AMBER_GZ)
    sk.cyl_x(glow, 'rose-amber-lit', (32.68, 6.2, 0.0), 3.00, 0.12, 18 if detail >= 2 else 10,
             gmat, color=CANDLE_HI)
    sk.cyl_x(glow, 'rose-wake-core', (32.76, 6.2, 0.0), 1.30, 0.10, 14 if detail >= 2 else 8,
             gmat, color=WAKE_LIT)
    if detail >= 2:
        for ti, ang in enumerate((0.0, 30.0, 60.0, 90.0, 120.0, 150.0)):
            sk.box(hull, f'rose-spoke-{ti}', (32.76, 6.2, 0.0), (0.14, 7.2, 0.22),
                   hmat, color=SILVER, rot_euler=(math.radians(ang), 0.0, 0.0))
        # Inner concentric silver stone tracery ring on the Rose Window
        r_trac = sk.ring_tube(hull, 'rose-trac-ring', (32.76, 6.2, 0.0), 2.15, 0.26, 0.16,
                              hmat, color=SILVER, segs=18)
        r_trac.rotation_euler = (0.0, math.pi * 0.5, 0.0)

    # Towering Buttressed Twin Gothic Belfry Spires framing the Grand Entrance at (29.8, y, +-14.8)!
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        bz_t = side * 14.8
        _sprism(hull, f'belfry-base-{s_tag}', (29.8, 3.0, bz_t), 4.7, 4.1, 20.6, 8, hmat,
                color=MIDNIGHT, bevel=0.20, detail=detail)
        # Projecting weathered-silver Gothic corner buttresses, stone belts & warm belfry lancets!
        if detail >= 2:
            for cy_b in (-1.0, 5.2, 11.4):
                sk.prism(hull, f'belfry-belt-{s_tag}-{int(cy_b+10)}', (29.8, cy_b, bz_t),
                         4.85, 4.75, 0.72, 8, hmat, color=SILVER)
            for ci_b in range(4):
                th_c = math.radians(45 + ci_b * 90)
                _sbox(hull, f'belfry-but-{s_tag}-{ci_b}',
                      (29.8 + math.cos(th_c) * 4.4, 2.8, bz_t + math.sin(th_c) * 4.4),
                      (1.2, 19.6, 1.2), hmat, color=SILVER_DIM, rot_y=-th_c, detail=min(detail, 2))
            _radial_windows(glow, f'belfry-lan-{s_tag}', 29.8, 7.8, bz_t, 4.06, 4,
                            1.55, 3.8, 0.48, gmat, CANDLE_HI)
            _radial_windows(glow, f'belfry-low-{s_tag}', 29.8, 1.8, bz_t, 4.26, 4,
                            1.45, 3.2, 0.48, gmat, CANDLE)
        _gothic_spire(hull, glow, glaze, mats, f'belfry-spire-{s_tag}',
                      (29.8, 12.4, bz_t), 32.1, 3.6, wakeglass=True, detail=detail)

    # Wide Open Illuminated Pilgrim Landing Causeway (x = +31.0..+77.5, y_top <= -5.10, width 21.4!)
    _sbox(hull, 'causeway-keel', (54.2, -7.8, 0.0), (47.5, 3.6, 17.8), hmat,
          color=MID_DARK, bevel=0.22, detail=detail)
    # Sculpted Gothic stone ribs running underneath the causeway viaduct
    if detail >= 2:
        for ri, rx_k in enumerate((36.5, 45.6, 54.5, 63.5, 72.5)):
            sk.box(hull, f'causeway-rib-{ri}', (rx_k, -8.4, 0.0), (1.4, 3.8, 19.2),
                   hmat, color=SILVER_DIM)
    _sbox(hull, 'causeway-deck', (54.2, -5.65, 0.0), (47.5, 1.10, 21.6), hmat,
          color=MIDNIGHT, bevel=0.12, detail=detail)
    _sbox(hull, 'causeway-pave', (54.0, -5.18, 0.0), (45.0, 0.24, 15.6), hmat,
          color=SILVER_DIM, bevel=0.04, detail=detail)
    # Dark midnight-blue inlaid liturgical floor border runners along causeway deck (y <= -5.02!)
    for side in (-1.0, 1.0):
        sk.box(hull, f'causeway-inlay-{int(side)}', (54.0, -5.08, side * 6.8), (44.0, 0.14, 0.95),
               hmat, color=MIDNIGHT)

    # Ornate Basilica Landing Berth Pad centered at (45.6, -5.05, 0.0) (all verts strictly y <= -4.92!)
    sk.box(hull, 'pad-trim-n', (45.6, -5.04, 5.6), (13.0, 0.20, 0.68), hmat, color=SILVER)
    sk.box(hull, 'pad-trim-s', (45.6, -5.04, -5.6), (13.0, 0.20, 0.68), hmat, color=SILVER)
    sk.box(hull, 'pad-trim-w', (39.3, -5.04, 0.0), (0.68, 0.20, 11.8), hmat, color=SILVER)
    sk.box(hull, 'pad-trim-e', (51.9, -5.04, 0.0), (0.68, 0.20, 11.8), hmat, color=SILVER)
    sk.box(glow, 'pad-glow-n', (45.6, -4.95, 5.1), (11.8, 0.12, 0.28), gmat, color=CANDLE_HI)
    sk.box(glow, 'pad-glow-s', (45.6, -4.95, -5.1), (11.8, 0.12, 0.28), gmat, color=CANDLE_HI)
    sk.box(glow, 'pad-glow-w', (39.8, -4.95, 0.0), (0.28, 0.12, 10.4), gmat, color=WAKE_LIT)
    sk.box(glow, 'pad-glow-e', (51.4, -4.95, 0.0), (0.28, 0.12, 10.4), gmat, color=WAKE_LIT)
    sk.ring_tube(glow, 'pad-rose-sigil', (45.6, -4.96, 0.0), 3.1, 0.28, 0.10,
                 gmat, color=CANDLE_HI, segs=16 if detail >= 2 else 10)
    for ci, cx in enumerate((56.0, 60.2, 64.4, 68.6, 72.8, 76.4)):
        sk.box(glow, f'causeway-lead-{ci}', (cx, -5.04, 0.0), (1.8, 0.12, 0.56), gmat,
               color=CANDLE_HI if ci % 2 == 0 else WAKE_LIT)

    # Low Weathered-Silver Gothic Balustrades, Warm Braziers & Flanking Outer Garden Quays (|z| >= 9.9!)
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        _sbox(hull, f'balustrade-{s_tag}', (54.5, -4.55, side * 10.4), (44.0, 1.15, 0.95),
              hmat, color=SILVER, bevel=0.06, detail=detail)
        for bi in range(8 if detail >= 2 else 4):
            bx = 35.5 + (40.5 * bi) / float(7 if detail >= 2 else 3)
            sk.prism(hull, f'brazier-ped-{s_tag}-{bi}', (bx, -3.75, side * 10.5),
                     0.52, 0.36, 1.65, 6, hmat, color=SILVER_DIM)
            sk.prism(glow, f'brazier-lit-{s_tag}-{bi}', (bx, -2.75, side * 10.5),
                     0.56, 0.56, 0.65, 6, gmat, color=CANDLE_HI)

        _sbox(hull, f'quay-deck-{s_tag}', (48.5, -5.10, side * 16.2), (31.0, 2.2, 11.2),
              hmat, color=MIDNIGHT, bevel=0.14, detail=detail)
        sk.box(hull, f'quay-edge-{s_tag}', (48.5, -3.95, side * 21.4), (31.0, 0.65, 0.95),
               hmat, color=SILVER)
        sk.box(glaze, f'quay-garden-{s_tag}', (48.5, -3.92, side * 16.4), (25.5, 0.32, 6.4),
               zmat, color=GARDEN_GZ)
        if detail >= 2:
            for qi, qx in enumerate((38.5, 48.5, 58.5)):
                _sprism(hull, f'quay-pin-{s_tag}-{qi}', (qx, -1.6, side * 20.6),
                        1.05, 0.18, 6.8, 6, hmat, color=SILVER, detail=min(detail, 2))
                sk.prism(glow, f'quay-pinw-{s_tag}-{qi}', (qx, -0.4, side * 20.6),
                         0.55, 0.24, 1.8, 6, gmat, color=WAKE_LIT if qi == 1 else CANDLE_HI)
                _sbox(hull, f'quay-finger-{s_tag}-{qi}', (qx, -5.2, side * 24.2), (4.2, 1.4, 5.4),
                      hmat, color=MID_LIGHT, bevel=0.08, detail=min(detail, 2))
        _sprism(hull, f'tip-beacon-b-{s_tag}', (76.8, -3.6, side * 11.8), 2.2, 1.7, 6.2, 8, hmat,
                color=MIDNIGHT, bevel=0.12, detail=min(detail, 2))
        _gothic_spire(hull, glow, glaze, mats, f'tip-beacon-s-{s_tag}',
                      (76.8, -1.2, side * 11.8), 12.2, 1.48, wakeglass=True, detail=min(detail, 2))

    # =========================================================================
    # 5. DELICATE SPINNING CELESTIAL WAKEGLASS ASTROLABE ORRERY
    #    (RIMWARD_RING_GROUP at ring_y = +26.0, seated on spire-orr-bear-lo/hi
    #     with 0.25u mechanical bearing clearance, 100% single-component cohesive!)
    # =========================================================================
    ring_y = 26.0
    o_segs = 48 if detail >= 3 else (30 if detail == 2 else 18)
    # Rotating inner gimbal bearing collars embracing static spire-orr-bear-lo (r=4.05) & hi (r=3.15)
    sk.ring_tube(rhull, 'orrery-hub-lo', (0.0, 0.0, 0.0), 4.75, 0.95, 1.35,
                 hmat, color=SILVER, segs=max(16, o_segs // 2), bevel=0.08 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'orrery-hub-hi', (0.0, 9.2, 0.0), 3.85, 0.85, 1.15,
                 hmat, color=SILVER, segs=max(16, o_segs // 2), bevel=0.08 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'orrery-outer-band', (0.0, 0.0, 0.0), 25.0, 1.15, 0.78,
                 hmat, color=SILVER, segs=o_segs, bevel=0.12 if detail >= 2 else 0.0)
    sk.ring_tube(rglow, 'orrery-outer-wake', (0.0, 0.0, 0.0), 25.45, 0.42, 0.34,
                 gmat, color=WAKE_LIT, segs=o_segs)
    tilt_x = math.radians(11.0)
    tilt_z = math.radians(6.0)
    zod_h = sk.ring_tube(rhull, 'orrery-zodiac', (0.0, 1.2, 0.0), 17.5, 0.85, 0.56,
                         hmat, color=SILVER_DIM, segs=o_segs)
    zod_h.rotation_euler = (tilt_x, 0.0, tilt_z)
    zod_g = sk.ring_tube(rglow, 'orrery-zodiac-g', (0.0, 1.2, 0.0), 17.80, 0.38, 0.26,
                         gmat, color=CANDLE_HI, segs=o_segs)
    zod_g.rotation_euler = (tilt_x, 0.0, tilt_z)
    sk.ring_tube(rhull, 'orrery-crown', (0.0, 9.2, 0.0), 11.5, 0.72, 0.52,
                 hmat, color=SILVER, segs=max(16, o_segs // 2))
    sk.ring_tube(rglow, 'orrery-crown-w', (0.0, 9.2, 0.0), 11.78, 0.36, 0.24,
                 gmat, color=WAKE_LIT, segs=max(16, o_segs // 2))

    # Helper to compute exact rotated point on tilted zodiac ring (matches Blender XYZ Euler)
    from mathutils import Euler as _Euler
    zod_mat = _Euler((tilt_x, 0.0, tilt_z), 'XYZ').to_matrix()

    for i in range(8):
        if detail == 1 and i % 2 == 1:
            continue
        th = (2.0 * math.pi) * (i / 8.0)
        cx_o, cz_o = math.cos(th), math.sin(th)
        px, pz = cx_o * 25.0, cz_o * 25.0
        sk.prism(rhull, f'orrery-shrine-{i}', (px, 0.2, pz), 1.38, 1.18, 2.8, 6, hmat,
                 color=MID_LIGHT if i % 2 == 0 else SILVER_DIM, bevel=0.06 if detail >= 2 else 0.0)
        sk.prism(rglaze, f'orrery-wgz-{i}', (px, 2.25, pz), 0.85, 0.18, 2.3, 6, zmat, color=WAKE_GLAZE)
        sk.prism(rglow, f'orrery-wlit-{i}', (px, 2.25, pz), 0.56, 0.14, 1.7, 6, gmat, color=WAKE_LIT)
        sk.prism(rhull, f'orrery-drop-{i}', (px, -1.75, pz), 0.14, 0.76, 1.9, 6, hmat, color=SILVER)
        if i % 2 == 0:
            # Diagonal gothic arm uniting outer band -> upper crown
            sk.strut(rhull, f'orrery-arm-{i}', (px, 0.2, pz), (cx_o * 11.5, 9.2, cz_o * 11.5),
                     0.44, hmat, color=SILVER, sides=5)
            # Radial Gothic astrolabe spokes grounding outer band & crown into rotating spire bearing hubs!
            sk.strut(rhull, f'orrery-rad-lo-{i}', (cx_o * 4.5, 0.0, cz_o * 4.5), (px, 0.0, pz),
                     0.46, hmat, color=SILVER, sides=5)
            sk.strut(rhull, f'orrery-rad-hi-{i}', (cx_o * 3.6, 9.2, cz_o * 3.6), (cx_o * 11.5, 9.2, cz_o * 11.5),
                     0.42, hmat, color=SILVER, sides=5)
            sk.strut(rhull, f'orrery-hub-rib-{i}', (cx_o * 4.7, 0.0, cz_o * 4.7), (cx_o * 3.85, 9.2, cz_o * 3.85),
                     0.38, hmat, color=SILVER_DIM, sides=5)
            # Explicit gimbal trunnion pin connecting the tilted zodiac ring cleanly into radial spoke & diagonal arm!
            # Local Blender circle point (17.5 cos th, -17.5 sin th, 0) rotated by zod_mat -> station (x, z, -y)
            b_pt = zod_mat @ Vector((17.5 * cx_o, -17.5 * cz_o, 0.0))
            zx_s, zy_s, zz_s = b_pt.x, 1.2 + b_pt.z, -b_pt.y
            sk.strut(rhull, f'orrery-zod-pin-{i}', (cx_o * 17.5, 0.0, cz_o * 17.5), (zx_s, zy_s, zz_s),
                     0.56, hmat, color=SILVER, sides=5)
            sk.prism(rhull, f'orrery-zod-boss-{i}', (zx_s, zy_s, zz_s), 0.72, 0.72, 0.95, 6, hmat, color=SILVER)
            # Pointer prism seated directly onto outer shrine (zero floating gap!)
            sk.prism(rglow, f'orrery-ptr-{i}', (cx_o * 26.25, 0.0, cz_o * 26.25),
                     0.42, 0.34, 0.62, 6, gmat, color=CANDLE_HI)

    return {'ring_y': ring_y, 'beacon_y': 48.6, 'mega': True}
