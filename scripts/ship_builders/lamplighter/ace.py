"""Lamplighter Ace — OUTAGE RUNNER (Pass C).

Bible §4.10 ace: "A stripped emergency-response craft with oversized
maneuvering clusters, a compact relay mast, hot-swappable tool pods,
and high-visibility lamp bars."

Pass C overhaul:
- Sculpted beveled utility-yellow forward emergency cockpit fairing &
  shoulder bumper panels wrapping the stripped dark-steel runner chassis
- Oversized sculpted 4-corner stern maneuvering thruster clusters: beveled
  yellow-and-soot nacelles with brushed-steel shroud collars & true hollow
  recessed thruster bells (replacing raw flat boxes!)
- Industrial 4-chord steel lattice compact relay mast with crow's-nest &
  cobalt telemetry panel
- Beveled yellow-and-soot hot-swappable tool pods with steel latches
- High-visibility recessed warm lamp bars on steel conduit mounts
- Compact articulated yellow-and-steel bow clamp fork & 2 oversized hollow
  glowing stern main drive bells
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import service as sv
from . import hardware as hw


_FORK_REACH = 1.20
_MAST_H = 0.76
_CLUSTER = (0.42, 0.34, 0.44)
_CLUSTER_HOUSE = (0.50, 0.40, 0.54)
_CLUSTER_SHOE = (0.36, 0.24, 0.46)
_DRIVE_HW = 0.32
_DRIVE_HH = 0.24
_DRIVE_DEP = 0.48
_SEAM = 0.12
_BURY = 0.13


def _ace_stations(l, b, h):
    """Slim industrial runner spine the fork, mast and clusters clamp onto."""
    _ = (b, h)
    return [
        # -- BOW: narrow attach for the lamp bar and compact fork --------
        sf.fair(l * -0.505, 0.18, 0.16, 0.0),  # loft nose
        sf.fair(l * -0.450, 0.24, 0.20, 0.0),
        sf.fair(l * -0.380, 0.28, 0.23, 0.0),
        sf.fair(l * -0.310, 0.32, 0.26, 0.0),  # bow/mid seam

        # -- MID: taut emergency-response frame run ----------------------
        sf.fair(l * -0.180, 0.34, 0.28, 0.0),
        sf.fair(l *  0.000, 0.34, 0.28, 0.0),
        sf.fair(l *  0.100, 0.32, 0.26, 0.0),
        sf.fair(l *  0.197, 0.28, 0.23, 0.0),  # mid/stern seam

        # -- STERN: taper to the twin-nozzle drive cowling ---------------
        sf.fair(l *  0.320, 0.28, 0.23, 0.0),
        sf.fair(l *  0.410, 0.26, 0.21, 0.0),
        sf.fair(l *  0.470, 0.26, 0.20, 0.0),  # transom
    ]


def _longeron(parts, tag, stations, z0, z1, hull_mat, side, face):
    """One loft-following dark-steel longeron."""
    r = max(sf.TRUSS_MEMBER, 0.056)
    x0 = side * (sf.flat_half(stations, z0) - 0.03)
    x1 = side * (sf.flat_half(stations, z1) - 0.03)
    if face == 'bot':
        y0 = sf.bottom_y(stations, z0, abs(x0)) + 0.05
        y1 = sf.bottom_y(stations, z1, abs(x1)) + 0.05
    else:
        y0 = sf.top_y(stations, z0, abs(x0)) - 0.05
        y1 = sf.top_y(stations, z1, abs(x1)) - 0.05
    st = kit.strut(parts, 'ace.longeron.' + tag, kit.ROLE_HULL,
                   (x0, y0, z0), (x1, y1, z1),
                   hull_mat, r, vertices=8)
    sv.paint_col(st, sv.DARK_STEEL_SRGB)


def _maneuver_cluster(parts, glow, tag, loc, dx, hull_mat, glow_mat, detail):
    """Oversized sculpted RCS maneuvering thruster pod with hollow bell.

    Replaces raw flat blocks with beveled soot-and-yellow armored thruster
    nacelles, steel gimbal shroud rings, and a true hollow recessed stern-and-
    outboard maneuvering thruster bell.
    """
    H = kit.ROLE_HULL
    hx, hy, hz = _CLUSTER
    lx, ly, lz = loc

    # Beveled chamfered soot-iron outer nacelle shroud
    bev = 0.028 if detail >= 2 else 0.0
    house = kit.chamfer_block(parts, 'ace.cluster.' + tag + '.house', H,
                              loc, _CLUSTER_HOUSE, hull_mat,
                              chamfer=0.09, bevel=bev)
    sv.paint_col(house, sv.SOOT_SRGB)

    # Weathered utility-yellow armored outboard cowling jacket
    sv.clad_panel(parts, 'ace.cluster.' + tag + '.cowl',
                  (lx + dx * 0.04, ly, lz - 0.03),
                  (hx * 0.96, hy * 1.12, hz * 0.72), hull_mat,
                  detail=detail, col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)

    # Heavy beveled mounting pylon shoe burying inboard into the dart
    shoe = (lx - dx * 0.14, ly, lz)
    sv.bev_box(parts, 'ace.cluster.' + tag + '.shoe', H,
               shoe, _CLUSTER_SHOE, hull_mat, detail=detail,
               bevel=0.022, col=sv.DARK_STEEL_SRGB)

    # Outboard lateral RCS bell (hollow revolved nozzle facing port/starboard)
    side_face = 'starboard' if dx > 0.0 else 'port'
    hw.hollow_nozzle(parts, glow, 'ace.cluster.' + tag + '.lat',
                     hull_mat, glow_mat,
                     (lx + dx * (hx * 0.42), ly, lz),
                     radius=0.105, length=0.22,
                     detail=min(detail, 2), facing=side_face)

    # Aft auxiliary boost bell on each oversized cluster (visible from stern!)
    if detail >= 2:
        hw.hollow_nozzle(parts, glow, 'ace.cluster.' + tag + '.aft',
                         hull_mat, glow_mat,
                         (lx + dx * 0.02, ly, lz + hz * 0.42),
                         radius=0.115, length=0.26,
                         detail=min(detail, 2), facing='stern')

    # Structural diagonal brace tying cluster cleanly into the spine
    inner = (lx - dx * (hx * 0.5 + 0.10), ly, lz - 0.10)
    br = kit.strut(parts, 'ace.cluster.' + tag + '.brace', H,
                   inner, loc, hull_mat, max(sf.TRUSS_MEMBER, 0.058),
                   vertices=8)
    sv.paint_col(br, sv.STEEL_SRGB)

    if detail >= 3:
        hw.diag_panel(parts, 'ace.cluster.' + tag + '.diag', hull_mat,
                      (lx, ly + hy * 0.52, lz - 0.02),
                      facing='up', detail=detail)


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Lamplighter Guild outage runner (ace class)."""
    _ = (b, h)
    H = kit.ROLE_HULL
    stations = _ace_stations(l, b, h)

    z_bow_s = l * -0.310
    z_mid_s = l * 0.197
    z_trans = l * 0.470
    z_fork = l * -0.360
    z_mast = l * 0.075
    z_bar = l * -0.415
    z_bar2 = l * -0.010

    # ── Slim dart loft (always, detail 0+) ──────────────────────────────
    dart = kit.hull_loft(parts, 'ace.dart', H, stations, hull_mat)
    sv.paint_col(dart, sv.SOOT_SRGB)

    # ── DRIVE FACE at the transom (always; 2 oversized hollow nozzles) ──
    yo_stern = sf.section(stations, z_trans)[2]
    hw.drive_face(parts, glow, 'ace.drive', hull_mat, glow_mat,
                  (0.0, yo_stern, z_trans), _DRIVE_HW, _DRIVE_HH,
                  nozzles=2, depth=_DRIVE_DEP, detail=detail)

    if detail < 1:
        return

    # ── COMPACT LATTICE RELAY MAST (detail 1+) ──────────────────────────
    y_mast = sf.top_y(stations, z_mast, 0.0) - 0.08
    hw.relay_mast(parts, 'ace.mast', hull_mat,
                  (0.0, y_mast, z_mast), height=_MAST_H, detail=detail)

    # ── COMPACT ARTICULATED GATE FORK (detail 1+): §G2 ──────────────────
    yo_fork = sf.section(stations, z_fork)[2]
    sv.gate_fork(parts, 'ace.fork', hull_mat, (0.0, yo_fork, z_fork),
                 facing='nose', reach=_FORK_REACH, plane='lr',
                 detail=detail)

    # ── UTILITY-YELLOW FORWARD EMERGENCY COCKPIT FAIRING (detail 1+) ────
    z_cockpit = l * -0.220
    y_cp = sf.top_y(stations, z_cockpit, 0.0)
    sv.clad_panel(parts, 'ace.cockpit.hood',
                  (0.0, y_cp + 0.08, z_cockpit),
                  (0.58, 0.30, 1.18), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    if detail >= 2:
        # Armored recessed forward visor & dark-steel roll bar
        kit.box(parts, 'ace.cockpit.visor', kit.ROLE_RECESS,
                (0.0, y_cp + 0.10, z_cockpit - 0.56),
                (0.42, 0.14, 0.10), hull_mat)
        # Beveled yellow bow nose cheek cowlings
        z_nb = l * -0.405
        fx_nb = sf.flank_x(stations, z_nb, 0.0)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            sv.clad_panel(parts, 'ace.bow.cheek.' + tag,
                          (side * (fx_nb - 0.01), 0.02, z_nb),
                          (0.14, 0.28, 0.92), hull_mat, detail=detail,
                          col=sv.YELLOW_DARK_SRGB, role=kit.ROLE_ACCENT)

    if detail < 2:
        return

    # ── BEVELED ZONE SEAM COLLARS (detail 2+) ───────────────────────────
    sv.seam_collar(parts, 'ace.seam.bow', stations, z_bow_s, hull_mat,
                   over=0.05, thick=_SEAM, detail=detail)
    sv.seam_collar(parts, 'ace.seam.stern', stations, z_mid_s, hull_mat,
                   over=0.05, thick=_SEAM, detail=detail)

    # ── HIGH-VIS RECESSED LAMP BARS (detail 2+): bow brow + ventral keel ─
    y_bar = sf.top_y(stations, z_bar, 0.0) + 0.02
    hw.lamp_bar(parts, glow, 'ace.lamps.bow', hull_mat, glow_mat,
                (0.0, y_bar, z_bar), count=2, axis='z',
                facing='nose', detail=detail)
    y_bar2 = sf.bottom_y(stations, z_bar2, 0.0) - 0.02
    hw.lamp_bar(parts, glow, 'ace.lamps.keel', hull_mat, glow_mat,
                (0.0, y_bar2, z_bar2), count=2, axis='z',
                facing='down', detail=detail)
    # Compact ventral keel bumper fin balancing dorsal mast height (cover>=99%)
    sv.bev_box(parts, 'ace.keel.skeg', H,
               (0.0, y_bar2 - 0.14, l * 0.080),
               (0.16, 0.34, 1.50), hull_mat, detail=detail,
               bevel=0.020, col=sv.DARK_STEEL_SRGB)

    # ── STRIPPED STEEL FRAME (detail 2+): dorsal + ventral longerons ────
    z_long0 = z_bow_s + 0.10
    z_long1 = z_mid_s - 0.10
    for side, stag in ((-1.0, 'port'), (1.0, 'stbd')):
        _longeron(parts, stag + '.top', stations, z_long0, z_long1,
                  hull_mat, side, 'top')
        _longeron(parts, stag + '.bot', stations, z_long0, z_long1,
                  hull_mat, side, 'bot')

    # ── SERVICE BAND (detail 2+): yellow gantry + steel rails ───────────
    z_band = l * -0.050
    yo_band = sf.section(stations, z_band)[2]
    y_top = sf.top_y(stations, z_band, 0.0)
    sv.gantry(parts, 'ace.gantry.mid', hull_mat,
              (0.0, y_top - 0.04, z_band), length=sf.GANTRY_PITCH * 1.4,
              detail=detail)
    fx_rail = sf.flank_x(stations, z_band, yo_band)
    sv.access_rail(parts, 'ace.rail.stbd.fwd', hull_mat,
                   (fx_rail - 0.05, y_top - 0.08, z_band),
                   length=1.45, axis='z', detail=detail)
    sv.access_rail(parts, 'ace.rail.port.fwd', hull_mat,
                   (-fx_rail + 0.05, y_top - 0.08, z_band),
                   length=1.45, axis='z', detail=detail)
    sv.cable_run(parts, 'ace.cable.fwd', hull_mat,
                 (fx_rail - 0.02, yo_band + 0.04, z_band),
                 length=1.70, axis='z', detail=detail)

    # ── HOT-SWAP TOOL PODS (detail 2+): pairs + extra port asymmetry ────
    pod_locs = (
        ('port.fwd', -1.0, l * -0.175),
        ('stbd.fwd',  1.0, l * -0.175),
        ('port.mid', -1.0, l * -0.040),
        ('stbd.mid',  1.0, l * -0.040),
    )
    if detail >= 3:
        pod_locs = pod_locs + (
            ('port.aft', -1.0, l * 0.095),
            ('stbd.aft',  1.0, l * 0.095),
            ('port.xtra', -1.0, l * 0.168),
        )
    half_pod_x = sf.TOOL_POD[0] * 0.5
    for tag, side, z_pod in pod_locs:
        yo_p = sf.section(stations, z_pod)[2]
        fx_p = sf.flank_x(stations, z_pod, yo_p)
        px = side * (fx_p - _BURY + half_pod_x)
        hw.tool_pod(parts, 'ace.pod.' + tag, hull_mat,
                    (px, yo_p, z_pod), detail=detail)

    # ── OVERSIZED SCULPTED MANEUVER CLUSTERS (detail 2+: dorsal; 3: 4) ──
    z_clu = l * 0.345
    yo_c = sf.section(stations, z_clu)[2]
    fx_c = sf.flank_x(stations, z_clu, yo_c)
    ty_c = sf.top_y(stations, z_clu, 0.0)
    by_c = sf.bottom_y(stations, z_clu, 0.0)
    hx, hy, _hz = _CLUSTER
    cx = fx_c - _BURY + hx * 0.5
    cy_top = ty_c - _BURY + hy * 0.5
    cy_bot = by_c + _BURY - hy * 0.5
    clusters = (
        ('port.top', -1.0, cy_top, -1.0),
        ('stbd.top',  1.0, cy_top,  1.0),
    )
    if detail >= 3:
        clusters = clusters + (
            ('port.bot', -1.0, cy_bot, -1.0),
            ('stbd.bot',  1.0, cy_bot,  1.0),
        )
    for tag, side, cy, dx in clusters:
        cloc = (side * cx, cy, z_clu)
        _maneuver_cluster(parts, glow, tag, cloc, dx, hull_mat, glow_mat,
                          detail)

    # Heavy beveled yoke tying dorsal clusters through the stern spine
    sv.bev_box(parts, 'ace.cluster.yoke.top', H,
               (0.0, cy_top, z_clu),
               (cx * 2.0, 0.16, 0.28), hull_mat, detail=detail,
               bevel=0.020, col=sv.DARK_STEEL_SRGB)

    if detail < 3:
        return

    sv.bev_box(parts, 'ace.cluster.yoke.bot', H,
               (0.0, cy_bot, z_clu),
               (cx * 2.0, 0.16, 0.28), hull_mat, detail=detail,
               bevel=0.020, col=sv.DARK_STEEL_SRGB)

    # ── AFT SERVICE SNIPPET + CABLES (detail 3) ─────────────────────────
    z_band2 = l * 0.130
    yo_b2 = sf.section(stations, z_band2)[2]
    fx_r2 = sf.flank_x(stations, z_band2, yo_b2)
    y_keel2 = sf.bottom_y(stations, z_band2, 0.0)
    sv.cable_run(parts, 'ace.cable.aft', hull_mat,
                 (-fx_r2 + 0.02, yo_b2 - 0.04, z_band2),
                 length=1.60, axis='z', detail=detail)
    sv.cable_run(parts, 'ace.cable.keel', hull_mat,
                 (0.0, y_keel2 + 0.04, z_band2),
                 length=1.80, axis='z', detail=detail)

    # ── MID STEEL CROSS TIES + DIAGONALS (detail 3) ─────────────────────
    r_long = max(sf.TRUSS_MEMBER, 0.055)
    z_tie = (l * -0.240, l * -0.140, l * -0.040, l * 0.060, l * 0.140)
    for i, z_t in enumerate(z_tie):
        if z_t <= z_bow_s or z_t >= z_mid_s:
            continue
        xt = sf.flat_half(stations, z_t) - 0.03
        yt = sf.top_y(stations, z_t, xt) - 0.05
        yb = sf.bottom_y(stations, z_t, xt) + 0.05
        for tag_t, a, b_pt in (
            ('top', (-xt, yt, z_t), (xt, yt, z_t)),
            ('bot', (-xt, yb, z_t), (xt, yb, z_t)),
            ('port', (-xt, yt, z_t), (-xt, yb, z_t)),
            ('stbd', (xt, yt, z_t), (xt, yb, z_t)),
        ):
            st = kit.strut(parts, 'ace.tie.%s.%d' % (tag_t, i), H,
                           a, b_pt, hull_mat, r_long, vertices=6)
            sv.paint_col(st, sv.DARK_STEEL_SRGB)

    # ── COBALT DIAGNOSTIC PANELS (detail 3): mid flanks + dorsal bow ────
    for i, z_d in enumerate((l * -0.110, l * 0.025)):
        y_d = sf.section(stations, z_d)[2]
        fx_d = sf.flank_x(stations, z_d, y_d)
        if fx_d <= 0.08:
            continue
        hw.diag_panel(parts, 'ace.diag.port.%d' % i, hull_mat,
                      (-fx_d - 0.01, y_d + 0.06, z_d), facing='port',
                      detail=detail)
        hw.diag_panel(parts, 'ace.diag.stbd.%d' % i, hull_mat,
                      (fx_d + 0.01, y_d + 0.06, z_d), facing='starboard',
                      detail=detail)
