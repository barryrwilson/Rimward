"""Veridian Combine Freighter — EXTRACTION CARRIER (Pass C hero resculpt).

Bible §4.1 Freighter: A gigantic open industrial spine carrying ore silos,
refinery drums, detachable claim modules, and tug docks. Keep the
crew/control block small so the cargo scale dominates. It must look
designed to moor outside a station and exchange entire modules.

Pass C design matching veridian/frigate and 01-veridian-combine-ship.png:
  - Monumental open multi-chord industrial spine (~80.5 u long, beam ~29.6 u,
    height ~16.0 u, ht/len ~0.20 — completely replacing the paper-thin 0.03
    ruler!) spanned by 5 heavy machined corporate portal gantry arches
  - Intentionally compact bow crew/control block (~12% of ship length) so
    the colossal 55-unit industrial cargo train dominates the silhouette,
    complete with chamfered Veridian carapace, 3-bay mullioned emerald
    panoramic gallery, compact stepped bridge deck, and telemetry masts
  - Volumetric ore silos (3 port/starboard pairs = 6 huge upright octagonal/
    cylindrical silos with clamping rings, domed caps & emerald level bays)
  - Pressurized horizontal refinery drums (3 massive dorsal cylindrical
    processing drums cradled atop the open spine in machined saddle ribs)
  - Detachable serialized claim modules (3 port/starboard ventral pairs = 6
    oversized pale-sage cantilevered extraction vaults with clamping bands
    and illuminated emerald inspection bay recesses)
  - Swept midship module-handling gantry/cradle wings (§G2 outline-breaker)
  - Exterior armored tug mooring docks (port & stbd aft shoulders with large
    torus docking collars & approach lights) + open aft maintenance deck
    holding a nested compact Veridian light survey scout (§G5)
  - Monumental 8-nozzle hollow-bezeled emerald stern propulsion citadel +
    broad upper-aft flat thermal radiator banks (§G3)

LOD budget: lod0 <= 60k tris, lod1 <= 24k, lod2 <= 8k, lod3 <= 4k.
All parts overlap their host by >= 0.30 u so probe-ship-islands sees
ONE 26-connected body at every LOD (including lod3).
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


def _bow_stations():
    """Compact chamfered bow crew/control block loft (z = -39.6 .. -29.2)."""
    return [
        sf.edge_section(-39.6, 3.60, 1.95, 0.50, k=0.26),  # blunt panoramic survey prow
        sf.fair(        -37.4, 4.75, 2.55, 0.55, k=0.24),  # forward crew block flare
        sf.fair(        -34.0, 5.15, 2.75, 0.55, k=0.24),  # compact crew module core
        sf.fair(        -31.0, 4.85, 2.60, 0.45, k=0.24),  # spine bulkhead transition
        sf.fair(        -29.2, 3.90, 2.35, 0.30, k=0.26),  # anchor into open spine
    ]


def _stern_stations():
    """Monumental stern propulsion citadel loft (z = +26.8 .. +39.2)."""
    return [
        sf.fair(26.8, 4.40, 2.85, 0.20, k=0.24),  # spine/engineering collar
        sf.fair(29.8, 6.10, 3.65, 0.25, k=0.24),  # forward drive bunker
        sf.fair(34.2, 6.50, 3.90, 0.25, k=0.24),  # reactor / drive core
        sf.fair(37.4, 6.10, 3.65, 0.20, k=0.26),  # stern drive shoulder
        sf.fair(39.2, 5.45, 3.30, 0.15, k=0.28),  # stern transom
    ]


def _add_portal_gantry(parts, name, z, hull_mat, detail):
    """Heavy machined corporate portal gantry frame spanning the open spine."""
    bev = 0.16 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    # Central heavy bulkhead collar wrapping the open spine girders
    kit.box(parts, name + '.core', kit.ROLE_HULL,
            (0.0, 0.0, z), (5.80, 6.40, 2.40), hull_mat, bevel=bev, segments=segs)
    # Pale-sage machined upper gantry arch & lateral cargo carrier arms
    kit.box(parts, name + '.arch', kit.ROLE_ARMOUR,
            (0.0, 3.45, z), (13.40, 1.35, 2.10), hull_mat, bevel=bev, segments=segs)
    kit.box(parts, name + '.beam.lo', kit.ROLE_HULL,
            (0.0, -2.95, z), (12.20, 1.25, 2.00), hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.knee.{tag}', kit.ROLE_ARMOUR,
                (side * 6.15, 0.25, z),
                (1.45, 6.80, 2.00), hull_mat, bevel=bev, segments=segs)


def _add_ore_silo(parts, glow, name, loc, side, hull_mat, glow_mat, detail):
    """Massive volumetric upright pressurized ore silo clamped to the spine."""
    x, y, z = loc
    segs = 2 if detail >= 3 else 1
    bev = 0.14 if detail >= 2 else 0.0
    c_verts = 12 if detail >= 3 else (10 if detail >= 2 else 8)

    # Heavy horizontal gantry bracket anchoring silo cleanly into spine
    kit.box(parts, name + '.arm.hi', kit.ROLE_HULL,
            (x - side * 3.10, y + 2.10, z),
            (6.20, 1.15, 2.10), hull_mat, bevel=bev)
    kit.box(parts, name + '.arm.lo', kit.ROLE_HULL,
            (x - side * 3.10, y - 2.10, z),
            (6.20, 1.15, 2.10), hull_mat, bevel=bev)
    # Main upright volumetric pale-sage cylindrical ore silo (r=2.50, h=9.2)
    kit.cyl(parts, name + '.silo', kit.ROLE_ARMOUR,
            (x, y, z), 2.50, 9.20, hull_mat, rotation=_CYL_Y, vertices=c_verts)
    # Domed armored top & bottom pressure caps
    for dy, ctag in ((4.70, 'top'), (-4.70, 'bot')):
        kit.cyl(parts, f'{name}.cap.{ctag}', kit.ROLE_HULL,
                (x, y + dy, z), 2.00, 0.95, hull_mat, rotation=_CYL_Y,
                vertices=c_verts)
    if detail >= 2:
        # Three heavy graphite circumferential clamping bands
        for bi, dy in enumerate((-2.65, 0.0, 2.65)):
            kit.box(parts, f'{name}.band.{bi}', kit.ROLE_HULL,
                    (x, y + dy, z),
                    (5.32, 0.58, 5.32), hull_mat, bevel=0.10, segments=segs)
        # Outboard recessed emerald ore-assay status gauge bay
        kit.box(parts, name + '.recess', kit.ROLE_RECESS,
                (x + side * 2.40, y, z),
                (0.45, 2.60, 1.25), hull_mat)
        gl = kit.box(glow, name + '.glow', kit.ROLE_RECESS,
                     (x + side * 2.52, y, z),
                     (0.24, 1.65, 0.62), glow_mat)
        _glow(gl)


def _add_refinery_drum(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Massive horizontal pressurized refinery drum cradled atop the spine."""
    x, y, z = loc
    bev = 0.12 if detail >= 2 else 0.0
    c_verts = 14 if detail >= 3 else (10 if detail >= 2 else 8)

    # Heavy graphite cradle saddles joining drum cleanly into upper spine rails
    for dz, stag in ((-2.40, 'fore'), (2.40, 'aft')):
        kit.box(parts, f'{name}.saddle.{stag}', kit.ROLE_HULL,
                (x, y - 1.85, z + dz),
                (4.90, 2.95, 1.25), hull_mat, bevel=bev)
    # Main horizontal pressurized pale-sage refinery drum (r=2.15, len=7.8)
    kit.cyl(parts, name + '.drum', kit.ROLE_ARMOUR,
            (x, y, z), 2.15, 7.80, hull_mat, rotation=_CYL_Z, vertices=c_verts)
    # End bulkhead domes
    for dz, etag in ((-4.05, 'fore'), (4.05, 'aft')):
        kit.cyl(parts, f'{name}.end.{etag}', kit.ROLE_TRIM,
                (x, y, z + dz), 1.68, 0.72, hull_mat, rotation=_CYL_Z,
                vertices=c_verts)
    if detail >= 2:
        # Center armored refinery manifold collar + dorsal emerald status strip
        kit.box(parts, name + '.collar', kit.ROLE_HULL,
                (x, y, z), (4.65, 4.65, 1.15), hull_mat, bevel=0.10)
        gl = kit.box(glow, name + '.strip', kit.ROLE_RECESS,
                     (x, y + 2.28, z), (1.10, 0.24, 0.45), glow_mat)
        _glow(gl)


def _add_claim_module(parts, glow, name, loc, side, hull_mat, glow_mat, detail):
    """Detachable cantilevered Veridian claim vault module hung beneath spine."""
    x, y, z = loc
    bev = 0.18 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    # Heavy vertical graphite suspension pylon joining cleanly into lower spine
    kit.box(parts, name + '.pylon', kit.ROLE_HULL,
            (x - side * 0.55, y + 2.90, z),
            (3.40, 3.10, 5.40), hull_mat, bevel=bev)
    # Main oversized beveled pale-sage detachable claim module container
    kit.box(parts, name + '.canister', kit.ROLE_ARMOUR,
            (x, y, z),
            (4.85, 4.40, 7.60), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # External graphite structural clamping bands (signature of concept art)
        for bi, dz in enumerate((-2.35, 0.0, 2.35)):
            kit.box(parts, f'{name}.band.{bi}', kit.ROLE_HULL,
                    (x, y, z + dz),
                    (5.20, 4.72, 0.52), hull_mat, bevel=0.08)
        # Illuminated emerald inspection bay recess on outboard face
        kit.box(parts, name + '.bay.recess', kit.ROLE_RECESS,
                (x + side * 2.34, y - 0.10, z),
                (0.42, 2.15, 3.25), hull_mat)
        gl = kit.box(glow, name + '.bay.glow', kit.ROLE_RECESS,
                     (x + side * 2.44, y - 0.10, z),
                     (0.24, 1.35, 2.10), glow_mat)
        _glow(gl)


def _add_tug_dock(parts, glow, name, loc, side, hull_mat, glow_mat, detail):
    """Exterior armored tug mooring cradle on aft-mid carrier shoulder."""
    x, y, z = loc
    bev = 0.12 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    # Heavy lateral mooring arm anchored into spine
    kit.box(parts, name + '.arm', kit.ROLE_HULL,
            (x - side * 2.50, y, z),
            (5.40, 2.40, 3.60), hull_mat, bevel=bev, segments=segs)
    # Armored dock bumper housing
    kit.box(parts, name + '.pad', kit.ROLE_ARMOUR,
            (x, y, z),
            (2.10, 3.40, 4.80), hull_mat, bevel=bev, segments=segs)
    # Outboard torus mooring collar facing port/starboard
    kit.cyl(parts, name + '.bore', kit.ROLE_RECESS,
            (x + side * 0.96, y, z),
            1.10, 0.65, hull_mat, rotation=_CYL_X,
            vertices=14 if detail >= 3 else 8)
    kit.torus(parts, name + '.ring', kit.ROLE_TRIM,
              (x + side * 1.24, y, z),
              1.18, 0.22, hull_mat, rotation=_CYL_X)
    if detail >= 2:
        for dz, tag in ((-1.75, 'fore'), (1.75, 'aft')):
            kit.box(parts, f'{name}.bumper.{tag}', kit.ROLE_TRIM,
                    (x + side * 1.12, y, z + dz),
                    (0.75, 2.40, 0.55), hull_mat, bevel=0.06)
            gl = kit.box(glow, f'{name}.beacon.{tag}', kit.ROLE_RECESS,
                         (x + side * 1.48, y + 1.05, z + dz),
                         (0.24, 0.34, 0.34), glow_mat)
            _glow(gl)


def _add_nested_scout_bay(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Open aft dorsal cradle bay holding a nested miniature Veridian scout (§G5)."""
    x, y, z = loc
    bev = 0.10 if detail >= 2 else 0.0
    # Heavy open maintenance cradle deck anchored into upper spine
    kit.box(parts, name + '.deck', kit.ROLE_HULL,
            (x, y - 0.85, z),
            (5.60, 1.40, 8.20), hull_mat, bevel=bev)
    kit.box(parts, name + '.recess', kit.ROLE_RECESS,
            (x, y - 0.10, z),
            (4.60, 0.45, 7.00), hull_mat)
    # Retaining side clamp walls
    for sx_w, tag in ((-2.45, 'port'), (2.45, 'stbd')):
        kit.box(parts, f'{name}.wall.{tag}', kit.ROLE_ARMOUR,
                (x + sx_w, y + 0.35, z),
                (0.65, 1.35, 6.80), hull_mat, bevel=bev)
    # Nested miniature Veridian light scout (~5.4 u long) parked inside bay
    kit.box(parts, name + '.scout.hull', kit.ROLE_ARMOUR,
            (x, y + 0.62, z),
            (1.65, 1.05, 5.20), hull_mat, bevel=0.14 if detail >= 2 else 0.0)
    kit.box(parts, name + '.scout.cabin', kit.ROLE_HULL,
            (x, y + 1.24, z - 0.35),
            (1.15, 0.45, 2.15), hull_mat, bevel=0.06 if detail >= 2 else 0.0)
    # Mini ranging vanes on the nested scout
    kit.box(parts, name + '.scout.vanes', kit.ROLE_ARMOUR,
            (x, y + 0.56, z - 0.15),
            (3.45, 0.20, 0.95), hull_mat)
    if detail >= 2:
        vis = kit.box(glow, name + '.scout.visor', kit.ROLE_RECESS,
                      (x, y + 0.72, z - 2.60),
                      (1.05, 0.24, 0.22), glow_mat)
        _glow(vis)


def _add_gantry_wing(parts, glow, name, z_center, side, hull_mat, glow_mat, detail):
    """Sweeping industrial module-handling gantry outrigger wing (§G2)."""
    bev = 0.14 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    # Massive root pylon anchored deep into central spine & mid portal gantry
    kit.box(parts, name + '.root', kit.ROLE_HULL,
            (side * 4.65, -0.30, z_center),
            (5.00, 3.50, 7.40), hull_mat, bevel=bev, segments=segs)
    # Beveled gantry boom extending cleanly past the silos to x ≈ ±13.3 (total beam ~26.6 u)
    kit.box(parts, name + '.boom', kit.ROLE_ARMOUR,
            (side * 9.50, -0.45, z_center + 0.58),
            (6.50, 1.42, 5.05), hull_mat, bevel=bev, segments=segs)
    if detail >= 1:
        # Upper and lower heavy structural spar chords
        for dy, dtag in ((1.02, 'hi'), (-1.02, 'lo')):
            kit.box(parts, f'{name}.spar.{dtag}', kit.ROLE_HULL,
                    (side * 8.75, -0.45 + dy, z_center + 0.52),
                    (5.40, 0.66, 3.30), hull_mat, bevel=0.08 if detail >= 2 else 0.0)
    # Outboard heavy module-capture grapple head pod
    kit.box(parts, name + '.pod', kit.ROLE_ARMOUR,
            (side * 12.50, -0.45, z_center + 0.32),
            (1.60, 2.30, 8.20), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.accent', kit.ROLE_ACCENT,
                (side * 13.26, -0.45, z_center + 0.32),
                (0.26, 0.50, 6.20), hull_mat)
        # Forward module-alignment boom on gantry tip
        kit.cyl(parts, name + '.probe', kit.ROLE_TRIM,
                (side * 12.50, -0.45, z_center - 4.95),
                0.23, 3.25, hull_mat, rotation=_CYL_Z,
                vertices=10 if detail >= 3 else 8)
        nav = kit.box(glow, name + '.navigation-light', kit.ROLE_RECESS,
                      (side * 13.18, -0.45, z_center - 3.25),
                      (0.35, 0.39, 0.54), glow_mat)
        _glow(nav)


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Veridian Combine Extraction Carrier Freighter."""
    _ = (l, b, h)
    bev = 0.16 if detail >= 2 else 0.0
    segs = 2 if detail >= 3 else 1

    # ── 1. Gigantic open multi-chord industrial spine (detail 0+) ───────────
    # Central load-bearing graphite spine core + upper/lower twin structural rails
    kit.box(parts, 'freighter.spine.core', kit.ROLE_HULL,
            (0.0, 0.0, 0.0),
            (3.80, 4.40, 62.50), hull_mat, bevel=bev)
    for sy_r, rtag in ((2.35, 'hi'), (-2.35, 'lo')):
        for sx_r, stag in ((-1.65, 'port'), (1.65, 'stbd')):
            kit.box(parts, f'freighter.spine.rail.{rtag}.{stag}', kit.ROLE_TRIM,
                    (sx_r, sy_r, 0.0),
                    (0.95, 0.85, 60.50), hull_mat, bevel=0.08 if detail >= 2 else 0.0)

    # Periodic heavy corporate portal gantry frames defining the open spine bays
    gantry_zs = (-24.0, -12.0, 0.0, 12.0, 24.0) if detail >= 1 else (-18.0, 0.0, 18.0)
    for gi, gz in enumerate(gantry_zs):
        _add_portal_gantry(parts, f'freighter.gantry.{gi}', gz, hull_mat, detail)

    # ── 2. Intentionally compact bow crew/control block (detail 0+) ─────────
    bow_st = _bow_stations()
    kit.hull_loft(parts, 'freighter.bow.hull', kit.ROLE_HULL, bow_st, hull_mat)
    # Pale-sage machined upper carapace on the compact crew head
    kit.box(parts, 'freighter.bow.carapace', kit.ROLE_ARMOUR,
            (0.0, 2.75, -34.40),
            (8.80, 1.85, 9.20), hull_mat, bevel=0.26 if detail >= 2 else 0.0, segments=segs)
    # Compact stepped command bridge house atop the bow crew block
    kit.box(parts, 'freighter.bow.bridge.t1', kit.ROLE_ARMOUR,
            (0.0, 4.25, -33.20),
            (6.20, 1.45, 5.60), hull_mat, bevel=0.16 if detail >= 2 else 0.0, segments=segs)
    kit.box(parts, 'freighter.bow.bridge.t2', kit.ROLE_HULL,
            (0.0, 5.25, -32.80),
            (4.20, 0.95, 3.40), hull_mat, bevel=0.12 if detail >= 2 else 0.0, segments=segs)

    # Panoramic recessed emerald bow observation gallery (signature Veridian prow)
    prow_z = -38.95
    kit.box(parts, 'freighter.bow.brow', kit.ROLE_ARMOUR,
            (0.0, 1.55, prow_z),
            (7.50, 1.05, 2.40), hull_mat, bevel=0.16 if detail >= 2 else 0.0, segments=segs)
    kit.box(parts, 'freighter.bow.chin', kit.ROLE_HULL,
            (0.0, -0.55, prow_z + 0.30),
            (7.10, 1.15, 2.30), hull_mat, bevel=0.14 if detail >= 2 else 0.0, segments=segs)
    kit.box(parts, 'freighter.bow.gallery', kit.ROLE_RECESS,
            (0.0, 0.52, prow_z - 0.15),
            (6.85, 1.15, 1.85), hull_mat)
    win_z = prow_z - 1.02
    for wx in (-2.05, 0.0, 2.05):
        gw = kit.box(glow, 'freighter.bow.window', kit.ROLE_RECESS,
                     (wx, 0.52, win_z),
                     (1.62, 0.68, 0.24), glow_mat)
        _glow(gw)
    if detail >= 1:
        for mx in (-3.05, -1.02, 1.02, 3.05):
            kit.box(parts, 'freighter.bow.mullion', kit.ROLE_HULL,
                    (mx, 0.52, win_z - 0.04),
                    (0.32, 1.24, 0.38), hull_mat)
        kit.box(parts, 'freighter.bow.accent', kit.ROLE_ACCENT,
                (0.0, -0.18, win_z + 0.04),
                (7.15, 0.24, 0.36), hull_mat)
    if detail >= 2:
        # Bridge slits & twin telemetry masts on the compact bow block
        for bx_w in (-1.15, 0.0, 1.15):
            bw = kit.box(glow, 'freighter.bridge.win', kit.ROLE_RECESS,
                         (bx_w, 5.28, -34.52),
                         (0.75, 0.28, 0.22), glow_mat)
            _glow(bw)
        for mz, mh, tag in ((-33.0, 3.60, 'fore'), (-31.6, 2.75, 'aft')):
            kit.box(parts, f'freighter.mast.{tag}', kit.ROLE_TRIM,
                    (0.0, 5.65 + mh * 0.5 - 0.15, mz),
                    (0.36, mh, 0.38), hull_mat)
            kit.box(parts, f'freighter.mast.bar.{tag}', kit.ROLE_TRIM,
                    (0.0, 5.65 + mh * 0.64, mz),
                    (2.55, 0.22, 0.24), hull_mat)
            mb = kit.box(glow, f'freighter.mast.beacon.{tag}', kit.ROLE_RECESS,
                         (0.0, 5.65 + mh - 0.12, mz),
                         (0.28, 0.28, 0.28), glow_mat)
            _glow(mb)

    # ── 3. Monumental 8-nozzle hollow emerald stern propulsion block (detail 0+)
    stern_st = _stern_stations()
    kit.hull_loft(parts, 'freighter.stern.hull', kit.ROLE_HULL, stern_st, hull_mat)
    kit.box(parts, 'freighter.stern.carapace', kit.ROLE_ARMOUR,
            (0.0, 3.65, 33.40),
            (11.40, 2.15, 10.60), hull_mat, bevel=0.26 if detail >= 2 else 0.0, segments=segs)
    kit.box(parts, 'freighter.stern.belly', kit.ROLE_HULL,
            (0.0, -3.20, 33.40),
            (9.80, 1.85, 10.20), hull_mat, bevel=0.20 if detail >= 2 else 0.0, segments=segs)

    z_stern = 39.20
    kit.box(parts, 'freighter.stern.core', kit.ROLE_RECESS,
            (0.0, 0.15, z_stern - 0.35),
            (10.60, 6.20, 2.20), hull_mat)
    # 2 side banks × 4 nozzles (2 columns × 2 rows) = 8 massive hollow ion drives
    n_verts = 14 if detail >= 3 else (10 if detail >= 2 else 8)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'freighter.drive.bank.{tag}', kit.ROLE_ARMOUR,
                (side * 3.45, 0.20, z_stern - 0.55),
                (4.60, 5.80, 3.40), hull_mat, bevel=0.18 if detail >= 2 else 0.0, segments=segs)
        cols = (-1.15, 1.15) if detail >= 1 else (0.0,)
        rows = (-1.35, 1.45)
        ni = 0
        for dx_c in cols:
            for dy_r in rows:
                nx = side * 3.45 + dx_c
                ny = 0.20 + dy_r
                # Bell spans [z_stern + 0.35, z_stern + 1.35]
                kit.cyl(parts, f'freighter.drive.bell.{tag}.{ni}', kit.ROLE_RECESS,
                        (nx, ny, z_stern + 0.85),
                        0.82, 1.00, hull_mat, rotation=_CYL_Z, vertices=n_verts)
                if detail >= 1:
                    kit.torus(parts, f'freighter.drive.lip.{tag}.{ni}', kit.ROLE_TRIM,
                              (nx, ny, z_stern + 1.45),
                              0.78, 0.155, hull_mat, rotation=_CYL_Z)
                ex = kit.cyl(glow, f'freighter.drive.glow.{tag}.{ni}', kit.ROLE_RECESS,
                             (nx, ny, z_stern + 1.38),
                             0.62, 0.30, glow_mat, rotation=_CYL_Z, vertices=n_verts)
                _glow(ex)
                ni += 1

    # ── 4. Massive volumetric ore silos, refinery drums & claim modules ─────
    # Scale repeat counts cleanly by LOD while preserving full volume even at lod3
    silo_zs = (-18.0, -6.0, 6.0) if detail >= 1 else (-18.0, 6.0)
    for si, sz in enumerate(silo_zs):
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            _add_ore_silo(parts, glow, f'freighter.silo.{si}.{tag}',
                          (side * 6.50, 0.40, sz), side,
                          hull_mat, glow_mat, detail)

    drum_zs = (-18.0, -6.0, 6.0) if detail >= 1 else (-6.0,)
    for di, dz in enumerate(drum_zs):
        _add_refinery_drum(parts, glow, f'freighter.drum.{di}',
                           (0.0, 5.60, dz), hull_mat, glow_mat, detail)

    claim_zs = (-18.0, -6.0, 6.0) if detail >= 1 else (-18.0, 6.0)
    for ci, cz in enumerate(claim_zs):
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            _add_claim_module(parts, glow, f'freighter.claim.{ci}.{tag}',
                              (side * 3.85, -5.85, cz), side,
                              hull_mat, glow_mat, detail)

    # ── 5. Wide midship module-handling cradle wings (§G2) ──────────────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_gantry_wing(parts, glow, f'freighter.wing.{tag}',
                         0.0, side, hull_mat, glow_mat, detail)

    # ── 6. Upper-aft flat thermal radiator banks (§G3) ──────────────────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'freighter.rad.root.{tag}', kit.ROLE_HULL,
                (side * 6.20, 4.10, 34.40),
                (2.40, 1.05, 8.40), hull_mat, bevel=bev)
        kit.box(parts, f'freighter.rad.fin.{tag}', kit.ROLE_RECESS,
                (side * 8.95, 4.45, 34.80),
                (5.20, 0.36, 9.20), hull_mat, bevel=0.06 if detail >= 2 else 0.0)

    if detail < 1:
        return

    # ── 7. Exterior armored tug docks + open nested scout bay (§G5) ─────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_tug_dock(parts, glow, f'freighter.tug.{tag}',
                      (side * 6.45, -0.10, 18.0), side,
                      hull_mat, glow_mat, detail)

    _add_nested_scout_bay(parts, glow, 'freighter.bay',
                          (0.0, 3.65, 18.0), hull_mat, glow_mat, detail)

    if detail < 2:
        return

    # ── 8. Spine walkway beacons & stern engineering viewport accents ───────
    n_lamp = 6 if detail >= 3 else 3
    for li in range(n_lamp):
        lz = -24.0 + li * (48.0 / max(n_lamp - 1, 1))
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            lp = kit.box(glow, f'freighter.navigation-light.{li}.{tag}', kit.ROLE_RECESS,
                         (side * 2.18, 2.40, lz),
                         (0.24, 0.24, 0.38), glow_mat)
            _glow(lp)

    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'freighter.stern.recess.{tag}', kit.ROLE_RECESS,
                (side * 6.42, 0.55, 33.40),
                (0.45, 1.55, 6.40), hull_mat)
        for wi in range(4 if detail >= 3 else 2):
            wz = 31.0 + wi * (4.80 / max((4 if detail >= 3 else 2) - 1, 1))
            sw = kit.box(glow, f'freighter.stern.win.{tag}.{wi}', kit.ROLE_RECESS,
                         (side * 6.62, 0.55, wz),
                         (0.22, 0.36, 0.65), glow_mat)
            _glow(sw)
