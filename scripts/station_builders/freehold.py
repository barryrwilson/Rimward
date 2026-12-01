"""Freehold Compact orbital station — Community Habitat & Greenhouse Hub.

Visual charter: docs/FactionExamples/03-freehold-compact-station.png
Palette harmony: scripts/ship_skins/freehold.py
  - Barn red civic domes & modules: #8D3E33 / #743229
  - Weathered cream hull panels:    #C8BC9E / #ADA083
  - Faded slate-blue donated drums: #537489 / #415D6F
  - Bare structural steel & iron:   #6D665E / #3B3733
  - Warm amber cabin windows:       #FFB95C / #F09C3E
  - Sunlit botanical greenhouse:    #D8E674 (foliage core) + #84A858 (canopy glaze)

Architectural composition (strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Central multi-story weathered-cream hub topped by the signature ribbed
     Barn-Red & Cream Civic Rotunda Dome + cupola mast (y up to 24.5, beacon 31).
  2. Two hero barrel-vaulted Glass Greenhouses (grand central conservatory +
     port conservatory) with dark iron structural arch ribs, reflective glass
     canopy (RIMWARD_GLAZE), and warm golden-green backlit hydroponic beds.
  3. Mismatched donated cylindrical hull drums radiating outward:
     - Twin faded-blue & cream habitat drums on the port-forward wing
     - Large barn-red & cream freight drum on the starboard-aft wing
     - Cream-and-iron workshop wing with open twin-rail landing gantry
     - Forward barn-red domed market concourse & illuminated freighter apron
  4. Aft-port pressurized spherical Water / Ice Tank in weathered cream.
  5. Starboard-aft slender Watchtower / Beacon Lighthouse spire with galleries.
  6. Ventral service & recycling spindle descending to y = -21.5.
  7. Rotating subassembly (RIMWARD_RING_GROUP at y = -10.8, r = 13.8u):
     patchwork civic Hydroponic Farm-Ring Wheel with 4 mismatched greenhouse/
     habitat pods, truss spokes, and warm porthole bands spinning cleanly below.
"""
import math
import station_kit as sk

# Freehold Compact palette — warm, lived-in, cared-for patchwork
CREAM      = '#C6BA9C'
CREAM_DIM  = '#A6997C'
BARN_RED   = '#8E3E33'
RED_DARK   = '#6E2F26'
SLATE_BLUE = '#55778C'
BLUE_DIM   = '#415E70'
STEEL      = '#6E675F'
IRON       = '#3B3733'
RECESS     = '#23201D'

GLOW_AMBER = '#FFBC62'
GLOW_WARM  = '#F09A3E'
GLOW_LEAF  = '#FFE27A'
GLAZE_BIO  = '#C4A24A'
GLAZE_WARM = '#B89552'


def _greenhouse_vault(hull, glow, glaze, mats, name, loc, width, height, length,
                      rot_y=0.0, detail=3):
    """Curved barrel-vaulted Freehold greenhouse with exterior steel arch ribs."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cy, cz = loc
    # Solid cream/steel foundation bed
    sk.box(hull, f'{name}-plinth', (cx, cy - 0.55, cz), (width * 1.04, 1.15, length * 1.04),
           hmat, color=CREAM_DIM, bevel=0.14, rot_y=rot_y)
    # Backlit warm botanical interior bed (glows through / beside canopy)
    sk.barrel_vault(glow, f'{name}-flora', (cx, cy - 0.05, cz),
                    width * 0.84, height * 0.72, length * 0.88, gmat,
                    color=GLOW_LEAF, arch_segs=10 if detail >= 2 else 6, rot_y=rot_y)
    # Reflective curved glass canopy shell
    sk.barrel_vault(glaze, f'{name}-glass', (cx, cy, cz),
                    width * 0.96, height * 0.96, length * 0.95, zmat,
                    color=GLAZE_BIO, arch_segs=12 if detail >= 2 else 8, rot_y=rot_y)

    # Exterior structural arch ribs wrapping the barrel vault
    n_ribs = 6 if detail >= 3 else (4 if detail >= 2 else 3)
    c_r, s_r = math.cos(rot_y), math.sin(rot_y)
    hw = width * 0.50
    for i in range(n_ribs):
        lz = -length * 0.46 + (length * 0.92) * (i / float(max(1, n_ribs - 1)))
        n_arc = 8 if detail >= 2 else 5
        for j in range(n_arc):
            t0 = math.pi * (j / float(n_arc))
            t1 = math.pi * ((j + 1) / float(n_arc))
            x0, y0 = hw * math.cos(t0), height * math.sin(t0)
            x1, y1 = hw * math.cos(t1), height * math.sin(t1)
            # Rotate local (x, lz) by rot_y around station Y (consistent with Blender Z)
            p0 = (cx + x0 * c_r + lz * s_r, cy + y0, cz - x0 * s_r + lz * c_r)
            p1 = (cx + x1 * c_r + lz * s_r, cy + y1, cz - x1 * s_r + lz * c_r)
            sk.strut(hull, f'{name}-rib{i}-{j}', p0, p1, 0.22, hmat, color=IRON, sides=6)

    # Longitudinal ridge purlins along roof
    if detail >= 2:
        for deg in (25, 58, 90, 122, 155):
            th = math.radians(deg)
            lx = hw * math.cos(th)
            ly = height * math.sin(th)
            p0 = (cx + lx * c_r - (length * 0.48) * s_r, cy + ly, cz - lx * s_r - (length * 0.48) * c_r)
            p1 = (cx + lx * c_r + (length * 0.48) * s_r, cy + ly, cz - lx * s_r + (length * 0.48) * c_r)
            sk.strut(hull, f'{name}-pur{deg}', p0, p1, 0.16, hmat, color=STEEL, sides=4)


def _habitat_drum(hull, glow, glaze, mats, name, loc, radius, length,
                  rot_y, primary_col, patch_col, detail=3, dock_boom=True):
    """Donated horizontal cylindrical hull drum with steel ribs & glowing airlock."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cy, cz = loc
    dx, dz = math.cos(rot_y), -math.sin(rot_y)  # local +X direction in station space
    px, pz = -dz, dx
    sides = 16 if detail >= 2 else 10

    # Rear half & front half in mismatched patchwork colors
    sk.cyl_x(hull, f'{name}-aft', (cx - dx * length * 0.24, cy, cz - dz * length * 0.24),
             radius, length * 0.52, sides, hmat, color=primary_col, bevel=0.14, rot_y=rot_y)
    sk.cyl_x(hull, f'{name}-fwd', (cx + dx * length * 0.24, cy, cz + dz * length * 0.24),
             radius * 0.99, length * 0.52, sides, hmat, color=patch_col, bevel=0.14, rot_y=rot_y)

    # Heavy riveted circumferential steel collar ribs
    for frac in (-0.42, -0.14, 0.14, 0.42):
        sk.cyl_x(hull, f'{name}-rib{int(frac*100)}',
                 (cx + dx * length * frac, cy, cz + dz * length * frac),
                 radius * 1.06, 0.42, sides, hmat, color=IRON, rot_y=rot_y)
    # Recessed open circular airlock / berth mouth at outer end (+X)
    end_x = cx + dx * (length * 0.50)
    end_z = cz + dz * (length * 0.50)
    sk.cyl_x(hull, f'{name}-collar', (end_x + dx * 0.35, cy, end_z + dz * 0.35),
             radius * 0.82, 0.9, sides, hmat, color=STEEL, bevel=0.10, rot_y=rot_y)
    sk.cyl_x(hull, f'{name}-mouth', (end_x + dx * 0.72, cy, end_z + dz * 0.72),
             radius * 0.58, 0.32, sides, hmat, color=RECESS, rot_y=rot_y)
    sk.cyl_x(glow, f'{name}-baylit', (end_x + dx * 0.82, cy - radius * 0.10, end_z + dz * 0.82),
             radius * 0.38, 0.14, 10, gmat, color=GLOW_AMBER, rot_y=rot_y)

    # Warm side cabin portholes along drum flanks
    for side in (-1.0, 1.0):
        ox = px * (radius * 0.98) * side
        oz = pz * (radius * 0.98) * side
        n_ports = 4 if detail >= 2 else 2
        p0 = (cx - dx * (length * 0.34) + ox, cy + 0.15, cz - dz * (length * 0.34) + oz)
        p1 = (cx + dx * (length * 0.34) + ox, cy + 0.15, cz + dz * (length * 0.34) + oz)
        sk.window_strip_line(glow, f'{name}-p{int(side)}', p0, p1, n_ports,
                             0.78, 0.56, 0.18, gmat, GLOW_AMBER, rot_y=rot_y)

    # Optional protruding twin-rail landing gantry from the drum mouth
    if dock_boom:
        g_len = 5.4
        gx = end_x + dx * (g_len * 0.5 + 0.4)
        gz = end_z + dz * (g_len * 0.5 + 0.4)
        sk.box(hull, f'{name}-gantry', (gx, cy - radius * 0.45, gz),
               (g_len, 0.55, radius * 0.82), hmat, color=STEEL, bevel=0.06, rot_y=rot_y)
        for side in (-1.0, 1.0):
            sk.strut(hull, f'{name}-rail{int(side)}',
                     (end_x + px * radius * 0.42 * side, cy - radius * 0.20, end_z + pz * radius * 0.42 * side),
                     (end_x + dx * (g_len + 0.8) + px * radius * 0.42 * side, cy - radius * 0.20,
                      end_z + dz * (g_len + 0.8) + pz * radius * 0.42 * side),
                     0.24, hmat, color=CREAM_DIM, sides=6)
        sk.box(glow, f'{name}-glight', (end_x + dx * (g_len + 0.2), cy - radius * 0.12, end_z + dz * (g_len + 0.2)),
               (0.32, 0.22, radius * 0.72), gmat, color=GLOW_WARM, rot_y=rot_y)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. CENTRAL CIVIC HUB & RIBBED BARN-RED ROTUNDA DOME
    # =========================================================================
    # Broad multi-story cream civic core
    sk.prism(hull, 'hub-lower', (0.0, -0.8, 0.0), 10.4, 10.8, 5.4, 12, hmat,
             color=CREAM_DIM, bevel=0.26, segments=2 if detail >= 3 else 1)
    sk.prism(hull, 'hub-mid', (0.0, 3.6, 0.0), 9.4, 9.0, 4.2, 12, hmat,
             color=CREAM, bevel=0.22)
    sk.prism(hull, 'hub-collar', (0.0, 6.2, 0.0), 8.2, 7.6, 1.8, 16, hmat,
             color=STEEL, bevel=0.12)
    sk.window_band_radial(glow, 'hub-w-mid', 3.7, 9.28, 16 if detail >= 2 else 8,
                          1.15, 0.72, 0.20, gmat, GLOW_AMBER)
    sk.window_band_radial(glow, 'hub-w-col', 6.2, 7.95, 14 if detail >= 2 else 8,
                          0.88, 0.56, 0.18, gmat, GLOW_WARM)

    # Signature ribbed Barn-Red Civic Rotunda Dome
    sk.dome(hull, 'civic-dome', (0.0, 7.0, 0.0), 7.2, 5.4, hmat,
            color=BARN_RED, u_segs=20 if detail >= 2 else 12, v_rings=8 if detail >= 2 else 5)
    # Cream horizontal dome banding & vertical meridian ribs (iconic look from art)
    sk.prism(hull, 'dome-band', (0.0, 8.8, 0.0), 6.85, 6.20, 1.25, 20 if detail >= 2 else 12,
             hmat, color=CREAM, bevel=0.08)
    sk.window_band_radial(glow, 'dome-ports', 8.8, 6.56, 12 if detail >= 2 else 6,
                          0.85, 0.52, 0.20, gmat, GLOW_AMBER)
    if detail >= 2:
        for i in range(8):
            th = (math.pi / 4.0) * i
            for s in range(4):
                p0_phi = (math.pi * 0.5) * (s / 4.0)
                p1_phi = (math.pi * 0.5) * ((s + 1) / 4.0)
                r0, y0 = 7.30 * math.cos(p0_phi), 7.0 + 5.48 * math.sin(p0_phi)
                r1, y1 = 7.30 * math.cos(p1_phi), 7.0 + 5.48 * math.sin(p1_phi)
                sk.strut(hull, f'dome-rib-{i}-{s}',
                         (r0 * math.cos(th), y0, r0 * math.sin(th)),
                         (r1 * math.cos(th), y1, r1 * math.sin(th)),
                         0.28, hmat, color=CREAM_DIM, sides=6)
    # Crown cupola & central communications spire reaching y = 30.6 (flush with beacon at 31.0)
    sk.prism(hull, 'cupola-base', (0.0, 12.8, 0.0), 2.8, 2.3, 1.8, 12, hmat,
             color=CREAM, bevel=0.10)
    sk.window_band_radial(glow, 'cupola-win', 12.9, 2.58, 8, 0.56, 0.44, 0.16, gmat, GLOW_AMBER)
    sk.dome(hull, 'cupola-cap', (0.0, 13.7, 0.0), 2.35, 1.85, hmat, color=BARN_RED, u_segs=14, v_rings=5)
    sk.spire_mast(hull, glow, 'civic-mast', (0.0, 15.3, 0.0), 15.2, 1.15,
                  hmat, gmat, STEEL, CREAM, GLOW_AMBER, detail=detail)

    # =========================================================================
    # 2. HERO VAULTED GLASS GREENHOUSES (central grand conservatory + port wing)
    # =========================================================================
    # Grand Central Conservatory right in front of the red civic dome
    _greenhouse_vault(hull, glow, glaze, mats, 'gh-grand',
                      (3.2, 4.2, 8.6), 6.2, 3.6, 8.6, rot_y=math.radians(24), detail=detail)
    # Supporting residential cream deck directly underneath the grand conservatory
    sk.box(hull, 'gh-grand-deck', (3.2, 1.2, 8.6), (7.6, 5.2, 9.6), hmat,
           color=CREAM, bevel=0.26, segments=2 if detail >= 3 else 1, rot_y=math.radians(24))
    sk.window_strip_line(glow, 'gh-deck-wf', (0.4, 1.5, 12.6), (6.0, 1.5, 10.2),
                         5 if detail >= 2 else 3, 0.82, 0.62, 0.22, gmat, GLOW_AMBER, rot_y=math.radians(24))

    # Port-Side Secondary Greenhouse Vault (far left glow in concept art)
    sk.box(hull, 'gh-port-deck', (-14.2, -0.4, 2.2), (8.6, 4.8, 7.4), hmat,
           color=CREAM_DIM, bevel=0.24, rot_y=math.radians(-12))
    # Structural corridor uniting port greenhouse deck cleanly with central hub
    sk.box(hull, 'gh-port-bridge', (-9.6, -0.4, 1.4), (5.8, 4.2, 5.4), hmat,
           color=STEEL, bevel=0.16)
    _greenhouse_vault(hull, glow, glaze, mats, 'gh-port',
                      (-14.2, 2.2, 2.2), 5.6, 3.0, 6.8, rot_y=math.radians(-12), detail=detail)

    # =========================================================================
    # 3. MISMATCHED DONATED HABITAT DRUMS & MARKET CONCOURSE
    # =========================================================================
    # Port-Forward Twin Faded-Blue Donated Habitat Drums (bottom-left signature in art)
    _habitat_drum(hull, glow, glaze, mats, 'drum-blue-1',
                  (-11.8, -1.2, 10.8), 3.4, 10.2, math.radians(-130),
                  SLATE_BLUE, CREAM, detail=detail, dock_boom=True)
    _habitat_drum(hull, glow, glaze, mats, 'drum-blue-2',
                  (-16.2, -1.2, 7.2), 3.2, 9.6, math.radians(-148),
                  BLUE_DIM, SLATE_BLUE, detail=detail, dock_boom=False)
    # Linking cream workshop housing between central hub and blue drums
    sk.box(hull, 'wing-port-link', (-8.4, -0.6, 6.0), (8.5, 5.0, 7.8), hmat,
           color=CREAM, bevel=0.24, rot_y=math.radians(32))
    sk.window_strip_line(glow, 'link-p-w', (-11.6, 0.4, 9.2), (-6.8, 0.4, 10.4),
                         4 if detail >= 2 else 2, 0.85, 0.65, 0.20, gmat, GLOW_AMBER, rot_y=math.radians(32))

    # Forward-Center Barn-Red Domed Market Concourse & Open Freighter Dock
    sk.box(hull, 'concourse-corridor', (0.6, -1.0, 9.8), (6.8, 4.4, 5.6), hmat,
           color=STEEL, bevel=0.18)
    sk.box(hull, 'concourse-base', (0.6, -1.2, 14.2), (8.4, 4.8, 8.2), hmat,
           color=CREAM_DIM, bevel=0.24)
    sk.dome(hull, 'concourse-dome', (0.6, 1.1, 14.2), 4.0, 2.6, hmat,
            color=BARN_RED, u_segs=14, v_rings=6)
    # Round illuminated concourse oculus window (dead center of concept art!)
    sk.cyl_z(hull, 'concourse-oc-rim', (0.6, 2.0, 17.6), 1.05, 0.55, 12, hmat, color=STEEL)
    sk.cyl_z(glow, 'concourse-oc-lit', (0.6, 2.0, 17.92), 0.78, 0.18, 12, gmat, color=GLOW_AMBER)
    # Open glowing freighter landing bay + protruding dock apron
    sk.box(hull, 'fwd-bay-recess', (0.6, -1.6, 18.2), (4.6, 2.6, 1.4), hmat, color=RECESS)
    sk.box(glow, 'fwd-bay-glow', (0.6, -1.6, 18.4), (3.8, 1.8, 0.22), gmat, color=GLOW_AMBER)
    sk.box(hull, 'fwd-apron', (0.6, -2.7, 21.6), (4.4, 0.65, 6.8), hmat, color=STEEL, bevel=0.08)
    for sx in (-1.8, 1.8):
        sk.strut(hull, f'fwd-boom-{int(sx)}', (0.6 + sx, -2.2, 18.4), (0.6 + sx, -2.2, 26.2),
                 0.26, hmat, color=CREAM_DIM, sides=6)
        sk.box(glow, f'fwd-lamp-{int(sx)}', (0.6 + sx, -1.8, 25.4), (0.28, 0.24, 0.65),
               gmat, color=GLOW_WARM)
    for bz in (20.2, 22.8, 25.2):
        sk.box(hull, f'fwd-tie-{int(bz)}', (0.6, -2.35, bz), (4.0, 0.32, 0.36), hmat, color=IRON)

    # Starboard-Forward Cream Workshop Wing & Gantry Pier (right-foreground of art)
    sk.box(hull, 'stbd-shop-link', (8.2, -0.8, 6.4), (7.6, 4.6, 6.2), hmat,
           color=STEEL, bevel=0.18, rot_y=math.radians(-22))
    sk.box(hull, 'stbd-workshop', (12.8, -1.0, 9.6), (10.2, 5.0, 7.6), hmat,
           color=CREAM, bevel=0.26, segments=2 if detail >= 3 else 1, rot_y=math.radians(-22))
    # Horizontal structural steel belt + mismatched barn-red & slate-blue patch plates
    sk.box(hull, 'stbd-shop-belt', (12.8, -1.0, 9.6), (10.5, 0.55, 7.9), hmat,
           color=IRON, bevel=0.06, rot_y=math.radians(-22))
    sk.box(hull, 'stbd-shop-patch-r', (11.0, 0.4, 13.0), (3.4, 2.1, 0.36), hmat,
           color=BARN_RED, bevel=0.06, rot_y=math.radians(-22))
    sk.box(hull, 'stbd-shop-patch-b', (15.4, -2.0, 11.4), (3.0, 1.8, 0.36), hmat,
           color=SLATE_BLUE, bevel=0.06, rot_y=math.radians(-22))
    sk.box(hull, 'stbd-shop-roof', (12.8, 1.9, 9.6), (8.6, 1.2, 6.2), hmat,
           color=CREAM_DIM, bevel=0.14, rot_y=math.radians(-22))
    # Rooftop pressure drums & utility vents so the workshop never reads as a bare box
    if detail >= 2:
        for ti, toff in enumerate((-2.2, 0.0, 2.2)):
            sk.cyl_x(hull, f'stbd-roof-tank-{ti}', (12.8 + toff * 0.9, 2.95, 9.6 - toff * 0.36),
                     0.62, 3.8, 10, hmat, color=BARN_RED if ti == 1 else STEEL, rot_y=math.radians(68))
    sk.window_strip_line(glow, 'stbd-shop-w', (9.2, -0.4, 13.8), (15.8, -0.4, 11.2),
                         5 if detail >= 2 else 3, 0.88, 0.68, 0.22, gmat, GLOW_AMBER, rot_y=math.radians(-22))
    sk.window_strip_line(glow, 'stbd-shop-w2', (9.8, -2.0, 13.6), (14.4, -2.0, 11.8),
                         4 if detail >= 2 else 2, 0.72, 0.52, 0.22, gmat, GLOW_WARM, rot_y=math.radians(-22))
    # Illuminated hangar mouth on outer face of workshop
    sk.box(hull, 'stbd-hangar-recess', (17.5, -1.0, 7.7), (0.9, 2.6, 4.0), hmat,
           color=RECESS, rot_y=math.radians(-22))
    sk.box(glow, 'stbd-hangar-lit', (17.8, -1.0, 7.6), (0.22, 1.6, 3.0), gmat,
           color=GLOW_AMBER, rot_y=math.radians(-22))
    # Twin cantilevered landing rails jutting starboard-forward
    for offset in (-1.5, 1.5):
        sk.strut(hull, f'stbd-rail-{int(offset*10)}',
                 (17.2, -1.8, 7.8 + offset), (24.4, -1.8, 4.8 + offset),
                 0.32, hmat, color=STEEL, sides=6)
    sk.box(hull, 'stbd-apron', (20.4, -2.1, 6.5), (7.6, 0.55, 3.6), hmat,
           color=IRON, bevel=0.06, rot_y=math.radians(-22))
    for frac in (0.35, 0.68, 0.95):
        tx = 17.2 + (24.4 - 17.2) * frac
        tz = 7.8 + (4.8 - 7.8) * frac
        sk.box(hull, f'stbd-tie-{int(frac*100)}', (tx, -1.9, tz), (0.42, 0.36, 3.5),
               hmat, color=STEEL, rot_y=math.radians(-22))
    sk.box(glow, 'stbd-apron-lit', (23.6, -1.7, 5.2), (0.45, 0.24, 2.8), gmat,
           color=GLOW_AMBER, rot_y=math.radians(-22))

    # Starboard-Aft Large Barn-Red & Cream Donated Hull Drum (far-right of art)
    _habitat_drum(hull, glow, glaze, mats, 'drum-red-stbd',
                  (15.6, -0.6, -5.8), 3.6, 11.0, math.radians(18),
                  BARN_RED, CREAM, detail=detail, dock_boom=True)
    sk.box(hull, 'stbd-aft-link', (9.2, -0.4, -3.4), (7.4, 4.8, 6.8), hmat,
           color=CREAM_DIM, bevel=0.22)

    # =========================================================================
    # 4. AFT-PORT SPHERICAL WATER / ICE STORAGE TANK (top-left of art)
    # =========================================================================
    wt = (-9.6, 4.4, -9.8)
    sk.box(hull, 'tank-cradle', (wt[0] * 0.68, 0.0, wt[2] * 0.68), (8.6, 5.2, 8.2),
           hmat, color=STEEL, bevel=0.20, rot_y=math.radians(42))
    sk.prism(hull, 'tank-pedestal', (wt[0], 1.2, wt[2]), 4.4, 3.8, 4.0, 12,
             hmat, color=IRON, bevel=0.14)
    # Pressurized cream water sphere (built from upper + lower dome halves)
    sk.dome(hull, 'tank-upper', wt, 4.3, 4.2, hmat, color=CREAM, u_segs=18 if detail >= 2 else 10, v_rings=6)
    sk.dome(hull, 'tank-lower', wt, 4.3, -3.8, hmat, color=CREAM_DIM, u_segs=18 if detail >= 2 else 10, v_rings=5)
    sk.prism(hull, 'tank-eq-band', wt, 4.46, 4.46, 0.65, 18 if detail >= 2 else 10, hmat, color=STEEL)
    sk.spire_mast(hull, glow, 'tank-vent', (wt[0], wt[1] + 4.1, wt[2]), 4.2, 0.85,
                  hmat, gmat, STEEL, CREAM, GLOW_WARM, detail=detail)

    # =========================================================================
    # 5. STARBOARD-AFT WATCHTOWER / LIGHTHOUSE BEACON SPIRE (upper-right of art)
    # =========================================================================
    lt = (10.4, 2.2, -10.2)
    sk.box(hull, 'lt-link-hub', (5.8, -0.4, -6.2), (7.8, 4.4, 6.8), hmat,
           color=STEEL, bevel=0.18, rot_y=math.radians(-42))
    sk.box(hull, 'lt-link-stbd', (10.2, -0.4, -6.8), (5.6, 4.4, 5.6), hmat,
           color=CREAM_DIM, bevel=0.16)
    sk.box(hull, 'lt-base', (lt[0], -0.4, lt[2]), (7.4, 5.0, 7.2), hmat,
           color=CREAM, bevel=0.22)
    sk.prism(hull, 'lt-shaft', (lt[0], 9.2, lt[2]), 2.1, 1.35, 14.0, 12, hmat,
             color=CREAM, bevel=0.10)
    for ly, lr in ((5.5, 2.45), (9.5, 2.15), (13.2, 1.85)):
        sk.prism(hull, f'lt-gal-{int(ly)}', (lt[0], ly, lt[2]), lr, lr * 0.96, 0.55,
                 12, hmat, color=STEEL, bevel=0.06)
    # Glowing lighthouse lantern house near top
    sk.prism(glow, 'lt-lantern', (lt[0], 17.0, lt[2]), 1.25, 1.25, 1.85, 10, gmat,
             color=GLOW_AMBER, role='emissive')
    sk.dome(hull, 'lt-roof', (lt[0], 17.95, lt[2]), 1.48, 1.35, hmat, color=BARN_RED, u_segs=12, v_rings=4)
    sk.prism(hull, 'lt-pin', (lt[0], 20.6, lt[2]), 0.14, 0.05, 3.0, 6, hmat, color=STEEL)

    # =========================================================================
    # 6. VENTRAL REACTOR & RECYCLING SPINDLE (down to y = -21.5)
    # =========================================================================
    sk.prism(hull, 'ventral-core', (0.0, -6.2, 0.0), 6.2, 7.8, 6.4, 12, hmat,
             color=STEEL, bevel=0.22)
    sk.prism(hull, 'ventral-core-band', (0.0, -6.0, 0.0), 7.55, 7.55, 0.95, 12, hmat,
             color=IRON, bevel=0.08)
    sk.window_band_radial(glow, 'ventral-core-w', -6.2, 7.15, 12 if detail >= 2 else 6,
                          0.92, 0.55, 0.18, gmat, GLOW_AMBER)
    # Central lower shaft passing cleanly through rotating farm ring at y = -10.8
    sk.prism(hull, 'ventral-spindle', (0.0, -13.6, 0.0), 3.4, 4.4, 11.0, 12, hmat,
             color=CREAM_DIM, bevel=0.16)
    for vy in (-9.6, -12.0, -14.6):
        sk.prism(hull, f'ventral-rib-{int(-vy*10)}', (0.0, vy, 0.0), 4.25, 4.25, 0.65,
                 12, hmat, color=IRON, bevel=0.06)
    sk.prism(hull, 'ventral-drum', (0.0, -17.4, 0.0), 4.6, 4.2, 3.4, 12, hmat,
             color=BARN_RED, bevel=0.14)
    sk.window_band_radial(glow, 'ventral-drum-w', -17.4, 4.52, 8, 0.72, 0.45, 0.18, gmat, GLOW_WARM)
    sk.prism(hull, 'ventral-tail', (0.0, -20.5, 0.0), 1.4, 2.8, 3.2, 8, hmat, color=IRON)
    sk.prism(glow, 'ventral-lamp', (0.0, -22.2, 0.0), 0.72, 0.72, 0.55, 8, gmat,
             color=GLOW_AMBER, role='emissive')
    # Hanging under-wing antenna drops (gives the cozy jagged bottom silhouette in art)
    if detail >= 2:
        for idx, (ax, az, ah) in enumerate(((-12.5, 10.5, 5.2), (-16.2, 6.5, 4.5), (12.8, 9.5, 4.8))):
            sk.prism(hull, f'drop-mast-{idx}', (ax, -3.5 - ah * 0.5, az), 0.55, 0.14, ah,
                     6, hmat, color=STEEL)
            sk.prism(hull, f'drop-col-{idx}', (ax, -3.5 - ah * 0.45, az), 0.65, 0.65, 0.35,
                     6, hmat, color=IRON)
            sk.box(glow, f'drop-lamp-{idx}', (ax, -3.5 - ah, az), (0.36, 0.36, 0.36),
                   gmat, color=GLOW_WARM)

    # =========================================================================
    # 7. ROTATING HYDROPONIC FARM-RING WHEEL (RIMWARD_RING_GROUP at y = -10.8)
    #    Clears all upper wings & drums cleanly while giving Freehold a warm
    #    spinning gravity agricultural wheel!
    # =========================================================================
    ring_y = -10.8
    ring_r = 13.6
    sk.ring_tube(rhull, 'farm-ring-hull', (0.0, 0.0, 0.0), ring_r, 2.4, 1.8,
                 hmat, color=CREAM_DIM, segs=28 if detail >= 2 else 16, bevel=0.20)
    sk.ring_tube(rhull, 'farm-ring-trim', (0.0, 0.96, 0.0), ring_r, 1.6, 0.32,
                 hmat, color=BARN_RED, segs=28 if detail >= 2 else 16, bevel=0.06)
    sk.ring_tube(rhull, 'farm-ring-inner', (0.0, 0.0, 0.0), 4.6, 1.1, 1.4,
                 hmat, color=STEEL, segs=16, bevel=0.10)
    # Warm porthole band along outer face of farm ring
    sk.window_band_radial(rglow, 'farm-ring-w', 0.0, ring_r + 1.24,
                          24 if detail >= 2 else 12, 0.85, 0.48, 0.14, gmat, GLOW_AMBER)

    # 4 radial truss spokes + 4 patchwork mismatched farm/greenhouse pods on ring
    pod_colors = (BARN_RED, SLATE_BLUE, CREAM, SLATE_BLUE)
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        cx, cz = math.cos(th), math.sin(th)
        sk.truss_span(rhull, f'farm-spoke-{i}',
                      (cx * 4.4, 0.0, cz * 4.4),
                      (cx * (ring_r - 1.0), 0.0, cz * (ring_r - 1.0)),
                      1.35, 1.15, 4, 0.24, hmat, color=STEEL, detail=detail)
        # Patchwork habitat/greenhouse pod seated on ring
        px, pz = cx * ring_r, cz * ring_r
        sk.box(rhull, f'farm-pod-{i}', (px, 0.1, pz), (4.6, 2.7, 5.8), hmat,
               color=pod_colors[i], bevel=0.22, rot_y=-th)
        # Small glowing conservatory blister on top of each pod
        sk.box(rglaze, f'farm-pod-glaze-{i}', (px, 1.62, pz), (2.8, 0.72, 4.0),
               zmat, color=GLAZE_BIO, rot_y=-th)
        sk.box(rglow, f'farm-pod-flora-{i}', (px, 1.56, pz), (2.4, 0.52, 3.6),
               gmat, color=GLOW_LEAF, rot_y=-th)
        # Outer radial cabin windows on pod
        sk.box(rglow, f'farm-pod-win-{i}', (cx * (ring_r + 2.34), 0.1, cz * (ring_r + 2.34)),
               (0.16, 0.75, 3.8), gmat, color=GLOW_AMBER, rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
