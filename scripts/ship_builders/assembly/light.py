"""Assembly Light - DAUGHTER PROBE (Pass C).

Redesign (2026-09, owner-approved concept sheet): the Assembly is ONE
ancient human survey probe copied for ten thousand generations. Every
class is SURVEY HEAD + CAN SPINE + REPORT DISH. The light class is the
daughter itself: the smallest complete copy of the lineage.

BODY PLAN (bow -Z, stern +Z; all figures absolute, derived once from l):
    booms      two forward survey booms of UNEQUAL length rooted in the
               head can, tips at l*-0.45 (the nose)
    head can   ln.bus_can r 0.60, z l*-0.28 .. l*-0.06; hero recessed teal
               optic on its nose face, lateral survey eyes on starboard/port,
               and a top optic on the crown facet
    spine      ln.spine_bar r 0.24 from the head centre to the housing
    spine can  ln.bus_can r 0.60, z l*-0.02 .. l*0.16, with three beveled
               cruciform instrument petals and a ventral fabrication socket
    stern      hw.stern_cluster: beveled housing l*0.15 .. l*0.30, stepped
               neck, dish braces, ONE hollow glowing teal nozzle firing
               through a smooth parabolic report dish R = l*0.25 at l*0.47
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from . import surface as sf
from . import lineage as ln
from . import hardware as hw


_CAN_R = 0.60
_SPINE_R = 0.24


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Assembly daughter probe (light class). Envelope l = 7.8."""
    _ = (b, h)
    head_z0 = l * -0.28
    head_z1 = l * -0.06
    head_c = (0.0, 0.0, (head_z0 + head_z1) * 0.5)
    can_z0 = l * -0.02
    can_z1 = l * 0.16
    can_c = (0.0, 0.0, (can_z0 + can_z1) * 0.5)
    hous_z0 = can_z1 - 0.10
    hous_z1 = l * 0.30
    z_rim = l * 0.47
    dish_r = l * 0.25
    top = ln.top_facet(sf.CAN_SIDES)
    stb = ln.side_facet(sf.CAN_SIDES, True)
    prt = ln.side_facet(sf.CAN_SIDES, False)

    # ── Primary masses (detail 0+) ───────────────────────────────────────
    ln.spine_bar(parts, 'light', hull_mat, head_c[2], hous_z1 - 0.20,
                 _SPINE_R, detail=detail)
    head, head_sides = ln.bus_can(parts, 'light.head', hull_mat, head_c,
                                  _CAN_R, head_z1 - head_z0, detail=detail,
                                  seed=101, rows=2, sides=sf.CAN_SIDES,
                                  skip=(top, stb, prt))
    can, can_sides = ln.bus_can(parts, 'light.can', hull_mat, can_c, _CAN_R,
                                can_z1 - can_z0, detail=detail, seed=102,
                                rows=2)
    hw.stern_cluster(parts, glow, 'light.stern', hull_mat, glow_mat,
                     hous_z0, hous_z1, 0.44, 0.38, 1, dish_r, z_rim,
                     detail=detail, seed=103, gores=10)

    # ── Survey head: hero nose optic + unequal forward booms ─────────────
    hw.teal_optic(parts, glow, 'light.eye', hull_mat, glow_mat,
                  (0.0, 0.05, head_z0 + 0.02), radius=0.34, facing='nose',
                  detail=detail)
    hw.boom_set(parts, glow, 'light.boom', hull_mat, glow_mat, head_c, _CAN_R,
                head_z0, (l * 0.17, l * 0.12), detail=detail, seed=104)
    if detail < 1:
        return

    # ── Head crown & lateral survey optics (concept elevation signature) ─
    hw.teal_optic(parts, glow, 'light.eye-top', hull_mat, glow_mat,
                  ln.facet_point(head_c, _CAN_R, head_sides, top, -0.14),
                  radius=0.24, facing='up', detail=detail)
    for tag, facet, face in (('stbd', stb, 'starboard'), ('port', prt, 'port')):
        hw.teal_optic(parts, glow, 'light.eye-' + tag, hull_mat, glow_mat,
                      ln.facet_point(head_c, _CAN_R, head_sides, facet, -0.06),
                      radius=0.25, facing=face, detail=detail)

    # ── Ventral fabrication socket on the spine can ──────────────────────
    bf = ln.bottom_facet(can_sides)
    hw.fabrication_socket(parts, glow, 'light.socket', hull_mat, glow_mat,
                          ln.facet_point(can_c, _CAN_R, can_sides, bf, 0.08),
                          radius=0.30, facing='down', detail=detail)
    if detail < 2:
        return

    # ── Beveled cruciform instrument petals on the spine can ─────────────
    apo = ln.apothem(_CAN_R, can_sides)
    bury = 0.16
    dist = apo + sf.PETAL_LEN * 0.5 - bury
    petals = [('stbd', 'starboard', (1.0, 0.0, 0.0)),
              ('port', 'port', (-1.0, 0.0, 0.0))]
    if detail >= 3:
        petals.append(('up', 'up', (0.0, 1.0, 0.0)))
    for tag, face, radial in petals:
        pc = (radial[0] * dist, radial[1] * dist, can_c[2] - 0.16)
        hw.instrument_petal(parts, 'light.petal.' + tag, hull_mat, pc,
                            facing=face, detail=detail)
