"""Assembly Ace - DIVERGENT SURVEYOR (Pass C).

Bible 4.8 ace: "A high-speed lineage with duplicated drive modules and
slightly mismatched recursive fins — the same design copied, corrected,
and copied again." Family: SURVEY HEAD + CAN SPINE + REPORT DISH.

BODY PLAN (bow -Z, stern +Z; absolute figures derived once from l):
    booms      THREE survey booms of unequal length, tips at l*-0.52
    head can   ln.bus_can r 0.50, z l*-0.30 .. l*-0.12; nose + lateral optics
    spine      ln.spine_bar r 0.20 head centre .. housing
    can 1      r 0.50, z l*-0.08 .. l*0.08; beveled instrument petals
    can 2      r 0.50, z l*0.10 .. l*0.24, carrying DUPLICATED DRIVE PODS
               (sculpted nacelles with hollow glowing teal auxiliary nozzles)
               and TWO MISMATCHED RECURSIVE FINS (beveled dorsal larger,
               ventral drifted smaller copy — the class's deliberate asymmetry)
    stern      hw.stern_cluster: beveled housing l*0.23 .. l*0.36, TWO hollow
               nozzles, sleek smooth report dish R = l*0.21 at l*0.50
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import lineage as ln
from . import hardware as hw


_CAN_R = 0.50
_SPINE_R = 0.20


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Assembly divergent surveyor (ace class). Envelope l = 7.2."""
    _ = (b, h)
    head_z0 = l * -0.30
    head_z1 = l * -0.12
    head_c = (0.0, 0.0, (head_z0 + head_z1) * 0.5)
    c1_z0, c1_z1 = l * -0.08, l * 0.08
    c2_z0, c2_z1 = l * 0.10, l * 0.24
    c1_c = (0.0, 0.0, (c1_z0 + c1_z1) * 0.5)
    c2_c = (0.0, 0.0, (c2_z0 + c2_z1) * 0.5)
    hous_z0 = c2_z1 - 0.10
    hous_z1 = l * 0.36
    z_rim = l * 0.50
    dish_r = l * 0.21
    top = ln.top_facet(sf.CAN_SIDES)
    bot = ln.bottom_facet(sf.CAN_SIDES)
    stb = ln.side_facet(sf.CAN_SIDES, True)
    prt = ln.side_facet(sf.CAN_SIDES, False)

    # ── Primary masses ───────────────────────────────────────────────────
    ln.spine_bar(parts, 'ace', hull_mat, head_c[2], hous_z1 - 0.20,
                 _SPINE_R, detail=detail)
    head, head_sides = ln.bus_can(parts, 'ace.head', hull_mat, head_c, _CAN_R,
                                  head_z1 - head_z0, detail=detail, seed=201,
                                  rows=2, sides=sf.CAN_SIDES,
                                  skip=(top, stb, prt))
    c1, c1_sides = ln.bus_can(parts, 'ace.can1', hull_mat, c1_c, _CAN_R,
                              c1_z1 - c1_z0, detail=detail, seed=202, rows=2,
                              sides=sf.CAN_SIDES, skip=(top,))
    c2, c2_sides = ln.bus_can(parts, 'ace.can2', hull_mat, c2_c, _CAN_R,
                              c2_z1 - c2_z0, detail=detail, seed=203, rows=2,
                              skip=(top, bot), sides=sf.CAN_SIDES)
    hw.stern_cluster(parts, glow, 'ace.stern', hull_mat, glow_mat,
                     hous_z0, hous_z1, 0.38, 0.32, 2, dish_r, z_rim,
                     detail=detail, seed=204, gores=10)
    hw.teal_optic(parts, glow, 'ace.eye', hull_mat, glow_mat,
                  (0.0, 0.04, head_z0 + 0.02), radius=0.28, facing='nose',
                  detail=detail)
    hw.boom_set(parts, glow, 'ace.boom', hull_mat, glow_mat, head_c, _CAN_R,
                head_z0, (l * 0.22, l * 0.16, l * 0.11), detail=detail,
                seed=205)

    # ── Mismatched beveled recursive fins on can 2 (outline; detail 0+) ──
    apo2 = ln.apothem(_CAN_R, c2_sides)
    fin_d = (0.12, 0.96, 1.12)
    fin_v = (0.11, 0.74, 0.82)
    bury = 0.14
    hw.instrument_petal(parts, 'ace.fin.dorsal', hull_mat,
                        (0.0, apo2 - bury + fin_d[2] * 0.5, c2_c[2] + 0.04),
                        facing='up', size=fin_d, detail=max(detail, 1))
    hw.instrument_petal(parts, 'ace.fin.ventral', hull_mat,
                        (0.0, -(apo2 - bury + fin_v[2] * 0.5), c2_c[2] + 0.12),
                        facing='down', size=fin_v, detail=max(detail, 1))
    if detail < 1:
        return

    # ── Duplicated flank drive pods with hollow auxiliary teal nozzles ───
    verts = 18 if detail >= 3 else (14 if detail == 2 else 10)
    for tag, sx in (('stbd', 1.0), ('port', -1.0)):
        px = sx * (apo2 - 0.08 + 0.22)
        pz = c2_c[2] + 0.08
        # Chamfered cylindrical nacelle body + intake nose cap + mid bands
        kit.cyl(parts, 'ace.pod.' + tag, kit.ROLE_HULL,
                (px, 0.0, pz), 0.21, 1.32, hull_mat,
                rotation=sf.CYL_ALONG_Z, vertices=verts)
        if detail >= 2:
            kit.cyl(parts, 'ace.pod-cap.' + tag, kit.ROLE_ARMOUR,
                    (px, 0.0, pz - 0.64), 0.17, 0.14, hull_mat,
                    rotation=sf.CYL_ALONG_Z, vertices=verts)
            for bi, bz in enumerate((-0.26, 0.28)):
                kit.cyl(parts, 'ace.pod-ring.%s.%d' % (tag, bi),
                        kit.ROLE_RECESS, (px, 0.0, pz + bz), 0.24, 0.10,
                        hull_mat, rotation=sf.CYL_ALONG_Z, vertices=verts)
            # Strut fairing anchoring the flank pod solidly to can 2
            kit.box(parts, 'ace.pod-pylon.' + tag, kit.ROLE_RECESS,
                    (sx * (apo2 + 0.02), 0.0, pz - 0.06),
                    (0.24, 0.18, 0.88), hull_mat, bevel=0.016,
                    segments=2 if detail >= 3 else 1)
        # Hollow glowing teal auxiliary thruster nozzle on the aft end of each pod
        hw.hollow_nozzle(parts, glow, 'ace.pod-noz.' + tag, hull_mat, glow_mat,
                         (px, 0.0, pz + 0.60), 0.16, 0.34,
                         detail=min(detail, 2), facing='stern')

    # ── Survey head crown + lateral eyes & can 1 per-can dorsal optic ────
    hw.teal_optic(parts, glow, 'ace.eye-top', hull_mat, glow_mat,
                  ln.facet_point(head_c, _CAN_R, head_sides, top, -0.08),
                  radius=0.22, facing='up', detail=detail)
    for tag, facet, face in (('stbd', stb, 'starboard'), ('port', prt, 'port')):
        hw.teal_optic(parts, glow, 'ace.eye-' + tag, hull_mat, glow_mat,
                      ln.facet_point(head_c, _CAN_R, head_sides, facet, -0.04),
                      radius=0.21, facing=face, detail=detail)
    if detail >= 2:
        hw.teal_optic(parts, glow, 'ace.can1.eye', hull_mat, glow_mat,
                      ln.facet_point(c1_c, _CAN_R, c1_sides, top, 0.0),
                      radius=0.17, facing='up', detail=min(detail, 2))
    if detail < 2:
        return

    # ── Two beveled instrument petals on can 1 (port / starboard) ────────
    apo1 = ln.apothem(_CAN_R, c1_sides)
    dist = apo1 + sf.PETAL_LEN * 0.5 - 0.16
    for tag, face, sx in (('stbd', 'starboard', 1.0), ('port', 'port', -1.0)):
        hw.instrument_petal(parts, 'ace.petal.' + tag, hull_mat,
                            (sx * dist, 0.0, c1_c[2] - 0.10), facing=face,
                            detail=detail)
