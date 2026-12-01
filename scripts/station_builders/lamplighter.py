"""Lamplighter Guild orbital station — Gate-Service Drydock & Parts Depot.

Visual charter: docs/FactionExamples/10-lamplighter-guild-station.png
Palette harmony: scripts/ship_skins/lamplighter.py
  - Soot-black service steel: #282522 / #3B3732 / #1B1917
  - Weathered utility yellow: #DBA83A / #B58728
  - Cobalt diagnostic panels: #4E82D8 / #6EA6F6
  - Warm practical worklamps: #FFC366 / #E89D3C

Architectural composition (hollow circular orbital gate-service drydock,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Massive Hollow Circular Gate-Service Drydock Ring (r = 14.5, width 5.2,
     open inner well r = 11.8) clad in alternating weathered utility-yellow &
     soot-black replaceable hull sections, multi-deck inner & outer amber
     work-lamp strips, and cobalt diagnostic control bays.
  2. Broad Foreground Parts Yard & Spare Gate-Ring Storage Deck (z = +15..+28)
     carrying spare standing & lying circular yellow-and-black gate-ring
     segments, cylindrical repair coils, utility containers, and floodlamps.
  3. 3 Towering Yellow-and-Black Overhead Gantry Cranes cantilevering inward
     over the drydock well, plus a tall amber-lit Gate-Control Tower on the
     starboard-aft rim and open-truss central relay mast reaching y = 30.6.
  4. Starboard Repair Slipways & Cobalt Diagnostic Hangar Piers.
  5. Open cross-truss ventral drydock keel & power hub down to y = -20.5.
  6. Rotating subassembly (RIMWARD_RING_GROUP at y = 0.8, r = 10.6): Inner
     Drydock Maintenance Rail & 3 Traveling Yellow Service Gantry Carriages
     revolving right inside the hollow drydock ring!
"""
import math
import station_kit as sk

SOOT       = '#282522'
SOOT_HI    = '#3C3833'
SOOT_DARK  = '#1A1816'
RECESS     = '#12100E'
YELLOW     = '#DBA83A'
YELLOW_DIM = '#B48628'
COBALT     = '#4F84DA'
GLOW_LAMP  = '#FFC468'
GLOW_AMBER = '#E89C3A'
GLOW_BLUE  = '#6AA8FF'
GLAZE_BLUE = '#3B64A8'


def _gantry_crane(hull, glow, mats, name, base_loc, inward_rad, height, jib_len, detail=3):
    """Tall industrial yellow-and-black orbital drydock gantry crane."""
    hmat, gmat = mats['hull'], mats['emissive']
    bx, by, bz = base_loc
    dx, dz = math.cos(inward_rad), math.sin(inward_rad)
    # Crane tower pedestal & open truss column
    sk.box(hull, f'{name}-ped', (bx, by + 1.2, bz), (2.8, 2.6, 2.8), hmat,
           color=SOOT_HI, bevel=0.14, rot_y=-inward_rad)
    sk.truss_span(hull, f'{name}-col', (bx, by + 2.0, bz), (bx, by + height, bz),
                  1.9, 1.9, 4, 0.30, hmat, color=SOOT, detail=detail)
    sk.box(hull, f'{name}-cab', (bx + dx * 1.1, by + height - 1.2, bz + dz * 1.1),
           (2.2, 1.8, 2.0), hmat, color=YELLOW, bevel=0.10, rot_y=-inward_rad)
    sk.box(glow, f'{name}-cabw', (bx + dx * 2.25, by + height - 1.2, bz + dz * 2.25),
           (0.14, 0.72, 1.35), gmat, color=GLOW_LAMP, rot_y=-inward_rad)
    # Horizontal cantilevered yellow boom jib reaching inward over drydock
    jx = bx + dx * (jib_len * 0.42)
    jz = bz + dz * (jib_len * 0.42)
    sk.box(hull, f'{name}-jib', (jx, by + height + 0.5, jz), (jib_len, 1.25, 1.45),
           hmat, color=YELLOW, bevel=0.10, rot_y=-inward_rad)
    sk.box(hull, f'{name}-jib-top', (jx, by + height + 1.25, jz), (jib_len * 0.85, 0.45, 0.95),
           hmat, color=SOOT_DARK, rot_y=-inward_rad)
    # Suspended hook trolley & downward work-lamp at jib tip
    tx = bx + dx * (jib_len * 0.82)
    tz = bz + dz * (jib_len * 0.82)
    sk.box(hull, f'{name}-trol', (tx, by + height - 0.6, tz), (1.6, 1.2, 1.5),
           hmat, color=SOOT_HI, bevel=0.06, rot_y=-inward_rad)
    sk.box(glow, f'{name}-spot', (tx, by + height - 1.25, tz), (1.0, 0.24, 1.0),
           gmat, color=GLOW_LAMP)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. MASSIVE HOLLOW CIRCULAR GATE-SERVICE DRYDOCK RING (r = 14.6)
    # =========================================================================
    ring_r = 14.6
    segs = 32 if detail >= 2 else 16
    # Multi-deck soot-black armored drydock ring structure
    sk.ring_tube(hull, 'dock-ring-low', (0.0, -2.0, 0.0), ring_r, 5.4, 2.8, hmat,
                 color=SOOT_DARK, segs=segs, bevel=0.24)
    sk.ring_tube(hull, 'dock-ring-mid', (0.0, 0.8, 0.0), ring_r, 4.8, 2.8, hmat,
                 color=SOOT, segs=segs, bevel=0.22)
    sk.ring_tube(hull, 'dock-ring-top', (0.0, 2.8, 0.0), ring_r, 3.8, 1.2, hmat,
                 color=SOOT_HI, segs=segs, bevel=0.14)

    # Alternating Weathered Utility-Yellow & Soot-Black replaceable armor bands
    n_arc = 16 if detail >= 2 else 8
    for i in range(n_arc):
        th = (2.0 * math.pi) * (i / float(n_arc))
        cx, cz = math.cos(th), math.sin(th)
        col = YELLOW if i % 2 == 0 else SOOT_HI
        # Outer yellow/black replaceable hull module block
        sk.box(hull, f'ring-blk-{i}', (cx * (ring_r + 1.8), 0.9, cz * (ring_r + 1.8)),
               (2.0, 2.4, 4.6), hmat, color=col, bevel=0.14, rot_y=-th)
        # Upper deck yellow safety parapet plate
        if i % 2 == 0:
            sk.box(hull, f'ring-ytop-{i}', (cx * ring_r, 3.55, cz * ring_r),
                   (2.6, 0.42, 4.4), hmat, color=YELLOW_DIM, bevel=0.06, rot_y=-th)
        # Heavy soot-black transverse rib arch spanning ring width
        sk.box(hull, f'ring-rib-{i}', (cx * ring_r, 1.0, cz * ring_r),
               (5.6, 3.4, 0.72), hmat, color=SOOT_DARK, bevel=0.06, rot_y=-th)

    # Thousands of warm practical guide lamps along inner & outer drydock faces
    sk.window_band_radial(glow, 'dock-out-w1', 0.4, ring_r + 2.88, 32 if detail >= 2 else 16,
                          1.25, 0.42, 0.16, gmat, GLOW_LAMP)
    sk.window_band_radial(glow, 'dock-out-w2', -1.8, ring_r + 2.78, 24 if detail >= 2 else 12,
                          1.35, 0.46, 0.16, gmat, GLOW_AMBER)
    sk.window_band_radial(glow, 'dock-in-w1', 0.8, ring_r - 2.48, 24 if detail >= 2 else 12,
                          1.25, 0.55, 0.16, gmat, GLOW_LAMP)
    # Cobalt diagnostic control bay windows inset on 4 cardinal outer faces
    for i in range(4):
        th = (math.pi * 0.5) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.box(hull, f'diag-house-{i}', (cx * (ring_r + 2.8), -0.6, cz * (ring_r + 2.8)),
               (2.2, 2.6, 4.2), hmat, color=COBALT, bevel=0.12, rot_y=-th)
        sk.box(glaze, f'diag-gz-{i}', (cx * (ring_r + 3.92), -0.6, cz * (ring_r + 3.92)),
               (0.14, 1.25, 3.0), zmat, color=GLAZE_BLUE, rot_y=-th)
        sk.box(glow, f'diag-lit-{i}', (cx * (ring_r + 3.98), -0.6, cz * (ring_r + 3.98)),
               (0.12, 0.55, 2.4), gmat, color=GLOW_BLUE, rot_y=-th)

    # =========================================================================
    # 2. FOREGROUND PARTS YARD & SPARE GATE-RING STORAGE DECK (z = +15..+28!)
    # =========================================================================
    # Broad industrial staging apron bolted to the +Z drydock perimeter
    sk.box(hull, 'yard-deck', (-1.5, -2.4, 21.8), (22.0, 2.2, 11.4), hmat,
           color=SOOT, bevel=0.22)
    sk.box(hull, 'yard-bridge', (-1.5, -2.4, 15.8), (18.0, 2.6, 5.2), hmat,
           color=SOOT_DARK, bevel=0.16)
    for yx in (-10.0, -4.5, 1.0, 6.5):
        sk.box(hull, f'yard-beam-{int(yx)}', (yx, -3.6, 21.8), (1.2, 1.2, 11.6),
               hmat, color=SOOT_DARK)
    # Standing spare circular Yellow-and-Black Gate-Ring Segments (iconic bottom-left of art!)
    for idx, sx in enumerate((-9.2, -6.2, -3.4)):
        sk.ring_tube(hull, f'spare-stand-{idx}', (sx, 1.6, 21.6), 2.8, 1.15, 1.65,
                     hmat, color=YELLOW if idx % 2 == 0 else SOOT_HI, segs=16, bevel=0.10,
                     rot_y=0.0)
        # Rotate spare ring upright? Even cleaner: vertical standing gate drum via cyl_x + recess!
        sk.cyl_x(hull, f'spare-drum-{idx}', (sx, 1.2, 23.8), 2.35, 1.35, 14, hmat,
                 color=SOOT_HI, bevel=0.10)
        sk.cyl_x(hull, f'spare-ydrum-{idx}', (sx, 1.2, 23.8), 2.44, 0.55, 14, hmat,
                 color=YELLOW)
    # Lying horizontal spare gate rings on the right side of the parts yard
    sk.ring_tube(hull, 'spare-flat-1', (3.6, -0.4, 22.8), 3.0, 1.25, 1.85, hmat,
                 color=YELLOW_DIM, segs=18, bevel=0.12)
    sk.ring_tube(hull, 'spare-flat-2', (3.6, 0.6, 22.8), 3.0, 1.15, 0.45, hmat,
                 color=SOOT_DARK, segs=18)
    # Yellow cargo boxes & cylindrical repair coils lined up on yard deck
    for ci, (cx, cz) in enumerate(((-8.5, 18.8), (-0.5, 25.0), (7.6, 20.6), (7.8, 24.4))):
        sk.box(hull, f'yard-crate-{ci}', (cx, -0.4, cz), (2.8, 1.8, 2.2), hmat,
               color=YELLOW if ci % 2 == 0 else SOOT_HI, bevel=0.10)
    # Warm perimeter floodlamps lighting the parts yard
    sk.window_strip_line(glow, 'yard-lamps-f', (-11.5, -1.1, 27.6), (8.5, -1.1, 27.6),
                         8 if detail >= 2 else 4, 0.72, 0.35, 0.18, gmat, GLOW_LAMP)

    # =========================================================================
    # 3. 3 OVERHEAD GANTRY CRANES + GATE-CONTROL TOWER + CENTRAL RELAY MAST
    # =========================================================================
    crane_angles = (math.radians(-30), math.radians(-145), math.radians(150))
    for i, th in enumerate(crane_angles):
        bx, bz = math.cos(th) * ring_r, math.sin(th) * ring_r
        _gantry_crane(hull, glow, mats, f'crane-{i}', (bx, 3.2, bz),
                      th + math.pi, 7.6, 8.6, detail=detail)

    # Tall Starboard-Aft Gate-Control Tower standing on ring rim (as in art!)
    ct_th = math.radians(-78)
    ctx_p, ctz_p = math.cos(ct_th) * ring_r, math.sin(ct_th) * ring_r
    sk.prism(hull, 'ctrl-t1', (ctx_p, 6.2, ctz_p), 3.2, 2.6, 5.4, 8, hmat,
             color=SOOT_HI, bevel=0.16)
    sk.prism(hull, 'ctrl-y1', (ctx_p, 6.2, ctz_p), 3.05, 2.95, 1.15, 8, hmat, color=YELLOW)
    sk.prism(hull, 'ctrl-t2', (ctx_p, 11.4, ctz_p), 2.3, 1.6, 5.6, 8, hmat,
             color=SOOT, bevel=0.12)
    sk.window_band_radial(glow, 'ctrl-w1', 8.2, 2.75, 8, 0.65, 0.45, 0.16, gmat, GLOW_LAMP)
    sk.window_band_radial(glow, 'ctrl-w2', 12.2, 2.02, 8, 0.52, 0.42, 0.16, gmat, GLOW_LAMP)
    sk.spire_mast(hull, glow, 'ctrl-mast', (ctx_p, 14.0, ctz_p), 10.6, 1.25,
                  hmat, gmat, SOOT_HI, YELLOW, GLOW_LAMP, detail=detail)

    # =========================================================================
    # 4. STARBOARD & PORT REPAIR SLIPWAY PIERS (to x = +/-28.5)
    # =========================================================================
    for side in (-1.0, 1.0):
        sk.box(hull, f'slip-pier-{int(side)}', (side * 22.8, -1.6, 1.2), (11.2, 2.0, 5.2),
               hmat, color=SOOT_HI, bevel=0.16)
        for rx in (19.5, 23.0, 26.5):
            sk.box(hull, f'slip-rib-{int(side)}-{int(rx)}', (side * rx, -1.6, 1.2),
                   (0.95, 2.4, 5.6), hmat, color=YELLOW if rx == 23.0 else SOOT_DARK, bevel=0.08)
        sk.box(glow, f'slip-lit-{int(side)}', (side * 28.5, -1.4, 1.2), (0.20, 0.65, 3.6),
               gmat, color=GLOW_BLUE if side > 0 else GLOW_LAMP)

    # =========================================================================
    # 5. OPEN CROSS-TRUSS VENTRAL KEEL + CENTRAL RELAY SPIRE (y = -20.5..30.6)
    #    Keeps the drydock ring visibly open while uniting the central beacon!
    # =========================================================================
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        cx, cz = math.cos(th), math.sin(th)
        sk.truss_span(hull, f'ventral-brace-{i}',
                      (cx * 3.8, -6.2, cz * 3.8),
                      (cx * (ring_r - 1.5), -2.4, cz * (ring_r - 1.5)),
                      1.8, 1.6, 4, 0.30, hmat, color=SOOT_HI, detail=detail)
    # Central ventral generator hub & slender open-framed relay mast rising cleanly through hole
    sk.prism(hull, 'center-hub', (0.0, -7.2, 0.0), 4.6, 5.2, 5.6, 8, hmat,
             color=SOOT, bevel=0.20)
    sk.prism(hull, 'center-hub-y', (0.0, -7.2, 0.0), 5.05, 5.05, 1.15, 8, hmat, color=YELLOW)
    sk.prism(hull, 'center-hub-l', (0.0, -13.0, 0.0), 3.4, 4.2, 6.4, 8, hmat,
             color=SOOT_DARK, bevel=0.14)
    sk.prism(hull, 'center-hub-l2', (0.0, -13.0, 0.0), 4.0, 4.0, 0.85, 8, hmat, color=COBALT)
    sk.prism(hull, 'center-hub-tip', (0.0, -18.2, 0.0), 1.4, 2.8, 4.6, 8, hmat, color=SOOT_HI)
    sk.prism(glow, 'center-hub-lamp', (0.0, -20.8, 0.0), 0.78, 0.78, 0.65, 8, gmat,
             color=GLOW_LAMP, role='emissive')

    # Slender central beacon relay truss tower rising through the center to y = 30.6
    sk.truss_span(hull, 'beacon-truss', (0.0, -4.4, 0.0), (0.0, 22.8, 0.0),
                  2.0, 2.0, 8, 0.28, hmat, color=SOOT_HI, detail=detail)
    for my in (2.0, 10.0, 18.0):
        sk.prism(hull, f'beacon-gal-{int(my)}', (0.0, my, 0.0), 2.1, 2.1, 0.65, 8,
                 hmat, color=YELLOW if my == 10.0 else COBALT, bevel=0.06)
        sk.window_band_radial(glow, f'beacon-gw-{int(my)}', my, 2.16, 4, 0.62, 0.35, 0.14,
                              gmat, GLOW_LAMP)
    sk.spire_mast(hull, glow, 'guild-beacon-mast', (0.0, 22.6, 0.0), 8.0, 1.05,
                  hmat, gmat, SOOT, YELLOW, GLOW_LAMP, detail=detail)

    # =========================================================================
    # 6. ROTATING INNER DRYDOCK MAINTENANCE RAIL & SERVICE CARRIAGES (y = 0.8)
    # =========================================================================
    ring_y = 0.8
    rail_r = 10.4
    sk.ring_tube(rhull, 'maint-rail', (0.0, 0.0, 0.0), rail_r, 1.15, 0.85, hmat,
                 color=YELLOW, segs=28 if detail >= 2 else 14, bevel=0.10)
    sk.ring_tube(rhull, 'maint-rail-dk', (0.0, -0.52, 0.0), rail_r, 0.85, 0.35, hmat,
                 color=SOOT_DARK, segs=28 if detail >= 2 else 14)
    # 3 Traveling Yellow Service Gantry Carriages with bright worklamps & cobalt scanners
    for i in range(3):
        th = (2.0 * math.pi / 3.0) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.box(rhull, f'car-body-{i}', (cx * rail_r, 0.4, cz * rail_r), (2.4, 2.1, 3.8),
               hmat, color=YELLOW, bevel=0.14, rot_y=-th)
        sk.box(rhull, f'car-arm-{i}', (cx * (rail_r - 2.2), 0.2, cz * (rail_r - 2.2)),
               (3.4, 0.72, 1.15), hmat, color=SOOT_HI, bevel=0.08, rot_y=-th)
        sk.box(rglaze, f'car-diag-{i}', (cx * (rail_r - 0.9), 0.7, cz * (rail_r - 0.9)),
               (0.4, 0.9, 1.8), zmat, color=GLAZE_BLUE, rot_y=-th)
        sk.box(rglow, f'car-lamp-{i}', (cx * (rail_r - 3.95), 0.2, cz * (rail_r - 3.95)),
               (0.24, 0.65, 1.25), gmat, color=GLOW_LAMP, rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
