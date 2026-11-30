"""Beautiful Ones Ace — THORN-CILIA (Option A, xenobiology scratch redesign).

Ultra-sleek, needle-prowed predatory siphonophore dart organized around three
swept-back sickle calcareous keels with pierced negative-space cutouts,
crackling cyan nerve-lattices, veined velocity membranes, and trailing whip-cilia.

Envelope (driver CLASSES.ace): l = 8.4.
"""
import math

from . import surface as sf

_BONE = sf.sculpt_color('#c7b9aa')
_FLESH = sf.sculpt_color('#241b48')
_FLESH_DARK = sf.sculpt_color('#100d24')
_MEM_ROOT = sf.sculpt_color('#2f1c5a')
_MEM_MID = sf.sculpt_color('#8458d6')
_MEM_EDGE = sf.sculpt_color('#7aeaf2')
_PEARL = sf.sculpt_color('#dcd4cc')
_NERVE = sf.sculpt_color('#58f8f0')
_CORE = sf.sculpt_color('#b66bff')
_WARM = sf.sculpt_color('#ff9878')

_SEG_SCALE = (0.30, 0.46, 0.72, 1.0)


def _s(base, detail, floor=4):
    return max(floor, int(round(base * _SEG_SCALE[detail])))


def _sail_color(u, v):
    base = sf.sculpt_color_lerp(_MEM_ROOT, _MEM_MID, sf.xeno_smoothstep(0.0, 0.55, v))
    base = sf.sculpt_color_lerp(base, _MEM_EDGE, sf.xeno_smoothstep(0.55, 1.0, v) * 0.72)
    ray = (0.5 + 0.5 * math.cos(u * math.pi * 14.0 + v * 2.5)) ** 3
    return sf.sculpt_color_lerp(base, _PEARL, ray * (0.16 + 0.22 * v))


def build_ace(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Thorn-Cilia (ace class)."""
    # 1. Needle-sharp undulating tri-ribbed living core spine.
    def spine(u):
        return (0.0, math.sin(u * math.pi * 1.3) * 0.10, -3.1 + u * 6.0)

    def profile(u, th):
        env = (u ** 0.6) * ((1.0 - u) ** 0.85) * 2.6
        rx = 0.03 + 0.34 * env
        ry = 0.03 + 0.30 * env
        tri = 1.0 + 0.18 * math.cos(th * 3.0 - math.pi * 0.5)
        return (math.cos(th) * rx * tri, math.sin(th) * ry * tri)

    def body_col(u, th):
        rib = sf.xeno_smoothstep(0.28, 0.92, math.cos(th * 3.0 - math.pi * 0.5))
        return sf.sculpt_color_lerp(_FLESH, _BONE, rib * 0.82 * (1.0 - u * 0.38))

    sf.xeno_loft(parts, 'tc_spine', spine, profile, hull_mat, body_col,
                 u_segs=_s(40, detail, 12), v_segs=_s(24, detail, 8))

    # Glowing dorsal slipstream pulse sac seated cleanly into the core spine.
    sf.xeno_organ(glow, 'tc_pulse_sac', (0.0, 0.08, -0.55), (0.24, 0.24, 0.88),
                  glow_mat,
                  lambda u, v: sf.sculpt_color_lerp(_CORE, _NERVE, math.sin(v * math.pi) * 0.55),
                  lobe_freq=3, lobe_amp=0.08, u_segs=_s(16, detail, 8), v_segs=_s(10, detail, 6))

    # 2. Three swept sickle calcareous keels (dorsal + two wide lower-lateral vanes).
    # Dorsal scale 0.78 keeps height/length well within the 0.60 charter ceiling (~0.45).
    vane_specs = (
        ('top', math.pi * 0.5, 0.78),
        ('stb', -math.pi * 0.14, 1.18),
        ('prt', math.pi * 1.14, 1.18),
    )

    for tag, ang, sc in vane_specs:
        ca, sa = math.cos(ang), math.sin(ang)

        # Primary swept sickle cartilage blade (rooted solidly inside core spine).
        outer_spar = [
            (ca * 0.06, sa * 0.06, -2.35),
            (ca * 0.86 * sc, sa * 0.86 * sc, -0.85),
            (ca * 1.94 * sc, sa * 1.94 * sc, 0.85),
            (ca * 2.28 * sc, sa * 2.28 * sc, 2.35),
            (ca * 1.76 * sc, sa * 1.76 * sc, 3.15),
        ]
        sf.xeno_arch(parts, f'tc_outer_{tag}', outer_spar,
                     lambda t, s=sc: (0.13 * math.sin((t ** 0.5) * math.pi * 0.95) + 0.02) * s,
                     hull_mat, _BONE, flute_amp=0.18, flute_count=4,
                     segs=_s(32, detail, 10), sides=_s(10, detail, 6))

        # Inner secondary arch carving the pierced negative-space cutout.
        inner_spar = [
            (ca * 0.14, sa * 0.14, -1.1),
            (ca * 0.94 * sc, sa * 0.94 * sc, 0.35),
            (ca * 1.15 * sc, sa * 1.15 * sc, 1.55),
            (ca * 0.14, sa * 0.14, 2.15),
        ]
        sf.xeno_arch(parts, f'tc_inner_{tag}', inner_spar,
                     lambda t: 0.065 * math.sin(t * math.pi) + 0.02,
                     hull_mat, _BONE, flute_amp=0.1, flute_count=3,
                     segs=_s(20, detail, 8), sides=_s(8, detail, 5))

        # Crackling bioluminescent cyan nerve-lattice inside the pierced blade gap.
        strands = 8 if detail >= 2 else (5 if detail == 1 else 3)
        sf.xeno_lattice(glow, f'tc_lattice_{tag}', outer_spar[1:], inner_spar,
                        glow_mat, _NERVE, strands=strands,
                        arch_out=(0.0, 0.0, 0.08), radius=0.02,
                        segs=_s(8, detail, 4), sides=6 if detail >= 2 else 5)

        # Razor-swept thickened translucent velocity membrane trailing off each blade.
        sf.xeno_sail(
            parts, glow, f'tc_sail_{tag}',
            root_fn=lambda u, c=ca, s=sa, k=sc: (
                c * (0.18 + 0.72 * math.sin(u * math.pi)) * k,
                s * (0.18 + 0.72 * math.sin(u * math.pi)) * k,
                -1.15 + u * 3.25,
            ),
            tip_fn=lambda u, c=ca, s=sa, k=sc: (
                c * (0.20 + 2.02 * (u ** 0.78)) * k,
                s * (0.20 + 2.02 * (u ** 0.78)) * k,
                -1.55 + u * 4.5,
            ),
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=lambda u, v, c=ca, s=sa: (-s * math.sin(v * math.pi) * 0.14, c * math.sin(v * math.pi) * 0.14, 0.0),
            ruffle_amp=0.05, ruffle_freq=7.0, thickness=0.036,
            u_segs=_s(24, detail, 8), v_segs=_s(10, detail, 4),
            rib_count=4 if detail >= 2 else 2, rib_mat=glow_mat, rib_color=_NERVE, rib_radius=0.013,
        )

        # Whip-like glowing cilia streaming behind each blade tip (rooted inside tip).
        end = outer_spar[-1]
        cilia_pts = [
            (end[0] * 0.99, end[1] * 0.99, end[2] - 0.08),
            (end[0] * 0.92, end[1] * 0.92, end[2] + 0.75),
            (end[0] * 0.76 + sa * 0.18, end[1] * 0.76 - ca * 0.18, end[2] + 1.65),
            (end[0] * 0.58, end[1] * 0.58, end[2] + 2.35),
        ]
        sf.xeno_arch(glow, f'tc_cilia_{tag}', cilia_pts,
                     lambda t: max(0.008, 0.028 * ((1.0 - t) ** 1.2) + 0.008),
                     glow_mat, lambda t, _th: sf.sculpt_color_lerp(_NERVE, _WARM, t),
                     flute_amp=0.04, flute_count=3, segs=_s(18, detail, 6), sides=6)

    sf.fit_sculpt(parts + glow, l)
