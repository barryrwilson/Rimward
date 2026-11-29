"""Ferrous Hegemony Cutter — PATROL LAUNCH (Pass C hero resculpt).

Bible §4.2 Cutter: "A stout customs/boarding vessel with a protected
bow lock, side-by-side maneuvering engines, nonlethal projector housings,
and a small rescue airlock."

Pass C resculpt matching docs/FactionExamples/02-ferrous-hegemony-ship.png
and the ferrous/heavy benchmark:
  - Stout, muscular faceted patrol hull loft (~10.6 u long, beam ~4.9 u,
    height ~3.3 u, ht/len ~0.31) with deep ventral armored keel
  - Protected armored bow-lock boarding collar: heavy recessed torus docking
    ring framed by overhanging chamfered cheek shields, brass lock clamps,
    recessed approach optic, and proud crimson bow recognition stripe
  - Side-by-side oversized maneuvering engine pods bolted directly to the
    mid/aft flanks on thick armored pylons (forward retro-thruster shrouds
    + aft hollow torus-bezeled glowing amber nozzles)
  - Paired armored nonlethal projector housings on the forward shoulders
    (chamfered emitter blocks with recessed focus rings and amber emitter
    lenses) plus a formal dorsal twin-barrel patrol turret
  - Three-tier stepped armored patrol bridge citadel with recessed glowing
    amber viewport gallery, crimson collar band, and radar/comms mast
  - Flush, deeply anchored ventral rescue airlock + aft-flank rescue
    panniers (ZERO floating handrails or detached collars!)
  - 4-nozzle (2x2) hollow torus-bezeled glowing amber stern drive transom

All parts overlap their host by >= 0.14 u and keep minimum thickness >= 0.08 u
so probe-ship-islands sees ONE 26-connected body at every LOD.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


_BURY = 0.15


def _glow(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _cutter_stations():
    """Nine-station stout Ferrous patrol launch loft (nose -5.05, stern +4.95)."""
    return [
        sf.fair(-5.05, 0.96, 0.84,  0.02, k=0.25),  # bow-lock collar face
        sf.fair(-4.20, 1.32, 1.02,  0.04, k=0.25),  # protected bow cheek shoulder
        sf.fair(-2.85, 1.54, 1.12,  0.06, k=0.24),  # forward projector zone
        sf.fair(-1.25, 1.62, 1.16,  0.06, k=0.24),  # midship boarding deck
        sf.fair( 0.35, 1.56, 1.14,  0.05, k=0.24),  # patrol bridge base
        sf.fair( 1.85, 1.48, 1.08,  0.03, k=0.24),  # maneuvering pod anchor
        sf.fair( 3.15, 1.34, 1.00,  0.01, k=0.26),  # stern bulkhead taper
        sf.fair( 4.30, 1.18, 0.90,  0.00, k=0.26),  # pre-transom collar
        sf.fair( 4.95, 1.06, 0.84, -0.01, k=0.26),  # stern drive transom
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
    bev = 0.06 if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1

    kit.box(parts, name + '.top', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.32, z),
            (max(hw_s * 1.68, 1.0), proud + _BURY, depth),
            hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.keel', kit.ROLE_ARMOUR,
            (0.0, yo_s - hh_s - proud * 0.24, z),
            (max(hw_s * 1.52, 0.9), proud * 0.92 + _BURY, depth),
            hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.32), yo_s, z),
                (proud + _BURY, max(hh_s * 1.54, 0.8), depth),
                hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.seam', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.55),
                (hw_s * 2.04, hh_s * 1.90, max(depth * 0.28, 0.10)), hull_mat)


def _add_patrol_turret(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Formal twin-barrel patrol turret on circular barbette."""
    x, y, z = loc
    bev = 0.04 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    kit.cyl(parts, name + '.battery.barbette', kit.ROLE_HULL,
            (x, y + 0.08, z), 0.44, 0.36, hull_mat,
            rotation=sf.CYL_ALONG_Y, vertices=14 if detail >= 3 else 10)
    if detail >= 2:
        kit.cyl(parts, name + '.battery.ring', kit.ROLE_TRIM,
                (x, y + 0.18, z), 0.46, 0.09, hull_mat,
                rotation=sf.CYL_ALONG_Y, vertices=14 if detail >= 3 else 10)

    hy = y + 0.32
    kit.box(parts, name + '.battery.house', kit.ROLE_ARMOUR,
            (x, hy, z + 0.05),
            (0.74, 0.34, 0.90), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.battery.brow', kit.ROLE_ARMOUR,
            (x, hy + 0.12, z + 0.10),
            (0.56, 0.18, 0.68), hull_mat, bevel=bev * 0.7, segments=segs)

    if detail < 1:
        return

    kit.box(parts, name + '.battery.mantlet', kit.ROLE_RECESS,
            (x, hy + 0.02, z - 0.38),
            (0.48, 0.22, 0.22), hull_mat)
    for bx_s, tag in ((-0.13, 'L'), (0.13, 'R')):
        kit.cyl(parts, f'{name}.battery.barrel.{tag}', kit.ROLE_HULL,
                (x + bx_s, hy + 0.02, z - 0.78),
                0.055, 0.86, hull_mat, rotation=sf.CYL_ALONG_Z,
                vertices=10 if detail >= 3 else 8)
        if detail >= 2:
            kit.cyl(parts, f'{name}.battery.muzzle.{tag}', kit.ROLE_TRIM,
                    (x + bx_s, hy + 0.02, z - 1.14),
                    0.072, 0.12, hull_mat, rotation=sf.CYL_ALONG_Z,
                    vertices=10 if detail >= 3 else 8)
    if detail >= 2:
        kit.box(parts, name + '.battery.band', kit.ROLE_ACCENT,
                (x, hy + 0.19, z + 0.22),
                (0.58, 0.08, 0.18), hull_mat)
        opt = kit.box(glow, name + '.battery.optic', kit.ROLE_RECESS,
                      (x, hy + 0.18, z - 0.18),
                      (0.20, 0.08, 0.10), glow_mat)
        _glow(opt)


def _add_maneuvering_pod(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Side-by-side oversized maneuvering engine pod (Bible §4.2 Cutter)."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.06 if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1

    pod_w = 0.94
    pod_h = 0.96
    pod_l = 3.30
    x_pod = side * (hw_s + 0.56)
    y_pod = yo_s - 0.06

    # Thick armored twin-spar pylon bridging hull to maneuvering pod
    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (side * (hw_s + 0.16), y_pod, z_center),
            (0.96, 0.68, 2.35), hull_mat, bevel=0.04)
    # Main beveled maneuvering engine cowling
    kit.box(parts, name + '.body', kit.ROLE_ARMOUR,
            (x_pod, y_pod, z_center),
            (pod_w, pod_h, pod_l), hull_mat, bevel=bev, segments=segs)
    # Forward retro-thruster shroud (patrol braking & boarding station-keeping)
    z_fwd = z_center - pod_l * 0.5
    kit.box(parts, name + '.retro.shroud', kit.ROLE_HULL,
            (x_pod, y_pod, z_fwd + 0.14),
            (pod_w * 0.84, pod_h * 0.82, 0.54), hull_mat, bevel=0.04)
    if detail >= 2:
        kit.cyl(parts, name + '.retro.well', kit.ROLE_RECESS,
                (x_pod, y_pod, z_fwd - 0.08),
                0.26, 0.20, hull_mat, rotation=sf.CYL_ALONG_Z,
                vertices=12 if detail >= 3 else 8)
        kit.torus(parts, name + '.retro.lip', kit.ROLE_TRIM,
                  (x_pod, y_pod, z_fwd - 0.14),
                  0.24, 0.048, hull_mat, rotation=sf.CYL_ALONG_Z)
        for i, dz in enumerate((-0.88, 0.0, 0.88)):
            kit.box(parts, f'{name}.collar.{i}', kit.ROLE_TRIM,
                    (x_pod, y_pod, z_center + dz),
                    (pod_w + 0.12, pod_h + 0.12, 0.20), hull_mat, bevel=0.025)
        # Lateral RCS thruster housing + nav lamp
        kit.box(parts, name + '.rcs.housing', kit.ROLE_HULL,
                (x_pod + side * (pod_w * 0.46), y_pod, z_center - 0.35),
                (0.24, 0.40, 0.96), hull_mat, bevel=0.03)
        lamp = kit.box(glow, name + '.navigation-light', kit.ROLE_RECESS,
                       (x_pod + side * (pod_w * 0.58), y_pod, z_center - 0.65),
                       (0.12, 0.12, 0.18), glow_mat)
        _glow(lamp)

    # Aft hollow torus-bezeled glowing amber main thruster
    z_aft = z_center + pod_l * 0.5
    kit.cyl(parts, name + '.nozzle', kit.ROLE_RECESS,
            (x_pod, y_pod, z_aft + 0.04),
            0.36, 0.30, hull_mat, rotation=sf.CYL_ALONG_Z,
            vertices=16 if detail >= 3 else 10)
    kit.torus(parts, name + '.nozzle.lip', kit.ROLE_TRIM,
              (x_pod, y_pod, z_aft + 0.19),
              0.33, 0.065, hull_mat, rotation=sf.CYL_ALONG_Z)
    ex = kit.cyl(glow, name + '.exhaust', kit.ROLE_RECESS,
                 (x_pod, y_pod, z_aft + 0.17),
                 0.27, 0.12, glow_mat, rotation=sf.CYL_ALONG_Z,
                 vertices=14 if detail >= 3 else 8)
    _glow(ex)


def _add_projector_housing(parts, glow, name, stations, z_proj, side, hull_mat, glow_mat, detail):
    """Armored nonlethal projector housing on forward shoulder (Bible §4.2 Cutter)."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_proj)
    bev = 0.05 if detail >= 2 else 0.025
    segs = 2 if detail >= 3 else 1

    px = side * (hw_s + 0.24)
    py = yo_s + 0.10
    kit.box(parts, name + '.casing', kit.ROLE_ARMOUR,
            (px, py, z_proj),
            (0.68, 0.64, 1.56), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.baffle', kit.ROLE_HULL,
            (px + side * 0.06, py, z_proj - 0.58),
            (0.56, 0.52, 0.52), hull_mat, bevel=0.04)
    if detail >= 2:
        kit.box(parts, name + '.crimson', kit.ROLE_ACCENT,
                (px + side * 0.28, py + 0.14, z_proj + 0.08),
                (0.14, 0.14, 1.12), hull_mat)
        # Forward emitter well, brass focus torus & glowing amber emitter lens
        kit.cyl(parts, name + '.well', kit.ROLE_RECESS,
                (px + side * 0.06, py, z_proj - 0.80),
                0.20, 0.18, hull_mat, rotation=sf.CYL_ALONG_Z,
                vertices=12 if detail >= 3 else 8)
        kit.torus(parts, name + '.ring', kit.ROLE_TRIM,
                  (px + side * 0.06, py, z_proj - 0.88),
                  0.19, 0.042, hull_mat, rotation=sf.CYL_ALONG_Z)
        lens = kit.cyl(glow, name + '.emitter', kit.ROLE_RECESS,
                       (px + side * 0.06, py, z_proj - 0.87),
                       0.13, 0.09, glow_mat, rotation=sf.CYL_ALONG_Z,
                       vertices=10 if detail >= 3 else 8)
        _glow(lens)


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the resculpted Ferrous Hegemony patrol launch (cutter class)."""
    _ = (l, b, h)
    stations = _cutter_stations()

    z_nose = -5.05
    z_bow = -2.75
    z_mid = 2.45
    z_stern = 4.95
    bev = 0.065 if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1

    # ── 1. Stout armored patrol hull loft + ventral keel spine (detail 0+) ─
    kit.hull_loft(parts, 'cutter.hull', kit.ROLE_HULL, stations, hull_mat)

    kit.box(parts, 'cutter.keel.spine', kit.ROLE_HULL,
            (0.0, -1.04, 0.10),
            (1.24, 0.44, 7.80), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, 'cutter.keel.rib', kit.ROLE_ARMOUR,
                (0.0, -1.20, 0.35),
                (0.68, 0.24, 5.40), hull_mat, bevel=0.04)

    # ── 2. Protected armored bow-lock boarding collar (Bible §4.2 Cutter) ──
    _nhw, _nhh, n_yo, _nch = sf.section(stations, z_nose)
    # Twin heavy overhanging cheek shields protecting the forward boarding ring
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'cutter.bowlock.shield.{tag}', kit.ROLE_ARMOUR,
                (side * 0.78, n_yo + 0.02, z_nose + 0.48),
                (0.72, 1.56, 1.72), hull_mat, bevel=0.08, segments=segs)
    # Upper brow & lower chin plates boxing in the boarding lock
    kit.box(parts, 'cutter.bowlock.brow', kit.ROLE_ARMOUR,
            (0.0, n_yo + 0.68, z_nose + 0.44),
            (1.68, 0.38, 1.54), hull_mat, bevel=0.06, segments=segs)
    kit.box(parts, 'cutter.bowlock.chin', kit.ROLE_ARMOUR,
            (0.0, n_yo - 0.68, z_nose + 0.44),
            (1.68, 0.38, 1.54), hull_mat, bevel=0.06, segments=segs)
    # Recessed armored airlock bore + heavy torus docking collar ring
    kit.cyl(parts, 'cutter.bowlock.bore', kit.ROLE_RECESS,
            (0.0, n_yo, z_nose + 0.06),
            0.62, 0.72, hull_mat, rotation=sf.CYL_ALONG_Z,
            vertices=16 if detail >= 3 else 10)
    kit.torus(parts, 'cutter.bowlock.ring', kit.ROLE_TRIM,
              (0.0, n_yo, z_nose - 0.22),
              0.56, 0.11, hull_mat, rotation=sf.CYL_ALONG_Z)
    # Four radial armored docking clamp lugs tying ring solidly into shields
    for lx, ly, ltag in ((-0.54, 0.0, 'P'), (0.54, 0.0, 'S'), (0.0, 0.54, 'U'), (0.0, -0.54, 'D')):
        kit.box(parts, f'cutter.bowlock.clamp.{ltag}', kit.ROLE_HULL,
                (lx, n_yo + ly, z_nose - 0.08),
                (0.28, 0.28, 0.46), hull_mat, bevel=0.03)
    # Restrained crimson bow recognition stripe on brow + brass crest
    kit.box(parts, 'cutter.nose.crimson', kit.ROLE_ACCENT,
            (0.0, n_yo + 0.78, z_nose - 0.12),
            (0.56, 0.22, 0.44), hull_mat, bevel=0.025)
    kit.box(parts, 'cutter.nose.crest', kit.ROLE_TRIM,
            (0.0, n_yo + 0.78, z_nose - 0.32),
            (0.24, 0.18, 0.12), hull_mat, bevel=0.02)
    if detail >= 2:
        # Bow-lock approach status beacons anchored into cheek shields
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            opt = kit.box(glow, f'cutter.bowlock.beacon.{tag}', kit.ROLE_RECESS,
                          (side * 0.78, n_yo + 0.02, z_nose - 0.36),
                          (0.18, 0.12, 0.14), glow_mat)
            _glow(opt)

    # ── 3. Central 4-nozzle stern drive face (detail 0+) ───────────────────
    d_hw, d_hh, d_yo, _d_ch = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'cutter.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern),
                  max(d_hw * 0.88, 0.72), max(d_hh * 0.82, 0.54),
                  nozzles=4, depth=0.52, detail=detail)

    if detail < 1:
        return

    # ── 4. Circumferential armored bulkhead collars ────────────────────────
    _add_collar(parts, 'cutter.collar.bow', stations, z_bow, 0.52, 0.20, hull_mat, detail)
    _add_collar(parts, 'cutter.collar.mid', stations, -0.35, 0.46, 0.18, hull_mat, detail)
    _add_collar(parts, 'cutter.collar.stern', stations, z_mid, 0.52, 0.20, hull_mat, detail)

    # ── 5. Side-by-side oversized maneuvering engine pods (§G2 breaker) ────
    z_pod = 1.65
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_maneuvering_pod(parts, glow, f'cutter.pod.{tag}',
                             stations, z_pod, side, hull_mat, glow_mat, detail)

    # ── 6. Paired nonlethal projector housings on forward shoulders ────────
    z_proj = -1.70
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_projector_housing(parts, glow, f'cutter.projector.{tag}',
                               stations, z_proj, side, hull_mat, glow_mat, detail)

    # ── 7. Stepped three-tier patrol bridge citadel + comms mast ───────────
    z_cit = 0.55
    y_deck = sf.top_y(stations, z_cit, 0.0)

    t1_h = 0.62
    t1_y = y_deck + t1_h * 0.5 - 0.18
    kit.box(parts, 'cutter.citadel.t1', kit.ROLE_ARMOUR,
            (0.0, t1_y, z_cit),
            (2.14, t1_h, 3.10), hull_mat, bevel=0.05, segments=segs)
    if detail >= 2:
        kit.box(parts, 'cutter.bridge.crimson', kit.ROLE_ACCENT,
                (0.0, t1_y + 0.10, z_cit - 0.56),
                (2.22, 0.16, 0.50), hull_mat)

    t2_h = 0.46
    t2_y = t1_y + t1_h * 0.5 + t2_h * 0.5 - 0.12
    t2_z = z_cit + 0.24
    kit.box(parts, 'cutter.citadel.t2', kit.ROLE_ARMOUR,
            (0.0, t2_y, t2_z),
            (1.52, t2_h, 2.04), hull_mat, bevel=0.045, segments=segs)
    if detail >= 2:
        kit.box(parts, 'cutter.citadel.t2.visor', kit.ROLE_RECESS,
                (0.0, t2_y + 0.03, t2_z - 1.00),
                (1.16, 0.18, 0.16), hull_mat)
        for ix in (-0.36, -0.12, 0.12, 0.36):
            w = kit.box(glow, 'cutter.citadel.t2.win', kit.ROLE_RECESS,
                        (ix, t2_y + 0.03, t2_z - 1.03),
                        (0.17, 0.09, 0.11), glow_mat)
            _glow(w)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            for iz in (-0.42, 0.06, 0.54):
                sw = kit.box(glow, f'cutter.citadel.t2.swin.{tag}', kit.ROLE_RECESS,
                             (side * 0.75, t2_y + 0.03, t2_z + iz),
                             (0.11, 0.09, 0.22), glow_mat)
                _glow(sw)

    t3_h = 0.34
    t3_y = t2_y + t2_h * 0.5 + t3_h * 0.5 - 0.10
    t3_z = t2_z + 0.18
    kit.box(parts, 'cutter.citadel.t3', kit.ROLE_HULL,
            (0.0, t3_y, t3_z),
            (0.92, t3_h, 1.18), hull_mat, bevel=0.035, segments=segs)
    if detail >= 2:
        kit.box(parts, 'cutter.citadel.rangefinder', kit.ROLE_TRIM,
                (0.0, t3_y + 0.04, t3_z - 0.12),
                (1.36, 0.14, 0.22), hull_mat, bevel=0.025)
        mast_h = 0.78
        mast_y = t3_y + t3_h * 0.5 + mast_h * 0.5 - 0.10
        kit.box(parts, 'cutter.citadel.mast', kit.ROLE_TRIM,
                (0.0, mast_y, t3_z + 0.12),
                (0.18, mast_h, 0.20), hull_mat, bevel=0.025)
        kit.box(parts, 'cutter.citadel.yardarm', kit.ROLE_TRIM,
                (0.0, mast_y + 0.14, t3_z + 0.12),
                (0.84, 0.09, 0.11), hull_mat)
        beacon = kit.box(glow, 'cutter.citadel.beacon', kit.ROLE_RECESS,
                         (0.0, mast_y + mast_h * 0.5 + 0.01, t3_z + 0.12),
                         (0.12, 0.12, 0.12), glow_mat)
        _glow(beacon)

    # ── 8. Formal forward dorsal twin-barrel patrol turret ─────────────────
    z_tur = -1.78
    y_tur = sf.top_y(stations, z_tur, 0.0)
    _add_patrol_turret(parts, glow, 'cutter.turret.fwd',
                       (0.0, y_tur, z_tur), hull_mat, glow_mat, detail)

    # ── 9. Flush ventral rescue airlock + aft-flank rescue panniers ────────
    # Deeply seated armored ventral rescue airlock (replaces floating hatch/rails!)
    z_air = -1.55
    y_bot = sf.bottom_y(stations, z_air, 0.0)
    kit.box(parts, 'cutter.rescue.airlock.collar', kit.ROLE_ARMOUR,
            (0.0, y_bot - 0.06, z_air),
            (1.16, 0.44, 1.52), hull_mat, bevel=0.05, segments=segs)
    kit.cyl(parts, 'cutter.rescue.airlock.bore', kit.ROLE_RECESS,
            (0.0, y_bot - 0.24, z_air),
            0.42, 0.24, hull_mat, rotation=sf.CYL_ALONG_Y,
            vertices=14 if detail >= 3 else 10)
    if detail >= 2:
        kit.torus(parts, 'cutter.rescue.airlock.ring', kit.ROLE_TRIM,
                  (0.0, y_bot - 0.30, z_air),
                  0.40, 0.06, hull_mat, rotation=sf.CYL_ALONG_Y)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            rl = kit.box(glow, f'cutter.rescue.airlock.lamp.{tag}', kit.ROLE_RECESS,
                         (side * 0.48, y_bot - 0.20, z_air),
                         (0.12, 0.10, 0.22), glow_mat)
            _glow(rl)

    # Human-scale aft-flank rescue panniers
    z_pan = 3.50
    _phw, phh, pyo, _pch = sf.section(stations, z_pan)
    y_pan = pyo - phh * 0.28
    fx_pan = _min_flank(stations, z_pan - 0.55, z_pan + 0.55, y_pan, samples=5)
    if fx_pan > 0.0:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            hw.rescue_pannier(parts, glow, f'cutter.rescue.{tag}',
                              hull_mat, glow_mat,
                              (side * (fx_pan + 0.08), y_pan, z_pan), detail=detail)

    if detail < 2:
        return

    # ── 10. Flank armor strakes, observation ports & deck ribs (§G6) ───────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        z_str = -3.45
        fx_s = _min_flank(stations, z_str - 0.65, z_str + 0.65, 0.04, samples=5)
        if fx_s > 0.0:
            kit.box(parts, f'cutter.bow.strake.{tag}', kit.ROLE_ARMOUR,
                    (side * (fx_s + 0.06), 0.04, z_str),
                    (0.28, 0.62, 1.48), hull_mat, bevel=0.04, segments=segs)
            kit.box(parts, f'cutter.bow.band.{tag}', kit.ROLE_ACCENT,
                    (side * (fx_s + 0.14), 0.04, z_str),
                    (0.12, 0.16, 1.24), hull_mat)

        # Mid-flank customs deck gallery recess + amber port lights
        z_gal = -0.15
        fx_g = _min_flank(stations, z_gal - 0.70, z_gal + 0.70, 0.12, samples=5)
        if fx_g > 0.0:
            kit.box(parts, f'cutter.gallery.recess.{tag}', kit.ROLE_RECESS,
                    (side * (fx_g + 0.02), 0.14, z_gal),
                    (0.20, 0.36, 1.44), hull_mat)
            for wi, dz in enumerate((-0.42, 0.0, 0.42)):
                gw = kit.box(glow, f'cutter.gallery.win.{tag}.{wi}', kit.ROLE_RECESS,
                             (side * (fx_g + 0.10), 0.14, z_gal + dz),
                             (0.12, 0.10, 0.20), glow_mat)
                _glow(gw)

        n_ribs = 9 if detail >= 3 else 5
        for ri in range(n_ribs):
            rz = -2.40 + ri * (4.70 / max(n_ribs - 1, 1))
            y_top = sf.top_y(stations, rz, 0.0)
            fh = sf.flat_half(stations, rz)
            kit.box(parts, f'cutter.deckrib.{tag}.{ri}', kit.ROLE_ARMOUR,
                    (side * max(fh - 0.05, 0.50), y_top - 0.04, rz),
                    (0.24, 0.18, 0.18), hull_mat, bevel=0.025)

    kit.box(parts, 'cutter.aftdeck.plate', kit.ROLE_ARMOUR,
            (0.0, sf.top_y(stations, 3.65, 0.0) - 0.04, 3.65),
            (1.42, 0.22, 1.80), hull_mat, bevel=0.04, segments=segs)
    if detail >= 3:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'cutter.aft.louver.{tag}', kit.ROLE_RECESS,
                    (side * 0.42, sf.top_y(stations, 3.70, 0.0) + 0.07, 3.70),
                    (0.32, 0.14, 1.24), hull_mat, bevel=0.02)
