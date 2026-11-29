"""Freehold Compact — LIGHT, the family runabout (Pass C overhaul).

Bible §4.3: "a compact cabin-forward craft with a broad greenhouse-like
windscreen, tool lockers, a rescue winch, and two clearly replaced hull
panels."

Concept art alignment (docs/FactionExamples/03-freehold-compact-ship.png):
  - Compact, chunky, friendly cabin-forward runabout with a broad raked
    panoramic greenhouse cockpit behind dark structural mullions.
  - Three-tone proud patchwork cladding: weathered cream main hull courses,
    barn-red bow shoulders & underbody, and two clearly distinct asymmetric
    faded-blue replaced hull panels (accent_density=1.0).
  - Heavy lower bow push-bumper with corner headlights + bow rescue winch
    drum & fairleads on the working foredeck.
  - Aft work deck carrying beveled clamp-on tool lockers, handrails, compact
    parabolic comms dish mast, and an underslung cylindrical belly water tank.
  - Exposed open sound frame connecting the transom to a chamfered stern
    drive block with swept flat radiators and 2 hollow glowing amber drives.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


def _light_stations():
    """Nine-station cabin-forward runabout hull loft (nose -3.32, transom +1.48)."""
    return [
        sf.fair(-3.32, 0.56, 0.42,  0.04, k=0.34),  # blunt friendly nose
        sf.fair(-2.85, 0.94, 0.54,  0.04, k=0.34),  # bow shoulder swell
        sf.fair(-2.15, 1.32, 0.68,  0.02, k=0.34),  # greenhouse forward cheek
        sf.fair(-1.25, 1.44, 0.72,  0.00, k=0.34),  # cabin full beam
        sf.fair(-0.35, 1.42, 0.68,  0.00, k=0.34),  # midship cabin aft
        sf.fair( 0.45, 1.24, 0.58, -0.02, k=0.34),  # work deck taper
        sf.fair( 1.05, 0.96, 0.48, -0.03, k=0.34),  # aft quarter
        sf.fair( 1.48, 0.72, 0.40, -0.04, k=0.34),  # transom bolt bulkhead
    ]


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Freehold Compact Family Runabout."""
    _ = (l, b, h)
    H = kit.ROLE_HULL     # barn red
    D = kit.ROLE_ARMOUR   # weathered cream
    A = kit.ROLE_ACCENT   # faded slate blue (intentional patchwork)
    T = kit.ROLE_TRIM     # bare structural alloy / warm metal
    segs = 2 if detail >= 3 else 1
    bev = 0.045 if detail >= 2 else 0.02

    st = _light_stations()

    # ── 1. Primary lofted hull & keel skid (detail 0+) ───────────────────────
    kit.hull_loft(parts, 'light.hull', H, st, hull_mat)

    # Blunt forefoot landing skid under the bow chin
    kit.wedge(parts, 'light.forefoot', H,
              (0.0, -0.44, -2.75), (0.62, 0.24, 0.92),
              hull_mat, taper=(0.30, 0.45), bevel=0.025)

    # Tapered homestead landing skid along the belly
    kit.taper_block(parts, 'light.keel-skid', D,
                    (0.0, -0.72, -0.40), (0.86, 0.18, 2.35),
                    hull_mat, front=(0.60, 0.50), back=(0.74, 0.60),
                    bevel=0.025)

    # Circumferential structural bulkhead collars (bow/cabin & cabin/aft seams)
    if detail >= 1:
        hw.bulkhead_collar(parts, 'light.collar.fwd', st, -2.05,
                           depth=0.22, proud=0.06, hull_mat=hull_mat,
                           detail=detail, role=H)
        hw.bulkhead_collar(parts, 'light.collar.aft', st, 0.15,
                           depth=0.22, proud=0.055, hull_mat=hull_mat,
                           detail=detail, role=T)

    # ── 2. Broad raked panoramic greenhouse cockpit (detail 0+) ──────────────
    # Sits proudly on the forward deck, directly evoking 03-freehold-compact-ship.png
    deck_y = min(sf.top_y(st, z, 0.0) for z in (-2.05, -1.15, -0.25))
    hw.greenhouse_canopy(parts, glow, 'light.cockpit',
                         (0.0, deck_y, -1.10),
                         width=1.84, height=0.78, length=2.06,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         rake=0.48, mullions=5,
                         roof_role=D, sill_role=H, side_glass=True)

    # ── 3. Bow push-bumper, headlights & rescue winch (detail 1+) ────────────
    if detail >= 1:
        bow_hw, bow_hh, bow_yo, _ = sf.section(st, -3.32)
        hw.bow_bumper(parts, glow, 'light.bumper',
                      bow_z=-3.32, bow_y=bow_yo,
                      half_w=bow_hw * 1.10, half_h=bow_hh,
                      hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                      tube_r=0.052, lamps=True)

        # Underslung cylindrical water tank tucked neatly under the aft belly
        tank_z = 0.62
        tank_y = sf.bottom_y(st, tank_z, 0.0) - 0.16
        hw.underslung_tank(parts, 'light.water-tank',
                           (0.0, tank_y, tank_z),
                           radius=0.26, length=1.18,
                           hull_mat=hull_mat, detail=detail,
                           tank_role=D, strap_role=H, straps=2)

    # ── 4. Three-tone beveled patchwork flank cladding (detail 1+) ───────────
    if detail >= 1:
        # Weathered cream mid-flank armor belts (thick, multi-segment beveled)
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            for pi, (pz, plen, ph, role) in enumerate((
                (-2.50, 0.80, 0.42, H),   # barn-red bow cheek bumper plate
                (-1.45, 1.06, 0.56, D),   # weathered cream forward cabin flank
                (-0.35, 0.96, 0.54, D),   # weathered cream mid flank
                ( 0.62, 0.86, 0.44, D),   # weathered cream aft quarter
            )):
                fx = sf.flank_x(st, pz, 0.02)
                kit.box(parts, 'light.cladding.%s.%02d' % (side, pi), role,
                        (sign * (fx + 0.01), 0.02, pz),
                        (0.20, ph, plen), hull_mat, bevel=bev, segments=segs)

            # Lower structural rub-rail strake along midship flank
            if detail >= 2:
                for si, sz in enumerate((-1.40, -0.35, 0.55)):
                    ey = -0.32
                    fx = sf.flank_x(st, sz, ey)
                    kit.cyl(parts, 'light.rubrail.%s.%02d' % (side, si), T,
                            (sign * (fx + 0.03), ey, sz),
                            0.052, 0.92, hull_mat,
                            rotation=sf.CYL_ALONG_Z, vertices=10)

        # Two clearly replaced faded-blue hull panels (asymmetric patchwork history!)
        for pname, sign, pz, py, psize in (
            ('light.replaced-panel-port', -1.0, -0.78, -0.02, (0.20, 0.48, 0.94)),
            ('light.replaced-panel-stbd',  1.0,  0.48,  0.04, (0.20, 0.42, 0.82)),
        ):
            fx = sf.flank_x(st, pz, py)
            kit.box(parts, pname, A,
                    (sign * (fx + 0.04), py, pz),
                    psize, hull_mat, bevel=bev * 0.8, segments=segs)

        # Foredeck & aft work-deck tread plates (clean beveled planks, zero speckles)
        for pi, pz in enumerate((-2.72, -2.35)):
            dy = sf.top_y(st, pz, 0.0)
            fw = sf.flat_half(st, pz) * 1.48
            kit.box(parts, 'light.foredeck.%02d' % pi, T,
                    (0.0, dy - 0.01, pz), (fw, 0.10, 0.34),
                    hull_mat, bevel=0.02, segments=segs)
        for pi, pz in enumerate((0.42, 0.88)):
            dy = sf.top_y(st, pz, 0.0)
            fw = sf.flat_half(st, pz) * 1.44
            kit.box(parts, 'light.workdeck.%02d' % pi, D,
                    (0.0, dy - 0.01, pz), (fw, 0.10, 0.40),
                    hull_mat, bevel=0.02, segments=segs)

    # ── 5. Working rescue gear, lockers, dish mast & recessed windows (detail 2+)
    if detail >= 2:
        # Bow rescue winch drum + twin bearings + fairlead guides
        wz = -2.62
        wy = sf.top_y(st, wz, 0.0)
        kit.cyl(parts, 'light.winch-drum', D,
                (0.0, wy + 0.16, wz), 0.15, 0.64, hull_mat,
                rotation=sf.CYL_ALONG_X, vertices=14 if detail >= 3 else 10)
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, 'light.winch-bearing.%s' % side, T,
                    (sign * 0.35, wy + 0.09, wz), (0.10, 0.32, 0.24),
                    hull_mat, bevel=0.022, segments=segs)
            # Bow fairlead guide roller
            fz = -3.05
            fy = sf.top_y(st, fz, 0.0)
            kit.box(parts, 'light.fairlead.%s' % side, T,
                    (sign * 0.18, fy + 0.06, fz), (0.08, 0.16, 0.14),
                    hull_mat, bevel=0.015, segments=1)

        # Two beveled tool/supply lockers on the aft work deck (asymmetric refit Z)
        for side, sign, lz, lrole in (
            ('port', -1.0, 0.44, A),
            ('stbd',  1.0, 0.64, D),
        ):
            ldy = sf.top_y(st, lz, 0.0)
            lx = sign * sf.flat_half(st, lz) * 0.56
            lcy = ldy + sf.SUPPLY_LOCKER[1] * 0.44
            kit.chamfer_block(parts, 'light.tool-locker.%s' % side, lrole,
                              (lx, lcy, lz),
                              (sf.SUPPLY_LOCKER[0] * 0.90,
                               sf.SUPPLY_LOCKER[1] * 0.84,
                               sf.SUPPLY_LOCKER[2] * 0.88),
                              hull_mat, chamfer=0.12, bevel=0.028)
            for ci, cz_o in ((0, -0.26), (1, 0.26)):
                kit.box(parts, 'light.locker-strap.%s.%d' % (side, ci), T,
                        (lx, ldy + 0.04, lz + cz_o),
                        (sf.SUPPLY_LOCKER[0] * 0.98, 0.12, 0.09),
                        hull_mat, bevel=0.015, segments=1)

        # Work deck handrails
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            rz = 0.65
            kit.handrail(parts, 'light.work-rail.%s' % side,
                         (sign * sf.flat_half(st, rz) * 0.86,
                          sf.top_y(st, rz, 0.0) - 0.03, rz),
                         hull_mat, length=1.08, axis='z', posts=4)

        # Compact parabolic comms dish mast behind the greenhouse roof
        hw.comms_dish_mast(parts, glow, 'light.comms-mast',
                           (0.0, deck_y + 0.72, -0.34),
                           height=0.62, radius=0.050,
                           hull_mat=hull_mat, glow_mat=glow_mat, detail=detail)

        # Recessed warm flank cabin windows behind dark mullions
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            wz = -0.38
            wy = 0.16
            fx = sf.flank_x(st, wz, wy) + 0.09
            hw.recessed_window_bank(parts, glow, 'light.cabin-win.%s' % side,
                                    (sign * fx, wy, wz),
                                    count=2, spacing=sf.PORT_SPACING,
                                    face='x' if sign > 0 else '-x',
                                    hull_mat=hull_mat, glow_mat=glow_mat,
                                    detail=detail, pane_w=0.22, pane_h=0.14)

        # Bow quarter nav markers
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            mz = -2.42
            my = sf.straight_top(st, mz)
            mx = sf.flank_x(st, mz, my) + 0.06
            kit.box(parts, 'light.nav-well.%s' % side, kit.ROLE_RECESS,
                    (sign * (mx - 0.02), my, mz), (0.14, 0.14, 0.16), hull_mat)
            nl = kit.box(glow, 'light.navigation-light.%s' % side,
                         kit.ROLE_RECESS,
                         (sign * mx, my, mz), sf.MARKER_LAMP, glow_mat)
            hw.glow_tag(nl)

    # ── 6. Open sound frame & hollow glowing stern drives (detail 0+) ────────
    frame_z0 = 1.48
    frame_z1 = 2.40
    hw.sound_frame(parts, 'light.frame',
                   z0=frame_z0, z1=frame_z1,
                   frame_x=0.38, frame_y=0.24, center_y=-0.04,
                   spar_r=0.052, hull_mat=hull_mat, detail=detail,
                   hoops=1, asym_brace=True, tank_r=0.19, tank_role=T)

    # Stern drive block with swept flat radiators & 2 hollow glowing nozzles
    hw.drive_block(parts, glow, 'light.drive',
                   loc=(0.0, -0.04, 2.88),
                   half_w=0.68, half_h=0.46, length=0.96,
                   nozzles=2, hull_mat=hull_mat, glow_mat=glow_mat,
                   detail=detail,
                   rad_span=0.58, rad_len=1.06, rad_t=0.085,
                   accent_patch=True)
