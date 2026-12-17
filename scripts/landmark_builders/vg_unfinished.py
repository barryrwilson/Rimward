"""The Unfinished (vg_unfinished) — The Verge Hero Anomaly (~64 u span).

Lore:
  "Not a wreck, not a station, not a song. Whatever the correspondence was
   building toward, it has not finished becoming it — or it has, and this is
   what it looks like from outside."

Sculptural signature:
  - Awe-inspiring half-formed impossible megastructure spanning ~64 u.
  - Split ancient stone armature fusing via warm antique
    bronze transition brackets into colossal incomplete cantilevered dark
    unknown alloy arcs that trail off into open space-frame lattice girders.
  - Suspended floating assembly pylons & armored hull cassettes frozen mid-
    placement along approach trajectories, linked by violet-white alignment
    filaments.
  - Slowly spinning suspended polyhedral becoming-core (spin_hull +
    spin_emissive + spin_glaze + spin_field).
  - Runtime FX anchor: RIMWARD_FX_ANCHOR_CORE.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

from landmark_kit import (
    bloc, brot_y, brot_xyz, rng, weather_hex, weather_ladder,
    apply_box_uv, fx_anchor,
    box, prism, oct_prism, carved_monolith, fractured_spur, ring_tube,
    torus_arc, strut, truss_span, crystal_shard,
)

PALETTE = {
    'base': '#383644',      # ancient carved stone
    'panel': '#4E5468',     # dark unknown alloy
    'accent': '#9C7E58',    # warm antique bronze trim
    'emissive': '#C8B4FF',  # luminous violet-white becoming-core
}

BRONZE_BRIGHT = '#BD9C72'
BRONZE_DARK = '#70583C'
ALLOY_DARK = '#363B4B'
VIOLET_PALE = '#E2D6FF'
VIOLET_DEEP = '#947EE8'


def _finish_bm(parts, name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0),
               color=None, role='hull', ao_grad=0.0, uv_scale=0.09):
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


def _cantilever_girder_arc(hull, emissive, name, center_lm, radius, start_ang, end_ang,
                           solid_frac, width_r, thick_h, rot_euler, mats,
                           alloy_col, bronze_col, glow_col, detail):
    """Colossal incomplete cantilevered metal arc: armored alloy body trailing off
    into open skeletal lattice girders & exposed bronze ribs toward its unfinished tip.

    Authored in local XZ (Blender XY) plane around center_lm, tilted by rot_euler.
    """
    n_solid = 22 if detail >= 3 else (14 if detail == 2 else 9)
    n_skel = 9 if detail >= 3 else (6 if detail == 2 else 4)

    solid_end = start_ang + (end_ang - start_ang) * solid_frac
    rot_m = Euler(rot_euler, 'XYZ').to_matrix()
    orig_b = Vector(bloc(center_lm))

    def _arc_pt_lm(rad, ang, y_off=0.0):
        # Local horizontal circle in Blender XY: (rad*cos, rad*sin, y_off)
        pb = orig_b + rot_m @ Vector((rad * math.cos(ang), rad * math.sin(ang), y_off))
        return (pb.x, pb.z, -pb.y)

    # 1. Armored solid beveled alloy section (start_ang .. solid_end)
    bm = bmesh.new()
    rings = []
    for i in range(n_solid + 1):
        t = i / float(n_solid)
        th = start_ang + (solid_end - start_ang) * t
        c, s = math.cos(th), math.sin(th)
        # Gradual taper toward unfinished leading end
        sw = width_r * (1.0 - 0.30 * t)
        sh = thick_h * (1.0 - 0.25 * t)
        # 8-vertex stepped chamfered girder cross-section
        hw, hh = sw * 0.5, sh * 0.5
        ch = min(hw, hh) * 0.34
        prof = [
            (-hw + ch, -hh), (hw - ch, -hh),
            (hw, -hh + ch), (hw, hh - ch),
            (hw - ch, hh), (-hw + ch, hh),
            (-hw, hh - ch), (-hw, -hh + ch),
        ]
        rings.append([
            bm.verts.new(((radius + dr) * c, (radius + dr) * s, dz))
            for (dr, dz) in prof
        ])

    m = len(rings[0])
    for i in range(n_solid):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    _finish_bm(
        hull, f'{name}-solid', bm, mats['hull'], loc=center_lm, rot=rot_euler,
        color=alloy_col, role='panel', ao_grad=0.18, uv_scale=0.08,
    )

    # Structural antique-bronze transverse ribs gripping the armored arc
    n_ribs = 9 if detail >= 3 else (6 if detail == 2 else 3)
    for ri in range(n_ribs):
        t = (ri + 0.5) / float(n_ribs)
        th = start_ang + (solid_end - start_ang) * t
        sw = width_r * (1.0 - 0.30 * t) * 1.18
        sh = thick_h * (1.0 - 0.25 * t) * 1.18
        pt_lm = _arc_pt_lm(radius, th, 0.0)
        r_rib = (rot_m @ Matrix.Rotation(th, 3, 'Z')).to_euler('XYZ')
        box(
            hull, f'{name}-rib-{ri}', pt_lm, (sw, sh, 0.58), mats['hull'],
            color=bronze_col if ri % 2 == 0 else BRONZE_BRIGHT, role='accent',
            bevel=0.05, segments=1, rot_euler=r_rib,
        )

    # Glowing inner conduit trace along the armored arc stopping at the incomplete shear
    torus_arc(
        emissive, f'{name}-glow', center_lm, radius - width_r * 0.52, 0.16,
        mats['emissive'], arc_rad=(solid_end - start_ang) * 0.94,
        major_segs=max(10, n_solid), minor_segs=5, color=glow_col, role='emissive',
        rot_euler=(rot_m @ Matrix.Rotation(start_ang + 0.04, 3, 'Z')).to_euler('XYZ'),
    )

    # 2. Open Skeletal Lattice Girder Continuation (solid_end .. end_ang)
    # Four parallel chord rails trailing off at staggered unfinished lengths + cross-bracing
    chord_offs = [
        (-width_r * 0.34, -thick_h * 0.34, 1.00),
        (width_r * 0.34, -thick_h * 0.34, 0.86),
        (width_r * 0.34, thick_h * 0.34, 0.68),
        (-width_r * 0.34, thick_h * 0.34, 0.92),
    ]
    prev_ring = None
    for si in range(n_skel + 1):
        u = si / float(n_skel)
        th = solid_end + (end_ang - solid_end) * u
        cur_pts = []
        for ci, (dr, dz, max_u) in enumerate(chord_offs):
            if u <= max_u + 0.02:
                cur_pts.append(_arc_pt_lm(radius + dr * (1.0 - 0.25 * u), th, dz * (1.0 - 0.25 * u)))
            else:
                cur_pts.append(None)
        if prev_ring is not None:
            for ci in range(4):
                if prev_ring[ci] is not None and cur_pts[ci] is not None:
                    strut(
                        hull, f'{name}-ch-{si}-{ci}', prev_ring[ci], cur_pts[ci],
                        0.28, mats['hull'],
                        color=bronze_col if ci % 2 == 0 else ALLOY_DARK, role='trim', sides=4,
                    )
            # Transverse & diagonal truss bracing where chords are present
            if detail >= 2:
                for ci in range(4):
                    c2 = (ci + 1) % 4
                    if cur_pts[ci] is not None and cur_pts[c2] is not None:
                        strut(
                            hull, f'{name}-br-{si}-{ci}', cur_pts[ci], cur_pts[c2],
                            0.18, mats['hull'], color=alloy_col, role='panel', sides=4,
                        )
                    if prev_ring[ci] is not None and cur_pts[c2] is not None and (si + ci) % 2 == 0:
                        strut(
                            hull, f'{name}-dg-{si}-{ci}', prev_ring[ci], cur_pts[c2],
                            0.14, mats['hull'], color=BRONZE_DARK, role='accent', sides=4,
                        )
        prev_ring = cur_pts


def _floating_pylon(hull, emissive, field, name, loc, core_loc, scale, rot_euler,
                    mats, stone_col, alloy_col, bronze_col, detail, kind=0):
    """Suspended floating assembly pylon frozen mid-placement toward the becoming-core."""
    if kind % 3 == 0:
        # Armored alloy hull cassette with bronze docking clamps
        box(
            hull, f'{name}-body', loc, (4.8 * scale, 2.4 * scale, 3.2 * scale),
            mats['hull'], color=alloy_col, role='panel',
            bevel=0.12, segments=2 if detail >= 2 else 1, rot_euler=rot_euler, ao_grad=0.18,
        )
        box(
            hull, f'{name}-trim', loc, (5.2 * scale, 0.55 * scale, 3.6 * scale),
            mats['hull'], color=bronze_col, role='accent',
            bevel=0.05, segments=1, rot_euler=rot_euler,
        )
    elif kind % 3 == 1:
        # Half-carved stone-and-bronze keystone block
        box(
            hull, f'{name}-stone', loc, (3.4 * scale, 5.2 * scale, 2.6 * scale),
            mats['hull'], color=stone_col, role='hull',
            bevel=0.14, segments=2 if detail >= 2 else 1, rot_euler=rot_euler, ao_grad=0.22,
        )
        box(
            hull, f'{name}-collar', loc, (3.7 * scale, 0.72 * scale, 2.9 * scale),
            mats['hull'], color=BRONZE_BRIGHT, role='accent',
            bevel=0.05, segments=1, rot_euler=rot_euler,
        )
    else:
        # Open lattice truss segment drifting into alignment
        rot_m = Euler(rot_euler, 'XYZ').to_matrix()
        pb = Vector(bloc(loc))
        p0_b = pb + rot_m @ Vector((-3.2 * scale, 0.0, 0.0))
        p1_b = pb + rot_m @ Vector((3.2 * scale, 0.0, 0.0))
        truss_span(
            hull, f'{name}-truss',
            (p0_b.x, p0_b.z, -p0_b.y), (p1_b.x, p1_b.z, -p1_b.y),
            1.6 * scale, 1.4 * scale, 3 if detail >= 2 else 2, 0.16,
            mats['hull'], color=alloy_col, role='panel', detail=detail,
        )

    # Luminous positioning beacon node & whisper-thin alignment filament toward core
    crystal_shard(
        emissive, f'{name}-node', loc, 0.36 * scale, 1.35 * scale,
        mats['emissive'], sides=5, color=PALETTE['emissive'], role='emissive',
        rot_euler=rot_euler,
    )
    if detail >= 2:
        # Gossamer alignment ray pointing 42% of the way toward core
        p_a = Vector(loc)
        p_b = p_a.lerp(Vector(core_loc), 0.42)
        strut(
            field, f'{name}-ray', p_a, p_b, 0.11, mats['field'],
            color=VIOLET_DEEP, role='field', sides=4,
        )


def build(buckets, mats, detail):
    hull = buckets['hull']
    emissive = buckets['emissive']
    glaze = buckets['glaze']
    field = buckets['field']
    spin_hull = buckets['spin_hull']
    spin_emissive = buckets['spin_emissive']
    spin_glaze = buckets['spin_glaze']
    spin_field = buckets['spin_field']

    hull_mat = mats['hull']
    emit_mat = mats['emissive']
    glaze_mat = mats['glaze']
    field_mat = mats['field']

    stone_col = PALETTE['base']
    alloy_col = PALETTE['panel']
    bronze_col = PALETTE['accent']
    emit_col = PALETTE['emissive']
    stone_ladder = weather_ladder(stone_col)

    anchors = {}
    core_loc = (0.0, 18.5, 0.0)

    # =========================================================================
    # 1. OPEN STONE ARMATURE. The bronze return spars stop partway around
    # an exposed assembly spindle, mirroring the unfinished arc above.
    # =========================================================================
    oct_prism(hull, 'unf-well', (0, 4.05, 0), 4.7, 7.15, 6.45, hull_mat,
              color=stone_col, bevel=.18, segments=1)
    oct_prism(hull, 'unf-spindle', (0, -2.7, 0), 2.1, 4.7, 7.25, hull_mat,
              color=alloy_col, bevel=.14, segments=1)
    ring_tube(hull, 'unf-spindle-brace', (0, -5.68, 0), 2.58, .95, .91,
              hull_mat, color=bronze_col, segs=12, bevel=.12)
    crystal_shard(glaze, 'unf-exposed-glass', (0, -8.6, 0), 2.3, 10.8,
                  glaze_mat, color=VIOLET_PALE)
    crystal_shard(emissive, 'unf-exposed-feed', (0, -8.6, 0), .85, 9.4,
                  emit_mat, color=VIOLET_DEEP, role='emissive')
    torus_arc(hull, 'unf-lower-girder', (0, -.5, 0), 11.3, .9, hull_mat,
              arc_rad=math.pi * 1.62, major_segs=30 if detail >= 2 else 18,
              minor_segs=8, color=bronze_col, rot_y=.3)
    # Antique bronze fusion collar where ancient stone gives way to unknown alloy
    oct_prism(
        hull, 'unf-bronze-collar', (0.0, 7.6, 0.0), 7.2, 7.4, 1.05, hull_mat,
        color=bronze_col, role='accent', bevel=0.10, segments=2 if detail >= 2 else 1,
    )
    # Four corner anchor monolith piers jutting outward (two intact, two sheared mid-construction)
    for i in range(4):
        ang = math.tau * (i / 4.0) + math.pi * 0.25
        c, s = math.cos(ang), math.sin(ang)
        pier_h = 15.5 if i in (0, 2) else 10.2
        carved_monolith(
            hull, f'unf-pier-{i}', (c * 11.2, -1.2, s * 11.2),
            4.2, pier_h, 3.6, hull_mat,
            color=stone_col if i % 2 == 0 else stone_ladder['worn'],
            relief_color=bronze_col, role='hull', taper=0.76,
            bands=3 if detail >= 2 else 1, chisel=0.12, seed=44500 + i * 19,
            rot_y=-ang, detail=detail,
        )
        # Extend each stone along its grain; tie the opposite intact pair
        # back to the spindle. The other two have exposed sockets.
        fractured_spur(hull, f'unf-pier-fracture-{i}', (c * 11.2, -.7, s * 11.2),
                       4.86, 4.12, (8.2, 4.4, 10.6, 6.1)[i], hull_mat,
                       stone_ladder['worn'], 44561 + i * 13, rot_y=-ang)
        truss_span(hull, f'unf-span-{i}', (c * 4.6, 3.7, s * 4.6),
                   (c * 10.5, 1.15, s * 10.5), 1.42, 1.4,
                   4 if detail >= 2 else 2, .28, hull_mat, color=bronze_col, detail=detail)
        if i in (0, 2):
            for j in (-1, 1):
                strut(hull, f'unf-under-tie-{i}-{j}',
                      (c * 9.95 - s * j, -1.2, s * 9.95 + c * j),
                      (c * 2.56 - s * j, -5.72, s * 2.56 + c * j),
                      .47, hull_mat, color=BRONZE_BRIGHT, sides=4)
        # Alloy transition shoe bolted onto each stone pier
        box(
            hull, f'unf-pier-shoe-{i}', (c * 11.0, pier_h - 1.0, s * 11.0),
            (3.6, 2.2, 3.2), hull_mat, color=alloy_col, role='panel',
            bevel=0.10, segments=1, rot_y=-ang,
        )
        # Unfinished vertical scaffolding stubs rising from the two shorter piers
        if i in (1, 3):
            truss_span(
                hull, f'unf-pier-stub-{i}',
                (c * 11.0, pier_h, s * 11.0),
                (c * 13.8, pier_h + 7.2, s * 13.8),
                1.6, 1.6, 4 if detail >= 2 else 2, 0.16, hull_mat,
                color=bronze_col, role='accent', detail=detail,
            )

    # Central stepped stone well beneath the suspended core
    oct_prism(
        emissive, 'unf-well-glow', (0.0, 8.2, 0.0), 4.2, 3.6, 0.35, emit_mat,
        color=VIOLET_DEEP, role='emissive',
    )

    # =========================================================================
    # 2. COLOSSAL INCOMPLETE CANTILEVERED METAL ARCS (~64 u SWEEPING SPAN)
    # =========================================================================
    # Primary Grand Sweeping Cantilever Arc (r = 29.5 u -> ~62–64 u span!)
    _cantilever_girder_arc(
        hull, emissive, 'unf-arc-grand', (0.0, 17.0, 0.0),
        radius=29.5, start_ang=math.radians(-42.0), end_ang=math.radians(176.0),
        solid_frac=0.68, width_r=3.6, thick_h=2.5,
        rot_euler=brot_xyz(rx=math.radians(34.0), ry=math.radians(18.0), rz=math.radians(-12.0)),
        mats=mats, alloy_col=alloy_col, bronze_col=bronze_col, glow_col=emit_col,
        detail=detail,
    )

    # Counter-Cantilevered Secondary Incomplete Arc (r = 23.5 u, tilted opposite)
    _cantilever_girder_arc(
        hull, emissive, 'unf-arc-counter', (0.0, 18.0, 0.0),
        radius=23.5, start_ang=math.radians(130.0), end_ang=math.radians(295.0),
        solid_frac=0.62, width_r=2.9, thick_h=2.05,
        rot_euler=brot_xyz(rx=math.radians(-42.0), ry=math.radians(-24.0), rz=math.radians(16.0)),
        mats=mats, alloy_col=ALLOY_DARK, bronze_col=BRONZE_BRIGHT, glow_col=VIOLET_DEEP,
        detail=detail,
    )

    # Broken Inner Structural Ring Fragment sweeping overhead (r = 16.5 u)
    _cantilever_girder_arc(
        hull, emissive, 'unf-arc-inner', (0.0, 20.5, 0.0),
        radius=16.5, start_ang=math.radians(-125.0), end_ang=math.radians(25.0),
        solid_frac=0.58, width_r=1.85, thick_h=1.45,
        rot_euler=brot_xyz(rx=math.radians(58.0), ry=math.radians(32.0), rz=math.radians(8.0)),
        mats=mats, alloy_col=alloy_col, bronze_col=bronze_col, glow_col=VIOLET_PALE,
        detail=detail,
    )

    # Heavy cantilevered diagonal lattice struts anchoring the grand arcs down into the stone piers
    anchor_struts = [
        ((7.9, 14.0, 7.9), (18.4, 21.8, 12.6)),
        ((-7.9, 14.0, -7.9), (-17.2, 23.2, -11.4)),
    ]
    for ai, (p0, p1) in enumerate(anchor_struts):
        truss_span(
            hull, f'unf-anchor-truss-{ai}', p0, p1, 1.85, 1.65,
            5 if detail >= 2 else 3, 0.20, hull_mat,
            color=alloy_col if ai == 0 else bronze_col, role='panel', detail=detail,
        )

    # =========================================================================
    # 3. SUSPENDED FLOATING ASSEMBLY PYLONS FROZEN MID-PLACEMENT
    # =========================================================================
    pylon_specs = [
        # (loc, scale, rot_xyz_deg, kind)
        ((-27.5, 24.5, 9.5), 1.15, (18, 42, -26), 0),
        ((-19.0, 32.8, -14.2), 1.00, (-24, 115, 32), 2),
        ((26.8, 13.5, -14.5), 1.12, (28, -55, 19), 1),
        ((21.5, 29.4, 15.8), 0.96, (-34, -120, -22), 0),
        ((4.5, 35.6, -18.5), 0.92, (42, 22, 18), 2),
        ((-12.5, 10.2, 24.5), 1.06, (-15, 78, -38), 1),
        ((14.8, 8.8, 22.0), 0.88, (22, -88, 28), 0),
    ]
    n_pylons = len(pylon_specs) if detail >= 2 else 4
    for pi in range(n_pylons):
        ploc, psc, prd, pkind = pylon_specs[pi]
        prot = brot_xyz(math.radians(prd[0]), math.radians(prd[1]), math.radians(prd[2]))
        _floating_pylon(
            hull, emissive, field, f'unf-pylon-{pi}', ploc, core_loc,
            psc, prot, mats, stone_col, alloy_col, bronze_col, detail, kind=pkind,
        )

    # =========================================================================
    # 4. SLOWLY SPINNING SUSPENDED GEOMETRIC BECOMING-CORE (spin_*)
    # =========================================================================
    cx, cy, cz = core_loc
    # Interlocking beveled octahedral / cubic alloy & bronze gimbal rings
    torus_arc(
        spin_hull, 'unf-core-ring-a', core_loc, 7.6, 0.44, hull_mat,
        arc_rad=math.tau, major_segs=28 if detail >= 2 else 16, minor_segs=8 if detail >= 2 else 6,
        color=bronze_col, role='accent',
        rot_euler=brot_xyz(rx=math.radians(52.0), ry=0.0, rz=math.radians(18.0)),
    )
    torus_arc(
        spin_hull, 'unf-core-ring-b', core_loc, 6.2, 0.38, hull_mat,
        arc_rad=math.tau, major_segs=24 if detail >= 2 else 14, minor_segs=6,
        color=alloy_col, role='panel',
        rot_euler=brot_xyz(rx=math.radians(-48.0), ry=math.radians(40.0), rz=math.radians(-24.0)),
    )
    # Suspended geometric bronze/alloy corner brackets orbiting the core
    for bi in range(6):
        ang = math.tau * (bi / 6.0)
        bx = cx + math.cos(ang) * 5.2
        by = cy + (1.8 if bi % 2 == 0 else -1.8)
        bz = cz + math.sin(ang) * 5.2
        box(
            spin_hull, f'unf-core-node-{bi}', (bx, by, bz),
            (1.15, 2.2, 0.85), hull_mat,
            color=BRONZE_BRIGHT if bi % 2 == 0 else alloy_col, role='accent',
            bevel=0.08, segments=1,
            rot_euler=brot_xyz(rx=0.35 if bi % 2 == 0 else -0.35, ry=-ang, rz=0.25),
        )
    # Faceted crystalline glaze shell & glowing violet-white becoming-core crystal
    crystal_shard(
        spin_glaze, 'unf-core-shell', core_loc, 3.85, 9.2, glaze_mat,
        sides=8 if detail >= 2 else 6, color=VIOLET_PALE, role='glaze',
    )
    crystal_shard(
        spin_emissive, 'unf-core-heart', core_loc, 2.45, 6.4, emit_mat,
        sides=8 if detail >= 2 else 6, color=emit_col, role='emissive',
    )
    # Three interlocking luminous geometric field orbits around the becoming-core
    for fi, (fr, tr, rx_d, ry_d, fcol) in enumerate([
        (8.8, 0.14, 24.0, 12.0, emit_col),
        (7.1, 0.12, -64.0, 48.0, VIOLET_DEEP),
        (5.4, 0.10, 78.0, -35.0, VIOLET_PALE),
    ]):
        torus_arc(
            spin_field, f'unf-core-field-{fi}', core_loc, fr, tr, field_mat,
            arc_rad=math.tau, major_segs=26 if detail >= 2 else 14, minor_segs=5,
            color=fcol, role='field',
            rot_euler=brot_xyz(rx=math.radians(rx_d), ry=math.radians(ry_d), rz=0.0),
        )

    # =========================================================================
    # 5. FX ANCHOR & METADATA
    # =========================================================================
    fx_anchor(anchors, 'CORE', core_loc)

    return {
        'fx_anchors': anchors,
        'spin_origin': core_loc,
        'spin_pivot': core_loc,
        'spin_axis': 'y',
        'spin_speed': 0.18,
        'hull_metallic': 0.46,
        'hull_roughness': 0.52,
        'emissive_strength': 2.4,
    }
