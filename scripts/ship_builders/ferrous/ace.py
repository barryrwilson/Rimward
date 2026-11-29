"""Ferrous Hegemony Ace — HONOR INTERCEPTOR (Pass C hero resculpt).

Bible §4.2 Ace: "A sharpened, immaculate development of the picket with
a longer prow, larger paired drives, a single crimson centerline band,
and formal recognition plates."

Pass C resculpt matching docs/FactionExamples/02-ferrous-hegemony-ship.png
and the ferrous/heavy benchmark:
  - Longer, sharper faceted iron wedge hull loft (~7.6 u long, ht/len ~0.24)
    giving unmistakable interceptor speed while remaining pure Ferrous mass
  - Extended reinforced split-cheek lance prow with chin armor and a single
    immaculate proud crimson centerline recognition band running fore-to-mid
  - Formal brass honor recognition plates on the forward hull shoulders
    (with starboard senior service honor crest)
  - Sleek low-profile stepped armored cockpit canopy with recessed amber
    visor slit and swept dorsal spine fairing
  - Paired formally aligned long-barrel forward rail-cannons in chamfered
    shoulder shrouds
  - Swept armored shoulder rib-flares (§G2 outline-breaker) with trim ribs
    and wingtip nav markers
  - Oversized paired lateral armored stern engine nacelles with oversized
    hollow torus-bezeled glowing amber drive nozzles flanking a 2-nozzle
    central drive transom
  - Tucked aft-flank rescue panniers preserving the fleet's rescue doctrine

All parts overlap their host by >= 0.14 u and keep minimum thickness >= 0.08 u
so probe-ship-islands sees ONE 26-connected body at every LOD.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


_BURY = 0.14


def _glow(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _ace_stations():
    """Nine-station sharpened, longer-prowed interceptor wedge loft (-3.76..+3.46)."""
    return [
        sf.fair(-3.76, 0.36, 0.30,  0.00, k=0.26),  # sharpened blunt lance tip
        sf.fair(-2.95, 0.62, 0.42,  0.02, k=0.25),  # long prow bevel
        sf.fair(-1.95, 0.88, 0.52,  0.04, k=0.24),  # forward cannon shoulder
        sf.fair(-0.80, 1.06, 0.58,  0.04, k=0.24),  # cockpit midship core
        sf.fair( 0.40, 1.12, 0.58,  0.03, k=0.24),  # broad rib-flare waist
        sf.fair( 1.50, 1.04, 0.54,  0.01, k=0.24),  # aft engineering taper
        sf.fair( 2.35, 0.94, 0.50,  0.00, k=0.26),  # oversized nacelle root
        sf.fair( 3.05, 0.84, 0.46, -0.01, k=0.26),  # pre-transom collar
        sf.fair( 3.46, 0.76, 0.42, -0.01, k=0.26),  # stern transom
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
    """Circumferential beveled armored bulkhead ring."""
    hw_s, hh_s, yo_s, _ch = sf.section(stations, z)
    bev = 0.045 if detail >= 2 else 0.02
    segs = 2 if detail >= 3 else 1

    kit.box(parts, name + '.top', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.28, z),
            (max(hw_s * 1.66, 0.68), proud + _BURY, depth),
            hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.keel', kit.ROLE_ARMOUR,
            (0.0, yo_s - hh_s - proud * 0.20, z),
            (max(hw_s * 1.48, 0.60), proud * 0.90 + _BURY, depth),
            hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.28), yo_s, z),
                (proud + _BURY, max(hh_s * 1.50, 0.50), depth),
                hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.seam', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.54),
                (hw_s * 2.04, hh_s * 1.88, max(depth * 0.30, 0.10)), hull_mat)


def _add_oversized_nacelle(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Oversized armored interceptor drive nacelle with hollow glowing nozzle."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.055 if detail >= 2 else 0.025
    segs = 2 if detail >= 3 else 1

    nac_w = 0.72
    nac_h = 0.76
    nac_l = 2.48
    x_nac = side * (hw_s + 0.42)
    y_nac = yo_s - 0.02

    # Thick armored structural pylon bridging hull to oversized drive pod
    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (side * (hw_s + 0.10), y_nac, z_center),
            (0.76, 0.52, 1.72), hull_mat, bevel=0.035)
    # Main beveled armored nacelle cowling
    kit.box(parts, name + '.body', kit.ROLE_ARMOUR,
            (x_nac, y_nac, z_center),
            (nac_w, nac_h, nac_l), hull_mat, bevel=bev, segments=segs)
    # Tapered forward intake shroud + inner recess
    kit.box(parts, name + '.intake', kit.ROLE_HULL,
            (x_nac, y_nac, z_center - nac_l * 0.46),
            (nac_w * 0.84, nac_h * 0.80, 0.44), hull_mat, bevel=0.035)
    if detail >= 2:
        kit.box(parts, name + '.intake.well', kit.ROLE_RECESS,
                (x_nac, y_nac, z_center - nac_l * 0.52),
                (nac_w * 0.56, nac_h * 0.52, 0.18), hull_mat)
        for i, dz in enumerate((-0.68, 0.04, 0.74)):
            kit.box(parts, f'{name}.collar.{i}', kit.ROLE_TRIM,
                    (x_nac, y_nac, z_center + dz),
                    (nac_w + 0.10, nac_h + 0.10, 0.16), hull_mat, bevel=0.025)
        kit.box(parts, name + '.vent', kit.ROLE_RECESS,
                (x_nac + side * (nac_w * 0.48), y_nac, z_center - 0.06),
                (0.12, 0.34, 1.15), hull_mat)

    # Oversized hollow armored torus nozzle + proud glowing amber core
    z_aft = z_center + nac_l * 0.5
    kit.cyl(parts, name + '.nozzle', kit.ROLE_RECESS,
            (x_nac, y_nac, z_aft + 0.04),
            0.30, 0.28, hull_mat, rotation=sf.CYL_ALONG_Z,
            vertices=16 if detail >= 3 else 10)
    kit.torus(parts, name + '.nozzle.lip', kit.ROLE_TRIM,
              (x_nac, y_nac, z_aft + 0.18),
              0.275, 0.058, hull_mat, rotation=sf.CYL_ALONG_Z)
    ex = kit.cyl(glow, name + '.exhaust', kit.ROLE_RECESS,
                 (x_nac, y_nac, z_aft + 0.16),
                 0.22, 0.11, glow_mat, rotation=sf.CYL_ALONG_Z,
                 vertices=14 if detail >= 3 else 8)
    _glow(ex)


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the resculpted Ferrous Hegemony honor interceptor (ace class)."""
    _ = (l, b, h)
    stations = _ace_stations()

    z_nose = -3.76
    z_bow = -1.85
    z_mid = 1.55
    z_stern = 3.46
    bev = 0.05 if detail >= 2 else 0.025
    segs = 2 if detail >= 3 else 1

    # ── 1. Sharpened armored wedge hull core + ventral keel (detail 0+) ────
    kit.hull_loft(parts, 'ace.hull', kit.ROLE_HULL, stations, hull_mat)

    kit.box(parts, 'ace.keel.spine', kit.ROLE_HULL,
            (0.0, -0.52, 0.05),
            (0.76, 0.26, 5.80), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, 'ace.keel.blade', kit.ROLE_ARMOUR,
                (0.0, -0.62, -0.35),
                (0.40, 0.14, 4.40), hull_mat, bevel=0.025)

    # ── 2. Sharpened split-cheek lance prow + single crimson centerline ────
    _nhw, _nhh, n_yo, _nch = sf.section(stations, z_nose)
    prow_z = z_nose + 0.72
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'ace.prow.cheek.{tag}', kit.ROLE_ARMOUR,
                (side * 0.34, n_yo + 0.02, prow_z),
                (0.46, 0.76, 1.62), hull_mat, bevel=0.065, segments=segs)
    kit.box(parts, 'ace.prow.core', kit.ROLE_RECESS,
            (0.0, n_yo - 0.01, prow_z - 0.06),
            (0.36, 0.64, 1.54), hull_mat, bevel=0.03)
    kit.box(parts, 'ace.prow.chin', kit.ROLE_ARMOUR,
            (0.0, n_yo - 0.32, prow_z - 0.04),
            (0.84, 0.22, 1.42), hull_mat, bevel=0.04, segments=segs)

    # Single immaculate crimson centerline recognition band (Bible §4.2 Ace!)
    # Stepped flush along the sloped lance foredeck from prow face to cockpit
    prow_face_z = prow_z - 0.80
    kit.box(parts, 'ace.centerline.nose.crimson', kit.ROLE_ACCENT,
            (0.0, n_yo + 0.05, prow_face_z + 0.04),
            (0.22, 0.60, 0.16), hull_mat, bevel=0.02)
    kit.box(parts, 'ace.centerline.fore.crimson', kit.ROLE_ACCENT,
            (0.0, sf.top_y(stations, -2.92, 0.0) - 0.02, -2.92),
            (0.24, 0.14, 1.38), hull_mat, bevel=0.02, segments=segs)
    kit.box(parts, 'ace.centerline.mid.crimson', kit.ROLE_ACCENT,
            (0.0, sf.top_y(stations, -1.72, 0.0) - 0.01, -1.72),
            (0.26, 0.14, 1.38), hull_mat, bevel=0.02, segments=segs)
    kit.box(parts, 'ace.nose.crest', kit.ROLE_TRIM,
            (0.0, n_yo + 0.18, prow_face_z - 0.03),
            (0.14, 0.20, 0.10), hull_mat, bevel=0.02)

    # ── 3. Central 2-nozzle stern drive face (detail 0+) ───────────────────
    d_hw, d_hh, d_yo, _d_ch = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'ace.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern),
                  max(d_hw * 0.90, 0.56), max(d_hh * 0.84, 0.34),
                  nozzles=2, depth=0.48, detail=detail)

    if detail < 1:
        return

    # ── 4. Circumferential armored bulkhead collars ────────────────────────
    _add_collar(parts, 'ace.collar.bow', stations, z_bow, 0.34, 0.12, hull_mat, detail)
    _add_collar(parts, 'ace.collar.stern', stations, z_mid, 0.36, 0.14, hull_mat, detail)

    # ── 5. Oversized paired lateral stern engine nacelles (Bible §4.2) ─────
    z_nac = 2.38
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_oversized_nacelle(parts, glow, f'ace.nacelle.{tag}',
                               stations, z_nac, side, hull_mat, glow_mat, detail)

    # ── 6. Swept armored shoulder rib-flares (§G2 outline-breaker) ─────────
    z_fl = 0.12
    fl_hw, _fl_hh, fl_yo, _fl_ch = sf.section(stations, z_fl)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'ace.shoulder.{tag}', kit.ROLE_ARMOUR,
                (side * (fl_hw + 0.16), fl_yo - 0.02, z_fl - 0.15),
                (0.54, 0.58, 2.55), hull_mat, bevel=bev, segments=segs)
        kit.box(parts, f'ace.rib-flare.{tag}', kit.ROLE_ARMOUR,
                (side * (fl_hw + 0.48), fl_yo - 0.04, z_fl + 0.15),
                (0.56, 0.26, 1.78), hull_mat, bevel=0.04, segments=segs)
        if detail >= 2:
            for ri, dz in enumerate((-0.48, 0.08, 0.64)):
                kit.box(parts, f'ace.flare.rib.{tag}.{ri}', kit.ROLE_TRIM,
                        (side * (fl_hw + 0.48), fl_yo - 0.04, z_fl + dz),
                        (0.62, 0.32, 0.12), hull_mat, bevel=0.02)
            lamp = kit.box(glow, f'ace.navigation-light.{tag}', kit.ROLE_RECESS,
                           (side * (fl_hw + 0.76), fl_yo - 0.04, z_fl - 0.54),
                           (0.10, 0.10, 0.16), glow_mat)
            _glow(lamp)

    # ── 7. Sleek stepped armored interceptor cockpit & dorsal spine ────────
    z_cab = -0.05
    y_deck = sf.top_y(stations, z_cab, 0.0)
    t1_h = 0.38
    t1_y = y_deck + t1_h * 0.5 - 0.12
    kit.box(parts, 'ace.citadel.t1', kit.ROLE_ARMOUR,
            (0.0, t1_y, z_cab + 0.20),
            (1.32, t1_h, 2.65), hull_mat, bevel=0.045, segments=segs)

    t2_h = 0.28
    t2_y = t1_y + t1_h * 0.5 + t2_h * 0.5 - 0.08
    t2_z = z_cab + 0.12
    kit.box(parts, 'ace.citadel.t2', kit.ROLE_HULL,
            (0.0, t2_y, t2_z),
            (0.84, t2_h, 1.56), hull_mat, bevel=0.04, segments=segs)
    # Sleek dorsal ridge trailing toward the stern transom
    kit.box(parts, 'ace.spine.aft', kit.ROLE_ARMOUR,
            (0.0, t1_y + 0.14, 1.75),
            (0.64, 0.26, 2.35), hull_mat, bevel=0.04, segments=segs)

    if detail >= 2:
        # Narrow armored amber visor slit on canopy front + flank slits
        kit.box(parts, 'ace.canopy.visor', kit.ROLE_RECESS,
                (0.0, t2_y + 0.01, t2_z - 0.76),
                (0.66, 0.12, 0.14), hull_mat)
        for ix in (-0.18, 0.0, 0.18):
            w = kit.box(glow, 'ace.canopy.win', kit.ROLE_RECESS,
                        (ix, t2_y + 0.01, t2_z - 0.79),
                        (0.15, 0.08, 0.10), glow_mat)
            _glow(w)
        # Compact interceptor telemetry fin / sensor crest on aft canopy
        kit.box(parts, 'ace.citadel.crest', kit.ROLE_TRIM,
                (0.0, t2_y + t2_h * 0.5 + 0.14, t2_z + 0.42),
                (0.16, 0.34, 0.58), hull_mat, bevel=0.025)

    # ── 8. Paired formally aligned long-barrel forward rail-cannons ────────
    z_gun = -1.12
    y_gun = sf.top_y(stations, z_gun, 0.52)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        gx = side * 0.56
        kit.box(parts, f'ace.battery.shroud.{tag}', kit.ROLE_ARMOUR,
                (gx, y_gun + 0.04, z_gun),
                (0.36, 0.24, 0.92), hull_mat, bevel=0.035, segments=segs)
        kit.box(parts, f'ace.battery.breech.{tag}', kit.ROLE_RECESS,
                (gx, y_gun + 0.06, z_gun - 0.44),
                (0.24, 0.16, 0.22), hull_mat)
        kit.cyl(parts, f'ace.battery.barrel.{tag}', kit.ROLE_HULL,
                (gx, y_gun + 0.06, z_gun - 0.96),
                0.052, 1.12, hull_mat, rotation=sf.CYL_ALONG_Z,
                vertices=10 if detail >= 3 else 8)
        if detail >= 2:
            kit.cyl(parts, f'ace.battery.muzzle.{tag}', kit.ROLE_TRIM,
                    (gx, y_gun + 0.06, z_gun - 1.42),
                    0.070, 0.14, hull_mat, rotation=sf.CYL_ALONG_Z,
                    vertices=10 if detail >= 3 else 8)

    # ── 9. Formal brass recognition plates (Bible §4.2 Ace!) ───────────────
    z_hon = -1.95
    hon_hw, _hon_hh, hon_yo, _hon_ch = sf.section(stations, z_hon)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'ace.recognition.plate.{tag}', kit.ROLE_TRIM,
                (side * (hon_hw + 0.04), hon_yo + 0.08, z_hon),
                (0.16, 0.24, 0.96), hull_mat, bevel=0.025)
    # Senior starboard service honor plate (the single deliberate functional asymmetry)
    if detail >= 2:
        hw.honor_plate(parts, 'ace.honor.stbd', hull_mat,
                       (sf.flank_x(stations, 0.10, 0.05) + 0.18, 0.16, -0.58),
                       detail=detail)

    # ── 10. Tucked aft-flank rescue panniers (human-scale, restrained) ─────
    z_pan = 0.98
    _phw, phh, pyo, _pch = sf.section(stations, z_pan)
    y_pan = pyo - phh * 0.28
    fx_pan = _min_flank(stations, z_pan - 0.50, z_pan + 0.50, y_pan, samples=5)
    if fx_pan > 0.0:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            # Keep pannier housing crisp gunmetal/trim so the single crimson
            # centerline band stays the Ace's sole crimson statement
            kit.box(parts, f'ace.rescue.pod.{tag}', kit.ROLE_HULL,
                    (side * (fx_pan + 0.05), y_pan, z_pan),
                    sf.RESCUE_PANNIER, hull_mat, bevel=0.035, segments=segs)
            if detail >= 2:
                lamp = kit.box(glow, f'ace.rescue.lamp.{tag}', kit.ROLE_RECESS,
                               (side * (fx_pan + 0.24), y_pan + 0.14, z_pan + 0.12),
                               sf.RESCUE_LAMP, glow_mat)
                _glow(lamp)

    if detail < 2:
        return

    # ── 11. Bow flank armor strakes + dorsal rib cadence (§G6) ─────────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        fx_b = _min_flank(stations, -2.75, -1.55, 0.02, samples=5)
        if fx_b > 0.0:
            kit.box(parts, f'ace.bow.strake.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_b + 0.04), -0.08, -2.15),
                    (0.22, 0.26, 1.48), hull_mat, bevel=0.03, segments=segs)
        n_ribs = 8 if detail >= 3 else 4
        for ri in range(n_ribs):
            rz = -1.25 + ri * (2.45 / max(n_ribs - 1, 1))
            y_top = sf.top_y(stations, rz, 0.0)
            fh = sf.flat_half(stations, rz)
            kit.box(parts, f'ace.deckrib.{tag}.{ri}', kit.ROLE_ARMOUR,
                    (side * max(fh - 0.04, 0.34), y_top - 0.03, rz),
                    (0.18, 0.14, 0.14), hull_mat, bevel=0.02)

    if detail >= 3:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'ace.aft.louver.{tag}', kit.ROLE_RECESS,
                    (side * 0.30, sf.top_y(stations, 2.45, 0.0) + 0.05, 2.45),
                    (0.20, 0.12, 0.96), hull_mat, bevel=0.015)
