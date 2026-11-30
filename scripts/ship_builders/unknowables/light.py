"""Unknowables Light — MOTE.

Bible §4.7: "Three nested loops around a handful of cells, with a pointed
distortion in the direction of travel. Compact and readable."

Plate: docs/FactionExamples/07-unknowables-ship.png — ephemeral mathematical
lace, not haze and not a hull. A compact traveling field tapers to a blazing
white-gold POINT in the travel direction (engine nose −Z). Smooth dark obsidian
ENERGY CELLS sit along the spine with gleaming white-gold sync motes perched
at the anchor nodes. Three razor-smooth nested ORBITAL LOOPS wrap the cell
cluster, framed by a delicate warm-amber outer lensing halo. Flowing continuous
Catmull-Rom filaments transition from white-gold at the bow through electric
cyan mid-body into a deep ultraviolet wake at +Z.

Envelope (driver): l = 7.8, b = 3.276, h = 1.872.
Authored largest-dimension target: ~6.8 (span band 4.08–9.52).

LOD LADDER
----------
detail=3  full: smooth obsidian cells, gleaming white-gold motes, 3 smooth
          nested loops, outer warm-amber lensing arc, curved field tip,
          star-node flares, 4 envelope meridians + 2 helical braids.
detail=2  thinned: cells, motes, 3 smooth loops, outer arc, tip, 4 meridians,
          1 helical braid, 2 star flares.
detail=1  primary: cells, motes, 2 smooth loops, tip, 2 meridians.
detail=0  masses + core silhouette: cells, motes, inner loop, tip.
"""
import math

from . import surface as sf
from . import field as fd
from . import nodes as nd


# ===========================================================================
# STATION LIST — authored first; every anchor below is read off it.
# ===========================================================================

def _light_stations(l, b, h):
    """Compact traveling-field stations. Nose −Z, stern tapering cleanly to wake."""
    z_stern = l * 0.47 - 0.08
    z_nose = z_stern - 6.80
    span = z_stern - z_nose
    half_b = b * 0.50
    half_h = max(h * 0.50, half_b * 0.80)

    def z_at(t):
        return z_nose + span * t

    return [
        sf.station(z_at(0.00), 0.03, 0.03, 0.0),
        sf.station(z_at(0.09), 0.24, 0.21, 0.0),
        sf.station(z_at(0.24), 0.92, 0.78, 0.0),
        sf.station(z_at(0.44), half_b, half_h, 0.0),
        sf.station(z_at(0.64), half_b * 0.86, half_h * 0.84, 0.0),
        sf.station(z_at(0.84), half_b * 0.36, half_h * 0.34, 0.0),
        sf.station(z_at(1.00), 0.07, 0.06, 0.0),
    ]


def _cell_span(stations):
    """Return (z0, z1) for a compact spine procession of six obsidian cells."""
    z0 = sf.nose_z(stations) + sf.TIP_LEN * 0.72
    z1 = z0 + sf.cell_link_pitch() * 5.0
    z_lim = sf.stern_z(stations) - 0.55
    if z1 > z_lim:
        z1 = z_lim
    return z0, z1


def _zs(z0, z1, n):
    if n < 2:
        return [z0]
    return [z0 + (z1 - z0) * (float(i) / float(n - 1)) for i in range(n)]


def _path_meridian(stations, z0, z1, n, angle, radial=0.98):
    """Smooth longitudinal field line riding the local ellipse."""
    ca, sa = math.cos(angle), math.sin(angle)
    pts = []
    for z in _zs(z0, z1, n):
        hw, hh, yo = sf.interpolate(stations, z)
        pts.append((hw * radial * ca, yo + hh * radial * sa, z))
    return pts


def _path_wrap(stations, z0, z1, n, turns, phase, radial=0.88):
    """Deterministic smooth helical envelope wrap from bow taper to stern wake."""
    pts = []
    zs = _zs(z0, z1, n)
    last = float(max(len(zs) - 1, 1))
    for i, z in enumerate(zs):
        hw, hh, yo = sf.interpolate(stations, z)
        t = float(i) / last
        ang = phase + turns * math.tau * t
        pts.append((
            hw * math.cos(ang) * radial,
            yo + hh * math.sin(ang) * radial,
            z,
        ))
    return pts


def _loop_rig(stations, z_mid):
    """Three nested magnetic loops with balanced gyroscopic tilts."""
    hw, hh, _yo = sf.interpolate(stations, z_mid)
    r = sf.radius_at(stations, z_mid)
    inner = min(hw, hh)
    outer = max(hw, hh)
    majors = (
        max(sf.CELL_R + 0.34, inner * 0.82),
        max(r * 1.02, inner + 0.22),
        max(outer * 1.04, r + 0.22),
    )
    tilts = (
        sf.TORUS_FACE_Z,
        (math.pi * 0.50, 0.42, 0.58),
        (0.52, -0.36, 0.28),
    )
    colors = (
        fd.COL_CORE_WHITE_GOLD,
        fd.COL_CYAN_BRIGHT,
        fd.COL_VIOLET_MID,
    )
    return majors, tilts, colors


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Unknowables mote (light class)."""
    stations = _light_stations(l, b, h)
    z_nose = sf.nose_z(stations)
    z_wake = sf.stern_z(stations)
    z0, z1 = _cell_span(stations)
    z_mid = 0.5 * (z0 + z1)
    mid = sf.spine(stations, z_mid)
    fore = sf.spine(stations, z0)
    aft = sf.spine(stations, z1)

    # ── PHYSICAL MASSES: dark obsidian cells + white-gold motes (all LODs) ─
    nd.cell_procession(
        parts, 'cell', hull_mat, z0, z1, mid[0], mid[1], detail,
    )
    mote_off = sf.CELL_R + sf.MOTE_R * 0.45
    nd.sync_mote(
        parts, 'mote-core-d', hull_mat,
        (mid[0], mid[1] + mote_off, mid[2]), detail,
    )
    nd.sync_mote(
        parts, 'mote-core-v', hull_mat,
        (mid[0], mid[1] - mote_off, mid[2]), detail,
    )
    nd.sync_mote(
        parts, 'mote-fore', hull_mat,
        (fore[0] + mote_off * 0.78, fore[1] + mote_off * 0.62, fore[2]), detail,
    )
    if detail >= 2:
        nd.sync_mote(
            parts, 'mote-aft', hull_mat,
            (aft[0] - mote_off * 0.78, aft[1] - mote_off * 0.62, aft[2]), detail,
        )

    # ── TRAVEL TIP & THREE NESTED MAGNETIC LOOPS ───────────────────────────
    majors, tilts, colors = _loop_rig(stations, z_mid)
    fd.nested_loops(
        glow, 'loop', glow_mat, mid, majors, tilts, detail, colors=colors,
    )
    fd.field_tip(
        glow, 'tip', glow_mat, sf.tip_point(stations), sf.TIP_LEN, detail,
    )

    if detail < 1:
        return

    # ── OUTER GRAVITATIONAL LENSING HALOS (warm amber-gold + smoky indigo) ─
    if detail >= 2:
        hw_m, _hh_m, _yo_m = sf.interpolate(stations, z_mid)
        fd.lensing_arc(
            glow, 'arc-mote-lens', glow_mat,
            (mid[0], mid[1], z_mid + 0.18),
            hw_m * 1.18,
            (0.28, 0.14, -0.22), detail,
            ecc=1.18, color=fd.COL_LENS_AMBER,
        )
    if detail >= 3:
        hw_m, _hh_m, _yo_m = sf.interpolate(stations, z_mid)
        fd.lensing_arc(
            glow, 'arc-mote-lens-uv', glow_mat,
            (mid[0], mid[1], z_mid + 0.45),
            hw_m * 1.04,
            (-0.26, -0.18, 0.30), detail,
            ecc=1.22, color=fd.COL_LENS_VIOLET,
        )

    # ── PINPOINT STAR-NODE FLARES (detail 2+) ──────────────────────────────
    fd.sync_flare(
        glow, 'flare-fore', glow_mat,
        (fore[0], fore[1], fore[2] - 0.15), 0.24, detail,
        color=fd.COL_TIP_GOLD,
    )
    if detail >= 3:
        fd.sync_flare(
            glow, 'flare-core', glow_mat,
            (mid[0], mid[1] + majors[0], mid[2]), 0.18, detail,
            color=fd.COL_STAR_NODE,
        )

    # ── FLOWING ENVELOPE FILAMENTS (white-gold bow -> cyan -> UV stern) ────
    z_start = z_nose + sf.TIP_LEN * 0.28
    n_mer = 12 if detail >= 3 else 8
    mer_angles = (0.0, math.pi, 0.5 * math.pi, 1.5 * math.pi)
    if detail < 2:
        mer_angles = (0.0, math.pi)
    for i, ang in enumerate(mer_angles):
        fd.filament_curve(
            glow, 'lace-mer-%d' % i, glow_mat,
            _path_meridian(stations, z_start, z_wake, n_mer, ang, radial=0.96),
            detail,
            color=fd.field_gradient,
            radius=sf.FILAMENT_R * (1.05 if i < 2 else 0.90),
            samples=28 if detail >= 3 else (18 if detail >= 2 else 10),
        )

    if detail < 2:
        return

    # Intertwined harmonic field wraps sweeping cleanly from bow to stern wake.
    n_wrap = 18 if detail >= 3 else 12
    fd.filament_lace(
        glow, 'lace-wrap-a', glow_mat,
        _path_wrap(stations, z_start, z_wake, n_wrap, 0.90, 0.20, radial=0.86),
        detail,
        color=fd.lace_gradient,
        strands=2 if detail >= 3 else 1,
        offset=0.036,
        samples=30 if detail >= 3 else 16,
    )
    if detail >= 3:
        fd.filament_lace(
            glow, 'lace-wrap-b', glow_mat,
            _path_wrap(stations, z_start, z_wake, n_wrap, 0.90, 0.20 + math.pi, radial=0.86),
            detail,
            color=fd.lace_gradient,
            strands=2,
            offset=0.036,
            samples=30,
        )
        # Subtle counter-wound ultraviolet wake ribbons aft of the knot.
        fd.filament_curve(
            glow, 'lace-wake-uv-a', glow_mat,
            _path_wrap(stations, z_start + 0.40, z_wake, 16, -0.75, 1.10, radial=0.72),
            detail,
            color=lambda t: fd.color_lerp(fd.COL_CYAN_LACE, fd.COL_ULTRAVIOLET, t),
            radius=sf.FILAMENT_R * 0.85,
            samples=26,
        )
        fd.filament_curve(
            glow, 'lace-wake-uv-b', glow_mat,
            _path_wrap(stations, z_start + 0.40, z_wake, 16, -0.75, 1.10 + math.pi, radial=0.72),
            detail,
            color=lambda t: fd.color_lerp(fd.COL_CYAN_LACE, fd.COL_ULTRAVIOLET, t),
            radius=sf.FILAMENT_R * 0.85,
            samples=26,
        )
