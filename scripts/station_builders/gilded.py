"""Gilded Chain orbital station — Immaculate Orbital Auction Pavilion.

Visual charter: docs/FactionExamples/05-gilded-chain-station.png
Palette harmony: scripts/ship_skins/gilded.py
  - Glossy black ceramic:    #23272B / #2F353B / #1A1E22
  - Immaculate ivory alloy:  #DFD7BD / #C5BDA3
  - Burnished old-gold ribs: #CCA648 / #A88632
  - Cold turquoise gallery:  #66CED4 / #9BF0F4 (HDR glow), #3D8A94 (glaze)

Architectural composition (serene ceremonial auction rotunda,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Grand ribbed Black-Ceramic & Old-Gold Observation Rotunda Dome (r = 12.2,
     y = 5.4..17.6) framed by 8 arched burnished-gold & ivory meridian ribs,
     layered ceramic crown terrace, and slender golden finial spire to y = 30.6.
  2. 360-degree Cold-Turquoise Panoramic Observation Gallery (y = 2.0..5.4,
     r = 14.5) ringed by slender old-gold & ivory colonnade mullions.
  3. Flared Ivory Scale-Armored Promenade Skirt (r = 14.5..18.4, y = -1.2..2.0)
     punctuated by 4 tall sculpted Ivory-and-Gold Ceremonial Spire Pylons
     (y = 0..17.4) and 4 ornate cardinal arched medallion portals.
  4. 8 Sleek Radial Sealed Transfer & Docking Galleries fanning out to r = 29.2
     with ivory roofs, black-ceramic flanks, gold lips, and turquoise slots.
  5. Stepped inverted Black-Ceramic & Gold Ventral Catalog Vault Cone tapering
     gracefully down to a needle finial at y = -22.5.
  6. Rotating subassembly (RIMWARD_RING_GROUP at y = -5.8, r = 16.4): sleek
     Ceremonial Auction Transfer Ring gliding smoothly below the docking piers.
"""
import math
import station_kit as sk

CERAMIC    = '#24282D'
CERAMIC_HI = '#32383F'
CERAMIC_LO = '#191D21'
IVORY      = '#DFD7BD'
IVORY_DIM  = '#C3BAA0'
GOLD       = '#CDA749'
GOLD_DIM   = '#A38130'
GLOW_TURQ  = '#6BD4DA'
GLOW_PALE  = '#A6F4F8'
GLAZE_TURQ = '#3E8F98'


def _ceremonial_pylon(hull, glow, mats, name, loc, yaw_rad, height, detail=3):
    """Tall sleek sculpted ivory-and-gold Gilded Chain fin-spire pylon."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    # Ornate base plinth
    sk.box(hull, f'{name}-base', (cx, cy + 1.8, cz), (2.4, 3.8, 2.2), hmat,
           color=IVORY, bevel=0.22, rot_y=-yaw_rad)
    sk.box(hull, f'{name}-gold-b', (cx, cy + 3.8, cz), (2.1, 0.55, 2.0), hmat,
           color=GOLD, bevel=0.08, rot_y=-yaw_rad)
    # Tapered ivory obelisk blade rising cleanly
    sk.prism(hull, f'{name}-mid', (cx, cy + 4.0 + height * 0.34, cz),
             1.35, 0.72, height * 0.68, 6, hmat, color=IVORY, bevel=0.10, rot_y=-yaw_rad)
    sk.prism(hull, f'{name}-tip', (cx, cy + 4.0 + height * 0.80, cz),
             0.72, 0.14, height * 0.28, 6, hmat, color=IVORY_DIM, rot_y=-yaw_rad)
    # Black ceramic inset & cold turquoise vertical slit on outer face
    dx, dz = math.cos(yaw_rad), math.sin(yaw_rad)
    sk.box(hull, f'{name}-inset', (cx + dx * 0.95, cy + 4.6, cz + dz * 0.95),
           (0.45, 5.2, 0.85), hmat, color=CERAMIC, rot_y=-yaw_rad)
    sk.box(glow, f'{name}-slit', (cx + dx * 1.18, cy + 4.6, cz + dz * 1.18),
           (0.14, 4.2, 0.28), gmat, color=GLOW_PALE, rot_y=-yaw_rad)
    if detail >= 2:
        # Gold spine rib along inner & outer edge
        sk.strut(hull, f'{name}-grib', (cx + dx * 1.1, cy + 1.0, cz + dz * 1.1),
                 (cx + dx * 0.55, cy + 3.6 + height * 0.75, cz + dz * 0.55),
                 0.24, hmat, color=GOLD, sides=6)


def _transfer_gallery_pier(hull, glow, glaze, mats, name, th, r_start, length, detail=3):
    """Sleek ivory-topped, black-ceramic-flanked radial sealed docking gallery."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cz = math.cos(th), math.sin(th)
    px, pz = -cz, cx
    rm = r_start + length * 0.5
    mx, mz = cx * rm, cz * rm
    y = -1.6

    # Main black-ceramic sealed gallery hull
    sk.box(hull, f'{name}-body', (mx, y, mz), (length, 1.9, 2.7), hmat,
           color=CERAMIC, bevel=0.16, segments=2 if detail >= 3 else 1, rot_y=-th)
    # Immaculate ivory roof slab with gold side trim rails
    sk.box(hull, f'{name}-roof', (mx, y + 1.02, mz), (length * 0.98, 0.36, 2.86), hmat,
           color=IVORY, bevel=0.08, rot_y=-th)
    # Intermediate ceremonial ivory-and-gold collar ribs along each pier
    for frac in (0.34, 0.68):
        rf = r_start + length * frac
        sk.box(hull, f'{name}-rib-{int(frac*100)}', (cx * rf, y, cz * rf),
               (0.75, 2.25, 3.05), hmat, color=GOLD if frac < 0.5 else IVORY_DIM,
               bevel=0.08, rot_y=-th)
    for side in (-1.0, 1.0):
        ox, oz = px * 1.44 * side, pz * 1.44 * side
        sk.box(hull, f'{name}-gold-{int(side)}', (mx + ox, y + 0.78, mz + oz),
               (length * 0.96, 0.18, 0.16), hmat, color=GOLD, rot_y=-th)
        sk.box(glaze, f'{name}-gz-{int(side)}', (mx + ox * 0.96, y - 0.05, mz + oz * 0.96),
               (length * 0.86, 0.68, 0.10), zmat, color=GLAZE_TURQ, rot_y=-th)
        sk.window_strip_line(glow, f'{name}-w-{int(side)}',
                             (cx * (r_start + 1.2) + ox, y - 0.05, cz * (r_start + 1.2) + oz),
                             (cx * (r_start + length - 1.2) + ox, y - 0.05, cz * (r_start + length - 1.2) + oz),
                             4 if detail >= 2 else 2, 0.95, 0.30, 0.10, gmat, GLOW_TURQ, rot_y=-th)
    # Recessed glowing turquoise docking mouth at outer tip
    re = r_start + length
    sk.box(hull, f'{name}-collar', (cx * re, y, cz * re), (1.0, 2.2, 3.0), hmat,
           color=GOLD, bevel=0.10, rot_y=-th)
    sk.box(hull, f'{name}-mouth', (cx * (re + 0.42), y, cz * (re + 0.42)), (0.35, 1.4, 2.1),
           hmat, color=CERAMIC_LO, rot_y=-th)
    sk.box(glow, f'{name}-aperture', (cx * (re + 0.56), y, cz * (re + 0.56)), (0.14, 0.85, 1.55),
           gmat, color=GLOW_PALE, rot_y=-th)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. GRAND RIBBED BLACK-CERAMIC & OLD-GOLD OBSERVATION ROTUNDA DOME
    # =========================================================================
    dome_y = 5.4
    dome_r = 12.2
    dome_h = 11.4
    # Main glossy black-ceramic dome vault
    sk.dome(hull, 'rotunda-dome', (0.0, dome_y, 0.0), dome_r, dome_h, hmat,
            color=CERAMIC, u_segs=32 if detail >= 2 else 16, v_rings=10 if detail >= 2 else 6)
    # Layered subtle lamellar ceramic scale-course rings along dome slope
    if detail >= 2:
        for deg in (14, 28, 42, 56):
            phi = math.radians(deg)
            rr = dome_r * math.cos(phi) + 0.10
            yy = dome_y + dome_h * math.sin(phi)
            sk.ring_tube(hull, f'dome-course-{deg}', (0.0, yy, 0.0), rr, 0.36, 0.42,
                         hmat, color=CERAMIC_HI if deg % 28 == 0 else CERAMIC_LO,
                         segs=32 if detail >= 3 else 18, bevel=0.06)
    # 8 thick arched Burnished Old-Gold & Ivory meridian ribs (signature look in art!)
    for i in range(8):
        th = (math.pi / 4.0) * i
        n_seg = 6 if detail >= 2 else 4
        for s in range(n_seg):
            p0 = (math.pi * 0.44) * (s / float(n_seg))
            p1 = (math.pi * 0.44) * ((s + 1) / float(n_seg))
            r0, y0 = (dome_r + 0.22) * math.cos(p0), dome_y + (dome_h + 0.16) * math.sin(p0)
            r1, y1 = (dome_r + 0.22) * math.cos(p1), dome_y + (dome_h + 0.16) * math.sin(p1)
            sk.strut(hull, f'dome-gold-rib-{i}-{s}',
                     (r0 * math.cos(th), y0, r0 * math.sin(th)),
                     (r1 * math.cos(th), y1, r1 * math.sin(th)),
                     0.56 if i % 2 == 0 else 0.38, hmat,
                     color=GOLD if s % 2 == 0 else IVORY, sides=6)

    # Crown collar terrace, golden cupola lantern, and needle finial (y -> 30.6)
    sk.prism(hull, 'crown-terrace', (0.0, 16.5, 0.0), 6.2, 5.2, 1.5, 24 if detail >= 2 else 12,
             hmat, color=CERAMIC_HI, bevel=0.14)
    sk.ring_tube(hull, 'crown-gold', (0.0, 17.25, 0.0), 5.3, 0.65, 0.45, hmat,
                 color=GOLD, segs=24 if detail >= 2 else 12, bevel=0.08)
    sk.dome(hull, 'crown-cupola', (0.0, 17.4, 0.0), 4.4, 3.0, hmat,
            color=CERAMIC, u_segs=20 if detail >= 2 else 12, v_rings=6)
    sk.window_band_radial(glow, 'crown-w', 17.7, 4.35, 12 if detail >= 2 else 6,
                          0.68, 0.38, 0.14, gmat, GLOW_PALE)
    sk.prism(hull, 'finial-base', (0.0, 21.0, 0.0), 1.45, 0.95, 1.8, 12, hmat,
             color=GOLD, bevel=0.08)
    sk.spire_mast(hull, glow, 'gilded-finial', (0.0, 21.8, 0.0), 8.8, 0.88,
                  hmat, gmat, GOLD, IVORY, GLOW_PALE, detail=detail)

    # =========================================================================
    # 2. 360-DEGREE COLD-TURQUOISE PANORAMIC OBSERVATION GALLERY (y = 2.0..5.4)
    # =========================================================================
    # Upper & lower ivory/gold gallery cornices
    sk.prism(hull, 'gal-upper-corn', (0.0, 5.3, 0.0), 14.8, 13.8, 0.85, 32 if detail >= 2 else 16,
             hmat, color=IVORY, bevel=0.12)
    sk.ring_tube(hull, 'gal-gold-top', (0.0, 4.85, 0.0), 14.55, 0.42, 0.32, hmat,
                 color=GOLD, segs=32 if detail >= 2 else 16)
    sk.prism(hull, 'gal-core-drum', (0.0, 3.4, 0.0), 13.6, 13.6, 3.2, 24 if detail >= 2 else 12,
             hmat, color=CERAMIC_LO)
    # Continuous reflective turquoise glass wall + crisp illuminated gallery windows
    sk.prism(glaze, 'gal-glass', (0.0, 3.4, 0.0), 14.25, 14.25, 2.75, 32 if detail >= 2 else 16,
             zmat, color=GLAZE_TURQ)
    sk.window_band_radial(glow, 'gal-lights', 3.4, 14.34, 32 if detail >= 2 else 16,
                          1.45, 1.25, 0.14, gmat, GLOW_TURQ)
    # Slender gold & ivory colonnade mullions ringing the panoramic glass gallery
    n_mul = 32 if detail >= 3 else (16 if detail >= 2 else 8)
    for i in range(n_mul):
        th = (2.0 * math.pi) * (i / float(n_mul))
        sk.box(hull, f'gal-mul-{i}', (math.cos(th) * 14.52, 3.4, math.sin(th) * 14.52),
               (0.38, 3.05, 0.30), hmat, color=GOLD if i % 2 == 0 else IVORY_DIM, rot_y=-th)

    # =========================================================================
    # 3. FLARED IVORY PROMENADE SKIRT + 4 SPIRES + 4 ARCHED MEDALLION PORTALS
    # =========================================================================
    sk.prism(hull, 'skirt-upper', (0.0, 1.1, 0.0), 18.2, 15.2, 1.85, 32 if detail >= 2 else 16,
             hmat, color=IVORY, bevel=0.18)
    sk.prism(hull, 'skirt-lower', (0.0, -0.8, 0.0), 17.6, 18.4, 2.2, 32 if detail >= 2 else 16,
             hmat, color=IVORY_DIM, bevel=0.18)
    sk.ring_tube(hull, 'skirt-gold-rim', (0.0, 0.25, 0.0), 18.45, 0.55, 0.42, hmat,
                 color=GOLD, segs=32 if detail >= 2 else 16, bevel=0.06)
    sk.ring_tube(hull, 'skirt-ceramic-belt', (0.0, -1.75, 0.0), 17.4, 1.4, 0.75, hmat,
                 color=CERAMIC, segs=32 if detail >= 2 else 16)

    # 4 Diagonal tall sculpted Ivory-and-Gold Ceremonial Spire Pylons
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        _ceremonial_pylon(hull, glow, mats, f'pylon-{i}',
                          (math.cos(th) * 16.4, 0.5, math.sin(th) * 16.4),
                          th, 12.8, detail=detail)

    # 4 Cardinal Ornate Arched Medallion Portals (front-center focal point in art!)
    for i in range(4):
        th = (math.pi * 0.5) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.box(hull, f'med-arch-{i}', (cx * 16.6, 2.2, cz * 16.6), (2.4, 6.4, 3.6),
               hmat, color=IVORY, bevel=0.28, rot_y=-th)
        sk.box(hull, f'med-gold-{i}', (cx * 17.6, 3.8, cz * 17.6), (0.65, 2.4, 2.2),
               hmat, color=GOLD, bevel=0.14, rot_y=-th)
        sk.box(hull, f'med-in-{i}', (cx * 17.85, 3.8, cz * 17.85), (0.25, 1.6, 1.3),
               hmat, color=CERAMIC, rot_y=-th)
        sk.box(glow, f'med-slit-{i}', (cx * 17.92, 1.1, cz * 17.92), (0.16, 3.2, 0.85),
               gmat, color=GLOW_PALE, rot_y=-th)

    # =========================================================================
    # 4. 8 SLEEK RADIAL SEALED TRANSFER & DOCKING GALLERIES (to r = 29.2)
    # =========================================================================
    for i in range(8):
        th = (math.pi / 4.0) * i + (math.pi / 8.0)
        pier_len = 11.4 if i % 2 == 0 else 9.2
        _transfer_gallery_pier(hull, glow, glaze, mats, f'pier-{i}', th, 17.2, pier_len, detail=detail)

    # =========================================================================
    # 5. STEPPED BLACK-CERAMIC & GOLD VENTRAL CATALOG VAULT CONE (to y = -22.4)
    # =========================================================================
    vault_tiers = [
        (-4.2,  13.2, 16.4, 3.4, CERAMIC,    True),
        (-7.8,  10.2, 12.8, 3.8, CERAMIC_HI, True),
        (-11.4,  7.4,  9.8, 3.6, CERAMIC,    True),
        (-15.0,  4.8,  7.0, 3.6, CERAMIC_LO, False),
        (-18.2,  2.4,  4.4, 3.2, CERAMIC,    False),
        (-21.0,  0.5,  2.2, 3.2, GOLD,       False),
    ]
    for idx, (vy, r1, r2, vh, col, lit) in enumerate(vault_tiers):
        sk.prism(hull, f'vault-t{idx}', (0.0, vy, 0.0), r1, r2, vh,
                 24 if detail >= 2 else 12, hmat, color=col, bevel=0.16)
        sk.ring_tube(hull, f'vault-g{idx}', (0.0, vy + vh * 0.45, 0.0),
                     (r1 + r2) * 0.5 + 0.15, 0.35, 0.28, hmat, color=GOLD,
                     segs=24 if detail >= 2 else 12)
        if lit:
            sk.window_band_radial(glow, f'vault-w{idx}', vy, (r1 + r2) * 0.5 + 0.14,
                                  16 if detail >= 2 else 8, 1.15, 0.44, 0.16, gmat, GLOW_TURQ)
    sk.prism(glow, 'ventral-jewel', (0.0, -22.8, 0.0), 0.62, 0.62, 0.65, 10, gmat,
             color=GLOW_PALE, role='emissive')

    # =========================================================================
    # 6. ROTATING CEREMONIAL AUCTION TRANSFER RING (RIMWARD_RING_GROUP at y=-5.8)
    # =========================================================================
    ring_y = -5.8
    ring_r = 16.6
    sk.ring_tube(rhull, 'gild-ring-main', (0.0, 0.0, 0.0), ring_r, 1.85, 1.25, hmat,
                 color=CERAMIC, segs=32 if detail >= 2 else 16, bevel=0.16)
    sk.ring_tube(rhull, 'gild-ring-gold-t', (0.0, 0.66, 0.0), ring_r, 1.45, 0.22, hmat,
                 color=GOLD, segs=32 if detail >= 2 else 16)
    sk.ring_tube(rhull, 'gild-ring-gold-b', (0.0, -0.66, 0.0), ring_r, 1.45, 0.22, hmat,
                 color=GOLD, segs=32 if detail >= 2 else 16)
    sk.ring_tube(rglow, 'gild-ring-turq', (0.0, 0.0, 0.0), ring_r + 0.96, 0.14, 0.26, gmat,
                 color=GLOW_TURQ, segs=32 if detail >= 2 else 16)
    for i in range(4):
        th = (math.pi * 0.5) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.box(rhull, f'gild-sp-{i}', (cx * 13.8, 0.0, cz * 13.8), (4.8, 0.72, 1.1),
               hmat, color=IVORY_DIM, bevel=0.08, rot_y=-th)
        sk.box(rhull, f'gild-cradle-{i}', (cx * ring_r, 0.0, cz * ring_r), (3.0, 1.8, 3.8),
               hmat, color=IVORY, bevel=0.18, rot_y=-th)
        sk.box(rglaze, f'gild-cgz-{i}', (cx * (ring_r + 1.54), 0.0, cz * (ring_r + 1.54)),
               (0.14, 0.95, 2.4), zmat, color=GLAZE_TURQ, rot_y=-th)
        sk.box(rglow, f'gild-clit-{i}', (cx * (ring_r + 1.60), 0.0, cz * (ring_r + 1.60)),
               (0.10, 0.36, 1.8), gmat, color=GLOW_PALE, rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
