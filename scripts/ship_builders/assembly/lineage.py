"""Assembly surface language: the copied BUS CAN, joints, bands, the core.

Pass C geometry craft (2026-09 owner-approved concept): the Assembly descends
from ONE ancient human survey probe, copied for ten thousand generations. The
module is the BUS CAN: a short, wide, ten-sided instrument prism in weathered
off-white copied along a charcoal spine. Copy-drift changes the facet count
(9 / 10 / 11) and the proud step of each beveled shell plate; it never crosses
the machined joint ring.

Every can carries multi-segment beveled shell plates (segments=2 at lod0 so
Blender 5.2's 38-deg weighted normals keep faces planar while edges catch crisp
HDR specular highlights), chamfered drum end shoulders, profiled circular clamp
collars with beveled bolts, a recessed-frame faded-orange re-fabricated facet,
and a stepped registry stencil band.

Size conventions (verified against scripts/ship_kit.py source):
    kit.box / chamfer_block / taper_block / hull_loft  -> FULL extents
    kit.cyl / torus / strut                            -> real radius / depth

Detail ladder: 3 = full, 2 = half repeats, 1 = primary form, 0 = mass only.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


def _add(a, b, s=1.0):
    return (a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s)


def _bl(x, y, z):
    """Ship-space (x, y, z) -> Blender-space (x, -z, y)."""
    return (x, -z, y)


def _segs(detail):
    """Bevel segment count: 2 at lod0 (30-deg steps smooth cleanly under 38 deg)."""
    return 2 if detail >= 3 else 1


def _cyl_v(detail, hi=24, mid=16, lo=12):
    if detail >= 3:
        return hi
    if detail == 2:
        return mid
    return lo


def _bm_finish(bm, name, role, mat, parts, loc=(0.0, 0.0, 0.0)):
    """Finalise a bmesh into a linked scene object at ship-space loc."""
    if len(bm.faces) == 0:
        bm.free()
        return None
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = _bl(*loc)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    parts.append(obj)
    return obj


def _revolved_z(parts, name, role, mat, loc, profile, sides, cap_ends=True):
    """Build a closed revolved solid about ship Z from ``profile`` = [(r, z), ...].

    Vertex 0 sits on ship +X so polygonal drums match ``facet_angle`` exactly.
    """
    if len(profile) < 2 or sides < 3:
        return None
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        ring = []
        rr = max(r, 1e-4)
        for k in range(sides):
            a = 2.0 * math.pi * k / float(sides)
            ring.append(bm.verts.new(_bl(rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            bm.faces.new((r0[k], r0[k2], r1[k2], r1[k]))
    if cap_ends:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    return _bm_finish(bm, name, role, mat, parts, loc=loc)


def _torus_mesh(parts, name, role, loc, major, minor, mat, rotation=(0, 0, 0),
                major_seg=24, minor_seg=8):
    """Smooth custom torus for Pass C collars, cage rings, and trim beads."""
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major,
        minor_radius=minor,
        major_segments=major_seg,
        minor_segments=minor_seg,
        location=_bl(*loc),
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    parts.append(obj)
    return obj


def copy_drift(seed):
    """Return a callable that yields (scale_mul, rot_euler, offset).

    Scale mul is a 3-tuple near 1.0 (±4 %). Rotation is a small Euler in
    radians (~2 deg). Offset is a few centimetres of world-unit translation.
    Deterministic via kit.rng(seed). Each call advances the stream.
    """
    rand = kit.rng(int(seed) & 0xFFFFFFFF)

    def sample():
        def j(amp):
            return (rand() - 0.5) * 2.0 * amp
        scale = (1.0 + j(0.04), 1.0 + j(0.04), 1.0 + j(0.03))
        rot = (j(0.04), j(0.04), j(0.04))
        off = (j(0.03), j(0.03), j(0.03))
        return scale, rot, off
    return sample


def drift_sides(seed):
    """Facet count for one can: 10 canon, 9 or 11 by copy-drift (seeded)."""
    v = kit.rng(int(seed) & 0xFFFFFFFF)()
    if v < 0.18:
        return 9
    if v > 0.82:
        return 11
    return sf.CAN_SIDES


def apothem(radius, sides):
    """Distance from the can axis to a facet centre."""
    return radius * math.cos(math.pi / sides)


def facet_width(radius, sides):
    """Flat width of one facet."""
    return 2.0 * radius * math.sin(math.pi / sides)


def facet_angle(sides, facet):
    """Ship-plane angle (from +X toward +Y) of facet centre ``facet``."""
    return 2.0 * math.pi * (facet + 0.5) / sides


def facet_dir(sides, facet):
    a = facet_angle(sides, facet)
    return (math.cos(a), math.sin(a), 0.0)


def top_facet(sides):
    """Index of the facet whose centre is nearest +Y."""
    best = 0
    best_d = 9.0
    for i in range(sides):
        d = abs(facet_angle(sides, i) - math.pi * 0.5)
        if d < best_d:
            best_d = d
            best = i
    return best


def bottom_facet(sides):
    best = 0
    best_d = 9.0
    for i in range(sides):
        d = abs(facet_angle(sides, i) - math.pi * 1.5)
        if d < best_d:
            best_d = d
            best = i
    return best


def side_facet(sides, starboard=True):
    """Index of the facet nearest +X (starboard) or -X (port)."""
    target = 0.0 if starboard else math.pi
    best = 0
    best_d = 9.0
    for i in range(sides):
        a = facet_angle(sides, i)
        d = abs(math.atan2(math.sin(a - target), math.cos(a - target)))
        if d < best_d:
            best_d = d
            best = i
    return best


def facet_point(loc, radius, sides, facet, z_off=0.0, proud=0.0):
    """Ship-space point on facet ``facet`` of a can centred at ``loc``."""
    d = facet_dir(sides, facet)
    dist = apothem(radius, sides) + proud
    return (loc[0] + d[0] * dist, loc[1] + d[1] * dist, loc[2] + z_off)


def rotate_about_z(obj, angle):
    """Rotate a kit part about ship Z by ``angle`` (radians)."""
    if obj is not None:
        obj.rotation_euler = (0.0, -angle, 0.0)


def facet_plate(parts, name, role, mat, loc, radius, sides, facet, z_off,
                size, proud=0.02, bevel=0.0, segments=1):
    """One beveled box seated flat on facet ``facet`` of a can at ``loc``.

    ``size`` is (tangential width, radial thickness, length along Z), FULL
    extents. The plate centre sits ``apothem - thickness/2 + proud`` from
    the axis, so it buries ``thickness - proud`` into the drum and stands
    ``proud`` above the facet. Returns the box or None.
    """
    w, t, ln = size
    a = facet_angle(sides, facet)
    d = (math.cos(a), math.sin(a), 0.0)
    dist = apothem(radius, sides) - t * 0.5 + proud
    c = (loc[0] + d[0] * dist, loc[1] + d[1] * dist, loc[2] + z_off)
    obj = kit.box(parts, name, role, c, (w, t, ln), mat,
                  bevel=bevel, segments=segments)
    rotate_about_z(obj, a - math.pi * 0.5)
    return obj


def joint_ring(parts, name, mat, loc, radius, detail=3):
    """Visible mechanical joint between two copies (the boundary the copy
    never crosses).

    Pass C: smooth 24-segment profiled clamp collar with chamfered shoulders,
    smooth trim bead ring, and 8 beveled clamp lugs catching HDR sheen.

    Detail: 0 = nothing; 1 = chamfered collar; 2 = collar + smooth bead;
    3 = full profiled collar + bead + 8 beveled clamp lugs.
    """
    if detail < 1:
        return []
    objs = []
    r = max(radius, 0.12)
    r_out = r + 0.055
    ht = sf.JOINT_THICK * 0.5
    ch = min(0.024, ht * 0.38)
    verts = _cyl_v(detail, 20, 16, 12)
    if detail >= 2:
        profile = [
            (r_out - ch, -ht),
            (r_out, -ht + ch),
            (r_out, ht - ch),
            (r_out - ch, ht),
        ]
        collar = _revolved_z(parts, name + '.collar', kit.ROLE_RECESS,
                             mat, loc, profile, verts, cap_ends=True)
    else:
        collar = kit.cyl(parts, name + '.collar', kit.ROLE_RECESS, loc,
                         r_out, sf.JOINT_THICK, mat,
                         rotation=sf.CYL_ALONG_Z, vertices=verts)
    if collar:
        objs.append(collar)

    if detail >= 3:
        bead = _torus_mesh(parts, name + '.bead', kit.ROLE_TRIM, loc,
                           r + 0.048, sf.JOINT_MINOR * 0.92, mat,
                           rotation=sf.CYL_ALONG_Z,
                           major_seg=20, minor_seg=6)
        if bead:
            objs.append(bead)

        # Machined radial clamp lugs: hardware boundary, not a painted stripe.
        n_bolts = 6
        bw = min(0.11, max(0.08, r * 0.09))
        bt = min(0.09, max(0.07, r * 0.07))
        bl = sf.JOINT_THICK * 0.88
        for k in range(n_bolts):
            a = 2.0 * math.pi * k / float(n_bolts) + math.pi / float(n_bolts)
            c = (loc[0] + math.cos(a) * (r + 0.042),
                 loc[1] + math.sin(a) * (r + 0.042), loc[2])
            bolt = kit.box(parts, '%s.bolt.%d' % (name, k), kit.ROLE_HULL, c,
                           (bw, bt, bl), mat)
            rotate_about_z(bolt, a - math.pi * 0.5)
            if bolt:
                objs.append(bolt)
    return objs


def edge_seams(parts, name, mat, loc, radius, sides, length, detail=3):
    """Charcoal structural seam ribs along every facet vertex of an off-white drum.

    Pass C: crisp charcoal structural ribs frame the polygonal skeleton between
    beveled off-white shell plates.
    Detail: 0 = nothing; 1 = every other edge; 2+ = every edge.
    """
    if detail < 1:
        return []
    objs = []
    step = 1 if detail >= 2 else 2
    ln = max(0.30, length * 0.94)
    for k in range(0, sides, step):
        a = 2.0 * math.pi * k / sides
        d = (math.cos(a), math.sin(a), 0.0)
        c = (loc[0] + d[0] * (radius - 0.012),
             loc[1] + d[1] * (radius - 0.012), loc[2])
        strip = kit.box(parts, '%s.seam.%02d' % (name, k), kit.ROLE_RECESS,
                        c, (0.075, 0.075, ln), mat)
        rotate_about_z(strip, a - math.pi * 0.5)
        if strip:
            objs.append(strip)
    return objs


def shell_plates(parts, name, mat, loc, radius, sides, length, rows=2,
                 detail=3, seed=1, skip=(), plate_t=None, plate_segs=None):
    """Off-white shell plates on every facet, stepped proud by copy-drift.

    Pass C: multi-segment bevels (segments=2 at detail=3) give crisp HDR
    specular catch-lights along every panel edge while weighted normals keep
    the polygonal facets planar. Thick armor plates (plate_t >= 0.16, Heavy)
    receive recessed armor lock bars at detail=3.
    """
    if detail < 2:
        return []
    n_rows = rows if detail >= 3 else 1
    fw = facet_width(radius, sides) * (1.0 - sf.FACET_PLATE_GAP)
    margin = min(0.14, length * 0.12)
    usable = max(0.20, length - 2.0 * margin)
    pl = usable / n_rows * 0.88
    rand = kit.rng(int(seed) & 0xFFFFFFFF)
    if plate_t is None:
        plate_t = sf.FACET_PLATE_T
    heavy_armour = plate_t >= 0.16
    bev = (min(0.022 if heavy_armour else 0.016, min(fw, plate_t, pl) * 0.24)
           if detail >= 3 else 0.0)
    segs = _segs(detail) if plate_segs is None else int(plate_segs)
    objs = []
    for f in range(sides):
        if f in skip:
            continue
        for r in range(n_rows):
            z_off = -usable * 0.5 + usable * (r + 0.5) / n_rows
            proud = 0.018 + rand() * 0.032 + max(0.0, plate_t - sf.FACET_PLATE_T) * 0.55
            p = facet_plate(parts, '%s.plate.%02d_%d' % (name, f, r),
                            kit.ROLE_ARMOUR, mat, loc, radius, sides, f, z_off,
                            (fw, plate_t, pl), proud=proud,
                            bevel=bev, segments=segs)
            if p:
                objs.append(p)
            if heavy_armour and detail >= 3 and r == 0 and fw >= 0.36:
                # Heavy replaceable armor lock bar across the seam between rows.
                bar = facet_plate(parts, '%s.lock.%02d' % (name, f),
                                  kit.ROLE_HULL, mat, loc, radius, sides, f,
                                  0.0, (fw * 0.72, 0.06, 0.09),
                                  proud=proud + 0.02, bevel=0.0, segments=1)
                if bar:
                    objs.append(bar)
    return objs


def orange_facet(parts, name, mat, loc, radius, sides, facet, z_off, length,
                 detail=3, seed=1):
    """The faded-orange re-fabricated facet: one beveled block accent per can.

    Pass C: segments=2 beveled replacement slab framed inside a dark recessed
    adapter border so it reads as a genuine re-fabricated field module.
    Detail: 0 = nothing; 1+ = beveled orange block (+ frame at detail >= 3).
    """
    if detail < 1:
        return []
    sc, _rot, off = copy_drift(seed)()
    fw = facet_width(radius, sides) * 0.78 * sc[0]
    pl = max(0.20, length * 0.44 * sc[2])
    bev = min(0.020, min(fw, 0.11, pl) * 0.24) if detail >= 3 else 0.0
    segs = _segs(detail)
    base_loc = (loc[0], loc[1], loc[2] + off[2])
    objs = []
    if detail >= 3:
        frame = facet_plate(parts, name + '.orange-frame', kit.ROLE_RECESS, mat,
                            base_loc, radius, sides, facet, z_off,
                            (fw * 1.09, 0.08, pl * 1.08), proud=0.022,
                            bevel=0.0, segments=1)
        if frame:
            objs.append(frame)
    p = facet_plate(parts, name + '.orange-facet', kit.ROLE_ACCENT, mat,
                    base_loc, radius, sides, facet, z_off,
                    (fw, 0.11, pl), proud=0.052, bevel=bev, segments=segs)
    if p:
        objs.append(p)
    return objs


def registry_band(parts, name, mat, loc, radius, sides, z_off, detail=3,
                  seed=1):
    """The lineage stencil: a dark stepped band ring near one end of the can,
    with pale stencil ticks at constant letter height.

    Detail: 0/1 = nothing; 2 = beveled band; 3 = band + ticks.
    """
    if detail < 2:
        return []
    objs = []
    c = (loc[0], loc[1], loc[2] + z_off)
    verts = 20 if detail >= 3 else 14
    r_out = radius + sf.BAND_PROUD
    hd = sf.BAND_DEPTH * 0.5
    ch = min(0.022, hd * 0.28)
    if detail >= 3:
        profile = [
            (r_out - ch, -hd),
            (r_out, -hd + ch),
            (r_out, hd - ch),
            (r_out - ch, hd),
        ]
        band = _revolved_z(parts, name + '.band', kit.ROLE_RECESS, mat, c,
                           profile, verts, cap_ends=True)
    else:
        band = kit.cyl(parts, name + '.band', kit.ROLE_RECESS, c,
                       r_out, sf.BAND_DEPTH, mat,
                       rotation=sf.CYL_ALONG_Z, vertices=verts)
    if band:
        objs.append(band)
    if detail >= 3:
        rand = kit.rng(int(seed) & 0xFFFFFFFF)
        proud = (radius - apothem(radius, sides)) + sf.BAND_PROUD + 0.028
        for f in range(sides):
            if rand() < 0.42:
                continue
            tw, tt, tl = sf.BAND_TICK
            t = facet_plate(parts, '%s.tick.%02d' % (name, f), kit.ROLE_TRIM,
                            mat, loc, radius, sides, f, z_off,
                            (tw, tt, tl), proud=proud)
            if t:
                objs.append(t)
    return objs


def bus_can(parts, name, mat, loc, radius, length, detail=3, seed=1,
            sides=None, rows=2, orange=True, band=True, skip=(), plate_t=None,
            plate_segs=None):
    """One copied survey bus: chamfered off-white polygonal drum, profiled end
    joints, beveled seams, multi-segment beveled shell plates, orange facet,
    and registry band.

    Returns (objs, sides) so the caller can seat optics on the drifted facet
    count.
    """
    if sides is None:
        sides = drift_sides(seed)
    objs = []
    half = length * 0.5
    if detail >= 2:
        ch_r = min(0.06, radius * 0.07)
        ch_z = min(0.06, length * 0.08)
        profile = [
            (radius - ch_r, -half),
            (radius, -half + ch_z),
            (radius, half - ch_z),
            (radius - ch_r, half),
        ]
        drum = _revolved_z(parts, name + '.drum', kit.ROLE_ARMOUR, mat, loc,
                           profile, sides, cap_ends=True)
    else:
        drum = kit.cyl(parts, name + '.drum', kit.ROLE_ARMOUR, loc, radius,
                       length, mat, rotation=sf.CYL_ALONG_Z, vertices=sides)
    if drum:
        objs.append(drum)
    if detail < 1:
        return objs, sides

    objs.extend(joint_ring(parts, name + '.jn', mat,
                           (loc[0], loc[1], loc[2] - half + 0.06), radius,
                           detail=detail))
    objs.extend(joint_ring(parts, name + '.js', mat,
                           (loc[0], loc[1], loc[2] + half - 0.06), radius,
                           detail=detail))
    objs.extend(edge_seams(parts, name, mat, loc, radius, sides, length,
                           detail=detail))
    o_facet = None
    if orange:
        rand = kit.rng((int(seed) * 7 + 3) & 0xFFFFFFFF)
        cands = [f for f in range(sides) if f not in skip]
        if cands:
            o_facet = cands[int(rand() * len(cands)) % len(cands)]
            objs.extend(orange_facet(parts, name, mat, loc, radius, sides,
                                     o_facet, -length * 0.10, length,
                                     detail=detail, seed=seed + 11))
    plate_skip = tuple(skip) + ((o_facet,) if o_facet is not None else ())
    objs.extend(shell_plates(parts, name, mat, loc, radius, sides, length,
                             rows=rows, detail=detail, seed=seed + 23,
                             skip=plate_skip, plate_t=plate_t,
                             plate_segs=plate_segs))
    if band:
        band_z = max(0.0, half - min(0.30, length * 0.24))
        objs.extend(registry_band(parts, name, mat, loc, radius, sides,
                                  band_z, detail=detail, seed=seed + 31))
    return objs, sides


def spine_bar(parts, name, mat, z0, z1, radius, x=0.0, y=0.0, detail=3):
    """The charcoal structural spine the cans are copied along.

    Pass C: beveled octagonal structural beam with longitudinal conduit rails
    and periodic stiffening clamp rings so exposed spine spans read as
    engineered infrastructure instead of a bare gray bar.
    """
    ln = max(0.30, z1 - z0)
    zc = (z0 + z1) * 0.5
    bev = min(0.028, radius * 0.12) if detail >= 2 else 0.0
    bar = kit.chamfer_block(parts, name + '.spine', kit.ROLE_HULL,
                            (x, y, zc), (radius * 2.0, radius * 2.0, ln), mat,
                            chamfer=radius * 0.36, bevel=bev)
    objs = [bar] if bar else []
    if detail >= 2 and ln >= 1.2:
        # Four dorsal/ventral/flank longitudinal service conduit rails.
        rw = max(0.06, radius * 0.24)
        for idx, (dx, dy) in enumerate(((1.0, 0.0), (-1.0, 0.0),
                                        (0.0, 1.0), (0.0, -1.0))):
            if detail == 2 and idx >= 2:
                continue
            rail = kit.box(parts, '%s.spine-rail.%d' % (name, idx),
                           kit.ROLE_RECESS,
                           (x + dx * (radius * 0.92), y + dy * (radius * 0.92), zc),
                           (rw, rw, ln * 0.96), mat,
                           bevel=min(0.010, rw * 0.18), segments=1)
            if rail:
                objs.append(rail)
    if detail >= 3 and ln >= 4.0:
        # Periodic machined spine stiffening rings along exposed gaps.
        step = max(2.2, radius * 4.5)
        n_rings = max(2, min(12, int(ln / step)))
        for i in range(n_rings):
            rz = z0 + ln * (i + 0.5) / float(n_rings)
            ring = kit.cyl(parts, '%s.spine-rib.%02d' % (name, i),
                           kit.ROLE_TRIM, (x, y, rz),
                           radius * 1.12, max(0.10, radius * 0.28), mat,
                           rotation=sf.CYL_ALONG_Z, vertices=16)
            if ring:
                objs.append(ring)
    return objs


def orange_patch(parts, name, mat, loc, size=None, detail=3, seed=1):
    """One faded-orange replacement block on a flat face (not a can).

    Detail: 0 = nothing; 1+ = beveled accent block.
    """
    if detail < 1:
        return []
    if size is None:
        size = sf.ORANGE_PATCH
    sx, sy, sz = size
    sc, _rot, off = copy_drift(seed)()
    sx = max(sx * sc[0], 0.20)
    sy = max(sy * sc[1], 0.08)
    sz = max(sz * sc[2], 0.20)
    bev = min(0.016, min(sx, sy, sz) * 0.20) if detail >= 2 else 0.0
    panel = kit.box(parts, name + '.orange-patch', kit.ROLE_ACCENT,
                    _add(loc, off), (sx, sy, sz), mat,
                    bevel=bev, segments=_segs(detail))
    return [panel] if panel else []


def ancient_core(parts, glow, name, hull_mat, glow_mat, loc, radius, length,
                 detail=3, seed=1):
    """THE ANCIENT CORE: the original probe body, dark, caged, off-centre.

    Pass C: chamfered 9-sided charcoal archaic drum with aged facet ribs,
    smooth 24-segment containment cage rings, radial tie-spokes locking the
    core into the cage, 6 longitudinal cage bars with collar clamps, dorsal
    spine-lock brackets, and recessed glowing teal survey eyes on both flanks.

    Detail: 0 = drum + rings + tie-spokes; 1 = + joints + primary optic;
    2 = + 4 cage bars + seams; 3 = full 6 cage bars + aged plates + twin optics.
    """
    objs = []
    sides = 9
    half = length * 0.5
    if detail >= 2:
        ch = min(0.055, radius * 0.08, length * 0.08)
        profile = [
            (radius - ch, -half),
            (radius, -half + ch),
            (radius, half - ch),
            (radius - ch, half),
        ]
        drum = _revolved_z(parts, name + '.core-drum', kit.ROLE_HULL, hull_mat,
                           loc, profile, sides, cap_ends=True)
    else:
        drum = kit.cyl(parts, name + '.core-drum', kit.ROLE_HULL, loc, radius,
                       length, hull_mat, rotation=sf.CYL_ALONG_Z,
                       vertices=sides)
    if drum:
        objs.append(drum)

    cage_r = radius + sf.CAGE_CLEAR
    ring_z = [('a', -half + 0.12), ('b', half - 0.12)]
    if detail >= 2 and length >= 1.8:
        ring_z.append(('m', 0.0))
    maj_s = 20 if detail >= 3 else (14 if detail >= 1 else 10)
    min_s = 6 if detail >= 2 else 5
    for tag, zo in ring_z:
        ring = _torus_mesh(parts, '%s.cage-ring.%s' % (name, tag),
                           kit.ROLE_TRIM, (loc[0], loc[1], loc[2] + zo),
                           cage_r, max(0.055, radius * 0.075), hull_mat,
                           rotation=sf.CYL_ALONG_Z,
                           major_seg=maj_s, minor_seg=min_s)
        if ring:
            objs.append(ring)
        # Radial spokes lock the core drum solidly to its containment rings.
        if tag in ('a', 'b'):
            n_sp = 4 if detail >= 1 else 2
            for spk in range(n_sp):
                a = math.pi * 0.25 + spk * (2.0 * math.pi / float(n_sp))
                ca, sa = math.cos(a), math.sin(a)
                p0 = (loc[0] + ca * (radius * 0.72),
                      loc[1] + sa * (radius * 0.72), loc[2] + zo)
                p1 = (loc[0] + ca * cage_r,
                      loc[1] + sa * cage_r, loc[2] + zo)
                sp = kit.strut(parts, '%s.spoke.%s.%d' % (name, tag, spk),
                               kit.ROLE_HULL, p0, p1, hull_mat,
                               max(0.045, sf.CAGE_STRUT_R * 0.85), vertices=6)
                if sp:
                    objs.append(sp)

    if detail < 1:
        return objs

    objs.extend(joint_ring(parts, name + '.jn', hull_mat,
                           (loc[0], loc[1], loc[2] - half + 0.06), radius,
                           detail=min(detail, 2)))
    objs.extend(joint_ring(parts, name + '.js', hull_mat,
                           (loc[0], loc[1], loc[2] + half - 0.06), radius,
                           detail=min(detail, 2)))

    from . import hardware as hw
    f_stb = side_facet(sides, starboard=True)
    f_prt = side_facet(sides, starboard=False)
    eye_r = min(sf.OPTIC_COLLAR_R * 1.15, radius * 0.44)
    objs.extend(hw.teal_optic(parts, glow, name + '.eye-stbd', hull_mat,
                              glow_mat,
                              facet_point(loc, radius, sides, f_stb, 0.0, 0.0),
                              radius=eye_r, facing='starboard', detail=detail))
    if detail >= 2:
        objs.extend(hw.teal_optic(parts, glow, name + '.eye-port', hull_mat,
                                  glow_mat,
                                  facet_point(loc, radius, sides, f_prt, 0.0, 0.0),
                                  radius=eye_r * 0.90, facing='port',
                                  detail=detail))

    if detail < 2:
        return objs

    # Aged charcoal facet seam ribs & subtle dark plates on the original probe.
    objs.extend(edge_seams(parts, name + '.core', hull_mat, loc, radius,
                           sides, length * 0.92, detail=min(detail, 2)))
    if detail >= 3:
        fw = facet_width(radius, sides) * 0.80
        pl = max(0.24, length * 0.62)
        for f in range(sides):
            if f in (f_stb, f_prt):
                continue
            pl_obj = facet_plate(parts, '%s.core-plate.%02d' % (name, f),
                                 kit.ROLE_RECESS, hull_mat, loc, radius, sides,
                                 f, 0.0, (fw, 0.07, pl), proud=0.018,
                                 bevel=0.012, segments=1)
            if pl_obj:
                objs.append(pl_obj)

    # Longitudinal containment cage bars + dorsal spine-lock struts.
    n_bars = 6 if detail >= 3 else 4
    for k in range(n_bars):
        a = math.pi / float(n_bars) + 2.0 * math.pi * k / float(n_bars)
        x = loc[0] + math.cos(a) * cage_r
        y = loc[1] + math.sin(a) * cage_r
        bar = kit.strut(parts, '%s.cage-bar.%d' % (name, k), kit.ROLE_TRIM,
                        (x, y, loc[2] - half + 0.12),
                        (x, y, loc[2] + half - 0.12),
                        hull_mat, sf.CAGE_STRUT_R,
                        vertices=8 if detail >= 3 else 6)
        if bar:
            objs.append(bar)
    return objs
