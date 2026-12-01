"""Congregation of the Further Shore station — Rimward Refuge & Observatory Nave.

Visual charter: docs/FactionExamples/09-congregation-further-shore-station.png
Palette harmony: scripts/ship_skins/congregation.py
  - Midnight blue sacred hull: #1E2E4D / #2B3F66 / #152038
  - Weathered silver stonework: #B4BAC0 / #8F97A0
  - Warm candle-amber windows:  #F2B45C / #FFD888
  - Violet Wakeglass optics:    #9F86F4 / #745CD0 (HDR), #5C499E (glaze)

Architectural composition (radial gothic observatory sanctuary facing rimward,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Central Ribbed Circular Nave Rotunda (r = 9.4, y = -2..+6.4) with low
     ribbed midnight-blue & silver dome, warm arched clerestory windows, and
     clustered central Gothic Cathedral Spire rising to y = 30.6 (beacon 31.0).
  2. Hero Outward-Facing Cathedral Nave Wing (+Z to z = +28.0): barrel-vaulted
     silver-ribbed gallery lined with glowing candle-amber arched lancet
     windows, ending in a monumental Arched Rose-Glass Observatory Portal
     crowned by twin soaring violet-lit Wakeglass spires & pilgrim dock apron.
  3. 4 Radial Arched Cloister Spokes (+/-X, -Z, and aft-diagonals to r = 25.5)
     each terminating in a gothic shrine tower with glowing violet Wakeglass.
  4. Tucked Crescent Sanctuary Cloister Garden Deck between the fore-port arms.
  5. Ventral Pilgrim Crypt & Astrolabe Spindle down to y = -20.5.
  6. Rotating subassembly (RIMWARD_RING_GROUP at y = -7.0, r = 13.4): ornate
     Ventral Wakeglass Astrolabe & Pilgrim Guidance Ring spinning serenely.
"""
import math
import station_kit as sk

MIDNIGHT   = '#1F2F4E'
MID_LIGHT  = '#2F436A'
MID_DARK   = '#152036'
SILVER     = '#B4BAC0'
SILVER_DIM = '#8D959E'
RECESS     = '#101624'
CANDLE     = '#F2B45C'
CANDLE_HI  = '#FFD98A'
WAKE_LIT   = '#A68CF6'
WAKE_GLAZE = '#634EA8'
AMBER_GZ   = '#9E7438'


def _gothic_spire(hull, glow, glaze, mats, name, base_loc, height, base_r,
                  wakeglass=True, detail=3):
    """Clustered Congregation gothic cathedral spire with violet Wakeglass apex."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    bx, by, bz = base_loc
    # Lower octagonal nave drum
    sk.prism(hull, f'{name}-b', (bx, by + height * 0.18, bz), base_r, base_r * 0.76,
             height * 0.36, 8, hmat, color=SILVER_DIM, bevel=0.10)
    # Tapered ribbed gothic pinnacle + intermediate Gothic crown collars
    sk.prism(hull, f'{name}-m', (bx, by + height * 0.52, bz), base_r * 0.72, base_r * 0.32,
             height * 0.38, 8, hmat, color=SILVER, bevel=0.06)
    sk.prism(hull, f'{name}-t', (bx, by + height * 0.84, bz), base_r * 0.28, base_r * 0.06,
             height * 0.30, 6, hmat, color=MID_LIGHT)
    if height >= 14.0:
        for frac in (0.48, 0.66, 0.82):
            cr = base_r * (0.85 - frac * 0.65)
            sk.prism(hull, f'{name}-col{int(frac*100)}', (bx, by + height * frac, bz),
                     cr * 1.15, cr * 1.05, 0.75, 8, hmat, color=SILVER, bevel=0.04)
    # 4 surrounding miniature corner pinnacles (clustered cathedral silhouette!)
    if detail >= 2:
        for i in range(4):
            th = (math.pi * 0.5) * i + math.pi * 0.25
            px = bx + math.cos(th) * (base_r * 0.78)
            pz = bz + math.sin(th) * (base_r * 0.78)
            sk.prism(hull, f'{name}-pin{i}', (px, by + height * 0.34, pz),
                     base_r * 0.26, base_r * 0.06, height * 0.52, 6, hmat, color=SILVER)
    if wakeglass:
        # Glowing violet Wakeglass lantern prism inside upper spire
        sk.prism(glaze, f'{name}-wgz', (bx, by + height * 0.62, bz),
                 base_r * 0.44, base_r * 0.26, height * 0.22, 6, zmat, color=WAKE_GLAZE)
        sk.prism(glow, f'{name}-wlit', (bx, by + height * 0.62, bz),
                 base_r * 0.34, base_r * 0.20, height * 0.16, 6, gmat, color=WAKE_LIT)
    # Warm candle window band at spire base
    sk.window_band_radial(glow, f'{name}-cw', by + height * 0.18, base_r * 0.90,
                          4, base_r * 0.48, height * 0.12, 0.14, gmat, CANDLE)


def _cloister_spoke(hull, glow, glaze, mats, name, th, r_start, length,
                    spire_h=11.0, detail=3):
    """Radial Congregation arched cloister wing ending in a gothic Wakeglass spire."""
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']
    cx, cz = math.cos(th), math.sin(th)
    px, pz = -cz, cx
    rm = r_start + length * 0.5
    mx, mz = cx * rm, cz * rm

    # Midnight-blue armored cloister keel & silver vaulted gallery body
    sk.box(hull, f'{name}-keel', (mx, -1.6, mz), (length, 2.0, 4.0), hmat,
           color=MIDNIGHT, bevel=0.16, rot_y=-th)
    sk.box(hull, f'{name}-body', (mx, 0.2, mz), (length, 2.6, 3.4), hmat,
           color=SILVER_DIM, bevel=0.14, rot_y=-th)
    # Curved silver-ribbed cathedral vault roof
    sk.barrel_vault(hull, f'{name}-vault', (mx, 1.4, mz), 3.4, 1.45, length * 0.98,
                    hmat, color=MID_LIGHT, arch_segs=8 if detail >= 2 else 5,
                    rot_y=-th + math.pi * 0.5)
    # Periodic silver external buttress ribs & glowing candle-amber arched lancets
    n_bays = max(3, int(length / 3.0)) if detail >= 2 else 3
    for i in range(n_bays):
        rf = r_start + length * ((i + 0.5) / float(n_bays))
        rx, rz = cx * rf, cz * rf
        sk.box(hull, f'{name}-rib{i}', (rx, 0.4, rz), (0.65, 3.6, 4.1), hmat,
               color=SILVER, bevel=0.06, rot_y=-th)
        for side in (-1.0, 1.0):
            wx = rx + px * 1.76 * side
            wz = rz + pz * 1.76 * side
            sk.box(glaze, f'{name}-gz{i}{int(side)}', (wx, 0.35, wz), (1.35, 1.35, 0.12),
                   zmat, color=AMBER_GZ, rot_y=-th)
            sk.box(glow, f'{name}-w{i}{int(side)}', (wx + px * 0.05 * side, 0.35, wz + pz * 0.05 * side),
                   (0.95, 0.95, 0.12), gmat, color=CANDLE, rot_y=-th)

    # Terminal gothic shrine bastion & soaring Wakeglass spire at spoke end
    re = r_start + length + 0.8
    sk.prism(hull, f'{name}-term', (cx * re, -0.2, cz * re), 3.4, 2.9, 4.2, 8, hmat,
             color=MIDNIGHT, bevel=0.16)
    _gothic_spire(hull, glow, glaze, mats, f'{name}-spire', (cx * re, 1.8, cz * re),
                  spire_h, 2.1, wakeglass=True, detail=detail)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rglaze = buckets['ring_glaze']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. CENTRAL RIBBED CIRCULAR NAVE ROTUNDA & CATHEDRAL SPIRE (y -> 30.6)
    # =========================================================================
    sk.prism(hull, 'rot-base', (0.0, -1.6, 0.0), 10.6, 11.4, 3.6, 24 if detail >= 2 else 12,
             hmat, color=MIDNIGHT, bevel=0.24)
    sk.prism(hull, 'rot-drum', (0.0, 1.6, 0.0), 10.4, 9.6, 3.2, 24 if detail >= 2 else 12,
             hmat, color=SILVER_DIM, bevel=0.20)
    # Warm arched clerestory sanctuary windows ringing central rotunda
    sk.window_band_radial(glow, 'rot-clere', 1.8, 10.05, 20 if detail >= 2 else 10,
                          1.25, 1.45, 0.18, gmat, CANDLE)
    # Low ribbed midnight-blue cathedral dome
    sk.dome(hull, 'rot-dome', (0.0, 3.1, 0.0), 9.4, 4.4, hmat, color=MID_LIGHT,
            u_segs=24 if detail >= 2 else 12, v_rings=6)
    if detail >= 2:
        for i in range(12):
            th = (math.pi / 6.0) * i
            sk.strut(hull, f'rot-rib-{i}',
                     (math.cos(th) * 9.5, 3.0, math.sin(th) * 9.5),
                     (math.cos(th) * 3.0, 7.2, math.sin(th) * 3.0),
                     0.36, hmat, color=SILVER, sides=6)
    # Soaring central gothic cathedral spire reaching y = 30.6 (flush with beacon 31.0)
    _gothic_spire(hull, glow, glaze, mats, 'center-spire', (0.0, 7.0, 0.0),
                  23.6, 3.4, wakeglass=True, detail=detail)

    # =========================================================================
    # 2. HERO OUTWARD-FACING CATHEDRAL NAVE WING (+Z to z = +28.5!)
    # =========================================================================
    sk.box(hull, 'nave-keel', (0.0, -1.8, 16.5), (7.6, 2.8, 17.5), hmat,
           color=MIDNIGHT, bevel=0.22)
    sk.box(hull, 'nave-hall', (0.0, 1.0, 16.5), (6.6, 3.6, 16.8), hmat,
           color=SILVER_DIM, bevel=0.18)
    sk.barrel_vault(hull, 'nave-roof', (0.0, 2.7, 16.5), 6.8, 2.8, 17.0, hmat,
                    color=MID_LIGHT, arch_segs=12 if detail >= 2 else 6)
    # Heavy silver gothic buttress arches & tall glowing candle-amber lancet bays
    for i, nz in enumerate((10.0, 13.0, 16.0, 19.0, 22.0)):
        sk.box(hull, f'nave-arch-{i}', (0.0, 1.2, nz), (7.4, 4.8, 0.85), hmat,
               color=SILVER, bevel=0.08)
        for side in (-1.0, 1.0):
            sk.box(glaze, f'nave-gz-{i}-{int(side)}', (side * 3.42, 1.2, nz + 1.5),
                   (0.12, 2.1, 1.85), zmat, color=AMBER_GZ)
            sk.box(glow, f'nave-w-{i}-{int(side)}', (side * 3.50, 1.2, nz + 1.5),
                   (0.12, 1.65, 1.35), gmat, color=CANDLE_HI)
    # Grand Arched Rose-Glass Observatory Portal at rimward nose (z = +25.2)
    sk.barrel_vault(hull, 'nave-portal-arch', (0.0, 0.2, 24.8), 7.8, 5.2, 2.6, hmat,
                    color=SILVER, arch_segs=14 if detail >= 2 else 8)
    sk.barrel_vault(glaze, 'nave-rose-gz', (0.0, 0.2, 25.95), 6.2, 4.1, 0.30, zmat,
                    color=AMBER_GZ, arch_segs=12 if detail >= 2 else 6)
    sk.barrel_vault(glow, 'nave-rose-lit', (0.0, 0.2, 26.08), 5.6, 3.6, 0.16, gmat,
                    color=CANDLE_HI, arch_segs=12 if detail >= 2 else 6)
    # Pilgrim exterior docking plaza apron beneath the rose portal
    sk.box(hull, 'nave-apron', (0.0, -1.6, 27.2), (6.4, 1.2, 4.4), hmat,
           color=MID_DARK, bevel=0.14)
    sk.box(glow, 'nave-apron-lit', (0.0, -0.92, 28.0), (4.8, 0.18, 1.6), gmat, color=CANDLE)
    # Twin soaring gothic Wakeglass cathedral spires crowning the rimward portal!
    _gothic_spire(hull, glow, glaze, mats, 'nave-spire-main', (0.0, 5.0, 23.6),
                  15.8, 2.35, wakeglass=True, detail=detail)

    # =========================================================================
    # 3. 4 RADIAL ARCHED CLOISTER SPOKES + SANCTUARY GARDEN TERRACE
    # =========================================================================
    spokes = [
        (math.radians(0),   14.2, 11.2),   # starboard (+X)
        (math.radians(180), 14.2, 11.2),   # port (-X)
        (math.radians(-62), 13.6, 12.2),   # aft-starboard
        (math.radians(-118),13.6, 12.2),   # aft-port
    ]
    for i, (th, slen, sh) in enumerate(spokes):
        _cloister_spoke(hull, glow, glaze, mats, f'spoke-{i}', th, 9.6, slen,
                        spire_h=sh, detail=detail)

    # Tucked Crescent Sanctuary Garden Terrace in the fore-port quadrant (as in art!)
    sk.box(hull, 'garden-terrace', (-8.6, -1.4, 8.6), (11.2, 2.0, 11.2), hmat,
           color=MIDNIGHT, bevel=0.20, rot_y=math.radians(45))
    sk.box(hull, 'garden-bridge', (-5.5, -1.4, 5.5), (7.0, 2.2, 7.0), hmat,
           color=MID_DARK, bevel=0.14, rot_y=math.radians(45))
    sk.box(hull, 'garden-rim', (-11.2, -0.3, 11.2), (8.6, 0.55, 1.2), hmat,
           color=SILVER, bevel=0.06, rot_y=math.radians(45))
    sk.box(glaze, 'garden-canopy', (-8.8, -0.25, 8.8), (6.8, 0.42, 6.8), zmat,
           color='#3F6B54', rot_y=math.radians(45))
    sk.window_strip_line(glow, 'garden-lamps', (-12.2, 0.1, 8.8), (-8.8, 0.1, 12.2),
                         5 if detail >= 2 else 3, 0.45, 0.35, 0.45, gmat, CANDLE)

    # =========================================================================
    # 4. VENTRAL PILGRIM CRYPT & ASTROLABE SPINDLE (down to y = -20.5)
    # =========================================================================
    sk.prism(hull, 'crypt-t1', (0.0, -5.2, 0.0), 7.2, 9.6, 4.4, 12, hmat,
             color=MID_DARK, bevel=0.20)
    sk.prism(hull, 'crypt-t2', (0.0, -10.2, 0.0), 4.4, 6.4, 6.2, 8, hmat,
             color=MIDNIGHT, bevel=0.16)
    sk.prism(hull, 'crypt-band', (0.0, -10.2, 0.0), 5.6, 5.6, 0.75, 8, hmat, color=SILVER_DIM)
    sk.window_band_radial(glow, 'crypt-w', -10.2, 5.65, 8, 0.72, 0.48, 0.16, gmat, CANDLE)
    sk.prism(hull, 'crypt-t3', (0.0, -15.4, 0.0), 2.4, 4.0, 5.4, 8, hmat,
             color=MID_DARK, bevel=0.12)
    sk.prism(hull, 'crypt-tip', (0.0, -19.2, 0.0), 0.75, 2.0, 3.0, 8, hmat, color=SILVER)
    sk.prism(glow, 'crypt-wake', (0.0, -21.0, 0.0), 0.68, 0.68, 0.75, 8, gmat,
             color=WAKE_LIT, role='emissive')

    # =========================================================================
    # 5. ROTATING WAKEGLASS ASTROLABE RING (RIMWARD_RING_GROUP at y = -7.2)
    # =========================================================================
    ring_y = -7.2
    ring_r = 13.6
    sk.ring_tube(rhull, 'astro-ring', (0.0, 0.0, 0.0), ring_r, 1.55, 1.05, hmat,
                 color=MID_LIGHT, segs=32 if detail >= 2 else 16, bevel=0.14)
    sk.ring_tube(rhull, 'astro-silver', (0.0, 0.56, 0.0), ring_r, 1.15, 0.24, hmat,
                 color=SILVER, segs=32 if detail >= 2 else 16)
    sk.ring_tube(rglow, 'astro-glow', (0.0, 0.0, 0.0), ring_r + 0.82, 0.14, 0.24, gmat,
                 color=WAKE_LIT, segs=32 if detail >= 2 else 16)
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        cx, cz = math.cos(th), math.sin(th)
        sk.strut(rhull, f'astro-sp-{i}', (cx * 5.2, 0.0, cz * 5.2),
                 (cx * (ring_r - 0.7), 0.0, cz * (ring_r - 0.7)),
                 0.42, hmat, color=SILVER_DIM, sides=6)
        sk.prism(rhull, f'astro-shrine-{i}', (cx * ring_r, 0.0, cz * ring_r),
                 1.7, 1.3, 2.4, 8, hmat, color=MIDNIGHT, bevel=0.10)
        sk.prism(rglaze, f'astro-wgz-{i}', (cx * ring_r, 1.35, cz * ring_r),
                 0.95, 0.35, 1.6, 6, zmat, color=WAKE_GLAZE)
        sk.prism(rglow, f'astro-wlit-{i}', (cx * ring_r, 1.35, cz * ring_r),
                 0.62, 0.22, 1.1, 6, gmat, color=WAKE_LIT)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
