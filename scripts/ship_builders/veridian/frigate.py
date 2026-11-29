"""Veridian Combine Frigate — SURVEY COMMAND (Pass C hero resculpt).

Bible §4.1 Frigate: registry/data citadel, instrument fins, launch bay,
armour on archive and bridge.

Inspired directly by docs/FactionExamples/01-veridian-combine-ship.png:
  - Broad, stepped hex-chamfered corporate survey hull (~31.8 u long) with
    pale-sage machined upper armor carapace over dark-graphite machinery belly
  - Iconic wide recessed panoramic emerald bow observation gallery (3-bay
    mullioned viewport across the blunt beveled prow)
  - Deep ventral extraction & assay keel architecture: forward under-slung
    assay module with core-sampling boom + mid-aft twin cantilevered modular
    sample silos with illuminated emerald bay recesses
  - Circumferential machined bulkhead frames separating bow / mid / stern zones
  - Swept beveled lateral sensor/cradle fins (§G2 outline-breaker) + armored
    side instrument rails
  - Sleek low-profile stepped corporate command deck, twin precision dorsal
    rail turrets, communications mast array, and stowed survey launch (§G5)
  - Twin-banked 6-nozzle hollow-bezeled emerald ion drive transom + flat
    upper-aft thermal radiators (§G3)

All parts overlap their host by >= 0.18 u and keep thickness >= 0.12 u so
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
_CYL_X = (0.0, math.pi * 0.5, 0.0)


def _glow(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _frigate_stations(l):
    """Twelve-station broad corporate survey hull loft (pale-sage over graphite)."""
    return [
        sf.fair(l * -0.490, 2.55, 1.35,  0.55, k=0.28),  # wide panoramic prow face
        sf.fair(l * -0.435, 3.35, 1.72,  0.62, k=0.26),  # forward prow flare
        sf.fair(l * -0.340, 3.72, 1.92,  0.68, k=0.24),  # forward survey deck
        sf.fair(l * -0.210, 3.85, 2.02,  0.70, k=0.24),  # bow/mid collar
        sf.fair(l * -0.060, 3.70, 1.98,  0.68, k=0.24),  # midship waist
        sf.fair(l *  0.080, 3.78, 2.04,  0.70, k=0.24),  # command/archive core
        sf.fair(l *  0.205, 3.68, 2.00,  0.66, k=0.24),  # mid/stern collar
        sf.fair(l *  0.320, 3.46, 1.92,  0.60, k=0.26),  # aft engineering bay
        sf.fair(l *  0.420, 3.10, 1.74,  0.52, k=0.26),  # stern drive shoulder
        sf.fair(l *  0.488, 2.68, 1.54,  0.46, k=0.28),  # stern transom
    ]


def _add_collar(parts, name, stations, z, depth, proud, hull_mat, detail):
    """Machined corporate bulkhead frame wrapping top, flanks, and under-waist."""
    hw_s, hh_s, yo_s, _ch = sf.section(stations, z)
    bev = 0.10 if detail >= 2 else 0.05
    segs = 2 if detail >= 3 else 1

    # Pale-sage machined top arch & flank ribs
    kit.box(parts, name + '.cap', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.30, z),
            (hw_s * 1.66, proud * 1.15 + 0.24, depth),
            hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.rib.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.28), yo_s + 0.05, z),
                (proud * 1.15 + 0.28, hh_s * 1.58, depth),
                hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Recessed dark structural trench just aft of the frame
        kit.box(parts, name + '.trench', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.58),
                (hw_s * 2.06, hh_s * 1.88, max(depth * 0.30, 0.14)), hull_mat)


def _add_dorsal_turret(parts, glow, name, loc, hull_mat, glow_mat, detail, scale=1.0):
    """Sleek corporate precision twin-rail defense/survey turret aimed forward (-Z)."""
    x, y, z = loc
    s = scale
    bev = 0.07 * s if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1

    # Low-profile chamfered turret plinth & circular ring
    kit.box(parts, name + '.plinth', kit.ROLE_HULL,
            (x, y + 0.12 * s, z),
            (1.65 * s, 0.44 * s, 2.05 * s), hull_mat, bevel=bev)
    kit.cyl(parts, name + '.ring', kit.ROLE_TRIM,
            (x, y + 0.36 * s, z),
            0.76 * s, 0.22 * s, hull_mat, rotation=_CYL_Y,
            vertices=16 if detail >= 3 else 10)
    # Pale-sage machined turret housing
    hy = y + 0.64 * s
    kit.box(parts, name + '.head', kit.ROLE_ARMOUR,
            (x, hy, z + 0.10 * s),
            (1.28 * s, 0.52 * s, 1.86 * s), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.cap', kit.ROLE_ACCENT,
            (x, hy + 0.26 * s, z + 0.20 * s),
            (0.92 * s, 0.14 * s, 1.10 * s), hull_mat, bevel=0.03 * s)

    if detail < 1:
        return

    # Twin long precision rail barrels aimed forward (-Z)
    kit.box(parts, name + '.mantlet', kit.ROLE_RECESS,
            (x, hy + 0.02 * s, z - 0.86 * s),
            (0.84 * s, 0.34 * s, 0.38 * s), hull_mat, bevel=0.04 * s)
    b_len = 2.45 * s
    b_verts = 12 if detail >= 3 else 8
    for bx_s, tag in ((-0.22 * s, 'L'), (0.22 * s, 'R')):
        kit.cyl(parts, f'{name}.barrel.{tag}', kit.ROLE_HULL,
                (x + bx_s, hy + 0.04 * s, z - 0.90 * s - b_len * 0.44),
                0.085 * s, b_len, hull_mat, rotation=_CYL_Z, vertices=b_verts)
        if detail >= 2:
            kit.box(parts, f'{name}.rail.{tag}', kit.ROLE_TRIM,
                    (x + bx_s, hy + 0.12 * s, z - 1.25 * s),
                    (0.14 * s, 0.12 * s, 1.20 * s), hull_mat)
    if detail >= 2:
        opt = kit.box(glow, name + '.optic', kit.ROLE_RECESS,
                      (x, hy + 0.26 * s, z - 0.62 * s),
                      (0.38 * s, 0.12 * s, 0.14 * s), glow_mat)
        _glow(opt)


def _add_ventral_silo(parts, glow, name, loc, size, hull_mat, glow_mat, detail):
    """Modular Veridian ventral extraction / assay canister pod with emerald inspection bay."""
    x, y, z = loc
    sx, sy, sz = size
    bev = 0.10 if detail >= 2 else 0.05
    segs = 2 if detail >= 3 else 1

    # Heavy dark-graphite suspension pylon into upper belly
    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (x, y + sy * 0.52, z),
            (sx * 0.72, 0.85, sz * 0.76), hull_mat, bevel=0.05)
    # Main pale-sage beveled modular silo casing
    kit.box(parts, name + '.canister', kit.ROLE_ARMOUR,
            (x, y, z),
            (sx, sy, sz), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Clamping structural ribs wrapping the silo
        for i, dz in enumerate((-sz * 0.30, 0.0, sz * 0.30)):
            kit.box(parts, f'{name}.band.{i}', kit.ROLE_HULL,
                    (x, y, z + dz),
                    (sx + 0.18, sy + 0.16, 0.28), hull_mat, bevel=0.04)
        # Emerald-lit recessed inspection bay on the outboard face
        side = -1.0 if x < 0 else 1.0
        kit.box(parts, name + '.bay.recess', kit.ROLE_RECESS,
                (x + side * (sx * 0.46), y - 0.04, z),
                (0.24, sy * 0.56, sz * 0.44), hull_mat)
        gl = kit.box(glow, name + '.bay.glow', kit.ROLE_RECESS,
                     (x + side * (sx * 0.48), y - 0.04, z),
                     (0.14, sy * 0.34, sz * 0.28), glow_mat)
        _glow(gl)


def _add_sensor_wing(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Swept corporate sensor/cradle outrigger fin (§G2 outline-breaker, >= 15% reach)."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1

    # Heavy root housing anchored deep into the midship flank
    kit.box(parts, name + '.root', kit.ROLE_HULL,
            (side * (hw_s + 0.35), yo_s - 0.15, z_center),
            (1.35, 1.25, 4.40), hull_mat, bevel=bev, segments=segs)

    # Swept armored sensor fin blade extending to x = ±6.1 (overall beam ~12.2 u)
    fin_w = 2.45
    x_fin = side * (hw_s + 0.72 + fin_w * 0.5)
    kit.box(parts, name + '.blade', kit.ROLE_ARMOUR,
            (x_fin, yo_s - 0.22, z_center + 0.35),
            (fin_w, 0.42, 3.20), hull_mat, bevel=bev, segments=segs)
    # Bracing upper & lower machined spar ribs
    for dy, dtag in ((0.30, 'hi'), (-0.30, 'lo')):
        kit.box(parts, f'{name}.spar.{dtag}', kit.ROLE_HULL,
                (side * (hw_s + 0.95), yo_s - 0.22 + dy, z_center + 0.30),
                (1.45, 0.22, 2.20), hull_mat, bevel=0.04)

    # Outboard survey instrument pod + forward sensor boom
    x_tip = side * (hw_s + 0.72 + fin_w - 0.10)
    kit.box(parts, name + '.pod', kit.ROLE_ARMOUR,
            (x_tip, yo_s - 0.22, z_center + 0.15),
            (0.68, 0.76, 3.90), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.stripe', kit.ROLE_ACCENT,
                (x_tip + side * 0.30, yo_s - 0.22, z_center + 0.15),
                (0.14, 0.22, 2.80), hull_mat)
        # Forward survey sensor mast/boom extending cleanly from the tip pod
        kit.cyl(parts, name + '.boom', kit.ROLE_TRIM,
                (x_tip, yo_s - 0.22, z_center - 2.45),
                0.11, 1.85, hull_mat, rotation=_CYL_Z,
                vertices=10 if detail >= 3 else 8)
        tip_l = kit.box(glow, name + '.navigation-light', kit.ROLE_RECESS,
                        (x_tip + side * 0.26, yo_s - 0.22, z_center - 1.60),
                        (0.18, 0.16, 0.28), glow_mat)
        _glow(tip_l)


def _add_stowed_drone(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Compact stowed Veridian survey launch nestled in the aft dorsal cradle (§G5)."""
    x, y, z = loc
    kit.box(parts, name + '.cradle', kit.ROLE_RECESS,
            (x, y - 0.22, z), (2.40, 0.38, 3.60), hull_mat, bevel=0.05)
    kit.box(parts, name + '.hull', kit.ROLE_ARMOUR,
            (x, y + 0.16, z), (1.35, 0.56, 2.55), hull_mat, bevel=0.08)
    for sx_p in (-0.72, 0.72):
        kit.box(parts, name + '.pod', kit.ROLE_HULL,
                (x + sx_p, y + 0.08, z + 0.25), (0.38, 0.38, 1.65), hull_mat, bevel=0.04)
    if detail >= 2:
        win = kit.box(glow, name + '.visor', kit.ROLE_RECESS,
                      (x, y + 0.22, z - 1.24), (0.68, 0.14, 0.14), glow_mat)
        _glow(win)


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the resculpted Veridian Combine Survey Command Frigate."""
    _ = (b, h)
    stations = _frigate_stations(l)

    z_nose = l * -0.490
    z_bow = l * -0.210
    z_mid = l * 0.205
    z_stern = l * 0.488
    bev = 0.12 if detail >= 2 else 0.06
    segs = 2 if detail >= 3 else 1

    # ── 1. Broad machined upper survey hull + dark structural belly (detail 0+) ─
    kit.hull_loft(parts, 'frigate.hull', kit.ROLE_HULL, stations, hull_mat)

    # Pale-sage machined upper armor carapace wrapping the dorsal hull (exact
    # two-tone graphite-under-alloy read from 01-veridian-combine-ship.png)
    kit.box(parts, 'frigate.carapace.bow', kit.ROLE_ARMOUR,
            (0.0, 2.02, l * -0.34),
            (6.40, 1.35, 8.60), hull_mat, bevel=0.22, segments=segs)
    kit.box(parts, 'frigate.carapace.mid', kit.ROLE_ARMOUR,
            (0.0, 2.18, l * -0.01),
            (6.80, 1.48, 11.40), hull_mat, bevel=0.22, segments=segs)
    kit.box(parts, 'frigate.carapace.aft', kit.ROLE_ARMOUR,
            (0.0, 2.05, l * 0.32),
            (5.95, 1.42, 8.40), hull_mat, bevel=0.22, segments=segs)

    # Deep dark-graphite structural under-hull keel spine
    kit.box(parts, 'frigate.keel.core', kit.ROLE_HULL,
            (0.0, -1.18, 0.20),
            (4.30, 1.85, l * 0.78), hull_mat, bevel=0.14, segments=segs)

    # ── 2. Iconic wide panoramic emerald bow gallery (detail 0+) ────────────
    nhw, nhh, nyo, _nch = sf.section(stations, z_nose)
    prow_z = z_nose + 0.55
    # Overhanging beveled prow armor brow & lower chin lip
    kit.box(parts, 'frigate.prow.brow', kit.ROLE_ARMOUR,
            (0.0, nyo + 0.78, prow_z),
            (nhw * 2.04, 0.76, 2.40), hull_mat, bevel=0.14, segments=segs)
    kit.box(parts, 'frigate.prow.chin', kit.ROLE_HULL,
            (0.0, nyo - 0.68, prow_z + 0.25),
            (nhw * 1.92, 0.78, 2.20), hull_mat, bevel=0.14, segments=segs)
    # Recessed dark panoramic observation gallery box
    kit.box(parts, 'frigate.prow.gallery', kit.ROLE_RECESS,
            (0.0, nyo + 0.06, prow_z - 0.15),
            (nhw * 1.88, 0.88, 1.80), hull_mat, bevel=0.06)
    # 3 wide glowing emerald panoramic viewport windows + 4 dark mullions
    win_z = prow_z - 0.98
    for wx in (-1.48, 0.0, 1.48):
        gw = kit.box(glow, 'frigate.prow.window', kit.ROLE_RECESS,
                     (wx, nyo + 0.08, win_z),
                     (1.18, 0.56, 0.20), glow_mat)
        _glow(gw)
    for mx in (-2.24, -0.74, 0.74, 2.24):
        kit.box(parts, 'frigate.prow.mullion', kit.ROLE_HULL,
                (mx, nyo + 0.08, win_z - 0.04),
                (0.24, 0.96, 0.34), hull_mat, bevel=0.03)
    # Emerald corporate accent band along lower prow lip
    kit.box(parts, 'frigate.prow.accent', kit.ROLE_ACCENT,
            (0.0, nyo - 0.44, win_z + 0.04),
            (nhw * 1.96, 0.18, 0.32), hull_mat)

    # ── 3. Twin-banked 6-nozzle emerald stern drive transom (detail 0+) ─────
    dhw, dhh, dyo, _dch = sf.section(stations, z_stern)
    # Recessed central stern bulkhead + flanking armored thruster housings
    kit.box(parts, 'frigate.stern.core', kit.ROLE_RECESS,
            (0.0, dyo, z_stern - 0.20),
            (dhw * 1.90, dhh * 1.75, 1.40), hull_mat, bevel=0.10)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        bx = side * (dhw * 0.58)
        kit.box(parts, f'frigate.drive.bank.{tag}', kit.ROLE_ARMOUR,
                (bx, dyo + 0.05, z_stern - 0.35),
                (1.85, 2.55, 2.20), hull_mat, bevel=0.12, segments=segs)
        # 3 countable hollow torus-bezeled emerald ion drive nozzles per bank (= 6 total)
        for ni, dy_n in enumerate((-0.72, 0.05, 0.82)):
            kit.cyl(parts, f'frigate.drive.bell.{tag}.{ni}', kit.ROLE_RECESS,
                    (bx, dyo + dy_n, z_stern + 0.52),
                    0.34, 0.46, hull_mat, rotation=_CYL_Z,
                    vertices=14 if detail >= 3 else 10)
            kit.torus(parts, f'frigate.drive.lip.{tag}.{ni}', kit.ROLE_TRIM,
                      (bx, dyo + dy_n, z_stern + 0.82),
                      0.32, 0.065, hull_mat, rotation=_CYL_Z)
            ex = kit.cyl(glow, f'frigate.drive.glow.{tag}.{ni}', kit.ROLE_RECESS,
                         (bx, dyo + dy_n, z_stern + 0.80),
                         0.26, 0.12, glow_mat, rotation=_CYL_Z,
                         vertices=12 if detail >= 3 else 8)
            _glow(ex)

    if detail < 1:
        return

    # ── 4. Circumferential corporate bulkhead frames (3 zones) ──────────────
    _add_collar(parts, 'frigate.collar.bow', stations, z_bow, 1.15, 0.38, hull_mat, detail)
    _add_collar(parts, 'frigate.collar.mid', stations, l * 0.02, 0.95, 0.32, hull_mat, detail)
    _add_collar(parts, 'frigate.collar.stern', stations, z_mid, 1.15, 0.38, hull_mat, detail)

    # ── 5. Deep ventral extraction & assay keel modules ─────────────────────
    # Forward under-slung assay/extraction module (signature from concept plate)
    kit.box(parts, 'frigate.assay.neck', kit.ROLE_HULL,
            (0.0, -1.95, l * -0.25),
            (3.40, 1.40, 5.60), hull_mat, bevel=0.10)
    kit.box(parts, 'frigate.assay.vault', kit.ROLE_ARMOUR,
            (0.0, -2.95, l * -0.24),
            (3.90, 1.85, 6.40), hull_mat, bevel=0.14, segments=segs)
    if detail >= 2:
        # Forward core-sampling probe boom angled forward from the assay module
        kit.box(parts, 'frigate.assay.gantry', kit.ROLE_TRIM,
                (0.0, -3.10, l * -0.36),
                (1.10, 0.95, 2.20), hull_mat, bevel=0.06)
        kit.cyl(parts, 'frigate.assay.drill', kit.ROLE_HULL,
                (0.0, -3.20, l * -0.43),
                0.28, 2.80, hull_mat, rotation=_CYL_Z,
                vertices=12 if detail >= 3 else 8)
        kit.torus(parts, 'frigate.assay.collar', kit.ROLE_TRIM,
                  (0.0, -3.20, l * -0.46),
                  0.34, 0.08, hull_mat, rotation=_CYL_Z)
        em = kit.cyl(glow, 'frigate.assay.emitter', kit.ROLE_RECESS,
                     (0.0, -3.20, l * -0.475),
                     0.22, 0.14, glow_mat, rotation=_CYL_Z, vertices=10)
        _glow(em)
        # Emerald inspection slits on the assay vault flanks
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            for iz in (-1.6, 0.0, 1.6):
                aw = kit.box(glow, f'frigate.assay.win.{tag}', kit.ROLE_RECESS,
                             (side * 1.94, -2.92, l * -0.24 + iz),
                             (0.14, 0.42, 0.56), glow_mat)
                _glow(aw)

    # Mid-aft twin cantilevered modular extraction/sample silos (port & starboard)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_ventral_silo(parts, glow, f'frigate.silo.fore.{tag}',
                          (side * 2.15, -2.80, l * 0.07),
                          (2.10, 2.15, 4.10), hull_mat, glow_mat, detail)
        _add_ventral_silo(parts, glow, f'frigate.silo.aft.{tag}',
                          (side * 1.95, -2.55, l * 0.25),
                          (1.90, 1.90, 3.80), hull_mat, glow_mat, detail)

    # ── 6. Swept corporate sensor/cradle fins (§G2 outline-breaker) ─────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_sensor_wing(parts, glow, f'frigate.wing.{tag}',
                         stations, l * 0.01, side, hull_mat, glow_mat, detail)

    # ── 7. Low-profile stepped corporate command deck + masts + turrets ─────
    # Tier 1: wide low-profile survey command block
    kit.box(parts, 'frigate.bridge.t1', kit.ROLE_ARMOUR,
            (0.0, 3.12, l * -0.02),
            (4.60, 0.92, 7.60), hull_mat, bevel=0.12, segments=segs)
    # Tier 2: sleek corporate command module with emerald bridge slits
    kit.box(parts, 'frigate.bridge.t2', kit.ROLE_HULL,
            (0.0, 3.74, l * 0.02),
            (3.10, 0.68, 4.60), hull_mat, bevel=0.10, segments=segs)
    if detail >= 2:
        kit.box(parts, 'frigate.bridge.accent', kit.ROLE_ACCENT,
                (0.0, 3.36, l * -0.02),
                (4.68, 0.16, 6.20), hull_mat)
        for bx_w in (-0.85, -0.28, 0.28, 0.85):
            bw = kit.box(glow, 'frigate.bridge.win', kit.ROLE_RECESS,
                         (bx_w, 3.76, l * 0.02 - 2.28),
                         (0.38, 0.16, 0.14), glow_mat)
            _glow(bw)
        # Twin sleek telemetry & comms masts rising cleanly from the command roof
        for mz, mh, tag in ((l * -0.01, 1.65, 'fore'), (l * 0.06, 1.30, 'aft')):
            kit.box(parts, f'frigate.mast.{tag}', kit.ROLE_TRIM,
                    (0.0, 4.02 + mh * 0.5 - 0.14, mz),
                    (0.24, mh, 0.26), hull_mat, bevel=0.03)
            kit.box(parts, f'frigate.mast.bar.{tag}', kit.ROLE_TRIM,
                    (0.0, 4.02 + mh * 0.65, mz),
                    (1.55, 0.14, 0.16), hull_mat)
            mb = kit.box(glow, f'frigate.mast.beacon.{tag}', kit.ROLE_RECESS,
                         (0.0, 4.02 + mh - 0.10, mz),
                         (0.18, 0.18, 0.18), glow_mat)
            _glow(mb)

    # Forward & aft dorsal precision rail turrets
    _add_dorsal_turret(parts, glow, 'frigate.turret.fore',
                       (0.0, 2.66, l * -0.25), hull_mat, glow_mat, detail, scale=1.0)
    _add_dorsal_turret(parts, glow, 'frigate.turret.aft',
                       (0.0, 2.72, l * 0.24), hull_mat, glow_mat, detail, scale=0.92)

    # Stowed Veridian survey launch in the aft dorsal cradle (§G5)
    _add_stowed_drone(parts, glow, 'frigate.drone',
                      (0.0, 2.86, l * 0.37), hull_mat, glow_mat, detail)

    # ── 8. Upper-aft flat thermal radiator fins (§G3) ───────────────────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'frigate.radiator.root.{tag}', kit.ROLE_HULL,
                (side * 2.85, 2.38, l * 0.37),
                (1.10, 0.52, 3.80), hull_mat, bevel=0.05)
        kit.box(parts, f'frigate.radiator.{tag}', kit.ROLE_RECESS,
                (side * 4.35, 2.52, l * 0.38),
                (2.65, 0.18, 4.20), hull_mat, bevel=0.03)

    if detail < 2:
        return

    # ── 9. Side machined instrument rails, flank windows & deck details ─────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Long machined pale-sage side assay rail spanning the mid-hull
        kit.box(parts, f'frigate.rail.{tag}', kit.ROLE_ARMOUR,
                (side * 4.02, 0.95, l * -0.14),
                (0.62, 0.72, 10.60), hull_mat, bevel=0.08, segments=segs)
        kit.box(parts, f'frigate.rail.accent.{tag}', kit.ROLE_ACCENT,
                (side * 4.28, 0.56, l * -0.14),
                (0.18, 0.18, 9.20), hull_mat)
        # Forward & aft flank recessed emerald sensor bays
        for bz, btag in ((l * -0.34, 'bow'), (l * 0.31, 'aft')):
            hw_b, _hh_b, yo_b, _ch_b = sf.section(stations, bz)
            kit.box(parts, f'frigate.flank.recess.{btag}.{tag}', kit.ROLE_RECESS,
                    (side * (hw_b + 0.04), yo_b + 0.10, bz),
                    (0.32, 0.88, 3.60), hull_mat)
            n_w = 4 if detail >= 3 else 2
            for wi in range(n_w):
                wz = bz - 1.25 + wi * (2.50 / max(n_w - 1, 1))
                fw = kit.box(glow, f'frigate.flank.win.{btag}.{tag}.{wi}', kit.ROLE_RECESS,
                             (side * (hw_b + 0.16), yo_b + 0.10, wz),
                             (0.16, 0.18, 0.36), glow_mat)
                _glow(fw)

        # Machined armor plates stepping along the foredeck
        for pi in range(4 if detail >= 3 else 2):
            pz = l * -0.41 + pi * 1.85
            kit.box(parts, f'frigate.deck.plate.{tag}.{pi}', kit.ROLE_TRIM,
                    (side * 1.75, 2.74, pz),
                    (1.55, 0.18, 1.35), hull_mat, bevel=0.04)
