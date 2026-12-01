"""The Choir Stones (vg_choir_stones) — The Verge Hero Monument (~48 u tall).

Lore:
  "When your ship sings, the stones answer — a half-beat late, in a chord with
   more notes than there are stones."

Sculptural signature:
  - Dramatic ~36 u ring of 8 tall, slender, varied-height (~26–48 u) tapered
    monolithic standing stones gently leaning inward like giant tuning forks.
  - Each stone is sculpted with vertical concave acoustic flute grooves, beveled
    dorsal ridges, a bifurcated tuning-fork cleft crown, crystal glaze tuning
    ribs, and fine recessed harmonic light-channels (cyan-violet emissive).
  - Fractured dark abyssal slate plinth rings and a sunken concentric
    acoustic amphitheater basin at center.
  - Runtime FX anchors: RIMWARD_FX_ANCHOR_CHORD_0..4 for floating harmonic halos.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

from landmark_kit import (
    bloc, brot_y, brot_xyz, rng, weather_hex, weather_ladder,
    apply_box_uv, fx_anchor,
    box, prism, hex_prism, oct_prism, torus_arc, crystal_shard,
)

PALETTE = {
    'base': '#2B2A36',      # deep abyssal slate
    'panel': '#4C4860',     # silvery-violet weathered basalt
    'accent': '#767294',    # pale silver-slate acoustic trim
    'emissive': '#9EB8FF',  # eerie resonant harmonic cyan-blue
}

CHORD_CYAN = '#9EB8FF'
CHORD_VIOLET = '#C4A2FF'
CHORD_ICE = '#D8E2FF'
GLAZE_CRYSTAL = '#A6B4F4'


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


def _fluted_tuning_stone(hull, emissive, glaze, name, loc, width, height, depth,
                         rot_euler, mats, base_col, panel_col, trim_col,
                         glow_col, seed, detail):
    """Tall slender fluted monolith splitting into a twin-tine tuning-fork crown.

    Built in local Blender Z-up (base at z=0, crown at z=height; inward face at -Y).
    """
    rand = rng(seed)
    w = float(width)
    h = float(height)
    d = float(depth)

    split_frac = 0.66  # Fork cleft begins at 66% of stone height
    split_z = h * split_frac

    # 1. Lower fluted monolithic shaft (z = 0 .. split_z)
    # 16-vertex fluted rectangular-chamfered profile with deep acoustic grooves on front/back faces
    if detail >= 2:
        prof = [
            (-0.50, -0.32), (-0.34, -0.50), (-0.18, -0.50), (-0.12, -0.34),
            (0.12, -0.34), (0.18, -0.50), (0.34, -0.50), (0.50, -0.32),
            (0.50, 0.32), (0.34, 0.50), (0.16, 0.50), (0.10, 0.38),
            (-0.10, 0.38), (-0.16, 0.50), (-0.34, 0.50), (-0.50, 0.32),
        ]
    else:
        prof = [
            (-0.50, -0.34), (-0.28, -0.50), (0.0, -0.34), (0.28, -0.50),
            (0.50, -0.34), (0.50, 0.34), (0.28, 0.50), (-0.28, 0.50),
            (-0.50, 0.34),
        ]

    tiers = 8 if detail >= 3 else (5 if detail == 2 else 3)
    bm = bmesh.new()
    rings = []
    for ti in range(tiers + 1):
        t = ti / float(tiers)
        z = split_z * t
        # Gentle waist taper then slight acoustic shoulder flare at fork throat
        s_w = 1.0 - 0.24 * t + 0.06 * math.sin(t * math.pi)
        s_d = 1.0 - 0.28 * t
        ring = []
        for (px, py) in prof:
            jit = (rand() - 0.5) * 0.045 * (0.3 if ti in (0, tiers) else 1.0)
            ring.append(bm.verts.new((px * w * s_w * (1.0 + jit), py * d * s_d * (1.0 + jit), z)))
        rings.append(ring)

    m = len(prof)
    for ti in range(tiers):
        r0, r1 = rings[ti], rings[ti + 1]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    _finish_bm(
        hull, f'{name}-shaft', bm, mats['hull'], loc=loc, rot=rot_euler,
        color=base_col, role='hull', ao_grad=0.28, uv_scale=0.08,
    )

    # 2. Bifurcated Tuning-Fork Twin Tines (z = split_z * 0.96 .. height)
    tine_tiers = 6 if detail >= 3 else (4 if detail == 2 else 2)
    tine_prof = [
        (-0.5, -0.36), (-0.26, -0.5), (0.26, -0.5), (0.5, -0.36),
        (0.5, 0.36), (0.26, 0.5), (-0.26, 0.5), (-0.5, 0.36),
    ]
    for side in (-1.0, 1.0):
        bm_t = bmesh.new()
        t_rings = []
        # Asymmetric slight height variation between the two tuning tines
        tine_top = h * (1.0 if side < 0 else 0.94)
        tine_base = split_z * 0.94
        tw_base = w * 0.30
        td_base = d * 0.72
        for ti in range(tine_tiers + 1):
            u = ti / float(tine_tiers)
            z = tine_base + (tine_top - tine_base) * u
            # Gently parallel with subtle outer bevel taper to a chiseled acoustic tip
            xc = side * (w * 0.25 + w * 0.04 * u)
            sx = tw_base * (1.0 - 0.58 * (u ** 1.15))
            sy = td_base * (1.0 - 0.52 * (u ** 1.15))
            t_rings.append([
                bm_t.verts.new((xc + px * sx, py * sy, z))
                for (px, py) in tine_prof
            ])
        mt = len(tine_prof)
        for ti in range(tine_tiers):
            r0, r1 = t_rings[ti], t_rings[ti + 1]
            for j in range(mt):
                j2 = (j + 1) % mt
                bm_t.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
        # Sharp chiseled tine apex cap
        apex_z = tine_top + w * 0.28
        apex_v = bm_t.verts.new((side * (w * 0.29), 0.0, apex_z))
        top_r = t_rings[-1]
        for j in range(mt):
            j2 = (j + 1) % mt
            bm_t.faces.new((top_r[j], top_r[j2], apex_v))
        bm_t.faces.new(list(reversed(t_rings[0])))

        _finish_bm(
            hull, f'{name}-tine-{int(side > 0)}', bm_t, mats['hull'],
            loc=loc, rot=rot_euler,
            color=panel_col if side < 0 else base_col, role='panel',
            ao_grad=0.22, uv_scale=0.10,
        )

    # 3. Carved Acoustic Collar Bands & Recessed Harmonic Light-Channels
    rot_m = Euler(rot_euler, 'XYZ').to_matrix()
    origin_b = Vector(bloc(loc))

    def _to_lm(local_b):
        p = origin_b + rot_m @ Vector(local_b)
        return (p.x, p.z, -p.y)

    # Horizontal weathered silvery-violet acoustic collars below the fork
    if detail >= 2:
        for ci, frac in enumerate((0.24, 0.46, 0.64)):
            cz = h * frac
            sc = 1.0 - 0.22 * frac
            box(
                hull, f'{name}-collar-{ci}', _to_lm((0.0, 0.0, cz)),
                (w * sc * 1.08, 0.52, d * sc * 1.06), mats['hull'],
                color=trim_col if ci == 2 else panel_col, role='trim',
                bevel=0.06, segments=1, rot_euler=rot_euler,
            )

    # Recessed vertical harmonic light-channel embedded inside the inward front acoustic flute
    channel_h = split_z * 0.84
    box(
        emissive, f'{name}-ch-inward',
        _to_lm((0.0, -d * 0.33, split_z * 0.50)),
        (0.22, channel_h, 0.16), mats['emissive'],
        color=glow_col, role='emissive', bevel=0.02, segments=1, rot_euler=rot_euler,
    )
    # Twin inner-throat harmonic glow slits lining the inside walls of the tuning-fork cleft
    cleft_h = (h - split_z) * 0.80
    cleft_z = split_z + cleft_h * 0.52
    for side in (-1.0, 1.0):
        box(
            emissive, f'{name}-cleft-glow-{int(side > 0)}',
            _to_lm((side * w * 0.13, 0.0, cleft_z)),
            (0.12, cleft_h, 0.22), mats['emissive'],
            color=CHORD_ICE if side < 0 else glow_col, role='emissive',
            bevel=0.01, segments=1, rot_euler=rot_euler,
        )

    # Slender crystal-glaze acoustic tuning spine hovering inside the tuning-fork cleft
    if detail >= 2:
        crystal_shard(
            glaze, f'{name}-tuning-crystal',
            _to_lm((0.0, 0.0, split_z + (h - split_z) * 0.44)),
            w * 0.11, (h - split_z) * 0.62, mats['glaze'],
            sides=6, color=GLAZE_CRYSTAL, role='glaze', rot_euler=rot_euler,
        )


def build(buckets, mats, detail):
    hull = buckets['hull']
    emissive = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']

    hull_mat = mats['hull']
    emit_mat = mats['emissive']
    glaze_mat = mats['glaze']
    field_mat = mats['field']

    base_col = PALETTE['base']
    panel_col = PALETTE['panel']
    trim_col = PALETTE['accent']
    ladder = weather_ladder(base_col)
    rand = rng(44004)

    anchors = {}

    # =========================================================================
    # 1. FRACTURED DARK PLINTH RINGS & CENTRAL ACOUSTIC AMPHITHEATER (~36 u)
    # =========================================================================
    ring_r = 17.6

    # 16 fractured dark abyssal slate foundation segments forming broken concentric rings
    n_arc_blocks = 16 if detail >= 2 else 8
    for i in range(n_arc_blocks):
        ang = math.tau * (i / float(n_arc_blocks)) + 0.10
        r_j = ring_r + (rand() - 0.5) * 1.4
        bw = 5.4 + rand() * 1.6
        bh = 1.6 + (i % 3) * 0.55
        bd = 3.8 + rand() * 1.1
        bx = math.cos(ang) * r_j
        bz = math.sin(ang) * r_j
        tilt_x = (rand() - 0.5) * 0.10
        tilt_z = (rand() - 0.5) * 0.10
        box(
            hull, f'cs-plinth-ring-{i}', (bx, bh * 0.35 - 0.4, bz),
            (bw, bh, bd), hull_mat,
            color=ladder['recess'] if i % 2 == 0 else base_col, role='hull',
            bevel=0.14, segments=2 if detail >= 3 else 1,
            rot_euler=brot_xyz(rx=tilt_x, ry=-(ang + math.pi * 0.5), rz=tilt_z),
            ao_grad=0.28,
        )
        # Fine luminous harmonic floor veins threading select plinth fissures
        if detail >= 2 and i % 2 == 0:
            box(
                emissive, f'cs-floor-vein-{i}',
                (math.cos(ang + 0.19) * (ring_r - 1.1), 0.22, math.sin(ang + 0.19) * (ring_r - 1.1)),
                (2.2, 0.12, 0.18), emit_mat,
                color=CHORD_CYAN if i % 4 == 0 else CHORD_VIOLET, role='emissive',
                bevel=0.02, segments=1, rot_y=-(ang + 0.19 + math.pi * 0.5),
            )

    # Central sunken acoustic amphitheater stone disk with concentric wave steps
    oct_prism(
        hull, 'cs-center-disk-0', (0.0, -0.35, 0.0), 9.6, 9.0, 1.1, hull_mat,
        color=ladder['recess'], role='recess', bevel=0.12, segments=1, ao_grad=0.24,
    )
    oct_prism(
        hull, 'cs-center-disk-1', (0.0, 0.45, 0.0), 6.2, 5.6, 0.85, hull_mat,
        color=base_col, role='hull', bevel=0.10, segments=1, ao_grad=0.18,
    )
    oct_prism(
        hull, 'cs-center-focal', (0.0, 1.15, 0.0), 2.5, 2.1, 0.9, hull_mat,
        color=panel_col, role='panel', bevel=0.08, segments=1,
    )
    # Faint concentric acoustic wave rings inlaid on the sanctuary floor
    if detail >= 2:
        for ri, (rr, col) in enumerate([(7.6, CHORD_VIOLET), (4.2, CHORD_CYAN)]):
            torus_arc(
                emissive, f'cs-floor-ring-{ri}', (0.0, 0.88 if ri == 1 else 0.25, 0.0),
                rr, 0.08, emit_mat, arc_rad=math.tau,
                major_segs=28 if detail >= 3 else 18, minor_segs=5,
                color=col, role='emissive',
            )

    # =========================================================================
    # 2. 8 TALL, SLENDER, VARIED-HEIGHT TUNING-FORK STANDING STONES (26..48 u)
    # =========================================================================
    heights = [42.0, 30.5, 48.0, 34.0, 45.5, 26.5, 38.5, 29.0]
    widths = [3.1, 2.6, 3.4, 2.75, 3.25, 2.45, 2.95, 2.65]
    depths = [2.25, 1.95, 2.50, 2.05, 2.40, 1.85, 2.15, 1.95]

    for i in range(8):
        ang = math.tau * (i / 8.0) + 0.18
        r_stone = ring_r + ((i % 3) - 1) * 0.65
        sx = math.cos(ang) * r_stone
        sz = math.sin(ang) * r_stone
        # Face inward toward (0, 0, 0)
        inward_yaw = math.atan2(-sx, -sz)
        # Gentle inward tuning-fork lean toward sanctuary center (0.065..0.105 rad)
        lean = 0.065 + (i % 4) * 0.012
        # In landmark space, +Z faces inward when rot_y = inward_yaw; tilt forward around local +X leans crown inward
        rot_m = Euler(brot_y(inward_yaw), 'XYZ').to_matrix() @ Euler((lean, 0.0, 0.0), 'XYZ').to_matrix()
        rot_e = rot_m.to_euler('XYZ')

        glow_col = CHORD_CYAN if i % 2 == 0 else CHORD_VIOLET
        stone_col = base_col if i % 2 == 0 else weather_hex(base_col, 1)

        # Stepped fractured basalt socket under each standing stone
        hex_prism(
            hull, f'cs-sock-{i}', (sx, 0.9, sz), widths[i] * 0.92, widths[i] * 0.78,
            2.2, hull_mat, color=ladder['recess'], role='recess',
            bevel=0.10, segments=1, rot_y=inward_yaw, ao_grad=0.25,
        )

        _fluted_tuning_stone(
            hull, emissive, glaze, f'cs-stone-{i}', (sx, 0.6, sz),
            widths[i], heights[i], depths[i], rot_e,
            mats, stone_col, panel_col, trim_col, glow_col,
            seed=44400 + i * 29, detail=detail,
        )

        # Fractured drifting basalt splinters hovering near the outer foot of select stones
        if detail >= 2:
            out_r = r_stone + 2.5 + rand() * 1.4
            spl_ang = ang + (rand() - 0.5) * 0.25
            box(
                hull, f'cs-splinter-{i}',
                (math.cos(spl_ang) * out_r, 1.4 + rand() * 2.2, math.sin(spl_ang) * out_r),
                (1.1 + rand() * 0.6, 2.2 + rand() * 1.4, 0.85 + rand() * 0.4),
                hull_mat, color=panel_col if i % 2 == 0 else ladder['worn'], role='worn',
                bevel=0.08, segments=1,
                rot_euler=brot_xyz(rx=(rand() - 0.5) * 0.5, ry=rand() * 3.1, rz=(rand() - 0.5) * 0.5),
            )

    # =========================================================================
    # 3. ETHEREAL RESONANT STANDING-WAVE HARMONIC ARCS (field)
    # =========================================================================
    # Delicate gossamer horizontal harmonic overtone rings floating inside the stone chorus
    halo_specs = [
        # (y, radius, tube_r, color, tilt_x, tilt_z)
        (16.5, 11.4, 0.14, CHORD_CYAN, 0.06, -0.04),
        (23.0, 10.2, 0.12, CHORD_VIOLET, -0.05, 0.07),
        (29.5, 8.8, 0.12, CHORD_CYAN, 0.08, 0.05),
        (35.8, 7.2, 0.10, CHORD_VIOLET, -0.07, -0.06),
    ]
    n_halos = len(halo_specs) if detail >= 2 else 2
    for hi in range(n_halos):
        hy, hr, htr, hcol, tx, tz = halo_specs[hi]
        torus_arc(
            field, f'cs-harmonic-ring-{hi}', (0.0, hy, 0.0), hr, htr, field_mat,
            arc_rad=math.tau, major_segs=32 if detail >= 3 else 18, minor_segs=5,
            color=hcol, role='field', rot_euler=brot_xyz(rx=tx, ry=hi * 0.4, rz=tz),
        )

    # =========================================================================
    # 4. FX ANCHORS — 5 GHOSTLY FLOATING HARMONIC HALOS (CHORD_0..4)
    # =========================================================================
    chord_heights = [17.5, 22.8, 28.4, 33.2, 25.0]
    chord_radii = [9.2, 7.8, 8.6, 6.4, 3.8]
    for ci in range(5):
        a = math.tau * (ci / 5.0) + 0.35
        ax = math.cos(a) * chord_radii[ci]
        az = math.sin(a) * chord_radii[ci]
        fx_anchor(anchors, f'CHORD_{ci}', (ax, chord_heights[ci], az))

    return {
        'fx_anchors': anchors,
        'hull_metallic': 0.18,
        'hull_roughness': 0.78,
        'emissive_strength': 2.2,
    }
