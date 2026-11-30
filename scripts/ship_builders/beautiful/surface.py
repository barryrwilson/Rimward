"""Beautiful Ones shared hull-surface language: loft queries and living module.

The existing ``grown_loft`` and surface-query vocabulary seats the older
class anatomy. The approved Glassfin, Needlewake and Orchard sculpts use
``sculpt_*`` sampled surfaces and tapered curves in the same ship-space
coordinates, with authored linear vertex pigments. Thin membranes are
solidified before export so the production material can remain front-sided.

GROWN BODIES USE ``grown_loft``. It sweeps TRUE ELLIPSE rings (default 16
radial points) through the same station tuples. kit.hull_loft's 8-point
chamfered ring is LEGACY for this faction: its octagon front silhouettes
read as faceted plating, which a grown body must never show. The queries
below (section, flank_x, top_y, bottom_y, flat_half, straight_*) still
describe the fair-octagon APPROXIMATION of the section — on a fair()
station the true ellipse sits inside the octagon's error bars, so organ
seating needs no change. The chamfer field of the station tuple is ignored
by grown_loft; it is kept for the queries above.

THE ABSOLUTE MODULE. 1 world unit ~= 3.64 m (P = 6.6 = 24 m). The Beautiful
Ones have no windows, hatches, rails or collars, so the scale cues are
biological: crown filament thickness and length, vein radius and branch
pitch, breathing-vent lips, the nursery hollow and the companion craft that
nests in it. They are NEVER multiplied by ship l, b or h: a larger organism
carries MORE filaments, MORE hollows and MORE companions, never bigger ones.

Kit size conventions (verified against scripts/ship_kit.py source):
    kit.box / kit.taper_block / kit.wedge / kit.hull_loft -> FULL extents
    grown_loft (this module)                -> station-tuple half-extents,
                                               absolute ship-space rings
    kit.cyl / kit.torus / kit.strut         -> real radius / depth
    kit.sphere scale                        -> RADII per axis (unit sphere,
                                               obj.scale = _bsize(scale))
HALF is the convention for the station tuples here and for nothing the kit
accepts. plate_course / plate_grid / panel_lines / greeble_field are listed
for completeness only — a grown body has no use for them.
"""
import math
from bisect import bisect_left
from mathutils import Matrix, Vector

import bmesh
import bpy


# -- Cylinder orientation helpers --------------------------------------------
# Pass to the ``rot`` argument of kit.cyl and friends.
CYL_ALONG_Z = (math.pi / 2.0, 0.0, 0.0)
CYL_ALONG_X = (0.0, math.pi / 2.0, 0.0)


# -- Living-scale constants: ABSOLUTE units, never scaled by ship size -------
# 1 world unit ~= 3.64 m. Each comment gives the metre equivalent.

FILAMENT_R    = 0.04   # crown filament radius — ~0.15 m; thin and fragile
FILAMENT_LEN  = 1.10   # crown filament length — ~4.0 m
FILAMENT_FAN  = 0.34   # crown root-fan radius at the head — ~1.24 m

VEIN_R        = 0.045  # luminous vein strut radius — ~0.16 m; veins stay thin
VEIN_NODE_R   = 0.06   # bright node at a vein branch point — ~0.22 m radius
VEIN_PITCH    = 0.90   # branch pitch along a vein run — ~3.3 m

FLOW_R        = 0.05   # flow-line strut radius — ~0.18 m; a tonal boundary,
                       #   never a ridge

VENT_R        = 0.30   # breathing-vent lip radius — ~1.09 m; a suited figure
                       #   fits the mouth

HOLLOW        = (2.5, 0.8, 3.2)   # sanctuary / nursery hollow FULL extents
                                  #   (w, h, d) — ~9.1 x 2.9 x 11.6 m; cradles
                                  #   exactly one companion craft
COMPANION_LEN = 2.6    # nested companion craft overall length — ~9.5 m


# ---------------------------------------------------------------------------
# Hull surface queries
#
# Every function here returns a coordinate or a station tuple. None of them
# create geometry.
# ---------------------------------------------------------------------------

def fair(z, half_w, half_h, y_offset, k=0.49):
    """Return one station chamfered toward a smooth near-ellipse.

    Returns a ``(z, half_w, half_h, y_offset, chamfer)`` tuple ready for
    ``grown_loft`` (which ignores the chamfer field). ``k=0.49`` sits at the
    kit's internal clamp so the rounded octagon is as round as the kit can
    cut it. A grown hull never shows a plank edge.
    """
    return (z, half_w, half_h, y_offset, k * min(half_w, half_h))


def section(stations, z):
    """Interpolate (half_w, half_h, y_offset, chamfer) at ship z.

    Returns the linear interpolation between the two bracketing stations, or
    clamps to the first or last station when ``z`` is out of range.
    """
    if z <= stations[0][0]:
        return stations[0][1:]
    if z >= stations[-1][0]:
        return stations[-1][1:]
    for a, b in zip(stations, stations[1:]):
        if a[0] <= z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return tuple(a[i + 1] + t * (b[i + 1] - a[i + 1]) for i in range(4))
    return stations[-1][1:]


def clamped(hw, hh, ch):
    """Return the chamfer the kit will actually cut after its internal clamp.

    Returns a scalar in world units — a coordinate, never geometry.
    """
    return min(ch, hw * 0.49, hh * 0.49)


def flank_x(stations, z, y):
    """Return the hull half-beam at station z and height y.

    Returns the x coordinate of the outer hull surface at that z and y:
    ``half_w`` inside the straight flank run, then falling off linearly across
    the chamfer. Returns 0.0 when ``y`` is above or below the section —
    callers rely on this to self-trim runs, so the value is never negative
    and never clamped to a small positive.
    """
    hw, hh, yo, ch = section(stations, z)
    ch = clamped(hw, hh, ch)
    dy = abs(y - yo)
    if dy <= hh - ch:
        return hw
    if dy >= hh:
        return 0.0
    return hw - (dy - (hh - ch))


def top_y(stations, z, x=0.0):
    """Return the back height at station z, x units off the centreline.

    Returns the y coordinate of the top hull surface at that z and x: flat at
    ``y_offset + half_h`` across the flat crown, falling across the chamfer.
    On a fair section the flat crown is narrow — a crest, not a deck.
    """
    hw, hh, yo, ch = section(stations, z)
    ch = clamped(hw, hh, ch)
    dx = abs(x)
    if dx <= hw - ch:
        return yo + hh
    if dx >= hw:
        return yo
    return yo + hh - (dx - (hw - ch))


def bottom_y(stations, z, x=0.0):
    """Return the belly height at station z, x units off the centreline.

    Returns the y coordinate of the bottom hull surface at that z and x.
    """
    hw, hh, yo, ch = section(stations, z)
    ch = clamped(hw, hh, ch)
    dx = abs(x)
    if dx <= hw - ch:
        return yo - hh
    if dx >= hw:
        return yo
    return yo - hh + (dx - (hw - ch))


def flat_half(stations, z):
    """Return the half-width of the flat crown at station z, inboard of the chamfer.

    Returns a scalar x extent — the beam over which the top face is horizontal.
    Narrow on a fair section. Never geometry.
    """
    hw, hh, yo, ch = section(stations, z)
    return hw - clamped(hw, hh, ch)


def straight_top(stations, z):
    """Return the highest y at which the flank is still vertical at station z.

    Returns a y coordinate. Above this point the section chamfer begins.
    """
    hw, hh, yo, ch = section(stations, z)
    return yo + hh - clamped(hw, hh, ch)


def straight_bottom(stations, z):
    """Return the lowest y at which the flank is still vertical at station z.

    Returns a y coordinate. Below this point the section chamfer begins.
    """
    hw, hh, yo, ch = section(stations, z)
    return yo - hh + clamped(hw, hh, ch)


def flank_anchor(stations, z, y, inset):
    """Return the x-centre for an organ of half-thickness ``inset`` seated in the flank.

    Returns the x coordinate at which the centre of a fitting must sit so
    that the fitting laps inboard of the flank surface: ``flank_x(z, y) -
    inset``. Returns 0.0 when ``flank_x`` returns 0.0 (the y is outside the
    hull at that z), signalling the caller to place nothing there. Mirror
    with a negative sign for the port side (starboard is positive x).
    """
    fx = flank_x(stations, z, y)
    if fx == 0.0:
        return 0.0
    return fx - inset


# ---------------------------------------------------------------------------
# Surface-callback factories
#
# Each returns a closure over ``stations`` answering one coordinate per
# station. Every closure returns 0.0 for z outside
# ``stations[0][0] .. stations[-1][0]`` — with the interpolation clamp in
# ``section`` alone, a run past the last station would seat on the end
# section and float past the taper; the 0.0 makes the run self-trim instead.
# A closure also returns 0.0 wherever the underlying query yields 0.0 or a
# non-positive extent, never a negative coordinate.
# ---------------------------------------------------------------------------

def surf_flank(stations, y, inset=0.0):
    """Return callable(z) -> half-beam at height ``y`` minus ``inset``, or 0.0.

    Use for flank-seated runs: muscle folds, breathing-vent rows, hollows.
    """
    z0 = stations[0][0]
    z1 = stations[-1][0]

    def at(z):
        if z < z0 or z > z1:
            return 0.0
        fx = flank_x(stations, z, y) - inset
        if fx <= 0.0:
            return 0.0
        return fx
    return at


def surf_top(stations, x=0.0, drop=0.0):
    """Return callable(z) -> back height at offset ``x`` minus ``drop``, or 0.0.

    Use for dorsal runs: garden folds, scar welts, the pearl crest line.
    """
    z0 = stations[0][0]
    z1 = stations[-1][0]

    def at(z):
        if z < z0 or z > z1:
            return 0.0
        hw, hh, yo, ch = section(stations, z)
        if hw <= 0.0 or hh <= 0.0:
            return 0.0
        return top_y(stations, z, x) - drop
    return at


def surf_bottom(stations, x=0.0, rise=0.0):
    """Return callable(z) -> belly height at offset ``x`` plus ``rise``, or 0.0.

    Use for ventral runs: belly chambers, keel-line flow lines, vent rows.
    """
    z0 = stations[0][0]
    z1 = stations[-1][0]

    def at(z):
        if z < z0 or z > z1:
            return 0.0
        hw, hh, yo, ch = section(stations, z)
        if hw <= 0.0 or hh <= 0.0:
            return 0.0
        return bottom_y(stations, z, x) + rise
    return at


def surf_flat(stations, inset=0.0):
    """Return callable(z) -> flat crown half-width minus ``inset``, or 0.0.

    Use for anything that must stay on the horizontal crown, inboard of the
    chamfer roll: crest runs, dorsal hollow placement limits.
    """
    z0 = stations[0][0]
    z1 = stations[-1][0]

    def at(z):
        if z < z0 or z > z1:
            return 0.0
        fw = flat_half(stations, z) - inset
        if fw <= 0.0:
            return 0.0
        return fw
    return at


def span_ray(root, tip):
    """Return callable(t) -> ship-space (x, y, z) on the segment root->tip.

    ``root`` and ``tip`` are explicit anchors. The closure linearly
    interpolates between them, clamped to t in [0, 1]. t = 0.0 returns
    ``root``, t = 1.0 returns ``tip``. Seat spanwise details (a vein
    entering a fin, a sucker row, a companion against a limb root) at an
    exact span fraction without re-deriving the segment.
    """
    rx, ry, rz = root
    dx = tip[0] - rx
    dy = tip[1] - ry
    dz = tip[2] - rz

    def at(t):
        t = max(0.0, min(1.0, t))
        return (rx + dx * t, ry + dy * t, rz + dz * t)
    return at


# Kept name: class authors and older notes used fin_ray for the same ray.
fin_ray = span_ray


# ---------------------------------------------------------------------------
# Grown-body loft
#
# The one geometry builder in this module: the faction's true-ellipse body
# sweep. kit.hull_loft is legacy for the Beautiful Ones — its 8-point
# chamfered ring renders faceted octagon silhouettes.
# ---------------------------------------------------------------------------

def grown_loft(parts, name, role, stations, mat, radial=16):
    """Sweep a true-ellipse section along ship Z — the faction's grown body.

    stations -- list of (z, half_w, half_h, y_offset, chamfer) tuples, the
                SAME tuples sf.fair() returns; the chamfer field is IGNORED.
                At least two stations are required.
    radial   -- points per ring (default 16; floored at 4).

    Each station becomes one ring of ``radial`` verts on the true ellipse
    x = half_w * cos(t), y = y_offset + half_h * sin(t) at ship z. Rings are
    bridged with ``radial`` quads per span; the end caps are n-gons built
    from the ring verts themselves, so the caps are WELDED. Every polygon
    is smooth-shaded. Geometry is absolute ship space; the object sits at
    the Blender origin.

    Ring/segment cost per loft (N stations, radial R):
        verts   R * N
        quads   R * (N - 1)
        caps    2 n-gons (welded)
    """
    if len(stations) < 2:
        raise ValueError('grown_loft requires at least two stations')
    radial = max(4, int(radial))

    bm = bmesh.new()
    rings = []
    for (ship_z, hw, hh, yo, _ch) in stations:
        bl_y = -ship_z          # ship +Z -> Blender -Y (kit convention)
        ring = []
        for i in range(radial):
            # Decreasing angle = CCW viewed from Blender +Y, so
            # recalc_face_normals yields outward normals.
            th = -2.0 * math.pi * i / radial
            ring.append(bm.verts.new((hw * math.cos(th), bl_y,
                                      hh * math.sin(th) + yo)))
        rings.append(ring)

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for i in range(radial):
            j = (i + 1) % radial
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj['skin_role'] = role
    parts.append(obj)
    return obj


def assign_beautiful_uv(parts):
    """Cylindrical UV around Blender Y (ship length) for the player vein map.

    World-space, after centre_parts. u wraps around the body; v runs nose
    to tail. Every hull part shares one ymin/ymax so the joined mesh
    keeps a continuous map. TEXCOORD stays in [0, 1].
    """
    if not parts:
        return
    pts = []
    for obj in parts:
        mw = obj.matrix_world
        for vert in obj.data.vertices:
            pts.append(mw @ vert.co)
    if not pts:
        return
    ymin = min(p.y for p in pts)
    ymax = max(p.y for p in pts)
    yspan = max(ymax - ymin, 1e-6)
    repeats = max(1.0, yspan / 10.0)
    tau = 2.0 * math.pi
    for obj in parts:
        mesh = obj.data
        uv = mesh.uv_layers.active
        if uv is None:
            uv = mesh.uv_layers.new(name='UVMap')
        mw = obj.matrix_world
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                vi = mesh.loops[li].vertex_index
                co = mw @ mesh.vertices[vi].co
                u = math.atan2(co.x, co.z) / tau + 0.5
                if u >= 1.0:
                    u = 0.0
                v = ((co.y - ymin) / yspan) * repeats
                v = v - math.floor(v)
                uv.data[li].uv = (u, v)


# Approved parametric sculpts: author in review coordinates, then uniformly
# fit the complete anatomy to the class length. No runtime procedural meshes.
def sculpt_color(value):
    """Hex sRGB to the linear RGB used by Blender Col and glTF COLOR_0."""
    value = value.lstrip('#')
    channels = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels)


def sculpt_color_lerp(a, b, t):
    """Linearly interpolate two linear-RGB tuples with clamped t in [0, 1]."""
    t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
    return (a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t,
            a[2] + (b[2] - a[2]) * t)


def sculpt_color_scale(c, factor):
    """Scale a linear-RGB tuple cleanly (for HDR emissive or cavity shading)."""
    return (max(0.0, c[0] * factor),
            max(0.0, c[1] * factor),
            max(0.0, c[2] * factor))


def sculpt_palette(accent):
    hue = sculpt_color(accent)
    lavender, pearl = sculpt_color('#c5b8de'), sculpt_color('#d7e7df')
    return {
        'skin': tuple(c * 0.55 for c in hue),
        'underside': sculpt_color('#b5cac7'),
        'membrane': tuple(a * 0.6 + b * 0.4 for a, b in zip(hue, lavender)),
        'ridge': tuple(a * 0.52 + b * 0.48 for a, b in zip(hue, pearl)),
        'glow': hue,
        'warm': sculpt_color('#edbb92'),
        'dark': sculpt_color('#172c3a'),
    }


def _sculpt_pigments(mesh, colors):
    attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    for loop in mesh.loops:
        attr.data[loop.index].color = (*colors[loop.vertex_index], 1.0)
    mesh.color_attributes.active_color = attr


def _sculpt_mesh(parts, name, vertices, faces, mat, colors):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x, -z, y) for x, y, z in vertices], [], faces)
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    _sculpt_pigments(mesh, colors)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    obj['skin_role'] = 'hull'
    parts.append(obj)
    return obj


def sculpt_surface(parts, name, fn, mat, u_segments, v_segments, color, *, thickness=0.0):
    """Sample a ship-space surface; pigments are linear RGB or color(u,v)."""
    nu, nv = max(2, int(u_segments)), max(2, int(v_segments))
    vertices, colors = [], []
    for i in range(nu + 1):
        for j in range(nv + 1):
            u, v = i / nu, j / nv
            vertices.append(fn(u, v))
            colors.append(color(u, v) if callable(color) else color)
    stride = nv + 1
    faces = []
    for i in range(nu):
        for j in range(nv):
            a = i * stride + j
            faces.append((a, a + stride, a + stride + 1, a + 1))
    obj = _sculpt_mesh(parts, name, vertices, faces, mat, colors)
    mesh = obj.data
    uv = mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:
        i, j = divmod(loop.vertex_index, stride)
        uv.data[loop.index].uv = (i / nu, j / nv)
    # Weld wrapped body seams and collapsed tips before generating thin shells.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-6)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    if thickness > 0:
        modifier = obj.modifiers.new('grown-membrane', 'SOLIDIFY')
        modifier.thickness = thickness
        modifier.offset = 0
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        for poly in obj.data.polygons:
            poly.use_smooth = True
        obj.data.update()
    return obj


def sculpt_sphere(parts, name, center, radii, mat, color, segments=16):
    """Reuse the ship kit's sphere, with authored pigment rather than a role."""
    import ship_kit as kit
    obj = kit.sphere(parts, name, kit.ROLE_HULL, center, radii, mat, segments=segments)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    _sculpt_pigments(obj.data, [color] * len(obj.data.vertices))
    return obj


def sculpt_tendril(parts, name, points, radius, mat, color, *, tip=0.003,
                   segments=64, sides=10, pulse=0.0, pulse_freq=5.0):
    """Centripetal Catmull-Rom tube with arc-length taper and transported frame.

    ``color`` may be a linear-RGB 3-tuple or callable ``color(t)`` for t in [0, 1].
    ``pulse`` adds subtle organic rhythmic swell along the shaft (e.g. nerve nodes).
    """
    points = [Vector(p) for p in points]
    segments, sides = max(2, int(segments)), max(3, int(sides))

    def at(t):
        param = min(t, 1.0) * (len(points) - 1)
        index = min(int(param), len(points) - 2)
        weight = param - index
        p1, p2 = points[index], points[index + 1]
        p0 = points[index - 1] if index > 0 else p1 * 2 - p2
        p3 = points[index + 2] if index + 2 < len(points) else p2 * 2 - p1
        dt1 = max((p2 - p1).length ** 0.5, 1e-4)
        dt0 = (p1 - p0).length ** 0.5
        dt2 = (p3 - p2).length ** 0.5
        if dt0 < 1e-4:
            dt0 = dt1
        if dt2 < 1e-4:
            dt2 = dt1
        m1 = ((p1 - p0) / dt0 - (p2 - p0) / (dt0 + dt1) + (p2 - p1) / dt1) * dt1
        m2 = ((p2 - p1) / dt1 - (p3 - p1) / (dt1 + dt2) + (p3 - p2) / dt2) * dt1
        t2, t3 = weight * weight, weight * weight * weight
        return p1 * (2 * t3 - 3 * t2 + 1) + m1 * (t3 - 2 * t2 + weight) + p2 * (-2 * t3 + 3 * t2) + m2 * (t3 - t2)

    # Match Three's default arc-length sampling; radii taper by distance, not
    # control-point spacing, so roots remain muscular through tight bends.
    samples = [at(i / 200) for i in range(201)]
    lengths = [0.0]
    for previous, current in zip(samples, samples[1:]):
        lengths.append(lengths[-1] + (current - previous).length)
    centers = []
    for i in range(segments + 1):
        distance = lengths[-1] * i / segments
        k = min(max(bisect_left(lengths, distance), 1), 200)
        span = lengths[k] - lengths[k - 1]
        fraction = (distance - lengths[k - 1]) / span if span > 0 else 0
        centers.append(at((k - 1 + fraction) / 200))
    tangents = []
    for i in range(segments + 1):
        tangent = centers[min(i + 1, segments)] - centers[max(i - 1, 0)]
        tangents.append(tangent.normalized() if tangent.length > 1e-8 else Vector((0, 0, 1)))
    tangent = tangents[0]
    axis = min((Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))), key=lambda a: abs(a.dot(tangent)))
    normal = tangent.cross(axis).normalized()
    vertices, colors = [], []
    color_is_fn = callable(color)
    for i, (center, tangent) in enumerate(zip(centers, tangents)):
        if i:
            normal = tangents[i - 1].rotation_difference(tangent) @ normal
        binormal = tangent.cross(normal).normalized()
        frac = i / segments
        r = tip + (radius - tip) * (1 - frac) ** 1.15
        if pulse > 0.0:
            r *= 1.0 + pulse * (0.5 + 0.5 * math.sin(frac * math.tau * pulse_freq)) * math.sin(math.pi * frac)
        ring_col = color(frac) if color_is_fn else color
        for j in range(sides):
            angle = j * math.tau / sides
            vertices.append(tuple(center + r * (math.cos(angle) * normal + math.sin(angle) * binormal)))
            colors.append(ring_col)
    faces = []
    for i in range(segments):
        for j in range(sides):
            a, b = i * sides + j, i * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple(segments * sides + j for j in range(sides)))
    obj = _sculpt_mesh(parts, name, vertices, faces, mat, colors)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.update()
    return obj


def fit_sculpt(parts, length):
    """Bake a uniform scale and centered pivot; preserve the approved shape."""
    bpy.context.view_layer.update()
    vertices = [obj.matrix_world @ v.co for obj in parts for v in obj.data.vertices]
    lo = Vector(tuple(min(v[i] for v in vertices) for i in range(3)))
    hi = Vector(tuple(max(v[i] for v in vertices) for i in range(3)))
    center = (lo + hi) * 0.5
    # Blender Y is the ship's longitudinal Z.
    scale = length / (hi.y - lo.y)
    for obj in parts:
        matrix = obj.matrix_world.copy()
        for vertex in obj.data.vertices:
            vertex.co = ((matrix @ vertex.co) - center) * scale
        obj.matrix_world = Matrix.Identity(4)
        obj.data.update()


# ---------------------------------------------------------------------------
# Xenobiology sculpt toolkit (Redesign production builders)
#
# All builders author in ship-space (x starboard, y dorsal, z stern; nose -Z)
# and map to Blender (x, -z, y) via _sculpt_mesh. Every surface is watertight
# or thickened so front-sided production rendering is solid from every angle.
# ---------------------------------------------------------------------------

def _xeno_hash2(x, y):
    s = math.sin(x * 127.1 + y * 311.7) * 43758.5453123
    return s - math.floor(s)


def xeno_smoothstep(e0, e1, x):
    if e1 == e0:
        return 0.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def _catmull_rom_sampler(points):
    pts = [Vector(p) for p in points]
    n = len(pts)

    def at(t):
        param = min(max(t, 0.0), 1.0) * (n - 1)
        idx = min(int(param), n - 2)
        w = param - idx
        p1, p2 = pts[idx], pts[idx + 1]
        p0 = pts[idx - 1] if idx > 0 else p1 * 2.0 - p2
        p3 = pts[idx + 2] if idx + 2 < n else p2 * 2.0 - p1
        dt1 = max((p2 - p1).length ** 0.5, 1e-4)
        dt0 = (p1 - p0).length ** 0.5
        dt2 = (p3 - p2).length ** 0.5
        if dt0 < 1e-4:
            dt0 = dt1
        if dt2 < 1e-4:
            dt2 = dt1
        m1 = ((p1 - p0) / dt0 - (p2 - p0) / (dt0 + dt1) + (p2 - p1) / dt1) * dt1
        m2 = ((p2 - p1) / dt1 - (p3 - p1) / (dt1 + dt2) + (p3 - p2) / dt2) * dt1
        w2 = w * w
        w3 = w2 * w
        return (p1 * (2.0 * w3 - 3.0 * w2 + 1.0)
                + m1 * (w3 - 2.0 * w2 + w)
                + p2 * (-2.0 * w3 + 3.0 * w2)
                + m2 * (w3 - w2))

    samples = [at(i / 160.0) for i in range(161)]
    lengths = [0.0]
    for a, b in zip(samples, samples[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    total = lengths[-1]

    def at_arclen(u):
        if total <= 1e-8:
            return pts[0].copy()
        dist = max(0.0, min(1.0, u)) * total
        k = min(max(bisect_left(lengths, dist), 1), 160)
        span = lengths[k] - lengths[k - 1]
        frac = (dist - lengths[k - 1]) / span if span > 0.0 else 0.0
        return at((k - 1 + frac) / 160.0)

    return at_arclen


def _finalize_xeno_mesh(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.update()
    return obj


def xeno_loft(parts, name, spine_fn, profile_fn, mat, color_fn,
              u_segs=40, v_segs=24, *, cap_start=True, cap_end=True):
    """Continuous organic loft along a 3D spine with custom cross-section."""
    nu = max(3, int(u_segs))
    nv = max(6, int(v_segs))
    centers = [Vector(spine_fn(i / nu)) for i in range(nu + 1)]
    tangents = []
    for i in range(nu + 1):
        tvec = centers[min(nu, i + 1)] - centers[max(0, i - 1)]
        tangents.append(tvec.normalized() if tvec.length > 1e-8 else Vector((0.0, 0.0, 1.0)))

    ref_up = Vector((1.0, 0.0, 0.0)) if abs(tangents[0].dot(Vector((0.0, 1.0, 0.0)))) > 0.92 else Vector((0.0, 1.0, 0.0))
    right = ref_up.cross(tangents[0]).normalized()
    up = tangents[0].cross(right).normalized()
    rights, ups = [right.copy()], [up.copy()]
    for i in range(1, nu + 1):
        rot = tangents[i - 1].rotation_difference(tangents[i])
        right = (rot @ right)
        right = right - tangents[i] * right.dot(tangents[i])
        if right.length > 1e-8:
            right.normalize()
        up = tangents[i].cross(right).normalized()
        rights.append(right.copy())
        ups.append(up.copy())

    vertices, colors = [], []
    col_callable = callable(color_fn)
    for i in range(nu + 1):
        u = i / nu
        c, r_ax, u_ax = centers[i], rights[i], ups[i]
        for j in range(nv):
            th = j * math.tau / nv
            px, py = profile_fn(u, th)
            pt = c + r_ax * px + u_ax * py
            vertices.append((pt.x, pt.y, pt.z))
            colors.append(color_fn(u, th) if col_callable else color_fn)

    faces = []
    for i in range(nu):
        base0 = i * nv
        base1 = (i + 1) * nv
        for j in range(nv):
            jn = (j + 1) % nv
            faces.append((base0 + j, base1 + j, base1 + jn, base0 + jn))

    if cap_start:
        ci = len(vertices)
        c0 = centers[0]
        vertices.append((c0.x, c0.y, c0.z))
        colors.append(color_fn(0.0, 0.0) if col_callable else color_fn)
        for j in range(nv):
            faces.append((ci, (j + 1) % nv, j))
    if cap_end:
        ci = len(vertices)
        c1 = centers[-1]
        vertices.append((c1.x, c1.y, c1.z))
        colors.append(color_fn(1.0, 0.0) if col_callable else color_fn)
        base = nu * nv
        for j in range(nv):
            faces.append((ci, base + j, base + (j + 1) % nv))

    obj = _sculpt_mesh(parts, name, vertices, faces, mat, colors)
    return _finalize_xeno_mesh(obj)


def xeno_arch(parts, name, points, radius_fn, mat, color_fn, *,
              flute_amp=0.16, flute_count=4, twist=0.0, segs=32, sides=10):
    """Fluted calcareous bone arch, rib, keel, or tapered tendril."""
    sampler = _catmull_rom_sampler(points)
    r_call = callable(radius_fn)
    c_call = callable(color_fn)

    def spine(u):
        p = sampler(u)
        return (p.x, p.y, p.z)

    def profile(u, th):
        r = max(0.004, radius_fn(u) if r_call else radius_fn)
        flute = 1.0 + flute_amp * math.cos(th * flute_count + u * twist * math.tau)
        return (math.cos(th) * r * flute, math.sin(th) * r * flute * 0.88)

    def col(u, th):
        if c_call:
            return color_fn(u, th)
        # Subtle baked calcareous flute chiaroscuro so ridges read cleanly in PBR.
        ridge = 0.5 + 0.5 * math.cos(th * flute_count + u * twist * math.tau)
        return sculpt_color_scale(color_fn, 0.86 + 0.22 * ridge)

    return xeno_loft(parts, name, spine, profile, mat, col,
                     u_segs=segs, v_segs=sides, cap_start=True, cap_end=True)


def xeno_shell(parts, name, point_fn, thickness_fn, mat, color_fn,
               u_segs=26, v_segs=16):
    """Watertight thickened organic shell / petal / fungal shelf canopy."""
    nu = max(3, int(u_segs))
    nv = max(3, int(v_segs))
    stride = nv + 1
    grid = []
    for i in range(nu + 1):
        u = i / nu
        for j in range(nv + 1):
            v = j / nv
            grid.append(Vector(point_fn(u, v)))

    norms = []
    for i in range(nu + 1):
        im, ip = max(0, i - 1), min(nu, i + 1)
        for j in range(nv + 1):
            jm, jp = max(0, j - 1), min(nv, j + 1)
            du = grid[ip * stride + j] - grid[im * stride + j]
            dv = grid[i * stride + jp] - grid[i * stride + jm]
            n = du.cross(dv)
            norms.append(n.normalized() if n.length > 1e-8 else Vector((0.0, 1.0, 0.0)))

    count = (nu + 1) * stride
    vertices = [None] * (count * 2)
    colors = [None] * (count * 2)
    t_call = callable(thickness_fn)
    c_call = callable(color_fn)

    for i in range(nu + 1):
        u = i / nu
        eu = math.sin(min(1.0, min(u, 1.0 - u) * 8.0) * math.pi * 0.5)
        for j in range(nv + 1):
            v = j / nv
            ev = math.sin(min(1.0, min(v, 1.0 - v) * 8.0) * math.pi * 0.5)
            idx = i * stride + j
            thick = thickness_fn(u, v) if t_call else thickness_fn
            half_t = thick * (0.28 + 0.72 * eu * ev) * 0.5
            p, n = grid[idx], norms[idx]
            top = p + n * half_t
            bot = p - n * half_t
            vertices[idx] = (top.x, top.y, top.z)
            vertices[idx + count] = (bot.x, bot.y, bot.z)
            if c_call:
                colors[idx] = color_fn(u, v, True)
                colors[idx + count] = color_fn(u, v, False)
            else:
                colors[idx] = color_fn
                colors[idx + count] = sculpt_color_scale(color_fn, 0.75)

    faces = []
    for i in range(nu):
        for j in range(nv):
            a = i * stride + j
            b = a + stride
            faces.append((a, b, b + 1, a + 1))
            ba, bb = a + count, b + count
            faces.append((ba, ba + 1, bb + 1, bb))
    for i in range(nu):
        t0, t1 = i * stride, (i + 1) * stride
        faces.append((t0, t0 + count, t1 + count, t1))
        s0, s1 = i * stride + nv, (i + 1) * stride + nv
        faces.append((s0, s1, s1 + count, s0 + count))
    for j in range(nv):
        t0, t1 = j, j + 1
        faces.append((t0, t1, t1 + count, t0 + count))
        s0, s1 = nu * stride + j, nu * stride + j + 1
        faces.append((s0, s0 + count, s1 + count, s1))

    obj = _sculpt_mesh(parts, name, vertices, faces, mat, colors)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.update()
    return obj


def xeno_sail(parts, glow, name, root_fn, tip_fn, mat, color_fn, *,
              camber_fn=None, ruffle_amp=0.05, ruffle_freq=6.0,
              thickness=0.036, u_segs=26, v_segs=10,
              rib_count=0, rib_mat=None, rib_color=None, rib_radius=0.014,
              rib_to_glow=True):
    """Thickened, cambered, veined gossamer sail with optional embedded nerve ribs."""
    def eval_pt(u, v):
        r = root_fn(u)
        t = tip_fn(u)
        c = camber_fn(u, v) if camber_fn else (0.0, 0.0, 0.0)
        ruf = math.sin(u * math.pi * ruffle_freq + v * 2.2) * ruffle_amp * v * v
        return (r[0] + (t[0] - r[0]) * v + c[0],
                r[1] + (t[1] - r[1]) * v + c[1] + ruf,
                r[2] + (t[2] - r[2]) * v + c[2])

    c_call = callable(color_fn)

    def shell_col(u, v, is_outer):
        base = color_fn(u, v) if c_call else color_fn
        return base if is_outer else sculpt_color_scale(base, 0.88)

    mesh = xeno_shell(parts, name, eval_pt, lambda u, v: thickness * (1.0 - 0.35 * v),
                      mat, shell_col, u_segs=u_segs, v_segs=v_segs)

    if rib_count > 0 and rib_mat is not None and rib_color is not None:
        target = glow if rib_to_glow else parts
        for k in range(rib_count):
            u = (k + 0.5) / rib_count
            pts = [eval_pt(u, s / 5.0) for s in range(6)]
            xeno_arch(target, f'{name}_rib{k}', pts,
                      lambda t, r0=rib_radius: r0 * (1.2 - 0.75 * t),
                      rib_mat, rib_color, flute_amp=0.04, flute_count=3,
                      segs=max(6, v_segs), sides=6)
    return mesh


def xeno_lattice(target, name, curve_a, curve_b, mat, color, *,
                 strands=9, arch_out=(0.0, 0.08, 0.0), radius=0.022,
                 segs=8, sides=6):
    """Glowing vascular trabeculae struts bridging two 3D curves (100% touching)."""
    sa = _catmull_rom_sampler(curve_a)
    sb = _catmull_rom_sampler(curve_b)
    out = Vector(arch_out)
    for i in range(max(1, int(strands))):
        t0 = (i + 0.4) / strands
        t1 = max(0.02, min(0.98, t0 + (0.085 if i % 2 == 0 else -0.085)))
        pa, pb = sa(t0), sb(t1)
        mid = pa.lerp(pb, 0.5) + out
        pts = [
            (pa.x, pa.y, pa.z),
            tuple(pa.lerp(mid, 0.55)),
            (mid.x, mid.y, mid.z),
            tuple(mid.lerp(pb, 0.45)),
            (pb.x, pb.y, pb.z),
        ]
        xeno_arch(target, f'{name}_s{i}', pts,
                  lambda t, r0=radius: r0 * (0.68 + 0.65 * (abs(t - 0.5) * 2.0) ** 1.3),
                  mat, color, flute_amp=0.04, flute_count=3, segs=segs, sides=sides)


def xeno_organ(target, name, center, scale, mat, color_fn, *,
               lobe_freq=4, lobe_amp=0.09, u_segs=20, v_segs=14):
    """Multi-lobed organic glowing core, sanctuary globe, or embryonic pod."""
    cx, cy, cz = center
    sx, sy, sz = scale
    nu = max(8, int(u_segs))
    nv = max(6, int(v_segs))
    c_call = callable(color_fn)

    vertices, colors = [], []
    for j in range(1, nv):
        v = j / nv
        theta = v * math.pi
        st, ct = math.sin(theta), math.cos(theta)
        for i in range(nu):
            u = i / nu
            phi = u * math.tau
            disp = (1.0 + lobe_amp * math.sin(phi * lobe_freq) * math.sin(theta * 2.0)
                    + lobe_amp * 0.45 * math.cos(theta * (lobe_freq + 1)))
            x = cx + math.cos(phi) * st * sx * disp
            y = cy + ct * sy * disp
            z = cz + math.sin(phi) * st * sz * disp
            vertices.append((x, y, z))
            colors.append(color_fn(u, v) if c_call else sculpt_color_scale(color_fn, 0.85 + 0.25 * disp))

    north = len(vertices)
    vertices.append((cx, cy + sy * (1.0 + lobe_amp * 0.45), cz))
    colors.append(color_fn(0.0, 0.0) if c_call else color_fn)
    south = len(vertices)
    vertices.append((cx, cy - sy * (1.0 + lobe_amp * 0.45 * math.cos(math.pi * (lobe_freq + 1))), cz))
    colors.append(color_fn(0.0, 1.0) if c_call else color_fn)

    faces = []
    for i in range(nu):
        inext = (i + 1) % nu
        faces.append((north, inext, i))
    for j in range(nv - 2):
        r0 = j * nu
        r1 = (j + 1) * nu
        for i in range(nu):
            inext = (i + 1) % nu
            faces.append((r0 + i, r0 + inext, r1 + inext, r1 + i))
    last = (nv - 2) * nu
    for i in range(nu):
        inext = (i + 1) % nu
        faces.append((south, last + i, last + inext))

    obj = _sculpt_mesh(target, name, vertices, faces, mat, colors)
    return _finalize_xeno_mesh(obj)


def xeno_coral_crown(parts, glow, name, origin, direction,
                     bone_mat, bone_col, glow_mat, tip_col, *,
                     count=5, spread=0.5, length=0.7, radius=0.024,
                     seed=1, detail=3):
    """Deterministic recursive coral/antler sensory crown with embedded glow tips."""
    dir_v = Vector(direction).normalized()
    ref = Vector((1.0, 0.0, 0.0)) if abs(dir_v.y) > 0.9 else Vector((0.0, 1.0, 0.0))
    right = ref.cross(dir_v).normalized()
    up = dir_v.cross(right).normalized()
    orig = Vector(origin)
    branch_depth = 2 if detail >= 2 else 1
    segs = 8 if detail >= 2 else 5
    sides = 6 if detail >= 2 else 5
    n_stems = count if detail >= 2 else max(3, count - 2)

    def grow(start, heading, leng, rad, depth, s, tag):
        mid = start + heading * (leng * 0.52) + up * ((_xeno_hash2(s, depth) - 0.3) * leng * 0.22)
        end = (start + heading * leng
               + up * ((_xeno_hash2(s + 3.7, depth) - 0.2) * leng * 0.32)
               + right * ((_xeno_hash2(s + 7.1, depth) - 0.5) * leng * 0.26))
        xeno_arch(parts, f'{name}_{tag}',
                  [(start.x, start.y, start.z), (mid.x, mid.y, mid.z), (end.x, end.y, end.z)],
                  lambda t, r0=rad: max(0.008, r0 * (1.0 - 0.52 * t)),
                  bone_mat, bone_col, flute_amp=0.05, flute_count=3, segs=segs, sides=sides)
        if depth <= 1:
            # Embed glowing droplet cleanly overlapping the branch tip (zero gap).
            tip_center = end - heading * (rad * 0.35)
            tip_r = max(rad * 1.45, 0.025)
            xeno_organ(glow, f'{name}_{tag}_tip',
                       (tip_center.x, tip_center.y, tip_center.z),
                       (tip_r, tip_r, tip_r), glow_mat, tip_col,
                       lobe_freq=3, lobe_amp=0.05, u_segs=8, v_segs=6)
            return
        # Anchor child forks slightly back inside the parent tip for solid connectivity.
        fork_orig = end - heading * (rad * 0.45)
        f1 = (heading + right * (0.35 + _xeno_hash2(s, 2.1) * 0.25) + up * 0.18).normalized()
        f2 = (heading - right * (0.35 + _xeno_hash2(s, 5.4) * 0.25) + up * 0.28).normalized()
        grow(fork_orig, f1, leng * 0.62, rad * 0.6, depth - 1, s * 1.9 + 5.1, f'{tag}a')
        grow(fork_orig, f2, leng * 0.56, rad * 0.58, depth - 1, s * 2.3 + 9.7, f'{tag}b')

    for i in range(n_stems):
        frac = 0.0 if n_stems == 1 else (i / (n_stems - 1)) * 2.0 - 1.0
        h = (dir_v + right * (frac * spread) + up * ((1.0 - abs(frac) * 0.6) * spread * 0.45)).normalized()
        stem_len = length * (0.78 + 0.32 * (1.0 - abs(frac)))
        # Embed stem root slightly back inside the prow for watertight attachment.
        stem_orig = orig - h * (radius * 1.8)
        grow(stem_orig, h, stem_len, radius, branch_depth, seed * 17.0 + i * 3.7, f'b{i}')


def xeno_ring(target, name, center, major_radius, minor_r, mat, color, *,
              wave_amp=0.06, wave_freq=5, u_segs=28, v_segs=8):
    """Horizontal organic toroidal ring (e.g. fungal canopy underside gill ring)."""
    cx, cy, cz = center
    nu = max(12, int(u_segs))
    nv = max(6, int(v_segs))
    vertices, colors = [], []
    for i in range(nu):
        phi = i * math.tau / nu
        cp, sp = math.cos(phi), math.sin(phi)
        rx_c = cx + cp * major_radius
        rz_c = cz + sp * major_radius
        ry_c = cy + math.sin(phi * wave_freq) * wave_amp
        for j in range(nv):
            th = j * math.tau / nv
            ct, st = math.cos(th), math.sin(th)
            x = rx_c + cp * ct * minor_r
            y = ry_c + st * minor_r * 0.85
            z = rz_c + sp * ct * minor_r
            vertices.append((x, y, z))
            colors.append(color)
    faces = []
    for i in range(nu):
        inext = (i + 1) % nu
        r0, r1 = i * nv, inext * nv
        for j in range(nv):
            jn = (j + 1) % nv
            faces.append((r0 + j, r1 + j, r1 + jn, r0 + jn))
    obj = _sculpt_mesh(target, name, vertices, faces, mat, colors)
    return _finalize_xeno_mesh(obj)


