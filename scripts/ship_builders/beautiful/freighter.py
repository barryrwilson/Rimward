"""Beautiful Ones Freighter — ORCHARD (colossal gardenback migration vessel).

Approved Orchard reef-bearing leviathan body plan elevated in Pass C:
- ONE colossal continuous leviathan body (85.0 u), deep abyssal indigo-
  violet dorsal tissue with sculpted pearlescent-ivory muscular flank ribs,
  three terraced dorsal reef basins, six recessed flank nursery/shelter
  crescents framed by pearlescent eyebrow lips, and multi-region organic
  breathing-pleat shading across fore, mid, and aft body regions.
- Lush, multi-toned symbiotic reef gardens rooted solidly through
  surf_point: 18 cupped scalloped gorgonian fans with deep teal/amethyst
  bases and veined seafoam-mint/lavender rims, 9 branching coral clusters
  with integrated bioluminescent polyp tips, 12 curling ribbon fronds,
  and glowing cyan-violet bioluminescent reef veins weaving along the
  terraced basin rims.
- Warm amber-cyan bioluminescent sanctuary guide-veins tucked cleanly
  inside all six recessed flank nursery hollows so sheltered companion
  spaces read unmistakably at colossal scale.
- Great cradle-like pectoral shielding folds and forked vertical fluke
  with pearlescent muscular leading-edge ribs, subtle radial fin-ray
  ripples, and iridescent amethyst-indigo membrane gradients.
- Continuous curved bioluminescent flank constellation veins hugging the
  lower flank pleats (replacing isolated polka dots), pearlescent-lipped
  recessed gill pouches, ventral keel grooves, and deep-set sensory brow
  slits.

Envelope (driver): l = 85.0, b = l*0.55, h = l*0.30.
Per-GLB triangle caps: lod0 <= 60000, lod1 <= 24000, lod2 <= 8000,
lod3 <= 4000.
"""
import math

from . import surface as sf


_PI = math.pi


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


# Terraced garden basins: (v, lv, aw, rise, rim, terrace, depth).
_BASINS = (
    (0.34, 0.105, 0.72, 0.15, 0.08, 0.055, 0.19),
    (0.54, 0.120, 0.76, 0.21, 0.09, 0.075, 0.25),
    (0.73, 0.100, 0.66, 0.13, 0.07, 0.055, 0.17),
)

# Sheltered flank nursery crescents: longitudinal centres and mirrored angles.
_SHELTER_VS = (0.39, 0.57, 0.73)
_SHELTER_ANGLES = (1.04, _PI - 1.04)


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Orchard reef-bearing leviathan (freighter)."""
    d = min(max(int(detail), 0), 3)
    mult = (0.18, 0.30, 0.55, 1.0)[d]

    # Pass C living-tissue palette aligned with 06-beautiful-ones-ship.png.
    indigo = sf.sculpt_color('#1f264e')      # deep abyssal indigo-violet back
    flank_v = sf.sculpt_color('#3a366e')     # twilight amethyst mid-flank
    reef_tissue = sf.sculpt_color('#265b66') # deep sea-teal sunken reef floor
    pearl = sf.sculpt_color('#cfc5de')       # pearlescent ivory-lavender ribs & rims
    shadow = sf.sculpt_color('#0f192c')      # recessed nursery hollow shadow
    fin_root = sf.sculpt_color('#292252')    # deep indigo fin root
    fin_mid = sf.sculpt_color('#544496')     # iridescent amethyst pectoral/fluke
    fin_edge = sf.sculpt_color('#72b8d8')    # luminous cyan-pearl fin edge
    fan_stem = sf.sculpt_color('#1e3d56')    # deep gorgonian stem root
    sage = sf.sculpt_color('#5a9c8e')        # lush seafoam-sage fan canopy
    mint = sf.sculpt_color('#7ac8b8')        # luminous mint-jade ribbon fronds
    coral_base = sf.sculpt_color('#4e387a')  # deep violet coral trunk
    coral_tip = sf.sculpt_color('#c2a8dc')   # lavender-pearl coral crown
    belly_col = sf.sculpt_color('#9db4c0')   # cool sea-pearl underside keel
    dark = sf.sculpt_color('#101a2c')
    vein_cyan = sf.sculpt_color('#48e6ff')
    vein_violet = sf.sculpt_color('#9458ff')
    warm = sf.sculpt_color('#f4aa66')

    glow_cyan = sf.sculpt_color_scale(vein_cyan, 0.84)
    glow_violet = sf.sculpt_color_scale(vein_violet, 0.74)
    glow_warm = sf.sculpt_color_scale(warm, 0.86)

    p0, g0 = len(parts), len(glow)

    z_n, z_t = -6.0, 5.6
    length = z_t - z_n

    def endcap(v):
        return math.sin(_PI * _clamp01(v) ** 0.85) ** 0.38

    def prof(v):
        e = endcap(v)
        rx = (2.4 - 0.7 * v + 0.5 * _gauss(v, 0.16, 0.13)
              - 0.55 * _smooth(0.55, 0.95, v)) * e + 0.02
        ry = (1.3 + 0.45 * _gauss(v, 0.42, 0.18)
              - 0.5 * _smooth(0.6, 0.97, v)) * e + 0.02
        return (z_n + v * length, rx, ry,
                0.1 * math.sin(_PI * v) - 0.06 * v)

    def garden_lift(th, v):
        """Terraced basins folded straight out of the dorsal skin."""
        dorsal = _smooth(0.05, 0.5, math.sin(th))
        if dorsal <= 0.0:
            return 0.0
        lift = 0.0
        for bv, blv, aw, rise, rim, terrace, depth in _BASINS:
            dv = (v - bv) / blv
            da = (th - _PI / 2.0) / aw
            r = math.sqrt(dv * dv + da * da)
            if r > 2.4:
                continue
            lift += rise * (1.0 - _smooth(0.7, 1.5, r))
            lift += rim * _gauss(r, 1.0, 0.18)
            lift += terrace * _gauss(r, 0.55, 0.14)
            lift -= depth * (1.0 - _smooth(0.05, 0.8, r))
        return lift * dorsal

    def basin_rim_mask(th, v):
        """Highlight weight along the terraced reef basin rims."""
        dorsal = _smooth(0.05, 0.5, math.sin(th))
        if dorsal <= 0.0:
            return 0.0
        w = 0.0
        for bv, blv, aw, _rise, _rim, _terrace, _depth in _BASINS:
            dv = (v - bv) / blv
            da = (th - _PI / 2.0) / aw
            r = math.sqrt(dv * dv + da * da)
            w = max(w, _gauss(r, 1.0, 0.18))
        return w * dorsal

    def ridge_bump(th, c):
        return max(0.0, math.cos(th - c)) ** 6

    def fold_scale(th, v):
        """Multi-region muscular flank pleats + lateral peduncle keel."""
        pleat = (ridge_bump(th, 0.55) + ridge_bump(th, -0.55)
                 + ridge_bump(th, 1.05) + ridge_bump(th, -1.05)
                 + ridge_bump(th, _PI - 0.55) + ridge_bump(th, -(_PI - 0.55))
                 + ridge_bump(th, _PI - 1.05) + ridge_bump(th, -(_PI - 1.05)))
        mid = ridge_bump(th, 0.0) + ridge_bump(th, _PI)
        fade = _smooth(0.12, 0.30, v) * (1.0 - _smooth(0.78, 0.92, v))
        # Subtle multi-region breathing swell modulation along the three garden zones.
        region_breathe = 0.024 * math.sin(v * _PI * 6.0) * fade
        keel = 0.13 * _gauss(v, 0.86, 0.05)
        return 1.0 + (0.052 * pleat + 0.038 * mid) * fade + region_breathe + keel * mid

    def shelter_at(th, v):
        """Recessed nursery crescents sunk into the flank skin."""
        w = 0.0
        for c in _SHELTER_VS:
            for a in _SHELTER_ANGLES:
                dv = (v - c) / 0.032
                da = (th - a) / 0.17
                w = max(w, math.exp(-0.5 * (dv * dv + da * da)))
        return w

    def surf_point(th, v, k=1.0):
        z, rx, ry, cy = prof(v)
        f = fold_scale(th, v) * k
        lift = garden_lift(th, v)
        widen = 1.0 + 0.12 * lift
        recess = shelter_at(th, v)
        lip = shelter_at(th + (-0.17 if th < _PI / 2.0 else 0.17), v)
        return (math.cos(th) * rx * f * widen * (1.0 - 0.08 * recess),
                math.sin(th) * ry * f + cy + lift - 0.28 * recess + 0.14 * lip,
                z)

    # ── COLOSSAL CONTINUOUS LEVIATHAN BODY (rich countershading + ribs) ────
    def back_point(u, v):
        return surf_point(u * _PI, v)

    def back_pigment(u, v):
        th = u * _PI
        sy = math.sin(th)
        col = sf.sculpt_color_lerp(flank_v, indigo, sy ** 0.72)
        # Subtle multi-region organic whale mottling & flank breathing bands.
        mottle = (0.5 + 0.5 * math.sin(v * 28.0 + math.cos(th * 3.0) * 1.4)) * _smooth(0.10, 0.26, v)
        col = sf.sculpt_color_scale(col, 1.0 - 0.12 * mottle)
        # Sunken sea-teal reef floor inside the dorsal garden corridor.
        reef = (sy ** 6 * _smooth(0.18, 0.30, v) * (1.0 - _smooth(0.80, 0.90, v)))
        col = sf.sculpt_color_lerp(col, reef_tissue, reef * 0.65)
        # Pearlescent muscular terrace rims & nursery shelter eyebrow lips!
        rim = basin_rim_mask(th, v)
        lip = shelter_at(th + (-0.17 if th < _PI / 2.0 else 0.17), v)
        flank_rib = (ridge_bump(th, 0.55) + ridge_bump(th, _PI - 0.55)) * _smooth(0.16, 0.30, v) * (1.0 - _smooth(0.78, 0.92, v))
        col = sf.sculpt_color_lerp(col, pearl, min(0.54, rim * 0.36 + lip * 0.54 + flank_rib * 0.16))
        # Deep shadowed recessed nursery hollows.
        recess = shelter_at(th, v) * 0.85
        return sf.sculpt_color_lerp(col, shadow, recess)

    def keel_pigment(u, v):
        th = _PI + u * _PI
        sy = abs(math.sin(th))
        col = sf.sculpt_color_lerp(flank_v, belly_col, _smooth(0.0, 0.42, sy))
        pleat = (0.5 + 0.5 * math.cos(th * 12.0)) * (sy ** 1.5) * _smooth(0.12, 0.25, v) * (1.0 - _smooth(0.75, 0.90, v))
        return sf.sculpt_color_lerp(col, pearl, pleat * 0.24)

    sf.sculpt_surface(parts, 'orchard-body-back', back_point, hull_mat,
                      _seg(48, mult, 10), _seg(64, mult, 12), back_pigment)
    sf.sculpt_surface(parts, 'orchard-body-keel',
                      lambda u, v: surf_point(_PI + u * _PI, v), hull_mat,
                      _seg(36, mult, 8), _seg(48, mult, 8), keel_pigment)

    # ── GREAT CRADLE-LIKE PECTORAL SHIELDING FOLDS + PEARL LEADING RIBS ────
    for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
        def pectoral_point(u, v, side=side):
            taper = math.sqrt(max(0.0, 1.0 - u ** 1.8))
            # Root deeply inboard (1.28) so pectorals weld solidly into flanks.
            x = side * (1.28 + 3.78 * u ** 0.95)
            z_lead = -3.9 + 2.7 * u ** 1.25
            chord = 2.45 * taper + 0.001
            cup = 0.52 * math.sin(_PI * v) ** 1.5 * u ** 1.2 * taper
            rim = 0.56 * v ** 2.2 * (0.3 + 0.7 * u) * taper
            ray = 0.035 * math.sin(v * _PI * 12.0) * u * taper
            y = (-0.55 - 0.90 * u ** 1.7 + 0.30 * math.sin(_PI * u)
                 + rim - cup * 0.35 + ray)
            return (x, y, z_lead + v * chord)

        def pectoral_color(u, v):
            base = sf.sculpt_color_lerp(fin_root, fin_mid, _smooth(0.0, 0.55, u))
            base = sf.sculpt_color_lerp(base, fin_edge, _smooth(0.45, 1.0, u) * 0.72)
            ray = (0.5 + 0.5 * math.cos(v * _PI * 12.0 + u * 2.0)) ** 3
            col = sf.sculpt_color_lerp(base, pearl, ray * (0.16 + 0.22 * u))
            lead = (1.0 - _smooth(0.0, 0.22, v)) * (1.0 - 0.25 * u)
            return sf.sculpt_color_lerp(col, pearl, lead * 0.55)

        sf.sculpt_surface(parts, 'orchard-pectoral-' + tag, pectoral_point,
                          hull_mat, _seg(22, mult, 5), _seg(12, mult, 3),
                          pectoral_color, thickness=0.025)
        if d >= 1:
            rib_pts = [pectoral_point(u, 0.04) for u in (0.0, 0.25, 0.52, 0.78, 0.96)]
            sf.sculpt_tendril(parts, 'orchard-pectoral-rib-' + tag, rib_pts,
                              0.095, hull_mat, pearl, tip=0.024,
                              segments=_seg(20, mult, 5), sides=_seg(6, mult, 4))

    # ── FORKED VERTICAL TAIL FLUKE (iridescent veined crescents) ───────────
    for up, tag in ((1.0, 'up'), (-1.0, 'down')):
        span = 2.05 if up > 0 else 1.44

        def fluke_point(u, v, up=up, span=span):
            taper = math.sqrt(max(0.0, 1.0 - u ** 1.6))
            y = up * span * u ** 1.05
            sweep = (1.62 if up > 0 else 1.22) * u ** 1.35
            chord = ((1.18 if up > 0 else 0.96) * taper
                     * (0.3 + 0.7 * math.sin(_PI * u * 0.8)) + 0.001)
            ray = 0.022 * math.sin(v * _PI * 10.0) * u * taper
            x = 0.075 * math.sin(_PI * u) * math.sin(v * _PI) + ray
            return (x, y, 5.15 + sweep + v * chord)

        def fluke_color(u, v):
            base = sf.sculpt_color_lerp(fin_root, fin_mid, _smooth(0.0, 0.55, u))
            base = sf.sculpt_color_lerp(base, fin_edge, _smooth(0.45, 1.0, u) * 0.75)
            ray = (0.5 + 0.5 * math.cos(v * _PI * 10.0)) ** 3
            lead = 1.0 - _smooth(0.0, 0.22, v)
            col = sf.sculpt_color_lerp(base, pearl, ray * 0.22)
            return sf.sculpt_color_lerp(col, pearl, lead * 0.48)

        sf.sculpt_surface(parts, 'orchard-fluke-' + tag, fluke_point,
                          hull_mat, _seg(18, mult, 5), _seg(10, mult, 3),
                          fluke_color, thickness=0.022)

    # ── SYMBIOTIC REEF CANOPY (rooted solidly through surf_point) ──────────
    def fan(idx, th, v, w, hgt, lean, phase, lobes, base_col, edge_col):
        root = surf_point(th, v, 0.94)
        yaw = phase * 0.83

        def fan_point(u, t):
            angle = (u - 0.5) * 2.65
            reach = t * (1.0 + 0.085 * math.sin(angle * lobes + phase) * t * t)
            x = w * math.sin(angle) * reach
            z = (lean * t + 0.26 * math.cos(angle * 2.4 + phase) * t * t
                 + 0.26 * t * t * t)
            ribs = 0.052 * math.cos(angle * 14.0) * t * (1.0 - 0.30 * t)
            return (root[0] + x * math.cos(yaw) + z * math.sin(yaw),
                    root[1] + hgt * (0.18 + 0.82 * math.cos(angle)) * reach + ribs,
                    root[2] - x * math.sin(yaw) + z * math.cos(yaw))

        def fan_pigment(u, t):
            angle = (u - 0.5) * 2.65
            # Deep organic stem -> lush mid canopy -> veined luminous margin.
            col = sf.sculpt_color_lerp(fan_stem, base_col, _smooth(0.0, 0.55, t))
            col = sf.sculpt_color_lerp(col, edge_col, _smooth(0.50, 1.0, t) * 0.72)
            rib = (0.5 + 0.5 * math.cos(angle * 14.0)) ** 3
            return sf.sculpt_color_lerp(col, pearl, rib * (0.14 + 0.26 * t))

        sf.sculpt_surface(parts, 'orchard-fan.%02d' % idx, fan_point,
                          hull_mat, _seg(20, mult, 4), _seg(9, mult, 2),
                          fan_pigment, thickness=0.022)

    def ribbon(idx, th, v, hgt, lean, phase, w0, curl):
        root = surf_point(th, v, 0.95)

        def ribbon_point(u, t):
            width = (w0 * math.sin(_PI * min(1.0, 0.05 + 0.95 * t)) ** 0.6
                     * (1.0 - 0.8 * _smooth(0.65, 1.0, t)))
            sway = 0.11 * math.sin(t * 3.6 + phase) * t
            tip = curl * _smooth(0.55, 1.0, t) ** 2
            return (root[0] + (u - 0.5) * 2.0 * width + sway,
                    root[1] + t * hgt - 0.30 * tip * tip,
                    root[2] + lean * t + tip)

        sf.sculpt_surface(
            parts, 'orchard-ribbon.%02d' % idx, ribbon_point, hull_mat,
            _seg(8, mult, 3), _seg(10, mult, 3),
            lambda u, t: sf.sculpt_color_lerp(fan_stem, mint, 0.25 + 0.75 * t),
            thickness=0.020,
        )

    def coral(idx, th, v, seed, scale):
        root = surf_point(th, v, 0.94)
        hgt = (0.56 + 0.25 * _hash(seed)) * scale
        mid = (root[0] + 0.14 * (_hash(seed + 3) - 0.5),
               root[1] + hgt * 0.55,
               root[2] + 0.06 + 0.06 * _hash(seed + 2))
        top = (root[0] + 0.20 * (_hash(seed + 1) - 0.5),
               root[1] + hgt,
               root[2] + 0.14 + 0.08 * _hash(seed + 7))
        sf.sculpt_tendril(
            parts, 'orchard-coral.%02d-trunk' % idx,
            [root,
             ((root[0] + mid[0]) * 0.5, root[1] + hgt * 0.30,
              (root[2] + mid[2]) * 0.5),
             mid, top],
            0.090 * scale, hull_mat,
            lambda t: sf.sculpt_color_lerp(coral_base, coral_tip, t),
            tip=0.052 * scale,
            segments=_seg(16, mult, 4), sides=_seg(7, mult, 3),
        )
        if d >= 2:
            # Integrated glowing symbiotic polyp bud fused onto the coral crown.
            sf.sculpt_sphere(glow, 'orchard-coral.%02d-crown' % idx, top,
                             (0.085 * scale, 0.080 * scale, 0.085 * scale),
                             glow_mat, glow_warm if idx % 2 == 0 else glow_cyan,
                             segments=_seg(8, mult, 4))
        for s in (-1, 1):
            bh = hgt * (0.40 + 0.15 * _hash(seed + 4 + s))
            bt = (mid[0] + s * (0.22 + 0.14 * _hash(seed + 5 + s)),
                  mid[1] + bh,
                  mid[2] + 0.10 * (_hash(seed + 6 + s) - 0.3))
            stag = 'r' if s > 0 else 'l'
            sf.sculpt_tendril(
                parts, 'orchard-coral.%02d-branch-%s' % (idx, stag),
                [mid,
                 ((mid[0] + bt[0]) * 0.5, mid[1] + bh * 0.60,
                  (mid[2] + bt[2]) * 0.5),
                 bt],
                0.054 * scale, hull_mat,
                lambda t: sf.sculpt_color_lerp(coral_base, coral_tip, 0.35 + 0.65 * t),
                tip=0.036 * scale,
                segments=_seg(11, mult, 4), sides=_seg(7, mult, 3),
            )
            if d >= 2:
                sf.sculpt_sphere(parts, 'orchard-coral.%02d-tip-%s' % (idx, stag),
                                 bt, (0.072 * scale, 0.068 * scale, 0.072 * scale),
                                 hull_mat, coral_tip, segments=_seg(7, mult, 4))

    n_fan = n_ribbon = n_coral = 0
    for b_i, basin in enumerate(_BASINS):
        bv, blv = basin[0], basin[1]
        maturity = 1.12 if b_i == 1 else (1.0 if b_i == 0 else 0.85)
        for j in range(6):
            side = -1 if j % 2 == 0 else 1
            angle = _PI / 2.0 + side * (0.22 + 0.13 * (j % 3))
            v = bv + (j // 2 - 1) * blv * 0.62
            if (j + b_i) % 4 == 0:
                base_col, edge_col = coral_base, coral_tip
            elif j % 3 == 0:
                base_col, edge_col = sage, mint
            else:
                base_col, edge_col = reef_tissue, sage
            fan(n_fan, angle, v,
                w=(0.88 + 0.25 * _hash(b_i * 29 + j)) * maturity,
                hgt=(1.22 + 0.48 * _hash(b_i * 43 + j + 8)) * maturity,
                lean=0.28 + 0.22 * _hash(j + b_i * 17),
                phase=b_i * 1.8 + j * 1.13,
                lobes=5 + (j % 3),
                base_col=base_col, edge_col=edge_col)
            n_fan += 1
        for j in range(3):
            angle = _PI / 2.0 + (j - 1) * 0.38
            v = bv + (0.035 if j % 2 == 0 else -0.03)
            coral(n_coral, angle, v, 17 + b_i * 37 + j * 13,
                  maturity * (1.3 + 0.2 * j))
            n_coral += 1
        for j in range(4):
            side = -1 if j % 2 == 0 else 1
            ribbon(n_ribbon,
                   _PI / 2.0 + side * (0.45 + 0.13 * (j // 2)),
                   bv + (j // 2 - 0.5) * blv,
                   hgt=(1.1 + 0.22 * j) * maturity,
                   w0=0.25 + 0.025 * j,
                   lean=0.38 + j * 0.08,
                   phase=b_i * 2.1 + j * 1.6,
                   curl=0.75)
            n_ribbon += 1

    # ── BIOLUMINESCENT DORSAL GARDEN VEINS (hugging basin channel rims) ────
    if d >= 1:
        for side, tag in ((-1.0, 'port'), (1.0, 'stbd')):
            pts = []
            for k in range(13):
                u = k / 12.0
                vv = 0.24 + 0.56 * u
                th = _PI * 0.5 + side * (0.14 + 0.06 * math.sin(u * _PI * 3.0))
                lift = 0.88 if (k == 0 or k == 12) else 0.996
                pts.append(surf_point(th, vv, lift))
            sf.sculpt_tendril(
                glow, 'orchard-garden-vein-' + tag, pts, 0.055, glow_mat,
                lambda u, c0=glow_cyan, c1=glow_violet: sf.sculpt_color_lerp(c0, c1, 0.45 * u),
                tip=0.028, segments=_seg(34, mult, 6), sides=_seg(6, mult, 4),
                pulse=0.38, pulse_freq=6.0,
            )

    # ── WARM SANCTUARY GUIDE-VEINS INSIDE ALL SIX FLANK NURSERY HOLLOWS ───
    if d >= 1:
        for si, sv in enumerate(_SHELTER_VS):
            for ai, sa in enumerate(_SHELTER_ANGLES):
                pts = []
                for k in range(7):
                    u = k / 6.0
                    vv = sv + (u - 0.5) * 0.052
                    th = sa + 0.05 * math.sin(u * _PI) * (-1.0 if sa < _PI * 0.5 else 1.0)
                    lift = 0.90 if (k == 0 or k == 6) else 0.996
                    pts.append(surf_point(th, vv, lift))
                sf.sculpt_tendril(
                    glow, 'orchard-nursery-glow-%d-%d' % (si, ai), pts,
                    0.042, glow_mat,
                    lambda u, c0=glow_warm, c1=glow_cyan: sf.sculpt_color_lerp(c0, c1, 0.35 * abs(u - 0.5) * 2.0),
                    tip=0.022, segments=_seg(12, mult, 4), sides=_seg(5, mult, 4),
                )

    # ── CONTINUOUS FLANK CONSTELLATION VEIN STREAMS (behind gill folds) ────
    # Starts cleanly aft of the gill pouches (v = 0.32..0.84) so veins never
    # cross the vertical gill folds; survives to detail=0 for emissive parity.
    for side in (1, -1):
        stag = 'stbd' if side > 0 else 'port'
        rows = (0.36, 0.68) if d >= 1 else (0.52,)
        for r_i, row in enumerate(rows):
            th_base = row if side > 0 else (_PI - row)
            pts = []
            for k in range(13):
                u = k / 12.0
                vv = 0.32 + 0.52 * u
                th = th_base + side * 0.04 * math.sin(u * _PI * 3.0 + r_i)
                lift = 0.86 if (k == 0 or k == 12) else 0.996
                pts.append(surf_point(th, vv, lift))
            sf.sculpt_tendril(
                glow, 'orchard-flank-vein-%s-%d' % (stag, r_i), pts,
                0.046, glow_mat,
                lambda u, c0=glow_cyan, c1=glow_violet: sf.sculpt_color_lerp(c0, c1, 0.5 * u),
                tip=0.020, segments=_seg(30, mult, 6), sides=_seg(6, mult, 4),
                pulse=0.48, pulse_freq=5.0,
            )

    # ── FINE VENTRAL KEEL BREATHING GROOVES (detail 1+) ────────────────────
    if d >= 1:
        for side in (1, -1):
            stag = 'stbd' if side > 0 else 'port'
            for gi, th_off in enumerate((0.35, 0.62)):
                pts = []
                for s_i in range(11):
                    v = 0.14 + (s_i / 10.0) * 0.60
                    pts.append(surf_point(
                        _PI + side * th_off + side * 0.05 * math.sin(v * 9.0),
                        v, 1.002))
                sf.sculpt_tendril(parts,
                                  'orchard-groove-%s-%d' % (stag, gi), pts,
                                  0.018, hull_mat, dark, tip=0.012,
                                  segments=_seg(22, mult, 5),
                                  sides=_seg(6, mult, 4))

    # ── PEARLESCENT-LIPPED GILL POUCHES, SENSORY BROW SLITS & FILTER MOUTH ─
    for side in (1, -1):
        stag = 'stbd' if side > 0 else 'port'
        if d >= 1:
            for k in range(3):
                v = (-3.4 + k * 0.42 - z_n) / length
                pts, lip_pts = [], []
                for s_i in range(7):
                    th = ((0.0 if side > 0 else _PI)
                          + side * (0.12 + (s_i / 6.0) * 0.55))
                    lift = 0.92 if (s_i == 0 or s_i == 6) else 1.002
                    pts.append(surf_point(th, v, lift))
                    lip_pts.append(surf_point(th, v - 0.008, lift))
                sf.sculpt_tendril(parts, 'orchard-gill-%s-%d' % (stag, k),
                                  pts, 0.030, hull_mat, dark, tip=0.018,
                                  segments=_seg(14, mult, 4),
                                  sides=_seg(6, mult, 4))
                if d >= 2:
                    sf.sculpt_tendril(parts, 'orchard-gill-lip-%s-%d' % (stag, k),
                                      lip_pts, 0.022, hull_mat, pearl, tip=0.012,
                                      segments=_seg(12, mult, 4),
                                      sides=_seg(5, mult, 4))
        # Deep-set recessed orbital crease + luminous sensory brow slit (no dot eye!).
        brow_pts = []
        for s_i in range(5):
            u = s_i / 4.0
            v = (-4.55 + 0.46 * u - z_n) / length
            th = (0.38 + 0.08 * math.sin(u * _PI)) if side > 0 else (_PI - 0.38 - 0.08 * math.sin(u * _PI))
            lift = 0.90 if (s_i == 0 or s_i == 4) else 1.003
            brow_pts.append(surf_point(th, v, lift))
        if d >= 1:
            sf.sculpt_tendril(parts, 'orchard-orbit-' + stag, brow_pts,
                              0.048, hull_mat, dark, tip=0.026,
                              segments=_seg(12, mult, 4), sides=_seg(6, mult, 4))
        sf.sculpt_tendril(glow, 'orchard-eye-slit-' + stag, brow_pts,
                          0.026, glow_mat, glow_cyan, tip=0.014,
                          segments=_seg(10, mult, 4), sides=_seg(5, mult, 4))

    if d >= 1:
        sf.sculpt_tendril(parts, 'orchard-mouth',
                          [(-1.5, -0.62, -5.0), (-0.75, -0.70, -5.25),
                           (0.0, -0.74, -5.30), (0.75, -0.70, -5.25),
                           (1.5, -0.62, -5.0)],
                          0.054, hull_mat, dark, tip=0.044,
                          segments=_seg(22, mult, 5), sides=_seg(6, mult, 4))

    # ── ONE UNIFORM FIT ────────────────────────────────────────────────────
    sf.fit_sculpt(parts[p0:] + glow[g0:], l)
