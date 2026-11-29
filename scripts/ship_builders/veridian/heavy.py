"""Veridian Combine Heavy — CLAIM-ENFORCEMENT SHIP (Pass C hero resculpt).

Bible §4.1 Heavy: A compact armored core with recessed weapons, redundant
sensor facets, and protected sample vaults. The prow should look like a
legal boundary made physical: blunt, exact, and difficult to push aside.

Pass C design matching veridian/frigate and 01-veridian-combine-ship.png:
  - Deep, authoritative 10-station chamfered armored hull (~17.5 u long,
    ht/len ~0.32), shedding the paper-flat 0.11 wafer for a bunker-solid
    corporate enforcement gunship
  - Blunt legal-boundary prow: massive squared-off beveled pale-sage armor
    brow over a reinforced dark-graphite chin bumper framing a wide recessed
    3-bay mullioned emerald panoramic gallery + redundant angled port and
    starboard bow sensor facet arrays
  - Compact armored core with circumferential machined bulkhead collars,
    stepped 2-tier enforcement command citadel, recessed emerald bridge slits,
    and twin telemetry masts
  - Recessed weapons: heavy armored port & starboard shoulder weapon sponsons
    with dark recessed gun shrouds housing twin precision rail barrels each,
    plus a dorsal Veridian precision twin-rail turret
  - Protected sample vaults: twin heavy cantilevered ventral-flank armored
    sample vaults tucked beneath the shoulder sponsons with clamping bands
    and recessed emerald bay windows
  - Swept armored cradle/sensor fins (§G2) + flat upper-aft thermal radiators
    (§G3) + twin-banked 4-nozzle heavy hollow emerald stern ion drives

All parts overlap their host by >= 0.16 u and keep thickness >= 0.12 u so
probe-ship-islands sees ONE 26-connected body at every LOD.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


_CYL_Z = (math.pi * 0.5, 0.0, 0.0)
_CYL_Y = (0.0, 0.0, 0.0)


def _glow(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _heavy_stations():
    """Ten-station compact deep armored core loft (nose -8.35, stern +8.20)."""
    return [
        sf.edge_section(-8.35, 2.05, 1.18,  0.18, k=0.20),  # blunt legal-boundary prow
        sf.edge_section(-7.15, 2.42, 1.38,  0.22, k=0.22),  # forward sensor facet shoulder
        sf.fair(        -5.40, 2.58, 1.48,  0.24, k=0.22),  # forward armor bulkhead
        sf.fair(        -3.25, 2.66, 1.54,  0.24, k=0.22),  # bow/mid collar
        sf.fair(        -0.80, 2.56, 1.52,  0.22, k=0.22),  # compact armored core waist
        sf.fair(         1.60, 2.62, 1.54,  0.22, k=0.22),  # citadel core
        sf.fair(         3.80, 2.48, 1.48,  0.18, k=0.24),  # mid/stern collar
        sf.fair(         5.60, 2.28, 1.36,  0.14, k=0.24),  # aft engineering
        sf.fair(         7.10, 2.04, 1.24,  0.10, k=0.26),  # stern drive shoulder
        sf.fair(         8.20, 1.82, 1.10,  0.08, k=0.26),  # stern transom
    ]


def _add_collar(parts, name, stations, z, depth, proud, hull_mat, detail):
    """Heavy machined corporate bulkhead frame wrapping top and flanks."""
    hw_s, hh_s, yo_s, _ch = sf.section(stations, z)
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1

    kit.box(parts, name + '.cap', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.28, z),
            (hw_s * 1.68, proud * 1.1 + 0.22, depth),
            hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.rib.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.26), yo_s + 0.02, z),
                (proud * 1.1 + 0.24, hh_s * 1.58, depth),
                hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.trench', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.56),
                (hw_s * 2.06, hh_s * 1.86, max(depth * 0.30, 0.14)), hull_mat)


def _add_recessed_weapon_sponson(parts, glow, name, side, hull_mat, glow_mat, detail):
    """Armored shoulder sponson with recessed twin precision rail cannons."""
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1
    sx = side * 2.92

    # Heavy pale-sage armored sponson shell anchored deeply into core flank
    kit.box(parts, name + '.shell', kit.ROLE_ARMOUR,
            (sx, 0.32, -1.55),
            (1.38, 1.48, 6.20), hull_mat, bevel=bev, segments=segs)
    # Dark graphite upper/lower reinforcement strakes
    kit.box(parts, name + '.cheek.lo', kit.ROLE_HULL,
            (sx - side * 0.08, -0.44, -1.45),
            (1.24, 0.44, 5.75), hull_mat, bevel=0.05, segments=segs)
    # Recessed forward gun shroud bay
    kit.box(parts, name + '.recess', kit.ROLE_RECESS,
            (sx + side * 0.04, 0.28, -4.55),
            (0.92, 0.88, 0.68), hull_mat, bevel=0.03)
    if detail >= 1:
        b_len = 2.05
        b_verts = 12 if detail >= 3 else 8
        for by, btag in ((0.50, 'hi'), (0.06, 'lo')):
            kit.cyl(parts, f'{name}.barrel.{btag}', kit.ROLE_HULL,
                    (sx + side * 0.06, by, -4.50 - b_len * 0.42),
                    0.095, b_len, hull_mat, rotation=_CYL_Z, vertices=b_verts)
            if detail >= 2:
                kit.box(parts, f'{name}.rail.{btag}', kit.ROLE_TRIM,
                        (sx + side * 0.06, by + 0.10, -4.95),
                        (0.14, 0.10, 1.05), hull_mat)
    if detail >= 2:
        # Outboard armored inspection plate + emerald targeter optic
        kit.box(parts, name + '.accent', kit.ROLE_ACCENT,
                (sx + side * 0.64, 0.32, -1.55),
                (0.14, 0.20, 4.60), hull_mat)
        opt = kit.box(glow, name + '.optic', kit.ROLE_RECESS,
                      (sx + side * 0.10, 0.82, -4.58),
                      (0.32, 0.14, 0.14), glow_mat)
        _glow(opt)


def _add_protected_vault(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Heavy protected ventral-flank sample vault tucked under shoulder armor."""
    x, y, z = loc
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1
    side = -1.0 if x < 0 else 1.0

    # Deep structural pylon anchoring vault to main keel/belly
    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (x - side * 0.20, y + 0.65, z),
            (1.32, 0.92, 3.30), hull_mat, bevel=0.05)
    # Main pale-sage armored sample vault casing
    kit.box(parts, name + '.vault', kit.ROLE_ARMOUR,
            (x, y, z),
            (1.64, 1.38, 3.85), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Heavy external graphite armor clamping ribs
        for bi, dz in enumerate((-1.15, 0.0, 1.15)):
            kit.box(parts, f'{name}.band.{bi}', kit.ROLE_HULL,
                    (x, y, z + dz),
                    (1.80, 1.52, 0.24), hull_mat, bevel=0.03)
        # Recessed emerald sample containment indicator bay
        kit.box(parts, name + '.recess', kit.ROLE_RECESS,
                (x + side * 0.78, y - 0.02, z),
                (0.20, 0.62, 1.55), hull_mat)
        gl = kit.box(glow, name + '.glow', kit.ROLE_RECESS,
                     (x + side * 0.82, y - 0.02, z),
                     (0.12, 0.34, 1.05), glow_mat)
        _glow(gl)


def _add_dorsal_turret(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Corporate precision twin-rail enforcement turret aimed forward (-Z)."""
    x, y, z = loc
    segs = 2 if detail >= 3 else 1
    kit.box(parts, name + '.plinth', kit.ROLE_HULL,
            (x, y + 0.10, z), (1.36, 0.36, 1.64), hull_mat, bevel=0.05)
    kit.cyl(parts, name + '.ring', kit.ROLE_TRIM,
            (x, y + 0.28, z), 0.62, 0.18, hull_mat, rotation=_CYL_Y,
            vertices=16 if detail >= 3 else 10)
    hy = y + 0.52
    kit.box(parts, name + '.head', kit.ROLE_ARMOUR,
            (x, hy, z + 0.08), (1.06, 0.42, 1.48), hull_mat, bevel=0.06, segments=segs)
    kit.box(parts, name + '.cap', kit.ROLE_ACCENT,
            (x, hy + 0.20, z + 0.14), (0.76, 0.12, 0.88), hull_mat, bevel=0.02)
    if detail >= 1:
        kit.box(parts, name + '.mantlet', kit.ROLE_RECESS,
                (x, hy + 0.02, z - 0.68), (0.68, 0.28, 0.32), hull_mat, bevel=0.03)
        b_len = 1.95
        b_verts = 12 if detail >= 3 else 8
        for bx_s, tag in ((-0.18, 'L'), (0.18, 'R')):
            kit.cyl(parts, f'{name}.barrel.{tag}', kit.ROLE_HULL,
                    (x + bx_s, hy + 0.04, z - 0.72 - b_len * 0.44),
                    0.072, b_len, hull_mat, rotation=_CYL_Z, vertices=b_verts)
            if detail >= 2:
                kit.box(parts, f'{name}.rail.{tag}', kit.ROLE_TRIM,
                        (x + bx_s, hy + 0.11, z - 1.00),
                        (0.12, 0.10, 0.96), hull_mat)
    if detail >= 2:
        opt = kit.box(glow, name + '.optic', kit.ROLE_RECESS,
                      (x, hy + 0.20, z - 0.50), (0.30, 0.10, 0.12), glow_mat)
        _glow(opt)


def _add_cradle_fin(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Heavy swept corporate stabilizer/cradle fin (§G2 outline-breaker)."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.065 if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1

    # Deep root housing anchored cleanly into mid-aft flank
    kit.box(parts, name + '.root', kit.ROLE_HULL,
            (side * (hw_s + 0.22), yo_s - 0.24, z_center),
            (1.05, 0.98, 3.10), hull_mat, bevel=bev, segments=segs)
    # Armored blade reaching x ≈ ±4.55 (spanX ≈ 9.1 u)
    fin_w = 1.65
    x_fin = side * (hw_s + 0.44 + fin_w * 0.5)
    kit.box(parts, name + '.blade', kit.ROLE_ARMOUR,
            (x_fin, yo_s - 0.28, z_center + 0.28),
            (fin_w, 0.34, 2.35), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        for dy, dtag in ((0.24, 'hi'), (-0.24, 'lo')):
            kit.box(parts, f'{name}.spar.{dtag}', kit.ROLE_HULL,
                    (side * (hw_s + 0.72), yo_s - 0.28 + dy, z_center + 0.22),
                    (1.12, 0.18, 1.56), hull_mat, bevel=0.03)
    # Armored outboard sensor/cradle tip pod
    x_tip = side * (hw_s + 0.44 + fin_w - 0.06)
    kit.box(parts, name + '.pod', kit.ROLE_ARMOUR,
            (x_tip, yo_s - 0.28, z_center + 0.12),
            (0.54, 0.62, 2.90), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.stripe', kit.ROLE_ACCENT,
                (x_tip + side * 0.24, yo_s - 0.28, z_center + 0.12),
                (0.12, 0.18, 2.05), hull_mat)
        kit.cyl(parts, name + '.boom', kit.ROLE_TRIM,
                (x_tip, yo_s - 0.28, z_center - 1.72),
                0.085, 1.35, hull_mat, rotation=_CYL_Z,
                vertices=10 if detail >= 3 else 8)
        nav = kit.box(glow, name + '.navigation-light', kit.ROLE_RECESS,
                      (x_tip + side * 0.22, yo_s - 0.28, z_center - 1.12),
                      (0.14, 0.14, 0.22), glow_mat)
        _glow(nav)


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Veridian Combine Claim-Enforcement Heavy."""
    _ = (l, b, h)
    stations = _heavy_stations()
    segs = 2 if detail >= 3 else 1

    # ── 1. Compact deep armored core hull + carapace + deep keel (detail 0+) ─
    kit.hull_loft(parts, 'heavy.hull', kit.ROLE_HULL, stations, hull_mat)

    # Thick terraced pale-sage machined upper armor carapace
    kit.box(parts, 'heavy.carapace.bow', kit.ROLE_ARMOUR,
            (0.0, 1.48, -5.45),
            (4.65, 1.05, 5.10), hull_mat, bevel=0.18, segments=segs)
    kit.box(parts, 'heavy.carapace.mid', kit.ROLE_ARMOUR,
            (0.0, 1.62, 0.10),
            (4.85, 1.18, 6.95), hull_mat, bevel=0.18, segments=segs)
    kit.box(parts, 'heavy.carapace.aft', kit.ROLE_ARMOUR,
            (0.0, 1.46, 5.55),
            (4.15, 1.04, 4.90), hull_mat, bevel=0.16, segments=segs)

    # Deep dark-graphite structural under-hull armored keel spine
    kit.box(parts, 'heavy.keel.core', kit.ROLE_HULL,
            (0.0, -1.08, -0.15),
            (3.25, 1.56, 13.60), hull_mat, bevel=0.12, segments=segs)
    # Forward heavy ventral enforcement keel bumper
    kit.box(parts, 'heavy.keel.prow', kit.ROLE_ARMOUR,
            (0.0, -1.78, -5.25),
            (2.85, 1.02, 4.40), hull_mat, bevel=0.11, segments=segs)

    # ── 2. Blunt legal-boundary prow + redundant sensor facets (detail 0+) ──
    nhw, _nhh, nyo, _nch = sf.section(stations, -8.35)
    prow_z = -7.95
    # Massive blunt overhanging beveled armor brow & heavy reinforced chin wall
    kit.box(parts, 'heavy.prow.brow', kit.ROLE_ARMOUR,
            (0.0, nyo + 0.72, prow_z),
            (nhw * 2.16, 0.76, 1.72), hull_mat, bevel=0.13, segments=segs)
    kit.box(parts, 'heavy.prow.chin', kit.ROLE_HULL,
            (0.0, nyo - 0.74, prow_z + 0.10),
            (nhw * 2.10, 0.86, 1.64), hull_mat, bevel=0.12, segments=segs)
    # Heavy vertical blunt boundary bumper pillars framing the prow corners
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'heavy.prow.pillar.{tag}', kit.ROLE_ARMOUR,
                (side * (nhw * 1.02), nyo - 0.02, prow_z - 0.14),
                (0.56, 2.08, 1.48), hull_mat, bevel=0.09, segments=segs)
    # Recessed wide panoramic emerald enforcement observation gallery
    kit.box(parts, 'heavy.prow.gallery', kit.ROLE_RECESS,
            (0.0, nyo + 0.02, prow_z - 0.10),
            (nhw * 1.84, 0.74, 1.32), hull_mat, bevel=0.05)
    win_z = prow_z - 0.74
    for wx in (-1.14, 0.0, 1.14):
        gw = kit.box(glow, 'heavy.prow.window', kit.ROLE_RECESS,
                     (wx, nyo + 0.02, win_z),
                     (0.88, 0.44, 0.18), glow_mat)
        _glow(gw)
    for mx in (-1.72, -0.57, 0.57, 1.72):
        kit.box(parts, 'heavy.prow.mullion', kit.ROLE_HULL,
                (mx, nyo + 0.02, win_z - 0.03),
                (0.20, 0.80, 0.28), hull_mat, bevel=0.025)
    # Emerald legal-boundary band across the lower prow bumper
    kit.box(parts, 'heavy.prow.accent', kit.ROLE_ACCENT,
            (0.0, nyo - 0.46, win_z + 0.02),
            (nhw * 1.98, 0.16, 0.26), hull_mat)

    # ── 3. Twin-banked 4-nozzle heavy hollow emerald stern drives (detail 0+) ─
    dhw, dhh, dyo, _dch = sf.section(stations, 8.20)
    z_stern = 8.20
    kit.box(parts, 'heavy.stern.core', kit.ROLE_RECESS,
            (0.0, dyo, z_stern - 0.16),
            (dhw * 1.92, dhh * 1.80, 1.10), hull_mat, bevel=0.08)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        bx = side * 1.02
        kit.box(parts, f'heavy.drive.bank.{tag}', kit.ROLE_ARMOUR,
                (bx, dyo + 0.04, z_stern - 0.28),
                (1.42, 2.02, 1.72), hull_mat, bevel=0.10, segments=segs)
        for ni, dy_n in enumerate((-0.48, 0.54)):
            # Bell spans [z_stern + 0.17, z_stern + 0.59]
            kit.cyl(parts, f'heavy.drive.bell.{tag}.{ni}', kit.ROLE_RECESS,
                    (bx, dyo + dy_n, z_stern + 0.38),
                    0.34, 0.42, hull_mat, rotation=_CYL_Z,
                    vertices=16 if detail >= 3 else 10)
            kit.torus(parts, f'heavy.drive.lip.{tag}.{ni}', kit.ROLE_TRIM,
                      (bx, dyo + dy_n, z_stern + 0.64),
                      0.32, 0.068, hull_mat, rotation=_CYL_Z)
            ex = kit.cyl(glow, f'heavy.drive.glow.{tag}.{ni}', kit.ROLE_RECESS,
                         (bx, dyo + dy_n, z_stern + 0.61),
                         0.255, 0.14, glow_mat, rotation=_CYL_Z,
                         vertices=12 if detail >= 3 else 8)
            _glow(ex)

    if detail < 1:
        return

    # ── 4. Machined bulkhead collars + stepped enforcement command citadel ──
    _add_collar(parts, 'heavy.collar.fore', stations, -3.20, 0.85, 0.30, hull_mat, detail)
    _add_collar(parts, 'heavy.collar.aft', stations, 3.65, 0.85, 0.30, hull_mat, detail)

    # Tier 1 armored citadel base
    kit.box(parts, 'heavy.citadel.t1', kit.ROLE_ARMOUR,
            (0.0, 2.38, 0.65),
            (3.45, 0.84, 5.45), hull_mat, bevel=0.11, segments=segs)
    # Tier 2 armored command deck with emerald bridge slits
    kit.box(parts, 'heavy.citadel.t2', kit.ROLE_HULL,
            (0.0, 2.94, 0.95),
            (2.42, 0.58, 3.35), hull_mat, bevel=0.08, segments=segs)
    if detail >= 2:
        kit.box(parts, 'heavy.citadel.accent', kit.ROLE_ACCENT,
                (0.0, 2.58, 0.65),
                (3.52, 0.14, 4.40), hull_mat)
        for bx_w in (-0.64, -0.21, 0.21, 0.64):
            bw = kit.box(glow, 'heavy.citadel.win', kit.ROLE_RECESS,
                         (bx_w, 2.96, -0.71),
                         (0.30, 0.14, 0.12), glow_mat)
            _glow(bw)
        # Compact twin telemetry masts rising from command roof
        for mz, mh, tag in ((0.75, 1.15, 'fore'), (1.65, 0.90, 'aft')):
            kit.box(parts, f'heavy.mast.{tag}', kit.ROLE_TRIM,
                    (0.0, 3.16 + mh * 0.5 - 0.10, mz),
                    (0.18, mh, 0.20), hull_mat, bevel=0.025)
            kit.box(parts, f'heavy.mast.bar.{tag}', kit.ROLE_TRIM,
                    (0.0, 3.16 + mh * 0.62, mz),
                    (1.12, 0.12, 0.12), hull_mat)
            mb = kit.box(glow, f'heavy.mast.beacon.{tag}', kit.ROLE_RECESS,
                         (0.0, 3.16 + mh - 0.08, mz),
                         (0.14, 0.14, 0.14), glow_mat)
            _glow(mb)

    # Dorsal precision twin-rail enforcement turret on foredeck
    _add_dorsal_turret(parts, glow, 'heavy.turret.fore',
                       (0.0, 1.98, -4.45), hull_mat, glow_mat, detail)

    # ── 5. Recessed armored shoulder weapon sponsons (port & starboard) ─────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_recessed_weapon_sponson(parts, glow, f'heavy.weapon.{tag}',
                                     side, hull_mat, glow_mat, detail)

    # ── 6. Protected ventral-flank sample vaults (port & starboard) ─────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_protected_vault(parts, glow, f'heavy.vault.{tag}',
                             (side * 1.68, -1.86, 1.15),
                             hull_mat, glow_mat, detail)

    # ── 7. Swept cradle/sensor fins (§G2) + upper-aft flat radiators (§G3) ──
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_cradle_fin(parts, glow, f'heavy.fin.{tag}',
                        stations, 2.75, side, hull_mat, glow_mat, detail)
        kit.box(parts, f'heavy.rad.root.{tag}', kit.ROLE_HULL,
                (side * 2.02, 1.66, 6.25),
                (0.84, 0.40, 2.65), hull_mat, bevel=0.04)
        kit.box(parts, f'heavy.rad.fin.{tag}', kit.ROLE_RECESS,
                (side * 3.12, 1.76, 6.32),
                (1.88, 0.16, 2.95), hull_mat, bevel=0.025)

    if detail < 2:
        return

    # ── 8. Redundant bow cheek sensor facets & foredeck armor plates ────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Redundant sensor facet housing on each forward cheek
        kit.box(parts, f'heavy.facet.frame.{tag}', kit.ROLE_ARMOUR,
                (side * 2.52, 0.36, -6.25),
                (0.54, 1.18, 2.45), hull_mat, bevel=0.06, segments=segs)
        kit.box(parts, f'heavy.facet.recess.{tag}', kit.ROLE_RECESS,
                (side * 2.76, 0.36, -6.25),
                (0.18, 0.72, 1.85), hull_mat)
        for fi in range(3 if detail >= 3 else 2):
            fz = -6.90 + fi * 0.65
            fs = kit.box(glow, f'heavy.facet.optic.{tag}.{fi}', kit.ROLE_RECESS,
                         (side * 2.83, 0.36, fz),
                         (0.12, 0.22, 0.34), glow_mat)
            _glow(fs)
        # Aft flank engineering status ports
        kit.box(parts, f'heavy.aft.recess.{tag}', kit.ROLE_RECESS,
                (side * 2.30, 0.20, 5.55),
                (0.24, 0.62, 2.10), hull_mat)
        for ai in range(3 if detail >= 3 else 2):
            az = 4.90 + ai * 0.65
            aw = kit.box(glow, f'heavy.aft.win.{tag}.{ai}', kit.ROLE_RECESS,
                         (side * 2.40, 0.20, az),
                         (0.12, 0.16, 0.28), glow_mat)
            _glow(aw)
        # Foredeck machined armor plates
        for pi in range(3 if detail >= 3 else 2):
            pz = -7.05 + pi * 1.15
            kit.box(parts, f'heavy.deck.plate.{tag}.{pi}', kit.ROLE_TRIM,
                    (side * 1.25, 2.02, pz),
                    (1.12, 0.14, 0.88), hull_mat, bevel=0.03)
