"""Hollow Reach orbital station — Shrouded Deep-Rim Listening Outpost.

Aesthetic harmony: scripts/ship_skins/hollow.py
  - Dark sealed purple-gray hull:  #4A4054 / #362E3E
  - Dusk-mauve armor wrap plates:  #7B6B8C / #645674
  - Desaturated blue-gray dishes:  #5A697A / #465363
  - Shadowed shutter recesses:     #1E1924
  - Buried quiet mauve lanterns:   #B69EC8 / #8E74A8

Architectural composition (low-signature shrouded deep-rim watch-keep,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Faceted dark purple-gray Octagonal Watch-Bunker draped in overlapping
     angled Dusk-Mauve Wrap-Panel Shrouds & quiet horizontal louver shutters.
  2. 4 Cantilevered Concave Desaturated-Blue Deep-Space Listening Dish Ears
     tilted outward at 45/135/225/315 deg to scan the outer rim silently.
  3. Shrouded Recessed Docking Sleeves hiding dim buried mauve approach
     lanterns deep inside armored cowls (never broadcasting openly).
  4. Tapered Stealth Sensor Mast & Needle Array rising to y = 30.6 (beacon 31).
  5. Ventral Armored Cold-Sink Keel & Silent Cooling Vanes down to y = -21.5.
  6. Rotating subassembly (RIMWARD_RING_GROUP at y = 11.4, r = 9.8): silent
     Passive Listening Dish & Baffle Ring revolving slowly around upper spire.
"""
import math
import station_kit as sk

HULL_DARK  = '#372F40'
HULL_MAIN  = '#4B4156'
MAUVE_WRAP = '#7C6C8E'
MAUVE_DIM  = '#625472'
DISH_BLUE  = '#5B6A7C'
DISH_DARK  = '#435060'
RECESS     = '#1C1822'
LANTERN    = '#B8A0CC'
LANTERN_LO = '#8E76A6'
GLAZE_DUSK = '#504262'


def _listening_dish(hull, glow, mats, name, base_loc, yaw_rad, radius, detail=3):
    """Cantilevered concave desaturated-blue deep-rim listening dish ear."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    dx, dz = math.cos(yaw_rad), math.sin(yaw_rad)
    # Armored boom arm extending outward
    arm_end = (bx + dx * 6.4, by + 1.2, bz + dz * 6.4)
    sk.strut(hull, f'{name}-boom', (bx, by, bz), arm_end, 1.35, hmat, color=HULL_DARK, sides=6)
    sk.box(hull, f'{name}-shroud', ((bx + arm_end[0]) * 0.5, by + 0.5, (bz + arm_end[2]) * 0.5),
           (5.2, 2.0, 2.2), hmat, color=MAUVE_WRAP, bevel=0.14, rot_y=-yaw_rad)
    # Tilted faceted parabolic dish ear
    dish_loc = (arm_end[0] + dx * 1.4, arm_end[1] + 0.8, arm_end[2] + dz * 1.4)
    sk.prism(hull, f'{name}-back', dish_loc, radius * 0.96, radius * 0.55, 1.4,
             12 if detail >= 2 else 8, hmat, color=DISH_DARK, bevel=0.10,
             rot_euler=(math.radians(65), 0.0, -yaw_rad + math.pi * 0.5))
    sk.prism(hull, f'{name}-face', (dish_loc[0] + dx * 0.45, dish_loc[1] + 0.35, dish_loc[2] + dz * 0.45),
             radius * 0.86, radius * 0.42, 0.55, 12 if detail >= 2 else 8, hmat,
             color=DISH_BLUE, rot_euler=(math.radians(65), 0.0, -yaw_rad + math.pi * 0.5))
    # Central passive feed-horn needle & quiet buried sensor spark
    tip = (dish_loc[0] + dx * 3.4, dish_loc[1] + 1.8, dish_loc[2] + dz * 3.4)
    sk.strut(hull, f'{name}-horn', dish_loc, tip, 0.36, hmat, color=MAUVE_DIM, sides=6)
    sk.box(glow, f'{name}-pip', tip, (0.34, 0.34, 0.34), gmat, color=LANTERN_LO)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. FACETED SEALED WATCH-BUNKER & DUSK-MAUVE WRAP-PANEL SHROUDS
    # =========================================================================
    sk.prism(hull, 'bunker-base', (0.0, -1.0, 0.0), 11.4, 12.6, 6.8, 8, hmat,
             color=HULL_MAIN, bevel=0.32, segments=2 if detail >= 3 else 1)
    sk.prism(hull, 'bunker-upper', (0.0, 4.6, 0.0), 10.6, 8.2, 5.4, 8, hmat,
             color=HULL_DARK, bevel=0.28, segments=2 if detail >= 3 else 1)
    sk.prism(hull, 'bunker-crown', (0.0, 8.4, 0.0), 7.6, 5.2, 2.8, 8, hmat,
             color=MAUVE_DIM, bevel=0.20)

    # 8 Overlapping Angled Dusk-Mauve Wrap-Panel Armor Shrouds around the bunker
    for i in range(8):
        th = (math.pi / 4.0) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.box(hull, f'wrap-panel-{i}', (cx * 11.8, 1.4, cz * 11.8), (2.0, 7.6, 6.4),
               hmat, color=MAUVE_WRAP if i % 2 == 0 else MAUVE_DIM,
               bevel=0.22, rot_y=-th)
        # Layered horizontal armor louver bars shielding each shutter
        for lv in (-1.6, 0.0, 1.6):
            sk.box(hull, f'wrap-louver-{i}-{lv:.1f}', (cx * 12.88, 1.4 + lv, cz * 12.88),
                   (0.32, 0.36, 4.6), hmat, color=HULL_DARK, bevel=0.05, rot_y=-th)
        # Quiet louvered recessed shutter slit & buried dim mauve watch-lantern
        sk.box(hull, f'shutter-{i}', (cx * 12.65, 1.4, cz * 12.65), (0.55, 4.6, 2.8),
               hmat, color=RECESS, rot_y=-th)
        sk.box(glaze, f'shutter-gz-{i}', (cx * 12.82, 1.4, cz * 12.82), (0.12, 3.6, 1.8),
               zmat, color=GLAZE_DUSK, rot_y=-th)
        sk.box(glow, f'lantern-{i}', (cx * 12.90, 1.4, cz * 12.90), (0.10, 1.6, 0.72),
               gmat, color=LANTERN if i % 2 == 0 else LANTERN_LO, rot_y=-th)
        # Upper slanted stealth brow plate overhanging each bunker facet
        sk.box(hull, f'brow-{i}', (cx * 9.8, 6.4, cz * 9.8), (2.4, 2.2, 5.2),
               hmat, color=DISH_DARK if i % 2 == 0 else MAUVE_DIM,
               bevel=0.14, rot_y=-th)

    # Upper tapered stealth mast rising through rotating dish ring to y = 30.6
    sk.prism(hull, 'mast-base', (0.0, 12.8, 0.0), 4.2, 2.8, 6.8, 8, hmat,
             color=HULL_MAIN, bevel=0.16)
    sk.prism(hull, 'mast-collar', (0.0, 12.8, 0.0), 3.8, 3.8, 0.95, 8, hmat, color=MAUVE_WRAP)
    sk.prism(hull, 'mast-midband', (0.0, 16.0, 0.0), 3.0, 3.0, 0.85, 8, hmat, color=DISH_DARK)
    sk.prism(hull, 'mast-upper', (0.0, 19.2, 0.0), 2.6, 1.5, 6.6, 8, hmat,
             color=HULL_DARK, bevel=0.12)
    sk.prism(hull, 'mast-collar2', (0.0, 19.2, 0.0), 2.3, 2.3, 0.75, 8, hmat, color=DISH_BLUE)
    sk.window_band_radial(glow, 'mast-w', 16.5, 2.82, 8, 0.65, 0.45, 0.16, gmat, LANTERN)
    sk.spire_mast(hull, glow, 'hollow-needle', (0.0, 22.4, 0.0), 8.2, 1.15,
                  hmat, gmat, HULL_DARK, MAUVE_WRAP, LANTERN, detail=detail)

    # =========================================================================
    # 2. 4 CANTILEVERED LISTENING DISH EARS (diagonals) + 4 SHROUDED DOCK COWLS
    # =========================================================================
    for i in range(4):
        th_d = (math.pi * 0.5) * i + math.pi * 0.25
        _listening_dish(hull, glow, mats, f'dish-{i}',
                        (math.cos(th_d) * 11.4, 2.6, math.sin(th_d) * 11.4),
                        th_d, 4.6, detail=detail)

        # Cardinal Shrouded Armored Docking Cowls (0, 90, 180, 270 deg, to r = 24.8)
        th_c = (math.pi * 0.5) * i
        cx, cz = math.cos(th_c), math.sin(th_c)
        sk.box(hull, f'cowl-arm-{i}', (cx * 17.5, -1.4, cz * 17.5), (12.2, 4.0, 5.2),
               hmat, color=HULL_DARK, bevel=0.22, rot_y=-th_c)
        sk.box(hull, f'cowl-wrap-{i}', (cx * 17.5, 0.8, cz * 17.5), (10.6, 1.1, 5.8),
               hmat, color=MAUVE_WRAP, bevel=0.14, rot_y=-th_c)
        for ri, rr in enumerate((14.2, 17.8, 21.4)):
            sk.box(hull, f'cowl-rib-{i}-{ri}', (cx * rr, -1.4, cz * rr), (1.0, 4.5, 5.8),
                   hmat, color=DISH_BLUE if ri == 2 else MAUVE_DIM, bevel=0.08, rot_y=-th_c)
        sk.box(hull, f'cowl-bay-{i}', (cx * 23.4, -1.4, cz * 23.4), (1.2, 2.4, 3.2),
               hmat, color=RECESS, rot_y=-th_c)
        sk.box(glow, f'cowl-lit-{i}', (cx * 23.6, -1.4, cz * 23.6), (0.18, 1.2, 2.2),
               gmat, color=LANTERN, rot_y=-th_c)
        # Side quiet navigation slits along docking cowls
        for side in (-1.0, 1.0):
            px, pz = -cz, cx
            sk.window_strip_line(glow, f'cowl-slit-{i}-{int(side)}',
                                 (cx * 14.5 + px * 2.75 * side, -1.4, cz * 14.5 + pz * 2.75 * side),
                                 (cx * 20.5 + px * 2.75 * side, -1.4, cz * 20.5 + pz * 2.75 * side),
                                 3, 0.9, 0.42, 0.14, gmat, LANTERN_LO, rot_y=-th_c)

    # =========================================================================
    # 3. VENTRAL COLD-SINK KEEL & RADIATOR SHROUD FINS (down to y = -21.5)
    # =========================================================================
    sk.prism(hull, 'ventral-t1', (0.0, -6.8, 0.0), 7.6, 10.6, 5.8, 8, hmat,
             color=HULL_DARK, bevel=0.24)
    sk.prism(hull, 'ventral-t2', (0.0, -12.6, 0.0), 4.6, 6.8, 6.6, 8, hmat,
             color=HULL_MAIN, bevel=0.18)
    sk.prism(hull, 'ventral-band', (0.0, -12.6, 0.0), 6.0, 6.0, 0.85, 8, hmat, color=MAUVE_WRAP)
    sk.prism(hull, 'ventral-t3', (0.0, -18.0, 0.0), 1.6, 4.0, 5.2, 8, hmat,
             color=HULL_DARK, bevel=0.12)
    sk.prism(glow, 'ventral-lamp', (0.0, -21.0, 0.0), 0.72, 0.72, 0.60, 8, gmat, color=LANTERN_LO)
    # 4 vertical cold-sink radiator shroud fins bracing ventral keel
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        sk.box(hull, f'sink-fin-{i}', (math.cos(th) * 7.4, -11.5, math.sin(th) * 7.4),
               (5.2, 9.6, 0.65), hmat, color=DISH_DARK, bevel=0.08, rot_y=-th)
        sk.box(hull, f'sink-rib-{i}', (math.cos(th) * 7.8, -11.5, math.sin(th) * 7.8),
               (5.6, 1.2, 1.15), hmat, color=MAUVE_DIM, bevel=0.08, rot_y=-th)

    # =========================================================================
    # 4. ROTATING PASSIVE SENSOR BAFFLE RING (RIMWARD_RING_GROUP at y = 11.4)
    # =========================================================================
    ring_y = 11.4
    ring_r = 9.8
    sk.ring_tube(rhull, 'pass-hub', (0.0, 0.0, 0.0), 4.0, 0.9, 1.0, hmat,
                 color=HULL_DARK, segs=16, bevel=0.12)
    sk.ring_tube(rhull, 'pass-ring', (0.0, 0.0, 0.0), ring_r, 1.55, 1.15, hmat,
                 color=MAUVE_DIM, segs=24 if detail >= 2 else 12, bevel=0.14)
    sk.ring_tube(rhull, 'pass-ring-top', (0.0, 0.64, 0.0), ring_r, 0.95, 0.26, hmat,
                 color=DISH_BLUE, segs=24 if detail >= 2 else 12)
    for i in range(4):
        th = (math.pi * 0.5) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.strut(rhull, f'pass-sp-a-{i}', (cx * 3.8, 0.0, cz * 3.8),
                 (cx * 6.6, 0.0, cz * 6.6), 0.56, hmat, color=HULL_DARK, sides=6)
        sk.strut(rhull, f'pass-sp-b-{i}', (cx * 6.6, 0.0, cz * 6.6),
                 (cx * (ring_r - 0.5), 0.0, cz * (ring_r - 0.5)), 0.52, hmat, color=HULL_DARK, sides=6)
        sk.box(rhull, f'pass-sp-col-{i}', (cx * 6.6, 0.0, cz * 6.6), (1.3, 1.25, 1.5),
               hmat, color=MAUVE_WRAP, bevel=0.10, rot_y=-th)
        sk.box(rhull, f'pass-ear-{i}', (cx * (ring_r + 1.1), 0.2, cz * (ring_r + 1.1)),
               (1.8, 2.6, 3.2), hmat, color=DISH_BLUE, bevel=0.14, rot_y=-th)
        sk.box(rglow, f'pass-lit-{i}', (cx * (ring_r + 2.05), 0.2, cz * (ring_r + 2.05)),
               (0.14, 0.85, 1.6), gmat, color=LANTERN, rot_y=-th)
        # Diagonal secondary stealth baffle pods between main ears
        th_b = th + math.pi * 0.25
        sk.box(rhull, f'pass-baf-{i}', (math.cos(th_b) * (ring_r + 0.7), 0.0, math.sin(th_b) * (ring_r + 0.7)),
               (1.2, 1.6, 2.4), hmat, color=MAUVE_WRAP, bevel=0.10, rot_y=-th_b)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
