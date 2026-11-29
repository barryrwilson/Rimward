"""Ferrous Hegemony Heavy — BASTION GUNSHIP (Pass C hero resculpt).

Bible §4.2 Heavy: "A short, dense citadel behind a deep wedge prow.
Use two or four deliberate weapon blocks and thick shoulder armor;
leave clean arcs for point defense."

Inspired directly by docs/FactionExamples/02-ferrous-hegemony-ship.png
(dreadnought + flanking gunship escorts):
  - Multi-station armored wedge/cigar hull with recessed ventral keel
  - Blunt split-cheek beveled prow with proud crimson vertical band, brass
    service crest, and twin recessed amber bow optics
  - Circumferential beveled bulkhead collars dividing bow / mid / stern zones
  - Layered flank armor strakes + recessed mid-flank observation gallery +
    bilateral armor rib runs (§G6 signature)
  - Swept armored shoulder sponsons / rib-flare flanges (§G2 outline-breaker)
    housing lateral casemate guns (replacing the old protruding thin stick)
  - Two superfiring forward twin-barrel naval gun turrets on circular barbettes
  - Four-tier stepped pyramidal command citadel with glowing amber bridge slits
    and sensor mast
  - Twin lateral armored stern engine nacelles flanking a 4-nozzle drive transom
    plus flat upper-aft thermal radiators (§G3) and lower-flank rescue panniers

All parts overlap their host by >= 0.14 u and keep minimum thickness >= 0.08 u
so the 0.06 voxel island probe sees ONE 26-connected body at every LOD.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


_BURY = 0.16


def _glow(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _heavy_stations(l):
    """Eleven-station armored bastion loft with distinct bow/mid/stern steps."""
    return [
        sf.fair(l * -0.495, 1.05, 0.96,  0.04, k=0.26),  # blunt prow face
        sf.fair(l * -0.440, 1.56, 1.24,  0.06, k=0.26),  # bow shoulder
        sf.fair(l * -0.340, 1.98, 1.42,  0.08, k=0.24),  # foredeck gun zone
        sf.fair(l * -0.245, 2.24, 1.54,  0.10, k=0.24),  # bow/mid bulkhead
        sf.fair(l * -0.100, 2.38, 1.62,  0.10, k=0.24),  # broad mid bastion
        sf.fair(l *  0.060, 2.36, 1.60,  0.10, k=0.24),  # midship citadel base
        sf.fair(l *  0.220, 2.18, 1.48,  0.08, k=0.24),  # aft citadel taper
        sf.fair(l *  0.300, 1.94, 1.36,  0.05, k=0.26),  # mid/stern bulkhead
        sf.fair(l *  0.390, 1.66, 1.20,  0.02, k=0.26),  # stern engine taper
        sf.fair(l *  0.460, 1.44, 1.08,  0.00, k=0.26),  # pre-transom collar
        sf.fair(l *  0.492, 1.32, 1.02, -0.01, k=0.26),  # transom face
    ]


def _min_flank(stations, z0, z1, y, samples=7):
    fx_m = 1e9
    n = max(int(samples), 2)
    for i in range(n):
        z = z0 + (z1 - z0) * i / float(n - 1)
        fx = sf.flank_x(stations, z, y)
        if fx > 0.0:
            fx_m = min(fx_m, fx)
    return 0.0 if fx_m > 1e8 else fx_m


def _add_collar(parts, name, stations, z, depth, proud, hull_mat, detail):
    """Circumferential beveled armored bulkhead ring wrapping the hull."""
    hw_s, hh_s, yo_s, _ch = sf.section(stations, z)
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1
    # Top & bottom armor bars
    top_w = max(hw_s * 1.68, 1.2)
    kit.box(parts, name + '.top', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.35, z),
            (top_w, proud * 1.2 + _BURY, depth), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.keel', kit.ROLE_ARMOUR,
            (0.0, yo_s - hh_s - proud * 0.25, z),
            (top_w * 0.90, proud * 1.0 + _BURY, depth), hull_mat, bevel=bev, segments=segs)
    # Port & starboard cheek ribs wrapping down the flanks
    side_h = max(hh_s * 1.56, 1.0)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.35), yo_s, z),
                (proud * 1.2 + _BURY, side_h, depth), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Dark recessed seam ring just aft of the collar for crisp zone contrast
        kit.box(parts, name + '.seam', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.56),
                (hw_s * 2.04, hh_s * 1.92, max(depth * 0.28, 0.10)), hull_mat)


def _add_naval_turret(parts, glow, name, loc, hull_mat, glow_mat, detail,
                      scale=1.0, crimson_stripe=True):
    """Forward-aimed twin-barrel battleship turret on a circular barbette."""
    x, y, z = loc
    s = scale
    bev = 0.05 * s if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    # Stepped circular armored barbette buried into the deck
    barb_r = 0.58 * s
    barb_h = 0.36 * s
    kit.cyl(parts, name + '.battery.barbette', kit.ROLE_HULL,
            (x, y + barb_h * 0.22, z),
            barb_r, barb_h + _BURY, hull_mat,
            rotation=sf.CYL_ALONG_Y, vertices=16 if detail >= 3 else 10)
    if detail >= 2:
        kit.cyl(parts, name + '.battery.ring', kit.ROLE_TRIM,
                (x, y + barb_h * 0.55, z),
                barb_r * 1.04, 0.10 * s, hull_mat,
                rotation=sf.CYL_ALONG_Y, vertices=16 if detail >= 3 else 10)

    # Sloped armored turret house
    hy = y + barb_h * 0.65 + 0.20 * s
    kit.box(parts, name + '.battery.house', kit.ROLE_ARMOUR,
            (x, hy, z + 0.06 * s),
            (0.96 * s, 0.44 * s, 1.18 * s), hull_mat, bevel=bev, segments=segs)
    # Sloped turret brow plate
    kit.box(parts, name + '.battery.brow', kit.ROLE_ARMOUR,
            (x, hy + 0.16 * s, z + 0.14 * s),
            (0.76 * s, 0.22 * s, 0.88 * s), hull_mat, bevel=bev * 0.7, segments=segs)

    if crimson_stripe and detail >= 2:
        kit.box(parts, name + '.battery.band', kit.ROLE_ACCENT,
                (x, hy + 0.24 * s, z + 0.28 * s),
                (0.78 * s, 0.09 * s, 0.24 * s), hull_mat)

    if detail < 1:
        return

    # Armored recoil mantlet + parallel twin barrels aimed forward (-Z)
    kit.box(parts, name + '.battery.mantlet', kit.ROLE_RECESS,
            (x, hy + 0.02 * s, z - 0.50 * s),
            (0.62 * s, 0.28 * s, 0.28 * s), hull_mat, bevel=0.03 * s)

    b_len = 1.18 * s
    b_rad = max(0.065 * s, 0.055)
    b_verts = 12 if detail >= 3 else 8
    for bx_s, tag in ((-0.17 * s, 'L'), (0.17 * s, 'R')):
        kit.cyl(parts, f'{name}.battery.barrel.{tag}', kit.ROLE_HULL,
                (x + bx_s, hy + 0.03 * s, z - 0.56 * s - b_len * 0.42),
                b_rad, b_len, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=b_verts)
        if detail >= 2:
            # Heavy breach collar + muzzle brake collar
            kit.cyl(parts, f'{name}.battery.breech.{tag}', kit.ROLE_TRIM,
                    (x + bx_s, hy + 0.03 * s, z - 0.64 * s),
                    b_rad * 1.42, 0.26 * s, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=b_verts)
            kit.cyl(parts, f'{name}.battery.muzzle.{tag}', kit.ROLE_TRIM,
                    (x + bx_s, hy + 0.03 * s, z - 0.54 * s - b_len * 0.85),
                    b_rad * 1.28, 0.14 * s, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=b_verts)

    if detail >= 2:
        # Subtle rangefinder / optic slit on turret roof
        slit = kit.box(glow, name + '.battery.optic', kit.ROLE_RECESS,
                       (x, hy + 0.22 * s, z - 0.24 * s),
                       (0.28 * s, 0.08 * s, 0.10 * s), glow_mat)
        _glow(slit)


def _add_armored_sponson(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Swept armored shoulder sponson / rib-flare wing-flange (§G2 breaker) + casemate guns."""
    hw_s, hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1

    # Inner heavy shoulder block anchored deep into the flank
    in_w = 1.05
    in_h = 1.46
    in_l = 4.60
    x_in = side * (hw_s + in_w * 0.5 - 0.32)
    kit.box(parts, name + '.shoulder', kit.ROLE_ARMOUR,
            (x_in, yo_s - 0.04, z_center),
            (in_w, in_h, in_l), hull_mat, bevel=bev, segments=segs)

    # Outer stepped armored rib-flare wing-flange (gives aggressive warship beam
    # & meets >=15% §G2 outline-breaker reach without reading as a thin stick)
    out_w = 1.48
    out_h = 0.58
    out_l = 3.20
    x_out = side * (hw_s + in_w - 0.48 + out_w * 0.5)
    kit.box(parts, name + '.rib-flare', kit.ROLE_ARMOUR,
            (x_out, yo_s - 0.08, z_center + 0.28),
            (out_w, out_h, out_l), hull_mat, bevel=bev, segments=segs)

    # Angled upper & lower structural gussets bracing the flange into the shoulder
    for gy, gtag in ((0.36, 'upper'), (-0.42, 'lower')):
        kit.box(parts, f'{name}.gusset.{gtag}', kit.ROLE_HULL,
                (side * (hw_s + in_w - 0.20), yo_s + gy, z_center + 0.24),
                (1.10, 0.28, 2.30), hull_mat, bevel=0.04)

    if detail >= 2:
        # Crimson flank stripe on the shoulder + armored rib strakes along outer flange
        kit.box(parts, name + '.crimson', kit.ROLE_ACCENT,
                (side * (hw_s + in_w - 0.30), yo_s + 0.26, z_center - 0.55),
                (0.16, 0.24, 3.20), hull_mat)
        for i in range(5 if detail >= 3 else 3):
            rz = z_center - 0.90 + i * (0.58 if detail >= 3 else 1.15)
            kit.box(parts, f'{name}.rib.{i}', kit.ROLE_TRIM,
                    (x_out, yo_s - 0.08, rz),
                    (out_w + 0.14, out_h + 0.12, 0.16), hull_mat, bevel=0.03)

        # Forward-firing armored casemate twin cannons seated on the shoulder front
        gz = z_center - in_l * 0.5 + 0.18
        gx = side * (hw_s + in_w * 0.42)
        kit.box(parts, name + '.battery.casemate', kit.ROLE_RECESS,
                (gx, yo_s - 0.04, gz),
                (0.56, 0.52, 0.64), hull_mat, bevel=0.04)
        for dy, dtag in ((0.11, 'hi'), (-0.11, 'lo')):
            kit.cyl(parts, f'{name}.battery.gun.{dtag}', kit.ROLE_HULL,
                    (gx, yo_s - 0.04 + dy, gz - 0.62),
                    0.065, 1.10, hull_mat, rotation=sf.CYL_ALONG_Z,
                    vertices=10 if detail >= 3 else 8)
            kit.cyl(parts, f'{name}.battery.muzzle.{dtag}', kit.ROLE_TRIM,
                    (gx, yo_s - 0.04 + dy, gz - 1.06),
                    0.085, 0.14, hull_mat, rotation=sf.CYL_ALONG_Z,
                    vertices=10 if detail >= 3 else 8)

        # Wingtip armored nav housing + glowing amber running marker
        x_tip = side * (hw_s + in_w - 0.48 + out_w - 0.06)
        kit.box(parts, name + '.tipcap', kit.ROLE_TRIM,
                (x_tip, yo_s - 0.08, z_center + 0.28),
                (0.22, 0.44, 2.50), hull_mat, bevel=0.04)
        lamp = kit.box(glow, name + '.navigation-light', kit.ROLE_RECESS,
                       (x_tip + side * 0.06, yo_s - 0.08, z_center - 0.72),
                       (0.14, 0.12, 0.22), glow_mat)
        _glow(lamp)


def _add_stern_nacelle(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Armored lateral stern engine nacelle (escort gunship signature from concept plate)."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1

    nac_w = 1.18
    nac_h = 1.24
    nac_l = 3.55
    x_nac = side * (hw_s + 0.68)
    y_nac = yo_s - 0.06

    # Thick armored pylon bridging the stern hull to the nacelle (guaranteed connected)
    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (side * (hw_s + 0.18), y_nac, z_center),
            (1.15, 0.86, 2.40), hull_mat, bevel=0.05)

    # Main beveled armored nacelle cowling
    kit.box(parts, name + '.body', kit.ROLE_ARMOUR,
            (x_nac, y_nac, z_center),
            (nac_w, nac_h, nac_l), hull_mat, bevel=bev, segments=segs)

    # Forward armored intake shroud cap
    kit.box(parts, name + '.intake', kit.ROLE_HULL,
            (x_nac, y_nac, z_center - nac_l * 0.46),
            (nac_w * 0.84, nac_h * 0.82, 0.55), hull_mat, bevel=bev * 0.8)

    if detail >= 2:
        # Three armored clamping collars around the nacelle
        for i, dz in enumerate((-0.95, 0.05, 1.05)):
            kit.box(parts, f'{name}.collar.{i}', kit.ROLE_TRIM,
                    (x_nac, y_nac, z_center + dz),
                    (nac_w + 0.14, nac_h + 0.14, 0.24), hull_mat, bevel=0.03)
        # Side recessed cooling bay
        kit.box(parts, name + '.vent', kit.ROLE_RECESS,
                (x_nac + side * (nac_w * 0.48), y_nac, z_center - 0.10),
                (0.14, 0.56, 1.65), hull_mat)

    # Hollow armored nozzle shroud (torus lip) + glowing amber exhaust core
    z_aft = z_center + nac_l * 0.5
    kit.cyl(parts, name + '.nozzle', kit.ROLE_RECESS,
            (x_nac, y_nac, z_aft + 0.04),
            0.44, 0.36, hull_mat, rotation=sf.CYL_ALONG_Z,
            vertices=16 if detail >= 3 else 10)
    kit.torus(parts, name + '.nozzle.lip', kit.ROLE_TRIM,
              (x_nac, y_nac, z_aft + 0.24),
              0.41, 0.08, hull_mat, rotation=sf.CYL_ALONG_Z)
    ex = kit.cyl(glow, name + '.exhaust', kit.ROLE_RECESS,
                 (x_nac, y_nac, z_aft + 0.21),
                 0.35, 0.14, glow_mat, rotation=sf.CYL_ALONG_Z,
                 vertices=14 if detail >= 3 else 8)
    _glow(ex)


def _add_stepped_citadel(parts, glow, stations, z_cit, hull_mat, glow_mat, detail):
    """Four-tier stepped pyramidal Ferrous command citadel + mast."""
    y_deck = sf.top_y(stations, z_cit, 0.0)
    bev = 0.06 if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1

    # Tier 1: broad armored citadel foundation
    t1_h = 0.86
    t1_y = y_deck + t1_h * 0.5 - 0.22
    kit.box(parts, 'heavy.citadel.t1', kit.ROLE_ARMOUR,
            (0.0, t1_y, z_cit),
            (3.10, t1_h, 4.65), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Crimson armored shoulder stripe wrapping tier 1 (avoid 'citadel' substring so ROLE_ACCENT stays crimson)
        kit.box(parts, 'heavy.bridge.crimson', kit.ROLE_ACCENT,
                (0.0, t1_y + 0.14, z_cit - 0.85),
                (3.18, 0.22, 0.68), hull_mat)
        # Side buttress armor cheeks
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'heavy.citadel.wing.{tag}', kit.ROLE_HULL,
                    (side * 1.66, t1_y - 0.06, z_cit + 0.15),
                    (0.56, 0.58, 2.85), hull_mat, bevel=0.05)

    if detail < 1:
        return

    # Tier 2: stepped command deck
    t2_h = 0.66
    t2_y = t1_y + t1_h * 0.5 + t2_h * 0.5 - 0.14
    t2_z = z_cit + 0.32
    kit.box(parts, 'heavy.citadel.t2', kit.ROLE_ARMOUR,
            (0.0, t2_y, t2_z),
            (2.22, t2_h, 3.15), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Recessed forward & flank amber bridge viewport bands
        kit.box(parts, 'heavy.citadel.t2.visor', kit.ROLE_RECESS,
                (0.0, t2_y + 0.04, t2_z - 1.54),
                (1.66, 0.22, 0.18), hull_mat)
        for ix in (-0.52, -0.18, 0.18, 0.52):
            w = kit.box(glow, 'heavy.citadel.t2.win', kit.ROLE_RECESS,
                        (ix, t2_y + 0.04, t2_z - 1.57),
                        (0.22, 0.10, 0.12), glow_mat)
            _glow(w)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            for iz in (-0.85, -0.35, 0.15, 0.65):
                sw = kit.box(glow, f'heavy.citadel.t2.swin.{tag}', kit.ROLE_RECESS,
                             (side * 1.09, t2_y + 0.04, t2_z + iz),
                             (0.12, 0.10, 0.26), glow_mat)
                _glow(sw)

    # Tier 3: armored conning tower
    t3_h = 0.56
    t3_y = t2_y + t2_h * 0.5 + t3_h * 0.5 - 0.12
    t3_z = t2_z + 0.26
    kit.box(parts, 'heavy.citadel.t3', kit.ROLE_HULL,
            (0.0, t3_y, t3_z),
            (1.36, t3_h, 1.88), hull_mat, bevel=bev * 0.8, segments=segs)
    if detail >= 2:
        # Fire-control rangefinder bar across conning tower
        kit.box(parts, 'heavy.citadel.rangefinder', kit.ROLE_TRIM,
                (0.0, t3_y + 0.08, t3_z - 0.22),
                (1.96, 0.18, 0.28), hull_mat, bevel=0.03)
        slit = kit.box(glow, 'heavy.citadel.t3.slit', kit.ROLE_RECESS,
                       (0.0, t3_y + 0.04, t3_z - 0.92),
                       (0.82, 0.09, 0.12), glow_mat)
        _glow(slit)

    # Tier 4: armored sensor cupola + sturdy warship mast
    t4_h = 0.36
    t4_y = t3_y + t3_h * 0.5 + t4_h * 0.5 - 0.10
    t4_z = t3_z + 0.16
    kit.box(parts, 'heavy.citadel.t4', kit.ROLE_ARMOUR,
            (0.0, t4_y, t4_z),
            (0.76, t4_h, 0.98), hull_mat, bevel=0.04)
    if detail >= 2:
        # Tapered command mast + radar yardarms (thick enough for 0.06 voxel probe)
        mast_h = 1.04
        mast_y = t4_y + t4_h * 0.5 + mast_h * 0.5 - 0.12
        kit.box(parts, 'heavy.citadel.mast', kit.ROLE_TRIM,
                (0.0, mast_y, t4_z + 0.08),
                (0.22, mast_h, 0.24), hull_mat, bevel=0.03)
        kit.box(parts, 'heavy.citadel.yardarm.hi', kit.ROLE_TRIM,
                (0.0, mast_y + 0.24, t4_z + 0.08),
                (1.12, 0.10, 0.12), hull_mat)
        kit.box(parts, 'heavy.citadel.yardarm.lo', kit.ROLE_HULL,
                (0.0, mast_y - 0.10, t4_z + 0.08),
                (0.76, 0.12, 0.16), hull_mat)
        beacon = kit.box(glow, 'heavy.citadel.mast.beacon', kit.ROLE_RECESS,
                         (0.0, mast_y + mast_h * 0.5 + 0.02, t4_z + 0.08),
                         (0.14, 0.14, 0.14), glow_mat)
        _glow(beacon)


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the resculpted Ferrous Hegemony bastion gunship (heavy class)."""
    _ = (b, h)
    stations = _heavy_stations(l)

    z_nose = l * -0.495
    z_bow = l * -0.245
    z_mid = l * 0.300
    z_stern = l * 0.492
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1

    # ── 1. Multi-station armored hull core + ventral keel spine (detail 0+) ─
    kit.hull_loft(parts, 'heavy.hull', kit.ROLE_HULL, stations, hull_mat)

    # Ventral armored keel spine running fore-to-aft
    kit.box(parts, 'heavy.keel.spine', kit.ROLE_HULL,
            (0.0, -1.48, 0.10),
            (1.56, 0.62, l * 0.80), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, 'heavy.keel.rib', kit.ROLE_ARMOUR,
                (0.0, -1.70, -0.40),
                (0.86, 0.32, l * 0.62), hull_mat, bevel=0.05)

    # ── 2. Blunt split-cheek armored prow + crimson recognition band ────────
    _nhw, _nhh, n_yo, _nch = sf.section(stations, z_nose)
    prow_z = z_nose + 1.15
    # Twin beveled prow cheek armor shields framing a dark central trench
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'heavy.prow.cheek.{tag}', kit.ROLE_ARMOUR,
                (side * 0.86, n_yo + 0.04, prow_z),
                (1.18, 2.28, 3.10), hull_mat, bevel=0.14, segments=segs)
    # Recessed dark armored prow core + chin ram
    kit.box(parts, 'heavy.prow.core', kit.ROLE_RECESS,
            (0.0, n_yo - 0.04, prow_z - 0.08),
            (0.92, 1.98, 2.95), hull_mat, bevel=0.06)
    kit.box(parts, 'heavy.prow.chin', kit.ROLE_ARMOUR,
            (0.0, n_yo - 0.88, prow_z - 0.06),
            (2.24, 0.56, 2.65), hull_mat, bevel=0.10, segments=segs)

    # Proud crimson vertical nose recognition stripe + brass service crest
    prow_face_z = prow_z - 1.54
    kit.box(parts, 'heavy.nose.crimson', kit.ROLE_ACCENT,
            (0.0, n_yo + 0.12, prow_face_z + 0.04),
            (0.58, 1.66, 0.24), hull_mat, bevel=0.04)
    kit.box(parts, 'heavy.nose.crest', kit.ROLE_TRIM,
            (0.0, n_yo + 0.42, prow_face_z - 0.04),
            (0.28, 0.42, 0.14), hull_mat, bevel=0.03)
    if detail >= 2:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            opt = kit.box(glow, f'heavy.prow.optic.{tag}', kit.ROLE_RECESS,
                          (side * 0.72, n_yo - 0.42, prow_face_z + 0.02),
                          (0.24, 0.11, 0.14), glow_mat)
            _glow(opt)

    # ── 3. Central 4-nozzle stern drive face (detail 0+) ───────────────────
    d_hw, d_hh, d_yo, _d_ch = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'heavy.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern),
                  max(d_hw * 0.88, 0.80), max(d_hh * 0.80, 0.58),
                  nozzles=4, depth=0.60, detail=detail)
    # Recessed glowing amber inner cores on the 4 central drive nozzles
    if detail >= 1:
        for sx_d in (-0.42, 0.42):
            for sy_d in (-0.30, 0.30):
                kit.torus(parts, 'heavy.drive.ring', kit.ROLE_TRIM,
                          (sx_d, d_yo + sy_d, z_stern + 0.30),
                          0.22, 0.045, hull_mat, rotation=sf.CYL_ALONG_Z)
                core = kit.cyl(glow, 'heavy.drive.core', kit.ROLE_RECESS,
                               (sx_d, d_yo + sy_d, z_stern + 0.28),
                               0.17, 0.10, glow_mat, rotation=sf.CYL_ALONG_Z,
                               vertices=10 if detail >= 3 else 8)
                _glow(core)

    if detail < 1:
        return

    # ── 4. Circumferential armored bulkhead collars (3-zone dividers) ───────
    _add_collar(parts, 'heavy.collar.bow', stations, z_bow, 0.76, 0.30, hull_mat, detail)
    _add_collar(parts, 'heavy.collar.mid', stations, l * -0.02, 0.62, 0.24, hull_mat, detail)
    _add_collar(parts, 'heavy.collar.stern', stations, z_mid, 0.72, 0.28, hull_mat, detail)

    # ── 5. Swept armored shoulder sponsons / rib-flares (§G2) ───────────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_armored_sponson(parts, glow, f'heavy.sponson.{tag}',
                             stations, l * -0.06, side, hull_mat, glow_mat, detail)

    # ── 6. Four-tier stepped pyramidal command citadel ──────────────────────
    _add_stepped_citadel(parts, glow, stations, l * 0.09, hull_mat, glow_mat, detail)

    # ── 7. Superfiring forward twin-barrel naval gun turrets (A & B) ────────
    z_tur_a = l * -0.255
    y_tur_a = sf.top_y(stations, z_tur_a, 0.0)
    _add_naval_turret(parts, glow, 'heavy.turret.A',
                      (0.0, y_tur_a, z_tur_a), hull_mat, glow_mat, detail,
                      scale=1.02, crimson_stripe=True)

    # Raised armored barbette deck for superfiring Turret B
    z_tur_b = l * -0.125
    y_deck_b = sf.top_y(stations, z_tur_b, 0.0)
    kit.box(parts, 'heavy.turret.B.plinth', kit.ROLE_ARMOUR,
            (0.0, y_deck_b + 0.18, z_tur_b + 0.16),
            (1.96, 0.56, 2.25), hull_mat, bevel=0.06, segments=segs)
    _add_naval_turret(parts, glow, 'heavy.turret.B',
                      (0.0, y_deck_b + 0.42, z_tur_b), hull_mat, glow_mat, detail,
                      scale=1.08, crimson_stripe=True)

    # ── 8. Twin armored stern engine nacelles + flat thermal radiators (§G3) ─
    z_nac = l * 0.365
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_stern_nacelle(parts, glow, f'heavy.nacelle.{tag}',
                           stations, z_nac, side, hull_mat, glow_mat, detail)

    # Flat thermal radiator plates tucked cleanly above the stern hull/nacelles
    z_rad = l * 0.385
    y_rad = sf.top_y(stations, z_rad, 0.0) - 0.14
    fx_rad = _min_flank(stations, z_rad - 1.2, z_rad + 1.2, y_rad)
    if fx_rad > 0.0:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.radiator(parts, f'heavy.radiator.{tag}', hull_mat,
                        (side * (fx_rad + 1.05), y_rad + 0.12, z_rad),
                        (2.35, 0.14, 2.75), detail=detail)

    # ── 9. Lower-flank rescue panniers (always present at playable LODs) ────
    z_pan = l * 0.175
    _phw, phh, pyo, _pch = sf.section(stations, z_pan)
    y_pan = pyo - phh * 0.38
    fx_pan = _min_flank(stations, z_pan - 0.60, z_pan + 0.60, y_pan, samples=5)
    if fx_pan > 0.0:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.rescue_pannier(parts, glow, f'heavy.rescue.{tag}',
                              hull_mat, glow_mat,
                              (side * (fx_pan + 0.12), y_pan, z_pan), detail=detail)

    if detail < 2:
        return

    # ── 10. Layered flank armor strakes, mid-flank gallery & armor ribs ─────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Forward upper/lower stepped armor strakes along bow flanks
        z_bow_str = l * -0.34
        fx_bs = _min_flank(stations, z_bow_str - 1.1, z_bow_str + 1.1, 0.10, samples=5)
        if fx_bs > 0.0:
            kit.box(parts, f'heavy.bow.strake.hi.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_bs + 0.08), 0.56, z_bow_str),
                    (0.38, 0.48, 2.65), hull_mat, bevel=0.05, segments=segs)
            kit.box(parts, f'heavy.bow.strake.lo.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_bs + 0.08), -0.44, z_bow_str),
                    (0.38, 0.48, 2.65), hull_mat, bevel=0.05, segments=segs)
            # Bow crimson flank streak
            kit.box(parts, f'heavy.bow.band.{tag}', kit.ROLE_ACCENT,
                    (side * (fx_bs + 0.16), 0.06, z_bow_str - 0.10),
                    (0.16, 0.22, 2.20), hull_mat)

        # Aft mid-flank gallery recess + glowing amber viewport line
        z_gal = l * 0.145
        fx_gal = _min_flank(stations, z_gal - 1.3, z_gal + 1.3, 0.15, samples=5)
        if fx_gal > 0.0:
            kit.box(parts, f'heavy.gallery.recess.{tag}', kit.ROLE_RECESS,
                    (side * (fx_gal + 0.02), 0.18, z_gal),
                    (0.24, 0.58, 2.70), hull_mat)
            kit.box(parts, f'heavy.gallery.brow.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_gal + 0.10), 0.56, z_gal),
                    (0.36, 0.26, 2.85), hull_mat, bevel=0.04)
            kit.box(parts, f'heavy.gallery.sill.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_gal + 0.10), -0.20, z_gal),
                    (0.36, 0.24, 2.85), hull_mat, bevel=0.04)
            n_win = 6 if detail >= 3 else 3
            for wi in range(n_win):
                wz_w = z_gal - 1.05 + wi * (2.10 / max(n_win - 1, 1))
                w = kit.box(glow, f'heavy.gallery.win.{tag}.{wi}', kit.ROLE_RECESS,
                            (side * (fx_gal + 0.12), 0.18, wz_w),
                            (0.14, 0.11, 0.22), glow_mat)
                _glow(w)

        # Bilateral armor rib blocks along the upper deck chamfer (§G6 cadence)
        n_ribs = 12 if detail >= 3 else 6
        for ri in range(n_ribs):
            rz = l * -0.22 + ri * ((l * 0.48) / max(n_ribs - 1, 1))
            y_top = sf.top_y(stations, rz, 0.0)
            fh = sf.flat_half(stations, rz)
            kit.box(parts, f'heavy.deckrib.{tag}.{ri}', kit.ROLE_ARMOUR,
                    (side * max(fh - 0.06, 0.65), y_top - 0.04, rz),
                    (0.34, 0.24, 0.22), hull_mat, bevel=0.03)

    # Dorsal deck armor plates + recessed foredeck vent strip
    kit.box(parts, 'heavy.foredeck.plate', kit.ROLE_ARMOUR,
            (0.0, sf.top_y(stations, l * -0.35, 0.0) - 0.04, l * -0.35),
            (2.10, 0.22, 2.20), hull_mat, bevel=0.05, segments=segs)
    kit.box(parts, 'heavy.aftdeck.plate', kit.ROLE_ARMOUR,
            (0.0, sf.top_y(stations, l * 0.36, 0.0) - 0.04, l * 0.36),
            (1.90, 0.26, 2.40), hull_mat, bevel=0.05, segments=segs)
    if detail >= 3:
        # Twin aft armored exhaust louvers on the stern deck
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'heavy.aft.louver.{tag}', kit.ROLE_RECESS,
                    (side * 0.56, sf.top_y(stations, l * 0.37, 0.0) + 0.08, l * 0.37),
                    (0.46, 0.16, 1.65), hull_mat, bevel=0.02)
