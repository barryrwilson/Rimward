"""Beautiful Ones Heavy — VELVET BASTION (cuttlefish shieldback defender).

Approved Velvet Bastion cuttlefish body plan elevated in Pass C:
- Broad muscular oval mantle with three deep overlapping chevron dorsal
  muscle swells, framed by sculpted pearlescent ivory-lavender rib arches
  and recessed dark-indigo inter-mantle troughs (echoing the braided rib
  architecture of 06-beautiful-ones-ship.png).
- Subtle cuttlefish tiger-wave chromatophore mottling across the satin
  indigo-violet back meeting a cool sea-pearl pleated underside.
- Continuous undulating shielding fin skirt rooted deeply along both
  flanks, reinforced by a pearlescent muscular root-rib, sculpted radial
  fin rays, and iridescent amethyst-to-cyan veined membrane shading.
- Luminous biological threat-display organs (never barrels): flush
  recessed crescent pockets along the upper flanks and braided cyan-violet
  bioluminescent veins nestled inside the dorsal mantle troughs.
- Formidable anterior lotus arm crown (eight muscular arms united by a
  ribbed interbrachial web hood) and paired clubbed focus tentacles with
  integrated cyan-warm bioluminescent inner veins.

Envelope (driver): l = 17.0, b = l*0.52 = 8.84, h = l*0.34 = 5.78.
Normalized to exact class length by one uniform sf.fit_sculpt at the end.
"""
import math

from . import surface as sf

_PI = math.pi
_TAU = math.pi * 2.0

# Pass C living-tissue palette aligned with 06-beautiful-ones-ship.png.
_DORSAL = '#221c4a'       # deep indigo-violet shieldback mantle
_FLANK = '#46387c'        # satin twilight-amethyst shoulder
_BELLY = '#a6b6c8'        # cool sea-pearl underside
_PEARL = '#d2c8e2'        # pearlescent ivory-lavender muscular rib arches
_TROUGH = '#141530'       # dark recessed inter-mantle channel
_FIN_ROOT = '#2d2158'     # deep violet fin-skirt base
_FIN_MID = '#6148a8'      # iridescent amethyst shielding skirt
_FIN_EDGE = '#74c4e4'     # luminous cyan-veined skirt margin
_VEIN_CYAN = '#48e6ff'    # crisp cyan threat-organ core
_VEIN_VIOLET = '#9658ff'  # electric-violet dorsal rib-lattice
_WARM = '#f0a668'         # warm symbiotic focus-tendril glow
_DARK = '#11172a'         # recessed sensory crease

_MULT = {3: 1.0, 2: 0.55, 1: 0.30, 0: 0.18}
_Z0, _LEN = -4.3, 8.6


def _clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def _smooth(a, b, x):
    t = _clamp01((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def _gauss(x, c, w):
    return math.exp(-((x - c) * (x - c)) / (2.0 * w * w))


def _seg(base, mult, lo=4):
    return max(lo, int(round(base * mult)))


def _shape(v):
    return math.sin(_PI * _clamp01(v) ** 1.22) ** 0.72


def _prof(v):
    """Return (z, rx, ry, cy) of the broad thick oval mantle at v."""
    s = _shape(v)
    return (_Z0 + v * _LEN,
            2.76 * s + 0.02,
            1.72 * s + 0.02,
            0.12 * math.sin(_PI * v))


def _dorsal_swell(th, v):
    """Three overlapping chevron muscular mantle swells + recessed troughs."""
    # Sweeping biological chevron curve echoing 06-beautiful-ones-ship.png.
    v_chev = v - 0.125 * (math.cos(th) ** 2)
    swells = (0.19 * _gauss(v_chev, 0.28, 0.088)
              + 0.28 * _gauss(v_chev, 0.51, 0.115)
              + 0.21 * _gauss(v_chev, 0.74, 0.092))
    troughs = (-0.068 * _gauss(v_chev, 0.39, 0.036)
               - 0.068 * _gauss(v_chev, 0.63, 0.036))
    ribs = 0.022 * math.cos(th * 8.0) * _smooth(0.16, 0.30, v) * (1.0 - _smooth(0.82, 0.96, v))
    return swells + troughs + ribs


def _surf_point(th, v, k=1.0):
    """Mantle surface point with layered chevron dorsal swells and flank pockets."""
    z, rx, ry, cy = _prof(v)
    dorsal_mask = max(0.0, math.sin(th)) ** 1.85
    # Gentle ventral longitudinal keel pleats for organic texture below.
    ventral_pleat = 0.018 * math.cos(th * 10.0) * (max(0.0, -math.sin(th)) ** 1.5) * math.sin(_PI * _clamp01(v))
    # Subtle recessed threat-organ pockets along both upper flanks.
    flank_s = abs(math.sin(th) - 0.26)
    pocket = 0.0
    for pc in (0.36, 0.52, 0.68):
        pocket = max(pocket, math.exp(-0.5 * (((v - pc) / 0.042) ** 2 + (flank_s / 0.14) ** 2)))
    f = (1.0 + _dorsal_swell(th, v) * dorsal_mask + ventral_pleat - 0.032 * pocket) * k
    return (math.cos(th) * rx * f, math.sin(th) * ry * f + cy, z)


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Velvet Bastion cuttlefish shieldback (heavy class)."""
    d = min(max(int(detail), 0), 3)
    mult = _MULT[d]

    dorsal = sf.sculpt_color(_DORSAL)
    flank = sf.sculpt_color(_FLANK)
    belly = sf.sculpt_color(_BELLY)
    pearl = sf.sculpt_color(_PEARL)
    trough = sf.sculpt_color(_TROUGH)
    fin_root = sf.sculpt_color(_FIN_ROOT)
    fin_mid = sf.sculpt_color(_FIN_MID)
    fin_edge = sf.sculpt_color(_FIN_EDGE)
    vein_cyan = sf.sculpt_color(_VEIN_CYAN)
    vein_violet = sf.sculpt_color(_VEIN_VIOLET)
    warm = sf.sculpt_color(_WARM)
    dark = sf.sculpt_color(_DARK)

    glow_cyan = sf.sculpt_color_scale(vein_cyan, 0.84)
    glow_violet = sf.sculpt_color_scale(vein_violet, 0.74)
    glow_warm = sf.sculpt_color_scale(warm, 0.86)

    p0, g0 = len(parts), len(glow)

    # ── LAYERED MUSCULAR MANTLE (countershaded + cuttlefish chromatophores) ─
    def back_color(u, v):
        th = u * _PI
        sy = math.sin(th)
        col = sf.sculpt_color_lerp(flank, dorsal, sy ** 0.75)
        # Cuttlefish chromatophore wave banding across the upper mantle.
        tiger = 0.5 + 0.5 * math.sin(v * 32.0 + math.cos(th * 2.0) * 1.8)
        col = sf.sculpt_color_scale(col, 1.0 - 0.16 * tiger * sy * _smooth(0.10, 0.25, v))
        # Pearlescent highlight along the 3 layered chevron mantle crests.
        v_chev = v - 0.125 * (math.cos(th) ** 2)
        crest = (_gauss(v_chev, 0.28, 0.045)
                 + _gauss(v_chev, 0.51, 0.055)
                 + _gauss(v_chev, 0.74, 0.045)) * (sy ** 1.3)
        col = sf.sculpt_color_lerp(col, pearl, min(0.60, crest * 0.54))
        # Darken recessed inter-mantle troughs and flank threat-organ pockets.
        val = (_gauss(v_chev, 0.39, 0.036) + _gauss(v_chev, 0.63, 0.036)) * (sy ** 1.2)
        flank_s = abs(sy - 0.26)
        pocket = 0.0
        for pc in (0.36, 0.52, 0.68):
            pocket = max(pocket, math.exp(-0.5 * (((v - pc) / 0.044) ** 2 + (flank_s / 0.15) ** 2)))
        return sf.sculpt_color_lerp(col, trough, min(0.85, val * 0.75 + pocket * 0.78))

    def belly_color(u, v):
        th = _PI + u * _PI
        sy = abs(math.sin(th))
        pleat = (0.5 + 0.5 * math.cos(th * 10.0)) * (sy ** 1.4) * math.sin(_PI * _clamp01(v))
        col = sf.sculpt_color_lerp(flank, belly, _smooth(0.0, 0.45, sy))
        return sf.sculpt_color_lerp(col, pearl, pleat * 0.22)

    sf.sculpt_surface(parts, 'bastion-mantle-back',
                      lambda u, v: _surf_point(u * _PI, v), hull_mat,
                      _seg(52, mult, 10), _seg(56, mult, 10), back_color)
    sf.sculpt_surface(parts, 'bastion-mantle-belly',
                      lambda u, v: _surf_point(_PI + u * _PI, v), hull_mat,
                      _seg(48, mult, 10), _seg(52, mult, 10), belly_color)

    # ── PEARLESCENT MUSCULAR MANTLE RIB ARCHES (06-beautiful-ones-ship DNA) ─
    arch_specs = ((0.27, 0.088), (0.50, 0.105), (0.73, 0.082))
    for ai, (av, arad) in enumerate(arch_specs):
        pts = []
        for k in range(13):
            u = k / 12.0
            th = 0.22 + (_PI - 0.44) * u
            vv = av + 0.125 * (math.cos(th) ** 2)
            lift = 0.80 if (k == 0 or k == 12) else 1.008
            pts.append(_surf_point(th, vv, lift))
        sf.sculpt_tendril(
            parts, 'bastion-arch-%d' % ai, pts, arad, hull_mat,
            lambda t, c0=flank, c1=pearl: sf.sculpt_color_lerp(c0, c1, math.sin(_PI * t) ** 0.65 * 0.85),
            tip=arad * 0.45, segments=_seg(30, mult, 8), sides=_seg(7, mult, 4),
        )

    # ── RECESSED DORSAL RIB-LATTICE VEINS (between the muscular mantles) ───
    if d >= 1:
        soft_violet = sf.sculpt_color_scale(vein_violet, 0.60)
        soft_cyan = sf.sculpt_color_scale(vein_cyan, 0.68)
        for ti, tv in enumerate((0.39, 0.63)):
            pts = []
            for k in range(11):
                u = k / 10.0
                th = 0.36 + (_PI - 0.72) * u
                vv = tv + 0.125 * (math.cos(th) ** 2)
                lift = 0.82 if (k == 0 or k == 10) else 0.994
                pts.append(_surf_point(th, vv, lift))
            sf.sculpt_tendril(
                glow, 'bastion-trough-vein-%d' % ti, pts, 0.036, glow_mat,
                lambda t, c0=soft_violet, c1=soft_cyan: sf.sculpt_color_lerp(c0, c1, math.sin(_PI * t) ** 1.4),
                tip=0.018, segments=_seg(28, mult, 6), sides=_seg(6, mult, 4),
                pulse=0.42, pulse_freq=5.0,
            )

    # ── CONTINUOUS UNDULATING SHIELDING FIN SKIRT + ROOT RIBS ──────────────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        def skirt_point(u, v, side=side):
            z, rx, _ry, cy = _prof(v)
            length = 1.15 * max(math.sin(_PI * v), 0.0) ** 1.18 + 0.002
            # Root deeply inboard (rx * 0.86) so the shielding skirt welds solidly.
            x = side * (rx * 0.86 + (rx * 0.14 + length) * u)
            edge = _smooth(0.0, 1.0, u)
            ray_rib = 0.026 * math.sin(v * _PI * 26.0) * edge * math.sin(_PI * v)
            y = cy + edge * (0.22 * math.sin(v * _PI * 9.0 + side * 0.6 + u * 2.0)
                             + 0.06 * math.sin(v * _PI * 19.0 + u * 3.1)) + ray_rib
            return (x, y, z + 0.08 * u * math.sin(v * _PI * 3.0))

        def skirt_color(u, v):
            base = sf.sculpt_color_lerp(fin_root, fin_mid, _smooth(0.0, 0.55, u))
            base = sf.sculpt_color_lerp(base, fin_edge, _smooth(0.45, 1.0, u) * 0.82)
            ray = (0.5 + 0.5 * math.cos(v * _PI * 26.0 + u * 2.0)) ** 3
            col = sf.sculpt_color_lerp(base, pearl, ray * (0.18 + 0.24 * u))
            # Pearlescent muscular root seam along the flank attachment.
            root_band = (1.0 - _smooth(0.0, 0.20, u)) * math.sin(_PI * v)
            return sf.sculpt_color_lerp(col, pearl, root_band * 0.45)

        sf.sculpt_surface(parts, 'bastion-skirt-' + tag, skirt_point,
                          hull_mat, _seg(20, mult, 4), _seg(96, mult, 12),
                          skirt_color, thickness=0.022)

    # ── LUMINOUS THREAT-DISPLAY ORGANS (biological vein crescents, no barrels)
    # Continuous sinuous flank threat-organ conduits nesting inside the three
    # recessed flank pockets, with rhythmic bioluminescent pulse swells.
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        pts = []
        for k in range(15):
            u = k / 14.0
            vv = 0.24 + 0.54 * u
            th_base = 0.25 + 0.05 * math.sin(u * _PI * 3.0)
            th = th_base if side > 0 else (_PI - th_base)
            lift = 0.80 if (k == 0 or k == 14) else 0.992
            pts.append(_surf_point(th, vv, lift))
        sf.sculpt_tendril(
            glow, 'bastion-threat-organ-' + tag, pts, 0.068, glow_mat,
            lambda u, c0=glow_cyan, c1=glow_violet: sf.sculpt_color_lerp(c0, c1, 0.45 * (0.5 - 0.5 * math.cos(u * _TAU * 3.0))),
            tip=0.032, segments=_seg(40, mult, 8), sides=_seg(6, mult, 4),
            pulse=0.52, pulse_freq=3.0,
        )
        # Pearlescent protective brow-lip framing cleanly ABOVE the threat-organ line.
        if d >= 1:
            lip_pts = []
            for k in range(11):
                u = k / 10.0
                vv = 0.25 + 0.52 * u
                th_lip = 0.40 + 0.04 * math.sin(u * _PI)
                th = th_lip if side > 0 else (_PI - th_lip)
                lift = 0.84 if (k == 0 or k == 10) else 1.004
                lip_pts.append(_surf_point(th, vv, lift))
            sf.sculpt_tendril(parts, 'bastion-threat-lip-' + tag, lip_pts, 0.044,
                              hull_mat, pearl, tip=0.020,
                              segments=_seg(26, mult, 6), sides=_seg(6, mult, 4))

    # ── INTERBRACHIAL WEB HOOD (uniting folded lotus arm crown into prow) ──
    def arm_web(u, v):
        a = u * _TAU
        scallop = 0.14 * (0.5 + 0.5 * math.cos(a * 8.0 - 1.76)) * v
        rad = 0.52 * (1.0 - 0.42 * v) - 0.06 * scallop
        z = -3.72 - (0.85 - 0.18 * scallop) * v
        return (math.cos(a) * rad, math.sin(a) * rad * 0.86 + 0.04 - 0.14 * v * v, z)

    def arm_web_col(u, v):
        rib = (0.5 + 0.5 * math.cos(u * _TAU * 8.0 - 1.76)) ** 2
        base = sf.sculpt_color_lerp(fin_root, fin_mid, v)
        return sf.sculpt_color_lerp(base, pearl, rib * 0.42)

    sf.sculpt_surface(parts, 'bastion-arm-web', arm_web, hull_mat,
                      _seg(28, mult, 8), _seg(10, mult, 4),
                      arm_web_col, thickness=0.020)

    # ── ANTERIOR ARM CROWN: eight arms curling inward like a lotus bud ─────
    arm_segments = _seg(36, mult, 6)
    arm_sides = _seg(8, mult, 4)
    for i in range(8):
        a = (i / 8.0) * _TAU + 0.22
        pts = [(math.cos(a) * 0.28, math.sin(a) * 0.24 + 0.05, -3.55)]
        for k in range(8):
            t = k / 7.0
            rad = 0.36 * (1.0 - 0.70 * t) + 0.10 * math.sin(t * 2.6)
            pts.append((math.cos(a) * rad,
                        math.sin(a) * rad * 0.85 + 0.05 - 0.38 * t * t,
                        -3.86 - 1.55 * (t - 0.42 * t ** 2.4)))
        sf.sculpt_tendril(
            parts, 'bastion-arm-%d' % i, pts, 0.138, hull_mat,
            lambda t, c0=dorsal, c1=pearl: sf.sculpt_color_lerp(c0, c1, t ** 1.2 * 0.62),
            tip=0.022, segments=arm_segments, sides=arm_sides,
        )

    # ── PAIRED SYMBIOTIC FOCUS TENTACLES (with inner bioluminescent veins) ─
    tent_segments = _seg(42, mult, 6)
    tent_sides = _seg(8, mult, 4)
    club_segments = _seg(14, mult, 5)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        pts = [(side * 0.14, -0.18, -3.50)]
        for k in range(10):
            t = k / 9.0
            pts.append((side * (0.16 + 0.22 * math.sin(t * 2.4)),
                        -0.24 - 0.30 * t + 0.10 * math.sin(t * 3.0),
                        -3.80 - 1.85 * t + 0.30 * t * t))
        sf.sculpt_tendril(
            parts, 'bastion-tentacle-' + tag, pts, 0.092, hull_mat,
            lambda t, c0=flank, c1=pearl: sf.sculpt_color_lerp(c0, c1, t * 0.55),
            tip=0.052, segments=tent_segments, sides=tent_sides,
        )
        tip = pts[-1]
        sf.sculpt_sphere(parts, 'bastion-club-' + tag,
                         (tip[0], tip[1], tip[2] - 0.16),
                         (0.135, 0.135, 0.32), hull_mat, flank,
                         segments=club_segments)
        # Integrated luminous focus-vein ribbon running into each club tip.
        if d >= 1:
            focus_pts = [
                (pts[-4][0] - side * 0.03, pts[-4][1] + 0.02, pts[-4][2]),
                (pts[-2][0] - side * 0.03, pts[-2][1] + 0.02, pts[-2][2]),
                (tip[0] - side * 0.02, tip[1] + 0.02, tip[2] - 0.24),
            ]
            sf.sculpt_tendril(
                glow, 'bastion-focus-vein-' + tag, focus_pts, 0.036, glow_mat,
                lambda t, c0=glow_cyan, c1=glow_warm: sf.sculpt_color_lerp(c0, c1, t * 0.65),
                tip=0.030, segments=_seg(12, mult, 4), sides=_seg(6, mult, 4),
            )

    # ── FLUSH SENSORY BROW CREASES + SUBTLE CYAN BROW SLITS ────────────────
    crease_segments = _seg(16, mult, 4)
    crease_sides = _seg(6, mult, 4)
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        pts, slit_pts = [], []
        for s in range(7):
            t = s / 6.0
            z = -3.48 + 0.64 * t
            v = (z - _Z0) / _LEN
            th = (0.0 if side > 0 else _PI) + side * (0.58 + 0.14 * math.sin(t * _PI))
            lift = 0.88 if (s == 0 or s == 6) else 1.002
            pts.append(_surf_point(th, v, lift))
            slit_pts.append(_surf_point(th - side * 0.05, v, 0.992 if 0 < s < 6 else 0.84))
        sf.sculpt_tendril(parts, 'bastion-crease-' + tag, pts, 0.032,
                          hull_mat, dark, tip=0.018,
                          segments=crease_segments, sides=crease_sides)
        sf.sculpt_tendril(glow, 'bastion-sense-' + tag, slit_pts, 0.022,
                          glow_mat, glow_cyan, tip=0.012,
                          segments=crease_segments, sides=crease_sides)

    # ── UNIFORM FIT ────────────────────────────────────────────────────────
    sf.fit_sculpt(parts[p0:] + glow[g0:], l)
