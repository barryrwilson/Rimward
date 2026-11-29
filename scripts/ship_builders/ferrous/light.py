"""Ferrous Hegemony Light — PICKET GUNSHIP (Pass C hero resculpt).

Bible §4.2 Light: "A compact armored wedge with paired sensor cheeks,
a narrow cockpit slit, and small rescue panniers. It should look
overbuilt for its size."

Inspired directly by the compact escort gunships flanking the flagship in
docs/FactionExamples/02-ferrous-hegemony-ship.png and aligned to the
ferrous/heavy Pass C benchmark:
  - Multi-station faceted iron wedge hull loft (~6.7 u long, ht/len ~0.28)
    with ventral armored keel spine
  - Blunt split-cheek armored prow with vertical crimson recognition stripe,
    brass service crest, and twin recessed amber bow optics
  - Paired armored forward sensor cheeks flanking the bow wedge with dark
    recessed aperture wells and amber sensor slits
  - Circumferential beveled bulkhead collars dividing bow / mid / stern zones
  - Low stepped two-tier armored command cupola with narrow recessed amber
    cockpit slit, fire-control brow, and compact dorsal sensor mast
  - Twin formally aligned forward dorsal cannon housings on beveled mounts
  - Swept midship armored shoulder sponsons / rib-flares (§G2 outline-breaker)
    with bilateral armor rib cadence and subtle crimson shoulder stripe
  - Human-scale aft-flank rescue panniers (always present at playable LODs)
  - Twin lateral armored stern engine nacelles with hollow torus-bezeled
    glowing amber nozzles flanking a 2-nozzle central stern drive transom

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


def _light_stations():
    """Eight-station compact overbuilt iron wedge loft (nose -3.26, stern +3.10)."""
    return [
        sf.fair(-3.26, 0.56, 0.42,  0.02, k=0.26),  # blunt armored nose
        sf.fair(-2.55, 0.86, 0.54,  0.04, k=0.25),  # bow sensor-cheek shoulder
        sf.fair(-1.55, 1.04, 0.62,  0.05, k=0.24),  # forward citadel wedge
        sf.fair(-0.35, 1.12, 0.66,  0.05, k=0.24),  # broad overbuilt midship
        sf.fair( 0.85, 1.06, 0.62,  0.03, k=0.24),  # aft cabin / rescue bay
        sf.fair( 1.85, 0.94, 0.56,  0.01, k=0.26),  # stern bulkhead taper
        sf.fair( 2.65, 0.82, 0.50,  0.00, k=0.26),  # pre-transom drive shoulder
        sf.fair( 3.10, 0.72, 0.46, -0.01, k=0.26),  # stern transom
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
    bev = 0.045 if detail >= 2 else 0.02
    segs = 2 if detail >= 3 else 1

    kit.box(parts, name + '.top', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.30, z),
            (max(hw_s * 1.66, 0.72), proud + _BURY, depth),
            hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.keel', kit.ROLE_ARMOUR,
            (0.0, yo_s - hh_s - proud * 0.22, z),
            (max(hw_s * 1.48, 0.64), proud * 0.90 + _BURY, depth),
            hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.30), yo_s, z),
                (proud + _BURY, max(hh_s * 1.54, 0.56), depth),
                hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.seam', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.54),
                (hw_s * 2.04, hh_s * 1.90, max(depth * 0.30, 0.10)), hull_mat)


def _add_picket_gun(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Formally aligned compact armored forward cannon housing."""
    x, y, z = loc
    bev = 0.03 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    kit.box(parts, name + '.battery.mount', kit.ROLE_HULL,
            (x, y + 0.05, z + 0.04),
            (0.36, 0.24, 0.56), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.battery.cap', kit.ROLE_ARMOUR,
            (x, y + 0.14, z + 0.08),
            (0.28, 0.14, 0.44), hull_mat, bevel=bev * 0.8, segments=segs)
    if detail < 1:
        return
    kit.box(parts, name + '.battery.mantlet', kit.ROLE_RECESS,
            (x, y + 0.08, z - 0.24),
            (0.24, 0.16, 0.18), hull_mat)
    kit.cyl(parts, name + '.battery.barrel', kit.ROLE_HULL,
            (x, y + 0.08, z - 0.58),
            0.052, 0.72, hull_mat, rotation=sf.CYL_ALONG_Z,
            vertices=10 if detail >= 3 else 8)
    if detail >= 2:
        kit.cyl(parts, name + '.battery.muzzle', kit.ROLE_TRIM,
                (x, y + 0.08, z - 0.86),
                0.068, 0.12, hull_mat, rotation=sf.CYL_ALONG_Z,
                vertices=10 if detail >= 3 else 8)
        slit = kit.box(glow, name + '.battery.optic', kit.ROLE_RECESS,
                       (x, y + 0.18, z - 0.10),
                       (0.12, 0.08, 0.10), glow_mat)
        _glow(slit)


def _add_stern_nacelle(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Compact armored stern drive pod with hollow torus-bezeled amber nozzle."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.05 if detail >= 2 else 0.02
    segs = 2 if detail >= 3 else 1

    nac_w = 0.56
    nac_h = 0.62
    nac_l = 1.78
    x_nac = side * (hw_s + 0.34)
    y_nac = yo_s - 0.03

    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (side * (hw_s + 0.08), y_nac, z_center),
            (0.62, 0.44, 1.24), hull_mat, bevel=0.03)
    kit.box(parts, name + '.body', kit.ROLE_ARMOUR,
            (x_nac, y_nac, z_center),
            (nac_w, nac_h, nac_l), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.intake', kit.ROLE_HULL,
            (x_nac, y_nac, z_center - nac_l * 0.44),
            (nac_w * 0.82, nac_h * 0.80, 0.34), hull_mat, bevel=0.03)

    if detail >= 2:
        for i, dz in enumerate((-0.44, 0.44)):
            kit.box(parts, f'{name}.collar.{i}', kit.ROLE_TRIM,
                    (x_nac, y_nac, z_center + dz),
                    (nac_w + 0.09, nac_h + 0.09, 0.15), hull_mat, bevel=0.02)

    z_aft = z_center + nac_l * 0.5
    kit.cyl(parts, name + '.nozzle', kit.ROLE_RECESS,
            (x_nac, y_nac, z_aft + 0.02),
            0.22, 0.22, hull_mat, rotation=sf.CYL_ALONG_Z,
            vertices=14 if detail >= 3 else 8)
    kit.torus(parts, name + '.nozzle.lip', kit.ROLE_TRIM,
              (x_nac, y_nac, z_aft + 0.13),
              0.20, 0.045, hull_mat, rotation=sf.CYL_ALONG_Z)
    ex = kit.cyl(glow, name + '.exhaust', kit.ROLE_RECESS,
                 (x_nac, y_nac, z_aft + 0.12),
                 0.16, 0.09, glow_mat, rotation=sf.CYL_ALONG_Z,
                 vertices=12 if detail >= 3 else 8)
    _glow(ex)


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the resculpted Ferrous Hegemony picket gunship (light class)."""
    _ = (l, b, h)
    stations = _light_stations()

    z_nose = -3.26
    z_bow = -1.60
    z_mid = 1.45
    z_stern = 3.10
    bev = 0.05 if detail >= 2 else 0.025
    segs = 2 if detail >= 3 else 1

    # ── 1. Faceted armored wedge hull core + ventral keel spine (detail 0+) ─
    kit.hull_loft(parts, 'light.hull', kit.ROLE_HULL, stations, hull_mat)

    kit.box(parts, 'light.keel.spine', kit.ROLE_HULL,
            (0.0, -0.58, 0.02),
            (0.84, 0.28, 4.95), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, 'light.keel.rib', kit.ROLE_ARMOUR,
                (0.0, -0.70, -0.18),
                (0.46, 0.16, 3.60), hull_mat, bevel=0.03)

    # ── 2. Blunt split-cheek armored prow + crimson stripe + brass crest ───
    _nhw, _nhh, n_yo, _nch = sf.section(stations, z_nose)
    prow_z = z_nose + 0.56
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'light.prow.cheek.{tag}', kit.ROLE_ARMOUR,
                (side * 0.44, n_yo + 0.02, prow_z),
                (0.56, 1.00, 1.38), hull_mat, bevel=0.07, segments=segs)
    kit.box(parts, 'light.prow.core', kit.ROLE_RECESS,
            (0.0, n_yo - 0.02, prow_z - 0.04),
            (0.48, 0.86, 1.32), hull_mat, bevel=0.04)
    kit.box(parts, 'light.prow.chin', kit.ROLE_ARMOUR,
            (0.0, n_yo - 0.42, prow_z - 0.04),
            (1.12, 0.28, 1.20), hull_mat, bevel=0.05, segments=segs)

    prow_face_z = prow_z - 0.68
    kit.box(parts, 'light.nose.crimson', kit.ROLE_ACCENT,
            (0.0, n_yo + 0.05, prow_face_z + 0.03),
            (0.28, 0.76, 0.16), hull_mat, bevel=0.025)
    kit.box(parts, 'light.nose.crest', kit.ROLE_TRIM,
            (0.0, n_yo + 0.20, prow_face_z - 0.03),
            (0.16, 0.22, 0.12), hull_mat, bevel=0.02)

    # ── 3. Central 2-nozzle stern drive transom (detail 0+) ────────────────
    d_hw, d_hh, d_yo, _d_ch = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'light.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern),
                  max(d_hw * 0.88, 0.52), max(d_hh * 0.82, 0.36),
                  nozzles=2, depth=0.44, detail=detail)

    if detail < 1:
        return

    # ── 4. Circumferential armored bulkhead collars ────────────────────────
    _add_collar(parts, 'light.collar.bow', stations, z_bow, 0.36, 0.14, hull_mat, detail)
    _add_collar(parts, 'light.collar.stern', stations, z_mid, 0.36, 0.14, hull_mat, detail)

    # ── 5. Paired armored forward sensor cheeks (Bible §4.2 signature) ─────
    z_chk = -2.05
    chk_hw, _chk_hh, chk_yo, _chk_ch = sf.section(stations, z_chk)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        x_chk = side * (chk_hw + 0.16)
        kit.box(parts, f'light.sensor.cheek.{tag}', kit.ROLE_ARMOUR,
                (x_chk, chk_yo + 0.02, z_chk),
                (0.46, 0.68, 1.48), hull_mat, bevel=0.05, segments=segs)
        kit.box(parts, f'light.sensor.housing.{tag}', kit.ROLE_HULL,
                (x_chk + side * 0.08, chk_yo + 0.02, z_chk - 0.58),
                (0.32, 0.44, 0.40), hull_mat, bevel=0.03)
        if detail >= 2:
            kit.box(parts, f'light.sensor.recess.{tag}', kit.ROLE_RECESS,
                    (x_chk + side * 0.06, chk_yo + 0.02, z_chk - 0.76),
                    (0.24, 0.26, 0.14), hull_mat)
            eye = kit.box(glow, f'light.sensor.optic.{tag}', kit.ROLE_RECESS,
                          (x_chk + side * 0.06, chk_yo + 0.02, z_chk - 0.80),
                          (0.18, 0.11, 0.10), glow_mat)
            _glow(eye)

    # ── 6. Swept armored midship shoulder sponsons / rib-flares (§G2) ──────
    z_sp = -0.05
    sp_hw, _sp_hh, sp_yo, _sp_ch = sf.section(stations, z_sp)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'light.sponson.inner.{tag}', kit.ROLE_ARMOUR,
                (side * (sp_hw + 0.16), sp_yo - 0.02, z_sp),
                (0.52, 0.68, 2.20), hull_mat, bevel=bev, segments=segs)
        kit.box(parts, f'light.sponson.flare.{tag}', kit.ROLE_ARMOUR,
                (side * (sp_hw + 0.46), sp_yo - 0.05, z_sp + 0.14),
                (0.44, 0.30, 1.48), hull_mat, bevel=0.04, segments=segs)
        if detail >= 2:
            kit.box(parts, f'light.sponson.crimson.{tag}', kit.ROLE_ACCENT,
                    (side * (sp_hw + 0.40), sp_yo + 0.14, z_sp - 0.20),
                    (0.12, 0.14, 1.42), hull_mat)
            lamp = kit.box(glow, f'light.navigation-light.{tag}', kit.ROLE_RECESS,
                           (side * (sp_hw + 0.68), sp_yo - 0.05, z_sp - 0.42),
                           (0.10, 0.10, 0.16), glow_mat)
            _glow(lamp)

    # ── 7. Stepped armored command cupola + narrow cockpit slit ────────────
    z_cab = 0.08
    y_deck = sf.top_y(stations, z_cab, 0.0)
    t1_h = 0.44
    t1_y = y_deck + t1_h * 0.5 - 0.14
    kit.box(parts, 'light.citadel.t1', kit.ROLE_ARMOUR,
            (0.0, t1_y, z_cab),
            (1.42, t1_h, 2.35), hull_mat, bevel=0.045, segments=segs)

    t2_h = 0.32
    t2_y = t1_y + t1_h * 0.5 + t2_h * 0.5 - 0.10
    t2_z = z_cab + 0.22
    kit.box(parts, 'light.citadel.t2', kit.ROLE_HULL,
            (0.0, t2_y, t2_z),
            (0.96, t2_h, 1.44), hull_mat, bevel=0.04, segments=segs)

    if detail >= 2:
        kit.box(parts, 'light.bridge.crimson', kit.ROLE_ACCENT,
                (0.0, t1_y + 0.06, z_cab - 0.42),
                (1.48, 0.13, 0.42), hull_mat)
        # Recessed narrow amber cockpit slit across front of cupola
        kit.box(parts, 'light.cockpit.visor', kit.ROLE_RECESS,
                (0.0, t2_y + 0.02, t2_z - 0.70),
                (0.74, 0.14, 0.14), hull_mat)
        for ix in (-0.20, 0.0, 0.20):
            slit = kit.box(glow, 'light.cockpit.slit', kit.ROLE_RECESS,
                           (ix, t2_y + 0.02, t2_z - 0.73),
                           (0.16, 0.08, 0.10), glow_mat)
            _glow(slit)
        # Compact armored dorsal rangefinder & stub mast
        kit.box(parts, 'light.citadel.rangefinder', kit.ROLE_TRIM,
                (0.0, t2_y + t2_h * 0.5 + 0.06, t2_z + 0.14),
                (0.68, 0.16, 0.24), hull_mat, bevel=0.025)
        kit.box(parts, 'light.citadel.mast', kit.ROLE_TRIM,
                (0.0, t2_y + t2_h * 0.5 + 0.28, t2_z + 0.24),
                (0.14, 0.42, 0.16), hull_mat, bevel=0.02)

    # ── 8. Twin formally aligned forward dorsal cannon housings ────────────
    z_gun = -1.18
    y_gun = sf.top_y(stations, z_gun, 0.42)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_picket_gun(parts, glow, f'light.gun.{tag}',
                        (side * 0.44, y_gun - 0.04, z_gun),
                        hull_mat, glow_mat, detail)

    # ── 9. Twin lateral armored stern engine nacelles ──────────────────────
    z_nac = 2.25
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_stern_nacelle(parts, glow, f'light.nacelle.{tag}',
                           stations, z_nac, side, hull_mat, glow_mat, detail)

    # ── 10. Aft-flank rescue panniers (human-scale, Bible §4.2) ────────────
    z_pan = 0.96
    _phw, phh, pyo, _pch = sf.section(stations, z_pan)
    y_pan = pyo - phh * 0.24
    fx_pan = _min_flank(stations, z_pan - 0.50, z_pan + 0.50, y_pan, samples=5)
    if fx_pan > 0.0:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.rescue_pannier(parts, glow, f'light.rescue.{tag}',
                              hull_mat, glow_mat,
                              (side * (fx_pan + 0.06), y_pan, z_pan), detail=detail)

    if detail < 2:
        return

    # ── 11. Foredeck plate, aft louvers & bilateral deck armor ribs (§G6) ──
    kit.box(parts, 'light.foredeck.plate', kit.ROLE_ARMOUR,
            (0.0, sf.top_y(stations, -2.18, 0.0) - 0.03, -2.18),
            (0.86, 0.16, 1.12), hull_mat, bevel=0.035, segments=segs)
    kit.box(parts, 'light.aftdeck.plate', kit.ROLE_ARMOUR,
            (0.0, sf.top_y(stations, 2.22, 0.0) - 0.03, 2.22),
            (0.92, 0.18, 1.24), hull_mat, bevel=0.035, segments=segs)

    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        n_ribs = 7 if detail >= 3 else 4
        for ri in range(n_ribs):
            rz = -1.25 + ri * (2.35 / max(n_ribs - 1, 1))
            y_top = sf.top_y(stations, rz, 0.0)
            fh = sf.flat_half(stations, rz)
            kit.box(parts, f'light.deckrib.{tag}.{ri}', kit.ROLE_ARMOUR,
                    (side * max(fh - 0.04, 0.34), y_top - 0.03, rz),
                    (0.20, 0.16, 0.14), hull_mat, bevel=0.02)

    if detail >= 3:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'light.aft.louver.{tag}', kit.ROLE_RECESS,
                    (side * 0.28, sf.top_y(stations, 2.28, 0.0) + 0.06, 2.28),
                    (0.22, 0.12, 0.86), hull_mat, bevel=0.015)
