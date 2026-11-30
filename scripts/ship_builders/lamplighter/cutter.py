"""Lamplighter Guild Cutter — RELAY TENDER (Pass C).

Bible §4.10: "A stable workboat with cable reels, diagnostic booms, a
replacement beacon rack, and a forward universal docking collar."

Pass C overhaul:
- Fixes flat baseline silhouette (``ht/len=0.16`` -> ~0.24-0.27) by adding a
  stepped weathered-yellow & soot-iron aft-mid relay bridge deckhouse, a
  transverse overhead gantry crane bridge over the mid work deck, and a
  compact 4-chord steel lattice dorsal relay mast!
- Prominent ribbed cable reels mounted cleanly on flank/keel winch cradles so
  the wound hawser drums and yellow-rimmed flanges read crisply in 3/4 view
- Recessed open cobalt engineering bays along the mid-aft deckhouse flanks
- Sculpted articulated diagnostic boom at the bow with cobalt sensor head &
  recessed warm inspection lamp
- Upgraded stepped cobalt replacement beacon rack, beveled forward universal
  docking collar with clamp dogs, articulated yellow-and-steel gate fork,
  walkable yellow gantry with steel handrails, and 4-nozzle hollow stern drive
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import service as sv
from . import hardware as hw


_BAY_N = 4
_BAY_LEN = sf.TRUSS_BAY_LEN
_REEL_BURY = 0.14
_FORK_BURY = 0.12
_BOOM_R = 0.085
_SEAM_T = 0.14


def _cutter_stations(l, b, h):
    """Blocky workboat loft with deeper mid/stern body for strong volume."""
    _ = (b, h)
    return [
        sf.fair(l * -0.318, 1.04, 0.80, 0.0),
        sf.fair(l * -0.268, 0.98, 0.76, 0.0),
        sf.fair(l * -0.140, 0.58, 0.56, 0.0),
        sf.fair(l *  0.040, 0.56, 0.54, 0.0),
        sf.fair(l *  0.252, 0.84, 0.66, 0.0),
        sf.fair(l *  0.370, 0.86, 0.64, 0.0),
        sf.fair(l *  0.470, 0.78, 0.58, 0.0),
    ]


def _bay0_z(l):
    return l * -0.268 + 0.10


def _bay_center_z(l, i):
    return _bay0_z(l) + _BAY_LEN * 0.5 + i * _BAY_LEN


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Lamplighter relay tender (cutter class)."""
    H = kit.ROLE_HULL
    stations = _cutter_stations(l, b, h)

    z_loft0 = l * -0.318
    z_bow_s = l * -0.268
    z_mid_s = l * 0.252
    z_stern = l * 0.470
    z_fork = z_loft0 + _FORK_BURY

    # ── Primary workboat loft (always) ───────────────────────────────────
    hull = kit.hull_loft(parts, 'cutter.hull', H, stations, hull_mat)
    sv.paint_col(hull, sv.SOOT_SRGB)

    # ── DRIVE FACE — transom, 4 hollow glowing nozzles (always) ──────────
    sec_t = sf.section(stations, z_stern)
    hw.drive_face(parts, glow, 'cutter.drive', hull_mat, glow_mat,
                  (0.0, sec_t[2], z_stern),
                  min(sec_t[0], 0.78), min(sec_t[1], 0.58),
                  nozzles=4, depth=0.54, detail=detail)

    if detail < 1:
        return

    # ── UNIVERSAL COLLAR — bow face, facing nose (detail 1+) ─────────────
    sec_b = sf.section(stations, z_loft0)
    hw.docking_collar(parts, glow, 'cutter.collar', hull_mat, glow_mat,
                      (0.0, sec_b[2], z_loft0),
                      facing='nose', detail=detail)

    # ── GATE-ARM FORK — §G2 outline-breaker (detail 1+) ──────────────────
    sec_f = sf.section(stations, z_fork)
    sv.gate_fork(parts, 'cutter.fork', hull_mat,
                 (0.0, sec_f[2], z_fork),
                 facing='nose', reach=sf.CLAMP_REACH, plane='lr',
                 detail=detail)

    # ── RAISED AFT-MID BRIDGE / RELAY DECKHOUSE (detail 1+) ──────────────
    # Adds authentic vertical superstructure & utility-yellow identity.
    z_bridge = l * 0.340
    ty_br = sf.top_y(stations, z_bridge, 0.0)
    sv.bev_box(parts, 'cutter.bridge.base', H,
               (0.0, ty_br + 0.30, z_bridge),
               (1.48, 0.80, 1.95), hull_mat, detail=detail,
               bevel=0.045, col=sv.SOOT_SRGB)
    sv.clad_panel(parts, 'cutter.bridge.house',
                  (0.0, ty_br + 0.74, z_bridge - 0.10),
                  (1.26, 0.52, 1.48), hull_mat, detail=detail,
                  col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)
    if detail >= 2:
        # Recessed dark forward bridge observation window + steel visor brow
        kit.box(parts, 'cutter.bridge.window', kit.ROLE_RECESS,
                (0.0, ty_br + 0.76, z_bridge - 0.84),
                (0.88, 0.20, 0.12), hull_mat)
        sv.bev_box(parts, 'cutter.bridge.brow', H,
                   (0.0, ty_br + 0.94, z_bridge - 0.80),
                   (1.12, 0.10, 0.24), hull_mat, detail=detail,
                   bevel=0.016, col=sv.DARK_STEEL_SRGB)
        # Compact dorsal lattice relay mast rising above the bridge roof
        hw.relay_mast(parts, 'cutter.bridge.mast', hull_mat,
                      (-0.22, ty_br + 0.96, z_bridge + 0.22),
                      height=1.08, detail=detail)
        # Yellow bow collar cheek armor panels
        z_bc = l * -0.292
        fx_bc = sf.flank_x(stations, z_bc, 0.0)
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            sv.clad_panel(parts, 'cutter.bow.cowl.' + tag,
                          (side * (fx_bc - 0.04), 0.10, z_bc),
                          (0.22, 0.82, 0.68), hull_mat, detail=detail,
                          col=sv.YELLOW_SRGB, role=kit.ROLE_ACCENT)

    # ── CABLE REELS — prominent keel & lower-flank drums (detail 1+) ─────
    reel_set = (
        ('fwd', 0.0, l * -0.140),
        ('mid', 0.0, l *  0.015),
        ('aft', 0.0, l *  0.155),
    )
    n_reel = 3 if detail >= 3 else 2
    for tag, rx, zz in reel_set[:n_reel]:
        if zz <= z_bow_s or zz >= z_mid_s:
            continue
        by = sf.bottom_y(stations, zz, rx)
        sv.cable_reel(parts, 'cutter.reel.' + tag, hull_mat,
                      (rx, by + _REEL_BURY, zz), detail=detail)

    if detail < 2:
        return

    # ── OVERHEAD MID GANTRY CRANE ARCH (detail 2+) ───────────────────────
    # Spans the open mid work bay; feet seat squarely on the mid deck gunwales.
    z_cr = l * -0.055
    ty_cr = sf.top_y(stations, z_cr, 0.0)
    sv.crane_bridge(parts, glow, 'cutter.crane', hull_mat, glow_mat,
                    (0.0, ty_cr - 0.16, z_cr),
                    span_x=1.34, height=1.24, depth=0.56, leg_w=0.18,
                    detail=detail)

    # ── TRUSS BAYS — open mid frame, bolted steel (detail 2+) ────────────
    bay_idx = range(_BAY_N) if detail >= 3 else (0, 2)
    for i in bay_idx:
        cz = _bay_center_z(l, i)
        if cz <= z_bow_s or cz >= z_mid_s:
            continue
        sec = sf.section(stations, cz)
        sv.truss_bay(parts, 'cutter.truss.%02d' % i, hull_mat,
                     (0.0, sec[2], cz), detail=detail)

    # ── BEVELED ZONE SEAM COLLARS (detail 2+) ────────────────────────────
    sv.seam_collar(parts, 'cutter.seam.bow', stations, z_bow_s, hull_mat,
                   over=0.06, thick=_SEAM_T, detail=detail)
    sv.seam_collar(parts, 'cutter.seam.mid', stations, z_mid_s, hull_mat,
                   over=0.06, thick=_SEAM_T, detail=detail)

    # ── RECESSED OPEN COBALT ENGINEERING BAYS (detail 2+) ────────────────
    # Flanking the aft-mid machinery hull section (concept-art signature!)
    z_cb = l * 0.340
    fx_cb = sf.flank_x(stations, z_cb, 0.04)
    for side, tag, face in ((1.0, 'stbd', 'starboard'), (-1.0, 'port', 'port')):
        sv.cobalt_bay(parts, glow, 'cutter.bay.' + tag, hull_mat, glow_mat,
                      (side * (fx_cb - 0.06), 0.04, z_cb),
                      (0.34, 0.72, 1.56), facing=face, detail=detail)

    # ── DORSAL GANTRY — mid service walk (detail 2+) ─────────────────────
    z_g = l * -0.005
    if z_bow_s < z_g < z_mid_s:
        ty_g = sf.top_y(stations, z_g)
        gantry_len = sf.GANTRY_PITCH * (3 if detail >= 3 else 2)
        sv.gantry(parts, 'cutter.gantry', hull_mat,
                  (0.0, ty_g - 0.02, z_g),
                  length=gantry_len, detail=detail)
        sv.access_rail(parts, 'cutter.rail', hull_mat,
                       (-0.26, ty_g - 0.04, z_g),
                       length=gantry_len - 0.20, axis='z', detail=detail)
        sv.cable_run(parts, 'cutter.cables', hull_mat,
                     (0.24, ty_g - 0.04, z_g),
                     length=gantry_len - 0.30, axis='z', detail=detail)

        # Recessed warm work lamps on conduit bar at sf.LAMP_SPACING
        hw.lamp_bar(parts, glow, 'cutter.lamps', hull_mat, glow_mat,
                    (0.0, ty_g + 0.06, z_g), count=3, axis='z',
                    facing='up', detail=detail)

    # ── YELLOW UTILITY MODULES — mid flanks (detail 2+) ──────────────────
    modules = (
        ('stbd', 1.0, l * -0.085),
        ('port', -1.0, l *  0.075),
    )
    n_mod = 2 if detail >= 3 else 1
    box_hx = sf.UTILITY_BOX[0] * 0.5
    for tag, side, zz in modules[:n_mod]:
        if zz <= z_bow_s or zz >= z_mid_s:
            continue
        y_m = 0.06
        fx = sf.flank_x(stations, zz, y_m)
        if fx <= 0.12:
            continue
        cx = side * (fx - box_hx + 0.22)
        sv.utility_module(parts, 'cutter.util.' + tag, hull_mat,
                          (cx, y_m, zz), detail=detail)

    # ── BEACON RACK — starboard mid offset (detail 2+) ───────────────────
    z_rk = l * 0.145
    if z_bow_s < z_rk < z_mid_s:
        x_rk = 0.26
        ty_rk = sf.top_y(stations, z_rk, x_rk)
        hw.beacon_rack(parts, 'cutter.beacons', hull_mat,
                       (x_rk, ty_rk + 0.04, z_rk),
                       count=4, detail=detail)

    # ── ARTICULATED DIAGNOSTIC BOOMS — bow port & starboard (detail 2+) ──
    z_bm = l * -0.292
    if z_bm < z_bow_s:
        y_bm = 0.22
        fx_bm = sf.flank_x(stations, z_bm, y_bm)
        if fx_bm > 0.16:
            # Primary starboard articulated diagnostic boom with elbow + head
            root = (fx_bm - 0.14, y_bm, z_bm)
            elbow = (fx_bm + 0.22, y_bm + 0.20, z_loft0 - 0.18)
            tip = (fx_bm + 0.14, y_bm + 0.12, z_loft0 - 0.62)
            st1 = kit.strut(parts, 'cutter.diag.boom.a', kit.ROLE_HULL,
                            root, elbow, hull_mat, _BOOM_R, vertices=8)
            sv.paint_col(st1, sv.DARK_STEEL_SRGB)
            st2 = kit.strut(parts, 'cutter.diag.boom.b', kit.ROLE_HULL,
                            elbow, tip, hull_mat, _BOOM_R * 0.88, vertices=8)
            sv.paint_col(st2, sv.STEEL_SRGB)
            sv.bev_box(parts, 'cutter.diag.elbow', kit.ROLE_ACCENT,
                       elbow, (0.20, 0.20, 0.20), hull_mat, detail=detail,
                       bevel=0.025, col=sv.YELLOW_SRGB)
            hw.diag_panel(parts, 'cutter.diag.stbd', hull_mat, tip,
                          facing='starboard', detail=detail)
            if detail >= 3:
                hw.work_lamp(parts, glow, 'cutter.diag.lamp',
                             hull_mat, glow_mat,
                             (tip[0], tip[1] - 0.14, tip[2]),
                             facing='nose', detail=detail)
                # Shorter port auxiliary sensor boom
                p_root = (-(fx_bm - 0.14), y_bm - 0.04, z_bm)
                p_tip = (-(fx_bm + 0.16), y_bm + 0.08, z_loft0 - 0.44)
                st3 = kit.strut(parts, 'cutter.diag.boom.port', kit.ROLE_HULL,
                                p_root, p_tip, hull_mat, _BOOM_R * 0.9,
                                vertices=8)
                sv.paint_col(st3, sv.DARK_STEEL_SRGB)
                hw.diag_panel(parts, 'cutter.diag.port', hull_mat, p_tip,
                              facing='port', detail=detail)
