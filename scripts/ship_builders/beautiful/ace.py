"""Beautiful Ones Ace — NEEDLEWAKE (swift-bonded reef squid hunter).

Approved Needlewake reef-squid body plan elevated in Pass C:
- Seamless contoured cephalon-to-mantle body with muscular collar flare,
  dorsal pen ridge ribs, and longitudinal muscle flutes (eliminating the
  pinched sphere-on-capsule join).
- Taut swept manta-squid rear fins with pearlescent leading-edge ribs,
  sculpted radial fin rays, and iridescent amethyst-to-cyan veining.
- Bright continuous bioluminescent cyan-violet nerve lines hugging the
  dorsal-lateral mantle grooves and branching cleanly onto the fin roots.
- Controlled healed-scar asymmetry on the starboard dorsal mantle: a pale
  pearlescent scar welt curving obliquely across the flank, subtly
  rerouting the starboard nerve conduit and notching the starboard fin.
- Eight S-curved brachial arms joined by a translucent interbrachial web
  collar, plus two longer sinuous sensory streamers with integrated warm
  bioluminescent tips (zero detached orbs).

Envelope (driver): l = 7.2, b = l*0.40 = 2.88, h = l*0.20 = 1.44.
Normalized to exact class length by one uniform sf.fit_sculpt at the end.
"""
import math

from . import surface as sf

TAU = math.pi * 2.0

# Pass C living-tissue palette aligned with 06-beautiful-ones-ship.png.
_DORSAL = '#1d1c44'       # abyssal indigo-violet dorsal mantle
_FLANK = '#363268'        # twilight amethyst flank
_BELLY = '#a0b2c6'        # cool sea-pearl underside
_PEARL = '#cfc4e0'        # pearlescent ivory-lavender ridges & collar
_SCAR = '#dfd7eb'         # pale healed scar tissue welt
_FIN_ROOT = '#2d2158'     # deep violet fin root
_FIN_MID = '#6248a8'      # iridescent amethyst fin body
_FIN_EDGE = '#74c4e2'     # cyan-veined fin margin
_VEIN_CYAN = '#48e6ff'    # crisp cyan nerve conduit
_VEIN_VIOLET = '#9658ff'  # electric-violet sub-vein
_WARM = '#f2aa68'         # warm sensory tip & brow glint
_DARK = '#11182c'         # recessed orbital crease

_MULT = {3: 1.0, 2: 0.55, 1: 0.30, 0: 0.18}


def _seg(n, mult, minimum=4):
    return max(minimum, int(round(n * mult)))


def _clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def _smooth(a, b, x):
    t = _clamp01((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def _gauss(x, c, w):
    return math.exp(-((x - c) * (x - c)) / (2.0 * w * w))


# Continuous cephalon + collar + tapered squid mantle spine (v in [0, 1]).
# Nose/brachial hub near z = -2.85, collar lip near v = 0.19, tail tip z = +4.65.
def _axis_at(v):
    return (0.0,
            0.03 + 0.11 * math.sin(math.pi * _clamp01(v)),
            -2.85 + 7.50 * v)


def _rad_at(v):
    """Continuous contoured squid profile: sleek head flowing seamlessly into mantle."""
    v = _clamp01(v)
    # One continuous hydrodynamic squid contour with a gentle muscular collar
    # shelf around v = 0.22 — zero double-pinch waist.
    hull = 0.89 * (math.sin(math.pi * (v ** 0.76)) ** 0.72)
    collar = 0.08 * _gauss(v, 0.22, 0.055)
    head_taper = 0.74 + 0.26 * _smooth(0.08, 0.24, v)
    return max(hull * head_taper + collar, 0.018)


def _mantle_relief(th, v):
    """Sculpted dorsal pen ridge, muscular mantle flutes, and healed starboard scar."""
    # Paired pearlescent dorsal pen ribs framing a central neural groove.
    dorsal_groove = -0.032 * _gauss(th, math.pi * 0.5, 0.14) * _smooth(0.20, 0.30, v) * (1.0 - _smooth(0.84, 0.97, v))
    pen_ribs = (0.042 * (_gauss(th, math.pi * 0.5 - 0.28, 0.13)
                         + _gauss(th, math.pi * 0.5 + 0.28, 0.13))
                * _smooth(0.18, 0.28, v) * (1.0 - _smooth(0.82, 0.96, v)))
    # Subtle longitudinal muscle flutes along the flanks.
    flute = 0.018 * math.cos(th * 6.0) * _smooth(0.22, 0.35, v) * (1.0 - _smooth(0.82, 0.96, v))
    # Controlled healed-scar asymmetry: oblique welt on starboard upper flank (th ~ 0.65).
    scar_dist = (th - (0.58 + 0.35 * (v - 0.44))) / 0.10
    scar_v = (v - 0.46) / 0.10
    scar = 0.038 * math.exp(-0.5 * (scar_dist * scar_dist * 4.0 + scar_v * scar_v))
    return 1.0 + dorsal_groove + pen_ribs + flute + scar


def _body_point(th, v, lift=1.0):
    ax, ay, az = _axis_at(v)
    r = _rad_at(v) * _mantle_relief(th, v) * lift
    # Slightly flattened dorsoventrally for predatory sleekness.
    sy = 0.88 if v > 0.18 else 0.84
    return (ax + math.cos(th) * r, ay + math.sin(th) * r * sy, az)


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Needlewake swift-bonded hunter (ace class)."""
    detail = max(0, min(3, int(detail)))
    mult = _MULT[detail]

    dorsal = sf.sculpt_color(_DORSAL)
    flank = sf.sculpt_color(_FLANK)
    belly = sf.sculpt_color(_BELLY)
    pearl = sf.sculpt_color(_PEARL)
    scar_col = sf.sculpt_color(_SCAR)
    fin_root = sf.sculpt_color(_FIN_ROOT)
    fin_mid = sf.sculpt_color(_FIN_MID)
    fin_edge = sf.sculpt_color(_FIN_EDGE)
    vein_cyan = sf.sculpt_color(_VEIN_CYAN)
    vein_violet = sf.sculpt_color(_VEIN_VIOLET)
    warm = sf.sculpt_color(_WARM)
    dark = sf.sculpt_color(_DARK)

    glow_cyan = sf.sculpt_color_scale(vein_cyan, 0.86)
    glow_violet = sf.sculpt_color_scale(vein_violet, 0.74)
    glow_warm = sf.sculpt_color_scale(warm, 0.88)

    start_parts = len(parts)
    start_glow = len(glow)

    # ── SEAMLESS MANTLE + CEPHALON BODY ───────────────────────────────────
    def mantle_fn(u, v):
        return _body_point(u * TAU, v)

    def mantle_color(u, v):
        th = u * TAU
        sy = math.sin(th)
        target = dorsal if sy > 0.0 else belly
        col = sf.sculpt_color_lerp(flank, target, abs(sy) ** 0.72)
        # Subtle tiger-wave squid chromatophore banding along the upper mantle.
        band = (0.5 + 0.5 * math.sin(v * 30.0 + math.cos(th) * 1.4)) * max(0.0, sy)
        col = sf.sculpt_color_scale(col, 1.0 - 0.14 * band * _smooth(0.22, 0.34, v))
        # Pearlescent collar lip & paired dorsal pen ridges.
        collar_ring = _gauss(v, 0.215, 0.032) * (0.45 + 0.55 * max(0.0, sy))
        pen = (_gauss(th, math.pi * 0.5 - 0.28, 0.14)
               + _gauss(th, math.pi * 0.5 + 0.28, 0.14)) * _smooth(0.20, 0.30, v) * (1.0 - _smooth(0.84, 0.96, v))
        col = sf.sculpt_color_lerp(col, pearl, min(0.72, collar_ring * 0.42 + pen * 0.55))
        # Darken the central dorsal neural channel.
        groove = _gauss(th, math.pi * 0.5, 0.12) * _smooth(0.20, 0.30, v)
        col = sf.sculpt_color_scale(col, 1.0 - 0.30 * groove)
        # Controlled healed scar highlight on starboard upper flank.
        sd = (th - (0.58 + 0.35 * (v - 0.44))) / 0.10
        sv = (v - 0.46) / 0.10
        scar_w = math.exp(-0.5 * (sd * sd * 4.2 + sv * sv))
        return sf.sculpt_color_lerp(col, scar_col, scar_w * 0.75)

    sf.sculpt_surface(parts, 'ace-mantle', mantle_fn, hull_mat,
                      _seg(48, mult, 10), _seg(96, mult, 14), mantle_color)

    # ── HEALED SCAR WELT (asymmetric starboard veteran mark) ───────────────
    if detail >= 1:
        scar_pts = []
        for k in range(7):
            u = k / 6.0
            vv = 0.37 + 0.18 * u
            th = 0.58 + 0.35 * (vv - 0.44)
            lift = 0.88 if (k == 0 or k == 6) else 0.996
            scar_pts.append(_body_point(th, vv, lift))
        sf.sculpt_tendril(parts, 'ace-healed-scar', scar_pts, 0.026,
                          hull_mat, scar_col, tip=0.012,
                          segments=_seg(20, mult, 5), sides=_seg(6, mult, 4))

    # ── TAUT SWEPT MANTA-SQUID FINS (pearlescent ribs + veined membrane) ──
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'

        def fin_fn(u, v, side=side):
            t = 0.34 + 0.64 * v
            ax, ay, az = _axis_at(t)
            r = max(_rad_at(t), 0.02)
            # Swept predator wing silhouette: sharper forward leading edge,
            # taut swept tip, subtle healed notch on starboard trailing margin.
            notch = (1.0 - 0.14 * _gauss(v, 0.72, 0.07) * u) if side > 0 else 1.0
            f_len = (1.78 * (max(math.sin(math.pi * (v ** 0.78)), 0.0) ** 0.75)
                     * (1.0 + 0.05 * math.sin(v * 11.0 + side)) * notch)
            # Root deeply inside mantle (r * 0.70) so fin joins cleanly.
            x = ax + side * (r * 0.70 + (r * 0.25 + f_len) * u)
            ray_rib = 0.022 * math.sin(v * math.pi * 16.0) * u * (1.0 - 0.3 * u)
            wave = (f_len / 1.78) * u
            y = (ay + (0.08 * u + 0.24 * u * u) * f_len / 1.78
                 + 0.11 * math.sin(v * 6.5 + u * 2.2 + side * 1.8) * wave + ray_rib)
            z = az + u * f_len * 0.74
            return (x, y, z)

        def fin_color(u, v):
            base = sf.sculpt_color_lerp(fin_root, fin_mid, _smooth(0.0, 0.55, u))
            base = sf.sculpt_color_lerp(base, fin_edge, _smooth(0.42, 1.0, u) * 0.80)
            ray = (0.5 + 0.5 * math.cos(v * math.pi * 16.0 + u * 2.4)) ** 3
            col = sf.sculpt_color_lerp(base, pearl, ray * (0.18 + 0.24 * u))
            lead = _gauss(v, 0.16, 0.12) * (1.0 - 0.3 * u)
            return sf.sculpt_color_lerp(col, pearl, lead * 0.45)

        sf.sculpt_surface(parts, 'ace-fin-%s' % tag, fin_fn, hull_mat,
                          _seg(30, mult, 5), _seg(58, mult, 8),
                          fin_color, thickness=0.018)

        # Pearlescent leading-edge muscular rib along the swept fin front.
        lead_pts = [fin_fn(u, 0.14 + 0.24 * u) for u in (0.0, 0.25, 0.52, 0.78, 0.96)]
        sf.sculpt_tendril(parts, 'ace-fin-rib-%s' % tag, lead_pts, 0.042,
                          hull_mat, pearl, tip=0.010,
                          segments=_seg(26, mult, 5), sides=_seg(7, mult, 4))

    # ── BRIGHT BIOLUMINESCENT NERVE CONDUITS (hugging mantle + fin roots) ──
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        pts = []
        for k in range(15):
            u = k / 14.0
            vv = 0.15 + 0.78 * u
            # Starboard nerve curves gently around the healed scar welt.
            scar_detour = (0.14 * _gauss(vv, 0.46, 0.08)) if side > 0 else 0.0
            base_th = 0.26 + 0.14 * math.sin(u * math.pi) + scar_detour
            th = base_th if side > 0 else (math.pi - base_th)
            lift = 0.78 if (k == 0 or k == 14) else 0.990
            pts.append(_body_point(th, vv, lift))
        sf.sculpt_tendril(
            glow, 'ace-nerve-%s' % tag, pts, 0.025, glow_mat,
            lambda u, c0=glow_cyan, c1=glow_violet: sf.sculpt_color_lerp(c0, c1, 0.48 * u),
            tip=0.010, segments=_seg(44, mult, 8), sides=_seg(6, mult, 4),
            pulse=0.35, pulse_freq=7.0,
        )
        # Secondary branching nerve sweeping from mid-mantle onto the fin root.
        if detail >= 1:
            ax0, ay0, az0 = _axis_at(0.50)
            r0 = _rad_at(0.50)
            ax1, ay1, az1 = _axis_at(0.72)
            r1 = _rad_at(0.72)
            branch_pts = [
                _body_point(0.28 if side > 0 else math.pi - 0.28, 0.44, 0.85),
                (ax0 + side * (r0 * 1.02), ay0 + 0.06, az0 + 0.18),
                (ax1 + side * (r1 + 0.62), ay1 + 0.14, az1 + 0.45),
                (ax1 + side * (r1 + 0.95), ay1 + 0.18, az1 + 0.76),
            ]
            sf.sculpt_tendril(
                glow, 'ace-fin-vein-%s' % tag, branch_pts, 0.018, glow_mat,
                lambda u, c0=glow_violet, c1=glow_cyan: sf.sculpt_color_lerp(c0, c1, u),
                tip=0.007, segments=_seg(22, mult, 5), sides=_seg(5, mult, 4),
            )

    # ── RECESSED ORBITAL CREASES + SENSORY BROW SLITS ──────────────────────
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        crease_pts, slit_pts = [], []
        for k in range(6):
            u = k / 5.0
            vv = 0.065 + 0.085 * u
            ang = 0.34 + 0.14 * math.sin(u * math.pi)
            th = ang if side > 0 else (math.pi - ang)
            lift_c = 0.86 if (k == 0 or k == 5) else 0.996
            crease_pts.append(_body_point(th, vv, lift_c))
            slit_pts.append(_body_point(th - side * 0.04, vv, 0.985 if 0 < k < 5 else 0.84))
        sf.sculpt_tendril(parts, 'ace-orbit-%s' % tag, crease_pts, 0.026,
                          hull_mat, dark, tip=0.014,
                          segments=_seg(14, mult, 4), sides=_seg(6, mult, 4))
        sf.sculpt_tendril(glow, 'ace-sense-%s' % tag, slit_pts, 0.017,
                          glow_mat, glow_cyan, tip=0.009,
                          segments=_seg(14, mult, 4), sides=_seg(5, mult, 4))

    # ── INTERBRACHIAL WEB COLLAR (deeply scalloped along the 8 arm roots) ──
    def web_fn(u, v):
        th = u * TAU
        # Peaks ride the 8 arm roots (th = k/8*TAU + 0.22); troughs scallop deep
        # back between arms so it reads as delicate organic squid webbing.
        arm_peak = 0.5 + 0.5 * math.cos(th * 8.0 - 1.76)
        reach = v * (0.42 + 0.58 * (arm_peak ** 1.4))
        r = 0.28 + 0.16 * math.sin(math.pi * 0.5 * reach)
        z = -2.42 - 0.82 * reach
        return (r * math.cos(th), r * math.sin(th) * 0.88 + 0.03, z)

    def web_color(u, v):
        th = u * TAU
        rib = (0.5 + 0.5 * math.cos(th * 8.0 - 1.76)) ** 2
        base = sf.sculpt_color_lerp(dorsal, fin_mid, v * 0.85)
        return sf.sculpt_color_lerp(base, fin_edge, rib * 0.30 + v * 0.22)

    sf.sculpt_surface(parts, 'ace-arm-web', web_fn, hull_mat,
                      _seg(32, mult, 8), _seg(10, mult, 4),
                      web_color, thickness=0.012)

    # ── EIGHT S-CURVED BRACHIAL ARMS (rooted deeply inside cephalon) ───────
    arm_segments = _seg(48, mult, 8)
    arm_sides = _seg(8, mult, 4)
    for k in range(8):
        th = (k / 8.0) * TAU + 0.22
        wob = 0.12 * math.sin(k * 2.7)
        len_k = 1.0 + 0.07 * math.sin(k * 2.3)

        def P(r, dth, z, th=th, len_k=len_k):
            return (r * math.cos(th + dth),
                    r * math.sin(th + dth) * 0.90 + 0.03,
                    z * len_k)

        sf.sculpt_tendril(parts, 'ace-arm-%d' % k, [
            P(0.24, 0.00, -2.38),
            P(0.34, 0.02, -2.80),
            P(0.58, 0.12, -3.48),
            P(0.72, 0.30 + wob, -4.18),
            P(0.60, 0.52 + wob, -4.72),
            P(0.34, 0.72 + wob, -5.02 - 0.15 * math.sin(k * 1.9)),
        ], 0.088, hull_mat,
            lambda t, c0=flank, c1=pearl: sf.sculpt_color_lerp(c0, c1, t ** 1.3 * 0.65),
            tip=0.013, segments=arm_segments, sides=arm_sides)

    # ── TWO SENSORY STREAMERS (travelling wave + integrated warm glow tips) ─
    streamer_segments = _seg(84, mult, 10)
    streamer_sides = _seg(8, mult, 4)
    for side in (-1, 1):
        tag = 'port' if side < 0 else 'stbd'
        pts = [(side * 0.16, 0.14, -2.25)]
        for j in range(7):
            t = j / 6.0
            pts.append((
                side * (0.28 + 1.15 * t) + 0.12 * math.sin(t * 8.0 + side * 2.0),
                0.28 + 0.55 * t + 0.10 * math.sin(t * 6.0 + side),
                -2.62 - 3.68 * t,
            ))
        sf.sculpt_tendril(
            parts, 'ace-streamer-%s' % tag, pts, 0.052, hull_mat,
            lambda t, c0=flank, c1=fin_edge: sf.sculpt_color_lerp(c0, c1, t * 0.60),
            tip=0.009, segments=streamer_segments, sides=streamer_sides,
        )
        # Integrated luminous tip sleeve hugging the distal segment (no detached orb!).
        tip_pts = [pts[-3], pts[-2], pts[-1]]
        sf.sculpt_tendril(
            glow, 'ace-streamer-tip-%s' % tag, tip_pts, 0.020, glow_mat,
            lambda t, c0=glow_cyan, c1=glow_warm: sf.sculpt_color_lerp(c0, c1, t),
            tip=0.024, segments=_seg(12, mult, 4), sides=_seg(6, mult, 4),
        )

    # ── UNIFORM FIT ────────────────────────────────────────────────────────
    sf.fit_sculpt(parts[start_parts:] + glow[start_glow:], l)
