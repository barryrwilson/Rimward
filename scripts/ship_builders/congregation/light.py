"""Congregation Light — PILGRIM COURIER (Pass C).

Bible §4.9 light: "A small forward-looking craft centered on one
observation blister, with a silver rib cage, compact archive box, and
two folded emergency sails."

Pass C craft: smooth revolved cylindrical drum spine, curved geodesic ogive
forward observation blister with warm candle-amber interior, continuous
beveled silver rib rings, framed folded emergency sails with cross-battens,
beveled archive vault cradle, recessed flank observation slits, restrained
dorsal violet Wakeglass optic, and two hollow glowing stern drive bells.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit
from . import surface as sf
from . import ritual as rt
from . import hardware as hw


# Absolute module sizes. Never multiply by l, b or h.
_NAVE_R = 0.40
_NAVE_LEN = 0.98
_NAVE_OVER = 0.28
_BAY_BOW_R = 0.37
_BAY_MID_R = 0.43
_BAY_STERN_R = 0.35
_PAD_SZ = (0.20, 0.50, 0.68)
_PAD_LAP = 0.14
_LOCK_PAD = (0.74, 0.18, 0.74)


def _light_stations(l, b, h):
    """Smooth cylindrical cigar drum the bays, ribs, and nave clamp onto."""
    _ = (b, h)
    return [
        sf.fair(l * -0.415, 0.32, 0.32, 0.0),  # loft nose
        sf.fair(l * -0.355, 0.38, 0.38, 0.0),
        sf.fair(l * -0.245, 0.41, 0.41, 0.0),  # bow/mid seam
        sf.fair(l * -0.040, 0.44, 0.44, 0.0),  # fullest mid drum
        sf.fair(l *  0.220, 0.41, 0.41, 0.0),  # mid/stern seam
        sf.fair(l *  0.355, 0.37, 0.37, 0.0),
        sf.fair(l *  0.445, 0.33, 0.33, 0.0),  # transom
    ]


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Congregation pilgrim courier (light class, Pass C)."""
    H = kit.ROLE_HULL
    segs = 2 if detail >= 3 else 1
    stations = _light_stations(l, b, h)

    z_nose = l * -0.415
    z_bow = l * -0.245
    z_mid = l * 0.220
    z_trans = l * 0.445
    z_nave = z_nose - (_NAVE_LEN * 0.5 - _NAVE_OVER)

    # ── Primary smooth drum spine (always, detail 0+) ────────────────────
    rt.drum_loft(parts, 'light.drum', H, stations, hull_mat, detail=detail)

    # ── Forward geodesic observation blister (always) ────────────────────
    hw.observation_nave(parts, glow, 'light.nave', hull_mat, glow_mat,
                        (0.0, 0.0, z_nave),
                        radius=_NAVE_R, length=_NAVE_LEN, detail=detail)

    # ── Hollow glowing stern drive face (always; 2 bells) ────────────────
    hw.drive_face(parts, glow, 'light.drive', hull_mat, glow_mat,
                  (0.0, 0.0, z_trans), 0.34, 0.30,
                  nozzles=2, depth=0.44, detail=detail)

    if detail < 1:
        return

    # ── Drum bays: one smooth module per zone ────────────────────────────
    bow_len = 0.94
    bow_cz = z_nose + _NAVE_OVER + 0.08 + bow_len * 0.5
    mid_len = sf.DRUM_BAY_LEN
    mid_cz = (z_bow + z_mid) * 0.5
    stn_len = 1.22
    stn_cz = z_mid + 0.06 + stn_len * 0.5

    rt.drum_bay(parts, 'light.bay.bow', hull_mat,
                (0.0, 0.0, bow_cz), radius=_BAY_BOW_R, length=bow_len,
                detail=detail)
    rt.drum_bay(parts, 'light.bay.mid', hull_mat,
                (0.0, 0.0, mid_cz), radius=_BAY_MID_R, length=mid_len,
                detail=detail)
    rt.drum_bay(parts, 'light.bay.stern', hull_mat,
                (0.0, 0.0, stn_cz), radius=_BAY_STERN_R, length=stn_len,
                detail=detail)

    # ── Compact ventral prow keel stabilizer beneath forward blister ─────
    z_keel = l * -0.340
    by_k = sf.bottom_y(stations, z_keel, 0.0)
    hw.prow_keel(parts, 'light.prow-keel', hull_mat,
                 (0.0, by_k, z_keel), length=1.10, height=0.28, thick=0.14,
                 detail=detail)

    # ── Two framed folded emergency sails (dorsal, subtle asymmetry) ─────
    z_sail = l * 0.015
    y_deck = sf.top_y(stations, z_sail, 0.0)
    if detail >= 2:
        kit.box(parts, 'light.sail.saddle', kit.ROLE_ARMOUR,
                (0.0, y_deck - 0.03, z_sail), (0.38, 0.16, 0.44),
                hull_mat, bevel=0.025, segments=segs)
    root_y = y_deck - sf.SAIL_BURY + 0.02
    rt.folded_sail(parts, 'light.sail.port', hull_mat,
                   (-0.10, root_y, z_sail),
                   facing=(-0.78, 0.62, 0.0), detail=detail,
                   span=1.80, chord=1.05, sweep=0.24)
    rt.folded_sail(parts, 'light.sail.stbd', hull_mat,
                   (0.10, root_y, z_sail + 0.08),
                   facing=(0.84, 0.54, 0.0), detail=detail,
                   span=1.85, chord=1.08, sweep=0.26)

    # ── Compact archive vault on beveled port flank cradle ───────────────
    z_arch = l * 0.080
    y_arch = 0.0
    fx = sf.flank_x(stations, z_arch, y_arch)
    pad_x = -fx + (_PAD_LAP - _PAD_SZ[0] * 0.5)
    kit.box(parts, 'light.archive.pad', H,
            (pad_x, y_arch, z_arch), _PAD_SZ, hull_mat,
            bevel=0.024, segments=segs)
    arch_x = pad_x - (sf.ARCHIVE[0] * 0.5 - 0.16)
    hw.archive_box(parts, 'light.archive', hull_mat,
                   (arch_x, y_arch, z_arch), detail=detail)

    # ── Ventral receiving lock on beveled keel fairing ───────────────────
    z_lock = l * 0.145
    y_keel = sf.bottom_y(stations, z_lock, 0.0)
    kit.box(parts, 'light.lock.pad', H,
            (0.0, y_keel + 0.06, z_lock), _LOCK_PAD, hull_mat,
            bevel=0.028, segments=segs)
    hw.receiving_lock(parts, glow, 'light.lock', hull_mat, glow_mat,
                      (0.0, y_keel, z_lock), facing='down', detail=detail)

    if detail < 2:
        return

    # ── Continuous silver rib cage around mid-band spine ─────────────────
    rib_frac = (l * -0.220, l * -0.155, l * 0.100, l * 0.155, l * 0.205)
    if detail < 3:
        rib_frac = rib_frac[::2]
    for i, z_rib in enumerate(rib_frac):
        rx, ry, yo = sf.drum_rx_ry(stations, z_rib)
        rt.rib_ring(parts, 'light.rib.%d' % i, hull_mat,
                    (0.0, yo, z_rib), rx, detail=detail, ry=ry)

    # ── Recessed candle-amber flank observation slits (mid band) ─────────
    z_win = l * -0.110
    rx_w, _ry_w, yo_w = sf.drum_rx_ry(stations, z_win)
    for side, tag in ((1.0, 'starboard'), (-1.0, 'port')):
        rt.amber_bay_window(parts, glow, 'light.win.' + tag,
                            hull_mat, glow_mat,
                            (side * (rx_w - 0.02), yo_w + 0.04, z_win),
                            (0.14, 0.18, 0.52), facing=tag,
                            mullions=2, detail=detail)

    # ── Restrained forward dorsal violet Wakeglass optic ─────────────────
    z_opt = l * -0.295
    y_opt = sf.top_y(stations, z_opt, 0.0) - 0.01
    hw.wakeglass_optic(parts, glow, 'light.optic.bow', hull_mat, glow_mat,
                       (0.0, y_opt, z_opt), facing='up', detail=detail,
                       radius=0.13)

    # ── Candle guidance lamps on forward mid deck ────────────────────────
    for i, z_lp in enumerate((l * -0.185, l * -0.095)):
        y_lp = sf.top_y(stations, z_lp, 0.0) - 0.03
        hw.candle_lamp(parts, glow, 'light.lamp.%d' % i, hull_mat, glow_mat,
                       (0.0, y_lp, z_lp), facing='up', detail=detail)
