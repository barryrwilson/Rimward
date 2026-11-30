"""Beautiful Ones Light — GLASSFIN (pelagic ribbonfish, young wayfinder).

Bible §4.6 family slot: small, curious, lightly built young wayfinder.
Class read is RIBBONFISH anatomy (approved Glassfin body plan), elevated in
Pass C with sculpted myomere flank ribs, a distinct branching coral-pearl
sensory crown on the prow, veined iridescent amethyst-cyan fin membranes,
pearlescent leading-edge fin rays, and continuous flush bioluminescent nerve
strips hugging the lateral line and dorsal root (zero detached glow orbs).

Envelope (driver CLASSES.light): l = 7.8, b = l*0.42, h = l*0.24.
Geometry is authored in concept coordinates and one uniform sf.fit_sculpt at
the end sets the longitudinal span to exactly l.

LOD: 3 full sculpted anatomy; 2 and 1 preserve every silhouette feature at
reduced tessellation; 0 keeps the full ribbonfish + crown + forked tail
silhouette while thinning micro-repeats.
"""
import math

from . import surface as sf

TAU = math.pi * 2.0

# Pass C living-tissue palette aligned with 06-beautiful-ones-ship.png
# (rich deep indigo/amethyst tissue + pearlescent ridges + restrained HDR bloom).
_ACCENT = '#5fc2c9'
_DORSAL = '#1e244c'      # deep twilight indigo back
_FLANK = '#2d4e72'       # iridescent slate-teal flank
_VIOLET = '#4b3880'      # amethyst subsurface undertone
_BELLY = '#a6bcc8'       # cool opal-pearl belly
_PEARL = '#cfc5de'       # pearlescent ivory-lavender muscular ridge
_FIN_ROOT = '#2d2256'    # deep indigo-violet fin base
_FIN_MID = '#5e459e'     # translucent amethyst membrane
_FIN_EDGE = '#78bdd6'    # luminous cyan-pearl fin margin
_VEIN_CYAN = '#4ee2f5'   # primary bioluminescent cyan nerve core
_VEIN_VIOLET = '#8c56f0' # secondary electric-violet sub-vein
_WARM_PORE = '#f0a668'   # tender warm-amber sensory glow
_DARK = '#121c2e'        # recessed gill pleat trough

# Detail 3..0 segment multiplier and small-sphere resolution.
_MULT = (0.18, 0.30, 0.55, 1.0)
_SPHERE_SEG = (6, 8, 10, 12)


def _clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def _smooth(a, b, x):
    t = _clamp01((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def _lerp(a, b, t):
    return a + (b - a) * t


def _n3(v):
    n = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) or 1.0
    return (v[0] / n, v[1] / n, v[2] / n)


def _axis(t):
    """S-spine centreline, concept space."""
    return (0.24 * math.sin((t * 1.1 - 0.12) * math.pi),
            -0.06 + 0.20 * math.sin(t * math.pi * 0.85),
            -4.6 + 9.6 * t)


def _radius(t):
    """Trunk radius profile: sculpted sensory prow rise, long peduncle taper."""
    base = 1.02 * math.sin(math.pi * _clamp01(t) ** 0.72) ** 0.62
    # Subtle muscular brow swell just behind the prow tip.
    brow = 0.055 * math.exp(-((t - 0.12) / 0.085) ** 2)
    return base + brow


def _myomere(t, th):
    """Subtle sculpted muscular myomere chevron ribs & dorsal brow ridge."""
    fade = math.sin(math.pi * _clamp01(t)) ** 0.85
    # Chevron wave sweeps gently aft from the lateral line.
    chev = math.sin(t * 34.0 - abs(math.sin(th)) * 2.4)
    flank_mask = math.cos(th) ** 2
    dorsal_crest = (0.045 * max(0.0, math.sin(th)) ** 5
                    * _smooth(0.03, 0.15, t) * (1.0 - _smooth(0.75, 0.96, t)))
    # Shallow recessed lateral nerve groove along mid-flank.
    groove = -0.022 * math.exp(-((math.sin(th) - 0.04) / 0.14) ** 2) * fade
    return 1.0 + 0.024 * chev * flank_mask * fade + dorsal_crest + groove


def _body_point(t, th, lift=1.0):
    """Compressed living body surface point with subtle myomere relief."""
    a = _axis(t)
    r = max(_radius(t), 0.022) * _myomere(t, th) * lift
    return (a[0] + math.cos(th) * r * 0.41,
            a[1] + math.sin(th) * r,
            a[2])


def _body_colors(dorsal, flank, violet, belly, pearl):
    """Countershaded living tissue with pearlescent dorsal ridge and myomeres."""
    def at(u, v):
        th = u * TAU
        height = math.sin(th)
        t = abs(height) ** 0.72
        # Blend flank toward amethyst near the upper shoulder, indigo on back,
        # cool opal-pearl on belly.
        shoulder = math.exp(-((height - 0.42) / 0.30) ** 2)
        base = sf.sculpt_color_lerp(flank, violet, shoulder * 0.62)
        target = dorsal if height > 0.0 else belly
        col = sf.sculpt_color_lerp(base, target, t)
        # Subtle pearlescent dorsal crest & prow brow sheen.
        crest = (max(0.0, height) ** 6
                 * _smooth(0.02, 0.14, v) * (1.0 - _smooth(0.78, 0.96, v)))
        col = sf.sculpt_color_lerp(col, pearl, crest * 0.55)
        # Gentle myomere rib highlight along mid-flank.
        chev = 0.5 + 0.5 * math.sin(v * 34.0 - abs(height) * 2.4)
        rib = chev * (math.cos(th) ** 2) * math.sin(math.pi * _clamp01(v))
        col = sf.sculpt_color_lerp(col, pearl, rib * 0.16)
        # Darken the lateral-line nerve channel slightly so the cyan nerve pops.
        groove = math.exp(-((height - 0.04) / 0.12) ** 2) * math.sin(math.pi * _clamp01(v))
        return sf.sculpt_color_scale(col, 1.0 - 0.26 * groove)
    return at


def _fin_colors(root_c, mid_c, edge_c, pearl, ray_freq=22.0, radial_u=True):
    """Iridescent violet-cyan membrane with delicate radial fin-ray veining."""
    def at(u, v):
        span = v if radial_u else u
        chord = u if radial_u else v
        base = sf.sculpt_color_lerp(root_c, mid_c, _smooth(0.0, 0.58, span))
        base = sf.sculpt_color_lerp(base, edge_c, _smooth(0.45, 1.0, span) * 0.78)
        # Fine organic fin-ray striations branching softly outward.
        ray = (0.5 + 0.5 * math.cos(chord * math.pi * ray_freq + span * 2.2)) ** 3
        col = sf.sculpt_color_lerp(base, pearl, ray * (0.20 + 0.22 * span))
        # Subtle luminous rim tint.
        rim = _smooth(0.78, 1.0, span)
        return sf.sculpt_color_lerp(col, edge_c, rim * 0.32)
    return at


def _tail_lobe(ped, direction, length, rise):
    """One forked caudal lobe sweeping up/down off the peduncle tip."""
    def at(u, v):
        cx = ped[0] + 0.055 * math.sin(math.pi * u)
        cy = ped[1] + direction * rise * u ** 1.28
        cz = ped[2] + length * u
        dyd = direction * rise * 1.28 * max(u, 0.02) ** 0.28
        pl = math.hypot(length, dyd) or 1.0
        py = length / pl
        pz = -dyd / pl
        w = 0.96 * math.sin(math.pi * (0.10 + 0.90 * u)) ** 0.82
        ray_ripple = 0.022 * math.sin(v * math.pi * 10.0) * u * math.sin(math.pi * v)
        camber = 0.065 * math.sin(math.pi * v) * math.sin(math.pi * u) + ray_ripple
        return (cx + camber, cy + (v - 0.5) * w * py, cz + (v - 0.5) * w * pz)
    return at


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Glassfin ribbonfish (light class)."""
    d = 0 if detail < 0 else (3 if detail > 3 else int(detail))
    mult = _MULT[d]
    sph_seg = _SPHERE_SEG[d]

    def seg(n, lo=4):
        return max(lo, int(round(n * mult)))

    dorsal = sf.sculpt_color(_DORSAL)
    flank = sf.sculpt_color(_FLANK)
    violet = sf.sculpt_color(_VIOLET)
    belly = sf.sculpt_color(_BELLY)
    pearl = sf.sculpt_color(_PEARL)
    fin_root = sf.sculpt_color(_FIN_ROOT)
    fin_mid = sf.sculpt_color(_FIN_MID)
    fin_edge = sf.sculpt_color(_FIN_EDGE)
    vein_cyan = sf.sculpt_color(_VEIN_CYAN)
    vein_violet = sf.sculpt_color(_VEIN_VIOLET)
    warm = sf.sculpt_color(_WARM_PORE)
    dark = sf.sculpt_color(_DARK)

    # Calibrated HDR glow levels (pairs with ship-assets emissiveIntensity 1.85).
    glow_cyan = sf.sculpt_color_scale(vein_cyan, 0.82)
    glow_violet = sf.sculpt_color_scale(vein_violet, 0.72)
    glow_warm = sf.sculpt_color_scale(warm, 0.85)

    parts0 = len(parts)
    glow0 = len(glow)

    # ── LIVING BODY (compressed S-spine ribbonfish with myomere relief) ────
    def body(u, v):
        return _body_point(v, u * TAU)

    sf.sculpt_surface(parts, 'living-body', body, hull_mat,
                      seg(48, 10), seg(92, 14),
                      _body_colors(dorsal, flank, violet, belly, pearl))

    # ── BRANCHING CORAL-PEARL SENSORY CROWN (distinct wayfinder prow) ──────
    # Gracefully swept-back coral fronds rooted deep inside the prow brow
    # (lift 0.72) so they flow organically along the head silhouette.
    frond_specs = (
        # (t_root, angle_spread, mid_y, mid_z, tip_y, tip_z)
        (0.055, 0.14, 0.34, -0.32, 0.54, 0.18),
        (0.082, 0.30, 0.44, -0.14, 0.68, 0.42),
        (0.112, 0.46, 0.36, 0.08, 0.48, 0.56),
    )
    active_fronds = frond_specs if d >= 1 else frond_specs[:2]
    for side, tag in ((1.0, 's'), (-1.0, 'p')):
        for fi, (rt, spread, my, mz, ty, tz) in enumerate(active_fronds):
            root_in = _body_point(rt, math.pi * 0.5 - side * spread * 0.55, 0.72)
            root_surf = _body_point(rt, math.pi * 0.5 - side * spread * 0.65, 1.01)
            mid = (root_surf[0] + side * (0.10 + spread * 0.24),
                   root_surf[1] + my,
                   root_surf[2] + mz)
            tip = (root_surf[0] + side * (0.14 + spread * 0.36),
                   root_surf[1] + ty,
                   root_surf[2] + tz)
            sf.sculpt_tendril(
                parts, 'crown-frond-%s%d' % (tag, fi),
                [root_in, root_surf, mid, tip],
                0.032, hull_mat,
                lambda t, c0=violet, c1=pearl: sf.sculpt_color_lerp(c0, c1, 0.30 + 0.55 * t),
                tip=0.008, segments=seg(22, 5), sides=seg(7, 4),
            )
            if d >= 2 and fi < 2:
                fork_tip = (mid[0] + side * 0.12, mid[1] + 0.22, mid[2] + 0.24)
                sf.sculpt_tendril(
                    parts, 'crown-fork-%s%d' % (tag, fi),
                    [mid, ((mid[0] + fork_tip[0]) * 0.5, mid[1] + 0.13,
                           (mid[2] + fork_tip[2]) * 0.5), fork_tip],
                    0.018, hull_mat,
                    lambda t, c0=fin_mid, c1=pearl: sf.sculpt_color_lerp(c0, c1, t * 0.75),
                    tip=0.006, segments=seg(12, 4), sides=seg(6, 4),
                )
            if d >= 2 and fi == 0:
                sf.sculpt_tendril(
                    glow, 'crown-glow-%s%d' % (tag, fi),
                    [mid, ((mid[0] + tip[0]) * 0.5, (mid[1] + tip[1]) * 0.5,
                           (mid[2] + tip[2]) * 0.5), tip],
                    0.014, glow_mat,
                    lambda t, v0=glow_violet, v1=glow_cyan: sf.sculpt_color_lerp(v0, v1, t),
                    tip=0.012, segments=seg(10, 4), sides=seg(5, 4),
                )

    # ── TUCKED SENSORY BROW SLITS (flush under the pearlescent brow) ───────
    for side, tag in ((1.0, 's'), (-1.0, 'p')):
        pts = []
        for k in range(5):
            u = k / 4.0
            t_p = _lerp(0.026, 0.082, u)
            th = (0.14 - 0.24 * u) if side > 0 else (math.pi - (0.14 - 0.24 * u))
            lift = 0.88 if (k == 0 or k == 4) else 0.992
            pts.append(_body_point(t_p, th, lift))
        sf.sculpt_tendril(glow, 'brow-sense-%s' % tag, pts, 0.022, glow_mat,
                          lambda t, c0=glow_cyan, c1=glow_warm: sf.sculpt_color_lerp(c0, c1, 0.35 * (1.0 - t)),
                          tip=0.010, segments=seg(16, 4), sides=seg(6, 4))

    # ── GILL PLEATS (slim recessed dark-indigo pleats behind the prow) ─────
    gill_count = 4 if d >= 1 else 2
    gill_step = 0.026 * (3.0 / max(1, gill_count - 1))
    for side, tag in ((1.0, 's'), (-1.0, 'p')):
        for i in range(gill_count):
            t = 0.095 + i * gill_step
            points = []
            for j in range(9):
                a = -0.68 + j / 8.0 * 1.36
                th = a if side > 0 else math.pi - a
                lift = 0.94 if (j == 0 or j == 8) else 0.998
                points.append(_body_point(t + 0.014 * math.sin(a), th, lift))
            sf.sculpt_tendril(parts, 'gill-fold-%s%d' % (tag, i), points,
                              0.011, hull_mat, dark,
                              tip=0.006, segments=seg(22, 5), sides=seg(6, 4))

    # ── CONTINUOUS FLUSH LATERAL NERVE STRIPS (replacing floating dots) ────
    # Ends bury smoothly inside prow and peduncle; rhythmic pulse swells give
    # living photophore cadence without any detached spheres.
    for side, tag in ((1.0, 's'), (-1.0, 'p')):
        pts = []
        for k in range(15):
            u = k / 14.0
            t = _lerp(0.11, 0.92, u)
            th = (0.04 + 0.05 * math.sin(u * math.pi)) if side > 0 else (math.pi - 0.04 - 0.05 * math.sin(u * math.pi))
            lift = 0.78 if (k == 0 or k == 14) else 0.985
            pts.append(_body_point(t, th, lift))
        sf.sculpt_tendril(
            glow, 'nerve-lateral-%s' % tag, pts, 0.024, glow_mat,
            lambda u, c0=glow_cyan, c1=glow_violet: sf.sculpt_color_lerp(c0, c1, 0.45 * u),
            tip=0.011, segments=seg(48, 8), sides=seg(6, 4),
            pulse=0.42, pulse_freq=6.0,
        )

    # ── DORSAL RIBBON (veined iridescent membrane + pearl leading ray) ─────
    def ribbon(u, v):
        t = _lerp(0.055, 0.985, u)
        base = _body_point(t, math.pi / 2.0, 0.90)
        hgt = 1.42 * math.sin(math.pi * u) ** 0.68 * (1.0 - 0.42 * u)
        wave = (0.14 * math.sin(u * math.pi * 5.2 + v * 2.1)
                * v * v * math.sin(math.pi * u))
        ray_rib = 0.024 * math.sin(u * math.pi * 24.0) * v * math.sin(math.pi * u)
        camber = 0.065 * math.sin(math.pi * v) * math.sin(u * math.pi * 1.1) + ray_rib
        return (base[0] + camber, base[1] + v * hgt + wave,
                base[2] + 0.52 * v * hgt)

    sf.sculpt_surface(parts, 'fin-dorsal-ribbon', ribbon, hull_mat,
                      seg(96, 14), seg(16, 4),
                      _fin_colors(fin_root, fin_mid, fin_edge, pearl, ray_freq=24.0),
                      thickness=0.018)

    # Muscular pearlescent leading-edge crest ray along the forward dorsal arc.
    crest_pts = [_body_point(0.055, math.pi * 0.5, 0.78)]
    for k in range(1, 9):
        u = 0.01 + 0.52 * (k / 8.0)
        crest_pts.append(ribbon(u, 0.96 if k < 7 else 0.72))
    sf.sculpt_tendril(parts, 'ray-dorsal-crest', crest_pts, 0.032, hull_mat,
                      pearl, tip=0.010, segments=seg(36, 6), sides=seg(7, 4))

    # Flush glowing dorsal nerve thread hugging the ribbon root.
    if d >= 1:
        r_pts = []
        for k in range(11):
            u = k / 10.0
            t = _lerp(0.12, 0.86, u)
            lift = 0.82 if (k == 0 or k == 10) else 0.975
            r_pts.append(_body_point(t, math.pi / 2.0, lift))
        sf.sculpt_tendril(
            glow, 'nerve-dorsal-root', r_pts, 0.022, glow_mat,
            lambda u, c0=glow_violet, c1=glow_cyan: sf.sculpt_color_lerp(c0, c1, math.sin(math.pi * u)),
            tip=0.011, segments=seg(34, 6), sides=seg(6, 4),
            pulse=0.35, pulse_freq=4.0,
        )

    # ── VENTRAL FIN (swept veined membrane) ────────────────────────────────
    def ventral(u, v):
        t = _lerp(0.38, 0.89, u)
        base = _body_point(t, math.pi * 1.5, 0.90)
        hgt = 0.56 * math.sin(math.pi * u) ** 0.72
        wave = 0.06 * math.sin(u * math.pi * 3.2 + v) * v * math.sin(math.pi * u)
        ray_rib = 0.016 * math.sin(u * math.pi * 14.0) * v
        return (base[0] + ray_rib, base[1] - v * hgt - wave, base[2] + 0.44 * v * hgt)

    sf.sculpt_surface(parts, 'fin-ventral', ventral, hull_mat,
                      seg(40, 8), seg(10, 4),
                      _fin_colors(fin_root, fin_mid, fin_edge, pearl, ray_freq=14.0),
                      thickness=0.016)

    # ── FORKED CAUDAL TAIL (veined iridescent lobes + pearl leading rays) ──
    ped = _axis(0.955)
    upper = _tail_lobe(ped, 1.0, 2.50, 1.68)
    lower = _tail_lobe(ped, -1.0, 2.24, 1.42)
    tail_col = _fin_colors(fin_root, fin_mid, fin_edge, pearl, ray_freq=10.0, radial_u=False)
    sf.sculpt_surface(parts, 'fin-caudal-upper', upper, hull_mat,
                      seg(48, 8), seg(14, 4), tail_col, thickness=0.018)
    sf.sculpt_surface(parts, 'fin-caudal-lower', lower, hull_mat,
                      seg(48, 8), seg(14, 4), tail_col, thickness=0.018)
    for fn, edge, tag in ((upper, 1.0, 'upper'), (lower, 0.0, 'lower')):
        pts = [_axis(0.92)] + [fn(t, edge) for t in (0.14, 0.38, 0.64, 0.86, 0.99)]
        sf.sculpt_tendril(parts, 'ray-caudal-%s' % tag, pts, 0.036,
                          hull_mat, pearl,
                          tip=0.008, segments=seg(34, 6), sides=seg(7, 4))

    # ── SWEPT PECTORAL FINS (graceful manta-curved pectorals + pearl ribs) ─
    for side, tag in ((1.0, 's'), (-1.0, 'p')):
        def pectoral(u, v, side=side):
            a = _axis(0.28)
            r = _radius(0.28)
            # Root deeply inside the flank at u=0 so it joins cleanly.
            cx = a[0] + side * (r * 0.41 * 0.72 + 0.84 * u
                                + 0.14 * math.sin(math.pi * u))
            cy = a[1] - r * 0.48 - 0.30 * u - 0.07 * math.sin(math.pi * u)
            cz = a[2] + 1.48 * u ** 1.08
            w = 0.66 * math.sin(math.pi * (0.10 + 0.90 * u)) ** 0.78
            cd = _n3((side * 0.14, 0.34, 0.93))
            return (cx + (v - 0.5) * w * cd[0],
                    cy + (v - 0.5) * w * cd[1],
                    cz + (v - 0.5) * w * cd[2])

        sf.sculpt_surface(parts, 'fin-pectoral-%s' % tag, pectoral, hull_mat,
                          seg(28, 6), seg(12, 4),
                          _fin_colors(fin_root, fin_mid, fin_edge, pearl,
                                      ray_freq=9.0, radial_u=False),
                          thickness=0.016)
        p_pts = [pectoral(u, 0.06) for u in (0.0, 0.28, 0.58, 0.84, 0.98)]
        sf.sculpt_tendril(parts, 'ray-pectoral-%s' % tag, p_pts, 0.028,
                          hull_mat, pearl, tip=0.007,
                          segments=seg(22, 5), sides=seg(6, 4))

    # One uniform fit: longitudinal span becomes exactly l, no distortion.
    sf.fit_sculpt(parts[parts0:] + glow[glow0:], l)
