"""The Tithe Stone — The Redmarch authored hero landmark (monument, ~70 u tall).

Lore:
    "A ledger carved in rock ten decks tall. The names stop mid-column,
    chisel marks still fresh."

Architectural composition (~70 u tall, y in [-11.5, 58.6], footprint ~24 u):
    1. Split basalt roots stitched together with Red Ledger clamps.
    2. Colossal faceted split-basalt `carved_monolith` (y = 3.2..58.2) with a
       dramatic split upper crown cleft mended by bolted iron-and-copper tie
       plates, flanking basalt strata buttresses, and 4 massive bolted iron-
       and-copper clamp collars gripping the tapered shaft.
    3. Deeply recessed twin carved ledger columns on the front (+Z) face:
       - Left column: 15 completed chiseled debt tablets inlaid with tarnished
         copper name-bars and dried-blood crimson tally ticks.
       - Right column: 7 completed top tablets, a half-carved 8th tablet with
         snapped copper bar, then abruptly stopping mid-column into jagged raw
         freshly-chiseled basalt grooves & an abandoned hanging iron chisel rack.
    4. Multi-tier dark iron industrial scaffolding catwalks, caged ladder
       trusses, and twin cantilevered hoist davit cranes suspending a half-
       hoisted copper ledger tablet crate right beside the unfinished column.
    5. Banks of angled crimson-amber industrial work floodlights (`emissive` +
       `glaze`) illuminating the unfinished chisel marks, with
       `RIMWARD_FX_ANCHOR_FLOOD`.
"""
import math
import landmark_kit as lk

PALETTE = {
    'base': '#262220',
    'panel': '#9A6845',
    'accent': '#9E2D24',
    'emissive': '#E08C3A',
}

# Redmarch basalt, Red Ledger iron, tarnished copper, dried-blood crimson
BASALT       = '#262220'
BASALT_DARK  = '#1B1816'
BASALT_LITE  = '#38322F'
BASALT_FRESH = '#4B443E'  # Freshly chiseled raw basalt grooves
IRON         = '#1E1A15'
IRON_WORN    = '#302922'
COPPER       = '#9A6845'
COPPER_DARK  = '#754D32'
COPPER_BRIGHT = '#B8825A'
CRIMSON      = '#9E2D24'
CRIMSON_DARK = '#6E1E18'

GLOW_FLOOD   = '#E08C3A'
GLOW_HOT     = '#FFC675'
GLOW_CRIMSON = '#D63D2E'
GLAZE_LENS   = '#DF9E5B'

MONO_Y0 = 3.2
MONO_H = 54.6
MONO_W = 14.8
MONO_D = 8.4
MONO_TAPER = 0.78


def _shaft_scale(y):
    """Return horizontal taper scale of the carved monolith at height y."""
    shaft_bot = MONO_Y0 + MONO_H * 0.10 * 0.85
    shaft_top = MONO_Y0 + MONO_H * 0.92
    t = max(0.0, min(1.0, (y - shaft_bot) / max(1e-4, shaft_top - shaft_bot)))
    return 1.0 - (1.0 - MONO_TAPER) * t


def _add_split_monolith(hull, hmat, detail):
    """Fractured basalt roots, colossal carved monolith, and split crown."""
    rand = lk.rng(439301)

    # The split in the crown continues below the ledger. Unequal cleaved
    # lengths and parallel secondary splinters show the exposed basalt grain.
    for i, (x, z, w, d, length, col) in enumerate((
        (-3.45, 0.0, 9.9, 10.2, 15.7, BASALT_LITE),
        (4.1, 0.2, 8.7, 10.3, 10.2, BASALT),
        (0.9, 3.5, 3.6, 3.8, 8.4, BASALT_FRESH),
        (-7.2, -2.0, 3.2, 6.6, 7.6, BASALT),
        (6.1, -3.7, 5.1, 3.8, 12.7, BASALT_LITE),
    )):
        lk.fractured_spur(hull, f'ledger-split-{i}', (x, 4.3, z), w, d, length,
                          hmat, col, seed=439320 + i * 19)
    # Open clamp frame at the scaffold attachment. Returning copper ties
    # bridge the fracture on both faces without sealing the exposed ends.
    for side in (-1, 1):
        lk.box(hull, f'ledger-side-{side}', (side * 8.4, 4.05, 0), (1.8, .76, 11.6),
               hmat, color=IRON_WORN, bevel=.10, segments=1)
        lk.box(hull, f'ledger-brace-{side}', (0, 4.05, side * 5.2), (17.8, .78, 1.2),
               hmat, color=CRIMSON, bevel=.10, segments=1)
        for j, x in enumerate((-4.7, 4.9)):
            start = (x, -1.8 + j, side * 4.05)
            lk.strut(hull, f'ledger-cramp-{side}-{j}', (x * 1.6, 4.1, side * 5.6),
                     start, .68, hmat, color=COPPER, sides=4)
            lk.strut(hull, f'ledger-pin-{side}-{j}', (x, start[1], side * 2), start,
                     .88, hmat, color=IRON_WORN, sides=6)
            if detail >= 2:
                lk.cyl_z(hull, f'ledger-rivet-{side}-{j}', start, .28, .36, 8, hmat, color=COPPER_BRIGHT)

    # Corner tribute bollards
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            lk.oct_prism(hull, f'ped-bol-{int(sx)}-{int(sz)}',
                         (sx * 8.4, 4.95, sz * 5.2), 0.78, 0.64, 1.45, hmat,
                         color=IRON_WORN, bevel=0.08, segments=1)
            lk.oct_prism(hull, f'ped-cap-{int(sx)}-{int(sz)}',
                         (sx * 8.4, 5.76, sz * 5.2), 0.56, 0.48, 0.28, hmat,
                         color=COPPER, bevel=0.04, segments=1)

    # Colossal faceted split-basalt monolith (y = 3.2 to ~57.8)
    lk.carved_monolith(
        hull, 'tithe-monolith', (0.0, MONO_Y0, 0.0),
        MONO_W, MONO_H, MONO_D, hmat,
        color=BASALT, relief_color=BASALT_DARK,
        taper=MONO_TAPER, bands=4, chisel=0.11, seed=439302, detail=detail,
    )

    # Dramatic split-basalt crown shoulders crowning y = 50.5..58.6
    # Left shoulder taller & sharper, right shoulder sheared slightly lower by a deep cleft
    lk.box(hull, 'crown-left', (-2.45, 55.2, -0.15), (4.8, 6.8, 5.2), hmat,
           color=BASALT_LITE, bevel=0.32, segments=2 if detail >= 2 else 1,
           rot_euler=lk.brot_xyz(rx=0.04, ry=0.06, rz=0.10), ao_grad=0.22)
    lk.box(hull, 'crown-right', (2.75, 54.0, 0.10), (4.4, 5.6, 4.9), hmat,
           color=BASALT, bevel=0.30, segments=2 if detail >= 2 else 1,
           rot_euler=lk.brot_xyz(rx=-0.05, ry=-0.08, rz=-0.12), ao_grad=0.24)
    # Deep shadow cleft wedge & bolted iron-and-copper mend straps stitching the split crown
    lk.box(hull, 'crown-cleft', (0.15, 54.4, 0.0), (1.15, 5.4, 4.4), hmat,
           color=BASALT_DARK, bevel=0.08, segments=1)
    for mi, my in enumerate((52.8, 55.0)):
        for sz in (-1.0, 1.0):
            lk.box(hull, f'crown-mend-{mi}-{int(sz)}', (0.15, my, sz * 2.72),
                   (4.8, 0.68, 0.34), hmat, color=IRON if mi == 0 else COPPER,
                   bevel=0.05, segments=1)
            if detail >= 2:
                for bx in (-1.7, -0.9, 0.9, 1.7):
                    lk.cyl_z(hull, f'cm-bolt-{mi}-{int(sz)}-{int(bx*10)}',
                             (0.15 + bx, my, sz * 2.90), 0.14, 0.14, 6, hmat,
                             color=COPPER_BRIGHT if mi == 0 else IRON)

    # Flanking stepped basalt strata buttress ribs on -X, +X, and rear -Z faces
    for side in (-1.0, 1.0):
        lk.box(hull, f'buttress-lo-{int(side)}', (side * 7.55, 13.5, -0.6),
               (2.15, 19.2, 4.6), hmat, color=BASALT_DARK, bevel=0.22, segments=1,
               rot_euler=lk.brot_xyz(rx=0.0, ry=0.0, rz=-side * 0.07), ao_grad=0.26)
        lk.box(hull, f'buttress-hi-{int(side)}', (side * 6.55, 31.0, -0.8),
               (1.55, 18.0, 3.8), hmat, color=BASALT_LITE, bevel=0.18, segments=1,
               rot_euler=lk.brot_xyz(rx=0.0, ry=0.0, rz=-side * 0.05), ao_grad=0.22)
    # Rear basalt counter-spine ridge (-Z) so the monument reads dramatically from behind
    for bi in range(4):
        by = 12.0 + bi * 11.2
        s = _shaft_scale(by)
        lk.box(hull, f'rear-ridge-{bi}', (0.0, by, -MONO_D * 0.5 * s - 0.55),
               (4.2 * s, 9.6, 1.45), hmat, color=BASALT_DARK if bi % 2 == 0 else BASALT_LITE,
               bevel=0.16, segments=1, ao_grad=0.24)
        # Scattered jagged fracture ledges along flanks (lod0/lod1)
        if detail >= 2:
            for side in (-1.0, 1.0):
                lk.box(hull, f'strata-{bi}-{int(side)}',
                       (side * (MONO_W * 0.5 * s + 0.15), by + (rand() - 0.5) * 3.0, -1.8 + rand() * 1.4),
                       (0.85, 2.2 + rand() * 1.6, 2.4), hmat, color=BASALT_LITE,
                       bevel=0.10, segments=1)


def _add_clamp_collars(hull, hmat, detail):
    """4 heavy bolted Red Ledger iron-and-copper clamp collars gripping the monolith."""
    collar_ys = (11.2, 23.6, 36.2, 48.4)
    for ci, cy in enumerate(collar_ys):
        s = _shaft_scale(cy)
        cw = MONO_W * s + 1.15
        cd = MONO_D * s + 1.15
        # Heavy dark iron clamping beams hugging all 4 faces
        lk.box(hull, f'collar-f-{ci}', (0.0, cy, cd * 0.5), (cw + 0.35, 1.25, 0.72),
               hmat, color=IRON, bevel=0.08, segments=1)
        lk.box(hull, f'collar-b-{ci}', (0.0, cy, -cd * 0.5), (cw + 0.35, 1.25, 0.72),
               hmat, color=IRON, bevel=0.08, segments=1)
        lk.box(hull, f'collar-l-{ci}', (-cw * 0.5, cy, 0.0), (0.78, 1.25, cd + 0.35),
               hmat, color=IRON_WORN, bevel=0.08, segments=1)
        lk.box(hull, f'collar-r-{ci}', (cw * 0.5, cy, 0.0), (0.78, 1.25, cd + 0.35),
               hmat, color=IRON_WORN, bevel=0.08, segments=1)

        # Tarnished copper corner gusset shoes & dried-blood crimson tally plates
        for sx in (-1.0, 1.0):
            for sz in (-1.0, 1.0):
                lk.box(hull, f'collar-gus-{ci}-{int(sx)}-{int(sz)}',
                       (sx * (cw * 0.5 + 0.05), cy, sz * (cd * 0.5 + 0.05)),
                       (1.38, 1.62, 1.28), hmat, color=COPPER,
                       bevel=0.08, segments=1)
                if detail >= 2:
                    lk.cyl_z(hull, f'collar-bolt-{ci}-{int(sx)}-{int(sz)}',
                             (sx * (cw * 0.5 - 0.15), cy, sz * (cd * 0.5 + 0.72)),
                             0.20, 0.22, 6, hmat, color=COPPER_BRIGHT)
        # Crimson Red Ledger seal bar centered on front & back of each collar
        lk.box(hull, f'collar-seal-f-{ci}', (0.0, cy, cd * 0.5 + 0.38),
               (2.25, 0.76, 0.22), hmat, color=CRIMSON, bevel=0.04, segments=1)
        lk.box(hull, f'collar-seal-b-{ci}', (0.0, cy, -cd * 0.5 - 0.38),
               (2.85, 0.76, 0.22), hmat, color=CRIMSON_DARK, bevel=0.04, segments=1)

    # Vertical iron tension tie-rods linking the 4 clamp collars along the 4 corners
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            s0, s1 = _shaft_scale(collar_ys[0]), _shaft_scale(collar_ys[-1])
            p0 = (sx * (MONO_W * 0.5 * s0 + 0.72), collar_ys[0], sz * (MONO_D * 0.5 * s0 + 0.72))
            p1 = (sx * (MONO_W * 0.5 * s1 + 0.72), collar_ys[-1], sz * (MONO_D * 0.5 * s1 + 0.72))
            lk.strut(hull, f'tie-rod-{int(sx)}-{int(sz)}', p0, p1, 0.24, hmat,
                     color=COPPER_DARK, sides=6)


def _add_carved_ledger_columns(hull, hmat, detail):
    """Deeply recessed twin ledger columns on +Z face; right column stops mid-way!"""
    rand = lk.rng(439309)

    # Central dividing basalt pilaster between left and right columns
    for seg_i in range(4):
        sy = 14.0 + seg_i * 10.6
        s = _shaft_scale(sy)
        zf = MONO_D * 0.5 * s
        lk.box(hull, f'ledger-mid-pil-{seg_i}', (0.0, sy, zf + 0.16),
               (0.92, 10.4, 0.55), hmat, color=BASALT_LITE, bevel=0.06, segments=1)

    # Outer recessed stone surround rails flanking both columns
    for side in (-1.0, 1.0):
        s_lo, s_hi = _shaft_scale(8.5), _shaft_scale(48.5)
        p0 = (side * 5.25 * s_lo, 8.5, MONO_D * 0.5 * s_lo + 0.18)
        p1 = (side * 5.25 * s_hi, 48.5, MONO_D * 0.5 * s_hi + 0.18)
        lk.strut(hull, f'ledger-frame-{int(side)}', p0, p1, 0.62, hmat,
                 color=BASALT_DARK, sides=4)

    # Column header capitals (crimson & tarnished copper seals) at y = 49.5
    s_top = _shaft_scale(49.8)
    zf_top = MONO_D * 0.5 * s_top
    for ci, cx_unit in enumerate((-2.55, 2.55)):
        cx = cx_unit * s_top
        lk.box(hull, f'col-cap-{ci}', (cx, 49.9, zf_top + 0.24),
               (3.95 * s_top, 1.45, 0.58), hmat, color=COPPER, bevel=0.08, segments=1)
        lk.box(hull, f'col-seal-{ci}', (cx, 49.9, zf_top + 0.52),
               (2.25 * s_top, 0.72, 0.22), hmat, color=CRIMSON, bevel=0.04, segments=1)

    # 15 debt tablet rows descending from top (row 0 at y=46.6 down to row 14 at y=11.6)
    # Left column (col=0): ALL 15 rows carved & copper-inlaid.
    # Right column (col=1): rows 0..6 completed, row 7 HALF-CARVED, rows 8..14 RAW UNFINISHED STONE!
    n_rows = 15
    y_top = 46.4
    y_step = 2.48
    for row in range(n_rows):
        ry = y_top - row * y_step
        # Avoid colliding directly into iron clamp collars by nudging slightly
        if abs(ry - 36.2) < 0.75:
            ry += 0.65 if ry >= 36.2 else -0.65
        if abs(ry - 23.6) < 0.75:
            ry += 0.65 if ry >= 23.6 else -0.65
        s = _shaft_scale(ry)
        zf = MONO_D * 0.5 * s
        tab_w = 3.72 * s

        for col, cx_unit in enumerate((-2.55, 2.55)):
            cx = cx_unit * s
            # Right column stops abruptly mid-column!
            is_half_carved = (col == 1 and row == 7)
            is_unfinished = (col == 1 and row >= 8)

            if not is_unfinished and not is_half_carved:
                # Completed recessed iron-slate ledger tablet with copper name-bar & crimson tally
                lk.box(hull, f'tab-bg-{col}-{row}', (cx, ry, zf + 0.08),
                       (tab_w, 1.72, 0.30), hmat, color=IRON, bevel=0.04, segments=1)
                # Chiseled copper name inscription line
                bar_w = tab_w * (0.74 if row % 3 != 0 else 0.62)
                lk.box(hull, f'tab-cu-{col}-{row}', (cx - tab_w * 0.06, ry + 0.20, zf + 0.26),
                       (bar_w, 0.22, 0.14), hmat,
                       color=COPPER_BRIGHT if row % 2 == 0 else COPPER,
                       bevel=0.02, segments=1)
                if detail >= 2:
                    # Secondary sub-entry copper line & crimson Red Ledger debt tally ticks
                    lk.box(hull, f'tab-sub-{col}-{row}', (cx - tab_w * 0.12, ry - 0.26, zf + 0.25),
                           (bar_w * 0.76, 0.14, 0.12), hmat, color=COPPER_DARK,
                           bevel=0.01, segments=1)
                    lk.box(hull, f'tab-tal-{col}-{row}', (cx + tab_w * 0.36, ry, zf + 0.26),
                           (0.24, 0.88, 0.12), hmat, color=CRIMSON, bevel=0.01, segments=1)
            elif is_half_carved:
                # THE STOPPING POINT: half-carved tablet, jagged broken right side, fresh chisel scars!
                lk.box(hull, 'tab-half-bg', (cx - tab_w * 0.18, ry, zf + 0.08),
                       (tab_w * 0.58, 1.72, 0.30), hmat, color=IRON_WORN, bevel=0.04, segments=1)
                lk.box(hull, 'tab-half-cu', (cx - tab_w * 0.22, ry + 0.20, zf + 0.26),
                       (tab_w * 0.42, 0.22, 0.14), hmat, color=COPPER_BRIGHT,
                       bevel=0.02, segments=1)
                # Freshly chiseled raw diagonal rock scars cutting off the name mid-stroke
                for k in range(3):
                    lk.box(hull, f'chisel-cut-{k}',
                           (cx + tab_w * (0.14 + k * 0.13), ry + (k - 1) * 0.38, zf + 0.16),
                           (0.42, 0.85, 0.36), hmat, color=BASALT_FRESH,
                           bevel=0.03, segments=1,
                           rot_euler=lk.brot_xyz(rx=0.12, ry=0.0, rz=-0.38 + k * 0.18))
            else:
                # Raw, rough-hewn unfinished stone cavity with fresh diagonal chisel-groove ridges
                if detail >= 2 or row % 2 == 0:
                    n_grooves = 3 if detail >= 3 else 1
                    for g in range(n_grooves):
                        gx = cx + (rand() - 0.5) * tab_w * 0.72
                        gy = ry + (rand() - 0.5) * 1.15
                        lk.box(hull, f'raw-chisel-{row}-{g}', (gx, gy, zf + 0.10),
                               (0.95 + rand() * 0.75, 0.38 + rand() * 0.22, 0.32),
                               hmat, color=BASALT_FRESH if g % 2 == 0 else BASALT_LITE,
                               bevel=0.03, segments=1,
                               rot_euler=lk.brot_xyz(rx=0.08, ry=0.0, rz=(rand() - 0.5) * 0.55))


def _add_scaffolding_and_davits(hull, glow, glaze, hmat, gmat, zmat, detail):
    """Industrial scaffolding catwalks, ladder trusses, cantilevered hoist davits & floodlights."""
    # Main vertical scaffolding truss tower hugging the +X front-right flank (y = 4.4 to 36.2)
    lk.truss_tower(hull, 'scaf-tower-r', (8.8, 4.4, 3.2), 31.8, 3.4, 3.0,
                   bays=9 if detail >= 2 else 5, chord_t=0.22,
                   mat=hmat, color=IRON_WORN, detail=detail)

    # Secondary lower counter-scaffold on -X side (y = 4.4 to 17.5)
    lk.truss_tower(hull, 'scaf-tower-l', (-9.2, 4.4, 2.8), 13.2, 2.8, 2.5,
                   bays=4 if detail >= 2 else 2, chord_t=0.20,
                   mat=hmat, color=IRON, detail=detail)

    # 3 Cantilevered industrial catwalk platforms projecting across the front-right face
    # The middle platform at y = 26.2 sits directly in front of the unfinished mid-column!
    catwalk_levels = [
        # (name, y, x0, x1, z)
        ('cat-lo', 14.8, 1.0, 9.2, 5.85),
        ('cat-mid', 26.2, -0.6, 9.2, 5.55),  # Primary active carving deck
        ('cat-hi', 35.4, 1.4, 9.0, 5.20),
    ]
    for name, cy, x0, x1, cz in catwalk_levels:
        mid_x = (x0 + x1) * 0.5
        span_w = x1 - x0
        # Steel catwalk walkway grating deck + crimson safety kickplate
        lk.box(hull, f'{name}-deck', (mid_x, cy, cz), (span_w, 0.34, 2.15),
               hmat, color=IRON_WORN, bevel=0.05, segments=1)
        lk.box(hull, f'{name}-kick', (mid_x, cy + 0.34, cz + 1.02), (span_w, 0.34, 0.14),
               hmat, color=CRIMSON, bevel=0.02, segments=1)
        # Diagonal steel knee-braces back into the monolith/scaffold
        lk.strut(hull, f'{name}-brace-a', (x0 + 0.6, cy - 3.2, cz - 1.5),
                 (x0 + 0.6, cy - 0.15, cz + 0.7), 0.18, hmat, color=IRON, sides=4)
        lk.strut(hull, f'{name}-brace-b', (mid_x, cy - 3.0, cz - 1.5),
                 (mid_x, cy - 0.15, cz + 0.7), 0.18, hmat, color=IRON, sides=4)
        # Safety handrail & stanchions
        if detail >= 2:
            lk.strut(hull, f'{name}-rail-f', (x0, cy + 1.25, cz + 1.02),
                     (x1, cy + 1.25, cz + 1.02), 0.10, hmat, color=COPPER_DARK, sides=4)
            n_posts = 5 if detail >= 3 else 3
            for pi in range(n_posts):
                px = x0 + span_w * (pi / float(max(1, n_posts - 1)))
                lk.strut(hull, f'{name}-post-{pi}', (px, cy + 0.15, cz + 1.02),
                         (px, cy + 1.28, cz + 1.02), 0.09, hmat, color=IRON, sides=4)

    # Abandoned chisel tool-rack & iron plumb-line hanging at the active y=26.2 carving deck
    lk.box(hull, 'tool-chest', (5.4, 26.85, 5.55), (1.45, 0.92, 0.95),
           hmat, color=CRIMSON_DARK, bevel=0.06, segments=1)
    lk.strut(hull, 'plumb-line', (2.35, 29.8, 4.45), (2.35, 24.4, 4.45),
             0.06, hmat, color=COPPER_BRIGHT, sides=4)
    lk.oct_prism(hull, 'plumb-bob', (2.35, 24.15, 4.45), 0.24, 0.04, 0.58,
                 hmat, color=COPPER)

    # Vertical caged access ladder connecting the scaffolding decks (lod0/lod1)
    if detail >= 2:
        lx = 7.45
        lz = 4.92
        for dx in (-0.32, 0.32):
            lk.strut(hull, f'scaf-lad-{int(dx*100)}', (lx + dx, 4.6, lz),
                     (lx + dx, 36.2, lz), 0.08, hmat, color=IRON, sides=4)
        n_rungs = 24 if detail >= 3 else 12
        for k in range(n_rungs):
            ry = 5.4 + (30.2 * k / float(n_rungs))
            lk.strut(hull, f'scaf-rung-{k}', (lx - 0.32, ry, lz),
                     (lx + 0.32, ry, lz), 0.055, hmat, color=COPPER_DARK, sides=4)

    # --- Twin Cantilevered Industrial Hoist Davits ---
    # 1) Primary +X Hoist Davit cantilevered from y = 37.2 collar, suspending a copper tablet crate
    lk.truss_span(hull, 'davit-r-boom', (5.8, 37.6, 1.2), (12.8, 40.4, 4.8),
                  width=1.15, height=1.25, bays=5 if detail >= 2 else 3,
                  chord_t=0.18, mat=hmat, color=IRON_WORN, detail=detail)
    lk.strut(hull, 'davit-r-stay', (5.6, 48.2, 1.4), (12.6, 40.6, 4.8),
             0.16, hmat, color=COPPER_DARK, sides=4)
    # Pulley block + hoist cable + suspended half-hoisted copper ledger tablet crate
    lk.box(hull, 'davit-r-sheave', (12.6, 39.6, 4.8), (0.85, 1.15, 0.85),
           hmat, color=COPPER, bevel=0.06, segments=1)
    lk.strut(hull, 'davit-r-cable', (12.6, 39.2, 4.8), (12.6, 22.8, 4.8),
             0.09, hmat, color=IRON_WORN, sides=4)
    # Suspended ledger tablet shipping frame at y = 21.4
    lk.box(hull, 'crate-frame', (12.6, 21.4, 4.8), (3.1, 2.2, 0.95),
           hmat, color=IRON, bevel=0.08, segments=1, rot_y=0.22)
    lk.box(hull, 'crate-slab', (12.6, 21.4, 4.8), (2.5, 1.7, 1.06),
           hmat, color=COPPER, bevel=0.05, segments=1, rot_y=0.22)

    # 2) Upper -X Counter-Hoist Davit cantilevered from y = 48.6 collar
    lk.truss_span(hull, 'davit-l-boom', (-5.4, 48.6, 0.2), (-11.6, 51.2, 2.4),
                  width=0.95, height=1.05, bays=4 if detail >= 2 else 2,
                  chord_t=0.16, mat=hmat, color=IRON, detail=detail)
    lk.strut(hull, 'davit-l-knee', (-6.0, 41.2, 0.2), (-9.8, 50.0, 1.8),
             0.20, hmat, color=IRON_WORN, sides=4)
    lk.strut(hull, 'davit-l-cable', (-11.4, 50.8, 2.4), (-11.4, 38.5, 2.4),
             0.08, hmat, color=COPPER_DARK, sides=4)

    # --- Crimson-Amber Industrial Work Floodlights aimed at the unfinished column ---
    floods = [
        # (name, loc, aim_rot_euler, glow_col)
        ('flood-mid', (5.4, 27.6, 6.55), lk.brot_xyz(rx=0.18, ry=0.35, rz=0.0), GLOW_HOT),
        ('flood-hi', (6.4, 36.8, 6.20), lk.brot_xyz(rx=0.45, ry=0.30, rz=0.0), GLOW_FLOOD),
        ('flood-lo', (5.8, 16.2, 6.80), lk.brot_xyz(rx=-0.35, ry=0.25, rz=0.0), GLOW_FLOOD),
        ('flood-base-l', (-5.6, 5.65, 7.20), lk.brot_xyz(rx=-0.52, ry=-0.30, rz=0.0), GLOW_CRIMSON),
        ('flood-base-r', (5.6, 5.65, 7.20), lk.brot_xyz(rx=-0.52, ry=0.30, rz=0.0), GLOW_FLOOD),
        ('flood-davit', (11.8, 39.8, 5.10), lk.brot_xyz(rx=0.55, ry=0.45, rz=0.0), GLOW_CRIMSON),
    ]
    for name, floc, rot_e, gcol in floods:
        fx, fy, fz = floc
        # Armored work-flood lamp housing & yoke
        lk.box(hull, f'{name}-box', floc, (1.18, 0.78, 0.66), hmat,
               color=IRON, bevel=0.06, segments=1, rot_euler=rot_e)
        lk.box(hull, f'{name}-hood', (fx, fy + 0.36, fz - 0.12), (1.24, 0.14, 0.72),
               hmat, color=CRIMSON_DARK, bevel=0.02, segments=1, rot_euler=rot_e)
        # Glowing emitter face directed toward the stone (-Z relative to lamp)
        lk.box(glow, f'{name}-emit', (fx, fy, fz - 0.32), (0.94, 0.56, 0.12),
               gmat, color=gcol, bevel=0.02, segments=1, rot_euler=rot_e)
        # Protective amber flood glass visor
        lk.box(glaze, f'{name}-glass', (fx, fy, fz - 0.39), (1.02, 0.62, 0.08),
               zmat, color=GLAZE_LENS, bevel=0.01, segments=1, rot_euler=rot_e)

    # Red warning clearance lamps atop the crown & davit tips
    lk.box(glow, 'crown-warn-l', (-2.45, 58.65, -0.15), (0.34, 0.32, 0.34),
           gmat, color=GLOW_CRIMSON, bevel=0.02, segments=1)
    lk.box(glow, 'davit-l-warn', (-11.6, 51.9, 2.4), (0.30, 0.30, 0.30),
           gmat, color=GLOW_FLOOD, bevel=0.02, segments=1)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    _add_split_monolith(hull, hmat, detail)
    _add_clamp_collars(hull, hmat, detail)
    _add_carved_ledger_columns(hull, hmat, detail)
    _add_scaffolding_and_davits(hull, glow, glaze, hmat, gmat, zmat, detail)

    anchors = {}
    lk.fx_anchor(anchors, 'FLOOD', (5.4, 27.6, 6.2))
    lk.fx_anchor(anchors, 'FLOOD_BASE', (-5.6, 5.8, 7.2))
    lk.fx_anchor(anchors, 'CROWN', (0.0, 58.6, 0.0))

    return {
        'fx_anchors': anchors,
        'hull_metallic': 0.26,
        'hull_roughness': 0.78,
        'emissive_strength': 2.3,
    }
