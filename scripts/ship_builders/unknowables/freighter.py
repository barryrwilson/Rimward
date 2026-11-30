"""Unknowables Freighter — ENERGY PROCESSION.

Bible §4.7: a vast chain or nested procession of fields with thousands of
physical cells in ordered streams. Repeated anchor clusters create enormous
scale. A station meets one TERMINAL node; the rest stays outside.

Reference plate (docs/FactionExamples/07-unknowables-ship.png): ephemeral
mathematical lace — silky-smooth nested orbital loops, sweeping translucent
warm-amber and smoky-indigo outer gravitational lensing rings, flowing
undulating envelope waves transitioning from blazing white-gold at the bow
through electric cyan to deep ultraviolet at the stern terminal, and ordered
streams of dark obsidian pearls punctuated by gleaming white-gold anchor motes
and pinpoint star-node flares. ZERO 16-gon kinks, ZERO bicycle-wheel spokes.

Envelope (driver): l = 85.0, b = 46.75, h = 25.5. Authored length ~78–90u
(SHIP_SCALE freighter span band [66.00, 109.20]).

LOD ladder (also bakes lod3 / detail 0; caps 60k / 24k / 8k / 4k tris):
- lod0 (detail 3): three obsidian streams (28 pearls each, 12-seg), repeated
  smooth cages (36–44 segs) + grand anchor clusters, majestic 4-ring terminal
  node, 3 smooth 42-sample envelope helices + 4 bowed meridians, 5 sweeping
  56-seg warm-amber/indigo outer gravitational lensing rings, star flares.
- lod1 (detail 2): three streams (14 pearls, 10-seg), smooth cages, 2 helices,
  2 meridians, 3 outer lensing rings, terminal node.
- lod2 (detail 1): two streams (7 pearls, 8-seg), thinned cages, 2 meridians,
  2 outer lensing rings, terminal node.
- lod3 (detail 0): two streams (5 pearls, 8-seg), terminal node, tip,
  1 meridian, 1 outer lensing ring.
"""
import math

from . import field as fd
from . import nodes as nd
from . import surface as sf


# Inner cages wrap the cell streams. Absolute majors — never scaled by l.
_CAGE_MAJORS = (1.30, 1.95, 2.75)
_ANCHOR_MAJORS = (4.60, 7.20, 10.20)
# Terminal cage is bigger so a station can meet one node. Cells stay CELL_R.
_TERM_MAJORS = (3.80, 5.60, 7.60, 10.00)

_GLOW_LIMIT = 0.47


# ===========================================================================
# STATION LIST
# ===========================================================================

def _field_stations(l, b, h):
    """Traveling-field stations: tip, four repeating swells, TERMINAL, stern."""
    return [
        sf.station(l * -0.448, b * 0.004, h * 0.004, 0.0),  # travel tip
        sf.station(l * -0.420, b * 0.085, h * 0.090, 0.0),
        sf.station(l * -0.380, b * 0.220, h * 0.240, 0.0),
        sf.station(l * -0.320, b * 0.380, h * 0.380, 0.0),
        sf.station(l * -0.250, b * 0.470, h * 0.460, 0.0),  # swell 1
        sf.station(l * -0.180, b * 0.415, h * 0.405, 0.0),
        sf.station(l * -0.080, b * 0.500, h * 0.490, 0.0),  # swell 2
        sf.station(l *  0.020, b * 0.445, h * 0.435, 0.0),
        sf.station(l *  0.120, b * 0.490, h * 0.470, 0.0),  # swell 3
        sf.station(l *  0.220, b * 0.425, h * 0.405, 0.0),
        sf.station(l *  0.320, b * 0.465, h * 0.445, 0.0),  # swell 4
        sf.station(l *  0.390, b * 0.395, h * 0.375, 0.0),
        sf.station(l *  0.445, b * 0.520, h * 0.510, 0.0),  # TERMINAL
        sf.station(l *  0.462, b * 0.260, h * 0.250, 0.0),
        sf.station(l * (_GLOW_LIMIT - 0.001), b * 0.045, h * 0.040, 0.0),
    ]


# ===========================================================================
# PATH & SEATING HELPERS
# ===========================================================================

def _stream_offsets(detail):
    cr = sf.CELL_R
    streams = [
        ('main', 0.0, 0.0),
        ('stbd', 2.40 * cr, 0.55 * cr),
    ]
    if detail >= 2:
        streams.append(('port', -2.50 * cr, -0.45 * cr))
    return streams


def _terminal_z(stations):
    z0 = sf.nose_z(stations)
    z1 = sf.stern_z(stations)
    cut = z0 + 0.72 * (z1 - z0)
    best_z = z1
    best_w = -1.0
    for st in stations:
        if st[0] < cut:
            continue
        if st[1] > best_w:
            best_w = st[1]
            best_z = st[0]
    return best_z


def _stream_cell_n(detail):
    if detail >= 3:
        return 26
    if detail >= 2:
        return 14
    if detail >= 1:
        return 7
    return 5


def _cage_step(detail):
    if detail >= 3:
        return 4
    if detail >= 2:
        return 4
    if detail >= 1:
        return 4
    return 5


def _helix_path(stations, z0, z1, n, turns, phase, radial):
    pts = []
    for i in range(n):
        t = float(i) / float(max(n - 1, 1))
        z = z0 + (z1 - z0) * t
        hw, hh, yo = sf.interpolate(stations, z)
        ang = phase + turns * math.tau * t
        pts.append((
            radial * hw * math.cos(ang),
            yo + radial * hh * math.sin(ang),
            z,
        ))
    return pts


def _meridian_path(stations, z0, z1, n, ang, radial):
    pts = []
    ca, sa = math.cos(ang), math.sin(ang)
    for i in range(n):
        t = float(i) / float(max(n - 1, 1))
        z = z0 + (z1 - z0) * t
        hw, hh, yo = sf.interpolate(stations, z)
        pts.append((radial * hw * ca, yo + radial * hh * sa, z))
    return pts


def _cage_tilts(k):
    a = 0.20 * math.sin(float(k) * 1.7)
    b = 0.24 * math.cos(float(k) * 1.3)
    return (
        sf.TORUS_FACE_Z,
        (math.pi * 0.5, a, 0.55 + b),
        (0.42 + a, 0.15, 0.35 + b),
    )


def _arc_tilt(k):
    """Gracefully swept diagonal gravitational-lensing tilts along the procession.

    Keep pitch within ~25 deg of face-Z so outer arcs stay billowing wide
    without inflating spanZ past the B/L >= 0.45 relief floor.
    """
    a = 0.24 * math.sin(float(k) * 1.1)
    c = 0.22 * math.cos(float(k) * 1.3)
    if k % 3 == 0:
        return (math.pi * 0.5 - 0.34, 0.20, 0.24 + c)
    if k % 3 == 1:
        return (math.pi * 0.5 + 0.32, -0.18 + a, 0.30 + c)
    return (math.pi * 0.5 - 0.22 + a, 0.24, -0.26 + c)


def _pierce_mote(parts, name, hull_mat, cell_loc, direction, detail, *, segs=None):
    """Gleaming white-gold sync mote perched cleanly on a cell."""
    dx, dy, dz = direction
    n = math.sqrt(dx * dx + dy * dy + dz * dz)
    if n < 1e-9:
        return
    reach = sf.CELL_R + sf.MOTE_R * 0.55
    loc = (
        cell_loc[0] + reach * dx / n,
        cell_loc[1] + reach * dy / n,
        cell_loc[2] + reach * dz / n,
    )
    nd.sync_mote(parts, name, hull_mat, loc, detail, segs=segs)


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Unknowables energy-procession freighter."""
    d = min(max(int(detail), 0), 3)
    stations = _field_stations(l, b, h)
    z_nose = sf.nose_z(stations)
    z_stern = sf.stern_z(stations)
    z_cell0 = z_nose + sf.TIP_LEN * 1.6 + 0.40
    z_term = _terminal_z(stations)
    z_cell1 = z_term

    cell_segs = {3: 12, 2: 10, 1: 8, 0: 8}[d]
    mote_segs = {3: 10, 2: 8, 1: 8, 0: 8}[d]

    streams = _stream_offsets(d)
    n_cells = _stream_cell_n(d)
    step = _cage_step(d)
    kept = [
        z_cell0 + (z_cell1 - z_cell0) * float(i) / float(n_cells - 1)
        for i in range(n_cells)
    ]
    cage_zs = [kept[i] for i in range(len(kept)) if i % step == 0]
    if not cage_zs or cage_zs[-1] != kept[-1]:
        cage_zs.append(kept[-1])

    # -- PHYSICAL MASSES: ordered obsidian cell streams + dark axial threads
    for tag, sx, sy in streams:
        for i, z in enumerate(kept):
            nd.energy_cell(
                parts, 'cell-%s-%d' % (tag, i), hull_mat, (sx, sy, z),
                d, segs=cell_segs,
            )
        # Single continuous dark axial thread per stream (clean & low-poly!).
        nd.cell_thread(
            parts, 'cell-%s-axis' % tag, hull_mat,
            (sx, sy, kept[0]), (sx, sy, kept[-1]),
            radius=0.065, detail=d,
        )

    # -- TERMINAL NODE: majestic 4-ring smooth meeting sanctuary (all LODs) -
    term_loc = sf.spine(stations, z_term)
    term_tilts = (
        sf.TORUS_FACE_Z,
        (math.pi * 0.5, 0.14, 0.48),
        (0.40, 0.18, 0.30),
        (0.62, -0.12, 0.24),
    )
    term_cols = (
        fd.COL_TIP_GOLD,
        fd.COL_CORE_WHITE_GOLD,
        fd.COL_CYAN_BRIGHT,
        fd.COL_VIOLET_MID,
    )
    term_keep = 2 if d < 1 else (3 if d < 2 else 4)
    term_segs = {3: 48, 2: 30, 1: 18, 0: 14}[d]
    for i in range(term_keep):
        fd.orbital_loop(
            glow, 'loop-term-%d' % i, glow_mat, term_loc,
            _TERM_MAJORS[i], term_tilts[i], d,
            minor=sf.LOOP_MINOR * 2.20,
            color=term_cols[i],
            major_segs=term_segs,
        )
    if d >= 2:
        fd.orbital_loop(
            glow, 'lace-term-halo', glow_mat, term_loc,
            6.20, (0.28, -0.35, 0.20), d,
            minor=sf.LOOP_MINOR * 1.35, ecc=1.14,
            color=fd.COL_LENS_AMBER, major_segs=term_segs,
        )
        fd.sync_flare(
            glow, 'flare-term', glow_mat, term_loc, 1.85, d,
            color=fd.COL_TIP_GOLD,
        )

    # Gleaming white-gold mote crown at the terminal meeting node.
    _TERM_DIRS = (
        (1.0, 0.0, 0.0), (-1.0, 0.0, 0.0),
        (0.0, 1.0, 0.0), (0.0, -1.0, 0.0),
        (0.70, 0.70, 0.0), (-0.70, 0.55, 0.0),
        (0.60, -0.65, 0.15), (-0.55, -0.60, -0.10),
    )
    mote_dirs = _TERM_DIRS if d >= 3 else (_TERM_DIRS[:4] if d >= 2 else _TERM_DIRS[:2])
    for si, (_tag, sx, sy) in enumerate(streams):
        cell_loc = (sx, sy, z_term)
        for mi, direction in enumerate(mote_dirs):
            _pierce_mote(
                parts, 'mote-term-%d-%d' % (si, mi),
                hull_mat, cell_loc, direction, d, segs=mote_segs,
            )

    # -- BLAZING WHITE-GOLD TRAVEL TIP (−Z), all LODs -----------------------
    tip = sf.tip_point(stations)
    fd.field_tip(
        glow, 'tip-travel', glow_mat, tip,
        sf.TIP_LEN * 3.10, d, base_r=1.75,
    )
    if d >= 2:
        fd.sync_flare(
            glow, 'flare-bow', glow_mat,
            (tip[0], tip[1], tip[2] + sf.TIP_LEN * 1.8), 1.65, d,
            color=fd.COL_TIP_GOLD,
        )

    # -- REPEATED SMOOTH NESTED CAGES & GRAND ANCHOR CLUSTERS ---------------
    if d >= 1:
        cage_segs = {3: 32, 2: 22, 1: 14, 0: 12}[d]
        anchor_segs = {3: 44, 2: 28, 1: 16, 0: 12}[d]
        total_span = max(z_term - z_cell0, 1e-6)
        for ci, cz in enumerate(cage_zs):
            if abs(cz - z_term) < 0.35:
                continue
            loc = sf.spine(stations, cz)
            t_pos = (cz - z_cell0) / total_span
            c_mid = fd.field_gradient(t_pos)
            fd.nested_loops(
                glow, 'loop-cage-%d' % ci, glow_mat, loc,
                _CAGE_MAJORS, _cage_tilts(ci), d,
                colors=(fd.COL_CORE_WHITE_GOLD, c_mid, fd.COL_VIOLET_MID),
                minor=sf.LOOP_MINOR * 1.65,
                major_segs=cage_segs,
            )
            if d >= 2 and ci % 2 == 0:
                fd.nested_loops(
                    glow, 'loop-anchor-%d' % ci, glow_mat, loc,
                    _ANCHOR_MAJORS if d >= 3 else _ANCHOR_MAJORS[:2],
                    _cage_tilts(ci + 4), d,
                    colors=(c_mid, fd.COL_CYAN_LACE, fd.COL_ULTRAVIOLET),
                    minor=sf.LOOP_MINOR * 2.00,
                    major_segs=anchor_segs,
                )
                fd.sync_flare(
                    glow, 'flare-anchor-%d' % ci, glow_mat,
                    loc, 1.35, d, color=fd.COL_STAR_NODE,
                )
            if d >= 2:
                _pierce_mote(
                    parts, 'mote-cage-%d-d' % ci, hull_mat,
                    (0.0, 0.0, cz), (0.0, 1.0, 0.0), d, segs=mote_segs,
                )
                _pierce_mote(
                    parts, 'mote-cage-%d-v' % ci, hull_mat,
                    (0.0, 0.0, cz), (0.0, -1.0, 0.0), d, segs=mote_segs,
                )

    # -- FLOWING ENVELOPE HELICES & MERIDIANS (smooth continuous waves) -----
    ctrl_n = {3: 24, 2: 16, 1: 10, 0: 8}[d]
    curve_samples = {3: 44, 2: 26, 1: 14, 0: 10}[d]
    helix_count = {3: 3, 2: 2, 1: 0, 0: 0}[d]
    for hi in range(helix_count):
        phase = math.tau * float(hi) / float(helix_count)
        radial = 0.64 + 0.07 * float(hi % 3)
        fd.filament_curve(
            glow, 'lace-helix-%d' % hi, glow_mat,
            _helix_path(stations, z_nose + 1.8, z_stern, ctrl_n, 2.2, phase, radial),
            d,
            color=fd.lace_gradient,
            radius=sf.FILAMENT_R * 3.40,
            samples=curve_samples,
        )
    # Inner luminous veil cradling the obsidian cell streams (lod0 only).
    if d >= 3:
        for vi in range(2):
            phase = math.pi * float(vi) + 0.45
            fd.filament_curve(
                glow, 'lace-inner-veil-%d' % vi, glow_mat,
                _helix_path(stations, z_nose + 1.2, z_term, 20, 3.2, phase, 0.20),
                d,
                color=lambda t: fd.color_scale(fd.field_gradient(t), 0.72),
                radius=sf.FILAMENT_R * 2.40,
                samples=38,
            )

    mer_count = {3: 4, 2: 2, 1: 2, 0: 1}[d]
    mer_radial = 0.90
    for mi in range(mer_count):
        ang = math.tau * float(mi) / float(mer_count) + 0.22
        fd.filament_curve(
            glow, 'lace-meridian-%d' % mi, glow_mat,
            _meridian_path(stations, z_nose, z_stern, ctrl_n, ang, mer_radial),
            d,
            color=fd.field_gradient,
            radius=sf.FILAMENT_R * 3.80,
            samples=curve_samples,
        )

    # -- FIVE MAJESTIC OUTER GRAVITATIONAL LENSING RINGS (56 segs, no spokes)
    # Inset slightly from tip and terminal so tilted outer rings sweep gracefully
    # around the swells without sticking past the bow tip or stern meeting node.
    arc_keep = {3: 5, 2: 3, 1: 2, 0: 1}[d]
    span = z_term - z_cell0
    z_a0 = z_cell0 + span * 0.12
    z_a1 = z_term - span * 0.10
    if arc_keep <= 1:
        arc_zs = [0.5 * (z_a0 + z_a1)]
    else:
        arc_zs = [
            z_a0 + (z_a1 - z_a0) * float(i) / float(arc_keep - 1)
            for i in range(arc_keep)
        ]
    arc_segs = {3: 56, 2: 32, 1: 18, 0: 14}[d]
    for ai, az in enumerate(arc_zs):
        hw, _hh, yo = sf.interpolate(stations, az)
        major = hw * 1.05
        if major <= sf.ARC_MINOR:
            continue
        loc = (0.0, yo, az)
        col = fd.COL_LENS_AMBER if ai % 2 == 0 else fd.COL_LENS_VIOLET
        fd.lensing_arc(
            glow, 'arc-lens-%d' % ai, glow_mat, loc, major, _arc_tilt(ai), d,
            minor=sf.ARC_MINOR * 3.20, ecc=1.08, color=col, major_segs=arc_segs,
        )
