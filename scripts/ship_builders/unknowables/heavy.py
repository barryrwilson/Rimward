"""Unknowables Heavy — COMPRESSION MANIFOLD.

Bible §4.7: "A thick toroidal configuration with multiple anchor masses
and broad plasma planes that flare defensively. It should occupy more
volume without appearing solid."
Plate: docs/FactionExamples/07-unknowables-ship.png — ephemeral mathematical
lace, not haze, not a hull.

Body plan — a monumental toroidal compression manifold (zero spokes, zero
rigid wire boxes):
- ONE THICK TOROIDAL FAMILY (fd.nested_loops) of four razor-smooth high-segment
  magnetic rings with graduated tube radii (0.052–0.072) stepping from blazing
  white-gold core through electric cyan to deep indigo-violet.
- MULTIPLE DARK OBSIDIAN ANCHOR MASSES at distinct nodes: four cardinal cell
  bars seated around the primary toroid, a forward triad, and an aft flanking
  pair — all smooth obsidian pearls crowned with gleaming white-gold sync motes
  and pinpoint star flares.
- BROAD CURVED DEFENSIVE PLASMA PLANES woven from sheer gossamer Catmull-Rom
  flux curves (low-radiance COL_PLASMA_SHEET / COL_VIOLET_MID so overlapping
  layers occupy massive defensive volume without blowing out to solid white).
- TWO SWEEPING OUTER GRAVITATIONAL LENSING RINGS (warm amber-gold + smoky
  indigo, 56 segments) framing the manifold.
- BLAZING WHITE-GOLD TRAVEL TIP seamlessly feeding bowed envelope meridians
  into the ultraviolet stern wake.

Envelope (driver): l = 17.0, b = 8.84, h = 5.78. Target ~16.9u.
"""
import math

from . import field as fd
from . import nodes as nd
from . import surface as sf


# ===========================================================================
# STATION LIST
# ===========================================================================

def _heavy_stations(l, b, h):
    """Field-envelope stations for the compression manifold (thick toroid)."""
    return [
        sf.station(l * -0.530, 0.04, 0.04, 0.0),
        sf.station(l * -0.455, b * 0.12, h * 0.16, 0.0),
        sf.station(l * -0.360, b * 0.28, h * 0.38, 0.0),
        sf.station(l * -0.220, b * 0.42, h * 0.62, 0.0),
        sf.station(l * -0.060, b * 0.49, h * 0.76, 0.0),
        sf.station(l *  0.080, b * 0.50, h * 0.78, 0.0),
        sf.station(l *  0.220, b * 0.46, h * 0.70, 0.0),
        sf.station(l *  0.340, b * 0.32, h * 0.46, 0.0),
        sf.station(l *  0.420, b * 0.16, h * 0.22, 0.0),
        sf.station(l *  0.462, 0.06, 0.06, 0.0),
    ]


# ===========================================================================
# ORDERED CURVE HELPERS
# ===========================================================================

def _core_z(stations):
    fattest = stations[0]
    for st in stations[1:]:
        if st[1] >= fattest[1]:
            fattest = st
    return fattest[0]


def _zs(z0, z1, n):
    if n < 2:
        return [z0]
    return [z0 + (z1 - z0) * (i / float(n - 1)) for i in range(n)]


def _meridian(stations, angle, n):
    """Smooth bowed meridian along the envelope at fixed ellipse angle."""
    ca, sa = math.cos(angle), math.sin(angle)
    z0, z1 = sf.nose_z(stations), sf.stern_z(stations)
    pts = []
    for z in _zs(z0, z1, n):
        hw, hh, yo = sf.interpolate(stations, z)
        pts.append((hw * ca, yo + hh * sa, z))
    return pts


def _emit_curved_plane_xz(glow, name, glow_mat, stations, y, z0, z1, n_ribs, n_long, flare, detail):
    """Broad defensive XZ plasma plane: smooth bowed longitudinal flux lines
    and curved transverse ribs in sheer low-radiance cyan-violet."""
    zs = _zs(z0, z1, 12 if detail >= 3 else 8)

    def _plane_col(t):
        return fd.color_lerp(
            fd.color_scale(fd.COL_CORE_WHITE_GOLD, 0.32),
            fd.color_lerp(fd.COL_PLASMA_SHEET, fd.color_scale(fd.COL_VIOLET_MID, 0.45), t),
            min(1.0, t * 1.4),
        )

    # Longitudinal flux streamlines flaring smoothly out from bow to stern.
    for j in range(n_long):
        u = -1.0 + 2.0 * (float(j) / float(max(n_long - 1, 1)))
        pts = []
        for z in zs:
            fx = max(sf.flank_x(stations, z, y), 0.14)
            pts.append((u * fx * flare, y, z))
        edge_boost = 1.25 if abs(u) > 0.85 else 0.85
        fd.filament_curve(
            glow, '%s-long-%d' % (name, j), glow_mat, pts, detail,
            color=lambda t, eb=edge_boost: fd.color_scale(_plane_col(t), eb),
            radius=sf.FILAMENT_R * (1.05 if abs(u) > 0.85 else 0.72),
            samples=20 if detail >= 3 else (14 if detail >= 2 else 8),
        )

    # Smooth bowed transverse field ribs sweeping across the defensive plane.
    rib_zs = _zs(z0 + (z1 - z0) * 0.14, z1 - (z1 - z0) * 0.14, n_ribs)
    for i, rz in enumerate(rib_zs):
        fx = max(sf.flank_x(stations, rz, y), 0.25) * flare
        t_z = (rz - z0) / max(z1 - z0, 1e-6)
        pts = []
        for k in range(7):
            s = -1.0 + 2.0 * (float(k) / 6.0)
            # Subtle magnetic bow forward at the centre, swept back at the rim.
            bow_z = rz + 0.38 * (s * s - 0.5)
            pts.append((s * fx, y, bow_z))
        fd.filament_curve(
            glow, '%s-rib-%d' % (name, i), glow_mat, pts, detail,
            color=fd.color_scale(_plane_col(t_z), 0.90),
            radius=sf.FILAMENT_R * 0.76,
            samples=14 if detail >= 3 else 8,
        )


def _emit_curved_plane_yz(glow, name, glow_mat, stations, x, z0, z1, n_ribs, n_long, flare, detail):
    """Broad defensive YZ vertical plasma plane of smooth curved flux lines."""
    zs = _zs(z0, z1, 12 if detail >= 3 else 8)

    def _plane_col(t):
        return fd.color_lerp(
            fd.color_scale(fd.COL_PLASMA_SHEET, 0.95),
            fd.color_scale(fd.COL_ULTRAVIOLET, 0.42),
            t,
        )

    for j in range(n_long):
        u = -1.0 + 2.0 * (float(j) / float(max(n_long - 1, 1)))
        pts = []
        for z in zs:
            top = sf.top_y(stations, z, x)
            bot = sf.bottom_y(stations, z, x)
            mid = 0.5 * (top + bot)
            half = max(0.5 * (top - bot), 0.14)
            pts.append((x, mid + u * half * flare, z))
        edge_boost = 1.25 if abs(u) > 0.85 else 0.82
        fd.filament_curve(
            glow, '%s-long-%d' % (name, j), glow_mat, pts, detail,
            color=lambda t, eb=edge_boost: fd.color_scale(_plane_col(t), eb),
            radius=sf.FILAMENT_R * (1.02 if abs(u) > 0.85 else 0.70),
            samples=18 if detail >= 3 else 12,
        )

    rib_zs = _zs(z0 + (z1 - z0) * 0.18, z1 - (z1 - z0) * 0.18, n_ribs)
    for i, rz in enumerate(rib_zs):
        top = sf.top_y(stations, rz, x)
        bot = sf.bottom_y(stations, rz, x)
        mid = 0.5 * (top + bot)
        half = max(0.5 * (top - bot), 0.25) * flare
        t_z = (rz - z0) / max(z1 - z0, 1e-6)
        pts = []
        for k in range(7):
            s = -1.0 + 2.0 * (float(k) / 6.0)
            bow_z = rz + 0.34 * (s * s - 0.5)
            pts.append((x, mid + s * half, bow_z))
        fd.filament_curve(
            glow, '%s-rib-%d' % (name, i), glow_mat, pts, detail,
            color=fd.color_scale(_plane_col(t_z), 0.88),
            radius=sf.FILAMENT_R * 0.72,
            samples=12 if detail >= 3 else 8,
        )


# ===========================================================================
# BUILD FUNCTION
# ===========================================================================

def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Unknowables compression manifold (heavy class)."""
    stations = _heavy_stations(l, b, h)
    zc = _core_z(stations)
    cx, cy, _cz = sf.spine(stations, zc)
    fx = max(sf.flank_x(stations, zc, cy), 0.20)
    hh = max(sf.top_y(stations, zc, 0.0) - cy, 0.20)
    ring_r = min(fx, hh) * 0.98
    r_rms = sf.radius_at(stations, zc)

    cell_segs = {3: 16, 2: 12, 1: 10, 0: 8}[min(max(int(detail), 0), 3)]
    mote_segs = {3: 12, 2: 10, 1: 8, 0: 8}[min(max(int(detail), 0), 3)]

    # ── PRIMARY MASS: thick toroidal nested magnetic manifold (always) ─────
    majors = (ring_r, r_rms * 0.72, r_rms * 1.12, r_rms * 0.48)
    tilts = (
        sf.TORUS_FACE_Z,
        (0.0, 0.0, 0.0),
        (math.pi * 0.5, 0.0, 0.55),
        (0.42, 0.16, 0.35),
    )
    toroid_colors = (
        fd.COL_CYAN_BRIGHT,
        fd.COL_VIOLET_MID,
        fd.color_scale(fd.COL_CYAN_BRIGHT, 0.80),
        fd.COL_CORE_WHITE_GOLD,
    )
    fd.nested_loops(
        glow, 'loop-manifold', glow_mat, (cx, cy, zc), majors, tilts, detail,
        colors=toroid_colors,
        minor=sf.LOOP_MINOR * 1.45,
        major_segs={3: 52, 2: 32, 1: 20, 0: 14}[min(max(int(detail), 0), 3)],
    )

    # Secondary inner magnetic compression collar around the core void.
    if detail >= 2:
        fd.orbital_loop(
            glow, 'loop-manifold-core', glow_mat, (cx, cy, zc),
            r_rms * 0.34, (math.pi * 0.5, -0.25, 0.22), detail,
            minor=sf.LOOP_MINOR * 1.10, color=fd.COL_TIP_GOLD,
        )

    # ── PRIMARY MASS: blazing white-gold travel tip (always) ───────────────
    fd.field_tip(
        glow, 'tip', glow_mat, sf.tip_point(stations),
        sf.TIP_LEN * 1.15, detail, base_r=0.42,
    )

    # ── PRIMARY MASS: sweeping outer gravitational lensing halos ───────────
    fd.lensing_arc(
        glow, 'arc-outer', glow_mat, (cx, cy, zc),
        r_rms * 1.34, (0.55, 0.0, 0.20), detail,
        minor=sf.ARC_MINOR * 1.15, ecc=1.08, color=fd.COL_LENS_AMBER,
    )
    if detail >= 2:
        fd.lensing_arc(
            glow, 'arc-wrap', glow_mat, (cx, cy, zc),
            r_rms * 1.22, (0.05, 0.26, -0.38), detail,
            minor=sf.ARC_MINOR * 1.05, ecc=1.10, color=fd.COL_LENS_VIOLET,
        )

    # ── PHYSICAL ANCHOR MASSES: smooth obsidian bars + white-gold motes ────
    pitch = sf.cell_link_pitch()
    half_bar = pitch
    tags = (
        ('stbd', (cx + ring_r, cy, zc), ( 1.0,  0.0, 0.0)),
        ('port', (cx - ring_r, cy, zc), (-1.0,  0.0, 0.0)),
        ('dors', (cx, cy + ring_r, zc), ( 0.0,  1.0, 0.0)),
        ('vent', (cx, cy - ring_r, zc), ( 0.0, -1.0, 0.0)),
    )
    mote_off = sf.CELL_R + sf.MOTE_R * 0.55
    for tag, loc, normal in tags:
        nd.cell_procession(
            parts, 'cell-card-%s' % tag, hull_mat,
            loc[2] - half_bar, loc[2] + half_bar, loc[0], loc[1],
            detail, segs=cell_segs,
        )
        # Crown each cardinal anchor with crisp gleaming white-gold sync motes.
        nd.sync_mote(
            parts, 'mote-card-%s-out' % tag, hull_mat,
            (loc[0] + normal[0] * mote_off,
             loc[1] + normal[1] * mote_off,
             loc[2]),
            detail, segs=mote_segs,
        )
        if detail >= 2:
            nd.sync_mote(
                parts, 'mote-card-%s-aft' % tag, hull_mat,
                (loc[0], loc[1], loc[2] + half_bar + mote_off * 0.85),
                detail, segs=mote_segs,
            )
            fd.sync_flare(
                glow, 'flare-card-%s' % tag, glow_mat,
                (loc[0] + normal[0] * 0.35, loc[1] + normal[1] * 0.35, loc[2]),
                0.38, detail, color=fd.COL_STAR_NODE,
            )

    # Forward triad of obsidian anchor cells + golden star flare.
    z_fwd = stations[2][0]
    fwd = sf.spine(stations, z_fwd)
    nd.energy_cell(parts, 'cell-fwd-0', hull_mat, fwd, detail, segs=cell_segs)
    nd.energy_cell(
        parts, 'cell-fwd-1', hull_mat,
        (fwd[0] + pitch * 0.72, fwd[1], z_fwd + pitch * 0.50), detail, segs=cell_segs,
    )
    nd.energy_cell(
        parts, 'cell-fwd-2', hull_mat,
        (fwd[0] - pitch * 0.72, fwd[1], z_fwd + pitch * 0.50), detail, segs=cell_segs,
    )
    if detail >= 2:
        nd.sync_mote(
            parts, 'mote-fwd', hull_mat,
            (fwd[0], fwd[1] + mote_off, z_fwd), detail, segs=mote_segs,
        )
        fd.sync_flare(
            glow, 'flare-fwd', glow_mat,
            (fwd[0], fwd[1], z_fwd - 0.25), 0.36, detail, color=fd.COL_TIP_GOLD,
        )

    # Aft flanking obsidian anchor pair.
    z_aft = stations[7][0]
    aft_x = max(sf.flank_x(stations, z_aft, cy) * 0.45, pitch)
    aft_stbd = (aft_x, cy, z_aft)
    aft_port = (-aft_x, cy, z_aft)
    nd.energy_cell(parts, 'cell-aft-stbd', hull_mat, aft_stbd, detail, segs=cell_segs)
    nd.energy_cell(parts, 'cell-aft-port', hull_mat, aft_port, detail, segs=cell_segs)

    # Smooth curved anchor conduits linking forward/aft knots to the toroid.
    dors = (cx, cy + ring_r, zc)
    stbd = (cx + ring_r, cy, zc)
    port = (cx - ring_r, cy, zc)
    fd.filament_curve(
        glow, 'lace-anchor-fwd', glow_mat,
        (fwd, (cx, cy + ring_r * 0.65, 0.5 * (z_fwd + zc)), dors), detail,
        color=lambda t: fd.color_lerp(fd.COL_CORE_WHITE_GOLD, fd.COL_CYAN_BRIGHT, t),
        radius=sf.FILAMENT_R * 1.05, samples=14 if detail >= 2 else 6,
    )
    fd.filament_curve(
        glow, 'lace-anchor-aft-stbd', glow_mat,
        (stbd, (0.5 * (stbd[0] + aft_stbd[0]) * 1.15, cy, 0.5 * (zc + z_aft)), aft_stbd),
        detail,
        color=lambda t: fd.color_lerp(fd.COL_CYAN_BRIGHT, fd.COL_ULTRAVIOLET, t),
        radius=sf.FILAMENT_R * 0.95, samples=14 if detail >= 2 else 6,
    )
    fd.filament_curve(
        glow, 'lace-anchor-aft-port', glow_mat,
        (port, (0.5 * (port[0] + aft_port[0]) * 1.15, cy, 0.5 * (zc + z_aft)), aft_port),
        detail,
        color=lambda t: fd.color_lerp(fd.COL_CYAN_BRIGHT, fd.COL_ULTRAVIOLET, t),
        radius=sf.FILAMENT_R * 0.95, samples=14 if detail >= 2 else 6,
    )

    # ── BROAD CURVED DEFENSIVE PLASMA PLANES (gossamer volume, zero blowout)
    z0 = stations[1][0]
    z1 = stations[8][0]
    n_ribs = {3: 5, 2: 4, 1: 3, 0: 2}[min(max(int(detail), 0), 3)]
    n_long = {3: 5, 2: 4, 1: 3, 0: 3}[min(max(int(detail), 0), 3)]
    _emit_curved_plane_xz(
        glow, 'lace-plane-mid', glow_mat, stations, cy, z0, z1,
        n_ribs, n_long, 1.28, detail,
    )
    if detail >= 2:
        _emit_curved_plane_yz(
            glow, 'lace-plane-up', glow_mat, stations, 0.0, z0, z1,
            max(n_ribs - 1, 2), max(n_long - 1, 3), 1.20, detail,
        )
    if detail >= 3:
        # Subtle dorsal defensive canopy flare.
        _emit_curved_plane_xz(
            glow, 'lace-plane-dors', glow_mat, stations, cy + hh * 0.38,
            z0 + 1.2, z1 - 1.2, 3, 4, 1.16, detail,
        )

    # ── BOWED ENVELOPE MERIDIANS (white-gold bow -> cyan -> UV stern) ──────
    n_mer = 6 if detail >= 3 else 4
    mer_pts = 14 if detail >= 3 else (10 if detail >= 2 else 7)
    for i in range(n_mer):
        ang = math.tau * float(i) / float(n_mer)
        fd.filament_curve(
            glow, 'lace-meridian-%d' % i, glow_mat,
            _meridian(stations, ang, mer_pts), detail,
            color=fd.field_gradient,
            radius=sf.FILAMENT_R * 1.10,
            samples=28 if detail >= 3 else (18 if detail >= 2 else 10),
        )
