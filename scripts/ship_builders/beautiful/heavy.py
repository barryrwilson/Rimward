"""Beautiful Ones Heavy — OSSUARY SHELL (Option A, xenobiology scratch redesign).

Massive radiolarian calcareous bone-bastion: five heavy fluted buttress arches
sweeping off a central dorsal bone spine over a deep muscular indigo-violet core
with glowing cyan/violet flank vascular lattices, broad bone-rimmed flank shield
fins, prow horn-crests, and a deep ventral pulsing heart-vault.

Envelope (driver CLASSES.heavy): l = 18.2.
"""
import math

from . import surface as sf

_BONE = sf.sculpt_color('#c7b8a7')
_FLESH = sf.sculpt_color('#261a44')
_FLESH_DARK = sf.sculpt_color('#110d22')
_MEM_ROOT = sf.sculpt_color('#2b1a52')
_MEM_MID = sf.sculpt_color('#7a5cc8')
_MEM_EDGE = sf.sculpt_color('#74e0f2')
_PEARL = sf.sculpt_color('#dcd2c6')
_LATTICE = sf.sculpt_color('#9d68ff')
_NERVE = sf.sculpt_color('#5af0f8')
_CORE = sf.sculpt_color('#a670ff')
_WARM = sf.sculpt_color('#f6aa74')

_SEG_SCALE = (0.28, 0.44, 0.70, 1.0)


def _s(base, detail, floor=4):
    return max(floor, int(round(base * _SEG_SCALE[detail])))


def _sail_color(u, v):
    base = sf.sculpt_color_lerp(_MEM_ROOT, _MEM_MID, sf.xeno_smoothstep(0.0, 0.55, v))
    base = sf.sculpt_color_lerp(base, _MEM_EDGE, sf.xeno_smoothstep(0.55, 1.0, v) * 0.75)
    ray = (0.5 + 0.5 * math.cos(u * math.pi * 16.0 + v * 2.2)) ** 3
    return sf.sculpt_color_lerp(base, _PEARL, ray * (0.16 + 0.24 * v))


def build_heavy(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Ossuary Shell (heavy class)."""
    # 1. Dense muscular deep-violet living core body with baked bioluminescent vein highlights.
    def body_spine(u):
        return (0.0, math.sin(u * math.pi) * 0.16 - 0.12, -3.2 + u * 6.8)

    def body_profile(u, th):
        env = math.sin((u ** 0.58) * math.pi)
        shoulder = 1.0 + 0.34 * math.exp(-(((u - 0.35) / 0.22) ** 2))
        rx = 0.08 + 1.15 * env * shoulder
        ry = 0.08 + 0.88 * env * shoulder
        dorsal_bump = (1.0 + 0.10 * math.cos(th * 5.0)) if math.sin(th) > 0.0 else 1.08
        return (math.cos(th) * rx, math.sin(th) * ry * dorsal_bump)

    def body_col(u, th):
        top = sf.xeno_smoothstep(0.15, 0.9, math.sin(th))
        base = sf.sculpt_color_lerp(_FLESH_DARK, _FLESH, 0.7)
        base = sf.sculpt_color_lerp(base, _BONE, top * 0.35 * (1.0 - u * 0.25))
        # Subtle glowing cyan vascular vein marbling along the lower flanks.
        vein = (0.5 + 0.5 * math.sin(u * 26.0 + math.cos(th * 3.0) * 2.2)) ** 5
        flank_mask = (math.cos(th) ** 2) * math.sin(u * math.pi)
        return sf.sculpt_color_lerp(base, _NERVE, vein * flank_mask * 0.32)

    sf.xeno_loft(parts, 'os_core', body_spine, body_profile, hull_mat, body_col,
                 u_segs=_s(42, detail, 12), v_segs=_s(28, detail, 10))

    # 2. Sweeping central dorsal calcareous spine-crest anchoring the vaulted buttresses.
    sf.xeno_arch(parts, 'os_dorsal_spine',
                 [(0.0, 0.18, -3.30), (0.0, 1.36, -1.65), (0.0, 1.60, 0.15), (0.0, 1.22, 1.95), (0.0, 0.28, 3.48)],
                 lambda t: 0.28 * math.sin((t ** 0.55) * math.pi * 0.94) + 0.045,
                 hull_mat, _BONE, flute_amp=0.22, flute_count=5,
                 segs=_s(36, detail, 10), sides=_s(12, detail, 6))

    # 3. Five heavy arched calcareous radiolarian bone-buttresses sweeping back from the spine.
    for k in range(5):
        frac = k / 4.0
        z = -1.75 + frac * 3.6
        span = 1.68 * math.sin(0.28 + frac * 0.62 * math.pi)
        arch_h = 1.42 * math.sin(0.32 + frac * 0.60 * math.pi)
        arch_pts = [
            (-span, -0.45, z + 0.58),
            (-span * 0.94, arch_h * 0.45, z + 0.22),
            (-span * 0.44, arch_h * 0.96, z - 0.10),
            (0.0, arch_h * 1.12, z - 0.26),
            (span * 0.44, arch_h * 0.96, z - 0.10),
            (span * 0.94, arch_h * 0.45, z + 0.22),
            (span, -0.45, z + 0.58),
        ]
        sf.xeno_arch(parts, f'os_buttress_{k}', arch_pts,
                     lambda t: 0.178 * (0.65 + 0.55 * math.sin(t * math.pi)),
                     hull_mat, _BONE, flute_amp=0.20, flute_count=5,
                     segs=_s(28, detail, 10), sides=_s(10, detail, 6))

    # 4. Bilateral longitudinal bone-spurs, glowing vascular vaults, flank fins & prow horns.
    for side in (-1.0, 1.0):
        tag = 'r' if side > 0 else 'l'
        upper_rail = [
            (side * 0.34, 0.52, -3.00),
            (side * 1.42, 0.96, -1.25),
            (side * 1.78, 0.84, 0.38),
            (side * 1.36, 0.48, 2.00),
            (side * 0.36, 0.14, 3.30),
        ]
        lower_rail = [
            (side * 0.32, -0.32, -2.80),
            (side * 1.54, -0.48, -1.10),
            (side * 1.98, -0.36, 0.50),
            (side * 1.46, -0.24, 2.05),
            (side * 0.32, -0.10, 3.15),
        ]
        sf.xeno_arch(parts, f'os_rail_up_{tag}', upper_rail,
                     lambda t: 0.20 * math.sin((t ** 0.65) * math.pi * 0.94) + 0.04,
                     hull_mat, _BONE, flute_amp=0.18, flute_count=4,
                     segs=_s(30, detail, 10), sides=_s(10, detail, 6))
        sf.xeno_arch(parts, f'os_rail_lo_{tag}', lower_rail,
                     lambda t: 0.18 * math.sin((t ** 0.65) * math.pi * 0.94) + 0.04,
                     hull_mat, _BONE, flute_amp=0.16, flute_count=4,
                     segs=_s(28, detail, 10), sides=_s(10, detail, 6))

        # Glowing electric-violet vascular trabeculae webbing inside the flank bone-cage.
        strands = 14 if detail >= 2 else (8 if detail == 1 else 5)
        sf.xeno_lattice(glow, f'os_lattice_{tag}', upper_rail, lower_rail,
                        glow_mat, _LATTICE, strands=strands,
                        arch_out=(side * 0.18, 0.06, 0.0), radius=0.036,
                        segs=_s(8, detail, 4), sides=6 if detail >= 2 else 5)

        # Swept sculpted bone-rimmed flank shield-fins (spar hugs the exact sail leading edge).
        def fin_tip(u, sd=side):
            s = math.sin((u ** 0.7) * math.pi)
            return (sd * (1.55 + 1.65 * s), 0.15 * s - 0.18 * u, -1.30 + u * 4.15)

        fin_spar = [
            (side * 1.25, -0.10, -1.45),
            fin_tip(0.22),
            fin_tip(0.46),
            fin_tip(0.70),
        ]
        sf.xeno_arch(parts, f'os_fin_spar_{tag}', fin_spar,
                     lambda t: 0.21 * ((1.0 - t) ** 0.65) + 0.032,
                     hull_mat, _BONE, flute_amp=0.20, flute_count=5,
                     segs=_s(24, detail, 8), sides=_s(10, detail, 6))

        sf.xeno_sail(
            parts, glow, f'os_fin_sail_{tag}',
            root_fn=lambda u, sd=side: (sd * (1.25 + 0.42 * math.sin(u * math.pi)), -0.18, -1.35 + u * 3.85),
            tip_fn=fin_tip,
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=lambda u, v: (0.0, math.sin(v * math.pi) * 0.28, 0.0),
            ruffle_amp=0.08, ruffle_freq=7.0, thickness=0.055,
            u_segs=_s(22, detail, 8), v_segs=_s(10, detail, 4),
            rib_count=6 if detail >= 2 else 3, rib_mat=glow_mat, rib_color=_NERVE, rib_radius=0.022,
        )

        # Heavy calcified prow horn-crest curving forward (rooted firmly in shoulder).
        sf.xeno_arch(parts, f'os_horn_{tag}',
                     [(side * 0.42, 0.36, -2.42), (side * 0.86, 0.84, -3.25), (side * 0.62, 1.12, -3.85)],
                     lambda t: 0.16 * (1.0 - 0.80 * t) + 0.022,
                     hull_mat, _BONE, flute_amp=0.22, flute_count=5,
                     segs=_s(16, detail, 6), sides=_s(10, detail, 6))

    # 5. Deep luminous ventral heart-vault pulsing under the ribs.
    sf.xeno_organ(glow, 'os_ventral_heart', (0.0, -0.44, -0.40), (0.86, 0.56, 1.38),
                  glow_mat,
                  lambda u, v: sf.sculpt_color_lerp(_CORE, _WARM, math.sin(v * math.pi) * 0.48),
                  lobe_freq=4, lobe_amp=0.08, u_segs=_s(20, detail, 8), v_segs=_s(12, detail, 6))

    # 6. Short dense stern nerve-plumes rooted inside the aft body.
    for i in (-2, -1, 0, 1, 2):
        sf.xeno_arch(glow, f'os_plume_{i + 2}',
                     [(i * 0.20, -0.04, 2.95), (i * 0.34, 0.08 - abs(i) * 0.05, 3.92), (i * 0.18, -0.06, 4.72)],
                     lambda t: max(0.015, 0.068 * ((1.0 - t) ** 1.2) + 0.014),
                     glow_mat, _NERVE if i != 0 else _WARM,
                     flute_amp=0.05, flute_count=3, segs=_s(14, detail, 6), sides=6)

    sf.fit_sculpt(parts + glow, l)
