"""Hulk Row — Veridian Reach authored hero landmark (wreck, ~120 u graveyard line).

Lore:
    "Five refinery hulls parked in a perfect line. No distress log on file
    for any of them."

Architectural composition (~122 u wide along X, x in [-64, 56], z in [-18, 20]):
    1. Five richly beveled, chamfered octagonal/hexagonal Veridian corporate
       ore-refinery hulls (~26–30 u long along Z) aligned in an eerie dead-
       straight row along X at x = -48, -24, 0, +24, +48.
    2. Each hull is uniquely dressed via deterministic LCG (`lk.rng`):
       - Chamfered octagonal armored main hull with prow ram & stern engine bay
       - Exposed dorsal spine girder frame & cracked superstructure ribs
       - Cold twin smelter stacks with ribbed cooling collars (some sheared)
       - Hexagonal dorsal ore silos (1–2 ruptured open with torn shell plates
         and drifting angular ore-slag chunks)
       - Overhead cargo loading gantries (`truss_span`) & snapped bow mooring booms
       - Subtle per-hulk roll/pitch drift while preserving the dead-straight line
       - Sparse dying cold emerald & dim amber warning lamps (some hulks dark)
    3. Snapped mooring tethers drifting between adjacent refinery hulls.
    4. Sleek Veridian hexagonal assay boundary buoy standing sentinel at the
       west end (x = -61.5, z = 14.0) with `RIMWARD_FX_ANCHOR_BUOY`.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
import landmark_kit as lk

PALETTE = {
    'base': '#2D3535',
    'panel': '#707875',
    'accent': '#4A5450',
    'emissive': '#48B88E',
}

# Veridian Combine corporate graveyard palette
GRAPHITE    = '#2D3535'
GRAPH_DARK  = '#1F2626'
RECESS      = '#151A1A'
PALE_ALLOY  = '#707875'
ALLOY_LITE  = '#858E8B'
SLATE       = '#4A5450'
SLATE_DARK  = '#38403D'
RUST_STREAK = '#56473A'
SLAG        = '#3C3632'

GLOW_EMERALD = '#48B88E'
GLOW_EM_DIM  = '#2D7D5F'
GLOW_AMBER   = '#D99546'
GLOW_AMB_DIM = '#9E682B'
GLAZE_BRIDGE = '#3D5C54'
GLAZE_BUOY   = '#5BA892'

HULK_XS = (-48.0, -24.0, 0.0, 24.0, 48.0)


def _chamfer_hull_section(parts, name, loc, width, height, length, mat,
                          color=GRAPHITE, chamfer=0.22, bevel=0.14,
                          detail=3, ao_grad=0.20):
    """Chamfered horizontal refinery hull with a deep ventral ridge along Z."""
    w, h, d = float(width), float(height), float(length)
    ch_x = w * float(chamfer)
    ch_y = h * float(chamfer)
    hw, hh, hd = w * 0.5, h * 0.5, d * 0.5
    # Chined cross-section in Blender (X, Z) extruded along Blender Y (-Z in Three)
    prof = [
        (-hw + ch_x, -hh), (0.0, -hh - .35 * h), (hw - ch_x, -hh),
        (hw, -hh + ch_y), (hw, hh - ch_y),
        (hw - ch_x, hh), (-hw + ch_x, hh),
        (-hw, hh - ch_y), (-hw, -hh + ch_y),
    ]
    bm = bmesh.new()
    front = [bm.verts.new((px, -hd, pz)) for (px, pz) in prof]
    back = [bm.verts.new((px, hd, pz)) for (px, pz) in prof]
    m = len(prof)
    for i in range(m):
        i2 = (i + 1) % m
        bm.faces.new((front[i], front[i2], back[i2], back[i]))
    bm.faces.new(list(reversed(front)))
    bm.faces.new(back)

    if bevel > 0.0 and detail >= 2:
        safe = min(float(bevel), min(w, h, d) * 0.14)
        if safe > 1e-3:
            bmesh.ops.bevel(
                bm, geom=list(bm.edges), offset=safe, offset_type='OFFSET',
                segments=2 if detail >= 3 else 1, profile=0.5,
                affect='EDGES', clamp_overlap=True,
            )

    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = lk.bloc(loc)
    lk.apply_box_uv(obj, scale=0.10)
    obj.data.materials.append(mat)
    obj['skin_role'] = 'hull'
    obj['part_col'] = color
    obj['ao_grad'] = float(ao_grad)
    parts.append(obj)
    return obj


def _apply_hulk_transform(objs, loc, pitch=0.0, yaw=0.0, roll=0.0):
    """Apply subtle hulk drift transform around landmark-space loc."""
    bpy.context.view_layer.update()
    rot_m = Euler(lk.brot_xyz(rx=pitch, ry=yaw, rz=roll), 'XYZ').to_matrix().to_4x4()
    trans_m = Matrix.Translation(Vector(lk.bloc(loc)))
    mat = trans_m @ rot_m
    for obj in objs:
        obj.matrix_world = mat @ obj.matrix_world
    bpy.context.view_layer.update()


def _add_ore_silo(hull, hmat, name, x, y, z, rad, height, ruptured, rand, detail):
    """Hexagonal Veridian dorsal ore silo — intact or ruptured open with slag."""
    if not ruptured:
        lk.hex_prism(hull, f'{name}-body', (x, y + height * 0.5, z),
                     rad, rad * 0.94, height, hmat, color=SLATE,
                     bevel=0.10, segments=1, ao_grad=0.22)
        lk.hex_prism(hull, f'{name}-cap', (x, y + height + 0.25, z),
                     rad * 0.96, rad * 0.65, 0.55, hmat, color=PALE_ALLOY,
                     bevel=0.06, segments=1)
        lk.rib_collar(hull, f'{name}-col', (x, y + height * 0.45, z),
                      rad * 1.04, 0.28, 0.42, 6, hmat, color=GRAPH_DARK,
                      rib_color=PALE_ALLOY, detail=detail)
    else:
        # Lower sheared stub of the ruptured silo
        stub_h = height * (0.42 + rand() * 0.16)
        lk.hex_prism(hull, f'{name}-stub', (x, y + stub_h * 0.5, z),
                     rad, rad * 1.02, stub_h, hmat, color=GRAPH_DARK,
                     bevel=0.06, segments=1, ao_grad=0.28)
        # Exposed hollow dark interior cavity cap
        lk.hex_prism(hull, f'{name}-void', (x, y + stub_h * 0.85, z),
                     rad * 0.78, rad * 0.74, stub_h * 0.35, hmat, color=RECESS,
                     bevel=0.02, segments=1)
        # Torn outward-peeled hexagonal armor wall shards
        n_shards = 4 if detail >= 2 else 2
        for k in range(n_shards):
            th = (math.tau * k / float(n_shards)) + rand() * 0.5
            cx, cz = math.cos(th), math.sin(th)
            tilt = 0.48 + rand() * 0.55
            sh_h = height * (0.36 + rand() * 0.24)
            lk.box(hull, f'{name}-torn{k}',
                   (x + cx * rad * 0.95, y + stub_h + sh_h * 0.35, z + cz * rad * 0.95),
                   (rad * 0.85, sh_h, 0.24), hmat,
                   color=SLATE if k % 2 == 0 else RUST_STREAK,
                   bevel=0.03, segments=1,
                   rot_euler=lk.brot_xyz(rx=cz * tilt, ry=-th, rz=-cx * tilt))
        # Exposed snapped internal vertical ribs
        if detail >= 2:
            for k in range(3):
                th = math.tau * k / 3.0 + 0.4
                rx, rz = x + math.cos(th) * rad * 0.72, z + math.sin(th) * rad * 0.72
                lk.strut(hull, f'{name}-rib{k}', (rx, y + stub_h * 0.6, rz),
                         (rx + (rand() - 0.5) * 0.8, y + height * 0.95, rz + (rand() - 0.5) * 0.8),
                         0.16, hmat, color=PALE_ALLOY, sides=4)
        # Frozen drifting angular ore-slag chunks spilling out into vacuum
        n_slag = 4 if detail >= 3 else (2 if detail >= 2 else 1)
        for k in range(n_slag):
            sx = x + (rand() - 0.5) * rad * 2.4
            sy = y + stub_h + 0.8 + rand() * 3.4
            sz = z + (rand() - 0.5) * rad * 2.4
            s_sz = 0.45 + rand() * 0.55
            lk.prism(hull, f'{name}-slag{k}', (sx, sy, sz), s_sz, s_sz * 0.55,
                     s_sz * 1.4, 5, hmat, color=SLAG if k % 2 == 0 else RUST_STREAK,
                     rot_euler=lk.brot_xyz(rand() * 3.1, rand() * 3.1, rand() * 3.1))


def _build_refinery_hulk(buckets, mats, idx, hx, detail):
    """Build one uniquely dressed ~28 u Veridian corporate ore-refinery hulk."""
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    rand = lk.rng(439200 + idx * 97)
    h_start = len(hull)
    g_start = len(glow)
    z_start = len(glaze)

    # Slight length/beam variance per hull (~26–30 u long)
    hull_len = 27.2 + (rand() - 0.5) * 3.0
    beam = 10.6 + (rand() - 0.5) * 0.9
    depth_y = 5.4 + (rand() - 0.5) * 0.5
    tag = f'hulk{idx}'

    # --- 1. Main Chamfered Octagonal Refinery Hull & Armored Fore/Aft Bulkheads ---
    _chamfer_hull_section(
        hull, f'{tag}-main', (0.0, 0.0, 0.0), beam, depth_y, hull_len * 0.72,
        hmat, color=GRAPHITE, chamfer=0.24, bevel=0.16, detail=detail, ao_grad=0.22,
    )
    # Forward chamfered prow nose & icebreaker buffer bumper (+Z)
    prow_z = hull_len * 0.43
    _chamfer_hull_section(
        hull, f'{tag}-prow', (0.0, -0.15, prow_z), beam * 0.76, depth_y * 0.82,
        hull_len * 0.22, hmat, color=PALE_ALLOY if idx % 2 == 0 else SLATE,
        chamfer=0.28, bevel=0.14, detail=detail, ao_grad=0.18,
    )
    # Heavy bow docking bumper & twin forward mooring bollards
    lk.box(hull, f'{tag}-bow-bumper', (0.0, -0.25, hull_len * 0.55),
           (beam * 0.62, depth_y * 0.48, 1.35), hmat, color=GRAPH_DARK,
           bevel=0.10, segments=1)
    for sx in (-1.0, 1.0):
        lk.hex_prism(hull, f'{tag}-bollard-{int(sx)}',
                     (sx * beam * 0.26, depth_y * 0.46, prow_z + 1.2),
                     0.55, 0.48, 1.35, hmat, color=PALE_ALLOY, bevel=0.05, segments=1)

    # Stern propulsion block & 3 cold dark thruster bells (-Z)
    stern_z = -hull_len * 0.43
    _chamfer_hull_section(
        hull, f'{tag}-stern', (0.0, 0.10, stern_z), beam * 0.86, depth_y * 0.92,
        hull_len * 0.20, hmat, color=SLATE_DARK, chamfer=0.24, bevel=0.14,
        detail=detail, ao_grad=0.24,
    )
    for ti, tx in enumerate((-beam * 0.25, 0.0, beam * 0.25)):
        lk.cyl_z(hull, f'{tag}-noz-{ti}', (tx, -0.20, -hull_len * 0.55),
                 1.18 if ti == 1 else 0.96, 1.85, 10 if detail >= 2 else 6,
                 hmat, color=GRAPH_DARK, bevel=0.08)
        lk.cyl_z(hull, f'{tag}-noz-in-{ti}', (tx, -0.20, -hull_len * 0.58),
                 0.82 if ti == 1 else 0.66, 0.45, 8 if detail >= 2 else 6,
                 hmat, color=RECESS)

    # --- 2. Side Armor Belt Ribs & Corporate Stripe Plates ---
    n_ribs = 6 if detail >= 2 else 3
    for ri in range(n_ribs):
        rz = -hull_len * 0.30 + (hull_len * 0.60) * (ri / float(max(1, n_ribs - 1)))
        # Transverse hull girdle rib hugging flanks and underside
        lk.box(hull, f'{tag}-belt-{ri}', (0.0, -0.10, rz),
               (beam + 0.52, depth_y * 0.78, 0.72), hmat,
               color=SLATE if ri % 2 == 0 else GRAPH_DARK,
               bevel=0.08, segments=1)
        # Flank corporate pale-alloy armor plating panels
        if detail >= 2 and ri < n_ribs - 1:
            mid_z = rz + (hull_len * 0.60) / float(max(1, n_ribs - 1)) * 0.5
            for side in (-1.0, 1.0):
                # Occasional sheared/missing side plate on wrecked hulls
                if (idx + ri) % 5 == 0 and side > 0:
                    lk.box(hull, f'{tag}-hole-{ri}', (side * (beam * 0.48), 0.15, mid_z),
                           (0.24, depth_y * 0.48, 2.2), hmat, color=RECESS,
                           bevel=0.02, segments=1)
                else:
                    col = PALE_ALLOY if (ri + idx) % 3 == 0 else (RUST_STREAK if (ri + idx) % 4 == 0 else SLATE)
                    lk.box(hull, f'{tag}-flank-{ri}-{int(side)}',
                           (side * (beam * 0.505), 0.10, mid_z),
                           (0.24, depth_y * 0.44, 2.4), hmat, color=col,
                           bevel=0.04, segments=1)

        # Armoured frames wrap over the chined belly, interrupted where
        # salvagers have cut through a rib to the ore pipe.
        for side in (-1, 1):
            if side == 1 and ri == idx:
                continue
            lk.strut(hull, f'{tag}-chine-{ri}-{side}', (side * beam * .29, -depth_y * .475, rz),
                     (0, -depth_y * .86, rz), .48, hmat, color=SLATE, sides=4)

    lk.cyl_z(hull, f'{tag}-ore-pipe', (0, -depth_y * .84, 0), .55, hull_len * .7,
             8, hmat, color=GRAPH_DARK, bevel=.04)
    if detail >= 2:
        for j in (-1, 0, 1):
            lk.cyl_z(hull, f'{tag}-valve-{j}', (0, -depth_y * .84, j * hull_len * .27),
                     .72, .55, 8, hmat, color=RUST_STREAK if j else PALE_ALLOY)

    # --- 3. Cracked Dorsal Spine Frame & Aft Command Citadel ---
    spine_y = depth_y * 0.5 + 0.65
    # Twin longitudinal dorsal spine girders (one cracked/buckled mid-ship on hulls 1 & 3)
    cracked_spine = idx in (1, 3)
    for sx in (-1.0, 1.0):
        x_off = sx * (beam * 0.34)
        if cracked_spine and sx > 0:
            # Cracked spine split into two buckled halves with exposed fracture gap
            lk.box(hull, f'{tag}-spine-a', (x_off, spine_y + 0.18, -5.2),
                   (0.72, 1.15, 10.2), hmat, color=PALE_ALLOY, bevel=0.06, segments=1,
                   rot_euler=lk.brot_xyz(rx=0.06, ry=0.0, rz=-0.09))
            lk.box(hull, f'{tag}-spine-b', (x_off + 0.25, spine_y - 0.14, 6.2),
                   (0.72, 1.15, 9.4), hmat, color=SLATE, bevel=0.06, segments=1,
                   rot_euler=lk.brot_xyz(rx=-0.08, ry=0.04, rz=0.12))
        else:
            lk.box(hull, f'{tag}-spine-{int(sx)}', (x_off, spine_y, 0.2),
                   (0.76, 1.18, hull_len * 0.74), hmat, color=PALE_ALLOY,
                   bevel=0.07, segments=1)

    # Aft stepped Veridian command citadel & bridge visor
    cit_z = -hull_len * 0.24
    lk.box(hull, f'{tag}-cit-lo', (0.0, depth_y * 0.5 + 1.55, cit_z),
           (beam * 0.68, 3.1, 6.6), hmat, color=SLATE_DARK,
           bevel=0.14, segments=2 if detail >= 2 else 1, ao_grad=0.18)
    lk.box(hull, f'{tag}-cit-hi', (0.0, depth_y * 0.5 + 3.65, cit_z - 0.45),
           (beam * 0.50, 1.85, 4.4), hmat, color=PALE_ALLOY,
           bevel=0.12, segments=1)
    # Dark glazed corporate bridge observation slit facing +Z
    lk.box(glaze, f'{tag}-bridge-glass', (0.0, depth_y * 0.5 + 3.72, cit_z + 1.78),
           (beam * 0.40, 0.68, 0.16), zmat, color=GLAZE_BRIDGE, bevel=0.02, segments=1)
    # Citadel roof comms mast
    lk.strut(hull, f'{tag}-mast', (1.2, depth_y * 0.5 + 4.5, cit_z - 1.0),
             (1.2, depth_y * 0.5 + 8.2, cit_z - 1.0), 0.18, hmat, color=PALE_ALLOY, sides=6)

    # --- 4. Twin Cold Smelter Stacks with Ribbed Collars ---
    stack_z = -hull_len * 0.08
    for si, sx in enumerate((-1.0, 1.0)):
        sheared = (idx == 2 and si == 1) or (idx == 4 and si == 0)
        st_h = 5.4 if sheared else (8.4 + rand() * 1.4)
        st_x = sx * (beam * 0.30)
        st_y_base = depth_y * 0.5 + 0.45
        tilt_rz = sx * (0.26 if sheared else 0.0)
        tilt_rx = 0.18 if sheared else 0.0
        rot_e = lk.brot_xyz(rx=tilt_rx, ry=0.0, rz=tilt_rz)
        lk.oct_prism(hull, f'{tag}-stack-{si}', (st_x, st_y_base + st_h * 0.5, stack_z),
                     1.38, 1.12, st_h, hmat, color=SLATE if si == 0 else GRAPHITE,
                     bevel=0.08, segments=1, rot_euler=rot_e, ao_grad=0.22)
        # Blackened cold smelter mouth
        if not sheared:
            lk.oct_prism(hull, f'{tag}-vent-{si}', (st_x, st_y_base + st_h + 0.18, stack_z),
                         1.02, 0.96, 0.55, hmat, color=RECESS, bevel=0.04, segments=1)
            for frac in (0.28, 0.56, 0.82):
                lk.rib_collar(hull, f'{tag}-scol-{si}-{int(frac*100)}',
                              (st_x, st_y_base + st_h * frac, stack_z),
                              1.36 - frac * 0.16, 0.28, 0.38, 8 if detail >= 2 else 4,
                              hmat, color=GRAPH_DARK, rib_color=PALE_ALLOY, detail=detail)
        else:
            # Sheared top section lying wedged across the dorsal deck nearby
            lk.oct_prism(hull, f'{tag}-sheared-{si}',
                         (st_x + sx * 1.35, st_y_base + 1.25, stack_z + 2.4),
                         1.16, 1.08, 3.2, hmat, color=RUST_STREAK, bevel=0.06,
                         segments=1, rot_euler=lk.brot_xyz(rx=1.22, ry=0.4 * sx, rz=0.35))

    # --- 5. Dorsal Hexagonal Ore Silos (1–2 Ruptured per Hulk) ---
    silo_zs = (2.6, 7.6, 11.4)
    rupture_mask = [
        (False, True, False),
        (True, False, True),
        (False, False, True),
        (True, True, False),
        (False, True, False),
    ][idx]
    for si, sz in enumerate(silo_zs):
        is_rup = rupture_mask[si]
        sx_off = (-1.1 if si % 2 == 0 else 1.1) * (0.85 if idx % 2 == 0 else -0.85)
        _add_ore_silo(
            hull, hmat, f'{tag}-silo{si}',
            sx_off, depth_y * 0.48, sz,
            rad=2.15 if si != 2 else 1.75,
            height=3.8 + (si % 2) * 0.7,
            ruptured=is_rup, rand=rand, detail=detail,
        )

    # --- 6. Overhead Cargo Gantry Truss & Snapped Bow Mooring Boom ---
    gantry_z = 5.2 if idx % 2 == 0 else 0.8
    g_h = depth_y * 0.5 + 5.8
    # Port & starboard upright gantry legs
    for sx in (-1.0, 1.0):
        gx = sx * (beam * 0.46)
        lk.strut(hull, f'{tag}-gleg-{int(sx)}', (gx, depth_y * 0.35, gantry_z),
                 (gx, g_h, gantry_z), 0.36, hmat, color=PALE_ALLOY, sides=6)
        lk.strut(hull, f'{tag}-gbrace-{int(sx)}', (gx, depth_y * 0.35, gantry_z - 2.2),
                 (gx, g_h - 0.6, gantry_z), 0.24, hmat, color=GRAPH_DARK, sides=4)
    # Cross-ship overhead gantry truss bridge
    lk.truss_span(hull, f'{tag}-gantry', (-beam * 0.50, g_h, gantry_z),
                  (beam * 0.50, g_h, gantry_z), width=1.15, height=1.10,
                  bays=5 if detail >= 2 else 3, chord_t=0.18,
                  mat=hmat, color=SLATE, detail=detail)

    # Snapped mooring boom arm hanging angled off the bow (+Z)
    boom_side = 1.0 if idx % 2 == 0 else -1.0
    p_root = (boom_side * beam * 0.32, depth_y * 0.35, prow_z + 1.8)
    p_tip = (boom_side * (beam * 0.42 + 1.4), depth_y * 0.35 - 2.6 - rand() * 1.4, prow_z + 5.4)
    lk.strut(hull, f'{tag}-boom', p_root, p_tip, 0.22, hmat, color=PALE_ALLOY, sides=6)
    if detail >= 2:
        lk.strut(hull, f'{tag}-boom-guy', (boom_side * beam * 0.28, depth_y * 0.55 + 1.2, prow_z - 0.8),
                 (p_tip[0] * 0.72 + p_root[0] * 0.28, p_tip[1] * 0.72 + p_root[1] * 0.28,
                  p_tip[2] * 0.72 + p_root[2] * 0.28),
                 0.10, hmat, color=GRAPH_DARK, sides=4)

    # --- 7. Dying Cold Emerald & Dim Amber Boundary Lamps (sparse, eerie) ---
    # Hulks 0, 2, 3 still have faint dying emerald/amber strobes; hulks 1 & 4 nearly dead
    if idx in (0, 2, 3):
        lk.box(glow, f'{tag}-cit-strobe', (1.2, depth_y * 0.5 + 8.35, cit_z - 1.0),
               (0.34, 0.34, 0.34), gmat,
               color=GLOW_AMBER if idx == 2 else GLOW_EMERALD, bevel=0.02, segments=1)
    if idx in (0, 1, 3, 4):
        lamp_col = GLOW_EMERALD if idx in (0, 3) else GLOW_AMB_DIM
        for sx in (-1.0, 1.0):
            if idx == 1 and sx < 0:
                continue  # Burned-out port lamp
            lk.box(glow, f'{tag}-bow-lamp-{int(sx)}',
                   (sx * beam * 0.36, depth_y * 0.42, hull_len * 0.53),
                   (0.32, 0.26, 0.22), gmat, color=lamp_col, bevel=0.02, segments=1)
    if idx in (0, 2):
        # Faint dying corporate emerald strip along bridge brow
        lk.box(glow, f'{tag}-cit-strip', (0.0, depth_y * 0.5 + 4.35, cit_z + 1.72),
               (beam * 0.32, 0.14, 0.12), gmat, color=GLOW_EM_DIM, bevel=0.01, segments=1)

    # Apply subtle per-hulk roll/pitch/heave drift while preserving dead-straight X alignment
    drift_y = (-0.55, 0.70, 0.0, -0.45, 0.60)[idx]
    drift_roll = math.radians((-3.4, 2.8, -1.2, 4.1, -2.5)[idx])
    drift_pitch = math.radians((1.8, -2.4, 0.6, -1.6, 2.2)[idx])
    drift_yaw = math.radians((-1.1, 0.9, 0.0, 1.4, -0.8)[idx])

    hulk_objs = hull[h_start:] + glow[g_start:] + glaze[z_start:]
    _apply_hulk_transform(hulk_objs, (hx, drift_y, 0.0),
                          pitch=drift_pitch, yaw=drift_yaw, roll=drift_roll)


def _add_snapped_tethers(hull, hmat, detail):
    """Broken mooring cables drifting between the 5 aligned refinery hulls."""
    pairs = [
        ((-42.2, 0.8, 12.2), (-36.5, -1.4, 13.8)),
        ((-29.6, 1.2, 11.8), (-33.8, 0.2, 12.9)),
        ((-18.2, -0.6, -11.4), (-11.4, -2.2, -12.6)),
        ((5.8, 1.4, 12.6), (12.6, 0.1, 14.0)),
        ((18.2, 0.4, 11.4), (14.4, -0.8, 13.2)),
        ((29.8, -0.5, -10.8), (36.8, -1.8, -11.5)),
    ]
    limit = len(pairs) if detail >= 2 else 3
    for i in range(limit):
        p0, p1 = pairs[i]
        lk.strut(hull, f'tether-{i}', p0, p1, 0.13, hmat, color=PALE_ALLOY, sides=4)


def _add_assay_buoy(buckets, mats, detail):
    """Sleek Veridian hexagonal assay boundary buoy standing sentinel at west end."""
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    bx, by, bz = -61.5, 2.0, 14.5
    # Tapered lower ballast counterweight needle
    lk.hex_prism(hull, 'buoy-keel', (bx, by - 5.2, bz), 0.75, 1.85, 6.2, hmat,
                 color=GRAPH_DARK, bevel=0.08, segments=1, ao_grad=0.26)
    # Main chamfered hexagonal corporate body
    lk.hex_prism(hull, 'buoy-body', (bx, by + 1.2, bz), 2.15, 1.85, 7.2, hmat,
                 color=PALE_ALLOY, bevel=0.14, segments=2 if detail >= 2 else 1, ao_grad=0.18)
    lk.rib_collar(hull, 'buoy-col-lo', (bx, by - 1.4, bz), 2.24, 0.42, 0.52,
                  6, hmat, color=GRAPHITE, rib_color=SLATE, detail=detail)
    lk.rib_collar(hull, 'buoy-col-hi', (bx, by + 4.1, bz), 2.02, 0.38, 0.48,
                  6, hmat, color=GRAPHITE, rib_color=ALLOY_LITE, detail=detail)

    # 3 swept corporate stabilizer fins at 120 deg intervals
    for i in range(3):
        th = math.tau * i / 3.0 + 0.35
        fx = bx + math.cos(th) * 2.55
        fz = bz + math.sin(th) * 2.55
        lk.box(hull, f'buoy-fin-{i}', (fx, by + 0.4, fz), (1.75, 4.8, 0.34), hmat,
               color=SLATE if i % 2 == 0 else GRAPHITE, bevel=0.06, segments=1,
               rot_y=-th)
        lk.box(glow, f'buoy-fin-pip-{i}',
               (bx + math.cos(th) * 3.45, by + 2.4, bz + math.sin(th) * 3.45),
               (0.18, 0.46, 0.24), gmat, color=GLOW_AMBER, bevel=0.02, segments=1,
               rot_y=-th)

    # Upper optical assay sensor turret + cold emerald beacon rings
    lk.hex_prism(hull, 'buoy-neck', (bx, by + 6.4, bz), 1.42, 1.12, 3.6, hmat,
                 color=SLATE, bevel=0.08, segments=1)
    lk.hex_prism(glaze, 'buoy-lens', (bx, by + 9.2, bz), 1.05, 1.05, 2.2, zmat,
                 color=GLAZE_BUOY, bevel=0.06, segments=1)
    lk.hex_prism(glow, 'buoy-core', (bx, by + 9.2, bz), 0.72, 0.72, 2.0, gmat,
                 color=GLOW_EMERALD, bevel=0.04, segments=1)
    lk.ring_tube(glow, 'buoy-ring-lo', (bx, by + 8.15, bz), 1.18, 0.16, 0.22,
                 gmat, color=GLOW_EMERALD, segs=12 if detail >= 2 else 6, bevel=0.02)
    lk.ring_tube(glow, 'buoy-ring-hi', (bx, by + 10.25, bz), 1.18, 0.16, 0.22,
                 gmat, color=GLOW_EMERALD, segs=12 if detail >= 2 else 6, bevel=0.02)

    # Crown cap & transceiver whip spire
    lk.hex_prism(hull, 'buoy-cap', (bx, by + 10.85, bz), 1.24, 0.65, 1.05, hmat,
                 color=GRAPH_DARK, bevel=0.06, segments=1)
    lk.tapered_cyl(hull, 'buoy-whip', (bx, by + 12.6, bz), 0.14, 0.05, 2.6, hmat,
                   sides=6, color=PALE_ALLOY, bevel=0.01, segments=1)
    lk.hex_prism(glow, 'buoy-tip', (bx, by + 13.95, bz), 0.22, 0.12, 0.34, gmat,
                 color=GLOW_EMERALD)

    return (bx, by + 11.8, bz)


def build(buckets, mats, detail=3):
    for idx, hx in enumerate(HULK_XS):
        _build_refinery_hulk(buckets, mats, idx, hx, detail)

    _add_snapped_tethers(buckets['hull'], mats['hull'], detail)
    buoy_anchor = _add_assay_buoy(buckets, mats, detail)

    anchors = {}
    lk.fx_anchor(anchors, 'BUOY', buoy_anchor)
    lk.fx_anchor(anchors, 'HULK_CENTER', (0.0, 5.5, 0.0))

    return {
        'fx_anchors': anchors,
        'hull_metallic': 0.56,
        'hull_roughness': 0.50,
        'emissive_strength': 1.85,
    }
