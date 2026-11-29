"""Freehold Compact — ACE, the local legend (Pass C overhaul).

Bible §4.3: "a lovingly rebuilt runabout stripped of unnecessary mass, with
hand-fitted fairings, exposed tuned manoeuvring clusters, and one personal
but non-heraldic paint treatment."

Pass C overhaul focus:
  - Completely replaces the coarse egg-sphere canopy with a sleek, raked
    single-seat racer greenhouse canopy flowing into a hand-fitted weathered-
    cream dorsal speed fairing spine.
  - Sculpted tapered nose & pinched waist showing stripped aft mass, clad
    with asymmetric hand-fitted beveled fairings (weathered cream) and ONE
    personal non-heraldic faded-blue starboard racing fairing run.
  - Long exposed open sound frame (~19% of hull length) housing 4 exposed,
    hollow-bezeled tuned maneuvering thruster clusters on outrigger pylons.
  - Compact hot-rodded drive block with swept flat radiator winglets and
    2 oversized hollow glowing amber stern main drives.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


def _ace_stations():
    """Ten-station sleek stripped runabout hull loft (nose -3.66, transom +1.18)."""
    return [
        sf.fair(-3.66, 0.38, 0.28, -0.04, k=0.26),  # streamlined nose tip
        sf.fair(-3.12, 0.68, 0.38, -0.04, k=0.28),  # nose cheek intake
        sf.fair(-2.40, 0.96, 0.48, -0.02, k=0.28),  # forward max beam
        sf.fair(-1.55, 1.06, 0.54,  0.00, k=0.28),  # cockpit shoulder
        sf.fair(-0.65, 1.00, 0.52,  0.00, k=0.28),  # dorsal fairing transition
        sf.fair( 0.05, 0.84, 0.44,  0.01, k=0.28),  # stripped pinched waist
        sf.fair( 0.65, 0.70, 0.38,  0.00, k=0.28),  # aft waist
        sf.fair( 1.18, 0.58, 0.34,  0.00, k=0.28),  # transom flange
    ]


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Freehold Compact Local Legend Ace."""
    _ = (l, b, h)
    H = kit.ROLE_HULL     # barn red original chassis
    D = kit.ROLE_ARMOUR   # weathered cream hand-fitted fairings
    A = kit.ROLE_ACCENT   # faded blue personal starboard paint treatment
    T = kit.ROLE_TRIM     # bare structural alloy / tuned frame
    segs = 2 if detail >= 3 else 1
    bev = 0.04 if detail >= 2 else 0.02

    st = _ace_stations()

    # ── 1. Sleek lofted chassis & nose cutwater (detail 0+) ──────────────────
    kit.hull_loft(parts, 'ace.hull', H, st, hull_mat)

    # Sharp chin cutwater & sleek intake splitter under the needle nose
    kit.wedge(parts, 'ace.cutwater', H,
              (0.0, -0.34, -3.12), (0.50, 0.22, 1.18),
              hull_mat, taper=(0.14, 0.36), bevel=0.022)
    if detail >= 1:
        # Compact bow splitter bar (lighter racer version of Freehold bumper)
        kit.box(parts, 'ace.nose-lip', T,
                (0.0, -0.18, -3.62), (0.64, 0.12, 0.24),
                hull_mat, bevel=0.025, segments=segs)

    # ── 2. Sleek raked racer greenhouse canopy + dorsal fairing spine (detail 0+)
    canopy_y = min(sf.top_y(st, z, 0.0) for z in (-2.20, -1.45, -0.75))
    hw.greenhouse_canopy(parts, glow, 'ace.canopy',
                         (0.0, canopy_y, -1.52),
                         width=1.04, height=0.56, length=1.78,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         rake=0.54, mullions=3,
                         roof_role=D, sill_role=H, side_glass=True)

    # Hand-fitted weathered-cream dorsal turtleback fairing behind cockpit
    # Flows smoothly down into the pinched waist (eliminates boxy step-off!)
    kit.taper_block(parts, 'ace.dorsal-fairing', D,
                    (0.0, canopy_y + 0.18, -0.12),
                    (0.84, 0.44, 1.48),
                    hull_mat, front=(1.04, 1.08), back=(0.52, 0.36),
                    bevel=bev)

    # Structural transom collar & forward fairing seam collar
    if detail >= 1:
        hw.bulkhead_collar(parts, 'ace.collar.mid', st, -0.58,
                           depth=0.18, proud=0.048, hull_mat=hull_mat,
                           detail=detail, role=T)

    # ── 3. Hand-fitted asymmetric speed fairings & personal blue stripe ──────
    if detail >= 1:
        # Weathered-cream sculpted cheek & flank fairings (asymmetric lengths:
        # hand-fitted at the local yard, not factory symmetry)
        for fname, sign, zc, zlen, fw, fh, frole in (
            ('ace.fairing.nose-port', -1.0, -2.55, 1.24, 0.22, 0.36, D),
            ('ace.fairing.nose-stbd',  1.0, -2.30, 0.96, 0.22, 0.34, D),
            ('ace.fairing.mid-port',  -1.0, -0.95, 1.38, 0.24, 0.42, D),
            ('ace.fairing.mid-stbd',   1.0, -1.10, 1.08, 0.24, 0.40, D),
            ('ace.fairing.aft-port',  -1.0,  0.32, 0.88, 0.20, 0.34, D),
        ):
            fx = sf.flank_x(st, zc, 0.0)
            kit.taper_block(parts, fname, frole,
                            (sign * (fx + 0.04), 0.0, zc),
                            (fw, fh, zlen), hull_mat,
                            front=(0.68, 0.78), back=(0.62, 0.76),
                            bevel=0.025)

        # ONE personal non-heraldic paint treatment: faded slate-blue racing
        # cowl & flank fairing run on the STARBOARD side only!
        for pi, (pz, plen, ph) in enumerate((
            (-1.68, 0.86, 0.26),
            (-0.74, 0.92, 0.24),
            ( 0.18, 0.78, 0.22),
        )):
            py = 0.20
            fx = sf.flank_x(st, pz, py)
            kit.box(parts, 'ace.personal-stripe-stbd.%02d' % pi, A,
                    (fx + 0.05, py, pz),
                    (0.18, ph, plen), hull_mat, bevel=0.024, segments=segs)

        # Sculpted ventral cooling intake scoop beneath cockpit
        kit.taper_block(parts, 'ace.ventral-scoop', D,
                        (0.0, -0.58, -1.20), (0.62, 0.24, 1.56),
                        hull_mat, front=(0.76, 0.72), back=(0.48, 0.40),
                        bevel=0.022)

    # ── 4. Nose work lights, sensors & detail trim (detail 2+) ───────────────
    if detail >= 2:
        # Recessed nose cheek cooling vents + warm corner nav lamps
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            vz = -2.85
            fx = sf.flank_x(st, vz, -0.02)
            kit.box(parts, 'ace.intake.%s' % side, kit.ROLE_RECESS,
                    (sign * (fx + 0.02), -0.02, vz),
                    (0.16, 0.22, 0.56), hull_mat, bevel=0.015, segments=1)
            mz = -2.35
            my = sf.straight_top(st, mz)
            mx = sf.flank_x(st, mz, my) + 0.04
            kit.box(parts, 'ace.nav-well.%s' % side, kit.ROLE_RECESS,
                    (sign * (mx - 0.02), my, mz), (0.12, 0.12, 0.14), hull_mat)
            nl = kit.box(glow, 'ace.navigation-light.%s' % side,
                         kit.ROLE_RECESS,
                         (sign * mx, my, mz), sf.MARKER_LAMP, glow_mat)
            hw.glow_tag(nl)

        # Low-profile whip comms aerial aft of dorsal fairing
        kit.cyl(parts, 'ace.aerial-base', T,
                (0.0, sf.top_y(st, 0.62, 0.0) + 0.04, 0.62),
                0.08, 0.16, hull_mat, vertices=10)
        kit.strut(parts, 'ace.aerial-mast', T,
                  (0.0, sf.top_y(st, 0.62, 0.0) + 0.06, 0.62),
                  (0.0, sf.top_y(st, 0.62, 0.0) + 0.44, 0.88),
                  hull_mat, radius=0.028, vertices=8)

        # Twin compact forward cannon barrels tucked cleanly under cheek fairings
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            gx = sign * 0.72
            gy = -0.20
            kit.box(parts, 'ace.gun-pod.%s' % side, H,
                    (gx, gy, -2.52), (0.20, 0.18, 0.72),
                    hull_mat, bevel=0.022, segments=segs)
            kit.cyl(parts, 'ace.gun-barrel.%s' % side, T,
                    (gx, gy, -3.08), 0.042, 0.56, hull_mat,
                    rotation=sf.CYL_ALONG_Z, vertices=10)

    # ── 5. Long exposed open sound frame + tuned maneuvering clusters ────────
    frame_z0 = 1.18
    frame_z1 = 2.58
    frame_x = 0.38
    frame_y = 0.25
    hw.sound_frame(parts, 'ace.frame',
                   z0=frame_z0, z1=frame_z1,
                   frame_x=frame_x, frame_y=frame_y, center_y=0.0,
                   spar_r=0.048, hull_mat=hull_mat, detail=detail,
                   hoops=2, asym_brace=False, tank_r=0.0)

    # Four exposed tuned maneuvering thruster clusters on outrigger pylons
    # (visibly hot-rodded hardware inside & flanking the stripped bay!)
    if detail >= 1:
        tz = (frame_z0 + frame_z1) * 0.50
        ox = frame_x + 0.26
        oy = frame_y + 0.14
        for tx, ty, ttag in (
            (-ox,  oy, 'hi-port'),
            ( ox,  oy, 'hi-stbd'),
            (-ox, -oy, 'lo-port'),
            ( ox, -oy, 'lo-stbd'),
        ):
            sx = frame_x if tx > 0 else -frame_x
            sy = frame_y if ty > 0 else -frame_y
            # Outrigger pylon strut from spar corner to thruster pod
            kit.strut(parts, 'ace.rcs-pylon.%s' % ttag, T,
                      (sx, sy, tz - 0.14), (tx, ty, tz),
                      hull_mat, radius=0.044, vertices=8)
            kit.strut(parts, 'ace.rcs-stay.%s' % ttag, T,
                      (sx, sy, tz + 0.18), (tx, ty, tz + 0.08),
                      hull_mat, radius=0.036, vertices=8)
            # Compact beveled thruster manifold + hollow glowing micro-nozzle
            kit.chamfer_block(parts, 'ace.rcs-pod.%s' % ttag, D,
                              (tx, ty, tz - 0.02), (0.24, 0.24, 0.42),
                              hull_mat, chamfer=0.06, bevel=0.015)
            hw.hollow_nozzle(parts, glow, 'ace.rcs-nozzle.%s' % ttag,
                             (tx, ty, tz + 0.16), radius=0.105, depth=0.18,
                             hull_mat=hull_mat, glow_mat=glow_mat,
                             detail=detail, casing_role=H, lip_role=T)

    # ── 6. Hot-rodded stern drive block & oversized hollow glowing drives ────
    hw.drive_block(parts, glow, 'ace.drive',
                   loc=(0.0, 0.0, 3.08),
                   half_w=0.60, half_h=0.42, length=1.00,
                   nozzles=2, hull_mat=hull_mat, glow_mat=glow_mat,
                   detail=detail,
                   rad_span=0.58, rad_len=1.02, rad_t=0.075,
                   accent_patch=False)
