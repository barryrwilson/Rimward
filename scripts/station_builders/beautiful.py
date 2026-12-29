"""The Beautiful Ones orbital mega-station — Living Biomorphic Coral-Reef Archipelago & Tidal Lagoon Sanctuary.

Visual charter: docs/FactionExamples/06-beautiful-ones-station.png
Aesthetic harmony: scripts/ship_skins/beautiful.py + organic iridescent tissue
  - Pearlescent ivory / nacre bone:   #E4DCEB / #C6BAD4
  - Living sea-jade / teal carapace:  #6AA4A6 / #487E84
  - Deep indigo dermal tissue:        #675B7E / #4A4062
  - Warm rose-coral reef blooms:      #CE8DA0 / #9E6178
  - Violet bioluminescent nerve vein: #946AF2
  - Luminous turquoise lagoon:        #68EBF0 / #B4FDFF (HDR glow), #3DAEC0 (glaze)
  - Warm golden hearth glow:          #FFE28C

Bespoke Megastructure Archetype (ZERO cookie-cutter rings, ZERO -X/+Z/-Z cross arms, ZERO boxy canyon):
  1. Colossal Open Tidal Lagoon Basin (off-center at (-6, -2, 0), scalloped reef bowl r~26):
     shimmering turquoise lagoon water, warm golden coral hearth reef, delicate woven-bone
     footbridges, and undulating ventral coral root-reef plunging to y = -37.
  2. Seven Sweeping Asymmetrical Translucent-Membrane Sanctuary Petals & Swooping Reef Horns:
     broad conch-like enveloping iridescent orchid hoods curving wildly upward (y = +24..+48.8)
     around -X/-Z/+Z with surface-hugging branching violet/turquoise bioluminescent vein trees,
     swept low & wide open toward +X.
  3. Sprawling Organic Reef Archipelago (5 S-curved woven-bone bridges at non-cardinal angles
     62, 128, 176, 228, 296 deg + 5 wildly varied biomorphic coral atoll formations at r = 66..76,
     plus 3 elevated/ventral Bioluminescent Spore-Atoll Sanctuaries organically grown out of the
     living reef via sweeping woven-bone bio-tendrils & living root-ribs so the entire station
     reads as ONE coherent living megastructure).
  4. Wide Open +X Glowing Coral Lagoon Docking Cove:
     ZERO tunnel walls or uniform hoops; open starlight overhead, sculpted scalloped reef-shelf
     causeway with turquoise tidal pools, sweeping outward-curved coral-wing flank horns
     (|z| >= 11.8), luminous clutch pods, arching turquoise mooring tendrils, and a glowing
     petalled Living Lotus Lily-Pad Landing Cradle at (45.6, -5.05, 0).
  5. Living Lotus-Crown & Medusa-Wreath Canopy (RIMWARD_RING_GROUP at ring_y = +30.0,
     station y in [+24, +45]): a single continuous undulating pearlescent bone-and-coral crown
     wreath woven organically through scalloped jellyfish-bell blooms, living tendril stalks &
     bioluminescent nerve veins, gently swaying & breathing inside the towering sanctuary petals.
"""
import math
import bmesh
from mathutils import Vector
import station_kit as sk

NACRE       = '#E4DCEB'
PEARL       = '#C6BAD4'
JADE_CARAP  = '#6AA4A6'
TEAL_DEEP   = '#487E84'
INDIGO      = '#675B7E'
INDIGO_DK   = '#4A4062'
CORAL_ROSE  = '#CE8DA0'
CORAL_DEEP  = '#9E6178'
VIOLET_VEIN = '#946AF2'
LAGOON_GLW  = '#68EBF0'
LAGOON_HI   = '#B4FDFF'
LAGOON_GZ   = '#3DAEC0'
HEARTH_GLD  = '#FFE28C'


def _petal_surface_pt(t, s, yaw_rad, base_r, tip_r, base_y, tip_y,
                      max_w, curl_in, yaw_twist, asym_lean, center):
    """Exact shared parametric surface for a sweeping asymmetric biomorphic orchid petal.

    Returns (station_pos, radial_out_dir) so inner membranes & bioluminescent nerve veins
    hug the sculpted shell with zero poking or floating!
    """
    cx0, cy0, cz0 = center
    bulge = math.sin(t * math.pi)
    # Asymmetric crescent swoop: swings outward gracefully in mid-span then hooks inward at tip!
    ang = yaw_rad + yaw_twist * (t ** 1.25) + asym_lean * math.sin(t * math.pi) * 0.22
    ca, sa = math.cos(ang), math.sin(ang)
    px, pz = -sa, ca
    # Broad conch belly at t = 0.25..0.55 sweeping smoothly to a graceful curved horn tip
    swell_out = math.sin(t * math.pi) * (tip_r - base_r) * 0.42
    r = base_r + (tip_r - base_r) * (t ** 0.78) + swell_out - curl_in * (t ** 2.10) * (tip_r - base_r)
    y = cy0 + base_y + (tip_y - base_y) * (t ** 1.05)
    w = max_w * (0.38 + 0.68 * math.sin((t ** 0.78) * math.pi * 0.90)) * (1.0 - 0.78 * (t ** 2.6))
    # Deep enveloping orchid cup concavity
    cup = (1.0 - s * s) * (max_w * 0.28) * (0.35 + 0.65 * bulge)
    # Slight asymmetric side-sweep of the petal crest
    lat = (s * 0.5 + asym_lean * 0.16 * (t ** 1.2) * (1.0 - abs(s) * 0.5)) * w
    local_r = r + cup
    sx = cx0 + ca * local_r + px * lat
    sz = cz0 + sa * local_r + pz * lat
    return Vector((sx, y, sz)), Vector((ca, 0.0, sa))


def _sculpted_petal(parts, name, yaw_rad, base_r, tip_r, base_y, tip_y,
                    max_w, thick, mat, color, curl_in=0.42, yaw_twist=0.0,
                    asym_lean=0.0, u_segs=9, v_segs=12, center=(0.0, 0.0, 0.0),
                    role='hull', dorsal_keel=0.0):
    """Smooth double-sided organic conch/orchid sanctuary petal with sweeping hook tip."""
    bm = bmesh.new()
    front_grid = []
    back_grid = []
    for iv in range(v_segs + 1):
        t = iv / float(v_segs)
        bulge = math.sin(t * math.pi)
        th = thick * (1.0 - 0.68 * t)
        f_row = []
        b_row = []
        for iu in range(u_segs + 1):
            s = (iu / float(u_segs)) * 2.0 - 1.0
            pos, rdir = _petal_surface_pt(
                t, s, yaw_rad, base_r, tip_r, base_y, tip_y,
                max_w, curl_in, yaw_twist, asym_lean, center
            )
            keel = dorsal_keel * ((1.0 - abs(s)) ** 2.2) * (0.35 + 0.65 * bulge)
            pf = pos + rdir * (th * 0.5 + keel)
            pb = pos - rdir * (th * 0.5)
            f_row.append(bm.verts.new((pf.x, -pf.z, pf.y)))
            b_row.append(bm.verts.new((pb.x, -pb.z, pb.y)))
        front_grid.append(f_row)
        back_grid.append(b_row)

    for iv in range(v_segs):
        for iu in range(u_segs):
            bm.faces.new((front_grid[iv][iu], front_grid[iv][iu + 1],
                          front_grid[iv + 1][iu + 1], front_grid[iv + 1][iu]))
            bm.faces.new((back_grid[iv][iu], back_grid[iv + 1][iu],
                          back_grid[iv + 1][iu + 1], back_grid[iv][iu + 1]))
    for iv in range(v_segs):
        bm.faces.new((front_grid[iv][0], front_grid[iv + 1][0],
                      back_grid[iv + 1][0], back_grid[iv][0]))
        bm.faces.new((front_grid[iv][-1], back_grid[iv][-1],
                      back_grid[iv + 1][-1], front_grid[iv + 1][-1]))
    for iu in range(u_segs):
        bm.faces.new((front_grid[0][iu], back_grid[0][iu],
                      back_grid[0][iu + 1], front_grid[0][iu + 1]))
        bm.faces.new((front_grid[-1][iu], front_grid[-1][iu + 1],
                      back_grid[-1][iu + 1], back_grid[-1][iu]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj, scale=0.08)
    return sk._tag(parts, obj, name, mat, color, role)


def _organic_tube(parts, name, pts, r0, r1, sides, mat, color,
                  bulge=0.0, role='hull', oval_y=1.0, wave_amp=0.0, wave_freq=3.0):
    """Watertight parallel-transport organic bone/tendon tube along 3D pts."""
    if len(pts) < 2:
        return None
    bm = bmesh.new()
    bpts = [Vector(sk.bloc(p)) for p in pts]
    n_pts = len(bpts)
    n_sides = max(5, int(sides))
    rings = []
    prev_n = None
    for i, pt in enumerate(bpts):
        t = i / float(n_pts - 1)
        if i == 0:
            tang = (bpts[1] - bpts[0]).normalized()
        elif i == n_pts - 1:
            tang = (bpts[-1] - bpts[-2]).normalized()
        else:
            tang = (bpts[i + 1] - bpts[i - 1]).normalized()
        if tang.length < 1e-6:
            tang = Vector((0, 0, 1))
        if prev_n is None:
            ref = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
            norm = tang.cross(ref).normalized()
        else:
            norm = prev_n - tang * prev_n.dot(tang)
            if norm.length < 1e-5:
                ref = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
                norm = tang.cross(ref).normalized()
            else:
                norm.normalize()
        prev_n = norm
        binorm = tang.cross(norm).normalized()
        rad = (r0 + (r1 - r0) * t) * (1.0 + bulge * math.sin(t * math.pi))
        if wave_amp != 0.0:
            rad *= (1.0 + wave_amp * math.sin(t * math.pi * wave_freq))
        rad = max(0.06, rad)
        ring = []
        for s in range(n_sides):
            ang = (2.0 * math.pi * s) / float(n_sides)
            off = norm * (math.cos(ang) * rad) + binorm * (math.sin(ang) * rad * oval_y)
            ring.append(bm.verts.new(pt + off))
        rings.append(ring)

    for i in range(n_pts - 1):
        ra, rb = rings[i], rings[i + 1]
        for s in range(n_sides):
            s2 = (s + 1) % n_sides
            bm.faces.new((ra[s], ra[s2], rb[s2], rb[s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj, scale=0.09)
    return sk._tag(parts, obj, name, mat, color, role)


def _organic_arc(parts, name, p0, p1, arch_h, r0, r1, segs, sides, mat, color,
                 bulge=0.14, lat_bow=0.0, s_wave=0.0, role='hull', oval_y=1.0):
    """Smooth S-curved or arched calcareous bone bridge / tendon between p0 and p1."""
    a = Vector(p0)
    b = Vector(p1)
    diff = b - a
    horiz = Vector((diff.x, 0.0, diff.z))
    if horiz.length > 1e-4:
        perp = Vector((-horiz.z, 0.0, horiz.x)).normalized()
    else:
        perp = Vector((0.0, 0.0, 1.0))
    n = max(2, int(segs))
    pts = []
    for i in range(n + 1):
        t = i / float(n)
        p = a.lerp(b, t)
        s1 = math.sin(t * math.pi)
        p.y += s1 * arch_h
        if lat_bow != 0.0 or s_wave != 0.0:
            p += perp * (s1 * lat_bow + math.sin(t * 2.0 * math.pi) * s_wave)
        pts.append((p.x, p.y, p.z))
    return _organic_tube(parts, name, pts, r0, r1, sides, mat, color,
                         bulge=bulge, role=role, oval_y=oval_y)


def _auto_segs(p0, p1, detail, base_min=5):
    dist = (Vector(p1) - Vector(p0)).length
    if detail >= 3:
        return max(base_min, int(math.ceil(dist / 2.4)))
    if detail == 2:
        return max(3, int(math.ceil(dist / 6.5)))
    return max(2, int(math.ceil(dist / 13.0)))


def _organic_lagoon_bowl(parts, name, center, rx, rz, depth, u_segs, v_rings,
                         mat, color, scallop_n=7, scallop_amp=0.07, open_pos_x=False,
                         role='hull'):
    """Sculpted organic elliptical calcareous reef bowl sitting with rim around center.y."""
    bm = bmesh.new()
    cx0, cy0, cz0 = center
    u_n = max(10, int(u_segs))
    v_n = max(4, int(v_rings))
    rings = []
    for iv in range(v_n):
        phi = (math.pi * 0.5) * (iv / float(v_n))
        rad_f = math.cos(phi)
        dep_f = math.sin(phi)
        ring = []
        for iu in range(u_n):
            th = (2.0 * math.pi) * (iu / float(u_n))
            sc = 1.0 + scallop_amp * math.sin(th * scallop_n + 0.6) * (rad_f ** 0.7)
            sx = cx0 + rx * rad_f * sc * math.cos(th)
            sz = cz0 + rz * rad_f * sc * math.sin(th)
            rim_dip = 0.0
            if open_pos_x and math.cos(th) > 0.35:
                bay_t = (math.cos(th) - 0.35) / 0.65
                rim_dip = -3.4 * (bay_t ** 1.4) * (1.0 - dep_f)
            sy = cy0 - depth * dep_f + rim_dip + 0.75 * math.sin(th * 3.0) * (1.0 - dep_f)
            ring.append(bm.verts.new((sx, -sz, sy)))
        rings.append(ring)
    apex = bm.verts.new((cx0, -cz0, cy0 - depth))
    for iv in range(v_n - 1):
        r0, r1 = rings[iv], rings[iv + 1]
        for iu in range(u_n):
            iu2 = (iu + 1) % u_n
            bm.faces.new((r0[iu], r1[iu], r1[iu2], r0[iu2]))
    bot_r = rings[-1]
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((bot_r[iu], apex, bot_r[iu2]))
    center_top = bm.verts.new((cx0, -cz0, cy0 - depth * 0.22))
    top_r = rings[0]
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((top_r[iu], top_r[iu2], center_top))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj, scale=0.07)
    return sk._tag(parts, obj, name, mat, color, role)


def _ruffled_bell(parts, name, center, rad, height, lobes, ruffle_amp, u_segs, v_rings,
                  mat, color, role='hull'):
    """Organic scalloped jellyfish / medusa umbrella bell with rippled biomorphic margin."""
    bm = bmesh.new()
    cx0, cy0, cz0 = center
    u_n = max(12, int(u_segs))
    v_n = max(4, int(v_rings))
    rings = []
    for iv in range(v_n):
        phi = (math.pi * 0.5) * (iv / float(v_n))
        rad_f = math.cos(phi)
        h_f = math.sin(phi)
        ring = []
        for iu in range(u_n):
            th = (2.0 * math.pi) * (iu / float(u_n))
            ruf = 1.0 + ruffle_amp * math.sin(th * lobes) * (rad_f ** 1.3)
            lip_wave = ruffle_amp * 2.2 * math.cos(th * lobes) * (rad_f ** 1.6)
            sx = cx0 + rad * rad_f * ruf * math.cos(th)
            sz = cz0 + rad * rad_f * ruf * math.sin(th)
            sy = cy0 + height * (h_f ** 0.85) + lip_wave
            ring.append(bm.verts.new((sx, -sz, sy)))
        rings.append(ring)
    apex = bm.verts.new((cx0, -cz0, cy0 + height))
    for iv in range(v_n - 1):
        r0, r1 = rings[iv], rings[iv + 1]
        for iu in range(u_n):
            iu2 = (iu + 1) % u_n
            bm.faces.new((r0[iu], r0[iu2], r1[iu2], r1[iu]))
    top_r = rings[-1]
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((top_r[iu], top_r[iu2], apex))
    # Cap inner concave bell underside
    inner_c = bm.verts.new((cx0, -cz0, cy0 + height * 0.35))
    bot_r = rings[0]
    for iu in range(u_n):
        iu2 = (iu + 1) % u_n
        bm.faces.new((bot_r[iu2], bot_r[iu], inner_c))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj, scale=0.08)
    return sk._tag(parts, obj, name, mat, color, role)


def _organic_rim_ring(parts, name, center, rx, rz, tube_r, u_segs, tube_sides,
                      mat, color, scallop_n=7, scallop_amp=0.07, open_pos_x=False,
                      role='hull'):
    """Undulating calcareous reef rim hugging an elliptical lagoon bowl."""
    cx0, cy0, cz0 = center
    u_n = max(12, int(u_segs))
    pts = []
    for iu in range(u_n + 1):
        th = (2.0 * math.pi) * (iu / float(u_n))
        sc = 1.0 + scallop_amp * math.sin(th * scallop_n + 0.6)
        sx = cx0 + rx * sc * math.cos(th)
        sz = cz0 + rz * sc * math.sin(th)
        rim_dip = 0.0
        if open_pos_x and math.cos(th) > 0.35:
            bay_t = (math.cos(th) - 0.35) / 0.65
            rim_dip = -3.4 * (bay_t ** 1.4)
        sy = cy0 + rim_dip + 0.85 * math.sin(th * 3.0)
        pts.append((sx, sy, sz))
    return _organic_tube(parts, name, pts, tube_r, tube_r, tube_sides, mat, color,
                         oval_y=0.72, wave_amp=0.14, wave_freq=7.0, role=role)


def _elliptical_disc(parts, name, center, rx, rz, thick, segs, mat, color, role='hull'):
    """Flat elliptical lagoon water surface."""
    bm = bmesh.new()
    cx0, cy0, cz0 = center
    n = max(10, int(segs))
    ht = thick * 0.5
    top_r = []
    bot_r = []
    for i in range(n):
        th = (2.0 * math.pi) * (i / float(n))
        sx = cx0 + rx * math.cos(th)
        sz = cz0 + rz * math.sin(th)
        top_r.append(bm.verts.new((sx, -sz, cy0 + ht)))
        bot_r.append(bm.verts.new((sx, -sz, cy0 - ht)))
    c_top = bm.verts.new((cx0, -cz0, cy0 + ht))
    c_bot = bm.verts.new((cx0, -cz0, cy0 - ht))
    for i in range(n):
        i2 = (i + 1) % n
        bm.faces.new((top_r[i], top_r[i2], c_top))
        bm.faces.new((bot_r[i2], bot_r[i], c_bot))
        bm.faces.new((top_r[i], bot_r[i], bot_r[i2], top_r[i2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=(0, 0, 0))
    sk._apply_box_uv(obj, scale=0.08)
    return sk._tag(parts, obj, name, mat, color, role)


def _bio_clutch_pod(hull, glow, glaze, mats, name, loc, rx, ry, mat_cup=INDIGO_DK,
                    glow_col=LAGOON_HI, detail=3, hanging=False):
    """Luminous ovoid sanctuary biosphere pod nestled inside an organic coral-bone cup."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    u = 14 if detail >= 3 else (10 if detail == 2 else 6)
    v = 5 if detail >= 3 else (4 if detail == 2 else 2)
    cx, cy, cz = loc
    sgn = -1.0 if hanging else 1.0
    sk.dome(hull, f'{name}-cup', (cx, cy, cz), rx * 1.04, -sgn * ry * 0.92, hmat,
            color=mat_cup, u_segs=u, v_rings=v)
    if detail >= 2:
        sk.ring_tube(hull, f'{name}-rim', (cx, cy, cz), rx * 0.98, rx * 0.24, ry * 0.30,
                     hmat, color=NACRE, segs=u, bevel=0.08)
    # Embed canopy & luminous heart slightly inside the coral cup so zero gap on any LOD
    sk.dome(glaze, f'{name}-canopy', (cx, cy - sgn * 0.18, cz), rx * 0.94, sgn * (ry * 0.98 + 0.22), zmat,
            color=LAGOON_GZ, u_segs=u, v_rings=v)
    sk.dome(glow, f'{name}-heart', (cx, cy - sgn * 0.14, cz), rx * 0.58, sgn * (ry * 0.62 + 0.24), gmat,
            color=glow_col, u_segs=max(6, u - 4), v_rings=max(2, v - 1))


def _woven_reef_bridge(hull, glow, mats, name, p0, p1, arch_h, s_wave, detail=3,
                       main_col=NACRE, side_col=PEARL, vein_col=LAGOON_GLW):
    """Multi-strand S-curved woven calcareous bone-lace bridge uniting reef atolls."""
    hmat, gmat = mats['hull'], mats['emissive']
    n_b = _auto_segs(p0, p1, detail, 10)
    sides = 7 if detail >= 2 else 5
    a, b = Vector(p0), Vector(p1)
    diff = b - a
    horiz = Vector((diff.x, 0.0, diff.z))
    perp = Vector((-horiz.z, 0.0, horiz.x)).normalized() if horiz.length > 1e-4 else Vector((0, 0, 1))

    _organic_arc(hull, f'{name}-spine', p0, p1, arch_h, 2.25, 1.95, n_b, sides,
                 hmat, main_col, bulge=0.14, s_wave=s_wave, oval_y=0.78)
    for side in (-1.0, 1.0):
        pa = (a.x + perp.x * 2.2 * side, a.y - 0.8, a.z + perp.z * 2.2 * side)
        pb = (b.x + perp.x * 1.9 * side, b.y - 0.8, b.z + perp.z * 1.9 * side)
        _organic_arc(hull, f'{name}-chord-{int(side)}', pa, pb, arch_h - 1.8, 1.05, 0.95,
                     n_b, max(5, sides - 2), hmat, side_col if side > 0 else JADE_CARAP,
                     lat_bow=2.4 * side, s_wave=s_wave * 0.85)
    if detail >= 2:
        n_ribs = 7 if detail >= 3 else 4
        for ri in range(1, n_ribs):
            t = ri / float(n_ribs)
            c = a.lerp(b, t)
            s1 = math.sin(t * math.pi)
            sw = math.sin(t * 2.0 * math.pi) * s_wave
            cy = c.y + s1 * arch_h
            cx = c.x + perp.x * sw
            cz = c.z + perp.z * sw
            span_w = 2.1 + 1.9 * s1
            r0 = (cx - perp.x * span_w, cy - 1.1, cz - perp.z * span_w)
            r1 = (cx + perp.x * span_w, cy - 1.1, cz + perp.z * span_w)
            _organic_arc(hull, f'{name}-rib-{ri}', r0, r1, 2.2, 0.45, 0.45,
                         5 if detail >= 3 else 3, 5, hmat, CORAL_ROSE if ri % 2 == 0 else NACRE)
    _organic_arc(glow, f'{name}-nerve', (a.x, a.y + 1.3, a.z), (b.x, b.y + 1.3, b.z),
                 arch_h, 0.34, 0.28, max(6, n_b // 2), 5, gmat, vein_col, s_wave=s_wave, role='emissive')


def _petal_vein_tree(glow, name, yaw_rad, base_r, tip_r, base_y, tip_y, max_w,
                     thick, curl_in, yaw_twist, asym_lean, center, gmat, col_a, col_b, detail=3):
    """Surface-hugging branching bioluminescent nerve vein network embedded along inner petal tissue."""
    segs = 9 if detail >= 3 else (6 if detail == 2 else 4)
    # Main trunk half-embedded directly along the inner petal face (zero air gap at any LOD)
    main_pts = []
    for k in range(segs + 1):
        t = 0.08 + 0.82 * (k / float(segs))
        pos, rdir = _petal_surface_pt(
            t, 0.0, yaw_rad, base_r, tip_r, base_y, tip_y,
            max_w, curl_in, yaw_twist, asym_lean, center
        )
        p = pos - rdir * (thick * 0.30)
        main_pts.append((p.x, p.y, p.z))
    _organic_tube(glow, f'{name}-trunk', main_pts, 0.58, 0.22, 5, gmat, col_a, role='emissive')

    # 4 delicate side nerve branches fanning upward across inner petal concavity (2 pairs!)
    if detail >= 2:
        branch_starts = (0.20, 0.44) if detail >= 3 else (0.28,)
        for bi, t0 in enumerate(branch_starts):
            for side in (-1.0, 1.0):
                b_pts = []
                for k in range(6):
                    u = k / 5.0
                    t = t0 + (0.34 - bi * 0.05) * u
                    s = side * (u ** 0.80) * (0.72 - bi * 0.12)
                    pos, rdir = _petal_surface_pt(
                        t, s, yaw_rad, base_r, tip_r, base_y, tip_y,
                        max_w, curl_in, yaw_twist, asym_lean, center
                    )
                    p = pos - rdir * (thick * 0.26)
                    b_pts.append((p.x, p.y, p.z))
                _organic_tube(glow, f'{name}-br{bi}-{int(side)}', b_pts, 0.40, 0.18, 4,
                              gmat, col_b if bi == 0 else col_a, role='emissive')


def _floating_spore_atoll(hull, glow, glaze, mats, name, center, scale, yaw_off, detail=3):
    """Substantial coherent floating outer Bioluminescent Spore-Atoll Island (>= 180 4u voxels)."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cy, cz = center
    s = float(scale)
    _organic_lagoon_bowl(hull, f'{name}-body', (cx, cy, cz), 9.2 * s, 7.8 * s, 8.6 * s,
                         18 if detail >= 2 else 10, 6 if detail >= 2 else 4,
                         hmat, INDIGO, scallop_n=5, scallop_amp=0.09)
    sk.dome(hull, f'{name}-cap', (cx, cy - 0.2 * s, cz), 8.6 * s, 4.2 * s, hmat,
            color=TEAL_DEEP, u_segs=16 if detail >= 2 else 10, v_rings=5 if detail >= 2 else 3)
    _organic_rim_ring(hull, f'{name}-rim', (cx, cy + 0.6 * s, cz), 8.4 * s, 7.2 * s, 1.85 * s,
                      24 if detail >= 3 else 14, 6, hmat, NACRE, scallop_n=5, scallop_amp=0.09)
    _elliptical_disc(glaze, f'{name}-pool', (cx, cy + 2.8 * s, cz), 5.6 * s, 4.8 * s, 0.55,
                     14 if detail >= 2 else 8, zmat, LAGOON_GZ)
    sk.dome(glow, f'{name}-heart', (cx, cy + 3.0 * s, cz), 3.4 * s, 2.2 * s, gmat,
            color=LAGOON_HI, u_segs=12 if detail >= 2 else 8, v_rings=4)
    tap = [(cx + math.cos(yaw_off) * 0.6 * k, cy - (6.0 + k * 2.1) * s, cz + math.sin(yaw_off) * 0.6 * k)
           for k in range(5)]
    _organic_tube(hull, f'{name}-root', tap, 3.6 * s, 0.55 * s, 7 if detail >= 2 else 5, hmat, PEARL)
    sk.dome(glow, f'{name}-rlamp', tap[-1], 0.9 * s, -1.1 * s, gmat, color=HEARTH_GLD, u_segs=8, v_rings=3)
    for pi in range(3):
        ang = yaw_off + pi * (2.0 * math.pi / 3.0) + (0.25 if pi == 1 else 0.0)
        _sculpted_petal(hull, f'{name}-pet-{pi}', ang,
                        base_r=5.8 * s, tip_r=11.8 * s, base_y=-1.0 * s,
                        tip_y=(11.5 + pi * 2.2) * s, max_w=8.4 * s, thick=1.15 * s,
                        mat=hmat, color=NACRE if pi % 2 == 0 else CORAL_ROSE,
                        curl_in=0.44, yaw_twist=0.18 * (1 if pi % 2 == 0 else -1),
                        asym_lean=0.25 * (1 if pi % 2 == 0 else -1),
                        u_segs=5 if detail >= 2 else 4, v_segs=6 if detail >= 3 else 4,
                        center=(cx, cy, cz))
        if detail >= 2:
            pa = ang + 0.95
            px, pz = cx + math.cos(pa) * 7.6 * s, cz + math.sin(pa) * 6.8 * s
            _bio_clutch_pod(hull, glow, glaze, mats, f'{name}-pod-{pi}', (px, cy + 0.5 * s, pz),
                            2.8 * s, 2.4 * s, mat_cup=INDIGO_DK,
                            glow_col=HEARTH_GLD if pi == 0 else LAGOON_HI, detail=min(detail, 2))


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    tube_sides = 8 if detail >= 2 else 5
    bowl_c = (-6.0, -2.0, 0.0)
    bx0, by0, bz0 = bowl_c

    # =========================================================================
    # 1. COLOSSAL OPEN TIDAL LAGOON BASIN (off-center at (-6, -2, 0), r ~ 26)
    # =========================================================================
    _organic_lagoon_bowl(hull, 'lagoon-bowl', bowl_c, 26.8, 24.2, 13.5,
                         36 if detail >= 3 else (22 if detail == 2 else 14),
                         10 if detail >= 3 else 6,
                         hmat, INDIGO, scallop_n=7, scallop_amp=0.075, open_pos_x=True)
    _organic_lagoon_bowl(hull, 'lagoon-jade-under', (bx0, by0 - 3.0, bz0), 23.2, 20.8, 12.2,
                         26 if detail >= 3 else 16, 7 if detail >= 3 else 4,
                         hmat, TEAL_DEEP, scallop_n=5, scallop_amp=0.06)
    _organic_rim_ring(hull, 'lagoon-rim-nacre', (bx0, by0 + 0.4, bz0), 25.4, 22.8, 3.1,
                      56 if detail >= 3 else (28 if detail == 2 else 16),
                      tube_sides, hmat, NACRE, scallop_n=7, scallop_amp=0.075, open_pos_x=True)
    if detail >= 2:
        _organic_rim_ring(hull, 'lagoon-rim-coral', (bx0, by0 + 2.1, bz0), 22.6, 20.4, 1.55,
                          44 if detail >= 3 else 24, 6, hmat, CORAL_ROSE,
                          scallop_n=9, scallop_amp=0.06, open_pos_x=True)

    # Shimmering Luminous Turquoise Tidal Lagoon Water + Warm Golden Coral Hearth Reef
    _elliptical_disc(glaze, 'lagoon-water-outer', (bx0 + 1.5, by0 + 0.65, bz0), 22.6, 19.8, 0.55,
                     28 if detail >= 2 else 14, zmat, LAGOON_GZ)
    _elliptical_disc(glow, 'lagoon-water-glow', (bx0 + 1.0, by0 + 0.92, bz0), 17.8, 15.2, 0.28,
                     24 if detail >= 2 else 12, gmat, LAGOON_GLW)
    hx, hy, hz = bx0 - 2.5, by0 + 0.95, bz0 - 1.2
    # Deeply rooted coral hearth mound penetrating lagoon-bowl solidly on ALL LODs
    sk.dome(hull, 'hearth-reef-base', (hx, hy - 5.4, hz), 8.6, 7.0, hmat, color=CORAL_ROSE,
            u_segs=18 if detail >= 2 else 10, v_rings=5)
    sk.dome(glow, 'hearth-reef-glow', (hx, hy + 0.45, hz), 5.6, 3.1, gmat, color=HEARTH_GLD,
            u_segs=16 if detail >= 2 else 10, v_rings=5)
    for ci, (ang_d, reach, ch) in enumerate(((40, 6.2, 9.5), (135, 7.5, 13.5), (210, 6.8, 11.2), (305, 5.8, 8.6))):
        th = math.radians(ang_d)
        pts = [
            (hx + math.cos(th) * 1.4, hy + 0.5, hz + math.sin(th) * 1.4),
            (hx + math.cos(th) * reach * 0.62, hy + ch * 0.48, hz + math.sin(th) * reach * 0.62),
            (hx + math.cos(th + 0.25) * reach, hy + ch, hz + math.sin(th + 0.25) * reach),
        ]
        _organic_tube(hull, f'hearth-antler-{ci}', pts, 1.35, 0.24, 6, hmat,
                      NACRE if ci % 2 == 0 else CORAL_ROSE, bulge=0.12)
        if detail >= 2:
            sk.dome(glow, f'hearth-bud-{ci}', pts[-1], 0.85, 1.05, gmat,
                    color=HEARTH_GLD if ci % 2 == 0 else LAGOON_HI, u_segs=8, v_rings=3)

    if detail >= 2:
        for bi, deg in enumerate((76, 148, 218, 286)):
            th = math.radians(deg)
            p0 = (hx + math.cos(th) * 4.8, hy + 0.4, hz + math.sin(th) * 4.8)
            p1 = (bx0 + math.cos(th) * 23.5, by0 + 1.0, bz0 + math.sin(th) * 21.2)
            _organic_arc(hull, f'lagoon-walk-{bi}', p0, p1, 3.6, 0.85, 0.72,
                         _auto_segs(p0, p1, detail, 6), 6, hmat, NACRE, s_wave=2.2 * (1 if bi % 2 == 0 else -1))

    # Undulating Ventral Coral Taproot & Flying Root-Ribs plunging to y = -37.5
    tap_pts = [(bx0 - 0.8 + math.sin(k * 0.55) * 1.4, -12.0 - k * 2.45, bz0 + math.cos(k * 0.45) * 1.1)
               for k in range(11)]
    _organic_tube(hull, 'ventral-taproot', tap_pts, 7.2, 1.25, 10 if detail >= 2 else 6,
                  hmat, INDIGO_DK, bulge=0.14)
    # Seat every ventral collar tightly around the taproot centerline so zero air gap on all LODs
    for vi, (tk, vr, vw, vc) in enumerate(((2.65, 6.2, 3.2, JADE_CARAP), (5.5, 5.2, 2.8, CORAL_DEEP), (8.16, 3.4, 2.2, PEARL))):
        vx = bx0 - 0.8 + math.sin(tk * 0.55) * 1.4
        vy = -12.0 - tk * 2.45
        vz = bz0 + math.cos(tk * 0.45) * 1.1
        sk.ring_tube(hull, f'ventral-collar-{vi}', (vx, vy, vz), vr, vw, 1.65, hmat,
                     color=vc, segs=22 if detail >= 2 else 12, bevel=0.28)
    sk.dome(glow, 'ventral-lantern', tap_pts[-1], 2.2, -2.1, gmat, color=LAGOON_HI, u_segs=10, v_rings=4)
    for ri, deg in enumerate((48, 108, 165, 222, 278, 326)):
        th = math.radians(deg)
        p0 = (bx0 + math.cos(th) * 4.5, -28.0 + (ri % 2) * 3.0, bz0 + math.sin(th) * 4.5)
        p1 = (bx0 + math.cos(th) * 22.8, by0 - 3.5, bz0 + math.sin(th) * 20.5)
        _organic_arc(hull, f'ventral-rib-{ri}', p0, p1, -3.2, 1.35, 1.45,
                     _auto_segs(p0, p1, detail, 6), 6, hmat,
                     JADE_CARAP if ri % 2 == 0 else PEARL, lat_bow=2.5 * (1 if ri % 2 == 0 else -1))

    # =========================================================================
    # 2. SEVEN SWEEPING ASYMMETRICAL TRANSLUCENT-MEMBRANE SANCTUARY PETALS
    #    Enveloping broad conch-like orchid hoods with surface-hugging violet/cyan veins!
    # =========================================================================
    u_p = 10 if detail >= 3 else (6 if detail == 2 else 4)
    v_p = 14 if detail >= 3 else (7 if detail == 2 else 4)
    # (deg, base_r, tip_r, base_y, tip_y, max_w, thick, curl, twist, asym, outer_col, mem_col, va, vb)
    hero_petals = [
        (148, 19.5, 38.5, -3.2, 46.8, 28.5, 2.0, 0.56, +0.26, +0.34, NACRE,      INDIGO,    VIOLET_VEIN, LAGOON_GLW),
        (210, 19.5, 37.5, -3.4, 42.8, 27.0, 1.9, 0.52, -0.24, -0.32, PEARL,      LAGOON_GZ, LAGOON_GLW,  VIOLET_VEIN),
        (110, 19.0, 35.5, -2.6, 37.2, 22.5, 1.7, 0.46, +0.28, +0.28, NACRE,      INDIGO,    VIOLET_VEIN, HEARTH_GLD),
        (252, 19.0, 36.0, -2.8, 34.8, 23.0, 1.7, 0.48, -0.26, -0.28, JADE_CARAP, LAGOON_GZ, LAGOON_HI,   VIOLET_VEIN),
        ( 70, 18.5, 32.0, -3.0, 26.5, 19.5, 1.5, 0.36, +0.22, +0.24, PEARL,      INDIGO,    LAGOON_GLW,  HEARTH_GLD),
        (292, 18.5, 32.5, -3.0, 24.5, 19.5, 1.5, 0.38, -0.22, -0.24, CORAL_ROSE, LAGOON_GZ, HEARTH_GLD,  VIOLET_VEIN),
        (178, 19.0, 30.0, -1.5, 48.8, 17.5, 1.8, 0.62, +0.12, +0.18, NACRE,      INDIGO,    HEARTH_GLD,  LAGOON_HI),
    ]
    for i, (deg, br, tr, by_, ty_, mw, thk, curl, tw, asym, ocol, mcol, va, vb) in enumerate(hero_petals):
        th = math.radians(deg)
        _sculpted_petal(hull, f'hero-petal-{i}', th, br, tr, by_, ty_, mw, thk,
                        hmat, ocol, curl_in=curl, yaw_twist=tw, asym_lean=asym,
                        u_segs=u_p, v_segs=v_p, center=bowl_c, dorsal_keel=1.55)
        # Inner translucent bioluminescent membrane shell embedded flush into inner petal surface
        _sculpted_petal(glaze, f'hero-mem-{i}', th, br - 0.35, tr - 0.55, by_ + 1.0, ty_ - 2.4,
                        mw * 0.78, 0.56, zmat, mcol, curl_in=curl, yaw_twist=tw, asym_lean=asym,
                        u_segs=max(5, u_p - 2), v_segs=max(5, v_p - 3), center=bowl_c)
        # Surface-hugging branching violet & turquoise bioluminescent nerve vein tree embedded in petal!
        _petal_vein_tree(glow, f'hero-vein-{i}', th, br, tr, by_, ty_,
                         mw, thk, curl, tw, asym, bowl_c, gmat, va, vb, detail=detail)
        if detail >= 2:
            cx_b = bx0 + math.cos(th) * (br + 4.8)
            cz_b = bz0 + math.sin(th) * (br + 4.8)
            sk.dome(hull, f'petal-reef-cush-{i}', (cx_b, by0 + 1.0, cz_b), 4.8, 3.4, hmat,
                    color=CORAL_ROSE if i % 2 == 0 else JADE_CARAP, u_segs=10, v_rings=4)
            _bio_clutch_pod(hull, glow, glaze, mats, f'petal-root-pod-{i}',
                            (bx0 + math.cos(th + 0.16) * (br + 6.0), by0 + 1.4, bz0 + math.sin(th + 0.16) * (br + 6.0)),
                            3.1, 2.4, mat_cup=INDIGO_DK,
                            glow_col=LAGOON_HI if i % 2 == 0 else HEARTH_GLD, detail=min(detail, 2))
            p_rib0 = (bx0 + math.cos(th) * (br + 5.6), by0 - 4.0, bz0 + math.sin(th) * (br + 5.6))
            p_mid, _ = _petal_surface_pt(0.55, 0.0, th, br, tr, by_, ty_, mw, curl, tw, asym, bowl_c)
            _organic_arc(hull, f'petal-flyrib-{i}', p_rib0, (p_mid.x, p_mid.y, p_mid.z), 3.6, 1.25, 0.65,
                         _auto_segs(p_rib0, (p_mid.x, p_mid.y, p_mid.z), detail, 6), 6, hmat, PEARL, lat_bow=2.0)

    # Seat crest beacon calyx & gem right on the exact crest tip of hero-petal-6 (178 deg)!
    p6 = hero_petals[6]
    crest_pt, _ = _petal_surface_pt(0.95, 0.0, math.radians(p6[0]), p6[1], p6[2], p6[3], p6[4],
                                    p6[5], p6[7], p6[8], p6[9], bowl_c)
    sk.dome(hull, 'crest-beacon-calyx', (crest_pt.x, crest_pt.y - 0.6, crest_pt.z), 2.5, 2.2, hmat,
            color=NACRE, u_segs=12 if detail >= 2 else 8, v_rings=4)
    sk.dome(glow, 'crest-beacon-gem', (crest_pt.x, crest_pt.y + 0.6, crest_pt.z), 1.85, 2.4, gmat,
            color=HEARTH_GLD, u_segs=12 if detail >= 2 else 8, v_rings=4)
    beacon_pos = (crest_pt.x, crest_pt.y + 1.85, crest_pt.z)

    # =========================================================================
    # 3. SPRAWLING ORGANIC REEF ARCHIPELAGO
    #    5 Irregular S-Curved Woven-Bone Bridges (62, 128, 176, 228, 296 deg)
    #    + 5 Wildly Distinct Biomorphic Atoll Formations + 3 Detached Spore-Atoll Islands!
    # =========================================================================
    # --- Atoll 1 (62 deg -> (26, +9, +58)): Ruffled Jellyfish-Conservatory Clutch ---
    a1 = (26.0, 9.0, 58.0)
    th1 = math.atan2(a1[2] - bz0, a1[0] - bx0)
    _woven_reef_bridge(hull, glow, mats, 'bridge-1',
                       (bx0 + math.cos(th1) * 18.5, by0 - 0.5, bz0 + math.sin(th1) * 17.5),
                       (a1[0] - math.cos(th1) * 5.0, a1[1] - 0.8, a1[2] - math.sin(th1) * 5.0),
                       arch_h=5.2, s_wave=4.8, detail=detail, vein_col=LAGOON_GLW)
    # Ruffled scalloped biomorphic jellyfish umbrella canopy (replaces simple hemisphere!)
    _ruffled_bell(hull, 'a1-umbrella', (a1[0], a1[1] + 0.6, a1[2]), 13.0, 9.2,
                  lobes=7, ruffle_amp=0.11, u_segs=28 if detail >= 3 else 16,
                  v_rings=8 if detail >= 3 else 4, mat=hmat, color=NACRE)
    sk.dome(hull, 'a1-under-cup', (a1[0], a1[1] + 0.8, a1[2]), 11.2, -4.0, hmat, color=INDIGO,
            u_segs=18 if detail >= 2 else 10, v_rings=4)
    _organic_rim_ring(hull, 'a1-rim', (a1[0], a1[1] + 0.5, a1[2]), 12.6, 12.2, 1.55,
                      30 if detail >= 3 else 16, 6, hmat, CORAL_ROSE, scallop_n=7, scallop_amp=0.11)
    _bio_clutch_pod(hull, glow, glaze, mats, 'a1-hang-main', (a1[0], a1[1] - 3.2, a1[2]),
                    6.8, 7.6, mat_cup=TEAL_DEEP, glow_col=LAGOON_HI, detail=detail, hanging=True)
    for k in range(3):
        ang = math.radians(30 + k * 120)
        hx1, hz1 = a1[0] + math.cos(ang) * 9.8, a1[2] + math.sin(ang) * 9.8
        _organic_arc(hull, f'a1-rib-{k}', (a1[0] + math.cos(ang) * 3.0, a1[1] + 8.4, a1[2] + math.sin(ang) * 3.0),
                     (hx1, a1[1] - 1.5, hz1), 3.0, 0.95, 1.05, 6 if detail >= 3 else 4, 6, hmat, PEARL)
        _bio_clutch_pod(hull, glow, glaze, mats, f'a1-hang-{k}', (hx1, a1[1] - 1.8, hz1),
                        3.6, 4.4, mat_cup=INDIGO_DK, glow_col=HEARTH_GLD if k == 0 else LAGOON_GLW,
                        detail=min(detail, 2), hanging=True)
    # Gracefully sweeping curled organic horn rising off the jellyfish canopy (NOT a straight cone!)
    a1_horn = [(a1[0] + math.sin(k * 0.45) * 2.4, a1[1] + 8.6 + k * 2.3, a1[2] + math.cos(k * 0.4) * 1.8 - 1.8)
               for k in range(8)]
    _organic_tube(hull, 'a1-horn', a1_horn, 2.3, 0.24, 7 if detail >= 2 else 5, hmat, JADE_CARAP, bulge=0.12)
    sk.dome(glow, 'a1-lamp', a1_horn[-1], 1.35, 1.8, gmat, color=HEARTH_GLD, u_segs=8, v_rings=3)

    # --- Atoll 2 (128 deg -> (-49, -6, +55)): Terraced Twin Mini-Lagoon Reef ---
    a2 = (-49.0, -6.0, 55.0)
    th2 = math.atan2(a2[2] - bz0, a2[0] - bx0)
    _woven_reef_bridge(hull, glow, mats, 'bridge-2',
                       (bx0 + math.cos(th2) * 18.5, by0 - 0.8, bz0 + math.sin(th2) * 17.5),
                       (a2[0] - math.cos(th2) * 5.5, a2[1] - 0.8, a2[2] - math.sin(th2) * 5.5),
                       arch_h=3.8, s_wave=-5.4, detail=detail, main_col=PEARL, vein_col=VIOLET_VEIN)
    _organic_lagoon_bowl(hull, 'a2-pool-lo', a2, 13.8, 11.8, 9.2,
                         24 if detail >= 3 else 14, 6 if detail >= 3 else 4,
                         hmat, INDIGO, scallop_n=6, scallop_amp=0.08)
    _organic_rim_ring(hull, 'a2-rim-lo', (a2[0], a2[1] + 0.5, a2[2]), 13.2, 11.2, 1.9,
                      30 if detail >= 3 else 16, 6, hmat, NACRE, scallop_n=6, scallop_amp=0.08)
    _elliptical_disc(glaze, 'a2-water-lo', (a2[0], a2[1] + 0.65, a2[2]), 11.4, 9.6, 0.45,
                     18 if detail >= 2 else 10, zmat, LAGOON_GZ)
    _elliptical_disc(glow, 'a2-glow-lo', (a2[0], a2[1] + 0.90, a2[2]), 8.4, 7.0, 0.22,
                     14 if detail >= 2 else 8, gmat, LAGOON_GLW)
    a2_hi = (a2[0] - 6.8, a2[1] + 5.8, a2[2] + 5.2)
    _organic_lagoon_bowl(hull, 'a2-pool-hi', a2_hi, 8.6, 7.6, 7.2,
                         18 if detail >= 2 else 10, 5, hmat, TEAL_DEEP, scallop_n=5, scallop_amp=0.07)
    _elliptical_disc(glaze, 'a2-water-hi', (a2_hi[0], a2_hi[1] + 0.55, a2_hi[2]), 7.2, 6.2, 0.40,
                     14 if detail >= 2 else 8, zmat, LAGOON_GZ)
    sk.dome(hull, 'a2-hearth-base', (a2_hi[0], a2_hi[1] - 2.6, a2_hi[2]), 4.8, 3.6, hmat,
            color=CORAL_ROSE, u_segs=12 if detail >= 2 else 8, v_rings=4)
    sk.dome(glow, 'a2-hearth-hi', (a2_hi[0], a2_hi[1] + 0.55, a2_hi[2]), 3.8, 2.3, gmat,
            color=HEARTH_GLD, u_segs=10, v_rings=3)
    _organic_arc(glow, 'a2-spill', (a2_hi[0] + 4.5, a2_hi[1] + 0.4, a2_hi[2] - 3.6),
                 (a2[0] - 1.5, a2[1] + 0.8, a2[2] + 1.2), 1.4, 1.15, 1.35, 6, 6, gmat, LAGOON_HI, role='emissive')
    for k, ang_d in enumerate((105, 165, 228)):
        _sculpted_petal(hull, f'a2-pet-{k}', math.radians(ang_d),
                        9.2, 17.5, -1.0, 19.5 + k * 2.5, 11.4, 1.25, hmat,
                        CORAL_ROSE if k == 1 else NACRE, curl_in=0.44, yaw_twist=0.18,
                        asym_lean=0.22, u_segs=5 if detail >= 2 else 4, v_segs=7 if detail >= 3 else 4, center=a2)

    # --- Atoll 3 (176 deg -> (-71, +12, +4)): Nautilus Bone-Shell Spire ---
    a3 = (-71.0, 12.0, 4.0)
    th3 = math.atan2(a3[2] - bz0, a3[0] - bx0)
    _woven_reef_bridge(hull, glow, mats, 'bridge-3',
                       (bx0 + math.cos(th3) * 19.5, by0 + 0.4, bz0 + math.sin(th3) * 18.0),
                       (a3[0] - math.cos(th3) * 4.5, a3[1] - 2.0, a3[2] - math.sin(th3) * 4.5),
                       arch_h=6.8, s_wave=5.2, detail=detail, main_col=NACRE, vein_col=LAGOON_HI)
    naut_pts = []
    n_naut = 26 if detail >= 3 else (16 if detail == 2 else 10)
    for k in range(n_naut + 1):
        t = k / float(n_naut)
        ang = t * math.pi * 2.45 + 0.4
        rad = 9.2 * ((1.0 - t) ** 0.72) + 0.6
        nx = a3[0] + math.cos(ang) * rad * 0.75
        nz = a3[2] + math.sin(ang) * rad
        ny = a3[1] - 5.5 + 34.5 * (t ** 1.12)
        naut_pts.append((nx, ny, nz))
    _organic_tube(hull, 'a3-nautilus', naut_pts, 5.8, 0.35, 9 if detail >= 2 else 6,
                  hmat, NACRE, oval_y=1.15, wave_amp=0.12, wave_freq=8.0)
    sk.dome(hull, 'a3-base-cup', (a3[0], a3[1] - 3.5, a3[2]), 10.2, -9.0, hmat,
            color=INDIGO, u_segs=18 if detail >= 2 else 10, v_rings=5)
    _bio_clutch_pod(hull, glow, glaze, mats, 'a3-pod-a', (a3[0] + 2.5, a3[1] - 1.5, a3[2] + 7.2),
                    4.4, 3.8, mat_cup=TEAL_DEEP, glow_col=LAGOON_HI, detail=detail)
    _bio_clutch_pod(hull, glow, glaze, mats, 'a3-pod-b', (a3[0] + 1.5, a3[1] - 2.0, a3[2] - 7.8),
                    4.0, 3.4, mat_cup=CORAL_DEEP, glow_col=HEARTH_GLD, detail=detail)
    sk.dome(glow, 'a3-apex-pearl', naut_pts[-1], 1.45, 2.0, gmat, color=HEARTH_GLD, u_segs=10, v_rings=3)
    if detail >= 2:
        vein_naut = []
        sub_pts = naut_pts[::2]
        for i, p in enumerate(sub_pts):
            t_n = i / float(max(1, len(sub_pts) - 1))
            r_local = (5.8 + (0.35 - 5.8) * t_n) * 0.72
            vein_naut.append((p[0] + r_local * math.cos(i * 0.4), p[1], p[2] + r_local * math.sin(i * 0.4)))
        _organic_tube(glow, 'a3-naut-vein', vein_naut, 0.52, 0.20, 5, gmat, VIOLET_VEIN, role='emissive')

    # --- Atoll 4 (228 deg -> (-52, -11, -52)): Coral-Rose Reef Garden & Flying-Rib Brood Arch ---
    a4 = (-52.0, -11.0, -52.0)
    th4 = math.atan2(a4[2] - bz0, a4[0] - bx0)
    _woven_reef_bridge(hull, glow, mats, 'bridge-4',
                       (bx0 + math.cos(th4) * 18.5, by0 - 1.5, bz0 + math.sin(th4) * 17.5),
                       (a4[0] - math.cos(th4) * 5.5, a4[1] - 0.8, a4[2] - math.sin(th4) * 5.5),
                       arch_h=3.2, s_wave=-4.6, detail=detail, main_col=JADE_CARAP, vein_col=HEARTH_GLD)
    _organic_lagoon_bowl(hull, 'a4-shelf', a4, 14.5, 13.0, 8.8,
                         22 if detail >= 3 else 14, 6 if detail >= 3 else 4,
                         hmat, CORAL_DEEP, scallop_n=7, scallop_amp=0.10)
    _organic_rim_ring(hull, 'a4-rim', (a4[0], a4[1] + 0.6, a4[2]), 13.8, 12.2, 2.0,
                      28 if detail >= 3 else 16, 6, hmat, CORAL_ROSE, scallop_n=7, scallop_amp=0.09)
    for k in range(3):
        ang = math.radians(20 + k * 60)
        p0 = (a4[0] + math.cos(ang) * 13.0, a4[1] + 0.5, a4[2] + math.sin(ang) * 11.5)
        p1 = (a4[0] - math.cos(ang) * 13.0, a4[1] + 0.5, a4[2] - math.sin(ang) * 11.5)
        _organic_arc(hull, f'a4-flyarch-{k}', p0, p1, 14.5 + k * 2.2, 1.35, 1.35,
                     _auto_segs(p0, p1, detail, 10), 7 if detail >= 2 else 5, hmat,
                     NACRE if k % 2 == 0 else PEARL, lat_bow=3.2 * (1 if k % 2 == 0 else -1))
    _bio_clutch_pod(hull, glow, glaze, mats, 'a4-brood-c', (a4[0], a4[1] + 1.2, a4[2]),
                    5.2, 4.6, mat_cup=INDIGO_DK, glow_col=HEARTH_GLD, detail=detail)
    for k in range(4):
        ang = math.radians(45 + k * 90)
        _bio_clutch_pod(hull, glow, glaze, mats, f'a4-brood-{k}',
                        (a4[0] + math.cos(ang) * 7.8, a4[1] + 0.8, a4[2] + math.sin(ang) * 7.2),
                        3.2, 2.8, mat_cup=TEAL_DEEP, glow_col=LAGOON_HI if k % 2 == 0 else HEARTH_GLD,
                        detail=min(detail, 2))

    # --- Atoll 5 (296 deg -> (24, +6, -58)): Sweeping Orchid Crest & Sensory Vault ---
    a5 = (24.0, 6.0, -58.0)
    th5 = math.atan2(a5[2] - bz0, a5[0] - bx0)
    _woven_reef_bridge(hull, glow, mats, 'bridge-5',
                       (bx0 + math.cos(th5) * 18.5, by0 - 0.5, bz0 + math.sin(th5) * 17.5),
                       (a5[0] - math.cos(th5) * 5.0, a5[1] - 0.8, a5[2] - math.sin(th5) * 5.0),
                       arch_h=4.8, s_wave=4.5, detail=detail, main_col=PEARL, vein_col=LAGOON_GLW)
    _organic_lagoon_bowl(hull, 'a5-base', a5, 12.2, 11.4, 9.6,
                         20 if detail >= 3 else 12, 6 if detail >= 3 else 4,
                         hmat, TEAL_DEEP, scallop_n=5, scallop_amp=0.08)
    _bio_clutch_pod(hull, glow, glaze, mats, 'a5-vault', (a5[0], a5[1] + 1.0, a5[2]),
                    7.4, 6.8, mat_cup=INDIGO_DK, glow_col=LAGOON_HI, detail=detail)
    for k, (ang_d, ty5, col5) in enumerate(((240, 29.0, NACRE), (322, 24.5, CORAL_ROSE), (165, 18.0, PEARL))):
        _sculpted_petal(hull, f'a5-orchid-{k}', math.radians(ang_d),
                        8.0, 16.5, -1.5, ty5, 11.8, 1.35, hmat, col5,
                        curl_in=0.44, yaw_twist=-0.20 if k == 0 else 0.18, asym_lean=0.22 * (-1 if k == 0 else 1),
                        u_segs=6 if detail >= 2 else 4, v_segs=8 if detail >= 3 else 4, center=a5)
        if k < 2:
            _petal_vein_tree(glow, f'a5-vein-{k}', math.radians(ang_d), 8.0, 16.5, -1.5, ty5,
                             11.8, 1.35, 0.44, -0.20 if k == 0 else 0.18, 0.22 * (-1 if k == 0 else 1),
                             a5, gmat, VIOLET_VEIN if k == 0 else HEARTH_GLD, LAGOON_GLW, detail=min(detail, 2))

    # --- 3 Elevated & Ventral Bioluminescent Spore-Atoll Sanctuaries ---
    # Organically grown out of the living reef via sweeping woven-bone arches & living root-ribs
    # (present across ALL 3 LODs with deep overlap so the sanctuary is ONE continuous living organism!)
    isl_a = (-32.0, 31.0, 58.0)
    isl_b = (-64.0, -26.0, 28.0)
    isl_c = (46.0, 22.0, -56.0)
    _floating_spore_atoll(hull, glow, glaze, mats, 'spore-isl-a', isl_a, 0.96, 0.5, detail=detail)
    _floating_spore_atoll(hull, glow, glaze, mats, 'spore-isl-b', isl_b, 1.02, 2.4, detail=detail)
    _floating_spore_atoll(hull, glow, glaze, mats, 'spore-isl-c', isl_c, 0.96, 4.1, detail=detail)

    # Organic sweeping bio-tendril bridges uniting spore-isl-a into Atoll 2 & hero-petal-2!
    _woven_reef_bridge(hull, glow, mats, 'tendril-isla-a2',
                       (a2[0] + 2.0, a2[1] - 1.5, a2[2] - 1.0),
                       (isl_a[0] - 2.0, isl_a[1] - 3.5, isl_a[2] - 1.0),
                       arch_h=6.2, s_wave=-3.8, detail=detail, main_col=NACRE, side_col=CORAL_ROSE, vein_col=VIOLET_VEIN)
    p2 = hero_petals[2]
    p2_sh, _ = _petal_surface_pt(0.55, 0.0, math.radians(p2[0]), p2[1], p2[2], p2[3], p2[4],
                                 p2[5], p2[7], p2[8], p2[9], bowl_c)
    _organic_arc(hull, 'tendril-isla-pet2', (p2_sh.x, p2_sh.y, p2_sh.z),
                 (isl_a[0] + 1.5, isl_a[1] - 3.0, isl_a[2] - 4.0),
                 6.0, 1.65, 1.45, _auto_segs(p2_sh, isl_a, detail, 8), tube_sides,
                 hmat, PEARL, lat_bow=-3.6)
    _organic_arc(glow, 'tendril-isla-vein', (p2_sh.x, p2_sh.y + 0.6, p2_sh.z),
                 (isl_a[0] + 1.5, isl_a[1] - 2.4, isl_a[2] - 4.0),
                 6.0, 0.34, 0.28, _auto_segs(p2_sh, isl_a, detail, 6), 5,
                 gmat, LAGOON_GLW, lat_bow=-3.6, role='emissive')

    # Organic deep root-ribs & ascending braided vine uniting spore-isl-b into lagoon ventral root, Atoll 3 & Atoll 2!
    _woven_reef_bridge(hull, glow, mats, 'tendril-islb-ventral',
                       (bx0 - 11.0, by0 - 10.5, bz0 + 9.0),
                       (isl_b[0] + 3.5, isl_b[1] - 2.0, isl_b[2] - 1.5),
                       arch_h=-4.2, s_wave=4.0, detail=detail, main_col=JADE_CARAP, side_col=PEARL, vein_col=LAGOON_HI)
    _organic_arc(hull, 'tendril-islb-a3',
                 (isl_b[0] - 1.5, isl_b[1] - 1.5, isl_b[2] - 2.5),
                 (a3[0] + 1.5, a3[1] - 6.5, a3[2] + 2.0),
                 4.5, 1.80, 1.55, _auto_segs(isl_b, a3, detail, 8), tube_sides,
                 hmat, NACRE, lat_bow=3.8)
    _organic_arc(hull, 'tendril-islb-a2',
                 (isl_b[0] + 2.0, isl_b[1] - 1.0, isl_b[2] + 3.5),
                 (a2[0] - 2.5, a2[1] - 4.0, a2[2] - 3.0),
                 3.2, 1.50, 1.35, _auto_segs(isl_b, a2, detail, 8), tube_sides,
                 hmat, CORAL_ROSE, lat_bow=-3.2)

    # Organic sweeping woven-bone bridge & sanctuary rib uniting spore-isl-c solidly into Atoll 5 & hero-petal-5!
    _woven_reef_bridge(hull, glow, mats, 'tendril-islc-a5',
                       (a5[0] + 2.5, a5[1] - 1.5, a5[2] + 0.5),
                       (isl_c[0] - 2.5, isl_c[1] - 3.5, isl_c[2] - 0.5),
                       arch_h=5.2, s_wave=3.2, detail=detail, main_col=PEARL, side_col=CORAL_ROSE, vein_col=HEARTH_GLD)
    p5 = hero_petals[5]
    p5_sh, _ = _petal_surface_pt(0.55, 0.0, math.radians(p5[0]), p5[1], p5[2], p5[3], p5[4],
                                 p5[5], p5[7], p5[8], p5[9], bowl_c)
    _organic_arc(hull, 'tendril-islc-pet5', (p5_sh.x, p5_sh.y, p5_sh.z),
                 (isl_c[0] - 2.5, isl_c[1] - 3.0, isl_c[2] + 3.0),
                 5.4, 1.65, 1.40, _auto_segs(p5_sh, isl_c, detail, 8), tube_sides,
                 hmat, JADE_CARAP, lat_bow=3.8)
    _organic_arc(glow, 'tendril-islc-vein', (p5_sh.x, p5_sh.y + 0.6, p5_sh.z),
                 (isl_c[0] - 2.5, isl_c[1] - 2.4, isl_c[2] + 3.0),
                 5.4, 0.34, 0.28, _auto_segs(p5_sh, isl_c, detail, 6), 5,
                 gmat, HEARTH_GLD, lat_bow=3.8, role='emissive')

    # =========================================================================
    # 4. WIDE OPEN +X GLOWING CORAL LAGOON COVE (NO TUNNEL WALLS, NO HOOPS!)
    #    Undulating scalloped organic reef-shelf + sweeping outward coral-wing flank horns!
    # =========================================================================
    nx_cov = 24 if detail >= 3 else (12 if detail == 2 else 6)
    bm_floor = bmesh.new()
    f_rings = []
    for ix in range(nx_cov + 1):
        t = ix / float(nx_cov)
        x = 13.0 + (73.5 - 13.0) * t
        # Scalloped organic reef-shelf edge undulating gracefully along X (not a flat box!)
        scallop = 1.65 * math.sin(t * math.pi * 5.0) + 2.8 * math.sin(t * math.pi)
        half_w = 13.8 * (1.0 - 0.36 * (t ** 1.25)) + scallop
        keel_d = -10.8 + 3.4 * t - 1.4 * math.sin(t * math.pi)
        y_top = -5.24 - 0.12 * (t ** 1.5)
        prof = [
            (-half_w, y_top - 0.40),
            (-half_w * 0.58, y_top),
            (0.0, y_top),
            (half_w * 0.58, y_top),
            (half_w, y_top - 0.40),
            (half_w * 0.66, keel_d + 1.2),
            (0.0, keel_d),
            (-half_w * 0.66, keel_d + 1.2),
        ]
        f_rings.append([bm_floor.verts.new((x, -pz, py)) for (pz, py) in prof])
    for ix in range(nx_cov):
        r0, r1 = f_rings[ix], f_rings[ix + 1]
        for j in range(8):
            j2 = (j + 1) % 8
            bm_floor.faces.new((r0[j], r1[j], r1[j2], r0[j2]))
    bm_floor.faces.new(list(reversed(f_rings[0])))
    bm_floor.faces.new(f_rings[-1])
    bmesh.ops.recalc_face_normals(bm_floor, faces=bm_floor.faces)
    obj_fl = sk._make_mesh_obj('cove-reef-floor', bm_floor, loc=(0, 0, 0))
    sk._apply_box_uv(obj_fl, scale=0.08)
    sk._tag(hull, obj_fl, 'cove-reef-floor', hmat, INDIGO_DK, 'hull')

    # Shimmering shallow turquoise cove spillway + stepped glowing reef tidal pools (embedded in floor, y <= -5.06!)
    _elliptical_disc(glaze, 'cove-lagoon-tongue', (35.0, -5.24, 0.0), 21.5, 7.8, 0.26,
                     20 if detail >= 2 else 10, zmat, LAGOON_GZ)
    _elliptical_disc(glow, 'cove-lagoon-shimmer', (32.0, -5.20, 0.0), 15.5, 5.2, 0.24,
                     16 if detail >= 2 else 8, gmat, LAGOON_GLW)
    _elliptical_disc(glaze, 'cove-pool-outer', (62.5, -5.32, 0.0), 9.2, 4.6, 0.26,
                     16 if detail >= 2 else 8, zmat, LAGOON_GZ)
    _elliptical_disc(glow, 'cove-pool-glow', (62.5, -5.28, 0.0), 6.2, 2.8, 0.24,
                     14 if detail >= 2 else 8, gmat, LAGOON_GLW)

    # Living Lotus Lily-Pad Landing Cradle centered at (45.6, -5.05, 0.0) (all verts y <= -4.92!)
    _elliptical_disc(hull, 'lotus-pad-base', (45.6, -5.24, 0.0), 7.2, 7.2, 0.38,
                     24 if detail >= 2 else 12, hmat, TEAL_DEEP)
    sk.ring_tube(hull, 'lotus-pad-outer', (45.6, -5.18, 0.0), 6.8, 1.55, 0.34,
                 hmat, color=NACRE, segs=24 if detail >= 2 else 12, bevel=0.08 if detail >= 2 else 0.0)
    if detail >= 2:
        sk.ring_tube(hull, 'lotus-pad-coral', (45.6, -5.14, 0.0), 5.0, 0.95, 0.30,
                     hmat, color=CORAL_ROSE, segs=20, bevel=0.06)
        for li in range(8):
            ang = (2.0 * math.pi / 8.0) * li + math.pi / 8.0
            px, pz = 45.6 + math.cos(ang) * 7.6, math.sin(ang) * 7.6
            sk.dome(hull, f'lotus-tip-{li}', (px, -5.30, pz), 1.65, 0.32, hmat,
                    color=PEARL if li % 2 == 0 else JADE_CARAP, u_segs=8, v_rings=2)
    sk.ring_tube(glow, 'lotus-glow-ring', (45.6, -5.04, 0.0), 6.0, 0.42, 0.16,
                 gmat, color=LAGOON_HI, segs=24 if detail >= 2 else 12)
    sk.ring_tube(glow, 'lotus-glow-hearth', (45.6, -5.03, 0.0), 2.8, 0.36, 0.16,
                 gmat, color=HEARTH_GLD, segs=18 if detail >= 2 else 10)
    for ci, cx in enumerate((56.0, 60.2, 64.4, 68.6, 72.2)):
        sk.dome(glow, f'cove-pearl-{ci}', (cx, -5.42, 0.0), 0.80, 0.42, gmat,
                color=LAGOON_GLW if ci % 2 == 0 else HEARTH_GLD, u_segs=8 if detail >= 2 else 6, v_rings=2)
        if detail >= 2:
            for sz in (-3.6, 3.6):
                sk.dome(glow, f'cove-edge-{ci}-{int(sz)}', (cx, -5.42, sz), 0.44, 0.36, gmat,
                        color=VIOLET_VEIN, u_segs=6, v_rings=2)

    # Wide Open Distant Sweeping Coral-Wing Flank Horns (strictly |z| >= 11.4, ZERO overhead walls!)
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        # Graceful calcareous lace-rim curving organically along the scalloped cove shelf edge (y <= -5.0!)
        rim_pts = []
        n_r = 18 if detail >= 3 else (10 if detail == 2 else 6)
        for k in range(n_r + 1):
            t = k / float(n_r)
            rx = 18.0 + (71.5 - 18.0) * t
            rz = side * (13.6 + 4.4 * math.sin(t * math.pi * 0.85) + (1.4 if side > 0 else -0.6) * t)
            ry = -4.3 - 1.1 * t + 0.7 * math.sin(t * math.pi * 2.0)
            rim_pts.append((rx, ry, rz))
        _organic_tube(hull, f'cove-ridge-{s_tag}', rim_pts, 3.1, 1.45, tube_sides,
                      hmat, JADE_CARAP if side > 0 else TEAL_DEEP, oval_y=0.72, wave_amp=0.14, wave_freq=5.0)
        # Curving pearl border lip hugging the reef shelf margin (y <= -5.1!)
        lip_pts = [(16.0 + 56.0 * (k / 14.0), -5.3, side * (11.2 - 1.5 * (k / 14.0) + 1.4 * math.sin((k / 14.0) * math.pi * 4.0)))
                   for k in range(15)]
        _organic_tube(hull, f'cove-lip-{s_tag}', lip_pts, 1.15, 0.65, 6, hmat, NACRE, oval_y=0.55)
        for bi, bx_r in enumerate((26.0, 38.0, 52.0, 65.0)):
            _organic_arc(hull, f'cove-tie-{s_tag}-{bi}',
                         (bx_r, -6.2, side * 9.6), (bx_r + 1.5, -5.2, side * 16.5),
                         -1.2, 1.35, 1.25, 6 if detail >= 3 else 4, 6, hmat, INDIGO)

        # Sweeping Outward-Flaring Coral-Wing Fronds framing the wide open cove (flaring OUTWARD in +-Z!)
        wing_specs = (
            [(36.5, 16.0, 14.5, 11.0, NACRE, 68), (51.5, 17.8, 12.0, 8.8, CORAL_ROSE, 60), (66.0, 16.5, 9.2, 6.8, PEARL, 52)]
            if side > 0 else
            [(39.5, -16.4, 13.8, 10.5, PEARL, -66), (55.0, -18.4, 11.2, 8.2, JADE_CARAP, -58), (68.5, -16.8, 8.6, 6.2, CORAL_ROSE, -50)]
        )
        for hi, (hx_f, hz_f, reach_r, h_top, h_col, yaw_d) in enumerate(wing_specs):
            _sculpted_petal(hull, f'cove-wing-{s_tag}-{hi}', math.radians(yaw_d),
                            base_r=0.8, tip_r=reach_r, base_y=-4.8, tip_y=h_top,
                            max_w=8.4 - hi * 0.9, thick=1.05, mat=hmat, color=h_col,
                            curl_in=0.14, yaw_twist=-0.26 * side, asym_lean=0.28 * side,
                            u_segs=5 if detail >= 2 else 4, v_segs=7 if detail >= 3 else 4,
                            center=(hx_f, 0.0, hz_f))
            _bio_clutch_pod(hull, glow, glaze, mats, f'cove-pod-{s_tag}-{hi}',
                            (hx_f + 1.0, -2.5, hz_f - side * 1.4),
                            2.9 - hi * 0.25, 2.5 - hi * 0.2, mat_cup=INDIGO_DK,
                            glow_col=LAGOON_HI if hi % 2 == 0 else HEARTH_GLD, detail=min(detail, 2))
            # Root every cove clutch pod solidly into cove-ridge / cove-reef-floor across all LODs!
            _organic_tube(hull, f'cove-pod-stem-{s_tag}-{hi}',
                          [(hx_f + 1.0, -3.2, hz_f - side * 1.4),
                           (hx_f + 0.4, -5.6, hz_f - side * 3.2)],
                          1.25, 1.45, 6, hmat, TEAL_DEEP)
            if detail >= 2:
                _organic_arc(glow, f'cove-tendril-{s_tag}-{hi}',
                             (hx_f - 4.2, -5.1, side * 13.4), (hx_f + 4.2, -5.1, side * 13.4),
                             3.6 - hi * 0.4, 0.34, 0.28, 7, 5, gmat,
                             LAGOON_GLW if hi % 2 == 0 else VIOLET_VEIN, lat_bow=1.2 * side, role='emissive')

        # Open Lagoon-Gate Inner Coral Horns at x = 24.5 (strictly < 33.0!) curving dramatically wide!
        _sculpted_petal(hull, f'gate-horn-{s_tag}', math.radians(38 * side),
                        base_r=1.5, tip_r=13.5, base_y=-3.5, tip_y=21.5,
                        max_w=10.5, thick=1.25, mat=hmat, color=NACRE if side > 0 else PEARL,
                        curl_in=0.40, yaw_twist=-0.22 * side, asym_lean=-0.24 * side,
                        u_segs=6 if detail >= 2 else 4, v_segs=8 if detail >= 3 else 4,
                        center=(23.5, 0.0, side * 14.0))

    # =========================================================================
    # 5. UNIFIED LIVING LOTUS-CROWN & MEDUSA-WREATH CANOPY
    #    (RIMWARD_RING_GROUP at ring_y = +30.0, local y in [-5.5, +14.5])
    #    Station y in [+24.5, +44.5] -> 100% clear of +X docking cove at ALL 360 deg!
    #    ONE 100%-connected woven pearlescent wreath holding all ruffled medusa bells,
    #    organic stalk-tendrils & bioluminescent nerve veins across ALL 3 LODs!
    # =========================================================================
    ring_y = 30.0

    def _wreath_pt(th):
        rr = 26.5 + 3.4 * math.sin(th * 3.0 + 0.4)
        yy = 6.8 + 2.4 * math.cos(th * 3.0 + 0.8)
        return (math.cos(th) * rr, yy, math.sin(th) * rr)

    n_wr = 54 if detail >= 3 else (32 if detail == 2 else 18)
    wr_main = [_wreath_pt((2.0 * math.pi) * (k / float(n_wr))) for k in range(n_wr + 1)]
    _organic_tube(rhull, 'crown-wreath-main', wr_main, 1.15, 1.15, 7 if detail >= 2 else 5,
                  hmat, NACRE, oval_y=0.70, wave_amp=0.14, wave_freq=6.0)
    # Intertwined braided coral-rose secondary tendril hugging the main wreath
    wr_vine = []
    wr_vein = []
    for k in range(n_wr + 1):
        th = (2.0 * math.pi) * (k / float(n_wr))
        wx, wy, wz = _wreath_pt(th)
        ca, sa = math.cos(th), math.sin(th)
        dr = 0.85 * math.cos(th * 6.0)
        dy = 0.72 * math.sin(th * 6.0)
        wr_vine.append((wx + ca * dr, wy + dy, wz + sa * dr))
        wr_vein.append((wx + ca * 0.78, wy + 0.36, wz + sa * 0.78))
    _organic_tube(rhull, 'crown-wreath-vine', wr_vine, 0.62, 0.62, 6 if detail >= 2 else 4,
                  hmat, CORAL_ROSE)
    _organic_tube(rglow, 'crown-wreath-vein', wr_vein, 0.34, 0.34, 5 if detail >= 2 else 4,
                  gmat, LAGOON_GLW, role='emissive')

    # 8 Ruffled Bioluminescent Medusa Blooms organically grafted onto the undulating lotus-crown wreath!
    medusa_specs = [
        ( 18, 25.5, 4.6, NACRE,      LAGOON_HI),
        ( 64, 33.5, 5.2, CORAL_ROSE, HEARTH_GLD),
        (108, 26.0, 4.4, PEARL,      VIOLET_VEIN),
        (152, 36.5, 5.6, NACRE,      LAGOON_GLW),
        (198, 28.0, 4.8, JADE_CARAP, HEARTH_GLD),
        (242, 35.0, 5.2, CORAL_ROSE, LAGOON_HI),
        (288, 25.0, 4.5, PEARL,      VIOLET_VEIN),
        (332, 34.0, 5.0, NACRE,      LAGOON_GLW),
    ]
    for mi, (deg, mr, rad, bell_col, heart_col) in enumerate(medusa_specs):
        if detail == 1 and mi % 2 == 1:
            continue
        th = math.radians(deg)
        wx, wy, wz = _wreath_pt(th)
        mx, mz = math.cos(th) * mr, math.sin(th) * mr
        my = wy + 1.4 + (1.2 if mi % 2 == 0 else -0.6)
        # Organic curved calyx stem rooting the medusa bell solidly onto the continuous wreath!
        _organic_arc(rhull, f'medusa-stem-{mi}', (wx, wy, wz), (mx, my + rad * 0.28, mz),
                     2.2, 0.95, 0.72, 6 if detail >= 2 else 4, 6 if detail >= 2 else 4,
                     hmat, PEARL if mi % 2 == 0 else JADE_CARAP)
        _ruffled_bell(rhull, f'medusa-bell-{mi}', (mx, my, mz), rad, rad * 0.72,
                      lobes=6, ruffle_amp=0.14, u_segs=18 if detail >= 2 else 10,
                      v_rings=5 if detail >= 2 else 3, mat=hmat, color=bell_col)
        sk.dome(rglaze, f'medusa-mem-{mi}', (mx, my + 0.35, mz), rad * 0.86, -rad * 0.35, zmat,
                color=LAGOON_GZ, u_segs=12 if detail >= 2 else 8, v_rings=3)
        sk.dome(rglow, f'medusa-heart-{mi}', (mx, my + 0.15, mz), rad * 0.52, rad * 0.50, gmat,
                color=heart_col, u_segs=10 if detail >= 2 else 6, v_rings=3)
        # Trailing living organic stalk-tentacles (rhull core + embedded rglow nerve & tip lantern bead!)
        n_fil = 3 if detail >= 3 else (2 if detail == 2 else 1)
        for fi in range(n_fil):
            fang = th + (2.0 * math.pi / float(n_fil)) * fi
            fr = rad * 0.44
            fil_len = min(my + 5.0, 7.2 + (fi % 2) * 2.0)
            f_pts = []
            g_pts = []
            for k in range(6):
                u = k / 5.0
                fx = mx + math.cos(fang) * fr * (1.0 - 0.35 * u) + math.sin(u * 4.2 + mi) * 0.75 * u
                fz = mz + math.sin(fang) * fr * (1.0 - 0.35 * u) + math.cos(u * 3.8 + fi) * 0.75 * u
                fy = my + rad * 0.38 - (fil_len + rad * 0.38) * u
                f_pts.append((fx, fy, fz))
                g_pts.append((fx + math.cos(fang) * 0.14, fy, fz + math.sin(fang) * 0.14))
            _organic_tube(rhull, f'medusa-stalk-{mi}-{fi}', f_pts, 0.34, 0.16, 5 if detail >= 2 else 4,
                          hmat, PEARL if fi % 2 == 0 else CORAL_ROSE)
            _organic_tube(rglow, f'medusa-fil-{mi}-{fi}', g_pts, 0.24, 0.12, 4, gmat,
                          heart_col if fi % 2 == 0 else VIOLET_VEIN, role='emissive')
            if detail >= 2:
                sk.dome(rglow, f'medusa-bead-{mi}-{fi}',
                        (f_pts[-1][0], f_pts[-1][1] - 0.20, f_pts[-1][2]), 0.44, 0.50, gmat,
                        color=HEARTH_GLD if fi % 2 == 0 else LAGOON_HI, u_segs=6, v_rings=2)

    return {'ring_y': ring_y, 'beacon_pos': beacon_pos, 'mega': True}
