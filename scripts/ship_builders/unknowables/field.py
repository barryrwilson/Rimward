"""Unknowables ephemeral field language — smooth mathematical loops, arcs, lace, tip.

Bible §4.7: a coherent traveling energy configuration. The plate
(docs/FactionExamples/07-unknowables-ship.png) is luminous mathematical lace:
razor-smooth nested magnetic loops, sweeping outer gravitational lensing arcs,
graceful continuous filament ribbons transitioning from blazing white-gold at
the pointed forward travel tip through electric cyan-blue mid-field to deep
ultraviolet wake at the stern, punctuated by pinpoint star-node flares.

THE ANCHOR RULE: this module NEVER queries the envelope. Every location,
major radius and point list arrives as an argument the class file computed
from surface.py.

OWNER RULES
1. Not a conventional ship: no plates, wings, cockpit, nozzles, windows,
   armour, transom.
2. Not hazy fog blobs. Do not build large soft smoke spheres.
3. Ephemeral: smooth continuous Catmull-Rom filaments, high-segment magnetic
   loops, sweeping outer lensing arcs. NO polygonal 16-gon kinks, NO wagon-wheel
   tie spokes.
4. The pointed tip is curved field geometry, not a metal prow.

RADIANCE CALIBRATION (RIMWARD_FIELD + PR #399 selective HDR bloom):
RIMWARD_FIELD renders as MeshBasicMaterial(AdditiveBlending, vertexColors=True,
map=emissiveMap). Because emissiveMap is solid #81DDF2 (linear 0.2195, 0.7231,
0.8879), field_color(r, g, b) divides target additive linear radiance by the
map pigment so white-gold, electric cyan, deep ultraviolet, and translucent
amber-gold outer lensing arcs render at exact physical hue and bloom cleanly
without blowing out to solid white blobs (UnrealBloomPass threshold = 1.45).

All glow parts: obj['skin_role'] = 'glow'. Absolute sizes come from
surface.py and are NEVER multiplied by ship l, b or h.
"""
import math
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from . import surface as sf


# ===========================================================================
# COLOR-COMPENSATED ADDITIVE RADIANCE PALETTE
# ===========================================================================
# Linear RGB of public/assets/ships/materials/unknowables/trader/emissive.png
# (#81DDF2). Pirate emissive.png shares the exact same hue ratio at ~0.35x.
_EMISSIVE_MAP_LIN = (0.2195, 0.7231, 0.8879)


def field_color(r, g, b):
    """Convert target additive linear radiance (r, g, b) to vertex 'Col' RGB.

    Compensates for the RIMWARD_FIELD cyan emissiveMap multiplier so authored
    colors land cleanly in [0, 1] and produce true white-gold, ice-cyan,
    ultraviolet, and warm amber-gold lensing arcs in WebGL.
    """
    return (
        min(1.0, max(0.0, r / _EMISSIVE_MAP_LIN[0])),
        min(1.0, max(0.0, g / _EMISSIVE_MAP_LIN[1])),
        min(1.0, max(0.0, b / _EMISSIVE_MAP_LIN[2])),
    )


def color_lerp(a, b, t):
    """Linearly interpolate two RGB 3-tuples with clamped t in [0, 1]."""
    t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
    return (
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
    )


def color_scale(c, factor):
    """Scale a vertex color tuple cleanly within [0, 1]."""
    return (
        min(1.0, max(0.0, c[0] * factor)),
        min(1.0, max(0.0, c[1] * factor)),
        min(1.0, max(0.0, c[2] * factor)),
    )


# Calibrated additive field pigments (each value is per-layer linear radiance
# before additive overlap; PR #399 UnrealBloomPass threshold = 1.45).
# Primary loops and tip convergence cross 1.45 cleanly at overlaps for crisp
# optical halos while outer lensing arcs and gossamer lace stay razor-sharp.
COL_TIP_GOLD        = field_color(0.219, 0.255, 0.145)  # blazing white-gold bow
COL_CORE_WHITE_GOLD = field_color(0.219, 0.360, 0.285)  # luminous gold-white core
COL_CYAN_BRIGHT     = field_color(0.148, 0.540, 0.820)  # electric ice-cyan loops
COL_CYAN_LACE       = field_color(0.072, 0.255, 0.455)  # gossamer translucent lace
COL_VIOLET_MID      = field_color(0.195, 0.145, 0.680)  # electric blue-violet
COL_ULTRAVIOLET     = field_color(0.212, 0.095, 0.620)  # deep cobalt-UV stern wake
COL_LENS_AMBER      = field_color(0.185, 0.135, 0.062)  # warm amber-gold outer arc
COL_LENS_VIOLET     = field_color(0.145, 0.078, 0.345)  # smoky indigo outer arc
COL_STAR_NODE       = field_color(0.219, 0.520, 0.580)  # crisp pinpoint star flare
COL_PLASMA_SHEET    = field_color(0.048, 0.165, 0.315)  # sheer defensive plasma plane


def field_gradient(t):
    """Canonical bow-to-stern radiance gradient matching 07-unknowables-ship.png.

    t = 0.0 at forward travel tip (-Z) -> hot white-gold convergence;
    t = 0.45 mid-body -> electric cyan-blue;
    t = 1.0 stern wake (+Z) -> deep luminous ultraviolet.
    """
    t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
    if t < 0.22:
        return color_lerp(COL_TIP_GOLD, COL_CORE_WHITE_GOLD, t / 0.22)
    if t < 0.56:
        return color_lerp(COL_CORE_WHITE_GOLD, COL_CYAN_BRIGHT, (t - 0.22) / 0.34)
    if t < 0.80:
        return color_lerp(COL_CYAN_BRIGHT, COL_VIOLET_MID, (t - 0.56) / 0.24)
    return color_lerp(COL_VIOLET_MID, COL_ULTRAVIOLET, (t - 0.80) / 0.20)


def lace_gradient(t):
    """Softer gossamer bow-to-stern gradient for multi-strand envelope lace."""
    return color_scale(field_gradient(t), 0.58)


# ===========================================================================
# COORDINATE & SPLINE MATH
# ===========================================================================

def _bloc(loc):
    """Ship space (x, y, z) -> Blender space (x, -z, y)."""
    return Vector((float(loc[0]), -float(loc[2]), float(loc[1])))


def _length(a, b):
    return math.sqrt(
        (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2
    )


def _euler_xyz(rx, ry, rz, vx, vy, vz):
    """Rotate (vx, vy, vz) by Blender XYZ Euler angles (radians)."""
    cx, sx = math.cos(rx), math.sin(rx)
    y1 = cx * vy - sx * vz
    z1 = sx * vy + cx * vz
    cy, sy = math.cos(ry), math.sin(ry)
    x2 = cy * vx + sy * z1
    z2 = -sy * vx + cy * z1
    cz, sz = math.cos(rz), math.sin(rz)
    return (cz * x2 - sz * y1, sz * x2 + cz * y1, z2)


def _catmull_rom(pts, samples, closed=False):
    """Centripetal Catmull-Rom spline returning ``samples + 1`` Vectors (or
    ``samples`` unique points when closed=True).
    """
    n = len(pts)
    if n < 2:
        return list(pts)
    if n == 2 and not closed:
        p0, p1 = pts[0], pts[1]
        return [p0.lerp(p1, i / float(samples)) for i in range(samples + 1)]

    if closed:
        ctrl = [pts[-1]] + list(pts) + [pts[0], pts[1]]
        seg_count = n
    else:
        ext0 = pts[0] + (pts[0] - pts[1])
        ext1 = pts[-1] + (pts[-1] - pts[-2])
        ctrl = [ext0] + list(pts) + [ext1]
        seg_count = n - 1

    # Arc-length-ish chord weights per segment so dense control points don't
    # bunch up against long spans.
    seg_lens = []
    total = 0.0
    for i in range(seg_count):
        d = (ctrl[i + 2] - ctrl[i + 1]).length
        seg_lens.append(max(d, 1e-6))
        total += seg_lens[-1]
    cum = [0.0]
    acc = 0.0
    for d in seg_lens:
        acc += d / total
        cum.append(acc)
    cum[-1] = 1.0

    def _eval_seg(p0, p1, p2, p3, u):
        t0 = 0.0
        t1 = t0 + max((p1 - p0).length, 1e-5) ** 0.5
        t2 = t1 + max((p2 - p1).length, 1e-5) ** 0.5
        t3 = t2 + max((p3 - p2).length, 1e-5) ** 0.5
        t = t1 + u * (t2 - t1)
        a1 = p0 * ((t1 - t) / (t1 - t0)) + p1 * ((t - t0) / (t1 - t0))
        a2 = p1 * ((t2 - t) / (t2 - t1)) + p2 * ((t - t1) / (t2 - t1))
        a3 = p2 * ((t3 - t) / (t3 - t2)) + p3 * ((t - t2) / (t3 - t2))
        b1 = a1 * ((t2 - t) / (t2 - t0)) + a2 * ((t - t0) / (t2 - t0))
        b2 = a2 * ((t3 - t) / (t3 - t1)) + a3 * ((t - t1) / (t3 - t1))
        return b1 * ((t2 - t) / (t2 - t1)) + b2 * ((t - t1) / (t2 - t1))

    out = []
    count = samples if closed else (samples + 1)
    seg_i = 0
    for k in range(count):
        s = float(k) / float(samples)
        while seg_i < seg_count - 1 and cum[seg_i + 1] < s:
            seg_i += 1
        span = max(cum[seg_i + 1] - cum[seg_i], 1e-6)
        u = min(1.0, max(0.0, (s - cum[seg_i]) / span))
        out.append(_eval_seg(
            ctrl[seg_i], ctrl[seg_i + 1], ctrl[seg_i + 2], ctrl[seg_i + 3], u,
        ))
    return out


# ===========================================================================
# CORE SMOOTH BMESH TUBE BUILDER
# ===========================================================================

def _build_field_mesh(glow, name, glow_mat, vertices, faces, vcolors):
    """Create a smooth-shaded RIMWARD_FIELD mesh with clean UVs and linear 'Col'."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.update()

    # Clean [0, 1] UVs so RIMWARD_FIELD samples emissiveMap consistently on
    # both trader and pirate liveries and passes validate-ship-assets.mjs.
    uv_layer = mesh.uv_layers.new(name='UVMap')
    for uv_loop in uv_layer.data:
        uv_loop.uv = (0.5, 0.5)

    attr = mesh.color_attributes.new(
        name='Col', type='FLOAT_COLOR', domain='CORNER',
    )
    for i, loop in enumerate(mesh.loops):
        c = vcolors[loop.vertex_index]
        attr.data[i].color = (c[0], c[1], c[2], 1.0)
    mesh.color_attributes.active_color = attr

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(glow_mat)
    obj['skin_role'] = 'glow'
    glow.append(obj)
    return obj


def _transport_frames(centers, closed=False):
    """Compute twist-free Bishop frames along ``centers``."""
    n = len(centers)
    tangents = []
    for i in range(n):
        if closed:
            prev_p = centers[(i - 1) % n]
            next_p = centers[(i + 1) % n]
            t = next_p - prev_p
        elif i == 0:
            t = centers[1] - centers[0]
        elif i == n - 1:
            t = centers[-1] - centers[-2]
        else:
            t = centers[i + 1] - centers[i - 1]
        if t.length < 1e-8:
            t = tangents[-1] if tangents else Vector((0.0, 1.0, 0.0))
        else:
            t = t.normalized()
        tangents.append(t)

    t0 = tangents[0]
    ref = min(
        (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))),
        key=lambda a: abs(a.dot(t0)),
    )
    normal = t0.cross(ref).normalized()
    normals = [normal]
    for i in range(1, n):
        q = tangents[i - 1].rotation_difference(tangents[i])
        normal = (q @ normal)
        normal = (normal - tangents[i] * normal.dot(tangents[i]))
        if normal.length < 1e-8:
            normal = normals[-1]
        else:
            normal.normalize()
        normals.append(normal)

    if closed and n > 2:
        # Distribute any holonomy twist smoothly around the loop so the seam
        # matches without kinking.
        q_close = tangents[-1].rotation_difference(tangents[0])
        n_end = (q_close @ normals[-1])
        n_end = (n_end - tangents[0] * n_end.dot(tangents[0])).normalized()
        b0 = tangents[0].cross(normals[0]).normalized()
        twist = math.atan2(n_end.dot(b0), n_end.dot(normals[0]))
        if abs(twist) > 1e-5:
            for i in range(n):
                ang = -twist * (float(i) / float(n))
                ca, sa = math.cos(ang), math.sin(ang)
                bi = tangents[i].cross(normals[i]).normalized()
                normals[i] = (normals[i] * ca + bi * sa).normalized()

    binormals = [tangents[i].cross(normals[i]).normalized() for i in range(n)]
    return tangents, normals, binormals


def _smooth_tube(
    glow, name, glow_mat, points, radius, color,
    *, closed=False, sides=6, samples=None, r_profile=None,
):
    """Sweep a smooth-shaded continuous Catmull-Rom tube with per-ring 'Col'."""
    if not points or len(points) < 2:
        return None
    bpts = [_bloc(p) for p in points]
    # Remove consecutive duplicate points so tangents stay well-defined.
    clean = [bpts[0]]
    for p in bpts[1:]:
        if (p - clean[-1]).length > 1e-5:
            clean.append(p)
    if closed and len(clean) > 2 and (clean[-1] - clean[0]).length < 1e-5:
        clean.pop()
    if len(clean) < 2:
        return None
    total_len = sum(
        (clean[i + 1] - clean[i]).length for i in range(len(clean) - 1)
    )
    if closed:
        total_len += (clean[0] - clean[-1]).length
    if total_len < 0.06:
        return None

    sides = max(4, int(sides))
    if samples is None:
        samples = max(len(clean) * 2, 12)
    samples = max(3 if closed else 2, int(samples))

    centers = _catmull_rom(clean, samples, closed=closed)
    n = len(centers)
    _tangents, normals, binormals = _transport_frames(centers, closed=closed)

    color_is_fn = callable(color)
    r_is_fn = callable(r_profile)
    vertices = []
    vcolors = []
    denom = float(n if closed else max(n - 1, 1))
    for i in range(n):
        frac = float(i) / denom
        r = radius * (r_profile(frac) if r_is_fn else 1.0)
        r = max(r, 0.0025)
        ring_col = color(frac) if color_is_fn else color
        c_pt = centers[i]
        ni = normals[i]
        bi = binormals[i]
        for j in range(sides):
            ang = j * math.tau / float(sides)
            off = r * (math.cos(ang) * ni + math.sin(ang) * bi)
            vertices.append(tuple(c_pt + off))
            vcolors.append(ring_col)

    faces = []
    ring_pairs = n if closed else (n - 1)
    for i in range(ring_pairs):
        i_next = (i + 1) % n
        base0 = i * sides
        base1 = i_next * sides
        for j in range(sides):
            jn = (j + 1) % sides
            faces.append((base0 + j, base0 + jn, base1 + jn, base1 + j))

    if not closed:
        faces.append(tuple(reversed(range(sides))))
        last_base = (n - 1) * sides
        faces.append(tuple(last_base + j for j in range(sides)))

    return _build_field_mesh(glow, name, glow_mat, vertices, faces, vcolors)


# ===========================================================================
# PUBLIC CONSTRUCTS (backward-compatible signatures + Pass C smoothness)
# ===========================================================================

def tie_spoke(glow, name, glow_mat, p0, p1, detail=3):
    """Retired island-voxel hack; kept as safe no-op for compatibility."""
    _ = (glow, name, glow_mat, p0, p1, detail)
    return []


def tie_ring(glow, name, glow_mat, loc, major, detail=3, rotation=(0.0, 0.0, 0.0)):
    """Retired island-voxel hack; kept as safe no-op for compatibility."""
    _ = (glow, name, glow_mat, loc, major, detail, rotation)
    return []


def filament_thread(
    glow, name, glow_mat, p0, p1, detail=3, *, color=None, radius=None,
):
    """One smooth luminous filament from p0 to p1."""
    if _length(p0, p1) < 0.06:
        return []
    r = sf.FILAMENT_R if radius is None else float(radius)
    col = COL_CYAN_BRIGHT if color is None else color
    sides = 6 if detail >= 2 else 4
    obj = _smooth_tube(
        glow, name, glow_mat, (p0, p1), r, col,
        closed=False, sides=sides, samples=2,
    )
    return [obj] if obj is not None else []


def filament_curve(
    glow, name, glow_mat, points, detail=3,
    *, color=None, radius=None, samples=None, sides=None,
    closed=False, taper_ends=True,
):
    """Single razor-smooth continuous Catmull-Rom energy filament.

    Preferred Pass C primitive for sweeping envelope meridians, helical field
    lines, harmonic chorus arcs, and curved defensive plasma planes.
    """
    if points is None or len(points) < 2:
        return []
    d = min(max(int(detail), 0), 3)
    r = sf.FILAMENT_R if radius is None else float(radius)
    col = field_gradient if color is None else color
    if sides is None:
        sides = {3: 6, 2: 5, 1: 4, 0: 4}[d]
    if samples is None:
        mult = {3: 3, 2: 2, 1: 1, 0: 1}[d]
        cap = {3: 36, 2: 22, 1: 12, 0: 8}[d]
        samples = min(cap, max(len(points) * mult, 6))

    r_prof = None
    if taper_ends and not closed:
        def _taper(t):
            # Gentle taper at the very tips so filaments feather into space.
            edge = min(t, 1.0 - t)
            if edge >= 0.12:
                return 1.0
            u = edge / 0.12
            return 0.30 + 0.70 * (u * u * (3.0 - 2.0 * u))
        r_prof = _taper

    obj = _smooth_tube(
        glow, name, glow_mat, points, r, col,
        closed=closed, sides=sides, samples=samples, r_profile=r_prof,
    )
    return [obj] if obj is not None else []


def filament_lace(
    glow, name, glow_mat, points, detail=3,
    *, color=None, radius=None, strands=None, offset=0.042,
    twist=1.25, samples=None, taper_ends=True,
):
    """Smooth continuous braided energy lace along ``points``. Deterministic.

    Upgraded in Pass C from disconnected straight cylinder segments to smooth
    Catmull-Rom intertwined ribbons with bow-to-stern color gradient and soft
    feathered ends.
    """
    if points is None or len(points) < 2:
        return []
    d = min(max(int(detail), 0), 3)
    if strands is None:
        strands = 2 if d >= 3 else 1
    r = (sf.FILAMENT_R * (0.85 if strands > 1 else 1.0)) if radius is None else float(radius)
    col = (lace_gradient if strands > 1 else field_gradient) if color is None else color

    if strands <= 1:
        return filament_curve(
            glow, name, glow_mat, points, d,
            color=col, radius=r, samples=samples, taper_ends=taper_ends,
        )

    # Sample the smooth centreline first, then weave continuous helical strands
    # along its parallel-transported frame so there are zero joints or kinks.
    bpts = [_bloc(p) for p in points]
    clean = [bpts[0]]
    for p in bpts[1:]:
        if (p - clean[-1]).length > 1e-5:
            clean.append(p)
    if len(clean) < 2:
        return []
    total_len = sum(
        (clean[i + 1] - clean[i]).length for i in range(len(clean) - 1)
    )
    if total_len < 0.06:
        return []

    if samples is None:
        samples = min(32 if d >= 3 else 18, max(len(clean) * 3, 12))
    centers = _catmull_rom(clean, samples, closed=False)
    _tangents, normals, binormals = _transport_frames(centers, closed=False)
    sides = 5 if d >= 2 else 4

    objs = []
    n_c = len(centers)
    for s in range(strands):
        phase0 = math.tau * float(s) / float(strands)
        strand_pts = []
        for i in range(n_c):
            frac = float(i) / float(max(n_c - 1, 1))
            # Pinch braid offset smoothly at endpoints so strands unite cleanly.
            env = math.sin(math.pi * frac) ** 0.55 if taper_ends else 1.0
            ang = phase0 + frac * math.tau * twist * max(1.0, total_len * 0.25)
            off = (offset * env) * (
                math.cos(ang) * normals[i] + math.sin(ang) * binormals[i]
            )
            bp = centers[i] + off
            # Convert back to ship space (x, bz, -by) for _smooth_tube.
            strand_pts.append((bp.x, bp.z, -bp.y))
        # Subtle companion hue shift so intertwined strands shimmer richly.
        if s == 0:
            scol = col
        elif callable(col):
            scol = (lambda fn: lambda t: color_scale(fn(t), 0.78))(col)
        else:
            scol = color_scale(col, 0.78)
        obj = _smooth_tube(
            glow, '%s-s%d' % (name, s), glow_mat, strand_pts, r, scol,
            closed=False, sides=sides, samples=samples,
            r_profile=(
                (lambda t: 0.35 + 0.65 * (min(t, 1.0 - t) / 0.12)
                 if min(t, 1.0 - t) < 0.12 else 1.0)
                if taper_ends else None
            ),
        )
        if obj is not None:
            objs.append(obj)
    return objs


def _loop_points(loc, major, rotation, segs, ecc=1.0, arc_span=None, arc_start=0.0):
    """Generate ship-space points on a rotated ellipse/circle in Blender Euler space."""
    lx, ly, lz = loc
    bx, by, bz = lx, -lz, ly
    rx, ry, rz = rotation
    closed = arc_span is None or arc_span >= (math.tau - 1e-4)
    span = math.tau if closed else float(arc_span)
    count = segs if closed else (segs + 1)
    pts = []
    for i in range(count):
        ang = arc_start + span * (float(i) / float(segs))
        vx = major * math.cos(ang)
        vy = major * ecc * math.sin(ang)
        ex, ey, ez = _euler_xyz(rx, ry, rz, vx, vy, 0.0)
        pbx, pby, pbz = bx + ex, by + ey, bz + ez
        pts.append((pbx, pbz, -pby))
    return pts, closed


def orbital_loop(
    glow, name, glow_mat, loc, major, rotation, detail=3,
    *, minor=None, ecc=1.0, color=None, major_segs=None, shimmer=0.22,
):
    """Razor-smooth closed magnetic loop (torus / ellipse). Zero wheel spokes."""
    r_minor = sf.LOOP_MINOR if minor is None else float(minor)
    if major <= r_minor:
        return []
    d = min(max(int(detail), 0), 3)
    if major_segs is None:
        # Scale smoothness slightly with radius so huge rings stay silky-smooth
        # while keeping vertex counts disciplined.
        base_segs = {3: 44, 2: 28, 1: 18, 0: 14}[d]
        if d >= 3 and major >= 6.0:
            base_segs = 56
        elif d >= 3 and major >= 3.0:
            base_segs = 48
        major_segs = base_segs
    minor_segs = {3: 6, 2: 5, 1: 4, 0: 4}[d]

    base_col = COL_CYAN_BRIGHT if color is None else color
    if callable(base_col):
        col_fn = base_col
    elif shimmer > 0.0:
        # Subtle harmonic standing-wave shimmer around the magnetic ring.
        def col_fn(t):
            wave = 1.0 + shimmer * math.cos(math.tau * 2.0 * t)
            return color_scale(base_col, wave)
    else:
        col_fn = base_col

    pts, closed = _loop_points(loc, major, rotation, major_segs, ecc=ecc)
    obj = _smooth_tube(
        glow, name, glow_mat, pts, r_minor, col_fn,
        closed=closed, sides=minor_segs, samples=major_segs,
    )
    return [obj] if obj is not None else []


def nested_loops(
    glow, name, glow_mat, loc, majors, tilts, detail=3,
    *, colors=None, minor=None, eccs=None, major_segs=None,
):
    """Several smooth magnetic loops at ``loc`` with graduated harmonic palette.

    Default palette steps gracefully from warm white-gold inner core through
    electric cyan to deep blue-violet on outer rings so concentric nests read
    with depth instead of blowing out to monochrome white.
    """
    if not majors:
        return []
    count = len(majors)
    if detail < 1:
        count = min(count, 1)
    elif detail < 2:
        count = min(count, 2)

    default_palette = (
        COL_CORE_WHITE_GOLD,
        COL_CYAN_BRIGHT,
        COL_VIOLET_MID,
        COL_CYAN_LACE,
        COL_ULTRAVIOLET,
    )
    objs = []
    for i in range(count):
        rot = tilts[i] if i < len(tilts) else sf.TORUS_FACE_Z
        col = (
            colors[i] if (colors is not None and i < len(colors))
            else default_palette[i % len(default_palette)]
        )
        ecc = eccs[i] if (eccs is not None and i < len(eccs)) else 1.0
        # Slight minor-radius progression: crisp hairline outer rings.
        m_r = minor
        if m_r is None:
            m_r = sf.LOOP_MINOR * max(0.76, 1.04 - 0.08 * i)
        objs.extend(
            orbital_loop(
                glow, '%s-%d' % (name, i), glow_mat, loc, majors[i], rot,
                detail, minor=m_r, ecc=ecc, color=col, major_segs=major_segs,
            )
        )
    return objs


def lensing_arc(
    glow, name, glow_mat, loc, major, rotation, detail=3,
    *, minor=None, ecc=1.0, color=None, arc_span=None, arc_start=0.0,
    major_segs=None,
):
    """Sweeping outer gravitational lensing ring/arc — thin, silky-smooth,
    translucent warm amber-gold or indigo shimmer framing the ship field.
    Zero wheel spokes.
    """
    r_minor = sf.ARC_MINOR if minor is None else float(minor)
    if major <= r_minor:
        return []
    d = min(max(int(detail), 0), 3)
    if major_segs is None:
        base_segs = {3: 52, 2: 32, 1: 20, 0: 14}[d]
        if d >= 3 and major >= 6.0:
            base_segs = 60
        major_segs = base_segs
    minor_segs = {3: 6, 2: 5, 1: 4, 0: 4}[d]

    base_col = COL_LENS_AMBER if color is None else color
    if callable(base_col):
        col_fn = base_col
    else:
        # Subtle warm/indigo glint nodes along the gravitational lensing halo
        # matching the golden glints on the outer arcs in 07-unknowables-ship.png.
        def col_fn(t):
            glint = 0.72 + 0.52 * (0.5 + 0.5 * math.cos(math.tau * 2.0 * t)) ** 3
            return color_scale(base_col, glint)

    pts, closed = _loop_points(
        loc, major, rotation, major_segs,
        ecc=ecc, arc_span=arc_span, arc_start=arc_start,
    )
    r_prof = None
    if not closed:
        def _arc_taper(t):
            return 0.18 + 0.82 * math.sin(math.pi * t) ** 0.65
        r_prof = _arc_taper
    else:
        # Subtle variable thickness around closed lensing rings for organic lensing feel.
        def _ring_mod(t):
            return 0.78 + 0.34 * (0.5 + 0.5 * math.cos(math.tau * 2.0 * t))
        r_prof = _ring_mod

    obj = _smooth_tube(
        glow, name, glow_mat, pts, r_minor, col_fn,
        closed=closed, sides=minor_segs, samples=major_segs, r_profile=r_prof,
    )
    return [obj] if obj is not None else []


def field_tip(glow, name, glow_mat, loc, length, detail=3, *, base_r=None):
    """Radiant white-gold pointed travel taper of curved ogive meridians,
    shrinking harmonic rings, and a sharp axial needle filament. Not a metal prow.

    ``loc`` is the tip point (ship -Z). ``length`` runs aft toward +Z into
    the field.
    """
    if length < 0.06:
        return []
    d = min(max(int(detail), 0), 3)
    n = {3: 8, 2: 6, 1: 4, 0: 4}[d]
    br = max(0.20, length * 0.24) if base_r is None else float(base_r)
    lx, ly, lz = loc
    objs = []

    def _tip_col(t):
        if t < 0.45:
            return color_lerp(COL_TIP_GOLD, COL_CORE_WHITE_GOLD, t / 0.45)
        return color_lerp(COL_CORE_WHITE_GOLD, COL_CYAN_BRIGHT, (t - 0.45) / 0.55)

    def _tip_rad(t):
        return 0.28 + 0.72 * (t ** 0.55)

    # Curved ogive meridians sweeping smoothly back from the razor needle point.
    mer_samples = {3: 10, 2: 6, 1: 4, 0: 3}[d]
    sides = 5 if d >= 2 else 4
    for i in range(n):
        ang = math.tau * float(i) / float(n)
        ca, sa = math.cos(ang), math.sin(ang)
        # Subtle helical spiral twist into the travel focus!
        pts = []
        for step in range(5):
            u = float(step) / 4.0
            r_u = br * (u ** 1.25)
            twist_ang = ang + 0.22 * u
            pts.append((
                lx + r_u * math.cos(twist_ang),
                ly + r_u * math.sin(twist_ang),
                lz + length * u,
            ))
        obj = _smooth_tube(
            glow, '%s-meridian-%d' % (name, i), glow_mat, pts,
            sf.FILAMENT_R * 0.90, _tip_col,
            closed=False, sides=sides, samples=mer_samples, r_profile=_tip_rad,
        )
        if obj is not None:
            objs.append(obj)

    # Hot white-gold axial convergence needle (double-layered additive core so
    # the pointed bow tip crosses PR #399's selective bloom threshold cleanly).
    needle_pts = (
        (lx, ly, lz),
        (lx, ly, lz + length * 0.45),
        (lx, ly, lz + length * 0.95),
    )
    for layer_i, (r_mult, c_mult) in enumerate(((1.15, 1.0), (1.85, 0.55))):
        if d < 2 and layer_i > 0:
            continue
        needle = _smooth_tube(
            glow, '%s-needle-%d' % (name, layer_i), glow_mat, needle_pts,
            sf.FILAMENT_R * r_mult,
            lambda t, cm=c_mult: color_scale(
                color_lerp(COL_TIP_GOLD, COL_CORE_WHITE_GOLD, t), cm,
            ),
            closed=False, sides=sides, samples=4,
            r_profile=lambda t: 0.20 + 0.80 * math.sin(math.pi * min(0.95, t)),
        )
        if needle is not None:
            objs.append(needle)

    # Geometric convergence rings shrinking smoothly toward the bow point.
    rings = ((0.34, 0.30, COL_TIP_GOLD), (0.62, 0.58, COL_CORE_WHITE_GOLD), (0.90, 0.92, COL_CYAN_BRIGHT))
    if d < 2:
        rings = ((0.55, 0.52, COL_TIP_GOLD), (0.88, 0.90, COL_CORE_WHITE_GOLD))
    if d < 1:
        rings = ((0.85, 0.88, COL_CORE_WHITE_GOLD),)
    ring_segs = {3: 32, 2: 20, 1: 14, 0: 12}[d]
    for ri, (t, rf, rcol) in enumerate(rings):
        major = br * rf
        if major <= sf.LOOP_MINOR * 0.8:
            continue
        rloc = (lx, ly, lz + length * t)
        objs.extend(
            orbital_loop(
                glow, '%s-ring-%d' % (name, ri), glow_mat,
                rloc, major, sf.TORUS_FACE_Z, d,
                minor=sf.LOOP_MINOR * 0.72, color=rcol, major_segs=ring_segs,
                shimmer=0.12,
            )
        )
    return objs


def sync_flare(glow, name, glow_mat, loc, radius=0.22, detail=3, *, color=None):
    """Crisp pinpoint luminous star-glint at a major field intersection.

    Emits three mutually perpendicular hair-thin tapered needles plus a
    compact additive core halo so selective HDR bloom paints a sparkling
    star node without creating a fog blob. Skipped below detail 2.
    """
    if detail < 2 or radius < 0.04:
        return []
    col = COL_STAR_NODE if color is None else color
    lx, ly, lz = loc
    r_tube = min(0.022, radius * 0.095)
    axes = (
        ((lx - radius, ly, lz), (lx, ly, lz), (lx + radius, ly, lz)),
        ((lx, ly - radius, lz), (lx, ly, lz), (lx, ly + radius, lz)),
        ((lx, ly, lz - radius * 1.15), (lx, ly, lz), (lx, ly, lz + radius * 1.15)),
    )
    objs = []
    for ai, pts in enumerate(axes):
        obj = _smooth_tube(
            glow, '%s-a%d' % (name, ai), glow_mat, pts,
            r_tube, col,
            closed=False, sides=4, samples=4,
            r_profile=lambda t: 0.12 + 0.88 * math.sin(math.pi * t),
        )
        if obj is not None:
            objs.append(obj)
    # Compact inner cross-flash so the center point pops with selective bloom.
    inner_r = radius * 0.42
    if inner_r >= 0.03:
        for ai, pts in enumerate((
            ((lx - inner_r, ly - inner_r * 0.6, lz), (lx, ly, lz), (lx + inner_r, ly + inner_r * 0.6, lz)),
            ((lx - inner_r, ly + inner_r * 0.6, lz), (lx, ly, lz), (lx + inner_r, ly - inner_r * 0.6, lz)),
        )):
            obj = _smooth_tube(
                glow, '%s-c%d' % (name, ai), glow_mat, pts,
                r_tube * 1.25, COL_CORE_WHITE_GOLD,
                closed=False, sides=4, samples=4,
                r_profile=lambda t: 0.15 + 0.85 * math.sin(math.pi * t),
            )
            if obj is not None:
                objs.append(obj)
    return objs
