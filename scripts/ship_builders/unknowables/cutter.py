"""Unknowables Cutter — EXCHANGE LATTICE.

Bible §4.7: "A bifurcated field that can extend a stable transfer pocket
toward another vessel. Keep the carried cells visibly moving between
fixed nodes." Plate (docs/FactionExamples/07-unknowables-ship.png):
ephemeral mathematical lace, not haze and not a hull.

Body plan: TWO lobes joined by graceful luminous arches, never a plated body.
  * PORT traveling lobe — long dark obsidian CELL_R procession on a fixed
    x-rail, three smooth nested cyan-violet loops, sweeping meridians.
  * STARBOARD transfer pocket — forward-offset warm white-gold / ice-cyan
    nested-loop cage with its own obsidian procession framed by crisp
    white-gold sync-mote anchor posts.
  * EXCHANGE RUNGS — carried obsidian cells stepping visibly across two
    fixed-node rungs between port and pocket, accompanied by luminous arched
    transfer conduits and star-node glints at the transfer gates.
  * OUTER LENSING ARCS — sweeping warm-amber & smoky-indigo gravitational
    lensing rings framing the entire bifurcated lattice (ZERO wheel spokes).

Vertex discipline: obsidian cells use 14 segments at lod0 (10 at lod1, 8 at
lod2) so all ~50 physical pearls stay glossy-smooth while cutting total vertex
count by ~45% from the 57k baseline.

Envelope (driver): l = 11.0, b = 5.28, h = 3.30. Target ~10.7–11.0u.
"""
import math

from . import field as fd
from . import nodes as nd
from . import surface as sf


# ===========================================================================
# STATION LIST
# ===========================================================================

def _cutter_stations(l, b, h):
    """Bifurcated traveling-field stations. Nose is −Z, stern is +Z."""
    return [
        sf.station(l * -0.518, b * 0.008, h * 0.012, 0.0),  # tip -5.698
        sf.station(l * -0.445, b * 0.058, h * 0.074, 0.0),
        sf.station(l * -0.336, b * 0.215, h * 0.248, 0.0),
        sf.station(l * -0.200, b * 0.415, h * 0.370, 0.0),  # fork / pocket
        sf.station(l * -0.045, b * 0.500, h * 0.458, 0.0),  # max beam
        sf.station(l *  0.127, b * 0.455, h * 0.396, 0.0),
        sf.station(l *  0.282, b * 0.280, h * 0.258, 0.0),
        sf.station(l *  0.382, b * 0.125, h * 0.136, 0.0),
        sf.station(l *  0.455, b * 0.018, h * 0.022, 0.0),  # wake +5.005
    ]


# ===========================================================================
# POINT HELPERS — envelope queries, no l/b/h fractions
# ===========================================================================

def _lerp(a, b, t):
    return (
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
    )


def _lobe_xs(stations):
    """Fixed port-rail and pocket-rail x from the max-beam station."""
    z_lo = sf.nose_z(stations)
    z_hi = sf.stern_z(stations)
    z_mid = z_lo + (z_hi - z_lo) * 0.46
    hw, _hh, _yo = sf.interpolate(stations, z_mid)
    return (-hw * 0.46, hw * 0.52, z_mid)


def _meridian(stations, x_frac, y_frac, n, z0=None, z1=None):
    if z0 is None:
        z0 = sf.nose_z(stations)
    if z1 is None:
        z1 = sf.stern_z(stations)
    pts = []
    count = max(n, 2)
    for i in range(count):
        t = i / float(count - 1)
        z = z0 + (z1 - z0) * t
        hw, hh, yo = sf.interpolate(stations, z)
        pts.append((hw * x_frac, yo + hh * y_frac, z))
    return pts


def _helix(stations, x_frac, y_amp, turns, phase, n, z0=None, z1=None):
    if z0 is None:
        z0 = sf.nose_z(stations)
    if z1 is None:
        z1 = sf.stern_z(stations)
    pts = []
    count = max(n, 2)
    for i in range(count):
        t = i / float(count - 1)
        z = z0 + (z1 - z0) * t
        hw, hh, yo = sf.interpolate(stations, z)
        ang = phase + turns * math.tau * t
        pts.append((
            hw * x_frac * (0.74 + 0.26 * math.cos(ang)),
            yo + hh * y_amp * math.sin(ang),
            z,
        ))
    return pts


def _bridge_pts(x0, x1, y, z, arch, n):
    pts = []
    count = max(n, 2)
    for i in range(count):
        t = i / float(count - 1)
        pts.append((
            x0 + (x1 - x0) * t,
            y + arch * math.sin(t * math.pi),
            z,
        ))
    return pts


def _cell_row(parts, name, hull_mat, p0, p1, detail, *, skip_ends=False, segs=None):
    """CELL_R obsidian spheres from p0 to p1 at cell_link_pitch."""
    dx = p1[0] - p0[0]
    dy = p1[1] - p0[1]
    dz = p1[2] - p0[2]
    dist = math.sqrt(dx * dx + dy * dy + dz * dz)
    pitch = sf.cell_link_pitch()
    if dist < 1e-6:
        return
    steps = max(1, int(math.ceil(dist / pitch)))
    lo = 1 if skip_ends else 0
    hi = steps if skip_ends else (steps + 1)
    for i in range(lo, hi):
        t = i / float(steps)
        nd.energy_cell(
            parts, '%s-%d' % (name, i), hull_mat,
            (p0[0] + dx * t, p0[1] + dy * t, p0[2] + dz * t),
            detail, segs=segs,
        )


def _mote_pair(parts, name, hull_mat, loc, detail, *, segs=None):
    """Dorsal and ventral crisp white-gold sync motes perched on the cell."""
    x, y, z = loc
    off = sf.CELL_R + sf.MOTE_R * 0.45
    nd.sync_mote(parts, name + '-d', hull_mat, (x, y + off, z), detail, segs=segs)
    nd.sync_mote(parts, name + '-v', hull_mat, (x, y - off, z), detail, segs=segs)


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Unknowables exchange lattice (cutter class)."""
    stations = _cutter_stations(l, b, h)
    z_nose = sf.nose_z(stations)
    z_stern = sf.stern_z(stations)
    span = z_stern - z_nose
    port_x, pocket_x, z_mid = _lobe_xs(stations)
    hw_mid, hh_mid, yo_mid = sf.interpolate(stations, z_mid)
    pocket_y = yo_mid + hh_mid * 0.04
    pocket_z = z_nose + span * 0.42

    # Disciplined sphere segments keep ~50 obsidian pearls glossy & fast.
    cell_segs = {3: 14, 2: 10, 1: 8, 0: 8}[min(max(int(detail), 0), 3)]
    mote_segs = {3: 10, 2: 8, 1: 8, 0: 8}[min(max(int(detail), 0), 3)]

    if detail >= 3:
        port_z0 = z_nose + span * 0.220
        port_z1 = z_stern - span * 0.080
        pocket_z0 = z_nose + span * 0.255
        pocket_z1 = z_nose + span * 0.650
    elif detail >= 2:
        port_z0 = z_nose + span * 0.245
        port_z1 = z_stern - span * 0.120
        pocket_z0 = z_nose + span * 0.280
        pocket_z1 = z_nose + span * 0.610
    else:
        port_z0 = z_nose + span * 0.330
        port_z1 = z_stern - span * 0.230
        pocket_z0 = z_nose + span * 0.350
        pocket_z1 = z_nose + span * 0.530

    # -- CELLS: port traveling rail + starboard transfer pocket -------------
    nd.cell_procession(
        parts, 'cell-cutter-port', hull_mat,
        port_z0, port_z1, port_x, 0.0, detail, segs=cell_segs,
    )
    nd.cell_procession(
        parts, 'cell-cutter-pocket', hull_mat,
        pocket_z0, pocket_z1, pocket_x, pocket_y, detail, segs=cell_segs,
    )

    # -- CELLS: exchange rungs (carried traffic moving between fixed nodes) -
    port_zs = nd.procession_zs(port_z0, port_z1)
    fork_z = port_zs[0]
    xchg_z = port_zs[len(port_zs) // 2]
    _cell_row(
        parts, 'cell-cutter-rung-fork', hull_mat,
        (port_x, 0.0, fork_z), (pocket_x, pocket_y, fork_z),
        detail, skip_ends=True, segs=cell_segs,
    )
    if detail >= 2:
        _cell_row(
            parts, 'cell-cutter-rung-mid', hull_mat,
            (port_x, 0.0, xchg_z), (pocket_x, pocket_y, xchg_z),
            detail, skip_ends=True, segs=cell_segs,
        )

    # -- CELLS: forward bow spine into the white-gold tip -------------------
    nose_z0 = z_nose + sf.CELL_R + 0.14
    nose_z1 = port_z0 if detail >= 2 else (nose_z0 + sf.cell_link_pitch() * 2.0)
    nd.cell_procession(
        parts, 'cell-cutter-nose', hull_mat,
        nose_z0, nose_z1, 0.0, 0.0, detail, segs=cell_segs,
    )
    _cell_row(
        parts, 'cell-cutter-fork-port', hull_mat,
        (0.0, 0.0, port_z0), (port_x, 0.0, port_z0),
        detail, skip_ends=True, segs=cell_segs,
    )

    # -- MOTES: crisp white-gold fixed anchor nodes -------------------------
    _mote_pair(parts, 'mote-cutter-port-fore', hull_mat,
               (port_x, 0.0, port_z0), detail, segs=mote_segs)
    _mote_pair(parts, 'mote-cutter-port-aft', hull_mat,
               (port_x, 0.0, port_z1), detail, segs=mote_segs)
    _mote_pair(parts, 'mote-cutter-pocket-fore', hull_mat,
               (pocket_x, pocket_y, pocket_z0), detail, segs=mote_segs)
    _mote_pair(parts, 'mote-cutter-pocket-aft', hull_mat,
               (pocket_x, pocket_y, pocket_z1), detail, segs=mote_segs)

    if detail >= 2:
        _mote_pair(parts, 'mote-cutter-port-mid', hull_mat,
                   (port_x, 0.0, xchg_z), detail, segs=mote_segs)
        _mote_pair(parts, 'mote-cutter-pocket-mid', hull_mat,
                   (pocket_x, pocket_y, xchg_z), detail, segs=mote_segs)
        nd.sync_mote(
            parts, 'mote-cutter-rung-a', hull_mat,
            _lerp((port_x, 0.0, fork_z), (pocket_x, pocket_y, fork_z), 0.33),
            detail, segs=mote_segs,
        )
        nd.sync_mote(
            parts, 'mote-cutter-rung-b', hull_mat,
            _lerp((port_x, 0.0, fork_z), (pocket_x, pocket_y, fork_z), 0.67),
            detail, segs=mote_segs,
        )

    if detail >= 3:
        for i in range(4, len(port_zs) - 1, 4):
            _mote_pair(
                parts, 'mote-cutter-port-n%d' % i, hull_mat,
                (port_x, 0.0, port_zs[i]), detail, segs=mote_segs,
            )
        pocket_zs = nd.procession_zs(pocket_z0, pocket_z1)
        for i in range(4, len(pocket_zs) - 1, 4):
            _mote_pair(
                parts, 'mote-cutter-pocket-n%d' % i, hull_mat,
                (pocket_x, pocket_y, pocket_zs[i]), detail, segs=mote_segs,
            )

    # -- TIP: blazing white-gold curved travel taper ------------------------
    fd.field_tip(
        glow, 'tip-cutter', glow_mat,
        sf.tip_point(stations), sf.TIP_LEN, detail,
    )

    # -- NESTED LOOPS: razor-smooth harmonic cages per lobe -----------------
    port_loc = (port_x, 0.0, z_mid + span * 0.04)
    pocket_loc = (pocket_x, pocket_y, pocket_z)
    r_port = max(sf.radius_at(stations, port_loc[2]) * 0.64, 1.28)
    r_pocket = max(r_port * 0.78, 0.98)
    port_tilts = (
        sf.TORUS_FACE_Z,
        (math.pi * 0.50, 0.32, 0.18),
        (0.50, 0.12, 0.38),
    )
    pocket_tilts = (
        sf.TORUS_FACE_Z,
        (math.pi * 0.50, -0.38, 0.22),
        (0.36, -0.18, 0.48),
    )
    # Port traveling lobe: ice-cyan -> ultraviolet; starboard transfer pocket:
    # luminous white-gold -> ice-cyan so the active exchange pocket reads at once.
    fd.nested_loops(
        glow, 'loop-cutter-port', glow_mat, port_loc,
        (r_port * 0.62, r_port * 0.86, r_port * 1.08),
        port_tilts, detail,
        colors=(fd.COL_CYAN_BRIGHT, fd.COL_VIOLET_MID, fd.COL_ULTRAVIOLET),
    )
    fd.nested_loops(
        glow, 'loop-cutter-pocket', glow_mat, pocket_loc,
        (r_pocket * 0.60, r_pocket * 0.84, r_pocket * 1.06),
        pocket_tilts, detail,
        colors=(fd.COL_TIP_GOLD, fd.COL_CORE_WHITE_GOLD, fd.COL_CYAN_BRIGHT),
    )

    # -- LENSING ARCS: sweeping warm-amber & smoky-violet outer rings -------
    # Tilted gracefully along the travel axis so the outer lensing arcs bow
    # organically around the bifurcated lattice (like 07-unknowables-ship.png).
    if detail >= 2:
        fd.lensing_arc(
            glow, 'arc-cutter-field', glow_mat,
            (0.0, yo_mid, z_mid),
            max(hw_mid * 1.02, 2.58),
            (0.36, 0.22, -0.24), detail,
            ecc=1.18, color=fd.COL_LENS_AMBER,
        )
    if detail >= 3:
        fd.lensing_arc(
            glow, 'arc-cutter-pocket', glow_mat,
            (0.0, yo_mid, z_mid + 0.35),
            max(hw_mid * 0.96, 2.42),
            (-0.34, -0.18, 0.28), detail,
            ecc=1.15, color=fd.COL_LENS_VIOLET,
        )

    # -- PINPOINT STAR-NODE FLARES AT TRANSFER GATES ------------------------
    fd.sync_flare(
        glow, 'flare-cutter-fork', glow_mat,
        (0.0, 0.0, fork_z), 0.26, detail, color=fd.COL_TIP_GOLD,
    )
    fd.sync_flare(
        glow, 'flare-cutter-pocket', glow_mat,
        (pocket_x, pocket_y + 0.35, pocket_z), 0.22, detail,
        color=fd.COL_STAR_NODE,
    )
    if detail >= 3:
        fd.sync_flare(
            glow, 'flare-cutter-xchg', glow_mat,
            (0.0, 0.22, xchg_z), 0.20, detail, color=fd.COL_STAR_NODE,
        )

    # -- SMOOTH FLOWING LACE: meridians, helices, transfer arches -----------
    if detail >= 3:
        meridians = (
            (-0.74, 0.12), (-0.68, -0.20), (-0.18, 0.36),
            (0.20, 0.24), (0.74, 0.10), (0.68, -0.22),
        )
        n_mer = 14
        helices = (
            (-0.68, 0.38, 1.10, 0.20),
            (0.70, 0.32, 1.25, 1.40),
            (-0.14, 0.30, 0.85, 2.20),
        )
        n_hel = 18
        bridges = (fork_z, xchg_z, port_zs[len(port_zs) // 3])
    elif detail >= 2:
        meridians = (
            (-0.72, 0.12), (-0.64, -0.18), (0.72, 0.10), (0.66, -0.20),
        )
        n_mer = 10
        helices = (
            (-0.68, 0.32, 1.05, 0.20),
            (0.70, 0.28, 1.15, 1.40),
        )
        n_hel = 14
        bridges = (fork_z, xchg_z)
    elif detail >= 1:
        meridians = ((-0.70, 0.10), (0.72, 0.08))
        n_mer = 8
        helices = ()
        n_hel = 8
        bridges = (fork_z,)
    else:
        meridians = ((-0.46, 0.08),)
        n_mer = 5
        helices = ()
        n_hel = 4
        bridges = (fork_z,)

    # Centreline filament from tip to stern wake.
    fd.filament_curve(
        glow, 'lace-cutter-spine', glow_mat,
        _meridian(stations, 0.0, 0.0, 10 if detail >= 2 else 5), detail,
        color=lambda t: fd.color_scale(fd.field_gradient(t), 0.55),
        radius=sf.FILAMENT_R * 0.80,
        samples=16 if detail >= 2 else 6,
    )

    for i, (xf, yf) in enumerate(meridians):
        fd.filament_curve(
            glow, 'lace-cutter-meridian-%d' % i, glow_mat,
            _meridian(stations, xf, yf, n_mer), detail,
            color=fd.lace_gradient if i % 2 else fd.field_gradient,
            radius=sf.FILAMENT_R * (0.95 if abs(xf) > 0.5 else 0.78),
            samples=28 if detail >= 3 else (18 if detail >= 2 else 10),
        )
    for i, (xf, ya, turns, phase) in enumerate(helices):
        fd.filament_curve(
            glow, 'lace-cutter-helix-%d' % i, glow_mat,
            _helix(stations, xf, ya, turns, phase, n_hel), detail,
            color=fd.lace_gradient,
            radius=sf.FILAMENT_R * 0.82,
            samples=30 if detail >= 3 else 18,
        )

    # Graceful arched luminous bridges linking port & transfer pocket.
    bridge_col = lambda t: fd.color_lerp(
        fd.COL_CYAN_BRIGHT, fd.COL_CORE_WHITE_GOLD, t,
    )
    for i, bz in enumerate(bridges):
        fd.filament_curve(
            glow, 'lace-cutter-join-%d' % i, glow_mat,
            _bridge_pts(port_x, pocket_x, 0.0, bz, 0.34, 8), detail,
            color=bridge_col,
            radius=sf.FILAMENT_R * 0.90,
            samples=14 if detail >= 2 else 6,
        )
        if detail >= 2:
            fd.filament_curve(
                glow, 'lace-cutter-join-low-%d' % i, glow_mat,
                _bridge_pts(port_x, pocket_x, 0.0, bz, -0.26, 8), detail,
                color=lambda t: fd.color_scale(bridge_col(t), 0.72),
                radius=sf.FILAMENT_R * 0.78,
                samples=14 if detail >= 2 else 6,
            )

    # Ultraviolet trailing wake thread.
    fd.filament_curve(
        glow, 'lace-cutter-wake', glow_mat,
        _meridian(
            stations, -0.18, 0.05, 8 if detail >= 2 else 4,
            z0=port_z1 - span * 0.06, z1=z_stern,
        ),
        detail,
        color=lambda t: fd.color_lerp(fd.COL_VIOLET_MID, fd.COL_ULTRAVIOLET, t),
        radius=sf.FILAMENT_R * 0.90,
        samples=12 if detail >= 2 else 6,
    )
