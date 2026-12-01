"""Ferrous Hegemony orbital station — Fortress-Bastion & Readiness Depot.

Visual charter: docs/FactionExamples/02-ferrous-hegemony-station.png
Palette harmony: scripts/ship_skins/ferrous.py
  - Gunmetal armor base:   #343A42 / #474F59 / #252A30
  - Cold steel trim:       #6A7582
  - Dark recessed bays:    #171B20
  - Crimson honor banners: #8E2E2F / #6B2122
  - Brass service honors:  #C49D52
  - Amber tactical lights: #EAB866 / #C88C42

Architectural composition (monumental 8-fold disciplined symmetry,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Broad circular armored Fortress Rampart Ring (r = 16.5..21.0) enclosing a
     recessed circular Formal Inspection Ground / Parade Court with radial
     crimson honor causeways and warm perimeter deck lamps.
  2. Stepped Central Command Citadel Tower rising from the court center to
     y = 30.6 (flush with beacon at 31.0), draped with 4 vertical crimson
     recognition banners and crowned with gleaming brass service honors.
  3. 4 Diagonal Arrowhead Defense Bastions (45/135/225/315 deg) each mounting a
     circular armored barbette and twin-barrel heavy naval rail-cannon turret.
  4. 4 Cardinal Armored Inspection Piers with recessed amber hangar bays and
     4 sentinel octagonal watch-spires flanking the fortress ring.
  5. Stepped armored Ventral Citadel Keel with rescue hangar down to y = -20.
  6. Rotating subassembly (RIMWARD_RING_GROUP at y = -7.2, r = 13.8): ventral
     armored Point-Defense & Patrol Sensor Ring spinning cleanly beneath deck.
"""
import math
import station_kit as sk

IRON_BASE  = '#343A42'
IRON_LIGHT = '#4B535E'
IRON_DARK  = '#24292F'
STEEL_TRIM = '#6D7886'
RECESS     = '#171B20'
CRIMSON    = '#8F2E2F'
CRIMSON_DK = '#6B2122'
BRASS      = '#C59E54'
GLOW_AMBER = '#EBB968'
GLOW_WARM  = '#C98A3C'
GLAZE_DARK = '#3B4854'


def _twin_turret(hull, glow, mats, name, loc, yaw_rad, detail=3):
    """Heavy circular armored barbette + twin-barrel naval artillery turret."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    dx, dz = math.cos(yaw_rad), math.sin(yaw_rad)
    px, pz = -dz, dx
    # Circular armored barbette drum
    sk.prism(hull, f'{name}-barb', (cx, cy, cz), 3.1, 2.85, 1.35, 16 if detail >= 2 else 10,
             hmat, color=IRON_DARK, bevel=0.14)
    sk.prism(hull, f'{name}-ring', (cx, cy + 0.72, cz), 2.95, 2.75, 0.32, 16 if detail >= 2 else 10,
             hmat, color=STEEL_TRIM)
    # Armored gunhouse casemate
    sk.box(hull, f'{name}-house', (cx - dx * 0.2, cy + 1.55, cz - dz * 0.2),
           (3.8, 1.7, 2.9), hmat, color=IRON_LIGHT, bevel=0.22,
           segments=2 if detail >= 3 else 1, rot_y=-yaw_rad)
    sk.box(hull, f'{name}-crown', (cx - dx * 0.5, cy + 2.48, cz - dz * 0.5),
           (2.4, 0.45, 2.1), hmat, color=IRON_BASE, bevel=0.08, rot_y=-yaw_rad)
    sk.box(hull, f'{name}-brass', (cx - dx * 1.4, cy + 2.45, cz - dz * 1.4),
           (0.5, 0.35, 1.6), hmat, color=BRASS, rot_y=-yaw_rad)
    # Amber fire-control rangefinder slit
    sk.box(glow, f'{name}-optic', (cx + dx * 1.65, cy + 1.85, cz + dz * 1.65),
           (0.18, 0.28, 1.25), gmat, color=GLOW_AMBER, rot_y=-yaw_rad)
    # Twin elevated heavy barrels pointing outward (+dx, +dz) and slightly up
    for side in (-0.68, 0.68):
        p0 = (cx + dx * 1.4 + px * side, cy + 1.55, cz + dz * 1.4 + pz * side)
        p1 = (cx + dx * 5.6 + px * side, cy + 2.55, cz + dz * 5.6 + pz * side)
        sk.strut(hull, f'{name}-b{int(side*10)}', p0, p1, 0.52, hmat, color=STEEL_TRIM, sides=8)
        # Heavy armored barrel sleeve near breech
        p_mid = (cx + dx * 3.1 + px * side, cy + 1.95, cz + dz * 3.1 + pz * side)
        sk.strut(hull, f'{name}-sl{int(side*10)}', p0, p_mid, 0.72, hmat, color=IRON_DARK, sides=8)


def _watch_spire(hull, glow, mats, name, loc, height, detail=3):
    """Sentinel octagonal perimeter fortress watchtower with crimson band & brass crown."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    sk.prism(hull, f'{name}-base', (cx, cy + height * 0.22, cz), 1.85, 1.50, height * 0.44,
             8, hmat, color=IRON_BASE, bevel=0.10)
    sk.prism(hull, f'{name}-mid', (cx, cy + height * 0.58, cz), 1.35, 1.05, height * 0.36,
             8, hmat, color=IRON_LIGHT, bevel=0.08)
    sk.prism(hull, f'{name}-band', (cx, cy + height * 0.44, cz), 1.56, 1.48, height * 0.09,
             8, hmat, color=CRIMSON)
    sk.prism(hull, f'{name}-crown', (cx, cy + height * 0.80, cz), 1.15, 0.85, height * 0.14,
             8, hmat, color=BRASS, bevel=0.05)
    sk.window_band_radial(glow, f'{name}-w', cy + height * 0.62, 1.25, 4, 0.48, 0.45, 0.16,
                          gmat, GLOW_AMBER)
    sk.prism(hull, f'{name}-tip', (cx, cy + height * 0.96, cz), 0.22, 0.06, height * 0.22,
             6, hmat, color=STEEL_TRIM)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    glaze = buckets['glaze']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    hmat, gmat, zmat = mats['hull'], mats['emissive'], mats['glaze']

    # =========================================================================
    # 1. BROAD CIRCULAR FORTRESS DECK & RECESSED PARADE/INSPECTION COURT
    # =========================================================================
    # Solid circular structural deck pan (formal inspection court floor at y = 0.0)
    sk.prism(hull, 'court-floor', (0.0, -1.6, 0.0), 17.6, 18.6, 3.2, 32 if detail >= 2 else 16,
             hmat, color=IRON_DARK, bevel=0.24)
    # Recessed ceremonial brass/crimson center medallion on parade court
    sk.ring_tube(hull, 'court-medal', (0.0, 0.06, 0.0), 9.6, 1.0, 0.24, hmat,
                 color=STEEL_TRIM, segs=32 if detail >= 2 else 16)
    sk.ring_tube(hull, 'court-crimson', (0.0, 0.10, 0.0), 10.6, 0.55, 0.18, hmat,
                 color=CRIMSON, segs=32 if detail >= 2 else 16)

    # Monumental outer armored rampart ring (r = 16.0..20.8, y = -3.4..+2.0)
    sk.ring_tube(hull, 'rampart-lower', (0.0, -1.4, 0.0), 18.2, 5.2, 3.8, hmat,
                 color=IRON_BASE, segs=32 if detail >= 2 else 16, bevel=0.26)
    sk.ring_tube(hull, 'rampart-upper', (0.0, 1.1, 0.0), 17.6, 3.6, 1.8, hmat,
                 color=IRON_LIGHT, segs=32 if detail >= 2 else 16, bevel=0.20)
    sk.ring_tube(hull, 'rampart-parapet', (0.0, 2.05, 0.0), 16.4, 1.1, 0.65, hmat,
                 color=STEEL_TRIM, segs=32 if detail >= 2 else 16, bevel=0.08)
    # Restrained crimson recognition collar running around inner & outer rampart
    sk.ring_tube(hull, 'rampart-red-in', (0.0, 1.55, 0.0), 15.65, 0.38, 0.45, hmat,
                 color=CRIMSON, segs=32 if detail >= 2 else 16)
    sk.ring_tube(hull, 'rampart-red-out', (0.0, 1.15, 0.0), 19.55, 0.36, 0.45, hmat,
                 color=CRIMSON, segs=32 if detail >= 2 else 16)

    # Outer recessed multi-deck hangar windows + inner court perimeter lamps
    sk.window_band_radial(glow, 'rampart-out-w', -1.2, 20.92, 32 if detail >= 2 else 16,
                          1.45, 0.78, 0.18, gmat, GLOW_AMBER)
    sk.window_band_radial(glow, 'rampart-in-w', 0.55, 15.62, 24 if detail >= 2 else 12,
                          1.10, 0.50, 0.16, gmat, GLOW_WARM)
    # Recessed dark glazed bridge galleries along outer rampart upper face
    sk.ring_tube(glaze, 'rampart-glaze', (0.0, 0.35, 0.0), 19.95, 0.25, 0.55, zmat,
                 color=GLAZE_DARK, segs=32 if detail >= 2 else 16)

    # =========================================================================
    # 2. MONUMENTAL STEPPED CENTRAL COMMAND CITADEL TOWER (y = 0..30.6)
    # =========================================================================
    # Tier 1: Wide cruciform fortified keep
    sk.prism(hull, 'citadel-t1', (0.0, 3.4, 0.0), 6.8, 6.0, 6.8, 8, hmat,
             color=IRON_BASE, bevel=0.28, segments=2 if detail >= 3 else 1)
    sk.prism(hull, 'citadel-t1-cap', (0.0, 7.0, 0.0), 6.3, 5.4, 0.9, 8, hmat,
             color=STEEL_TRIM, bevel=0.14)
    # 4 cardinal armored buttress ribs + bold vertical crimson honor banners
    for i in range(4):
        th = (math.pi * 0.5) * i
        cx, cz = math.cos(th), math.sin(th)
        # Crimson ceremonial causeway across parade floor to cardinal piers
        sk.box(hull, f'causeway-{i}', (cx * 11.2, 0.18, cz * 11.2), (10.8, 0.32, 2.2),
               hmat, color=IRON_LIGHT, bevel=0.06, rot_y=-th)
        sk.box(hull, f'causeway-red-{i}', (cx * 11.2, 0.36, cz * 11.2), (10.4, 0.10, 1.0),
               hmat, color=CRIMSON, rot_y=-th)
        # Keep buttress & crimson banner
        sk.box(hull, f'keep-but-{i}', (cx * 5.9, 3.6, cz * 5.9), (1.8, 6.6, 2.6),
               hmat, color=IRON_LIGHT, bevel=0.12, rot_y=-th)
        sk.box(hull, f'keep-ban-{i}', (cx * 6.86, 3.7, cz * 6.86), (0.20, 5.4, 1.35),
               hmat, color=CRIMSON, rot_y=-th)
        sk.box(hull, f'keep-trim-{i}', (cx * 6.92, 6.3, cz * 6.92), (0.22, 0.35, 1.55),
               hmat, color=BRASS, rot_y=-th)
        # Fortified keep portal & amber gatehouse lights
        sk.box(hull, f'keep-gate-{i}', (cx * 6.95, 0.95, cz * 6.95), (0.7, 1.9, 1.8),
               hmat, color=RECESS, rot_y=-th)
        sk.box(glow, f'keep-glit-{i}', (cx * 7.12, 0.95, cz * 7.12), (0.18, 1.1, 1.2),
               gmat, color=GLOW_AMBER, rot_y=-th)

    # Tier 2: Mid armored command deck
    sk.prism(hull, 'citadel-t2', (0.0, 10.6, 0.0), 4.9, 4.1, 6.6, 8, hmat,
             color=IRON_LIGHT, bevel=0.22, segments=2 if detail >= 3 else 1)
    sk.prism(hull, 'citadel-t2-belt', (0.0, 10.6, 0.0), 4.85, 4.65, 0.95, 8, hmat,
             color=IRON_DARK, bevel=0.10)
    sk.prism(hull, 'citadel-t2-cap', (0.0, 14.1, 0.0), 4.4, 3.6, 0.85, 8, hmat,
             color=IRON_DARK, bevel=0.10)
    sk.window_band_radial(glow, 'citadel-w2', 11.4, 4.55, 16 if detail >= 2 else 8,
                          0.58, 0.42, 0.18, gmat, GLOW_AMBER)

    # Tier 3: Upper armored command bridge + gleaming brass honor crown
    sk.prism(hull, 'citadel-t3', (0.0, 17.6, 0.0), 3.3, 2.7, 6.6, 8, hmat,
             color=IRON_BASE, bevel=0.18)
    sk.prism(hull, 'citadel-t3-belt', (0.0, 17.6, 0.0), 3.25, 3.10, 0.75, 8, hmat,
             color=STEEL_TRIM, bevel=0.08)
    for i in range(4):
        th = (math.pi * 0.5) * i
        sk.box(hull, f't3-ban-{i}', (math.cos(th) * 3.05, 17.5, math.sin(th) * 3.05),
               (0.18, 4.8, 0.85), hmat, color=CRIMSON, rot_y=-th)
    sk.prism(hull, 'citadel-brass-crown', (0.0, 21.4, 0.0), 2.95, 2.55, 1.35, 8, hmat,
             color=BRASS, bevel=0.10)
    sk.window_band_radial(glow, 'citadel-w3', 20.3, 2.86, 12 if detail >= 2 else 8,
                          0.48, 0.52, 0.18, gmat, GLOW_AMBER)
    # Central beacon spire & 4 corner brass communications needles (tip at y = 30.6)
    sk.spire_mast(hull, glow, 'citadel-mast', (0.0, 22.0, 0.0), 8.6, 1.15,
                  hmat, gmat, IRON_DARK, BRASS, GLOW_AMBER, detail=detail)
    if detail >= 2:
        for i in range(4):
            th = (math.pi * 0.5) * i + math.pi * 0.25
            sk.prism(hull, f'crown-pin-{i}', (math.cos(th) * 1.9, 24.4, math.sin(th) * 1.9),
                     0.20, 0.06, 4.8, 6, hmat, color=BRASS)

    # =========================================================================
    # 3. 4 DIAGONAL HEAVY DEFENSE BASTIONS + TWIN-BARREL NAVAL TURRETS
    # =========================================================================
    for i in range(4):
        th = (math.pi * 0.5) * i + math.pi * 0.25
        cx, cz = math.cos(th), math.sin(th)
        # Arrowhead armored sponson jutting from ring to r = 27.6
        sk.box(hull, f'bast-root-{i}', (cx * 21.6, -1.0, cz * 21.6), (6.4, 4.4, 7.6),
               hmat, color=IRON_BASE, bevel=0.22, rot_y=-th)
        sk.box(hull, f'bast-prow-{i}', (cx * 25.4, -1.2, cz * 25.4), (4.6, 3.6, 5.2),
               hmat, color=IRON_LIGHT, bevel=0.20, rot_y=-th)
        sk.box(hull, f'bast-tip-{i}', (cx * 28.0, -1.2, cz * 28.0), (2.2, 2.2, 2.6),
               hmat, color=STEEL_TRIM, bevel=0.12, rot_y=-th)
        # Crimson flank markings & amber casemate ports
        sk.box(hull, f'bast-red-{i}', (cx * 25.2, 0.68, cz * 25.2), (3.8, 0.20, 1.2),
               hmat, color=CRIMSON, rot_y=-th)
        sk.box(glow, f'bast-lit-{i}', (cx * 29.15, -1.2, cz * 29.15), (0.18, 0.72, 1.35),
               gmat, color=GLOW_AMBER, rot_y=-th)
        # Heavy twin-barrel naval rail-cannon turret mounted atop each bastion!
        _twin_turret(hull, glow, mats, f'turret-{i}', (cx * 22.8, 1.4, cz * 22.8), th, detail=detail)

    # =========================================================================
    # 4. 4 CARDINAL ARMORED INSPECTION PIERS + 4 SENTINEL WATCH-SPIRES
    # =========================================================================
    for i in range(4):
        th = (math.pi * 0.5) * i
        cx, cz = math.cos(th), math.sin(th)
        px, pz = -cz, cx
        # Broad armored cardinal docking block
        sk.box(hull, f'pier-{i}', (cx * 22.2, -1.2, cz * 22.2), (6.8, 4.8, 5.4),
               hmat, color=IRON_LIGHT, bevel=0.22, rot_y=-th)
        sk.box(hull, f'pier-cap-{i}', (cx * 22.8, 1.35, cz * 22.8), (5.2, 0.65, 3.4),
               hmat, color=CRIMSON, bevel=0.08, rot_y=-th)
        # Recessed illuminated fleet hangar bay in cardinal end face
        sk.box(hull, f'pier-bay-{i}', (cx * 25.4, -1.5, cz * 25.4), (1.1, 2.6, 3.6),
               hmat, color=RECESS, rot_y=-th)
        sk.box(glow, f'pier-glw-{i}', (cx * 25.6, -1.5, cz * 25.6), (0.20, 1.5, 2.8),
               gmat, color=GLOW_AMBER, rot_y=-th)
        # Sentinel watch-spire standing on the shoulder of each cardinal bastion
        _watch_spire(hull, glow, mats, f'watch-{i}',
                     (cx * 18.6 + px * 3.8, 1.6, cz * 18.6 + pz * 3.8),
                     7.6, detail=detail)

    # =========================================================================
    # 5. VENTRAL ARMORED CITADEL KEEL (down to y = -20.5)
    # =========================================================================
    sk.prism(hull, 'ventral-t1', (0.0, -5.2, 0.0), 11.4, 14.8, 4.6, 16 if detail >= 2 else 8,
             hmat, color=IRON_DARK, bevel=0.26)
    sk.prism(hull, 'ventral-t2', (0.0, -9.8, 0.0), 7.2, 9.6, 5.2, 8,
             hmat, color=IRON_BASE, bevel=0.22)
    sk.prism(hull, 'ventral-band', (0.0, -10.0, 0.0), 8.6, 8.6, 0.85, 8,
             hmat, color=CRIMSON)
    sk.window_band_radial(glow, 'ventral-w', -9.8, 8.45, 8, 1.15, 0.55, 0.18, gmat, GLOW_AMBER)
    sk.prism(hull, 'ventral-t3', (0.0, -14.8, 0.0), 4.0, 6.2, 5.6, 8,
             hmat, color=IRON_DARK, bevel=0.16)
    sk.prism(hull, 'ventral-t3-belt', (0.0, -14.8, 0.0), 5.35, 5.35, 0.85, 8,
             hmat, color=STEEL_TRIM, bevel=0.08)
    sk.prism(hull, 'ventral-tip', (0.0, -18.8, 0.0), 1.4, 3.2, 3.6, 8,
             hmat, color=STEEL_TRIM, bevel=0.10)
    sk.prism(glow, 'ventral-lamp', (0.0, -20.8, 0.0), 0.78, 0.78, 0.55, 8,
             gmat, color=GLOW_AMBER, role='emissive')

    # =========================================================================
    # 6. ROTATING VENTRAL POINT-DEFENSE & PATROL RING (RIMWARD_RING_GROUP at y=-7.4)
    # =========================================================================
    ring_y = -7.4
    ring_r = 13.8
    sk.ring_tube(rhull, 'pd-ring-main', (0.0, 0.0, 0.0), ring_r, 2.2, 1.45, hmat,
                 color=IRON_LIGHT, segs=28 if detail >= 2 else 16, bevel=0.18)
    sk.ring_tube(rhull, 'pd-ring-red', (0.0, 0.76, 0.0), ring_r, 1.2, 0.28, hmat,
                 color=CRIMSON, segs=28 if detail >= 2 else 16)
    sk.ring_tube(rhull, 'pd-ring-inner', (0.0, 0.0, 0.0), 8.2, 0.9, 1.1, hmat,
                 color=IRON_DARK, segs=16, bevel=0.08)
    for i in range(4):
        th = (math.pi * 0.5) * i
        cx, cz = math.cos(th), math.sin(th)
        sk.box(rhull, f'pd-spoke-{i}', (cx * 10.9, 0.0, cz * 10.9), (5.0, 0.95, 1.35),
               hmat, color=STEEL_TRIM, bevel=0.08, rot_y=-th)
        sk.box(rhull, f'pd-pod-{i}', (cx * ring_r, -0.1, cz * ring_r), (3.4, 2.0, 3.0),
               hmat, color=IRON_BASE, bevel=0.16, rot_y=-th)
        sk.box(rhull, f'pd-brass-{i}', (cx * ring_r, 1.0, cz * ring_r), (1.6, 0.35, 1.8),
               hmat, color=BRASS, rot_y=-th)
        sk.box(rglow, f'pd-lit-{i}', (cx * (ring_r + 1.74), -0.1, cz * (ring_r + 1.74)),
               (0.16, 0.55, 1.8), gmat, color=GLOW_AMBER, rot_y=-th)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
