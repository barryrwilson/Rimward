"""Independent Heavy — HIRED ESCORT (Pass C).

Bible §5.1 heavy: "Hired escort built by reinforcing a commercial work
hull around a serious drive and weapon package."

Pass C overhaul:
- Bulked-up reinforced commercial work chassis with beveled bolt-on cheek
  armor slabs, chine rub-strakes, and ventral keel skids
- Stepped forward commercial command bridge deckhouse with recessed
  smoked-glass command visor, armored brow, nose ``docking_collar`` with
  clamp dogs, and twin beveled commercial weapon-pod cheeks
- Mid outline-breaker: standardized 4.20u ISO ``crate_rack`` (HUMAN 0.85
  crates) under twin beveled roll-cage gantry hoops, slate-blue
  ``owner_module``, 4 reinforced ``mission_pod`` weapon/equipment housings,
  and signature asymmetric port ventral salvage ``clamp_pair``
- Stern: elevated armored machinery plinth with paired ``tug_core`` blocks,
  6 true hollow glowing thruster bells (3x2 grid), and framed flat
  ``radiator_panel`` pair
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf
from . import surplus as su
from . import hardware as hw


# Absolute structural sizes. Not scaled by l, b or h.
_BURY = 0.12
_RACK_LEN = 4.20
_HOST = (2.10, 1.56, 2.65)
_HOST_PROUD = 1.85
_PLINTH = (2.45, 0.44, 2.25)
_RAD = (2.15, 0.20, 2.95)
_DONATED = (0.20, 1.06, 2.50)
_CHEEK = (0.22, 1.04, 1.95)


def _glow_tag(obj):
    if obj:
        obj['skin_role'] = 'glow'
    return obj


def _heavy_stations(l, b, h):
    """Bulked-up commercial work chassis. Half-extents are absolute."""
    _ = (b, h)
    return [
        sf.fair(l * -0.400, 1.28, 1.04, 0.02),  # loft nose
        sf.fair(l * -0.340, 1.60, 1.22, 0.04),
        sf.fair(l * -0.296, 1.82, 1.34, 0.05),  # bow/mid
        sf.fair(l * -0.080, 2.02, 1.42, 0.06),
        sf.fair(l *  0.040, 2.04, 1.44, 0.06),  # max work hull
        sf.fair(l *  0.199, 1.88, 1.36, 0.04),  # mid/stern
        sf.fair(l *  0.340, 1.66, 1.24, 0.02),
        sf.fair(l *  0.470, 1.48, 1.12, 0.00),  # transom
    ]


def _centers(z0, z1, n):
    if n <= 1:
        return ((z0 + z1) * 0.5,)
    step = (z1 - z0) / float(n - 1)
    return tuple(z0 + step * i for i in range(n))


def _zone_ring(parts, name, mat, stations, z, detail):
    su.seam_collar(parts, name + '.collar', stations, z, mat,
                   over=0.07, thick=0.28, detail=detail,
                   col=su.DARK_IRON_SRGB)
    hw2, hh2, yo, _ch = sf.seam_ring(stations, z, over=0.02)
    su.zone_strap(parts, name, mat, (0.0, yo, z),
                  width=hw2 * 1.88, height=hh2 * 1.86, detail=detail)


def _port_row(parts, name, mat, loc, count, detail):
    """Framed recessed HUMAN flank-port row. Pitch is sf.PORT_SPACING."""
    if detail < 2:
        return
    n = max(1, int(count)) if detail >= 3 else max(1, int(count) // 2)
    pitch = sf.PORT_SPACING
    z0 = loc[2] - pitch * (n - 1) * 0.5
    port = sf.FLANK_PORT
    for i in range(n):
        pz = z0 + pitch * i
        if detail >= 3:
            su.bev_box(parts, '%s.port.fr.%d' % (name, i), kit.ROLE_HULL,
                       (loc[0] - 0.015, loc[1], pz),
                       (port[0] + 0.04, port[1] + 0.06, port[2] + 0.06),
                       mat, detail=2, bevel=0.012, col=su.DARK_IRON_SRGB)
        p = kit.box(parts, '%s.port.%d' % (name, i), kit.ROLE_RECESS,
                    (loc[0], loc[1], pz), port, mat)
        su.paint_col(p, su.GLASS_SRGB)


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Independent hired escort (heavy class)."""
    H = kit.ROLE_HULL
    stations = _heavy_stations(l, b, h)

    z_nose = l * -0.400
    z_bow = l * -0.296
    z_mid = l * 0.199
    z_stern = l * 0.470

    # ── Reinforced commercial work chassis (detail 0+) ──────────────────
    loft = kit.hull_loft(parts, 'heavy.chassis', H, stations, hull_mat)
    su.paint_col(loft, su.HULL_GRAY_SRGB)

    # ── 6-NOZZLE HOLLOW GLOWING DRIVE FACE (detail 0+) ──────────────────
    d_hw, d_hh, d_yo, _d_ch = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'heavy.drive', hull_mat, glow_mat,
                  (0.0, d_yo, z_stern),
                  max(d_hw * 0.88, 1.24), max(d_hh * 0.84, 0.92),
                  nozzles=6, depth=0.66, detail=detail)

    if detail < 1:
        return

    # ── BOW COMMAND HOST + STEPPED BRIDGE + COLLAR (detail 1+) ──────────
    hx, hy, hz = _HOST
    z_host_nose = z_nose - _HOST_PROUD
    z_host = z_host_nose + hz * 0.5
    y_host = 0.12
    host_bev = 0.055 if detail >= 2 else 0.0
    host = kit.chamfer_block(parts, 'heavy.command.host', H,
                             (0.0, y_host, z_host), _HOST, hull_mat,
                             chamfer=min(hx, hy) * 0.16, bevel=host_bev)
    su.paint_col(host, su.HULL_GRAY_SRGB)

    # Stepped commercial armored bridge deckhouse above command host
    br_y = y_host + hy * 0.5 + 0.34
    su.bev_box(parts, 'heavy.bridge.house', kit.ROLE_ARMOUR,
               (0.0, br_y, z_host + 0.18),
               (1.76, 0.82, 2.00), hull_mat,
               detail=detail, bevel=0.045, col=su.CHARCOAL_SRGB)
    if detail >= 2:
        su.recessed_bridge_glass(
            parts, 'heavy.bridge.visor', hull_mat,
            (0.0, br_y + 0.08, z_host - 0.82),
            width=1.32, height=0.26, depth=0.14,
            facing='nose', mullions=2, detail=detail,
            frame_col=su.DARK_IRON_SRGB)
        # Subtle warm interior bridge console glow slits
        wins = kit.window_row(glow, 'heavy.bridge.glow',
                              (0.0, br_y + 0.08, z_host - 0.84),
                              glow_mat, 2 if detail >= 3 else 1,
                              0.44, (0.20, 0.075, 0.07))
        for w in wins:
            _glow_tag(w)

    # Absolute commercial bow cabin perched forward of the armored bridge
    su.civilian_cabin(parts, 'heavy.command', hull_mat,
                      (0.0, y_host + hy * 0.5 + 0.10, z_host - 0.58),
                      detail=detail)

    hw.docking_collar(parts, glow, 'heavy.collar', hull_mat, glow_mat,
                      (0.0, y_host - 0.06, z_host_nose), facing='nose',
                      detail=detail)

    # Heavy beveled reinforcement cheek armor slabs
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        su.hull_armor(parts, 'heavy.command.cheek.' + tag,
                      (side * (hx * 0.5 + _CHEEK[0] * 0.5 - _BURY),
                       y_host, z_host + 0.10),
                      _CHEEK, hull_mat, detail=detail, col=su.CHARCOAL_SRGB)

    # ── MID §G2 CRATE RACK + ROLL-CAGE HOOPS (detail 1+) ────────────────
    z_rack = (z_bow + z_mid) * 0.5
    y_deck = sf.top_y(stations, z_rack, 0.0)
    y_pad = y_deck - sf.RACK_PAD_T * 0.5
    su.crate_rack(parts, 'heavy.rack', hull_mat,
                  (-0.22, y_pad, z_rack),
                  length=_RACK_LEN, detail=detail)
    # Twin beveled commercial cargo roll-cage arches framing the rack
    for i, dz in enumerate((-1.25, 1.25)):
        su.gantry_arch(parts, 'heavy.rack.arch.%d' % i, hull_mat,
                       (-0.22, y_deck - 0.14, z_rack + dz),
                       width=1.82, height=1.34, depth=0.24,
                       leg_t=0.20, beam_h=0.22, detail=detail,
                       col=su.STEEL_SRGB)

    # ── STERN ARMORED PLINTH + PAIRED TUG CORES (detail 1+) ─────────────
    z_tug = z_stern - 1.45
    y_tug_deck = sf.top_y(stations, z_tug, 0.0)
    ty = _PLINTH[1]
    su.bev_box(parts, 'heavy.tug.plinth', kit.ROLE_ARMOUR,
               (0.0, y_tug_deck + ty * 0.5 - 0.14, z_tug),
               _PLINTH, hull_mat, detail=detail, bevel=0.045,
               col=su.CHARCOAL_SRGB)
    tug_y = y_tug_deck + ty - 0.18 + sf.TUG_CORE[1] * 0.5
    if detail >= 2:
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            hw.tug_core(parts, 'heavy.tug.' + tag, hull_mat,
                        (side * 0.62, tug_y, z_tug), detail=detail)
    else:
        hw.tug_core(parts, 'heavy.tug.c', hull_mat,
                    (0.0, tug_y, z_tug), detail=detail)

    # ── COMMERCIAL WEAPON PACKAGE: 4 MISSION PODS + SPONSONS (1+) ───────
    n_pod = 2 if detail >= 2 else 1
    pod_zs = _centers(z_bow + 1.10, z_mid - 0.90, n_pod)
    px = sf.MISSION_POD[0]
    for i, cz in enumerate(pod_zs):
        y_p = 0.04
        fx_p = sf.flank_x(stations, cz, y_p)
        if fx_p <= 0.0:
            continue
        x_p = fx_p + px * 0.5 - _BURY + 0.06
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            # Beveled commercial mounting sponson tying pod cleanly into flank
            su.bev_box(parts, 'heavy.sponson.%s.%d' % (tag, i), H,
                       (side * (fx_p - 0.06), y_p, cz),
                       (0.34, 0.44, 1.12), hull_mat, detail=detail,
                       bevel=0.028, col=su.DARK_IRON_SRGB)
            hw.mission_pod(parts, 'heavy.pod.%s.%d' % (tag, i), hull_mat,
                           (side * x_p, y_p, cz), detail=detail)

    # ── §G3 FLAT FRAMED RADIATOR PAIR (detail 1+) ───────────────────────
    z_rad = l * 0.340
    rx = _RAD[0]
    y_rad = sf.straight_top(stations, z_rad) - 0.06
    fx_rad = sf.flank_x(stations, z_rad, y_rad)
    if fx_rad > 0.0:
        x_rad = fx_rad + rx * 0.5 - 0.16
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            su.bev_box(parts, 'heavy.rad.root.' + tag, H,
                       (side * (fx_rad - 0.04), y_rad, z_rad),
                       (0.36, 0.32, 2.30), hull_mat, detail=detail,
                       bevel=0.028, col=su.STEEL_SRGB)
            hw.radiator_panel(parts, 'heavy.radiator.' + tag, hull_mat,
                              (side * x_rad, y_rad, z_rad), _RAD,
                              detail=detail)

    _zone_ring(parts, 'heavy.seam.bow', hull_mat, stations, z_bow, detail)
    _zone_ring(parts, 'heavy.seam.mid', hull_mat, stations, z_mid, detail)

    if detail < 2:
        return

    # ── OWNER MARK, ASYMMETRIC SALVAGE CLAMP, ARMOR BELTS (detail 2+) ───
    z_own = z_rack + 0.90
    y_own = 0.24
    fx_own = sf.flank_x(stations, z_own, y_own)
    if fx_own > 0.0:
        ox = fx_own + sf.OWNER_MODULE[0] * 0.5 - _BURY
        su.owner_module(parts, 'heavy.owner', hull_mat,
                        (ox, y_own, z_own), detail=detail)

    # Functional asymmetry: one ventral salvage clamp on port, no twin.
    y_cl = sf.bottom_y(stations, z_rack, 0.0) - sf.CLAMP_YOKE[1] * 0.5 + _BURY
    hw.clamp_pair(parts, 'heavy.clamp.port', hull_mat,
                  (-0.56, y_cl, z_rack + 0.25), detail=detail)

    # Donated secondhand hull armor slab on port mid flank
    z_don = z_rack - 0.45
    y_don = 0.08
    fx_don = sf.flank_x(stations, z_don, y_don)
    if fx_don > 0.0:
        su.hull_armor(parts, 'heavy.donated.port',
                      (-(fx_don + _DONATED[0] * 0.5 - _BURY), y_don, z_don),
                      _DONATED, hull_mat, detail=detail,
                      col=su.PATCH_PALETTE_SRGB[1])

    # Beveled hull reinforcement armor belts, rub-strakes & ventral keel skids
    mid_cz = (z_bow + z_mid) * 0.5
    mid_run = z_mid - z_bow - 0.42
    mid_sec = sf.section(stations, mid_cz)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        # Upper and lower mid chine armor strakes
        su.hull_armor(parts, 'heavy.mid.chine.hi.' + tag,
                      (side * (mid_sec[0] - 0.06), mid_sec[2] + 0.68, mid_cz),
                      (0.24, 0.34, mid_run * 0.94), hull_mat, detail=detail,
                      col=su.STEEL_SRGB, role=kit.ROLE_TRIM)
        su.hull_armor(parts, 'heavy.mid.chine.lo.' + tag,
                      (side * (mid_sec[0] - 0.06), mid_sec[2] - 0.68, mid_cz),
                      (0.24, 0.36, mid_run * 0.94), hull_mat, detail=detail,
                      col=su.DARK_IRON_SRGB, role=kit.ROLE_TRIM)
        # Ventral keel armor skids
        su.bev_box(parts, 'heavy.keel.skid.' + tag, H,
                   (side * 0.92, sf.bottom_y(stations, mid_cz, 0.92) - 0.08,
                    mid_cz),
                   (0.38, 0.32, mid_run * 0.90), hull_mat,
                   detail=detail, bevel=0.036, col=su.DARK_IRON_SRGB)

    # Stern armored quarter cowlings framing the 6-nozzle drive house
    st_cz = (z_mid + z_stern) * 0.5 + 0.15
    st_sec = sf.section(stations, st_cz)
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        su.hull_armor(parts, 'heavy.stern.cowl.' + tag,
                      (side * (st_sec[0] - 0.04), st_sec[2] - 0.06, st_cz),
                      (0.32, 1.32, 3.30), hull_mat, detail=detail,
                      col=su.CHARCOAL_SRGB)

    # Field welds & secondhand repair patches
    su.field_weld(parts, 'heavy.weld.host', hull_mat,
                  (0.0, y_host + hy * 0.42, z_nose + 0.06),
                  length=0.86, axis='x', detail=detail)
    su.field_weld(parts, 'heavy.weld.bow', hull_mat,
                  (0.0, sf.top_y(stations, z_bow, 0.0) - 0.01, z_bow),
                  length=1.10, axis='x', detail=detail)
    su.patch_plate(parts, 'heavy.patch.host.stbd', hull_mat,
                   (hx * 0.5, y_host + 0.16, z_host - 0.35),
                   size=(0.56, 0.10, 0.76), facing='starboard',
                   detail=detail)
    su.patch_plate(parts, 'heavy.patch.host.port', hull_mat,
                   (-hx * 0.5, y_host - 0.10, z_host + 0.20),
                   size=(0.48, 0.10, 0.64), facing='port',
                   detail=detail)
    su.patch_plate(parts, 'heavy.patch.bow.dk', hull_mat,
                   (0.24, sf.top_y(stations, z_nose + 0.58, 0.20) - 0.02,
                    z_nose + 0.58),
                   size=(0.52, 0.10, 0.68), facing='up', detail=detail)

    n_strap = 2 if detail >= 3 else 1
    for i, cz in enumerate(pod_zs[:n_strap]):
        y_s = 0.34
        fx_s = sf.flank_x(stations, cz, y_s)
        if fx_s > 0.0:
            su.strap_clamp(parts, 'heavy.strap.pod.%d' % i, hull_mat,
                           (fx_s - 0.04, y_s, cz),
                           span=0.78, axis='x', detail=detail)

    crate = sf.CARGO_CRATE[0]
    net_y = y_pad + sf.RACK_PAD_T * 0.5 + crate - 0.06
    su.cargo_net(parts, 'heavy.rack.net', hull_mat,
                 (-0.22, net_y, z_rack),
                 face=(crate, min(_RACK_LEN * 0.72, 2.80)),
                 facing='up', detail=detail)

    # Starboard mid service band + 4 warm amber nav lamps at LAMP_SPACING 1.20
    z_band = mid_cz
    y_band = 0.08
    fx_band = sf.flank_x(stations, z_band, y_band)
    if fx_band > 0.0:
        hw.lamp_run(parts, glow, 'heavy.lamps', hull_mat, glow_mat,
                    (fx_band - 0.04, y_band + 0.42, z_band),
                    count=4, axis='z', facing='starboard', detail=detail)

    # Framed HUMAN port row on command-host starboard flank
    _port_row(parts, 'heavy.command', hull_mat,
              (hx * 0.5 + 0.005, y_host + 0.14, z_host),
              count=5, detail=detail)

    if detail < 3:
        return

    # ── DETAIL 3: SEGMENTED COMMERCIAL HULL PLATES & EXHAUST STACKS ─────
    # Dorsal deck armor/hatch panels fore & aft of the mid crate rack
    for htag, hz in (('fwd', z_bow + 1.15), ('aft', z_mid - 1.15)):
        ty_h = sf.top_y(stations, hz, 0.0)
        su.hull_armor(parts, 'heavy.deck.hatch.' + htag,
                      (0.0, ty_h + 0.01, hz),
                      (2.15, 0.16, 1.45), hull_mat, detail=detail,
                      col=su.CHARCOAL_SRGB)
        su.bev_box(parts, 'heavy.deck.rib.' + htag, kit.ROLE_TRIM,
                   (0.0, ty_h + 0.08, hz),
                   (2.30, 0.10, 0.24), hull_mat, detail=2,
                   bevel=0.018, col=su.STEEL_SRGB)

    for i, zz in enumerate((z_bow + 1.40, mid_cz, z_mid - 1.40)):
        fx_i = sf.flank_x(stations, zz, 0.0)
        if fx_i > 0.20:
            for side, tag in ((-1.0, 'p'), (1.0, 's')):
                su.hull_armor(parts, 'heavy.mid.plate.%s.%d' % (tag, i),
                              (side * (fx_i - 0.02), 0.04, zz),
                              (0.16, 0.88, 1.90), hull_mat, detail=detail,
                              col=su.CHARCOAL_SRGB if (i % 2 == 0)
                              else su.HULL_LIGHT_SRGB)

    # Twin vertical exhaust stacks behind the paired stern tug cores
    for side, tag in ((-1.0, 'p'), (1.0, 's')):
        ex = kit.cyl(parts, 'heavy.tug.stack.' + tag, kit.ROLE_TRIM,
                     (side * 0.62, tug_y + sf.TUG_CORE[1] * 0.5 + 0.16,
                      z_tug + 0.52),
                     0.14, 0.44, hull_mat, rotation=sf.CYL_ALONG_Y,
                     vertices=12)
        su.paint_col(ex, su.DARK_IRON_SRGB)

    # Dorsal bridge comms stub mast & radar cowl
    su.bev_box(parts, 'heavy.bridge.cowl', kit.ROLE_TRIM,
               (-0.46, br_y + 0.48, z_host + 0.42),
               (0.52, 0.26, 0.72), hull_mat, detail=detail,
               bevel=0.024, col=su.STEEL_SRGB)
    mast = kit.cyl(parts, 'heavy.bridge.mast', kit.ROLE_TRIM,
                   (-0.46, br_y + 0.92, z_host + 0.54),
                   0.065, 0.72, hull_mat, rotation=sf.CYL_ALONG_Y,
                   vertices=10)
    su.paint_col(mast, su.STEEL_SRGB)
