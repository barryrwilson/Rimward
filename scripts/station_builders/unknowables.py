"""The Unknowables orbital mega-station — 3D Vertical Hyper-Geometry Crystal Mandala & Multi-Tier Lensing Constellation.

Visual charter: docs/FactionExamples/07-unknowables-station.png
Aesthetic harmony: scripts/ship_skins/unknowables.py
  - Mirror-gloss obsidian anchors:    #161424 / #26223E
  - Faceted dark indigo-slate shards: #363056
  - Gleaming white-gold facets:       #FFF2BE / #F4C672
  - Electric cyan plasma arcs:        #6EE6FF / #AEF8FF
  - Luminous violet/indigo field:     #8060EE / #563CC0 / #A686FF

Bespoke Megastructure Archetype (ZERO 3-arm cross, ZERO boxy canyon, ZERO twin y=+-22 rings):
  1. Monumental Vertical Tri-Vault Axis (y = -45.5 to +50.5):
     Grand Apex Faceted Hexagonal Crystal Vault (y = +31..+46), Central Double-Nested
     Icosahedral/Crystal Core (y = -6..+10), Deep Nadir Resonance Vault (y = -41..-27),
     pierced by a slender radiant white-gold axis column and 5 staggered horizontal
     RIMWARD_FIELD energy lensing disc tiers of gossamer golden/cyan/violet threads.
  2. True 3D Multi-Tier Phyllotaxis Constellation (35+ Levitating Obsidian Spires & Faceted
     Diamond-Lattice Hex Crystal Vaults + 6 Monumental Tall Razor-Obsidian Piercing Spires):
     linked by slender vertical light pillars & diagonal phase arcs, keeping the +X docking
     avenue strictly clear of BOTH solid obsidian AND energy fields!
  3. Open Resonant +X Light-Avenue:
     ZERO walls and ZERO overhead arches; hollow circular golden/cyan Sanctuary Lensing Ring
     at x = 31.2 framing an unobstructed vista directly into the central icosahedral core,
     tall hovering razor-obsidian gate obelisks far off the flanks (|z| >= 12.6), and a
     suspended diamond-faceted obsidian & white-gold Resonant Landing Cradle at (45.6, -5.05, 0).
  4. Counter-Precessing Upper & Lower Harmonic Prism Orbits (RIMWARD_RING_GROUP at ring_y = 0,
     parts strictly at |y| >= 19.0): levitating angled crystal shards, vertical golden
     lensing needles & faint plasma arcs turning silently in upper (+20..+35) & lower (-20..-35) tiers!
"""
import math
import bmesh
from mathutils import Vector
import station_kit as sk

OBSIDIAN   = '#161424'
OBSID_HI   = '#26223E'
SLATE_SHRD = '#363056'
WHITE_GOLD = '#FFF2BE'
AMBER_GOLD = '#F4C672'
CYAN_PLAS  = '#6EE6FF'
CYAN_HI    = '#AEF8FF'
UV_PLAS    = '#8060EE'
UV_HI      = '#A686FF'
UV_DEEP    = '#563CC0'


def _corridor_blocked(x, y_min, y_max, z, pad=0.0):
    """Return True if an object's bounding volume touches the sacred +X docking avenue."""
    if y_max <= -4.9 or y_min >= 7.3:
        return False
    if x + pad < 32.0:
        return False
    if abs(z) - pad >= 9.6:
        return False
    return True


def _bipyramid(parts, name, loc, radius, half_h_up, half_h_dn, sides, mat,
               color, rot_y=0.0, rot_euler=None, role='hull'):
    """Crisp faceted crystalline double-ended pyramid / diamond monolith."""
    bm = bmesh.new()
    n = max(4, int(sides))
    ring = []
    for i in range(n):
        th = (2.0 * math.pi * i) / float(n)
        ring.append(bm.verts.new((radius * math.cos(th), radius * math.sin(th), 0.0)))
    top = bm.verts.new((0.0, 0.0, float(half_h_up)))
    bot = bm.verts.new((0.0, 0.0, -float(half_h_dn)))
    for i in range(n):
        i2 = (i + 1) % n
        bm.faces.new((ring[i], ring[i2], top))
        bm.faces.new((ring[i2], ring[i], bot))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rot = rot_euler if rot_euler is not None else sk.brot_y(rot_y)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=rot)
    sk._apply_box_uv(obj, scale=0.10)
    return sk._tag(parts, obj, name, mat, color, role)


def _icosa_crystal(parts, name, loc, radius, mat, color, rot_y=0.0, role='hull'):
    """Pure 20-faced sacred-geometry icosahedral crystal core."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=float(radius))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = sk._make_mesh_obj(name, bm, loc=loc, rot=sk.brot_y(rot_y))
    sk._apply_box_uv(obj, scale=0.10)
    return sk._tag(parts, obj, name, mat, color, role)


def _vertical_portal_ring(parts, name, loc, major_r, radial_w, thick_x, mat, color, segs=32, role='emissive'):
    """Hollow circular vertical ring facing +X (zero solid center disc blocking the vista!)."""
    obj = sk.ring_tube(parts, name, loc, major_r, radial_w, thick_x, mat, color=color, role=role, segs=segs)
    # Ring_tube lies in Blender XY (station XZ) around Blender Z; rotate 90 deg about Blender Y -> faces +X!
    obj.rotation_euler = (0.0, math.pi * 0.5, 0.0)
    return obj


def _crystal_vault(hull, glow, field, mats, name, loc, radius, height, detail=3,
                   halo_tiers=2):
    """Jewel-like faceted diamond-lattice hexagonal crystal vault faithful to 07-unknowables-station.png."""
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']
    cx, cy, cz = loc
    hh = height * 0.34
    # Recessed mirror-obsidian central core pillar overlapping cleanly into top & bottom pyramid crowns
    sk.prism(hull, f'{name}-core', (cx, cy, cz), radius * 0.56, radius * 0.56, height * 0.76,
             6, hmat, color=OBSIDIAN, bevel=0.08 if detail >= 2 else 0.0)
    # Gleaming white-gold & obsidian stepped crystalline pyramid crowns overlapping core
    sk.prism(hull, f'{name}-top', (cx, cy + height * 0.44, cz), radius * 0.90, radius * 0.08,
             height * 0.30, 6, hmat, color=WHITE_GOLD)
    sk.prism(hull, f'{name}-bot', (cx, cy - height * 0.44, cz), radius * 0.08, radius * 0.90,
             height * 0.30, 6, hmat, color=WHITE_GOLD)
    if detail >= 2:
        sk.ring_tube(hull, f'{name}-ctop', (cx, cy + hh, cz), radius * 0.78, radius * 0.32, 0.42,
                     hmat, color=SLATE_SHRD, segs=6)
        sk.ring_tube(hull, f'{name}-cbot', (cx, cy - hh, cz), radius * 0.78, radius * 0.32, 0.42,
                     hmat, color=SLATE_SHRD, segs=6)
    # Glowing hexagonal vertical edge spines + crisscrossing diagonal diamond-lattice crystal facets!
    n_ribs = 6 if detail >= 2 else 3
    for i in range(n_ribs):
        th = (2.0 * math.pi / float(n_ribs)) * i
        th2 = (2.0 * math.pi / float(n_ribs)) * ((i + 1) % n_ribs)
        rx, rz = cx + math.cos(th) * (radius * 0.92), cz + math.sin(th) * (radius * 0.92)
        sk.prism(glow, f'{name}-rib{i}', (rx, cy, rz), radius * 0.10, radius * 0.10,
                 height * 0.70, 5 if detail >= 2 else 4, gmat,
                 color=WHITE_GOLD if i % 2 == 0 else CYAN_HI)
        # Diagonal crystalline X-lattice facets on high detail (signature look of 07!)
        if detail >= 3:
            rx2, rz2 = cx + math.cos(th2) * (radius * 0.92), cz + math.sin(th2) * (radius * 0.92)
            sk.strut(glow, f'{name}-xa{i}', (rx, cy - hh, rz), (rx2, cy + hh, rz2),
                     radius * 0.09, gmat, color=WHITE_GOLD, role='emissive', sides=4)
            sk.strut(glow, f'{name}-xb{i}', (rx2, cy - hh, rz2), (rx, cy + hh, rz),
                     radius * 0.09, gmat, color=CYAN_PLAS, role='emissive', sides=4)
    # Bright suspended faceted inner jewel heart
    _bipyramid(glow, f'{name}-jewel', (cx, cy, cz), radius * 0.52, height * 0.28, height * 0.28,
               6, gmat, WHITE_GOLD, role='emissive')
    # Translucent ultraviolet crystal aura shell
    sk.prism(field, f'{name}-aura', (cx, cy, cz), radius * 1.12, radius * 1.12,
             height * 0.64, 6, fmat, color=UV_PLAS)
    r_segs = 26 if detail >= 3 else (16 if detail == 2 else 10)
    if halo_tiers >= 1:
        sk.ring_tube(field, f'{name}-hlo', (cx, cy - height * 0.56, cz), radius * 1.85,
                     0.26, 0.12, fmat, color=AMBER_GOLD, segs=r_segs)
    if halo_tiers >= 2 and detail >= 2:
        sk.ring_tube(field, f'{name}-hhi', (cx, cy + height * 0.54, cz), radius * 1.60,
                     0.22, 0.12, fmat, color=CYAN_PLAS, segs=r_segs)
    if halo_tiers >= 3 and detail >= 3:
        sk.ring_tube(glow, f'{name}-eq', (cx, cy, cz), radius * 0.98, 0.16, 0.20,
                     gmat, color=WHITE_GOLD, segs=6)
        sk.ring_tube(field, f'{name}-hmid', (cx, cy, cz), radius * 2.30, 0.30, 0.14,
                     fmat, color=UV_HI, segs=r_segs)
        sk.ring_tube(field, f'{name}-htop2', (cx, cy + height * 0.74, cz), radius * 1.25,
                     0.20, 0.12, fmat, color=AMBER_GOLD, segs=r_segs)


def _razor_spire(hull, glow, field, mats, name, loc, height, radius, detail=3,
                 halo=True, rot_y=0.0):
    """Tall razor-sharp levitating mirror-obsidian monolith needle with vertical light seam."""
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']
    cx, cy, cz = loc
    sk.prism(hull, f'{name}-u', (cx, cy + height * 0.27, cz), radius, radius * 0.06,
             height * 0.54, 6, hmat, color=OBSIDIAN, bevel=0.05 if detail >= 2 else 0.0, rot_y=rot_y)
    sk.prism(hull, f'{name}-d', (cx, cy - height * 0.23, cz), radius * 0.08, radius,
             height * 0.46, 6, hmat, color=OBSID_HI, bevel=0.05 if detail >= 2 else 0.0, rot_y=rot_y)
    sk.prism(glow, f'{name}-sync', (cx, cy, cz), radius * 1.20, radius * 1.20,
             0.55, 6, gmat, color=WHITE_GOLD, rot_y=rot_y)
    if detail >= 2:
        sk.prism(hull, f'{name}-col', (cx, cy + height * 0.15, cz), radius * 1.14, radius * 0.80,
                 0.88, 6, hmat, color=SLATE_SHRD, rot_y=rot_y)
        sk.prism(glow, f'{name}-sub', (cx, cy - height * 0.16, cz), radius * 0.90, radius * 0.90,
                 0.28, 6, gmat, color=CYAN_PLAS, rot_y=rot_y)
        # Razor-thin gleaming vertical rune thread running along outer spine edge
        sk.prism(glow, f'{name}-seam', (cx + math.cos(-rot_y) * radius * 0.65, cy + height * 0.04,
                                        cz + math.sin(-rot_y) * radius * 0.65),
                 0.12, 0.05, height * 0.52, 4, gmat, color=AMBER_GOLD)
    if halo and detail >= 2:
        sk.ring_tube(field, f'{name}-ring', (cx, cy, cz), radius * 2.25, 0.22, 0.12,
                     fmat, color=UV_HI, segs=18 if detail >= 3 else 12)


def _energy_beam(field, name, p0, p1, thickness, mat, color, sides=5):
    return sk.strut(field, name, p0, p1, thickness, mat, color=color, role='emissive', sides=sides)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rfield = buckets['ring_field']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    segs_big = 72 if detail >= 3 else (36 if detail == 2 else 18)
    segs_mid = 48 if detail >= 3 else (24 if detail == 2 else 14)

    # =========================================================================
    # 1. MONUMENTAL VERTICAL TRI-VAULT AXIS (y = -45.5 to +50.5)
    # =========================================================================
    _crystal_vault(hull, glow, field, mats, 'vault-apex', (0.0, 38.0, 0.0),
                   5.8, 14.6, detail=detail, halo_tiers=3)
    _bipyramid(hull, 'apex-zenith', (0.0, 47.5, 0.0), 1.45, 3.2, 2.4, 6, hmat, OBSIDIAN)
    sk.prism(glow, 'apex-spark', (0.0, 50.3, 0.0), 0.58, 0.58, 0.90, 6, gmat, color=WHITE_GOLD)

    # Central Double-Nested Icosahedral / Crystal Sanctuary Core (y = -5.5..+9.5, ctr y = +2.0)
    _icosa_crystal(glow, 'core-inner-icosa', (0.0, 2.0, 0.0), 4.4, gmat, WHITE_GOLD, role='emissive')
    _icosa_crystal(field, 'core-plasma-shell', (0.0, 2.0, 0.0), 6.2, fmat, CYAN_PLAS, role='emissive')
    for ci in range(6):
        th = (math.pi / 3.0) * ci + math.pi / 6.0  # open vista straight along +X!
        cx, cz = math.cos(th) * 8.8, math.sin(th) * 8.8
        _bipyramid(hull, f'core-cage-{ci}', (cx, 2.0, cz), 2.1, 6.6, 6.6, 5, hmat,
                   OBSIDIAN if ci % 2 == 0 else SLATE_SHRD, rot_y=-th)
        sk.prism(glow, f'core-cage-g-{ci}', (cx, 2.0, cz), 2.35, 2.35, 0.42, 5, gmat,
                 color=WHITE_GOLD if ci % 2 == 0 else CYAN_HI, rot_y=-th)
        # Radiant field suspension filament anchoring each core cage shard into the central plasma icosahedron
        _energy_beam(field, f'core-cage-teth-{ci}', (0.0, 2.0, 0.0), (cx, 2.0, cz), 0.28, fmat,
                     CYAN_PLAS if ci % 2 == 0 else AMBER_GOLD)
        sk.prism(field, f'core-cage-pil-{ci}', (cx, 2.0, cz), 0.22, 0.22, 27.5, 6, fmat,
                 color=UV_HI if ci % 2 == 0 else CYAN_PLAS)
    for ti, (tr, rx_d, rz_d, col) in enumerate(((11.5, 24, 14, AMBER_GOLD), (10.6, -26, -16, CYAN_PLAS))):
        obj = sk.ring_tube(field, f'core-tilt-{ti}', (0.0, 2.0, 0.0), tr, 0.45, 0.18,
                           fmat, color=col, segs=segs_mid)
        obj.rotation_euler = (math.radians(rx_d), 0.0, math.radians(rz_d))

    # Deep Nadir Resonance Vault (y = -41..-27, centered at y = -34.0)
    _crystal_vault(hull, glow, field, mats, 'vault-nadir', (0.0, -34.0, 0.0),
                   4.6, 12.0, detail=detail, halo_tiers=2)
    _bipyramid(hull, 'nadir-needle', (0.0, -42.4, 0.0), 1.25, 2.2, 3.2, 6, hmat, OBSID_HI)
    sk.prism(glow, 'nadir-spark', (0.0, -45.2, 0.0), 0.55, 0.55, 0.85, 6, gmat, color=CYAN_HI)

    # Piercing Slender Radiant White-Gold & Electric Cyan Vertical Axis Column (y = -44.5..+50.0)
    sk.prism(glow, 'axis-beam-gold', (0.0, 2.8, 0.0), 0.42, 0.42, 94.0, 8, gmat, color=WHITE_GOLD)
    sk.prism(field, 'axis-beam-cyan', (0.0, 2.8, 0.0), 1.35, 1.35, 92.0, 8, fmat, color=CYAN_PLAS)

    # 5 Staggered Horizontal RIMWARD_FIELD Gossamer Energy Lensing Disc Systems!
    # Sleeker, crisper multi-layered concentric golden/cyan/violet lensing threads (like 07!).
    lensing_tiers = [
        # Tier A: High Apex Lensing Halo (y = +38.0)
        ( 38.0, 12.8, 0.45, 0.14, WHITE_GOLD),
        ( 38.0, 18.0, 0.85, 0.16, CYAN_PLAS),
        ( 37.8, 25.5, 1.10, 0.18, UV_HI),
        ( 37.6, 32.0, 0.52, 0.14, AMBER_GOLD),
        # Tier B: Upper Canopy Lensing System (y = +17.5)
        ( 17.5, 16.5, 0.48, 0.14, AMBER_GOLD),
        ( 17.5, 24.5, 0.95, 0.18, CYAN_PLAS),
        ( 17.4, 34.0, 1.35, 0.20, UV_PLAS),
        ( 17.3, 44.5, 0.58, 0.14, WHITE_GOLD),
        ( 17.2, 55.0, 1.45, 0.20, UV_DEEP),
        ( 17.5, 67.5, 0.90, 0.16, CYAN_PLAS),
        # Tier C: Grand Lower-Equatorial Mandala Lensing Discs (y = -11.0 -> iconic wide web!)
        (-11.0, 14.5, 0.52, 0.16, WHITE_GOLD),
        (-11.0, 22.5, 1.10, 0.18, CYAN_PLAS),
        (-11.1, 32.0, 1.50, 0.22, UV_PLAS),
        (-11.2, 41.5, 0.62, 0.14, AMBER_GOLD),
        (-11.3, 51.5, 1.75, 0.22, UV_DEEP),
        (-11.1, 61.0, 1.25, 0.18, UV_HI),
        (-10.9, 69.5, 0.58, 0.14, WHITE_GOLD),
        (-10.8, 75.5, 1.05, 0.18, CYAN_PLAS),
        # Tier D: Deep Mid-Nadir Lensing Discs (y = -24.5)
        (-24.5, 14.0, 0.55, 0.14, AMBER_GOLD),
        (-24.5, 23.5, 1.05, 0.18, UV_HI),
        (-24.7, 35.5, 1.35, 0.20, UV_PLAS),
        (-24.6, 47.5, 0.95, 0.18, CYAN_PLAS),
        (-24.4, 59.5, 0.72, 0.16, UV_DEEP),
        # Tier E: Deep Nadir Resonance Halo (y = -35.5)
        (-35.5, 11.5, 0.48, 0.14, WHITE_GOLD),
        (-35.5, 19.5, 0.85, 0.16, CYAN_PLAS),
        (-35.5, 29.0, 1.00, 0.18, UV_PLAS),
    ]
    for idx, (ry, rr, rw, rh, col) in enumerate(lensing_tiers):
        if detail == 1 and idx % 2 == 1:
            continue
        sk.ring_tube(field, f'lens-disc-{idx}', (0.0, ry, 0.0), rr, rw, rh,
                     fmat, color=col, segs=segs_big if rr >= 35.0 else segs_mid)

    # =========================================================================
    # 2. TRUE 3D MULTI-TIER PHYLLOTAXIS CONSTELLATION
    #    35 Levitating Vaults & Spires + 6 Monumental Tall Razor-Obsidian Monoliths!
    # =========================================================================
    # --- 6 Hero Monumental Piercing Razor-Obsidian Monoliths (36..42u tall, spanning tiers!) ---
    # Placed strictly outside the +X docking avenue (angles: 56, 114, 168, 204, 252, 306 deg)
    for mi, (mdeg, mrr, mcy, mh) in enumerate((
        ( 56, 52.0,  2.0, 38.0),
        (114, 42.0,  4.0, 42.0),
        (168, 56.0,  1.0, 39.0),
        (204, 44.0, -2.0, 40.0),
        (252, 54.0,  3.0, 38.0),
        (306, 50.0,  1.0, 37.0),
    )):
        th = math.radians(mdeg)
        mx, mz = math.cos(th) * mrr, math.sin(th) * mrr
        _razor_spire(hull, glow, field, mats, f'hero-monolith-{mi}', (mx, mcy, mz),
                     mh, 2.25, detail=detail, halo=(detail >= 2), rot_y=-th)
        sk.prism(field, f'hero-mon-beam-{mi}', (mx, mcy, mz), 0.34, 0.34, mh + 12.0, 6,
                 fmat, color=AMBER_GOLD if mi % 2 == 0 else CYAN_PLAS)

    # --- Tier 1: High Heptagonal Crown (7 nodes, y = +29..+33, r = 26..46) ---
    for i in range(7):
        th = math.radians(26.0 + i * (360.0 / 7.0))
        is_vault = (i % 2 == 0)
        rr = 27.5 if is_vault else 44.5
        cy = 31.0 if is_vault else 29.0
        px, pz = math.cos(th) * rr, math.sin(th) * rr
        if is_vault:
            _crystal_vault(hull, glow, field, mats, f't1-vault-{i}', (px, cy, pz),
                           3.1, 8.6, detail=detail, halo_tiers=2)
        else:
            _razor_spire(hull, glow, field, mats, f't1-spire-{i}', (px, cy, pz),
                         21.5, 1.55, detail=detail, halo=(detail >= 2), rot_y=-th)
        # Continuous vertical light suspension pillar bridging Tier A (y=38) cleanly to Tier B (y=17.2)
        sk.prism(field, f't1-pil-{i}', (px, 27.6, pz), 0.26, 0.26, 21.8, 6, fmat,
                 color=AMBER_GOLD if is_vault else CYAN_PLAS)
        if detail >= 2:
            _energy_beam(field, f't1-arc-{i}', (math.cos(th) * 5.2, 38.0, math.sin(th) * 5.2),
                         (px, cy + 2.0, pz), 0.28, fmat, UV_HI if is_vault else CYAN_PLAS)

    # --- Tier 2: Upper Mid-Mandala Phyllotaxis Ring (10 nodes, y = +14..+18, r = 40..74) ---
    t2_angles_deg = (24, 58, 94, 132, 166, 198, 232, 268, 304, 336)
    for i, deg in enumerate(t2_angles_deg):
        th = math.radians(deg)
        is_vault = (i % 2 == 0)
        rr = 45.0 if is_vault else 69.0
        cy = 15.8 if is_vault else 17.5
        px, pz = math.cos(th) * rr, math.sin(th) * rr
        half_h = 4.8 if is_vault else 11.2
        if _corridor_blocked(px, cy - half_h, cy + half_h, pz, pad=4.0):
            cy = 19.5
        if is_vault:
            _crystal_vault(hull, glow, field, mats, f't2-vault-{i}', (px, cy, pz),
                           3.5, 9.6, detail=detail, halo_tiers=2)
            sk.prism(field, f't2-pil-{i}', (px, cy + 1.5, pz), 0.26, 0.26, 24.0, 6, fmat, color=AMBER_GOLD)
        else:
            _razor_spire(hull, glow, field, mats, f't2-spire-{i}', (px, cy, pz),
                         23.0, 1.75, detail=detail, halo=(detail >= 2), rot_y=-th)
            # Vertical light suspension pillar threading every outer Tier 2 spire cleanly into the lensing tiers
            sk.prism(field, f't2-spil-{i}', (px, cy, pz), 0.26, 0.26, 29.0, 6, fmat, color=CYAN_PLAS)
            if detail >= 2:
                _energy_beam(field, f't2-phase-{i}',
                             (math.cos(th) * 44.0, 17.5, math.sin(th) * 44.0),
                             (px, cy, pz), 0.30, fmat, UV_PLAS)

    # --- Tier 3: Lower Mid-Mandala Phyllotaxis Ring (11 nodes, y = -14..-17, r = 34..74) ---
    t3_angles_deg = (18, 50, 82, 116, 148, 180, 212, 246, 278, 310, 342)
    for i, deg in enumerate(t3_angles_deg):
        th = math.radians(deg)
        is_vault = (i % 2 == 1)
        rr = (42.0 if i % 4 == 1 else 66.0) if is_vault else (54.0 if i % 4 == 0 else 73.0)
        cy = -15.5 if is_vault else -16.8
        px, pz = math.cos(th) * rr, math.sin(th) * rr
        h_span = 8.4 if is_vault else 20.5
        if _corridor_blocked(px, cy - h_span * 0.5, cy + h_span * 0.5, pz, pad=4.0):
            cy = -19.5
        if is_vault:
            _crystal_vault(hull, glow, field, mats, f't3-vault-{i}', (px, cy, pz),
                           3.2, 8.6, detail=detail, halo_tiers=2)
        else:
            _razor_spire(hull, glow, field, mats, f't3-spire-{i}', (px, cy, pz),
                         20.5, 1.65, detail=detail, halo=(detail >= 2), rot_y=-th)
        # Vertical light suspension pillar spanning cleanly from Tier C (y=-10.8) down to Tier D (y=-25.5)
        sk.prism(field, f't3-pil-{i}', (px, -18.2, pz), 0.26, 0.26, 17.5, 6, fmat,
                 color=CYAN_PLAS if is_vault else UV_HI)

    # --- Tier 4: Deep Nadir Constellation (7 nodes, y = -30..-34, r = 24..54) ---
    for i in range(7):
        th = math.radians(52.0 + i * (360.0 / 7.0))
        is_vault = (i % 2 == 0)
        rr = 26.0 if is_vault else 48.0
        cy = -31.5 if is_vault else -32.5
        px, pz = math.cos(th) * rr, math.sin(th) * rr
        if is_vault:
            _crystal_vault(hull, glow, field, mats, f't4-vault-{i}', (px, cy, pz),
                           2.6, 7.2, detail=detail, halo_tiers=1)
        else:
            _razor_spire(hull, glow, field, mats, f't4-spire-{i}', (px, cy, pz),
                         17.5, 1.40, detail=detail, halo=False, rot_y=-th)
        # Vertical light suspension pillar connecting Tier D (y=-24.5) down through Tier E (y=-36.0)
        sk.prism(field, f't4-pil-{i}', (px, -31.0, pz), 0.24, 0.24, 19.0, 6, fmat,
                 color=AMBER_GOLD if is_vault else CYAN_PLAS)
        if detail >= 2:
            _energy_beam(field, f't4-arc-{i}', (math.cos(th) * 4.5, -34.0, math.sin(th) * 4.5),
                         (px, cy, pz), 0.28, fmat, AMBER_GOLD if is_vault else UV_PLAS)

    # Subtle Gossamer Diagonal Inter-Tier Phase Arcs uniting the 3D Mandala (strictly outside +X corridor!)
    if detail >= 2:
        for ai, deg in enumerate((72, 128, 180, 232, 288)):
            th = math.radians(deg)
            c, s = math.cos(th), math.sin(th)
            _energy_beam(field, f'mandala-diag-u-{ai}',
                         (c * 28.0, 17.5, s * 28.0), (c * 58.0, -11.0, s * 58.0),
                         0.32, fmat, UV_HI if ai % 2 == 0 else CYAN_PLAS)
            _energy_beam(field, f'mandala-diag-d-{ai}',
                         (c * 54.0, -11.0, s * 54.0), (c * 24.0, -34.0, s * 24.0),
                         0.28, fmat, AMBER_GOLD if ai % 2 == 0 else UV_PLAS)

    # =========================================================================
    # 3. OPEN RESONANT +X LIGHT-AVENUE (ZERO WALLS, ZERO OVERHEAD BARS!)
    #    Hollow circular golden/cyan Sanctuary Lensing Ring at x = 31.2 looking
    #    STRAIGHT through to the central icosahedron & vertical white-gold axis!
    # =========================================================================
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        _razor_spire(hull, glow, field, mats, f'thresh-ob-{s_tag}',
                     (30.8, 3.0, side * 13.4), 34.0, 2.0, detail=detail, halo=False)
        sk.prism(field, f'thresh-beam-{s_tag}', (30.8, 4.0, side * 13.4), 0.36, 0.36, 42.0, 6,
                 fmat, color=AMBER_GOLD)
    # HOLLOW Open Circular Sanctuary Lensing Gate Rings at x = 31.2 (strictly < 33.0!)
    # Projected directly by radial energy filaments from thresh-ob-n/s so the portal sits inside the field web!
    _vertical_portal_ring(field, 'portal-ring-uv', (31.0, 1.5, 0.0), 8.2, 0.65, 0.24,
                          fmat, UV_HI, segs=32 if detail >= 2 else 16)
    _vertical_portal_ring(field, 'portal-ring-cyan', (31.15, 1.5, 0.0), 6.8, 0.42, 0.20,
                          fmat, CYAN_PLAS, segs=28 if detail >= 2 else 14)
    _vertical_portal_ring(glow, 'portal-ring-gold', (31.25, 1.5, 0.0), 6.2, 0.28, 0.18,
                          gmat, WHITE_GOLD, segs=24 if detail >= 2 else 12)
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        _energy_beam(field, f'portal-proj-mid-{s_tag}', (30.8, 1.5, side * 13.4), (31.1, 1.5, side * 6.0),
                     0.30, fmat, CYAN_PLAS)
        _energy_beam(field, f'portal-proj-hi-{s_tag}', (30.8, 11.5, side * 13.4), (31.1, 7.2, side * 5.2),
                     0.26, fmat, AMBER_GOLD)
        _energy_beam(field, f'portal-proj-lo-{s_tag}', (30.8, -8.5, side * 13.4), (31.1, -4.2, side * 5.2),
                     0.26, fmat, UV_HI)

    # 4 Pairs of Distant Flanking Hovering Obsidian Gate Obelisks & Glowing Crystal Monoliths
    # Every flanking spire & guard obelisk is visibly threaded by vertical light shafts & cross-filaments!
    ave_specs = [
        (39.0, 14.2, 24.5, True),
        (50.5, 16.5, 21.0, False),
        (62.0, 15.2, 18.0, True),
        (73.5, 17.8, 15.0, False),
    ]
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        for pi, (px, pz_mag, ph, is_ob) in enumerate(ave_specs):
            pz = side * pz_mag
            if is_ob:
                _razor_spire(hull, glow, field, mats, f'ave-ob-{s_tag}-{pi}',
                             (px, 2.5, pz), ph, 1.75 - pi * 0.12, detail=detail, halo=False)
                sk.prism(field, f'ave-ob-beam-{s_tag}-{pi}', (px, 2.5, pz), 0.28, 0.28, ph + 8.0, 6,
                         fmat, color=CYAN_PLAS if pi == 0 else AMBER_GOLD)
            else:
                _crystal_vault(hull, glow, field, mats, f'ave-vlt-{s_tag}-{pi}',
                               (px, 1.8, pz), 2.4, 7.8, detail=detail, halo_tiers=1)
                sk.prism(field, f'ave-vlt-beam-{s_tag}-{pi}', (px, 1.8, pz), 0.24, 0.24, 18.0, 6,
                         fmat, color=UV_HI)
                if detail >= 2:
                    gx, gz = px + 1.5, side * (pz_mag + 4.8)
                    _razor_spire(hull, glow, field, mats, f'ave-grd-{s_tag}-{pi}',
                                 (gx, 1.5, gz), ph * 0.9, 1.15,
                                 detail=min(detail, 2), halo=False)
                    sk.prism(field, f'ave-grd-beam-{s_tag}-{pi}', (gx, 1.5, gz), 0.22, 0.22, ph + 4.0, 6,
                             fmat, color=CYAN_PLAS)
                    _energy_beam(field, f'ave-grd-tie-{s_tag}-{pi}', (px, 1.8, pz), (gx, 1.5, gz),
                                 0.26, fmat, UV_HI)
            # Horizontal cross-filaments tying each flanking obelisk/vault straight into the avenue energy ribbons
            _energy_beam(field, f'ave-tie-hi-{s_tag}-{pi}', (px, 6.2, side * 13.2), (px, 6.2, pz),
                         0.26, fmat, UV_HI)
            _energy_beam(field, f'ave-tie-lo-{s_tag}-{pi}', (px, -3.4, side * 13.2), (px, -3.4, pz),
                         0.26, fmat, CYAN_PLAS)
        # Continuous flanking avenue energy ribbons anchored from thresh-beam (x=30.8) out to ave-vlt-3 (x=74.0)
        sk.box(field, f'ave-fribbon-hi-{s_tag}', (52.4, 6.2, side * 13.2),
               (43.6, 0.44, 0.20), fmat, color=UV_HI)
        sk.box(field, f'ave-fribbon-lo-{s_tag}', (52.4, -3.4, side * 13.2),
               (43.6, 0.44, 0.20), fmat, color=CYAN_PLAS)

    # Suspended Diamond-Faceted Obsidian & White-Gold Resonant Landing Cradle at (45.6, -5.05, 0.0)!
    sk.prism(hull, 'pad-dais-top', (45.6, -5.42, 0.0), 8.2, 7.6, 0.72, 6, hmat,
             color=OBSIDIAN, bevel=0.14 if detail >= 2 else 0.0)
    sk.prism(hull, 'pad-dais-mid', (45.6, -6.40, 0.0), 5.6, 8.0, 1.25, 6, hmat,
             color=OBSID_HI, bevel=0.12 if detail >= 2 else 0.0)
    sk.prism(hull, 'pad-dais-keel', (45.6, -7.80, 0.0), 0.45, 5.2, 1.65, 6, hmat, color=SLATE_SHRD)
    # 6 Floating Obsidian Corner Resonance Anchors orbiting right around the dais rim (y <= -5.02!)
    if detail >= 2:
        for ki in range(6):
            th_k = (math.pi / 3.0) * ki
            kx, kz = 45.6 + math.cos(th_k) * 9.4, math.sin(th_k) * 9.4
            _bipyramid(hull, f'pad-corner-{ki}', (kx, -6.2, kz), 0.95, 1.10, 1.85, 5, hmat, SLATE_SHRD)
            sk.prism(glow, f'pad-corng-{ki}', (kx, -5.25, kz), 0.48, 0.48, 0.24, 5, gmat,
                     color=WHITE_GOLD if ki % 2 == 0 else CYAN_HI)
            _energy_beam(field, f'pad-ctie-{ki}', (45.6, -6.6, 0.0), (kx, -6.2, kz),
                         0.24, fmat, UV_HI)
    sk.ring_tube(glow, 'pad-glyph-gold', (45.6, -5.04, 0.0), 6.2, 0.42, 0.14, gmat, color=WHITE_GOLD, segs=6)
    sk.ring_tube(glow, 'pad-glyph-cyan', (45.6, -5.04, 0.0), 3.6, 0.34, 0.14, gmat, color=CYAN_HI, segs=6)
    sk.ring_tube(field, 'pad-glyph-uv', (45.6, -5.12, 0.0), 9.1, 1.05, 0.16, fmat,
                 color=UV_HI, segs=24 if detail >= 2 else 12)
    sk.ring_tube(field, 'pad-lev-ring', (45.6, -8.2, 0.0), 6.6, 0.72, 0.18, fmat,
                 color=CYAN_PLAS, segs=24 if detail >= 2 else 12)
    # Underside resonant field spine & lateral suspension filaments holding the landing cradle & markers (strictly y <= -5.2!)
    _energy_beam(field, 'pad-spine-beam', (30.8, -8.2, 0.0), (73.5, -6.2, 0.0), 0.30, fmat, CYAN_PLAS)
    for side in (-1.0, 1.0):
        s_tag = 'n' if side > 0 else 's'
        _energy_beam(field, f'pad-susp-a-{s_tag}', (45.6, -8.2, side * 6.4), (39.0, -3.4, side * 13.2),
                     0.26, fmat, UV_HI)
        _energy_beam(field, f'pad-susp-b-{s_tag}', (45.6, -8.2, side * 6.4), (50.5, -3.4, side * 13.2),
                     0.26, fmat, CYAN_PLAS)
    for ci, cx in enumerate((56.2, 61.8, 67.4, 73.0)):
        _bipyramid(hull, f'pad-mark-h-{ci}', (cx, -6.15, 0.0), 2.1 - ci * 0.18, 0.85, 1.55,
                   6, hmat, OBSIDIAN if ci % 2 == 0 else SLATE_SHRD)
        sk.prism(glow, f'pad-mark-g-{ci}', (cx, -5.30, 0.0), 1.15, 1.15, 0.22, 6, gmat,
                 color=WHITE_GOLD if ci % 2 == 0 else CYAN_HI)
        if detail >= 2:
            sk.ring_tube(field, f'pad-mark-f-{ci}', (cx, -6.0, 0.0), 3.2, 0.22, 0.12,
                         fmat, color=UV_PLAS, segs=16)

    # =========================================================================
    # 4. COUNTER-PRECESSING UPPER & LOWER HARMONIC PRISM ORBITS
    #    (RIMWARD_RING_GROUP at ring_y = 0.0; ALL parts strictly at |y| >= 19.0!)
    # =========================================================================
    ring_y = 0.0
    sk.ring_tube(rfield, 'rot-up-arc-uv', (0.0, 24.5, 0.0), 54.0, 1.35, 0.22,
                 fmat, color=UV_PLAS, segs=segs_big)
    sk.ring_tube(rfield, 'rot-up-arc-gold', (0.0, 31.0, 0.0), 36.0, 0.78, 0.18,
                 fmat, color=AMBER_GOLD, segs=segs_mid)
    for i in range(10):
        if detail == 1 and i % 2 == 1:
            continue
        th = (2.0 * math.pi) * (i / 10.0)
        rr = 54.0 if i % 2 == 0 else 36.0
        py = 24.5 if i % 2 == 0 else 31.0
        px, pz = math.cos(th) * rr, math.sin(th) * rr
        _bipyramid(rhull, f'rot-up-shard-{i}', (px, py, pz), 1.9, 4.2, 4.2, 6, hmat,
                   OBSIDIAN if i % 2 == 0 else SLATE_SHRD,
                   rot_euler=(math.radians(18 if i % 2 == 0 else -18), 0.0, -th))
        sk.prism(rglow, f'rot-up-needle-{i}', (px, py, pz), 0.30, 0.30, 9.2, 6, gmat,
                 color=WHITE_GOLD if i % 2 == 0 else CYAN_HI)
        if detail >= 2:
            sk.ring_tube(rfield, f'rot-up-halo-{i}', (px, py, pz), 3.8, 0.22, 0.12,
                         fmat, color=AMBER_GOLD if i % 2 == 0 else CYAN_PLAS, segs=16)

    sk.ring_tube(rfield, 'rot-dn-arc-cyan', (0.0, -24.5, 0.0), 56.0, 1.45, 0.22,
                 fmat, color=CYAN_PLAS, segs=segs_big)
    sk.ring_tube(rfield, 'rot-dn-arc-uv', (0.0, -31.5, 0.0), 38.0, 0.85, 0.18,
                 fmat, color=UV_HI, segs=segs_mid)
    for i in range(10):
        if detail == 1 and i % 2 == 1:
            continue
        th = (2.0 * math.pi) * (i / 10.0) + math.pi / 10.0
        rr = 56.0 if i % 2 == 0 else 38.0
        py = -24.5 if i % 2 == 0 else -31.5
        px, pz = math.cos(th) * rr, math.sin(th) * rr
        _bipyramid(rhull, f'rot-dn-shard-{i}', (px, py, pz), 2.0, 4.4, 4.4, 6, hmat,
                   OBSID_HI if i % 2 == 0 else OBSIDIAN,
                   rot_euler=(math.radians(-16 if i % 2 == 0 else 16), 0.0, -th))
        sk.prism(rglow, f'rot-dn-needle-{i}', (px, py, pz), 0.30, 0.30, 9.2, 6, gmat,
                 color=CYAN_HI if i % 2 == 0 else WHITE_GOLD)
        if detail >= 2:
            sk.ring_tube(rfield, f'rot-dn-halo-{i}', (px, py, pz), 4.0, 0.24, 0.12,
                         fmat, color=UV_HI if i % 2 == 0 else AMBER_GOLD, segs=16)

    return {'ring_y': ring_y, 'beacon_y': 51.0, 'mega': True}
