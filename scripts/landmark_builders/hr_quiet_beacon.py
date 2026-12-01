"""The Quiet Beacon — Hollow Reach authored hero landmark (beacon, ~46 u tall).

Lore:
    "A beacon still transmitting to no one. Its message is one word, repeated,
    in a cipher the colonies never used."

Architectural composition (~46.5 u tall, y in [-3.2, 44.5], ~8 deg canted spire):
    1. Fractured asteroid-rock anchor collar (sculpted angular rock facets)
       gripped by 4 heavy dark-iron piton claw-struts & bolted socket ring.
    2. Gaunt, canted (~8 deg lean) deep-rim listening spire with slender
       faceted dark-iron core, 3 asymmetrical skeletal lattice spine ribs,
       frost-bitten sensor blisters, and jagged angular crystalline ice-rime
       plates (`glaze`) encrusting the windward (-X/+Z) flank.
    3. Oversized inverted deep `parabolic_dish` listening array (r = 7.2 u)
       mounted on a heavy gimbal yoke and tilted downward/outward into the
       void, with structural backing ribs, frosted rim shards, and a cold
       violet receiver tip.
    4. Thorny asymmetrical crown of 12 non-colonial cipher resonator needles
       splaying around a pulsing pale violet-white cipher orb (`emissive` +
       crystalline `glaze` containment rings) and uneven encoded cipher studs.
    5. Runtime FX anchors `RIMWARD_FX_ANCHOR_LAMP` and `RIMWARD_FX_ANCHOR_BEAM`
       aligned cleanly along the 8 deg canted spire axis.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
import landmark_kit as lk

PALETTE = {
    'base': '#383D4A',
    'panel': '#20232C',
    'accent': '#68768C',
    'emissive': '#C6A8F0',
}

# Hollow Reach cold slate, dark iron, asteroid basalt, frost-rime & cipher violet
SLATE        = '#383D4A'
SLATE_LITE   = '#4E5668'
SLATE_DARK   = '#2A2E38'
IRON         = '#20232C'
IRON_DEEP    = '#15171F'
ROCK         = '#2D3038'
ROCK_DARK    = '#1F2229'
ROCK_LITE    = '#3F4450'
FROST_HULL   = '#7D95AB'  # Opaque frost-crusted metal ridge

GLAZE_ICE    = '#A8C4DC'
GLAZE_FROST  = '#C6DEF2'
GLAZE_VIOLET = '#B8A0E4'

GLOW_CIPHER  = '#C6A8F0'
GLOW_WHITE   = '#EFE6FF'
GLOW_DEEP    = '#8C6AD0'

LEAN_RZ = -math.radians(8.2)   # ~8 deg eerie lean toward +X
LEAN_RX = -math.radians(2.2)   # slight tilt toward -Z
LEAN_PIVOT = (0.0, 2.2, 0.0)


def _lean_matrix():
    """Return 4x4 Blender-space matrix applying the 8 deg spire cant around LEAN_PIVOT."""
    piv = Vector(lk.bloc(LEAN_PIVOT))
    rot = Euler(lk.brot_xyz(rx=LEAN_RX, ry=0.0, rz=LEAN_RZ), 'XYZ').to_matrix().to_4x4()
    return Matrix.Translation(piv) @ rot @ Matrix.Translation(-piv)


def _lean_landmark_pt(loc):
    """Transform a landmark-space point by the spire cant and return landmark-space tuple."""
    p_b = _lean_matrix() @ Vector(lk.bloc(loc))
    return (float(p_b.x), float(p_b.z), float(-p_b.y))


def _rock_chunk(parts, name, loc, rx, ry, rz, mat, color, seed, detail):
    """Sculpted faceted asteroid-rock boulder via deterministic vertex displacement."""
    rand = lk.rng(seed)
    bm = bmesh.new()
    subdiv = 2 if detail >= 2 else 1
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    for v in bm.verts:
        # Angular planar chiseled displacement
        jitter = 0.72 + rand() * 0.56
        v.co.x *= float(rx) * jitter
        v.co.y *= float(rz) * jitter
        v.co.z *= float(ry) * jitter
        # Flatten bottom slightly for seated boulder feel
        if v.co.z < -ry * 0.65:
            v.co.z *= 0.75
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = lk.bloc(loc)
    lk.apply_box_uv(obj, scale=0.14)
    obj.data.materials.append(mat)
    obj['skin_role'] = 'hull'
    obj['part_col'] = color
    obj['ao_grad'] = 0.30
    parts.append(obj)
    return obj


def _add_asteroid_anchor(hull, glaze, hmat, zmat, detail):
    """Fractured asteroid-rock anchor collar & dark iron piton claws."""
    rand = lk.rng(439401)
    # Central fractured asteroid rock core cradling the spire foot
    _rock_chunk(hull, 'rock-core', (0.0, 0.2, 0.0), 6.2, 3.6, 5.8,
                hmat, ROCK, 439402, detail)

    # Interlocking jagged fractured boulder shoulders around the perimeter
    boulder_specs = [
        ((-5.2, -0.4, 2.8), 3.4, 2.7, 3.1, ROCK_DARK),
        ((5.4, 0.3, -2.4), 3.2, 2.9, 2.8, ROCK_LITE),
        ((-2.6, 0.8, -5.2), 3.0, 2.5, 2.9, ROCK),
        ((3.2, -0.9, 4.6), 3.1, 2.4, 2.8, ROCK_DARK),
        ((-4.4, 2.2, 1.4), 2.1, 2.0, 2.2, ROCK_LITE),
        ((1.8, -2.1, -1.6), 3.8, 1.9, 3.4, ROCK_DARK),
    ]
    for i, (loc, rx, ry, rz, col) in enumerate(boulder_specs):
        _rock_chunk(hull, f'rock-frag-{i}', loc, rx, ry, rz, hmat, col,
                    439410 + i * 17, detail)

    # Heavy dark-iron socket ring & 4 asymmetrical piton anchor claws bitten into rock
    lk.oct_prism(hull, 'anchor-socket', (0.0, 3.1, 0.0), 3.45, 2.85, 2.4, hmat,
                 color=IRON, bevel=0.12, segments=1, ao_grad=0.25)
    claw_angles = (0.35, 1.92, 3.48, 5.10)
    for i, th in enumerate(claw_angles):
        cx, cz = math.cos(th), math.sin(th)
        p_top = (cx * 2.5, 4.2, cz * 2.5)
        p_mid = (cx * 5.6, 2.5 + (rand() - 0.5) * 0.8, cz * 5.6)
        p_foot = (cx * 6.8, -0.4 + (rand() - 0.5) * 0.6, cz * 6.8)
        lk.strut(hull, f'claw-up-{i}', p_top, p_mid, 0.52, hmat, color=IRON, sides=6)
        lk.strut(hull, f'claw-dn-{i}', p_mid, p_foot, 0.44, hmat, color=SLATE_DARK, sides=6)
        lk.oct_prism(hull, f'claw-shoe-{i}', p_foot, 0.88, 0.62, 0.85, hmat,
                     color=IRON_DEEP, bevel=0.06, segments=1)

    # Windward crystalline ice-rime shelves clinging to the -X/+Z rock face
    ice_base = [
        ((-4.8, 2.6, 3.4), 0.72, 3.2, (0.45, 0.3, 0.55)),
        ((-6.1, 1.5, 1.6), 0.58, 2.6, (0.35, -0.2, 0.75)),
        ((-3.6, 3.4, 4.2), 0.50, 2.4, (0.62, 0.4, 0.42)),
        ((-2.2, 4.1, 2.6), 0.45, 2.1, (0.40, 0.1, 0.50)),
    ]
    for i, (iloc, rad, hgt, rot) in enumerate(ice_base):
        lk.crystal_shard(glaze, f'ice-base-{i}', iloc, rad, hgt, zmat,
                         sides=5, color=GLAZE_ICE if i % 2 == 0 else GLAZE_FROST,
                         rot_euler=lk.brot_xyz(*rot))


def _add_canted_spire_and_dish(buckets, mats, detail):
    """Gaunt deep-rim listening spire, windward ice-rime, inverted dish & 12-needle crown."""
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    rand = lk.rng(439450)
    h_start = len(hull)
    g_start = len(glow)
    z_start = len(glaze)

    # --- 1. Gaunt Faceted Listening Spire Spine (y = 3.2 to 35.8 in local spire coords) ---
    lk.oct_prism(hull, 'spire-lo', (0.0, 10.6, 0.0), 2.15, 1.55, 14.8, hmat,
                 color=IRON, bevel=0.09, segments=1, ao_grad=0.26)
    lk.oct_prism(hull, 'spire-mid', (0.0, 22.8, 0.0), 1.55, 1.12, 11.4, hmat,
                 color=SLATE, bevel=0.08, segments=1, ao_grad=0.22)
    lk.oct_prism(hull, 'spire-hi', (0.0, 31.8, 0.0), 1.12, 0.92, 7.6, hmat,
                 color=IRON, bevel=0.06, segments=1, ao_grad=0.18)

    # 3 Asymmetrical vertical gaunt skeletal exo-ribs surrounding the spine
    exo_angles = (0.25, 2.35, 4.30)
    for ri, th in enumerate(exo_angles):
        cx, cz = math.cos(th), math.sin(th)
        r_bot = 2.85 if ri == 0 else 2.55
        r_top = 1.65 if ri == 1 else 1.45
        p0 = (cx * r_bot, 4.2, cz * r_bot)
        p1 = (cx * r_top, 35.4, cz * r_top)
        lk.strut(hull, f'exo-rib-{ri}', p0, p1, 0.28, hmat,
                 color=SLATE_LITE if ri == 0 else SLATE_DARK, sides=6)

        # Horizontal tie-brackets & jagged diagonal lattice braces
        n_ties = 8 if detail >= 2 else 4
        for ti in range(n_ties):
            t = (ti + 0.5) / float(n_ties)
            ry = 4.2 + t * 31.2
            rr = r_bot * (1.0 - t) + r_top * t
            lk.strut(hull, f'exo-tie-{ri}-{ti}', (0.0, ry, 0.0),
                     (cx * rr, ry, cz * rr), 0.16, hmat, color=IRON, sides=4)
            if detail >= 2 and ti < n_ties - 1:
                next_th = exo_angles[(ri + 1) % 3]
                t2 = (ti + 1.5) / float(n_ties)
                ry2 = 4.2 + t2 * 31.2
                r2 = r_bot * (1.0 - t2) + r_top * t2
                lk.strut(hull, f'exo-diag-{ri}-{ti}', (cx * rr, ry, cz * rr),
                         (math.cos(next_th) * r2, ry2, math.sin(next_th) * r2),
                         0.12, hmat, color=SLATE_DARK, sides=4)

    # Asymmetrical dark-iron collars & derelict cryogenic telemetry blisters
    for ci, (cy, rad, col) in enumerate((
        (9.2, 2.25, SLATE_DARK),
        (16.4, 1.85, IRON),
        (22.2, 1.68, FROST_HULL),
        (29.8, 1.38, SLATE_LITE),
    )):
        lk.rib_collar(hull, f'spire-col-{ci}', (0.0, cy, 0.0), rad, 0.34, 0.62,
                      6 if detail >= 2 else 4, hmat, color=col, rib_color=IRON_DEEP,
                      detail=detail)

    # Derelict cryogenic telemetry pod bolted asymmetrically onto the mid-tower (+X side)
    lk.box(hull, 'telem-pod', (2.35, 14.5, -0.45), (1.75, 4.2, 2.15), hmat,
           color=SLATE, bevel=0.14, segments=1, ao_grad=0.20)
    lk.box(hull, 'telem-fins', (3.25, 14.5, -0.45), (0.35, 3.4, 1.55), hmat,
           color=IRON_DEEP, bevel=0.04, segments=1)
    # Single faint lonely violet status slit on the pod
    lk.box(glow, 'telem-slit', (3.24, 15.6, 0.15), (0.12, 0.48, 0.16), gmat,
           color=GLOW_DEEP, bevel=0.01, segments=1)

    # --- 2. Angular Crystalline Ice-Rime Plates clinging along Windward (-X/+Z) side ---
    n_ice = 14 if detail >= 3 else (9 if detail >= 2 else 5)
    for k in range(n_ice):
        t = k / float(max(1, n_ice - 1))
        iy = 6.2 + t * 28.0
        # Windward side faces -X / +Z (angles around 125..165 deg in XZ)
        ang = math.radians(118.0 + (rand() - 0.5) * 58.0)
        r_surf = (2.25 * (1.0 - t) + 1.15 * t) + 0.35
        ix = math.cos(ang) * r_surf
        iz = math.sin(ang) * r_surf
        shard_r = 0.34 + rand() * 0.44
        shard_h = 1.65 + rand() * 2.45
        # Swept angled rime shards jutting windward
        lk.crystal_shard(
            glaze, f'rime-plate-{k}', (ix, iy, iz), shard_r, shard_h, zmat,
            sides=5, color=GLAZE_ICE if k % 3 != 0 else GLAZE_FROST,
            rot_euler=lk.brot_xyz(rx=0.45 + rand() * 0.5, ry=ang, rz=0.55 + rand() * 0.55),
        )
        # Opaque frost-crusted hull backing ridge on larger rime clusters (lod0/1)
        if detail >= 2 and k % 2 == 0:
            lk.box(hull, f'rime-crust-{k}', (ix * 0.88, iy - 0.25, iz * 0.88),
                   (0.45, shard_h * 0.52, 0.58), hmat, color=FROST_HULL,
                   bevel=0.06, segments=1, rot_euler=lk.brot_xyz(0.25, ang, 0.35))

    # --- 3. Oversized Inverted Deep Listening Dish Tilted Into the Void (y = 24.8) ---
    dish_loc = (-2.6, 24.8, 3.85)
    # Heavy gimbal yoke cantilevering out from the spire spine
    lk.box(hull, 'dish-yoke-arm', (-1.25, 25.4, 1.85), (1.45, 1.25, 3.6), hmat,
           color=IRON, bevel=0.08, segments=1, rot_y=-0.52)
    lk.strut(hull, 'dish-brace-lo', (0.0, 20.6, 0.8), (-2.1, 24.2, 3.1),
             0.32, hmat, color=SLATE_DARK, sides=6)
    lk.strut(hull, 'dish-brace-hi', (0.0, 28.8, 0.8), (-2.2, 25.8, 3.2),
             0.28, hmat, color=SLATE_DARK, sides=6)

    # Inverted & tilted downward/outward into the void (rx ~ 2.22 rad = 127 deg from +Y!)
    dish_rx = 2.22
    dish_ry = -0.48
    dish_rot = lk.brot_xyz(rx=dish_rx, ry=dish_ry, rz=0.14)
    lk.parabolic_dish(
        hull, 'void-dish', dish_loc, radius=7.1, depth=2.75, mat=hmat,
        color=SLATE, trim_color=IRON,
        radial_segs=24 if detail >= 3 else (14 if detail >= 2 else 10),
        ring_steps=6 if detail >= 2 else 3,
        thickness=0.32, feed_horn=True, rot_euler=dish_rot, detail=detail,
    )
    # Heavy rear structural spine housing behind the inverted bowl
    lk.oct_prism(hull, 'dish-rear-hub', (-2.35, 25.45, 3.35), 2.35, 1.75, 1.65, hmat,
                 color=IRON_DEEP, bevel=0.10, segments=1, rot_euler=dish_rot)
    # Frost-rime icicles hanging from the lower/windward rim of the oversized dish
    if detail >= 2:
        for fi in range(5):
            ang = math.radians(100.0 + fi * 28.0)
            rx = dish_loc[0] + math.cos(ang) * 5.8
            ry = dish_loc[1] - 1.6 + math.sin(ang) * 2.4
            rz = dish_loc[2] + math.sin(ang) * 4.2
            lk.crystal_shard(glaze, f'dish-rime-{fi}', (rx, ry, rz),
                             0.36 + (fi % 2) * 0.14, 2.3 + (fi % 3) * 0.65,
                             zmat, sides=5, color=GLAZE_FROST,
                             rot_euler=lk.brot_xyz(rx=0.5, ry=ang, rz=0.35))
    # Faint violet receiver tip at the inverted dish focal point
    focal = 2.75 + 7.1 * 0.58 + 0.95
    fx = dish_loc[0] + focal * math.sin(dish_rx) * math.sin(dish_ry)
    fy = dish_loc[1] + focal * math.cos(dish_rx)
    fz = dish_loc[2] + focal * math.sin(dish_rx) * math.cos(dish_ry)
    lk.oct_prism(glow, 'dish-focal-pip', (fx, fy, fz), 0.28, 0.18, 0.48,
                 gmat, color=GLOW_CIPHER, rot_euler=dish_rot)

    # --- 4. Thorny Asymmetrical Crown of 12 Non-Colonial Cipher Resonator Needles ---
    crown_y = 35.8
    orb_y = 39.2
    # Heavy hexagonal dark-iron resonator base collar
    lk.hex_prism(hull, 'crown-collar', (0.0, crown_y, 0.0), 2.35, 2.75, 1.85, hmat,
                 color=IRON, bevel=0.10, segments=1, ao_grad=0.22)
    lk.ring_tube(hull, 'crown-rim', (0.0, crown_y + 0.92, 0.0), 2.68, 0.42, 0.48,
                 hmat, color=SLATE_LITE, segs=12, bevel=0.04)

    # Non-colonial binary/ternary cipher studs around the crown collar (uneven encoded pattern)
    cipher_pattern = (1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1)
    for si, bit in enumerate(cipher_pattern):
        th = math.tau * si / float(len(cipher_pattern))
        sx, sz = math.cos(th) * 2.86, math.sin(th) * 2.86
        if bit:
            lk.box(glow, f'cipher-stud-{si}', (sx, crown_y + 0.15, sz),
                   (0.24, 0.44, 0.24), gmat, color=GLOW_CIPHER, bevel=0.02, segments=1,
                   rot_y=-th)
        elif detail >= 2:
            lk.box(hull, f'cipher-blank-{si}', (sx, crown_y + 0.15, sz),
                   (0.20, 0.36, 0.20), hmat, color=IRON_DEEP, bevel=0.02, segments=1,
                   rot_y=-th)

    # 12 Thorny Asymmetrical Cipher Resonator Needles splaying around the violet orb
    # Deliberately non-uniform lengths, pitch angles, and cross-barbs (alien cipher motif!)
    needle_specs = [
        # (angle_deg, length, outward_tilt, base_r, has_barb, has_ice)
        (8,   8.6, 0.42, 0.26, True,  False),
        (36,  5.8, 0.76, 0.20, False, False),
        (68,  9.4, 0.26, 0.28, True,  False),
        (102, 6.4, 0.62, 0.22, True,  True),
        (131, 8.8, 0.38, 0.25, True,  True),
        (162, 5.2, 0.84, 0.19, False, True),
        (194, 7.9, 0.48, 0.24, True,  True),
        (225, 9.1, 0.22, 0.27, True,  False),
        (258, 6.1, 0.72, 0.20, False, False),
        (289, 8.2, 0.34, 0.25, True,  False),
        (318, 5.5, 0.68, 0.20, True,  False),
        (344, 7.4, 0.50, 0.22, False, False),
    ]
    for ni, (deg, nlen, tilt, brad, has_barb, has_ice) in enumerate(needle_specs):
        th = math.radians(deg)
        cx, cz = math.cos(th), math.sin(th)
        p0 = (cx * 2.25, crown_y + 0.85, cz * 2.25)
        p1 = (cx * (2.25 + nlen * math.sin(tilt)),
              crown_y + 0.85 + nlen * math.cos(tilt),
              cz * (2.25 + nlen * math.sin(tilt)))
        lk.strut(hull, f'needle-{ni}', p0, p1, brad * 2.0, hmat,
                 color=IRON if ni % 2 == 0 else SLATE_LITE, sides=5)

        # Sharp crystalline or emissive resonator tip on each needle
        lk.crystal_shard(
            glow if ni % 3 == 0 else glaze,
            f'needle-tip-{ni}', p1, brad * 1.1, 1.15,
            gmat if ni % 3 == 0 else zmat,
            sides=5, color=GLOW_CIPHER if ni % 3 == 0 else (GLAZE_ICE if has_ice else GLAZE_VIOLET),
            rot_euler=lk.brot_xyz(rx=cz * tilt, ry=-th, rz=-cx * tilt),
        )

        # Asymmetric angular cipher cross-barbs jutting off the needle mid-shaft
        if has_barb and detail >= 2:
            bm_x = p0[0] * 0.42 + p1[0] * 0.58
            bm_y = p0[1] * 0.42 + p1[1] * 0.58
            bm_z = p0[2] * 0.42 + p1[2] * 0.58
            tx, tz = -cz, cx
            barb_len = 0.95 + (ni % 3) * 0.35
            lk.strut(hull, f'needle-barb-{ni}',
                     (bm_x - tx * barb_len * 0.35, bm_y - 0.15, bm_z - tz * barb_len * 0.35),
                     (bm_x + tx * barb_len, bm_y + 0.42, bm_z + tz * barb_len),
                     0.13, hmat, color=SLATE_LITE, sides=4)

    # --- 5. Pulsing Pale Violet-White Cipher Orb & Crystalline Containment Rings ---
    # Geodesic faceted emissive cipher orb hovering in the thorny needle crown
    bm_orb = bmesh.new()
    bmesh.ops.create_icosphere(bm_orb, subdivisions=2 if detail >= 2 else 1, radius=1.55)
    mesh_orb = bpy.data.meshes.new('cipher-orb')
    bm_orb.normal_update()
    bm_orb.to_mesh(mesh_orb)
    bm_orb.free()
    orb_obj = bpy.data.objects.new('cipher-orb', mesh_orb)
    bpy.context.collection.objects.link(orb_obj)
    orb_obj.location = lk.bloc((0.0, orb_y, 0.0))
    lk.apply_box_uv(orb_obj)
    orb_obj.data.materials.append(gmat)
    orb_obj['skin_role'] = 'emissive'
    orb_obj['part_col'] = GLOW_WHITE
    glow.append(orb_obj)

    # Nested tilted crystalline containment rings around the pulsing orb
    segs = 20 if detail >= 2 else 12
    lk.ring_tube(glaze, 'orb-ring-a', (0.0, orb_y, 0.0), 2.35, 0.24, 0.22,
                 zmat, color=GLAZE_VIOLET, segs=segs, bevel=0.03,
                 rot_euler=lk.brot_xyz(rx=0.62, ry=0.35, rz=0.28))
    lk.ring_tube(glow, 'orb-ring-b', (0.0, orb_y, 0.0), 2.02, 0.14, 0.14,
                 gmat, color=GLOW_CIPHER, segs=segs, bevel=0.02,
                 rot_euler=lk.brot_xyz(rx=-0.78, ry=0.95, rz=-0.42))
    lk.ring_tube(hull, 'orb-gimbal', (0.0, orb_y, 0.0), 2.68, 0.18, 0.20,
                 hmat, color=IRON, segs=segs, bevel=0.02,
                 rot_euler=lk.brot_xyz(rx=0.22, ry=-0.4, rz=0.85))

    # Apply the signature ~8 deg spire cant to the entire upper tower assembly!
    bpy.context.view_layer.update()
    m_lean = _lean_matrix()
    for obj in hull[h_start:] + glow[g_start:] + glaze[z_start:]:
        obj.matrix_world = m_lean @ obj.matrix_world
    bpy.context.view_layer.update()

    lamp_world = _lean_landmark_pt((0.0, orb_y, 0.0))
    beam_world = _lean_landmark_pt((0.0, orb_y + 4.8, 0.0))
    return lamp_world, beam_world


def build(buckets, mats, detail=3):
    _add_asteroid_anchor(buckets['hull'], buckets['glaze'],
                         mats['hull'], mats['glaze'], detail)
    lamp_loc, beam_loc = _add_canted_spire_and_dish(buckets, mats, detail)

    anchors = {}
    lk.fx_anchor(anchors, 'LAMP', lamp_loc)
    lk.fx_anchor(anchors, 'BEAM', beam_loc)

    return {
        'fx_anchors': anchors,
        'hull_metallic': 0.46,
        'hull_roughness': 0.58,
        'emissive_strength': 2.1,
    }
