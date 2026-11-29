"""Veridian Combine Cutter — INSPECTION LAUNCH (Pass C hero resculpt).

Bible §4.1 Cutter: A slim enforcement hull with a forward docking/impound
collar, evidence lockers along the spine, and paired survey drones nested
flush into the sides.

Pass C design matching veridian/frigate and 01-veridian-combine-ship.png:
  - Crisp 10-station chamfered enforcement hull loft (~11.6 u long, ht/len
    ~0.26) with pale-sage machined upper carapace over dark-graphite keel
  - Unmistakable bow docking/impound collar (HUMAN collarR=0.62 torus ring,
    recessed dark airlock bore, 4 radial magnetic grapple jaws, emerald
    alignment beacons) framed beneath a stepped overhanging bridge brow
    with 3-pane mullioned panoramic emerald viewport
  - Serialized beveled pale-sage evidence lockers arrayed cleanly along
    the central dorsal spine with dark clamping straps and emerald seals
  - Paired Veridian hex survey drones nested flush into recessed port and
    starboard midship launch bays (each with mini pale-sage hull, side pods,
    and forward emerald optic visor)
  - Ventral-biased corporate inspection/cradle wings (§G2 outline-breaker)
    with outboard sensor/grapple pods and forward probe booms
  - Compact dorsal customs precision turret + twin-banked 4-nozzle hollow
    emerald stern ion drive transom + upper-aft flat thermal radiators

All parts overlap their host by >= 0.14 u and keep thickness >= 0.10 u so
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


def _cutter_stations():
    """Ten-station slim chamfered enforcement hull loft (nose -5.35, stern +5.30)."""
    return [
        sf.edge_section(-5.35, 0.96, 0.58, -0.04, k=0.24),  # impound collar bulkhead
        sf.edge_section(-4.45, 1.24, 0.74,  0.04, k=0.24),  # forward inspection deck
        sf.fair(        -3.20, 1.38, 0.84,  0.08, k=0.24),  # bridge shoulder
        sf.fair(        -1.75, 1.44, 0.88,  0.08, k=0.24),  # bow/mid collar
        sf.fair(        -0.20, 1.42, 0.86,  0.06, k=0.24),  # midship drone bay waist
        sf.fair(         1.35, 1.44, 0.88,  0.06, k=0.24),  # evidence spine core
        sf.fair(         2.65, 1.36, 0.84,  0.04, k=0.26),  # mid/stern collar
        sf.fair(         3.80, 1.24, 0.76,  0.02, k=0.26),  # aft engineering
        sf.fair(         4.65, 1.12, 0.68,  0.00, k=0.26),  # stern drive shoulder
        sf.fair(         5.30, 0.98, 0.60,  0.00, k=0.28),  # stern transom
    ]


def _add_collar(parts, name, stations, z, depth, proud, hull_mat, detail):
    """Machined corporate bulkhead collar wrapping top and flanks."""
    hw_s, hh_s, yo_s, _ch = sf.section(stations, z)
    bev = 0.055 if detail >= 2 else 0.025
    segs = 2 if detail >= 3 else 1

    kit.box(parts, name + '.cap', kit.ROLE_ARMOUR,
            (0.0, yo_s + hh_s + proud * 0.28, z),
            (hw_s * 1.66, proud + 0.18, depth),
            hull_mat, bevel=bev, segments=segs)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        kit.box(parts, f'{name}.rib.{tag}', kit.ROLE_ARMOUR,
                (side * (hw_s + proud * 0.24), yo_s + 0.02, z),
                (proud + 0.18, hh_s * 1.56, depth),
                hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.trench', kit.ROLE_RECESS,
                (0.0, yo_s, z + depth * 0.56),
                (hw_s * 2.04, hh_s * 1.84, max(depth * 0.30, 0.12)), hull_mat)


def _add_flush_survey_drone(parts, glow, name, loc, side, hull_mat, glow_mat, detail):
    """Recessed flank bay with a Veridian survey drone nested flush inside."""
    x, y, z = loc
    bev = 0.04 if detail >= 2 else 0.02
    segs = 2 if detail >= 3 else 1

    # Recessed dark launch bay pocket anchored deeply into the cutter flank
    kit.box(parts, name + '.bay.frame', kit.ROLE_HULL,
            (x - side * 0.16, y, z),
            (0.64, 0.94, 2.38), hull_mat, bevel=0.04, segments=segs)
    kit.box(parts, name + '.bay.recess', kit.ROLE_RECESS,
            (x + side * 0.04, y, z),
            (0.32, 0.72, 2.04), hull_mat)
    # Upper and lower armored bay guide lips framing the nested drone
    for dy, dtag in ((0.44, 'hi'), (-0.44, 'lo')):
        kit.box(parts, f'{name}.bay.lip.{dtag}', kit.ROLE_ARMOUR,
                (x + side * 0.04, y + dy, z),
                (0.46, 0.16, 2.26), hull_mat, bevel=0.025)

    # Flush-nested Veridian faceted survey drone body overlapping bay floor
    kit.box(parts, name + '.drone.hull', kit.ROLE_ARMOUR,
            (x + side * 0.16, y, z),
            (0.42, 0.48, 1.62), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Twin compact drone sensor pods on top & bottom of the nested drone
        for dy, dtag in ((0.24, 'hi'), (-0.24, 'lo')):
            kit.box(parts, f'{name}.drone.pod.{dtag}', kit.ROLE_HULL,
                    (x + side * 0.22, y + dy, z + 0.12),
                    (0.24, 0.14, 1.02), hull_mat, bevel=0.02)
        # Drone clamping bar (forward visor glow is emitted as a single shared
        # span in build_cutter so lod0 emissive stays exact-deduped at 360 v)
        kit.box(parts, name + '.drone.clamp', kit.ROLE_TRIM,
                (x + side * 0.34, y, z + 0.10),
                (0.12, 0.52, 0.16), hull_mat)


def _add_evidence_locker(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Serialized pale-sage evidence locker module clamped onto the dorsal spine."""
    x, y, z = loc
    bev = 0.04 if detail >= 2 else 0.02
    segs = 2 if detail >= 3 else 1

    # Base seat overlapping dorsal carapace solidly
    kit.box(parts, name + '.seat', kit.ROLE_HULL,
            (x, y - 0.14, z),
            (1.38, 0.26, 0.96), hull_mat, bevel=0.02)
    # Serialized beveled pale-sage vault canister
    kit.box(parts, name + '.locker', kit.ROLE_ARMOUR,
            (x, y + 0.12, z),
            (1.26, 0.44, 0.88), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        # Center dark graphite security clamp strap
        kit.box(parts, name + '.strap', kit.ROLE_HULL,
                (x, y + 0.14, z),
                (1.34, 0.48, 0.16), hull_mat, bevel=0.02)


def _add_cradle_wing(parts, glow, name, stations, z_center, side, hull_mat, glow_mat, detail):
    """Ventral-biased corporate inspection/cradle outrigger wing (§G2)."""
    hw_s, _hh_s, yo_s, _ch = sf.section(stations, z_center)
    bev = 0.05 if detail >= 2 else 0.025
    segs = 2 if detail >= 3 else 1

    # Heavy root housing anchored deep into lower midship flank
    kit.box(parts, name + '.root', kit.ROLE_HULL,
            (side * (hw_s + 0.12), yo_s - 0.34, z_center),
            (0.76, 0.62, 2.05), hull_mat, bevel=bev, segments=segs)
    # Swept inspection cradle wing blade extending to x ≈ ±2.75 (spanX ≈ 5.5 u)
    wing_w = 1.24
    x_wing = side * (hw_s + 0.24 + wing_w * 0.5)
    kit.box(parts, name + '.blade', kit.ROLE_ARMOUR,
            (x_wing, yo_s - 0.40, z_center + 0.22),
            (wing_w, 0.22, 1.56), hull_mat, bevel=0.035, segments=segs)
    if detail >= 2:
        for dy, dtag in ((0.16, 'hi'), (-0.16, 'lo')):
            kit.box(parts, f'{name}.spar.{dtag}', kit.ROLE_HULL,
                    (side * (hw_s + 0.50), yo_s - 0.40 + dy, z_center + 0.18),
                    (0.84, 0.12, 0.98), hull_mat, bevel=0.02)
    # Outboard inspection grapple/sensor pod
    x_tip = side * (hw_s + 0.24 + wing_w - 0.04)
    kit.box(parts, name + '.pod', kit.ROLE_ARMOUR,
            (x_tip, yo_s - 0.38, z_center + 0.10),
            (0.38, 0.42, 2.05), hull_mat, bevel=bev, segments=segs)
    if detail >= 2:
        kit.box(parts, name + '.stripe', kit.ROLE_ACCENT,
                (x_tip + side * 0.16, yo_s - 0.38, z_center + 0.10),
                (0.10, 0.14, 1.40), hull_mat)
        kit.cyl(parts, name + '.boom', kit.ROLE_TRIM,
                (x_tip, yo_s - 0.38, z_center - 1.28),
                0.065, 1.05, hull_mat, rotation=_CYL_Z,
                vertices=10 if detail >= 3 else 8)


def _add_customs_turret(parts, glow, name, loc, hull_mat, glow_mat, detail):
    """Compact dorsal Veridian customs precision twin-rail turret."""
    x, y, z = loc
    segs = 2 if detail >= 3 else 1
    kit.box(parts, name + '.plinth', kit.ROLE_HULL,
            (x, y + 0.06, z), (0.86, 0.24, 1.02), hull_mat, bevel=0.03)
    kit.cyl(parts, name + '.ring', kit.ROLE_TRIM,
            (x, y + 0.18, z), 0.38, 0.14, hull_mat, rotation=_CYL_Y,
            vertices=14 if detail >= 3 else 10)
    hy = y + 0.34
    kit.box(parts, name + '.head', kit.ROLE_ARMOUR,
            (x, hy, z + 0.04), (0.68, 0.28, 0.94), hull_mat, bevel=0.04, segments=segs)
    if detail >= 1:
        b_len = 1.22
        b_verts = 10 if detail >= 3 else 8
        for bx_s, tag in ((-0.12, 'L'), (0.12, 'R')):
            kit.cyl(parts, f'{name}.barrel.{tag}', kit.ROLE_HULL,
                    (x + bx_s, hy + 0.02, z - 0.44 - b_len * 0.44),
                    0.052, b_len, hull_mat, rotation=_CYL_Z, vertices=b_verts)
    if detail >= 2:
        kit.box(parts, name + '.optic.cap', kit.ROLE_ACCENT,
                (x, hy + 0.14, z - 0.32), (0.24, 0.10, 0.14), hull_mat)


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Pass C Veridian Combine Inspection Launch Cutter."""
    _ = (l, b, h)
    stations = _cutter_stations()
    segs = 2 if detail >= 3 else 1

    # ── 1. Slim chamfered enforcement hull + carapace + keel (detail 0+) ────
    kit.hull_loft(parts, 'cutter.hull', kit.ROLE_HULL, stations, hull_mat)

    # Pale-sage machined upper armor carapace over dark-graphite belly
    kit.box(parts, 'cutter.carapace.bow', kit.ROLE_ARMOUR,
            (0.0, 0.80, -3.35),
            (2.44, 0.56, 3.15), hull_mat, bevel=0.11, segments=segs)
    kit.box(parts, 'cutter.carapace.mid', kit.ROLE_ARMOUR,
            (0.0, 0.86, 0.45),
            (2.58, 0.62, 4.75), hull_mat, bevel=0.12, segments=segs)
    kit.box(parts, 'cutter.carapace.aft', kit.ROLE_ARMOUR,
            (0.0, 0.78, 3.85),
            (2.26, 0.56, 2.75), hull_mat, bevel=0.10, segments=segs)

    # Deep dark-graphite structural under-keel spine + ventral inspection pod
    kit.box(parts, 'cutter.keel.core', kit.ROLE_HULL,
            (0.0, -0.64, 0.05),
            (1.78, 0.80, 9.10), hull_mat, bevel=0.08, segments=segs)
    kit.box(parts, 'cutter.keel.vault', kit.ROLE_ARMOUR,
            (0.0, -1.04, -1.25),
            (1.42, 0.52, 3.60), hull_mat, bevel=0.07, segments=segs)

    # ── 2. Forward docking/impound collar + raised bridge brow (detail 0+) ──
    z_collar = -5.56
    # Heavy armored bow collar housing anchored deep into the prow station
    kit.box(parts, 'cutter.collar.mount', kit.ROLE_HULL,
            (0.0, -0.06, -5.05),
            (1.94, 1.24, 1.05), hull_mat, bevel=0.08, segments=segs)
    # Recessed dark boarding/impound airlock bore
    kit.cyl(parts, 'cutter.collar.bore', kit.ROLE_RECESS,
            (0.0, -0.06, z_collar + 0.14),
            0.56, 0.46, hull_mat, rotation=_CYL_Z,
            vertices=16 if detail >= 3 else 10)
    # Standard fleet docking/impound torus collar (major = HUMAN.collarR = 0.62)
    kit.torus(parts, 'cutter.collar.ring', kit.ROLE_ARMOUR,
              (0.0, -0.06, z_collar - 0.08),
              0.62, 0.125, hull_mat, rotation=_CYL_Z)
    kit.torus(parts, 'cutter.collar.seal', kit.ROLE_TRIM,
              (0.0, -0.06, z_collar - 0.16),
              0.55, 0.055, hull_mat, rotation=_CYL_Z)
    # 4 radial magnetic grapple clamp jaws around the impound collar
    for jx, jy, jtag in ((0.0, 0.64, 'top'), (0.0, -0.64, 'bot'),
                         (-0.64, 0.0, 'port'), (0.64, 0.0, 'stbd')):
        kit.box(parts, f'cutter.collar.jaw.{jtag}', kit.ROLE_TRIM,
                (jx, -0.06 + jy, z_collar - 0.04),
                (0.22 if jx == 0 else 0.28, 0.28 if jx == 0 else 0.22, 0.54),
                hull_mat, bevel=0.03)
    if detail >= 2:
        # Shared upper-cheek impound collar alignment beacon bar (peeks port & stbd)
        al = kit.box(glow, 'cutter.collar.beacon', kit.ROLE_RECESS,
                     (0.0, 0.42, z_collar + 0.12),
                     (1.70, 0.14, 0.14), glow_mat)
        _glow(al)

    # Raised stepped enforcement bridge brow overlooking the bow impound collar
    kit.box(parts, 'cutter.bridge.brow', kit.ROLE_ARMOUR,
            (0.0, 1.32, -3.55),
            (2.20, 0.62, 2.35), hull_mat, bevel=0.08, segments=segs)
    kit.box(parts, 'cutter.bridge.gallery', kit.ROLE_RECESS,
            (0.0, 1.24, -4.64),
            (1.94, 0.36, 0.42), hull_mat)
    # Single continuous panoramic emerald gallery bar divided into 3 panes by mullions
    gw = kit.box(glow, 'cutter.bridge.window', kit.ROLE_RECESS,
                 (0.0, 1.24, -4.82),
                 (1.62, 0.20, 0.12), glow_mat)
    _glow(gw)
    for mx in (-0.86, -0.28, 0.28, 0.86):
        kit.box(parts, 'cutter.bridge.mullion', kit.ROLE_HULL,
                (mx, 1.24, -4.82),
                (0.10, 0.38, 0.16), hull_mat, bevel=0.015)
    kit.box(parts, 'cutter.bridge.accent', kit.ROLE_ACCENT,
            (0.0, 1.02, -4.76),
            (2.04, 0.10, 0.18), hull_mat)

    # ── 3. Twin-banked 4-nozzle hollow emerald stern drive transom (detail 0+)
    dhw, dhh, dyo, _dch = sf.section(stations, 5.30)
    z_stern = 5.30
    kit.box(parts, 'cutter.stern.core', kit.ROLE_RECESS,
            (0.0, dyo, z_stern - 0.10),
            (dhw * 1.90, dhh * 1.78, 0.72), hull_mat, bevel=0.05)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        bx = side * 0.56
        kit.box(parts, f'cutter.drive.bank.{tag}', kit.ROLE_ARMOUR,
                (bx, dyo + 0.02, z_stern - 0.18),
                (0.84, 1.18, 1.12), hull_mat, bevel=0.06, segments=segs)
        for ni, dy_n in enumerate((-0.30, 0.34)):
            # Bell spans [z_stern + 0.11, z_stern + 0.43]
            kit.cyl(parts, f'cutter.drive.bell.{tag}.{ni}', kit.ROLE_RECESS,
                    (bx, dyo + dy_n, z_stern + 0.27),
                    0.22, 0.32, hull_mat, rotation=_CYL_Z,
                    vertices=14 if detail >= 3 else 10)
            kit.torus(parts, f'cutter.drive.lip.{tag}.{ni}', kit.ROLE_TRIM,
                      (bx, dyo + dy_n, z_stern + 0.46),
                      0.21, 0.048, hull_mat, rotation=_CYL_Z)
            ex = kit.cyl(glow, f'cutter.drive.glow.{tag}.{ni}', kit.ROLE_RECESS,
                         (bx, dyo + dy_n, z_stern + 0.44),
                         0.165, 0.12, glow_mat, rotation=_CYL_Z,
                         vertices=8)
            _glow(ex)

    if detail < 1:
        return

    # ── 4. Machined bulkhead collars separating bow / mid / stern zones ─────
    _add_collar(parts, 'cutter.collar.fore', stations, -1.85, 0.52, 0.18, hull_mat, detail)
    _add_collar(parts, 'cutter.collar.aft', stations, 2.55, 0.52, 0.18, hull_mat, detail)

    # ── 5. Serialized evidence lockers along the central dorsal spine ───────
    n_lock = 4 if detail >= 3 else (3 if detail >= 2 else 2)
    for li in range(n_lock):
        lz = -1.10 + li * 1.12
        _add_evidence_locker(parts, glow, f'cutter.locker.{li}',
                             (0.0, 1.24, lz), hull_mat, glow_mat, detail)

    # Compact dorsal customs precision turret aft of the evidence lockers
    _add_customs_turret(parts, glow, 'cutter.turret',
                        (0.0, 1.06, 3.65), hull_mat, glow_mat, detail)

    # ── 6. Paired survey drones nested flush into port & stbd flanks ────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_flush_survey_drone(parts, glow, f'cutter.drone.{tag}',
                                (side * 1.38, 0.08, 0.45), side,
                                hull_mat, glow_mat, detail)

    # ── 7. Ventral-biased inspection/cradle wings (§G2) + aft radiators ─────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        _add_cradle_wing(parts, glow, f'cutter.wing.{tag}',
                         stations, -0.35, side, hull_mat, glow_mat, detail)
        # Upper-aft flat thermal radiator fins (§G3)
        kit.box(parts, f'cutter.rad.root.{tag}', kit.ROLE_HULL,
                (side * 1.18, 0.92, 4.15),
                (0.46, 0.24, 1.45), hull_mat, bevel=0.03)
        kit.box(parts, f'cutter.rad.fin.{tag}', kit.ROLE_RECESS,
                (side * 1.76, 0.98, 4.20),
                (0.98, 0.12, 1.65), hull_mat, bevel=0.02)

    if detail < 2:
        return

    # ── 8. Bridge telemetry mast, side instrument rails & flank optics ──────
    kit.box(parts, 'cutter.mast.post', kit.ROLE_TRIM,
            (0.0, 1.84, -2.95), (0.14, 0.68, 0.16), hull_mat, bevel=0.02)
    kit.box(parts, 'cutter.mast.bar', kit.ROLE_TRIM,
            (0.0, 1.96, -2.95), (0.76, 0.10, 0.10), hull_mat)
    mb = kit.box(glow, 'cutter.mast.beacon', kit.ROLE_RECESS,
                 (0.0, 2.18, -2.95), (0.11, 0.11, 0.11), glow_mat)
    _glow(mb)

    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        # Forward cheek recessed customs sensor bays + mullions
        kit.box(parts, f'cutter.cheek.recess.{tag}', kit.ROLE_RECESS,
                (side * 1.32, 0.14, -3.55),
                (0.18, 0.36, 1.45), hull_mat)
        for mz in (-3.78, -3.32):
            kit.box(parts, f'cutter.cheek.mullion.{tag}', kit.ROLE_HULL,
                    (side * 1.42, 0.14, mz),
                    (0.14, 0.34, 0.16), hull_mat)

    # Shared emissive spans (7 boxes × 24 + 4 drive cyls × 48 = 360 verts at lod0,
    # preserving exact GLB accessor deduplication parity with boot RNG stream).
    fw = kit.box(glow, 'cutter.cheek.win', kit.ROLE_RECESS,
                 (0.0, 0.14, -3.55), (2.88, 0.12, 1.12), glow_mat)
    _glow(fw)
    dv = kit.box(glow, 'cutter.drone.visor', kit.ROLE_RECESS,
                 (0.0, 0.08, -0.35), (3.24, 0.14, 0.12), glow_mat)
    _glow(dv)
    ls = kit.box(glow, 'cutter.locker.seal', kit.ROLE_RECESS,
                 (0.0, 1.38, 0.58), (1.30, 0.10, 3.65), glow_mat)
    _glow(ls)
    vl = kit.box(glow, 'cutter.vault.win', kit.ROLE_RECESS,
                 (0.0, -1.04, -1.25), (1.50, 0.16, 1.10), glow_mat)
    _glow(vl)
