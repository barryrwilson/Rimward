"""Gilded Chain shared equipment language — Pass C luxury ceramic & old-gold craft.

Bible §4.5: immaculate procedure concealing horror. Smooth quiet tractor
apertures, sealed transfer routes, swept airfoil ventral pylons & dorsal
fins, ceremonial observation rotunda, hollow torus-bezeled glowing turquoise
stern drive nozzles, sleek swept stabilizer vanes, ornate gold spire crowns,
and sculpted curved vault pods.

THE ANCHOR RULE: hardware NEVER queries the hull. Every anchor point,
half-beam and deck height arrives as an argument from the class file.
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
# Internal helpers
# ---------------------------------------------------------------------------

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


def _glow_tag(obj):
    """Force an object's skin_role to 'glow' (turquoise by role)."""
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _cyl_v(detail, hi=18, mid=14, lo=10):
    if detail >= 3:
        return hi
    if detail == 2:
        return mid
    return lo


def _face_frame(parts, name, mat, center, half_u, half_v, axis, thick=0.02):
    """One hairline gold rectangle on a face plane."""
    cx, cy, cz = center
    if axis == 'x':
        pts = [(cx, cy - half_v, cz - half_u), (cx, cy - half_v, cz + half_u),
               (cx, cy + half_v, cz + half_u), (cx, cy + half_v, cz - half_u)]
    elif axis == 'y':
        pts = [(cx - half_u, cy, cz - half_v), (cx + half_u, cy, cz - half_v),
               (cx + half_u, cy, cz + half_v), (cx - half_u, cy, cz + half_v)]
    else:
        pts = [(cx - half_u, cy - half_v, cz), (cx + half_u, cy - half_v, cz),
               (cx + half_u, cy + half_v, cz), (cx - half_u, cy + half_v, cz)]
    objs = []
    for i in range(4):
        seg = kit.strut(parts, '%s.edge.%d' % (name, i), kit.ROLE_ACCENT,
                        pts[i], pts[(i + 1) % 4], mat, thick, vertices=8)
        if seg:
            objs.append(seg)
    return objs


def _outward(loc, axis):
    """Outward sign for a fitting seated at loc on the given axis face."""
    idx = {'x': 0, 'y': 1, 'z': 2}[axis]
    v = loc[idx]
    if v < 0.0:
        return -1.0
    return 1.0


def _torus_mesh(parts, name, role, loc, major, minor, mat, rotation=(0, 0, 0),
                major_seg=20, minor_seg=8):
    """Smooth custom torus helper for Pass C bezels & hollow nozzle rims."""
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


# ===========================================================================
# 1.  TRACTOR LENS — precision smooth aperture (flank, prow, or ventral pod)
# ===========================================================================
def tractor_lens(parts, glow, name, hull_mat, glow_mat, loc, radius,
                 detail=3, face='x'):
    """Smooth flush/stepped tractor aperture: ceramic collar, gold bezel,
    recessed dark dish, and glowing cold-turquoise precision optic pupil.

    Supports face='x' (flank), face='z' (prow/stern), and face='y' (ventral).
    """
    lx, ly, lz = loc
    out = _outward(loc, face)
    if face == 'x':
        rot = sf.CYL_ALONG_X
        idx = 0
    elif face == 'y':
        rot = (0.0, 0.0, 0.0)
        idx = 1
    else:
        rot = sf.CYL_ALONG_Z
        idx = 2
    depth = max(0.26, radius * 0.60)
    verts = _cyl_v(detail, 18, 14, 10)

    def _at(off):
        p = [lx, ly, lz]
        p[idx] += out * off
        return tuple(p)

    objs = []
    # Smooth ceramic bezel drum, half-depth buried inboard of the anchor plane.
    bez = kit.cyl(parts, name + '.bezel', kit.ROLE_HULL,
                  _at(-depth * 0.5 + 0.07),
                  radius, depth, hull_mat, rotation=rot, vertices=verts)
    if bez:
        objs.append(bez)

    if detail >= 1:
        # Stepped recessed dark optic dish (stops well inside bezel lip)
        dish = kit.cyl(parts, name + '.dish', kit.ROLE_RECESS, _at(0.022),
                       radius * 0.78, 0.055, hull_mat, rotation=rot,
                       vertices=verts)
        if dish:
            objs.append(dish)
        # Exposed cold-turquoise optic pupil proud of the dark dish face
        pup_r = max(0.045, radius * 0.30)
        pup = kit.cyl(glow, name + '.pupil', kit.ROLE_RECESS, _at(0.048),
                      pup_r, 0.045, glow_mat, rotation=rot,
                      vertices=max(8, verts - 4))
        if pup:
            objs.append(_glow_tag(pup))

    if detail >= 2:
        # Gleaming sculpted old-gold outer bezel torus
        ring = _torus_mesh(parts, name + '.ring', kit.ROLE_ACCENT, _at(0.068),
                           radius * 0.88, max(0.020, radius * 0.09), hull_mat,
                           rotation=rot,
                           major_seg=20 if detail >= 3 else 14,
                           minor_seg=8 if detail >= 3 else 6)
        if ring:
            objs.append(ring)
        # Fine glowing turquoise inner aperture ring around the pupil
        if detail >= 3 and radius >= 0.14:
            gring = _torus_mesh(glow, name + '.glowring', kit.ROLE_RECESS,
                                _at(0.052), radius * 0.58,
                                max(0.014, radius * 0.05), glow_mat,
                                rotation=rot, major_seg=16, minor_seg=6)
            if gring:
                objs.append(_glow_tag(gring))
    return objs


# ===========================================================================
# 2.  CAPTURE COLLAR — precision ventral docking / acquisition collar
# ===========================================================================
def capture_collar(parts, glow, name, hull_mat, glow_mat, loc, bore=None,
                   ribs=8, detail=3):
    """Ventral capture collar at the fleet bore, mating face pointing -y."""
    if bore is None:
        bore = sf.COLLAR_BORE
    lx, ly, lz = loc
    r_bar = bore + 0.16
    depth = 0.38
    verts = _cyl_v(detail, 20, 14, 10)
    objs = []

    # Smooth ceramic barrel raised into keel so upper 0.14+ buries cleanly.
    bar = kit.cyl(parts, name + '.barrel', kit.ROLE_HULL,
                  (lx, ly + depth * 0.5 - 0.16, lz), r_bar, depth, hull_mat,
                  vertices=verts)
    if bar:
        objs.append(bar)

    if detail >= 1:
        # Stepped ceramic shroud flange near the hull root
        flange = kit.cyl(parts, name + '.flange', kit.ROLE_HULL,
                         (lx, ly + depth * 0.5 - 0.06, lz),
                         r_bar * 1.10, depth * 0.42, hull_mat, vertices=verts)
        if flange:
            objs.append(flange)
        # Recessed dark bore interior
        bd = kit.cyl(parts, name + '.bore', kit.ROLE_RECESS,
                     (lx, ly - 0.145, lz), bore * 0.94, 0.06, hull_mat,
                     vertices=verts)
        if bd:
            objs.append(bd)

    if detail >= 2:
        # Gleaming sculpted old-gold mating torus framing the bore mouth
        ring = _torus_mesh(parts, name + '.ring', kit.ROLE_ACCENT,
                           (lx, ly - 0.165, lz), bore + 0.04, 0.036, hull_mat,
                           major_seg=20 if detail >= 3 else 14,
                           minor_seg=8 if detail >= 3 else 6)
        if ring:
            objs.append(ring)
        # Subtle glowing turquoise docking alignment ring inside the open bore
        glow_ring = _torus_mesh(glow, name + '.boreglow', kit.ROLE_RECESS,
                                (lx, ly - 0.172, lz), bore * 0.72, 0.022,
                                glow_mat,
                                major_seg=18 if detail >= 3 else 12,
                                minor_seg=6)
        if glow_ring:
            objs.append(_glow_tag(glow_ring))
        # Sculpted gold flutes around the barrel wall
        n_ribs = max(4, ribs if detail >= 3 else ribs // 2)
        half_h = depth * 0.5 - 0.06
        for i in range(n_ribs):
            ang = 2.0 * math.pi * i / float(n_ribs)
            rx = lx + (r_bar - 0.008) * math.cos(ang)
            rz = lz + (r_bar - 0.008) * math.sin(ang)
            rib = kit.strut(parts, '%s.rib.%02d' % (name, i),
                            kit.ROLE_ACCENT,
                            (rx, ly - half_h + 0.05, rz),
                            (rx, ly + half_h + 0.08, rz),
                            hull_mat, 0.022, vertices=6)
            if rib:
                objs.append(rib)
        # Recessed turquoise status slit on the barrel side
        slit = sf.STATUS_SLIT
        sl = kit.box(glow, name + '.slit', kit.ROLE_RECESS,
                     (lx + r_bar - 0.02, ly - 0.02, lz),
                     (slit[2], slit[1], slit[0]), glow_mat)
        if sl:
            objs.append(_glow_tag(sl))
    return objs


# ===========================================================================
# 3.  TRANSFER CHAMBER — beveled sealed ceramic salon / transfer blister
# ===========================================================================
def transfer_chamber(parts, glow, name, hull_mat, glow_mat, loc, size,
                     detail=3, face='x'):
    """A SEALED beveled transfer chamber: sculpted ceramic fairing, flush
    recessed hatch, gleaming old-gold door frame, and recessed status slit.
    """
    lx, ly, lz = loc
    sx, sy, sz = size
    out = _outward(loc, face)
    bev = min(0.04, min(sx, sy, sz) * 0.10) if detail >= 2 else 0.0
    objs = []

    blk = kit.chamfer_block(parts, name + '.block', kit.ROLE_HULL, loc, size,
                            hull_mat, chamfer=min(sx, sy, sz) * 0.16,
                            bevel=bev)
    if blk:
        objs.append(blk)

    if detail >= 1:
        hatch = sf.TRANSFER_HATCH
        hw_d, hh_d, rec = hatch[0] * 0.5, hatch[1] * 0.5, hatch[2]
        if face == 'x':
            fx = lx + out * (sx * 0.5 - rec * 0.5 + 0.012)
            hloc = (fx, ly, lz)
            hsize = (rec, hatch[1], hatch[0])
            frame_c = (lx + out * (sx * 0.5 + 0.008), ly, lz)
            fu, fv = hw_d + 0.032, hh_d + 0.032
        else:
            fz = lz + out * (sz * 0.5 - rec * 0.5 + 0.012)
            hloc = (lx, ly, fz)
            hsize = (hatch[0], hatch[1], rec)
            frame_c = (lx, ly, lz + out * (sz * 0.5 + 0.008))
            fu, fv = hw_d + 0.032, hh_d + 0.032
        ht = kit.box(parts, name + '.hatch', kit.ROLE_RECESS, hloc, hsize,
                     hull_mat, bevel=0.008 if detail >= 3 else 0.0, segments=1)
        if ht:
            objs.append(ht)

    if detail >= 2:
        objs.extend(_face_frame(parts, name + '.frame', hull_mat, frame_c,
                                fu, fv, face, thick=0.022))
        slit = sf.STATUS_SLIT
        drop = min(hh_d + 0.12, sy * 0.5 - slit[1] * 0.5 - 0.02)
        if face == 'x':
            sloc = (lx + out * (sx * 0.5 - 0.015), ly - drop, lz)
            ssize = (slit[2], slit[1], slit[0])
        else:
            sloc = (lx, ly - drop, lz + out * (sz * 0.5 - 0.015))
            ssize = (slit[0], slit[1], slit[2])
        sl = kit.box(glow, name + '.slit', kit.ROLE_RECESS, sloc, ssize,
                     glow_mat)
        if sl:
            objs.append(_glow_tag(sl))
    return objs


# ===========================================================================
# 4.  OBSERVATION ROTUNDA — sleek ceremonial cupola & colonnade gallery
# ===========================================================================
def observation_rotunda(parts, glow, name, hull_mat, glow_mat, loc, radius,
                        height, detail=3, tail_len=0.0):
    """Ceremonial observation cupola: terraced ceramic plinth, recessed
    colonnade gallery with old-gold mullions & turquoise panes, sculpted
    gold cornice rings, smooth lacquered ceramic dome, and optional aft
    streamlined fairing tail.
    """
    lx, ly, lz = loc
    verts = _cyl_v(detail, 24, 16, 12)
    objs = []

    # Stepped ceramic plinth deeply buried into the dorsal carapace
    plinth_h = max(0.18, height * 0.36)
    plinth = kit.cyl(parts, name + '.plinth', kit.ROLE_HULL,
                     (lx, ly + plinth_h * 0.5 - 0.14, lz),
                     radius * 1.12, plinth_h + 0.10, hull_mat, vertices=verts)
    if plinth:
        objs.append(plinth)

    # Recessed dark gallery core drum
    drum = kit.cyl(parts, name + '.drum', kit.ROLE_RECESS,
                   (lx, ly + height * 0.5 - 0.10, lz),
                   radius * 0.90, height, hull_mat, vertices=verts)
    if drum:
        objs.append(drum)

    # Smooth lacquered ceramic dome cap (overhangs gallery as a sleek eaves hood)
    dome_y = ly + height - 0.12
    cap = kit.sphere(parts, name + '.cap', kit.ROLE_HULL,
                     (lx, dome_y, lz),
                     (radius * 1.04, max(radius * 0.42, height * 0.48), radius * 1.04),
                     hull_mat, segments=20 if detail >= 3 else 14)
    if cap:
        objs.append(cap)

    # Optional streamlined teardrop fairing flowing aft into the dorsal spine
    if tail_len > 0.1 and detail >= 1:
        bm = bmesh.new()
        n_s = 5
        rings = []
        for si in range(n_s):
            t = si / float(n_s - 1)
            z = lz + t * tail_len
            rw = radius * 0.85 * ((1.0 - t) ** 0.85)
            rh = max(0.08, height * 0.88 * ((1.0 - t) ** 0.95))
            if rw < 0.06:
                rw = 0.06
            pts = sf.carapace_ring(rw, rh, ly + rh * 0.35 - 0.16, n_ring=12,
                                   px=0.82, bx=1.0)
            rings.append([bm.verts.new(_bl(lx + px, py, z)) for (px, py) in pts])
        for ri in range(len(rings) - 1):
            r0, r1 = rings[ri], rings[ri + 1]
            for k in range(12):
                kn = (k + 1) % 12
                bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
        tail = _bm_finish(bm, name + '.tail', kit.ROLE_HULL, hull_mat, parts)
        if tail:
            objs.append(tail)

    if detail >= 2:
        # Gleaming old-gold base ring & upper eaves cornice ring
        m_seg = 24 if detail >= 3 else 16
        r_base = _torus_mesh(parts, name + '.ring.base', kit.ROLE_ACCENT,
                             (lx, ly + plinth_h * 0.55 - 0.08, lz),
                             radius * 1.06, max(0.022, radius * 0.036),
                             hull_mat, major_seg=m_seg, minor_seg=8)
        r_top = _torus_mesh(parts, name + '.ring.top', kit.ROLE_ACCENT,
                            (lx, dome_y - 0.02, lz),
                            radius * 1.02, max(0.020, radius * 0.032),
                            hull_mat, major_seg=m_seg, minor_seg=8)
        objs.extend([o for o in (r_base, r_top) if o])

    if detail >= 1:
        circ = 2.0 * math.pi * radius
        n = max(6, int(circ / sf.PORT_SPACING))
        if detail == 1:
            n = 6
        elif detail == 2:
            n = max(6, (n * 2) // 3)
        band_y = ly + height * 0.56 - 0.08
        pane_h = min(sf.PORT_LIGHT[1], height * 0.42)
        # Exposed recessed turquoise panes sitting cleanly on the dark drum wall
        # (inside the outer overhang of cap & gold cornice rings!)
        r_pane = radius * 0.91
        for i in range(n):
            ang = 2.0 * math.pi * i / float(n)
            dx, dz = math.cos(ang), math.sin(ang)
            a = (lx + dx * (r_pane - 0.06), band_y, lz + dz * (r_pane - 0.06))
            b = (lx + dx * (r_pane + 0.015), band_y, lz + dz * (r_pane + 0.015))
            pane = kit.strut(glow, '%s.pane.%02d' % (name, i),
                             kit.ROLE_RECESS, a, b, glow_mat,
                             max(0.042, pane_h * 0.45), vertices=8)
            if pane:
                objs.append(_glow_tag(pane))
            # Sculpted vertical old-gold colonnade mullions between panes
            if detail >= 2:
                mang = ang + math.pi / float(n)
                mx = lx + math.cos(mang) * (radius * 0.98)
                mz = lz + math.sin(mang) * (radius * 0.98)
                mul = kit.strut(parts, '%s.mull.%02d' % (name, i),
                                kit.ROLE_ACCENT,
                                (mx, ly + plinth_h * 0.4 - 0.06, mz),
                                (mx, dome_y + 0.02, mz),
                                hull_mat, max(0.018, radius * 0.026), vertices=6)
                if mul:
                    objs.append(mul)
    return objs


# ===========================================================================
# 5.  VENTRAL PYLON — sculpted swept airfoil blade (fleet outline-breaker)
# ===========================================================================
def ventral_pylon(parts, glow, name, hull_mat, glow_mat, root, tip, chord,
                  thick, detail=3, glow_edge=True):
    """THE OUTLINE-BREAKER: a sleek swept airfoil/diamond-section ventral fin.

    Built directly in bmesh with a sharp leading edge, smooth thick spine,
    and fine tapered trailing edge — zero flat boxy slab sections.
    """
    rx, ry, rz = root
    tx, ty, tz = tip
    ct = chord * 0.38
    hw_root = max(thick, 0.08) * 0.5
    hw_tip = max(0.036, hw_root * 0.48)

    le_r, te_r = rz - chord * 0.5, rz + chord * 0.5
    le_t, te_t = tz - ct * 0.5, tz + ct * 0.5

    n_span = 5 if detail >= 3 else (4 if detail == 2 else 3)
    bm = bmesh.new()
    rings = []
    for i in range(n_span):
        t = i / float(n_span - 1)
        # Smooth organic sweep curve
        ts = t ** 1.15
        cx = rx + (tx - rx) * t
        cy = ry + (ty - ry) * t
        z_le = le_r + (le_t - le_r) * ts
        z_te = te_r + (te_t - te_r) * (t ** 0.92)
        c_loc = max(0.10, z_te - z_le)
        hw = hw_root + (hw_tip - hw_root) * t
        # 6-point sleek airfoil diamond section along Z at height cy
        z_f1 = z_le + c_loc * 0.24
        z_a1 = z_le + c_loc * 0.68
        pts = [
            (cx,             cy, z_le),
            (cx + hw * 0.88, cy, z_f1),
            (cx + hw * 0.72, cy, z_a1),
            (cx,             cy, z_te),
            (cx - hw * 0.72, cy, z_a1),
            (cx - hw * 0.88, cy, z_f1),
        ]
        rings.append([bm.verts.new(_bl(*p)) for p in pts])

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for k in range(6):
            kn = (k + 1) % 6
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])

    objs = []
    blade = _bm_finish(bm, name + '.blade', kit.ROLE_HULL, hull_mat, parts)
    if blade:
        objs.append(blade)

    if detail >= 1:
        # Gleaming sculpted old-gold leading-edge spine trim
        le_pts = []
        n_g = 5 if detail >= 2 else 2
        for i in range(n_g):
            t = i / float(n_g - 1)
            ts = t ** 1.15
            cx = rx + (tx - rx) * t
            cy = ry + (ty - ry) * t
            z_le = le_r + (le_t - le_r) * ts + 0.025
            le_pts.append((cx, cy, z_le))
        for i in range(len(le_pts) - 1):
            seg = kit.strut(parts, '%s.edge.%d' % (name, i), kit.ROLE_ACCENT,
                            le_pts[i], le_pts[i + 1], hull_mat,
                            max(0.020, hw_root * 0.34), vertices=8)
            if seg:
                objs.append(seg)

    if detail >= 2 and glow_edge:
        # Thin recessed cold-turquoise tip marker buried into the inboard face
        inb = -1.0 if tx >= 0.0 else 1.0
        gx = tx + inb * (hw_tip * 0.75)
        glen = max(0.10, ct * 0.42)
        gl = kit.strut(glow, name + '.tipglow', kit.ROLE_RECESS,
                       (gx, ty + 0.06, tz - glen * 0.4),
                       (gx, ty + 0.06 + abs(ry - ty) * 0.22, tz + glen * 0.3),
                       glow_mat, 0.020, vertices=6)
        if gl:
            objs.append(_glow_tag(gl))
    return objs


# ===========================================================================
# 5b. DORSAL / PROW KEEL FIN — swept curved centreline fin (concept art!)
# ===========================================================================
def dorsal_fin(parts, name, mat, root_z, root_y, tip_z, tip_y,
               chord, thick=0.14, detail=3, role=None, gold_edge=True):
    """Swept curved centreline airfoil fin (dorsal tail crest or ventral prow keel).

    Reproduces the iconic swept aft dorsal fin and dramatic ventral serpent-chin
    prow keel blade from docs/FactionExamples/05-gilded-chain-ship.png.
    ``root_y`` must sit >= 0.14 inside the hull for clean single-body fusion.
    """
    if detail < 1:
        return []
    if role is None:
        role = kit.ROLE_HULL
    ct = chord * 0.26
    hw_root = max(thick, 0.08) * 0.5
    hw_tip = max(0.028, hw_root * 0.36)
    le_r, te_r = root_z - chord * 0.5, root_z + chord * 0.5
    le_t, te_t = tip_z - ct * 0.5, tip_z + ct * 0.5

    n_span = 6 if detail >= 3 else (4 if detail == 2 else 3)
    bm = bmesh.new()
    rings = []
    for i in range(n_span):
        t = i / float(n_span - 1)
        cy = root_y + (tip_y - root_y) * t
        # Graceful scimitar/shark-fin sweep curve
        z_le = le_r + (le_t - le_r) * (t ** 1.25)
        z_te = te_r + (te_t - te_r) * (t ** 0.78)
        c_loc = max(0.08, z_te - z_le)
        hw = hw_root + (hw_tip - hw_root) * (t ** 0.85)
        z_f1 = z_le + c_loc * 0.28
        z_a1 = z_le + c_loc * 0.72
        pts = [
            (0.0,        cy, z_le),
            ( hw * 0.90, cy, z_f1),
            ( hw * 0.65, cy, z_a1),
            (0.0,        cy, z_te),
            (-hw * 0.65, cy, z_a1),
            (-hw * 0.90, cy, z_f1),
        ]
        rings.append([bm.verts.new(_bl(*p)) for p in pts])

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for k in range(6):
            kn = (k + 1) % 6
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])

    objs = []
    fin = _bm_finish(bm, name + '.blade', role, mat, parts)
    if fin:
        objs.append(fin)

    if gold_edge and detail >= 2:
        pts = []
        for i in range(n_span):
            t = i / float(n_span - 1)
            cy = root_y + (tip_y - root_y) * t
            z_le = le_r + (le_t - le_r) * (t ** 1.25) + 0.02
            pts.append((0.0, cy, z_le))
        for i in range(len(pts) - 1):
            seg = kit.strut(parts, '%s.trim.%d' % (name, i), kit.ROLE_ACCENT,
                            pts[i], pts[i + 1], mat,
                            max(0.022, hw_root * 0.34), vertices=8)
            if seg:
                objs.append(seg)
    return objs


# ===========================================================================
# 6.  DRIVE FACE — Pass C HOLLOW torus-bezeled glowing turquoise nozzles
# ===========================================================================
def drive_face(parts, glow, name, hull_mat, glow_mat, loc, half_w, half_h,
               nozzles=4, depth=0.5, detail=3):
    """Sleek ceramic stern drive housing with HOLLOW torus-bezeled glowing
    cold-turquoise nozzles — 100% visible from behind, never occluded by
    solid cylinder caps.

    loc is the hull transom station; the housing buries cleanly forward into
    the stern and its hollow torus nozzle mouths extend aft to face +Z.
    """
    lx, ly, lz = loc
    n = nozzles
    if detail == 1:
        n = max(2, nozzles // 2)
    elif detail <= 0:
        n = 2
    grid = {2: (2, 1), 4: (2, 2), 6: (3, 2), 8: (4, 2)}
    if n in grid:
        cols, rows = grid[n]
    else:
        cols = int(math.ceil(math.sqrt(n)))
        rows = int(math.ceil(n / float(cols)))

    objs = []
    n_ring = 20 if detail >= 3 else (14 if detail == 2 else 10)
    # Smooth curved oval ceramic drive cowl matching the carapace stern section
    z_f = lz - depth + 0.14
    z_b = lz + 0.14
    hbm = bmesh.new()
    h_specs = (
        (z_f,                  1.02, 1.02),
        (z_b - depth * 0.18,   1.00, 1.00),
        (z_b,                  0.94, 0.94),
    )
    h_rings = []
    for pz, fx, fy in h_specs:
        pts = sf.carapace_ring(half_w * fx, half_h * fy, ly, n_ring=n_ring,
                               px=0.80, bx=1.08)
        h_rings.append([hbm.verts.new(_bl(lx + px_, py_, pz)) for (px_, py_) in pts])
    for ri in range(len(h_rings) - 1):
        r0, r1 = h_rings[ri], h_rings[ri + 1]
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            hbm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    hbm.faces.new(h_rings[0][::-1])
    hbm.faces.new(h_rings[-1])
    hous = _bm_finish(hbm, name + '.housing', kit.ROLE_HULL, hull_mat, parts)
    if hous:
        objs.append(hous)

    face_z = z_b
    # Recessed dark curved transom backing plate behind the nozzles
    if detail >= 1:
        rbm = bmesh.new()
        r0_pts = sf.carapace_ring(half_w * 0.86, half_h * 0.84, ly, n_ring=n_ring,
                                  px=0.80, bx=1.08)
        rr0 = [rbm.verts.new(_bl(lx + px_, py_, face_z - 0.08)) for (px_, py_) in r0_pts]
        rr1 = [rbm.verts.new(_bl(lx + px_, py_, face_z + 0.02)) for (px_, py_) in r0_pts]
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            rbm.faces.new((rr0[k], rr0[kn], rr1[kn], rr1[k]))
        rbm.faces.new(rr0[::-1])
        rbm.faces.new(rr1)
        back = _bm_finish(rbm, name + '.recess', kit.ROLE_RECESS, hull_mat, parts)
        if back:
            objs.append(back)

    # Countable hollow torus-bezeled nozzles bounded cleanly by oval housing
    span_x = half_w * 0.62
    span_y = half_h * 0.56
    pitch_x = (2.0 * span_x) / float(cols)
    pitch_y = (2.0 * span_y) / float(rows)
    r = max(0.072, min(pitch_x, pitch_y) * 0.36)
    bell_d = max(0.14, min(depth * 0.44, r * 1.15))
    c_verts = _cyl_v(detail, 18, 14, 10)
    t_maj = 20 if detail >= 3 else (14 if detail == 2 else 10)
    t_min = 8 if detail >= 3 else 6

    made = 0
    for row in range(rows):
        for col in range(cols):
            if made >= n:
                break
            nx = lx - span_x + pitch_x * (col + 0.5)
            ny = ly - span_y + pitch_y * (row + 0.5)

            # 1. Outer ceramic shroud bell (buried forward into housing)
            bell_len = bell_d + 0.12
            bell_z = face_z + bell_d * 0.5 - 0.06
            bell = kit.cyl(parts, '%s.bell.%d' % (name, made), kit.ROLE_HULL,
                           (nx, ny, bell_z), r * 1.02, bell_len,
                           hull_mat, rotation=sf.CYL_ALONG_Z, vertices=c_verts)
            if bell:
                objs.append(bell)

            # 2. Recessed dark inner throat (stops well short of the open mouth!)
            mouth_z = face_z + bell_d
            throat_d = bell_d * 0.72 + 0.10
            throat_z = face_z + bell_d * 0.36 - 0.05
            th = kit.cyl(parts, '%s.throat.%d' % (name, made), kit.ROLE_RECESS,
                         (nx, ny, throat_z), r * 0.84, throat_d,
                         hull_mat, rotation=sf.CYL_ALONG_Z, vertices=c_verts)
            if th:
                objs.append(th)

            # 3. HOLLOW sculpted old-gold torus nozzle lip framing the exhaust mouth
            lip_minor = max(0.022, r * 0.18)
            lip = _torus_mesh(parts, '%s.lip.%d' % (name, made),
                              kit.ROLE_ACCENT,
                              (nx, ny, mouth_z + lip_minor * 0.25),
                              r * 0.90, lip_minor, hull_mat,
                              rotation=sf.CYL_ALONG_Z,
                              major_seg=t_maj, minor_seg=t_min)
            if lip:
                objs.append(lip)

            # 4. EXPOSED glowing cold-turquoise thruster core inside the hollow torus
            core_d = max(0.065, bell_d * 0.28)
            core_z = mouth_z + 0.012
            disc = kit.cyl(glow, '%s.disc.%d' % (name, made), kit.ROLE_RECESS,
                           (nx, ny, core_z), r * 0.72, core_d, glow_mat,
                           rotation=sf.CYL_ALONG_Z,
                           vertices=max(8, c_verts - 4))
            if disc:
                objs.append(_glow_tag(disc))

            made += 1

    if detail >= 2:
        # Smooth curved oval old-gold stern cornice ring conforming to housing
        rim_bm = bmesh.new()
        rim_w = max(0.032, min(half_w, half_h) * 0.085)
        o0_pts = sf.carapace_ring(half_w * 0.96, half_h * 0.95, ly, n_ring=n_ring, px=0.80, bx=1.08)
        i0_pts = sf.carapace_ring(half_w * 0.85, half_h * 0.83, ly, n_ring=n_ring, px=0.80, bx=1.08)
        ro0 = [rim_bm.verts.new(_bl(lx + px_, py_, face_z - rim_w)) for (px_, py_) in o0_pts]
        ro1 = [rim_bm.verts.new(_bl(lx + px_, py_, face_z + rim_w * 0.8)) for (px_, py_) in o0_pts]
        ri0 = [rim_bm.verts.new(_bl(lx + px_, py_, face_z - rim_w)) for (px_, py_) in i0_pts]
        ri1 = [rim_bm.verts.new(_bl(lx + px_, py_, face_z + rim_w * 0.8)) for (px_, py_) in i0_pts]
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            rim_bm.faces.new((ro0[k], ro0[kn], ro1[kn], ro1[k]))
            rim_bm.faces.new((ri0[kn], ri0[k], ri1[k], ri1[kn]))
            rim_bm.faces.new((ro1[k], ro1[kn], ri1[kn], ri1[k]))
            rim_bm.faces.new((ri0[k], ri0[kn], ro0[kn], ro0[k]))
        rim = _bm_finish(rim_bm, name + '.ring', kit.ROLE_ACCENT, hull_mat, parts)
        if rim:
            objs.append(rim)
    return objs


# ===========================================================================
# 7.  RADIATOR VANE — sleek swept airfoil stabilizer / thermal blade
# ===========================================================================
def radiator_vane(parts, name, mat, loc, span, chord, thick=0.06, sweep=0.25,
                  detail=3, side=1.0):
    """Slept, clean airfoil stabilizer/radiator wing blade with gold leading edge.

    Built in bmesh as a smooth tapered swept wing (no blocky rectangular box)
    matching the sleek swept aft stabilizer wings in 05-gilded-chain-ship.png.
    Inboard 0.14 of span buries cleanly inside the hull flank.
    """
    lx, ly, lz = loc
    th_root = max(thick, 0.075)
    th_tip = max(0.036, th_root * 0.45)
    tip_frac = max(0.28, 1.0 - sweep)
    sweep_aft = chord * sweep * 0.65

    x_in = lx - side * 0.14
    x_out = lx + side * max(0.10, span - 0.10)
    n_s = 4 if detail >= 2 else 2

    bm = bmesh.new()
    rings = []
    for i in range(n_s):
        t = i / float(n_s - 1)
        x = x_in + (x_out - x_in) * t
        c_loc = chord * (1.0 + (tip_frac - 1.0) * t)
        z_le = (lz - chord * 0.5) + sweep_aft * (t ** 1.15)
        z_te = z_le + c_loc
        hh = (th_root + (th_tip - th_root) * t) * 0.5
        z_f1 = z_le + c_loc * 0.25
        z_a1 = z_le + c_loc * 0.70
        # 6-point sleek airfoil profile along Z at beam station x
        pts = [
            (x, ly,             z_le),
            (x, ly + hh * 0.90, z_f1),
            (x, ly + hh * 0.65, z_a1),
            (x, ly,             z_te),
            (x, ly - hh * 0.65, z_a1),
            (x, ly - hh * 0.90, z_f1),
        ]
        rings.append([bm.verts.new(_bl(*p)) for p in pts])

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for k in range(6):
            kn = (k + 1) % 6
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])

    objs = []
    vane = _bm_finish(bm, name + '.vane', kit.ROLE_HULL, mat, parts)
    if vane:
        objs.append(vane)

    if detail >= 2:
        # Gleaming old-gold leading edge along the swept blade
        le0 = (lx - side * 0.08, ly, lz - chord * 0.5 + 0.02)
        le1 = (x_out - side * 0.02, ly, lz - chord * 0.5 + sweep_aft + 0.02)
        e = kit.strut(parts, name + '.edge', kit.ROLE_ACCENT,
                      le0, le1, mat, max(0.018, th_root * 0.26), vertices=8)
        if e:
            objs.append(e)
    return objs


# ===========================================================================
# 8.  MAST CLUSTER — ornate ceremonial old-gold & ceramic dorsal spire crown
# ===========================================================================
def mast_cluster(parts, glow, name, hull_mat, glow_mat, loc, height, count=3,
                 detail=3):
    """Architectural ceremonial gold & black-ceramic dorsal sensor spire cluster.

    Matches the ornate dorsal golden spire crowns in 05-gilded-chain-ship.png:
    a low beveled ceramic & gold plinth buried into the dorsal carapace,
    carrying tiered slender vertical spires with fine gold ring accents and
    pinpoint turquoise tips.
    """
    lx, ly, lz = loc
    if detail >= 2:
        n = count
    elif detail == 1:
        n = max(1, count // 2)
    else:
        n = 1
    objs = []

    # Low beveled architectural plinth buried 0.14 into the dorsal carapace
    pw = max(0.22, min(0.65, height * 0.36))
    pl = max(0.32, min(1.20, height * 0.65))
    ph = max(0.14, min(0.32, height * 0.26))
    plinth = kit.box(parts, name + '.plinth', kit.ROLE_HULL,
                     (lx, ly + ph * 0.35 - 0.10, lz),
                     (pw, ph + 0.14, pl), hull_mat,
                     bevel=min(0.025, pw * 0.12) if detail >= 2 else 0.0,
                     segments=2 if detail >= 3 else 1)
    if plinth:
        objs.append(plinth)

    if detail >= 2:
        # Gold cornice rail crowning the plinth
        rail = kit.box(parts, name + '.crown', kit.ROLE_ACCENT,
                       (lx, ly + ph * 0.72 - 0.04, lz),
                       (pw * 1.06, max(0.045, ph * 0.22), pl * 1.04),
                       hull_mat, bevel=0.010, segments=1)
        if rail:
            objs.append(rail)

    r_main = max(0.036, min(0.06, height * 0.045))
    for i in range(n):
        if n == 1:
            ox, oz, hf = 0.0, 0.0, 1.0
        else:
            # Ordered ceremonial arrangement along Z with subtle lateral stagger
            frac = i / float(n - 1) - 0.5
            oz = frac * (pl * 0.66)
            ox = (0.0 if i == n // 2 else ((1.0 if i % 2 == 0 else -1.0) * pw * 0.24))
            # Tallest spire in center, flanking spires gracefully stepped down
            hf = 1.0 - abs(frac) * 0.65
        h_i = max(0.16, height * hf)
        r_i = r_main if hf > 0.85 else max(0.032, r_main * 0.80)
        base = (lx + ox, ly - 0.10, lz + oz)
        top = (lx + ox, ly + h_i, lz + oz)
        sp_role = kit.ROLE_ACCENT if (i == n // 2 or detail >= 3) else kit.ROLE_HULL
        sp = kit.strut(parts, '%s.spire.%d' % (name, i), sp_role,
                       base, top, hull_mat, r_i, vertices=8 if detail >= 3 else 6)
        if sp:
            objs.append(sp)
        # Delicate horizontal collar ring midway up the primary spire
        if detail >= 3 and hf > 0.85 and h_i >= 0.35:
            col = _torus_mesh(parts, '%s.ring.%d' % (name, i), kit.ROLE_ACCENT,
                              (lx + ox, ly + h_i * 0.55, lz + oz),
                              r_i * 1.85, max(0.014, r_i * 0.38), hull_mat,
                              major_seg=12, minor_seg=6)
            if col:
                objs.append(col)
        if detail >= 1:
            tip = kit.sphere(glow, '%s.tip.%d' % (name, i), kit.ROLE_RECESS,
                             top, (0.036, 0.052, 0.036), glow_mat, segments=8)
            if tip:
                objs.append(_glow_tag(tip))
    return objs


# ===========================================================================
# 9.  MARKER RUN — beveled navigation markers at absolute pitch
# ===========================================================================
def marker_run(parts, glow, name, hull_mat, glow_mat, z0, z1, y, surf,
               side=1.0, spacing=None, detail=3):
    """Navigation markers at ABSOLUTE surface.LAMP_SPACING pitch on a flank."""
    if spacing is None:
        spacing = sf.LAMP_SPACING
    if detail <= 0:
        return []
    step = spacing if detail >= 2 else spacing * 2.0
    lamp = sf.MARKER_LAMP
    hbm = bmesh.new()
    gbm = bmesh.new()
    n = int((z1 - z0) / step)
    for i in range(n + 1):
        z = z0 + step * i
        s = surf(z)
        if s <= 0.0:
            continue
        hx = side * (s - 0.02)
        px = side * (s + 0.06 - 0.015 - lamp[2] * 0.5)
        for bm_t, loc_t, sz_t in ((hbm, (hx, y, z), (0.16, 0.14, 0.18)),
                                  (gbm, (px, y, z), (lamp[2], lamp[1], lamp[0]))):
            cx, cy, cz = loc_t
            dx, dy, dz = sz_t[0] * 0.5, sz_t[1] * 0.5, sz_t[2] * 0.5
            v = [
                bm_t.verts.new(_bl(cx - dx, cy - dy, cz - dz)),
                bm_t.verts.new(_bl(cx + dx, cy - dy, cz - dz)),
                bm_t.verts.new(_bl(cx + dx, cy + dy, cz - dz)),
                bm_t.verts.new(_bl(cx - dx, cy + dy, cz - dz)),
                bm_t.verts.new(_bl(cx - dx, cy - dy, cz + dz)),
                bm_t.verts.new(_bl(cx + dx, cy - dy, cz + dz)),
                bm_t.verts.new(_bl(cx + dx, cy + dy, cz + dz)),
                bm_t.verts.new(_bl(cx - dx, cy + dy, cz + dz)),
            ]
            bm_t.faces.new((v[0], v[3], v[2], v[1]))
            bm_t.faces.new((v[4], v[5], v[6], v[7]))
            bm_t.faces.new((v[0], v[1], v[5], v[4]))
            bm_t.faces.new((v[2], v[3], v[7], v[6]))
            bm_t.faces.new((v[0], v[4], v[7], v[3]))
            bm_t.faces.new((v[1], v[2], v[6], v[5]))
    objs = []
    h_obj = _bm_finish(hbm, name + '.housings', kit.ROLE_HULL, hull_mat, parts)
    g_obj = _bm_finish(gbm, name + '.lamps', 'glow', glow_mat, glow)
    if h_obj:
        objs.append(h_obj)
    if g_obj:
        objs.append(g_obj)
    return objs


# ===========================================================================
# 10. VAULT BODY — sleek curved ceremonial sealed vault pod (freighter!)
# ===========================================================================
def vault_body(parts, name, mat, loc, size, detail=3):
    """One sculpted curved sealed vault/gallery sarcophagus for the freighter.

    Smooth 16-segment super-ellipse curved hull with tapered rounded ends
    and gleaming old-gold circumferential collar bands.
    """
    lx, ly, lz = loc
    sx, sy, sz = size
    hw, hh, hl = sx * 0.5, sy * 0.5, sz * 0.5
    n_ring = 16 if detail >= 3 else (12 if detail == 2 else 8)
    objs = []

    # Tapered 5-station smooth curved vault body
    st_specs = (
        (-hl,        0.72, 0.72),
        (-hl * 0.78, 0.96, 0.96),
        ( 0.0,       1.00, 1.00),
        ( hl * 0.78, 0.96, 0.96),
        ( hl,        0.72, 0.72),
    )
    bm = bmesh.new()
    rings = []
    for dz, fx, fy in st_specs:
        pts = sf.carapace_ring(hw * fx, hh * fy, ly, n_ring=n_ring,
                               px=0.82, bx=0.95)
        rings.append([bm.verts.new(_bl(lx + px, py, lz + dz)) for (px, py) in pts])
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    body = _bm_finish(bm, name + '.body', kit.ROLE_HULL, mat, parts)
    if body:
        objs.append(body)

    # Gleaming old-gold circumferential vault collar rings
    if detail >= 2:
        band_z = (-hl * 0.65, 0.0, hl * 0.65) if detail >= 3 else (-hl * 0.62, hl * 0.62)
        bw = max(0.08, min(0.24, sz * 0.045))
        for bi, dz in enumerate(band_z):
            f_s = 1.0 if abs(dz) < 1e-3 else 0.98
            rbm = bmesh.new()
            o0, o1, i0, i1 = [], [], [], []
            for k in range(n_ring):
                ang = math.pi * 0.5 - 2.0 * math.pi * k / float(n_ring)
                ox, oy = sf.carapace_point(hw * f_s + 0.05, hh * f_s + 0.05, ly, ang, px=0.82, bx=0.95)
                ix, iy = sf.carapace_point(hw * f_s * 0.85, hh * f_s * 0.85, ly, ang, px=0.82, bx=0.95)
                o0.append(rbm.verts.new(_bl(lx + ox, oy, lz + dz - bw * 0.5)))
                o1.append(rbm.verts.new(_bl(lx + ox, oy, lz + dz + bw * 0.5)))
                i0.append(rbm.verts.new(_bl(lx + ix, iy, lz + dz - bw * 0.5)))
                i1.append(rbm.verts.new(_bl(lx + ix, iy, lz + dz + bw * 0.5)))
            for k in range(n_ring):
                kn = (k + 1) % n_ring
                rbm.faces.new((o0[k], o0[kn], o1[kn], o1[k]))
                rbm.faces.new((i0[kn], i0[k], i1[k], i1[kn]))
                rbm.faces.new((i0[k], i0[kn], o0[kn], o0[k]))
                rbm.faces.new((o1[k], o1[kn], i1[kn], i1[k]))
            band = _bm_finish(rbm, '%s.band.%d' % (name, bi), kit.ROLE_ACCENT, mat, parts)
            if band:
                objs.append(band)
    return objs


# ===========================================================================
# 11. DOCKED LEAF — miniature smooth-carapace Chain leaf craft
# ===========================================================================
def docked_leaf(parts, glow, name, hull_mat, glow_mat, loc, length, detail=3):
    """A miniature smooth curved Chain leaf craft for a frigate/freighter berth."""
    lx, ly, lz = loc
    hw = length * 0.16
    hh = length * 0.062
    n_ring = 14 if detail >= 3 else (10 if detail == 2 else 8)
    st = [
        (lz - length * 0.50, hw * 0.06, hh * 0.08, ly),
        (lz - length * 0.25, hw * 0.78, hh * 0.82, ly),
        (lz + length * 0.05, hw * 1.00, hh * 1.00, ly),
        (lz + length * 0.32, hw * 0.85, hh * 0.88, ly),
        (lz + length * 0.50, hw * 0.34, hh * 0.48, ly),
    ]
    bm = bmesh.new()
    rings = []
    for (z, rw, rh, yo) in st:
        pts = sf.carapace_ring(rw, rh, yo, n_ring=n_ring, px=0.82, bx=1.08)
        rings.append([bm.verts.new(_bl(lx + px, py, z)) for (px, py) in pts])
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])

    objs = []
    body = _bm_finish(bm, name + '.body', kit.ROLE_HULL, hull_mat, parts)
    if body:
        objs.append(body)

    if detail >= 2:
        # Subtle ivory bow cap on the miniature craft
        cbm = bmesh.new()
        c_rings = []
        for (z, rw, rh, yo) in st[:2]:
            pts = sf.carapace_ring(rw + 0.015, rh + 0.015, yo, n_ring=n_ring, px=0.82, bx=1.08)
            c_rings.append([cbm.verts.new(_bl(lx + px, py, z)) for (px, py) in pts])
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            cbm.faces.new((c_rings[0][k], c_rings[0][kn], c_rings[1][kn], c_rings[1][k]))
        cbm.faces.new(c_rings[0][::-1])
        cbm.faces.new(c_rings[1])
        cap = _bm_finish(cbm, name + '.nose', kit.ROLE_ARMOUR, hull_mat, parts)
        if cap:
            objs.append(cap)

    if detail >= 1:
        # Exposed glowing turquoise stern thruster core
        disc = kit.cyl(glow, name + '.drive', kit.ROLE_RECESS,
                       (lx, ly, lz + length * 0.505),
                       max(0.045, hw * 0.24), 0.055, glow_mat,
                       rotation=sf.CYL_ALONG_Z, vertices=10)
        if disc:
            objs.append(_glow_tag(disc))

    if detail >= 2:
        for s in (-1, 1):
            px = lx + s * hw * 0.48
            half_h = hh * 0.45
            ov = min(0.06, hh * 0.5)
            py = kit.box(parts, '%s.pylon.%s' % (name, 'p' if s > 0 else 's'),
                         kit.ROLE_HULL,
                         (px, ly - hh - half_h + ov, lz + length * 0.10),
                         (max(0.07, hw * 0.16), half_h * 2.0, length * 0.14),
                         hull_mat, bevel=0.010, segments=1)
            if py:
                objs.append(py)
    return objs
