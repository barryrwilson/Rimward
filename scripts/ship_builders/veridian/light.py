"""Veridian Combine Light — CLAIM SCOUT (Pass C hero resculpt).

Bible §4.1 Light: A narrow sensor-first dart with a small pressure cabin
behind a large faceted survey head. Add two detachable sample canisters
and thin lateral ranging vanes. Almost no weapon mass.

Pass C design matching veridian/frigate and 01-veridian-combine-ship.png:
  - Chamfered octagonal graphite/alloy hull loft (~7.6 u long, ht/len ~0.26)
    shedding the flat wafer silhouette while keeping a crisp sensor-dart read
  - Large faceted survey head at the bow: overhanging pale-sage brow and
    dark-graphite chin framing a recessed wide emerald panoramic optical
    gallery (central torus-bezeled primary optic + twin side survey panes)
  - Compact stepped pale-sage pressure cabin behind the survey head with
    machined circumferential bulkhead collars and recessed emerald cockpit
    instrument slits
  - Two detachable serialized sample canisters clamped into armored flank
    cradles (pale-sage canisters, dark clamping bands, emerald status slits)
  - Thin swept lateral ranging vanes (§G2 outline-breaker) braced by upper
    and lower spar ribs, ending in outboard ranging pods + forward needle
    booms and nav lights
  - Twin hollow-bezeled emerald stern ion drive nozzles (kit.torus trim
    lip + recessed bell + proud glowing core) and zero weapon mass

All parts overlap their host by >= 0.12 u and keep thickness >= 0.10 u so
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


def _light_stations():
    """Eight-station chamfered sensor-dart hull loft (nose -3.72, stern +3.48)."""
    return [
        sf.edge_section(-3.72, 0.82, 0.46,  0.04, k=0.22),  # broad faceted survey head face
        sf.edge_section(-3.05, 1.00, 0.58,  0.06, k=0.24),  # survey head shoulder
        sf.fair(        -2.10, 0.94, 0.56,  0.05, k=0.24),  # head/cabin waist collar
        sf.fair(        -0.95, 0.98, 0.60,  0.06, k=0.24),  # pressure cabin core
        sf.fair(         0.35, 0.92, 0.54,  0.02, k=0.24),  # canister bay midship taper
        sf.fair(         1.55, 0.86, 0.48,  0.00, k=0.26),  # aft engineering collar
        sf.fair(         2.60, 0.78, 0.44, -0.02, k=0.26),  # drive shoulder taper
        sf.fair(         3.48, 0.68, 0.40, -0.02, k=0.28),  # stern transom
    ]


def _add_collar(parts, name, stations, z, depth, proud, hull_mat, detail):
    """Machined corporate bulkhead collar wrapping top and flanks."""
    hw_s, hh_s, yo_s, _ch = sf.section(stations, z)
    bev = 0.045 if detail >= 2 else 0.02
    segs = 2 if detail >= 3 else 1

    kit.box(parts, name + '.cap', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.25, z),
            (hw_s * 1.68, proud + 0.16, depth),
            hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.rib.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.22), yo_s + 0.02, z),
                (proud + 0.16, hh_s * 1.56, depth),
                hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.trench', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.54),
                (hw_s * 2.04, hh_s * 1.84, max(depth * 0.34, 0.12)), hull_mat)


def _add_sample_canister(parts, glow, name, loc, side, hull_mat, glow_mat, detail):
    """Detachable serialized Veridian sample canister clamped to a flank cradle."""
    x, y, z = loc
    bev = 0.04 if detail >= 2 else 0.02
    segs = 2 if detail >= 3 else 1

    # Heavy dark-graphite mounting saddle anchored deep into the flank
    kit.box(parts, name + '.cradle', kit.ROLE_HULL,
            (x - side * 0.26, y, z),
            (0.56, 0.44, 1.56), hull_mat, bevel=0.03)
    # Main pale-sage cylindrical/faceted sample pressure canister
    kit.cyl(parts, name + '.canister', kit.ROLE_ARMOUR,
            (x, y, z), 0.28, 1.72, hull_mat, rotation=_CYL_Z,
            vertices=12 if detail >= 3 else 8)
    # Machined forward & aft end caps
    for dz, etag in ((-0.86, 'fore'), (0.86, 'aft')):
        kit.cyl(parts, f'{name}.cap.{etag}', kit.ROLE_TRIM,
                (x, y, z + dz), 0.23, 0.16, hull_mat, rotation=_CYL_Z,
                vertices=10 if detail >= 3 else 8)
    if detail >= 2:
        # Clamping retainer bands around the canister
        for bi, dz in enumerate((-0.48, 0.0, 0.48)):
            kit.box(parts, f'{name}.band.{bi}', kit.ROLE_HULL,
                    (x - side * 0.04, y, z + dz),
                    (0.64, 0.62, 0.14), hull_mat, bevel=bev, segments=segs)
        # Recessed emerald sample-assay status slit on outboard face
        kit.box(parts, name + '.recess', kit.ROLE_RECESS,
                (x + side * 0.24, y, z),
                (0.12, 0.20, 0.48), hull_mat)
        gl = kit.box(glow, name + '.status', kit.ROLE_RECESS,
                     (x + side * 0.28, y, z),
                     (0.10, 0.12, 0.30), glow_mat)
        _glow(gl)


def _add_ranging_vane(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Thin swept corporate ranging vane (§G2) with outboard survey emitter pod."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.035 if detail >= 2 else 0.02
    segs = 2 if detail >= 3 else 1

    # Root housing embedded deeply into the midship flank
    kit.box(parts, name + '.root', kit.ROLE_HULL,
            (side * (hw_s + 0.06), yo_s - 0.06, z_center),
            (0.56, 0.48, 1.50), hull_mat, bevel=bev, segments=segs)

    # Swept thin ranging vane blade reaching out to x ≈ ±2.10
    vane_w = 1.08
    x_vane = side * (hw_s + 0.22 + vane_w * 0.5)
    kit.box(parts, name + '.blade', kit.ROLE_ARMOUR,
            (x_vane, yo_s - 0.08, z_center + 0.20),
            (vane_w, 0.14, 1.05), hull_mat, bevel=0.025, segments=segs)

    # Bracing upper & lower machined spar ribs
    if detail >= 2:
        for dy, dtag in ((0.12, 'hi'), (-0.12, 'lo')):
            kit.box(parts, f'{name}.spar.{dtag}', kit.ROLE_HULL,
                    (side * (hw_s + 0.42), yo_s - 0.08 + dy, z_center + 0.16),
                    (0.72, 0.10, 0.62), hull_mat, bevel=0.02)

    # Compact outboard ranging emitter pod + forward survey needle boom
    x_tip = side * (hw_s + 0.22 + vane_w - 0.04)
    kit.box(parts, name + '.pod', kit.ROLE_ARMOUR,
            (x_tip, yo_s - 0.08, z_center + 0.08),
            (0.28, 0.30, 1.48), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.stripe', kit.ROLE_ACCENT,
                (x_tip + side * 0.12, yo_s - 0.08, z_center + 0.08),
                (0.10, 0.10, 0.96), hull_mat)
        # Forward survey ranging probe needle
        kit.cyl(parts, name + '.needle', kit.ROLE_TRIM,
                (x_tip, yo_s - 0.08, z_center - 0.98),
                0.055, 0.88, hull_mat, rotation=_CYL_Z,
                vertices=10 if detail >= 3 else 8)
        nav = kit.box(glow, name + '.navigation-light', kit.ROLE_RECESS,
                      (x_tip + side * 0.11, yo_s - 0.08, z_center - 0.56),
                      (0.10, 0.10, 0.14), glow_mat)
        _glow(nav)


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Veridian Combine Claim Scout."""
    _ = (l, b, h)
    stations = _light_stations()
    bev = 0.055 if detail >= 2 else 0.03
    segs = 2 if detail >= 3 else 1

    # ── 1. Chamfered graphite/alloy primary sensor-dart hull (detail 0+) ────
    kit.hull_loft(parts, 'light.hull', kit.ROLE_HULL, stations, hull_mat)

    # Pale-sage machined upper armor carapace over dark-graphite lower body
    # Survey head leads broadly while aft carapace tapers sleekly toward stern
    kit.box(parts, 'light.carapace.head', kit.ROLE_ARMOUR,
            (0.0, 0.56, -2.88),
            (1.76, 0.40, 1.66), hull_mat, bevel=0.08, segments=segs)
    kit.box(parts, 'light.carapace.cabin', kit.ROLE_ARMOUR,
            (0.0, 0.58, -0.45),
            (1.72, 0.42, 2.95), hull_mat, bevel=0.09, segments=segs)
    kit.taper_block(parts, 'light.carapace.aft', kit.ROLE_ARMOUR,
                    (0.0, 0.42, 2.15),
                    (1.42, 0.34, 2.35), hull_mat,
                    front=(1.04, 1.04), back=(0.86, 0.84), bevel=0.06)

    # Deep dark-graphite structural under-keel spine (adds true volumetric belly)
    kit.box(parts, 'light.keel.core', kit.ROLE_HULL,
            (0.0, -0.44, -0.10),
            (1.24, 0.54, 6.20), hull_mat, bevel=0.06, segments=segs)
    # Forward ventral terrain-mapping optical pod
    kit.box(parts, 'light.assay.chin', kit.ROLE_ARMOUR,
            (0.0, -0.72, -2.25),
            (0.92, 0.38, 1.75), hull_mat, bevel=0.05, segments=segs)

    # ── 2. Large faceted bow survey head & emerald optic gallery (detail 0+) ─
    nhw, _nhh, nyo, _nch = sf.section(stations, -3.72)
    prow_z = -3.48
    # Overhanging beveled survey brow & lower armored chin lip
    kit.box(parts, 'light.survey-head.brow', kit.ROLE_ARMOUR,
            (0.0, nyo + 0.34, prow_z + 0.08),
            (nhw * 2.08, 0.32, 0.92), hull_mat, bevel=0.06, segments=segs)
    kit.box(parts, 'light.survey-head.chin', kit.ROLE_HULL,
            (0.0, nyo - 0.34, prow_z + 0.14),
            (nhw * 1.94, 0.32, 0.86), hull_mat, bevel=0.06, segments=segs)
    # Recessed dark sensor gallery housing
    kit.box(parts, 'light.survey-head.gallery', kit.ROLE_RECESS,
            (0.0, nyo + 0.02, prow_z - 0.04),
            (nhw * 1.88, 0.42, 0.68), hull_mat, bevel=0.03)
    # Central machined torus survey lens bezel + glowing emerald aperture core
    lens_z = prow_z - 0.36
    kit.torus(parts, 'light.survey-head.bezel', kit.ROLE_TRIM,
              (0.0, nyo + 0.02, lens_z - 0.02),
              0.20, 0.048, hull_mat, rotation=_CYL_Z)
    gl_c = kit.cyl(glow, 'light.survey-head.lens', kit.ROLE_RECESS,
                   (0.0, nyo + 0.02, lens_z),
                   0.16, 0.12, glow_mat, rotation=_CYL_Z,
                   vertices=12 if detail >= 3 else 8)
    _glow(gl_c)
    # Flanking emerald survey viewport panes + dark mullions
    for sx_w in (-0.48, 0.48):
        gw = kit.box(glow, 'light.survey-head.pane', kit.ROLE_RECESS,
                     (sx_w, nyo + 0.02, lens_z + 0.01),
                     (0.32, 0.22, 0.12), glow_mat)
        _glow(gw)
    for mx in (-0.72, -0.26, 0.26, 0.72):
        kit.box(parts, 'light.survey-head.mullion', kit.ROLE_HULL,
                (mx, nyo + 0.02, lens_z - 0.01),
                (0.10, 0.44, 0.16), hull_mat, bevel=0.015)
    # Emerald corporate accent band along lower survey prow lip
    kit.box(parts, 'light.survey-head.accent', kit.ROLE_ACCENT,
            (0.0, nyo - 0.22, lens_z + 0.04),
            (nhw * 1.96, 0.10, 0.16), hull_mat)

    # ── 3. Twin hollow-bezeled emerald stern ion drives (detail 0+) ─────────
    dhw, dhh, dyo, _dch = sf.section(stations, 3.48)
    z_stern = 3.48
    kit.box(parts, 'light.stern.core', kit.ROLE_RECESS,
            (0.0, dyo, z_stern - 0.08),
            (dhw * 1.88, dhh * 1.72, 0.62), hull_mat, bevel=0.04)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        bx = side * 0.42
        kit.box(parts, f'light.drive.pod.{tag}', kit.ROLE_ARMOUR,
                (bx, dyo + 0.02, z_stern - 0.16),
                (0.62, 0.68, 0.96), hull_mat, bevel=0.05, segments=segs)
        # Bell spans [z_stern + 0.07, z_stern + 0.35]
        kit.cyl(parts, f'light.drive.bell.{tag}', kit.ROLE_RECESS,
                (bx, dyo + 0.02, z_stern + 0.21),
                0.22, 0.28, hull_mat, rotation=_CYL_Z,
                vertices=14 if detail >= 3 else 10)
        # Hollow trim torus lip at z_stern + 0.38 (overlaps bell end cleanly)
        kit.torus(parts, f'light.drive.lip.{tag}', kit.ROLE_TRIM,
                  (bx, dyo + 0.02, z_stern + 0.38),
                  0.21, 0.048, hull_mat, rotation=_CYL_Z)
        # Proud glowing emerald core spans [z_stern + 0.31, z_stern + 0.43]
        ex = kit.cyl(glow, f'light.drive.glow.{tag}', kit.ROLE_RECESS,
                     (bx, dyo + 0.02, z_stern + 0.37),
                     0.165, 0.12, glow_mat, rotation=_CYL_Z,
                     vertices=12 if detail >= 3 else 8)
        _glow(ex)

    if detail < 1:
        return

    # ── 4. Machined bulkhead collars + stepped dorsal pressure cabin ────────
    _add_collar(parts, 'light.collar.fore', stations, -2.02, 0.38, 0.14, hull_mat, detail)
    _add_collar(parts, 'light.collar.aft', stations, 1.38, 0.38, 0.14, hull_mat, detail)

    # Compact stepped pressure cabin module behind the survey head
    kit.box(parts, 'light.cabin.base', kit.ROLE_ARMOUR,
            (0.0, 0.92, -0.82),
            (1.24, 0.42, 2.05), hull_mat, bevel=0.06, segments=segs)
    kit.box(parts, 'light.cabin.cap', kit.ROLE_HULL,
            (0.0, 1.14, -0.68),
            (0.86, 0.22, 1.24), hull_mat, bevel=0.04, segments=segs)
    if detail >= 2:
        kit.box(parts, 'light.cabin.accent', kit.ROLE_ACCENT,
                (0.0, 1.00, -0.82),
                (1.28, 0.10, 1.56), hull_mat)
        # Recessed emerald cabin forward visor panes
        for cx_w in (-0.24, 0.24):
            cw = kit.box(glow, 'light.cabin.win', kit.ROLE_RECESS,
                         (cx_w, 0.96, -1.84),
                         (0.32, 0.12, 0.10), glow_mat)
            _glow(cw)
        # Compact dorsal telemetry sensor mast on aft cabin spine
        kit.box(parts, 'light.mast.post', kit.ROLE_TRIM,
                (0.0, 1.36, 0.22),
                (0.12, 0.48, 0.16), hull_mat, bevel=0.02)
        kit.box(parts, 'light.mast.bar', kit.ROLE_TRIM,
                (0.0, 1.46, 0.22),
                (0.56, 0.10, 0.10), hull_mat)
        mb = kit.box(glow, 'light.mast.beacon', kit.ROLE_RECESS,
                     (0.0, 1.62, 0.22),
                     (0.10, 0.10, 0.10), glow_mat)
        _glow(mb)

    # ── 5. Two detachable serialized sample canisters (port & stbd aft) ─────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_sample_canister(parts, glow, f'light.sample.{tag}',
                             (side * 1.12, -0.06, 1.65), side,
                             hull_mat, glow_mat, detail)

    # ── 6. Thin swept lateral ranging vanes (§G2) ───────────────────────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_ranging_vane(parts, glow, f'light.vane.{tag}',
                          stations, -0.45, side, hull_mat, glow_mat, detail)

    if detail < 2:
        return

    # ── 7. Flank sensor slits, ventral scanner lens & deck plate accents ────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Forward survey cheek sensor recess
        kit.box(parts, f'light.cheek.recess.{tag}', kit.ROLE_RECESS,
                (side * 0.96, 0.08, -2.75),
                (0.14, 0.28, 0.86), hull_mat)
        cw = kit.box(glow, f'light.cheek.optic.{tag}', kit.ROLE_RECESS,
                     (side * 1.02, 0.08, -2.75),
                     (0.10, 0.12, 0.48), glow_mat)
        _glow(cw)
        # Machined foredeck flush armor tiles
        for pi in range(2 if detail >= 3 else 1):
            pz = -3.15 + pi * 0.72
            kit.box(parts, f'light.deck.plate.{tag}.{pi}', kit.ROLE_TRIM,
                    (side * 0.44, 0.76, pz),
                    (0.54, 0.10, 0.52), hull_mat, bevel=0.02)

    # Ventral assay chin emerald scanner eye
    kit.torus(parts, 'light.assay.bezel', kit.ROLE_TRIM,
              (0.0, -0.72, -3.12), 0.14, 0.038, hull_mat, rotation=_CYL_Z)
    vg = kit.cyl(glow, 'light.assay.optic', kit.ROLE_RECESS,
                 (0.0, -0.72, -3.10), 0.11, 0.10, glow_mat, rotation=_CYL_Z,
                 vertices=10)
    _glow(vg)
