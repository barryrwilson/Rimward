"""Red Ledger Pass C — captured donor parts of other factions, bolted on.

Every construct carries the unmistakable shape language of its source faction
while repainted in Red Ledger dark iron, tarnished copper, and amber work
lights.  Upgraded for Pass C:
  - Consistent FULL-EXTENT sizing across every ship_kit call.
  - Multi-segment bevels (segments=2 at detail >= 3) and smooth cylinders.
  - Crisp recessed apertures, bolted hold-down straps, and torch-cut edges.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit


_CYL_ALONG_Z = (math.pi / 2.0, 0.0, 0.0)

_BOSS_R      = 0.045
_BOSS_H      = 0.18
_BOSS_FRAC   = 0.52
_APERTURE_R  = 0.13
_BEZEL_MAJOR = 0.18
_BEZEL_MINOR = 0.038
_BEZEL_D     = 0.08
_RIB_W       = 0.09
_BACK_FRAC   = 0.34
_BOLT_SIDE   = 0.055
_TOOTH_W     = 0.065
_TOOTH_D_LO  = 0.05
_TOOTH_D_HI  = 0.11
_WIN_W       = 0.14
_WIN_H       = 0.09
_WIN_D       = 0.06
_SCALE_OVL_F = 0.24
_SCALE_T     = 0.055
_EDGE_W      = 0.045
_EDGE_T      = 0.045


def _segs(detail):
    return 2 if detail >= 3 else 1


def _cyl_v(detail, hi=18, mid=14, lo=10):
    if detail >= 3:
        return hi
    if detail >= 2:
        return mid
    return lo


def _glow_box(glow, name, loc, size, glow_mat):
    obj = kit.box(glow, name, kit.ROLE_RECESS, loc, size, glow_mat)
    obj['skin_role'] = 'glow'
    return obj


# ===========================================================================
# 1.  WELD STRAP
# ===========================================================================
def weld_strap(parts, name, loc, mat, size, bolts=6, detail=1):
    """Bolted beveled hold-down strap securing a captured donor part."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    bev = min(sx, sy, sz) * 0.20 if detail >= 2 else 0.01
    objs = [kit.box(parts, name + '.body', kit.ROLE_ARMOUR, loc, size, mat,
                    bevel=bev, segments=segs)]
    if detail < 2:
        return objs
    n = max(2, bolts if detail >= 3 else max(2, bolts // 2))
    top_y = ly + sy * 0.5 + _BOLT_SIDE * 0.35
    for i in range(n):
        frac = i / float(max(n - 1, 1))
        bz = lz - sz * 0.44 + frac * sz * 0.88
        objs.append(kit.box(parts, '%s.bolt.%02d' % (name, i), kit.ROLE_TRIM,
                            (lx, top_y, bz),
                            (_BOLT_SIDE, _BOLT_SIDE * 0.85, _BOLT_SIDE),
                            mat, bevel=0.01 if detail >= 3 else 0.0, segments=1))
    return objs


# ===========================================================================
# 2.  CUT EDGE
# ===========================================================================
def cut_edge(parts, name, loc, mat, size, teeth=5, detail=1):
    """Ragged torch-cut severed margin along one edge of a donor part."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, _sz = size
    objs = []
    n = max(2, teeth if detail >= 2 else max(2, (teeth + 1) // 2))
    pitch = sx / float(n)
    for i in range(n):
        tx = lx - sx * 0.5 + (i + 0.5) * pitch
        td = _TOOTH_D_LO if i % 2 == 0 else _TOOTH_D_HI
        tooth_z = lz + td * 0.45
        objs.append(kit.box(parts, '%s.tooth.%02d' % (name, i), kit.ROLE_RECESS,
                            (tx, ly, tooth_z),
                            (min(_TOOTH_W, pitch * 0.68), sy * 0.94, td), mat))
    return objs


# ===========================================================================
# 3.  DONOR — VERIDIAN COMBINE INSTRUMENT HEAD
# ===========================================================================
def donor_veridian_head(parts, glow, name, loc, mat, glow_mat, size, detail):
    """Captured Veridian Combine machined sensor head with hollow amber iris."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    c_verts = _cyl_v(detail, 18, 14, 10)
    bev = min(sx, sy, sz) * 0.08 if detail >= 2 else 0.02
    objs = []

    objs.append(kit.chamfer_block(parts, name + '.body', kit.ROLE_HULL,
                                  loc, size, mat, chamfer=min(sx, sy) * 0.24,
                                  bevel=bev))
    if detail < 2:
        return objs

    nose_z = lz - sz * 0.5
    ap_r = min(_APERTURE_R, min(sx, sy) * 0.32)
    bez_maj = ap_r * 1.32
    bez_min = max(ap_r * 0.26, 0.028)

    objs.append(kit.cyl(parts, name + '.aperture', kit.ROLE_RECESS,
                        (lx, ly, nose_z - _BEZEL_D * 0.25),
                        ap_r, _BEZEL_D, mat,
                        rotation=_CYL_ALONG_Z, vertices=c_verts))
    objs.append(kit.torus(parts, name + '.bezel', kit.ROLE_ARMOUR,
                          (lx, ly, nose_z - 0.02),
                          bez_maj, bez_min, mat, rotation=_CYL_ALONG_Z))
    lens = kit.cyl(glow, name + '.glow', kit.ROLE_RECESS,
                   (lx, ly, nose_z - _BEZEL_D * 0.42),
                   ap_r * 0.72, 0.05, glow_mat,
                   rotation=_CYL_ALONG_Z, vertices=max(8, c_verts - 4))
    lens['skin_role'] = 'glow'
    objs.append(lens)

    if detail >= 3:
        for bi, (xs, ys) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
            bx = lx + xs * sx * 0.5 * _BOSS_FRAC
            by = ly + ys * sy * 0.5 * _BOSS_FRAC
            objs.append(kit.cyl(parts, '%s.boss.%d' % (name, bi), kit.ROLE_TRIM,
                                (bx, by, nose_z),
                                min(_BOSS_R, min(sx, sy) * 0.11), _BOSS_H, mat,
                                rotation=_CYL_ALONG_Z, vertices=10))
    return objs


# ===========================================================================
# 4.  DONOR — FERROUS HEGEMONY ARMOUR RIB BELT
# ===========================================================================
def donor_ferrous_ribs(parts, glow, name, loc, mat, glow_mat, size, detail,
                       n_ribs=6):
    """Captured Ferrous Hegemony beveled armour rib belt."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    bev = min(sx, sy) * 0.08 if detail >= 2 else 0.012
    objs = []

    back_h = sy * _BACK_FRAC
    back_cy = (ly - sy * 0.5) + back_h * 0.5
    objs.append(kit.box(parts, name + '.backing', kit.ROLE_HULL,
                        (lx, back_cy, lz), (sx, back_h, sz), mat,
                        bevel=bev, segments=segs))
    if detail < 2:
        return objs

    rib_h = max(sy - back_h, 0.09)
    rib_cy = (back_cy + back_h * 0.45) + rib_h * 0.5
    n_actual = max(1, n_ribs if detail >= 3 else max(3, n_ribs - 2))
    rib_w = min(max(_RIB_W, sz / float(n_actual) * 0.42), sz / float(n_actual) * 0.62)
    for i in range(n_actual):
        frac = (i + 0.5) / float(n_actual)
        rz = lz - sz * 0.5 + frac * sz
        objs.append(kit.box(parts, '%s.rib.%02d' % (name, i), kit.ROLE_ARMOUR,
                            (lx, rib_cy, rz), (sx * 0.96, rib_h, rib_w), mat,
                            bevel=min(rib_w * 0.25, 0.02), segments=1))
    _ = (glow, glow_mat)
    return objs


# ===========================================================================
# 5.  DONOR — FREEHOLD COMPACT HABITATION DRUM
# ===========================================================================
def donor_freehold_drum(parts, glow, name, loc, mat, glow_mat, size, detail):
    """Captured Freehold Compact cylindrical habitation drum with warm ports."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    c_verts = _cyl_v(detail, 20, 14, 10)
    objs = []

    radius = min(sx, sy) * 0.5
    objs.append(kit.cyl(parts, name + '.drum', kit.ROLE_HULL,
                        loc, radius, sz, mat,
                        rotation=_CYL_ALONG_Z, vertices=c_verts))
    # End bulkhead rings
    for s_z, etag in ((-1.0, 'fwd'), (1.0, 'aft')):
        objs.append(kit.torus(parts, '%s.end.%s' % (name, etag), kit.ROLE_ARMOUR,
                              (lx, ly, lz + s_z * sz * 0.46),
                              radius * 0.98, max(radius * 0.08, 0.03),
                              mat, rotation=_CYL_ALONG_Z))
    if detail < 2:
        return objs

    _sq2 = 1.0 / math.sqrt(2.0)
    dirs = [(0.0, 1.0), (-1.0, 0.0), (1.0, 0.0)]
    if detail >= 3:
        dirs += [(_sq2, _sq2), (-_sq2, _sq2)]

    for wi, (dx, dy) in enumerate(dirs):
        win_cx = lx + dx * (radius - _WIN_D * 0.35)
        win_cy = ly + dy * (radius - _WIN_D * 0.35)
        if abs(dy) >= abs(dx):
            wsx, wsy, wsz = _WIN_W, _WIN_D, _WIN_H
        else:
            wsx, wsy, wsz = _WIN_D, _WIN_W, _WIN_H
        objs.append(kit.box(parts, '%s.win.%02d' % (name, wi), kit.ROLE_RECESS,
                            (win_cx, win_cy, lz), (wsx, wsy, wsz), mat))
        objs.append(_glow_box(glow, '%s.glow.%02d' % (name, wi),
                              (lx + dx * (radius + 0.005),
                               ly + dy * (radius + 0.005), lz),
                              (wsx * 0.78, wsy * 0.78, wsz * 0.76), glow_mat))
    return objs


# ===========================================================================
# 6.  DONOR — GILDED CHAIN SCALE PANEL
# ===========================================================================
def donor_gilded_panel(parts, glow, name, loc, mat, glow_mat, size, detail):
    """Captured Gilded Chain overlapping ceramic scale panel with trim margin."""
    if detail < 1:
        return []
    lx, ly, lz = loc
    sx, sy, sz = size
    segs = _segs(detail)
    bev = min(sx, sy) * 0.12 if detail >= 2 else 0.015
    objs = [kit.box(parts, name + '.backing', kit.ROLE_HULL, loc, size, mat,
                    bevel=bev, segments=segs)]
    if detail < 2:
        return objs

    n_scales = 5 if detail >= 3 else 3
    pitch = sz / float(n_scales)
    tile_sz = pitch * (1.0 + _SCALE_OVL_F)
    tile_cy = ly + sy * 0.5 + _SCALE_T * 0.35
    for i in range(n_scales):
        tz = (lz - sz * 0.5 + i * pitch) + tile_sz * 0.5
        objs.append(kit.box(parts, '%s.scale.%02d' % (name, i), kit.ROLE_HULL,
                            (lx, tile_cy, tz),
                            (sx * 0.90, _SCALE_T, tile_sz),
                            mat, bevel=0.018, segments=1))

    for xs, sfx in ((-1.0, 'port'), (1.0, 'stbd')):
        ex = lx + xs * (sx * 0.5 - _EDGE_W * 0.5)
        objs.append(kit.box(parts, '%s.edge.%s' % (name, sfx), kit.ROLE_TRIM,
                            (ex, tile_cy, lz), (_EDGE_W, _EDGE_T, sz), mat))
    for zs, sfx in ((-1.0, 'nose'), (1.0, 'stern')):
        ez = lz + zs * (sz * 0.5 - _EDGE_W * 0.5)
        objs.append(kit.box(parts, '%s.edge.%s' % (name, sfx), kit.ROLE_TRIM,
                            (lx, tile_cy, ez), (sx, _EDGE_T, _EDGE_W), mat))

    if detail >= 3:
        stern_gz = lz + sz * 0.5 - _EDGE_W * 0.5
        objs.append(_glow_box(glow, name + '.gallery',
                              (lx, tile_cy + 0.01, stern_gz),
                              (sx * 0.78, _EDGE_T * 0.72, _EDGE_W), glow_mat))
    return objs
