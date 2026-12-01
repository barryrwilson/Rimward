"""The Lane's End (th_lanes_end) — The Hush Hero Beacon (~50 u tall).

Lore:
  "The Shepherd's broadcast ends here, at a second beacon answering it across
   everything between. Someone built a lane to nowhere — or to this."

Sculptural signature:
  - Ghostly frost-rimed echo of Freehold relay architecture: weathered
    slate-brown steel bones encrusted in jagged crystalline rime-frost sheets.
  - Primary ~50 u ancient twin-mast relay tower rising from an octagonal
    buttressed base with twin commemorative plaque frames, stacked coreward
    parabolic dish array, and a rotating frosted lantern cage.
  - Crouched ~30 u secondary reply-mast offset ~11 u away aimed directly back
    coreward, linked by a frozen lower signal-conduit catenary truss.
  - Runtime FX anchors: RIMWARD_FX_ANCHOR_BEAM, RIMWARD_FX_ANCHOR_REPLY.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

from landmark_kit import (
    bloc, brot_y, brot_xyz, rng, weather_hex, weather_ladder, mix_hex,
    apply_box_uv, fx_anchor,
    box, prism, tapered_cyl, hex_prism, oct_prism, cyl_x, cyl_z,
    torus_arc, ring_tube, parabolic_dish, strut, truss_span, truss_tower,
    rib_collar, dome, crystal_shard,
)

PALETTE = {
    'base': '#4A4448',      # weathered slate-brown Freehold steel
    'panel': '#635D64',     # chilled gunmetal cladding
    'accent': '#92949E',    # cold tarnished cream / pewter trim
    'emissive': '#DFD0F8',  # pale lavender-white answering beacon glow
}

FROST_LIGHT = '#D4E4F4'
FROST_MID = '#B8CFE6'
FROST_DEEP = '#8FAEC9'
LAMP_SOFT = '#C8B6EE'


def _finish_bm(parts, name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0),
               color=None, role='hull', ao_grad=0.0, uv_scale=0.12,
               recalc_normals=True):
    if recalc_normals and len(bm.faces) > 0:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = bloc(loc)
    obj.rotation_euler = rot
    apply_box_uv(obj, scale=uv_scale)
    if len(obj.data.materials) == 0:
        obj.data.materials.append(mat)
    else:
        obj.data.materials[0] = mat
    obj['skin_role'] = role
    if color is not None:
        obj['part_col'] = color
    if ao_grad > 0.0:
        obj['ao_grad'] = float(ao_grad)
    parts.append(obj)
    return obj


def _rime_sheet(parts, name, loc, width, height, thickness, mat,
                color=FROST_MID, rot_euler=(0.0, 0.0, 0.0), seed=401, detail=3):
    """Jagged crystalline rime-frost sheet with beveled faceted edges."""
    rand = rng(seed)
    n_teeth = 5 if detail >= 3 else (4 if detail == 2 else 3)
    hw = float(width) * 0.5
    ht = max(0.05, float(thickness) * 0.5)
    h = float(height)

    # Build an irregular crystalline polygon in local XZ (Blender XY) extruded along Y (Blender Z -> wait:
    # build vertical blade in Blender XZ plane, thickness along Blender Y)
    pts_2d = [(-hw * 0.78, 0.0), (hw * 0.78, 0.0)]
    # Right rising serrated edge
    for i in range(1, n_teeth):
        t = i / float(n_teeth)
        x = hw * (0.95 - t * 0.45) * (0.85 + rand() * 0.35)
        z = h * t * (0.90 + rand() * 0.16)
        pts_2d.append((x, z))
    # Jagged apex spire
    pts_2d.append(((rand() - 0.5) * hw * 0.35, h * (1.0 + rand() * 0.12)))
    # Left descending serrated edge
    for i in range(n_teeth - 1, 0, -1):
        t = i / float(n_teeth)
        x = -hw * (0.92 - t * 0.48) * (0.82 + rand() * 0.36)
        z = h * t * (0.86 + rand() * 0.18)
        pts_2d.append((x, z))

    bm = bmesh.new()
    front = [bm.verts.new((px, -ht * (0.65 + 0.5 * (1.0 - pz / max(h, 0.1))), pz)) for (px, pz) in pts_2d]
    back = [bm.verts.new((px, ht * (0.65 + 0.5 * (1.0 - pz / max(h, 0.1))), pz)) for (px, pz) in pts_2d]
    # Spine ridge vertices for faceted ice look
    cx = sum(p[0] for p in pts_2d) / len(pts_2d)
    cz = h * 0.44
    apex_f = bm.verts.new((cx, -ht * 1.65, cz))
    apex_b = bm.verts.new((cx, ht * 1.65, cz))

    m = len(pts_2d)
    for i in range(m):
        i2 = (i + 1) % m
        bm.faces.new((front[i], front[i2], apex_f))
        bm.faces.new((back[i2], back[i], apex_b))
        bm.faces.new((front[i], back[i], back[i2], front[i2]))

    return _finish_bm(
        parts, name, bm, mat, loc=loc, rot=rot_euler,
        color=color, role='glaze', ao_grad=0.14, uv_scale=0.16,
    )


def _plaque_frame(hull, glaze, name, loc, yaw, mats, ladder, trim_col, detail):
    """Weathered Freehold commemorative plaque frame with dark recessed plate & frost crust."""
    bx, by, bz = loc
    rot = brot_y(yaw)
    # Backing plinth frame
    box(
        hull, f'{name}-frame', (bx, by, bz), (2.7, 1.85, 0.34), mats['hull'],
        color=trim_col, role='accent', bevel=0.06, segments=2 if detail >= 2 else 1,
        rot_euler=rot, ao_grad=0.18,
    )
    # Recessed dark ledger plate slightly offset outward along local +Z
    nx, nz = math.sin(yaw), math.cos(yaw)
    box(
        hull, f'{name}-plate', (bx + nx * 0.14, by, bz + nz * 0.14),
        (2.15, 1.32, 0.12), mats['hull'],
        color=ladder['recess'], role='recess', bevel=0.02, segments=1, rot_euler=rot,
    )
    if detail >= 2:
        # Three weathered inscription bars
        for li in range(3):
            ly = by + 0.34 - li * 0.34
            lw = 1.65 - li * 0.22
            box(
                hull, f'{name}-line{li}', (bx + nx * 0.21, ly, bz + nz * 0.21),
                (lw, 0.10, 0.06), mats['hull'],
                color=weather_hex(trim_col, 1), role='trim', bevel=0.01, segments=1,
                rot_euler=rot,
            )
        # Corner frost shelf clinging to top of plaque
        _rime_sheet(
            glaze, f'{name}-frost', (bx + nx * 0.18, by + 0.72, bz + nz * 0.18),
            1.45, 1.15, 0.16, mats['glaze'], color=FROST_LIGHT,
            rot_euler=brot_xyz(rx=0.22, ry=yaw, rz=-0.18), seed=701 + int(abs(yaw * 100)),
            detail=detail,
        )


def build(buckets, mats, detail):
    hull = buckets['hull']
    emissive = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    spin_hull = buckets['spin_hull']
    spin_emissive = buckets['spin_emissive']
    spin_glaze = buckets['spin_glaze']

    hull_mat = mats['hull']
    emit_mat = mats['emissive']
    glaze_mat = mats['glaze']
    field_mat = mats['field']

    base_col = PALETTE['base']
    panel_col = PALETTE['panel']
    trim_col = PALETTE['accent']
    emit_col = PALETTE['emissive']
    ladder = weather_ladder(base_col)
    rand = rng(44001)

    anchors = {}

    # =========================================================================
    # 1. PRIMARY ANCIENT TWIN-MAST TOWER (~50 u tall, centered at x=0, z=0)
    # =========================================================================

    # Stepped octagonal Freehold foundation plinths (y = 0..5.4)
    oct_prism(
        hull, 'le-base-tier0', (0.0, 1.1, 0.0), 6.5, 5.9, 2.2, hull_mat,
        color=ladder['recess'], role='recess', bevel=0.18, segments=2 if detail >= 2 else 1,
        ao_grad=0.28,
    )
    oct_prism(
        hull, 'le-base-tier1', (0.0, 3.0, 0.0), 5.4, 4.7, 1.9, hull_mat,
        color=base_col, role='hull', bevel=0.14, segments=2 if detail >= 2 else 1,
        ao_grad=0.22,
    )
    oct_prism(
        hull, 'le-base-cap', (0.0, 4.45, 0.0), 4.6, 4.2, 1.1, hull_mat,
        color=panel_col, role='panel', bevel=0.10, segments=2 if detail >= 2 else 1,
        ao_grad=0.15,
    )
    # Heavy octagonal anchor buttresses around the base
    n_but = 8 if detail >= 2 else 4
    for i in range(n_but):
        th = math.tau * (i / float(n_but)) + math.pi / 8.0
        c, s = math.cos(th), math.sin(th)
        box(
            hull, f'le-buttress-{i}', (c * 5.2, 2.4, s * 5.2),
            (1.9, 4.1, 0.85), hull_mat,
            color=ladder['worn'] if i % 2 == 0 else trim_col, role='armour',
            bevel=0.08, segments=2 if detail >= 3 else 1,
            rot_euler=brot_xyz(rx=0.0, ry=-th, rz=0.22), ao_grad=0.25,
        )
        if detail >= 2:
            # Grounded anchor footpad
            box(
                hull, f'le-foot-{i}', (c * 6.3, 0.42, s * 6.3),
                (1.4, 0.84, 1.15), hull_mat,
                color=ladder['recess'], role='recess', bevel=0.06, segments=1,
                rot_y=-th,
            )

    # Twin weathered commemorative plaque frames flanking the lower gallery
    _plaque_frame(hull, glaze, 'le-plaque-front', (0.0, 5.2, 4.45), 0.0, mats, ladder, trim_col, detail)
    _plaque_frame(hull, glaze, 'le-plaque-side', (-3.45, 5.2, -2.85), math.radians(-135.0), mats, ladder, trim_col, detail)

    # Lower relay machinery core & ribbed observation gallery (y = 5.0..11.6)
    oct_prism(
        hull, 'le-machinery-core', (0.0, 8.2, 0.0), 3.6, 3.25, 6.2, hull_mat,
        color=base_col, role='hull', bevel=0.10, segments=2 if detail >= 2 else 1,
        ao_grad=0.22,
    )
    if detail >= 2:
        for i in range(4):
            th = math.tau * (i / 4.0) + math.pi * 0.25
            box(
                hull, f'le-mach-rib-{i}', (math.cos(th) * 3.55, 8.2, math.sin(th) * 3.55),
                (0.75, 5.4, 0.55), hull_mat, color=trim_col, role='trim',
                bevel=0.05, segments=1, rot_y=-th,
            )
    rib_collar(
        hull, 'le-gallery-collar', (0.0, 11.4, 0.0), 4.1, 0.85, 0.72,
        12 if detail >= 3 else 8, hull_mat,
        color=panel_col, rib_color=trim_col, detail=detail,
    )

    # Twin soaring Freehold open-lattice masts (y = 11.4..41.2)
    mast_x = 1.75
    mast_bays = 10 if detail >= 3 else (7 if detail == 2 else 5)
    truss_tower(
        hull, 'le-mast-L', (-mast_x, 11.4, 0.0), 29.8, 1.95, 1.15, mast_bays,
        0.18, hull_mat, color=base_col, role='hull', detail=detail,
    )
    truss_tower(
        hull, 'le-mast-R', (mast_x, 11.4, 0.0), 29.8, 1.95, 1.15, mast_bays,
        0.18, hull_mat, color=panel_col, role='panel', detail=detail,
    )
    # Central vertical chilled waveguide conduit running between the twin masts
    tapered_cyl(
        hull, 'le-waveguide', (0.0, 26.2, -0.15), 0.44, 0.32, 30.2, hull_mat,
        sides=10 if detail >= 2 else 6, color=trim_col, role='accent', bevel=0.02,
    )

    # Horizontal cross-gantry decks tying the twin masts together
    deck_ys = [17.2, 23.6, 30.2, 36.8]
    for di, dy in enumerate(deck_ys):
        t = (dy - 11.4) / 29.8
        dw = 5.4 - t * 1.1
        dd = 2.6 - t * 0.5
        box(
            hull, f'le-deck-{di}', (0.0, dy, 0.0), (dw, 0.46, dd), hull_mat,
            color=trim_col if di % 2 == 0 else panel_col, role='trim',
            bevel=0.05, segments=2 if detail >= 3 else 1, ao_grad=0.16,
        )
        # Small cold amber/lavender warning marker lights on gantry ends
        if detail >= 2:
            for sx in (-1.0, 1.0):
                box(
                    emissive, f'le-deck-lamp-{di}-{int(sx > 0)}',
                    (sx * (dw * 0.5 + 0.08), dy, 0.0), (0.18, 0.24, 0.34),
                    emit_mat, color=LAMP_SOFT, role='emissive', bevel=0.02, segments=1,
                )

    # Stacked Coreward Parabolic Dish Array (3 grand dishes aimed toward -Z coreward)
    dish_specs = [
        # (name, y, z_off, radius, depth, tilt_x, yaw)
        ('le-dish-low', 20.6, -2.5, 5.4, 1.75, math.radians(-108.0), 0.0),
        ('le-dish-mid', 28.4, -2.3, 4.2, 1.40, math.radians(-104.0), math.radians(6.0)),
        ('le-dish-hi', 34.8, -2.0, 3.05, 1.05, math.radians(-98.0), math.radians(-5.0)),
    ]
    dish_r_segs = 22 if detail >= 3 else (14 if detail == 2 else 10)
    dish_rings = 6 if detail >= 3 else (4 if detail == 2 else 3)
    for dname, dy, dz, rad, dep, tx, tyaw in dish_specs:
        # Cantilever yoke arm anchoring dish back to the twin masts
        box(
            hull, f'{dname}-yoke', (0.0, dy, dz * 0.45),
            (1.15, 0.65, abs(dz) * 1.15), hull_mat,
            color=ladder['worn'], role='worn', bevel=0.05, segments=1,
        )
        parabolic_dish(
            hull, dname, (0.0, dy, dz), rad, dep, hull_mat,
            color=panel_col, trim_color=trim_col, role='panel',
            radial_segs=dish_r_segs, ring_steps=dish_rings,
            feed_horn=True, rot_euler=brot_xyz(rx=tx, ry=tyaw, rz=0.0),
            detail=detail,
        )
        # Glowing lavender feed-horn emitter tip in front of each dish
        focal_d = dep + rad * 0.58
        fx = math.sin(tyaw) * focal_d
        fy = dy + math.cos(tx) * focal_d
        fz = dz - math.sin(tx) * focal_d
        # Wait: dish opens along local +Y in landmark space. Under rx=-105 deg, local +Y maps to
        # y' = cos(tx), z' = sin(tx) in Three.js Y-up (actually rx rotates +Y toward +Z for +rx,
        # so for rx = -105 deg, local +Y points toward -Z and slightly -Y). Let's compute exact tip:
        rot_m = Euler(brot_xyz(rx=tx, ry=tyaw, rz=0.0), 'XYZ').to_matrix()
        tip_b = Vector(bloc((0.0, dy, dz))) + rot_m @ Vector((0.0, 0.0, focal_d))
        tip_lm = (tip_b.x, tip_b.z, -tip_b.y)
        prism(
            emissive, f'{dname}-tip', tip_lm, 0.24, 0.10, 0.55, 8, emit_mat,
            color=emit_col, role='emissive', rot_euler=brot_xyz(rx=tx, ry=tyaw, rz=0.0),
        )

    # =========================================================================
    # 2. UPPER LANTERN CROWN & ROTATING FROSTED LANTERN CAGE (y = 41.0..50.2)
    # =========================================================================
    oct_prism(
        hull, 'le-crown-deck', (0.0, 41.8, 0.0), 3.3, 3.65, 1.35, hull_mat,
        color=panel_col, role='panel', bevel=0.10, segments=2 if detail >= 2 else 1,
        ao_grad=0.15,
    )
    rib_collar(
        hull, 'le-crown-collar', (0.0, 42.65, 0.0), 3.65, 0.55, 0.45,
        8 if detail >= 2 else 6, hull_mat, color=trim_col, rib_color=FROST_MID,
        detail=detail,
    )
    # Fixed cap hood & needle spire above the lantern cage
    oct_prism(
        hull, 'le-lantern-hood', (0.0, 48.0, 0.0), 2.85, 1.35, 1.45, hull_mat,
        color=base_col, role='hull', bevel=0.08, segments=2 if detail >= 2 else 1,
    )
    tapered_cyl(
        hull, 'le-spire', (0.0, 49.6, 0.0), 0.34, 0.06, 2.2, hull_mat,
        sides=8, color=trim_col, role='accent', bevel=0.01,
    )
    # Four slender support stanchions bridging crown deck to lantern hood
    for i in range(4):
        th = math.tau * (i / 4.0) + math.pi * 0.25
        c, s = math.cos(th), math.sin(th)
        strut(
            hull, f'le-crown-post-{i}',
            (c * 2.95, 42.5, s * 2.95), (c * 2.45, 47.4, s * 2.45),
            0.22, hull_mat, color=trim_col, role='trim', sides=6,
        )

    # Rotating frosted lantern cage (spin_origin = (0.0, 45.2, 0.0))
    lantern_y = 45.2
    ring_tube(
        spin_hull, 'le-spin-ring-bot', (0.0, lantern_y - 1.65, 0.0),
        1.95, 0.38, 0.32, hull_mat, color=trim_col, role='accent',
        segs=18 if detail >= 2 else 10, bevel=0.04,
    )
    ring_tube(
        spin_hull, 'le-spin-ring-top', (0.0, lantern_y + 1.65, 0.0),
        1.80, 0.34, 0.28, hull_mat, color=trim_col, role='accent',
        segs=18 if detail >= 2 else 10, bevel=0.04,
    )
    n_fins = 6 if detail >= 2 else 4
    for i in range(n_fins):
        th = math.tau * (i / float(n_fins))
        c, s = math.cos(th), math.sin(th)
        box(
            spin_hull, f'le-spin-fin-{i}', (c * 2.05, lantern_y, s * 2.05),
            (0.24, 3.25, 0.56), hull_mat,
            color=panel_col if i % 2 == 0 else trim_col, role='trim',
            bevel=0.03, segments=1, rot_y=-th,
        )
        # Frosted crystal lens pane between ribs
        th_m = th + math.pi / float(n_fins)
        cm, sm = math.cos(th_m), math.sin(th_m)
        box(
            spin_glaze, f'le-spin-pane-{i}', (cm * 1.72, lantern_y, sm * 1.72),
            (0.14, 2.75, 1.35), glaze_mat,
            color=FROST_LIGHT if i % 2 == 0 else FROST_MID, role='glaze',
            bevel=0.02, segments=1, rot_y=-th_m,
        )
    # Rotating luminous lavender-white core crystal inside the lantern cage
    crystal_shard(
        spin_emissive, 'le-spin-core', (0.0, lantern_y, 0.0), 1.15, 3.1,
        emit_mat, sides=8 if detail >= 2 else 6, color=emit_col, role='emissive',
    )
    # Static subtle additive lens halo shell around lantern
    oct_prism(
        field, 'le-lantern-halo', (0.0, lantern_y, 0.0), 2.55, 2.55, 3.6,
        field_mat, color=emit_col, role='field', bevel=0.45, segments=1,
    )

    # =========================================================================
    # 3. CRYSTALLINE RIME-FROST ENCRUSTATIONS (glaze) ON PRIMARY TOWER
    # =========================================================================
    frost_specs = [
        # Base ice skirts & jagged windward sails
        ((-4.6, 1.4, 2.8), 3.6, 6.4, 0.42, (0.14, 0.55, -0.22), FROST_MID),
        ((4.4, 1.8, 3.2), 3.2, 5.6, 0.38, (-0.10, -0.68, 0.25), FROST_LIGHT),
        ((-3.8, 4.6, -3.4), 2.9, 5.2, 0.34, (0.18, 2.35, -0.15), FROST_DEEP),
        ((3.9, 10.6, 2.2), 2.8, 6.2, 0.32, (0.08, -0.45, 0.20), FROST_MID),
        # Mast & dish rime sails
        ((-2.9, 16.5, 1.2), 2.6, 7.8, 0.28, (0.12, 0.32, -0.26), FROST_LIGHT),
        ((2.8, 22.8, -1.8), 2.5, 6.8, 0.26, (-0.16, -2.55, 0.22), FROST_MID),
        ((-3.4, 27.6, -2.6), 2.7, 5.9, 0.24, (0.24, 1.15, -0.30), FROST_LIGHT),
        ((2.4, 34.4, 1.4), 2.2, 5.8, 0.22, (0.10, -0.75, 0.28), FROST_MID),
        ((-2.2, 39.8, 2.2), 2.4, 5.2, 0.22, (-0.15, 0.85, -0.24), FROST_LIGHT),
        ((2.3, 41.6, -1.6), 2.1, 4.6, 0.20, (0.18, -2.10, 0.22), FROST_DEEP),
    ]
    frost_count = len(frost_specs) if detail >= 3 else (6 if detail == 2 else 4)
    for fi in range(frost_count):
        floc, fw, fh, fthk, frot, fcol = frost_specs[fi]
        _rime_sheet(
            glaze, f'le-rime-{fi}', floc, fw, fh, fthk, glaze_mat,
            color=fcol, rot_euler=brot_xyz(*frot), seed=44100 + fi * 17, detail=detail,
        )
    # Extra crystal ice teeth erupting along the lower dish rim
    if detail >= 2:
        for ki in range(5):
            ang = -0.9 + ki * 0.45
            cx = math.sin(ang) * 4.8
            cy = 20.6 + math.cos(ang) * 4.8
            crystal_shard(
                glaze, f'le-dish-icicle-{ki}', (cx, cy, -3.2),
                0.38 + rand() * 0.22, 2.6 + rand() * 1.4, glaze_mat,
                sides=5, color=FROST_LIGHT if ki % 2 == 0 else FROST_MID,
                rot_euler=brot_xyz(rx=0.45, ry=ang * 0.5, rz=ang * 0.65),
            )

    # =========================================================================
    # 4. CROUCHED SECONDARY REPLY-MAST (~30 u tall, offset ~11.2 u away)
    # =========================================================================
    rx_off, rz_off = 11.2, -3.0
    # Crouched hexagonal anchor plinth + splayed tripod-quad legs
    hex_prism(
        hull, 'le-reply-base', (rx_off, 1.4, rz_off), 3.6, 2.9, 2.8, hull_mat,
        color=ladder['recess'], role='recess', bevel=0.12, segments=2 if detail >= 2 else 1,
        ao_grad=0.26,
    )
    hex_prism(
        hull, 'le-reply-plinth', (rx_off, 3.3, rz_off), 2.75, 2.25, 1.3, hull_mat,
        color=base_col, role='hull', bevel=0.08, segments=1,
    )
    for li in range(4):
        th = math.tau * (li / 4.0) + 0.4
        c, s = math.cos(th), math.sin(th)
        strut(
            hull, f'le-reply-leg-{li}',
            (rx_off + c * 4.2, 0.2, rz_off + s * 4.2),
            (rx_off + c * 1.6, 5.2, rz_off + s * 1.6),
            0.52, hull_mat, color=ladder['worn'], role='worn', sides=6,
        )

    # Tapered single reply lattice mast (y = 3.8..24.8)
    reply_bays = 7 if detail >= 3 else (5 if detail == 2 else 4)
    truss_tower(
        hull, 'le-reply-mast', (rx_off, 3.8, rz_off), 21.0, 2.15, 1.10, reply_bays,
        0.16, hull_mat, color=base_col, role='hull', detail=detail,
    )
    rib_collar(
        hull, 'le-reply-collar', (rx_off, 14.4, rz_off), 1.95, 0.45, 0.48,
        8 if detail >= 2 else 6, hull_mat, color=trim_col, rib_color=panel_col,
        detail=detail,
    )

    # Reply dish aimed directly back coreward (-Z, slightly canted upward)
    reply_dish_rot = brot_xyz(rx=math.radians(-82.0), ry=0.0, rz=0.0)
    box(
        hull, 'le-reply-yoke', (rx_off, 19.6, rz_off - 1.15),
        (0.85, 0.55, 2.2), hull_mat, color=ladder['worn'], role='worn',
        bevel=0.04, segments=1,
    )
    parabolic_dish(
        hull, 'le-reply-dish', (rx_off, 19.6, rz_off - 2.1), 3.85, 1.25, hull_mat,
        color=panel_col, trim_color=trim_col, role='panel',
        radial_segs=18 if detail >= 3 else (12 if detail == 2 else 8),
        ring_steps=5 if detail >= 3 else 3,
        feed_horn=True, rot_euler=reply_dish_rot, detail=detail,
    )
    # Reply lantern crown (y = 24.8..30.2)
    hex_prism(
        hull, 'le-reply-crown', (rx_off, 25.4, rz_off), 1.85, 2.05, 1.15, hull_mat,
        color=panel_col, role='panel', bevel=0.07, segments=1,
    )
    for k in range(3):
        th = math.tau * (k / 3.0) + 0.2
        c, s = math.cos(th), math.sin(th)
        strut(
            hull, f'le-reply-stanchion-{k}',
            (rx_off + c * 1.55, 26.0, rz_off + s * 1.55),
            (rx_off + c * 1.25, 29.0, rz_off + s * 1.25),
            0.16, hull_mat, color=trim_col, role='trim', sides=5,
        )
    hex_prism(
        hull, 'le-reply-cap', (rx_off, 29.5, rz_off), 1.55, 0.55, 0.95, hull_mat,
        color=base_col, role='hull', bevel=0.05, segments=1,
    )
    crystal_shard(
        emissive, 'le-reply-lamp', (rx_off, 27.5, rz_off), 0.78, 2.35, emit_mat,
        sides=6, color=LAMP_SOFT, role='emissive',
    )
    # Frost encrustations on the reply mast
    _rime_sheet(
        glaze, 'le-reply-rime-0', (rx_off + 1.8, 12.6, rz_off + 1.4),
        2.4, 6.2, 0.26, glaze_mat, color=FROST_MID,
        rot_euler=brot_xyz(rx=0.14, ry=-0.65, rz=0.22), seed=44201, detail=detail,
    )
    _rime_sheet(
        glaze, 'le-reply-rime-1', (rx_off - 1.6, 23.4, rz_off + 1.2),
        2.0, 4.8, 0.22, glaze_mat, color=FROST_LIGHT,
        rot_euler=brot_xyz(rx=-0.12, ry=0.85, rz=-0.24), seed=44202, detail=detail,
    )

    # Overhead frozen signal-conduit truss linking primary base terrace to reply-mast base
    truss_span(
        hull, 'le-link-truss', (3.6, 4.6, -0.9), (rx_off - 2.3, 3.6, rz_off + 0.6),
        0.95, 0.85, 5 if detail >= 2 else 3, 0.12, hull_mat,
        color=ladder['worn'], role='worn', detail=detail,
    )

    # =========================================================================
    # 5. FX ANCHORS & METADATA
    # =========================================================================
    fx_anchor(anchors, 'BEAM', (0.0, lantern_y, 0.0))
    fx_anchor(anchors, 'REPLY', (rx_off, 27.5, rz_off))

    return {
        'fx_anchors': anchors,
        'spin_origin': (0.0, lantern_y, 0.0),
        'spin_pivot': (0.0, lantern_y, 0.0),
        'spin_axis': 'y',
        'spin_speed': 0.28,
        'hull_metallic': 0.52,
        'hull_roughness': 0.64,
        'emissive_strength': 2.3,
    }
