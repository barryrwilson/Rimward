"""Unknowables Ace — FAST KNOT.

Bible §4.7: "A denser, brighter field with tightly wound loops and a long
controlled lensing wake. Its signature is temporal precision, not more
random arcs."

Plate (docs/FactionExamples/07-unknowables-ship.png): razor-smooth nested
magnetic loops, sweeping translucent warm-amber and indigo gravitational
lensing arcs, dark obsidian energy cells on the knot axis, crisp white-gold
sync motes, and mathematically ordered harmonic helices tapering from a blazing
white-gold needle tip into a sleek electric-ultraviolet wake — ZERO polygonal
kinks, ZERO wagon-wheel spokes, and ZERO white-out tangle.

Envelope (driver): l = 7.2, b = 2.88, h = 1.44. Span band [4.32, 10.08];
authored largest-dimension target ~7.2. Wake end sits at +l*0.47 = +3.38.

LOD ladder
----------
detail=3  five smooth precision-stepped nested loops, three axial coil rings,
          three sweeping warm-amber/violet lensing wake arcs, four high-res
          harmonic knot helices, two ultraviolet wake ribbons, axial spine,
          curved white-gold tip, pinpoint star flares, obsidian cell pack,
          four white-gold sync motes.
detail=2  thinned loops/coils, two lensing wake arcs, three helices, wake
          ribbons, tip, cell pack, motes.
detail=1  two nested loops, two coils, one wake arc, two helices, tip, cells.
detail=0  cell pack, one nested loop, tip, core mote.
"""
import math

from . import field as fd
from . import nodes as nd
from . import surface as sf


# ===========================================================================
# STATION LIST — compact knot, pointed tip, long controlled wake
# ===========================================================================

def _ace_stations(l, b, h):
    """Field stations for the fast knot. Nose at -3.82, wake at +3.38."""
    _ = (l, b, h)
    return (
        sf.station(-3.82, 0.03, 0.03, 0.0),
        sf.station(-3.18, 0.24, 0.22, 0.0),
        sf.station(-2.35, 0.72, 0.65, 0.0),
        sf.station(-1.35, 1.44, 1.32, 0.0),
        sf.station(-0.40, 1.72, 1.56, 0.0),
        sf.station(+0.50, 1.50, 1.38, 0.0),
        sf.station(+1.50, 0.96, 0.88, 0.0),
        sf.station(+2.45, 0.48, 0.44, 0.0),
        sf.station(+3.38, 0.09, 0.08, 0.0),
    )


# ===========================================================================
# SMOOTH PATH HELPERS
# ===========================================================================

def _zs(z0, z1, n):
    if n < 2:
        return [z0]
    return [z0 + (z1 - z0) * float(i) / float(n - 1) for i in range(n)]


def _spine_path(stations, z0, z1, n):
    return [sf.spine(stations, z) for z in _zs(z0, z1, n)]


def _helix_path(stations, z0, z1, n, phase, turns, inset):
    """Smooth high-sample elliptical helix inside the field envelope."""
    zs = _zs(z0, z1, n)
    pts = []
    last = float(max(n - 1, 1))
    for i, z in enumerate(zs):
        t = float(i) / last
        hw, hh, yo = sf.interpolate(stations, z)
        rw = max(hw - inset, 0.04)
        rh = max(hh - inset, 0.04)
        ang = phase + turns * math.tau * t
        pts.append((
            rw * math.cos(ang),
            yo + rh * math.sin(ang),
            z,
        ))
    return pts


def _knot_majors(stations, knot_z):
    """Five graduated radii stepping cleanly from inner core to knot rim."""
    r = sf.radius_at(stations, knot_z)
    return (
        r * 0.48,
        r * 0.62,
        r * 0.76,
        r * 0.90,
        r * 1.04,
    )


def _knot_tilts():
    """Exact small harmonic tilt steps around face-Z. Temporal precision."""
    face = math.pi * 0.5
    step = 0.14
    return (
        (face, 0.0, 0.0),
        (face + step, 0.0, step * 0.9),
        (face - step, step * 0.9, 0.0),
        (face + step * 1.4, -step * 0.8, step * 1.3),
        (face - step * 1.4, step * 1.1, -step * 0.8),
    )


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Unknowables fast knot (ace class)."""
    _ = (b, h)
    stations = _ace_stations(l, b, h)
    wake_z = l * 0.47
    tip = sf.tip_point(stations)
    nose = sf.nose_z(stations)
    knot_z = -0.40
    knot = sf.spine(stations, knot_z)

    # ── PHYSICAL MASSES: obsidian cell pack + crisp white-gold motes ───────
    nd.cell_procession(
        parts, 'cell-ace', hull_mat, -1.20, 0.95, knot[0], knot[1], detail,
    )
    nd.energy_cell(
        parts, 'cell-ace-knot-a', hull_mat,
        (knot[0] + 0.24, knot[1] + 0.18, knot_z), detail,
    )
    nd.energy_cell(
        parts, 'cell-ace-knot-b', hull_mat,
        (knot[0] - 0.24, knot[1] - 0.18, knot_z), detail,
    )
    mote_off = sf.CELL_R + sf.MOTE_R * 0.55
    nd.sync_mote(
        parts, 'mote-ace-knot-a', hull_mat,
        (knot[0] + mote_off, knot[1] + mote_off * 0.72, knot_z), detail,
    )
    if detail >= 1:
        nd.sync_mote(
            parts, 'mote-ace-knot-b', hull_mat,
            (knot[0] - mote_off, knot[1] - mote_off * 0.72, knot_z), detail,
        )
        fore = sf.spine(stations, -1.20)
        nd.sync_mote(
            parts, 'mote-ace-fore', hull_mat,
            (fore[0], fore[1] + mote_off, fore[2]), detail,
        )
    if detail >= 2:
        aft = sf.spine(stations, 0.95)
        nd.sync_mote(
            parts, 'mote-ace-aft', hull_mat,
            (aft[0], aft[1] - mote_off, aft[2]), detail,
        )

    # ── PRIMARY KNOT: five precision-stepped nested loops (zero blowout) ───
    knot_colors = (
        fd.COL_TIP_GOLD,
        fd.COL_CORE_WHITE_GOLD,
        fd.color_scale(fd.COL_CYAN_BRIGHT, 0.72),
        fd.color_scale(fd.COL_VIOLET_MID, 0.76),
        fd.color_scale(fd.COL_ULTRAVIOLET, 0.80),
    )
    fd.nested_loops(
        glow, 'loop-ace-nest', glow_mat, knot,
        _knot_majors(stations, knot_z), _knot_tilts(), detail,
        colors=knot_colors,
        minor=sf.LOOP_MINOR * 0.80,
    )
    fd.field_tip(glow, 'tip-ace', glow_mat, tip, sf.TIP_LEN, detail)

    if detail < 1:
        return

    # ── AXIAL PRECISION COIL (forward & aft rings stepping cleanly on Z) ───
    coil_specs = (
        (-1.45, 0.14, fd.COL_CORE_WHITE_GOLD),
        (-0.92, 0.24, fd.color_scale(fd.COL_CYAN_BRIGHT, 0.74)),
        ( 0.35, 0.34, fd.color_scale(fd.COL_VIOLET_MID, 0.74)),
    )
    n_coil = 3 if detail >= 2 else 2
    for i, (z, tilt_z, col) in enumerate(coil_specs[:n_coil]):
        major = sf.radius_at(stations, z) - 0.18
        if major <= sf.LOOP_MINOR:
            continue
        rot = (math.pi * 0.5, 0.0, tilt_z)
        fd.orbital_loop(
            glow, 'loop-ace-coil-%d' % i, glow_mat,
            sf.spine(stations, z), major, rot, detail,
            minor=sf.LOOP_MINOR * 0.74, color=col,
        )

    # ── LONG CONTROLLED GRAVITATIONAL LENSING WAKE ─────────────────────────
    # Sweeping outer warm-amber & smoky-indigo rings tilted back along +Z.
    wake_arcs = (
        (0.75, 2.08, (0.14,  0.00,  0.10), 1.12, fd.COL_LENS_AMBER),
        (1.08, 2.24, (0.28,  0.06, -0.08), 1.08, fd.COL_LENS_VIOLET),
        (1.38, 1.88, (0.42, -0.08,  0.12), 1.14, fd.COL_LENS_AMBER),
    )
    n_arc = 3 if detail >= 3 else (2 if detail >= 2 else 1)
    for i, (az, major, rot, ecc, col) in enumerate(wake_arcs[:n_arc]):
        if az > wake_z:
            continue
        fd.lensing_arc(
            glow, 'arc-ace-wake-%d' % i, glow_mat,
            sf.spine(stations, az), major, rot, detail,
            ecc=ecc, color=col,
        )

    # ── PINPOINT STAR-NODE FLARES AT KNOT FOCUS ────────────────────────────
    fd.sync_flare(
        glow, 'flare-ace-bow', glow_mat,
        sf.spine(stations, -1.85), 0.24, detail, color=fd.COL_TIP_GOLD,
    )
    if detail >= 3:
        r_k = sf.radius_at(stations, knot_z) * 0.85
        fd.sync_flare(
            glow, 'flare-ace-knot-p', glow_mat,
            (knot[0] + r_k * 0.72, knot[1] + r_k * 0.38, knot_z), 0.19, detail,
            color=fd.COL_STAR_NODE,
        )
        fd.sync_flare(
            glow, 'flare-ace-knot-s', glow_mat,
            (knot[0] - r_k * 0.72, knot[1] - r_k * 0.38, knot_z), 0.19, detail,
            color=fd.COL_STAR_NODE,
        )

    # ── ORDERED HARMONIC HELICES & WAKE RIBBONS (smooth 28-sample curves) ──
    # Single crisp smooth curves (not multi-strand cyan braids) keep the fast
    # knot razor-sharp and luminous without blowing out to a white ball!
    fd.filament_curve(
        glow, 'lace-ace-spine', glow_mat,
        _spine_path(stations, nose + 0.30, wake_z, 10), detail,
        color=lambda t: fd.color_scale(fd.field_gradient(t), 0.55),
        radius=sf.FILAMENT_R * 0.72,
        samples=16 if detail >= 2 else 8,
    )

    n_helix = 4 if detail >= 3 else (3 if detail >= 2 else 2)
    hel_pts = 24 if detail >= 3 else (16 if detail >= 2 else 10)
    hel_samples = 34 if detail >= 3 else (22 if detail >= 2 else 12)
    for i in range(n_helix):
        phase = math.tau * float(i) / float(n_helix)
        # Controlled 1.15-turn harmonic spiral from bow taper through knot to stern.
        fd.filament_curve(
            glow, 'lace-ace-knot-%d' % i, glow_mat,
            _helix_path(stations, -2.80, wake_z, hel_pts, phase, 1.15, 0.06),
            detail,
            color=lambda t: fd.color_scale(fd.field_gradient(t), 0.62),
            radius=sf.FILAMENT_R * 0.82,
            samples=hel_samples,
        )

    n_wake = 3 if detail >= 3 else (2 if detail >= 2 else 1)
    for i in range(n_wake):
        phase = math.tau * float(i) / float(n_wake) + 0.52
        fd.filament_curve(
            glow, 'lace-ace-wake-%d' % i, glow_mat,
            _helix_path(stations, 0.15, wake_z, 14, phase, -0.45, 0.04),
            detail,
            color=lambda t: fd.color_lerp(
                fd.color_scale(fd.COL_CYAN_LACE, 0.85),
                fd.COL_ULTRAVIOLET, t,
            ),
            radius=sf.FILAMENT_R * 0.78,
            samples=22 if detail >= 3 else 12,
        )
