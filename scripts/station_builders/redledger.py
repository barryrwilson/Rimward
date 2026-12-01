"""Red Ledger orbital station — Fortified Freeport & Captured Refinery Core.

Visual charter: docs/FactionExamples/04-red-ledger-station.png
Palette harmony: scripts/ship_skins/redledger.py
  - Dark captured iron:      #2C282C / #3E393B / #1D1A1E
  - Weathered salvage plate: #644A34 / #825D3D (tarnished copper trim)
  - Asteroid basalt anchor:  #594235 / #443127 / #705442
  - Dried-blood red tally:   #8E2E22 / #6D2118
  - Amber foundry/work glow: #EE9B3E / #FFBE62

Architectural composition (deliberately asymmetric fortified asteroid freeport,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Craggy multi-lobe rusty Asteroid Rock Anchor bolted into the port-aft &
     ventral mass (the signature jagged rock cradle on the left/bottom of art).
  2. Brutalist terraced Dark-Iron Counting-House & Tribute Vault monolith with
     recessed glowing amber foundry decks, dried-red vertical tally scars, and
     a stepped central watch-spire reaching y = 30.6 (flush with beacon 31.0).
  3. Colossal horizontal Captured Refinery Drum bolted across the forward face
     with bold dried-red bands, heavy iron clamp rings, and a recessed glowing
     amber turbine mouth — flanked by a circular armored vault bulkhead hatch.
  4. Sloped heavy dried-red-bordered Armor Buttress Shield on the lower-fore
     starboard flank (signature silhouette anchor from concept art).
  5. Twin massive asymmetric Starboard Grappling / Boarding Claw Booms jutting
     out to x = +29.5 with forked pincer jaws, trusses, copper pistons, and
     amber work lamps.
  6. Cantilevered lower toll & ransom landing aprons on port & starboard flanks.
  7. Rotating subassembly (RIMWARD_RING_GROUP at y = 17.6, r = 5.4): rugged
     salvaged Toll Radar & Tally Carousel spinning cleanly around upper spire.
"""
import math
import station_kit as sk

IRON_BASE   = '#2D292D'
IRON_LIGHT  = '#413C3F'
IRON_DARK   = '#1D1A1E'
RECESS      = '#131114'
SALVAGE     = '#614833'
COPPER_TRIM = '#886140'
TALLY_RED   = '#902F23'
RED_DARK    = '#6C2118'
ROCK_MID    = '#594235'
ROCK_DARK   = '#423026'
ROCK_LIGHT  = '#725643'
GLOW_AMBER  = '#F09B3E'
GLOW_HOT    = '#FFC468'
GLAZE_AMBER = '#6E4624'


def _grapple_boom(hull, glow, mats, name, base_loc, length, jaw_spread, detail=3):
    """Brutal asymmetric Red Ledger forked grappling/boarding claw boom (+X)."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    # Heavy armored shoulder root
    sk.box(hull, f'{name}-root', (bx + 2.0, by, bz), (4.6, 3.2, 3.6), hmat,
           color=IRON_LIGHT, bevel=0.16)
    sk.box(hull, f'{name}-tally', (bx + 2.0, by + 1.66, bz), (3.8, 0.24, 1.4), hmat,
           color=TALLY_RED)
    # Open industrial space-frame boom arm extending out to +X
    arm_end = bx + length * 0.62
    sk.truss_span(hull, f'{name}-truss', (bx + 3.2, by, bz), (arm_end, by, bz),
                  2.4, 2.2, 4, 0.34, hmat, color=IRON_BASE, detail=detail)
    sk.box(hull, f'{name}-spine', ((bx + 3.2 + arm_end) * 0.5, by, bz),
           (arm_end - bx - 2.6, 1.15, 1.45), hmat, color=SALVAGE, bevel=0.10)
    # Copper hydraulic manifold collar at knuckle
    sk.box(hull, f'{name}-knuck', (arm_end + 0.6, by, bz), (2.4, 2.8, 2.9), hmat,
           color=COPPER_TRIM, bevel=0.14)
    sk.box(glow, f'{name}-lamp', (arm_end + 1.2, by + 0.1, bz + 1.52), (1.1, 0.65, 0.18),
           gmat, color=GLOW_HOT)
    sk.box(glow, f'{name}-lamp2', (arm_end + 1.2, by + 0.1, bz - 1.52), (1.1, 0.65, 0.18),
           gmat, color=GLOW_HOT)
    # Forked upper & lower pincer claw jaws
    jaw_len = length * 0.42
    for sign in (-1.0, 1.0):
        # Angled jaw root -> straight hooked claw tip
        j_mid_x = arm_end + jaw_len * 0.58
        j_mid_y = by + sign * (jaw_spread * 0.72)
        j_tip_x = arm_end + jaw_len
        j_tip_y = by + sign * (jaw_spread * 0.52)
        sk.strut(hull, f'{name}-j1-{int(sign)}', (arm_end + 0.8, by + sign * 0.6, bz),
                 (j_mid_x, j_mid_y, bz), 1.05, hmat, color=IRON_LIGHT, sides=6)
        sk.strut(hull, f'{name}-j2-{int(sign)}', (j_mid_x, j_mid_y, bz),
                 (j_tip_x, j_tip_y, bz), 0.85, hmat, color=IRON_DARK, sides=6)
        # Inner red serrated clamp strip + tip floodlight
        sk.box(hull, f'{name}-tooth-{int(sign)}', (j_mid_x + 0.8, j_mid_y - sign * 0.45, bz),
               (2.4, 0.36, 1.1), hmat, color=TALLY_RED)
        sk.box(glow, f'{name}-tipg-{int(sign)}', (j_tip_x + 0.1, j_tip_y, bz),
               (0.45, 0.32, 0.75), gmat, color=GLOW_AMBER)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. CRAGGY CAPTURED ASTEROID ROCK ANCHOR (port-aft & ventral rocky mass)
    # =========================================================================
    rock_lobes = [
        ((-10.5, -2.5, -1.5), 7.6, 6.2, 13.5, 7, ROCK_MID,   0.3),
        ((-15.0,  0.5, -3.5), 5.8, 3.8, 12.2, 6, ROCK_LIGHT, 1.1),
        ((-14.2, -5.8,  2.8), 6.2, 4.6, 10.6, 7, ROCK_DARK,  2.0),
        (( -6.5, -9.8, -2.0), 8.2, 5.4, 11.2, 7, ROCK_MID,   0.8),
        (( -1.2,-14.8, -1.0), 6.4, 2.8,  9.8, 7, ROCK_DARK,  1.6),
        ((  3.8,-11.5, -3.5), 5.6, 3.6,  8.6, 6, ROCK_MID,   2.4),
        ((-11.8,  4.8, -5.2), 4.8, 2.2,  8.8, 6, ROCK_LIGHT, 0.5),
        (( -7.8, -1.5, -7.8), 6.0, 4.2, 10.5, 6, ROCK_DARK,  1.9),
    ]
    for idx, (loc, r1, r2, h, sides, col, ry) in enumerate(rock_lobes):
        sk.prism(hull, f'rock-{idx}', loc, r1, r2, h, sides, hmat,
                 color=col, bevel=0.35, rot_y=ry)
        # Mid-height rock shelf / iron anchor belt so tall basalt boulders stay
        # craggy and structurally locked into the fortress mass
        sk.prism(hull, f'rock-mid-{idx}', loc, (r1 + r2) * 0.54, (r1 + r2) * 0.50,
                 1.6, sides, hmat, color=ROCK_DARK if col != ROCK_DARK else ROCK_MID,
                 bevel=0.22, rot_y=ry + 0.35)
    # Craggy ventral rock point reaching y = -22.2
    sk.prism(hull, 'rock-keel', (-1.5, -19.5, -1.0), 1.8, 4.4, 5.8, 6, hmat,
             color=ROCK_DARK, bevel=0.22, rot_y=0.4)
    sk.prism(hull, 'rock-keel-mid', (-1.5, -17.2, -1.0), 3.8, 4.8, 2.2, 6, hmat,
             color=ROCK_MID, bevel=0.18, rot_y=0.9)
    # Exposed rusty rock crags gripping the starboard-underbelly too
    sk.prism(hull, 'rock-stbd-u', (6.5, -11.4, -2.2), 5.2, 6.2, 5.4, 7, hmat,
             color=ROCK_MID, bevel=0.28, rot_y=1.2)
    sk.prism(hull, 'rock-stbd-l', (3.5, -15.2, 1.2), 4.2, 5.6, 5.0, 6, hmat,
             color=ROCK_DARK, bevel=0.24, rot_y=0.6)

    # =========================================================================
    # 2. MONOLITHIC IRON COUNTING-HOUSE & TRIBUTE VAULT FORTRESS
    # =========================================================================
    # Main brutalist dark-iron citadel block welded right into the asteroid
    sk.box(hull, 'vault-core', (1.2, 0.5, 0.2), (16.5, 16.0, 13.8), hmat,
           color=IRON_BASE, bevel=0.30, segments=2 if detail >= 3 else 1)
    # Stepped starboard high fortress tower (holds the grapple booms)
    sk.box(hull, 'stbd-tower', (8.8, 1.5, 0.8), (7.6, 19.6, 12.2), hmat,
           color=IRON_LIGHT, bevel=0.26, segments=2 if detail >= 3 else 1)
    # Heavy horizontal armored girder belts & vertical buttress ribs wrapping
    # stbd-tower so the starboard face reads as brutalist welded iron armor
    for gy in (-5.6, -1.2, 3.2, 7.6, 10.6):
        sk.box(hull, f'stbd-belt-{int(gy*10)}', (8.8, gy, 0.8), (8.2, 0.85, 12.8),
               hmat, color=IRON_DARK if gy < 3 else SALVAGE, bevel=0.10)
    for gz in (-3.6, -0.4, 4.8):
        sk.box(hull, f'stbd-rib-{int(gz*10)}', (12.65, 1.5, gz), (0.85, 18.4, 1.15),
               hmat, color=IRON_DARK, bevel=0.10)
    # Vertical dried-red tally stripe + copper pipes + glowing work bays on +X face
    sk.box(hull, 'stbd-red-tally', (12.72, 2.2, -2.0), (0.28, 13.8, 1.45), hmat, color=TALLY_RED)
    for py_i, wy in enumerate((-4.2, 1.0, 6.2, 9.2)):
        sk.window_strip_line(glow, f'stbd-w-{py_i}', (12.76, wy, -4.4), (12.76, wy, 5.8),
                             6 if detail >= 2 else 3, 0.16, 0.58, 0.72, gmat, GLOW_AMBER)
    if detail >= 2:
        # Heavy copper pressure pipes & exhaust stacks climbing the starboard wall
        for ci, cz_p in enumerate((-4.6, 5.6)):
            sk.prism(hull, f'stbd-pipe-{ci}', (12.8, 3.5, cz_p), 0.42, 0.42, 16.0,
                     8, hmat, color=COPPER_TRIM)
            for cy_c in (-2.5, 2.5, 7.5):
                sk.prism(hull, f'stbd-pcol-{ci}-{int(cy_c)}', (12.8, cy_c, cz_p),
                         0.58, 0.58, 0.48, 8, hmat, color=IRON_DARK)
    # Tall vertical recessed tally pilaster panels on tower front & back
    for fz in (7.0, -5.4):
        sk.box(hull, f'tally-slab-{int(fz)}', (8.8, 2.5, fz), (4.8, 15.2, 0.55),
               hmat, color=SALVAGE, bevel=0.08)
        sk.box(hull, f'tally-red-l-{int(fz)}', (6.1, 2.5, fz), (0.55, 14.4, 0.62),
               hmat, color=TALLY_RED)
        sk.box(hull, f'tally-red-r-{int(fz)}', (11.5, 2.5, fz), (0.55, 14.4, 0.62),
               hmat, color=TALLY_RED)
    # Upper counting-house crown, rotunda bridge & central beacon tower (y -> 30.6)
    sk.box(hull, 'upper-house', (2.6, 11.4, -0.8), (11.2, 6.2, 9.6), hmat,
           color=IRON_LIGHT, bevel=0.22)
    sk.prism(hull, 'overwatch-rotunda', (-2.8, 13.8, 1.8), 2.8, 2.6, 3.8, 12,
             hmat, color=SALVAGE, bevel=0.12)
    sk.window_band_radial(glow, 'overwatch-w', 14.6, 2.74, 12 if detail >= 2 else 6,
                          0.52, 0.52, 0.16, gmat, GLOW_AMBER)
    # Central stepped command obelisk rising cleanly through rotating radar carousel
    sk.prism(hull, 'ledger-spire-b', (0.0, 15.6, -1.2), 3.6, 2.6, 4.2, 8, hmat,
             color=IRON_BASE, bevel=0.14)
    sk.prism(hull, 'ledger-spire-n', (0.0, 19.2, -1.2), 1.9, 1.4, 4.4, 8, hmat,
             color=IRON_DARK, bevel=0.10)
    sk.prism(hull, 'ledger-spire-red', (0.0, 15.6, -1.2), 3.35, 3.05, 0.65, 8, hmat,
             color=TALLY_RED)
    sk.spire_mast(hull, glow, 'ledger-mast', (0.0, 21.2, -1.2), 9.4, 1.35,
                  hmat, gmat, IRON_BASE, COPPER_TRIM, GLOW_AMBER, detail=detail)
    # Secondary jagged rooftop antenna needles (matching upper skyline of art)
    if detail >= 2:
        for idx, (ax, ay, az, ah) in enumerate(((-6.5, 9.0, -2.5, 7.2), (7.6, 11.2, -1.5, 6.4), (10.2, 11.2, 2.2, 4.8))):
            sk.prism(hull, f'roof-ant-{idx}', (ax, ay + ah * 0.5, az), 0.72, 0.14, ah,
                     6, hmat, color=IRON_LIGHT if idx % 2 == 0 else SALVAGE)
            sk.prism(hull, f'roof-acol-{idx}', (ax, ay + ah * 0.45, az), 0.76, 0.76, 0.35,
                     6, hmat, color=TALLY_RED)

    # =========================================================================
    # 3. COLOSSAL HORIZONTAL CAPTURED REFINERY DRUM (hero centerpiece!)
    # =========================================================================
    drum_loc = (-2.6, 3.0, 9.2)
    sk.cyl_x(hull, 'refinery-drum', drum_loc, 4.1, 11.6, 20 if detail >= 2 else 12,
             hmat, color=IRON_BASE, bevel=0.18)
    # Bold dried-red tally bands painted around the captured refinery barrel
    for dx in (-3.2, -1.2, 0.8):
        sk.cyl_x(hull, f'drum-red-{int(dx*10)}', (drum_loc[0] + dx, drum_loc[1], drum_loc[2]),
                 4.22, 1.15, 20 if detail >= 2 else 12, hmat, color=TALLY_RED)
    for dx in (-4.8, -2.2, 2.2, 4.6):
        sk.cyl_x(hull, f'drum-rib-{int(dx*10)}', (drum_loc[0] + dx, drum_loc[1], drum_loc[2]),
                 4.38, 0.48, 20 if detail >= 2 else 12, hmat, color=COPPER_TRIM)
    # Recessed glowing amber turbine/furnace aperture on starboard end of drum
    sk.cyl_x(hull, 'drum-mouth-rim', (drum_loc[0] + 5.9, drum_loc[1], drum_loc[2]),
             3.45, 1.2, 16, hmat, color=IRON_DARK, bevel=0.14)
    sk.cyl_x(hull, 'drum-mouth-in', (drum_loc[0] + 6.45, drum_loc[1], drum_loc[2]),
             2.65, 0.35, 16, hmat, color=RECESS)
    sk.cyl_x(glow, 'drum-furnace', (drum_loc[0] + 6.58, drum_loc[1], drum_loc[2]),
             2.05, 0.16, 12, gmat, color=GLOW_AMBER)
    # Crossed iron blast bars across glowing drum aperture
    sk.box(hull, 'drum-bar-v', (drum_loc[0] + 6.72, drum_loc[1], drum_loc[2]),
           (0.22, 4.4, 0.38), hmat, color=IRON_DARK)
    sk.box(hull, 'drum-bar-h', (drum_loc[0] + 6.72, drum_loc[1], drum_loc[2]),
           (0.22, 0.38, 4.4), hmat, color=IRON_DARK)
    # Circular armored vault bulkhead hatch mounted right beside the drum (as in art!)
    sk.cyl_z(hull, 'vault-hatch-rim', (5.4, 2.4, 8.2), 2.75, 1.4, 16, hmat,
             color=IRON_LIGHT, bevel=0.12)
    sk.cyl_z(hull, 'vault-hatch-in', (5.4, 2.4, 8.85), 2.05, 0.35, 16, hmat, color=SALVAGE)
    sk.cyl_z(hull, 'vault-hatch-hub', (5.4, 2.4, 9.05), 0.72, 0.30, 10, hmat, color=COPPER_TRIM)

    # Multi-tier recessed glowing amber foundry windows directly beneath refinery drum
    for row_i, wy in enumerate((-2.4, -4.0, -5.6)):
        sk.box(hull, f'foundry-rec-{row_i}', (-2.2, wy, 7.15), (9.8, 1.05, 0.6), hmat, color=RECESS)
        sk.box(glaze, f'foundry-gz-{row_i}', (-2.2, wy, 7.36), (9.2, 0.76, 0.12), zmat, color=GLAZE_AMBER)
        sk.window_strip_line(glow, f'foundry-w-{row_i}', (-6.4, wy, 7.46), (2.0, wy, 7.46),
                             9 if detail >= 2 else 4, 0.62, 0.48, 0.14, gmat, GLOW_AMBER)
    # Aft & flank utility window rows
    sk.window_strip_line(glow, 'aft-w1', (-4.5, 4.0, -6.82), (4.5, 4.0, -6.82),
                         6 if detail >= 2 else 3, 0.85, 0.55, 0.16, gmat, GLOW_AMBER)
    sk.window_strip_line(glow, 'aft-w2', (-4.5, -1.5, -6.82), (4.5, -1.5, -6.82),
                         6 if detail >= 2 else 3, 0.85, 0.55, 0.16, gmat, GLOW_AMBER)

    # =========================================================================
    # 4. SIGNATURE SLOPED RED-BORDERED ARMOR BUTTRESS SHIELD (lower fore-right)
    # =========================================================================
    sk.box(hull, 'shield-buttress', (6.8, -5.8, 8.8), (6.4, 11.4, 3.8), hmat,
           color=SALVAGE, bevel=0.28, rot_euler=(math.radians(-16), 0.0, 0.0))
    sk.box(hull, 'shield-red-l', (3.6, -5.8, 9.4), (0.85, 11.0, 3.6), hmat,
           color=TALLY_RED, bevel=0.10, rot_euler=(math.radians(-16), 0.0, 0.0))
    sk.box(hull, 'shield-red-r', (10.0, -5.8, 9.4), (0.85, 11.0, 3.6), hmat,
           color=TALLY_RED, bevel=0.10, rot_euler=(math.radians(-16), 0.0, 0.0))
    sk.box(hull, 'shield-red-top', (6.8, -0.3, 7.8), (6.8, 0.95, 3.6), hmat,
           color=TALLY_RED, bevel=0.08, rot_euler=(math.radians(-16), 0.0, 0.0))

    # =========================================================================
    # 5. TWIN MASSIVE STARBOARD GRAPPLING / BOARDING CLAW BOOMS (to x = +29.5!)
    # =========================================================================
    _grapple_boom(hull, glow, mats, 'claw-upper', (11.6, 5.4, 1.4), 16.8, 2.8, detail=detail)
    _grapple_boom(hull, glow, mats, 'claw-lower', (11.6, -2.2, 2.4), 17.6, 4.0, detail=detail)
    # Vertical armored tie column bracing upper and lower claw booms together
    sk.strut(hull, 'claw-tie', (17.2, -1.8, 2.0), (17.2, 5.0, 1.6), 0.85, hmat, color=IRON_DARK, sides=6)

    # =========================================================================
    # 6. CANTILEVERED TOLL & RANSOM DOCKING APRONS
    # =========================================================================
    # Starboard-lower toll apron + structural support ribs
    sk.box(hull, 'stbd-apron', (15.5, -8.8, 4.2), (10.8, 1.4, 8.2), hmat,
           color=IRON_BASE, bevel=0.16)
    for ax in (12.5, 16.0, 19.4):
        sk.box(hull, f'stbd-ap-rib-{int(ax)}', (ax, -9.4, 4.2), (0.85, 1.6, 8.5),
               hmat, color=IRON_DARK, bevel=0.08)
    sk.box(glow, 'stbd-apron-g', (17.5, -8.0, 4.2), (5.2, 0.20, 4.2), gmat, color=GLOW_AMBER)
    # Port-fore rockside toll pier (far-left flat dock in concept art)
    sk.box(hull, 'port-pier', (-21.2, -6.2, 3.2), (11.4, 1.8, 5.8), hmat,
           color=IRON_LIGHT, bevel=0.16)
    for px in (-17.8, -21.2, -24.6):
        sk.box(hull, f'port-pr-rib-{int(-px)}', (px, -6.2, 3.2), (0.95, 2.2, 6.2),
               hmat, color=SALVAGE, bevel=0.08)
    sk.box(hull, 'port-pier-link', (-15.0, -6.2, 3.0), (6.0, 2.8, 5.2), hmat,
           color=IRON_DARK, bevel=0.12)
    sk.box(glow, 'port-pier-lit', (-24.8, -5.2, 3.2), (3.6, 0.22, 3.8), gmat, color=GLOW_AMBER)

    # =========================================================================
    # 7. ROTATING TOLL RADAR & TALLY CAROUSEL (RIMWARD_RING_GROUP at y = 17.6)
    # =========================================================================
    ring_y = 17.6
    sk.ring_tube(rhull, 'toll-ring-main', (0.0, 0.0, -1.2), 4.9, 1.15, 0.95, hmat,
                 color=IRON_LIGHT, segs=16, bevel=0.12)
    sk.ring_tube(rhull, 'toll-ring-red', (0.0, 0.52, -1.2), 4.9, 0.55, 0.24, hmat,
                 color=TALLY_RED, segs=16)
    for i in range(4):
        th = (math.pi * 0.5) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.strut(rhull, f'toll-sp-{i}', (cx * 1.8, 0.0, -1.2 + cz * 1.8),
                 (cx * 4.5, 0.0, -1.2 + cz * 4.5), 0.36, hmat, color=COPPER_TRIM, sides=6)
        sk.box(rhull, f'toll-pod-{i}', (cx * 5.8, 0.1, -1.2 + cz * 5.8), (1.8, 1.5, 1.4),
               hmat, color=SALVAGE, bevel=0.10, rot_y=-th)
        sk.box(rglow, f'toll-lit-{i}', (cx * 6.75, 0.1, -1.2 + cz * 6.75), (0.16, 0.55, 0.85),
               gmat, color=GLOW_HOT, rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
