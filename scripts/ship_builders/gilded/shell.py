"""Gilded Chain shell surface language — the faction's ORDERED LACQUERED SKIN.

Charter served (bible §4.5, synthesis/21 G6: CLOSED SHELL, ORNAMENT):
    one continuous curve; overlapping black ceramic scales; sweeping ivory
    bow hoods & structural edges; restrained old-gold articulation; deep
    recessed cold-turquoise colonnade galleries.

Pass C craft upgrade:
    carapace_loft    — 24-segment smooth C1 super-ellipse reptilian carapace
                       loft (< 24° adjacent facets so Blender 5.2's 38°
                       auto-smooth + weighted normals produce unbroken
                       clearcoat HDR specular bands).
    ivory_hood       — sweeping conformal curved ivory ceramic bow hood
                       (split-hood concept-art crescent or seed cap) framed
                       by a continuous sculpted old-gold piping bead.
    carapace_scales  — curved, staggered, shingled chevron-tipped ceramic
                       scale courses hugging the arched dorsal carapace in
                       clean bmesh geometry (zero flat Lego waffle grids).
    carapace_collar  — profiled 3-step curved old-gold circumferential
                       articulation ring wrapping the exact carapace section.
    carapace_gallery — deep recessed cold-turquoise flank gallery framed by
                       beveled overhang hoods and sculpted old-gold colonnade
                       arch ribs following the curved hull contour.
    carapace_keel    — continuous lofted V-profiled ivory/gold ventral keel.

Legacy constructs (scale_course, scale_field, ivory_margin, gold_line,
collar_band, gallery_slot, aperture_seam, edge_keel) remain fully supported
for probe-gilded-parts.py and upgraded with Pass C multi-segment bevels.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


# ---------------------------------------------------------------------------
# Internal Chain constants — ABSOLUTE world units, never scaled by ship size.
# ---------------------------------------------------------------------------
_SCALE_PITCH   = 0.46   # fore-aft pitch of one ceramic scale (~1.7 m)
_WELL_PITCH    = 0.60   # z-length of one gallery wall segment at detail 3
_MARGIN_PITCH  = 1.80   # z-length of one ivory margin plate — LONG, not scale-sized
_MARGIN_LAP    = 0.10   # fore-aft overlap of one ivory plate over the next
_MARGIN_PROUD  = 0.02   # ivory sits nearly flush — a tonal split, not a ridge
_KEEL_PITCH    = 0.70   # z-length of one keel-blade segment at detail 3
_KEEL_PROUD    = 0.03   # how far the leading edge stands off the keel
_KEEL_BURY     = 0.10   # keel-blade burial into the hull (>= 0.10 gate)
_END_TRIM      = 0.06   # max seeded trim of a course's end plate
_SCALE_STEP    = 0.022  # per-scale outboard step inside a course
_SCALE_CYCLE   = 3      # scales per step cycle, fore-aft and across courses
_SEAM_WIDTH    = 0.18   # full in-plane width of a closed aperture seam
_SEAM_SLIDE    = 0.16   # full lip travel at open = 1.0
_LIP_THICK     = 0.07   # gallery mouth lip thickness (probe-visible)


def _bl(x, y, z):
    """Ship-space (x, y, z) -> Blender-space (x, -z, y)."""
    return (x, -z, y)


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


def _glow_box(glow, name, loc, size, glow_mat, role='glow'):
    """Emissive box appended to *glow*; skin_role forced to 'glow'."""
    obj = kit.box(glow, name, kit.ROLE_TRIM, loc, size, glow_mat)
    obj['skin_role'] = role
    return obj


def _run_count(n0, detail, floor=1):
    """Count a repeated run down with detail; 0 is handled by the callers."""
    if detail >= 3:
        return n0
    if detail == 2:
        return max(1, n0 // 2)
    return max(floor, n0 // 4)


def _trim_last(rand, i, n, flen):
    """Return (full_z_length, dz_offset) for element i of n."""
    if i == n - 1 and n > 1:
        trim = rand() * _END_TRIM
        return flen - trim, -trim * 0.5
    return flen, 0.0


def _offset_carapace(hw, hh, yo, ang, off, px, bx):
    """Point on smooth carapace offset radially outward by ``off`` units."""
    x, y = sf.carapace_point(hw, hh, yo, ang, px=px, bx=bx)
    if abs(off) < 1e-7:
        return (x, y)
    # Outward unit normal estimate from finite angle step on the section curve.
    eps = 0.015
    x1, y1 = sf.carapace_point(hw, hh, yo, ang + eps, px=px, bx=bx)
    x0, y0 = sf.carapace_point(hw, hh, yo, ang - eps, px=px, bx=bx)
    tx, ty = x1 - x0, y1 - y0
    # Increasing ang goes CCW in (x, y), so outward normal is (ty, -tx).
    nlen = math.hypot(tx, ty)
    if nlen < 1e-7:
        nx, ny = math.cos(ang), math.sin(ang)
    else:
        nx, ny = ty / nlen, -tx / nlen
    return (x + nx * off, y + ny * off)


def _add_curved_shell_strip(bm, stations, z_samples, ang_lo_fn, ang_hi_fn,
                            n_arc, proud_fn, bury, px, bx,
                            taper_ends=True):
    """Append one watertight curved solid shell conforming to ``stations``.

    z_samples  -- ascending sequence of z positions (>= 2)
    ang_lo_fn  -- callable(t) -> lower angle (radians) on the section
    ang_hi_fn  -- callable(t) -> upper angle (radians) on the section
    proud_fn   -- callable(t, u) -> outward thickness above carapace surface
    bury       -- inward burial depth below carapace surface (> 0)
    """
    n_z = len(z_samples)
    if n_z < 2 or n_arc < 2:
        return
    outer_grid = []
    inner_grid = []
    valid_ts = []

    for zi, z in enumerate(z_samples):
        t = zi / float(n_z - 1)
        hw, hh, yo, _ch = sf.section(stations, z)
        if hw <= 0.02 or hh <= 0.02:
            continue
        a0 = ang_lo_fn(t)
        a1 = ang_hi_fn(t)
        if abs(a1 - a0) < 0.015:
            continue
        o_row = []
        i_row = []
        # Taper outer proud slightly at fore/aft caps for sleek ceramic lip.
        end_fade = 1.0
        if taper_ends and n_z >= 4 and (zi == 0 or zi == n_z - 1):
            end_fade = 0.45
        local_bury = min(bury, min(hw, hh) * 0.55)
        for ai in range(n_arc):
            u = ai / float(n_arc - 1)
            ang = a0 + (a1 - a0) * u
            pr = proud_fn(t, u) * end_fade
            # Taper outer edge slightly at lateral boundaries for crisp bevel look
            if ai == 0 or ai == n_arc - 1:
                pr *= 0.65
            ox, oy = _offset_carapace(hw, hh, yo, ang, pr, px, bx)
            ix, iy = _offset_carapace(hw, hh, yo, ang, -local_bury, px, bx)
            o_row.append(bm.verts.new(_bl(ox, oy, z)))
            i_row.append(bm.verts.new(_bl(ix, iy, z)))
        outer_grid.append(o_row)
        inner_grid.append(i_row)
        valid_ts.append(t)

    m = len(outer_grid)
    if m < 2:
        return

    # Outer and inner surfaces
    for zi in range(m - 1):
        o0, o1 = outer_grid[zi], outer_grid[zi + 1]
        i0, i1 = inner_grid[zi], inner_grid[zi + 1]
        for ai in range(n_arc - 1):
            bm.faces.new((o0[ai], o0[ai + 1], o1[ai + 1], o1[ai]))
            bm.faces.new((i0[ai + 1], i0[ai], i1[ai], i1[ai + 1]))
        # Lateral side edge strips (ai = 0 and ai = n_arc - 1)
        bm.faces.new((i0[0], o0[0], o1[0], i1[0]))
        bm.faces.new((o0[-1], i0[-1], i1[-1], o1[-1]))

    # Fore and aft end caps
    o_f, i_f = outer_grid[0], inner_grid[0]
    o_a, i_a = outer_grid[-1], inner_grid[-1]
    for ai in range(n_arc - 1):
        bm.faces.new((i_f[ai], i_f[ai + 1], o_f[ai + 1], o_f[ai]))
        bm.faces.new((o_a[ai], o_a[ai + 1], i_a[ai + 1], i_a[ai]))


# ===========================================================================
# PASS C HERO CONSTRUCTS — curved lacquered ceramic carapace language
# ===========================================================================

def carapace_loft(parts, name, role, stations, mat, detail=3, n_ring=None,
                  px=sf.CARAPACE_PX, bx=sf.CARAPACE_BX, nose_tip=True):
    """Smooth curved C1 reptilian carapace hull loft.

    Uses 24 ring vertices at detail 3 (18 at detail 2, 12 at detail 1, 10 at
    detail 0) so adjacent longitudinal facets meet at 15-24 deg (< 38 deg
    auto-smooth threshold) and catch unbroken HDR clearcoat specular bands.
    """
    if len(stations) < 2:
        raise ValueError('carapace_loft requires at least two stations')
    if n_ring is None:
        n_ring = 24 if detail >= 3 else (18 if detail == 2 else (12 if detail == 1 else 10))
    bm = bmesh.new()
    rings = []
    for (z, hw, hh, yo, _ch) in stations:
        pts = sf.carapace_ring(hw, hh, yo, n_ring=n_ring, px=px, bx=bx)
        rings.append([bm.verts.new(_bl(x, y, z)) for (x, y) in pts])

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for i in range(n_ring):
            j = (i + 1) % n_ring
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    # Smooth needle apex cap at the nose if desired, else clean flat cap.
    z0, hw0, hh0, yo0, _ = stations[0]
    if nose_tip and hw0 < 0.35:
        dz_tip = min(0.28, (stations[1][0] - z0) * 0.25)
        apex = bm.verts.new(_bl(0.0, yo0, z0 - dz_tip))
        r0 = rings[0]
        for i in range(n_ring):
            j = (i + 1) % n_ring
            bm.faces.new((r0[j], r0[i], apex))
    else:
        bm.faces.new(rings[0][::-1])

    bm.faces.new(rings[-1])
    return _bm_finish(bm, name, role, mat, parts)


def ivory_hood(parts, name, mat, stations, z0, z1, detail=3,
               style='split_hood', proud=0.042, bury=0.14,
               gold_trim=True, gold_thick=0.026,
               aft_split=0.38, edge_lo=-0.16,
               px=sf.CARAPACE_PX, bx=sf.CARAPACE_BX):
    """Sweeping conformal ivory ceramic bow hood with sculpted gold piping.

    Concept-art signature (05-gilded-chain-ship.png):
      style='split_hood' -- wraps continuously over the prow nose from z0 to
                            z_split, then parts gracefully around the dark
                            black-ceramic dorsal carapace into two sleek
                            swept ivory flank-brow crescents tapering to a
                            point at z1.
      style='cap'        -- single smooth lacquered teardrop nose fairing
                            sweeping back over the upper bow carapace.
    """
    if detail < 1:
        return []
    span = z1 - z0
    if span <= 0.0:
        return []

    objs = []
    bm = bmesh.new()
    n_arc_full = 14 if detail >= 3 else (10 if detail == 2 else 7)
    n_arc_lobe = 8 if detail >= 3 else (6 if detail == 2 else 4)
    n_z_nose = 8 if detail >= 3 else (6 if detail == 2 else 4)
    n_z_lobe = 10 if detail >= 3 else (7 if detail == 2 else 4)

    lo_rad = edge_lo * math.pi
    tip_rad = 0.08 * math.pi  # flank elevation where teardrop points close

    if style == 'split_hood':
        z_split = z0 + span * aft_split
        # 1. Continuous nose cowl wrapping starboard -> dorsal crown -> port
        zs_nose = [z0 + (z_split - z0) * i / float(n_z_nose - 1)
                   for i in range(n_z_nose)]

        def _nose_lo(t):
            return lo_rad * (0.45 + 0.55 * t)

        def _nose_hi(t):
            return math.pi - _nose_lo(t)

        _add_curved_shell_strip(
            bm, stations, zs_nose,
            _nose_lo, _nose_hi, n_arc_full,
            lambda t, u: proud * (0.70 + 0.30 * math.sin(u * math.pi)),
            bury, px, bx, taper_ends=False,
        )

        # 2. Twin swept ivory brow lobes parting around the black dorsal spine
        # Overlap slightly fore of z_split so there is zero seam gap.
        z_lobe0 = z_split - min(0.18, span * 0.04)
        zs_lobe = [z_lobe0 + (z1 - z_lobe0) * i / float(n_z_lobe - 1)
                   for i in range(n_z_lobe)]

        for side in (1.0, -1.0):
            if side > 0.0:
                def _lo_s(t):
                    return lo_rad + (tip_rad - lo_rad) * (t ** 1.15)

                def _hi_s(t):
                    # Sweep swiftly off the dorsal crown into a sleek flank-brow crescent
                    return math.pi * 0.5 - (math.pi * 0.5 - tip_rad - 0.02) * (t ** 0.42)
                a0_fn, a1_fn = _lo_s, _hi_s
            else:
                def _lo_p(t):
                    return math.pi * 0.5 + (math.pi * 0.5 - tip_rad - 0.02) * (t ** 0.42)

                def _hi_p(t):
                    return (math.pi - lo_rad) - ((math.pi - lo_rad) - (math.pi - tip_rad)) * (t ** 1.15)
                a0_fn, a1_fn = _lo_p, _hi_p

            _add_curved_shell_strip(
                bm, stations, zs_lobe,
                a0_fn, a1_fn, n_arc_lobe,
                lambda t, u: proud * (1.0 - 0.25 * t) * (0.78 + 0.22 * math.sin(u * math.pi)),
                bury, px, bx, taper_ends=True,
            )
    else:
        # 'cap': smooth continuous teardrop cowl over the prow & upper flanks
        zs_cap = [z0 + span * i / float(n_z_nose + n_z_lobe - 2)
                  for i in range(n_z_nose + n_z_lobe - 1)]

        def _cap_lo(t):
            # Starts wide around prow flanks, sweeps gracefully up to crown tip
            if t < 0.40:
                return lo_rad * (0.5 + 0.5 * (t / 0.40))
            u = (t - 0.40) / 0.60
            return lo_rad + (math.pi * 0.48 - lo_rad) * (u ** 1.25)

        def _cap_hi(t):
            return math.pi - _cap_lo(t)

        _add_curved_shell_strip(
            bm, stations, zs_cap,
            _cap_lo, _cap_hi, n_arc_full,
            lambda t, u: proud * (1.0 - 0.25 * t) * (0.75 + 0.25 * math.sin(u * math.pi)),
            bury, px, bx, taper_ends=True,
        )

    hood_obj = _bm_finish(bm, name + '.hood', kit.ROLE_ARMOUR, mat, parts)
    if hood_obj:
        objs.append(hood_obj)

    # Sculpted old-gold piping tracing the curved boundary of the ivory hood
    if gold_trim and detail >= 2:
        n_g = 11 if detail >= 3 else 7
        if style == 'split_hood':
            z_split = z0 + span * aft_split
            for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
                # Inner scalloped crescent arch (crown at z_split -> tip at z1)
                arch_pts = []
                for i in range(n_g):
                    t = i / float(n_g - 1)
                    z = z_split + (z1 - z_split) * t
                    hw, hh, yo, _ = sf.section(stations, z)
                    ang = (math.pi * 0.5 - (math.pi * 0.5 - tip_rad - 0.02) * (t ** 0.42)
                           if side > 0.0 else
                           math.pi * 0.5 + (math.pi * 0.5 - tip_rad - 0.02) * (t ** 0.42))
                    off = -0.10 if (i == 0 or i == n_g - 1) else proud * 0.90
                    x, y = _offset_carapace(hw, hh, yo, ang, off, px, bx)
                    arch_pts.append((x, y, z))
                objs.extend(gold_line(parts, '%s.trim.arch.%s' % (name, tag),
                                      mat, arch_pts, thick=gold_thick,
                                      detail=detail))

                # Lower cheek gold border (prow z0 -> z_split -> tip z1)
                cheek_pts = []
                for i in range(n_g):
                    t = i / float(n_g - 1)
                    z = z0 + span * t
                    hw, hh, yo, _ = sf.section(stations, z)
                    if z <= z_split:
                        u = (z - z0) / max(1e-5, z_split - z0)
                        a_s = lo_rad * (0.45 + 0.55 * u)
                    else:
                        u = (z - z_split) / max(1e-5, z1 - z_split)
                        a_s = lo_rad + (tip_rad - lo_rad) * (u ** 1.15)
                    ang = a_s if side > 0.0 else (math.pi - a_s)
                    off = -0.10 if (i == 0 or i == n_g - 1) else proud * 0.85
                    x, y = _offset_carapace(hw, hh, yo, ang, off, px, bx)
                    cheek_pts.append((x, y, z))
                objs.extend(gold_line(parts, '%s.trim.cheek.%s' % (name, tag),
                                      mat, cheek_pts, thick=gold_thick,
                                      detail=detail))
        else:
            for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
                pts = []
                for i in range(n_g):
                    t = i / float(n_g - 1)
                    z = z0 + span * t
                    hw, hh, yo, _ = sf.section(stations, z)
                    if t < 0.40:
                        a_s = lo_rad * (0.5 + 0.5 * (t / 0.40))
                    else:
                        u = (t - 0.40) / 0.60
                        a_s = lo_rad + (math.pi * 0.48 - lo_rad) * (u ** 1.25)
                    ang = a_s if side > 0.0 else (math.pi - a_s)
                    off = -0.10 if (i == 0 or i == n_g - 1) else proud * 0.85
                    x, y = _offset_carapace(hw, hh, yo, ang, off, px, bx)
                    pts.append((x, y, z))
                objs.extend(gold_line(parts, '%s.trim.%s' % (name, tag),
                                      mat, pts, thick=gold_thick,
                                      detail=detail))
    return objs


def carapace_scales(parts, name, mat, stations, z0, z1, detail=3,
                    courses=7, count=None, proud=0.046, bury=0.14,
                    role=None, ang_lo=0.16, stagger=True,
                    px=sf.CARAPACE_PX, bx=sf.CARAPACE_BX,
                    shingle_step=0.008):
    """Curved, staggered, overlapping black-ceramic dorsal carapace scales.

    Replaces flat Lego waffle decks with conformal chevron-tipped shingles
    built in ONE clean bmesh object per call. Each scale follows the arched
    carapace curvature, buries deeply at its forward root, and lifts gently
    at its beveled aft chevron edge to catch rhythmic HDR specular glints.
    """
    if detail < 1:
        return []
    span = z1 - z0
    if span <= 0.0 or courses < 1:
        return []
    if role is None:
        role = kit.ROLE_HULL

    # Scale down cleanly by detail level
    c_eff = courses if detail >= 3 else (max(3, (courses * 2) // 3) if detail == 2 else max(2, courses // 2))
    n0 = count if count else max(2, int(round(span / (_SCALE_PITCH * 1.35))))
    n = n0 if detail >= 3 else (max(2, (n0 * 2) // 3) if detail == 2 else max(2, n0 // 3))

    pitch = span / float(n)
    a_start = ang_lo * math.pi
    a_end = (1.0 - ang_lo) * math.pi
    a_step = (a_end - a_start) / float(c_eff)

    bm = bmesh.new()
    for c in range(c_eff):
        a0 = a_start + c * a_step
        a1 = a0 + a_step
        # Small angular inset leaves crisp recessed hairline channels between courses
        margin_a = min(a_step * 0.04, 0.015)
        a_l = a0 + margin_a
        a_r = a1 - margin_a
        a_m = (a_l + a_r) * 0.5
        z_shift = (0.5 * pitch) if (stagger and (c % 2 == 1)) else 0.0

        for i in range(n):
            zf = z0 + i * pitch + z_shift
            # Slight overlap + chevron tip extension
            za_side = zf + pitch * 0.94
            za_tip = zf + pitch * 1.10
            if zf < z0 - pitch * 0.1 or za_side > z1 + pitch * 0.15:
                continue
            zm = (zf + za_side) * 0.5
            hw_m, hh_m, yo_m, _ = sf.section(stations, zm)
            if hw_m < 0.14 or hh_m < 0.10:
                continue

            # Subtle shingle height lift toward aft lip (catches clearcoat sheen)
            p_fore = proud * 0.28
            p_aft = proud + shingle_step * ((i + c) % 2)
            local_bury = min(bury, min(hw_m, hh_m) * 0.55)

            hw_f, hh_f, yo_f, _ = sf.section(stations, zf)
            hw_a, hh_a, yo_a, _ = sf.section(stations, min(za_side, stations[-1][0]))
            hw_t, hh_t, yo_t, _ = sf.section(stations, min(za_tip, stations[-1][0]))

            # 5-point outer curved shield/chevron scale + 5-point buried base
            # Order around perimeter: fore-left, fore-mid, fore-right, aft-right, aft-tip, aft-left
            o_fl = bm.verts.new(_bl(*_offset_carapace(hw_f, hh_f, yo_f, a_l, p_fore, px, bx), zf))
            o_fm = bm.verts.new(_bl(*_offset_carapace(hw_f, hh_f, yo_f, a_m, p_fore * 1.15, px, bx), zf))
            o_fr = bm.verts.new(_bl(*_offset_carapace(hw_f, hh_f, yo_f, a_r, p_fore, px, bx), zf))
            o_ar = bm.verts.new(_bl(*_offset_carapace(hw_a, hh_a, yo_a, a_r, p_aft * 0.85, px, bx), za_side))
            o_at = bm.verts.new(_bl(*_offset_carapace(hw_t, hh_t, yo_t, a_m, p_aft, px, bx), za_tip))
            o_al = bm.verts.new(_bl(*_offset_carapace(hw_a, hh_a, yo_a, a_l, p_aft * 0.85, px, bx), za_side))

            i_fl = bm.verts.new(_bl(*_offset_carapace(hw_f, hh_f, yo_f, a_l, -local_bury, px, bx), zf))
            i_fm = bm.verts.new(_bl(*_offset_carapace(hw_f, hh_f, yo_f, a_m, -local_bury, px, bx), zf))
            i_fr = bm.verts.new(_bl(*_offset_carapace(hw_f, hh_f, yo_f, a_r, -local_bury, px, bx), zf))
            i_ar = bm.verts.new(_bl(*_offset_carapace(hw_a, hh_a, yo_a, a_r, -local_bury, px, bx), za_side))
            i_at = bm.verts.new(_bl(*_offset_carapace(hw_t, hh_t, yo_t, a_m, -local_bury, px, bx), za_tip))
            i_al = bm.verts.new(_bl(*_offset_carapace(hw_a, hh_a, yo_a, a_l, -local_bury, px, bx), za_side))

            # Top arched scale surface (two curved quads following carapace arch)
            bm.faces.new((o_fl, o_fm, o_at, o_al))
            bm.faces.new((o_fm, o_fr, o_ar, o_at))
            # Buried bottom
            bm.faces.new((i_al, i_at, i_fm, i_fl))
            bm.faces.new((i_at, i_ar, i_fr, i_fm))
            # Beveled side walls
            bm.faces.new((i_fl, i_fm, o_fm, o_fl))
            bm.faces.new((i_fm, i_fr, o_fr, o_fm))
            bm.faces.new((i_fr, i_ar, o_ar, o_fr))
            bm.faces.new((i_ar, i_at, o_at, o_ar))
            bm.faces.new((i_at, i_al, o_al, o_at))
            bm.faces.new((i_al, i_fl, o_fl, o_al))

    obj = _bm_finish(bm, name, role, mat, parts)
    return [obj] if obj else []


def carapace_collar(parts, name, mat, stations, z, width=0.22, proud=0.068,
                    detail=3, ribs=12, px=sf.CARAPACE_PX, bx=sf.CARAPACE_BX):
    """Sculpted 3-step curved old-gold circumferential collar band.

    Wraps the exact smooth carapace cross-section at station z with a beveled
    profiled gold band flanked by dark recess shadow seams and fine fluted
    articulation ribs.
    """
    hw, hh, yo, _ = sf.section(stations, z)
    if hw <= 0.05 or hh <= 0.05:
        return []
    n_ring = 24 if detail >= 3 else (18 if detail == 2 else 12)
    bury = min(0.14, min(hw, hh) * 0.45)
    objs = []

    # Main profiled old-gold collar band (4 z-stations: tapered shoulders + proud crown)
    w_half = width * 0.5
    profile = (
        (z - w_half,        proud * 0.45),
        (z - w_half * 0.58, proud),
        (z + w_half * 0.58, proud),
        (z + w_half,        proud * 0.45),
    )
    bm = bmesh.new()
    o_rings = []
    i_rings = []
    for pz, poff in profile:
        phw, phh, pyo, _ = sf.section(stations, pz)
        orow = []
        irow = []
        for k in range(n_ring):
            ang = math.pi * 0.5 - 2.0 * math.pi * k / float(n_ring)
            ox, oy = _offset_carapace(phw, phh, pyo, ang, poff, px, bx)
            ix, iy = _offset_carapace(phw, phh, pyo, ang, -bury, px, bx)
            orow.append(bm.verts.new(_bl(ox, oy, pz)))
            irow.append(bm.verts.new(_bl(ix, iy, pz)))
        o_rings.append(orow)
        i_rings.append(irow)

    for ri in range(len(profile) - 1):
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            bm.faces.new((o_rings[ri][k], o_rings[ri][kn],
                          o_rings[ri + 1][kn], o_rings[ri + 1][k]))
            bm.faces.new((i_rings[ri][kn], i_rings[ri][k],
                          i_rings[ri + 1][k], i_rings[ri + 1][kn]))
    for k in range(n_ring):
        kn = (k + 1) % n_ring
        bm.faces.new((i_rings[0][k], i_rings[0][kn],
                      o_rings[0][kn], o_rings[0][k]))
        bm.faces.new((o_rings[-1][k], o_rings[-1][kn],
                      i_rings[-1][kn], i_rings[-1][k]))

    band = _bm_finish(bm, name + '.band', kit.ROLE_ACCENT, mat, parts)
    if band:
        objs.append(band)

    # Fine dark recessed shadow grooves fore and aft of the gold band
    if detail >= 2:
        groove_w = max(0.05, width * 0.24)
        for sgn, tag in ((-1.0, 'fwd'), (1.0, 'aft')):
            gz = z + sgn * (w_half + groove_w * 0.40)
            ghw, ghh, gyo, _ = sf.section(stations, gz)
            gbm = bmesh.new()
            gr0, gr1, gi0, gi1 = [], [], [], []
            for k in range(n_ring):
                ang = math.pi * 0.5 - 2.0 * math.pi * k / float(n_ring)
                ox, oy = _offset_carapace(ghw, ghh, gyo, ang, proud * 0.35, px, bx)
                ix, iy = _offset_carapace(ghw, ghh, gyo, ang, -bury, px, bx)
                gr0.append(gbm.verts.new(_bl(ox, oy, gz - groove_w * 0.5)))
                gr1.append(gbm.verts.new(_bl(ox, oy, gz + groove_w * 0.5)))
                gi0.append(gbm.verts.new(_bl(ix, iy, gz - groove_w * 0.5)))
                gi1.append(gbm.verts.new(_bl(ix, iy, gz + groove_w * 0.5)))
            for k in range(n_ring):
                kn = (k + 1) % n_ring
                gbm.faces.new((gr0[k], gr0[kn], gr1[kn], gr1[k]))
                gbm.faces.new((gi0[kn], gi0[k], gi1[k], gi1[kn]))
                gbm.faces.new((gi0[k], gi0[kn], gr0[kn], gr0[k]))
                gbm.faces.new((gr1[k], gr1[kn], gi1[kn], gi1[k]))
            grv = _bm_finish(gbm, '%s.groove.%s' % (name, tag), kit.ROLE_RECESS, mat, parts)
            if grv:
                objs.append(grv)

    # Articulation flutes around the collar ring (single batched bmesh)
    n_ribs = ribs if detail >= 3 else (ribs // 2 if detail == 2 else 0)
    if n_ribs > 0:
        fbm = bmesh.new()
        r_f = max(0.022, width * 0.11)
        for ri in range(n_ribs):
            ang = math.pi * 0.5 - 2.0 * math.pi * ri / float(n_ribs)
            ax, ay = _offset_carapace(hw, hh, yo, ang, proud * 0.90, px, bx)
            _bm_add_box(fbm, (ax, ay, z), (r_f * 2.0, r_f * 2.0, width * 0.78))
        fl = _bm_finish(fbm, name + '.flutes', kit.ROLE_RECESS, mat, parts)
        if fl:
            objs.append(fl)
    return objs


def _bm_add_box(bm, loc, size):
    """Append an axis-aligned box in ship-space directly to bmesh *bm*."""
    cx, cy, cz = loc
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    v = [
        bm.verts.new(_bl(cx - hx, cy - hy, cz - hz)),
        bm.verts.new(_bl(cx + hx, cy - hy, cz - hz)),
        bm.verts.new(_bl(cx + hx, cy + hy, cz - hz)),
        bm.verts.new(_bl(cx - hx, cy + hy, cz - hz)),
        bm.verts.new(_bl(cx - hx, cy - hy, cz + hz)),
        bm.verts.new(_bl(cx + hx, cy - hy, cz + hz)),
        bm.verts.new(_bl(cx + hx, cy + hy, cz + hz)),
        bm.verts.new(_bl(cx - hx, cy + hy, cz + hz)),
    ]
    bm.faces.new((v[0], v[3], v[2], v[1]))
    bm.faces.new((v[4], v[5], v[6], v[7]))
    bm.faces.new((v[0], v[1], v[5], v[4]))
    bm.faces.new((v[2], v[3], v[7], v[6]))
    bm.faces.new((v[0], v[4], v[7], v[3]))
    bm.faces.new((v[1], v[2], v[6], v[5]))


def _bm_sweep_rail(bm, zs, xs, side, x_in_off, x_out_off, y_lo, y_hi, bev_y=0.0):
    """Sweep one continuous curved bar following flank profile (zs, xs)."""
    if len(zs) < 2:
        return
    rings = []
    for z, sx in zip(zs, xs):
        x0 = side * (sx - x_in_off)
        x1 = side * (sx + x_out_off)
        if side < 0.0:
            x0, x1 = x1, x0
        if bev_y > 1e-4 and (y_hi - y_lo) > bev_y * 2.2:
            # 6-point chamfered outboard profile for crisp specular highlight
            xm = x1 - bev_y if side > 0.0 else x0 + bev_y
            if side > 0.0:
                pts = [(x0, y_lo), (x0, y_hi), (xm, y_hi),
                       (x1, y_hi - bev_y), (x1, y_lo + bev_y), (xm, y_lo)]
            else:
                pts = [(x1, y_lo), (x1, y_hi), (xm, y_hi),
                       (x0, y_hi - bev_y), (x0, y_lo + bev_y), (xm, y_lo)]
        else:
            pts = [(x0, y_lo), (x0, y_hi), (x1, y_hi), (x1, y_lo)]
        rings.append([bm.verts.new(_bl(px_, py_, z)) for (px_, py_) in pts])
    m = len(rings[0])
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for k in range(m):
            kn = (k + 1) % m
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])


def carapace_gallery(parts, glow, name, hull_mat, glow_mat, stations,
                     z0, z1, y, height, side=1.0, depth=0.26, detail=3,
                     panes=None, gold_ribs=True,
                     px=sf.CARAPACE_PX, bx=sf.CARAPACE_BX):
    """Deep recessed cold-turquoise flank gallery with sculpted gold colonnade.

    Built with continuous curved swept bmesh rails and batched mullions/panes
    so the overhang hood follows the smooth carapace curvature cleanly with
    zero boxy seams and instant Blender build time.
    """
    span = z1 - z0
    if span <= 0.0 or height <= 0.0:
        return []
    surf = sf.surf_carapace_flank(stations, y, px=px, bx=bx)
    bury = sf.SCALE_BURY
    hood_p = min(depth, 0.080)
    sill_p = min(depth, 0.052)
    chan_x = depth + bury
    chan_h = max(0.08, height * 0.36)
    objs = []

    n_samp = max(4, int(math.ceil(span / (1.4 if detail >= 3 else 2.5)))) + 1
    zs, xs = [], []
    for i in range(n_samp):
        cz = z0 + span * i / float(n_samp - 1)
        sx = surf(cz)
        if sx > 0.05:
            zs.append(cz)
            xs.append(sx)
    if len(zs) < 2:
        return []

    # 1. Continuous curved dark recessed well + sill + end piers (ROLE_RECESS)
    rbm = bmesh.new()
    _bm_sweep_rail(rbm, zs, xs, side, depth, 0.0, y - height * 0.5, y + height * 0.5)
    if detail >= 1:
        _bm_sweep_rail(rbm, zs, xs, side, chan_x, sill_p,
                       y - height * 0.5 - chan_h, y - height * 0.5,
                       bev_y=0.018 if detail >= 2 else 0.0)
        # End closure piers
        for z_end, sx_e in ((zs[0], xs[0]), (zs[-1], xs[-1])):
            cxx = side * (sx_e + (hood_p - chan_x) * 0.5)
            _bm_add_box(rbm, (cxx, y, z_end), (hood_p + chan_x, height + chan_h * 1.4, 0.10))
    rec_obj = _bm_finish(rbm, name + '.well', kit.ROLE_RECESS, hull_mat, parts)
    if rec_obj:
        objs.append(rec_obj)

    if detail < 1:
        return objs

    # 2. Continuous curved beveled ceramic overhang hood (ROLE_HULL)
    hbm = bmesh.new()
    _bm_sweep_rail(hbm, zs, xs, side, chan_x, hood_p,
                   y + height * 0.5, y + height * 0.5 + chan_h,
                   bev_y=0.022 if detail >= 2 else 0.0)
    hood_obj = _bm_finish(hbm, name + '.hood', kit.ROLE_HULL, hull_mat, parts)
    if hood_obj:
        objs.append(hood_obj)

    # 3. Sill trim rail (ROLE_TRIM)
    tbm = bmesh.new()
    _bm_sweep_rail(tbm, zs, xs, side, _LIP_THICK, sill_p + 0.008,
                   y - height * 0.5 - 0.055, y - height * 0.5 - 0.005)
    trm_obj = _bm_finish(tbm, name + '.silltrim', kit.ROLE_TRIM, hull_mat, parts)
    if trm_obj:
        objs.append(trm_obj)

    # 4. Gold cornice rail + batched gold colonnade mullions (ROLE_ACCENT)
    abm = bmesh.new()
    _bm_sweep_rail(abm, zs, xs, side, _LIP_THICK, hood_p + 0.010,
                   y + height * 0.5 + 0.005, y + height * 0.5 + 0.060,
                   bev_y=0.012 if detail >= 3 else 0.0)

    # 5. Batched recessed cold-turquoise panes (glow)
    n0 = panes if panes else max(1, int(span / sf.PANE_SPACING))
    n = _run_count(n0, detail, floor=1)
    if n > 0:
        gbm = bmesh.new()
        z_eff0, z_eff1 = zs[0], zs[-1]
        span_eff = z_eff1 - z_eff0
        pitch_p = span_eff / float(n)
        pz_len = min(sf.GALLERY_PANE[0], pitch_p * 0.72)
        pz_h = min(sf.GALLERY_PANE[1], height * 0.76)
        pz_t = sf.GALLERY_PANE[2]
        mull_z = max(0.055, min(0.10, pitch_p * 0.17))
        for i in range(n):
            pz = z_eff0 + (i + 0.5) * pitch_p
            sx = surf(pz)
            if sx <= 0.05:
                continue
            _bm_add_box(gbm, (side * (sx + 0.005), y, pz), (pz_t, pz_h, pz_len))
            if gold_ribs and detail >= 2 and i < n - 1:
                rz = z_eff0 + (i + 1.0) * pitch_p
                srx = surf(rz)
                if srx <= 0.05:
                    continue
                rib_x = side * (srx + hood_p * 0.76)
                rib_in = side * (srx - bury * 0.55)
                _bm_add_box(abm, ((rib_x + rib_in) * 0.5, y, rz),
                            (abs(rib_x - rib_in) + 0.03,
                             height + chan_h * 0.90, mull_z))
        glow_obj = _bm_finish(gbm, name + '.panes', 'glow', glow_mat, glow)
        if glow_obj:
            objs.append(glow_obj)

    acc_obj = _bm_finish(abm, name + '.colonnade', kit.ROLE_ACCENT, hull_mat, parts)
    if acc_obj:
        objs.append(acc_obj)
    return objs


def carapace_keel(parts, name, mat, stations, z0, z1, detail=3,
                  half_w=0.07, proud=0.065, bury=0.14, role=None,
                  bx=sf.CARAPACE_BX):
    """Continuous lofted V-edged ivory/gold leading-edge ventral keel."""
    if detail < 1:
        return []
    span = z1 - z0
    if span <= 0.0:
        return []
    if role is None:
        role = kit.ROLE_ARMOUR
    n_z = max(4, int(math.ceil(span / (1.0 if detail >= 3 else 2.2)))) + 1
    bm = bmesh.new()
    rings = []
    hw = max(half_w, 0.045)
    for i in range(n_z):
        t = i / float(n_z - 1)
        z = z0 + span * t
        s_hw, s_hh, _yo, _ = sf.section(stations, z)
        if s_hw <= 0.02 or s_hh <= 0.02:
            continue
        by = sf.carapace_bottom_y(stations, z, 0.0, bx=bx)
        # Taper proud cleanly at nose/stern ends
        ef = math.sin(min(1.0, t * 5.0) * math.pi * 0.5) * math.sin(min(1.0, (1.0 - t) * 5.0) * math.pi * 0.5)
        ef = max(0.25, ef)
        pr = proud * ef
        bu = min(bury, s_hh * 0.65)
        lw = min(hw, s_hw * 0.55)
        # 4-point diamond/knife keel ring: buried crown, stbd cheek, knife tip, port cheek
        rings.append([
            bm.verts.new(_bl(0.0, by + bu, z)),
            bm.verts.new(_bl(lw, by + bu * 0.25, z)),
            bm.verts.new(_bl(0.0, by - pr, z)),
            bm.verts.new(_bl(-lw, by + bu * 0.25, z)),
        ])
    if len(rings) < 2:
        bm.free()
        return []
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    obj = _bm_finish(bm, name, role, mat, parts)
    return [obj] if obj else []


def carapace_chine_line(parts, name, mat, stations, z0, z1, side=1.0,
                        ang=0.22 * math.pi, proud=0.022, thick=0.024,
                        detail=3, n_pts=14, px=sf.CARAPACE_PX, bx=sf.CARAPACE_BX):
    """Smooth continuous old-gold hairline riding a constant elevation on the carapace."""
    if detail < 1:
        return []
    n = n_pts if detail >= 3 else (max(5, n_pts // 2) if detail == 2 else 4)
    a = ang if side > 0.0 else (math.pi - ang)
    pts = []
    for i in range(n):
        t = i / float(n - 1)
        z = z0 + (z1 - z0) * t
        hw, hh, yo, _ = sf.section(stations, z)
        if hw <= 0.05 or hh <= 0.05:
            continue
        off = -0.10 if (i == 0 or i == n - 1) else proud
        x, y = _offset_carapace(hw, hh, yo, a, off, px, bx)
        pts.append((x, y, z))
    return gold_line(parts, name, mat, pts, thick=thick, detail=detail)


# ===========================================================================
# LEGACY / SHARED CONSTRUCTS (Pass C beveled; probe-gilded-parts compatible)
# ===========================================================================

def scale_course(parts, name, mat, z0, z1, y, height, surf, side=1.0, detail=3,
                 lap=None, proud=None, role=None, count=None, taper=1.0, seed=1):
    """One long fair COURSE of overlapping beveled ceramic scales on a flank."""
    if detail < 1:
        return []
    span = z1 - z0
    if span <= 0.0 or height <= 0.0:
        return []
    if lap is None:
        lap = sf.SCALE_LAP
    if proud is None:
        proud = sf.SCALE_PROUD
    if role is None:
        role = kit.ROLE_HULL
    bury = sf.SCALE_BURY
    thick = proud + bury
    n0 = count if count else max(1, int(round(span / _SCALE_PITCH)))
    n = _run_count(n0, detail, floor=2)
    pitch = span / n
    flen = pitch + lap
    bev = 0.014 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1
    rand = kit.rng(seed)
    objs = []
    for i in range(n):
        cz = z0 + (i + 0.5) * pitch
        sx = surf(cz)
        if sx == 0.0:
            continue
        f = 1.0 + (taper - 1.0) * ((cz - z0) / span)
        plen, dz = _trim_last(rand, i, n, flen)
        cz += dz
        step = _SCALE_STEP * (i % _SCALE_CYCLE)
        cx = side * (sx + (proud + step - bury) * 0.5)
        objs.append(kit.box(parts, '%s.s%02d' % (name, i), role,
                            (cx, y, cz),
                            (thick + step, height * f, plen), mat,
                            bevel=bev, segments=segs))
    return objs


def scale_field(parts, name, mat, z0, z1, surf_y, surf_half, courses, detail=3,
                lap=None, proud=None, role=None, seed=1):
    """Dorsal scale field of beveled ceramic scales following surf_y / surf_half."""
    if detail < 1:
        return []
    span = z1 - z0
    if span <= 0.0 or courses < 1:
        return []
    if lap is None:
        lap = sf.SCALE_LAP
    if proud is None:
        proud = sf.SCALE_PROUD
    if role is None:
        role = kit.ROLE_HULL
    bury = sf.SCALE_BURY
    thick = proud + bury
    half0 = 0.0
    for k in range(5):
        half0 = max(half0, surf_half(z0 + span * k * 0.25))
    if half0 <= 0.0:
        return []
    c_eff = courses if detail >= 2 else max(1, courses // 2)
    cw = (2.0 * half0) / c_eff
    n0 = max(1, int(round(span / _SCALE_PITCH)))
    n = _run_count(n0, detail, floor=2)
    pitch = span / n
    flen = pitch + lap
    bev = 0.014 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1
    objs = []
    for c in range(c_eff):
        xc = -half0 + (c + 0.5) * cw
        rand = kit.rng(seed + c)
        for i in range(n):
            cz = z0 + (i + 0.5) * pitch
            if abs(xc) + cw * 0.5 > surf_half(cz):
                continue
            sy = surf_y(cz)
            if sy == 0.0:
                continue
            plen, dz = _trim_last(rand, i, n, flen)
            step = _SCALE_STEP * ((i + c) % _SCALE_CYCLE)
            cy = sy + (proud + step - bury) * 0.5
            objs.append(kit.box(parts, '%s.c%02d_%02d' % (name, c, i), role,
                                (xc, cy, cz + dz), (cw, thick + step, plen), mat,
                                bevel=bev, segments=segs))
    return objs


def ivory_margin(parts, name, mat, z0, z1, y, height, surf, side=1.0, detail=3,
                 rows=1, proud=None, taper=1.0):
    """Forward-flank ivory region: one continuous run of LONG beveled plates."""
    if detail < 1:
        return []
    span = z1 - z0
    if span <= 0.0 or height <= 0.0 or rows < 1:
        return []
    if proud is None:
        proud = _MARGIN_PROUD
    bury = sf.SCALE_BURY
    thick = proud + bury
    n0 = max(1, int(round(span / _MARGIN_PITCH)))
    if detail >= 3:
        n = n0
    elif detail == 2:
        n = max(1, n0 // 2)
    else:
        n = max(1, n0 // 3)
    r_eff = rows if detail >= 2 else 1
    pitch = span / n
    flen = pitch + _MARGIN_LAP
    rowh = height / r_eff
    bev = 0.012 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1
    objs = []
    for r in range(r_eff):
        ry = y - height * 0.5 + (r + 0.5) * rowh
        for i in range(n):
            cz = z0 + (i + 0.5) * pitch
            sx = surf(cz)
            if sx == 0.0:
                continue
            f = 1.0 + (taper - 1.0) * ((cz - z0) / span)
            cx = side * (sx + (proud - bury) * 0.5)
            objs.append(kit.box(parts, '%s.m%02d_%02d' % (name, r, i),
                                kit.ROLE_ARMOUR,
                                (cx, ry, cz), (thick, rowh * f, flen), mat,
                                bevel=bev, segments=segs))
    return objs


def gold_line(parts, name, mat, path, thick=0.022, detail=3, role=None):
    """A continuous smooth mitered old-gold articulation tube along `path`."""
    if role is None:
        role = kit.ROLE_ACCENT
    raw = [tuple(p) for p in path]
    if len(raw) < 2:
        return []
    if detail <= 0:
        raw = [raw[0], raw[-1]]
    elif detail == 1 and len(raw) > 2:
        dec = raw[::2]
        if dec[-1] != raw[-1]:
            dec.append(raw[-1])
        raw = dec
    # Filter consecutive near-duplicate points
    pts = [raw[0]]
    for p in raw[1:]:
        dx = p[0] - pts[-1][0]
        dy = p[1] - pts[-1][1]
        dz = p[2] - pts[-1][2]
        if dx * dx + dy * dy + dz * dz > 1e-8:
            pts.append(p)
    if len(pts) < 2:
        return []

    n_seg = 10 if detail >= 3 else 8
    bm = bmesh.new()
    rings = []
    n_p = len(pts)

    for i in range(n_p):
        p = pts[i]
        if i == 0:
            tvec = (pts[1][0] - p[0], pts[1][1] - p[1], pts[1][2] - p[2])
        elif i == n_p - 1:
            tvec = (p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2])
        else:
            d0 = (p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2])
            d1 = (pts[i + 1][0] - p[0], pts[i + 1][1] - p[1], pts[i + 1][2] - p[2])
            l0 = math.sqrt(d0[0] ** 2 + d0[1] ** 2 + d0[2] ** 2) or 1.0
            l1 = math.sqrt(d1[0] ** 2 + d1[1] ** 2 + d1[2] ** 2) or 1.0
            tvec = (d0[0] / l0 + d1[0] / l1, d0[1] / l0 + d1[1] / l1, d0[2] / l0 + d1[2] / l1)
        tl = math.sqrt(tvec[0] ** 2 + tvec[1] ** 2 + tvec[2] ** 2) or 1.0
        tx, ty, tz = tvec[0] / tl, tvec[1] / tl, tvec[2] / tl
        # Stable reference up vector not collinear with tangent
        up = (0.0, 1.0, 0.0) if abs(ty) < 0.9 else (1.0, 0.0, 0.0)
        # u = normalize(cross(up, t)), v = cross(t, u)
        ux = up[1] * tz - up[2] * ty
        uy = up[2] * tx - up[0] * tz
        uz = up[0] * ty - up[1] * tx
        ul = math.sqrt(ux * ux + uy * uy + uz * uz) or 1.0
        ux, uy, uz = ux / ul, uy / ul, uz / ul
        vx = ty * uz - tz * uy
        vy = tz * ux - tx * uz
        vz = tx * uy - ty * ux
        ring = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / float(n_seg)
            ca, sa = math.cos(ang), math.sin(ang)
            px_ = p[0] + thick * (ca * ux + sa * vx)
            py_ = p[1] + thick * (ca * uy + sa * vy)
            pz_ = p[2] + thick * (ca * uz + sa * vz)
            ring.append(bm.verts.new(_bl(px_, py_, pz_)))
        rings.append(ring)

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    obj = _bm_finish(bm, name, role, mat, parts)
    return [obj] if obj else []


def collar_band(parts, name, mat, ring, z, width=0.10, ribs=8, detail=3):
    """A beveled gold collar ring around the hull at station z."""
    hw, hh, yo, ch = ring
    objs = []
    bev = min(0.02, width * 0.18) if detail >= 2 else 0.0
    band = kit.chamfer_block(parts, name + '.band', kit.ROLE_ACCENT,
                             (0.0, yo, z), (hw * 2.0, hh * 2.0, width), mat,
                             chamfer=ch, bevel=bev)
    objs.append(band)
    if detail >= 3:
        n_ribs = ribs
    elif detail == 2:
        n_ribs = ribs // 2
    elif detail == 1:
        n_ribs = min(4, ribs)
    else:
        n_ribs = 0
    if n_ribs < 1:
        return objs
    per = [n_ribs // 4 + (1 if f < n_ribs % 4 else 0) for f in range(4)]
    rib_h = 0.12
    rib_w = 0.05
    idx = 0
    for face in range(4):
        cnt = per[face]
        if cnt < 1:
            continue
        if face < 2:
            yface = yo + hh if face == 0 else yo - hh
            cy = yface - 0.03 if face == 0 else yface + 0.03
            flat = 2.0 * (hw - ch)
            for i in range(cnt):
                fx = -flat * 0.5 + flat * (i + 1.0) / (cnt + 1.0)
                objs.append(kit.box(parts, '%s.r%02d' % (name, idx),
                                    kit.ROLE_RECESS,
                                    (fx, cy, z), (rib_w, rib_h, width), mat))
                idx += 1
        else:
            xface = hw if face == 2 else -hw
            cx = xface - 0.03 if face == 2 else xface + 0.03
            flat = 2.0 * (hh - ch)
            for i in range(cnt):
                fy = yo - flat * 0.5 + flat * (i + 1.0) / (cnt + 1.0)
                objs.append(kit.box(parts, '%s.r%02d' % (name, idx),
                                    kit.ROLE_RECESS,
                                    (cx, fy, z), (rib_h, rib_w, width), mat))
                idx += 1
    return objs


def gallery_slot(parts, glow, name, hull_mat, glow_mat, z0, z1, y, height, surf,
                 side=1.0, depth=0.22, detail=3, panes=None, arch=True):
    """A long recessed gallery slot with beveled hood and gold mullions."""
    span = z1 - z0
    if span <= 0.0 or height <= 0.0:
        return []
    bury = sf.SCALE_BURY
    hood_p = min(depth, 0.07)
    sill_p = min(depth, 0.05)
    chan_x = depth + bury
    bev = 0.016 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1
    objs = []

    seg_pitch = _WELL_PITCH if detail >= 3 else (_WELL_PITCH * 1.5 if detail == 2
                                                 else _WELL_PITCH * 2.0)
    n_seg = max(1, int(math.ceil(span / seg_pitch)))
    seg = span / n_seg + 0.04
    chan_h = 0.10
    for i in range(n_seg):
        cz = z0 + (i + 0.5) * (span / n_seg)
        sx = surf(cz)
        if sx == 0.0:
            continue
        bx = side * (sx - depth * 0.5)
        objs.append(kit.box(parts, '%s.w%02d' % (name, i), kit.ROLE_RECESS,
                            (bx, y, cz), (depth, height, seg), hull_mat))
        if detail < 1:
            continue
        for pr, sy_sign, tag in ((hood_p, 1.0, 'h'), (sill_p, -1.0, 's')):
            cx2 = side * (sx + (pr - chan_x) * 0.5)
            objs.append(kit.box(parts, '%s.%s%02d' % (name, tag, i),
                                kit.ROLE_RECESS,
                                (cx2, y + sy_sign * (height * 0.5 + chan_h * 0.5), cz),
                                (pr + chan_x, chan_h, seg), hull_mat,
                                bevel=bev, segments=segs))
        for pr, sy_sign, tag in ((hood_p, 1.0, 'h'), (sill_p, -1.0, 's')):
            lx = side * (sx + pr - _LIP_THICK * 0.5)
            objs.append(kit.box(parts, '%s.l%s%02d' % (name, tag, i),
                                kit.ROLE_TRIM,
                                (lx, y + sy_sign * (height * 0.5 + 0.03), cz),
                                (_LIP_THICK, 0.06, seg), hull_mat,
                                bevel=bev * 0.5, segments=1))

    if detail >= 1:
        end_x = hood_p + chan_x
        for z_end, tag in ((z0, 'n'), (z1, 's')):
            sx = surf(z_end)
            if sx == 0.0:
                continue
            cxx = side * (sx + (hood_p - chan_x) * 0.5)
            if arch and detail >= 2:
                objs.append(kit.cyl(parts, '%s.a%s' % (name, tag),
                                    kit.ROLE_TRIM,
                                    (cxx, y, z_end),
                                    height * 0.5 + 0.04, end_x,
                                    hull_mat, rotation=sf.CYL_ALONG_X,
                                    vertices=14 if detail >= 3 else 10))
            else:
                objs.append(kit.box(parts, '%s.e%s' % (name, tag),
                                    kit.ROLE_RECESS,
                                    (cxx, y, z_end),
                                    (end_x, height + 0.10, 0.08),
                                    hull_mat))

    if detail >= 1:
        n0 = panes if panes else int(span / sf.PANE_SPACING)
        n = _run_count(max(0, n0), detail, floor=1)
        if n > 0:
            pz_len = sf.GALLERY_PANE[0]
            pz_h = sf.GALLERY_PANE[1]
            pz_t = sf.GALLERY_PANE[2]
            for i in range(n):
                pz = z0 + span * 0.5 + (i - (n - 1) * 0.5) * sf.PANE_SPACING
                sx = surf(pz)
                if sx == 0.0:
                    continue
                px = side * sx
                objs.append(_glow_box(glow, '%s.p%02d' % (name, i),
                                      (px, y, pz), (pz_t, pz_h, pz_len),
                                      glow_mat))
    return objs


def aperture_seam(parts, glow, name, hull_mat, glow_mat, loc, length, axis='z',
                  open=0.0, hull_mat_role=None, detail=3, glow_mat_role=None):
    """A weapon or transfer aperture reading as a CLOSED beveled hairline."""
    if length <= 0.0:
        return []
    lip_role = hull_mat_role if hull_mat_role is not None else kit.ROLE_HULL
    glow_role = glow_mat_role if glow_mat_role is not None else 'glow'
    o = min(1.0, max(0.0, open))
    lx, ly, lz = loc
    bev = 0.012 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1
    objs = []
    lip_w = _SEAM_WIDTH * 0.5 + 0.01
    off = lip_w * 0.5 - 0.005 + o * _SEAM_SLIDE * 0.5
    if axis == 'z':
        ns = 1.0 if lx >= 0.0 else -1.0
        seam_loc = (lx - ns * 0.05, ly, lz)
        seam_size = (0.14, _SEAM_WIDTH, length)
        lip_locs = ((lx - ns * 0.05, ly - off, lz), (lx - ns * 0.05, ly + off, lz))
        lip_size = (0.16, lip_w, length)
        glow_size = (0.04, max(0.04, o * _SEAM_SLIDE * 0.8), length * 0.90)
        glow_loc = (lx + ns * 0.005, ly, lz)
    else:
        ns = 1.0 if ly >= 0.0 else -1.0
        seam_loc = (lx, ly - ns * 0.05, lz)
        seam_size = (_SEAM_WIDTH, 0.14, length)
        lip_locs = ((lx, ly - ns * 0.05, lz - off), (lx, ly - ns * 0.05, lz + off))
        lip_size = (lip_w, 0.16, length)
        glow_size = (max(0.04, o * _SEAM_SLIDE * 0.8), 0.04, length * 0.90)
        glow_loc = (lx, ly + ns * 0.005, lz)
    objs.append(kit.box(parts, name + '.seam', kit.ROLE_RECESS,
                        seam_loc, seam_size, hull_mat))
    if detail >= 1:
        for i, lloc in enumerate(lip_locs):
            objs.append(kit.box(parts, '%s.lip%d' % (name, i), lip_role,
                                lloc, lip_size, hull_mat,
                                bevel=bev, segments=segs))
        if o > 0.0:
            objs.append(_glow_box(glow, name + '.line', glow_loc, glow_size,
                                  glow_mat, role=glow_role))
    return objs


def edge_keel(parts, name, mat, z0, z1, surf_bottom, half_w=0.05, detail=3,
              role=None):
    """A thin beveled ivory/gold leading-edge blade along the keel, z0 to z1."""
    if detail < 1:
        return []
    span = z1 - z0
    if span <= 0.0:
        return []
    if role is None:
        role = kit.ROLE_ARMOUR
    pitch = _KEEL_PITCH if detail >= 3 else (1.20 if detail == 2 else 2.00)
    n = max(1, int(math.ceil(span / pitch)))
    seg = span / n + 0.03
    thick = _KEEL_PROUD + _KEEL_BURY
    bev = 0.012 if detail >= 2 else 0.0
    objs = []
    for i in range(n):
        cz = z0 + (i + 0.5) * (span / n)
        sy = surf_bottom(cz)
        if sy == 0.0:
            continue
        cy = sy + (_KEEL_BURY - _KEEL_PROUD) * 0.5
        objs.append(kit.box(parts, '%s.k%02d' % (name, i), role,
                            (0.0, cy, cz),
                            (half_w * 2.0, thick, seg), mat,
                            bevel=bev, segments=2 if detail >= 3 else 1))
    return objs
