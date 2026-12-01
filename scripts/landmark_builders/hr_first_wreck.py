"""The First Wreck — Hollow Reach authored hero landmark (wreck, ~64 u long).

Lore:
    "A wreck field older than the colonies. The hull alloy doesn't match
    any foundry in the rim."

Architectural composition (~64 u long, x in [-32.5, 32.5], span ~22 u):
    1. Graceful swept curved pre-colonial skeletal hull spine lofted as a
       sharp faceted obsidian-alloy keel with split prow & stern mandibles,
       parting around a violently hollowed central core cavity.
    2. 9 sculpted curved alien sickle rib-arches lofted along teardrop cross-
       sections — intact fore & aft, violently peeled and splayed outward
       around the hollowed center, laced with sheared longitudinal stringers
       and faint crystalline interior veins (`glaze`).
    3. Sleek non-human faceted kite/chevron armor plates drifting outward in a
       cohesive frozen debris halo around the ruptured carapace.
    4. Unbroken luminous crystalline-violet hairline spine (`emissive` +
       translucent `glaze` prism sheaths) bisecting the wreck end-to-end
       straight across the empty hollowed core, anchored by
       `RIMWARD_FX_ANCHOR_CORE`.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
import landmark_kit as lk

PALETTE = {
    'base': '#23202C',
    'panel': '#383246',
    'accent': '#4E4560',
    'emissive': '#A890E8',
}

# Pre-colonial iridescent obsidian-slate alloy & crystal-violet hairline spine
OBSIDIAN      = '#23202C'
OBSIDIAN_DEEP = '#16131D'
SLATE_VIOLET  = '#383246'
ALLOY_MID     = '#4E4560'
ALLOY_SHEEN   = '#62577A'
CERAMIC_EDGE  = '#766B92'

GLOW_HAIRLINE = '#A890E8'
GLOW_BRIGHT   = '#DDD0FF'
GLOW_DEEP     = '#7E64C8'
GLAZE_CRYSTAL = '#9680DC'
GLAZE_SHEEN   = '#B4A2EC'

HALF_LEN = 31.8


def _spine_pt(t):
    """Graceful swept S-curved alien spine centerline in landmark space, t in [-1, 1]."""
    x = HALF_LEN * float(t)
    y = 2.45 * math.sin(t * 1.48) - 1.35 * (t * t) + 0.65
    z = 1.95 * math.sin(t * 2.05) + 0.45 * math.cos(t * 1.1)
    return Vector((x, y, z))


def _spine_frame(t):
    """Return orthonormal (tangent, normal_up, binormal_side) in landmark space."""
    dt = 0.01
    p0 = _spine_pt(max(-1.0, t - dt))
    p1 = _spine_pt(min(1.0, t + dt))
    tang = (p1 - p0).normalized()
    ref_up = Vector((0.0, 1.0, 0.0))
    side = tang.cross(ref_up).normalized()
    up = side.cross(tang).normalized()
    return tang, up, side


def _finish_mesh(parts, name, bm, mat, color, role='hull', ao_grad=0.18,
                 loc=(0.0, 0.0, 0.0), rot_euler=(0.0, 0.0, 0.0)):
    """Recalculate outward normals, build mesh object, apply box UVs, and tag."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = lk.bloc(loc)
    obj.rotation_euler = rot_euler
    lk.apply_box_uv(obj, scale=0.10)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    obj['part_col'] = color
    if ao_grad > 0.0:
        obj['ao_grad'] = float(ao_grad)
    parts.append(obj)
    return obj


def _loft_profile(parts, name, samples, prof_2d, mat, color, role='hull', ao_grad=0.18):
    """Loft a closed 2D cross-section along 3D landmark-space frames.

    samples: list of (center_vec3, up_vec3, side_vec3, scale_u, scale_s)
    prof_2d: list of (s, u) pairs around the cross-section.
    """
    if len(samples) < 2:
        return None
    bm = bmesh.new()
    rings = []
    for (ctr, up, side, su, ss) in samples:
        ring = []
        for (ps, pu) in prof_2d:
            p_lm = ctr + side * (ps * ss) + up * (pu * su)
            ring.append(bm.verts.new(lk.bloc((p_lm.x, p_lm.y, p_lm.z))))
        rings.append(ring)

    m = len(prof_2d)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(m):
            j2 = (j + 1) % m
            bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _finish_mesh(parts, name, bm, mat, color, role=role, ao_grad=ao_grad)


def _alien_plate(parts, name, loc, length, width, thick, mat, color,
                 rot_euler, detail=3, role='hull'):
    """Sleek non-human faceted diamond/chevron carapace armor plate."""
    hl = float(length) * 0.5
    hw = float(width) * 0.5
    ht = float(thick) * 0.5
    # Elongated asymmetric alien kite silhouette in Blender (X, Y) extruded in Z
    outline = [
        (-hl, 0.0),
        (-hl * 0.25, hw),
        (hl * 0.45, hw * 0.72),
        (hl, -hw * 0.08),
        (hl * 0.35, -hw * 0.85),
        (-hl * 0.35, -hw * 0.78),
    ]
    bm = bmesh.new()
    top_v = [bm.verts.new((px, py, ht)) for (px, py) in outline]
    bot_v = [bm.verts.new((px, py, -ht)) for (px, py) in outline]
    # Raised central longitudinal spine crest for alien faceted sheen
    crest_a = bm.verts.new((-hl * 0.55, 0.0, ht * 1.85))
    crest_b = bm.verts.new((hl * 0.55, 0.0, ht * 1.65))

    m = len(outline)
    for i in range(m):
        i2 = (i + 1) % m
        bm.faces.new((bot_v[i], bot_v[i2], top_v[i2], top_v[i]))
    bm.faces.new(list(reversed(bot_v)))
    # Faceted crowned upper hull surface meeting the twin ridge vertices
    bm.faces.new((top_v[0], top_v[1], crest_a))
    bm.faces.new((top_v[1], top_v[2], crest_b, crest_a))
    bm.faces.new((top_v[2], top_v[3], crest_b))
    bm.faces.new((top_v[3], top_v[4], crest_b))
    bm.faces.new((top_v[4], top_v[5], crest_a, crest_b))
    bm.faces.new((top_v[5], top_v[0], crest_a))

    if detail >= 3:
        bmesh.ops.bevel(
            bm, geom=list(bm.edges), offset=min(ht * 0.45, 0.06),
            offset_type='OFFSET', segments=1, profile=0.5,
            affect='EDGES', clamp_overlap=True,
        )
    return _finish_mesh(parts, name, bm, mat, color, role=role, ao_grad=0.14,
                        loc=loc, rot_euler=rot_euler)


def _add_skeletal_spine(hull, hmat, detail):
    """Graceful swept curved alien keel spine + split prow/stern mandibles."""
    n_segs = 28 if detail >= 3 else (18 if detail >= 2 else 12)

    # Sharp 6-point faceted obsidian keel cross-section (side, up)
    keel_prof = [
        (0.0, -1.15), (0.85, -0.45), (1.0, 0.35),
        (0.0, 0.72), (-1.0, 0.35), (-0.85, -0.45),
    ]

    # 1. Primary ventral curved skeletal keel running end-to-end (t = -1.0 to +1.0)
    keel_samples = []
    for i in range(n_segs + 1):
        t = -1.0 + 2.0 * (i / float(n_segs))
        ctr = _spine_pt(t)
        _, up, side = _spine_frame(t)
        # Tapering smoothly toward sharp prow/stern, dipping slightly deeper under hollowed core
        env = max(0.18, math.sin(math.acos(max(-0.99, min(0.99, t)))))
        # Ventral offset below centerline so the crystalline hairline floats above it
        v_ctr = ctr - up * (1.85 * env + 0.45)
        su = 0.65 + 1.15 * env
        ss = 0.55 + 1.45 * env
        keel_samples.append((v_ctr, up, side, su, ss))
    _loft_profile(hull, 'alien-keel', keel_samples, keel_prof, hmat,
                  OBSIDIAN, ao_grad=0.22)

    # 2. Split twin dorsal spine flanges — intact fore & aft, violently parted at the core!
    blade_prof = [
        (0.0, -0.65), (0.55, 0.0), (0.28, 0.85), (-0.42, 0.55), (-0.55, -0.20),
    ]
    for side_sign in (-1.0, 1.0):
        # Aft section (-0.98 to -0.22) and Fore section (+0.20 to +0.98)
        for part_tag, t0, t1 in (('aft', -0.96, -0.20), ('fwd', 0.22, 0.96)):
            sub_n = 10 if detail >= 2 else 6
            samps = []
            for i in range(sub_n + 1):
                u = i / float(sub_n)
                t = t0 + (t1 - t0) * u
                ctr = _spine_pt(t)
                _, up, side = _spine_frame(t)
                env = max(0.15, 1.0 - t * t)
                # Flare outward slightly near the central rupture edges
                rupture_flare = 0.0
                if part_tag == 'aft' and u > 0.65:
                    rupture_flare = ((u - 0.65) / 0.35) ** 2 * 2.1
                elif part_tag == 'fwd' and u < 0.35:
                    rupture_flare = ((0.35 - u) / 0.35) ** 2 * 2.4
                p = ctr + up * (2.6 * env + 0.35 + rupture_flare * 0.4) \
                    + side * (side_sign * (0.95 + 1.25 * env + rupture_flare))
                samps.append((p, up, side, 0.55 + 0.65 * env, 0.45 + 0.55 * env))
            _loft_profile(
                hull, f'dorsal-flange-{part_tag}-{int(side_sign)}', samps, blade_prof,
                hmat, SLATE_VIOLET if side_sign > 0 else OBSIDIAN_DEEP, ao_grad=0.18,
            )

    # 3. Sculpted Swept Split Prow (+X) & Stern (-X) Alien Mandibles
    for end_sign, end_tag in ((-1.0, 'stern'), (1.0, 'prow')):
        for fork in (-1.0, 1.0):
            samps = []
            for i in range(6):
                u = i / 5.0
                t = end_sign * (0.86 + u * 0.17)
                ctr = _spine_pt(max(-1.0, min(1.0, t)))
                tang, up, side = _spine_frame(max(-1.0, min(1.0, t)))
                extra_x = end_sign * max(0.0, u - 0.65) * 3.8
                p = ctr + tang * extra_x \
                    + side * (fork * (1.1 + u * 1.85)) \
                    + up * (u * 0.85 * end_sign - 0.25)
                sc = max(0.10, 1.0 - u * 0.88)
                samps.append((p, up, side, 0.72 * sc, 0.58 * sc))
            _loft_profile(
                hull, f'{end_tag}-mandible-{int(fork)}', samps, blade_prof,
                hmat, ALLOY_MID if fork > 0 else SLATE_VIOLET, ao_grad=0.14,
            )


def _add_sculpted_ribs(hull, glaze, hmat, zmat, detail):
    """9 sculpted curved alien rib-arches split violently open around the hollowed core."""
    rand = lk.rng(439501)
    # Faceted sickle-rib cross-section (fore-aft, radial)
    rib_prof = [
        (0.0, -0.75), (0.68, -0.25), (0.52, 0.68),
        (0.0, 0.92), (-0.52, 0.68), (-0.68, -0.25),
    ]
    n_arc = 10 if detail >= 3 else (7 if detail >= 2 else 5)

    # 9 rib stations along the curved spine
    rib_ts = [-0.78, -0.60, -0.41, -0.22, -0.02, 0.18, 0.38, 0.58, 0.76]
    # Radii follow a graceful alien leviathan teardrop envelope
    rib_radii = [3.8, 5.4, 7.1, 8.2, 8.7, 8.4, 7.3, 5.6, 4.1]
    # Core ribs (indices 2..6) are violently peeled/fractured open outward!
    rupture_peel = [0.0, 0.08, 0.42, 0.85, 1.05, 0.92, 0.50, 0.10, 0.0]

    # Store mid-rib points to weave longitudinal alien stringer splines
    stringer_pts = {(-1.0, 0): [], (-1.0, 1): [], (1.0, 0): [], (1.0, 1): []}

    for ri, (t, rad, peel) in enumerate(zip(rib_ts, rib_radii, rupture_peel)):
        ctr = _spine_pt(t)
        tang, up, side = _spine_frame(t)
        col = (OBSIDIAN, SLATE_VIOLET, ALLOY_MID)[ri % 3]

        for side_sign in (-1.0, 1.0):
            # Asymmetric rupture & length shear on core ribs
            asym = (rand() - 0.5) * 0.25 * (1.0 + peel)
            max_ang = math.pi * (0.92 - peel * (0.20 + rand() * 0.18))
            sweep_back = -0.24 * t - side_sign * 0.08

            samps = []
            for k in range(n_arc + 1):
                u = k / float(n_arc)
                # Angle from bottom ventral keel (0) sweeping outward & up over the crown (max_ang)
                phi = u * max_ang
                # Violent outward flare on peeled ribs as u increases
                flare = (u ** 1.8) * peel * (2.85 + asym * 2.0)
                r_cur = rad + flare
                # Teardrop oval profile: taller on upper arch, sleeker near keel
                s_off = side_sign * r_cur * math.sin(phi) * 0.94
                u_off = -rad * 0.48 * math.cos(phi) + (u * 1.45 * peel)
                # Swept organic curvature along spine tangent
                t_off = math.sin(phi) * sweep_back * 2.2 + (u ** 2) * peel * (rand() - 0.5) * 0.35

                p = ctr + side * s_off + up * u_off + tang * t_off
                # Local cross-section frame along the rib arc
                rad_dir = (side * (side_sign * math.sin(phi)) + up * (-math.cos(phi))).normalized()
                # Tapering smoothly toward sharp fractured sickle tips
                taper = (1.0 - 0.65 * (u ** 1.5)) * (0.85 + 0.25 * (rad / 8.7))
                samps.append((p, rad_dir, tang, 0.72 * taper, 0.88 * taper))

                if k == n_arc // 3:
                    stringer_pts[(side_sign, 0)].append((ri, p))
                elif k == (2 * n_arc) // 3:
                    stringer_pts[(side_sign, 1)].append((ri, p))

            _loft_profile(hull, f'rib-{ri}-{int(side_sign)}', samps, rib_prof,
                          hmat, col, ao_grad=0.20)

            # Torn crystalline inner lattice vein clinging inside ruptured core ribs
            if peel > 0.35 and detail >= 2:
                v_p0 = samps[max(1, n_arc // 3)][0]
                v_p1 = samps[max(2, (2 * n_arc) // 3)][0]
                lk.strut(glaze, f'rib-vein-{ri}-{int(side_sign)}', v_p0, v_p1,
                         0.22, zmat, color=GLAZE_CRYSTAL, sides=5)

    # Longitudinal alien stringer ribs weaving intact fore & aft bays, snapping at the rupture
    for (side_sign, tier), pts in stringer_pts.items():
        # Aft intact segments (ribs 0->1->2) and Fore intact segments (ribs 6->7->8)
        for a_idx, b_idx in ((0, 1), (1, 2), (6, 7), (7, 8)):
            p0 = pts[a_idx][1]
            p1 = pts[b_idx][1]
            lk.strut(hull, f'str-{int(side_sign)}-{tier}-{a_idx}', p0, p1,
                     0.38 if tier == 0 else 0.30, hmat,
                     color=ALLOY_SHEEN if tier == 1 else SLATE_VIOLET, sides=5)
        # Sheared stub stringers jutting into the hollowed core cavity
        if detail >= 2:
            p2, p3 = pts[2][1], pts[3][1]
            lk.strut(hull, f'str-snap-a-{int(side_sign)}-{tier}', p2,
                     p2.lerp(p3, 0.45) + Vector((0.0, 0.45, side_sign * 0.6)),
                     0.26, hmat, color=CERAMIC_EDGE, sides=5)
            p6, p5 = pts[6][1], pts[5][1]
            lk.strut(hull, f'str-snap-f-{int(side_sign)}-{tier}', p6,
                     p6.lerp(p5, 0.42) + Vector((0.0, -0.35, side_sign * 0.7)),
                     0.26, hmat, color=CERAMIC_EDGE, sides=5)


def _add_debris_halo(hull, glaze, hmat, zmat, detail):
    """Sleek non-human faceted armor plates drifting outward in a frozen debris halo."""
    rand = lk.rng(439577)
    colors = (OBSIDIAN, SLATE_VIOLET, ALLOY_MID, ALLOY_SHEEN, OBSIDIAN_DEEP)

    # 22 cohesive blown-out alien armor carapace plates hovering 1.8..6.8 u outside the ribs
    n_plates = 22 if detail >= 3 else (15 if detail >= 2 else 9)
    for i in range(n_plates):
        # Concentrate debris most richly around the violently hollowed core (t in [-0.65, 0.65])
        t = -0.72 + 1.44 * (i / float(max(1, n_plates - 1))) + (rand() - 0.5) * 0.08
        t = max(-0.88, min(0.88, t))
        ctr = _spine_pt(t)
        _, up, side = _spine_frame(t)

        ang = (i * 2.399963) + rand() * 0.45  # Golden-angle shell distribution around hull
        core_bias = max(0.0, 1.0 - abs(t) * 1.45)
        radial_dist = 7.4 + core_bias * 4.8 + rand() * 3.2
        p_loc = ctr + side * (math.cos(ang) * radial_dist) + up * (math.sin(ang) * radial_dist * 0.78)

        plen = 3.4 + rand() * 3.8
        pwid = 1.6 + rand() * 1.8
        pthk = 0.24 + rand() * 0.22
        rot_e = lk.brot_xyz(
            rx=math.sin(ang) * 0.65 + (rand() - 0.5) * 0.5,
            ry=(rand() - 0.5) * 0.9,
            rz=math.cos(ang) * 0.55 + (rand() - 0.5) * 0.5,
        )
        _alien_plate(
            hull, f'armor-plate-{i}', (p_loc.x, p_loc.y, p_loc.z),
            plen, pwid, pthk, hmat, colors[i % len(colors)],
            rot_euler=rot_e, detail=detail,
        )

        # Occasional drifting crystalline glaze splinter accompanying large core plates
        if detail >= 2 and i % 3 == 0:
            s_loc = p_loc + side * (math.cos(ang) * 1.1) + up * (math.sin(ang) * 0.9)
            lk.crystal_shard(
                glaze, f'debris-crys-{i}', (s_loc.x, s_loc.y, s_loc.z),
                0.28 + rand() * 0.22, 1.8 + rand() * 1.6, zmat,
                sides=5, color=GLAZE_CRYSTAL if i % 2 == 0 else GLAZE_SHEEN,
                rot_euler=lk.brot_xyz(rand() * 3.1, rand() * 3.1, rand() * 3.1),
            )


def _add_crystalline_hairline_spine(glow, glaze, gmat, zmat, detail):
    """Unbroken luminous crystal-violet hairline spine bisecting the entire wreck."""
    n_segs = 32 if detail >= 3 else (20 if detail >= 2 else 14)

    # Razor-fine diamond cross-section for the luminous unbroken hairline filament
    hair_prof = [(0.0, -1.0), (1.0, 0.0), (0.0, 1.0), (-1.0, 0.0)]
    hair_samps = []
    for i in range(n_segs + 1):
        t = -0.97 + 1.94 * (i / float(n_segs))
        ctr = _spine_pt(t)
        _, up, side = _spine_frame(t)
        # Subtle swelling right inside the hollowed core cavity
        core_glow = math.exp(-((t * 3.8) ** 2))
        rad = 0.22 + 0.28 * core_glow
        hair_samps.append((ctr + up * 0.45, up, side, rad * 1.25, rad))

    _loft_profile(glow, 'hairline-spine-core', hair_samps, hair_prof,
                  gmat, GLOW_HAIRLINE, role='emissive', ao_grad=0.0)

    # Outer translucent hexagonal crystal-violet glaze sheath segments along the hairline
    sheath_prof = [
        (math.cos(math.tau * k / 6.0), math.sin(math.tau * k / 6.0))
        for k in range(6)
    ]
    sheath_samps = []
    for i in range(n_segs + 1):
        t = -0.95 + 1.90 * (i / float(n_segs))
        ctr = _spine_pt(t)
        _, up, side = _spine_frame(t)
        core_glow = math.exp(-((t * 3.2) ** 2))
        rad = 0.44 + 0.52 * core_glow
        sheath_samps.append((ctr + up * 0.45, up, side, rad * 1.15, rad))

    _loft_profile(glaze, 'hairline-spine-sheath', sheath_samps, sheath_prof,
                  zmat, GLAZE_CRYSTAL, role='glaze', ao_grad=0.0)

    # Luminous crystalline focal diamond & floating resonant shards inside the hollowed core
    core_pt = _spine_pt(0.02) + Vector((0.0, 0.55, 0.0))
    lk.crystal_shard(glow, 'core-crystal', (core_pt.x, core_pt.y, core_pt.z),
                     0.88, 4.4, gmat, sides=6, color=GLOW_BRIGHT,
                     rot_euler=lk.brot_xyz(rx=0.15, ry=0.0, rz=math.pi * 0.5))
    lk.crystal_shard(glaze, 'core-shell', (core_pt.x, core_pt.y, core_pt.z),
                     1.45, 5.8, zmat, sides=6, color=GLAZE_SHEEN,
                     rot_euler=lk.brot_xyz(rx=0.15, ry=0.0, rz=math.pi * 0.5))

    # Nodal crystal facets spacing along the hairline spine
    node_ts = (-0.70, -0.45, -0.20, 0.22, 0.48, 0.72)
    for ni, nt in enumerate(node_ts):
        np = _spine_pt(nt) + Vector((0.0, 0.45, 0.0))
        lk.crystal_shard(
            glow if ni in (2, 3) else glaze,
            f'spine-node-{ni}', (np.x, np.y, np.z),
            0.42 if ni in (2, 3) else 0.34, 1.95,
            gmat if ni in (2, 3) else zmat,
            sides=6, color=GLOW_BRIGHT if ni in (2, 3) else GLAZE_CRYSTAL,
            rot_euler=lk.brot_xyz(rx=0.2 * ni, ry=0.0, rz=math.pi * 0.5),
        )

    return (float(core_pt.x), float(core_pt.y), float(core_pt.z))


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    _add_skeletal_spine(hull, hmat, detail)
    _add_sculpted_ribs(hull, glaze, hmat, zmat, detail)
    _add_debris_halo(hull, glaze, hmat, zmat, detail)
    core_loc = _add_crystalline_hairline_spine(glow, glaze, gmat, zmat, detail)

    prow_p = _spine_pt(0.96)
    stern_p = _spine_pt(-0.96)
    anchors = {}
    lk.fx_anchor(anchors, 'CORE', core_loc)
    lk.fx_anchor(anchors, 'PROW', (float(prow_p.x), float(prow_p.y), float(prow_p.z)))
    lk.fx_anchor(anchors, 'STERN', (float(stern_p.x), float(stern_p.y), float(stern_p.z)))

    return {
        'fx_anchors': anchors,
        'hull_metallic': 0.62,
        'hull_roughness': 0.36,
        'emissive_strength': 1.65,
    }
