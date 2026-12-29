"""The First Garden (th_first_garden) — The Hush Hero Monument (~38 u diameter).

Lore:
  "The stones from Hollow Reach were not taken rimward. They were brought home.
   The garden here is older — and it is not empty."

Sculptural signature:
  - Heptagonal cold weathered basalt sanctuary ring (~38 u outer diameter) with
    seven split basalt roots and carved inlays.
  - 6 ancient sculpted monoliths seated into sockets 1..6; the 7th socket
    (facing coreward -Z) is DELIBERATELY EMPTY with displaced wedge shims.
  - Dark-stone seed pod at center cradling an impossible,
    softly luminescent crystalline/organic heart-bloom (faceted crystal crown,
    sweeping opalescent glaze petals, and glowing core).
  - Runtime FX anchor: RIMWARD_FX_ANCHOR_BLOOM.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

from landmark_kit import (
    bloc, brot_y, brot_xyz, rng, weather_hex, weather_ladder, mix_hex,
    apply_box_uv, fx_anchor,
    box, prism, hex_prism, oct_prism, carved_monolith,
    ring_tube, crystal_shard, fractured_spur,
)

PALETTE = {
    'base': '#34323D',      # ancient cold weathered basalt
    'panel': '#5C586C',     # carved pale-stone inlay
    'accent': '#7E7A94',    # lunar stone trim
    'emissive': '#D6C8F5',  # pale opalescent violet-white bloom core
}

BLOOM_TEAL = '#A2D8D0'
BLOOM_PEARL = '#C6ECE6'
BLOOM_VIOLET = '#D6C8F5'
BASIN_GLASS = '#3E5B66'


def _finish_bm(parts, name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0),
               color=None, role='hull', ao_grad=0.0, uv_scale=0.12):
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


def _bloom_petal(parts, name, loc, length, max_width, thickness, curl_rad, yaw,
                 mat, color, role='glaze', detail=3):
    """Sculpted curved crystalline-organic petal arching outward from the heart."""
    u_steps = 8 if detail >= 3 else (6 if detail == 2 else 4)
    bm = bmesh.new()
    rings = []
    # Cross-section: 4-vertex diamond-lens profile (midrib ridge + sharp petal margins)
    for i in range(u_steps + 1):
        t = i / float(u_steps)
        # Graceful outward flare then upward/outward curl
        s_len = length * t
        ang = curl_rad * (t ** 1.35)
        # Radial distance r and height z in Blender local space (petals flare along +X, rise along +Z)
        r = s_len * math.sin(0.28 + ang)
        z = s_len * math.cos(0.28 + ang)
        # Width profile: narrow stem -> lush waist at t=0.45 -> pointed apex
        w = max(0.03, max_width * math.sin(math.pi * (t ** 0.78)))
        thk = max(0.02, thickness * (1.0 - 0.72 * t))
        # Local normal perpendicular to petal tangent
        tx = math.sin(0.28 + ang)
        tz = math.cos(0.28 + ang)
        nx, nz = tz, -tx
        # 4 vertices around diamond cross-section: outer spine, +Y edge, inner spine, -Y edge
        v0 = bm.verts.new((r + nx * thk, 0.0, z + nz * thk))
        v1 = bm.verts.new((r, w * 0.5, z))
        v2 = bm.verts.new((r - nx * thk * 0.85, 0.0, z - nz * thk * 0.85))
        v3 = bm.verts.new((r, -w * 0.5, z))
        rings.append((v0, v1, v2, v3))

    for i in range(u_steps):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(4):
            j2 = (j + 1) % 4
            bm.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    return _finish_bm(
        parts, name, bm, mat, loc=loc, rot=brot_y(yaw),
        color=color, role=role, ao_grad=0.12, uv_scale=0.18,
    )


def _socket_cradle(hull, emissive, name, cx, cz, inward_yaw, is_empty,
                   mats, ladder, inlay_col, detail):
    """Split basalt socket for one of the 7 sanctuary positions."""
    hull_mat = mats['hull']
    emit_mat = mats['emissive']
    # Upper lip of the root
    oct_prism(
        hull, f'{name}-lip', (cx, -0.35, cz), 2.85, 3.58, 1.1, hull_mat,
        color=ladder['recess'], role='recess', bevel=0.10, segments=1,
        rot_y=inward_yaw, ao_grad=0.25,
    )
    # 6/8 segmented collar curb blocks framing the socket well
    n_seg = 6 if detail >= 2 else 4
    ring_r = 2.85
    for si in range(n_seg):
        th = inward_yaw + math.tau * (si / float(n_seg)) + math.pi / float(n_seg)
        sx = cx + math.cos(th) * ring_r
        sz = cz + math.sin(th) * ring_r
        box(
            hull, f'{name}-curb-{si}', (sx, 0.58, sz),
            (1.15, 0.92, 2.05), hull_mat,
            color=ladder['worn'] if si % 2 == 0 else PALETTE['base'], role='hull',
            bevel=0.07, segments=2 if detail >= 3 else 1, rot_y=-th, ao_grad=0.20,
        )
    # Carved pale-stone inward pointer chevron
    nx = -math.sin(inward_yaw)
    nz = -math.cos(inward_yaw)
    # Note: inward direction from (cx, cz) to (0, 0)
    inv_len = max(1e-4, math.hypot(cx, cz))
    ix, iz = -cx / inv_len, -cz / inv_len
    dir_yaw = math.atan2(ix, iz)
    box(
        hull, f'{name}-chevron', (cx + ix * 3.55, 0.36, cz + iz * 3.55),
        (1.45, 0.32, 1.85), hull_mat,
        color=inlay_col, role='panel', bevel=0.05, segments=1, rot_y=dir_yaw,
    )

    if is_empty:
        # Deliberately empty 7th socket: sunken dark recessed floor + faint memory inlay
        # + two small displaced stone wedge shims resting askew on the socket rim
        box(
            hull, f'{name}-empty-floor', (cx, 0.16, cz), (2.4, 0.22, 2.0), hull_mat,
            color=weather_hex(PALETTE['base'], 3), role='recess',
            bevel=0.04, segments=1, rot_y=dir_yaw,
        )
        # Pale-stone empty-footprint inlay border
        for side in (-1.0, 1.0):
            box(
                hull, f'{name}-inlay-{int(side > 0)}',
                (cx + side * 1.15, 0.30, cz), (0.22, 0.12, 1.95), hull_mat,
                color=inlay_col, role='trim', bevel=0.02, segments=1, rot_y=dir_yaw,
            )
        # Two displaced wedge shims left behind when the Hollow Reach stone was lifted
        box(
            hull, f'{name}-shim-a', (cx - 1.75, 0.58, cz + 1.45),
            (0.95, 0.42, 0.58), hull_mat, color=inlay_col, role='panel',
            bevel=0.04, segments=1, rot_euler=brot_xyz(rx=0.14, ry=0.65, rz=-0.18),
        )
        box(
            hull, f'{name}-shim-b', (cx + 1.85, 0.52, cz - 0.95),
            (0.82, 0.36, 0.52), hull_mat, color=ladder['worn'], role='worn',
            bevel=0.04, segments=1, rot_euler=brot_xyz(rx=-0.12, ry=-0.82, rz=0.15),
        )
        # Subtle faint opalescent memory hairline along the empty socket floor
        box(
            emissive, f'{name}-memory-slit', (cx, 0.30, cz),
            (0.16, 0.08, 1.75), emit_mat, color=BLOOM_TEAL, role='emissive',
            bevel=0.01, segments=1, rot_y=dir_yaw,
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
    inlay_col = PALETTE['panel']
    trim_col = PALETTE['accent']
    emit_col = PALETTE['emissive']
    ladder = weather_ladder(base_col)
    rand = rng(44002)

    anchors = {}

    # =========================================================================
    # 1. HEPTAGONAL SANCTUARY RING & 7 SOCKETS (~38 u outer diameter)
    # =========================================================================
    n_sites = 7
    ring_r = 16.5

    # Broken pale inlays follow the heptagon, each in a different plane.
    # The gap facing coreward remains clear under the missing stone.
    for i in range(n_sites):
        a = -math.pi * .5 + math.tau * (i + .5) / n_sites
        height = (.85, -1.5, -.35, 1.2, -1.15, .2, -.75)[i]
        mx, mz = math.cos(a) * 15.2, math.sin(a) * 15.2
        rot = brot_xyz(rx=.26, ry=-a - math.pi * .5, rz=.19 * (-1)**i)
        box(hull, f'fg-inlay-{i}', (mx, height, mz), (6.4, .82, 1.65), hull_mat,
            color=inlay_col, bevel=.14, segments=1, rot_euler=rot)
        if detail >= 2:
            fractured_spur(hull, f'fg-arch-{i}', (mx, height, mz),
                           5.8, 1.64, 2.8 + (i % 3) * .6, hull_mat, base_col,
                           44250 + i, rot_euler=rot)

    # 7 Sunken polygonal sockets: site 0 sits at (0, -ring_r) facing coreward (-Z)
    monolith_heights = [0.0, 21.5, 24.8, 19.2, 25.6, 20.8, 23.4]
    for i in range(n_sites):
        # Site 0 at (0, -ring_r) -> angle = -pi/2 in XZ where x=cos, z=sin
        ang = -math.pi * 0.5 + math.tau * (i / float(n_sites))
        cx = math.cos(ang) * ring_r
        cz = math.sin(ang) * ring_r
        inward_yaw = math.atan2(-cx, -cz)
        is_empty = (i == 0)

        _socket_cradle(
            hull, emissive, f'fg-sock-{i}', cx, cz, inward_yaw, is_empty,
            mats, ladder, inlay_col, detail,
        )

        # Unequal, paired root tips carry the vein down each stone. The
        # missing seventh has a shallow, visibly snapped root.
        length = (3.6, 9.8, 6.7, 11.2, 8.4, 6.2, 9.1)[i]
        fractured_spur(hull, f'fg-root-{i}', (cx, -.48, cz), 5.78, 5.65,
                       length, hull_mat, base_col if i % 2 else ladder['worn'],
                       44280 + 29 * i, rot_y=inward_yaw)
        if not is_empty:
            nx, nz = math.cos(ang), math.sin(ang)
            crystal_shard(glaze, f'fg-root-glass-{i}',
                          (cx + nx * 1.55, -length * .41, cz + nz * 1.55), .95, length * .83,
                          glaze_mat, color=BLOOM_TEAL, rot_euler=brot_xyz(ry=-ang, rz=-.22))
            if detail >= 2:
                fractured_spur(hull, f'fg-root-cleft-{i}',
                               (cx - nz * 1.8, -.5, cz + nx * 1.8),
                               2.15, 3.7, length * .7, hull_mat, inlay_col, 44400 + i,
                               rot_y=inward_yaw)

        if is_empty:
            continue

        # Sculpted ancient carved monolith seated in sockets 1..6
        mh = monolith_heights[i]
        mw = 3.2 + (i % 3) * 0.38
        md = 2.4 + ((i + 1) % 2) * 0.42
        # Gentle ceremonial inward lean toward center (0, 0, 0)
        lean = 0.055 + (i % 3) * 0.015
        # Local +Z of monolith faces inward when rot_y = inward_yaw.
        # Compute lean around axis perpendicular to inward direction:
        rot_m = Euler(brot_y(inward_yaw), 'XYZ').to_matrix() @ Euler((lean, 0.0, 0.0), 'XYZ').to_matrix()
        rot_e = rot_m.to_euler('XYZ')

        carved_monolith(
            hull, f'fg-monolith-{i}', (cx, 0.35, cz), mw, mh, md, hull_mat,
            color=base_col if i % 2 == 1 else ladder['worn'],
            relief_color=inlay_col, role='hull',
            taper=0.66, bands=3 if detail >= 2 else 2, chisel=0.14,
            seed=44200 + i * 31, rot_euler=rot_e, detail=detail,
        )

        # Carved pale-stone vertical inlay panel & soft luminescent inner sanctuary vein
        up_vec = rot_m @ Vector((0.0, 0.0, 1.0))      # Blender +Z = landmark +Y
        fwd_vec = rot_m @ Vector((0.0, -1.0, 0.0))    # Blender -Y = landmark +Z (inward face)
        base_b = Vector(bloc((cx, 0.35, cz)))

        if detail >= 2:
            # Pale-stone vertical stele inlay slab on inward face
            mid_b = base_b + up_vec * (mh * 0.48) + fwd_vec * (md * 0.44)
            mid_lm = (mid_b.x, mid_b.z, -mid_b.y)
            box(
                hull, f'fg-inlay-{i}', mid_lm, (mw * 0.46, mh * 0.62, 0.24), hull_mat,
                color=inlay_col, role='panel', bevel=0.04, segments=1, rot_euler=rot_e,
            )
            # Crown pale-stone shoulder fins
            cap_b = base_b + up_vec * (mh * 0.86)
            cap_lm = (cap_b.x, cap_b.z, -cap_b.y)
            box(
                hull, f'fg-crown-{i}', cap_lm, (mw * 0.82, 0.65, md * 0.82), hull_mat,
                color=trim_col, role='trim', bevel=0.06, segments=1, rot_euler=rot_e,
            )

        # Fine recessed opalescent rune channel on the inward face
        slit_b = base_b + up_vec * (mh * 0.50) + fwd_vec * (md * 0.50)
        slit_lm = (slit_b.x, slit_b.z, -slit_b.y)
        box(
            emissive, f'fg-vein-{i}', slit_lm, (0.20, mh * 0.52, 0.14), emit_mat,
            color=BLOOM_TEAL if i % 2 == 0 else BLOOM_VIOLET, role='emissive',
            bevel=0.02, segments=1, rot_euler=rot_e,
        )

        # Small basalt talus stones around socket base (lod0/lod1)
        if detail >= 2:
            for ti in range(2):
                tang = ang + (ti - 0.5) * 0.24
                tr = ring_r + 2.6 + rand() * 1.4
                box(
                    hull, f'fg-talus-{i}-{ti}',
                    (math.cos(tang) * tr, 0.55, math.sin(tang) * tr),
                    (1.2 + rand() * 0.7, 0.9 + rand() * 0.6, 1.0 + rand() * 0.6),
                    hull_mat, color=ladder['recess'], role='recess',
                    bevel=0.12, segments=1,
                    rot_euler=brot_xyz(rx=rand() * 0.3, ry=rand() * 3.1, rz=rand() * 0.3),
                )

    # =========================================================================
    # 2. SEVEN-PART SEED POD. Inverted calyx echoes the bloom above.
    # =========================================================================
    prism(hull, 'fg-seed-shell', (0, 2.18, 0), 6.7, 4.55, 3.96, 7, hull_mat,
          color=base_col, bevel=.14, segments=1, rot_y=math.pi / 7)
    prism(hull, 'fg-seed-taper', (0, -2.48, 0), 1.7, 6.7, 5.42, 7, hull_mat,
          color=ladder['worn'], bevel=.10, segments=1, rot_y=math.pi / 7)
    crystal_shard(glaze, 'fg-seed-glass', (0, -6.62, 0), 2.34, 9.72,
                  glaze_mat, sides=7, color=BLOOM_TEAL)
    crystal_shard(emissive, 'fg-seed-core', (0, -6.54, 0), .91, 7.82,
                  emit_mat, sides=7, color=BLOOM_PEARL, role='emissive')
    for i in range(n_sites):
        a = math.tau * i / n_sites
        # Curve from the underside towards the light, leaving open slits.
        _bloom_petal(hull, f'fg-sepal-{i}', (0, -12.2, 0),
                     length=13.7, max_width=2.82, thickness=.6, curl_rad=.21,
                     yaw=a, mat=hull_mat, color=inlay_col, role='hull', detail=detail)
    # Raised pale-stone sanctuary basin lip
    ring_tube(
        hull, 'fg-basin-rim', (0.0, 4.35, 0.0), 4.25, 0.75, 0.62, hull_mat,
        color=inlay_col, role='panel', segs=21 if detail >= 2 else 14, bevel=0.08,
    )
    # Still opalescent reflective pool plate nestled in the basin
    prism(
        glaze, 'fg-basin-pool', (0.0, 4.18, 0.0), 3.9, 3.9, 0.16, 14 if detail >= 2 else 7,
        glaze_mat, color=BASIN_GLASS, role='glaze',
    )
    # 7 Carved stone calyx root-ribs rising out of the basin to cradle the heart-bloom
    for i in range(7):
        ang = -math.pi * 0.5 + math.tau * (i / 7.0)
        _bloom_petal(
            hull, f'fg-calyx-{i}', (0.0, 4.2, 0.0),
            length=4.4, max_width=1.45, thickness=0.38, curl_rad=0.68, yaw=ang,
            mat=hull_mat, color=inlay_col if i % 2 == 0 else base_col,
            role='hull', detail=detail,
        )

    # =========================================================================
    # 3. LUMINESCENT CRYSTALLINE / ORGANIC HEART-BLOOM (y = 4.4..17.2)
    # =========================================================================
    # Outer ring of 7 sweeping opalescent crystal-organic petals (glaze)
    for i in range(7):
        ang = -math.pi * 0.5 + math.tau * (i / 7.0) + math.pi / 7.0
        col = BLOOM_TEAL if i % 2 == 0 else BLOOM_PEARL
        _bloom_petal(
            glaze, f'fg-petal-out-{i}', (0.0, 4.65, 0.0),
            length=6.9, max_width=2.35, thickness=0.28, curl_rad=0.92, yaw=ang,
            mat=glaze_mat, color=col, role='glaze', detail=detail,
        )
    # Inner crown of 7 steeper, taller translucent opalescent petals (glaze)
    for i in range(7):
        ang = -math.pi * 0.5 + math.tau * (i / 7.0)
        col = BLOOM_VIOLET if i % 2 == 0 else BLOOM_PEARL
        _bloom_petal(
            glaze, f'fg-petal-in-{i}', (0.0, 5.15, 0.0),
            length=7.8, max_width=1.65, thickness=0.22, curl_rad=0.42, yaw=ang,
            mat=glaze_mat, color=col, role='glaze', detail=detail,
        )

    # Central crystal_shard spire crown rising out of the bloom heart
    crystal_shard(
        glaze, 'fg-heart-spire-main', (0.0, 10.6, 0.0), 1.45, 11.4, glaze_mat,
        sides=7, color=BLOOM_PEARL, role='glaze',
    )
    n_side_shards = 6 if detail >= 2 else 3
    for i in range(n_side_shards):
        ang = math.tau * (i / float(n_side_shards)) + 0.35
        c, s = math.cos(ang), math.sin(ang)
        crystal_shard(
            glaze, f'fg-heart-shard-{i}', (c * 1.65, 9.2 + (i % 2) * 0.9, s * 1.65),
            0.68, 6.2 + (i % 3) * 1.1, glaze_mat,
            sides=6, color=BLOOM_TEAL if i % 2 == 0 else BLOOM_VIOLET, role='glaze',
            rot_euler=brot_xyz(rx=s * 0.24, ry=ang, rz=-c * 0.24),
        )

    # Softly luminescent inner heart-seed & suspended crystal pollen halo (emissive)
    crystal_shard(
        emissive, 'fg-heart-core', (0.0, 10.1, 0.0), 1.12, 4.2, emit_mat,
        sides=7, color=emit_col, role='emissive',
    )
    if detail >= 2:
        for i in range(7):
            ang = math.tau * (i / 7.0) + 0.22
            r_pol = 3.2 + (i % 2) * 1.1
            py = 11.6 + (i % 3) * 1.65
            crystal_shard(
                emissive, f'fg-pollen-{i}',
                (math.cos(ang) * r_pol, py, math.sin(ang) * r_pol),
                0.24, 1.05, emit_mat, sides=5,
                color=BLOOM_TEAL if i % 2 == 0 else BLOOM_VIOLET, role='emissive',
                rot_euler=brot_xyz(rx=0.35, ry=ang, rz=0.25),
            )

    # Ethereal additive opalescent veil nested around the heart-bloom (field)
    for fi, (fy, fr, fh, fcol) in enumerate([
        (10.0, 3.2, 6.4, BLOOM_TEAL),
        (10.4, 2.2, 8.2, BLOOM_VIOLET),
    ]):
        prism(
            field, f'fg-bloom-veil-{fi}', (0.0, fy, 0.0), fr, fr * 0.55, fh,
            14 if detail >= 2 else 7, field_mat, color=fcol, role='field',
            rot_y=fi * 0.45,
        )

    # =========================================================================
    # 4. FX ANCHOR & METADATA
    # =========================================================================
    fx_anchor(anchors, 'BLOOM', (0.0, 10.2, 0.0))

    return {
        'fx_anchors': anchors,
        'hull_metallic': 0.14,
        'hull_roughness': 0.84,
        'emissive_strength': 2.1,
    }
