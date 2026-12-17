"""Convergence (convergence) — Mystery Climax Site 1 Hero Anomaly (~52 u span).

Lore:
  Spatial alignment where the rim's breadcrumbs converge — Redmarch tally,
  First Wreck hull plate, and First Garden monolith all pointing cleanly into
  a suspended gilded-slate anomaly focus.

Sculptural signature:
  - Ceremonial diagonal heading line (~52 u span):
      1. Carved Redmarch-style iron-and-copper tally slab with a split slate tip.
      2. Floating curved torn hull-plate of pre-colonial First Wreck alloy with
         sheared jagged edges, internal keel ribs, and a violet crystal seam.
      3. Ancient tilted garden monolith with wakeglass root-shard & rune slit.
      4. Gilded sightline chevrons & gossamer sighting filaments pointing cleanly
         into the suspended, slowly spinning gilded-slate anomaly ring cradling
         a focused violet-white beacon heart.
  - Runtime FX anchor: RIMWARD_FX_ANCHOR_CORE.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

from landmark_kit import (
    bloc, brot_y, brot_xyz, rng, weather_hex, weather_ladder,
    apply_box_uv, fx_anchor,
    box, prism, oct_prism, carved_monolith, fractured_spur,
    torus_arc, ring_tube, strut, crystal_shard,
)

PALETTE = {
    'base': '#302E3C',      # deep slate
    'panel': '#3D384C',     # pre-colonial First Wreck alloy
    'accent': '#C2A064',    # gilded trim
    'emissive': '#C0A8FF',  # violet-white focus glow
}

IRON_COPPER = '#8C5840'
IRON_LIGHT = '#A66C50'
IRON_DARK = '#663D2C'
ALLOY_DARK = '#292536'
STONE_INLAY = '#5A566E'
GOLD_BRIGHT = '#DFC286'
FOCUS_WHITE = '#E4D8FF'
FOCUS_DEEP = '#9478EE'
WAKEGLASS = '#B8D4E8'


def _finish_bm(parts, name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0),
               color=None, role='hull', ao_grad=0.0, uv_scale=0.10):
    if len(bm.faces) > 0:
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


def _torn_wreck_plate(hull, emissive, name, loc, rot_euler, mats, detail):
    """Curved, jaggedly torn pre-colonial First Wreck alloy hull plate with internal ribs & crystal seam."""
    rand = rng(44602)
    u_n = 12 if detail >= 3 else (8 if detail == 2 else 6)
    v_n = 7 if detail >= 3 else (5 if detail == 2 else 3)
    length = 11.4
    width = 6.2
    curve_r = 9.5
    thick = 0.48

    # Deterministic jagged tear modulation along outer perimeter
    def _edge_jitter(iu, iv):
        s = ((iu * 73 + iv * 137) % 19) / 19.0 - 0.5
        if iu in (0, u_n) or iv in (0, v_n):
            return s * 1.15
        return 0.0

    bm = bmesh.new()
    top_grid = []
    bot_grid = []
    for iu in range(u_n + 1):
        u = iu / float(u_n) - 0.5
        row_t = []
        row_b = []
        for iv in range(v_n + 1):
            v = iv / float(v_n) - 0.5
            jx = _edge_jitter(iu, iv) * 0.72
            jy = _edge_jitter(iv + 3, iu + 5) * 0.65
            # Slight asymmetrical taper as if sheared off a larger keel
            taper_w = 1.0 - 0.22 * (u + 0.5)
            lx = u * length + jx
            ang = (v * taper_w * width + jy) / curve_r
            ly = math.sin(ang) * curve_r
            lz_base = (math.cos(ang) - 1.0) * curve_r
            # Map local (lx, ly, lz_base) into Blender coords: x=lx, y=ly, z=lz_base
            nx = 0.0
            ny = math.sin(ang)
            nz = math.cos(ang)
            row_t.append(bm.verts.new((lx + nx * thick * 0.5, ly + ny * thick * 0.5, lz_base + nz * thick * 0.5)))
            row_b.append(bm.verts.new((lx - nx * thick * 0.5, ly - ny * thick * 0.5, lz_base - nz * thick * 0.5)))
        top_grid.append(row_t)
        bot_grid.append(row_b)

    # Top and bottom curved armor skins
    for iu in range(u_n):
        for iv in range(v_n):
            bm.faces.new((top_grid[iu][iv], top_grid[iu + 1][iv], top_grid[iu + 1][iv + 1], top_grid[iu][iv + 1]))
            bm.faces.new((bot_grid[iu][iv], bot_grid[iu][iv + 1], bot_grid[iu + 1][iv + 1], bot_grid[iu + 1][iv]))

    # Stitch all 4 torn perimeter walls
    for iu in range(u_n):
        bm.faces.new((top_grid[iu][0], bot_grid[iu][0], bot_grid[iu + 1][0], top_grid[iu + 1][0]))
        bm.faces.new((top_grid[iu][v_n], top_grid[iu + 1][v_n], bot_grid[iu + 1][v_n], bot_grid[iu][v_n]))
    for iv in range(v_n):
        bm.faces.new((top_grid[0][iv], top_grid[0][iv + 1], bot_grid[0][iv + 1], bot_grid[0][iv]))
        bm.faces.new((top_grid[u_n][iv], bot_grid[u_n][iv], bot_grid[u_n][iv + 1], top_grid[u_n][iv + 1]))

    _finish_bm(
        hull, f'{name}-skin', bm, mats['hull'], loc=loc, rot=rot_euler,
        color=PALETTE['panel'], role='panel', ao_grad=0.22, uv_scale=0.12,
    )

    # Exposed structural keel ribs along the concave underside + violet hairline crystal seam
    rot_m = Euler(rot_euler, 'XYZ').to_matrix()
    orig_b = Vector(bloc(loc))

    def _to_lm(local_b):
        p = orig_b + rot_m @ Vector(local_b)
        return (p.x, p.z, -p.y)

    n_ribs = 5 if detail >= 2 else 3
    for ri in range(n_ribs):
        u = (ri / float(max(1, n_ribs - 1)) - 0.5) * 0.78
        rx = u * length
        box(
            hull, f'{name}-rib-{ri}', _to_lm((rx, 0.0, -0.58)),
            (0.42, 0.72, 4.9 - ri * 0.25), mats['hull'],
            color=ALLOY_DARK if ri % 2 == 0 else PALETTE['accent'], role='worn',
            bevel=0.05, segments=1, rot_euler=rot_euler,
        )

    # Glowing violet-white crystalline hairline seam tracing the fracture spine
    n_seam = 7 if detail >= 2 else 4
    for si in range(n_seam):
        u = (si / float(max(1, n_seam - 1)) - 0.5) * 0.86
        sx = u * length
        sy = math.sin(u * 4.2) * 0.48
        box(
            emissive, f'{name}-seam-{si}', _to_lm((sx, sy, 0.32)),
            (1.35, 0.14, 0.16), mats['emissive'],
            color=PALETTE['emissive'] if si % 2 == 0 else FOCUS_WHITE,
            role='emissive', bevel=0.01, segments=1, rot_euler=rot_euler,
        )

    # Small sheared alloy splinters drifting beside the torn plate
    if detail >= 2:
        for di in range(4):
            dx = (rand() - 0.5) * 9.5
            dy = (rand() - 0.5) * 5.2
            dz = -1.8 + (rand() - 0.5) * 3.0
            box(
                hull, f'{name}-debris-{di}', _to_lm((dx, dy, dz)),
                (1.1 + rand() * 0.9, 0.22, 0.7 + rand() * 0.6), mats['hull'],
                color=ALLOY_DARK if di % 2 == 0 else PALETTE['panel'], role='panel',
                bevel=0.03, segments=1,
                rot_euler=brot_xyz(rand() * 2.0, rand() * 3.1, rand() * 2.0),
            )


def _gilded_bracket_arc(parts, name, center_lm, radius, start_ang, end_ang,
                        radial_w, depth_h, mat, color, role, rot_euler, segs):
    """Beveled architectural astrolabe bracket arc in landmark XY plane (rotated by rot_euler)."""
    bm = bmesh.new()
    rings = []
    for i in range(segs + 1):
        t = i / float(segs)
        th = start_ang + (end_ang - start_ang) * t
        s = 0.25 + 0.75 * (math.sin(t * math.pi) ** 0.55)
        hw = radial_w * 0.5 * s
        hh = depth_h * 0.5 * s
        ch = min(hw, hh) * 0.35
        prof = [
            (-hw + ch, -hh), (hw - ch, -hh),
            (hw, -hh + ch), (hw, hh - ch),
            (hw - ch, hh), (-hw + ch, hh),
            (-hw, hh - ch), (-hw, -hh + ch),
        ]
        c, sn = math.cos(th), math.sin(th)
        rings.append([
            bm.verts.new(((radius + dr) * c, -dz, (radius + dr) * sn))
            for (dr, dz) in prof
        ])
    m = len(rings[0])
    for i in range(segs):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _finish_bm(
        parts, name, bm, mat, loc=center_lm, rot=rot_euler,
        color=color, role=role, ao_grad=0.14, uv_scale=0.10,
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

    slate_col = PALETTE['base']
    alloy_col = PALETTE['panel']
    gold_col = PALETTE['accent']
    emit_col = PALETTE['emissive']
    slate_ladder = weather_ladder(slate_col)

    anchors = {}

    # Ceremonial heading line vector in landmark XZ: pointing along (+0.866, -0.500) -> yaw = +60 deg from +Z
    # Wait: in Three.js Y-up, heading dir H = (0.866, 0, -0.500) has atan2(hx, hz) = atan2(0.866, -0.500) = 120 deg
    hx, hz = 0.8660254, -0.5
    heading_yaw = math.atan2(hx, hz)  # +120 deg (faces along (+0.866, 0, -0.5))

    # Key stations along the ~52 u diagonal alignment:
    tally_loc = (-18.5, 0.0, 10.7)
    plate_loc = (-5.8, 6.4, 3.35)
    garden_loc = (4.6, 1.8, -2.65)
    core_loc = (17.5, 11.2, -10.1)

    # =========================================================================
    # 1. BREADCRUMB 1 — CARVED REDMARCH IRON-AND-COPPER TALLY SLAB (~16 u tall)
    # =========================================================================
    tx, ty, tz = tally_loc
    # Tall iron-copper Redmarch ledger slab leaning gently forward along heading line
    tally_rot = (Euler(brot_y(heading_yaw), 'XYZ').to_matrix() @ Euler((0.08, 0.0, 0.0), 'XYZ').to_matrix()).to_euler('XYZ')
    tally_m = Euler(tally_rot, 'XYZ').to_matrix()
    tally_orig_b = Vector(bloc((tx, ty + 2.3, tz)))

    def _tally_lm(local_b):
        p = tally_orig_b + tally_m @ Vector(local_b)
        return (p.x, p.z, -p.y)

    # Miniature echo of the two exposed Tithe Stone fractures.
    for i, x in enumerate((-1.0, 1.0)):
        fractured_spur(hull, f'conv-tally-split-{i}', _tally_lm((x, 0, .25)),
                       2.34, 1.87, 5.7 if i == 0 else 3.6, hull_mat,
                       slate_col if i == 0 else IRON_DARK, 44620 + i, rot_euler=tally_rot)
    box(hull, 'conv-tally-clamp', _tally_lm((0, 0, .2)), (4.48, .54, 2.08),
        hull_mat, color=gold_col, bevel=.06, segments=1, rot_euler=tally_rot)
    box(
        hull, 'conv-tally-slab', _tally_lm((0.0, 0.0, 6.4)),
        (4.1, 13.0, 1.75), hull_mat, color=IRON_COPPER, role='hull',
        bevel=0.12, segments=2 if detail >= 2 else 1, rot_euler=tally_rot, ao_grad=0.22,
    )
    # Gilded copper cornice cap & framing side rails
    box(
        hull, 'conv-tally-cap', _tally_lm((0.0, 0.0, 13.15)),
        (4.45, 0.65, 2.05), hull_mat, color=gold_col, role='accent',
        bevel=0.06, segments=1, rot_euler=tally_rot,
    )
    for sx in (-1.0, 1.0):
        box(
            hull, f'conv-tally-rail-{int(sx > 0)}', _tally_lm((sx * 2.05, 0.0, 6.4)),
            (0.32, 12.6, 1.92), hull_mat, color=IRON_DARK, role='worn',
            bevel=0.04, segments=1, rot_euler=tally_rot,
        )
    # Recessed double-column tally ledger plates & gilded horizontal count marks
    n_rows = 7 if detail >= 3 else (5 if detail == 2 else 3)
    for col_i in range(2):
        cx_l = -0.92 + col_i * 1.84
        for r in range(n_rows):
            cz_l = 2.0 + r * (9.2 / float(max(1, n_rows - 1)))
            # Front (+Z local = -Y Blender) and back recessed tally plaques
            box(
                hull, f'conv-tally-cell-{col_i}-{r}', _tally_lm((cx_l, -0.92, cz_l)),
                (1.42, 0.82, 0.14), hull_mat, color=slate_ladder['recess'], role='recess',
                bevel=0.02, segments=1, rot_euler=tally_rot,
            )
            box(
                hull, f'conv-tally-mark-{col_i}-{r}', _tally_lm((cx_l, -1.01, cz_l)),
                (1.08, 0.16, 0.08), hull_mat,
                color=gold_col if (r + col_i) % 2 == 0 else IRON_LIGHT, role='accent',
                bevel=0.01, segments=1, rot_euler=tally_rot,
            )
    # Subtle glowing convergence index bar at the top tally row
    box(
        emissive, 'conv-tally-glow', _tally_lm((0.0, -1.02, 11.9)),
        (2.8, 0.18, 0.12), emit_mat, color=emit_col, role='emissive',
        bevel=0.01, segments=1, rot_euler=tally_rot,
    )

    # =========================================================================
    # 2. BREADCRUMB 2 — FLOATING CURVED TORN HULL-PLATE OF FIRST WRECK ALLOY
    # =========================================================================
    plate_rot = brot_xyz(rx=math.radians(24.0), ry=heading_yaw - math.pi * 0.5 + 0.18, rz=math.radians(16.0))
    _torn_wreck_plate(hull, emissive, 'conv-wreck-plate', plate_loc, plate_rot, mats, detail)

    # =========================================================================
    # 3. BREADCRUMB 3 — ANCIENT TILTED GARDEN MONOLITH (~15 u tall)
    # =========================================================================
    gx, gy, gz = garden_loc
    # Ceremonial tilt leaning cleanly toward the suspended focus ring
    garden_rot = (Euler(brot_y(heading_yaw), 'XYZ').to_matrix() @ Euler((0.24, 0.0, -0.06), 'XYZ').to_matrix()).to_euler('XYZ')
    carved_monolith(
        hull, 'conv-garden-monolith', (gx, gy, gz), 3.1, 14.8, 2.25, hull_mat,
        color=slate_col, relief_color=STONE_INLAY, role='hull',
        taper=0.64, bands=3 if detail >= 2 else 2, chisel=0.14, seed=44603,
        rot_euler=garden_rot, detail=detail,
    )
    # Leading-face pale inlay + luminous rune slit + clinging wakeglass root-shard
    gm = Euler(garden_rot, 'XYZ').to_matrix()
    g_orig_b = Vector(bloc((gx, gy, gz)))

    def _garden_lm(local_b):
        p = g_orig_b + gm @ Vector(local_b)
        return (p.x, p.z, -p.y)

    fractured_spur(hull, 'conv-garden-root', _garden_lm((0, 0, .2)),
                   3.45, 2.64, 4.8, hull_mat, slate_col, 44625, rot_euler=garden_rot)
    box(
        emissive, 'conv-garden-rune', _garden_lm((0.0, -1.08, 7.6)),
        (0.22, 8.8, 0.16), emit_mat, color=emit_col, role='emissive',
        bevel=0.02, segments=1, rot_euler=garden_rot,
    )
    crystal_shard(
        glaze, 'conv-garden-shard-a', _garden_lm((1.45, -0.65, 2.8)),
        0.62, 4.6, glaze_mat, sides=6, color=WAKEGLASS, role='glaze',
        rot_euler=(gm @ Euler((0.35, 0.2, -0.25), 'XYZ').to_matrix()).to_euler('XYZ'),
    )
    if detail >= 2:
        crystal_shard(
            glaze, 'conv-garden-shard-b', _garden_lm((-1.25, 0.55, 2.2)),
            0.48, 3.4, glaze_mat, sides=5, color=FOCUS_WHITE, role='glaze',
            rot_euler=(gm @ Euler((-0.25, -0.3, 0.28), 'XYZ').to_matrix()).to_euler('XYZ'),
        )

    # =========================================================================
    # 4. CEREMONIAL ALIGNMENT SIGHT-CHEVRONS & GOSSAMER HEADING FILAMENTS
    # =========================================================================
    chev_pts = [
        (-12.4, 4.4, 7.15),
        (-0.6, 7.2, 0.35),
        (10.2, 9.5, -5.90),
    ]
    for ci, cp in enumerate(chev_pts):
        # Twin angled gilded pointer blades framing the heading vector
        for side in (-1.0, 1.0):
            # Offset perpendicular to heading vector in XZ: (-hz, hx) = (0.5, 0.866)
            px = cp[0] + side * (-hz) * 1.45
            pz = cp[2] + side * hx * 1.45
            box(
                hull, f'conv-chev-{ci}-{int(side > 0)}', (px, cp[1], pz),
                (0.24, 0.36, 2.4), hull_mat, color=gold_col, role='accent',
                bevel=0.03, segments=1,
                rot_y=heading_yaw - side * 0.32,
            )
    # Whisper-thin additive alignment sightline threading breadcrumbs into the focus heart
    strut(
        field, 'conv-sightline-0', (tx, ty + 8.6, tz), plate_loc,
        0.13, field_mat, color=FOCUS_DEEP, role='field', sides=4,
    )
    strut(
        field, 'conv-sightline-1', plate_loc, (gx, gy + 8.0, gz),
        0.14, field_mat, color=emit_col, role='field', sides=4,
    )
    strut(
        field, 'conv-sightline-2', (gx, gy + 8.0, gz), core_loc,
        0.16, field_mat, color=FOCUS_WHITE, role='field', sides=4,
    )

    # =========================================================================
    # 5. FOCAL CLIMAX — SUSPENDED GILDED-SLATE ANOMALY RING & BEACON HEART
    # =========================================================================
    # Align the focal ring face perpendicular to the heading line so breadcrumbs point straight through it!
    ring_face_rot = brot_y(heading_yaw)
    arc_segs = 28 if detail >= 3 else (18 if detail == 2 else 12)

    # Two static poised outer gilded-slate astrolabe cradle arcs framing the spinning ring
    _gilded_bracket_arc(
        hull, 'conv-cradle-top', core_loc, 10.6, math.radians(22.0), math.radians(158.0),
        1.45, 1.25, hull_mat, slate_col, 'hull', ring_face_rot, arc_segs,
    )
    _gilded_bracket_arc(
        hull, 'conv-cradle-bot', core_loc, 10.6, math.radians(202.0), math.radians(338.0),
        1.45, 1.25, hull_mat, slate_col, 'hull', ring_face_rot, arc_segs,
    )
    _gilded_bracket_arc(
        hull, 'conv-cradle-gold-top', core_loc, 11.45, math.radians(36.0), math.radians(144.0),
        0.38, 0.55, hull_mat, gold_col, 'accent', ring_face_rot, max(10, arc_segs // 2),
    )
    _gilded_bracket_arc(
        hull, 'conv-cradle-gold-bot', core_loc, 11.45, math.radians(216.0), math.radians(324.0),
        0.38, 0.55, hull_mat, gold_col, 'accent', ring_face_rot, max(10, arc_segs // 2),
    )

    # Slowly spinning gilded-slate anomaly ring (spin_origin = core_loc)
    ring_segs = 36 if detail >= 3 else (24 if detail == 2 else 14)
    # Main beveled deep-slate anomaly ring (canted subtly relative to heading)
    spin_tilt_a = (Euler(ring_face_rot, 'XYZ').to_matrix() @ Euler((math.pi * 0.5, 0.0, 0.0), 'XYZ').to_matrix()).to_euler('XYZ')
    ring_tube(
        spin_hull, 'conv-spin-ring-outer', core_loc, 8.6, 1.15, 0.92, hull_mat,
        color=slate_col, role='hull', segs=ring_segs, bevel=0.14, rot_euler=spin_tilt_a,
    )
    # Gilded outer bezel rail around the spinning ring
    torus_arc(
        spin_hull, 'conv-spin-ring-gold', core_loc, 9.25, 0.22, hull_mat,
        arc_rad=math.tau, major_segs=ring_segs, minor_segs=6,
        color=GOLD_BRIGHT, role='accent', rot_euler=spin_tilt_a,
    )
    # Inner counter-canted gilded gimbal band
    spin_tilt_b = (Euler(ring_face_rot, 'XYZ').to_matrix() @ Euler((math.pi * 0.5 + 0.42, 0.35, 0.0), 'XYZ').to_matrix()).to_euler('XYZ')
    ring_tube(
        spin_hull, 'conv-spin-gimbal', core_loc, 6.4, 0.58, 0.48, hull_mat,
        color=gold_col, role='accent', segs=max(14, ring_segs - 6), bevel=0.08,
        rot_euler=spin_tilt_b,
    )
    # Ceremonial gilded chevrons + violet rune nodes + crystal sighting lenses on spinning ring
    n_nodes = 8 if detail >= 2 else 4
    sm_a = Euler(spin_tilt_a, 'XYZ').to_matrix()
    core_b = Vector(bloc(core_loc))
    for ni in range(n_nodes):
        th = math.tau * (ni / float(n_nodes))
        # Position on ring (local XY in Blender = ring plane)
        p_b = core_b + sm_a @ Vector((8.6 * math.cos(th), 8.6 * math.sin(th), 0.0))
        p_lm = (p_b.x, p_b.z, -p_b.y)
        r_n = (sm_a @ Matrix.Rotation(th, 3, 'Z')).to_euler('XYZ')
        box(
            spin_hull, f'conv-spin-lug-{ni}', p_lm, (1.55, 1.18, 0.52), hull_mat,
            color=gold_col if ni % 2 == 0 else alloy_col, role='accent',
            bevel=0.05, segments=1, rot_euler=r_n,
        )
        # Recessed violet-white rune emitter on inner rim of each lug
        pe_b = core_b + sm_a @ Vector((7.85 * math.cos(th), 7.85 * math.sin(th), 0.0))
        pe_lm = (pe_b.x, pe_b.z, -pe_b.y)
        box(
            spin_emissive, f'conv-spin-rune-{ni}', pe_lm, (0.34, 0.42, 0.34), emit_mat,
            color=FOCUS_WHITE if ni % 2 == 0 else emit_col, role='emissive',
            bevel=0.02, segments=1, rot_euler=r_n,
        )
        if ni % 2 == 0:
            # Four inward-pointing crystal sighting prisms (spin_glaze)
            pg_b = core_b + sm_a @ Vector((6.95 * math.cos(th), 6.95 * math.sin(th), 0.0))
            pg_lm = (pg_b.x, pg_b.z, -pg_b.y)
            r_g = (sm_a @ Matrix.Rotation(th + math.pi * 0.5, 3, 'Z') @ Matrix.Rotation(math.pi * 0.5, 3, 'X')).to_euler('XYZ')
            crystal_shard(
                spin_glaze, f'conv-spin-lens-{ni}', pg_lm, 0.36, 1.55, glaze_mat,
                sides=5, color=WAKEGLASS, role='glaze', rot_euler=r_g,
            )

    # Focused violet-white beacon heart suspended at center of the anomaly ring
    crystal_shard(
        emissive, 'conv-heart-core', core_loc, 1.95, 5.2, emit_mat,
        sides=8 if detail >= 2 else 6, color=FOCUS_WHITE, role='emissive',
    )
    crystal_shard(
        glaze, 'conv-heart-shell', core_loc, 2.85, 6.8, glaze_mat,
        sides=8 if detail >= 2 else 6, color=emit_col, role='glaze',
        rot_y=math.pi / 8.0,
    )
    # Additive diamond-ring lensing flare shells cradling the focused heart (field)
    torus_arc(
        field, 'conv-heart-field-a', core_loc, 4.6, 0.22, field_mat,
        arc_rad=math.tau, major_segs=ring_segs, minor_segs=6,
        color=emit_col, role='field', rot_euler=spin_tilt_a,
    )
    torus_arc(
        field, 'conv-heart-field-b', core_loc, 3.4, 0.16, field_mat,
        arc_rad=math.tau, major_segs=max(12, ring_segs - 6), minor_segs=5,
        color=FOCUS_WHITE, role='field',
        rot_euler=brot_xyz(rx=0.45, ry=heading_yaw, rz=0.55),
    )

    # =========================================================================
    # 6. FX ANCHOR & METADATA
    # =========================================================================
    fx_anchor(anchors, 'CORE', core_loc)

    return {
        'fx_anchors': anchors,
        'spin_origin': core_loc,
        'spin_pivot': core_loc,
        'spin_axis': 'z',
        'spin_speed': 0.22,
        'hull_metallic': 0.45,
        'hull_roughness': 0.48,
        'emissive_strength': 2.4,
    }
