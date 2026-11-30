"""Unknowables Frigate — CHORUS FIELD.

Bible §4.7: "Several synchronized knots moving as one stable architecture,
with a clear central cadence and satellite exchange nodes. Smaller than the
cell caravan below." Plate 07-unknowables-ship.png is luminous mathematical
lace: sweeping curved envelope filaments, razor-smooth nested magnetic loops,
outer warm-amber / smoky-indigo gravitational lensing rings, blazing white-gold
travel tip, and dark glossy obsidian pearls framed by gleaming white-gold
cadence motes.

Body plan
---------
- ONE GRAND CENTRAL KNOT (packed obsidian CELL_R planes + gleaming white-gold
  cadence mote rings + three smooth nested loops stepping from white-gold core
  to violet + two axial bow/stern resonance rings).
- FIVE SYNCHRONIZED SATELLITE EXCHANGE KNOTS arranged on a harmonic elliptical
  chorus ring (obsidian clusters + white-gold motes + star flares + two smooth
  nested magnetic loops per satellite, ZERO bicycle-wheel spokes).
- SWEEPING CURVED CHORUS ARCHITECTURE: graceful Catmull-Rom bowed spoke arches
  connecting core to every satellite, a continuous closed undulating chorus
  ring linking all five satellites, and 8 smooth bowed envelope meridians
  replacing the baseline's 5-point diamond kite!
- TWO GRAND OUTER GRAVITATIONAL LENSING HALOS (60 segments, warm amber-gold
  and smoky indigo) framing the chorus field.

Vertex discipline: obsidian cells use 12 segments at lod0 (10 at lod1, 8 at
lod2) so total vertex count drops from the 76k baseline to ~36k–46k while
every single curve and loop becomes razor-smooth.

Envelope (driver): l = 32.0, b = 12.48, h = 8.32. Target ~31.6–32.0u.
"""
import math

from . import field as fd
from . import nodes as nd
from . import surface as sf


# ===========================================================================
# STATION LIST — sweeping organic traveling field volume
# ===========================================================================

def _chorus_stations(l, b, h):
    """Field envelope. Nose at -Z (travel tip); stern just shy of +l*0.47."""
    z0 = l * -0.530
    z1 = l * 0.455
    length = z1 - z0
    hw = max(b * 0.62, length * 0.248)
    hh = max(h * 0.50, hw * 0.62)
    return [
        sf.station(z0,                 hw * 0.02, hh * 0.02, 0.0),
        sf.station(z0 + length * 0.10, hw * 0.24, hh * 0.22, 0.0),
        sf.station(z0 + length * 0.26, hw * 0.70, hh * 0.66, 0.0),
        sf.station(z0 + length * 0.46, hw,        hh,        0.0),
        sf.station(z0 + length * 0.62, hw * 0.94, hh * 0.90, 0.0),
        sf.station(z0 + length * 0.80, hw * 0.52, hh * 0.48, 0.0),
        sf.station(z1,                 hw * 0.06, hh * 0.05, 0.0),
    ]


# ===========================================================================
# COUNTS
# ===========================================================================

def _core_planes(detail):
    if detail >= 3:
        return 4
    if detail >= 2:
        return 3
    return 2


def _sat_count(detail):
    if detail >= 3:
        return 5
    if detail >= 2:
        return 4
    return 3


def _cadence_n(detail):
    if detail >= 3:
        return 8
    if detail >= 2:
        return 6
    return 4


def _meridian_n(detail):
    if detail >= 3:
        return 8
    if detail >= 2:
        return 6
    return 4


# ===========================================================================
# KNOT SEATS & SMOOTH PATHS
# ===========================================================================

def _core_loc(stations):
    z0 = sf.nose_z(stations)
    z1 = sf.stern_z(stations)
    return sf.spine(stations, z0 + (z1 - z0) * 0.48)


def _sat_locs(stations, core, n):
    hw, hh, yo = sf.interpolate(stations, core[2])
    locs = []
    for i in range(n):
        ang = (math.tau * float(i) / float(n)) + (math.pi / 10.0)
        # Subtle alternating axial cadence offset so the chorus reads 3D!
        dz = 0.65 * math.sin(2.0 * ang)
        locs.append((
            hw * 0.60 * math.cos(ang),
            yo + hh * 0.60 * math.sin(ang),
            core[2] + dz,
        ))
    return locs


def _hex_plane(parts, name, hull_mat, loc, detail, *, segs=None):
    """Centre obsidian CELL_R pearl plus six neighbours at cell_link_pitch."""
    pitch = sf.cell_link_pitch()
    cx, cy, cz = loc
    nd.energy_cell(parts, name + '-c', hull_mat, loc, detail, segs=segs)
    for i in range(6):
        ang = math.pi / 3.0 * i
        p = (cx + pitch * math.cos(ang), cy + pitch * math.sin(ang), cz)
        nd.energy_cell(parts, '%s-%d' % (name, i), hull_mat, p, detail, segs=segs)


def _mote_ring(parts, name, hull_mat, loc, count, detail, *, ring_r=None, segs=None):
    """Gleaming white-gold cadence mote ring perched visibly around a knot."""
    radius = (sf.cell_link_pitch() + sf.CELL_R + sf.MOTE_R * 0.40) if ring_r is None else ring_r
    cx, cy, cz = loc
    for i in range(count):
        ang = math.tau * float(i) / float(count)
        p = (
            cx + radius * math.cos(ang),
            cy + radius * math.sin(ang),
            cz,
        )
        nd.sync_mote(parts, '%s-%d' % (name, i), hull_mat, p, detail, segs=segs)


def _mid(a, b, dx=0.0, dy=0.0, dz=0.0):
    return (
        0.5 * (a[0] + b[0]) + dx,
        0.5 * (a[1] + b[1]) + dy,
        0.5 * (a[2] + b[2]) + dz,
    )


def _spoke_paths(core, sat, i):
    """Two gracefully bowed harmonic arches from core to one satellite."""
    sign = 1.0 if (i % 2) == 0 else -1.0
    bow = _mid(core, sat, dy=0.35 * sign, dz=0.95)
    alt = _mid(core, sat, dy=-0.30 * sign, dz=-0.85)
    return (
        (core, bow, sat),
        (core, alt, sat),
    )


def _meridian_path(stations, angle, n, radial=0.92, twist=0.0):
    """Smooth sweeping envelope meridian from nose tip to stern wake."""
    z0 = sf.nose_z(stations)
    z1 = sf.stern_z(stations)
    pts = []
    for i in range(n):
        t = float(i) / float(max(n - 1, 1))
        z = z0 + (z1 - z0) * t
        hw, hh, yo = sf.interpolate(stations, z)
        ang = angle + twist * math.tau * t
        pts.append((
            hw * radial * math.cos(ang),
            yo + hh * radial * math.sin(ang),
            z,
        ))
    return pts


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Unknowables chorus field (frigate class)."""
    d = min(max(int(detail), 0), 3)
    stations = _chorus_stations(l, b, h)
    core = _core_loc(stations)
    tip = sf.tip_point(stations)
    stern = sf.spine(stations, sf.stern_z(stations))
    hw_core, _hh_core, _yo_core = sf.interpolate(stations, core[2])
    pitch = sf.cell_link_pitch()
    n_planes = _core_planes(d)
    n_sat = _sat_count(d)
    sats = _sat_locs(stations, core, n_sat)

    cell_segs = {3: 12, 2: 10, 1: 8, 0: 8}[d]
    mote_segs = {3: 10, 2: 8, 1: 8, 0: 8}[d]

    # -- Central knot: packed obsidian CELL_R planes along the core ---------
    plane_span = 0.5 * (n_planes - 1)
    for p in range(n_planes):
        z = core[2] + (p - plane_span) * pitch
        loc = (core[0], core[1], z)
        _hex_plane(parts, 'cell-core-p%d' % p, hull_mat, loc, d, segs=cell_segs)

    # -- Exchange cells stepping from the core hex toward each satellite ----
    for i, sat in enumerate(sats):
        dx = sat[0] - core[0]
        dy = sat[1] - core[1]
        dist = math.sqrt(dx * dx + dy * dy)
        if dist < 1e-6:
            continue
        loc = (
            core[0] + (pitch * 2.2) * dx / dist,
            core[1] + (pitch * 2.2) * dy / dist,
            0.5 * (core[2] + sat[2]),
        )
        nd.energy_cell(parts, 'cell-xchg-%d' % i, hull_mat, loc, d, segs=cell_segs)

    # -- Satellite knots: obsidian hex at lod0, tight procession at lower ---
    for i, sat in enumerate(sats):
        tag = 'cell-sat-%d' % i
        if d >= 3:
            _hex_plane(parts, tag, hull_mat, sat, d, segs=cell_segs)
        else:
            nd.cell_procession(
                parts, tag, hull_mat,
                sat[2] - pitch * (1.0 if d < 2 else 1.5),
                sat[2] + pitch * (1.0 if d < 2 else 1.5),
                sat[0], sat[1], d, segs=cell_segs,
            )

    # -- Central cadence + satellite gleaming white-gold mote rings ---------
    if d < 2:
        nd.sync_mote(parts, 'mote-core', hull_mat,
                     (core[0], core[1] + sf.CELL_R * 2.2, core[2]), d, segs=mote_segs)
        if sats:
            nd.sync_mote(parts, 'mote-sat-0', hull_mat,
                         (sats[0][0], sats[0][1] + sf.CELL_R * 1.5, sats[0][2]),
                         d, segs=mote_segs)
    else:
        n_mote = _cadence_n(d)
        for p in range(n_planes):
            if d == 2 and p % 2 == 1:
                continue
            z = core[2] + (p - plane_span) * pitch
            _mote_ring(
                parts, 'mote-cadence-p%d' % p, hull_mat,
                (core[0], core[1], z), n_mote, d, segs=mote_segs,
            )
        for i, sat in enumerate(sats):
            _mote_ring(
                parts, 'mote-sat-%d' % i, hull_mat, sat,
                6 if d >= 3 else 4, d,
                ring_r=sf.cell_link_pitch() + sf.CELL_R * 0.90,
                segs=mote_segs,
            )

    # -- Central + satellite razor-smooth nested loops (zero spokes) --------
    r_mid = sf.radius_at(stations, core[2])
    fd.nested_loops(
        glow, 'loop-core', glow_mat, core,
        (r_mid * 0.28, r_mid * 0.44, r_mid * 0.62),
        (
            sf.TORUS_FACE_Z,
            (math.pi * 0.5, 0.0, 0.55),
            (0.40, 0.15, 0.35),
        ),
        d,
        colors=(fd.COL_TIP_GOLD, fd.COL_CYAN_BRIGHT, fd.COL_VIOLET_MID),
        minor=sf.LOOP_MINOR * 1.45,
    )
    sat_majors = (sf.CELL_R * 3.0, sf.CELL_R * 4.4)
    sat_tilts = (
        sf.TORUS_FACE_Z,
        (math.pi * 0.5, 0.24, 0.42),
    )
    for i, sat in enumerate(sats):
        fd.nested_loops(
            glow, 'loop-sat-%d' % i, glow_mat, sat,
            sat_majors, sat_tilts, d,
            colors=(fd.COL_CORE_WHITE_GOLD, fd.COL_CYAN_BRIGHT),
            minor=sf.LOOP_MINOR * 1.15,
            major_segs={3: 36, 2: 24, 1: 16, 0: 12}[d],
        )
        fd.sync_flare(
            glow, 'flare-sat-%d' % i, glow_mat, sat, 0.55, d,
            color=fd.COL_STAR_NODE,
        )

    # -- Blazing white-gold travel tip (scaled cleanly for frigate bow) -----
    fd.field_tip(
        glow, 'tip-chorus', glow_mat, tip,
        sf.TIP_LEN * 1.65, d, base_r=0.75,
    )
    fd.sync_flare(
        glow, 'flare-core', glow_mat, core, 0.85, d, color=fd.COL_TIP_GOLD,
    )

    # -- Grand sweeping outer gravitational lensing halos (60 segs) ---------
    fd.lensing_arc(
        glow, 'arc-chorus-0', glow_mat, core, hw_core * 1.00,
        (0.55, 0.0, 0.20), d,
        minor=sf.ARC_MINOR * 1.65, ecc=1.12, color=fd.COL_LENS_AMBER,
    )
    fd.lensing_arc(
        glow, 'arc-chorus-1', glow_mat, core, hw_core * 1.04,
        (0.35, 0.25, -0.18), d,
        minor=sf.ARC_MINOR * 1.55, ecc=1.10, color=fd.COL_LENS_VIOLET,
    )

    # -- Harmonic core-to-satellite arches & continuous closed chorus ring --
    for i, sat in enumerate(sats):
        paths = _spoke_paths(core, sat, i)
        keep_paths = paths if d >= 2 else paths[:1]
        for s, path in enumerate(keep_paths):
            fd.filament_curve(
                glow, 'lace-spoke-%d-%d' % (i, s), glow_mat, path, d,
                color=lambda t, s_i=s: fd.color_lerp(
                    fd.COL_CORE_WHITE_GOLD if s_i == 0 else fd.COL_CYAN_BRIGHT,
                    fd.COL_CYAN_LACE if s_i == 0 else fd.COL_VIOLET_MID, t,
                ),
                radius=sf.FILAMENT_R * 1.25,
                samples=14 if d >= 3 else 8,
            )

    # Continuous closed smooth undulating chorus ring linking all satellites!
    ring_pts = []
    for i in range(n_sat):
        a = sats[i]
        b = sats[(i + 1) % n_sat]
        ring_pts.append(a)
        ring_pts.append(_mid(a, b, dz=0.45 if i % 2 == 0 else -0.45))
    fd.filament_curve(
        glow, 'lace-chorus-ring', glow_mat, ring_pts, d,
        color=lambda t: fd.color_lerp(
            fd.COL_CYAN_BRIGHT, fd.COL_VIOLET_MID,
            0.5 + 0.5 * math.sin(math.tau * 2.0 * t),
        ),
        radius=sf.FILAMENT_R * 1.40,
        samples=48 if d >= 3 else (28 if d >= 2 else 16),
        closed=True,
    )

    # Axial resonance stream: white-gold tip -> central knot -> UV stern wake.
    fd.filament_curve(
        glow, 'lace-axial', glow_mat,
        (tip, _mid(tip, core, dy=0.25), core, _mid(core, stern, dy=-0.25), stern),
        d,
        color=fd.field_gradient,
        radius=sf.FILAMENT_R * 1.35,
        samples=24 if d >= 3 else (14 if d >= 2 else 8),
    )

    # -- Sweeping curved envelope meridians (replaces 5-point kite!) --------
    n_mer = _meridian_n(d)
    mer_pts = 16 if d >= 3 else (12 if d >= 2 else 8)
    mer_samples = 30 if d >= 3 else (20 if d >= 2 else 12)
    for i in range(n_mer):
        ang = math.tau * float(i) / float(n_mer)
        # Subtle helical sweep on alternate meridians for rich layered lace!
        tw = 0.22 if (i % 2 == 1 and d >= 2) else 0.0
        rad = 0.94 if i % 2 == 0 else 0.80
        fd.filament_curve(
            glow, 'lace-meridian-%d' % i, glow_mat,
            _meridian_path(stations, ang, mer_pts, radial=rad, twist=tw), d,
            color=fd.field_gradient if i % 2 == 0 else fd.lace_gradient,
            radius=sf.FILAMENT_R * (1.45 if i % 2 == 0 else 1.10),
            samples=mer_samples,
        )

    if d < 2:
        return

    # -- Axial bow & stern resonance rings + sweeping aft wake spirals ------
    z0 = sf.nose_z(stations)
    z1 = sf.stern_z(stations)
    length = z1 - z0
    for tag, tf, rf, tilt, col in (
        ('fore', 0.26, 0.56, (math.pi * 0.5,  0.12, 0.20), fd.COL_CORE_WHITE_GOLD),
        ('aft',  0.72, 0.62, (math.pi * 0.5, -0.14, 0.18), fd.COL_VIOLET_MID),
    ):
        z = z0 + length * tf
        loc = sf.spine(stations, z)
        major = sf.radius_at(stations, z) * rf
        fd.orbital_loop(
            glow, 'loop-field-%s' % tag, glow_mat, loc, major, tilt, d,
            minor=sf.LOOP_MINOR * 1.25, color=col,
        )
    if d >= 3:
        # Two graceful counter-wound ultraviolet-cyan wake spirals bridging the
        # chorus ring into the stern wake so the full 32u length flows richly.
        for wi, (phase, turns) in enumerate(((0.30, 0.72), (0.30 + math.pi, -0.72))):
            pts = []
            for k in range(14):
                u = float(k) / 13.0
                z = core[2] + (z1 - core[2]) * u
                hw, hh, yo = sf.interpolate(stations, z)
                ang = phase + turns * math.tau * u
                pts.append((
                    hw * 0.78 * math.cos(ang),
                    yo + hh * 0.78 * math.sin(ang),
                    z,
                ))
            fd.filament_curve(
                glow, 'lace-wake-spiral-%d' % wi, glow_mat, pts, d,
                color=lambda t: fd.color_lerp(fd.COL_CYAN_LACE, fd.COL_ULTRAVIOLET, t),
                radius=sf.FILAMENT_R * 1.20,
                samples=26,
            )
