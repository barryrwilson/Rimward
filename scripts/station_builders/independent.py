"""Independent (Drifters) orbital station — Frontier Modular Crossroads Hub.

Aesthetic harmony: scripts/ship_skins/independent.py
  - Commercial neutral gray:    #6D747A / #858D94
  - Secondhand charcoal-gray:   #3B4047 / #2A2E34
  - Owner slate-blue module:    #8A9DB4 (single distinct secondhand accent)
  - Cargo container rust/ochre: #8C664A / #7A7264
  - Practical amber nav lamps:  #FFA84E / #E68A32

Architectural composition (honest working frontier trading post & yard,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Central octagonal Commercial Core & Communications Spine (y = -21..30.6)
     built from utilitarian bolted drum decks & heavy external stiffening ribs.
  2. One distinct Slate-Blue Secondhand Command & Control Module bolted onto
     the upper core shoulder (the faction's signature owner-marked module).
  3. 3 Asymmetric Working Docking Arms & Exposed ISO Cargo Container Racks
     extending outward with mismatched secondhand cargo pods, spherical fuel
     tanks, and illuminated commercial loading bays.
  4. Rotating subassembly (RIMWARD_RING_GROUP at y = -6.2, r = 16.4): sturdy
     Commercial Gravity Habitat Ring with 4 mismatched secondhand habitat
     modules, truss spokes, and warm amber cabin window strips.
"""
import math
import station_kit as sk

GRAY_MAIN  = '#6D747A'
GRAY_HI    = '#868E96'
CHARCOAL   = '#3B4047'
CHAR_DARK  = '#282C32'
RECESS     = '#181B20'
SLATE_BLUE = '#889BB2'
CARGO_RUST = '#8C6549'
CARGO_TAN  = '#8A806E'
GLOW_AMBER = '#FFA950'
GLOW_WARM  = '#E68A32'
GLAZE_DARK = '#4C5B6B'


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. CENTRAL OCTAGONAL COMMERCIAL CORE & SPINE (y = -21..30.6)
    # =========================================================================
    sk.prism(hull, 'core-main', (0.0, 1.5, 0.0), 8.2, 7.6, 8.2, 8, hmat,
             color=GRAY_MAIN, bevel=0.26, segments=2 if detail >= 3 else 1)
    sk.prism(hull, 'core-belt-mid', (0.0, 1.5, 0.0), 8.45, 8.45, 1.15, 8, hmat,
             color=CHARCOAL, bevel=0.10)
    sk.prism(hull, 'core-upper', (0.0, 8.2, 0.0), 6.2, 5.4, 5.6, 8, hmat,
             color=CHARCOAL, bevel=0.20)
    sk.prism(hull, 'core-cap', (0.0, 11.4, 0.0), 5.6, 4.6, 1.2, 8, hmat,
             color=GRAY_HI, bevel=0.12)
    sk.window_band_radial(glow, 'core-w1', 3.4, 7.98, 16 if detail >= 2 else 8,
                          1.05, 0.58, 0.18, gmat, GLOW_AMBER)
    sk.window_band_radial(glow, 'core-w2', 8.4, 5.92, 12 if detail >= 2 else 6,
                          0.85, 0.48, 0.16, gmat, GLOW_WARM)

    # Distinct Slate-Blue Secondhand Owner-Marked Control Block on upper shoulder
    sk.box(hull, 'owner-module', (4.8, 8.8, 3.8), (6.4, 4.8, 5.4), hmat,
           color=SLATE_BLUE, bevel=0.22, rot_y=math.radians(-28))
    sk.box(hull, 'owner-roof', (4.8, 11.4, 3.8), (5.2, 0.85, 4.2), hmat,
           color=CHARCOAL, bevel=0.08, rot_y=math.radians(-28))
    sk.box(glaze, 'owner-gz', (7.6, 9.0, 5.3), (0.16, 1.4, 3.6), zmat,
           color=GLAZE_DARK, rot_y=math.radians(-28))
    sk.window_strip_line(glow, 'owner-w', (7.4, 9.0, 3.8), (6.4, 9.0, 6.2),
                         4 if detail >= 2 else 2, 0.16, 0.65, 0.65, gmat, GLOW_AMBER, rot_y=math.radians(-28))

    # Upper comm tower & beacon spire reaching y = 30.6 (flush with beacon 31.0)
    sk.prism(hull, 'tower-mid', (0.0, 15.6, 0.0), 3.4, 2.4, 7.6, 8, hmat,
             color=GRAY_MAIN, bevel=0.14)
    sk.prism(hull, 'tower-belt', (0.0, 15.6, 0.0), 3.2, 3.2, 0.85, 8, hmat, color=CHAR_DARK)
    sk.prism(hull, 'tower-top', (0.0, 21.4, 0.0), 2.1, 1.5, 4.6, 8, hmat,
             color=CHARCOAL, bevel=0.10)
    sk.window_band_radial(glow, 'tower-w', 21.6, 1.92, 8, 0.48, 0.42, 0.16, gmat, GLOW_AMBER)
    sk.spire_mast(hull, glow, 'ind-mast', (0.0, 23.5, 0.0), 7.2, 1.05,
                  hmat, gmat, CHARCOAL, GRAY_HI, GLOW_AMBER, detail=detail)

    # =========================================================================
    # 2. 3 ASYMMETRIC WORKING DOCKING ARMS, ISO CRATE RACKS & FUEL TANKS
    # =========================================================================
    # Arm A (+Z): Heavy Commercial Freighter Pier with stacked ISO containers
    sk.box(hull, 'arm-a-spine', (0.0, 1.0, 16.5), (5.2, 3.4, 18.2), hmat,
           color=CHARCOAL, bevel=0.20)
    for az in (10.5, 15.5, 20.5, 24.5):
        sk.box(hull, f'arm-a-rib-{int(az)}', (0.0, 1.0, az), (5.8, 3.8, 0.85),
               hmat, color=GRAY_MAIN, bevel=0.08)
    # Mismatched stacked ISO cargo containers clamped to pier deck
    crates = [
        (-1.6, 3.6, 13.0, CARGO_RUST), ( 1.6, 3.6, 13.0, GRAY_HI),
        (-1.6, 3.6, 18.0, CARGO_TAN),  ( 1.6, 3.6, 18.0, SLATE_BLUE),
        ( 0.0, 5.4, 15.5, CARGO_RUST),
    ]
    for ci, (cx, cy, cz, col) in enumerate(crates):
        sk.box(hull, f'iso-crate-{ci}', (cx, cy, cz), (2.6, 1.8, 4.2), hmat,
               color=col, bevel=0.08)
    sk.box(hull, 'arm-a-mouth', (0.0, 0.8, 25.8), (3.8, 2.2, 0.8), hmat, color=RECESS)
    sk.box(glow, 'arm-a-lit', (0.0, 0.8, 26.25), (2.8, 1.2, 0.16), gmat, color=GLOW_AMBER)

    # Arm B (-X): Secondhand Cylindrical Workshop Drum + Dual Spherical Propellant Tanks
    sk.cyl_x(hull, 'arm-b-drum', (-15.5, 1.4, -1.5), 3.6, 16.4, 14 if detail >= 2 else 10,
             hmat, color=GRAY_MAIN, bevel=0.14)
    for bx in (-10.5, -14.5, -18.5, -22.5):
        sk.cyl_x(hull, f'arm-b-rib-{int(-bx)}', (bx, 1.4, -1.5), 3.88, 0.65, 14 if detail >= 2 else 10,
                 hmat, color=CHAR_DARK)
    sk.window_strip_line(glow, 'arm-b-w', (-11.0, 1.8, 2.2), (-21.0, 1.8, 2.2),
                         5 if detail >= 2 else 3, 0.95, 0.55, 0.16, gmat, GLOW_AMBER)
    sk.cyl_x(hull, 'arm-b-cap', (-24.2, 1.4, -1.5), 2.8, 1.2, 12, hmat, color=CHARCOAL)
    sk.cyl_x(glow, 'arm-b-bay', (-24.85, 1.4, -1.5), 1.9, 0.16, 10, gmat, color=GLOW_WARM)
    # Paired spherical fuel tanks mounted on port-aft strut rack
    for ti, tz in enumerate((-7.8, -13.0)):
        sk.box(hull, f'tank-rack-{ti}', (-8.6, 0.8, tz), (4.6, 2.2, 3.6), hmat, color=CHAR_DARK)
        sk.dome(hull, f'fuel-u-{ti}', (-9.6, 2.0, tz), 2.55, 2.55, hmat, color=GRAY_HI, u_segs=14, v_rings=5)
        sk.dome(hull, f'fuel-d-{ti}', (-9.6, 2.0, tz), 2.55, -2.55, hmat, color=CARGO_TAN, u_segs=14, v_rings=5)

    # Arm C (+X / aft-starboard): Open Industrial Truss Docking Pier
    sk.truss_span(hull, 'arm-c-truss', (6.5, 0.6, -2.0), (24.5, 0.6, -6.5),
                  3.2, 2.6, 5, 0.32, hmat, color=CHARCOAL, detail=detail)
    sk.box(hull, 'arm-c-head', (25.2, 0.6, -6.8), (4.2, 3.4, 4.8), hmat,
           color=GRAY_MAIN, bevel=0.16, rot_y=math.radians(14))
    sk.box(glow, 'arm-c-lit', (27.3, 0.6, -7.3), (0.18, 1.6, 3.2), gmat,
           color=GLOW_AMBER, rot_y=math.radians(14))

    # =========================================================================
    # 3. VENTRAL REACTOR & DOCKING SPINDLE (down to y = -20.5)
    # =========================================================================
    sk.prism(hull, 'ventral-t1', (0.0, -5.8, 0.0), 5.6, 7.2, 6.4, 8, hmat,
             color=CHAR_DARK, bevel=0.20)
    sk.prism(hull, 'ventral-band1', (0.0, -6.0, 0.0), 6.8, 6.8, 0.95, 8, hmat, color=GRAY_MAIN)
    sk.prism(hull, 'ventral-t2', (0.0, -12.0, 0.0), 4.0, 5.2, 6.8, 8, hmat,
             color=GRAY_MAIN, bevel=0.16)
    sk.prism(hull, 'ventral-band2', (0.0, -12.0, 0.0), 4.9, 4.9, 0.85, 8, hmat, color=CARGO_RUST)
    sk.window_band_radial(glow, 'ventral-w', -12.0, 4.98, 8, 0.72, 0.45, 0.16, gmat, GLOW_AMBER)
    sk.prism(hull, 'ventral-tip', (0.0, -17.6, 0.0), 1.6, 3.4, 5.2, 8, hmat, color=CHARCOAL)
    sk.prism(glow, 'ventral-lamp', (0.0, -20.5, 0.0), 0.75, 0.75, 0.55, 8, gmat, color=GLOW_AMBER)

    # =========================================================================
    # 4. ROTATING COMMERCIAL GRAVITY HABITAT RING (RIMWARD_RING_GROUP at y=-6.2)
    # =========================================================================
    ring_y = -6.2
    ring_r = 16.4
    sk.ring_tube(rhull, 'hab-ring-main', (0.0, 0.0, 0.0), ring_r, 2.6, 2.0, hmat,
                 color=GRAY_MAIN, segs=28 if detail >= 2 else 16, bevel=0.20)
    sk.ring_tube(rhull, 'hab-ring-trim', (0.0, 1.05, 0.0), ring_r, 1.8, 0.35, hmat,
                 color=CHARCOAL, segs=28 if detail >= 2 else 16)
    sk.window_band_radial(rglow, 'hab-ring-w', 0.0, ring_r + 1.36, 24 if detail >= 2 else 12,
                          0.95, 0.52, 0.14, gmat, GLOW_AMBER)
    pod_cols = (CHARCOAL, SLATE_BLUE, CARGO_RUST, GRAY_HI)
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        cx, cz = math.cos(th), math.sin(th)
        sk.truss_span(rhull, f'hab-spoke-{i}', (cx * 6.0, 0.0, cz * 6.0),
                      (cx * (ring_r - 1.1), 0.0, cz * (ring_r - 1.1)),
                      1.6, 1.3, 4, 0.26, hmat, color=CHAR_DARK, detail=detail)
        sk.box(rhull, f'hab-pod-{i}', (cx * ring_r, 0.1, cz * ring_r), (4.6, 3.2, 6.2),
               hmat, color=pod_cols[i], bevel=0.22, rot_y=-th)
        sk.box(rglaze, f'hab-gz-{i}', (cx * (ring_r + 2.34), 0.2, cz * (ring_r + 2.34)),
               (0.14, 1.2, 4.2), zmat, color=GLAZE_DARK, rot_y=-th)
        sk.box(rglow, f'hab-lit-{i}', (cx * (ring_r + 2.40), 0.2, cz * (ring_r + 2.40)),
               (0.12, 0.65, 3.4), gmat, color=GLOW_AMBER, rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
