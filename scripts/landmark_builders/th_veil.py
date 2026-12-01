"""The Veil (th_veil) — The Hush Brand-New Authored Hero Anomaly (~54 u span).

Lore:
  "A lens hangs in the hush that is not a gate. It does not open.
   It waits for a heading no chart yet carries."

Sculptural signature:
  - Unmistakably NOT a Lamplighter jump gate: no closed circular ring, no
    trusses, no docking pylons.
  - Sweeping asymmetrical counter-balanced dark obsidian-indigo crescent anchor
    arcs with tapered beveled ribs, white-gold calibration inlays, and floating
    sentinel prisms poised across the open negative-space gaps.
  - Vast serene translucent gravitational-lens meniscus mirror (glaze + field)
    with radial iridescent ultraviolet-to-cyan vertex-color gradient.
  - Delicate slowly counter-rotating inner calibration arcs (spin_hull +
    spin_emissive + spin_field).
  - Runtime FX anchor: RIMWARD_FX_ANCHOR_LENS at (0, 0, 0).
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

from landmark_kit import (
    bloc, brot_y, brot_xyz, rng, hex_rgba, mix_hex, weather_hex,
    apply_box_uv, fx_anchor,
    box, prism, torus_arc, crystal_shard,
)

PALETTE = {
    'base': '#1A1C28',      # sleek dark obsidian-indigo
    'panel': '#2C2E48',     # deep twilight slate-indigo
    'accent': '#FFE8B8',    # white-gold calibration accent
    'emissive': '#7EE2F4',  # electric cyan-silver
}

UV_DEEP = '#6A62B8'
UV_BRIGHT = '#9688E8'
CYAN_SILVER = '#7EE2F4'
WHITE_GOLD = '#FFE8B8'
OBSIDIAN_RIM = '#353858'


def _srgb_to_lin(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def _finish_bm(parts, name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0),
               color=None, role='hull', ao_grad=0.0, uv_scale=0.10,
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


def _tapered_crescent_arc(parts, name, radius, start_ang, end_ang,
                          max_rad_w, max_depth, mat, color, role='hull',
                          rot_euler=(0.0, 0.0, 0.0), z_offset=0.0,
                          peak_t=0.45, segs=36):
    """Sculpted tapered razor-crescent arc lying in landmark XY plane (vertical lens frame).

    In Blender Z-up, landmark XY maps to Blender XZ (x, 0, y) with depth along Blender -Y.
    """
    bm = bmesh.new()
    rings = []
    # 8-vertex beveled blade cross-section (sharp inner concave edge, broad beveled dorsal spine)
    for i in range(segs + 1):
        t = i / float(segs)
        th = start_ang + (end_ang - start_ang) * t
        # Smooth asymmetrical taper peaking at peak_t and tapering to razor tips
        if t <= peak_t:
            u = t / max(1e-4, peak_t)
            prof_s = math.sin(u * math.pi * 0.5) ** 0.78
        else:
            u = (1.0 - t) / max(1e-4, 1.0 - peak_t)
            prof_s = math.sin(u * math.pi * 0.5) ** 0.85
        rw = max(0.08, max_rad_w * (0.08 + 0.92 * prof_s))
        dz = max(0.08, max_depth * (0.10 + 0.90 * prof_s))

        c, s = math.cos(th), math.sin(th)
        # Radial unit vector in landmark XY: (c, s)
        # Cross-section offsets (dr, d_depth)
        sec = [
            (-rw * 0.45, 0.0),                 # sharp inner razor lip
            (-rw * 0.18, dz * 0.42),           # front inner chamfer
            (rw * 0.36, dz * 0.50),            # front outer shoulder
            (rw * 0.55, dz * 0.24),            # dorsal front bevel
            (rw * 0.55, -dz * 0.24),           # dorsal back bevel
            (rw * 0.36, -dz * 0.50),           # back outer shoulder
            (-rw * 0.18, -dz * 0.42),          # back inner chamfer
        ]
        ring = []
        for (dr, dd) in sec:
            rr = radius + dr
            lx = rr * c
            ly = rr * s
            lz = z_offset + dd
            # Map landmark (lx, ly, lz) -> Blender (lx, -lz, ly)
            ring.append(bm.verts.new((lx, -lz, ly)))
        rings.append(ring)

    m = len(rings[0])
    for i in range(segs):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    return _finish_bm(
        parts, name, bm, mat, loc=(0.0, 0.0, 0.0), rot=rot_euler,
        color=color, role=role, ao_grad=0.12, uv_scale=0.08,
    )


def _lens_meniscus(parts, name, radius, max_bulge, mat, inner_hex, outer_hex,
                   role='glaze', radial_segs=40, ring_steps=10, z_shift=0.0,
                   double_wall=True):
    """Curved translucent gravitational-lens meniscus in landmark XY plane with radial COLOR_0."""
    bm = bmesh.new()
    u_n = max(12, int(radial_segs))
    v_n = max(4, int(ring_steps))

    front_hub = bm.verts.new((0.0, -(z_shift + max_bulge), 0.0))
    back_hub = bm.verts.new((0.0, -(z_shift - max_bulge), 0.0)) if double_wall else None

    front_rings = []
    back_rings = []
    for iv in range(1, v_n + 1):
        t = iv / float(v_n)
        rr = radius * t
        # Smooth spherical-parabolic lens profile tapering to knife-edge rim
        bulge = max_bulge * max(0.0, (1.0 - t * t))
        fr = []
        br = []
        for iu in range(u_n):
            th = math.tau * (iu / float(u_n))
            lx = rr * math.cos(th)
            ly = rr * math.sin(th)
            fr.append(bm.verts.new((lx, -(z_shift + bulge), ly)))
            if double_wall and iv < v_n:
                br.append(bm.verts.new((lx, -(z_shift - bulge), ly)))
        front_rings.append(fr)
        if double_wall and iv < v_n:
            back_rings.append(br)

    # Front faces
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((front_hub, front_rings[0][iu], front_rings[0][iu2]))
    for iv in range(v_n - 1):
        r0, r1 = front_rings[iv], front_rings[iv + 1]
        for iu in range(u_n):
            iu2 = (iu + 1) % u_n
            bm.faces.new((r0[iu], r1[iu], r1[iu2], r0[iu2]))

    if double_wall:
        for iu in range(u_n):
            iu2 = (iu + 1) % u_n
            bm.faces.new((back_hub, back_rings[0][iu2], back_rings[0][iu]))
        for iv in range(len(back_rings) - 1):
            r0, r1 = back_rings[iv], back_rings[iv + 1]
            for iu in range(u_n):
                iu2 = (iu + 1) % u_n
                bm.faces.new((r0[iu], r0[iu2], r1[iu2], r1[iu]))
        # Stitch back outer ring to shared knife-edge rim (front_rings[-1])
        rb = back_rings[-1]
        rrim = front_rings[-1]
        for iu in range(u_n):
            iu2 = (iu + 1) % u_n
            bm.faces.new((rb[iu], rb[iu2], rrim[iu2], rrim[iu]))

    obj = _finish_bm(
        parts, name, bm, mat, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0),
        color=None, role=role, uv_scale=0.06, recalc_normals=double_wall,
    )

    # Paint radial iridescent vertex-color gradient (center -> rim)
    mesh = obj.data
    attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    c_in = hex_rgba(inner_hex)
    c_out = hex_rgba(outer_hex)
    in_lin = (_srgb_to_lin(c_in[0]), _srgb_to_lin(c_in[1]), _srgb_to_lin(c_in[2]))
    out_lin = (_srgb_to_lin(c_out[0]), _srgb_to_lin(c_out[1]), _srgb_to_lin(c_out[2]))
    verts = mesh.vertices
    n = len(mesh.loops)
    buf = [0.0] * (n * 4)
    for li, loop in enumerate(mesh.loops):
        co = verts[loop.vertex_index].co
        rr = math.hypot(co.x, co.z)
        u = min(1.0, rr / max(1e-4, float(radius)))
        # Subtle harmonic ripple in radial color blend
        u_blend = min(1.0, max(0.0, (u ** 0.85)))
        off = li * 4
        buf[off] = in_lin[0] * (1.0 - u_blend) + out_lin[0] * u_blend
        buf[off + 1] = in_lin[1] * (1.0 - u_blend) + out_lin[1] * u_blend
        buf[off + 2] = in_lin[2] * (1.0 - u_blend) + out_lin[2] * u_blend
        buf[off + 3] = 1.0
    attr.data.foreach_set('color', buf)
    mesh.color_attributes.active_color = attr
    return obj


def _sentinel_prism(hull, emissive, name, loc, inward_ang, scale, mats, detail):
    """Floating dark obsidian-indigo bipyramidal sentinel prism with white-gold collar & cyan tip."""
    # Point the prism axis inward along landmark XY angle inward_ang
    # In landmark space, crystal_shard aligns along +Y; rotating rz = inward_ang - pi/2 aligns +Y -> (cos, sin)
    rot = brot_xyz(rx=0.0, ry=0.0, rz=inward_ang - math.pi * 0.5)
    crystal_shard(
        hull, f'{name}-body', loc, 1.05 * scale, 5.8 * scale, mats['hull'],
        sides=6 if detail >= 2 else 5, color=PALETTE['base'], role='hull',
        rot_euler=rot,
    )
    # White-gold precision calibration collar at prism waist
    prism(
        hull, f'{name}-collar', loc, 1.18 * scale, 1.18 * scale, 0.42 * scale,
        6, mats['hull'], color=WHITE_GOLD, role='accent', bevel=0.04, segments=1,
        rot_euler=rot,
    )
    # Glowing cyan-silver focal needle pointing toward the lens center
    ix, iy = math.cos(inward_ang), math.sin(inward_ang)
    tip_loc = (loc[0] + ix * 2.85 * scale, loc[1] + iy * 2.85 * scale, loc[2])
    crystal_shard(
        emissive, f'{name}-tip', tip_loc, 0.34 * scale, 1.75 * scale, mats['emissive'],
        sides=5, color=CYAN_SILVER, role='emissive', rot_euler=rot,
    )


def build(buckets, mats, detail):
    hull = buckets['hull']
    emissive = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    spin_hull = buckets['spin_hull']
    spin_emissive = buckets['spin_emissive']
    spin_field = buckets['spin_field']

    hull_mat = mats['hull']
    emit_mat = mats['emissive']
    glaze_mat = mats['glaze']
    field_mat = mats['field']

    anchors = {}

    arc_segs = 44 if detail >= 3 else (28 if detail == 2 else 18)

    # =========================================================================
    # 1. SWEEPING ASYMMETRICAL DARK OBSIDIAN CRESCENT ANCHOR ARCS (~54 u span)
    # =========================================================================

    # Primary Upper-Left Grand Crescent Arc (r = 23.6, ~148 deg sweep, canted gently)
    arc1_rot = brot_xyz(rx=math.radians(6.0), ry=math.radians(-9.0), rz=0.0)
    a1_s, a1_e = math.radians(52.0), math.radians(200.0)
    _tapered_crescent_arc(
        hull, 'veil-arc-primary', 23.6, a1_s, a1_e, 3.4, 2.8, hull_mat,
        color=PALETTE['base'], role='hull', rot_euler=arc1_rot, peak_t=0.42, segs=arc_segs,
    )
    # Layered twilight-slate outer spine flange on primary crescent
    _tapered_crescent_arc(
        hull, 'veil-arc-primary-spine', 25.1, a1_s + 0.14, a1_e - 0.16, 1.25, 1.55,
        hull_mat, color=PALETTE['panel'], role='panel', rot_euler=arc1_rot,
        peak_t=0.42, segs=max(12, arc_segs - 8),
    )
    # Recessed ultraviolet luminous channel running along inner face of primary crescent
    _tapered_crescent_arc(
        emissive, 'veil-arc-primary-glow', 22.05, a1_s + 0.22, a1_e - 0.22,
        0.26, 0.34, emit_mat, color=UV_BRIGHT, role='emissive',
        rot_euler=arc1_rot, peak_t=0.42, segs=max(12, arc_segs - 10),
    )
    # Tapered beveled sculptural ribs along the primary crescent
    n_ribs1 = 11 if detail >= 3 else (7 if detail == 2 else 4)
    rot1_m = Euler(arc1_rot, 'XYZ').to_matrix()
    for i in range(n_ribs1):
        t = (i + 1) / float(n_ribs1 + 1)
        th = a1_s + (a1_e - a1_s) * t
        s_w = math.sin(t * math.pi) ** 0.7
        p_b = rot1_m @ Vector((24.2 * math.cos(th), 0.0, 24.2 * math.sin(th)))
        p_lm = (p_b.x, p_b.z, -p_b.y)
        r_rib = (rot1_m @ Euler(brot_xyz(rz=th), 'XYZ').to_matrix()).to_euler('XYZ')
        box(
            hull, f'veil-rib1-{i}', p_lm,
            (3.6 * (0.4 + 0.6 * s_w), 0.42, 3.2 * (0.45 + 0.55 * s_w)),
            hull_mat, color=OBSIDIAN_RIM if i % 2 == 0 else WHITE_GOLD,
            role='accent' if i % 3 == 0 else 'panel',
            bevel=0.05, segments=1, rot_euler=r_rib,
        )

    # Counter-Balanced Lower-Right Secondary Crescent Arc (r = 25.4, ~114 deg sweep, opposite Z-cant)
    arc2_rot = brot_xyz(rx=math.radians(-9.0), ry=math.radians(11.0), rz=0.0)
    a2_s, a2_e = math.radians(-118.0), math.radians(-4.0)
    _tapered_crescent_arc(
        hull, 'veil-arc-secondary', 25.4, a2_s, a2_e, 2.95, 2.45, hull_mat,
        color=PALETTE['panel'], role='panel', rot_euler=arc2_rot, peak_t=0.56, segs=arc_segs,
    )
    _tapered_crescent_arc(
        hull, 'veil-arc-secondary-gold', 26.55, a2_s + 0.18, a2_e - 0.18, 0.58, 0.92,
        hull_mat, color=WHITE_GOLD, role='accent', rot_euler=arc2_rot,
        peak_t=0.56, segs=max(10, arc_segs - 10),
    )
    _tapered_crescent_arc(
        emissive, 'veil-arc-secondary-glow', 23.95, a2_s + 0.20, a2_e - 0.20,
        0.24, 0.30, emit_mat, color=CYAN_SILVER, role='emissive',
        rot_euler=arc2_rot, peak_t=0.56, segs=max(10, arc_segs - 10),
    )
    n_ribs2 = 8 if detail >= 3 else (5 if detail == 2 else 3)
    rot2_m = Euler(arc2_rot, 'XYZ').to_matrix()
    for i in range(n_ribs2):
        t = (i + 1) / float(n_ribs2 + 1)
        th = a2_s + (a2_e - a2_s) * t
        s_w = math.sin(t * math.pi) ** 0.7
        p_b = rot2_m @ Vector((25.8 * math.cos(th), 0.0, 25.8 * math.sin(th)))
        p_lm = (p_b.x, p_b.z, -p_b.y)
        r_rib = (rot2_m @ Euler(brot_xyz(rz=th), 'XYZ').to_matrix()).to_euler('XYZ')
        box(
            hull, f'veil-rib2-{i}', p_lm,
            (3.1 * (0.4 + 0.6 * s_w), 0.38, 2.7 * (0.45 + 0.55 * s_w)),
            hull_mat, color=PALETTE['base'] if i % 2 == 0 else OBSIDIAN_RIM,
            role='hull', bevel=0.05, segments=1, rot_euler=r_rib,
        )

    # Third Whisper Counterweight Blade Arc (Upper-Right, r = 20.6, ~52 deg, canted forward)
    arc3_rot = brot_xyz(rx=math.radians(14.0), ry=math.radians(16.0), rz=0.0)
    a3_s, a3_e = math.radians(10.0), math.radians(62.0)
    _tapered_crescent_arc(
        hull, 'veil-arc-whisper', 20.6, a3_s, a3_e, 1.55, 1.25, hull_mat,
        color=PALETTE['base'], role='hull', rot_euler=arc3_rot, peak_t=0.50,
        segs=max(10, arc_segs // 2),
    )
    _tapered_crescent_arc(
        emissive, 'veil-arc-whisper-edge', 19.85, a3_s + 0.08, a3_e - 0.08,
        0.16, 0.22, emit_mat, color=WHITE_GOLD, role='emissive',
        rot_euler=arc3_rot, peak_t=0.50, segs=max(8, arc_segs // 3),
    )

    # =========================================================================
    # 2. FLOATING SENTINEL PRISMS POISED IN THE OPEN GAPS
    # =========================================================================
    sentinel_specs = [
        # (angle_deg, radius, z_off, scale)
        (218.0, 23.2, 2.6, 1.12),
        (235.0, 25.4, -1.8, 0.88),
        (4.0, 22.8, -3.2, 1.04),
        (36.0, 26.2, 3.8, 0.92),
        (132.0, 27.2, -3.6, 0.84),
    ]
    n_sent = len(sentinel_specs) if detail >= 2 else 3
    for si in range(n_sent):
        ang_d, rad, zoff, sc = sentinel_specs[si]
        th = math.radians(ang_d)
        sx, sy = math.cos(th) * rad, math.sin(th) * rad
        inward_ang = th + math.pi
        _sentinel_prism(
            hull, emissive, f'veil-sentinel-{si}', (sx, sy, zoff),
            inward_ang, sc, mats, detail,
        )

    # =========================================================================
    # 3. VAST SERENE GRAVITATIONAL-LENS MIRROR (glaze + field, r ~ 17.5 u)
    # =========================================================================
    lens_u = 42 if detail >= 3 else (28 if detail == 2 else 18)
    lens_v = 10 if detail >= 3 else (7 if detail == 2 else 5)

    # Sleek double-walled translucent curved meniscus mirror (glaze)
    _lens_meniscus(
        glaze, 'veil-lens-meniscus', 17.2, 1.65, glaze_mat,
        inner_hex=CYAN_SILVER, outer_hex=UV_DEEP, role='glaze',
        radial_segs=lens_u, ring_steps=lens_v, double_wall=True,
    )
    # Gossamer outer gravitational-lensing distortion veil (field)
    _lens_meniscus(
        field, 'veil-lens-field-front', 18.8, 2.35, field_mat,
        inner_hex=CYAN_SILVER, outer_hex=UV_DEEP, role='field',
        radial_segs=lens_u, ring_steps=max(4, lens_v - 2), z_shift=0.35,
        double_wall=False,
    )
    _lens_meniscus(
        field, 'veil-lens-field-back', 18.8, -2.35, field_mat,
        inner_hex=UV_BRIGHT, outer_hex=UV_DEEP, role='field',
        radial_segs=lens_u, ring_steps=max(4, lens_v - 2), z_shift=-0.35,
        double_wall=False,
    )
    # Subtle concentric caustic halo rings embedded in the lens plane (field)
    if detail >= 2:
        for ri, (rr, tr, col) in enumerate([
            (17.3, 0.16, CYAN_SILVER),
            (11.4, 0.10, UV_BRIGHT),
            (5.6, 0.08, WHITE_GOLD),
        ]):
            torus_arc(
                field, f'veil-caustic-{ri}', (0.0, 0.0, 0.0), rr, tr, field_mat,
                arc_rad=math.tau, major_segs=lens_u, minor_segs=6,
                color=col, role='field', rot_euler=brot_xyz(rx=math.pi * 0.5),
            )

    # =========================================================================
    # 4. DELICATE COUNTER-ROTATING INNER CALIBRATION ARCS (spin_*)
    # =========================================================================
    cal_segs = 26 if detail >= 3 else (18 if detail == 2 else 12)
    # Two opposing ultra-slender broken white-gold calibration arcs in spin_hull
    _tapered_crescent_arc(
        spin_hull, 'veil-cal-arc-a', 19.0, math.radians(15.0), math.radians(122.0),
        0.55, 0.48, hull_mat, color=WHITE_GOLD, role='accent',
        z_offset=0.85, peak_t=0.5, segs=cal_segs,
    )
    _tapered_crescent_arc(
        spin_hull, 'veil-cal-arc-b', 19.0, math.radians(195.0), math.radians(302.0),
        0.55, 0.48, hull_mat, color=WHITE_GOLD, role='accent',
        z_offset=-0.85, peak_t=0.5, segs=cal_segs,
    )
    # Delicate vernier calibration ticks (spin_emissive)
    n_ticks = 8 if detail >= 2 else 4
    for ti in range(n_ticks):
        base_a = math.radians(28.0 + ti * 11.5) if ti < n_ticks // 2 else math.radians(208.0 + (ti - n_ticks // 2) * 11.5)
        tx = math.cos(base_a) * 18.25
        ty = math.sin(base_a) * 18.25
        tz = 0.85 if ti < n_ticks // 2 else -0.85
        box(
            spin_emissive, f'veil-cal-tick-{ti}', (tx, ty, tz),
            (1.15, 0.14, 0.16), emit_mat, color=CYAN_SILVER, role='emissive',
            bevel=0.02, segments=1, rot_euler=brot_xyz(rz=base_a),
        )
    # Gossamer rotating inner field calibration filaments (spin_field)
    _tapered_crescent_arc(
        spin_field, 'veil-cal-field-a', 15.2, math.radians(-30.0), math.radians(105.0),
        0.34, 0.16, field_mat, color=CYAN_SILVER, role='field',
        z_offset=1.35, peak_t=0.5, segs=cal_segs,
    )
    _tapered_crescent_arc(
        spin_field, 'veil-cal-field-b', 15.2, math.radians(150.0), math.radians(285.0),
        0.34, 0.16, field_mat, color=UV_BRIGHT, role='field',
        z_offset=-1.35, peak_t=0.5, segs=cal_segs,
    )

    # =========================================================================
    # 5. FX ANCHOR & METADATA
    # =========================================================================
    fx_anchor(anchors, 'LENS', (0.0, 0.0, 0.0))

    return {
        'fx_anchors': anchors,
        'spin_origin': (0.0, 0.0, 0.0),
        'spin_pivot': (0.0, 0.0, 0.0),
        'spin_axis': 'z',
        'spin_speed': 0.14,
        'hull_metallic': 0.68,
        'hull_roughness': 0.28,
        'emissive_strength': 2.5,
    }
