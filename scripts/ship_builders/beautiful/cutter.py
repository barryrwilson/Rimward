"""Beautiful Ones Cutter — BLUE PILGRIM (guardian glaucus sea slug).

Approved Blue Pilgrim sea-slug body plan elevated in Pass C:
- Sinuous dorsoventrally flattened living trunk with paired pearlescent
  dorsal ridge-rails flanking a recessed dark-indigo neural trough and
  gentle lateral breathing folds.
- Three bilateral tiers of cerata (forward guardian cradle, mid lateral
  wing-fan, aft swept stabilizer fan), now linked across their inner
  spans by translucent veined amethyst-cyan webbing membranes so they
  read as majestic winged guardian cradles rather than bare sticks.
- Deepened, ribbed ventral rescue pouch with soft pearlescent docking
  folds and a continuous flush cyan-warm bioluminescent guide-vein along
  the pouch crest and open belly seam (replacing isolated spheres).
- Expressive paired rhinophores and branching dorsal cyan-violet nerve
  threads running into each cerata shoulder hub.

Envelope (driver): l = 11.0. Uniformly fit to longitudinal span l.
"""
import math

from . import surface as sf

TAU = math.pi * 2.0

# Pass C living-tissue palette aligned with 06-beautiful-ones-ship.png.
_DORSAL = '#1e2554'       # deep royal sapphire-indigo dorsal trunk
_FLANK = '#3a3b78'        # violet-slate flank
_BELLY = '#a4bcc8'        # cool sea-pearl underside
_PEARL = '#cfc5e0'        # pearlescent ivory-lavender dorsal rails & lips
_WEB_ROOT = '#2d225a'     # deep violet cerata web root
_WEB_MID = '#6248a8'      # translucent amethyst web
_WEB_EDGE = '#74c6e4'     # luminous cyan-pearl web margin
_POUCH_IN = '#4c3e7c'     # warm sheltered violet belly pouch
_VEIN_CYAN = '#4ae4f8'    # primary bioluminescent cyan nerve line
_VEIN_VIOLET = '#9258f5'  # electric-violet sub-vein
_WARM = '#f2aa68'         # warm sanctuary fingertip lure

_MULT = (0.18, 0.30, 0.55, 1.0)
_SPHERE_SEG = (6, 8, 10, 12)

_TIERS = (
    {'t': 0.26, 'len': 2.24, 'n': 6, 'r': 0.132, 'cradle': True, 'sweep': 0.0,
     'tag': 'cradle'},
    {'t': 0.50, 'len': 1.88, 'n': 5, 'r': 0.116, 'cradle': False, 'sweep': -0.1,
     'tag': 'mid'},
    {'t': 0.74, 'len': 1.54, 'n': 5, 'r': 0.102, 'cradle': False, 'sweep': 0.8,
     'tag': 'aft'},
)


def _clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def _smooth(a, b, x):
    t = _clamp01((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def _gauss(x, c, w):
    return math.exp(-((x - c) * (x - c)) / (2.0 * w * w))


def _n3(v):
    n = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) or 1.0
    return (v[0] / n, v[1] / n, v[2] / n)


def _axis(t):
    """Sinuous trunk centreline, concept space."""
    return (0.22 * math.sin(t * math.pi * 1.1 + 0.3),
            0.12 * math.sin(t * TAU + 1.0),
            -4.5 + 8.4 * t)


def _radius(t):
    """Trunk radius profile with the soft prow swelling."""
    return (0.56 * math.sin(math.pi * _clamp01(t)) ** 0.52
            * (0.92 + 0.85 * math.exp(-((t - 0.09) / 0.10) ** 2)))


def _trunk_relief(th, v):
    """Paired pearlescent dorsal rails framing a recessed neural trough."""
    fade = _smooth(0.06, 0.16, v) * (1.0 - _smooth(0.84, 0.96, v))
    groove = -0.055 * _gauss(th, math.pi * 0.5, 0.14) * fade
    rails = 0.068 * (_gauss(th, math.pi * 0.5 - 0.30, 0.14)
                     + _gauss(th, math.pi * 0.5 + 0.30, 0.14)) * fade
    # Gentle lateral breathing folds along the mid-trunk flanks.
    breathe = 0.025 * math.sin(v * 26.0) * (math.cos(th) ** 2) * fade
    return 1.0 + groove + rails + breathe


def _trunk_point(th, v, lift=1.0):
    a = _axis(v)
    r = max(_radius(v), 0.018) * _trunk_relief(th, v) * lift
    return (a[0] + math.cos(th) * r * 1.16,
            a[1] + math.sin(th) * r * 0.56,
            a[2])


def _finger_points(tier, side, f):
    """One cerata finger's control points, mid-web anchor, and tip."""
    a = _axis(tier['t'])
    rr = _radius(tier['t'])
    # Deep flank root inside the trunk so shoulder joins solidly.
    root_in = (a[0] + side * rr * 0.62, a[1] + rr * 0.10, a[2] + f * 0.04)
    root = (a[0] + side * rr * 1.02, a[1] + rr * 0.28, a[2])
    fan = (root[0] + side * 0.68,
           root[1] + (0.28 if tier['cradle'] else 0.48),
           root[2] - 0.05)
    length = tier['len'] * (1.0 - 0.22 * abs(f))
    points = [
        root_in,
        (root[0] + side * 0.34, root[1] + 0.17, root[2] - 0.05),
        fan,
    ]
    if tier['cradle']:
        d = _n3((side * (0.95 + 0.25 * abs(f)),
                 0.10 + 0.35 * f,
                 -0.55 + 1.0 * f))
        p3 = (fan[0] + d[0] * length * 0.36,
              fan[1] + d[1] * length * 0.36 - 0.06,
              fan[2] + d[2] * length * 0.36)
        p4 = (fan[0] + d[0] * length * 0.70,
              fan[1] + d[1] * length * 0.70 - 0.20,
              fan[2] + d[2] * length * 0.70 + 0.02)
        tip = (fan[0] + d[0] * length - side * 0.34,
               fan[1] + d[1] * length - 0.05,
               fan[2] + d[2] * length + 0.06)
    else:
        d = _n3((side * (0.85 + 0.30 * abs(f)),
                 0.55 + 0.30 * f,
                 tier['sweep'] + 1.0 * f))
        p3 = (fan[0] + d[0] * length * 0.36,
              fan[1] + d[1] * length * 0.36 + 0.10,
              fan[2] + d[2] * length * 0.36)
        p4 = (fan[0] + d[0] * length * 0.70 + side * 0.05,
              fan[1] + d[1] * length * 0.70 + 0.22,
              fan[2] + d[2] * length * 0.70 + 0.04)
        tip = (fan[0] + d[0] * length,
               fan[1] + d[1] * length + 0.26,
               fan[2] + d[2] * length + 0.10)
    points.extend((p3, p4, tip))
    return points, tip


def _pouch(u, v):
    """Sculpted ventral rescue pouch with gentle ribbed docking folds."""
    t = 0.12 + 0.45 * v
    a = _axis(t)
    r = max(_radius(t), 0.03)
    phi = (u * 2.0 - 1.0) * 0.96
    end_taper = math.sin(math.pi * _clamp01(v)) ** 0.58
    x = a[0] + math.sin(phi) * r * 1.16
    y_belly = a[1] - math.cos(phi) * r * 0.54
    # Gentle lateral docking-fold ribs framing the central sheltered chamber.
    lips = 0.06 * (math.sin(math.pi * u) ** 0.6) * (math.cos((u - 0.5) * math.pi * 4.0) ** 2)
    dip = (0.34 * math.sin(math.pi * u) ** 1.15 + lips) * end_taper
    return (x, y_belly - dip, a[2])


def _pouch_dip(t):
    v = (t - 0.12) / 0.45
    return 0.34 * math.sin(math.pi * _clamp01(v)) ** 0.58


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Blue Pilgrim guardian sea slug (cutter class)."""
    d = 0 if detail < 0 else (3 if detail > 3 else int(detail))
    mult = _MULT[d]

    def seg(n, lo=4):
        return max(lo, int(round(n * mult)))

    dorsal = sf.sculpt_color(_DORSAL)
    flank = sf.sculpt_color(_FLANK)
    belly = sf.sculpt_color(_BELLY)
    pearl = sf.sculpt_color(_PEARL)
    web_root = sf.sculpt_color(_WEB_ROOT)
    web_mid = sf.sculpt_color(_WEB_MID)
    web_edge = sf.sculpt_color(_WEB_EDGE)
    pouch_in = sf.sculpt_color(_POUCH_IN)
    vein_cyan = sf.sculpt_color(_VEIN_CYAN)
    vein_violet = sf.sculpt_color(_VEIN_VIOLET)
    warm = sf.sculpt_color(_WARM)

    glow_cyan = sf.sculpt_color_scale(vein_cyan, 0.84)
    glow_violet = sf.sculpt_color_scale(vein_violet, 0.72)
    glow_warm = sf.sculpt_color_scale(warm, 0.88)

    parts0 = len(parts)
    glow0 = len(glow)

    # ── SINUOUS FLATTENED LIVING TRUNK ─────────────────────────────────────
    def trunk(u, v):
        return _trunk_point(u * TAU, v)

    def trunk_color(u, v):
        th = u * TAU
        sy = math.sin(th)
        target = dorsal if sy > 0.0 else belly
        col = sf.sculpt_color_lerp(flank, target, abs(sy) ** 0.70)
        fade = _smooth(0.06, 0.16, v) * (1.0 - _smooth(0.84, 0.96, v))
        rails = (_gauss(th, math.pi * 0.5 - 0.30, 0.16)
                 + _gauss(th, math.pi * 0.5 + 0.30, 0.16)) * fade
        col = sf.sculpt_color_lerp(col, pearl, rails * 0.62)
        groove = _gauss(th, math.pi * 0.5, 0.12) * fade
        col = sf.sculpt_color_scale(col, 1.0 - 0.32 * groove)
        # Subtle lateral breathing-pleat shading.
        pleat = (0.5 + 0.5 * math.sin(v * 26.0)) * (math.cos(th) ** 2) * fade
        return sf.sculpt_color_lerp(col, pearl, pleat * 0.14)

    sf.sculpt_surface(parts, 'trunk', trunk, hull_mat,
                      seg(40, 10), seg(84, 14), trunk_color)

    # ── PAIRED RHINOPHORES (curled pearlescent-violet sensory horns) ───────
    for side, tag in ((1.0, 's'), (-1.0, 'p')):
        sf.sculpt_tendril(parts, 'rhinophore-%s' % tag, [
            (side * 0.08, 0.14, -3.60),
            (side * 0.11, 0.28, -3.82),
            (side * 0.18, 0.46, -4.14),
            (side * 0.14, 0.56, -4.44),
        ], 0.044, hull_mat,
            lambda t, c0=flank, c1=pearl: sf.sculpt_color_lerp(c0, c1, t * 0.72),
            tip=0.009, segments=seg(28, 6), sides=seg(8, 4))

    # ── DORSAL NEURAL VEIN (hugging the spine trough between pearl rails) ──
    spine_pts = []
    for k in range(15):
        u = k / 14.0
        vv = 0.08 + 0.82 * u
        lift = 0.78 if (k == 0 or k == 14) else 0.992
        spine_pts.append(_trunk_point(math.pi * 0.5, vv, lift))
    sf.sculpt_tendril(
        glow, 'nerve-dorsal-spine', spine_pts, 0.026, glow_mat,
        lambda u, c0=glow_cyan, c1=glow_violet: sf.sculpt_color_lerp(c0, c1, 0.50 * u),
        tip=0.012, segments=seg(42, 8), sides=seg(6, 4),
        pulse=0.38, pulse_freq=5.0,
    )

    # ── CERATA WING-CRADLE TIERS + TRANSLUCENT WEBBING MEMBRANES ───────────
    for side, stag in ((1.0, 's'), (-1.0, 'p')):
        for tier in _TIERS:
            n = tier['n'] if d >= 1 else max(3, tier['n'] - 2)
            mid = n // 2
            # Sculpted webbed membrane blooming across the spread cerata fan
            # (from fan origin pts[2] out to ~74% toward the fingertips pts[5])
            # so each tier reads as a graceful winged guardian cradle.
            def web_fn(u, v, tier=tier, side=side):
                f = u - 0.5
                pts, _tip = _finger_points(tier, side, f)
                # Scallop inward between adjacent fingers along the free outer edge.
                scallop = 0.18 * (0.5 - 0.5 * math.cos(u * math.pi * (n - 1) * 2.0)) * (v ** 1.3)
                s = v * (0.76 - scallop)
                # Map s in [0..0.76] along the spread fan pts[2..5].
                idx_f = 2.0 + s * 3.0
                i0 = min(4, int(idx_f))
                i1 = min(5, i0 + 1)
                frac = idx_f - i0
                p0, p1 = pts[i0], pts[i1]
                return (p0[0] + (p1[0] - p0[0]) * frac,
                        p0[1] + (p1[1] - p0[1]) * frac,
                        p0[2] + (p1[2] - p0[2]) * frac)

            def web_col(u, v, n=n):
                base = sf.sculpt_color_lerp(web_root, web_mid, _smooth(0.0, 0.55, v))
                base = sf.sculpt_color_lerp(base, web_edge, _smooth(0.45, 1.0, v) * 0.78)
                ray = (0.5 + 0.5 * math.cos(u * math.pi * (n - 1) * 2.0)) ** 3
                return sf.sculpt_color_lerp(base, pearl, ray * (0.20 + 0.20 * v))

            sf.sculpt_surface(
                parts, 'cerata-web-%s-%s' % (tier['tag'], stag), web_fn,
                hull_mat, seg(22, 5), seg(10, 4), web_col, thickness=0.015,
            )

            # Shoulder nerve branch connecting spine trough into each cerata hub.
            if d >= 1:
                a_t = _axis(tier['t'])
                rr_t = _radius(tier['t'])
                hub_pts = [
                    _trunk_point(math.pi * 0.5, tier['t'], 0.85),
                    _trunk_point(0.55 if side > 0 else math.pi - 0.55, tier['t'], 1.005),
                    (a_t[0] + side * (rr_t * 1.10 + 0.50),
                     a_t[1] + rr_t * 0.34 + (0.22 if tier['cradle'] else 0.38),
                     a_t[2] - 0.04),
                ]
                sf.sculpt_tendril(
                    glow, 'cerata-nerve-%s-%s' % (tier['tag'], stag),
                    hub_pts, 0.022, glow_mat,
                    lambda t, c0=glow_violet, c1=glow_cyan: sf.sculpt_color_lerp(c0, c1, t),
                    tip=0.010, segments=seg(14, 4), sides=seg(5, 4),
                )

            # Individual curved cerata fingers (shaded root-indigo -> pearl tip).
            for j in range(n):
                f = (j / (n - 1)) - 0.5
                points, tip = _finger_points(tier, side, f)
                sf.sculpt_tendril(
                    parts, 'cerata-%s-%s%d' % (tier['tag'], stag, j),
                    points, tier['r'] * 1.55, hull_mat,
                    lambda t, c0=dorsal, c1=web_mid, c2=pearl: (
                        sf.sculpt_color_lerp(c0, c1, t * 2.0) if t < 0.5
                        else sf.sculpt_color_lerp(c1, c2, (t - 0.5) * 2.0 * 0.85)
                    ),
                    tip=0.013, segments=seg(32, 6), sides=seg(9, 4),
                )
                if j == mid:
                    # Warm sanctuary fingertip lure fused directly onto distal segment.
                    p_pre = points[-2]
                    lure_pts = [
                        ((p_pre[0] + tip[0]) * 0.5,
                         (p_pre[1] + tip[1]) * 0.5,
                         (p_pre[2] + tip[2]) * 0.5),
                        tip,
                    ]
                    sf.sculpt_tendril(
                        glow, 'cerata-light-%s-%s' % (tier['tag'], stag),
                        lure_pts, 0.026, glow_mat,
                        lambda t, c0=glow_cyan, c1=glow_warm: sf.sculpt_color_lerp(c0, c1, t),
                        tip=0.032, segments=seg(8, 4), sides=seg(6, 4),
                    )

    # ── PROTECTED VENTRAL RESCUE POUCH & GENTLE DOCKING FOLDS ──────────────
    def pouch_color(u, v):
        # Soft pearlescent docking lips framing a sheltered violet-opal belly bay.
        edge = abs(u - 0.5) * 2.0
        lip = _gauss(edge, 0.68, 0.18) * math.sin(math.pi * _clamp01(v))
        col = sf.sculpt_color_lerp(pouch_in, belly, _smooth(0.15, 0.90, edge))
        return sf.sculpt_color_lerp(col, pearl, lip * 0.65)

    sf.sculpt_surface(parts, 'pouch', _pouch, hull_mat,
                      seg(36, 8), seg(40, 8), pouch_color, thickness=0.018)

    # Continuous flush bioluminescent guide-vein along the pouch crest & aft belly.
    seam_pts = []
    for k in range(13):
        u = k / 12.0
        t = 0.16 + 0.74 * u
        a = _axis(t)
        dip = _pouch_dip(t) if t <= 0.57 else 0.0
        bury = 0.06 if (k == 0 or k == 12) else -0.012
        seam_pts.append((a[0], a[1] - _radius(t) * 0.56 - dip + bury, a[2]))
    sf.sculpt_tendril(
        glow, 'seam-ventral-guide', seam_pts, 0.028, glow_mat,
        lambda u, c0=glow_warm, c1=glow_cyan: sf.sculpt_color_lerp(c0, c1, _smooth(0.15, 0.75, u)),
        tip=0.013, segments=seg(36, 6), sides=seg(6, 4),
        pulse=0.36, pulse_freq=5.0,
    )

    # One uniform fit: longitudinal span becomes exactly l, no distortion.
    sf.fit_sculpt(parts[parts0:] + glow[glow0:], l)
