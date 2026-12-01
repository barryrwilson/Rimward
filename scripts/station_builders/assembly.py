"""The Assembly orbital station — Archive & Self-Replicating Foundry Habitat.

Visual charter: docs/FactionExamples/08-assembly-station.png
Palette harmony: scripts/ship_skins/assembly.py
  - Weathered off-white alloy: #C6C1B5 / #A8A396
  - Charcoal structural frame: #303438 / #202326
  - Faded-orange copy-error:   #C47B3E / #9A5C2B
  - Teal optical diagnostics:  #56C8C8 / #92F4F4 (HDR), #3A8488 (glaze)

Architectural composition (strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Ancient weathered off-white Central Probe Sphere (r = 8.2 at y = 8.2)
     scored with charcoal meridian seams, a massive forward recessed Teal
     Cyclops Optic Aperture, orange copy-error repair plate, and antenna crown
     rising to y = 30.6 (flush with beacon at 31.0).
  2. Recursive stepped cascade of self-similar chamfered hexagonal Foundry
     Cells fanning upward-port and outward-starboard (signature copy-error
     duplication from 08-assembly-station.png).
  3. Cluster of 5 circular ribbed Data-Vault Silo Drums seated on the forward
     foundry terrace, tended by an articulated overhead Fabricator Crane Arm.
  4. Forward cantilevered probe docking spine & port-aft relay terrace.
  5. Ventral structural foundry core descending to y = -20.5.
  6. Rotating subassembly (RIMWARD_RING_GROUP at y = -9.6, r = 12.6): recursive
     Daughter-Probe Fabrication Carousel carrying 6 mini probe pods with teal
     optics orbiting cleanly beneath the foundry mass.
"""
import math
import station_kit as sk

OFFWHITE   = '#C6C1B5'
OFFWHITE_D = '#A6A194'
CHARCOAL   = '#303438'
CHAR_DARK  = '#1E2124'
RECESS     = '#14171A'
ORANGE     = '#C47B3E'
ORANGE_DIM = '#995D2C'
GLOW_TEAL  = '#5AD0D0'
GLOW_PALE  = '#98F6F6'
GLAZE_TEAL = '#3C888C'


def _foundry_cell(hull, glow, glaze, mats, name, loc, radius, height,
                  orange_trim=True, detail=3):
    """Self-similar Assembly hexagonal foundry / archive cell."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cy, cz = loc
    sk.prism(hull, f'{name}-base', (cx, cy - height * 0.28, cz),
             radius * 0.90, radius * 0.96, height * 0.44, 6, hmat,
             color=CHARCOAL, bevel=0.14)
    sk.prism(hull, f'{name}-top', (cx, cy + height * 0.16, cz),
             radius, radius * 0.94, height * 0.46, 6, hmat,
             color=OFFWHITE, bevel=0.18, segments=2 if detail >= 3 else 1)
    sk.prism(hull, f'{name}-rim', (cx, cy + height * 0.44, cz),
             radius * 0.80, radius * 0.76, height * 0.14, 6, hmat,
             color=ORANGE if orange_trim else OFFWHITE_D, bevel=0.06)
    sk.prism(hull, f'{name}-well', (cx, cy + height * 0.50, cz),
             radius * 0.62, radius * 0.62, height * 0.08, 6, hmat, color=CHAR_DARK)
    # Recessed teal status windows on 3 outward-facing hex facets
    apothem = radius * 0.87
    for i in (0, 2, 4):
        th = (math.pi / 3.0) * i + (math.pi / 6.0)
        nx, nz = math.cos(th), math.sin(th)
        sk.box(glaze, f'{name}-gz{i}', (cx + nx * (apothem + 0.04), cy + height * 0.12, cz + nz * (apothem + 0.04)),
               (0.10, height * 0.22, radius * 0.60), zmat, color=GLAZE_TEAL, rot_y=-th)
        sk.box(glow, f'{name}-w{i}', (cx + nx * (apothem + 0.09), cy + height * 0.12, cz + nz * (apothem + 0.09)),
               (0.10, height * 0.14, radius * 0.42), gmat, color=GLOW_TEAL, rot_y=-th)


def _data_drum(hull, glow, mats, name, loc, radius, height, detail=3):
    """Circular ribbed Assembly archive vault drum."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    segs = 16 if detail >= 2 else 10
    sk.prism(hull, f'{name}-body', (cx, cy, cz), radius, radius, height, segs,
             hmat, color=CHARCOAL, bevel=0.14)
    sk.prism(hull, f'{name}-collar', (cx, cy + height * 0.34, cz), radius * 1.05, radius * 1.05,
             height * 0.18, segs, hmat, color=OFFWHITE_D, bevel=0.06)
    sk.prism(hull, f'{name}-or', (cx, cy + height * 0.48, cz), radius * 0.92, radius * 0.88,
             height * 0.12, segs, hmat, color=ORANGE)
    sk.prism(hull, f'{name}-cap', (cx, cy + height * 0.54, cz), radius * 0.72, radius * 0.72,
             height * 0.10, segs, hmat, color=OFFWHITE)
    sk.window_band_radial(glow, f'{name}-w', cy, radius + 0.08, 6, 0.55, 0.32, 0.12,
                          gmat, GLOW_TEAL)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. ANCIENT CENTRAL PROBE SPHERE (r = 8.2 at (0, 8.2, -1.8))
    # =========================================================================
    sp = (0.0, 8.2, -1.8)
    sr = 8.2
    sk.dome(hull, 'probe-upper', sp, sr, sr, hmat, color=OFFWHITE,
            u_segs=24 if detail >= 2 else 14, v_rings=8 if detail >= 2 else 5)
    sk.dome(hull, 'probe-lower', sp, sr, -sr, hmat, color=OFFWHITE_D,
            u_segs=24 if detail >= 2 else 14, v_rings=8 if detail >= 2 else 5)
    # Charcoal meridian seam ribs & equatorial mechanical belt (weathered crack look)
    sk.ring_tube(hull, 'probe-eq', sp, sr + 0.08, 0.52, 0.85, hmat, color=CHARCOAL,
                 segs=24 if detail >= 2 else 14, bevel=0.06)
    if detail >= 2:
        for i in range(6):
            th = (math.pi / 3.0) * i
            for s in range(4):
                p0 = -0.35 + 0.52 * s
                p1 = -0.35 + 0.52 * (s + 1)
                r0, y0 = (sr + 0.14) * math.cos(p0), sp[1] + (sr + 0.14) * math.sin(p0)
                r1, y1 = (sr + 0.14) * math.cos(p1), sp[1] + (sr + 0.14) * math.sin(p1)
                sk.strut(hull, f'probe-seam-{i}-{s}',
                         (r0 * math.cos(th), y0, sp[2] + r0 * math.sin(th)),
                         (r1 * math.cos(th), y1, sp[2] + r1 * math.sin(th)),
                         0.34, hmat, color=CHAR_DARK, sides=4)
    # Iconic forward recessed Teal Cyclops Optic Lens on the ancient probe sphere
    opt_loc = (2.2, 7.6, sp[2] + sr - 0.6)
    sk.cyl_z(hull, 'optic-housing', opt_loc, 2.75, 1.8, 16, hmat, color=CHARCOAL, bevel=0.14)
    sk.cyl_z(hull, 'optic-trim', (opt_loc[0], opt_loc[1], opt_loc[2] + 0.72),
             2.25, 0.55, 16, hmat, color=ORANGE)
    sk.cyl_z(hull, 'optic-well', (opt_loc[0], opt_loc[1], opt_loc[2] + 0.90),
             1.80, 0.28, 16, hmat, color=RECESS)
    sk.cyl_z(glaze, 'optic-glass', (opt_loc[0], opt_loc[1], opt_loc[2] + 1.00),
             1.55, 0.14, 16, zmat, color=GLAZE_TEAL)
    sk.cyl_z(glow, 'optic-core', (opt_loc[0], opt_loc[1], opt_loc[2] + 1.08),
             0.95, 0.12, 12, gmat, color=GLOW_PALE)
    # Copy-error faded-orange repair plate bolted to port side of sphere
    sk.box(hull, 'probe-copy-patch', (-5.8, 9.6, sp[2] + 5.2), (3.4, 3.8, 0.65), hmat,
           color=ORANGE, bevel=0.08, rot_y=math.radians(38))

    # Antenna forest crown atop the ancient probe sphere (central mast -> y = 30.6)
    sk.spire_mast(hull, glow, 'probe-main-mast', (0.0, sp[1] + sr - 0.4, sp[2]), 14.4, 1.25,
                  hmat, gmat, CHARCOAL, OFFWHITE, GLOW_PALE, detail=detail)
    if detail >= 2:
        for idx, (ax, az, ah) in enumerate(((-3.4, -0.5, 7.2), (3.2, -0.8, 6.6),
                                            (-1.8, -3.6, 6.0), (2.4, 2.2, 5.4))):
            base_y = sp[1] + math.sqrt(max(1.0, sr * sr - ax * ax - az * az)) - 0.5
            sk.prism(hull, f'crown-ant-{idx}', (ax, base_y + ah * 0.5, sp[2] + az),
                     0.36, 0.08, ah, 6, hmat, color=OFFWHITE_D)
            sk.prism(hull, f'crown-acol-{idx}', (ax, base_y + ah * 0.45, sp[2] + az),
                     0.46, 0.46, 0.35, 6, hmat, color=ORANGE)

    # =========================================================================
    # 2. CENTRAL FOUNDRY DECK & 5 CIRCULAR DATA-VAULT SILO DRUMS
    # =========================================================================
    sk.box(hull, 'foundry-core', (0.0, -0.6, 1.2), (17.5, 6.4, 15.2), hmat,
           color=CHARCOAL, bevel=0.28, segments=2 if detail >= 3 else 1)
    sk.box(hull, 'foundry-deck-top', (0.0, 2.8, 1.2), (16.4, 1.0, 14.2), hmat,
           color=OFFWHITE_D, bevel=0.14)
    # 5 clustered circular archive drums seated on forward-starboard terrace
    drums = [
        ( 2.8, 4.8,  5.6, 2.5, 3.6),
        ( 7.6, 4.6,  4.2, 2.6, 3.4),
        ( 4.6, 4.4, 10.2, 2.4, 3.2),
        ( 9.6, 4.4,  8.8, 2.5, 3.2),
        (-2.0, 4.4,  9.2, 2.3, 3.0),
    ]
    for i, (dx, dy, dz, dr, dh) in enumerate(drums):
        _data_drum(hull, glow, mats, f'drum-{i}', (dx, dy, dz), dr, dh, detail=detail)

    # Articulated overhead Fabricator Crane Arm reaching from foundry toward sphere
    if detail >= 2:
        sk.prism(hull, 'crane-ped', (8.8, 4.8, -1.8), 1.4, 1.1, 3.6, 8, hmat, color=ORANGE)
        sk.strut(hull, 'crane-arm1', (8.8, 6.4, -1.8), (11.2, 13.8, -1.2), 0.72, hmat, color=OFFWHITE, sides=6)
        sk.strut(hull, 'crane-arm2', (11.2, 13.8, -1.2), (6.4, 11.4, 2.2), 0.58, hmat, color=CHARCOAL, sides=6)
        sk.box(glow, 'crane-torch', (6.4, 11.2, 2.2), (0.65, 0.65, 0.65), gmat, color=GLOW_PALE)

    # =========================================================================
    # 3. RECURSIVE STEPPED HEXAGONAL FOUNDRY CELL WINGS (signature cascade!)
    # =========================================================================
    # Upper-Port Ascending Copy-Error Cascade Wing (iconic diagonal wing top-left of art)
    port_wing = [
        (-10.2,  3.2, -1.0, 4.4, 3.4, True),
        (-14.6,  6.2, -2.4, 4.1, 3.2, False),
        (-18.8,  9.2, -3.8, 3.8, 3.0, True),
        (-22.8, 12.2, -5.0, 3.4, 2.8, True),
        (-13.4,  1.6,  4.4, 4.2, 3.2, False),
        (-18.2,  4.4,  2.8, 3.8, 3.0, True),
        (-22.6,  7.4,  1.2, 3.4, 2.8, False),
    ]
    for i, (cx, cy, cz, cr, ch, ot) in enumerate(port_wing):
        _foundry_cell(hull, glow, glaze, mats, f'pcell-{i}', (cx, cy, cz), cr, ch,
                      orange_trim=ot, detail=detail)
    # Heavy diagonal truss spine binding the port cascade solidly to the core
    sk.box(hull, 'port-wing-spine', (-15.5, 6.2, -1.8), (16.5, 3.2, 6.8), hmat,
           color=CHAR_DARK, bevel=0.16, rot_euler=(0.0, math.radians(-30), math.radians(-16)))
    # Top needle spire at tip of port cascade
    sk.spire_mast(hull, glow, 'port-tip-mast', (-22.8, 13.6, -5.0), 6.4, 0.72,
                  hmat, gmat, CHARCOAL, OFFWHITE, GLOW_TEAL, detail=detail)

    # Lower-Port & Starboard-Aft Self-Similar Foundry Clusters
    other_cells = [
        (-12.6, -3.2, 10.6, 4.5, 3.6, True),
        (-17.4, -2.8, 14.2, 3.8, 3.2, False),
        ( 13.8,  1.2, -4.6, 4.6, 3.6, True),
        ( 18.8,  3.6, -7.2, 4.0, 3.2, False),
        ( 23.2,  5.6, -9.2, 3.4, 2.8, True),
        ( 14.2, -2.6,  4.8, 4.4, 3.4, False),
        ( 19.6, -2.2,  9.2, 3.8, 3.0, True),
        (  3.2, -2.8, 14.8, 4.5, 3.6, True),
        ( -4.8, -3.4, 15.8, 4.0, 3.2, False),
    ]
    for i, (cx, cy, cz, cr, ch, ot) in enumerate(other_cells):
        _foundry_cell(hull, glow, glaze, mats, f'ocell-{i}', (cx, cy, cz), cr, ch,
                      orange_trim=ot, detail=detail)
    # Structural bridges connecting all outer cell clusters solidly to central core
    sk.box(hull, 'stbd-aft-bridge', (15.0, 1.8, -5.6), (14.5, 3.2, 5.4), hmat,
           color=CHAR_DARK, bevel=0.14, rot_y=math.radians(24))
    sk.box(hull, 'stbd-fwd-bridge', (14.2, -2.6, 6.2), (12.5, 3.0, 5.4), hmat,
           color=CHAR_DARK, bevel=0.14, rot_y=math.radians(-26))
    sk.box(hull, 'port-fwd-bridge', (-12.5, -3.0, 10.4), (12.0, 3.2, 5.6), hmat,
           color=CHAR_DARK, bevel=0.14, rot_y=math.radians(-42))
    sk.box(hull, 'fwd-bridge', (-0.8, -3.0, 11.4), (10.5, 3.4, 8.8), hmat,
           color=CHARCOAL, bevel=0.16)
    # Starboard-aft & port-fore secondary antenna forests
    sk.spire_mast(hull, glow, 'stbd-ant', (18.8, 5.2, -7.2), 7.8, 0.85,
                  hmat, gmat, CHARCOAL, OFFWHITE, GLOW_TEAL, detail=detail)
    sk.spire_mast(hull, glow, 'port-fwd-ant', (-17.4, -1.2, 14.2), 6.8, 0.78,
                  hmat, gmat, CHARCOAL, ORANGE, GLOW_TEAL, detail=detail)

    # Forward cantilevered docking truss finger
    sk.box(hull, 'fwd-dock-arm', (-3.2, -4.6, 21.6), (3.4, 2.2, 9.6), hmat,
           color=OFFWHITE_D, bevel=0.14)
    for fz in (18.4, 21.6, 24.8):
        sk.box(hull, f'fwd-dock-rib-{int(fz)}', (-3.2, -4.6, fz), (3.8, 2.5, 0.75),
               hmat, color=CHARCOAL)
    sk.box(glow, 'fwd-dock-lit', (-3.2, -4.6, 26.5), (2.2, 1.0, 0.20), gmat, color=GLOW_PALE)

    # =========================================================================
    # 4. VENTRAL FOUNDRY SPINDLE (down to y = -20.5)
    # =========================================================================
    sk.prism(hull, 'ventral-hub', (0.0, -5.8, 0.0), 6.2, 7.6, 5.4, 6, hmat,
             color=CHARCOAL, bevel=0.20)
    sk.prism(hull, 'ventral-hub-b', (0.0, -8.2, 0.0), 5.6, 5.8, 1.4, 6, hmat,
             color=OFFWHITE_D, bevel=0.10)
    sk.prism(hull, 'ventral-col1', (0.0, -10.8, 0.0), 3.8, 4.8, 5.0, 6, hmat,
             color=OFFWHITE_D, bevel=0.14)
    sk.prism(hull, 'ventral-band', (0.0, -11.0, 0.0), 4.6, 4.6, 0.75, 6, hmat, color=ORANGE)
    sk.prism(hull, 'ventral-col2', (0.0, -15.4, 0.0), 2.8, 3.8, 5.0, 6, hmat,
             color=CHARCOAL, bevel=0.12)
    sk.prism(hull, 'ventral-col2-b', (0.0, -15.4, 0.0), 3.6, 3.6, 0.75, 6, hmat, color=OFFWHITE)
    sk.prism(hull, 'ventral-tip', (0.0, -19.2, 0.0), 1.1, 2.4, 3.2, 6, hmat, color=OFFWHITE)
    sk.prism(glow, 'ventral-opt', (0.0, -21.0, 0.0), 0.75, 0.75, 0.55, 6, gmat,
             color=GLOW_PALE, role='emissive')

    # =========================================================================
    # 5. ROTATING DAUGHTER-PROBE CAROUSEL (RIMWARD_RING_GROUP at y = -10.2)
    # =========================================================================
    ring_y = -10.2
    ring_r = 12.6
    sk.ring_tube(rhull, 'asm-ring-main', (0.0, 0.0, 0.0), ring_r, 1.8, 1.25, hmat,
                 color=OFFWHITE_D, segs=24 if detail >= 2 else 12, bevel=0.14)
    sk.ring_tube(rhull, 'asm-ring-or', (0.0, 0.68, 0.0), ring_r, 1.0, 0.28, hmat,
                 color=ORANGE, segs=24 if detail >= 2 else 12)
    for i in range(6):
        th = (math.pi / 3.0) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.strut(rhull, f'asm-sp-{i}', (cx * 4.0, 0.0, cz * 4.0),
                 (cx * (ring_r - 0.8), 0.0, cz * (ring_r - 0.8)),
                 0.45, hmat, color=CHARCOAL, sides=6)
        # Self-similar daughter probe pod docked on carousel
        px, pz = cx * ring_r, cz * ring_r
        sk.prism(rhull, f'asm-pod-{i}', (px, 0.0, pz), 2.1, 1.9, 2.2, 6, hmat,
                 color=OFFWHITE if i % 2 == 0 else CHARCOAL, bevel=0.14)
        sk.box(rglaze, f'asm-pod-gz-{i}', (cx * (ring_r + 1.95), 0.0, cz * (ring_r + 1.95)),
               (0.14, 0.95, 1.15), zmat, color=GLAZE_TEAL, rot_y=-th)
        sk.box(rglow, f'asm-pod-opt-{i}', (cx * (ring_r + 2.02), 0.0, cz * (ring_r + 2.02)),
               (0.12, 0.55, 0.65), gmat, color=GLOW_PALE, rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
