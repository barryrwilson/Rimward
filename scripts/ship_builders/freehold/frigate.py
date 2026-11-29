"""Freehold Compact — FRIGATE, the convoy keeper (Pass C overhaul).

Bible §4.3: "a community-funded escort with a long repaired keel, several
different yard modules, a proper command cabin, rescue hangar, and
replaceable side armour. It should feel like several towns contributed
to one dependable ship."

Pass C overhaul focus:
  - Eliminates all 9 flat waffle-tile plate_grid blocks and all deck confetti
    greeble_field speckles completely.
  - Builds a cohesive, monumental community-built convoy keeper on a long
    chamfered repaired keel with beveled structural bulkhead collars dividing
    each town's contribution cleanly:
      * Bow Command Complex: reinforced rescue bow with push-bumper & fender,
        stepped armored command deckhouse, wide raked panoramic greenhouse
        bridge behind dark mullions, parabolic radar dish mast, and paired
        forward shoulder dual-barrel militia turrets.
      * Town A (Weathered Cream): chamfered octagonal habitation deckhouse
        with beveled buttress ribs & recessed warm flank window galleries.
      * Town B (Faded Slate-Blue): tapered armored militia bastion module
        (rendered faithfully in faded blue with accent_density=1.0) carrying
        a central dorsal dual-barrel heavy militia turret.
      * Town C (Hydroponic Barrel Greenhouse): smooth 24-sided arch-ribbed
        barrel greenhouse with recessed warm skylight tracks along the crest.
      * Town D (Water Cisterns & Aft Engineering): twin smooth cylindrical
        ventral water cisterns with barn-red straps + aft engineering deckhouse
        and aft dorsal defensive turret.
  - Starboard open rescue hangar framed by beveled gantry pillars holding a
    sculpted docked Freehold runabout (with warm nose windscreen).
  - Replaceable thick beveled side armor slabs (port missing center bay as
    asymmetric community-funding history) + port external work/winch porch.
  - Heavy exposed open sound frame, broad swept flat radiator wings, and
    6 large hollow torus-bezeled glowing amber stern drive nozzles (3x2).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


def _frigate_stations():
    """Fourteen-station long repaired keel loft (nose -13.90, transom +6.90)."""
    return [
        sf.fair(-13.90, 2.38, 1.32, -0.58, k=0.34),  # blunt reinforced bow cap
        sf.fair(-12.40, 3.30, 1.50, -0.48, k=0.34),  # forward command footing
        sf.fair(-10.50, 4.18, 1.66, -0.34, k=0.34),  # command cabin beam
        sf.fair( -8.60, 4.72, 1.84, -0.18, k=0.34),  # bow/mid bulkhead collar
        sf.fair( -6.80, 5.04, 1.98, -0.06, k=0.34),  # Town A keel bay
        sf.fair( -4.20, 5.14, 2.02, -0.02, k=0.34),  # Town A/B bulkhead
        sf.fair( -1.60, 5.14, 2.02, -0.02, k=0.34),  # Town B keel bay
        sf.fair(  1.20, 5.06, 2.00, -0.04, k=0.34),  # Town C keel bay
        sf.fair(  3.80, 4.72, 1.88, -0.10, k=0.34),  # Town D keel bay
        sf.fair(  5.10, 3.84, 1.64, -0.18, k=0.34),  # mid/stern collar
        sf.fair(  6.00, 2.78, 1.40, -0.28, k=0.34),  # transom taper
        sf.fair(  6.90, 1.92, 1.18, -0.36, k=0.34),  # truss attachment transom
    ]


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Freehold Compact Convoy Keeper Frigate."""
    _ = (l, b, h)
    H = kit.ROLE_HULL     # barn red repaired keel
    D = kit.ROLE_ARMOUR   # weathered cream donated modules & armor
    A = kit.ROLE_ACCENT   # faded slate blue town module & replacement plates
    T = kit.ROLE_TRIM     # bare structural alloy / collars / frames
    segs = 2 if detail >= 3 else 1
    bev = 0.09 if detail >= 2 else 0.04

    st = _frigate_stations()

    # ── 1. Long repaired structural keel & bow rescue prow (detail 0+) ───────
    kit.hull_loft(parts, 'frigate.keel', H, st, hull_mat)

    # Reinforced forefoot cutwater & landing skid under keel
    kit.wedge(parts, 'frigate.forefoot', H,
              (0.0, -2.02, -12.60), (2.10, 0.84, 2.85),
              hull_mat, taper=(0.18, 0.42), bevel=0.05)
    kit.taper_block(parts, 'frigate.keel-skid', D,
                    (0.0, -2.08, -2.20), (2.90, 0.40, 11.20),
                    hull_mat, front=(0.55, 0.45), back=(0.68, 0.55),
                    bevel=0.05)

    # Bow fender collar & heavy tubular push-bumper with corner headlights
    bow_z = st[0][0]
    bow_hw, bow_hh, bow_yo, _ = sf.section(st, bow_z)
    fender_r = min(bow_hh * 0.84, bow_hw * 0.48)
    kit.torus(parts, 'frigate.bow-fender', D,
              (0.0, bow_yo + 0.14, bow_z - 0.34),
              fender_r, 0.22, hull_mat, rotation=sf.CYL_ALONG_Z)
    for si, (sx, sy) in enumerate(((-0.70, -0.60), (0.70, -0.60),
                                   (-0.70,  0.60), (0.70,  0.60))):
        kit.strut(parts, 'frigate.fender-stay.%d' % si, T,
                  (fender_r * sx, bow_yo + 0.14 + fender_r * sy, bow_z + 0.26),
                  (fender_r * sx, bow_yo + 0.14 + fender_r * sy, bow_z - 0.34),
                  hull_mat, radius=0.10, vertices=10)
    if detail >= 1:
        hw.bow_bumper(parts, glow, 'frigate.bumper',
                      bow_z=bow_z, bow_y=bow_yo,
                      half_w=bow_hw * 0.92, half_h=bow_hh,
                      hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                      tube_r=0.12, lamps=True)

    # Heavy circumferential bulkhead collars dividing the community yard bays
    if detail >= 1:
        for cname, cz, crole in (
            ('bow-mid',  -8.45, T),
            ('mod-ab',   -3.65, H),
            ('mod-bc',    0.20, T),
            ('mod-cd',    3.65, H),
            ('mid-stern', 5.20, T),
        ):
            hw.bulkhead_collar(parts, 'frigate.collar.%s' % cname, st, cz,
                               depth=0.46, proud=0.15, hull_mat=hull_mat,
                               detail=detail, role=crole)

    # ── 2. Proper stepped Freehold Command Complex (bow zone, detail 0+) ─────
    cab_z = -10.35
    cab_len = 3.85
    cab_y = min(sf.top_y(st, z, 0.0) for z in (-12.0, -10.35, -8.65)) - 0.16
    cab_hw = min(sf.flat_half(st, z) for z in (-11.6, -10.35, -8.80)) * 0.94
    cab_h = 1.65

    # Lower armored command deckhouse
    kit.chamfer_block(parts, 'frigate.command-base', H,
                      (0.0, cab_y + cab_h * 0.5, cab_z),
                      (cab_hw * 2.0, cab_h, cab_len),
                      hull_mat, chamfer=0.42, bevel=bev)
    if detail >= 1:
        # Weathered-cream cheek cladding plates on command deckhouse
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, 'frigate.cmd-plate.%s' % side, D,
                    (sign * (cab_hw + 0.04), cab_y + cab_h * 0.5, cab_z),
                    (0.32, cab_h * 0.72, cab_len * 0.78),
                    hull_mat, bevel=bev * 0.7, segments=segs)

    # Wide raked panoramic greenhouse bridge sitting atop command deckhouse
    bridge_y = cab_y + cab_h - 0.06
    hw.greenhouse_canopy(parts, glow, 'frigate.bridge',
                         (0.0, bridge_y, cab_z - 0.18),
                         width=cab_hw * 1.56, height=1.62, length=3.10,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         rake=0.46, mullions=7,
                         roof_role=D, sill_role=H, side_glass=True)

    # Tall parabolic radar dish mast atop the bridge roof
    hw.comms_dish_mast(parts, glow, 'frigate.comms-mast',
                       (0.0, bridge_y + 1.54, cab_z + 0.55),
                       height=2.15, radius=0.125,
                       hull_mat=hull_mat, glow_mat=glow_mat, detail=detail)

    # Paired forward dorsal dual-barrel militia turrets on the bow shoulders
    if detail >= 1:
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            tz = -12.35
            tx = sign * 1.72
            ty = sf.top_y(st, tz, abs(tx)) - 0.12
            hw.turret_barbette(parts, glow, 'frigate.turret.fwd-%s' % side,
                               (tx, ty, tz), radius=0.88, height=0.78,
                               hull_mat=hull_mat, glow_mat=glow_mat,
                               detail=detail, barrels=2, role=D)

    # ── 3. Four distinct cohesive community yard modules (detail 0+/1+) ──────
    # Town A (Weathered Cream): Chamfered octagonal habitation & stores deckhouse
    ma_z = -6.05
    ma_len = 4.20
    ma_h = 2.08
    ma_y = sf.top_y(st, ma_z, 0.0) - 0.18
    ma_hw = sf.flat_half(st, ma_z) * 0.96
    kit.chamfer_block(parts, 'frigate.town-A.hab', D,
                      (0.0, ma_y + ma_h * 0.5, ma_z),
                      (ma_hw * 2.0, ma_h, ma_len),
                      hull_mat, chamfer=0.52, bevel=bev)
    if detail >= 2:
        # Architectural structural roof ribs & flank buttress pilasters (NO waffles!)
        for ri, rz_off in enumerate((-1.45, -0.48, 0.48, 1.45)):
            kit.chamfer_block(parts, 'frigate.town-A.rib.%d' % ri, T,
                              (0.0, ma_y + ma_h * 0.5 + 0.06, ma_z + rz_off),
                              (ma_hw * 2.08, ma_h * 1.04, 0.24),
                              hull_mat, chamfer=0.54, bevel=0.04)

    # Town B (Faded Slate-Blue): Tapered armored militia bastion module
    mb_z = -1.72
    mb_len = 3.65
    mb_h = 2.48
    mb_y = sf.top_y(st, mb_z, 0.0) - 0.18
    mb_hw = sf.flat_half(st, mb_z) * 0.94
    kit.taper_block(parts, 'frigate.town-B.bastion', A,
                    (0.0, mb_y + mb_h * 0.5, mb_z),
                    (mb_hw * 2.0, mb_h, mb_len),
                    hull_mat, front=(0.88, 0.94), back=(0.94, 0.88),
                    bevel=bev)
    if detail >= 1:
        # Heavy sloped cheek armor ribs on Town B bastion
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, 'frigate.town-B.cheek.%s' % side, H,
                    (sign * (mb_hw * 0.92), mb_y + mb_h * 0.42, mb_z),
                    (0.42, mb_h * 0.64, mb_len * 0.74),
                    hull_mat, bevel=bev * 0.8, segments=segs)
        # Central dorsal heavy dual-barrel militia turret atop Town B bastion
        hw.turret_barbette(parts, glow, 'frigate.turret.mid',
                           (0.0, mb_y + mb_h + 0.04, mb_z),
                           radius=1.08, height=0.92,
                           hull_mat=hull_mat, glow_mat=glow_mat,
                           detail=detail, barrels=2, role=D)

    # Town C (Hydroponic Barrel-Vault Greenhouse): 24-sided arch-ribbed greenhouse
    mc_z = 1.92
    mc_len = 3.35
    mc_r = 2.10
    mc_y = sf.top_y(st, mc_z, 0.0) + mc_r * 0.54
    hw.barrel_greenhouse(parts, glow, 'frigate.town-C.greenhouse',
                         (0.0, mc_y, mc_z),
                         radius=mc_r, length=mc_len,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         ribs=5, role=D, rib_role=H, skylight_rows=3)

    # Town D (Ventral Water Cisterns & Aft Engineering Deckhouse)
    md_z = 4.45
    if detail >= 1:
        # Twin smooth ventral cylindrical water cisterns slung along the keel belly
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.underslung_tank(parts, 'frigate.town-D.cistern.%s' % side,
                               (sign * 1.65, -2.06, 2.40),
                               radius=0.84, length=5.20,
                               hull_mat=hull_mat, detail=detail,
                               tank_role=D, strap_role=H, straps=3)
        # Aft engineering cupola & aft dorsal defensive turret
        eng_y = sf.top_y(st, md_z, 0.0) - 0.14
        eng_hw = sf.flat_half(st, md_z) * 0.78
        kit.chamfer_block(parts, 'frigate.town-D.eng-house', T,
                          (0.0, eng_y + 0.62, md_z),
                          (eng_hw * 2.0, 1.24, 1.85),
                          hull_mat, chamfer=0.30, bevel=bev * 0.8)
        hw.turret_barbette(parts, glow, 'frigate.turret.aft',
                           (0.0, eng_y + 1.28, md_z),
                           radius=0.84, height=0.74,
                           hull_mat=hull_mat, glow_mat=glow_mat,
                           detail=detail, barrels=2, role=D)

    # ── 4. Starboard Open Rescue Hangar + Docked Runabout (§21 G5) ───────────
    if detail >= 1:
        bay_z = 1.65
        bay_len = 2.95
        bay_y = -0.18
        bay_h = 1.88
        bay_fx = sf.flank_x(st, bay_z, bay_y)
        col_t = 0.28

        # Dark recessed hangar well embedded into starboard keel flank
        kit.box(parts, 'frigate.hangar.well', kit.ROLE_RECESS,
                (bay_fx - 0.36, bay_y, bay_z),
                (1.10, bay_h * 0.92, bay_len * 0.92), hull_mat)

        # Heavy beveled gantry collar framing the hangar mouth
        for c_loc, c_size, c_name in (
            ((bay_fx + 0.08, bay_y + bay_h * 0.5 + col_t * 0.35, bay_z),
             (0.56, col_t, bay_len + col_t * 2.0), 'top'),
            ((bay_fx + 0.08, bay_y - bay_h * 0.5 - col_t * 0.35, bay_z),
             (0.56, col_t, bay_len + col_t * 2.0), 'bot'),
            ((bay_fx + 0.08, bay_y, bay_z - bay_len * 0.5 - col_t * 0.35),
             (0.56, bay_h + col_t * 2.0, col_t), 'fwd'),
            ((bay_fx + 0.08, bay_y, bay_z + bay_len * 0.5 + col_t * 0.35),
             (0.56, bay_h + col_t * 2.0, col_t), 'aft'),
        ):
            kit.box(parts, 'frigate.hangar.%s' % c_name, T,
                    c_loc, c_size, hull_mat, bevel=0.04, segments=segs)

        # Sculpted docked Freehold inspection runabout nested inside hangar bay
        kit.chamfer_block(parts, 'frigate.hangar.craft-hull', D,
                          (bay_fx - 0.06, bay_y - 0.24, bay_z),
                          (1.08, 0.72, 2.05), hull_mat,
                          chamfer=0.18, bevel=0.03)
        kit.wedge(parts, 'frigate.hangar.craft-nose', H,
                  (bay_fx + 0.32, bay_y - 0.24, bay_z - 0.65),
                  (0.76, 0.56, 0.72), hull_mat,
                  taper=(0.35, 0.45), bevel=0.025)
        if detail >= 2:
            cw = kit.box(glow, 'frigate.hangar.craft-screen', kit.ROLE_RECESS,
                         (bay_fx + 0.48, bay_y - 0.06, bay_z - 0.42),
                         (0.14, 0.22, 0.46), glow_mat)
            hw.glow_tag(cw)
            # Warm hangar bay guide lamps on top lintel
            for li, lz_o in enumerate((-0.95, 0.95)):
                hl = kit.box(glow, 'frigate.hangar.lamp.%d' % li, kit.ROLE_RECESS,
                             (bay_fx + 0.34, bay_y + bay_h * 0.5 + 0.08, bay_z + lz_o),
                             sf.FLOOD_LAMP, glow_mat)
                hw.glow_tag(hl)

    # ── 5. Replaceable beveled side armor bays (asymmetric community history) ─
    if detail >= 1:
        arm_y = -0.10
        # Starboard carries forward, mid, and aft armor bays (hangar clears aft-mid);
        # Port deliberately lacks the mid armor bay (unfunded town contribution!)
        bays = (
            ('fwd', -6.05, 3.80, D),
            ('mid', -1.72, 3.25, A),
            ('aft',  4.10, 1.85, D),
        )
        for sign, side, skip in ((1.0, 'stbd', ()), (-1.0, 'port', ('mid',))):
            for bname, bz, blen, brole in bays:
                if bname in skip:
                    continue
                fx = sf.flank_x(st, bz, arm_y)
                kit.box(parts, 'frigate.armor-back.%s.%s' % (side, bname),
                        kit.ROLE_RECESS,
                        (sign * (fx + 0.04), arm_y, bz),
                        (0.36, 1.50, blen * 0.90), hull_mat)
                kit.box(parts, 'frigate.armor-slab.%s.%s' % (side, bname),
                        brole,
                        (sign * (fx + 0.24), arm_y, bz),
                        (0.42, 1.72, blen), hull_mat,
                        bevel=0.09 if detail >= 2 else 0.04, segments=segs)
                if detail >= 2:
                    for bi, boff in enumerate((-blen * 0.34, 0.0, blen * 0.34)):
                        kit.box(parts, 'frigate.armor-rib.%s.%s.%d' % (side, bname, bi),
                                T,
                                (sign * (fx + 0.28), arm_y, bz + boff),
                                (0.48, 1.82, 0.18), hull_mat,
                                bevel=0.025, segments=1)

        # Port bare-keel external pipe manifold where mid armor wasn't fitted
        if detail >= 2:
            for pi, py_o in enumerate((-0.42, 0.0, 0.42)):
                fx_p = sf.flank_x(st, -1.72, arm_y + py_o)
                kit.cyl(parts, 'frigate.port-bare-pipe.%d' % pi, T,
                        (-(fx_p + 0.10), arm_y + py_o, -1.72),
                        0.09, 3.20, hull_mat,
                        rotation=sf.CYL_ALONG_Z, vertices=10)

    # ── 6. Working gear, porches, lockers, handrails & warm windows (detail 2+)
    if detail >= 2:
        # Bow rescue hatch inside bow fender ring
        kit.rescue_hatch(parts, glow, 'frigate.bow-hatch',
                         (0.0, bow_yo + 0.14, bow_z + sf.AIRLOCK[2] * 0.45),
                         hull_mat, glow_mat, sf.AIRLOCK, face='-z')

        # Port external work/winch porch aft of the bare mid bay
        porch_z = 1.65
        porch_y = -0.16
        porch_fx = sf.flank_x(st, porch_z, porch_y)
        hw.work_porch(parts, glow, 'frigate.work-porch-port',
                      (-porch_fx, porch_y, porch_z), side=-1.0,
                      length=2.45, height=1.35, depth=0.90,
                      hull_mat=hull_mat, glow_mat=glow_mat, detail=detail)

        # Human-scale beveled clamp-on supply lockers below the armor belt
        l_cy = -1.26
        for li, (side, sign, lz, lrole) in enumerate((
            ('stbd',  1.0, -6.40, A),
            ('port', -1.0, -6.40, D),
            ('stbd',  1.0, -1.80, D),
            ('port', -1.0, -1.80, A),
            ('stbd',  1.0,  3.85, A),
            ('port', -1.0,  3.85, D),
        )):
            if detail == 2 and li in (2, 3):
                continue
            fx = sf.flank_x(st, lz, l_cy)
            lx = sign * (fx + 0.18 + sf.SUPPLY_LOCKER[0] * 0.5)
            hw.supply_locker(parts, 'frigate.locker.%s.%02d' % (side, li),
                             (lx, l_cy, lz), sign, fx,
                             hull_mat, detail, role=lrole)

        # Safety handrails along command deck and mid working deck
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.handrail(parts, 'frigate.cmd-rail.%s' % side,
                         (sign * cab_hw * 0.88, cab_y + cab_h - 0.04, cab_z),
                         hull_mat, length=cab_len * 0.86, axis='z', posts=5)
            for rl_z, rtag in ((-6.05, 'fwd'), (1.85, 'aft')):
                kit.handrail(parts, 'frigate.keel-rail.%s.%s' % (rtag, side),
                             (sign * sf.flat_half(st, rl_z) * 0.90,
                              sf.top_y(st, rl_z, 0.0) - 0.04, rl_z),
                             hull_mat, length=2.80, axis='z', posts=5)

        # Recessed warm cabin windows along Command Deckhouse & Town A Habitation
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.recessed_window_bank(parts, glow, 'frigate.cmd-win.%s' % side,
                                    (sign * (cab_hw + 0.19),
                                     cab_y + cab_h * 0.52, cab_z),
                                    count=7, spacing=sf.PORT_SPACING,
                                    face='x' if sign > 0 else '-x',
                                    hull_mat=hull_mat, glow_mat=glow_mat,
                                    detail=detail, pane_w=0.22, pane_h=0.15)
            hw.recessed_window_bank(parts, glow, 'frigate.town-A-win.%s' % side,
                                    (sign * (ma_hw + 0.02),
                                     ma_y + ma_h * 0.52, ma_z),
                                    count=8, spacing=sf.PORT_SPACING,
                                    face='x' if sign > 0 else '-x',
                                    hull_mat=hull_mat, glow_mat=glow_mat,
                                    detail=detail, pane_w=0.22, pane_h=0.16)

        # Navigation markers at bow, module boundaries, and aft keel shoulder
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            for mz, mtag in ((-12.40, 'bow'), (-3.65, 'mid'), (4.85, 'aft')):
                my = 0.20 if mz > -10 else -0.25
                mx = sf.flank_x(st, mz, my) + 0.08
                kit.box(parts, 'frigate.nav-well.%s.%s' % (mtag, side),
                        kit.ROLE_RECESS,
                        (sign * (mx - 0.04), my, mz),
                        (0.18, 0.18, 0.20), hull_mat)
                nl = kit.box(glow, 'frigate.navigation-light.%s.%s' % (mtag, side),
                             kit.ROLE_RECESS,
                             (sign * mx, my, mz), sf.MARKER_LAMP, glow_mat)
                hw.glow_tag(nl)

    # ── 7. Heavy open sound frame & 6 hollow glowing stern drives (3x2) ──────
    frame_z0 = 6.90
    frame_z1 = 10.10
    hw.sound_frame(parts, 'frigate.frame',
                   z0=frame_z0, z1=frame_z1,
                   frame_x=1.48, frame_y=0.92, center_y=-0.34,
                   spar_r=0.19, hull_mat=hull_mat, detail=detail,
                   hoops=2, asym_brace=True, tank_r=0.0)

    # Broad swept flat radiator wings & chamfered drive block with 6 hollow drives
    hw.drive_block(parts, glow, 'frigate.drive',
                   loc=(0.0, -0.34, 12.40),
                   half_w=2.58, half_h=1.82, length=4.60,
                   nozzles=6, hull_mat=hull_mat, glow_mat=glow_mat,
                   detail=detail,
                   rad_span=3.65, rad_len=5.10, rad_t=0.26,
                   accent_patch=True)
