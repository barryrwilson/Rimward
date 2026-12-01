"""Veridian Combine orbital station — Extraction & Survey Complex.

Visual charter: docs/FactionExamples/01-veridian-combine-station.png
Palette harmony: scripts/ship_skins/veridian.py
  - Primary graphite armor:  #2B363C / #36444B
  - Pale structural alloy:   #869B96 / #6B807B
  - Dark mechanical recess:  #1B2328
  - Muted emerald trim:      #4A9178
  - Survey bay & window HDR: #9AE8C8 (pale emerald-white), #52C99A (emerald),
                             #E5BE70 (warm dock approach markers)
  - Survey glass canopy:     #3F7C6B (reflective emerald-slate glaze)

Architectural composition (strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Central terraced hexagonal Registry Citadel with recessed multi-deck
     emerald window galleries and stepped chamfered roof plates.
  2. Tall octagonal/ziggurat Assay Command Spire rising to y = 29.5 (+ beacon at 31).
  3. Forward-left broad hexagonal Survey Platform with tall sensor mast &
     twin armored bow docking berths.
  4. Starboard-aft Ore & Sample Silo Battery (2 x 4 vertical extraction silos
     with ribbed alloy collars, header manifold, and vent needles).
  5. Aft-port Secondary Assay Deck crowned with angled hexagonal collector dishes.
  6. Long starboard-forward freighter docking pier & port cantilevered remote
     survey terminal connected by an enclosed truss skybridge.
  7. Ventral hexagonal extraction underbelly & assay spindle descending to y = -22.
  8. Rotating subassembly (RIMWARD_RING_GROUP at y = 16.2, r = 6.2u): sleek
     dodecagonal Orbital Survey & Relay Carousel with 6 radial optic vanes.
"""
import math
import station_kit as sk

# Palette tuned for ACES Filmic + 360 HDR IBL + Pass C Veridian ship harmony
GRAPHITE   = '#2D383E'
GRAPH_HI   = '#3C4A52'
GRAPH_LO   = '#212A2F'
RECESS     = '#171E22'
ALLOY      = '#889D98'
ALLOY_DIM  = '#687D78'
EMERALD    = '#4B967C'
GLOW_MINT  = '#A6F2D4'
GLOW_EMER  = '#56CFA0'
GLOW_AMBER = '#E6BD6A'
GLAZE_EMER = '#3E826E'


def _hex_deck_module(hull, glow, glaze, mats, name, loc, radius, height,
                     detail=3, rot_y=math.pi / 6.0, gallery=True):
    """Multi-tiered chamfered hexagonal Veridian corporate deck block."""
    cx, cy, cz = loc
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    # Dark under-plinth
    sk.prism(hull, f'{name}-base', (cx, cy - height * 0.34, cz),
             radius * 0.88, radius * 0.96, height * 0.32, 6, hmat,
             color=GRAPH_LO, bevel=0.18, segments=1, rot_y=rot_y)
    # Main beveled hex body
    sk.prism(hull, f'{name}-core', (cx, cy, cz),
             radius, radius * 0.98, height * 0.52, 6, hmat,
             color=GRAPHITE, bevel=0.22, segments=2 if detail >= 3 else 1, rot_y=rot_y)
    # Pale-alloy perimeter cornice band
    sk.prism(hull, f'{name}-cornice', (cx, cy + height * 0.28, cz),
             radius * 1.03, radius * 0.96, height * 0.14, 6, hmat,
             color=ALLOY, bevel=0.10, rot_y=rot_y)
    # Stepped recessed dark-graphite upper deck plate + rooftop industrial framing
    sk.prism(hull, f'{name}-roof', (cx, cy + height * 0.42, cz),
             radius * 0.84, radius * 0.80, height * 0.18, 6, hmat,
             color=GRAPH_HI, bevel=0.14, rot_y=rot_y)
    # Pale-alloy perimeter parapet frame & recessed dark survey deck pad
    sk.prism(hull, f'{name}-pad', (cx, cy + height * 0.51, cz),
             radius * 0.68, radius * 0.66, height * 0.06, 6, hmat,
             color=GRAPH_LO, bevel=0.05, rot_y=rot_y)
    if detail >= 2 and radius >= 5.0:
        for ri in range(3):
            rang = rot_y + (2.0 * math.pi / 3.0) * ri
            rx = cx + math.cos(rang) * (radius * 0.46)
            rz = cz + math.sin(rang) * (radius * 0.46)
            sk.box(hull, f'{name}-vent{ri}', (rx, cy + height * 0.56, rz),
                   (radius * 0.22, 0.42, radius * 0.14), hmat, color=ALLOY_DIM,
                   bevel=0.04, rot_y=-rang)
    # Emerald corporate trim fillet on upper parapet
    sk.prism(hull, f'{name}-trim', (cx, cy + height * 0.34, cz),
             radius * 0.89, radius * 0.88, height * 0.05, 6, hmat,
             color=EMERALD, rot_y=rot_y)

    # Recessed window galleries on all 6 hex faces
    if gallery:
        apothem = radius * math.cos(math.pi / 6.0)
        face_w = radius * 0.72
        for i in range(6):
            ang = rot_y + (math.pi / 3.0) * i + (math.pi / 6.0)
            nx, nz = math.cos(ang), math.sin(ang)
            tx, tz = -nz, nx
            # Dark recessed window trough
            sk.box(hull, f'{name}-tr{i}', (cx + nx * (apothem - 0.05), cy + height * 0.02, cz + nz * (apothem - 0.05)),
                   (0.32, height * 0.34, face_w), hmat, color=RECESS, rot_y=-ang)
            # Glazed strip backing
            sk.box(glaze, f'{name}-gz{i}', (cx + nx * (apothem + 0.06), cy + height * 0.02, cz + nz * (apothem + 0.06)),
                   (0.10, height * 0.24, face_w * 0.92), zmat, color=GLAZE_EMER, rot_y=-ang)
            # Crisp multi-row lit office/survey windows
            rows = (-0.07, 0.09) if detail >= 2 else (0.02,)
            cols = 5 if detail >= 3 else (3 if detail >= 2 else 2)
            for ri, ry in enumerate(rows):
                p0 = (cx + nx * (apothem + 0.12) - tx * (face_w * 0.36),
                      cy + height * ry,
                      cz + nz * (apothem + 0.12) - tz * (face_w * 0.36))
                p1 = (cx + nx * (apothem + 0.12) + tx * (face_w * 0.36),
                      cy + height * ry,
                      cz + nz * (apothem + 0.12) + tz * (face_w * 0.36))
                sk.window_strip_line(
                    glow, f'{name}-w{i}r{ri}', p0, p1, cols,
                    0.10, height * 0.075, face_w * 0.12, gmat,
                    GLOW_MINT if (i + ri) % 2 == 0 else GLOW_EMER, rot_y=-ang,
                )
            # Corner buttress pilasters on hex vertices
            if detail >= 2:
                vang = rot_y + (math.pi / 3.0) * i
                vx, vz = math.cos(vang) * (radius * 0.98), math.sin(vang) * (radius * 0.98)
                sk.box(hull, f'{name}-pil{i}', (cx + vx, cy, cz + vz),
                       (0.55, height * 0.72, 0.55), hmat, color=ALLOY_DIM,
                       bevel=0.06, rot_y=-vang)


def _dock_pier(hull, glow, glaze, mats, name, start, direction_rad, length,
               width, height, detail=3, twin_berth=False):
    """Modular Veridian corporate docking arm with alloy roof ribs & berth lights."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    dx, dz = math.cos(direction_rad), math.sin(direction_rad)
    px, pz = -dz, dx
    sx, sy, sz = start
    mx = sx + dx * (length * 0.5)
    mz = sz + dz * (length * 0.5)

    # Structural keel box (aligned along X before rot_y = -direction_rad)
    sk.box(hull, f'{name}-spine', (mx, sy, mz), (length, height, width),
           hmat, color=GRAPHITE, bevel=0.16, segments=2 if detail >= 3 else 1,
           rot_y=-direction_rad)
    # Pale-alloy segmented deck caps along spine
    n_caps = max(2, int(length / 3.4)) if detail >= 2 else 2
    for i in range(n_caps):
        frac = (i + 0.5) / float(n_caps)
        cx = sx + dx * (length * frac)
        cz = sz + dz * (length * frac)
        sk.box(hull, f'{name}-cap{i}', (cx, sy + height * 0.52, cz),
               (length / n_caps * 0.72, height * 0.24, width * 0.86),
               hmat, color=ALLOY if i % 2 == 0 else GRAPH_HI,
               bevel=0.08, rot_y=-direction_rad)
    # Ventral dark structural cradle
    sk.box(hull, f'{name}-keel', (mx, sy - height * 0.56, mz),
           (length * 0.88, height * 0.28, width * 0.62),
           hmat, color=GRAPH_LO, bevel=0.08, rot_y=-direction_rad)

    # Side illuminated emerald gallery strips
    for side in (-1.0, 1.0):
        ox = px * (width * 0.51) * side
        oz = pz * (width * 0.51) * side
        sk.box(glaze, f'{name}-gz{int(side)}', (mx + ox, sy + 0.05, mz + oz),
               (length * 0.82, height * 0.22, 0.10), zmat, color=GLAZE_EMER,
               rot_y=-direction_rad)
        n_win = max(3, int(length / 1.8)) if detail >= 2 else 3
        p0 = (sx + dx * 1.4 + ox * 1.03, sy + 0.06, sz + dz * 1.4 + oz * 1.03)
        p1 = (sx + dx * (length - 1.4) + ox * 1.03, sy + 0.06, sz + dz * (length - 1.4) + oz * 1.03)
        sk.window_strip_line(glow, f'{name}-w{int(side)}', p0, p1, n_win,
                             0.75, height * 0.14, 0.12, gmat, GLOW_MINT,
                             rot_y=-direction_rad)

    # Terminal docking collar / twin armored clamp jaws
    ex = sx + dx * (length + 0.6)
    ez = sz + dz * (length + 0.6)
    if twin_berth:
        for side in (-1.0, 1.0):
            bx = ex + px * (width * 0.34) * side
            bz = ez + pz * (width * 0.34) * side
            sk.cyl_x(hull, f'{name}-col{int(side)}', (bx, sy, bz),
                     height * 0.56, 2.6, 8, hmat, color=ALLOY_DIM, bevel=0.10,
                     rot_y=-direction_rad)
            sk.cyl_x(hull, f'{name}-mouth{int(side)}', (bx + dx * 1.1, sy, bz + dz * 1.1),
                     height * 0.40, 0.7, 8, hmat, color=RECESS,
                     rot_y=-direction_rad)
            sk.box(glow, f'{name}-lamp{int(side)}', (bx + dx * 0.8, sy + height * 0.58, bz + dz * 0.8),
                   (0.5, 0.22, 0.7), gmat, color=GLOW_AMBER, rot_y=-direction_rad)
    else:
        sk.box(hull, f'{name}-jaw', (ex, sy, ez), (2.2, height * 1.18, width * 1.14),
               hmat, color=ALLOY, bevel=0.14, rot_y=-direction_rad)
        sk.box(hull, f'{name}-bay', (ex + dx * 0.9, sy, ez + dz * 0.9),
               (0.7, height * 0.72, width * 0.72), hmat, color=RECESS,
               rot_y=-direction_rad)
        sk.box(glow, f'{name}-bay-core', (ex + dx * 1.15, sy - height * 0.08, ez + dz * 1.15),
               (0.16, height * 0.42, width * 0.48), gmat, color=GLOW_MINT,
               rot_y=-direction_rad)
        sk.box(glow, f'{name}-mark', (ex + dx * 0.95, sy + height * 0.44, ez + dz * 0.95),
               (0.22, 0.24, width * 0.64), gmat, color=GLOW_AMBER,
               rot_y=-direction_rad)
        # Thin alignment booms at tip
        if detail >= 2:
            for side in (-1.0, 1.0):
                sk.strut(hull, f'{name}-ant{int(side)}',
                         (ex + px * width * 0.44 * side, sy - 0.1, ez + pz * width * 0.44 * side),
                         (ex + dx * 3.0 + px * width * 0.44 * side, sy - 0.1, ez + dz * 3.0 + pz * width * 0.44 * side),
                         0.22, hmat, color=ALLOY_DIM, sides=6)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. CENTRAL REGISTRY CITADEL & TERRACED HEXAGONAL CORE
    # =========================================================================
    _hex_deck_module(hull, glow, glaze, mats, 'core-mid', (0.0, 0.0, 0.0),
                     10.2, 6.2, detail=detail, rot_y=0.0, gallery=True)
    # Upper terraced Registry Hall (bridging central deck to spire)
    sk.box(hull, 'registry-hall', (0.0, 4.4, 0.6), (11.0, 3.2, 8.8),
           hmat, color=GRAPH_HI, bevel=0.28, segments=2 if detail >= 3 else 1)
    sk.box(hull, 'registry-cap', (0.0, 6.3, 0.6), (9.4, 1.0, 7.2),
           hmat, color=ALLOY, bevel=0.16)
    # Sloped emerald glass clerestory skylight windows on registry hall sides
    for side in (-1.0, 1.0):
        sk.box(glaze, f'reg-glaze-{int(side)}', (side * 5.45, 4.5, 0.6),
               (0.18, 1.45, 6.8), zmat, color=GLAZE_EMER)
        sk.window_strip_line(glow, f'reg-win-{int(side)}',
                             (side * 5.56, 4.5, -2.2), (side * 5.56, 4.5, 3.4),
                             6 if detail >= 2 else 3, 0.12, 0.65, 0.58, gmat, GLOW_MINT)
    for fz in (-3.85, 5.05):
        sk.box(glaze, f'reg-glaze-z{int(fz)}', (0.0, 4.5, fz),
               (8.2, 1.35, 0.18), zmat, color=GLAZE_EMER)
        sk.window_strip_line(glow, f'reg-win-z{int(fz)}',
                             (-3.4, 4.5, fz + (0.08 if fz > 0 else -0.08)),
                             (3.4, 4.5, fz + (0.08 if fz > 0 else -0.08)),
                             6 if detail >= 2 else 3, 0.65, 0.60, 0.12, gmat, GLOW_MINT)

    # =========================================================================
    # 2. CENTRAL ASSAY & REGISTRY COMMAND SPIRE (ziggurat rising to y = 29.5)
    # =========================================================================
    # Stepped ziggurat base seated solidly on registry hall
    sk.prism(hull, 'spire-tier1', (0.0, 8.2, -1.0), 5.6, 4.4, 3.6, 8, hmat,
             color=GRAPHITE, bevel=0.22, segments=2 if detail >= 3 else 1)
    sk.prism(hull, 'spire-trim1', (0.0, 10.1, -1.0), 4.65, 4.25, 0.45, 8, hmat,
             color=ALLOY, bevel=0.08)
    sk.window_band_radial(glow, 'spire-w1', 8.4, 4.95, 16 if detail >= 2 else 8,
                          0.75, 0.55, 0.18, gmat, GLOW_MINT)

    sk.prism(hull, 'spire-tier2', (0.0, 11.8, -1.0), 4.0, 2.9, 3.4, 8, hmat,
             color=GRAPH_HI, bevel=0.18)
    sk.prism(hull, 'spire-trim2', (0.0, 13.6, -1.0), 3.15, 2.85, 0.40, 8, hmat,
             color=EMERALD, bevel=0.06)
    sk.window_band_radial(glow, 'spire-w2', 11.9, 3.42, 12 if detail >= 2 else 6,
                          0.58, 0.52, 0.18, gmat, GLOW_EMER)

    # Upper slender assay obelisk column (passes cleanly through rotating survey ring at y=16.2)
    sk.prism(hull, 'spire-neck', (0.0, 16.4, -1.0), 2.15, 1.85, 5.4, 8, hmat,
             color=GRAPHITE, bevel=0.12)
    sk.prism(hull, 'spire-crown', (0.0, 20.8, -1.0), 2.35, 1.45, 3.8, 8, hmat,
             color=ALLOY, bevel=0.14)
    sk.window_band_radial(glow, 'spire-w3', 20.6, 1.98, 8, 0.44, 1.25, 0.18, gmat, GLOW_MINT)
    # Upper beacon needle reaching y = 30.6 (flush with beacon at y = 31.0)
    sk.spire_mast(hull, glow, 'main-beacon-mast', (0.0, 22.5, -1.0), 8.0, 1.25,
                  hmat, gmat, GRAPHITE, ALLOY, GLOW_MINT, detail=detail)

    # =========================================================================
    # 3. FORWARD-PORT HEXAGONAL SURVEY PLATFORM & SENSOR MAST
    # =========================================================================
    fp = (-9.2, -0.6, 9.2)
    _hex_deck_module(hull, glow, glaze, mats, 'survey-fp', fp,
                     7.6, 5.2, detail=detail, rot_y=math.pi / 6.0, gallery=True)
    # Thick structural causeway uniting core and forward-port platform
    sk.box(hull, 'bridge-fp', (-4.6, -0.4, 4.6), (7.5, 4.0, 5.8), hmat,
           color=GRAPH_LO, bevel=0.20, rot_y=-math.pi / 4.0)
    # Tall secondary assay antenna spire on forward-port deck (iconic left tower in art)
    sk.spire_mast(hull, glow, 'fp-assay-mast', (fp[0] - 0.5, fp[1] + 2.5, fp[2] - 0.5),
                  11.2, 1.65, hmat, gmat, GRAPH_HI, ALLOY, GLOW_MINT, detail=detail)
    # Twin armored bow-port freighter docking arms (bottom-left signature in art)
    _dock_pier(hull, glow, glaze, mats, 'bow-port-dock',
               (fp[0] - 4.2, fp[1] - 0.5, fp[2] + 4.2),
               math.radians(135), 9.6, 4.2, 2.2, detail=detail, twin_berth=True)

    # =========================================================================
    # 4. AFT-PORT SECONDARY HEX ASSAY MODULE + HEXAGONAL COLLECTOR DISHES
    # =========================================================================
    ap = (-9.8, 0.2, -9.2)
    _hex_deck_module(hull, glow, glaze, mats, 'survey-ap', ap,
                     6.6, 4.6, detail=detail, rot_y=0.0, gallery=True)
    sk.box(hull, 'bridge-ap', (-4.9, 0.1, -4.6), (7.8, 3.6, 4.8), hmat,
           color=GRAPH_LO, bevel=0.18, rot_y=math.pi / 4.0)
    # Angled hexagonal survey dish panels (upper-left detail in concept art)
    if detail >= 2:
        for idx, (ox, oz) in enumerate(((-1.8, -1.6), (0.0, -2.4), (1.8, -1.6))):
            sk.strut(hull, f'hex-dish-post{idx}',
                     (ap[0] + ox, ap[1] + 2.1, ap[2] + oz),
                     (ap[0] + ox, ap[1] + 4.4, ap[2] + oz),
                     0.30, hmat, color=ALLOY_DIM, sides=6)
            sk.prism(hull, f'hex-dish-{idx}', (ap[0] + ox, ap[1] + 4.8, ap[2] + oz),
                     1.35, 1.35, 0.22, 6, hmat, color=ALLOY, bevel=0.05,
                     rot_euler=(math.radians(52), 0.0, math.radians(-30)))
            sk.prism(glaze, f'hex-dish-face{idx}', (ap[0] + ox, ap[1] + 4.88, ap[2] + oz + 0.12),
                     1.05, 1.05, 0.08, 6, zmat, color=GLAZE_EMER,
                     rot_euler=(math.radians(52), 0.0, math.radians(-30)))
    # Shorter aft-port relay spire
    sk.spire_mast(hull, glow, 'ap-relay-mast', (ap[0] - 1.5, ap[1] + 2.3, ap[2] + 1.5),
                  7.4, 1.15, hmat, gmat, GRAPHITE, ALLOY, GLOW_EMER, detail=detail)

    # =========================================================================
    # 5. STARBOARD-AFT ORE & SAMPLE SILO BATTERY (8 tall vertical silos)
    # =========================================================================
    sb_plat = (11.2, -0.4, -5.8)
    sk.box(hull, 'silo-platform', sb_plat, (11.4, 3.6, 10.6), hmat,
           color=GRAPHITE, bevel=0.24, segments=2 if detail >= 3 else 1)
    sk.box(hull, 'silo-bridge', (5.8, -0.4, -3.2), (6.5, 3.4, 6.2), hmat,
           color=GRAPH_LO, bevel=0.16)
    # Glowing assay bay strips on silo platform flanks
    sk.window_strip_line(glow, 'silo-plat-w', (sb_plat[0] - 4.0, sb_plat[1] + 0.2, sb_plat[2] + 5.38),
                         (sb_plat[0] + 4.0, sb_plat[1] + 0.2, sb_plat[2] + 5.38),
                         6 if detail >= 2 else 3, 0.85, 0.45, 0.12, gmat, GLOW_EMER)
    # 2 x 4 vertical extraction silos (matching right-side tank farm in art)
    for row_i, rz in enumerate((-2.3, 1.9)):
        for col_i, rx in enumerate((-3.6, -1.2, 1.2, 3.6)):
            sx = sb_plat[0] + rx
            sz = sb_plat[2] + rz
            silo_h = 8.4 if (col_i + row_i) % 2 == 0 else 7.6
            cy = sb_plat[1] + 1.6 + silo_h * 0.5
            sk.prism(hull, f'silo-{row_i}-{col_i}', (sx, cy, sz),
                     1.02, 0.98, silo_h, 12 if detail >= 2 else 8, hmat,
                     color=ALLOY if (col_i % 2 == 0) else ALLOY_DIM, bevel=0.08)
            sk.prism(hull, f'silo-cap-{row_i}-{col_i}', (sx, cy + silo_h * 0.5 + 0.28, sz),
                     0.88, 0.55, 0.56, 12 if detail >= 2 else 8, hmat, color=GRAPH_HI)
            if detail >= 2:
                for band_f in (-0.28, 0.0, 0.28):
                    sk.prism(hull, f'silo-rib-{row_i}-{col_i}-{int(band_f*10)}',
                             (sx, cy + silo_h * band_f, sz),
                             1.10, 1.10, 0.26, 12, hmat, color=GRAPHITE)
            if detail >= 3:
                # Thin top pressure/sensor needle
                sk.prism(hull, f'silo-pin-{row_i}-{col_i}',
                         (sx, cy + silo_h * 0.5 + 1.55, sz),
                         0.09, 0.04, 2.2, 6, hmat, color=ALLOY)
    # Overhead pipe manifold linking the silo bank
    for rz in (-2.3, 1.9):
        sk.cyl_x(hull, f'silo-pipe-{int(rz)}', (sb_plat[0], sb_plat[1] + 8.8, sb_plat[2] + rz),
                 0.24, 8.2, 8, hmat, color=GRAPH_HI)

    # =========================================================================
    # 6. STARBOARD-FORWARD MODULAR FREIGHTER DOCK PIER & PORT REMOTE TERMINAL
    # =========================================================================
    # Starboard-forward heavy modular dock complex (lower-right of art)
    sf_hub = (10.5, -0.8, 7.2)
    _hex_deck_module(hull, glow, glaze, mats, 'dock-sf', sf_hub,
                     6.2, 4.4, detail=detail, rot_y=math.pi / 6.0, gallery=True)
    sk.box(hull, 'bridge-sf', (5.4, -0.6, 3.8), (6.5, 3.4, 5.0), hmat,
           color=GRAPH_LO, bevel=0.16, rot_y=math.radians(-34))
    _dock_pier(hull, glow, glaze, mats, 'stbd-freight-pier',
               (sf_hub[0] + 3.8, sf_hub[1] - 0.3, sf_hub[2] + 2.4),
               math.radians(24), 12.2, 3.8, 2.4, detail=detail, twin_berth=False)
    # Fore-starboard secondary inspection finger
    _dock_pier(hull, glow, glaze, mats, 'fore-inspect-pier',
               (3.2, -2.0, 8.6), math.radians(66), 11.2, 2.6, 1.8,
               detail=detail, twin_berth=False)

    # Port-side cantilevered Remote Survey Terminal (far left in concept art)
    sk.truss_span(hull, 'port-skybridge', (-13.5, -0.4, -0.8), (-22.0, -0.4, -1.2),
                  2.6, 2.2, 5, 0.28, hmat, color=GRAPH_HI, detail=detail)
    sk.box(hull, 'port-sky-tube', (-17.8, -0.2, -1.0), (8.8, 1.4, 1.6), hmat,
           color=ALLOY_DIM, bevel=0.10)
    _hex_deck_module(hull, glow, glaze, mats, 'port-remote-term', (-24.6, -0.2, -1.2),
                     4.6, 3.4, detail=detail, rot_y=0.0, gallery=True)
    # Small starboard-aft utility pier
    _dock_pier(hull, glow, glaze, mats, 'aft-stbd-pier',
               (15.2, -0.8, -8.0), math.radians(-28), 9.6, 2.8, 1.9,
               detail=detail, twin_berth=False)

    # =========================================================================
    # 7. VENTRAL EXTRACTION UNDERBELLY & ASSAY SPINDLE (down to y = -22)
    # =========================================================================
    sk.prism(hull, 'ventral-tier1', (0.0, -5.2, 0.0), 7.6, 9.2, 4.4, 6, hmat,
             color=GRAPH_LO, bevel=0.22, rot_y=0.0)
    sk.window_band_radial(glow, 'ventral-w1', -5.0, 8.35, 12 if detail >= 2 else 6,
                          1.2, 0.55, 0.18, gmat, GLOW_MINT)
    # Ventral sample vaults hanging below core
    for idx, ang in enumerate((0.4, 2.5, 4.6)):
        vx, vz = math.cos(ang) * 6.2, math.sin(ang) * 6.2
        sk.box(hull, f'ventral-vault-{idx}', (vx, -7.8, vz), (4.2, 4.6, 3.8),
               hmat, color=GRAPHITE, bevel=0.18, rot_y=-ang)
        sk.box(glow, f'ventral-vault-g{idx}', (vx * 1.24, -7.8, vz * 1.24),
               (0.18, 1.8, 1.6), gmat, color=GLOW_MINT, rot_y=-ang)
    # Deep ventral assay spindle column
    sk.prism(hull, 'ventral-shaft', (0.0, -13.0, 0.0), 3.4, 5.2, 11.4, 8, hmat,
             color=GRAPHITE, bevel=0.16)
    sk.prism(hull, 'ventral-collar', (0.0, -16.8, 0.0), 4.6, 3.8, 1.8, 8, hmat,
             color=ALLOY, bevel=0.12)
    sk.window_band_radial(glow, 'ventral-w2', -16.8, 4.25, 8, 0.72, 0.45, 0.18, gmat, GLOW_EMER)
    sk.prism(hull, 'ventral-tip', (0.0, -20.2, 0.0), 1.4, 2.8, 5.2, 8, hmat,
             color=GRAPH_LO, bevel=0.10)
    sk.prism(glow, 'ventral-beacon', (0.0, -22.6, 0.0), 0.75, 0.75, 0.65, 8, gmat,
             color=GLOW_AMBER, role='emissive')

    # =========================================================================
    # 8. ROTATING ORBITAL SURVEY & RELAY CAROUSEL (RIMWARD_RING_GROUP at y=16.2)
    #    Spins cleanly around the central spire neck (r = 5.8..7.8u, clears silos!)
    # =========================================================================
    ring_y = 16.2
    sk.ring_tube(rhull, 'survey-ring-main', (0.0, 0.0, -1.0), 5.6, 1.35, 0.95,
                 hmat, color=ALLOY, segs=24 if detail >= 2 else 12, bevel=0.14)
    sk.ring_tube(rhull, 'survey-ring-inner', (0.0, 0.0, -1.0), 4.5, 0.65, 0.55,
                 hmat, color=GRAPHITE, segs=24 if detail >= 2 else 12, bevel=0.06)
    sk.ring_tube(rglow, 'survey-ring-glow', (0.0, 0.0, -1.0), 6.28, 0.16, 0.24,
                 gmat, color=GLOW_MINT, segs=24 if detail >= 2 else 12)
    # 6 radial spokes + precision optical sensor fins
    for i in range(6):
        th = (math.pi / 3.0) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.strut(rhull, f'ring-spoke-{i}',
                 (cx * 2.0, 0.0, -1.0 + cz * 2.0),
                 (cx * 5.2, 0.0, -1.0 + cz * 5.2),
                 0.38, hmat, color=GRAPH_HI, sides=6)
        # Outer optical pod
        px, pz = cx * 6.9, -1.0 + cz * 6.9
        sk.box(rhull, f'ring-pod-{i}', (px, 0.0, pz), (2.0, 1.25, 1.15),
               hmat, color=GRAPHITE, bevel=0.10, rot_y=-th)
        sk.box(rglaze, f'ring-optic-{i}', (cx * 7.92, 0.0, -1.0 + cz * 7.92),
               (0.14, 0.72, 0.72), zmat, color=GLAZE_EMER, rot_y=-th)
        sk.box(rglow, f'ring-lamp-{i}', (cx * 7.98, 0.0, -1.0 + cz * 7.98),
               (0.10, 0.28, 0.52), gmat, color=GLOW_EMER if i % 2 == 0 else GLOW_AMBER, rot_y=-th)
        if detail >= 2 and i % 2 == 0:
            # Raised vertical survey sensor vane on alternating pods
            sk.box(rhull, f'ring-vane-{i}', (cx * 6.4, 1.55, -1.0 + cz * 6.4),
                   (0.24, 2.2, 1.4), hmat, color=ALLOY_DIM, bevel=0.05, rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
