"""The Unknowables orbital station — Coherent Energy-Field Exchange Locus.

Visual charter: docs/FactionExamples/07-unknowables-station.png
Aesthetic harmony: Pass C #424 Unknowables HDR energy-field geometry + ship_skins/unknowables.py
  - Mirror-gloss obsidian anchors: #181626 / #221E36
  - Gleaming white-gold facets:    #FFF2BE / #F5CA78
  - Electric cyan plasma loops:    #6CE4FC / #9CF4FF
  - Deep ultraviolet lensing arcs: #7658E0 / #9874F8

Architectural composition (ZERO mechanical hull — pure levitating crystalline
vaults, obsidian anchor obelisks, and concentric HDR additive plasma rings,
strictly inside |x|,|z| <= 31.5, y in [-25, 31.5]):
  1. Colossal Central Levitating Hexagonal Energy-Cell Vault (y = +12.5)
     paired with a lower Core Resonance Vault (y = 0.0) and Nadir Focus
     Cell (y = -14.5), linked by a piercing vertical white-gold energy pillar.
  2. 6 Terraced Orbiting Hexagonal Energy-Cell Vaults (r = 14.2 & r = 21.8)
     each suspended inside its own luminous plasma halo & vertical filament.
  3. 6 Slender Mirror-Gloss Obsidian Anchor Obelisks hovering vertically
     around the exchange locus (sparse dark physical matter framing the field).
  4. Concentric multi-layered Toroidal Magnetic Field Rings & Gravitational
     Lensing Halos (RIMWARD_FIELD additive glow) sweeping smoothly out to r = 28.
  5. Rotating subassembly (RIMWARD_RING_GROUP at y = 0.0): counter-inclined
     Nested Magnetic Lensing Loops & 6 Levitating Obsidian-Gold Sync Pearls
     revolving serenely through the locus.
"""
import math
import station_kit as sk

OBSIDIAN   = '#181626'
OBSID_HI   = '#28243E'
WHITE_GOLD = '#FFF2BE'
AMBER_GOLD = '#F4C672'
CYAN_PLAS  = '#6EE6FF'
UV_PLAS    = '#7E5EE8'
UV_DEEP    = '#563CB8'


def _energy_vault(hull, glow, field, mats, name, loc, radius, height, detail=3):
    """Levitating crystalline hexagonal energy-cell vault with white-gold caps."""
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']
    cx, cy, cz = loc
    # Dark mirror-obsidian faceted core frame
    sk.prism(hull, f'{name}-core', (cx, cy, cz), radius * 0.86, radius * 0.86, height * 0.72,
             6, hmat, color=OBSIDIAN, bevel=0.14)
    # Gleaming white-gold top & bottom crystalline pyramid caps
    sk.prism(hull, f'{name}-top', (cx, cy + height * 0.50, cz), radius * 0.84, radius * 0.08,
             height * 0.28, 6, hmat, color=WHITE_GOLD)
    sk.prism(hull, f'{name}-bot', (cx, cy - height * 0.50, cz), radius * 0.08, radius * 0.84,
             height * 0.28, 6, hmat, color=WHITE_GOLD)
    # Glowing crystalline energy ribs along the 6 hex edges
    for i in range(6):
        th = (math.pi / 3.0) * i
        rx, rz = cx + math.cos(th) * (radius * 0.90), cz + math.sin(th) * (radius * 0.90)
        sk.prism(glow, f'{name}-rib{i}', (rx, cy, rz), radius * 0.14, radius * 0.14,
                 height * 0.74, 6, gmat, color=WHITE_GOLD if i % 2 == 0 else CYAN_PLAS)
    # Additive plasma aura shell & horizontal containment ring around vault
    sk.prism(field, f'{name}-aura', (cx, cy, cz), radius * 1.18, radius * 1.18,
             height * 0.64, 6, fmat, color=UV_PLAS)
    sk.ring_tube(field, f'{name}-halo', (cx, cy - height * 0.56, cz), radius * 1.75,
                 0.28, 0.14, fmat, color=AMBER_GOLD, segs=24 if detail >= 2 else 12)


def _obsidian_anchor(hull, glow, mats, name, loc, height, radius):
    """Slender floating mirror-obsidian dark anchor obelisk with white-gold sync nodes."""
    hmat, gmat = mats['hull'], mats['emissive']
    cx, cy, cz = loc
    sk.prism(hull, f'{name}-u', (cx, cy + height * 0.25, cz), radius, radius * 0.10,
             height * 0.50, 6, hmat, color=OBSIDIAN, bevel=0.06)
    sk.prism(hull, f'{name}-d', (cx, cy - height * 0.25, cz), radius * 0.12, radius,
             height * 0.50, 6, hmat, color=OBSID_HI, bevel=0.06)
    sk.prism(glow, f'{name}-node', (cx, cy, cz), radius * 1.18, radius * 1.18,
             0.55, 6, gmat, color=WHITE_GOLD)


def build(buckets, mats, detail=3):
    hull = buckets['hull']
    glow = buckets['emissive']
    field = buckets['field']
    rhull = buckets['ring_hull']
    rglow = buckets['ring_emissive']
    rfield = buckets['ring_field']
    hmat, gmat, fmat = mats['hull'], mats['emissive'], mats['field']

    segs = 44 if detail >= 3 else (28 if detail >= 2 else 16)

    # =========================================================================
    # 1. CENTRAL LEVITATING ENERGY-CELL VAULTS & VERTICAL WHITE-GOLD PILLAR
    # =========================================================================
    # Upper Hero Crystalline Vault (iconic bright upper hex crystal in concept art!)
    _energy_vault(hull, glow, field, mats, 'vault-apex', (0.0, 12.6, 0.0), 3.4, 7.6, detail=detail)
    # Central Heart Vault at origin
    _energy_vault(hull, glow, field, mats, 'vault-core', (0.0, 0.0, 0.0), 2.2, 5.2, detail=detail)
    # Lower Nadir Resonance Cell
    _energy_vault(hull, glow, field, mats, 'vault-nadir', (0.0, -14.2, 0.0), 1.9, 4.4, detail=detail)

    # Piercing vertical white-gold central energy beam uniting all 3 vaults (y = -21..30.6)
    sk.prism(glow, 'axis-beam-core', (0.0, 4.5, 0.0), 0.28, 0.28, 49.0, 8, gmat, color=WHITE_GOLD)
    sk.prism(field, 'axis-beam-halo', (0.0, 4.5, 0.0), 0.95, 0.95, 48.0, 8, fmat, color=CYAN_PLAS)
    # Upper crown obsidian jewel tip at y = 30.2 (beacon at 31.0)
    sk.prism(hull, 'apex-needle', (0.0, 26.8, 0.0), 0.72, 0.12, 7.4, 6, hmat, color=OBSIDIAN)
    sk.prism(glow, 'apex-spark', (0.0, 29.8, 0.0), 0.48, 0.48, 0.75, 6, gmat, color=WHITE_GOLD)

    # =========================================================================
    # 2. 6 ORBITING HEXAGONAL ENERGY-CELL VAULTS + 6 OBSIDIAN ANCHOR OBELISKS
    # =========================================================================
    for i in range(6):
        th = (math.pi / 3.0) * i
        cx, cz = math.cos(th), math.sin(th)
        # Alternating mid-height & lower-ring levitating vaults
        vr = 14.8 if i % 2 == 0 else 21.8
        vy = 5.4 if i % 2 == 0 else -1.8
        _energy_vault(hull, glow, field, mats, f'orbit-vault-{i}',
                      (cx * vr, vy, cz * vr), 1.85 if i % 2 == 0 else 1.45,
                      4.6 if i % 2 == 0 else 3.6, detail=detail)
        # Vertical energy tether beam dropping from each vault to the main plasma plane
        sk.prism(field, f'tether-{i}', (cx * vr, (vy - 6.8) * 0.5, cz * vr),
                 0.26, 0.26, abs(vy + 6.8) + 2.0, 6, fmat, color=AMBER_GOLD if i % 2 == 0 else CYAN_PLAS)

        # Slender dark obsidian anchor obelisk hovering between vaults
        th_a = th + (math.pi / 6.0)
        ax, az = math.cos(th_a) * 18.2, math.sin(th_a) * 18.2
        _obsidian_anchor(hull, glow, mats, f'anchor-{i}',
                         (ax, 3.6 if i % 2 == 0 else -4.2, az), 16.5, 1.05)

    # =========================================================================
    # 3. CONCENTRIC TOROIDAL MAGNETIC FIELD RINGS & GRAVITATIONAL LENSING HALOS
    # =========================================================================
    field_rings = [
        # (y, radius, radial_w, height_h, color)
        (-7.2, 27.6, 1.80, 0.22, UV_DEEP),
        (-7.0, 23.4, 2.20, 0.26, UV_PLAS),
        (-6.8, 18.6, 1.65, 0.24, CYAN_PLAS),
        (-6.8, 14.2, 0.90, 0.22, AMBER_GOLD),
        (-6.6,  9.2, 1.35, 0.20, CYAN_PLAS),
        (-13.8, 11.4, 0.75, 0.18, AMBER_GOLD),
        (-14.2, 16.8, 1.15, 0.16, UV_PLAS),
        (  5.2, 14.8, 0.55, 0.16, AMBER_GOLD),
        (  5.4, 20.6, 0.90, 0.16, UV_PLAS),
        ( 12.6,  9.8, 0.65, 0.16, WHITE_GOLD),
        ( 12.6, 15.2, 0.85, 0.16, UV_PLAS),
        ( 19.6,  8.4, 0.55, 0.16, AMBER_GOLD),
    ]
    for idx, (ry, rr, rw, rh, col) in enumerate(field_rings):
        sk.ring_tube(field, f'field-ring-{idx}', (0.0, ry, 0.0), rr, rw, rh,
                     fmat, color=col, segs=segs)

    # =========================================================================
    # 4. ROTATING INCLINED MAGNETIC LENSING LOOPS & SYNC CELLS (RIMWARD_RING_GROUP)
    # =========================================================================
    ring_y = 0.0
    # Two grand inclined intersecting plasma lensing rings rotating around Y
    for idx, (rr, rx_deg, rz_deg, col) in enumerate((
        (24.5, 22,  14, CYAN_PLAS),
        (22.0, -26, 18, UV_PLAS),
        (16.2, 34, -20, AMBER_GOLD),
    )):
        obj = sk.ring_tube(rfield, f'lens-loop-{idx}', (0.0, 0.0, 0.0), rr, 0.65, 0.22,
                           fmat, color=col, segs=segs)
        obj.rotation_euler = (math.radians(rx_deg), 0.0, math.radians(rz_deg))

    # 6 rotating obsidian-and-white-gold sync pearls orbiting along the equatorial plane
    for i in range(6):
        th = (math.pi / 3.0) * i
        px, pz = math.cos(th) * 11.8, math.sin(th) * 11.8
        sk.dome(rhull, f'sync-u-{i}', (px, 0.0, pz), 0.95, 1.25, hmat, color=OBSIDIAN, u_segs=10, v_rings=4)
        sk.dome(rhull, f'sync-d-{i}', (px, 0.0, pz), 0.95, -1.25, hmat, color=OBSID_HI, u_segs=10, v_rings=4)
        sk.prism(rglow, f'sync-g-{i}', (px, 0.0, pz), 1.15, 1.15, 0.35, 8, gmat, color=WHITE_GOLD)

    return {'ring_y': ring_y, 'beacon_y': 31.0}
