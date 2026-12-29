"""Red Ledger orbital mega-station — Captured Multi-Asteroid Mining Cluster & Brutalist Forked-Claw Toll-Citadel.

Visual charter: docs/FactionExamples/04-red-ledger-station.png
Palette harmony: scripts/ship_skins/redledger.py
  - Dark captured iron:      #2D292D / #413C3F / #1D1A1E
  - Weathered salvage plate: #614833
  - Tarnished copper trim:   #886140
  - Asteroid basalt anchor:  #594235 / #423026 / #725643
  - Dried-blood crimson:     #902F23 / #6C2118
  - Amber foundry/work glow: #F09B3E / #FFC468

Bespoke Archetype — Unified 4-Asteroid Lashed Mining Fortress (zero halo rings, zero symmetrical cross-arms):
  1. Colossal Craggy Central Captured Asteroid Citadel ((-14, -4, -4), ~52u wide, y=-36..+28):
     high-resolution multi-lobe sculpted fractured basalt rock impaled by the brutalist dark-iron
     Counting-House & Tribute Vault Monolith (x=-4..+32, dense vertical pilaster ribbing, terraced
     battlements, roof cranes, spiked Debt-Vault Command Spire stabbing to y=+49.2), colossal
     horizontal Captured Refinery Drum (r=8.5, len=24) banded in dried-blood crimson with glowing
     blast-furnace mouth, circular armored vault bulkhead hatch, sloped dried-red Armor Buttress
     Shield, and cantilevered port-aft ore terrace.
  2. Three Huge Satellite Captured Asteroids brutally lashed into ONE unified fortress complex:
     - Ore-Crusher Rock (-60, +16, -38): craggy basalt pierced by twin mining drill towers,
       glowing orange blast-smelter furnace & spiked crane boom, tethered to the central citadel
       by an elevated sagging catenary iron chain-truss ore conveyor AND cross-lashed to Tribute Vault Rock.
     - Salvage Holding Rock (-46, -14, +52): jagged basalt boulder encrusted with iron holding-cages,
       boarding crane gantries, salvage claw & crimson tally banners, anchored to the central citadel
       and port terrace via a heavy sagging boarding chain-conveyor & clamped salvage gantry boom.
     - Tribute Vault Rock (+8, +14, -62): craggy basalt rock bolted with heavy dark-iron vault bunkers,
       circular blast door & twin spiked watch-spires, linked to the starboard smelter flank via a
       fortified armored toll chain-bridge & diagonal tension cable-truss.
  3. +X Docking Approach — Colossal Outstretched Forked Boarding-Claw Jaws:
     4 staggered articulated dark-iron & crimson Forked Grappling Claw Booms with copper hydraulic
     pistons, space-frame trusses & serrated pincer jaws thrusting menacingly forward along +X
     (reaching x=+76.9, strictly |z| >= 11.2 or y >= +10.5), framing an open unroofed riveted iron
     Toll-Anchorage Landing Apron centered at (45.6, -5.1, 0) with amber furnace hazard strips.
  4. Rotating Ventral Ore-Centrifuge & Spiked Salvage Cage (RIMWARD_RING_GROUP at ring_y=-28.0,
     r=28.0, local y in [-4.8, +4.8]): grinding spiked rock-crusher cage seated flush on a heavy
     ventral iron bearing collar beneath the central asteroid.
"""
import math
import bpy
import bmesh
from mathutils import Vector
import station_kit as sk

IRON_BASE   = '#2D292D'
IRON_LIGHT  = '#413C3F'
IRON_MID    = '#363237'
IRON_DARK   = '#1D1A1E'
RECESS      = '#131114'
SALVAGE     = '#614833'
COPPER_TRIM = '#886140'
TALLY_RED   = '#902F23'
RED_DARK    = '#6C2118'
ROCK_MID    = '#594235'
ROCK_DARK   = '#34241C'
ROCK_LIGHT  = '#82634D'
ROCK_ORE    = '#6E3222'
GLOW_AMBER  = '#F09B3E'
GLOW_HOT    = '#FFC468'
GLAZE_AMBER = '#6E4624'


def _srgb_to_lin(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def _hex_lin(hex_str):
    s = hex_str.lstrip('#')
    return (
        _srgb_to_lin(int(s[0:2], 16) / 255.0),
        _srgb_to_lin(int(s[2:4], 16) / 255.0),
        _srgb_to_lin(int(s[4:6], 16) / 255.0),
    )


def _apply_uv_and_tag(parts, name, bm, loc, rot, mat, color, role='hull', quat=None):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    if quat is not None:
        obj.rotation_mode = 'QUATERNION'
        obj.rotation_quaternion = quat
    else:
        obj.rotation_euler = rot
    sk._apply_box_uv(obj)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    if color is not None:
        obj['part_col'] = color
    parts.append(obj)
    return obj


def _seg_box(parts, name, loc, size, mat, color=None, role='hull',
             rot_y=0.0, rot_euler=None, step=2.8, detail=3):
    """Watertight architectural box subdivided along its longest axis on lod0."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    if detail < 3 or max(sx, sy, sz) <= step * 1.15:
        return sk.box(parts, name, loc, size, mat, color=color, role=role,
                      bevel=0.14 if detail >= 2 else 0.0, rot_y=rot_y, rot_euler=rot_euler)
    bx, by, bz = sx, sz, sy
    hx, hy, hz = bx * 0.5, by * 0.5, bz * 0.5
    bm = bmesh.new()
    if bx >= by and bx >= bz:
        nx = max(1, int(math.ceil(bx / step)))
        rings = []
        for i in range(nx + 1):
            x = -hx + bx * (i / float(nx))
            rings.append([
                bm.verts.new((x, -hy, -hz)),
                bm.verts.new((x,  hy, -hz)),
                bm.verts.new((x,  hy,  hz)),
                bm.verts.new((x, -hy,  hz)),
            ])
        for i in range(nx):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(4):
                j2 = (j + 1) % 4
                bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    elif by >= bz:
        ny = max(1, int(math.ceil(by / step)))
        rings = []
        for i in range(ny + 1):
            y = -hy + by * (i / float(ny))
            rings.append([
                bm.verts.new((-hx, y, -hz)),
                bm.verts.new(( hx, y, -hz)),
                bm.verts.new(( hx, y,  hz)),
                bm.verts.new((-hx, y,  hz)),
            ])
        for i in range(ny):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(4):
                j2 = (j + 1) % 4
                bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
        bm.faces.new(rings[0])
        bm.faces.new(list(reversed(rings[-1])))
    else:
        nz = max(1, int(math.ceil(bz / step)))
        rings = []
        for i in range(nz + 1):
            z = -hz + bz * (i / float(nz))
            rings.append([
                bm.verts.new((-hx, -hy, z)),
                bm.verts.new(( hx, -hy, z)),
                bm.verts.new(( hx,  hy, z)),
                bm.verts.new((-hx,  hy, z)),
            ])
        for i in range(nz):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(4):
                j2 = (j + 1) % 4
                bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    rot = rot_euler if rot_euler is not None else sk.brot_y(rot_y)
    return _apply_uv_and_tag(parts, name, bm, sk.bloc(loc), rot, mat, color, role)


def _seg_strut(parts, name, p0, p1, thickness, mat, color=None, role='hull',
               sides=6, step=2.2, detail=3):
    """Watertight polygonal riveted girder strut with intermediate rings on lod0."""
    a = Vector(sk.bloc(p0))
    b = Vector(sk.bloc(p1))
    diff = b - a
    length = diff.length
    if length < 1e-4:
        return None
    n_seg = max(1, int(math.ceil(length / step))) if detail >= 3 else 1
    if n_seg == 1:
        return sk.strut(parts, name, p0, p1, thickness, mat, color=color, role=role, sides=sides)
    mid = (a + b) * 0.5
    quat = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    rad = float(thickness) * 0.5
    s_n = max(4, int(sides))
    bm = bmesh.new()
    rings = []
    for i in range(n_seg + 1):
        z = -length * 0.5 + length * (i / float(n_seg))
        ring = []
        for j in range(s_n):
            th = (2.0 * math.pi) * (j / float(s_n))
            ring.append(bm.verts.new((rad * math.cos(th), rad * math.sin(th), z)))
        rings.append(ring)
    for i in range(n_seg):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(s_n):
            j2 = (j + 1) % s_n
            bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _apply_uv_and_tag(parts, name, bm, mid, (0, 0, 0), mat, color, role, quat=quat)


def _sculpt_asteroid(parts, name, center, radii, seed, mat, detail=3,
                     rot_euler=(0.0, 0.0, 0.0), hero=False):
    """Sculpt a craggy, sharply fractured basalt asteroid boulder with rich crevice-to-ridge vertex colors."""
    r = sk.rng(seed)
    if hero:
        subdiv = 4 if detail >= 3 else (3 if detail == 2 else 2)
    else:
        subdiv = 3 if detail >= 3 else (2 if detail == 2 else 1)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)

    # 6-octave deterministic ridged fracture waves for razor-sharp craggy basalt strata
    waves = []
    for freq, amp in ((1.6, 0.17), (2.4, 0.14), (3.7, 0.095), (5.5, 0.06), (8.2, 0.04), (11.5, 0.025)):
        vx = r() * 2.0 - 1.0
        vy = r() * 2.0 - 1.0
        vz = r() * 2.0 - 1.0
        vlen = math.sqrt(vx * vx + vy * vy + vz * vz) + 1e-6
        waves.append((vx / vlen * freq, vy / vlen * freq, vz / vlen * freq, r() * 6.283, amp))

    # 4 planar basalt fracture cleavage cuts
    planes = []
    for _ in range(4):
        px = r() * 2.0 - 1.0
        py = r() * 2.0 - 1.0
        pz = r() * 2.0 - 1.0
        plen = math.sqrt(px * px + py * py + pz * pz) + 1e-6
        planes.append((px / plen, py / plen, pz / plen, 0.58 + r() * 0.26))

    rx, ry, rz = float(radii[0]), float(radii[1]), float(radii[2])
    vert_ridge = {}
    for v in bm.verts:
        p = v.co.normalized()
        disp = 1.0
        ore_val = 0.0
        for wi, (wx, wy, wz, ph, amp) in enumerate(waves):
            s = math.sin(p.x * wx + p.y * wy + p.z * wz + ph)
            ridge = (1.0 - abs(s)) ** 1.35
            disp += (ridge * 2.0 - 1.0) * amp
            if wi == 2:
                ore_val = max(0.0, 1.0 - abs(s + 0.15) * 4.5)
        for (px, py, pz, cut_d) in planes:
            d = p.x * px + p.y * py + p.z * pz
            if d > cut_d:
                disp -= (d - cut_d) * 0.62
        disp = max(0.56, min(1.30, disp))
        v.co = Vector((p.x * rx * disp, p.y * rz * disp, p.z * ry * disp))
        vert_ridge[v.index] = (disp, ore_val)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = sk.bloc(center)
    obj.rotation_euler = rot_euler
    sk._apply_box_uv(obj, scale=0.09)

    col_dark = _hex_lin(ROCK_DARK)
    col_mid = _hex_lin(ROCK_MID)
    col_light = _hex_lin(ROCK_LIGHT)
    col_ore = _hex_lin(ROCK_ORE)
    attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    n_loops = len(mesh.loops)
    buf = [0.0] * (n_loops * 4)
    for poly in mesh.polygons:
        n = poly.normal
        up_lift = max(-0.22, min(0.28, n.z * 0.25))
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            disp, ore_val = vert_ridge.get(vi, (1.0, 0.0))
            t = max(0.0, min(1.0, (disp - 0.70) / 0.48 + up_lift))
            if t < 0.5:
                u = t * 2.0
                cr = col_dark[0] * (1.0 - u) + col_mid[0] * u
                cg = col_dark[1] * (1.0 - u) + col_mid[1] * u
                cb = col_dark[2] * (1.0 - u) + col_mid[2] * u
            else:
                u = (t - 0.5) * 2.0
                cr = col_mid[0] * (1.0 - u) + col_light[0] * u
                cg = col_mid[1] * (1.0 - u) + col_light[1] * u
                cb = col_mid[2] * (1.0 - u) + col_light[2] * u
            if ore_val > 0.14:
                ov = min(0.50, ore_val * 0.50)
                cr = cr * (1.0 - ov) + col_ore[0] * ov
                cg = cg * (1.0 - ov) + col_ore[1] * ov
                cb = cb * (1.0 - ov) + col_ore[2] * ov
            off = li * 4
            buf[off] = cr
            buf[off + 1] = cg
            buf[off + 2] = cb
            buf[off + 3] = 1.0
    attr.data.foreach_set('color', buf)
    mesh.color_attributes.active_color = attr

    obj.data.materials.append(mat)
    obj['skin_role'] = 'hull'
    parts.append(obj)
    return obj


# ---------------------------------------------------------------------------
# Red Ledger brutalist architectural modules & dense facade greeble
# ---------------------------------------------------------------------------

def _carved_relief_panel(hull, name, loc, width, height, depth, face_axis='z',
                         rot_euler=None, hmat=None, detail=3):
    """Recessed brutalist geometric relief slab matching 04-red-ledger-station.png armor glyphs."""
    cx, cy, cz = loc
    sk.box(hull, f'{name}-bg', loc, (width, height, depth), hmat,
           color=SALVAGE, bevel=0.14 if detail >= 2 else 0.0, rot_euler=rot_euler)
    if detail < 2:
        return
    # Stepped carved geometric rib inlays across the salvage-plate slab
    n_bars = 5 if detail >= 3 else 3
    for i in range(n_bars):
        fy = -0.36 + 0.72 * (i / float(max(1, n_bars - 1)))
        if face_axis == 'z':
            sk.box(hull, f'{name}-r{i}', (cx, cy + height * fy, cz),
                   (width * (0.74 if i % 2 == 0 else 0.48), height * 0.07, depth + 0.35),
                   hmat, color=IRON_LIGHT if i % 2 == 0 else IRON_DARK, rot_euler=rot_euler)
        else:
            sk.box(hull, f'{name}-r{i}', (cx, cy + height * fy, cz),
                   (width + 0.35, height * 0.07, depth * (0.74 if i % 2 == 0 else 0.48)),
                   hmat, color=IRON_LIGHT if i % 2 == 0 else IRON_DARK, rot_euler=rot_euler)


def _roof_battlements(hull, glow, mats, name, center, width, depth, detail=3):
    """Break up flat citadel roofs with armored parapet crenels, vent stacks, pipes & watch-lights."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = center
    hw, hd = width * 0.5, depth * 0.5
    # Raised perimeter armor parapet blocks + crimson cornice
    for side_z in (-1.0, 1.0):
        sk.box(hull, f'{name}-parz-{int(side_z)}', (cx, cy + 0.85, cz + side_z * (hd - 0.55)),
               (width, 1.5, 1.1), hmat, color=IRON_DARK)
        sk.box(hull, f'{name}-redz-{int(side_z)}', (cx, cy + 1.65, cz + side_z * (hd - 0.55)),
               (width * 0.86, 0.42, 0.85), hmat, color=TALLY_RED)
    for side_x in (-1.0, 1.0):
        sk.box(hull, f'{name}-parx-{int(side_x)}', (cx + side_x * (hw - 0.55), cy + 0.85, cz),
               (1.1, 1.5, depth), hmat, color=IRON_LIGHT)
    if detail >= 2:
        # Roof mechanical vent housings, copper steam pipes & recessed amber grate lamps
        n_v = 3 if detail >= 3 else 2
        for vi in range(n_v):
            fx = -0.30 + 0.60 * (vi / float(max(1, n_v - 1)))
            sk.box(hull, f'{name}-vent-{vi}', (cx + width * fx, cy + 1.1, cz),
                   (width * 0.16, 1.8, depth * 0.46), hmat,
                   color=SALVAGE if vi % 2 == 0 else IRON_MID)
            sk.box(glow, f'{name}-vlit-{vi}', (cx + width * fx, cy + 2.05, cz),
                   (width * 0.10, 0.18, depth * 0.28), gmat, color=GLOW_AMBER, role='emissive')
        # Twin copper header pipes running along the deck
        for sz in (-hd * 0.55, hd * 0.55):
            _seg_strut(hull, f'{name}-pipe-{int(sz*10)}',
                       (cx - hw * 0.85, cy + 0.65, cz + sz),
                       (cx + hw * 0.85, cy + 0.65, cz + sz),
                       0.62, hmat, color=COPPER_TRIM, sides=6, step=2.8, detail=detail)


def _grapple_claw_boom(hull, glow, mats, name, base_loc, yaw_rad, length, jaw_spread,
                       pitch_rad=0.0, scale=1.0, detail=3):
    """Colossal articulated Red Ledger forked grappling claw boom with copper hydraulic pistons & trusses."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    cy, sy = math.cos(yaw_rad), math.sin(yaw_rad)
    cp, sp = math.cos(pitch_rad), math.sin(pitch_rad)
    fx, fy, fz = cy * cp, sp, sy * cp
    rx, rz = -sy, cy
    s = float(scale)

    def pt(d, dy=0.0, dr=0.0):
        return (bx + fx * d + rx * dr, by + fy * d + dy, bz + fz * d + rz * dr)

    # Heavy riveted armored shoulder housing + cheek plates
    sk.box(hull, f'{name}-shld', pt(2.2 * s), (5.8 * s, 4.6 * s, 4.8 * s), hmat,
           color=IRON_LIGHT, bevel=0.16 if detail >= 2 else 0.0, rot_y=-yaw_rad)
    sk.box(hull, f'{name}-shld-red', pt(2.2 * s, 2.4 * s), (4.8 * s, 0.52 * s, 2.6 * s), hmat,
           color=TALLY_RED, rot_y=-yaw_rad)
    # Articulated space-frame truss boom arm + central torque tube
    arm_len = length * 0.56
    _seg_strut(hull, f'{name}-arm-core', pt(1.5 * s), pt(arm_len), 2.5 * s, hmat,
               color=IRON_BASE, sides=6, step=2.6, detail=detail)
    if detail >= 2:
        sk.truss_span(hull, f'{name}-truss', pt(2.8 * s), pt(arm_len - 0.6 * s),
                      3.2 * s, 3.0 * s, 6 if detail >= 3 else 3, 0.42 * s, hmat,
                      color=IRON_DARK, detail=detail)
    # Twin external tarnished-copper hydraulic actuator cylinders along boom flanks!
    for sgn_r in (-1.9 * s, 1.9 * s):
        _seg_strut(hull, f'{name}-hyd-{int(sgn_r*10)}',
                   pt(3.5 * s, 0.6 * s, sgn_r), pt(arm_len + 0.5 * s, 0.6 * s, sgn_r * 0.85),
                   0.62 * s, hmat, color=COPPER_TRIM, sides=6, step=2.8, detail=detail)
    # Ribbed boom collars + armored plates
    n_col = 4 if detail >= 2 else 2
    for ci in range(n_col):
        cd = 4.5 * s + (arm_len - 6.0 * s) * (ci / float(max(1, n_col - 1)))
        sk.box(hull, f'{name}-col-{ci}', pt(cd), (1.9 * s, 4.1 * s, 4.1 * s), hmat,
               color=TALLY_RED if ci % 2 == 0 else SALVAGE, rot_y=-yaw_rad)
    # Giant tarnished-copper hydraulic knuckle joint
    kn_d = arm_len + 1.0 * s
    sk.box(hull, f'{name}-knuck', pt(kn_d), (4.0 * s, 4.6 * s, 4.6 * s), hmat,
           color=COPPER_TRIM, bevel=0.14 if detail >= 2 else 0.0, rot_y=-yaw_rad)
    for dr_s in (-2.38 * s, 2.38 * s):
        sk.box(glow, f'{name}-klamp-{int(dr_s*10)}', pt(kn_d, 0.2 * s, dr_s),
               (1.9 * s, 1.0 * s, 0.24 * s), gmat, color=GLOW_HOT, role='emissive', rot_y=-yaw_rad)
    # Colossal Forked Upper & Lower Pincer Jaw Tines with serrated inner teeth & pistons!
    jaw_len = length * 0.44
    for sign in (-1.0, 1.0):
        j_elbow = pt(arm_len + jaw_len * 0.52, sign * (jaw_spread * 0.86))
        j_tip = pt(arm_len + jaw_len, sign * (jaw_spread * 0.40))
        j_root = pt(kn_d + 0.5 * s, sign * 1.1 * s)
        _seg_strut(hull, f'{name}-j1-{int(sign)}', j_root, j_elbow, 1.9 * s, hmat,
                   color=IRON_LIGHT, sides=6, step=2.2, detail=detail)
        _seg_strut(hull, f'{name}-j2-{int(sign)}', j_elbow, j_tip, 1.5 * s, hmat,
                   color=IRON_DARK, sides=6, step=2.2, detail=detail)
        # Copper jaw-actuator piston bracing knuckle to mid-jaw!
        if detail >= 2:
            _seg_strut(hull, f'{name}-jpist-{int(sign)}',
                       pt(kn_d - 1.2 * s, sign * 2.2 * s),
                       pt(arm_len + jaw_len * 0.36, sign * (jaw_spread * 0.65)),
                       0.58 * s, hmat, color=COPPER_TRIM, sides=6, step=2.4, detail=detail)
        # Crimson armored jaw cheek plate + 3 serrated inner grapple teeth!
        sk.box(hull, f'{name}-cheek-{int(sign)}',
               pt(arm_len + jaw_len * 0.48, sign * (jaw_spread * 0.80)),
               (5.0 * s, 1.35 * s, 2.6 * s), hmat, color=TALLY_RED, rot_y=-yaw_rad)
        n_teeth = 3 if detail >= 2 else 1
        for ti in range(n_teeth):
            tf = 0.42 + 0.22 * ti
            sk.box(hull, f'{name}-tooth-{int(sign)}-{ti}',
                   pt(arm_len + jaw_len * tf, sign * (jaw_spread * (0.64 - 0.08 * ti))),
                   (1.4 * s, 0.95 * s, 1.5 * s), hmat, color=SALVAGE if ti % 2 == 0 else IRON_LIGHT,
                   rot_y=-yaw_rad)
        sk.box(glow, f'{name}-tipg-{int(sign)}', j_tip,
               (0.90 * s, 0.60 * s, 1.25 * s), gmat, color=GLOW_AMBER, role='emissive', rot_y=-yaw_rad)
    sk.box(glow, f'{name}-maw-glow', pt(kn_d + 2.1 * s), (0.36 * s, 2.0 * s, 2.4 * s),
           gmat, color=GLOW_HOT, role='emissive', rot_y=-yaw_rad)


def _spiked_debt_spire(hull, glow, mats, name, base_loc, height, base_r, detail=3):
    """Jagged Red Ledger debt-vault spire bristling with crimson boarding spikes."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    # Deeply root core shaft (-3.2u below base_loc) + armored base plinth so spire never floats at any LOD
    _seg_strut(hull, f'{name}-core', (bx, by - 3.2, bz), (bx, by + height, bz),
               base_r * 1.22, hmat, color=IRON_BASE, sides=6, step=2.4, detail=detail)
    sk.prism(hull, f'{name}-plinth', (bx, by - 0.6, bz), base_r * 1.45, base_r * 1.18, 2.8, 6, hmat, color=IRON_DARK)
    for frac, col in ((0.16, IRON_LIGHT), (0.34, TALLY_RED), (0.52, SALVAGE), (0.70, TALLY_RED), (0.84, IRON_DARK)):
        rr = base_r * (1.25 - frac * 0.72)
        sk.prism(hull, f'{name}-c{int(frac*100)}', (bx, by + height * frac, bz),
                 rr, rr * 0.84, max(0.9, height * 0.075), 6, hmat, color=col)
    n_sp = 6 if detail >= 3 else (4 if detail == 2 else 2)
    for i in range(n_sp):
        th = (2.0 * math.pi) * (i / float(n_sp)) + 0.35
        c, s = math.cos(th), math.sin(th)
        sy_root = by + height * (0.20 + (i % 3) * 0.22)
        _seg_strut(hull, f'{name}-spk-{i}',
                   (bx, sy_root, bz),
                   (bx + c * (base_r * 2.35), sy_root + height * 0.24, bz + s * (base_r * 2.35)),
                   0.68, hmat, color=TALLY_RED if i % 2 == 0 else IRON_DARK, sides=5, step=2.2, detail=detail)
    sk.prism(glow, f'{name}-lamp', (bx, by + height * 0.88, bz),
             base_r * 0.44, base_r * 0.44, 1.55, 6, gmat, color=GLOW_AMBER, role='emissive')


def _circular_vault_hatch(hull, glow, mats, name, loc, radius, axis='z', detail=3):
    """Armored circular Red Ledger vault bulkhead wheel with spokes, bolt lugs & locking hub."""
    hmat, gmat = mats['hull'], mats['emissive']
    segs = 20 if detail >= 2 else 10
    fn = sk.cyl_z if axis == 'z' else sk.cyl_x
    cx, cy, cz = loc
    fn(hull, f'{name}-rim', loc, radius, 1.9, segs, hmat, color=IRON_LIGHT, bevel=0.14 if detail >= 2 else 0.0)
    fn(hull, f'{name}-red', loc, radius * 0.86, 2.1, segs, hmat, color=TALLY_RED)
    fn(hull, f'{name}-in', loc, radius * 0.68, 2.28, segs, hmat, color=SALVAGE)
    fn(hull, f'{name}-hub', loc, radius * 0.28, 2.68, 10, hmat, color=COPPER_TRIM)
    # 8 perimeter armored locking bolt lugs around rim
    if detail >= 2:
        for bi in range(8):
            th = (math.pi * 0.25) * bi
            if axis == 'z':
                sk.box(hull, f'{name}-lug-{bi}',
                       (cx + math.cos(th) * radius * 0.94, cy + math.sin(th) * radius * 0.94, cz),
                       (0.75, 0.75, 2.35), hmat, color=IRON_DARK)
            else:
                sk.box(hull, f'{name}-lug-{bi}',
                       (cx, cy + math.sin(th) * radius * 0.94, cz + math.cos(th) * radius * 0.94),
                       (2.35, 0.75, 0.75), hmat, color=IRON_DARK)
    if axis == 'z':
        sk.box(hull, f'{name}-spv', (cx, cy, cz), (0.68, radius * 1.65, 2.46), hmat, color=IRON_DARK)
        sk.box(hull, f'{name}-sph', (cx, cy, cz), (radius * 1.65, 0.68, 2.46), hmat, color=IRON_DARK)
        sk.cyl_z(glow, f'{name}-glow', (cx, cy, cz), radius * 0.77, 2.22, segs, gmat, color=GLOW_AMBER, role='emissive')
    else:
        sk.box(hull, f'{name}-spv', (cx, cy, cz), (2.46, radius * 1.65, 0.68), hmat, color=IRON_DARK)
        sk.box(hull, f'{name}-sph', (cx, cy, cz), (2.46, 0.68, radius * 1.65), hmat, color=IRON_DARK)
        sk.cyl_x(glow, f'{name}-glow', (cx, cy, cz), radius * 0.77, 2.22, segs, gmat, color=GLOW_AMBER, role='emissive')


def _mining_drill_tower(hull, glow, mats, name, base_loc, height, detail=3):
    """Heavy iron asteroid-piercing mining derrick with truss cross-bracing & crimson drill collar."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    leg_r0, leg_r1 = 3.4, 1.35
    leg_pts = []
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        c, s = math.cos(th), math.sin(th)
        p0 = Vector((bx + c * leg_r0, by - 4.0, bz + s * leg_r0))
        p1 = Vector((bx + c * leg_r1, by + height, bz + s * leg_r1))
        leg_pts.append((p0, p1))
        _seg_strut(hull, f'{name}-leg{i}', p0, p1, 0.90, hmat,
                   color=IRON_LIGHT if i % 2 == 0 else IRON_DARK, sides=5, step=2.4, detail=detail)
    # Cross-brace derrick bays
    if detail >= 2:
        for bi in range(3):
            f0, f1 = bi / 3.0, (bi + 1) / 3.0
            for i in range(4):
                j = (i + 1) % 4
                a0 = leg_pts[i][0].lerp(leg_pts[i][1], f0)
                b1 = leg_pts[j][0].lerp(leg_pts[j][1], f1)
                _seg_strut(hull, f'{name}-xb-{bi}-{i}', a0, b1, 0.42, hmat, color=IRON_DARK, sides=4, step=2.8, detail=detail)
    _seg_strut(hull, f'{name}-bore', (bx, by - 6.0, bz), (bx, by + height + 3.5, bz),
               1.85, hmat, color=COPPER_TRIM, sides=8, step=2.4, detail=detail)
    for frac, col in ((0.20, IRON_BASE), (0.52, TALLY_RED), (0.82, SALVAGE)):
        rr = 3.5 - frac * 1.65
        sk.box(hull, f'{name}-plat{int(frac*100)}', (bx, by + height * frac, bz),
               (rr * 2.15, 1.15, rr * 2.15), hmat, color=col)
    sk.box(glow, f'{name}-lamp', (bx, by + height + 1.5, bz), (1.5, 1.15, 1.5), gmat, color=GLOW_HOT, role='emissive')


def _sagging_ore_conveyor(hull, glow, mats, name, p0, p1, sag, detail=3):
    """Elevated sagging catenary dark-iron chain-truss ore conveyor with crimson anchor pylons."""
    hmat, gmat = mats['hull'], mats['emissive']
    a = Vector(p0)
    b = Vector(p1)
    # End anchor gantry pylons locking both ends cleanly into asteroid rock
    for tag, pt in (('a', a), ('b', b)):
        sk.box(hull, f'{name}-pyl-{tag}', (pt.x, pt.y - 2.0, pt.z), (4.6, 8.5, 4.6), hmat, color=IRON_LIGHT)
        sk.box(hull, f'{name}-pred-{tag}', (pt.x, pt.y + 2.4, pt.z), (5.0, 1.2, 5.0), hmat, color=TALLY_RED)

    n_segs = 14 if detail >= 3 else (9 if detail == 2 else 5)
    pts = []
    for i in range(n_segs + 1):
        t = i / float(n_segs)
        p = a.lerp(b, t)
        p.y -= sag * 4.0 * t * (1.0 - t)
        pts.append(p)
    horiz = Vector((b.x - a.x, 0.0, b.z - a.z))
    if horiz.length < 1e-4:
        horiz = Vector((1.0, 0.0, 0.0))
    horiz.normalize()
    side = Vector((-horiz.z, 0.0, horiz.x))
    yaw = math.atan2(horiz.z, horiz.x)
    for i in range(n_segs):
        q0, q1 = pts[i], pts[i + 1]
        _seg_strut(hull, f'{name}-sp-{i}', q0, q1, 2.3, hmat, color=IRON_BASE, sides=6, step=2.4, detail=detail)
        for sgn in (-1.0, 1.0):
            off = side * (1.85 * sgn) + Vector((0.0, 1.4, 0.0))
            _seg_strut(hull, f'{name}-ch-{i}-{int(sgn)}', q0 + off, q1 + off, 0.68, hmat,
                       color=COPPER_TRIM if i % 2 == 0 else IRON_DARK, sides=4, step=2.4, detail=detail)
            if detail >= 2:
                _seg_strut(hull, f'{name}-hang-{i}-{int(sgn)}', q0, q0 + off, 0.42, hmat,
                           color=IRON_DARK, sides=4, step=2.4, detail=detail)
        if i % 2 == 1:
            mid = (q0 + q1) * 0.5
            sk.box(hull, f'{name}-yoke-{i}', (mid.x, mid.y + 0.5, mid.z), (2.0, 3.8, 4.8),
                   hmat, color=TALLY_RED if i % 4 == 1 else SALVAGE, rot_y=-yaw)
            sk.box(glow, f'{name}-gl-{i}', (mid.x, mid.y - 1.5, mid.z), (1.4, 0.42, 1.8),
                   gmat, color=GLOW_AMBER, role='emissive', rot_y=-yaw)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. COLOSSAL CRAGGY CENTRAL CAPTURED ASTEROID CITADEL (-14, -4, -4)
    #    High-res fractured basalt mass spanning ~52u wide, y = -36..+28!
    # =========================================================================
    _sculpt_asteroid(hull, 'central-rock-core', (-14.0, -4.0, -4.0), (20.5, 22.0, 18.5),
                     1041, hmat, detail=detail, rot_euler=(0.18, -0.12, 0.35), hero=True)
    _sculpt_asteroid(hull, 'central-rock-peak', (-25.5, 11.5, -10.0), (14.2, 16.8, 13.8),
                     1077, hmat, detail=detail, rot_euler=(-0.22, 0.25, -0.4), hero=True)
    _sculpt_asteroid(hull, 'central-rock-belly', (-9.5, -22.5, -2.5), (14.5, 14.5, 13.0),
                     1103, hmat, detail=detail, rot_euler=(0.30, 0.14, 0.9), hero=True)
    _sculpt_asteroid(hull, 'central-rock-spur', (-24.0, -9.5, 11.5), (12.8, 10.8, 11.8),
                     1159, hmat, detail=detail, rot_euler=(-0.15, -0.28, 1.4), hero=False)

    # Heavy riveted iron retaining straps & iron-bolted anchor clamps biting into central asteroid!
    for idx, (p0, p1) in enumerate((
        ((-27.0, 14.5, -6.5), (-3.0, 14.5, -4.0)),
        ((-29.0, -6.0,  8.5), (-2.0, -6.0,  6.0)),
        ((-19.0,-22.0, -3.0), ( 0.0,-22.0,  0.0)),
        ((-23.0,  5.0,-16.0), (-2.0,  5.0,-12.0)),
    )):
        _seg_strut(hull, f'rock-clamp-{idx}', p0, p1, 2.3, hmat,
                   color=IRON_DARK if idx % 2 == 0 else COPPER_TRIM, sides=6, step=2.6, detail=detail)

    # Port-aft cantilevered salvage landing terrace jutting off the rock (left of concept art!)
    _seg_box(hull, 'port-terrace-deck', (-36.5, -8.5, 12.0), (16.5, 2.6, 13.5),
             hmat, color=IRON_BASE, step=2.8, detail=detail)
    sk.box(hull, 'port-terrace-red', (-38.5, -7.0, 12.0), (11.5, 0.65, 10.4), hmat, color=TALLY_RED)
    sk.box(hull, 'port-terrace-bunk', (-31.5, -4.2, 12.0), (7.8, 6.6, 9.2), hmat, color=SALVAGE)
    sk.box(hull, 'port-terrace-sub', (-34.5, -11.4, 12.0), (11.5, 3.2, 10.2), hmat, color=IRON_DARK)
    sk.box(glow, 'port-terrace-lit', (-44.6, -8.2, 12.0), (0.35, 0.95, 10.8), gmat, color=GLOW_AMBER, role='emissive')
    if detail >= 2:
        sk.window_strip_line(glow, 'port-terrace-w', (-35.5, -3.5, 16.7), (-28.0, -3.5, 16.7),
                             4, 1.0, 0.65, 0.22, gmat, GLOW_HOT)

    # Ventral Crusher Spindle dropping straight down from core through rotating centrifuge (y = -28)
    _seg_box(hull, 'ventral-spindle', (0.0, -24.0, 0.0), (7.4, 28.0, 7.4),
             hmat, color=IRON_DARK, step=2.8, detail=detail)
    # Heavy riveted static bearing drum at y = -28 so rotating centrifuge hub rides flush with zero gap
    sk.prism(hull, 'v-bearing-drum', (0.0, -28.0, 0.0), 5.6, 5.6, 6.2, 16 if detail >= 2 else 10, hmat, color=IRON_BASE)
    for vy, vr, col in ((-15.5, 6.4, IRON_LIGHT), (-20.0, 5.8, TALLY_RED), (-34.0, 6.2, SALVAGE)):
        sk.prism(hull, f'v-collar-{int(-vy)}', (0.0, vy, 0.0), vr, vr * 0.92, 1.8, 8, hmat, color=col)
    sk.prism(hull, 'ventral-exhaust', (0.0, -39.0, 0.0), 3.6, 5.8, 5.2, 8, hmat, color=IRON_BASE)
    sk.prism(glow, 'ventral-smelt-lamp', (0.0, -41.8, 0.0), 2.2, 1.8, 0.9, 8, gmat, color=GLOW_HOT, role='emissive')

    # =========================================================================
    # 2. BRUTALIST DARK-IRON COUNTING-HOUSE & TRIBUTE VAULT MONOLITH
    #    Dense Gothic-industrial pilaster ribs, roof battlements, recessed windows & spires!
    # =========================================================================
    _seg_box(hull, 'citadel-main', (10.5, 3.0, 0.0), (28.0, 26.0, 26.0),
             hmat, color=IRON_BASE, step=3.0, detail=detail)
    _seg_box(hull, 'citadel-fore-wall', (24.5, 4.5, 0.0), (14.5, 29.0, 24.0),
             hmat, color=IRON_LIGHT, step=3.0, detail=detail)
    _seg_box(hull, 'citadel-under-keel', (12.0, -13.5, 0.0), (24.0, 9.5, 20.0),
             hmat, color=IRON_DARK, step=3.0, detail=detail)

    # Dense Brutalist Vertical Pilasters, Horizontal Belt Cornices & Carved Relief Slabs!
    for side in (-1.0, 1.0):
        s_tag = 'p' if side > 0 else 's'
        for pi, px in enumerate((-1.5, 2.5, 6.5, 10.5, 14.5, 18.5, 22.5, 26.5, 30.2)):
            if detail == 1 and pi % 2 == 1:
                continue
            sk.box(hull, f'pilaster-{s_tag}-{pi}', (px, 4.4, side * 13.2), (1.45, 27.8, 1.75),
                   hmat, color=IRON_DARK if pi % 2 == 0 else IRON_LIGHT)
            if pi % 3 == 1:
                sk.box(hull, f'pil-red-{s_tag}-{pi}', (px, 4.4, side * 14.12), (0.60, 23.0, 0.36),
                       hmat, color=TALLY_RED)
        # Horizontal fortress belt stringcourses breaking vertical walls
        for by_b, bcol in ((15.5, SALVAGE), (9.5, IRON_DARK), (-1.5, IRON_DARK), (-10.5, TALLY_RED)):
            sk.box(hull, f'cit-belt-{s_tag}-{int(by_b+20)}', (14.0, by_b, side * 13.1),
                   (32.0, 1.15, 1.5), hmat, color=bcol)
        # Tall carved salvage-iron relief panel on the forward tower flank (signature concept art panel!)
        _carved_relief_panel(hull, f'relief-slab-{s_tag}', (26.6, 5.5, side * 12.7),
                             7.6, 22.0, 1.25, face_axis='z', hmat=hmat, detail=detail)
        sk.box(hull, f'relief-trim-a-{s_tag}', (22.5, 5.5, side * 13.15), (0.85, 21.5, 0.9), hmat, color=TALLY_RED)
        sk.box(hull, f'relief-trim-b-{s_tag}', (30.7, 5.5, side * 13.15), (0.85, 21.5, 0.9), hmat, color=TALLY_RED)

    # Terraced Rooftop Battlements & Mechanical Greelbing across Citadel Roof (ZERO flat empty slabs!)
    _roof_battlements(hull, glow, mats, 'fore-roof-bat', (24.5, 19.0, 0.0), 13.8, 23.2, detail=detail)
    # Upper Counting-House Citadel Keep (rising to y = +32) & Overwatch Rotunda
    _seg_box(hull, 'upper-keep', (10.5, 20.5, -1.0), (22.0, 11.0, 19.5),
             hmat, color=IRON_LIGHT, step=3.0, detail=detail)
    _roof_battlements(hull, glow, mats, 'upper-keep-bat', (10.5, 26.0, -1.0), 21.2, 18.6, detail=detail)
    # Recessed amber counting-house clerestory window galleries wrapping upper keep!
    for side_z in (-10.85, 8.85):
        sk.window_strip_line(glow, f'ukeep-wz-{int(side_z)}', (2.0, 21.5, side_z), (19.0, 21.5, side_z),
                             8 if detail >= 2 else 4, 1.1, 0.85, 0.24, gmat, GLOW_AMBER)
    sk.window_strip_line(glow, 'ukeep-wx-f', (21.65, 21.5, -8.5), (21.65, 21.5, 6.5),
                         7 if detail >= 2 else 3, 0.24, 0.90, 1.1, gmat, GLOW_HOT)

    _seg_box(hull, 'upper-keep-tier2', (12.5, 28.5, 0.0), (14.5, 7.2, 14.0),
             hmat, color=IRON_BASE, step=3.0, detail=detail)
    sk.box(hull, 'upper-keep-belt', (12.5, 26.0, 0.0), (15.4, 1.6, 14.8), hmat, color=TALLY_RED)
    _roof_battlements(hull, glow, mats, 'tier2-bat', (12.5, 32.1, 0.0), 13.8, 13.2, detail=detail)

    # Elevated circular Overwatch Rotunda perched on upper-port shoulder
    sk.prism(hull, 'overwatch-drum', (2.5, 27.6, 6.5), 4.6, 4.3, 6.4, 14, hmat, color=SALVAGE)
    sk.prism(hull, 'overwatch-cap', (2.5, 31.4, 6.5), 5.2, 3.6, 1.8, 14, hmat, color=IRON_DARK)
    n_ow = 12 if detail >= 2 else 6
    for wi in range(n_ow):
        th = (2.0 * math.pi) * (wi / float(n_ow))
        sk.box(glow, f'ow-lit-{wi}', (2.5 + math.cos(th) * 4.58, 28.6, 6.5 + math.sin(th) * 4.58),
               (0.24, 0.95, 1.0), gmat, color=GLOW_AMBER, role='emissive', rot_y=-th)

    # Jagged Spiked Debt-Vault Command Spire stabbing to y = +49.2!
    _spiked_debt_spire(hull, glow, mats, 'main-debt-spire', (12.0, 31.5, 0.0), 17.7, 2.8, detail=detail)
    # Flanking jagged roofline turrets & furnace chimney spikes (all seated squarely on solid masonry!)
    for idx, (ax, ay, az, ah, ar) in enumerate((
        ( 1.2, 25.4, -5.5, 14.6, 1.6),
        (19.8, 25.4, -6.0, 13.0, 1.5),
        (19.8, 25.4,  6.2, 11.4, 1.4),
        ( 4.0, 25.4, -8.5, 12.2, 1.3),
        (28.5, 18.8, -8.5, 13.0, 1.3),
        (28.5, 18.8,  8.5, 12.0, 1.3),
    )):
        _spiked_debt_spire(hull, glow, mats, f'roof-turret-{idx}', (ax, ay, az), ah, ar,
                           detail=max(1, detail - 1))

    # =========================================================================
    # 3. COLOSSAL CAPTURED REFINERY DRUM (r=8.5, len=24), VAULT HATCH & ARMOR SHIELD
    # =========================================================================
    drum_loc = (4.0, 5.5, 18.5)
    d_segs = 24 if detail >= 3 else (16 if detail == 2 else 10)
    sk.cyl_x(hull, 'hero-refinery-drum', drum_loc, 8.5, 24.0, d_segs, hmat,
             color=IRON_BASE, bevel=0.28 if detail >= 2 else 0.0)
    for dx in (-7.5, -2.5, 2.5):
        sk.cyl_x(hull, f'drum-red-{int(dx+20)}', (drum_loc[0] + dx, drum_loc[1], drum_loc[2]),
                 8.78, 2.4, d_segs, hmat, color=TALLY_RED)
    for dx in (-10.2, -5.0, 0.0, 5.2, 9.8):
        sk.cyl_x(hull, f'drum-cop-{int(dx+20)}', (drum_loc[0] + dx, drum_loc[1], drum_loc[2]),
                 9.08, 0.98, d_segs, hmat, color=COPPER_TRIM)
    # Longitudinal external copper refinery pipe-rails strapped along the giant drum
    if detail >= 2:
        for pang in (0.45, 1.15, -0.45, -1.15):
            py_d = drum_loc[1] + math.sin(pang) * 9.0
            pz_d = drum_loc[2] + math.cos(pang) * 9.0
            _seg_strut(hull, f'drum-lpipe-{int(pang*100)}',
                       (drum_loc[0] - 11.2, py_d, pz_d), (drum_loc[0] + 11.2, py_d, pz_d),
                       0.62, hmat, color=IRON_LIGHT, sides=6, step=3.0, detail=detail)
    # Blazing circular blast-furnace mouth facing +X!
    mouth_x = drum_loc[0] + 12.2
    sk.cyl_x(hull, 'drum-mouth-rim', (mouth_x, drum_loc[1], drum_loc[2]), 7.4, 2.4, 18, hmat, color=IRON_DARK)
    sk.cyl_x(hull, 'drum-mouth-rec', (mouth_x + 1.0, drum_loc[1], drum_loc[2]), 5.8, 0.6, 18, hmat, color=RECESS)
    sk.cyl_x(glow, 'drum-furnace-fire', (mouth_x + 1.25, drum_loc[1], drum_loc[2]), 4.8, 0.28, 16,
             gmat, color=GLOW_HOT, role='emissive')
    sk.box(hull, 'drum-grate-v', (mouth_x + 1.48, drum_loc[1], drum_loc[2]), (0.45, 10.6, 0.85), hmat, color=IRON_DARK)
    sk.box(hull, 'drum-grate-h', (mouth_x + 1.48, drum_loc[1], drum_loc[2]), (0.45, 0.85, 10.6), hmat, color=IRON_DARK)
    # Deep fortified foundry cradle wall backing ALL 3 foundry window galleries & tying into citadel keel
    _seg_box(hull, 'drum-cradle', (4.0, -6.0, 14.5), (22.5, 11.5, 12.2), hmat, color=IRON_DARK, step=3.0, detail=detail)

    # Recessed 3-tier glowing amber foundry window galleries right beneath the drum!
    for ri, wy in enumerate((-4.5, -7.0, -9.5)):
        sk.box(hull, f'foundry-rec-{ri}', (4.0, wy, 17.5), (21.0, 1.5, 6.4), hmat, color=RECESS)
        sk.box(glaze, f'foundry-gz-{ri}', (4.0, wy, 20.65), (20.0, 1.1, 0.18), zmat, color=GLAZE_AMBER)
        if detail >= 2:
            sk.window_strip_line(glow, f'foundry-w-{ri}', (-5.2, wy, 20.78), (13.2, wy, 20.78),
                                 12 if detail >= 3 else 6, 1.1, 0.72, 0.20, gmat,
                                 GLOW_AMBER if ri != 1 else GLOW_HOT)
        else:
            sk.box(glow, f'foundry-wl-{ri}', (4.0, wy, 20.78), (19.0, 0.70, 0.20),
                   gmat, color=GLOW_AMBER, role='emissive')

    # Colossal Circular Armored Vault Bulkhead Hatch beside the refinery drum!
    _circular_vault_hatch(hull, glow, mats, 'hero-vault-hatch', (21.5, 6.2, 14.6), 5.2, axis='z', detail=detail)

    # Iconic Sloped Dried-Red-Bordered Armor Buttress Shield with carved geometric glyph face!
    tilt_p = (math.radians(-18), 0.0, 0.0)
    _carved_relief_panel(hull, 'hero-shield-core', (21.5, -8.5, 17.0), 11.5, 17.5, 5.2,
                         face_axis='z', rot_euler=tilt_p, hmat=hmat, detail=detail)
    sk.box(hull, 'hero-shield-red-l', (15.8, -8.5, 17.8), (1.5, 17.2, 5.4), hmat, color=TALLY_RED, rot_euler=tilt_p)
    sk.box(hull, 'hero-shield-red-r', (27.2, -8.5, 17.8), (1.5, 17.2, 5.4), hmat, color=TALLY_RED, rot_euler=tilt_p)
    sk.box(hull, 'hero-shield-red-t', (21.5,  0.2, 15.2), (12.8, 1.6, 5.4), hmat, color=TALLY_RED, rot_euler=tilt_p)

    # Starboard (-Z) flank industrial counterpoint: Ore-Smelter Hopper, Twin Furnace Stacks & Sloped Shield!
    _seg_box(hull, 'stbd-smelter-house', (12.0, 1.5, -16.8), (18.0, 16.0, 9.5), hmat, color=IRON_BASE, step=3.0, detail=detail)
    _circular_vault_hatch(hull, glow, mats, 'stbd-vault-hatch', (8.0, 3.0, -21.8), 4.6, axis='z', detail=detail)
    for si, sx in enumerate((17.5, 22.5)):
        _seg_strut(hull, f'stbd-stack-{si}', (sx, -6.0, -19.0), (sx, 22.0, -19.0), 2.5,
                   hmat, color=COPPER_TRIM if si == 0 else IRON_DARK, sides=8, step=2.6, detail=detail)
        sk.prism(glow, f'stbd-stack-fire-{si}', (sx, 22.4, -19.0), 1.05, 1.05, 0.85, 8, gmat, color=GLOW_HOT, role='emissive')
    tilt_s = (math.radians(18), 0.0, 0.0)
    _carved_relief_panel(hull, 'stbd-shield-core', (21.5, -8.5, -17.0), 11.0, 16.5, 5.0,
                         face_axis='z', rot_euler=tilt_s, hmat=hmat, detail=detail)
    sk.box(hull, 'stbd-shield-red-l', (16.0, -8.5, -17.8), (1.45, 16.0, 5.2), hmat, color=TALLY_RED, rot_euler=tilt_s)
    sk.box(hull, 'stbd-shield-red-r', (27.0, -8.5, -17.8), (1.45, 16.0, 5.2), hmat, color=TALLY_RED, rot_euler=tilt_s)
    for ri, wy in enumerate((-3.5, -6.5)):
        sk.window_strip_line(glow, f'stbd-foundry-w-{ri}', (3.5, wy, -21.8), (15.5, wy, -21.8),
                             8 if detail >= 2 else 3, 1.2, 0.75, 0.22, gmat, GLOW_AMBER)

    # =========================================================================
    # 4. +X DOCKING APPROACH — FORTIFIED DEBT-VAULT GATEHOUSE, COLOSSAL FORKED CLAWS
    #    & OPEN RIVETED TOLL-ANCHORAGE LANDING APRON (ZERO BOXY CANYON/ROOF!)
    #    Strict clearance: x >= 33.0 stays |z| >= 10.2 OR y <= -4.9 OR y >= +8.0!
    # =========================================================================
    # Fortified Debt-Vault Gatehouse Bulkhead (strictly x <= 32.84!)
    _seg_box(hull, 'gate-bulkhead', (30.2, 3.0, 0.0), (5.0, 25.0, 28.0),
             hmat, color=IRON_DARK, step=3.0, detail=detail)
    # Dense vertical gatehouse mullion ribs & horizontal watch-galleries (strictly x <= 32.82!)
    for gz in (-10.0, -6.5, -3.2, 3.2, 6.5, 10.0):
        sk.box(hull, f'gate-rib-{int(gz*10)}', (32.45, 5.0, gz), (0.65, 22.0, 0.95), hmat, color=IRON_LIGHT)
    for gy_g, gcol in ((10.8, SALVAGE), (14.2, TALLY_RED), (2.4, IRON_MID)):
        sk.box(hull, f'gate-brow-{int(gy_g*10)}', (32.35, gy_g, 0.0), (0.85, 1.35, 24.0), hmat, color=gcol)
    # 2 upper fortified watch-gallery amber window rows gazing down onto the landing apron (x = 32.72)
    for row_i, wy_g in enumerate((9.2, 12.6)):
        sk.window_strip_line(glow, f'gate-watch-w-{row_i}', (32.76, wy_g, -9.2), (32.76, wy_g, 9.2),
                             10 if detail >= 2 else 5, 0.16, 0.65, 1.0, gmat,
                             GLOW_AMBER if row_i == 0 else GLOW_HOT)
    # Recessed blazing Foundry Airlock Gate (max x = 32.82)
    sk.box(hull, 'gate-airlock-rec', (32.30, -1.2, 0.0), (0.75, 7.2, 12.6), hmat, color=RECESS)
    sk.box(glow, 'gate-airlock-fire', (32.72, -1.2, 0.0), (0.22, 5.4, 10.4), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(hull, 'gate-airlock-bar', (32.75, -1.2, 0.0), (0.20, 6.8, 0.65), hmat, color=IRON_DARK)
    # Circular armored Debt-Seal Crest above the gate (strictly x <= 32.85!)
    sk.cyl_x(hull, 'gate-crest-rim', (32.35, 5.8, 0.0), 3.1, 0.75, 16 if detail >= 2 else 8, hmat, color=IRON_LIGHT)
    sk.cyl_x(hull, 'gate-crest-red', (32.58, 5.8, 0.0), 2.55, 0.35, 16 if detail >= 2 else 8, hmat, color=TALLY_RED)
    sk.cyl_x(glow, 'gate-crest-lit', (32.74, 5.8, 0.0), 2.05, 0.14, 16 if detail >= 2 else 8, gmat, color=GLOW_HOT, role='emissive')
    sk.box(hull, 'gate-crest-spv', (32.78, 5.8, 0.0), (0.12, 5.2, 0.45), hmat, color=IRON_DARK)
    sk.box(hull, 'gate-crest-sph', (32.78, 5.8, 0.0), (0.12, 0.45, 5.2), hmat, color=IRON_DARK)
    # Flanking massive claw-mounting gate bastions (at |z| = 15.2, clear of |z| < 10.5!)
    for side in (-1.0, 1.0):
        s_tag = 'p' if side > 0 else 's'
        _seg_box(hull, f'claw-bastion-{s_tag}', (32.5, 4.5, side * 15.2), (8.5, 26.5, 7.6),
                 hmat, color=IRON_BASE, step=3.0, detail=detail)
        sk.box(hull, f'claw-bastion-red-{s_tag}', (36.8, 4.5, side * 15.2), (0.55, 22.0, 4.4), hmat, color=TALLY_RED)
        sk.box(hull, f'claw-bastion-cap-{s_tag}', (32.5, 18.2, side * 15.2), (9.2, 1.4, 8.2), hmat, color=SALVAGE)

    # COLOSSAL OUTSTRETCHED FORKED GRAPPLING CLAW BOOMS (straight out of 04-red-ledger-station.png!)
    _grapple_claw_boom(hull, glow, mats, 'hero-claw-stbd-lo',
                       (33.0, 0.8, -15.6), math.radians(-3.5), 43.5, 6.4,
                       pitch_rad=math.radians(-1.0), scale=1.25, detail=detail)
    _grapple_claw_boom(hull, glow, mats, 'hero-claw-port-hi',
                       (33.0, 8.8, 15.8), math.radians(3.5), 41.5, 6.0,
                       pitch_rad=math.radians(2.5), scale=1.20, detail=detail)
    _grapple_claw_boom(hull, glow, mats, 'hero-claw-stbd-hi',
                       (31.5, 16.5, -13.8), math.radians(-2.0), 33.0, 4.6,
                       pitch_rad=math.radians(3.0), scale=0.95, detail=detail)
    _grapple_claw_boom(hull, glow, mats, 'hero-claw-port-lo',
                       (32.5, -6.5, 15.4), math.radians(5.0), 29.0, 4.2,
                       pitch_rad=math.radians(-2.5), scale=0.90, detail=detail)

    # OPEN RIVETED IRON TOLL-ANCHORAGE LANDING APRON centered at (45.6, -5.1, 0.0)!
    # All deck & pad trim vertices strictly y <= -4.90 (zero roof, zero canyon walls!)
    _seg_box(hull, 'apron-deck-main', (47.0, -6.4, 0.0), (32.0, 2.4, 21.5),
             hmat, color=IRON_DARK, step=2.8, detail=detail)
    _seg_box(hull, 'apron-deck-plate', (46.8, -5.18, 0.0), (26.0, 0.34, 15.2),
             hmat, color=SALVAGE, step=2.8, detail=detail)
    _seg_box(hull, 'apron-keel-mid', (41.0, -9.8, 0.0), (19.0, 4.6, 15.0),
             hmat, color=IRON_BASE, step=3.0, detail=detail)
    # Stepped cantilevered lower side service aprons overlapping both keel and deck solidly (y <= -7.2!)
    for side in (-1.0, 1.0):
        _seg_box(hull, f'apron-subdeck-{int(side)}', (44.0, -8.8, side * 10.6), (22.0, 2.8, 10.0),
                 hmat, color=IRON_MID, step=3.0, detail=detail)
        sk.box(glow, f'apron-sublit-{int(side)}', (44.0, -8.8, side * 15.65), (18.0, 0.65, 0.22),
               gmat, color=GLOW_AMBER, role='emissive')
        _seg_strut(hull, f'apron-brace-{int(side)}',
                   (30.5, -13.8, side * 7.5), (58.0, -7.2, side * 8.5),
                   1.8, hmat, color=IRON_LIGHT, sides=6, step=2.6, detail=detail)
        sk.box(hull, f'apron-curb-{int(side)}', (48.0, -5.15, side * 9.8), (28.0, 0.45, 1.2),
               hmat, color=TALLY_RED)
        sk.box(glow, f'apron-haz-{int(side)}', (48.0, -4.92, side * 9.0), (26.0, 0.14, 0.32),
               gmat, color=GLOW_AMBER, role='emissive')
    # Riveted crimson & amber Toll-Berth Landing Cradle centered squarely at (45.6, -5.0, 0.0)!
    sk.box(hull, 'pad-trim-n', (45.6, -5.02,  5.5), (12.8, 0.20, 0.78), hmat, color=TALLY_RED)
    sk.box(hull, 'pad-trim-s', (45.6, -5.02, -5.5), (12.8, 0.20, 0.78), hmat, color=TALLY_RED)
    sk.box(hull, 'pad-trim-w', (39.4, -5.02,  0.0), (0.78, 0.20, 11.6), hmat, color=TALLY_RED)
    sk.box(hull, 'pad-trim-e', (51.8, -5.02,  0.0), (0.78, 0.20, 11.6), hmat, color=TALLY_RED)
    sk.box(glow, 'pad-glow-n', (45.6, -4.92,  4.9), (11.6, 0.12, 0.30), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'pad-glow-s', (45.6, -4.92, -4.9), (11.6, 0.12, 0.30), gmat, color=GLOW_AMBER, role='emissive')
    sk.box(glow, 'pad-glow-w', (40.0, -4.92,  0.0), (0.30, 0.12, 10.0), gmat, color=GLOW_HOT, role='emissive')
    sk.box(glow, 'pad-glow-e', (51.2, -4.92,  0.0), (0.30, 0.12, 10.0), gmat, color=GLOW_HOT, role='emissive')
    _seg_box(hull, 'apron-tongue', (65.0, -6.2, 0.0), (9.5, 1.8, 7.6), hmat, color=IRON_BASE, step=2.8, detail=detail)
    for ci, cx in enumerate((55.5, 59.5, 63.5, 67.5)):
        sk.box(glow, f'pad-lead-{ci}', (cx, -5.22, 0.0), (1.8, 0.16, 0.70),
               gmat, color=GLOW_HOT if ci % 2 == 0 else GLOW_AMBER, role='emissive')

    # =========================================================================
    # 5. SATELLITE ASTEROID 1 (LINKED BY ELEVATED SAGGING ORE CONVEYOR):
    #    ORE-CRUSHER ROCK at (-60, +16, -38)
    # =========================================================================
    ox, oy, oz = -60.0, 16.0, -38.0
    _sculpt_asteroid(hull, 'sat-ore-rock-a', (ox, oy, oz), (15.5, 14.2, 14.8),
                     2011, hmat, detail=detail, rot_euler=(0.4, -0.3, 0.8), hero=True)
    _sculpt_asteroid(hull, 'sat-ore-rock-b', (ox - 6.0, oy - 4.5, oz - 5.0), (10.2, 9.8, 9.6),
                     2053, hmat, detail=detail, rot_euler=(-0.5, 0.2, -0.6))
    _sculpt_asteroid(hull, 'sat-ore-rock-c', (ox + 5.5, oy + 4.0, oz + 5.5), (9.5, 8.8, 9.2),
                     2089, hmat, detail=detail, rot_euler=(0.2, 0.6, 1.1))
    _mining_drill_tower(hull, glow, mats, 'ore-drill-1', (ox - 4.5, oy + 7.5, oz - 2.0), 17.5, detail=detail)
    _mining_drill_tower(hull, glow, mats, 'ore-drill-2', (ox + 4.8, oy + 6.5, oz - 6.5), 14.5, detail=detail)
    _seg_box(hull, 'ore-smelter-body', (ox + 7.5, oy - 1.5, oz + 6.5), (12.5, 11.5, 11.0),
             hmat, color=IRON_BASE, step=3.0, detail=detail)
    _roof_battlements(hull, glow, mats, 'ore-smelter-bat', (ox + 7.5, oy + 4.3, oz + 6.5), 11.8, 10.2, detail=detail)
    sk.box(hull, 'ore-smelter-red', (ox + 7.5, oy + 3.5, oz + 6.5), (13.2, 1.8, 11.6), hmat, color=TALLY_RED)
    sk.cyl_x(hull, 'ore-smelter-drum', (ox + 12.5, oy - 1.0, oz + 6.5), 4.2, 8.0,
             16 if detail >= 2 else 8, hmat, color=SALVAGE)
    sk.cyl_x(glow, 'ore-smelter-glow', (ox + 16.6, oy - 1.0, oz + 6.5), 3.1, 0.35,
             14, gmat, color=GLOW_HOT, role='emissive')
    _grapple_claw_boom(hull, glow, mats, 'ore-crane-boom', (ox + 9.0, oy + 5.0, oz + 7.5),
                       math.radians(38), 18.0, 3.0, pitch_rad=math.radians(6), scale=0.72, detail=detail)
    # Elevated Heavy Sagging Iron Chain-Truss Ore Conveyor clearly visible across the upper canyon!
    _sagging_ore_conveyor(hull, glow, mats, 'ore-conveyor',
                          (-18.5, 16.5, -12.5), (ox + 10.0, oy + 6.5, oz + 8.0), 6.2, detail=detail)

    # =========================================================================
    # 6. SATELLITE ASTEROID 2 (LASHED VIA HEAVY BOARDING CHAIN-CONVEYOR & BOOM):
    #    SALVAGE HOLDING ROCK at (-46, -14, +52)
    # =========================================================================
    sx, sy, sz = -46.0, -14.0, 52.0
    _sculpt_asteroid(hull, 'sat-salv-rock-a', (sx, sy, sz), (16.5, 15.2, 15.8),
                     3019, hmat, detail=detail, rot_euler=(-0.3, 0.45, 0.25), hero=True)
    _sculpt_asteroid(hull, 'sat-salv-rock-b', (sx - 7.0, sy + 5.5, sz + 4.5), (10.5, 9.8, 10.2),
                     3061, hmat, detail=detail, rot_euler=(0.55, -0.2, 1.3))
    _sculpt_asteroid(hull, 'sat-salv-rock-c', (sx + 6.5, sy - 6.0, sz - 5.5), (10.8, 9.5, 9.8),
                     3109, hmat, detail=detail, rot_euler=(-0.15, -0.5, 2.0))
    _seg_box(hull, 'salv-cage-north', (sx + 8.0, sy + 2.0, sz - 7.5), (14.0, 12.5, 11.5),
             hmat, color=IRON_BASE, step=3.0, detail=detail)
    _roof_battlements(hull, glow, mats, 'salv-cage-bat', (sx + 8.0, sy + 8.3, sz - 7.5), 13.2, 10.6, detail=detail)
    sk.box(hull, 'salv-cage-n-red', (sx + 8.0, sy + 7.5, sz - 7.5), (14.6, 1.6, 12.0), hmat, color=TALLY_RED)
    for bi, by_bar in enumerate((-2.5, 1.0, 4.5)):
        sk.box(glow, f'salv-cell-lit-{bi}', (sx + 15.1, sy + by_bar, sz - 7.5),
               (0.24, 1.2, 8.6), gmat, color=GLOW_AMBER, role='emissive')
    if detail >= 2:
        for gi in range(6):
            gz = sz - 12.0 + gi * 1.8
            _seg_strut(hull, f'salv-bar-{gi}',
                       (sx + 15.4, sy - 4.0, gz), (sx + 15.4, sy + 7.0, gz),
                       0.45, hmat, color=IRON_DARK, sides=4, step=2.6, detail=detail)
    # Deeply rooted upper gantry block + 4 rock-anchor piers so it stays locked across all 3 LODs
    _seg_box(hull, 'salv-gantry-base', (sx - 2.0, sy + 11.5, sz + 2.0), (14.0, 9.5, 12.0),
             hmat, color=SALVAGE, step=3.0, detail=detail)
    for px_o, pz_o in ((-5.0, -4.0), (5.0, -4.0), (-5.0, 4.0), (5.0, 4.0)):
        _seg_strut(hull, f'salv-gpier-{int(px_o)}-{int(pz_o)}',
                   (sx - 2.0 + px_o, sy + 10.0, sz + 2.0 + pz_o),
                   (sx - 2.0 + px_o * 0.65, sy - 2.0, sz + 2.0 + pz_o * 0.65),
                   2.2, hmat, color=IRON_DARK, sides=6, step=2.8, detail=detail)
    _roof_battlements(hull, glow, mats, 'salv-gant-bat', (sx - 2.0, sy + 16.3, sz + 2.0), 13.0, 11.0, detail=detail)
    _grapple_claw_boom(hull, glow, mats, 'salv-rock-claw', (sx + 4.5, sy + 13.5, sz - 2.5),
                       math.radians(-48), 18.5, 3.4, pitch_rad=math.radians(5), scale=0.75, detail=detail)
    _spiked_debt_spire(hull, glow, mats, 'salv-rock-spire', (sx - 4.0, sy + 16.0, sz + 3.5), 18.0, 2.0, detail=detail)
    # Tally banner poles deeply anchored into the basalt core + braced laterally so zero detach at any LOD!
    for bi, (bx_o, bz_o) in enumerate(((-9.0, -5.5), (2.0, 8.5), (8.5, 3.0))):
        _seg_box(hull, f'salv-banner-pole-{bi}', (sx + bx_o, sy + 8.0, sz + bz_o), (1.5, 19.0, 1.5),
                 hmat, color=IRON_DARK, step=2.8, detail=detail)
        _seg_strut(hull, f'salv-banner-brace-{bi}',
                   (sx + bx_o, sy + 3.0, sz + bz_o),
                   (sx + bx_o * 0.25, sy + 0.0, sz + bz_o * 0.25),
                   1.5, hmat, color=COPPER_TRIM, sides=6, step=2.6, detail=detail)
        sk.box(hull, f'salv-banner-red-{bi}', (sx + bx_o, sy + 11.0, sz + bz_o), (0.55, 10.5, 4.2),
               hmat, color=TALLY_RED, rot_y=0.6 * bi)
    # Heavy sagging chain-truss salvage boarding bridge & upper grappling clamp boom linking Port Terrace <-> Salvage Rock!
    _sagging_ore_conveyor(hull, glow, mats, 'salv-conveyor',
                          (-33.0, -6.5, 14.5), (sx + 7.5, sy + 4.5, sz - 6.5), 4.2, detail=detail)
    _seg_strut(hull, 'salv-upper-tether', (-21.0, -2.5, 14.0), (sx + 2.0, sy + 11.5, sz - 2.0),
               2.4, hmat, color=IRON_DARK, sides=6, step=2.8, detail=detail)
    _seg_strut(hull, 'salv-upper-chain', (-21.0, 0.2, 14.0), (sx + 2.0, sy + 14.2, sz - 2.0),
               0.95, hmat, color=COPPER_TRIM, sides=4, step=2.8, detail=detail)
    for fi, frac in enumerate((0.28, 0.52, 0.76)):
        p_t = Vector((-21.0, -2.5, 14.0)).lerp(Vector((sx + 2.0, sy + 11.5, sz - 2.0)), frac)
        sk.box(hull, f'salv-tclamp-{fi}', (p_t.x, p_t.y + 1.2, p_t.z), (3.6, 4.4, 3.6),
               hmat, color=TALLY_RED if fi == 1 else SALVAGE, rot_y=math.radians(-35))

    # =========================================================================
    # 7. SATELLITE ASTEROID 3 (LASHED VIA ARMORED TOLL CHAIN-BRIDGE & TENSION BOOM):
    #    TRIBUTE VAULT ROCK at (+8, +14, -62)
    # =========================================================================
    vx, vy, vz = 8.0, 14.0, -62.0
    _sculpt_asteroid(hull, 'sat-vault-rock-a', (vx, vy, vz), (15.5, 14.8, 14.8),
                     4007, hmat, detail=detail, rot_euler=(0.25, 0.35, -0.5), hero=True)
    _sculpt_asteroid(hull, 'sat-vault-rock-b', (vx + 7.0, vy - 5.0, vz + 4.0), (10.2, 9.6, 9.8),
                     4049, hmat, detail=detail, rot_euler=(-0.4, -0.25, 0.9))
    _sculpt_asteroid(hull, 'sat-vault-rock-c', (vx - 6.5, vy + 4.0, vz - 4.5), (9.8, 9.2, 9.4),
                     4093, hmat, detail=detail, rot_euler=(0.35, -0.55, -1.2))
    _seg_box(hull, 'tvault-bunker-main', (vx, vy + 7.5, vz + 2.5), (17.0, 13.5, 16.5),
             hmat, color=IRON_DARK, step=3.0, detail=detail)
    _roof_battlements(hull, glow, mats, 'tvault-bat', (vx, vy + 14.3, vz + 2.5), 16.2, 15.6, detail=detail)
    sk.box(hull, 'tvault-bunker-belt', (vx, vy + 10.5, vz + 2.5), (17.8, 2.0, 17.2), hmat, color=TALLY_RED)
    _seg_box(hull, 'tvault-bunker-flank', (vx - 9.0, vy - 1.5, vz + 5.5), (9.5, 12.0, 12.0),
             hmat, color=SALVAGE, step=3.0, detail=detail)
    _circular_vault_hatch(hull, glow, mats, 'tvault-blast-door', (vx, vy + 6.5, vz + 11.2), 5.0, axis='z', detail=detail)
    sk.window_strip_line(glow, 'tvault-slits', (vx - 7.0, vy + 12.8, vz + 11.0), (vx + 7.0, vy + 12.8, vz + 11.0),
                         7 if detail >= 2 else 3, 1.4, 0.65, 0.22, gmat, GLOW_HOT)
    _spiked_debt_spire(hull, glow, mats, 'tvault-spire-a', (vx - 5.8, vy + 14.0, vz - 1.5), 16.5, 1.9, detail=detail)
    _spiked_debt_spire(hull, glow, mats, 'tvault-spire-b', (vx + 6.2, vy + 14.0, vz + 4.5), 14.0, 1.7, detail=detail)
    # Fortified sagging iron chain-truss toll bridge linking Starboard Smelter <-> Tribute Vault Rock!
    _sagging_ore_conveyor(hull, glow, mats, 'tvault-conveyor',
                          (12.0, 8.5, -17.5), (vx, vy + 5.0, vz + 9.0), 4.6, detail=detail)
    # Cross-lashed tension girder & copper anchor cable linking Tribute Vault Rock <-> Ore-Crusher Rock!
    _seg_strut(hull, 'vault-ore-girder', (vx - 8.5, vy + 3.5, vz + 4.0), (ox + 8.5, oy + 2.0, oz + 5.0),
               2.4, hmat, color=IRON_BASE, sides=6, step=2.8, detail=detail)
    _seg_strut(hull, 'vault-ore-chain', (vx - 8.5, vy + 6.4, vz + 4.0), (ox + 8.5, oy + 4.8, oz + 5.0),
               0.95, hmat, color=COPPER_TRIM, sides=4, step=2.8, detail=detail)
    for fi, frac in enumerate((0.25, 0.50, 0.75)):
        p_c = Vector((vx - 8.5, vy + 3.5, vz + 4.0)).lerp(Vector((ox + 8.5, oy + 2.0, oz + 5.0)), frac)
        sk.box(hull, f'vault-ore-clamp-{fi}', (p_c.x, p_c.y + 1.4, p_c.z), (3.4, 4.6, 3.8),
               hmat, color=TALLY_RED if fi == 1 else IRON_LIGHT, rot_y=math.radians(22))

    # =========================================================================
    # 8. ROTATING VENTRAL ORE-CENTRIFUGE & SPIKED SALVAGE CAGE
    #    RIMWARD_RING_GROUP at ring_y = -28.0, r = 28.0, local y in [-4.8, +4.8]
    # =========================================================================
    ring_y = -28.0
    ring_r = 28.0
    rr_segs = 44 if detail >= 3 else (28 if detail == 2 else 16)

    sk.ring_tube(rhull, 'cent-hub', (0.0, 0.0, 0.0), 6.2, 3.2, 4.6, hmat, color=SALVAGE, segs=16)
    sk.ring_tube(rhull, 'cent-hub-red', (0.0, 2.5, 0.0), 6.5, 2.0, 0.85, hmat, color=TALLY_RED, segs=16)
    sk.ring_tube(rhull, 'cent-rail-hi', (0.0,  2.8, 0.0), ring_r, 3.0, 1.8, hmat, color=IRON_BASE, segs=rr_segs, bevel=0.14 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'cent-rail-lo', (0.0, -2.8, 0.0), ring_r, 3.0, 1.8, hmat, color=IRON_DARK, segs=rr_segs, bevel=0.14 if detail >= 2 else 0.0)
    sk.ring_tube(rhull, 'cent-band-red', (0.0, 0.0, 0.0), ring_r + 1.2, 1.2, 1.4, hmat, color=TALLY_RED, segs=rr_segs)

    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        cx_s, cz_s = math.cos(th), math.sin(th)
        if detail >= 2:
            sk.truss_span(rhull, f'cent-spoke-{i}',
                          (cx_s * 6.0, 0.0, cz_s * 6.0),
                          (cx_s * (ring_r - 0.5), 0.0, cz_s * (ring_r - 0.5)),
                          2.8, 3.4, 6 if detail >= 3 else 4, 0.55, hmat, color=COPPER_TRIM, detail=detail)
        else:
            sk.box(rhull, f'cent-spoke-s-{i}',
                   (cx_s * (ring_r * 0.5 + 3.0), 0.0, cz_s * (ring_r * 0.5 + 3.0)),
                   (ring_r - 6.0, 2.6, 2.6), hmat, color=COPPER_TRIM, rot_y=-th)

    for i in range(8):
        th = (2.0 * math.pi) * (i / 8.0)
        c, s = math.cos(th), math.sin(th)
        px, pz = c * ring_r, s * ring_r
        sk.box(rhull, f'cent-hopper-{i}', (px, 0.0, pz), (5.6, 7.2, 7.6), hmat,
               color=SALVAGE if i % 2 == 0 else IRON_LIGHT,
               bevel=0.16 if detail >= 2 else 0.0, rot_y=-th)
        sk.box(rhull, f'cent-hred-{i}', (px, 3.8, pz), (3.8, 0.9, 5.4), hmat,
               color=TALLY_RED, rot_y=-th)
        if detail >= 2:
            for sign_y in (-2.0, 2.0):
                sk.box(rhull, f'cent-tooth-{i}-{int(sign_y)}',
                       (c * (ring_r + 3.4), sign_y, s * (ring_r + 3.4)),
                       (2.4, 1.3, 1.8), hmat, color=IRON_DARK, rot_y=-th)
        sk.box(rglow, f'cent-furn-{i}', (c * (ring_r + 2.9), 0.0, s * (ring_r + 2.9)),
               (0.24, 2.4, 4.6), gmat, color=GLOW_HOT if i % 2 == 0 else GLOW_AMBER,
               role='emissive', rot_y=-th)

    return {'ring_y': ring_y, 'beacon_pos': (12.0, 49.4, 0.0), 'mega': True}
