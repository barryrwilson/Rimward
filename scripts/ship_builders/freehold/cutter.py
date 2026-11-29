"""Freehold Compact — CUTTER, the lane-keeper (Pass C overhaul).

Bible §4.3: "a practical rescue and patrol boat with a wide forward airlock,
tow winch, floodlights, medical compartment, and clamp-on supply lockers."

Closest direct hero realization of docs/FactionExamples/03-freehold-compact-ship.png:
  - Broad, chunky, friendly working hull with weathered-cream main flank
    cladding, barn-red bow cheek armor & aft quarters, and faded slate-blue
    midship replacement panels.
  - Working rescue bow platform: wide forward rescue airlock in a fender
    ring, lower tubular push-bumper with corner headlights, tow-winch drum,
    mooring bollards, and deck handrails.
  - Panoramic raked greenhouse bridge behind crisp dark mullions, backed by
    a raised arch-ribbed barrel-roof medical greenhouse, parabolic comms
    dish mast, and a compact dorsal militia patrol turret.
  - Starboard external open utility/winch porch with stowed crates & drums
    and warm overhead work lamp; port clamp-on beveled supply lockers;
    underslung smooth cylindrical belly water tank with barn-red straps.
  - Exposed open sound frame with crossed yard bracing, swept flat radiators,
    and 4 hollow torus-bezeled glowing amber stern drive nozzles (2x2).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


def _cutter_stations():
    """Eleven-station lane-keeper rescue/patrol loft (nose -4.78, transom +1.76)."""
    return [
        sf.fair(-4.78, 1.24, 0.56, -0.18, k=0.34),  # wide rescue bow platform
        sf.fair(-4.20, 1.48, 0.62, -0.16, k=0.34),  # foredeck winch bay
        sf.fair(-3.45, 1.68, 0.70, -0.12, k=0.34),  # bow/bridge transition
        sf.fair(-2.65, 1.80, 0.94, -0.02, k=0.34),  # greenhouse cheek shoulder
        sf.fair(-1.75, 1.86, 1.12,  0.04, k=0.34),  # main cabin body
        sf.fair(-0.75, 1.86, 1.16,  0.06, k=0.34),  # midship medical bay
        sf.fair( 0.20, 1.78, 1.12,  0.04, k=0.34),  # aft cabin body
        sf.fair( 0.95, 1.54, 0.94,  0.00, k=0.34),  # aft quarter taper
        sf.fair( 1.42, 1.16, 0.72, -0.04, k=0.34),  # transom collar approach
        sf.fair( 1.76, 0.88, 0.56, -0.06, k=0.34),  # transom bulkhead
    ]


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Freehold Compact Lane-Keeper Cutter."""
    _ = (l, b, h)
    H = kit.ROLE_HULL     # barn red
    D = kit.ROLE_ARMOUR   # weathered cream
    A = kit.ROLE_ACCENT   # faded slate blue
    T = kit.ROLE_TRIM     # bare structural alloy
    segs = 2 if detail >= 3 else 1
    bev = 0.05 if detail >= 2 else 0.02

    st = _cutter_stations()

    # ── 1. Primary lofted hull, forefoot & landing skid (detail 0+) ──────────
    kit.hull_loft(parts, 'cutter.hull', H, st, hull_mat)

    kit.wedge(parts, 'cutter.forefoot', H,
              (0.0, -0.78, -4.12), (0.98, 0.38, 1.38),
              hull_mat, taper=(0.18, 0.42), bevel=0.03)

    kit.taper_block(parts, 'cutter.keel-skid', D,
                    (0.0, -1.16, -0.35), (1.18, 0.22, 3.60),
                    hull_mat, front=(0.56, 0.48), back=(0.72, 0.58),
                    bevel=0.03)

    # Structural bulkhead collars separating bow work deck / bridge / mid / aft
    if detail >= 1:
        hw.bulkhead_collar(parts, 'cutter.collar.bow', st, -3.15,
                           depth=0.26, proud=0.075, hull_mat=hull_mat,
                           detail=detail, role=H)
        hw.bulkhead_collar(parts, 'cutter.collar.mid', st, -0.92,
                           depth=0.24, proud=0.070, hull_mat=hull_mat,
                           detail=detail, role=T)
        hw.bulkhead_collar(parts, 'cutter.collar.aft', st, 0.78,
                           depth=0.24, proud=0.070, hull_mat=hull_mat,
                           detail=detail, role=H)

    # ── 2. Panoramic greenhouse bridge + barrel medical greenhouse (detail 0+)
    bridge_y = min(sf.top_y(st, z, 0.0) for z in (-2.55, -1.75, -0.95))
    hw.greenhouse_canopy(parts, glow, 'cutter.bridge',
                         (0.0, bridge_y - 0.14, -1.85),
                         width=2.48, height=1.02, length=2.24,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         rake=0.50, mullions=5,
                         roof_role=D, sill_role=H, side_glass=True)

    # Raised medical compartment & smooth arch-ribbed barrel greenhouse roof
    med_z = 0.02
    med_len = 2.02
    med_y = min(sf.top_y(st, z, 0.0) for z in (-0.85, 0.02, 0.85)) - 0.08
    med_hw = min(sf.flat_half(st, z) for z in (-0.85, 0.02, 0.85)) * 0.92
    med_h = 0.62
    kit.chamfer_block(parts, 'cutter.medical-house', D,
                      (0.0, med_y + med_h * 0.5, med_z),
                      (med_hw * 2.0, med_h, med_len),
                      hull_mat, chamfer=0.18, bevel=bev)
    hw.barrel_greenhouse(parts, glow, 'cutter.med-greenhouse',
                         (0.0, med_y + med_h + 0.12, med_z),
                         radius=med_hw * 0.68, length=med_len * 1.04,
                         hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                         ribs=4, role=D, rib_role=H, skylight_rows=3)

    # ── 3. Bow rescue airlock, fender ring, push-bumper & headlights ─────────
    bow_z = st[0][0]
    bow_hw, bow_hh, bow_yo, _ = sf.section(st, bow_z)
    fender_r = min(bow_hh * 0.84, bow_hw * 0.44)
    kit.torus(parts, 'cutter.bow-fender', D,
              (0.0, bow_yo + 0.06, bow_z - 0.18),
              fender_r, 0.12, hull_mat, rotation=sf.CYL_ALONG_Z)
    for si, (sx, sy) in enumerate(((-0.72, -0.60), (0.72, -0.60),
                                   (-0.72,  0.60), (0.72,  0.60))):
        kit.strut(parts, 'cutter.fender-stay.%d' % si, T,
                  (fender_r * sx, bow_yo + 0.06 + fender_r * sy, bow_z + 0.14),
                  (fender_r * sx, bow_yo + 0.06 + fender_r * sy, bow_z - 0.18),
                  hull_mat, radius=0.052, vertices=8)

    if detail >= 1:
        hw.bow_bumper(parts, glow, 'cutter.bumper',
                      bow_z=bow_z, bow_y=bow_yo,
                      half_w=bow_hw * 0.96, half_h=bow_hh,
                      hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                      tube_r=0.065, lamps=True)

        # Underslung cylindrical water tank beneath the midship belly
        hw.underslung_tank(parts, 'cutter.belly-tank',
                           (0.0, -1.28, -0.68),
                           radius=0.38, length=2.10,
                           hull_mat=hull_mat, detail=detail,
                           tank_role=D, strap_role=H, straps=3)

    # ── 4. Concept-art three-tone beveled flank cladding (detail 1+) ─────────
    # Red bow shoulders -> weathered cream fwd flank -> faded blue mid panel ->
    # weathered cream aft flank -> red aft quarter!
    if detail >= 1:
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            panels = (
                (-4.02, 1.12, 0.62, H),   # barn-red bow cheek armor
                (-2.45, 1.24, 0.86, D),   # weathered cream bridge flank
                (-1.12, 1.26, 0.92, A if side == 'stbd' else D),  # faded blue patch
                ( 0.12, 1.14, 0.88, D if side == 'stbd' else A),  # asymmetric blue
                ( 1.05, 0.78, 0.66, H),   # barn-red aft quarter
            )
            for pi, (pz, plen, ph, prole) in enumerate(panels):
                py = 0.04 if pz > -3.2 else -0.14
                fx = sf.flank_x(st, pz, py)
                kit.box(parts, 'cutter.cladding.%s.%02d' % (side, pi), prole,
                        (sign * (fx + 0.02), py, pz),
                        (0.24, ph, plen), hull_mat, bevel=bev, segments=segs)

            # Lower hull rub-rail strakes
            if detail >= 2:
                for si, sz in enumerate((-2.45, -1.12, 0.12)):
                    ey = -0.56
                    fx = sf.flank_x(st, sz, ey)
                    kit.cyl(parts, 'cutter.rubrail.%s.%02d' % (side, si), T,
                            (sign * (fx + 0.05), ey, sz),
                            0.068, 1.22, hull_mat,
                            rotation=sf.CYL_ALONG_Z, vertices=10)

        # Clean beveled foredeck working platform planking
        for pi, pz in enumerate((-4.35, -3.80, -3.28)):
            dy = sf.top_y(st, pz, 0.0)
            fw = sf.flat_half(st, pz) * 1.62
            kit.box(parts, 'cutter.foredeck.%02d' % pi, T,
                    (0.0, dy - 0.01, pz), (fw, 0.12, 0.48),
                    hull_mat, bevel=0.022, segments=segs)

    # ── 5. Rescue equipment, porch, turret, comms dish & windows (detail 2+) ─
    if detail >= 2:
        # Bow rescue airlock inside fender ring
        kit.rescue_hatch(parts, glow, 'cutter.bow-airlock',
                         (0.0, bow_yo + 0.06, bow_z + sf.AIRLOCK[2] * 0.45),
                         hull_mat, glow_mat, sf.AIRLOCK, face='-z')

        # Heavy tow winch drum + bearings + mooring bollards on foredeck
        wz = -3.72
        wy = sf.top_y(st, wz, 0.0)
        kit.cyl(parts, 'cutter.tow-winch', D,
                (0.0, wy + 0.24, wz), 0.24, 0.92, hull_mat,
                rotation=sf.CYL_ALONG_X, vertices=16 if detail >= 3 else 12)
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, 'cutter.winch-bearing.%s' % side, T,
                    (sign * 0.50, wy + 0.14, wz), (0.14, 0.48, 0.34),
                    hull_mat, bevel=0.028, segments=segs)
            bz = -4.32
            kit.cyl(parts, 'cutter.bollard.%s' % side, T,
                    (sign * sf.flat_half(st, bz) * 0.62,
                     sf.top_y(st, bz, 0.0) + 0.12, bz),
                    0.08, 0.28, hull_mat, vertices=12)
            # Foredeck safety handrails
            rz = -3.85
            kit.handrail(parts, 'cutter.foredeck-rail.%s' % side,
                         (sign * sf.flat_half(st, rz) * 0.88,
                          sf.top_y(st, rz, 0.0) - 0.03, rz),
                         hull_mat, length=1.68, axis='z', posts=5)

        # Starboard external work/winch porch (direct homage to concept art!)
        porch_z = -0.30
        porch_y = -0.18
        porch_fx = sf.flank_x(st, porch_z, porch_y)
        hw.work_porch(parts, glow, 'cutter.work-porch',
                      (porch_fx, porch_y, porch_z), side=1.0,
                      length=1.42, height=0.82, depth=0.58,
                      hull_mat=hull_mat, glow_mat=glow_mat, detail=detail)

        # Port & aft-stbd clamp-on beveled supply lockers
        l_cy = -0.58
        for lname, sign, lz, lrole in (
            ('cutter.locker.port-fwd', -1.0, -1.65, A),
            ('cutter.locker.port-aft', -1.0, -0.35, D),
            ('cutter.locker.stbd-fwd',  1.0, -1.85, A),
        ):
            fx = sf.flank_x(st, lz, l_cy)
            lx = sign * (fx + 0.12 + sf.SUPPLY_LOCKER[0] * 0.5)
            hw.supply_locker(parts, lname, (lx, l_cy, lz),
                             sign, fx, hull_mat, detail, role=lrole)

        # Parabolic comms dish mast & dorsal militia patrol turret side-by-side
        # on the bridge roof (direct homage to 03-freehold-compact-ship.png!)
        hw.comms_dish_mast(parts, glow, 'cutter.comms-mast',
                           (-0.48, bridge_y + 0.80, -1.35),
                           height=0.88, radius=0.058,
                           hull_mat=hull_mat, glow_mat=glow_mat, detail=detail)
        hw.turret_barbette(parts, glow, 'cutter.patrol-turret',
                           (0.32, bridge_y + 0.82, -1.38),
                           radius=0.38, height=0.34,
                           hull_mat=hull_mat, glow_mat=glow_mat, detail=detail,
                           barrels=2, role=D)

        # Recessed warm flank cabin windows behind dark mullions
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            # Forward cabin bank
            wz1 = -2.05
            wy1 = 0.24
            hw.recessed_window_bank(parts, glow, 'cutter.win-fwd.%s' % side,
                                    (sign * (sf.flank_x(st, wz1, wy1) + 0.12), wy1, wz1),
                                    count=3, spacing=sf.PORT_SPACING,
                                    face='x' if sign > 0 else '-x',
                                    hull_mat=hull_mat, glow_mat=glow_mat,
                                    detail=detail, pane_w=0.22, pane_h=0.15)
            # Aft cabin bank (port side gets full bank; stbd aft of porch)
            wz2 = 0.22 if sign < 0 else 0.72
            n2 = 3 if sign < 0 else 2
            hw.recessed_window_bank(parts, glow, 'cutter.win-aft.%s' % side,
                                    (sign * (sf.flank_x(st, wz2, wy1) + 0.12), wy1, wz2),
                                    count=n2, spacing=sf.PORT_SPACING,
                                    face='x' if sign > 0 else '-x',
                                    hull_mat=hull_mat, glow_mat=glow_mat,
                                    detail=detail, pane_w=0.22, pane_h=0.15)

        # Navigation markers at bow quarters & aft shoulders
        for sign, side in ((-1.0, 'port'), (1.0, 'stbd')):
            for mz, my, mtag in ((-4.15, -0.04, 'bow'), (0.65, 0.84, 'aft')):
                mx = sf.flank_x(st, mz, my) + 0.08
                kit.box(parts, 'cutter.nav-well.%s.%s' % (mtag, side),
                        kit.ROLE_RECESS,
                        (sign * (mx - 0.03), my, mz),
                        (0.14, 0.14, 0.16), hull_mat)
                nl = kit.box(glow, 'cutter.navigation-light.%s.%s' % (mtag, side),
                             kit.ROLE_RECESS,
                             (sign * mx, my, mz), sf.MARKER_LAMP, glow_mat)
                hw.glow_tag(nl)

    # ── 6. Open sound frame & 4 hollow glowing stern drives (detail 0+) ──────
    frame_z0 = 1.76
    frame_z1 = 3.16
    hw.sound_frame(parts, 'cutter.frame',
                   z0=frame_z0, z1=frame_z1,
                   frame_x=0.64, frame_y=0.40, center_y=-0.04,
                   spar_r=0.072, hull_mat=hull_mat, detail=detail,
                   hoops=2, asym_brace=True, tank_r=0.32, tank_role=D)

    # Drive block with swept flat radiator wings & 4 hollow glowing nozzles (2x2)
    hw.drive_block(parts, glow, 'cutter.drive',
                   loc=(0.0, -0.04, 3.90),
                   half_w=0.98, half_h=0.72, length=1.48,
                   nozzles=4, hull_mat=hull_mat, glow_mat=glow_mat,
                   detail=detail,
                   rad_span=1.08, rad_len=1.64, rad_t=0.10,
                   accent_patch=True)
