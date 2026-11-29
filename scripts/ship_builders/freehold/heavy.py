"""Freehold Compact — HEAVY, the militia monitor (Pass C overhaul).

Bible §4.3: "a reinforced work hull carrying bolt-on armour and defensive
turrets around an intact civilian core. Keep the greenhouse/cabin warmth
visible behind protection."

Pass C overhaul focus:
  - Eliminates the flat waffle-board plate_grid billboards and white deck
    confetti greeble_field completely.
  - Builds a muscular reinforced work hull wearing thick, multi-segment
    beveled bolt-on armor slabs (weathered cream + faded slate-blue militia
    refit slabs over a barn-red hull core) on structural mounting brackets,
    framed by swept shoulder armor flares.
  - Keeps the warm civilian greenhouse core unmistakably visible behind
    armored side coamings: a broad raked panoramic greenhouse bridge backed
    by an arch-ribbed barrel-roof civilian cabin + recessed flank window bays.
  - Broad blunt push-bow with rescue fender ring, heavy tubular push-bar &
    corner headlights, rescue airlock, paired dual-barrel forward shoulder
    militia turrets, parabolic comms dish mast, port-side external rescue
    winch porch (asymmetric yard detail), and twin belly water tanks.
  - Heavy exposed open sound frame with cradled water cistern, broad swept
    flat radiator wings, and 4 large hollow glowing stern drives (2x2).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


def _heavy_stations():
    """Twelve-station militia monitor work hull loft (nose -7.56, transom +4.16)."""
    return [
        sf.fair(-7.56, 1.92, 0.96, -0.34, k=0.34),  # blunt reinforced push-bow
        sf.fair(-6.80, 2.58, 1.18, -0.28, k=0.34),  # bow shoulder swell
        sf.fair(-5.70, 3.24, 1.50, -0.20, k=0.34),  # forward turret shoulder
        sf.fair(-4.40, 3.60, 1.88, -0.10, k=0.34),  # bow/mid armor collar
        sf.fair(-3.00, 3.76, 2.18,  0.00, k=0.34),  # mid full monitor beam
        sf.fair(-1.20, 3.82, 2.28,  0.05, k=0.34),  # midship peak
        sf.fair( 0.60, 3.80, 2.26,  0.04, k=0.34),  # aft civilian core
        sf.fair( 1.90, 3.58, 2.08,  0.00, k=0.34),  # aft armor shoulder
        sf.fair( 2.85, 2.94, 1.72, -0.06, k=0.34),  # aft taper
        sf.fair( 3.55, 2.04, 1.30, -0.12, k=0.34),  # transom approach
        sf.fair( 4.16, 1.38, 0.98, -0.16, k=0.34),  # transom flange bulkhead
    ]


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Freehold Compact Militia Monitor Heavy."""
    _ = (l, b, h)
    H = kit.ROLE_HULL     # barn red civilian work hull
    D = kit.ROLE_ARMOUR   # weathered cream bolt-on armor & greenhouse cabin
    A = kit.ROLE_ACCENT   # faded slate blue militia refit plates
    T = kit.ROLE_TRIM     # bare structural alloy / brackets / rails
    segs = 2 if detail >= 3 else 1
    bev = 0.075 if detail >= 2 else 0.03

    st = _heavy_stations()

    # ── 1. Primary lofted work hull, forefoot & landing skid (detail 0+) ─────
    kit.hull_loft(parts, 'heavy.hull', H, st, hull_mat)

    kit.wedge(parts, 'heavy.forefoot', H,
              (0.0, -1.36, -6.68), (1.76, 0.68, 2.10),
              hull_mat, taper=(0.16, 0.44), bevel=0.045)

    kit.taper_block(parts, 'heavy.keel-skid', D,
                    (0.0, -2.28, -0.60), (2.28, 0.36, 6.20),
                    hull_mat, front=(0.54, 0.44), back=(0.70, 0.54),
                    bevel=0.045)

    # Structural circumferential bulkhead collars separating bow / mid / stern
    if detail >= 1:
        hw.bulkhead_collar(parts, 'heavy.collar.bow', st, -4.40,
                           depth=0.40, proud=0.12, hull_mat=hull_mat,
                           detail=detail, role=T)
        hw.bulkhead_collar(parts, 'heavy.collar.aft', st, 2.10,
                           depth=0.40, proud=0.12, hull_mat=hull_mat,
                           detail=detail, role=T)

    # ── 2. Warm civilian greenhouse core behind armored coamings (detail 0+) ─
    # Panoramic forward greenhouse bridge sitting proudly on the mid-forward deck
    bridge_y = min(sf.top_y(st, z, 0.0) for z in (-3.20, -1.90, -0.70)) - 0.14
    hw.greenhouse_canopy(parts, glow, 'heavy.bridge',
                         (0.0, bridge_y, -2.05),
                         width=3.48, height=1.46, length=3.20,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         rake=0.46, mullions=6,
                         roof_role=D, sill_role=H, side_glass=True)

    # Intact civilian barrel-roof greenhouse habitation house aft of bridge
    house_z = 0.72
    house_len = 3.10
    house_y = min(sf.top_y(st, z, 0.0) for z in (-0.70, 0.72, 2.00)) - 0.12
    house_hw = min(sf.flat_half(st, z) for z in (-0.70, 0.72, 2.00)) * 0.80
    house_h = 1.08
    kit.chamfer_block(parts, 'heavy.civilian-house', D,
                      (0.0, house_y + house_h * 0.5, house_z),
                      (house_hw * 2.0, house_h, house_len),
                      hull_mat, chamfer=0.28, bevel=bev)
    hw.barrel_greenhouse(parts, glow, 'heavy.greenhouse-barrel',
                         (0.0, house_y + house_h + 0.18, house_z),
                         radius=house_hw * 0.68, length=house_len * 1.04,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         ribs=4, role=D, rib_role=H, skylight_rows=3)

    # Protective armored side coaming parapets flanking the civilian house
    # (waist-high protection so the warm glowing cabin windows shine right over!)
    if detail >= 1:
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            cx = sign * (house_hw + 0.34)
            kit.box(parts, 'heavy.coaming.%s' % side, H,
                    (cx, house_y + 0.24, -0.35),
                    (0.36, 0.54, 5.20), hull_mat, bevel=bev * 0.8, segments=segs)

    # ── 3. Broad blunt push-bow, rescue fender & belly water tanks ───────────
    bow_z = st[0][0]
    bow_hw, bow_hh, bow_yo, _ = sf.section(st, bow_z)
    fender_r = min(bow_hh * 0.86, bow_hw * 0.56)
    kit.torus(parts, 'heavy.bow-fender', D,
              (0.0, bow_yo + 0.10, bow_z - 0.28),
              fender_r, 0.18, hull_mat, rotation=sf.CYL_ALONG_Z)
    for si, (sx, sy) in enumerate(((-0.70, -0.60), (0.70, -0.60),
                                   (-0.70,  0.60), (0.70,  0.60))):
        kit.strut(parts, 'heavy.fender-stay.%d' % si, T,
                  (fender_r * sx, bow_yo + 0.10 + fender_r * sy, bow_z + 0.20),
                  (fender_r * sx, bow_yo + 0.10 + fender_r * sy, bow_z - 0.28),
                  hull_mat, radius=0.085, vertices=10)

    if detail >= 1:
        hw.bow_bumper(parts, glow, 'heavy.bumper',
                      bow_z=bow_z, bow_y=bow_yo,
                      half_w=bow_hw * 0.94, half_h=bow_hh,
                      hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                      tube_r=0.095, lamps=True)

        # Twin smooth underslung belly water cisterns
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.underslung_tank(parts, 'heavy.belly-tank.%s' % side,
                               (sign * 1.48, -2.08, -0.60),
                               radius=0.58, length=3.80,
                               hull_mat=hull_mat, detail=detail,
                               tank_role=D, strap_role=H, straps=3)

    # ── 4. Heavy sculpted bolt-on armor slabs (NO waffle grids!) (detail 1+) ─
    if detail >= 1:
        arm_y = -0.14
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            # Three thick beveled bolt-on armor slabs mounted on dark shadow
            # backing ribs — reads as authentic heavy bolted militia armor!
            slabs = (
                ('fwd', -3.10, 2.25, 1.56, D),
                ('mid', -0.60, 2.40, 1.66, A if side == 'stbd' else D),
                ('aft',  1.65, 1.85, 1.48, D if side == 'stbd' else A),
            )
            for sname, sz, slen, sh, srole in slabs:
                fx = sf.flank_x(st, sz, arm_y)
                # Dark mounting backing rib bridging hull to armor slab
                kit.box(parts, 'heavy.armor-mount.%s.%s' % (side, sname),
                        kit.ROLE_RECESS,
                        (sign * (fx + 0.04), arm_y, sz),
                        (0.36, sh * 0.84, slen * 0.88), hull_mat)
                # Thick multi-segment beveled outer armor slab
                kit.box(parts, 'heavy.armor-slab.%s.%s' % (side, sname),
                        srole,
                        (sign * (fx + 0.24), arm_y, sz),
                        (0.40, sh, slen), hull_mat,
                        bevel=0.09 if detail >= 2 else 0.04, segments=segs)
                # Heavy vertical structural rib strapping the slab top & bottom
                if detail >= 2:
                    for rz_off, rtag in ((-slen * 0.36, 'f'), (slen * 0.36, 'a')):
                        kit.box(parts, 'heavy.armor-bolt.%s.%s.%s' % (side, sname, rtag),
                                T,
                                (sign * (fx + 0.26), arm_y, sz + rz_off),
                                (0.48, sh * 1.06, 0.16), hull_mat,
                                bevel=0.025, segments=1)

            # Swept forward & aft armored shoulder flares (§21 G2 outline breakers)
            fx_f = sf.flank_x(st, -4.55, arm_y)
            kit.taper_block(parts, 'heavy.shoulder-fwd.%s' % side, H,
                            (sign * (fx_f + 0.36), arm_y, -4.65),
                            (0.68, 1.68, 1.62), hull_mat,
                            front=(0.48, 0.72), back=(1.0, 1.0), bevel=0.06)
            fx_a = sf.flank_x(st, 2.75, arm_y)
            kit.taper_block(parts, 'heavy.shoulder-aft.%s' % side, H,
                            (sign * (fx_a + 0.34), arm_y, 2.75),
                            (0.62, 1.48, 1.38), hull_mat,
                            front=(1.0, 1.0), back=(0.50, 0.70), bevel=0.06)

            # Bow cheek barn-red bumper armor blocks
            fx_b = sf.flank_x(st, -6.20, -0.22)
            kit.box(parts, 'heavy.bow-cheek.%s' % side, D,
                    (sign * (fx_b + 0.04), -0.22, -6.20),
                    (0.32, 0.96, 1.75), hull_mat, bevel=bev, segments=segs)

        # Two substantial paired forward dorsal militia turrets
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            tz = -4.50
            tx = sign * 1.98
            ty = sf.top_y(st, tz, abs(tx)) - 0.10
            hw.turret_barbette(parts, glow, 'heavy.turret.%s' % side,
                               (tx, ty, tz), radius=0.86, height=0.76,
                               hull_mat=hull_mat, glow_mat=glow_mat,
                               detail=detail, barrels=2, role=D)

    # ── 5. Rescue gear, port winch porch, lockers & warm windows (detail 2+) ─
    if detail >= 2:
        # Bow rescue airlock inside fender ring
        kit.rescue_hatch(parts, glow, 'heavy.bow-rescue-hatch',
                         (0.0, bow_yo + 0.10, bow_z + sf.AIRLOCK[2] * 0.45),
                         hull_mat, glow_mat, sf.AIRLOCK, face='-z')

        # Port-only external rescue winch porch (deliberate asymmetric yard detail)
        pz = -5.55
        py = 0.08
        pfx = sf.flank_x(st, pz, py)
        hw.work_porch(parts, glow, 'heavy.rescue-porch-port',
                      (-pfx, py, pz), side=-1.0,
                      length=1.85, height=1.08, depth=0.76,
                      hull_mat=hull_mat, glow_mat=glow_mat, detail=detail)

        # Clamp-on beveled supply lockers tucked cleanly below the armor belt
        l_cy = -1.24
        for li, lz in enumerate((-2.60, -0.60, 1.35)):
            if detail == 2 and li == 1:
                continue
            for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
                fx = sf.flank_x(st, lz, l_cy)
                lx = sign * (fx + 0.16 + sf.SUPPLY_LOCKER[0] * 0.5)
                lrole = A if (li % 2 == 0) else D
                hw.supply_locker(parts, 'heavy.locker.%s.%02d' % (side, li),
                                 (lx, l_cy, lz), sign, fx,
                                 hull_mat, detail, role=lrole)

        # Parabolic comms dish mast aft of the barrel greenhouse
        hw.comms_dish_mast(parts, glow, 'heavy.comms-mast',
                           (0.0, sf.top_y(st, 2.55, 0.0) - 0.04, 2.55),
                           height=1.55, radius=0.090,
                           hull_mat=hull_mat, glow_mat=glow_mat, detail=detail)

        # Forward deck handrails & work deck tread plates
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            rz = -5.85
            kit.handrail(parts, 'heavy.fwd-rail.%s' % side,
                         (sign * sf.flat_half(st, rz) * 0.84,
                          sf.top_y(st, rz, 0.0) - 0.04, rz),
                         hull_mat, length=2.40, axis='z', posts=5)

        # Recessed warm civilian cabin window galleries visible above & between
        # the protective bolt-on armor!
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            # Civilian deckhouse flank window bank (above armored coaming lip)
            hw.recessed_window_bank(parts, glow, 'heavy.house-win.%s' % side,
                                    (sign * (house_hw + 0.01),
                                     house_y + house_h * 0.62, house_z),
                                    count=6, spacing=sf.PORT_SPACING,
                                    face='x' if sign > 0 else '-x',
                                    hull_mat=hull_mat, glow_mat=glow_mat,
                                    detail=detail, pane_w=0.22, pane_h=0.16)
            # Protected recessed vision slits in upper hull shoulder above armor
            wy_u = 1.02
            for wi, wz in enumerate((-3.10, -0.60, 1.55)):
                fx_u = sf.flank_x(st, wz, wy_u)
                if fx_u > 0.5:
                    hw.recessed_window_bank(
                        parts, glow, 'heavy.hull-win.%s.%d' % (side, wi),
                        (sign * (fx_u + 0.01), wy_u, wz),
                        count=3, spacing=sf.PORT_SPACING,
                        face='x' if sign > 0 else '-x',
                        hull_mat=hull_mat, glow_mat=glow_mat,
                        detail=detail, pane_w=0.20, pane_h=0.14)

        # Aft civilian house warm eave windows facing the open frame
        hw.recessed_window_bank(parts, glow, 'heavy.house-win-aft',
                                (0.0, house_y + house_h * 0.58,
                                 house_z + house_len * 0.5 + 0.01),
                                count=5, spacing=sf.PORT_SPACING, face='z',
                                hull_mat=hull_mat, glow_mat=glow_mat,
                                detail=detail, pane_w=0.22, pane_h=0.15)

        # Bow quarter & mid-shoulder nav markers
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            for mz, my, mtag in ((-6.60, 0.05, 'bow'), (1.85, 1.60, 'aft')):
                mx = sf.flank_x(st, mz, my) + 0.06
                kit.box(parts, 'heavy.nav-well.%s.%s' % (mtag, side),
                        kit.ROLE_RECESS,
                        (sign * (mx - 0.04), my, mz),
                        (0.16, 0.16, 0.18), hull_mat)
                nl = kit.box(glow, 'heavy.navigation-light.%s.%s' % (mtag, side),
                             kit.ROLE_RECESS,
                             (sign * mx, my, mz), sf.MARKER_LAMP, glow_mat)
                hw.glow_tag(nl)

    # ── 6. Heavy exposed open sound frame & 4 hollow glowing stern drives ────
    frame_z0 = 4.16
    frame_z1 = 6.18
    hw.sound_frame(parts, 'heavy.frame',
                   z0=frame_z0, z1=frame_z1,
                   frame_x=1.08, frame_y=0.78, center_y=-0.10,
                   spar_r=0.135, hull_mat=hull_mat, detail=detail,
                   hoops=2, asym_brace=True, tank_r=0.62, tank_role=D)

    # Stern drive block with broad swept flat radiators & 4 large hollow drives
    hw.drive_block(parts, glow, 'heavy.drive',
                   loc=(0.0, -0.10, 7.26),
                   half_w=1.88, half_h=1.32, length=2.16,
                   nozzles=4, hull_mat=hull_mat, glow_mat=glow_mat,
                   detail=detail,
                   rad_span=2.15, rad_len=2.65, rad_t=0.16,
                   accent_patch=True)
