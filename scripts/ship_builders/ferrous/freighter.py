"""Ferrous Hegemony Freighter — FLEET LOGISTICS CARRIER (Pass C hero resculpt).

Bible §4.2 Freighter: "A very large armored logistics train: standardized
container blocks and fuel tanks behind a protected command tug. Armor the
vital spine and drive, not every cargo box. Repetition and formation
discipline should create scale."

Pass C resculpt matching docs/FactionExamples/02-ferrous-hegemony-ship.png
and the ferrous/heavy + veridian/freighter Pass C benchmarks:
  - Monumental armored command tug at the bow (~18% of ship length) with
    blunt split-cheek Ferrous prow, vertical crimson recognition band &
    brass service crest, three-tier stepped armored bridge tower with
    glowing amber panoramic windows & sensor mast, forward twin-barrel
    convoy-defense turret, and twin deeply anchored ventral rescue airlocks
  - Heavily armored central load-bearing dorsal/ventral keel spine spanning
    the full logistics train (~50 u cargo zone), braced by five massive
    circumferential armored portal bulkhead gantries
  - Disciplined military logistics formation physically clamped into the
    spine (ZERO floating parts at every LOD including lod3!):
      * Four port/starboard pairs of large standardized chamfered military
        cargo containers seated on heavy lateral gantry cross-beams with
        clamping bands and restrained crimson convoy ID stripes
      * Pressurized cylindrical fleet fuel tanks cradled in armored dorsal
        & lower-flank saddle racks along the protected spine
      * Midship armored escort-berthing / transfer gantries (§G2 breaker)
        with exterior torus docking collars & approach lights
  - Fortified armored stern propulsion citadel loft with twin outboard
    armored auxiliary engine pods, broad flat upper-aft thermal radiator
    banks (§G3), dorsal engineering deckhouse with amber viewports, and an
    8-nozzle (4x2) hollow torus-bezeled glowing amber stern drive transom

LOD budget: lod0 <= 60k tris, lod1 <= 24k, lod2 <= 8k, lod3 <= 4k.
All parts overlap their host by >= 0.35 u so probe-ship-islands sees ONE
26-connected body at every LOD (including lod3).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import surface as sf


def _glow(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _tug_stations():
    """Six-station heavily armored bow command tug loft (z = -37.8 .. -21.8)."""
    return [
        sf.fair(-37.8, 3.80, 3.15,  0.30, k=0.26),  # blunt armored tug prow
        sf.fair(-35.0, 5.45, 4.10,  0.35, k=0.24),  # tug bow shoulder
        sf.fair(-30.5, 6.30, 4.55,  0.40, k=0.24),  # armored command core
        sf.fair(-26.2, 5.95, 4.35,  0.30, k=0.24),  # aft tug bulkhead
        sf.fair(-23.6, 4.60, 3.65,  0.15, k=0.25),  # armored neck transition
        sf.fair(-21.8, 3.55, 3.10,  0.05, k=0.26),  # spine anchor collar
    ]


def _stern_stations():
    """Six-station fortified armored stern drive citadel loft (z = +21.8 .. +37.4)."""
    return [
        sf.fair(21.8, 3.80, 3.20,  0.05, k=0.26),  # spine-to-drive collar
        sf.fair(24.6, 5.85, 4.30,  0.10, k=0.24),  # forward reactor bunker
        sf.fair(29.2, 6.75, 4.75,  0.10, k=0.24),  # main engineering citadel
        sf.fair(33.6, 6.45, 4.55,  0.05, k=0.24),  # drive shoulder armor
        sf.fair(36.0, 5.75, 4.15,  0.00, k=0.26),  # pre-transom collar
        sf.fair(37.4, 5.25, 3.85,  0.00, k=0.26),  # 8-nozzle drive transom
    ]


def _add_gantry_bulkhead(parts, name, z, hull_mat, detail):
    """Massive armored circumferential portal gantry clamping the spine & cargo."""
    bev = 0.22 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    # Central armored spine collar block
    kit.box(parts, name + '.core', kit.ROLE_ARMOUR,
            (0.0, 0.0, z), (7.60, 7.60, 2.75), hull_mat, bevel=bev, segments=segs)
    # Heavy horizontal port/starboard load-bearing cargo carrier arms
    kit.box(parts, name + '.beam.hi', kit.ROLE_ARMOUR,
            (0.0, 2.85, z), (23.80, 1.55, 2.15), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.beam.lo', kit.ROLE_HULL,
            (0.0, -2.85, z), (23.80, 1.55, 2.15), hull_mat, bevel=bev, segments=segs)
    # Vertical outer bumper knees locking upper & lower gantry arms
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.knee.{tag}', kit.ROLE_ARMOUR,
                (side * 11.40, 0.0, z),
                (1.65, 7.20, 2.15), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.seam', kit.ROLE_RECESS,
                (0.0, 0.0, z + 1.50), (7.80, 7.80, 0.55), hull_mat)


def _add_container_bay(parts, glow, name, z_center, hull_mat, glow_mat, detail,
                       crimson_mark=False):
    """Standardized disciplined pair of military logistics container stacks."""
    bev = 0.16 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    # Heavy central cross-saddle girder piercing straight through the spine
    # and both container stacks (guarantees rock-solid connectivity!)
    kit.box(parts, name + '.crossbeam.lo', kit.ROLE_HULL,
            (0.0, -2.10, z_center), (27.60, 1.40, 4.40), hull_mat, bevel=bev * 0.7)
    kit.box(parts, name + '.crossbeam.hi', kit.ROLE_HULL,
            (0.0, 2.10, z_center), (22.40, 1.25, 3.60), hull_mat, bevel=bev * 0.7)

    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Inner tall standardized military cargo container block (unarmored hull tone)
        x_in = side * 7.65
        kit.box(parts, f'{name}.inner.{tag}', kit.ROLE_HULL,
                (x_in, 0.0, z_center),
                (5.40, 8.20, 7.60), hull_mat, bevel=bev, segments=segs)
        # Outer stepped logistics pod clamped to inner stack & crossbeam
        x_out = side * 12.60
        kit.box(parts, f'{name}.outer.{tag}', kit.ROLE_ARMOUR,
                (x_out, -0.35, z_center),
                (4.60, 6.20, 7.20), hull_mat, bevel=bev, segments=segs)
        # Armored locking bridge linking inner & outer containers cleanly
        kit.box(parts, f'{name}.link.{tag}', kit.ROLE_TRIM,
                (side * 10.25, 0.0, z_center),
                (2.20, 5.20, 5.40), hull_mat)

        if detail >= 2:
            # Structural container clamping ribs (military standardization cadence)
            for ri, dz in enumerate((-2.35, 0.0, 2.35)):
                kit.box(parts, f'{name}.rib.in.{tag}.{ri}', kit.ROLE_ARMOUR,
                        (x_in, 0.0, z_center + dz),
                        (5.65, 8.48, 0.46), hull_mat, bevel=0.06)
                kit.box(parts, f'{name}.rib.out.{tag}.{ri}', kit.ROLE_TRIM,
                        (x_out, -0.35, z_center + dz),
                        (4.85, 6.46, 0.42), hull_mat, bevel=0.05)
            if crimson_mark:
                kit.box(parts, f'{name}.convoy.crimson.{tag}', kit.ROLE_ACCENT,
                        (x_out + side * 2.24, 0.65, z_center),
                        (0.24, 0.68, 5.20), hull_mat)
            if detail >= 3:
                # Subtle amber cargo-lock status marker on outer container wall
                lamp = kit.box(glow, f'{name}.lamp.{tag}', kit.ROLE_RECESS,
                               (x_out + side * 2.32, -1.65, z_center),
                               (0.22, 0.28, 0.56), glow_mat)
                _glow(lamp)


def _add_fuel_tank_bay(parts, name, z_center, hull_mat, detail):
    """Disciplined dorsal & ventral pressurized fleet fuel tanks on spine saddles."""
    c_verts = 14 if detail >= 3 else 10

    # Armored dorsal saddle deck cradling twin horizontal fuel drums
    kit.box(parts, name + '.saddle.hi', kit.ROLE_ARMOUR,
            (0.0, 3.70, z_center), (6.40, 1.35, 6.60), hull_mat,
            bevel=0.12 if detail >= 2 else 0.0)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.cyl(parts, f'{name}.tank.hi.{tag}', kit.ROLE_ARMOUR,
                (side * 1.95, 5.45, z_center),
                1.65, 6.80, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=c_verts)
        if detail >= 2:
            for ci, dz in enumerate((-2.05, 0.0, 2.05)):
                kit.box(parts, f'{name}.clamp.hi.{tag}.{ci}', kit.ROLE_HULL,
                        (side * 1.95, 4.95, z_center + dz),
                        (3.60, 2.55, 0.55), hull_mat, bevel=0.06)

    # Ventral centerline armored fuel drum cradled under the spine
    kit.box(parts, name + '.saddle.lo', kit.ROLE_HULL,
            (0.0, -3.60, z_center), (5.20, 1.40, 6.20), hull_mat,
            bevel=0.10 if detail >= 2 else 0.0)
    kit.cyl(parts, name + '.tank.lo', kit.ROLE_ARMOUR,
            (0.0, -5.05, z_center),
            1.95, 6.60, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=c_verts)
    if detail >= 2:
        for ci, dz in enumerate((-2.05, 0.0, 2.05)):
            kit.box(parts, f'{name}.clamp.lo.{ci}', kit.ROLE_TRIM,
                    (0.0, -4.60, z_center + dz),
                    (4.25, 2.35, 0.52), hull_mat, bevel=0.05)


def _add_tug_turret(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Defensive twin-barrel convoy escort turret mounted on the command tug."""
    x, y, z = loc
    bev = 0.10 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    kit.cyl(parts, name + '.battery.barbette', kit.ROLE_HULL,
            (x, y + 0.20, z), 1.05, 0.85, hull_mat,
            rotation=sf.CYL_ALONG_Y, vertices=14 if detail >= 3 else 10)
    hy = y + 0.78
    kit.box(parts, name + '.battery.house', kit.ROLE_ARMOUR,
            (x, hy, z + 0.14), (1.78, 0.82, 2.25), hull_mat, bevel=bev, segments=segs)
    if detail >= 1:
        kit.box(parts, name + '.battery.mantlet', kit.ROLE_RECESS,
                (x, hy + 0.04, z - 0.96), (1.14, 0.50, 0.50), hull_mat)
        for bx_s, tag in ((-0.34, 'L'), (0.34, 'R')):
            kit.cyl(parts, f'{name}.battery.barrel.{tag}', kit.ROLE_HULL,
                    (x + bx_s, hy + 0.04, z - 2.15),
                    0.13, 2.35, hull_mat, rotation=sf.CYL_ALONG_Z,
                    vertices=10 if detail >= 3 else 8)
            if detail >= 2:
                kit.cyl(parts, f'{name}.battery.muzzle.{tag}', kit.ROLE_TRIM,
                        (x + bx_s, hy + 0.04, z - 3.15),
                        0.17, 0.28, hull_mat, rotation=sf.CYL_ALONG_Z, vertices=8)


def _add_stern_aux_pod(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Outboard armored stern auxiliary drive pod with hollow glowing amber nozzle."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.18 if detail >= 2 else 0.06
    segs = 2 if detail >= 3 else 1

    pod_w = 3.20
    pod_h = 3.45
    pod_l = 10.60
    x_pod = side * (hw_s + 2.05)
    y_pod = yo_s - 0.25

    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (side * (hw_s + 0.45), y_pod, z_center),
            (3.60, 2.45, 7.60), hull_mat, bevel=0.10)
    kit.box(parts, name + '.body', kit.ROLE_ARMOUR,
            (x_pod, y_pod, z_center),
            (pod_w, pod_h, pod_l), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        for i, dz in enumerate((-2.90, 0.10, 3.10)):
            kit.box(parts, f'{name}.collar.{i}', kit.ROLE_TRIM,
                    (x_pod, y_pod, z_center + dz),
                    (pod_w + 0.36, pod_h + 0.36, 0.68), hull_mat, bevel=0.07)

    z_aft = z_center + pod_l * 0.5
    kit.cyl(parts, name + '.nozzle', kit.ROLE_RECESS,
            (x_pod, y_pod, z_aft + 0.12),
            1.22, 0.96, hull_mat, rotation=sf.CYL_ALONG_Z,
            vertices=16 if detail >= 3 else 10)
    if detail >= 1:
        kit.torus(parts, name + '.nozzle.lip', kit.ROLE_TRIM,
                  (x_pod, y_pod, z_aft + 0.62),
                  1.14, 0.22, hull_mat, rotation=sf.CYL_ALONG_Z)
    ex = kit.cyl(glow, name + '.exhaust', kit.ROLE_RECESS,
                 (x_pod, y_pod, z_aft + 0.56),
                 0.96, 0.36, glow_mat, rotation=sf.CYL_ALONG_Z,
                 vertices=14 if detail >= 3 else 8)
    _glow(ex)


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the resculpted Ferrous Hegemony fleet logistics carrier (freighter class)."""
    _ = (l, b, h)
    tug_st = _tug_stations()
    stern_st = _stern_stations()

    bev = 0.20 if detail >= 2 else 0.08
    segs = 2 if detail >= 3 else 1

    # ── 1. Armored bow command tug + protected central spine + stern citadel ─
    kit.hull_loft(parts, 'freighter.tug.hull', kit.ROLE_HULL, tug_st, hull_mat)
    kit.hull_loft(parts, 'freighter.stern.hull', kit.ROLE_HULL, stern_st, hull_mat)

    # Heavily armored load-bearing central spine linking tug & stern citadel
    kit.box(parts, 'freighter.spine.core', kit.ROLE_HULL,
            (0.0, 0.0, 0.0), (6.40, 6.20, 48.00), hull_mat,
            bevel=bev, segments=segs)
    kit.box(parts, 'freighter.spine.dorsal.armor', kit.ROLE_ARMOUR,
            (0.0, 3.20, 0.0), (4.60, 1.20, 46.80), hull_mat,
            bevel=0.14 if detail >= 2 else 0.0, segments=segs)
    kit.box(parts, 'freighter.spine.ventral.keel', kit.ROLE_ARMOUR,
            (0.0, -3.20, 0.0), (4.80, 1.30, 56.00), hull_mat,
            bevel=0.14 if detail >= 2 else 0.0, segments=segs)

    # ── 2. Blunt split-cheek armored tug prow + crimson band + brass crest ─
    z_nose = -37.8
    _nhw, _nhh, n_yo, _nch = sf.section(tug_st, z_nose)
    prow_z = z_nose + 2.40
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'freighter.prow.cheek.{tag}', kit.ROLE_ARMOUR,
                (side * 2.45, n_yo + 0.15, prow_z),
                (3.10, 6.45, 6.60), hull_mat, bevel=0.30 if detail >= 2 else 0.10,
                segments=segs)
    kit.box(parts, 'freighter.prow.core', kit.ROLE_RECESS,
            (0.0, n_yo - 0.05, prow_z - 0.20),
            (2.45, 5.60, 6.20), hull_mat)
    kit.box(parts, 'freighter.prow.chin', kit.ROLE_ARMOUR,
            (0.0, n_yo - 2.65, prow_z - 0.16),
            (6.40, 1.45, 5.80), hull_mat, bevel=0.20 if detail >= 2 else 0.08,
            segments=segs)

    prow_face_z = prow_z - 3.30
    kit.box(parts, 'freighter.nose.crimson', kit.ROLE_ACCENT,
            (0.0, n_yo + 0.30, prow_face_z + 0.12),
            (1.65, 4.90, 0.56), hull_mat, bevel=0.08 if detail >= 2 else 0.0)
    kit.box(parts, 'freighter.nose.crest', kit.ROLE_TRIM,
            (0.0, n_yo + 1.25, prow_face_z - 0.10),
            (0.82, 1.15, 0.34), hull_mat)

    # ── 3. Monumental 8-nozzle (4x2) stern drive face (detail 0+) ──────────
    z_stern = 37.4
    d_hw, d_hh, d_yo, _d_ch = sf.section(stern_st, z_stern)
    hw.drive_face(parts, glow, 'freighter.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern),
                  max(d_hw * 0.90, 3.60), max(d_hh * 0.82, 2.50),
                  nozzles=8, depth=1.65, detail=detail)

    # ── 4. Coarsest LOD3 (detail == 0): connected silhouette mass only ─────
    if detail < 1:
        # Solid connected port/stbd cargo mass slabs bridged cleanly into spine
        kit.box(parts, 'freighter.lod3.cargo.bridge', kit.ROLE_HULL,
                (0.0, 0.0, 0.0), (26.50, 3.20, 38.00), hull_mat)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'freighter.lod3.cargo.{tag}', kit.ROLE_ARMOUR,
                    (side * 10.20, 0.0, 0.0), (8.80, 7.80, 39.00), hull_mat)
        kit.box(parts, 'freighter.lod3.tug.tower', kit.ROLE_ARMOUR,
                (0.0, 6.40, -29.8), (6.80, 3.60, 8.20), hull_mat)
        return

    # ── 5. Five circumferential armored portal gantry bulkheads ────────────
    for gi, gz in enumerate((-20.4, -10.2, 0.0, 10.2, 20.4)):
        _add_gantry_bulkhead(parts, f'freighter.gantry.{gi}', gz, hull_mat, detail)

    # ── 6. Four disciplined logistics container bays + fuel tank racks ─────
    for bi, bz in enumerate((-15.3, -5.1, 5.1, 15.3)):
        _add_container_bay(parts, glow, f'freighter.cargo.{bi}', bz,
                           hull_mat, glow_mat, detail,
                           crimson_mark=(bi in (0, 3)))
        _add_fuel_tank_bay(parts, f'freighter.fuel.{bi}', bz, hull_mat, detail)

    # ── 7. Midship armored escort-berthing / transfer gantry arms (§G2) ────
    z_dock = 0.0
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'freighter.berth.arm.{tag}', kit.ROLE_ARMOUR,
                (side * 13.60, 0.40, z_dock),
                (5.20, 3.20, 5.60), hull_mat, bevel=bev, segments=segs)
        kit.cyl(parts, f'freighter.berth.bore.{tag}', kit.ROLE_RECESS,
                (side * 16.00, 0.40, z_dock),
                1.35, 1.10, hull_mat, rotation=sf.CYL_ALONG_X,
                vertices=14 if detail >= 3 else 10)
        kit.torus(parts, f'freighter.berth.collar.{tag}', kit.ROLE_TRIM,
                  (side * 16.45, 0.40, z_dock),
                  1.28, 0.24, hull_mat, rotation=sf.CYL_ALONG_X)
        if detail >= 2:
            for dz, btag in ((-1.85, 'fore'), (1.85, 'aft')):
                bcn = kit.box(glow, f'freighter.navigation-light.berth.{tag}.{btag}',
                              kit.ROLE_RECESS,
                              (side * 16.25, 1.55, z_dock + dz),
                              (0.28, 0.28, 0.42), glow_mat)
                _glow(bcn)

    # ── 8. Three-tier armored bow command tug bridge tower + mast ──────────
    z_br = -29.8
    y_tug_top = sf.top_y(tug_st, z_br, 0.0)

    t1_h = 2.05
    t1_y = y_tug_top + t1_h * 0.5 - 0.45
    kit.box(parts, 'freighter.tug.t1', kit.ROLE_ARMOUR,
            (0.0, t1_y, z_br), (8.20, t1_h, 9.60), hull_mat,
            bevel=0.16 if detail >= 2 else 0.06, segments=segs)
    if detail >= 2:
        kit.box(parts, 'freighter.bridge.crimson', kit.ROLE_ACCENT,
                (0.0, t1_y + 0.34, z_br - 1.65), (8.40, 0.48, 1.45), hull_mat)

    t2_h = 1.65
    t2_y = t1_y + t1_h * 0.5 + t2_h * 0.5 - 0.30
    t2_z = z_br + 0.65
    kit.box(parts, 'freighter.tug.t2', kit.ROLE_ARMOUR,
            (0.0, t2_y, t2_z), (5.90, t2_h, 6.40), hull_mat,
            bevel=0.14 if detail >= 2 else 0.05, segments=segs)
    if detail >= 2:
        kit.box(parts, 'freighter.tug.t2.visor', kit.ROLE_RECESS,
                (0.0, t2_y + 0.08, t2_z - 3.16), (4.45, 0.42, 0.36), hull_mat)
        for ix in (-1.55, -0.78, 0.0, 0.78, 1.55):
            w = kit.box(glow, 'freighter.tug.t2.win', kit.ROLE_RECESS,
                        (ix, t2_y + 0.08, t2_z - 3.22), (0.46, 0.22, 0.22), glow_mat)
            _glow(w)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            for iz in (-1.65, 0.0, 1.65):
                sw = kit.box(glow, f'freighter.tug.t2.swin.{tag}', kit.ROLE_RECESS,
                             (side * 2.94, t2_y + 0.08, t2_z + iz),
                             (0.22, 0.22, 0.54), glow_mat)
                _glow(sw)

    t3_h = 1.25
    t3_y = t2_y + t2_h * 0.5 + t3_h * 0.5 - 0.24
    t3_z = t2_z + 0.50
    kit.box(parts, 'freighter.tug.t3', kit.ROLE_HULL,
            (0.0, t3_y, t3_z), (3.45, t3_h, 3.80), hull_mat,
            bevel=0.10 if detail >= 2 else 0.04, segments=segs)
    if detail >= 2:
        kit.box(parts, 'freighter.tug.rf', kit.ROLE_TRIM,
                (0.0, t3_y + 0.18, t3_z - 0.35), (4.85, 0.36, 0.58), hull_mat, bevel=0.05)
        mast_h = 3.10
        mast_y = t3_y + t3_h * 0.5 + mast_h * 0.5 - 0.25
        kit.box(parts, 'freighter.tug.mast', kit.ROLE_TRIM,
                (0.0, mast_y, t3_z + 0.22), (0.52, mast_h, 0.56), hull_mat, bevel=0.06)
        kit.box(parts, 'freighter.tug.yardarm', kit.ROLE_TRIM,
                (0.0, mast_y + 0.65, t3_z + 0.22), (2.95, 0.24, 0.28), hull_mat)
        bcn = kit.box(glow, 'freighter.tug.beacon', kit.ROLE_RECESS,
                      (0.0, mast_y + mast_h * 0.5 + 0.04, t3_z + 0.22),
                      (0.32, 0.32, 0.32), glow_mat)
        _glow(bcn)

    # Forward convoy-defense twin turret on bow tug foredeck
    z_tur = -34.2
    _add_tug_turret(parts, glow, 'freighter.turret.bow',
                    (0.0, sf.top_y(tug_st, z_tur, 0.0), z_tur),
                    hull_mat, glow_mat, detail)

    # Twin deeply anchored ventral rescue airlocks under the command tug
    z_air = -29.8
    y_tug_bot = sf.bottom_y(tug_st, z_air, 0.0)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'freighter.rescue.airlock.{tag}', kit.ROLE_ARMOUR,
                (side * 2.40, y_tug_bot - 0.22, z_air),
                (2.20, 0.96, 3.10), hull_mat, bevel=0.10 if detail >= 2 else 0.0)
        kit.cyl(parts, f'freighter.rescue.bore.{tag}', kit.ROLE_RECESS,
                (side * 2.40, y_tug_bot - 0.58, z_air),
                0.78, 0.42, hull_mat, rotation=sf.CYL_ALONG_Y, vertices=12)
        if detail >= 2:
            rl = kit.box(glow, f'freighter.rescue.lamp.{tag}', kit.ROLE_RECESS,
                         (side * 2.40, y_tug_bot - 0.52, z_air - 1.25),
                         (0.42, 0.18, 0.22), glow_mat)
            _glow(rl)

    # ── 9. Stern outboard auxiliary drive pods + thermal radiators + deckhouse
    z_pod = 31.4
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_stern_aux_pod(parts, glow, f'freighter.auxpod.{tag}',
                           stern_st, z_pod, side, hull_mat, glow_mat, detail)

    # Flat upper-aft thermal radiator banks (§G3)
    z_rad = 31.2
    y_rad = sf.top_y(stern_st, z_rad, 0.0) - 0.30
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        hw.radiator(parts, f'freighter.radiator.{tag}', hull_mat,
                    (side * 8.40, y_rad + 0.35, z_rad),
                    (6.80, 0.36, 9.20), detail=detail)

    # Fortified stern engineering deckhouse atop the drive citadel
    z_eng = 28.6
    y_eng = sf.top_y(stern_st, z_eng, 0.0)
    kit.box(parts, 'freighter.stern.deckhouse', kit.ROLE_ARMOUR,
            (0.0, y_eng + 0.85, z_eng), (7.40, 2.30, 8.80), hull_mat,
            bevel=0.16 if detail >= 2 else 0.06, segments=segs)
    if detail >= 2:
        kit.box(parts, 'freighter.stern.crimson', kit.ROLE_ACCENT,
                (0.0, y_eng + 1.25, z_eng + 1.85), (7.60, 0.44, 1.35), hull_mat)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            for iz in (-2.2, 0.0, 2.2):
                ew = kit.box(glow, f'freighter.stern.win.{tag}', kit.ROLE_RECESS,
                             (side * 3.70, y_eng + 1.05, z_eng + iz),
                             (0.24, 0.26, 0.68), glow_mat)
                _glow(ew)

    if detail < 2:
        return

    # ── 10. Bow tug flank strakes, shoulder collars, crimson bands & optics ─
    for tz, ttag in ((-34.2, 'fore'), (-26.0, 'aft')):
        t_hw, t_hh, t_yo, _tch = sf.section(tug_st, tz)
        kit.box(parts, f'freighter.tug.collar.{ttag}.top', kit.ROLE_ARMOUR,
                (0.0, t_yo + t_hh + 0.18, tz),
                (t_hw * 1.66, 0.86, 1.45), hull_mat, bevel=0.14, segments=segs)
        kit.box(parts, f'freighter.tug.collar.{ttag}.keel', kit.ROLE_ARMOUR,
                (0.0, t_yo - t_hh - 0.14, tz),
                (t_hw * 1.50, 0.78, 1.45), hull_mat, bevel=0.14, segments=segs)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            kit.box(parts, f'freighter.tug.collar.{ttag}.{tag}', kit.ROLE_ARMOUR,
                    (side * (t_hw + 0.16), t_yo, tz),
                    (0.86, t_hh * 1.54, 1.45), hull_mat, bevel=0.14, segments=segs)

    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'freighter.tug.strake.hi.{tag}', kit.ROLE_ARMOUR,
                (side * 6.05, 1.65, -30.5),
                (1.10, 1.45, 8.40), hull_mat, bevel=0.12, segments=segs)
        kit.box(parts, f'freighter.tug.strake.lo.{tag}', kit.ROLE_ARMOUR,
                (side * 6.05, -1.15, -30.5),
                (1.10, 1.45, 8.40), hull_mat, bevel=0.12, segments=segs)
        kit.box(parts, f'freighter.tug.band.{tag}', kit.ROLE_ACCENT,
                (side * 6.38, 0.25, -30.5),
                (0.38, 0.56, 7.20), hull_mat)

        # Stern citadel flank armor strakes
        kit.box(parts, f'freighter.stern.strake.{tag}', kit.ROLE_ARMOUR,
                (side * 6.55, 1.45, 29.2),
                (1.10, 1.85, 8.60), hull_mat, bevel=0.12, segments=segs)
        # Bow optic markers
        opt = kit.box(glow, f'freighter.prow.optic.{tag}', kit.ROLE_RECESS,
                      (side * 2.15, n_yo - 1.35, prow_face_z + 0.08),
                      (0.64, 0.28, 0.32), glow_mat)
        _glow(opt)
