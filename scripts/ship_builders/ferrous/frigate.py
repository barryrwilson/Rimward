"""Ferrous Hegemony Frigate — LINE ESCORT (Pass C hero resculpt).

Bible §4.2 Frigate: "A compact naval capital ship with a stepped command
tower, layered central citadel, rescue-capable ventral hangar, and
rigorously paired batteries. It should be impressive, not gigantic."

Inspired directly by the flagship warship in
docs/FactionExamples/02-ferrous-hegemony-ship.png and aligned to the
ferrous/heavy Pass C benchmark:
  - Monolithic segmented iron naval hull loft (~32.4 u long, beam ~12.8 u,
    height ~9.2 u, ht/len ~0.28, proxy cover >= 99.5%) with deep ventral
    armored keel spine
  - Monumental blunt split-cheek armored prow with bold vertical crimson
    recognition band, brass Ferrous service crest, bow flank crimson bands,
    and recessed amber bow optics
  - Four massive circumferential beveled bulkhead collars dividing the hull
    into crisp armored naval sections
  - Two superfiring heavy twin-barrel dorsal naval turrets ahead of the
    bridge + aft dorsal twin turret + formally aligned bilateral secondary
    broadside battery housings
  - Five-tier stepped pyramidal ziggurat command tower atop a broad layered
    central citadel with glowing amber bridge galleries, crimson collar
    band, dual rangefinder bars, and armored sensor mast
  - Open illuminated starboard rescue hangar bay (deep armored recess with
    warm amber deck illumination and two nested armored rescue craft) plus
    flush ventral rescue airlock and lower-flank rescue panniers
  - Muscular armored midship shoulder sponsons / rib-flares (§G2) + layered
    flank armor strakes, recessed amber deck galleries & bilateral armor ribs
  - Twin armored outboard stern engine nacelles + flat upper-aft thermal
    radiator slabs (§G3) + monumental 6-nozzle (3x2) hollow torus-bezeled
    glowing amber stern drive transom

All parts overlap their host by >= 0.20 u and keep minimum thickness >= 0.10 u
so probe-ship-islands sees ONE 26-connected body at every LOD.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


_BURY = 0.24


def _glow(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _frigate_stations():
    """Twelve-station monolithic Ferrous naval hull loft (-15.85..+15.70)."""
    return [
        sf.fair(-15.85, 2.15, 1.85,  0.04, k=0.26),  # blunt armored prow face
        sf.fair(-14.20, 2.88, 2.22,  0.08, k=0.25),  # prow shoulder
        sf.fair(-11.40, 3.36, 2.42,  0.10, k=0.24),  # forward turret A zone
        sf.fair( -8.40, 3.66, 2.54,  0.12, k=0.24),  # bow/mid bulkhead collar
        sf.fair( -4.20, 3.84, 2.62,  0.12, k=0.24),  # turret B / hangar deck
        sf.fair(  0.00, 3.88, 2.64,  0.12, k=0.24),  # broad central citadel
        sf.fair(  4.20, 3.76, 2.56,  0.10, k=0.24),  # aft citadel base
        sf.fair(  7.80, 3.50, 2.42,  0.08, k=0.24),  # mid/stern bulkhead
        sf.fair( 10.90, 3.16, 2.22,  0.04, k=0.25),  # aft deck / nacelle root
        sf.fair( 13.40, 2.84, 2.02,  0.02, k=0.26),  # engine bulkhead taper
        sf.fair( 14.95, 2.56, 1.88,  0.00, k=0.26),  # pre-transom collar
        sf.fair( 15.70, 2.38, 1.78, -0.01, k=0.26),  # stern drive transom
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
    """Heavy circumferential beveled armored bulkhead collar."""
    hw_s, hh_s, yo_s, _ch = sf.section(stations, z)
    bev = 0.12 if detail >= 2 else 0.05
    segs = 2 if detail >= 3 else 1

    kit.box(parts, name + '.top', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.34, z),
            (max(hw_s * 1.70, 2.4), proud * 1.18 + _BURY, depth),
            hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.keel', kit.ROLE_ARMOUR,
            (0.0, yo_s - hh_s - proud * 0.26, z),
            (max(hw_s * 1.54, 2.2), proud * 1.05 + _BURY, depth),
            hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.34), yo_s, z),
                (proud * 1.18 + _BURY, max(hh_s * 1.56, 1.8), depth),
                hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.seam', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.56),
                (hw_s * 2.04, hh_s * 1.92, max(depth * 0.28, 0.16)), hull_mat)


def _add_naval_turret(parts, glow, name, loc, hull_mat, glow_mat, detail,
                      scale=1.35, dir_z=-1.0, crimson_stripe=True):
    """Heavy twin-barrel naval battleship turret on a circular armored barbette."""
    x, y, z = loc
    s = scale
    bev = 0.07 * s if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1

    barb_r = 0.72 * s
    barb_h = 0.44 * s
    kit.cyl(parts, name + '.battery.barbette', kit.ROLE_HULL,
            (x, y + barb_h * 0.20, z),
            barb_r, barb_h + _BURY, hull_mat,
            rotation=sf.CYL_ALONG_Y, vertices=16 if detail >= 3 else 10)
    if detail >= 2:
        kit.cyl(parts, name + '.battery.ring', kit.ROLE_TRIM,
                (x, y + barb_h * 0.54, z),
                barb_r * 1.05, 0.12 * s, hull_mat,
                rotation=sf.CYL_ALONG_Y, vertices=16 if detail >= 3 else 10)

    hy = y + barb_h * 0.64 + 0.24 * s
    kit.box(parts, name + '.battery.house', kit.ROLE_ARMOUR,
            (x, hy, z - dir_z * 0.08 * s),
            (1.18 * s, 0.52 * s, 1.48 * s), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.battery.brow', kit.ROLE_ARMOUR,
            (x, hy + 0.20 * s, z - dir_z * 0.16 * s),
            (0.92 * s, 0.26 * s, 1.08 * s), hull_mat, bevel=bev * 0.7, segments=segs)
    if crimson_stripe and detail >= 2:
        kit.box(parts, name + '.battery.band', kit.ROLE_ACCENT,
                (x, hy + 0.30 * s, z - dir_z * 0.34 * s),
                (0.94 * s, 0.10 * s, 0.26 * s), hull_mat)

    if detail < 1:
        return

    kit.box(parts, name + '.battery.mantlet', kit.ROLE_RECESS,
            (x, hy + 0.02 * s, z + dir_z * 0.64 * s),
            (0.76 * s, 0.34 * s, 0.34 * s), hull_mat, bevel=0.04 * s)

    b_len = 1.65 * s
    b_rad = max(0.08 * s, 0.07)
    b_verts = 12 if detail >= 3 else 8
    for bx_s, tag in ((-0.22 * s, 'L'), (0.22 * s, 'R')):
        kit.cyl(parts, f'{name}.battery.barrel.{tag}', kit.ROLE_HULL,
                (x + bx_s, hy + 0.03 * s, z + dir_z * (0.72 * s + b_len * 0.42)),
                b_rad, b_len, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=b_verts)
        if detail >= 2:
            kit.cyl(parts, f'{name}.battery.breech.{tag}', kit.ROLE_TRIM,
                    (x + bx_s, hy + 0.03 * s, z + dir_z * 0.84 * s),
                    b_rad * 1.42, 0.34 * s, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=b_verts)
            kit.cyl(parts, f'{name}.battery.muzzle.{tag}', kit.ROLE_TRIM,
                    (x + bx_s, hy + 0.03 * s, z + dir_z * (0.70 * s + b_len * 0.85)),
                    b_rad * 1.28, 0.18 * s, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=b_verts)

    if detail >= 2:
        slit = kit.box(glow, name + '.battery.optic', kit.ROLE_RECESS,
                       (x, hy + 0.28 * s, z + dir_z * 0.30 * s),
                       (0.36 * s, 0.10 * s, 0.12 * s), glow_mat)
        _glow(slit)


def _add_ziggurat_citadel(parts, glow, stations, z_cit, hull_mat, glow_mat, detail):
    """Five-tier stepped pyramidal Ferrous flagship command citadel + mast."""
    y_deck = sf.top_y(stations, z_cit, 0.0)
    bev = 0.09 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1

    # Tier 1: broad armored central citadel base
    t1_h = 1.18
    t1_y = y_deck + t1_h * 0.5 - 0.28
    kit.box(parts, 'frigate.citadel.t1', kit.ROLE_ARMOUR,
            (0.0, t1_y, z_cit),
            (5.40, t1_h, 8.20), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Crimson citadel collar band (named cleanly without 'citadel' substring)
        kit.box(parts, 'frigate.bridge.crimson', kit.ROLE_ACCENT,
                (0.0, t1_y + 0.22, z_cit - 1.55),
                (5.52, 0.28, 0.96), hull_mat)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'frigate.citadel.buttress.{tag}', kit.ROLE_HULL,
                    (side * 2.86, t1_y - 0.08, z_cit + 0.25),
                    (0.86, 0.86, 5.20), hull_mat, bevel=0.06, segments=segs)
            # Tier 1 flank viewport slit strip
            for iz in (-2.40, -1.20, 0.0, 1.20, 2.40):
                w = kit.box(glow, f'frigate.citadel.t1.win.{tag}', kit.ROLE_RECESS,
                            (side * 2.71, t1_y + 0.14, z_cit + iz),
                            (0.14, 0.12, 0.36), glow_mat)
                _glow(w)

    if detail < 1:
        return

    # Tier 2: armored operations deck
    t2_h = 0.92
    t2_y = t1_y + t1_h * 0.5 + t2_h * 0.5 - 0.18
    t2_z = z_cit + 0.55
    kit.box(parts, 'frigate.citadel.t2', kit.ROLE_ARMOUR,
            (0.0, t2_y, t2_z),
            (4.10, t2_h, 5.65), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, 'frigate.citadel.t2.visor', kit.ROLE_RECESS,
                (0.0, t2_y + 0.06, t2_z - 2.78),
                (3.10, 0.26, 0.22), hull_mat)
        for ix in (-1.05, -0.52, 0.0, 0.52, 1.05):
            w = kit.box(glow, 'frigate.citadel.t2.win', kit.ROLE_RECESS,
                        (ix, t2_y + 0.06, t2_z - 2.82),
                        (0.30, 0.12, 0.14), glow_mat)
            _glow(w)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            for iz in (-1.60, -0.80, 0.0, 0.80, 1.60):
                sw = kit.box(glow, f'frigate.citadel.t2.swin.{tag}', kit.ROLE_RECESS,
                             (side * 2.04, t2_y + 0.06, t2_z + iz),
                             (0.14, 0.12, 0.34), glow_mat)
                _glow(sw)

    # Tier 3: flagship command bridge
    t3_h = 0.82
    t3_y = t2_y + t2_h * 0.5 + t3_h * 0.5 - 0.16
    t3_z = t2_z + 0.45
    kit.box(parts, 'frigate.citadel.t3', kit.ROLE_HULL,
            (0.0, t3_y, t3_z),
            (2.85, t3_h, 3.70), hull_mat, bevel=bev * 0.85, segments=segs)
    if detail >= 2:
        kit.box(parts, 'frigate.citadel.t3.visor', kit.ROLE_RECESS,
                (0.0, t3_y + 0.04, t3_z - 1.82),
                (2.15, 0.22, 0.18), hull_mat)
        for ix in (-0.68, -0.22, 0.22, 0.68):
            w = kit.box(glow, 'frigate.citadel.t3.win', kit.ROLE_RECESS,
                        (ix, t3_y + 0.04, t3_z - 1.86),
                        (0.28, 0.11, 0.12), glow_mat)
            _glow(w)
        # Wide fire-control rangefinder bar
        kit.box(parts, 'frigate.citadel.rf.lo', kit.ROLE_TRIM,
                (0.0, t3_y + 0.16, t3_z - 0.35),
                (3.85, 0.24, 0.42), hull_mat, bevel=0.04)

    # Tier 4: armored conning cupola
    t4_h = 0.64
    t4_y = t3_y + t3_h * 0.5 + t4_h * 0.5 - 0.14
    t4_z = t3_z + 0.32
    kit.box(parts, 'frigate.citadel.t4', kit.ROLE_ARMOUR,
            (0.0, t4_y, t4_z),
            (1.78, t4_h, 2.25), hull_mat, bevel=0.06, segments=segs)
    if detail >= 2:
        kit.box(parts, 'frigate.bridge.upper.crimson', kit.ROLE_ACCENT,
                (0.0, t4_y + 0.14, t4_z - 0.20),
                (1.86, 0.14, 0.42), hull_mat)
        slit = kit.box(glow, 'frigate.citadel.t4.slit', kit.ROLE_RECESS,
                       (0.0, t4_y + 0.02, t4_z - 1.12),
                       (1.12, 0.11, 0.14), glow_mat)
        _glow(slit)

    # Tier 5: fleet fire-control director + tall naval radar mast
    t5_h = 0.46
    t5_y = t4_y + t4_h * 0.5 + t5_h * 0.5 - 0.12
    t5_z = t4_z + 0.22
    kit.box(parts, 'frigate.citadel.t5', kit.ROLE_HULL,
            (0.0, t5_y, t5_z),
            (1.06, t5_h, 1.32), hull_mat, bevel=0.05)
    if detail >= 2:
        mast_h = 1.92
        mast_y = t5_y + t5_h * 0.5 + mast_h * 0.5 - 0.16
        kit.box(parts, 'frigate.citadel.mast', kit.ROLE_TRIM,
                (0.0, mast_y, t5_z + 0.14),
                (0.30, mast_h, 0.34), hull_mat, bevel=0.04)
        kit.box(parts, 'frigate.citadel.yardarm.hi', kit.ROLE_TRIM,
                (0.0, mast_y + 0.44, t5_z + 0.14),
                (1.85, 0.14, 0.16), hull_mat)
        kit.box(parts, 'frigate.citadel.yardarm.lo', kit.ROLE_HULL,
                (0.0, mast_y - 0.12, t5_z + 0.14),
                (1.30, 0.18, 0.22), hull_mat)
        beacon = kit.box(glow, 'frigate.citadel.beacon', kit.ROLE_RECESS,
                         (0.0, mast_y + mast_h * 0.5 + 0.02, t5_z + 0.14),
                         (0.18, 0.18, 0.18), glow_mat)
        _glow(beacon)


def _add_armored_sponson(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Muscular battleship shoulder sponson / rib-flare (§G2) + lateral casemate batteries."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.10 if detail >= 2 else 0.05
    segs = 2 if detail >= 3 else 1

    in_w = 1.48
    in_h = 2.08
    in_l = 7.40
    x_in = side * (hw_s + in_w * 0.5 - 0.42)
    kit.box(parts, name + '.shoulder', kit.ROLE_ARMOUR,
            (x_in, yo_s - 0.08, z_center),
            (in_w, in_h, in_l), hull_mat, bevel=bev, segments=segs)

    # Outer stepped armored rib-flare wing-flange (disciplined beam, high proxy cover!)
    out_w = 1.62
    out_h = 0.82
    out_l = 5.10
    x_out = side * (hw_s + in_w - 0.58 + out_w * 0.5)
    kit.box(parts, name + '.rib-flare', kit.ROLE_ARMOUR,
            (x_out, yo_s - 0.14, z_center + 0.35),
            (out_w, out_h, out_l), hull_mat, bevel=bev, segments=segs)

    for gy, gtag in ((0.52, 'upper'), (-0.60, 'lower')):
        kit.box(parts, f'{name}.gusset.{gtag}', kit.ROLE_HULL,
                (side * (hw_s + in_w - 0.26), yo_s + gy, z_center + 0.30),
                (1.36, 0.38, 3.80), hull_mat, bevel=0.05)

    if detail >= 2:
        kit.box(parts, name + '.crimson', kit.ROLE_ACCENT,
                (side * (hw_s + in_w - 0.40), yo_s + 0.44, z_center - 0.70),
                (0.20, 0.32, 4.90), hull_mat)
        for i in range(5 if detail >= 3 else 3):
            rz = z_center - 1.50 + i * (0.92 if detail >= 3 else 1.85)
            kit.box(parts, f'{name}.rib.{i}', kit.ROLE_TRIM,
                    (x_out, yo_s - 0.14, rz),
                    (out_w + 0.18, out_h + 0.16, 0.24), hull_mat, bevel=0.035)
        # Forward casemate heavy twin cannons on shoulder front
        gz = z_center - in_l * 0.5 + 0.26
        gx = side * (hw_s + in_w * 0.38)
        kit.box(parts, name + '.battery.casemate', kit.ROLE_RECESS,
                (gx, yo_s - 0.08, gz),
                (0.84, 0.74, 0.92), hull_mat, bevel=0.05)
        for dy, dtag in ((0.16, 'hi'), (-0.16, 'lo')):
            kit.cyl(parts, f'{name}.battery.gun.{dtag}', kit.ROLE_HULL,
                    (gx, yo_s - 0.08 + dy, gz - 0.92),
                    0.09, 1.65, hull_mat, rotation=sf.CYL_ALONG_Z,
                    vertices=10 if detail >= 3 else 8)
            kit.cyl(parts, f'{name}.battery.muzzle.{dtag}', kit.ROLE_TRIM,
                    (gx, yo_s - 0.08 + dy, gz - 1.58),
                    0.115, 0.20, hull_mat, rotation=sf.CYL_ALONG_Z,
                    vertices=10 if detail >= 3 else 8)
        x_tip = side * (hw_s + in_w - 0.58 + out_w - 0.08)
        kit.box(parts, name + '.tipcap', kit.ROLE_TRIM,
                (x_tip, yo_s - 0.14, z_center + 0.35),
                (0.28, 0.62, 4.10), hull_mat, bevel=0.045)
        lamp = kit.box(glow, name + '.navigation-light', kit.ROLE_RECESS,
                       (x_tip + side * 0.08, yo_s - 0.14, z_center - 1.25),
                       (0.16, 0.16, 0.28), glow_mat)
        _glow(lamp)


def _add_open_hangar_bay(parts, glow, stations, z_hang, hull_mat, glow_mat, detail):
    """Illuminated starboard open rescue hangar bay with nested craft (Concept Art!)."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_hang)
    bev = 0.08 if detail >= 2 else 0.04
    segs = 2 if detail >= 3 else 1

    bay_l = 5.00
    bay_h = 1.85
    bay_d = 1.45
    y_bay = yo_s - 0.18
    x_well = hw_s - bay_d * 0.35

    # Deep dark recessed hangar interior bay
    kit.box(parts, 'frigate.hangar.well', kit.ROLE_RECESS,
            (x_well, y_bay, z_hang),
            (bay_d, bay_h, bay_l), hull_mat)
    # Heavy armored upper brow, lower flight deck sill, and fore/aft jambs
    kit.box(parts, 'frigate.hangar.brow', kit.ROLE_ARMOUR,
            (hw_s + 0.12, y_bay + bay_h * 0.5 + 0.22, z_hang),
            (0.95, 0.56, bay_l + 0.85), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, 'frigate.hangar.deck', kit.ROLE_ARMOUR,
            (hw_s + 0.18, y_bay - bay_h * 0.5 - 0.18, z_hang),
            (1.10, 0.48, bay_l + 0.85), hull_mat, bevel=bev, segments=segs)
    for dz, jtag in ((-bay_l * 0.5 - 0.22, 'fore'), (bay_l * 0.5 + 0.22, 'aft')):
        kit.box(parts, f'frigate.hangar.jamb.{jtag}', kit.ROLE_ARMOUR,
                (hw_s + 0.12, y_bay, z_hang + dz),
                (0.92, bay_h + 0.72, 0.62), hull_mat, bevel=bev, segments=segs)

    if detail < 2:
        return

    # Warm amber interior bay ceiling & deck guide illumination strips
    for iz in (-1.65, 0.0, 1.65):
        cl = kit.box(glow, 'frigate.hangar.light.hi', kit.ROLE_RECESS,
                     (hw_s + 0.16, y_bay + bay_h * 0.5 - 0.06, z_hang + iz),
                     (0.28, 0.12, 0.92), glow_mat)
        _glow(cl)
    # Two visible nested armored rescue/picket craft seated solidly on flight deck
    y_craft = y_bay - bay_h * 0.5 + 0.28
    for ci, dz in enumerate((-1.15, 1.15)):
        kit.box(parts, f'frigate.hangar.craft.{ci}.hull', kit.ROLE_TRIM,
                (hw_s + 0.14, y_craft, z_hang + dz),
                (0.72, 0.42, 1.58), hull_mat, bevel=0.05)
        kit.box(parts, f'frigate.hangar.craft.{ci}.cab', kit.ROLE_ARMOUR,
                (hw_s + 0.10, y_craft + 0.22, z_hang + dz + 0.12),
                (0.46, 0.22, 0.84), hull_mat, bevel=0.03)
    # Approach guide beacons on hangar fore/aft jambs
    for dz, btag in ((-bay_l * 0.5 - 0.22, 'fore'), (bay_l * 0.5 + 0.22, 'aft')):
        bcn = kit.box(glow, f'frigate.navigation-light.hangar.{btag}', kit.ROLE_RECESS,
                      (hw_s + 0.56, y_bay, z_hang + dz),
                      (0.14, 0.22, 0.16), glow_mat)
        _glow(bcn)


def _add_stern_nacelle(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Armored outboard stern engine nacelle with hollow torus-bezeled amber nozzle."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.10 if detail >= 2 else 0.05
    segs = 2 if detail >= 3 else 1

    nac_w = 1.65
    nac_h = 1.72
    nac_l = 5.45
    x_nac = side * (hw_s + 0.92)
    y_nac = yo_s - 0.10

    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (side * (hw_s + 0.24), y_nac, z_center),
            (1.65, 1.24, 3.85), hull_mat, bevel=0.06)
    kit.box(parts, name + '.body', kit.ROLE_ARMOUR,
            (x_nac, y_nac, z_center),
            (nac_w, nac_h, nac_l), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.intake', kit.ROLE_HULL,
            (x_nac, y_nac, z_center - nac_l * 0.46),
            (nac_w * 0.84, nac_h * 0.82, 0.88), hull_mat, bevel=bev * 0.8)

    if detail >= 2:
        for i, dz in enumerate((-1.45, 0.05, 1.55)):
            kit.box(parts, f'{name}.collar.{i}', kit.ROLE_TRIM,
                    (x_nac, y_nac, z_center + dz),
                    (nac_w + 0.18, nac_h + 0.18, 0.34), hull_mat, bevel=0.04)
        kit.box(parts, name + '.vent', kit.ROLE_RECESS,
                (x_nac + side * (nac_w * 0.48), y_nac, z_center - 0.10),
                (0.18, 0.78, 2.55), hull_mat)

    z_aft = z_center + nac_l * 0.5
    kit.cyl(parts, name + '.nozzle', kit.ROLE_RECESS,
            (x_nac, y_nac, z_aft + 0.06),
            0.62, 0.48, hull_mat, rotation=sf.CYL_ALONG_Z,
            vertices=16 if detail >= 3 else 10)
    kit.torus(parts, name + '.nozzle.lip', kit.ROLE_TRIM,
              (x_nac, y_nac, z_aft + 0.32),
              0.58, 0.11, hull_mat, rotation=sf.CYL_ALONG_Z)
    ex = kit.cyl(glow, name + '.exhaust', kit.ROLE_RECESS,
                 (x_nac, y_nac, z_aft + 0.28),
                 0.49, 0.18, glow_mat, rotation=sf.CYL_ALONG_Z,
                 vertices=14 if detail >= 3 else 8)
    _glow(ex)


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the resculpted Ferrous Hegemony line escort (frigate class)."""
    _ = (l, b, h)
    stations = _frigate_stations()

    z_nose = -15.85
    z_stern = 15.70
    bev = 0.11 if detail >= 2 else 0.05
    segs = 2 if detail >= 3 else 1

    # ── 1. Monolithic armored naval hull loft + ventral keel (detail 0+) ───
    kit.hull_loft(parts, 'frigate.hull', kit.ROLE_HULL, stations, hull_mat)

    kit.box(parts, 'frigate.keel.spine', kit.ROLE_HULL,
            (0.0, -2.42, 0.20),
            (2.55, 0.96, 26.20), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, 'frigate.keel.rib', kit.ROLE_ARMOUR,
                (0.0, -2.76, -0.50),
                (1.42, 0.52, 20.40), hull_mat, bevel=0.07)

    # ── 2. Blunt split-cheek battleship prow + crimson band + gold crest ───
    _nhw, _nhh, n_yo, _nch = sf.section(stations, z_nose)
    prow_z = z_nose + 1.85
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'frigate.prow.cheek.{tag}', kit.ROLE_ARMOUR,
                (side * 1.44, n_yo + 0.08, prow_z),
                (1.88, 3.85, 4.95), hull_mat, bevel=0.20, segments=segs)
    kit.box(parts, 'frigate.prow.core', kit.ROLE_RECESS,
            (0.0, n_yo - 0.04, prow_z - 0.12),
            (1.46, 3.35, 4.65), hull_mat, bevel=0.08)
    kit.box(parts, 'frigate.prow.chin', kit.ROLE_ARMOUR,
            (0.0, n_yo - 1.56, prow_z - 0.10),
            (3.75, 0.88, 4.30), hull_mat, bevel=0.14, segments=segs)

    # Bold vertical crimson recognition band + gold/brass service crest
    prow_face_z = prow_z - 2.46
    kit.box(parts, 'frigate.nose.crimson', kit.ROLE_ACCENT,
            (0.0, n_yo + 0.18, prow_face_z + 0.08),
            (0.96, 2.95, 0.36), hull_mat, bevel=0.06)
    kit.box(parts, 'frigate.nose.crest', kit.ROLE_TRIM,
            (0.0, n_yo + 0.72, prow_face_z - 0.06),
            (0.46, 0.68, 0.20), hull_mat, bevel=0.04)
    if detail >= 2:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            opt = kit.box(glow, f'frigate.prow.optic.{tag}', kit.ROLE_RECESS,
                          (side * 1.24, n_yo - 0.78, prow_face_z + 0.04),
                          (0.36, 0.16, 0.18), glow_mat)
            _glow(opt)

    # ── 3. Central 6-nozzle (3x2) hollow-bezeled stern drive transom ───────
    d_hw, d_hh, d_yo, _d_ch = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'frigate.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern),
                  max(d_hw * 0.88, 1.40), max(d_hh * 0.80, 1.05),
                  nozzles=6, depth=0.82, detail=detail)

    if detail < 1:
        return

    # ── 4. Four circumferential armored bulkhead collars ───────────────────
    _add_collar(parts, 'frigate.collar.bow', stations, -8.50, 1.18, 0.42, hull_mat, detail)
    _add_collar(parts, 'frigate.collar.foremid', stations, -1.35, 1.04, 0.36, hull_mat, detail)
    _add_collar(parts, 'frigate.collar.aftmid', stations, 4.60, 1.04, 0.36, hull_mat, detail)
    _add_collar(parts, 'frigate.collar.stern', stations, 9.60, 1.18, 0.42, hull_mat, detail)

    # ── 5. Muscular armored shoulder sponsons / rib-flares (§G2) ───────────
    # Port sponson at midship; starboard sponson aft of the open rescue hangar
    # bay so the illuminated bay mouth stays 100% unobstructed.
    _add_armored_sponson(parts, glow, 'frigate.sponson.port',
                         stations, -4.55, -1.0, hull_mat, glow_mat, detail)
    _add_armored_sponson(parts, glow, 'frigate.sponson.stbd',
                         stations, 5.10, 1.0, hull_mat, glow_mat, detail)
    # Matching symmetrical lower-aft flank sponson on port for balance
    _add_armored_sponson(parts, glow, 'frigate.sponson.aft.port',
                         stations, 5.10, -1.0, hull_mat, glow_mat, detail)

    # ── 6. Open illuminated starboard rescue hangar bay (Concept Art!) ─────
    _add_open_hangar_bay(parts, glow, stations, -4.55, hull_mat, glow_mat, detail)

    # ── 7. Five-tier stepped pyramidal ziggurat command tower ──────────────
    _add_ziggurat_citadel(parts, glow, stations, 1.45, hull_mat, glow_mat, detail)

    # ── 8. Superfiring forward heavy twin-barrel turrets (A & B) + aft C ───
    z_ta = -10.45
    _add_naval_turret(parts, glow, 'frigate.turret.A',
                      (0.0, sf.top_y(stations, z_ta, 0.0), z_ta),
                      hull_mat, glow_mat, detail, scale=1.32, dir_z=-1.0)

    z_tb = -6.15
    y_tb = sf.top_y(stations, z_tb, 0.0)
    kit.box(parts, 'frigate.turret.B.plinth', kit.ROLE_ARMOUR,
            (0.0, y_tb + 0.28, z_tb + 0.24),
            (2.85, 0.78, 3.20), hull_mat, bevel=0.08, segments=segs)
    _add_naval_turret(parts, glow, 'frigate.turret.B',
                      (0.0, y_tb + 0.62, z_tb),
                      hull_mat, glow_mat, detail, scale=1.42, dir_z=-1.0)

    # Aft defensive dorsal twin-barrel turret C facing stern (+Z)
    z_tc = 9.45
    _add_naval_turret(parts, glow, 'frigate.turret.C',
                      (0.0, sf.top_y(stations, z_tc, 0.0), z_tc),
                      hull_mat, glow_mat, detail, scale=1.18, dir_z=1.0)

    # ── 9. Twin outboard armored stern engine nacelles + flat radiators ────
    z_nac = 12.15
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_stern_nacelle(parts, glow, f'frigate.nacelle.{tag}',
                           stations, z_nac, side, hull_mat, glow_mat, detail)

    z_rad = 12.60
    y_rad = sf.top_y(stations, z_rad, 0.0) - 0.18
    fx_rad = _min_flank(stations, z_rad - 2.0, z_rad + 2.0, y_rad)
    if fx_rad > 0.0:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.radiator(parts, f'frigate.radiator.{tag}', hull_mat,
                        (side * (fx_rad + 1.45), y_rad + 0.18, z_rad),
                        (3.30, 0.20, 4.35), detail=detail)

    # ── 10. Ventral rescue hangar airlock + lower-flank rescue panniers ────
    z_air = -4.25
    y_bot = sf.bottom_y(stations, z_air, 0.0)
    kit.box(parts, 'frigate.rescue.bay.collar', kit.ROLE_ARMOUR,
            (0.0, y_bot - 0.10, z_air),
            (2.40, 0.68, 3.40), hull_mat, bevel=0.08, segments=segs)
    kit.box(parts, 'frigate.rescue.bay.well', kit.ROLE_RECESS,
            (0.0, y_bot - 0.36, z_air),
            (1.68, 0.34, 2.45), hull_mat)
    if detail >= 2:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            rl = kit.box(glow, f'frigate.rescue.bay.lamp.{tag}', kit.ROLE_RECESS,
                         (side * 0.96, y_bot - 0.36, z_air),
                         (0.16, 0.14, 0.56), glow_mat)
            _glow(rl)

    z_pan = 1.65
    _phw, phh, pyo, _pch = sf.section(stations, z_pan)
    y_pan = pyo - phh * 0.42
    fx_pan = _min_flank(stations, z_pan - 0.70, z_pan + 0.70, y_pan, samples=5)
    if fx_pan > 0.0:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.rescue_pannier(parts, glow, f'frigate.rescue.{tag}',
                              hull_mat, glow_mat,
                              (side * (fx_pan + 0.14), y_pan, z_pan), detail=detail)

    if detail < 2:
        return

    # ── 11. Bow flank armor strakes, crimson bands, secondary rails & ribs ─
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Forward upper/lower stepped armor strakes + crimson flank stripe
        z_bs = -11.40
        fx_bs = _min_flank(stations, z_bs - 1.9, z_bs + 1.9, 0.12, samples=5)
        if fx_bs > 0.0:
            kit.box(parts, f'frigate.bow.strake.hi.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_bs + 0.14), 0.92, z_bs),
                    (0.56, 0.76, 4.65), hull_mat, bevel=0.07, segments=segs)
            kit.box(parts, f'frigate.bow.strake.lo.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_bs + 0.14), -0.68, z_bs),
                    (0.56, 0.76, 4.65), hull_mat, bevel=0.07, segments=segs)
            kit.box(parts, f'frigate.bow.band.{tag}', kit.ROLE_ACCENT,
                    (side * (fx_bs + 0.26), 0.12, z_bs - 0.15),
                    (0.22, 0.30, 3.95), hull_mat)

        # Midship deckhouse observation gallery recess + glowing amber viewports
        z_gal = 1.15
        fx_gal = _min_flank(stations, z_gal - 2.4, z_gal + 2.4, 0.24, samples=5)
        if fx_gal > 0.0:
            kit.box(parts, f'frigate.gallery.recess.{tag}', kit.ROLE_RECESS,
                    (side * (fx_gal + 0.04), 0.28, z_gal),
                    (0.32, 0.82, 4.85), hull_mat)
            kit.box(parts, f'frigate.gallery.brow.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_gal + 0.16), 0.82, z_gal),
                    (0.48, 0.36, 5.10), hull_mat, bevel=0.05)
            kit.box(parts, f'frigate.gallery.sill.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_gal + 0.16), -0.26, z_gal),
                    (0.48, 0.34, 5.10), hull_mat, bevel=0.05)
            n_win = 8 if detail >= 3 else 4
            for wi in range(n_win):
                wz = z_gal - 1.95 + wi * (3.90 / max(n_win - 1, 1))
                w = kit.box(glow, f'frigate.gallery.win.{tag}.{wi}', kit.ROLE_RECESS,
                            (side * (fx_gal + 0.18), 0.28, wz),
                            (0.16, 0.14, 0.30), glow_mat)
                _glow(w)

        # Paired dorsal point-defense secondary battery rails flanking foredeck
        z_pd = -8.35
        y_pd = sf.top_y(stations, z_pd, 2.05)
        n_pd = 3 if detail >= 3 else 2
        for pi in range(n_pd):
            pz = z_pd - 1.75 + pi * (3.50 / max(n_pd - 1, 1))
            kit.box(parts, f'frigate.battery.pd.{tag}.{pi}', kit.ROLE_ARMOUR,
                    (side * 2.18, y_pd + 0.18, pz),
                    (0.68, 0.42, 0.86), hull_mat, bevel=0.04)
            kit.cyl(parts, f'frigate.battery.pd.gun.{tag}.{pi}', kit.ROLE_HULL,
                    (side * 2.18, y_pd + 0.22, pz - 0.62),
                    0.065, 0.82, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=8)

        # Bilateral armor rib blocks along upper deck chamfer (§G6 cadence)
        n_ribs = 16 if detail >= 3 else 8
        for ri in range(n_ribs):
            rz = -10.8 + ri * (20.4 / max(n_ribs - 1, 1))
            y_top = sf.top_y(stations, rz, 0.0)
            fh = sf.flat_half(stations, rz)
            kit.box(parts, f'frigate.deckrib.{tag}.{ri}', kit.ROLE_ARMOUR,
                    (side * max(fh - 0.08, 1.15), y_top - 0.06, rz),
                    (0.48, 0.34, 0.34), hull_mat, bevel=0.04)

    # Dorsal deck armor plates + aft exhaust louvers
    kit.box(parts, 'frigate.foredeck.plate', kit.ROLE_ARMOUR,
            (0.0, sf.top_y(stations, -12.6, 0.0) - 0.06, -12.6),
            (3.40, 0.32, 3.60), hull_mat, bevel=0.07, segments=segs)
    kit.box(parts, 'frigate.aftdeck.plate', kit.ROLE_ARMOUR,
            (0.0, sf.top_y(stations, 12.6, 0.0) - 0.06, 12.6),
            (3.20, 0.36, 4.20), hull_mat, bevel=0.07, segments=segs)
    if detail >= 3:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'frigate.aft.louver.{tag}', kit.ROLE_RECESS,
                    (side * 0.92, sf.top_y(stations, 12.7, 0.0) + 0.12, 12.7),
                    (0.72, 0.22, 2.85), hull_mat, bevel=0.03)
