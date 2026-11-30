"""Lamplighter Heavy — GATE TUG (Pass C).

Bible §4.10 heavy: "A dense high-thrust block around a massive clamp
frame. Add articulated push arms, redundant drives, and protected
crew/workshop volume; weapons are secondary emergency fittings."

Pass C overhaul:
- Transforms the plain dark brick into a burly, armored industrial gate tug
  with weathered utility-yellow shoulder cowlings, stern thruster quarter
  armor, and a stepped armored dorsal tug bridge/deckhouse with recessed
  dark observation slits & steel roll-bars
- Chamfered, gusseted massive bow clamp frame: beveled push-cheeks armored
  with utility-yellow shock/bumper pads, beveled dorsal & ventral yokes with
  recessed bow floodlights, heavy hydraulic push braces, and articulated twin
  yellow-and-steel gate-push arms (reach=3.60)
- Prominent recessed open cobalt engineering bays on BOTH mid flanks, paired
  with the protected workshop volume, yellow utility lockers & mid access lids
- Exposed bolted steel dorsal & keel truss runs, walkable yellow gantries,
  brushed-steel handrails, heavy ribbed ventral cable winches & docking collar
- Beveled §G3 flat thermal radiators + redundant twin 4-nozzle (8 total)
  hollow glowing stern tug drive banks
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import hardware as hw
from . import service as sv
from . import surface as sf


_BURY = 0.14
_FORK_REACH = 3.60
_FRAME_CHEEK = (0.68, 2.55, 2.05)
_FRAME_YOKE = (4.48, 0.56, 1.90)
_FRAME_HOOP = (4.10, 2.74, 0.50)
_RAD = (0.28, 1.65, 2.40)
_EMERG = (0.38, 0.24, 0.44)
_SEAM = 0.18


def _heavy_stations(l, b, h):
    """Dense high-thrust brick. Shorter and thicker than a cutter stick."""
    _ = (b, h)
    return [
        sf.fair(l * -0.310, 1.78, 1.44, 0.00),  # loft nose
        sf.fair(l * -0.230, 2.18, 1.72, 0.00),
        sf.fair(l * -0.156, 2.42, 1.90, 0.00),  # bow/mid
        sf.fair(l * -0.020, 2.58, 2.00, 0.00),  # max brick
        sf.fair(l *  0.120, 2.58, 2.00, 0.00),
        sf.fair(l *  0.243, 2.40, 1.88, 0.00),  # mid/stern
        sf.fair(l *  0.360, 2.14, 1.64, 0.00),
        sf.fair(l *  0.458, 1.94, 1.48, 0.00),  # transom
    ]


def _centers(z0, z1, n):
    if n <= 1:
        return ((z0 + z1) * 0.5,)
    step = (z1 - z0) / float(n - 1)
    return tuple(z0 + step * i for i in range(n))


def _twin_drives(parts, glow, hull_mat, glow_mat, stations, z_stern, detail):
    """Redundant tug drives: two beveled faces, 4 hollow bells each (8 total)."""
    d_hw, d_hh, d_yo, _d_ch = sf.section(stations, z_stern)
    hw_d = max(d_hw * 0.42, 0.62)
    hh_d = max(d_hh * 0.50, 0.52)
    x_off = max(hw_d + 0.08, d_hw * 0.46)
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        hw.drive_face(parts, glow, 'heavy.drive.' + tag, hull_mat, glow_mat,
                      (side * x_off, d_yo, z_stern), hw_d, hh_d,
                      nozzles=4, depth=0.64, detail=detail)


def _clamp_frame(parts, glow, hull_mat, glow_mat, stations, z_nose, detail):
    """Chamfered massive bow clamp frame with yellow push bumpers & floods."""
    z_fr = z_nose + 0.90
    yo = sf.section(stations, z_fr)[2]
    y_fr = yo
    bev = 0.048 if detail >= 2 else 0.0

    # Port / starboard chamfered push-cheeks wrapping the bow flanks
    cx, cy, cz = _FRAME_CHEEK
    fx = sf.flank_x(stations, z_fr, y_fr)
    x_ch = 0.0
    if fx > 0.0:
        x_ch = fx + cx * 0.5 - _BURY
        for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
            ch = kit.chamfer_block(
                parts, 'heavy.clamp.cheek.' + tag, kit.ROLE_HULL,
                (side * x_ch, y_fr, z_fr), (cx, cy, cz), hull_mat,
                chamfer=0.14, bevel=bev)
            sv.paint_col(ch, sv.DARK_STEEL_SRGB)
            if detail >= 2:
                # Weathered utility-yellow armored push-cheek bumper pad
                sv.clad_panel(parts, 'heavy.clamp.pad.' + tag,
                              (side * (x_ch + cx * 0.36), y_fr, z_fr - 0.14),
                              (0.24, cy * 0.72, cz * 0.76), hull_mat,
                              detail=detail, col=sv.YELLOW_SRGB,
                              role=kit.ROLE_ACCENT)
                # Forward face rubber/steel shock bumper block
                sv.bev_box(parts, 'heavy.clamp.shock.' + tag, kit.ROLE_HULL,
                           (side * x_ch, y_fr, z_fr - cz * 0.5 - 0.04),
                           (cx * 0.78, cy * 0.76, 0.22), hull_mat,
                           detail=detail, bevel=0.028, col=sv.STEEL_SRGB)

    # Chamfered dorsal / ventral yokes closing the clamp frame
    yx, yy, yz = _FRAME_YOKE
    y_top = sf.top_y(stations, z_fr, 0.0) + yy * 0.5 - _BURY
    y_bot = sf.bottom_y(stations, z_fr, 0.0) - yy * 0.5 + _BURY
    for tag, yy_c in (('dk', y_top), ('keel', y_bot)):
        yk = kit.chamfer_block(parts, 'heavy.clamp.yoke.' + tag, kit.ROLE_HULL,
                               (0.0, yy_c, z_fr), (yx, yy, yz), hull_mat,
                               chamfer=0.12, bevel=bev)
        sv.paint_col(yk, sv.DARK_STEEL_SRGB)

    if detail >= 2:
        # Yellow hazard cap bar & recessed forward floodlights on dorsal yoke
        sv.clad_panel(parts, 'heavy.clamp.yoke.cap',
                      (0.0, y_top + yy * 0.42, z_fr - 0.18),
                      (yx * 0.78, 0.20, yz * 0.62), hull_mat,
                      detail=detail, col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
        for side, tag in ((-1.0, 'p'), (1.0, 's')):
            hw.work_lamp(parts, glow, 'heavy.clamp.flood.' + tag,
                         hull_mat, glow_mat,
                         (side * 1.15, y_top + 0.08, z_fr - yz * 0.5 - 0.04),
                         facing='nose', detail=detail)

    # Chamfered forward clamp hoop: fork root buries here
    hx, hy, hz = _FRAME_HOOP
    z_hoop = z_nose + 0.10
    hoop = kit.chamfer_block(parts, 'heavy.clamp.hoop', kit.ROLE_HULL,
                             (0.0, yo, z_hoop), (hx, hy, hz), hull_mat,
                             chamfer=0.18, bevel=bev)
    sv.paint_col(hoop, sv.SOOT_SRGB)

    # Beveled side posts tying hoop to cheeks
    post = (0.32, 2.15, 0.84)
    z_post = z_nose + 0.42
    fx_p = sf.flank_x(stations, z_post, yo)
    x_p = 0.0
    if fx_p > 0.0:
        x_p = fx_p + post[0] * 0.5 - _BURY
        for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
            sv.bev_box(parts, 'heavy.clamp.post.' + tag, kit.ROLE_HULL,
                       (side * x_p, yo, z_post), post, hull_mat,
                       detail=detail, bevel=0.032, col=sv.DARK_STEEL_SRGB)

    # Heavy hydraulic piston braces tying hoop corners to cheeks
    r_br = max(sf.TRUSS_MEMBER * 1.35, 0.075)
    if fx > 0.0 and fx_p > 0.0:
        for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
            for btag, a, b_pt in (
                ('dk', (side * hx * 0.42, yo + hy * 0.38, z_hoop),
                 (side * x_ch, y_fr + cy * 0.35, z_fr)),
                ('keel', (side * hx * 0.42, yo - hy * 0.38, z_hoop),
                 (side * x_ch, y_fr - cy * 0.35, z_fr)),
                ('post', (side * hx * 0.40, yo, z_hoop + hz * 0.20),
                 (side * x_p, yo, z_post)),
            ):
                br = kit.strut(parts, 'heavy.clamp.brace.%s.%s' % (btag, tag),
                               kit.ROLE_HULL, a, b_pt, hull_mat, r_br,
                               vertices=8 if detail >= 3 else 6)
                sv.paint_col(br, sv.STEEL_SRGB)


def _mid_frame(parts, mat, stations, tr_zs, detail):
    """Dark-steel longerons, deck posts & cross ties stitching the dorsal truss."""
    if not tr_zs:
        return
    r = max(sf.TRUSS_MEMBER * 1.15, 0.062)
    hw_t = sf.TRUSS_CHORD * 0.50
    hh_t = sf.TRUSS_CHORD * 0.42
    z0, z1 = tr_zs[0], tr_zs[-1]
    y0 = sf.top_y(stations, z0, 0.0) + hh_t - 0.16
    y1 = sf.top_y(stations, z1, 0.0) + hh_t - 0.16
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        st = kit.strut(parts, 'heavy.longeron.' + tag, kit.ROLE_HULL,
                       (side * hw_t, y0, z0), (side * hw_t, y1, z1),
                       mat, r, vertices=8 if detail >= 3 else 6)
        sv.paint_col(st, sv.DARK_STEEL_SRGB)
    n_tie = len(tr_zs) if detail >= 3 else max(1, len(tr_zs) // 2)
    for i, cz in enumerate(tr_zs[:n_tie]):
        y_t = sf.top_y(stations, cz, 0.0) + hh_t - 0.16
        t1 = kit.strut(parts, 'heavy.tie.%d' % i, kit.ROLE_HULL,
                       (-hw_t, y_t, cz), (hw_t, y_t, cz),
                       mat, r, vertices=6)
        sv.paint_col(t1, sv.DARK_STEEL_SRGB)
        y_deck = sf.top_y(stations, cz, 0.0) - 0.12
        p1 = kit.strut(parts, 'heavy.post.%d' % i, kit.ROLE_HULL,
                       (0.0, y_deck, cz), (0.0, y_t, cz),
                       mat, r, vertices=6)
        sv.paint_col(p1, sv.DARK_STEEL_SRGB)
        if i + 1 >= len(tr_zs):
            continue
        z_b = tr_zs[i + 1]
        y_b = sf.top_y(stations, z_b, 0.0) + hh_t - 0.16
        dg = kit.strut(parts, 'heavy.truss.diag.%d' % i, kit.ROLE_TRIM,
                       (-hw_t, y_t, cz), (hw_t, y_b, z_b),
                       mat, r * 0.90, vertices=6)
        sv.paint_col(dg, sv.STEEL_SRGB)


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Lamplighter gate tug (heavy class)."""
    stations = _heavy_stations(l, b, h)

    z_nose = l * -0.310
    z_bow = l * -0.156
    z_mid = l * 0.243
    z_stern = l * 0.458

    # ── Dense brick + redundant twin 4-nozzle hollow drives (detail 0+) ─
    brick = kit.hull_loft(parts, 'heavy.brick', kit.ROLE_HULL, stations,
                          hull_mat)
    sv.paint_col(brick, sv.SOOT_SRGB)
    _twin_drives(parts, glow, hull_mat, glow_mat, stations, z_stern, detail)

    if detail < 1:
        return

    # ── Chamfered clamp frame + articulated push fork + workshop (1+) ───
    _clamp_frame(parts, glow, hull_mat, glow_mat, stations, z_nose, detail)

    yo_n = sf.section(stations, z_nose)[2]
    z_fork = z_nose + 0.18
    sv.gate_fork(parts, 'heavy.fork', hull_mat,
                 (0.0, yo_n + 0.04, z_fork),
                 facing='nose', reach=_FORK_REACH, plane='lr',
                 detail=detail)

    # ── ARMORED TUG BRIDGE DECKHOUSE & YELLOW QUARTER COWLINGS (1+) ────
    # Raised aft-dorsal bridge block + yellow stern quarter armor (concept art!)
    z_br = l * 0.320
    ty_br = sf.top_y(stations, z_br, 0.0)
    sv.bev_box(parts, 'heavy.bridge.base', kit.ROLE_HULL,
               (0.0, ty_br + 0.34, z_br),
               (2.90, 0.96, 2.80), hull_mat, detail=detail,
               bevel=0.055, col=sv.SOOT_SRGB)
    sv.clad_panel(parts, 'heavy.bridge.hood',
                  (0.0, ty_br + 0.88, z_br - 0.12),
                  (2.55, 0.64, 2.25), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    if detail >= 2:
        # Recessed armored bridge observation window band
        kit.box(parts, 'heavy.bridge.visor', kit.ROLE_RECESS,
                (0.0, ty_br + 0.88, z_br - 1.24),
                (1.90, 0.24, 0.14), hull_mat)
        sv.bev_box(parts, 'heavy.bridge.brow', kit.ROLE_HULL,
                   (0.0, ty_br + 1.12, z_br - 1.18),
                   (2.25, 0.12, 0.30), hull_mat, detail=detail,
                   bevel=0.018, col=sv.DARK_STEEL_SRGB)
        # Compact dorsal tug communications/relay mast on bridge roof
        hw.relay_mast(parts, 'heavy.bridge.mast', hull_mat,
                      (-0.70, ty_br + 1.16, z_br + 0.35),
                      height=1.25, detail=detail)

    # Weathered utility-yellow upper shoulder & stern quarter hull cowlings
    for z_cw, len_cw, col_cw, tag_cw in (
        (l * -0.050, 2.60, sv.YELLOW_SRGB, 'fwd'),
        (l *  0.140, 2.50, sv.YELLOW_DARK_SRGB, 'aft'),
        (l *  0.350, 2.40, sv.YELLOW_SRGB, 'stern'),
    ):
        y_cw = sf.straight_top(stations, z_cw) - 0.18
        fx_cw = sf.flank_x(stations, z_cw, y_cw)
        if fx_cw > 0.20:
            for side, stag in ((1.0, 'stbd'), (-1.0, 'port')):
                sv.clad_panel(parts, 'heavy.cowl.%s.%s' % (tag_cw, stag),
                              (side * (fx_cw - 0.04), y_cw, z_cw),
                              (0.26, 0.72, len_cw), hull_mat, detail=detail,
                              col=col_cw, role=kit.ROLE_ACCENT)

    sx = sf.WORKSHOP[0]
    z_ws = l * 0.040
    y_ws = 0.22
    fx_ws = sf.flank_x(stations, z_ws, y_ws)
    if fx_ws > 0.0:
        x_ws = fx_ws - sx * 0.5 + _BURY
        hw.workshop_volume(parts, 'heavy.workshop', hull_mat,
                           (x_ws, y_ws, z_ws), detail=detail)

    if detail < 2:
        return

    # ── BEVELED §G3 RADIATORS + BEVELED SEAM COLLARS (detail 2+) ────────
    z_rad = l * 0.355
    rx, ry = _RAD[0], _RAD[1]
    y_rad = sf.straight_top(stations, z_rad) - ry * 0.34
    fx_rad = sf.flank_x(stations, z_rad, y_rad)
    if fx_rad > 0.0:
        x_rad = fx_rad - rx * 0.5 + _BURY + 0.16
        for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
            hw.radiator_panel(parts, 'heavy.radiator.' + tag, hull_mat,
                              (side * x_rad, y_rad, z_rad), _RAD,
                              detail=detail)

    sv.seam_collar(parts, 'heavy.seam.bow', stations, z_bow, hull_mat,
                   over=0.09, thick=_SEAM, detail=detail)
    sv.seam_collar(parts, 'heavy.seam.mid', stations, z_mid, hull_mat,
                   over=0.09, thick=_SEAM, detail=detail)

    # ── RECESSED OPEN COBALT ENGINEERING BAYS ON BOTH FLANKS (detail 2+) ─
    z_cb = l * -0.025
    y_cb = -0.18
    fx_cb = sf.flank_x(stations, z_cb, y_cb)
    if fx_cb > 0.0:
        sv.cobalt_bay(parts, glow, 'heavy.bay.port', hull_mat, glow_mat,
                      (-(fx_cb - 0.10), y_cb, z_cb),
                      (0.46, 1.24, 2.75), facing='port', detail=detail)
        sv.cobalt_bay(parts, glow, 'heavy.bay.stbd', hull_mat, glow_mat,
                      (fx_cb - 0.10, y_cb - 0.08, l * 0.115),
                      (0.44, 1.12, 2.20), facing='starboard', detail=detail)

    # ── YELLOW ACCESS MODULES (detail 2+) ───────────────────────────────
    n_mod = 3 if detail >= 3 else 2
    mod_zs = _centers(z_bow + 0.65, z_mid - 0.70, n_mod)
    mx, my = sf.UTILITY_BOX[0], sf.UTILITY_BOX[1]
    for i, cz in enumerate(mod_zs):
        y_m = sf.top_y(stations, cz, 0.85) - my * 0.5 + _BURY
        fx_m = sf.flat_half(stations, cz)
        if fx_m <= 0.0:
            continue
        x_m = fx_m - mx * 0.5 - 0.08
        sv.utility_module(parts, 'heavy.mod.stbd.%d' % i, hull_mat,
                          (x_m, y_m, cz), detail=detail)
        if i < n_mod - 1:
            sv.utility_module(parts, 'heavy.mod.port.%d' % i, hull_mat,
                              (-x_m, y_m, cz), detail=detail)
    # Spare starboard locker (functional asymmetry)
    z_as = l * 0.195
    y_as = sf.top_y(stations, z_as, 0.70) - my * 0.5 + _BURY
    fx_as = sf.flat_half(stations, z_as)
    if fx_as > 0.0:
        x_as = fx_as - mx * 0.5 - 0.06
        sv.utility_module(parts, 'heavy.mod.stbd.spare', hull_mat,
                          (x_as, y_as, z_as), detail=detail)

    # Walkable yellow gantries + steel handrails along mid deck
    n_gan = 3 if detail >= 3 else 2
    gan_len = sf.GANTRY_PITCH * (2 if detail >= 3 else 1)
    gan_zs = _centers(z_bow + 0.85, z_mid - 0.65, n_gan)
    for i, cz in enumerate(gan_zs):
        x_g = 0.72
        y_top = sf.top_y(stations, cz, x_g)
        sv.bev_box(parts, 'heavy.gantry.pad.%d' % i, kit.ROLE_HULL,
                   (x_g, y_top - 0.04, cz),
                   (sf.GANTRY_WIDTH + 0.08, 0.18, gan_len), hull_mat,
                   detail=detail, bevel=0.018, col=sv.DARK_STEEL_SRGB)
        sv.gantry(parts, 'heavy.gantry.%d' % i, hull_mat,
                  (x_g, y_top + 0.03, cz), length=gan_len, detail=detail)

    # Exposed bolted-steel dorsal truss run
    n_tr = 5 if detail >= 3 else 3
    tr_zs = _centers(z_bow + 0.45, z_mid - 0.40, n_tr)
    for i, cz in enumerate(tr_zs):
        y_tr = sf.top_y(stations, cz, 0.0) + sf.TRUSS_CHORD * 0.42 - 0.16
        sv.truss_bay(parts, 'heavy.truss.%d' % i, hull_mat,
                     (0.0, y_tr, cz), detail=detail)
    _mid_frame(parts, hull_mat, stations, tr_zs, detail)

    # Short keel truss run
    n_keel = 3 if detail >= 3 else 2
    keel_zs = _centers(z_bow + 0.60, z_mid - 0.60, n_keel)
    for i, cz in enumerate(keel_zs):
        y_k = sf.bottom_y(stations, cz, 0.0) - sf.TRUSS_CHORD * 0.42 + 0.16
        sv.truss_bay(parts, 'heavy.truss.keel.%d' % i, hull_mat,
                     (0.0, y_k, cz), detail=detail)

    # Mid-band armored access hatch grid (starboard flank)
    z_pg = l * -0.060
    y_pg = -0.10
    fx_pg = sf.flank_x(stations, z_pg, y_pg)
    if fx_pg > 0.0:
        host = (0.20, 1.30, 2.40)
        loc_pg = (fx_pg - host[0] * 0.5 + 0.05, y_pg, z_pg)
        cols = 4 if detail >= 3 else 2
        rows = 3 if detail >= 3 else 2
        kit.plate_grid(parts, 'heavy.access', kit.ROLE_HULL, loc_pg, host,
                       hull_mat, cols, rows, face='x', depth=0.08, gap=0.08)

    # Armored cable run + twin ribbed ventral/flank cable winches
    z_cab = l * 0.050
    y_cab = 0.62
    fx_cab = sf.flank_x(stations, z_cab, y_cab)
    if fx_cab > 0.0:
        sv.bev_box(parts, 'heavy.cable.tray', kit.ROLE_HULL,
                   (fx_cab - 0.04, y_cab, z_cab),
                   (0.20, 0.14, 1.90), hull_mat, detail=detail,
                   bevel=0.015, col=sv.DARK_STEEL_SRGB)
        sv.cable_run(parts, 'heavy.cable', hull_mat,
                     (fx_cab - 0.02, y_cab, z_cab),
                     length=1.80, axis='z', detail=detail)

    # Twin prominent side-by-side heavy winch reels on lower keel flanks
    n_reel = 2 if detail >= 3 else 1
    reel_zs = _centers(l * -0.040, l * 0.115, n_reel)
    for i, cz in enumerate(reel_zs):
        y_r = sf.bottom_y(stations, cz, 0.0) + sf.CABLE_DRUM_R - _BURY
        sv.cable_reel(parts, 'heavy.reel.%d' % i, hull_mat,
                      (0.0, y_r, cz), detail=detail)

    z_dock = l * 0.100
    y_dock = sf.bottom_y(stations, z_dock, 0.0)
    hw.docking_collar(parts, glow, 'heavy.dock', hull_mat, glow_mat,
                      (0.0, y_dock, z_dock), facing='down', detail=detail)

    # Mid-band recessed work lamp bars on both flanks at HUMAN lamp gap
    z_lamp = l * 0.048
    y_lamp = 0.56
    for side, tag in ((1.0, 'stbd'), (-1.0, 'port')):
        face = 'starboard' if side > 0.0 else 'port'
        fx_l = sf.flank_x(stations, z_lamp, y_lamp)
        if fx_l <= 0.0:
            continue
        x_l = side * (fx_l + sf.LAMP_HOUSING[0] * 0.5 - 0.08)
        hw.lamp_bar(parts, glow, 'heavy.lamps.' + tag,
                    hull_mat, glow_mat, (x_l, y_lamp, z_lamp),
                    count=4, axis='z', facing=face, detail=detail)

    # Brushed-steel pressure-suit handrails on mid deck runs
    n_rail = 3 if detail >= 3 else 2
    rail_len = 2.20 if detail >= 3 else 1.40
    rail_zs = _centers(z_bow + 0.80, z_mid - 0.60, n_rail)
    for i, cz in enumerate(rail_zs):
        for x_rl, tag in ((-0.74, 'port'), (0.74, 'stbd')):
            y_rl = sf.top_y(stations, cz, x_rl) - _BURY
            sv.access_rail(parts, 'heavy.rail.%s.%d' % (tag, i), hull_mat,
                           (x_rl, y_rl, cz), length=rail_len, axis='z',
                           detail=detail)

    # Secondary emergency cutter box on port bow (not a gunship battery)
    z_em = z_nose + 0.55
    y_em = sf.straight_bottom(stations, z_em) + 0.06
    fx_em = sf.flank_x(stations, z_em, y_em)
    if fx_em > 0.0:
        x_em = -(fx_em - _EMERG[0] * 0.5 + _BURY)
        sv.bev_box(parts, 'heavy.emergency', kit.ROLE_HULL,
                   (x_em, y_em, z_em), _EMERG, hull_mat, detail=detail,
                   bevel=0.024, col=sv.DARK_STEEL_SRGB)
