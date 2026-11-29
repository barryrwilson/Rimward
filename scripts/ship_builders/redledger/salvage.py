"""Red Ledger Pass C hull armor strakes, wrapped tally bands, and salvage booms.

Replaces the old micro-box pixel-confetti `plate_quilt` with crisp,
architectural Pass C surface language directly inspired by
docs/FactionExamples/04-red-ledger-ship.png:

  1. armor_strakes     — large, multi-segment beveled dark-iron and weathered
                         copper longitudinal armor plates seated cleanly over
                         the lofted hull (high specular bevel quality, low
                         triangle budget).
  2. wrapped_tally_band — disciplined vertical dried-red (ROLE_ACCENT) +
                         tarnished-copper (ROLE_TRIM) tally stripes wrapping
                         cleanly across hull flanks and upper shoulders.
  3. salvage_boom      — long beveled skeletal grappling lattice boom slung
                         under and forward of the bow (mandatory outline
                         breaker across all 6 classes).
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit


_PLATE_BURY = 0.14
_STRIPE_BURY = 0.14


def _segs(detail):
    return 2 if detail >= 3 else 1


def _glow_box(glow, name, loc, size, glow_mat):
    obj = kit.box(glow, name, kit.ROLE_RECESS, loc, size, glow_mat)
    obj['skin_role'] = 'glow'
    return obj


# ===========================================================================
# 1.  BEVELED ARCHITECTURAL ARMOR STRAKES (REPLACES MICRO-CONFETTI QUILT)
# ===========================================================================
def armor_strakes(parts, name, stations, sf_mod, z0, z1, mat, detail,
                  n_panels=4, side='both', proud=0.055,
                  role_pattern=None, height_frac=0.68, y_bias=0.0):
    """Sculptural multi-segment beveled armor plates hugging the lofted flanks.

    Each panel re-samples the hull surface at its own Z centre and tapers or
    steps cleanly along the flank, catching crisp Pass C specular highlights
    at ~1/10th the triangle count of old plate_quilt confetti.
    """
    if detail < 1 or z1 <= z0 or n_panels < 1:
        return []
    segs = _segs(detail)
    n = n_panels if detail >= 3 else (max(2, (n_panels + 1) // 2) if detail == 2 else max(1, n_panels // 2))
    run = z1 - z0
    step = run / float(n)
    gap = min(step * 0.08, 0.14)
    sides = ((-1.0, 'port'), (1.0, 'stbd')) if side == 'both' else (
        ((-1.0, 'port'),) if side == 'port' else ((1.0, 'stbd'),)
    )
    if role_pattern is None:
        role_pattern = (kit.ROLE_HULL, kit.ROLE_HULL, kit.ROLE_ARMOUR, kit.ROLE_HULL)
    objs = []

    for sign, stag in sides:
        for i in range(n):
            cz = z0 + (i + 0.5) * step
            hw, hh, yo, ch = sf_mod.section(stations, cz)
            flat_h = max((hh - sf_mod.clamped(hw, hh, ch)) * 2.0, hh * 0.72)
            ph = flat_h * height_frac
            py = yo + y_bias * hh
            fx = sf_mod.flank_x(stations, cz, py)
            if fx <= 0.05:
                continue
            # Slight intentional welded-plate relief variation
            p_here = proud * (1.18 if i % 2 == 0 else 0.88)
            full_x = p_here + _PLATE_BURY
            cx = sign * (fx + (p_here - _PLATE_BURY) * 0.5)
            pz = max(step - gap, 0.10)
            bev = min(p_here * 0.55, ph * 0.08, pz * 0.06, 0.045) if detail >= 2 else 0.012
            role = role_pattern[i % len(role_pattern)]
            objs.append(kit.box(parts, '%s.%s.%02d' % (name, stag, i), role,
                                (cx, py, cz), (full_x, ph, pz),
                                mat, bevel=bev, segments=segs))
    return objs


def dorsal_armor_strakes(parts, name, stations, sf_mod, z0, z1, mat, detail,
                         n_panels=4, proud=0.055, width_frac=0.72,
                         role_pattern=None, underside=False):
    """Beveled dorsal (or ventral keel) armor plates hugging deck slope."""
    if detail < 1 or z1 <= z0 or n_panels < 1:
        return []
    segs = _segs(detail)
    n = n_panels if detail >= 3 else max(1, (n_panels + 1) // 2)
    run = z1 - z0
    step = run / float(n)
    gap = min(step * 0.09, 0.14)
    if role_pattern is None:
        role_pattern = (kit.ROLE_HULL, kit.ROLE_ARMOUR, kit.ROLE_HULL)
    objs = []

    for i in range(n):
        cz = z0 + (i + 0.5) * step
        hw, hh, yo, ch = sf_mod.section(stations, cz)
        flat_w = max((hw - sf_mod.clamped(hw, hh, ch)) * 2.0, hw * 0.72)
        pw = flat_w * width_frac
        sy = sf_mod.bottom_y(stations, cz, 0.0) if underside else sf_mod.top_y(stations, cz, 0.0)
        p_here = proud * (1.12 if i % 2 == 0 else 0.86)
        full_y = p_here + _PLATE_BURY
        sgn = -1.0 if underside else 1.0
        cy = sy + sgn * (p_here - _PLATE_BURY) * 0.5
        pz = max(step - gap, 0.10)
        bev = min(p_here * 0.55, pw * 0.08, pz * 0.06, 0.045) if detail >= 2 else 0.012
        role = role_pattern[i % len(role_pattern)]
        objs.append(kit.box(parts, '%s.%02d' % (name, i), role,
                            (0.0, cy, cz), (pw, full_y, pz),
                            mat, bevel=bev, segments=segs))
    return objs


# ===========================================================================
# 2.  WRAPPED TALLY BANDS (DRIED-RED + TARNISHED-COPPER FROM CONCEPT ART)
# ===========================================================================
def wrapped_tally_band(parts, name, stations, sf_mod, z_center, band_len,
                       mat, detail, side='both', red_strokes=2,
                       copper_strokes=2, proud=0.065, wrap_deck=True):
    """Disciplined vertical dried-red & copper tally band wrapping hull flanks.

    Directly echoes docs/FactionExamples/04-red-ledger-ship.png: bold vertical
    dried-red stripes (ROLE_ACCENT) paired with narrow tarnished-copper bars
    (ROLE_TRIM) wrapping cleanly across the flank and dorsal deck crown.
    """
    if detail < 1 or band_len <= 0.05:
        return []
    segs = _segs(detail)
    total_bars = red_strokes + (copper_strokes if detail >= 2 else 0)
    if total_bars < 1:
        return []

    # Ordered stripe pattern: broad dried-red anchor bar(s) + crisp copper companion tally bars
    roles = []
    for i in range(red_strokes):
        roles.append((kit.ROLE_ACCENT, 1.35 if i == 0 else 0.95))
    if detail >= 2:
        for _ in range(copper_strokes):
            roles.append((kit.ROLE_TRIM, 0.62))

    pitch = band_len / float(len(roles))
    z_start = z_center - band_len * 0.5
    sides = ((-1.0, 'port'), (1.0, 'stbd')) if side == 'both' else (
        ((-1.0, 'port'),) if side == 'port' else ((1.0, 'stbd'),)
    )
    objs = []

    for idx, (role, w_mult) in enumerate(roles):
        sz = z_start + (idx + 0.5) * pitch
        hw, hh, yo, ch = sf_mod.section(stations, sz)
        cl = sf_mod.clamped(hw, hh, ch)
        bar_z = min(pitch * 0.72 * w_mult, pitch * 0.86)
        bev = min(bar_z * 0.16, 0.022) if detail >= 3 else 0.0

        # Flank vertical tally bars
        flank_h = max((hh - cl) * 2.0 * 0.94, hh * 0.92)
        for sign, stag in sides:
            fx = sf_mod.flank_x(stations, sz, yo)
            if fx <= 0.05:
                continue
            full_x = proud + _STRIPE_BURY
            cx = sign * (fx + (proud - _STRIPE_BURY) * 0.5)
            objs.append(kit.box(parts, '%s.%s.%02d' % (name, stag, idx), role,
                                (cx, yo, sz), (full_x, flank_h, bar_z),
                                mat, bevel=bev, segments=segs))

        # Wrapped dorsal shoulder bar unifying port & stbd over the crown
        if wrap_deck:
            flat_w = max((hw - cl) * 2.0 * 0.92, hw * 0.85)
            ty = sf_mod.top_y(stations, sz, 0.0)
            full_y = proud + _STRIPE_BURY
            cy = ty + (proud - _STRIPE_BURY) * 0.5
            # If one-sided tally, keep deck wrap biased to that side
            if side == 'port':
                dx = -flat_w * 0.25
                dw = flat_w * 0.52
            elif side == 'stbd':
                dx = flat_w * 0.25
                dw = flat_w * 0.52
            else:
                dx = 0.0
                dw = flat_w
            objs.append(kit.box(parts, '%s.top.%02d' % (name, idx), role,
                                (dx, cy, sz), (dw, full_y, bar_z),
                                mat, bevel=bev, segments=segs))
    return objs


def stripe_block(parts, name, x, y, z, mat, height,
                 width=0.34, depth=0.055, inward=-1.0, detail=1):
    """Single beveled vertical dried-red stripe bar on one flank (FULL extents)."""
    if detail < 1:
        return []
    cx = x + inward * (_STRIPE_BURY - depth) * 0.5
    full_x = depth + _STRIPE_BURY
    bev = min(width * 0.12, 0.02) if detail >= 3 else 0.0
    obj = kit.box(parts, name, kit.ROLE_ACCENT, (cx, y, z),
                  (full_x, height, width), mat, bevel=bev, segments=1)
    return [obj]


def stripe_group(parts, name, x, y, z0, z1, mat, height, count,
                 gap=0.22, inward=-1.0, detail=1, surf=None):
    """Disciplined cluster of vertical dried-red tally bars."""
    if detail < 1 or count < 1:
        return []
    objs = []
    z_mid = (z0 + z1) * 0.5
    z_start = z_mid - (count - 1) * gap * 0.5
    for i in range(count):
        sz = z_start + i * gap
        sx = surf(sz, y) if surf is not None else x
        if surf is not None and sx == 0.0:
            continue
        objs.extend(stripe_block(parts, '%s.%02d' % (name, i),
                                 sx, y, sz, mat, height,
                                 width=min(0.28, gap * 0.72),
                                 inward=inward, detail=detail))
    return objs


# ===========================================================================
# 3.  SALVAGE BOOM — PASS C BEVELED VENTRAL GRAPPLING LATTICE BOOM
# ===========================================================================
def salvage_boom(parts, glow, name, root, tip, mat, glow_mat,
                 radius, jaw, detail, bays=4):
    """Long skeletal grappling boom slung under and forward of the bow.

    Upgraded for Pass C: smooth multi-segment chords, beveled octagonal hinge
    knuckle drum, clean cross-bracing, converging tapered claw tips, and
    warm amber work lamp.
    """
    if detail < 1:
        return []
    objs = []
    rx, ry, rz = root
    tx, ty, tz = tip
    s_verts = 10 if detail >= 3 else 8

    cs = radius * 3.6
    rA = (rx - cs, ry, rz)
    rB = (rx + cs, ry, rz)
    tA = (tx - cs, ty, tz)
    tB = (tx + cs, ty, tz)

    # Root mounting collar buried inside keel so chords always weld cleanly
    objs.append(kit.box(parts, name + '.root-mount', kit.ROLE_ARMOUR,
                        (rx, ry + radius * 1.1, rz),
                        (cs * 2.4, radius * 3.2, radius * 4.0),
                        mat, bevel=radius * 0.35, segments=1))

    # Parallel longitudinal chords
    chA = kit.strut(parts, name + '.chord.A', kit.ROLE_HULL, rA, tA,
                    mat, radius, vertices=s_verts)
    chB = kit.strut(parts, name + '.chord.B', kit.ROLE_HULL, rB, tB,
                    mat, radius, vertices=s_verts)
    if chA:
        objs.append(chA)
    if chB:
        objs.append(chB)

    # Forward grappling pincer jaw at tip opening toward -Z
    jaw_r = radius * 0.78
    jaw_apex = (tx, ty, tz - jaw * 0.68)
    jaw_pA = (tx - jaw * 0.50, ty, tz)
    jaw_pB = (tx + jaw * 0.50, ty, tz)
    # Crossbar linking chords right at tip
    t_bar = kit.strut(parts, name + '.tip-bar', kit.ROLE_ARMOUR,
                      (tx - max(cs, jaw * 0.5), ty, tz),
                      (tx + max(cs, jaw * 0.5), ty, tz),
                      mat, radius * 0.9, vertices=8)
    if t_bar:
        objs.append(t_bar)
    for s_j, jtag, p_side in ((-1.0, 'A', jaw_pA), (1.0, 'B', jaw_pB)):
        p_claw = (tx + s_j * jaw * 0.24, ty, tz - jaw * 0.72)
        j0 = kit.strut(parts, '%s.jaw.%s' % (name, jtag), kit.ROLE_ARMOUR,
                       p_side, p_claw, mat, jaw_r, vertices=8)
        if j0:
            objs.append(j0)
    objs.append(kit.chamfer_block(parts, name + '.jaw.tip', kit.ROLE_TRIM,
                                  (tx, ty, tz - jaw * 0.14),
                                  (jaw * 0.55, radius * 2.2, radius * 2.6),
                                  mat, chamfer=radius * 0.45,
                                  bevel=radius * 0.18))
    _ = jaw_apex

    if detail < 2:
        return objs

    def node_A(k):
        t = k / float(bays)
        return (rx - cs + t * (tx - rx),
                ry + t * (ty - ry),
                rz + t * (tz - rz))

    def node_B(k):
        t = k / float(bays)
        return (rx + cs + t * (tx - rx),
                ry + t * (ty - ry),
                rz + t * (tz - rz))

    brace_r = radius * 0.76
    for k in range(bays):
        pa = node_A(k) if k % 2 == 0 else node_B(k)
        pb = node_B(k + 1) if k % 2 == 0 else node_A(k + 1)
        br = kit.strut(parts, '%s.brace.%02d' % (name, k),
                       kit.ROLE_ARMOUR, pa, pb, mat, brace_r, vertices=6)
        if br:
            objs.append(br)

    # Beveled octagonal articulation knuckle drum at boom midpoint
    kx = (rx + tx) * 0.5
    ky = (ry + ty) * 0.5
    kz = (rz + tz) * 0.5
    kfull = max(cs * 2.35, radius * 4.6)
    objs.append(kit.chamfer_block(parts, name + '.knuckle', kit.ROLE_ARMOUR,
                                  (kx, ky, kz),
                                  (kfull, radius * 3.8, radius * 4.2),
                                  mat, chamfer=radius * 0.85,
                                  bevel=radius * 0.25))

    if detail < 3:
        return objs

    # Subtle ventral clamping hooks & amber work lamp at knuckle
    hook_len = radius * 2.4
    for k in range(1, bays):
        na = node_A(k)
        nb = node_B(k)
        # Cross tie between chords at each interior node
        ct = kit.strut(parts, '%s.tie.%02d' % (name, k),
                       kit.ROLE_TRIM, na, nb, mat, radius * 0.55, vertices=6)
        if ct:
            objs.append(ct)
        if k == bays // 2:
            ds = kit.strut(parts, '%s.hook.%02d' % (name, k),
                           kit.ROLE_ARMOUR, na, (na[0], na[1] - hook_len, na[2]),
                           mat, radius * 0.55, vertices=6)
            if ds:
                objs.append(ds)

    objs.append(_glow_box(glow, name + '.lamp',
                          (kx, ky - radius * 1.9, kz),
                          (max(radius * 1.6, 0.08),
                           max(radius * 1.2, 0.07),
                           max(radius * 1.4, 0.08)),
                          glow_mat))
    return objs
