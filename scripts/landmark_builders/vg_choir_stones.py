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
  - Hanging cloven resonators and an open concentric acoustic chamber.
  - Runtime FX anchors: RIMWARD_FX_ANCHOR_CHORD_0..4 for floating harmonic halos.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

from landmark_kit import (
    bloc, brot_y, brot_xyz, rng, weather_hex, weather_ladder,
    apply_box_uv, fx_anchor,
    box, prism, hex_prism, oct_prism, torus_arc, crystal_shard, ring_tube, strut,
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
    # 1. OPEN ACOUSTIC CHAMBER. The suspended wave rings continue below
    # the stones, narrowing around a split spindle rather than a solid disk.
    # =========================================================================
    ring_r = 17.6
    for i, (y, radius, col) in enumerate(((.1, 9.2, CHORD_VIOLET),
                                          (-3.6, 6.72, CHORD_CYAN),
                                          (-7.65, 4.15, CHORD_VIOLET))):
        ring_tube(hull, f'cs-bell-{i}', (0, y, 0), radius, 1.12, .92, hull_mat,
                  color=panel_col, segs=24 if detail >= 2 else 16, bevel=.08)
        torus_arc(emissive, f'cs-wave-{i}', (0, y - .4, 0), radius - .55, .11,
                  emit_mat, major_segs=24 if detail >= 2 else 16, minor_segs=5,
                  color=col, role='emissive')
    crystal_shard(glaze, 'cs-lens', (0, -4.5, 0), 2.48, 15.8, glaze_mat,
                  sides=8, color=GLAZE_CRYSTAL)
    crystal_shard(emissive, 'cs-focal', (0, -4.5, 0), .95, 13.1, emit_mat,
                  sides=8, color=CHORD_CYAN, role='emissive')
    for i in range(8):
        a = math.tau * i / 8
        c, s = math.cos(a), math.sin(a)
        strut(hull, f'cs-reed-{i}', (c * 9.4, .26, s * 9.4),
              (c * 3.95, -8, s * 3.95), .58, hull_mat, color=trim_col, sides=4)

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

        # Each instrument ends in two counter-tuned prongs below its
        # narrow collar. Shorter stones carry longer, unequal resonators.
        length = (9.2, 15.7, 7.5, 11.2, 8.1, 17.8, 10.6, 13.5)[i]
        width = widths[i]
        hex_prism(hull, f'cs-waist-{i}', (sx, .8, sz), width * .7, width * .88,
                  2.25, hull_mat, color=panel_col, bevel=.1, segments=1, rot_y=inward_yaw)
        for side in (-1, 1):
            extent = length if side > 0 else length * .72
            dx = -math.sin(ang) * width * .34 * side
            dz = math.cos(ang) * width * .34 * side
            prism(hull, f'cs-tine-{i}-{side}', (sx + dx, .36 - extent * .5, sz + dz),
                  width * .06, width * .42, extent, 5, hull_mat,
                  color=stone_col if side > 0 else panel_col, rot_y=inward_yaw,
                  bevel=.05, segments=1)
            if detail >= 2:
                prism(hull, f'cs-ferrule-{i}-{side}', (sx + dx, -extent * .37, sz + dz),
                      width * .315, width * .34, .45, 5, hull_mat, color=trim_col,
                      rot_y=inward_yaw, bevel=.045, segments=1)
        crystal_shard(emissive, f'cs-tongue-{i}', (sx, -length * .41, sz),
                      .28, length * .62, emit_mat, color=glow_col, role='emissive')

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
