"""The Shepherd — Freehold Drift authored hero landmark (beacon, ~57 u tall).

Lore:
    "A navigation beacon, older than the charts that cite it. Still
    broadcasting a lane nobody flies."

Architectural composition (~57 u tall, y in [-10.3, 46.8], footprint ~18 u):
    1. Split-truss ballast spindle with a warm return lamp, mismatched
       riveted Freehold hull-patch plates (weathered brown, faded cream, barn
       red, faded slate-blue), lower service gallery, and a deeply recessed
       memorial dedication plaque frame on the +Z face with warm uplights.
    2. Towering diagonal-braced open lattice `truss_tower` braced by 4 heavy
       tension guy-struts to outboard cable junctions, with a central armored
       waveguide column and mid-height crow's-nest maintenance deck.
    3. Tiered stack of 3 deep `parabolic_dish` lane receivers cantilevered on
       steel booms and aimed rimward (+Z), each uniquely patched and braced.
    4. Static octagonal lantern gallery and barn-red storm cupola enclosing a
       rotating warm-amber Fresnel lantern cage (`spin_hull` + `spin_emissive`
       + `spin_glaze`) pivoting cleanly around the lamp center (0, 40.6, 0).
    5. Runtime FX anchors `RIMWARD_FX_ANCHOR_LAMP` and `RIMWARD_FX_ANCHOR_BEAM`
       at the lantern optic and lamp crown.
"""
import math
import landmark_kit as lk

PALETTE = {
    'base': '#6F5843',
    'panel': '#C9B99A',
    'accent': '#9A4436',
    'emissive': '#FFD48A',
}

# Warm weathered Freehold patchwork tones
BROWN      = '#6F5843'
BROWN_DARK = '#4E3D2E'
BROWN_LITE = '#876D55'
CREAM      = '#C9B99A'
CREAM_DIM  = '#A9997C'
BARN_RED   = '#9A4436'
RED_DARK   = '#753126'
SLATE_BLUE = '#56728B'
BLUE_DIM   = '#3F576C'
STEEL      = '#605A52'
IRON       = '#3B3732'
RECESS     = '#23201D'
BRASS      = '#B58952'

GLOW_AMBER = '#FFD48A'
GLOW_CORE  = '#FFF0C4'
GLOW_WARM  = '#E89E4A'
GLAZE_LENS = '#F0C574'

LAMP_Y = 40.6


def _add_plaque(hull, glow, hmat, gmat, detail):
    """Recessed memorial dedication plaque frame near the base on the +Z face."""
    py = 2.95
    pz = 4.62
    # Heavy bolted backing mount
    lk.box(hull, 'plaque-mount', (0.0, py, pz - 0.16), (3.15, 2.15, 0.34),
           hmat, color=IRON, bevel=0.08, segments=2 if detail >= 2 else 1)
    # Outer weathered-cream stepped bezel frame (4 mitered bars)
    lk.box(hull, 'plaque-top', (0.0, py + 0.92, pz + 0.04), (3.00, 0.28, 0.28),
           hmat, color=CREAM, bevel=0.04, segments=1)
    lk.box(hull, 'plaque-bot', (0.0, py - 0.92, pz + 0.04), (3.00, 0.28, 0.28),
           hmat, color=CREAM_DIM, bevel=0.04, segments=1)
    lk.box(hull, 'plaque-l', (-1.36, py, pz + 0.04), (0.28, 1.62, 0.28),
           hmat, color=CREAM, bevel=0.04, segments=1)
    lk.box(hull, 'plaque-r', (1.36, py, pz + 0.04), (0.28, 1.62, 0.28),
           hmat, color=CREAM_DIM, bevel=0.04, segments=1)
    # Recessed dark memorial bronze tablet
    lk.box(hull, 'plaque-plate', (0.0, py, pz - 0.02), (2.42, 1.54, 0.10),
           hmat, color=RECESS, bevel=0.02, segments=1)
    # Engraved brass inscription header & memorial lines
    lk.box(hull, 'plaque-hdr', (0.0, py + 0.50, pz + 0.05), (1.85, 0.14, 0.06),
           hmat, color=BRASS, bevel=0.01, segments=1)
    n_lines = 5 if detail >= 2 else 3
    for i in range(n_lines):
        w = 2.02 if i % 2 == 0 else 1.64
        if i == n_lines - 1:
            w = 1.18
        lk.box(hull, f'plaque-ln{i}', (-0.08 if i == n_lines - 1 else 0.0,
                                      py + 0.22 - i * 0.20, pz + 0.05),
               (w, 0.065, 0.05), hmat, color=BRASS if i < 2 else CREAM_DIM,
               bevel=0.01, segments=1)
    # Corner mounting bolts & protective hood brow
    lk.box(hull, 'plaque-brow', (0.0, py + 1.12, pz + 0.18), (3.12, 0.14, 0.42),
           hmat, color=BARN_RED, bevel=0.03, segments=1)
    if detail >= 2:
        for sx in (-1.22, 1.22):
            for sy in (-0.78, 0.78):
                lk.cyl_z(hull, f'plaque-bolt-{int(sx*10)}-{int(sy*10)}',
                         (sx, py + sy, pz + 0.18), 0.075, 0.10, 6, hmat, color=BRASS)
    # Twin warm memorial uplight strips tucked under the brow & sill
    lk.box(glow, 'plaque-glow-top', (0.0, py + 1.02, pz + 0.22), (1.80, 0.08, 0.08),
           gmat, color=GLOW_AMBER, bevel=0.01, segments=1)
    for sx in (-1.05, 1.05):
        lk.box(glow, f'plaque-pip-{int(sx*10)}', (sx, py - 0.92, pz + 0.20),
               (0.18, 0.10, 0.08), gmat, color=GLOW_WARM, bevel=0.01, segments=1)


def _add_ballast_spindle(hull, glow, hmat, gmat, detail):
    """Octagonal ballast spindle with mismatched riveted hull patches."""
    rand = lk.rng(439101)

    # Opposite the lantern, four tension runs close around a small return
    # optic. Leave the truss bays open to preserve the forked silhouette.
    lk.oct_prism(hull, 'ballast-shoulder', (0, -2.15, 0), 3.50, 5.66, 2.7, hmat,
                 color=STEEL, bevel=.12, segments=1)
    lk.oct_prism(hull, 'ballast-return', (0, -5.25, 0), 1.1, 2.3, 4.0, hmat,
                 color=BROWN_DARK, bevel=.12, segments=1)
    lk.rib_collar(hull, 'return-coupler', (0, -3.5, 0), 2.85, .95, .72, 8,
                  hmat, color=BARN_RED, rib_color=CREAM_DIM, detail=detail)
    lk.oct_prism(hull, 'return-shroud', (0, -7.85, 0), 1.22, 2.0, 1.7, hmat,
                 color=SLATE_BLUE, bevel=.10, segments=1)
    lk.oct_prism(hull, 'return-brow', (0, -8.6, 0), 1.34, 1.44, .46, hmat,
                 color=BRASS, bevel=.04, segments=1)
    lk.crystal_shard(glow, 'return-optic', (0, -8.94, 0), .78, 2.72, gmat,
                     sides=8, color=GLOW_WARM, role='emissive')
    for i in range(4):
        ang = i * math.pi * .5
        c, s = math.cos(ang), math.sin(ang)
        lk.strut(hull, f'return-rib-{i}', (c * 5.42, -.7, s * 5.42),
                 (c * 1.6, -7.72, s * 1.6), .52, hmat, color=CREAM_DIM, sides=4)
        if detail >= 2:
            lk.strut(hull, f'return-feed-{i}', (c * 3.34, -3.47, s * 3.34),
                     (c * 1.78, -7.3, s * 1.78), .25, hmat, color=BRASS)
    # Primary massive octagonal ballast drum
    lk.oct_prism(hull, 'ballast-core', (0.0, 1.95, 0.0), 5.65, 4.95, 5.8, hmat,
                 color=BROWN, bevel=0.18, segments=2 if detail >= 2 else 1, ao_grad=0.24)
    # Upper stepped collar & service deck
    lk.oct_prism(hull, 'ballast-cap', (0.0, 5.55, 0.0), 4.95, 4.40, 1.45, hmat,
                 color=BROWN_DARK, bevel=0.14, segments=2 if detail >= 2 else 1, ao_grad=0.18)
    lk.rib_collar(hull, 'ballast-deck-ring', (0.0, 6.42, 0.0), 4.55, 0.85, 0.56,
                  8, hmat, color=STEEL, rib_color=CREAM_DIM, detail=detail)

    # Mismatched riveted Freehold hull-patch plates bolted across the 8 octagonal faces
    patch_colors = [
        BARN_RED, CREAM, SLATE_BLUE, BROWN_LITE,
        CREAM_DIM, RED_DARK, BLUE_DIM, BROWN,
    ]
    for i in range(8):
        ang = (math.tau * i / 8.0) + (math.pi / 8.0)
        # Skip front (+Z) center where the memorial plaque lives; keep side trim
        nx, nz = math.sin(ang), math.cos(ang)
        if nz > 0.85:
            continue
        col_lo = patch_colors[i % len(patch_colors)]
        col_hi = patch_colors[(i + 3) % len(patch_colors)]
        # Lower armored patch plate
        r_lo = 4.92
        lk.box(hull, f'patch-lo-{i}', (nx * r_lo, 1.35 + (rand() - 0.5) * 0.25, nz * r_lo),
               (3.10 + (rand() - 0.5) * 0.45, 2.35, 0.24), hmat,
               color=col_lo, bevel=0.05, segments=1, rot_y=ang)
        # Upper mismatched weld-on patch plate
        r_hi = 4.62
        lk.box(hull, f'patch-hi-{i}', (nx * r_hi, 3.85 + (rand() - 0.5) * 0.25, nz * r_hi),
               (2.65 + (rand() - 0.5) * 0.40, 1.95, 0.22), hmat,
               color=col_hi, bevel=0.05, segments=1, rot_y=ang)
        # Heavy steel vertical buttress rib between faces
        corner_ang = math.tau * i / 8.0
        cx, cz = math.sin(corner_ang) * 5.20, math.cos(corner_ang) * 5.20
        lk.box(hull, f'ballast-rib-{i}', (cx, 2.35, cz), (0.48, 6.20, 0.86),
               hmat, color=IRON if i % 2 == 0 else STEEL, bevel=0.06, segments=1,
               rot_y=corner_ang)

        # Rivet fastener studs along patch corners on lod0
        if detail >= 3:
            tx, tz = math.cos(ang), -math.sin(ang)
            for sy in (0.65, 2.05, 3.35, 4.45):
                for sx in (-1.05, 1.05):
                    rr = r_lo + 0.14 if sy < 2.5 else r_hi + 0.13
                    rx = nx * rr + tx * sx
                    rz = nz * rr + tz * sx
                    lk.box(hull, f'riv-{i}-{int(sy*10)}-{int(sx*10)}', (rx, sy, rz),
                           (0.11, 0.11, 0.10), hmat, color=IRON, bevel=0.02, segments=1,
                           rot_y=ang)

    # Lower service gallery handrail & stanchions at y = 6.7..7.55
    if detail >= 2:
        lk.ring_tube(hull, 'base-handrail', (0.0, 7.52, 0.0), 4.78, 0.14, 0.14,
                     hmat, color=CREAM_DIM, segs=16, bevel=0.02)
        for i in range(8):
            th = math.tau * i / 8.0
            sx, sz = math.cos(th) * 4.78, math.sin(th) * 4.78
            lk.strut(hull, f'base-post-{i}', (sx, 6.62, sz), (sx, 7.56, sz),
                     0.13, hmat, color=IRON, sides=4)

    # Salvage power junction cabinet & warm dock indicator lamp on +X side
    lk.box(hull, 'base-jbox', (3.65, 7.45, -1.55), (1.35, 1.65, 1.55),
           hmat, color=SLATE_BLUE, bevel=0.08, segments=1, rot_y=0.35)
    lk.box(hull, 'base-jbox-cap', (3.65, 8.34, -1.55), (1.48, 0.18, 1.68),
           hmat, color=BARN_RED, bevel=0.04, segments=1, rot_y=0.35)
    lk.box(glow, 'base-jbox-lamp', (4.35, 7.82, -1.32), (0.14, 0.24, 0.24),
           gmat, color=GLOW_AMBER, bevel=0.02, segments=1, rot_y=0.35)

    # Recessed memorial dedication plaque on +Z face
    _add_plaque(hull, glow, hmat, gmat, detail)


def _add_guy_struts_and_mast(hull, glow, hmat, gmat, detail):
    """Towering open lattice truss_tower, central waveguide core, and 4 tension guy-struts."""
    # Main tapered 4-leg open lattice tower from y=6.5 to y=36.0
    lk.truss_tower(hull, 'mast-truss', (0.0, 6.5, 0.0), 29.5, 4.9, 2.35,
                   bays=10 if detail >= 2 else 6, chord_t=0.34,
                   mat=hmat, color=STEEL, detail=detail)

    # Central armored waveguide & power riser column inside the lattice
    lk.oct_prism(hull, 'mast-core-lo', (0.0, 14.0, 0.0), 1.15, 0.95, 15.4, hmat,
                 color=BROWN_DARK, bevel=0.06, segments=1, ao_grad=0.20)
    lk.oct_prism(hull, 'mast-core-hi', (0.0, 28.8, 0.0), 0.95, 0.78, 14.8, hmat,
                 color=CREAM_DIM, bevel=0.06, segments=1, ao_grad=0.18)

    # Structural splice collars & faded-red beacon marker bands along the riser
    for bi, (by, rad, col) in enumerate((
        (11.8, 1.24, BARN_RED),
        (17.2, 1.12, SLATE_BLUE),
        (23.5, 1.04, BARN_RED),
        (30.4, 0.96, CREAM),
    )):
        lk.rib_collar(hull, f'core-collar-{bi}', (0.0, by, 0.0), rad, 0.34, 0.62,
                      8 if detail >= 2 else 4, hmat, color=col, rib_color=IRON, detail=detail)

    # Mid-tower maintenance crow's-nest platform at y = 19.6
    lk.oct_prism(hull, 'mid-deck', (0.0, 19.6, 0.0), 3.35, 3.65, 0.62, hmat,
                 color=BROWN, bevel=0.08, segments=1)
    lk.ring_tube(hull, 'mid-kick', (0.0, 20.12, 0.0), 3.56, 0.24, 0.44, hmat,
                 color=BARN_RED, segs=12, bevel=0.03)
    if detail >= 2:
        lk.ring_tube(hull, 'mid-rail', (0.0, 20.88, 0.0), 3.58, 0.12, 0.12, hmat,
                     color=CREAM_DIM, segs=12, bevel=0.02)
        for i in range(8):
            th = math.tau * i / 8.0
            rx, rz = math.cos(th) * 3.55, math.sin(th) * 3.55
            lk.strut(hull, f'mid-post-{i}', (rx, 20.0, rz), (rx, 20.92, rz),
                     0.11, hmat, color=IRON, sides=4)
            # Underside corbel bracket
            lk.strut(hull, f'mid-corb-{i}', (math.cos(th) * 1.65, 17.8, math.sin(th) * 1.65),
                     (rx * 0.92, 19.4, rz * 0.92), 0.18, hmat, color=STEEL, sides=4)
    # 4 corner clearance marker lights on crow's nest
    for i in range(4):
        th = math.tau * i / 4.0 + math.pi * 0.25
        lk.box(glow, f'mid-lamp-{i}', (math.cos(th) * 3.66, 20.22, math.sin(th) * 3.66),
               (0.24, 0.24, 0.24), gmat, color=GLOW_WARM, bevel=0.02, segments=1)

    # Service ladder climbing the -X face of the core column (lod0/lod1)
    if detail >= 2:
        for sx in (-0.34, 0.34):
            lk.strut(hull, f'ladder-rail-{int(sx*100)}',
                     (-1.26, 7.2, sx), (-0.98, 35.6, sx), 0.09, hmat, color=IRON, sides=4)
        step_n = 22 if detail >= 3 else 11
        for k in range(step_n):
            t = k / float(step_n)
            ly = 7.8 + t * 27.2
            lx = -1.25 + t * 0.27
            lk.strut(hull, f'ladder-r-{k}', (lx, ly, -0.34), (lx, ly, 0.34),
                     0.06, hmat, color=STEEL, sides=4)

    # Each guy passes through a sheave and returns to the ventral shroud.
    for i in range(4):
        ang = math.pi * .25 + i * math.pi * .5
        cx, cz = math.cos(ang), math.sin(ang)
        px, pz = cx * 9.2, cz * 9.2
        sheave = (px, 1.55, pz)
        lk.cyl_z(hull, f'sheave-{i}', sheave, 1.0, .92, 10, hmat,
                 color=BARN_RED if i % 2 == 0 else SLATE_BLUE, bevel=.06, rot_y=-ang)
        lk.cyl_z(hull, f'sheave-pin-{i}', sheave, .47, 1.25, 8, hmat,
                 color=BRASS, bevel=.04, rot_y=-ang)
        lk.strut(hull, f'sheave-boom-{i}', (cx * 4.8, 3.55, cz * 4.8),
                 sheave, .68, hmat, color=IRON)
        lk.strut(hull, f'sheave-tie-{i}', (cx * 5.25, -.72, cz * 5.25),
                 sheave, .42, hmat, color=STEEL)
        lk.strut(hull, f'guy-return-{i}', sheave, (cx * 1.6, -7.52, cz * 1.6),
                 .26, hmat, color=BRASS)
        mast_hi = (cx * 1.92, 24.6, cz * 1.92)
        lk.strut(hull, f'guy-hi-{i}', sheave, mast_hi, 0.24, hmat, color=STEEL, sides=6)

        # Secondary lower knee-brace strut up to y=13.4
        mast_lo = (cx * 2.58, 13.4, cz * 2.58)
        lk.strut(hull, f'guy-lo-{i}', sheave, mast_lo, 0.20, hmat, color=BROWN_LITE, sides=6)

        # Turnbuckle tension sleeve halfway along the main guy-strut
        if detail >= 2:
            mx = sheave[0] * 0.55 + mast_hi[0] * 0.45
            my = sheave[1] * 0.55 + mast_hi[1] * 0.45
            mz = sheave[2] * 0.55 + mast_hi[2] * 0.45
            tx = sheave[0] * 0.45 + mast_hi[0] * 0.55
            ty = sheave[1] * 0.45 + mast_hi[1] * 0.55
            tz = sheave[2] * 0.45 + mast_hi[2] * 0.55
            lk.strut(hull, f'guy-tb-{i}', (mx, my, mz), (tx, ty, tz),
                     0.42, hmat, color=BARN_RED if i % 2 == 0 else BRASS, sides=6)


def _add_dish_stack(hull, glow, hmat, gmat, detail):
    """Tiered stack of 3 deep parabolic_dish receivers aimed rimward (+Z)."""
    dishes = [
        # (name, y, x_off, z_off, radius, depth, pitch_rx, yaw_ry, bowl_col, trim_col)
        ('dish-lo', 23.6, -0.55, 3.85, 4.35, 1.55, 1.18, -0.14, CREAM, BARN_RED),
        ('dish-mid', 28.6, 0.72, 3.40, 3.45, 1.25, 1.12, 0.16, SLATE_BLUE, CREAM),
        ('dish-hi', 33.1, -0.30, 2.85, 2.60, 0.98, 1.06, -0.06, BROWN_LITE, BRASS),
    ]
    for name, dy, dx, dz, rad, dep, rx, ry, col, tcol in dishes:
        # Cantilevered steel mounting boom & rear yoke box from lattice to dish
        lk.box(hull, f'{name}-yoke', (dx * 0.55, dy, dz * 0.52),
               (1.15, 0.85, dz * 0.88), hmat, color=IRON, bevel=0.06, segments=1)
        lk.strut(hull, f'{name}-brace-dn', (0.0, dy - 2.35, 1.35),
                 (dx, dy - 0.35, dz * 0.82), 0.24, hmat, color=STEEL, sides=6)
        lk.strut(hull, f'{name}-brace-up', (0.0, dy + 1.85, 1.20),
                 (dx, dy + 0.35, dz * 0.78), 0.20, hmat, color=STEEL, sides=6)

        # Deep parabolic dish bowl opening rimward (+Z, pitched slightly upward)
        lk.parabolic_dish(
            hull, name, (dx, dy, dz), rad, dep, hmat,
            color=col, trim_color=tcol,
            radial_segs=22 if detail >= 3 else (14 if detail >= 2 else 10),
            ring_steps=6 if detail >= 2 else 3,
            thickness=max(0.14, rad * 0.065),
            feed_horn=True,
            rot_euler=lk.brot_xyz(rx=rx, ry=ry, rz=0.0),
            detail=detail,
        )

        # Rear reinforcement hub drum behind dish
        lk.oct_prism(hull, f'{name}-back', (dx, dy - 0.12, dz - 0.48),
                     rad * 0.34, rad * 0.26, 0.92, hmat, color=tcol,
                     bevel=0.05, segments=1,
                     rot_euler=lk.brot_xyz(rx=rx, ry=ry, rz=0.0))

        # Warm amber transceiver pip at focal tip
        # Local +Y rotated by rx then ry: (sin(rx)*sin(ry), cos(rx), sin(rx)*cos(ry))
        focal = dep + rad * 0.58 + rad * 0.14
        fx = dx + focal * math.sin(rx) * math.sin(ry)
        fy = dy + focal * math.cos(rx)
        fz = dz + focal * math.sin(rx) * math.cos(ry)
        lk.oct_prism(glow, f'{name}-tip', (fx, fy, fz), 0.16, 0.10, 0.28,
                     gmat, color=GLOW_AMBER, rot_euler=lk.brot_xyz(rx=rx, ry=ry, rz=0.0))


def _add_lantern_crown(buckets, mats, detail):
    """Static lantern gallery + storm cupola + rotating Fresnel lantern cage."""
    hull = buckets['hull']
    glow = buckets['emissive']
    shull = buckets['spin_hull']
    sglow = buckets['spin_emissive']
    sglaze = buckets['spin_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # --- Static Lantern Gallery Deck (y = 36.0 to 37.6) ---
    lk.oct_prism(hull, 'gallery-corbel', (0.0, 36.1, 0.0), 1.95, 3.85, 1.55, hmat,
                 color=BROWN_DARK, bevel=0.10, segments=1, ao_grad=0.22)
    lk.oct_prism(hull, 'gallery-deck', (0.0, 37.15, 0.0), 4.05, 4.15, 0.65, hmat,
                 color=CREAM, bevel=0.09, segments=2 if detail >= 2 else 1)
    lk.ring_tube(hull, 'gallery-band', (0.0, 37.56, 0.0), 3.92, 0.28, 0.34, hmat,
                 color=BARN_RED, segs=16 if detail >= 2 else 10, bevel=0.03)
    if detail >= 2:
        lk.ring_tube(hull, 'gallery-rail', (0.0, 38.48, 0.0), 4.02, 0.12, 0.12, hmat,
                     color=CREAM_DIM, segs=16, bevel=0.02)
        for i in range(8):
            th = math.tau * i / 8.0
            rx, rz = math.cos(th) * 3.98, math.sin(th) * 3.98
            lk.strut(hull, f'gal-post-{i}', (rx, 37.45, rz), (rx, 38.52, rz),
                     0.11, hmat, color=IRON, sides=4)
            # Supporting corbel struts down to lattice top
            lk.strut(hull, f'gal-corb-{i}', (math.cos(th) * 1.45, 34.4, math.sin(th) * 1.45),
                     (rx * 0.90, 36.95, rz * 0.90), 0.18, hmat, color=STEEL, sides=4)

    # Static lantern house base pedestal + 4 outer structural storm pillars holding cupola
    lk.oct_prism(hull, 'lantern-ped', (0.0, 38.05, 0.0), 2.65, 2.45, 1.15, hmat,
                 color=IRON, bevel=0.08, segments=1)
    for i in range(4):
        th = math.tau * i / 4.0 + math.pi * 0.25
        rx, rz = math.cos(th) * 2.52, math.sin(th) * 2.52
        lk.strut(hull, f'storm-pillar-{i}', (rx, 37.55, rz), (rx * 0.94, 43.35, rz * 0.94),
                 0.22, hmat, color=IRON, sides=6)
        # Small warm clearance lights at gallery rim
        gx, gz = math.cos(th) * 4.18, math.sin(th) * 4.18
        lk.box(glow, f'gal-lamp-{i}', (gx, 37.56, gz), (0.26, 0.26, 0.26),
               gmat, color=GLOW_WARM, bevel=0.02, segments=1)

    # --- Static Storm Cupola Roof & Lightning Finial (y = 43.1 to 46.8) ---
    lk.oct_prism(hull, 'cupola-eave', (0.0, 43.35, 0.0), 2.95, 2.75, 0.56, hmat,
                 color=CREAM, bevel=0.08, segments=1)
    lk.dome(hull, 'cupola-dome', (0.0, 43.62, 0.0), 2.58, 1.95, hmat,
            color=BARN_RED, u_segs=16 if detail >= 2 else 10, v_rings=6 if detail >= 2 else 4)
    lk.oct_prism(hull, 'cupola-ball', (0.0, 45.75, 0.0), 0.46, 0.36, 0.58, hmat,
                 color=BRASS, bevel=0.06, segments=1)
    lk.tapered_cyl(hull, 'cupola-finial', (0.0, 46.38, 0.0), 0.14, 0.04, 1.10, hmat,
                   sides=8, color=STEEL, bevel=0.01, segments=1)
    lk.oct_prism(glow, 'cupola-tip-glow', (0.0, 46.88, 0.0), 0.16, 0.08, 0.24, gmat,
                 color=GLOW_AMBER)

    # --- ROTATING FRESNEL LANTERN CAGE (pivots around (0, LAMP_Y, 0)) ---
    # Brass & barn-red rotating turntable collars
    lk.rib_collar(shull, 'fresnel-bot-ring', (0.0, LAMP_Y - 1.72, 0.0), 1.92, 0.36, 0.34,
                  8 if detail >= 2 else 4, hmat, color=BRASS, rib_color=BARN_RED, detail=detail)
    lk.rib_collar(shull, 'fresnel-top-ring', (0.0, LAMP_Y + 1.72, 0.0), 1.92, 0.36, 0.34,
                  8 if detail >= 2 else 4, hmat, color=BRASS, rib_color=BARN_RED, detail=detail)
    # 4 vertical brass optical mullions framing the rotating drum
    for i in range(4):
        th = math.tau * i / 4.0 + math.pi * 0.25
        mx, mz = math.cos(th) * 2.02, math.sin(th) * 2.02
        lk.strut(shull, f'fresnel-mul-{i}', (mx, LAMP_Y - 1.72, mz),
                 (mx, LAMP_Y + 1.72, mz), 0.18, hmat, color=BRASS, sides=6)

    # Twin opposing sculpted brass lighthouse bullseye hoods (+Z and -Z faces)
    for side_idx, sz in enumerate((-1.0, 1.0)):
        rot_y = 0.0 if sz > 0 else math.pi
        # Outer cylindrical bullseye bezel protruding from drum
        lk.cyl_z(shull, f'bull-bezel-{side_idx}', (0.0, LAMP_Y, sz * 1.98),
                 1.18, 0.42, 12 if detail >= 2 else 8, hmat, color=BARN_RED, bevel=0.05)
        lk.cyl_z(shull, f'bull-brass-{side_idx}', (0.0, LAMP_Y, sz * 2.18),
                 1.02, 0.22, 12 if detail >= 2 else 8, hmat, color=BRASS, bevel=0.04)
        # Stepped concentric Fresnel glaze rings around bullseye
        lk.cyl_z(sglaze, f'bull-glass-{side_idx}', (0.0, LAMP_Y, sz * 2.14),
                 0.90, 0.24, 12 if detail >= 2 else 8, zmat, color=GLAZE_LENS)
        # Bright focal bullseye lamp face
        lk.cyl_z(sglow, f'bull-core-{side_idx}', (0.0, LAMP_Y, sz * 2.02),
                 0.64, 0.30, 10 if detail >= 2 else 6, gmat, color=GLOW_CORE)
        # Side shielding vanes framing the beam
        if detail >= 2:
            for sx in (-1.0, 1.0):
                lk.box(shull, f'bull-vane-{side_idx}-{int(sx)}',
                       (sx * 1.24, LAMP_Y, sz * 2.25), (0.14, 1.65, 0.68),
                       hmat, color=BROWN_DARK, bevel=0.02, segments=1, rot_y=rot_y)

    # Rotating stepped Fresnel optical glass barrel (glaze)
    segs = 16 if detail >= 2 else 10
    lk.tapered_cyl(sglaze, 'fresnel-drum', (0.0, LAMP_Y, 0.0), 1.84, 1.84, 3.16,
                   zmat, sides=segs, color=GLAZE_LENS, bevel=0.04, segments=1)
    if detail >= 2:
        for ry in (-1.05, -0.52, 0.52, 1.05):
            lk.ring_tube(sglaze, f'fresnel-prism-{int(ry*100)}', (0.0, LAMP_Y + ry, 0.0),
                         1.92, 0.18, 0.20, zmat, color=GLOW_AMBER, segs=segs, bevel=0.03)

    # Incandescent warm-amber lighthouse core filament column (spin_emissive)
    lk.tapered_cyl(sglow, 'lamp-core', (0.0, LAMP_Y, 0.0), 1.12, 1.12, 2.75,
                   gmat, sides=12 if detail >= 2 else 8, color=GLOW_CORE, bevel=0.06, segments=1)
    lk.ring_tube(sglow, 'lamp-equator', (0.0, LAMP_Y, 0.0), 1.38, 0.32, 0.58,
                 gmat, color=GLOW_AMBER, segs=12 if detail >= 2 else 8, bevel=0.04)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    hmat, gmat = mats['hull'], mats['emissive']

    _add_ballast_spindle(hull, glow, hmat, gmat, detail)
    _add_guy_struts_and_mast(hull, glow, hmat, gmat, detail)
    _add_dish_stack(hull, glow, hmat, gmat, detail)
    _add_lantern_crown(buckets, mats, detail)

    anchors = {}
    lk.fx_anchor(anchors, 'LAMP', (0.0, LAMP_Y, 0.0))
    lk.fx_anchor(anchors, 'BEAM', (0.0, LAMP_Y + 0.35, 0.0))

    return {
        'fx_anchors': anchors,
        'spin_origin': (0.0, LAMP_Y, 0.0),
        'spin_pivot': (0.0, LAMP_Y, 0.0),
        'spin_axis': 'y',
        'spin_speed': 0.42,
        'hull_metallic': 0.42,
        'hull_roughness': 0.62,
        'emissive_strength': 2.4,
    }
