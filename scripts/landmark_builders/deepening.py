"""The Answer (deepening) — Mystery Climax Site 2 Hero Anomaly (~56 u span).

Lore:
  The serene culmination of the mystery arc — two colossal ancient broken
  architectural arcs sweeping past each other without quite touching around a
  suspended radiant celestial heart.

Sculptural signature:
  - Two colossal (~54–56 u span) counter-canting, finely beveled broken
    architectural arcs:
      * Arc 1: Weathered ancient bronze (#8E6F4E) with pearl-gold bevel rails
        and warm celestial-gold inner inlays.
      * Arc 2: Deep cosmic slate (#4A526E) with pearl-gold trim rails and
        serene celestial-blue inner inlays.
    Both feature delicately engraved recessed stepped ribs and sculpted broken
    terminal finials that sweep gracefully past each other with a serene gap
    (never touching).
  - Suspended serene celestial heart at (0, 0, 0):
      * Faceted geodesic radiant inner orb (emissive, gold-to-blue vertex-color
        gradient) + translucent faceted crystalline outer orb (glaze) +
        pearl-gold meridian filament + soft additive celestial halo (field).
      * Delicate spinning inner harmonic ring (spin_field + spin_emissive +
        spin_glaze).
  - Runtime FX anchor: RIMWARD_FX_ANCHOR_HEART.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

from landmark_kit import (
    bloc, brot_y, brot_xyz, hex_rgba, weather_hex, weather_ladder,
    apply_box_uv, fx_anchor,
    box, torus_arc, crystal_shard,
)

PALETTE = {
    'base': '#8E6F4E',      # weathered ancient bronze
    'panel': '#4A526E',     # deep cosmic slate
    'accent': '#D8C8A8',    # pale pearl-gold trim
    'emissive': '#BFE4FF',  # radiant celestial blue
}

BRONZE_LIGHT = '#AA8A66'
BRONZE_DARK = '#664E35'
SLATE_LIGHT = '#626C8E'
SLATE_DARK = '#32384E'
PEARL_GOLD = '#D8C8A8'
CELESTIAL_BLUE = '#BFE4FF'
CELESTIAL_GOLD = '#FFEBC2'
CELESTIAL_WHITE = '#F2F6FF'


def _srgb_to_lin(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def _finish_bm(parts, name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0),
               color=None, role='hull', ao_grad=0.0, uv_scale=0.08,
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


def _sculpted_monumental_arc(hull, emissive, name, radius, start_ang, end_ang,
                             max_rad_w, max_height, rot_euler, mats,
                             main_col, dark_col, trim_col, glow_col, detail):
    """Colossal broken architectural arc with finely beveled stepped cross-section,
    pearl-gold bevel rails, delicately engraved recessed stepped ribs, and
    sculpted stepped broken finials.

    Authored in local horizontal plane (Blender XY) around origin, tilted by rot_euler.
    """
    segs = 54 if detail >= 3 else (34 if detail == 2 else 20)
    hull_mat = mats['hull']
    emit_mat = mats['emissive']

    # 1. Primary stepped architectural arch body (12-vertex stepped-bevel profile)
    bm = bmesh.new()
    rings = []
    for i in range(segs + 1):
        t = i / float(segs)
        th = start_ang + (end_ang - start_ang) * t
        # Graceful architectural swell: full monumental body through middle 70%,
        # sculpted stepped taper toward both broken terminal ends
        s = 0.28 + 0.72 * (math.sin(t * math.pi) ** 0.52)
        hw = max_rad_w * 0.5 * s
        hh = max_height * 0.5 * s
        # 12-vertex finely beveled stepped architectural profile (dr, dz)
        prof = [
            (-hw * 0.88, -hh * 0.42),   # inner bottom lip
            (-hw * 0.62, -hh * 0.78),   # inner bottom step
            (-hw * 0.20, -hh),          # bottom inner chamfer
            (hw * 0.48, -hh),           # bottom outer chamfer
            (hw * 0.88, -hh * 0.66),    # outer lower shoulder
            (hw, -hh * 0.24),           # dorsal lower bevel
            (hw, hh * 0.24),            # dorsal upper bevel
            (hw * 0.88, hh * 0.66),     # outer upper shoulder
            (hw * 0.48, hh),            # top outer chamfer
            (-hw * 0.20, hh),           # top inner chamfer
            (-hw * 0.62, hh * 0.78),    # inner top step
            (-hw * 0.88, hh * 0.42),    # inner top lip
        ]
        c, sn = math.cos(th), math.sin(th)
        rings.append([
            bm.verts.new(((radius + dr) * c, (radius + dr) * sn, dz))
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

    _finish_bm(
        hull, f'{name}-body', bm, hull_mat, loc=(0.0, 0.0, 0.0), rot=rot_euler,
        color=main_col, role='hull', ao_grad=0.16, uv_scale=0.06,
    )

    # 2. Outer Dorsal Pearl-Gold Bevel Rail running gracefully along the spine
    bm_rail = bmesh.new()
    r_rings = []
    r_segs = max(14, segs - 8)
    for i in range(r_segs + 1):
        t = i / float(r_segs)
        th = start_ang + (end_ang - start_ang) * (0.04 + 0.92 * t)
        s = 0.28 + 0.72 * (math.sin((0.04 + 0.92 * t) * math.pi) ** 0.52)
        ro = radius + max_rad_w * 0.52 * s
        rw = 0.34 * (0.4 + 0.6 * s)
        rh = 0.48 * (0.4 + 0.6 * s)
        prof = [(-rw, -rh * 0.6), (rw, -rh * 0.35), (rw, rh * 0.35), (-rw, rh * 0.6)]
        c, sn = math.cos(th), math.sin(th)
        r_rings.append([
            bm_rail.verts.new(((ro + dr) * c, (ro + dr) * sn, dz))
            for (dr, dz) in prof
        ])
    for i in range(r_segs):
        r0, r1 = r_rings[i], r_rings[i + 1]
        for j in range(4):
            j2 = (j + 1) % 4
            bm_rail.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bm_rail.faces.new(list(reversed(r_rings[0])))
    bm_rail.faces.new(r_rings[-1])

    _finish_bm(
        hull, f'{name}-rail', bm_rail, hull_mat, loc=(0.0, 0.0, 0.0), rot=rot_euler,
        color=trim_col, role='accent', ao_grad=0.08, uv_scale=0.10,
    )

    # 3. Delicately Engraved Recessed Stepped Architectural Ribs & Inner Coffer Glow
    rot_m = Euler(rot_euler, 'XYZ').to_matrix()

    def _to_lm(local_b):
        p = rot_m @ Vector(local_b)
        return (p.x, p.z, -p.y)

    n_ribs = 18 if detail >= 3 else (11 if detail == 2 else 6)
    for ri in range(n_ribs):
        t = (ri + 1) / float(n_ribs + 1)
        th = start_ang + (end_ang - start_ang) * t
        s = 0.28 + 0.72 * (math.sin(t * math.pi) ** 0.52)
        c, sn = math.cos(th), math.sin(th)
        r_rib = (rot_m @ Matrix.Rotation(th, 3, 'Z')).to_euler('XYZ')

        # Stepped outer relief rib collar
        box(
            hull, f'{name}-rib-{ri}', _to_lm((radius * c, radius * sn, 0.0)),
            (max_rad_w * 1.12 * s, max_height * 1.12 * s, 0.42), hull_mat,
            color=dark_col if ri % 2 == 0 else trim_col,
            role='accent' if ri % 3 == 0 else 'worn',
            bevel=0.05, segments=1, rot_euler=r_rib,
        )
        # Whisper-fine recessed inner celestial light-inlay nestled between ribs
        if detail >= 2 and ri % 2 == 0:
            ri_in = radius - max_rad_w * 0.48 * s
            box(
                emissive, f'{name}-inlay-{ri}', _to_lm((ri_in * c, ri_in * sn, 0.0)),
                (0.16, max_height * 0.36 * s, 1.45), emit_mat,
                color=glow_col, role='emissive', bevel=0.01, segments=1,
                rot_euler=r_rib,
            )

    # 4. Sculpted Stepped Broken Terminal Finials at both arc ends
    for end_i, th in enumerate((start_ang, end_ang)):
        c, sn = math.cos(th), math.sin(th)
        r_end = (rot_m @ Matrix.Rotation(th, 3, 'Z')).to_euler('XYZ')
        box(
            hull, f'{name}-finial-{end_i}', _to_lm((radius * c, radius * sn, 0.0)),
            (max_rad_w * 0.44, max_height * 0.44, 0.92), hull_mat,
            color=trim_col, role='accent', bevel=0.06, segments=1, rot_euler=r_end,
        )
        # Subtle glowing terminal bead kissing the open gap
        dir_s = -1.0 if end_i == 0 else 1.0
        th_tip = th + dir_s * 0.032
        ct, st = math.cos(th_tip), math.sin(th_tip)
        box(
            emissive, f'{name}-tip-glow-{end_i}', _to_lm((radius * ct, radius * st, 0.0)),
            (0.28, 0.42, 0.28), emit_mat, color=glow_col, role='emissive',
            bevel=0.03, segments=1, rot_euler=r_end,
        )


def _celestial_orb(parts, name, radius, subdiv, mat, eq_hex, pole_hex, role='emissive'):
    """Faceted geodesic celestial orb with smooth equator-to-pole vertex-color gradient."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=max(1, int(subdiv)), radius=float(radius))
    obj = _finish_bm(
        parts, name, bm, mat, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0),
        color=None, role=role, uv_scale=0.14,
    )
    mesh = obj.data
    attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    ce = hex_rgba(eq_hex)
    cp = hex_rgba(pole_hex)
    e_lin = (_srgb_to_lin(ce[0]), _srgb_to_lin(ce[1]), _srgb_to_lin(ce[2]))
    p_lin = (_srgb_to_lin(cp[0]), _srgb_to_lin(cp[1]), _srgb_to_lin(cp[2]))
    verts = mesh.vertices
    n = len(mesh.loops)
    buf = [0.0] * (n * 4)
    inv_r = 1.0 / max(1e-4, float(radius))
    for li, loop in enumerate(mesh.loops):
        co = verts[loop.vertex_index].co
        # abs(z)/r = 0 at equator -> 1 at poles
        u = min(1.0, abs(co.z) * inv_r)
        off = li * 4
        buf[off] = e_lin[0] * (1.0 - u) + p_lin[0] * u
        buf[off + 1] = e_lin[1] * (1.0 - u) + p_lin[1] * u
        buf[off + 2] = e_lin[2] * (1.0 - u) + p_lin[2] * u
        buf[off + 3] = 1.0
    attr.data.foreach_set('color', buf)
    mesh.color_attributes.active_color = attr
    return obj


def build(buckets, mats, detail):
    hull = buckets['hull']
    emissive = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    spin_emissive = buckets['spin_emissive']
    spin_glaze = buckets['spin_glaze']
    spin_field = buckets['spin_field']

    hull_mat = mats['hull']
    emit_mat = mats['emissive']
    glaze_mat = mats['glaze']
    field_mat = mats['field']

    anchors = {}

    # =========================================================================
    # 1. TWO COLOSSAL COUNTER-CANTING BROKEN ARCHITECTURAL ARCS (~56 u SPAN)
    #    Sweeping past each other in serene embrace without quite touching!
    # =========================================================================
    # Arc 1: Ancient Weathered Bronze (r = 22.8 u, 248 deg sweep, canted +34 deg)
    arc1_rot = brot_xyz(rx=math.radians(34.0), ry=math.radians(14.0), rz=math.radians(10.0))
    _sculpted_monumental_arc(
        hull, emissive, 'ans-arc-bronze',
        radius=22.8, start_ang=math.radians(-38.0), end_ang=math.radians(210.0),
        max_rad_w=2.90, max_height=2.25, rot_euler=arc1_rot, mats=mats,
        main_col=PALETTE['base'], dark_col=BRONZE_DARK, trim_col=PEARL_GOLD,
        glow_col=CELESTIAL_GOLD, detail=detail,
    )

    # Arc 2: Deep Cosmic Slate (r = 27.6 u, 248 deg sweep, counter-canted -34 deg, phase-opposed)
    # 4.8 u radial separation guarantees >= 1.5 u clear serene air gap even across ribs —
    # the two colossal arcs sweep past each other without ever touching!
    arc2_rot = brot_xyz(rx=math.radians(-34.0), ry=math.radians(-16.0), rz=math.radians(-12.0))
    _sculpted_monumental_arc(
        hull, emissive, 'ans-arc-slate',
        radius=27.6, start_ang=math.radians(142.0), end_ang=math.radians(390.0),
        max_rad_w=2.90, max_height=2.25, rot_euler=arc2_rot, mats=mats,
        main_col=PALETTE['panel'], dark_col=SLATE_DARK, trim_col=PEARL_GOLD,
        glow_col=CELESTIAL_BLUE, detail=detail,
    )

    # =========================================================================
    # 2. FLOATING PEARL-GOLD & SLATE KEYSTONE NOTES ALONG THE UNANSWERED GAPS
    # =========================================================================
    note_specs = [
        # (arc_rot, radius, angle_deg, color, glow_col)
        (arc1_rot, 22.8, 232.0, BRONZE_LIGHT, CELESTIAL_GOLD),
        (arc1_rot, 22.8, 258.0, PEARL_GOLD, CELESTIAL_GOLD),
        (arc1_rot, 22.8, 294.0, BRONZE_LIGHT, CELESTIAL_GOLD),
        (arc2_rot, 27.6, 54.0, SLATE_LIGHT, CELESTIAL_BLUE),
        (arc2_rot, 27.6, 82.0, PEARL_GOLD, CELESTIAL_BLUE),
        (arc2_rot, 27.6, 114.0, SLATE_LIGHT, CELESTIAL_BLUE),
    ]
    n_notes = len(note_specs) if detail >= 2 else 4
    for ni in range(n_notes):
        arot, arad, aang_d, ncol, ngcol = note_specs[ni]
        am = Euler(arot, 'XYZ').to_matrix()
        th = math.radians(aang_d)
        pb = am @ Vector((arad * math.cos(th), arad * math.sin(th), 0.0))
        plm = (pb.x, pb.z, -pb.y)
        r_n = (am @ Matrix.Rotation(th, 3, 'Z')).to_euler('XYZ')
        box(
            hull, f'ans-note-{ni}', plm, (1.25, 1.05, 1.85), hull_mat,
            color=ncol, role='accent', bevel=0.10, segments=1, rot_euler=r_n,
        )
        box(
            emissive, f'ans-note-glow-{ni}', plm, (0.32, 0.32, 2.05), emit_mat,
            color=ngcol, role='emissive', bevel=0.02, segments=1, rot_euler=r_n,
        )

    # =========================================================================
    # 3. SUSPENDED SERENE CELESTIAL HEART AT (0, 0, 0)
    # =========================================================================
    # Radiant faceted geodesic inner heart orb (celestial gold equator -> celestial blue poles)
    _celestial_orb(
        emissive, 'ans-heart-core', 4.1, 3 if detail >= 3 else 2, emit_mat,
        eq_hex=CELESTIAL_GOLD, pole_hex=CELESTIAL_BLUE, role='emissive',
    )
    # Translucent faceted crystalline outer orb shell (glaze)
    _celestial_orb(
        glaze, 'ans-heart-shell', 5.65, 2 if detail >= 2 else 1, glaze_mat,
        eq_hex=CELESTIAL_BLUE, pole_hex=CELESTIAL_WHITE, role='glaze',
    )
    # Delicate static pearl-gold meridian rings cradling the heart orb
    mer_segs = 32 if detail >= 3 else (20 if detail == 2 else 12)
    torus_arc(
        hull, 'ans-heart-meridian-a', (0.0, 0.0, 0.0), 6.8, 0.16, hull_mat,
        arc_rad=math.tau, major_segs=mer_segs, minor_segs=6,
        color=PEARL_GOLD, role='accent',
        rot_euler=brot_xyz(rx=math.radians(34.0), ry=math.radians(14.0), rz=0.0),
    )
    torus_arc(
        hull, 'ans-heart-meridian-b', (0.0, 0.0, 0.0), 7.2, 0.14, hull_mat,
        arc_rad=math.tau, major_segs=mer_segs, minor_segs=6,
        color=PEARL_GOLD, role='accent',
        rot_euler=brot_xyz(rx=math.radians(-34.0), ry=math.radians(-16.0), rz=0.0),
    )
    # Serene soft additive celestial halo shell surrounding the heart (field)
    _celestial_orb(
        field, 'ans-heart-aura', 8.4, 2 if detail >= 2 else 1, field_mat,
        eq_hex=CELESTIAL_GOLD, pole_hex=CELESTIAL_BLUE, role='field',
    )

    # =========================================================================
    # 4. DELICATE SPINNING INNER HARMONIC RING (spin_field + spin_emissive + spin_glaze)
    # =========================================================================
    harm_segs = 40 if detail >= 3 else (24 if detail == 2 else 14)
    # Primary delicate spinning harmonic ring in spin_field
    harm_rot_a = brot_xyz(rx=math.radians(18.0), ry=0.0, rz=math.radians(-12.0))
    torus_arc(
        spin_field, 'ans-harm-ring-a', (0.0, 0.0, 0.0), 11.4, 0.24, field_mat,
        arc_rad=math.tau, major_segs=harm_segs, minor_segs=6,
        color=CELESTIAL_BLUE, role='field', rot_euler=harm_rot_a,
    )
    # Secondary counter-tilted golden harmonic overtone ring in spin_field
    harm_rot_b = brot_xyz(rx=math.radians(-22.0), ry=math.radians(28.0), rz=math.radians(14.0))
    torus_arc(
        spin_field, 'ans-harm-ring-b', (0.0, 0.0, 0.0), 14.2, 0.18, field_mat,
        arc_rad=math.tau, major_segs=harm_segs, minor_segs=6,
        color=CELESTIAL_GOLD, role='field', rot_euler=harm_rot_b,
    )
    # Faceted celestial harmonic beads gliding along the inner harmonic ring
    n_beads = 8 if detail >= 2 else 4
    hm_a = Euler(harm_rot_a, 'XYZ').to_matrix()
    for bi in range(n_beads):
        th = math.tau * (bi / float(n_beads))
        pb = hm_a @ Vector((11.4 * math.cos(th), 11.4 * math.sin(th), 0.0))
        plm = (pb.x, pb.z, -pb.y)
        crystal_shard(
            spin_emissive, f'ans-harm-bead-{bi}', plm, 0.34, 1.05, emit_mat,
            sides=6, color=CELESTIAL_GOLD if bi % 2 == 0 else CELESTIAL_BLUE,
            role='emissive', rot_euler=brot_xyz(rx=0.35, ry=th, rz=0.25),
        )
        if detail >= 2 and bi % 2 == 0:
            hm_b = Euler(harm_rot_b, 'XYZ').to_matrix()
            pb2 = hm_b @ Vector((14.2 * math.cos(th + 0.4), 14.2 * math.sin(th + 0.4), 0.0))
            plm2 = (pb2.x, pb2.z, -pb2.y)
            crystal_shard(
                spin_glaze, f'ans-harm-crystal-{bi}', plm2, 0.46, 1.45, glaze_mat,
                sides=6, color=CELESTIAL_WHITE, role='glaze',
                rot_euler=brot_xyz(rx=-0.30, ry=th, rz=-0.20),
            )

    # =========================================================================
    # 5. FX ANCHOR & METADATA
    # =========================================================================
    fx_anchor(anchors, 'HEART', (0.0, 0.0, 0.0))

    return {
        'fx_anchors': anchors,
        'spin_origin': (0.0, 0.0, 0.0),
        'spin_pivot': (0.0, 0.0, 0.0),
        'spin_axis': 'y',
        'spin_speed': 0.12,
        'hull_metallic': 0.58,
        'hull_roughness': 0.38,
        'emissive_strength': 2.4,
    }
