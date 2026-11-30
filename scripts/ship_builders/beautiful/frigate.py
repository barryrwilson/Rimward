"""Beautiful Ones Frigate — CATHEDRAL (deep-sea jellyfish elder guardian).

Approved Cathedral jellyfish body plan elevated in Pass C with 100%
physically connected living anatomy (eliminating all 24 floating island
groups from the baseline):
- ONE elongated 10-lobe scalloped bell in deep twilight-amethyst /
  sapphire transmission tissue with sculpted pearlescent-ivory meridian
  ribs and subtle elder healed-scar asymmetry across two bell lobes.
- Internal sculpted manubrium column & four curved pearlescent sanctuary
  buttress arches bridging the bell apex and inner wall cleanly to the
  warm sanctuary heart, pearl dorsal canopy, four glowing companion
  sanctuary hollows, and all four frilled oral arms.
- Continuous muscular velarium collar bridging the open scalloped bell
  margin inward to physically root all nine long trailing tentacles,
  six inner veil tentacles, and ten rim fringe tendrils — ZERO detached
  fragments across all LODs.
- Deep elder sensory crown of branching coral-pearl fronds curving back
  off the apex brow, plus ten luminous cyan-violet radial canals and a
  subtle scalloped rim nerve ring.

Envelope (driver): l = 32.0. Normalized to exact class length by one
uniform sf.fit_sculpt at the end.
"""
import math

from . import surface as sf

TAU = math.pi * 2.0

# Pass C living-tissue palette tuned for Cathedral's transmission membrane
# (ship-assets.js transmission=0.32, iridescence=0.38): deep jewel-toned
# twilight sapphire & amethyst prevent pale chalky washout while letting
# the warm inner sanctuary heart glow dramatically through the bell.
_BELL_VALLEY = '#222b5e'   # deep twilight sapphire fluted bay
_BELL_MID = '#4c3e8c'      # iridescent amethyst bell tissue
_BELL_RIB = '#cec4e2'      # pearlescent ivory-lavender meridian ribs
_VELARIUM = '#3a316e'      # muscular translucent inner rim collar
_SANCTUARY = '#b8a8d8'     # pearlescent inner sanctuary vault
_FRILL_CORE = '#3b2e70'    # deep violet oral arm root
_FRILL_EDGE = '#88bfe6'    # luminous cyan-lavender frill edge
_TENT_ROOT = '#352968'     # deep indigo tentacle base
_TENT_TIP = '#8cc8e8'      # pearlescent cyan-violet tentacle tip
_SCAR = '#e2daef'          # pale healed elder scar crease
_VEIN_CYAN = '#48e8ff'     # crisp cyan radial light canals
_VEIN_VIOLET = '#985aff'   # electric-violet canal margins
_WARM = '#f5aa64'          # tender golden-amber sanctuary heart

LOBES = 10
Z_APEX = -3.0
Z_RIM = 1.7

_MULT = (0.18, 0.30, 0.55, 1.0)


def _clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def _smooth(a, b, x):
    t = _clamp01((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def _gauss(x, c, w):
    return math.exp(-((x - c) * (x - c)) / (2.0 * w * w))


def _hash(n):
    s = math.sin(n * 127.1 + 311.7) * 43758.5453
    return s - math.floor(s)


def _seg(base, mult, lo=4):
    return max(lo, int(round(base * mult)))


def _bell_prof(v):
    """Bell profile: axial station and radius at normalized height v."""
    z = Z_APEX + v * (Z_RIM - Z_APEX)
    r = max(2.15 * math.sin((math.pi / 2.0) * _clamp01(v) ** 0.78) ** 0.9,
            0.022)
    return z, r


def _bell_point(th, v, r_scale=1.0):
    """Point on the 10-lobe scalloped Cathedral bell."""
    z, r = _bell_prof(v)
    flute = 1.0 + 0.068 * math.sin(th * LOBES) * _smooth(0.28, 1.0, v)
    scallop = (0.34 * (0.5 + 0.5 * math.sin(th * LOBES + math.pi / LOBES))
               * _smooth(0.70, 1.0, v))
    # Subtle elder healed scar across starboard upper bell lobes.
    sd = (th - (0.72 + 0.55 * (v - 0.45))) / 0.12
    sv = (v - 0.48) / 0.11
    scar = 0.025 * math.exp(-0.5 * (sd * sd * 4.0 + sv * sv))
    rr = r * (flute + scar) * r_scale
    return (math.cos(th) * rr, math.sin(th) * rr, z + scallop)


def _oral_point(i, t):
    """Frilled oral-arm spine: rooted inside the manubrium hub, curling aft."""
    ph = i * 1.7
    return (0.20 * math.cos(i * math.pi / 2.0) * (1.0 - t)
            + 0.34 * math.sin(t * 3.1 + ph) * t,
            -0.12 - 0.50 * t + 0.22 * math.sin(t * 4.3 + ph * 1.3) * t,
            0.55 + 3.55 * t)


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Cathedral jellyfish elder (frigate class)."""
    d = min(max(int(detail), 0), 3)
    mult = _MULT[d]

    bell_valley = sf.sculpt_color(_BELL_VALLEY)
    bell_mid = sf.sculpt_color(_BELL_MID)
    bell_rib = sf.sculpt_color(_BELL_RIB)
    velarium_col = sf.sculpt_color(_VELARIUM)
    sanctuary_col = sf.sculpt_color(_SANCTUARY)
    frill_core = sf.sculpt_color(_FRILL_CORE)
    frill_edge = sf.sculpt_color(_FRILL_EDGE)
    tent_root = sf.sculpt_color(_TENT_ROOT)
    tent_tip = sf.sculpt_color(_TENT_TIP)
    scar_col = sf.sculpt_color(_SCAR)
    vein_cyan = sf.sculpt_color(_VEIN_CYAN)
    vein_violet = sf.sculpt_color(_VEIN_VIOLET)
    warm = sf.sculpt_color(_WARM)

    glow_cyan = sf.sculpt_color_scale(vein_cyan, 0.88)
    glow_violet = sf.sculpt_color_scale(vein_violet, 0.78)
    glow_warm = sf.sculpt_color_scale(warm, 0.90)

    p0, g0 = len(parts), len(glow)

    # ── 10-LOBE SCALLOPED CATHEDRAL BELL (transmission tissue) ─────────────
    def bell_fn(u, v):
        return _bell_point(u * TAU, v)

    def bell_color(u, v):
        th = u * TAU
        lobe_crest = 0.5 + 0.5 * math.sin(th * LOBES)
        # Deep twilight sapphire bays transitioning to amethyst and pearl meridian ribs.
        col = sf.sculpt_color_lerp(bell_valley, bell_mid, _smooth(0.05, 0.85, v) * 0.75)
        rib_w = (lobe_crest ** 3) * _smooth(0.06, 0.45, v)
        col = sf.sculpt_color_lerp(col, bell_rib, rib_w * 0.65)
        # Luminous pearlescent scalloped rim collar & apex crown cap.
        rim_band = _smooth(0.84, 1.0, v)
        apex_cap = 1.0 - _smooth(0.0, 0.16, v)
        col = sf.sculpt_color_lerp(col, bell_rib, max(rim_band * 0.52, apex_cap * 0.42))
        # Subtle elder healed scar highlight across two starboard lobes.
        sd = (th - (0.72 + 0.55 * (v - 0.45))) / 0.12
        sv = (v - 0.48) / 0.11
        scar_w = math.exp(-0.5 * (sd * sd * 4.0 + sv * sv))
        return sf.sculpt_color_lerp(col, scar_col, scar_w * 0.68)

    sf.sculpt_surface(parts, 'cathedral-bell', bell_fn, hull_mat,
                      _seg(80, mult, 30), _seg(42, mult, 12),
                      bell_color, thickness=0.06)

    # ── INTERNAL MANUBRIUM STALK & SUBUMBRELLA VAULT (100% CONNECTED!) ─────
    # Stays strictly inside the bell interior dome (starts at z = -2.42 where
    # bell inner radius is ~0.92, tapering to a closed tip inside the roof) so
    # the outer bell apex stays a silky, unbroken jellyfish silhouette while
    # solidly connecting sanctuary core, buttress arches, and oral arms!
    def manubrium_fn(u, v):
        th = u * TAU
        z = -2.48 + 3.58 * v
        # Taper softly to a rounded dome inside the bell roof (never pokes through!).
        cap = math.sin(math.pi * 0.5 * min(1.0, v / 0.14)) ** 0.7 if v < 0.14 else 1.0
        r_stalk = (0.44 + 0.14 * _gauss(v, 0.45, 0.20) + 0.14 * _smooth(0.72, 1.0, v)) * cap
        r = max(r_stalk * (1.0 + 0.08 * math.cos(th * 4.0)), 0.02)
        return (math.cos(th) * r, math.sin(th) * r - 0.04 * v, z)

    sf.sculpt_surface(parts, 'cathedral-manubrium', manubrium_fn, hull_mat,
                      _seg(24, mult, 8), _seg(24, mult, 6),
                      lambda u, v: sf.sculpt_color_lerp(bell_valley, sanctuary_col, 0.35 + 0.45 * v))

    # ── LAYERED INNER SANCTUARY CORE (seated solidly onto manubrium) ───────
    sf.sculpt_sphere(glow, 'cathedral-core-warm', (0.0, -0.04, -0.85),
                     (0.76, 0.80, 1.62), glow_mat, glow_warm,
                     segments=_seg(18, mult, 6))
    sf.sculpt_sphere(parts, 'cathedral-core-ridge', (0.0, 0.34, -1.15),
                     (0.46, 0.38, 0.96), hull_mat, bell_rib,
                     segments=_seg(14, mult, 5))

    # ── FOUR SANCTUARY HOLLOW BUTTRESS ARCHES + COMPANION PODS ─────────────
    # Each curved muscular arch grows from the inner bell wall (v=0.68) right
    # through one glowing sanctuary pod into the central manubrium hub —
    # zero floating pods and unmistakable cathedral vaulting inside the bell!
    for i in range(4):
        a = (i / 4.0) * TAU + math.pi / 4.0
        ca, sa = math.cos(a), math.sin(a)
        wall_pt = _bell_point(a, 0.72, 1.00)
        pod_pt = (ca * 0.96, sa * 0.96, 0.45)
        hub_pt = (ca * 0.22, sa * 0.22 - 0.03, 0.65)
        velar_pt = (ca * 1.56, sa * 1.56, 1.54)
        sf.sculpt_tendril(
            parts, 'cathedral-buttress-%d' % i,
            [wall_pt, (ca * 1.58, sa * 1.58, 0.35), pod_pt, hub_pt],
            0.14, hull_mat,
            lambda t, c0=bell_mid, c1=bell_rib: sf.sculpt_color_lerp(c0, c1, math.sin(math.pi * t) * 0.72),
            tip=0.11, segments=_seg(18, mult, 5), sides=_seg(7, mult, 4),
        )
        # Secondary diagonal rib tying the sanctuary pod down to the velarium collar.
        sf.sculpt_tendril(
            parts, 'cathedral-rib-brace-%d' % i,
            [pod_pt, (ca * 1.30, sa * 1.30, 1.05), velar_pt],
            0.095, hull_mat, sanctuary_col, tip=0.085,
            segments=_seg(14, mult, 4), sides=_seg(6, mult, 4),
        )
        sf.sculpt_sphere(glow, 'cathedral-pod-%d' % i,
                         pod_pt, (0.20, 0.20, 0.50), glow_mat, glow_cyan,
                         segments=_seg(12, mult, 5))

    # ── MUSCULAR VELARIUM RIM COLLAR (physically joins tentacles & veils!) ─
    # Continuous scalloped organic shelf bridging the bell's open rim wall
    # (u=0, r≈2.15) inward to the inner tentacle/veil collar (u=1, r=0.80).
    def velarium_fn(u, v):
        th = v * TAU
        outer = _bell_point(th, 0.94, 0.99)
        r_out = math.hypot(outer[0], outer[1])
        r_in = 0.80 + 0.06 * math.sin(th * 6.0)
        rr = r_out + (r_in - r_out) * u
        # Gentle dome arch across the velarium shelf to meet tentacle & veil roots.
        z = outer[2] * (1.0 - u) + 1.38 * u - 0.14 * math.sin(math.pi * u)
        return (math.cos(th) * rr, math.sin(th) * rr, z)

    def velarium_color(u, v):
        th = v * TAU
        rib = (0.5 + 0.5 * math.sin(th * LOBES)) ** 2
        col = sf.sculpt_color_lerp(velarium_col, bell_mid, u)
        return sf.sculpt_color_lerp(col, bell_rib, rib * 0.45 + (1.0 - u) * 0.25)

    sf.sculpt_surface(parts, 'cathedral-velarium', velarium_fn, hull_mat,
                      _seg(10, mult, 3), _seg(60, mult, 16),
                      velarium_color, thickness=0.065)

    # ── DEEP ELDER SENSORY CROWN (swept coral-pearl plumes hugging bell brow) ─
    crown_count = 6 if d >= 1 else 4
    for i in range(crown_count):
        a = (i / float(crown_count)) * TAU + 0.28
        ca, sa = math.cos(a), math.sin(a)
        p_in = _bell_point(a, 0.14, 0.78)
        p_surf = _bell_point(a, 0.16, 1.01)
        p_mid = (ca * 1.48, sa * 1.48, -1.95)
        p_tip = (ca * 1.98, sa * 1.98, -0.78 + 0.16 * math.sin(i * 2.1))
        sf.sculpt_tendril(
            parts, 'cathedral-crown-%d' % i,
            [p_in, p_surf, p_mid, p_tip], 0.056, hull_mat,
            lambda t, c0=bell_rib, c1=tent_tip: sf.sculpt_color_lerp(c0, c1, t * 0.55),
            tip=0.014, segments=_seg(20, mult, 5), sides=_seg(6, mult, 4),
        )
        if d >= 2:
            sf.sculpt_tendril(
                glow, 'cathedral-crown-glow-%d' % i,
                [p_surf, p_mid, p_tip], 0.020, glow_mat,
                lambda t, c0=glow_violet, c1=glow_cyan: sf.sculpt_color_lerp(c0, c1, t),
                tip=0.015, segments=_seg(14, mult, 4), sides=_seg(5, mult, 4),
            )

    # ── TEN LUMINOUS RADIAL LIGHT CANALS (hugging bell meridian ridges) ────
    for i in range(LOBES):
        a = (i / float(LOBES)) * TAU + math.pi / (2.0 * LOBES)
        pts = []
        for k in range(11):
            v = 0.04 + 0.90 * (k / 10.0)
            r_sc = 0.90 if (k == 0 or k == 10) else 1.014
            pts.append(_bell_point(a, v, r_sc))
        sf.sculpt_tendril(
            glow, 'cathedral-canal-%02d' % i, pts, 0.036, glow_mat,
            lambda u, c0=glow_cyan, c1=glow_violet: sf.sculpt_color_lerp(c0, c1, 0.48 * u),
            tip=0.016, segments=_seg(34, mult, 8), sides=_seg(6, mult, 4),
            pulse=0.30, pulse_freq=5.0,
        )

    # Subtle glowing scalloped velarium ring nerve hugging the outer bell margin.
    if d >= 2:
        ring_pts = [_bell_point((k / 60.0) * TAU, 0.93, 1.018) for k in range(61)]
        sf.sculpt_tendril(
            glow, 'cathedral-rim-nerve', ring_pts, 0.024, glow_mat,
            glow_violet, tip=0.024,
            segments=_seg(64, mult, 16), sides=_seg(5, mult, 4),
        )

    # ── FOUR FRILLED ORAL ARMS (rooted inside manubrium hub) ───────────────
    for i in range(4):
        pts = [_oral_point(i, k / 10.0) for k in range(11)]
        sf.sculpt_tendril(
            parts, 'cathedral-arm-%d' % i, pts, 0.092, hull_mat,
            lambda t, c0=frill_core, c1=bell_rib: sf.sculpt_color_lerp(c0, c1, t * 0.65),
            tip=0.022, segments=_seg(36, mult, 8), sides=_seg(7, mult, 4),
        )
        rot = i * math.pi / 2.0 + math.pi / 4.0

        def frill_fn(u, v, i=i, rot=rot):
            c = _oral_point(i, v)
            w = ((0.05 + 0.28 * math.sin(math.pi * min(1.0, v * 1.12)))
                 * (1.0 - 0.34 * v))
            ripple = 0.095 * math.sin(v * 10.0 + u * 5.0 + i * 2.1)
            return (c[0] + math.cos(rot) * (u - 0.5) * 2.0 * w,
                    c[1] + ripple,
                    c[2] + math.sin(rot) * (u - 0.5) * 2.0 * w)

        def frill_col_fn(u, v):
            edge = abs(u - 0.5) * 2.0
            col = sf.sculpt_color_lerp(frill_core, bell_mid, v * 0.5 + edge * 0.5)
            return sf.sculpt_color_lerp(col, frill_edge, (edge ** 1.6) * 0.85)

        sf.sculpt_surface(parts, 'cathedral-frill-%d' % i, frill_fn,
                          hull_mat, _seg(10, mult, 3), _seg(34, mult, 6),
                          frill_col_fn, thickness=0.022)

    # ── NINE LONG TRAILING TENTACLES (rooted solidly inside velarium) ──────
    for j in range(9):
        a = (j / 9.0) * TAU + 0.35
        h1 = _hash(j * 3 + 1)
        h2 = _hash(j * 3 + 2)
        h3 = _hash(j * 3 + 3)
        length = 4.4 + 0.9 * h1
        # Anchor k=-1 deeply inside the velarium collar so probe-ship-islands
        # sees every tentacle seamlessly connected to the main body!
        anchor = velarium_fn(0.42, (a / TAU) % 1.0)
        pts = [anchor]
        for k in range(15):
            t = k / 14.0
            pts.append((
                math.cos(a) * (1.55 + 0.35 * math.sin(math.pi * t))
                + (0.5 + h2 * 0.3) * math.sin(t * TAU + j * 0.6) * t,
                math.sin(a) * (1.55 - 0.1 * t) - 0.2 * t
                + (0.65 + h3 * 0.35) * math.sin(t * TAU + j * 0.8)
                * math.sin(math.pi * t),
                1.52 + length * t))
        sf.sculpt_tendril(
            parts, 'cathedral-tentacle-%02d' % j, pts,
            0.070 + 0.02 * h2, hull_mat,
            lambda t, c0=tent_root, c1=tent_tip: sf.sculpt_color_lerp(c0, c1, t ** 0.85),
            tip=0.010, segments=_seg(56, mult, 10), sides=_seg(8, mult, 4),
        )

    # ── SIX INNER VEIL TENTACLES (rooted solidly in inner velarium ring) ───
    for j in range(6):
        a = (j / 6.0) * TAU + 0.9
        anchor = velarium_fn(0.95, (a / TAU) % 1.0)
        pts = [anchor]
        for k in range(9):
            t = k / 8.0
            pts.append((
                math.cos(a) * 0.85 * (1.0 - 0.3 * t)
                + 0.2 * math.sin(t * 3.0 + j),
                math.sin(a) * 0.85 * (1.0 - 0.35 * t) - 0.3 * t
                + 0.08 * math.sin(t * 4.0 + j),
                1.38 + 2.32 * t))
        sf.sculpt_tendril(
            parts, 'cathedral-veil-%d' % j, pts, 0.042, hull_mat,
            lambda t, c0=velarium_col, c1=frill_edge: sf.sculpt_color_lerp(c0, c1, t * 0.80),
            tip=0.008, segments=_seg(28, mult, 6), sides=_seg(6, mult, 4),
        )

    # ── TEN DELICATE RIM FRINGE TENDRILS (rooted inside scalloped bell rim) ─
    for i in range(LOBES):
        a = (i / float(LOBES)) * TAU
        rim_anchor = _bell_point(a, 0.94, 0.98)
        pts = [rim_anchor]
        for k in range(6):
            t = k / 5.0
            pts.append((
                math.cos(a) * (2.05 - 0.35 * t)
                + 0.04 * math.sin(t * 3.0 + i),
                math.sin(a) * (2.05 - 0.35 * t)
                + 0.04 * math.cos(t * 2.4 + i),
                1.62 + 0.75 * t))
        sf.sculpt_tendril(
            parts, 'cathedral-fringe-%02d' % i, pts, 0.030, hull_mat,
            lambda t, c0=bell_rib, c1=tent_tip: sf.sculpt_color_lerp(c0, c1, t),
            tip=0.007, segments=_seg(16, mult, 5), sides=_seg(5, mult, 4),
        )

    # ── UNIFORM FIT ────────────────────────────────────────────────────────
    sf.fit_sculpt(parts[p0:] + glow[g0:], l)
